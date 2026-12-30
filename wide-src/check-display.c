// Run the actual GDI Present path against off-screen surfaces of different sizes.
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <stdio.h>
#include <stdint.h>
static int cwTest,chTest;
static HWND testWindow(HDC dc){return (HWND)1;}
static BOOL testRect(HWND hwnd,RECT *r){return SetRect(r,0,0,cwTest,chTest);}
#define WindowFromDC testWindow
#define GetClientRect testRect
#include "display.c"
int setupSprites(void);
void queueSprites(void);
static HDC offscreen(int width,int height,Pixel **p,HBITMAP *bmp,HGDIOBJ *old){
    BITMAPINFO b={0};b.bmiHeader.biSize=sizeof(BITMAPINFOHEADER);
    b.bmiHeader.biWidth=width;b.bmiHeader.biHeight=-height;b.bmiHeader.biPlanes=1;
    b.bmiHeader.biBitCount=32;
    HDC dc=CreateCompatibleDC(NULL);
    *bmp=CreateDIBSection(dc,&b,DIB_RGB_COLORS,(void**)p,NULL,0);*old=SelectObject(dc,*bmp);
    return dc;
}
int main(void){
    if(!SetCurrentDirectoryW(L"check")||!setupSprites())return 2;
    int dims[][2]={{640,480},{1024,768},{1280,720},{1366,768},{1600,900},{1920,1080},
       {1920,1200},{2560,1080},{2560,1440},{3440,1440},{3840,2160},{5120,1440},{7680,4320},{1280,720}};
    Pixel *src;HBITMAP image;HGDIOBJ old;
    HDC source=offscreen(W,H,&src,&image,&old);
    if(!source||!src)return 3;
    for(int k=0;k<W*H;k++)src[k]=0x123456;
    for(int i=0;i<sizeof(dims)/sizeof(*dims);i++){
        cwTest=dims[i][0];chTest=dims[i][1];
        Pixel *dest;HBITMAP tmp;HGDIOBJ prev;
        HDC target=offscreen(cwTest,chTest,&dest,&tmp,&prev);
        if(!dest||!target)return 4;
        memset(dest,255,cwTest*chTest*4);
        queueSprites();
        BOOL shown=Present(target,0,0,W,H,source,0,0,SRCCOPY);
        GdiFlush();
        if(!shown||HasSprites())return 5;
        int dw=min(cwTest,MulDiv(chTest,16,9)),dh=min(chTest,MulDiv(cwTest,9,16));
        int left=(cwTest-dw)/2,top=(chTest-dh)/2;
        if(dw!=view.w||dh!=view.h)return 6;
        int changed=0;
        for(int y=0;y<chTest;y++)for(int x=0;x<cwTest;x++){
            Pixel p=dest[y*cwTest+x]&0xffffff;
            if(x<left||x>=left+dw||y<top||y>=top+dh){if(p)return 7;}
            else if(p!=0x123456)changed++;
        }
        if(changed<dw*dh/40||changed>dw*dh*3/4)return 8;
        if((dest[(chTest/2)*cwTest+cwTest/2]&0xffffff)==0x123456)return 9;
        printf("OK %dx%d -> %dx%d  margin %d,%d,  %d sprite pixels\n",cwTest,chTest,dw,dh,left,top,changed);
        SelectObject(target,prev);DeleteDC(target);DeleteObject(tmp);
    }
    releaseView();
    SelectObject(source,old);DeleteDC(source);DeleteObject(image);
    return 0;
}
