// Compare drawn resource IDs against recordings from the muted --timing build.
// No original executable or browser needs to be started for this check.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const assert=require('node:assert/strict');
for(const n of ['gameData','meshes','scene','puzzle']){
    vm.runInThisContext(fs.readFileSync(path.resolve(__dirname,'../HTML',n+'.js'),'utf8'),{filename:n});
}
function capture(name){
    const src=path.join(__dirname,'check','timing',name+'.txt');
    let t=-Infinity,frames=[];
    for(const line of fs.readFileSync(src,'utf8').trim().split(/\r?\n/)){
        const fields=line.trim().split(/\s+/);
        if(fields.length!==7)continue;
        if(+fields[0]-t>20){frames.push([]);t=+fields[0];}
        frames.at(-1).push(+fields[6]);
    }
    return frames;
}
function render(g){
    const frame=[];
    drawPuzzle({w:960,h:480,project:()=>[0,0],draw:i=>frame.push(i),dog:i=>frame.push(i)},g);
    return frame;
}
// Use the original landing draw as the synchronization point. The cat's own
// idle phase is random, so only compare its attack frames and the dog's poses.
function checkCatLandings(){
    const dirs={left:[-1,0],right:[1,0],up:[0,-1],down:[0,1],corner:[-1,1],
        nw:[-1,-1],ne:[1,-1],se:[1,1],far:[-2,0]};
    let count=0;
    for(const [name,[dx,dy]] of Object.entries(dirs)){
        const start=dx===1?[5,4,0]:[6,3,2],x=5+dx,y=3+dy;
        const level={start,tiles:[[start[0],start[1],'s'],[5,3,'g'],[x,y,'g'],[2,3,'e']],
            extras:[[x,y,'kity']]};
        const g=new Puzzle(1,{play(){}},()=>{},false,{level});
        g.move('jump');g.tick(LAND*FRAME);
        const records=capture('cat-'+name);
        const first=records.findIndex(f=>f.includes(dx===1?268:288));
        assert(first>=0,name);
        const poses=frame=>frame.filter(i=>i>=427&&i<=434||i>=338&&i<=340||
            i>=268&&i<=274||i>=288&&i<=294).sort();
        for(let i=0;i<15;i++){
            assert.deepEqual(poses(render(g)),poses(records[first+i]),name+' landing +'+i);
            g.tick(FRAME);count++;
        }
    }
    const native=capture('level5'),at=native.findIndex(f=>f.includes(278));
    const g=new Puzzle(5,{play(){}},()=>{});
    g.holdJump=true;g.move('jump');
    const sequence=frame=>frame.filter(i=>i>=278&&i<=294||i>=182&&i<=192||
        i>=338&&i<=340||i>=427&&i<=434||i===476||i===477).sort();
    assert(at>=0);
    for(let i=0;i<50;i++){
        assert.deepEqual(sequence(render(g)),sequence(native[at+i]),'level 5 tick '+i);
        g.tick(FRAME);
    }
    assert.equal(g.state,'attack');
    console.log('Cat: 9 positions,',count,'ticks and 50 ticks on level 5 OK');
}
checkCatLandings();
function checkHazards(){
    const make=(extras=[],tiles=[],start=[6,1,2])=>{
        const grid=new Map([[6,1,'s'],[5,1,'g'],[4,1,'g'],[3,1,'g'],[2,1,'e'],...tiles]
            .map(t=>[key(...t),t]));
        for(const [x,y] of extras)if(!grid.has(key(x,y)))grid.set(key(x,y),[x,y,'g']);
        return new Puzzle(1,{play(){}},()=>{},false,{level:{start,tiles:[...grid.values()],extras}});
    };
    const burst=f=>f.some(id=>id>=338&&id<=340);
    for(const type of ['tack','porc','batt','fire','bhiv','matc','matc-bark']){
        const native=capture(type),at=native.findIndex(f=>f.includes(278));
        const g=make([[5,1,type.split('-')[0]]]);
        if(type.endsWith('bark')){g.move('bark');g.tick(17*FRAME);}
        g.move('jump');g.tick(LAND*FRAME);
        assert(at>0&&native[at+LAND]);
        assert.equal(burst(render(g)),burst(native[at+LAND]),type);
        assert.equal(render(g).includes(389),native[at+LAND].includes(389),type);
    }
    for(const [name,x,y] of [['volt',5,3],['volt-late',5,3],['volt-after',5,3],['volt-west',7,1],
            ['volt-east',3,1],['volt-south',5,1]]){
        const row=name==='volt-south'?3:1;
        const g=make([[x,y,'batt']],[[6,row,'s'],[5,row,'g']],[6,row,2]);
        if(row===3)for(const [k,t] of g.tiles)if(t.y===1&&t.x!==5)g.tiles.delete(k);
        const native=capture(name),at=native.findIndex(f=>f.includes(399));
        const first=18-1+rules.sparkAt[rules.rays.findIndex(([u,v])=>x+u===5&&y+v===row)];
        const hop=native.findIndex(f=>f.includes(278))-at+first;
        assert(at>=0&&hop>=first);
        const filter=f=>f.filter(i=>i===399||i>=338&&i<=340).sort();
        g.tick(first*FRAME);
        for(let i=0;i<56;i++){
            if(first+i===hop)g.move('jump');
            assert.deepEqual(filter(render(g)),filter(native[at+i]),name+' discharge +'+i);
            g.tick(FRAME);
        }
    }
    for(const name of ['dflt-near','dflt-near-cat','dflt-near-fire']){
        const items=[[5,1,'dflt','def0'],[3,1,'dflt','def1']];
        if(name!=='dflt-near')items.push([2,1,name.endsWith('cat')?'kity':'fire']);
        const g=make(items,[[2,1,'g'],[1,1,'e']]);
        g.move('jump');g.tick(20*FRAME);g.move('bark');g.tick((8+clips.dog.dft2.frames.length)*FRAME);
        assert.equal(g.x,3);
        const native=capture(name),at=native.findIndex(f=>f.includes(89))+8+clips.dog.dft2.frames.length;
        const filter=f=>f.filter(i=>i>=427&&i<=434||i>=338&&i<=340||i>=278&&i<=294).sort();
        for(let i=0;i<12;i++){
            assert.deepEqual(filter(render(g)),filter(native[at+i]),name+' arrival +'+i);
            g.tick(FRAME);
        }
        assert.equal(g.items.get('2,1')?.state==='burn',native.slice(at,at+18).some(f=>f.includes(388)));
    }
    for(const name of ['hot-exit','hot-red','fuse-long']){
        const [x,y]=name==='fuse-long'?[4,2]:[6,2];
        const g=make([[x,y,'fire']],[[5,1,name==='hot-red'?'r':name==='hot-exit'?'e':'g',2]]);
        const native=capture(name),at=native.findIndex(f=>f.includes(278))+LAND;
        g.move('jump');g.tick((LAND+24)*FRAME);
        assert.equal(g.items.get(key(x,y)).state==='burn',native.slice(at,at+24).some(f=>f.includes(388)),name);
        if(name==='fuse-long'){
            const spark=native.findIndex(f=>f.includes(388)),bang=native.findIndex(f=>f.includes(389));
            assert.equal(bang-(spark-1),rules.fuse);
        }
    }
    for(const name of ['swarm-near','swarm-far']){
        const g=make([[name.endsWith('near')?5:4,2,'bhiv']]);
        const native=capture(name),at=native.findIndex(f=>f.includes(45));
        g.tick((rules.hive-1)*FRAME);
        const filter=f=>f.filter(i=>i>=35&&i<=49||i>=338&&i<=340).sort();
        for(let i=0;i<23;i++){
            assert.deepEqual(filter(render(g)),filter(native[at+i]),name+' swarm +'+i);
            g.tick(FRAME);
        }
    }
    console.log('Direct hits, four discharge directions, transport exits, fuses and swarm OK');
}
checkHazards();
function checkDirections(){
    const logs=require('./check/campaign/directions.json');
    let count=0;
    for(let d=0;d<4;d++){
        const [u,v]=steps[d],start=[6,6,d];
        const tiles=[[0,'s'],[1,'g'],[2,'r'],[4,'g'],[5,'e']]
            .map(([n,t])=>[6+n*u,6+n*v,t,d]);
        const g=new Puzzle(1,{play(){}},()=>{},true,{level:{start,tiles,extras:[]}});
        for(let i=0;i<=85;i++){
            if(i===40||i===59)g.move('jump');
            if(i>=40){
                const id=logs[d].find(([t])=>t===i)?.[1];
                if(id>=258&&(id-258)%20>=17){g.tick(FRAME);continue;}
                assert.equal(g.pose()[0],id,'Direction '+d+' tick '+i);
                count++;
            }
            g.tick(FRAME);
        }
    }
    console.log('Normal jumps and red launches in four directions:',count,'poses OK');
}
checkDirections();
function checkSaws(){
    let count=0;
    for(const [path,frames] of Object.entries(require('./check/campaign/saws.json'))){
        const [sx,sy,u,v]=path.split(',').map(Number);
        const blade={sx,sy,u,v,phase:sx>6?3:2};
        for(const [t,i,x,y] of frames){
            const [a,b,spin]=sawPosition(blade,t*FRAME);
            assert.equal(483+Math.round(spin)%10,i,path+' at '+t);
            // During the entrance the whole board is moving separately.
            if(t>=40){
                assert(Math.abs(x-(336-123*(a-6)+100*(b-6)))<4);
                assert(Math.abs(y-(167+23*(a-6)+54*(b-6)))<7);
            }
            count++;
        }
    }
    let blades=0;
    for(const [n,frames] of Object.entries(require('./check/campaign/blade_starts.json'))){
        const g=new Puzzle(+n,{play(){}},()=>{},true);
        assert.equal(bladeStarts[GAMEDATA.levels[n-1].name].length,g.saws.length);
        for(const b of g.saws){
            let matches=0;
            for(let t=35;t<65;t++){
                const [x,y,spin]=sawPosition(b,t*FRAME),dx=x-g.x,dy=y-g.y;
                if(frames.some(([f,id,u,v])=>f===t&&id===483+Math.round(spin)%10&&
                    Math.hypot(u-(336-123*dx+100*dy),v-(167+23*dx+54*dy))<12))matches++;
            }
            assert(matches>=24,'Level '+n+' initial phase at '+b.sx+','+b.sy);
            blades++;
        }
    }
    console.log(count,'blade samples on six tracks and starting phases of',blades,'blades OK');
}
checkSaws();
function fixture(name,elapsed){
    const g=new Puzzle(1,{play(){}},()=>{});
    g.items.clear();g.saws=[];
    if(name==='win')g.tiles.get('2,1').type='e';
    if(name==='miss')g.tiles.delete('5,1');
    if(name==='yellow')g.tiles.get('5,1').type='y';
    if(name==='red')Object.assign(g.tiles.get('5,1'),{type:'r',d:2});
    if(name==='sawb')g.saws.push({x:5,y:0,sx:5,sy:0,u:5,v:4});
    if(name==='kity-bark')g.items.set('5,1',{x:5,y:1,type:'kity',phase:1,age:0,state:'ready'});
    g.tick(elapsed*FRAME);
    g.holdJump=name==='win';
    g.move(name==='kity-bark'?'bark':'jump');
    return g;
}
const checks=[
    ['win',278,38,i=>(i>=278&&i<=294)||i===393||i===394],
    ['red',278,25,i=>(i>=182&&i<=192)||(i>=278&&i<=294)||i===476||i===477],
    ['miss',278,35,i=>i>=149&&i<=160||i>=245&&i<=257||i>=278&&i<=294],
    ['yellow',278,51,i=>i>=149&&i<=160||i>=245&&i<=257||i>=278&&i<=294],
    ['sawb',278,14,i=>i>=278&&i<=294||i>=338&&i<=340],
    ['kity-bark',437,13,i=>i>=411&&i<=438],
];
let mismatches=0;
for(const [name,first,length,filter] of checks){
    const native=capture(name),start=native.findIndex(frame=>frame.includes(first));
    const at=native.findIndex(frame=>frame.includes(295)||frame.includes(296)||frame.includes(297));
    assert(start>=at&&at>=0&&native.length>=start+length,name);
    const game=fixture(name,start-at);
    const web=Array.from({length:length+30},()=>{const f=render(game);game.tick(FRAME);return f;});
    // The latency from barking to the cat's reaction is randomized.
    // Synchronize this clip on the first startled pose only.
    const offset=name==='kity-bark'?web.findIndex(f=>f.includes(first)):0;
    assert(offset>=0);
    const differences=[];
    for(let i=0;i<length;i++){
        const a=native[start+i].filter(filter).sort(),b=web[offset+i].filter(filter).sort();
        if(a.join()!==b.join())differences.push([i,a,b]);
    }
    mismatches+=differences.length;
    console.log(name,length-differences.length,'/',length,JSON.stringify(differences.slice(0,5)));
}
if(mismatches)process.exitCode=1;
