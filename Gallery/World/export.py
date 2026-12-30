"""Check saved Blender projects and export representative poses as individual glTF files.
Run with Blender in background mode after world.py. Source files are only opened for reading.
"""
import bpy, sys, json, struct
from pathlib import Path
BASE=Path(__file__).resolve().parent
destination=BASE/'GLB'
destination.mkdir(exist_ok=True)
versions={
    22:'Battery',24:'Discharge',34:'Hive',35:'Bees',50:'Swarm',69:'Deflator',76:'Deflator-lit',
    26:'Strike-back-left',28:'Strike-back-right',30:'Strike-front-right',32:'Strike-front-left',
    376:'Goal',385:'Firecracker',388:'Firecracker-lit',389:'Explosion',392:'Green',393:'Green-burst',
    411:'Kitty',430:'Whirl',439:'Matches',449:'Matches-lit',451:'Garland',455:'Moon',
    460:'Porcupine',463:'Porcupine-front',472:'Down-left',473:'Down-right',474:'Up-left',
    475:'Up-right',483:'Saw',493:'Pin',495:'Pin-glint',500:'Title',509:'Yellow',520:'Stars'
}
def pbr(ob,store):
    source=ob.data.materials[0]
    color=tuple(ob.color)
    name=source.name
    key=(name,color)
    if key not in store:
        mat=bpy.data.materials.new(name+' • glTF')
        if not mat.node_tree:mat.use_nodes=True
        tree=mat.node_tree
        bs=tree.nodes.get('Principled BSDF')
        bs.inputs['Base Color'].default_value=color
        metal=name in ('Steel','Brass','Chrome')
        bs.inputs['Metallic'].default_value=.79 if metal else .0
        bs.inputs['Roughness'].default_value=(.19 if name in ['Rubber','Candy','Glass','Chrome'] else .61 if name=='Velvet' else .31)
        if name=='Light':
            bs.inputs['Emission Color'].default_value=color
            bs.inputs['Emission Strength'].default_value=.85
        if name=='Glass':bs.inputs['Alpha'].default_value=.62
        if name.startswith('Moon'):
            tex=tree.nodes.new('ShaderNodeTexImage')
            tex.image=next(n.image for n in source.node_tree.nodes if n.type=='TEX_IMAGE')
            tree.links.new(tex.outputs[0],bs.inputs['Base Color'])
            uv=ob.data.uv_layers.new(name='Near side')
            for loop in ob.data.loops:
                x,y,z=ob.data.vertices[loop.vertex_index].co
                uv.data[loop.index].uv=(.507+.852*x/ob.dimensions.x,.495+.855*z/ob.dimensions.z)
        store[key]=mat
    ob.data.materials[0]=store[key]
def export(col,i):
    mat={}
    bpy.ops.object.select_all(action='DESELECT')
    for ob in col.objects:
        ob.select_set(True)
        if ob.type=='EMPTY':
            ob.location=(0,0,0)
            ob.scale=(.4,.4,.4)
        if ob.type=='MESH':pbr(ob,mat)
    dest=destination/(versions[i]+'.glb')
    bpy.context.view_layer.update()
    result=bpy.ops.export_scene.gltf(filepath=str(dest),export_format='GLB',use_selection=True,
             export_cameras=False,export_lights=False,export_extras=True,export_animations=False,
             export_apply=True,export_yup=True)
    assert 'FINISHED' in result
    data=dest.read_bytes()
    magic,rev,length,size,kind=struct.unpack_from('<4sIII4s',data)
    assert magic==b'glTF' and rev==2 and length==len(data) and kind==b'JSON'
    info=json.loads(data[20:20+size])
    assert len(info['meshes']) and all('uri' not in im for im in info.get('images',[]))
    if i==455:assert info.get('images')
    print('Verified GLB',dest.name,len(info['meshes']),flush=True)
wanted=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
tracked=set();files=[]
for src in sorted((BASE/'Models').glob('*.blend')):
    if wanted and src.stem not in wanted:continue
    bpy.ops.wm.open_mainfile(filepath=str(src),load_ui=False,use_scripts=False)
    board,play=sorted(bpy.data.scenes,key=lambda x:x.name)[:2]
    if src.stem=='Kitty':
        flee=bpy.data.scenes['03 • Bark response']
        bpy.context.window.scene=flee
        for f,i in enumerate([411]*4+[412,437,412,437,412,437,437,437,438,438,435,436]+[None]*5,1):
            flee.frame_set(f)
            assert [int(o.instance_collection.name[:3]) for o in flee.objects
                    if o.type=='EMPTY' and not o.hide_render]==([i] if i else []),(f,i)
    bpy.context.window.scene=play
    cols=[board.collection.children[mark.name] for mark in sorted(play.timeline_markers,key=lambda m:m.frame)]
    assert len(cols)==play.frame_end and len(cols)==len(play.timeline_markers)
    assert all(im.packed_file for im in bpy.data.images if im.type=='IMAGE' and im.source=='FILE'),src
    log=[]
    for f,col in enumerate(cols,1):
        play.frame_set(f)
        visible=[o for o in play.objects if o.type=='EMPTY' and not o.hide_render and not o.hide_viewport]
        assert len(visible)==1 and visible[0].instance_collection==col,(src,f,visible)
        i=int(col.name[:3])
        assert i not in tracked
        tracked.add(i)
        parts=[o for o in col.objects if o.type=='MESH']
        assert len(parts) and all(len(o.data.polygons) and len(o.data.materials) for o in parts)
        dg=bpy.context.evaluated_depsgraph_get()
        assert sum(o.object.type=='MESH' for o in dg.object_instances)==len(parts),(src,f)
        log.append((src.name,f,i,len(parts),sum(len(o.data.polygons) for o in parts),versions.get(i,'')))
    bpy.context.window.scene=board
    print('Verified scene',src.name,len(cols),flush=True)
    for col in cols:
        i=int(col.name[:3])
        if i in versions: export(col,i)
    files+=log
if wanted:
    path=BASE/'Scenes.csv'
    lines=path.read_text(encoding='utf-8').splitlines()
    updates={r[2]:','.join(map(str,r)) for r in files}
    assert updates and {s.split(',')[0][:-6] for s in updates.values()}==set(wanted)
    lines[1:]=[updates.pop(int(row.split(',')[2]),row) for row in lines[1:]]
    assert not updates
    path.write_text('\n'.join(lines)+'\n',encoding='utf-8')
else:
    assert not set(versions)-tracked
    assert len(tracked)==203
    with (BASE/'Scenes.csv').open('w',encoding='utf-8') as f:
        print('Blend,Frame,Resource,Parts,Faces,GLB',file=f)
        for row in files:print(*row,sep=',',file=f)
    print('All scenes verified',len(files),sum(r[3] for r in files),'parts',sum(r[4] for r in files),'faces')
