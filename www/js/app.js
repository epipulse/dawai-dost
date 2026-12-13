/* Dawai Dost app logic. Ported from the Claude artifact; device features come from js/platform.js. */
(function () {
'use strict';
const Platform = window.Platform;
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const SLOTS = [['morning','Morning'],['afternoon','Afternoon'],['night','Night']];
const SLOT_ICON = {
  morning: '<svg class="si" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#C98A12" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="14" r="4"/><path d="M12 4v3M4.9 9.9l2.1 2.1M19.1 9.9L17 12M2 18h20"/></svg>',
  afternoon: '<svg class="si" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#E0A100" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4.5"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"/></svg>',
  night: '<svg class="si" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#5B6BC0" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg>'
};
const slotLabel = (s) => (SLOTS.find((x) => x[0] === s) || ['', s])[1];
const DEF_TIMES = {morning: '08:00', afternoon: '14:00', night: '21:00'};
const FREQ = {OD: 'once a day', BD: 'twice a day', TDS: 'three times a day', QID: 'four times a day', HS: 'at bedtime', SOS: 'only when needed'};
const FREQ_SLOTS = {OD: ['morning'], BD: ['morning', 'night'], TDS: ['morning', 'afternoon', 'night'], QID: ['morning', 'afternoon', 'night'], HS: ['night'], SOS: []};
const DEMO = [
  {name: 'Kamla ji', meds: [
    {name: 'Amlodipine 5 mg', purpose: 'Blood pressure', slots: ['morning'], freq: 'OD', food: 'after'},
    {name: 'Metformin 500 mg', purpose: 'Diabetes', slots: ['morning', 'night'], freq: 'BD', food: 'after'},
    {name: 'Aspirin 75 mg', purpose: 'Heart', slots: ['morning'], freq: 'OD', food: 'after'},
    {name: 'Atorvastatin 10 mg', purpose: 'Cholesterol', slots: ['night'], freq: 'HS', food: ''}]},
  {name: 'Ramesh ji', meds: [
    {name: 'Levothyroxine 50 mcg', purpose: 'Thyroid', slots: ['morning'], freq: 'OD', food: 'before'},
    {name: 'Telmisartan 40 mg', purpose: 'Blood pressure', slots: ['morning'], freq: 'OD', food: 'after'},
    {name: 'Pantoprazole 40 mg', purpose: 'Acidity', slots: ['morning'], freq: 'OD', food: 'before'}]}
];
const pad = (n) => String(n).padStart(2, '0');
const dstr = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const today = () => dstr(new Date());
const nowHM = () => new Date().toLocaleTimeString('en-IN', {hour: 'numeric', minute: '2-digit'});
const slotNow = () => { const h = new Date().getHours(); return h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'night'; };
const newId = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
const foodText = (m) => m.food === 'before' ? 'before food' : m.food === 'after' ? 'after food' : '';
const freqText = (m) => FREQ[m.freq] ? m.freq + ' · ' + FREQ[m.freq] : '';

let st = {voice: true, active: 'p1', people: [{id: 'p1', name: 'Person 1', meds: [], times: {...DEF_TIMES}}], days: {}};
const sample = Platform.sample;

/* ---------- people and logs ---------- */
const P = () => st.people.find((p) => p.id === st.active) || st.people[0];
const personById = (id) => st.people.find((p) => p.id === id);
function dayLog(pid, date) {
  date = date || today();
  st.days[date] = st.days[date] || {};
  const d = st.days[date][pid] = st.days[date][pid] || {};
  d.taken = d.taken || {}; d.reminded = d.reminded || {};
  return d;
}
function pruneDays() { const keep = new Set([...Array(31)].map((_, i) => { const d = new Date(); d.setDate(d.getDate() - i); return dstr(d); })); for (const k of Object.keys(st.days)) if (!keep.has(k)) delete st.days[k]; }
function counts(p, date) {
  const lg = (st.days[date || today()] || {})[p.id] || {taken: {}};
  let total = 0, done = 0;
  for (const m of p.meds) for (const s of m.slots) { total++; if (lg.taken && lg.taken[m.id + '|' + s]) done++; }
  return {total, done};
}

/* ---------- saving (on this device) ---------- */
const K_PEOPLE = 'dawai-people', K_LOG = 'dawai-daylog';
let chain = Promise.resolve();
function save(which) {
  chain = chain.then(async () => {
    try {
      if (which === 'people') {
        await Platform.store.set(K_PEOPLE, {voice: st.voice, active: st.active, people: st.people});
        Platform.scheduleReminders(st.people, DEF_TIMES);
      } else { pruneDays(); await Platform.store.set(K_LOG, {days: st.days}); }
    } catch (e) { $('#savenote').textContent = 'Could not save just now. Your changes stay on this screen.'; }
  });
}

/* ---------- voice ---------- */
const speak = (text) => Platform.speak(text);
const stopTalk = () => Platform.stopSpeaking();
function say(text) { if (st.voice) speak(text); }
const HELP = 'Welcome to Dawai Dost. First, tap the name of the person at the top. Then add their prescription as a photo or a PDF. Before taking a tablet, tap Scan a medicine and photograph the strip. I will tell you what it is and whether it was already taken today. Each person has their own medicine log further down the page.';

/* ---------- rendering ---------- */
function renderPeople() {
  $('#chips').innerHTML = st.people.map((p) => {
    const c = counts(p);
    return '<button type="button" class="chip" data-pid="' + esc(p.id) + '" aria-pressed="' + (p.id === st.active) + '"><span class="av">' + esc((p.name || '?').trim().charAt(0).toUpperCase()) + '</span><span><b>' + esc(p.name) + '</b><small>' + (c.total ? c.done + ' of ' + c.total + ' today' : 'No medicines yet') + '</small></span></button>';
  }).join('') + '<button type="button" class="chip add" id="addchip">+ Add person</button>';
  $('#demo').hidden = !(st.people.length === 1 && !st.people[0].meds.length);
}
function renderHeader() {
  const p = P();
  $('#hello').textContent = 'Now showing: ' + p.name;
  for (const el of $$('.pname')) el.textContent = p.name;
  $('#vguide').setAttribute('aria-pressed', st.voice);
  $('#vguide').textContent = st.voice ? 'Voice guide on' : 'Voice guide off';
  if (document.activeElement !== $('#pname')) $('#pname').value = p.name;
  for (const i of $$('#times input')) if (document.activeElement !== i) i.value = (p.times || {})[i.dataset.slot] || DEF_TIMES[i.dataset.slot];
  $('#delperson').hidden = st.people.length < 2;
}
function renderToday() {
  const p = P(), lg = dayLog(p.id);
  let html = '';
  for (const [slot, label] of SLOTS) {
    const ms = p.meds.filter((m) => m.slots.includes(slot));
    if (!ms.length) continue;
    html += '<div class="slot"><h3>' + SLOT_ICON[slot] + label + ' · ' + esc((p.times || {})[slot] || DEF_TIMES[slot]) + '</h3>';
    for (const m of ms) {
      const key = m.id + '|' + slot, t = lg.taken[key];
      html += '<div class="dose"><div class="t"><b>' + esc(m.purpose || m.name) + '</b><span>' + esc(m.name) + (m.freq ? ' · ' + esc(freqText(m)) : '') + (m.food ? ' · ' + esc(foodText(m)) : '') + '</span></div>' +
        '<button type="button" class="tick' + (t ? ' on' : '') + '" data-key="' + esc(key) + '">' + (t ? '✓ Taken ' + esc(t) : 'Mark taken') + '</button></div>';
    }
    html += '</div>';
  }
  const sos = p.meds.filter((m) => !m.slots.length);
  if (sos.length) html += '<div class="slot"><h3>Only when needed (SOS)</h3>' + sos.map((m) => '<div class="dose"><div class="t"><b>' + esc(m.purpose || m.name) + '</b><span>' + esc(m.name) + '</span></div></div>').join('') + '</div>';
  $('#doses').innerHTML = html || '<p class="empty">No medicines yet for ' + esc(p.name) + ': add a prescription or a medicine below.</p>';
  const c = counts(p);
  $('#count').textContent = c.done + ' / ' + c.total;
  $('#barfill').style.width = c.total ? (100 * c.done / c.total) + '%' : '0';
}
function renderHistory() {
  const p = P(); let html = '';
  for (let i = 0; i < 7; i++) {
    const d = new Date(); d.setDate(d.getDate() - i);
    const key = dstr(d), lg = (st.days[key] || {})[p.id];
    const label = i === 0 ? 'Today' : i === 1 ? 'Yesterday' : d.toLocaleDateString('en-IN', {weekday: 'short', day: 'numeric', month: 'short'});
    if (!lg || !Object.keys(lg.taken || {}).length) { if (i < 3 || lg) html += '<div class="day"><div class="dh">' + label + '<span class="' + (i === 0 ? '' : 'badc') + '">' + (i === 0 ? 'Nothing ticked yet' : 'No doses ticked') + '</span></div></div>'; continue; }
    const c = counts(p, key);
    let items = '';
    for (const m of p.meds) for (const s of m.slots) {
      const t = lg.taken[m.id + '|' + s];
      if (t) items += '<li>' + esc(m.purpose || m.name) + ' (' + slotLabel(s) + '): taken at ' + esc(t) + '</li>';
      else if (i > 0) items += '<li class="miss">' + esc(m.purpose || m.name) + ' (' + slotLabel(s) + '): missed</li>';
    }
    html += '<div class="day"><div class="dh">' + label + '<span class="' + (c.done >= c.total ? 'okc' : i > 0 ? 'badc' : '') + '">' + c.done + ' of ' + c.total + ' taken</span></div><ul>' + items + '</ul></div>';
  }
  $('#days').innerHTML = html;
}
function renderMeds() {
  const p = P();
  $('#medlist').innerHTML = p.meds.map((m) =>
    '<div class="med"><div class="t"><b>' + esc(m.name) + '</b><span>' + (m.freq ? '<span class="pill">' + esc(m.freq) + '</span>' : '') + esc(m.purpose || '') + ' · ' + (m.slots.length ? m.slots.map(slotLabel).join(', ') : 'only when needed') + (m.food ? ' · ' + esc(foodText(m)) : '') + '</span></div>' +
    '<button type="button" class="del" data-id="' + esc(m.id) + '" aria-label="Remove ' + esc(m.name) + '">Remove</button></div>').join('') ||
    '<p class="empty">No medicines yet.</p>';
}
const renderHooks = [];
function renderAll() { renderPeople(); renderHeader(); renderToday(); renderHistory(); renderMeds(); renderHooks.forEach((f) => { try { f(); } catch (e) { console.error(e); } }); }

/* ---------- read aloud for people who cannot read ---------- */
function doseWords(m) { return (m.purpose ? m.purpose + ' tablet' : m.name) + (m.food ? ', ' + foodText(m) : ''); }
function todayWords(p) {
  const lg = dayLog(p.id), c = counts(p);
  if (!p.meds.length) return p.name + ' has no medicines yet. Add the doctor\'s prescription with the prescription button.';
  let t = 'Today for ' + p.name + '. ' + c.done + ' of ' + c.total + ' medicines are taken. ';
  for (const [slot, label] of SLOTS) {
    const ms = p.meds.filter((m) => m.slots.includes(slot)); if (!ms.length) continue;
    t += label + ', at ' + ((p.times || {})[slot] || DEF_TIMES[slot]) + ': ' + ms.map((m) => doseWords(m) + ', ' + (lg.taken[m.id + '|' + slot] ? 'taken at ' + lg.taken[m.id + '|' + slot] : 'not taken yet')).join('. ') + '. ';
  }
  return t + 'To mark a tablet as taken, tap the button on the right side of that tablet.';
}
function historyWords(p) {
  let t = 'Medicine log for ' + p.name + '. ';
  for (let i = 1; i <= 3; i++) {
    const d = new Date(); d.setDate(d.getDate() - i);
    const c = counts(p, dstr(d)), lg = (st.days[dstr(d)] || {})[p.id];
    t += (i === 1 ? 'Yesterday' : d.toLocaleDateString('en-IN', {weekday: 'long'})) + ': ' + (lg && Object.keys(lg.taken || {}).length ? c.done + ' of ' + c.total + ' taken. ' : 'no doses were marked. ');
  }
  return t;
}
const HEAR = {
  people: () => 'There ' + (st.people.length === 1 ? 'is 1 person' : 'are ' + st.people.length + ' people') + ': ' + st.people.map((x) => x.name).join(', ') + '. Now showing ' + P().name + '. Tap a name to choose a person. The plus button adds a new person.',
  scan: () => 'This is the big camera button. Before taking any tablet, tap it and take a photo of the tablet strip. I will tell you what the medicine is, and if ' + P().name + ' already took it today.',
  rx: () => 'Use this button for the doctor\'s prescription. Take a photo of the prescription paper, or choose a PDF. I will read the medicines and set the morning, afternoon and night times for ' + P().name + '.',
  today: () => todayWords(P()),
  history: () => historyWords(P()),
  ask: () => 'Here you can ask a question about ' + P().name + '\'s medicines. Tap the microphone button and speak, or type your question, then tap Ask. I will answer out loud.',
  meds: () => { const p = P(); return p.meds.length ? p.name + ' takes ' + p.meds.length + ' medicines. ' + p.meds.map((m) => doseWords(m) + ', ' + (m.slots.length ? m.slots.map(slotLabel).join(' and ') : 'only when needed')).join('. ') + '.' : p.name + ' has no medicines yet.'; },
  remind: () => $('#remindh').textContent + '. ' + $$('#remindlist li').map((li) => li.textContent).join('. ') + '. Tap the green button when the tablets are taken.'
};
document.addEventListener('click', (e) => {
  const b = e.target.closest('.hear'); if (!b) return;
  const f = HEAR[b.dataset.hear]; if (!f) return;
  for (const x of $$('.hear.on')) x.classList.remove('on');
  b.classList.add('on');
  speak(f()).finally(() => b.classList.remove('on'));
});
$('#welcome').addEventListener('click', () => {
  const p = P(), c = counts(p);
  speak(HELP + ' Right now I am showing ' + p.name + '. ' + (c.total ? c.done + ' of ' + c.total + ' medicines are taken today. ' : '') + 'Every part of the app has a speaker button. Tap it to hear that part.');
});

/* ---------- choosing and managing people ---------- */
$('#chips').addEventListener('click', (e) => {
  if (e.target.closest('#addchip')) { $('#addperson').hidden = false; $('#newname').focus(); say('Type the new person\'s name, then tap Add person.'); return; }
  const b = e.target.closest('.chip'); if (!b) return;
  st.active = b.dataset.pid; delPending = false; $('#result').hidden = true; $('#rxresult').hidden = true; $('#answer').hidden = true;
  renderAll(); save('people');
  const p = P(), c = counts(p);
  say('Now showing ' + p.name + '. ' + (c.total ? c.done + ' of ' + c.total + ' medicines taken today.' : 'No medicines added yet.'));
});
$('#addperson').addEventListener('submit', (e) => {
  e.preventDefault();
  const name = $('#newname').value.trim(); if (!name) return;
  const p = {id: newId('p'), name, meds: [], times: {...DEF_TIMES}};
  st.people.push(p); st.active = p.id; $('#newname').value = ''; $('#addperson').hidden = true;
  renderAll(); save('people');
  say(name + ' has been added. Now add ' + name + '\'s prescription or medicines.');
});
$('#savename').addEventListener('click', () => {
  const v = $('#pname').value.trim(); if (!v) return;
  P().name = v; renderAll(); save('people'); say('Name saved as ' + v + '.');
});
let delPending = false;
$('#delperson').addEventListener('click', () => {
  if (st.people.length < 2) return;
  const p = P();
  if (!delPending) { delPending = true; $('#delperson').textContent = 'Tap again to remove ' + p.name + ' and their log'; say('Tap again to remove ' + p.name + '.'); return; }
  delPending = false; $('#delperson').textContent = 'Remove this person';
  st.people = st.people.filter((x) => x.id !== p.id);
  for (const k of Object.keys(st.days)) delete st.days[k][p.id];
  st.active = st.people[0].id;
  renderAll(); save('people'); save('log');
  say(p.name + ' has been removed. Now showing ' + P().name + '.');
});
$('#loaddemo').addEventListener('click', () => {
  st.people = DEMO.map((d, i) => ({id: 'p' + (i + 1) + Date.now().toString(36), name: d.name, times: {...DEF_TIMES}, meds: d.meds.map((m) => ({...m, slots: [...m.slots], id: newId('m')}))}));
  st.active = st.people[0].id;
  renderAll(); save('people');
  say('Demo family loaded: Kamla ji and Ramesh ji. Tap a name to see their medicines.');
});

/* ---------- today ticks ---------- */
$('#doses').addEventListener('click', (e) => {
  const b = e.target.closest('.tick'); if (!b) return;
  const p = P(), lg = dayLog(p.id), k = b.dataset.key, m = p.meds.find((x) => x.id === k.split('|')[0]);
  const what = m ? (m.purpose ? m.purpose + ' medicine' : m.name) : 'Medicine';
  if (lg.taken[k]) { delete lg.taken[k]; say(what + ' unmarked for ' + p.name + '.'); }
  else { lg.taken[k] = nowHM(); const c = counts(p); say(what + ' marked as taken for ' + p.name + ' at ' + lg.taken[k] + '. ' + c.done + ' of ' + c.total + ' done today.'); }
  renderAll(); save('log');
});

/* ---------- medicines ---------- */
function addMed(name, purpose, slots, extra) {
  P().meds.push({id: newId('m'), name: name.trim(), purpose: (purpose || '').trim(), slots: slots.length ? slots : ['morning'], ...(extra || {})});
  renderAll(); save('people');
}
$('#addform').addEventListener('submit', (e) => {
  e.preventDefault();
  const name = $('#mname').value; if (!name.trim()) return;
  const slots = $$('#addform .slots input:checked').map((i) => i.value);
  addMed(name, $('#mpurp').value, slots);
  say(name.trim() + ' added for ' + P().name + ', ' + (slots.length ? slots : ['morning']).map(slotLabel).join(' and ') + '.');
  $('#mname').value = ''; $('#mpurp').value = '';
});
$('#medlist').addEventListener('click', (e) => {
  const b = e.target.closest('.del'); if (!b) return;
  const p = P(), m = p.meds.find((x) => x.id === b.dataset.id);
  p.meds = p.meds.filter((x) => x.id !== b.dataset.id);
  renderAll(); save('people');
  if (m) say(m.name + ' removed from ' + p.name + '\'s list.');
});
for (const i of $$('#times input')) i.addEventListener('change', () => {
  if (!/^\d{2}:\d{2}$/.test(i.value)) return;
  const p = P(); p.times = p.times || {...DEF_TIMES}; p.times[i.dataset.slot] = i.value;
  renderToday(); save('people');
  say(slotLabel(i.dataset.slot) + ' reminder for ' + p.name + ' set to ' + i.value + '.');
});

/* ---------- AI helpers ---------- */
const medsForAI = () => JSON.stringify(P().meds.map((m) => ({id: m.id, name: m.name, for: m.purpose, when: m.slots, frequency: m.freq || null, food: m.food || null})));
function aiError(e) {
  const code = e && e.code;
  if (code === 'not_configured') return 'AI is not set up yet. Tap “AI settings” at the top to choose one.';
  if (code === 'not_granted') return 'The AI server did not accept this app. Check the app token in AI settings.';
  if (code === 'bad_key') return 'The API key was not accepted. Copy it again from the key page (tap Show to check it), then tap Test the AI.';
  if (code === 'offline') return (e.message || 'Could not reach the AI.') + ' Check the internet or Wi-Fi, and that the laptop or server is on.';
  if (code === 'rate_limited') return 'Too many requests right now. Please wait a minute and try again.';
  if (code === 'bad_reply') return 'The AI gave an unclear answer. Please try again with a clearer photo.';
  return 'Something went wrong. Please try again with a clearer photo.';
}
const aiReady = () => Platform.aiMode !== 'none';
const SETUP_MSG = 'AI is not set up yet. Tap “AI settings” at the top to choose a local AI, a server, or a key.';
async function shrink(file) {
  try {
    const url = URL.createObjectURL(file), img = new Image();
    await new Promise((ok, bad) => { img.onload = ok; img.onerror = bad; img.src = url; });
    const s = Math.min(1, 1400 / Math.max(img.width, img.height));
    const c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    URL.revokeObjectURL(url);
    return await new Promise((r) => c.toBlob((b) => r(b || file), 'image/jpeg', 0.85));
  } catch (e) { return file; }
}
let pdfErr = 'This file could not be opened. Please use a photo (JPG or PNG) or a PDF.';
function pdfLib() {
  const lib = window.pdfjsLib;
  if (lib && !lib.GlobalWorkerOptions.workerSrc) lib.GlobalWorkerOptions.workerSrc = 'vendor/pdfjs/pdf.worker.min.js';
  return lib;
}
async function toImages(file) {
  const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name || '');
  if (!isPdf) return [await shrink(file)];
  try {
    const lib = pdfLib(); if (!lib) throw new Error('PDF reader missing');
    const doc = await lib.getDocument({data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false}).promise;
    const out = [];
    for (let i = 1; i <= Math.min(3, doc.numPages); i++) {
      const page = await doc.getPage(i);
      const v1 = page.getViewport({scale: 1});
      const vp = page.getViewport({scale: Math.min(3, 1600 / Math.max(v1.width, v1.height))});
      const c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
      await page.render({canvasContext: g, viewport: vp}).promise;
      out.push(await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.88)));
    }
    return out.filter(Boolean);
  } catch (e) {
    pdfErr = (e && e.name === 'PasswordException') ? 'This PDF is password-protected. Please upload an unlocked PDF or a photo.' : 'This PDF could not be opened. Please try a photo instead.';
    return [];
  }
}

/* ---------- scan a strip ---------- */
$('#photo').addEventListener('click', () => say('Scanning for ' + P().name + '. Hold the side of the strip with the name in front of the camera, and take a photo.'));
for (const inp of [$('#photo'), $('#photofile')]) inp.addEventListener('change', onScanFile);
async function onScanFile(e) {
  const file = e.target.files && e.target.files[0]; if (!file) return;
  e.target.value = '';
  const p = P(), box = $('#result'); box.hidden = false;
  box.innerHTML = '<p><span class="spin" aria-hidden="true"></span> Opening the file…</p>';
  const imgs = await toImages(file);
  if (!imgs.length) { box.innerHTML = '<p class="flag caution">' + esc(pdfErr) + '</p>'; say(pdfErr); return; }
  const src = URL.createObjectURL(imgs[0]);
  if (!aiReady()) { box.innerHTML = '<div class="shot"><img alt="Your photo of the medicine" src="' + src + '"><p class="flag caution">' + esc(SETUP_MSG) + '</p></div>'; say(SETUP_MSG); return; }
  box.innerHTML = '<div class="shot"><img alt="Your photo of the medicine" src="' + src + '"><p><span class="spin" aria-hidden="true"></span> Reading the label…</p></div>';
  say('Reading the label. Please wait.');
  const prompt = 'You are Dawai Dost, a careful medicine helper for an elderly person in India. Look at the photo of a medicine strip, box or bottle.\n' +
    'Today is ' + today() + '. The person\'s current medicine list (JSON): ' + medsForAI() + '\n' +
    'Reply with ONLY a JSON object with these keys:\n' +
    '"readable": true or false (false if you cannot read the medicine name),\n' +
    '"name": the medicine name and strength as printed (generic name if visible),\n' +
    '"purpose": 2-5 words in very simple English saying what it is for (like "Blood pressure"),\n' +
    '"headline": one short sentence in very simple English telling them what this medicine is,\n' +
    '"usual_use": one short sentence in very simple English on how it is commonly taken, ending with: follow your doctor\'s prescription,\n' +
    '"match_id": the id from the list if it is the same medicine (same active ingredient), else null,\n' +
    '"risk": "none", "caution" or "danger" for taking it together with the OTHER medicines on the list,\n' +
    '"risk_with": the name of the list medicine it clashes with, or null,\n' +
    '"risk_reason": 1-2 short sentences in very simple English explaining the risk, or "",\n' +
    '"expired": true only if an expiry date is clearly visible and before today, else false.\n' +
    'Rules: words a 75-year-old understands. Use "danger" only for well-known serious interactions or the same drug twice under another name. Never tell them to stop or change a prescribed medicine; if there is any risk, tell them to ask their doctor or pharmacist before taking it.';
  try { showScan(await sample.json(prompt, {images: imgs}), src, p.id); }
  catch (err) { box.innerHTML = '<p class="flag caution">' + esc(aiError(err)) + '</p>'; say(aiError(err)); }
}

function showScan(r, src, pid) {
  const box = $('#result'), p = personById(pid) || P();
  if (!r || !r.readable) {
    box.innerHTML = '<div class="shot"><img alt="" src="' + src + '"><p class="flag caution"><span class="h">The name is not clear</span>Try again in good light, with the name facing the camera.</p></div>';
    speak('I could not read the name. Please try again in good light.');
    return;
  }
  const m = p.meds.find((x) => x.id === r.match_id);
  let html = '<div class="shot"><img alt="" src="' + src + '"><div class="ans" style="flex:1"><span class="big">' + esc(r.headline) + '</span><span class="sub">' + esc(r.name) + ' · for ' + esc(p.name) + '</span></div></div>';
  html += '<p>' + esc(r.usual_use) + '</p>';
  const lines = [r.headline];
  if (r.expired) { html += '<div class="flag danger"><span class="h">This medicine has expired. Do not take it.</span><span>The expiry date on the strip has passed.</span></div>'; lines.push('This medicine has expired. Do not take it.'); }
  if (m && m.freq) {
    const when = m.slots.length ? m.slots.map(slotLabel).join(' and ') : '';
    const msg = 'The doctor wrote ' + m.freq + ' for ' + p.name + ': ' + (FREQ[m.freq] || '') + (when ? ' (' + when + ')' : '') + (m.food ? ', ' + foodText(m) : '') + '.';
    html += '<div class="flag good"><span class="h">' + esc(msg) + '</span><span>From the prescription</span></div>'; lines.push(msg);
  }
  if (m && !m.slots.length) { html += '<div class="flag caution"><span class="h">Take this only when needed.</span></div>'; lines.push('Take this only when needed.'); }
  else if (m) {
    const slot = m.slots.includes(slotNow()) ? slotNow() : m.slots[0];
    const t = dayLog(p.id).taken[m.id + '|' + slot];
    if (t) { const msg = p.name + ' already took this today at ' + t + '. Do not take it again.'; html += '<div class="flag taken"><span class="h">' + esc(msg) + '</span></div>'; lines.push(msg); }
    else { const msg = 'This is on ' + p.name + '\'s list, and this dose is still due.'; html += '<div class="flag good"><span class="h">' + esc(msg) + '</span><button type="button" class="btn small" id="marknow" data-key="' + esc(m.id + '|' + slot) + '">✓ Mark taken now</button></div>'; lines.push(msg); }
  } else if (r.risk === 'none' || !r.risk) {
    html += '<div class="flag caution"><span class="h">This medicine is not on ' + esc(p.name) + '\'s list.</span><span>If the doctor prescribed it, add it to the list.</span><button type="button" class="btn ghost small" id="addscan">+ Add to ' + esc(p.name) + '\'s list</button></div>';
    lines.push('This medicine is not on ' + p.name + '\'s list.');
  }
  if (r.risk === 'danger' || r.risk === 'caution') {
    const head = r.risk === 'danger' ? 'Stop! Do not take this tablet now' : 'Be careful';
    html += '<div class="flag ' + r.risk + '"><span class="h">' + head + '</span><span>' + esc(r.risk_reason) + '</span><span>Ask your doctor or pharmacist first.</span></div>';
    lines.push(head + '. ' + (r.risk_reason || '') + ' Ask your doctor or pharmacist first.');
  }
  html += '<button type="button" class="btn ghost" id="listen">Listen again</button>';
  box.innerHTML = html;
  const text = lines.join(' ');
  if ($('#listen')) $('#listen').addEventListener('click', () => speak(text));
  if ($('#marknow')) $('#marknow').addEventListener('click', (ev) => { const lg = dayLog(p.id); lg.taken[ev.currentTarget.dataset.key] = nowHM(); renderAll(); save('log'); ev.currentTarget.textContent = '✓ Done'; ev.currentTarget.disabled = true; say('Marked as taken for ' + p.name + ' at ' + nowHM() + '.'); });
  if ($('#addscan')) $('#addscan').addEventListener('click', (ev) => { addMed(r.name, r.purpose, [slotNow()]); ev.currentTarget.textContent = '✓ Added'; ev.currentTarget.disabled = true; say(r.name + ' added to ' + p.name + '\'s list.'); });
  speak(text);
}

/* ---------- prescription ---------- */
let rxFound = [];
$('#rxphoto').addEventListener('click', () => say('Prescription for ' + P().name + '. Keep it flat in good light and photograph all of it, or choose a PDF.'));
for (const inp of [$('#rxphoto'), $('#rxfile')]) inp.addEventListener('change', onRxFile);
async function onRxFile(e) {
  const file = e.target.files && e.target.files[0]; if (!file) return;
  e.target.value = '';
  const p = P(), box = $('#rxresult'); box.hidden = false;
  box.innerHTML = '<p><span class="spin" aria-hidden="true"></span> Opening the file…</p>';
  const imgs = await toImages(file);
  if (!imgs.length) { box.innerHTML = '<p class="flag caution">' + esc(pdfErr) + '</p>'; say(pdfErr); return; }
  if (!aiReady()) { box.innerHTML = '<p class="flag caution">' + esc(SETUP_MSG) + '</p>'; say(SETUP_MSG); return; }
  box.innerHTML = '<p><span class="spin" aria-hidden="true"></span> Reading the prescription…</p>';
  say('Reading the prescription. Please wait.');
  const prompt = 'You read doctors\' prescriptions from India for an elderly patient\'s medicine helper app. Read every medicine on this prescription, including handwriting. There may be several page images.\n' +
    'Reply with ONLY a JSON object: {"readable": true/false, "doctor": "doctor name or \'\'", "meds": [ {"name": "medicine name and strength", "purpose": "2-5 words in very simple English saying what it is usually for, or \'\'", "freq": one of "OD","BD","TDS","QID","HS","SOS","OTHER", "slots": a list using only "morning","afternoon","night" matching the timing written (OD with no time = ["morning"]; BD = ["morning","night"]; TDS = ["morning","afternoon","night"]; HS = ["night"]; SOS = []; 1-0-1 means morning and night; 1-1-1 all three; 0-0-1 night), "food": "before", "after" or "", "duration": "like 5 days or \'\'", "unsure": true if any part was hard to read} ] }.\n' +
    'Copy what is written; do not guess medicines that are not there. If it is not a prescription or cannot be read, set readable false and meds [].';
  try {
    const r = await sample.json(prompt, {images: imgs});
    rxFound = (r && r.readable && Array.isArray(r.meds) ? r.meds : []).filter((x) => x && x.name).map((x) => {
      const f = String(x.freq || '').toUpperCase();
      const sl = Array.isArray(x.slots) ? x.slots.filter((s) => FREQ_SLOTS.TDS.includes(s)) : [];
      return {name: String(x.name), purpose: String(x.purpose || ''), freq: FREQ[f] ? f : '', slots: f === 'SOS' ? [] : (sl.length ? sl : (FREQ_SLOTS[f] || ['morning'])), food: x.food === 'before' || x.food === 'after' ? x.food : '', duration: String(x.duration || ''), unsure: !!x.unsure};
    });
    if (!rxFound.length) { box.innerHTML = '<p class="flag caution"><span class="h">The prescription could not be read</span>Try a brighter, straight photo.</p>'; say('The prescription could not be read. Please try a brighter photo.'); return; }
    box.innerHTML = '<p class="sub">For ' + esc(p.name) + '. Check each one against the prescription before adding:</p>' +
      rxFound.map((x, i) => '<label class="rxi"><input type="checkbox" checked data-i="' + i + '"><div><b>' + esc(x.name) + '</b>' +
        '<span>' + (x.freq ? '<span class="pill">' + esc(x.freq) + '</span>' + esc(FREQ[x.freq]) : 'timing not clear') + (x.slots.length ? ' · ' + x.slots.map(slotLabel).join(', ') : '') + (x.food ? ' · ' + esc(foodText(x)) : '') + (x.duration ? ' · ' + esc(x.duration) : '') + '</span>' +
        (x.unsure ? '<span style="color:var(--red)">Hard to read: please check</span>' : '') + '</div></label>').join('') +
      '<button class="btn" type="button" id="rxadd">Add selected to ' + esc(p.name) + '\'s list</button>';
    say('I found ' + rxFound.length + ' medicines for ' + p.name + '. Check them against the prescription, then tap Add selected.');
    $('#rxadd').addEventListener('click', (ev) => {
      const pick = $$('#rxresult .rxi input:checked').map((c) => rxFound[+c.dataset.i]);
      for (const x of pick) {
        const same = p.meds.find((m) => m.name.toLowerCase() === x.name.toLowerCase());
        if (same) Object.assign(same, {freq: x.freq, slots: x.slots, food: x.food, purpose: same.purpose || x.purpose});
        else p.meds.push({id: newId('m'), name: x.name, purpose: x.purpose, slots: x.slots, freq: x.freq, food: x.food});
      }
      renderAll(); save('people');
      ev.currentTarget.textContent = '✓ ' + pick.length + ' added'; ev.currentTarget.disabled = true;
      say(pick.length + ' medicines added to ' + p.name + '\'s list. Reminders are set.');
    });
  } catch (err) { box.innerHTML = '<p class="flag caution">' + esc(aiError(err)) + '</p>'; say(aiError(err)); }
}

/* ---------- reminders (in-app while open; Android also gets real notifications) ---------- */
let rem = null, snoozeUntil = 0;
const dueDoses = (p, slot) => p.meds.filter((m) => m.slots.includes(slot) && !dayLog(p.id).taken[m.id + '|' + slot]);
function showReminder(p, slot, test) {
  let due = dueDoses(p, slot);
  if (!due.length && test) due = p.meds.filter((m) => m.slots.includes(slot));
  if (!due.length) { if (test) { $('#remind').hidden = false; $('#remindh').textContent = 'No medicines for ' + p.name + ' at this time'; $('#remindlist').innerHTML = ''; rem = null; say('No medicines for ' + p.name + ' at this time.'); } return; }
  rem = {pid: p.id, slot};
  $('#remindh').textContent = 'Medicine time for ' + p.name + ' · ' + slotLabel(slot);
  $('#remindlist').innerHTML = due.map((m) => '<li>' + esc(m.purpose || m.name) + ' <span class="sub">(' + esc(m.name) + (m.food ? ', ' + esc(foodText(m)) : '') + ')</span></li>').join('');
  $('#remind').hidden = false;
  $('#remind').scrollIntoView({behavior: 'smooth', block: 'start'});
  const line = p.name + ', it is time for your ' + slotLabel(slot).toLowerCase() + ' medicine: ' + due.map((m) => (m.purpose || m.name) + (m.food ? ', ' + foodText(m) : '')).join('; ') + '.';
  speak(line); Platform.notify('Medicine time for ' + p.name, line);
}
function checkReminders() {
  if (Date.now() < snoozeUntil || !$('#remind').hidden) return;
  const d = new Date(), mins = d.getHours() * 60 + d.getMinutes();
  for (const p of st.people) for (const [slot] of SLOTS) {
    const [h, mi] = String((p.times || {})[slot] || DEF_TIMES[slot]).split(':').map(Number);
    const at = h * 60 + mi, lg = dayLog(p.id);
    if (mins >= at && mins < at + 90 && !lg.reminded[slot] && dueDoses(p, slot).length) { lg.reminded[slot] = true; save('log'); showReminder(p, slot); return; }
  }
}
$('#remdone').addEventListener('click', () => {
  if (rem) { const p = personById(rem.pid); if (p) { const lg = dayLog(p.id), t = nowHM(); for (const m of dueDoses(p, rem.slot)) lg.taken[m.id + '|' + rem.slot] = t; renderAll(); save('log'); say('Marked as taken for ' + p.name + ' at ' + t + '.'); } }
  $('#remind').hidden = true; rem = null;
  setTimeout(checkReminders, 4000);
});
$('#remlater').addEventListener('click', () => {
  if (rem) { const p = personById(rem.pid); if (p) { dayLog(p.id).reminded[rem.slot] = false; say('Okay. I will remind ' + p.name + ' again in 10 minutes.'); } snoozeUntil = Date.now() + 10 * 60 * 1000; }
  $('#remind').hidden = true; rem = null;
});
$('#testrem').addEventListener('click', () => {
  const p = P();
  const s = p.meds.some((m) => m.slots.includes(slotNow())) ? slotNow() : (SLOTS.find(([sl]) => p.meds.some((m) => m.slots.includes(sl))) || [slotNow()])[0];
  showReminder(p, s, true);
});
setInterval(checkReminders, 20000);
Platform.onNotificationTap((extra) => {
  const p = extra && personById(extra.pid);
  if (!p) return;
  st.active = p.id; renderAll(); showPage('today-page', true);
  if (dueDoses(p, extra.slot).length) showReminder(p, extra.slot);
});
if (Platform.native) $('#remnote').textContent = 'Reminders arrive as phone notifications at these times, even when the app is closed.';

/* ---------- ask ---------- */
$('#askform').addEventListener('submit', async (e) => {
  e.preventDefault();
  const q = $('#q').value.trim(); if (!q) return;
  const p = P(), out = $('#answer'); out.hidden = false;
  if (!aiReady()) { out.textContent = SETUP_MSG; say(SETUP_MSG); return; }
  $('#askbtn').disabled = true; out.textContent = '…'; say('Let me check ' + p.name + '\'s medicines.');
  const prompt = 'You are Dawai Dost, a kind and careful medicine helper for an elderly person in India named ' + p.name + '. Their medicine list (JSON): ' + medsForAI() +
    '\nThe question: """' + q + '"""\nAnswer in very simple English, in at most 4 short sentences a 75-year-old understands. Use their list to spot risks. Never tell them to stop or change a prescribed medicine. If unsure or if there is any risk, say to ask their doctor or pharmacist. If it sounds like an emergency (chest pain, fainting, trouble breathing, overdose), tell them to call 112 or go to hospital now. Plain text only, no lists or markdown.';
  try {
    const r = await sample(prompt, {});
    out.textContent = r.text;
    const b = document.createElement('button'); b.type = 'button'; b.className = 'btn ghost small'; b.textContent = 'Listen again'; b.addEventListener('click', () => speak(r.text)); out.appendChild(b); speak(r.text);
  } catch (err) { out.textContent = aiError(err); say(aiError(err)); }
  $('#askbtn').disabled = false;
});

/* ---------- voice guide, help, dictation ---------- */
$('#vguide').addEventListener('click', () => { st.voice = !st.voice; renderHeader(); save('people'); if (st.voice) say('Voice guide is on. I will speak after every action.'); else stopTalk(); });
$('#helpme').addEventListener('click', () => { $('#help').hidden = false; $('#help').scrollIntoView({behavior: 'smooth', block: 'start'}); speak(HELP); });
$('#helpclose').addEventListener('click', () => { $('#help').hidden = true; stopTalk(); });
let dict = null, micOn = false, micBase = '';
(async () => {
  try { dict = await Platform.getDictation(); } catch (e) { dict = null; }
  if (!dict) return;
  $('#micbtn').hidden = false; $('#phonemic').hidden = true;
  dict.onPartial(({text}) => { $('#q').value = (micBase + ' ' + text).trim(); });
  dict.onFinal(({text}) => { micBase = (micBase + ' ' + text).trim(); $('#q').value = micBase; });
  dict.onState(({state}) => {
    micOn = state === 'listening';
    $('#miclabel').textContent = micOn ? 'Listening… tap to stop' : 'Speak your question';
    $('#micbtn').style.background = micOn ? 'var(--amberbg)' : '';
    if (!micOn && micBase) { micBase = ''; if ($('#q').value.trim()) $('#askform').requestSubmit(); }
  });
})();
$('#micbtn').addEventListener('click', () => {
  if (!dict) return;
  if (micOn) { Promise.resolve(dict.stop()).catch(() => {}); return; }
  stopTalk(); micBase = ''; $('#q').value = '';
  Promise.resolve(dict.start()).catch((e) => { if (e && e.code === 'not_granted') { $('#micbtn').hidden = true; $('#phonemic').hidden = false; } });
});

/* ---------- AI settings ---------- */
const MODE_FIELDS = {auto: [], none: [], server: ['f-server'], openai: ['f-base', 'f-model', 'f-key'], gemini: ['f-key', 'f-model'], anthropic: ['f-key', 'f-model']};
const MODEL_HINT = {openai: 'e.g. gemma3:4b or qwen2.5vl:7b (must read images)', gemini: 'gemini-flash-latest', anthropic: 'claude-sonnet-5-5'};
function aiStatusText() {
  const m = Platform.aiMode, srv = Platform.sameOriginServer, c = Platform.aiSettings;
  if (m === 'none' && (c.mode === 'gemini' || c.mode === 'anthropic')) return {bad: true, t: 'Paste your API key below, then tap Test the AI.'};
  if (m === 'none' && c.mode === 'server') return {bad: true, t: 'Enter the server address below, then tap Test the AI.'};
  if (m === 'none') return {bad: true, t: 'AI is off. Scanning, prescriptions and Ask need an AI.'};
  if (m === 'server') return {bad: false, t: 'Using a Dawai Dost server' + (Platform.aiSettings.serverUrl ? ' at ' + Platform.aiSettings.serverUrl : (srv ? ' on this computer (' + srv.provider + ', ' + srv.model + ')' : '')) + '.'};
  if (m === 'openai') return {bad: false, t: 'Using AI at ' + (Platform.aiSettings.baseUrl || 'http://localhost:11434/v1') + '.'};
  return {bad: false, t: 'Using your ' + (m === 'gemini' ? 'Gemini' : 'Claude') + ' key.'};
}
function showModeFields() {
  const mode = ($('input[name=aimode]:checked') || {}).value || 'auto';
  for (const id of ['f-server', 'f-base', 'f-key', 'f-model']) $('#' + id).hidden = !MODE_FIELDS[mode].includes(id);
  $('#keyhelp-gemini').hidden = mode !== 'gemini';
  $('#keyhelp-anthropic').hidden = mode !== 'anthropic';
  $('#aimodel').placeholder = MODEL_HINT[mode] || '';
}
// In the phone/laptop app there is no "server this page came from", so Automatic means nothing there.
if (Platform.native || /Electron/i.test(navigator.userAgent)) $('#mode-auto').hidden = true;
for (const b of $$('.reveal')) b.addEventListener('click', () => {
  const inp = document.getElementById(b.dataset.for), show = inp.type === 'password';
  inp.type = show ? 'text' : 'password'; b.textContent = show ? 'Hide' : 'Show'; b.setAttribute('aria-pressed', String(show));
});
function fillAISettings() {
  const c = Platform.aiSettings;
  let mode = c.mode || 'auto';
  if (mode === 'auto' && $('#mode-auto').hidden) mode = Platform.aiMode === 'server' ? 'server' : 'gemini'; // suggest the free option
  for (const r of $$('input[name=aimode]')) r.checked = r.value === mode;
  $('#aiserver').value = c.serverUrl || ''; $('#aitoken').value = c.token || '';
  $('#aibase').value = c.baseUrl || ''; $('#aikey').value = c.apiKey || ''; $('#aimodel').value = c.model || '';
  showModeFields();
  const s = aiStatusText(); $('#aistatus').textContent = s.t; $('#aistatus').classList.toggle('bad', s.bad);
}
$('#aibtn').addEventListener('click', () => { fillAISettings(); $('#aiset').hidden = false; $('#aiset').scrollIntoView({behavior: 'smooth', block: 'start'}); });
$('#aiclose').addEventListener('click', () => { $('#aiset').hidden = true; });
for (const r of $$('input[name=aimode]')) r.addEventListener('change', showModeFields);
async function saveAI() {
  const mode = ($('input[name=aimode]:checked') || {}).value || 'auto';
  await Platform.saveAISettings({mode, serverUrl: $('#aiserver').value.trim(), token: $('#aitoken').value.trim(), baseUrl: $('#aibase').value.trim(), apiKey: $('#aikey').value.trim(), model: $('#aimodel').value.trim()});
  const s = aiStatusText(); $('#aistatus').textContent = s.t; $('#aistatus').classList.toggle('bad', s.bad);
  $('#aibtn').style.background = s.bad ? 'var(--amber)' : ''; $('#aibtn').style.color = s.bad ? '#2A1C00' : '';
}
$('#aisave').addEventListener('click', async () => { await saveAI(); say('AI settings saved.'); });
$('#aitest').addEventListener('click', async (ev) => {
  const b = ev.currentTarget; b.disabled = true;
  await saveAI();
  $('#aistatus').textContent = 'Testing…'; $('#aistatus').classList.remove('bad');
  try { const t = await Platform.testAI(); $('#aistatus').textContent = 'The AI answered: “' + t + '”. It works.'; say('The AI is working.'); }
  catch (e) { const known = e && ['not_configured', 'not_granted', 'bad_key', 'offline', 'rate_limited'].includes(e.code);
    $('#aistatus').textContent = aiError(e) + (!known && e && e.message ? ' (' + e.message.slice(0, 160) + ')' : ''); $('#aistatus').classList.add('bad'); say('The AI did not answer.'); }
  b.disabled = false;
});

/* ---------- backup ---------- */
$('#bkcopy').addEventListener('click', async (ev) => {
  const text = JSON.stringify({app: 'dawai-dost', v: 1, people: st.people, days: st.days, voice: st.voice});
  try { await navigator.clipboard.writeText(text); ev.currentTarget.textContent = '✓ Copied'; }
  catch (e) { $('#bktext').hidden = false; $('#bktext').value = text; $('#bktext').select(); ev.currentTarget.textContent = 'Copy the text below'; }
});
$('#bkpaste').addEventListener('click', async () => {
  const box = $('#bktext');
  if (box.hidden || !box.value.trim()) { box.hidden = false; box.value = ''; box.focus(); return; }
  try {
    const d = JSON.parse(box.value);
    if (d.app !== 'dawai-dost' || !Array.isArray(d.people) || !d.people.length) throw new Error('not a backup');
    applyLoaded({people: d.people, voice: d.voice, active: d.people[0].id}, {days: d.days});
    save('people'); save('log'); renderAll();
    box.hidden = true; box.value = '';
    say('Backup restored.');
  } catch (e) { say('That text is not a Dawai Dost backup.'); box.placeholder = 'That was not a Dawai Dost backup. Paste the copied text here.'; }
});

/* ---------- three steps ---------- */
const PAGES = ['person', 'medicines', 'today-page'];
const PAGE_WORDS = {
  person: () => 'Step 1 of 3. Choose the person. Tap a name, or tap plus to add a new person. Then tap the Next button at the bottom.',
  medicines: () => 'Step 2 of 3. Medicines for ' + P().name + '. Add the doctor\'s prescription with a photo or a PDF, or add medicines one by one. You can also set reminder times. Then tap Next.',
  'today-page': () => 'Step 3 of 3. Today for ' + P().name + '. Use the big camera button before taking a tablet. Below it is today\'s list, and the medicine log.'
};
function showPage(id, quiet) {
  if (PAGES.indexOf(id) < 0) id = 'person';
  for (const pg of PAGES) document.getElementById(pg).hidden = pg !== id;
  for (const s of $$('.step')) { if (s.dataset.go === id) s.setAttribute('aria-current', 'step'); else s.removeAttribute('aria-current'); }
  try { if (location.hash !== '#' + id) history.replaceState(null, '', '#' + id); } catch (e) { /* ignore */ }
  window.scrollTo({top: 0, behavior: 'smooth'});
  if (!quiet) say(PAGE_WORDS[id]());
}
document.addEventListener('click', (e) => { const b = e.target.closest('[data-go]'); if (b) showPage(b.dataset.go); });
window.addEventListener('hashchange', () => showPage(location.hash.slice(1), true));
showPage(location.hash.slice(1), true);

/* ---------- start ---------- */
const cleanMeds = (list) => (Array.isArray(list) ? list : []).filter((x) => x && x.id && x.name && Array.isArray(x.slots)).map((x) => ({...x, slots: [...x.slots]}));
const cleanTimes = (t) => { const o = {...DEF_TIMES}; if (t && typeof t === 'object') for (const k of Object.keys(DEF_TIMES)) if (/^\d{2}:\d{2}$/.test(t[k] || '')) o[k] = t[k]; return o; };
function applyLoaded(pp, dl) {
  if (pp) {
    const ppl = (Array.isArray(pp.people) ? pp.people : []).filter((x) => x && x.id && x.name).map((x) => ({id: String(x.id), name: String(x.name), meds: cleanMeds(x.meds), times: cleanTimes(x.times)}));
    if (ppl.length) { st.people = ppl; st.active = ppl.some((x) => x.id === pp.active) ? pp.active : ppl[0].id; }
    st.voice = pp.voice !== false;
  }
  if (dl && dl.days && typeof dl.days === 'object') {
    st.days = {};
    for (const [k, v] of Object.entries(dl.days)) if (/^\d{4}-\d{2}-\d{2}$/.test(k) && v && typeof v === 'object') { st.days[k] = {}; for (const [pid, lg] of Object.entries(v)) if (lg && typeof lg === 'object') st.days[k][pid] = {taken: {...(lg.taken || {})}, reminded: {...(lg.reminded || {})}}; }
  }
}
renderAll();
(async () => {
  try {
    const [pp, dl] = await Promise.all([Platform.store.get(K_PEOPLE), Platform.store.get(K_LOG)]);
    applyLoaded(pp, dl);
    $('#savenote').textContent = 'Saved on this device.';
    renderAll();
    if (pp) Platform.scheduleReminders(st.people, DEF_TIMES);
  } catch (e) { $('#savenote').textContent = 'Could not load your saved lists. Changes will stay on this screen only.'; }
  await Platform.loadAISettings();
  if (Platform.aiMode === 'none') { $('#aibtn').style.background = 'var(--amber)'; $('#aibtn').style.color = '#2A1C00'; }
})();

/* ---------- "Get Dawai Dost": APK download on the website, website link inside the apps ---------- */
(function () {
  const SITE = 'https://epipulse.github.io/dawai-dost/';
  const APK = 'https://github.com/epipulse/dawai-dost/releases/latest/download/DawaiDost.apk';
  const inApp = Platform.native || /Electron/i.test(navigator.userAgent);
  $('#ga-web').hidden = inApp;
  $('#ga-app').hidden = !inApp;
  $('#ga-share').addEventListener('click', async (ev) => {
    const text = 'Dawai Dost: medicine reminders and helper. Website: ' + SITE + ' Android app: ' + APK;
    try { if (navigator.share) { await navigator.share({title: 'Dawai Dost', text, url: SITE}); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(text); ev.currentTarget.textContent = '✓ Link copied'; } catch (e) { say('Website: ' + SITE); }
  });
})();

/* ---------- for js/carelink-ui.js (hospital links) ---------- */
window.DDApp = {
  get people() { return st.people; }, current: P, personById, renderAll, say, esc,
  savePeople: () => save('people'), onRender: (fn) => renderHooks.push(fn)
};

/* ---------- installable on laptops (PWA) ---------- */
if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol) && !Platform.native && !/Electron/i.test(navigator.userAgent)) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
})();
