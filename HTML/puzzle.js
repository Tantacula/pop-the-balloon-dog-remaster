"use strict";
const {rules,clips}=GAMEDATA,{steps}=rules;
const clockwise=[0,2,1,3], modelIndex=[0,3,1,2],redBall=[474,473,475,472];
const key=(x,y)=>x+','+y;
const FRAME=.066, STEP=FRAME/11;
const HOP_START=clips.dog.lau0.frames.length, LAND=HOP_START+clips.dog.hop0.frames.length;
// Native turn: old heading, two copies of the intermediate pose, then
// the new heading. The engine clears the input latch on that last tick.
const TURN=clips.dog.trn0.frames.length+1, ENTRY=rules.arrival, ASCENT=rules.ascent+rules.sag.length;
function displacement(deltas,phase){
    let dy=0;
    for(let i=0;i<deltas.length&&i<phase;i++)dy+=deltas[i]*clamp(phase-i);
    return dy;
}
const frames=(start,n,phase,loop=false)=>{
    if(Math.abs(Math.round(phase)-phase)<1e-8)phase=Math.round(phase);
    const f=loop?phase%n:clamp(phase,0,n-1),k=Math.floor(f);
    return [start+k,start+(loop?(k+1)%n:Math.min(k+1,n-1)),f-k];
};
function sample(clip,phase,loop=false){
    const c=clip.frames,n=c.length;
    const [i,j,t]=frames(0,n,phase,loop);
    return [c[i],c[j]||c[i],t];
}
function loopFrame({frames,loop},f){
    return frames[f<frames.length?f:loop+(f-loop)%(frames.length-loop)];
}
const soundNames={catk:'catkill',catm:'catmeow',porc:'porcpanic',bees:'beesmall',beeb:'beebig',
    bats:'smallbat',batb:'bigbatt',ffus:'frcfizz',fspk:'frcspark',fbng:'!firecrk',mtch:'matches',twrn:'defhorn',defl:'deflator'};
const nearby=(a,b)=>Math.max(Math.abs(a.x-b.x),Math.abs(a.y-b.y));
// A bark reaches diagonally. A cat's claws only reach its own balloon
// and the four positions one jump away on the board.
const catReach=[[0,0],...steps];
const endStates=['win','fall','burst','attack'];
const ticks=t=>Math.floor(t/FRAME+1e-7);
// At the depth change half way through flight, the native object gets
// another update in the same tick when travelling towards the camera.
// Retain the intermediate 3D pose between those two time samples.
function flightPhase(state,dir,f){
    if(!(dir&1)||state!=='jump'&&state!=='launch')return f;
    return f+clamp(f-(state==='jump'?7:5));
}
function bladeTrack(saw){
    const dx=saw.u-saw.sx,dy=saw.v-saw.sy;
    const duration=Math.abs(dx*23+dy*54)/rules.sawSpeed;
    if(!duration)return {fractions:[0,0],angles:[0,1]};
    const fractions=[0],angles=[0],cells=Math.max(Math.abs(dx),Math.abs(dy));
    // At a cell boundary a disc moving towards the viewer is visited
    // twice in the native update list. The reverse trip takes full ticks.
    // Snap to each end before reversing, without carrying the overshoot.
    for(let back=0;back<2;back++){
        const forward=(dx*23+dy*54>0)!==!!back;
        let boundary=.5*duration/cells;
        for(let k=1;k<=Math.ceil(duration);k++){
            let updates=1;
            if(forward&&k>=boundary&&k<duration){
                boundary+=duration/cells;
                updates++;k++;
            }
            const f=clamp(k/duration);
            fractions.push(back?1-f:f);
            angles.push(angles.at(-1)+updates);
        }
    }
    return {fractions,angles};
}
// Initial update count per blade in the level archive's object order.
// The original scene is updated while objects are being created. These
// phases were measured with the dog and camera still on each stock board.
const bladeStarts={
    p006:'23',p007:'3',p009:'3',p017:'3',p019:'22',p024:'32',p028:'3',p033:'3',
    p038:'2223',p046:'3',p049:'31',p052:'3',p055:'13',p056:'2233323',p058:'2',
    p062:'3',p065:'22',p066:'3',p069:'2',p070:'2',p072:'2',p073:'23',p074:'2',
    p078:'232331322',p079:'23',p082:'2',p083:'2',p085:'33',p086:'333',p087:'23',
    p088:'33',p090:'2223',p091:'322232',p099:'3'
};
function sawPosition(saw,t){
    const {fractions,angles}=saw.track??=bladeTrack(saw);
    const n=angles.length-1,elapsed=t/FRAME+(saw.phase??0),round=Math.floor(elapsed/n);
    const phase=elapsed-round*n,j=Math.floor(phase),u=phase-j;
    const f=lerp(fractions[j],fractions[j+1],u);
    return [lerp(saw.sx,saw.u,f),lerp(saw.sy,saw.v,f),round*angles[n]+lerp(angles[j],angles[j+1],u)];
}
// Roll and inclination (radians) measured along the major and minor axes
// of the ten original disc silhouettes, 483..492. Keep the steel rigid
// through the edge-on poses and across the end of the animation loop.
const bladeAngles=[
    [-.019,.474],[-.148,.443],[-.226,.347],[-.237,.231],[-.182,.123],
    [-.080,.060],[.041,.060],[.147,.116],[.205,.222],[.193,.338]
];
function composeRotation(a,b){
    const r=[];
    for(let j=0;j<9;j+=3)for(let i=0;i<3;i++)
        r.push(a[i]*b[j]+a[i+3]*b[j+1]+a[i+6]*b[j+2]);
    return r;
}
const bladeBase=axisAngle(1,0,0,.48-Math.PI/2),unpitch=axisAngle(1,0,0,ELEVATION);
function sawRotation(phase){
    const clip=clips.sawblade.idle.frames,n=clip.length,k=Math.floor(phase),u=phase-k;
    const point=j=>bladeAngles[clip[(k+j+n)%n]-clip[0]];
    const a=point(-1),b=point(0),c=point(1),d=point(2);
    const angle=i=>b[i]+.5*u*(c[i]-a[i]+u*(2*a[i]-5*b[i]+4*c[i]-d[i]+u*(3*(b[i]-c[i])+d[i]-a[i])));
    // Undo the tilt baked into 483, spin around its arbor, then put the
    // measured motion in board space so orbiting the camera still works.
    const spin=composeRotation(axisAngle(0,0,1,phase*.24),bladeBase);
    const tilt=composeRotation(axisAngle(1,0,0,Math.PI/2-angle(1)),spin);
    return composeRotation(unpitch,composeRotation(axisAngle(0,0,1,angle(0)-BANK),tilt));
}
class Puzzle {
    constructor(number,sound,finish,arrive=false,custom=null){
        this.number=number;this.sound=sound;this.finish=finish;
        this.tiles=new Map();this.items=new Map();this.saws=[];this.ports=[];
        this.custom=custom;
        const level=custom?.level||GAMEDATA.levels[number-1];
        for(let [x,y,type,d] of level.tiles)this.tiles.set(key(x,y),{x,y,type,d,shaking:0,popped:false,sink:0,charge:0});
        for(let [x,y,type,u,v,tag] of level.extras){
            const item={type,x,y,u,v,age:0,state:'ready',delay:0,phase:(17*x+29*y+number)%47};
            if(type==='sawb'){
                const initial=!custom&&bladeStarts[level.name]?.[this.saws.length];
                item.phase=initial?Number(initial):2+Number(x>level.start[0]||x===level.start[0]&&y>level.start[1]);
                item.sx=x;item.sy=y;
                [item.x,item.y,item.spin]=sawPosition(item,0);
                this.saws.push(item);continue;
            }
            if(type==='dflt')this.ports.push(item);
            if(type==='batt'){
                item.direction=item.phase%4;
                item.clip=clips.battery.spk0;
                // The first visible frame already shows step 1 of spk0.
                item.age=FRAME;
            }
            if(type==='fire')item.spark=30+item.phase%20;
            if(type==='bhiv')item.age=FRAME;
            this.items.set(key(x,y),item);
        }
        this.ports.sort((a,b)=>a.u.localeCompare(b.u));
        [this.x,this.y,this.dir]=level.start;
        this.clock=this.idle=0;this.time=0;this.queue=[];
        this.fx=[];this.remainder=0;this.holdJump=false;this.heldDirection=null;
        this.origin=[this.x,this.y];this.camera=this.origin.slice();
        this.set(arrive?'enter':'idle');
        if(arrive)sound.play('enter');
    }
    get tile(){return this.tiles.get(key(this.x,this.y));}
    get item(){return this.items.get(key(this.x,this.y));}
    set(state){
        this.state=state;this.time=0;this.idle=0;this.recovering=false;
        if(state==='idle'){
            this.nextIdle=100+(this.number*19+ticks(this.clock)*23)%60;
            this.rest=null;
        }
    }
    move(action){
        if(this.state==='idle')this.perform(action);
        else if(this.queue.length<2 && ['turn','jump','bark','launch','enter','contact'].includes(this.state))this.queue.push(action);
    }
    perform(action){
        // A pointer command occupies one queue slot. Resolve its board
        // direction at execution time, even after a red balloon redirect.
        if(Number.isInteger(action)){
            if(action===this.dir)return this.jump(1);
            this.queue.unshift(action);
            action=rules.turns[this.dir][0]===action?'left':'right';
        }
        if(action==='jump')this.jump(1);
        else if(action==='bark')this.set('bark');
        else{
            this.prev=this.dir;
            this.dir=rules.turns[this.dir][action==='left'?0:1];
            this.set('turn');
        }
    }
    bark(){
        this.sound.play('bark');
        for(const o of this.items.values()){
            if(o.dropped!==undefined)continue;
            if(o.state!=='ready'&&!(o.type==='bhiv'&&o.state==='swarm'))continue;
            const radius=nearby(this,o);
            if(radius<=2&&o.type==='kity')this.activate(o,'flee',clips.cat.flee,4+o.phase%2*2);
            if(radius<=2&&o.type==='bhiv'){
                this.activate(o,'angry',clips.beehive.bark,4+o.phase%2*2);
                o.pursuing=true;
            }
            if(radius<=1&&o.type==='porc')this.activate(o,'panic',clips.porcupine.scrd,4+o.phase%2*2);
            if(radius<=1&&o.type==='matc')this.ignite(o);
        }
    }
    jump(length){
        const [u,v]=steps[this.dir];
        const rebound=length===1&&this.recovering&&this.idle<6*FRAME;
        this.target=[this.x+u*length,this.y+v*length];
        this.set(length===1?'jump':'launch');
        if(rebound)this.time=HOP_START*FRAME;
        this.departed=false;
        if(length===2)this.pop(this.tile);
    }
    activate(o,state,clip,delay=0){
        o.state=state;o.clip=clip;o.age=-delay*FRAME;
        this.cue(clip,-1,ticks(o.age));
    }
    cue(clip,prev,next){
        if(prev===next||!clip)return;
        for(const [at,id] of clip.sounds)if(prev<at&&at<=next&&soundNames[id])this.sound.play(soundNames[id]);
    }
    ignite(o){
        if(!o||o.state!=='ready'||o.dropped!==undefined)return;
        if(o.type==='fire')this.activate(o,'burn',clips.firecracker.lit_,4+2*(o.phase%6));
        if(o.type==='matc')this.activate(o,'burn',clips.match_model.lit_,4+2*(o.phase%6));
    }
    pop(tile){
        if(!tile||tile.popped||tile.type==='e'||tile.type==='s'&&tile===this.tile&&!this.departed)return;
        this.fx.push({x:tile.x,y:tile.y,age:0,sink:tile.sink,id:tile.type==='y'?506:tile.type==='r'?476:393});
        this.sound.play('ballpop');
        tile.popped=true;
        const o=this.items.get(key(tile.x,tile.y));
        if(o&&o.state!=='explode')o.dropped=0;
        if(tile===this.tile&&!this.inAir()&&this.state!=='enter')this.fail(true);
    }
    queuePop(t){
        if(!t||t.popped||t.popTime!==undefined||t.type==='s'||t.type==='e')return;
        // A chain reaction fans out over 1–4 native ticks.
        t.popTime=this.clock+(1+((ticks(this.clock)+t.x*7+t.y*5)&3))*FRAME;
    }
    fail(fall=false,reason='dogpop',lead=false){
        if(endStates.includes(this.state)||this.state==='enter')return;
        this.set(fall?'fall':'burst');this.queue=[];
        if(!fall&&lead)this.time=FRAME;
        if(fall){
            this.fallingPose=clips.dog[(this.tile?'tfl':'tfm')+this.dir];
            if(this.tile)this.time=FRAME;
        }
        if(!fall)this.sound.play(reason);
    }
    triggerCatAttack(fromPort=false){
        let hit=Infinity;
        for(const [dx,dy] of catReach){
            const cat=this.items.get(key(this.x+dx,this.y+dy));
            if(cat?.type!=='kity'||cat.state!=='ready'||cat.dropped!==undefined)continue;
            // In the native draw order a cat in front of the dog advances
            // once on the landing tick. Cats behind it start on pose 427.
            const lead=dx>0||dy>0;
            this.activate(cat,'attack',clips.cat.atck,lead?-1:0);
            hit=Math.min(hit,lead?6:7);
        }
        if(hit===Infinity)return false;
        this.attackFromPort=fromPort;
        this.catHitFrame=hit;
        this.set('attack');this.queue=[];
        return true;
    }
    lightNearbyFuses(){
        // The native landing notification also goes out at a transporter
        // exit and at the goal. Red balloons immediately launch instead.
        this.spread(this,other=>{if(other?.type==='fire')this.ignite(other);});
    }
    land(){
        [this.x,this.y]=this.target;
        const t=this.tile,o=this.item;
        // The first landing pose already touches the object. A held key
        // starts the next hop on the following tick (288 then 282).
        this.set('contact');
        if(!t||t.popped)return this.fail(true);
        if(t.type==='g'||t.type==='e')t.shaking=rules.sag.length*FRAME;
        if(t.type==='r'){
            this.dir=t.d;this.jump(2);return;
        }
        if(t.type==='e'){
            this.lightNearbyFuses();
            if(!this.triggerCatAttack()){this.set('win');this.queue=[];}
            return;
        }
        if(t.charge>1e-8||this.saws.some(b=>this.sawTouches(b)))return this.fail();
        if(o?.type==='fire')this.explode(o);
        if(o?.type==='bhiv')this.activate(o,'angry',clips.beehive.bark);
        if(['tack','porc','batt','fire','bhiv'].includes(o?.type)||o?.type==='matc'&&o.state==='burn')return this.fail();
        this.lightNearbyFuses();
        this.triggerCatAttack();
    }
    explode(o){
        this.activate(o,'explode',clips.firecracker.expl);
        for(const t of this.tiles.values())if(nearby(o,t)<=2)this.queuePop(t);
    }
    spread(o,fn){
        for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++)
            if(dx||dy)fn(this.items.get(key(o.x+dx,o.y+dy)));
    }
    sawTouches(saw){
        // Interpolate the mesh continuously, but transfer occupancy
        // only on full ticks.
        const [x,y]=sawPosition(saw,ticks(this.clock)*FRAME);
        return Math.abs(x-this.x)<.5&&Math.abs(y-this.y)<.5;
    }
    // The battery cycles through existing platforms two squares away.
    battery(o,f){
        if(!o.clip||f>=o.clip.frames.length){
            if(o.state!=='spark'){
                for(let j=0;j<4;j++){
                    const d=o.direction=(o.direction+1)%4,[dx,dy]=rules.rays[d];
                    const t=this.tiles.get(key(o.x+dx,o.y+dy));
                    if(!t||t.popped)continue;
                    o.victim=t;
                    this.activate(o,'spark',clips.battery['spk'+(d+1)]);
                    return;
                }
            }
            this.activate(o,'ready',clips.battery.spk0);
            o.age=(o.clip.frames.length-rules.recharge)*FRAME;
            return;
        }
        if(o.state==='spark'&&f===rules.sparkAt[o.direction]){
            const t=o.victim;
            if(!t.popped){
                t.charge=Math.max(t.charge,(o.clip.frames.length-f)*FRAME);
                const lead=o.x<t.x||o.y<t.y;
                t.flash=(clips.gbal.lit_.frames.length-Number(lead))*FRAME;
                if(this.tile===t&&!this.inAir())this.fail(false,'dogpop',lead);
            }
        }
    }
    advanceItems(dt){
        for(const t of this.tiles.values()){
            if(t.popTime!==undefined&&!t.popped&&this.clock+1e-8>=t.popTime)this.pop(t);
            if(t.shaking>0)t.shaking-=dt;
            if(t.charge>0)t.charge-=dt;
            if(t.flash>0)t.flash=t.flash>dt+1e-8?t.flash-dt:0;
            if(t.type!=='y'||t.popped)continue;
            if(this.tile===t&&!this.inAir()&&!endStates.includes(this.state)){
                t.wait=(t.wait||0)+dt;
                t.sink=clamp(t.wait/FRAME-rules.settle,0,rules.sink);
                if(ticks(t.wait)>=rules.settle+rules.sink){t.falling=true;this.fail(true);}
            }else if(t.falling)t.sink+=15*dt/FRAME;
            else {t.wait=0;t.sink=Math.max(0,t.sink-dt/FRAME);}
        }
        for(const fx of this.fx)fx.age+=dt;
        if(this.fx.length)this.fx=this.fx.filter(o=>o.age<2*FRAME);
        for(const b of this.saws){
            [b.x,b.y,b.spin]=sawPosition(b,this.clock);
            if(!this.inAir()&&this.sawTouches(b))this.fail(false,'dogpop',true);
        }
        if(!this.inAir()&&this.tile?.charge>1e-8)this.fail();
        for(const [k,o] of this.items){
            const prev=ticks(o.age);
            o.age+=dt;
            const f=ticks(o.age);
            if(o.dropped!==undefined){
                o.dropped+=dt;
                if(o.dropped>35*FRAME){this.items.delete(k);continue;}
                continue;
            }
            if(prev===f||f<0)continue;
            this.cue(o.clip,prev,f);
            if(o.type==='batt'&&o.dropped===undefined){this.battery(o,f);continue;}
            if(o.state==='ready'){
                if(o.type==='bhiv'&&f>=rules.hive)this.activate(o,'swarm',clips.beehive.atck);
                if(o.type==='fire'&&f===o.spark){
                    this.cue(clips.firecracker.sprk,-1,0);
                    o.flash=f;o.spark+=30+(o.phase+f)%20;
                }
                continue;
            }
            switch(o.state){
                case 'attack':case 'flee':
                    if(f>=o.clip.frames.length){
                        if(o.state==='flee')this.items.delete(k);
                        else this.activate(o,'ready',null);
                    }
                    break;
                case 'panic':
                    if(f===3){
                        this.queuePop(this.tiles.get(k));
                        for(const [dx,dy] of steps)this.queuePop(this.tiles.get(key(o.x+dx,o.y+dy)));
                    }
                    break;
                case 'burn':
                    if(o.type==='fire'){
                        if(f===rules.fuse)this.explode(o);
                        else if(f%9===1&&f>9)this.sound.play('frcfizz');
                    }else{
                        if(f===0){
                            this.spread(o,n=>{
                                // A fresh flare can advance a pending reaction,
                                // but cannot restart one already playing.
                                if(!n||n.dropped!==undefined)return;
                                if(n.type==='kity'&&(n.state!=='flee'||n.age<0))
                                    this.activate(n,'flee',clips.cat.flee,4);
                                if(n.type==='porc'&&(n.state!=='panic'||n.age<0))
                                    this.activate(n,'panic',clips.porcupine.scrd,4+2*(n.phase%2));
                            });
                            if(this.item===o&&!this.inAir())this.fail();
                        }
                        if(f===rules.matches)this.spread(o,n=>this.ignite(n));
                    }
                    break;
                case 'explode':
                    if(f>=4)this.items.delete(k);
                    break;
                case 'angry':case 'swarm':
                    if(f>=o.clip.frames.length)this.activate(o,'ready',null);
                    else if(f>=o.clip.frames.length-rules.sting&&(o.state==='angry'||nearby(this,o)<=1))
                        this.fail(false,'dogpop',o.x<this.x||o.y<this.y);
                    break;
            }
        }
    }
    inAir(){
        return this.state==='transport'||this.state==='jump'||this.state==='launch';
    }
    tick(dt){
        this.remainder+=dt;
        while(this.remainder+1e-10>=STEP&&!this.finished){
            this.remainder-=STEP;
            this.step(STEP);
            const [x,y]=this.location();
            this.camera[0]=lerp(this.camera[0],x,.095);
            this.camera[1]=lerp(this.camera[1],y,.095);
        }
    }
    transport(){
        const dest=this.ports[this.ports.indexOf(this.item)^1];
        if(!dest)return false;
        this.target=[dest.x,dest.y];this.set('transport');
        return true;
    }
    step(dt){
        this.clock+=dt;
        const prev=ticks(this.time);
        this.time+=dt;
        const state=this.state;
        const frame=flightPhase(state,this.dir,ticks(this.time)),changed=prev!==ticks(this.time);
        if(state==='jump'||state==='launch'){
            if(state==='launch'&&changed&&prev<6&&frame>=6){
                const [u,v]=steps[this.dir];
                const below=this.items.get(key(this.x+u,this.y+v));
                if(below?.type==='matc'&&below.state==='burn'&&below.dropped===undefined)this.fail();
            }
            if(changed&&frame===(state==='jump'?5:1))this.sound.play(state==='jump'?'doghop':'dogfling');
            if(frame>=HOP_START+4&&!this.departed){
                this.departed=true;
                if(this.tile?.type==='s')this.pop(this.tile);
            }
        }
        if(state==='bark'&&changed&&frame===4)this.bark();
        if(state==='win'&&changed&&frame===rules.sag.length)this.sound.play('exit');
        if(state==='fall'&&changed){
            const after=frame-this.fallingPose.frames.length;
            if(after>=0&&after<50&&after%clips.dog.flal.frames.length===0)this.sound.play('bark');
            if(after===50)this.sound.play('dogpop');
        }
        if(state==='attack'&&changed&&frame===this.catHitFrame)this.sound.play('dogpop');
        if(state==='transport'){
            this.cue(clips.transporter.d_in,prev,frame);
            this.cue(clips.transporter.dout,prev-51,frame-51);
        }
        this.advanceItems(dt);
        if(this.state!==state)return;
        if(endStates.includes(state)){
            const end={win:ASCENT,fall:70,burst:41,attack:48}[state];
            if(frame>=end){this.finished=true;this.finish(state==='win');}
            return;
        }
        if(state==='enter'&&frame>=ENTRY)this.set('idle');
        else if(state==='jump'&&frame>=LAND||state==='launch'&&frame>=11)this.land();
        else if(state==='contact'&&frame>=1){this.set('idle');this.recovering=true;}
        else if(state==='transport'&&frame>=clips.dog.dft0.frames.length){
            [this.x,this.y]=this.target;this.set('idle');
            this.lightNearbyFuses();
            this.triggerCatAttack(true);
        }else if(state==='bark'&&frame>=8){
            if(this.item?.type!=='dflt'||!this.transport())this.set('idle');
        }else if(state==='turn'&&frame>=TURN)this.set('idle');
        if(this.state==='idle'){
            this.idle+=dt;
            const age=ticks(this.idle);
            if(age>=this.nextIdle){
                const kind=(this.number+age+this.dir)%2?'id1':'id2';
                this.rest={at:age,clip:clips.dog[kind+this.dir]};
                this.nextIdle+=100+(this.number+age*7)%60;
            }
            if(this.queue.length)this.perform(this.queue.shift());
            else if(this.heldDirection!==null)this.perform(this.heldDirection);
            else if(this.holdJump)this.jump(1);
        }
    }
    location(){
        const f=flightPhase(this.state,this.dir,this.time/FRAME);
        let a=0;
        if(this.state==='jump')a=clamp((f-HOP_START)/(LAND-HOP_START));
        if(this.state==='launch')a=clamp(f/11);
        if(this.state==='transport')a=ease(clamp((f-49)/6));
        return a?[lerp(this.x,this.target[0],a),lerp(this.y,this.target[1],a)]:[this.x,this.y];
    }
    pose(){
        const m=modelIndex[this.dir], f=flightPhase(this.state,this.dir,this.time/FRAME);
        if(this.state==='turn'){
            const from=modelIndex[this.prev],middle=372+from;
            return f<1.5?[275+from*20,middle,clamp(f/1.5)]:[middle,275+20*m,clamp((f-1.5)/1.5)];
        }
        if(this.state==='launch')return sample(clips.dog['flg'+this.dir],f);
        if(this.state==='jump')return frames(258+20*m,17,f);
        const nextAction=this.queue[0]??this.heldDirection??(this.holdJump?'jump':null);
        if(this.state==='contact'&&(nextAction==='jump'||nextAction===this.dir))
            return [258+20*m+LAND,258+20*m+HOP_START,clamp(f)];
        if(this.state==='fall'){
            const until=this.fallingPose.frames.length;
            return f<until?sample(this.fallingPose,f):sample(clips.dog.flal,f-until,true);
        }
        if(this.state==='bark')return sample(clips.dog['brk'+this.dir],f);
        if(this.state==='transport')return sample(clips.dog['dft'+this.dir],f);
        if(this.state==='contact'||this.state==='attack'||this.state==='win'){
            if(this.state==='attack'&&this.attackFromPort)return frames(275+m*20,3,f,true);
            if(f<7)return frames(258+20*m,17,LAND+f);
        }
        if(this.state==='idle'){
            if(this.recovering&&this.idle<6*FRAME)return frames(258+20*m,17,LAND+1+this.idle/FRAME);
            if(this.rest&&this.idle/FRAME<this.rest.at+this.rest.clip.frames.length)
                return sample(this.rest.clip,this.idle/FRAME-this.rest.at);
        }
        return frames(275+m*20,3,this.clock/FRAME,true);
    }
}

GAMEDATA.offset[148]=[1,34];
function tileHeight(tile){
    if(!tile)return 0;
    const sag=tile.shaking>0?displacement(rules.sag,rules.sag.length-tile.shaking/FRAME):0;
    return -sag-tile.sink;
}
function drawPuzzle(scene,game){
    const [cx,cy]=game.camera,t=game.clock/FRAME,f=flightPhase(game.state,game.dir,game.time/FRAME);
    const project=o=>boardPoint(o.x-cx,o.y-cy);
    const entering=game.state==='enter',winning=game.state==='win',port=game.state==='transport';
    const pose=game.pose();
    const pad=port&&pose[0]>=129&&pose[0]<=148?129+(pose[0]-129)%5:0;
    const exit=winning?Math.max(0,f-rules.sag.length)*15:0;
    const fall=game.state==='fall'?Math.max(0,f-game.fallingPose.frames.length)*10:0;
    // The first native frame already shows the dog on its starting balloon.
    // The other platforms descend 340 units over the next 34 intervals.
    // Looking straight down, height changes must not pan the board.
    const descent=entering?Math.max(0,ENTRY-1-f)*10*(scene.lift??1):0;
    const fallScroll=-Math.min(fall,150);
    const riderScroll=fallScroll-exit;
    const height=tileHeight;
    const position=(o,lift=0,scroll=fallScroll-descent)=>{
        const [x,y,z]=project(o);
        // Move each platform and its contents together along screen Y.
        const m=scene.rotation;
        if(!scroll||!m)return [x,y+scroll-lift,z];
        return [x+scroll*m[1],y-lift+scroll*m[4],z+scroll*m[7]];
    };
    const draw=(id,pos,h=0,opt={})=>{
        if(id)scene.draw(id,pos[0],pos[1]-h,pos[2],{anchor:true,...opt});
    };
    for(const [k,tile] of game.tiles){
        const o=game.items.get(k);
        if(tile.popped&&!o)continue;
        const pos=position(tile,height(tile),tile===game.tile?riderScroll:undefined);
        const center=scene.project(...pos);
        const reach=o?.type==='bhiv'?(o.state==='angry'?650:390):o?.type==='batt'?425:270;
        if(Math.abs(center[0])>scene.w/(2*(scene.zoom??1))+reach||Math.abs(center[1])>scene.h/(2*(scene.zoom??1))+reach)continue;
        const type=o?.type;
        let id=tile.type==='r'?redBall[tile.d]:tile.type==='g'?392:tile.type==='y'?509:
            tile.type==='e'?sample(clips.endbal.idle,t,true)[0]:376;
        const marked=tile.type==='r'||tile.type==='s'||tile.type==='e';
        if(tile.flash>0&&!marked)id=tile.type==='y'?508:399;
        if(!tile.popped&&type!=='dflt'&&type!=='matc'){
            if(tile.flash>0&&marked){
                // Keep the correct printed surface even during a discharge.
                const v=.069*Math.sin(2.75*tile.flash/FRAME);
                draw(id,pos,0,{scale:[1+v,1-v,1+v],tint:tile.type==='r'?[1,.65,.64]:[.5,.65,1]});
            }else draw(id,pos);
        }
        if(!o)continue;
        const age=o.age/FRAME,phase=age<0?'ready':o.state;
        if(o.dropped!==undefined)pos[1]+=Math.min(900,(o.dropped/FRAME)**2*1.65);
        switch(type){
            case 'tack':{
                const a=(Math.floor(t)+o.phase)%49;
                draw(a<3?clips.tack.glnt.frames[a]:493,pos,49);break;
            }
            case 'dflt':{
                let machine=69;
                const at=ticks(game.time),len=clips.transporter.d_in.frames.length;
                if(port&&game.item===o&&at<len)machine=pad||clips.transporter.d_in.frames[at];
                if(port&&game.target[0]===o.x&&game.target[1]===o.y&&at>=len)
                    machine=pad||(clips.transporter.dout.frames[at-len]??69);
                draw(machine,pos);
                break;
            }
            case 'kity':{
                if(phase==='attack'||phase==='flee'){
                    const [i,next,a]=sample(o.clip,age);
                    // ct26 is just the trailing legs and tail. The original
                    // moves this drawing up by 50 units and never fades it.
                    if(i===436)draw(i,pos,164);
                    else if(i>=429&&i<=434)draw(i,pos,49+MESHES.index[i][7]/2);
                    else draw(i,pos,48,{next:i===435?i:next,t:a});
                }else{
                    const a=(t+o.phase)%48;
                    if(a<15){
                        const [i,next,u]=sample(clips.cat.tail,a);
                        draw(i,pos,48,{next,t:u});
                    }else draw(a>=24&&a<25||a>=42&&a<43?412:411,pos,48);
                }
                break;
            }
            case 'porc':{
                const a=(Math.floor(t)+o.phase)%17;
                const i=phase==='panic'?sample(o.clip,age)[0]:a===3?461:a%2?467:460;
                draw(i,pos,48-(phase==='panic'?displacement(rules.quills,age):0));break;
            }
            case 'fire':{
                if(phase==='burn'){
                    // Burn only while the fuse clock is running. Delay, idle twinkle
                    // and a direct hit are separate events in the original game.
                    draw(386,pos,50,{burn:clamp(age/rules.fuse)});
                }else if(phase==='explode')draw(sample(o.clip,age)[0],pos,84);
                else draw(ticks(o.age)===o.flash?clips.firecracker.sprk.frames[0]:385,pos,50);
                break;
            }
            case 'matc':{
                if(!tile.popped)draw(phase==='burn'?loopFrame(o.clip,ticks(o.age)):439,pos);
                break;
            }
            case 'batt':{
                const id=o.clip?sample(o.clip,age)[0]:22,v=o.victim,opt={};
                if(id>=26&&v&&!v.popped&&o.dropped===undefined){
                    const target=position(v,height(v),v===game.tile?riderScroll:undefined);
                    // The model ends five units below its base, inside the other balloon.
                    const end=boardPoint(v.x-o.x,v.y-o.y,-5);
                    const shift=[target[0]-pos[0]-end[0],target[1]-pos[1],target[2]-pos[2]-end[2]];
                    if(shift.some(d=>Math.abs(d)>1e-5))opt.strike={end,shift};
                }
                draw(id,pos,46,opt);break;
            }
            case 'bhiv':{
                if(phase==='ready'){draw(34,pos,47);break;}
                const [id,next,t]=sample(o.clip,age);
                const opt={next,t};
                if(phase==='angry'&&o.pursuing){
                    const [x,y]=game.location();
                    if(Math.max(Math.abs(x-o.x),Math.abs(y-o.y))>2)opt.pursuit=[x-o.x,y-o.y];
                }
                draw(id,pos,47,opt);break;
            }
        }
    }
    for(const b of game.saws){
        draw(clips.sawblade.idle.frames[0],position(b),55,{matrix:sawRotation(b.spin??t)});
    }
    for(const o of game.fx){
        // Keep both original timed stages, expanding through each in 3D.
        const age=o.age/FRAME,phase=Math.min(1,ticks(o.age));
        const radius=phase ? .91+.18*(age-1) : .63+.48*age;
        draw(o.id+phase,position(o,-o.sink),0,{scale:[radius,radius,radius]});
    }
    const [dogX,dogY]=game.location();
    let foot=(game.item?.type==='dflt'?53:45);
    if(game.tile&&!game.inAir()&&game.state!=='fall')foot+=height(game.tile);
    let [x,y,z]=position({x:dogX,y:dogY},foot,riderScroll+fall);
    const frame=ticks(game.time);
    const burst=game.state==='burst'?frame:game.state==='attack'&&frame>=game.catHitFrame?frame-6:
        game.state==='fall'?frame-game.fallingPose.frames.length-50:-1;
    if(burst>=0){
        if(clips.dog.pop_.frames[burst])scene.draw(clips.dog.pop_.frames[burst],x,y-45,z,{center:true});
        return;
    }
    const [i,next,a]=pose;
    if(!i)return;
    if(game.state==='launch')y-=59*Math.sin(Math.PI*clamp(f/11));
    let planted=game.inAir()||game.state==='fall'?0:1;
    if(game.state==='jump'){
        planted=clamp(1-f/HOP_START);
        if(f>LAND-1){
            const dest=game.tiles.get(key(...game.target));
            if(dest&&!dest.popped&&dest.type!=='r'&&game.items.get(key(...game.target))?.type!=='dflt')
                planted=ease(clamp(f-LAND+1));
        }
    }
    if(game.item?.type==='dflt')planted=0;
    scene.dog(i,next,a,x,y,z,1,true,planted);
}

// Shared by the game and by tools that display the same 3D animations.
// The caller handles navigation, audio and the overlaid interface.
function menuLayout(entries){
    const firstRow=132,rowHeight=(398-firstRow)/(entries.length-2);
    return Array.from(entries,(element,i)=>({
        element,action:element.dataset.menu,x:124,y:i===0?86:firstRow+(i-1)*rowHeight,height:rowHeight
    }));
}
function drawMenuFrame(scene,view,pulse=1){
    const s=(view?.scale??1)*pulse;
    const wide=view?.columns?1.15:view?.portrait?1.11:1;
    scene.draw(451,0,0,0,{center:true,scale:[wide*s,s,s],
        matrix:view?.portrait?axisAngle(0,0,1,Math.PI/2):undefined});
}
function drawMenuModels(scene,elapsed,buttons,choosing,view){
    drawMenuFrame(scene,view,1.18-.18*ease(clamp(elapsed/.34)));
    const s=view?.scale??1;
    for(const {element,action,x,y} of buttons){
        const big=action==='play',focus=element.matches?.(':hover,:focus-visible');
        const size=(big||view?.columns||view?.portrait?1:.79)*(focus&&!choosing?1.09:1)*s;
        if(choosing&&action!==choosing.action){
            if(!choosing.drawn||choosing.time<FRAME)
                scene.draw(clips.menu.f1_2.frames[0],(x-320)*s,(y-240)*s,30,{center:true,scale:[size,size,size]});
        }else scene.draw(big?378:379,(x-320)*s,(y-240)*s,30,{center:true,scale:[size,size,size]});
    }
}
function makeTransition(scene,number,centerNumber=false){
    const digits=String(number),first=digits.length===1?6:4,cells=[];
    const direction=Math.floor(Math.random()*4),out=Math.floor(Math.random()*4);
    const bands=dir=>dir%2?18:13;
    const band=(dir,r,c)=>clamp([r,c,12-r,17-c][dir],0,bands(dir)-1);
    const columns=Math.max(18,Math.ceil(scene.w/37)+2),rows=Math.max(13,Math.ceil(scene.h/40)+2);
    // The original masks sit up to one cell above and left of center.
    // Leave room for the incoming wave when shifting the grid on phones.
    const pad=centerNumber?1:0;
    for(let r=-Math.ceil((rows-13)/2)-pad;r<13+Math.ceil((rows-13)/2);r++){
        for(let c=-Math.ceil((columns-18)/2)-pad;c<18+Math.ceil((columns-18)/2);c++){
            const digit=c<first+5?0:1,dx=c-first-5*digit;
            const on=!!GAMEDATA.digits[digits[digit]]?.[r-1]?.[dx];
            const delay=band(direction,r,c)+1+Math.floor(Math.random()*3);
            const color=String.fromCharCode((on?98:97)+2*Math.floor(Math.random()*6));
            const frames=clips.wipebal['w00'+color].frames;
            cells.push({on,x:(c-8.5)*37,y:(r-6)*40,delay,end:band(out,r,c),
                frames,pop:on?clips.wipebal['w01'+color].frames[0]:0});
        }
    }
    if(centerNumber){
        // Use the visible balloons, since 1 has a blank leading column.
        const visible=cells.filter(cell=>cell.on);
        const xs=visible.map(cell=>cell.x),ys=visible.map(cell=>cell.y);
        const cx=(Math.min(...xs)+Math.max(...xs))/2;
        const cy=(Math.min(...ys)+Math.max(...ys))/2;
        for(const cell of cells){cell.x-=cx;cell.y-=cy;}
    }
    const clear=bands(direction)+rules.transitionHold;
    return {number,cells,clear,finish:clear+bands(out)+rules.transitionEnd,clearing:false};
}
function drawTransition(scene,transition,f){
    for(const {on,x,y,delay,frames,end,pop} of transition.cells){
        const age=f-delay;
        if(age<0)continue;
        if(on&&f>=transition.clear){
            const at=f-transition.clear-end;
            if(at>=1)continue;
            scene.draw(at>=0?pop:frames.at(-1),x,y,4,{center:true});
        }else if(age<4||on){
            const i=Math.min(on?2:3,Math.floor(age));
            const growth=i<2?1+(age-i)*(i===0?1:.50):1;
            scene.draw(frames[i+3],x,y,on?2:0,{center:true,scale:[growth,growth,growth]});
        }
    }
}
function drawFinalModels(scene,f){
    const id=clips.dog.id33;
    scene.draw(455,0,62,-130,{center:true});
    const pose=f<id.frames.length?sample(id,f):sample(clips.dog.idl3,f,true);
    scene.dog(...pose,0,-65,35,1,true);
}
const titlePopAt=38;
function drawTitleModel(scene,phase){
    const k=Math.floor(phase),{spls,pop_}=clips.menu;
    const titleFrame=i=>i<titlePopAt?loopFrame(spls,i):pop_.frames[i-titlePopAt]||0;
    const i=titleFrame(k);
    if(i)scene.draw(i,-320,-240,0,{next:titleFrame(k+1)||i,t:ease(phase-k)});
}
