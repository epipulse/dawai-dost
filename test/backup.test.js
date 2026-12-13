// Backups locked with the recovery code.
const test = require('node:test');
const assert = require('node:assert');
const B = require('../www/js/backup.js');

test('recovery codes: 16 characters, readable, forgiving input', () => {
  const c = B.makeCode();
  assert.match(c, /^[0-9A-HJKMNP-TV-Z]{4}(-[0-9A-HJKMNP-TV-Z]{4}){3}$/);
  assert.ok(B.validCode(c.toLowerCase().replace(/-/g, ' ')));
  assert.strictEqual(B.normCode('abcd-0oil-1234-5678'), 'ABCD0011' + '12345678');
  assert.ok(!B.validCode('ABCD-1234'));
  assert.ok(!B.validCode('UUUU-UUUU-UUUU-UUUU')); // U is not used
});

test('lock and unlock round trip; wrong code and damage are refused', async () => {
  const code = B.makeCode();
  const data = {app: 'dawai-dost', people: [{id: 'p1', name: 'कमला जी', meds: [{name: 'Amlodipine 5 mg'}]}]};
  const text = await B.lock(data, code);
  assert.ok(B.isLocked(text));
  assert.ok(!text.includes('Amlodipine'), 'no plain text inside');
  assert.deepStrictEqual(await B.unlock(text, code.toLowerCase()), data);
  await assert.rejects(B.unlock(text, B.makeCode()), (e) => e.code === 'wrong_code');
  await assert.rejects(B.unlock(B.PREFIX + 'xx', code), (e) => e.code === 'bad_backup');
  await assert.rejects(B.lock(data, 'short'), (e) => e.code === 'bad_code');
});

test('same data locks differently each time (fresh salt and IV)', async () => {
  const code = B.makeCode();
  assert.notStrictEqual(await B.lock({a: 1}, code), await B.lock({a: 1}, code));
});
