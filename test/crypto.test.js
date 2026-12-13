/* Tests for the Care Link message envelopes (www/js/crypto.js). Run: npm test */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../www/js/crypto.js');

const patient = C.newKeyPair();
const clinic = C.newKeyPair();
const stranger = C.newKeyPair();
const size = (p) => Buffer.byteLength(JSON.stringify(p));

test('round trip: clinic -> patient', () => {
  const env = C.makeEnvelope('reminder', {kind: 'injection', medicine: 'Inj. B12', due: '2026-12-20T09:00'});
  const packet = C.seal(env, patient.publicKey, clinic);
  const got = C.open(packet, patient);
  assert.equal(got.type, 'reminder');
  assert.deepEqual(got.body, env.body);
  assert.equal(got.fromKey, clinic.publicKey, 'recipient learns who sent it');
});

test('packet holds no plain text', () => {
  const packet = C.seal(C.makeEnvelope('reminder', {medicine: 'Metformin 500'}), patient.publicKey, clinic);
  const raw = JSON.stringify(packet);
  assert.ok(!raw.includes('Metformin'));
  assert.deepEqual(Object.keys(packet).sort(), ['c', 'from', 'n', 'v']);
});

test('tampered packet is rejected', () => {
  const packet = C.seal(C.makeEnvelope('ack', {id: 'x'}), patient.publicKey, clinic);
  const bytes = C.fromB64(packet.c); bytes[5] ^= 1;
  assert.throws(() => C.open(Object.assign({}, packet, {c: C.toB64(bytes)}), patient), {code: 'not_for_me'});
});

test('forged sender is rejected (stranger claims to be the clinic)', () => {
  const packet = C.seal(C.makeEnvelope('reminder', {}), patient.publicKey, stranger);
  assert.throws(() => C.open(Object.assign({}, packet, {from: clinic.publicKey}), patient), {code: 'not_for_me'});
});

test('another device cannot open it', () => {
  const packet = C.seal(C.makeEnvelope('reading', {bp: [130, 84]}), patient.publicKey, clinic);
  assert.throws(() => C.open(packet, stranger), {code: 'not_for_me'});
});

test('junk input fails cleanly', () => {
  assert.throws(() => C.open({v: 1, from: 'x', n: 'y', c: 'z'}, patient));
  assert.throws(() => C.open(null, patient), {code: 'bad_packet'});
  assert.throws(() => C.makeEnvelope('hack', {}), {code: 'bad_type'});
});

test('fingerprint is stable and short', () => {
  assert.match(C.fingerprint(patient.publicKey), /^[0-9A-F]{4}-[0-9A-F]{4}$/);
  assert.equal(C.fingerprint(patient.publicKey), C.fingerprint(patient.publicKey));
  assert.notEqual(C.fingerprint(patient.publicKey), C.fingerprint(clinic.publicKey));
});

test('a long prescription fits or splits under the size limit and rejoins', () => {
  const meds = Array.from({length: 40}, (_, i) => ({name: 'Medicine number ' + i + ' 500 mg', dose: '1 tab', slots: ['morning', 'night'],
    food: 'after', days: 30, note: 'Take with water. ' + 'x'.repeat(60)}));
  const env = C.makeEnvelope('prescription', {rxId: 'rx1', doctor: 'Dr Test', facility: 'Test Clinic', meds, advice: 'Low salt. '.repeat(50)});
  const packets = C.sealParts(env, patient.publicKey, clinic);
  assert.ok(packets.length > 1, 'should need several parts');
  for (const p of packets) assert.ok(size(p) <= C.MAX_PACKET_BYTES, 'packet ' + size(p) + ' bytes is over the limit');
  const col = C.partCollector();
  let full = null;
  for (const p of packets.slice().reverse()) full = col.add(C.open(p, patient)) || full; // order must not matter
  assert.ok(full);
  assert.equal(full.id, env.id);
  assert.deepEqual(full.body, env.body);
  assert.equal(col.pending(), 0);
});

test('a 7-day adherence batch fits in one packet', () => {
  const days = Array.from({length: 7}, (_, d) => ({date: '2026-12-0' + (d + 1),
    doses: Array.from({length: 6}, (_, m) => ({med: 'm' + m, slot: ['morning', 'afternoon', 'night'][m % 3], taken: m % 4 !== 0, at: '08:1' + m}))}));
  const packets = C.sealParts(C.makeEnvelope('adherence', {days}), clinic.publicKey, patient);
  assert.equal(packets.length, 1);
  assert.ok(size(packets[0]) <= C.MAX_PACKET_BYTES);
});

test('parts from a different sender are not mixed in', () => {
  const env = C.makeEnvelope('prescription', {advice: 'y'.repeat(20000)});
  const fromClinic = C.sealParts(env, patient.publicKey, clinic);
  const fake = C.sealParts(Object.assign({}, env), patient.publicKey, stranger); // same message id, other sender
  const col = C.partCollector();
  col.add(C.open(fromClinic[0], patient));
  assert.throws(() => col.add(C.open(fake[1], patient)), {code: 'bad_packet'});
});
