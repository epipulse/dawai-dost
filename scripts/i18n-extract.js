/* Lists every English string in the app, for translators, and checks the translations.

   node scripts/i18n-extract.js           writes www/i18n/source.json (all English strings + where they appear)
   node scripts/i18n-extract.js --check   fails if source.json is out of date or a translation breaks
                                          {placeholders} / <0>markers</0>; reports missing translations

   Page text uses the same unit rules as the app (www/js/i18n.js). Code text is every T('...') call. */
'use strict';
const fs = require('fs');
const path = require('path');
const I18N = require('../www/js/i18n.js');
const root = path.join(__dirname, '..');
const WWW = path.join(root, 'www');

/* ---------- a small HTML parser (enough for our own index.html) ---------- */
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
const RAW = new Set(['script', 'style']);
function decode(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp|#39);/gi, (m, e) => {
    const l = e.toLowerCase();
    if (l[0] === '#') return String.fromCodePoint(l[1] === 'x' ? parseInt(l.slice(2), 16) : parseInt(l.slice(1), 10));
    return {amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0'}[l];
  });
}
function parseAttrs(s) {
  const attrs = {}, re = /([^\s=\/"'>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
  let m;
  while ((m = re.exec(s))) attrs[m[1].toLowerCase()] = decode(m[2] ?? m[3] ?? m[4] ?? '');
  return attrs;
}
function parse(html) {
  const doc = {type: 'el', tag: '#root', attrs: {}, children: []};
  const stack = [doc];
  const re = /<!--[\s\S]*?-->|<!doctype[^>]*>|<\/([a-zA-Z][\w-]*)\s*>|<([a-zA-Z][\w-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>|([^<]+)|</gi;
  let m;
  while ((m = re.exec(html))) {
    const top = stack[stack.length - 1];
    if (m[4] !== undefined || m[0] === '<') { top.children.push({type: 'text', text: decode(m[4] ?? '<')}); continue; }
    if (m[1]) { // closing tag
      const t = m[1].toLowerCase();
      for (let i = stack.length - 1; i > 0; i--) if (stack[i].tag === t) { stack.length = i; break; }
      continue;
    }
    if (!m[2]) continue; // comment / doctype
    const tag = m[2].toLowerCase(), rest = m[3] || '';
    const el = {type: 'el', tag, attrs: parseAttrs(rest.replace(/\/\s*$/, '')), children: []};
    top.children.push(el);
    if (RAW.has(tag)) { // skip raw text up to the closing tag
      const end = html.toLowerCase().indexOf('</' + tag, re.lastIndex);
      re.lastIndex = end < 0 ? html.length : end;
      continue;
    }
    if (!VOID.has(tag) && !/\/\s*$/.test(rest)) stack.push(el);
  }
  return doc;
}
const find = (n, tag) => n.type === 'el' && n.tag === tag ? n : (n.children || []).map((c) => find(c, tag)).find(Boolean);

/* ---------- collect ---------- */
function extract() {
  const found = new Map(); // key -> Set(where)
  const add = (k, where) => { if (!found.has(k)) found.set(k, new Set()); found.get(k).add(where); };
  const body = find(parse(fs.readFileSync(path.join(WWW, 'index.html'), 'utf8')), 'body');
  I18N.rules.collect(body, (kind, node, key) => {
    const id = node.type === 'el' ? (node.attrs.id ? '#' + node.attrs.id : node.tag) : 'text';
    add(key, 'index.html ' + (kind.startsWith('attr:') ? kind.slice(5) + ' of ' + id : id));
  });
  const jsDir = path.join(WWW, 'js');
  for (const f of fs.readdirSync(jsDir).filter((x) => x.endsWith('.js') && x !== 'i18n.js')) {
    const src = fs.readFileSync(path.join(jsDir, f), 'utf8');
    const re = /\bT\(\s*'((?:[^'\\\n]|\\.)*)'\s*[,)]/g;
    let m;
    while ((m = re.exec(src))) {
      const s = m[1].replace(/\\n/g, '\n').replace(/\\(['"\\])/g, '$1');
      const line = src.slice(0, m.index).split('\n').length;
      add(s, 'js/' + f + ':' + line);
    }
  }
  return [...found.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([key, where]) => ({key, where: [...where].slice(0, 3).join('; ')}));
}

/* ---------- check a dictionary ---------- */
const tokens = (s, re) => (s.match(re) || []).sort().join(' ');
function checkDict(codeName, dict, keys) {
  const problems = [], missing = [];
  for (const k of keys) {
    const v = dict[k];
    if (typeof v !== 'string' || !v.trim()) { missing.push(k); continue; }
    if (tokens(k, /\{\w+\}/g) !== tokens(v, /\{\w+\}/g)) problems.push('placeholders differ: ' + JSON.stringify(k));
    if (tokens(k, /<\/?\d+\/?>/g) !== tokens(v, /<\/?\d+\/?>/g)) problems.push('markers differ: ' + JSON.stringify(k));
  }
  const extra = Object.keys(dict).filter((k) => !keys.includes(k));
  return {problems, missing, extra};
}
function loadDict(code) {
  const f = path.join(WWW, 'i18n', code + '.js');
  if (!fs.existsSync(f)) return null;
  const sandbox = {DDI18N_DATA: {}};
  new Function('window', 'globalThis', 'DDI18N_DATA', fs.readFileSync(f, 'utf8'))(sandbox, sandbox, sandbox.DDI18N_DATA);
  return sandbox.DDI18N_DATA[code] || null;
}

module.exports = {extract, parse, checkDict, loadDict};

if (require.main === module) {
  const items = extract();
  const out = path.join(WWW, 'i18n', 'source.json');
  const json = JSON.stringify({note: 'English strings of the app. Generated by scripts/i18n-extract.js. Translations live in <code>.js.', count: items.length, strings: items}, null, 1) + '\n';
  if (process.argv.includes('--check')) {
    let bad = false;
    const cur = fs.existsSync(out) ? fs.readFileSync(out, 'utf8') : '';
    if (cur !== json) { console.error('www/i18n/source.json is out of date: run "npm run i18n".'); bad = true; }
    const keys = items.map((x) => x.key);
    for (const L of I18N.LANGS.filter((l) => l.code !== 'en')) {
      const d = loadDict(L.code);
      if (!d) { console.log(L.code + ': no dictionary yet (shows English)'); continue; }
      const r = checkDict(L.code, d, keys);
      console.log(L.code + ': ' + (keys.length - r.missing.length) + '/' + keys.length + ' translated' + (r.extra.length ? ', ' + r.extra.length + ' unused' : '') + (r.problems.length ? ', ' + r.problems.length + ' PROBLEMS' : ''));
      for (const p of r.problems.slice(0, 10)) console.error('  ' + L.code + ' ' + p);
      if (r.problems.length) bad = true;
    }
    process.exit(bad ? 1 : 0);
  }
  fs.mkdirSync(path.dirname(out), {recursive: true});
  fs.writeFileSync(out, json);
  console.log('Wrote www/i18n/source.json: ' + items.length + ' strings');
}
