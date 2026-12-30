"""Check per-object fuse frames against the original Windows explosion tick."""
from campaign import run,setup,trace,tempfile,Path
from overlaps import build
from fuse import with_fuse,ticks
from rule_probe import board

def verify():
    with tempfile.TemporaryDirectory(dir=trace) as temp:
        folder=Path(temp)
        setup(folder)
        bank=folder/'PopFX.dat'
        bank.write_bytes(with_fuse(bank.read_bytes()))
        log=folder/'fuses.txt'
        log.touch()
        _,inputs,data=build('fuse')
        inputs.append((165,'bark'))
        events,_=run(folder,1,inputs,data=data)
        rows=[line.split() for line in log.read_text().splitlines()]
        bang=next(int(r[0]) for r in rows if r[1]=='389')
        series=[r for r in rows if bang-ticks<=int(r[0])<bang]
        poses=[int(r[5])-520 for r in series]
        print('Windows fuse',bang-ticks,'to',bang,'frames',len(series),'start',series[:3],'end',series[-2:])
        assert poses==list(range(ticks)),poses
        assert all(r[1]==r[5] for r in rows if int(r[0])<bang-ticks)
        fizz=[t for t,idx in events if idx==17 and t<bang]
        assert fizz==list(range(bang-ticks+1,bang,9)),fizz
        assert (bang+2,0) in events
        native=[(kind+'bln','A'+chr(x+65)+'03') for x,kind in [(6,'s'),(5,'g'),(4,'g'),(3,'g'),(2,'e')]]
        for i,(x,y) in enumerate([(6,2),(3,4)]):
            native.extend([('gbln','A'+chr(x+65)+'%02d'%y),('fire','O%03d'%i,x,y)])
        native.append(('dog_','Dog_',6,3,2))
        log.write_text('')
        run(folder,1,[(39,'jump'),(60,'jump'),(81,'jump'),(205,'bark')],data=board(native))
        rows=[line.split() for line in log.read_text().splitlines()]
        starts=[int(r[0]) for r in rows if int(r[5])==520]
        ends=[int(r[0]) for r in rows if int(r[1])==389]
        assert len(starts)==2 and 0<starts[1]-starts[0]<ticks,(starts,ends)
        assert [s+ticks for s in starts]==ends,(starts,ends)
        expected=sorted((s+j,520+j) for s in starts for j in range(ticks))
        assert sorted((int(r[0]),int(r[5])) for r in rows if int(r[5])>=520)==expected
        print('Idle and lit sprites, audio cues and two concurrent fuses OK',starts,ends)

if __name__=='__main__':verify()
