'use strict';
// Читает журналы ~/.claude/projects и показывает их в браузере. К модели не обращается, токены не тратит.
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');
const { WebSocketServer } = require('ws');
const pty = require('@lydell/node-pty');

const PORT = Number(process.env.NEURO_PORT) || 3200, HOST = '127.0.0.1';
const ROOT = process.env.NEURO_ROOT || path.join(os.homedir(), '.claude', 'projects');
const TOKEN_FILE = path.join(__dirname, '.token');
if (!fs.existsSync(TOKEN_FILE)) fs.writeFileSync(TOKEN_FILE, crypto.randomBytes(24).toString('hex'), { mode: 0o600 });
const TOKEN = fs.readFileSync(TOKEN_FILE, 'utf8').trim();

// ---------- статика ----------
const nm = p => path.join(__dirname, 'node_modules', p);
const MOUNTS = [['/vendor/three/', nm('three')], ['/vendor/xterm/', nm('@xterm/xterm')], ['/vendor/fit/', nm('@xterm/addon-fit')], ['/vendor/bc/', nm('butterchurn')], ['/vendor/bcp/', nm('butterchurn-presets')], ['/', path.join(__dirname, 'public')]];
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8' };
const SRC = path.join(__dirname, 'src');
const okHost = h => h === `127.0.0.1:${PORT}` || h === `localhost:${PORT}`;
const server = http.createServer((req, res) => {
  if (!okHost(req.headers.host)) { res.writeHead(403); return res.end(); }
  let p; try { p = decodeURIComponent(req.url.split('?')[0]); } catch { res.writeHead(400); return res.end(); }
  if (p === '/') p = '/index.html';
  if (p === '/app.js') { // страница собирается из частей src/ по порядку имён
    let d; try { d = fs.readdirSync(SRC).filter(f => f.endsWith('.js')).sort().map(f => fs.readFileSync(path.join(SRC, f), 'utf8')).join('\n'); } catch { res.writeHead(500); return res.end(); }
    res.writeHead(200, { 'Content-Type': MIME['.js'], 'Cache-Control': 'no-cache' }); return res.end(d);
  }
  if (p === '/f' || p === '/ls') return local(req, res, p);
  const [pre, dir] = MOUNTS.find(m => p.startsWith(m[0]));
  const f = path.join(dir, p.slice(pre.length));
  if (!f.startsWith(dir + path.sep) || !MIME[path.extname(f)]) { res.writeHead(404); return res.end(); }
  fs.readFile(f, (e, d) => {
    if (e) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f)], 'Cache-Control': 'no-cache', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY' });
    res.end(d);
  });
});

// ---------- любые файлы компьютера: только с ключом и только с этого компьютера ----------
const TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', ico: 'image/x-icon', avif: 'image/avif', svg: 'image/svg+xml', mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', oga: 'audio/ogg', flac: 'audio/flac', m4a: 'audio/mp4', aac: 'audio/aac', opus: 'audio/ogg', mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm', mkv: 'video/webm', mov: 'video/mp4', pdf: 'application/pdf' };
function local(req, res, p) {
  const u = new URL(req.url, 'http://x'), q = u.searchParams.get('p') || '', bad = c => { res.writeHead(c); res.end(); };
  if (!okToken(u.searchParams.get('t'))) return bad(403);
  if (p === '/ls') {
    const j = o => { res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(o)); };
    if (!q) { const d = []; for (let c = 65; c <= 90; c++) { const r = String.fromCharCode(c) + ':\\'; try { fs.accessSync(r); d.push({ n: r, d: 1 }); } catch { } } return j({ dir: '', items: d }); }
    if (!path.isAbsolute(q)) return bad(400); let es; try { es = fs.readdirSync(q, { withFileTypes: true }); } catch (e) { return j({ dir: q, err: e.code || 'ошибка', items: [] }); }
    const items = es.slice(0, 3000).map(e => { const f = path.join(q, e.name); let s = null; try { s = fs.statSync(f); } catch { } return { n: e.name, d: s ? +s.isDirectory() : +e.isDirectory(), size: s?.size || 0, t: s?.mtimeMs || 0 }; });
    items.sort((a, b) => b.d - a.d || a.n.localeCompare(b.n, 'ru', { numeric: true })); return j({ dir: q, parent: path.dirname(q) !== q ? path.dirname(q) : '', items, more: es.length > 3000 });
  }
  let st; try { if (!path.isAbsolute(q)) throw 0; st = fs.statSync(q); if (!st.isFile()) throw 0; } catch { return bad(404); }
  const ext = path.extname(q).slice(1).toLowerCase(), type = TYPES[ext] || 'text/plain; charset=utf-8', h = { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store', 'Accept-Ranges': 'bytes', 'Referrer-Policy': 'no-referrer' };
  if (ext !== 'pdf') h['Content-Security-Policy'] = "sandbox; default-src 'none'; img-src data:; style-src 'unsafe-inline'"; else h['X-Frame-Options'] = 'SAMEORIGIN';
  let a = 0, b = st.size - 1; const m = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
  if (m) { if (m[1]) { a = +m[1]; if (m[2]) b = Math.min(b, +m[2]); } else if (m[2]) a = Math.max(0, st.size - m[2]); if (a > b || a >= st.size) { res.writeHead(416, { 'Content-Range': `bytes */${st.size}` }); return res.end(); } h['Content-Range'] = `bytes ${a}-${b}/${st.size}`; }
  h['Content-Length'] = st.size ? b - a + 1 : 0; res.writeHead(m ? 206 : 200, h); if (!st.size || req.method === 'HEAD') return res.end();
  const r = fs.createReadStream(q, { start: a, end: b }); r.on('error', () => res.destroy()); r.pipe(res); res.on('close', () => r.destroy());
}

// ---------- разбор журнала ----------
const full = (v, n = 1500) => { const t = typeof v === 'string' ? v : Array.isArray(v) ? v.map(c => c?.text || (c?.type ? `[${c.type}]` : '')).join('\n') : v == null ? '' : JSON.stringify(v, null, 1); return t.length > n ? t.slice(0, n) + '\n…' : t; };
const cut = (s, n = 180) => typeof s === 'string' ? s.replace(/\s+/g, ' ').trim().slice(0, n) : '';
function parse(line, agent) {
  let o; try { o = JSON.parse(line); } catch { return []; }
  const m = o.message; if (!m || (o.type !== 'user' && o.type !== 'assistant')) return [];
  const b = { s: o.sessionId, cwd: o.cwd, t: Date.parse(o.timestamp) || Date.now(), a: agent || (o.isSidechain ? 'sub' : '') };
  const out = [], items = typeof m.content === 'string' ? [{ type: 'text', text: m.content }] : Array.isArray(m.content) ? m.content : [];
  for (const c of items) {
    if (o.type === 'user') {
      if (c.type === 'tool_result') out.push({ ...b, k: 'result', id: c.tool_use_id, err: !!c.is_error, res: full(c.content, 900) });
      else if (c.type === 'text' && !o.isMeta && !/^\s*[<\[]/.test(c.text || '')) out.push({ ...b, k: 'prompt', x: cut(c.text), full: full(c.text, 6000) });
    } else if (c.type === 'thinking') out.push({ ...b, k: 'think', ms: o.thinkingDurationMs || 0 });
    else if (c.type === 'text') out.push({ ...b, k: 'text', x: cut(c.text), full: full(c.text, 6000) });
    else if (c.type === 'tool_use') {
      const i = c.input || {}, f = i.file_path || i.notebook_path || '';
      out.push({ ...b, k: 'tool', id: c.id, n: c.name, f, sk: c.name === 'Skill' ? String(i.skill || '') : undefined, ag: /^(Agent|Task)$/.test(c.name) ? String(i.subagent_type || 'general-purpose') : undefined, neu: /^(Edit|Write|MultiEdit)$/.test(c.name) ? String(i.new_string ?? i.content ?? (i.edits || []).map(x => x.new_string).join('\n…\n')).slice(0, 12000) : undefined, old: c.name === 'Edit' ? String(i.old_string || '').slice(0, 4000) : undefined, x: cut(i.description || i.command || i.pattern || i.query || f || i.prompt || i.skill || ''), full: full(i.command || i) });
    }
  }
  const u = o.type === 'assistant' && m.usage;
  if (u && m.id) out.push({ ...b, k: 'usage', id: m.id, model: m.model, out: u.output_tokens || 0, inp: u.input_tokens || 0, cr: u.cache_read_input_tokens || 0, cw: u.cache_creation_input_tokens || 0 });
  return out;
}

// ---------- слежение за файлами ----------
const files = new Map(); // путь -> {off, mtime, agent}
let history = [], projCwd = '', projFiles = [], first = '';
const home = new Map(); // сессия -> её начальная папка
const clients = new Set();
const send = (ws, o) => ws.readyState === 1 && ws.send(JSON.stringify(o));
const cast = o => { for (const c of clients) send(c, o); };

const agentId = f => path.basename(f).replace(/^agent-|\.jsonl$/g, '').slice(0, 10);
const sidOf = f => { const r = path.relative(ROOT, f).split(path.sep); return r[1].replace(/\.jsonl$/, ''); };
const agents = new Map();
function meta(f) { // описание агента лежит рядом с его журналом
  let d; try { d = JSON.parse(fs.readFileSync(f.replace(/\.jsonl$/, '.meta.json'), 'utf8')); } catch { return; }
  const a = { s: sidOf(f), a: agentId(f), type: String(d.agentType || ''), desc: String(d.description || ''), model: String(d.model || ''), done: !!d.finished }, key = a.s + '|' + a.a, j = JSON.stringify(a);
  if (agents.get(key)?.j === j) return; agents.set(key, { j, a }); cast({ m: 'agent', a });
}
function list() {
  const r = [];
  const add = (f, agent) => { try { const s = fs.statSync(f); r.push({ f, agent, size: s.size, mtime: s.mtimeMs }); } catch { } };
  const dir = d => { try { return fs.readdirSync(d, { withFileTypes: true }); } catch { return []; } };
  const sub = (d, n) => { for (const s of dir(d)) { const f = path.join(d, s.name); if (s.isFile() && /^agent-.*\.jsonl$/.test(s.name)) add(f, agentId(f)); else if (s.isDirectory() && n < 2) sub(f, n + 1); } };
  for (const p of dir(ROOT)) if (p.isDirectory()) for (const e of dir(path.join(ROOT, p.name))) {
    const f = path.join(ROOT, p.name, e.name);
    if (e.isFile() && e.name.endsWith('.jsonl')) add(f, '');
    else if (e.isDirectory()) sub(path.join(f, 'subagents'), 0);
  }
  return r;
}
function readNew(f, st, size) {
  const ev = []; if (size < st.off) st.off = 0;
  let fd; try { fd = fs.openSync(f, 'r'); } catch { return ev; }
  try {
    while (st.off < size) {
      const buf = Buffer.alloc(Math.min(size - st.off, st.want || 4 << 20)), n = fs.readSync(fd, buf, 0, buf.length, st.off);
      const last = buf.lastIndexOf(10, n - 1);
      if (last < 0) { if (n === buf.length && st.off + n < size) { st.want = buf.length * 2; continue; } break; }
      for (const l of buf.toString('utf8', 0, last).split('\n')) if (l) ev.push(...parse(l, st.agent));
      st.off += last + 1; st.want = 0;
    }
  } catch { } finally { fs.closeSync(fd); }
  return ev;
}
const SKIP = new Set(['node_modules', 'AppData', '__pycache__', 'venv', 'dist', 'build', '$RECYCLE.BIN', 'System Volume Information']);
function walk(root) {
  const out = [], q = [[root, 0]]; let dirs = 0;
  while (q.length && out.length < 1200 && dirs++ < 300) {
    const [d, n] = q.shift(); let es; try { es = fs.readdirSync(d, { withFileTypes: true }); } catch { continue; }
    let here = 0;
    for (const e of es) {
      if (e.isDirectory()) { if (n < 4 && !SKIP.has(e.name) && !e.name.startsWith('.')) q.push([path.join(d, e.name), n + 1]); }
      else if (e.isFile() && here++ < 120) out.push(path.join(d, e.name));
    }
  }
  return out;
}
function setProject(cwd) {
  if (!cwd || cwd === projCwd) return;
  projCwd = cwd; projFiles = walk(cwd); cast({ m: 'files', cwd, files: projFiles });
}
const track = ev => { for (const e of ev) if (!e.a && e.cwd && !home.has(e.s)) home.set(e.s, e.cwd); };
function emit(ev) {
  if (!ev.length) return;
  history.push(...ev); if (history.length > 3000) history = history.slice(-2500);
  track(ev);
  if (!first) { first = ev[0].s; setProject(home.get(first)); }
  cast({ m: 'ev', ev });
}
const loaded = new Set();
function loadSession(sid) { // хвост журнала сессии и её агентов, уже прочитанное не повторяется
  if (loaded.has(sid)) return; const mine = [...files].filter(([f]) => sidOf(f) === sid); if (!mine.length) return; loaded.add(sid);
  let ev = [];
  for (const [f, st] of mine) {
    if (st.agent) meta(f); if (!st.skip) continue;
    const t = { off: Math.max(0, st.skip - 16e6), agent: st.agent }; ev.push(...readNew(f, t, st.skip)); st.skip = 0;
  }
  ev.sort((a, b) => a.t - b.t); ev = ev.slice(-900); track(ev); if (!ev.length) return;
  history = [...history, ...ev].sort((a, b) => a.t - b.t).slice(-2500); cast({ m: 'more', ev });
}
(function init() {
  const all = list(); for (const x of all) files.set(x.f, { off: x.size, skip: x.size, agent: x.agent });
  const last = all.filter(x => !x.agent).sort((a, b) => b.mtime - a.mtime)[0];
  if (last) { first = sidOf(last.f); loadSession(first); setProject(home.get(first)); }
})();
// ---------- живые сессии: Claude Code сам пишет их статус ----------
const SES = process.env.NEURO_SESSIONS || path.join(os.homedir(), '.claude', 'sessions'); let live = [], liveJ = '';
function pollLive() {
  const r = []; let es; try { es = fs.readdirSync(SES); } catch { es = []; }
  for (const n of es) if (/^\d+\.json$/.test(n)) try {
    const d = JSON.parse(fs.readFileSync(path.join(SES, n), 'utf8')); process.kill(d.pid, 0);
    r.push({ s: d.sessionId, pid: d.pid, cwd: d.cwd, st: String(d.status || ''), name: String(d.name || ''), at: d.startedAt || 0 });
  } catch { }
  for (const t of terms.values()) { // после /clear и /resume у процесса меняется номер сессии
    const x = t.pid ? r.find(l => l.pid === t.pid) : r.find(l => l.s === t.sid) || r.find(l => l.at >= t.at - 2000 && same(l.cwd, t.cwd) && ![...terms.values()].some(o => o.pid === l.pid));
    if (x) { t.pid = x.pid; if (t.sid !== x.s) { t.sid = x.s; castTerms(); } }
  }
  const j = JSON.stringify(r); if (j === liveJ) return; liveJ = j; live = r;
  for (const l of r) { if (l.cwd && !home.has(l.s)) home.set(l.s, l.cwd); loadSession(l.s); } cast({ m: 'live', live });
}
const same = (a, b) => String(a).replace(/[\\/]+$/, '').toLowerCase() === String(b).replace(/[\\/]+$/, '').toLowerCase();
let hot = [], tick = 0;
setInterval(() => {
  if (!clients.size && tick % 10) { tick++; return; }
  if (tick++ % 8 === 0) {
    const now = Date.now(); hot = [];
    for (const x of list()) { if (!files.has(x.f)) files.set(x.f, { off: 0, agent: x.agent }); if (x.agent && now - x.mtime < 9e5) meta(x.f); if (now - x.mtime < 9e5) hot.push(x.f); }
  }
  if (tick % 3 === 0) pollLive();
  let ev = [];
  for (const f of hot) { try { const z = fs.statSync(f).size, st = files.get(f); if (z !== st.off) ev.push(...readNew(f, st, z)); } catch { } }
  ev.sort((a, b) => a.t - b.t); emit(ev);
}, 400);

// ---------- терминал ----------
const extra = require('./extra.js')({ cast, root: ROOT, busy: () => clients.size > 0 });
const terms = new Map(); let seq = 0;
const termList = () => [...terms.values()].map(({ i, cwd, sid, qwen }) => ({ i, cwd, sid, qwen }));
const castTerms = () => cast({ m: 'terms', terms: termList() });
function startTerm(ws, { cwd, cols, rows, qwen }) {
  const bad = x => send(ws, { m: 'error', x });
  if (terms.size >= 8) return bad('Открыто 8 окон, это предел. Закройте лишнее.');
  if (qwen && !extra.ready()) return bad('Сначала запустите Qwen: кнопка QWEN сверху.');
  const dir = typeof cwd === 'string' && cwd.trim() ? cwd.trim() : projCwd || os.homedir();
  try { if (!path.isAbsolute(dir) || !fs.statSync(dir).isDirectory()) throw 0; } catch { return bad('Папка не найдена: ' + dir); }
  const env = {}; for (const [k, v] of Object.entries(process.env)) if (!/^(CLAUDE|NEURO_)/i.test(k)) env[k] = v;
  if (qwen) { delete env.ANTHROPIC_API_KEY; Object.assign(env, extra.env); }
  const t = { qwen: !!qwen, i: ++seq, cwd: dir, sid: crypto.randomUUID(), at: Date.now(), pid: 0, scroll: '' };
  try { t.p = pty.spawn('cmd.exe', ['/c', 'claude', '--session-id', t.sid, ...(qwen ? extra.args : [])], { name: 'xterm-256color', cols: cols | 0 || 100, rows: rows | 0 || 30, cwd: dir, env }); }
  catch (e) { return bad('Не удалось запустить claude: ' + e.message); }
  terms.set(t.i, t); home.set(t.sid, dir); castTerms(); send(ws, { m: 'opened', i: t.i });
  t.p.onData(d => { t.scroll = (t.scroll + d).slice(-300000); cast({ m: 'term', i: t.i, d }); });
  t.p.onExit(() => { terms.delete(t.i); castTerms(); });
}
const wss = new WebSocketServer({ noServer: true, maxPayload: 4 << 20 });
const okToken = t => { const a = Buffer.from(String(t || '')), b = Buffer.from(TOKEN); return a.length === b.length && crypto.timingSafeEqual(a, b); };
server.on('upgrade', (req, sock, head) => {
  const u = new URL(req.url, 'http://x');
  let o = ''; try { o = new URL(req.headers.origin).host; } catch { }
  if (u.pathname !== '/ws' || !okHost(req.headers.host) || !okHost(o) || !okToken(u.searchParams.get('t'))) { sock.write('HTTP/1.1 403 Forbidden\r\n\r\n'); return sock.destroy(); }
  wss.handleUpgrade(req, sock, head, ws => {
    clients.add(ws); ws.on('close', () => clients.delete(ws)); ws.on('error', () => { });
    const cwds = [...new Set([projCwd, ...home.values()].filter(Boolean))];
    send(ws, { m: 'files', cwd: projCwd, files: projFiles });
    send(ws, { m: 'hist', ev: history, cwds, first, live, agents: [...agents.values()].map(x => x.a) });
    send(ws, { m: 'terms', terms: termList() }); for (const t of terms.values()) if (t.scroll) send(ws, { m: 'term', i: t.i, d: t.scroll });
    extra.hello(o => send(ws, o));
    ws.on('message', raw => {
      let o; try { o = JSON.parse(raw); } catch { return; } const t = terms.get(o.i);
      if (o.m === 'start') startTerm(ws, o);
      else if (o.m === 'ses') { loadSession(o.s); if (home.has(o.s)) setProject(home.get(o.s)); }
      else if (o.m === 'in' && t && typeof o.d === 'string') t.p.write(o.d);
      else if (o.m === 'size' && t && o.cols > 1 && o.rows > 1) { try { t.p.resize(o.cols | 0, o.rows | 0); } catch { } }
      else if (o.m === 'stop' && t) t.p.kill();
      else extra.on(o, x => send(ws, x));
    });
  });
});
server.listen(PORT, HOST, () => console.log(`neuro: http://${HOST}:${PORT}/`));
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => process.exit());
process.on('exit', () => { extra.stop(); for (const t of terms.values()) try { t.p.kill(); } catch { } });
