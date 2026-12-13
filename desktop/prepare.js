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
// The laptop app is the hospital / pharmacy staff app (Dawai Dost Care).
fs.writeFileSync(path.join(app, 'www', 'js', 'build-config.js'),
  "/* Written by desktop/prepare.js: Dawai Dost Care (staff) Windows app. */\nwindow.DD_BUILD = {mode: 'staff', tryable: false};\n");
// Version shown to the update check: the Windows app's own version (set from the release tag in CI).
const version = require('./package.json').version;
fs.writeFileSync(path.join(app, 'www', 'js', 'version.js'), "/* Written by desktop/prepare.js */\nwindow.DD_VERSION = '" + version + "';\n");
console.log('Copied www/ and server/ into desktop/app (staff mode, version ' + version + ')');
