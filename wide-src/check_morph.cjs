const fs=require('fs'),vm=require('vm'),path=require('path');
for(const n of ['poses','scene'])vm.runInThisContext(fs.readFileSync(path.resolve(__dirname,'../HTML',n+'.js'),'utf8'),{filename:n});
async function check(){
 const rig=new DogRig(await unpack(POSES.data));
 const P=rig.points;
 const p=Object.fromEntries(rig.parts.map(part=>[part.name,part]));
 const head=p['Head and muzzle'];
 if(!p['Collar twist']||p.Neck||rig.parts.length!==14)throw Error('Incorrect dog rig');
 const ranges=[[81,88],[89,96],[97,104],[105,112],[113,128],[245,257],[341,371]];
 for(let k=0;k<4;k++)for(let [f,n] of [[129,5],[149,3],[161,21],[258,20]])ranges.push([f+k*n,f+(k+1)*n-1]);
 let min=10,max=-10,far=[],count=0;
 const spans=[];
 for(let [first,last] of ranges)for(let i=first;i<last;i++)spans.push([i,i+1]);
 for(let a=0;a<4;a++)for(let b=0;b<4;b++)if(a!==b)spans.push([275+20*a,372+a],[372+a,275+20*b]);
 let worst=0,rolls=0;
 for(let [i,j] of spans)for(let frac=0;frac<=8;frac++){
   rig.pose(i,j,frac/8);
   count++;
   const centers=[];
   for(let eye of [p['Inner eye'],p['Outer eye']]){
     const idx=eye.start*3,other=(eye.start+(eye.rings-1)*eye.sides)*3;
     const x=.5*(P[idx]+P[other]),y=.5*(P[idx+1]+P[other+1]),z=.5*(P[idx+2]+P[other+2]);
     let closest=Infinity;
     centers.push([x,y,z]);
     for(let v=head.start*3;v<(head.start+head.rings*head.sides)*3;v+=3){
         let d=(x-P[v])**2+(y-P[v+1])**2+(z-P[v+2])**2;
         closest=Math.min(closest,d);
     }
     closest=Math.sqrt(closest);
     min=Math.min(min,closest);max=Math.max(max,closest);
     if(closest>3.1)far.push([i,frac,closest.toFixed(2)]);
   }
   const [[ax,ay,az],[bx,by,bz]]=centers,dx=ax-bx,dz=az-bz,d=Math.hypot(dx,dz);
   if(rig.rolling){
     // Only airborne turnovers roll around the muzzle's axis. Symmetry
     // is in the tilted plane of the head, not the board, for these instants.
     if(i<161||i>244||Math.hypot(d,ay-by)<3.5)throw Error('Incorrect roll '+[i,j,frac]);
     rolls++;
     continue;
   }
   if(d<3.5||Math.abs(ay-by)>.025)throw Error('Eye spacing '+[i,j,frac,d,ay-by]);
   for(let r=0;r<head.rings;r++){
      const a=3*(head.start+r*head.sides),b=a+3*head.sides/2;
      const error=Math.abs((P[a]+P[b]-ax-bx)*dx+(P[a+2]+P[b+2]-az-bz)*dz)/(2*d);
      worst=Math.max(error,worst);
   }
 }
 console.log('Largest overhead deviation from eye midpoint',worst,'rolling samples',rolls);
 if(worst>.04)throw Error('Asymmetric muzzle');
 console.log('Samples',count,'eye to head surface',min,max,far.length,far.slice(0,10));
 if(far.length)process.exitCode=1;
}
check();
