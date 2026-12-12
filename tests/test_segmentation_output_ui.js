const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
class Node{
 constructor(tag='div'){this.tagName=tag;this.children=[];this.dataset={};this.style={setProperty(k,v){this[k]=v}};this.value='';this.hidden=false;this.attrs={};this.classList={add(){},remove(){}}}
 set textContent(v){this.text=String(v);this.children.forEach(n=>n.parent=null);this.children=[]}get textContent(){return this.text||''}
 append(...nodes){for(const n of nodes){n.remove();n.parent=this;this.children.push(n)}}
 replaceChildren(...nodes){this.children.forEach(n=>n.parent=null);this.children=[];this.append(...nodes)}
 insertBefore(n,before){n.remove();n.parent=this;this.children.splice(before?this.children.indexOf(before):this.children.length,0,n)}
 remove(){if(this.parent){this.parent.children.splice(this.parent.children.indexOf(this),1);this.parent=null}}
 getBoundingClientRect(){return{height:320}}
 setAttribute(k,v){this.attrs[k]=v}closest(){return null}addEventListener(){}focus(){}
}
const tick=()=>new Promise(r=>setImmediate(r));
async function main(){
 const images=[{id:'a',name:'A'},{id:'b',name:'B'}],ref={image:'a',version:'v1'},family={id:'family',name:'Set 1',versions:[{number:1,ref,training_images:[{image_id:'a'}]}]};
 const prediction=id=>({version:id,classes:['Alpha','Beta'],model_ref:ref,self_applied:id==='pa'});
 const state={mode:'output',images,workflow:{project:'p',name:'Study',mode:'basic',classifier_rows:[{id:'row',classifier_id:'family',training_images:['a'],apply_images:['b']}]},config:{studies:images,classifiers:[family],jobs:[],image_status:{a:{predictions:[prediction('pa')]},b:{predictions:[prediction('pb')]}}}};
 const document={createElement:t=>new Node(t),createElementNS:(_,t)=>new Node(t),body:new Node('body'),addEventListener(){},querySelector(){return null}};
 let observer,mounts=0,destroyed=0,requests=0;
 const context=vm.createContext({console,Map,Set,document,window:{addEventListener(){},SegmentationBasic:require('../web/segmentation-basic.js')},IntersectionObserver:class{constructor(fn){this.fn=fn;observer=this}observe(){}unobserve(){}disconnect(){}},SegmentationImagePreview:{attach(){},badge:()=>new Node()},SegmentationViewer:{phasePicker(){},combinePhases:require('../web/segmentation-viewer.js').combinePhases,getNavigation:()=> 'trackpad',setNavigation(){},area:()=>50,renderCutoffChart(){},async mount(view){mounts++;const canvas=new Node('canvas');view.replaceChildren(canvas);return{snapshot:()=>({selection:{views:[{scale:2}]}}),destroy:()=>destroyed++}}}});
 vm.runInContext(fs.readFileSync('web/segmentation-output.js','utf8'),context);
 const host=new Node(),api=async(action,body)=>{if(action==='compare'){requests++;return{versions:[{}]}}if(action==='output-summary')return{channels:[{name:'Alpha',hist:[1]},{name:'Beta',hist:[1]}],self_applied:body.study==='a',training_image_ids:['a']};throw Error(action)};
 const output=context.window.SegmentationOutput.mount({host,context:()=>state,api,fail:e=>{throw e},getCut:()=>70,setCut(){}});
 const all=(node,fn)=>[...(fn(node)?[node]:[]),...node.children.flatMap(n=>all(n,fn))];
 output.render();await tick();
 const cards=all(host,n=>n.tagName==='article');assert.equal(cards.length,2);assert.equal(cards[0].dataset.outputId,'a/family','Self comes first');
 observer.fn(cards.map(target=>({target,isIntersecting:true})));await tick();
 const canvases=all(host,n=>n.tagName==='canvas');assert.equal(mounts,2);
 const size=all(host,n=>n.attrs['aria-label']==='Output image size')[0];assert.equal(Number(size.value),150);assert.equal(host.style['--seg-output-width'],'540px');size.value='200';size.oninput();assert.equal(host.style['--seg-output-width'],'720px');assert.equal(mounts,2,'Changing card size retains decoded viewers');assert.deepEqual(all(host,n=>n.tagName==='canvas'),canvases);

 for(let i=0;i<5;i++)output.render();assert.equal(mounts,2);assert.equal(destroyed,0);
 observer.fn(cards.map(target=>({target,isIntersecting:false})));await tick();assert.equal(all(host,n=>n.tagName==='canvas').length,2,'Scrolling offscreen retains decoded viewers');
 observer.fn(cards.map(target=>({target,isIntersecting:true})));await tick();assert.equal(requests,2,'Scrolling back does not refetch probability data');
 state.config.jobs=[{id:'job',study:'b',model_ref:ref,state:'running'}];output.render();await tick();assert.deepEqual(all(host,n=>n.tagName==='canvas'),canvases,'Progress polling retains every viewer node');
 state.config.image_status.b.predictions.push({...prediction('new'),self_applied:false});state.config.jobs[0].state='complete';output.render();await tick();
 assert.equal(mounts,3,'Only the finished result gets mounted');assert.equal(destroyed,1);assert.equal(all(cards[0],n=>n.tagName==='canvas')[0],canvases[0]);
 const full=all(cards[0],n=>n.attrs['aria-label']==='Fullscreen A')[0],slot=cards[0].parent;full.onclick();assert.equal(slot.style.height,'320px','Fullscreen reserves the card’s grid space');assert.equal(cards[0].parent,slot);full.onclick();assert.equal(slot.style.height,'');
 state.mode='train';output.render();state.mode='output';output.render();await tick();assert.equal(mounts,3,'Changing workflow stages retains review state');
 console.log('Output UI: keyed updates, offscreen retention, stage retention and isolated completion refresh passed.');
}
main().catch(e=>{console.error(e);process.exitCode=1});
