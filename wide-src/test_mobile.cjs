const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const {pathToFileURL}=require('node:url');
module.exports=async({send,js,sleep,out})=>{
    const render=()=>js('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))');
    const size=async(width,height)=>{
        const landscape=width>height;
        await send('Emulation.setDeviceMetricsOverride',{width,height,screenWidth:width,screenHeight:height,mobile:true,deviceScaleFactor:2,
            screenOrientation:{type:landscape?'landscapePrimary':'portraitPrimary',angle:landscape?90:0}});
        await render();
    };
    const until=async ready=>{
        for(let i=0;i<80;i++){
            await sleep(100);
            if(await js(ready))return;
        }
        assert.fail(ready);
    };
    const visit=async(file,ready)=>{
        await send('Page.navigate',{url:pathToFileURL(path.resolve(__dirname,'../HTML/'+file)).href+'#menu'});
        await until(ready);
        await js('document.fonts.ready.then(()=>true)');
        await sleep(450);
    };
    const capture=async name=>{
        await render();
        const [width,height]=await js('[innerWidth,innerHeight]');
        assert(await js('innerWidth===document.documentElement.clientWidth && innerWidth===document.documentElement.scrollWidth && Math.abs(visualViewport.scale-1)<.01'),name);
        const {data}=await send('Page.captureScreenshot',{format:'png',clip:{x:0,y:0,width,height,scale:.5}});
        fs.writeFileSync(path.join(out,'mobile-'+name+'.png'),Buffer.from(data,'base64'));
    };
    async function tap(p){
        if(typeof p==='string')p=await js("(()=>{const r=document.querySelector("+JSON.stringify(p)+").getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()");
        await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:p.x,y:p.y,id:1}]});
        await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
        await render();
    }
    const checkMenu=async()=>{
        const failed=await js('('+function(){
            return buttons.filter(({element,x,y})=>{
                const r=element.getBoundingClientRect(),unit=menuView.scale*scene.width/scene.w;
                const cx=innerWidth/2+(x-320)*unit,cy=innerHeight/2+(y-240)*unit;
                return r.left<0||r.right>innerWidth||r.top<0||r.bottom>innerHeight||r.height<40||
                       element.scrollWidth>element.clientWidth+1||document.elementFromPoint(cx,cy)!==element||
                       document.elementFromPoint(r.right-5,r.top+r.height/2)!==element;
            }).map(b=>b.action);
        }+')()');
        assert.deepEqual(failed,[],await js("innerWidth+'x'+innerHeight"));
    };
    await send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});
    await size(667,375);
    await visit('index.html',"typeof mode==='string' && mode==='menu'");
    await capture('se');await checkMenu();
    await size(375,667);await capture('portrait');await checkMenu();
    await tap('[data-menu=sound]');await until('mixing');await capture('sound-portrait');
    await size(667,375);await capture('sound');await tap('#mixBack');await until('!mixing');
    for(const dims of [[844,390],[390,844],[812,375],[740,360],[320,568],[568,320]]){
        await size(...dims);await checkMenu();
    }
    await capture('small');
    await size(667,375);await capture('rotate');await checkMenu();
    await tap('[data-menu=levels]');await until("$('levels').open");await capture('levels');
    await tap('#close');await until("!$('levels').open");
    await tap('[data-menu=help]');await until("!$('touchGuide').hidden && !$('guide').hidden");await capture('guide');
    await tap('#guideBack');await tap('[data-menu=jokes]');await until("slide===402 && $('page').complete");await capture('joke');
    await js('menu()');await tap('[data-menu=play]');await until("mode==='transition'");
    const checkNumber=async name=>{
        await js('elapsed=(transition.clear-30)*FRAME');
        await capture(name);
        const offset=await js('('+function(){
            const cells=transition.cells.filter(c=>c.on);
            return ['x','y'].map(axis=>{
                const values=cells.map(c=>c[axis]);
                return (Math.min(...values)+Math.max(...values))/2;
            });
        }+')()');
        assert.deepEqual(offset,[0,0],name);
    };
    await checkNumber('number-1');
    await size(375,667);await checkNumber('number-1-portrait');
    await js('(()=>{const saved=highest;highest=levelCount;changeLevel(87);highest=saved})()');
    await checkNumber('number-87-portrait');
    await size(667,375);await checkNumber('number-87');
    await js('changeLevel(1)');
    await tap({x:330,y:190});await until("mode==='play' && game.state==='idle'");await capture('game');
    for(const [w,h] of [[375,667],[667,375]]){
        await size(w,h);
        assert(await js("(()=>{const r=$('bark').getBoundingClientRect();return r.left>=0 && r.right<innerWidth/2 && r.top>innerHeight/2 && r.bottom<=innerHeight})()"));
        await tap('#bark');await until("game.state==='bark'");await until("game.state==='idle'");
    }
    await tap(await js('jumpTargets(scene,game).choices[2]'));await until('game.x===5 && game.y===1');
    await tap('#tools');await tap('#back');await until("mode==='menu'");
    console.log('Touch menu, rotations, audio, levels, help, jokes and gameplay OK');
    await visit('editor.html','!!document.querySelector("[data-tool=g]") && document.querySelector("#atlas").naturalWidth>0');
    await capture('editor');
    await size(568,320);await capture('editor-small');
    for(const [w,h] of [[568,320],[667,375],[740,360],[812,375],[844,390],[375,667]]){
        await size(w,h);
        const layout=await js('('+function(){
            const r=document.querySelector('#board').getBoundingClientRect();
            return [innerWidth,r.width,r.height,document.documentElement.scrollWidth];
        }+')()');
        if(w===375)await capture('editor-portrait');
        assert(layout[0]===w&&layout[3]===w&&layout[1]>300&&layout[2]>(w>h?h*.6:300),JSON.stringify(layout));
    }
    console.log('Editor and board fit in both orientations');
};
