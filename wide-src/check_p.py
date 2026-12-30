import bpy
from mathutils.bvhtree import BVHTree
for o in bpy.data.objects:
    if o.type=='MESH' and o.name.startswith('P '):
        p=[tuple(f.vertices) for f in o.data.polygons]
        b=BVHTree.FromPolygons([v.co for v in o.data.vertices],p)
        hit=[(i,j)for i,j in b.overlap(b) if not set(p[i]).intersection(p[j])]
        print(o.name,len(hit),hit[:2])
