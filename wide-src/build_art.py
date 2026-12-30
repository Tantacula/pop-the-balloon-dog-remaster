"""Build the two game art sets and the offline viewer from saved Blender scenes."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
CHECK = ROOT/'wide-src/check'
CACHE = CHECK/'art-render'
DOG = 'Game Poses'
DOG_SHEETS = (81,97,113,129,149,161,182,203,224,245,258,278,298,318,341,357)


def run(cwd, *args):
    print('>', *args, flush=True)
    env = os.environ.copy()
    env.pop('POP_WEB_OUT', None)
    subprocess.run(args, cwd=cwd, env=env, check=True)


def find_blender():
    candidates = [os.getenv('BLENDER'), shutil.which('blender'),
                  r'D:\Util\Blender\blender.exe']
    base = Path(os.getenv('ProgramFiles',r'C:\Program Files'))/'Blender Foundation'
    candidates.extend(sorted(base.glob('Blender 5*/blender.exe'), reverse=True))
    for path in candidates:
        if path and Path(path).is_file():
            return Path(path).resolve()
    raise SystemExit('Set BLENDER to the path to blender.exe (tested with Blender 5.2).')


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def sources():
    gallery = ROOT/'Gallery'
    scenes = sorted((gallery/'World/Models').glob('*.blend'))
    if len(scenes)!=19:
        raise ValueError('Expected 19 Blender projects in Gallery/World/Models')
    return scenes + [gallery/(name+'.blend') for name in (DOG,'Balloon Dog','Balloon Rig')]


def sheets(name):
    if name==DOG:
        return [Path(f'Source/balloons/{i:03}.png') for i in DOG_SHEETS]
    return [Path('World/Sheets')/(name+ext) for ext in ('.png','.txt')]


def render_keys(models):
    # Only the Windows contact sheets are cached. The model previews and
    # WebGL streams are read from the current .blend files on every build.
    # A Git checkout may have LF or CRLF irrespective of the machine that
    # populated the cache. Only meaningful changes should trigger Cycles.
    def text_hash(path):
        return hashlib.sha256(path.read_text(encoding='utf8').encode('utf8')).hexdigest()
    code = text_hash(ROOT/'wide-src/blend_art.py')
    anchors = ''.join(text_hash(ROOT/'wide-src/balloons'/f) for f in ('bounds.txt','machines.txt'))
    return {p.stem:code+digest+(anchors if p.stem==DOG else '')
            for p,digest in models.items() if p.stem==DOG or p.parent.name=='Models'}


def cache_entry(folder, name, key):
    return [key, {p.as_posix():sha(folder/p) for p in sheets(name)}]


def render(stage, blender, keys, force):
    index = CACHE/'index.json'
    old = json.loads(index.read_text()) if index.exists() and not force else {}
    new = {}
    changed = []
    gallery = stage/'Gallery'
    for name,key in keys.items():
        valid = (name in old and all((CACHE/p).is_file() for p in sheets(name))
                 and cache_entry(CACHE,name,key)==old[name])
        if valid:
            for p in sheets(name):
                (gallery/p).parent.mkdir(parents=True,exist_ok=True)
                shutil.copyfile(CACHE/p,gallery/p)
        else:
            changed.append(name)
    print('Windows render queue:',changed or 'all sheets current',flush=True)
    if changed:
        run(stage,*blender,'wide-src/blend_art.py','--','Gallery',*changed)
    CACHE.mkdir(parents=True, exist_ok=True)
    for name,key in keys.items():
        new[name] = cache_entry(gallery,name,key)
        if name in changed:
            for p in sheets(name):
                (CACHE/p).parent.mkdir(parents=True,exist_ok=True)
                shutil.copyfile(gallery/p,CACHE/p)
    temp = index.with_suffix('.tmp')
    temp.write_text(json.dumps(new,indent=2))
    temp.replace(index)


def inputs(stage,models):
    # Keep compiler intermediates, browser profiles and renders out of the
    # playable folders. Never copy player data into the staging directory.
    patterns = ['wide-src/*.cjs','wide-src/*.cmd','wide-src/*.cpp',
                'wide-src/*.h','wide-src/*.c','wide-src/*.def','wide-src/*.rc',
                'wide-src/*.manifest','wide-src/*.asm','wide-src/gallery.html',
                'wide-src/balloons/*.txt','src/Original/*','Win/Jester.ttf',
                'Win/levels.dat','Win/audio/*.mp3','HTML/*.html','HTML/*.css',
                'HTML/*.js','HTML/ui/*.png','Gallery/Clips.csv','Gallery/World/layout.tsv',
                'Gallery/World/export.py','Gallery/Viewer/*.js','Gallery/Viewer/*.css']
    files = set(models)
    files.update(ROOT/'wide-src'/name for name in (
        'build.py','blend_art.py','webbuild.py','export_gallery.py','gallery.py'))
    for pattern in patterns:
        files.update(p for p in ROOT.glob(pattern) if p.is_file())
    for source in files:
        dest=stage/source.relative_to(ROOT)
        dest.parent.mkdir(parents=True,exist_ok=True)
        shutil.copyfile(source,dest)
    shutil.copytree(stage/'wide-src/balloons',stage/'Gallery/Source/balloons')
    (stage/'wide-src/check').mkdir()


def publish(stage, files):
    # Preserve the last working build if a file is locked, including a DLL
    # held open by a running copy of PopWide.
    changed=[]
    for rel in files:
        src, dest = stage/rel, ROOT/rel
        if not src.is_file() or src.stat().st_size==0:
            raise ValueError(f'Empty output: {rel}')
        if not dest.is_file() or sha(src)!=sha(dest):
            changed.append(rel)
    backups=stage/'previous'
    installed=[]
    try:
        for rel in changed:
            dest=ROOT/rel
            dest.parent.mkdir(parents=True,exist_ok=True)
            if dest.exists():
                (backups/rel).parent.mkdir(parents=True,exist_ok=True)
                shutil.copyfile(dest,backups/rel)
            (stage/rel).replace(dest)
            installed.append(rel)
    except BaseException:
        for rel in reversed(installed):
            if (backups/rel).exists():
                (backups/rel).replace(ROOT/rel)
            else:
                (ROOT/rel).unlink()
        raise
    print('Updated',len(changed),'files.',flush=True)


def build(stage,force,check_only):
    blender=[str(find_blender()),'-b','--factory-startup','--disable-autoexec',
             '--python-exit-code','1','-P']
    models={p:sha(p) for p in sources()}
    inputs(stage,models)
    src=stage/'wide-src'
    run(src,'cmd.exe','/d','/c','build-art-tools.cmd')
    render(stage,blender,render_keys(models),force)
    run(src,str(src/'paint.exe'),'check/Pop.art')
    run(src,str(src/'gallery.exe'),'hd','frames')
    (src/'check/Pop.art').replace(stage/'Win/Pop.art')
    run(stage,*blender,'wide-src/webbuild.py')
    run(stage,'node','wide-src/web_test.cjs')
    run(stage,'node','wide-src/check_morph.cjs')
    run(stage,*blender,'Gallery/World/export.py')
    run(stage,*blender,'wide-src/export_gallery.py')
    run(stage,sys.executable,'-B','wide-src/gallery.py')
    run(stage,'node','wide-src/gallery-test.cjs')
    run(stage,'node','wide-src/web_browser.cjs','palette','default')
    run(stage,'node','wide-src/web_browser.cjs','fuse','default','bake')
    outputs=['Win/Pop.art','HTML/meshes.js','HTML/poses.js','HTML/gameData.js',
             'Gallery/Gallery.html','Gallery/World/Scenes.csv','Gallery/Balloon Dog.glb']
    # Keep the loader and the atlas together when upgrading from a previous
    # format. Ordinary art edits can still reuse the installed DLL.
    def format_id(path):
        if not path.is_file():
            return None
        with path.open('rb') as stream:
            return stream.read(4)
    new_format = format_id(ROOT/'Win/Pop.art') != format_id(stage/'Win/Pop.art')
    if (force or new_format or not (ROOT/'Win/PopHD.dll').is_file()
            or not (ROOT/'wide-src/fuse.bin').is_file()
            or sha(src/'fuse.bin') != sha(ROOT/'wide-src/fuse.bin')):
        run(src,'cmd.exe','/d','/c','build.cmd','--release')
        (src/'check/release/PopHD.dll').replace(stage/'Win/PopHD.dll')
        outputs.extend(['wide-src/fuse.bin','Win/PopHD.dll'])
    for pattern,count in [('Gallery/World/Frames/*.png',498),('Gallery/World/GLB/*.glb',35),
                          ('Gallery/Viewer/Geometry/*.js',50),('HTML/ui/*.png',21)]:
        found=sorted(stage.glob(pattern))
        if len(found)!=count:
            raise ValueError(f'Expected {count} files matching {pattern}, got {len(found)}')
        outputs.extend(p.relative_to(stage) for p in found)
    for path,digest in models.items():
        if sha(path)!=digest or sha(stage/path.relative_to(ROOT))!=digest:
            raise RuntimeError(f'{path.name} changed during the build. Save and run again.')
    if not check_only:
        publish(stage,outputs)
    print('Checks passed.' if check_only else 'Art ready. Reload Gallery/Gallery.html and HTML/index.html.',flush=True)


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--force',action='store_true',help='Render even unchanged projects')
    parser.add_argument('--check',action='store_true',help='Build and test without installing the outputs')
    args=parser.parse_args()
    CHECK.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='art-',dir=CHECK) as tmp:
        build(Path(tmp),args.force,args.check)
