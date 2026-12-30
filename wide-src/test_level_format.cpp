// Feed the actual native reader and MOD writer from test_level_format.cjs.
#include "custom.cpp"
#include <io.h>
#include <fcntl.h>
int main(){
    _setmode(_fileno(stdin),_O_BINARY);
    _setmode(_fileno(stdout),_O_BINARY);
    DWORD size;
    while(fread(&size,4,1,stdin)==1){
        if(size>65536)return 1;
        string text(size,0),model;
        if(fread(text.data(),1,size,stdin)!=size)return 1;
        try{model=buildModel(parse(text),"");}
        catch(const std::runtime_error&){}
        size=model.size();
        fwrite(&size,4,1,stdout);
        fwrite(model.data(),1,size,stdout);
    }
}
