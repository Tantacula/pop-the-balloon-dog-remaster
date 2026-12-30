"use strict";
// Use classic scripts so a double-click on Gallery.html also works offline.
// The game's boot code, storage and audio are intentionally never started.
globalThis.liveGallery=(()=>{
    const canvas=$('liveModel'),list=$('animation'),heading=$('heading'),asset=$('asset');
    const source=$('sourceLabel'),archiveLabel=source.textContent;
    const choices=new Map(),touches=new Map();
    let active=false,playing=!matchMedia('(prefers-reduced-motion: reduce)').matches;
    let loading,stage,preview,elapsed=0,previous=0,raf=0,version=0,saveLink;
    let yaw=0,pitch=0,zoom=1,panX=0,panY=0;
    function load(name){
        return new Promise((resolve,reject)=>{
            const script=document.createElement('script');
            script.src='../HTML/'+name+'.js';
            script.onload=resolve;
            script.onerror=()=>reject(Error('Could not load '+script.src+'. Keep Gallery next to HTML.'));
            document.head.append(script);
        });
    }
    async function init(){
        await Promise.all(['gameData','meshes','poses'].map(load));
        await load('scene');
        await load('puzzle');
        // Only the viewport and framing differ from the game's Scene.
        class View extends Scene {
            resize(){
                const w=canvas.clientWidth,h=canvas.clientHeight;
                if(!w||!h)return;
                const dpr=Math.min(devicePixelRatio,2,Math.sqrt(8400000/(w*h)));
                canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
                this.gl.viewport(0,0,canvas.width,canvas.height);
                this.aspect=w/h;
            }
            frame({width,height,focus=0,flat=false,reach=0}){
                this.begin(yaw,pitch,!flat);
                if(reach){
                    // Bound the footprint in the current camera plane. At
                    // overhead angles the grid needs much more vertical room.
                    const m=this.rotation;
                    const [a,,b]=boardPoint(1,0),[c,,d]=boardPoint(0,1);
                    const span=j=>2*(reach+.45)*(Math.abs(m[j]*a+m[j+6]*b)+
                        Math.abs(m[j]*c+m[j+6]*d))+193*Math.abs(m[j+3]);
                    width=span(0);height=span(1);
                }
                this.h=Math.max(height,width/this.aspect)/zoom;
                this.w=this.h*this.aspect;
                this.focus=focus;
                this.gl.uniform2f(this.U.screen,2/this.w,-2/this.h);
                if(flat){
                    this.rotation=composeRotation(axisAngle(1,0,0,-pitch),axisAngle(0,1,0,yaw));
                    this.gl.uniformMatrix3fv(this.U.camera,false,this.rotation);
                }
            }
            project(x,y,z){
                const [u,v,w]=super.project(x,y+this.focus,z);
                return [u-15*this.lift+panX*this.w,v-71*this.lift+panY*this.h,w];
            }
            dog(...args){
                if(!preview.hideDog)super.dog(...args);
            }
        }
        const view=new View();
        await view.init(canvas);
        catalog();
        stage=view;
    }
    // Set up a small custom level. Puzzle owns time, poses, collisions and
    // effects. Rewinding replays the same inputs from the initial state.
    function board(dir,options,setup){
        const {dog=false,ball='g',item,distance=0,landing='g',destination,frames:count,reach=0,
            width=254,height=234,focus=40}=options;
        const [dx,dy]=steps[dir],x=4+dx*distance,y=4+dy*distance;
        const tiles=[[4,4,ball,dir]],extras=[];
        for(let i=-reach;i<=reach;i++)for(let j=-reach;j<=reach;j++)
            if(i||j)tiles.push([4+i,4+j,'g',0]);
        if(item)extras.push([4,4,item,'a']);
        if(distance)tiles.push([x,y,landing,dir]);
        if(destination)extras.push([x,y,destination,'b']);
        const level={tiles,extras,start:dog?[4,4,dir]:[40,40,dir]};
        let game,last;
        function reset(){
            game=new Puzzle(1,{play(){}},()=>{},false,{level});
            const prop=game.items.get(key(4,4));
            if(prop)prop.phase=0;
            setup?.(game,prop);
            last=0;
        }
        reset();
        return {width,height,focus,count,reach,hideDog:!dog,draw(scene,f){
            if(f<last)reset();
            game.tick((f-last)*FRAME);last=f;
            game.camera=[(4+x)/2,(4+y)/2];
            drawPuzzle(scene,game);
        }};
    }
    function catalog(){
        let section;
        function group(name){
            section=document.createElement('optgroup');section.label=name;list.append(section);
        }
        function add(id,title,create,directional=false){
            choices.set(id,{create,directional});section.append(new Option(title,id));
        }
        const dog=(id,title,frames,options,setup)=>add(id,title,
            dir=>board(dir,{dog:true,frames,...options},setup),true);
        const prop=(id,title,item,frames,setup,options={})=>add(id,title,
            dir=>board(dir,{item,frames,...options},setup));
        group('Balloon dog');
        dog('jump','Jump',LAND+7,{ball:'s',distance:1,width:370,height:322,focus:64},g=>g.move('jump'));
        dog('bark','Bark',clips.dog.brk0.frames.length+5,{},g=>g.move('bark'));
        dog('left','Turn left',TURN+4,{},g=>g.move('left'));
        dog('right','Turn right',TURN+4,{},g=>g.move('right'));
        dog('idle','Wag tail',24,{});
        for(const [id,title,kind] of [['chase','Chase tail','id1'],['scratch','Sit and scratch','id2']]){
            dog(id,title,clips.dog[kind+'0'].frames.length,{},g=>{
                g.rest={at:0,clip:clips.dog[kind+g.dir]};
            });
        }
        dog('launch','Spring from a red balloon',clips.dog.flg0.frames.length+7,
            {ball:'r',distance:2,width:502,height:480,focus:64},g=>g.jump(2));
        dog('transport','Travel through inflators',clips.dog.dft0.frames.length,
            {item:'dflt',destination:'dflt',distance:1,width:398,height:356},g=>g.transport());
        dog('sink','Sink on a yellow balloon',rules.settle+rules.sink+14,{ball:'y',height:292});
        dog('fall','Miss a landing',LAND+24,{width:424,height:330},g=>g.move('jump'));
        dog('burst','Dog pops',clips.dog.pop_.frames.length,{},g=>g.fail());
        dog('arrival','Level entrance',ENTRY+3,{ball:'s',distance:1,width:376,height:338},g=>g.set('enter'));
        dog('finish','Level exit',LAND+rules.sag.length+14,
            {distance:1,landing:'e',width:390,height:360,focus:74},g=>g.move('jump'));
        group('Animals and devices');
        prop('cat','Cat · idle','kity',48);
        prop('flee','Cat · scared away','kity',clips.cat.flee.frames.length+4,
            (g,o)=>g.activate(o,'flee',clips.cat.flee,3),{height:310,focus:78});
        dog('attack','Cat · attack',clips.cat.atck.frames.length+2,
            {distance:1,destination:'kity',width:396,height:344},g=>g.triggerCatAttack());
        prop('porcupine','Porcupine','porc',34);
        prop('panic','Porcupine · panic','porc',14,(g,o)=>g.activate(o,'panic',clips.porcupine.scrd,4));
        prop('hive','Beehive · entrance','bhiv',0,null,{width:186,height:188,focus:38});
        prop('swarm','Beehive · swarm (3 × 3)','bhiv',clips.beehive.atck.frames.length,
            (g,o)=>g.activate(o,'swarm',clips.beehive.atck),{reach:1});
        prop('bees','Beehive · angry swarm (5 × 5)','bhiv',clips.beehive.bark.frames.length,
            (g,o)=>g.activate(o,'angry',clips.beehive.bark),{reach:2});
        prop('fuse','Firecracker · burning fuse','fire',rules.fuse+clips.firecracker.expl.frames.length,
            (g,o)=>g.activate(o,'burn',clips.firecracker.lit_),{width:268,height:254,focus:47});
        prop('explosion','Firecracker · explosion','fire',clips.firecracker.expl.frames.length,
            (g,o)=>g.explode(o),{width:328,height:306,focus:74});
        prop('matches','Matches','matc',rules.matches,(g,o)=>g.activate(o,'burn',clips.match_model.lit_));
        prop('pin','Thumbtack','tack',49);
        prop('charge','Battery · charging','batt',clips.battery.spk0.frames.length,
            (g,o)=>{o.age=0;},{width:235,height:250,focus:60});
        add('battery','Battery · discharge',dir=>board(dir,{item:'batt',distance:2,frames:36,width:526,height:500,focus:100},
            (g,o)=>g.battery(o,o.clip.frames.length)),true);
        add('saw','Saw blade',()=>{
            const level={tiles:[],extras:[[3,4,'sawb',5,4]],start:[40,40,0]};
            const g=new Puzzle(1,{play(){}},()=>{},false,{level});
            g.camera=[4,4];
            return {count:g.saws[0].track.angles.length-1,width:456,height:442,focus:55,hideDog:true,
                draw(scene,f){
                    const b=g.saws[0];
                    [b.x,b.y,b.spin]=sawPosition(b,f*FRAME);
                    drawPuzzle(scene,g);
                }};
        });
        group('Balloons');
        add('arrow','Arrow balloon',dir=>board(dir,{ball:'r',frames:24,focus:0,height:155}),true);
        prop('star','Star balloon',null,clips.endbal.idle.frames.length,null,{ball:'e',focus:0,height:155});
        for(const [type,color] of [['g','Green'],['r','Red'],['y','Yellow']]){
            add('pop-'+type,color+' balloon · pop',dir=>board(dir,{ball:type,frames:6,focus:0,height:206},
                g=>{g.tiles.get(key(4,4)).popTime=4*FRAME;}),type==='r');
            add('shake-'+type,color+' balloon · vibration',dir=>board(dir,{ball:type,frames:6,focus:0,height:175},
                g=>{g.tiles.get(key(4,4)).flash=clips.gbal.lit_.frames.length*FRAME;}),type==='r');
        }
        group('Game screens');
        add('title','Title',()=>({flat:true,width:712,height:532,count:titlePopAt+clips.menu.pop_.frames.length-8,
            draw:(scene,f)=>drawTitleModel(scene,f+8)}));
        add('menu','Menu balloons',()=>{
            const rows=menuLayout(Array.from({length:9},(_,i)=>({dataset:{menu:i===0?'play':'row'}})));
            return {flat:true,width:812,height:622,count:25,draw:(scene,f)=>
                drawMenuModels(scene,f*FRAME,rows,f<20?null:{action:'play',drawn:true,time:(f-20)*FRAME})};
        });
        add('transition','Level transition',()=>{
            const wipe=makeTransition({w:640,h:480},12);
            return {flat:true,width:842,height:660,count:wipe.finish-rules.transitionEnd,
                draw:(scene,f)=>drawTransition(scene,wipe,f)};
        });
        add('finale','Moon finale',()=>({flat:true,width:466,height:466,count:rules.winHold+rules.winPause,draw:drawFinalModels}));
        group('Individual game assets');
        for(const [kind,title,ids] of [['mesh','Model',Object.keys(MESHES.index)],['pose','Dog pose',POSES.ids]]){
            const opt=document.createElement('optgroup');opt.label=title;
            for(const id of ids)opt.append(new Option(id+' · '+(galleryFrames[id]?.[0]||title),kind+'-'+id));
            asset.append(opt);
        }
        add('model','Model or pose',()=>{
            const [type,str]=asset.value.split('-'),id=Number(str);
            if(type==='pose')return {count:0,width:215,height:215,focus:48,
                draw:scene=>scene.dog(id,id,0,0,0,0,1,true)};
            if(id>=23&&id<=25)return {count:0,width:190,height:187,focus:56,
                draw:scene=>scene.draw(id,0,0,0,{anchor:true})};
            if(id>=26&&id<=33){
                const [dx,dy]=rules.rays[(id-26)>>1],[x,,z]=boardPoint(dx/2,dy/2);
                return {count:0,width:530,height:510,focus:92,
                    draw:scene=>scene.draw(id,-x,0,-z,{anchor:true})};
            }
            const mesh=MESHES.index[id],size=1.38*Math.max(mesh[6],mesh[7]);
            const reach=MESHES.flights[id]?(id<50?1:2):0;
            return {count:0,width:size,height:size,flat:!reach,reach,draw:scene=>scene.draw(id,0,0,0,{center:true})};
        });
    }
    function updatePlay(){
        $('playLive').textContent=playing&&preview.count?'Pause':'Play';
        for(const id of ['playLive','earlier','later','timeline','rate'])$(id).disabled=!preview.count;
    }
    function select(keepView=false){
        if(!stage)return;
        const choice=choices.get(list.value),solo=list.value==='model';
        heading.hidden=!choice.directional;asset.hidden=!solo;
        preview=choice.create(+heading.value);
        elapsed=previous=0;
        const sub=solo?'/'+asset.value:choice.directional?'/'+heading.value:'';
        // Scrolling through hundreds of poses should only update the URL
        // once the selection settles. Chromium limits history writes.
        clearTimeout(saveLink);
        const hash='#live/'+list.value+sub;
        if(hash!==location.hash)saveLink=setTimeout(()=>history.replaceState(null,'',hash),160);
        updatePlay();
        if(!keepView)reset();
        render();
    }
    function render(){
        if(!active||!preview||!stage||!stage.aspect)return;
        stage.frame(preview);
        preview.draw(stage,elapsed);
        $('timeline').value=preview.count?elapsed/preview.count:0;
        $('clock').textContent=preview.count?(elapsed*FRAME).toFixed(2)+' / '+(preview.count*FRAME).toFixed(2)+' s':'';
        $('magnification').textContent=Math.round(zoom*100)+'%';
        $('liveHome').setAttribute('aria-pressed',!yaw&&!pitch&&!panX&&!panY&&zoom===1);
        $('liveTop').setAttribute('aria-pressed',!yaw&&pitch===(preview.flat?Math.PI/2:TOP));
        $('liveSide').setAttribute('aria-pressed',yaw===Math.PI/2&&!pitch);
        if(playing&&preview.count)requestDraw();
    }
    function requestDraw(){
        if(active&&!raf)raf=requestAnimationFrame(now=>{
            raf=0;
            if(!stage||!preview||!active)return;
            if(playing&&preview.count&&previous){
                elapsed=(elapsed+Math.min(.2,(now-previous)/1000)*Number($('rate').value)/FRAME)%preview.count;
            }
            previous=now;
            render();
        });
    }
    function seek(f){
        if(!preview?.count)return;
        playing=false;elapsed=(f+preview.count)%preview.count;
        updatePlay();requestDraw();
    }
    function reset(){
        yaw=pitch=panX=panY=0;zoom=1;requestDraw();
    }
    async function open(hash=''){
        const token=++version;
        clearTimeout(saveLink);
        viewer?.suspend();
        active=true;
        $('live').hidden=false;$('archive').hidden=true;
        if(!stage)$('live').inert=true;
        source.textContent='Live · HTML';
        for(const id of ['modeLive','mode2','mode3'])$(id).setAttribute('aria-pressed',id==='modeLive');
        try{
            await (loading??=init());
            if(!active||version!==token)return;
            const [,key,value]=hash.split('/');
            if(key)list.value=choices.has(key)?key:'jump';
            if(list.value==='model'&&value&&Array.from(asset.options).some(o=>o.value===value))asset.value=value;
            else if(/^[0-3]$/.test(value))heading.value=value;
            stage.resize();select();$('liveState').hidden=true;$('live').inert=false;
        }catch(error){
            $('liveState').hidden=false;$('liveState').textContent=error.message;
            console.error(error);
        }
    }
    function hide(){
        clearTimeout(saveLink);
        active=false;version++;cancelAnimationFrame(raf);raf=0;
        $('live').hidden=true;$('archive').hidden=false;
        source.textContent=archiveLabel;$('modeLive').setAttribute('aria-pressed','false');
    }
    list.onchange=()=>select();
    heading.onchange=asset.onchange=()=>select(true);
    $('modeLive').onclick=()=>{if(!active)open();};
    $('playLive').onclick=()=>{playing=!playing;previous=0;updatePlay();requestDraw();};
    $('earlier').onclick=()=>seek(Math.ceil(elapsed-1e-6)-1);
    $('later').onclick=()=>seek(Math.floor(elapsed+1e-6)+1);
    $('timeline').oninput=e=>seek(Math.min(preview.count-1e-6,preview.count*Number(e.target.value)));
    $('liveHome').onclick=canvas.ondblclick=reset;
    $('liveTop').onclick=()=>{reset();pitch=preview.flat?Math.PI/2:TOP;};
    $('liveSide').onclick=()=>{reset();yaw=Math.PI/2;};
    function magnify(ratio){zoom=clamp(zoom*ratio,.2,9);requestDraw();}
    $('zoomIn').onclick=()=>magnify(1.25);
    $('zoomOut').onclick=()=>magnify(.8);
    canvas.oncontextmenu=e=>e.preventDefault();
    canvas.onwheel=e=>{e.preventDefault();magnify(Math.exp(-e.deltaY*.0015));};
    canvas.onpointerdown=e=>{
        canvas.setPointerCapture(e.pointerId);
        touches.set(e.pointerId,{x:e.clientX,y:e.clientY,pan:e.button!==0||e.shiftKey});
    };
    canvas.onlostpointercapture=e=>touches.delete(e.pointerId);
    function distance(){
        const [a,b]=touches.values();
        return Math.hypot(a.x-b.x,a.y-b.y);
    }
    canvas.onpointermove=e=>{
        const p=touches.get(e.pointerId);
        if(!p||!preview)return;
        const before=touches.size===2?distance():0,dx=e.clientX-p.x,dy=e.clientY-p.y;
        p.x=e.clientX;p.y=e.clientY;
        if(before)return magnify(distance()/before);
        if(p.pan){panX+=dx/canvas.clientWidth;panY+=dy/canvas.clientHeight;}
        else{
            yaw+=dx*.009;
            const limit=preview.flat?Math.PI/2:TOP;
            pitch=clamp(pitch-dy*.009,limit-Math.PI,limit);
        }
        requestDraw();
    };
    new ResizeObserver(()=>{if(active&&stage){stage.resize();requestDraw();}}).observe(canvas);
    addEventListener('keydown',e=>{
        if(!active||!preview||e.altKey||e.ctrlKey||e.metaKey||['INPUT','SELECT'].includes(e.target.tagName))return;
        const button={' ':'playLive',ArrowLeft:'earlier',ArrowRight:'later',r:'liveHome',R:'liveHome'}[e.key];
        if(button){e.preventDefault();$(button).click();}
    });
    return {get active(){return active;},open,hide};
})();
if(isLive(entry))liveGallery.open(entry);
