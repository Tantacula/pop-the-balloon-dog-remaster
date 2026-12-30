"""Verify the recessed entrance and the grid footprint in the saved Blender assets."""
from pathlib import Path
import bpy, bmesh, sys, math
import numpy as np
from mathutils import Vector

world=Path(__file__).resolve().parents[1]/'Gallery/World'
layout={int(line.split('\t')[0]):tuple(map(int,line.split('\t')[2:]))
        for line in (world/'layout.tsv').read_text().splitlines()}

def verify_entrance(objects):
    helix=next(m for m in objects if m.name.startswith('Honeycomb helix'))
    bm=bmesh.new()
    bm.from_mesh(helix.data)
    assert all(e.is_manifold for e in bm.edges)
    assert all(v.link_faces for v in bm.verts)
    bm.free()
    assert all(not m.name.startswith('Entrance lip') for m in objects)
    # Compare visible depth at the mouth and at both neighbouring points
    # on the same winding. Test the final model, including its inner lining.
    def hit(x):
        hits=[]
        for obj in objects:
            p=Vector((x*.025,-2,-18.7*.025))-obj.location
            ok,loc,_,_=obj.ray_cast(p,Vector((0,1,0)))
            if ok:hits.append(((loc+obj.location).y/.025,obj.name))
        return min(hits)
    a,b,c=map(hit,[-15,-9.6,-4.2])
    assert b[0]>(a[0]+c[0])/2+2 and b[1].startswith('Nest interior'),(a,b,c)
    print('Hive entrance depth',round(b[0]-(a[0]+c[0])/2,2),'game units',flush=True)

def verify_cells(objects,reach):
    # Remove the projection in the Blender master, then solve the two board
    # vectors for the grid coordinates of the thorax in every saved frame.
    bank=math.atan2(1877,24175)
    a=math.atan2(8942,math.hypot(1877,24175))
    co,si=math.cos(bank),math.sin(bank)
    u,v=math.cos(a),math.sin(a)
    rotation=np.array([[co,-si*u,-si*v],[si,co*u,co*v],[0,-v,u]])
    basis=np.array([[-123*co+23*si,100*co+54*si],
                    [(23*co+123*si)/v,(54*co-100*si)/v]])
    centre=next(o for o in objects if o.name.startswith('Bottom'))
    origin=np.array(centre.location)[[0,2,1]]*[40,-40,-40]
    origin[1]+=5.5
    counts={};heights=[]
    for bee in objects:
        if not bee.name.startswith('Abdomen'):continue
        point=np.array(bee.location)[[0,2,1]]*[40,-40,-40]
        x,y,z=rotation.T@(point-origin)
        grid=np.linalg.solve(basis,[x,z])
        cell=tuple(np.round(grid).astype(int))
        assert np.max(np.abs(grid-cell))<.43
        counts[cell]=counts.get(cell,0)+1
        heights.append(-y)
    assert max(heights)-min(heights)>30
    assert counts=={(i,j):2 for i in range(-reach,reach+1) for j in range(-reach,reach+1)}

for name in ['Hive','Swarm']:
    path=world/'Models'/(name+'.blend')
    bpy.ops.wm.open_mainfile(filepath=str(path),load_ui=False,use_scripts=False)
    sheet,timeline=sorted(bpy.data.scenes,key=lambda s:s.name)
    size=0
    for col in sheet.collection.children:
        i=int(col.name[:3])
        ow,oh,x,y,w,h=layout[i]
        size=max(size,ow,oh,w+abs(2*x+w-ow),h+abs(2*y+h-oh))
        objects=[o for o in col.objects if o.type=='MESH']
        if i==34:verify_entrance(objects)
        if 35<=i<=44 or 50<=i<=59:verify_cells(objects,1 if i<50 else 2)
    if '--fit-camera' in sys.argv:
        timeline.render.resolution_x=timeline.render.resolution_y=(size+12)*3
        timeline.camera.data.ortho_scale=(size+12)*.025
        bpy.context.preferences.filepaths.save_version=0
        bpy.context.preferences.filepaths.file_preview_type='NONE'
        bpy.ops.wm.save_as_mainfile(filepath=str(path),compress=True,relative_remap=False)
    assert timeline.camera.data.ortho_scale>=size*.025
    print('Verified hive',name,len(sheet.collection.children),'poses',flush=True)
