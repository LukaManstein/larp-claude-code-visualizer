// 8. Экосистема: ядро Claude, вокруг инструменты, навыки, плагины со своими навыками, агенты, MCP-серверы и кольцо хуков
let INV = null;
const ECOC = { core: '#ffffff', tool: '#9fb0ff', skill: '#ffc45e', plugin: '#ff6fb5', pskill: '#ffa3d6', mcp: '#4ff0ff', agent: '#8dff9b', hook: '#c58bff' };
const ECON = { core: 'Ядро', tool: 'Инструмент', skill: 'Навык', plugin: 'Плагин', pskill: 'Навык плагина', mcp: 'MCP-сервер', agent: 'Тип агента', hook: 'Хук' };
const ecos = {
  name: 'ЭКОСИСТЕМА', tab: 'НАВЫКИ', a: '#c58bff', b: '#4ff0ff', bg: '#05040b', g: new THREE.Group(), nodes: [], map: new Map(), uses: new Map(), sig: '',
  hint: 'В центре Claude. Кольца: инструменты, навыки, плагины с их навыками, агенты, MCP-серверы, снаружи хуки. Вызов зажигает узел',
  gather() { // что есть на компьютере плюс то, что уже встречалось в журнале
    const N = [], add = (id, kind, name, x = {}) => { if (!N.some(n => n.id === id)) N.push({ id, kind, name, ...x }); };
    add('core', 'core', 'CLAUDE'); for (const [n] of [...S.tools].sort((a, b) => b[1].n - a[1].n).slice(0, 18)) if (!/^mcp__|^(Skill|Agent|Task)$/.test(n)) add('tool:' + n, 'tool', n);
    for (const p of INV?.plugins || []) { add('pl:' + p.n, 'plugin', p.n, { pl: p }); for (const s of p.skills) add('sk:' + p.n + ':' + s.n, 'pskill', s.n, { par: 'pl:' + p.n, s }); }
    for (const s of INV?.skills || []) add('sk:' + s.n, 'skill', s.n, { s }); for (const m of INV?.mcp || []) add('mcp:' + m, 'mcp', m); for (const a of INV?.agents || []) add('ag:' + a.n, 'agent', a.n, { s: a });
    for (const c of S.calls) { const id = this.idOf(c); if (id && !N.some(n => n.id === id)) { const [k, ...r] = id.split(':'); add(id, { sk: 'skill', mcp: 'mcp', ag: 'agent' }[k] || 'tool', r.join(':')); } }
    for (const h of new Set([...(INV?.hooks || []), ...(INV?.plugins || []).flatMap(p => p.hooks)])) add('hook:' + h, 'hook', h); return N;
  },
  idOf(e) {
    if (e.n === 'Skill' && (e.sk || e.x)) { const s = e.sk || e.x, [a, b] = s.includes(':') ? s.split(':') : [null, s]; return a && INV?.plugins?.some(p => p.n === a) ? `sk:${a}:${b}` : 'sk:' + s; }
    if (/^mcp__/.test(e.n || '')) return 'mcp:' + e.n.split('__')[1]; if (/^(Agent|Task)$/.test(e.n)) return 'ag:' + (e.ag || 'general-purpose'); return e.n ? 'tool:' + e.n : null;
  },
  build() {
    drop(this.g); this.need = 0; const N = this.nodes = this.gather(); this.sig = N.length + '|' + JSON.stringify(INV || 0).length; this.map.clear(); this.uses.clear(); for (const c of S.calls) { const id = this.idOf(c); if (id) this.uses.set(id, (this.uses.get(id) || 0) + 1); } const r = rng(8), L = new Lines(lineMat('#5b3f9a', '#f2e6ff', .2)), V3 = (x, y, z) => new THREE.Vector3(x, y, z);
    const ring = (kind, R, y, tilt) => { const L2 = N.filter(n => n.kind === kind); L2.forEach((n, i) => { const a = i / L2.length * 6.2832 + R; n.p = V3(Math.cos(a) * R, y + Math.sin(a * 2 + R) * tilt, Math.sin(a) * R); }); };
    N[0].p = V3(0, 0, 0); ring('tool', 1.7, 0, .15); ring('skill', 2.9, 1.3, .3); ring('agent', 3.1, -1.5, .25); ring('plugin', 4.4, .3, .5); ring('mcp', 5.6, -.6, .4); ring('hook', 6.6, 0, 0);
    for (const n of N.filter(n => n.kind === 'pskill')) { const p = this.byId(N, n.par), sib = N.filter(q => q.par === n.par), i = sib.indexOf(n), a = i / sib.length * 6.2832; n.p = p.p.clone().add(V3(Math.cos(a) * .95, Math.sin(a * 1.7) * .5 + .2, Math.sin(a) * .95)); }
    for (const n of N) { this.map.set(n.id, n); if (n.kind === 'core' || n.kind === 'hook') continue; const from = n.par ? this.byId(N, n.par).p : N[0].p, k = { plugin: 26, mcp: 14, skill: 10, agent: 10, tool: 6, pskill: 4 }[n.kind]; for (let i = 0; i < k; i++) { const j = () => gauss(r) * .12, m = from.clone().lerp(n.p, .5); m.y += (n.par ? .3 : 1.1) * (r() - .3); L.curve(bez(from.toArray(), [m.x + j(), m.y + j(), m.z + j()], [n.p.x + j() * 2, n.p.y + j() * 2 + .3, n.p.z + j() * 2], n.p.toArray()), 18, r()); } }
    const hk = N.filter(n => n.kind === 'hook'); for (let i = 0; i < 3; i++) L.curve(t => [Math.cos(t * 6.2832) * (6.6 + i * .06), Math.sin(t * 37) * .03, Math.sin(t * 6.2832) * (6.6 + i * .06)], 160, i / 3);
    this.lines = L.build(); const D = 1600, pts = this.pts = points(N.length + D), P = pts.geometry.attributes;
    N.forEach((n, i) => { n.i = i; const c = new THREE.Color(ECOC[n.kind]); P.position.setXYZ(i, n.p.x, n.p.y, n.p.z); P.tint.setXYZ(i, c.r, c.g, c.b); P.size.setX(i, { core: 60, plugin: 30, mcp: 22, skill: 16, agent: 16, tool: 10, pskill: 9, hook: 12 }[n.kind] * (n.pl?.on === false ? .5 : 1)); });
    for (let i = 0; i < D; i++) { const k = N.length + i, a = r() * 6.28, q = 1 + Math.pow(r(), .6) * 7; P.position.setXYZ(k, Math.cos(a) * q, gauss(r) * .5 * (1 + q * .15), Math.sin(a) * q); P.tint.setXYZ(k, .55, .45, 1); P.size.setX(k, .8 + r() * 2.2); } this.g.add(this.lines, pts); this.g.rotation.x = .18;
  },
  byId: (N, id) => N.find(n => n.id === id),
  hit(id, k = 1.6) { const n = this.map.get(id); if (!n) return; n.h = Math.max(n.h || 0, k); if (n.par) this.hit(n.par, k * .7); },
  event(e) {
    if (e.k === 'tool') { const id = this.idOf(e); if (id && !this.map.has(id)) this.need = 1; if (id) { this.uses.set(id, (this.uses.get(id) || 0) + 1); this.hit(id); this.hot = { id, x: verb(e).slice(0, 50), t: performance.now() }; } this.hit('hook:PreToolUse', 1); if (/^(Agent|Task)$/.test(e.n)) this.hit('hook:SubagentStart'); }
    else if (e.k === 'result') { this.hit(e.err ? 'hook:PostToolUseFailure' : 'hook:PostToolUse', 1); const c = G.calls.get(e.id); if (c) this.hit(this.idOf(c), .8); }
    else if (e.k === 'prompt') { this.hit('hook:UserPromptSubmit'); this.hit('core', 2); } else if (e.k === 'text') { this.hit('hook:Stop', 1); this.hit('core', 1.2); }
  },
  update(dt, t) {
    if (this.need || (this.n = (this.n || 0) + 1) % 120 === 0 && this.gather().length + '|' + JSON.stringify(INV || 0).length !== this.sig) this.build();
    const P = this.pts.geometry.attributes; for (const n of this.nodes) { n.h = Math.max(0, (n.h || 0) - dt * .7); P.heat.array[n.i] = n.h + (n.kind === 'core' ? .35 + .25 * Math.sin(t * 3) : 0); } P.heat.needsUpdate = true;
    tick(this.lines, t, .6); tick(this.pts, t); this.g.rotation.y += dt * (.04 + S.energy * .04); look(Math.sin(t * .05) * 1.5, 4.6 + Math.sin(t * .08), 12.5, 0, -.3, 0);
  },
  w(n) { return this.g.localToWorld(n.p.clone()); },
  anchor(e) { const n = this.map.get(this.idOf(e) || ''); return n ? this.w(n) : null; }, source() { return ZERO; },
  picks() { return this.nodes.map(n => ({ p: this.w(n), o: { k: 'eco', v: n.id }, r: n.kind === 'plugin' || n.kind === 'core' ? 2.2 : 1.2 })); },
  labels() {
    const r = [], h = this.hot && performance.now() - this.hot.t < 7000 && this.map.get(this.hot.id); if (h) r.push({ p: this.w(h), x: this.hot.x, hot: 1, o: { k: 'eco', v: h.id } });
    for (const n of this.nodes) if (n.kind !== 'pskill' || n.h > .2 || this.uses.get(n.id)) r.push({ p: this.w(n), x: (n.kind === 'plugin' ? '◆ ' : n.kind === 'hook' ? '⚑ ' : '') + n.name + (this.uses.get(n.id) ? ' ×' + this.uses.get(n.id) : ''), c: new THREE.Color(ECOC[n.kind]), dim: !(n.h > .1) && !this.uses.get(n.id) && n.kind !== 'plugin' && n.kind !== 'core', o: { k: 'eco', v: n.id } }); return r;
  },
  info() { const c = k => this.nodes.filter(n => n.kind === k).length; return `ЭКОСИСТЕМА / ПЛАГИНОВ ${c('plugin')} · НАВЫКОВ ${c('skill') + c('pskill')} · MCP ${c('mcp')} · ХУКОВ ${c('hook')}`; }
};
