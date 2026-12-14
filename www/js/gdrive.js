/* Google Drive backup for the patient app: keeps one file, "Dawai Dost backup.json", in the person's OWN Google Drive.
   - Access is "drive.file": the app can only see the files it made itself, nothing else in the Drive.
   - Dawai Dost has no server: the file goes straight from this device to the person's Drive and back.
   - Android app: Google sign-in through the SocialLogin plugin (a fresh Drive pass is fetched silently each time).
     Website: Google Identity Services in the browser (a pass lasts about an hour; after that, "Back up now" asks again).
   Needs a Google OAuth "Web" client ID in js/google-config.js; until then the Drive option stays hidden. */
(function () {
  'use strict';
  const CFG = window.DD_GOOGLE || {};
  const CLIENT = String(CFG.webClientId || '').trim();
  const SCOPES = ['https://www.googleapis.com/auth/drive.file', 'https://www.googleapis.com/auth/userinfo.email'];
  const FILE = 'Dawai Dost backup.json';
  const KEY = 'dd-gdrive';
  const Cap = window.Capacitor;
  const native = !!(Cap && Cap.isNativePlatform && Cap.isNativePlatform());
  const SL = native ? ((Cap.Plugins && Cap.Plugins.SocialLogin) || (Cap.registerPlugin ? Cap.registerPlugin('SocialLogin') : null)) : null;
  const configured = !!CLIENT && (native ? !!SL : true);

  let st = {};
  try { st = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { st = {}; }
  const saveSt = (p) => { st = Object.assign({}, st, p); try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { /* ignore */ } };
  let token = null, tokenExp = 0, slReady = null, loginEmail = '';

  function slInit() {
    if (!slReady) slReady = SL.initialize({google: {webClientId: CLIENT, mode: 'online'}});
    return slReady;
  }
  // Website: load Google's sign-in script only when needed.
  let gisReady = null;
  function gis() {
    if (!gisReady) {
      gisReady = new Promise((ok, bad) => {
        if (window.google && window.google.accounts && window.google.accounts.oauth2) return ok();
        const s = document.createElement('script');
        s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
        s.onload = () => ok(); s.onerror = () => { gisReady = null; bad(new Error('offline')); };
        document.head.appendChild(s);
      });
    }
    return gisReady;
  }
  function webToken(interactive) {
    if (token && Date.now() < tokenExp - 60e3) return Promise.resolve(token);
    if (!interactive) return Promise.reject(new Error('needs_tap'));
    return gis().then(() => new Promise((ok, bad) => {
      const tc = window.google.accounts.oauth2.initTokenClient({
        client_id: CLIENT, scope: SCOPES.join(' '), hint: st.email || undefined,
        callback: (r) => {
          if (r && r.access_token) { token = r.access_token; tokenExp = Date.now() + (Number(r.expires_in) || 3600) * 1000; ok(token); }
          else bad(new Error((r && r.error) || 'cancelled'));
        },
        error_callback: (e) => bad(new Error((e && e.type) || 'cancelled'))
      });
      tc.requestAccessToken({prompt: st.email ? '' : 'consent'});
    }));
  }
  async function nativeToken(interactive) {
    await slInit();
    if (!interactive) {
      const r = await SL.getAuthorizationCode({provider: 'google'});
      if (r && r.accessToken) return r.accessToken;
      throw new Error('needs_tap');
    }
    // Email and profile come with Google sign-in by default on Android; ask only for the Drive file access.
    const res = await SL.login({provider: 'google', options: {scopes: [SCOPES[0]]}});
    loginEmail = (res && res.result && res.result.profile && res.result.profile.email) || '';
    const t = res && res.result && res.result.accessToken;
    const tok = t && (t.token || t);
    if (!tok) throw new Error('no_access');
    return tok;
  }
  const getToken = (interactive) => (native ? nativeToken(interactive) : webToken(interactive));

  async function api(tok, url, opts) {
    const r = await fetch(url, Object.assign({}, opts, {headers: Object.assign({Authorization: 'Bearer ' + tok}, (opts && opts.headers) || {})}));
    if (r.status === 401) { token = null; throw new Error('needs_tap'); }
    if (!r.ok) throw new Error('drive_' + r.status);
    return r;
  }
  async function findFile(tok) {
    if (st.fileId) {
      try {
        const r = await api(tok, 'https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(st.fileId) + '?fields=id,modifiedTime,trashed');
        const j = await r.json();
        if (!j.trashed) return j;
      } catch (e) { if (e.message === 'needs_tap') throw e; }
    }
    const q = encodeURIComponent("name='" + FILE + "' and trashed=false");
    const r = await api(tok, 'https://www.googleapis.com/drive/v3/files?spaces=drive&orderBy=modifiedTime desc&fields=files(id,modifiedTime)&q=' + q);
    const f = ((await r.json()).files || [])[0] || null;
    if (f) saveSt({fileId: f.id});
    return f;
  }

  async function signIn() {
    const tok = await getToken(true);
    let email = loginEmail;
    if (!email) { try { email = (await (await api(tok, 'https://www.googleapis.com/oauth2/v3/userinfo')).json()).email || ''; } catch (e) { /* not needed */ } }
    saveSt({on: true, email, fileId: ''});
    const f = await findFile(tok);
    return {email, found: f ? {at: f.modifiedTime} : null};
  }
  async function signOut() {
    try { if (native) { await slInit(); await SL.logout({provider: 'google'}); } else if (token && window.google) window.google.accounts.oauth2.revoke(token, () => {}); } catch (e) { /* ignore */ }
    token = null; tokenExp = 0;
    st = {}; try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ }
  }
  // Upload the backup text. interactive = the person tapped a button (may show Google's screen).
  async function backup(text, interactive) {
    const tok = await getToken(!!interactive);
    const f = await findFile(tok);
    const meta = {name: FILE, mimeType: 'application/json', description: 'Dawai Dost backup: medicines, people and log. Made by the Dawai Dost app on your own device.'};
    let id = f && f.id;
    if (id) {
      await api(tok, 'https://www.googleapis.com/upload/drive/v3/files/' + encodeURIComponent(id) + '?uploadType=media', {method: 'PATCH', headers: {'Content-Type': 'application/json'}, body: text});
    } else {
      const b = 'dd' + Math.random().toString(36).slice(2);
      const body = '--' + b + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + JSON.stringify(meta) + '\r\n--' + b + '\r\nContent-Type: application/json\r\n\r\n' + text + '\r\n--' + b + '--';
      const r = await api(tok, 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', {method: 'POST', headers: {'Content-Type': 'multipart/related; boundary=' + b}, body});
      id = (await r.json()).id;
    }
    saveSt({fileId: id, at: Date.now()});
    return st.at;
  }
  async function restore(interactive) {
    const tok = await getToken(!!interactive);
    const f = await findFile(tok);
    if (!f) return null;
    const r = await api(tok, 'https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(f.id) + '?alt=media');
    return {text: await r.text(), at: f.modifiedTime};
  }
  async function remove(interactive) {
    const tok = await getToken(!!interactive);
    const f = await findFile(tok);
    if (f) await api(tok, 'https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(f.id), {method: 'DELETE'});
    saveSt({fileId: '', at: 0});
    return !!f;
  }

  window.DDDrive = {
    configured, native,
    get on() { return !!st.on; },
    get email() { return st.email || ''; },
    get lastAt() { return st.at || 0; },
    get lastHash() { return st.hash || ''; },
    setHash(h) { saveSt({hash: h}); },
    signIn, signOut, backup, restore, remove
  };
})();
