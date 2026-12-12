const assert = require('node:assert/strict');

global.window = {};
require('../web/image-metadata.js');
const {ocrNotice} = window.WorkbenchImageMetadata;

assert.match(ocrNotice({ocr_status:'missing', ocr_error:'Install Tesseract.'}), /unavailable.*Install Tesseract/);
assert.match(ocrNotice({ocr_status:'failed', ocr_error:'Could not load eng.traineddata.', footer_ocr_text:'x2,500'}),
             /failed.*eng\.traineddata/);
assert.equal(ocrNotice({ocr_status:'no_text'}), 'No footer text extracted.');
assert.equal(ocrNotice({ocr_status:'not_applicable'}), 'No footer detected for OCR.');
assert.equal(ocrNotice({ocr_status:'read', footer_ocr_text:'x2,500'}), '');
assert.match(ocrNotice({ocr_available:false, footer_detected:true}), /unavailable.*reread/);
assert.match(ocrNotice({}), /No saved footer text/);
console.log('Footer OCR notices distinguish missing, failed, empty and legacy inspections.');
