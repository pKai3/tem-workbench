const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const app=fs.readFileSync('web/figures.js','utf8');
const recipe={crop_metadata:true,aspect:'auto',columns:1,image_padding:0,export_scale_percent:100,
 slots:[{path:'/synthetic.png',width:400,height:300,content_height:280,fit:'fit'}]};
const slot=recipe.slots[0];
let edits=0;
function element(tag){
 return {tag,children:[],style:{},dataset:{},classList:{add(){},remove(){}},
  append(...items){this.children.push(...items)},add(item){this.children.push(item)},setAttribute(){},querySelectorAll(){return []},
  addEventListener(name,fn){this[name]=fn},removeEventListener(name){delete this[name]},
  remove(){this.removed=true},focus(){this.focused=true},clientWidth:200,clientHeight:100,
  setPointerCapture(){},getBoundingClientRect(){return {left:10,top:20,width:200,height:150}}};
}
const dialog=element('dialog');dialog.dataset.section='edit';
const context={recipe,changed(){edits++},document:{createElement:element},$:()=>dialog,
 Option:class{constructor(label,value){Object.assign(this,{label,value})}},
 ResizeObserver:class{observe(){}disconnect(){}},fitPanelPreview(){},schedulePanelPreview(){},
 api:async (route,params)=>{assert.equal(route,'figures/original');assert.equal(params.path,slot.path);return {image:'source'}},
 status(message){throw Error(message)}};
vm.createContext(context);
vm.runInContext(app.slice(app.indexOf(' function specimenSize('),app.indexOf(' function fileSize('))+
 app.slice(app.indexOf(' function cropPoint('),app.indexOf(' function panelDisplayName(')),context);
const host=element('adjustments'),pane=element('live-preview');
const pointer=(x,y,extra={})=>({clientX:x,clientY:y,button:0,pointerId:1,preventDefault(){},...extra});
const plain=value=>JSON.parse(JSON.stringify(value));
(async()=>{
 context.panelCropActions(slot,host,pane);
 const [crop,reset]=host.children;
 assert.equal(reset.hidden,true);assert.equal(context.exportGeometry().height,700);
 await crop.onclick();
 const editor=pane.children[0],[tools,,area]=editor.children,frame=area.children[0];
 const image=frame.children[0],selector=tools.children[0].children[0];
 assert.equal(dialog.dataset.section,'preview');
 assert.equal(image.src,'source');image.naturalWidth=400;image.naturalHeight=300;image.onload();
 assert.equal(frame.hidden,false);
 assert.equal(frame.style.height,'100px');assert.ok(parseFloat(frame.style.width)<200,'Full original fits both bounds');
 selector.value='1:1';frame.onpointerdown(pointer(35,30));
 frame.onpointermove(pointer(135,80));
 assert.equal(frame.children[2].hidden,false);
 assert.equal(slot.trim_px,undefined,'Dragging previews without committing');
 frame.onpointerup(pointer(135,80));
 assert.deepEqual(plain(slot.trim_px),{left:50,top:20,right:250,bottom:160});
 assert.equal(editor.removed,undefined,'Crop stays editable after release');
 assert.equal(reset.hidden,false);
 assert.equal(edits,1);assert.equal(context.exportGeometry().height,1000);
 frame.onpointerdown(pointer(60,60));
 frame.onpointermove(pointer(85,60));
 assert.equal(slot.trim_px.left,50,'Move also commits only on release');
 frame.onpointerup(pointer(85,60));
 assert.deepEqual(plain(slot.trim_px),{left:100,top:20,right:200,bottom:160});
 assert.equal(edits,2);
 frame.onpointerdown(pointer(78,55));frame.onpointermove(pointer(110,70));frame.onpointercancel(pointer(110,70));
 assert.equal(slot.trim_px.left,100);
 frame.onpointerdown(pointer(78,55));frame.onpointerup(pointer(79,56));assert.equal(edits,2);
 const bounded=context.cropPoint(pointer(300,185),frame.getBoundingClientRect(),400,280,300);
 assert.equal(bounded.x,400);assert.equal(bounded.y,280,'Footer cannot be selected');
 selector.value='16:9';selector.onchange();
 assert.deepEqual(plain(slot.trim_px),{left:100,top:42,right:200,bottom:182},
  'Changing ratio immediately reframes the existing box around its centre');
 assert.equal(slot.crop_ratio,'16:9');
 const se=frame.children[2].children.find(child=>child.dataset.cropCorner==='se');
 frame.onpointerdown(pointer(110,69,{target:se}));frame.onpointermove(pointer(135,83,{target:se}));
 assert.equal(slot.trim_px.right,200,'Corner drag is live but not committed until release');
 frame.onpointerup(pointer(135,83,{target:se}));
 assert.deepEqual(plain(slot.trim_px),{left:100,top:42,right:150,bottom:154},
  'Locked corner resize leaves the opposite corner fixed');
 tools.children.at(-1).onclick();assert.equal(editor.removed,true);assert.equal(dialog.dataset.section,'edit');
 const copied=element('adjustments');
 context.panelCropActions(JSON.parse(JSON.stringify(slot)),copied,pane);
 assert.equal(copied.children[1].hidden,false,'Saved crop restores Reset');
 await copied.children[0].onclick();
 const restoredEditor=pane.children.at(-1),restoredTools=restoredEditor.children[0];
 assert.equal(restoredTools.children[0].children[0].value,'16:9','The ratio survives reopening');
 restoredTools.children.at(-1).onclick();
 reset.onclick();assert.equal(slot.trim_px,undefined);assert.equal(reset.hidden,true);
 assert.equal(crop.focused,true);assert.equal(context.exportGeometry().height,700);
 delete slot.crop_ratio;
 slot.trim_px={left:25,top:10,right:100,bottom:60};
 await crop.onclick();
 const [turnTools,,turnArea]=pane.children.at(-1).children;
 const turnFrame=turnArea.children[0],turnImage=turnFrame.children[0];
 turnImage.naturalWidth=400;turnImage.naturalHeight=300;turnImage.onload();
 turnTools.children[3].onclick();
 assert.equal(slot.rotation_deg,90);
 assert.deepEqual(plain(slot.trim_px),{left:60,top:25,right:10,bottom:100});
 assert.equal(turnImage.style.transform,'rotate(90deg)');
 assert.equal(turnFrame.children[1].hidden,true,'Rotated display clips off the footer');
 assert.deepEqual(plain(context.croppedSize(slot)),[210,275]);
 turnTools.children[1].onclick();
 assert.equal(slot.rotation_deg,undefined);
 assert.deepEqual(plain(slot.trim_px),{left:25,top:10,right:100,bottom:60});
 const rotateHandle=turnFrame.children[2].children.find(child=>child.className==='fig-crop-rotate');
 const startTurn=()=>turnFrame.onpointerdown(pointer(91.25,25,{target:rotateHandle}));
 startTurn();
 const editCount=edits;
 turnFrame.onpointermove(pointer(110,26));
 assert.match(turnImage.style.transform,/^rotate\(-[1-9]/,'Clockwise crop drag turns the image counterclockwise');
 assert.equal(slot.rotation_deg,undefined,'Dragging previews rotation without saving');
 assert.deepEqual(plain(slot.trim_px),{left:25,top:10,right:100,bottom:60});
 turnFrame.onpointercancel(pointer(110,26));
 assert.equal(turnImage.style.transform,'','Cancel reverts the preview');
 assert.equal(edits,editCount);
 startTurn();turnFrame.onpointermove(pointer(110,26));
 const pendingAngle=Number(turnTools.children[2].children[0].value);
 turnFrame.onpointerup(pointer(110,26));
 assert.equal(slot.rotation_deg,pendingAngle);
 assert.equal(edits,editCount+1,'Release commits the rotation once');
 const angle=turnTools.children[2].children[0];angle.value='12.5';angle.onchange();
 assert.equal(slot.rotation_deg,12.5);assert.equal(turnImage.style.transform,'rotate(12.5deg)');
 reset.onclick();assert.equal(slot.rotation_deg,undefined);assert.equal(slot.trim_px,undefined);
 assert.deepEqual(plain(context.cropEdges({x:250,y:220},{x:150,y:40},400,280,2)),{left:150,top:170,right:150,bottom:60});
 assert.deepEqual(plain(context.moveCrop({left:10,top:20,right:30,bottom:40},100,-100)),{left:40,top:0,right:0,bottom:60});
 assert.deepEqual(plain(context.resizeCrop({left:60,top:40,right:100,bottom:100},'nw',
  {x:20,y:10},400,280,0)),{left:20,top:10,right:100,bottom:100});
 console.log('Inline crop reshapes existing selections, preserves the opposite resize corner and saves on release.');
})().catch(error=>{console.error(error);process.exitCode=1});
