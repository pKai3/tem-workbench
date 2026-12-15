const assert=require('node:assert/strict');
const {valid,point,dragCrop}=require('../web/segmentation-crop.js');
assert.equal(valid([0,0,2560,2368],2560,2368),true);
for(const roi of [[0,0,0,90],[-1,0,10,20],[0,0,2561,2368],[0,0,2.5,20],[0,0,NaN,20]])assert.equal(valid(roi,2560,2368),false);
assert.deepEqual(point(210,120,{left:10,top:20,width:400,height:200},2000,1000),[1000,500]);
assert.deepEqual(point(-20,500,{left:10,top:20,width:400,height:200},2000,1000),[0,1000]);
assert.deepEqual(dragCrop([10,20,100,80],[20,30],[220,300],'move',200,160),[100,80,100,80]);
assert.deepEqual(dragCrop([10,20,100,80],[20,30],[-50,-50],'move',200,160),[0,0,100,80]);
assert.deepEqual(dragCrop([0,0,200,160],[190,150],[10,20],'draw',200,160),[10,20,180,130]);
assert.deepEqual(dragCrop([0,0,200,160],[200,160],[200,160],'draw',200,160),[198,158,2,2]);
assert.deepEqual(dragCrop([10,20,100,80],[110,100],[150,130],'se',200,160),[10,20,140,110]);
assert.deepEqual(dragCrop([10,20,100,80],[10,20],[500,500],'nw',200,160),[108,98,2,2]);
for(const handle of ['n','ne','e','se','s','sw','w','nw','move','draw']){
 for(const end of [[0,0],[200,160],[110,90]])assert.ok(valid(dragCrop([10,20,100,80],[50,50],end,handle,200,160),200,160),handle);
}
console.log('Crop validation, scaled pointer coordinates, reverse drawing, movement, resizing and source bounds passed.');
