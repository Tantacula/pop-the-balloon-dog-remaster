"""Read the authored Blender scenes. No .blend is ever written by the build."""
from pathlib import Path
import sys
import bpy
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
GALLERY = ROOT/'Gallery'
WORLD = GALLERY/'World'
BATCH = [81,97,113,129,149,161,182,203,224,245,258,278,298,318,341,357,376]


def open_project(path, prefix=None):
    bpy.ops.wm.open_mainfile(filepath=str(path), load_ui=False, use_scripts=False)
    if prefix:
        bpy.context.window.scene = next(s for s in bpy.data.scenes if s.name.startswith(prefix))
    scene = bpy.context.scene
    scene.frame_set(scene.frame_start)
    return scene


def moon_pixels():
    image = next(im for im in bpy.data.images if im.packed_file and list(im.size)==[304,304])
    pixels = np.empty((304,304,4), dtype=np.float32)
    image.pixels.foreach_get(pixels.ravel())
    return np.rint(np.clip(np.flipud(pixels[:,:,:3]),0,1)*255).astype('u1').tobytes()


def bounds():
    path = ROOT/'wide-src/balloons'
    boxes = {i: row for i, *row in np.loadtxt(path/'bounds.txt', dtype=int)}
    for j,row in enumerate(np.loadtxt(path/'machines.txt', dtype=int)):
        boxes[j+129] = row
    return boxes


def points(mesh, matrix):
    xyz = np.empty((len(mesh.vertices),3), dtype=np.float32)
    mesh.vertices.foreach_get('co', xyz.ravel())
    return xyz @ matrix[:3,:3].T + matrix[:3,3]


def meshes(objects):
    graph = bpy.context.evaluated_depsgraph_get()
    for obj in objects:
        if obj.type == 'MESH' and not obj.hide_render:
            yield obj.evaluated_get(graph)


def render(scene, path):
    path.parent.mkdir(parents=True, exist_ok=True)
    scene.render.filepath = str(path)
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGBA'
    scene.render.film_transparent = True
    scene.render.use_compositing = False
    scene.render.use_sequencer = False
    bpy.ops.render.render(write_still=True, scene=scene.name)
    if not path.is_file():
        raise RuntimeError(f'Missing render {path}')


def render_world(path, folder):
    scene = open_project(path, '01 ')
    width, height = scene.render.resolution_x, scene.render.resolution_y
    rows = []
    for group in scene.collection.children:
        root = next(o for o in group.objects if 'sprite' in o)
        w,h = (root['width']+2)*3, (root['height']+2)*3
        x = round((width-w)/2 + 120*root.location.x)
        y = round((height-h)/2 - 120*root.location.z)
        if x<0 or y<0 or x+w>width or y+h>height:
            raise ValueError(f'{group.name} is outside the sprite sheet')
        rows.append(f"{root['sprite']} {path.stem}.png {x} {y} {w} {h}\n")
    render(scene, folder/(path.stem+'.png'))
    (folder/(path.stem+'.txt')).write_text(''.join(rows), encoding='ascii')


def render_dog(folder):
    scene = open_project(GALLERY/'Game Poses.blend')
    boxes = bounds()
    # Freeze the evaluated shape keys in a separate collection. Render a
    # whole contact sheet at once with the project's own materials and camera.
    originals = [o for o in scene.objects if o.type == 'MESH']
    for first,stop in zip(BATCH, BATCH[1:]):
        if first==318:
            stop=338
        rows = (stop-first+3)//4
        batch = bpy.data.collections.new('Render sheet')
        scene.collection.children.link(batch)
        for i in range(first, stop):
            scene.frame_set(i)
            parts = []
            for ob in meshes(originals):
                matrix = np.array(ob.matrix_world)
                parts.append((ob.name, bpy.data.meshes.new_from_object(ob),
                              points(ob.data, matrix), tuple(ob.color)))
            if len(parts)!=14:
                raise ValueError(f'Expected 14 dog parts at {i}')
            xyz = np.vstack([v for _,_,v,_ in parts])
            l,t,r,b = boxes[i]
            scale = (r-l)*.1/np.ptp(xyz[:,0])
            factors = [scale,scale,(b-t)*.1/np.ptp(xyz[:,2])]
            center = (xyz.min(0)+xyz.max(0))*.5
            row,col = divmod(i-first,4)
            x = (col-1.5)*144-.5*((r-l)%2)
            y = (row+.5-rows/2)*144-.5*((b-t)%2)
            for name,mesh,v,color in parts:
                mesh.vertices.foreach_set('co', np.asarray((v-center)*factors,dtype=np.float32).ravel())
                mesh.update()
                copy = bpy.data.objects.new(name,mesh)
                copy.location = (x*.1,0,-y*.1)
                copy.color = color
                batch.objects.link(copy)
        scene.camera.data.ortho_scale = max(4,rows)*14.4
        scene.camera.location = (0,-40,0)
        scene.render.resolution_x,scene.render.resolution_y = 1728,rows*432
        scene.cycles.samples = 16 if 258<=first<=318 else 14
        for group in scene.collection.children:
            if group!=batch and any(o.type=='MESH' for o in group.objects):
                group.hide_render=True
        render(scene,folder/f'{first:03}.png')
        for group in scene.collection.children:
            group.hide_render=False
        for ob in list(batch.objects):
            mesh = ob.data
            bpy.data.objects.remove(ob,do_unlink=True)
            bpy.data.meshes.remove(mesh)
        bpy.data.collections.remove(batch)


if __name__ == '__main__':
    dest,*selected = sys.argv[sys.argv.index('--')+1:]
    dest = Path(dest).resolve()
    for path in sorted((WORLD/'Models').glob('*.blend')):
        if not selected or path.stem in selected:
            render_world(path, dest/'World/Sheets')
    if not selected or 'Game Poses' in selected:
        render_dog(dest/'Source/balloons')
