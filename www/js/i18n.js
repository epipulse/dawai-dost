/* Dawai Dost languages: English, Hindi and the 15 languages on the Indian rupee note's language panel.

   How text is translated
   - Dictionaries (www/i18n/<code>.js) map the ENGLISH text to the translation. Missing entries show English.
   - Page text: each "unit" is a sentence-sized piece of the page. Inline tags inside it (bold, links, the
     person's name) become numbered markers, e.g. 'Tap <0>Create API key</0>, then <1>Copy</1>.'
     Translators move the markers with the words; the original elements (links, ids, classes) are kept.
   - Code text: T('Now showing: {name}', {name}) with {placeholders}.
   - scripts/i18n-extract.js uses the SAME unit rules (exported below) to list every English string.

   Choosing a language reloads the page, so everything (including voice) switches at once. */
(function (root) {
  'use strict';

  const LANGS = [
    // code, name in its own script, English name, voice (TTS / speech recognition), voice fallback, right-to-left
    {code: 'en', name: 'English', en: 'English', voice: 'en-IN'},
    {code: 'hi', name: 'हिन्दी', en: 'Hindi', voice: 'hi-IN'},
    {code: 'as', name: 'অসমীয়া', en: 'Assamese', voice: 'as-IN', alt: 'bn-IN'},
    {code: 'bn', name: 'বাংলা', en: 'Bengali', voice: 'bn-IN'},
    {code: 'gu', name: 'ગુજરાતી', en: 'Gujarati', voice: 'gu-IN'},
    {code: 'kn', name: 'ಕನ್ನಡ', en: 'Kannada', voice: 'kn-IN'},
    {code: 'ks', name: 'کٲشُر', en: 'Kashmiri', voice: 'ks-IN', alt: 'ur-IN', rtl: true},
    {code: 'kok', name: 'कोंकणी', en: 'Konkani', voice: 'kok-IN', alt: 'mr-IN'},
    {code: 'ml', name: 'മലയാളം', en: 'Malayalam', voice: 'ml-IN'},
    {code: 'mr', name: 'मराठी', en: 'Marathi', voice: 'mr-IN'},
    {code: 'ne', name: 'नेपाली', en: 'Nepali', voice: 'ne-NP', alt: 'hi-IN'},
    {code: 'or', name: 'ଓଡ଼ିଆ', en: 'Odia', voice: 'or-IN'},
    {code: 'pa', name: 'ਪੰਜਾਬੀ', en: 'Punjabi', voice: 'pa-IN'},
    {code: 'sa', name: 'संस्कृतम्', en: 'Sanskrit', voice: 'sa-IN', alt: 'hi-IN'},
    {code: 'ta', name: 'தமிழ்', en: 'Tamil', voice: 'ta-IN'},
    {code: 'te', name: 'తెలుగు', en: 'Telugu', voice: 'te-IN'},
    {code: 'ur', name: 'اردو', en: 'Urdu', voice: 'ur-IN', rtl: true}
  ];

  /* ---------- unit rules (shared with scripts/i18n-extract.js) ----------
     Works on a simple tree: {type: 'text', text} or {type: 'el', tag, attrs, children}. */
  const INLINE = new Set(['b', 'strong', 'i', 'em', 'a', 'small', 'span', 'br', 'code', 'abbr']);
  const SKIP = new Set(['script', 'style', 'svg', 'textarea', 'video', 'canvas', 'template', 'noscript', 'select']);
  const ATTRS = ['placeholder', 'aria-label', 'title', 'alt'];
  const norm = (s) => String(s).replace(/\s+/g, ' ').trim();
  const hasWords = (s) => /\p{L}{2,}/u.test(s);
  const skipEl = (n) => n.type === 'el' && (SKIP.has(n.tag) || n.attrs.translate === 'no' || /\bnotranslate\b/.test(n.attrs.class || ''));
  /** Only text and inline elements inside (so it can be translated as one sentence). */
  function isPure(n) {
    if (n.type === 'text') return true;
    if (skipEl(n) || !INLINE.has(n.tag)) return false;
    return n.children.every(isPure);
  }
  /** An element whose content is one sentence: only text and inline elements inside. */
  const pureBlock = (n) => n.type === 'el' && !skipEl(n) && n.children.every(isPure);
  /** The English key for a unit: text with inline elements as <0>…</0>, <1/> for empty ones (like <br>). */
  function unitKey(n) {
    let i = 0;
    const walk = (node) => node.children.map((c) => {
      if (c.type === 'text') return c.text;
      const k = i++;
      return c.children.length ? '<' + k + '>' + walk(c) + '</' + k + '>' : '<' + k + '/>';
    }).join('');
    return norm(walk(n));
  }
  /** Calls fn(kind, node, key) for every translatable unit under node. kind: 'unit' | 'text' | 'attr:<name>'. */
  function collect(node, fn) {
    if (node.type === 'el') {
      for (const a of ATTRS) if (node.attrs[a] && hasWords(node.attrs[a])) fn('attr:' + a, node, norm(node.attrs[a]));
      if (node.tag === 'option' && hasWords(textOf(node))) { fn('unit', node, unitKey(node)); return; }
    }
    if (skipEl(node) && node.tag !== 'select') return;
    for (const c of node.children || []) {
      if (c.type === 'text') { if (hasWords(c.text)) fn('text', c, norm(c.text)); continue; }
      if (skipEl(c)) { if (c.tag === 'select') collect(c, fn); else if (c.type === 'el') for (const a of ATTRS) if (c.attrs[a] && hasWords(c.attrs[a])) fn('attr:' + a, c, norm(c.attrs[a])); continue; }
      if (pureBlock(c) && hasWords(textOf(c))) {
        for (const a of ATTRS) if (c.attrs[a] && hasWords(c.attrs[a])) fn('attr:' + a, c, norm(c.attrs[a]));
        eachDescendantAttr(c, fn);
        fn('unit', c, unitKey(c));
      } else collect(c, fn);
    }
  }
  function eachDescendantAttr(n, fn) {
    for (const c of n.children) if (c.type === 'el') { for (const a of ATTRS) if (c.attrs[a] && hasWords(c.attrs[a])) fn('attr:' + a, c, norm(c.attrs[a])); eachDescendantAttr(c, fn); }
  }
  const textOf = (n) => n.type === 'text' ? n.text : (n.children || []).map(textOf).join('');

  /* ---------- runtime (browser) ---------- */
  const KEY = 'dd-lang';
  const DATA = root.DDI18N_DATA = root.DDI18N_DATA || {};
  let code = 'en';
  try {
    const q = typeof location !== 'undefined' && /[?&]lang=([a-z]{2,3})\b/.exec(location.search);
    const saved = q ? q[1] : (typeof localStorage !== 'undefined' && localStorage.getItem(KEY));
    if (saved && LANGS.some((l) => l.code === saved)) code = saved;
  } catch (e) { /* storage blocked */ }
  const lang = () => LANGS.find((l) => l.code === code) || LANGS[0];

  function lookup(s) { const d = DATA[code]; return (d && typeof d[s] === 'string' && d[s]) || s; }
  /** Translate a code string. vars fill {placeholders}. */
  function T(s, vars) {
    let out = code === 'en' ? s : lookup(s);
    if (vars) out = out.replace(/\{(\w+)\}/g, (m, k) => (vars[k] !== undefined && vars[k] !== null ? String(vars[k]) : m));
    return out;
  }

  // DOM -> simple tree (keeps a pointer to the real node)
  function toTree(dom) {
    if (dom.nodeType === 3) return {type: 'text', text: dom.nodeValue, dom};
    if (dom.nodeType !== 1) return null;
    const attrs = {};
    for (const a of dom.attributes) attrs[a.name] = a.value;
    return {type: 'el', tag: dom.tagName.toLowerCase(), attrs, dom, children: [...dom.childNodes].map(toTree).filter(Boolean)};
  }
  // Rebuild a unit from a translated string, reusing the original inline elements (ids, links, classes stay).
  function applyUnit(n, translated) {
    const els = [];
    (function index(node) { for (const c of node.children) if (c.type === 'el') { els.push(c.dom); index(c); } })(n);
    const frag = document.createDocumentFragment();
    const re = /<(\d+)\/>|<(\d+)>|<\/(\d+)>|([^<]+|<)/g;
    const stack = [frag];
    let m;
    while ((m = re.exec(translated))) {
      const top = stack[stack.length - 1];
      if (m[1] !== undefined) { const e = els[+m[1]]; if (e) top.appendChild(e.cloneNode(false)); }
      else if (m[2] !== undefined) { const e = els[+m[2]]; const c = e ? e.cloneNode(false) : document.createElement('span'); top.appendChild(c); stack.push(c); }
      else if (m[3] !== undefined) { if (stack.length > 1) stack.pop(); }
      else top.appendChild(document.createTextNode(m[4]));
    }
    n.dom.replaceChildren(frag);
  }
  function translateDOM(rootEl) {
    if (code === 'en') return;
    const tree = toTree(rootEl || document.body);
    collect(tree, (kind, node, key) => {
      const tr = lookup(key);
      if (tr === key) return;
      if (kind === 'text') node.dom.nodeValue = node.dom.nodeValue.replace(/\S[\s\S]*\S|\S/, tr);
      else if (kind === 'unit') applyUnit(node, tr);
      else node.dom.setAttribute(kind.slice(5), tr);
    });
  }

  function setLang(c) {
    if (!LANGS.some((l) => l.code === c)) return;
    try { localStorage.setItem(KEY, c); } catch (e) { /* ignore */ }
    if (typeof location !== 'undefined') location.reload();
  }
  const chosen = () => { try { return !!localStorage.getItem(KEY); } catch (e) { return true; } };

  const api = {
    LANGS, T, translateDOM, setLang, chosen,
    get code() { return code; },
    get lang() { return lang(); },
    get locale() { return code === 'en' ? 'en-IN' : (code + '-IN'); },
    /** Language name in English, for telling the AI which language to answer in. */
    get aiLanguage() { return lang().en; },
    // shared with the extractor
    rules: {collect, unitKey, isPure, norm, hasWords, INLINE, SKIP, ATTRS}
  };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }
  root.DDI18N = api;
  root.T = T;

  // Load this language's dictionary before the app scripts run, then set direction and language on <html>.
  if (code !== 'en' && !DATA[code] && typeof document !== 'undefined' && document.readyState === 'loading') {
    const here = document.currentScript && document.currentScript.src ? document.currentScript.src.replace(/js\/i18n\.js.*$/, '') : '';
    document.write('<script src="' + here + 'i18n/' + code + '.js"><\/script>');
  }
  if (typeof document !== 'undefined') {
    document.documentElement.lang = code;
    document.documentElement.dir = lang().rtl ? 'rtl' : 'ltr';
  }
})(typeof window !== 'undefined' ? window : globalThis);
