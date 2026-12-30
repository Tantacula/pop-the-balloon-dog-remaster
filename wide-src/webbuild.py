"""Build the portable, offline WebGL resources from the user's local game and Blender sources."""
from pathlib import Path
import sys,struct,math,json,re,base64,gzip,random,collections,shutil,io,wave
import os
ROOT=Path(__file__).resolve().parents[1]
OUT=Path(os.environ.get('POP_WEB_OUT',ROOT/'HTML'))
WIN=ROOT/'Win'
ORIGINAL=ROOT/'src/Original'
BASE=ROOT/'Gallery/World'
OUT.mkdir(exist_ok=True)
sys.dont_write_bytecode=True
def readpack(name):
 source=ORIGINAL if name=='media' else WIN
 d=(source/(name+'.dat')).read_bytes()
 p,count=struct.unpack_from('<II',d,len(d)-8)
 out={}
 for i in range(count):
  _,x,n=struct.unpack_from('<III',d,p)
  k=d.index(b'\0',p+12)
  name=d[p+12:k].decode('ascii')
  if name=='matches' and name in out:out['match_model']=out[name]
  out[name]=d[x:x+n]
  p=k+1
 return out
def dump(name,obj):
 (OUT/(name+'.js')).write_text('const '+name.upper()+'='+json.dumps(obj,ensure_ascii=False,separators=(',',':'))+';\n',encoding='utf-8')
def encode(v):return base64.b64encode(v).decode()
def rules(exe):
 # These are virtual addresses in the local 32-bit Windows release. Extract
 # the motion tables and event counters without running or modifying it.
 pe=struct.unpack_from('<I',exe,60)[0]
 n=struct.unpack_from('<H',exe,pe+6)[0]
 start=pe+24+struct.unpack_from('<H',exe,pe+20)[0]
 base=struct.unpack_from('<I',exe,pe+52)[0]
 sections=[struct.unpack_from('<III',exe,start+40*j+12) for j in range(n)]
 def read(address,fmt):
  for va,size,offset in sections:
   p=address-base-va
   if 0<=p<=size-struct.calcsize('<'+fmt):return struct.unpack_from('<'+fmt,exe,offset+p)
  raise ValueError(hex(address))
 def counter(address,opcode):
  prefix=bytes.fromhex(opcode)
  assert read(address,str(len(prefix))+'s')[0]==prefix,hex(address)
  return read(address+len(prefix),'i')[0]
 def pairs(address):
  return [read(address+j*8,'ii') for j in range(4)]
 # Verify unit steps and two-cell discharge offsets before exporting.
 steps=pairs(0x41f098)
 rays=pairs(0x41f058)
 assert sorted(steps)==[(-1,0),(0,-1),(0,1),(1,0)] and sorted(rays)==sorted((x*2,y*2) for x,y in steps)
 return dict(steps=steps,turns=pairs(0x4211a8),rays=rays,sparkAt=read(0x41f078,'4i'),
  sag=read(0x41f000,'7i'),quills=read(0x41f110,'8i'),sawSpeed=read(0x41f130,'d')[0],
  arrival=-counter(0x401ca8,'b8'),ascent=counter(0x4020fd,'c74010'),
  settle=counter(0x4019e8,'c74610'),sink=counter(0x40174d,'c74610'),
  hive=counter(0x402b8e,'c74620'),sting=read(0x402b9d,'B')[0],
  fuse=counter(0x404cd4,'c74620'),matches=counter(0x405376,'c74720'),
  recharge=counter(0x402700,'c74620'),transitionHold=counter(0x408e49,'c74610'),
  transitionEnd=counter(0x408d60,'c74610'),winHold=counter(0x4099b1,'c74610'),winPause=counter(0x409925,'c74610'))
def data(moon,sky):
 l=readpack('levels')
 m=readpack('media')
 def tag(q):return q[::-1].decode('ascii')
 levels=[]
 for name in re.findall(r'"(p\d+)\.mod"',l['startgame'].decode()):
  v=l[name]
  objs={}
  p=80
  while tag(v[p:p+4])=='CMod':
   kind=tag(v[p+4:p+8]);key=tag(v[p+8:p+12])
   objs[key]=[kind];p+=12
  assert tag(v[p:p+4])=='CEnd'
  p+=8
  while p<len(v)-8:
   k=tag(v[p:p+4]);assert tag(v[p+4:p+8])=='Brn_'
   p+=8
   num={'dog_':3,'sawb':4,'rbln':1}.get(objs[k][0],2)
   objs[k].extend(struct.unpack_from('<'+'i'*num,v,p))
   p+=num*4+4
  _,x,y,d=objs.pop('Dog_')
  tiles=[];extras=[]
  for key,(kind,*values) in objs.items():
   if kind.endswith('bln'):
    i=(ord(key[0])-65)*26+ord(key[1])-65
    tiles.append([i,int(key[2:]),kind[0],*(values or [0])])
   else:extras.append([*values[:2],kind,*values[2:],key])
  assert any(t[:3]==[x,y,'s'] for t in tiles),(name,x,y,tiles)
  levels.append(dict(start=[x,y,d],tiles=tiles,extras=extras,name=name))
 assert len(levels)==87
 # Retain exact placement of each view and each nested bitmap.
 offsets={}
 ref={}
 for line in m['rsrc_data'].decode('latin1').splitlines():
  s=re.search("IDNT. +'(.{4})'.*?gfx/([^.]+)[.]",line,re.I)
  if s:ref[s[1]]=s[2].lower()
 lookup={n.lower():j for j,n in enumerate(m)}
 sequences={}
 for name in ['battery','beehive','cat','dog','endbal','firecracker','gbal','match_model','porcupine','rbal','sawblade','startbal','tack','transporter','ybal','menu','wipebal']:
  v=m[name];x,y=struct.unpack_from('<dd',v,60)
  ids={'bpop':506} if name=='ybal' else {}
  for match in re.finditer(b'tnICVpmB',v):
   p=match.start()+4;u,w=struct.unpack_from('<dd',v,p+28)
   img=tag(v[p+44:p+48])
   if img in ref and ref[img] in lookup:
    i=lookup[ref[img]]
    if name not in ('menu','wipebal'):offsets[i]=[x+u,y+w]
    ids[tag(v[p+4:p+8])]=i
  # SeqV records store repeat counts, bitmap handles and sound commands.
  # Retain exactly one sample per authored tick, including blank frames.
  sequences[name]={}
  for match in re.finditer(b'rmit',v if name=='menu' else v.split(b'tnICVpmB')[0]):
   p=match.end();label=tag(v[p:p+4]);p+=4
   clip=[];sounds=[];starts=[];loop=None
   while p<len(v):
    n=struct.unpack_from('<i',v,p)[0];p+=4
    if n==-1:break
    token=v[p:p+4];p+=4
    if n==-3:loop=starts[struct.unpack('<I',token)[0]]
    elif n in (-5,-6):sounds.append([len(clip),tag(token)])
    elif n>=0 or n==-2:
     starts.append(len(clip))
     image=0 if token==b'\xff'*4 else ids[tag(token)]
     clip.extend([image]*(n+1 if n>=0 else 1))
   sequences[name][label]=dict(frames=clip,sounds=sounds)
   if loop is not None:sequences[name][label]['loop']=loop
 # 4 by 9 numeral patterns used by the original 18 by 13 transition grid.
 game=(ORIGINAL/'Pop.exe').read_bytes()
 digits=[[list(game[a:a+4]) for a in range(p,p+81,9)] for p in range(0x20170,0x20170+810,81)]
 assert {v for digit in digits for row in digit for v in row}=={0,1}
 print('offsets',len(offsets),[(i,offsets.get(i)) for i in [22,34,35,69,129,258,295,376,392,411,472,493]])
 audio={};lengths={}
 for k,v in m.items():
  if not v.startswith(b'RIFF'):continue
  compressed=(WIN/'audio'/(k+'.mp3')).read_bytes()
  assert compressed[0]==255 and compressed[1]&224==224 and b'Info' in compressed[:128],k
  audio[k]=encode(compressed)
  with wave.open(io.BytesIO(v)) as original:
   lengths[k]=original.getnframes()/original.getframerate()
 assert len(audio)==25
 dump('gameData',dict(levels=levels,offset=offsets,clips=sequences,rules=rules(game),digits=digits,moon=moon,audio=audio,soundLengths=lengths,
 sky=sky))
 shutil.copyfile(WIN/'Jester.ttf',OUT/'Jester.ttf')
 if (WIN/'License.txt').is_file():
  shutil.copyfile(WIN/'License.txt',OUT/'License.txt')
 # Only flat typesetting and the lunar albedo are raster inputs. Game objects are meshes.
 ui=OUT/'ui';ui.mkdir(exist_ok=True)
 for i in [68,401,*range(402,411),503,504,505,*range(514,520)]:
  shutil.copyfile(BASE/'Frames'/('%03d.png'%i),ui/(str(i)+'.png'))
 return levels
if '--data-only' in sys.argv:
 # Keep the last Blender export of the sky when refreshing gameplay only.
 saved=json.loads((OUT/'gameData.js').read_text(encoding='utf8').split('=',1)[1].strip().rstrip(';'))
 data(saved['moon'],saved['sky'])
 sys.exit(0)

sys.path.insert(0,str(ROOT/'wide-src'))
from blend_art import open_project, points, meshes, bounds, moon_pixels
import bpy,numpy as np
def dogposes():
 scene=open_project(BASE.parent/'Game Poses.blend')
 boxes=bounds()
 # Retain ring centres and the two local profile axes from the exact authored poses.
 # This permits smooth limb interpolation without a vertex buffer per animation frame.
 tracks={};desc=[];pivots={};heads={}
 for n in map(int,boxes):
  if 338<=n<=340:continue
  scene.frame_set(int(n))
  parts={ob.name:(points(ob.data,np.array(ob.matrix_world)),round(ob.color[0],5)) for ob in meshes(scene.objects)}
  # The first full-width ring of the head is its yaw pivot. Read it
  # and the muzzle axis after the saved shape keys and transforms.
  rings=parts['Head and muzzle'][0][:-2].reshape(-1,32,3).mean(1)
  base=rings[15]
  dx,dy,_=rings[39]-base
  yaw=math.atan2(-dy,dx)
  pts=np.vstack([q[0] for q in parts.values()])
  x,y,r,b=boxes[n];size=np.ptp(pts,axis=0)
  a=(r-x)/size[0];c=(b-y)/size[2]
  center=(pts.min(0)+pts.max(0))/2
  # Match sprite width and height independently. In plan view use the
  # same scale along X and Z, so the two sides stay mirror images.
  factors=np.array([a,-a,-c])
  origin=np.array([(r+x)/2,(b+y)/2,0.])
  crown=((base-center)*factors)[[0,2,1]]+origin
  heads[n]=[round(crown[0],4),round(crown[2],4),round(yaw,7)]
  co,si=math.cos(yaw),math.sin(yaw)
  assert len(parts)==14 and 'Neck' not in parts
  rows=[];feet=[]
  if n==81: order=list(parts)
  for key in order:
   v,shade=parts[key]
   v=((v-center)*factors)[:,[0,2,1]]+origin
   head=key=='Head and muzzle'
   eye=key.endswith(' eye')
   if head or eye:
    # Interpolate the two eyes and muzzle in a common local frame.
    # A half turn must not squeeze the muzzle or exchange the eyes.
    v[:,[0,2]]=(v[:,[0,2]]-crown[[0,2]])@np.array([[co,-si],[si,co]])
   loop=key=='Collar twist'
   sides=20 if loop else 32
   rings=(v if loop else v[:-2]).reshape(-1,sides,3)
   count=24 if loop else 18 if head else 11 if eye or key.endswith(' twist') else 14
   sub=rings[np.arange(0,len(rings),2) if loop else np.linspace(0,len(rings)-1,count).round().astype(int)]
   mid=sub.mean(1)
   rec=np.column_stack((mid,sub[:,0,:]-mid,sub[:,sides//4,:]-mid))
   if not loop:
    end=np.column_stack((v[-2:],np.zeros((2,6))))
    rec=np.vstack([end[0],rec,end[1]])
   if 'paw' in key:feet.append(v[-1])
   if n==81:desc.append([key,len(rec),16 if head or key=='Body' or key.endswith(' ear') else 12,shade,int(loop)])
   rows.append(rec)
  tracks[n]=np.vstack(rows)
  cx,cy,cz=np.mean(feet,axis=0)
  pivots[n]=[round(cx,3),round(cy,3),round(cz,3)]
 raw=np.stack(list(tracks.values()))
 assert np.abs(raw).max()<511
 dump('poses',dict(parts=desc,ids=list(tracks),pivots=pivots,heads=heads,data=encode(gzip.compress(np.round(raw*64).astype('<i2').tobytes(),6,mtime=0))))
 print('Dog tracks',raw.shape,flush=True)
if '--meshes-only' not in sys.argv:dogposes()
if '--poses-only' in sys.argv:sys.exit(0)


# All vertices and colors come from the evaluated objects in the saved
# projects. The app uses screen coordinates, with positive Z toward the viewer.
axes=np.array([[40.,0,0],[0,0,-40],[0,-40,0]])
layout={int(r[0]):list(map(int,r[2:])) for r in (line.split('\t') for line in (BASE/'layout.tsv').read_text().splitlines())}
styles=['Enamel','Rubber','Print','Flash','Candy','Gold','Chrome','Steel','Brass','Velvet','Light','Glass','Moon']

def color(ob):
 return np.rint(np.clip(1.055*np.array(ob.color[:3])**(1/2.4)-.055,0,1)*255).astype('u1')

def part(ob,root):
 mesh=ob.data
 mesh.calc_loop_triangles()
 matrix=np.array(root.matrix_world.inverted()@ob.matrix_world)
 xyz=points(mesh,matrix)@axes.T
 faces=np.empty((len(mesh.loop_triangles),3),dtype=np.int32)
 # Keep shared vertices for curved surfaces. Split the flat faces.
 smooth=mesh.normals_domain=='POINT'
 if smooth:
  mesh.loop_triangles.foreach_get('vertices',faces.ravel())
  normals=np.empty((len(xyz),3),dtype=np.float32)
  mesh.vertices.foreach_get('normal',normals.ravel())
 else:
  mesh.loop_triangles.foreach_get('loops',faces.ravel())
  loops=np.empty(len(mesh.loops),dtype=np.int32)
  mesh.loops.foreach_get('vertex_index',loops)
  xyz=xyz[loops]
  normals=np.empty((len(loops),3),dtype=np.float32)
  mesh.corner_normals.foreach_get('vector',normals.ravel())
 normals=normals@np.linalg.inv(axes@matrix[:3,:3])
 normals/=np.maximum(1e-10,np.linalg.norm(normals,axis=1,keepdims=True))
 style=ob.data.materials[0].name.split(' •')[0].split('.')[0]
 return ob.name.split('.')[0],color(ob),xyz,faces,style,normals

def center(parts,name,low=False):
 pts=np.vstack([p[2] for p in parts if p[0]==name])
 mid=(pts.min(0)+pts.max(0))/2
 if low:mid[1]=pts[:,1].max()
 return mid

def board_axes():
 bank=math.atan2(1877,24175)
 a=math.atan2(8942,math.hypot(1877,24175))
 co,si=math.cos(bank),math.sin(bank)
 u,v=math.cos(a),math.sin(a)
 camera=np.array([[co,-si*u,-si*v],[si,co*u,co*v],[0,-v,u]])
 basis=np.array([[-123*co+23*si,100*co+54*si],[(23*co+123*si)/v,(54*co-100*si)/v]])
 return camera,basis

def swarm(parts):
 # Invert the two grid steps and the saved orthographic view. Each
 # abdomen/stripe pair supplies the bee's flight axis. Use the actual
 # two wing extremes in the .blend as the shared morph targets.
 camera,basis=board_axes()
 origin=center(parts,'Bottom',True)
 bees=[]
 first=next(j for j,p in enumerate(parts) if p[0]=='Abdomen')
 for k in range(first,len(parts),7):
  body=parts[k:k+7]
  if [p[0] for p in body]!=['Abdomen','Stripe','Head','Eye','Wing','Eye','Wing']:
   raise ValueError('Keep the seven named bee parts together')
  tail=body[0][2].mean(0)
  front=camera.T@(tail-body[1][2].mean(0))
  front/=np.linalg.norm(front)
  pos=camera.T@(tail-origin)+front
  dx,dy=np.linalg.solve(basis,pos[[0,2]])
  yaw=math.atan2(-front[2],front[0])
  tilt=math.asin(front[1])
  co,si=math.cos(yaw),math.sin(yaw)
  ct,st=math.cos(tilt),math.sin(tilt)
  transform=camera@np.array([[co*ct,-co*st,si],[st,ct,0],[-si*ct,si*st,co]])
  local=[(n,c,(p-origin-camera@pos)@transform,f,s,norm@transform) for n,c,p,f,s,norm in body]
  wing=-local[4][2][:,1].mean()
  bees.append(([dx,dy,-pos[1],yaw,tilt,wing],local))
 return parts[:first],bees

def geom(i,parts):
 _,_,x,y,w,h=layout[i] if i<900 else [0,0,-8,-8,16,16]
 pivot=np.zeros(3)
 if i in (376,377,392,509) or 439<=i<=450 or 69<=i<=80 or 129<=i<=133:pivot=center(parts,'Inflated latex')
 elif 472<=i<=475:pivot=center(parts,'Printed latex')
 elif 22<=i<=33:pivot=center(parts,'Cell pack',True)
 elif 34<=i<=59:pivot=center(parts,'Bottom',True)
 elif 385<=i<=388:pivot=center(parts,'Paper casing',True)
 elif 411<=i<=428 or i in (435,437,438):pivot=center(parts,'Paw',True)
 elif 460<=i<=467:pivot=center(parts,'Body',True)
 elif 493<=i<=495:pivot=center(parts,'Pin base',True)
 vlist=[];ilist=[];count=0;reflection=0
 for name,col,pts,indices,style,norms in parts:
  if 26<=i<=33 and style=='Light':
   # The discharge ends in camera coordinates in the original sheet.
   # Undo that projection away from the terminals. At the wires the
   # lead and contact spark must remain welded to the battery.
   camera,_=board_axes()
   p=pts-pivot
   t=np.clip((np.linalg.norm(p,axis=1)-106)/130,0,1)[:,None]
   pts=pts+(p@camera-p)*(t*t*(3-2*t))
  if i in (399,478,508) and name=='Vibration':
   # Spread the authored reflection curves around the balloon in 3D.
   from mathutils import Matrix
   # Joined curves occupy consecutive vertex runs. A cut is valid only
   # where no triangle crosses it, so each strip remains continuous.
   cuts=np.zeros(len(pts),dtype=int)
   np.add.at(cuts,indices.min(1),1)
   np.add.at(cuts,indices.max(1),-1)
   start=0
   radii=np.array([43,51,43])
   for end in np.flatnonzero(cuts.cumsum()==0)+1:
    rot=np.array(Matrix.Rotation(reflection*2.39996,3,'Y')@Matrix.Rotation(.96*math.sin(1.7*reflection),3,'X'))
    pts[start:end]=((pts[start:end]-pivot)/radii)@rot.T*radii+pivot
    norms[start:end]=norms[start:end]@rot.T
    start=end
    reflection+=1
   style='Light'
  if i==386 and name=='Fuse':
   fuse.extend(pts.reshape(-1,12,3).mean(1).round(5).tolist())
  # Keep the actual ink geometry. A separate style lets the vertex shader
  # turn it toward the camera without moving the knot.
  arr=np.zeros((len(pts),14),dtype=np.uint8)
  xyz=np.rint(pts*48)
  if not np.isfinite(xyz).all() or abs(xyz).max()>32767:raise ValueError((i,name,'coordinate range'))
  arr[:,:6]=xyz.astype('<i2').view('u1')
  arr[:,6:9]=np.round(norms*127).astype('i1').view('u1')
  arr[:,9:12]=col
  arr[:,12]=styles.index(style)
  if name=='Inflated latex' and i in (376,377):arr[:,12]=14+i-376
  if name=='Printed latex' and 472<=i<=475:arr[:,12]=16+i-472
  if name=='Direction' and 472<=i<=475:arr[:,12]=20
  if name=='Star' and i in (376,377):arr[:,12]=21
  vlist.append(arr);ilist.append(indices.flatten()+count);count+=len(pts)
 if count>=65535:raise ValueError((i,count,'16-bit mesh limit'))
 return np.vstack(vlist),np.concatenate(ilist).astype('<u2'),[x+w/2,y+h/2,w,h,*np.round(-pivot,3).tolist()]

blob=bytearray();index={};used={}
def add(a):
 b=a.tobytes()
 key=(a.shape,b)
 if key not in used:
  used[key]=len(blob)
  # Group each attribute's bytes for compression. Delta-code neighboring
  # vertices and triangle indices. The browser reverses this once on load.
  columns=np.frombuffer(b,dtype='u1').reshape(len(a),-1).T
  blob.extend(np.diff(columns,axis=1,prepend=np.zeros((len(columns),1),'u1')).tobytes())
 return used[key]
# Keep actual swarms, bursts and transition geometry, including the menu pop.
ids=[*range(22,64),*range(69,81),*range(129,134),*range(338,341),376,377,
 *range(378,380),*range(385,400),*range(411,452),453,*range(455,496),*range(497,503),*range(506,514)]

flights={};bees={};fuse=[];sky=[];moon=None
def put(i,parts):
 v,idx,box=geom(i,parts)
 target=bees if i>=900 else index
 target[i]=[add(v),len(v),add(idx),len(idx),*box]

wing_poses=[]
for path in sorted((BASE/'Models').glob('*.blend')):
 if path.stem=='Help':continue
 scene=open_project(path,'01 ')
 if path.stem=='Moon':moon=encode(moon_pixels())
 for col in scene.collection.children:
  root=next(o for o in col.objects if 'sprite' in o)
  i=root['sprite']
  if i not in ids and i!=520:continue
  parts=[part(o,root) for o in meshes(col.objects)]
  if i==520:
   for name,c,p,*_ in parts:
    if name!='Star':continue
    x,y=np.floor(p.mean(0)[:2]+64).astype(int)
    sky.append([int(x),int(y),'#'+bytes(c).hex()])
   continue
  if 35<=i<=44 or 50<=i<=59:
   parts,flight=swarm(parts)
   flights[i]=[key for key,local in flight]
   wing_poses.extend(flight)
  put(i,parts)
 print('WebGL',path.stem,len(blob),flush=True)
low=min(wing_poses,key=lambda p:p[0][5])
high=max(wing_poses,key=lambda p:p[0][5])
put(900,low[1]);put(901,high[1])
a,b=low[0][5],high[0][5]
for key,_ in wing_poses:key[5]=(key[5]-a)/(b-a)
assert set(index)==set(ids),set(ids)^set(index)
assert moon and sky and fuse
dump('meshes',dict(packing=1,styles=styles,index=index,bees=bees,flights=flights,fuse=fuse,data=encode(gzip.compress(blob,7,mtime=0))))
if '--meshes-only' not in sys.argv:data(moon,sky)
print('meshes',len(index),'raw',len(blob),'encoded',(OUT/'meshes.js').stat().st_size)
