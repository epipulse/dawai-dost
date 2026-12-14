/* Dawai Dost platform layer: one API for Android (Capacitor), laptop (Electron / browser) and the web.
   Replaces the Claude-only features of the original page:
     save/load   -> on-device storage (Capacitor Preferences on Android, localStorage elsewhere)
     speak       -> Android TextToSpeech plugin, or the browser's speechSynthesis
     dictation   -> Android SpeechRecognition plugin, or the browser's webkitSpeechRecognition
     reminders   -> real Android notifications that fire even when the app is closed
     AI          -> your own server, a local AI on your laptop, or a Gemini / Claude key
*/
(function () {
  'use strict';
  const Cap = window.Capacitor;
  const native = !!(Cap && Cap.isNativePlatform && Cap.isNativePlatform());
  const plugin = (name) => {
    if (!native) return null;
    try { return (Cap.Plugins && Cap.Plugins[name]) || (Cap.registerPlugin ? Cap.registerPlugin(name) : null); } catch (e) { return null; }
  };
  const Prefs = plugin('Preferences');
  const TTS = plugin('TextToSpeech');
  const STT = plugin('SpeechRecognition');
  const Notes = plugin('LocalNotifications');
  const VoiceSetup = plugin('VoiceSetup'); // our own small Android plugin (MainActivity.java)

  /* ---------- storage ---------- */
  const store = {
    async get(key) {
      try {
        if (Prefs) { const r = await Prefs.get({key}); if (r && r.value != null) return JSON.parse(r.value); }
      } catch (e) { /* fall back */ }
      try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : null; } catch (e) { return null; }
    },
    async set(key, value) {
      const s = JSON.stringify(value);
      try { localStorage.setItem(key, s); } catch (e) { /* full or blocked */ }
      if (Prefs) await Prefs.set({key, value: s});
    }
  };

  /* ---------- language and voice for reading aloud ---------- */
  const T = window.T || ((s, v) => (v ? s.replace(/\{(\w+)\}/g, (m, k) => (v[k] !== undefined ? v[k] : m)) : s));
  const LANG = (window.DDI18N && window.DDI18N.lang) || {code: 'en', voice: 'en-IN'};
  const sameLang = (a, b) => String(a).toLowerCase().replace('_', '-').split('-')[0] === String(b).toLowerCase().replace('_', '-').split('-')[0];
  // Voice settings (⚙ Settings → Voice): lang = voice language tag ('' = the app's language),
  // voice = a chosen voice's id for that language, gender = '' | 'female' | 'male', rate = speed.
  const VKEY = 'dd-voice';
  let vp = {};
  try { vp = JSON.parse(localStorage.getItem(VKEY) || '{}') || {}; } catch (e) { vp = {}; }
  const voicePrefs = () => Object.assign({lang: '', voice: '', gender: '', rate: 0.9}, vp);
  function setVoicePrefs(p) { vp = Object.assign({}, vp, p); try { localStorage.setItem(VKEY, JSON.stringify(vp)); } catch (e) { /* ignore */ } }
  const voiceLangTag = () => vp.lang || LANG.voice;
  // Voices to try, best first: the chosen voice language, the app language, a close fallback (e.g. Urdu for Kashmiri), then English.
  const voiceTags = () => [...new Set([voiceLangTag(), LANG.voice, vp.lang ? '' : LANG.alt, 'en-IN'].filter(Boolean))];
  // Devices rarely say whether a voice is male or female; guess from well-known voice names, else unknown.
  const FEMALE = /\bfemale\b|swara|pallavi|shruti|sapna|sobhana|aarohi|dhwani|tanishaa|\bgul\b|neerja|kalpana|heera|ananya|aditi|raveena|vani|zira|hazel|susan|aria|jenny|sonia|libby|natasha|samantha|\bgoogle (?!.*\bmale\b)/i;
  const MALE = /\bmale\b|madhur|valluvar|mohan|gagan|midhun|manohar|niranjan|bashkar|salman|hemant|prabhat|ravi\b|\bkumar|david|mark\b|guy\b|ryan|aarav|kunal/i;
  const genderOf = (name) => (/\bfemale\b/i.test(name) ? 'female' : MALE.test(name) ? 'male' : FEMALE.test(name) ? 'female' : '');

  function webVoices() {
    return new Promise((done) => {
      const ss = window.speechSynthesis;
      if (!ss) return done([]);
      const now = ss.getVoices() || [];
      if (now.length) return done(now);
      const t = setTimeout(() => done(ss.getVoices() || []), 2500);
      ss.addEventListener('voiceschanged', () => { clearTimeout(t); done(ss.getVoices() || []); }, {once: true});
    });
  }
  // Voices on this device for one language: [{id, name, gender, local}]. id = index (Android) or voiceURI (browser).
  const vcache = {};
  async function listVoices(tag) {
    tag = tag || voiceLangTag();
    if (vcache[tag]) return vcache[tag];
    let out = [];
    if (TTS) {
      try {
        const all = ((await TTS.getSupportedVoices()) || {}).voices || [];
        out = all.map((v, i) => ({id: String(i), name: v.voiceURI || v.name, gender: genderOf(v.voiceURI || ''), local: v.localService !== false, lang: v.lang}))
          .filter((v) => sameLang(v.lang, tag));
      } catch (e) { out = []; }
    } else {
      out = (await webVoices()).filter((v) => sameLang(v.lang, tag))
        .map((v) => ({id: v.voiceURI || v.name, name: v.name, gender: genderOf(v.name), local: v.localService !== false, lang: v.lang}));
    }
    // Exact country first (hi-IN before hi-PK), voices that work offline first.
    const want = String(tag).toLowerCase();
    out.sort((a, b) => (String(b.lang).toLowerCase().replace('_', '-') === want) - (String(a.lang).toLowerCase().replace('_', '-') === want) || b.local - a.local);
    if (out.length) vcache[tag] = out;
    return out;
  }
  try { if (window.speechSynthesis) window.speechSynthesis.addEventListener('voiceschanged', () => { for (const k of Object.keys(vcache)) delete vcache[k]; }); } catch (e) { /* ignore */ }
  // Which voice to use for a language, and the pitch: the chosen voice, else one of the chosen type,
  // else the device's default with a higher (female) or lower (male) pitch.
  async function chooseVoice(tag) {
    const p = voicePrefs(), list = await listVoices(tag);
    let v = (p.voice && (p.lang || LANG.voice) === tag && list.find((x) => x.id === p.voice)) || null;
    if (!v && p.gender) v = list.find((x) => x.gender === p.gender) || null;
    const picked = !!(v && p.voice && v.id === p.voice);
    const pitch = !picked && p.gender && (!v || v.gender !== p.gender) ? (p.gender === 'female' ? 1.2 : 0.8) : 1.0;
    return {v, pitch};
  }

  /* ---------- speech out ---------- */
  async function browserSpeak(text) {
    const ss = window.speechSynthesis;
    if (!ss || typeof SpeechSynthesisUtterance === 'undefined') return false;
    const vs = await webVoices();
    let voice = null, pitch = 1.0, lang = voiceLangTag();
    for (const tag of voiceTags()) {
      const c = await chooseVoice(tag);
      const v = (c.v && vs.find((x) => (x.voiceURI || x.name) === c.v.id)) || vs.find((x) => String(x.lang).toLowerCase().replace('_', '-') === tag.toLowerCase()) || vs.find((x) => sameLang(x.lang, tag));
      if (v) { voice = v; pitch = c.pitch; lang = v.lang; break; }
    }
    return new Promise((done) => {
      try {
        ss.cancel();
        const u = new SpeechSynthesisUtterance(String(text).slice(0, 1900));
        if (voice) u.voice = voice;
        u.lang = lang; u.rate = voicePrefs().rate; u.pitch = pitch;
        u.onend = () => done(true); u.onerror = () => done(false);
        ss.speak(u);
      } catch (e) { done(false); }
    });
  }
  async function speak(text) {
    if (!text) return;
    if (TTS) {
      for (const lang of voiceTags()) {
        try {
          const c = await chooseVoice(lang);
          const o = {text: String(text).slice(0, 3900), lang, rate: voicePrefs().rate, pitch: c.pitch, volume: 1.0};
          if (c.v) o.voice = Number(c.v.id);
          await TTS.speak(o); return;
        } catch (e) { /* language not installed on this phone: try the next one */ }
      }
    }
    await browserSpeak(text);
  }

  /* ---------- is the voice for the chosen language on this device? ---------- */
  // have: 'own' (the voice language itself), 'alt' (a close language, e.g. Hindi for Sanskrit) or 'english'.
  // missing: the phone knows the voice but it isn't downloaded yet (Android). canInstall: we can open the download screen.
  async function voiceStatus() {
    const tag = voiceLangTag(), alt = vp.lang ? '' : LANG.alt;
    const r = {tag, alt, have: 'english', missing: false, canInstall: !!VoiceSetup, google: true,
      where: native ? 'android' : /Windows/i.test(navigator.userAgent) ? 'windows' : /Android/i.test(navigator.userAgent) ? 'web-android' : 'other',
      edge: /Edg\//.test(navigator.userAgent)};
    if (sameLang(tag, 'en')) { r.have = 'own'; return r; }
    if (TTS) {
      if (VoiceSetup) {
        try {
          const st = await VoiceSetup.status({lang: tag});
          r.missing = st.state === 'missing_data'; r.google = st.google !== false;
          if (st.state === 'ready') { r.have = 'own'; return r; }
        } catch (e) { /* older app: fall through */ }
      }
      for (const [t, have] of [[tag, 'own'], [alt, 'alt']]) {
        if (!t) continue;
        try { if ((await TTS.isLanguageSupported({lang: t})).supported) { r.have = have; return r; } } catch (e) { /* ignore */ }
      }
      return r;
    }
    const vs = await webVoices();
    if (vs.some((v) => sameLang(v.lang, tag))) r.have = 'own';
    else if (alt && vs.some((v) => sameLang(v.lang, alt))) r.have = 'alt';
    return r;
  }
  async function installVoice() {
    if (!VoiceSetup) return false;
    try { await VoiceSetup.install(); return true; } catch (e) { return false; }
  }
  async function voiceSettings() {
    if (!VoiceSetup) return false;
    try { await VoiceSetup.settings(); return true; } catch (e) { return false; }
  }

  function stopSpeaking() {
    try { if (TTS) TTS.stop().catch(() => {}); } catch (e) { /* ignore */ }
    try { if (window.speechSynthesis) window.speechSynthesis.cancel(); } catch (e) { /* ignore */ }
  }

  /* ---------- dictation (speech in) ---------- */
  async function getDictation() {
    const handlers = {partial: () => {}, final: () => {}, state: () => {}};
    const api = {
      onPartial: (f) => { handlers.partial = f; }, onFinal: (f) => { handlers.final = f; }, onState: (f) => { handlers.state = f; },
      start: null, stop: null
    };
    if (STT) {
      try {
        const av = await STT.available();
        if (!av || !av.available) return null;
      } catch (e) { return null; }
      let last = '';
      STT.addListener('partialResults', (d) => { last = (d.matches || [])[0] || ''; handlers.partial({text: last}); });
      STT.addListener('listeningState', (d) => {
        if (d.status === 'stopped') { if (last) handlers.final({text: last}); last = ''; handlers.state({state: 'idle'}); }
        else handlers.state({state: 'listening'});
      });
      api.start = async () => {
        const p = await STT.requestPermissions();
        if (p && p.speechRecognition && p.speechRecognition !== 'granted') throw Object.assign(new Error('Microphone not allowed'), {code: 'not_granted'});
        last = '';
        handlers.state({state: 'listening'});
        await STT.start({language: LANG.voice, maxResults: 1, partialResults: true, popup: false}).catch((e) => (LANG.alt ? STT.start({language: LANG.alt, maxResults: 1, partialResults: true, popup: false}) : Promise.reject(e)));
      };
      api.stop = () => STT.stop();
      return api;
    }
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    // Electron has the API but no speech service behind it, so hide the mic there.
    if (!SR || /Electron/i.test(navigator.userAgent)) return null;
    let rec = null;
    api.start = async () => {
      rec = new SR(); rec.lang = LANG.voice; rec.interimResults = true; rec.continuous = false;
      rec.onresult = (ev) => {
        let interim = '';
        for (let i = ev.resultIndex; i < ev.results.length; i++) {
          const t = ev.results[i][0].transcript;
          if (ev.results[i].isFinal) handlers.final({text: t}); else interim += t;
        }
        if (interim) handlers.partial({text: interim});
      };
      rec.onstart = () => handlers.state({state: 'listening'});
      rec.onend = () => handlers.state({state: 'idle'});
      rec.onerror = (e) => { if (e.error === 'not-allowed') handlers.state({state: 'idle'}); };
      rec.start();
    };
    api.stop = async () => { if (rec) rec.stop(); };
    return api;
  }

  /* ---------- reminders as real notifications ---------- */
  const slotLabel = {morning: T('Morning'), afternoon: T('Afternoon'), night: T('Night')};
  const foodWords = {before: T('before food'), after: T('after food')};
  let channelMade = false;
  async function scheduleReminders(people, defTimes) {
    if (!Notes) return false;
    try {
      const perm = await Notes.checkPermissions();
      if (perm.display !== 'granted') { const r = await Notes.requestPermissions(); if (r.display !== 'granted') return false; }
      if (!channelMade) {
        try { await Notes.createChannel({id: 'medicine', name: T('Medicine reminders'), description: T('Time to take medicine'), importance: 5, visibility: 1, vibration: true}); } catch (e) { /* older Android */ }
        channelMade = true;
      }
      const pending = await Notes.getPending();
      if (pending.notifications && pending.notifications.length) await Notes.cancel({notifications: pending.notifications.map((n) => ({id: n.id}))});
      const list = []; let id = 1000;
      for (const p of people) {
        for (const slot of ['morning', 'afternoon', 'night']) {
          const meds = p.meds.filter((m) => m.slots.includes(slot));
          id++;
          if (!meds.length) continue;
          const [h, mi] = String((p.times || {})[slot] || defTimes[slot]).split(':').map(Number);
          list.push({
            id, channelId: 'medicine',
            title: T('Medicine time for {name}', {name: p.name}) + ' · ' + slotLabel[slot],
            body: meds.map((m) => (m.purpose || m.name) + (foodWords[m.food] ? ' (' + foodWords[m.food] + ')' : '')).join(', '),
            schedule: {on: {hour: h, minute: mi}, repeats: true, allowWhileIdle: true},
            isExactNotification: false,
            extra: {pid: p.id, slot}
          });
        }
      }
      const KIND = {followup: T('Follow-up visit'), screening: T('Yearly health check-up'), bp: T('Check blood pressure (BP)'), sugar: T('Check blood sugar (RBS)'), injection: T('Injection'), vaccine: T('Vaccine dose'), test: T('Test'), refill: T('Refill medicines'), other: T('Reminder')};
      let aid = 5000;
      for (const p of people) for (const a of p.appts || []) {
        const [y, mo, d] = a.date.split('-').map(Number), [h, mi] = a.time.split(':').map(Number);
        const at = new Date(y, mo - 1, d, h, mi), eve = new Date(y, mo - 1, d - 1, 19, 0);
        const title = (KIND[a.kind] || KIND.other) + ' · ' + p.name, body = (a.org ? a.org + ': ' : '') + (a.note || '');
        if (eve > new Date() && aid < 5400) list.push({id: aid++, channelId: 'medicine', title: T('Tomorrow at {time}', {time: a.time}) + ': ' + title, body, schedule: {at: eve, allowWhileIdle: true}, extra: {pid: p.id, appt: a.id}});
        if (at > new Date() && aid < 5400) list.push({id: aid++, channelId: 'medicine', title: T('Now') + ': ' + title, body, schedule: {at, allowWhileIdle: true}, extra: {pid: p.id, appt: a.id}});
      }
      if (list.length) await Notes.schedule({notifications: list});
      return true;
    } catch (e) { console.warn('reminders', e); return false; }
  }
  async function notify(title, body) {
    if (native) return; // Android uses the scheduled notifications above
    try {
      if (!('Notification' in window)) return;
      if (Notification.permission === 'default') await Notification.requestPermission();
      if (Notification.permission === 'granted') new Notification(title, {body: body.slice(0, 290), icon: 'icons/icon-192.png'});
    } catch (e) { /* ignore */ }
  }

  /* ---------- AI ---------- */
  const AI_KEY = 'dawai-ai-settings';
  let aiCfg = {mode: 'auto'};
  let sameOriginServer = null; // filled by detectServer()

  async function detectServer() {
    if (native || !/^https?:$/.test(location.protocol)) { sameOriginServer = null; return null; }
    try {
      const r = await fetch('api/health', {cache: 'no-store'});
      sameOriginServer = r.ok ? await r.json() : null;
    } catch (e) { sameOriginServer = null; }
    return sameOriginServer;
  }

  function effectiveMode() {
    // A key-based choice without a key (or a server choice without an address, in the app) is not usable yet.
    if ((aiCfg.mode === 'gemini' || aiCfg.mode === 'anthropic') && !aiCfg.apiKey) return 'none';
    if (aiCfg.mode === 'server' && !aiCfg.serverUrl && !sameOriginServer) return 'none';
    if (aiCfg.mode && aiCfg.mode !== 'auto') return aiCfg.mode;
    return sameOriginServer ? 'server' : 'none';
  }

  /* On Android, AI calls go through the phone's own network code (CapacitorHttp), so a laptop AI on the
     home network or a cloud AI works without browser CORS limits. Only AI calls use it: switching it on
     for every request (the old global setting) broke Firebase's live connection, so Care Link could not
     read or write anything on Android. */
  const NHttp = plugin('CapacitorHttp');
  async function aiFetch(url, opts) {
    if (!NHttp) return fetch(url, opts);
    opts = opts || {};
    let data = opts.body;
    try { if (typeof data === 'string') data = JSON.parse(data); } catch (e) { /* send as text */ }
    const r = await NHttp.request({url: String(url), method: opts.method || 'GET', headers: opts.headers || {}, data, responseType: 'text', connectTimeout: 30000, readTimeout: 120000});
    const body = typeof r.data === 'string' ? r.data : JSON.stringify(r.data);
    return {ok: r.status >= 200 && r.status < 300, status: r.status, text: async () => body, json: async () => JSON.parse(body)};
  }

  async function callServer(req) {
    const base = (aiCfg.serverUrl || '').trim().replace(/\/+$/, '');
    const url = base ? base + '/api/ai' : 'api/ai';
    const headers = {'Content-Type': 'application/json'};
    if (aiCfg.token) headers.Authorization = 'Bearer ' + aiCfg.token;
    let res;
    try { res = await aiFetch(url, {method: 'POST', headers, body: JSON.stringify(req)}); }
    catch (e) { throw Object.assign(new Error('Could not reach the AI server at ' + (base || 'this computer') + '.'), {code: 'offline'}); }
    let j = {};
    try { j = await res.json(); } catch (e) { /* ignore */ }
    if (!res.ok) throw Object.assign(new Error(j.error || ('Server error ' + res.status)), {code: j.code || (res.status === 429 ? 'rate_limited' : 'ai_error')});
    return j.text || '';
  }

  async function aiText(prompt, opts) {
    const req = {prompt, images: (opts && opts.images) || [], json: !!(opts && opts.json)};
    const mode = effectiveMode();
    if (mode === 'none') throw Object.assign(new Error('AI is not set up.'), {code: 'not_configured'});
    if (mode === 'server') return callServer(req);
    const cfg = {provider: mode, apiKey: aiCfg.apiKey, model: aiCfg.model, baseUrl: aiCfg.baseUrl};
    return window.DawaiAI.run(cfg, req, aiFetch);
  }

  async function blobToDataUrl(b) {
    if (typeof b === 'string') return b;
    return new Promise((ok, bad) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = bad; r.readAsDataURL(b); });
  }

  /** Same shape as the Claude `sample` capability the page was written for. */
  const sample = async function (prompt, opts) {
    const images = await Promise.all(((opts && opts.images) || []).map(blobToDataUrl));
    const text = await aiText(prompt, {images});
    if (opts && opts.onText) opts.onText({text});
    return {text};
  };
  sample.json = async function (prompt, opts) {
    const images = await Promise.all(((opts && opts.images) || []).map(blobToDataUrl));
    const text = await aiText(prompt, {images, json: true});
    return window.DawaiAI.parseJsonReply(text);
  };

  async function loadAISettings() {
    aiCfg = Object.assign({mode: 'auto'}, (await store.get(AI_KEY)) || {});
    await detectServer();
    return aiCfg;
  }
  async function saveAISettings(c) { aiCfg = Object.assign({mode: 'auto'}, c); await store.set(AI_KEY, aiCfg); }
  async function testAI() {
    const t = await aiText('Reply with exactly the word: ready');
    return String(t).trim().slice(0, 80);
  }

  window.Platform = {
    native, plugin, store, speak, stopSpeaking, getDictation, scheduleReminders, notify,
    voiceStatus, installVoice, voiceSettings, voiceLang: LANG, listVoices, voicePrefs, setVoicePrefs, voiceLangTag,
    sample, loadAISettings, saveAISettings, testAI, detectServer,
    get aiSettings() { return Object.assign({}, aiCfg); },
    get aiMode() { return effectiveMode(); },
    get sameOriginServer() { return sameOriginServer; },
    onNotificationTap(f) { if (Notes) Notes.addListener('localNotificationActionPerformed', (a) => f(a.notification && a.notification.extra)); }
  };
})();
