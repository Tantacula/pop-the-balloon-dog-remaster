#include "sprites.cpp"
extern "C" int setupSprites(){return init();}
extern "C" void queueSprites(){
    auto table=(const Texture*)(mapped+8);
    auto put=[&](int id,int cx,int cy){
        auto t=table+id-22;
        jobs[count++]={t,cx-t->x-t->w/6,cy-t->y-t->h/6};
    };
    put(451,426,240);put(392,426,240);put(295,426,153);put(411,262,186);
    put(129,615,184);put(376,262,270);put(460,818,402);put(34,12,57);put(483,625,367);
}
