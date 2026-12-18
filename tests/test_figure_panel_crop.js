const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const app=fs.readFileSync('web/figures.js','utf8');
const recipe={crop_metadata:true,aspect:'auto',columns:1,image_padding:0,export_scale_percent:100,
 slots:[{path:'/synthetic.png',width:400,height:300,content_height:280,fit:'fit'}]};
const slot=recipe.slots[0],fields={};
let edits=0;
const context={recipe,changed(){edits++},document:{createElement(tag){
 return {tag,children:[],append(...items){this.children.push(...items)},setAttribute(){}};
}},inputField(parent,label,type,value,change){
 const input={value,change};fields[label]=input;return input;
}};
vm.createContext(context);
vm.runInContext(app.slice(app.indexOf(' function specimenSize('),app.indexOf(' function fileSize('))+
 app.slice(app.indexOf(' function panelCropControls('),app.indexOf(' function panelDisplayName(')),context);
const view=context.panelCropControls(slot),left=fields['Trim left (px)'],bottom=fields['Trim bottom (px)'];
assert.equal(context.exportGeometry().height,700);
left.change('50');bottom.change('30');
assert.equal(slot.trim_px.left,50);
assert.equal(slot.trim_px.bottom,30);
assert.equal(context.exportGeometry().height,715);
left.change('400');
assert.equal(slot.trim_px.left,50);
assert.equal(left.value,50);
assert.equal(edits,2);
const restored=JSON.parse(JSON.stringify(slot));
assert.equal(context.panelCropControls(restored).element.open,true);
view.element.children.find(node=>node.tag==='button').onclick();
assert.equal(slot.trim_px,undefined);
assert.equal(left.value,0);
assert.equal(context.exportGeometry().height,700);
assert.equal(slot.content_height,280);
console.log('Panel crop controls validate source pixels, survive recipe reload and reset without changing the source.');
