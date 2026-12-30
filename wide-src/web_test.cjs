const fs=require('fs'),vm=require('vm'),path=require('path');
const src=path.resolve(__dirname,'../HTML');
for(const n of ['gameData','music','meshes','poses','scene','sound','puzzle'])vm.runInThisContext(fs.readFileSync(path.join(src,n+'.js'),'utf8'),{filename:n});
const assert=require('assert');
const sfx={play(){}};
function entryTest(){
 const mock=Object.assign(new Scene(),{w:100000,h:100000});
 for(const [yaw,pitch] of [[0,0],[.73,TOP]]){
   mock.rotation=boardRotation(yaw,pitch);
   mock.lift=Math.cos(ELEVATION+pitch)/Math.cos(ELEVATION);
   for(let level=1;level<=87;level++){
     const game=new Puzzle(level,sfx,()=>{},true);
     const home=game.camera.slice();
     function positions(){
       const objects=[];
       mock.draw=(id,x,y,z)=>objects.push(mock.project(x,y,z));
       mock.dog=(i,j,t,x,y,z)=>objects.push(mock.project(x,y,z));
       drawPuzzle(mock,game);
       return objects;
     }
     // Freeze each object's own animation to isolate the entry movement.
     game.time=(ENTRY-1)*FRAME;
     const settled=positions();
     const start=settled.findIndex(([x,y])=>Math.hypot(x-15*mock.lift,y-71*mock.lift)<1e-6);
     assert(start>=0,'Missing start '+level);
     for(const frame of [0,1,16.5,33,34]){
       game.time=frame*FRAME;
       const current=positions();
       assert.equal(current.length,settled.length);
       assert.deepEqual(game.camera,home);
       for(let j=0;j<current.length;j++){
         const [x,y,z]=current[j],[u,v,w]=settled[j];
         const fixed=j===start||j===current.length-1||pitch===TOP;
         const expected=fixed?0:(frame-34)*10;
         assert(Math.hypot(x-u,y-v-expected,z-w)<1e-6,'Entry movement '+[level,frame,j]);
       }
     }
   }
 }
 console.log('Fixed camera and starting balloon on 87 levels in normal and overhead views');
}
function swarmTest(){
 const [ax,,az]=boardPoint(1,0),[bx,,bz]=boardPoint(0,1),det=ax*bz-az*bx;
 let count=0;
 for(const [clip,reach] of [[clips.beehive.atck,1],[clips.beehive.bark,2]]){
  for(let f=0;f<clip.frames.length;f+=.125){
   const [id,next,t]=sample(clip,f),keys=MESHES.flights[id];
   if(!keys)continue;
   const cells=new Map(),heights=[];
   const capture={draw(which,x,y,z,opt){
    assert(which===900&&opt.next===901&&opt.t>=0&&opt.t<=1);
    assert(opt.matrix.every(Number.isFinite));
    const dx=(x*bz-z*bx)/det,dy=(z*ax-x*az)/det;
    const i=Math.round(dx),j=Math.round(dy);
    assert(Math.max(Math.abs(i),Math.abs(j))<=reach);
    assert(Math.max(Math.abs(dx-i),Math.abs(dy-j))<.4);
    heights.push(-y);
    cells.set(key(i,j),1+(cells.get(key(i,j))||0));
   }};
   Scene.prototype.swarm.call(capture,keys,0,0,0,{next,t});
   assert.equal(cells.size,(reach*2+1)**2);
   assert([...cells.values()].every(n=>n===2));
   assert(Math.max(...heights)-Math.min(...heights)>30);
   count++;
  }
 }
 assert.equal(count,320);
 const g=new Puzzle(1,sfx,()=>{},false,{level:{
  tiles:[[6,6,'s'],[5,6,'g'],[8,8,'g']],extras:[[8,8,'bhiv']],start:[6,6,2]
 }});
 g.move('bark');g.tick(9*FRAME);g.move('jump');g.tick(11*FRAME);
 assert.equal(g.x,5);
 let chase;
 drawPuzzle({w:1000,h:480,project:()=>[0,0],draw:(id,x,y,z,opt)=>{if(MESHES.flights[id])chase=opt.pursuit;},dog(){}},g);
 assert.deepEqual(chase,[-3,-2]);
 g.tick(8*FRAME);assert.equal(g.state,'burst');
 console.log('Both swarms: 320 time samples, two bees per cell, heights, diagonal bark and pursuit OK');
}
function batteryTest(view,mock){
 const vertices=(id,style)=>{
   const m=MESHES.index[id],pts=[];
   for(let j=m[0];j<m[0]+m[1]*14;j+=14)
     if(view.getUint8(j+12)===style)pts.push([0,1,2].map(a=>view.getInt16(j+2*a,true)/48+m[8+a]));
   return pts;
 };
 const near=(pts,p,r)=>pts.some(q=>Math.hypot(q[0]-p[0],q[1]-p[1],q[2]-p[2])<r);
 const wires=vertices(22,6);
 for(let id=23;id<=33;id++){
   const arc=vertices(id,10);
   for(const sign of [-1,1])assert(wires.some(p=>sign*p[0]>42&&near(arc,p,.5)),'Loose wire '+id);
   const depth=arc.map(p=>p[2]);
   assert(Math.max(...depth)-Math.min(...depth)>(id<26?20:180),'Flat arc '+id);
   if(id>=26)assert(near(arc,boardPoint(...rules.rays[(id-26)>>1],-5),1),'Missed target '+id);
 }
 for(const id of [399,478,508]){
   const highlights=vertices(id,10);
   for(const axis of [0,1,2])for(const sign of [-1,1])
     assert(highlights.some(p=>p[axis]*sign>38),'Missing flash on balloon '+id);
 }
 for(const [d,[dx,dy]] of rules.rays.entries()){
   const level={tiles:[[4,4,'g',0],[4+dx,4+dy,'g',0]],extras:[[4,4,'batt']],start:[9,9,0]};
   const game=new Puzzle(1,sfx,()=>{},false,{level}),o=game.items.get('4,4');
   game.battery(o,o.clip.frames.length);
   assert.equal(o.direction,d);
   o.victim.sink=8;
   for(const id of [26+d*2,27+d*2]){
     o.age=o.clip.frames.indexOf(id)*FRAME;
     let strike;
     drawPuzzle({...mock,draw(i,x,y,z,opt){if(i===id)strike=opt.strike;}},game);
     assert.deepEqual(strike.end,boardPoint(dx,dy,-5));
     assert(strike.shift.every((v,k)=>Math.abs(v-(k===1?8:0))<1e-5));
   }
 }
 console.log('Battery contacts, 11 spatial arcs, four moving targets and charged balloons OK');
}
function rulesTest(mock){
 const play=(g,n)=>{for(let i=0;i<n;i++){g.tick(FRAME);drawPuzzle(mock,g);}};
 const field=()=>{
   const g=new Puzzle(1,sfx,()=>{});
   g.items.clear();
   g.saws=[];
   return g;
 };
 const prop=(g,x,y,type)=>{
   const o={x,y,type,age:0,phase:0,state:'ready'};
   g.items.set(key(x,y),o);return o;
 };
 assert.deepEqual(rules.sag,[3,3,-2,-2,-2,-1,1]);
 assert.deepEqual(rules.turns,[[3,2],[2,3],[0,1],[1,0]]);
 assert.deepEqual(rules.sparkAt,[7,5,5,5]);
 for(const [name,c] of Object.entries(clips.dog)){
   for(const i of c.frames)if(i&&!(i>=338&&i<=340))assert(POSES.pivots[i]?.every(Number.isFinite),[name,i]);
 }
 for(const [name,c] of Object.entries(clips.menu)){
   if(c.loop!==undefined)for(let f=0;f<=120;f++)assert(Number.isInteger(loopFrame(c,f)),name);
 }
 for(const m of Object.values(MESHES.index))assert(m.slice(8,11).length===3&&m.slice(8,11).every(Number.isFinite));
 const g=field();
 g.move('jump');play(g,7);assert(!g.tile.popped);
 play(g,1);assert(g.tile.popped);assert.equal(g.fx[0].id,393);
 play(g,2);assert.equal(g.fx.length,0);
 const y=field();y.tiles.get('5,1').type='y';y.move('jump');play(y,LAND+32);
 assert.equal(y.state,'idle');play(y,1);assert.equal(y.state,'fall');
 const escape=field();escape.tiles.get('5,1').type='y';escape.move('jump');play(escape,LAND+32);
 escape.move('jump');play(escape,LAND+1);assert.equal(escape.state,'idle');assert(!escape.tiles.get('5,1').popped);
 const red=field();Object.assign(red.tiles.get('5,1'),{type:'r',d:2});
 red.move('jump');play(red,LAND);assert.equal(red.state,'launch');assert(red.tile.popped);play(red,11);
 assert.deepEqual([red.x,red.y],[3,1]);
 const cat=field();prop(cat,5,1,'kity');cat.move('bark');play(cat,8);
 const poses=[];
 for(let j=0;j<12;j++){const o=cat.items.get('5,1');poses.push(sample(o.clip,o.age/FRAME+1e-6)[0]);play(cat,1);}
 assert.deepEqual(poses,[412,437,412,437,412,437,437,437,438,438,435,436]);assert(!cat.items.has('5,1'));
 const attack=field();prop(attack,5,1,'kity');attack.move('jump');play(attack,LAND);
 assert.equal(attack.state,'attack');play(attack,15);
 // A red arrow launches the dog past the first cell. Check where it
 // actually lands even with Up held, and after a bark on the side path.
 const level5=new Puzzle(5,sfx,won=>assert(!won));
 level5.holdJump=true;level5.move('jump');play(level5,36);
 assert.deepEqual([level5.x,level5.y,level5.state],[8,1,'attack']);
 assert.equal(level5.items.get('7,1').state,'attack');
 play(level5,48);assert(level5.finished);
 for(const [dx,dy] of [...catReach,[1,1],[1,-1],[-1,1],[-1,-1],[-2,0],[0,2]]){
   const g=field(),o=prop(g,5+dx,1+dy,'kity');
   g.target=[5,1];g.land();
   const lethal=Math.abs(dx)+Math.abs(dy)<=1;
   assert.equal(g.state,lethal?'attack':'contact');
   assert.equal(o.state,lethal?'attack':'ready');
 }
 for(const mode of ['dropped','bark','pair','exit','yellow']){
   const g=field(),cat=prop(g,4,1,'kity');
   if(mode==='bark'){g.move('bark');play(g,8);assert.equal(cat.state,'flee');}
   if(mode==='dropped')cat.dropped=0;
   if(mode==='pair')prop(g,5,2,'kity');
   if(mode==='exit'||mode==='yellow')g.tiles.get('5,1').type=mode==='exit'?'e':'y';
   g.move('jump');g.move('jump');play(g,LAND);
   if(mode==='dropped'||mode==='bark')assert.equal(g.state,'contact');
   else{
     assert.equal(g.state,'attack');assert.equal(g.queue.length,0);
     if(mode==='pair')assert.equal(g.items.get('5,2').state,'attack');
   }
 }
 const fuse=field();const fire=prop(fuse,4,2,'fire');fuse.move('jump');play(fuse,LAND);
 assert.equal(fire.state,'burn');play(fuse,79);assert.equal(fire.state,'explode');play(fuse,4);
 assert(fuse.tiles.get('5,1').popped&&!fuse.tiles.get('1,1').popped);
 const chain=field();prop(chain,5,1,'matc');const linked=prop(chain,4,1,'fire');
 chain.move('bark');play(chain,37);assert.equal(linked.state,'ready');play(chain,1);assert.equal(linked.state,'burn');
 const quills=field();prop(quills,5,1,'porc');quills.move('bark');play(quills,18);
 assert(quills.tiles.get('5,1').popped&&quills.tiles.get('4,1').popped&&!quills.tiles.get('3,1').popped);
 const hive=field();prop(hive,4,1,'bhiv');play(hive,91);assert.equal(hive.state,'idle');
 hive.move('bark');play(hive,24);assert.equal(hive.state,'burst');
 const port=field();port.ports=[prop(port,5,1,'dflt'),prop(port,3,1,'dflt')];
 port.move('jump');play(port,LAND+110);assert.equal(port.x,5);port.move('bark');play(port,8);
 assert.equal(port.state,'transport');play(port,clips.dog.dft2.frames.length);assert.equal(port.x,3);
 const bat=field();const battery=prop(bat,3,1,'batt');battery.direction=2;
 play(bat,5);assert(!bat.tiles.get('5,1').charge);play(bat,1);assert(bat.tiles.get('5,1').charge>0);
 const saw={sx:1,sy:8,u:11,v:8},leg=Math.ceil(230/1.3);
 for(let n=0;n<21;n++){
   const at=Math.floor(n/2)*(leg*2-10)+(n%2?leg-10:0);
   assert(Math.abs(sawPosition(saw,at*FRAME)[0]-(n%2?11:1))<1e-8);
 }
 console.log('Native counters, pose mappings, balloons, contacts and chain reactions OK');
}
function checkJumpReach(rig){
 // Measure the actual paw tips on the board, including interpolated
 // poses. A plausible silhouette from the front can hide a lateral split.
 const paws=rig.parts.filter(o=>o.paw),p=rig.points;
 let count=0;
 for(let dir=0;dir<4;dir++){
   const [u,,v]=boardPoint(...steps[dir]),len=Math.hypot(u,v);
   const first=258+20*modelIndex[dir];
   for(let q=0;q<=16*4;q++){
     const k=first+Math.floor(q/4);
     rig.pose(k,Math.min(first+16,k+1),q%4/4);
     const sides=[];
     for(const part of paws){
       const a=3*part.start,b=a+3*(part.rings-1)*part.sides;
       const x=p[b]-p[a],z=p[b+2]-p[a+2];
       const reach=(x*u+z*v)/len,side=(z*u-x*v)/len;
       assert(Number.isFinite(reach+side));
       if(q>=24&&q<=32){
         const forward=part.name.startsWith('Front');
         assert((forward?reach:-reach)>Math.max(18,1.4*Math.abs(side)),[k,q,part.name,reach,side]);
         sides.push(side);
       }
     }
     if(sides.length)assert(sides[0]*sides[1]<0&&sides[2]*sides[3]<0);
     count++;
   }
 }
 console.log('Overhead jump: four directions,',count,'poses and interpolations OK');
}
function checkPaws(rig,view){
 // Intersect a vertical line through each paw with the real GPU triangles,
 // including the vertex quantization and the anchors used on the board.
 const tops=[376,392,509].map(id=>{
   const m=MESHES.index[id],faces=[];
   const vertex=j=>{
     const v=m[0]+14*view.getUint16(m[2]+2*j,true);
     return [0,1,2].map(d=>m[8+d]+view.getInt16(v+2*d,true)/48);
   };
   for(let j=0;j<m[3];j+=3){
     const [x,y,z]=vertex(j),[a,b,c]=vertex(j+1),[d,e,f]=vertex(j+2);
     if(Math.min(y,b,e)>-25)continue;
     const det=(a-x)*(f-z)-(d-x)*(c-z);
     if(Math.abs(det)>1e-8)faces.push((u,v)=>{
       const s=((u-x)*(f-z)-(v-z)*(d-x))/det,t=((v-z)*(a-x)-(u-x)*(c-z))/det;
       return s>=-1e-6&&t>=-1e-6&&s+t<1.000001?y+s*(b-y)+t*(e-y):Infinity;
     });
   }
   return (x,z)=>faces.reduce((y,fn)=>Math.min(y,fn(x,z)),Infinity);
 });
 const paws=rig.parts.filter(o=>o.paw);
 assert.equal(paws.length,4);
 let tests=0;
 function check(a,b,t){
   const pivot=dogPivot(a,b,t);pivot[1]+=45;
   rig.pose(a,b,t,pivot,1);
   for(const {start,rings,sides,name} of paws){
     if(!pawOnBalloon(name,a)||!pawOnBalloon(name,b))continue;
     let min=Infinity,contact;
     for(let i=start;i<start+rings*sides;i++){
       const x=rig.xyz[i*7]/48-pivot[0],y=rig.xyz[i*7+1]/48-pivot[1],z=rig.xyz[i*7+2]/48-pivot[2];
       const dist=(x*x+z*z)/(43*43)+y*y/(51*51);
       if(dist<min){min=dist;contact=[x,y,z];}
     }
     const [x,y,z]=contact;
     for(const top of tops){
       const depth=y-top(x,z);
       assert(depth>.1&&depth<3.5,[a,b,t,name,depth].join(' '));
       tests++;
     }
   }
 }
 for(let dir=0;dir<4;dir++){
   const idle=275+20*dir,bark=81+8*dir;
   for(const [first,last] of [[idle-7,idle+2],[bark,bark+7]]){
     for(let id=first;id<=last;id++)for(const t of [0,.5])check(id,Math.min(last,id+1),t);
   }
   for(const t of [0,.25,.5,.75,1]){
     check(idle,372+dir,t);
     for(const other of rules.turns[modelIndex.indexOf(dir)])check(372+dir,275+20*modelIndex[other],t);
   }
 }
 for(let i=113;i<=128;i++)check(i,i,0);
 for(let i=341;i<=371;i++)check(i,i,0);
 assert(!pawOnBalloon('Front paw A',348)&&!pawOnBalloon('Hind paw B',362));
 console.log('Paw contacts on triangulated blue, green and yellow balloons:',tests);
}
async function test(){
 assert.equal(Object.keys(GAMEDATA.audio).length,25);
 for(const [name,encoded] of Object.entries(GAMEDATA.audio)){
    const bytes=Buffer.from(encoded,'base64');
    assert(bytes.equals(fs.readFileSync(path.resolve(src,'../Win/audio',name+'.mp3'))),name);
    assert(bytes[0]===255&&(bytes[1]&224)===224&&bytes.indexOf('Info')>0&&GAMEDATA.soundLengths[name]>0,name);
 }
 for(const name of ['introtag','transtag',...Array.from({length:5},(_,i)=>'balloon'+i)]){
  const clip=Buffer.from(MUSIC[name],'base64');
  assert(clip.subarray(0,4).equals(Buffer.from('OggS')) && clip.includes('OpusHead'),name);
 }
 const mesh=await unpack(MESHES.data),view=new DataView(mesh.buffer,mesh.byteOffset,mesh.byteLength);
 // Project the actual blade vertices at each native tick. Bounds of the
 // original silhouettes are 104–107 pixels wide and 9–50 pixels high.
 const [blade,vertices]=MESHES.index[483],heights=[],slopes=[];
 const pair=new Puzzle(23,sfx,()=>{});
 assert.deepEqual(pair.saws.map(b=>b.phase),[3,2]);
 const camera=boardRotation(0,0);
 for(let i=0;i<10;i++){
   const m=composeRotation(camera,sawRotation(i)),positions=[];
   for(let j=blade;j<blade+vertices*14;j+=14){
     const [x,y,z]=[0,2,4].map(d=>view.getInt16(j+d,true)/48);
     positions.push([m[0]*x+m[3]*y+m[6]*z,m[1]*x+m[4]*y+m[7]*z]);
   }
   const size=d=>Math.max(...positions.map(p=>p[d]))-Math.min(...positions.map(p=>p[d]));
   const height=Math.round(size(1));
   heights.push(height);slopes.push(positions.reduce((a,[x,y])=>a+x*y,0));
   assert(Math.abs(size(0)-MESHES.index[483+i][6])<4);
   assert(Math.abs(height-MESHES.index[483+i][7])<=3,'Saw pose '+i+' height '+height);
 }
 assert(slopes[3]<0&&slopes[8]>0);
 for(let j=0;j<=100;j++){
   const m=sawRotation(j/10),next=sawRotation(j/10+.01);
   for(let c=0;c<9;c+=3)assert(Math.abs(Math.hypot(...m.slice(c,c+3))-1)<1e-8);
   assert(m.every((v,i)=>Math.abs(v-next[i])<.006));
 }
 console.log('Saw projected heights',heights.join(', '));
 for(const [id,kind] of [[376,14],[377,15],[472,16],[473,17],[474,18],[475,19]]){
   const [start,count]=MESHES.index[id];
   let latex=0,ink=0;
   for(let j=start;j<start+count*14;j+=14){
     if(mesh[j+12]===kind)latex++;
     if(mesh[j+12]===(id<400?21:20))ink++;
   }
   assert(latex>100 && ink>10,'Missing balloon surface or ink '+id);
 }
 for(const id of [393,394,476,477,506,507,338,339,340]){
   const [start,count]=MESHES.index[id];
   const span=[0,2,4].map(axis=>{
     let lo=Infinity,hi=-Infinity;
     for(let j=start+axis;j<start+count*14;j+=14){
        const x=view.getInt16(j,true);lo=Math.min(lo,x);hi=Math.max(hi,x);
     }
     return (hi-lo)/48;
   });
   assert(span[2]>.48*span[0],['Flat burst',id,span].join(' '));
 }
 console.log('Six prints and nine volumetric burst frames OK');
 const rig=new DogRig(await unpack(POSES.data));
 checkJumpReach(rig);
 checkPaws(rig,view);
 for(const id of POSES.ids){
   assert(GAMEDATA.offset[id],id);rig.pose(id,id,0);assert(rig.points.every(Number.isFinite));
 }
 const mock={
   project(){return [0,0,0]},w:1280,h:480,
   draw(id,x,y,z,opt={}){assert(MESHES.index[id],id);assert([x,y,z].every(Number.isFinite));if(opt.next)assert(MESHES.index[opt.next]);},
   dog(i,j,t,x,y,z){assert(rig.lookup.has(i)&&rig.lookup.has(j));assert([x,y,z,t].every(Number.isFinite));}
 };
 const next=(g,n)=>{for(let i=0;i<n;i++) {g.tick(1/60);drawPuzzle(mock,g);}};
 entryTest();
 swarmTest();
 batteryTest(view,mock);
 rulesTest(mock);
 for(let i=1;i<=87;i++){
   const g=new Puzzle(i,sfx,()=>{});
   assert(g.tile.type==='s');
   assert(g.ports.length%2===0);
   next(g,4);
   for(let o of g.items.values()){
     if(!['batt','porc','bhiv','matc','fire','kity','dflt'].includes(o.type))continue;
     g.x=o.x;g.y=o.y;g.set('idle');
     g.move('bark');next(g,3);
   }
   // Isolate spring direction from moving saws during this check.
   g.saws=[];
   for(let o of g.tiles.values()){
      if(o.type!=='r')continue;
      g.target=[o.x,o.y];g.land();next(g,16);assert.equal(g.state,'launch');
   }
 }
 console.log('87 levels and',POSES.ids.length,'poses');
 for(const hz of [6,12,30,60,120,144]){
   const dog=new Puzzle(1,sfx,()=>{}), times=[];
   const land=dog.land.bind(dog);
   dog.land=()=>{land();times.push(Math.round(1000*dog.clock));};
   dog.holdJump=true;dog.move('jump');
   for(let f=0;f<3*hz;f++){
      if(f/hz>=1.8)dog.holdJump=false;
      dog.tick(1/hz);
   }
   assert.deepEqual(times,[660,1122,1584,2046],hz+' Hz');
   assert.equal(dog.state,'idle');assert.equal(dog.x,2);
 }
 const tap=new Puzzle(1,sfx,()=>{});
 tap.move('jump');tap.tick(.73);assert.equal(tap.x,5);assert(tap.recovering);
 tap.move('right');tap.tick(3*FRAME);assert.equal(tap.state,'turn');
 tap.tick(FRAME);assert.equal(tap.state,'idle');
 tap.move('bark');tap.tick(.528);assert.equal(tap.state,'idle');
 console.log('Single jumps, held Up from 6 to 144 Hz, turn and bark OK');
 let win;const g=new Puzzle(1,sfx,b=>{win=b;});
 for(let k=0;k<6;k++){g.move('jump');next(g,65);}
 assert.equal(g.state,'win');next(g,230);assert(win);
 let loss;const h=new Puzzle(1,sfx,b=>{loss=!b;});
 h.move('left');next(h,15);h.move('jump');next(h,340);assert(loss);
 console.log('Level 1 win and fall OK');
}
test().catch(e=>{console.error(e);process.exitCode=1;});
