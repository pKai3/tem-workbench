const assert=require('node:assert/strict');
const {sampleNames}=require('../web/segmentation-grouping.js');
const groupingImages=[{source:{project_id:'one'},study_group:'Study',sample:'A'}, {source:{source_id:'one'},study_group:'Study',sample:'B'}, {source:{project_id:'one'},study_group:'Study',sample:'A'}, {source:{project_id:'two'},study_group:'Study',sample:'Other project'}, {source:{project_id:'one'},study_group:'Elsewhere',sample:'Other study'}];
assert.deepEqual(sampleNames(groupingImages,'one','Study'),['A','B']);
assert.deepEqual(sampleNames(groupingImages,'two','Study'),['Other project']);
assert.deepEqual(sampleNames(groupingImages,'one','New study'),[]);
assert.deepEqual(sampleNames([{source:{},sample:'Existing'}],'',''),['Existing']);
const {segmentDistance,hitStroke,worldPoint,strokeSegment,displayStrokeWidth,validStroke,selectStrokes,reclassStrokes,deleteStrokes,removeClass,applyTrainingPreset,jobPresentation,phaseOverlay}=require('../web/segmentation.js');
const {area,threshold,tiff,wheelAction,zoomAt,minimumZoom,constrainView}=require('../web/segmentation-viewer.js');
const {studyChoices,studyKey,basicWorkspace}=require('../web/segmentation.js');
const studies=studyChoices(groupingImages,[{project:'two',name:'Study',mode:'basic'},{project:'one',name:'Empty',mode:'basic'},{project:'one',name:'Study',mode:'basic'},{project:'one',name:'Elsewhere',mode:'advanced'}],[{id:'one',name:'One'},{id:'two',name:'Two'}]);
assert.equal(studies.length,3,'One entry per project/study, including empty studies');
assert.equal(studies.filter(s=>s.name==='Study').length,2,'Same-name studies never combine projects');
assert.equal(studies.find(s=>s.key===studyKey('two','Study')).label,'Study · Two');
assert.equal(studyChoices(groupingImages,[],[],'two').length,0);
assert.deepEqual(studyChoices([],[],[]),[],'An empty project does not expose all images');
assert.equal(studyChoices([], [{project:'one',name:'Imported study',mode:'basic',imported:{imported_at:1}}], [], 'one')[0].label,'Imported study · Imported');
const basicStatus=basicWorkspace({study_workflows:[{project:'one',name:'Study',mode:'basic'},{project:'two',name:'Study',mode:'advanced'}],studies:groupingImages,removed_images:groupingImages,classifiers:[{id:'kept',scope:['one','Study']},{id:'hidden',scope:['two','Study']}],deleted_studies:[{name:'Kept',mode:'basic'},{name:'Hidden',mode:'advanced'},{name:'Legacy'}]});
assert.equal(basicStatus.studies.length,3,'Only images in an explicit Basic study are exposed, including startup selection');
assert.equal(basicStatus.removed_images.length,3);
assert.deepEqual(basicStatus.classifiers.map(f=>f.id),['kept']);
assert.deepEqual(basicStatus.deleted_studies.map(w=>w.name),['Kept'],'Advanced studies cannot be restored through the UI');
assert.equal(basicStatus.study_workflows.length,1);
assert.equal(segmentDistance([5,3],[0,0],[10,0]),3);
assert.equal(segmentDistance([12,0],[0,0],[10,0]),2);
assert(hitStroke([5,2],{points:[[0,0],[10,0]],stroke_width:4},0));
assert(!hitStroke([5,4],{points:[[0,0],[10,0]],stroke_width:4},0));
assert.deepEqual(worldPoint(100,75,{cx:1000,cy:700,scale:2},200,150),[1000,700]);
assert.deepEqual(worldPoint(120,75,{cx:1000,cy:700,scale:2},200,150),[1010,700]);
const dense=strokeSegment([0,0],[30,40]);assert.equal(dense.length,50);assert.deepEqual(dense.at(-1),[30,40]);
assert(dense.every((p,i)=>Math.hypot(p[0]-(i?dense[i-1][0]:0),p[1]-(i?dense[i-1][1]:0))<=1.000001));
assert.deepEqual(strokeSegment([2,2],[2,2]),[]);
// Display width is in screen pixels; it must never change the saved training width.
const trainingStroke=Object.freeze({stroke_width:2});
for(const scale of [.1,.25,1,4]){
 assert.equal(displayStrokeWidth(trainingStroke.stroke_width,scale,2)*scale,Math.max(2,2*scale));
 assert.equal(displayStrokeWidth(trainingStroke.stroke_width,scale,0),2);
 assert.equal(trainingStroke.stroke_width,2);
}
assert(!validStroke([[5,5]],.25),'A click is not a line');
assert(!validStroke([[5,5],[5.01,5]],1),'Do not convert a click to a fabricated line');
assert(!validStroke([[5,5],[6,5],[5,6],[5,5]],1),'Small cumulative jitter is not an intentional stroke');
assert(!validStroke([[5,5],[15,5]],.25),'Require three screen pixels of travel');
assert(validStroke([[5,5],[17,5]],.25));
assert(!validStroke([[5,5],[5.5,5]],32),'Require at least one source pixel at high zoom');
assert(validStroke([[5,5],[6,5]],32));
assert(validStroke([[5,5],[15,5],[5,5]],1),'A deliberately drawn loop is valid');
const originalStrokes=[{id:'one',class_index:0,stroke_width:2,points:[[1,2],[3,4]],encoded_roi:'unchanged ROI'}, {id:'two',class_index:1,points:[[4,5],[6,7]]}];
const reassigned=reclassStrokes(originalStrokes,new Set(['one']),2);
assert.equal(originalStrokes[0].class_index,0,'Reclassification leaves the undo snapshot unchanged');
assert.deepEqual(reassigned[0],{...originalStrokes[0],class_index:2});assert.equal(reassigned[1],originalStrokes[1]);
assert.equal(reassigned[0].points,originalStrokes[0].points);assert.equal(reassigned[0].encoded_roi,originalStrokes[0].encoded_roi);
// Selection toggles are immutable; batch edits preserve order, geometry and undo snapshots.
const firstSelection=selectStrokes(new Set(),'one',false);
const bothSelection=selectStrokes(firstSelection,'two',true);
assert.deepEqual([...firstSelection],['one']);assert.deepEqual([...bothSelection],['one','two']);
assert.deepEqual([...selectStrokes(bothSelection,'one',true)],['two']);
assert.deepEqual([...selectStrokes(bothSelection,null,true)],['one','two']);
assert.deepEqual([...selectStrokes(bothSelection,null,false)],[]);
assert.deepEqual([...selectStrokes(bothSelection,'two',false)],['two']);
const batchClass=reclassStrokes(originalStrokes,bothSelection,2);
assert.deepEqual(batchClass.map(stroke=>stroke.class_index),[2,2]);
assert.equal(batchClass[0].encoded_roi,originalStrokes[0].encoded_roi);assert.equal(batchClass[1].points,originalStrokes[1].points);
assert.deepEqual(deleteStrokes(originalStrokes,bothSelection),[]);assert.equal(originalStrokes.length,2);
assert.deepEqual(deleteStrokes(originalStrokes,firstSelection),[originalStrokes[1]]);
const classStrokes=[...originalStrokes,{id:'three',class_index:2,points:[[8,9],[10,11]],encoded_roi:'roi3'}];
const merged=removeClass(['One','Two','Three'],classStrokes,0,2);
assert.deepEqual(merged.classes,['Two','Three']);assert.deepEqual(merged.strokes.map(stroke=>stroke.class_index),[1,0,1]);
assert.equal(merged.strokes[0].points,classStrokes[0].points);assert.equal(merged.strokes[2].encoded_roi,'roi3');
const deletedClass=removeClass(['One','Two','Three'],classStrokes,1);
assert.deepEqual(deletedClass.classes,['One','Three']);assert.deepEqual(deletedClass.strokes.map(stroke=>[stroke.id,stroke.class_index]),[['one',0],['three',1]]);
assert.deepEqual(classStrokes.map(stroke=>stroke.class_index),[0,1,2],'Class removal preserves the undo snapshot');
assert.deepEqual(removeClass(['One','Two','Three'],classStrokes,2,0).strokes.map(stroke=>stroke.class_index),[0,1,0]);
assert.throws(()=>removeClass(['One','Two'],originalStrokes,0),/at least two/);
assert.throws(()=>removeClass(['One','Two','Three'],classStrokes,1,1),/another class/);
assert.throws(()=>removeClass(['One','Two','Three'],classStrokes,5),/Choose a class/);
const settings={trees:200,seed:123,class_balance:false,minimum_sigma:1,maximum_sigma:8,enabled_features:['Hessian']};
assert.deepEqual(applyTrainingPreset(settings,'trees'),{...settings,trees:500});
const defaults=applyTrainingPreset(settings,'standard');assert.equal(defaults.seed,123);assert.equal(defaults.class_balance,false);assert.equal(defaults.enabled_features.length,5);assert.deepEqual(settings.enabled_features,['Hessian']);
assert.equal(applyTrainingPreset(settings,'fine').minimum_sigma,.5);assert.equal(applyTrainingPreset(settings,'broad').maximum_sigma,16);
assert.equal(jobPresentation({state:'running',stage:'Queued'}).stage,'Starting Fiji');
assert.equal(jobPresentation({state:'running',stage:'Training'}).value,null,'Unknown progress must stay indeterminate');
assert.equal(jobPresentation({state:'complete',stage:'Complete'}).value,1);
assert.equal(jobPresentation({state:'editing',stage:'Editing in Fiji'}).busy,false);
const palette=[[10,20,30],[40,50,60]],labels=Uint8Array.from([0,1,0]);
assert.deepEqual([...phaseOverlay(labels,null,-1,70,palette)],[10,20,30,255,40,50,60,255,10,20,30,255]);
assert.deepEqual([...phaseOverlay(labels,Uint8Array.from([69,70,100]),1,70,palette)],[0,0,0,0,40,50,60,255,40,50,60,255],'Phase threshold includes equality and is independent of winner labels');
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
const minimum=minimumZoom(1000,600,2560,1920);
assert.equal(minimum,.28125,'Zoom-out stops at 90% of the fit scale');
assert.equal(zoomAt({cx:1280,cy:960,scale:1},.001,[500,300],1000,600,minimum).scale,minimum);
assert.deepEqual(constrainView({cx:-5000,cy:5000,scale:.01},1000,600,2560,1920),{cx:1280,cy:960,scale:minimum},'A fully visible image stays centered');
assert.deepEqual(constrainView({cx:-5000,cy:5000,scale:1},1000,600,2560,1920),{cx:500,cy:1620,scale:1},'Pan stops at each image edge');
assert.deepEqual(constrainView({cx:5000,cy:-5000,scale:1},1000,600,2560,1920),{cx:2060,cy:300,scale:1});
assert.deepEqual(constrainView({cx:0,cy:0,scale:1},1000,600,500,1920),{cx:250,cy:300,scale:1},'Center only the axis on which the image fits');
for(const [cw,ch,iw,ih] of [[1000,600,2560,1920],[500,300,2560,1914],[400,800,64,1024]])for(const scale of [.01,.5,1,8]){
 const constrained=constrainView({cx:-1e6,cy:1e6,scale},cw,ch,iw,ih);
 assert(constrained.scale>=minimumZoom(cw,ch,iw,ih));
 for(const [center,viewport,size]of[[constrained.cx,cw,iw],[constrained.cy,ch,ih]]){
  if(viewport/constrained.scale>=size)assert.equal(center,size/2);
  else{assert(center-viewport/(2*constrained.scale)>=-1e-8);assert(center+viewport/(2*constrained.scale)<=size+1e-8)}
 }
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
// Classifier defaults are pinned and inherit from the nearest explicit group.
const models=require('../web/segmentation-models.js');
const image={id:'field',source:{project_id:'project'},study_group:'Study',sample:'Sample',condition:'6k'};
assert.deepEqual(models.pathOf(image),['project','Study','Sample','6k']);
const assignments={},a={image:'a',version:'v1'},b={image:'b',version:'v2'};
assignments[JSON.stringify(['project','Study'])]=a;
assert.deepEqual(models.effective(image,assignments),{level:'study',ref:a});
assignments[JSON.stringify(['project','Study','Sample'])]=b;
assert.deepEqual(models.effective(image,assignments),{level:'sample',ref:b});
assignments[JSON.stringify(['project','Study','Sample','6k'])]=a;
assert.deepEqual(models.effective(image,assignments),{level:'condition',ref:a});
assignments[JSON.stringify(['project','Study','Sample','6k','field'])]=b;
assert.deepEqual(models.effective(image,assignments),{level:'image',ref:b});
assert.deepEqual(models.effective({...image,id:'replicate'},assignments),{level:'condition',ref:a});
assert.equal(models.key(a),'a/v1');
const following={family:'shared',follow_latest:true},followingAssignments={[JSON.stringify(['project','Study'])]:following};
assert.equal(models.selectionKey(following),'latest:shared');
assert.equal(models.effective(image,followingAssignments,[{id:'shared',versions:[{ref:a}]}]).ref,a);
assert.equal(models.effective(image,followingAssignments,[{id:'shared',versions:[{ref:a},{ref:b}]}]).ref,b);
assert.equal(models.effective(image,followingAssignments,[{id:'other',versions:[{ref:b}]}]).ref,undefined,'Do not substitute another family');
const folderImport=require('../web/segmentation-import.js');
assert(folderImport.inFolder('/sample/6k/repeat','/sample'));
assert(!folderImport.inFolder('/sample20','/sample'));
assert(!folderImport.inFolder('/sample/6k','/sample',false));
assert.equal(folderImport.folderCondition('/sample/6k/repeat','/sample'),'6k');
assert.equal(folderImport.folderCondition('/sample','/sample','Default'),'Default');
assert(folderImport.inFolder('C:\\samples\\6k','C:\\samples'));
const thumbnails=require('../web/image-browser.js');
assert.equal(thumbnails.fileType({name:'Image.TIF'}),'tiff');
assert.equal(thumbnails.previewUrl({name:'native.dm4',path:'/native.dm4'}),null);
assert.equal(thumbnails.previewUrl({name:'native.dm4',path:'/native.dm4',thumbnail_path:'/native.png'}),'/api/figures/thumbnail?path=%2Fnative.png');

const {historyKind,historyLabel}=require('../web/segmentation.js');
assert.equal(historyKind({label:'Imported baseline',probabilities:'p.tif'}),'Imported session');
assert.equal(historyKind({action:'train',probabilities:'p.tif'}),'Trained classifier');
assert.equal(historyKind({action:'predict',probabilities:'p.tif',model_ref:a}),'Result');
assert.equal(historyKind({classifier:'model',model_ref:a}),'Saved strokes');
assert.equal(historyLabel({label:'Trial 1',action:'train',probabilities:'p.tif'}),'Trained classifier · Trial 1');
assert.equal(folderImport.inferCondition('1.5Fe_0.5k.tif').value,'0.5k');
assert.equal(folderImport.inferCondition('3Fe_6k.tif',{magnification:{value:6000,source:'TIFF'}}).conflict,false);
const conflict=folderImport.inferCondition('3Fe_6k.tif',{magnification:{value:'2kx',source:'Footer OCR'}});
assert.equal(conflict.conflict,true);assert.deepEqual(conflict.alternatives,['6k','2k']);
assert.equal(folderImport.inferCondition('alloy_aged_600C_2h_20kx.tif').value,'aged · 600 °C · 2 h · 20k');
assert.equal(folderImport.inferCondition('replicate_003_15kV.tif').value,'');
assert.equal(folderImport.inferCondition('field.tif',{magnification:{value:'x 6,000'}}).value,'6k');
assert.equal(folderImport.inferCondition('image_003.tif',{},'Annealed').value,'Annealed');
assert.equal(folderImport.inferCondition('image.tif',{condition:{value:'Annealed'}}).value,'Annealed');
const membershipRow={path:'/images/a.tif',study_memberships:[{id:'one',project:'p',study:'A',removed:false},{id:'two',project:'p',study:'B',removed:false},{id:'three',project:'q',study:'A',removed:true}]};
assert.deepEqual(folderImport.memberships(membershipRow,[],'p','A').map(i=>i.id),['one']);
assert.equal(folderImport.memberships(membershipRow,[],'p','').length,2);
assert.equal(folderImport.memberships({path:'/images/a.tif'},[{id:'one',source:{path:'/images/a.tif',project_id:'p'},study_group:'A'}],'p','A').length,1);

assert.equal(models.trainingBadge({pending:true,saved_classifier:true}).kind,'pending');
assert.equal(models.trainingBadge({pending:false,saved_classifier:true,trained:true}).kind,'trained');
assert.equal(models.trainingBadge({}),null);
const modelChoices=models.classifierVersions([{name:'One',versions:[{number:1,ref:a},{number:3,ref:b}]},{name:'Other',versions:[{number:1,ref:{image:'c',version:'v1'}}]}]);
assert.equal(models.olderVersionNotice(modelChoices[0]),'Older classifier — v1; latest is v3.');
assert.equal(models.olderVersionNotice(modelChoices[1]),'');assert.equal(models.olderVersionNotice(modelChoices[2]),'');
assert.equal(folderImport.inferSample('1.5W-1.5Fe_6k.tif').value,'1.5W-1.5Fe');
assert.equal(folderImport.inferSample('3Fe_2k.tif').value,'3Fe');
assert.equal(folderImport.inferSample('1.5Fe_0.5k.tif').value,'1.5Fe');
assert.equal(folderImport.inferSample('field.tif',{sample:{value:'Ti alloy'}}).value,'Ti alloy');
assert.equal(folderImport.inferSample('Alloy_field_3.tif').value,'Alloy');
assert.deepEqual(folderImport.samplePlan([{sample:'A',checked:true,prepared:true},{sample:'B',checked:true,prepared:true},{sample:'B',checked:true,prepared:true},{sample:'C',checked:false,prepared:true}],['A']),{created:['B'],existing:['A']});
const {isApplicationResult}=require('../web/segmentation.js');
assert(isApplicationResult({action:'predict'}));assert(!isApplicationResult({action:'train',probabilities:'probabilities.tif'}));

const comparison=require('../web/segmentation-compare.js');
assert.deepEqual(comparison.commonClasses([{classes:['Beta','Alpha']},{classes:['Alpha','Beta','Other']},{classes:['Beta','Other']}]),['Beta']);
assert.deepEqual(comparison.commonClasses([{classes:['A']},{classes:['B']}]),[]);

// A zero-baseline cutoff curve uses the same inclusive rule as the exported mask.
const {cutoffCurve}=require('../web/segmentation-viewer.js');
const cutoffHist=Array(101).fill(0);cutoffHist[0]=2;cutoffHist[70]=3;cutoffHist[100]=5;
assert.equal(cutoffCurve(cutoffHist)[0],100);
assert.equal(cutoffCurve(cutoffHist)[70],80);
assert.equal(cutoffCurve(cutoffHist)[71],50);
assert.equal(cutoffCurve(cutoffHist)[100],50);
assert(cutoffCurve(Array(101).fill(0)).every(v=>v===0));
for(let cutoff=0;cutoff<=100;cutoff++)assert.equal(cutoffCurve(cutoffHist)[cutoff],area(cutoffHist,cutoff));

const {uniqueResults}=require('../web/segmentation-compare.js');
const model={image:'a',version:'trained'};
const repeated=[{image:'a',version:'trained',model_ref:model},{image:'a',version:'repeat',model_ref:model}];
assert.equal(uniqueResults(repeated).length,1);
assert.equal(uniqueResults(repeated)[0].version,'repeat');
assert.equal(uniqueResults([...repeated,{image:'b',version:'application',model_ref:model}]).length,2);
assert.equal(uniqueResults([...repeated,{image:'a',version:'new',model_ref:{image:'a',version:'new'}}]).length,2);
assert.equal(uniqueResults([{...repeated[0],model_sha256:'same'},{...repeated[1],model_ref:{image:'a',version:'copy'},model_sha256:'same'}]).length,1);

// Different-image zoom links scale changes only, keeping independent pan positions.
const {changeViews}=require('../web/segmentation-viewer.js');
const views=[{cx:10,cy:20,scale:1},{cx:30,cy:40,scale:2},{cx:50,cy:60,scale:3}];
changeViews(views,1,{cx:32,cy:41,scale:4},false,true,true);
assert.deepEqual(views,[{cx:10,cy:20,scale:4},{cx:32,cy:41,scale:4},{cx:50,cy:60,scale:4}]);
changeViews(views,0,{cx:15,cy:25,scale:4},false,true,false);
assert.deepEqual(views[1],{cx:32,cy:41,scale:4},'Panning never moves other images');
changeViews(views,2,{scale:5},false,false,true);
assert.equal(views[0].scale,4,'Unlinked zoom stays local');
changeViews(views,2,{scale:0},false,true,true);
assert.ok(views.every(v=>v.scale===0),'Fit is shared while each image fits its own canvas');
changeViews(views,0,{cx:80,cy:90,scale:6},true,false,true);
assert.ok(views.every(v=>v.cx===80&&v.cy===90&&v.scale===6),'Same-image pan and zoom stay fully linked');
const {groupedResults}=require('../web/segmentation-compare.js');
const catalog=[{id:'f2',versions:[{ref:{image:'train2',version:'v'}}]},{id:'f1',versions:[{ref:{image:'train1',version:'v'}}]}];
const workflow={classifier_rows:[{classifier_id:'f1'},{classifier_id:'f2'}]};
const choices=[{image:'a',version:'result1',imageName:'Image 10',model_ref:catalog[0].versions[0].ref},{image:'a',version:'result2',imageName:'Image 10',model_ref:catalog[1].versions[0].ref},{image:'b',version:'result3',imageName:'Image 2',model_ref:catalog[1].versions[0].ref}];
const grouped=groupedResults(choices,catalog,workflow,r=>r.image);
assert.deepEqual(grouped.map(g=>g.label),['train1','train2'],'Choices follow Prepare training-set order');
assert.deepEqual(grouped[0].entries.map(e=>e.imageName),['Image 2','Image 10']);
assert.equal(grouped.flatMap(g=>g.entries).length,3,'The same image under different classifiers remains selectable');
