"""Verify the publication file set and smoke-test a clean, muted Windows folder."""
import ctypes
from ctypes import wintypes
from pathlib import Path
import shutil
import subprocess
import tempfile
import time
from test_desktop import TestGame

src = Path(__file__).resolve().parent
repo = src.parent
win = repo / 'Win'

def release_files():
    files = subprocess.check_output([
        'git', '-C', str(repo), 'ls-files', '-z', '--cached', '--others', '--exclude-standard'
    ]).decode().split('\0')
    files = set(filter(None, files))
    allowed = set()
    for line in (repo / '.gitignore').read_text(encoding='utf8').splitlines():
        if line.startswith('/') and not line.endswith('/'):
            allowed.discard(line[1:])
        if line.startswith('!/') and not line.endswith('/'):
            pattern = line[2:]
            if '*' in pattern:
                allowed.update(p.relative_to(repo).as_posix() for p in repo.glob(pattern) if p.is_file())
            else:
                allowed.add(pattern)
    assert files == allowed, files ^ allowed
    assert all(f.isascii() for f in files)
    assert {f for f in files if f.startswith('src/')} == {
        'src/Original/' + name for name in ('Pop.exe', 'ZGFX_8.DLL', 'media.dat', 'levels.dat')}
    assert {'wide-src/build.py', 'wide-src/points.asm', 'wide-src/fuse.bin'} <= files
    for folder in ('Win', 'HTML', 'wide-src', 'src/Original', 'Gallery'):
        version = {f for f in files if f.startswith(folder + '/')}
        for name in version:
            local = repo / name
            assert local.is_file() and local.stat().st_size and not local.is_symlink(), name
        print(folder, len(version), 'files verified', flush=True)
    assert len([f for f in files if f.endswith('.blend')]) == 22
    assert not files.intersection({'wide-src/balloon.py','wide-src/poses.py'})
    assert {'build-art.cmd', 'Gallery/Gallery.html', 'Gallery/Viewer/Geometry/catalog.js',
            'Gallery/Game Poses.blend', 'Gallery/World/export.py'} <= files
    assert {f for f in files if f.startswith('Gallery/World/Frames/')} == {
        f'Gallery/World/Frames/{i:03}.png' for i in range(22, 520)}
    assert not any(f.startswith(('Gallery/Source/', 'Gallery/World/Sheets/')) for f in files)
    for name in ('Original', 'Promo', 'wide-src/check', 'Win/Pop.settings', 'Win/savegame.dat', 'dist'):
        assert name not in files
        assert not any(f.startswith(name + '/') for f in files)
    web = {f[5:] for f in files if f.startswith('HTML/') and not f.endswith(('.md', '.txt'))}
    dist = repo / 'dist'
    if dist.exists():
        assert {p.relative_to(dist).as_posix() for p in dist.rglob('*') if p.is_file()} == web | {'.nojekyll'}
        for name in web:
            assert (dist / name).read_bytes() == (repo / 'HTML' / name).read_bytes(), name
    print(len(files), 'repository files OK', flush=True)
    if not subprocess.check_output(['git', '-C', str(repo), 'ls-files', '--others', '--exclude-standard']):
        (src / 'check').mkdir(exist_ok=True)
        with tempfile.TemporaryDirectory(dir=src / 'check') as tmp:
            clean = Path(tmp)
            subprocess.run(['git', '-C', str(repo), 'checkout-index', '--all',
                            '--prefix=' + clean.as_posix() + '/'], check=True)
            assert {p.relative_to(clean).as_posix() for p in clean.rglob('*') if p.is_file()} == files
            # Compare build inputs and runtime files. Documentation and local
            # ignore rules can have unrelated, unstaged changes.
            for name in files - {'README.md', '.gitignore'}:
                work = (repo / name).read_bytes()
                staged = (clean / name).read_bytes()
                if Path(name).suffix.lower() not in ('.blend','.glb','.png','.ttf','.mid','.mp3','.exe','.dll','.art','.dat','.bin','.poplvl'):
                    staged, work = (data.replace(b'\r\n', b'\n') for data in (staged, work))
                assert staged == work, name
            subprocess.run(['node', 'wide-src/gallery-test.cjs'], cwd=clean, check=True)
            subprocess.run(['node', 'build.mjs'], cwd=clean, check=True)
            site = clean / 'dist'
            assert {p.relative_to(site).as_posix() for p in site.rglob('*') if p.is_file()} == web | {'.nojekyll'}
            for name in web:
                assert (site / name).read_bytes() == (clean / 'HTML' / name).read_bytes(), name
            print('Clean Git index build OK', flush=True)

def launch():
    # Keep the actual release EXE. The timing DLL logs effects without sending
    # them to a device. No MIDI files, registration or saves enter this test.
    with tempfile.TemporaryDirectory(dir=src / 'check') as tmp:
        folder = Path(tmp)
        for name in ('PopWide.exe', 'Wide_8.dll', 'Pop.art', 'PopFX.dat', 'levels.dat', 'Jester.ttf'):
            shutil.copyfile(win / name, folder / name)
        shutil.copytree(win / 'audio', folder / 'audio')
        shutil.copyfile(src / 'check' / 'timing' / 'PopHD.dll', folder / 'PopHD.dll')
        app = TestGame([str(folder / 'PopWide.exe')], folder)
        user = ctypes.windll.user32
        windows = []

        @ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)
        def find(hwnd, _):
            pid = wintypes.DWORD()
            user.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
            if pid.value == app.pid and user.IsWindowVisible(hwnd):
                title = ctypes.create_unicode_buffer(256)
                user.GetWindowTextW(hwnd, title, 256)
                if 'pop' in title.value.lower():
                    windows.append(hwnd)
            return 1

        try:
            time.sleep(2.5)
            app.windows(find)
            assert windows and app.poll() is None, 'No game window'
            for key in (13, 13, 112, 112, 13, 13, 112, 13):
                scan = user.MapVirtualKeyW(key, 0) << 16
                user.PostMessageW(windows[0], 256, key, 1 | scan)
                time.sleep(.09)
                user.PostMessageW(windows[0], 257, key, 0xc0000001 | scan)
                time.sleep(.68)
            time.sleep(4)
            assert app.poll() is None
            user.PostMessageW(windows[0], 16, 0, 0)
            app.wait(timeout=5)
        finally:
            time.sleep(.5)
            if app.poll() is None:
                app.terminate()
            app.wait()
        log = folder / 'draw-test.txt'
        ids = {int(line.split()[6]) for line in log.read_text().splitlines() if len(line.split()) >= 7}
        assert {376,392} <= ids, sorted(ids)
        print('Clean PopWide.exe launch and first board on a private desktop with silent timing DLL OK')

if __name__ == '__main__':
    release_files()
    launch()
