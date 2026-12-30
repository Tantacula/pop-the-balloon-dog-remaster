"""Bake the saved Blender meshes for the offline viewer. Never save the input projects."""
from pathlib import Path
import base64,csv,gzip,json,sys,struct
import bpy
import numpy as np

sys.dont_write_bytecode=True
sys.path.insert(0,str(Path(__file__).resolve().parent))
from blend_art import moon_pixels,bounds as dog_bounds

root=Path(__file__).resolve().parents[1]/'Gallery'
world=root/'World'
out=root/'Viewer'/'Geometry'
out.mkdir(parents=True,exist_ok=True)
wanted=set(sys.argv[sys.argv.index('--')+1:]) if '--' in sys.argv else set()
catalog={}
if wanted:
    manifest=json.loads((out/'catalog.js').read_text(encoding='utf-8').split('=',1)[1].strip().rstrip(';'))
    catalog=manifest['frames']
    for key in list(catalog):
        if any(row[0] in wanted for row in catalog[key]):del catalog[key]
materials=['Enamel','Rubber','Print','Flash','Candy','Gold','Chrome','Steel','Brass','Velvet','Light','Glass','Moon','Tangerine']
axes=np.array([[1,0,0],[0,0,1],[0,-1,0]],float) # right, up, towards the original camera
def js(obj):
    return json.dumps(obj,ensure_ascii=False,separators=(',',':'),allow_nan=False)
def encoded(raw):
    return base64.b64encode(raw).decode('ascii')
def floats(v):
    return np.round(v,6).tolist()
def project(path):
    bpy.ops.wm.open_mainfile(filepath=str(path),load_ui=False,use_scripts=False)
    return bpy.context.scene
def values(items,key,cols=3,dtype=np.float32):
    a=np.empty((len(items),cols),dtype=dtype)
    items.foreach_get(key,a.ravel())
    return a

class Bundle:
    def __init__(self,name):
        self.name=name
        self.raw=bytearray()
        self.buffers={}
        self.shapes=[]
        self.frames={}
    def add(self,array):
        # Share identical topology, normals and repeated geometry within one clip.
        raw=bytes(array)
        if raw not in self.buffers:
            self.raw.extend(bytes(-len(self.raw)%4))
            self.buffers[raw]=len(self.raw)
            self.raw.extend(raw)
        return self.buffers[raw]
    def mesh(self,ob,mesh):
        mesh.calc_loop_triangles()
        xyz=values(mesh.vertices,'co')@axes.T
        if mesh.normals_domain=='POINT':
            n=values(mesh.vertices,'normal')@axes.T
            faces=values(mesh.loop_triangles,'vertices',3,np.int32)
        else:
            # Preserve the split normals on bevels, flat parts and sharp edges.
            xyz=xyz[values(mesh.loops,'vertex_index',1,np.int32).ravel()]
            n=values(mesh.corner_normals,'vector',3)@axes.T
            faces=values(mesh.loop_triangles,'loops',3,np.int32)
        assert faces.min()>=0 and faces.max()<len(xyz) and np.isfinite(xyz).all()
        lo,hi=xyz.min(0),xyz.max(0)
        centre=(lo+hi)*.5
        half=float(max(hi-lo))*.5
        assert half>0
        pos=self.add(np.rint((xyz-centre)*(32767/half)).astype('<i2'))
        normal=self.add(np.rint(np.clip(n,-1,1)*127).astype('i1'))
        index=self.add(faces.astype('<u4' if len(xyz)>65535 else '<u2'))
        mat=ob.data.materials[0].name.split(' •')[0].split('.')[0]
        style=materials.index(mat)
        rgb=np.array(ob.color[:3])
        if style!=13:rgb=np.clip(rgb,0,1)**(1/2.2)
        shape=len(self.shapes)
        self.shapes.append([pos,normal,index,len(xyz),faces.size,style,floats(rgb),ob.name])
        return shape,centre,half,xyz
    def frame(self,num,parts,source,frame):
        key=str(num)
        low=np.full(3,np.inf);high=-low
        draw=[]
        for (index,center,half,xyz),matrix,offset in parts:
            p=xyz@matrix.T+offset
            low=np.minimum(low,p.min(0));high=np.maximum(high,p.max(0))
            draw.append([index,floats(center@matrix.T+offset),floats((matrix.T*half).ravel())])
        assert draw
        self.frames[key]=draw
        catalog.setdefault(key,[]).append([self.name,source,frame,floats(low),floats(high)])
    def save(self,texture=None):
        meta={'shapes':self.shapes,'frames':self.frames}
        if texture:meta['texture']=self.add(texture)
        header=js(meta).encode()
        header+=b' '*(-len(header)%4)
        raw=struct.pack('<I',len(header))+header+self.raw
        data=encoded(gzip.compress(raw,compresslevel=5,mtime=0))
        (out/(self.name+'.js')).write_text('popGeometry('+js(self.name)+',"'+data+'");\n',encoding='ascii')
        print('Viewer',self.name,len(self.frames),'frames',len(self.shapes),'meshes',len(data),'bytes',flush=True)

def objects():
    rows=list(csv.DictReader((world/'Scenes.csv').read_text(encoding='utf-8-sig').splitlines()))
    for path in sorted((world/'Models').glob('*.blend')):
        if wanted and path.stem not in wanted:continue
        bundle=Bundle(path.stem)
        project(path)
        scene=next(s for s in bpy.data.scenes if s.name.startswith('01 '))
        scene.frame_set(scene.frame_start)
        bpy.context.window.scene=scene
        graph=bpy.context.evaluated_depsgraph_get()
        for row in rows:
            if row['Blend']!=path.name:continue
            num=int(row['Resource'])
            col=next(c for c in scene.collection.children if int(c.name[:3])==num)
            parent=next(o for o in col.objects if o.type=='EMPTY')
            origin=np.array([parent['offset_x'],-parent['offset_y'],0.])
            parts=[]
            for o in col.objects:
                if o.type!='MESH' or o.hide_render:continue
                ob=o.evaluated_get(graph)
                mat=np.array(parent.matrix_world.inverted()@ob.matrix_world)
                parts.append((bundle.mesh(o,ob.data),axes@mat[:3,:3]@axes.T*40,origin+axes@mat[:3,3]*40))
            if not parts:raise ValueError(f'Empty collection {col.name}')
            bundle.frame(num,parts,'World/Models/'+path.name,int(row['Frame']))
        bundle.save(moon_pixels() if path.stem=='Moon' else None)
    if not wanted:assert len(catalog)==203

def poses():
    src=root/'Game Poses.blend'
    scene=project(src)
    bounds=dog_bounds()
    layout={int(r[0]):[int(r[2]),int(r[3])] for r in csv.reader((world/'layout.tsv').read_text().splitlines(),delimiter='\t')}
    # Apply the same per-axis scales as the Blender sheet renderer, including
    # the 20 composite frames where the dog stands on the inflator.
    for row in list(csv.reader((root/'Clips.csv').read_text(encoding='utf-8-sig').splitlines()))[1:]:
        begin,end=map(int,row[1:])
        bundle=Bundle('Dog'+str(begin))
        for num in range(begin,end+1):
            scene.frame_set(num)
            graph=bpy.context.evaluated_depsgraph_get()
            meshes=[]
            for o in scene.objects:
                if o.type!='MESH' or o.hide_render:continue
                ob=o.evaluated_get(graph)
                mesh=ob.to_mesh()
                mesh.transform(ob.matrix_world)
                meshes.append(bundle.mesh(ob,mesh))
                ob.to_mesh_clear()
            assert len(meshes)==14
            p=np.vstack([m[3] for m in meshes])
            l,t,r,b=bounds[num];w,h=layout[num]
            sx=(r-l)/np.ptp(p[:,0]);sy=(b-t)/np.ptp(p[:,1])
            matrix=np.diag([sx,sy,sx])
            offset=np.array([(r+l-w)/2,(h-t-b)/2,0])-matrix@((p.min(0)+p.max(0))*.5)
            bundle.frame(num,[(m,matrix,offset) for m in meshes],src.name,num)
        bundle.save()

def stances():
    src=root/'Balloon Dog.blend'
    scene=project(src)
    bundle=Bundle('Stances')
    for i,name in enumerate(['Back left','Back right','Front left','Front right']):
        graph=bpy.context.evaluated_depsgraph_get()
        parts=[]
        for o in scene.collection.children[name].objects:
            if o.type!='MESH' or o.hide_render:continue
            ob=o.evaluated_get(graph)
            mat=np.array(ob.matrix_world)
            parts.append((bundle.mesh(ob,ob.data),axes@mat[:3,:3]@axes.T*10,axes@mat[:3,3]*10))
        bundle.frame('view'+str(i),parts,src.name,name)
    bundle.save()

def rig():
    src=root/'Balloon Rig.blend'
    scene=project(src)
    arm=scene.objects['Pop']
    bundle=Bundle('Rig')
    meshes=[(o,bundle.mesh(o,o.data)) for o in scene.objects if o.type=='MESH']
    assert len(meshes)==14
    actions={}
    for action in bpy.data.actions:
        arm.animation_data.action=action
        if action.slots:arm.animation_data.action_slot=action.slots[0]
        start,end=map(int,action.frame_range)
        assert start==1
        actions[action.name]=end
        for frame in range(start,end+1):
            scene.frame_set(frame)
            parts=[]
            for o,m in meshes:
                # Each separate balloon is rigidly weighted to one bone.
                assert len(o.vertex_groups)==1
                bone=arm.pose.bones[o.vertex_groups[0].name]
                mat=np.array(arm.matrix_world@bone.matrix@bone.bone.matrix_local.inverted()@arm.matrix_world.inverted()@o.matrix_world)
                parts.append((m,axes@mat[:3,:3]@axes.T*100,axes@mat[:3,3]*100))
            bundle.frame(action.name+str(frame),parts,src.name,frame)
    assert len(actions)==7
    bundle.save()
    # Export a portable PBR copy from the saved rig. All material changes
    # are in memory only, after reading the viewer's geometry.
    bpy.ops.object.select_all(action='DESELECT')
    mat=bpy.data.materials.new('Orange latex')
    if mat.node_tree is None:mat.use_nodes=True
    shader=mat.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value=(1,.132,.003,1)
    shader.inputs['Roughness'].default_value=.215
    shader.inputs['Coat Weight'].default_value=.36
    shader.inputs['Coat Roughness'].default_value=.17
    for ob,_ in meshes:
        ob.data.materials[0]=mat
        ob.select_set(True)
    arm.select_set(True)
    bpy.context.view_layer.objects.active=arm
    result=bpy.ops.export_scene.gltf(filepath=str(root/'Balloon Dog.glb'),export_format='GLB',
        use_selection=True,export_animations=True,export_animation_mode='ACTIONS',
        export_force_sampling=True,export_frame_range=False,export_skins=True)
    assert 'FINISHED' in result
    return actions

objects()
if wanted:
    actions=manifest['actions']
else:
    poses()
    stances()
    actions=rig()
assert len([i for i in range(22,520) if str(i) in catalog])==474
manifest={'frames':catalog,'actions':actions}
(out/'catalog.js').write_text('const POP_MODELS='+js(manifest)+';\n',encoding='utf-8')
print('Saved models for',sorted(wanted) if wanted else 'all 22 projects',flush=True)
