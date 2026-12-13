/* Dawai Dost: AI providers shared by the app (browser / Android / laptop) and the Node server.
   Every provider takes {prompt, images, json} and returns plain text.
   images: array of data URLs ("data:image/jpeg;base64,...").

   Providers
   - openai     Any OpenAI-compatible endpoint. This covers LOCAL AI on a laptop:
                Ollama  (http://localhost:11434/v1), LM Studio (http://localhost:1234/v1),
                llama.cpp server, Jan, vLLM; and hosted ones like OpenRouter, Groq, OpenAI.
   - gemini     Google Gemini API key (free tier available).
   - anthropic  Anthropic Claude API key.
*/
(function (root) {
  'use strict';

  function splitDataUrl(u) {
    const m = /^data:([^;]+);base64,(.*)$/.exec(String(u || ''));
    return m ? {mime: m[1], data: m[2]} : {mime: 'image/jpeg', data: String(u || '')};
  }

  async function readError(res) {
    let t = '';
    try { t = await res.text(); } catch (e) { /* ignore */ }
    const err = new Error('AI request failed (' + res.status + '): ' + t.slice(0, 300));
    err.status = res.status;
    // Gemini answers a wrong key with 400 "API key not valid" (API_KEY_INVALID), not 401.
    const keyProblem = res.status === 401 || res.status === 403 || /API[_ ]key[_ ](not valid|invalid|expired)|API_KEY_INVALID|invalid x-api-key/i.test(t);
    err.code = res.status === 429 ? 'rate_limited' : keyProblem ? 'bad_key' : 'ai_error';
    return err;
  }

  const trimSlash = (s) => String(s || '').replace(/\/+$/, '');

  async function openai(cfg, req, fetchFn) {
    const base = trimSlash(cfg.baseUrl || 'http://localhost:11434/v1');
    const content = [{type: 'text', text: req.prompt}];
    for (const img of req.images || []) content.push({type: 'image_url', image_url: {url: img}});
    const body = {
      model: cfg.model || 'gemma3:4b',
      messages: [{role: 'user', content: (req.images && req.images.length) ? content : req.prompt}],
      temperature: 0.2,
      max_tokens: 1500
    };
    const headers = {'Content-Type': 'application/json'};
    if (cfg.apiKey) headers.Authorization = 'Bearer ' + cfg.apiKey;
    const res = await fetchFn(base + '/chat/completions', {method: 'POST', headers, body: JSON.stringify(body)});
    if (!res.ok) throw await readError(res);
    const j = await res.json();
    return (((j.choices || [])[0] || {}).message || {}).content || '';
  }

  async function gemini(cfg, req, fetchFn) {
    if (!cfg.apiKey) { const e = new Error('No Gemini API key set.'); e.code = 'not_configured'; throw e; }
    const model = cfg.model || 'gemini-flash-latest';
    const parts = [];
    for (const img of req.images || []) { const d = splitDataUrl(img); parts.push({inline_data: {mime_type: d.mime, data: d.data}}); }
    parts.push({text: req.prompt});
    const body = {contents: [{role: 'user', parts}], generationConfig: {temperature: 0.2}};
    if (req.json) body.generationConfig.responseMimeType = 'application/json';
    const url = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent';
    const res = await fetchFn(url, {method: 'POST', headers: {'Content-Type': 'application/json', 'x-goog-api-key': cfg.apiKey}, body: JSON.stringify(body)});
    if (!res.ok) throw await readError(res);
    const j = await res.json();
    const c = (j.candidates || [])[0];
    return ((c && c.content && c.content.parts) || []).map((p) => p.text || '').join('');
  }

  async function anthropic(cfg, req, fetchFn) {
    if (!cfg.apiKey) { const e = new Error('No Anthropic API key set.'); e.code = 'not_configured'; throw e; }
    const content = [];
    for (const img of req.images || []) { const d = splitDataUrl(img); content.push({type: 'image', source: {type: 'base64', media_type: d.mime, data: d.data}}); }
    content.push({type: 'text', text: req.prompt});
    const res = await fetchFn('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': cfg.apiKey,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true'
      },
      body: JSON.stringify({model: cfg.model || 'claude-sonnet-5-5', max_tokens: 1500, messages: [{role: 'user', content}]})
    });
    if (!res.ok) throw await readError(res);
    const j = await res.json();
    return (j.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
  }

  const PROVIDERS = {openai, gemini, anthropic};

  /** Pull the first JSON object out of a model reply (models sometimes wrap it in ``` fences or prose). */
  function parseJsonReply(text) {
    const t = String(text || '').replace(/```(?:json)?/gi, '');
    try { return JSON.parse(t); } catch (e) { /* fall through */ }
    const a = t.indexOf('{'), b = t.lastIndexOf('}');
    if (a >= 0 && b > a) {
      try { return JSON.parse(t.slice(a, b + 1)); } catch (e) { /* fall through */ }
    }
    const err = new Error('The AI reply was not valid JSON.');
    err.code = 'bad_reply';
    throw err;
  }

  async function run(cfg, req, fetchFn) {
    const fn = PROVIDERS[cfg.provider];
    if (!fn) { const e = new Error('Unknown AI provider: ' + cfg.provider); e.code = 'not_configured'; throw e; }
    return fn(cfg, req, fetchFn || fetch);
  }

  const api = {run, parseJsonReply, PROVIDERS: Object.keys(PROVIDERS)};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.DawaiAI = api;
})(typeof window !== 'undefined' ? window : globalThis);
