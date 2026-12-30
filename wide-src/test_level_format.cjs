const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const assert=require('node:assert/strict'),{spawnSync}=require('node:child_process');
for(const name of ['gameData','level-file'])
    vm.runInThisContext(fs.readFileSync(path.resolve(__dirname,'../HTML',name+'.js'),'utf8'));
const valid=GAMEDATA.levels.map(l=>LevelFile.encode(l));
valid.push(fs.readFileSync(path.resolve(__dirname,'../Win/Levels/First flight.poplvl'),'utf8').replace(/\r?\n/g,'\r\n'));
const simple='POP! 1\ns 49 49 2\ne 48 49\n';
valid.push(simple);
for(let music=0;music<=5;music++){
    const level={...LevelFile.parse(simple),music};
    const encoded=LevelFile.encode(level);
    assert.equal(LevelFile.parse(encoded).music,music);
    if(music===1)assert.equal(encoded,simple);
    valid.push(encoded);
}
for(const music of [-1,6,'2',null,2.1])assert.throws(()=>LevelFile.encode({...LevelFile.parse(simple),music}));
const bad=['','POP! 0\n','POP! 1\ns 1 1 0\n','POP! 1\ns 0 0 4\ne 1 0\n',
    ...['music 6','music -1','music 01','music','music 1 2','music 3\nmusic 2','music x']
        .map(row=>simple.replace('s 49',row+'\ns 49')),simple+'music 0\n',
    ...['e 3 3','s 4 5 1','g 49 49','g 1 1 dflt','g 1 2 arbitrary','g 1 2\0',
    'g -1 0','g 50 0','y 1 0 kity','r 3 3 4','g 1 0\nsawb 1 0 1 1',
    'g 1 0\ng 2 1\nsawb 1 0 2 1','g 2 3\nsawb 2 3 2 3',
    'g 1 0\ng 2 0\nsawb 1 0 2 0\nsawb 1 0 2 0',
    Array.from({length:199},(_,i)=>'g '+Math.floor(i/50)+' '+i%50).join('\n'),
    '9'.repeat(16384)].map(s=>simple+s+'\n')];
for(const [i,text] of valid.entries()){
    const level=LevelFile.parse(text);
    const address=LevelFile.link('index.html',level,'Тест + & # ?');
    assert.deepEqual(LevelFile.fromHash(address.slice(address.indexOf('#'))),{level,title:'Тест + & #'});
    assert.equal(LevelFile.encode(level).trimEnd(),text.replaceAll('\r\n','\n').trimEnd());
    if(i<87){
        const source=GAMEDATA.levels[i];
        assert.deepEqual(level.start,source.start);
        assert.deepEqual(level.tiles,source.tiles);
        const props=xs=>xs.map(o=>o.slice(0,-1).join(',')).sort();
        const visible=source.extras.filter(([x,y])=>source.tiles.some(t=>t[0]===x&&t[1]===y));
        assert.deepEqual(props(level.extras),props(visible));
    }
}
bad.forEach(s=>assert.throws(()=>LevelFile.parse(s)));
const docs=valid.concat(bad);
const input=Buffer.concat(docs.flatMap(s=>{
    const head=Buffer.alloc(4),text=Buffer.from(s);
    head.writeUInt32LE(text.length);
    return [head,text];
}));
const result=spawnSync(path.join(__dirname,'check/timing/test_level_format.exe'),[],{input,windowsHide:true});
if(result.error)throw result.error;
assert.equal(result.status,0);
const buf=result.stdout;
let p=0;
const num=()=>{const v=buf.readUInt32LE(p);p+=4;return v;};
const tag=()=>{const t=buf.toString('ascii',p,p+4);p+=4;return [...t].reverse().join('');};
for(const [i,text] of docs.entries()){
    const size=num();
    if(i>=valid.length){assert.equal(size,0,'Native accepted malformed input '+i);continue;}
    assert(size>0,'Native rejected '+i);
    const end=p+size,records=new Map(),l=LevelFile.parse(text);
    for(let kind=tag();;kind=tag()){
        if(kind==='CEnd')break;
        assert.equal(kind,'CMod');
        const type=tag(),key=tag();
        assert(!records.has(key));
        records.set(key,[type]);
    }
    assert.equal(num(),15);
    while(p<end-4){
        const item=records.get(tag());
        assert.equal(tag(),'Brn_');
        for(let j=0;j<({dog_:3,rbln:1,sawb:4}[item[0]]??2);j++)item.push(num());
        assert.equal(num(),0);
    }
    assert.equal(num(),0);assert.equal(p,end);
    assert.equal(records.size,l.tiles.length+l.extras.length+1);
    assert.deepEqual(records.get('Dog_'),['dog_',...l.start]);
    for(const [x,y,t,d] of l.tiles){
        const id=String.fromCharCode(65+Math.floor(x/26),65+x%26)+String(y).padStart(2,'0');
        assert.deepEqual(records.get(id),[t+'bln',...t==='r'?[d]:[]]);
    }
    for(const [x,y,t,...values] of l.extras){
        const id=values.pop();
        assert.deepEqual(records.get(id),[t,x,y,...values]);
    }
}
assert.equal(p,buf.length);
console.log('Web and native MOD round-trip:',valid.length,'boards and',bad.length,'invalid inputs OK');
