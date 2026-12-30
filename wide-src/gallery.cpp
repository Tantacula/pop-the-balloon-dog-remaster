#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#include <windows.h>
#include <objidl.h>
#include <algorithm>
using std::min;using std::max;
#include <gdiplus.h>
#include "sprites.cpp"
#include "resources.h"
using namespace Gdiplus;
static CLSID png={0x557cf406,0x1a04,0x11d3,{0x9a,0x73,0,0,0xf8,0x1e,0xf3,0x2e}};
bool hd;
void page(const char *name,int w,int h,int cols,const vector<int>& ids, int maxscale=4,bool pairs=false){
    int n=int(ids.size()),rows=(n+cols-1)/cols;
    Bitmap sheet(w*cols,rows*h);
    Graphics g(&sheet);
    g.Clear(Color(255,17,19,25));
    FontFamily ff(L"Arial");
    Font f(&ff,14.f,FontStyleBold,UnitPixel);
    SolidBrush caption(Color(255,142,163,187));
    Pen line(Color(255,43,48,57));
    auto table=(const Texture*)(mapped+8);
    for(int k=0;k<n;k++){
        int id=ids[k];
        if(!id)continue;
        int x=w*(k%cols),y=h*(k/cols);
        auto t=table+id-22;
        auto s=sprite(id);
        int l=t->x+1,top=t->y+1,rw=t->w/3-2,rh=t->h/3-2;
        double scale=min(double(maxscale),min(double(w-10)/rw,double(h-29)/rh));
        int dw=int(scale*rw+.5),dh=int(scale*rh+.5);
        Rect dest(x+(w-dw)/2,y+(h-18-dh)/2,dw,dh);
        if(hd&&(!pairs||k%2)){
            Rendered v;v.size(t,852*3,480*3);
            Bitmap bmp(v.w,v.h,v.w*4,PixelFormat32bppPARGB,(B*)v.texels.data());
            g.SetInterpolationMode(InterpolationModeHighQualityBicubic);
            g.SetPixelOffsetMode(PixelOffsetModeHalf);
            g.DrawImage(&bmp,dest,3,3,v.w-6,v.h-6,UnitPixel);
        }else{
            Bitmap bmp(s.w,s.h,s.w*4,PixelFormat32bppARGB,(B*)s.px.data());
            g.SetInterpolationMode(InterpolationModeNearestNeighbor);
            g.SetPixelOffsetMode(PixelOffsetModeHalf);
            g.DrawImage(&bmp,dest,l,top,rw,rh,UnitPixel);
        }
        wchar_t label[64];
        if(pairs)swprintf(label,64,L"%03d   %ls",id,k%2?L"PopWide":L"1997");
        else swprintf(label,64,L"%d",id);
        g.DrawString(label,-1,&f,PointF(float(x+6),float(y+h-21)),&caption);
        g.DrawLine(&line,x,y+h-1,x+w,y+h-1);
        if(!pairs||k%2)g.DrawLine(&line,x+w-1,y,x+w-1,y+h);
    }
    wchar_t file[128];swprintf(file,128,L"check/%hs%hs.png",hd?"new-":"ref-",name);
    if(sheet.Save(file,&png)!=Ok)exit(6);
}
vector<int> range(int start,int last){vector<int> v;for(int i=start;i<=last;i++)v.push_back(i);return v;}
static void individual(const Texture* table,bool jumpOnly=false,int first=22,int last=519){
    CreateDirectoryW(L"check\\original",nullptr);
    CreateDirectoryW(L"../Gallery/World/Frames",nullptr);
    for(int id=first;id<=last;id++){
        if(jumpOnly&&(id<258||id>=338||(id-258)%20>=17))continue;
        auto t=table+id-22;
        auto s=sprite(id);
        wchar_t file[192];
        swprintf(file,192,L"check/original/%03d.png",id);
        Bitmap orig(s.w,s.h,s.w*4,PixelFormat32bppARGB,(B*)s.px.data());
        if(!jumpOnly&&first==22&&last==519&&orig.Save(file,&png)!=Ok)exit(55);
        Rendered v;v.size(t,852*3,480*3);
        Bitmap buf(v.w,v.h,v.w*4,PixelFormat32bppPARGB,(B*)v.texels.data());
        swprintf(file,192,L"../Gallery/World/Frames/%03d.png",id);
        if(buf.Save(file,&png)!=Ok)exit(56);
    }
}
static void stage(const Texture* table,int which){
    constexpr int width=1920,height=1080;
    vector<U> px(width*height,0xff000000);
    resetCache();
    if(!which){
        // Use the original star tile and the runtime compositor at Full HD.
        const B* b=media.data(), *d=b+read32(b+media.size()-8);
        for(int i=0;i<520;i++)d+=13+strlen((const char*)(d+12));
        const B* star=b+read32(d+4)+24;
        for(int y=0;y<height;y++)for(int x=0;x<width;x++){
            int u=(x*852/width+45)%128,v=(y*480/height+3)%128;
            auto p=b+1185+star[v*128+u]*4;
            if(star[v*128+u])px[y*width+x]=0xff000000|(p[0]<<16)|(p[1]<<8)|p[2];
        }
    }
    auto put=[&](int id,int cx,int cy){
        auto t=table+id-22;
        jobs[::count++]={t+0,cx-t->x-t->w/6,cy-t->y-t->h/6};
    };
    if(which==0){
        put(455,748,81);
        put(376,715,210);put(509,596,271);put(485,596,195);
        put(392,463,333);put(411,465,252);
        put(475,329,386);put(376,180,323);put(295,180,235);
        put(392,56,248);put(494,55,184);
        put(69,75,404);put(34,324,145);put(385,209,94);
        put(460,465,95);put(439,747,386);put(22,584,417);
    }else{
        put(451,426,240);
        if(which==1){
            auto t=table+454-22;
            jobs[::count++]={t,226,71};
        }else put(401,426,240);
    }
    FinishFrame(px.data(),width,height,1);
    Bitmap bitmap(width,height,width*4,PixelFormat32bppRGB,(B*)px.data());
    wchar_t file[128];swprintf(file,128,L"check/stage%d.png",which);
    if(bitmap.Save(file,&png)!=Ok)exit(57);
}
int main(int argc,char**argv){
    ULONG_PTR token;
    GdiplusStartupInput input;
    GdiplusStartup(&token,&input,nullptr);
    hd=argc>1;
    if(!SetCurrentDirectoryW(hd?L"check":L"../Win")||!init())return 2;
    if(!SetCurrentDirectoryW(hd?L"..":L"../wide-src"))return 3;
    auto table=(const Texture*)(mapped+8);
    if(argc==2 && !strcmp(argv[1],"--jumps")){individual(table,true);return 0;}
    if(argc==2 && !strcmp(argv[1],"--battery")){
        individual(table,false,23,33);
        page("battery",335,216,4,range(22,33));
        return 0;
    }
    if(argc==2 && !strcmp(argv[1],"--hives")){
        individual(table,false,34,59);
        stage(table,0);
        page("hive",325,146,4,range(34,59));
        vector<int> pairs;
        for(int i:{411,460,34,385,22,483,495,439,69,376,475,509,129,455,501}){pairs.push_back(i);pairs.push_back(i);}
        page("compare",216,209,6,pairs,4,true);
        return 0;
    }
    FILE *f=fopen("check/layout.tsv","w");
    for(int i=22;i<520;i++){
        auto t=table+i-22;auto s=sprite(i);
        fprintf(f,"%d\t%s\t%d\t%d\t%d\t%d\t%d\t%d\n",i,s.name.c_str(),s.w,s.h,t->x+1,t->y+1,t->w/3-2,t->h/3-2);
    }
    fclose(f);
    if(argc>2)individual(table);
    if(argc>2 && !strcmp(argv[2],"frames"))return 0;
    if(hd)for(int k=0;k<3;k++)stage(table,k);
    if(hd){
        page("landing",212,236,5,range(129,148),2);
        page("bark",201,218,8,range(81,112),2);
        page("changes",211,205,6,{97,97,100,100,108,108,315,315,335,335,143,143,472,472,474,474,478,478},3,true);
        page("splash",610,370,2,{500,500,451,451},3,true);
        vector<int> pairs;
        for(int i:{411,460,34,385,22,483,495,439,69,376,475,509,129,455,501}){pairs.push_back(i);pairs.push_back(i);}
        page("compare",216,209,6,pairs,4,true);
        page("moon",399,415,2,{455,455},3,true);
    }
    page("main",252,214,5,{22,24,26,34,49,69,76,376,392,509,472,473,474,475,399,385,411,439,460,483,493,455,453,497,503});
    page("animals",168,160,8,range(411,438));
    page("spikes",192,164,6,{460,461,462,463,464,465,466,467,493,494,495,483,484,485,486,487,488,489,490,491,492,385,386,387,388,389,390,391});
    page("hive",325,146,4,range(34,59));
    page("battery",335,216,4,range(22,33));
    page("machine",280,225,4,range(69,80));
    page("matches",206,200,6,range(439,450));
    page("platform",188,202,6,{376,377,392,509,399,478,508,472,473,474,475,453,393,394,476,477,506,507,338,339,340,60,61,62,63,398,459,471,482,513});
    page("screen",372,265,4,{64,65,66,67,68,400,401,402,451,452,454,496,497,498,499,500,501,502,503,504,505,514,516,519});
    page("keys",140,150,7,range(378,384));
    page("close",304,314,5,{411,412,419,424,437,460,463,483,22,34,69,77,129,133,143},7);
    page("guide",534,370,2,{68,401,496,400},1);
    page("words",718,192,2,range(402,410),2);
    page("win",624,474,2,{503,504,505,519},2);
    page("front",213,202,5,{81,89,97,105,117,129,130,135,143,148});
    page("credits",1100,760,1,{68},3);
    page("legal",446,185,3,{64,65,66,514,515,516,517,518,519});
    GdiplusShutdown(token);
}
