// Tiny dependency-free web server for the chat page.
//  - serves ./public (including the bundled libraries in ./public/vendor)
//  - easy mode: lists models, starts/stops llama.cpp for you (see engine.js) via /api/*
//  - proxies a small allowlist of llama-server endpoints and adds the API key server-side,
//    so the browser never sees the key
//  - binds to 127.0.0.1 only and rejects cross-origin / wrong-Host requests,
//    so other web pages can't use the proxy (which would defeat the API key)
//
// Two ways to use it:
//   node server.js --easy   started by the Start-* launchers: opens the browser and loads the
//                           last-used model (or the only model) automatically
//   node server.js          classic mode: pair it with ../llm-run.sh, or pick a model in the page
'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawn } = require('node:child_process');
const engine = require('./engine');

const EASY = process.argv.includes('--easy');
const PORT_FIXED = Boolean(process.env.PORT);
let PORT = Number(process.env.PORT || 3000);
const UPSTREAM = new URL(process.env.LLAMA_URL || 'http://127.0.0.1:8080');
const KEY_FILE = process.env.LLM_KEY_FILE ||
  path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'llm-run', 'api-key');
const PUBLIC = path.join(__dirname, 'public');
const APP_ID = 'llm-easy-mode';

const ALLOWED_PROXY = new Set(['POST /v1/chat/completions', 'GET /v1/models', 'GET /health']);
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json',
  '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8',
};
const CSP = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; " +
  "img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

function readKey() {
  try { return fs.readFileSync(KEY_FILE, 'utf8').trim(); } catch { return ''; }
}

function deny(res, code, msg) {
  res.writeHead(code, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end(msg);
}

function json(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(obj));
}

function hostOk(req) {
  const h = (req.headers.host || '').toLowerCase();
  return h === `127.0.0.1:${PORT}` || h === `localhost:${PORT}`;
}

function sendFile(res, file) {
  fs.readFile(file, (err, data) => {
    if (err) return deny(res, 404, 'Not found');
    res.writeHead(200, {
      'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream',
      'Content-Security-Policy': CSP,
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Cache-Control': 'no-cache',
    });
    res.end(data);
  });
}

// A model started from this app wins; otherwise fall back to a separately started model
// server (llm-run.sh) at LLAMA_URL with the key file.
function target() {
  return engine.upstream() || { host: UPSTREAM.hostname, port: UPSTREAM.port, key: readKey(), external: true };
}

function proxy(req, res) {
  const t = target();
  const headers = {
    'Content-Type': req.headers['content-type'] || 'application/json',
    Accept: req.headers.accept || '*/*',
  };
  if (t.key) headers.Authorization = `Bearer ${t.key}`;
  const up = http.request({
    host: t.host, port: t.port, method: req.method, path: req.url, headers,
  }, (ur) => {
    res.writeHead(ur.statusCode || 502, {
      'Content-Type': ur.headers['content-type'] || 'application/json',
      'Cache-Control': 'no-store',
      'X-Accel-Buffering': 'no',
    });
    ur.pipe(res);
    ur.on('error', () => res.destroy());
  });
  up.on('error', (e) => deny(res, 502, `Cannot reach the model server at ${t.host}:${t.port}: ${e.code || e.message}`));
  res.on('close', () => up.destroy()); // client pressed Stop / closed tab -> abort generation upstream
  req.pipe(up);
}

// Is a separately started model server (llm-run.sh) answering? Checked at most every 2 s.
let extCache = { at: 0, ok: false };
function externalReady() {
  if (Date.now() - extCache.at < 2000) return Promise.resolve(extCache.ok);
  return new Promise((resolve) => {
    const done = (ok) => { extCache = { at: Date.now(), ok }; resolve(ok); };
    const req = http.get({ host: UPSTREAM.hostname, port: UPSTREAM.port, path: '/health', timeout: 1500 },
      (r) => { r.resume(); done(r.statusCode === 200); });
    req.on('timeout', () => req.destroy());
    req.on('error', () => done(false));
  });
}

function readBody(req, limit = 10000) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (d) => { data += d; if (data.length > limit) { reject(new Error('too large')); req.destroy(); } });
    req.on('end', () => { try { resolve(data ? JSON.parse(data) : {}); } catch (e) { reject(e); } });
    req.on('error', reject);
  });
}

let shuttingDown = false;
async function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log('\nStopping the AI…');
  const hard = setTimeout(() => process.exit(code), 8000); hard.unref();
  try { await engine.stop(); } catch { /* exiting anyway */ }
  console.log('Everything is stopped. You can close this window.');
  process.exit(code);
}

async function api(req, res, route) {
  if (route === 'GET /api/status') {
    const s = engine.status();
    const external = s.state === 'idle' && await externalReady();
    return json(res, 200, { app: APP_ID, ...s, external });
  }
  if (req.method !== 'POST') return deny(res, 405, 'Method not allowed');
  let body;
  try { body = await readBody(req); } catch { return deny(res, 400, 'Bad request'); }
  if (route === 'POST /api/start') {
    if (typeof body.model !== 'string' || !body.model) return deny(res, 400, 'model is required');
    engine.start(body.model);
    return json(res, 202, { ok: true });
  }
  if (route === 'POST /api/open-models-folder') return json(res, 200, { ok: engine.openModelsFolder() });
  if (route === 'POST /api/shutdown') {
    json(res, 200, { ok: true });
    return void setTimeout(() => shutdown(0), 100);
  }
  return deny(res, 404, 'Not found');
}

const server = http.createServer((req, res) => {
  if (!hostOk(req)) return deny(res, 403, 'Bad Host header');
  const url = new URL(req.url, `http://${req.headers.host}`);
  const origin = req.headers.origin;
  if (origin && origin !== `http://${req.headers.host}`) return deny(res, 403, 'Cross-origin request blocked');
  if (req.method === 'POST' && !origin) return deny(res, 403, 'Origin required');

  const route = `${req.method} ${url.pathname}`;
  if (url.pathname.startsWith('/api/')) {
    return void api(req, res, route).catch(() => { if (!res.headersSent) deny(res, 500, 'Internal error'); });
  }
  if (ALLOWED_PROXY.has(route)) {
    req.url = url.pathname; // drop query string
    return proxy(req, res);
  }
  if (req.method !== 'GET') return deny(res, 405, 'Method not allowed');

  let rel;
  try { rel = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname).replace(/^\/+/, ''); }
  catch { return deny(res, 400, 'Bad request'); }
  const file = path.resolve(PUBLIC, rel);
  if (!file.startsWith(PUBLIC + path.sep)) return deny(res, 403, 'Forbidden');
  sendFile(res, file);
});

function openBrowser(url) {
  if (process.env.LLM_NO_BROWSER === '1') return;
  const [cmd, args] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]]
    : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  try {
    const c = spawn(cmd, args, { detached: true, stdio: 'ignore', windowsHide: true });
    c.on('error', () => console.log(`Could not open the browser automatically. Open this address yourself: ${url}`));
    c.unref();
  } catch { console.log(`Open this address in your browser: ${url}`); }
}

// Is the program already listening on this port another copy of this app?
function isOurs(port) {
  return new Promise((resolve) => {
    const req = http.get({ host: '127.0.0.1', port, path: '/api/status', timeout: 2000 }, (r) => {
      let d = ''; r.on('data', (c) => { d += c; });
      r.on('end', () => { try { resolve(JSON.parse(d).app === APP_ID); } catch { resolve(false); } });
    });
    req.on('timeout', () => req.destroy());
    req.on('error', () => resolve(false));
  });
}

const FIRST_PORT = PORT;
server.on('error', async (e) => {
  if (e.code !== 'EADDRINUSE') { console.error(`The chat app could not start: ${e.message}`); process.exit(1); }
  if (await isOurs(PORT)) {
    const url = `http://127.0.0.1:${PORT}`;
    console.log(`The chat is already running at ${url}. Opening it in your browser.`);
    if (EASY) openBrowser(url);
    process.exit(0);
  }
  if (PORT_FIXED || PORT >= FIRST_PORT + 10) {
    console.error(`Port ${PORT} is being used by another program.`);
    console.error('What to try: close that program, or restart the computer, then start this app again.');
    process.exit(1);
  }
  PORT += 1;
  server.listen(PORT, '127.0.0.1');
});

server.on('listening', () => {
  const url = `http://127.0.0.1:${PORT}`;
  if (EASY) {
    console.log('');
    console.log(`  The chat is running. Address: ${url}`);
    console.log('  Keep this window open while you chat.');
    console.log('  To stop: press "Stop AI" in the chat page, or close this window.');
    console.log('');
    const s = engine.status();
    const auto = s.models.find((m) => m.file === s.lastModel) || (s.models.length === 1 ? s.models[0] : null);
    if (auto && process.env.LLM_AUTOSTART !== '0') engine.start(auto.file);
    openBrowser(url);
  } else {
    console.log(`Chat UI:    ${url}`);
    console.log(`Models:     ${engine.MODELS_DIR}  (pick one in the page), or`);
    console.log(`Upstream:   ${UPSTREAM.href}  (API key: ${readKey() ? 'loaded from ' + KEY_FILE : 'NONE found'})`);
  }
});

for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => shutdown(0));
server.listen(PORT, '127.0.0.1');
