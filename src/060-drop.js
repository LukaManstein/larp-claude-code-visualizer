// ---------- Milkdrop (Butterchurn, github.com/jberg/butterchurn, MIT): живой фон под музыку ----------
const MD = { c: el('canvas'), viz: null, wave: new Uint8Array(1024).fill(128), names: [], i: -1, bar: -1, on: 1, name: '' }; MD.c.id = 'md'; $('stage').insertBefore(MD.c, $('lz'));
try { MD.on = localStorage.md === '0' ? 0 : 1; } catch { }
// пресеты с самыми «клубными» эффектами идут первыми, остальные — по кругу
const MD_TOP = /(Flexi|Geiss|martin|Rovastar|Aderrasi|shifter|Zylot|Eo\.S|fiShbRaiN|Krash|Unchained|Stahlregen|Idiot|Phat|yin|cope|suksma|Nitorami|Cope|Illusion|ORB)/i;
function mdInit() {
  const B = window.butterchurn?.default || window.butterchurn, P = { ...(window.butterchurnPresets?.getPresets?.() || window.butterchurnPresets?.default?.getPresets?.() || {}), ...(window.butterchurnPresetsExtra?.getPresets?.() || window.butterchurnPresetsExtra?.default?.getPresets?.() || {}) };
  if (!B?.createVisualizer || !Object.keys(P).length) return false; MD.P = P; const names = Object.keys(P); MD.names = [...names.filter(n => MD_TOP.test(n)), ...names.filter(n => !MD_TOP.test(n))].sort(() => Math.random() - .5);
  MD.ctx = new (window.AudioContext || window.webkitAudioContext)(); const w = stage.clientWidth, h = stage.clientHeight; MD.c.width = w; MD.c.height = h;
  MD.viz = B.createVisualizer(MD.ctx, MD.c, { width: w, height: h, pixelRatio: 1, textureRatio: 1 }); mdNext(0); return true;
}
function mdNext(blend = 2.7) { if (!MD.viz) return; MD.i = (MD.i + 1) % MD.names.length; MD.name = MD.names[MD.i]; MD.viz.loadPreset(MD.P[MD.name], blend); }
function mdWave(b64) { const s = atob(b64); for (let i = 0; i < s.length && i < 1024; i++) MD.wave[i] = s.charCodeAt(i); MD.t = performance.now(); }
function mdFrame(dt) {
  const on = MD.on && playing(); MD.c.style.opacity = on ? (.12 + BEAT.mood * .07 + BEAT.pulse * .03).toFixed(2) : '0'; if (!on) return;
  if (MD.hue !== palA()) { MD.hue = palA(); const h = {}; new THREE.Color(palA()).getHSL(h); MD.c.style.filter = `grayscale(1) sepia(1) hue-rotate(${Math.round(h.h * 360 - 38)}deg) saturate(2.2) brightness(.7) contrast(1.15)`; } // одна палитра: эффекты в цвете сцены
  if (!MD.viz && !mdInit()) return; const w = stage.clientWidth, h = stage.clientHeight; if (MD.c.width !== w || MD.c.height !== h) { MD.c.width = w; MD.c.height = h; MD.viz.setRendererSize(w, h); }
  const bar = Math.floor(BEAT.n / 4); if (bar !== MD.bar) { if (MD.bar >= 0 && bar % 16 === 0) mdNext(); MD.bar = bar; }
  if (performance.now() - (MD.t || 0) > 400) mdSynth(); // старый сервер без волны: собираем её из частот
  MD.viz.render({ audioLevels: { timeByteArray: MD.wave, timeByteArrayL: MD.wave, timeByteArrayR: MD.wave } });
}
// новый трек — новый пресет
mediaIn = (f => m => { const k = (m.title || '') + (m.artist || ''); if (k && k !== MD.track) { if (MD.track) mdNext(1.5); MD.track = k; } f(m); })(mediaIn);
addEventListener('keydown', e => { if (e.target.closest?.('input,textarea,.xterm')) return; if (e.key === 'v' || e.key === 'м') mdNext(1); if (e.key === 'V' || e.key === 'М') { MD.on ^= 1; keep('md', MD.on); alertBar(MD.on ? 'Milkdrop включён' : 'Milkdrop выключен'); } });
const MD_F = Array.from({ length: 24 }, (_, k) => 30 * Math.pow(533, (k + .5) / 24)), MD_PH = MD_F.map(() => Math.random() * 6.28); let mdT = 0;
function mdSynth() { mdT += 1024 / 48000; const amp = Math.min(1, AU.r * 1.6 + BEAT.kick * .4), sp = AU.sp, tot = sp.reduce((a, v) => a + v, 0) || 1; for (let i = 0; i < 1024; i++) { const t = mdT + i / 48000; let s = 0; for (let k = 0; k < 24; k++) if (sp[k] > .05) s += sp[k] * Math.sin(6.2832 * MD_F[k] * t + MD_PH[k]); MD.wave[i] = Math.max(0, Math.min(255, 128 + s / tot * amp * 230)); } }
