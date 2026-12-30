"""Silent end-to-end checks for the --timing build, in a disposable game folder."""
import ctypes as C
from ctypes import wintypes as W
from pathlib import Path
import shutil,struct,tempfile,time,sys
from test_desktop import TestGame

src=Path(__file__).resolve().parent
win=src.parent/'Win'
trace=src/'check/timing'
user=C.windll.user32

def directory(data):
    p,count=struct.unpack_from('<II',data,len(data)-8)
    entries={}
    for i in range(count):
        _,a,n=struct.unpack_from('<III',data,p)
        end=data.index(0,p+12)
        entries[data[p+12:end].decode()]=data[a:a+n]
        p=end+1
    return entries

def run(case):
    custom=case!='campaign'
    downloaded=case=='download'
    with tempfile.TemporaryDirectory(dir=trace) as tmp:
        root=Path(tmp)
        for f in ('PopWide.exe','PopHD.dll','Wide_8.dll'):
            shutil.copyfile(trace/f,root/f)
        for f in ('Pop.art','Pop.settings','PopFX.dat','Jester.ttf','savegame.dat','levels.dat'):
            shutil.copyfile(win/f,root/f)
        shutil.copytree(win/'audio',root/'audio')
        # No MIDI folder and a logger in place of the sound mixer.
        args=[str(root/'PopWide.exe')]
        if custom:
            sample=root/'Пробный уровень.poplvl'
            source=win/'Levels/First flight.poplvl'
            if downloaded:
                source=max((src/'check').glob('levels-*/Редактор 1.poplvl'),key=lambda f:f.stat().st_mtime)
            shutil.copyfile(source,sample)
            if case=='silent':
                sample.write_text(sample.read_text().replace('POP! 1\n','POP! 1\nmusic 0\n'))
            args.append(str(sample))
        (root/'replay.txt').write_text('2500 8400 38\n')
        app=TestGame(args,root if not custom else trace)
        wins=[]
        @C.WINFUNCTYPE(W.BOOL,W.HWND,W.LPARAM)
        def find(hwnd,_):
            pid=W.DWORD()
            user.GetWindowThreadProcessId(hwnd,C.byref(pid))
            if pid.value==app.pid:
                title=C.create_unicode_buffer(256)
                user.GetWindowTextW(hwnd,title,256)
                if title.value:wins.append((hwnd,title.value))
            return 1
        try:
            time.sleep(2)
            app.windows(find)
            print(case,wins,app.poll(),flush=True)
            h=next((x for x,title in wins if 'pop' in title.lower()),0)
            assert h and app.poll() is None
            if custom:
                archive,=root.glob('L??????/lv')
                music=next((int(line.split()[1]) for line in sample.read_text().splitlines() if line.startswith('music ')),1)
                fx=archive.with_name('fx')
                if music==1:assert not fx.exists()
                else:
                    track=f'midi/balloon{music-1}.mid' if music else f'{archive.parent.name}/quiet.mid'
                    assert fx.read_bytes()==(win/'PopFX.dat').read_bytes().replace(b'midi/balloon0.mid',track.encode())
                pack=directory(archive.read_bytes())
                assert pack['startgame'].count(b"'IDNT'")==2
                assert b'l001' in pack['startgame'] and b'iwin' in pack['startgame']
                assert b'doMCnlbr' in pack['p001']
                if downloaded:
                    assert b'doMCbwas' in pack['p001'] and pack['p001'].count(b'doMCtlfd')==2
                else:assert b'doMCytik' in pack['p001']
                start=(27,25) if downloaded else (28,24)
                assert pack['p001'].endswith(b'_goD_nrB'+struct.pack('<5i',*start,2,0,0))
            for k in (13,13,112,112,13,13,112,13):
                user.PostMessageW(h,256,k,1|(user.MapVirtualKeyW(k,0)<<16))
                time.sleep(.09)
                user.PostMessageW(h,257,k,0xc0000001|(user.MapVirtualKeyW(k,0)<<16))
                time.sleep(.68)
            time.sleep(13 if custom else 4)
            app.windows(find)
            print('Running',wins,app.poll(),flush=True)
            assert app.poll() is None
            user.PostMessageW(h,16,0,0)
            app.wait(timeout=4)
        finally:
            if app.poll() is None:app.terminate()
            app.wait()
        log=root/'draw-test.txt'
        if log.exists():shutil.copyfile(log,trace/(case+'.txt'))
        ids={int(line.split()[6]) for line in log.read_text().splitlines() if len(line.split())>=7}
        print('IDs',sorted(i for i in ids if 375<=i<=510),'exit',app.returncode,flush=True)
        assert 376 in ids and 392 in ids
        if custom:
            if downloaded:assert 483 in ids and 69 in ids
            assert 475 in ids and 393 in ids and 477 in ids and 455 in ids
            assert (win/'savegame.dat').read_bytes()==(root/'savegame.dat').read_bytes()
            assert not list(root.glob('L??????'))
        assert (win/'levels.dat').read_bytes()==(root/'levels.dat').read_bytes()
        assert (win/'PopFX.dat').read_bytes()==(root/'PopFX.dat').read_bytes()

if __name__=='__main__':
    for case in sys.argv[1:] or ['custom','campaign']:
        assert case in ('custom','campaign','download','silent')
        run(case)
