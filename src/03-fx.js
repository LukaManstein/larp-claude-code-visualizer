
// ---------- эффекты: искры, волны, лучи ----------
const fx = {
  N: 4200, P: [], rings: [], beams: [], shake: 0, g: new THREE.Group(),
  init() {
    this.pts = points(this.N); this.g.add(this.pts); scene.add(this.g); const c = []; for (let i = 0; i <= 72; i++) c.push(Math.cos(i / 72 * 6.2832), Math.sin(i / 72 * 6.2832), 0); const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(c, 3));
    const m = () => new THREE.LineBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false });
    for (let i = 0; i < 18; i++) { const r = new THREE.Line(rg, m()); r.visible = false; this.rings.push(r); this.g.add(r); }
    for (let i = 0; i < 20; i++) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(75), 3)); const l = new THREE.Line(g, m()); l.frustumCulled = false; l.visible = false; l.life = 0; this.beams.push(l); this.g.add(l); }
  },
  add(p, v, c, life, size, drag = 1.6, to) { if (this.P.length < this.N - 400) this.P.push({ x: p.x, y: p.y, z: p.z, vx: v[0], vy: v[1], vz: v[2], c, l: life, m: life, s: size, d: drag, to }); },
  burst(p, c, n, sp, size = 4) { if (eco) n *= .4; for (let i = 0; i < n; i++) { const z = Math.random() * 2 - 1, a = Math.random() * 6.283, q = Math.sqrt(1 - z * z), s = sp * (.25 + Math.random()); this.add(p, [Math.cos(a) * q * s, z * s, Math.sin(a) * q * s], c, .5 + Math.random() * 1.1, size * (.5 + Math.random())); } },
  ring(p, c, size, life = 1, wait = 0) { const r = this.rings.find(r => !r.visible); if (!r) return; r.position.copy(p); r.material.color.copy(c); r.u = { t: -wait, life, size }; r.visible = true; r.scale.setScalar(.001); },
  beam(a, b, c) {
    const l = this.beams.find(l => !l.visible); if (!l || a.distanceTo(b) < .05) return; const p = l.geometry.attributes.position, m = a.clone().lerp(b, .5).multiplyScalar(1.25); m.y += .5;
    for (let i = 0; i < 25; i++) { const t = i / 24, s = 1 - t; p.setXYZ(i, s * s * a.x + 2 * s * t * m.x + t * t * b.x, s * s * a.y + 2 * s * t * m.y + t * t * b.y, s * s * a.z + 2 * s * t * m.z + t * t * b.z); } p.needsUpdate = true; l.material.color.copy(c); l.life = 1; l.visible = true;
    for (let i = 0; i < 26; i++) { const k = i % 25; this.add(new THREE.Vector3().fromBufferAttribute(p, k), [gauss(Math.random) * .15, gauss(Math.random) * .15, gauss(Math.random) * .15], c, .3 + k * .03, 4); }
  },
  orbs: new Map(),
  orb(o, i, n, t) { const a = t * .55 + i / n * 6.283, R = 5 + .5 * Math.sin(i * 2.1), v = this.orbs.get(o.k) || new THREE.Vector3(0, 0, 0); v.lerp(new THREE.Vector3(Math.cos(a) * R, Math.sin(a * 2 + i) * 1.1 + 1.2 * Math.sin(i * 1.7), Math.sin(a) * R), .07); this.orbs.set(o.k, v); return v; },
  update(dt, t) {
    const A = this.pts.geometry.attributes; let n = 0; const put = (x, y, z, c, s, h) => { if (n >= this.N) return; A.position.setXYZ(n, x, y, z); A.tint.setXYZ(n, c.r, c.g, c.b); A.size.setX(n, s); A.heat.setX(n++, h); };
    // агенты летают вокруг сцены, в «Рое» у них есть свои узлы
    const ag = cur === swarm ? [] : agentsOn(); for (const k of this.orbs.keys()) if (!ag.some(o => o.k === k)) { this.burst(this.orbs.get(k), agentColor(k), 160, 3.4, 5); this.orbs.delete(k); }
    ag.forEach((o, i) => { const isNew = !this.orbs.has(o.k), p = this.orb(o, i, ag.length, t), c = agentColor(o.k); if (isNew) this.ring(p, c, 5, 1.4); put(p.x, p.y, p.z, c, 34, .5 + .3 * Math.sin(t * 6)); put(p.x, p.y, p.z, WHITE, 12, 1); this.add(p, [gauss(Math.random) * .12, gauss(Math.random) * .12, gauss(Math.random) * .12], c, 1.1, 7); });
    // пока вызов идёт, к цели течёт поток; пока Claude думает, искры стягиваются в центр
    for (const c of S.pend.values()) { if (c.st !== 'run' || Date.now() - c.t > 9e5) continue; const b = cur.anchor(c); if (!b) continue; const a = src(c); for (let i = 0; i < (eco ? 1 : 2); i++) { const v = b.clone().sub(a).multiplyScalar(1.15); this.add(a, [v.x + gauss(Math.random) * .3, v.y + gauss(Math.random) * .3, v.z + gauss(Math.random) * .3], col(c), .9, 3.5, 0); } if (Math.random() < dt * 1.4) this.ring(b, col(c), .9, .9); }
    const m = sel && G.own.get(sel + '|'); if (m && state(m) === 'busy' && m.cur?.st !== 'run') for (let i = 0; i < (eco ? 1 : 3); i++) { const a = Math.random() * 6.283, z = Math.random() * 2 - 1, q = Math.sqrt(1 - z * z) * 4.4, p = new THREE.Vector3(Math.cos(a) * q, z * 3, Math.sin(a) * q); this.add(p, [-p.x * .75 - p.z * .6, -p.y * .75, -p.z * .75 + p.x * .6], ACC, 1.2, 3.4, 0); }
    this.P = this.P.filter(p => (p.l -= dt) > 0); for (const p of this.P) { const k = Math.exp(-p.d * dt); p.vx *= k; p.vy *= k; p.vz *= k; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; put(p.x, p.y, p.z, p.c, p.s * Math.sqrt(p.l / p.m), .2); }
    for (const k of ['position', 'tint', 'size', 'heat']) A[k].needsUpdate = true; this.pts.geometry.setDrawRange(0, n); this.pts.material.uniforms.uT.value = 0;
    for (const r of this.rings) if (r.visible) { r.u.t += dt; const k = r.u.t / r.u.life; if (k > 1) r.visible = false; else if (k > 0) { r.scale.setScalar(r.u.size * (1 - Math.pow(1 - k, 3)) + .001); r.material.opacity = (1 - k) * .9; r.quaternion.copy(cam.quaternion); } else r.material.opacity = 0; }
    for (const l of this.beams) if (l.visible) { l.life -= dt * 1.5; l.material.opacity = Math.max(0, l.life); if (l.life <= 0) l.visible = false; } this.shake = Math.max(0, this.shake - dt * 1.6);
  }
};
const WHITE = new THREE.Color('#fff'), RED = new THREE.Color('#ff2d20'), GREEN = new THREE.Color('#6dffa0'), GOLD = new THREE.Color('#ffd36b'), ACC = new THREE.Color('#ffc45e');
const ZERO = new THREE.Vector3(); const agentsOn = () => [...G.own.values()].filter(o => o.a && match(o) && state(o) === 'busy').sort((a, b) => a.t0 - b.t0).slice(0, 12);
const col = e => e.a ? agentColor(okey(e)) : ACC, src = e => (cur.source?.(e) || (e.a && fx.orbs.get(okey(e))) || ZERO).clone();
function action(e) { // каждое событие — свой эффект
  const p = (cur.anchor(e) || ZERO).clone(), a = src(e), c = col(e);
  if (e.k === 'tool') { fx.beam(a, p, c); fx.ring(p, c, 1.3, .8); fx.burst(p, c, 70, 2.2); if (/^(Agent|Task|Workflow)$/.test(e.n)) { fx.ring(ZERO, WHITE, 8, 1.6); fx.burst(ZERO, WHITE, 260, 6); } }
  else if (e.k === 'result' && e.err) { fx.burst(p, RED, 260, 4.5, 5); fx.ring(p, RED, 3, 1); fx.ring(p, RED, 4.5, 1.2, .15); fx.shake = 1; $('flash').animate([{ opacity: .55 }, { opacity: 0 }], 900); }
  else if (e.k === 'result') { fx.burst(p, GREEN, 60, 1.8); fx.ring(p, GREEN, .9, .7); fx.beam(p, a, GREEN); }
  else if (e.k === 'prompt') { for (let i = 0; i < 4; i++) fx.ring(a, GOLD, 4 + i * 2.2, 1.6, i * .14); fx.burst(a, GOLD, e.a ? 120 : 420, 6.5, 5); }
  else if (e.k === 'text') { fx.ring(a, WHITE, 5, 1.5); fx.burst(a, WHITE, 120, 3); }
}

