#include "resources.h"
// Extract positions from the user's copy. No indexed artwork is shipped in a mesh.
int main(){
 FILE *out=fopen("../Gallery/World/marks.csv","w");if(!out)return 1;
 for(int i=22;i<520;i++){
  if(i>=81&&i<338||i>340&&i<376)continue;
  auto s=sprite(i);
  if(i==455){
   FILE* f=fopen("../Gallery/World/lunar.rgb","wb");if(!f)return 1;
   for(auto p:s.px){fputc(p>>16,f);fputc(p>>8,f);fputc(p,f);}fclose(f);
  }
  if(i>=22&&i<=33)for(int y=0;y<s.h;y++)for(int x=0;x<s.w;x++){
   U p=s.px[y*s.w+x];int r=p>>16&255,g=p>>8&255,b=p&255;
   if((y<159||x<217||x>283)&&r>188&&g>170&&b>109)fprintf(out,"%d,%d,%d,0,0,0,0,0,0\n",i,x,y);
  }
  for(int j=0;j<int(s.px.size());j++)if(s.px[j]){
   vector<int> q{j};
   int l=s.w,t=s.h,r=0,b=0,c1=0,c2=0,c3=0;
   for(size_t k=0;k<q.size();k++){
    int p=q[k],x=p%s.w,y=p/s.w;U col=s.px[p];if(!col)continue;
    s.px[p]=0;
    l=min(l,x);r=max(r,x);t=min(t,y);b=max(b,y);
    c1+=col>>16&255;c2+=col>>8&255;c3+=col&255;
    for(int u=max(y-1,0);u<=min(y+1,s.h-1);u++)
     for(int v=max(x-1,0);v<=min(x+1,s.w-1);v++)if(s.px[u*s.w+v])q.push_back(u*s.w+v);
   }
   int count=(int)q.size(); // count unique positions
   sort(q.begin(),q.end());count=int(unique(q.begin(),q.end())-q.begin());
   fprintf(out,"%d,%d,%d,%d,%d,%d,%d,%d,%d\n",i,l,t,r+1-l,b+1-t,count,c1/count,c2/count,c3/count);
  }
 }
 fclose(out);
}
