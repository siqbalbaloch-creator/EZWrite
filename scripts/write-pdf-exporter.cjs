const fs = require('fs');
const path = require('path');
const source = path.join(__dirname, 'presentationPdfExporter.ts.txt');
const target = path.join(__dirname, '..', 'src', 'Services', 'presentationPdfExporter.ts');
fs.writeFileSync(target, fs.readFileSync(source, 'utf8'), 'utf8');
