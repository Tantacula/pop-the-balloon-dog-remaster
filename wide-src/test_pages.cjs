// Exercise the real distribution under a repository subpath on loopback.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {pathToFileURL}=require('node:url');
const assert=require('node:assert/strict');
module.exports=async({send,js,sleep,out})=>{
    const root=path.resolve(__dirname,'../dist');
    const {webFiles}=await import('../build.mjs');
    const unexpected=[],seen=new Set(),base='/pop-game/';
    const mime={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.png':'image/png','.ttf':'font/ttf'};
    const server=http.createServer((req,res)=>{
        const name=req.url.split('?')[0];
        if(name==='/favicon.ico'){res.writeHead(204);res.end();return;}
        const file=name===base?'index.html':name.slice(base.length);
        if(!name.startsWith(base)||!webFiles.includes(file)){
            unexpected.push(name);res.writeHead(404);res.end();return;
        }
        seen.add(file);
        res.writeHead(200,{'Content-Type':mime[path.extname(file)]});
        fs.createReadStream(path.join(root,file)).pipe(res);
    });
    await new Promise((ok,fail)=>server.once('error',fail).listen(0,'127.0.0.1',ok));
    const url='http://127.0.0.1:'+server.address().port+base;
    async function until(expression){
        for(let i=0;i<110;i++){
            await sleep(120);
            if(await js(expression))return;
            if(await js("typeof mode==='string'&&mode==='error'"))throw Error(await js("$('notice').textContent"));
        }
        throw Error('Timed out waiting for '+expression);
    }
    async function open(url,expression){
        const response=await send('Page.navigate',{url});
        assert(!response.errorText,response.errorText);
        await until(expression);
    }
    try{
        const menu="typeof mode==='string'&&mode==='menu'&&scene.calls>0";
        const running="typeof mode==='string'&&mode==='play'&&game&&scene.calls>0";
        await open(url,menu);
        assert.equal(await js('levelCount'),87);
        await until("elapsed>.4&&scene.calls===buttons.length+1");
        const rows=await js(`buttons.map(({element,action})=>{
            const r=element.getBoundingClientRect();
            return {action,top:r.top,bottom:r.bottom,
                clickable:document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===element};
        })`);
        assert.deepEqual(rows.map(r=>r.action),['play','resume','levels','editor','help','jokes','credits','sound','screen']);
        assert(rows.every((r,i)=>r.clickable&&(!i||r.top>=rows[i-1].bottom)));
        const preview=await send('Page.captureScreenshot',{format:'png'});
        fs.writeFileSync(path.join(out,'pages-menu.png'),Buffer.from(preview.data,'base64'));
        await js("document.querySelector('[data-menu=play]').click()");
        await until("mode==='transition'&&scene.calls>0");
        await until(running+"&&game.number===1&&game.state==='idle'");
        assert.equal(await js("scene.gl.getError()"),0);
        const {data}=await send('Page.captureScreenshot',{format:'png'});
        fs.writeFileSync(path.join(out,'pages-level.png'),Buffer.from(data,'base64'));
        const edit=await js("new URL(LevelFile.link('editor.html',GAMEDATA.levels[0],'Board 1'),location.href).href");
        assert(edit.startsWith(url+'editor.html#custom='));
        await open(edit,"!!document.querySelector('[data-tool=g]') && document.querySelector('#atlas')?.naturalWidth>0");
        assert.equal(await js("document.getElementById('title').value"),'Board 1');
        await js(`const trackPicker=document.getElementById('track');trackPicker.value='3';
            trackPicker.dispatchEvent(new Event('change'));
            document.getElementById('listenTrack').click()`);
        for(let i=0;i<80&&!await js("typeof MUSIC!=='undefined'");i++)await sleep(100);
        assert(await js("typeof MUSIC!=='undefined' && !!MUSIC.balloon2"));
        const test=await js("(()=>{let href;window.open=u=>{href=new URL(u,location.href).href};document.getElementById('test').click();return href})()");
        assert(await js("document.getElementById('listenTrack').getAttribute('aria-pressed')==='false'"));
        assert(test.startsWith(url+'index.html#custom='));
        await open(test,running+"&&game.custom?.title==='Board 1'");
        assert.equal(await js("audio.track"),'balloon2');
        await js('page(503)');
        await until("mode==='page'&&$('page').naturalWidth>0&&scene.calls>0");
        assert.equal(await js('scene.gl.getError()'),0);
        assert.deepEqual(unexpected,[]);
        for(const file of webFiles.filter(f=>!f.startsWith('ui/')||f==='ui/palette.png'))assert(seen.has(file),file);
        await open(pathToFileURL(path.join(root,'index.html')).href+'#menu',menu);
        assert.equal(await js("scene.gl.getError()"),0);
        console.log('Pages OK: subpath, splash, menu, transition, level 1, editor, custom level, finale, file://');
    }finally{
        server.closeAllConnections();
        await new Promise(done=>server.close(done));
    }
};
