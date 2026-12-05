// Easy-mode engine manager: finds (or downloads) llama.cpp's `llama-server`, starts it with the
// model the user picked, reports progress in plain language, and stops it cleanly.
// No dependencies beyond Node.js 20+.
//
// Environment variables (all optional, for advanced users):
//   MODELS_DIR          folder with .gguf files            (default: ../llm-models)
//   LLM_DATA_DIR        where the engine, logs and settings live (default: ../app-data)
//   LLAMA_SERVER        path to an existing llama-server binary (skips the download)
//   LLM_ENGINE_VARIANT  auto | vulkan | cuda | cpu          (default: auto; ignored on macOS)
//   LLAMA_CPP_TAG       pin a llama.cpp release tag instead of using the newest
//   LLAMA_CPP_REPO      GitHub repo to download from        (default: ggml-org/llama.cpp)
//   LLM_CTX             context size in tokens              (default: 8192)
//   LLM_EXTRA_ARGS      extra llama-server arguments, space separated
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const net = require('node:net');
const crypto = require('node:crypto');
const { spawn, spawnSync } = require('node:child_process');
const { Readable, Transform } = require('node:stream');
const { pipeline } = require('node:stream/promises');

const ROOT = path.resolve(__dirname, '..');
const DATA_DIR = path.resolve(process.env.LLM_DATA_DIR || path.join(ROOT, 'app-data'));
const MODELS_DIR = path.resolve(process.env.MODELS_DIR || path.join(ROOT, 'llm-models'));
const ENGINE_DIR = path.join(DATA_DIR, 'engine');
const LOG_FILE = path.join(DATA_DIR, 'logs', 'engine.log');
const SETTINGS_FILE = path.join(DATA_DIR, 'settings.json');
const REPO = process.env.LLAMA_CPP_REPO || 'ggml-org/llama.cpp';
const CTX = String(parseInt(process.env.LLM_CTX || '8192', 10) || 8192);
const EXE = process.platform === 'win32' ? 'llama-server.exe' : 'llama-server';
const MANUAL_ENGINE_HELP =
  'Check your internet connection and start the app again. If it still fails, install llama.cpp ' +
  'yourself (Windows: "winget install llama.cpp", macOS: "brew install llama.cpp", or download a ' +
  `build from https://github.com/${REPO}/releases) and start the app again; an installed ` +
  'llama-server is found automatically.';

// An error with a plain-language title, a suggested next step, and optional technical detail.
class Problem extends Error {
  constructor(title, fix, detail = '') { super(title); this.title = title; this.fix = fix; this.detail = detail; }
}

// ---- models ----------------------------------------------------------------------------
function humanSize(bytes) {
  const gb = bytes / 1e9;
  return gb >= 1 ? `${gb.toFixed(1)} GB` : `${Math.max(1, Math.round(bytes / 1e6))} MB`;
}

// Lists chat models in MODELS_DIR. Skips vision add-on files ("mmproj") and, for models split
// into several parts, shows only the first part (llama.cpp loads the rest by itself).
function listModels() {
  let names;
  try { names = fs.readdirSync(MODELS_DIR); } catch { return { models: [], downloading: [] }; }
  const sizeOf = (n) => { try { return fs.statSync(path.join(MODELS_DIR, n)).size; } catch { return 0; } };
  const models = [];
  for (const file of names.sort((a, b) => a.localeCompare(b))) {
    if (!/\.gguf$/i.test(file) || /mmproj/i.test(file) || file.startsWith('.')) continue;
    const split = file.match(/^(.*)-(\d{5})-of-(\d{5})\.gguf$/i);
    let size = sizeOf(file), label = file.replace(/\.gguf$/i, '');
    if (split) {
      if (Number(split[2]) !== 1) continue;
      label = split[1];
      size = names.filter((n) => n.startsWith(split[1] + '-') && /-\d{5}-of-\d{5}\.gguf$/i.test(n))
        .reduce((sum, n) => sum + sizeOf(n), 0);
    }
    if (!size) continue;
    models.push({ file, label, sizeBytes: size, sizeText: humanSize(size) });
  }
  // Browsers keep unfinished downloads under these endings; used to tell the user to wait.
  const downloading = names.filter((n) => /\.(crdownload|part|download|partial|tmp)$/i.test(n));
  return { models, downloading };
}

// ---- settings --------------------------------------------------------------------------
function readSettings() { try { return JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8')); } catch { return {}; } }
function writeSettings(patch) {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(SETTINGS_FILE, JSON.stringify({ ...readSettings(), ...patch }, null, 2));
  } catch { /* settings are a convenience only */ }
}

// ---- choosing and downloading the engine -------------------------------------------------
function hasVulkan() {
  if (process.platform === 'win32') {
    return fs.existsSync(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'vulkan-1.dll'));
  }
  const dirs = ['/usr/lib64', '/usr/lib', '/lib64', '/lib', '/usr/lib/x86_64-linux-gnu', '/usr/lib/aarch64-linux-gnu', '/usr/local/lib'];
  return dirs.some((d) => fs.existsSync(path.join(d, 'libvulkan.so.1')));
}

function variantOrder() {
  if (process.platform === 'darwin') return ['metal'];
  const v = (process.env.LLM_ENGINE_VARIANT || 'auto').toLowerCase();
  if (v !== 'auto') return [v];
  return hasVulkan() ? ['vulkan', 'cpu'] : ['cpu'];
}

// Picks the download(s) for this computer from a llama.cpp release's asset list.
// Returns an array of assets, or null when the release has no suitable build.
function pickAssets(assets, platform, arch, variant) {
  const a = arch === 'arm64' ? 'arm64' : 'x64';
  const ext = '\\.(?:tar\\.gz|zip)$';
  const find = (re) => assets.find((x) => re.test(x.name));
  if (platform === 'darwin') {
    const m = find(new RegExp(`^llama-.*-bin-macos-${a}${ext}`));
    return m ? [m] : null;
  }
  const osName = platform === 'win32' ? 'win' : 'ubuntu';
  if (variant === 'cuda') {
    // The lowest CUDA version works with the widest range of installed NVIDIA drivers.
    const re = new RegExp(`^llama-.*-bin-${osName}-cuda-([\\d.]+)-${a}${ext}`);
    const mains = assets.filter((x) => re.test(x.name))
      .sort((x, y) => parseFloat(x.name.match(re)[1]) - parseFloat(y.name.match(re)[1]));
    if (!mains.length) return null;
    const ver = mains[0].name.match(re)[1].replace(/\./g, '\\.');
    const runtime = find(new RegExp(`^cudart-.*-bin-${osName}-cuda-${ver}-${a}${ext}`));
    return runtime ? [mains[0], runtime] : null;
  }
  if (variant === 'vulkan') {
    const m = find(new RegExp(`^llama-.*-bin-${osName}-vulkan-${a}${ext}`));
    return m ? [m] : null;
  }
  if (variant === 'cpu') {
    const m = find(new RegExp(platform === 'win32' ? `^llama-.*-bin-win-cpu-${a}${ext}` : `^llama-.*-bin-ubuntu-${a}${ext}`));
    return m ? [m] : null;
  }
  return null;
}

function pickForThisComputer(assets) {
  for (const variant of variantOrder()) {
    const picked = pickAssets(assets || [], process.platform, process.arch, variant);
    if (picked) return { variant, assets: picked };
  }
  return null;
}

async function getJson(url) {
  const r = await fetch(url, { headers: { 'User-Agent': 'llm-easy-mode', Accept: 'application/vnd.github+json' } });
  if (!r.ok) throw new Error(`${url} answered HTTP ${r.status}`);
  return r.json();
}

// llama.cpp publishes builds under tags like "b1234". The "latest" release may hold the builds
// itself, or only a small "nightly-tag.txt" file naming the build tag to use.
async function findRelease() {
  const api = `https://api.github.com/repos/${REPO}/releases`;
  if (process.env.LLAMA_CPP_TAG) return getJson(`${api}/tags/${encodeURIComponent(process.env.LLAMA_CPP_TAG)}`);
  const latest = await getJson(`${api}/latest`);
  if (pickForThisComputer(latest.assets)) return latest;
  const pointer = (latest.assets || []).find((x) => x.name === 'nightly-tag.txt');
  if (pointer) {
    try {
      const r = await fetch(pointer.browser_download_url, { headers: { 'User-Agent': 'llm-easy-mode' } });
      const tag = r.ok ? (await r.text()).trim() : '';
      if (/^[\w.-]{1,40}$/.test(tag)) {
        const rel = await getJson(`${api}/tags/${tag}`);
        if (pickForThisComputer(rel.assets)) return rel;
      }
    } catch { /* fall through to the list */ }
  }
  const list = await getJson(`${api}?per_page=15`);
  return list.find((rel) => pickForThisComputer(rel.assets)) || null;
}

async function download(asset, dest, onProgress) {
  const r = await fetch(asset.browser_download_url, { headers: { 'User-Agent': 'llm-easy-mode' } });
  if (!r.ok || !r.body) throw new Error(`download of ${asset.name} answered HTTP ${r.status}`);
  const total = Number(r.headers.get('content-length')) || asset.size || 0;
  const hash = crypto.createHash('sha256');
  let got = 0;
  const meter = new Transform({
    transform(chunk, _enc, cb) { got += chunk.length; hash.update(chunk); onProgress(got, total); cb(null, chunk); },
  });
  await pipeline(Readable.fromWeb(r.body), meter, fs.createWriteStream(dest));
  const want = /^sha256:([0-9a-f]{64})$/i.exec(asset.digest || '');
  if (want && want[1].toLowerCase() !== hash.digest('hex')) {
    fs.rmSync(dest, { force: true });
    throw new Error(`${asset.name} did not match its published checksum (the download was cut short or altered)`);
  }
}

function run(cmd, args) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', windowsHide: true });
  return !r.error && r.status === 0;
}

function extract(archive, dir) {
  fs.mkdirSync(dir, { recursive: true });
  if (/\.tar\.gz$/i.test(archive)) {
    if (run('tar', ['-xzf', archive, '-C', dir])) return;
  } else if (process.platform === 'win32') {
    const tar = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe'); // bsdtar: reads .zip
    if (run(tar, ['-xf', archive, '-C', dir])) return;
    if (run('powershell', ['-NoProfile', '-Command', 'Expand-Archive', '-LiteralPath', archive, '-DestinationPath', dir, '-Force'])) return;
  } else {
    if (run('unzip', ['-q', '-o', archive, '-d', dir])) return;
    if (run('python3', ['-m', 'zipfile', '-e', archive, dir])) return;
    if (run('tar', ['-xf', archive, '-C', dir])) return;
  }
  throw new Error(`could not unpack ${path.basename(archive)}`);
}

function findBinary(dir, depth = 0) {
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return null; }
  for (const e of entries) if (e.isFile() && e.name === EXE) return path.join(dir, e.name);
  if (depth < 4) for (const e of entries) {
    if (e.isDirectory()) { const hit = findBinary(path.join(dir, e.name), depth + 1); if (hit) return hit; }
  }
  return null;
}

function onPath() {
  const exts = process.platform === 'win32' ? ['.exe'] : [''];
  for (const d of (process.env.PATH || '').split(path.delimiter)) {
    for (const x of exts) {
      const p = path.join(d, 'llama-server' + x);
      try { if (d && fs.statSync(p).isFile()) return p; } catch { /* keep looking */ }
    }
  }
  return null;
}

function engineEnv(bin, extra = {}) {
  const dir = path.dirname(bin);
  const env = { ...process.env, ...extra };
  const add = (k) => { env[k] = env[k] ? dir + path.delimiter + env[k] : dir; };
  if (process.platform === 'linux') add('LD_LIBRARY_PATH');
  if (process.platform === 'darwin') add('DYLD_LIBRARY_PATH');
  return env;
}

// Runs "llama-server --help" once: proves the engine can start on this computer and tells us
// which options this version understands.
const helpCache = new Map();
function engineHelp(bin) {
  if (helpCache.has(bin)) return helpCache.get(bin);
  const r = spawnSync(bin, ['--help'], { encoding: 'utf8', timeout: 30000, windowsHide: true, env: engineEnv(bin), cwd: path.dirname(bin) });
  const text = `${r.stdout || ''}\n${r.stderr || ''}`;
  if (r.error || !/--port/.test(text)) {
    const detail = (r.error ? String(r.error.message) + '\n' : '') + text.trim().split('\n').slice(-12).join('\n');
    throw new Problem('The AI engine could not start on this computer.', missingPartFix(), detail);
  }
  helpCache.set(bin, text);
  return text;
}

function missingPartFix() {
  if (process.platform === 'win32') {
    return 'Install the "Microsoft Visual C++ Redistributable" from https://aka.ms/vs/17/release/vc_redist.x64.exe, ' +
      'restart the computer, and start the app again.';
  }
  if (process.platform === 'darwin') {
    return 'Update macOS to the newest version your Mac supports and start the app again. ' +
      'If it still fails, install llama.cpp with Homebrew ("brew install llama.cpp").';
  }
  return 'Install the missing system libraries and start the app again. On Ubuntu/Debian: ' +
    '"sudo apt install libgomp1 libvulkan1". On Fedora: "sudo dnf install libgomp vulkan-loader". ' +
    'The technical details below name the missing file.';
}

async function ensureEngine(report) {
  if (process.env.LLAMA_SERVER) {
    if (!fs.existsSync(process.env.LLAMA_SERVER)) {
      throw new Problem('The AI engine set in LLAMA_SERVER was not found.',
        'Fix the path in the LLAMA_SERVER setting, or remove that setting so the engine is downloaded automatically.',
        process.env.LLAMA_SERVER);
    }
    return { bin: process.env.LLAMA_SERVER, tag: 'custom', variant: 'custom' };
  }
  const currentFile = path.join(ENGINE_DIR, 'current.json');
  try {
    const cur = JSON.parse(fs.readFileSync(currentFile, 'utf8'));
    const bin = path.join(ENGINE_DIR, cur.dir, cur.rel);
    if (fs.existsSync(bin)) return { bin, tag: cur.tag, variant: cur.variant };
  } catch { /* not downloaded yet */ }
  const installed = onPath();
  if (installed) return { bin: installed, tag: 'installed on this computer', variant: 'system' };

  report('Looking up the newest AI engine (llama.cpp)…', null);
  let rel;
  try { rel = await findRelease(); } catch (e) {
    throw new Problem('The AI engine could not be downloaded.', MANUAL_ENGINE_HELP, String(e.message || e));
  }
  const pick = rel && pickForThisComputer(rel.assets);
  if (!pick) {
    throw new Problem('No ready-made AI engine was found for this kind of computer.', MANUAL_ENGINE_HELP,
      `platform=${process.platform} arch=${process.arch} variants=${variantOrder().join(',')}`);
  }
  const dirName = `${rel.tag_name}-${pick.variant}`.replace(/[^\w.-]/g, '_');
  const dir = path.join(ENGINE_DIR, dirName);
  const tmp = path.join(ENGINE_DIR, 'download');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.mkdirSync(tmp, { recursive: true });
  const totalAll = pick.assets.reduce((s, x) => s + (x.size || 0), 0);
  let done = 0;
  try {
    for (const asset of pick.assets) {
      const file = path.join(tmp, asset.name);
      await download(asset, file, (got) => {
        const pct = totalAll ? Math.min(99, Math.floor(((done + got) / totalAll) * 100)) : null;
        report(`Downloading the AI engine (one time only, ${humanSize(totalAll)})…`, pct);
      });
      done += asset.size || 0;
      report('Unpacking the AI engine…', null);
      extract(file, dir);
      fs.rmSync(file, { force: true });
    }
  } catch (e) {
    fs.rmSync(dir, { recursive: true, force: true });
    throw new Problem('The AI engine could not be downloaded.', MANUAL_ENGINE_HELP, String(e.message || e));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  const bin = findBinary(dir);
  if (!bin) {
    throw new Problem('The downloaded AI engine is missing its main program.', MANUAL_ENGINE_HELP, `no ${EXE} inside ${dir}`);
  }
  if (process.platform !== 'win32') { try { fs.chmodSync(bin, 0o755); } catch { /* best effort */ } }
  fs.writeFileSync(currentFile, JSON.stringify({ tag: rel.tag_name, variant: pick.variant, dir: dirName, rel: path.relative(dir, bin) }, null, 2));
  return { bin, tag: rel.tag_name, variant: pick.variant };
}

// ---- running the engine ----------------------------------------------------------------
const st = {
  state: 'idle',          // idle | installing | loading | ready | error
  message: '', percent: null, model: null, note: '', error: null, engine: null,
};
let child = null, runId = 0, tail = [], port = 0, apiKey = '', sawOom = false, gpu = null;

function set(patch) { Object.assign(st, patch); }

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once('error', reject);
    s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
  });
}

function health() {
  return new Promise((resolve) => {
    const req = http.get({ host: '127.0.0.1', port, path: '/health', timeout: 3000,
      headers: { Authorization: `Bearer ${apiKey}` } }, (res) => { res.resume(); resolve(res.statusCode); });
    req.on('timeout', () => req.destroy());
    req.on('error', () => resolve(0));
  });
}

const OOM_RE = /out of memory|OutOfDeviceMemory|OutOfHostMemory|failed to allocate|unable to allocate|bad_alloc|insufficient memory|not enough memory/i;

function onLine(line) {
  tail.push(line); if (tail.length > 80) tail.shift();
  if (OOM_RE.test(line)) sawOom = true;
  const m = /offloaded (\d+)\/(\d+) layers to GPU/i.exec(line);
  if (m) gpu = { layers: Number(m[1]), total: Number(m[2]) };
}

function describeGpu() {
  if (!gpu) return '';
  if (gpu.layers >= gpu.total) return 'Running fully on the graphics card (fastest).';
  if (gpu.layers > 0) return 'This model is bigger than the graphics memory, so part of it runs on the processor. Replies will be slower.';
  return 'Running on the processor only. Replies will be slow; a smaller model will feel faster.';
}

function classify(code, signal) {
  const text = tail.join('\n');
  const detail = tail.slice(-25).join('\n') + `\n(exit code ${code}${signal ? ', signal ' + signal : ''}; full log: ${LOG_FILE})`;
  if (sawOom || signal === 'SIGKILL') {
    return new Problem('This model is too big for this computer\'s memory.',
      'Close other programs and try again, or choose a smaller model file (fewer "B" in the name, or a lower "Q" number). ' +
      'The guide in docs/choosing-hardware.md shows which sizes fit which computers.', detail);
  }
  if (/invalid magic|not a gguf|failed to read magic|unexpectedly reached end of file|not within (the )?file bounds|failed to read tensor/i.test(text)) {
    return new Problem('The model file looks incomplete or damaged.',
      'Delete it from the llm-models folder and download it again. Wait for the download to finish completely, ' +
      'and check that the file size matches the size shown on the download page.', detail);
  }
  if (/unknown model architecture|unknown pre-tokenizer|unknown tokenizer|unsupported model|key not found in model/i.test(text)) {
    return new Problem('This model needs a newer AI engine, or is not a chat model.',
      'Press "Stop AI", delete the folder app-data/engine inside the project folder, and start the app again to fetch the newest engine. ' +
      'If the problem stays, pick a different model.', detail);
  }
  if (/error while loading shared libraries|cannot open shared object|Library not loaded|dyld/i.test(text) ||
      (process.platform === 'win32' && code !== null && code >>> 0 === 0xC0000135)) {
    return new Problem('The AI engine is missing a part it needs from the operating system.', missingPartFix(), detail);
  }
  if (/address already in use|couldn't bind|could not bind/i.test(text)) {
    return new Problem('Another program grabbed the network port the AI engine wanted.', 'Press Start again.', detail);
  }
  return new Problem('The AI engine stopped while loading the model.',
    'Press Start to try once more. If it keeps happening, try a smaller or different model file. ' +
    'The technical details below can help someone diagnose it.', detail);
}

function stopChild() {
  const c = child;
  if (!c) return Promise.resolve();
  child = null; c.stopping = true;
  return new Promise((resolve) => {
    if (c.exitCode !== null || c.signalCode !== null) return resolve();
    const force = setTimeout(() => { try { c.kill('SIGKILL'); } catch { /* already gone */ } }, 5000);
    c.once('exit', () => { clearTimeout(force); resolve(); });
    try { c.kill(); } catch { clearTimeout(force); resolve(); }
  });
}

async function launch(eng, model, my, cpuOnly) {
  const help = engineHelp(eng.bin);
  port = await freePort();
  apiKey = crypto.randomBytes(24).toString('hex');
  tail = []; sawOom = false; gpu = null;
  const args = ['-m', path.join(MODELS_DIR, model.file), '--host', '127.0.0.1', '--port', String(port), '-c', CTX];
  if (help.includes('--parallel')) args.push('--parallel', '1');
  // Newer engines fit the model to the available graphics memory by themselves ("--fit").
  // Older ones are told to put everything on the graphics card, with a processor-only retry.
  if (cpuOnly) args.push('--n-gpu-layers', '0');
  else if (!help.includes('--fit')) args.push('--n-gpu-layers', '999');
  if (help.includes('--no-webui')) args.push('--no-webui');
  if (process.env.LLM_EXTRA_ARGS) args.push(...process.env.LLM_EXTRA_ARGS.split(/\s+/).filter(Boolean));

  fs.mkdirSync(path.dirname(LOG_FILE), { recursive: true });
  const log = fs.createWriteStream(LOG_FILE, { flags: 'w' });
  log.on('error', () => { /* logging must never stop the engine */ });
  log.write(`# ${new Date().toISOString()} ${eng.bin} ${args.join(' ')}\n`);

  const started = Date.now();
  const c = spawn(eng.bin, args, {
    cwd: path.dirname(eng.bin), env: engineEnv(eng.bin, { LLAMA_API_KEY: apiKey }),
    stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
  });
  child = c;
  let buf = '';
  const feed = (d) => {
    log.write(d); buf += d.toString('utf8');
    let nl; while ((nl = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, nl).trimEnd(); buf = buf.slice(nl + 1); if (l) onLine(l); }
  };
  c.stdout.on('data', feed); c.stderr.on('data', feed);

  const exited = new Promise((resolve) => {
    c.once('error', (e) => resolve({ spawnError: e }));
    c.once('exit', (code, signal) => resolve({ code, signal }));
  });
  exited.then((end) => {
    log.end();
    if (c.stopping || my !== runId) return;
    child = null;
    if (st.state === 'ready') {
      const p = classify(end.code, end.signal);
      set({ state: 'error', percent: null, error: { title: 'The AI stopped unexpectedly.',
        fix: sawOom ? p.fix : 'Press Start to load the model again. If this happens often, try a smaller model.', detail: p.detail } });
    }
  });

  let finished = null;
  exited.then((end) => { finished = end; });
  while (!finished && my === runId) {
    const code = await health();
    if (code === 200) break;
    const secs = Math.round((Date.now() - started) / 1000);
    set({ state: 'loading', percent: null,
      message: `Loading the model into memory (${model.sizeText})… ${secs} s` + (secs > 20 ? '. Large models can take a few minutes.' : '') });
    await new Promise((r) => setTimeout(r, 700));
  }
  if (my !== runId) return;
  if (finished) {
    if (finished.spawnError) {
      throw new Problem('The AI engine could not be started.', missingPartFix(), String(finished.spawnError.message));
    }
    if (sawOom && !cpuOnly) {
      set({ message: 'The model did not fit in graphics memory. Trying again on the processor…' });
      return launch(eng, model, my, true);
    }
    throw classify(finished.code, finished.signal);
  }
  const note = cpuOnly
    ? 'This model did not fit in graphics memory, so it runs on the processor. Replies will be slow; a smaller model will feel faster.'
    : describeGpu();
  set({ state: 'ready', message: 'Ready', percent: null, note, error: null });
  writeSettings({ lastModel: model.file });
}

// Starts (or switches to) a model. Returns immediately; follow progress with status().
function start(file) {
  const my = ++runId;
  set({ state: 'loading', message: 'Getting ready…', percent: null, model: file, note: '', error: null });
  (async () => {
    try {
      await stopChild();
      const model = listModels().models.find((m) => m.file === file);
      if (!model) {
        throw new Problem('That model file is no longer in the models folder.',
          'Press "Refresh list" and pick another model, or put the file back into the llm-models folder.');
      }
      set({ state: 'installing', message: 'Checking the AI engine…' });
      const eng = await ensureEngine((message, percent) => { if (my === runId) set({ state: 'installing', message, percent }); });
      if (my !== runId) return;
      set({ engine: { version: eng.tag, variant: eng.variant } });
      set({ state: 'loading', message: `Loading the model into memory (${model.sizeText})…`, percent: null });
      await launch(eng, model, my, false);
    } catch (e) {
      if (my !== runId) return;
      await stopChild();
      const p = e instanceof Problem ? e : new Problem('Something unexpected went wrong while starting the AI.',
        'Press Start to try again. If it keeps happening, close the app and start it again.', String((e && e.stack) || e));
      set({ state: 'error', percent: null, error: { title: p.title, fix: p.fix, detail: p.detail } });
    }
  })();
}

async function stop() {
  runId++;
  await stopChild();
  set({ state: 'idle', message: '', percent: null, model: null, note: '', error: null });
}

function status() {
  const { models, downloading } = listModels();
  return { ...st, models, downloading, modelsDir: MODELS_DIR, lastModel: readSettings().lastModel || null };
}

// Where chat requests should go while a model started here is ready; null otherwise.
function upstream() {
  return child && st.state === 'ready' ? { host: '127.0.0.1', port, key: apiKey } : null;
}
function busy() { return st.state !== 'idle'; }

function openModelsFolder() {
  try {
    fs.mkdirSync(MODELS_DIR, { recursive: true });
    const cmd = process.platform === 'win32' ? 'explorer.exe' : process.platform === 'darwin' ? 'open' : 'xdg-open';
    const c = spawn(cmd, [MODELS_DIR], { detached: true, stdio: 'ignore' });
    c.on('error', () => { /* no file manager available */ });
    c.unref();
    return true;
  } catch { return false; }
}

module.exports = { start, stop, status, upstream, busy, listModels, openModelsFolder, pickAssets, MODELS_DIR, DATA_DIR };
