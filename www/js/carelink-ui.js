/* Dawai Dost Care Link screens.
   Patient app: "Hospital or pharmacy" card (show QR, consent, linked list).
   Care app (staff): Google sign-in, scan a patient's QR, patient list, team (managers). */
(function () {
  'use strict';
  const CL = window.CareLink, Cloud = window.DDCloud, App = window.DDApp, Platform = window.Platform;
  const $ = (s) => document.querySelector(s);
  const esc = App.esc;
  const T = window.T || ((x, v) => (v ? x.replace(/\{(\w+)\}/g, (m, k) => (v[k] !== undefined ? v[k] : m)) : x));
  const LOCALE = window.DDI18N ? window.DDI18N.locale : 'en-IN';
  const isStaff = window.DDMode && window.DDMode.isStaff;
  const isElectron = /Electron/i.test(navigator.userAgent);
  const fmtDate = (ms) => ms ? (() => { try { return new Date(ms).toLocaleDateString(LOCALE, {day: 'numeric', month: 'short', year: 'numeric'}); } catch (e) { return new Date(ms).toLocaleDateString('en-IN', {day: 'numeric', month: 'short', year: 'numeric'}); } })() : '';
  const friendly = (e) => (e && e.message) || T('Something went wrong. Please try again.');

  for (const id of ['#cl-test', '#sf-test']) { const el = $(id); if (el) el.hidden = !Cloud.isTestMode; }

  /* ================= PATIENT ================= */
  function patientUI() {
    let qrTimer = null, current = null;
    const status = (t, bad) => { $('#cl-status').textContent = t || ''; $('#cl-status').classList.toggle('bad', !!bad); };

    function renderLinks() {
      const p = App.current();
      const mine = CL.links.filter((l) => l.personId === p.id);
      $('#cl-links').innerHTML = mine.length ? mine.map((l) =>
        '<li><span><b>' + esc(l.orgName) + '</b><small>' + esc([l.orgType, l.orgCity].filter(Boolean).join(' · ')) + ' · ' + esc(l.linkedBy ? T('linked {date} by {name}', {date: fmtDate(l.linkedAt), name: l.linkedBy}) : T('linked {date}', {date: fmtDate(l.linkedAt)})) + '</small></span>' +
        '<button type="button" class="btn ghost small" data-unlink="' + esc(l.orgId) + '">' + esc(T('Unlink')) + '</button>' +
        '<label class="bktick"><input type="checkbox" data-bk="' + esc(l.orgId) + '"' + (l.backup ? ' checked' : '') + '> ' + esc(T('Keep a locked backup here')) +
        (l.backup && l.backupAt ? ' <small>(' + esc(T('last: {date}', {date: fmtDate(l.backupAt)})) + ')</small>' : '') + '</label></li>').join('')
        : '<li class="empty">' + esc(T('Not linked to any hospital or pharmacy yet.')) + '</li>';
      const req = CL.pending.find((r) => r.personId === p.id) || CL.pending[0];
      showConsent(req);
    }

    function showConsent(req) {
      const box = $('#cl-consent');
      if (!req) { box.hidden = true; box.dataset.req = ''; return; }
      const person = App.personById(req.personId);
      box.dataset.req = req.id;
      $('#cl-c-org').textContent = req.orgName;
      $('#cl-c-text').textContent = (req.staffName ? T('{org} wants to link with {name}, asked by {staff}.', {org: req.orgName + (req.orgCity ? ' (' + req.orgCity + ')' : ''), name: person ? person.name : T('this person'), staff: req.staffName}) : T('{org} wants to link with {name}.', {org: req.orgName + (req.orgCity ? ' (' + req.orgCity + ')' : ''), name: person ? person.name : T('this person')})) +
        ' ' + T('If you allow, they can send prescriptions and injection, refill and follow-up reminders to this phone. You can unlink at any time.');
      box.hidden = false;
      closeQR(true);
      box.scrollIntoView({behavior: 'smooth', block: 'center'});
      App.say(T('A request from {org}. Do you want to allow them to send reminders? Tap Allow or Don\'t allow.', {org: req.orgName}));
    }

    async function openQR() {
      const p = App.current();
      try {
        status(T('Making the code…'));
        current = await CL.newPairCode(p);
        const qr = window.qrcode(0, 'M'); qr.addData(current.text); qr.make();
        $('#cl-qr').innerHTML = qr.createSvgTag({cellSize: 6, margin: 3, scalable: true});
        $('#cl-qrtext').value = current.text;
        $('#cl-qrbox').hidden = false; $('#cl-link').hidden = true;
        status('');
        tick();
        clearInterval(qrTimer); qrTimer = setInterval(tick, 1000);
        App.say(T('Show this code to the staff at the counter. They will scan it.'));
      } catch (e) { status(T('Could not make a code: {error} Check the internet.', {error: friendly(e)}), true); }
    }
    function tick() {
      if (!current) return;
      const left = Math.max(0, Math.round((current.exp - Date.now()) / 1000));
      $('#cl-qrtime').textContent = T('Waiting for the hospital to scan… New code in {time}. Check code: {code}', {time: Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0'), code: current.fingerprint});
      if (left <= 0) { CL.cancelPairCode(current.code); openQR(); }
    }
    function closeQR(keepCode) {
      clearInterval(qrTimer); qrTimer = null;
      $('#cl-qrbox').hidden = true; $('#cl-link').hidden = false;
      if (current && !keepCode) CL.cancelPairCode(current.code);
      current = null;
    }

    $('#cl-links').addEventListener('change', async (ev) => {
      const box = ev.target.closest('[data-bk]'); if (!box) return;
      const link = CL.links.find((l) => l.orgId === box.dataset.bk && l.personId === App.current().id); if (!link) return;
      box.disabled = true;
      try {
        await CL.setBackup(link.orgId, link.personId, box.checked);
        if (box.checked) { status(T('{org} now keeps a locked backup of {name}. Keep your recovery code safe: Settings → Backup.', {org: link.orgName, name: App.current().name})); App.say(T('Backup turned on. Your recovery code is in Settings, Backup. Please write it down.')); }
        else status(T('Backup at {org} turned off.', {org: link.orgName}));
      } catch (e) { box.checked = !box.checked; status(T('Could not send the backup: {error}', {error: friendly(e)}), true); }
      box.disabled = false;
      renderLinks();
    });
    // Send changes automatically, a little after the last edit.
    let bkTimer = null;
    App.onRender(() => {
      if (!CL.links.some((l) => l.backup)) return;
      clearTimeout(bkTimer); bkTimer = setTimeout(() => CL.backupNow(false).catch(() => {}), 45000);
    });
    // A backup sent back by the hospital (new phone): ask for the recovery code, then restore.
    let offering = false;
    async function offerRestore() {
      const r = CL.restores[0]; if (!r || offering) return;
      offering = true;
      const target = App.personById(r.personId) || App.current();
      const when = r.backupAt ? fmtDate(r.backupAt) : '';
      const d = await App.askCodeAndUnlock(r.blob, T('{org} sent back a backup of {name} from {date}. Type your recovery code to put it on this phone. It replaces what is saved for {current}.',
        {org: r.orgName || T('Your hospital'), name: r.name || T('this person'), date: when, current: target.name}));
      try {
        if (d) { App.restorePerson(target.id, d); status(T('Restored {name} from {org}.', {name: target.name, org: r.orgName})); App.say(T('Backup restored.')); }
      } catch (e) { status(friendly(e), true); }
      await CL.dropRestore(r.id);
      offering = false;
      if (CL.restores.length) offerRestore();
    }
    CL.on('restore_offer', offerRestore);
    CL.on('backup_sent', renderLinks);
    $('#cl-link').addEventListener('click', openQR);
    $('#cl-qrclose').addEventListener('click', () => closeQR(false));
    $('#cl-links').addEventListener('click', async (ev) => {
      const b = ev.target.closest('[data-unlink]'); if (!b) return;
      const link = CL.links.find((l) => l.orgId === b.dataset.unlink && l.personId === App.current().id);
      if (!link || !confirm(T('Unlink {org}? They will no longer be able to send reminders to this phone.', {org: link.orgName}))) return;
      b.disabled = true;
      try { await CL.unlink(link.orgId, link.personId); status(T('Unlinked {org}.', {org: link.orgName})); App.say(T('Unlinked.')); } catch (e) { status(friendly(e), true); }
      renderLinks();
    });
    $('#cl-allow').addEventListener('click', async (ev) => {
      const reqId = $('#cl-consent').dataset.req; const req = CL.pending.find((r) => r.id === reqId); if (!req) return;
      const person = App.personById(req.personId) || App.current();
      const share = {log: $('#cl-sh-log').checked, readings: $('#cl-sh-readings').checked, tests: $('#cl-sh-tests').checked, lifestyle: $('#cl-sh-lifestyle').checked};
      const btn = ev.currentTarget; btn.disabled = true;
      try { await CL.acceptPair(reqId, person, share); status(T('Linked with {org}.', {org: req.orgName})); App.say(T('Linked with {org}.', {org: req.orgName})); }
      catch (e) { status(T('Could not link: {error}', {error: friendly(e)}), true); }
      btn.disabled = false;
      renderLinks();
    });
    $('#cl-deny').addEventListener('click', async () => {
      await CL.declinePair($('#cl-consent').dataset.req); status(T('Not linked.')); renderLinks();
    });
    CL.on('pair_request', renderLinks);
    CL.on('linked', renderLinks);
    App.onRender(renderLinks);

    CL.startPatient().then((r) => {
      $('#cl-off').hidden = r.state !== 'off';
      $('#cl-on').hidden = r.state !== 'ready';
      renderLinks();
      if (r.state === 'ready') { offerRestore(); CL.backupNow(false).catch(() => {}); }
    }).catch((e) => { $('#cl-off').hidden = false; $('#cl-off').textContent = T('Hospital links could not start: {error}', {error: friendly(e)}); });
  }

  /* ================= STAFF ================= */
  function staffUI() {
    const views = ['#sf-off', '#sf-signedout', '#sf-notmember', '#sf-moved', '#sf-ready'];
    const status = (t, bad) => { $('#sf-status').textContent = t || ''; $('#sf-status').classList.toggle('bad', !!bad); };
    let stream = null, scanTimer = null;

    function show(r) {
      const v = '#sf-' + ({off: 'off', signed_out: 'signedout', not_member: 'notmember', moved: 'moved', ready: 'ready'}[r.state] || 'off');
      for (const id of views) $(id).hidden = id !== v;
      const ready = r.state === 'ready';
      $('#sf-scan-card').hidden = !ready; $('#sf-patients-card').hidden = !ready;
      $('#sf-team-card').hidden = !ready;
      $('#sf-backup-card').hidden = !ready;
      if (ready) showFolder();
      $('#sf-addform').hidden = !(ready && r.membership.role === 'manager');
      if (r.state === 'not_member') $('#sf-notmember-text').textContent = T('{email} is not approved for Dawai Dost Care. Ask your organisation\'s manager or the Dawai Dost admin to add this email.', {email: r.email || T('This account')});
      if (ready) {
        const m = r.membership;
        $('#sf-org').textContent = m.org.name + (m.org.city ? ', ' + m.org.city : '');
        $('#sf-who').textContent = T('Signed in as {name} ({email})', {name: m.name, email: m.email}) + ' · ' + (m.role === 'manager' ? T('Manager') : T('Staff'));
        renderPatients(); renderTeam();
      }
      $('#sf-signin-note').hidden = !(Platform.native || isElectron);
    }
    const run = (p) => p.then(show).catch((e) => { status(friendly(e), true); });

    /* ----- sign-in ----- */
    const STATE_KEY = 'dd-auth-state';
    async function signIn() {
      status('');
      if (!Platform.native && !isElectron) return run(CL.signInPopup());
      // Google does not allow sign-in inside an app's built-in browser: use the helper page in the real browser.
      const state = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
      try { sessionStorage.setItem(STATE_KEY, state); localStorage.setItem(STATE_KEY, state); } catch (e) { /* ignore */ }
      window.open(window.DD_AUTH_PAGE + '?app=care&state=' + state, '_blank');
      status(T('Finish signing in in the browser, then come back here.'));
    }
    /** Called when the browser sends us back: com.dawaidost.care://auth?state=...#id_token=... */
    window.DDAuthReturn = function (url) {
      try {
        const u = new URL(url);
        const params = new URLSearchParams((u.hash || '').replace(/^#/, ''));
        const state = u.searchParams.get('state'), token = params.get('id_token');
        let expect = null; try { expect = localStorage.getItem(STATE_KEY); } catch (e) { /* ignore */ }
        if (!token || !state || state !== expect) { status(T('That sign-in link was not started from this app. Tap Sign in again.'), true); return; }
        try { localStorage.removeItem(STATE_KEY); } catch (e) { /* ignore */ }
        status(T('Signing in…'));
        run(CL.signInWithIdToken(token).then((r) => { status(''); return r; }));
      } catch (e) { status(friendly(e), true); }
    };
    const AppPlugin = Platform.plugin && Platform.plugin('App');
    if (AppPlugin) AppPlugin.addListener('appUrlOpen', (d) => { if (d && /:\/\/auth/.test(d.url)) window.DDAuthReturn(d.url); });

    $('#sf-signin').addEventListener('click', signIn);
    $('#sf-usehere').addEventListener('click', () => run(CL.useThisDevice()));
    document.addEventListener('click', async (ev) => {
      if (!ev.target.closest('[data-sf="signout"]')) return;
      stopCamera(); await CL.signOut(); run(CL.startStaff());
    });

    /* ----- scanning ----- */
    async function linkWith(text) {
      const res = $('#sf-scanres');
      res.hidden = false; res.classList.remove('bad'); res.textContent = T('Sending the link request…');
      try {
        const r = await CL.scanned(text);
        res.textContent = T('Request sent to {name}. Ask them to tap "Allow" on their phone. Check code: {code} (it should match the code under their QR).', {name: r.name, code: r.fingerprint});
      } catch (e) { res.classList.add('bad'); res.textContent = friendly(e); }
    }
    async function startCamera() {
      const res = $('#sf-scanres');
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { res.hidden = false; res.textContent = T('No camera here. Paste the patient\'s code instead.'); return; }
      try {
        stream = await navigator.mediaDevices.getUserMedia({video: {facingMode: 'environment'}, audio: false});
      } catch (e) { res.hidden = false; res.classList.add('bad'); res.textContent = T('Could not open the camera ({error}). Allow camera access, or paste the code.', {error: e.name || e.message}); return; }
      const video = $('#sf-video'); video.srcObject = stream; await video.play();
      $('#sf-camera').hidden = false; $('#sf-scan').hidden = true;
      const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d', {willReadFrequently: true});
      scanTimer = setInterval(() => {
        if (!video.videoWidth) return;
        const w = Math.min(640, video.videoWidth), h = Math.round(video.videoHeight * w / video.videoWidth);
        canvas.width = w; canvas.height = h; ctx.drawImage(video, 0, 0, w, h);
        const found = window.jsQR(ctx.getImageData(0, 0, w, h).data, w, h, {inversionAttempts: 'dontInvert'});
        if (found && found.data && found.data.startsWith('DDL1.')) { stopCamera(); linkWith(found.data); }
      }, 250);
    }
    function stopCamera() {
      clearInterval(scanTimer); scanTimer = null;
      if (stream) stream.getTracks().forEach((t) => t.stop());
      stream = null; $('#sf-camera').hidden = true; $('#sf-scan').hidden = false;
    }
    $('#sf-scan').addEventListener('click', startCamera);
    $('#sf-scanstop').addEventListener('click', stopCamera);
    $('#sf-pastego').addEventListener('click', () => { const t = $('#sf-paste').value.trim(); if (t) linkWith(t); });

    /* ----- patients ----- */
    const STATUS = {pending: T('Waiting for the patient to allow'), linked: T('Linked'), unlinked: T('Patient unlinked')};
    async function renderPatients() {
      const list = (await CL.patients.all()).sort((a, b) => (b.linkedAt || b.requestedAt || 0) - (a.linkedAt || a.requestedAt || 0));
      $('#sf-patients').innerHTML = list.length ? list.map((p) =>
        '<li><span><b>' + esc(p.name || T('Patient')) + '</b><small>' + esc(STATUS[p.status] || p.status || '') +
        (p.linkedAt ? ' · ' + esc(fmtDate(p.linkedAt)) : '') + (p.linkedBy ? ' · ' + esc(T('by {name}', {name: p.linkedBy})) : '') +
        (p.lastBackupAt ? ' · ' + esc(T('backup {date}', {date: fmtDate(p.lastBackupAt)})) : '') + '</small></span>' +
        (p.status === 'linked' ? '<button type="button" class="btn ghost small" data-sendbk="' + esc(p.key) + '">' + esc(T('Send backup')) + '</button>' : '') +
        '<span class="pill ' + esc(p.status || '') + '">' + esc(p.status === 'linked' ? '✓' : p.status === 'pending' ? '…' : '×') + '</span></li>').join('')
        : '<li class="empty">' + esc(T('No patients yet. Scan a patient\'s QR code to link them.')) + '</li>';
    }
    CL.on('patients', renderPatients);
    let restoreFor = null, restoreList = [];
    const pstatus = (t, bad) => { $('#sf-pstatus').textContent = t || ''; $('#sf-pstatus').classList.toggle('bad', !!bad); };
    $('#sf-patients').addEventListener('click', async (ev) => {
      const b = ev.target.closest('[data-sendbk]'); if (!b) return;
      restoreFor = await CL.patients.get(b.dataset.sendbk); if (!restoreFor) return;
      restoreList = await CL.allBackups();
      $('#sf-r-name').textContent = restoreFor.name || T('Patient');
      $('#sf-r-list').innerHTML = restoreList.length ? restoreList.map((x, i) => '<li><span><b>' + esc(x.name) + '</b><small>' + esc(fmtDate(x.at)) +
        (x.from === 'folder' ? ' · ' + esc(T('from the backup folder')) : '') + '</small></span><button type="button" class="btn small" data-bi="' + i + '">' + esc(T('Send')) + '</button></li>').join('')
        : '<li class="empty">' + esc(T('No backups yet. Patients turn on "Keep a locked backup here" on their phone.')) + '</li>';
      $('#sf-restore').hidden = false; $('#sf-restore').scrollIntoView({behavior: 'smooth', block: 'center'});
    });
    $('#sf-r-list').addEventListener('click', async (ev) => {
      const b = ev.target.closest('[data-bi]'); if (!b || !restoreFor) return;
      const x = restoreList[+b.dataset.bi]; b.disabled = true;
      try { await CL.sendBackup(restoreFor, x); pstatus(T('Backup sent to {name}. They will be asked for their recovery code.', {name: restoreFor.name})); $('#sf-restore').hidden = true; }
      catch (e) { pstatus(friendly(e), true); b.disabled = false; }
    });
    $('#sf-r-close').addEventListener('click', () => { $('#sf-restore').hidden = true; });
    // Windows app: also keep backup files in a folder the facility chooses (backup disk, network drive, cloud folder).
    const Desk = window.DDDesktop;
    async function showFolder() {
      if (!Desk) return;
      $('#sf-folder-box').hidden = false;
      const dir = await Desk.getFolder().catch(() => '');
      $('#sf-folder').textContent = dir || T('(not chosen)');
      $('#sf-folder-open').hidden = !dir;
    }
    if (Desk) {
      $('#sf-folder-pick').addEventListener('click', async () => {
        try { const dir = await Desk.chooseFolder(); if (dir) { const n = await Desk.copyAll(await CL.patients.all()); $('#sf-bstatus').textContent = T('Saving backups in {folder}. {n} saved now.', {folder: dir, n}); } }
        catch (e) { $('#sf-bstatus').textContent = friendly(e); }
        showFolder();
      });
      $('#sf-folder-open').addEventListener('click', () => Desk.openFolder());
    }
    CL.on('backup', (rec) => { $('#sf-bstatus').textContent = T('Backup received from {name}.', {name: rec.name}); });
    CL.on('linked', (rec) => { const r = $('#sf-scanres'); r.hidden = false; r.classList.remove('bad'); r.textContent = T('{name} allowed the link.', {name: rec.name || T('The patient')}); });

    /* ----- team ----- */
    async function renderTeam() {
      const m = CL.membership; if (!m) return;
      let list = [];
      try { list = await CL.listMembers(); } catch (e) { $('#sf-teamstatus').textContent = friendly(e); }
      list.sort((a, b) => (a.role === b.role ? (a.name || '').localeCompare(b.name || '') : a.role === 'manager' ? -1 : 1));
      $('#sf-team').innerHTML = list.map((x) =>
        '<li><span><b>' + esc(x.name || x.email) + '</b><small>' + esc(x.email) + ' · ' + esc(x.role === 'manager' ? T('Manager') : T('Staff')) + '</small></span>' +
        (m.role === 'manager' && x.email !== m.email ? '<button type="button" class="btn ghost small" data-rm="' + esc(x.email) + '">' + esc(T('Remove')) + '</button>' : '') + '</li>').join('');
    }
    $('#sf-team').addEventListener('click', async (ev) => {
      const b = ev.target.closest('[data-rm]'); if (!b) return;
      if (!confirm(T('Remove {email}? Their device stops receiving patient messages.', {email: b.dataset.rm}))) return;
      try { await CL.removeMember(b.dataset.rm); $('#sf-teamstatus').textContent = T('Removed.'); } catch (e) { $('#sf-teamstatus').textContent = friendly(e); }
      renderTeam();
    });
    $('#sf-addform').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      try {
        await CL.addMember({email: $('#sf-memail').value, name: $('#sf-mname').value, role: $('#sf-mrole').value});
        $('#sf-teamstatus').textContent = T('Added. They can now sign in to Dawai Dost Care with that Google account.');
        $('#sf-memail').value = ''; $('#sf-mname').value = '';
      } catch (e) { $('#sf-teamstatus').textContent = friendly(e); }
      renderTeam();
    });

    run(CL.startStaff());
  }

  if (isStaff) staffUI(); else patientUI();
})();
