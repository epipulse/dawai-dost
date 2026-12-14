/* Dawai Dost Care Link: linking a patient's phone with a hospital / pharmacy, and the encrypted inbox.

   Trust comes from meeting in person: the patient shows a QR code, the clinic scans it, the patient agrees.
   After that, every message is end-to-end encrypted (js/crypto.js). The relay (Firebase) only holds
   ciphertext, and each message is deleted as soon as the receiving device has saved it.

   An organisation can have several managers and staff, each on their own device. Messages from a patient go
   to EVERY active device of the linked organisation (each gets its own encrypted copy), so nothing is lost
   when the person who linked the patient is away. Removing a member removes their devices.

   Firestore layout (see firestore.rules):
     orgs/{orgId}                         {name, type, city, active}             admin only
     orgs/{orgId}/devices/{uid}           {pk, at}                               public keys of staff devices
     orgs/{orgId}/deviceOwners/{uid}      {email, name, at}                      members only
     orgs/{orgId}/patients/{patientUid}   {at}                                   created by the patient on "Allow"
     members/{email}                      {orgId, role, name, active, ...}       admin / managers
     pairCodes/{code}                     {uid, exp}                             one-time code in the patient's QR
     inbox/{uid}/msgs/{id}                {from, orgId, kind, code?, p, createdAt, expireAt}
     inbox/{uid}/allowedOrgs/{orgId}      {at}                                   organisations this phone allowed
*/
(function () {
  'use strict';
  const C = window.DawaiCrypto, Cloud = window.DDCloud, Platform = window.Platform;
  const mode = (window.DDMode && window.DDMode.mode) || 'patient';
  const K_KEYS = 'dd-carelink-keys-' + mode;
  const K_PATIENT = 'dd-carelink-patient';
  const CODE_MINUTES = 5;
  const KEEP_DAYS = 30;
  const QR_PREFIX = 'DDL1.';

  const T = window.T || ((s) => s);
  const err = (msg, code) => Object.assign(new Error(msg), {code});
  const listeners = {};
  const on = (ev, fn) => { (listeners[ev] = listeners[ev] || []).push(fn); };
  const emit = (ev, data) => (listeners[ev] || []).forEach((fn) => { try { fn(data); } catch (e) { console.error(e); } });

  let keys = null, me = null, unsubInbox = null;
  const seen = new Set();
  const collector = C.partCollector();

  async function getKeys() {
    if (keys) return keys;
    keys = await Platform.store.get(K_KEYS);
    if (!keys || !keys.publicKey || !keys.secretKey) { keys = C.newKeyPair(); await Platform.store.set(K_KEYS, keys); }
    return keys;
  }

  /* ---------- QR payload ---------- */
  const b64url = (s) => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const unb64url = (s) => decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/'))));
  function encodeQR(obj) { return QR_PREFIX + b64url(JSON.stringify(obj)); }
  function decodeQR(text) {
    const t = String(text || '').trim();
    if (!t.startsWith(QR_PREFIX)) throw err(T('This is not a Dawai Dost patient code.'), 'bad_code');
    let o;
    try { o = JSON.parse(unb64url(t.slice(QR_PREFIX.length))); } catch (e) { throw err(T('This code could not be read. Ask the patient to show it again.'), 'bad_code'); }
    if (!o || typeof o.u !== 'string' || typeof o.k !== 'string' || typeof o.c !== 'string' || typeof o.p !== 'string') throw err(T('This code is incomplete.'), 'bad_code');
    C.fromB64(o.k); // throws if the key is not base64
    return o;
  }
  const randomCode = () => C.randomId() + C.randomId().slice(0, 8);

  /* ---------- sending ---------- */
  function msgDoc(kind, orgId, packet, extra) {
    return Object.assign({from: me.uid, orgId, kind, p: packet, createdAt: Cloud.now(), expireAt: Cloud.at(Date.now() + KEEP_DAYS * 864e5)}, extra || {});
  }
  async function sendTo(uid, pk, kind, orgId, type, body, extra) {
    const packets = C.sealParts(C.makeEnvelope(type, body), pk, await getKeys());
    for (const p of packets) await Cloud.add('inbox/' + uid + '/msgs', msgDoc(kind, orgId, p, extra));
  }
  async function orgDevices(orgId) {
    return (await Cloud.list('orgs/' + orgId + '/devices')).filter((d) => d.data && d.data.pk).map((d) => ({uid: d.id, pk: d.data.pk, backup: d.data.backup !== false}));
  }

  /* ---------- receiving ---------- */
  function listenInbox(dispatch) {
    if (unsubInbox) unsubInbox();
    const col = 'inbox/' + me.uid + '/msgs';
    unsubInbox = Cloud.listen(col, (docs) => {
      for (const d of docs) {
        if (seen.has(d.id)) continue;
        seen.add(d.id);
        (async () => {
          try {
            const env = C.open(d.data.p, await getKeys());
            Object.assign(env, {fromUid: d.data.from, orgId: d.data.orgId, kind: d.data.kind, code: d.data.code});
            const full = collector.add(env);
            if (full) await dispatch(full);
          } catch (e) {
            if (e.code !== 'not_for_me' && e.code !== 'bad_packet') console.warn('[carelink]', e);
          } finally {
            Cloud.del(col + '/' + d.id).catch(() => {}); // saved locally (or unreadable): remove it from the relay
          }
        })();
      }
    }, (e) => emit('status', {bad: true, text: 'Could not check for messages: ' + e.message}));
  }

  /* ================= PATIENT ================= */
  let pstate = {links: [], pending: [], codes: {}, messages: []};
  const savePatient = () => Platform.store.set(K_PATIENT, pstate);

  async function startPatient() {
    pstate = Object.assign({links: [], pending: [], codes: {}, messages: [], sent: {}}, (await Platform.store.get(K_PATIENT)) || {});
    if (!Cloud.available) return {state: 'off'};
    await Cloud.init();
    me = Cloud.auth.user();
    if (!me) me = await Cloud.auth.anon();
    await getKeys();
    listenInbox(patientDispatch);
    return {state: 'ready'};
  }

  /** New QR text for one person on this phone. Valid for CODE_MINUTES. */
  async function newPairCode(person) {
    const code = randomCode(), exp = Date.now() + CODE_MINUTES * 60e3;
    await Cloud.set('pairCodes/' + code, {uid: me.uid, exp: Cloud.at(exp)});
    for (const [c, v] of Object.entries(pstate.codes)) if (v.exp < Date.now()) { delete pstate.codes[c]; Cloud.del('pairCodes/' + c).catch(() => {}); }
    pstate.codes[code] = {personId: person.id, exp};
    await savePatient();
    return {text: encodeQR({u: me.uid, k: (await getKeys()).publicKey, c: code, p: person.id, n: person.name}), code, exp,
      fingerprint: C.fingerprint(keys.publicKey)};
  }
  async function cancelPairCode(code) {
    if (!code) return;
    delete pstate.codes[code]; await savePatient();
    Cloud.del('pairCodes/' + code).catch(() => {});
  }

  async function patientDispatch(env) {
    if (env.type === 'pair_request') {
      const c = pstate.codes[env.code];
      if (env.kind !== 'pair' || !c || c.exp < Date.now() - 60e3) return; // not a code we showed, or too old
      const org = await Cloud.get('orgs/' + env.orgId).catch(() => null);
      if (!org || org.active === false) return;
      const body = env.body || {};
      const req = {id: env.id, orgId: env.orgId, orgName: org.name, orgType: org.type || '', orgCity: org.city || '',
        staffName: String(body.staffName || '').slice(0, 80), personId: c.personId, code: env.code, at: Date.now()};
      pstate.pending = pstate.pending.filter((p) => !(p.orgId === req.orgId && p.personId === req.personId)).concat(req);
      await savePatient();
      emit('pair_request', req);
      return;
    }
    // Everything else must come from a linked organisation, from one of its registered devices.
    if (!pstate.links.some((l) => l.orgId === env.orgId)) return;
    const devs = await orgDevices(env.orgId).catch(() => []);
    if (!devs.some((d) => d.pk === env.fromKey)) return;
    if (env.type === 'backup_restore') {
      const body = env.body || {};
      if (typeof body.blob !== 'string' || body.blob.length > 2e6) return;
      const link = pstate.links.find((l) => l.orgId === env.orgId && l.personId === body.personId) || pstate.links.find((l) => l.orgId === env.orgId);
      pstate.restores = (pstate.restores || []).filter((r) => r.id !== env.id).concat({id: env.id, orgId: env.orgId, orgName: link ? link.orgName : '',
        personId: link ? link.personId : '', name: String(body.name || '').slice(0, 80), backupAt: body.at || 0, blob: body.blob, at: Date.now()}).slice(-3);
      await savePatient();
      emit('restore_offer', env);
      return;
    }
    pstate.messages.push({id: env.id, type: env.type, orgId: env.orgId, body: env.body, sentAt: env.sentAt, at: Date.now()});
    pstate.messages = pstate.messages.slice(-500);
    await savePatient();
    emit('message', env);
  }

  /** The patient said yes. share = {log, readings, tests, lifestyle} (used by later features). */
  async function acceptPair(reqId, person, share) {
    const req = pstate.pending.find((p) => p.id === reqId);
    if (!req) throw err(T('This request is no longer waiting.'), 'gone');
    await Cloud.set('inbox/' + me.uid + '/allowedOrgs/' + req.orgId, {at: Cloud.now()});
    await Cloud.set('orgs/' + req.orgId + '/patients/' + me.uid, {at: Cloud.now()});
    const link = {orgId: req.orgId, orgName: req.orgName, orgType: req.orgType, orgCity: req.orgCity, personId: req.personId,
      linkedBy: req.staffName, linkedAt: Date.now(), share: Object.assign({log: true, readings: true, tests: true, lifestyle: true}, share || {})};
    pstate.links = pstate.links.filter((l) => !(l.orgId === link.orgId && l.personId === link.personId)).concat(link);
    pstate.pending = pstate.pending.filter((p) => p.id !== reqId);
    await savePatient();
    await cancelPairCode(req.code);
    await sendToOrg(req.orgId, 'pair_accept', {requestId: req.id, personId: person.id, name: person.name, linkedBy: req.staffName, share: link.share});
    emit('linked', link);
    setTimeout(() => sendSummaries().catch(() => {}), 8000); // first update, once the hospital has saved the link
    return link;
  }
  async function markMessage(id) { const m = pstate.messages.find((x) => x.id === id); if (m) { m.done = Date.now(); await savePatient(); } }
  async function dropRestore(id) { pstate.restores = (pstate.restores || []).filter((r) => r.id !== id); await savePatient(); }
  async function declinePair(reqId) {
    const req = pstate.pending.find((p) => p.id === reqId);
    pstate.pending = pstate.pending.filter((p) => p.id !== reqId);
    await savePatient();
    if (req) await cancelPairCode(req.code);
  }
  async function unlink(orgId, personId) {
    const link = pstate.links.find((l) => l.orgId === orgId && l.personId === personId);
    if (!link) return;
    try { await sendToOrg(orgId, 'unpair', {personId}); } catch (e) { /* offline: still unlink here */ }
    pstate.links = pstate.links.filter((l) => l !== link);
    delete pstate.sent[orgId + '|' + personId];
    await savePatient();
    if (!pstate.links.some((l) => l.orgId === orgId)) { // no one else on this phone uses that organisation
      await Cloud.del('orgs/' + orgId + '/patients/' + me.uid).catch(() => {});
      await Cloud.del('inbox/' + me.uid + '/allowedOrgs/' + orgId).catch(() => {});
    }
    emit('unlinked', link);
  }
  /* ----- patient: locked backups kept at a linked organisation ----- */
  pstate.sent = pstate.sent || {};
  /** Turn "keep a backup here" on or off for one person's link. */
  async function setBackup(orgId, personId, on) {
    const link = pstate.links.find((l) => l.orgId === orgId && l.personId === personId);
    if (!link) return;
    link.backup = !!on;
    if (!on) delete pstate.sent[orgId + '|' + personId];
    await savePatient();
    if (on) await backupNow(true);
  }
  /** Once a day, tell each linked hospital how this person is doing, if they allowed sharing the medicine log. */
  async function sendSummaries() {
    const App = window.DDApp; if (!App || !me) return 0;
    const day = new Date().toISOString().slice(0, 10); let n = 0;
    pstate.summaryDay = pstate.summaryDay || {};
    for (const link of pstate.links) {
      if (!link.share || link.share.log === false) continue;
      const k = link.orgId + '|' + link.personId; if (pstate.summaryDay[k] === day) continue;
      if (Date.now() - (link.linkedAt || 0) < 5000) continue; // too soon: the hospital may not have the link yet
      const a = App.adherence(link.personId); if (!a) continue;
      try { await sendToOrg(link.orgId, 'adherence', Object.assign({personId: link.personId, day}, a)); pstate.summaryDay[k] = day; n++; } catch (e) { /* next time */ }
    }
    if (n) await savePatient();
    return n;
  }
  let backupBusy = null;
  /** Send each switched-on link a locked copy of that person, if it changed (or once a week anyway). */
  function backupNow(force) {
    if (backupBusy) return backupBusy;
    backupBusy = (async () => {
      const App = window.DDApp, B = window.DDBackup;
      if (!App || !B || !me) return 0;
      let n = 0;
      for (const link of pstate.links.filter((l) => l.backup)) {
        const data = App.exportPerson(link.personId); if (!data) continue;
        const k = link.orgId + '|' + link.personId, h = B.hash(JSON.stringify(data)), last = pstate.sent[k] || {};
        if (!force && last.h === h && Date.now() - (last.at || 0) < 7 * 864e5) continue;
        const blob = await B.lock(data, await App.recoveryCode(true));
        const got = await sendToOrg(link.orgId, 'backup', {personId: link.personId, blob, at: Date.now()});
        link.noBackupDevice = !got; // the organisation has no computer that keeps backups yet
        if (!got) continue;
        pstate.sent[k] = {h, at: Date.now()}; link.backupAt = Date.now(); n++;
      }
      await savePatient(); emit('backup_sent', n);
      return n;
    })().finally(() => { backupBusy = null; });
    return backupBusy;
  }

  /** Patient -> every device of a linked organisation. Backups go only to devices that keep them (computers, not phones). */
  async function sendToOrg(orgId, type, body) {
    const devs = (await orgDevices(orgId)).filter((d) => type !== 'backup' || d.backup);
    for (const d of devs) await sendTo(d.uid, d.pk, 'msg', orgId, type, body);
    return devs.length;
  }

  /* ================= STAFF ================= */
  let membership = null;
  const STAFF_DB = 'dawai-care', STAFF_STORE = 'patients';
  function idb() {
    return new Promise((ok, bad) => {
      const r = indexedDB.open(STAFF_DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(STAFF_STORE, {keyPath: 'key'});
      r.onsuccess = () => ok(r.result); r.onerror = () => bad(r.error);
    });
  }
  async function dbOp(modeRW, fn) {
    const db = await idb();
    return new Promise((ok, bad) => {
      const tx = db.transaction(STAFF_STORE, modeRW), st = tx.objectStore(STAFF_STORE);
      const req = fn(st);
      tx.oncomplete = () => ok(req && req.result); tx.onerror = () => bad(tx.error);
    });
  }
  const patients = {
    all: () => dbOp('readonly', (s) => s.getAll()),
    get: (key) => dbOp('readonly', (s) => s.get(key)),
    put: (rec) => dbOp('readwrite', (s) => s.put(rec)),
    del: (key) => dbOp('readwrite', (s) => s.delete(key))
  };
  const pkey = (uid, personId) => uid + '|' + personId;

  async function loadMembership(user) {
    const m = await Cloud.get('members/' + user.email).catch(() => null);
    if (!m || m.active === false) return null;
    const org = await Cloud.get('orgs/' + m.orgId).catch(() => null);
    if (!org || org.active === false) return null;
    return {email: user.email, orgId: m.orgId, role: m.role === 'manager' ? 'manager' : 'staff', name: m.name || user.name || user.email, org};
  }

  /** state: off | signed_out | not_member | moved | ready */
  async function startStaff() {
    if (!Cloud.available) return {state: 'off'};
    await Cloud.init();
    me = Cloud.auth.user();
    if (!me || me.isAnonymous) return {state: 'signed_out'};
    if (!me.emailVerified) return {state: 'not_member', email: me.email};
    membership = await loadMembership(me);
    if (!membership) return {state: 'not_member', email: me.email};
    await getKeys();
    const dev = await Cloud.get('orgs/' + membership.orgId + '/devices/' + me.uid).catch(() => null);
    if (dev && dev.pk && dev.pk !== keys.publicKey) return {state: 'moved', membership};
    if (!dev || (dev.backup !== false) !== keepsBackups()) await registerDevice();
    listenInbox(staffDispatch);
    return {state: 'ready', membership};
  }
  /** Make this device the one that receives messages for this login (one device per login for now). */
  const keepsBackups = () => !Platform.native;
  async function registerDevice() {
    await getKeys();
    await Cloud.set('orgs/' + membership.orgId + '/devices/' + me.uid, {pk: keys.publicKey, backup: keepsBackups(), at: Cloud.now()});
    await Cloud.set('orgs/' + membership.orgId + '/deviceOwners/' + me.uid, {email: me.email, name: membership.name, at: Cloud.now()});
  }
  async function useThisDevice() { await registerDevice(); return startStaff(); }
  async function signInWithIdToken(idToken) { await Cloud.init(); await Cloud.auth.googleIdToken(idToken); return startStaff(); }
  async function signInPopup() { await Cloud.init(); await Cloud.auth.googlePopup(); return startStaff(); }
  async function signOut() { if (unsubInbox) unsubInbox(); unsubInbox = null; membership = null; await Cloud.auth.signOut(); }

  /** Staff scanned (or pasted) a patient's QR code. */
  async function scanned(text) {
    if (!membership) throw err(T('Sign in first.'), 'not_signed_in');
    const q = decodeQR(text);
    await sendTo(q.u, q.k, 'pair', membership.orgId, 'pair_request',
      {staffName: membership.name, facility: membership.org.name, personId: q.p}, {code: q.c});
    const rec = Object.assign((await patients.get(pkey(q.u, q.p))) || {}, {key: pkey(q.u, q.p), patientUid: q.u, pk: q.k, personId: q.p,
      name: String(q.n || 'Patient').slice(0, 80), status: 'pending', linkedBy: membership.name, requestedAt: Date.now()});
    await patients.put(rec);
    emit('patients');
    return {name: rec.name, fingerprint: C.fingerprint(q.k)};
  }

  async function staffDispatch(env) {
    const body = env.body || {};
    if (!body.personId) return;
    const key = pkey(env.fromUid, body.personId);
    const rec = (await patients.get(key)) || {key, patientUid: env.fromUid, personId: body.personId};
    if (env.type === 'pair_accept') {
      Object.assign(rec, {pk: env.fromKey, name: String(body.name || rec.name || 'Patient').slice(0, 80), status: 'linked',
        linkedAt: Date.now(), linkedBy: body.linkedBy || rec.linkedBy || '', share: body.share || {}});
      await patients.put(rec); emit('patients'); emit('linked', rec);
      return;
    }
    if (!rec.pk || rec.pk !== env.fromKey) return; // only the linked patient's own key
    if (env.type === 'backup') {
      if (!keepsBackups()) return; // phones do not store patients' backups
      if (typeof body.blob !== 'string' || body.blob.length > 2e6) return;
      const at = Number(body.at) || Date.now();
      rec.backups = [{at, blob: body.blob, size: body.blob.length}].concat((rec.backups || []).filter((b) => b.at !== at)).slice(0, 3);
      rec.lastBackupAt = at;
      await patients.put(rec);
      if (window.DDDesktop && window.DDDesktop.saveBackup) {
        window.DDDesktop.saveBackup({patient: rec.name, patientUid: rec.patientUid, personId: rec.personId, org: membership && membership.org.name, at, blob: body.blob})
          .catch((e) => emit('status', {bad: true, text: 'Backup folder: ' + e.message}));
      }
      emit('patients'); emit('backup', rec);
      return;
    }
    if (env.type === 'adherence') {
      const n = (v, max) => Math.max(0, Math.min(max, Number(v) || 0));
      rec.summary = {at: Date.now(), day: String(body.day || '').slice(0, 10), pct: body.pct == null ? null : n(body.pct, 100), streak: n(body.streak, 100000), best: n(body.best, 100000),
        meds: n(body.meds, 100), taken: n(body.taken, 10000), total: n(body.total, 10000), next: /^\d{4}-\d{2}-\d{2}$/.test(body.next || '') ? body.next : ''};
      await patients.put(rec); emit('patients');
      return;
    }
    if (env.type === 'unpair') { rec.status = 'unlinked'; rec.unlinkedAt = Date.now(); await patients.put(rec); emit('patients'); return; }
    rec.messages = (rec.messages || []).concat({id: env.id, type: env.type, body, sentAt: env.sentAt, at: Date.now()}).slice(-1000);
    rec.lastHeard = Date.now();
    await patients.put(rec); emit('patients'); emit('message', env);
  }

  /** Staff -> one linked patient. */
  async function sendToPatient(rec, type, body) {
    if (!membership) throw err(T('Sign in first.'), 'not_signed_in');
    if (rec.status !== 'linked') throw err(T('This patient is not linked.'), 'not_linked');
    await sendTo(rec.patientUid, rec.pk, 'msg', membership.orgId, type, Object.assign({personId: rec.personId}, body));
    if (type === 'prescription') {
      // Kept on this device only, so staff can follow up: what was sent, and each date to check on.
      const r = (await patients.get(rec.key)) || rec, at = Date.now();
      r.history = [{at, by: membership.name, meds: (body.meds || []).length, habits: (body.habits || []).length, dates: (body.dates || []).length,
        names: (body.meds || []).map((m) => m.name).slice(0, 20), doctor: body.doctor || '', remind: !!body.remind}].concat(r.history || []).slice(0, 30);
      if (!body.remind) {
        const keyOf = (d) => d.kind + '|' + d.date;
        const old = (r.dates || []).filter((d) => !(body.dates || []).some((n) => keyOf(n) === keyOf(d)));
        r.dates = old.concat((body.dates || []).map((d) => ({id: at.toString(36) + Math.random().toString(36).slice(2, 6), kind: d.kind, date: d.date, time: d.time, note: d.note || '', status: 'planned', sentAt: at})))
          .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)).slice(-200);
      }
      await patients.put(r); emit('patients');
    }
  }
  /** Staff: mark a follow-up date done (or planned again). */
  async function setDateStatus(key, id, status) {
    const r = await patients.get(key); if (!r) return;
    const d = (r.dates || []).find((x) => x.id === id); if (!d) return;
    d.status = status; d.doneAt = status === 'done' ? Date.now() : 0;
    await patients.put(r); emit('patients');
  }

  /** Every backup this device knows: stored with patients, plus files in the Windows backup folder. */
  async function allBackups() {
    const list = [];
    for (const r of await patients.all()) for (const b of r.backups || []) list.push({key: r.key + '@' + b.at, name: r.name, at: b.at, blob: b.blob, from: 'device'});
    if (window.DDDesktop && window.DDDesktop.listBackups) {
      try {
        for (const x of await window.DDDesktop.listBackups()) if (x && typeof x.blob === 'string' && !list.some((y) => y.blob === x.blob)) list.push({key: 'file:' + x.file, name: x.patient || x.file, at: x.at || 0, blob: x.blob, from: 'folder'});
      } catch (e) { /* folder not available */ }
    }
    return list.sort((a, b) => (a.name || '').localeCompare(b.name || '') || b.at - a.at);
  }
  /** Send a stored (locked) backup to a linked patient's new phone. */
  async function sendBackup(rec, backup) {
    await sendToPatient(rec, 'backup_restore', {blob: backup.blob, at: backup.at, name: backup.name});
  }

  /* ----- managers: the organisation's team ----- */
  const needManager = () => { if (!membership || membership.role !== 'manager') throw err(T('Only a manager can change the team.'), 'not_manager'); };
  async function listMembers() {
    if (!membership) return [];
    return (await Cloud.list('members', [['orgId', '==', membership.orgId]])).map((d) => Object.assign({email: d.id}, d.data));
  }
  async function addMember({email, name, role}) {
    needManager();
    email = String(email || '').trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw err(T('Enter a valid email address.'), 'bad_email');
    const existing = await Cloud.get('members/' + email).catch(() => null);
    if (existing && existing.orgId !== membership.orgId) throw err(T('This email already belongs to another organisation.'), 'taken');
    await Cloud.set('members/' + email, {orgId: membership.orgId, role: role === 'manager' ? 'manager' : 'staff', name: String(name || '').trim().slice(0, 80),
      active: true, addedBy: membership.email, at: Cloud.now()});
  }
  async function removeMember(email) {
    needManager();
    if (email === membership.email) throw err(T('You cannot remove yourself. Ask another manager or the admin.'), 'self');
    const owned = await Cloud.list('orgs/' + membership.orgId + '/deviceOwners', [['email', '==', email]]);
    for (const d of owned) {
      await Cloud.del('orgs/' + membership.orgId + '/devices/' + d.id).catch(() => {});
      await Cloud.del('orgs/' + membership.orgId + '/deviceOwners/' + d.id).catch(() => {});
    }
    await Cloud.del('members/' + email);
  }

  window.CareLink = {
    on, decodeQR, encodeQR, CODE_MINUTES,
    get keys() { return keys; },
    get me() { return me; },
    // patient
    startPatient, newPairCode, cancelPairCode, acceptPair, declinePair, unlink, sendToOrg, setBackup, backupNow, dropRestore, markMessage, sendSummaries,
    get restores() { return (pstate.restores || []).slice(); },
    get links() { return pstate.links.slice(); },
    get pending() { return pstate.pending.slice(); },
    get messages() { return pstate.messages.slice(); },
    // staff
    setDateStatus, startStaff, signInWithIdToken, signInPopup, signOut, useThisDevice, scanned, sendToPatient, patients, allBackups, sendBackup,
    get membership() { return membership; }, keepsBackups,
    listMembers, addMember, removeMember
  };
})();
