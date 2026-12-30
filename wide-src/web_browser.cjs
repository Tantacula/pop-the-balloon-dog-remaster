const {spawn}=require('node:child_process'),path=require('node:path'),fs=require('node:fs');
const {pathToFileURL}=require('node:url');
const out=path.join(__dirname,'check');
fs.mkdirSync(out,{recursive:true});
const edge=process.argv.includes('edge'),soundTest=process.argv.includes('sound');
const proc=spawn(edge?"C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe":"C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",[
 '--headless=new','--mute-audio','--remote-debugging-pipe','--disable-sync','--disable-extensions','--disable-background-networking','--no-first-run',
 '--user-data-dir='+path.join(out,(edge?'browser-test-edge':'browser-test-3d')+(process.argv.includes('progress')?'-progress':'')),
 ...(process.argv.includes('default')?[]:['--use-angle=swiftshader','--enable-unsafe-swiftshader']),'--hide-scrollbars','about:blank'
],{stdio:['ignore','ignore','pipe','pipe','pipe'],windowsHide:true});
let id=1,r='',sessionId;
const wait=new Map(),sleep=t=>new Promise(r=>setTimeout(r,t));
const timer=setTimeout(()=>{console.error("timeout");proc.kill();process.exitCode=1;},155000);
let browserLog='',closing=false;
proc.on('exit',code=>{
    clearTimeout(timer);
    if(!closing){console.error('Browser closed unexpectedly',code,browserLog.slice(-800));process.exitCode=1;}
});
proc.stderr.on('data',chunk=>{browserLog=(browserLog+chunk).slice(-2000);});
proc.stdio[4].setEncoding('utf8');
proc.stdio[4].on('data',chunk=>{
  r+=chunk;let end;
  while((end=r.indexOf('\0'))!==-1){
    const packet=JSON.parse(r.slice(0,end));r=r.slice(end+1);
    if(packet.id&&wait.has(packet.id)){wait.get(packet.id)(packet);wait.delete(packet.id);}
    if(packet.method==='Runtime.exceptionThrown'){console.error('Runtime error',packet.params.exceptionDetails.exception?.description);process.exitCode=1;}
  }
});
function send(method,params={},session=sessionId){
    const seq=id++;
    return new Promise((resolve,reject)=>{
        wait.set(seq,m=>m.error?reject(Error(m.error.message)):resolve(m.result));
        proc.stdio[3].write(JSON.stringify({id:seq,method,params,sessionId:session||undefined})+'\0');
    });
}
async function run(){
    const {targetId}=await send('Target.createTarget',{url:'about:blank'});
    sessionId=(await send('Target.attachToTarget',{targetId,flatten:true})).sessionId;
    await send('Runtime.enable');
    const js=async expression=>{
        const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true,userGesture:!soundTest});
        if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);
        return r.result.value;
    };
    const screen=async(w,h)=>send('Emulation.setDeviceMetricsOverride',{width:w,height:h,mobile:false,deviceScaleFactor:1});
    async function shot(name){
        await js("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))");
        const {data}=await send('Page.captureScreenshot',{format:'png'});
        fs.writeFileSync(path.join(out,'web-'+name+'.png'),Buffer.from(data,'base64'));
        if(await js("mode==='error'"))throw Error(await js("$('notice').textContent"));
        console.log(name,await js("[mode,game?.number,scene.w,orbit.yaw,orbit.pitch,scene.calls,scene.triangles,scene.gl.getError()]"));
    }
    if(process.argv.includes('fullhd'))await screen(1920,1080);
    else await screen(1280,720);
    if(process.argv.includes('controls'))return require('./test_controls.cjs')({send,js,sleep,screen,shot});
    if(process.argv.includes('mobile'))return require('./test_mobile.cjs')({send,js,sleep,shot,out});
    if(process.argv.includes('pages'))return require('./test_pages.cjs')({send,js,sleep,screen,out});
    if(process.argv.includes('gallery')||process.argv.includes('live')){
        await require('./test_live.cjs')({send,js,sleep,screen,out});
        if(process.argv.includes('gallery'))await require('./test_gallery.cjs')({send,js,sleep,screen,out});
        return;
    }
    if(process.argv.includes('editor'))return require('./test_editor.cjs')({send,js,sleep,screen,out});
    const startup=process.argv.includes('scan');
    await send('Page.navigate',{url:pathToFileURL(path.resolve(__dirname,'../HTML/index.html')).href+(startup?'':'#menu')});
    for(let i=0;i<80;i++){await sleep(175);if(await js("typeof mode==='string' && (mode==='menu'||mode==='error')"))break;}
    console.log("loaded",await js("document.getElementById('notice').textContent"));
    if(!await js("mode==='menu'"))throw Error('Game could not start: '+await js("$('notice').textContent"));
    if(process.argv.includes('battery')){
        const assert=require('node:assert/strict');
        // Level 27 has a real target on every ray. Run the normal game
        // clock through four strikes and hold the last one while orbiting.
        await js("highest=levelCount;play(27);game.tick=()=>{}");
        const hits=await js('('+function(){
            const b=game.items.get('4,2'),seen=new Set(),hits=[];
            for(let f=0;f<250&&seen.size<4;f++){
                Puzzle.prototype.tick.call(game,FRAME);
                const id=sample(b.clip,b.age/FRAME)[0];
                // In spk4 the one-tick flash has already ended on frame 33.
                if(id<26||!(b.victim?.charge>0)||seen.has(b.direction))continue;
                const v=b.victim;
                seen.add(b.direction);hits.push([b.direction,id]);
                game.camera=[(b.x+v.x)/2,(b.y+v.y)/2];
            }
            return hits;
        }.toString()+')()');
        assert.deepEqual(hits.map(([d])=>d).sort(),[0,1,2,3]);
        assert(hits.every(([d,id])=>((id-26)>>1)===d));
        await shot('battery-game');
        await js("orbit.pitch=TOP");
        await shot('battery-top');
        await js("orbit.pitch=.35;orbit.yaw=1.15;game.items.get('4,2').victim.sink=18");
        await shot('battery-sink');
        assert(await js("scene.gl.getError()===0&&mode==='play'"));
        console.log('Level 27 discharge directions and frames',hits);
        return;
    }
    if(process.argv.includes('jump'))return require('./test_jump.cjs')({send,js,sleep,screen,out});
    if(process.argv.includes('routes')){
        const routes=JSON.parse(fs.readFileSync(path.join(out,'routes.json'),'utf8'));
        const report=await js('('+function(routes){
            const wins=[],problems=[];
            let commands=0;
            for(let n=1;n<=87;n++){
                const r=routes[n];
                let won=false,last=0;
                const g=new Puzzle(n,{play(){}},ok=>won=ok,true);
                for(const [tick,op,x,y] of r.inputs){
                    g.tick((tick-last)*FRAME);last=tick;
                    if(g.state!=='idle'||g.x!==x||g.y!==y){
                        problems.push([n,tick,op,g.state,g.x,g.y]);break;
                    }
                    g.move(op);commands++;
                }
                g.tick((r.end[0]+ASCENT+3-last)*FRAME);
                if(won&&g.x===r.end[1]&&g.y===r.end[2])wins.push(n);
                else problems.push([n,g.state,g.x,g.y]);
            }
            return {wins:wins.length,commands,problems};
        }.toString()+')('+JSON.stringify(routes)+')');
        console.log('Offline campaign',report);
        if(report.wins!==87||report.problems.length)throw Error('Campaign replay');
        return;
    }
    if(process.argv.includes('contacts'))return require('./test_contacts.cjs')({send,js,sleep,screen,out});
    if(process.argv.includes('fuse'))return require('./test_fuse.cjs')({send,js,sleep,screen,out});
    if(process.argv.includes('progress'))return require('./test_progress.cjs')({send,js,sleep,shot});
    if(process.argv.includes('palette')){
        // Bake the editor icons from the installed game meshes once. The
        // editor itself needs neither a GPU nor the music and 3D bundles.
        await js('window.requestAnimationFrame=()=>0');
        await sleep(120);
        const png=await js('('+function(){
            const ids=[295,376,392,509,379,493,411,460,34,385,22,439,69,483,275,335,315];
            const g=scene.gl,size=128,rows=Math.ceil(ids.length/4);
            g.canvas.width=size*4;g.canvas.height=size*rows;
            scene.begin();
            ids.forEach((id,j)=>{
                g.viewport(j%4*size,(rows-1-Math.floor(j/4))*size,size,size);
                if(id>=275&&id<=335){
                    scene.rig.pose(id,id,0);
                    const pts=scene.rig.points,lo=[Infinity,Infinity],hi=[-Infinity,-Infinity];
                    for(let i=0;i<pts.length;i+=3)for(let k=0;k<2;k++){
                        lo[k]=Math.min(lo[k],pts[i+k]);hi[k]=Math.max(hi[k],pts[i+k]);
                    }
                    const w=Math.max(hi[0]-lo[0],hi[1]-lo[1])*1.04;
                    g.uniform2f(scene.U.screen,2/w,-2/w);
                    scene.project=()=>[-(lo[0]+hi[0])/2,-(lo[1]+hi[1])/2,0];
                    scene.dog(id,id,0,0,0,0);
                }else{
                    const m=scene.index[id],w=Math.max(m[6],m[7])*1.025;
                    g.uniform2f(scene.U.screen,2/w,-2/w);
                    scene.project=()=>[0,0,0];
                    scene.draw(id,0,0,0,{center:true,tint:j===4?[1,.095,.105]:undefined});
                }
            });
            if(g.getError())throw Error('palette rendering failed');
            return g.canvas.toDataURL().split(',')[1];
        }.toString()+')()');
        fs.writeFileSync(path.resolve(__dirname,'../HTML/ui/palette.png'),Buffer.from(png,'base64'));
        return;
    }
    if(process.argv.includes('models')){
        // Inspect the actual WebGL vertex buffers, with no UI, animation or audio.
        await screen(1440,840);
        await js(`window.requestAnimationFrame=()=>0`);
        await sleep(120);
        await js(`scene.resize();
            document.body.replaceChildren(scene.gl.canvas);
            scene.gl.canvas.style.cssText="position:fixed;inset:0;width:100%;height:100%;display:block";
            scene.gl.clearColor(.055,.067,.088,1);
            window.inspectModels=(ids,pitch,yaw=0)=>{
                let g=scene.gl,cols=4,rows=ids.length/cols;
                scene.begin(yaw,pitch,true);
                for(let j=0;j<ids.length;j++){
                    const id=ids[j],w=g.canvas.width/cols,h=g.canvas.height/rows;
                    g.viewport(j%cols*w,(rows-1-Math.floor(j/cols))*h,w,h);
                    const height=id>=81&&id<=375?150:120;
                    g.uniform2f(scene.U.screen,2/(w/h*height),-2/height);
                    scene.project=()=>[0,0,0];
                    if(id>=81&&id<=375&&!(id>=338&&id<=340)){
                        scene.rig.pose(id,id,0);
                        const lo=[Infinity,Infinity,Infinity],hi=lo.map(x=>-x),v=scene.rig.points;
                        for(let i=0;i<v.length;i+=3)for(let k=0;k<3;k++){
                            const m=scene.rotation,p=v[i]*m[k]+v[i+1]*m[k+3]+v[i+2]*m[k+6];
                            lo[k]=Math.min(lo[k],p);hi[k]=Math.max(hi[k],p);
                        }
                        scene.project=()=>lo.map((x,k)=>-(x+hi[k])*.5);
                        scene.dog(id,id,0,0,0,0);
                    }else{
                        const m=scene.index[id],s=Math.min(1,110/Math.max(m[6]*h/w,m[7]));
                        scene.draw(id,0,0,0,{center:true,scale:[s,s,s]});
                    }
                }
                if(g.getError())throw Error('model rendering failed');
                if(ids[0]===376){
                    const w=g.canvas.width/cols,h=g.canvas.height/rows;
                    const rgb=new Uint8Array(w*h*4);
                    for(const j of [0,4,5,6,7]){
                        g.readPixels(j%cols*w,(rows-1-Math.floor(j/cols))*h,w,h,g.RGBA,g.UNSIGNED_BYTE,rgb);
                        let ink=0;
                        for(let i=0;i<rgb.length;i+=4)if(rgb[i]>162&&rgb[i+1]>152&&rgb[i+2]<135)ink++;
                        if(ink<w*h*.004)throw Error('Print lost '+[ids[j],pitch,yaw,ink]);
                    }
                }
                return g.canvas.toDataURL('image/png').split(',')[1];
            }`);
        const tests={dog:[275,295,315,335,81,91,100,108],print:[376,377,392,509,472,473,474,475],
            props:[411,460,463,69,34,22,439,493],pop:[393,394,476,477,506,507,338,339]};
        for(const [name,ids] of Object.entries(tests))for(const [angle,pitch] of Object.entries({top:'TOP',game:'0',...(name==='print'?{back:'0,Math.PI',side:'-.35,Math.PI/2',low:'-1.16,-.6'}:{})})){
            const data=await js('inspectModels('+JSON.stringify(ids)+','+pitch+')');
            fs.writeFileSync(path.join(out,'web-'+name+'-'+angle+(process.argv.includes('before')?'-before':'')+'.png'),Buffer.from(data,'base64'));
        }
        console.log('Captured top and gameplay views. Star and arrow coverage checked at five viewing angles.');
        return;
    }
    if(process.argv.includes('mp3')){
        const assert=require('node:assert/strict');
        await js("audio.unlock()");
        const rate=await js("audio.ctx.sampleRate");
        const names=await js("Object.keys(audio.samples)");
        assert.equal(names.length,25);
        const {verify}=require('./check_effects.cjs');
        for(const name of names){
            const pcm=await js(`audio.samples[${JSON.stringify(name)}].then(b=>Array.from(b.getChannelData(0)))`);
            verify(name,pcm,rate);
        }
        console.log('Verified',names.length,'effects at',rate,'Hz');
        return;
    }
    if(process.argv.includes('compare')){
        const assert=require('node:assert/strict');
        const keyCodes=await js(`Array.from({length:7},(_,i)=>{
            const code='F'+(i+1),e=new KeyboardEvent('keydown',{code,key:code,cancelable:true,bubbles:true});
            window.dispatchEvent(e);return !e.defaultPrevented&&mode==='menu'&&!mixing&&!choosing;
        })`);
        assert(keyCodes.every(Boolean));
        await sleep(600);await shot('menu');
        await js(`window.draws=[];const render=scene.draw.bind(scene);
            scene.draw=(i,...a)=>{draws.push(i);return render(i,...a)};
            document.querySelector('[data-menu=play]').click()`);
        await sleep(280);
        assert(await js("draws.includes(453)"));
        await sleep(1500);await shot('level-number');
        assert(await js("mode==='transition'&&transition.cells.filter(c=>c.on).length===12"));
        await js(`window.entrySamples=[];
            const drawDog=scene.dog.bind(scene);
            scene.dog=(i,next,t,x,y,z,...rest)=>{
                if(mode==='play'&&game.state==='enter'){
                    entrySamples.push([game.number,x,y,z,...game.camera]);
                }
                return drawDog(i,next,t,x,y,z,...rest);
            };`);
        await js("input('Enter')");
        await sleep(650);await shot('arrival');
        assert(await js("entrySamples.length>0&&entrySamples.every(([,x,y,z,cx,cy])=>x===0&&y===-45&&z===0&&cx===game.x&&cy===game.y)"));
        await sleep(2400);await shot('start');
        assert(await js("game.state==='idle'&&game.number===1"));
        await js("orbit.yaw=-.73;orbit.pitch=TOP");
        await shot('overhead');
        await js("orbit.pitch=0;orbit.yaw=1.6");
        await shot('side');
        await js("faceFront();draws.length=0;game.holdJump=true;game.move('jump')");
        await sleep(3540);await shot('land-goal');
        assert(await js("game.state==='win'&&draws.includes(393)&&draws.includes(394)"));
        await sleep(490);await shot('ascending');
        await sleep(4800);await shot('second');
        assert(await js("mode==='transition'&&transition.number===2"));
        for(let i=0;i<48&&await js("mode==='transition'");i++)await sleep(250);
        assert(await js("mode==='play'&&game.number===2&&game.state==='enter'"));
        await shot('next-entry');
        assert(await js("entrySamples.some(([number,x,y,z])=>number===2&&x===0&&y===-45&&z===0)"));
        await js("entrySamples.length=0;orbit.pitch=TOP;orbit.yaw=.7;input('KeyN')");
        await shot('restart-entry');
        assert(await js("entrySamples.length>0&&entrySamples.every(([,x,y,z])=>x===0&&y===-45&&z===0)&&orbit.pitch===TOP&&orbit.yaw===.7"));
        await js("entrySamples.length=0;game.finish(false)");
        await shot('retry-entry');
        assert(await js("entrySamples.length>0&&entrySamples.every(([,x,y,z])=>x===0&&y===-45&&z===0)&&orbit.pitch===TOP&&orbit.yaw===.7"));
        await js("play(1);game.tick=()=>{};game.items.clear();game.items.set('5,1',{x:5,y:1,type:'kity',age:0,phase:0,state:'ready'});game.move('bark')");
        for(const [delta,label] of [[9,'cat-alert'],[7,'cat-crouch'],[2,'cat-launch'],[1,'cat-tail'],[1,'cat-gone']]){
            await js("Puzzle.prototype.tick.call(game,FRAME*"+delta+")");
            await shot(label);
        }
        assert(await js("game.items.size===0"));
        // Inspect meshes on late levels in this test page only.
        await js('highest=levelCount');
        for(const [type,label] of [['dflt','devices'],['matc','matches'],['batt','battery'],['kity','cat'],['bhiv','hive'],['porc','porcupine'],['fire','fire']]){
            await js(`(()=>{
              const level=GAMEDATA.levels.findIndex(l=>l.extras.some(o=>o[2]==='${type}'));
              play(level+1);orbit.pitch=TOP;game.tick=()=>{};
              const o=[...game.items.values()].find(o=>o.type==='${type}');
              game.camera=[o.x,o.y];
            })()`);
            await shot('overhead-'+label);
        }
        await js("play(87);game.finish(true);elapsed=1.44");
        await shot('finish');
        assert(await js("mode==='page'&&slide===503&&draws.includes(455)"));
        await js("elapsed=(rules.winHold+rules.winPause)*FRAME");
        await js("new Promise(r=>requestAnimationFrame(()=>r(true)))");
        assert(await js("mode==='page'&&slide>=503&&slide<=505"));
        await js("input('Space')");
        assert(await js("mode==='menu'"));
        await js("menu();");await screen(640,480);await sleep(450);await shot('menu-small');
        assert(await js("scene.gl.getError()===0&&mode==='menu'"));
        console.log('Menu pop, F1–F7, intro, level change, dog, kitten and overhead views OK');
        return;
    }
    if(process.argv.includes('pace')){
        const assert=require('node:assert/strict');
        await js("play(1);audio.unlock()");
        await sleep(1300);
        const result=await js(`new Promise(resolve=>{
          const start=performance.now(),land=game.land;
          let frames=0,worst=0,last=start;
          const hops=[];
          game.land=function(){
             land.call(this);hops.push(+(game.clock-at).toFixed(3));
             if(hops.length===3)setTimeout(()=>window.dispatchEvent(new KeyboardEvent('keyup',{code:'ArrowUp'})),130);
          };
          window.dispatchEvent(new KeyboardEvent('keydown',{code:'ArrowUp'}));
          const at=game.clock;
          function measure(now){
              now=performance.now();
              frames++;worst=Math.max(worst,now-last);last=now;
              if(now-start<3200)requestAnimationFrame(measure);
              else resolve({hops,delta:game.clock-at,real:(now-start)/1000,frames,worst,x:game.x,
                state:game.state,triangles:scene.triangles,width:world.width,gl:scene.gl.getError(),audio:audio.source?.buffer.numberOfChannels});
          }
          requestAnimationFrame(measure);
        })`);
        console.log(result);
        assert.deepEqual(result.hops,[.66,1.122,1.584,2.046]);
        assert.equal(result.state,'idle');assert.equal(result.x,2);assert.equal(result.gl,0);
        assert(Math.abs(result.real-result.delta)<.4);
        await shot('pace');
        const tracks=await js(`(async()=>{
            const checked=[];
            for(const k of Object.keys(MUSIC)){
                await audio.music(k);
                const b=audio.source.buffer;
                checked.push([k,b.duration.toFixed(2),b.numberOfChannels,audio.source.loop]);
            }
            return checked;
        })()`);
        console.log('Decoded',tracks);
        assert(tracks.length===7&&tracks.every(([k,d,n,loop])=>d>5&&n===2&&loop===k.startsWith('balloon')));
        return;
    }
    if(soundTest){
        const assert=require('node:assert/strict');
        const click=async selector=>{
            const [x,y]=await js(`(()=>{const r=document.querySelector('${selector}').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`);
            for(const type of ['mousePressed','mouseReleased'])await send('Input.dispatchMouseEvent',{type,x,y,button:'left',buttons:type==='mouseReleased'?0:1,clickCount:1});
        };
        const key=async code=>{for(const type of ['keyDown','keyUp'])await send('Input.dispatchKeyEvent',{type,code,key:code});};
        const status=()=>js("[audio.channels.music.on,audio.channels.effects.on,audio.channels.music.volume,audio.channels.effects.volume]");
        const meter=async()=>{
            await js("peaks=[0,0]");
            await sleep(600);
            return js("peaks");
        };
        await js("localStorage.removeItem('pop3d.audio')");
        await send('Page.reload',{ignoreCache:true});
        await sleep(450);
        for(let i=0;i<80;i++){if(await js("typeof mode==='string' && mode==='menu'"))break;await sleep(175);}
        console.log('Initial',await js("[mode,location.protocol,sky.hidden,!!audio.ctx]"));
        await sleep(600);await shot('audio-menu');
        await click('#start [data-menu=sound]');
        await sleep(1100); // Let the menu's balloon pop finish before measuring silence.
        assert(await js("mixing && audio.running && !sky.hidden"));
        await js(`window.peaks=[0,0];
            window.meters=Object.values(audio.outputs).map(node=>{
                const meter=audio.ctx.createAnalyser();
                node.connect(meter);return meter;
            });
            setInterval(()=>meters.forEach((meter,i)=>{
                const data=new Float32Array(meter.fftSize);meter.getFloatTimeDomainData(data);
                for(const v of data)peaks[i]=Math.max(peaks[i],Math.abs(v));
            }),25)`);
        const pre=await meter();console.log('After menu click',pre,await js("Promise.all([audio.ctx.currentTime,audio.samples.ballpop.then(b=>b.duration)])"));
        const settled=await meter();
        console.log('After the pop',settled);
        assert(pre[0]>0 && settled[1]===0);
        await shot('mixer');
        await click('#music button');await sleep(300);
        assert.deepEqual(await meter(),[0,0]);
        await click('#effectsLevel');await sleep(350);
        const bark=await js('peaks');
        console.log('Only bark',bark,await status());assert(bark[0]===0&&bark[1]>0);
        await click('#effects button');await click('#musicLevel');
        await sleep(800);await shot('mixer-muted');
        const music=await meter();console.log('Only music',music,await status());assert(music[0]>0&&music[1]===0);
        assert.deepEqual(await status(),[true,false,50,50]);
        await key('Escape');
        for(let i=0;i<60&&await js("audio.track==='introtag'");i++)await sleep(200);
        await sleep(500);
        assert(await js("audio.track==='balloon0' && mode==='menu'"));
        assert((await meter())[0]>0);
        await click('#start [data-menu=play]');await sleep(800);
        await key('Enter');await sleep(3300);
        assert(await js("mode==='play' && game.number===1 && !sky.hidden"));
        const gameMusic=await meter();console.log('Level music',gameMusic);
        assert(gameMusic[0]>0&&gameMusic[1]===0);
        await click('#volume');const pause=await js('game.clock');
        await sleep(500);assert(await js('mixing'));assert.equal(await js('game.clock'),pause);
        await click('#mixBack');assert(await js("!mixing && mode==='play'"));
        await click('#volume');assert(await js('mixing'));await key('Escape');
        assert(await js("!mixing && document.activeElement!==$('volume')"));
        await key('KeyM');await sleep(300);assert.deepEqual(await meter(),[0,0]);
        await key('KeyM');assert.deepEqual(await status(),[true,false,50,50]);
        await send('Page.reload',{ignoreCache:true});await sleep(600);
        for(let i=0;i<80;i++){if(await js("typeof mode==='string' && mode==='menu'"))break;await sleep(175);}
        assert.deepEqual(await status(),[true,false,50,50]);
        await key('KeyM');await sleep(500);assert(await js('audio.running && audio.enabled'));
        console.log("Reload and first M",await status());
        await click('#start [data-menu=sound]');await sleep(650);
        await js("document.getElementById('musicLevel').focus()");
        await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Home',code:'Home',windowsVirtualKeyCode:36});
        await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Home',code:'Home',windowsVirtualKeyCode:36});
        assert.deepEqual(await status(),[false,false,0,50]);
        await click('#music button');assert.deepEqual(await status(),[true,false,50,50]);
        console.log('Keyboard volume and previous level restored');
        await js("localStorage.removeItem('pop3d.audio')");
        return;
    }
    await js(`window.errors=[];
        for(const name of ["begin","draw","dog"]){
            const fn=scene[name].bind(scene);
            scene[name]=(...args)=>{fn(...args);const e=scene.gl.getError();if(e)errors.push([e,name,args[0],args[4]]);};
        }`);
    if(process.argv.includes('scan')){
        const scan=await js(`(()=>{
          const gl=scene.gl;gl.enable(gl.RASTERIZER_DISCARD);
          for(let id in scene.index)scene.draw(+id,0,0,0,{center:true});
          for(let n=1;n<=87;n++){let g=new Puzzle(n,audio,()=>{});g.clock=n/7;drawPuzzle(scene,g);}
          gl.disable(gl.RASTERIZER_DISCARD);
          return [errors.length,errors.slice(0,8)];
        })()`);
        console.log('Scan',scan);
        if(scan[0])throw Error('WebGL scan failed');
        await js("display('title');elapsed=1.65");await shot('title');
        await sleep(1450);
        if(!await js("mode==='menu'&&!errors.length"))throw Error("Title did not reach menu");
        return;
    }
    await sleep(900);await shot('menu');
    await js("display('title');elapsed=1");await shot('logo');await js('menu()');
    await js("document.querySelector('[data-menu=play]').click()");
    await sleep(2200);await shot('level-number');await js("input('Enter')");await sleep(2900);
    await shot('start');
    const key=async code=>{await send('Input.dispatchKeyEvent',{type:'keyDown',code});await send('Input.dispatchKeyEvent',{type:'keyUp',code});};
    await key('ArrowUp');await sleep(1800);
    console.log("Jump",await js("[game.state,game.x,game.y,game.time]"));
    await js("highest=levelCount;play(3)");
    await screen(1680,720);await shot('wide');
    for(const [type,x,y] of [['mousePressed',530,400],['mouseMoved',660,340],['mouseReleased',660,340]])
        await send('Input.dispatchMouseEvent',{type,x,y,button:'left',buttons:type==='mouseReleased'?0:1,clickCount:1});
    await shot('orbit');
    await key('KeyR');
    if(await js('orbit.yaw!==0 || orbit.pitch!==0'))throw Error('reset');
    await screen(960,720);await shot('classic');
    console.log('Audio',await js('Promise.all(Object.values(audio.samples)).then(a=>[a.length,a.filter(Boolean).length,audio.ctx.state])'));
    await key('Escape');await js('play(41)');await shot('devices');
    await js('play(68)');await shot('matches');
    await js('play(5)');await shot('cat');
    await js('play(87)');await shot('last');
    await js('play(1);game.dir=1;game.move("bark");game.time=.13;game.tick=()=>{}');await shot('bark');
    await js('play(3);game.x=7;game.y=3;game.dir=3');await shot('red');
    await js('play(3);game.x=7;game.y=3;game.dir=3;orbit.yaw=-.48;orbit.pitch=.31;game.tick=()=>{}');await shot('angled');
    await js('document.getElementById("reset").click()');
    if(await js('orbit.yaw!==0 || orbit.pitch!==0'))throw Error('reset button');
    await js('page(503)');await shot('finish');
    console.log("Errors",await js("[errors.length,errors.slice(0,5)]"));
    if(await js("errors.length || mode==='error'"))throw Error("WebGL error");
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{closing=true;return send('Browser.close',{},null).catch(()=>{});});
