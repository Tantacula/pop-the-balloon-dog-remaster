"""Expand only the local firecracker's lit_ sequence to match the game's fuse timer."""
from pathlib import Path
import struct

root=Path(__file__).resolve().parents[1]
original=root/'src/Original'
ticks=75

def record(pack):
    p,count=struct.unpack_from('<II',pack,len(pack)-8)
    for _ in range(count):
        end=pack.index(0,p+12)
        if pack[p+12:end]==b'firecracker':
            at,n=struct.unpack_from('<II',pack,p+4)
            return pack[at:at+n]
        p=end+1
    raise ValueError('Missing firecracker animation')

def animation():
    exe=(original/'Pop.exe').read_bytes()
    assert exe[0x404cd4-0x400c00:0x404cdb-0x400c00]==b'\xc7\x46\x20'+struct.pack('<I',ticks)
    src=record((original/'media.dat').read_bytes())
    start=src.index(b'rmit_til')+8
    end=src.index(b'rmitlpxe',start)
    parts=src.index(b'tnICVpmB')
    frames=[];audio={}
    p=start
    while p<end:
        n=struct.unpack_from('<i',src,p)[0]
        if n==-3:break
        if n==-5:audio[len(frames)]=src[p:p+8]
        else:
            assert n==0
            frames.append(src[p+4:p+8])
        p+=8
    assert len(frames)==9 and list(audio)==[1] and src[p+4:p+8]==bytes(4)
    # Keep every bitmap and sound cue in its old slot. The unique child
    # names provide the renderer with the simulation tick for each instance.
    clip=bytearray();views=bytearray()
    for j in range(ticks):
        k=j%len(frames)
        tag=('fu%02d'%j).encode()[::-1]
        clip+=audio.get(k,b'')+bytes(4)+tag
        a=src.index(b'tnICVpmB'+frames[k],parts)
        views+=src[a:a+8]+tag+src[a+12:a+52]
    return src[:start]+clip+b'\xff'*4+src[end:parts]+views+src[parts:]

def with_fuse(data):
    old=record(data);new=animation()
    if old==new:return data
    assert old==record((original/'media.dat').read_bytes())
    pos,count=struct.unpack_from('<II',data,len(data)-8)
    at=data.index(old)
    delta=len(new)-len(old)
    data=bytearray(data[:at]+new+data[at+len(old):])
    p=pos+delta
    struct.pack_into('<I',data,len(data)-8,p)
    for _ in range(count):
        x,n=struct.unpack_from('<II',data,p+4)
        if x==at:struct.pack_into('<I',data,p+8,len(new))
        elif x>at:struct.pack_into('<I',data,p+4,x+delta)
        p=data.index(0,p+12)+1
    assert p<=len(data)-8 and record(data)==new
    return data

if __name__=='__main__':
    pack=root/'Win/PopFX.dat'
    old=pack.read_bytes()
    fresh=with_fuse(old)
    if fresh!=old:
        temp=pack.with_suffix('.dat.new')
        with temp.open('xb') as f:f.write(fresh)
        temp.replace(pack)
    print('PopFX.dat ready for',ticks,'fuse frames')
