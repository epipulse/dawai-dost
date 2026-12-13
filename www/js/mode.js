/* Which app is showing: 'patient' (Dawai Dost) or 'staff' (Dawai Dost Care, hospitals and pharmacies).
   The build decides (www/js/build-config.js). Only the web version (tryable: true) lets visitors try staff mode. */
(function () {
  'use strict';
  const KEY = 'dd-try-mode';
  const build = window.DD_BUILD || {mode: 'patient', tryable: false};
  let mode = build.mode === 'staff' ? 'staff' : 'patient';
  if (build.tryable) {
    try { const t = localStorage.getItem(KEY); if (t === 'staff' || t === 'patient') mode = t; } catch (e) { /* storage blocked: use the build mode */ }
    const u = /[?&]mode=(staff|patient)\b/.exec(location.search); // for testing two modes side by side
    if (u) mode = u[1];
  }

  function apply() {
    document.body.classList.toggle('mode-staff', mode === 'staff');
    document.body.classList.toggle('mode-patient', mode !== 'staff');
    const b = document.querySelector('.brand b');
    if (b) b.textContent = mode === 'staff' ? 'Dawai Dost Care' : 'Dawai Dost';
    document.title = mode === 'staff' ? 'Dawai Dost Care' : 'Dawai Dost';
    const t = document.getElementById('trymode');
    if (t) {
      t.hidden = !build.tryable;
      t.textContent = mode === 'staff' ? 'Back to the patient app' : 'Try the hospital / pharmacy app (demo)';
    }
  }

  function setTryMode(m) {
    if (!build.tryable) return;
    try { localStorage.setItem(KEY, m); } catch (e) { /* ignore */ }
    location.reload();
  }

  window.DDMode = {
    get mode() { return mode; },
    get isStaff() { return mode === 'staff'; },
    get tryable() { return !!build.tryable; },
    setTryMode
  };
  document.addEventListener('DOMContentLoaded', () => {
    apply();
    const t = document.getElementById('trymode');
    if (t) t.addEventListener('click', () => setTryMode(mode === 'staff' ? 'patient' : 'staff'));
  });
})();
