"use strict";
(()=>{
const $=id=>document.getElementById(id);
const canvas=$('board'),ctx=canvas.getContext('2d'),atlas=$('atlas');
const {side,cell,maxTiles,maxExtras,maxSaws}=LevelFile;
const icons={s:0,e:1,g:2,y:3,r:4,turn:-1,tack:5,kity:6,porc:7,bhiv:8,fire:9,batt:10,matc:11,dflt:12,sawb:13};
const languageKey='pop.editor.language';
let ui=EditorText.en,suggestedTitle=null;
const track=$('track'),listen=$('listenTrack');
let music=1,musicLibrary,previewOutput,preview=null;
for(const n of [1,2,3,4,5,0])track.add(new Option('',n));
function previewControls(){
    track.value=music;
    listen.disabled=music===0;
    listen.title=preview?ui.stop:ui.listen;
    listen.setAttribute('aria-label',listen.title);
    listen.setAttribute('aria-pressed',String(!!preview));
    listen.querySelector('use').setAttribute('href',preview?'#stop':'#listen');
}
function stopPreview(){
    if(!preview)return;
    const node=preview;
    preview=null;
    node.onended=null;
    if(node.buffer)node.stop();
    node.disconnect();
    previewControls();
}
// Keep the large embedded soundtrack off the editor's initial load path.
function loadMusic(){
    return musicLibrary??=new Promise((resolve,reject)=>{
        const script=document.createElement('script');
        script.src='music.js';
        script.onload=()=>resolve();
        script.onerror=()=>{musicLibrary=null;script.remove();reject(Error('music.js'));};
        document.head.append(script);
    });
}
async function previewTrack(){
    if(preview)return stopPreview();
    if(!music)return;
    let node;
    try{
        if(!previewOutput){
            const audio=new AudioContext();
            previewOutput=audio.createGain();
            previewOutput.gain.value=.55;
            previewOutput.connect(audio.destination);
        }
        const audio=previewOutput.context;
        node=preview=audio.createBufferSource();
        previewControls();
        await Promise.all([audio.resume(),loadMusic()]);
        if(preview!==node)return;
        const data=MUSIC[LevelFile.musicKey(music)];
        const bytes=Uint8Array.fromBase64?Uint8Array.fromBase64(data):Uint8Array.from(atob(data),c=>c.charCodeAt(0));
        const clip=await audio.decodeAudioData(bytes.buffer);
        if(preview!==node)return;
        node.buffer=clip;
        node.connect(previewOutput);
        node.onended=stopPreview;
        node.start();
    }catch{
        if(node&&preview!==node)return;
        stopPreview();
        say(ui.previewError,true);
    }
}
listen.onclick=previewTrack;
track.onchange=()=>{
    const before=snapshot(),next=Number(track.value);
    stopPreview();
    music=next;
    previewControls();
    remember(before);
};
document.addEventListener('visibilitychange',()=>{if(document.hidden)stopPreview();});
addEventListener('pagehide',stopPreview);
function browserLanguage(){
    const preferred=navigator.languages?.[0]||navigator.language||'en';
    return /^ru(?:-|$)/i.test(preferred)?'ru':'en';
}
function setLanguage(choice){
    const auto=browserLanguage(),lang=choice==='auto'?auto:choice;
    ui=EditorText[lang];
    document.documentElement.lang=lang;
    document.title='Pop! · '+ui.editor;
    $('language').value=choice;
    for(const el of document.querySelectorAll('[data-text]'))el.textContent=ui[el.dataset.text];
    for(const el of document.querySelectorAll('[data-label]'))el.setAttribute('aria-label',ui[el.dataset.label]);
    for(const el of document.querySelectorAll('[data-hint]'))el.title=ui[el.dataset.hint];
    $('language').options[0].textContent=ui.auto+' · '+$('language').querySelector('[value="'+auto+'"]').textContent;
    $('title').placeholder=ui.untitled;
    if(suggestedTitle)$('title').value=ui[suggestedTitle];
    $('originals').label=ui.originals;
    for(const option of track.options)option.textContent=+option.value?ui.track+' '+option.value:ui.silent;
    previewControls();
    for(const option of $('originals').children)option.textContent=ui.level+' '+option.value;
    for(const btn of document.querySelectorAll('[data-tool]')){
        const [label,tip]=ui.tools[btn.dataset.tool];
        btn.querySelector('span').textContent=label;
        btn.setAttribute('aria-label',label);
        btn.title=tip;
    }
    for(const btn of document.querySelectorAll('[data-dir]')){
        btn.title=ui.directions[btn.dataset.dir];
        btn.setAttribute('aria-label',btn.title);
    }
    for(const card of document.querySelectorAll('[data-guide]')){
        const [label,tip]=ui.tools[card.dataset.guide];
        card.querySelector('strong').textContent=label;
        card.querySelector('span').textContent=tip;
    }
    showTip(tool);
    say('');refresh();
}
const demo=[
    'POP! 1','s 28 24 2','g 27 24','g 27 23','g 26 22 tack','g 26 23','y 26 24',
    'g 26 25','g 25 23','r 25 24 2','g 25 25','g 25 26 kity','g 24 23','y 24 25',
    'g 23 23','g 23 24','g 23 25','g 23 26 tack','g 22 23','g 22 24','e 21 24'
].join('\n');
const cells=new Map(),undo=[],redo=[],order=[0,2,1,3],dogs=[14,15,0,16];
let tool='g',direction=2,selected=null,sawFrom=null,hover=null,gesture=null,space=false;
let width=0,height=0,zoom=64,cx=24.5,cy=24.5,timer,raf,paletteDirection;
const inside=(x,y)=>x>=0&&y>=0&&x<side&&y<side;
const point=(x,y)=>[width/2+(cx-x)*zoom,height/2+(y-cy)*zoom];
const clamp=(a,lo,hi)=>Math.max(lo,Math.min(hi,a));
const locate=(x,y)=>({x:Math.round(cx-(x-width/2)/zoom),y:Math.round(cy+(y-height/2)/zoom)});
const next=d=>order[(order.indexOf(d)+1)%4];
function say(text,bad=false){
    const box=$('message');
    clearTimeout(timer);
    box.hidden=!text;box.textContent=text;box.classList.toggle('bad',bad);
    if(text)timer=setTimeout(()=>box.hidden=true,bad?4800:2400);
}
function bounds(){
    const items=[...cells.values()],xs=items.map(o=>o.x),ys=items.map(o=>o.y);
    return {minX:Math.min(...xs),maxX:Math.max(...xs),minY:Math.min(...ys),maxY:Math.max(...ys)};
}
function fit(){
    const {minX,maxX,minY,maxY}=cells.size?bounds():{minX:21.5,maxX:27.5,minY:21.5,maxY:27.5};
    cx=(minX+maxX)/2;cy=(minY+maxY)/2;
    zoom=clamp(Math.floor(Math.min(width/(maxX-minX+3.6),height/(maxY-minY+3.2))),4,96);
    paint();
}
// Both endpoints of every saw are tiles, so clamping the group protects the full path.
function translate(dx,dy,box){
    dx=clamp(dx,-box.minX,side-1-box.maxX);
    dy=clamp(dy,-box.minY,side-1-box.maxY);
    if(dx||dy){
        const active=cells.get(selected),items=[...cells.values()];
        cells.clear();
        for(const tile of items){
            tile.x+=dx;tile.y+=dy;
            if(tile.saw){tile.saw[0]+=dx;tile.saw[1]+=dy;}
            cells.set(cell(tile.x,tile.y),tile);
        }
        selected=active?cell(active.x,active.y):null;
    }
    return [dx,dy];
}
function keepVisible(){
    if(!cells.size)return;
    const {minX,maxX,minY,maxY}=bounds();
    const [left,top]=point(maxX+.5,minY-.5),[right,bottom]=point(minX-.5,maxY+.5);
    if(right<=0||bottom<=0||left>=width||top>=height)return fit();
    // Let the group move freely. Only scroll as far as needed to reveal its outer cells.
    const pad=Math.min(12,zoom/4);
    function scroll(a,b,size,ruler){
        const lo=(zoom>24?ruler:0)+pad,hi=size-pad;
        if(b-a>hi-lo)return 0;
        return clamp(0,lo-a,hi-b)/zoom;
    }
    cx=clamp(cx+scroll(left,right,width,23),0,side-1);
    cy=clamp(cy-scroll(top,bottom,height,20),0,side-1);
}
function moveLevel(dx,dy,center=false){
    if(gesture||!cells.size)return;
    if(sawFrom)return say(ui.sawPending,true);
    const box=bounds(),before=snapshot();
    if(center){
        dx=Math.floor((side-1-box.minX-box.maxX)/2);
        dy=Math.floor((side-1-box.minY-box.maxY)/2);
    }
    const [mx,my]=translate(dx,dy,box);
    if(!mx&&!my){
        if(center)fit();
        return say(center?ui.alreadyCentered:ui.edge);
    }
    remember(before,center?fit:keepVisible);
    say(center?ui.centered:'');
}
function resize(){
    const ratio=Math.min(devicePixelRatio||1,2);
    width=canvas.clientWidth;height=canvas.clientHeight;
    canvas.width=Math.round(width*ratio);canvas.height=Math.round(height*ratio);
    ctx.setTransform(ratio,0,0,ratio,0,0);
    fit();
}
function magnify(factor,x=width/2,y=height/2){
    const old=zoom;
    zoom=clamp(zoom*factor,4,144);
    cx=clamp(cx+(x-width/2)*(1/zoom-1/old),0,side-1);
    cy=clamp(cy+(y-height/2)*(1/old-1/zoom),0,side-1);
    paint();
}
function toLevel(){
    const level={start:null,tiles:[],extras:[],music};
    for(const {x,y,t,d=0,o,saw} of [...cells.values()].sort((a,b)=>a.x-b.x||a.y-b.y)){
        level.tiles.push([x,y,t,t==='r'?d:0]);
        if(t==='s')level.start=[x,y,d];
        if(o)level.extras.push([x,y,o]);
        if(saw)level.extras.push([x,y,'sawb',...saw]);
    }
    return level;
}
function load({level,title,titleKey=null}){
    stopPreview();
    music=level.music??1;
    previewControls();
    cells.clear();
    suggestedTitle=titleKey;
    $('title').value=titleKey?ui[titleKey]:title;
    for(const [x,y,t,d] of level.tiles)cells.set(cell(x,y),{x,y,t,d:t==='s'?level.start[2]:d});
    for(const [x,y,o,u,v] of level.extras){
        const tile=cells.get(cell(x,y));
        if(!tile)continue;
        if(o==='sawb')tile.saw=[u,v];
        else tile.o=o;
    }
    direction=level.start?.[2]??2;
    select('g');
}
function snapshot(){return JSON.stringify([suggestedTitle?null:$('title').value,[...cells.values()],suggestedTitle,music]);}
function remember(before,align=null){
    if(before!==snapshot()){
        undo.push({state:before,align});
        if(undo.length>120)undo.shift();
        redo.length=0;
    }
    align?.();
    refresh();
}
function restore(from,to){
    if(!from.length||gesture)return;
    const {state,align}=from.pop();
    to.push({state:snapshot(),align});
    const [title,list,titleKey,restoredMusic]=JSON.parse(state);
    stopPreview();
    music=restoredMusic;
    previewControls();
    suggestedTitle=titleKey;
    $('title').value=titleKey?ui[titleKey]:title;
    cells.clear();
    for(const t of list)cells.set(cell(t.x,t.y),t);
    selected=sawFrom=null;
    align?.();
    say('');
    refresh();
}
function replace(data){
    if(gesture)return;
    const before=snapshot();
    load(data);remember(before,fit);
    say(ui.replaced);
}
function check(){
    const all=[...cells.values()];
    const props=all.filter(o=>o.o),saws=all.filter(o=>o.saw);
    const count=props.length+saws.length;
    $('counts').textContent=ui.balloons+' '+cells.size+' / '+maxTiles+'　'+ui.objects+' '+count+' / '+maxExtras;
    if(cells.size>maxTiles)return ui.tooManyBalloons(maxTiles);
    if(count>maxExtras)return ui.tooManyObjects(maxExtras);
    if(saws.length>maxSaws)return ui.tooManySaws(maxSaws);
    if(!all.some(o=>o.t==='s'))return ui.needStart;
    if(!all.some(o=>o.t==='e'))return ui.needFinish;
    const ports=props.filter(o=>o.o==='dflt').length;
    if(ports===1)return ui.needPort;
    if(ports>2)return ui.extraPorts;
    return '';
}
function refresh(){
    $('undo').disabled=!undo.length;$('redo').disabled=!redo.length;
    $('center').disabled=$('moveAll').disabled=!cells.size;
    const error=check();
    $('status').classList.toggle('warn',!!error||!!sawFrom);
    $('status').textContent=sawFrom?ui.sawEnd:error||(tool==='move'?ui.moveHint:ui.ready);
    for(const el of document.querySelectorAll('[data-dir]'))el.setAttribute('aria-pressed',+el.dataset.dir===direction);
    if(direction!==paletteDirection)paletteIcons();
    paint();
}
function useLevel(test){
    if(test)stopPreview();
    const error=check();
    if(error||sawFrom)return say(error||ui.sawPending,true);
    try{
        const level=toLevel(),title=$('title').value.trim()||ui.untitled;
        if(test)window.open(LevelFile.link('index.html',level,title),'_blank','noopener');
        else LevelFile.download(level,title);
    }catch{say(ui.invalid,true);}
}
async function openFile(file){
    if(!file)return;
    try{replace(await LevelFile.read(file));}
    catch{say(ui.badFile,true);}
}
function showTip(id){
    const [label,tip]=ui.tools[id];
    $('tip').querySelector('strong').textContent=label;
    $('tip').querySelector('span').textContent=tip;
}
function select(id){
    if(id==='move'&&sawFrom)return say(ui.sawPending,true);
    tool=id;selected=sawFrom=null;
    say('');
    for(const btn of document.querySelectorAll('[data-tool]'))btn.setAttribute('aria-pressed',btn.dataset.tool===id);
    showTip(id);
    if(id==='s'){
        const start=[...cells.values()].find(o=>o.t==='s');
        if(start){direction=start.d;selected=cell(start.x,start.y);}
    }
    canvas.classList.toggle('pan',id==='pan'||id==='move'||space);
    refresh();
}
function setDirection(d){
    const before=snapshot();
    direction=d;
    const tile=cells.get(selected);
    if(tile&&['s','r'].includes(tile.t))tile.d=d;
    else if(!['s','r'].includes(tool))select('r');
    remember(before);
}
function removeTrack(x,y){
    let removed=false;
    for(const o of cells.values())if(o.saw&&(o.x===x&&o.y===y||o.saw[0]===x&&o.saw[1]===y)){
        delete o.saw;removed=true;
    }
    return removed;
}
function putSaw(x,y){
    const tile=cells.get(cell(x,y));
    if(tile&&(tile.o||!['g','y'].includes(tile.t)))return say(ui.sawBlocked,true);
    if(!sawFrom){sawFrom={x,y};return;}
    const {x:a,y:b}=sawFrom;
    if(a===x&&b===y){sawFrom=null;return;}
    if(a!==x&&b!==y)return say(ui.sawStraight,true);
    for(const [u,v] of [[a,b],[x,y]])if(!cells.has(cell(u,v)))cells.set(cell(u,v),{x:u,y:v,t:'g'});
    cells.get(cell(a,b)).saw=[x,y];sawFrom=null;
}
function put(x,y,kind,first){
    if(!inside(x,y))return;
    const k=cell(x,y),old=cells.get(k);
    selected=null;
    if(kind==='erase'){
        if(sawFrom){sawFrom=null;return;}
        if(removeTrack(x,y))return;
        if(old?.o)delete old.o;
        else cells.delete(k);
        return;
    }
    if(kind==='sawb')return putSaw(x,y);
    if(kind==='turn'){
        if(old&&['r','s'].includes(old.t)){
            direction=old.d=next(old.d);selected=k;
        }
        return;
    }
    if((kind==='s'||kind==='r')&&first&&old?.t===kind){
        direction=old.d=next(old.d);selected=k;return;
    }
    if(kind==='s'||kind==='e'){
        for(const [id,t] of cells)if(t.t===kind)cells.delete(id);
    }
    if(kind!=='g'&&kind!=='y')removeTrack(x,y);
    const tile={x,y,t:kind,d:0};
    if(kind==='s'||kind==='r'){tile.d=direction;selected=k;}
    if(LevelFile.objects.includes(kind)){tile.t='g';tile.o=kind;}
    if((kind==='g'||kind==='y')&&old?.saw)tile.saw=old.saw;
    cells.set(k,tile);
}
function sprite(g,i,x,y,w){
    if(atlas.naturalWidth)g.drawImage(atlas,i%4*128,Math.floor(i/4)*128,128,128,x-w/2,y-w/2,w,w);
}
function dot(g,x,y,r,color){
    g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fillStyle=color;g.fill();
}
function arrow(g,x,y,size,d){
    g.save();g.translate(x,y);g.rotate([-.5,.5,0,1][d]*Math.PI);g.scale(size,size);
    g.beginPath();g.moveTo(-.47,-.13);g.lineTo(.01,-.13);g.lineTo(.01,-.37);
    g.lineTo(.51,0);g.lineTo(.01,.37);g.lineTo(.01,.13);g.lineTo(-.47,.13);
    g.closePath();g.lineWidth=.065;g.strokeStyle='#6d1d0f';g.stroke();g.fillStyle='#ffed45';g.fill();
    g.restore();
}
function flag(g,x,y,r){
    g.save();g.translate(x,y);g.scale(r,r);
    g.fillStyle='#ffe454';g.fillRect(-.51,-.61,.14,1.3);
    g.beginPath();g.moveTo(-.39,-.62);g.lineTo(.7,-.26);g.lineTo(-.39,.12);g.fill();g.restore();
}
function paletteIcons(){
    paletteDirection=direction;
    for(const c of document.querySelectorAll('.palette canvas')){
        const t=c.parentElement.dataset.tool,g=c.getContext('2d');
        g.clearRect(0,0,96,96);
        if(t==='turn'){
            g.fillStyle='#a5d6ee';g.font='62px Segoe UI Symbol, sans-serif';g.textAlign='center';g.fillText('↻',48,70);
        }else sprite(g,t==='s'?dogs[direction]:icons[t],48,48,92);
        if(t==='e'){dot(g,76,65,21,'#142550');flag(g,76,65,21);}
        if(t==='r')arrow(g,48,48,55,direction);
    }
}
function tileAt(o,x,y,w){
    if(o.t==='s'){
        sprite(ctx,1,x,y+w*.16,w*.73);
        sprite(ctx,dogs[o.d],x-w*.085,y-w*.15,w*.78);
        dot(ctx,x+w*.31,y+w*.21,w*.205,'#0c1a36');
        arrow(ctx,x+w*.31,y+w*.21,w*.32,o.d);
    }else if(o.o==='matc'||o.o==='dflt')sprite(ctx,icons[o.o],x,y,w*.94);
    else if(o.o||o.saw){
        sprite(ctx,icons[o.t],x,y+w*.12,w*.75);
        sprite(ctx,icons[o.saw?'sawb':o.o],x,y-w*.12,w*.77);
    }else{
        sprite(ctx,icons[o.t],x,y,w*.87);
        if(o.t==='r')arrow(ctx,x,y,w*.48,o.d);
        if(o.t==='e'){
            dot(ctx,x+w*.29,y+w*.19,w*.19,'#192856');
            flag(ctx,x+w*.29,y+w*.19,w*.18);
        }
    }
}
function sawTrack(a,b,c,d,color){
    const [x,y]=point(a,b),[u,v]=point(c,d);
    ctx.save();ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(u,v);
    ctx.setLineDash([zoom*.1,zoom*.08]);ctx.strokeStyle='#050e19bf';ctx.lineWidth=4;ctx.stroke();
    ctx.strokeStyle=color;ctx.lineWidth=2;ctx.stroke();
    ctx.setLineDash([]);ctx.beginPath();ctx.arc(u,v,zoom*.14,0,2*Math.PI);ctx.stroke();ctx.restore();
}
function highlight(x,y,color,fill){
    const [px,py]=point(x,y),w=zoom*.96;
    ctx.beginPath();ctx.roundRect(px-w/2,py-w/2,w,w,zoom*.13);
    ctx.fillStyle=fill;ctx.fill();ctx.strokeStyle=color;ctx.lineWidth=1.5;ctx.stroke();
}
function paint(){
    if(!raf)raf=requestAnimationFrame(draw);
}
function draw(){
    raf=0;
    $('scale').value=Math.round(zoom/64*100)+'%';
    const w=zoom,half=w*.5;
    ctx.clearRect(0,0,width,height);
    ctx.save();
    for(let i=0;i<width;i+=256)for(let j=0;j<height;j+=256)for(const [x,y,c] of GAMEDATA.sky){
        ctx.fillStyle=c;ctx.globalAlpha=.31;ctx.fillRect(i+2*x,j+2*y,1.3,1.3);
    }
    ctx.globalAlpha=1;
    const [left,top]=point(side-.5,-.5),[right,bottom]=point(-.5,side-.5);
    ctx.fillStyle='#020515a8';
    ctx.beginPath();ctx.rect(0,0,width,height);ctx.rect(left,top,right-left,bottom-top);ctx.fill('evenodd');
    ctx.strokeStyle='#22435d';ctx.lineWidth=1.5;ctx.strokeRect(left,top,right-left,bottom-top);
    ctx.beginPath();
    for(let i=0;i<=side;i++){
        const x=left+i*w,y=top+i*w;
        if(x>=0&&x<=width){ctx.moveTo(Math.round(x)+.5,top);ctx.lineTo(Math.round(x)+.5,bottom);}
        if(y>=0&&y<=height){ctx.moveTo(left,Math.round(y)+.5);ctx.lineTo(right,Math.round(y)+.5);}
    }
    ctx.strokeStyle=w<16?'#1e2d443d':'#243853aa';ctx.lineWidth=1;ctx.stroke();
    if(w>24){
        ctx.fillStyle='#071122de';
        ctx.fillRect(0,0,width,20);ctx.fillRect(0,20,23,height-20);
        ctx.fillStyle='#7189a7';ctx.font='11px Segoe UI,sans-serif';ctx.textAlign='center';
        for(let i=0;i<side;i++){
            const [x,y]=point(i,i);
            if(x>20&&x<width-10)ctx.fillText(String(i),x,15);
            if(y>25&&y<height-7)ctx.fillText(String(i),13,y+4);
        }
    }
    for(const o of cells.values()){
        const [x,y]=point(o.x,o.y);
        if(x+half<0||y+half<0||x-half>width||y-half>height)continue;
        tileAt(o,x,y,w);
    }
    for(const o of cells.values())if(o.saw)sawTrack(o.x,o.y,...o.saw,'#ffb44d');
    if(sawFrom){
        highlight(sawFrom.x,sawFrom.y,'#ffbe61','#ffbf3b22');
        if(hover)sawTrack(sawFrom.x,sawFrom.y,hover.x,hover.y,sawFrom.x===hover.x||sawFrom.y===hover.y?'#ffbf3b':'#fc7272');
    }
    const active=cells.get(selected);
    if(active)highlight(active.x,active.y,'#ffdc50','transparent');
    if(tool==='move'&&cells.size){
        const {minX,maxX,minY,maxY}=bounds();
        const [x,y]=point(maxX+.5,minY-.5);
        ctx.save();
        ctx.setLineDash([6,4]);ctx.strokeStyle='#5be6f5';ctx.lineWidth=1.6;
        ctx.strokeRect(x,y,(maxX-minX+1)*w,(maxY-minY+1)*w);
        ctx.restore();
    }
    if(hover&&inside(hover.x,hover.y)&&!space&&tool!=='pan'&&tool!=='move'&&gesture?.kind!=='pan'){
        const {x,y}=hover,erase=tool==='erase'||gesture?.kind==='erase';
        highlight(x,y,erase?'#f58780':'#52e4f2',erase?'#f969581a':'#48d7f411');
        if(!gesture&&!erase&&!cells.has(cell(x,y))&&tool!=='turn'){
            const [px,py]=point(x,y);
            ctx.globalAlpha=.48;
            if(tool==='sawb')sprite(ctx,13,px,py,w*.75);
            else tileAt(LevelFile.objects.includes(tool)?{t:'g',o:tool}:{t:tool,d:direction},px,py,w);
        }
    }
    ctx.restore();
    $('coords').textContent=hover&&inside(hover.x,hover.y)?'X '+hover.x+'　Y '+hover.y:'X —　Y —';
}
function pointer(e){
    const rect=canvas.getBoundingClientRect();
    return [e.clientX-rect.left,e.clientY-rect.top];
}
function stroke(p){
    const {x,y}=p,{kind,seen,last}=gesture;
    if(last&&['s','e','sawb','turn'].includes(kind))return;
    const count=last?Math.max(Math.abs(x-last.x),Math.abs(y-last.y)):1;
    for(let i=1;i<=count;i++){
        const a=last?Math.round(last.x+(x-last.x)*i/count):x;
        const b=last?Math.round(last.y+(y-last.y)*i/count):y;
        if(!inside(a,b)||seen.has(cell(a,b)))continue;
        put(a,b,kind,!last);seen.add(cell(a,b));
    }
    gesture.last=p;refresh();
}
canvas.oncontextmenu=e=>e.preventDefault();
canvas.onpointerdown=e=>{
    if(gesture||e.button>2)return;
    e.preventDefault();document.activeElement?.blur();
    canvas.setPointerCapture(e.pointerId);
    const [px,py]=pointer(e),kind=space||e.button===1?'pan':e.button===2?'erase':tool;
    hover=locate(px,py);
    gesture={id:e.pointerId,kind,px,py,cx,cy,dx:0,dy:0,seen:new Set(),before:snapshot()};
    if(kind==='pan'||kind==='move'){
        say('');canvas.classList.add('moving');
    }else{
        if(!inside(hover.x,hover.y)&&cells.size&&kind!=='erase')say(ui.edge);
        stroke(hover);
    }
};
canvas.onpointermove=e=>{
    if(gesture&&e.pointerId!==gesture.id)return;
    const [px,py]=pointer(e);
    if(gesture?.kind==='pan'){
        cx=clamp(gesture.cx+(px-gesture.px)/zoom,0,side-1);
        cy=clamp(gesture.cy-(py-gesture.py)/zoom,0,side-1);
    }
    hover=locate(px,py);
    if(gesture?.kind==='move'){
        if(cells.size){
            // Screen X increases to the right, while the level counts X from the right.
            const dx=Math.round((gesture.px-px)/zoom)-gesture.dx;
            const dy=Math.round((py-gesture.py)/zoom)-gesture.dy;
            if(dx||dy){
                const [mx,my]=translate(dx,dy,bounds());
                gesture.dx+=mx;gesture.dy+=my;
                gesture.blocked=mx!==dx||my!==dy;
            }else gesture.blocked=false;
        }
    }else if(gesture&&gesture.kind!=='pan')stroke(hover);
    paint();
};
canvas.onpointerleave=()=>{hover=null;paint();};
canvas.onlostpointercapture=e=>{
    if(gesture?.id!==e.pointerId)return;
    const {before,kind,blocked,dx,dy}=gesture;
    gesture=null;
    if(e.pointerType==='touch')hover=null;
    canvas.classList.remove('moving');
    remember(before,kind==='move'&&(dx||dy)?keepVisible:null);
    if(blocked)say(ui.edge);
};
canvas.onwheel=e=>{
    e.preventDefault();
    if(gesture)return;
    const p=pointer(e);
    magnify(e.deltaY<0?1.15:1/1.15,...p);
    hover=locate(...p);
};
for(const [id,index] of Object.entries(icons)){
    const b=document.createElement('button'),c=document.createElement('canvas');
    c.width=c.height=96;
    b.dataset.tool=id;b.append(c,document.createElement('span'));
    $(index<5?'balloons':'objects').append(b);
    b.onpointerenter=b.onfocus=()=>showTip(id);
    b.onpointerleave=b.onblur=()=>showTip(tool);
    if(index<0)continue;
    const card=document.createElement('button');
    card.dataset.guide=id;
    card.append(c.cloneNode(),document.createElement('strong'),document.createElement('span'));
    card.onclick=()=>{$('guide').close();select(id);};
    $(index<5?'balloonGuide':'objectGuide').append(card);
}
function guideIcons(){
    for(const card of document.querySelectorAll('[data-guide]')){
        const icon=document.querySelector('[data-tool="'+card.dataset.guide+'"] canvas');
        const g=card.querySelector('canvas').getContext('2d');
        g.clearRect(0,0,96,96);g.drawImage(icon,0,0);
    }
}
$('guideButton').onclick=()=>{
    guideIcons();
    $('guide').showModal();
    $('guide').scrollTop=0;
};
for(const btn of document.querySelectorAll('[data-tool]'))btn.onclick=()=>select(btn.dataset.tool);
for(const d of [3,0,1,2]){
    const b=document.createElement('button');
    b.dataset.dir=d;b.textContent=['↑','↓','→','←'][d];
    b.onclick=()=>setDirection(d);$('directions').append(b);
}
GAMEDATA.levels.forEach((l,i)=>$('originals').append(new Option('',i+1)));
let preference;
try{preference=localStorage.getItem(languageKey);}catch{}
setLanguage(['en','ru'].includes(preference)?preference:'auto');
$('language').onchange=e=>{
    const choice=e.target.value;
    try{
        if(choice==='auto')localStorage.removeItem(languageKey);
        else localStorage.setItem(languageKey,choice);
    }catch{}
    setLanguage(choice);
};
addEventListener('languagechange',()=>{if($('language').value==='auto')setLanguage('auto');});
$('title').oninput=()=>{suggestedTitle=null;};
const example=()=>({level:LevelFile.parse(demo),titleKey:'demo'});
$('template').onchange=e=>{
    const v=e.target.value;
    if(v==='demo')replace(example());
    else if(v)replace({level:LevelFile.original(+v),title:'Pop '+v});
    e.target.value='';e.target.blur();
};
$('blank').onclick=()=>{
    replace({level:{tiles:[],extras:[]},titleKey:'untitled'});
    select('s');
};
$('load').onclick=()=>$('file').click();
$('file').onchange=e=>{openFile(e.target.files[0]);e.target.value='';};
$('save').onclick=()=>useLevel(false);$('test').onclick=()=>useLevel(true);
$('undo').onclick=()=>restore(undo,redo);$('redo').onclick=()=>restore(redo,undo);
$('in').onclick=()=>magnify(1.25);$('out').onclick=()=>magnify(.8);$('frame').onclick=fit;
$('center').onclick=()=>moveLevel(0,0,true);
const offsets={ArrowLeft:[1,0],ArrowRight:[-1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
addEventListener('keydown',e=>{
    if($('guide').open)return;
    if((e.ctrlKey||e.metaKey)&&e.code==='KeyS'){e.preventDefault();useLevel(false);return;}
    if(e.target===listen&&e.code==='Space')return;
    if(e.target.matches('input,select')||e.altKey||gesture)return;
    if(e.ctrlKey||e.metaKey){
        if(e.code==='KeyA'&&cells.size){e.preventDefault();select('move');}
        if(e.code==='KeyZ'||e.code==='KeyY'){
            e.preventDefault();
            if(e.shiftKey||e.code==='KeyY')restore(redo,undo);else restore(undo,redo);
        }
        return;
    }
    if((e.shiftKey||tool==='move')&&offsets[e.code]){
        e.preventDefault();moveLevel(...offsets[e.code]);return;
    }
    if(e.code==='Space'){e.preventDefault();space=true;canvas.classList.add('pan');}
    if(e.code==='Escape'){
        if(tool==='move')select('g');
        else{sawFrom=selected=null;say('');refresh();}
    }
    if(e.code==='Home'){e.preventDefault();fit();}
    if(e.code==='KeyE')select('erase');
    if(e.code==='KeyR')setDirection(next(direction));
});
function releaseSpace(){space=false;canvas.classList.toggle('pan',tool==='pan'||tool==='move');}
addEventListener('keyup',e=>{if(e.code==='Space')releaseSpace();});
addEventListener('blur',releaseSpace);
addEventListener('dragover',e=>{
    if(e.dataTransfer.types.includes('Files')){e.preventDefault();$('drop').hidden=false;}
});
addEventListener('dragleave',e=>{if(!e.relatedTarget)$('drop').hidden=true;});
addEventListener('drop',e=>{e.preventDefault();$('drop').hidden=true;openFile(e.dataTransfer.files[0]);});
atlas.onload=()=>{paletteIcons();if($('guide').open)guideIcons();paint();};
if(atlas.complete)paletteIcons();
resize();
try{load(LevelFile.fromHash(location.hash)||example());}
catch{load(example());say(ui.badLink,true);}
fit();
new ResizeObserver(resize).observe(canvas);
})();
