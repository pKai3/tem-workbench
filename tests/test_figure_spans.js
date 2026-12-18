const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync('web/figures.js','utf8');
const field={value:'',textContent:'',open:false,showModal(){this.open=true}},fields=new Map();
let changed=0,browsed=0;
const context={recipe:{rows:2,columns:3,slots:[{path:'a',row_span:2,column_span:2},{},{path:'b'},{},{},{path:'c'}]},
 selectedPanel:0,hasPanel:slot=>Boolean(slot?.path||slot?.kind==='placeholder'),status(message){context.error=message},
 changed(){changed++},$:(id)=>fields.get(id)||field,hideOutputHover(){},openImageBrowser(){browsed++},renderCards(){},schedulePanelPreview(){},sync(){}};
vm.createContext(context);
vm.runInContext(source.slice(source.indexOf(' function gridPanels('),source.indexOf(' function panelLayoutControls(')),context);
assert.deepEqual(Array.from(context.gridPanels(),e=>e.index),[0,2,5]);
assert.equal(context.swapPanels(0,2),false);assert.equal(context.recipe.slots[0].path,'a');
assert.equal(context.swapPanels(2,5),true);assert.equal(context.recipe.slots[2].path,'c');
vm.runInContext(source.slice(source.indexOf(' function transposeLayout('),source.indexOf(' async function start(')),context);
context.transposeLayout();assert.equal(context.recipe.columns,2);assert.equal(context.recipe.rows,3);
assert.deepEqual(Array.from(context.gridPanels(),e=>e.index),[0,4,5]);
context.transposeLayout();assert.deepEqual(Array.from(context.gridPanels(),e=>e.index),[0,2,5]);
fields.set('fig-rows',{value:'1'});fields.set('fig-columns',{value:'6'});
context.changeLayout();assert.equal(context.recipe.columns,3,'Reject a reshaping that would move a span outside the grid');
vm.runInContext(source.slice(source.indexOf(' function openSlot('),source.indexOf(' function previewPanelHit(')),context);
context.openSlot(0);assert.equal(browsed,0);assert.equal(field.open,true);
context.recipe={rows:1,columns:2,slots:[{},{}]};context.openSlot(1);assert.equal(browsed,1);assert.equal(context.selectedPanel,1);
vm.runInContext(source.slice(source.indexOf(' function previewPanelHit('),source.indexOf(' function highlightPanel(')),context);
context.previewLayout={width:3040,height:1540,panels:[{index:0,x:20,y:20,width:2020,height:1500},{index:2,x:2060,y:20,width:960,height:740}]};
const image={naturalWidth:3040,naturalHeight:1540,getBoundingClientRect:()=>({left:0,top:0,width:1520})};
const hit=(x,y)=>context.previewPanelHit({currentTarget:image,clientX:x/2,clientY:y/2});
assert.equal(hit(1500,1100).index,0,'Covered cells resolve to their anchor');assert.equal(hit(2050,30),null);assert.equal(hit(2100,100).index,2);
console.log('Spans, overlap-safe moves, transposition, bounds, direct empty-slot selection and hit testing passed.');

context.recipe={rows:2,columns:3,slots:[{path:'wide',column_span:2},{},{path:'right'},{path:'below'},{},{}]};
context.selectedPanel=0;context.transposeLayout();
assert.equal(context.recipe.slots[0].row_span,2);assert.equal(context.recipe.slots[0].column_span,1);
assert.deepEqual(Array.from(context.gridPanels(),e=>e.index),[0,1,3,4,5]);
context.transposeLayout();assert.equal(context.recipe.slots[0].column_span,2);assert.equal(context.recipe.slots[0].row_span,1);
