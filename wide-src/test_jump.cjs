// Render the same native key poses through all three game pipelines.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
module.exports=async({send,js,sleep,screen,out})=>{
    const layout=Object.fromEntries(fs.readFileSync(path.resolve(__dirname,'../Gallery/World/layout.tsv'),'utf8')
        .trim().split(/\r?\n/).map(line=>{const [id,,w,h,x,y,a,b]=line.split('\t');return [+id,[+x,+y,+a,+b]]}));
    await screen(1600,688);
    await js("play(1);game.tick=()=>{}");
    const stars=async()=>{
        await js("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))");
        const [x,y,cover,err]=await js('('+function(){
            const {sky,x,y}=scene.starField,r=sky.getBoundingClientRect();
            return [x,y,r.left<=.05&&r.top<=.05&&r.right>=innerWidth-.05&&r.bottom>=innerHeight-.05,scene.gl.getError()];
        }.toString()+')()');
        assert(cover&&err===0);
        return [x,y];
    };
    assert.deepEqual(await stars(),[0,0]);
    for(const [type,x,y] of [['mousePressed',350,400],['mouseMoved',535,288],['mouseReleased',535,288]])
        await send('Input.dispatchMouseEvent',{type,x,y,button:'left',buttons:type==='mouseReleased'?0:1,clickCount:1});
    assert((await stars()).every(p=>p>0));
    await js("faceFront()");
    assert.deepEqual(await stars(),[0,0]);
    await js("game.move('jump');Puzzle.prototype.tick.call(game,FRAME*11)");
    const travel=await stars();
    assert(travel.every(p=>p>0));
    await js("orbit.yaw=2*Math.PI");
    assert.deepEqual(await stars(),travel);
    await screen(1919,803);
    await js("orbit.pitch=TOP;orbit.yaw=-.48");
    assert((await stars()).every(p=>p>0));
    await screen(1600,688);
    await js("play(1);game.tick=()=>{}");
    assert.deepEqual(await stars(),[0,0]);
    console.log('Stars: drag, reset, travel, 360 degrees, ultrawide and overhead coverage OK');
    await js('window.requestAnimationFrame=()=>0');
    await sleep(120);
    await js('('+function(){
        const gl=scene.gl,canvas=gl.canvas,sheet=document.createElement('canvas');
        sheet.width=1600;sheet.height=688;
        sheet.style.cssText='position:fixed;inset:0;z-index:10000;background:#0b0f18;width:1600px;height:688px';
        document.body.append(sheet);
        const p=sheet.getContext('2d');
        const project=scene.project.bind(scene);
        scene.project=(...xyz)=>{
            const [x,y,z]=project(...xyz);
            return [x-15*scene.lift,y+22*scene.lift,z];
        };
        canvas.width=160;canvas.height=146;gl.viewport(0,0,160,146);
        gl.uniform2f(scene.U.screen,2/160,-2/146);
        const load=async path=>{const i=new Image();i.src=path;await i.decode();return i;};
        window.sampleJump=async function(dir,box){
            p.clearRect(0,0,sheet.width,sheet.height);
            p.font='bold 14px Segoe UI';p.fillStyle='#ffbf59';
            const names=['Оригинал','PopWide','3D · игровой вид','3D · вид сверху'];
            for(let r=0;r<4;r++)p.fillText(names[r],10,17+r*172);
            const dog=new Puzzle(1,{play(){}},()=>{});
            dog.dir=[0,2,3,1][dir];dog.move('jump');
            for(const [j,k] of [0,2,4,5,6,7,8,9,10,14].entries()){
                const id=258+20*dir+k,x=j*160,[a,b,w,h]=box[id];
                const original=await load('../wide-src/check/original/'+id+'.png');
                const hd=await load('../Gallery/World/Frames/'+id+'.png');
                p.fillText(String(id),x+123,17);
                p.drawImage(original,x-20,25);
                p.drawImage(hd,x-20+a-1,197+b-1,w+2,h+2);
                for(const row of [2,3]){
                    scene.begin(0,row===2?0:TOP,true);
                    dog.set(k<10?'jump':'contact');
                    dog.time=(k>=10?k-10:dog.dir%2&&k>=8?k===8?7.5:k-1:k)*FRAME;
                    const [i,next,t]=dog.pose();
                    if(i!==id)throw Error([id,i]);
                    scene.dog(i,next,t,0,-45,0,1,true,k<4?1-k/4:k>=10?1:0);
                    p.drawImage(canvas,x,25+172*row);
                }
            }
            return gl.getError();
        };
    }.toString()+')()');
    for(let d=0;d<4;d++){
        assert.equal(await js('sampleJump('+d+','+JSON.stringify(layout)+')'),0);
        const {data}=await send('Page.captureScreenshot',{format:'png'});
        fs.writeFileSync(path.join(out,'jump-'+(258+20*d)+(process.argv.includes('before')?'-before':'')+'.png'),Buffer.from(data,'base64'));
    }
    console.log('Four native jump sequences and both WebGL camera angles OK');
};
