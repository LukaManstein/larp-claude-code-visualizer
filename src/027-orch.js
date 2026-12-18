// 9. Оркестр: главная задача сверху, под ней Claude-дирижёр, ниже исполнители (агенты, Qwen, свои инструменты), внизу их задачи. Стрелки бегут сверху вниз
let QLOG = [];
const orch = {
  name: 'ОРКЕСТР ЗАДАЧ', tab: 'ОРКЕСТР', a: '#ff3d7f', b: '#ffd0e0', bg: '#0b0408', g: new THREE.Group(), nodes: [], edges: [], need: 0, q: [],
  hint: 'Сверху главная задача, под ней Claude-дирижёр, ниже исполнители: агенты, Qwen и его собственные инструменты. По стрелкам бегут поручения',
  roots() { const p = S.ev.filter(e => e.k === 'prompt' && !e.a); return p.at(-1); },
  workers() {
    const W = [{ id: 'self', name: 'Claude сам', kind: 'self', calls: S.calls.filter(c => !c.a && !/^mcp__qwen__/.test(c.n) && !/^(Agent|Task)$/.test(c.n)) }];
    const qc = S.calls.filter(c => /^mcp__qwen__/.test(c.n)), ql = QLOG.filter(x => Date.now() - x.t < 864e5); if (qc.length || ql.length) W.push({ id: 'qwen', name: 'Qwen (локально)', kind: 'qwen', calls: qc, log: ql });
    for (const o of [...G.own.values()].filter(o => o.a && match(o)).sort((a, b) => b.last - a.last).slice(0, 6)) W.push({ id: o.k, name: ownName(o), kind: 'agent', o, calls: o.calls }); return W;
  },
  build() {
    drop(this.g); this.need = 0; this.nodes = []; this.edges = []; const r = rng(3), L = new Lines(lineMat('#8a1f45', '#ffe0ea', .2)), add = (p, o, size, col, x = {}) => { const n = { p: new THREE.Vector3(...p), o, size, col, ...x }; this.nodes.push(n); return n; };
    const rt = this.roots(), root = add([0, 3.4, 0], rt ? { k: 'ev', v: rt.i } : null, 30, [1, .85, .9], { root: 1, x: rt?.x }), boss = add([0, 2, 0], sel ? { k: 'own', v: sel + '|' } : null, 40, [1, .3, .55], { boss: 1 });
    const W = this.workers(), n = W.length, sx = Math.min(3.2, 10 / Math.max(1, n));
    const fib = (a, b, k, spread) => { for (let i = 0; i < k; i++) { const j = () => gauss(r) * spread; L.curve(bez(a.p.toArray(), [a.p.x + j(), a.p.y - .5, j()], [b.p.x + j(), b.p.y + .6, j()], b.p.toArray()), 20, r()); } this.edges.push([a, b]); };
    fib(root, boss, 18, .12);
    W.forEach((w, i) => {
      const x = (i - (n - 1) / 2) * sx, col = w.kind === 'qwen' ? [.3, .75, 1] : w.kind === 'self' ? [1, .5, .65] : agentColor(w.id).toArray(); const wn = add([x, .4, 0], w.kind === 'agent' ? { k: 'own', v: w.id } : w.kind === 'qwen' ? { k: 'qwen', v: 'qwen' } : sel ? { k: 'own', v: sel + '|' } : null, 24, col, { w }); fib(boss, wn, 22, .18);
      const leaves = [...w.calls.slice(-24).map(c => ({ o: { k: 'call', v: c.id }, c })), ...(w.log || []).slice(-12).map(q => ({ o: { k: 'qtask', v: q.t }, q }))].slice(-28), cols = Math.max(3, Math.ceil(Math.sqrt(leaves.length * 1.6)));
      leaves.forEach((l, j) => { const cx = x + ((j % cols) - (cols - 1) / 2) * Math.min(.34, sx / cols), y = -1.3 - Math.floor(j / cols) * .42, st = l.c ? l.c.st : l.q.err ? 'err' : 'ok', c = st === 'run' ? [1, 1, 1] : st === 'err' ? [1, .1, .1] : col; const ln = add([cx, y, (r() - .5) * .3], l.o, 9, c, { c: l.c, q: l.q }); fib(wn, ln, 3, .05); });
    });
    const D = 1200, pts = this.pts = points(this.nodes.length + D + 600), P = pts.geometry.attributes; this.nodes.forEach((q, i) => { q.i = i; P.position.setXYZ(i, q.p.x, q.p.y, q.p.z); P.tint.setXYZ(i, ...q.col); P.size.setX(i, q.size); });
    this.base = this.nodes.length + D; for (let i = 0; i < D; i++) { const k = this.nodes.length + i; P.position.setXYZ(k, gauss(r) * 7, gauss(r) * 3.5, gauss(r) * 3 - 2); P.tint.setXYZ(k, .7, .2, .35); P.size.setX(k, .8 + r() * 2); }
    this.lines = L.build(); this.g.add(this.lines, pts); this.sig = this.key();
  },
  key() { return [sel, S.calls.length, QLOG.length, [...G.own.keys()].length, this.roots()?.i].join(); },
  event(e) { if (e.k === 'tool' || e.k === 'result' || e.k === 'prompt') this.need = 1; if (e.k === 'tool') this.hot = { id: e.id, x: verb(e).slice(0, 52), t: performance.now() }; },
  update(dt, t) {
    if ((this.need && performance.now() - (this.at || 0) > 300) || (this.n = (this.n || 0) + 1) % 90 === 0 && this.key() !== this.sig) { this.at = performance.now(); this.build(); }
    const P = this.pts.geometry.attributes; for (const q of this.nodes) P.heat.array[q.i] = q.c?.st === 'run' ? 1 + .6 * Math.sin(t * 9) : q.boss ? .4 + .3 * Math.sin(t * 4) : q.root ? .3 : q.w && q.w.calls.some(c => c.st === 'run') ? .8 : 0; P.heat.needsUpdate = true;
    // стрелки-импульсы: по каждой связи сверху вниз, к работающим чаще
    if (Math.random() < dt * (6 + S.energy * 14)) { const e = this.edges[Math.floor(Math.random() * this.edges.length)]; if (e) this.q.push({ a: e[0].p, b: e[1].p, k: 0, c: new THREE.Color(...e[1].col) }); }
    for (const e of this.edges) if (e[1].c?.st === 'run' && Math.random() < dt * 8) this.q.push({ a: e[0].p, b: e[1].p, k: 0, c: WHITE });
    let n = this.base; this.q = this.q.filter(p => (p.k += dt * 1.1) < 1).slice(-600); for (const p of this.q) { const s = 1 - p.k, m = p.a.clone().lerp(p.b, p.k); m.y += Math.sin(p.k * Math.PI) * .25 * (p.a.y - p.b.y > 1 ? 1 : .3); P.position.setXYZ(n, m.x, m.y, m.z); P.tint.setXYZ(n, p.c.r, p.c.g, p.c.b); P.heat.setX(n, 1); P.size.setX(n++, 4 + 6 * Math.sin(p.k * Math.PI)); void s; }
    this.pts.geometry.setDrawRange(0, n); for (const k of ['position', 'tint', 'size', 'heat']) P[k].needsUpdate = true;
    tick(this.lines, t, .5); tick(this.pts, t); this.g.rotation.y = Math.sin(t * .1) * .25; look(Math.sin(t * .06) * .8, .6, 10.5, 0, .3, 0);
  },
  w(q) { return this.g.localToWorld(q.p.clone()); },
  anchor(e) { const q = this.nodes.find(q => q.c?.id === e.id) || this.nodes.find(q => q.w?.id === (e.a ? okey(e) : /^mcp__qwen__/.test(e.n || '') ? 'qwen' : 'self')); return q ? this.w(q) : null; },
  source() { const b = this.nodes.find(q => q.boss); return b ? this.w(b) : null; },
  picks() { return this.nodes.filter(q => q.o).map(q => ({ p: this.w(q), o: q.o, r: q.size > 20 ? 2.2 : 1 })); },
  labels() {
    const r = [], root = this.nodes.find(q => q.root), boss = this.nodes.find(q => q.boss), h = this.hot && performance.now() - this.hot.t < 8000 && this.nodes.find(q => q.c?.id === this.hot.id);
    if (h) r.push({ p: this.w(h), x: '▶ СЕЙЧАС: ' + this.hot.x, hot: 1, o: h.o });
    if (root) r.push({ p: this.w(root).add(new THREE.Vector3(0, .25, 0)), x: '★ ГЛАВНАЯ ЗАДАЧА ▼ ' + (root.x || 'ждёт запроса').slice(0, 60), c: new THREE.Color('#ffd36b'), o: root.o, tag: 1 });
    if (boss) r.push({ p: this.w(boss), x: '◆ CLAUDE — ДИРИЖЁР · ' + (S.model || '').replace(/^claude-/, ''), c: new THREE.Color('#ff3d7f'), o: boss.o, tag: 1 });
    for (const q of this.nodes) if (q.w) r.push({ p: this.w(q).add(new THREE.Vector3(0, .28, 0)), x: `▼ ${q.w.name.slice(0, 30)} · ${q.w.calls.length + (q.w.log?.length || 0)}`, c: new THREE.Color(...q.col), o: q.o }); return r;
  },
  info() { const W = this.workers(), q = QLOG.filter(x => Date.now() - x.t < 864e5); return `ОРКЕСТР / ИСПОЛНИТЕЛЕЙ ${W.length} · ПОРУЧЕНИЙ QWEN ЗА СУТКИ ${q.length} · ${fmt(q.reduce((a, x) => a + (x.out || 0), 0))} ТОК. ОТВЕТА БЕЗ CLAUDE`; }
};
