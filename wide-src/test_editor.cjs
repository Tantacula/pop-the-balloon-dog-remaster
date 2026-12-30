// Called by the muted headless driver in web_browser.cjs.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
module.exports=async({send,js,sleep,screen,out})=>{
    const url=name=>pathToFileURL(path.resolve(__dirname,'../HTML',name)).href;
    const downloads=fs.mkdtempSync(path.join(out,'levels-'));
    await send('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:downloads},null);
    async function until(expression){
        for(let i=0;i<100;i++){
            if(await js(expression))return;
            await sleep(120);
        }
        throw Error('Timed out waiting for '+expression);
    }
    async function visit(dest,ready){
        await send('Page.navigate',{url:dest});
        await sleep(200);
        await until(ready);
    }
    async function shot(id){
        await sleep(220);
        const {data}=await send('Page.captureScreenshot',{format:'png'});
        fs.writeFileSync(path.join(out,'web-'+id+'.png'),Buffer.from(data,'base64'));
    }
    const editorReady='!!document.querySelector("[data-tool=g]") && document.querySelector("#atlas").naturalWidth>0';
    const gameReady="typeof mode==='string' && mode==='play' && game.custom!==null";
    const click=selector=>js('document.querySelector('+JSON.stringify(selector)+').click()');
    async function openEditor(selector){
        const [x,y]=await js('(()=>{const b=document.querySelector('+JSON.stringify(selector)+').getBoundingClientRect();return [b.x+b.width/2,b.y+b.height/2]})()');
        for(const type of ['mousePressed','mouseReleased']){
            await send('Input.dispatchMouseEvent',{type,x,y,button:'left',buttons:type==='mousePressed'?1:0,clickCount:1});
        }
        for(let i=0;i<50;i++){
            const {targetInfos}=await send('Target.getTargets',{},null);
            const tab=targetInfos.find(t=>t.url.startsWith(url('editor.html')));
            if(tab){
                await send('Target.closeTarget',{targetId:tab.targetId},null);
                return tab.url;
            }
            await sleep(100);
        }
        throw Error(selector+' did not open the editor');
    }
    const change=(selector,value)=>js('(()=>{const t=document.querySelector("'+selector+'");t.value="'+value+'";t.dispatchEvent(new Event("change"))})()');
    const choose=n=>change('#template',n);
    const language=lang=>change('#language',lang);
    const key=async(code,modifiers=0)=>{
        for(const type of ['keyDown','keyUp'])await send('Input.dispatchKeyEvent',{type,code,modifiers});
    };
    const counts=()=>js('document.querySelector("#counts").textContent');
    async function file(selector,filename){
        const {root}=await send('DOM.getDocument');
        const {nodeId}=await send('DOM.querySelector',{nodeId:root.nodeId,selector});
        await send('DOM.setFileInputFiles',{nodeId,files:[filename]});
        await sleep(160);
    }
    async function point(x,y,right=false,dx=0,dy=0){
        const [u,v,w]=await js('(()=>{let r=document.querySelector("#board").getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2,64*parseInt(document.querySelector("#scale").value)/100]})()');
        const button=right?'right':'left';
        const mouse=(type,x,y)=>send('Input.dispatchMouseEvent',{type,button,x:u+x*w,y:v+y*w,buttons:type==='mouseReleased'?0:right?2:1,clickCount:1});
        await mouse('mousePressed',x,y);
        if(dx||dy)await mouse('mouseMoved',x+dx,y+dy);
        await mouse('mouseReleased',x+dx,y+dy);
    }
    await send('Page.enable');
    const locale=await send('Page.addScriptToEvaluateOnNewDocument',{source:
        'Object.defineProperty(navigator,"languages",{value:["de-DE"],configurable:true})'});
    await visit(url('editor.html'),editorReady);
    assert.deepEqual(await js('navigator.languages'),['de-DE']);
    await language('auto');
    const labels=()=>js('[document.documentElement.lang,document.querySelector("#language").value,document.querySelector("#title").value,document.querySelector("#originals").lastChild.textContent]');
    assert.deepEqual(await labels(),['en','auto','First flight','Level 87']);
    await shot('editor-en');
    await click('#guideButton');
    assert.equal(await js('document.querySelectorAll("#guide [data-guide]").length'),14);
    assert(await js('Array.from(document.querySelectorAll("#guide [data-guide]")).every(b=>b.querySelector("span").textContent.length>15 && b.querySelector("strong").textContent)'));
    await click('[data-guide=fire]');
    assert(await js('!document.querySelector("#guide").open && document.querySelector("[data-tool=fire]").getAttribute("aria-pressed")==="true"'));
    assert.match(await js('document.querySelector("#tip").textContent'),/5 × 5/);
    await language('ru');
    assert.match(await js('document.querySelector("#tip").textContent'),/Петарда/);
    await shot('editor-fire');
    await click('#guideButton');await shot('editor-guide');
    await click('#guide form button');
    await visit(url('editor.html'),editorReady);
    assert.deepEqual(await labels(),['ru','ru','Первый полёт','Уровень 87']);
    await language('auto');
    await send('Page.removeScriptToEvaluateOnNewDocument',locale);
    await send('Page.addScriptToEvaluateOnNewDocument',{source:
        'Object.defineProperty(navigator,"languages",{value:["ru-RU","en"],configurable:true})'});
    await visit(url('editor.html'),editorReady);
    assert.deepEqual(await labels(),['ru','auto','Первый полёт','Уровень 87']);
    await language('en');
    await js('dispatchEvent(new Event("languagechange"))');
    assert.equal((await labels())[0],'en');
    await language('auto');
    await shot('editor');
    assert.match(await counts(),/20 \//);
    await screen(390,844);await shot('editor-phone');
    await click('#guideButton');await shot('editor-guide-phone');
    assert(await js('document.querySelector("#guide").scrollWidth<=document.querySelector("#guide").clientWidth'));
    await click('[data-guide=sawb]');
    assert(await js('document.querySelector("[data-tool=sawb]").getAttribute("aria-pressed")==="true"'));
    await click('[data-tool=g]');
    assert(await js('document.body.scrollWidth<=390 && document.querySelector("#board").clientHeight>250'));
    for(const lang of ['en','ru']){
        await language(lang);
        for(const width of [320,360,390,620,621,768,781,800,920,981,1024,1201]){
            await screen(width,800);
            const layout=await js('('+function(){
                const el=sel=>document.querySelector(sel);
                const clips=[...document.querySelectorAll('button,select,.palette,nav,header,body')].filter(
                    b=>b.clientWidth&&b.scrollWidth>b.clientWidth+1).map(b=>b.id||b.dataset.tool||b.tagName);
                return {width:innerWidth,clips,header:el('header').clientHeight,nav:el('nav').clientHeight,
                    board:el('#board').clientHeight};
            }+')()');
            assert(layout.board>250 && layout.width===width && !layout.clips.length &&
                layout.header<=82 && layout.nav<=68,lang+' '+JSON.stringify(layout));
            if(width===360&&lang==='en')await shot('editor-phone-en');
            if(width===800&&lang==='ru')await shot('editor-tablet');
        }
    }
    await screen(1280,720);
    // Read exactly what Play would send to the standalone game without opening 87 tabs.
    await js('('+function(){
        window.readBoard=()=>{
            const open=window.open;
            let result;
            window.open=href=>{result=LevelFile.encode(LevelFile.fromHash(new URL(href,location).hash).level);};
            try{document.querySelector('#test').click();}finally{window.open=open;}
            if(!result)throw Error('Editor preview failed: '+document.querySelector('#message').textContent);
            return result;
        };
    }+')()');
    const board=()=>js('readBoard()');
    const rows=text=>text.trim().split('\n').slice(1).filter(row=>!row.startsWith('music ')).sort();
    const music=()=>js('document.getElementById("track").value');
    assert.equal(await music(),'1');
    await js(`window.previewStarts=0;window.previewStops=0;
        const startAudio=AudioBufferSourceNode.prototype.start,stopAudio=AudioBufferSourceNode.prototype.stop;
        AudioBufferSourceNode.prototype.start=function(){if(this.buffer?.duration>1)previewStarts++;return startAudio.call(this)};
        AudioBufferSourceNode.prototype.stop=function(){previewStops++;return stopAudio.call(this)}`);
    await click('#listenTrack');
    await until('previewStarts===1');
    await change('#track',0);
    assert(await js('previewStops===1 && document.getElementById("listenTrack").disabled'));
    assert.match(await board(),/^music 0$/m);
    await click('#undo');assert.equal(await music(),'1');
    await click('#redo');assert.equal(await music(),'0');
    await change('#track',5);
    await click('#listenTrack');await until('previewStarts===2');
    await click('#listenTrack');assert.equal(await js('previewStops'),2);
    const shifted=(text,dx,dy)=>rows(text).map(row=>{
        const a=row.split(' ');
        a[1]=+a[1]+dx;a[2]=+a[2]+dy;
        if(a[0]==='sawb'){a[3]=+a[3]+dx;a[4]=+a[4]+dy;}
        return a.join(' ');
    }).sort();
    const originals=await js('GAMEDATA.levels.map(LevelFile.encode)');
    for(const [i,text] of originals.entries()){
        await choose(i+1);
        assert.equal(await music(),String(i%5+1));
        assert.equal(await js('LevelFile.parse(readBoard()).music'),i%5+1);
        assert.deepEqual(rows(await board()),rows(text),'template '+(i+1));
        const tiles=rows(text).filter(r=>!r.startsWith('sawb ')).map(r=>r.split(' '));
        const offset=j=>Math.floor((49-Math.min(...tiles.map(r=>+r[j]))-Math.max(...tiles.map(r=>+r[j])))/2);
        await click('#center');
        assert.deepEqual(rows(await board()),shifted(text,offset(1),offset(2)),'centered template '+(i+1));
    }
    await choose(1);
    await key('ArrowRight',8);await key('ArrowUp',8);
    assert.deepEqual(rows(await board()),rows(originals[0]));
    await click('#moveAll');await sleep(100);
    await point(0,0,false,3,2);
    assert.deepEqual(rows(await board()),shifted(originals[0],0,2));
    await click('#undo');await key('Escape');
    await click('#center');
    await sleep(100);
    const middle=await board();
    assert.deepEqual(rows(middle),shifted(originals[0],21,23));
    await point(4,0);await point(0,-2);
    assert.match(await board(),/^g 20 24$/m);assert.match(await board(),/^g 24 22$/m);
    await click('#undo');await click('#undo');await click('#undo');
    assert.deepEqual(rows(await board()),rows(originals[0]));
    await click('#redo');
    assert.equal(await board(),middle);
    await key('KeyA',2);
    assert(await js('document.querySelector("#moveAll").getAttribute("aria-pressed")==="true"'));
    await point(0,0,false,-2,1);
    assert.deepEqual(rows(await board()),shifted(middle,2,1));
    await shot('editor-move');
    await click('#undo');assert.equal(await board(),middle);
    await key('ArrowRight');await key('ArrowDown');
    assert.deepEqual(rows(await board()),shifted(middle,-1,1));
    await key('Escape');await key('ArrowUp',8);await key('ArrowLeft',8);
    assert.equal(await board(),middle);
    await click('#pan');await point(0,0,false,1,-1);await click('#frame');
    assert.equal(await board(),middle);
    console.log('Editor languages, 87 original and centered templates, expansion past old edges, drag, keys and undo OK');
    await choose(87);await shot('editor-87');
    assert.equal(await js('document.querySelector("#title").value'),'Pop 87');
    await click('#blank');await sleep(100);
    await click('#save');
    assert.match(await js('document.querySelector("#message").textContent'),/старт/);
    await point(-2.5,-.5);
    await click('[data-tool=e]');await point(2.5,-.5);
    await click('[data-tool=g]');await point(-1.5,-.5,false,3);
    assert.match(await counts(),/Шары 6 /);
    await click('[data-tool=dflt]');await point(-1.5,.5);
    assert.match(await js('document.querySelector("#status").textContent'),/телепорт/);
    await point(1.5,.5);
    await click('[data-tool=sawb]');await point(-1.5,-1.5);
    await language('en');await click('#center');
    assert.match(await js('document.querySelector("#message").textContent'),/saw path/);
    await language('ru');await point(1.5,-1.5);
    assert.match(await counts(),/Предметы 3 /);
    await point(-1.5,-1.5,true);
    assert.match(await counts(),/Предметы 2 /);
    await click('#undo');assert.match(await counts(),/Предметы 3 /);
    await click('#redo');assert.match(await counts(),/Предметы 2 /);
    await click('#undo');
    await click('[data-tool=r]');await point(-.5,-.5);
    await click('[data-dir="2"]');
    await js('(()=>{const t=document.querySelector("#title");t.value="Редактор 1";t.dispatchEvent(new Event("input"))})()');
    await language('en');
    assert.equal((await labels())[2],'Редактор 1');
    await change('#track',5);
    const custom=await board();
    await click('#moveAll');await point(0,0,false,2,1);
    assert.deepEqual(rows(await board()),shifted(custom,-2,1));
    await language('ru');
    await click('#undo');assert.equal(await board(),custom);
    assert.equal((await labels())[2],'Редактор 1');
    await key('Escape');
    await key('ArrowDown',8);
    await shot('editor-created');
    await click('#save');
    const saved=path.join(downloads,'Редактор 1.poplvl');
    for(let i=0;!fs.existsSync(saved)&&i<40;i++)await sleep(125);
    const contents=fs.readFileSync(saved,'utf8');
    assert.match(contents,/^music 5$/m);
    console.log('Downloaded',saved,contents);
    assert.deepEqual(rows(contents),shifted(custom,0,1));
    assert.match(contents,/sawb \d+ \d+ \d+ \d+/);
    assert.match(contents,/r \d+ \d+ 2/);
    assert.equal(contents.match(/dflt/g).length,2);
    await click('#blank');await file('#file',saved);
    assert.equal(await music(),'5');
    assert.match(await counts(),/Шары 10 .*Предметы 3 /);
    await click('#test');
    await sleep(500);
    const {targetInfos}=await send('Target.getTargets',{},null);
    const preview=targetInfos.find(t=>t.url.startsWith(url('index.html')+'#custom='));
    assert(preview,'Play button opens the game');
    await send('Target.closeTarget',{targetId:preview.targetId},null);
    await visit(preview.url,gameReady);
    assert.equal(await js('audio.track'),'balloon4');
    assert.deepEqual(await js('[game.tiles.size,game.ports.length,game.saws.length,game.custom.title]'),[10,2,1,'Редактор 1']);
    await js('input("KeyN")');
    assert.equal(await js('game.custom.title'),'Редактор 1');
    await js('game.finish(false)');
    assert.equal(await js('audio.track'),'balloon4');
    assert.equal(await js('game.custom.title'),'Редактор 1');
    await js('input("KeyL")');await shot('custom-picker');
    assert(!await js('document.querySelector("#levels").innerText.includes("Edit level")'));
    await click('#close');
    const editLink=await openEditor('#toolbar #editLevel');
    await visit(editLink,editorReady);
    assert.equal(await music(),'5');
    assert.match(await counts(),/Шары 10 .*Предметы 3 /);
    assert.equal((await labels())[2],'Редактор 1');
    await visit(url('index.html')+'#menu',"typeof mode==='string' && mode==='menu'");
    const progress=await js('[highest,localStorage.getItem("pop3d.progress")]');
    for(const [w,h] of [[390,844],[1280,720]]){
        await screen(w,h);
        await shot(w===390?'menu-small':'menu');
        assert(await js('Array.from(document.querySelectorAll("#start button"),b=>b.getBoundingClientRect()).every((b,i,rows)=>b.top>=0&&b.bottom<=innerHeight&&(!i||b.top>=rows[i-1].bottom-.01))'));
    }
    assert.equal(await openEditor('#start [data-menu=editor]'),url('editor.html'));
    await until("mode==='menu' && !choosing");
    await click('[data-menu=levels]');await until('$("levels").open');
    assert(!await js('document.querySelector("#levels").innerText.includes("Level editor")'));
    await shot('level-files');
    const bad=path.join(downloads,'broken.poplvl');
    fs.writeFileSync(bad,'POP! 1\ns 4 2 3\ne 4 2\n');
    await file('#levelInput',bad);
    assert(await js('$("levels").open && $("fileStatus").classList.contains("error")'));
    await file('#levelInput',saved);await until(gameReady);
    assert.equal(await js('audio.track'),'balloon4');
    assert.equal(await js('game.custom.title'),'Редактор 1');
    const sample=path.resolve(__dirname,'../Win/Levels/First flight.poplvl');
    await js('levels()');await file('#levelInput',sample);
    await until("game?.custom?.title==='First flight'");
    assert.equal(await js('audio.track'),'balloon0');
    await js('game.tick(ENTRY*FRAME)');
    await shot('custom-game');
    await js('game.holdJump=true;for(let i=0;i<210&&!game.finished;i++)game.tick(FRAME)');
    await until('$("levels").open && game.finished');
    assert.equal(await js('$("levelTitle").textContent'),'Level complete!');
    await shot('custom-complete');
    assert.deepEqual(await js('[highest,localStorage.getItem("pop3d.progress")]'),progress);
    await click('#replayLevel');await sleep(100);
    assert(await js('game?.custom?.title==="First flight" && !game.finished'));
    await js('levels()');await click('#choices button:first-child');
    await js("input('Enter')");await until("mode==='play' && game.number===1 && !game.custom");
    const originalLink=await openEditor('#editLevel');
    assert.equal(new URL(originalLink).search,'');
    assert.equal(new URLSearchParams(new URL(originalLink).hash.slice(1)).get('custom'),originals[0]);
    await js('levels()');await click('#saveLevel');
    const level1=path.join(downloads,'Pop 1.poplvl');
    for(let i=0;!fs.existsSync(level1)&&i<40;i++)await sleep(125);
    const text=fs.readFileSync(level1,'utf8');
    assert.equal(text,await js('LevelFile.encode(GAMEDATA.levels[0])'));
    await js('$("levels").close()');
    await js('(()=>{const dataTransfer=new DataTransfer();dataTransfer.items.add(new File(['+JSON.stringify(text)+
        '],"Dropped.poplvl"));window.dispatchEvent(new DragEvent("drop",{dataTransfer}));})()');
    await until("game?.custom?.title==='Dropped'");
    assert(await js('LevelFile.encode(game.custom.level)===LevelFile.encode(GAMEDATA.levels[0])'));
    await js('highest=5;play(5)');
    assert.deepEqual(await js('[audio.track,currentLevel().level.music]'),['balloon4',5]);
    const levelFive=await openEditor('#editLevel');
    assert.match(new URLSearchParams(new URL(levelFive).hash.slice(1)).get('custom'),/^music 5$/m);
    await js('play(1,false,true,{level:{...LevelFile.original(5),music:0},title:"Silent"})');
    assert(await js('audio.track===null && !audio.source && audio.channels.effects.on'));
    await js('input("KeyN")');
    assert(await js('audio.track===null && !audio.source && currentLevel().level.music===0'));
    await js('game.finish(true)');
    await click('#replayLevel');
    assert(await js('audio.track===null && !audio.source && game.custom.title==="Silent"'));
    await js('play(2)');
    assert.equal(await js('audio.track'),'balloon1');
    console.log('Custom editing, import, download, preview, retry, win, campaign isolation and drag-drop OK');
};
