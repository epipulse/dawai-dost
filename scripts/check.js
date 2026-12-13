/* Syntax check for every JS file we write (not vendor files). Run: npm run check */
'use strict';
const {execFileSync} = require('child_process');
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const files = ['server/server.js', 'desktop/main.js', 'desktop/prepare.js', 'desktop/preload.js',
  ...fs.readdirSync(path.join(root, 'www/js')).filter((f) => f.endsWith('.js')).map((f) => 'www/js/' + f),
  ...fs.readdirSync(path.join(root, 'scripts')).filter((f) => f.endsWith('.js')).map((f) => 'scripts/' + f)];
for (const f of files) execFileSync(process.execPath, ['--check', path.join(root, f)], {stdio: 'inherit'});
console.log('Syntax OK: ' + files.length + ' files');
