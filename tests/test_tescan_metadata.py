import struct
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import numpy as np
from PIL import Image, TiffImagePlugin
from tem_workbench.figures import creator, instrument_metadata


def block(kind, text):
    payload = text.encode() + b'\0'
    return struct.pack('<IH', len(payload)+2, kind) + payload


class TescanTests(unittest.TestCase):
    def tags(self, **replacements):
        fields = dict(ImageStripSize='40', PixelSizeX='7.8125e-9', PixelSizeY='7.8125e-9',
                      Magnification='34900', Date='2025-11-19')
        fields.update(replacements)
        return {271:'TESCAN - http://www.tescan.com/', 50431:
                block(1, 'binary thumbnail ignored') +
                block(2, '\n'.join(k+'='+v for k,v in fields.items())) +
                block(3, 'AcceleratorVoltage=5000\nWD=0.007270843\nPredictedBeamCurrent=3e-10\n') +
                struct.pack('<IH',2,0)}

    def test_embedded_geometry_and_acquisition_units(self):
        data=instrument_metadata.read_tescan(self.tags(),400,300)
        self.assertEqual(data['content_height'],260)
        self.assertEqual(data['pixel_size_nm'],7.8125)
        self.assertEqual(data['metadata']['voltage_kv']['value'],5)
        self.assertAlmostEqual(data['metadata']['working_distance']['value'],7.270843)
        self.assertEqual(data['metadata']['probe']['value'],300)
        self.assertEqual(data['metadata']['magnification']['value'],34900)

    def test_invalid_or_incomplete_records_do_not_supply_calibration(self):
        tags=self.tags()
        for blob in [tags[50431][:-1],tags[50431][:-6],b'PixelSizeX=1e-9',struct.pack('<IH',99999,2),struct.pack('<IH',0,2)]:
            self.assertEqual(instrument_metadata.read_tescan({**tags,50431:blob},400,300),{'metadata':{}})
        self.assertEqual(instrument_metadata.read_tescan({**tags,271:'Other SEM'},400,300),{'metadata':{}})
        data=instrument_metadata.read_tescan(self.tags(PixelSizeY='1e-8',ImageStripSize='301'),400,300)
        self.assertNotIn('pixel_size_nm',data)
        self.assertNotIn('content_height',data)

    def test_tiff_inspection_prefers_native_geometry_over_ocr(self):
        with tempfile.TemporaryDirectory() as temporary:
            path=Path(temporary)/'tescan.tif'
            tags=TiffImagePlugin.ImageFileDirectory_v2()
            for key,value in self.tags().items():tags[key]=value
            pixels=np.tile(np.arange(400,dtype=np.uint16)+12000,(300,1))
            Image.fromarray(pixels).save(path,tiffinfo=tags)
            with patch.object(creator,'_footer_ocr',return_value=('x100 20 kV',None,'')):
                result=creator.inspect_image(path)
            self.assertEqual(result['content_height'],260)
            self.assertEqual(result['pixel_size_nm'],7.8125)
            self.assertEqual(result['metadata']['voltage_kv']['value'],5)
            self.assertEqual(result['metadata']['magnification']['value'],34900)
            self.assertEqual(result['scale_mode'],'metadata')


if __name__=='__main__':unittest.main()
