"""Render the existing Win MIDI folder for offline playback. No MIDI driver is needed in the browser."""
import argparse, base64, json, re, subprocess, tempfile
from pathlib import Path

root=Path(__file__).resolve().parents[1]
parser=argparse.ArgumentParser()
parser.add_argument('--synth',default=r'D:\Util\fluidsynth\bin\fluidsynth.exe')
parser.add_argument('--sf2',default=r'D:\Util\fluidsynth\SC-55.sf2')
parser.add_argument('--ffmpeg',default=r'D:\Util\ffmpeg\bin\ffmpeg.exe')
args=parser.parse_args()
files={f.stem.lower(): f for f in (root/'Win/midi').glob('*.mid')}
assert set(files)=={'introtag','transtag',*(f'balloon{i}' for i in range(5))}
def run(*cmd):
    result=subprocess.run(cmd,stdout=subprocess.PIPE,stderr=subprocess.STDOUT)
    log=result.stdout.decode('utf-8','replace')
    if result.returncode:raise RuntimeError(log[-800:])
    return log
def measure(source):
    log=run(args.ffmpeg,'-nostdin','-hide_banner','-nostats','-i',source,'-af',
            'ebur128=peak=true:framelog=verbose','-f','null','-')
    loud,peak=[float(re.findall(r'\b'+field+r':\s*(-?\d+\.\d+)',log)[-1]) for field in ('I','Peak')]
    return loud,peak
tracks={}
links={}
seen={}
(root/'wide-src/check').mkdir(exist_ok=True)
with tempfile.TemporaryDirectory(dir=root/'wide-src/check') as wd:
    for name,f in files.items():
        data=f.read_bytes()
        if data in seen:
            links[name]=seen[data]
            continue
        seen[data]=name
        wav=Path(wd)/(name+'.wav')
        ogg=wav.with_suffix('.ogg')
        run(args.synth,'-ni','-q','-r','48000','-g','0.30','-O','float','-T','wav',
            '-F',wav,args.sf2,f)
        loud,peak=measure(wav)
        gain=min(-17.5-loud,-2.0-peak)
        run(args.ffmpeg,'-nostdin','-v','error','-i',wav,'-af',f'volume={gain:.2f}dB',
            '-map_metadata','-1','-c:a','libopus','-b:a','144k','-application','audio','-vbr','on',ogg)
        loud,peak=measure(ogg)
        assert peak<0 and loud>-32,(name,loud,peak)
        print(name,'LUFS',loud,'dBTP',peak,ogg.stat().st_size,flush=True)
        tracks[name]=base64.b64encode(ogg.read_bytes()).decode('ascii')
# Script data works from file: without local fetch permissions or a server.
s='const MUSIC='+json.dumps(tracks,separators=(',',':'))+';\n'
for key,target in links.items():s+=f'MUSIC.{key}=MUSIC.{target};\n'
output=root/'HTML/music.js'
output.write_text(s,encoding='ascii')
print('Rendered',len(tracks),'unique clips. Shared:',links,'Total bytes',output.stat().st_size)
