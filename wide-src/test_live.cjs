const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
module.exports=async({send,js,sleep,screen,out})=>{
    const page=pathToFileURL(path.resolve(__dirname,'../Gallery/Gallery.html')).href;
    await send('Page.navigate',{url:page});
    for(let i=0;i<100;i++){
        await sleep(120);
        if(await js("typeof liveGallery!=='undefined'&&$('liveState').hidden"))break;
        if(i===99)throw Error('Live gallery: '+await js("document.querySelector('#liveState')?.textContent"));
    }
    const frames=()=>js("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))");
    const shot=async label=>{
        await frames();
        const {data}=await send('Page.captureScreenshot',{format:'png'});
        fs.writeFileSync(path.join(out,'gallery-live-'+label+'.png'),Buffer.from(data,'base64'));
        assert.equal(await js("$('liveModel').getContext('webgl2').getError()"),0);
    };
    assert(await js("liveGallery.active&&$('archive').hidden&&$('animation').value==='jump'"));
    assert.deepEqual(await js("Array.from(document.scripts,s=>s.getAttribute('src')).filter(x=>x?.startsWith('../HTML/')).sort()"),
        ['gameData','meshes','poses','puzzle','scene'].map(n=>'../HTML/'+n+'.js'));
    await js("if($('playLive').textContent==='Pause')$('playLive').click()");
    await js("$('timeline').value='.38';$('timeline').oninput({target:$('timeline')})");
    await shot('jump');
    await js("$('liveTop').click();$('zoomIn').click()");
    await shot('top');
    assert(await js("$('magnification').textContent==='125%'&&$('liveTop').getAttribute('aria-pressed')==='true'"));
    await js("$('later').click()");await frames();
    assert(await js("+$('timeline').value>.38"));
    if(process.argv.includes('battery')){
        await js("const drawBolt=Scene.prototype.draw;Scene.prototype.draw=function(id){if(id>=22&&id<=33)window.boltId=id;return drawBolt.apply(this,arguments)}");
        const check=async (phase,length,id)=>{
            await js("window.boltId=0;$('timeline').value="+(phase+.4)/length+";$('timeline').oninput({target:$('timeline')})");
            await frames();
            assert.equal(await js("window.boltId"),id,'Battery frame '+id);
        };
        await js("$('animation').value='charge';$('animation').onchange()");
        for(const [phase,id] of [[1,23],[4,24],[10,25]])await check(phase,18,id);
        await shot('charge');
        await js("$('liveTop').click()");
        await shot('charge-top');
        await js("$('animation').value='battery';$('animation').onchange()");
        for(const [dir,first,last,id] of [[0,7,9,26],[1,5,7,30],[2,3,5,28],[3,3,6,32]]){
            await js("$('heading').value="+dir+";$('heading').onchange();$('liveHome').click()");
            await check(first,36,id);
            await shot('bolt-'+dir+'-game');
            await js("$('liveTop').click()");
            await shot('bolt-'+dir+'-top');
            await check(last,36,id+1);
            await js("$('liveSide').click()");
            await shot('bolt-'+dir+'-side');
        }
        await js("Scene.prototype.draw=drawBolt");
        console.log('All 11 battery frames, four directions and three views OK');
        return;
    }
    if(process.argv.includes('swarm')){
        for(const name of ['hive','swarm','bees']){
            await js("$('animation').value='"+name+"';$('animation').onchange()");
            if(name==='hive'){
                await js("for(let i=0;i<5;i++)$('zoomIn').click()");
            }else{
                await js("$('timeline').value='.52';$('timeline').oninput({target:$('timeline')})");
            }
            await shot(name);
            if(name==='hive'){
                await js("const orbitHive=(x,y)=>{const c=$('liveModel'),e={pointerId:0,clientX:0,clientY:0,button:0};c.setPointerCapture=()=>{};c.onpointerdown(e);c.onpointermove({...e,clientX:x,clientY:y});c.onlostpointercapture(e)};orbitHive(52,88)");
                await shot('entrance');
                await js('orbitHive(-115,0)');
                await shot('rim');
            }else{
                await js("$('liveTop').click()");
                await shot(name+'-top');
            }
        }
        console.log('Hive entrance, both swarm sizes, game and overhead previews OK');
        return;
    }
    await js("$('mode3').click()");await sleep(250);
    assert(await js("viewer.active&&!liveGallery.active&&!$('modelArea').hidden"));
    await js("$('modeLive').click()");await frames();
    assert(await js("!viewer.active&&liveGallery.active&&$('archive').hidden"));
    const report=await js('('+async function(){
        const next=()=>new Promise(r=>requestAnimationFrame(()=>r(true)));
        const options=Array.from($('animation').options,o=>o.value);
        const gl=$('liveModel').getContext('webgl2');
        const burn=[],original=Scene.prototype.draw;
        Scene.prototype.draw=function(id,x,y,z,opt){
            if(opt?.burn!==undefined)burn.push(opt.burn);
            return original.apply(this,arguments);
        };
        let tests=0;
        for(const name of options){
            $('animation').value=name;$('animation').onchange();
            if(name==='model')continue;
            for(const fraction of [.125,.5,.89,.24]){
                $('timeline').value=fraction;
                $('timeline').oninput({target:$('timeline')});
                await next();
                if(gl.getError())throw Error('WebGL '+name+' '+fraction);
                tests++;
            }
        }
        Scene.prototype.draw=original;
        return {tests,burn,animations:options.length-1,models:$('asset').options.length};
    }.toString()+')()');
    console.log('Live game',report);
    assert(report.burn.some(f=>f>.9)&&report.burn.some(f=>f>.2&&f<.3));
    assert(report.animations>=30&&report.models>=400);
    if(process.argv.includes('all')){
        const stats=await js('('+async function(){
            const canvas=$('liveModel'),gl=canvas.getContext('webgl2');
            const frame=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))));
            canvas.style.cssText='width:128px;height:128px';
            await frame();
            const pixels=new Uint8Array(128*128*4);
            const blank=[];
            for(const item of $('asset').options){
                $('asset').value=item.value;$('asset').onchange();
                gl.readPixels(0,0,128,128,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
                if(gl.getError()||!pixels.some((v,i)=>i%4===3&&v>0))blank.push(item.value);
            }
            canvas.style.cssText='';await frame();
            return blank;
        }.toString()+')()');
        assert.deepEqual(stats,[]);
    }
    await js("location.hash='live/fuse'");await sleep(180);
    assert(await js("$('animation').value==='fuse'"));
    await js("$('timeline').value='.47';$('timeline').oninput({target:$('timeline')})");
    await shot('fuse');
    await screen(390,844);await shot('phone');
    assert(await js('document.body.scrollWidth<=innerWidth'));
    await screen(1280,720);
    await js("$('mode2').click()");
    assert(await js("!liveGallery.active&&!viewer.active&&!$('archive').hidden"));
    console.log('Live game, timeline, hash links, mobile layout and mode switching OK');
};
