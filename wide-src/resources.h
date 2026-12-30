#pragma once
#include <cstdio>
#include <vector>
#include <string>
#include <stdint.h>
#include <cstring>
#include <cstdlib>
#include <algorithm>
using namespace std;
using U=uint32_t;
using B=unsigned char;
inline unsigned read32(const B* p){unsigned n;memcpy(&n,p,4);return n;}
inline int read16(const B* p){return p[0]+256*p[1];}
struct Sprite {
    int w,h,id,sz;
    const B *data;
    string name;
    vector<U> px;
};
static vector<B> media;
static Sprite sprite(int id){
    if(media.empty()){
        FILE *f=fopen("../src/Original/media.dat","rb");
        if(!f)exit(1);
        media.resize(3949856);
        if(fread(media.data(),1,media.size(),f)!=media.size())exit(2);
        fclose(f);
    }
    const B *b=media.data(), *d=b+read32(b+media.size()-8);
    for(int i=0;i<id;i++)d+=13+strlen((const char*)(d+12));
    const B *x=b+read32(d+4);
    int size=read32(d+8);
    const B *info=x+read32(x+size-20);
    const B *data=x+8;
    if(memcmp(info,"INFO",4)==0)exit(3);
    bool raw=memcmp(x+size-28,"RBYT",4)==0;
    if(raw){info=x+8;data=x+24;}
    int w=read16(info+4),h=read16(info+6);
    int len=raw?read32(x+size-36):read32(x+size-48);
    if(w<1||w>1024||h<1||h>800||len>size){printf("bad %d %d %d %d\n",id,w,h,len);exit(4);}
    Sprite s={w,h,id,len,data,(const char*)d+12,vector<U>(w*h)};
    auto range=[&](int a,int z){return id>=a&&id<=z;};
    bool menu=range(60,68)||range(378,384)||range(395,398)||range(400,410)
        ||range(451,454)||range(456,459)||range(468,471)||range(479,482)
        ||range(496,505)||range(510,519);
    const B* pal=b+(menu?125:1185);
    for(int y=0;y<h;y++){
        const B* row=data+(raw?y*((w+3)&~3):read32(data+len+4*y));
        for(int i=0;i<w;){
            int op=raw?254:*row++, n=raw?w:*row++;
            if(!n||i+n>w||(op!=254&&op!=255)){printf("row %d %d %d %d %d %d\n",id,y,i,w,op,n);exit(5);}
            if(op==254)for(int j=0;j<n;j++){
                int color=*row++;
                const B *p=pal+4*color;
                s.px[y*w+i+j]=0xff000000|(p[0]<<16)|(p[1]<<8)|p[2];
            }
            i+=n;
        }
    }
    return s;
}


