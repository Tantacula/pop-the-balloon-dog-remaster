// Static inspection of the original sprites, game camera and side view.
// Render the in-game geometry without changing any player saves or preferences.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
module.exports=async({send,js,sleep,screen,out})=>{
    await screen(1280,990);
    await js('window.requestAnimationFrame=()=>0');
    await sleep(130);
    await js('('+async function(){
        const g=scene.gl,canvas=g.canvas,ctx=document.createElement('canvas');
        ctx.width=1280;ctx.height=990;
        const p=ctx.getContext('2d');
        ctx.style.cssText='position:fixed;inset:0;z-index:10000;background:#09101c;width:1280px;height:990px';
        document.body.append(ctx);
        window.contactSheet=ctx;
        const original={};
        for(const id of [275,295,315,335,376]){
            const image=new Image();
            image.src='../wide-src/check/original/'+id+'.png';
            await image.decode();original[id]=image;
        }
        window.bladeImages=[];
        for(let i=483;i<=492;i++){
            const image=new Image();
            image.src='../wide-src/check/original/'+i+'.png';
            await image.decode();window.bladeImages.push(image);
        }
        canvas.width=320;canvas.height=320;g.viewport(0,0,320,320);
        g.uniform2f(scene.U.screen,2/210,-2/210);
        const project=scene.project.bind(scene);
        scene.project=(...args)=>{
            const [x,y,z]=project(...args);
            return [x-15*scene.lift,y-71*scene.lift+47,z];
        };
        p.fillStyle='#ffbf59';p.font='bold 17px Segoe UI';
        for(let i=0;i<4;i++){
            const x=320*i,dir=[0,2,3,1][i],id=275+20*i;
            const game=new Puzzle(1,{play(){}},()=>{},false,{level:{tiles:[[0,0,'s']],extras:[],start:[0,0,dir]}});
            p.save();p.imageSmoothingEnabled=false;
            p.translate(x+160,230);p.scale(320/210,320/210);
            for(const k of [376,id]){
                const [u,v]=GAMEDATA.offset[k];
                p.drawImage(original[k],u-160.5,v-187);
            }
            p.restore();
            p.fillText('Оригинал · '+id,x+13,22);
            for(const [row,yaw] of [[1,0],[2,1.58]]){
                scene.begin(yaw,0,true);drawPuzzle(scene,game);
                p.drawImage(canvas,x,row*330+10);
                p.fillText(row===1?'3D · игровой вид':'3D · поворот на 90°',x+13,row*330+22);
            }
        }
        const test=new Puzzle(5,{play(){}},()=>{});
        test.move('jump');test.holdJump=true;test.tick(36*FRAME);
        scene.begin(0,0,true);drawPuzzle(scene,test);
        if(test.state!=='attack'||test.items.get('7,1').state!=='attack')throw Error('Level 5 cat');
    }.toString()+')()');
    async function shot(name){
        const {data}=await send('Page.captureScreenshot',{format:'png'});
        fs.writeFileSync(path.join(out,'web-'+name+'.png'),Buffer.from(data,'base64'));
        assert.equal(await js("scene.gl.getError()"),0);
    }
    await shot('paw-contact');
    await screen(1280,610);
    await js('('+function(){
        const ctx=window.contactSheet,g=scene.gl,canvas=g.canvas,p=ctx.getContext('2d');
        ctx.height=610;ctx.style.height='610px';
        canvas.width=256;canvas.height=144;g.viewport(0,0,256,144);
        g.uniform2f(scene.U.screen,2/133,-2/75);
        scene.project=()=>[0,0,0];
        p.fillStyle='#ffbf59';p.font='bold 15px Segoe UI';
        p.imageSmoothingEnabled=false;
        for(let i=0;i<10;i++){
            const x=i%5*256,y=305*Math.floor(i/5);
            p.drawImage(window.bladeImages[i],x-50,y-63,384,276);
            scene.begin(0,0,true);
            scene.draw(483,0,0,0,{matrix:sawRotation(i),center:true});
            p.drawImage(canvas,x,y+146);
            p.fillText('Оригинал · '+(483+i),x+10,y+19);
            p.fillText('3D',x+10,y+164);
        }
    }.toString()+')()');
    await shot('blade-tilt');
    console.log('Original sprite positions, four dog directions, level 5 attack and ten WebGL saw angles OK');
};
