'use strict';
/* global marked, DOMPurify, hljs */

const $ = (id) => document.getElementById(id);
const els = {
  list: $('chat-list'), messages: $('messages'), input: $('input'), form: $('composer'),
  send: $('send'), stop: $('stop'), newChat: $('new-chat'), dot: $('dot'), statusText: $('status-text'),
  system: $('set-system'), temp: $('set-temp'), max: $('set-max'), think: $('set-think'),
  aiName: $('set-ai-name'), userName: $('set-user-name'),
  status: $('status'), panel: $('panel'), model: $('model-select'), modelStart: $('model-start'),
  modelRefresh: $('model-refresh'), shutdown: $('shutdown'),
};
const DEFAULTS = { system: '', temp: '', max: '', think: true, aiName: '', userName: '' };

// ---- state (persisted in localStorage; nothing leaves this machine) -------------------
const STORE = 'llm-chat-v1';
let state = load();
function load() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE));
    if (s && s.chats) { s.settings = { ...DEFAULTS, ...s.settings }; return s; }
  } catch { /* ignore */ }
  return { chats: [], current: null, settings: { ...DEFAULTS } };
}
function save() { localStorage.setItem(STORE, JSON.stringify(state)); }
const uid = () => Math.random().toString(36).slice(2, 10);
const chat = () => state.chats.find((c) => c.id === state.current);

function newChat() {
  const c = { id: uid(), title: 'New chat', messages: [] };
  state.chats.unshift(c); state.current = c.id; save(); renderAll(); els.input.focus();
}

// ---- markdown ------------------------------------------------------------------------
marked.setOptions({ gfm: true, breaks: false });
DOMPurify.addHook('afterSanitizeAttributes', (node) => {
  if (node.tagName === 'A') { node.setAttribute('target', '_blank'); node.setAttribute('rel', 'noopener noreferrer'); }
});

// Highlighting is the expensive part, so results are cached by language+text.
const hlCache = new Map();
// streaming=true: highlight only blocks with a known language (skip slow auto-detect).
function highlight(code, lang, streaming) {
  const text = code.textContent, key = lang + '\0' + text;
  let html = hlCache.get(key);
  if (html === undefined) {
    if (lang && hljs.getLanguage(lang)) html = hljs.highlight(text, { language: lang, ignoreIllegals: true }).value;
    else if (streaming) html = null;
    else html = hljs.highlightAuto(text).value;
    if (html !== null) { if (hlCache.size > 300) hlCache.clear(); hlCache.set(key, html); }
  }
  if (html !== null) { code.innerHTML = html; code.classList.add('hljs'); }
}

// level 0: wrap and add the copy button only (no highlighting)
// level 1: highlight blocks with a known language
// level 2: also auto-detect unlabelled blocks (final render only)
function decorateCode(root, level) {
  root.querySelectorAll('pre > code').forEach((code) => {
    const pre = code.parentElement;
    const lang = ([...code.classList].find((c) => c.startsWith('language-')) || '').slice(9);
    if (level > 0) highlight(code, lang, level === 1);
    const wrap = document.createElement('div');
    wrap.className = 'codeblock';
    const bar = document.createElement('div');
    bar.className = 'bar';
    const label = document.createElement('span');
    label.textContent = lang || 'code';
    const btn = document.createElement('button');
    btn.type = 'button'; btn.textContent = 'Copy';
    btn.addEventListener('click', async () => {
      await navigator.clipboard.writeText(code.textContent);
      btn.textContent = 'Copied'; setTimeout(() => { btn.textContent = 'Copy'; }, 1200);
    });
    bar.append(label, btn);
    pre.replaceWith(wrap); wrap.append(bar, pre);
  });
}

// Streaming render: every top-level block that is followed by another block is final.
// Final blocks are appended once and never touched again. Only the last (unfinished) block
// is rebuilt on each paint, and it is not highlighted until it closes.
function renderMarkdown(target, text, streaming = false) {
  if (!streaming) {
    target._stream = null;
    target.innerHTML = DOMPurify.sanitize(marked.parse(text || ''));
    decorateCode(target, 2);
    return;
  }
  if (!target._stream) { target.textContent = ''; target._stream = { committed: 0, tail: [] }; }
  const st = target._stream;
  const src = (text || '').slice(st.committed);
  const tokens = marked.lexer(src);
  // If the lexer rewrote the text (e.g. CRLF normalisation), offsets would drift: use a full render.
  if (tokens.map((t) => t.raw).join('') !== src) {
    target._stream = null;
    return renderMarkdown(target, text, false);
  }
  for (const n of st.tail) n.remove();
  st.tail = [];
  tokens.forEach((tok, j) => {
    const last = j === tokens.length - 1;
    const tpl = document.createElement('div');
    tpl.innerHTML = DOMPurify.sanitize(marked.parser([tok]));
    decorateCode(tpl, last ? 0 : 1);
    const nodes = [...tpl.childNodes];
    target.append(...nodes);
    if (last) st.tail = nodes; else st.committed += tok.raw.length;
  });
}

// ---- rendering -----------------------------------------------------------------------
function renderList() {
  els.list.textContent = '';
  for (const c of state.chats) {
    const item = document.createElement('div');
    item.className = 'chat-item' + (c.id === state.current ? ' active' : '');
    const t = document.createElement('span'); t.textContent = c.title;
    const del = document.createElement('button'); del.textContent = '✕'; del.title = 'Delete chat'; del.setAttribute('aria-label', 'Delete chat');
    del.addEventListener('click', (e) => {
      e.stopPropagation();
      if (busy) return;
      state.chats = state.chats.filter((x) => x.id !== c.id);
      if (state.current === c.id) state.current = state.chats[0]?.id ?? null;
      if (!state.current) return newChat();
      save(); renderAll();
    });
    item.append(t, del);
    item.addEventListener('click', () => { if (!busy) { state.current = c.id; save(); renderAll(); } });
    els.list.append(item);
  }
}

function buildMessage(m, idx) {
  const div = document.createElement('div');
  div.className = 'msg ' + m.role + (m.error ? ' error' : '');
  const role = document.createElement('div'); role.className = 'role';
  role.textContent = m.role === 'user'
    ? (state.settings.userName.trim() || 'You')
    : (state.settings.aiName.trim() || 'Assistant');
  div.append(role);
  const body = document.createElement('div'); body.className = 'bubble';
  if (m.role === 'assistant' && !m.error) {
    const think = document.createElement('details'); think.className = 'think';
    const sum = document.createElement('summary'); sum.textContent = 'Thinking';
    const tb = document.createElement('div'); tb.className = 'think-body';
    think.append(sum, tb);
    const md = document.createElement('div'); md.className = 'md';
    body.append(think, md);
    div._think = think; div._thinkBody = tb; div._thinkSum = sum; div._md = md;
    think.addEventListener('toggle', () => { div._thinkLen = 0; syncThink(div, div._m, false); });
    fillAssistant(div, m);
  } else {
    body.textContent = m.content;
  }
  div.append(body);
  if (m.role === 'assistant') {
    const meta = document.createElement('div'); meta.className = 'meta';
    div._meta = meta; fillMeta(div, m, idx); div.append(meta);
  }
  return div;
}

// Thinking text is only written to the DOM while its <details> is open: a long reasoning block
// is a big pre-wrap text node, and Chrome skips layout for closed <details>. While closed, the
// summary shows a live size so you can still see it working; opening catches the text up at once.
function syncThink(div, m, streaming) {
  const r = m.reasoning || '';
  div._think.hidden = !(state.settings.think && r);
  div._thinkSum.textContent = streaming && !m.content ? `Thinking… (${r.length} characters so far)` : 'Thinking';
  if (!div._think.open) return;
  if (streaming && div._thinkLen && r.length >= div._thinkLen) div._thinkBody.append(r.slice(div._thinkLen));
  else div._thinkBody.textContent = r;
  div._thinkLen = r.length;
}

function fillAssistant(div, m, streaming = false) {
  div._m = m;
  syncThink(div, m, streaming);
  renderMarkdown(div._md, m.content, streaming);
}

function fillMeta(div, m, idx) {
  div._meta.textContent = '';
  if (m.stats) { const s = document.createElement('span'); s.textContent = m.stats; div._meta.append(s); }
  const c = chat();
  if (!busy && c && idx === c.messages.length - 1) {
    const b = document.createElement('button'); b.textContent = 'Try again'; b.className = 'regen';
    b.title = 'Throw away this reply and ask the AI to answer again';
    b.addEventListener('click', () => { c.messages.pop(); save(); renderAll(); generate(); });
    div._meta.append(b);
  }
}

function removeRegen() {
  els.messages.querySelectorAll('.regen').forEach((b) => b.remove());
}

function renderMessages() {
  const c = chat(); els.messages.textContent = '';
  if (!c || !c.messages.length) {
    const e = document.createElement('div'); e.className = 'empty';
    e.textContent = 'Your chat stays on this computer. Type a message below to begin.';
    els.messages.append(e); return;
  }
  c.messages.forEach((m, i) => els.messages.append(buildMessage(m, i)));
  els.messages.scrollTop = els.messages.scrollHeight;
}
function renderAll() { renderList(); renderMessages(); }

// Append one message node without rebuilding the rest of the conversation.
function appendMessage(m) {
  const c = chat();
  els.messages.querySelector('.empty')?.remove();
  const node = buildMessage(m, c.messages.indexOf(m));
  els.messages.append(node);
  els.messages.scrollTop = els.messages.scrollHeight;
  return node;
}

// ---- generation (streaming) ----------------------------------------------------------
let busy = false, controller = null;
function setBusy(b) { busy = b; els.send.hidden = b; els.stop.hidden = !b; }

// Turns a failed request into a plain-language message with a next step.
function explain(status, text) {
  if (/exceed|context/i.test(text) && status === 400) {
    return 'This conversation has become too long for the model to keep in mind. Press "+ New chat" and continue there.';
  }
  if (status === 0 || status === 502 || status === 503) {
    return 'The AI is not ready. Look at the status at the top of the page: if it does not say "Ready", pick a model and press Start, then send your message again.';
  }
  return `The AI could not answer (code ${status}). Try sending the message again. If it keeps failing, press "Stop AI" and start the app again.\n\nDetails: ${text.slice(0, 300)}`;
}

async function generate() {
  const c = chat(); if (!c || busy) return;
  const msgs = [];
  if (state.settings.system.trim()) msgs.push({ role: 'system', content: state.settings.system.trim() });
  for (const m of c.messages) if (!m.error) msgs.push({ role: m.role, content: m.content });

  const body = { messages: msgs, stream: true };
  if (state.settings.temp !== '') body.temperature = Number(state.settings.temp);
  if (state.settings.max !== '') body.max_tokens = Number(state.settings.max);

  const m = { role: 'assistant', content: '', reasoning: '' };
  c.messages.push(m);
  setBusy(true); controller = new AbortController();
  removeRegen();
  const div = appendMessage(m);
  const stick = () => { const e = els.messages; if (e.scrollHeight - e.scrollTop - e.clientHeight < 140) e.scrollTop = e.scrollHeight; };
  // Repaint at most every 200 ms; parsing markdown on every token is the main CPU cost.
  const MIN_MS = 200;
  let dirty = false, timer = 0, lastPaint = 0, stopped = false;
  const paint = () => {
    timer = 0; if (stopped || !dirty) return;
    dirty = false; lastPaint = performance.now();
    fillAssistant(div, m, true); stick();
  };
  const schedule = () => {
    dirty = true;
    if (!timer) timer = setTimeout(() => requestAnimationFrame(paint), Math.max(0, MIN_MS - (performance.now() - lastPaint)));
  };

  const t0 = performance.now(); let nChunks = 0, tFirst = 0;
  try {
    const res = await fetch('/v1/chat/completions', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body), signal: controller.signal,
    });
    if (!res.ok) throw new Error(explain(res.status, await res.text()));
    const reader = res.body.getReader(); const dec = new TextDecoder(); let buf = '';
    for (;;) {
      const { value, done } = await reader.read(); if (done) break;
      buf += dec.decode(value, { stream: true });
      let nl;
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl).trim(); buf = buf.slice(nl + 1);
        if (!line.startsWith('data:')) continue;
        const data = line.slice(5).trim(); if (data === '[DONE]') continue;
        let j; try { j = JSON.parse(data); } catch { continue; }
        const d = j.choices?.[0]?.delta; if (!d) continue;
        if (d.reasoning_content) { m.reasoning += d.reasoning_content; nChunks++; }
        if (d.content) { m.content += d.content; nChunks++; }
        if (nChunks && !tFirst) tFirst = performance.now();
        schedule();
      }
    }
  } catch (e) {
    if (e.name !== 'AbortError') { m.error = true; m.content = e instanceof TypeError ? explain(0, '') : e.message; }
  } finally {
    stopped = true; clearTimeout(timer);
    controller = null;
    const secs = tFirst ? (performance.now() - tFirst) / 1000 : 0;
    if (!m.error && nChunks > 1 && secs > 0) m.stats = `Speed: about ${Math.max(1, Math.round((nChunks / secs) * 0.75))} words per second · started after ${((tFirst - t0) / 1000).toFixed(1)} s`;
    setBusy(false);
    if (!m.content && !m.reasoning && !m.error) {
      c.messages.pop(); div.remove();
    } else {
      // One full, non-streaming render of this message: complete highlighting and final controls.
      removeRegen();
      div.replaceWith(buildMessage(m, c.messages.length - 1));
    }
    save(); renderList();
  }
}

async function send() {
  const text = els.input.value.trim(); if (!text || busy || !ready) return;
  let c = chat(); if (!c) { newChat(); c = chat(); }
  if (!c.messages.length) c.title = text.slice(0, 40);
  const um = { role: 'user', content: text };
  c.messages.push(um);
  els.input.value = ''; autosize(); save(); renderList(); removeRegen(); appendMessage(um);
  generate();
}

// ---- wiring --------------------------------------------------------------------------
function autosize() { els.input.style.height = 'auto'; els.input.style.height = Math.min(els.input.scrollHeight, 220) + 'px'; }
els.input.addEventListener('input', autosize);
els.input.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); }
});
els.form.addEventListener('submit', (e) => { e.preventDefault(); send(); });
els.stop.addEventListener('click', () => controller?.abort());
els.newChat.addEventListener('click', () => { if (!busy) newChat(); });

els.system.value = state.settings.system; els.temp.value = state.settings.temp;
els.max.value = state.settings.max; els.think.checked = state.settings.think;
els.aiName.value = state.settings.aiName; els.userName.value = state.settings.userName;
const saveSettings = () => {
  state.settings = {
    system: els.system.value, temp: els.temp.value, max: els.max.value, think: els.think.checked,
    aiName: els.aiName.value, userName: els.userName.value,
  };
  save(); if (!busy) renderMessages();
};
[els.system, els.temp, els.max, els.think, els.aiName, els.userName]
  .forEach((e) => e.addEventListener('change', saveSettings));

// ---- model picker, status and shutdown ---------------------------------------------------
// The launcher's web server reports what it is doing at /api/status; this section turns that
// into the model list, the status light, and the help panel.
const PLACEHOLDER_READY = 'Type your message, then press Enter';
const START_FILES = 'the Start file for your computer (Start-Windows, Start-macOS or Start-Linux) in the project folder';
let ready = false, stopped = false, current = null, panelKey = '', modelsKey = null, noteHiddenFor = null;

function el(tag, text, cls) {
  const e = document.createElement(tag);
  if (text) e.textContent = text;
  if (cls) e.className = cls;
  return e;
}
function button(text, onClick, cls) {
  const b = el('button', text, cls); b.type = 'button'; b.addEventListener('click', onClick); return b;
}
function post(path, body) {
  return fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
}

function setReady(r) {
  ready = r;
  els.input.disabled = !r; els.send.disabled = !r;
  els.input.placeholder = r ? PLACEHOLDER_READY : 'The AI is not ready yet. See the status at the top of the page.';
}
function setStatus(kind, text) { els.status.className = kind; els.statusText.textContent = text; }

function startSelected() {
  const file = els.model.value; if (!file) return;
  controller?.abort();
  noteHiddenFor = null;
  post('/api/start', { model: file }).then(poll, poll);
}

function renderModels(s) {
  const models = s ? s.models : [];
  const key = models.map((m) => m.file + m.sizeBytes).join('|');
  if (key !== modelsKey) {
    modelsKey = key;
    const keep = els.model.value;
    els.model.textContent = '';
    if (!models.length) {
      const o = el('option', 'No model files found yet'); o.value = ''; els.model.append(o);
    }
    for (const m of models) {
      const o = el('option', `${m.label}  (${m.sizeText})`); o.value = m.file; els.model.append(o);
    }
    const want = [keep, s && s.model, s && s.lastModel].find((f) => f && models.some((m) => m.file === f));
    if (want) els.model.value = want;
  }
  const active = s && ['installing', 'loading', 'ready'].includes(s.state);
  const same = s && els.model.value === s.model;
  els.model.disabled = !models.length || stopped;
  els.modelStart.disabled = !models.length || stopped || !s || (active && same);
  els.modelStart.textContent = active && !same ? 'Switch to this model' : 'Start';
  els.modelRefresh.disabled = stopped || !s;
  els.shutdown.disabled = stopped || !s;
}

function renderPanel(s) {
  const p = els.panel;
  const loading = s && (s.state === 'installing' || s.state === 'loading');
  const idle = s && s.state === 'idle' && !s.external;
  const note = s && s.state === 'ready' && s.note && !/fastest/.test(s.note) && noteHiddenFor !== s.model ? s.note : '';
  const key = stopped ? 'stopped' : !s ? 'offline'
    : s.state === 'error' ? 'error:' + s.error.title + s.error.detail.length
    : loading ? 'loading'
    : idle ? 'idle:' + s.models.length + ':' + s.downloading.length
    : note ? 'note:' + note : 'none';
  if (key === panelKey) {
    if (loading) updateProgress(s);
    return;
  }
  panelKey = key;
  p.textContent = ''; p.className = ''; p.hidden = false;

  if (stopped) {
    p.append(el('h2', 'Everything is stopped.'),
      el('p', `You can close this tab. Your chats are saved in this browser. To chat again, double-click ${START_FILES}.`));
  } else if (!s) {
    p.className = 'error';
    p.append(el('h2', 'The app is not running.'),
      el('p', `This page cannot reach the app on this computer. Double-click ${START_FILES}. This page reconnects by itself once the app is running.`));
  } else if (s.state === 'error') {
    p.className = 'error';
    p.append(el('h2', s.error.title));
    const fix = el('p', '', 'fix'); fix.append(el('strong', 'What to try: '), s.error.fix); p.append(fix);
    if (s.error.detail) {
      const d = el('details'); d.append(el('summary', 'Technical details (useful when asking someone for help)'), el('pre', s.error.detail));
      p.append(d);
    }
    const a = el('div', '', 'actions'); a.append(button('Try again', startSelected, 'primary')); p.append(a);
  } else if (loading) {
    const msg = el('p'); msg.id = 'panel-msg';
    const track = el('div', '', 'bar-track'); const fill = el('div', '', 'bar-fill'); fill.id = 'panel-bar'; track.append(fill);
    p.append(el('h2', 'Getting the AI ready…'), msg, track,
      el('p', 'You can start typing as soon as the status at the top says "Ready".'));
    updateProgress(s);
  } else if (idle && !s.models.length) {
    const ol = el('ol');
    const step2 = el('li', 'Put the file into this folder: '); step2.append(el('code', s.modelsDir));
    ol.append(
      el('li', 'Download a model file. Its name ends in ".gguf". The README file in the project folder explains, step by step, how to choose and download one.'),
      step2,
      el('li', 'Come back to this page and press "Check again".'));
    p.append(el('h2', 'One more step: add an AI model'),
      el('p', 'A model is the file that contains the AI itself. This app does not include one, so you choose your own.'), ol);
    if (s.downloading.length) {
      p.append(el('p', `A download still seems to be in progress in that folder (${s.downloading[0]}). Wait until it has finished, then press "Check again".`));
    }
    const a = el('div', '', 'actions');
    a.append(button('Open the models folder', () => post('/api/open-models-folder'), 'primary'), button('Check again', poll));
    p.append(a);
  } else if (idle) {
    p.append(el('h2', 'Choose a model and press Start'),
      el('p', 'Pick an AI model from the list at the top of the page, then press "Start". If you have several, smaller files answer faster and bigger files usually answer better.'));
  } else if (note) {
    p.append(el('p', note));
    const a = el('div', '', 'actions'); a.append(button('Hide this note', () => { noteHiddenFor = s.model; renderPanel(current); }));
    p.append(a);
  } else {
    p.hidden = true;
  }
}

function updateProgress(s) {
  const msg = $('panel-msg'), bar = $('panel-bar'); if (!msg || !bar) return;
  msg.textContent = s.message || 'Working…';
  if (typeof s.percent === 'number') { bar.className = 'bar-fill'; bar.style.width = s.percent + '%'; }
  else { bar.className = 'bar-fill unknown'; bar.style.width = ''; }
}

function apply(s) {
  current = s;
  if (stopped) setStatus('', 'Stopped');
  else if (!s) setStatus('error', 'Not running');
  else if (s.state === 'error') setStatus('error', 'Problem (see below)');
  else if (s.state === 'installing') setStatus('loading', 'Setting up…');
  else if (s.state === 'loading') setStatus('loading', 'Loading model…');
  else if (s.state === 'ready' || s.external) setStatus('ready', 'Ready');
  else setStatus('', 'No model started');
  setReady(!stopped && !!s && (s.state === 'ready' || !!s.external));
  renderModels(s);
  renderPanel(s);
}

let pollTimer = 0;
async function poll() {
  clearTimeout(pollTimer);
  if (stopped) return;
  let s = null;
  try {
    const r = await fetch('/api/status', { cache: 'no-store' });
    if (r.ok) s = await r.json();
  } catch { /* app not reachable: shown as "Not running" */ }
  if (stopped) return;
  apply(s);
  pollTimer = setTimeout(poll, s && s.state === 'ready' ? 4000 : 1000);
}

els.modelStart.addEventListener('click', startSelected);
els.model.addEventListener('change', () => renderModels(current));
els.modelRefresh.addEventListener('click', poll);
els.shutdown.addEventListener('click', async () => {
  if (!window.confirm('Stop the AI and close the app?\n\nYour chats stay saved in this browser. To chat again later, start the app again.')) return;
  controller?.abort();
  try { await post('/api/shutdown'); } catch { /* already gone */ }
  stopped = true; clearTimeout(pollTimer); apply(null);
});
setReady(false);
poll();

if (!chat()) { if (state.chats.length) state.current = state.chats[0].id; else newChat(); }
renderAll();
