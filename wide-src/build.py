"""Rebuild PopWide for the Windows 1.10 release. Run from wide-src."""
from hashlib import sha256
from pathlib import Path
import struct
import subprocess
import sys

if '--art' in sys.argv:
    # Reuse the same source and staging checks as the standalone art build.
    subprocess.run([sys.executable, '-B', 'build_art.py'], check=True)

game = Path(__file__).resolve().parent.parent / 'Win'
original = game.parent / 'src' / 'Original'
exe = (original/'Pop.exe').read_bytes()
gfx = (original/'ZGFX_8.DLL').read_bytes()
if (sha256(exe).hexdigest() != '817ba706e1d33fbd3852665a2b2ade2ce107a992a236f4edcc7a8143229fa7d6'
    or sha256(gfx).hexdigest() != '76911041a0cc47f3a8529da6f22b6d14440e97b31bc15a8109bcc323a48ce500'):
    raise SystemExit('Expected Pop! v1.10, original game files')

subprocess.run(['ml','/nologo','/c','/coff','points.asm'], check=True)
obj = Path('points.obj').read_bytes()
name, _, _, size, pos, _, _, relocs = struct.unpack_from('<8s6IH',obj,20)
points = obj[pos:pos+size]
assert name.startswith(b'.text') and not relocs and 0 < size <= 48
assert points[:8] == points[10:18] and points[18:20] == bytes([0x6a,106])

out = bytearray(exe.replace(b'zgfx_8.dll',b'Wide_8.dll'))
assert out.count(b'media.dat\0')==1
out=out.replace(b'media.dat\0',b'PopFX.dat\0')
def offset(va):
    return va - 0x400c00

width = offset(0x407835)
assert out[width:width+4] == struct.pack('<d',640)[4:]
out[width:width+4] = struct.pack('<d',852)[4:]
base = 0x409b40
out[offset(base):offset(base)+48] = points.ljust(48,b'\x90')
for site in (0x40ffa3, 0x40f938):
    start = offset(site)
    assert out[start:start+5] == b'\xe8' + struct.pack('<i',base-site-5)
    struct.pack_into('<i',out,start+1,base+10-site-5)

# Give the private build imports for the mixer, renderer and file settings.
# All calls to the game registration logic still run in the original game.
def ordinals(at, values):
    for i,ordinal in enumerate(values):
        struct.pack_into('<I',out,at+i*4,0x80000000+ordinal if ordinal else 0)
for at in [0x234a0,0x23660]:
    ordinals(at,[105,106,107,108,109,110,0])
out[0x23f7c:0x23f89]=b'PopHD.dll'.ljust(13,b'\0')
out[0x23af6:0x23b00]=b'PopHD.dll\0'
struct.pack_into('<I',out,0x23450,0x26b90)
struct.pack_into('<I',out,0x23460,0x26bb0)
struct.pack_into('<I',out,out.index(b'.idata\0\0')+8,0xc00)

def patch(va,data):
    i=offset(va)
    out[i:i+len(data)]=data

def rel(site,target,opcode=0xe8):
    return bytes([opcode])+struct.pack('<i',target-site-5)
patch(0x40d306,bytes.fromhex('ff 15 b0 6b 42 00'))
patch(0x40d30c,rel(0x40d30c,0x40d3fb,0xe9))
patch(0x40d49e,bytes.fromhex('ff 15 b8 6b 42 00'))
patch(0x40d773,bytes.fromhex('51 56 ff 15 b4 6b 42 00'))
# Pass the bitmap child name in place of the always-zero draw flags.
# lit_ names its frames fu00..fu74. The engine advances them per object.
assert out[offset(0x40ffd2):offset(0x40ffd6)]==bytes.fromhex('8b 3e 6a 00')
patch(0x40ffd2,bytes.fromhex('ff 77 04 90'))
patch(0x40d890,bytes.fromhex('ff 25 bc 6b 42 00'))
patch(0x40ffe5,bytes.fromhex('8b 54 24 24 50 ff 72 14 56')+rel(0x40ffee,0x40d890))

campaign='--campaign' in sys.argv
timing='--timing' in sys.argv or campaign
# An optional .poplvl command line selects an isolated pair of filenames
# before the game opens either one. No arguments keeps the original pair.
for at in [0x23f90,0x23fb0]:
    ordinals(at,[101,102,103,104,112,111 if timing else 0]+([113,0] if campaign else [0]))
assert out[0x2013c:0x20147]==b'levels.dat\0' and out[0x20154:0x20161]==b'savegame.dat\0'
pe=struct.unpack_from('<I',out,60)[0]
entry=struct.unpack_from('<I',out,pe+40)[0]
text=out.index(b'.text\0\0\0')
end=struct.unpack_from('<I',out,text+8)[0]
assert entry==0x149d0 and end==0x1d855
stub=0x41e860
code=b'\x68'+struct.pack('<I',0x421354)+b'\x68'+struct.pack('<I',0x42133c)
code+=b'\xff\x15'+struct.pack('<I',0x426bc0)
code+=rel(stub+len(code),0x400000+entry,0xe9)
assert out[offset(stub):offset(stub)+len(code)]==bytes(len(code))
patch(stub,code)
struct.pack_into('<I',out,text+8,stub-0x401000+len(code))
struct.pack_into('<I',out,pe+40,stub-0x400000)
dest = Path('check/campaign') if campaign else Path('check/timing') if timing else Path('check/release') if '--release' in sys.argv else Path('check') if '--test' in sys.argv or '--stage' in sys.argv else game
dest.mkdir(exist_ok=True,parents=True)
extra=['/DPOP_TEST'] if '--test' in sys.argv or timing else []
link=[]
if timing:
    # Test build only. Feed the two gameplay input polls a deterministic replay.
    # The installed game and keyboard state are left untouched.
    extra.append('/DPOP_TIMING')
    link.append('/EXPORT:MotionKey=_MotionKey@4,@111')
    for site in [0x98d4,0x99c1]:
        assert struct.unpack_from('<I',out,site)[0]==0x4263a4
        struct.pack_into('<I',out,site,0x426bc4)
if campaign:
    # Test-only virtual clock. Advance through the original 15 Hz updates
    # without waiting for wall time. No changes to the game rules.
    site=offset(0x40a612)
    assert struct.unpack_from('<I',out,site)[0]==0x4263e8
    struct.pack_into('<I',out,site,0x426bc8)
    extra.append('/DPOP_CAMPAIGN')
    link.append('/EXPORT:CampaignClock=_CampaignClock@0,@113')
subprocess.run(['rc','/nologo','/fo','fuse.res','fuse.rc'],check=True)
subprocess.run(['cl','/nologo','/O2','/MT','/LD','/EHsc','/std:c++17','/D_CRT_SECURE_NO_WARNINGS',*extra,
                'display.c','portable.c','custom.cpp','sounds.cpp','sprites.cpp','fuse.res','user32.lib','gdi32.lib','ole32.lib','xaudio2.lib','shell32.lib','comdlg32.lib',
                '/link','/def:display.def',*link,'/out:'+str(dest/'PopHD.dll')],check=True)
(dest/'Wide_8.dll').write_bytes(gfx.replace(b'GDI32.dll',b'PopHD.dll'))
(dest/'PopWide.exe').write_bytes(out)
subprocess.run(['mt','-nologo','-manifest','PopWide.manifest',
                '-outputresource:'+str(dest/'PopWide.exe')+';#1'],check=True)
if timing and not campaign:
    subprocess.run(['cl','/nologo','/O2','/MT','/EHsc','/std:c++17','/D_CRT_SECURE_NO_WARNINGS',
                    'test_level_format.cpp','user32.lib','shell32.lib','comdlg32.lib',
                    '/Fe:'+str(dest/'test_level_format.exe')],check=True)
if '--art' in sys.argv and dest.resolve() != game.resolve():
    import shutil
    shutil.copyfile(game/'Pop.art', dest/'Pop.art')
