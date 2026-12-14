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
function pruneDays() {
  const keep = new Set([...Array(31)].map((_, i) => { const d = new Date(); d.setDate(d.getDate() - i); return dstr(d); }));
  let moved = false;
  for (const k of Object.keys(st.days)) {
    if (keep.has(k)) continue;
    for (const [pid, lg] of Object.entries(st.days[k])) { const p = personById(pid); if (p && lg && lg.taken) { p.stats = Object.assign({}, p.stats); p.stats.old = (p.stats.old || 0) + Object.keys(lg.taken).length; moved = true; } }
    delete st.days[k];
  }
  if (moved) Platform.store.set(K_PEOPLE, {voice: st.voice, active: st.active, people: st.people}).catch(() => {});
}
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
/** "Expires Mar 2027" / "Course ends 12 Jan" pills; red when the strip has expired or the course is over. */
function medDates(m) {
  let h = '';
  if (/^\d{4}-\d{2}$/.test(m.expiry || '')) {
    const [y, mo] = m.expiry.split('-').map(Number), end = new Date(y, mo, 0, 23, 59), left = (end - Date.now()) / 864e5;
    const txt = dateText(new Date(y, mo - 1, 1), {month: 'short', year: 'numeric'});
    h += ' · <span class="pill' + (left < 0 ? ' bad' : left < 31 ? ' warn' : '') + '">' + esc(left < 0 ? T('Expired {date}', {date: txt}) : T('Expires {date}', {date: txt})) + '</span>';
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(m.until || '')) {
    const [y, mo, d] = m.until.split('-').map(Number), end = new Date(y, mo - 1, d, 23, 59);
    h += ' · <span class="pill' + (end < Date.now() ? ' bad' : '') + '">' + esc((end < Date.now() ? T('Course ended {date}') : T('Course ends {date}')).replace('{date}', dateText(end, {day: 'numeric', month: 'short'}))) + '</span>';
  }
  return h;
}
/** "30 days", "2 weeks", "3 months" -> the last day, from today. */
function untilFrom(duration) {
  const m = String(duration || '').match(/(\d+)\s*(d|day|days|w|wk|week|weeks|m|mo|month|months)\b/i); if (!m) return '';
  const n = +m[1], u = m[2][0].toLowerCase(), d = new Date();
  if (u === 'd') d.setDate(d.getDate() + n - 1); else if (u === 'w') d.setDate(d.getDate() + n * 7 - 1); else d.setMonth(d.getMonth() + n);
  return dstr(d);
}
function renderMeds() {
  const p = P();
  $('#medlist').innerHTML = p.meds.map((m) =>
    '<div class="med"><div class="t"><b>' + (isHabit(m) ? '🌱 ' : '') + esc(m.name) + '</b><span>' + (isHabit(m) ? '<span class="pill">' + esc(T('Healthy habit')) + '</span>' : '') + (m.freq ? '<span class="pill">' + esc(m.freq) + '</span>' : '') + esc(m.purpose || '') + ' · ' + esc(m.slots.length ? m.slots.map(slotLabel).join(', ') : T('only when needed')) + (m.food ? ' · ' + esc(foodText(m)) : '') + medDates(m) + '</span></div>' +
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
  st.active = pid; $('#result').hidden = true; $('#rxresult').hidden = true; $('#answer').hidden = true;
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
/* The app starts with a placeholder "Person 1". It is only a placeholder while it is still empty:
   default name, no medicines, nothing ticked, no reminders, no hospital link. */
const linkedPids = () => new Set(((window.CareLink && window.CareLink.links) || []).map((l) => l.personId));
function isPlaceholder(x) {
  return !!x && (x.name === T('Person {n}', {n: 1}) || x.name === 'Person 1') && !x.meds.length && !(x.appts || []).length && !(x.control || []).length &&
    !Object.values(st.days).some((d) => d[x.id] && Object.keys(d[x.id].taken || {}).length) && !linkedPids().has(x.id);
}
/** Once real people exist, an empty placeholder "Person 1" is taken off the list. */
function tidyPeople() {
  if (st.people.length < 2) return false;
  const keep = st.people.filter((x) => !isPlaceholder(x));
  if (!keep.length || keep.length === st.people.length) return false;
  st.people = keep;
  if (!st.people.some((x) => x.id === st.active)) st.active = st.people[0].id;
  renderAll(); save('people');
  return true;
}
$('#addperson').addEventListener('submit', (e) => {
  e.preventDefault();
  const name = $('#newname').value.trim(); if (!name) return;
  if (st.people.some((x) => x.name.toLowerCase() === name.toLowerCase()) && !confirm(T('{name} is already on the list. Add another person with the same name?', {name}))) return;
  const p = {id: newId('p'), name, relation: $('#newrel').value, meds: [], times: {...DEF_TIMES}};
  // The first real person takes the place of the empty placeholder.
  if (st.people.length === 1 && isPlaceholder(st.people[0])) st.people = [];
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
$('#delperson').addEventListener('click', async () => {
  if (st.people.length < 2) return;
  const p = P();
  const links = ((window.CareLink && window.CareLink.links) || []).filter((l) => l.personId === p.id);
  say(T('Do you want to remove {name}?', {name: p.name}));
  const msg = T('Remove {name} from this phone?', {name: p.name}) + '\n\n' +
    T('Their medicines ({n}), reminders and medicine log will be deleted. This cannot be undone.', {n: p.meds.length}) +
    (links.length ? '\n' + T('Their link with {org} will also be removed.', {org: links.map((l) => l.orgName).join(', ')}) : '') +
    '\n\n' + T('Tip: save a backup first (⚙ Settings → Backup).');
  if (!confirm(msg)) return;
  for (const l of links) { try { await window.CareLink.unlink(l.orgId, l.personId); } catch (e) { /* the link goes when the person goes */ } }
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
  addMed(name, $('#mpurp').value, slots, $('#mhabit').checked ? {kind: 'habit'} : null);
  $('#mhabit').checked = false;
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
    '"expiry": the expiry date exactly as printed after EXP or Expiry (like "03/2027", "MAR 2027", "12-26"), or "" if you cannot see it clearly. Do not guess.\n' +
    'Rules: words a 75-year-old understands' + (L === 'English' ? '' : ', written in ' + L + ' script; keep the JSON keys and the values "none", "caution", "danger" in English') + '. Use "danger" only for well-known serious interactions or the same drug twice under another name. Never tell them to stop or change a prescribed medicine; if there is any risk, tell them to ask their doctor or pharmacist before taking it.';
  try { showScan(await sample.json(prompt, {images: imgs}), src, p.id); }
  catch (err) { box.innerHTML = '<p class="flag caution">' + esc(aiError(err)) + '</p>'; say(aiError(err)); }
}

// Expiry printed on strips: MM/YYYY, MM/YY, MON YYYY, MON-YY, DD/MM/YYYY. Medicines expire at the END of that month.
const MONTHS = {jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12};
function parseExpiry(txt) {
  const t = String(txt || '').toLowerCase().replace(/exp(iry)?\.?|use before|:/g, ' ').trim();
  let m = null, y = null, k;
  if ((k = /(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})/.exec(t))) { m = +k[2]; y = +k[3]; }
  else if ((k = /(\d{1,2})[\/.\-\s](\d{2,4})/.exec(t))) { m = +k[1]; y = +k[2]; }
  else if ((k = /([a-z]{3,4})[a-z]*[\s.\-\/]*(\d{2,4})/.exec(t)) && MONTHS[k[1]]) { m = MONTHS[k[1]]; y = +k[2]; }
  if (!m || !y || m < 1 || m > 12) return null;
  if (y < 100) y += 2000;
  if (y < 2000 || y > 2100) return null;
  const end = new Date(y, m, 0, 23, 59, 59); // last day of that month
  return {end, label: pad(m) + '/' + y};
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
  const ex = parseExpiry(r.expiry), daysLeft = ex ? Math.floor((ex.end - Date.now()) / 864e5) : null;
  if ((ex && daysLeft < 0) || (!ex && r.expired === true)) {
    const h = T('This medicine has expired. Do not take it.');
    html += '<div class="flag danger"><span class="h">' + esc(h) + '</span><span>' + esc(ex ? T('Expiry on the strip: {date}.', {date: ex.label}) : T('The expiry date on the strip has passed.')) + ' ' + esc(T('Check the date on the strip yourself, and ask your pharmacist.')) + '</span></div>'; lines.push(h);
  } else if (ex && daysLeft <= 60) {
    const h = T('This medicine expires soon: {date}.', {date: ex.label});
    html += '<div class="flag caution"><span class="h">' + esc(h) + '</span><span>' + esc(T('Check the date on the strip yourself, and ask your pharmacist.')) + '</span></div>'; lines.push(h);
  } else if (ex) {
    html += '<p class="note">' + esc(T('Expiry on the strip: {date}.', {date: ex.label})) + ' ' + esc(T('Check the date on the strip yourself too.')) + '</p>';
  } else {
    const h = T('The expiry date could not be read. Look for EXP on the strip and check it yourself.');
    html += '<div class="flag caution"><span class="h">' + esc(h) + '</span></div>'; lines.push(h);
  }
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
  if ($('#addscan')) $('#addscan').addEventListener('click', (ev) => {
    if (!confirm(T('Please check before adding: is the name on the strip "{med}", and did a doctor prescribe it for {name}?', {med: r.name, name: p.name}))) return;
    const btn = ev.currentTarget; addMed(r.name, r.purpose, [slotNow()], {src: 'scan'}); btn.textContent = T('✓ Added'); btn.disabled = true; say(T('{med} added to {name}\'s list.', {med: r.name, name: p.name})); });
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
      rxFound.map((x, i) => '<label class="rxi"><input type="checkbox"' + (x.unsure ? '' : ' checked') + ' data-i="' + i + '"><div><b>' + esc(x.name) + '</b>' +
        '<span>' + (x.freq ? '<span class="pill">' + esc(x.freq) + '</span>' + esc(FREQ[x.freq]) : esc(T('timing not clear'))) + (x.slots.length ? ' · ' + esc(x.slots.map(slotLabel).join(', ')) : '') + (x.food ? ' · ' + esc(foodText(x)) : '') + (x.duration ? ' · ' + esc(x.duration) : '') + '</span>' +
        (x.unsure ? '<span style="color:var(--red)">' + esc(T('Hard to read: please check')) + '</span>' : '') + '</div></label>').join('') +
      '<label class="habit rxok"><input type="checkbox" id="rxok"> <span>' + esc(T('I have checked each medicine, dose and time against the prescription.')) + '</span></label>' +
      '<button class="btn" type="button" id="rxadd" disabled>' + esc(T('Add selected to {name}\'s list', {name: p.name})) + '</button>';
    say(T('I found {n} medicines for {name}. Check them against the prescription, then tap Add selected.', {n: rxFound.length, name: p.name}));
    $('#rxok').addEventListener('change', () => { $('#rxadd').disabled = !$('#rxok').checked; });
    $('#rxadd').addEventListener('click', (ev) => {
      const btn = ev.currentTarget;
      if (!$('#rxok').checked) return;
      const pick = $$('#rxresult .rxi input:checked').map((c) => rxFound[+c.dataset.i]);
      for (const x of pick) {
        const same = p.meds.find((m) => m.name.toLowerCase() === x.name.toLowerCase());
        if (same) Object.assign(same, {freq: x.freq, slots: x.slots, food: x.food, purpose: same.purpose || x.purpose});
        else p.meds.push({id: newId('m'), name: x.name, purpose: x.purpose, slots: x.slots, freq: x.freq, food: x.food, src: 'rx'});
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
function checkAppts() {
  const d = new Date(), tday = dstr(d), now = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  for (const p of st.people) for (const a of p.appts || []) {
    if (a.alerted || a.date !== tday || a.time > now) continue;
    a.alerted = true; save('people');
    const what = apptLabel(a.kind);
    const msg = T('{what} for {name} today at {time}.', {what, name: p.name, time: a.time}) + (a.note ? ' ' + a.note : '');
    Platform.notify(what + (a.org ? ' · ' + a.org : ''), msg);
    say(msg);
    return;
  }
}
setInterval(checkAppts, 30000); setTimeout(checkAppts, 5000);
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
  return {app: 'dawai-dost', v: 2, kind: 'person', person: {name: p.name, relation: p.relation || '', meds: p.meds, times: p.times, stats: p.stats, control: p.control || [], appts: p.appts || []}, days};
}
/** Put a backed-up person into the person "targetPid" on this phone (their hospital link stays). */
function restorePerson(targetPid, d) {
  const p = personById(targetPid);
  if (!p || !d || d.app !== 'dawai-dost' || !d.person) throw Object.assign(new Error(T('This is not a Dawai Dost backup.')), {code: 'bad_backup'});
  Object.assign(p, {name: String(d.person.name || p.name), relation: REL.some((r) => r[0] === d.person.relation) ? d.person.relation : (p.relation || ''),
    meds: cleanMeds(d.person.meds), times: cleanTimes(d.person.times), stats: cleanStats(d.person.stats) || p.stats, control: cleanControl(d.person.control), appts: cleanAppts(d.person.appts)});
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
  const blob = new Blob([text], {type: 'text/plain'});
  try {
    const file = new File([blob], name, {type: 'text/plain'});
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
    const how = await saveFile('dawai-dost-backup-' + today() + '.txt', text);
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

/* ---------- badges: medicine streak, doses, healthy habits, conditions under control; share as a picture ---------- */
// The log keeps only 31 days, so each person keeps a small running record in p.stats:
// cur/best = medicine streak (days in a row with every medicine ticked), hcur/hbest = healthy-habit streak,
// last = the last finished day already counted, old = doses ticked on days that were cleared from the log, seen = badges already shown.
const addDays = (ds, n) => { const d = new Date(ds + 'T12:00:00'); d.setDate(d.getDate() + n); return dstr(d); };
function isHabit(m) { return m.kind === 'habit'; }
function dayDone(p, date, habits) {
  const lg = (st.days[date] || {})[p.id];
  let total = 0, done = 0;
  for (const m of p.meds) { if (isHabit(m) !== habits) continue; for (const s of m.slots) { total++; if (lg && lg.taken && lg.taken[m.id + '|' + s]) done++; } }
  return total ? done >= total : null; // null: nothing planned that day
}
function bdStats(p) {
  const s = p.stats = Object.assign({cur: 0, best: 0, hcur: 0, hbest: 0, last: '', old: 0, seen: []}, p.stats || {});
  const before = s.last, yday = addDays(today(), -1);
  let d = s.last ? addDays(s.last, 1) : (Object.keys(st.days).filter((k) => st.days[k][p.id]).sort()[0] || today());
  for (let n = 0; d <= yday && n < 400; n++) {
    const a = dayDone(p, d, false), h = dayDone(p, d, true);
    if (a !== null) { s.cur = a ? s.cur + 1 : 0; s.best = Math.max(s.best, s.cur); }
    if (h !== null) { s.hcur = h ? s.hcur + 1 : 0; s.hbest = Math.max(s.hbest, s.hcur); }
    s.last = d; d = addDays(d, 1);
  }
  const streak = s.cur + (dayDone(p, today(), false) ? 1 : 0), hstreak = s.hcur + (dayDone(p, today(), true) ? 1 : 0);
  let doses = s.old;
  for (const k of Object.keys(st.days)) { const lg = st.days[k][p.id]; if (lg && lg.taken) doses += Object.keys(lg.taken).length; }
  return {streak, best: Math.max(s.best, streak), hstreak, hbest: Math.max(s.hbest, hstreak), doses, changed: s.last !== before};
}
const CTL = {bp: () => T('Blood pressure'), sugar: () => T('Blood sugar (diabetes)'), thyroid: () => T('Thyroid'), chol: () => T('Cholesterol'), asthma: () => T('Asthma'), weight: () => T('Weight')};
const ctlName = (c) => (c.what === 'other' ? c.label : (CTL[c.what] || (() => c.label || ''))());
const monthsSince = (ds) => { const a = new Date(ds + 'T12:00:00'), b = new Date(); return (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth() - (b.getDate() < a.getDate() ? 1 : 0); };
const spanText = (m) => (m < 12 ? T('{n} months', {n: m}) : m < 24 ? T('1 year') : m % 12 === 0 ? T('{n} years', {n: m / 12}) : T('{n} years', {n: Math.floor(m / 12)}));
// Every badge: kind, the number needed, a playful emoji, a title.
const BADGES = [
  ['streak', 3, '🐣', () => T('Hatched a habit')], ['streak', 7, '😎', () => T('One cool week')], ['streak', 14, '🐯', () => T('Tiger fortnight')],
  ['streak', 30, '🦸', () => T('Medicine superhero')], ['streak', 60, '🥷', () => T('Never-miss ninja')], ['streak', 100, '💯', () => T('Century!')],
  ['streak', 180, '🚀', () => T('Half-year rocket')], ['streak', 365, '👑', () => T('Royal year')],
  ['doses', 50, '🎯', () => T('Bullseye 50')], ['doses', 200, '🐿️', () => T('Busy squirrel')], ['doses', 500, '🏆', () => T('Five hundred club')], ['doses', 1000, '🐘', () => T('Elephant memory')],
  ['habit', 7, '🐢', () => T('Slow and steady')], ['habit', 21, '🌱', () => T('Habit sprouted')], ['habit', 30, '🧘', () => T('Zen month')], ['habit', 100, '🦚', () => T('Proud peacock')],
  ['control', 6, '🛡️', () => T('Half a year in check')], ['control', 12, '🤠', () => T('Tamed for a year')], ['control', 24, '🦁', () => T('Two-year lion')],
  ['control', 36, '🐉', () => T('Three-year dragon')], ['control', 60, '🏔️', () => T('Five-year mountain')], ['control', 120, '🌟', () => T('Ten-year legend')]
];
const bdDesc = (kind, n, what) => (kind === 'streak' ? T('{n} days in a row: every medicine taken', {n}) : kind === 'doses' ? T('{n} doses taken on time', {n})
  : kind === 'habit' ? T('{n} days in a row of healthy habits', {n}) : T('{what} under control for {time}', {what, time: spanText(n)}));
function bdList(p) {
  const s = bdStats(p), out = [];
  const have = {streak: s.best, doses: s.doses, habit: s.hbest};
  for (const [kind, n, e, t] of BADGES) {
    if (kind === 'control') continue;
    if (kind === 'habit' && !p.meds.some(isHabit) && !s.hbest) continue;
    out.push({id: kind + n, kind, n, e, title: t(), desc: bdDesc(kind, n), got: have[kind] >= n, left: n - have[kind]});
  }
  for (const c of p.control || []) {
    const m = monthsSince(c.since), what = ctlName(c);
    for (const [kind, n, e, t] of BADGES) if (kind === 'control') out.push({id: 'c' + c.id + n, kind, n, e, title: t(), desc: bdDesc(kind, n, what), got: m >= n, left: n - m, what});
  }
  return {s, list: out};
}
let bdCur = null, bdPhoto = null;
function renderBadges() {
  const p = P(), {s, list} = bdList(p);
  if (s.changed) save('people');
  // 🔥 at the top: the medicine streak of the person on screen
  $('#streakchip').hidden = !p.meds.some((m) => !isHabit(m) && m.slots.length);
  $('#streakn').textContent = s.streak;
  $('#streakchip').setAttribute('aria-label', T('Medicine streak: {n} days in a row', {n: s.streak}));
  const parts = [T('🔥 Medicine streak: {n} days in a row. Best: {best}.', {n: s.streak, best: s.best})];
  if (p.meds.some(isHabit)) parts.push(T('🌱 Healthy habits: {n} days in a row.', {n: s.hstreak}));
  parts.push(T('💊 {n} doses taken.', {n: s.doses}));
  $('#bd-streak').textContent = parts.join(' ');
  // earned badges, then the next one of each kind (greyed, with how much is left)
  const got = list.filter((b) => b.got), next = [];
  const seenKind = new Set();
  for (const b of list) { const k = b.kind + (b.what || ''); if (!b.got && !seenKind.has(k)) { seenKind.add(k); next.push(b); } }
  const unit = (b) => (b.kind === 'doses' ? T('{n} more doses', {n: b.left}) : b.kind === 'control' ? T('{n} more months', {n: b.left}) : T('{n} more days', {n: b.left}));
  const fresh = got.filter((b) => !p.stats.seen.includes(b.id));
  $('#bd-grid').innerHTML = got.map((b) => '<button type="button" class="badge' + (fresh.includes(b) ? ' new' : '') + '" data-bid="' + esc(b.id) + '"><i aria-hidden="true">' + b.e + '</i><b>' + esc(b.title) + '</b><small>' + esc(b.desc) + '</small><span class="shr">' + esc(T('Share')) + '</span></button>').join('') +
    next.map((b) => '<div class="badge locked"><i aria-hidden="true">' + b.e + '</i><b>' + esc(b.title) + '</b><small>' + esc(b.desc) + '</small><span class="left">' + esc(unit(b)) + '</span></div>').join('') ||
    '<p class="empty">' + esc(T('Add medicines and tick them each day to earn badges.')) + '</p>';
  if (fresh.length) {
    p.stats.seen = p.stats.seen.concat(fresh.map((b) => b.id)); save('people');
    const b = fresh[fresh.length - 1];
    say(T('New badge for {name}: {title}! {desc}.', {name: p.name, title: b.title, desc: b.desc}));
  }
  $('#bd-ctl-list').innerHTML = (p.control || []).map((c) => '<li><span>' + esc(ctlName(c)) + ' · ' + esc(T('since {date}', {date: dateText(new Date(c.since + 'T12:00:00'), {day: 'numeric', month: 'short', year: 'numeric'})})) + '</span><button type="button" class="del" data-ctl="' + esc(c.id) + '">' + esc(T('Remove')) + '</button></li>').join('');
}
renderHooks.push(renderBadges);
$('#streakchip').addEventListener('click', () => {
  showPage('today-page'); setTimeout(() => $('#badges').scrollIntoView({behavior: 'smooth', block: 'start'}), 150);
  say($('#bd-streak').textContent);
});
$('#bd-what').addEventListener('change', () => { $('#bd-other').hidden = $('#bd-what').value !== 'other'; });
$('#bd-add').addEventListener('click', () => {
  const what = $('#bd-what').value, since = $('#bd-since').value, label = $('#bd-other').value.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(since) || since > today()) { say(T('Choose the date since when it is under control.')); $('#bd-since').focus(); return; }
  if (what === 'other' && !label) { $('#bd-other').focus(); return; }
  const p = P(); p.control = (p.control || []).concat({id: newId('c'), what, label: what === 'other' ? label : '', since});
  $('#bd-since').value = ''; $('#bd-other').value = '';
  save('people'); renderAll();
  say(T('{what} added. Badges come every half year and year under control.', {what: ctlName(p.control[p.control.length - 1])}));
});
$('#bd-ctl-list').addEventListener('click', (e) => {
  const b = e.target.closest('[data-ctl]'); if (!b) return;
  const p = P(); p.control = (p.control || []).filter((c) => c.id !== b.dataset.ctl); save('people'); renderAll();
});

/* the share pictures: 1080 × 1080, drawn on this device. Two looks:
   'streak' — a sunrise of warm orange, pink and gold with the 🔥 day count (share it every day);
   'badge'  — fresh green with golden rays and the medal on a ribbon.
   Both show the streak, the medals won, a cheerful line, and (if chosen) the person's photo in a gold frame. */
const CHEERS = [
  () => T('Every dose is a gift to your future self.'), () => T('Small steps every day, big health every year.'),
  () => T('You are doing great. Keep going!'), () => T('Healthy today, happier tomorrow.'),
  () => T('Consistency is your superpower.'), () => T('One day at a time. You have got this!')
];
const cheer = () => CHEERS[(new Date().getDate()) % CHEERS.length]();
function wrapText(ctx, text, maxW) {
  const words = String(text).split(/\s+/), lines = []; let line = '';
  for (const w of words) { const t = line ? line + ' ' + w : w; if (ctx.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t; }
  if (line) lines.push(line);
  return lines;
}
function rays(ctx, cx, cy, n, color, alpha) {
  ctx.save(); ctx.globalAlpha = alpha; ctx.fillStyle = color; ctx.translate(cx, cy);
  for (let i = 0; i < n; i++) { ctx.rotate((Math.PI * 2) / n); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-70, -1100); ctx.lineTo(70, -1100); ctx.closePath(); ctx.fill(); }
  ctx.restore();
}
function sparkles(ctx, W, colors) {
  for (let i = 0; i < 46; i++) {
    const x = (i * 197 + 61) % W, y = (i * 331 + 23) % W, r = 4 + (i % 4) * 3;
    if (x > 150 && x < W - 150 && y > 180 && y < W - 200) continue; // keep the middle clear
    ctx.fillStyle = colors[i % colors.length]; ctx.globalAlpha = 0.85;
    ctx.beginPath(); for (let k = 0; k < 8; k++) { const a = (k * Math.PI) / 4, rr = k % 2 ? r * 0.4 : r * 1.6; ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } ctx.closePath(); ctx.fill();
  }
  ctx.globalAlpha = 1;
}
function photoFrame(ctx, cx, cy, r) {
  ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
  const sc = Math.max((2 * r) / bdPhoto.width, (2 * r) / bdPhoto.height), w = bdPhoto.width * sc, h = bdPhoto.height * sc;
  ctx.drawImage(bdPhoto, cx - w / 2, cy - h / 2, w, h); ctx.restore();
  const g = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r); g.addColorStop(0, '#FFE38A'); g.addColorStop(0.5, '#E9A93B'); g.addColorStop(1, '#FFF1B8');
  ctx.lineWidth = 26; ctx.strokeStyle = g; ctx.beginPath(); ctx.arc(cx, cy, r + 10, 0, Math.PI * 2); ctx.stroke();
  ctx.lineWidth = 6; ctx.strokeStyle = '#FFFFFF'; ctx.beginPath(); ctx.arc(cx, cy, r + 28, 0, Math.PI * 2); ctx.stroke();
}
function medal(ctx, cx, cy, r, emoji, F) {
  // ribbon tails
  ctx.fillStyle = '#E4572E'; ctx.beginPath(); ctx.moveTo(cx - r * 0.75, cy - r * 0.2); ctx.lineTo(cx - r * 0.25, cy + r * 1.55); ctx.lineTo(cx - r * 0.05, cy + r * 1.2); ctx.lineTo(cx + r * 0.05, cy - r * 0.2); ctx.fill();
  ctx.fillStyle = '#2E86AB'; ctx.beginPath(); ctx.moveTo(cx + r * 0.75, cy - r * 0.2); ctx.lineTo(cx + r * 0.25, cy + r * 1.55); ctx.lineTo(cx + r * 0.05, cy + r * 1.2); ctx.lineTo(cx - r * 0.05, cy - r * 0.2); ctx.fill();
  const g = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.3, r * 0.1, cx, cy, r); g.addColorStop(0, '#FFF6C9'); g.addColorStop(0.55, '#F4C542'); g.addColorStop(1, '#C98A12');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  ctx.lineWidth = r * 0.07; ctx.strokeStyle = '#FFF3C4'; ctx.beginPath(); ctx.arc(cx, cy, r * 0.84, 0, Math.PI * 2); ctx.stroke();
  ctx.font = Math.round(r * 1.05) + 'px ' + F; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(emoji, cx, cy + r * 0.06);
}
function pill(ctx, cx, cy, text, bg, fg, F, size) {
  ctx.font = 'bold ' + size + 'px ' + F; const w = ctx.measureText(text).width + size * 1.4, h = size * 1.7;
  ctx.fillStyle = bg; ctx.beginPath(); ctx.roundRect(cx - w / 2, cy - h / 2, w, h, h / 2); ctx.fill();
  ctx.fillStyle = fg; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, cx, cy + 2);
}
let shareMode = 'badge';
function drawShare() {
  const c = $('#bd-canvas'), ctx = c.getContext('2d'), W = 1080, cx = W / 2, F = getComputedStyle(document.body).fontFamily || 'sans-serif';
  const p = P(), {s, list} = bdList(p), won = list.filter((b) => b.got);
  const showName = $('#bd-showname').checked;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  if (shareMode === 'streak') {
    const g = ctx.createLinearGradient(0, 0, 0, W); g.addColorStop(0, '#FF8A3D'); g.addColorStop(0.55, '#FF5E7E'); g.addColorStop(1, '#FFC24B');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, W);
    rays(ctx, cx, bdPhoto ? 380 : 400, 18, '#FFFFFF', 0.10);
    sparkles(ctx, W, ['#FFFFFF', '#FFF3B0', '#FFE0E9']);
    ctx.fillStyle = '#FFFFFF'; ctx.font = 'bold 50px ' + F; ctx.fillText((showName ? p.name + ' · ' : '') + dateText(new Date(), {weekday: 'long', day: 'numeric', month: 'long'}), cx, 92);
    if (bdPhoto) {
      photoFrame(ctx, cx, 380, 190);
      ctx.fillStyle = '#FFFFFF'; ctx.beginPath(); ctx.arc(cx + 165, 545, 92, 0, Math.PI * 2); ctx.fill();
      ctx.font = '84px ' + F; ctx.fillText('🔥', cx + 165, 520); ctx.fillStyle = '#E8590C'; ctx.font = 'bold 54px ' + F; ctx.fillText(String(s.streak), cx + 165, 588);
      ctx.fillStyle = '#FFFFFF'; ctx.font = 'bold 92px ' + F; ctx.fillText(T('{n} days in a row!', {n: s.streak}), cx, 690);
    } else {
      ctx.font = '220px ' + F; ctx.fillText('🔥', cx, 335);
      ctx.fillStyle = '#FFFFFF'; ctx.font = 'bold 220px ' + F; ctx.fillText(String(s.streak), cx, 570);
      ctx.font = 'bold 76px ' + F; ctx.fillText(T('days in a row!'), cx, 705);
    }
    ctx.font = '600 48px ' + F; ctx.fillStyle = '#FFFFFF';
    let y = 790; for (const l of wrapText(ctx, (dayDone(p, today(), false) ? T('All medicines taken today.') + ' ' : '') + cheer(), W - 200).slice(0, 2)) { ctx.fillText(l, cx, y); y += 60; }
    if (won.length) { ctx.font = '72px ' + F; ctx.fillText(won.slice(-6).map((b) => b.e).join(' '), cx, 935); }
  } else {
    const b = bdCur; if (!b) return;
    const g = ctx.createLinearGradient(0, 0, W, W); g.addColorStop(0, '#0E9F8A'); g.addColorStop(0.6, '#1FBF8F'); g.addColorStop(1, '#8BD450');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, W);
    rays(ctx, cx, 360, 20, '#FFE38A', 0.16);
    sparkles(ctx, W, ['#FFE38A', '#FFFFFF', '#FFD1DC']);
    ctx.fillStyle = '#FFFFFF'; ctx.font = 'bold 50px ' + F; ctx.fillText('🎉 ' + (showName ? p.name + ': ' : '') + T('New badge!') + ' 🎉', cx, 88);
    if (bdPhoto) { photoFrame(ctx, cx, 360, 185); medal(ctx, cx + 170, 520, 82, b.e, F); }
    else medal(ctx, cx, 340, 190, b.e, F);
    ctx.fillStyle = '#FFFFFF'; ctx.font = 'bold 84px ' + F;
    let y = 690; for (const l of wrapText(ctx, b.title, W - 200).slice(0, 2)) { ctx.fillText(l, cx, y); y += 92; }
    ctx.font = '600 46px ' + F; for (const l of wrapText(ctx, b.desc, W - 220).slice(0, 2)) { ctx.fillText(l, cx, y); y += 56; }
    ctx.font = 'italic 40px ' + F; ctx.fillStyle = '#FFFBEA'; ctx.fillText(cheer(), cx, Math.max(y + 14, 880));
    if (s.streak > 0) pill(ctx, cx, 960, '🔥 ' + T('{n}-day streak', {n: s.streak}), '#FFFFFF', '#E8590C', F, 40);
  }
  ctx.fillStyle = 'rgba(255,255,255,.95)'; ctx.font = 'bold 34px ' + F; ctx.textAlign = 'right'; ctx.fillText('💊 Dawai Dost', W - 40, W - 34); ctx.textAlign = 'center';
}
function openShare(mode, id) {
  if (mode === 'badge') { const b = bdList(P()).list.find((x) => x.id === id); if (!b || !b.got) return; bdCur = b; }
  shareMode = mode;
  $('#bd-share-title').textContent = mode === 'streak' ? T('Share today\'s streak') : T('Share this badge');
  $('#bd-share').hidden = false; drawShare();
  $('#bd-share').scrollIntoView({behavior: 'smooth', block: 'start'});
}
$('#bd-grid').addEventListener('click', (e) => { const b = e.target.closest('[data-bid]'); if (b) openShare('badge', b.dataset.bid); });
$('#bd-streakshare').addEventListener('click', () => openShare('streak'));
$('#bd-close').addEventListener('click', () => { $('#bd-share').hidden = true; });
$('#bd-showname').addEventListener('change', drawShare);
function loadPhoto(ev) {
  const f = ev.target.files && ev.target.files[0]; ev.target.value = ''; if (!f) return;
  const img = new Image(); img.onload = () => { bdPhoto = img; $('#bd-nophoto').hidden = false; drawShare(); URL.revokeObjectURL(img.src); };
  img.src = URL.createObjectURL(f);
}
$('#bd-photo').addEventListener('change', loadPhoto);
$('#bd-photo2').addEventListener('change', loadPhoto);
$('#bd-nophoto').addEventListener('click', () => { bdPhoto = null; $('#bd-nophoto').hidden = true; drawShare(); });
$('#bd-go').addEventListener('click', async () => {
  const s = bdStats(P()), b = bdCur;
  const what = shareMode === 'streak' ? '🔥 ' + T('{n} days in a row: every medicine taken', {n: s.streak}) + '! ' + cheer()
    : b.e + ' ' + T('{title}! {desc}.', {title: b.title, desc: b.desc}) + (s.streak ? ' 🔥 ' + T('{n}-day streak', {n: s.streak}) + '.' : '');
  const text = what + ' ' + T('I keep track of my medicines with Dawai Dost.') + ' #DawaiDost https://epipulse.github.io/dawai-dost/';
  const c = $('#bd-canvas'), name = shareMode === 'streak' ? 'dawai-dost-streak.jpg' : 'dawai-dost-badge.jpg', title = shareMode === 'streak' ? T('Share today\'s streak') : b.title;
  try {
    const FS = Platform.plugin && Platform.plugin('Filesystem'), Share = Platform.plugin && Platform.plugin('Share');
    if (Platform.native && FS && Share) {
      const r = await FS.writeFile({path: name, data: c.toDataURL('image/jpeg', 0.86).split(',')[1], directory: 'CACHE'});
      await Share.share({title, text, files: [r.uri], dialogTitle: title});
      return;
    }
    const blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.86));
    const file = new File([blob], name, {type: 'image/jpeg'});
    if (navigator.canShare && navigator.canShare({files: [file]})) { await navigator.share({files: [file], text, title}); return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
    try { await navigator.clipboard.writeText(text); } catch (e) { /* ignore */ }
    say(T('The picture is saved. The message is copied: paste it with the picture.'));
  } catch (e) { if (!e || e.name !== 'AbortError') say(T('Could not share just now.')); }
});

/* ---------- Google Drive backup (js/gdrive.js): automatic daily copy in the person's own Drive ---------- */
const GD = window.DDDrive;
const gdOn = !!(GD && GD.configured && !(window.DDMode && window.DDMode.isStaff));
const gdData = () => { const d = exportAll(); const body = JSON.stringify({app: d.app, v: d.v, people: d.people, days: d.days, voice: d.voice}); return {d, body}; };
const gdEvery = () => Number(localStorage.getItem('dd-gd-every')) || 1; // days between automatic backups
const gdDate = (t) => dateText(new Date(t), {day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit'});
const gdErr = (e) => {
  const m = String((e && e.message) || e);
  if (m === 'needs_tap') return T('Google asks you to sign in again. Tap Back up now.');
  if (/cancel|closed|popup|access_denied|12501|16/.test(m)) return T('Google sign-in was cancelled.');
  if (m === 'offline' || /Failed to fetch|NetworkError|network/i.test(m)) return T('No internet. It will try again later.');
  return T('Google Drive did not work just now ({error}).', {error: m});
};
function gdRender() {
  if (!gdOn) return;
  const on = GD.on;
  $('#gd-box').hidden = false;
  $('#gd-off-text').hidden = on; $('#gd-consent').hidden = on;
  $('#gd-signin').hidden = on;
  for (const id of ['#gd-now', '#gd-restore', '#gd-stop', '#gd-delete', '#gd-freq']) $(id).hidden = !on;
  for (const b of $$('#gd-freq [data-every]')) b.setAttribute('aria-pressed', String(Number(b.dataset.every) === gdEvery()));
  $('#gd-on-text').hidden = !on;
  if (on) $('#gd-on-text').textContent = (GD.email ? T('Backing up to the Google Drive of {email}.', {email: GD.email}) : T('Backing up to your Google Drive.')) + ' ' +
    (GD.lastAt ? T('Last backup: {date}.', {date: gdDate(GD.lastAt)}) : T('No backup yet.'));
}
// Automatic: when due (daily / weekly / monthly), and only if something changed (or a month passed anyway).
// interactive = the person tapped (Google may ask again).
async function gdBackup(interactive) {
  if (!gdOn || !GD.on) return;
  const {body} = gdData(), h = Bk.hash(body);
  const since = Date.now() - GD.lastAt;
  if (!interactive && (since < gdEvery() * 864e5 - 36e5 || (h === GD.lastHash && since < 30 * 864e5))) return;
  await GD.backup(body, interactive);
  GD.setHash(h);
  gdRender();
}
const blankPhone = () => st.people.length === 1 && !st.people[0].meds.length && !Object.keys(st.days).some((k) => Object.values(st.days[k]).some((lg) => Object.keys(lg.taken || {}).length));
async function gdRestore(interactive, ask) {
  const r = await GD.restore(interactive);
  if (!r) { $('#gd-status').textContent = T('There is no backup in this Google Drive yet.'); return false; }
  const d = JSON.parse(r.text);
  if (!d || d.app !== 'dawai-dost' || !Array.isArray(d.people) || !d.people.length) throw new Error(T('This is not a Dawai Dost backup.'));
  if (ask && !confirm(T('Found a backup in Google Drive from {date} ({n} people). Put it on this phone? It replaces what is on this phone now.', {date: gdDate(r.at), n: d.people.length}))) return false;
  applyLoaded({people: d.people, voice: d.voice, active: d.people[0].id}, {days: d.days});
  save('people'); save('log'); renderAll();
  GD.setHash(Bk.hash(gdData().body));
  $('#gd-status').textContent = T('Backup restored.'); say(T('Backup restored.'));
  return true;
}
if (gdOn) {
  $('#gd-signin').addEventListener('click', async () => {
    const s = $('#gd-status'); s.textContent = T('Opening Google sign-in…');
    try {
      const r = await GD.signIn();
      gdRender(); s.textContent = '';
      // New phone: a backup is already in this Drive and nothing is on the phone yet → offer it first.
      if (r.found && blankPhone()) { if (await gdRestore(true, true)) return; }
      else if (r.found && !confirm(T('This Google Drive already has a Dawai Dost backup from {date}. Replace it with what is on this phone?', {date: gdDate(r.found.at)}))) { s.textContent = T('Signed in. Tap Restore from Google Drive to get that backup, or Back up now to replace it.'); return; }
      await gdBackup(true);
      s.textContent = T('Backed up to Google Drive.'); say(s.textContent);
    } catch (e) { s.textContent = gdErr(e); say(s.textContent); gdRender(); }
  });
  $('#gd-now').addEventListener('click', async () => {
    const s = $('#gd-status'); s.textContent = T('Backing up…');
    try { await gdBackup(true); s.textContent = T('Backed up to Google Drive.'); say(s.textContent); } catch (e) { s.textContent = gdErr(e); say(s.textContent); }
  });
  $('#gd-restore').addEventListener('click', async () => {
    try { await gdRestore(true, true); } catch (e) { $('#gd-status').textContent = gdErr(e); say($('#gd-status').textContent); }
  });
  $('#gd-stop').addEventListener('click', async () => {
    if (!confirm(T('Stop backing up to Google Drive and sign out? The backup already in your Drive stays there until you delete it.'))) return;
    await GD.signOut(); gdRender(); $('#gd-status').textContent = T('Stopped. Signed out of Google.');
  });
  $('#gd-delete').addEventListener('click', async () => {
    if (!confirm(T('Delete the Dawai Dost backup from your Google Drive? Your lists on this phone stay.'))) return;
    const s = $('#gd-status');
    try { const had = await GD.remove(true); await GD.signOut(); gdRender(); s.textContent = had ? T('Deleted from Google Drive and signed out.') : T('There was no backup in Google Drive. Signed out.'); say(s.textContent); }
    catch (e) { s.textContent = gdErr(e); say(s.textContent); }
  });
  $('#gd-freq').addEventListener('click', (e) => {
    const b = e.target.closest('[data-every]'); if (!b) return;
    localStorage.setItem('dd-gd-every', b.dataset.every); gdRender();
    say(b.dataset.every === '1' ? T('Backing up every day.') : b.dataset.every === '7' ? T('Backing up every week.') : T('Backing up every month.'));
  });
  gdRender();
  // Automatic: a while after opening, and whenever the app goes to the background. Quiet if it can't (no internet, needs a tap).
  setTimeout(() => gdBackup(false).catch(() => {}), 15000);
  document.addEventListener('visibilitychange', () => { if (document.hidden) gdBackup(false).catch(() => {}); });
}

/* ---------- voice settings: language of the voice, female / male, which voice, speed; help download a missing voice ---------- */
const VLANG = Platform.voiceLang || {code: 'en'};
const LANGS_ALL = (window.DDI18N && window.DDI18N.LANGS) || [{code: 'en', name: 'English', en: 'English', voice: 'en-IN'}];
const langNameOf = (tag) => { const l = LANGS_ALL.find((x) => x.voice === tag) || LANGS_ALL.find((x) => String(x.voice).split('-')[0] === String(tag).split('-')[0]); return l ? l.name : tag; };
function fillVoiceLangs() {
  const p = Platform.voicePrefs(), sel = $('#vc-lang');
  const seen = new Set(), opts = ['<option value="">' + esc(T('Same as the app ({language})', {language: langNameOf(VLANG.voice || 'en-IN')})) + '</option>'];
  for (const l of LANGS_ALL) { if (!l.voice || seen.has(l.voice)) continue; seen.add(l.voice); opts.push('<option value="' + esc(l.voice) + '" lang="' + esc(l.code) + '">' + esc(l.name + (l.en && l.en !== l.name ? ' · ' + l.en : '')) + '</option>'); }
  sel.innerHTML = opts.join(''); sel.value = p.lang || '';
}
async function fillVoices() {
  const p = Platform.voicePrefs(), tag = Platform.voiceLangTag(), list = await Platform.listVoices(tag);
  const g = (v) => (v.gender === 'female' ? ' · ' + T('female') : v.gender === 'male' ? ' · ' + T('male') : '');
  const net = (v) => (v.local ? '' : ' · ' + T('needs internet'));
  const label = (v, i) => (Platform.native ? T('Voice {n}', {n: i + 1}) : v.name) + g(v) + net(v);
  $('#vc-voice').innerHTML = '<option value="">' + esc(T('Automatic')) + '</option>' + list.map((v, i) => '<option value="' + esc(v.id) + '">' + esc(label(v, i)) + '</option>').join('');
  $('#vc-voice').value = (p.voice && (p.lang || VLANG.voice) === tag && list.some((v) => v.id === p.voice)) ? p.voice : '';
  $('#vc-voice').disabled = !list.length;
  // Female / male only works by pitch when no voice in the list is marked.
  $('#vc-gnote').hidden = !(p.gender && !list.some((v) => v.gender === p.gender));
  for (const b of $$('#vc-gender [data-g]')) b.setAttribute('aria-pressed', String(b.dataset.g === (p.gender || '')));
  for (const b of $$('#vc-rate [data-r]')) b.setAttribute('aria-pressed', String(Number(b.dataset.r) === Number(p.rate)));
}
async function showVoice(open) {
  const r = await Platform.voiceStatus(), name = langNameOf(r.tag), other = r.alt ? langNameOf(r.alt) : 'English';
  $('#voicehint').textContent = r.have === 'own' ? T('Ready') : T('Not on this device');
  const skip = localStorage.getItem('dd-voice-skip-' + VLANG.code);
  if (!open && (r.have === 'own' || skip)) return r;
  const text = $('#vc-text'), steps = $('#vc-steps'), get = $('#vc-get');
  const li = (a) => a.map((x) => '<li>' + esc(x) + '</li>').join('');
  if (r.have === 'own') text.textContent = T('Reading aloud in {language} is ready.', {language: name});
  else if (r.have === 'alt') text.textContent = T('This device has no {language} voice, so reading aloud uses the {other} voice.', {language: name, other});
  else text.textContent = T('This device does not have the {language} voice yet, so reading aloud is in English.', {language: name});
  get.hidden = r.have === 'own' || !r.canInstall;
  let st = [];
  if (r.have !== 'own') {
    if (r.where === 'android') st = [T('Tap Download the voice.'), T('Find {language} in the list and tap the download arrow. Only this one language is downloaded.', {language: name}), T('Come back here and tap Check again.')].concat(r.google ? [] : [T('If {language} is not in the list: in phone Settings, search Text-to-speech and choose Speech Services by Google as the engine. Then try again.', {language: name})]);
    else if (r.where === 'web-android') st = [T('Open phone Settings and search Text-to-speech.'), T('Choose Speech Services by Google, tap its settings, then Install voice data.'), T('Find {language} and tap the download arrow. Then come back and tap Check again.', {language: name})];
    else if (r.where === 'windows') st = (r.edge ? [] : [T('Open this website in Microsoft Edge: it has free voices for most Indian languages.')]).concat([T('Or: Windows Settings, then Time and language, then Speech, then Add voices. Add {language}.', {language: name}), T('Close and reopen the app, then tap Check again.')]);
    else st = [T('Add the {language} voice in your device settings, then tap Check again.', {language: name})];
  }
  steps.innerHTML = li(st); steps.hidden = !st.length;
  fillVoiceLangs(); await fillVoices();
  $('#voicecard').hidden = false;
  if (open) $('#voicecard').scrollIntoView({behavior: 'smooth', block: 'start'});
  return r;
}
const VSAMPLE = () => T('Hello! This is how I will read your medicines aloud.');
$('#voicebtn').addEventListener('click', () => { closeMenu(); showVoice(true); });
$('#vc-get').addEventListener('click', async () => { if (!(await Platform.installVoice())) say(T('Could not open the voice download screen.')); });
$('#vc-check').addEventListener('click', async () => { const r = await showVoice(true); say(r.have === 'own' ? T('Reading aloud in {language} is ready.', {language: langNameOf(r.tag)}) : $('#vc-text').textContent); });
$('#vc-test').addEventListener('click', () => Platform.speak(VSAMPLE()));
$('#vc-later').addEventListener('click', () => { $('#voicecard').hidden = true; localStorage.setItem('dd-voice-skip-' + VLANG.code, '1'); });
$('#vc-lang').addEventListener('change', async () => { Platform.setVoicePrefs({lang: $('#vc-lang').value, voice: ''}); await showVoice(true); Platform.speak(VSAMPLE()); });
$('#vc-voice').addEventListener('change', () => { Platform.setVoicePrefs({voice: $('#vc-voice').value}); Platform.speak(VSAMPLE()); });
$('#vc-gender').addEventListener('click', async (e) => { const b = e.target.closest('[data-g]'); if (!b) return; Platform.setVoicePrefs({gender: b.dataset.g, voice: ''}); await fillVoices(); Platform.speak(VSAMPLE()); });
$('#vc-rate').addEventListener('click', async (e) => { const b = e.target.closest('[data-r]'); if (!b) return; Platform.setVoicePrefs({rate: Number(b.dataset.r)}); await fillVoices(); Platform.speak(VSAMPLE()); });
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
const cleanStats = (x) => (x && typeof x === 'object' ? {cur: +x.cur || 0, best: +x.best || 0, hcur: +x.hcur || 0, hbest: +x.hbest || 0, last: /^\d{4}-\d{2}-\d{2}$/.test(x.last || '') ? x.last : '', old: +x.old || 0, seen: Array.isArray(x.seen) ? x.seen.map(String).slice(0, 500) : []} : undefined);
const APPT_KINDS = ['followup', 'screening', 'bp', 'sugar', 'injection', 'vaccine', 'test', 'refill', 'other'];
const apptLabel = (k) => ({followup: '🩺 ' + T('Follow-up visit'), screening: '🩻 ' + T('Yearly health check-up'), bp: '❤️ ' + T('Check blood pressure (BP)'), sugar: '🩸 ' + T('Check blood sugar (RBS)'), injection: '💉 ' + T('Injection'),
  vaccine: '💉 ' + T('Vaccine dose'), test: '🧪 ' + T('Test'), refill: '💊 ' + T('Refill medicines'), other: '📌 ' + T('Reminder')})[k] || '📌 ' + T('Reminder');
const cleanAppts = (a) => (Array.isArray(a) ? a.filter((x) => x && x.id && /^\d{4}-\d{2}-\d{2}$/.test(x.date || '') && /^\d{2}:\d{2}$/.test(x.time || ''))
  .map((x) => ({id: String(x.id), kind: APPT_KINDS.includes(x.kind) ? x.kind : 'other', date: x.date, time: x.time, note: String(x.note || '').slice(0, 300), org: String(x.org || '').slice(0, 120), alerted: !!x.alerted})).slice(-50) : []);
const cleanControl = (a) => (Array.isArray(a) ? a.filter((c) => c && c.id && /^\d{4}-\d{2}-\d{2}$/.test(c.since || '')).map((c) => ({id: String(c.id), what: String(c.what || 'other'), label: String(c.label || '').slice(0, 40), since: c.since})).slice(0, 20) : []);
const cleanTimes = (t) => { const o = {...DEF_TIMES}; if (t && typeof t === 'object') for (const k of Object.keys(DEF_TIMES)) if (/^\d{2}:\d{2}$/.test(t[k] || '')) o[k] = t[k]; return o; };
function applyLoaded(pp, dl) {
  if (pp) {
    const ppl = (Array.isArray(pp.people) ? pp.people : []).filter((x) => x && x.id && x.name).map((x) => ({id: String(x.id), name: String(x.name), relation: REL.some((r) => r[0] === x.relation) ? x.relation : '', meds: cleanMeds(x.meds), times: cleanTimes(x.times), stats: cleanStats(x.stats), control: cleanControl(x.control), appts: cleanAppts(x.appts)}));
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
    if (!window.CareLink) tidyPeople(); // with Care Link, this waits until the hospital links are known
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
  savePeople: () => save('people'), onRender: (fn) => renderHooks.push(fn), tidyPeople,
  slotLabel,
  /** Medicines a linked hospital sent, after the person checked them. Same name = update its timing. */
  addMeds(pid, list, src) {
    const p = personById(pid) || P();
    for (const x of list) {
      const extra = {};
      if (x.habit) extra.kind = 'habit';
      if (/^\d{4}-\d{2}$/.test(x.expiry || '')) extra.expiry = x.expiry;
      const until = untilFrom(x.duration); if (until) extra.until = until;
      const same = p.meds.find((m) => m.name.toLowerCase() === x.name.toLowerCase());
      if (same) { Object.assign(same, {slots: x.slots, food: x.food || '', purpose: x.purpose || same.purpose || ''}, extra); if (!until) delete same.until; }
      else p.meds.push({id: newId('m'), name: x.name, purpose: x.purpose || '', slots: x.slots, food: x.food || '', src: src || 'care', ...extra});
    }
    renderAll(); save('people');
    return p;
  },
  addAppt(pid, a) {
    const p = personById(pid) || P();
    p.appts = cleanAppts((p.appts || []).filter((x) => !(x.date === a.date && x.time === a.time && x.kind === a.kind)).concat({...a, id: newId('a')}));
    renderAll(); save('people');
    return p;
  },
  /** Short summary a linked hospital may see (only if the person allowed sharing the medicine log). */
  adherence(pid) {
    const p = personById(pid); if (!p) return null;
    const meds = p.meds.filter((m) => !isHabit(m) && m.slots.length);
    let total = 0, taken = 0, days = 0;
    for (let i = 1; i <= 7; i++) {
      const d = addDays(today(), -i), lg = (st.days[d] || {})[p.id];
      if (!lg && !Object.keys(st.days).some((k) => k < d)) continue; // before the app was used
      days++;
      for (const m of meds) for (const sl of m.slots) { total++; if (lg && lg.taken && lg.taken[m.id + '|' + sl]) taken++; }
    }
    const s = bdStats(p);
    return {meds: meds.length, days, total, taken, pct: total ? Math.round(100 * taken / total) : null, streak: s.streak || 0, best: s.best || 0,
      next: ((p.appts || []).filter((a) => a.date >= today()).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))[0] || {}).date || ''};
  },
  stopMeds(pid, ids) { const p = personById(pid); if (!p) return; p.meds = p.meds.filter((m) => !ids.includes(m.id)); renderAll(); save('people'); },
  apptLabel, untilFrom,
  /** Care app: read a prescription photo or PDF with the AI into {meds, habits, dates, doctor, note}. Staff check it before sending. */
  async readRxForCare(file) {
    const imgs = await toImages(file);
    if (!imgs.length) throw new Error(pdfErr);
    if (!aiReady()) throw new Error(SETUP_MSG);
    const today = dstr(new Date());
    const prompt = 'You read doctors\' prescriptions from India for a hospital that sends them to the patient\'s medicine app. Today is ' + today + '. Read everything, including handwriting. There may be several page images.\n' +
      'Reply with ONLY a JSON object: {"readable": true/false, "doctor": "name or \'\'", ' +
      '"meds": [ {"name": "medicine name and strength as written", "purpose": "2-4 simple English words for what it is usually for, or \'\'", "slots": a list using only "morning","afternoon","night" (OD = ["morning"], BD = ["morning","night"], TDS = all three, HS = ["night"], SOS = [], 1-0-1 = morning and night), "food": "before", "after" or "", "duration": "like 30 days, 2 weeks or \'\'", "unsure": true if hard to read} ], ' +
      '"habits": [ "exercise or diet advice written on it, short, like Walk 30 minutes or Less salt" ], ' +
      '"dates": [ {"kind": one of "followup","bp","sugar","injection","vaccine","test","refill","other", "date": "YYYY-MM-DD (work out dates like after 2 weeks from today)", "note": "short, like Rabies vaccine dose 2 or Fasting sugar"} ], ' +
      '"note": "other advice for the patient, short, or \'\'"}.\n' +
      'Copy what is written; do not invent medicines, dates or advice. If it is not a prescription or cannot be read, set readable false.';
    const r = await sample.json(prompt, {images: imgs});
    if (!r || !r.readable) throw new Error(T('The prescription could not be read. Try a brighter, straight photo.'));
    const SLOT_OK = ['morning', 'afternoon', 'night'];
    return {
      doctor: String(r.doctor || ''), note: String(r.note || ''),
      meds: (Array.isArray(r.meds) ? r.meds : []).filter((x) => x && x.name).map((x) => ({name: String(x.name), purpose: String(x.purpose || ''), slots: (Array.isArray(x.slots) ? x.slots : []).filter((s) => SLOT_OK.includes(s)),
        food: x.food === 'before' || x.food === 'after' ? x.food : '', duration: String(x.duration || ''), unsure: !!x.unsure})),
      habits: (Array.isArray(r.habits) ? r.habits : []).map((h) => String(h || '').trim()).filter(Boolean).slice(0, 10),
      dates: (Array.isArray(r.dates) ? r.dates : []).filter((d) => d && /^\d{4}-\d{2}-\d{2}$/.test(d.date || '')).map((d) => ({kind: APPT_KINDS.includes(d.kind) ? d.kind : 'other', date: d.date, note: String(d.note || '')})).slice(0, 30)
    };
  },
  removeAppt(pid, id) { const p = personById(pid); if (!p) return; p.appts = (p.appts || []).filter((x) => x.id !== id); renderAll(); save('people'); }
};

/* ---------- settings open as their own screen ----------
   A setting opened from the ⚙ menu fills the screen (everything else is hidden), with "← Back" at the top.
   It closes with Back, Close, or after Save. */
const SHEETS = {langpick: 'langclose', voicecard: 'vc-later', aiset: 'aiclose', backupcard: 'bkclose', help: 'helpclose'};
let sheet = null;
function closeSheet() {
  if (!sheet) return;
  $('#' + sheet).classList.remove('sheet-on'); sheet = null;
  document.body.classList.remove('sheet-open');
  window.scrollTo(0, 0);
}
function openSheet(id) {
  const el = $('#' + id); if (!el || el.hidden) return;
  if (sheet && sheet !== id) { const old = $('#' + sheet); old.classList.remove('sheet-on'); old.hidden = true; }
  sheet = id; el.classList.add('sheet-on'); document.body.classList.add('sheet-open');
  if (!el.querySelector('.sheetback')) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'btn ghost small sheetback'; b.textContent = '← ' + T('Back');
    b.addEventListener('click', () => { const c = $('#' + SHEETS[id]); if (c) c.click(); el.hidden = true; });
    el.prepend(b);
  }
  window.scrollTo(0, 0);
}
Object.keys(SHEETS).forEach((id) => {
  const el = $('#' + id); if (!el) return;
  new MutationObserver(() => { if (el.hidden && sheet === id) closeSheet(); }).observe(el, {attributes: true, attributeFilter: ['hidden']});
});
[['langbtn', 'langpick'], ['voicebtn', 'voicecard'], ['aibtn', 'aiset'], ['bkbtn', 'backupcard'], ['helpme', 'help']].forEach(([btn, id]) => {
  const b = $('#' + btn); if (!b) return;
  // wait for the card's own handler (some are async) to show it, then make it a screen
  b.addEventListener('click', () => { let n = 0; const t = setInterval(() => { if (!$('#' + id).hidden || ++n > 20) { clearInterval(t); openSheet(id); } }, 50); });
});
// Save closes AI settings
$('#aisave').addEventListener('click', () => setTimeout(() => { $('#aiset').hidden = true; }, 300));
// phone Back button / browser back closes an open setting first
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && sheet) $('#' + sheet).hidden = true; });

/* ---------- installable on laptops (PWA) ---------- */
if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol) && !Platform.native && !/Electron/i.test(navigator.userAgent)) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
})();
