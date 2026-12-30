// Blender renders, in original resource coordinates. Keep the same sprite
// signatures and anchors so collision detection remains entirely native.
struct BalloonSheets {
    struct Bounds{int l,t,r,b;} bounds[376]={};
    int loaded=-1;
    vector<U> sheet;
    static constexpr int side=144*scale, pitch=side*4;
    BalloonSheets(){
        FILE *f=fopen("../Gallery/Source/balloons/bounds.txt","r");
        if(!f)exit(21);
        for(int i=81;i<=375;i++){
            int id;auto &o=bounds[i];
            if(fscanf(f,"%d%d%d%d%d",&id,&o.l,&o.t,&o.r,&o.b)!=5||id!=i)exit(22);
        }
        fclose(f);
        f=fopen("../Gallery/Source/balloons/machines.txt","r");
        if(!f)exit(21);
        for(int i=129;i<=148;i++){
            auto &o=bounds[i];
            if(fscanf(f,"%d%d%d%d",&o.l,&o.t,&o.r,&o.b)!=4)exit(22);
        }
        fclose(f);
    }
    // The inflator has no separate background in media.dat. Each of four
    // camera views covers a different part of the platform with paws.
    // Recover the obscured pixels from the same phase in the other views.
    bool orange(const Sprite &s,int x,int y)const{
        if(!visible(s,x,y))return false;
        Pigment c(s.px[y*s.w+x]);
        return c.r>=106 && c.r>1.5f*c.g && (c.b<.75f*c.g||c.g==0);
    }
    bool covered(const Sprite &s,int x,int y)const{
        auto o=bounds[s.id];
        if(x<o.l-2||x>=o.r+2||y>o.b+1)return false;
        if(y<74||orange(s,x,y))return true;
        int n=0;
        for(int j=-2;j<=2;j++)for(int i=-2;i<=2;i++)
            if(orange(s,x+i,y+j))n++;
        return n>=6;
    }
    void clearPlatform(Sprite &s)const{
        auto o=bounds[s.id];
        int phase=(s.id-129)%5;
        vector<Sprite> views;
        for(int i=0;i<4;i++)views.push_back(sprite(129+5*i+phase));
        for(int y=0;y<o.b+2;y++)for(int x=o.l-2;x<o.r+2;x++){
            U &v=s.px[y*s.w+x];
            if(!v||!covered(views[(s.id-129)/5],x,y))continue;
            v=0;
            if(y<93)continue;
            for(auto &alt:views)if(!covered(alt,x,y)&&visible(alt,x,y)){
                v=alt.px[y*s.w+x];break;
            }
            if(!v&&y>=97+(x-155)*(x-155)/210) v=0xff85817b;
        }
    }
    void select(int first,int last){
        if(loaded==first)return;
        wchar_t name[64];
        swprintf(name,64,L"../Gallery/Source/balloons/%03d.png",first);
        Bitmap art(name);
        int height=((last-first)/4+1)*side;
        if(art.GetLastStatus()!=Ok||art.GetWidth()!=pitch||int(art.GetHeight())!=height){
            printf("Missing or invalid Blender sheet %d\n",first);
            exit(23);
        }
        sheet.resize(pitch*height);
        BitmapData bits;
        Rect box(0,0,pitch,height);
        if(art.LockBits(&box,ImageLockModeRead,PixelFormat32bppPARGB,&bits)!=Ok)exit(24);
        for(int y=0;y<height;y++)memcpy(sheet.data()+y*pitch,(B*)bits.Scan0+bits.Stride*y,pitch*4);
        art.UnlockBits(&bits);
        loaded=first;
    }
    bool draw(int id,vector<U> &buf,int w,int h,int left,int top){
        static const int groups[][2]={{81,96},{97,112},{113,128},{129,148},{149,160},{161,181},
            {182,202},{203,223},{224,244},{245,257},{258,277},{278,297},{298,317},
            {318,337},{341,356},{357,375}};
        for(auto &group:groups)if(id>=group[0]&&id<=group[1]){
            select(group[0],group[1]);
            auto o=bounds[id];
            int i=id-loaded;
            int x0=(72-(o.r-o.l+1)/2+left-o.l)*scale;
            int y0=(72-(o.b-o.t+1)/2+top-o.t)*scale;
            int offset=(i/4*pitch+i%4)*side;
            int count=0;
            for(int y=0;y<h;y++)for(int x=0;x<w;x++){
                int u=x0+x,v=y0+y;
                if(u<0||u>=side||v<0||v>=side)continue;
                U p=sheet[offset+v*pitch+u];
                if((p>>24)>127)++count;
                U &dest=buf[y*w+x];
                if(!dest)dest=p;
                else if(p){
                    int k=255-(p>>24);
                    U under=0;
                    for(int j=0;j<32;j+=8)under|=U((((dest>>j)&255)*k+127)/255)<<j;
                    dest=under+p;
                }
            }
            if(count<500){printf("Empty render %d\n",id);exit(25);}
            return true;
        }
        return false;
    }
};
