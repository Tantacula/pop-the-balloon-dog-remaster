"""Replay recorded player commands against the original Windows game rules.

Run build.cmd --campaign and node playthrough.cjs record first.
The installed games and the user's progress are never opened for writing.
"""
import json,shutil,sys,tempfile,re,struct
from pathlib import Path
from test_desktop import TestGame

src=Path(__file__).resolve().parent
game=src.parent
win=game/'Win'
trace=src/'check/campaign'
archive=(game/'src/Original/levels.dat').read_bytes()
controls={'left':37,'jump':38,'right':39,'bark':32}
routes=json.loads((src/'check/routes.json').read_text())

def verify():
    assert (win/'levels.dat').read_bytes()==archive
    content=(game/'HTML/gameData.js').read_text(encoding='utf-8')
    levels=json.loads(content.split('=',1)[1].strip().rstrip(';'))['levels']
    pos,count=struct.unpack_from('<II',archive,len(archive)-8)
    parts={}
    for _ in range(count):
        _,a,n=struct.unpack_from('<III',archive,pos)
        end=archive.index(0,pos+12)
        parts[archive[pos+12:end].decode()]=archive[a:a+n]
        pos=end+1
    names=re.findall(r'"(p\d+)\.mod"',parts['startgame'].decode())
    assert len(names)==len(levels)==len(routes)==87
    ntiles=nitems=0
    for i,(name,level) in enumerate(zip(names,levels),1):
        assert name==level['name']==routes[str(i)]['name']
        data=parts[name]
        objects={'Dog_':('dog_',level['start'])}
        for x,y,t,d in level['tiles']:
            label=chr(65+x//26)+chr(65+x%26)+format(y,'02d')
            assert label not in objects
            objects[label]=(t+'bln',[d] if t=='r' else [])
            ntiles+=1
        for x,y,t,*args,label in level['extras']:
            assert label not in objects
            objects[label]=(t,[x,y,*args])
            nitems+=1
        # Encode the HTML placements back into the original object and
        # argument records, then compare every record with the data file.
        commands,params=data[80:].split(b'dnEC',1)
        actual=[commands[j:j+12] for j in range(0,len(commands),12)]
        expected=[b'doMC'+(t[::-1]+tag[::-1]).encode() for tag,(t,_) in objects.items()]
        assert sorted(actual)==sorted(expected),(i,name)
        args=params[4:-4]
        while args:
            label=args[:4][::-1].decode()
            _,values=objects.pop(label)
            assert values
            raw=label[::-1].encode()+b'_nrB'+struct.pack('<%di'%len(values),*values)+bytes(4)
            assert args.startswith(raw),(i,label,values)
            args=args[len(raw):]
        # p023 and p040 contain a red balloon with no direction record.
        # The default direction is zero in both games.
        assert all(not v or (t=='rbln' and v==[0]) for t,v in objects.values()),(i,name)
    print('Original, Win and HTML match:',len(levels),'boards,',ntiles,'platforms,',nitems,'objects',flush=True)

def setup(path):
    for file in ('PopWide.exe','PopHD.dll','Wide_8.dll'):shutil.copyfile(trace/file,path/file)
    for file in ('Pop.art','Pop.settings','PopFX.dat','Jester.ttf'):shutil.copyfile(win/file,path/file)
    shutil.copytree(win/'audio',path/'audio')

def run(path,number,inputs,extra=0,detail=False,data=None,press=1):
    r=routes[str(number)]
    if data is None:data=archive.replace(b'"p001.mod"',('"'+r['name']+'.mod"').encode(),1)
    (path/'levels.dat').write_bytes(data)
    shutil.copyfile(win/'savegame.dat',path/'savegame.dat')
    # Keep observing long chains of red arrows after the final key.
    stop=max(inputs[-1][0],r['end'][0]-75)+extra
    (path/'replay.txt').write_text(''.join(f'{at+extra} {at+extra+press} {controls[op]}\n' for at,op,*_ in inputs)
                                   +f'{stop} {stop+1} 0\n')
    for name in ['round.txt','draw-test.txt','mp3-test.txt']:(path/name).unlink(missing_ok=True)
    app=TestGame([str(path/'PopWide.exe')],path)
    try:
        assert app.wait(timeout=12)==0,(number,app.returncode)
    finally:
        if app.poll() is None:app.terminate()
        app.wait()
    events=[tuple(map(int,s.split())) for s in (path/'round.txt').read_text().splitlines()]
    frames=[tuple(map(int,s.split())) for s in (path/'draw-test.txt').read_text().splitlines()]
    if detail:
        print('Events',events[:45],'last',frames[-1:] or '-',flush=True)
        print('Dog',[(t,i) for t,i,_,_ in frames if i in (81,89,97,105,338,339,149,245,129) or
              258<=i<=335 and (i-258)%20 in (0,4,10) or 372<=i<=375][:70],flush=True)
    return events,frames

def main(args):
    verify()
    if 'verify' in args:return
    numbers=[int(i) for i in args if i.isdigit()] or range(1,88)
    wins=[];lost=[]
    reference=trace/'native.json'
    saved=json.loads(reference.read_text()) if reference.exists() else {}
    report=reference if 'match' in args or 'record' in args else trace/'rerun.json'
    checks=json.loads(report.read_text()) if report.exists() else {}
    choices=json.loads((trace/'choices.json').read_text()) if 'match' in args else {}
    with tempfile.TemporaryDirectory(dir=trace) as tmp:
        path=Path(tmp)
        setup(path)
        for number in numbers:
            r=routes[str(number)]
            inputs=r['inputs']
            previous=saved.get(str(number),{})
            press=1 if 'tap' in args else 2 if 'hold' in args else previous.get('press',1 if previous else 2)
            # The Windows keyboard is sampled one draw before the update
            # that consumes the key. HTML receives the action immediately.
            lead=next((int(s[5:]) for s in args if s.startswith('lead=')),previous.get('lead',0 if previous else 1))
            runs=choices.get(str(number)) or [r]
            for candidate in runs:
                inputs=candidate['inputs']
                events,frames=run(path,number,inputs,extra=-lead,detail='detail' in args,press=press)
                goal=next((t for t,i in events if i==16),None)
                if goal is not None and not any(i==13 and t<goal for t,i in events):
                    wins.append(number)
                    r.update(candidate)
                    break
                goal=None
            if goal is None:lost.append(number)
            elif choices:(src/'check/routes.json').write_text(json.dumps(routes,indent=1))
            checks[str(number)]=dict(name=r['name'],inputs=inputs,press=press,lead=lead,goal=goal,events=events,
                actions=[[t,i] for t,i,_,_ in frames if 258<=i<=335 and (i-258)%20 in (0,4,10)
                         or i in (81,89,97,105,338,339,476) or 372<=i<=375])
            report.write_text(json.dumps(checks))
            print(number,r['name'],goal,'expected',r['end'][0]+7,'start',inputs[0][0],flush=True)
    print('Confirmed',len(wins),'to review',lost)
    if lost:sys.exit(1)
if __name__=='__main__':main(sys.argv[1:])
