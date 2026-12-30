#pragma once
static unsigned signature(const unsigned *p,int n){
    unsigned v=2166136261u;
    for(int j=0;j<n;j++)v=(v^p[j])*16777619u;
    return v;
}
struct Texture {
    unsigned key, offset, bytes;
    int id, x,y,w,h;
};
static const unsigned magic=0x35444850;
static unsigned spriteID(const unsigned *offsets,const unsigned char *data,int w,int h){
    int n=w<h?w:h;
    unsigned hash=signature(offsets,n)^w^(h<<16);
    for(unsigned i=0;i<offsets[n-1];++i)hash=(hash^data[i])*16777619u;
    return hash;
}
