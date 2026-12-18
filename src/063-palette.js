// ---------- единая палитра: все сцены, фон, блоки и окна в одной гамме ----------
const THEMES = [
  { n: 'ПО СЦЕНАМ' },
  { n: 'РОЗОВЫЙ НЕОН', a: '#ff3d8b', b: '#ff9ec4' },
  { n: 'БИРЮЗА', a: '#2ff5c8', b: '#9effe6' },
  { n: 'ЯНТАРЬ', a: '#ffb547', b: '#ffd99a' },
  { n: 'ФИОЛЕТ', a: '#a77bff', b: '#d6c2ff' },
  { n: 'ЛЁД', a: '#7fd4ff', b: '#cdeeff' },
  { n: 'МОНОХРОМ', a: '#d8d8d8', b: '#ffffff', mono: 1 },
];
let PAL = 0; try { PAL = +localStorage.pal || 0; } catch { }
const palA = () => THEMES[PAL].a || cur?.a || '#ff3d8b';
function palApply() {
  const T = THEMES[PAL], gl = $('gl'), r = document.documentElement.style; if (!cur) return;
  if (!T.a) { gl.dataset.f = ''; r.setProperty('--a', cur.a); r.setProperty('--b', cur.b); ACC.set(cur.a); }
  else { const h1 = {}, h2 = {}; new THREE.Color(cur.a).getHSL(h1); new THREE.Color(T.a).getHSL(h2); gl.dataset.f = T.mono ? 'grayscale(1) brightness(.95)' : cur.selfPal ? '' : `hue-rotate(${Math.round((h2.h - h1.h) * 360)}deg)`; r.setProperty('--a', T.a); r.setProperty('--b', T.b); ACC.set(T.a); }
  for (const v of VIEWS?.values?.() || []) if (v.c) v.c.style.filter = gl.dataset.f;
  cur.recolor?.(); $('palb').textContent = 'ПАЛИТРА: ' + T.n;
}
show = (f => (i, user) => { f(i, user); palApply(); })(show);
$('palb').onclick = () => { PAL = (PAL + 1) % THEMES.length; keep('pal', PAL); palApply(); };
setTimeout(palApply, 0);
$('langb').onclick = () => { localStorage.lang = document.documentElement.lang === 'en' ? 'ru' : 'en'; const u = new URL(location.href); u.searchParams.delete('lang'); location.href = u.href; };
