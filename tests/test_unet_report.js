const assert = require('node:assert/strict');
const {fitScale, zoomAt, overlay} = require('../experiments/unet/report.js');
const raw = new Uint8ClampedArray([100,100,100,255, 200,200,200,255, 50,50,50,255]);
const mask = new Uint8ClampedArray([255,255,255,255, 0,0,0,255, 255,255,255,255]);
const ignored = new Uint8ClampedArray([0,0,0,255, 0,0,0,255, 255,255,255,255]);
assert.deepEqual([...overlay(raw,mask,ignored,1,false)], [0,189,140,255, 200,200,200,255, 210,90,180,255]);
assert.deepEqual([...overlay(raw,mask,ignored,0,true)], [255,255,255,255, 0,0,0,255, 210,90,180,255]);
assert.deepEqual([...overlay(raw,mask,ignored,0,false)].slice(0,8), [...raw].slice(0,8));
assert.throws(()=>overlay(raw,mask.slice(4),ignored,.5,false), /dimensions/);
assert.equal(fitScale([{width:640,height:480},{width:500,height:600}],2560,1920),500/2560);
const view={cx:1280,cy:960,scale:.25}, rect={width:600,height:500}, anchor=[123,200];
const next=zoomAt(view,4,anchor,rect,.1);
assert.equal(next.scale,1);
for (const [center,axis,extent] of [['cx',0,'width'],['cy',1,'height']]) {
  assert.equal(view[center]+(anchor[axis]-rect[extent]/2)/view.scale,
               next[center]+(anchor[axis]-rect[extent]/2)/next.scale);
}
assert.equal(zoomAt(view,1000,anchor,rect,.1).scale,16);
assert.equal(zoomAt(view,.001,anchor,rect,.1).scale,.1);
console.log('Native mask overlays, ignored pixels and synchronized zoom geometry passed.');
