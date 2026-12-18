// ---------- темп трека: BPM по ударам бочки, фаза доли и такта ----------
Object.assign(BEAT, { bpm: 0, per: 0, t0: 0, phase: 0, n: 0, pulse: 0 });
function bpmTick(now) {
  const b = BEAT.beats; if (b.length < 6) { BEAT.bpm *= .995; return; } const iv = []; for (let i = 1; i < b.length; i++) { let d = b[i] - b[i - 1]; while (d > 750) d /= 2; while (d < 330) d *= 2; iv.push(d); } iv.sort((a, c) => a - c);
  const med = iv[iv.length >> 1], bpm = 60000 / med; BEAT.bpm = BEAT.bpm ? BEAT.bpm + (bpm - BEAT.bpm) * .15 : bpm; BEAT.per = 60000 / BEAT.bpm;
}
const tempo = () => playing() && BEAT.bpm ? BEAT.bpm / 120 * (1 + BEAT.mood * .6) : 0;
function beatClock(dt) {
  const now = performance.now(); if (frameN % 15 === 0) bpmTick(now); if (!BEAT.per) { BEAT.pulse *= .9; return; }
  if (BEAT.last > BEAT.t0) { BEAT.t0 = BEAT.last; } // удар бочки подтягивает фазу
  const ph = ((now - BEAT.t0) / BEAT.per), n = Math.floor(ph); BEAT.phase = ph - n; if (n !== BEAT.pn) { BEAT.pn = n; if (n > 0) BEAT.n++; } if (BEAT.last === BEAT.t0 && now - BEAT.last < 40) BEAT.n = (BEAT.n | 3) + 1 - (BEAT.n % 4 === 0 ? 4 : 0);
  BEAT.pulse = playing() ? Math.pow(1 - BEAT.phase, 3) : BEAT.pulse * .9;
}
// ---------- всё на сцене дышит в такт: точки, линии, свечение, вращение ----------
function groove(s, dt) {
  if (!s?.g) return; const on = playing() ? 1 : 0, p = BEAT.pulse, m = BEAT.mood; if (!s.mats || frameN % 120 === 0) { s.mats = new Set(); s.g.traverse(o => { const ms = Array.isArray(o.material) ? o.material : o.material ? [o.material] : []; ms.forEach(q => s.mats.add(q)); }); }
  for (const q of s.mats) {
    const u = q.userData; if (u.s0 === undefined) { u.s0 = q.size ?? null; u.o0 = q.opacity; }
    if (u.s0 != null) q.size = u.s0 * (1 + on * p * .15);
    if (q.transparent && u.o0 != null) q.opacity = u.o0;
    if (q.uniforms?.uBeat) q.uniforms.uBeat.value = on * p;
  }
  s.g.scale.setScalar(1); s.g.rotation.z = 0;
}
// ---------- информация на пустых местах сцены ----------
const MH = el('div'); MH.id = 'mhud'; $('stage').insertBefore(MH, $('labels')); const box = (c, tip, o) => { const d = el('div', 'mh ' + c); d.dataset.tip = tip; if (o) d.onclick = e => open(o, e); MH.append(d); return d; };
const HB = { tr: box('tr', 'Темп трека, доля такта, настроение — щёлкните для подробностей', { k: 'media', v: 'media' }), lm: box('lm', 'Эта сессия Claude: вызовы, файлы, токены, последние шаги', { k: 'chat', v: 'chat' }), rm: box('rm', 'Частоты звука: бас, низ, середина, верх'), br: box('br', 'Компьютер — щёлкните для подробностей', { k: 'sys', v: 'sys' }) };
const hmeter = (t, v, txt) => `<div class="mr"><span>${t}</span><i><b style="width:${Math.round(Math.min(1, v || 0) * 100)}%"></b></i><em>${txt}</em></div>`;
function mhud() {
  const on = playing(), m = MEDIA, bn = BEAT.n % 4, W = stage.clientWidth, H = stage.clientHeight; MH.classList.toggle('on', on);
  MH.classList.toggle('s1', W < 1000 || H < 560); MH.classList.toggle('s2', W < 720 || H < 420); // маленький экран: меньше блоков
  $('panels').dataset.st = S.err && S.calls.at(-1)?.st === 'err' ? 'err' : G.own.size && [...G.own.values()].some(o => state(o) === 'wait') ? 'wait' : [...G.own.values()].some(o => state(o) === 'busy') ? 'busy' : 'idle';
  HB.tr.innerHTML = `<div class="bpm">${on && BEAT.bpm ? Math.round(BEAT.bpm) : '—'}<small>BPM</small></div><div class="dots">${[0, 1, 2, 3].map(i => `<i class="${on && i === bn ? 'hit' : ''}"></i>`).join('')}</div><div class="mt">${on ? 'ТАКТ ' + (Math.floor(BEAT.n / 4) + 1) + ' · ' + moodName() : 'ТИШИНА'}</div>`;
  const us = [...S.usage.values()].filter(u => !u.a), out = us.reduce((a, u) => a + (u.out || 0), 0), last = us.at(-1), ctx = last ? last.inp + last.cr + last.cw : 0, ev = S.ev.filter(e => e.k === 'tool').slice(-6).reverse();
  HB.lm.innerHTML = `<h5>СЕССИЯ</h5><div class="kv2"><b>${S.calls.length}</b>вызовов<b>${S.files.size}</b>файлов<b>${S.err}</b>ошибок<b>${fmt(out)}</b>ток. ответа<b>${fmt(ctx)}</b>контекст<b>${S.tools.size}</b>инструм.</div><h5>ШАГИ</h5>${ev.map((e, i) => `<div class="st" style="opacity:${1 - i * .14}">${esc(verb(G.calls.get(e.id) || e)).slice(0, 46)}</div>`).join('')}`;
  HB.rm.innerHTML = `<h5>ЧАСТОТЫ</h5>${hmeter('БАС', AU.b, Math.round(AU.b * 100))}${hmeter('НИЗ', AU.lm, Math.round(AU.lm * 100))}${hmeter('СЕР', AU.mi, Math.round(AU.mi * 100))}${hmeter('ВЕРХ', AU.hi, Math.round(AU.hi * 100))}${hmeter('ЭНЕР', BEAT.mood, Math.round(BEAT.mood * 100) + '%')}`;
  const s = SYS.now; HB.br.innerHTML = s ? `<h5>ЖЕЛЕЗО</h5>${['cpu', 'gpu', 'gtemp', 'ctemp'].filter(k => MET[k]).map(k => hmeter(({ cpu: 'ЦП', gpu: 'ВИДЕО', gtemp: 't° ВИДЕО', ctemp: 't° ДИСК C' })[k], (MET[k].pct?.(s) ?? 0) / 100, MET[k].val(s))).join('')}` : '';
}
const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
