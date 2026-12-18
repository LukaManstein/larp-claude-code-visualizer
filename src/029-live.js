// ---------- «ЖИВАЯ»: сцена из слоёв, каждые ~30 с новое сочетание; слой данных Claude — всегда ----------
const LV = { add: THREE.AdditiveBlending };
const lvCol = (i, l = .6) => { const h = {}; let c0 = '#ff3d8b'; try { c0 = palA(); } catch { } new THREE.Color(c0).getHSL(h); /* palA объявлена позже */ return new THREE.Color().setHSL((h.h + [0, -.02, .02, 0, .012][i % 5] + 1) % 1, [.85, .7, .9, .35, .6][i % 5], [l, l - .12, l + .1, l + .22, l - .05][i % 5]); }; // один оттенок палитры, разная насыщенность и яркость
const LV_DOT = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, '#fff'); g.addColorStop(.35, '#ffffffaa'); g.addColorStop(1, '#fff0'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
const lvMat = (i, o = .8, pts = 0, size = .06) => pts ? new THREE.PointsMaterial({ color: lvCol(i), size, map: LV_DOT, transparent: true, opacity: o, blending: LV.add, depthWrite: false, sizeAttenuation: true }) : new THREE.LineBasicMaterial({ color: lvCol(i), transparent: true, opacity: o, blending: LV.add, depthWrite: false });
const lvBand = k => typeof AU === 'undefined' ? 0 : AU[k] || 0, lvSp = u => { if (typeof AU === 'undefined') return 0; const s = AU.sp, x = Math.min(s.length - 1.001, Math.max(0, u * (s.length - 1))), a = Math.floor(x); return s[a] * (a + 1 - x) + s[a + 1] * (x - a); };
const lvOn = () => typeof playing === 'function' && playing();
// слои: каждый — build(g) и update(dt, t, lv, a), где lv — уровень назначенной полосы, a — видимость 0..1
const LAYERS = {
  flow: { t: 'ПОТОК', build(g) { const n = 4200, p = new Float32Array(n * 3); for (let i = 0; i < n * 3; i++) p[i] = (Math.random() - .5) * 16; const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(p, 3)); this.o = new THREE.Points(geo, lvMat(1, .7, 1, .05)); g.add(this.o); },
    update(dt, t, lv, a) { const P = this.o.geometry.attributes.position, p = P.array, sp = (.4 + lv * 2.4) * dt; for (let i = 0; i < p.length; i += 3) { const x = p[i], y = p[i + 1], z = p[i + 2]; p[i] += Math.sin(y * .35 + t * .4) * sp * 1.4; p[i + 1] += Math.cos(x * .33 + z * .2 - t * .3) * sp; p[i + 2] += Math.sin((x - y) * .25 + t * .2) * sp; for (let k = 0; k < 3; k++) if (Math.abs(p[i + k]) > 8) p[i + k] *= -.98; } P.needsUpdate = true; this.o.material.opacity = .65 * a; this.o.material.size = .04 + lv * .07; } },
  ring: { t: 'КОЛЬЦО', build(g) { this.n = 180; const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.n * 6), 3)); this.o = new THREE.LineSegments(geo, lvMat(0, .9)); g.add(this.o); this.r = 0; },
    update(dt, t, lv, a) { const p = this.o.geometry.attributes.position.array, R = 3 + lv * 1.2; this.r += dt * (.05 + lv * .3); for (let i = 0; i < this.n; i++) { const u = i / this.n, ang = u * Math.PI * 2 + this.r, v = lvSp(Math.abs(u * 2 - 1)), L = R + .2 + v * 2.6, c = Math.cos(ang), s = Math.sin(ang); p.set([c * R, s * R, 0, c * L, s * L, 0], i * 6); } this.o.geometry.attributes.position.needsUpdate = true; this.o.material.opacity = .85 * a; } },
  wave: { t: 'ВОЛНЫ', build(g) { this.R = 34; this.C = 110; this.h = []; this.rows = []; this.acc = 0; for (let r = 0; r < this.R; r++) { const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.C * 3), 3)); const l = new THREE.Line(geo, lvMat(r % 3 ? 0 : 2, .6)); this.rows.push(l); g.add(l); this.h.push(new Float32Array(this.C)); } },
    update(dt, t, lv, a) { this.acc += dt; if (this.acc > 1 / 18) { this.acc = 0; const row = this.h.pop(); for (let c = 0; c < this.C; c++) { const u = c / (this.C - 1), w = Math.exp(-((u - .5) ** 2) / .03); row[c] = (lvSp(Math.abs(u - .5) * 2) * .9 + lv * .5) * w * (1.4 + Math.random() * .3); } this.h.unshift(row); }
      this.rows.forEach((l, r) => { const p = l.geometry.attributes.position.array, z = 4 - r * .42, hr = this.h[r]; for (let c = 0; c < this.C; c++) p.set([(c / (this.C - 1) - .5) * 12, -3.2 + hr[c] * 2.4 + r * .06, z], c * 3); l.geometry.attributes.position.needsUpdate = true; l.material.opacity = a * (.75 - r / this.R * .6); }); } },
  tunnel: { t: 'ТОННЕЛЬ', build(g) { this.rs = []; for (let i = 0; i < 22; i++) { const pts = []; for (let k = 0; k <= 64; k++) { const q = k / 64 * Math.PI * 2; pts.push(new THREE.Vector3(Math.cos(q), Math.sin(q), 0)); } const l = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), lvMat(i % 2 ? 3 : 0, .6)); l.position.z = -i * 1.2; this.rs.push(l); g.add(l); } },
    update(dt, t, lv, a) { const sp = (typeof BEAT !== 'undefined' && BEAT.bpm ? BEAT.bpm / 60 : 1.6) * 1.2 * (.5 + lv); this.rs.forEach((l, i) => { l.position.z += sp * dt; if (l.position.z > 6) l.position.z -= 26.4; const s = 4.5 + Math.sin(l.position.z * .4 + t) * .5 + lv * 1.5; l.scale.set(s, s * .62, 1); l.rotation.z = t * .1 + i * .08; l.material.opacity = a * Math.max(0, Math.min(1, (6 - l.position.z) / 6)) * Math.max(0, Math.min(1, (l.position.z + 26) / 8)) * .6; }); } },
  ribbon: { t: 'ЛЕНТЫ', build(g) { this.ls = []; for (let i = 0; i < 5; i++) { const n = 220, geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); const l = new THREE.Line(geo, lvMat(i, .8)); l.userData = { n, f: [1 + i * .37, 1.6 + i * .23, .7 + i * .19], ph: i * 1.3, fill: 0 }; this.ls.push(l); g.add(l); } },
    update(dt, t, lv, a) { for (const l of this.ls) { const d = l.userData, p = l.geometry.attributes.position.array, A = 3 + lv * 2.2, tt = t * .6 + d.ph, hx = Math.sin(tt * d.f[0]) * A, hy = Math.sin(tt * d.f[1] + 1) * A * .6, hz = Math.cos(tt * d.f[2]) * A * .5; p.copyWithin(3, 0, (d.n - 1) * 3); p[0] = hx; p[1] = hy; p[2] = hz; if (d.fill < d.n) { for (let k = 1; k < d.n; k++) p.set([hx, hy, hz], k * 3); d.fill = d.n; } l.geometry.attributes.position.needsUpdate = true; l.material.opacity = .8 * a; } } },
};
const live = {
  name: 'ЖИВАЯ СЦЕНА', tab: 'ЖИВАЯ', selfPal: 1, a: '#ff3d8b', b: '#ff9ec4', bg: '#030205', g: new THREE.Group(), hint: 'Слои меняются каждые ~30 секунд и подстраиваются под музыку. Узлы — инструменты и файлы Claude, молния — вызов',
  build() {
    drop(this.g); this.L = {}; for (const k in LAYERS) { const gg = new THREE.Group(); this.g.add(gg); const o = Object.create(LAYERS[k]); o.g = gg; o.build(gg); o.a = 0; o.on = 0; o.band = 'b'; this.L[k] = o; }
    this.data = new THREE.Group(); this.g.add(this.data); this.nodes = []; this.arcs = []; this.ph = -1; this.next = 0; this.sig = ''; this.pick(); this.dataBuild();
  },
  pick() { // новая партитура: 2 слоя из 5, у каждого своя полоса; иногда 3
    const ks = Object.keys(LAYERS).sort(() => Math.random() - .5), n = Math.random() < .3 ? 3 : 2, bands = ['b', 'mi', 'hi', 'lm'].sort(() => Math.random() - .5);
    for (const k in this.L) this.L[k].on = 0; ks.slice(0, n).forEach((k, i) => { this.L[k].on = 1; this.L[k].band = bands[i]; }); this.cur = ks.slice(0, n).map(k => LAYERS[k].t + ' · ' + { b: 'бас', mi: 'середина', hi: 'верха', lm: 'низ' }[this.L[k].band]).join('  +  ');
    this.recolor();
  },
  recolor() { if (!this.L) return; for (const k in this.L) this.L[k].g.traverse(o => { if (o.material?.color) o.material.color.copy(lvCol(Math.floor(Math.random() * 5))); }); for (const n of this.nodes || []) n.m.material.color.copy(lvCol(n.o.k === 'tool' ? 0 : 2)); }, // один оттенок палитры
  dataBuild() { // узлы: инструменты на внутренней орбите, файлы на внешней
    drop(this.data); this.nodes = []; const tools = [...S.tools].sort((a, b) => b[1].n - a[1].n).slice(0, 12), files = [...S.files].slice(-10);
    const add = (name, i, n, R, tilt, o, big) => { const ang = i / n * Math.PI * 2, p = new THREE.Vector3(Math.cos(ang) * R, Math.sin(ang) * R * Math.cos(tilt), Math.sin(ang) * R * Math.sin(tilt)); const m = new THREE.Points(new THREE.BufferGeometry().setFromPoints([p]), lvMat(big ? 0 : 2, .95, 1, big ? .28 : .18)); m.userData.noDir = 1; this.data.add(m); this.nodes.push({ name, p, m, o, hit: 0 }); };
    tools.forEach(([n, v], i) => add(n, i, tools.length, 5.2, .9, { k: 'tool', v: n }, 1)); files.forEach(([f], i) => add(base(f), i, files.length, 7, .5, { k: 'file', v: f }, 0));
    this.sig = tools.map(t => t[0]).join() + files.map(f => f[0]).join();
  },
  event(e) { if (e.k !== 'tool') return; const nd = this.nodes.find(q => q.name === e.n) || this.nodes.find(q => e.f && q.name === base(e.f)); if (!nd) return; nd.hit = 1; // молния из центра в узел
    const pts = [], N = 14; for (let i = 0; i <= N; i++) { const u = i / N, q = nd.p.clone().multiplyScalar(u); if (i && i < N) q.add(new THREE.Vector3((Math.random() - .5) * .7, (Math.random() - .5) * .7, (Math.random() - .5) * .7)); pts.push(q); }
    const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), lvMat(3, 1)); l.userData.noDir = 1; this.data.add(l); this.arcs.push({ l, t: 0 }); },
  anchor() { return ZERO; },
  update(dt, t) {
    const now = performance.now(), on = lvOn(), ph = on && typeof BEAT !== 'undefined' ? Math.floor(BEAT.n / 64) : Math.floor(now / 30000);
    if (ph !== this.ph) { if (this.ph !== -1) this.pick(); this.ph = ph; }
    for (const k in this.L) { const o = this.L[k]; o.a += (o.on - o.a) * Math.min(1, dt * .5); o.g.visible = o.a > .01; if (o.g.visible) o.update(dt, t, on ? lvBand(o.band) : .15 + Math.sin(t * .5) * .05, o.a); }
    if (frameN % 60 === 0) { const sg = [...S.tools].sort((a, b) => b[1].n - a[1].n).slice(0, 12).map(x => x[0]).join() + [...S.files].slice(-10).map(f => f[0]).join(); if (sg !== this.sig) this.dataBuild(); }
    const p = typeof BEAT !== 'undefined' ? BEAT.pulse : 0; this.data.rotation.y += dt * .04; this.data.rotation.x = Math.sin(t * .1) * .15;
    for (const n of this.nodes) { n.hit = Math.max(0, n.hit - dt * 1.2); n.m.material.size = (n.o.k === 'tool' ? .28 : .18) * (1 + n.hit * 1.8 + (on ? p * .25 : 0)); n.m.material.opacity = .55 + n.hit * .45; }
    this.arcs = this.arcs.filter(a => { a.t += dt; a.l.material.opacity = Math.max(0, 1 - a.t / .7); if (a.t > .7) { this.data.remove(a.l); a.l.geometry.dispose(); return false; } return true; });
  },
  picks() { return this.nodes.map(n => ({ p: this.data.localToWorld(n.p.clone()), o: n.o, r: .8 })); }, ray() { return null; },
  labels() { return this.nodes.slice(0, 16).map(n => ({ p: this.data.localToWorld(n.p.clone()).add(new THREE.Vector3(0, .35, 0)), x: n.name.slice(0, 22), o: n.o, dim: n.hit < .1 ? 1 : 0 })); },
  info() { return `ЖИВАЯ / ${this.cur || ''}`; }
};
