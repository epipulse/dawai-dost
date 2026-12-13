/* Dawai Dost Care Link: end-to-end encrypted message envelopes.
   Shared by the apps (browser / Android / Windows) and the Node tests.

   - Every device makes one X25519 keypair (nacl.box) and keeps the secret key on the device.
   - A message is a JSON envelope {v:1, type, id, sentAt, body}, sealed with nacl.box
     (authenticated: only the paired recipient can open it, and it proves which paired sender wrote it).
   - Packets are what travels (QR, shared file, or the relay). They hold only ciphertext,
     the nonce and the sender's public key: no names, medicines or dates in plain text.
   - Big messages are split into parts that each stay under MAX_PACKET_BYTES.

   Needs tweetnacl: window.nacl in the app (vendor/tweetnacl/nacl-fast.min.js), require('tweetnacl') in Node. */
(function (root) {
  'use strict';
  const nacl = (typeof module !== 'undefined' && module.exports) ? require('tweetnacl') : root.nacl;

  const VERSION = 1;
  /** Largest packet (JSON text) we send in one piece. Fits the relay limit and keeps shared files small. */
  const MAX_PACKET_BYTES = 8 * 1024;
  const TYPES = ['pair_request', 'backup', 'backup_restore', 'pair_accept', 'unpair', 'reminder', 'update', 'cancel', 'ack', 'done',
    'refill_request', 'reschedule_request', 'prescription', 'adherence', 'reading', 'test_result'];

  /* ---------- bytes <-> text ---------- */
  const enc = new TextEncoder(), dec = new TextDecoder();
  function toB64(u8) {
    if (typeof Buffer !== 'undefined') return Buffer.from(u8).toString('base64');
    let s = ''; for (let i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]);
    return btoa(s);
  }
  function fromB64(b64) {
    if (typeof b64 !== 'string' || !/^[A-Za-z0-9+/]*={0,2}$/.test(b64)) throw cryptoError('Not base64', 'bad_packet');
    if (typeof Buffer !== 'undefined') return new Uint8Array(Buffer.from(b64, 'base64'));
    const s = atob(b64), u8 = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) u8[i] = s.charCodeAt(i);
    return u8;
  }
  const byteLen = (str) => enc.encode(str).length;
  function cryptoError(msg, code) { const e = new Error(msg); e.code = code; return e; }

  function randomId() {
    const b = nacl.randomBytes(12);
    return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  }

  /* ---------- keys ---------- */
  /** New device identity. Store both; share only publicKey. */
  function newKeyPair() {
    const kp = nacl.box.keyPair();
    return {publicKey: toB64(kp.publicKey), secretKey: toB64(kp.secretKey)};
  }
  /** Short code people can compare by eye ("Is the code on both screens 4F2A-91C0?"). */
  function fingerprint(publicKeyB64) {
    const h = nacl.hash(fromB64(publicKeyB64));
    const hex = Array.from(h.slice(0, 4), (x) => x.toString(16).padStart(2, '0')).join('').toUpperCase();
    return hex.slice(0, 4) + '-' + hex.slice(4, 8);
  }
  function checkKey(b64, len, what) {
    const k = fromB64(b64);
    if (k.length !== len) throw cryptoError('Bad ' + what, 'bad_key');
    return k;
  }

  /* ---------- envelopes ---------- */
  function makeEnvelope(type, body, extra) {
    if (TYPES.indexOf(type) < 0) throw cryptoError('Unknown message type: ' + type, 'bad_type');
    return Object.assign({v: VERSION, type, id: randomId(), sentAt: new Date().toISOString(), body: body === undefined ? null : body}, extra || {});
  }

  /** Encrypt an envelope for one recipient. Returns a packet: {v, from, n, c}. */
  function seal(envelope, recipientPublicKey, senderKeys) {
    const nonce = nacl.randomBytes(nacl.box.nonceLength);
    const msg = enc.encode(JSON.stringify(envelope));
    const box = nacl.box(msg, nonce, checkKey(recipientPublicKey, 32, 'recipient key'), checkKey(senderKeys.secretKey, 32, 'secret key'));
    return {v: VERSION, from: senderKeys.publicKey, n: toB64(nonce), c: toB64(box)};
  }

  /** Decrypt a packet. Throws code 'not_for_me' if it is not addressed to us or was changed on the way. */
  function open(packet, myKeys) {
    if (!packet || packet.v !== VERSION || !packet.from || !packet.n || !packet.c) throw cryptoError('Not a Dawai Dost packet', 'bad_packet');
    const nonce = fromB64(packet.n);
    if (nonce.length !== nacl.box.nonceLength) throw cryptoError('Bad nonce', 'bad_packet');
    const plain = nacl.box.open(fromB64(packet.c), nonce, checkKey(packet.from, 32, 'sender key'), checkKey(myKeys.secretKey, 32, 'secret key'));
    if (!plain) throw cryptoError('This message is not for this device, or it was changed on the way.', 'not_for_me');
    let env;
    try { env = JSON.parse(dec.decode(plain)); } catch (e) { throw cryptoError('Unreadable message', 'bad_packet'); }
    if (!env || env.v !== VERSION || TYPES.indexOf(env.type) < 0 || !env.id) throw cryptoError('Unknown message', 'bad_packet');
    env.fromKey = packet.from; // who sent it (proved by the box)
    return env;
  }

  /* ---------- size limit: split big messages into parts ---------- */
  /** Seal an envelope, splitting its body into parts when the packet would be over maxBytes.
      Returns an array of packets (usually one). */
  function sealParts(envelope, recipientPublicKey, senderKeys, maxBytes) {
    const limit = maxBytes || MAX_PACKET_BYTES;
    const whole = seal(envelope, recipientPublicKey, senderKeys);
    if (byteLen(JSON.stringify(whole)) <= limit) return [whole];
    const text = JSON.stringify(envelope.body);
    // Encryption and base64 grow the text by about 4/3, plus fixed overhead. Start there, shrink if needed.
    let chunk = Math.max(256, Math.floor((limit - 400) * 0.7));
    for (;;) {
      const pieces = [];
      for (let i = 0; i < text.length; i += chunk) pieces.push(text.slice(i, i + chunk));
      const packets = pieces.map((p, idx) => seal(Object.assign({}, envelope, {body: null, part: {of: envelope.id, idx, total: pieces.length, data: p}}),
        recipientPublicKey, senderKeys));
      if (packets.every((pk) => byteLen(JSON.stringify(pk)) <= limit)) return packets;
      chunk = Math.floor(chunk * 0.8);
      if (chunk < 64) throw cryptoError('Message cannot be split small enough', 'too_large');
    }
  }

  /** Collects opened parts. add(env) returns the full envelope once every part has arrived, else null.
      Envelopes without parts come straight back. */
  function partCollector() {
    const groups = new Map();
    return {
      add(env) {
        if (!env.part) return env;
        const {of, idx, total, data} = env.part;
        if (!groups.has(of)) groups.set(of, {total, got: new Map(), fromKey: env.fromKey});
        const g = groups.get(of);
        if (g.fromKey !== env.fromKey || g.total !== total) throw cryptoError('Mixed-up message parts', 'bad_packet');
        g.got.set(idx, data);
        if (g.got.size < total) return null;
        let text = '';
        for (let i = 0; i < total; i++) { if (!g.got.has(i)) return null; text += g.got.get(i); }
        groups.delete(of);
        const full = Object.assign({}, env, {id: of, body: JSON.parse(text)});
        delete full.part;
        return full;
      },
      pending() { return groups.size; }
    };
  }

  const api = {VERSION, MAX_PACKET_BYTES, TYPES, newKeyPair, fingerprint, makeEnvelope, seal, open, sealParts, partCollector, toB64, fromB64, randomId};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.DawaiCrypto = api;
})(typeof window !== 'undefined' ? window : globalThis);
