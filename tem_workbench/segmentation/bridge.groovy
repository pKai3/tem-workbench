// Requests are passed by the Fiji command-line script runner.
// This bridge owns its Weka object. It never attaches to another Fiji process.
#@ String request

import ij.IJ
import ij.ImagePlus
import ij.Prefs
import ij.WindowManager
import ij.gui.Roi
import ij.gui.PolygonRoi
import ij.io.FileSaver
import ij.io.RoiDecoder
import ij.io.RoiEncoder
import groovy.json.JsonSlurper
import groovy.json.JsonOutput
import trainableSegmentation.WekaSegmentation
import trainableSegmentation.Weka_Segmentation
import trainableSegmentation.FeatureStack
import hr.irb.fastRandomForest.FastRandomForest
import java.util.zip.ZipFile
import java.util.zip.ZipOutputStream
import java.util.zip.ZipEntry
import java.nio.file.Files
import java.nio.file.StandardCopyOption
import java.security.MessageDigest
import javax.swing.SwingUtilities
import javax.swing.JButton
import weka.core.Instances

def config = new JsonSlurper().parse(new File(request))
File output = new File(config.output as String); output.mkdirs()
if(config.owner_pid) {
    Thread.startDaemon('workbench-owner-watch') {
        while(true) {
            Thread.sleep(2000)
            def owner=ProcessHandle.of(config.owner_pid as long)
            if(!owner.present || !owner.get().alive)System.exit(130)
        }
    }
}
def atomic = { File file, Object data ->
    File temp = new File(file.parentFile, file.name + '.tmp')
    temp.text = JsonOutput.toJson(data)
    Files.move(temp.toPath(), file.toPath(), StandardCopyOption.REPLACE_EXISTING)
}
def hash = { byte[] b -> MessageDigest.getInstance('SHA-256').digest(b).encodeHex().toString() }
def progress = { String stage -> atomic(new File(output, 'progress.json'), [stage:stage, time:System.currentTimeMillis()]) }
def edt = { Closure task ->
    if (SwingUtilities.isEventDispatchThread()) return task()
    def answer = null; def failure = null
    SwingUtilities.invokeAndWait({try {answer = task()} catch(Throwable t) {failure = t}} as Runnable)
    if(failure != null)throw failure
    return answer
}

try {
    Prefs.setThreads((config.threads ?: 2) as int)
    File input = new File(config.image as String)
    ImagePlus image = IJ.openImage(input.absolutePath)
    if(image == null || image.stackSize != 1) throw new IllegalArgumentException('A single-plane training image is required')
    def cal = config.calibration
    if(cal) {image.calibration.pixelWidth=cal.pixel_width as double; image.calibration.pixelHeight=cal.pixel_height as double; image.calibration.setUnit(cal.unit as String)}
    def source = config.session ? new JsonSlurper().parse(new File(config.session as String, 'session.json')) : [:]
    def modelSource = config.model_session ? new JsonSlurper().parse(new File(config.model_session as String, 'session.json')) : source
    def modelFolder = config.model_session ?: config.session
    def draft = config.annotations ? new JsonSlurper().parse(new File(config.annotations as String)) : null
    def classes = (draft?.classes ?: source.classes) as List
    if(classes == null || classes.size() < 2) throw new IllegalArgumentException('At least two classes are required')
    def cfg = config.settings ?: source.settings ?: source
    def segmenter = new WekaSegmentation(image)
    segmenter.setNumOfClasses(classes.size())
    classes.eachWithIndex{ name, c -> segmenter.setClassLabel(c, name as String) }
    def applySettings = { model ->
        boolean[] enabled = new boolean[FeatureStack.availableFeatures.length]
        for(int i=0;i<enabled.length;i++) enabled[i] = cfg.enabled_features.contains(FeatureStack.availableFeatures[i])
        model.setEnabledFeatures(enabled)
        model.setMinimumSigma((cfg.minimum_sigma ?: 1) as float); model.setMaximumSigma((cfg.maximum_sigma ?: 8) as float)
        model.setMembraneThickness((cfg.membrane_thickness ?: 3) as int); model.setMembranePatchSize((cfg.membrane_patch ?: 19) as int)
        model.setClassBalance(cfg.class_balance as boolean)
    }
    applySettings(segmenter)
    def newForest = {
        def forest = new FastRandomForest()
        forest.setOptions(['-I',String.valueOf(cfg.trees),'-K',String.valueOf(cfg.random_features),'-S',String.valueOf(cfg.seed)] as String[])
        forest.setNumThreads((config.threads ?: 2) as int)
        forest
    }
    segmenter.setClassifier(newForest())
    def decodeStrokes = { data ->
        def result = []
        data.strokes.each { stroke ->
            def roi
            if(stroke.encoded_roi) roi = new RoiDecoder(Base64.decoder.decode(stroke.encoded_roi as String), stroke.id as String).roi
            else {
                float[] xs=stroke.points.collect{it[0] as float} as float[]
                float[] ys=stroke.points.collect{it[1] as float} as float[]
                roi = new PolygonRoi(xs, ys, xs.length, Roi.FREELINE)
                roi.setStrokeWidth((stroke.stroke_width ?: 1) as double)
            }
            if(roi == null) throw new IllegalArgumentException('Unreadable stroke')
            roi.setName(stroke.id as String)
            result.add([class_index:stroke.class_index as int, roi:roi])
        }
        result
    }
    def decoded = draft != null ? decodeStrokes(draft) : []
    if(draft == null && source.rois) {
        def zip = new ZipFile(new File(config.session as String, source.rois as String))
        try {
            source.traces.each { r ->
                if((r.slice ?: 1) != 1)throw new IllegalArgumentException('Only 2D training sessions are supported')
                def entry=zip.getEntry(r.file as String)
                if(entry == null)throw new IllegalArgumentException('Missing ROI: '+r.file)
                byte[] bytes=zip.getInputStream(entry).bytes
                def roi = new RoiDecoder(bytes, r.file as String).roi
                if(roi == null)throw new IllegalArgumentException('Unreadable ROI: '+r.file)
                decoded.add([class_index:r.class_index as int, roi:roi])
            }
        } finally {zip.close()}
    }
    if(!config.training_inputs)decoded.each {r -> segmenter.addExample(r.class_index, r.roi, 1)}
    def capture = { model ->
        def strokes=[]
        for(int c=0;c<model.numOfClasses;c++) {
            int n=0
            for(def original : model.getExamples(c,1)) {
                def roi=original.clone(); def poly=roi.floatPolygon
                if(poly == null || poly.npoints < 2)throw new IllegalArgumentException('Remove the malformed one-point stroke before saving')
                String name=roi.name ?: String.format('class%02d_trace%05d',c,++n)
                // IDs must be unique even when Fiji supplies repeated default names.
                if(strokes.any{it.id == name})name=name+'_'+strokes.size()
                roi.setName(name)
                def stream=new ByteArrayOutputStream();new RoiEncoder(stream).write(roi)
                strokes.add([id:name,class_index:c,points:(0..<poly.npoints).collect{i->[poly.xpoints[i],poly.ypoints[i]]},
                             stroke_width:roi.strokeWidth,roi_type:roi.typeAsString,
                             encoded_roi:Base64.encoder.encodeToString(stream.toByteArray())])
            }
        }
        boolean[] enabled=model.enabledFeatures
        def options=model.classifier.options.toList()
        def option={String flag, fallback -> options.contains(flag)?options[options.indexOf(flag)+1] as int:fallback}
        [classes:(0..<model.numOfClasses).collect{model.getClassLabel(it)}, strokes:strokes,
         settings:[enabled_features:(0..<enabled.length).findAll{enabled[it]}.collect{FeatureStack.availableFeatures[it]},
                   minimum_sigma:model.minimumSigma,maximum_sigma:model.maximumSigma,
                   membrane_thickness:model.membraneThickness,membrane_patch:model.membranePatchSize,
                   class_balance:model.doClassBalance(),trees:option('-I',200),random_features:option('-K',2),seed:option('-S',42)]]
    }
    def save = { model, boolean trained ->
        def data = capture(model)
        atomic(new File(output,'annotations.json'), data)
        if(!new FileSaver(image).saveAsTiff(new File(output,'training_image.tif').absolutePath))throw new IOException('Image save failed')
        def zip = new ZipOutputStream(new FileOutputStream(new File(output,'training_rois.zip')))
        def records=[]
        try {
            data.strokes.eachWithIndex {stroke,n ->
                String filename=String.format('stroke%06d.roi',n)
                zip.putNextEntry(new ZipEntry(filename));zip.write(Base64.decoder.decode(stroke.encoded_roi));zip.closeEntry()
                records.add([file:filename,class_index:stroke.class_index,class_name:data.classes[stroke.class_index],slice:1,roi_type:stroke.roi_type,stroke_width:stroke.stroke_width])
            }
        } finally {zip.close()}
        def state=[classes:data.classes,traces:records,trace_counts:data.classes.collectEntries{c->[c,data.strokes.count{data.classes[it.class_index]==c}]},
                   image:'training_image.tif',rois:'training_rois.zip',annotations:'annotations.json',settings:data.settings,
                   calibration:config.calibration,source:config.source,training_signature:config.training_signature,
                   model_training_status:trained?'matches saved annotations and settings':'untrained or provenance requires retraining',
                   software:[imagej:IJ.version,weka:Weka_Segmentation.PLUGIN_VERSION,java:System.getProperty('java.version')]]
        if(model.trainHeader != null && model.saveClassifier(new File(output,'classifier.model').absolutePath)) {
            state.classifier='classifier.model'
            // ARFF extraction can be expensive; it is optional, never used instead of the ROIs.
            if(config.training_inputs) {
                if(new File(output,'training_data.arff').exists())state.training_data='training_data.arff'
            } else if(trained && model.saveData(new File(output,'training_data.arff').absolutePath))state.training_data='training_data.arff'
        }
        if(new File(output,'probabilities.tif').exists())state.probabilities='probabilities.tif'
        atomic(new File(output,'session.json'),state)
        return state
    }
    String action=config.action
    if(action == 'decode') {
        progress('Decoding editable ImageJ strokes')
        atomic(new File(output,'annotations.json'),capture(segmenter))
    } else if(action == 'checkpoint') {
        progress('Saving editable checkpoint')
        def state=save(segmenter,false)
        if(modelSource.classifier && modelSource.classes == classes) {
            Files.copy(new File(modelFolder as String,modelSource.classifier as String).toPath(),new File(output,'classifier.model').toPath(),StandardCopyOption.REPLACE_EXISTING)
            state.classifier='classifier.model'
            state.classifier_settings=modelSource.classifier_settings ?: modelSource.settings
            state.classifier_training_signature=modelSource.classifier_training_signature ?: modelSource.training_signature
            atomic(new File(output,'session.json'),state)
        }
    } else if(action in ['train','predict']) {
        if(action == 'train') {
            if(config.training_inputs) {
                Instances pooled = null
                def counts = []
                config.training_inputs.eachWithIndex { item, index ->
                    progress('Calculating training features · image '+(index+1)+' of '+config.training_inputs.size())
                    def sampleImage = IJ.openImage(item.image as String)
                    if(sampleImage == null || sampleImage.stackSize != 1)throw new IllegalArgumentException('Unreadable training image')
                    def sample = new WekaSegmentation(sampleImage)
                    sample.setNumOfClasses(classes.size())
                    classes.eachWithIndex {name,c -> sample.setClassLabel(c,name as String)}
                    applySettings(sample)
                    def data = new JsonSlurper().parse(new File(item.annotations as String))
                    if(data.classes != classes)throw new IllegalArgumentException('Training class order differs')
                    decodeStrokes(data).each {r -> sample.addExample(r.class_index,r.roi,1)}
                    if(!sample.featureStackArray.updateFeaturesMT())throw new IllegalStateException('Feature calculation failed')
                    Instances instances = sample.createTrainingInstances()
                    if(instances == null || instances.numInstances()==0)throw new IllegalStateException('Training image has no labelled pixels')
                    if(pooled == null)pooled = new Instances(instances,0)
                    if(!pooled.equalHeaders(instances))throw new IllegalStateException('Training feature headers differ')
                    for(int i=0;i<instances.numInstances();i++)pooled.add(instances.instance(i))
                    counts.add(instances.numInstances())
                    sampleImage.close()
                }
                // No current-image traces here: the frozen inputs already include them.
                segmenter.setLoadedTrainingData(pooled)
                if(!segmenter.setTrainHeader(new Instances(pooled,0)))throw new IllegalStateException('Cannot restore pooled class header')
                segmenter.setUpdateFeatures(false)
                if(!segmenter.writeDataToARFF(pooled,new File(output,'training_data.arff').absolutePath))throw new IOException('Training data save failed')
                atomic(new File(output,'training_counts.json'),[per_image:counts,total:pooled.numInstances()])
            }
            progress('Calculating features and training classifier')
            if(!segmenter.trainClassifier())throw new IllegalStateException('Weka training failed; check class examples and feature availability')
            if(config.training_inputs)decoded.each {r -> segmenter.addExample(r.class_index,r.roi,1)}
        } else {
            progress('Loading classifier')
            if(!modelSource.classifier || !segmenter.loadClassifier(new File(modelFolder as String,modelSource.classifier as String).absolutePath))throw new IllegalStateException('Classifier cannot be restored')
            def actual=(0..<segmenter.numOfClasses).collect{segmenter.getClassLabel(it)}
            if(actual != classes)throw new IllegalStateException('Classifier class order differs from the checkpoint')
        }
        progress('Predicting full-resolution class probabilities')
        def probabilities=segmenter.applyClassifier(image,(config.threads ?: 2) as int,true)
        if(probabilities == null || probabilities.stackSize != classes.size())throw new IllegalStateException('Prediction failed')
        probabilities.setCalibration(image.calibration.copy())
        progress('Saving classifier and probability maps')
        if(!new FileSaver(probabilities).saveAsTiffStack(new File(output,'probabilities.tif').absolutePath))throw new IOException('Probability save failed')
        save(segmenter,action=='train' || (!config.model_ref && source.model_training_status=='matches saved annotations and settings'))
    } else if(action == 'gui') {
        progress('Opening Fiji annotation editor')
        def oldFrames=java.awt.Frame.frames.toList()
        edt{image.title=config.title ?: 'Workbench segmentation';image.show();new Weka_Segmentation().run('')}
        def window=null;long deadline=System.currentTimeMillis()+30000
        while(window == null && System.currentTimeMillis()<deadline) {
            Thread.sleep(100)
            window=java.awt.Frame.frames.find{!oldFrames.contains(it) && it.class.name.contains('Weka_Segmentation$CustomWindow') && it.visible}
        }
        if(window == null)throw new IllegalStateException('Fiji training window did not open')
        def w=window
        edt{
            WindowManager.setCurrentWindow(w)
            for(int c=2;c<classes.size();c++)Weka_Segmentation.createNewClass(classes[c] as String)
            segmenter=w.wekaSegmentation
            def modelCfg=modelSource.classifier_settings ?: modelSource.settings
            if(modelSource.classifier && modelSource.classes == classes && modelCfg == cfg)Weka_Segmentation.loadClassifier(new File(modelFolder as String,modelSource.classifier as String).absolutePath)
            else segmenter.setClassifier(newForest())
            classes.eachWithIndex{name,c->segmenter.setClassLabel(c,name as String)}
            applySettings(segmenter)
            decoded.each{r->segmenter.addExample(r.class_index,r.roi,1)}
            w.updateAddClassButtons();w.updateExampleLists();w.drawExamples();w.repaintAll()
            w.setTitle((config.title ?: 'Workbench')+' — Fiji editor');w.toFront()
        }
        progress('Editing in Fiji; strokes autosave to Workbench')
        String previous='';def latest=null
        def busy={
            def walk;walk={component->
                if(component instanceof JButton && component.text?.toLowerCase()?.contains('stop'))return true
                if(component instanceof java.awt.Container)return component.components.any{walk(it)}
                return false
            };walk(w)
        }
        while(w.visible) {
            if(!edt{busy()}) {
                latest=edt{capture(segmenter)}
                String fingerprint=hash(JsonOutput.toJson(latest).getBytes('UTF-8'))
                if(fingerprint != previous) {atomic(new File(output,'gui_annotations.json'),latest);previous=fingerprint}
                if(new File(output,'close.json').exists()) {
                    progress('Saving Fiji edits')
                    edt{w.setButtonsEnabled(false)}
                    save(segmenter,false)
                    edt{w.dispose()}
                    break
                }
            }
            Thread.sleep(1000)
        }
        // Closing the native window still retains the most recent editable annotation snapshot.
        if(!new File(output,'session.json').exists() && latest != null)atomic(new File(output,'gui_annotations.json'),latest)
    } else throw new IllegalArgumentException('Unknown bridge action: '+action)
    atomic(new File(output,'result.json'),[ok:true]);progress('Complete');System.exit(0)
} catch(Throwable failure) {
    failure.printStackTrace()
    atomic(new File(output,'result.json'),[ok:false,error:failure.toString()])
    System.exit(1)
}
