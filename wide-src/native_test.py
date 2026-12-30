import ctypes as C,time,pathlib,sys,shutil,tempfile
from test_desktop import TestGame
from ctypes import wintypes as W
u=C.windll.user32
root=pathlib.Path(__file__).resolve().parent
cwd=root.parent/'Win'
audio='mp3' in sys.argv
timing=len(sys.argv)==1 or 'timing' in sys.argv or audio
isolated=timing or 'win' not in sys.argv
if isolated:
 # Manual key sequences use the muted --test build and a fresh copy of the
 # current game data. No permanent duplicate installation is needed.
 trace=root/'check' if audio or not timing else root/'check'/'timing'
 scratch=tempfile.TemporaryDirectory(dir=trace)
 cwd=pathlib.Path(scratch.name)
 for file in ('PopWide.exe','PopHD.dll','Wide_8.dll'):
  shutil.copyfile(trace/file,cwd/file)
 win=root.parent/'Win'
 for file in ('Pop.art','levels.dat','PopFX.dat','Jester.ttf','savegame.dat'):
  shutil.copyfile(win/file,cwd/file)
 shutil.copytree(win/'audio',cwd/'audio')
 temporary=cwd/'Pop.settings'
 assert not temporary.exists()
 shutil.copyfile(win/'Pop.settings',temporary)
app=None
def windows():
 out=[]
 def add(hwnd,_):
  pid=W.DWORD()
  u.GetWindowThreadProcessId(hwnd,C.byref(pid))
  if pid.value==app.pid:
   text=C.create_unicode_buffer(256)
   u.GetWindowTextW(hwnd,text,256)
   out.append((hwnd,text.value))
  return 1
 cb=C.WINFUNCTYPE(W.BOOL,W.HWND,W.LPARAM)(add)
 app.windows(cb)
 return out
try:
 app=TestGame([str(cwd/'PopWide.exe')],cwd)
 time.sleep(1.7)
 print('App windows',windows(),'return',app.poll())
 wins=windows()
 h=next((x for x,t in wins if 'pop' in t.lower()),0)
 if h and 'win' not in sys.argv:
  for k in ([13,13,112,112,13,13,112,13] if timing else [13,13,112,112,13,13,112,13,38,38,37,39,39,38] if len(sys.argv)==1 else list(map(int,sys.argv[1:]))):
   u.PostMessageW(h,256,k,1|(u.MapVirtualKeyW(k,0)<<16));time.sleep(.09)
   u.PostMessageW(h,257,k,0xc0000001|(u.MapVirtualKeyW(k,0)<<16));time.sleep(.91)
  if timing:time.sleep(9 if audio else 20)
 print('App final',windows(),'return',app.poll(),flush=True)
 if h:u.PostMessageW(h,16,0,0)
 time.sleep(.25)
finally:
 if app:
  if app.poll()==None:app.terminate()
  app.wait()
 if isolated:
  temporary.unlink(missing_ok=True)
  for file in ('draw-test.txt','events.txt','mp3-test.txt','sound-test.txt'):
   if (cwd/file).is_file():shutil.copyfile(cwd/file,trace/file)
  scratch.cleanup()
if audio:
 report=(trace/'sound-test.txt').read_text()
 print(report)
 assert 'dropped 0 errors 0' in report and int(report.split()[1])>0
