#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <emmintrin.h>
#include <stdint.h>
#include <stdlib.h>

enum { W = 852, H = 480 };
typedef uint32_t Pixel;
#ifdef POP_CAMPAIGN
void CampaignFrame(HWND);
#endif
int HasSprites(void);
void FinishFrame(Pixel *dst,int width,int height,int next);
typedef struct { int i; short a,b,c,d; } Kernel;

// The game presents from its main thread. Keep the buffers between frames.
static struct {
    HDC dc;
    HBITMAP bitmap;
    HGDIOBJ old;
    Pixel *pixels, *rows, *frame;
    Kernel *horizontal, *vertical;
    BITMAPINFO info;
    int w,h;
} view;

static void releaseView(void)
{
    if (view.old) SelectObject(view.dc,view.old);
    if (view.bitmap) DeleteObject(view.bitmap);
    if (view.dc) DeleteDC(view.dc);
    free(view.frame);
    free(view.rows);
    free(view.horizontal);
    free(view.vertical);
    ZeroMemory(&view,sizeof(view));
}

// Catmull-Rom interpolation at pixel centres. Coefficients sum to 128
// even after rounding, keeping the brightness of flat areas constant.
static Kernel *makeTable(int from, int to)
{
    Kernel *table = malloc(to*sizeof(Kernel));
    if (!table) return NULL;
    for (int j=0; j<to; ++j) {
        double p = (j+0.5)*from/to - 0.5;
        p = max(0.0,min(from-1.0,p));
        Kernel *k = table+j;
        k->i = (int)p;
        double t = p - k->i;
        k->a = -(short)(64*t*(1-t)*(1-t)+0.5);
        k->d = -(short)(64*t*t*(1-t)+0.5);
        k->c = (short)(64*t*(1+t*(4-3*t))+0.5);
        k->b = 128-k->a-k->c-k->d;
    }
    return table;
}

static BOOL prepare(HDC source, int w, int h)
{
    if (w == view.w && h == view.h) return TRUE;
    releaseView();
    if (w < 4 || h < 4 || w > 8192 || h > 4608) return FALSE;
    BITMAPINFOHEADER *b = &view.info.bmiHeader;
    b->biSize=sizeof(*b);
    b->biPlanes=1;
    b->biBitCount=32;
    b->biWidth=W;
    b->biHeight=-H;
    view.dc=CreateCompatibleDC(source);
    view.bitmap=CreateDIBSection(source,&view.info,DIB_RGB_COLORS,
                                (void**)&view.pixels,NULL,0);
    if (!view.dc || !view.bitmap) goto fail;
    view.old=SelectObject(view.dc,view.bitmap);
    view.horizontal=makeTable(W,w);
    view.vertical=makeTable(H,h);
    view.rows=malloc((size_t)w*H*sizeof(Pixel));
    view.frame=malloc((size_t)w*h*sizeof(Pixel));
    if (!view.old || !view.horizontal || !view.vertical || !view.rows || !view.frame)
        goto fail;
    b->biWidth=view.w=w;
    b->biHeight=-(view.h=h);
    return TRUE;
fail:
    releaseView();
    return FALSE;
}

static __forceinline __m128i __vectorcall similar(__m128i a, __m128i b)
{
    __m128i d=_mm_or_si128(_mm_subs_epu8(a,b),_mm_subs_epu8(b,a));
    d=_mm_subs_epu8(d,_mm_set1_epi8(60));
    return _mm_cmpeq_epi32(d,_mm_setzero_si128());
}

static __forceinline __m128i __vectorcall choose(__m128i mask, __m128i a, __m128i b)
{
    return _mm_or_si128(_mm_and_si128(mask,a),_mm_andnot_si128(mask,b));
}

// Average close palette colours. At a stair step, both axes cross a
// boundary exactly once. Blend the two sides there, keeping straight
// edges, thin strokes and isolated stars sharp.
static void cleanRow(Pixel *dest, const Pixel *p)
{
    dest[0]=p[0]; dest[W-1]=p[W-1];
    for (int i=1;i<W-1;i+=4) {
        int j=min(i,W-5);
        const Pixel *s=p+j;
        __m128i m=_mm_loadu_si128((const __m128i*)s);
        __m128i l=_mm_loadu_si128((const __m128i*)(s-1));
        __m128i r=_mm_loadu_si128((const __m128i*)(s+1));
        __m128i u=_mm_loadu_si128((const __m128i*)(s-W));
        __m128i d=_mm_loadu_si128((const __m128i*)(s+W));
        __m128i ml=similar(m,l), mr=similar(m,r), mu=similar(m,u), md=similar(m,d);
        __m128i corner=_mm_and_si128(_mm_xor_si128(ml,mr),_mm_xor_si128(mu,md));
        __m128i x=_mm_avg_epu8(choose(ml,l,m),choose(mr,r,m));
        __m128i y=_mm_avg_epu8(choose(mu,u,m),choose(md,d,m));
        __m128i filtered=_mm_avg_epu8(m,_mm_avg_epu8(x,y));
        __m128i edge=_mm_avg_epu8(m,_mm_avg_epu8(_mm_avg_epu8(l,r),_mm_avg_epu8(u,d)));
        _mm_storeu_si128((__m128i*)(dest+j),choose(corner,edge,filtered));
    }
}

static __forceinline __m128i __vectorcall mix(__m128i a, __m128i b, __m128i c, __m128i d,
                                 const Kernel *k)
{
    __m128i outer=_mm_add_epi16(_mm_mullo_epi16(a,_mm_set1_epi16(k->a)),
                                _mm_mullo_epi16(d,_mm_set1_epi16(k->d)));
    __m128i mb=_mm_mullo_epi16(b,_mm_set1_epi16(k->b));
    __m128i mc=_mm_mullo_epi16(c,_mm_set1_epi16(k->c));
    // Positive overshoot can exceed signed 16-bit. Add the negative
    // lobes before saturating the last sum.
    __m128i sum=_mm_adds_epi16(_mm_adds_epi16(_mm_add_epi16(outer,_mm_set1_epi16(64)),mb),mc);
    return _mm_srai_epi16(sum,7);
}

static void upscale(void)
{
    int w=view.w;
    __m128i zero=_mm_setzero_si128();
    for (int y=0; y<H; ++y) {
        Pixel row[W+3], *p=view.pixels+y*W;
        if (y && y<H-1) cleanRow(row+1,p);
        else CopyMemory(row+1,p,W*sizeof(Pixel));
        row[0]=row[1];
        row[W+1]=row[W+2]=row[W];
        Pixel *dest=view.rows+y*w;
        for (int x=0; x<w; ++x) {
            const Kernel *k=view.horizontal+x;
            __m128i q=_mm_loadu_si128((const __m128i*)(row+k->i));
            __m128i ab=_mm_unpacklo_epi8(q,zero), cd=_mm_unpackhi_epi8(q,zero);
            __m128i col=mix(ab,_mm_srli_si128(ab,8),cd,_mm_srli_si128(cd,8),k);
            dest[x]=_mm_cvtsi128_si32(_mm_packus_epi16(col,zero));
        }
    }
    for (int y=0; y<view.h; ++y) {
        const Kernel *k=view.vertical+y;
        const Pixel *a=view.rows+w*max(0,k->i-1), *b=view.rows+w*k->i;
        const Pixel *c=view.rows+w*min(H-1,k->i+1), *d=view.rows+w*min(H-1,k->i+2);
        Pixel *dest=view.frame+y*w;
        for (int x=0; x<w; x+=4) {
            int j=min(x,w-4);
            __m128i pa=_mm_loadu_si128((const __m128i*)(a+j));
            __m128i pb=_mm_loadu_si128((const __m128i*)(b+j));
            __m128i pc=_mm_loadu_si128((const __m128i*)(c+j));
            __m128i pd=_mm_loadu_si128((const __m128i*)(d+j));
            __m128i lo=mix(_mm_unpacklo_epi8(pa,zero),_mm_unpacklo_epi8(pb,zero),
                           _mm_unpacklo_epi8(pc,zero),_mm_unpacklo_epi8(pd,zero),k);
            __m128i hi=mix(_mm_unpackhi_epi8(pa,zero),_mm_unpackhi_epi8(pb,zero),
                           _mm_unpackhi_epi8(pc,zero),_mm_unpackhi_epi8(pd,zero),k);
            _mm_storeu_si128((__m128i*)(dest+j),_mm_packus_epi16(lo,hi));
        }
    }
}

// ZGFX submits its indexed back buffer once per frame to the window DC.
BOOL WINAPI Present(HDC target, int x, int y, int w, int h, HDC source,
                    int sx, int sy, DWORD rop)
{
    RECT r;
    HWND window = WindowFromDC(target);
#ifdef POP_CAMPAIGN
    if(window && w==852 && h==480){
        CampaignFrame(window);
        FinishFrame(NULL,0,0,1);
        return TRUE;
    }
#endif
    if (!window || w != 852 || h != 480 || !GetClientRect(window, &r))
        return BitBlt(target,x,y,w,h,source,sx,sy,rop);
    int dw = r.right, dh = r.bottom;
    if (dw <= 0 || dh <= 0) {FinishFrame(NULL,0,0,0);return TRUE;}
    if (dw * 9 > dh * 16) dw = MulDiv(dh,16,9);
    else dh = MulDiv(dw,9,16);
    int left = (r.right - dw)/2, top = (r.bottom - dh)/2;
    if (dw < r.right) {
        PatBlt(target,0,0,left,dh,BLACKNESS);
        PatBlt(target,left+dw,0,r.right-left-dw,dh,BLACKNESS);
    }
    if (dh < r.bottom) {
        PatBlt(target,0,0,dw,top,BLACKNESS);
        PatBlt(target,0,top+dh,dw,r.bottom-top-dh,BLACKNESS);
    }
    static BOOL smooth=TRUE, held=FALSE;
    BOOL down=GetForegroundWindow()==window && (GetAsyncKeyState(VK_F9)&0x8000);
    if (down && !held) smooth=!smooth;
    held=down;
    if ((smooth||HasSprites()) && prepare(source,dw,dh) &&
        BitBlt(view.dc,0,0,W,H,source,sx,sy,SRCCOPY)) {
        GdiFlush();
        upscale();
        FinishFrame(view.frame,dw,dh,smooth);
        if (SetDIBitsToDevice(target,left,top,dw,dh,0,0,0,dh,
                              view.frame,&view.info,DIB_RGB_COLORS)) return TRUE;
    }
    FinishFrame(NULL,0,0,0);
    SetStretchBltMode(target,COLORONCOLOR);
    return StretchBlt(target,left,top,dw,dh,source,sx,sy,w,h,rop);
}
