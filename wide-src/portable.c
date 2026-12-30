#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <string.h>

// The game has one opaque preference. Keep all access beside the executable.
static WCHAR settings[MAX_PATH];
static int id;
static BOOL pathReady(void) {
    if (*settings) return TRUE;
    WCHAR path[MAX_PATH];
    DWORD n=GetModuleFileNameW(NULL,path,MAX_PATH);
    if (!n || n>=MAX_PATH) return FALSE;
    WCHAR *base=wcsrchr(path,L'\\');
    if (!base || base-path>MAX_PATH-24) return FALSE;
    wcscpy(base+1,L"Pop.settings");
    wcscpy(settings,path);
    return TRUE;
}
static BOOL matches(const char *s){return s && !lstrcmpiA(s,"Software\\Zero\\Pop");}
LONG WINAPI FileOpen(HKEY root,LPCSTR sub,DWORD flags,REGSAM mode,HKEY *out){
    if (!matches(sub)||!pathReady()||GetFileAttributesW(settings)==INVALID_FILE_ATTRIBUTES)
        return ERROR_FILE_NOT_FOUND;
    *out=(HKEY)&id;
    return ERROR_SUCCESS;
}
LONG WINAPI FileCreate(HKEY root,LPCSTR sub,DWORD reserved,LPSTR cls,DWORD opt,
                        REGSAM mode,LPSECURITY_ATTRIBUTES a,HKEY *out,DWORD *state){
    if(!matches(sub)||!pathReady()) return ERROR_ACCESS_DENIED;
    *out=(HKEY)&id;
    if(state)*state=GetFileAttributesW(settings)==INVALID_FILE_ATTRIBUTES ? REG_CREATED_NEW_KEY:REG_OPENED_EXISTING_KEY;
    return ERROR_SUCCESS;
}
LONG WINAPI FileGet(HKEY k,LPCSTR key,LPDWORD reserved,LPDWORD type,BYTE *data,DWORD *len){
    if(k!=(HKEY)&id||!key||lstrcmpiA(key,"ColorMap"))return ERROR_FILE_NOT_FOUND;
    HANDLE f=CreateFileW(settings,GENERIC_READ,FILE_SHARE_READ,NULL,OPEN_EXISTING,0,NULL);
    if(f==INVALID_HANDLE_VALUE)return ERROR_FILE_NOT_FOUND;
    DWORD size=GetFileSize(f,NULL),got=0;
    LONG result=ERROR_SUCCESS;
    if(size!=273)result=ERROR_INVALID_DATA;
    else if(data && (!len || *len<size))result=ERROR_MORE_DATA;
    else if(data && (!ReadFile(f,data,size,&got,NULL)||got!=size))result=ERROR_READ_FAULT;
    if(len)*len=size;
    if(type)*type=REG_BINARY;
    CloseHandle(f);
    return result;
}
LONG WINAPI FilePut(HKEY k,LPCSTR key,DWORD zero,DWORD type,const BYTE *data,DWORD len){
    if(k!=(HKEY)&id||!key||lstrcmpiA(key,"ColorMap")||type!=REG_BINARY||
        !data||len!=273)return ERROR_INVALID_PARAMETER;
    WCHAR tmp[MAX_PATH];
    wcscpy(tmp,settings);wcscat(tmp,L".new");
    HANDLE f=CreateFileW(tmp,GENERIC_WRITE,0,NULL,CREATE_ALWAYS,FILE_ATTRIBUTE_NORMAL,NULL);
    if(f==INVALID_HANDLE_VALUE)return GetLastError();
    DWORD done=0;
    BOOL ok=WriteFile(f,data,len,&done,NULL)&&done==len&&FlushFileBuffers(f);
    CloseHandle(f);
    if(ok && MoveFileExW(tmp,settings,MOVEFILE_REPLACE_EXISTING|MOVEFILE_WRITE_THROUGH))return ERROR_SUCCESS;
    DeleteFileW(tmp);
    return ERROR_WRITE_FAULT;
}
LONG WINAPI FileClose(HKEY k){return ERROR_SUCCESS;}
LONG WINAPI FileRemove(HKEY root,LPCSTR sub){
    if(!matches(sub)||!pathReady())return ERROR_FILE_NOT_FOUND;
    WCHAR backup[MAX_PATH];
    wcscpy(backup,settings);wcscat(backup,L".bak");
    return MoveFileExW(settings,backup,MOVEFILE_REPLACE_EXISTING)?ERROR_SUCCESS:GetLastError();
}
