"use strict";
// Project the four legal steps, including gaps. Work in CSS pixels so
// changing the WebGL render resolution never changes what a tap means.
function jumpTargets(scene,game){
    const scale=scene.width*scene.zoom/scene.w;
    const [x,y]=['jump','launch','transport'].includes(game.state)?game.target:[game.x,game.y];
    const [cx,cy]=game.camera;
    const entry=game.state==='enter'?Math.max(0,ENTRY-1-game.time/FRAME)*10*scene.lift:0;
    const project=(u,v)=>{
        const tile=game.tiles.get(key(u,v));
        const [px,py,z]=scene.project(...boardPoint(u-cx,v-cy,tileHeight(tile)));
        return {x:scene.width/2+px*scale,y:scene.height/2+(py-(tile===game.tile?0:entry))*scale,
            z,solid:!!tile&&!tile.popped};
    };
    const origin=project(x,y);
    const choices=steps.map(([dx,dy],dir)=>({...project(x+dx,y+dy),dir}));
    return {origin,choices,rx:44*scale,ry:(44+9*Math.abs(scene.lift))*scale};
}

function pickJump({origin,choices,rx,ry},x,y){
    const distance=p=>Math.hypot((x-p.x)/rx,(y-p.y)/ry);
    const neighbors=choices.filter(p=>p.solid);
    // At a shallow viewing angle two balloon silhouettes can overlap.
    const direct=neighbors.filter(p=>distance(p)<=1).sort((a,b)=>b.z-a.z);
    if(direct.length)return direct[0];
    if(distance(origin)<.8)return null;
    const nearest=neighbors.sort((a,b)=>distance(a)-distance(b))[0];
    if(nearest&&distance(nearest)<=1+Math.min(.52,16/rx))return nearest;
    let best=null,score=-Infinity;
    for(const p of choices){
        const dx=p.x-origin.x,dy=p.y-origin.y;
        const dot=(dx*(x-origin.x)+dy*(y-origin.y))/Math.hypot(dx,dy);
        if(dot>score){best=p;score=dot;}
    }
    return best;
}

function createControls(canvas){
    const stick=$('stick'),knob=$('knob'),marker=$('landing'),tools=$('tools');
    let press=null,holding=null,joystick=null,pinch=null,flash=null;
    const fingers=new Map();
    const canPlay=()=>mode==='play'&&!mixing&&!$('levels').open&&!document.hidden;
    function selected(x,y){
        const grid=jumpTargets(scene,game);
        const target=pickJump(grid,x,y);
        return target&&{...target,rx:grid.rx,ry:grid.ry};
    }
    const distance=()=>{
        const [a,b]=fingers.values();
        return Math.hypot(a.x-b.x,a.y-b.y);
    };
    const zoom=n=>orbit.zoom=clamp(n,.55,1.75);
    const tilt=n=>orbit.pitch=clamp(n,-1.16,TOP);
    const touchMode=()=>document.body.classList.add('touch');
    if(matchMedia('(pointer:coarse)').matches||navigator.maxTouchPoints)touchMode();
    addEventListener('pointerdown',e=>{if(e.pointerType==='touch')touchMode();},true);

    function showTarget(target){
        marker.hidden=!target;
        if(!target)return;
        const {rx,ry}=target;
        const size=Math.max(2*rx+8,32);
        marker.style.width=size+'px';
        marker.style.height=Math.max(2*ry+8,32)+'px';
        marker.style.left=target.x+'px';
        marker.style.top=target.y+'px';
        marker.classList.toggle('gap',!target.solid);
    }
    function stopPress(){
        clearTimeout(holding);
        if(press?.repeating)press.board.heldDirection=null;
        press=null;
        flash=null;
        marker.hidden=true;
        document.body.classList.remove('drag');
    }
    function stopStick(){
        joystick=null;
        knob.style.transform='';
        stick.classList.remove('moving');
    }
    function setMenu(open){
        tools.setAttribute('aria-expanded',String(open));
        $('toolbar').classList.toggle('expanded',open);
    }
    function cancel(){
        stopPress();
        stopStick();
        fingers.clear();pinch=null;
        setMenu(false);
    }
    function commit(repeat){
        const p=press;
        if(!p||p.rotating||p.repeating||!canPlay())return;
        advanceGame();
        if(press!==p||game!==p.board||endStates.includes(game.state))return;
        const target=selected(p.x,p.y);
        if(!target)return;
        game.move(target.dir);
        if(repeat){
            p.repeating=true;
            game.heldDirection=target.dir;
        }
        return target;
    }
    function armHold(){
        clearTimeout(holding);
        holding=setTimeout(()=>commit(true),410);
    }
    canvas.addEventListener('contextmenu',e=>e.preventDefault());
    canvas.addEventListener('pointerdown',e=>{
        if(mixing||$('levels').open)return;
        if(e.button===2&&e.pointerType==='mouse'&&canPlay()){
            e.preventDefault();stopPress();input('Space');return;
        }
        if(e.button!==0)return;
        audio.unlock();
        if(mode==='transition'){input('Enter');return;}
        if(mode==='title'){menu();return;}
        if(!canPlay()||joystick)return;
        if(tools.getAttribute('aria-expanded')==='true'){setMenu(false);return;}
        e.preventDefault();
        canvas.setPointerCapture(e.pointerId);
        const x=e.clientX,y=e.clientY;
        const touch=e.pointerType!=='mouse';
        if(touch){
            fingers.set(e.pointerId,{x,y});
            if(fingers.size>1){
                stopPress();
                if(fingers.size===2)pinch={zoom:orbit.zoom,distance:Math.max(1,distance())};
                return;
            }
        }
        stopPress();
        press={id:e.pointerId,board:game,touch,x,y,x0:x,y0:y,...orbit};
        showTarget(selected(x,y));
        armHold();
    });
    canvas.addEventListener('pointermove',e=>{
        const x=e.clientX,y=e.clientY;
        if(fingers.has(e.pointerId))fingers.set(e.pointerId,{x,y});
        if(pinch&&fingers.size===2){
            zoom(pinch.zoom*distance()/pinch.distance);
            return;
        }
        const p=press;
        if(!p||p.id!==e.pointerId||p.repeating)return;
        const dx=x-p.x0,dy=y-p.y0;
        if(!p.touch&&(p.rotating||Math.hypot(dx,dy)>6)){
            clearTimeout(holding);p.rotating=true;
            document.body.classList.add('drag');
            orbit.yaw=p.yaw+dx*.006;
            tilt(p.pitch-dy*.005);
            marker.hidden=true;
        }else{
            if(Math.hypot(x-p.x,y-p.y)>2)armHold();
            p.x=x;p.y=y;
        }
    });
    function release(e){
        fingers.delete(e.pointerId);
        if(fingers.size<2)pinch=null;
        if(!press||press.id!==e.pointerId)return;
        const p=press;
        const inside=e.clientX>=0&&e.clientX<innerWidth&&e.clientY>=0&&e.clientY<innerHeight;
        let target;
        if(e.type==='pointerup'&&inside&&document.elementFromPoint(e.clientX,e.clientY)===canvas){
            if(p.repeating)advanceGame();
            else if(p.touch||Math.hypot(e.clientX-p.x0,e.clientY-p.y0)<=6){
                p.x=e.clientX;p.y=e.clientY;
                target=commit(false);
            }
        }
        stopPress();
        if(target)flash={target,until:performance.now()+155};
    }
    for(const name of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(name,release);
    canvas.addEventListener('wheel',e=>{
        if(!canPlay())return;
        e.preventDefault();
        stopPress();
        const units=e.deltaMode===1?16:e.deltaMode===2?innerHeight:1;
        zoom(orbit.zoom*Math.exp(-clamp(e.deltaY*units,-200,200)*.0015));
    },{passive:false});
    // Keep rapid taps available for jumping. A double click on Pop's own
    // balloon is safe to use as an additional camera reset shortcut.
    canvas.addEventListener('dblclick',e=>{
        if(canPlay()&&!selected(e.clientX,e.clientY))faceFront();
    });
    function steer(e){
        const r=stick.getBoundingClientRect();
        const dx=e.clientX-r.left-r.width/2,dy=e.clientY-r.top-r.height/2;
        const range=r.width*.31,len=Math.hypot(dx,dy);
        const scale=len<4?0:1/Math.max(range,len);
        joystick={id:e.pointerId,x:dx*scale,y:dy*scale};
        knob.style.transform='translate('+joystick.x*range+'px,'+joystick.y*range+'px)';
    }
    stick.onpointerdown=e=>{
        if(!canPlay()||e.button!==0||joystick)return;
        e.preventDefault();audio.unlock();stopPress();
        stick.setPointerCapture(e.pointerId);
        stick.classList.add('moving');steer(e);
    };
    stick.onpointermove=e=>{if(joystick?.id===e.pointerId)steer(e);};
    stick.onpointerup=stick.onpointercancel=stick.onlostpointercapture=e=>{
        if(joystick?.id===e.pointerId)stopStick();
    };
    tools.onclick=()=>{
        stopPress();stopStick();
        setMenu(tools.getAttribute('aria-expanded')!=='true');
    };
    $('toolbar').addEventListener('click',e=>{if(e.target.closest('[data-key]'))setMenu(false);});
    function update(dt){
        if(!joystick)return;
        orbit.yaw+=joystick.x*Math.min(dt,.1)*2.65;
        tilt(orbit.pitch-joystick.y*Math.min(dt,.1)*1.6);
    }
    function draw(now){
        if(press&&!press.rotating&&!press.repeating&&!endStates.includes(game.state))
            showTarget(selected(press.x,press.y));
        else if(flash&&now<flash.until)showTarget(flash.target);
        else {flash=null;marker.hidden=true;}
    }
    return {cancel,update,draw};
}
