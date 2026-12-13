/* Writes build/firestore.rules from firestore.rules, putting in the admin email(s).
   Usage: ADMIN_EMAIL="you@gmail.com[,other@gmail.com]" node scripts/build-rules.js
   Used by .github/workflows/firebase-rules.yml. */
'use strict';
const fs = require('fs');
const path = require('path');
const emails = String(process.env.ADMIN_EMAIL || '').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean);
if (!emails.length || emails.some((e) => !/^[^@\s'"\\]+@[^@\s'"\\]+\.[^@\s'"\\]+$/.test(e))) {
  console.error('Set ADMIN_EMAIL to one or more email addresses, separated by commas.');
  process.exit(1);
}
const root = path.join(__dirname, '..');
const src = fs.readFileSync(path.join(root, 'firestore.rules'), 'utf8');
if (!src.includes('__ADMIN_EMAILS__')) { console.error('firestore.rules has no __ADMIN_EMAILS__ placeholder.'); process.exit(1); }
const list = '[' + emails.map((e) => "'" + e + "'").join(', ') + ']';
fs.mkdirSync(path.join(root, 'build'), {recursive: true});
fs.writeFileSync(path.join(root, 'build', 'firestore.rules'), src.split('__ADMIN_EMAILS__').join(list));
fs.writeFileSync(path.join(root, 'build', 'firebase.json'), JSON.stringify({firestore: {rules: 'firestore.rules'}}, null, 2));
console.log('Wrote build/firestore.rules for ' + emails.length + ' admin email(s).');
