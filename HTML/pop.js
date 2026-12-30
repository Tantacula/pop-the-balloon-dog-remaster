"use strict";
const $=id=>document.getElementById(id);
const scene=new Scene(),audio=new Sound(updateSoundControls);
let mixing=false,mixTime=0,barkedAt=-1,previousFocus;
function updateSoundControls(){
    const b=$('volume'),active=audio.enabled&&audio.running;
    document.body.classList.toggle('waiting',audio.enabled&&!active);
    b.textContent=active?'Sound':audio.enabled?'Enable sound':'Muted';
    b.title='Music and sound · M to mute or restore';
    b.setAttribute('aria-label',b.title);
    for(const [key,{volume,on}] of Object.entries(audio.channels)){
        const row=$(key),button=row.querySelector('button'),slider=$(key+'Level');
        row.classList.toggle('muted',!on);
        button.textContent=on?'On':'Off';
        button.setAttribute('aria-checked',String(on));
        row.querySelector('output').value=volume+'%';
        slider.value=volume;
        slider.setAttribute('aria-valuetext',volume+'%'+(on?'':', off'));
        const stop='calc('+volume+'% + '+(12-volume*.24)+'px)';
        slider.style.setProperty('--bar','linear-gradient(to right,#31eeff '+stop+',#344d75 '+stop+')');
    }
}
function toggleMixer(){
    mixing=!mixing;
    if(mixing){
        releaseJump();
        // Keep Space bound to bark after closing the panel from the toolbar.
        previousFocus=mode==='play'?null:document.activeElement;
        mixTime=0;barkedAt=-1;
    }
    document.body.classList.toggle('mixing',mixing);
    $('mixer').hidden=!mixing;
    if(mixing)$('music').querySelector('button').focus({preventScroll:true});
    else previousFocus?.focus({preventScroll:true});
    previous=gameTime=0;
}
function previewBark(){
    if(!audio.channels.effects.on||mixTime-barkedAt<.33)return;
    barkedAt=mixTime;
    audio.play('bark');
}
function drawMixer(){
    scene.begin();
    const {portrait,scale}=menuView;
    if(portrait)drawMenuFrame(scene,menuView);
    else scene.draw(451,0,0,0,{center:true});
    const d=1.35*(portrait?scale:1);
    const bubble=(y,tint)=>scene.draw(379,portrait?-140*scale:-193,(y-240)*(portrait?scale:1),30,{center:true,scale:[d,d,d],tint});
    const off=[.48,.46,.59];
    bubble(portrait?166:181,audio.channels.music.on?[.38,1,.36]:off);
    bubble(portrait?287:277,audio.channels.effects.on?[.38,1,.36]:off);
    bubble(portrait?410:370,[1,.46,.12]);
    const age=mixTime-barkedAt;
    const pose=age<8/15?frames(97,8,age*15):frames(315,3,mixTime*12,true);
    if(portrait)scene.dog(...pose,-49*scale,-313*scale,42,.84*scale);
    else scene.dog(...pose,28,-236,42,.86);
}
// Keep the large Play balloon clear of the other rows inside the frame.
const entries=document.querySelectorAll('#start button');
let buttons=menuLayout(entries),menuView;
// Keep the buttons and the 3D balloons in the same 640 x 480 coordinates.
// In portrait the original balloon frame turns on its side around the list.
function fitMenu(){
    const touch=document.body.classList.contains('touch');
    const portrait=touch&&scene.h>scene.w;
    const columns=touch&&scene.w>=740;
    const scale=portrait?Math.min(scene.w/480,scene.h/720):1;
    menuView={portrait,columns,scale,touch};
    $('start').classList.toggle('compact',portrait||columns);
    $('start').style.transform='scale('+scale+')';
    $('mixer').classList.toggle('tall',portrait);
    $('mixer').style.transform='scale('+scale+')';
    buttons=menuLayout(entries);
    buttons.forEach((b,i)=>{
        const {element,action}=b;
        if(columns){
            b.x=i===0?214:i%2?66:336;
            b.y=i===0?98:174+Math.floor((i-1)/2)*66;
            b.height=66;
        }else if(portrait){
            b.x=170;b.y=i===0?-9:61+(i-1)*62;b.height=62;
        }
        if(action==='resume')element.textContent=columns||portrait?'Continue · '+highest:'Jump to your highest level';
        if(action==='credits')element.textContent=columns||portrait?'Credits':'Who made this thing?';
        element.style.left=(b.x-28)+'px';
        element.style.top=b.y+'px';
        element.style.height=(action==='play'&&!portrait&&!columns?51:b.height)+'px';
    });
}
let choosing=null,transition=null;
function fullscreen(){
    if(document.fullscreenElement)document.exitFullscreen().catch(()=>{});
    else document.documentElement.requestFullscreen?.().catch(()=>{});
}
function select(action){
    if(mode!=='menu'||mixing||choosing)return;
    audio.unlock();
    // Both actions require user activation before the balloon animation finishes.
    if(action==='screen')fullscreen();
    if(action==='editor')window.open('editor.html','_blank','noopener');
    choosing={action,time:0,drawn:false};
    $('start').classList.add('popping');
    for(const b of buttons)b.element.classList.toggle('selected',b.action===action);
    audio.play('ballpop');
}
function selected(){
    const {action}=choosing;
    choosing=null;
    $('start').classList.remove('popping');
    for(const b of buttons)b.element.classList.remove('selected');
    switch(action){
        case 'play':return changeLevel(1);
        case 'resume':return changeLevel(highest);
        case 'levels':return levels();
        case 'sound':return toggleMixer();
        case 'help':return page(401);
        case 'jokes':return page(402);
        case 'credits':return page(68);
    }
}
function drawMenu(dt){
    if(menuView.touch!==document.body.classList.contains('touch'))fitMenu();
    drawMenuModels(scene,elapsed,buttons,choosing,menuView);
    if(choosing){
        if(choosing.drawn)choosing.time+=dt;
        choosing.drawn=true;
        if(choosing.time>=5*FRAME)selected();
    }
}
// The native wipe fills an 18 x 13 grid in bands. Each object inflates
// through three poses. Only the two digit masks survive the first wave.
function changeLevel(number,keep=false){
    if(!unlocked(number))return;
    if(!keep)faceFront();
    releaseJump();
    game=null;
    display('transition');
    transition=makeTransition(scene,number,document.body.classList.contains('touch'));
    audio.music('transtag');
    audio.play('titlein');
}
function wipe(){
    const f=elapsed/FRAME;
    if(f>=transition.clear&&!transition.clearing){transition.clearing=true;audio.play('titleout');}
    drawTransition(scene,transition,f);
    if(f>=transition.finish)play(transition.number,true,true);
}
const levelCount=GAMEDATA.levels.length;
function savedHighest(){
    try{
        const n=Number(localStorage.getItem('pop3d.progress'));
        if(Number.isInteger(n)&&n>=1&&n<=levelCount)return n;
    }catch{}
    return 1;
}
let mode='loading',game=null,elapsed=0,previous=0,highest=savedHighest(),slide=0,activity=0;
function unlocked(number){
    return Number.isInteger(number)&&number>=1&&number<=highest;
}
let gameTime=0;
const orbit={yaw:0,pitch:0,zoom:1};
let controls;
function announce(){
    document.body.classList.add("active");
    clearTimeout(activity);activity=setTimeout(()=>document.body.classList.remove("active"),1650);
}
function faceFront(){
    orbit.yaw=orbit.pitch=0;orbit.zoom=1;
    controls?.cancel();
}
function display(next){
    controls?.cancel();
    elapsed=0;mode=next;
    const play=mode==='play';
    document.body.classList.toggle("play",play);
    $('start').hidden=mode!=='menu';
    $('panel').hidden=mode!=='page'||slide===401;
    $('guide').hidden=mode!=='page'||slide!==401;
    document.body.classList.toggle('intro',mode==='title');
    $('toolbar').hidden=!play;
    $('credit').hidden=true;
    $('picker').hidden=mode==='page';
    $('picker').textContent=play?(game.custom?'Custom level':game.number+' / '+levelCount):'Levels';
    $('picker').title=game?.custom?.title||'Choose a level · L';
    $('back').hidden=mode==='menu';
    for(const id of ['touch','reset','again'])$(id).hidden=!play;
    if(!play&&mode!=='transition')faceFront();
}
function menu(){
    game=null;transition=null;display('menu');
    fitMenu();
    if(audio.track!=='introtag')audio.music('introtag');
}
function play(number,keep=false,arrival=false,custom=null){
    if(!custom&&!unlocked(number))return;
    transition=null;
    if(!keep)faceFront();
    game=new Puzzle(number,audio,won=>{
        if(!won){play(number,true,true,custom);return;}
        if(custom){levels(true);return;}
        if(number===highest&&number<levelCount){
            // A second tab may already have progressed further.
            highest=Math.max(number+1,savedHighest());
            try{localStorage.setItem('pop3d.progress',String(highest));}catch{}
        }
        if(number===levelCount){audio.music('transtag');page(503);}
        else changeLevel(number+1,true);
    },arrival,custom);
    const music=LevelFile.musicKey(custom?.level.music??LevelFile.campaignMusic(number));
    if(audio.track!==music)audio.music(music);
    display('play');
    gameTime=performance.now();
}
let lastFinalTick=-1;
function page(n){
    slide=n;
    if(n===401){
        display('page');
        showGuide(document.body.classList.contains('touch')?'touch':'mouse');
        return;
    }
    const img=$('page');
    lastFinalTick=-1;
    img.style.opacity='1';
    img.onload=()=>{img.style.width=img.naturalWidth/3+'px';};
    img.src='ui/'+n+'.png';
    display('page');
}
function showGuide(name){
    for(const button of $('guide').querySelectorAll('[data-guide]')){
        const selected=button.dataset.guide===name;
        button.setAttribute('aria-pressed',String(selected));
        $(button.dataset.guide+'Guide').hidden=!selected;
    }
    $('guide').scrollTop=0;
}
function nextPage(){
    if(slide>=402&&slide<410)page(slide+1);
    else menu();
}
function drawFinale(){
    const f=elapsed/FRAME;
    if(f>=rules.winHold+rules.winPause){page(503+Math.floor(Math.random()*3));return;}
    const id=clips.dog.id33;
    for(const [at] of id.sounds)if(lastFinalTick<at&&at<=f)audio.play('bark');
    lastFinalTick=f;
    const steady=matchMedia('(prefers-reduced-motion: reduce)').matches;
    $('page').style.opacity=steady||f<rules.winHold&&f%10<6?'1':'0';
    drawFinalModels(scene,f);
}
function currentLevel(){
    return game.custom||{level:LevelFile.original(game.number),title:'Pop '+game.number};
}
function levels(cleared=false){
    releaseJump();
    gameTime=0;
    const data=mode==='play'?currentLevel():null;
    $('levelTitle').textContent=cleared?'Level complete!':'Choose a level';
    $('fileStatus').className='';
    $('fileStatus').textContent=document.body.classList.contains('touch')?(data?.title||''):
        data?data.title+' · Drop a .poplvl file here to play.':'Or drop a .poplvl file here to play.';
    $('saveLevel').hidden=!data;
    $('saveLevel').onclick=data?()=>LevelFile.download(data.level,data.title):null;
    $('replayLevel').hidden=!game?.custom;
    $('replayLevel').onclick=()=>{
        $('levels').close();
        play(1,true,true,data);
    };
    $('levelHint').hidden=highest===levelCount;
    $('levelHint').textContent=highest<levelCount?'Complete level '+highest+' to unlock level '+(highest+1)+'.':'';
    $('choices').replaceChildren();
    const current=game&&!game.custom?game.number:highest;
    for(let i=1;i<=levelCount;i++){
        const b=document.createElement('button');
        b.textContent=i;
        b.disabled=!unlocked(i);
        if(b.disabled)b.title='Complete level '+(i-1)+' first';
        else{
            b.className=i===current?'current':i<highest?'done':'';
            b.onclick=()=>{$('levels').close();changeLevel(i);};
        }
        $('choices').append(b);
    }
    $('levels').showModal();
    (cleared?$('replayLevel'):$('choices').querySelector('.current'))?.focus();
}
function levelError(err){
    if(!$('levels').open)levels();
    $('fileStatus').className='error';
    $('fileStatus').textContent=err.message;
}
async function loadLevel(file){
    if(!file||mixing||choosing||mode==='error')return;
    try{
        const data=await LevelFile.read(file);
        if(mixing||choosing||mode==='error')return;
        $('levels').close();
        play(1,false,true,data);
    }catch(err){levelError(err);}
}
function input(code){
    if(mode==='loading'||mode==='error'||$('levels').open)return;
    if(code==='KeyM'){audio.toggle();return;}
    audio.unlock();
    if(code==='Sound'||(mixing&&code==='Escape')){toggleMixer();return;}
    if(mixing||choosing)return;
    if(code==='KeyF'){fullscreen();return;}
    if(code==='Edit'&&mode==='play'){
        const {level,title}=currentLevel();
        window.open(LevelFile.link('editor.html',level,title),'_blank','noopener');
        return;
    }
    if(code==='KeyL'){if(mode==='menu')select('levels');else levels();return;}
    if(code==='Escape'){menu();audio.play('exit');return;}
    if(mode==='transition'){elapsed=transition.finish*FRAME;return;}
    if(mode==='page'){nextPage();return;}
    if(mode==='title'){menu();return;}
    if(mode==='menu'){
        if(code==='Enter'||code==='Space')select('play');
        return;
    }
    if(code==='KeyR'||code==='Home')faceFront();
    if(code==='KeyN')play(game.number,true,true,game.custom);
    const action={ArrowUp:'jump',ArrowLeft:'left',ArrowRight:'right',Space:'bark'}[code];
    if(action){
        advanceGame();
        if(mode==='play')game.move(action);
    }
}
// Bring the board up to the input timestamp first. On slow displays the
// previous frame can predate the key press by a significant part of a hop.
function advanceGame(){
    if(mode!=='play'||mixing||document.hidden||$('levels').open)return;
    const now=performance.now();
    const dt=gameTime?clamp((now-gameTime)/1000,0,1):0;
    gameTime=now;
    if(dt)game.tick(dt);
}
function releaseJump(){
    if(game)game.holdJump=false;
    controls?.cancel();
}
function bind(){
    updateSoundControls();
    controls=createControls($('world'));
    for(const button of $('guide').querySelectorAll('[data-guide]'))
        button.onclick=()=>showGuide(button.dataset.guide);
    $('guideBack').onclick=menu;
    $('mixBack').onclick=toggleMixer;
    for(const key of Object.keys(audio.channels)){
        const slider=$(key+'Level');
        $(key).querySelector('button').onclick=()=>{
            audio.set(key,!audio.channels[key].on);
            if(key==='effects')previewBark();
        };
        slider.oninput=()=>audio.set(key,true,slider.valueAsNumber);
        if(key==='effects')slider.onchange=previewBark;
    }
    // The title and menu cover the canvas. A click between menu entries
    // must also unlock audio, without toggling the sound button twice.
    addEventListener('click',e=>{
        if(!e.target.closest('button[data-key]'))audio.unlock();
    },true);
    fitMenu();
    for(const {element,action} of buttons){
        element.onclick=()=>{element.blur();select(action);};
    }
    const screenButton=document.querySelector('[data-menu=screen]');
    document.addEventListener('fullscreenchange',()=>{
        screenButton.textContent=document.fullscreenElement?'Exit full screen':'Full screen';
        $('fullLabel').textContent=screenButton.textContent;
    });
    for(const b of document.querySelectorAll('button[data-key]')){
        const code=b.dataset.key;
        b.onclick=()=>{
            b.blur();
            input(code);
        };
    }
    $('close').onclick=()=>$('levels').close();
    $('levels').onclose=()=>{
        previous=gameTime=0;
        if(game?.custom&&game.finished&&mode==='play')menu();
    };
    $('openLevel').onclick=()=>$('levelInput').click();
    $('levelInput').onchange=e=>{
        loadLevel(e.target.files[0]);
        e.target.value='';
    };
    addEventListener('dragover',e=>{if(e.dataTransfer.types.includes('Files'))e.preventDefault();});
    addEventListener('drop',e=>{
        e.preventDefault();
        loadLevel(e.dataTransfer.files[0]);
    });
    $('panel').onclick=nextPage;
    addEventListener('keydown',e=>{
        if(e.altKey||e.ctrlKey||e.metaKey||$('levels').open)return;
        if(/^F\d+$/.test(e.code)||/^F\d+$/.test(e.key))return;
        if(e.code!=='KeyM'&&e.target!==$('volume'))audio.unlock();
        if(mixing&&!['Escape','KeyM'].includes(e.code))return;
        if(!['KeyR','Home','KeyF','KeyM','KeyN','KeyL','Enter','Escape','ArrowLeft','ArrowUp','ArrowRight','Space'].includes(e.code))return;
        if(e.target instanceof HTMLButtonElement&&['Enter','Space'].includes(e.code))return;
        if(mode==='page'&&slide===401&&e.code.startsWith('Arrow'))return;
        e.preventDefault();
        if(!e.repeat){
            input(e.code);
            if(e.code==='ArrowUp'&&mode==='play')game.holdJump=true;
        }
    });
    addEventListener('keyup',e=>{
        if(e.code==='ArrowUp'){
            advanceGame();
            if(game)game.holdJump=false;
        }
    });
    addEventListener('blur',releaseJump);
    const canvas=$('world');
    canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();fault(new Error("Браузер потерял доступ к WebGL. Обновите страницу."));});
    addEventListener('pointermove',e=>{if(e.clientY<76||e.pointerType==='touch')announce();});
    addEventListener('resize',()=>{controls.cancel();scene.resize();fitMenu();});
    document.addEventListener('visibilitychange',()=>{
        previous=gameTime=0;releaseJump();
        if(audio.ctx)(document.hidden?audio.ctx.suspend():audio.ctx.resume());
    });
}
function frame(now){
    if(mode==='error')return;
    try{
        const dt=previous?clamp((now-previous)/1000,0,1):0;previous=now;
        if(mixing){
            mixTime+=dt;
            drawMixer();
            requestAnimationFrame(frame);
            return;
        }
        if(!$('levels').open&&!document.hidden){
            elapsed+=dt;
            if(mode==='play'){
                controls.update(dt);
                advanceGame();
                scene.monitor(dt);
            }
        }
        scene.begin(orbit.yaw,orbit.pitch,mode==='play',game,orbit.zoom);
        if(mode==='transition'){wipe();requestAnimationFrame(frame);return;}
        if(mode==='play'){drawPuzzle(scene,game);controls.draw(now);}
        if(mode==='page'&&slide>=503)drawFinale();
        if(mode==='menu')drawMenu(dt);
        else if(mode==='title'){
            const phase=elapsed/FRAME;
            const k=Math.floor(phase);
            const {copy,pop_}=clips.menu,popAt=titlePopAt;
            drawTitleModel(scene,phase);
            if(k>=popAt&&phase-dt/FRAME<popAt)audio.play('ballpop');
            const id=loopFrame(copy,k);
            if(id){
                const mark=$('credit');
                if(mark.dataset.id!==String(id)){mark.dataset.id=id;mark.src='ui/'+id+'.png';}
                mark.hidden=false;
            }
            if(k>=popAt+pop_.frames.length)menu();
        }
        requestAnimationFrame(frame);
    }catch(error){fault(error);}
}
function fault(error){
    mode='error';console.error(error);$('notice').hidden=false;
    $('notice').className="error";$('notice').textContent=error.message;
}
async function boot(){
    await scene.init($('world'));
    bind();$('notice').hidden=true;
    const n=Number(location.hash.slice(1));
    if(location.hash.startsWith('#custom=')){
        try{play(1,false,true,LevelFile.fromHash(location.hash));}
        catch(err){menu();levelError(err);}
    }else if(unlocked(n))play(n);
    else if(Number.isInteger(n)&&n>highest&&n<=levelCount){
        menu();levels();
        $('levelTitle').textContent='Level '+n+' is locked';
    }
    else if(location.hash==='#menu')menu();
    else display('title');
    requestAnimationFrame(frame);
}
boot().catch(fault);
