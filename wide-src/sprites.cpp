#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#include <windows.h>
#include <cstdio>
#include <cstdint>
#include <cstring>
#include <algorithm>
#include <vector>
#include <unordered_map>
#include "art_codec.h"
struct Image {
    void **vtable;
    int width,height;
    void *mask;
    const unsigned *offsets;
    const unsigned char *data;
};
typedef void (__fastcall *Render)(Image*,void*,void*,int,int,int);
using Pixel=unsigned;
struct Job {const Texture *tex;int x,y;};
static Job jobs[1024];
static int count;
static bool enabled=true;
static const BYTE *mapped;
constexpr int firstFuse=520,fuseTicks=75;
static const BYTE *fuseFrames;
static std::unordered_map<unsigned,const Texture*> byKey;
static unsigned moduleBase;
static bool init(){
    moduleBase=(unsigned)GetModuleHandleA("Wide_8.dll");
    HANDLE f=CreateFileW(L"Pop.art",GENERIC_READ,FILE_SHARE_READ,nullptr,OPEN_EXISTING,0,nullptr);
    if(f==INVALID_HANDLE_VALUE)return false;
    LARGE_INTEGER size;
    if(!GetFileSizeEx(f,&size)||size.QuadPart<8+498*int(sizeof(Texture))||size.HighPart!=0){
        CloseHandle(f);
        return false;
    }
    const DWORD len=size.LowPart;
    HANDLE map=CreateFileMappingW(f,nullptr,PAGE_READONLY,0,0,nullptr);
    CloseHandle(f);
    if(!map)return false;
    mapped=(const BYTE*)MapViewOfFile(map,FILE_MAP_READ,0,0,0);
    CloseHandle(map);
    if(!mapped)return false;
    const auto header=reinterpret_cast<const unsigned*>(mapped);
    if((header[0]!=magic && header[0]!=art::magic6)||header[1]!=498)return false;
    auto t=(const Texture*)(mapped+8);
    for(int i=0;i<498;i++){
        if(t[i].id!=i+22||t[i].w<2||t[i].h<2||t[i].w>4096||t[i].h>4096||
           t[i].offset<8+498*sizeof(Texture)||t[i].offset>len||t[i].bytes>len-t[i].offset||
           (header[0]==magic && (t[i].offset%4||t[i].bytes%4))||
           t[i].x < -4096||t[i].x>4096||t[i].y < -4096||t[i].y>4096)return false;
        byKey[t[i].key]=t+i;
    }
    HMODULE dll=GetModuleHandleW(L"PopHD.dll");
    HRSRC res=FindResourceW(dll,MAKEINTRESOURCEW(385),MAKEINTRESOURCEW(10));
    if(res&&SizeofResource(dll,res)>=fuseTicks*sizeof(Texture))
        fuseFrames=(const BYTE*)LockResource(LoadResource(dll,res));
    return true;
}
static Pixel lerp(Pixel a,Pixel b,unsigned f){
    const unsigned m=0xff00ff;
    return ((((a&m)*(256-f)+(b&m)*f)>>8)&m)|
           (((((a>>8)&m)*(256-f)+((b>>8)&m)*f))&0xff00ff00);
}
struct Rendered {
    int w,h;
    std::vector<Pixel> texels;
    void size(const Texture *t,int width,int height){
        w=std::max(1,MulDiv(t->w,width,852*3));h=std::max(1,MulDiv(t->h,height,480*3));
        if(texels.size()==size_t(w*h))return;
        texels.resize(w*h);
        const BYTE *source=t->id>=firstFuse?fuseFrames:mapped;
        std::vector<Pixel> unpacked(t->w*t->h);
        if(t->bytes){
            // PHD5 files and the DLL's embedded fuse frames use raw runs.
            // PHD6 decompresses only on a cache miss.
            art::Words decoded;
            const Pixel *packed=reinterpret_cast<const Pixel*>(source+t->offset);
            size_t words=t->bytes/4;
            if(t->id<firstFuse && *reinterpret_cast<const unsigned*>(source)==art::magic6){
                if(!art::decode(source+t->offset,t->bytes,t->w,t->h,decoded))return;
                packed=decoded.data();
                words=decoded.size();
            }
            while(words>=2){
                const unsigned start=packed[0],n=packed[1];packed+=2;words-=2;
                if(start>unpacked.size()||n>unpacked.size()-start||n>words)return;
                memcpy(unpacked.data()+start,packed,n*4);packed+=n;words-=n;
            }
        }
        auto src=unpacked.data();
        for(int y=0;y<h;y++){
            int v=std::clamp(int((y+.5)*t->h*256/h)-128,0,(t->h-1)*256-1);
            auto row=src+(v>>8)*t->w;
            for(int x=0;x<w;x++){
                int u=std::clamp(int((x+.5)*t->w*256/w)-128,0,(t->w-1)*256-1);
                auto p=row+(u>>8);
                auto a=lerp(p[0],p[1],u&255);
                auto b=lerp(p[t->w],p[t->w+1],u&255);
                texels[y*w+x]=lerp(a,b,v&255);
            }
        }
    }
};
static Rendered cache[firstFuse+fuseTicks];
static size_t used;
static int cw,ch;
static void resetCache(){
    for(auto &c:cache)std::vector<Pixel>().swap(c.texels);
    used=0;
}
extern "C" int HasSprites(){return count;}
extern "C" void FinishFrame(Pixel *dst,int width,int height,int next){
    enabled=next!=0;
    if(!dst){count=0;return;}
    if(width!=cw || height!=ch){cw=width;ch=height;resetCache();}
    for(int j=0;j<count;j++){
        auto &job=jobs[j];auto t=job.tex;
        auto &r=cache[t->id];
        int x=MulDiv(job.x+t->x,width,852),y=MulDiv(job.y+t->y,height,480);
        if(x>=width||y>=height||x+MulDiv(t->w,width,2556)<0||y+MulDiv(t->h,height,1440)<0)continue;
        if(r.texels.empty()){
            if(used>48000000)resetCache();
            r.size(t,width,height);used+=r.texels.size();
        }
        int from=std::max(0,-x),stop=std::min(width-x,r.w);
        for(int i=std::max(-y,0);i<std::min(r.h,height-y);i++){
            auto src=r.texels.data()+i*r.w;
            auto dest=dst+width*(y+i);
            for(int k=from;k<stop;k++){
                unsigned p=src[k],a=p>>24;
                if(a==255)dest[x+k]=p;
                else if(a)dest[x+k]=p+lerp(dest[x+k],0,a);
            }
        }
    }
    count=0;
}
#ifdef POP_TEST
static FILE *logfile;
static unsigned calls;
#ifdef POP_TIMING
static DWORD firstPose;
#ifdef POP_CAMPAIGN
static DWORD roundFrame,stopAt=320;
extern "C" void CampaignEvent(unsigned id){
    if(FILE *log=fopen("round.txt","a")){
        fprintf(log,"%lu %u\n",roundFrame,id);
        fclose(log);
    }
}
extern "C" DWORD WINAPI CampaignClock(){
    static DWORD simulated=10000;
    return simulated+=5;
}
extern "C" void CampaignFrame(HWND window){
    if(!firstPose){
        static unsigned menus;
        if(++menus%10==0){
            int k=menus%30?VK_RETURN:VK_F1;
            PostMessageW(window,WM_KEYDOWN,k,1|(MapVirtualKeyW(k,0)<<16));
            PostMessageW(window,WM_KEYUP,k,0xc0000001|(MapVirtualKeyW(k,0)<<16));
        }
        if(menus>=1200)PostMessageW(window,WM_CLOSE,0,0);
    }else if(++roundFrame>=stopAt)PostMessageW(window,WM_CLOSE,0,0);
}
#endif
extern "C" SHORT WINAPI MotionKey(int key){
    if(!firstPose)return 0;
#ifdef POP_CAMPAIGN
    DWORD ms=roundFrame;
#else
    DWORD ms=GetTickCount()-firstPose;
#endif
    struct Step{DWORD start,end;int key;};
    static Step replay[1024];
    static int length=-1;
    if(length<0){
        length=0;
        if(FILE* input=fopen("replay.txt","r")){
            while(length<1024){
                auto &a=replay[length];
                if(fscanf(input,"%lu %lu %d",&a.start,&a.end,&a.key)!=3)break;
#ifdef POP_CAMPAIGN
                stopAt=a.end+120;
#endif
                ++length;
            }
            fclose(input);
        }
    }
    if(length){
        for(int i=0;i<length;++i){
            const auto &a=replay[i];
            if(ms>=a.start&&ms<a.end&&key==a.key)return SHORT(0x8001);
        }
        return 0;
    }
    static const Step actions[]={
        {300,413,VK_UP},{2300,2413,VK_LEFT},{3300,3413,VK_RIGHT},
        {4300,4413,VK_SPACE},{6000,6113,VK_UP},{8100,10200,VK_UP}
    };
    for(const Step &a:actions)
        if(ms>=a.start&&ms<a.end&&key==a.key)return SHORT(0x8001);
    return 0;
}
#endif
#endif
extern "C" void WINAPI DrawSprite(Image *im,void *dst,int x,int y,unsigned child){
    static const bool ready=init();
    constexpr int flags=0;
    unsigned off=(unsigned)im->vtable-moduleBase;
    unsigned id=0;
    if(ready&&enabled&&count<1024){
        if(off==0x5100&&im->data&&im->offsets&&im->width>0&&im->height>0)
            id=spriteID(im->offsets,im->data,im->width,im->height);
        if(off==0x50e0&&im->width==47&&im->height==56)id=1;
    }
    auto it=byKey.find(id);
    auto texture=it==byKey.end()?nullptr:it->second;
    // View names are four-character codes. Only the lit sequence uses
    // fu00..fu74, so an idle sparkle never shortens a fresh fuse.
    if(texture&&texture->id>=385&&texture->id<=388&&fuseFrames&&(child>>16)==0x6675){
        unsigned tens=((child>>8)&255)-'0',units=(child&255)-'0';
        if(tens<=7&&units<=9&&10*tens+units<fuseTicks)
            texture=((const Texture*)fuseFrames)+10*tens+units;
    }
#ifdef POP_TEST
    if(!logfile)logfile=fopen("draw-test.txt","w");
#ifdef POP_TIMING
    if(!firstPose&&it!=byKey.end()&&it->second->id>=275&&it->second->id<=337&&
       (it->second->id-275)%20<3)
        firstPose=GetTickCount();
#endif
#ifdef POP_CAMPAIGN
    if(logfile && firstPose && it!=byKey.end()){
        fprintf(logfile,"%lu %d %d %d\n",roundFrame,it->second->id,x,y);
        static const bool traceFuses=GetFileAttributesW(L"fuses.txt")!=INVALID_FILE_ATTRIBUTES;
        if(traceFuses&&it->second->id>=385&&it->second->id<=389){
            if(FILE *log=fopen("fuses.txt","a")){
                fprintf(log,"%lu %d %d %d %08x %d\n",roundFrame,it->second->id,x,y,child,texture->id);
                fclose(log);
            }
        }
    }
#else
    if(logfile && calls++<30000){
        fprintf(logfile,"%lu %dx%d x%d y%d f%d %08x %d\n",GetTickCount(),im->width,im->height,x,y,flags,
            id,it==byKey.end()?0:it->second->id);
#ifdef POP_TIMING
        if((calls%64)==0)fflush(logfile);
#endif
    }
#endif
#endif
    if(id&&texture){
        jobs[count++]={texture,x,y};
        return;
    }
    ((Render)im->vtable[3])(im,nullptr,dst,x,y,flags);
}
