"""Replay small diagnostic boards using the native game logic in --timing only."""
from pathlib import Path
import struct,sys,shutil,tempfile,ctypes,time
from test_desktop import TestGame
from ctypes import wintypes as W
src=Path(__file__).resolve().parent
timing=src/'check/timing'
win=src.parent/'Win'
user=ctypes.windll.user32

def board(items):
    data=bytearray((win/'levels.dat').read_bytes())
    p=struct.unpack_from('<I',data,len(data)-8)[0]
    while not data.startswith(b'p001\0',p+12):p=data.index(0,p+12)+1
    _,a,n=struct.unpack_from('<III',data,p)
    b=data[a:a+80]
    args=bytearray()
    for typ,tag,*vals in items:
        b.extend(b'doMC'+typ[::-1].encode()+tag[::-1].encode())
        if vals:args.extend(tag[::-1].encode()+b'_nrB'+struct.pack('<'+'i'*len(vals),*vals)+bytes(4))
    b.extend(b'dnEC\x0f\0\0\0'+args+bytes(4))
    if len(b)>n:
        # Borrow the body of an unused large board in this short run.
        q=p
        while struct.unpack_from('<I',data,q+8)[0]<len(b):q=data.index(0,q+12)+1
        a=struct.unpack_from('<I',data,q+4)[0]
        struct.pack_into('<I',data,p+4,a)
    data[a:a+len(b)]=b
    struct.pack_into('<I',data,p+8,len(b))
    return data

def scenario(name):
    if name in ('level5','level46','level46-bark','level54','level23','level78','level60'):
        # Reference layouts, unchanged. Pick the requested model for the first screen.
        level,steps={
            'level5':('p005',[(2500,5800,38)]),
            'level46':('p053',[(2400,2520,37),(2900,3020,38),(4200,4330,32)]),
            'level46-bark':('p053',[(2400,2520,39),(2820,2940,39),(3240,3360,38),
                                   (6750,6870,32),(7650,7770,39),(8050,8170,38),
                                   (12200,12320,39),(12630,12750,38),(14500,14620,32)]),
            'level54':('p061',[(2450,2560,39),(3000,3170,38),(4220,4390,32),(4950,5700,38)]),
            'level60':('p067',[(2450,2560,39),(3000,4600,38),(5030,5200,32)]),
            'level23':('p024',[(7130,10130,38)]),
            'level78':('p086',[(2500,2630,38)]),
        }[name]
        data=(win/'levels.dat').read_bytes().replace(b'"p001.mod"',b'"'+level.encode()+b'.mod"',1)
        return data,steps
    opt=name.split('-')
    tiles={(6,1):'s',(5,1):'g',(4,1):'g',(3,1):'g',(2,1):'e'}
    extras=[]
    steps=[(2500,2630,38)]
    kind=opt[0]
    dog=(6,1,2)
    if kind=='cat':
        # Dog lands at (5,3). Keep the approach clear even when testing
        # the square behind the usual start. Offsets use the level grid.
        dx,dy={'left':(-1,0),'right':(1,0),'up':(0,-1),'down':(0,1),
               'corner':(-1,1),'nw':(-1,-1),'ne':(1,-1),'se':(1,1),
               'far':(-2,0),'same':(0,0)}[opt[1]]
        dog=(5,4,0) if dx==1 else (6,3,2)
        tiles={dog[:2]:'s',(5,3):'g',(4,3):'g',(3,3):'g',(2,3):'e',(5+dx,3+dy):'g'}
        if 'red' in opt:tiles[5,3]='r'
        if 'yellow' in opt:tiles[5,3]='y'
        if 'exit' in opt:
            tiles[5,3]='e'
            del tiles[2,3]
        extras=[('kity','O000',5+dx,3+dy)]
        if 'match' in opt:extras.append(('matc','O001',5,3))
        if 'port' in opt:extras.extend([('dflt','def0',5,3),('dflt','def1',3,3)])
        if 'pair' in opt:
            tiles[5,4]='g'
            extras.append(('kity','O001',5,4))
    elif kind=='fuse':
        tiles[4,2]='g'
        extras=[('fire','O000',4,2)]
    elif kind=='diagonal':
        for j,(x,y) in enumerate([(5,1),(4,1),(4,0),(3,1),(4,3)]):
            tiles[x,y]='g'
            extras.append(('kity','O00'+str(j),x,y))
        tiles[5,3]='g'
        extras.append(('bhiv','O005',5,3))
        steps=[(2410,2540,32),(3070,4310,38)]
    elif kind=='cross':
        tiles[6,3]='g'
        extras=[('kity','O000',5,1),('bhiv','O001',6,3)]
        when=5500 if 'late' in opt else 2400
        steps=[(when,when+120,32),(when+620,when+1900,38)]
    elif kind=='many':
        extras=[('kity','O00'+str(j),x,y) for j,(x,y) in enumerate([(5,1),(4,1),(5,0),(6,2),(7,1)])]
        for _,_,x,y in extras:tiles[x,y]='g'
    elif kind=='dflt':
        extras=[('dflt','def0',5,1),('dflt','def1',3,1)]
        if 'cat' in opt or 'fire' in opt:
            tiles[2,1]='g'
            tiles[1,1]='e'
            extras.append(('kity' if 'cat' in opt else 'fire','O001',2,1))
    elif kind=='volt':
        pos={'west':(7,1),'east':(3,1)}.get(opt[-1],(5,3))
        if 'south' in opt:
            dog=(6,3,2)
            tiles={(x,y+2):t for (x,y),t in tiles.items()}
            pos=(5,1)
        tiles[pos]='g'
        extras=[('batt','O000',*pos)]
        if 'late' in opt:steps=[(3220,3330,38)]
        if 'after' in opt:steps=[(3300,3420,38)]
    elif kind=='swarm':
        pos=(5,2) if 'near' in opt else (4,2)
        tiles[pos]='g'
        extras=[('bhiv','O000',*pos)]
        # A completely empty replay enables the timing build's demo.
        steps=[(2440,2570,37)]
    elif kind=='quills':
        for x in range(3,6):
            for y in range(1,4):tiles[x,y]='g'
        extras=[('porc','O000',5,2)]
        steps=[(2440,2570,32)]
    elif kind=='chain':
        tiles[4,2]=tiles[3,2]=tiles[3,3]='g'
        extras=[('matc','O000',5,1),('matc','O001',4,2),('fire','O002',3,3)]
        steps=[(2440,2570,32)]
    elif kind=='hot':
        if 'red' in opt:tiles[5,1]='r'
        if 'exit' in opt:
            tiles[5,1]='e'
            del tiles[2,1]
        tiles[6,2]='g'
        extras=[('fire','O000',6,2)]
    elif kind=='sawb':
        tiles[5,0]=tiles[5,4]='g'
        extras=[('sawb','S001',5,0,5,4)]
        if 'clear' in opt:steps=[(3450,3550,38)]
        if 'meet' in opt:
            tiles[5,2]='g'
            dog=(6,2,2)
            tiles.pop((6,1))
            tiles[6,2]='s'
    elif kind=='miss':tiles.pop((5,1))
    elif kind=='red':tiles[5,1]='r'
    elif kind=='yellow':tiles[5,1]='y'
    elif kind=='win':steps=[(2500,5500,38)]
    else:
        extras=[(kind,'O000',5,1)]
        if kind in ('fire','matc'):extras.append((kind,'O001',4,1))
    if 'bark' in opt:steps=[(2460,2580,32),(3650,3790,38)]
    if 'back' in opt:steps=[(2400,2530,37),(2800,2930,37),(3200,3340,32)]
    if 'hold' in opt:steps=[(2400,7600,38)]
    if 'wait' in opt:steps=[(3450,3550,32)]
    if kind=='dflt' and 'near' in opt:steps=[(2400,2520,38),(3750,3900,32)]
    items=[]
    for (x,y),t in sorted(tiles.items()):
        items.append((t+'bln','A'+chr(x+65)+'%02d'%y,*([2] if t=='r' else [])))
        items.extend(e for e in extras if e[2:4]==(x,y))
    items.append(('dog_','Dog_',*dog))
    return board(items),steps
def run(name):
    data,steps=scenario(name)
    with tempfile.TemporaryDirectory(dir=timing) as tmp:
        path=Path(tmp)
        for f in ('PopWide.exe','PopHD.dll','Wide_8.dll'):shutil.copyfile(timing/f,path/f)
        for f in ('Pop.art','Pop.settings','PopFX.dat','Jester.ttf','savegame.dat'):shutil.copyfile(win/f,path/f)
        shutil.copytree(win/'audio',path/'audio')
        (path/'levels.dat').write_bytes(data)
        (path/'replay.txt').write_text(''.join('%s %s %s\n'%s for s in steps))
        app=TestGame([str(path/'PopWide.exe')],path)
        wins=[]
        @ctypes.WINFUNCTYPE(W.BOOL,W.HWND,W.LPARAM)
        def select(hwnd,_):
            pid=W.DWORD()
            user.GetWindowThreadProcessId(hwnd,ctypes.byref(pid))
            if pid.value==app.pid:
                t=ctypes.create_unicode_buffer(256)
                user.GetWindowTextW(hwnd,t,256)
                if 'pop' in t.value.lower():wins.append(hwnd)
            return 1
        try:
            time.sleep(1.7)
            app.windows(select)
            if not wins:raise ValueError((name,app.poll()))
            h=wins[0]
            for k in (13,13,112,112,13,13,112,13):
                user.PostMessageW(h,256,k,1|(user.MapVirtualKeyW(k,0)<<16));time.sleep(.09)
                user.PostMessageW(h,257,k,0xc0000001|(user.MapVirtualKeyW(k,0)<<16));time.sleep(.68)
            long_run=name in ('win','miss','chain','fuse-long','level46') or name.startswith('dflt-')
            time.sleep(26 if name=='level46-bark' else 17 if long_run else 9)
            user.PostMessageW(h,16,0,0)
            time.sleep(.35)
        finally:
            if app.poll()==None:app.terminate()
            app.wait()
        log=path/'draw-test.txt'
        meta=(path/'mp3-test.txt').read_text().splitlines()
        print('MP3',meta[:5],'events',len(meta)-1,flush=True)
        assert meta[0]=='loaded 25'
        if not (path/'events.txt').exists():print('No audio calls',name,app.returncode,log.exists(),log.stat().st_size if log.exists() else 0)
        assert (path/'events.txt').is_file()
        print(name,app.returncode,log.stat().st_size,flush=True)
        shutil.copyfile(log,timing/(name+'.txt'))
        if (path/'events.txt').exists():shutil.copyfile(path/'events.txt',timing/(name+'.events'))
def retry(name):
    for j in range(3):
        try:return run(name)
        except ValueError:
            if j==2:print('Not started:',name,flush=True)
            time.sleep(.8)
if __name__=='__main__':
    for name in sys.argv[1:]:retry(name)
