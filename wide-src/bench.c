#include "display.c"
#include <stdio.h>
int HasSprites(void){return 0;}
void FinishFrame(Pixel *dst,int width,int height,int next){}
int main(void){
    if (!prepare(NULL,1920,1080)) return 1;
    for (int k=0;k<256;k+=5){
        Pixel v=k*0x010101;
        for(int j=0;j<W*H;++j) view.pixels[j]=v;
        upscale();
        for(int x=0;x<1920*1080;x+=137) if (view.frame[x]!=v) {printf("bad constant %d at %d: %x\n",k,x,view.frame[x]);return 2;}
    }
    puts("Constant colours OK");
    LARGE_INTEGER f,t0,t1;
    QueryPerformanceFrequency(&f);
    for(int pct=25;pct<=100;pct+=75){
        for(int i=0;i<W*H;i++) view.pixels[i]=i%100<pct?rand()*14145u&0xffffff:0;
        QueryPerformanceCounter(&t0);
        for(int j=0;j<50;j++) upscale();
        QueryPerformanceCounter(&t1);
        printf("%d%% coverage, %.2f ms/frame\n",pct,(t1.QuadPart-t0.QuadPart)*20.0/f.QuadPart);
    }
    releaseView();
    return 0;
}
