#pragma once
#include <windows.h>
#include <compressapi.h>
#include <algorithm>
#include <cstring>
#include <vector>
#include "atlas.h"
#pragma comment(lib, "cabinet.lib")

// PHD6 keeps the PHD5 directory and independent sprite runs. Each nonempty
// entry is a Block followed by one Windows compression stream. Offsets point
// to the Block and lengths exclude alignment padding. No temporary disk copy.
namespace art {
constexpr unsigned magic6=0x36444850;
constexpr DWORD algorithm=COMPRESS_ALGORITHM_XPRESS_HUFF;
struct Block {unsigned words, checksum;};
using Words=std::vector<unsigned>;
using Bytes=std::vector<unsigned char>;

inline bool validSize(unsigned words,int width,int height){
    // Each run stores its start, its length and at least one pixel.
    return words>=3 && words<=3u*width*height && words<=8u*1024*1024;
}

// Reversible median-edge prediction on nontransparent pixels. Above holds
// the last stored pixel in each column, even across a transparent gap.
// Run headers are copied intact. All channel operations wrap modulo 256.
template<bool decode>
bool predict(Words &runs,int width,int height){
    Words above(width);
    const unsigned area=width*height;
    unsigned previousEnd=0;
    for(size_t j=0;j<runs.size();){
        if(runs.size()-j<2)return false;
        const unsigned start=runs[j++],length=runs[j++];
        if(!length||start<previousEnd||start>=area||length>area-start||length>runs.size()-j)return false;
        previousEnd=start+length;
        unsigned left=0,corner=0,column=start%width;
        for(unsigned k=0;k<length;k++,j++){
            const unsigned up=above[column];
            unsigned input=runs[j],output=0;
            if constexpr(decode){
                const unsigned green=(input>>8)&255;
                input=(input&0xff00ff00)|((input+green)&255)|((input+(green<<16))&0xff0000);
            }
            for(int shift=0;shift<32;shift+=8){
                int x=(left>>shift)&255,y=(up>>shift)&255,z=(corner>>shift)&255;
                const int guess=std::clamp(x+y-z,std::min(x,y),std::max(x,y));
                output|=(((input>>shift)+(decode?guess:-guess))&255)<<shift;
            }
            if constexpr(!decode){
                const unsigned green=(output>>8)&255;
                output=(output&0xff00ff00)|((output-green)&255)|((output-(green<<16))&0xff0000);
            }
            runs[j]=output;
            corner=up;
            above[column]=left=decode?output:input;
            if(++column==unsigned(width))column=0;
        }
    }
    return true;
}

inline bool encode(Words runs,int width,int height,Bytes &block){
    block.clear();
    if(runs.empty())return true;
    const unsigned n=unsigned(runs.size());
    if(!validSize(n,width,height))return false;
    const Block header{n,signature(runs.data(),n)};
    if(!predict<false>(runs,width,height))return false;
    // Separate byte planes so long stretches of constant alpha and small
    // residuals can be encoded together.
    Bytes planes(n*4);
    for(unsigned c=0;c<4;c++)
        for(unsigned j=0;j<n;j++)planes[c*n+j]=BYTE(runs[j]>>(8*c));
    COMPRESSOR_HANDLE encoder=nullptr;
    if(!CreateCompressor(algorithm,nullptr,&encoder))return false;
    SIZE_T size=0;
    Compress(encoder,planes.data(),planes.size(),nullptr,0,&size);
    block.resize(sizeof(header)+size);
    std::memcpy(block.data(),&header,sizeof(header));
    const bool ok=size && Compress(encoder,planes.data(),planes.size(),
                                   block.data()+sizeof(header),size,&size);
    CloseCompressor(encoder);
    block.resize(sizeof(header)+size);
    return ok;
}

inline bool decode(const BYTE *data,unsigned bytes,int width,int height,Words &runs){
    runs.clear();
    if(!bytes)return true;
    if(bytes<=sizeof(Block))return false;
    Block header;
    std::memcpy(&header,data,sizeof(header));
    const unsigned n=header.words;
    if(!validSize(n,width,height))return false;
    Bytes planes(n*4);
    DECOMPRESSOR_HANDLE decoder=nullptr;
    if(!CreateDecompressor(algorithm,nullptr,&decoder))return false;
    SIZE_T size=0;
    const bool ok=Decompress(decoder,data+sizeof(header),bytes-sizeof(header),
                             planes.data(),planes.size(),&size)!=FALSE;
    CloseDecompressor(decoder);
    if(!ok||size!=planes.size())return false;
    runs.resize(n);
    for(unsigned j=0;j<n;j++)
        runs[j]=unsigned(planes[j])|(unsigned(planes[n+j])<<8)|
                (unsigned(planes[2*n+j])<<16)|(unsigned(planes[3*n+j])<<24);
    return predict<true>(runs,width,height)&&signature(runs.data(),n)==header.checksum;
}
} // namespace art
