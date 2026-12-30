// Offline loader. No Blender files or extra libraries required at run time.
struct WorldSheets {
    struct Frame{string file;int x=0,y=0,w=0,h=0,left=0,top=0;bool extended=false;};
    Frame frames[520];
    string current;
    vector<U> sheet;
    int pitch=0,rows=0;
    WorldSheets(){
        // Arcs and swarms can extend past the original bitmap. Use the
        // signed origin from the same layout as the Blender sheet.
        FILE *layout=fopen("../Gallery/World/layout.tsv","r");
        if(!layout)exit(39);
        char row[256];
        while(fgets(row,sizeof(row),layout)){
            int i,l,t,w,h;
            if(sscanf(row,"%d %*s %*d %*d %d %d %d %d",&i,&l,&t,&w,&h)!=5)exit(39);
            if((i>=23&&i<=33)||(i>=35&&i<=44)||(i>=50&&i<=59)){
                frames[i].left=l;frames[i].top=t;frames[i].extended=true;
            }
        }
        fclose(layout);
        for(auto name:{"Balloons","Matches","Menu","Kitty","Cyclone","Porcupine","Blades","Hive","Swarm",
                       "Battery","Firecracker","Deflator","Landing","Burst","Title","Finale","Moon","Help"}){
            string path=string("../Gallery/World/Sheets/")+name+".txt";
            FILE *f=fopen(path.c_str(),"r");
            if(!f){printf("Missing scene %s\n",name);exit(30);}
            int id;
            while(fscanf(f,"%d",&id)==1){
                if(id<22||id>=520||!frames[id].file.empty())exit(31);
                Frame& p=frames[id];char file[64];
                if(fscanf(f,"%63s%d%d%d%d",file,&p.x,&p.y,&p.w,&p.h)!=5||p.x<0||p.y<0||p.w<1||p.h<1)exit(32);
                if(file!=string(name)+".png")exit(33);
                p.file=file;
            }
            if(!feof(f))exit(34);
            fclose(f);
        }
    }
    void select(const string& file){
        if(current==file)return;
        wchar_t path[256];
        swprintf(path,256,L"../Gallery/World/Sheets/%hs",file.c_str());
        Bitmap picture(path);
        if(picture.GetLastStatus()!=Ok){printf("Unreadable %s\n",file.c_str());exit(35);}
        pitch=picture.GetWidth();rows=picture.GetHeight();
        sheet.resize(size_t(pitch)*rows);
        BitmapData bits;Rect rect(0,0,pitch,rows);
        if(picture.LockBits(&rect,ImageLockModeRead,PixelFormat32bppPARGB,&bits)!=Ok)exit(36);
        for(int y=0;y<rows;y++)
            memcpy(sheet.data()+y*pitch,(B*)bits.Scan0+bits.Stride*y,pitch*4);
        picture.UnlockBits(&bits);current=file;
    }
    bool draw(int id,vector<U> &buf,int w,int h){
        const Frame& p=frames[id];
        if(p.file.empty())return false;
        select(p.file);
        if(p.w!=w||p.h!=h||p.x+w>pitch||p.y+h>rows){printf("Bad bounds %d\n",id);exit(37);}
        for(int row=0;row<h;row++)
            memcpy(buf.data()+row*w,sheet.data()+(p.y+row)*pitch+p.x,w*4);
        return true;
    }
};
// Original in-game wording, with the supplied Jester outlines at atlas resolution.
// Keep typography independent of the three-dimensional surfaces and UI hit boxes.
static bool lettering(Bitmap &bmp,int id,int l,int t,int h,FontFamily &font){
    if(!(id==67||id==68||(id>=400&&id<=410)||id==496||(id>=503&&id<=505)))return false;
    Graphics g(&bmp);g.SetSmoothingMode(SmoothingModeAntiAlias);
    g.ScaleTransform(scale,scale); g.TranslateTransform(float(1-l),float(1-t));
    constexpr U gold=0xffeb1a,ice=0x38aff1,aqua=0x32f6ff,white=0xfffcf6;
    auto word=[&](const wchar_t *text,float x,float y,float a,float b,U rgb,float angle=0.f,bool shadow=false){
        GraphicsPath p;
        p.AddString(text,-1,&font,FontStyleRegular,96.f,PointF(0,0),StringFormat::GenericTypographic());
        RectF bounds;p.GetBounds(&bounds);
        if(bounds.Width<=0||bounds.Height<=0)exit(8);
        Matrix m;m.Translate(x,y);m.Rotate(angle);
        m.Scale(a/bounds.Width,b/bounds.Height);m.Translate(-bounds.X,-bounds.Y);p.Transform(&m);
        if(shadow){
            Pen outline(Color(205,13,16,39),2.1f);outline.SetLineJoin(LineJoinRound);g.DrawPath(&outline,&p);
        }
        SolidBrush color(Color(rgb|0xff000000));g.FillPath(&color,&p);
    };
    float height=float(h/scale-2);
    if(id==67){
        word(L"Press Any Key to Continue",18,3,187,16,aqua);
    }else if(id==68){
        word(L"Pop was hand-crafted by:",14,9,306,25,gold);
        word(L"Game design ... Russell Ginns",101,65,205,16,white,0,true);
        word(L"Engineering ... Nathan Dwyer",99,85,209,16,white,0,true);
        word(L"Art & Animation ... Andy Norman",84,105,238,16,white,0,true);
        word(L"Business management ... Lisa Ginns",86,146,252,16,white,0,true);
        word(L"Additional programming ... Ben Sharpe & Peter Heinrich",14,165,400,16,white,0,true);
        word(L"Music ... Russell Ginns",134,185,158,13,white,0,true);
        word(L"Sound Design ... Brian Richmond & Russell Ginns",38,205,352,16,white,0,true);
        word(L"Lead Tester ... Gunnar Artin",115,225,194,13,white,0,true);
        word(L"Zero Entertainment, Inc.",72,297,228,15,white);
        word(L"www.zeroentertainment.com",72,314,151,9,0xc0ddff);
    }else if(id==400||id==401){
        if(id==401){
            word(L"How to play",19,10,251,49,gold);
            word(L"Press",200,87,38,12,ice);word(L"and",280,86,27,13,ice);
            word(L"Pop!",310,84,36,19,0xff8421);word(L"will",350,87,26,12,ice);
            word(L"jump.",379,86,38,15,gold);
            word(L"Press",199,134,38,12,ice);word(L"or",280,137,14,9,ice);
            word(L"and he will",336,133,77,13,ice);word(L"turn.",417,135,35,11,gold);
            word(L"Press the",199,177,64,12,ice);word(L"SPACE",272,177,56,14,gold,0,true);
            word(L"bar and he will",336,178,104,13,ice);word(L"bark.",445,178,37,13,gold);
            word(L"Press",259,215,40,13,ice);word(L"ESC",319,215,36,14,gold,0,true);
            word(L"to exit a level.",375,216,103,13,ice);
            word(L"There's a star balloon",36,216,150,13,ice);
            word(L"at the end of every puzzle.",254,267,183,16,ice);
            word(L"Finish all",98,298,63,12,ice);word(L"87",172,294,34,23,gold);
            word(L"puzzles and win the game!",219,297,179,17,ice);
        }else{
            word(L"Pop! is a balloon dog who needs your help.",92,44,296,17,ice);
            word(L"Press",137,102,38,12,ice);word(L"and Pop! will",217,101,89,16,ice);
            word(L"jump.",311,101,38,15,gold);
            word(L"Press",122,167,38,12,ice);word(L"or",202,170,15,9,ice);
            word(L"and he will",259,166,77,13,ice);word(L"turn.",340,168,35,11,gold);
            word(L"Press the",99,216,64,12,ice);word(L"SPACE",176,217,48,13,gold,0,true);
            word(L"bar and he will",236,217,104,13,ice);word(L"bark.",345,217,37,13,gold);
            word(L"There's a star balloon at the end of every puzzle.",71,270,336,16,ice);
            word(L"Finish all 87 puzzles and win the game!",107,298,269,17,ice);
        }
    }else if(id>=402&&id<=410){
        struct Joke{const wchar_t *a,*b,*c;int wa,wb,wc;};
        static const Joke jokes[]={
           {L"Q:  Who's the worst babysitter for a balloon dog?",nullptr,L"A:  Mary Poppins.",432,0,154},
           {L"Q:  When the balloon dog died, where did all of his",L"money go?",L"A:  It went to the heir!",438,98,192},
           {L"Q:  What should you use to inflate balloon cattle?",nullptr,L"A:  Ox-ygen!",432,0,107},
           {L"Q:  Why did the balloon cat start coughing?",nullptr,L"A:  He had an air ball!",382,0,187},
           {nullptr,nullptr,nullptr,0,0,0},
           {L"Q: Why didn't the balloon dog show up for breakfast?",nullptr,L"A:  They were serving Pop Tarts!",469,0,279},
           {L"Q:  What goes \"Strike! Squeak! Squeak!",L"Strike! Strike!  Squeak!  You're out!\"?",L"A:  A heli-umpire!",338,321,152},
           {L"Q:  How come balloon dogs do so well during",L"hard financial times?",L"A:  They don't mind inflation!",389,184,252},
           {L"Q:  Which dogs make the best balloon animals?",nullptr,L"A:  Airedales!",413,0,116}};
        auto j=jokes[id-402];
        if(id==406){
            word(L"Knock knock!",62,56,114,15,ice);
            word(L"Who's there?",62,81,117,15,ice);
            word(L"Impatient balloon dog.",62,106,193,19,ice);
            word(L"Impatient balloon do--",62,131,193,19,ice);
            word(L"Pop!",62,156,38,22,0xff5578);
        }else{
            word(j.a,float(l),float(t),float(j.wa),18,ice);
            if(j.b)word(j.b,float(l+28),float(t+25),float(j.wb),18,ice);
            word(j.c,float(l),t+height-18,float(j.wc),18,ice);
        }
    }else if(id==496){
        word(L"Thanks for playing!",18,29,398,47,gold,0,true);
        word(L"Register this game and you'll receive:",19,83,345,21,aqua,0,true);
        word(L"87",137,118,20,13,gold);word(L"Action-Packed Levels!",162,118,157,15,aqua,0,true);
        word(L"The Auto-Pneumatic Dog Deflator",137,138,244,16,aqua,0,true);
        word(L"More Catchy Tunes",137,158,138,16,aqua,0,true);
        word(L"Free Updates!",137,178,96,16,aqua,0,true);
        word(L"The",137,198,26,13,aqua);word(L"Top-Secret",167,198,77,16,gold);
        word(L"Balloon Web Site!",248,198,130,13,aqua,0,true);
        word(L"Firecrackers! Porcupines! and much more!",137,218,297,16,aqua,0,true);
        word(L"To find out how, select",16,277,191,16,gold);
        word(L"Register Pop!",215,277,111,20,white);
        word(L"from the main menu.",16,300,174,13,gold);
        word(L"www.zeroentertainment.com",341,303,150,9,0xc0ddff);
    }else if(id==503){
        word(L"Wow!",70,93,48,14,gold,-19);word(L"Amazing!",478,69,76,15,0xff984d,21);
        word(L"You Win!",124,215,375,75,0xffae33);
        word(L"Bravo!",542,291,66,15,gold,-42);
        word(L"You're so cool!",26,360,144,16,gold,39);
        word(L"You've guided Pop the puppy",70,353,475,36,aqua);
        word(L"safely to the moon!",154,397,310,36,aqua);
    }else if(id==504){
        word(L"Wow!",88,75,42,13,0xffbf4b,19);word(L"Amazing!",480,93,70,13,0xffbf4b,-22);
        word(L"Congratulations!",106,216,436,62,0xe4fd47);
        word(L"Pop loves it here!",183,385,268,33,aqua);
    }else{
        word(L"We love you!",52,87,65,10,0xffa957,-39);word(L"You're fantastic!",508,25,84,11,0xffa957,39);
        word(L"Hooray!",151,208,310,90,0x68afff);
        word(L"I wonder where he'll want to go next...",81,408,466,25,aqua);
    }
    return true;
}
