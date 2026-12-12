const assert=require('node:assert/strict');
const {rowState,latestResults}=require('../web/segmentation-basic.js');
const a={image:'a',version:'v1'},b={image:'b',version:'v2'};
const config={studies:[{id:'a'},{id:'b'},{id:'c'}],jobs:[],classifiers:[],image_status:{a:{training:{strokes:1,counts:[1,0],classes:['A','B'],stroke_signature:'a',settings:{trees:200}}},b:{training:{strokes:1,counts:[0,1],classes:['A','B'],stroke_signature:'b'}},c:{predictions:[]}}};
const row={id:'row',training_images:['a','b'],apply_images:['c']};
assert.equal(rowState(row,config).ready,true,'Classes may be covered across multiple training images');
assert.equal(rowState(row,config).status,'Ready to train (2 strokes)');
assert.equal(rowState(row,config).canApply,false);
const family={id:'family',versions:[{ref:a,number:1,settings:{trees:200},training_images:[{image_id:'a',stroke_signature:'a'},{image_id:'b',stroke_signature:'b'}]}]};
config.classifiers.push(family);row.classifier_id='family';
assert.equal(rowState(row,config).matches,true);assert.equal(rowState(row,config).canApply,true);
config.image_status.b.training.stroke_signature='edited';assert.equal(rowState(row,config).matches,false);assert.equal(rowState(row,config).canApply,false);
config.image_status.b.training.stroke_signature='b';config.image_status.a.training.settings.trees=500;assert.equal(rowState(row,config).matches,false);config.image_status.a.training.settings.trees=200;
config.image_status.b.training.classes=['Different','B'];assert.equal(rowState(row,config).ready,false);config.image_status.b.training.classes=['A','B'];
config.jobs.push({basic_row:'row',state:'running'});assert.equal(rowState(row,config).canApply,false);config.jobs=[];
config.image_status.c.predictions.push({model_ref:a});assert.equal(rowState(row,config).applied,1);
family.versions.push({...family.versions[0],ref:b,number:2});assert.equal(rowState(row,config).applied,0,'Older results are not counted as latest');
assert.deepEqual(latestResults([{model_ref:a},{model_ref:b}],config.classifiers),[{model_ref:b}]);
row.training_images.push('missing');assert.equal(rowState(row,config).ready,false);
console.log('Basic planning: pooled coverage, latest-only output, edited strokes/settings and explicit targets passed.');
const {planState}=require('../web/segmentation-basic.js');
row.training_images.pop();
const otherRow={id:'unready',training_images:['c'],apply_images:['a']};
const plan=planState([row,otherRow],config);
assert.equal(plan.total,2);assert.equal(plan.applicable.length,1);
assert.equal(plan.trainable.length,0,'An unchanged model is reused without retraining');
config.image_status.b.training.stroke_signature='new';
assert.equal(planState([row,otherRow],config).trainable.length,1);
assert.equal(planState([row,otherRow],config).applicable.length,0,'New annotations invalidate readiness immediately');
config.image_status.b.training.stroke_signature='b';
let previewPlan=planState([row],config);
assert.equal(previewPlan.reviewable.length,1,'Existing pooled classifiers can generate missing training previews');
config.jobs.push({study:'a',action:'predict',model_ref:b,state:'queued'});
assert.deepEqual(planState([row],config).reviewable[0].reviewImages,['b'],'Queued previews are not submitted again');
const legacyConfig=structuredClone(config);
legacyConfig.jobs=[];
legacyConfig.classifiers=[{id:'legacy',versions:[{ref:a,number:1,legacy_image:'a',settings:{trees:200}}]}];
legacyConfig.image_status.a.training={strokes:0,counts:[0,0],classes:['A','B'],pending:false,settings:{trees:200}};
const clearedLegacy={id:'legacy-row',classifier_id:'legacy',training_images:['a'],apply_images:['c']};
assert.equal(rowState(clearedLegacy,legacyConfig).canApply,false,'Cleared legacy training inputs cannot appear ready to apply');
assert.equal(planState([clearedLegacy],legacyConfig).reviewable.length,0);

const {suggestedRows,moveImage,selectTraining}=require('../web/segmentation-basic.js');
const {groupImages,inferSample}=require('../web/segmentation-import.js');
const groupInput=[
 {id:'a1',name:'a_b_1.png'}, {id:'a2',name:'a_b_2.png'}, {id:'a3',name:'a_b_3.png'},
 {id:'low',name:'1.5Fe_0.5k',source:{path:'C:\\images\\1.5Fe_0.5k.png'}},
 {id:'high',name:'1.5Fe_6k'},
 {id:'manual',name:'1.5Fe_6k_2.png',sample:'Reviewed alloy',condition:'Reviewed condition'},
 {id:'conflict',name:'alloy_2k_1.png',source:{preparation:{metadata:{magnification:6000}}}},
 {id:'resolved',name:'alloy_2k_2.png',source:{preparation:{metadata:{magnification:6000}}},metadata_review:{metadata:{magnification:2000}}}
];
assert.equal(inferSample('a_b_23.png').value,'a_b');
const groups=groupImages(groupInput);
assert.equal(groups.flatMap(g=>g.images).length,groupInput.length,'Grouping keeps every study image');
assert.deepEqual(groups.find(g=>g.sample==='a_b').images.map(i=>i.id),['a1','a2','a3']);
assert.deepEqual(groups.filter(g=>g.sample==='1.5Fe').map(g=>g.condition),['0.5k','6k'],'Decimal magnifications in bare image names survive');
assert.equal(groups.find(g=>g.images[0].id==='manual').condition,'Reviewed condition');
assert.equal(groups.find(g=>g.images[0].id==='conflict').conflict,true);
assert.equal(groups.find(g=>g.images[0].id==='resolved').conflict,false);
const suggestions=suggestedRows(groups,[],{a2:{training:{strokes:2,counts:[1,1]}}});
assert.deepEqual(suggestions.find(r=>r.training_images.includes('a2')),{training_images:['a2'],apply_images:['a1','a3']},'Prefer an annotated replicate; others are additional targets');
assert.ok(!suggestions.some(r=>r.training_images.includes('conflict')),'Conflicting conditions need review before suggestions');
assert.deepEqual(suggestedRows(groups,suggestions),[],'Building suggestions twice does not duplicate sets');
assert.ok(!suggestedRows(groups,[{training_images:['a1'],apply_images:[]}]).some(r=>r.training_images.some(id=>id==='a2'||id==='a3')),'Partly planned groups do not silently create a competing classifier');
const moved=moveImage({training_images:['a2'],apply_images:['a1','a3']},'a1','apply_images');
assert.deepEqual(moved,{apply_images:['a3'],training_images:['a2','a1']},'Move another replicate into pooled training');
assert.deepEqual(moveImage(moved,'a2','training_images'),{training_images:['a1'],apply_images:['a3','a2']},'Move training image back to application');
assert.deepEqual(selectTraining({training_images:['a1','a2'],apply_images:['a3']},['a2','a3']),{training_images:['a2','a3'],apply_images:['a1']},'Changing training selections preserves deselected inputs as application targets');
const selfOnly={...row,training_images:['a','b'],apply_images:[]};
config.jobs=[];
assert.equal(rowState(selfOnly,config).canApply,true,'Training-only sets can apply automatically to themselves');
assert.deepEqual(rowState(selfOnly,config).targets,['a','b']);
assert.deepEqual(rowState({...selfOnly,apply_images:['a','c']},config).targets,['a','b','c'],'Self targets are applied once');
console.log('Import grouping and editable suggestions: replicate names, reviewed metadata, conflicts, preserved plans, multi-image moves and automatic self-application passed.');

const {rebuiltRows}=require('../web/segmentation-basic.js');
const oldSets=[{id:'old',classifier_id:'model',training_images:['a2','a1'],apply_images:['a3','b1']}];
const split=[{label:'A',images:[{id:'a1'},{id:'a2'},{id:'a3'}]},{label:'B',images:[{id:'b1'},{id:'b2'}]}];
const rebuilt=rebuiltRows(split,oldSets,{b2:{training:{strokes:1,counts:[1]}}});
assert.deepEqual(rebuilt[0],{label:'A',training_images:['a2','a1'],apply_images:['a3'],reuse:'model'},'Keep ordered pooled inputs and reuse their classifier when targets change');
assert.deepEqual(rebuilt[1],{label:'B',training_images:['b2'],apply_images:['b1'],reuse:null},'A new group prefers an annotated input');
const merged=rebuiltRows([{label:'All',images:split.flatMap(g=>g.images)}],rebuilt);
assert.deepEqual(merged[0].training_images,['a2','a1','b2']);
assert.equal(merged[0].reuse,null,'Merged training inputs require training');
assert.deepEqual(oldSets[0].apply_images,['a3','b1'],'Preview is non-mutating');
assert.deepEqual(rebuiltRows([{label:'One',images:[{id:'a2'}]},{label:'Rest',images:[{id:'a1'},{id:'a3'}]}],oldSets).map(r=>r.training_images),[['a2'],['a1']]);

const {rowName,classifierName}=require('../web/segmentation-basic.js');
const naming={classifier_rows:[{id:'first',classifier_id:'old',name:'1.5Fe_2k'},{id:'second',classifier_id:'new',name:'Training set 2'}]};
assert.equal(classifierName(naming,{id:'old',name:'1.5Fe_2k'}),'Training set 1');
assert.equal(classifierName(naming,{id:'new'}),'Training set 2');
assert.equal(classifierName(naming,{id:'second'}),'Training set 2','Untrained sets share the same name');
naming.classifier_rows[0].name='Low magnification';naming.classifier_rows[0].name_customized=true;
assert.equal(rowName(naming.classifier_rows[0],0),'Low magnification');
assert.equal(classifierName(naming,{id:'old',name:'Old model name'}),'Low magnification','Saved model labels do not replace the editable set name');
assert.equal(classifierName(naming,{id:'retired',name:'Confusing image name'}),'Training set 1');
const archived=[{id:'retired',scope:['p','s']},{id:'other',scope:['p','s']}];
assert.equal(classifierName(naming,archived[1],archived),'Training set 2','Separate retired classifiers remain distinguishable');
