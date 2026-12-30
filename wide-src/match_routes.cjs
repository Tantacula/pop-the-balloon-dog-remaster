// Verify the same player actions in HTML and in the silent native replay.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const assert=require('node:assert/strict');
for(const n of ['gameData','scene','puzzle'])
    vm.runInThisContext(fs.readFileSync(path.resolve(__dirname,'../HTML',n+'.js'),'utf8'),{filename:n});
const routes=require('./check/routes.json'),native=require('./check/campaign/native.json');
const out=path.join(__dirname,'check/campaign');
function replay(n,inputs,quick=false){
    let won=false,now=0,exitTick;
    const sound={play(id){if(id==='exit')exitTick=ticks(g.clock);}};
    const g=new Puzzle(+n,sound,ok=>won=ok,true);
    const advance=dt=>{
        if(quick){for(let j=0;j<dt&&!g.finished;j++)g.step(FRAME);}
        else g.tick(dt*FRAME);
    };
    for(let [t,op,x,y] of inputs){
        if(t<now)return false;
        advance(t-now);now=t;
        if(g.x!==x||g.y!==y||g.state!=='idle')return false;
        g.move(op);
    }
    for(let i=0;i<240&&!endStates.includes(g.state);i++){advance(1);now++;}
    if(g.state!=='win')return false;
    const result=[now,g.x,g.y];
    advance(ASCENT);
    assert.equal(exitTick,now+rules.sag.length,'Exit cue '+n);
    return won&&result;
}
function alternatives(n,r){
    const options=[];
    function consider(inputs){
        if(!replay(n,inputs,true))return;
        const end=replay(n,inputs);
        if(end)options.push({inputs,end});
    }
    if(args.includes('local')){
        if(n==='80'&&args.includes('battery')){
            const first=r.inputs.findIndex(([t,op,x,y])=>x===6&&y===1&&op==='jump');
            const at=r.inputs.findIndex(([t,op,x,y])=>x===11&&y===2&&op==='jump');
            const resume=r.inputs.findIndex(([t,op,x,y])=>x===17&&y===2&&op==='jump');
            // Move the break to the safe match platform before the battery.
            // A pause of six or more ticks restores the full takeoff pose.
            for(const hold of [4,3,2,1,12,16,20,10,14,18,8,22,24,26,28,30,32,34,36]){
                for(const delay of [14,12,10,8,6,4]){
                    consider(r.inputs.map(([t,...rest],j)=>[t+(j>=resume?-2:j>=at?delay:
                        j>first?hold+(hold>=6?4:0):j===first?hold:0),...rest]));
                    if(options.length>=16)return options;
                }
            }
            return options;
        }
        // Wait short of the last blade, or spend part of the wait for the
        // bees before lighting the fuse by the final set of red arrows.
        for(const delay of [14,10,8,6,16,20,24,28,32,36,40,44,48,54,60,66,72,80]){
            if(n==='71')consider(r.inputs.map(([t,...rest],j)=>[t+(j>=76?delay:0),...rest]));
            if(n==='80'){
                const at=r.inputs.findIndex(([t,op,x,y])=>x===11&&y===2&&op==='jump');
                const resume=r.inputs.findIndex(([t,op,x,y])=>x===17&&y===2&&op==='jump');
                for(const earlier of [0,2,4,6])
                    consider(r.inputs.map(([t,...rest],j)=>[t+(j>=resume?-earlier:j>=at?delay:0),...rest]));
            }
            if(options.length>=12)break;
        }
        return options;
    }
    for(let delay=0;delay<=180&&options.length<12;delay++){
        const inputs=r.inputs.map(([t,...rest])=>[t+delay,...rest]);
        consider(inputs);
    }
    return options;
}
const args=process.argv.slice(2),test=args.includes('variants'),rows=[],choices={};
for(let [n,r] of Object.entries(routes)){
    if(args.some(s=>Number(s)>0)&&!args.includes(n))continue;
    const c=native[n];
    if(test){
        choices[n]=alternatives(n,r);
        console.log(n,choices[n].map(o=>o.inputs[0][0]-r.inputs[0][0]).join(','));
        continue;
    }
    const end=replay(n,r.inputs);
    // The path finder records from a 60 Hz simulation. Repeating on
    // exact native ticks can put the last sample one tick earlier.
    assert(end&&Math.abs(end[0]-r.end[0])<=1,'Browser replay '+n);
    assert.deepEqual(end.slice(1),r.end.slice(1),'Goal position '+n);
    const both=c&&c.name===r.name&&c.goal&&c.events.some(([t,i])=>t===c.goal&&i===16)&&
        !c.events.some(([t,i])=>i===13&&t<c.goal)&&JSON.stringify(c.inputs)===JSON.stringify(r.inputs);
    const exit=end[0]+rules.sag.length;
    rows.push({level:n,board:r.name,commands:r.inputs.length,html:exit,native:both?c.goal:null});
}
if(test)fs.writeFileSync(path.join(out,'choices.json'),JSON.stringify(choices));
else{
    const pending=rows.filter(r=>!r.native).map(r=>r.level);
    console.log(rows.length,'browser wins,',rows.length-pending.length,'matching Windows wins. Pending:',pending);
    if(pending.length)process.exitCode=1;
    else if(rows.length===87){
        const lines=rows.map(r=>[r.level,r.board,r.commands,r.html,r.native,r.native-r.html].join('\t'));
        const delta=Math.max(...rows.map(r=>Math.abs(r.native-r.html)));
        console.log('Commands:',rows.reduce((s,r)=>s+r.commands,0),'largest difference in exit cue ticks:',delta);
        fs.writeFileSync(path.join(out,'results.tsv'),'Level\tBoard\tCommands\tHTML exit tick\tWindows exit tick\tWin minus HTML\n'+lines.join('\n')+'\n');
    }
}
