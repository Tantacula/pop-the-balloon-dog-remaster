// Exercise the real voices and count callbacks with the master output muted.
#define POP_AUDIO_TEST
#include "sounds.cpp"
#include "resources.h"
int main(){
    FILE *f=fopen("../Win/PopFX.dat","rb");if(!f)return 1;
    fseek(f,0,SEEK_END);media.resize(ftell(f));rewind(f);
    if(fread(media.data(),1,media.size(),f)!=media.size())return 2;
    fclose(f);
    unsigned char manager[24]={};manager[4]=1;
    StartMixer(nullptr);
    if(!master||FAILED(master->SetVolume(0.0f)))return 3;
    for(unsigned i=0;i<countFX;i++){
        if(samples[i].size()!=effects[i].length*2)return 7;
        if(FILE *pcm=fopen(("check/win-effect-"+std::to_string(i)+".pcm").c_str(),"wb")){
            fwrite(samples[i].data(),sizeof(short),samples[i].size(),pcm);
            fclose(pcm);
        }else return 8;
    }
    auto b=media.data();
    auto rec=b+read32(b+media.size()-8);
    int clips=0;
    for(int i=0;i<547;i++){
        if(read16(rec+2)==6){
            auto p=b+read32(rec+4);
            auto end=p+read32(rec+8);
            Clip clip={};
            memcpy(&clip.fmt,p+20,16);
            p+=12;
            while(p+8<=end&&memcmp(p,"data",4))p+=8+((read32(p+4)+1)&~1u);
            if(p+8>end)return 4;
            clip.bytes=p+8;clip.count=read32(p+4);
            if(clip.bytes+clip.count>end)return 5;
            Clip *ref=&clip;
            Event ev={0x70736e32,{0,0},&ref,255,0};
            PlayEffect(manager,&ev);clips++;
            Sleep(35);
        }
        rec+=13+strlen((const char*)(rec+12));
    }
    Sleep(3850);
    StopMixer();
    printf("clips %d, started %u, ended %u, errors %u, dropped %u, peak %u\n",clips,played,completed,errors,dropped,peak);
    return clips==25 && completed==25&&!errors&&!dropped?0:6;
}
