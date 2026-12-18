const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const app=fs.readFileSync('web/figures.js','utf8');
const recipe={crop_metadata:true,aspect:'auto',columns:1,image_padding:0,export_scale_percent:100,
 slots:[{path:'/synthetic.png',width:400,height:300,content_height:280,fit:'fit'}]};
const slot=recipe.slots[0];
let edits=0;
function element(tag){
 return {tag,children:[],style:{},append(...items){this.children.push(...items)},setAttribute(){},
  showModal(){this.open=true},close(){this.open=false;this.onclose?.()},remove(){this.removed=true},focus(){this.focused=true},
  setPointerCapture(){},getBoundingClientRect(){return {left:10,top:20,width:200,height:150}}};
}
const body=element('body');
const context={recipe,changed(){edits++},document:{createElement:element,body},
 api:async (route,params)=>{assert.equal(route,'figures/original');assert.equal(params.path,slot.path);return {image:'source'}},
 status(message){throw Error(message)}};
vm.createContext(context);
vm.runInContext(app.slice(app.indexOf(' function specimenSize('),app.indexOf(' function fileSize('))+
 app.slice(app.indexOf(' function cropPoint('),app.indexOf(' function panelDisplayName(')),context);
const host=element('header');
const pointer=(clientX,clientY)=>({clientX,clientY,button:0,pointerId:1,preventDefault(){}});
(async()=>{
 context.panelCropActions(slot,host);
 const [crop,reset]=host.children;
 assert.equal(crop.textContent,'Crop');
 assert.equal(reset.textContent,'Reset crop');
 assert.equal(reset.hidden,true);
 assert.equal(context.exportGeometry().height,700);
 await crop.onclick();
 let dialog=body.children.at(-1),frame=dialog.children[2],image=frame.children[0];
 image.onload();
 assert.equal(frame.hidden,false);
 frame.onpointerdown(pointer(185,145));frame.onpointermove(pointer(35,30));
 assert.equal(frame.children[2].hidden,false);
 assert.equal(slot.trim_px,undefined,'Dragging previews without committing');
 frame.onpointerup(pointer(35,30));
 assert.deepEqual(JSON.parse(JSON.stringify(slot.trim_px)),{left:50,top:20,right:50,bottom:30});
 assert.equal(dialog.removed,true);
 assert.equal(reset.hidden,false);
 assert.equal(edits,1);
 assert.equal(context.exportGeometry().height,767);
 const restored=element('header');context.panelCropActions(JSON.parse(JSON.stringify(slot)),restored);
 assert.equal(restored.children[1].hidden,false);
 await crop.onclick();dialog=body.children.at(-1);frame=dialog.children[2];frame.children[0].onload();
 frame.onpointerdown(pointer(40,60));frame.onpointermove(pointer(100,120));frame.onpointercancel(pointer(100,120));
 assert.equal(slot.trim_px.left,50);
 frame.onpointerdown(pointer(40,60));frame.onpointerup(pointer(41,61));assert.equal(edits,1);
 dialog.close();assert.equal(slot.trim_px.left,50);
 const bounded=context.cropPoint(pointer(300,185),frame.getBoundingClientRect(),400,280,300);
 assert.equal(bounded.x,400);assert.equal(bounded.y,280,'Footer cannot be selected');
 reset.onclick();assert.equal(slot.trim_px,undefined);assert.equal(reset.hidden,true);assert.equal(crop.focused,true);
 assert.equal(context.exportGeometry().height,700);
 assert.equal(slot.content_height,280);
 console.log('Crosshair crop maps reverse drags to source pixels, excludes the footer, persists after release and resets beside Crop.');
})().catch(error=>{console.error(error);process.exitCode=1});
