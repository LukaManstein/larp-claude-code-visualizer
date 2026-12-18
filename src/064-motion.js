// ---------- движение в ритме: камера делает ходы по тактам, а не крутится на месте ----------
const MO = { bar: -1, user: 0, base: null };
['pointerdown', 'wheel'].forEach(k => stage.addEventListener(k, () => { MO.user = performance.now(); MO.base = null; }, { passive: true }));
function motion(dt) {
  if (!playing() || V.drag || performance.now() - MO.user < 5000) { if (MO.base != null && !V.drag && performance.now() - MO.user >= 5000) V.zt = MO.base; MO.base = null; return; }
  if (MO.base == null) MO.base = V.zt;
  const bar = Math.floor(BEAT.n / 4), m = BEAT.mood;
  if (bar !== MO.bar) { // новый такт: толчок поворота; каждые 4 такта — смена направления и наклона
    MO.bar = bar; const dir = Math.floor(bar / 4) % 2 ? -1 : 1; V.vy += dir * (.18 + m * .22);
    if (bar % 4 === 0) V.vp += (Math.random() - .5) * .16;
  }
  V.zt = MO.base * (1 - .09 * Math.sin((BEAT.n + BEAT.phase) / 8 * Math.PI)); // наезд и отъезд за 2 такта
}
// ---------- карта яркости для ASCII-фона: волна в такт, рябь от бочки, тёмные края ----------
function bgMask(cols, rows) {
  const M = bgMask.M && bgMask.M.length === cols * rows ? bgMask.M : (bgMask.M = new Float32Array(cols * rows)), on = playing() ? 1 : 0;
  const fx = ((BEAT.n % 8) + BEAT.phase) / 8 * 1.4 - .2, rr = (1 - BEAT.pulse) * .75, p = BEAT.pulse;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const u = c / cols, v = r / rows, dx = u - .5, dy = (v - .5) * .6, d = Math.sqrt(dx * dx + dy * dy);
    const wave = Math.exp(-((u - fx) ** 2) / .012), ring = Math.exp(-((d - rr) ** 2) / .0025) * p, vig = Math.max(0, 1 - d * 1.5);
    M[r * cols + c] = (.25 + .75 * vig) * (.35 + on * (.65 * wave + .9 * ring));
  }
  return M;
}
