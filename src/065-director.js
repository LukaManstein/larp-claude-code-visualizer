// ---------- режиссёр: каждые ~30 с (64 доли) сцена получает новую «партитуру» ----------
// Одна часть объектов отвечает за бас, другая за середину, третья за верха, одна уходит и потом возвращается;
// иногда включаются следы, иногда цвет сдвигается на соседний оттенок. Партитуры каждый раз разные.
const DIR = { ph: -2, scene: null, roles: [], trail: 0, trailT: 0, hue: 0, hueT: 0, pass: null, loud: 0 };
const ENVS = [ // формы отклика: удар, дыхание, ступенька, качание по тактам
  () => BEAT.pulse, () => Math.sin(BEAT.phase * Math.PI), () => BEAT.pulse > .6 ? 1 : 0, () => .5 + .5 * Math.sin((BEAT.n + BEAT.phase) * Math.PI / 2)];
import(location.origin + '/vendor/three/examples/jsm/postprocessing/AfterimagePass.js').then(({ AfterimagePass }) => { DIR.pass = new AfterimagePass(0); composer.insertPass(DIR.pass, 1); }).catch(() => { });
function dirParts(s) { const L = []; s.g.traverse(o => { if (o !== s.g && (o.isPoints || o.isLine || o.isLineSegments || o.isMesh) && !o.userData.noDir) L.push(o); }); return L; }
function dirReset() { for (const r of DIR.roles) { const o = r.o, b = o.userData.d0; if (!b || o.userData.dyn) continue; o.scale.copy(b.s); o.rotation.copy(b.r); } DIR.roles = []; }
function dirAssign() {
  dirReset(); const parts = dirParts(cur).sort(() => Math.random() - .5); if (!parts.length) return; const pick = () => parts.shift(), env = () => ENVS[Math.floor(Math.random() * ENVS.length)];
  const add = (o, kind, band) => { if (!o) return; o.userData.d0 = { s: o.scale.clone(), r: o.rotation.clone() }; o.userData.dyn = 0; o.userData.last = null; DIR.roles.push({ o, kind, band, env: env(), k: 0, ax: ['x', 'y', 'z'][Math.floor(Math.random() * 3)] }); };
  add(pick(), 'punch', 'b'); add(pick(), 'sway', 'mi'); if (parts.length > 2) add(pick(), 'shimmer', 'hi'); if (parts.length > 3 && Math.random() < .6) add(pick(), 'leave', '');
  DIR.trail = Math.random() < .4 ? .82 + Math.random() * .1 : 0; // следы — примерно в каждой третьей партитуре
  DIR.hue = Math.random() < .35 ? (Math.random() < .5 ? -1 : 1) * (12 + Math.random() * 16) : 0; // соседний оттенок, без резких смен
}
function director(dt) {
  if (!cur) return; const on = playing(), ph = on ? Math.floor(BEAT.n / 64) : -1;
  DIR.loud = DIR.loud * .995 + BEAT.loud * .005; const drop = on && BEAT.loud > DIR.loud * 1.6 && BEAT.pulse > .9 && performance.now() - (DIR.at || 0) > 12000; // резкий рост громкости — тоже смена
  if (ph !== DIR.ph || DIR.scene !== cur || drop) { DIR.ph = ph; DIR.scene = cur; DIR.at = performance.now(); if (on) dirAssign(); else { dirReset(); DIR.trail = 0; DIR.hue = 0; } }
  for (const r of DIR.roles) {
    const o = r.o, b = o.userData.d0; if (!b || o.userData.dyn) continue; if (o.userData.last && !o.scale.equals(o.userData.last)) { o.userData.dyn = 1; continue; } // объект двигает сама сцена — не мешаем
    const e = r.env(), lv = r.band ? AU[r.band] : 0; r.k += ((r.kind === 'leave' ? 1 : 0) - r.k) * Math.min(1, dt * .35);
    if (r.kind === 'punch') o.scale.copy(b.s).multiplyScalar(1 + e * lv * .35);
    else if (r.kind === 'sway') { o.rotation.copy(b.r); o.rotation[r.ax] += Math.sin(performance.now() / 1000 * (.6 + lv * 2)) * .12 * (.3 + lv); }
    else if (r.kind === 'shimmer') o.scale.copy(b.s).multiplyScalar(1 + (lv - .3) * .12);
    else if (r.kind === 'leave') o.scale.copy(b.s).multiplyScalar(Math.max(.001, 1 - r.k * .999)); // уходит за ~6 с и вернётся со следующей партитурой
    o.userData.last = o.scale.clone();
  }
  DIR.trailT += (DIR.trail - DIR.trailT) * Math.min(1, dt * .8); if (DIR.pass) DIR.pass.uniforms.damp.value = DIR.trailT;
  DIR.hueT += (DIR.hue - DIR.hueT) * Math.min(1, dt * .25); const gl = $('gl'), f = (gl.dataset.f || '') + (Math.abs(DIR.hueT) > .5 ? ` hue-rotate(${DIR.hueT.toFixed(1)}deg)` : ''); if (gl.style.filter !== f) gl.style.filter = f;
}
