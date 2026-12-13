/* Dawai Dost backups locked with the user's recovery code.
   - Recovery code: 16 letters/digits (about 80 bits), shown as XXXX-XXXX-XXXX-XXXX. Easy to read aloud:
     no I, L, O or U (Crockford base32), and typing O/I/L is forgiven.
   - Lock: PBKDF2-SHA256 (200,000 rounds) turns the code into an AES-256-GCM key. Without the code the backup
     cannot be opened, not by the hospital that stores it and not by us.
   - Text form: "DDB1." + base64url(JSON {s: salt, i: rounds, n: iv, c: ciphertext}).
   Works in browsers, Android WebView, Electron and Node 20+ (for tests). */
(function (root, factory) {
  const api = factory(root);
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.DDBackup = api;
})(typeof window !== 'undefined' ? window : globalThis, function (root) {
  'use strict';
  const PREFIX = 'DDB1.';
  const ROUNDS = 200000;
  const ALPHA = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // Crockford base32
  const subtle = () => {
    const c = root.crypto || (typeof globalThis !== 'undefined' && globalThis.crypto);
    if (!c || !c.subtle) throw Object.assign(new Error('This device cannot lock backups (no Web Crypto).'), {code: 'no_crypto'});
    return c.subtle;
  };
  const rand = (n) => (root.crypto || globalThis.crypto).getRandomValues(new Uint8Array(n));
  const b64 = (u8) => { let s = ''; for (const b of u8) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
  const unb64 = (s) => { const t = atob(String(s).replace(/-/g, '+').replace(/_/g, '/')); const u = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) u[i] = t.charCodeAt(i); return u; };

  function makeCode() {
    const r = rand(16);
    let s = '';
    for (let i = 0; i < 16; i++) s += ALPHA[r[i] & 31];
    return s.match(/.{4}/g).join('-');
  }
  /** Tidy what the user typed: spaces, dashes and case don't matter; O→0, I/L→1. */
  function normCode(s) {
    return String(s || '').toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  }
  const validCode = (s) => { const n = normCode(s); return n.length === 16 && [...n].every((ch) => ALPHA.includes(ch)); };
  const showCode = (s) => (normCode(s).match(/.{1,4}/g) || []).join('-');

  async function keyFrom(code, salt, rounds, usage) {
    const base = await subtle().importKey('raw', new TextEncoder().encode(normCode(code)), 'PBKDF2', false, ['deriveKey']);
    return subtle().deriveKey({name: 'PBKDF2', salt, iterations: rounds, hash: 'SHA-256'}, base, {name: 'AES-GCM', length: 256}, false, [usage]);
  }
  /** Lock any JSON-able value with the recovery code. Returns text. */
  async function lock(value, code) {
    if (!validCode(code)) throw Object.assign(new Error('Invalid recovery code.'), {code: 'bad_code'});
    const salt = rand(16), iv = rand(12);
    const key = await keyFrom(code, salt, ROUNDS, 'encrypt');
    const ct = new Uint8Array(await subtle().encrypt({name: 'AES-GCM', iv}, key, new TextEncoder().encode(JSON.stringify(value))));
    return PREFIX + b64(new TextEncoder().encode(JSON.stringify({s: b64(salt), i: ROUNDS, n: b64(iv), c: b64(ct)})));
  }
  const isLocked = (text) => typeof text === 'string' && text.trim().startsWith(PREFIX);
  /** Open a locked backup. Throws {code: 'wrong_code'} if the code does not fit, {code: 'bad_backup'} if damaged. */
  async function unlock(text, code) {
    let o;
    try { o = JSON.parse(new TextDecoder().decode(unb64(String(text).trim().slice(PREFIX.length)))); } catch (e) { throw Object.assign(new Error('This backup is damaged.'), {code: 'bad_backup'}); }
    if (!o || !o.s || !o.n || !o.c || !(o.i >= 10000 && o.i <= 5000000)) throw Object.assign(new Error('This backup is damaged.'), {code: 'bad_backup'});
    const key = await keyFrom(code, unb64(o.s), o.i, 'decrypt');
    let pt;
    try { pt = await subtle().decrypt({name: 'AES-GCM', iv: unb64(o.n)}, key, unb64(o.c)); } catch (e) { throw Object.assign(new Error('The recovery code does not match this backup.'), {code: 'wrong_code'}); }
    return JSON.parse(new TextDecoder().decode(pt));
  }
  /** Short fingerprint of a value, to notice changes without sending the same backup twice. */
  function hash(str) {
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return (h >>> 0).toString(36) + ':' + str.length;
  }
  return {makeCode, normCode, validCode, showCode, lock, unlock, isLocked, hash, PREFIX};
});
