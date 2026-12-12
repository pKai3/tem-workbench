const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync('web/segmentation.js','utf8'),listeners={},fields={};
const $=id=>fields[id]??={setAttribute(k,v){this[k]=v},click(){},focus(){}};
let popup=false,dialog=false,focus=true;
const context=vm.createContext({$,workspaceMode:'train',resultData:{id:'saved'},maskPeeking:false,requestDraw(){},
 document:{addEventListener(type,fn){(listeners[type]??=[]).push(fn)},querySelector(selector){return(dialog&&selector.includes('dialog'))||(popup&&selector.includes('popover'))?{}:null},body:{classList:{contains:()=>focus,toggle:(_,value)=>focus=value}}},canvas:{focus(){}},setDrawingFocus:value=>focus=value});
let a=source.indexOf(' function setMaskPeek('),b=source.indexOf(" $('result-phase').onchange",a);vm.runInContext(source.slice(a,b),context);
const event=(type,typing=false)=>({code:type,key:type==='Space'?' ':type,preventDefault(){this.prevented=true},stopImmediatePropagation(){},target:{closest:()=>typing?{}:null}});
listeners.keydown[0](event('Space'));assert.equal(context.maskPeeking,true,'Space hides the mask in Train');
context.setMaskPeek(false);listeners.keydown[0](event('Space',true));assert.equal(context.maskPeeking,false,'Typing never triggers mask review');
dialog=true;listeners.keydown[0](event('Space'));assert.equal(context.maskPeeking,false);dialog=false;
context.workspaceMode='output';listeners.keydown[0](event('Space'));assert.equal(context.maskPeeking,false,'Output uses its own viewers');
a=source.indexOf(" $('fullscreen-draw').onclick=");b=source.indexOf(' function resetPreparation()',a);vm.runInContext(source.slice(a,b),context);
const escape=listeners.keydown.at(-1);dialog=true;escape(event('Escape'));assert.equal(focus,true,'Class dialog consumes Escape before fullscreen');dialog=false;popup=true;escape(event('Escape'));assert.equal(focus,true,'Popover consumes Escape before fullscreen');popup=false;escape(event('Escape'));assert.equal(focus,false,'Escape exits after all popups close');
console.log('Training review: Space routing, text fields, dialogs and fullscreen Escape priority passed.');
