"""Measure blade motion with the player and camera stationary."""
from campaign import run,setup,trace,tempfile,Path,json,game
from rule_probe import board
def collect():
    paths={}
    with tempfile.TemporaryDirectory(dir=trace) as tmp:
        path=Path(tmp)
        setup(path)
        for x,y,u,v in [(1,1,7,1),(1,1,1,7),(7,1,1,1),(1,7,1,1),(1,1,4,1),(4,1,1,1)]:
            items=[('gbln','A'+chr(i+65)+'%02d'%j) for i in range(1,8) for j in range(1,8) if i==1 or j==1]
            items+= [('sawb','S001',x,y,u,v),('sbln','AG06'),('ebln','AF06'),('dog_','Dog_',6,6,2)]
            events,frames=run(path,1,[[880,'left']],data=board(items))
            samples=[[t,i,a,b] for t,i,a,b in frames if 483<=i<=492 and t<880]
            paths[f'{x},{y},{u},{v}']=samples
            print((x,y,u,v),len(samples),samples[:2],[(t,i,a) for (t,i,a,b),(s,j,c,d) in zip(samples,samples[1:]) if (j-i)%10!=1][:18],flush=True)
        logs={}
        levels=json.loads((game/'HTML/gameData.js').read_text(encoding='utf-8').split('=',1)[1].strip().rstrip(';'))['levels']
        for i,level in enumerate(levels,1):
            if not any(o[2]=='sawb' for o in level['extras']):continue
            events,frames=run(path,i,[[70,'left']])
            logs[i]=[[t,j,x,y] for t,j,x,y in frames if 483<=j<=492 and 35<=t<65]
            (trace/'blade_starts.json').write_text(json.dumps(logs))
    (trace/'saws.json').write_text(json.dumps(paths))
if __name__=='__main__':collect()
