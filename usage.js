'use strict';
// Отдельный поток: считает токены по моделям за 8 дней из журналов Claude Code.
const { parentPort, workerData } = require('worker_threads'), fs = require('fs'), path = require('path');
const DAY = 864e5, off = new Map(), seen = new Map();
function walk(d, n, out) { let es; try { es = fs.readdirSync(d, { withFileTypes: true }); } catch { return; } for (const e of es) { const f = path.join(d, e.name); if (e.isDirectory()) { if (n < 6) walk(f, n + 1, out); } else if (e.name.endsWith('.jsonl')) try { const s = fs.statSync(f); if (Date.now() - s.mtimeMs < 8 * DAY) out.push([f, s.size]); } catch { } } }
function eat(l) {
  if (!l.includes('"usage"') || !l.includes('"assistant"')) return; let o; try { o = JSON.parse(l); } catch { return; } const m = o.message, u = m?.usage; if (o.type !== 'assistant' || !u || !m.id || !m.model || m.model[0] === '<') return; const t = Date.parse(o.timestamp); if (!t) return;
  const d = new Date(t); seen.set(m.id, { t, d: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, m: m.model, o: u.output_tokens || 0, i: u.input_tokens || 0, r: u.cache_read_input_tokens || 0, w: u.cache_creation_input_tokens || 0 });
}
function run() {
  const fl = []; walk(workerData.root, 0, fl);
  for (const [f, size] of fl) {
    let p = off.get(f) || 0; if (p > size) p = 0; if (p === size) continue; let fd; try { fd = fs.openSync(f, 'r'); } catch { continue; }
    try { let step = 8 << 20; while (p < size) { const b = Buffer.alloc(Math.min(step, size - p)), n = fs.readSync(fd, b, 0, b.length, p); if (!n) break; const e = b.lastIndexOf(10, n - 1); if (e < 0) { if (p + n >= size) break; step *= 2; continue; } for (const l of b.toString('utf8', 0, e).split('\n')) eat(l); p += e + 1; } } catch { } finally { fs.closeSync(fd); } off.set(f, p);
  }
  const r = {}; for (const [id, x] of seen) { if (Date.now() - x.t > 8 * DAY) { seen.delete(id); continue; } const k = (r[x.m] ||= {}), q = (k[x.d] ||= { n: 0, o: 0, i: 0, r: 0, w: 0 }); q.n++; q.o += x.o; q.i += x.i; q.r += x.r; q.w += x.w; } parentPort.postMessage(r);
}
run(); setInterval(run, 20000);
