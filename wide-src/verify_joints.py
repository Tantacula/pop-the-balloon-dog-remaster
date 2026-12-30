from pathlib import Path
import sys
sys.dont_write_bytecode=True
src=Path(__file__).resolve().parent
sys.path.insert(0,str(src))
from blend_art import open_project,meshes,points,GALLERY
scene=open_project(GALLERY/'Game Poses.blend')
import numpy as np
from mathutils.bvhtree import BVHTree
bad=[]
# Saved shape key coordinates are single precision. Allow for quantization
# in evaluated key interpolation and the inferred eye axis (0.001 game pixels).
tolerance=1.e-4
for i in list(range(81,338))+list(range(341,376)):
    scene.frame_set(i)
    parts={o.name:(points(o.data,np.array(o.matrix_world,dtype=np.float64)),[tuple(f.vertices) for f in o.data.polygons],None) for o in meshes(scene.objects)}
    assert len(parts)==14 and 'Neck' not in parts
    def tree(name):
        pts,faces,_=parts[name]
        return BVHTree.FromPolygons(pts.tolist(),faces)
    a=tree("Head and muzzle"); ring=tree("Collar twist")
    for x,k in ((a,"Collar twist"),(a,"Outer eye"),(a,"Inner eye"),(ring,"Shoulder twist"),
                (a,"Near ear"),(a,"Far ear")):
        if not x.overlap(tree(k)):bad.append((i,k))
    # In Blender's XY (top) view both eyes must straddle the axis of the
    # entire muzzle at the same distance. Check each cross-section as well.
    head=parts["Head and muzzle"][0]
    mids=head[:-2,:2].reshape(-1,32,2).mean(axis=1)
    eyes=np.array([parts[name][0][:,:2].mean(0) for name in ("Outer eye","Inner eye")])
    lateral=(eyes[0]-eyes[1])/np.linalg.norm(eyes[0]-eyes[1])
    assert abs((mids-eyes.mean(0))@lateral).max()<tolerance,i
    assert abs(np.linalg.norm(eyes[0]-eyes[1])-.89)<tolerance,i
    if i in (275,295,315,335):
        for pair in [('Front paw A','Front paw B'),('Hind paw A','Hind paw B'),('Near ear','Far ear')]:
            centers=[parts[name][0][:-2,:2].reshape(-1,32,2).mean(1) for name in pair]
            assert abs(((centers[0]+centers[1])*.5-eyes.mean(0))@lateral).max()<tolerance,(i,pair)
        for k in ['Body','Tail','Collar twist']:
            assert abs((parts[k][0][:,:2].mean(0)-eyes.mean(0))@lateral)<tolerance,(i,k)
print("292 poses, missed intersections",len(bad),bad[:20])
assert not bad
