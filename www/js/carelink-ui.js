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
        (l.backup && l.backupAt ? ' <small>(' + esc(T('last: {date}', {date: fmtDate(l.backupAt)})) + ')</small>' : '') + '</label>' +
        (l.backup && l.noBackupDevice ? '<small class="note">' + esc(T('Waiting: this hospital keeps backups on its Windows computer, which is not set up yet. Your phone will send it later.')) + '</small>' : '') + '</li>').join('')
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

    /* ----- prescriptions and reminders sent by a linked hospital -----
       Nothing is added until the person ticks "I have checked" and taps Add. A new prescription can also stop
       older medicines it does not list, but only the ones the person ticks (none are ticked to start). */
    const FOOD = {before: T('before food'), after: T('after food')};
    const SL = ['morning', 'afternoon', 'night'];
    const DK = ['followup', 'screening', 'bp', 'sugar', 'injection', 'vaccine', 'test', 'refill', 'other'];
    const clip = (v, n) => String(v == null ? '' : v).slice(0, n);
    const isYmd = (x) => /^\d{4}-\d{2}-\d{2}$/.test(x || ''), isHm = (x) => /^\d{2}:\d{2}$/.test(x || '');
    const dayText = (ymd) => { const [y, m, d] = String(ymd).split('-').map(Number); try { return new Date(y, m - 1, d).toLocaleDateString(LOCALE, {weekday: 'short', day: 'numeric', month: 'short', year: 'numeric'}); } catch (e) { return ymd; } };
    const monText = (ym) => { const [y, m] = String(ym).split('-').map(Number); try { return new Date(y, m - 1, 1).toLocaleDateString(LOCALE, {month: 'short', year: 'numeric'}); } catch (e) { return ym; } };
    const expired = (ym) => { const [y, m] = String(ym).split('-').map(Number); return new Date(y, m, 0, 23, 59) < Date.now(); };
    const slotsOf = (a) => (Array.isArray(a) ? a : []).filter((x) => SL.includes(x));
    function cleanRx(b) {
      b = b || {};
      const meds = (Array.isArray(b.meds) ? b.meds : []).slice(0, 20).filter((x) => x && x.name).map((x) => ({name: clip(x.name, 80).trim(), purpose: clip(x.purpose, 60),
        slots: slotsOf(x.slots), food: x.food === 'before' || x.food === 'after' ? x.food : '', duration: clip(x.duration, 30), expiry: /^\d{4}-\d{2}$/.test(x.expiry || '') ? x.expiry : ''}));
      const habits = (Array.isArray(b.habits) ? b.habits : []).slice(0, 10).filter((x) => x && x.name).map((x) => ({name: clip(x.name, 80).trim(), slots: slotsOf(x.slots), habit: true}));
      const dates = (Array.isArray(b.dates) ? b.dates : []).slice(0, 30).filter((x) => x && isYmd(x.date)).map((x) => ({kind: DK.includes(x.kind) ? x.kind : 'other', date: x.date, time: isHm(x.time) ? x.time : '09:00', note: clip(x.note, 120)}))
        .sort((x, y) => (x.date + x.time).localeCompare(y.date + y.time));
      return meds.length || habits.length || dates.length ? {meds, habits, dates, doctor: clip(b.doctor, 80), note: clip(b.note, 300)} : null;
    }
    function cleanRem(b) { // older single reminders
      if (!b || !isYmd(b.date) || !isHm(b.time)) return null;
      return {meds: [], habits: [], dates: [{kind: DK.includes(b.kind) ? b.kind : 'other', date: b.date, time: b.time, note: clip(b.note, 120)}], doctor: '', note: ''};
    }
    function inboxItems() {
      return CL.messages.filter((m) => !m.done && (m.type === 'prescription' || m.type === 'reminder')).map((m) => {
        const link = CL.links.find((l) => l.orgId === m.orgId && l.personId === (m.body || {}).personId) || CL.links.find((l) => l.orgId === m.orgId);
        const person = App.personById((m.body || {}).personId) || (link && App.personById(link.personId)) || App.current();
        return {m, org: link ? link.orgName : T('Your hospital'), person, rx: m.type === 'prescription' ? cleanRx(m.body) : cleanRem(m.body)};
      }).filter((x) => x.rx);
    }
    const tickRow = (grp, i, on, html) => '<label class="rxi"><input type="checkbox"' + (on ? ' checked' : '') + ' data-g="' + grp + '" data-i="' + i + '"><div>' + html + '</div></label>';
    function renderInbox() {
      const items = inboxItems(), p = App.current(), today = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
      $('#cl-inbox-list').innerHTML = items.map((x) => {
        const r = x.rx, names = r.meds.concat(r.habits).map((m) => m.name.toLowerCase());
        const older = r.meds.length ? x.person.meds.filter((m) => (m.src === 'care' || m.src === 'rx') && !names.includes(m.name.toLowerCase())) : [];
        return '<div class="inmsg" data-msg="' + esc(x.m.id) + '"><h3>' + (x.m.type === 'reminder' || (!r.meds.length && !r.habits.length) ? '📅 ' + esc(T('New reminder')) : '📋 ' + esc(T('New prescription'))) + (r.doctor ? ' · ' + esc(r.doctor) : '') + '</h3>' +
          '<small class="sub">' + esc(T('From {org} for {name}', {org: x.org, name: x.person.name})) + ' · ' + esc(fmtDate(x.m.sentAt || x.m.at)) + '</small>' +
          (r.meds.length ? '<h4>💊 ' + esc(T('Medicines')) + '</h4>' + r.meds.map((d, i) => tickRow('m', i, !(d.expiry && expired(d.expiry)), '<b>' + esc(d.name) + '</b><span>' +
            esc([d.slots.length ? d.slots.map(App.slotLabel).join(', ') : T('only when needed'), FOOD[d.food], d.duration, d.purpose].filter(Boolean).join(' · ')) + '</span>' +
            (d.expiry ? '<span' + (expired(d.expiry) ? ' class="warn"' : '') + '>' + esc(expired(d.expiry) ? T('⚠️ Expired {date}: do not take it, ask the pharmacy', {date: monText(d.expiry)}) : T('Expires {date}', {date: monText(d.expiry)})) + '</span>' : ''))).join('') : '') +
          (r.habits.length ? '<h4>🌱 ' + esc(T('Exercise and diet')) + '</h4>' + r.habits.map((h, i) => tickRow('h', i, true, '<b>' + esc(h.name) + '</b><span>' + esc(h.slots.map(App.slotLabel).join(', ')) + '</span>')).join('') : '') +
          (r.dates.length ? '<h4>📅 ' + esc(T('Dates')) + '</h4>' + r.dates.map((d, i) => tickRow('d', i, d.date >= today, '<b>' + esc(App.apptLabel(d.kind)) + '</b><span>' + esc(dayText(d.date) + ' · ' + d.time) + (d.note ? ' · ' + esc(d.note) : '') + '</span>')).join('') : '') +
          (r.note ? '<p class="sub">📝 ' + esc(r.note) + '</p>' : '') +
          (older.length ? '<details><summary>' + esc(T('Stop older medicines not in this prescription? ({n})', {n: older.length})) + '</summary><p class="note">' + esc(T('Only tick a medicine if the doctor told you to stop it.')) + '</p>' +
            older.map((m) => '<label class="rxi"><input type="checkbox" data-stop="' + esc(m.id) + '"><div><b>' + esc(m.name) + '</b><span>' + esc(T('Stop and remove from the list')) + '</span></div></label>').join('') + '</details>' : '') +
          '<label class="habit rxok"><input type="checkbox" data-ok> <span>' + esc(T('I have checked these with the doctor\'s prescription.')) + '</span></label>' +
          '<div class="row2"><button class="btn" type="button" data-act="add" disabled>' + esc(T('Add to {name}\'s list', {name: x.person.name})) + '</button>' +
          '<button class="btn ghost small" type="button" data-act="drop">' + esc(T('Not now')) + '</button></div></div>';
      }).join('');
      const appts = (p.appts || []).filter((a) => a.date >= today).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
      $('#cl-appts').innerHTML = appts.map((a) => '<li><span><b>' + esc(App.apptLabel(a.kind)) + '</b><small>' + esc(dayText(a.date)) + ' · ' + esc(a.time) + (a.org ? ' · ' + esc(a.org) : '') + (a.note ? ' · ' + esc(a.note) : '') + '</small></span>' +
        '<button type="button" class="btn ghost small" data-rmappt="' + esc(a.id) + '">' + esc(T('Remove')) + '</button></li>').join('');
      $('#cl-appts-box').hidden = !appts.length;
      $('#cl-inbox').hidden = !items.length && !appts.length;
    }
    $('#cl-inbox').addEventListener('change', (ev) => {
      const ok = ev.target.closest('[data-ok]'); if (!ok) return;
      ok.closest('.inmsg').querySelector('[data-act="add"]').disabled = !ok.checked;
    });
    $('#cl-inbox').addEventListener('click', async (ev) => {
      const rm = ev.target.closest('[data-rmappt]');
      if (rm) { if (confirm(T('Remove this reminder?'))) App.removeAppt(App.current().id, rm.dataset.rmappt); return; }
      const b = ev.target.closest('[data-act]'); if (!b) return;
      const box = b.closest('[data-msg]'), x = inboxItems().find((i) => i.m.id === box.dataset.msg); if (!x) return;
      if (b.dataset.act === 'add') {
        const pick = (g, list) => [...box.querySelectorAll('input[data-g="' + g + '"]:checked')].map((c) => list[+c.dataset.i]);
        const m = pick('m', x.rx.meds), h = pick('h', x.rx.habits), d = pick('d', x.rx.dates);
        const stop = [...box.querySelectorAll('input[data-stop]:checked')].map((c) => c.dataset.stop);
        if (stop.length) App.stopMeds(x.person.id, stop);
        if (m.length || h.length) App.addMeds(x.person.id, m.concat(h), 'care');
        for (const one of d) App.addAppt(x.person.id, Object.assign({org: x.org}, one));
        const msg = T('Added for {name}: {m} medicines, {h} advice, {d} dates. Reminders are set.', {name: x.person.name, m: m.length, h: h.length, d: d.length}) + (stop.length ? ' ' + T('{n} older medicines stopped.', {n: stop.length}) : '');
        status(msg); App.say(msg);
      }
      await CL.markMessage(x.m.id);
      renderInbox();
    });
    CL.on('message', (env) => {
      renderInbox();
      if (env && (env.type === 'prescription' || env.type === 'reminder')) {
        const t = T('A new prescription has come from your hospital. Please check it.');
        App.say(t); if (Platform.notify) Platform.notify(T('Dawai Dost'), t);
      }
    });
    App.onRender(renderInbox);

    CL.startPatient().then((r) => {
      $('#cl-off').hidden = r.state !== 'off';
      $('#cl-on').hidden = r.state !== 'ready';
      renderLinks(); renderInbox();
      setTimeout(() => App.tidyPeople(), 1500); // after the saved lists have loaded
      if (r.state === 'ready') {
        offerRestore(); CL.backupNow(false).catch(() => {});
        setTimeout(() => CL.sendSummaries().catch(() => {}), 4000);
        document.addEventListener('visibilitychange', () => { if (!document.hidden) CL.sendSummaries().catch(() => {}); });
      }
    }).catch((e) => { setTimeout(() => App.tidyPeople(), 1500); $('#cl-off').hidden = false; $('#cl-off').textContent = T('Hospital links could not start: {error}', {error: friendly(e)}); });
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
      $('#sf-backup-card').hidden = !ready || !CL.keepsBackups();
      $('#sf-due-card').hidden = !ready; if (ready) renderDue();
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
        (p.lastBackupAt ? ' · ' + esc(T('backup {date}', {date: fmtDate(p.lastBackupAt)})) : '') + '</small>' + howDoing(p) + '</span>' +
        (p.status === 'linked' ? '<button type="button" class="btn small" data-send="' + esc(p.key) + '">' + esc(T('Send prescription')) + '</button>' +
          (CL.keepsBackups() ? '<button type="button" class="btn ghost small" data-sendbk="' + esc(p.key) + '">' + esc(T('Send backup')) + '</button>' : '') : '') +
        '<span class="pill ' + esc(p.status || '') + '">' + esc(p.status === 'linked' ? '✓' : p.status === 'pending' ? '…' : '×') + '</span></li>').join('')
        : '<li class="empty">' + esc(T('No patients yet. Scan a patient\'s QR code to link them.')) + '</li>';
    }
    CL.on('patients', () => { renderPatients(); renderDue(); });
    /** One line per patient: medicines taken this week, streak, what was sent last. */
    function howDoing(p) {
      const s = p.summary, h = (p.history || [])[0], bits = [];
      if (s && s.pct != null) bits.push('<span class="pill' + (s.pct < 70 ? ' bad' : s.pct < 90 ? ' warn' : '') + '">💊 ' + esc(T('{pct}% taken this week', {pct: s.pct})) + '</span>');
      if (s && s.streak) bits.push('🔥 ' + esc(T('{n} days in a row', {n: s.streak})));
      if (s) bits.push(esc(T('updated {date}', {date: fmtDate(s.at)})));
      else if (p.status === 'linked') bits.push(esc(p.share && p.share.log === false ? T('Patient does not share their medicine log') : T('No update from the patient yet')));
      if (h) bits.push(esc(T('last sent {date}: {m} medicines, {d} dates', {date: fmtDate(h.at), m: h.meds, d: h.dates})));
      return bits.length ? '<small class="howdoing">' + bits.join(' · ') + '</small>' : '';
    }
    /* ----- follow-ups due, across all patients ----- */
    let dueRange = 30;
    async function renderDue() {
      const list = await CL.patients.all(), now = new Date(), today = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
      const lim = new Date(Date.now() + dueRange * 864e5), limit = lim.getFullYear() + '-' + String(lim.getMonth() + 1).padStart(2, '0') + '-' + String(lim.getDate()).padStart(2, '0');
      const rows = [];
      for (const p of list) for (const d of p.dates || []) if (d.status !== 'done' && (dueRange >= 365 || d.date <= limit)) rows.push({p, d});
      rows.sort((a, b) => (a.d.date + a.d.time).localeCompare(b.d.date + b.d.time));
      const dt = (ymd) => { const [y, m, dd] = ymd.split('-').map(Number); try { return new Date(y, m - 1, dd).toLocaleDateString(LOCALE, {weekday: 'short', day: 'numeric', month: 'short', year: 'numeric'}); } catch (e) { return ymd; } };
      $('#sf-due').innerHTML = rows.length ? rows.slice(0, 200).map(({p, d}) => {
        const late = d.date < today, tod = d.date === today;
        return '<li><span><b>' + esc(p.name || T('Patient')) + ' · ' + esc(App.apptLabel(d.kind)) + '</b><small>' + (late ? '<span class="pill bad">' + esc(T('Overdue')) + '</span> ' : tod ? '<span class="pill warn">' + esc(T('Today')) + '</span> ' : '') +
          esc(dt(d.date) + ' · ' + d.time) + (d.note ? ' · ' + esc(d.note) : '') + (p.status !== 'linked' ? ' · ' + esc(T('not linked now')) : '') + '</small></span>' +
          (p.status === 'linked' ? '<button type="button" class="btn ghost small" data-remind="' + esc(p.key) + '" data-d="' + esc(d.id) + '">' + esc(T('Remind again')) + '</button>' : '') +
          '<button type="button" class="btn ghost small" data-done="' + esc(p.key) + '" data-d="' + esc(d.id) + '">✓ ' + esc(T('Done')) + '</button></li>';
      }).join('') : '<li class="empty">' + esc(T('Nothing due. Dates you send in a prescription show up here.')) + '</li>';
    }
    $('#sf-due-range').addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-r]'); if (!b) return; dueRange = +b.dataset.r;
      for (const x of document.querySelectorAll('#sf-due-range button')) x.setAttribute('aria-pressed', String(x === b));
      renderDue();
    });
    $('#sf-due').addEventListener('click', async (ev) => {
      const done = ev.target.closest('[data-done]'), rem = ev.target.closest('[data-remind]');
      const st = (t, bad) => { $('#sf-duestatus').textContent = t; $('#sf-duestatus').classList.toggle('bad', !!bad); };
      if (done) { await CL.setDateStatus(done.dataset.done, done.dataset.d, 'done'); st(T('Marked done.')); return; }
      if (!rem) return;
      const p = await CL.patients.get(rem.dataset.remind), d = p && (p.dates || []).find((x) => x.id === rem.dataset.d); if (!d) return;
      rem.disabled = true;
      try {
        await CL.sendToPatient(p, 'prescription', {remind: true, meds: [], habits: [], dates: [{kind: d.kind, date: d.date, time: d.time, note: d.note}], doctor: (CL.membership && CL.membership.name) || '', note: ''});
        st(T('Reminder sent to {name}.', {name: p.name}));
      } catch (e) { st(friendly(e), true); rem.disabled = false; }
    });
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

    /* ----- send a prescription: medicines, exercise and diet, dates (scan with AI or type) ----- */
    let sendFor = null;
    const SLOTN = [['morning', T('Morning')], ['afternoon', T('Afternoon')], ['night', T('Night')]];
    const DKINDS = ['followup', 'screening', 'bp', 'sugar', 'injection', 'vaccine', 'test', 'refill', 'other'];
    const addUnit = (ymd, n, u) => { const [y, m, d] = ymd.split('-').map(Number); return ymdOf(u === 'y' ? new Date(y + n, m - 1, d) : u === 'm' ? new Date(y, m - 1 + n, d) : new Date(y, m - 1, d + n * (u === 'w' ? 7 : 1))); };
    const ymdOf = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    const addDays = (ymd, n) => { const [y, m, d] = ymd.split('-').map(Number); return ymdOf(new Date(y, m - 1, d + n)); };
    const kindOpts = (sel) => DKINDS.map((k) => '<option value="' + k + '"' + (k === sel ? ' selected' : '') + '>' + esc(App.apptLabel(k)) + '</option>').join('');
    const slotBoxes = (on) => '<div class="slots">' + SLOTN.map(([v, l]) => '<label><input type="checkbox" value="' + v + '"' + (on.includes(v) ? ' checked' : '') + '>' + esc(l) + '</label>').join('') + '</div>';
    function medRow(m) {
      m = m || {slots: ['morning']};
      const d = document.createElement('div'); d.className = 'medrow';
      d.innerHTML = '<div class="hrow"><input type="text" data-f="name" maxlength="80" placeholder="' + esc(T('Medicine name and strength, e.g. Metformin 500 mg')) + '"><button type="button" class="btn ghost small" data-rmrow aria-label="' + esc(T('Remove')) + '">✕</button></div>' +
        (m.unsure ? '<p class="note bad">' + esc(T('Hard to read: please check')) + '</p>' : '') + slotBoxes(m.slots || []) +
        '<div class="three"><select data-f="food"><option value="">' + esc(T('Food: any time')) + '</option><option value="before">' + esc(T('Before food')) + '</option><option value="after">' + esc(T('After food')) + '</option></select>' +
        '<input type="text" data-f="duration" maxlength="30" placeholder="' + esc(T('How long, e.g. 30 days')) + '">' +
        '<label class="sub">' + esc(T('Expiry (strip given)')) + '<input type="month" data-f="expiry"></label></div>' +
        '<input type="text" data-f="purpose" maxlength="60" placeholder="' + esc(T('What it is for, e.g. sugar (optional)')) + '">';
      d.querySelector('[data-f=name]').value = m.name || ''; d.querySelector('[data-f=food]').value = m.food || '';
      d.querySelector('[data-f=duration]').value = m.duration || ''; d.querySelector('[data-f=purpose]').value = m.purpose || '';
      return d;
    }
    function habitRow(h) {
      const d = document.createElement('div'); d.className = 'medrow';
      d.innerHTML = '<div class="hrow"><input type="text" data-f="name" maxlength="80" placeholder="' + esc(T('e.g. Walk 30 minutes, Less salt, Yoga')) + '"><button type="button" class="btn ghost small" data-rmrow aria-label="' + esc(T('Remove')) + '">✕</button></div>' + slotBoxes(['morning']);
      d.querySelector('[data-f=name]').value = h || '';
      return d;
    }
    function dateRow(x) {
      x = x || {};
      const d = document.createElement('div'); d.className = 'medrow';
      d.innerHTML = '<div class="hrow"><select data-f="kind">' + kindOpts(x.kind || 'followup') + '</select><button type="button" class="btn ghost small" data-rmrow aria-label="' + esc(T('Remove')) + '">✕</button></div>' +
        '<div class="two"><input type="date" data-f="date"><input type="time" data-f="time"></div>' +
        '<input type="text" data-f="note" maxlength="120" placeholder="' + esc(T('Note, e.g. fasting sugar, dose 2 of 5, bring reports')) + '">';
      d.querySelector('[data-f=date]').value = x.date || ''; d.querySelector('[data-f=time]').value = x.time || '09:00'; d.querySelector('[data-f=note]').value = x.note || '';
      return d;
    }
    const meds = $('#sf-s-meds'), habits = $('#sf-s-habits'), dates = $('#sf-s-dates');
    function resetForm() {
      meds.innerHTML = ''; meds.appendChild(medRow()); habits.innerHTML = ''; dates.innerHTML = '';
      $('#sf-s-doc').value = (CL.membership && CL.membership.name) || ''; $('#sf-s-note').value = ''; $('#sf-s-scanst').textContent = '';
      $('#sf-s-repbox').hidden = true; $('#sf-s-repwhat').innerHTML = kindOpts('bp'); $('#sf-s-repfrom').value = ymdOf(new Date());
    }
    $('#sf-patients').addEventListener('click', async (ev) => {
      const b = ev.target.closest('[data-send]'); if (!b) return;
      sendFor = await CL.patients.get(b.dataset.send); if (!sendFor) return;
      $('#sf-restore').hidden = true; $('#sf-s-name').textContent = sendFor.name || T('Patient');
      resetForm(); pstatus('');
      $('#sf-send').hidden = false; $('#sf-send').scrollIntoView({behavior: 'smooth', block: 'start'});
    });
    $('#sf-s-addrow').addEventListener('click', () => { if (meds.children.length < 20) { const r = medRow(); meds.appendChild(r); r.querySelector('input').focus(); } });
    $('#sf-s-addhabit').addEventListener('click', () => { if (habits.children.length < 10) { const r = habitRow(); habits.appendChild(r); r.querySelector('input').focus(); } });
    $('#sf-s-adddate').addEventListener('click', () => { if (dates.children.length < 30) dates.appendChild(dateRow({date: addDays(ymdOf(new Date()), 14)})); });
    $('#sf-s-repeat').addEventListener('click', () => { $('#sf-s-repbox').hidden = !$('#sf-s-repbox').hidden; });
    $('#sf-s-repgo').addEventListener('click', () => {
      const from = $('#sf-s-repfrom').value, every = Math.max(1, +$('#sf-s-repevery').value || 7), n = Math.min(30, Math.max(1, +$('#sf-s-repcount').value || 1));
      if (!/^\d{4}-\d{2}-\d{2}$/.test(from)) { pstatus(T('Choose the first date.'), true); return; }
      const unit = $('#sf-s-repunit').value;
      for (let i = 0; i < n && dates.children.length < 30; i++) dates.appendChild(dateRow({kind: $('#sf-s-repwhat').value, date: addUnit(from, i * every, unit), time: $('#sf-s-reptime').value || '09:00'}));
      $('#sf-s-repbox').hidden = true; pstatus('');
    });
    $('#sf-s-rabies').addEventListener('click', () => {
      // Post-exposure rabies vaccine (intramuscular): days 0, 3, 7, 14 and 28. Staff can change any date.
      const d0 = prompt(T('Date of the first dose (day 0), as YYYY-MM-DD:'), ymdOf(new Date())); if (!d0 || !/^\d{4}-\d{2}-\d{2}$/.test(d0.trim())) return;
      [0, 3, 7, 14, 28].forEach((n, i) => dates.appendChild(dateRow({kind: 'vaccine', date: addDays(d0.trim(), n), time: '10:00', note: T('Rabies vaccine dose {n} of 5 (day {day})', {n: i + 1, day: n})})));
    });
    $('#sf-s-yearly').addEventListener('click', () => {
      const d0 = prompt(T('Date of the next yearly check-up, as YYYY-MM-DD:'), addUnit(ymdOf(new Date()), 1, 'y')); if (!d0 || !/^\d{4}-\d{2}-\d{2}$/.test(d0.trim())) return;
      for (let i = 0; i < 5; i++) dates.appendChild(dateRow({kind: 'screening', date: addUnit(d0.trim(), i, 'y'), time: '09:00', note: T('Yearly health check-up: blood tests, BP, sugar, eyes')}));
    });
    $('#sf-send').addEventListener('click', (ev) => { const b = ev.target.closest('[data-rmrow]'); if (b) b.closest('.medrow').remove(); });
    $('#sf-s-close').addEventListener('click', () => { $('#sf-send').hidden = true; sendFor = null; });
    $('#sf-s-scan').addEventListener('change', async (ev) => {
      const f = ev.target.files && ev.target.files[0]; ev.target.value = ''; if (!f) return;
      const st = $('#sf-s-scanst'); st.classList.remove('bad'); st.textContent = T('Reading the prescription…');
      try {
        const r = await App.readRxForCare(f);
        if (r.meds.length) { meds.innerHTML = ''; r.meds.forEach((m) => meds.appendChild(medRow(m))); }
        r.habits.forEach((h) => habits.appendChild(habitRow(h)));
        r.dates.forEach((d) => dates.appendChild(dateRow(Object.assign({time: '09:00'}, d))));
        if (r.doctor) $('#sf-s-doc').value = r.doctor;
        if (r.note) $('#sf-s-note').value = r.note;
        st.textContent = T('Filled in: {m} medicines, {h} advice, {d} dates. Check each one against the prescription, add the expiry dates, then send.', {m: r.meds.length, h: r.habits.length, d: r.dates.length});
      } catch (e) { st.classList.add('bad'); st.textContent = friendly(e); }
    });
    const val = (row, f) => (row.querySelector('[data-f=' + f + ']') || {}).value || '';
    $('#sf-s-rx').addEventListener('submit', async (ev) => {
      ev.preventDefault(); if (!sendFor) return;
      const body = {
        meds: [...meds.children].map((r) => ({name: val(r, 'name').trim(), purpose: val(r, 'purpose').trim(), slots: [...r.querySelectorAll('.slots input:checked')].map((c) => c.value),
          food: val(r, 'food'), duration: val(r, 'duration').trim(), expiry: val(r, 'expiry')})).filter((m) => m.name),
        habits: [...habits.children].map((r) => ({name: val(r, 'name').trim(), slots: [...r.querySelectorAll('.slots input:checked')].map((c) => c.value)})).filter((h) => h.name),
        dates: [...dates.children].map((r) => ({kind: val(r, 'kind'), date: val(r, 'date'), time: val(r, 'time') || '09:00', note: val(r, 'note').trim()})).filter((d) => d.date),
        doctor: $('#sf-s-doc').value.trim(), note: $('#sf-s-note').value.trim()
      };
      if (!body.meds.length && !body.habits.length && !body.dates.length) { pstatus(T('Add at least one medicine, advice or date.'), true); return; }
      const past = body.dates.filter((d) => d.date < ymdOf(new Date()));
      if (past.length && !confirm(T('{n} dates are already in the past. Send anyway?', {n: past.length}))) return;
      const btn = ev.target.querySelector('button[type=submit]'); btn.disabled = true;
      try {
        const fresh = await CL.patients.get(sendFor.key);
        await CL.sendToPatient(fresh || sendFor, 'prescription', body);
        pstatus(T('Sent to {name}: {m} medicines, {h} advice, {d} dates. They check it on their phone and add it.', {name: sendFor.name, m: body.meds.length, h: body.habits.length, d: body.dates.length}));
        $('#sf-send').hidden = true; sendFor = null;
      } catch (e) { pstatus(friendly(e), true); }
      btn.disabled = false;
    });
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
