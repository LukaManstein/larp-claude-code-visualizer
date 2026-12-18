// ---------- графики: одна функция рисует и маленькую панель, и большое окно ----------
const css = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim(); let pal = {};
const row = (a, b, bad, bar) => { const r = el('div', 'r'); r.append(el('em', bad ? 'bad' : '', a), el('span', '', b)); if (bar) { const u = el('u'); u.style.width = bar + 'px'; r.append(u); } return r; };
const BAD = '#ff5a4d', DIM = '#ffffff30';
const grid = (x, w, h, mx, f) => { if (h < 160) return; x.strokeStyle = '#ffffff14'; x.fillStyle = '#ffffff73'; for (let i = 0; i <= 4; i++) { const y = 10 + (h - 24) * i / 4; x.beginPath(); x.moveTo(0, y); x.lineTo(w, y); x.stroke(); x.fillText(f(mx * (1 - i / 4)), 3, y - 3); } };
const DRAW = {
  radial: { t: 'Инструменты: длина луча — число вызовов', f(x, w, h, hit, A, B) {
    const ts = [...S.tools].sort((a, b) => b[1].n - a[1].n).slice(0, 18), mt = Math.max(1, ...ts.map(t => t[1].n)), R = Math.min(w / 2 - 30, h / 2 - 12);
    ts.forEach(([n, t], i) => { const a = i / ts.length * 6.283 - 1.57 + performance.now() * 5e-5, r = R * (.3 + .7 * Math.sqrt(t.n / mt)), px = w / 2 + Math.cos(a) * r * Math.min(1.5, w / h), py = h / 2 + Math.sin(a) * r; x.strokeStyle = t.err ? B : A; x.globalAlpha = .6; x.beginPath(); x.moveTo(w / 2, h / 2); x.lineTo(px, py); x.stroke(); x.globalAlpha = 1; x.fillStyle = toolColor(n); x.beginPath(); x.arc(px, py, 3 + (h > 200 ? 4 : 1) * t.n / mt, 0, 7); x.fill(); x.fillStyle = '#ccc'; x.fillText(h > 200 ? `${short(n)} ${t.n}` : short(n).slice(0, 10), px + 6, py + 3); hit(px - 5, py - 7, 54, 14, { k: 'tool', v: n }, `${short(n)}: вызовов ${t.n}, ошибок ${t.err}`); });
  } },
  bars: { t: 'Токены ответа по шагам', f(x, w, h, hit, A, B) {
    const st = h > 160 ? 9 : 5, o = [...S.usage].slice(-Math.floor(w / st)), mo = Math.max(1, ...o.map(u => u[1].out)); grid(x, w, h, 1, v => fmt(Math.round(mo * v * v))); o.forEach(([k, u], i) => { const z = Math.max(1, (h - 14) * Math.sqrt(u.out / mo)); x.fillStyle = u.a ? B : A; x.fillRect(i * st, h - z, st - 2, z); hit(i * st, 0, st, h, { k: 'use', v: k }, `${clock(u.t)} · ответ ${fmt(u.out)} токенов${u.a ? ' · агент' : ''}`); });
  } },
  ctx: { t: 'Размер контекста по шагам', f(x, w, h, hit, A) {
    const us = [...S.usage], ls = us.findLast(u => !u[1].a)?.[1].s, z = us.filter(([, u]) => !u.a && u.s === ls && u.inp + u.cr + u.cw > 0).slice(-160).map(([k, u]) => [k, u, u.inp + u.cr + u.cw]), mz = Math.max(1, ...z.map(q => q[2])), X = i => i / Math.max(1, z.length - 1) * w; grid(x, w, h, mz, v => fmt(Math.round(v))); if (!z.length) return;
    x.strokeStyle = A; x.lineWidth = h > 160 ? 2 : 1; x.beginPath(); z.forEach((q, i) => x.lineTo(X(i), h - 2 - (h - 14) * q[2] / mz)); x.stroke(); x.lineWidth = 1; x.lineTo(w, h); x.lineTo(0, h); const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, A + '66'); g.addColorStop(1, A + '00'); x.fillStyle = g; x.fill(); z.forEach(([k, u, v], i) => hit(X(i) - w / z.length / 2, 0, w / z.length, h, { k: 'use', v: k }, `${clock(u.t)} · контекст ${fmt(v)} токенов`));
  } },
  matrix: { t: 'Матрица вызовов: столбец — вызов, строка — инструмент', f(x, w, h, hit, A) {
    const big = h > 160, N = big ? 14 : 7, lw = big ? 110 : 58, cw = big ? 12 : 8, top = [...S.tools].sort((a, b) => b[1].n - a[1].n).slice(0, N).map(t => t[0]), cols = Math.max(1, Math.floor((w - lw) / cw)), cs = S.calls.slice(-cols), rh = Math.min(26, h / Math.max(7, top.length)); top.forEach((n, r) => { const y = r * rh; x.fillStyle = '#aaa'; x.fillText(short(n).slice(0, big ? 18 : 9), 0, y + rh / 2 + 3); hit(0, y, lw - 4, rh, { k: 'tool', v: n }, short(n)); for (let i = 0; i < cols; i++) { const q = cs[i], m = q && q.n === n; x.fillStyle = m ? q.st === 'err' ? BAD : q.st === 'run' ? '#fff' : q.a ? pal.b : A : DIM; x.globalAlpha = m ? 1 : .3; x.fillRect(lw + i * cw, y + 2, cw - 2, rh - 4); } x.globalAlpha = 1; });
    const s = lw + (performance.now() / 22) % Math.max(1, w - lw); x.fillStyle = '#ffffff66'; x.fillRect(s, 0, 1, h); cs.forEach((q, i) => hit(lw + i * cw, 0, cw, h, { k: 'call', v: q.id }));
  } },
  times: { t: 'Длительность вызовов', f(x, w, h, hit, A, B) {
    const st = h > 160 ? 11 : 7, d = S.calls.filter(q => q.ms != null).slice(-Math.floor(w / st)), md = Math.max(1, ...d.map(q => Math.log1p(q.ms))); grid(x, w, h, 1, v => secs(Math.expm1(md * v))); d.forEach((q, i) => { const y = h - 4 - (h - 18) * Math.log1p(q.ms) / md; x.strokeStyle = x.fillStyle = q.st === 'err' ? BAD : B; x.globalAlpha = .35; x.beginPath(); x.moveTo(i * st + 2, h); x.lineTo(i * st + 2, y); x.stroke(); x.globalAlpha = 1; x.fillRect(i * st, y - 2, 4, 4); hit(i * st - 1, 0, st, h, { k: 'call', v: q.id }, `${secs(q.ms)} · ${verb(q).slice(0, 80)}`); });
  } }
};
for (const [k, m] of Object.entries(MET)) DRAW['met:' + k] = { t: m.t, f(x, w, h, hit, A) {
  const d = SYS.h.map(s => [s.t, m.raw(s)]).filter(q => q[1] != null), s = SYS.now; if (!d.length) return; const mx = m.top(s) || Math.max(1, ...d.map(q => q[1])) * 1.15, N = 150, X = i => w - (d.length - 1 - i) / N * w; grid(x, w, h, mx, v => (Math.round(v * 10) / 10) + ' ' + m.u); const L = d.slice(-N - 1), o = d.length - L.length; x.strokeStyle = A; x.lineWidth = 2; x.beginPath(); L.forEach((q, i) => x.lineTo(X(i + o), h - 2 - (h - 14) * Math.min(1, q[1] / mx))); x.stroke(); x.lineWidth = 1; x.lineTo(w, h); x.lineTo(X(o), h); const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, A + '88'); g.addColorStop(1, A + '00'); x.fillStyle = g; x.fill();
  L.forEach((q, i) => hit(X(i + o) - w / N / 2, 0, w / N, h, null, `${clock(q[0])} · ${Math.round(q[1] * 10) / 10} ${m.u}`));
} };
function paint(c) { const D = DRAW[c.dataset.c], w = c.clientWidth, h = c.clientHeight; if (!D || !w || !h) return; if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } const x = c.getContext('2d'); x.clearRect(0, 0, w, h); x.font = `${h > 160 ? 11 : 9}px "Cascadia Mono",Consolas,monospace`; c._hits = []; D.f(x, w, h, (a, b, W, H, o, t) => c._hits.push({ x: a, y: b, w: W, h: H, o, t }), pal.a, pal.b); }

// ---------- списки ----------
const evRow = e => { const N = { prompt: 'ВЫ', text: 'CLAUDE', think: 'МЫСЛЬ' }; return link(torus.ob(e), e.k === 'tool' ? short(e.n) : e.k === 'result' ? (e.err ? 'ОШИБКА' : 'ok') : N[e.k], (e.a ? `[${ownName(owner(e.s, e.a)).slice(0, 14)}] ` : '') + (e.x || (e.ms > 99 ? secs(e.ms) : e.n ? short(e.n) : '')), e.err); };
const fileRow = ([f, i], mx) => { const r = row(i.tool, base(f), 0, 6 + 34 * i.n / mx), o = { k: 'file', v: f }; r.classList.add('lk'); r.dataset.tip = f; r.onclick = e => open(o, e); return r; };
const agents = () => [...G.own.values()].filter(o => o.a && match(o)).sort((a, b) => b.last - a.last), agRow = o => link({ k: 'own', v: o.k }, state(o) === 'busy' ? '▶' : '✓', `${ownName(o)} — ${doing(o)}`);
const LISTS = {
  log: { t: 'Все события', n: () => S.ev.at(-1)?.i || 0, f: () => S.ev.slice(-250).reverse().map(evRow) }, files: { t: 'Файлы, которые открывал Claude', n: () => S.files.size + '|' + (S.ev.at(-1)?.i || 0), f: () => { const L = [...S.files].reverse(), mx = Math.max(1, ...L.map(f => f[1].n)); return L.map(f => fileRow(f, mx)); } },
  ags: { t: 'Агенты', n: () => agents().map(o => o.k + doing(o)).join(), f: () => agents().map(agRow) }, tools: { t: 'Инструменты', n: () => S.calls.length, f: () => [...S.tools].sort((a, b) => b[1].n - a[1].n).map(([n, t]) => link({ k: 'tool', v: n }, String(t.n), `${short(n)} — ${VERB[n] || ''}${t.err ? ` · ошибок ${t.err}` : ''}`)) },
  errs: { t: 'Ошибки', n: () => S.err, f: () => S.calls.filter(c => c.st === 'err').reverse().map(callRow) }
};

// ---------- нижние панели ----------
const PANELS = [['log', 'СОБЫТИЯ', 'list:log'], ['files', 'ФАЙЛЫ', 'list:files'], ['ags', 'АГЕНТЫ', 'list:ags'], ['radial', 'ИНСТРУМЕНТЫ', 'list:tools', 1], ['lims', 'ЛИМИТЫ', 'lim:lim'], ['bars', 'ОТВЕТ, ТОКЕНЫ', 'chart:bars', 1], ['ctx', 'КОНТЕКСТ', 'chart:ctx', 1], ['matrix', 'МАТРИЦА ВЫЗОВОВ', 'chart:matrix', 1], ['music', 'МУЗЫКА', 'media:media'], ['pc', 'КОМПЬЮТЕР', 'sys:sys']], pn = {}; const ptile = new Tiler($('panels'), 'panels3');
PANELS.forEach(([id, t, o, cv], i) => { const d = el('div', 'p'), h = el('h3'), c = el('i'), b = el(cv ? 'canvas' : 'div'), [k, v] = o.split(':'); if (cv) b.dataset.c = id; h.append(el('span', '', `${String(i + 1).padStart(2, '0')} ${t}`), c); h.dataset.tip = 'Щелчок — открыть окном, перетащить — поменять местами'; d.append(h, b); let sx = 0, sy = 0; h.addEventListener('pointerdown', e => { sx = e.clientX; sy = e.clientY; }); h.onclick = e => { if (Math.hypot(e.clientX - sx, e.clientY - sy) < 8) open({ k, v }, e); }; pn[id] = { d, c, b }; ptile.add(id, d); ptile.grab(h, id); });
{ const line = ids => ids.length === 1 ? { id: ids[0] } : { d: 'x', r: 1 / ids.length, a: { id: ids[0] }, b: line(ids.slice(1)) }, I = PANELS.map(p => p[0]); ptile.preset({ d: 'y', r: .5, a: line(I.slice(0, 5)), b: line(I.slice(5)) }); }
let dirty = true, agSig = '-', limSig = '', typed = '', typeAt = 0; const flashP = id => pn[id].d.animate([{ borderColor: pal.a, boxShadow: `inset 0 0 22px -8px ${pal.a}` }, {}], 700);
function panels() {
  pal = { a: css('--a'), b: css('--b') };
  if (dirty) { dirty = false; pn.log.b.replaceChildren(...S.ev.slice(-30).reverse().map(evRow)); pn.log.c.textContent = S.ev.length; const fs = [...S.files].slice(-30).reverse(), mx = Math.max(1, ...fs.map(f => f[1].n)); pn.files.b.replaceChildren(...fs.map(f => fileRow(f, mx))); pn.files.c.textContent = S.files.size; $('model').textContent = S.model; flashP('log'); }
  const ag = agents(), qr = qwRows(), as = sel + ag.slice(0, 20).map(o => o.k + doing(o) + state(o)).join() + qr.sig; pn.ags.c.textContent = ag.length ? `${ag.filter(o => state(o) === 'busy').length} из ${ag.length} в работе` : ''; if (as !== agSig) { agSig = as; pn.ags.b.replaceChildren(...qr.rows, ...(ag.length ? ag.slice(0, 20).map(agRow) : qr.rows.length ? [] : [el('div', 'dim', 'Агентов пока нет. Когда Claude их запустит, у каждого появится своё окно.')])); flashP('ags'); }
  for (const id of ['radial', 'bars', 'ctx', 'matrix']) paint(pn[id].b); musicPanel(); if (MP.c) paint(MP.c); const us = [...S.usage.values()], l = us.findLast(u => !u.a && u.inp + u.cr + u.cw > 0); pn.radial.c.textContent = S.tools.size; pn.bars.c.textContent = 'Σ ' + fmt(us.reduce((a, u) => a + u.out, 0)); pn.ctx.c.textContent = l ? fmt(l.inp + l.cr + l.cw) : ''; pn.matrix.c.textContent = S.calls.length + (S.err ? ` · ошибок ${S.err}` : '');
  const s = SYS.now, ls = s ? String(s.t) : ''; if (s && ls !== limSig) { limSig = ls; pn.lims.b.replaceChildren(...limitMeters(s), ...Object.keys(USAGE).map(m => [m, usum(m, [day()])]).filter(x => x[1].n).sort((a, b) => b[1].o - a[1].o).slice(0, 4).map(([m, u]) => link({ k: 'model', v: m }, fmt(u.o), m))); pn.lims.c.textContent = s.limits ? clock(s.limits.at).slice(0, 5) : ''; pn.pc.b.replaceChildren(...['cpu', 'gpu', 'ram', 'vram', 'gtemp', 'ctemp', 'dr', 'dw'].map(k => meter(MET[k].t, MET[k].pct(s), MET[k].val(s), { k: 'met', v: k }))); pn.pc.c.textContent = s.gpu ? s.gpu.t + ' °C' : ''; $('pcb').textContent = `ПК ${s.cpu} %`; $('limb').textContent = s.limits?.h5 ? `ЛИМИТ ${Math.round(old(s.limits.h5))} %` : 'ЛИМИТЫ'; }
  $('clock').textContent = new Date().toLocaleTimeString('ru'); $('inf1').textContent = cur.info(); $('inf2').textContent = cur.hint; $('hud').textContent = V.read; const qs = { on: 'done', starting: 'busy', stopping: 'busy' }[QW.st] || ''; $('qdot').className = 'dot ' + qs;
  const m = sel ? owner(sel, '') : [...G.own.values()].filter(o => !o.a).sort((a, b) => b.last - a.last)[0], warn = performance.now() - alertT < 6000 && alertX, st = m ? state(m) : 'idle', run = m && st === 'busy' && m.cur?.st === 'run', txt = warn || (m ? doing(m) : 'Нет открытых сессий'); if (typed !== txt) { typed = txt; typeAt = performance.now(); } // строка печатается, как в ролике
  $('dot').className = warn ? 'wait' : st; $('nowt').textContent = txt.slice(0, Math.floor((performance.now() - typeAt) / 9)); $('nows').textContent = warn ? '' : run ? secs(Math.max(0, Date.now() - m.cur.t)) : STATE[st]; if (m) $('now').onclick = e => open(run ? { k: 'call', v: m.cur.id } : { k: 'own', v: m.k }, e);
}

// Qwen в панели агентов: сама модель, её терминалы и поручения от Claude за сутки
function qwRows() {
  const qt = [...tiles.values()].filter(t => t.qwen), day = Date.now() - 864e5, ql = QLOG.filter(q => q.t > day).slice(-5).reverse(), rows = [];
  const on = QW.st === 'on';
  if (QW.st && QW.st !== 'off' || qt.length || ql.length) rows.push(link({ k: 'qwen', v: 'qwen' }, on ? '●' : '○', `QWEN — ${on ? 'модель работает' + (qt.length ? `, терминалов ${qt.length}` : '') : QW.st === 'off' ? 'выключен' : 'запускается…'}`));
  for (const t of qt) rows.push(link(t.sid ? { k: 'own', v: t.sid + '|' } : { k: 'qwen', v: 'qwen' }, '↳', `терминал Qwen — ${t.sid ? sesName(t.sid) : base(t.cwd)}`));
  for (const q of ql) rows.push(link({ k: 'qtask', v: q.t }, q.err ? '✕' : '↳', `поручение ${clock(q.t).slice(0, 5)} — ${(q.task || '').slice(0, 60)}`));
  return { rows, sig: QW.st + qt.map(t => t.i + t.sid).join() + ql.map(q => q.t).join() };
}
