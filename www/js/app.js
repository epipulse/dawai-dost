/* Dawai Dost app logic. Ported from the Claude artifact; device features come from js/platform.js.
   All words shown or spoken go through T() (js/i18n.js) so they follow the chosen language. */
(function () {
'use strict';
const Platform = window.Platform;
const I18N = window.DDI18N;
const T = window.T || ((s, v) => (v ? s.replace(/\{(\w+)\}/g, (m, k) => (v[k] !== undefined ? v[k] : m)) : s));
const LOCALE = I18N ? I18N.locale : 'en-IN';
const AI_LANG = I18N ? I18N.aiLanguage : 'English';
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
/** "a, b and c" in the chosen language. */
function andList(items) {
  try { return new Intl.ListFormat(LOCALE, {type: 'conjunction'}).format(items); } catch (e) { return items.join(', '); }
}
function dateText(d, opts) {
  try { return d.toLocaleDateString(LOCALE, opts); } catch (e) { return d.toLocaleDateString('en-IN', opts); }
}
const SLOTS = [['morning', T('Morning')], ['afternoon', T('Afternoon')], ['night', T('Night')]];
const SLOT_ICON = {
  morning: '<svg class="si" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#C98A12" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="14" r="4"/><path d="M12 4v3M4.9 9.9l2.1 2.1M19.1 9.9L17 12M2 18h20"/></svg>',
  afternoon: '<svg class="si" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#E0A100" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4.5"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"/></svg>',
  night: '<svg class="si" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#5B6BC0" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg>'
};
const slotLabel = (s) => (SLOTS.find((x) => x[0] === s) || ['', s])[1];
const DEF_TIMES = {morning: '08:00', afternoon: '14:00', night: '21:00'};
const FREQ = {OD: T('once a day'), BD: T('twice a day'), TDS: T('three times a day'), QID: T('four times a day'), HS: T('at bedtime'), SOS: T('only when needed')};
const FREQ_SLOTS = {OD: ['morning'], BD: ['morning', 'night'], TDS: ['morning', 'afternoon', 'night'], QID: ['morning', 'afternoon', 'night'], HS: ['night'], SOS: []};
/* Family tree: relation to the phone's owner, and its generation (+2 grandparents … -2 grandchildren). */
const REL = [
  ['self', T('Me'), 0], ['spouse', T('Husband or wife'), 0], ['brother', T('Brother'), 0], ['sister', T('Sister'), 0],
  ['father', T('Father'), 1], ['mother', T('Mother'), 1], ['fil', T('Father-in-law'), 1], ['mil', T('Mother-in-law'), 1],
  ['gfather', T('Grandfather'), 2], ['gmother', T('Grandmother'), 2],
  ['son', T('Son'), -1], ['daughter', T('Daughter'), -1], ['dil', T('Daughter-in-law'), -1], ['sil', T('Son-in-law'), -1],
  ['gson', T('Grandson'), -2], ['gdaughter', T('Granddaughter'), -2], ['other', T('Other family'), 0]
];
const GEN_LABEL = {2: T('Grandparents'), 1: T('Parents'), 0: T('Me and my generation'), '-1': T('Children'), '-2': T('Grandchildren')};
const relOf = (p) => REL.find((r) => r[0] === p.relation);
const relLabel = (p) => (relOf(p) || ['', ''])[1];
const DEMO = [
  {name: 'Kamla ji', relation: 'mother', meds: [
    {name: 'Amlodipine 5 mg', purpose: T('Blood pressure'), slots: ['morning'], freq: 'OD', food: 'after'},
    {name: 'Metformin 500 mg', purpose: T('Diabetes'), slots: ['morning', 'night'], freq: 'BD', food: 'after'},
    {name: 'Aspirin 75 mg', purpose: T('Heart'), slots: ['morning'], freq: 'OD', food: 'after'},
    {name: 'Atorvastatin 10 mg', purpose: T('Cholesterol'), slots: ['night'], freq: 'HS', food: ''}]},
  {name: 'Ramesh ji', relation: 'father', meds: [
    {name: 'Levothyroxine 50 mcg', purpose: T('Thyroid'), slots: ['morning'], freq: 'OD', food: 'before'},
    {name: 'Telmisartan 40 mg', purpose: T('Blood pressure'), slots: ['morning'], freq: 'OD', food: 'after'},
    {name: 'Pantoprazole 40 mg', purpose: T('Acidity'), slots: ['morning'], freq: 'OD', food: 'before'}]}
];
const pad = (n) => String(n).padStart(2, '0');
const dstr = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const today = () => dstr(new Date());
const nowHM = () => new Date().toLocaleTimeString('en-IN', {hour: 'numeric', minute: '2-digit'});
const slotNow = () => { const h = new Date().getHours(); return h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'night'; };
const newId = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
const foodText = (m) => m.food === 'before' ? T('before food') : m.food === 'after' ? T('after food') : '';
const freqText = (m) => FREQ[m.freq] ? m.freq + ' · ' + FREQ[m.freq] : '';
const ofToday = (c) => T('{done} of {total} today', c);

let st = {voice: true, active: 'p1', people: [{id: 'p1', name: T('Person {n}', {n: 1}), meds: [], times: {...DEF_TIMES}}], days: {}};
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
    } catch (e) { $('#savenote').textContent = T('Could not save just now. Your changes stay on this screen.'); }
  });
}

/* ---------- voice ---------- */
const speak = (text) => Platform.speak(text);
const stopTalk = () => Platform.stopSpeaking();
function say(text) { if (st.voice) speak(text); }
const HELP = T('Welcome to Dawai Dost. First, tap the name of the person at the top. Then add their prescription as a photo or a PDF. Before taking a tablet, tap Scan a medicine and photograph the strip. I will tell you what it is and whether it was already taken today. Each person has their own medicine log further down the page.');

/* ---------- rendering ---------- */
const initial = (p) => esc((p.name || '?').trim().charAt(0).toUpperCase());
function personChip(p) {
  const c = counts(p), rel = relLabel(p);
  return '<button type="button" class="chip" data-pid="' + esc(p.id) + '" aria-pressed="' + (p.id === st.active) + '"><span class="av">' + initial(p) + '</span><span>' +
    (rel ? '<span class="rel">' + esc(rel) + '</span>' : '') + '<b>' + esc(p.name) + '</b><small>' + esc(c.total ? ofToday(c) : T('No medicines yet')) + '</small></span></button>';
}
/** The family as a tree: one row per generation, oldest at the top. */
function familyTree() {
  const gens = new Map();
  for (const p of st.people) {
    const r = relOf(p), g = r ? r[2] : 0;
    if (!gens.has(g)) gens.set(g, []);
    gens.get(g).push(p);
  }
  const order = (p) => { const i = REL.findIndex((r) => r[0] === p.relation); return i < 0 ? 99 : i; };
  const keys = [...gens.keys()].sort((a, b) => b - a), labelled = keys.length > 1;
  return keys.map((g) => '<div class="gen">' + (labelled ? '<div class="glabel">' + esc(GEN_LABEL[g]) + '</div>' : '') +
    gens.get(g).sort((a, b) => order(a) - order(b)).map(personChip).join('') + '</div>').join('');
}
function renderPeople() {
  $('#chips').innerHTML = familyTree() + '<div class="gen addrow"><button type="button" class="chip add" id="addchip">' + esc(T('+ Add person')) + '</button></div>';
  $('#demo').hidden = !(st.people.length === 1 && !st.people[0].meds.length);
  renderPickers();
}
/* "For: <person> ▾" dropdowns (prescription, scan). Choosing someone makes them the current person. */
function renderPickers() {
  const p = P(), rel = relLabel(p), c = counts(p);
  for (const box of $$('.ppick')) {
    const open = !!box.querySelector('.ppanel:not([hidden])');
    box.innerHTML = '<button type="button" class="ppbtn" aria-haspopup="true" aria-expanded="' + open + '"><span class="av">' + initial(p) + '</span><span><b>' + esc(p.name) + '</b><small>' +
      esc((rel ? rel + ' · ' : '') + (c.total ? ofToday(c) : T('No medicines yet'))) + '</small></span><span class="caret" aria-hidden="true">▾</span></button>' +
      '<div class="ppanel"' + (open ? '' : ' hidden') + '><p class="sub" style="margin-bottom:8px">' + esc(T('Choose who this is for')) + '</p><div class="ftree">' + familyTree() + '</div></div>';
  }
}
function fillRelationSelects() {
  const opts = '<option value="">' + esc(T('Not set')) + '</option>' + REL.map((r) => '<option value="' + r[0] + '">' + esc(r[1]) + '</option>').join('');
  for (const sel of $$('.relsel')) { const v = sel.value; sel.innerHTML = opts; sel.value = v; }
}
fillRelationSelects();
function renderHeader() {
  const p = P();
  $('#hello').textContent = T('Now showing: {name}', {name: p.name});
  for (const el of $$('.pname')) el.textContent = p.name;
  $('#vguide').setAttribute('aria-pressed', st.voice);
  $('#vguide').innerHTML = '<span>' + esc(T('Voice guide')) + '</span><b class="onoff">' + esc(st.voice ? T('On') : T('Off')) + '</b>';
  if (document.activeElement !== $('#pname')) $('#pname').value = p.name;
  $('#prel').value = p.relation || '';
  for (const i of $$('#times input')) if (document.activeElement !== i) i.value = (p.times || {})[i.dataset.slot] || DEF_TIMES[i.dataset.slot];
  $('#delperson').hidden = st.people.length < 2;
}
function renderToday() {
  const p = P(), lg = dayLog(p.id);
  let html = '';
  for (const [slot, label] of SLOTS) {
    const ms = p.meds.filter((m) => m.slots.includes(slot));
    if (!ms.length) continue;
    html += '<div class="slot"><h3>' + SLOT_ICON[slot] + esc(label) + ' · ' + esc((p.times || {})[slot] || DEF_TIMES[slot]) + '</h3>';
    for (const m of ms) {
      const key = m.id + '|' + slot, t = lg.taken[key];
      html += '<div class="dose"><div class="t"><b>' + esc(m.purpose || m.name) + '</b><span>' + esc(m.name) + (m.freq ? ' · ' + esc(freqText(m)) : '') + (m.food ? ' · ' + esc(foodText(m)) : '') + '</span></div>' +
        '<button type="button" class="tick' + (t ? ' on' : '') + '" data-key="' + esc(key) + '">' + esc(t ? T('✓ Taken {time}', {time: t}) : T('Mark taken')) + '</button></div>';
    }
    html += '</div>';
  }
  const sos = p.meds.filter((m) => !m.slots.length);
  if (sos.length) html += '<div class="slot"><h3>' + esc(T('Only when needed (SOS)')) + '</h3>' + sos.map((m) => '<div class="dose"><div class="t"><b>' + esc(m.purpose || m.name) + '</b><span>' + esc(m.name) + '</span></div></div>').join('') + '</div>';
  $('#doses').innerHTML = html || '<p class="empty">' + esc(T('No medicines yet for {name}: add a prescription or a medicine below.', {name: p.name})) + '</p>';
  const c = counts(p);
  $('#count').textContent = c.done + ' / ' + c.total;
  $('#barfill').style.width = c.total ? (100 * c.done / c.total) + '%' : '0';
}
function renderHistory() {
  const p = P(); let html = '';
  for (let i = 0; i < 7; i++) {
    const d = new Date(); d.setDate(d.getDate() - i);
    const key = dstr(d), lg = (st.days[key] || {})[p.id];
    const label = esc(i === 0 ? T('Today') : i === 1 ? T('Yesterday') : dateText(d, {weekday: 'short', day: 'numeric', month: 'short'}));
    if (!lg || !Object.keys(lg.taken || {}).length) { if (i < 3 || lg) html += '<div class="day"><div class="dh">' + label + '<span class="' + (i === 0 ? '' : 'badc') + '">' + esc(i === 0 ? T('Nothing ticked yet') : T('No doses ticked')) + '</span></div></div>'; continue; }
    const c = counts(p, key);
    let items = '';
    for (const m of p.meds) for (const s of m.slots) {
      const t = lg.taken[m.id + '|' + s];
      if (t) items += '<li>' + esc(T('{med} ({slot}): taken at {time}', {med: m.purpose || m.name, slot: slotLabel(s), time: t})) + '</li>';
      else if (i > 0) items += '<li class="miss">' + esc(T('{med} ({slot}): missed', {med: m.purpose || m.name, slot: slotLabel(s)})) + '</li>';
    }
    html += '<div class="day"><div class="dh">' + label + '<span class="' + (c.done >= c.total ? 'okc' : i > 0 ? 'badc' : '') + '">' + esc(T('{done} of {total} taken', c)) + '</span></div><ul>' + items + '</ul></div>';
  }
  $('#days').innerHTML = html;
}
function renderMeds() {
  const p = P();
  $('#medlist').innerHTML = p.meds.map((m) =>
    '<div class="med"><div class="t"><b>' + esc(m.name) + '</b><span>' + (m.freq ? '<span class="pill">' + esc(m.freq) + '</span>' : '') + esc(m.purpose || '') + ' · ' + esc(m.slots.length ? m.slots.map(slotLabel).join(', ') : T('only when needed')) + (m.food ? ' · ' + esc(foodText(m)) : '') + '</span></div>' +
    '<button type="button" class="del" data-id="' + esc(m.id) + '" aria-label="' + esc(T('Remove {med}', {med: m.name})) + '">' + esc(T('Remove')) + '</button></div>').join('') ||
    '<p class="empty">' + esc(T('No medicines yet.')) + '</p>';
}
const renderHooks = [];
function renderAll() { renderPeople(); renderHeader(); renderToday(); renderHistory(); renderMeds(); renderHooks.forEach((f) => { try { f(); } catch (e) { console.error(e); } }); }

/* ---------- read aloud for people who cannot read ---------- */
function doseWords(m) { return (m.purpose ? T('{purpose} tablet', {purpose: m.purpose}) : m.name) + (m.food ? ', ' + foodText(m) : ''); }
function todayWords(p) {
  const lg = dayLog(p.id), c = counts(p);
  if (!p.meds.length) return T('{name} has no medicines yet. Add the doctor\'s prescription with the prescription button.', {name: p.name});
  let t = T('Today for {name}. {done} of {total} medicines are taken.', {name: p.name, done: c.done, total: c.total}) + ' ';
  for (const [slot, label] of SLOTS) {
    const ms = p.meds.filter((m) => m.slots.includes(slot)); if (!ms.length) continue;
    t += T('{slot}, at {time}:', {slot: label, time: (p.times || {})[slot] || DEF_TIMES[slot]}) + ' ' + ms.map((m) => doseWords(m) + ', ' + (lg.taken[m.id + '|' + slot] ? T('taken at {time}', {time: lg.taken[m.id + '|' + slot]}) : T('not taken yet'))).join('. ') + '. ';
  }
  return t + T('To mark a tablet as taken, tap the button on the right side of that tablet.');
}
function historyWords(p) {
  let t = T('Medicine log for {name}.', {name: p.name}) + ' ';
  for (let i = 1; i <= 3; i++) {
    const d = new Date(); d.setDate(d.getDate() - i);
    const c = counts(p, dstr(d)), lg = (st.days[dstr(d)] || {})[p.id];
    t += (i === 1 ? T('Yesterday') : dateText(d, {weekday: 'long'})) + ': ' + (lg && Object.keys(lg.taken || {}).length ? T('{done} of {total} taken.', c) : T('no doses were marked.')) + ' ';
  }
  return t;
}
const HEAR = {
  people: () => (st.people.length === 1 ? T('There is 1 person: {names}.', {names: st.people[0].name}) : T('There are {n} people: {names}.', {n: st.people.length, names: andList(st.people.map((x) => x.name))})) + ' ' + T('Now showing {name}. Tap a name to choose a person. The plus button adds a new person.', {name: P().name}),
  scan: () => T('This is the big camera button. Before taking any tablet, tap it and take a photo of the tablet strip. I will tell you what the medicine is, and if {name} already took it today.', {name: P().name}),
  rx: () => T('Use this button for the doctor\'s prescription. Take a photo of the prescription paper, or choose a PDF. I will read the medicines and set the morning, afternoon and night times for {name}.', {name: P().name}),
  today: () => todayWords(P()),
  history: () => historyWords(P()),
  ask: () => T('Here you can ask a question about {name}\'s medicines. Tap the microphone button and speak, or type your question, then tap Ask. I will answer out loud.', {name: P().name}),
  meds: () => { const p = P(); return p.meds.length ? T('{name} takes {n} medicines.', {name: p.name, n: p.meds.length}) + ' ' + p.meds.map((m) => doseWords(m) + ', ' + (m.slots.length ? andList(m.slots.map(slotLabel)) : T('only when needed'))).join('. ') + '.' : T('{name} has no medicines yet.', {name: p.name}); },
  remind: () => $('#remindh').textContent + '. ' + $$('#remindlist li').map((li) => li.textContent).join('. ') + '. ' + T('Tap the green button when the tablets are taken.')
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
  speak(HELP + ' ' + T('Right now I am showing {name}.', {name: p.name}) + ' ' + (c.total ? T('{done} of {total} medicines are taken today.', c) + ' ' : '') + T('Every part of the app has a speaker button. Tap it to hear that part.'));
});

/* ---------- choosing and managing people ---------- */
function choosePerson(pid) {
  st.active = pid; delPending = false; $('#result').hidden = true; $('#rxresult').hidden = true; $('#answer').hidden = true;
  renderAll(); save('people');
  const p = P(), c = counts(p);
  say(T('Now showing {name}.', {name: p.name}) + ' ' + (c.total ? T('{done} of {total} medicines taken today.', c) : T('No medicines added yet.')));
}
$('#chips').addEventListener('click', (e) => {
  if (e.target.closest('#addchip')) { $('#addperson').hidden = false; $('#newname').focus(); say(T('Type the new person\'s name, then tap Add person.')); return; }
  const b = e.target.closest('.chip[data-pid]'); if (b) choosePerson(b.dataset.pid);
});
document.addEventListener('click', (e) => {
  const box = e.target.closest('.ppick');
  for (const other of $$('.ppick')) if (other !== box) { const pn = other.querySelector('.ppanel'); if (pn) pn.hidden = true; }
  if (!box) return;
  const chip = e.target.closest('.chip[data-pid]');
  if (chip) { box.querySelector('.ppanel').hidden = true; choosePerson(chip.dataset.pid); return; }
  if (e.target.closest('.ppbtn')) { const pn = box.querySelector('.ppanel'); pn.hidden = !pn.hidden; box.querySelector('.ppbtn').setAttribute('aria-expanded', String(!pn.hidden)); }
});
$('#addperson').addEventListener('submit', (e) => {
  e.preventDefault();
  const name = $('#newname').value.trim(); if (!name) return;
  const p = {id: newId('p'), name, relation: $('#newrel').value, meds: [], times: {...DEF_TIMES}};
  // The app starts with a blank "Person 1". If that is still untouched, the first real person takes its place.
  const blank = (x) => x && (x.name === T('Person {n}', {n: 1}) || x.name === 'Person 1') && !x.meds.length && !x.relation && !Object.values(st.days).some((d) => d[x.id] && Object.keys(d[x.id].taken || {}).length);
  if (st.people.length === 1 && blank(st.people[0])) st.people = [];
  st.people.push(p); st.active = p.id; $('#newname').value = ''; $('#newrel').value = ''; $('#addperson').hidden = true;
  renderAll(); save('people');
  say(T('{name} has been added. Now add {name}\'s prescription or medicines.', {name}));
});
$('#savename').addEventListener('click', () => {
  const v = $('#pname').value.trim(); if (!v) return;
  P().name = v; renderAll(); save('people'); say(T('Name saved as {name}.', {name: v}));
});
$('#prel').addEventListener('change', () => {
  const p = P(); p.relation = $('#prel').value; renderAll(); save('people');
  say(p.relation ? T('{name} is now shown as {relation} in the family tree.', {name: p.name, relation: relLabel(p)}) : T('Relation cleared.'));
});
let delPending = false;
$('#delperson').addEventListener('click', () => {
  if (st.people.length < 2) return;
  const p = P();
  if (!delPending) { delPending = true; $('#delperson').textContent = T('Tap again to remove {name} and their log', {name: p.name}); say(T('Tap again to remove {name}.', {name: p.name})); return; }
  delPending = false; $('#delperson').textContent = T('Remove this person');
  st.people = st.people.filter((x) => x.id !== p.id);
  for (const k of Object.keys(st.days)) delete st.days[k][p.id];
  st.active = st.people[0].id;
  renderAll(); save('people'); save('log');
  say(T('{name} has been removed.', {name: p.name}) + ' ' + T('Now showing {name}.', {name: P().name}));
});
$('#loaddemo').addEventListener('click', () => {
  st.people = DEMO.map((d, i) => ({id: 'p' + (i + 1) + Date.now().toString(36), name: d.name, relation: d.relation, times: {...DEF_TIMES}, meds: d.meds.map((m) => ({...m, slots: [...m.slots], id: newId('m')}))}));
  st.active = st.people[0].id;
  renderAll(); save('people');
  say(T('Demo family loaded: Kamla ji and Ramesh ji. Tap a name to see their medicines.'));
});

/* ---------- today ticks ---------- */
$('#doses').addEventListener('click', (e) => {
  const b = e.target.closest('.tick'); if (!b) return;
  const p = P(), lg = dayLog(p.id), k = b.dataset.key, m = p.meds.find((x) => x.id === k.split('|')[0]);
  const what = m ? (m.purpose ? T('{purpose} medicine', {purpose: m.purpose}) : m.name) : T('Medicine');
  if (lg.taken[k]) { delete lg.taken[k]; say(T('{med} unmarked for {name}.', {med: what, name: p.name})); }
  else { lg.taken[k] = nowHM(); const c = counts(p); say(T('{med} marked as taken for {name} at {time}.', {med: what, name: p.name, time: lg.taken[k]}) + ' ' + T('{done} of {total} done today.', c)); }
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
  say(T('{med} added for {name}, {when}.', {med: name.trim(), name: P().name, when: andList((slots.length ? slots : ['morning']).map(slotLabel))}));
  $('#mname').value = ''; $('#mpurp').value = '';
});
$('#medlist').addEventListener('click', (e) => {
  const b = e.target.closest('.del'); if (!b) return;
  const p = P(), m = p.meds.find((x) => x.id === b.dataset.id);
  p.meds = p.meds.filter((x) => x.id !== b.dataset.id);
  renderAll(); save('people');
  if (m) say(T('{med} removed from {name}\'s list.', {med: m.name, name: p.name}));
});
for (const i of $$('#times input')) i.addEventListener('change', () => {
  if (!/^\d{2}:\d{2}$/.test(i.value)) return;
  const p = P(); p.times = p.times || {...DEF_TIMES}; p.times[i.dataset.slot] = i.value;
  renderToday(); save('people');
  say(T('{slot} reminder for {name} set to {time}.', {slot: slotLabel(i.dataset.slot), name: p.name, time: i.value}));
});

/* ---------- AI helpers ---------- */
const medsForAI = () => JSON.stringify(P().meds.map((m) => ({id: m.id, name: m.name, for: m.purpose, when: m.slots, frequency: m.freq || null, food: m.food || null})));
function aiError(e) {
  const code = e && e.code;
  if (code === 'not_configured') return T('AI is not set up yet. Tap “AI settings” at the top to choose one.');
  if (code === 'not_granted') return T('The AI server did not accept this app. Check the app token in AI settings.');
  if (code === 'bad_key') return T('The API key was not accepted. Copy it again from the key page (tap Show to check it), then tap Test the AI.');
  if (code === 'offline') return T('Could not reach the AI.') + ' ' + T('Check the internet or Wi-Fi, and that the laptop or server is on.');
  if (code === 'rate_limited') return T('Too many requests right now. Please wait a minute and try again.');
  if (code === 'bad_reply') return T('The AI gave an unclear answer. Please try again with a clearer photo.');
  return T('Something went wrong. Please try again with a clearer photo.');
}
const aiReady = () => Platform.aiMode !== 'none';
const SETUP_MSG = T('AI is not set up yet. Tap “AI settings” at the top to choose a local AI, a server, or a key.');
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
let pdfErr = T('This file could not be opened. Please use a photo (JPG or PNG) or a PDF.');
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
    pdfErr = (e && e.name === 'PasswordException') ? T('This PDF is password-protected. Please upload an unlocked PDF or a photo.') : T('This PDF could not be opened. Please try a photo instead.');
    return [];
  }
}
const spinner = (text) => '<span class="spin" aria-hidden="true"></span> ' + esc(text);

/* ---------- scan a strip ---------- */
$('#photo').addEventListener('click', () => say(T('Scanning for {name}. Hold the side of the strip with the name in front of the camera, and take a photo.', {name: P().name})));
for (const inp of [$('#photo'), $('#photofile')]) inp.addEventListener('change', onScanFile);
async function onScanFile(e) {
  const file = e.target.files && e.target.files[0]; if (!file) return;
  e.target.value = '';
  const p = P(), box = $('#result'); box.hidden = false;
  box.innerHTML = '<p>' + spinner(T('Opening the file…')) + '</p>';
  const imgs = await toImages(file);
  if (!imgs.length) { box.innerHTML = '<p class="flag caution">' + esc(pdfErr) + '</p>'; say(pdfErr); return; }
  const src = URL.createObjectURL(imgs[0]);
  const shot = '<img alt="' + esc(T('Your photo of the medicine')) + '" src="' + src + '">';
  if (!aiReady()) { box.innerHTML = '<div class="shot">' + shot + '<p class="flag caution">' + esc(SETUP_MSG) + '</p></div>'; say(SETUP_MSG); return; }
  box.innerHTML = '<div class="shot">' + shot + '<p>' + spinner(T('Reading the label…')) + '</p></div>';
  say(T('Reading the label. Please wait.'));
  const L = AI_LANG;
  const prompt = 'You are Dawai Dost, a careful medicine helper for an elderly person in India. Look at the photo of a medicine strip, box or bottle.\n' +
    'Today is ' + today() + '. The person\'s current medicine list (JSON): ' + medsForAI() + '\n' +
    'Reply with ONLY a JSON object with these keys:\n' +
    '"readable": true or false (false if you cannot read the medicine name),\n' +
    '"name": the medicine name and strength as printed (generic name if visible, in English letters as printed),\n' +
    '"purpose": 2-5 words in very simple ' + L + ' saying what it is for (like "Blood pressure"),\n' +
    '"headline": one short sentence in very simple ' + L + ' telling them what this medicine is,\n' +
    '"usual_use": one short sentence in very simple ' + L + ' on how it is commonly taken, ending with: follow your doctor\'s prescription,\n' +
    '"match_id": the id from the list if it is the same medicine (same active ingredient), else null,\n' +
    '"risk": "none", "caution" or "danger" for taking it together with the OTHER medicines on the list,\n' +
    '"risk_with": the name of the list medicine it clashes with, or null,\n' +
    '"risk_reason": 1-2 short sentences in very simple ' + L + ' explaining the risk, or "",\n' +
    '"expired": true only if an expiry date is clearly visible and before today, else false.\n' +
    'Rules: words a 75-year-old understands' + (L === 'English' ? '' : ', written in ' + L + ' script; keep the JSON keys and the values "none", "caution", "danger" in English') + '. Use "danger" only for well-known serious interactions or the same drug twice under another name. Never tell them to stop or change a prescribed medicine; if there is any risk, tell them to ask their doctor or pharmacist before taking it.';
  try { showScan(await sample.json(prompt, {images: imgs}), src, p.id); }
  catch (err) { box.innerHTML = '<p class="flag caution">' + esc(aiError(err)) + '</p>'; say(aiError(err)); }
}

function showScan(r, src, pid) {
  const box = $('#result'), p = personById(pid) || P();
  if (!r || !r.readable) {
    box.innerHTML = '<div class="shot"><img alt="" src="' + src + '"><p class="flag caution"><span class="h">' + esc(T('The name is not clear')) + '</span>' + esc(T('Try again in good light, with the name facing the camera.')) + '</p></div>';
    speak(T('I could not read the name. Please try again in good light.'));
    return;
  }
  const m = p.meds.find((x) => x.id === r.match_id);
  let html = '<div class="shot"><img alt="" src="' + src + '"><div class="ans" style="flex:1"><span class="big">' + esc(r.headline) + '</span><span class="sub">' + esc(r.name) + ' · ' + esc(T('for {name}', {name: p.name})) + '</span></div></div>';
  html += '<p>' + esc(r.usual_use) + '</p>';
  const lines = [r.headline];
  if (r.expired) { const h = T('This medicine has expired. Do not take it.'); html += '<div class="flag danger"><span class="h">' + esc(h) + '</span><span>' + esc(T('The expiry date on the strip has passed.')) + '</span></div>'; lines.push(h); }
  if (m && m.freq) {
    const when = m.slots.length ? andList(m.slots.map(slotLabel)) : '';
    const msg = T('The doctor wrote {freq} for {name}:', {freq: m.freq, name: p.name}) + ' ' + (FREQ[m.freq] || '') + (when ? ' (' + when + ')' : '') + (m.food ? ', ' + foodText(m) : '') + '.';
    html += '<div class="flag good"><span class="h">' + esc(msg) + '</span><span>' + esc(T('From the prescription')) + '</span></div>'; lines.push(msg);
  }
  if (m && !m.slots.length) { const h = T('Take this only when needed.'); html += '<div class="flag caution"><span class="h">' + esc(h) + '</span></div>'; lines.push(h); }
  else if (m) {
    const slot = m.slots.includes(slotNow()) ? slotNow() : m.slots[0];
    const t = dayLog(p.id).taken[m.id + '|' + slot];
    if (t) { const msg = T('{name} already took this today at {time}. Do not take it again.', {name: p.name, time: t}); html += '<div class="flag taken"><span class="h">' + esc(msg) + '</span></div>'; lines.push(msg); }
    else { const msg = T('This is on {name}\'s list, and this dose is still due.', {name: p.name}); html += '<div class="flag good"><span class="h">' + esc(msg) + '</span><button type="button" class="btn small" id="marknow" data-key="' + esc(m.id + '|' + slot) + '">' + esc(T('✓ Mark taken now')) + '</button></div>'; lines.push(msg); }
  } else if (r.risk === 'none' || !r.risk) {
    const h = T('This medicine is not on {name}\'s list.', {name: p.name});
    html += '<div class="flag caution"><span class="h">' + esc(h) + '</span><span>' + esc(T('If the doctor prescribed it, add it to the list.')) + '</span><button type="button" class="btn ghost small" id="addscan">' + esc(T('+ Add to {name}\'s list', {name: p.name})) + '</button></div>';
    lines.push(h);
  }
  if (r.risk === 'danger' || r.risk === 'caution') {
    const head = r.risk === 'danger' ? T('Stop! Do not take this tablet now') : T('Be careful');
    const ask = T('Ask your doctor or pharmacist first.');
    html += '<div class="flag ' + r.risk + '"><span class="h">' + esc(head) + '</span><span>' + esc(r.risk_reason) + '</span><span>' + esc(ask) + '</span></div>';
    lines.push(head + '. ' + (r.risk_reason || '') + ' ' + ask);
  }
  html += '<button type="button" class="btn ghost" id="listen">' + esc(T('Listen again')) + '</button>';
  box.innerHTML = html;
  const text = lines.join(' ');
  if ($('#listen')) $('#listen').addEventListener('click', () => speak(text));
  if ($('#marknow')) $('#marknow').addEventListener('click', (ev) => { const btn = ev.currentTarget, lg = dayLog(p.id); lg.taken[btn.dataset.key] = nowHM(); renderAll(); save('log'); btn.textContent = T('✓ Done'); btn.disabled = true; say(T('Marked as taken for {name} at {time}.', {name: p.name, time: nowHM()})); });
  if ($('#addscan')) $('#addscan').addEventListener('click', (ev) => { const btn = ev.currentTarget; addMed(r.name, r.purpose, [slotNow()]); btn.textContent = T('✓ Added'); btn.disabled = true; say(T('{med} added to {name}\'s list.', {med: r.name, name: p.name})); });
  speak(text);
}

/* ---------- prescription ---------- */
let rxFound = [];
$('#rxphoto').addEventListener('click', () => say(T('Prescription for {name}. Keep it flat in good light and photograph all of it, or choose a PDF.', {name: P().name})));
for (const inp of [$('#rxphoto'), $('#rxfile')]) inp.addEventListener('change', onRxFile);
async function onRxFile(e) {
  const file = e.target.files && e.target.files[0]; if (!file) return;
  e.target.value = '';
  const p = P(), box = $('#rxresult'); box.hidden = false;
  box.innerHTML = '<p>' + spinner(T('Opening the file…')) + '</p>';
  const imgs = await toImages(file);
  if (!imgs.length) { box.innerHTML = '<p class="flag caution">' + esc(pdfErr) + '</p>'; say(pdfErr); return; }
  if (!aiReady()) { box.innerHTML = '<p class="flag caution">' + esc(SETUP_MSG) + '</p>'; say(SETUP_MSG); return; }
  box.innerHTML = '<p>' + spinner(T('Reading the prescription…')) + '</p>';
  say(T('Reading the prescription. Please wait.'));
  const prompt = 'You read doctors\' prescriptions from India for an elderly patient\'s medicine helper app. Read every medicine on this prescription, including handwriting. There may be several page images.\n' +
    'Reply with ONLY a JSON object: {"readable": true/false, "doctor": "doctor name or \'\'", "meds": [ {"name": "medicine name and strength", "purpose": "2-5 words in very simple ' + AI_LANG + ' saying what it is usually for, or \'\'", "freq": one of "OD","BD","TDS","QID","HS","SOS","OTHER", "slots": a list using only "morning","afternoon","night" matching the timing written (OD with no time = ["morning"]; BD = ["morning","night"]; TDS = ["morning","afternoon","night"]; HS = ["night"]; SOS = []; 1-0-1 means morning and night; 1-1-1 all three; 0-0-1 night), "food": "before", "after" or "", "duration": "like 5 days or \'\'", "unsure": true if any part was hard to read} ] }.\n' +
    'Copy what is written; do not guess medicines that are not there. Keep medicine names as written. If it is not a prescription or cannot be read, set readable false and meds [].';
  try {
    const r = await sample.json(prompt, {images: imgs});
    rxFound = (r && r.readable && Array.isArray(r.meds) ? r.meds : []).filter((x) => x && x.name).map((x) => {
      const f = String(x.freq || '').toUpperCase();
      const sl = Array.isArray(x.slots) ? x.slots.filter((s) => FREQ_SLOTS.TDS.includes(s)) : [];
      return {name: String(x.name), purpose: String(x.purpose || ''), freq: FREQ[f] ? f : '', slots: f === 'SOS' ? [] : (sl.length ? sl : (FREQ_SLOTS[f] || ['morning'])), food: x.food === 'before' || x.food === 'after' ? x.food : '', duration: String(x.duration || ''), unsure: !!x.unsure};
    });
    if (!rxFound.length) { box.innerHTML = '<p class="flag caution"><span class="h">' + esc(T('The prescription could not be read')) + '</span>' + esc(T('Try a brighter, straight photo.')) + '</p>'; say(T('The prescription could not be read. Please try a brighter photo.')); return; }
    box.innerHTML = '<p class="sub">' + esc(T('For {name}. Check each one against the prescription before adding:', {name: p.name})) + '</p>' +
      rxFound.map((x, i) => '<label class="rxi"><input type="checkbox" checked data-i="' + i + '"><div><b>' + esc(x.name) + '</b>' +
        '<span>' + (x.freq ? '<span class="pill">' + esc(x.freq) + '</span>' + esc(FREQ[x.freq]) : esc(T('timing not clear'))) + (x.slots.length ? ' · ' + esc(x.slots.map(slotLabel).join(', ')) : '') + (x.food ? ' · ' + esc(foodText(x)) : '') + (x.duration ? ' · ' + esc(x.duration) : '') + '</span>' +
        (x.unsure ? '<span style="color:var(--red)">' + esc(T('Hard to read: please check')) + '</span>' : '') + '</div></label>').join('') +
      '<button class="btn" type="button" id="rxadd">' + esc(T('Add selected to {name}\'s list', {name: p.name})) + '</button>';
    say(T('I found {n} medicines for {name}. Check them against the prescription, then tap Add selected.', {n: rxFound.length, name: p.name}));
    $('#rxadd').addEventListener('click', (ev) => {
      const btn = ev.currentTarget;
      const pick = $$('#rxresult .rxi input:checked').map((c) => rxFound[+c.dataset.i]);
      for (const x of pick) {
        const same = p.meds.find((m) => m.name.toLowerCase() === x.name.toLowerCase());
        if (same) Object.assign(same, {freq: x.freq, slots: x.slots, food: x.food, purpose: same.purpose || x.purpose});
        else p.meds.push({id: newId('m'), name: x.name, purpose: x.purpose, slots: x.slots, freq: x.freq, food: x.food});
      }
      renderAll(); save('people');
      btn.textContent = T('✓ {n} added', {n: pick.length}); btn.disabled = true;
      say(T('{n} medicines added to {name}\'s list. Reminders are set.', {n: pick.length, name: p.name}));
    });
  } catch (err) { box.innerHTML = '<p class="flag caution">' + esc(aiError(err)) + '</p>'; say(aiError(err)); }
}

/* ---------- reminders (in-app while open; Android also gets real notifications) ---------- */
let rem = null, snoozeUntil = 0;
const dueDoses = (p, slot) => p.meds.filter((m) => m.slots.includes(slot) && !dayLog(p.id).taken[m.id + '|' + slot]);
function showReminder(p, slot, test) {
  let due = dueDoses(p, slot);
  if (!due.length && test) due = p.meds.filter((m) => m.slots.includes(slot));
  if (!due.length) { if (test) { const h = T('No medicines for {name} at this time', {name: p.name}); $('#remind').hidden = false; $('#remindh').textContent = h; $('#remindlist').innerHTML = ''; rem = null; say(h + '.'); } return; }
  rem = {pid: p.id, slot};
  const title = T('Medicine time for {name}', {name: p.name});
  $('#remindh').textContent = title + ' · ' + slotLabel(slot);
  $('#remindlist').innerHTML = due.map((m) => '<li>' + esc(m.purpose || m.name) + ' <span class="sub">(' + esc(m.name) + (m.food ? ', ' + esc(foodText(m)) : '') + ')</span></li>').join('');
  $('#remind').hidden = false;
  $('#remind').scrollIntoView({behavior: 'smooth', block: 'start'});
  const line = T('{name}, it is time for your {slot} medicine: {list}.', {name: p.name, slot: slotLabel(slot).toLowerCase(), list: due.map((m) => (m.purpose || m.name) + (m.food ? ', ' + foodText(m) : '')).join('; ')});
  speak(line); Platform.notify(title, line);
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
  if (rem) { const p = personById(rem.pid); if (p) { const lg = dayLog(p.id), t = nowHM(); for (const m of dueDoses(p, rem.slot)) lg.taken[m.id + '|' + rem.slot] = t; renderAll(); save('log'); say(T('Marked as taken for {name} at {time}.', {name: p.name, time: t})); } }
  $('#remind').hidden = true; rem = null;
  setTimeout(checkReminders, 4000);
});
$('#remlater').addEventListener('click', () => {
  if (rem) { const p = personById(rem.pid); if (p) { dayLog(p.id).reminded[rem.slot] = false; say(T('Okay. I will remind {name} again in 10 minutes.', {name: p.name})); } snoozeUntil = Date.now() + 10 * 60 * 1000; }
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
if (Platform.native) $('#remnote').textContent = T('Reminders arrive as phone notifications at these times, even when the app is closed.');

/* ---------- ask ---------- */
$('#askform').addEventListener('submit', async (e) => {
  e.preventDefault();
  const q = $('#q').value.trim(); if (!q) return;
  const p = P(), out = $('#answer'); out.hidden = false;
  if (!aiReady()) { out.textContent = SETUP_MSG; say(SETUP_MSG); return; }
  $('#askbtn').disabled = true; out.textContent = '…'; say(T('Let me check {name}\'s medicines.', {name: p.name}));
  const prompt = 'You are Dawai Dost, a kind and careful medicine helper for an elderly person in India named ' + p.name + '. Their medicine list (JSON): ' + medsForAI() +
    '\nThe question: """' + q + '"""\nAnswer in very simple ' + AI_LANG + (AI_LANG === 'English' ? '' : ' (in ' + AI_LANG + ' script; medicine names may stay as written)') + ', in at most 4 short sentences a 75-year-old understands. Use their list to spot risks. Never tell them to stop or change a prescribed medicine. If unsure or if there is any risk, say to ask their doctor or pharmacist. If it sounds like an emergency (chest pain, fainting, trouble breathing, overdose), tell them to call 112 or go to hospital now. Plain text only, no lists or markdown.';
  try {
    const r = await sample(prompt, {});
    out.textContent = r.text;
    const b = document.createElement('button'); b.type = 'button'; b.className = 'btn ghost small'; b.textContent = T('Listen again'); b.addEventListener('click', () => speak(r.text)); out.appendChild(b); speak(r.text);
  } catch (err) { out.textContent = aiError(err); say(aiError(err)); }
  $('#askbtn').disabled = false;
});

/* ---------- voice guide, help, dictation ---------- */
$('#vguide').addEventListener('click', () => { st.voice = !st.voice; renderHeader(); save('people'); if (st.voice) say(T('Voice guide is on. I will speak after every action.')); else stopTalk(); });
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
    $('#miclabel').textContent = micOn ? T('Listening… tap to stop') : T('Speak your question');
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
  if (m === 'none' && (c.mode === 'gemini' || c.mode === 'anthropic')) return {bad: true, t: T('Paste your API key below, then tap Test the AI.')};
  if (m === 'none' && c.mode === 'server') return {bad: true, t: T('Enter the server address below, then tap Test the AI.')};
  if (m === 'none') return {bad: true, t: T('AI is off. Scanning, prescriptions and Ask need an AI.')};
  if (m === 'server') return {bad: false, t: Platform.aiSettings.serverUrl ? T('Using a Dawai Dost server at {address}.', {address: Platform.aiSettings.serverUrl}) : srv ? T('Using a Dawai Dost server on this computer ({provider}, {model}).', {provider: srv.provider, model: srv.model}) : T('Using a Dawai Dost server.')};
  if (m === 'openai') return {bad: false, t: T('Using AI at {address}.', {address: Platform.aiSettings.baseUrl || 'http://localhost:11434/v1'})};
  return {bad: false, t: T('Using your {provider} key.', {provider: m === 'gemini' ? 'Gemini' : 'Claude'})};
}
function showModeFields(animate) {
  const checked = $('input[name=aimode]:checked'), mode = (checked || {}).value || 'auto';
  // The chosen method's details (key, address, model) and Save/Test slide in right under it.
  const fields = $('#aifields'), label = checked && checked.closest('label');
  if (label && label.nextElementSibling !== fields) label.after(fields);
  if (animate) { fields.classList.toggle('slide', false); void fields.offsetWidth; fields.classList.toggle('slide', true); }
  for (const id of ['f-server', 'f-base', 'f-key', 'f-model']) $('#' + id).hidden = !MODE_FIELDS[mode].includes(id);
  $('#keyhelp-gemini').hidden = mode !== 'gemini';
  $('#keyhelp-anthropic').hidden = mode !== 'anthropic';
  $('#aimodel').placeholder = MODEL_HINT[mode] || '';
}
// In the phone/laptop app there is no "server this page came from", so Automatic means nothing there.
if (Platform.native || /Electron/i.test(navigator.userAgent)) $('#mode-auto').hidden = true;
for (const b of $$('.reveal')) b.addEventListener('click', () => {
  const inp = document.getElementById(b.dataset.for), show = inp.type === 'password';
  inp.type = show ? 'text' : 'password'; b.textContent = show ? T('Hide') : T('Show'); b.setAttribute('aria-pressed', String(show));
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
/** Dot on the Settings button and a hint in the menu while no AI is set up. */
function markAI(bad) {
  $('#setbtn').classList.toggle('attn', !!bad); $('#aibtn').classList.toggle('attn', !!bad);
  $('#aihint').textContent = bad ? T('Not set up') : '';
}
/* ---------- settings menu (voice guide, theme, language, AI, help) ---------- */
const menu = $('#setmenu'), setbtn = $('#setbtn');
function closeMenu() { menu.hidden = true; setbtn.setAttribute('aria-expanded', 'false'); }
setbtn.addEventListener('click', (e) => { e.stopPropagation(); menu.hidden = !menu.hidden; setbtn.setAttribute('aria-expanded', String(!menu.hidden)); });
document.addEventListener('click', (e) => { if (!menu.hidden && !e.target.closest('#setmenu')) closeMenu(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !menu.hidden) { closeMenu(); setbtn.focus(); } });
menu.addEventListener('click', (e) => { const b = e.target.closest('button.mi'); if (b && b.id !== 'vguide') closeMenu(); });
function showTheme() { const t = window.DDTheme ? window.DDTheme.get() : 'auto'; for (const b of $$('[data-theme]')) b.setAttribute('aria-pressed', String(b.dataset.theme === t)); }
for (const b of $$('[data-theme]')) b.addEventListener('click', () => { if (window.DDTheme) window.DDTheme.set(b.dataset.theme); showTheme(); });
showTheme();
$('#aibtn').addEventListener('click', () => { fillAISettings(); $('#aiset').hidden = false; $('#aiset').scrollIntoView({behavior: 'smooth', block: 'start'}); });
$('#aiclose').addEventListener('click', () => { $('#aiset').hidden = true; });
for (const r of $$('input[name=aimode]')) r.addEventListener('change', () => showModeFields(true));
async function saveAI() {
  const mode = ($('input[name=aimode]:checked') || {}).value || 'auto';
  await Platform.saveAISettings({mode, serverUrl: $('#aiserver').value.trim(), token: $('#aitoken').value.trim(), baseUrl: $('#aibase').value.trim(), apiKey: $('#aikey').value.trim(), model: $('#aimodel').value.trim()});
  const s = aiStatusText(); $('#aistatus').textContent = s.t; $('#aistatus').classList.toggle('bad', s.bad);
  markAI(s.bad);
}
$('#aisave').addEventListener('click', async () => { await saveAI(); say(T('AI settings saved.')); });
$('#aitest').addEventListener('click', async (ev) => {
  const b = ev.currentTarget; b.disabled = true;
  await saveAI();
  $('#aistatus').textContent = T('Testing…'); $('#aistatus').classList.remove('bad');
  try { const t = await Platform.testAI(); $('#aistatus').textContent = T('The AI answered: “{reply}”. It works.', {reply: t}); say(T('The AI is working.')); }
  catch (e) { const known = e && ['not_configured', 'not_granted', 'bad_key', 'rate_limited'].includes(e.code);
    $('#aistatus').textContent = aiError(e) + (!known && e && e.message ? ' (' + e.message.slice(0, 160) + ')' : ''); $('#aistatus').classList.add('bad'); say(T('The AI did not answer.')); }
  b.disabled = false;
});

/* ---------- backup ---------- */
$('#bkcopy').addEventListener('click', async (ev) => {
  const btn = ev.currentTarget;
  const text = JSON.stringify({app: 'dawai-dost', v: 1, people: st.people, days: st.days, voice: st.voice});
  try { await navigator.clipboard.writeText(text); btn.textContent = T('✓ Copied'); }
  catch (e) { $('#bktext').hidden = false; $('#bktext').value = text; $('#bktext').select(); btn.textContent = T('Copy the text below'); }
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
    say(T('Backup restored.'));
  } catch (e) { say(T('That text is not a Dawai Dost backup.')); box.placeholder = T('That was not a Dawai Dost backup. Paste the copied text here.'); }
});

/* ---------- backups locked with the recovery code (js/backup.js) ---------- */
const Bk = window.DDBackup, K_BACKUP = 'dawai-backup';
let bk = {code: '', fileAt: 0};
const bkReady = Platform.store.get(K_BACKUP).then((v) => { if (v && typeof v === 'object') bk = Object.assign(bk, v); }).catch(() => {});
const saveBk = () => Platform.store.set(K_BACKUP, bk).catch(() => {});
/** This phone's recovery code; made the first time it is needed. */
async function recoveryCode(create) {
  await bkReady;
  if (!bk.code && create) { bk.code = Bk.makeCode(); await saveBk(); }
  return bk.code;
}
async function adoptCode(code) { await bkReady; bk.code = Bk.showCode(code); await saveBk(); showCodeBox(false); }
const exportAll = () => ({app: 'dawai-dost', v: 2, people: st.people, days: st.days, voice: st.voice, at: Date.now()});
/** One person and their log, for the hospital backup. */
function exportPerson(pid) {
  const p = personById(pid); if (!p) return null;
  const days = {};
  for (const [d, v] of Object.entries(st.days)) if (v[pid]) days[d] = v[pid];
  return {app: 'dawai-dost', v: 2, kind: 'person', person: {name: p.name, relation: p.relation || '', meds: p.meds, times: p.times}, days};
}
/** Put a backed-up person into the person "targetPid" on this phone (their hospital link stays). */
function restorePerson(targetPid, d) {
  const p = personById(targetPid);
  if (!p || !d || d.app !== 'dawai-dost' || !d.person) throw Object.assign(new Error(T('This is not a Dawai Dost backup.')), {code: 'bad_backup'});
  Object.assign(p, {name: String(d.person.name || p.name), relation: REL.some((r) => r[0] === d.person.relation) ? d.person.relation : (p.relation || ''),
    meds: cleanMeds(d.person.meds), times: cleanTimes(d.person.times)});
  for (const [date, lg] of Object.entries(d.days || {})) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !lg || typeof lg !== 'object') continue;
    st.days[date] = st.days[date] || {};
    const cur = st.days[date][targetPid] || {taken: {}, reminded: {}};
    st.days[date][targetPid] = {taken: Object.assign({}, lg.taken || {}, cur.taken), reminded: Object.assign({}, lg.reminded || {}, cur.reminded)};
  }
  save('people'); save('log'); renderAll();
  return p;
}
/** Ask for the recovery code. Resolves with an unlocked value, or null if cancelled. */
function askCodeAndUnlock(text, message) {
  const box = $('#rc-ask'), inp = $('#rc-input'), errEl = $('#rc-ask-err');
  return new Promise((resolve) => {
    $('#rc-ask-text').textContent = message; errEl.textContent = ''; inp.value = '';
    box.hidden = false; box.scrollIntoView({behavior: 'smooth', block: 'center'}); inp.focus();
    say(message);
    const done = (v) => { box.hidden = true; $('#rc-ok').onclick = null; $('#rc-cancel').onclick = null; resolve(v); };
    $('#rc-cancel').onclick = () => done(null);
    $('#rc-ok').onclick = async () => {
      const code = inp.value;
      if (!Bk.validCode(code)) { errEl.textContent = T('The code has 16 letters and numbers, like ABCD-EFGH-JKMN-PQRS.'); return; }
      $('#rc-ok').disabled = true; errEl.textContent = T('Opening…');
      try { const v = await Bk.unlock(text, code); await adoptCode(code); done(v); }
      catch (e) { errEl.textContent = e.code === 'wrong_code' ? T('That code does not open this backup. Check it and try again.') : T('This backup is damaged.'); say(errEl.textContent); }
      $('#rc-ok').disabled = false;
    };
  });
}
function showCodeBox(reveal) {
  $('#rc-code').textContent = reveal && bk.code ? bk.code : (bk.code ? '••••-••••-••••-••••' : T('Not made yet'));
  $('#rc-show').textContent = reveal ? T('Hide the code') : T('Show the code');
  $('#rc-show').dataset.on = reveal ? '1' : '';
}
function bkHint() {
  const old = !bk.fileAt || Date.now() - bk.fileAt > 30 * 864e5;
  $('#bkhint').textContent = old ? T('Not saved recently') : '';
  $('#bkfilestatus').textContent = bk.fileAt ? T('Last backup file: {date}', {date: dateText(new Date(bk.fileAt), {day: 'numeric', month: 'short', year: 'numeric'})}) : '';
}
bkReady.then(bkHint);
$('#bkbtn').addEventListener('click', async () => {
  await recoveryCode(true);
  showCodeBox(false); bkHint();
  const links = (window.CareLink && window.CareLink.links) || [];
  const on = links.filter((l) => l.backup);
  $('#bkfacility').textContent = on.length ? T('Kept at: {list}', {list: andList(on.map((l) => l.orgName + ' (' + ((personById(l.personId) || {}).name || '') + ')'))}) : T('Not turned on for any hospital yet.');
  $('#backupcard').hidden = false; $('#backupcard').scrollIntoView({behavior: 'smooth', block: 'start'});
  say(T('Backup. Save a backup file and keep it in Google Drive or WhatsApp. Keep your recovery code safe.'));
});
$('#bkclose').addEventListener('click', () => { $('#backupcard').hidden = true; });
$('#rc-show').addEventListener('click', async () => { await recoveryCode(true); showCodeBox(!$('#rc-show').dataset.on); });
$('#rc-copy').addEventListener('click', async (ev) => {
  const btn = ev.currentTarget, code = await recoveryCode(true);
  try { await navigator.clipboard.writeText(code); btn.textContent = T('✓ Copied'); } catch (e) { showCodeBox(true); }
});
/** Save text as a file: share sheet on phones (Drive, WhatsApp, email…), a normal download elsewhere. */
async function saveFile(name, text) {
  const FS = Platform.plugin && Platform.plugin('Filesystem'), Share = Platform.plugin && Platform.plugin('Share');
  if (Platform.native && FS && Share) {
    const r = await FS.writeFile({path: name, data: text, directory: 'CACHE', encoding: 'utf8'});
    await Share.share({title: T('Dawai Dost backup'), files: [r.uri], dialogTitle: T('Save the backup to…')});
    return 'shared';
  }
  const blob = new Blob([text], {type: 'application/octet-stream'});
  try {
    const file = new File([blob], name, {type: 'application/octet-stream'});
    if (!/Electron/i.test(navigator.userAgent) && /Android|iPhone|iPad/i.test(navigator.userAgent) && navigator.canShare && navigator.canShare({files: [file]})) {
      await navigator.share({files: [file], title: T('Dawai Dost backup')}); return 'shared';
    }
  } catch (e) { if (e && e.name === 'AbortError') return 'cancelled'; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  return 'downloaded';
}
$('#bkfile').addEventListener('click', async (ev) => {
  const btn = ev.currentTarget; btn.disabled = true;
  try {
    const text = await Bk.lock(exportAll(), await recoveryCode(true));
    const how = await saveFile('dawai-dost-backup-' + today() + '.ddbackup', text);
    if (how !== 'cancelled') { bk.fileAt = Date.now(); await saveBk(); bkHint(); say(T('Backup file made. Keep it in Google Drive or WhatsApp, and keep your recovery code safe.')); }
  } catch (e) { $('#bkfilestatus').textContent = T('Could not make the backup file: {error}', {error: e.message || e}); }
  btn.disabled = false;
});
$('#bkopen').addEventListener('change', async (ev) => {
  const file = ev.target.files && ev.target.files[0]; ev.target.value = ''; if (!file) return;
  const status = $('#bkfilestatus');
  try {
    const text = (await file.text()).trim();
    let d;
    if (Bk.isLocked(text)) { d = await askCodeAndUnlock(text, T('This backup file is locked. Type the recovery code that was shown when it was made.')); if (!d) return; }
    else d = JSON.parse(text);
    if (!d || d.app !== 'dawai-dost') throw new Error(T('This is not a Dawai Dost backup.'));
    if (d.kind === 'person') { restorePerson(P().id, d); status.textContent = T('Restored {name}.', {name: P().name}); say(status.textContent); return; }
    if (!Array.isArray(d.people) || !d.people.length) throw new Error(T('This is not a Dawai Dost backup.'));
    if (!confirm(T('Replace everything on this phone with this backup ({n} people)?', {n: d.people.length}))) return;
    applyLoaded({people: d.people, voice: d.voice, active: d.people[0].id}, {days: d.days});
    save('people'); save('log'); renderAll();
    status.textContent = T('Backup restored.'); say(T('Backup restored.'));
  } catch (e) { status.textContent = e.message || String(e); say(status.textContent); }
});

/* ---------- voice for reading aloud: tell people when their language's voice is missing, help download it ---------- */
const VLANG = Platform.voiceLang || {code: 'en'};
const VNAME = (window.DDI18N && window.DDI18N.lang && window.DDI18N.lang.name) || 'English';
const VALT = (() => { const a = VLANG.alt && (window.DDI18N.LANGS || []).find((l) => l.voice === VLANG.alt); return a ? a.name : 'English'; })();
async function showVoice(open) {
  const r = await Platform.voiceStatus();
  $('#voicehint').textContent = r.have === 'own' ? T('Ready') : T('Not on this device');
  const skip = localStorage.getItem('dd-voice-skip-' + VLANG.code);
  if (!open && (r.have === 'own' || skip)) return r;
  const text = $('#vc-text'), steps = $('#vc-steps'), get = $('#vc-get');
  const li = (a) => a.map((x) => '<li>' + esc(x) + '</li>').join('');
  if (r.have === 'own') text.textContent = T('Reading aloud in {language} is ready.', {language: VNAME});
  else if (r.have === 'alt') text.textContent = T('This device has no {language} voice, so reading aloud uses the {other} voice.', {language: VNAME, other: VALT});
  else text.textContent = T('This device does not have the {language} voice yet, so reading aloud is in English.', {language: VNAME});
  get.hidden = r.have === 'own' || !r.canInstall;
  let st = [];
  if (r.have !== 'own') {
    if (r.where === 'android') st = [T('Tap Download the voice.'), T('Find {language} in the list and tap the download arrow. Only this one language is downloaded.', {language: VNAME}), T('Come back here and tap Check again.')].concat(r.google ? [] : [T('If {language} is not in the list: in phone Settings, search Text-to-speech and choose Speech Services by Google as the engine. Then try again.', {language: VNAME})]);
    else if (r.where === 'web-android') st = [T('Open phone Settings and search Text-to-speech.'), T('Choose Speech Services by Google, tap its settings, then Install voice data.'), T('Find {language} and tap the download arrow. Then come back and tap Check again.', {language: VNAME})];
    else if (r.where === 'windows') st = (r.edge ? [] : [T('Open this website in Microsoft Edge: it has free voices for most Indian languages.')]).concat([T('Or: Windows Settings, then Time and language, then Speech, then Add voices. Add {language}.', {language: VNAME}), T('Close and reopen the app, then tap Check again.')]);
    else st = [T('Add the {language} voice in your device settings, then tap Check again.', {language: VNAME})];
  }
  steps.innerHTML = li(st); steps.hidden = !st.length;
  $('#voicecard').hidden = false;
  if (open) $('#voicecard').scrollIntoView({behavior: 'smooth', block: 'start'});
  return r;
}
$('#voicebtn').addEventListener('click', () => { closeMenu(); showVoice(true); });
$('#vc-get').addEventListener('click', async () => { if (!(await Platform.installVoice())) say(T('Could not open the voice download screen.')); });
$('#vc-check').addEventListener('click', async () => { const r = await showVoice(true); say(r.have === 'own' ? T('Reading aloud in {language} is ready.', {language: VNAME}) : $('#vc-text').textContent); });
$('#vc-test').addEventListener('click', () => Platform.speak(T('Hello! This is how I will read your medicines aloud.')));
$('#vc-later').addEventListener('click', () => { $('#voicecard').hidden = true; localStorage.setItem('dd-voice-skip-' + VLANG.code, '1'); });
// When a language is chosen the page reloads; check that language's voice once (not before the language is picked).
if (window.DDI18N && window.DDI18N.chosen && window.DDI18N.chosen()) setTimeout(() => showVoice(false).catch(() => {}), 1200);
// Coming back from the download screen: check again by itself.
document.addEventListener('visibilitychange', () => { if (!document.hidden && !$('#voicecard').hidden) showVoice(true).catch(() => {}); });

/* ---------- "A new version is ready" (Android and Windows apps; the website updates itself) ---------- */
(async function checkUpdate() {
  const inApp = Platform.native || /Electron/i.test(navigator.userAgent), cur = window.DD_VERSION;
  if (!inApp || !cur) return;
  try {
    const skip = JSON.parse(localStorage.getItem('dd-update-later') || '{}');
    const res = await fetch('https://api.github.com/repos/epipulse/dawai-dost/releases/latest', {headers: {Accept: 'application/vnd.github+json'}});
    if (!res.ok) return;
    const tag = String((await res.json()).tag_name || '');
    const num = (v) => (/(\d+)\.(\d+)\.(\d+)/.exec(v) || [0, 0, 0, 0]).slice(1).map(Number);
    const [a, b] = [num(tag), num(cur)];
    const newer = a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
    if (newer <= 0 || (skip.v === tag && Date.now() - skip.at < 3 * 864e5)) return;
    const staff = window.DDMode && window.DDMode.isStaff;
    const file = /Electron/i.test(navigator.userAgent) ? 'DawaiDostCare-Setup.exe' : staff ? 'DawaiDostCare.apk' : 'DawaiDost.apk';
    $('#up-ver').textContent = tag;
    $('#up-get').href = 'https://github.com/epipulse/dawai-dost/releases/latest/download/' + file;
    $('#update').hidden = false;
    $('#up-later').onclick = () => { $('#update').hidden = true; localStorage.setItem('dd-update-later', JSON.stringify({v: tag, at: Date.now()})); };
  } catch (e) { /* offline: try next time */ }
})();

/* ---------- three steps ---------- */
const PAGES = ['person', 'medicines', 'today-page'];
const PAGE_WORDS = {
  person: () => T('Step 1 of 3. Choose the person. Tap a name, or tap plus to add a new person. Then tap the Next button at the bottom.'),
  medicines: () => T('Step 2 of 3. Medicines for {name}. Add the doctor\'s prescription with a photo or a PDF, or add medicines one by one. You can also set reminder times. Then tap Next.', {name: P().name}),
  'today-page': () => T('Step 3 of 3. Today for {name}. Use the big camera button before taking a tablet. Below it is today\'s list, and the medicine log.', {name: P().name})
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
    const ppl = (Array.isArray(pp.people) ? pp.people : []).filter((x) => x && x.id && x.name).map((x) => ({id: String(x.id), name: String(x.name), relation: REL.some((r) => r[0] === x.relation) ? x.relation : '', meds: cleanMeds(x.meds), times: cleanTimes(x.times)}));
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
    $('#savenote').textContent = T('Saved on this device.');
    renderAll();
    if (pp) Platform.scheduleReminders(st.people, DEF_TIMES);
  } catch (e) { $('#savenote').textContent = T('Could not load your saved lists. Changes will stay on this screen only.'); }
  await Platform.loadAISettings();
  markAI(Platform.aiMode === 'none');
})();

/* ---------- "Get Dawai Dost": APK download on the website, website link inside the apps ---------- */
(function () {
  const SITE = 'https://epipulse.github.io/dawai-dost/';
  const APK = 'https://github.com/epipulse/dawai-dost/releases/latest/download/DawaiDost.apk';
  const inApp = Platform.native || /Electron/i.test(navigator.userAgent);
  $('#ga-web').hidden = inApp;
  $('#ga-app').hidden = !inApp;
  $('#ga-share').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    const text = T('Dawai Dost: medicine reminders and helper. Website: {site} Android app: {apk}', {site: SITE, apk: APK});
    try { if (navigator.share) { await navigator.share({title: 'Dawai Dost', text, url: SITE}); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(text); btn.textContent = T('✓ Link copied'); } catch (e) { say(T('Website: {site}', {site: SITE})); }
  });
})();

/* ---------- for js/carelink-ui.js (hospital links) ---------- */
window.DDApp = {
  get people() { return st.people; }, current: P, personById, renderAll, say, esc,
  recoveryCode, exportPerson, restorePerson, askCodeAndUnlock, dateText,
  savePeople: () => save('people'), onRender: (fn) => renderHooks.push(fn)
};

/* ---------- installable on laptops (PWA) ---------- */
if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol) && !Platform.native && !/Electron/i.test(navigator.userAgent)) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
})();
