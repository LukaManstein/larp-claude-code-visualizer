// ---------- рендер ----------
const renderer = new THREE.WebGLRenderer({ canvas: $('gl'), antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(1); renderer.toneMapping = THREE.ACESFilmicToneMapping;
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(50, 1, .1, 200);
const composer = new EffectComposer(renderer); composer.addPass(new RenderPass(scene, cam));
const bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), .8, .35, .42); composer.addPass(bloom); composer.addPass(new OutputPass());

const pointMat = () => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uT: { value: 0 }, uS: { value: 600 }, uE: { value: 0 } },
  vertexShader: `attribute float size;attribute vec3 tint;attribute float heat;varying vec3 vC;varying float vH;uniform float uT,uS,uE;
  void main(){vec3 p=position;float n=fract(sin(dot(position.xy,vec2(12.9,78.2)))*43758.5);p+=.04*vec3(sin(uT*.6+n*40.),cos(uT*.5+n*30.),sin(uT*.4+n*20.));
  vec4 m=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*m;gl_PointSize=clamp(size*(1.+heat*2.)*uS/-m.z*.01,1.,70.);vC=tint*(1.+heat*3.);vH=.55+.25*sin(uT*2.+n*60.)+heat+uE*.15;}`,
  fragmentShader: `varying vec3 vC;varying float vH;void main(){float d=length(gl_PointCoord-.5)*2.;float a=pow(max(0.,1.-d),1.8);gl_FragColor=vec4(vC*vH,a);}`
});
// линии: u — место на линии, seed — фаза бегущего импульса
const lineMat = (color, hot, alpha) => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  uniforms: { uT: { value: 0 }, uE: { value: 0 }, uF: { value: 0 }, uA: { value: alpha }, uC: { value: new THREE.Color(color) }, uH: { value: new THREE.Color(hot) } },
  vertexShader: `attribute float u;attribute float seed;varying float vU,vS;void main(){vU=u;vS=seed;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader: `varying float vU,vS;uniform float uT,uE,uF,uA;uniform vec3 uC,uH;void main(){float x=fract(uT*(.10+.12*vS)+vS*17.)*1.4-.2;float p=exp(-pow((vU-x)*14.,2.));
  float on=step(1.-clamp(.06+uE*.5,0.,1.),fract(vS*91.7));vec3 c=mix(uC,uH,clamp(p*on+uF*.6,0.,1.));gl_FragColor=vec4(c,uA*(.35+.65*fract(vS*7.3))*(1.+uF*1.5)+p*on*.55);}`
});
class Lines {
  constructor(mat) { this.p = []; this.u = []; this.s = []; this.mat = mat; }
  curve(f, n, seed) { let a = f(0); for (let i = 1; i <= n; i++) { const b = f(i / n); this.p.push(...a, ...b); this.u.push((i - 1) / n, i / n); this.s.push(seed, seed); a = b; } }
  build() {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('u', new THREE.Float32BufferAttribute(this.u, 1)); g.setAttribute('seed', new THREE.Float32BufferAttribute(this.s, 1));
    const l = new THREE.LineSegments(g, this.mat); l.frustumCulled = false; this.p = this.u = this.s = null; return l;
  }
}
function points(n) {
  const g = new THREE.BufferGeometry(), a = k => new THREE.BufferAttribute(new Float32Array(n * k), k);
  g.setAttribute('position', a(3)); g.setAttribute('tint', a(3)); g.setAttribute('size', a(1)); g.setAttribute('heat', a(1));
  const p = new THREE.Points(g, pointMat()); p.frustumCulled = false; return p;
}
const bez = (a, b, c, d) => t => { const s = 1 - t, A = s * s * s, B = 3 * s * s * t, C = 3 * s * t * t, D = t * t * t; return [0, 1, 2].map(i => A * a[i] + B * b[i] + C * c[i] + D * d[i]); };
const tick = (o, t, k = 1) => { const u = o.material.uniforms; u.uT.value = t; u.uE.value = S.energy * k; };
const drop = o => { o.traverse(x => { x.geometry?.dispose(); x.material?.dispose(); }); o.clear(); };

// 1. Мозг: каждый файл проекта — звезда, папки — туманности
const brain = {
  name: 'ВТОРОЙ МОЗГ', tab: 'МОЗГ', a: '#ffc45e', b: '#e08a6a', bg: '#0c0706', g: new THREE.Group(), idx: new Map(), hot: null,
  build() {
    drop(this.g); this.idx.clear();
    const all = [...new Set([...S.files.keys(), ...S.list])], groups = new Map();
    const dir = f => { const r = f.toLowerCase().startsWith(S.cwd.toLowerCase()) ? f.slice(S.cwd.length + 1) : f; return r.split(/[\\/]/).slice(0, -1).slice(0, 2).join('/') || '/'; };
    for (const f of all) { const d = dir(f); if (!groups.has(d)) groups.set(d, []); groups.get(d).push(f); }
    const big = [...groups].sort((a, b) => b[1].length - a[1].length); if (big.length > 14) { const rest = []; for (const [k, v] of big.slice(13)) { groups.delete(k); rest.push(...v); } groups.set('прочее', rest); }
    let i = 0; while (groups.size < 6) groups.set('\0' + i++, []);
    const D = 9000, N = all.length, pts = points(N + D), P = pts.geometry.attributes, L = new Lines(lineMat('#d08a58', '#ffe0a0', .26 / Math.max(1, Math.sqrt(N / 60))));
    const A = new THREE.Color('#ffbe4d'), B = new THREE.Color('#c9694a'), W = new THREE.Color('#fff0d0'), c = new THREE.Color(); let n = 0;
    const put = (p, col, size) => { P.position.setXYZ(n, ...p); P.tint.setXYZ(n, col.r, col.g, col.b); P.size.setX(n, size); return n++; };
    this.dirs = groups; const gs = [...groups], per = Math.floor(D / gs.length); this.hubs = [];
    gs.forEach(([name, fs], gi) => {
      const r = rng(hash(name)), ang = gi * 2.39996, rad = gi ? 1.9 + .95 * Math.sqrt(gi) : 0, ce = [Math.cos(ang) * rad, gauss(r) * .9, Math.sin(ang) * rad], sp = .55 + Math.min(1.1, Math.sqrt(fs.length) * .09);
      c.copy(gi % 3 ? B : A);
      if (name[0] !== '\0') this.hubs.push({ name, p: new THREE.Vector3(...ce), n: fs.length });
      let prev = ce;
      for (const f of fs) {
        const q = rng(hash(f)), p = [0, 1, 2].map(k => ce[k] + gauss(q) * sp), used = S.files.get(f);
        this.idx.set(f, put(p, used ? W : A, used ? 20 + Math.min(16, used.n * 2) : 12 / Math.max(1, Math.pow(N / 150, .35))));
        L.curve(bez(ce, ce.map((v, k) => v + gauss(q) * .3), p, p), 6, q()); if (q() < .6) L.curve(bez(prev, prev, p, p), 2, q()); prev = p;
      }
      for (let k = 0; k < per; k++) { const s = sp * (1 + .6 * r()); put(ce.map(v => v + gauss(r) * s), c, 3 + r() * r() * r() * 20); }
      for (let k = 0; k < 2 && gi; k++) { const o = this.hubs[Math.floor(r() * this.hubs.length)]?.p.toArray() || [0, 0, 0]; for (let j = 0; j < 22; j++) L.curve(bez(ce, ce.map(v => v + gauss(r)), o.map(v => v + gauss(r)), o), 20, r()); }
    });
    pts.geometry.setDrawRange(0, n); this.pts = pts; this.lines = L.build(); this.g.add(pts, this.lines);
  },
  pos(f, v) { const i = this.idx.get(f); if (i == null) return null; return this.g.localToWorld(v.fromBufferAttribute(this.pts.geometry.attributes.position, i)); },
  event(e) { if (!e.f) return; if (!this.idx.has(e.f)) this.build(); const h = this.pts.geometry.attributes.heat; h.setX(this.idx.get(e.f), 1.6); h.needsUpdate = true; this.hot = { f: e.f, t: performance.now(), n: e.k === 'tool' ? e.n : e.err ? 'ОШИБКА' : 'ГОТОВО' }; },
  update(dt, t) {
    this.g.rotation.y += dt * (.035 + S.energy * .12); tick(this.pts, t); tick(this.lines, t, .5);
    const h = this.pts.geometry.attributes.heat; for (const i of this.idx.values()) { const v = h.array[i]; if (v > 0) { h.array[i] = Math.max(0, v - dt * .25); h.needsUpdate = true; } }
    look(Math.sin(t * .05) * 1.2, 3.4 + Math.sin(t * .11) * .5, 9.2, 0, 0, 0);
  },
  labels() {
    const r = [], v = new THREE.Vector3();
    if (this.hot && performance.now() - this.hot.t < 9000) { const p = this.pos(this.hot.f, v); if (p) r.push({ p: p.clone(), x: `${base(this.hot.f)} / ${this.hot.n}`, hot: 1, o: { k: 'file', v: this.hot.f } }); }
    for (const [f] of [...S.files].slice(-9).reverse()) { if (f === this.hot?.f && r[0]?.hot) continue; const p = this.pos(f, v); if (p) r.push({ p: p.clone(), x: base(f), o: { k: 'file', v: f } }); }
    for (const h of this.hubs.slice(0, 8)) r.push({ p: this.g.localToWorld(h.p.clone()), x: `${h.name === '/' ? base(S.cwd) || '/' : h.name}  ${h.n}`, dim: 1, o: { k: 'dir', v: h.name } });
    return r;
  },
  hint: 'Каждая звезда — файл проекта, туманность — папка. Белые звёзды Claude уже открывал',
  anchor(e) { const p = e.f && this.pos(e.f, new THREE.Vector3()); if (p) return p; const h = this.hubs[hash(e.n || '') % this.hubs.length]; return h ? this.g.localToWorld(h.p.clone()) : null; },
  picks() { return [...this.idx.keys()].map(f => ({ p: this.pos(f, new THREE.Vector3()), o: { k: 'file', v: f } })); },
  info: () => `ГРАФ / ${S.list.length} ФАЙЛОВ ПРОЕКТА · ${S.files.size} ОТКРЫВАЛ CLAUDE`
};

// 2. Сеть: слева инструменты, в центре вызовы, справа файлы
const NL = 22, NC = 47, NR = 22;
const net = {
  name: 'НЕЙРОСЕТЬ', tab: 'СЕТЬ', a: '#ffcf7a', b: '#ff8f5e', bg: '#0d0605', g: new THREE.Group(), at: new Map(), call: 0,
  hint: 'Слева инструменты, по центру вызовы, справа файлы. Импульс — один вызов',
  anchor(e) { return new THREE.Vector3(...this.C(this.at.get(e.id) ?? this.call)); },
  source(e) { if (e.a) return null; const i = this.tools().indexOf(e.n); return i < 0 ? null : new THREE.Vector3(...this.L(this.ly(i))); },
  picks() { const v = a => new THREE.Vector3(...a); return [...this.tools().map((n, i) => ({ p: v(this.L(this.ly(i))), o: { k: 'tool', v: n } })), ...[...S.files.keys()].map(f => ({ p: v(this.R(this.slot(f, NR))), o: { k: 'file', v: f } })), ...[...this.at].map(([id, c]) => ({ p: v(this.C(c)), o: { k: 'call', v: id } }))]; },
  L: i => [-6, (i / (NL - 1) - .5) * 4.6, 0], C: i => [0, (i / (NC - 1) - .5) * 9.4, 0], R: i => [5.6, (i / (NR - 1) - .5) * 3.6, 0],
  link(a, b) { const w = (b[0] - a[0]) * .5; return bez(a, [a[0] + w, a[1], 0], [b[0] - w, b[1], 0], b); },
  build() {
    drop(this.g); const r = rng(7), l = new Lines(lineMat('#a8583a', '#ffe2b0', .055));
    for (let i = 0; i < NL; i++) for (let c = 0; c < NC; c++) l.curve(this.link(this.L(i), this.C(c)), 22, r());
    for (let i = 0; i < NR; i++) for (let c = 0; c < NC; c++) l.curve(this.link(this.C(c), this.R(i)), 22, r());
    for (let i = 0; i < NR; i++) for (let k = 0; k < 30; k++) l.curve(this.link(this.R(i), [11, (k / 29 - .5) * 13, 0]), 18, r());
    this.lines = l.build(); this.pts = points(NL + NC + NR + 260); const P = this.pts.geometry.attributes; let n = 0;
    for (const [c, f] of [[NL, this.L], [NC, this.C], [NR, this.R]]) for (let i = 0; i < c; i++) { P.position.setXYZ(n, ...f(i)); P.tint.setXYZ(n, 1, .86, .66); P.size.setX(n++, 5); }
    this.p0 = n; this.run = []; this.at.clear(); S.calls.slice(-NC).forEach(c => { this.call = (this.call * 7 + 11) % NC; this.at.set(c.id, this.call); }); this.fl = new THREE.Group(); this.g.add(this.lines, this.pts, this.fl);
  },
  slot: (name, n) => hash(name) % n,
  tools() { return [...S.tools.keys()].slice(0, NL); },
  event(e) {
    if (e.k !== 'tool' && e.k !== 'result') return;
    const ti = this.tools().indexOf(e.n), l = ti < 0 ? this.slot(e.n || '', NL) : this.ly(ti), r = this.slot(e.f || e.x || e.id || '', NR); if (e.k === 'tool') this.call = (this.call * 7 + 11) % NC;
    const A = this.link(this.L(l), this.C(this.call)), B = this.link(this.C(this.call), this.R(r));
    for (let i = 0; i < 26; i++) this.run.push({ f: t => t < 1 ? A(t) : B(t - 1), t: -i * .035, s: .7 + Math.random() * .25, bad: e.err }); this.run = this.run.slice(-260);
    if (e.k === 'tool') {
      drop(this.fl); const q = new Lines(lineMat('#ffb26b', '#ffffff', .30));
      for (let i = 0; i < NL; i++) q.curve(this.link(this.L(i), this.C(this.call)), 30, i / NL); for (let i = 0; i < NR; i++) q.curve(this.link(this.C(this.call), this.R(i)), 30, i / NR);
      this.fl.add(q.build()); this.at.set(e.id, this.call); this.hot = { id: e.id, x: verb(e).slice(0, 54), t: performance.now() }; this.pts.geometry.attributes.heat.setX(NL + this.call, 2.4);
    }
  },
  ly(i) { const n = Math.max(1, this.tools().length); return Math.min(NL - 1, Math.round((i + .5) / n * NL - .5)); },
  update(dt, t) {
    tick(this.lines, t, .22); tick(this.pts, t); if (this.fl.children[0]) { tick(this.fl.children[0], t); this.fl.children[0].material.uniforms.uA.value = .10 + .25 * Math.exp(-(performance.now() - this.hot.t) / 5000); }
    const P = this.pts.geometry.attributes; for (let i = 0; i < this.p0; i++) P.heat.array[i] = Math.max(0, P.heat.array[i] - dt * .3); P.heat.needsUpdate = true;
    this.run = this.run.filter(p => (p.t += dt * p.s) < 2); let n = this.p0;
    for (const p of this.run) if (p.t > 0) { P.position.setXYZ(n, ...p.f(p.t)); P.tint.setXYZ(n, 1, p.bad ? .2 : .9, p.bad ? .15 : .7); P.heat.setX(n, .4); P.size.setX(n++, 3.2); }
    P.position.needsUpdate = P.tint.needsUpdate = P.size.needsUpdate = true; this.pts.geometry.setDrawRange(0, n);
    look(Math.sin(t * .13) * 2.2, Math.sin(t * .09) * .8, 11.2 + Math.sin(t * .07) * .7, .3, 0, 0);
  },
  labels() {
    const v = a => new THREE.Vector3(...a), r = this.tools().map((n, i) => ({ p: v(this.L(this.ly(i))), x: `${short(n)} ${S.tools.get(n).n}`, left: 1, o: { k: 'tool', v: n } }));
    if (this.hot && performance.now() - this.hot.t < 9000) r.unshift({ p: v(this.C(this.call)), x: this.hot.x, hot: 1, o: { k: 'call', v: this.hot.id } }); const seen = new Set();
    for (const [f] of [...S.files].slice(-10).reverse()) { const s = this.slot(f, NR); if (!seen.has(s)) { seen.add(s); r.push({ p: v(this.R(s)), x: base(f), o: { k: 'file', v: f } }); } }
    return r;
  },
  info: () => `СЕТЬ / ${S.tools.size} ИНСТРУМЕНТОВ · ${[...S.tools.values()].reduce((a, t) => a + t.n, 0)} ВЫЗОВОВ`
};

// 3. Сфера: большая — сессия, малые — инструменты (красная вспышка = ошибка)
const orb = {
  name: 'ЛАБОРАТОРИЯ АГЕНТА', tab: 'СФЕРА', a: '#7dff6b', b: '#ff5f57', bg: '#030805', g: new THREE.Group(), sub: new Map(),
  ball(rad, n, seg, mat, seed) {
    const r = rng(seed), l = new Lines(mat), d = () => { const z = r() * 2 - 1, a = r() * 6.2832, q = Math.sqrt(1 - z * z); return new THREE.Vector3(q * Math.cos(a), z, q * Math.sin(a)); };
    for (let i = 0; i < n; i++) { const a = d(), b = d(), k = r(); l.curve(t => { const p = a.clone().lerp(b, t), m = p.length(); return p.multiplyScalar(rad * (k < .62 ? 1 / Math.max(m, .08) : 1)).toArray(); }, k < .62 ? seg : 2, r()); } return l.build();
  },
  build() { drop(this.g); this.sub.clear(); this.g.add(this.main = this.ball(3.6, 1500, 30, lineMat('#3f8a4c', '#e6ffd0', .13), 3), this.in = this.ball(3.55, 420, 30, lineMat('#b0605a', '#ffd0c0', .12), 9)); for (const n of S.tools.keys()) this.add(n); },
  add(n) {
    if (this.sub.has(n) || this.sub.size > 13) return; const i = this.sub.size, a = i * 2.39996, y = ((i * .618) % 1 - .5) * 5, q = Math.sqrt(Math.max(1, 15.5 - y * y));
    const b = this.ball(1, 170, 18, lineMat('#4fae5c', '#f0ffe0', .22), hash(n)); b.position.set(Math.cos(a) * q, y, Math.sin(a) * q); b.scale.setScalar(.01); this.g.add(b); this.sub.set(n, { b, f: 0 });
  },
  event(e) {
    if (!e.n) return; this.add(e.n); const s = this.sub.get(e.n); if (s) { s.f = 1.5; s.b.material.uniforms.uH.value.set(e.err ? '#ff2a1f' : '#f0ffe0'); }
    this.flash = e.err ? 0 : .35; if (e.k === 'tool') this.hot = { n: e.n, id: e.id, x: verb(e).slice(0, 54), t: performance.now() };
  },
  update(dt, t) {
    this.flash = Math.max(0, (this.flash || 0) - dt * .3); for (const l of [this.main, this.in]) { tick(l, t, .5); l.material.uniforms.uF.value = this.flash; }
    this.main.rotation.y += dt * .03; this.in.rotation.y -= dt * .05; this.g.rotation.y += dt * (.05 + S.energy * .12); this.g.rotation.x = Math.sin(t * .1) * .15;
    for (const [n, s] of this.sub) { s.f = Math.max(0, s.f - dt * .35); const k = .35 + Math.min(1, Math.log2(1 + S.tools.get(n).n) * .16) + s.f * .2; s.b.scale.lerp(new THREE.Vector3(k, k, k), .06); s.b.rotation.y += dt * (.2 + s.f); tick(s.b, t); s.b.material.uniforms.uF.value = s.f; }
    look(0, .8, 10.8 + Math.sin(t * .08), 0, 0, 0);
  },
  labels() {
    const w = n => this.sub.get(n)?.b.getWorldPosition(new THREE.Vector3()), r = [];
    if (this.hot && performance.now() - this.hot.t < 9000 && w(this.hot.n)) r.push({ p: w(this.hot.n), x: this.hot.x, hot: 1, o: { k: 'call', v: this.hot.id } });
    for (const n of this.sub.keys()) if (!(r[0]?.hot && n === this.hot.n)) { const t = S.tools.get(n); r.push({ p: w(n), x: `${short(n)} ${t.n}${t.err ? ' · ошибок ' + t.err : ''}`, o: { k: 'tool', v: n } }); } return r;
  },
  hint: 'Большая сфера — сессия, малые — инструменты: чем больше вызовов, тем крупнее',
  anchor(e) { const s = this.sub.get(e.n); return s ? s.b.getWorldPosition(new THREE.Vector3()) : null; },
  picks() { return [...this.sub].map(([n, s]) => ({ p: s.b.getWorldPosition(new THREE.Vector3()), o: { k: 'tool', v: n }, r: 2.4 })); },
  info: () => `СФЕРА / ${S.calls.length} ПОСЛЕДНИХ ВЫЗОВОВ · ОШИБОК ${S.err}`
};

// 4. Тор: по поверхности бежит текст настоящих событий
const torus = {
  name: 'ПОТОК МЫСЛЕЙ', tab: 'ТОР', a: '#f2f2f2', b: '#ff6f7d', bg: '#08080a', g: new THREE.Group(), row: 0,
  text: e => ({ prompt: 'ВЫ: ' + e.x, text: 'CLAUDE: ' + e.x, think: 'размышление' + (e.ms > 99 ? ' ' + (e.ms / 1000).toFixed(1) + ' с' : ''), tool: e.k === 'tool' && verb(e), result: e.err ? 'ОШИБКА ' + short(e.n || '') : 'ok ' + short(e.n || '') })[e.k] || '',
  build() {
    drop(this.g); this.tex?.dispose(); const c = this.cv = document.createElement('canvas'); c.width = 4096; c.height = 1536; this.x = c.getContext('2d'); this.row = 0; this.rows = [];
    this.tex = new THREE.CanvasTexture(c); this.tex.wrapS = this.tex.wrapT = THREE.RepeatWrapping; this.tex.anisotropy = 8; this.tex.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    this.mesh = new THREE.Mesh(new THREE.TorusGeometry(3.5, 1.45, 72, 220), m); this.mesh.rotation.x = -Math.PI / 2; this.tilt = new THREE.Group(); this.tilt.add(this.mesh); this.tilt.rotation.set(.5, 0, -.16);
    this.pts = points(1600); const P = this.pts.geometry.attributes, r = rng(5); for (let i = 0; i < 1600; i++) { const a = r() * 6.28, q = 3.5 + gauss(r) * 2.4; P.position.setXYZ(i, Math.cos(a) * q, gauss(r) * 1.6, Math.sin(a) * q); P.tint.setXYZ(i, .7, .7, .75); P.size.setX(i, 1 + r() * 2); }
    this.g.add(this.tilt, this.pts); const ev = S.ev.filter(e => this.text(e)); if (ev.length) for (let i = 0; i < 32; i++) this.write(ev[(Math.max(0, ev.length - 32) + i) % ev.length], .55);
  },
  write(e, al = 1) {
    const s = this.text(e); if (!s) return; this.rows[this.row] = e; const x = this.x, y = this.row * 48, rep = (s + '   ·   ').repeat(Math.ceil(260 / (s.length + 7))); this.row = (this.row + 1) % 32;
    x.clearRect(0, y, 4096, 48); x.globalAlpha = al; x.fillStyle = e.err ? '#ff4a4a' : e.k === 'prompt' ? '#ffd27a' : e.k === 'tool' ? '#ffffff' : '#b9bcc6'; x.font = `${e.k === 'tool' || e.k === 'prompt' ? 700 : 400} 30px "Cascadia Mono",Consolas,monospace`; x.fillText(rep, 0, y + 34); x.globalAlpha = 1; this.tex.needsUpdate = true;
  },
  event(e) { this.write(e); this.kick = 1; const s = this.text(e); if (s) this.hot = { e, x: s.slice(0, 60), t: performance.now() }; },
  update(dt, t) {
    this.kick = Math.max(0, (this.kick || 0) - dt * .4); this.mesh.rotation.z += dt * (.05 + S.energy * .12 + this.kick * .15); this.tex.offset.y -= dt * .006; this.mesh.material.color.setScalar(.62 + this.kick * .5); tick(this.pts, t); this.pts.rotation.y -= dt * .04;
    look(Math.sin(t * .07) * .8, 3.5, 9.6, 0, -.45, 0);
  },
  labels() { return this.hot && performance.now() - this.hot.t < 7000 ? [{ p: new THREE.Vector3(0, 2.5, 0), x: this.hot.x, hot: 1, o: this.ob(this.hot.e) }] : []; },
  hint: 'По кольцу бежит текст сессии. Щёлкните по строке, чтобы прочитать её целиком',
  ob: e => e && (e.k === 'tool' || e.k === 'result' ? { k: 'call', v: e.id } : { k: 'ev', v: e.i }),
  anchor(e) { const a = hash(e.id || '') % 628 / 100; return new THREE.Vector3(Math.cos(a) * 3.6, .3, Math.sin(a) * 3.6); },
  ray(r) { const h = r.intersectObject(this.mesh)[0]; if (!h) return null; const v = ((h.uv.y + this.tex.offset.y) % 1 + 1) % 1; return this.ob(this.rows[Math.floor((1 - v) * 32) % 32]) || null; },
  info: () => `ТОР / ПОСЛЕДНИЕ ${Math.min(32, S.ev.length)} СОБЫТИЙ СЕССИИ`
};

// 5. Рой: все живые сессии, их агенты и каждый вызов
const CALLC = { run: [1, 1, 1], ok: [1, .42, .5], err: [1, .05, .05] };
const swarm = {
  name: 'РОЙ АГЕНТОВ', tab: 'РОЙ', a: '#ff5f7e', b: '#ffb1a0', bg: '#0a0306', g: new THREE.Group(), nodes: [], need: 0, hot: null,
  hint: 'Сверху сессии Claude, ниже их агенты, внизу облако вызовов. Белый — идёт сейчас, красный — ошибка',
  roster() {
    const now = Date.now(), all = [...G.own.values()].filter(o => o.ev.length || G.live.has(o.s)); for (const s of G.live.keys()) if (!G.own.has(s + '|')) all.push(owner(s, ''));
    let ss = all.filter(o => !o.a && (G.live.has(o.s) || o.s === sel || now - o.last < 18e5)).sort((a, b) => (b.s === sel) - (a.s === sel) || b.last - a.last).slice(0, 6).sort((a, b) => a.s < b.s ? -1 : 1);
    return ss.map(o => ({ o, ag: all.filter(x => x.a && x.s === o.s).sort((a, b) => b.last - a.last).slice(0, 9) }));
  },
  build() {
    drop(this.g); this.nodes = []; this.at = performance.now(); this.need = 0; const R = this.roster(), L = new Lines(lineMat('#b02a48', '#ffd9d0', .22)), n = R.length || 1;
    const sx = Math.min(5, 11 / n), add = (p, kind, v, o, size, col) => { this.nodes.push({ p, kind, v, o, size, col }); return p; };
    const cloud = (o, from, cx, cz, rad, max) => { const cs = o.calls.slice(-max); cs.forEach((c, i) => { const j = i + .5, r = rad * Math.sqrt(j / Math.max(cs.length, 14)), a = j * 2.39996, p = [cx + Math.cos(a) * r, -2.6 - .35 * Math.sin(r * 2), cz + Math.sin(a) * r]; add(p, 'call', c.id, o, 10, CALLC[c.st]); L.curve(bez(from, [from[0], from[1] - 1.8, from[2]], [p[0], p[1] + 1.9, p[2]], p), 14, (hash(c.id) % 997) / 997); }); };
    R.forEach(({ o, ag }, i) => {
      const x = (i - (n - 1) / 2) * sx, top = add([x, 3.1, 0], 'own', o.k, o, 26, [1, .85, .6]); cloud(o, top, x, 0, ag.length ? .95 : 1.7, 70);
      ag.forEach((g, j) => { const a = j / ag.length * 6.283 + .5, q = Math.min(2.1, sx * .52), p = add([x + Math.cos(a) * q, .7, Math.sin(a) * q], 'own', g.k, g, 17, agentColor(g.k).toArray()); for (let k = 0; k < 14; k++) L.curve(bez(top, [x, 1.9, 0], [p[0] + gauss(Math.random) * .16, 1.9, p[2] + gauss(Math.random) * .16], p), 16, Math.random()); cloud(g, p, p[0] * 1.0 + Math.cos(a) * .9, p[2] + Math.sin(a) * .9, .75, 34); });
    });
    for (let i = 1; i < n; i++) L.curve(bez([(i - 1 - (n - 1) / 2) * sx, 3.1, 0], [(i - 1 - (n - 1) / 2) * sx, 4, 0], [(i - (n - 1) / 2) * sx, 4, 0], [(i - (n - 1) / 2) * sx, 3.1, 0]), 24, .3);
    const D = 1400, pts = this.pts = points(this.nodes.length + D), P = pts.geometry.attributes, r = rng(4); this.nodes.forEach((q, i) => { P.position.setXYZ(i, ...q.p); P.tint.setXYZ(i, ...q.col); P.size.setX(i, q.size); });
    for (let i = 0; i < D; i++) { const k = this.nodes.length + i; P.position.setXYZ(k, gauss(r) * 6, gauss(r) * 3, gauss(r) * 5); P.tint.setXYZ(k, .8, .25, .35); P.size.setX(k, 1 + r() * 2.5); }
    this.lines = L.build(); this.g.add(this.lines, pts);
  },
  find(k, v) { return this.nodes.find(q => q.kind === k && q.v === v); },
  w(q) { return this.g.localToWorld(new THREE.Vector3(...q.p)); },
  event(e) { if (e.k === 'tool' || e.k === 'result') { this.need = 1; this.hot = { id: e.id, t: performance.now() }; if (e.k === 'tool' && performance.now() - this.at > 120) this.build(); } },
  update(dt, t) {
    if (this.need && performance.now() - this.at > 250) this.build(); const P = this.pts.geometry.attributes;
    this.nodes.forEach((q, i) => { const c = q.kind === 'call' && G.calls.get(q.v), h = c ? c.st === 'run' ? 1 + .6 * Math.sin(t * 9) : Math.max(0, .9 - (Date.now() - c.t - (c.ms || 0)) / 6000) : state(q.o) === 'busy' ? .45 + .3 * Math.sin(t * 5 + i) : 0; P.heat.array[i] = h; }); P.heat.needsUpdate = true;
    tick(this.pts, t); tick(this.lines, t); this.g.rotation.y += dt * (.05 + S.energy * .05); look(0, 2.4 + Math.sin(t * .1) * .5, 11.2, 0, .1, 0);
  },
  anchor(e) { const q = this.find('call', e.id) || this.find('own', okey(e)); return q && this.w(q); },
  source(e) { const q = this.find('own', okey(e)); return q && this.w(q); },
  picks() { return this.nodes.map(q => ({ p: this.w(q), o: { k: q.kind, v: q.v } })); },
  labels() {
    const r = [], h = this.hot && performance.now() - this.hot.t < 7000 && this.find('call', this.hot.id), c = h && G.calls.get(h.v); if (c) r.push({ p: this.w(h), x: verb(c).slice(0, 52), hot: 1, o: { k: 'call', v: c.id } });
    for (const q of this.nodes) if (q.kind === 'own') r.push({ p: this.w(q), x: `${q.o.a ? '' : '◆ '}${ownName(q.o).slice(0, 34)} · ${STATE[state(q.o)]}`, dim: state(q.o) === 'done', o: { k: 'own', v: q.v } }); return r;
  },
  info() { const R = this.roster(); return `РОЙ / СЕССИЙ ${R.length} · АГЕНТОВ ${R.reduce((a, r) => a + r.ag.length, 0)}`; }
};
const agentColor = k => new THREE.Color().setHSL(hash(k) % 360 / 360, .85, .62);
