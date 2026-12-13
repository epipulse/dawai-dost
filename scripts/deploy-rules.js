/* Deploys build/firestore.rules (made by scripts/build-rules.js) with the Firebase Rules REST API.
   Used by .github/workflows/firebase-rules.yml instead of the Firebase CLI: the CLI first asks the
   Service Usage API whether Firestore is enabled, and the Firebase Admin SDK service account is not
   allowed to ask that (HTTP 403 "Permission denied to get service [firestore.googleapis.com]").
   The Rules API only needs Firebase Rules permissions, which that service account has.

   env: FIREBASE_SERVICE_ACCOUNT  the service account JSON (or GOOGLE_APPLICATION_CREDENTIALS = path to it)
        FIREBASE_PROJECT_ID       the real project ID from Project settings (e.g. dawai-dost-3db0b)
   No npm packages needed. */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

async function main() {
  const project = process.env.FIREBASE_PROJECT_ID;
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT || (process.env.GOOGLE_APPLICATION_CREDENTIALS && fs.readFileSync(process.env.GOOGLE_APPLICATION_CREDENTIALS, 'utf8'));
  if (!project || !raw) throw new Error('Set FIREBASE_PROJECT_ID and FIREBASE_SERVICE_ACCOUNT.');
  const sa = JSON.parse(raw);
  const rules = fs.readFileSync(path.join(__dirname, '..', 'build', 'firestore.rules'), 'utf8');
  if (rules.includes('__ADMIN_EMAILS__')) throw new Error('Run scripts/build-rules.js first (admin email not filled in).');

  // 1. Access token from the service account (OAuth 2.0 JWT bearer grant).
  const b64 = (o) => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const unsigned = b64({alg: 'RS256', typ: 'JWT'}) + '.' + b64({iss: sa.client_email, scope: 'https://www.googleapis.com/auth/firebase https://www.googleapis.com/auth/cloud-platform', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600});
  const jwt = unsigned + '.' + crypto.sign('RSA-SHA256', Buffer.from(unsigned), sa.private_key).toString('base64url');
  const tok = await call('POST', 'https://oauth2.googleapis.com/token', null, new URLSearchParams({grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: jwt}));
  const token = tok.access_token;

  // 2. Upload the rules as a new ruleset (the API checks them and reports errors with line numbers).
  const base = 'https://firebaserules.googleapis.com/v1/projects/' + encodeURIComponent(project);
  const ruleset = await call('POST', base + '/rulesets', token, {source: {files: [{name: 'firestore.rules', content: rules}]}});
  console.log('Created ruleset ' + ruleset.name);

  // 3. Point Firestore at it (update the release, or create it the first time).
  const releaseName = 'projects/' + project + '/releases/cloud.firestore';
  try {
    await call('PATCH', base + '/releases/cloud.firestore', token, {release: {name: releaseName, rulesetName: ruleset.name}});
  } catch (e) {
    if (e.status !== 404) throw e;
    await call('POST', base + '/releases', token, {name: releaseName, rulesetName: ruleset.name});
  }
  console.log('Firestore rules deployed to ' + project + '.');
}

async function call(method, url, token, body) {
  const headers = {};
  if (token) headers.Authorization = 'Bearer ' + token;
  let payload;
  if (body instanceof URLSearchParams) { payload = body.toString(); headers['Content-Type'] = 'application/x-www-form-urlencoded'; }
  else if (body) { payload = JSON.stringify(body); headers['Content-Type'] = 'application/json'; }
  const res = await fetch(url, {method, headers, body: payload});
  const text = await res.text();
  let json = {}; try { json = JSON.parse(text); } catch (e) { /* not JSON */ }
  if (!res.ok) {
    const msg = (json.error && (json.error.message || json.error_description || json.error)) || json.error_description || text.slice(0, 300);
    throw Object.assign(new Error(method + ' ' + url.replace(/\?.*$/, '') + ' -> HTTP ' + res.status + ': ' + (typeof msg === 'string' ? msg : JSON.stringify(msg))), {status: res.status});
  }
  return json;
}

main().catch((e) => { console.error(e.message); process.exit(1); });
