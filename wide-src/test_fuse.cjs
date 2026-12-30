// Render the live WebGL model in a quiet test profile. The optional bake uses
// the same pose for every simulation tick of the Windows lit_ animation.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
module.exports=async({js,sleep,screen,out})=>{
    await screen(1280,720);
    await js('window.requestAnimationFrame=()=>0');
    await sleep(100);
    const result=await js('('+function(){
        const gl=scene.gl,canvas=gl.canvas,tip=scene.fuseTip;
        const strip=document.createElement('canvas'),p=strip.getContext('2d');
        strip.width=1200;strip.height=580;
        p.fillStyle='#06101e';p.fillRect(0,0,strip.width,strip.height);
        const test=new Puzzle(1,{play(){}},()=>{},false,{
            level:LevelFile.parse('POP! 1\ns 7 1 2\ng 2 0 fire\ng 3 0 fire\ne 1 1\n')
        });
        const [a,b]=test.items.values();
        const burns=()=>{
            const values=[];
            drawPuzzle({project(){return [0,0]},w:1280,h:720,dog(){},
                draw(id,x,y,z,opt){if(opt.burn!==undefined)values.push(opt.burn);}},test);
            return values;
        };
        test.ignite(a);
        const waiting=burns();
        a.age=0;test.ignite(b);b.age=-10*FRAME;
        const checks=[];
        for(let i=0;i<rules.fuse;i++){
            const actual=burns();
            if(Math.abs(actual[0]-i/rules.fuse)>1e-6||actual.length!==(i<10?1:2)||
                i>=10&&Math.abs(actual[1]-(i-10)/rules.fuse)>1e-6)checks.push([i,actual]);
            test.tick(FRAME);
        }
        const view=(w,h,scale)=>{
            canvas.width=w;canvas.height=h;gl.viewport(0,0,w,h);
            gl.uniform2f(scene.U.screen,2*scale/w,-2*scale/h);
        };
        view(200,206,2.4);
        const samples=[-1,0,18,37,56,74];
        for(let row=0;row<3;row++)for(const [col,i] of samples.entries()){
            scene.begin();
            if(row){
                scene.rotation=boardRotation(row===1?0:.9,row===1?0:TOP);
                gl.uniformMatrix3fv(scene.U.camera,false,scene.rotation);
            }
            scene.draw(i<0?385:386,0,35,0,{anchor:true,burn:i<0?undefined:i/rules.fuse});
            p.drawImage(canvas,200*col,row===2?365:206*row);
            if(!row){
                p.font='17px Segoe UI';p.textAlign='center';p.fillStyle='#c9dffb';
                const left=((rules.fuse-i)*FRAME).toFixed(1).replace('.',',');
                p.fillText(i<0?'До поджига':i===74?'< 0,1 с':left+' с',100+200*col,555);
            }
        }
        // Same sprite coordinates and 3x supersampling as the Win atlas.
        const w=102,h=249;
        view(w,h,3);
        window.fusePixels=i=>{
            scene.begin();
            scene.draw(386,95.5-74-w/6,107-25-h/6,0,{anchor:true,burn:i/rules.fuse});
            const bytes=new Uint8Array(w*h*4);
            gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,bytes);
            let s='';
            for(let j=0;j<bytes.length;j+=8192)s+=String.fromCharCode(...bytes.subarray(j,j+8192));
            return btoa(s);
        };
        return {ticks:rules.fuse,waiting,checks,after:[a.state,b.state],error:gl.getError(),w,h,
            path:Array.from({length:76},(_,i)=>tip(i/75)),preview:strip.toDataURL()};
    }+')()');
    const {w,h,ticks}=result;
    fs.writeFileSync(path.join(out,'fuse.png'),Buffer.from(result.preview.split(',')[1],'base64'));
    assert.equal(result.error,0);assert.equal(ticks,75);
    assert.deepEqual(result.waiting,[]);assert.deepEqual(result.checks,[]);
    assert.deepEqual(result.after,['explode','burn']);
    for(let i=1;i<=ticks;i++)assert(result.path[i][1]>result.path[i-1][1]);
    console.log('Two independent fuses, ignition delay, 75 ticks, three camera angles OK');
    if(!process.argv.includes('bake'))return;
    const table=Buffer.alloc(ticks*32),blocks=[table];
    let offset=table.length;
    for(let i=0;i<ticks;i++){
        const rgba=Buffer.from(await js('fusePixels('+i+')'),'base64');
        assert.equal(rgba.length,w*h*4);
        const words=[];
        let run=-1;
        for(let j=0;j<w*h;j++){
            const k=4*((h-1-Math.floor(j/w))*w+j%w),alpha=rgba[k+3];
            if(!alpha){run=-1;continue;}
            if(run<0){words.push(j,0);run=words.length-1;}
            words[run]++;
            words.push((alpha<<24)|(rgba[k]<<16)|(rgba[k+1]<<8)|rgba[k+2]);
        }
        assert(words.length>3000);
        const block=Buffer.from(new Uint32Array(words).buffer);
        [0,offset,block.length,520+i,74,25,w,h].forEach((v,j)=>table.writeUInt32LE(v,32*i+4*j));
        blocks.push(block);offset+=block.length;
    }
    fs.writeFileSync(path.join(__dirname,'fuse.bin'),Buffer.concat(blocks));
    console.log('Baked',ticks,'HD frames for PopWide,',offset,'bytes');
};
