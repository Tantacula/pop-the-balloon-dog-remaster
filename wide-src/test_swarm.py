"""Probe the two hive attacks on the private, muted campaign desktop."""
from campaign import run,setup,trace,tempfile,Path
from rule_probe import board

def scenario(dx,dy,mode):
    tiles={(6,6):'s',(5,6):'g',(4,6):'g',(3,6):'g',(2,6):'e'}
    hive=(6+dx,6+dy)
    tiles[hive]='g'
    actors=[]
    for (x,y),t in sorted(tiles.items()):
        actors.append((t+'bln','A'+chr(x+65)+'%02d'%y))
        if (x,y)==hive:actors.append(('bhiv','O000',x,y))
    actors.append(('dog_','Dog_',6,6,2))
    inputs=[(39,'left' if mode=='idle' else 'bark')]
    if mode=='escape':inputs.extend([(48,'jump'),(59,'jump')])
    inputs.append((119,'right'))
    return board(actors),inputs

def probe(path,dx,dy,mode):
    data,inputs=scenario(dx,dy,mode)
    events,frames=run(path,1,inputs,data=data)
    def first(lo,hi):
        return next((t for t,i,x,y in frames if lo<=i<=hi),None)
    result=(first(35,44),first(50,59),first(338,340))
    small,large,hit=result
    expected=1 if mode=='idle' else 2
    inside=max(abs(dx),abs(dy))<=expected
    print(mode,dx,dy,'small,large,hit',result,'takeoff',first(278,294),flush=True)
    assert (hit is not None)==inside
    assert (large is not None)==(mode!='idle' and inside)
    assert (large or small) is not None
    if mode=='escape':assert first(278,294)<first(288,294)<hit
    return result

if __name__=='__main__':
    with tempfile.TemporaryDirectory(dir=trace) as tmp:
        folder=Path(tmp)
        setup(folder)
        for mode,offsets in [
            ('idle',[(1,0),(1,1),(2,0),(2,1)]),
            ('bark',[(1,0),(1,1),(2,0),(2,1),(2,2),(3,0),(3,1)]),
            ('escape',[(1,0),(2,0),(2,2)])]:
            for dx,dy in offsets:probe(folder,dx,dy,mode)
