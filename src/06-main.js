// ---------- цикл ----------
function fit() { const w = stage.clientWidth, h = stage.clientHeight; if (!w || !h) return; renderer.setSize(w, h, false); composer.setSize(w, h); cam.aspect = w / h; cam.fov = w / h < 1.2 ? 64 : 50; cam.updateProjectionMatrix(); if (tileOn) retile(); else for (const q of wins.values()) if (!q.dock) place(q, ...q.r); }
new ResizeObserver(fit).observe(stage);
let prev = performance.now(), T = 0, pT = 0, fr = 0, fT = prev, frameN = 0;
function frame(now) {
  requestAnimationFrame(frame); if (now - prev < (eco ? 48 : 15)) return; const dt = Math.min(.1, (now - prev) / 1000); prev = now; T += dt * (tempo() || (.6 + S.energy * .6)); beatClock(dt); motion(dt); S.energy = Math.max(0, S.energy - dt * .12);
  if (auto && !V.drag && now - switched > 25000) show((scenes.indexOf(cur) + 1) % scenes.length, true);
  frameN++; for (const s of active()) if (s !== cur) { s.update(dt, T); s.pose = [V.p.clone(), V.t.clone()]; s.g.updateMatrixWorld(true); }
  for (const s of active()) groove(s, dt); cur.update(dt, T); director(dt); cur.pose = null; beatFrame(dt); camera(dt); cur.g.updateMatrixWorld(true); fx.update(dt, T); composer.render(dt); rave(dt, T); drawLabels(); renderViews(dt);
  for (const k of ['media:media', 'view:', 'blob:']) for (const [q, w] of wins) if (q.startsWith(k)) w.bd.querySelectorAll('canvas.vu').forEach(paint);
  if (now - pT > 120) { pT = now; panels(); mhud(); agentWindows(); hoverTick(); tileState(); options(); }
  fr++; if (now - fT > 1000) { $('fps').textContent = Math.round(fr * 1000 / (now - fT)) + ' FPS'; fr = 0; fT = now; }
}

// ---------- терминалы ----------
let ws, retry = 0; const tiles = new Map(), tx = o => ws?.readyState === 1 && ws.send(JSON.stringify(o)), tiler = new Tiler($('terms'));
const HELP = [['+ CLAUDE', ' открывает Claude Code в папке сверху, до 8 окон сразу'], ['+ НА QWEN', ' то же самое, но на локальной модели, без расхода лимитов'], ['Правая кнопка', ' вращает сцену, колесо приближает, двойной щелчок по пустому месту возвращает вид'], ['Левая кнопка', ' открывает подробности: звёзды, подписи, строки, столбики графиков, приборы'], ['Границы', ' всех плиток и окон тянутся мышкой, заголовки плиток можно поменять местами'], ['Край сцены', ' притягивает окно: половина, четверть или весь экран'], ['⊞', ' закрепляет окно в этой плитке рядом с терминалами'], ['ПЛИТКА', ' раскладывает все окна ровной сеткой'], ['1-9', ' переключают сцены, Shift+цифра или Ctrl+щелчок по вкладке открывает сцену отдельным окном'], ['V', ' следующий эффект Milkdrop под музыку; Shift+V — выключить его; B или ASCII — музыка символами'], ['ЧАТ', ' переписка с Claude живьём: ваши запросы, ответы, шаги; можно писать в сессию'], ['СНИМОК', ' снимок экрана в окно; или Win+Shift+S и Ctrl+V прямо на странице'], ['КОД', ' редактор в стиле Sublime: каждая правка Claude печатается в нём с подсветкой и миникартой'], ['9 ОРКЕСТР', ' дерево задач: главная задача, Claude-дирижёр, агенты и Qwen, стрелки поручений'], ['♪ МУЗЫКА', ' Spotify: обложка, кнопки, громкость; сцена пульсирует под музыку'], ['ФАЙЛЫ', ' проводник: картинки, музыка, видео, PDF, Markdown и текст открываются щелчком; файл можно просто перетащить на страницу']];
function emptyHint() { const box = $('terms'), e = box.querySelector('.empty'); if (tiler.items.size) return e?.remove(); if (e) return; const d = el('div', 'empty'); for (const [a, b] of HELP) { const r = el('div'); r.append(el('b', '', a), document.createTextNode(b)); d.append(r); } box.append(d); }
function addTile(t) {
  const id = 't' + t.i, d = el('div', 'tile'), h = el('header'), dot = el('i', 'dot'), name = el('b', '', base(t.cwd)), st = el('span', 'dim'), box = el('div', 'tm'); if (t.qwen) { d.classList.add('qw'); h.append(el('em', 'tag', 'QWEN')); }
  const inf = btn('i', e => { owner(q.sid, ''); open({ k: 'own', v: q.sid + '|' }); }), big = btn('⤢', () => tiler.max(id)), x = btn('✕', () => { if (confirm('Закрыть это окно Claude Code? Разговор сохранится, его можно продолжить через /resume.')) { q.bye = 1; d.style.opacity = .4; tx({ m: 'stop', i: t.i }); } });
  inf.title = 'Подробности сессии'; big.title = 'Развернуть или вернуть'; x.title = 'Закрыть'; h.prepend(dot); h.append(name, st, inf, big, x); d.append(h, box); tiler.add(id, d); tiler.grab(h, id); h.ondblclick = e => { if (e.target.tagName !== 'BUTTON') tiler.max(id); }; emptyHint();
  const term = new Terminal({ fontFamily: '"Cascadia Mono",Consolas,monospace', fontSize: 13, cursorBlink: true, scrollback: 5000, theme: { background: '#00000000', cursor: '#ffc45e' }, allowTransparency: true }), fa = new FitAddon.FitAddon(); term.loadAddon(fa); term.open(box);
  const q = { ...t, id, el: d, dot, st, name, term }; tiles.set(t.i, q); term.onData(v => tx({ m: 'in', i: t.i, d: v }));
  term.attachCustomKeyEventHandler(e => { if (e.type === 'keydown' && e.ctrlKey && e.code === 'KeyC' && term.hasSelection()) { navigator.clipboard.writeText(term.getSelection()); term.clearSelection(); return false; } return !(e.ctrlKey && e.code === 'KeyV'); });
  let to; q.ro = new ResizeObserver(() => { clearTimeout(to); to = setTimeout(() => { if (box.clientWidth < 40 || box.clientHeight < 30) return; try { fa.fit(); tx({ m: 'size', i: t.i, cols: term.cols, rows: term.rows }); } catch { } }, 120); }); q.ro.observe(box);
  const choose = () => { if (q.sid !== sel) pick(q.sid); }; h.onclick = e => { if (e.target.tagName !== 'BUTTON') { choose(); term.focus(); } }; box.addEventListener('mousedown', choose);
}
function syncTiles(list) { for (const [i, t] of tiles) if (!list.some(x => x.i === i)) { t.ro.disconnect(); tiler.remove(t.id); t.term.dispose(); t.el.remove(); tiles.delete(i); } for (const t of list) { const q = tiles.get(t.i); if (!q) addTile(t); else if (q.sid !== t.sid) { const was = q.sid === sel; q.sid = t.sid; if (was) pick(t.sid); } } emptyHint(); }
function tileState() { for (const t of tiles.values()) { const l = G.live.get(t.sid), st = l ? state(owner(t.sid, '')) : '', n = `${base(t.cwd)}${l?.name ? ' · ' + l.name : ''}`; t.dot.className = 'dot ' + st; t.st.textContent = t.bye ? 'ЗАКРЫВАЕТСЯ…' : STATE[st] || 'ЗАПУСКАЕТСЯ…'; if (t.name.textContent !== n) t.name.textContent = n; } }
const termsOn = v => { document.body.classList.toggle('noterm', !v); $('tt').classList.toggle('on', v); };
function launch(qwen) { if (qwen && QW.st !== 'on') { open({ k: 'qwen', v: 'qwen' }); return alertBar('Сначала запустите Qwen в этом окне'); } termsOn(true); tx({ m: 'start', cwd: $('cwd').value, qwen: !!qwen }); }
$('go').onclick = () => launch(false); $('goq').onclick = () => launch(true); $('cwd').onkeydown = e => { if (e.key === 'Enter') launch(false); }; $('tt').onclick = () => termsOn(document.body.classList.contains('noterm')); termsOn(true);
$('qwb').onclick = e => open({ k: 'qwen', v: 'qwen' }, null); $('musb').onclick = () => open({ k: 'media', v: 'media' }); $('codeb').onclick = () => open({ k: 'code', v: 'live' }); $('ascb').onclick = () => { AS.mode = (AS.mode + 1) % 3; keep('ascii', AS.mode); alertBar(['Обычный Milkdrop', 'Milkdrop символами', 'Pulsar символами'][AS.mode]); }; $('chatb').onclick = () => open({ k: 'chat', v: 'chat' }); $('shotb').onclick = shotScreen; $('filesb').onclick = () => open({ k: 'ls', v: S.cwd || '' }); $('scenesb').onclick = () => { [0, 1, 2, 3, 4].forEach((i, n) => setTimeout(() => open({ k: 'scene', v: i }), n * 120)); setTimeout(() => { tileOn = true; $('tileb').classList.add('on'); retile(); }, 700); }; $('limb').onclick = () => open({ k: 'lim', v: 'lim' }); $('pcb').onclick = () => open({ k: 'sys', v: 'sys' }); $('model').onclick = () => { if (S.model) open({ k: 'model', v: S.model }); };
const dragBar = (id, f) => { $(id).onpointerdown = e => { e.preventDefault(); const up = () => { removeEventListener('pointermove', f); removeEventListener('pointerup', up); }; addEventListener('pointermove', f); addEventListener('pointerup', up); }; };
const setV = (k, v) => { document.documentElement.style.setProperty('--' + k, v); keep(k, v); };
dragBar('split', m => setV('rw', Math.max(15, Math.min(80, 100 - m.clientX / innerWidth * 100)).toFixed(1) + '%')); dragBar('hsplit', m => setV('ph', Math.max(60, Math.min(innerHeight - 220, innerHeight - m.clientY)) + 'px'));

// ---------- связь ----------
let alertT = -1e9, alertX = ''; const alertBar = x => { alertX = x; alertT = performance.now(); };
const on = {
  files(o) { S.cwd = o.cwd || ''; S.list = o.files; if (document.activeElement !== $('cwd')) $('cwd').value = S.cwd; if (cur === brain) brain.build(); },
  hist(o) {
    syncTiles([]); for (const k of ['calls', 'own', 'live', 'meta']) G[k].clear(); for (const l of o.live) G.live.set(l.s, l); for (const a of o.agents) G.meta.set(a.s + '|' + a.a, a); RAW = o.ev; RAW.forEach(e => note(e)); $('cwds').replaceChildren(...o.cwds.map(c => { const p = el('option'); p.value = c; return p; }));
    const alive = o.live.map(l => l.s).sort((a, b) => owner(b, '').last - owner(a, '').last)[0]; pick(sel && (G.live.has(sel) || G.own.has(sel + '|')) ? sel : alive || o.first || '');
  },
  more(o) { const ids = new Set(o.ev.map(e => e.s)); RAW = [...RAW, ...o.ev].sort((a, b) => a.t - b.t); for (const [k, q] of [...G.own]) if (ids.has(q.s)) G.own.delete(k); for (const [k, c] of [...G.calls]) if (ids.has(c.s)) G.calls.delete(k); for (const e of RAW) if (ids.has(e.s)) note(e); if (!sel || ids.has(sel)) pick(sel); else if (active().has(swarm)) swarm.need = 1; },
  ev(o) { RAW.push(...o.ev); if (RAW.length > 5000) RAW = RAW.slice(-4000); for (const e of o.ev) { note(e); const m = match(e); if (m) ingest(e, true); if (m) codeEv(e); if (e.k !== 'usage' && (m || active().has(swarm))) { for (const s of active()) if (m || s === swarm) s.event(e); action(e); } } dirty = true; },
  live(o) { G.live.clear(); for (const l of o.live) G.live.set(l.s, l); swarm.need = 1; }, agent(o) { G.meta.set(o.a.s + '|' + o.a.a, o.a); swarm.need = 1; },
  au(o) { auIn(o); }, wv(o) { mdWave(o.d); }, media(o) { mediaIn(o.media); }, qlog(o) { QLOG = o.q; orch.need = 1; }, eco(o) { INV = o.inv; ecos.need = 1; },
  terms(o) { syncTiles(o.terms); }, term(o) { tiles.get(o.i)?.term.write(o.d); }, opened(o) { const t = tiles.get(o.i); if (t) { owner(t.sid, '').cwd = t.cwd; pick(t.sid); t.term.focus(); } }, error(o) { alertBar(o.x); },
  sys(o) { SYS.now = o.s; SYS.h.push(o.s); if (SYS.h.length > 900) SYS.h.shift(); }, usage(o) { USAGE = o.usage; }, chat: o => chatIn(o),
  qwen(o) { const was = QW.st; QW = o.q; if (QW.st !== was && was !== 'off' && QW.st === 'on') { for (let i = 0; i < 4; i++) fx.ring(ZERO, GREEN, 4 + i * 2, 1.6, i * .14); fx.burst(ZERO, GREEN, 420, 7, 5); alertBar('Qwen запущен и готов к работе'); } else if (QW.st === 'off' && QW.log && was !== 'off') alertBar('Qwen: ' + QW.log); }
};
function connect() {
  ws = new WebSocket(`ws://${location.host}/ws?t=${encodeURIComponent(new URLSearchParams(location.search).get('t') || '')}`); ws.onopen = () => { retry = 0; }; ws.onmessage = m => { const o = JSON.parse(m.data); on[o.m]?.(o); };
  ws.onclose = () => { alertBar('Нет связи с сервером. Запустите neuro.cmd'); if (retry++ < 200) setTimeout(connect, Math.min(5000, 500 * retry)); };
}
const start = () => { const h = +location.hash.slice(1); let s = 0; try { s = +localStorage.scene || 0; } catch { } return h >= 1 && h <= scenes.length ? h - 1 : Math.min(scenes.length - 1, s); };
fx.init(); show(start()); fit(); emptyHint(); connect(); requestAnimationFrame(frame);
