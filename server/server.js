/* Dawai Dost server: serves the app and relays AI requests.
   No npm packages needed. Node 20+.

   Run:   npm start            (then open http://localhost:8787)
   Config: environment variables or a .env file in the project folder (see .env.example).

   Security: the AI relay answers requests from THIS computer only, unless APP_TOKEN is set.
   Other devices (your phone) must send the token, which you enter in the app's AI settings. */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const AI = require('../www/js/ai-providers.js');

/* ---------- config ---------- */
function loadDotEnv(file) {
  try {
    for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
      const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
      if (m && !line.trim().startsWith('#') && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  } catch (e) { /* no .env file: fine */ }
}
loadDotEnv(path.join(__dirname, '..', '.env'));
if (process.env.DAWAI_ENV_FILE) loadDotEnv(process.env.DAWAI_ENV_FILE);

function aiConfig() {
  const e = process.env;
  const provider = (e.AI_PROVIDER || 'openai').toLowerCase();
  if (provider === 'gemini') return {provider, apiKey: e.GEMINI_API_KEY || e.AI_API_KEY, model: e.AI_MODEL || 'gemini-flash-latest'};
  if (provider === 'anthropic') return {provider, apiKey: e.ANTHROPIC_API_KEY || e.AI_API_KEY, model: e.AI_MODEL || 'claude-sonnet-5-5'};
  return {provider: 'openai', baseUrl: e.AI_BASE_URL || 'http://localhost:11434/v1', model: e.AI_MODEL || 'gemma3:4b', apiKey: e.AI_API_KEY || ''};
}

const WWW = path.join(__dirname, '..', 'www');
const TYPES = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.map': 'application/json'};
const MAX_BODY = 25 * 1024 * 1024;

/* ---------- helpers ---------- */
function send(res, status, obj, extra) {
  const body = typeof obj === 'string' ? obj : JSON.stringify(obj);
  res.writeHead(status, Object.assign({'Content-Type': typeof obj === 'string' ? 'text/plain; charset=utf-8' : 'application/json'}, extra || {}));
  res.end(body);
}
function cors(req) {
  return {
    'Access-Control-Allow-Origin': req.headers.origin || '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '600',
    Vary: 'Origin'
  };
}
function isLocal(req) {
  const a = req.socket.remoteAddress || '';
  return a === '127.0.0.1' || a === '::1' || a === '::ffff:127.0.0.1';
}
function readBody(req) {
  return new Promise((ok, bad) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > MAX_BODY) { bad(Object.assign(new Error('Too large'), {status: 413})); req.destroy(); } else chunks.push(c); });
    req.on('end', () => ok(Buffer.concat(chunks).toString('utf8')));
    req.on('error', bad);
  });
}
const hits = new Map();
function rateLimited(ip) {
  const now = Date.now(), win = 60000, max = Number(process.env.RATE_LIMIT_PER_MIN || 30);
  const list = (hits.get(ip) || []).filter((t) => now - t < win);
  list.push(now); hits.set(ip, list);
  return list.length > max;
}

/* ---------- AI relay ---------- */
async function handleAI(req, res) {
  const h = cors(req);
  const token = process.env.APP_TOKEN || '';
  const auth = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  // This computer is always allowed; other devices need the token (and there must be one).
  if (!isLocal(req) && (!token || auth !== token)) {
    return send(res, 401, {error: token ? 'Wrong or missing app token.' : 'This server only answers this computer. Set APP_TOKEN to let other devices in.', code: 'not_granted'}, h);
  }
  if (rateLimited(req.socket.remoteAddress)) return send(res, 429, {error: 'Too many requests. Wait a minute.', code: 'rate_limited'}, h);
  let input;
  try { input = JSON.parse(await readBody(req)); } catch (e) { return send(res, e.status || 400, {error: 'Bad request'}, h); }
  const prompt = String(input.prompt || '').slice(0, 20000);
  const images = (Array.isArray(input.images) ? input.images : []).slice(0, 4).filter((x) => /^data:image\/(jpeg|png|webp);base64,/.test(String(x)));
  if (!prompt) return send(res, 400, {error: 'Missing prompt'}, h);
  try {
    const text = await AI.run(aiConfig(), {prompt, images, json: !!input.json});
    send(res, 200, {text}, h);
  } catch (e) {
    console.error('[ai]', e.message);
    const status = e.code === 'rate_limited' ? 429 : e.code === 'not_configured' ? 503 : 502;
    const hint = (e.cause && e.cause.code === 'ECONNREFUSED') ? ' Is your local AI (Ollama / LM Studio) running?' : '';
    send(res, status, {error: e.message + hint, code: e.code || 'ai_error'}, h);
  }
}

/* ---------- static files ---------- */
function serveStatic(req, res) {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p === '/') p = '/index.html';
  const file = path.normalize(path.join(WWW, p));
  if (!file.startsWith(WWW)) return send(res, 403, 'Forbidden');
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) return send(res, 404, 'Not found');
    res.writeHead(200, {'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': p.startsWith('/vendor/') ? 'public, max-age=604800' : 'no-cache'});
    fs.createReadStream(file).pipe(res);
  });
}

function createServer() {
  return http.createServer((req, res) => {
    const url = req.url || '/';
    if (url.startsWith('/api/')) {
      if (req.method === 'OPTIONS') { res.writeHead(204, cors(req)); return res.end(); }
      if (url === '/api/health') {
        const c = aiConfig();
        return send(res, 200, {ok: true, app: 'dawai-dost', provider: c.provider, model: c.model, needsToken: !!process.env.APP_TOKEN}, cors(req));
      }
      if (url === '/api/ai' && req.method === 'POST') return handleAI(req, res).catch((e) => send(res, 500, {error: e.message}, cors(req)));
      return send(res, 404, {error: 'Not found'}, cors(req));
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed');
    serveStatic(req, res);
  });
}

function start(port, host) {
  return new Promise((ok) => {
    const srv = createServer();
    srv.listen(port, host, () => ok(srv));
  });
}

module.exports = {start, createServer, aiConfig};

if (require.main === module) {
  const port = Number(process.env.PORT || 8787), host = process.env.HOST || '0.0.0.0';
  start(port, host).then(() => {
    const c = aiConfig();
    console.log('Dawai Dost is running:  http://localhost:' + port);
    console.log('AI: ' + c.provider + ' · model ' + c.model + (c.baseUrl ? ' · ' + c.baseUrl : ''));
    if (!process.env.APP_TOKEN) console.log('Phones and other devices: set APP_TOKEN in .env to let them use this AI server.');
    else {
      const nets = require('os').networkInterfaces();
      for (const list of Object.values(nets)) for (const n of list || []) if (n.family === 'IPv4' && !n.internal) console.log('From your phone (same Wi-Fi): http://' + n.address + ':' + port);
    }
  });
}
