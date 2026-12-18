// ---------- ASCII-визуализатор: картинка Milkdrop пересобирается из символов, в цветах интерфейса ----------
const AS = { c: el('canvas'), s: el('canvas'), mode: 1, cw: 7, ch: 11 }; AS.c.id = 'asc'; $('stage').insertBefore(AS.c, $('lz')); AS.x = AS.c.getContext('2d'); AS.sx = AS.s.getContext('2d', { willReadFrequently: true });
try { AS.mode = localStorage.ascii == null ? 2 : +localStorage.ascii || 0; } catch { AS.mode = 2; } // 0 — Milkdrop, 1 — Milkdrop символами, 2 — Pulsar символами
const RAMP = '.·:;-=+*xo%#@', BARS = ' ▁▂▃▄▅▆▇█';
function asciiFrame(dt) {
  const pz = AS.mode === 2, src = pz ? PZ.c : MD.c, on = playing() && (pz ? pzFrame(dt || .016) : AS.mode && MD.viz && MD.on); AS.c.style.display = on ? '' : 'none'; MD.c.style.visibility = on || pz ? 'hidden' : ''; if (!on || frameN % 2) return;
  const W = stage.clientWidth, H = stage.clientHeight, cols = Math.floor(W / AS.cw), rows = Math.floor(H / AS.ch); if (AS.c.width !== W || AS.c.height !== H) { AS.c.width = W; AS.c.height = H; }
  AS.s.width = cols; AS.s.height = rows; AS.sx.drawImage(src, 0, 0, cols, rows); const d = AS.sx.getImageData(0, 0, cols, rows).data, x = AS.x;
  x.clearRect(0, 0, W, H); x.font = `bold ${AS.ch}px "Cascadia Mono",Consolas,monospace`; x.textBaseline = 'top';
  const a = getComputedStyle(document.documentElement).getPropertyValue('--a').trim() || '#ff3d8b', lv = [[], [], [], [], []]; // 5 уровней яркости — 5 цветов, рисуем пачками
  const N = cols * rows, Lm = new Float32Array(N); for (let j = 0; j < N; j++) Lm[j] = (d[j * 4] * .3 + d[j * 4 + 1] * .55 + d[j * 4 + 2] * .15) / 255; const srt = Lm.slice().sort(), lo = pz ? .06 : srt[Math.floor(N * (.72 - BEAT.mood * .1))], hi = pz ? Math.max(.3, srt[Math.floor(N * .998)]) : srt[Math.floor(N * .995)] + 1e-3;
  const MK = bgMask(cols, rows);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const v = Math.min(1, ((Lm[r * cols + c] - lo) / (hi - lo) + .05) * MK[r * cols + c]); if (v < .04) continue; const ch = RAMP[Math.min(RAMP.length - 1, Math.floor(v * RAMP.length))]; lv[Math.min(4, Math.floor(v * 5))].push(ch, c * AS.cw, r * AS.ch); }
  const cols5 = [a + '12', a + '26', a + '44', a + '77', '#ffd1e477']; lv.forEach((q, k) => { x.fillStyle = cols5[k]; for (let i = 0; i < q.length; i += 3) x.fillText(q[i], q[i + 1], q[i + 2]); });
  // спектр символами по низу и бегущая строка с темпом
  const hR = 0;
  x.fillStyle = '#ffffffcc'; const tag = ` ${Math.round(BEAT.bpm || 0)} BPM :: ${moodName()} :: ${(MEDIA.artist || '')} — ${(MEDIA.title || '')} :: ${MD.name} ::`, off = Math.floor(performance.now() / 90) % tag.length; x.fillText((tag + tag).slice(off, off + cols), 0, H - (hR + 1) * AS.ch - 8);
}
mdFrame = (f => dt => { if (AS.mode !== 2) f(dt); else MD.c.style.opacity = '0'; asciiFrame(dt); })(mdFrame);
addEventListener('keydown', e => { if (e.target.closest?.('input,textarea,.xterm')) return; if (e.key === 'b' || e.key === 'и') { AS.mode = (AS.mode + 1) % 3; keep('ascii', AS.mode); alertBar(['Обычный Milkdrop', 'Milkdrop символами', 'Pulsar символами'][AS.mode]); } });

// ---------- чат сразу на экране: текущая (последняя активная) сессия, закреплён рядом с терминалами ----------
const chatSes = () => sel || [...S.ev].reverse().find(e => e.k === 'prompt' && !e.a)?.s || '';
setTimeout(() => { let k = 1; try { k = localStorage.chatAuto !== '0'; } catch { } if (k && !wins.has('chat:chat')) { const w = open({ k: 'chat', v: 'chat' }); if (w) dockWin('chat:chat'); } }, 2500);
