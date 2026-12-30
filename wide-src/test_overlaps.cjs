// Compare the order of simultaneous effects with isolated native replays.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const assert=require('node:assert/strict');
for(const n of ['gameData','meshes','scene','puzzle'])
    vm.runInThisContext(fs.readFileSync(path.resolve(__dirname,'../HTML',n+'.js'),'utf8'),{filename:n});
const boards=require('./check/campaign/overlaps.json');
const tags={278:'jump',288:'land',338:'burst',339:'burst',389:'explosion',388:'fuse',
    427:'attack',428:'attack',437:'flee',440:'matches',462:'quills',476:'pop',399:'spark',
    182:'launch',506:'yellow',56:'bees'};
const tag=i=>tags[i];
let errors=0;
for(const [name,{level,inputs,events,ids}] of Object.entries(boards)){
    const g=new Puzzle(1,{play(){}},()=>{},true,{level});
    const start=ids[278][0],native={},web={};
    for(const [id,t] of Object.entries(ids)){
        if(tag(id))native[tag(id)]=Math.min(native[tag(id)]??Infinity,t[0]-start);
    }
    let frame=0;
    const fleeing=[];
    const note=i=>{
        if(tag(i))web[tag(i)]??=frame-start;
        if(i===437)fleeing.push(frame);
    };
    const scene={w:3000,h:3000,project(){return [0,0];},dog:note,
        draw(i,x,y,z,opt){
            // In the native trace 388 is the first spark, one tick after
            // ignition. The continuous model now exposes elapsed burn time.
            if(opt?.burn!==undefined&&opt.burn*rules.fuse>=1-1e-6)web.fuse??=frame-start;
            else note(i);
        }};
    for(;frame<start+42;frame++){
        for(const [at,key] of inputs)if(frame===at+1)g.move(key);
        drawPuzzle(scene,g);
        g.tick(FRAME);
    }
    const diff=[];
    if(ids[437]){
        const relative=arr=>arr.map(t=>t-arr[0]);
        assert.deepEqual(relative(fleeing),relative(ids[437]),name+' uninterrupted cat animation');
    }
    for(const k of new Set(Object.values(tags))){
        const margin={fuse:12,bees:4,matches:12,flee:4,quills:4,burst:name.includes('bark')?4:0}[k]??0;
        if((native[k]??Infinity)>=42&&(web[k]??Infinity)>=42)continue;
        if(!(Math.abs((native[k]??Infinity)-(web[k]??Infinity))<=margin))diff.push([k,native[k],web[k]]);
    }
    if(diff.length){errors++;console.log(name,diff);}
}
console.log(Object.keys(boards).length-errors,'/',Object.keys(boards).length,'overlapping interactions');
assert.equal(errors,0);
