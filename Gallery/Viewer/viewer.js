"use strict";
// Gallery.html owns frame selection and playback for both views.
viewer=(()=>{
 const lib=POP_MODELS.frames,regular=groups.length,defaultHint=$('hint').textContent;
 const actions={Idle:'Ожидание',Hop:'Прыжок',Bark:'Лай',Trot:'Бег',Tumble:'Кувырок',Sit:'Сидеть',Turn:'Поворот'};
 const directions=['↖','↗','↙','↘'];
 const presets={front:[0,0],side:[-Math.PI/2,0],top:[0,Math.PI/2],back:[Math.PI,0]};
 const activeView={yaw:0,pitch:0,zoom:1,pan:[0,0],center:[0,0,0],size:[1,1,1],wire:false};
 const canvas=$('model'),selector=$('modelGroups'),parts=$('parts');
 let stage=null,active=false,lastGame=411,current=0,epoch=0,items=[],frameSet=[],raf=0,previous=0;
 let optionKey='',savedFps='6',rig=false;
 const extraStart=groups.length;
 groups.push(['Пёс · четыре позы',directions.map((_,i)=>'view'+i)],['Звёздный фон',[520]]);
 for(const [key,name] of Object.entries(actions)){
    const total=POP_MODELS.actions[key];
    groups.push(['Пёс · '+name,Array.from({length:total},(_,i)=>key+(i+1))]);
 }
 function section(title,from,to){
    const parent=document.createElement('optgroup');parent.label=title;
    for(let i=from;i<to;i++){
        const [name,list]=groups[i];
        const missing=!list.some(id=>lib[id]);
        const o=new Option(name+'  ·  '+(missing?'2D':list.length),i);
        parent.append(o);
    }
    selector.append(parent);
 }
 section('Отдельные модели',extraStart,extraStart+2);
 section('Пёс · скелетная анимация',extraStart+2,groups.length);
 section('Кадры игры',0,regular);
 function link(href,label){
    const el=document.createElement('a');el.href=href;el.textContent=label;$('files').append(el);
 }
 function group(n){
    current=n;
    selector.value=String(n);
    const solo=active&&n>=regular,animated=solo&&n>=extraStart+2;
    if(animated!==rig){
        if(animated){savedFps=$('fps').value;$('fps').value='24';}
        else $('fps').value=savedFps;
        rig=animated;
    }
    document.body.classList.toggle('solo',solo);
    $('frameLabel').hidden=solo;
    optionKey='';parts.replaceChildren();
    frameSet=ids.flatMap(id=>lib[id]||[]);
    if(!active)return;
    // Drop references before trim frees buffers. The next frame may arrive
    // several animation ticks later when its local bundle is first decoded.
    items=[];
    stage?.trim(new Set(frameSet.map(r=>r[0])));
    reset();
 }
 function mode(enabled,id){
    globalThis.liveGallery?.hide();
    pause();
    if(!active&&galleryFrames[ids[ix]])lastGame=ids[ix];
    active=enabled;epoch++;items=[];
    $('mode2').setAttribute('aria-pressed',!active);
    $('mode3').setAttribute('aria-pressed',active);
    $('modelArea').hidden=selector.hidden=!active;
    $('compare').hidden=$('groups').hidden=$('overlayLabel').hidden=active;
    $('hint').textContent=active?
        'Мышь или палец вращают модель. Колесо и щипок меняют масштаб. Правая кнопка мыши сдвигает вид. Двойной щелчок возвращает камеру. Пробел запускает анимацию.':defaultHint;
    if(!active){$('spin').checked=false;stage?.trim(new Set());}
    jump(id??lastGame);
 }
 function navigate(hash){
    const three=hash.startsWith('3d/'),value=three?hash.slice(3):hash;
    const id=Number(value)||value;
    mode(three,galleryFrames[id]||three&&lib[id]?id:411);
 }
 function bounds(rows){
    const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
    for(const entry of rows)for(let k=0;k<3;k++){
        lo[k]=Math.min(lo[k],entry[3][k]);hi[k]=Math.max(hi[k],entry[4][k]);
    }
    activeView.center=lo.map((x,k)=>(x+hi[k])*.5);
    activeView.size=lo.map((x,k)=>Math.max(hi[k]-x,.01));
 }
 const partName=p=>p.source+'/'+p.index+'/'+p.name.replace(/\.\d{3,}$/,'');
 function visible(){
    const v=parts.value;
    return v?items.filter(p=>partName(p)===v||p.source===v):items;
 }
 function fit(){
    const chosen=visible();
    if(parts.value&&chosen.length){
        bounds(chosen.map(({pos,matrix})=>{
            const r=[0,1,2].map(j=>Math.hypot(matrix[j],matrix[j+3],matrix[j+6]));
            return [0,0,0,pos.map((x,j)=>x-r[j]),pos.map((x,j)=>x+r[j])];
        }));
    }else if(frameSet.length){
        // Keep a stable pivot throughout a playing clip. When stopped, make
        // even a small isolated effect fill the available inspection area.
        bounds(timer||rig?frameSet:lib[ids[ix]]||frameSet);
    }
    const tris=chosen.reduce((n,p)=>n+p.shape[4]/3,0);
    $('stats').textContent='Деталей '+chosen.length+' · Граней '+tris.toLocaleString('ru-RU');
 }
 function options(){
    const key=items.map(partName).join('\n');
    if(key===optionKey)return;
    optionKey=key;
    const old=parts.value;
    parts.replaceChildren(new Option('Все детали',''));
    const src=[...new Set(items.map(p=>p.source))];
    if(src.length>1)for(const path of src)parts.add(new Option(path==='Game Poses.blend'?'Только пёс':'Только машинка',path));
    for(const p of items)parts.add(new Option(p.name,partName(p)));
    if(old&&Array.from(parts.options).some(o=>o.value===old))parts.value=old;
 }
 function state(text){
    $('modelState').hidden=!text;$('modelState').textContent=text;
 }
 async function sync(id){
    const token=++epoch;
    const sources=lib[id];
    const solo=current>=regular;
    if(!solo)lastGame=id;
    canvas.dataset.frame='';
    canvas.hidden=$('controls').hidden=$('zoomButtons').hidden=!sources;
    $('flat').hidden=!!sources;
    $('modelArea').classList.toggle('flat',!sources);
    if(!sources){
        items=[];state('');$('flat').querySelector('img').src=file(id);
        return;
    }
    if(solo){
        const label=current===extraStart?'Исходный ракурс '+directions[ix]:rig?'Скелет · 24 кадр/с':'Звёзды';
        $('caption').textContent=label;
        link(sources[0][1],sources[0][1].split('/').pop());
        if(rig||id===520)link(rig?'Balloon Dog.glb':'World/GLB/Stars.glb','GLB');
    }
    $('project').textContent=sources.map(s=>s[1].split('/').pop()).join(' + ');
    if(!items.length)state('Загрузка модели…');
    try{
        if(!stage)stage=new PopStage(canvas);
        const model=await stage.parts(id);
        if(token!==epoch||!active)return;
        items=model;
        options();fit();state('');
        canvas.dataset.frame=String(id);
        redraw();
    }catch(error){
        if(token!==epoch)return;
        items=[];state(error.message);console.error(error);
    }
 }
 function reset(){
    $('spin').checked=false;
    Object.assign(activeView,{pitch:rig ? .18 : 0,yaw:rig ? -.74 : 0,zoom:1,pan:[0,0]});
    redraw();
 }
 function redraw(){if(active&&!raf)raf=requestAnimationFrame(draw);}
 function draw(t){
    raf=0;
    if(!active||!stage||!items.length||canvas.hidden)return;
    activeView.spin=$('spin').checked;
    if(activeView.spin){
        activeView.yaw+=Math.min(.06,(t-previous)*.001)*.65;
        redraw();
    }
    previous=t;
    activeView.wire=$('wire').checked;
    $('zoom').textContent=Math.round(activeView.zoom*100)+'%';
    for(const b of document.querySelectorAll('[data-angle]')){
        const [a,p]=presets[b.dataset.angle];
        b.setAttribute('aria-pressed',Math.abs(a-activeView.yaw)<.001&&Math.abs(p-activeView.pitch)<.001);
    }
    stage.render(visible(),activeView);
 }
 function zoom(factor){
    activeView.zoom=Math.min(12,Math.max(.15,activeView.zoom*factor));
    redraw();
 }
 const touches=new Map();
 const pairDistance=()=>{
    const [a,b]=touches.values();
    return Math.max(1,Math.hypot(a.x-b.x,a.y-b.y));
 };
 canvas.onpointerdown=e=>{
    if(e.button>2)return;
    canvas.setPointerCapture(e.pointerId);
    $('spin').checked=false;
    touches.set(e.pointerId,{x:e.clientX,y:e.clientY,pan:e.button!==0||e.shiftKey});
 };
 canvas.onlostpointercapture=e=>touches.delete(e.pointerId);
 canvas.onpointermove=e=>{
    const last=touches.get(e.pointerId);if(!last)return;
    const dx=e.clientX-last.x,dy=e.clientY-last.y;
    const before=touches.size===2?pairDistance():0;
    last.x=e.clientX;last.y=e.clientY;
    if(before){zoom(pairDistance()/before);return;}
    if(last.pan){activeView.pan[0]+=dx;activeView.pan[1]+=dy;}
    else{
        activeView.yaw+=dx*.009;
        activeView.pitch=Math.max(-Math.PI/2,Math.min(Math.PI/2,activeView.pitch-dy*.009));
    }
    redraw();
 };
 canvas.oncontextmenu=e=>e.preventDefault();
 canvas.ondblclick=reset;
 canvas.addEventListener('wheel',e=>{e.preventDefault();zoom(Math.exp(-Math.max(-180,Math.min(180,e.deltaY))*.0016));},{passive:false});
 canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();pause();state('Ожидание восстановления WebGL…');});
 canvas.addEventListener('webglcontextrestored',()=>{stage=null;items=[];if(active)sync(ids[ix]);});
 for(const b of document.querySelectorAll('[data-angle]'))b.onclick=()=>{
    $('spin').checked=false;
    [activeView.yaw,activeView.pitch]=presets[b.dataset.angle];activeView.pan=[0,0];redraw();
 };
 $('plus').onclick=()=>zoom(1.25);$('minus').onclick=()=>zoom(.8);
 $('home').onclick=reset;
 $('wire').onchange=$('spin').onchange=redraw;
 parts.onchange=()=>{activeView.pan=[0,0];activeView.zoom=1;fit();redraw();};
 selector.onchange=()=>choose(Number(selector.value));
 function suspend(){
    pause();active=false;epoch++;items=[];stage?.trim(new Set());
    $('spin').checked=false;
 }
 $('mode2').onclick=()=>{if(active||$('archive').hidden)mode(false);};
 $('mode3').onclick=()=>{if(!active)mode(true);};
 new ResizeObserver(redraw).observe(canvas);
 return {show:sync,group,jump:navigate,suspend,get active(){return active;}};
})();
if(entry.startsWith('3d/'))viewer.jump(entry);
