// Input-driven route checks. No change to board data or artificial invulnerability.
const fs=require('fs'),vm=require('vm'),path=require('path');
for(const n of ['gameData','scene','puzzle'])vm.runInThisContext(fs.readFileSync(path.resolve(__dirname,'../HTML',n+'.js'),'utf8'),{filename:n});
const sound={play(){}};
const debug=process.argv.includes('debug');
const recordings={};
// Side trips to bark out of reach of a hive, or to light a chain of matches.
const goals={
 5:[[9,0,'bark']],
 7:[[7,2,'bark']],
 15:[[3,7],[3,4,100]],
 16:[[5,2,'bark']],
 23:[[7,2,'bark']],
 36:[[5,0,'bark'],[5,0,110]],
 37:[[3,1,'bark']],
 38:[[3,1,'bark'],[3,1,580]],
 44:[[1,4],[3,6,110]],
 // The cat at (3,5) guards the transporter exit. Bark across
 // the gap before riding the red arrows to the entrance.
 46:[[5,5,'bark']],
 54:[[1,1,'bark'],[6,2,310]],
 58:[[6,5,'bark']],
 60:[[5,2,'bark'],[6,3,'bark'],[4,6]],
 63:[[3,3,'bark'],[4,3,210]],
 64:[[4,0,'bark'],[4,0,145]],
 67:[[4,2,'bark'],[8,8,'bark'],[7,10],[6,9]],
 76:[[4,4,'bark'],[6,7]],
 78:[[11,4,'bark']],
 80:[[4,9,'bark'],[17,2,'swarm']],
 82:[[12,13,38]],
};
function guarding(g,x,y){
 return catReach.some(([dx,dy])=>{
   const o=g.items.get(key(x+dx,y+dy));
   return o?.type==='kity'&&o.state==='ready'&&o.dropped===undefined;
 });
}
function route(g,goal){
 const todo=[[g.x,g.y,[],0]], seen=new Set();
 while(todo.length){
    todo.sort((a,b)=>a[3]-b[3]);
    const [x,y,input,cost]=todo.shift();
    let k=key(x,y),tile=g.tiles.get(k),o=g.items.get(k);
    if(!tile||tile.popped||seen.has(k)||['porc','tack','batt','fire','bhiv'].includes(o?.type)||o?.state==='burn')continue;
    if(goal?x===goal[0]&&y===goal[1]:tile.type==='e')return input;
    seen.add(k);
    if(o?.type==='dflt'){
        const dest=g.ports[g.ports.indexOf(o)^1];
        todo.push([dest.x,dest.y,[...input,'bark'],cost+4]);
    }
    const r=tile.type==='r';
    for(let d of r?[tile.d]:[0,1,2,3]){
        const [u,v]=steps[d],len=r?2:1;
        const next=g.items.get(key(x+u*len,y+v*len));
        todo.push([x+u*len,y+v*len,r?input:[...input,d],cost+1+(next?.type==='kity'?40:0)]);
    }
 }
}
function test(level,seed,margin=.08){
 const delta=1/60;
 let g=new Puzzle(level,sound,()=>{},true);
 g.inputs=[];
 const search=[49,63,66,80,82].includes(level);
 const seen=new Set();
 if(debug){
  console.log('Level',level);
  g.fail=function(...a){if(!endStates.includes(this.state))console.log('Lost:',ticks(this.clock),this.state,this.x,this.y,new Error().stack.split('\n')[2],this.tile?.charge,this.tile?.sink);Puzzle.prototype.fail.apply(this,a);};
 }
 let count=0,target='-',failure='',deepest=-1;
 function snapshot(state){
   const next=Object.assign(Object.create(Puzzle.prototype),state);
   for(const name of ['tiles','items'])next[name]=new Map(Array.from(state[name],([k,v])=>[k,{...v}]));
   for(const o of next.items.values())if(o.victim)o.victim=next.tiles.get(key(o.victim.x,o.victim.y));
   next.ports=state.ports.map(o=>next.items.get(key(o.x,o.y)));
   next.camera=state.camera.slice();
   next.queue=state.queue.slice();
   next.inputs=state.inputs.slice();
   for(const name of ['saws','fx'])next[name]=state[name].map(o=>({...o}));
   return next;
 }
 function tick(){
    g.tick(delta);count++;
    if(count>24000||['fall','burst','attack'].includes(g.state)){failure=[g.state,g.x,g.y,g.item?.type,target].join('/');throw Error('lost');}
 }
 function wait(n){for(let j=0;j<n;j++)tick();}
 function move(action){
    g.inputs.push([ticks(g.clock),action,g.x,g.y]);
    g.move(action);do{tick();}while(!['idle','win'].includes(g.state));
 }
 function follow(start,plan){
   for(let j=start;j<125;j++){
     if(g.state==='win'){
       recordings[level]={name:GAMEDATA.levels[level-1].name,inputs:g.inputs,end:[ticks(g.clock),g.x,g.y]};
       return 'ok';
     }
     if(plan.length&&plan[0][0]===g.x&&plan[0][1]===g.y){
        const [, ,act]=plan.shift();
        if(act==='bark')move(act);
        else if(act==='swarm'){
          // Wait on the green platform outside the hive's reach so the
          // final run across the sinking platforms starts after the sting.
          const hive=g.items.get('17,4');
          while(hive.state!=='swarm'||ticks(hive.age)<26)tick();
        }
        else if(act)wait(Math.ceil(act*FRAME/delta));
        continue;
     }
     const actions=route(g,plan[0]);
     if(!actions?.length)return ['blocked',g.x,g.y].join('/');
     const d=actions[0];
     if(debug&&j>deepest)console.log(ticks(g.clock),g.x,g.y,d,g.item?.type,actions.join(''));
     deepest=Math.max(deepest,j);
     if(d==='bark'){
        move('bark');
        continue;
     }
     const [u,v]=steps[d],x=g.x+u,y=g.y+v;
     target=key(x,y);
     let tx=x,ty=y;
     for(let hops=0;hops<g.tiles.size;hops++){
       const tile=g.tiles.get(key(tx,ty));
       if(tile?.type!=='r')break;
       const [a,b]=steps[tile.d];tx+=2*a;ty+=2*b;
     }
     if(guarding(g,tx,ty))move('bark');
     if(g.x+u!==x||g.y+v!==y)continue;
     while(g.dir!==d)move((clockwise.indexOf(d)-clockwise.indexOf(g.dir)+4)%4===3?'left':'right');
     // With consecutive sinking platforms a safe crossing may depend on
     // pausing several jumps earlier. Retry inputs from that exact state.
     if(search&&(level!==80||g.x>=3&&g.x<=11&&g.y<=7)){
       const signature=[g.x,g.y,g.dir,plan.length,Math.floor(ticks(g.clock)/4)].join('/');
       if(seen.has(signature)||ticks(g.clock)>1300||seen.size>400)return 'retry';
       seen.add(signature);
       const original=g,initial=count,limit=g.tile.type==='y'?28:100;
       for(let pause=0;pause<=limit;pause+=4){
         if(seen.size>400)return 'retry';
         g=snapshot(original);count=initial;failure='';
         try {
           wait(Math.round(pause*FRAME/delta));
           move('jump');
           if(follow(j+1,plan.slice())==='ok'){
             if(pause&&debug)console.log('Pause',original.x,original.y,pause);
             return 'ok';
           }
         }catch(e){if(!failure)throw e;}
       }
       return 'no timing';
     }
     // Wait for a gap in the moving saws. The travel and turn margins
     // are in seconds of simulated play at the test refresh rate.
     function safe(time){
       for(const saw of g.saws){
         const dx=saw.u-saw.sx,dy=saw.v-saw.sy;
         for(let j=0;j<=10;j++){
           const travel=FRAME*(LAND-(g.dir&1)-(g.recovering&&g.idle<6*FRAME?HOP_START:0));
           const [a,b]=sawPosition(saw,time+travel+j*margin);
           if(Math.max(Math.abs(x-a),Math.abs(y-b))<.51)return false;
         }
       }
       return true;
     }
     if(g.saws.length)while(!safe(g.clock))tick();
     move('jump');
   }
   return 'loop';
 }
 try{
   wait(139+seed);
   return follow(0,[...(goals[level]||[])]);
 }catch(e){if(!failure)throw e;return failure;}
}
const problems=[];let good=0;
for(let i=1;i<=87;i++){
 if(process.argv.slice(2).some(x=>Number(x)>0)&&!process.argv.slice(2).includes(String(i)))continue;
 let status=test(i,0);
 if(status!=='ok'&&!['no timing','retry'].includes(status)&&!process.argv.includes('quick'))retry:for(let margin of [.035,.08,0])for(let n=0;n<40;n++){
     status=test(i,n*23,margin);
     if(status==='ok')break retry;
 }
 if(status==='ok')good++;else problems.push([i,status]);
}
console.log('Wins',good,'Other routes needed',JSON.stringify(problems));
if(process.argv.includes('record')&&good===87){
 fs.mkdirSync(path.join(__dirname,'check'),{recursive:true});
 fs.writeFileSync(path.join(__dirname,'check','routes.json'),JSON.stringify(recordings,null,1));
}
if(problems.length)process.exitCode=1;
