// Offline HD sprite compiler. All coordinates in logical game pixels.
#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#include <windows.h>
#include <objidl.h>
#include <algorithm>
using std::min;
using std::max;
#include <gdiplus.h>
#include <cmath>
#include <array>
#include "resources.h"
#include "art_codec.h"
using namespace Gdiplus;
constexpr int scale=3;
using P=PointF;
P lerp(P a,P b,float u){return P(a.X+u*(b.X-a.X),a.Y+u*(b.Y-a.Y));}
static bool visible(const Sprite &s,int x,int y){
    return unsigned(x)<unsigned(s.w)&&unsigned(y)<unsigned(s.h)&&s.px[y*s.w+x]>>24;
}
// Fit each closed contour as a whole, including the wraparound joint.
// Minimize distance to the edge midpoints plus a penalty on squared
// second differences. Fold the ring into 0,n-1,1,n-2,... to keep the
// Cholesky factor five diagonals wide for both coordinates.
static void fitContour(vector<P>& loop){
    int n=int(loop.size());
    if(n<10)return;
    auto row=[n](int i){return min(2*i,2*(n-i)-1);};
    vector<P> source(n);
    for(int i=0;i<n;++i)source[i]=lerp(loop[i],loop[(i+1)%n],.5f);
    struct Row {double l[5]={},x=0,y=0;};
    for(int pass=0;pass<2;++pass){
        vector<Row> a(n);
        auto at=[&](int i,int j)->double&{return a[i].l[i-j];};
        for(int i=0;i<n;++i){
            int prev=(i+n-1)%n,next=(i+1)%n;
            int k=row(i);
            a[k].x=source[i].X;a[k].y=source[i].Y;
            at(k,k)+=1;
            // Learn the location of tight bends from the first gentle fit.
            // Keep them flexible while spanning many steps on long arcs.
            double weight=5;
            if(pass){
                // Estimate the turn across a neighbourhood so a rounded
                // paw does not concentrate all its curvature at one knot.
                double bend=0;
                for(int j=-4;j<=4;j++){
                    int p=(i+n+j)%n;
                    P d=loop[(p+n-1)%n]+loop[(p+1)%n]-loop[p]-loop[p];
                    bend+=(5-abs(j))*(d.X*d.X+d.Y*d.Y);
                }
                bend/=25*.012;
                weight=1.8+200/(1+bend*bend);
            }
            int idx[]={row(prev),k,row(next)};
            int coeff[]={1,-2,1};
            for(int u=0;u<3;u++)for(int v=0;v<3;v++)if(idx[u]>=idx[v])
                at(idx[u],idx[v])+=weight*coeff[u]*coeff[v];
        }
        for(int i=0;i<n;i++){
            int start=max(0,i-4);
            for(int j=start;j<=i;j++){
                double v=at(i,j);
                for(int k=start;k<j;k++)v-=at(i,k)*at(j,k);
                at(i,j)=i==j?sqrt(v):v/at(j,j);
            }
            for(int j=start;j<i;j++){
                a[i].x-=at(i,j)*a[j].x;
                a[i].y-=at(i,j)*a[j].y;
            }
            a[i].x/=at(i,i);a[i].y/=at(i,i);
        }
        for(int i=n-1;i>=0;i--){
            for(int j=i+1;j<=min(n-1,i+4);j++){
                a[i].x-=at(j,i)*a[j].x;
                a[i].y-=at(j,i)*a[j].y;
            }
            a[i].x/=at(i,i);a[i].y/=at(i,i);
        }
        for(int i=0;i<n;i++)loop[i]=P(float(a[row(i)].x),float(a[row(i)].y));
    }
}
// Integrate coverage over the footprint of each atlas pixel. Only
// coverage is supersampled, so the shading and glints keep their detail.
static void dogMask(GraphicsPath& path,vector<U>& buf,int w,int h,int left,int top){
    constexpr int ss=4;
    int pitch=w*ss;
    vector<U> sub(pitch*h*ss);
    Bitmap mask(pitch,h*ss,pitch*4,PixelFormat32bppPARGB,(B*)sub.data());
    {
        Graphics g(&mask);
        g.SetSmoothingMode(SmoothingModeAntiAlias);
        g.SetPixelOffsetMode(PixelOffsetModeHalf);
        g.ScaleTransform(scale*ss,scale*ss);
        g.TranslateTransform(float(1-left),float(1-top));
        SolidBrush white(Gdiplus::Color(255,255,255,255));
        g.FillPath(&white,&path);
    }
    for(int y=0;y<h;y++)for(int x=0;x<w;x++){
        unsigned sum=0;
        for(int j=0;j<ss;j++)for(int i=0;i<ss;i++)
            sum+=sub[(y*ss+j)*pitch+x*ss+i]>>24;
        buf[y*w+x]=((sum+ss*ss/2)/(ss*ss))<<24;
    }
}
// Trace loops including holes. Fit smooth cubic segments through relaxed
// outlines. Preserve sharp turns in small letters with a shorter radius.
void outlines(const Sprite &s,GraphicsPath &path) {
    int pitch=s.w+1;
    vector<B> edges(pitch*(s.h+1));
    int delta[]={1,pitch,-1,-pitch};
    for(int y=0;y<s.h;y++)for(int x=0;x<s.w;x++)if(visible(s,x,y)){
        int j=y*pitch+x;
        if(!visible(s,x,y-1))edges[j]|=1;
        if(!visible(s,x+1,y))edges[j+1]|=2;
        if(!visible(s,x,y+1))edges[j+pitch+1]|=4;
        if(!visible(s,x-1,y))edges[j+pitch]|=8;
    }
    for(int a=0;a<(int)edges.size();a++)while(edges[a]){
        int j=a,d=0;
        vector<P> loop;
        do{
            loop.emplace_back(float(j%pitch),float(j/pitch));
            int next=(d+1)&3;
            while(!(edges[j]&(1<<next))) next=(next+3)&3;
            d=next;edges[j]&=~(1<<d);
            j+=delta[d];
        }while(j!=a);
        int n=(int)loop.size();
        bool dog=s.id>=81&&s.id<=375;
        bool broad=n>120 && !dog && (s.id==451||s.name.find("Wipe")!=string::npos||s.name.find("Title")!=string::npos);
        int passes=n<12?0:broad?6:2;
        if(dog){fitContour(loop);passes=0;}
        for(int k=0;k<passes;k++){
            vector<P> t(loop);
            for(int i=0;i<n;i++){
                P adj=lerp(t[(i+n-1)%n],t[(i+1)%n],.5f);
                loop[i]=lerp(t[i],adj,.5f);
            }
        }
        vector<P> nodes;
        for(int i=0;i<n;i+=broad?3:1)nodes.push_back(loop[i]);
        path.StartFigure();
        int count=int(nodes.size());
        for(int i=0;i<count;i++){
            P q=nodes[i];
            P from=lerp(nodes[(i+count-1)%count],q,.5f);
            P to=lerp(q,nodes[(i+1)%count],.5f);
            path.AddBezier(from,lerp(from,q,.66667f),lerp(to,q,.66667f),to);
        }
        path.CloseFigure();
    }
}
int byteval(float f){return std::clamp(int(f+.5f),0,255);}
U premul(float r,float g,float b,int a){
    float k=a/255.f;
    return (U(a)<<24)|(byteval(std::clamp(r,0.f,255.f)*k)<<16)|
           (byteval(std::clamp(g,0.f,255.f)*k)<<8)|byteval(std::clamp(b,0.f,255.f)*k);
}
struct Pigment {
    float r=0,g=0,b=0;
    Pigment()=default;
    Pigment(U p):r(float((p>>16)&255)),g(float((p>>8)&255)),b(float(p&255)){}
    void add(Pigment c,float v){r+=c.r*v;g+=c.g*v;b+=c.b*v;}
    void mul(float v){r*=v;g*=v;b*=v;}
};
// The original renderer baked refraction, eye highlights and shadows into
// a single indexed image. Recover the direction of those features from
// local colour gradients. Sample along a ridge more than across it.
struct Tensor {
    float xx=0,xy=0,yy=0;
};
// Model specular reflections separately from the orange body. Original
// light spots act as samples of the reflected light source. Trace its
// bright core as a continuous level set, with a much softer outer lobe.
struct Reflection {
    float light=0;
    float weight=0;
    void add(Pigment p,float d){
        float u=max(0.f,1.f-d*.105f);
        float w=u*u*u*u*u*u;
        float value=clamp((p.g-106.f+.28f*p.b)/140.f,0.f,1.f);
        light+=w*value;
        weight+=w;
    }
    static float smooth(float u){
        u=clamp(u,0.f,1.f);
        return u*u*(3.f-2.f*u);
    }
    void apply(Pigment &c)const{
        if(weight<=0||light<=0)return;
        float v=light/weight;
        float lobe=.18f*smooth((v-.04f)*2.0f);
        float core=(.29f+.40f*v)*smooth((v-.34f)*5.8f);
        c.mul(1-lobe-core);
        c.add(Pigment(0xffb455),lobe);
        c.add(Pigment(0xffffef),core);
    }
};
// These two pairs of small balloon lobes occupy the same locations on
// all three tail frames. Shade them inside the original silhouette.
static void eyeLobe(Pigment& c,float u,float v){
    if(fabsf(u)>1.65f||fabsf(v)>1.65f)return;
    float r2=u*u+v*v;
    float coverage=Reflection::smooth((1.09f-r2)*4.f);
    float contact=sqrtf((u-.04f)*(u-.04f)+(v-.14f)*(v-.14f))-1.f;
    float shadow=expf(-contact*contact*21.f)*clamp(.17f+.16f*v+.04f*u,0.f,.38f);
    c.mul(1.f-shadow);
    if(!coverage)return;
    float z=sqrtf(max(0.f,1.f-r2));
    float diffuse=clamp(.71f*z-.38f*u-.57f*v,0.f,1.f);
    float bounce=max(0.f,v)*expf(-30.f*(z-.48f)*(z-.48f));
    float spot=(u+.29f)*(u+.29f)+1.4f*(v+.39f)*(v+.39f);
    float gloss=.27f*expf(-8.f*spot)+.69f*expf(-30.f*spot);
    Pigment body;
    body.r=148+135*diffuse+69*bounce;
    body.g=39+71*diffuse+27*bounce;
    body.b=2+7*diffuse+5*bounce;
    body.mul(1-gloss);body.add(Pigment(0xfff5cc),gloss);
    float amount=.71f*coverage;
    c.mul(1-amount);c.add(body,amount);
}
struct Latex {
    const Sprite &s;
    vector<Tensor> field;
    vector<Pigment> tones;
    Latex(const Sprite &src):s(src),field(s.px.size()),tones(s.px.size()){
        vector<float> light(s.px.size());
        for(size_t i=0;i<light.size();i++){
            Pigment c(s.px[i]);
            light[i]=.33f*c.r+.54f*c.g+.13f*c.b;
        }
        for(int y=0;y<s.h;y++)for(int x=0;x<s.w;x++){
            if(!visible(s,x,y))continue;
            int k=y*s.w+x;
            // Merge palette dithering in gentle gradients. Reject neighbours
            // across a large brightness step, especially small reflections.
            float norm=0;
            Pigment local;
            for(int j=y-2;j<=y+2;j++)for(int i=x-2;i<=x+2;i++){
                if(!visible(s,i,j))continue;
                int z=j*s.w+i;
                float d=(light[z]-light[k])/28.f;
                float t=1.f+.29f*((i-x)*(i-x)+(j-y)*(j-y))+d*d;
                float w=1.f/(t*t);
                local.add(Pigment(s.px[z]),w);norm+=w;
            }
            local.mul(.88f/norm);
            local.add(Pigment(s.px[k]),.12f);
            tones[k]=local;
            auto sample=[&](int u,int v){
                return visible(s,u,v)?light[v*s.w+u]:light[k];
            };
            float a=sample(x+1,y)-sample(x-1,y);
            float b=sample(x,y+1)-sample(x,y-1);
            field[k]={a*a,a*b,b*b};
        }
    }
    U sample(float x,float y,int alpha,float fresnel)const{
        int ix=int(floorf(x)), iy=int(floorf(y));
        Tensor m;
        float nx=0,ny=0,outside=0;
        for(int j=iy-1;j<=iy+2;j++)for(int i=ix-1;i<=ix+2;i++){
            float dx=x-i,dy=y-j;
            float t=max(0.f,1.f-.19f*(dx*dx+dy*dy));
            if(!visible(s,i,j)){
                nx+=dx*t*t;ny+=dy*t*t;outside+=t*t;
                continue;
            }
            const Tensor &g=field[j*s.w+i];
            m.xx+=g.xx*t*t;m.xy+=g.xy*t*t;m.yy+=g.yy*t*t;
        }
        float a=(m.xx-m.yy)/(m.xx+m.yy+900.f);
        float b=2*m.xy/(m.xx+m.yy+900.f);
        float strength=sqrtf(a*a+b*b);
        Reflection reflection;
        Pigment backdrop;
        float mass=0;
        Pigment c,soft;
        float sum=0,total=0;
        for(int j=iy-2;j<=iy+3;j++)for(int i=ix-2;i<=ix+3;i++){
            if(!visible(s,i,j))continue;
            float dx=x-i,dy=y-j;
            float d=dx*dx+dy*dy;
            reflection.add(Pigment(s.px[j*s.w+i]),d);
            float weight=max(0.f,1.f-d*.09f);
            backdrop.add(tones[j*s.w+i],weight);mass+=weight;
            float along=(2.f+.30f*strength)*d+1.6f*(a*(dx*dx-dy*dy)+2*b*dx*dy);
            float t=max(0.f,1.f-along*.125f);
            float w=t*t*t*t;
            if(w<=0)continue;
            Pigment p=tones[j*s.w+i];
            soft.add(p,w);total+=w;
            c.add(p,w*w);sum+=w*w;
        }
        // The palette also contains a dark, stair-stepped fringe. Sample
        // its colour along the local tangent, leaving coverage untouched.
        Pigment rim;
        float blend=clamp((outside-.24f)*.49f,0.f,.96f);
        if(blend>0 || sum<.000001f){
            float norm=1.f/sqrtf(nx*nx+ny*ny+.0001f);
            nx*=norm;ny*=norm;
            float rimMass=0;
            for(int j=iy-3;j<=iy+4;j++)for(int i=ix-3;i<=ix+4;i++){
                if(!visible(s,i,j))continue;
                float dx=i-x,dy=j-y;
                float normal=dx*nx+dy*ny-.15f;
                float u=max(0.f,1.f-.044f*(dx*dx+dy*dy)-.20f*normal*normal);
                float w=u*u*u*u;
                rim.add(tones[j*s.w+i],w);rimMass+=w;
            }
            if(rimMass>0)rim.mul(1.f/rimMass);
            else blend=0;
            if(sum<.000001f)return premul(rim.r,rim.g,rim.b,alpha);
        }
        c.mul(1.f/sum);soft.mul(1.f/total);
        // Keep the tonal separation between overlapping limbs. Work in
        // straight colour here, premultiplying only once at the very end.
        auto detail=[blend](float v,float low,float edge){
            return (v+clamp(.65f*(v-low),-9.f,9.f))*(1-blend)+blend*edge;
        };
        c.r=detail(c.r,soft.r,rim.r);
        c.g=detail(c.g,soft.g,rim.g);
        c.b=detail(c.b,soft.b,rim.b);
        if(mass>0){
            backdrop.mul(1.f/mass);
            float contrast=.44f*(c.r-backdrop.r)+.56f*(c.g-backdrop.g);
            float relief=clamp(.79f*contrast,-26.f,20.f);
            c.r+=relief;c.g+=relief*.68f;c.b+=relief*.19f;
        }
        reflection.apply(c);
        if(s.id>=315&&s.id<=317){
            eyeLobe(c,(x-80.45f)/2.03f,(y-62.3f)/2.51f);
            eyeLobe(c,(x-86.2f)/2.84f,(y-64.5f)/3.02f);
        }else if(s.id>=335&&s.id<=337){
            eyeLobe(c,(x-112.6f)/2.24f,(y-61.1f)/2.62f);
            eyeLobe(c,(x-104.9f)/2.88f,(y-63.4f)/3.02f);
        }
        // Thin internal edge reflection follows the fitted curve, including
        // concave folds. Its width is measured in high resolution texels.
        c.mul(1.f-.26f*fresnel);
        c.add(Pigment(0xffad48),.26f*fresnel);
        return premul(c.r,c.g,c.b,alpha);
    }
};
U shade(const Sprite &s,float x,float y,int alpha){
    int ix=int(floorf(x)), iy=int(floorf(y));
    Pigment c;float sum=0;
    for(int yy=iy-1;yy<=iy+2;yy++)for(int xx=ix-1;xx<=ix+2;xx++){
        if(!visible(s,xx,yy))continue;
        float dx=x-xx,dy=y-yy;
        float d=dx*dx+dy*dy;
        float t=std::max(0.f,1.f-d*.43f);
        float w=t*t*t*t;
        c.add(Pigment(s.px[yy*s.w+xx]),w);sum+=w;
    }
    if(sum<=.00001f)return 0;
    c.mul(1.f/sum);
    return premul(c.r,c.g,c.b,alpha);
}
struct PlatformArt {
    Bitmap art;
    Rect box[4];
    PlatformArt(const wchar_t *path):art(path){
        if(art.GetLastStatus()!=Ok)exit(6);
        for(int k=0;k<4;k++){
            int w=art.GetWidth()/2,h=art.GetHeight()/2,l=w*2,r=0,t=h*2,b=0;
            for(int j=0;j<h;j++)for(int i=0;i<w;i++){
                int x=(k%2)*w+i,y=(k/2)*h+j;
                Gdiplus::Color c;art.GetPixel(x,y,&c);
                if(c.GetA()>160){l=min(l,x);r=max(r,x);t=min(t,y);b=max(b,y);}
            }
            box[k]=Rect(l,t,r-l+1,b-t+1);
        }
    }
};

static void button(Graphics &g,float cx,float cy,float rx,float ry,int k,float angle){
    auto state=g.Save();
    g.TranslateTransform(cx,cy);g.RotateTransform(angle);
    static const U tint[]={0x55ff67,0x596dff,0xd667fc,0xff6822,0xff404f};
    Pigment c(tint[k]);
    GraphicsPath disk;
    disk.AddEllipse(-rx,-ry,2*rx,2*ry);
    LinearGradientBrush fill(PointF(-rx*.72f,-ry*.74f),PointF(rx*.72f,ry*.74f),
                        Gdiplus::Color(255,255,255,255),Gdiplus::Color(255,0,0,0));
    Gdiplus::Color colors[7];
    float stops[]={0,.15f,.31f,.56f,.76f,.91f,1};
    float light[]={.87f,1.f,.82f,.41f,.59f,1.f,.78f};
    for(int i=0;i<7;i++){
        float shimmer=i==1||i==5?37.f:0.f;
        colors[i]=Gdiplus::Color(255,B(byteval(c.r*light[i]+shimmer)),B(byteval(c.g*light[i]+shimmer)),
                              B(byteval(c.b*light[i]+shimmer)));
    }
    fill.SetInterpolationColors(colors,stops,7);
    g.FillPath(&fill,&disk);
    SolidBrush shine(Gdiplus::Color(206,255,255,255));
    g.RotateTransform(-40.f);
    g.FillEllipse(&shine,-.20f*rx,-.78f*ry,.44f*rx,.14f*ry);
    g.FillEllipse(&shine,-.25f*rx,.64f*ry,.38f*rx,.12f*ry);
    g.Restore(state);
}
static void menu(Bitmap &bmp,int id,int l,int t,FontFamily &font){
    Graphics g(&bmp);
    g.SetSmoothingMode(SmoothingModeAntiAlias);
    g.ScaleTransform(scale,scale); g.TranslateTransform(float(1-l),float(1-t));
    auto label=[&](const wchar_t *text,float x,float y,float w,float h,U rgb){
        GraphicsPath p;
        p.AddString(text,-1,&font,FontStyleRegular,96.f,PointF(0,0),StringFormat::GenericTypographic());
        RectF bounds;p.GetBounds(&bounds);
        if(bounds.Width<=0||bounds.Height<=0)exit(8);
        Matrix m; m.Translate(x,y); m.Scale(w/bounds.Width,h/bounds.Height);
        m.Translate(-bounds.X,-bounds.Y);p.Transform(&m);
        SolidBrush color(Gdiplus::Color(rgb|0xff000000));g.FillPath(&color,&p);
    };
    if(id==451){
        for(int i=1;i<13;i++){
            float y=27.f+35.5f*i;
            button(g,30.f+(i%3-1)*2,y,17,21,(i+2)%5,i%2?34.f:-38.f);
            button(g,609.f-(i%3-1)*2,y,17,21,(i+4)%5,i%2?-38.f:34.f);
        }
        for(int i=0;i<17;i++){
            float x=32.f+36.f*i;
            button(g,x,31.f+(i%3-1)*2,18,22,(i*2+3)%5,i%2?48.f:-44.f);
            button(g,x,449.f-(i%3-1)*2,18,22,(i*2+1)%5,i%2?-48.f:44.f);
        }
    }else if(id>=378&&id<=384){
        wchar_t key[]={L'F',wchar_t(L'1'+id-378),0};
        float x=id==378?24.f:20.f,y=id==378?27.f:19.f;
        label(key,x*.43f,y*.55f,1.14f*x,.9f*y,0xffffff);
    }else{
        label(id==452?L"Play Demo Pop!":L"Play Pop!",13,7,id==452?221.f:131.f,33,0xffeb1a);
        label(L"Jump to your highest level",15,80,284,24,0x31f4fc);
        label(L"How to play",15,117,129,24,0x31f4fc);
        label(L"Jokes and riddles",16,155,183,18,0x31f4fc);
        label(L"Who made this thing?",15,192,238,25,0x31f4fc);
        if(id==452)label(L"Register Pop!",17,246,139,24,0xffffff);
        label(L"I quit! Stop playing!",19,299,240,25,0xffeb1a);
    }
}
static void platform(Bitmap &bmp,PlatformArt &art,int k,int id){
    Graphics g(&bmp);
    g.SetInterpolationMode(InterpolationModeHighQualityBicubic);
    g.SetPixelOffsetMode(PixelOffsetModeHalf);
    g.SetSmoothingMode(SmoothingModeAntiAlias);
    Rect r=art.box[k];
    int w=bmp.GetWidth()-2*scale,h=bmp.GetHeight()-2*scale;
    g.DrawImage(&art.art,Rect(scale,scale,w,h),r.X,r.Y,r.Width,r.Height,UnitPixel);
    if(id==377){
        SolidBrush flash(Gdiplus::Color(110,255,255,255));
        g.FillEllipse(&flash,scale,scale,w,h-4*scale);
    }
    if(k==3){
        g.TranslateTransform(w*.5f+scale,scale+26.f);
        g.RotateTransform(id==472?161.f:id==473?22.f:id==474?204.f:-23.f);
        Point arrow[]={{-40,-8},{10,-8},{10,-17},{43,0},{10,17},{10,8},{-40,8}};
        SolidBrush fill(Gdiplus::Color(255,255,238,49));
        Pen edge(Gdiplus::Color(255,153,49,10),2.f);
        g.DrawPolygon(&edge,arrow,7);
        g.FillPolygon(&fill,arrow,7);
    }
}
static void tack(Bitmap &bmp,int id){
    Graphics g(&bmp);g.SetSmoothingMode(SmoothingModeAntiAlias);
    int h=bmp.GetHeight(),x=bmp.GetWidth()/2;
    LinearGradientBrush red(Point(0,h-31),Point(0,h),Gdiplus::Color(255,255,126,69),Gdiplus::Color(255,130,0,9));
    g.FillEllipse(&red,3,h-32,75,27);
    Pen rim(Gdiplus::Color(255,251,48,20),3.f);
    g.DrawEllipse(&rim,4,h-32,73,25);
    Pen glint(Gdiplus::Color(255,255,224,208),2.f);
    g.DrawArc(&glint,10,h-29,60,18,190,92);
    LinearGradientBrush silver(Point(x-6,0),Point(x+5,0),Gdiplus::Color(255,246,252,255),Gdiplus::Color(255,65,68,87));
    Point spike[]={{x-5,h-20},{x-3,h-76},{x,h-103},{x+5,h-20}};
    g.FillPolygon(&silver,spike,4);
    SolidBrush steel(Gdiplus::Color(255,163,162,183));g.FillEllipse(&steel,x-6,h-24,12,8);
    if(id!=493){
        Pen star(Gdiplus::Color(255,255,255,255),3.f);
        g.TranslateTransform(float(x),float(h-98));g.RotateTransform(id==494?12.f:39.f);
        g.DrawLine(&star,-19,0,19,0);g.DrawLine(&star,0,-19,0,19);
    }
}
#include "balloons.h"
#include "world.h"
static void compile(FILE *file){
    BalloonSheets balloons;
    WorldSheets world;
    PrivateFontCollection fonts;
    if(fonts.AddFontFile(L"../Win/Jester.ttf")!=Ok)exit(8);
    FontFamily font(L"Jester",&fonts);
    vector<Texture> table;
    U header[]={art::magic6,498};
    fwrite(header,sizeof(header),1,file);
    fseek(file,498*sizeof(Texture),SEEK_CUR);
    for(int id=22;id<=519;id++){
        Sprite s=sprite(id);
        int l=s.w,t=s.h,r=-1,b=-1;
        for(int y=0;y<s.h;y++)for(int x=0;x<s.w;x++)if(visible(s,x,y)){
            l=min(x,l);t=min(y,t);r=max(x,r);b=max(y,b);
        }
        if(b<0)l=t=r=b=0;
        if(id>=378&&id<=384){l=0;t=0;r=s.w-1;b=s.h-1;}
        if(id==451){l=0;t=0;r=639;b=479;}
        if(id==297)b=134; // omit stray non-visible bottom scanline
        const auto& frame=world.frames[id];
        if(frame.extended){
            l=frame.left;t=frame.top;
            r=l+frame.w/scale-3;b=t+frame.h/scale-3;
        }
        int w=(r-l+3)*scale,h=(b-t+3)*scale;
        vector<U> buf(w*h);
        Bitmap bmp(w,h,w*4,PixelFormat32bppPARGB,(B*)buf.data());
        bool model=world.draw(id,buf,w,h);
        bool machine=id>=129&&id<=148;
        if(id>=81&&id<=375&&(id<338||id>340)){
            if(model!=machine)exit(38);
            balloons.draw(id,buf,w,h,l-1,t-1);
        }else if(id==452||id==454||(id>=378&&id<=384))menu(bmp,id,l,t,font);
        else if(!lettering(bmp,id,l,t,h,font)&&!model){
            if(!(id>=64&&id<=66)&&id<514){printf("Missing model %d\n",id);exit(39);}
            GraphicsPath path(FillModeAlternate);
            outlines(s,path);
            bool dog=id>=338&&id<=340;
            if(dog)dogMask(path,buf,w,h,l,t);
            else{
                Graphics g(&bmp);
                g.SetSmoothingMode(SmoothingModeAntiAlias);
                g.ScaleTransform(scale,scale);
                g.TranslateTransform(float(1-l),float(1-t));
                SolidBrush white(Gdiplus::Color(255,255,255,255));
                g.FillPath(&white,&path);
            }
            if(dog){
                Latex latex(s);
                const auto mask=buf;
                for(int y=0;y<h;y++)for(int x=0;x<w;x++){
                    int i=y*w+x,a=mask[i]>>24;
                    if(!a)continue;
                    float edge=0;
                    if(x>0&&x+1<w&&y>0&&y+1<h){
                        for(int j:{-1,1,-w,w})edge+=255-(mask[i+j]>>24);
                        edge=clamp(edge/340.f,0.f,1.f);
                    }
                    buf[i]=latex.sample((x+.5f)/scale+l-1.5f,(y+.5f)/scale+t-1.5f,a,edge);
                }
            }else for(int y=0;y<h;y++)for(int x=0;x<w;x++){
                U &p=buf[y*w+x];int a=p>>24;
                if(a)p=shade(s,(x+.5f)/scale+l-1.5f,(y+.5f)/scale+t-1.5f,a);
            }
        }
        U hash=id==378?1:spriteID((const U*)(s.data+s.sz),s.data,s.w,s.h);
        // Store non-transparent runs only. Sprite boundaries remain independent.
        vector<U> pack;
        for(unsigned j=0;j<buf.size();){
            while(j<buf.size()&&!buf[j])++j;
            if(j==buf.size())break;
            unsigned first=j;
            while(j<buf.size()&&buf[j])++j;
            pack.push_back(first);pack.push_back(j-first);
            pack.insert(pack.end(),buf.begin()+first,buf.begin()+j);
        }
        art::Bytes block;
        art::Words restored;
        if(!art::encode(pack,w,h,block)||
           !art::decode(block.data(),U(block.size()),w,h,restored)||restored!=pack){
            fprintf(stderr,"Lossless compression failed for sprite %d\n",id);
            exit(7);
        }
        table.push_back({hash,U(ftell(file)),U(block.size()),id,l-1,t-1,w,h});
        if(fwrite(block.data(),1,block.size(),file)!=block.size())exit(7);
    }
    printf("HD sprites %zu, atlas bytes %ld\n",table.size(),ftell(file));
    fseek(file,8,SEEK_SET);fwrite(table.data(),sizeof(Texture),table.size(),file);
}
int main(int argc,char **argv){
    ULONG_PTR token;
    GdiplusStartupInput input;
    if(GdiplusStartup(&token,&input,nullptr)!=Ok)return 2;
    FILE *f=fopen(argc>1?argv[1]:"check/Pop.art","wb");
    if(!f)return 1;
    compile(f);fclose(f);GdiplusShutdown(token);
}
