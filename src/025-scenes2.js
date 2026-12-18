// 6. Конвейер: карточки запросов, инструментов, вызовов и файлов, между ними волоконные стволы
const CW = 384, CH = 190;
class Card {
  constructor(x, y) {
    this.cv = document.createElement('canvas'); this.cv.width = CW; this.cv.height = CH; this.x = this.cv.getContext('2d'); this.tex = new THREE.CanvasTexture(this.cv); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 8;
    this.m = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 2.1 * CH / CW), new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, opacity: .95 })); this.m.position.set(x, y, 0); this.home = this.m.position.clone(); this.m.visible = false; this.sig = ''; this.glow = 0; this.m.userData.card = this;
  }
  draw(d) { // d: {o, head, rows:[[к,з]], color, st, bars}
    this.o = d?.o; this.m.visible = !!d; if (!d) { this.sig = ''; return; } const sig = JSON.stringify([d.head, d.rows, d.st, d.color, d.bars]); if (sig === this.sig) return; if (this.key !== d.o.k + d.o.v) { this.key = d.o.k + d.o.v; this.glow = 1; this.m.position.z = 1.6; } this.sig = sig;
    const x = this.x, f = '"Cascadia Mono",Consolas,monospace', hot = d.st === 'run'; x.clearRect(0, 0, CW, CH); x.fillStyle = 'rgba(10,11,16,.94)'; x.fillRect(0, 0, CW, CH); x.fillStyle = d.color; x.globalAlpha = hot ? 1 : .55; x.fillRect(0, 0, CW, 34); x.globalAlpha = 1;
    x.strokeStyle = d.st === 'err' ? '#ff3b30' : hot ? d.color : '#ffffff2e'; x.lineWidth = hot || d.st === 'err' ? 5 : 2; x.strokeRect(1, 1, CW - 2, CH - 2); x.fillStyle = hot ? '#08080a' : '#fff'; x.font = `700 20px ${f}`; x.fillText(d.head.slice(0, 30), 12, 24); x.font = `17px ${f}`;
    d.rows.forEach(([a, b], i) => { const y = 60 + i * 25; x.fillStyle = '#8b8f9c'; x.fillText(a, 12, y); x.fillStyle = '#e9eaf0'; const n = Math.floor((CW - 30 - a.length * 10) / 10), t = String(b).slice(0, Math.max(4, n)); x.fillText(t, CW - 12 - x.measureText(t).width, y); });
    if (d.bars) { const mx = Math.max(1, ...d.bars), w = (CW - 24) / Math.max(14, d.bars.length); d.bars.forEach((v, i) => { const h = 3 + 34 * v / mx; x.fillStyle = d.color; x.globalAlpha = .35 + .65 * i / d.bars.length; x.fillRect(12 + i * w, CH - 10 - h, Math.max(2, w - 3), h); }); x.globalAlpha = 1; } this.tex.needsUpdate = true;
  }
}
const toolColor = n => '#' + new THREE.Color().setHSL((hash(n || '') % 1000) / 1000, .72, .6).getHexString();
const pipe = {
  name: 'КОНВЕЙЕР', tab: 'КОНВЕЙЕР', a: '#ff4fa0', b: '#8fb4ff', bg: '#07060c', g: new THREE.Group(), cards: [], hint: 'Колонки: запросы и ответы → инструменты → вызовы → файлы. По стволам бегут импульсы, карточку можно открыть',
  cx: i => -5.2 + i * 2.6, cy: r => 2.9 - r * 1.2, tx: i => -6.5 + i * 2.6,
  build() {
    drop(this.g); for (const c of this.cards) c.tex.dispose(); this.cards = []; const r = rng(21), L = new Lines(lineMat('#5a5f78', '#ffd7f0', .13));
    for (let i = 0; i < 5; i++) for (let j = 0; j < 6; j++) { const c = new Card(this.cx(i), this.cy(j) - .05); c.i = i; c.j = j; this.cards.push(c); this.g.add(c.m); }
    for (let i = 0; i < 6; i++) { // стволы: сверху расходятся веером, у карточек пучком
      const x = this.tx(i); for (let k = 0; k < 64; k++) { const s = gauss(r) * 1.3, w = () => x + gauss(r) * .07, z = gauss(r) * .12, p = new THREE.CatmullRomCurve3([[x + s, 6.8, z * 8], [x + s * .35, 4.6, z * 3], [w(), 3.4, z], [w(), 1.6, z], [w(), -.2, z], [w(), -2, z], [w(), -3.6, z], [x + s * .6, -5.6, z * 6]].map(q => new THREE.Vector3(...q))); L.curve(t => p.getPoint(t).toArray(), 46, r()); }
      for (let j = 0; j < 6; j++) for (let k = 0; k < 10; k++) for (const d of [-1, 1]) { if ((i === 0 && d < 0) || (i === 5 && d > 0)) continue; const y = this.cy(j), e = [x + d * .24, y + (r() - .5) * .8, .02]; L.curve(bez([x, y + gauss(r) * .9, 0], [x, y + gauss(r) * .3, .1], [x + d * .1, e[1], .05], e), 8, r()); }
    }
    this.lines = L.build(); this.g.add(this.lines); this.pts = points(1500 + 400); const P = this.pts.geometry.attributes; this.q = []; for (let n = 0; n < 1500; n++) { const x = this.tx(n % 6); P.position.setXYZ(n, x + gauss(r) * .12, 5 - r() * 9, gauss(r) * .1); P.tint.setXYZ(n, .75, .7, 1); P.size.setX(n, 1 + r() * 3); } this.refresh(true);
  },
  refresh() {
    const cs = S.calls, put = (i, list) => { for (let j = 0; j < 6; j++) this.cards[i * 6 + j].draw(list[j]); }, txt = S.ev.filter(e => e.k === 'prompt' || e.k === 'text').slice(-6).reverse();
    put(0, txt.map(e => ({ o: { k: 'ev', v: e.i }, head: e.k === 'prompt' ? 'ЗАПРОС' : 'ОТВЕТ CLAUDE', color: e.k === 'prompt' ? '#ffc45e' : '#9fb0ff', rows: [['', (e.x || '').slice(0, 34)], ['', (e.x || '').slice(34, 68)], ['время', clock(e.t)]] })));
    put(1, [...S.tools].sort((a, b) => b[1].n - a[1].n).slice(0, 6).map(([n, t]) => { const d = cs.filter(c => c.n === n && c.ms != null); return { o: { k: 'tool', v: n }, head: short(n), color: toolColor(n), st: cs.some(c => c.n === n && c.st === 'run') ? 'run' : '', rows: [['вызовов', t.n], ['ошибок', t.err], ['в среднем', d.length ? secs(d.reduce((a, c) => a + c.ms, 0) / d.length) : '—']], bars: d.slice(-22).map(c => Math.log1p(c.ms)) }; }));
    const card = c => ({ o: { k: 'call', v: c.id }, head: short(c.n), color: c.a ? '#' + agentColor(okey(c)).getHexString() : toolColor(c.n), st: c.st, rows: [['', (c.f ? base(c.f) : c.x || '').slice(0, 34)], ['состояние', { run: 'идёт…', ok: 'готово', err: 'ошибка' }[c.st]], ['время', c.ms != null ? secs(c.ms) : clock(c.t)], ...(c.a ? [['агент', ownName(owner(c.s, c.a))]] : [])] }), last = cs.slice(-12).reverse(); put(2, last.slice(0, 6).map(card)); put(3, last.slice(6).map(card));
    put(4, [...S.files].slice(-6).reverse().map(([f, i]) => ({ o: { k: 'file', v: f }, head: base(f), color: '#58e0c0', st: cs.some(c => c.f === f && c.st === 'run') ? 'run' : '', rows: [['последнее', i.tool], ['обращений', i.n], ['время', clock(i.t)]] })));
  },
  at(k, v) { return this.cards.find(c => c.m.visible && c.o?.k === k && c.o.v === v); },
  event(e) {
    this.refresh(); if (!e.n) return; const c = new THREE.Color(e.err ? '#ff3b30' : e.a ? agentColor(okey(e)) : toolColor(e.n)), y = this.at('call', e.id)?.home.y ?? 0; for (let i = 0; i < 70; i++) this.q.push({ i: e.k === 'tool' ? i % 4 : 3 + i % 3, y: e.k === 'tool' ? 5.5 + Math.random() : y, v: (e.k === 'tool' ? -1 : Math.random() < .5 ? -1 : 1) * (3 + Math.random() * 4), l: 1.6, c, o: gauss(Math.random) * .09 }); this.q = this.q.slice(-400);
    if (e.k === 'tool') this.hot = { id: e.id, x: verb(e).slice(0, 54), t: performance.now() };
  },
  update(dt, t) {
    tick(this.lines, t, .45); tick(this.pts, t); this.n = (this.n || 0) + 1; if (this.n % 25 === 0) this.refresh(); const P = this.pts.geometry.attributes; let n = 1500; this.q = this.q.filter(p => (p.l -= dt) > 0); for (const p of this.q) { p.y += p.v * dt; P.position.setXYZ(n, this.tx(p.i) + p.o + Math.sin(p.y * 2) * .05, p.y, .08); P.tint.setXYZ(n, p.c.r, p.c.g, p.c.b); P.heat.setX(n, .8); P.size.setX(n++, 7 * p.l); } this.pts.geometry.setDrawRange(0, n); for (const k of ['position', 'tint', 'heat', 'size']) P[k].needsUpdate = true;
    if (!this.lines.parent) return; if (!this.pts.parent) this.g.add(this.pts); for (const c of this.cards) { c.glow = Math.max(0, c.glow - dt * .8); c.m.position.z += (c.home.z - c.m.position.z) * Math.min(1, dt * 4); c.m.material.color.setScalar(.72 + c.glow * 1.1 + (c.o && this.hov === c ? .4 : 0)); }
    this.g.rotation.set(-.05, .16 + Math.sin(t * .09) * .1, -.03); look(Math.sin(t * .06) * .6, .2, 10.6, 0, -.1, 0);
  },
  anchor(e) { const c = (e.id && this.at('call', e.id)) || (e.f && this.at('file', e.f)) || (e.n && this.at('tool', e.n)); return c ? c.m.getWorldPosition(new THREE.Vector3()) : null; },
  source(e) { const c = !e.a && e.n && this.at('tool', e.n); return c ? c.m.getWorldPosition(new THREE.Vector3()) : null; },
  ray(r) { const h = r.intersectObjects(this.cards.filter(c => c.m.visible).map(c => c.m))[0]; this.hov = h?.object.userData.card; return this.hov?.o || null; },
  labels() { const c = this.hot && performance.now() - this.hot.t < 7000 && this.at('call', this.hot.id); return c ? [{ p: c.m.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(.7, .75, 0)), x: this.hot.x, hot: 1, o: c.o }] : []; },
  info: () => `КОНВЕЙЕР / ${S.calls.length} ВЫЗОВОВ · ${S.files.size} ФАЙЛОВ`
};

// 7. Железо: магнитное ядро, чем выше нагрузка, тем быстрее и ярче поток; вокруг приборы
const GA = [['cpu', -4.6, 1.9], ['gpu', 4.6, 1.9], ['ram', -5.2, 0], ['vram', 5.2, 0], ['ctemp', -4.6, -1.9], ['gpow', 4.6, -1.9], ['h5', -1.9, 3.5], ['d7', 1.9, 3.5]];
const iron = {
  name: 'ЯДРО КОМПЬЮТЕРА', tab: 'ЖЕЛЕЗО', a: '#e96bff', b: '#ff6f9d', bg: '#0a0410', g: new THREE.Group(), gs: [], hint: 'Скорость потока — нагрузка процессора, яркость — видеокарты. Столбики внизу — потоки процессора. Любой прибор можно открыть',
  build() {
    drop(this.g); this.gs = []; const r = rng(11), L = new Lines(lineMat('#a03bc8', '#ffe3ff', .12)); this.core = new THREE.Group(); this.g.add(this.core);
    for (let i = 0; i < 900; i++) { const R = 1.1 + Math.pow(r(), .7) * 2.6, ph = r() * 6.2832, w = gauss(r) * .05; L.curve(t => { const th = .06 + t * 3.02, q = R * Math.sin(th) ** 2, a = ph + Math.sin(th * 2) * .25 + w; return [q * Math.sin(th) * Math.cos(a), q * Math.cos(th) * .9, q * Math.sin(th) * Math.sin(a)]; }, 40, r()); }
    for (let i = 0; i < 120; i++) { const a = r() * 6.28, q = .05 + r() * .25; L.curve(t => [Math.cos(a + t * 5) * q * (1 + 3 * Math.abs(t - .5)), (t - .5) * 7, Math.sin(a + t * 5) * q * (1 + 3 * Math.abs(t - .5))], 36, r()); }
    this.lines = L.build(); this.core.add(this.lines); this.pts = points(2200); const P = this.pts.geometry.attributes; for (let i = 0; i < 2200; i++) { const R = 2 + r() * 2.4, a = r() * 6.28; P.position.setXYZ(i, Math.cos(a) * R, gauss(r) * .12, Math.sin(a) * R); P.tint.setXYZ(i, 1, .5 + r() * .4, 1); P.size.setX(i, 1 + r() * 3); } this.core.add(this.pts);
    const ln = (pts, c, o) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); return new THREE.Line(g, new THREE.LineBasicMaterial({ color: c, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false })); };
    for (const [k, x, y] of GA) { const G = new THREE.Group(), arc = R => { const p = []; for (let i = 0; i <= 90; i++) { const a = Math.PI * 1.25 - i / 90 * Math.PI * 1.5; p.push(Math.cos(a) * R, Math.sin(a) * R, 0); } return p; }; G.position.set(x, y, 0); G.add(ln(arc(.62), '#ffffff', .18), ln(arc(.74), '#ffffff', .1)); const bars = [.58, .6, .62, .64, .66].map(R => { const l = ln(arc(R), '#ffffff', .95); G.add(l); return l; }); this.g.add(G); this.gs.push({ k, G, bars, v: 0 }); }
    this.cores = []; const n = SYS.now?.cores?.length || 16; for (let i = 0; i < n; i++) { const a = i / n * 6.2832, m = new THREE.Mesh(new THREE.BoxGeometry(.2, 1, .2), new THREE.MeshBasicMaterial({ color: '#b04de0', transparent: true, opacity: .8, blending: THREE.AdditiveBlending, depthWrite: false })); m.position.set(Math.cos(a) * 3.1, -3.4, Math.sin(a) * 3.1); m.userData.i = i; this.g.add(m); this.cores.push(m); }
  },
  event() { }, anchor() { return ZERO; },
  update(dt, t) {
    const s = SYS.now, cpu = (s?.cpu || 0) / 100, gpu = (s?.gpu?.u || 0) / 100; this.ph = (this.ph || 0) + dt * (.5 + cpu * 5); const u = this.lines.material.uniforms; u.uT.value = this.ph; u.uE.value = .25 + cpu; u.uF.value = gpu * .45; tick(this.pts, t); this.core.rotation.y += dt * (.08 + cpu * .9); this.core.rotation.z = .28; look(Math.sin(t * .08) * 1.2, .9, 11.5, 0, 0, 0);
    const c = new THREE.Color(); for (const g of this.gs) { const m = MET[g.k], v = m && s ? m.pct(s) : null; g.v += ((v ?? 0) / 100 - g.v) * Math.min(1, dt * 4); c.setHSL(.36 - .36 * Math.min(1, g.v), 1, .58); for (const b of g.bars) { b.geometry.setDrawRange(0, Math.max(0, Math.round(g.v * 90) + 1)); b.material.color.copy(c); } g.G.quaternion.copy(cam.quaternion); }
    this.cores.forEach((m, i) => { const v = Math.max(.04, (s?.cores?.[i] || 0) / 100 * 2.2); m.scale.y += (v - m.scale.y) * Math.min(1, dt * 5); m.position.y = -3.7 + m.scale.y / 2; m.material.color.setHSL(.83 - .25 * Math.min(1, m.scale.y / 2.2), .9, .6); });
  },
  picks() { return this.gs.map(g => ({ p: g.G.getWorldPosition(new THREE.Vector3()), o: { k: 'met', v: g.k }, r: 2.6 })); }, ray(r) { return r.intersectObjects(this.cores)[0] ? { k: 'sys', v: 'sys' } : null; },
  labels() { const s = SYS.now; if (!s) return []; return [...this.gs.map(g => ({ p: g.G.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(-.35, -.1, 0)), x: MET[g.k].val(s) + '  ' + MET[g.k].t, o: { k: 'met', v: g.k } })), { p: new THREE.Vector3(-.4, -4.2, 3.1), x: `${s.cores.length} потоков процессора`, dim: 1, o: { k: 'sys', v: 'sys' } }]; },
  info: () => SYS.now ? `ЯДРО / ${SYS.now.cpuName} · ${SYS.now.gpu?.name || ''}` : 'ЯДРО / жду датчики…'
};
// показания датчиков: pct — шкала прибора, val — подпись, raw — число для графика
const SYS = { now: null, h: [] }, GB = n => (n / 1073741824).toFixed(1), mb = n => (n / 1048576).toFixed(n > 1e8 ? 0 : 1) + ' МБ/с', P100 = v => v == null ? '—' : Math.round(v) + ' %';
const dsum = (s, k) => (s.disks || []).reduce((a, d) => a + (d[k] || 0), 0), sysDisk = s => (s.disks || []).find(d => /C:/.test(d.l)), old = r => r && r.resetsAt * 1000 < Date.now() ? 0 : r?.usedPercentage;
const MET = {
  cpu: { t: 'Процессор', u: '%', max: 100, raw: s => s.cpu, val: s => P100(s.cpu) }, ram: { t: 'Оперативная память', u: 'ГБ', max: s => s.ramT / 1073741824, raw: s => s.ram / 1073741824, val: s => `${GB(s.ram)} / ${GB(s.ramT)} ГБ` },
  gpu: { t: 'Видеокарта', u: '%', max: 100, raw: s => s.gpu?.u, val: s => P100(s.gpu?.u) }, vram: { t: 'Видеопамять', u: 'ГБ', max: s => (s.gpu?.mt || 12288) / 1024, raw: s => s.gpu && s.gpu.mu / 1024, val: s => s.gpu ? `${(s.gpu.mu / 1024).toFixed(1)} / ${(s.gpu.mt / 1024).toFixed(1)} ГБ` : '—' },
  gtemp: { t: 'Температура видеокарты', u: '°C', max: 95, raw: s => s.gpu?.t, val: s => s.gpu ? s.gpu.t + ' °C' : '—' }, gpow: { t: 'Питание видеокарты', u: 'Вт', max: s => s.gpu?.pl || 350, raw: s => s.gpu?.p, val: s => s.gpu ? Math.round(s.gpu.p) + ' Вт' : '—' },
  ctemp: { t: 'Температура диска C:', u: '°C', max: 85, raw: s => sysDisk(s)?.t, val: s => sysDisk(s)?.t > 0 ? sysDisk(s).t + ' °C' : '—' }, dr: { t: 'Чтение с дисков', u: 'МБ/с', max: 0, raw: s => dsum(s, 'r') / 1048576, val: s => mb(dsum(s, 'r')) }, dw: { t: 'Запись на диски', u: 'МБ/с', max: 0, raw: s => dsum(s, 'w') / 1048576, val: s => mb(dsum(s, 'w')) },
  h5: { t: 'Лимит Claude, 5 часов', u: '%', max: 100, raw: s => old(s.limits?.h5), val: s => P100(old(s.limits?.h5)) }, d7: { t: 'Лимит Claude, неделя', u: '%', max: 100, raw: s => old(s.limits?.d7), val: s => P100(old(s.limits?.d7)) }
};
for (const m of Object.values(MET)) { m.top = s => typeof m.max === 'function' ? m.max(s) : m.max; m.pct = s => { const v = m.raw(s), t = m.top(s); return v == null ? null : t ? Math.min(100, v / t * 100) : Math.min(100, v / 5); }; }
