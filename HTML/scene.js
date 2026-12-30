"use strict";
const lerp=(a,b,t)=>a+(b-a)*t, clamp=(t,l=0,h=1)=>Math.min(h,Math.max(l,t));
const ease=t=>t*t*(3-2*t);
function binary(s){
    if(Uint8Array.fromBase64)return Uint8Array.fromBase64(s);
    const raw=atob(s),bytes=new Uint8Array(raw.length);
    for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
    return bytes;
}
async function unpack(data){
    const stream=new Blob([binary(data)]).stream().pipeThrough(new DecompressionStream("gzip"));
    const bytes=new Uint8Array(await new Response(stream).arrayBuffer());
    if(typeof MESHES==='undefined'||data!==MESHES.data||MESHES.packing!==1)return bytes;
    const raw=new Uint8Array(bytes.length),seen=new Set();
    for(const entry of Object.values({...MESHES.index,...MESHES.bees})){
        for(const [offset,stride] of [[0,14],[2,2]]){
            const start=entry[offset],count=entry[offset+1];
            if(seen.has(start))continue;
            seen.add(start);
            let k=start;
            for(let col=0;col<stride;col++){
                let value=0;
                for(let j=0,p=start+col;j<count;j++,p+=stride)raw[p]=value+=bytes[k++];
            }
        }
    }
    return raw;
}
// The centerline comes from the evaluated Fuse rings in Firecracker.blend.
function makeFusePath(){
    const points=MESHES.fuse,distance=[];
    let length=0;
    for(let i=0;i<points.length;i++){
        const center=points[i],prev=points[i-1];
        if(prev)length+=Math.hypot(...center.map((v,k)=>v-prev[k]));
        distance.push(length);
    }
    // The bottom of the cord is embedded in the blue crimp.
    const buried=1.2;
    return function tip(burn){
        const d=lerp(length,buried,burn);
        let i=1;
        while(i<points.length-1&&distance[i]<d)i++;
        const u=(d-distance[i-1])/(distance[i]-distance[i-1]);
        return points[i-1].map((v,k)=>lerp(v,points[i][k],u));
    };
}
const VS=`#version 300 es
layout(location=0) in vec3 point;
layout(location=1) in vec3 normal;
layout(location=2) in vec3 pigment;
layout(location=3) in float kind;
layout(location=4) in vec3 pointB;
layout(location=5) in vec3 normalB;
uniform vec3 center,stretch,tint;
uniform mat3 camera,local;
uniform vec2 screen;
uniform float morph;
uniform vec3 fuseEnd;
uniform vec4 wick;
uniform vec3 strikeEnd,strikeShift;
out vec3 N,C;
flat out int style;
void main(){
    vec3 p=mix(point,pointB,morph)/48.;
    style=int(kind+.5);
    C=tint.r<0.?pigment:tint;
    if(wick.w>0.){
        if(style==10){
            // The light radiates from the moving 3D tip. Keep the small
            // star visible even when looking straight down the casing.
            float t=wick.w-1.;
            vec3 ray=p-fuseEnd;
            float a=4.*t+.36*sin(123.*t);
            ray.xy=mat2(cos(a),sin(a),-sin(a),cos(a))*ray.xy;
            ray.xy*=.67+.12*sin(144.*t)+.08*cos(227.*t);
            ray.z+=1.2;
            p=wick.xyz+transpose(camera*local)*ray;
            float hot=smoothstep(.35,.95,t);
            if(C.b<.9)C=mix(vec3(1.,.85,.17),vec3(1.,.22,.04),hot);
        }else if(p.y<wick.y){
            // Collapse only the spent end of the cord into the glowing tip.
            p=wick.xyz;
        }
    }
    // Let the last stretch of a bolt follow its balloon as it bobs.
    // Both terminals and all branches near the battery stay fixed.
    if(style==10)p+=strikeShift*(1.-smoothstep(8.,104.,distance(p,strikeEnd)));
    vec3 surfaceNormal=mix(normal,normalB,morph);
    if(style>=16 && style<=21){
        // Keep the ink from Balloons.blend readable when orbiting. Rotate
        // the arrow and its matching latex boundary together on the ellipsoid.
        vec3 view=transpose(camera*local)*vec3(0,0,1);
        vec3 from=style==21?vec3(0,0,1):normalize(vec3(0,-.87,.49));
        vec3 to=style==21?normalize(view+from*.23):normalize(vec3(0,-1,0)+view*max(0.,.61+.82*view.y+1.15*max(0.,view.y)));
        vec3 axis=cross(from,to);
        float c=dot(from,to);
        if(c<-.9999){axis=vec3(0,1,0);}
        vec3 radii=vec3(43,51,43),offset=vec3(0,1.875,0);
        vec3 q=(p+offset)/radii;
        if(c<-.9999)q=2.*axis*dot(axis,q)-q;
        else q+=cross(axis,q)+cross(axis,cross(axis,q))/(1.+c);
        p=q*radii-offset;
        surfaceNormal=normalize(q/radii);
    }
    gl_Position=vec4((center+camera*local*(stretch*p))*vec3(screen,-1./16000.),1.);
    N=camera*local*(surfaceNormal/stretch);
}`;
const FS=`#version 300 es
precision highp float;
in vec3 N,C;
uniform mat3 camera;
flat in int style;
uniform float alpha;
uniform sampler2D lunar;
out vec4 outColor;
float spot(vec3 n,vec3 v,float sharp){
    float d=max(dot(n,normalize(v)),0.);
    return pow(d,sharp)+.19*pow(d,sharp*.15);
}
void main(){
    vec3 n=normalize(N);
    bool dog=style==13;
    if(dog && n.z < 0.)discard;
    bool printed=style>=14 && style<=19;
    bool latex=(style>=1 && style<=5)||printed;
    bool metal=style>=6 && style<=8;
    float rim=(1.-smoothstep(.0,.48,abs(n.z)));
    vec3 base=pow(C,vec3(2.2));
    vec3 col;
    float a=alpha;
    if(dog){
        float k=dot(n,normalize(vec3(-.48,-.76,.55)))*.5+.5;
        col=mix(vec3(.79,.117,.002),vec3(.40,.039,.001),smoothstep(.0,.27,k));
        col=mix(col,vec3(.242,.023,.001),smoothstep(.27,.46,k));
        col=mix(col,vec3(.64,.058,.001),smoothstep(.46,.60,k));
        col=mix(col,vec3(1.06,.141,.003),smoothstep(.60,.79,k));
        col=mix(col,vec3(1.28,.197,.007),smoothstep(.79,1.,k));
        float highlight=spot(n,vec3(-.34,-.49,.81),113.)+spot(n,vec3(.38,.75,.55),113.);
        col=(col+rim*vec3(.55,.17,.025)+vec3(1.32,1.14,1.03)*highlight)*C;
        a*=.89+.10*min(highlight+rim,1.);
    }else if(style==12){
        vec2 uv=vec2(.507,.502)+n.xy*.427;
        col=texture(lunar,uv).rgb*(.95+.34*dot(n,normalize(vec3(.42,.72,.22))));
    }else if(style==10){
        col=base;
    }else{
        float k=dot(n,normalize(latex?vec3(-.74,-.67,.08):vec3(-.56,-.72,.52)))*.5+.5;
        float b=.17+.09*smoothstep(.0,.36,k)+.30*smoothstep(.36,.65,k)+.59*smoothstep(.65,1.,k);
        if(style==1||printed)b=1.08-.28*smoothstep(.0,.2,k)-.64*smoothstep(.2,.495,k)+.44*smoothstep(.495,.72,k)+.45*smoothstep(.72,.935,k)+.12*smoothstep(.935,1.,k);
        if(style==2)b=1.30-.9*smoothstep(.0,.5,k)+.88*smoothstep(.5,.9,k);
        if(style==3||style==15)b=1.70-.77*smoothstep(.0,.5,k)+.87*smoothstep(.5,.9,k);
        if(style==4)b=.86-.60*smoothstep(.0,.26,k)+.2*smoothstep(.26,.49,k)+.58*smoothstep(.49,.76,k)+.36*smoothstep(.76,1.,k);
        if(style==5)b=.36+.92*k;
        if(style==6)b=.16+.64*smoothstep(.06,.68,-n.y)+1.08*(1.-smoothstep(.0,.09,abs(n.y-.07)));
        float p=style==4?120.:(latex?86.:(metal?72.:48.));
        float h=style==2?.35:(style==9?.08:(style==5?.69:(latex?1.45:(metal?1.12:.30))));
        float spec=latex?spot(n,vec3(-.42,-.60,.68),p)+spot(n,vec3(.47,.71,.53),p):
             spot(n,vec3(-.39,-.53,.74),p)+.67*spot(n,vec3(.61,-.16,.77),p);
        col=base*b+vec3(.51,.59,.78)*(metal?.33:.17)*rim+vec3(1,.97,.94)*h*spec;
        if(style==20||style==21)col=base*(.65+.65*k)+.20*spec;
    }
    outColor=vec4(pow(max(vec3(0),col),vec3(1./2.2)),a);
}`;

// The horizontal anchor follows all four paws. Preserve the authored
// vertical movement during jumps, tumbling and transport.
function dogPivot(id,next,t){
    const u=POSES.pivots[id],v=POSES.pivots[next];
    const base=(i,p)=>i>=129&&i<=148?154-GAMEDATA.offset[i][1]:
        i>=149&&i<275||i>=278&&i<338&&(i-278)%20<17?147-GAMEDATA.offset[i][1]:p[1];
    return [lerp(u[0],v[0],t),lerp(base(id,u),base(next,v),t),lerp(u[2],v[2],t)];
}
function pawOnBalloon(name,id){
    // The front paw reaches up while sitting down, and only the rear
    // scratching paw leaves the balloon during the repeating scratch.
    if(name==='Front paw A'&&id>=347&&id<=349)return 0;
    if(name==='Hind paw B'&&id>=361&&id<=365)return 0;
    return 1;
}

// Reconstruct the same surface rings as the Blender rig. Only one pose is on the GPU.
class DogRig {
    constructor(raw){
        this.values=new Int16Array(raw.buffer);
        this.lookup=new Map();
        let indices=[],vertices=0,offset=0;
        this.parts=POSES.parts.map(([name,rings,sides,shade,loop])=>{
            const start=vertices,angles=[];
            for(let s=0;s<sides;s++)angles.push([Math.cos(s*2*Math.PI/sides),Math.sin(s*2*Math.PI/sides)]);
            for(let r=0;r<rings-1+loop;r++)for(let s=0;s<sides;s++){
                const v=(i,j)=>start+(i%rings)*sides+j%sides;
                indices.push(v(r,s),v(r,s+1),v(r+1,s),v(r+1,s),v(r,s+1),v(r+1,s+1));
            }
            const pos=offset;
            offset+=9*rings;vertices+=rings*sides;
            return {name,rings,sides,shade,loop,start,pos,angles,
                face:name==='Head and muzzle'||name.endsWith(' eye'),paw:name.includes(' paw ')};
        });
        POSES.ids.forEach((id,j)=>this.lookup.set(id,j*offset));
        this.muzzle=this.parts.find(p=>p.name==='Head and muzzle');
        this.eyes=this.parts.filter(p=>p.name.endsWith(' eye'));
        for(const eye of this.eyes)eye.adjust=new Float32Array(3);
        // The eye line lies between profile rings 7 and 8. During a
        // somersault it can cross from the upper to the lower meridian.
        this.faceSections=new Map();
        for(const [id,index] of this.lookup){
            const j=index+this.muzzle.pos+7*9;
            const section=Array.from({length:9},(_,k)=>lerp(this.values[j+k],this.values[j+9+k],.185));
            const centers=this.eyes.map(({pos,rings})=>[0,1,2].map(k=>
                .5*(this.values[index+pos+k]+this.values[index+pos+9*(rings-1)+k])));
            const sign=Math.sign([0,1,2].reduce((sum,k)=>sum+(centers[0][k]-section[k])*section[k+6],0));
            this.faceSections.set(id,{section,centers,sign});
        }
        this.indices=new Uint16Array(indices);
        this.bytes=new Uint8Array(vertices*14);
        this.xyz=new Int16Array(this.bytes.buffer);
        this.points=new Float32Array(vertices*3);
        this.coords=new Float32Array(9);
        for(let {start,rings,sides,shade} of this.parts)for(let k=start;k<start+rings*sides;k++){
            this.bytes.fill(Math.round(255*shade),14*k+9,14*k+12);
            this.bytes[14*k+12]=13;
        }
    }
    rollEyes(id,next,t){
        const a=this.faceSections.get(id),b=this.faceSections.get(next);
        this.rolling=a.sign!==b.sign&&t>0&&t<1;
        if(!this.rolling)return;
        // Follow a half circle on the interpolated cross section. The
        // two identical spheres trade sides when the head turns over.
        for(let i=0;i<2;i++){
            const phi=Math.PI*t+(i===0?-.445:.445);
            const x=-Math.sin(phi),y=a.sign*Math.cos(phi);
            const value=k=>lerp(a.section[k],b.section[k],t);
            for(let k=0;k<3;k++){
                const target=value(k)+1.01*(x*value(k+3)+y*value(k+6));
                this.eyes[i].adjust[k]=(target-lerp(a.centers[i][k],b.centers[i][k],t))/64;
            }
        }
    }
    // The sprite can overlap the edge of a balloon without actually resting
    // on it in 3D. Move the end in over the crown, then fit the whole rounded
    // tip to the latex. The shoulder stays fixed and the tip keeps its shape.
    plantPaw(start,rings,sides,[x,y,z],weight){
        const p=this.points;
        const tip=3*(start+(rings-1)*sides),tx=p[tip]-x,tz=p[tip+2]-z;
        const reach=Math.hypot(tx,tz),pull=reach>29?1-29/reach:0;
        const shiftX=-tx*pull,shiftZ=-tz*pull;
        const flex=r=>ease(Math.min(1,r/(rings-4)));
        let delta=Infinity;
        for(let r=1;r<rings;r++){
            const w=flex(r);
            for(let s=0;s<sides;s++){
                const k=3*(start+r*sides+s),dx=p[k]-x+shiftX*w,dz=p[k+2]-z+shiftZ*w;
                const inside=1-(dx*dx+dz*dz)/(43*43);
                // Allow a slight indentation. A mathematical tangent leaves
                // light between the faceted surfaces at grazing angles.
                if(inside>0)delta=Math.min(delta,(y-51*Math.sqrt(inside)+1.85-p[k+1])/w);
            }
        }
        if(!Number.isFinite(delta))return;
        for(let r=1;r<rings;r++){
            const w=weight*flex(r);
            for(let s=0;s<sides;s++){
                const k=start+r*sides+s;
                this.xyz[k*7]=Math.round(48*(p[k*3]+=shiftX*w));
                this.xyz[k*7+1]=Math.round(48*(p[k*3+1]+=delta*w));
                this.xyz[k*7+2]=Math.round(48*(p[k*3+2]+=shiftZ*w));
            }
        }
    }
    pose(id,next,t,support=null,weight=0){
        const src=this.values, P=this.points, c=this.coords;
        const A=this.lookup.get(id),B=this.lookup.get(next);
        if(A===undefined||B===undefined)throw Error('Missing pose '+id+'/'+next);
        // Blend head-local coordinates, then rotate the muzzle and both
        // eyes together along the short arc around the crown.
        const h=POSES.heads[id],n=POSES.heads[next],da=n[2]-h[2];
        const angle=h[2]+t*Math.atan2(Math.sin(da),Math.cos(da));
        const hx=lerp(h[0],n[0],t),hz=lerp(h[1],n[1],t);
        const ca=Math.cos(angle),sa=Math.sin(angle);
        this.rollEyes(id,next,t);
        for(const {name,rings,sides,loop,start,pos,angles,face,paw,adjust} of this.parts){
            // The profile axes are free to rotate around the spine. Align them before
            // interpolating so a change of basis cannot collapse a leg or ear.
            let dot=0,cross=0;
            if(!loop)for(let p=pos;p<pos+9*rings;p+=9)for(let i=p+3;i<p+6;i++){
                dot+=src[A+i]*src[B+i]+src[A+i+3]*src[B+i+3];
                cross+=src[A+i]*src[B+i+3]-src[A+i+3]*src[B+i];
            }
            const theta=Math.atan2(cross,dot), co=Math.cos(theta),si=Math.sin(theta);
            for(let r=0;r<rings;r++){
                const p=pos+9*r;
                for(let j=0;j<3;j++){
                    const u=src[B+p+j+3],v=src[B+p+j+6];
                    c[j]=lerp(src[A+p+j],src[B+p+j],t)/64;
                    if(adjust&&this.rolling)c[j]+=adjust[j];
                    c[j+3]=lerp(src[A+p+j+3],u*co+v*si,t)/64;
                    c[j+6]=lerp(src[A+p+j+6],v*co-u*si,t)/64;
                }
                if(face){
                    for(let j=0;j<9;j+=3){
                        const x=c[j],z=c[j+2];
                        c[j]=ca*x-sa*z;
                        c[j+2]=sa*x+ca*z;
                    }
                    c[0]+=hx;c[2]+=hz;
                }
                for(let s=0;s<sides;s++){
                    const k=start+r*sides+s,[x,y]=angles[s];
                    for(let j=0;j<3;j++){
                        const f=c[j]+x*c[j+3]+y*c[j+6];
                        P[k*3+j]=f;
                        this.xyz[k*7+j]=Math.round(48*f);
                    }
                }
            }
            if(weight&&paw){
                const contact=weight*lerp(pawOnBalloon(name,id),pawOnBalloon(name,next),t);
                if(contact)this.plantPaw(start,rings,sides,support,contact);
            }
            for(let r=0;r<rings;r++)for(let s=0;s<sides;s++){
                const k=start+r*sides+s;
                const prev=(start+((r+rings-1)%rings)*sides+s)*3, after=(start+((r+1)%rings)*sides+s)*3;
                let x,y,z;
                if(!loop&&(r===0||r===rings-1)){
                    const j=(r===0?after:prev)-3*s;
                    const other=j+3*(sides/2);
                    x=P[k*3]-(P[j]+P[other])/2;y=P[k*3+1]-(P[j+1]+P[other+1])/2;z=P[k*3+2]-(P[j+2]+P[other+2])/2;
                }else{
                    const v=(start+r*sides)*3,m=v+3*((s+1)%sides),n=v+3*((s+sides-1)%sides);
                    const a=P[m]-P[n],b=P[m+1]-P[n+1],d=P[m+2]-P[n+2];
                    const h=P[after]-P[prev],i=P[after+1]-P[prev+1],j=P[after+2]-P[prev+2];
                    x=b*j-d*i;y=d*h-a*j;z=a*i-b*h;
                    const other=v+3*((s+sides/2)%sides);
                    if(x*(P[k*3]-P[other])+y*(P[k*3+1]-P[other+1])+z*(P[k*3+2]-P[other+2])<0){x=-x;y=-y;z=-z;}
                }
                const scale=127/(Math.sqrt(x*x+y*y+z*z)||1),b=14*k+6;
                this.bytes[b]=Math.round(x*scale);this.bytes[b+1]=Math.round(y*scale);this.bytes[b+2]=Math.round(z*scale);
            }
        }
        return this.bytes;
    }
}

const identity=[1,0,0,0,1,0,0,0,1];
// The two native board steps project to (-123,23) and (100,54).
// Their common normal defines a true vertical, shared by every prop.
const BANK=Math.atan2(1877,24175), ELEVATION=Math.atan2(8942,Math.hypot(1877,24175));
const TOP=Math.PI/2-ELEVATION;
function boardPoint(dx,dy,height=0){
    const u=-123*dx+100*dy,v=23*dx+54*dy;
    return [u*Math.cos(BANK)+v*Math.sin(BANK),-height,
            (v*Math.cos(BANK)-u*Math.sin(BANK))/Math.sin(ELEVATION)];
}
function boardRotation(yaw,pitch){
    const a=ELEVATION+pitch,c=Math.cos(yaw),s=Math.sin(yaw);
    const b=BANK*Math.cos(a)/Math.cos(ELEVATION),r=Math.cos(b),v=Math.sin(b);
    const p=Math.cos(a),q=Math.sin(a);
    // Columns of Rz(bank) Rx(-elevation) Ry(yaw). At the upper limit
    // each vertical line projects to a single point for all yaw angles.
    return [r*c+v*q*s,v*c-r*q*s,-p*s,-v*p,r*p,-q,r*s-v*q*c,v*s+r*q*c,p*c];
}
function axisAngle(x,y,z,t){
    const c=Math.cos(t),s=Math.sin(t),a=1-c;
    return [c+a*x*x,a*x*y+s*z,a*x*z-s*y,a*x*y-s*z,c+a*y*y,a*y*z+s*x,a*x*z+s*y,a*y*z-s*x,c+a*z*z];
}
class Scene {
    async init(canvas){
        const g=this.gl=canvas.getContext("webgl2",{antialias:true,alpha:true,premultipliedAlpha:true});
        if(!g)throw Error("Для игры нужен WebGL 2. Проверьте аппаратное ускорение в браузере.");
        const prog=g.createProgram();
        for(const [type,code] of [[g.VERTEX_SHADER,VS],[g.FRAGMENT_SHADER,FS]]){
            const s=g.createShader(type);g.shaderSource(s,code);g.compileShader(s);
            if(!g.getShaderParameter(s,g.COMPILE_STATUS))throw Error(g.getShaderInfoLog(s));
            g.attachShader(prog,s);
        }
        g.linkProgram(prog);
        if(!g.getProgramParameter(prog,g.LINK_STATUS))throw Error(g.getProgramInfoLog(prog));
        g.useProgram(prog);
        g.bindTexture(g.TEXTURE_2D,g.createTexture());
        g.texImage2D(g.TEXTURE_2D,0,g.RGB,304,304,0,g.RGB,g.UNSIGNED_BYTE,binary(GAMEDATA.moon));
        g.generateMipmap(g.TEXTURE_2D);
        this.U=Object.fromEntries(["center","camera","local","screen","stretch","morph","alpha","tint","wick","fuseEnd","strikeEnd","strikeShift"].map(k=>[k,g.getUniformLocation(prog,k)]));
        const [meshes,dog]=await Promise.all([unpack(MESHES.data),unpack(POSES.data)]);
        this.fuseTip=makeFusePath();
        g.uniform3fv(this.U.fuseEnd,this.fuseTip(0));
        // Compact separate vertex / element buffers. Repeated index blocks are shared.
        const entries=Object.entries({...MESHES.index,...MESHES.bees});
        this.index=Object.fromEntries(entries.map(([i,m])=>[i,m.slice()]));
        for(const [field,size,type] of [[0,14,g.ARRAY_BUFFER],[2,2,g.ELEMENT_ARRAY_BUFFER]]){
            const offsets=new Map();
            let ptr=0;
            for(const [i,m] of entries){
                const start=m[field],len=m[field+1]*size;
                if(!offsets.has(start)){offsets.set(start,ptr);ptr+=len;}
                this.index[i][field]=offsets.get(start);
            }
            const buf=new Uint8Array(ptr);
            for(const [,m] of entries){
                const start=m[field];
                buf.set(meshes.subarray(start,start+m[field+1]*size),offsets.get(start));
            }
            const gpu=g.createBuffer();if(field===0)this.vertices=gpu;g.bindBuffer(type,gpu);g.bufferData(type,buf,g.STATIC_DRAW);
        }
        this.rig=new DogRig(dog);
        this.dogVAO=g.createVertexArray();g.bindVertexArray(this.dogVAO);
        this.dogBuffer=g.createBuffer();
        g.bindBuffer(g.ARRAY_BUFFER,this.dogBuffer);
        g.bufferData(g.ARRAY_BUFFER,this.rig.bytes.byteLength,g.DYNAMIC_DRAW);
        g.bindBuffer(g.ELEMENT_ARRAY_BUFFER,g.createBuffer());
        g.bufferData(g.ELEMENT_ARRAY_BUFFER,this.rig.indices,g.STATIC_DRAW);
        for(let i=0;i<6;i++)g.enableVertexAttribArray(i);
        this.attribs(0,0);
        g.bindVertexArray(null);
        // VAOs reference their own element array. Save the attributes for repeated frames.
        g.bindBuffer(g.ARRAY_BUFFER,this.vertices);
        for(let i=0;i<6;i++)g.enableVertexAttribArray(i);
        g.enable(g.DEPTH_TEST);g.depthFunc(g.LEQUAL);
        g.blendFuncSeparate(g.SRC_ALPHA,g.ONE_MINUS_SRC_ALPHA,g.ONE,g.ONE_MINUS_SRC_ALPHA);
        this.resize();
    }
    attribs(v,w){
        const g=this.gl;
        g.vertexAttribPointer(0,3,g.SHORT,false,14,v);
        g.vertexAttribPointer(1,3,g.BYTE,true,14,v+6);
        g.vertexAttribPointer(2,3,g.UNSIGNED_BYTE,true,14,v+9);
        g.vertexAttribPointer(3,1,g.UNSIGNED_BYTE,false,14,v+12);
        g.vertexAttribPointer(4,3,g.SHORT,false,14,w);
        g.vertexAttribPointer(5,3,g.BYTE,true,14,w+6);
    }
    resize(){
        const width=this.width=document.documentElement.clientWidth;
        const height=this.height=document.documentElement.clientHeight;
        const g=this.gl,scale=Math.min(width/640,height/480);
        this.w=width/scale;this.h=height/scale;
        const ratio=Math.min(devicePixelRatio,Math.sqrt(8400000/(width*height)),g.getParameter(g.MAX_RENDERBUFFER_SIZE)/Math.max(width,height));
        this.maxRatio=ratio;
        this.minRatio=Math.min(ratio,Math.max(1/scale,.5));
        this.setResolution(ratio);
        g.uniform2f(this.U.screen,2/this.w,-2/this.h);
        const sky=document.getElementById("sky"),ctx=sky.getContext("2d");
        // One extra repeat beyond each edge lets the compositor scroll
        // the original star field without repainting a full canvas per tick.
        const w=g.canvas.width,h=g.canvas.height;
        const tw=Math.max(1,Math.round(128*w/this.w)),th=Math.max(1,Math.round(128*h/this.h));
        sky.width=w+tw;sky.height=h+th;
        const sx=width/w,sy=height/h,size=Math.max(1,Math.round(tw/128));
        sky.style.width=sky.width*sx+'px';sky.style.height=sky.height*sy+'px';
        this.starField={sky,tw,th,sx,sy};
        for(let i=0;i<sky.width;i+=tw)for(let j=0;j<sky.height;j+=th)
            for(const [x,y,c] of GAMEDATA.sky){
                ctx.fillStyle=c;
                ctx.fillRect(i+Math.round(x*tw/128),j+Math.round(y*th/128),size,size);
            }
        document.getElementById("hud").style.transform="translate(-50%, -50%) scale("+scale+")";
    }
    scrollStars(yaw,pitch,game){
        const field=this.starField;
        if(!field)return;
        const {sky,tw,th,sx,sy}=field;
        // Six repeats in a full turn. Travel follows a tenth of the board's
        // projected movement, measured from the start to avoid camera drift.
        let u=yaw*3/Math.PI,v=pitch*3/Math.PI;
        if(game){
            const [x,,z]=boardPoint(game.camera[0]-game.origin[0],game.camera[1]-game.origin[1]);
            const m=this.rotation;
            u+=(x*m[0]+z*m[6])/1280;
            v+=(x*m[1]+z*m[7])/1280;
        }
        const px=(Math.round(u*tw)%tw+tw)%tw,py=(Math.round(v*th)%th+th)%th;
        if(px===field.x&&py===field.y)return;
        field.x=px;field.y=py;
        sky.style.transform='translate3d('+(-px*sx)+'px,'+(-py*sy)+'px,0)';
    }
    setResolution(ratio){
        const g=this.gl;
        this.ratio=ratio;
        this.samples=0;this.period=0;
        g.canvas.width=Math.max(1,Math.round(this.width*ratio));
        g.canvas.height=Math.max(1,Math.round(this.height*ratio));
        g.viewport(0,0,g.canvas.width,g.canvas.height);
    }
    monitor(dt){
        // Reduce the 3D framebuffer only after sustained slow rendering. The
        // camera, star field, controls and simulation stay at their own scale.
        if(dt<=0||dt>.5)return;
        this.samples++;this.period+=dt;
        if(this.period<1||this.samples<6)return;
        const fps=this.samples/this.period;
        if(fps<26&&this.ratio>this.minRatio){
            this.setResolution(Math.max(this.minRatio,this.ratio*Math.sqrt(fps/38)));
        }else if(fps>55&&this.ratio<this.maxRatio){
            if(this.period>=6)this.setResolution(Math.min(this.maxRatio,this.ratio*1.12));
        }else{this.samples=0;this.period=0;}
    }
    begin(yaw=0,pitch=0,board=false,game=null,zoom=1){
        const g=this.gl;
        this.zoom=board?zoom:1;
        g.uniform2f(this.U.screen,2*this.zoom/this.w,-2*this.zoom/this.h);
        this.rotation=board?boardRotation(yaw,pitch):identity;
        this.scrollStars(board?yaw:0,board?pitch:0,board?game:null);
        this.lift=board?Math.cos(ELEVATION+pitch)/Math.cos(ELEVATION):0;
        g.uniformMatrix3fv(this.U.camera,false,this.rotation);
        g.clear(g.COLOR_BUFFER_BIT|g.DEPTH_BUFFER_BIT);
        this.triangles=this.calls=0;
    }
    project(x,y,z){
        const m=this.rotation;
        return [15*this.lift+m[0]*x+m[3]*y+m[6]*z,71*this.lift+m[1]*x+m[4]*y+m[7]*z,m[2]*x+m[5]*y+m[8]*z];
    }
    swarm(keys,x,y,z,opt){
        const next=MESHES.flights[opt.next]||keys,t=opt.t||0;
        const scale=opt.scale||[1,1,1];
        if(opt.center)y+=30*scale[1];
        // Keys store grid coordinates, not offsets in the original bitmap.
        // Interpolate the flight path and orientation separately so bodies
        // stay rigid even when two adjacent keys straddle a full turn.
        for(let i=0;i<keys.length;i++){
            const a=keys[i],b=next[i];
            let dx=lerp(a[0],b[0],t),dy=lerp(a[1],b[1],t);
            let height=lerp(a[2],b[2],t);
            if(opt.pursuit&&i%2===0){
                const [u,v]=opt.pursuit;
                const cx=clamp(Math.round(u),-2,2),cy=clamp(Math.round(v),-2,2);
                if(Math.round(a[0])===cx&&Math.round(a[1])===cy){
                    // The bark reaction continues even after a jump away.
                    // One bee follows while its partner guards the edge.
                    dx+=u-clamp(u,-2,2);dy+=v-clamp(v,-2,2);
                    height+=16;
                }
            }
            const [px,py,pz]=boardPoint(dx,dy,height);
            const delta=b[3]-a[3],yaw=a[3]+t*Math.atan2(Math.sin(delta),Math.cos(delta));
            const rotation=composeRotation(axisAngle(0,1,0,yaw),axisAngle(0,0,1,lerp(a[4],b[4],t)));
            this.draw(900,x+px*scale[0],y+py*scale[1],z+pz*scale[2],{
                center:true,next:901,t:lerp(a[5],b[5],t),matrix:rotation,scale
            });
        }
    }
    draw(id,x,y,z,opt={}){
        const flight=MESHES.flights[id];
        if(flight)this.swarm(flight,x,y,z,opt);
        const g=this.gl,U=this.U,m=this.index[id],candidate=this.index[opt.next];
        if(!m)throw Error("Mesh "+id);
        const b=candidate&&m[1]===candidate[1]&&m[3]===candidate[3]?candidate:m;
        const t=b===m?0:(opt.t||0);
        if(opt.anchor){
            // Offsets are measured in the model's own coordinates, from
            // the support (feet, base, or balloon centre) to the mesh origin.
            x+=lerp(m[8],b[8],t);y+=lerp(m[9],b[9],t);z+=lerp(m[10],b[10],t);
        }else if(!opt.center){
            const a=GAMEDATA.offset[id]||[0,0],d=GAMEDATA.offset[opt.next]||a;
            x+=lerp(m[4]+a[0],b[4]+d[0],t);y+=lerp(m[5]+a[1],b[5]+d[1],t);
        }
        const center=this.project(x,y,z);
        const radius=Math.max(m[6],m[7])*(opt.scale?Math.max(...opt.scale):1);
        if(Math.abs(center[0])>this.w/(2*this.zoom)+radius||Math.abs(center[1])>this.h/(2*this.zoom)+radius)return;
        if(this.v!==m[0]||this.b!==b[0]){
            this.attribs(m[0],b[0]);this.v=m[0];this.b=b[0];
        }
        g.uniformMatrix3fv(U.local,false,opt.matrix||identity);
        g.uniform3fv(U.center,center);
        g.uniform3fv(U.stretch,opt.scale||[1,1,1]);g.uniform3fv(U.tint,opt.tint||[-1,0,0]);
        g.uniform1f(U.morph,t);g.uniform1f(U.alpha,opt.alpha??1);
        if(opt.burn!==undefined)g.uniform4f(U.wick,...this.fuseTip(opt.burn),1+opt.burn);
        if(opt.strike){
            const {end,shift}=opt.strike;
            g.uniform3f(U.strikeEnd,end[0]-m[8],end[1]-m[9],end[2]-m[10]);
            g.uniform3fv(U.strikeShift,shift);
        }
        if(opt.alpha<1){g.enable(g.BLEND);g.depthMask(false);}
        g.drawElements(g.TRIANGLES,m[3],g.UNSIGNED_SHORT,m[2]);
        if(opt.burn!==undefined)g.uniform4f(U.wick,0,0,0,0);
        if(opt.strike)g.uniform3f(U.strikeShift,0,0,0);
        if(opt.alpha<1){g.disable(g.BLEND);g.depthMask(true);}
        this.triangles+=m[3]/3;this.calls++;
    }
    dog(id,next,t,x,y,z,scale=1,onBoard=false,weight=0){
        const g=this.gl,U=this.U,a=GAMEDATA.offset[id],b=GAMEDATA.offset[next];
        let center,support;
        if(onBoard){
            const [px,py,pz]=dogPivot(id,next,t);
            center=this.project(x-px,y-py,z-pz);
            if(weight)support=[px,py+45,pz];
        }else center=this.project(x+scale*lerp(a[0],b[0],t),y+scale*lerp(a[1],b[1],t),z);
        g.bindVertexArray(this.dogVAO);
        if(this.prevId!==id||this.prevNext!==next||this.prevTime!==t||this.prevWeight!==weight){
            g.bindBuffer(g.ARRAY_BUFFER,this.dogBuffer);
            g.bufferSubData(g.ARRAY_BUFFER,0,this.rig.pose(id,next,t,support,weight));
            g.bindBuffer(g.ARRAY_BUFFER,this.vertices);
            this.prevId=id;this.prevNext=next;this.prevTime=t;this.prevWeight=weight;
        }
        g.uniform3fv(U.center,center);
        g.uniform3f(U.stretch,scale,scale,scale);g.uniform3f(U.tint,-1,0,0);
        g.uniformMatrix3fv(U.local,false,identity);g.uniform1f(U.morph,0);g.uniform1f(U.alpha,1);
        g.enable(g.BLEND);
        g.drawElements(g.TRIANGLES,this.rig.indices.length,g.UNSIGNED_SHORT,0);
        g.disable(g.BLEND);g.bindVertexArray(null);
        this.triangles+=this.rig.indices.length/3;this.calls++;
    }
}
