const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert')
const path=require('node:path')
const gallery=path.resolve(__dirname,'../Gallery')
const html=fs.readFileSync(path.join(gallery,'Gallery.html'),'utf8')
const source=html.split('<script>')[1].split('</script>')[0]
class Elem{
 constructor(){this.style={};this.children=[];this.parentElement={clientWidth:612,clientHeight:402};this.classList={toggle(){}}}
 add(elem){this.children.push(elem)}
 append(...elems){this.children.push(...elems)}
 replaceChildren(){this.children=[]}
 click(){if(!this.disabled)this.onclick()}
}
let elements={},keys={},loop,pending;
const context={document:{getElementById(id){return elements[id]??=new Elem()},createElement(){return new Elem()}},
    location:{hash:'#460'},history:{replaceState(a,b,url){context.location.hash=url}},
    addEventListener(name,fn){keys[name]=fn},Image:Elem,Option:Elem,
    setInterval(f){pending=f;return loop=1},clearInterval(){pending=null;loop=null}}
vm.runInNewContext(source,context)
assert.equal(elements.frame.value,460)
const show=n=>{elements.frame.onchange({target:{value:n}})}
for(let i=22;i<=519;i++){
 show(i)
 assert.equal(elements.frame.value,i)
 assert(elements.old.src.startsWith('data:image/png;base64,iVBORw0KGgo'))
 assert.equal(elements.reference.src,elements.old.src)
 assert.deepEqual(elements.reference.style,elements.old.style)
 assert(elements.fresh.src.endsWith(String(i).padStart(3,'0')+'.png'))
 for(const link of elements.files.children)assert(fs.existsSync(path.join(gallery,link.href)),link.href)
 for(const el of [elements.old,elements.fresh])
  for(const key of ['left','top','width','height'])assert(Number.isFinite(parseFloat(el.style[key])))
}
elements.overlay.oninput({target:{value:'48'}})
assert.equal(elements.reference.style.opacity,.48)
assert.equal(elements.opacity.textContent,'48%')
for(let g=0;g<elements.groups.children.length;g++){
 elements.groups.onchange({target:{value:g}})
 const initial=elements.frame.value
 const count=elements.strip.children.length
 if(count>1){
  elements.play.click();assert(pending)
  for(let n=0;n<count;n++)pending()
  assert.equal(elements.frame.value,initial)
  elements.play.click();assert(!pending)
  elements.next.click();assert.notEqual(elements.frame.value,initial)
  elements.back.click();assert.equal(elements.frame.value,initial)
 }
}
console.log('All 498 frame links, indices, geometry and 57 group controls OK')
