"""Launch the native tests on a private, non-interactive Win32 desktop."""
import ctypes as C
from ctypes import wintypes as W
import subprocess
import uuid

user=C.WinDLL('user32',use_last_error=True)
kernel=C.WinDLL('kernel32',use_last_error=True)
class Startup(C.Structure):
    _fields_=[('size',W.DWORD),('reserved',W.LPWSTR),('desktop',W.LPWSTR),('title',W.LPWSTR),
              ('position_and_size',W.DWORD*7),('flags',W.DWORD),('show',W.WORD),
              ('cb',W.WORD),('reserved2',C.c_void_p),('streams',W.HANDLE*3)]
class Process(C.Structure):
    _fields_=[('process',W.HANDLE),('thread',W.HANDLE),('pid',W.DWORD),('tid',W.DWORD)]
def api(fn,res,*args):
    fn.restype=res
    fn.argtypes=args
    return fn
create=api(user.CreateDesktopW,W.HANDLE,W.LPCWSTR,W.LPCWSTR,C.c_void_p,W.DWORD,W.DWORD,C.c_void_p)
close=api(user.CloseDesktop,W.BOOL,W.HANDLE)
enum=api(user.EnumDesktopWindows,W.BOOL,W.HANDLE,C.c_void_p,W.LPARAM)
launch=api(kernel.CreateProcessW,W.BOOL,W.LPCWSTR,W.LPWSTR,C.c_void_p,C.c_void_p,W.BOOL,
           W.DWORD,C.c_void_p,W.LPCWSTR,C.POINTER(Startup),C.POINTER(Process))
wait=api(kernel.WaitForSingleObject,W.DWORD,W.HANDLE,W.DWORD)
exitcode=api(kernel.GetExitCodeProcess,W.BOOL,W.HANDLE,C.POINTER(W.DWORD))
stop=api(kernel.TerminateProcess,W.BOOL,W.HANDLE,W.UINT)
release=api(kernel.CloseHandle,W.BOOL,W.HANDLE)

class TestGame:
    # STARTF_USESHOWWINDOW only affects the very first ShowWindow call.
    # lpDesktop isolates later windows too. Never switch to the desktop,
    # use global keyboard input, or fall back to the user's desktop.
    def __init__(self,args,cwd):
        self.args=args
        self.returncode=None
        name='PopTest_'+uuid.uuid4().hex
        self.desktop=create(name,None,None,0,0x1ff,None)
        if not self.desktop:raise C.WinError(C.get_last_error())
        si=Startup(size=C.sizeof(Startup),desktop=name)
        pi=Process()
        buf=C.create_unicode_buffer(subprocess.list2cmdline(args))
        if not launch(str(args[0]),buf,None,None,False,0,None,str(cwd),C.byref(si),C.byref(pi)):
            err=C.get_last_error()
            close(self.desktop)
            raise C.WinError(err)
        self.handle,self.pid=pi.process,pi.pid
        release(pi.thread)
    def windows(self,callback):
        if self.desktop:enum(self.desktop,callback,0)
    def poll(self):
        if self.handle and wait(self.handle,0)==0:return self.wait()
        return self.returncode
    def terminate(self):
        if self.handle:stop(self.handle,1)
    def wait(self,timeout=None):
        if self.handle:
            result=wait(self.handle,0xffffffff if timeout is None else int(timeout*1000))
            if result==258:raise subprocess.TimeoutExpired(self.args,timeout)
            if result:raise C.WinError(C.get_last_error())
            code=W.DWORD()
            exitcode(self.handle,C.byref(code))
            self.returncode=code.value
            release(self.handle)
            close(self.desktop)
            self.handle=self.desktop=None
        return self.returncode
