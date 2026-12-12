"""Dataset rules run with normal dependencies; the model smoke test is optional."""
import importlib.util
import json
from pathlib import Path
from types import SimpleNamespace
import tempfile
import unittest
import numpy as np
from PIL import Image
from experiments.unet.data import binary_labels,normalize,load_dataset,sha,write

class UNetDataTests(unittest.TestCase):
    def test_binary_complement_and_exclusion(self):
        beta=np.array([[.49,.5,.9],[0,1,.2]],np.float32);junk=np.array([[0,0,.95],[1,0,0]],np.float32)
        np.testing.assert_array_equal(binary_labels(beta,50,junk,90),[[0,1,255],[255,1,0]])
        with self.assertRaises(ValueError):binary_labels(beta,50,np.zeros((1,1)),90)
        with self.assertRaises(ValueError):binary_labels(np.array([[np.nan]]),50)
    def test_normalization_and_frozen_hashes(self):
        out,limits=normalize(np.full((16,16),10));self.assertTrue(np.isfinite(out).all());self.assertEqual(out.max(),0)
        with tempfile.TemporaryDirectory() as tmp:
            path=Path(tmp);(path/'a').mkdir();(path/'a'/'image.tif').write_bytes(b'fixture')
            m={'schema':'tem-unet-binary-v1','images':[{'id':'a','sample':'B11','split':'train','files':{'image.tif':sha(path/'a'/'image.tif')}},{'id':'b','sample':'B14','split':'test','files':{}}]}
            write(path/'manifest.json',m);load_dataset(path)
            (path/'a'/'image.tif').write_bytes(b'changed')
            with self.assertRaisesRegex(ValueError,'checksum'):load_dataset(path)
            m['images'][1]['sample']='B11';write(path/'manifest.json',m)
            with self.assertRaisesRegex(ValueError,'split'):load_dataset(path)
    @unittest.skipUnless(importlib.util.find_spec('torch'),'Optional standalone PyTorch environment')
    def test_fit_predict_native_dimensions_and_ignore(self):
        from experiments.unet.run import train,predict,positions,metrics
        self.assertEqual(positions(67,32,16),[0,16,32,35])
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);dataset=root/'data';dataset.mkdir();rows=[]
            for id,sample,split in [('a','B11','train'),('b','B14','test')]:
                folder=dataset/id;folder.mkdir();raw=np.tile(np.arange(40,dtype=np.uint8),(35,1))*6;labels=(raw>120).astype(np.uint8);labels[0,:]=255
                Image.fromarray(raw).save(folder/'image.tif');Image.fromarray(labels).save(folder/'labels.png')
                rows.append(dict(id=id,name=id,sample=sample,split=split,calibration={'unit':'pixel','pixel_width':1,'pixel_height':1},teacher_self_applied=id=='a',counts={'non_beta':int((labels==0).sum()),'beta':int((labels==1).sum())},files={name:sha(folder/name) for name in ['image.tif','labels.png']}))
            write(dataset/'manifest.json',{'schema':'tem-unet-binary-v1','images':rows})
            args=SimpleNamespace(dataset=str(dataset),output=str(root/'run'),epochs=1,steps=2,batch=1,threads=1,tile=32,base=4,seed=1,device='cpu')
            train(args);predict(SimpleNamespace(dataset=str(dataset),checkpoint=str(root/'run/model.pt'),output=str(root/'predictions'),device='cpu',threads=1))
            with Image.open(root/'predictions/b/labels.png') as im:
                result=np.array(im);self.assertEqual(result.shape,(35,40));self.assertTrue((result[0,:]==255).all())
            report=json.loads((root/'predictions/report.json').read_text());self.assertEqual(report['results'][1]['valid_pixels'],34*40)
            self.assertIsNone(metrics(np.zeros((2,2)),np.full((2,2),255))['beta_dice'])
