// 10. РЕЛЬЕФ: топографическая карта — острова это проекты (папки), горы — сессии, высота — токены
// Алгоритм поля высот и линии высот移植ированы из Strata (MIT): src/lib/terrainUtils.ts
const terra = {
  name: 'РЕЛЬЕФ СЕССИЙ', tab: 'РЕЛЬЕФ', a: '#38ffb0', b: '#ffcc44', bg: '#02080a', g: new THREE.Group(),
  hint: 'Острова — проекты (папки), горы — сессии, высота — токены. Линии высот как на карте. Щелчок по вершине — сессия',
  WS: 16, R: 96, SIG: .9, HS: 4,
  // Сессии: ключи заканчиваются на '|', токены = сумма inp+cr+cw+out по всем записям usage
  ses() {
    const L = [];
    for (const [k, o] of G.own) {
      if (!k.endsWith('|')) continue;
      let tok = 0;
      for (const u of o.usage.values()) tok += (u.inp || 0) + (u.cr || 0) + (u.cw || 0) + (u.out || 0);
      L.push({ key: k, tok, proj: base(o.cwd || '') || '?', t: o.t0 || o.last || 0 });
    }
    return L.sort((a, b) => a.t - b.t);
  },
  sigNow() { const L = this.ses(); return L.length + '|' + L.reduce((a, q) => a + q.tok, 0) + '|' + new Set(L.map(q => q.proj)).size; },
  // Цвет вершин: тёмный чирок → зелёный → жёлтый → белый
  col(t) {
    const S = [[0, .024, .188, .165], [.45, .122, .749, .478], [.75, 1, .8, .267], [1, 1, 1, 1]];
    let i = 0; while (i < 2 && t > S[i + 1][0]) i++;
    const a = S[i], b = S[i + 1], f = Math.min(1, Math.max(0, (t - a[0]) / (b[0] - a[0])));
    return [a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f, a[3] + (b[3] - a[3]) * f];
  },
  // Линии высот: marching squares по сетке высот на одном уровне
  contours(heights, level) {
    const { WS, R } = this, gc = R + 1, half = WS / 2, cell = WS / R, seg = [];
    for (let gz = 0; gz < R; gz++) for (let gx = 0; gx < R; gx++) {
      const h00 = heights[gz * gc + gx], h10 = heights[gz * gc + gx + 1], h01 = heights[(gz + 1) * gc + gx], h11 = heights[(gz + 1) * gc + gx + 1];
      const code = (h00 >= level ? 1 : 0) | (h10 >= level ? 2 : 0) | (h01 >= level ? 4 : 0) | (h11 >= level ? 8 : 0);
      if (code === 0 || code === 15) continue;
      const x0 = gx * cell - half, z0 = gz * cell - half, y = level + .06;
      const lx = (ha, hb) => x0 + (level - ha) / (hb - ha || 1) * cell;
      const lz = (ha, hb) => z0 + (level - ha) / (hb - ha || 1) * cell;
      const tp = [lx(h00, h10), y, z0], bt = [lx(h01, h11), y, z0 + cell];
      const lf = [x0, y, lz(h00, h01)], rt = [x0 + cell, y, lz(h10, h11)];
      const add = (a, b) => seg.push(a[0], a[1], a[2], b[0], b[1], b[2]);
      switch (code) {
        case 1: case 14: add(tp, lf); break;
        case 2: case 13: add(tp, rt); break;
        case 3: case 12: add(lf, rt); break;
        case 4: case 11: add(lf, bt); break;
        case 6: case 9: add(tp, bt); break;
        case 7: case 8: add(rt, bt); break;
        case 5: add(tp, lf); add(rt, bt); break;
        case 10: add(tp, rt); add(lf, bt); break;
      }
    }
    return seg;
  },
  build() {
    drop(this.g); this.g.position.y = -1.2; this.in = new THREE.Group(); this.in.scale.setScalar(.55); this.g.add(this.in);
    const { WS, R } = this, gc = R + 1, cell = WS / R, half = WS / 2;
    const L = this.ses();
    // Проекты: острова по кругу (1 — в центре, 2 — слева/справа)
    const byP = new Map();
    for (const q of L) { if (!byP.has(q.proj)) byP.set(q.proj, []); byP.get(q.proj).push(q); }
    const names = [...byP.keys()], n = names.length, cr = WS * .28;
    this.centers = names.map((proj, i) => {
      let cx = 0, cz = 0;
      if (n === 2) cx = (i === 0 ? -1 : 1) * cr * .7;
      else if (n > 2) { const an = (i / n) * Math.PI * 2 - Math.PI / 2; cx = Math.cos(an) * cr; cz = Math.sin(an) * cr; }
      return { proj, cx, cz, key: byP.get(proj)[0].key };
    });
    // Гауссово поле высот: сессии внутри острова по времени, вершины — пики
    const heights = new Float32Array(gc * gc);
    this.peaks = [];
    const maxTok = Math.max(1, ...L.map(q => q.tok));
    const sG = (this.SIG / WS) * R, sG2 = sG * sG, inf = Math.ceil(sG * 3);
    for (const pc of this.centers) {
      const arr = byP.get(pc.proj), m = arr.length, rad = Math.min(10, Math.max(3, 2 + m * 1.5));
      for (let i = 0; i < m; i++) {
        const q = arr[i];
        let ox = 0, oz = 0;
        if (m > 1) { const tt = i / (m - 1); ox = (tt - .5) * rad * 1.6; oz = (i % 2 ? 1 : -1) * rad * .15; }
        const wx = pc.cx + ox, wz = pc.cz + oz;
        const gx = Math.max(0, Math.min(R, Math.round(((wx + half) / WS) * R)));
        const gz = Math.max(0, Math.min(R, Math.round(((wz + half) / WS) * R)));
        const amp = (.15 + q.tok / maxTok * .85) * this.HS;
        for (let z = Math.max(0, gz - inf); z <= Math.min(R, gz + inf); z++)
          for (let x = Math.max(0, gx - inf); x <= Math.min(R, gx + inf); x++) {
            const dx = x - gx, dz = z - gz;
            heights[z * gc + x] += amp * Math.exp(-(dx * dx + dz * dz) / (2 * sG2));
          }
        this.peaks.push({ p: new THREE.Vector3(gx * cell - half, heights[gz * gc + gx], gz * cell - half), key: q.key, tokens: q.tok, proj: q.proj });
      }
    }
    let maxH = 0; for (let i = 0; i < heights.length; i++) if (heights[i] > maxH) maxH = heights[i];
    this.nProj = n; this.nSes = L.length; this.tot = L.reduce((a, q) => a + q.tok, 0);
    // a) Поверхность с цветом вершин
    const geo = new THREE.PlaneGeometry(WS, WS, R, R).rotateX(-Math.PI / 2);
    const pos = geo.attributes.position, colr = new Float32Array(pos.count * 3);
    for (let v = 0; v < pos.count; v++) {
      const h = heights[v]; pos.setY(v, h);
      const c = this.col(maxH ? h / maxH : 0);
      colr[v * 3] = c[0]; colr[v * 3 + 1] = c[1]; colr[v * 3 + 2] = c[2];
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colr, 3));
    this.in.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: .28, depthWrite: false, side: THREE.DoubleSide })));
    // b) Каркас той же поверхности (разрешение 48, берёт ближайшие вершины полной сетки)
    const W = 48, wc = W + 1, wg = new THREE.PlaneGeometry(WS, WS, W, W).rotateX(-Math.PI / 2);
    const wp = wg.attributes.position;
    for (let v = 0; v < wp.count; v++) wp.setY(v, heights[Math.floor(v / wc) * 2 * gc + (v % wc) * 2] + .05);
    this.in.add(new THREE.Mesh(wg, new THREE.MeshBasicMaterial({ color: '#22aa77', wireframe: true, transparent: true, opacity: .22 })));
    // c) Линии высот: 12 уровней, каждый 4-й ярче
    if (maxH > 0) for (let i = 1; i <= 12; i++) {
      const level = (i / 13) * maxH, seg = this.contours(heights, level);
      if (!seg.length) continue;
      const t = level / maxH, major = i % 4 === 0;
      const c = t < .4 ? '#00cc88' : t < .7 ? '#88aa22' : t < .9 ? '#ccaa00' : '#ffcc44';
      this.in.add(new THREE.LineSegments(
        new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(seg, 3)),
        new THREE.LineBasicMaterial({ color: c, transparent: true, opacity: major ? .5 + t * .3 : .2 + t * .25 })));
    }
    this.sig = this.sigNow();
  },
  update(dt, t) {
    this.g.rotation.y += dt * .03;
    // Перестройка не чаще раза в 2 секунды, проверка подписи раз в 60 кадров
    if ((this._n = (this._n || 0) + 1) % 60 === 0) {
      const s = this.sigNow();
      if (s !== this.sig && performance.now() - (this.at || 0) > 2000) { this.at = performance.now(); this.build(); }
    }
    look(Math.sin(t * .06) * 2, 6.5, 9.5, 0, -1.6, 0);
  },
  event() { },
  anchor() { return ZERO; },
  // Мировые координаты (группа вращается каждый кадр)
  w(v) { return this.in.localToWorld(v.clone()); },
  labels() {
    const L = [];
    for (const q of [...this.peaks].sort((a, b) => b.tokens - a.tokens).slice(0, 10)) {
      const p = this.w(q.p); p.y += .4;
      L.push({ p, x: `${q.proj} · ${fmt(q.tokens)}`, o: { k: 'own', v: q.key } });
    }
    for (const pc of this.centers) L.push({ p: this.w(new THREE.Vector3(pc.cx, 0, pc.cz)), x: pc.proj, o: { k: 'own', v: pc.key }, dim: 1 });
    return L;
  },
  picks() { return this.peaks.map(q => ({ p: this.w(q.p), o: { k: 'own', v: q.key }, r: 1 })); },
  ray() { return null; },
  info() { return `РЕЛЬЕФ / ${this.nProj || 0} проектов · ${this.nSes || 0} сессий · ${fmt(this.tot || 0)} токенов`; }
};