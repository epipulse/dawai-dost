/* Copies the shared web app and server into desktop/app so electron-builder can package them. */
'use strict';
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const app = path.join(__dirname, 'app');
fs.rmSync(app, {recursive: true, force: true});
if (!fs.existsSync(path.join(root, 'www', 'vendor', 'pdfjs'))) {
  console.error('Run "npm install" and "npm run vendor" in the project folder first.');
  process.exit(1);
}
fs.cpSync(path.join(root, 'www'), path.join(app, 'www'), {recursive: true});
fs.cpSync(path.join(root, 'server'), path.join(app, 'server'), {recursive: true});
console.log('Copied www/ and server/ into desktop/app');
