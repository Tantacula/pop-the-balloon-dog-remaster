"""Use the same small boards in the native game and in native_compare.cjs."""
from campaign import run,setup,trace,tempfile,Path,json
from rule_probe import board

def build(name):
    tiles={(6,3):'s',(5,3):'g',(4,3):'g',(3,3):'g',(2,3):'e'}
    items=[]
    inputs=[(39,'jump')]
    for token in name.split('+'):
        if token=='cat':items.append(('kity',4,3))
        elif token=='nearcat':items.append(('kity',5,4))
        elif token=='fuse':items.append(('fire',5,2))
        elif token=='hive':items.append(('bhiv',6,5))
        elif token=='spikes':items.append(('porc',5,4))
        elif token=='saw':items.append(('sawb',5,2,5,6))
        elif token=='spark':items.append(('batt',5,5))
        elif token=='jumpLate':inputs=[(49,'jump')]
        elif token=='launch':tiles[5,3]='r'
        elif token=='yellow':tiles[5,3]='y'
        elif token=='goal':
            tiles[5,3]='e'
            del tiles[2,3]
        elif token=='bark':inputs=[(39,'bark'),(51,'jump')]
        elif token=='later':inputs=[(39,'bark'),(102,'jump')]
        elif token=='above':items.append(('matc',4,3))
        elif token=='kindle':items.append(('matc',5,2))
        else:items.append((token,5,3))
    for _,x,y,*_ in items:tiles.setdefault((x,y),'g')
    level={'start':[6,3,2],'tiles':[],'extras':[]}
    native=[]
    for (x,y),t in sorted(tiles.items()):
        d=2 if t=='r' else 0
        native.append((t+'bln','A'+chr(x+65)+'%02d'%y,*([d] if t=='r' else [])))
        level['tiles'].append([x,y,t,d])
        for i,(typ,u,v,*extra) in enumerate(items):
            if (x,y)!=(u,v):continue
            tag='S001' if typ=='sawb' else 'O%03d'%i
            native.append((typ,tag,u,v,*extra))
            level['extras'].append([u,v,typ,*extra,tag])
    native.append(('dog_','Dog_',*level['start']))
    return level,inputs,board(native)

def collect():
    cases=['cat+fuse','cat+tack+fuse','cat+fire','nearcat+bhiv','cat+saw','cat+spark+jumpLate',
           'nearcat+yellow','cat+goal+fuse','cat+nearcat','cat+launch+fuse',
           'bark+cat+hive','bark+cat+matc','bark+cat+spikes','bark+kindle+above+launch',
           'bark+cat+fuse','launch+fuse','yellow+spark','yellow+saw','bark+matc+fuse',
           'later+kindle+above+launch']
    result={}
    with tempfile.TemporaryDirectory(dir=trace) as tmp:
        path=Path(tmp)
        setup(path)
        sequences={}
        for d,(u,v) in enumerate([(0,-1),(0,1),(-1,0),(1,0)]):
            def tile(i,t):
                x,y=6+i*u,6+i*v
                return (t+'bln','A'+chr(x+65)+'%02d'%y,*([d] if t=='r' else []))
            items=[tile(i,t) for i,t in [(0,'s'),(1,'g'),(2,'r'),(4,'g'),(5,'e')]]
            data=board(sorted(items,key=lambda o:o[1])+[('dog_','Dog_',6,6,d)])
            events,frames=run(path,1,[[39,'jump'],[58,'jump']],data=data)
            seq=[[t,i] for t,i,_,_ in frames if 39<=t<=85 and 161<=i<=337]
            sequences[d]=seq
            print('Direction',d,[i for t,i in seq],flush=True)
        (trace/'directions.json').write_text(json.dumps(sequences))
        for name in cases:
            level,inputs,data=build(name)
            events,frames=run(path,1,inputs,data=data)
            ids={}
            for t,i,_,_ in frames:
                if 338<=i<=340 or i in (288,389,388,427,428,437,440,462,476,399,182,89,278,393,506,56,41):
                    ids.setdefault(i,[]).append(t)
            assert 278 in ids,name
            result[name]=dict(level=level,inputs=inputs,events=events,ids=ids)
            print(name,{i:v[0] for i,v in ids.items() if i not in (339,340,393,89)},flush=True)
    (trace/'overlaps.json').write_text(json.dumps(result,indent=1))
if __name__=='__main__':collect()
