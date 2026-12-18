'use strict';
// Железо, лимиты, расход по моделям и управление Qwen.
const { spawn } = require('child_process'), { Worker } = require('worker_threads'), fs = require('fs'), path = require('path'), os = require('os'), http = require('http');
const STRATA = (process.env.STRATA_CMD || 'M:\\Strata\\terminal\\current\\bin\\strata.cmd'), PRESET = process.env.STRATA_PRESET || 'Qwen4 64K', QMODEL = process.env.LOCAL_LLM_MODEL || 'qwen4-35b-a3b-gsq-rco-iq3_xxs', QPORT = +process.env.LOCAL_LLM_PORT || 8080;
module.exports = ({ cast, root, busy }) => {
  let media = {}, player = null, inv = null, invJ = '';
  let usage = {}, slow = {}, gpu = null, limits = null, lastCpu = os.cpus(), kids = [], worker; const q = { st: 'off', log: '', since: 0 };
  // --- датчики работают, только пока страница открыта
  function lines(p, f) { let b = ''; p.stdout.on('data', d => { b += d; let i; while ((i = b.indexOf('\n')) >= 0) { f(b.slice(0, i).trim()); b = b.slice(i + 1); } }); p.on('error', () => { }); return p; }
  function start() {
    if (kids.length) return; const o = { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] };
    kids.push(lines(spawn('nvidia-smi', ['--query-gpu=name,utilization.gpu,memory.used,memory.total,temperature.gpu,power.draw,power.limit,clocks.gr,fan.speed', '--format=csv,noheader,nounits', '-l', '2'], o), l => { const [name, ...v] = l.split(',').map(s => s.trim()); if (v.length < 8) return; const [u, mu, mt, t, p, pl, clk, fan] = v.map(Number); gpu = { name, u, mu, mt, t, p, pl, clk, fan }; }));
    kids.push(lines(spawn('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'sys.ps1')], o), l => { try { slow = JSON.parse(l); } catch { } }));
    const mp = lines(spawn('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'media.ps1')], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] }), l => { if (l[0] === 'W') { cast({ m: 'wv', d: l.slice(2).trim() }); return; } if (l[0] === 'A') { const [r, b, lm, mi, hi, sp] = l.slice(2).split(' '); cast({ m: 'au', p: Math.min(1, (+r || 0) * 2), r: +r || 0, b: +b || 0, lm: +lm || 0, mi: +mi || 0, hi: +hi || 0, s: (sp || '').split(',').map(Number) }); } else if (l[0] === 'M') try { const m = JSON.parse(l.slice(2)); if (m.cover === undefined) m.cover = media.cover; media = m; cast({ m: 'media', media }); } catch { } });
    mp.stdin.on('error', () => { }); player = mp; kids.push(mp); eco(true);
    if (!worker) { worker = new Worker(path.join(__dirname, 'usage.js'), { workerData: { root } }); worker.on('message', u => { usage = u; cast({ m: 'usage', usage }); }); worker.on('error', () => { worker = null; }); }
  }
  let qlogJ = ''; function qlog(send) { // что Qwen сделал по поручению Claude
    let t = ''; try { const f = path.join(__dirname, 'qwen-log.jsonl'), s = fs.statSync(f), n = Math.min(s.size, 120000), fd = fs.openSync(f, 'r'), b = Buffer.alloc(n); fs.readSync(fd, b, 0, n, s.size - n); fs.closeSync(fd); t = b.toString('utf8'); } catch { }
    const L = t.split('\n').slice(-300).map(l => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean), j = JSON.stringify(L); if (send) return send({ m: 'qlog', q: L }); if (j !== qlogJ) { qlogJ = j; cast({ m: 'qlog', q: L }); }
  }
  function stop() { for (const k of kids) try { k.kill(); } catch { } kids = []; gpu = null; player = null; }
  // --- что установлено: плагины, их навыки, команды, агенты, хуки; свои навыки; MCP-серверы
  function eco(force) {
    const H = os.homedir(), J = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } }, ls = d => { try { return fs.readdirSync(d, { withFileTypes: true }); } catch { return []; } };
    const desc = f => { try { const fd = fs.openSync(f, 'r'), b = Buffer.alloc(2500), n = fs.readSync(fd, b, 0, 2500, 0); fs.closeSync(fd); const m = /^description:\s*["']?(.+?)["']?\s*$/m.exec(b.toString('utf8', 0, n)); return m ? m[1].slice(0, 400) : ''; } catch { return ''; } };
    const skills = d => ls(path.join(d, 'skills')).filter(e => e.isDirectory()).map(e => ({ n: e.name, p: path.join(d, 'skills', e.name), d: desc(path.join(d, 'skills', e.name, 'SKILL.md')) }));
    const mds = (d, s) => ls(path.join(d, s)).filter(e => e.name.endsWith('.md')).map(e => ({ n: e.name.slice(0, -3), p: path.join(d, s, e.name), d: desc(path.join(d, s, e.name)) }));
    const set = J(path.join(H, '.claude', 'settings.json')) || {}, on = set.enabledPlugins || {}, inst = J(path.join(H, '.claude', 'plugins', 'installed_plugins.json')) || {}, pl = [];
    for (const [k, v] of Object.entries(inst.plugins || inst)) { const d = (Array.isArray(v) ? v[0] : v)?.installPath; if (!d) continue; const m = J(path.join(d, '.claude-plugin', 'plugin.json')) || {}; pl.push({ n: k.split('@')[0], id: k, p: d, on: on[k] !== false, v: String(m.version || ''), d: String(m.description || '').slice(0, 400), skills: skills(d), cmds: mds(d, 'commands'), agents: mds(d, 'agents'), hooks: Object.keys(J(path.join(d, 'hooks', 'hooks.json'))?.hooks || {}) }); }
    const cj = J(path.join(H, '.claude.json')) || {}, mcp = new Set(Object.keys(cj.mcpServers || {})); for (const p of Object.values(cj.projects || {})) for (const k of Object.keys(p?.mcpServers || {})) mcp.add(k);
    inv = { plugins: pl, skills: skills(path.join(H, '.claude')), agents: mds(path.join(H, '.claude'), 'agents'), hooks: Object.keys(set.hooks || {}), mcp: [...mcp] }; const j = JSON.stringify(inv); if (j !== invJ || force) { invJ = j; cast({ m: 'eco', inv }); }
  }
  function cpu() { const c = os.cpus(), r = c.map((x, i) => { const a = lastCpu[i]?.times || x.times, b = x.times, s = k => b[k] - a[k], tot = s('user') + s('nice') + s('sys') + s('idle') + s('irq'); return tot > 0 ? Math.round(100 * (1 - s('idle') / tot)) : 0; }); lastCpu = c; return r; }
  function readLimits() { try { const d = JSON.parse(fs.readFileSync(path.join(os.homedir(), '.pixel-agents', 'usage-limits.json'), 'utf8')).claude; limits = { at: d.updatedAt, h5: d.fiveHour, d7: d.sevenDay }; } catch { limits = null; } }
  // --- Qwen
  const set = (st, log) => { if (q.st !== st || (log != null && q.log !== log)) { if (q.st !== st) q.since = Date.now(); q.st = st; if (log != null) q.log = log; cast({ m: 'qwen', q }); } };
  // если при старте не хватило ОЗУ, Strata читает модель с диска и отвечает в 2-3 раза медленнее
  function slowNote() { try { const f = path.join(process.env.LOCALAPPDATA, 'Strata', 'launch', 'qwen4-64k.engine.log'), s = fs.readFileSync(f, 'utf8'), i = s.lastIndexOf('engine started:'); return s.slice(i).includes('not enough RAM for the expert arena') ? 'Медленный режим: при запуске не хватило оперативной памяти. Закройте лишние программы и перезапустите Qwen.' : ''; } catch { return ''; } }
  function probe() { const r = http.get({ host: '127.0.0.1', port: QPORT, path: '/v1/models', timeout: 2500 }, res => { let b = ''; res.on('data', d => b += d); res.on('end', () => { const ok = b.includes(QMODEL); if (ok && q.st !== 'stopping') { if (q.st !== 'on') set('on', slowNote()); } else if (!ok && q.st === 'on') set('off', 'На порту 8080 отвечает другая программа'); }); }); r.on('error', () => { if (q.st === 'on' || (q.st === 'stopping' && !q.p)) set('off', ''); }); r.on('timeout', () => r.destroy()); }
  function strata(args, st) {
    if (q.p) return; if (!fs.existsSync(STRATA)) return set('off', 'Strata не найдена на диске M:'); set(st, st === 'starting' ? 'Запускаю…' : 'Останавливаю…');
    const p = q.p = spawn('cmd.exe', ['/d', '/s', '/c', `""${STRATA}" ${args}"`], { windowsHide: true, windowsVerbatimArguments: true, env: { ...process.env, STRATA_DATA_DIR: 'M:\\Strata', STRATA_RAM_KEEP_GIB: '3' }, stdio: ['ignore', 'pipe', 'pipe'] }); let last = '';
    const f = d => { const l = String(d).split(/[\r\n]+/).map(s => s.trim()).filter(Boolean).pop(); if (l) { last = l.slice(0, 160); set(q.st, last); } }; p.stdout.on('data', f); p.stderr.on('data', f); p.on('error', e => { q.p = null; set('off', e.message); }); p.on('exit', c => { q.p = null; if (st === 'stopping') set('off', ''); else if (c) set('off', 'Не запустился: ' + last); else probe(); });
  }
  Object.defineProperty(q, 'p', { enumerable: false, writable: true, value: null });
  const chats = new Map();
  function chat(send, id, msgs) {
    if (q.st !== 'on') return send({ m: 'chat', id, err: 'Qwen не запущен' }); if (!Array.isArray(msgs)) return; const t0 = Date.now(); let n = 0, t1 = 0, b = ''; const body = JSON.stringify({ model: QMODEL, stream: true, stream_options: { include_usage: true }, max_tokens: 8192, messages: msgs.slice(-30).map(m => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: String(m.content).slice(0, 60000) })) });
    const r = http.request({ host: '127.0.0.1', port: QPORT, path: '/v1/chat/completions', method: 'POST', headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) } }, res => {
      res.setEncoding('utf8'); if (res.statusCode !== 200) { res.on('data', d => b += d); res.on('end', () => send({ m: 'chat', id, err: 'Ошибка ' + res.statusCode + ': ' + b.slice(0, 200) })); return; }
      res.on('data', d => { b += d; let i; while ((i = b.indexOf('\n')) >= 0) { const l = b.slice(0, i).trim(); b = b.slice(i + 1); if (!l.startsWith('data:') || l.includes('[DONE]')) continue; try { const o = JSON.parse(l.slice(5)); if (o.usage) n = o.usage.completion_tokens; const x = o.choices?.[0]?.delta; if (x?.content || x?.reasoning_content) { t1 ||= Date.now(); send({ m: 'chat', id, d: x.content || '', think: !!x.reasoning_content }); } } catch { } } });
      res.on('end', () => { chats.delete(id); send({ m: 'chat', id, end: 1, n, tps: n / Math.max(.05, (Date.now() - (t1 || t0)) / 1000) }); });
    }); r.on('error', e => { chats.delete(id); send({ m: 'chat', id, err: e.message }); }); chats.set(id, r); r.end(body);
  }
  let k = 0; const timer = setInterval(() => { if (!busy()) { if (kids.length) stop(); return; } start(); if (k % 2 === 0) probe(); if (k % 3 === 0) readLimits(); if (k % 30 === 29) eco(); if (k % 2 === 1) qlog(); k++; const c = cpu(); cast({ m: 'sys', s: { t: Date.now(), cores: c, cpu: Math.round(c.reduce((a, b) => a + b, 0) / c.length), cpuName: os.cpus()[0].model.trim(), ram: os.totalmem() - os.freemem(), ramT: os.totalmem(), up: os.uptime(), gpu, ...slow, limits } }); }, 2000);
  return {
    hello: send => { send({ m: 'qwen', q }); send({ m: 'usage', usage }); if (inv) send({ m: 'eco', inv }); if (media.app) send({ m: 'media', media }); qlog(send); }, stop() { clearInterval(timer); stop(); },
    on(o, send) { if (o.m === 'qwen') strata(o.go ? `launch --preset "${PRESET}" --no-tui --yes` : `launch --stop --preset "${PRESET}"`, o.go ? 'starting' : 'stopping'); else if (o.m === 'chat' && typeof o.id === 'string') chat(send, o.id, o.msgs); else if (o.m === 'chatstop') { chats.get(o.id)?.destroy(); }
      else if (o.m === 'media' && player && /^(play|next|prev|mute|vol [01](\.\d+)?)$/.test(o.c)) player.stdin.write(o.c + '\n');
      else if (o.m === 'spotify') spawn('cmd.exe', ['/c', 'start', '', 'spotify:'], { windowsHide: true, detached: true, stdio: 'ignore' }).on('error', () => { });
      else if (o.m === 'reveal' && typeof o.p === 'string' && path.isAbsolute(o.p) && fs.existsSync(o.p)) spawn('explorer.exe', ['/select,', path.normalize(o.p)], { detached: true, stdio: 'ignore' }).on('error', () => { }); },
    ready: () => q.st === 'on', args: ['--model', QMODEL],
    env: { ANTHROPIC_BASE_URL: `http://127.0.0.1:${QPORT}`, ANTHROPIC_AUTH_TOKEN: 'strata-local', ANTHROPIC_MODEL: QMODEL, ANTHROPIC_SMALL_FAST_MODEL: QMODEL, ANTHROPIC_DEFAULT_SONNET_MODEL: QMODEL, ANTHROPIC_DEFAULT_OPUS_MODEL: QMODEL, ANTHROPIC_DEFAULT_HAIKU_MODEL: QMODEL, CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1', DISABLE_AUTOUPDATER: '1', DISABLE_TELEMETRY: '1', CLAUDE_CODE_MAX_CONTEXT_TOKENS: '65536', CLAUDE_CODE_MAX_OUTPUT_TOKENS: '8192' }
  };
};
