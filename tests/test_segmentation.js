const assert=require('node:assert/strict');
const {segmentDistance,hitStroke,worldPoint,strokeSegment}=require('../web/segmentation.js');
const {area,threshold,tiff,wheelAction,zoomAt}=require('../web/segmentation-viewer.js');
assert.equal(segmentDistance([5,3],[0,0],[10,0]),3);
assert.equal(segmentDistance([12,0],[0,0],[10,0]),2);
assert(hitStroke([5,2],{points:[[0,0],[10,0]],stroke_width:4},0));
assert(!hitStroke([5,4],{points:[[0,0],[10,0]],stroke_width:4},0));
assert.deepEqual(worldPoint(100,75,{cx:1000,cy:700,scale:2},200,150),[1000,700]);
assert.deepEqual(worldPoint(120,75,{cx:1000,cy:700,scale:2},200,150),[1010,700]);
const dense=strokeSegment([0,0],[30,40]);assert.equal(dense.length,50);assert.deepEqual(dense.at(-1),[30,40]);
assert(dense.every((p,i)=>Math.hypot(p[0]-(i?dense[i-1][0]:0),p[1]-(i?dense[i-1][1]:0))<=1.000001));
assert.deepEqual(strokeSegment([2,2],[2,2]),[]);
// The shared wheel policy reverses pan/zoom without changing pinch behavior.
for(const mode of ['trackpad','mouse']){
 assert.equal(wheelAction({deltaY:20},mode).zoom,mode==='mouse');
 assert.equal(wheelAction({deltaY:20,shiftKey:true},mode).zoom,mode==='trackpad');
 for(const key of ['ctrlKey','metaKey'])for(const shiftKey of [false,true])
  assert.equal(wheelAction({deltaY:20,[key]:true,shiftKey},mode).zoom,true);
}
assert.deepEqual(wheelAction({deltaX:3,deltaY:2,deltaMode:1}),{zoom:false,dx:48,dy:32,delta:32});
assert.equal(wheelAction({deltaX:25,deltaY:0,shiftKey:true}).delta,25);
const original={cx:1000,cy:700,scale:.5},anchor=[27,119];
for(const factor of [.001,.5,2,1000]){
 const next=zoomAt(original,factor,anchor,200,150);
 const before=worldPoint(...anchor,original,200,150),after=worldPoint(...anchor,next,200,150);
 assert(before.every((v,i)=>Math.abs(v-after[i])<1e-8),'zoom keeps the source point under the pointer fixed, including at limits');
 assert(next.scale>=.02&&next.scale<=32);
}
const hist=Array(101).fill(0);hist[0]=1;hist[70]=2;hist[100]=1;
assert.equal(area(hist,0),100);assert.equal(area(hist,70),75);assert.equal(area(hist,71),25);
assert.deepEqual([...threshold(Uint8Array.from([0,69,70,100]),70)],[0,0,255,255]);
const buf=tiff(Uint8Array.from([0,255,255,0]),2,2,{calibration:{pixel_width:.0078125,pixel_height:.015625,unit:'um'}});
const view=new DataView(buf);assert.equal(view.getUint16(2,true),42);
const count=view.getUint16(8,true),tags={};for(let i=0;i<count;i++){const p=10+i*12;tags[view.getUint16(p,true)]=[view.getUint16(p+2,true),view.getUint32(p+4,true),view.getUint32(p+8,true)]}
assert.equal(tags[256][2],2);assert.equal(tags[257][2],2);
assert.equal(view.getUint32(tags[282][2],true)/view.getUint32(tags[282][2]+4,true),128);
assert.equal(view.getUint32(tags[283][2],true)/view.getUint32(tags[283][2]+4,true),64);
assert.deepEqual([...new Uint8Array(buf).slice(tags[273][2])],[0,255,255,0]);
console.log('Segmentation geometry, navigation, thresholds and portable TIFF checks passed.');
