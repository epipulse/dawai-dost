/* Copies offline copies of PDF.js and the Mukta font into www/vendor, so the app works without internet. */
'use strict';
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const nm = (p) => path.join(root, 'node_modules', p);
const out = (p) => path.join(root, 'www', 'vendor', p);
fs.mkdirSync(out('pdfjs'), {recursive: true});
fs.mkdirSync(out('mukta'), {recursive: true});
for (const f of ['pdf.min.js', 'pdf.worker.min.js']) fs.copyFileSync(nm('pdfjs-dist/build/' + f), out('pdfjs/' + f));
let css = '';
for (const w of [400, 500, 600, 700]) for (const sub of ['devanagari', 'latin']) {
  const f = 'mukta-' + sub + '-' + w + '-normal.woff2';
  fs.copyFileSync(nm('@fontsource/mukta/files/' + f), out('mukta/' + f));
  css += "@font-face{font-family:'Mukta';font-style:normal;font-display:swap;font-weight:" + w + ";src:url(" + f + ") format('woff2')" +
    (sub === 'devanagari' ? ';unicode-range:U+0900-097F,U+1CD0-1CF9,U+200C-200D,U+20A8,U+20B9,U+25CC,U+A830-A839,U+A8E0-A8FF}' : ';unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+2074,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD}') + '\n';
}
fs.writeFileSync(out('mukta/mukta.css'), css);
fs.mkdirSync(out('tweetnacl'), {recursive: true});
fs.copyFileSync(nm('tweetnacl/nacl-fast.min.js'), out('tweetnacl/nacl-fast.min.js'));
// Care Link: Firebase (sign-in + relay), QR code maker and QR scanner
fs.mkdirSync(out('firebase'), {recursive: true});
for (const f of ['firebase-app-compat.js', 'firebase-auth-compat.js', 'firebase-firestore-compat.js']) fs.copyFileSync(nm('firebase/' + f), out('firebase/' + f));
fs.mkdirSync(out('qr'), {recursive: true});
fs.copyFileSync(nm('qrcode-generator/dist/qrcode.js'), out('qr/qrcode.js'));
fs.copyFileSync(nm('jsqr/dist/jsQR.js'), out('qr/jsQR.js'));
console.log('Vendor files copied to www/vendor');
