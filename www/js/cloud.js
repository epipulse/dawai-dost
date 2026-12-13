/* Dawai Dost Care Link: the small cloud layer (sign-in + relay storage).

   Two backends with the same methods:
   - firebase: the real one, used when www/js/firebase-config.js is filled in.
   - mock:     a local stand-in kept in this browser's storage, ONLY for testing the flow on one computer
               (two tabs = patient + clinic). Turn on with ?devcloud=1. Never used by real builds.

   Paths look like Firestore paths: 'orgs/abc', 'inbox/uid1/msgs'. */
(function () {
  'use strict';
  const cfg = window.DD_FIREBASE || {};
  const configured = !!(cfg.apiKey && cfg.projectId && cfg.appId);
  let devcloud = false;
  try {
    if (/[?&]devcloud=1/.test(location.search)) localStorage.setItem('dd-devcloud', '1');
    if (/[?&]devcloud=0/.test(location.search)) localStorage.removeItem('dd-devcloud');
    devcloud = !configured && localStorage.getItem('dd-devcloud') === '1';
  } catch (e) { /* storage blocked */ }

  const ms = (v) => v == null ? 0 : (typeof v.toMillis === 'function' ? v.toMillis() : typeof v === 'number' ? v : Date.parse(v) || 0);
  const T = window.T || ((s) => s);
  const err = (msg, code) => Object.assign(new Error(msg), {code});

  /* ---------------- Firebase backend ---------------- */
  function firebaseBackend() {
    let app, auth, db, ready;
    const FV = () => window.firebase.firestore.FieldValue;
    const TS = () => window.firebase.firestore.Timestamp;
    const userOf = (u) => u ? {uid: u.uid, email: (u.email || '').toLowerCase(), emailVerified: !!u.emailVerified, isAnonymous: !!u.isAnonymous, name: u.displayName || ''} : null;
    // Turn our {__ts: ms} / {__now: true} markers into Firestore values.
    function prep(data) {
      if (data && typeof data === 'object' && Object.getPrototypeOf(data) === Object.prototype) { // plain objects only (keep Timestamps as they are)
        if (data.__now) return FV().serverTimestamp();
        if (data.__ts != null) return TS().fromMillis(data.__ts);
        const o = {}; for (const k of Object.keys(data)) o[k] = prep(data[k]); return o;
      }
      return data;
    }
    function query(colPath, filters) {
      let q = db.collection(colPath);
      for (const [f, op, v] of filters || []) q = q.where(f, op, v);
      return q;
    }
    return {
      name: 'firebase',
      async init() {
        if (ready) return ready;
        ready = (async () => {
          if (!window.firebase) throw err(T('Firebase files are missing from this build.'), 'not_configured');
          app = window.firebase.apps.length ? window.firebase.app() : window.firebase.initializeApp(cfg);
          auth = window.firebase.auth(); db = window.firebase.firestore();
          // Coming back from the redirect fallback below: finish that sign-in (errors are shown on the next try).
          try { await auth.getRedirectResult(); } catch (e) { console.warn('redirect sign-in', e && e.code); }
          await new Promise((ok) => { const un = auth.onAuthStateChanged(() => { un(); ok(); }); });
        })();
        return ready;
      },
      auth: {
        user: () => userOf(auth && auth.currentUser),
        async anon() { const r = await auth.signInAnonymously(); return userOf(r.user); },
        async googleIdToken(idToken) { const r = await auth.signInWithCredential(window.firebase.auth.GoogleAuthProvider.credential(idToken)); return userOf(r.user); },
        async googlePopup() {
          const p = new window.firebase.auth.GoogleAuthProvider(); p.setCustomParameters({prompt: 'select_account'});
          let r;
          try { r = await auth.signInWithPopup(p); } catch (e) {
            // Popup blocked (some phones, strict browsers): fall back to a full-page redirect. The page reloads and
            // init() above completes the sign-in. Popup stays the first choice because redirect sign-in can fail when
            // the browser partitions storage between github.io and firebaseapp.com.
            if (e && /popup-blocked|operation-not-supported/.test(e.code || '')) { await auth.signInWithRedirect(p); return new Promise(() => {}); }
            throw e;
          }
          return {user: userOf(r.user), idToken: r.credential && r.credential.idToken};
        },
        async signOut() { await auth.signOut(); },
        onChange(cb) { return auth.onAuthStateChanged((u) => cb(userOf(u))); }
      },
      async get(path) { const s = await db.doc(path).get(); return s.exists ? s.data() : null; },
      async set(path, data, merge) { await db.doc(path).set(prep(data), {merge: !!merge}); },
      async add(colPath, data) { const r = await db.collection(colPath).add(prep(data)); return r.id; },
      async del(path) { await db.doc(path).delete(); },
      async list(colPath, filters) { const s = await query(colPath, filters).get(); return s.docs.map((d) => ({id: d.id, data: d.data()})); },
      listen(colPath, cb, onError) {
        return db.collection(colPath).onSnapshot((s) => cb(s.docs.map((d) => ({id: d.id, data: d.data()}))), (e) => onError && onError(e));
      }
    };
  }

  /* ---------------- Mock backend (testing only) ---------------- */
  function mockBackend() {
    const PFX = 'ddmock/';
    const AUTH = 'ddmock-auth';
    const subs = new Set();
    let me = null;
    try { me = JSON.parse(sessionStorage.getItem(AUTH) || 'null'); } catch (e) { me = null; }
    const saveMe = () => { try { sessionStorage.setItem(AUTH, JSON.stringify(me)); } catch (e) { /* ignore */ } subs.forEach((f) => f(me)); };
    const rid = () => Array.from(crypto.getRandomValues(new Uint8Array(10)), (b) => b.toString(16).padStart(2, '0')).join('');
    function prep(data) {
      if (data && typeof data === 'object' && !Array.isArray(data)) {
        if (data.__now) return Date.now();
        if (data.__ts != null) return data.__ts;
        const o = {}; for (const k of Object.keys(data)) o[k] = prep(data[k]); return o;
      }
      return data;
    }
    const read = (path) => { try { return JSON.parse(localStorage.getItem(PFX + path) || 'null'); } catch (e) { return null; } };
    function childDocs(colPath) {
      const out = [], pre = PFX + colPath + '/';
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k.startsWith(pre) && !k.slice(pre.length).includes('/')) out.push({id: k.slice(pre.length), data: JSON.parse(localStorage.getItem(k))});
      }
      return out;
    }
    const test = (v, op, x) => op === '==' ? v === x : op === '<' ? v < x : op === '>' ? v > x : op === 'array-contains' ? (v || []).includes(x) : false;
    const need = () => { if (!me) throw err(T('Not signed in'), 'not_signed_in'); };
    return {
      name: 'mock',
      async init() {},
      auth: {
        user: () => me,
        async anon() { me = {uid: 'anon_' + rid(), email: '', emailVerified: false, isAnonymous: true, name: ''}; saveMe(); return me; },
        async googleIdToken(token) { return this.mockSignIn(String(token).replace(/^mock:/, '')); },
        async googlePopup() {
          const email = window.prompt('TEST MODE: type the Google email to sign in as');
          if (!email) throw err(T('Sign-in cancelled'), 'cancelled');
          return {user: await this.mockSignIn(email), idToken: 'mock:' + email};
        },
        async mockSignIn(email) {
          email = String(email).trim().toLowerCase();
          me = {uid: 'g_' + email.replace(/[^a-z0-9]/g, '_'), email, emailVerified: true, isAnonymous: false, name: email.split('@')[0]};
          saveMe(); return me;
        },
        async signOut() { me = null; saveMe(); },
        onChange(cb) { subs.add(cb); return () => subs.delete(cb); }
      },
      async get(path) { need(); return read(path); },
      async set(path, data, merge) { need(); const v = prep(data); localStorage.setItem(PFX + path, JSON.stringify(merge ? Object.assign(read(path) || {}, v) : v)); },
      async add(colPath, data) { need(); const id = rid(); localStorage.setItem(PFX + colPath + '/' + id, JSON.stringify(prep(data))); return id; },
      async del(path) { need(); localStorage.removeItem(PFX + path); },
      async list(colPath, filters) { need(); return childDocs(colPath).filter((d) => (filters || []).every(([f, op, x]) => test(d.data[f], op, x))); },
      listen(colPath, cb) {
        let last = '';
        const tick = () => { const docs = childDocs(colPath); const sig = JSON.stringify(docs); if (sig !== last) { last = sig; cb(docs); } };
        tick(); const t = setInterval(tick, 700);
        return () => clearInterval(t);
      }
    };
  }

  const backend = configured ? firebaseBackend() : devcloud ? mockBackend() : null;

  window.DDCloud = {
    configured,
    available: !!backend,
    backend: backend ? backend.name : null,
    isTestMode: !!backend && backend.name === 'mock',
    ms,
    /** Marker for "server time now" (rules check createdAt == request.time). */
    now: () => ({__now: true}),
    /** Marker for a fixed time in milliseconds. */
    at: (millis) => ({__ts: millis}),
    init: () => backend ? backend.init() : Promise.reject(err(T('Hospital links are not set up in this version yet.'), 'not_configured')),
    get auth() { return backend && backend.auth; },
    get: (p) => backend.get(p),
    set: (p, d, m) => backend.set(p, d, m),
    add: (c, d) => backend.add(c, d),
    del: (p) => backend.del(p),
    list: (c, f) => backend.list(c, f),
    listen: (c, cb, e) => backend.listen(c, cb, e)
  };
})();
