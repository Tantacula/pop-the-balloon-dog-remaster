#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#include <windows.h>
#include <xaudio2.h>
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <string>
#include <vector>
#define MINIMP3_ONLY_MP3
#define MINIMP3_NO_SIMD
#define MINIMP3_IMPLEMENTATION
#include "minimp3.h"

namespace {
constexpr int voices=32, rate=22050;
struct EffectSpec {const wchar_t *path; unsigned length,offset,skip;};
#include "mp3_bank.h"
constexpr unsigned countFX=sizeof(effects)/sizeof(effects[0]);
static_assert(countFX==25,"Pop! v1.10 effects");
std::vector<short> samples[countFX];
bool decode(const std::wstring &dir,unsigned id){
    const EffectSpec &e=effects[id];
    auto &dst=samples[id];
    dst.clear();
    FILE *f=_wfopen((dir+e.path).c_str(),L"rb");
    if(!f)return false;
    fseek(f,0,SEEK_END);
    const long size=ftell(f);
    if(size<=long(e.offset)||size>1024*1024){fclose(f);return false;}
    rewind(f);
    std::vector<uint8_t> bytes(size);
    const auto got=fread(bytes.data(),1,size,f);fclose(f);
    if(got!=size)return false;
    mp3dec_t decoder={};
    mp3dec_init(&decoder);
    short pcm[MINIMP3_MAX_SAMPLES_PER_FRAME];
    unsigned skip=e.skip,needed=e.length*2;
    dst.reserve(needed);
    for(unsigned pos=e.offset;pos<bytes.size()&&dst.size()<needed;){
        mp3dec_frame_info_t info={};
        const int n=mp3dec_decode_frame(&decoder,bytes.data()+pos,int(bytes.size()-pos),pcm,&info);
        if(n<=0||info.frame_bytes<=0||info.channels!=1||info.hz!=rate||info.layer!=3)break;
        const auto first=std::min(skip,unsigned(n));
        skip-=first;
        const auto len=std::min(unsigned(n)-first,needed-unsigned(dst.size()));
        dst.insert(dst.end(),pcm+first,pcm+first+len);
        pos+=info.frame_bytes;
    }
    if(dst.size()!=needed){dst.clear();return false;}
    // Short endpoint ramps, once per file. Preserve the full sample count.
    for(unsigned j=0;j<24;++j)dst[j]=short(int(dst[j])*int(j)/24);
    for(unsigned j=0;j<72;++j)dst[needed-1-j]=short(int(dst[needed-1-j])*int(j)/72);
    return true;
}
unsigned preload(){
#ifdef POP_AUDIO_TEST
    std::wstring dir=L"..\\Win\\";
#else
    wchar_t file[MAX_PATH];
    DWORD len=GetModuleFileNameW(nullptr,file,MAX_PATH);
    if(!len||len>=MAX_PATH)return 0;
    std::wstring dir(file,len);
    dir.resize(dir.find_last_of(L"\\/")+1);
#endif
    unsigned ok=0;
    for(unsigned i=0;i<countFX;i++)if(decode(dir,i))++ok;
    return ok;
}
IXAudio2 *audio;
IXAudio2MasteringVoice *master;
bool com;
unsigned played, dropped, completed, errors, peak;
struct Voice: IXAudio2VoiceCallback {
    IXAudio2SourceVoice *v=nullptr;
    void STDMETHODCALLTYPE OnBufferEnd(void*) override {InterlockedIncrement((LONG*)&completed);}
    void STDMETHODCALLTYPE OnVoiceError(void*,HRESULT) override {InterlockedIncrement((LONG*)&errors);}
    void STDMETHODCALLTYPE OnVoiceProcessingPassStart(UINT32) override {}
    void STDMETHODCALLTYPE OnVoiceProcessingPassEnd() override {}
    void STDMETHODCALLTYPE OnStreamEnd() override {}
    void STDMETHODCALLTYPE OnBufferStart(void*) override {}
    void STDMETHODCALLTYPE OnLoopEnd(void*) override {}
} slots[voices];
struct Clip {WAVEFORMATEX fmt; BYTE pad[2]; const BYTE *bytes; DWORD count;};
struct Event {DWORD kind,unused[2]; Clip **clip; BYTE gain; signed char pan;};
static_assert(offsetof(Clip,bytes)==20 && offsetof(Event,gain)==16,"Win32 layout");
unsigned seed=17291;
int vary(){seed=seed*1664525u+1013904223;return (seed>>8)%3000;}
}
extern "C" void WINAPI StartMixer(void*){
    const unsigned loaded=preload();
#ifdef POP_TIMING
    if(FILE *log=fopen("mp3-test.txt","w")){
        fprintf(log,"loaded %u\n",loaded);fclose(log);
    }
    return;
#endif
    if(loaded!=countFX){
#ifdef POP_AUDIO_TEST
        printf("Loaded %u of %u MP3 files\n",loaded,countFX);return;
#else
        MessageBoxW(nullptr,L"Pop! could not load all 25 MP3 sound effects. Check the audio folder next to PopWide.exe.",L"Pop!",MB_OK);
#endif
    }
    com=SUCCEEDED(CoInitializeEx(nullptr,COINIT_MULTITHREADED));
    if(FAILED(XAudio2Create(&audio,0,XAUDIO2_DEFAULT_PROCESSOR))||
       FAILED(audio->CreateMasteringVoice(&master,2))){
        MessageBoxW(nullptr,L"Pop! could not open the Windows audio device.",L"Pop!",MB_OK);
        return;
    }
#ifdef POP_TEST
    if(FAILED(master->SetVolume(0.0f)))return;
#endif
    WAVEFORMATEX format={WAVE_FORMAT_PCM,1,rate,rate*2,2,16,0};
    for(auto &s:slots) if(SUCCEEDED(audio->CreateSourceVoice(&s.v,&format,0,2.0f,&s))) s.v->Start();
}
#ifdef POP_CAMPAIGN
extern "C" void CampaignEvent(unsigned);
#endif
extern "C" void WINAPI PlayEffect(const BYTE *manager,const Event *e){
#ifdef POP_TIMING
    if(FILE *log=fopen("mp3-test.txt","a")){
        const Clip *r=e&&e->clip?*e->clip:nullptr;
        fprintf(log,"effect %u %u %lu %d\n",manager[4],e?e->gain:0,r?r->count:0,r&&r->bytes&&r->count>=4?memcmp(r->bytes,"PMP3",4):999);
        fclose(log);
    }
#endif
    if(!manager[4]||!e||!e->gain||!e->clip||!*e->clip)return;
    const Clip *c=*e->clip;
    if(!c->bytes||c->count!=8||memcmp(c->bytes,"PMP3",4)){++dropped;return;}
    unsigned id;
    memcpy(&id,c->bytes+4,sizeof(id));
    if(id>=countFX||samples[id].empty()){++dropped;return;}
#ifdef POP_CAMPAIGN
    CampaignEvent(id);
    return;
#endif
#ifdef POP_TIMING
    if(FILE *log=fopen("events.txt","a")){
        fprintf(log,"%lu %u\n",GetTickCount(),effects[id].length);fclose(log);
    }
    return;
#endif
    if(!master){++dropped;return;}
    unsigned active=0;
    for(auto &s:slots){
        if(!s.v)continue;
        XAUDIO2_VOICE_STATE state={};
        s.v->GetState(&state,XAUDIO2_VOICE_NOSAMPLESPLAYED);
        if(state.BuffersQueued){++active;continue;}
        // All voices share immutable, decoded buffers until StopMixer.
        float pan=std::clamp(e->pan/127.f,-1.f,1.f);
        float matrix[2]={std::min(1.f,1.f-pan),std::min(1.f,1.f+pan)};
        float pitch=1;
        if(e->kind==0x70736e64) {int delta=vary();pitch+=(delta-vary())/11025.f;}
        s.v->SetOutputMatrix(master,1,2,matrix);
        s.v->SetVolume(.8f*e->gain/255.f);
        s.v->SetFrequencyRatio(pitch);
        XAUDIO2_BUFFER buf={};
        buf.Flags=XAUDIO2_END_OF_STREAM;
        buf.pAudioData=(const BYTE*)samples[id].data();
        buf.AudioBytes=UINT32(samples[id].size()*sizeof(short));
        if(SUCCEEDED(s.v->SubmitSourceBuffer(&buf))){
            ++played;peak=std::max(peak,active+1);
        } else ++dropped;
        return;
    }
    ++dropped;
}
extern "C" void WINAPI StopMixer(){
    for(auto &s:slots) if(s.v){s.v->DestroyVoice();s.v=nullptr;}
    if(master){master->DestroyVoice();master=nullptr;}
    if(audio){audio->Release();audio=nullptr;}
    if(com)CoUninitialize();
#ifdef POP_TEST
    FILE *f=fopen("sound-test.txt","w");
    if(f){fprintf(f,"played %u ended %u dropped %u errors %u parallel %u\n",played,completed,dropped,errors,peak);fclose(f);}
#endif
}
