// Single-board sessions for PopWide. Only the small text format is accepted
// from the caller. Game resources and the victory screen come from levels.dat.
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <shellapi.h>
#include <commdlg.h>
#include <algorithm>
#include <cstdio>
#include <string>
#include <vector>
#include <stdexcept>

namespace {
using std::string;
using std::wstring;
using std::vector;
constexpr int side=50, maxTiles=200, maxExtras=110, maxSaws=10;
struct Tile { string kind,prop; int x,y,dir; };
struct Saw { int x,y,u,v; };
struct Board { vector<Tile> tiles; vector<Saw> saws; int music=1; };
void check(bool ok){
    if(!ok)throw std::runtime_error("Invalid .poplvl file. Check the layout in the level editor.");
}
Board parse(const string& text){
    Board board;
    bool used[side][side]={},plain[side][side]={},sawAt[side][side]={};
    int ports=0,extras=0,starts=0,ends=0,row=0;
    check(!text.empty()&&text.size()<=16384);
    for(size_t p=0;p<text.size();){
        const auto end=text.find('\n',p);
        string line=text.substr(p,end-p);
        if(end!=string::npos&&!line.empty()&&line.back()=='\r')line.pop_back();
        p=end==string::npos?text.size():end+1;
        ++row;
        if(row==1){check(line=="POP! 1");continue;}
        if(row==2&&line.compare(0,6,"music ")==0){
            check(line.size()==7&&line[6]>='0'&&line[6]<='5');
            board.music=line[6]-'0';
            continue;
        }
        check(!line.empty()&&line.size()<=24&&line.back()!=' ');
        vector<string> tokens;
        for(size_t j=0;j<line.size();){
            const auto next=line.find(' ',j);
            tokens.push_back(line.substr(j,next-j));
            if(next==string::npos)break;
            j=next+1;
        }
        check(tokens.size()>=3);
        auto number=[&](size_t i){
            check(i<tokens.size());
            const string& s=tokens[i];
            check(s.size()==1||s.size()==2);
            int n=0;
            for(char c:s){check(c>='0'&&c<='9');n=10*n+(c-'0');}
            check(n<side);
            return n;
        };
        const string& t=tokens[0];
        const int x=number(1),y=number(2);
        if(t=="sawb"){
            check(tokens.size()==5&&!sawAt[x][y]&&board.saws.size()<maxSaws);
            const int u=number(3),v=number(4);
            check((x==u)!=(y==v));
            board.saws.push_back({x,y,u,v});
            sawAt[x][y]=true;
            extras++;
            continue;
        }
        check(!used[x][y]&&board.tiles.size()<maxTiles);
        used[x][y]=true;
        Tile tile{t,"",x,y,0};
        if(t=="s"||t=="r"){
            check(tokens.size()==4);
            tile.dir=number(3);
            check(tile.dir<4);
            if(t=="s")starts++;
        }else if(t=="g"&&tokens.size()==4){
            const string& o=tokens[3];
            check(o=="tack"||o=="kity"||o=="porc"||o=="bhiv"||
                  o=="fire"||o=="batt"||o=="matc"||o=="dflt");
            if(o=="dflt")ports++;
            tile.prop=o;
            extras++;
        }else{
            check(tokens.size()==3&&(t=="e"||t=="g"||t=="y"));
            if(t=="e")ends++;
            else plain[x][y]=true;
        }
        board.tiles.push_back(tile);
    }
    check(starts==1&&ends==1&&extras<=maxExtras&&(ports==0||ports==2));
    for(const Saw& s:board.saws)check(plain[s.x][s.y]&&plain[s.u][s.v]);
    return board;
}

void put(string& s,size_t at,DWORD v){
    check(at<=s.size()&&s.size()-at>=4);
    memcpy(s.data()+at,&v,4);
}
DWORD get(const string& s,size_t at){
    check(at<=s.size()&&s.size()-at>=4);
    DWORD v;
    memcpy(&v,s.data()+at,4);
    return v;
}
string buildModel(const Board& board,string model){
    string args;
    auto add=[&](const string& kind,const string& name,std::initializer_list<int> values){
        check(kind.size()==4&&name.size()==4);
        const string tag(name.rbegin(),name.rend());
        model+="doMC"+string(kind.rbegin(),kind.rend())+tag;
        if(values.size()){
            args+=tag+"_nrB";
            for(int n:values)args.append(reinterpret_cast<const char*>(&n),4);
            args.append(4,0);
        }
    };
    int item=0,port=0,blade=0;
    const Tile* start=nullptr;
    for(const Tile& t:board.tiles){
        char name[16];
        sprintf_s(name,"%c%c%02d",'A'+t.x/26,'A'+t.x%26,t.y);
        if(t.kind=="r")add("rbln",name,{t.dir});
        else add(t.kind+"bln",name,{});
        if(t.kind=="s")start=&t;
        if(!t.prop.empty()){
            if(t.prop=="dflt")sprintf_s(name,"def%d",port++);
            else sprintf_s(name,"O%03d",item++);
            add(t.prop,name,{t.x,t.y});
        }
    }
    for(const Saw& s:board.saws){
        char name[16];
        sprintf_s(name,"S%03d",++blade);
        add("sawb",name,{s.x,s.y,s.u,s.v});
    }
    add("dog_","Dog_",{start->x,start->y,start->dir});
    model.append("dnEC\x0f\0\0\0",8);
    return model+args+string(4,0);
}
string makePack(string pack,const Board& board){
    // Keep the native directory, including its extension table. Advertise
    // only l001 and iwin. A missing l002 invokes the regular ending.
    const size_t index=get(pack,pack.size()-8),first=index+22;
    check(index+40<pack.size()&&pack.compare(index+12,10,"startgame\0",10)==0&&
          pack.compare(first+12,5,"p001\0",5)==0);
    const size_t manifest=get(pack,index+4),size=get(pack,index+8),original=get(pack,first+4);
    check(manifest+size<=index&&original+80<=index&&size>100&&manifest==8);
    string list=pack.substr(manifest,size);
    const auto second=list.find("'RSRC'",list.find("p001.mod"));
    const auto victory=list.rfind("'RSRC'");
    check(second<victory&&list.find("youwin.mod",victory)!=string::npos);
    list.erase(second,victory-second);
    pack.replace(manifest,list.size(),list);
    put(pack,index+8,list.size());
    const string model=buildModel(board,pack.substr(original,80));
    put(pack,first+4,index);
    put(pack,first+8,model.size());
    put(pack,pack.size()-8,index+model.size());
    pack.insert(index,model);
    return pack;
}
string readFile(const wchar_t* path,DWORD limit){
    HANDLE f=CreateFileW(path,GENERIC_READ,FILE_SHARE_READ,nullptr,OPEN_EXISTING,FILE_ATTRIBUTE_NORMAL,nullptr);
    if(f==INVALID_HANDLE_VALUE)throw std::runtime_error("Cannot open the level file or levels.dat.");
    LARGE_INTEGER n;
    DWORD got=0;
    string bytes(limit,0);
    bool ok=GetFileType(f)==FILE_TYPE_DISK&&GetFileSizeEx(f,&n)&&n.QuadPart>0&&n.QuadPart<=limit&&
        ReadFile(f,bytes.data(),n.LowPart,&got,nullptr)&&got==n.LowPart;
    CloseHandle(f);
    check(ok);
    bytes.resize(got);
    return bytes;
}
// The first argument to PrepareLevel points at two adjacent, padded
// resource names in PopWide. build.py verifies this layout.
struct ResourceNames { char levels[12],media[12]; };
string musicPack(string media,int track,const string& folder){
    // Custom sessions always run l001. Change only its external MIDI
    // reference, preserving the menu, transitions and directory offsets.
    const string first="midi/balloon0.mid";
    const size_t pos=media.find(first);
    check(pos!=string::npos&&media.find(first,pos+1)==string::npos);
    // A missing MIDI is supported by the game. The private directory
    // contains no MIDI files and cannot pick up another installed song.
    const string target=track?"midi/balloon"+std::to_string(track-1)+".mid":folder+"/quiet.mid";
    check(target.size()==first.size());
    media.replace(pos,first.size(),target);
    return media;
}
struct Session {
    wstring dir;
    ~Session(){
        if(dir.empty())return;
        DeleteFileW((dir+L"\\lv").c_str());
        DeleteFileW((dir+L"\\sv").c_str());
        DeleteFileW((dir+L"\\fx").c_str());
        RemoveDirectoryW(dir.c_str());
    }
    void writePack(const wchar_t* file,const string& pack){
        HANDLE f=CreateFileW((dir+file).c_str(),GENERIC_WRITE,0,nullptr,CREATE_NEW,FILE_ATTRIBUTE_NORMAL,nullptr);
        DWORD wrote=0;
        bool ok=f!=INVALID_HANDLE_VALUE&&WriteFile(f,pack.data(),pack.size(),&wrote,nullptr)&&wrote==pack.size();
        if(f!=INVALID_HANDLE_VALUE)CloseHandle(f);
        if(!ok)throw std::runtime_error("Cannot create the temporary game files.");
    }
    void start(const wstring& root,const string& pack,ResourceNames* files,char* save,int music){
        // The DOS-era filenames in the EXE have room for 10 and 12 bytes.
        // A freshly created directory isolates simultaneous games and saves.
        char name[16];
        for(unsigned j=0;j<128;j++){
            sprintf_s(name,"L%06X",(GetCurrentProcessId()+j)&0xffffff);
            const wstring candidate=root+wstring(name,name+7);
            if(CreateDirectoryW(candidate.c_str(),nullptr)){dir=candidate;break;}
            if(GetLastError()!=ERROR_ALREADY_EXISTS)break;
        }
        if(dir.empty())throw std::runtime_error("PopWide needs write access to its game folder.");
        writePack(L"\\lv",pack);
        if(music!=1){
            writePack(L"\\fx",musicPack(readFile(L"PopFX.dat",16*1024*1024),music,name));
            sprintf_s(files->media,"%s\\fx",name);
        }
        sprintf_s(files->levels,"%s\\lv",name);
        sprintf_s(save,13,"%s\\sv",name);
    }
} session;
}

// Called before the original entry point, outside the loader lock.
extern "C" void WINAPI PrepareLevel(ResourceNames* files,char* save){
    int count=0;
    LPWSTR* args=CommandLineToArgvW(GetCommandLineW(),&count);
    wstring path=count>1?args[1]:L"";
    if(args)LocalFree(args);
    if(count<=1)return;
    try{
        if(count!=2)throw std::runtime_error("Drop one .poplvl file on PopWide.exe.");
        wchar_t exe[MAX_PATH];
        const DWORD length=GetModuleFileNameW(nullptr,exe,MAX_PATH);
        check(length>0&&length<MAX_PATH);
        const wstring root=wstring(exe).substr(0,wstring(exe).find_last_of(L'\\')+1);
        if(path==L"--open"){
            wchar_t filename[4096]={};
            OPENFILENAMEW dialog={sizeof(dialog)};
            dialog.lpstrFilter=L"Pop! level (*.poplvl)\0*.poplvl\0";
            dialog.lpstrFile=filename;
            dialog.nMaxFile=_countof(filename);
            dialog.lpstrTitle=L"Open a Pop! level  -  Press F1 in the game menu to play";
            dialog.Flags=OFN_FILEMUSTEXIST|OFN_NOCHANGEDIR|OFN_PATHMUSTEXIST|OFN_DONTADDTORECENT;
            if(!GetOpenFileNameW(&dialog))ExitProcess(0);
            path=filename;
        }
        if(path.size()<7||_wcsicmp(path.c_str()+path.size()-7,L".poplvl"))
            throw std::runtime_error("Choose a .poplvl file or launch PopWide without arguments.");
        const auto board=parse(readFile(path.c_str(),16384));
        if(!SetCurrentDirectoryW(root.c_str()))throw std::runtime_error("Cannot open the game folder.");
        session.start(root,makePack(readFile(L"levels.dat",1024*1024),board),files,save,board.music);
    }catch(const std::exception& e){
#ifndef POP_TIMING
        MessageBoxA(nullptr,e.what(),"Pop! - Level",MB_OK|MB_ICONERROR);
#else
        (void)e;
#endif
        ExitProcess(2);
    }
}
