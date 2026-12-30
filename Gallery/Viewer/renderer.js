"use strict";
// Classic local scripts work with file://, including in browsers that block
// fetch() to adjacent files. Decode only bundles used by the selected clip.
const PopStage=(()=>{
const waiting=new Map();
globalThis.popGeometry=(name,data)=>waiting.get(name)?.(data);
async function decode(name){
    const data=await new Promise((resolve,reject)=>{
        const script=document.createElement('script');
        waiting.set(name,resolve);
        script.onload=()=>{waiting.delete(name);script.remove();};
        script.onerror=()=>{
            waiting.delete(name);script.remove();
            reject(Error('Не найден файл Viewer/Geometry/'+name+'.js'));
        };
        script.src='Viewer/Geometry/'+name+'.js';
        document.head.append(script);
    });
    const bytes=Uint8Array.fromBase64?Uint8Array.fromBase64(data):Uint8Array.from(atob(data),c=>c.charCodeAt(0));
    const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    const buf=await new Response(stream).arrayBuffer(),size=new DataView(buf).getUint32(0,true);
    const meta=JSON.parse(new TextDecoder().decode(new Uint8Array(buf,4,size)));
    return {...meta,raw:new Uint8Array(buf,4+size)};
}
const vert=`#version 300 es
layout(location=0) in vec3 pos;
layout(location=1) in vec3 surface;
uniform mat3 camera,local;
uniform vec3 center,scale;
uniform vec2 shift;
out vec3 normal,localPos;
void main(){
    vec3 v=camera*(center+local*pos);
    normal=camera*transpose(inverse(local))*surface;
    localPos=pos;
    gl_Position=vec4(v*scale+vec3(shift,0.),1.);
}`;
const frag=`#version 300 es
precision highp float;
uniform vec3 pigment;
uniform int style;
uniform bool edge;
uniform sampler2D moon;
in vec3 normal,localPos;
out vec4 color;
float spot(vec3 n,vec3 l,float power){
    float d=max(0.,dot(n,normalize(l)));
    return pow(d,power)+.19*pow(d,power*.15);
}
void main(){
    if(edge){color=vec4(.023,.055,.094,.72);return;}
    vec3 n=normalize(normal);
    if((style==4||style==11||style==13)&&n.z<0.)discard;
    bool metal=style>=6&&style<=8;
    bool latex=style>=1&&style<=5;
    float rim=1.-smoothstep(0.,.48,abs(n.z));
    vec3 c=pow(pigment,vec3(2.2));
    float a=1.;
    if(style==13){
        float k=dot(n,normalize(vec3(-.48,.76,.55)))*.5+.5;
        c=mix(vec3(.79,.117,.002),vec3(.40,.039,.001),smoothstep(.0,.27,k));
        c=mix(c,vec3(.242,.023,.001),smoothstep(.27,.46,k));
        c=mix(c,vec3(.64,.058,.001),smoothstep(.46,.60,k));
        c=mix(c,vec3(1.06,.141,.003),smoothstep(.60,.79,k));
        c=mix(c,vec3(1.28,.197,.007),smoothstep(.79,1.,k));
        float spec=spot(n,vec3(-.34,.49,.81),113.)+spot(n,vec3(.38,-.75,.55),113.);
        c=(c+rim*vec3(.55,.17,.025)+vec3(1.32,1.14,1.03)*spec)*pigment;
        a=.89+.10*min(spec+rim,1.);
    }else if(style==12){
        vec2 uv=vec2(.507,.502)+vec2(localPos.x,-localPos.y)*.427;
        c=texture(moon,uv).rgb*(.95+.34*dot(n,normalize(vec3(.42,-.72,.22))));
    }else if(style!=10){
        float k=dot(n,normalize(latex?vec3(-.74,.67,.08):vec3(-.56,.72,.52)))*.5+.5;
        float b=.17+.09*smoothstep(0.,.36,k)+.30*smoothstep(.36,.65,k)+.59*smoothstep(.65,1.,k);
        if(style==1)b=1.08-.28*smoothstep(0.,.20,k)-.64*smoothstep(.20,.495,k)+.44*smoothstep(.495,.72,k)+.45*smoothstep(.72,.935,k)+.12*smoothstep(.935,1.,k);
        if(style==2)b=1.30-.9*smoothstep(0.,.5,k)+.88*smoothstep(.5,.90,k);
        if(style==3)b=1.70-.77*smoothstep(0.,.5,k)+.87*smoothstep(.5,.90,k);
        if(style==4)b=.86-.60*smoothstep(0.,.26,k)+.20*smoothstep(.26,.49,k)+.58*smoothstep(.49,.76,k)+.36*smoothstep(.76,1.,k);
        if(style==5)b=.57-.21*smoothstep(0.,.22,k)+.19*smoothstep(.22,.44,k)+.43*smoothstep(.44,.8,k)+.37*smoothstep(.8,1.,k);
        if(style==6)b=.16+.64*smoothstep(.06,.68,-n.y)+1.08*(1.-smoothstep(.0,.09,abs(n.y+.07)));
        float p=style==4?120.:(latex?86.:(metal?72.:(style==9?39.:48.)));
        float h=style==2?.35:(style==9?.08:(style==5?.69:(latex?1.45:(metal?1.12:.30))));
        float spec=latex?spot(n,vec3(-.42,.60,.68),p)+spot(n,vec3(.47,-.71,.53),p):
                  spot(n,vec3(-.39,.53,.74),p)+.67*spot(n,vec3(.61,.16,.77),p);
        c=c*b+vec3(.51,.59,.78)*(metal?.33:.17)*rim+(style==5?vec3(1,.74,.12):vec3(1,.97,.94))*h*spec;
        if(style==11)a=.55;
        if(style==4)a=.885;
    }
    color=vec4(pow(max(vec3(0.),c),vec3(1./2.2)),a);
}`;
function program(gl){
    const p=gl.createProgram();
    for(const [kind,text] of [[gl.VERTEX_SHADER,vert],[gl.FRAGMENT_SHADER,frag]]){
        const s=gl.createShader(kind);
        gl.shaderSource(s,text);gl.compileShader(s);
        if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));
        gl.attachShader(p,s);gl.deleteShader(s);
    }
    gl.linkProgram(p);
    if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));
    gl.useProgram(p);
    return Object.fromEntries(['camera','local','center','scale','shift','pigment','style','edge'].map(k=>[k,gl.getUniformLocation(p,k)]));
}
function upload(gl,target,arr){
    const buffer=gl.createBuffer();
    gl.bindBuffer(target,buffer);
    gl.bufferData(target,arr,gl.STATIC_DRAW);
    return buffer;
}
function geometry(gl,data){
    const {raw,shapes,frames,texture}=data;
    const vertices=upload(gl,gl.ARRAY_BUFFER,raw);
    // Element buffers may not be rebound as vertex buffers in WebGL.
    const blocks=new Map();
    let length=0;
    for(const s of shapes){
        const offset=s[2],bytes=s[4]*(s[3]>65535?4:2);
        if(!blocks.has(offset)){
            blocks.set(offset,{start:length,bytes});
            length+=Math.ceil(bytes/4)*4;
        }
        s[2]=blocks.get(offset).start;
    }
    const elements=new Uint8Array(length);
    for(const [offset,b] of blocks)elements.set(raw.subarray(offset,offset+b.bytes),b.start);
    const indices=upload(gl,gl.ELEMENT_ARRAY_BUFFER,elements);
    let edges=null;
    if(texture!==undefined){
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,304,304,0,gl.RGB,gl.UNSIGNED_BYTE,raw.subarray(texture));
        gl.generateMipmap(gl.TEXTURE_2D);
    }
    return {
        vertices,indices,shapes,frames,
        lines(){
            if(!edges){
                const out=new Uint8Array(length*2);
                for(const {start,bytes} of blocks.values()){
                    const T=shapes.find(s=>s[2]===start)[3]>65535?Uint32Array:Uint16Array;
                    const original=new T(elements.buffer,start,bytes/T.BYTES_PER_ELEMENT);
                    const target=new T(out.buffer,start*2,original.length*2);
                    for(let i=0,j=0;i<original.length;i+=3){
                        const a=original[i],b=original[i+1],c=original[i+2];
                        target[j++]=a;target[j++]=b;target[j++]=b;target[j++]=c;target[j++]=c;target[j++]=a;
                    }
                }
                edges=upload(gl,gl.ELEMENT_ARRAY_BUFFER,out);
            }
            return edges;
        },
        dispose(){for(const b of [vertices,indices,edges])if(b)gl.deleteBuffer(b);}
    };
}
return class {
    constructor(canvas){
        this.canvas=canvas;
        const gl=this.gl=canvas.getContext('webgl2',{alpha:true,antialias:true});
        if(!gl)throw Error('Для просмотра моделей нужен WebGL 2. Проверьте аппаратное ускорение браузера.');
        this.u=program(gl);
        gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);
        gl.enable(gl.BLEND);
        gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
        gl.enableVertexAttribArray(0);gl.enableVertexAttribArray(1);
        gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,1,1,0,gl.RGB,gl.UNSIGNED_BYTE,new Uint8Array([0,0,0]));
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
        this.cache=new Map();
    }
    async parts(id){
        const layers=POP_MODELS.frames[id];
        const result=await Promise.all(layers.map(async ([name,source])=>{
            if(!this.cache.has(name)){
                const pending=decode(name).then(data=>geometry(this.gl,data));
                this.cache.set(name,pending);
                pending.catch(()=>this.cache.delete(name));
            }
            const batch=await this.cache.get(name);
            return batch.frames[id].map(([key,pos,matrix],i)=>{
                const shape=batch.shapes[key];
                return {batch,shape,pos,matrix,source,name:shape[7],index:i};
            });
        }));
        return result.flat();
    }
    trim(keep){
        for(const [name,pending] of this.cache)if(!keep.has(name)&&!waiting.has(name)){
            this.cache.delete(name);
            pending.then(batch=>batch.dispose(),()=>{});
        }
    }
    render(parts,view){
        const gl=this.gl,c=this.canvas,u=this.u;
        const w=c.clientWidth,h=c.clientHeight;
        if(!w||!h)return;
        const ratio=Math.min(2.5,devicePixelRatio||1,Math.sqrt(6000000/(w*h)));
        if(c.width!==Math.round(w*ratio)||c.height!==Math.round(h*ratio)){
            c.width=Math.round(w*ratio);c.height=Math.round(h*ratio);
        }
        gl.viewport(0,0,c.width,c.height);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
        const {pitch,yaw,zoom,pan,center,size,wire}=view;
        const a=Math.sin(yaw),b=Math.cos(yaw),d=Math.sin(pitch),e=Math.cos(pitch);
        const m=[b,a*d,-a*e,0,e,d,a,-b*d,b*e];
        // Keep the original framing unless rotating the bounding box would
        // push it off screen. During a spin, fit the entire turn once.
        const [x,y,z]=size,len=Math.max(x,y,z,1e-5);
        const width=view.spin?Math.hypot(x,z):x*Math.abs(b)+z*Math.abs(a);
        const depthSpan=view.spin?width:x*Math.abs(a)+z*Math.abs(b);
        const height=y*Math.abs(e)+depthSpan*Math.abs(d);
        const base=1.67*Math.min(w/Math.max(x,.45*len),h/Math.max(y,.45*len));
        const scale=zoom*Math.min(base,1.90*w/width,1.90*h/height);
        gl.uniformMatrix3fv(u.camera,false,m);
        gl.uniform3f(u.scale,scale/w,scale/h,-.8/len);
        gl.uniform2f(u.shift,2*pan[0]/w,-2*pan[1]/h);
        // Draw transparent balloons from back to front without changing
        // part order in the inspector.
        const depth=o=>o.pos[0]*m[2]+o.pos[1]*m[5]+o.pos[2]*m[8];
        const transparent=o=>[4,11,13].includes(o.shape[5]);
        const order=parts.slice().sort((x,y)=>transparent(x)-transparent(y)||depth(x)-depth(y));
        for(const edge of wire?[false,true]:[false]){
            if(wire&&!edge){gl.enable(gl.POLYGON_OFFSET_FILL);gl.polygonOffset(1,1);}
            else gl.disable(gl.POLYGON_OFFSET_FILL);
            gl.uniform1i(u.edge,edge);
            for(const {batch,shape,pos,matrix} of order){
                const [location,normal,index,count,length,style,color]=shape;
                gl.bindBuffer(gl.ARRAY_BUFFER,batch.vertices);
                gl.vertexAttribPointer(0,3,gl.SHORT,true,0,location);
                gl.vertexAttribPointer(1,3,gl.BYTE,true,0,normal);
                gl.uniform3f(u.center,pos[0]-center[0],pos[1]-center[1],pos[2]-center[2]);
                gl.uniformMatrix3fv(u.local,false,matrix);
                gl.uniform3fv(u.pigment,color);gl.uniform1i(u.style,style);
                gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,edge?batch.lines():batch.indices);
                const factor=edge?2:1;
                gl.drawElements(edge?gl.LINES:gl.TRIANGLES,length*factor,count>65535?gl.UNSIGNED_INT:gl.UNSIGNED_SHORT,index*factor);
            }
        }
    }
};
})();
