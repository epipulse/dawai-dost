// Languages: every dictionary must keep {placeholders} and <0>markers</0>, and the English list must be current.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const I18N = require('../www/js/i18n.js');
const {extract, parse, checkDict, loadDict} = require('../scripts/i18n-extract.js');

const keys = extract().map((x) => x.key);

test('17 languages: English, Hindi and the 15 on the rupee note', () => {
  assert.deepStrictEqual(I18N.LANGS.map((l) => l.code).sort(),
    ['as', 'bn', 'en', 'gu', 'hi', 'kn', 'kok', 'ks', 'ml', 'mr', 'ne', 'or', 'pa', 'sa', 'ta', 'te', 'ur']);
  assert.deepStrictEqual(I18N.LANGS.filter((l) => l.rtl).map((l) => l.code).sort(), ['ks', 'ur']);
});

test('www/i18n/source.json matches the app (run "npm run i18n" after changing text)', () => {
  const src = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'www', 'i18n', 'source.json'), 'utf8'));
  assert.deepStrictEqual(src.strings.map((x) => x.key), keys);
});

test('page units keep inline elements as numbered markers', () => {
  const body = parse('<body><p>Tap <b>Create API key</b>, then <b>Copy</b>.</p><p>A<br>B</p><select><option>Staff</option></select><input placeholder="Your name"><svg><text>no</text></svg></body>');
  const found = [];
  I18N.rules.collect(body, (kind, node, key) => found.push(kind + ':' + key));
  assert.deepStrictEqual(found, ['unit:Tap <0>Create API key</0>, then <1>Copy</1>.', 'unit:A<0/>B', 'unit:Staff', 'attr:placeholder:Your name']);
});

test('T fills placeholders', () => {
  assert.strictEqual(I18N.T('{done} of {total} today', {done: 1, total: 3}), '1 of 3 today');
});

for (const L of I18N.LANGS.filter((l) => l.code !== 'en')) {
  const d = loadDict(L.code);
  test(L.en + ' (' + L.code + ') dictionary', {skip: !d && 'not translated yet'}, () => {
    const r = checkDict(L.code, d, keys);
    assert.deepStrictEqual(r.problems, [], 'placeholders/markers must match English');
    // Up to 15% may still be English while a version is being built; translate the rest before release work is finished.
    assert.ok(r.missing.length <= keys.length * 0.15, r.missing.length + ' strings missing, e.g. ' + JSON.stringify(r.missing.slice(0, 3)));
  });
}
