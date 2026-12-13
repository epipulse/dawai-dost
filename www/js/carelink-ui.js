/* Dawai Dost Care Link screens.
   Patient app: "Hospital or pharmacy" card (show QR, consent, linked list).
   Care app (staff): Google sign-in, scan a patient's QR, patient list, team (managers). */
(function () {
  'use strict';
  const CL = window.CareLink, Cloud = window.DDCloud, App = window.DDApp, Platform = window.Platform;
  const $ = (s) => document.querySelector(s);
  const esc = App.esc;
  const isStaff = window.DDMode && window.DDMode.isStaff;
  const isElectron = /Electron/i.test(navigator.userAgent);
  const fmtDate = (ms) => ms ? new Date(ms).toLocaleDateString('en-IN', {day: 'numeric', month: 'short', year: 'numeric'}) : '';
  const friendly = (e) => (e && e.message) || 'Something went wrong. Please try again.';

  for (const id of ['#cl-test', '#sf-test']) { const el = $(id); if (el) el.hidden = !Cloud.isTestMode; }

  /* ================= PATIENT ================= */
  function patientUI() {
    let qrTimer = null, current = null;
    const status = (t, bad) => { $('#cl-status').textContent = t || ''; $('#cl-status').classList.toggle('bad', !!bad); };

    function renderLinks() {
      const p = App.current();
      const mine = CL.links.filter((l) => l.personId === p.id);
      $('#cl-links').innerHTML = mine.length ? mine.map((l) =>
        '<li><span><b>' + esc(l.orgName) + '</b><small>' + esc([l.orgType, l.orgCity].filter(Boolean).join(' · ')) + ' · linked ' + esc(fmtDate(l.linkedAt)) +
        (l.linkedBy ? ' by ' + esc(l.linkedBy) : '') + '</small></span>' +
        '<button type="button" class="btn ghost small" data-unlink="' + esc(l.orgId) + '">Unlink</button></li>').join('')
        : '<li class="empty">Not linked to any hospital or pharmacy yet.</li>';
      const req = CL.pending.find((r) => r.personId === p.id) || CL.pending[0];
      showConsent(req);
    }

    function showConsent(req) {
      const box = $('#cl-consent');
      if (!req) { box.hidden = true; box.dataset.req = ''; return; }
      const person = App.personById(req.personId);
      box.dataset.req = req.id;
      $('#cl-c-org').textContent = req.orgName;
      $('#cl-c-text').textContent = req.orgName + (req.orgCity ? ' (' + req.orgCity + ')' : '') + ' wants to link with ' + (person ? person.name : 'this person') +
        (req.staffName ? ', asked by ' + req.staffName : '') + '. If you allow, they can send prescriptions and injection, refill and follow-up reminders to this phone. You can unlink at any time.';
      box.hidden = false;
      closeQR(true);
      box.scrollIntoView({behavior: 'smooth', block: 'center'});
      App.say('A request from ' + req.orgName + '. Do you want to allow them to send reminders? Tap Allow or Don\'t allow.');
    }

    async function openQR() {
      const p = App.current();
      try {
        status('Making the code…');
        current = await CL.newPairCode(p);
        const qr = window.qrcode(0, 'M'); qr.addData(current.text); qr.make();
        $('#cl-qr').innerHTML = qr.createSvgTag({cellSize: 6, margin: 3, scalable: true});
        $('#cl-qrtext').value = current.text;
        $('#cl-qrbox').hidden = false; $('#cl-link').hidden = true;
        status('');
        tick();
        clearInterval(qrTimer); qrTimer = setInterval(tick, 1000);
        App.say('Show this code to the staff at the counter. They will scan it.');
      } catch (e) { status('Could not make a code: ' + friendly(e) + ' Check the internet.', true); }
    }
    function tick() {
      if (!current) return;
      const left = Math.max(0, Math.round((current.exp - Date.now()) / 1000));
      $('#cl-qrtime').textContent = 'Waiting for the hospital to scan… New code in ' + Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0') + '. Check code: ' + current.fingerprint;
      if (left <= 0) { CL.cancelPairCode(current.code); openQR(); }
    }
    function closeQR(keepCode) {
      clearInterval(qrTimer); qrTimer = null;
      $('#cl-qrbox').hidden = true; $('#cl-link').hidden = false;
      if (current && !keepCode) CL.cancelPairCode(current.code);
      current = null;
    }

    $('#cl-link').addEventListener('click', openQR);
    $('#cl-qrclose').addEventListener('click', () => closeQR(false));
    $('#cl-links').addEventListener('click', async (ev) => {
      const b = ev.target.closest('[data-unlink]'); if (!b) return;
      const link = CL.links.find((l) => l.orgId === b.dataset.unlink && l.personId === App.current().id);
      if (!link || !confirm('Unlink ' + link.orgName + '? They will no longer be able to send reminders to this phone.')) return;
      b.disabled = true;
      try { await CL.unlink(link.orgId, link.personId); status('Unlinked ' + link.orgName + '.'); App.say('Unlinked.'); } catch (e) { status(friendly(e), true); }
      renderLinks();
    });
    $('#cl-allow').addEventListener('click', async (ev) => {
      const reqId = $('#cl-consent').dataset.req; const req = CL.pending.find((r) => r.id === reqId); if (!req) return;
      const person = App.personById(req.personId) || App.current();
      const share = {log: $('#cl-sh-log').checked, readings: $('#cl-sh-readings').checked, tests: $('#cl-sh-tests').checked, lifestyle: $('#cl-sh-lifestyle').checked};
      const btn = ev.currentTarget; btn.disabled = true;
      try { await CL.acceptPair(reqId, person, share); status('Linked with ' + req.orgName + '.'); App.say('Linked with ' + req.orgName + '.'); }
      catch (e) { status('Could not link: ' + friendly(e), true); }
      btn.disabled = false;
      renderLinks();
    });
    $('#cl-deny').addEventListener('click', async () => {
      await CL.declinePair($('#cl-consent').dataset.req); status('Not linked.'); renderLinks();
    });
    CL.on('pair_request', renderLinks);
    CL.on('linked', renderLinks);
    App.onRender(renderLinks);

    CL.startPatient().then((r) => {
      $('#cl-off').hidden = r.state !== 'off';
      $('#cl-on').hidden = r.state !== 'ready';
      renderLinks();
    }).catch((e) => { $('#cl-off').hidden = false; $('#cl-off').textContent = 'Hospital links could not start: ' + friendly(e); });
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
      $('#sf-addform').hidden = !(ready && r.membership.role === 'manager');
      if (r.state === 'not_member') $('#sf-notmember-text').textContent = (r.email || 'This account') + ' is not approved for Dawai Dost Care. Ask your organisation\'s manager or the Dawai Dost admin to add this email.';
      if (ready) {
        const m = r.membership;
        $('#sf-org').textContent = m.org.name + (m.org.city ? ', ' + m.org.city : '');
        $('#sf-who').textContent = 'Signed in as ' + m.name + ' (' + m.email + ') · ' + (m.role === 'manager' ? 'Manager' : 'Staff');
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
      status('Finish signing in in the browser, then come back here.');
    }
    /** Called when the browser sends us back: com.dawaidost.care://auth?state=...#id_token=... */
    window.DDAuthReturn = function (url) {
      try {
        const u = new URL(url);
        const params = new URLSearchParams((u.hash || '').replace(/^#/, ''));
        const state = u.searchParams.get('state'), token = params.get('id_token');
        let expect = null; try { expect = localStorage.getItem(STATE_KEY); } catch (e) { /* ignore */ }
        if (!token || !state || state !== expect) { status('That sign-in link was not started from this app. Tap Sign in again.', true); return; }
        try { localStorage.removeItem(STATE_KEY); } catch (e) { /* ignore */ }
        status('Signing in…');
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
      res.hidden = false; res.classList.remove('bad'); res.textContent = 'Sending the link request…';
      try {
        const r = await CL.scanned(text);
        res.textContent = 'Request sent to ' + r.name + '. Ask them to tap "Allow" on their phone. Check code: ' + r.fingerprint + ' (it should match the code under their QR).';
      } catch (e) { res.classList.add('bad'); res.textContent = friendly(e); }
    }
    async function startCamera() {
      const res = $('#sf-scanres');
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { res.hidden = false; res.textContent = 'No camera here. Paste the patient\'s code instead.'; return; }
      try {
        stream = await navigator.mediaDevices.getUserMedia({video: {facingMode: 'environment'}, audio: false});
      } catch (e) { res.hidden = false; res.classList.add('bad'); res.textContent = 'Could not open the camera (' + (e.name || e.message) + '). Allow camera access, or paste the code.'; return; }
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
    const STATUS = {pending: 'Waiting for the patient to allow', linked: 'Linked', unlinked: 'Patient unlinked'};
    async function renderPatients() {
      const list = (await CL.patients.all()).sort((a, b) => (b.linkedAt || b.requestedAt || 0) - (a.linkedAt || a.requestedAt || 0));
      $('#sf-patients').innerHTML = list.length ? list.map((p) =>
        '<li><span><b>' + esc(p.name || 'Patient') + '</b><small>' + esc(STATUS[p.status] || p.status || '') +
        (p.linkedAt ? ' · ' + esc(fmtDate(p.linkedAt)) : '') + (p.linkedBy ? ' · by ' + esc(p.linkedBy) : '') + '</small></span>' +
        '<span class="pill ' + esc(p.status || '') + '">' + esc(p.status === 'linked' ? '✓' : p.status === 'pending' ? '…' : '×') + '</span></li>').join('')
        : '<li class="empty">No patients yet. Scan a patient\'s QR code to link them.</li>';
    }
    CL.on('patients', renderPatients);
    CL.on('linked', (rec) => { const r = $('#sf-scanres'); r.hidden = false; r.classList.remove('bad'); r.textContent = (rec.name || 'The patient') + ' allowed the link.'; });

    /* ----- team ----- */
    async function renderTeam() {
      const m = CL.membership; if (!m) return;
      let list = [];
      try { list = await CL.listMembers(); } catch (e) { $('#sf-teamstatus').textContent = friendly(e); }
      list.sort((a, b) => (a.role === b.role ? (a.name || '').localeCompare(b.name || '') : a.role === 'manager' ? -1 : 1));
      $('#sf-team').innerHTML = list.map((x) =>
        '<li><span><b>' + esc(x.name || x.email) + '</b><small>' + esc(x.email) + ' · ' + (x.role === 'manager' ? 'Manager' : 'Staff') + '</small></span>' +
        (m.role === 'manager' && x.email !== m.email ? '<button type="button" class="btn ghost small" data-rm="' + esc(x.email) + '">Remove</button>' : '') + '</li>').join('');
    }
    $('#sf-team').addEventListener('click', async (ev) => {
      const b = ev.target.closest('[data-rm]'); if (!b) return;
      if (!confirm('Remove ' + b.dataset.rm + '? Their device stops receiving patient messages.')) return;
      try { await CL.removeMember(b.dataset.rm); $('#sf-teamstatus').textContent = 'Removed.'; } catch (e) { $('#sf-teamstatus').textContent = friendly(e); }
      renderTeam();
    });
    $('#sf-addform').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      try {
        await CL.addMember({email: $('#sf-memail').value, name: $('#sf-mname').value, role: $('#sf-mrole').value});
        $('#sf-teamstatus').textContent = 'Added. They can now sign in to Dawai Dost Care with that Google account.';
        $('#sf-memail').value = ''; $('#sf-mname').value = '';
      } catch (e) { $('#sf-teamstatus').textContent = friendly(e); }
      renderTeam();
    });

    run(CL.startStaff());
  }

  if (isStaff) staffUI(); else patientUI();
})();
