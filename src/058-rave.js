// ---------- техно-визуализатор: бочка, середина, верха из настоящего звука колонок ----------
const AU = { b: 0, lm: 0, mi: 0, hi: 0, r: 0, s: new Array(24).fill(0), mx: { b: .05, lm: .02, mi: .01, hi: .005, r: .02 }, bAvg: 0, prevB: 0, sp: new Array(24).fill(0) };
function auIn(o) {
  const now = performance.now(); BEAT.t = now; if (o.r == null) return beatIn(o.p || 0); const n = {}; for (const k of ['b', 'lm', 'mi', 'hi', 'r']) { AU.mx[k] = Math.max(AU.mx[k] * .9985, o[k], k === 'r' ? .01 : .002); n[k] = Math.min(1, o[k] / AU.mx[k]); AU[k] = AU[k] * .4 + n[k] * .6; }
  (o.s || []).forEach((v, i) => { const m = Math.max(...o.s, 1e-4); AU.sp[i] = Math.max(v / m, AU.sp[i] * .8); });
  const b = n.b, flux = Math.max(0, b - AU.prevB); AU.prevB = b; AU.bAvg = AU.bAvg * .93 + b * .07;
  BEAT.lvl = Math.max(n.r, BEAT.lvl * .8); BEAT.avg = BEAT.avg * .97 + n.r * .03; BEAT.h.push(b); BEAT.h.shift(); BEAT.loud = BEAT.loud * .99 + (o.r > .004 ? n.r : 0) * .01; BEAT.flux = BEAT.flux * .97 + (flux + n.hi * .3) * .03; BEAT.beats = BEAT.beats.filter(t => now - t < 8000);
  if (BEAT.on && b > AU.bAvg * 1.25 + .08 && flux > .12 && now - BEAT.last > 190) { BEAT.last = now; BEAT.kick = 1; BEAT.beats.push(now); BEAT.bar = ((BEAT.bar || 0) + 1) % 16; moodBeat(b); }
}
const lz = el('canvas'); lz.id = 'lz'; $('stage').insertBefore(lz, $('labels')); const lx = lz.getContext('2d');
function rave(dt, t) {
  mdFrame(dt); lz.style.display = 'none'; return; const on = playing(); lz.style.display = on ? '' : 'none'; if (!on) { cur.g.scale.setScalar(1); return; }
  const W = stage.clientWidth, H = stage.clientHeight; if (lz.width !== W || lz.height !== H) { lz.width = W; lz.height = H; } const x = lx, m = BEAT.mood, k = BEAT.kick, b = AU.b, mi = AU.mi, hi = AU.hi;
  cur.g.scale.setScalar(1 + k * (.04 + m * .06)); x.clearRect(0, 0, W, H); x.globalCompositeOperation = 'lighter';
  const hue = m > .6 ? (BEAT.bar % 4 === 0 ? 0 : (350 + Math.sin(t * .7) * 20)) : (190 + (BEAT.bar || 0) * 22.5 + t * 8) % 360, col = (a, l = 60, h = hue) => `hsla(${h},100%,${l}%,${a})`;
  // мягкое свечение снизу и из центра на бочку
  let g = x.createRadialGradient(W / 2, H * .55, 0, W / 2, H * .55, Math.max(W, H) * .7); g.addColorStop(0, col(.10 + b * .22)); g.addColorStop(1, col(0)); x.fillStyle = g; x.fillRect(0, 0, W, H);
  g = x.createLinearGradient(0, H, 0, H * .55); g.addColorStop(0, col(.12 + b * .3, 55, (hue + 40) % 360)); g.addColorStop(1, col(0)); x.fillStyle = g; x.fillRect(0, H * .55, W, H * .45);
  // стробоскоп на сильных ударах при агрессии
  if (m > .55 && k > .75) { x.globalCompositeOperation = 'source-over'; x.fillStyle = `rgba(255,255,255,${(.04 + m * .06) * k})`; x.fillRect(0, 0, W, H); }
}


// ---------- наш чат: запросы, ответы Claude и его шаги, живьём ----------
TITLES.chat = () => 'Чат · ' + (chatSes() ? sesName(chatSes()) : 'ждёт сообщений'); SIZE.chat = [560, 640];
fillers.chat = (o, w) => {
  const u = w.st; if (!u.list || u.ses !== chatSes()) {
    u.ses = chatSes(); u.scrolled = 0; w.t && (w.t.textContent = title(o)); u.last = 0; u.list = el('div', 'chatlog'); u.in = el('textarea'); u.in.placeholder = 'Сообщение в эту сессию (Enter — отправить)'; u.note = el('div', 'dim'); w.bd.classList.add('flex');
    u.in.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); const t = [...tiles.values()].find(t => t.sid === u.ses), v = u.in.value.trim(); if (!t || !v) return; tx({ m: 'in', i: t.i, d: v }); setTimeout(() => tx({ m: 'in', i: t.i, d: '\r' }), 80); u.in.value = ''; } };
    w.sig = '';
  }
  if (!u.wh) { u.wh = 1; const chk = () => setTimeout(() => { u.manual = u.list.scrollTop + u.list.clientHeight < u.list.scrollHeight - 60; }, 50); u.list.addEventListener('wheel', chk); u.list.addEventListener('pointerdown', chk); }
  if (!u.manual && u.list.isConnected) u.list.scrollTop = u.list.scrollHeight;
  const t = [...tiles.values()].find(t => t.sid === u.ses); u.in.style.display = t ? '' : 'none'; u.note.textContent = t ? '' : 'Писать можно в сессии, открытые в терминалах Neuro. Эта сессия только показывается.';
  const ev = S.ev.filter(e => e.i > u.last && (e.k === 'prompt' || e.k === 'text' || e.k === 'tool') && !e.a && (!u.ses || e.s === u.ses)), live = u.last > 0, stick = u.list.scrollTop + u.list.clientHeight > u.list.scrollHeight - 40;
  for (const e of ev.slice(-150)) {
    let d; if (e.k === 'prompt') { d = el('div', 'bub me'); d.append(el('u', '', 'ВЫ · ' + clock(e.t).slice(0, 5)), el('div', '', e.full || e.x)); }
    else if (e.k === 'text') { d = el('div', 'bub ai'); const md = mdRender(e.full || e.x); d.append(el('u', '', 'CLAUDE · ' + clock(e.t).slice(0, 5)), md); if (live) { md.classList.add('typein'); } }
    else { const c = G.calls.get(e.id); d = el('div', 'step lk', '⚙ ' + verb(c || e)); d.onclick = ev2 => open({ k: 'call', v: e.id }, ev2); const prev = u.list.lastElementChild; if (prev?.classList.contains('step')) { prev.classList.add('folded'); } }
    u.list.append(d); if (live) d.animate([{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], 300);
  }
  if (ev.length) { u.last = ev.at(-1).i; while (u.list.children.length > 400) u.list.firstChild.remove(); if (stick || !live) { u.list.scrollTop = 1e9; requestAnimationFrame(() => { u.list.scrollTop = 1e9; }); } }
  if (w.sig) return; return { st: 'done', sig: '1', out: [u.list, u.note, u.in] };
};

// ---------- снимки экрана: вставка из буфера (Win+Shift+S, потом Ctrl+V) и кнопка ----------
addEventListener('paste', e => { const fs = [...(e.clipboardData?.items || [])].filter(i => i.kind === 'file').map(i => i.getAsFile()).filter(Boolean); if (!fs.length) return; e.preventDefault(); fs.forEach((f, i) => { const id = 'p' + Date.now() + i; BLOBS.set(id, f.name && f.name !== 'image.png' ? f : new File([f], `Снимок ${new Date().toLocaleTimeString('ru')}.png`, { type: f.type })); open({ k: 'blob', v: id }); }); });
async function shotScreen() {
  let s; try { s = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false }); } catch { return; } const v = el('video'); v.srcObject = s; v.muted = true; await v.play(); await new Promise(r => setTimeout(r, 300));
  const c = el('canvas'); c.width = v.videoWidth; c.height = v.videoHeight; c.getContext('2d').drawImage(v, 0, 0); s.getTracks().forEach(t => t.stop()); c.toBlob(b => { const id = 's' + Date.now(); BLOBS.set(id, new File([b], `Экран ${new Date().toLocaleTimeString('ru')}.png`, { type: 'image/png' })); open({ k: 'blob', v: id }); }, 'image/png');
}
fillers.blob = (f => (o, w) => { const r = f(o, w); if (r && /^image\//.test(BLOBS.get(o.v)?.type || '')) r.out.splice(1, 0, (() => { const b = el('div', 'bts'); b.append(btn('СКАЧАТЬ PNG', () => { const a = el('a'); a.href = BLOBS.get(o.v).url; a.download = BLOBS.get(o.v).name; a.click(); }), btn('КОПИРОВАТЬ', async e => { try { await navigator.clipboard.write([new ClipboardItem({ [BLOBS.get(o.v).type]: BLOBS.get(o.v) })]); e.target.textContent = 'СКОПИРОВАНО'; } catch { e.target.textContent = 'НЕ ВЫШЛО'; } })); return b; })()); return r; })(fillers.blob);

window.NEURO = { AU, BEAT, get MEDIA() { return MEDIA; } };
