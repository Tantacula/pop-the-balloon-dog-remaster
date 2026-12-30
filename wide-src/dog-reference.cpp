#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#include <windows.h>
#include <objidl.h>
#include <algorithm>
using std::min;
using std::max;
#include <gdiplus.h>
#include "resources.h"
using namespace Gdiplus;
int main(){
    FILE *bounds=fopen("check/bounds.txt","w");
    for(int id=81;id<=375;id++){
        auto s=sprite(id);
        int l=s.w,t=s.h,r=0,b=0;
        for(int y=1;y<s.h-1;y++)for(int x=1;x<s.w-1;x++){
            if(!s.px[y*s.w+x])continue;
            if(!s.px[(y-1)*s.w+x]&&!s.px[(y+1)*s.w+x])continue;
            l=min(x,l);t=min(y,t);r=max(x,r);b=max(y,b);
        }
        fprintf(bounds,"%d %d %d %d %d\n",id,l,t,r+1,b+1);
    }
    fclose(bounds);
    ULONG_PTR token;
    GdiplusStartupInput input;
    GdiplusStartup(&token,&input,nullptr);
    CLSID png={0x557cf406,0x1a04,0x11d3,{0x9a,0x73,0,0,0xf8,0x1e,0xf3,0x2e}};
    for(int group=0;group<5;group++){
        int n=group==4?4:80,cols=group==4?2:10;
        int k=group==4?5:1;
        Bitmap page(200*cols*k,160*(n/cols)*k);
        Graphics g(&page);
        g.Clear(Color(255,24,24,24));
        FontFamily font(L"Arial");
        Font label(&font,12.f);
        SolidBrush gray(Color(255,160,160,160));
        Pen grid(Color(255,55,55,55));
        g.SetInterpolationMode(InterpolationModeNearestNeighbor);
        g.SetPixelOffsetMode(PixelOffsetModeHalf);
        for(int i=0;i<n;i++){
            int id=group==4?275+20*i:81+80*group+i;
            if(id>375)break;
            auto s=sprite(id);
            int x=i%cols*200*k,y=i/cols*160*k;
            if(group<4)printf("%d %s %dx%d\n",id,s.name.c_str(),s.w,s.h);
            Bitmap src(s.w,s.h,s.w*4,PixelFormat32bppARGB,(B*)s.px.data());
            g.DrawImage(&src,Rect(x,y,s.w*k,s.h*k),0,0,s.w,s.h,UnitPixel);
            wchar_t str[64];swprintf(str,64,L"%d %hs",id,s.name.c_str());
            g.DrawString(str,-1,&label,PointF(float(x+2),float(y+160*k-20)),&gray);
            if(group==4){
                for(int j=0;j<200;j+=10){
                    g.DrawLine(&grid,x+j*k,y,x+j*k,y+160*k);
                    swprintf(str,64,L"%d",j);
                    g.DrawString(str,-1,&label,PointF(float(x+j*k),float(y+105)),&gray);
                }
                for(int j=0;j<160;j+=10){
                    g.DrawLine(&grid,x,y+j*k,x+200*k,y+j*k);
                    swprintf(str,64,L"%d",j);
                    g.DrawString(str,-1,&label,PointF(float(x+192),float(y+j*k)),&gray);
                }
            }
        }
        wchar_t dst[64];swprintf(dst,64,L"check/ref%d.png",group);
        page.Save(dst,&png);
    }
    GdiplusShutdown(token);
}
