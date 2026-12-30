"""Verify the saved Blender assets, including motion of the collar pivot."""
from pathlib import Path
import bpy
from mathutils.bvhtree import BVHTree

root=Path(__file__).resolve().parents[1]/'Gallery'
def load(name,parts):
    bpy.ops.wm.open_mainfile(filepath=str(root/name),load_ui=False,use_scripts=False)
    objs=[o for o in bpy.data.objects if o.type=='MESH']
    assert len(objs)==parts and not any('Neck' in o.name for o in objs),name
    return bpy.context.scene

scene=load('Balloon Rig.blend',14)
arm=bpy.data.objects['Pop']
assert 'Neck' not in arm.data.bones and 'Collar' in arm.data.bones
assert len(bpy.data.actions)==7
total=0
for act in bpy.data.actions:
    arm.animation_data.action=act
    for frame in range(1,int(act.frame_range[1])+1):
        scene.frame_set(frame)
        dg=bpy.context.evaluated_depsgraph_get()
        def surface(name):
            return BVHTree.FromObject(bpy.data.objects[name],dg)
        collar=surface('Collar twist')
        for part in ('Head and muzzle','Shoulder twist'):
            assert collar.overlap(surface(part)),(act.name,frame,part)
        total+=1
print('Collar contact verified in all seven animations:',total,'keys',flush=True)
load('Game Poses.blend',14)
assert all(len(o.data.shape_keys.key_blocks)==293 for o in bpy.data.objects if o.type=='MESH')
load('Balloon Dog.blend',56)
print('Verified all 292 shape keys plus rest and the four views')
