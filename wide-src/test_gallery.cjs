// Real file:// test in the muted, isolated browser used for game tests.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
module.exports=async({send,js,sleep,screen,out})=>{
    async function waitFor(condition){
        for(let i=0;i<120;i++){
            await sleep(80);
            if(await js(condition))return;
            const error=await js("document.getElementById('modelState')?.textContent");
            if(error&&!error.includes('Загрузка'))throw Error(error);
        }
        throw Error('Timed out waiting for '+condition);
    }
    async function capture(label){
        await js("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))");
        const {data}=await send('Page.captureScreenshot',{format:'png'});
        fs.writeFileSync(path.join(out,'gallery-'+label+'.png'),Buffer.from(data,'base64'));
        assert.equal(await js("$('model').getContext('webgl2').getError()"),0);
    }
    const ready=id=>waitFor("$('model').dataset.frame==="+JSON.stringify(String(id)));
    async function show(id){
        await js("jump("+JSON.stringify(id)+")");
        await ready(id);
    }
    const page=pathToFileURL(path.resolve(__dirname,'../Gallery/Gallery.html')).href;
    await send('Page.navigate',{url:page+'#411'});
    await waitFor("typeof viewer!=='undefined'&&viewer&&$('fresh').naturalWidth>0");
    await js("$('mode3').click()");
    await ready(411);
    await capture('kitten');
    await js("$('next').click()");await ready(412);
    await js("$('mode2').click()");
    assert(await js("!$('compare').hidden&&$('frame').value==='412'&&location.hash==='#412'"));
    await js("$('mode3').click()");await ready(412);
    await show(315);
    await capture('dog');
    for(const [type,x,y] of [['mousePressed',350,270],['mouseMoved',435,312],['mouseReleased',435,312]])
        await send('Input.dispatchMouseEvent',{type,x,y,button:'left',buttons:type==='mouseReleased'?0:1,clickCount:1});
    await js("$('plus').click()");
    await capture('orbit');
    assert(await js("$('zoom').textContent==='125%'&&!document.querySelector('[data-angle][aria-pressed=true]')"));
    await js("$('home').click();document.querySelector('[data-angle=top]').click();$('wire').click()");
    await capture('mesh');
    await js("$('wire').click();$('home').click()");
    await show(129);await capture('landing');
    assert(await js("$('parts').options.length>70"));
    await js("$('parts').value='Game Poses.blend';$('parts').onchange()");
    assert(await js("$('stats').textContent.includes('14 ·')"));
    // At frame 488 the saw is nearly edge-on. Its depth greatly exceeds
    // its original height. From above it must fit without reducing zoom.
    await show(488);
    await js("document.querySelector('[data-angle=top]').click()");
    await capture('saw-top');
    assert(await js("document.querySelector('[data-angle=top]').getAttribute('aria-pressed')==='true'"));
    await show(475);await capture('arrow');
    await show(455);await capture('moon');
    await show('Hop10');await capture('rig');
    assert.equal(await js("$('fps').value"),'24');
    await js("$('play').click()");await sleep(550);
    assert(await js("!!timer&&ix!==9"));
    await js("$('play').click();$('mode2').click()");
    assert(await js("!viewer.active&&ids[ix]===455"));
    await js("$('mode3').click();jump(402)");
    assert(await js("!$('flat').hidden&&$('model').hidden"));
    await show(411);
    await screen(390,844);await capture('phone');
    assert(await js("document.body.scrollWidth<=innerWidth"));
    await screen(1280,720);
    await js("location.hash='3d/460'");await ready(460);
    if(process.argv.includes('all')){
        const report=await js(`(async()=>{
            const c=document.createElement('canvas');
            c.style.cssText='position:fixed;top:0;left:0;width:112px;height:112px';
            document.body.append(c);
            const stage=new PopStage(c),gl=stage.gl;
            const frames=POP_MODELS.frames,blank=[],clipped=[],files=new Set(),projects=new Set();
            const keys=Object.keys(frames).sort((a,b)=>frames[a][0][0].localeCompare(frames[b][0][0]));
            const pixels=new Uint8Array(112*112*4);
            for(const id of keys){
                const layers=frames[id];
                for(const row of layers){files.add(row[0]);projects.add(row[1]);}
                stage.trim(new Set(layers.map(l=>l[0])));
                const parts=await stage.parts(id);
                const lo=[0,1,2].map(j=>Math.min(...layers.map(l=>l[3][j])));
                const hi=[0,1,2].map(j=>Math.max(...layers.map(l=>l[4][j])));
                const view={pitch:.12,yaw:.24,zoom:1,wire:false,pan:[0,0],
                    size:hi.map((x,j)=>Math.max(.01,x-lo[j])),center:hi.map((x,j)=>(x+lo[j])/2)};
                stage.render(parts,view);
                gl.readPixels(0,0,112,112,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
                if(gl.getError()||!pixels.some((n,i)=>i%4===3&&n>0))blank.push(id);
                stage.render(parts,{...view,pitch:Math.PI/2,yaw:0});
                gl.readPixels(0,0,112,112,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
                for(let i=0;i<112;i++){
                    const border=[i,111*112+i,i*112,i*112+111];
                    if(border.some(p=>pixels[p*4+3])){clipped.push(id);break;}
                }
            }
            stage.trim(new Set());c.remove();
            return {blank,clipped,models:keys.length,projects:projects.size,packs:files.size};
        })()`);
        console.log('Geometry',report);
        assert.deepEqual(report.blank,[]);assert.deepEqual(report.clipped,[]);
        assert.equal(report.projects,22);assert.equal(report.models,710);
    }
    console.log('Offline gallery, frame sync, orbit, rig, layers, wireframe and mobile view OK');
};
