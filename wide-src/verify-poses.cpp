#include "sprites.cpp"
#include "resources.h"
#include <cmath>
// Follow 50% coverage crossings near horizontal and vertical tangents.
// Measure short-range changes of slope, excluding corners and narrow gaps.
struct EdgeStats {
    double sum=0;
    int n=0;
    void add(const Rendered &v){
        auto p=v.texels.data();
        for(int axis=0;axis<2;axis++){
            int along=axis?v.w:1,across=axis?1:v.w;
            for(int y=4;y<v.h-4;y++)for(int x=4;x<v.w-4;x++){
                auto q=p+x+y*v.w;
                if((*q>>24)>=128 || (q[across]>>24)<128)continue;
                float d[5]={};
                bool ok=true;
                for(int i=-2;i<=2;i++){
                    for(int j=-3;j<=4;j++){
                        unsigned a=q[i*along+j*across]>>24;
                        if((j==-3&&a>0)||(j==4&&a<255))ok=false;
                        d[i+2]+=a/255.f;
                    }
                    if(i>-2&&fabs(d[i+2]-d[i+1])>1.05)ok=false;
                }
                if(ok){sum+=fabs(d[0]-2*d[2]+d[4]);n++;}
            }
        }
    }
    double mean()const{return n?sum/n:0;}
};
int main(int argc,char **argv){
    if(!SetCurrentDirectoryW(L"check")||!init())return 2;
    if(!SetCurrentDirectoryW(L".."))return 3;
    const BYTE* current=mapped;
    vector<BYTE> previous;
    if(argc>1){
        FILE *old=fopen(argv[1],"rb");
        if(!old)return 7;
        fseek(old,0,SEEK_END);
        previous.resize(ftell(old));rewind(old);
        if(fread(previous.data(),1,previous.size(),old)!=previous.size())return 8;
        fclose(old);
    }
    EdgeStats before,after;
    int total=0,lost=0,extra=0,deep=0;
    auto table=(const Texture*)(mapped+8);
    for(int id=81;id<=375;id++){
        auto orig=sprite(id);
        auto t=table+id-22;
        if(t->id!=id || t->key!=spriteID((const U*)(orig.data+orig.sz),orig.data,orig.w,orig.h))return 5;
        Rendered view;
        view.size(t,852*3,480*3);
        if(!previous.empty()){
            mapped=previous.data();
            auto old=(const Texture*)(mapped+8)+id-22;
            if(old->key!=t->key||old->x!=t->x||old->y!=t->y||old->w!=t->w||old->h!=t->h)return 9;
            Rendered prev;
            prev.size(old,852*3,480*3);
            mapped=current;
            before.add(prev);
            after.add(view);
        }
        for(auto p:view.texels){
            unsigned a=p>>24;
            if((p&255)>a || ((p>>8)&255)>a || ((p>>16)&255)>a)return 6;
        }
        for(int y=0;y<orig.h;y++)for(int x=0;x<orig.w;x++){
            if(id==297&&y>134)continue;
            int u=(x-t->x)*3+1,v=(y-t->y)*3+1;
            bool src=orig.px[y*orig.w+x]!=0;
            bool dst=u>=0&&u<view.w&&v>=0&&v<view.h&&(view.texels[v*view.w+u]>>24)>=128;
            total+=src;lost+=src&&!dst;extra+=dst&&!src;
            if(src!=dst){
                bool boundary=false;
                for(int j=max(0,y-1);j<=min(y+1,orig.h-1);j++)
                    for(int i=max(0,x-1);i<=min(x+1,orig.w-1);i++)
                        boundary|=(orig.px[j*orig.w+i]!=0)!=src;
                deep+=!boundary;
            }
        }
    }
    printf("295 frames, %d original foreground samples, %d lost, %d added\n",total,lost,extra);
    printf("Changes outside one-pixel boundary: %d. Edge variation %.4f -> %.4f\n",deep,before.mean(),after.mean());
    auto put=[](int id,int x,int y){
        Sprite s=sprite(id);
        auto key=spriteID((const U*)(s.data+s.sz),s.data,s.w,s.h);
        auto t=byKey.at(key);
        if(t->id!=id)exit(4);
        jobs[::count++]={t,x,y};
    };
    constexpr int width=852*3,height=480*3;
    vector<U> px(width*height);
    for(int phase=2;phase>=0;--phase){
        fill(px.begin(),px.end(),0);
        for(int dir=0;dir<4;dir++){
            int x=80+(dir%2)*300,y=60+(dir/2)*126;
            int id=275+dir*20+phase;
            auto orig=sprite(id);
            for(int j=0;j<orig.h;j++)for(int i=0;i<orig.w;i++){
                U c=orig.px[j*orig.w+i];
                if(!c)continue;
                for(int dy=0;dy<3;dy++)for(int dx=0;dx<3;dx++){
                    int u=3*(x-100+i)+dx,v=3*(y-83+j)+dy;
                    if(u>=0&&v>=0&&u<width&&v<height)px[v*width+u]=c;
                }
            }
            put(id,x+150-100,y-83);
        }
        FinishFrame(px.data(),width,height,1);
    }
    const int w=1800,h=756;
    auto save=[&](const char *name,int cols,int rows,int stride){
        U hdr[]={54+4*U(cols*rows),0,54,40,U(cols),U(-rows),0x200001,0,0,0,0,0,0};
        FILE *f=fopen(name,"wb");
        fwrite("BM",1,2,f);fwrite(hdr,4,13,f);
        for(int y=0;y<rows;y++)fwrite(&px[y*stride],4,cols,f);
        fclose(f);
    };
    save("poses.bmp",w,h,width);
    if(!previous.empty()){
        for(int y=0;y<h;y++)for(int x=0;x<w;x+=900)fill_n(&px[y*width+x],450,0);
        mapped=previous.data();
        auto old=(const Texture*)(mapped+8);
        resetCache();
        for(int dir=0;dir<4;dir++){
            int x=80+(dir%2)*300,y=60+(dir/2)*126;
            jobs[::count++]={old+275+dir*20-22,x-100,y-83};
        }
        FinishFrame(px.data(),width,height,1);
        save("check/edges.bmp",w,h,width);
        mapped=current;
        resetCache();
        // Same four pairs after the game's final resize to Full HD.
        fill(px.begin(),px.end(),0);
        for(int version=0;version<2;version++){
            mapped=version?current:previous.data();
            auto atlas=(const Texture*)(mapped+8);
            resetCache();
            for(int dir=0;dir<4;dir++){
                int x=80+(dir%2)*300+version*150,y=60+(dir/2)*126;
                jobs[::count++]={atlas+275+dir*20-22,x-100,y-83};
            }
            FinishFrame(px.data(),1920,1080,1);
        }
        save("check/fullhd.bmp",1352,568,1920);
        resetCache();
        // Check the return from a flip, the landing and the idle tail wag.
        if(argc>2){
            FILE *f=fopen(argv[2],"rb");
            if(!f)return 11;
            fseek(f,0,SEEK_END);
            previous.resize(ftell(f));rewind(f);
            if(fread(previous.data(),1,previous.size(),f)!=previous.size())return 12;
            fclose(f);
            fill(px.begin(),px.end(),0);
            int poses[]={197,198,294,295,296,297};
            for(int version=0;version<2;version++){
                mapped=version?current:previous.data();
                auto atlas=(const Texture*)(mapped+8);
                resetCache();
                for(int i=0;i<6;i++)jobs[::count++]={atlas+poses[i]-22,114*i-47,116*version-28};
                FinishFrame(px.data(),1920,1080,1);
            }
            save("check/paws.bmp",1542,522,1920);
            mapped=current;
            resetCache();
        }
    }
    fill(px.begin(),px.end(),0);
    int frames[]={82,112,149,173,212,246,265,281,307,323,349,362};
    for(int i=0;i<12;i++)put(frames[i],i%4*210+5,i/4*160+8);
    FinishFrame(px.data(),1920,1080,1);
    save("check/motion.bmp",1920,1080,1920);
    for(int page=0;page<4;page++){
        constexpr int stride=1440;
        // Draw the same sprites at 1x in a contact sheet with room to inspect each pose.
        fill(px.begin(),px.end(),0);
        for(int i=0;i<80;i++){
            int id=81+80*page+i;
            if(id>375)break;
            auto t=table+id-22;
            Rendered v;
            v.size(t,852,480);
            int x=(i%10)*144+72-v.w/2;
            int y=(i/10)*144+72-v.h/2;
            if(v.w>144||v.h>144)continue;
            for(int j=0;j<v.h;j++)copy_n(v.texels.data()+j*v.w,v.w,px.data()+stride*(y+j)+x);
        }
        char name[60];sprintf(name,"check/sheet%d.bmp",page);
        save(name,stride,1152,stride);
    }
    fill(px.begin(),px.end(),0);
    for(int i=0;i<20;i++){
        auto t=table+129+i-22;
        Rendered v;v.size(t,852,480);
        for(int j=0;j<v.h;j++)copy_n(v.texels.data()+j*v.w,v.w,px.data()+960*((i/5)*224+j)+192*(i%5));
    }
    save("check/machines.bmp",960,896,960);
}
