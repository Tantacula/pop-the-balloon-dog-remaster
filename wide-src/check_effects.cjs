// Compare the actual decoders with the original 8-bit clips on the old sample grid.
const fs=require('node:fs'),path=require('node:path');
const assert=require('node:assert/strict');
const bank=fs.readFileSync(path.resolve(__dirname,'../src/Original/media.dat'));
const names=[];
const refs=new Map();
for(let i=0,p=bank.readUInt32LE(bank.length-8);i<bank.readUInt32LE(bank.length-4);i++){
    const end=bank.indexOf(0,p+12);
    if(bank.readUInt16LE(p+2)===6){
        const name=bank.toString('ascii',p+12,end);
        let q=bank.readUInt32LE(p+4)+12;
        while(bank.toString('ascii',q,q+4)!=='data')q+=8+((1+bank.readUInt32LE(q+4))&~1);
        const pcm=bank.subarray(q+8,q+8+bank.readUInt32LE(q+4));
        refs.set(name,Float32Array.from(pcm,x=>(x-128)/128));
        names.push(name);
    }
    p=end+1;
}
function verify(name,pcm,rate){
    const ref=refs.get(name),factor=rate/11025;
    function score(off,step){
        let xy=0,xx=0,yy=0;
        for(let j=0;j<ref.length;j+=step){
            const x=ref[j],y=pcm[off+Math.round(j*factor)]||0;
            xy+=x*y;xx+=x*x;yy+=y*y;
        }
        return xy/Math.sqrt(xx*yy||1);
    }
    let similarity=score(0,1),lag=0;
    if(similarity<.95){
        let best=0;
        for(let k=0;k<=Math.max(4,pcm.length-ref.length*factor+3);k++){
            const r=score(k,Math.max(1,Math.floor(ref.length/512)));
            if(r>best){best=r;lag=k;}
        }
        similarity=score(lag,1);
    }
    const extra=Math.round(pcm.length-ref.length*factor);
    if(lag>1||similarity<.95||extra>40)console.log(name,'lag',lag,'extra',extra,'r',similarity.toFixed(3));
    if(lag>1||similarity<.90||extra< -2)process.exitCode=1;
}
if(require.main===module){
    assert.equal(names.length,25);
    for(const [j,name] of names.entries()){
        const data=fs.readFileSync(path.join(__dirname,'check','win-effect-'+j+'.pcm'));
        verify(name,Float32Array.from(new Int16Array(data.buffer,data.byteOffset,data.length/2),x=>x/32768),22050);
    }
    console.log('Checked',names.length,'Windows MP3 buffers');
}
module.exports={verify};
