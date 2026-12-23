// Inlines engine.js into template.html and writes index.html (a single self-contained file).
const fs = require('fs');
const path = require('path');
const dir = __dirname;
const engine = fs.readFileSync(path.join(dir, 'engine.js'), 'utf8').replace(/<\/script/gi, '<\\/script');
const tpl = fs.readFileSync(path.join(dir, 'template.html'), 'utf8');
if (!tpl.includes('/*ENGINE*/')) throw new Error('placeholder missing');
fs.writeFileSync(path.join(dir, 'index.html'), tpl.replace('/*ENGINE*/', () => engine));
console.log('built index.html', fs.statSync(path.join(dir, 'index.html')).size, 'bytes');
