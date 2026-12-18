// ---------- сцены в отдельных окнах: у каждого окна своя камера и свой рендер ----------
const VIEWS = new Map(), bloomOf = s => new Map([[torus, .4], [brain, .95], [pipe, .42], [iron, .7], [ecos, .85], [terra, .3], [live, 1.1]]).get(s) * .55 || .42;
const active = () => new Set([cur, ...[...VIEWS.values()].map(v => v.s)]);
const newOrbit = () => ({ p: new THREE.Vector3(0, 0, 10), t: new THREE.Vector3(), yaw: 0, pit: 0, vy: 0, vp: 0, z: 1, zt: 1, drag: null });
function viewOf(w) {
  const s = scenes[w.o.v], c = el('canvas', 'scv'), r = new THREE.WebGLRenderer({ canvas: c, antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' }); r.setPixelRatio(1); r.toneMapping = THREE.ACESFilmicToneMapping;
  const v = { s, w, c, r, O: newOrbit(), cam: new THREE.PerspectiveCamera(50, 1, .1, 200), scn: new THREE.Scene() }; v.scn.background = new THREE.Color(s.bg); v.comp = new EffectComposer(r); v.comp.addPass(new RenderPass(v.scn, v.cam)); v.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), bloomOf(s), .35, .42); v.comp.addPass(v.bloom); v.comp.addPass(new OutputPass());
  if (!s.built && s !== cur) { s.build(); s.built = 1; } VIEWS.set(w.key, v); w.el.style.setProperty('--c', s.a);
  new ResizeObserver(() => { const W = c.clientWidth, H = c.clientHeight; if (!W || !H) return; r.setSize(W, H, false); v.comp.setSize(W, H); v.cam.aspect = W / H; v.cam.fov = W / H < 1.2 ? 64 : 50; v.cam.updateProjectionMatrix(); }).observe(c);
  c.oncontextmenu = e => e.preventDefault(); c.ondblclick = e => { if (!pickAt(e, v)) Object.assign(v.O, { yaw: 0, pit: 0, vy: 0, vp: 0, zt: 1 }); };
  c.addEventListener('pointerdown', e => { if (e.button === 2) { v.O.drag = { x: e.clientX, y: e.clientY, t: performance.now() }; c.setPointerCapture(e.pointerId); } else if (e.button === 0) v.down = pickAt(e, v); });
  c.addEventListener('pointermove', e => { const O = v.O; if (O.drag) { const n = performance.now(), k = Math.max(8, n - O.drag.t) / 1000, dx = -(e.clientX - O.drag.x) * .0065, dy = -(e.clientY - O.drag.y) * .0065; O.yaw += dx; O.pit += dy; O.vy = O.vy * .6 + dx / k * .4; O.vp = O.vp * .6 + dy / k * .4; O.drag = { x: e.clientX, y: e.clientY, t: n }; tipAt(); return; } const o = pickAt(e, v); c.style.cursor = o ? 'pointer' : 'default'; tipAt(o ? title(o) + ' · щёлкните' : 'Правая кнопка — вращать, колесо — приблизить', e.clientX, e.clientY); });
  const end = () => { if (v.O.drag && performance.now() - v.O.drag.t > 80) v.O.vy = v.O.vp = 0; v.O.drag = null; }; c.addEventListener('pointerup', end); c.addEventListener('pointerleave', () => tipAt());
  c.addEventListener('click', e => { const o = v.down || pickAt(e, v); v.down = null; if (o) open(o, e); }); c.addEventListener('wheel', e => { e.preventDefault(); v.O.zt = Math.max(.25, Math.min(2.6, v.O.zt * Math.exp(e.deltaY * .0011))); }, { passive: false });
  w.onclose = () => { VIEWS.delete(w.key); r.dispose(); r.forceContextLoss(); if (s !== cur && ![...VIEWS.values()].some(q => q.s === s)) { drop(s.g); s.built = 0; } }; return v;
}
function renderViews(dt) {
  let n = 0; for (const v of VIEWS.values()) { if (!v.c.isConnected || !v.c.clientWidth) continue; if ((eco || VIEWS.size > 2) && (frameN + n++) % 2) continue; v.scn.add(v.s.g); const [p, t] = v.s.pose || [V.p, V.t]; v.O.p.copy(p); v.O.t.copy(t); orbit(v.O, v.cam, dt, 0); v.bloom.strength = bloomOf(v.s) + BEAT.lvl * BEAT.on * .6; v.comp.render(dt); }
  scene.add(cur.g);
}
const openScene = (i, at) => { const w = open({ k: 'scene', v: i }, at); if (tileOn) retile(); return w; };
TITLES.scene = o => 'Сцена: ' + scenes[o.v].name; SIZE.scene = [560, 400];
fillers.scene = (o, w) => { if (w.sig) return; if (!VIEWS.has(w.key)) viewOf(w); w.bd.classList.add('nopad'); return { st: 'done', sig: '1', out: [VIEWS.get(w.key).c] }; };

// ---------- музыка: уровень звука системы и локальных плееров, удары ----------
const BEAT = { lvl: 0, avg: .05, kick: 0, last: 0, on: 1, h: new Array(96).fill(0), t: 0, loud: 0, flux: 0, beats: [], mood: 0, prev: 0 };
try { BEAT.on = localStorage.beat === '0' ? 0 : 1; } catch { }
function beatIn(p) {
  const v = Math.min(1, Math.sqrt(p)), now = performance.now(), d = Math.abs(v - (BEAT.prev ?? v)); BEAT.prev = v; BEAT.lvl = Math.max(v, BEAT.lvl * .82); BEAT.avg = BEAT.avg * .97 + v * .03; BEAT.h.push(v); BEAT.h.shift();
  BEAT.loud = BEAT.loud * .992 + v * .008; BEAT.flux = BEAT.flux * .985 + d * .015; BEAT.beats = BEAT.beats.filter(t => now - t < 8000);
  if (BEAT.on && v > BEAT.avg * 1.35 + .06 && now - BEAT.last > 230) { BEAT.last = now; BEAT.kick = 1; BEAT.beats.push(now); moodBeat(v); if (cur) { if (v > .55) fx.burst(ZERO, ACC, 40 + v * 140, 3 + v * 4, 4); S.energy = Math.min(1.8, S.energy + v * .5); } }
}
function beatFrame(dt) {
  const mine = [...document.querySelectorAll('audio,video')].find(m => !m.paused && m._an); if (mine) { const a = mine._an, d = a.d ||= new Uint8Array(a.fftSize); a.getByteTimeDomainData(d); let s = 0; for (const x of d) s += (x - 128) ** 2; const F = a.F ||= new Uint8Array(a.frequencyBinCount); a.getByteFrequencyData(F); const hz = a.context.sampleRate / a.fftSize, B = (x, y) => { let q = 0, n = 0; for (let i = Math.max(1, x / hz | 0); i < Math.min(F.length, y / hz | 0); i++, n++) q += F[i] / 255; return n ? q / n : 0; }; auIn({ r: Math.sqrt(s / d.length) / 128, b: B(35, 130), lm: B(130, 500), mi: B(500, 2500), hi: B(2500, 10000), s: Array.from({ length: 24 }, (_, k) => B(30 * Math.pow(533, k / 24), 30 * Math.pow(533, (k + 1) / 24))) }); }
  BEAT.kick = Math.max(0, BEAT.kick - dt * 3.5); if (performance.now() - BEAT.t > 300) BEAT.lvl *= .9; const k = BEAT.on ? BEAT.lvl : 0;
  moodFrame(dt); bloom.strength = bloomOf(cur); cam.zoom = 1; cam.updateProjectionMatrix(); if (frameN % 2 === 0) document.documentElement.style.setProperty('--beat', k.toFixed(3));
}
DRAW.beat = { t: 'Уровень звука', f(x, w, h, hit, A, B) { const n = BEAT.h.length, bw = w / n; BEAT.h.forEach((v, i) => { const z = Math.max(1, v * (h - 4)), g = x.createLinearGradient(0, h, 0, h - z); g.addColorStop(0, B); g.addColorStop(1, A); x.fillStyle = g; x.globalAlpha = .35 + .65 * i / n; x.fillRect(i * bw, h - z, Math.max(1, bw - 1), z); x.fillRect(i * bw, 0, Math.max(1, bw - 1), 0); }); x.globalAlpha = 1; } };
let MEDIA = {}; TITLES.media = () => 'Музыка' + (MEDIA.app ? ' · ' + MEDIA.app.replace(/\.exe$/i, '').replace(/^.*!/, '') : ''); SIZE.media = [420, 470];
const mtime = s => s > 0 ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '0:00';
fillers.media = (o, w) => {
  const u = w.st; if (!u.root) {
    u.root = el('div', 'media'); u.img = el('img'); u.img.alt = ''; u.ttl = el('b'); u.art = el('div'); u.alb = el('div', 'dim'); u.bar = el('div', 'mb seek'); u.fill = el('i'); u.bar.append(u.fill); u.tm = el('div', 'dim'); u.c = el('canvas', 'vu'); u.c.dataset.c = 'beat';
    const b = el('div', 'bts mc'), play = btn('⏯', () => tx({ m: 'media', c: 'play' })); u.play = play; b.append(btn('⏮', () => tx({ m: 'media', c: 'prev' })), play, btn('⏭', () => tx({ m: 'media', c: 'next' })), u.mute = btn('🔊', () => tx({ m: 'media', c: 'mute' })));
    u.vol = el('input'); u.vol.type = 'range'; u.vol.min = 0; u.vol.max = 100; u.vol.oninput = () => tx({ m: 'media', c: 'vol ' + (u.vol.value / 100).toFixed(2) }); u.vol.dataset.tip = 'Громкость Windows'; b.append(u.vol);
    u.react = btn('', () => { BEAT.on ^= 1; keep('beat', BEAT.on); }); const sp = btn('SPOTIFY В БРАУЗЕРЕ', () => { const t = window.open('https://open.spotify.com/', 'neuro-spotify'); t?.focus(); }), spa = btn('ПРИЛОЖЕНИЕ', () => tx({ m: 'spotify' })), info = el('div', 'dim', 'Работает с Spotify (в браузере или приложении) и любым плеером Windows. Свои плейлисты и поиск появятся, если создать ключ в Spotify for Developers.');
    const top = el('div', 'mtop'), txt = el('div'); txt.append(u.ttl, u.art, u.alb); top.append(u.img, txt); u.root.append(top, u.bar, u.tm, b, u.c, el('div', 'bts'), info); u.root.children[5].append(u.react, sp); sp.dataset.tip = 'Открыть веб-плеер Spotify во вкладке этого же браузера; если уже открыт отсюда — переключиться на него'; spa.dataset.tip = 'Запустить приложение Spotify для Windows'; w.bd.classList.add('flex');
  }
  const m = MEDIA, pos = m.st === 'Playing' && m.upd ? m.pos + (Date.now() - m.upd) / 1000 : m.pos || 0; u.ttl.textContent = m.title || (m.app ? 'Ничего не играет' : 'Плеер не найден'); u.art.textContent = m.artist || ''; u.alb.textContent = m.album || ''; if (u.img.src !== (m.cover || location.origin + '/')) { u.img.src = m.cover || ''; u.img.style.visibility = m.cover ? '' : 'hidden'; }
  u.fill.style.width = (m.dur ? Math.min(100, pos / m.dur * 100) : 0) + '%'; u.fill.style.background = 'var(--a)'; u.tm.textContent = `${mtime(pos)} / ${mtime(m.dur)}  ·  ${m.st === 'Playing' ? 'играет' : m.st === 'Paused' ? 'пауза' : m.st || '—'}`; u.play.textContent = m.st === 'Playing' ? '⏸' : '▶'; u.mute.textContent = m.mute ? '🔇' : '🔊';
  if (document.activeElement !== u.vol && m.vol >= 0) u.vol.value = Math.round(m.vol * 100); u.react.textContent = BEAT.on ? '♪ СЦЕНА РЕАГИРУЕТ НА МУЗЫКУ' : '♪ РЕАКЦИЯ ВЫКЛЮЧЕНА'; u.react.classList.toggle('on', !!BEAT.on);
  if (w.sig) return; return { st: 'done', sig: '1', out: [u.root] };
};

// ---------- файлы: проводник и просмотр чего угодно ----------
const TOK = encodeURIComponent(new URLSearchParams(location.search).get('t') || ''), furl = p => `/f?t=${TOK}&p=${encodeURIComponent(p)}`;
const EXT = { img: /^(png|jpe?g|gif|webp|bmp|ico|avif|svg)$/, aud: /^(mp3|wav|ogg|oga|flac|m4a|aac|opus)$/, vid: /^(mp4|m4v|webm|mkv|mov)$/, pdf: /^pdf$/, md: /^(md|markdown)$/, bin: /^(exe|dll|zip|7z|rar|gz|iso|msi|bin|dat|gguf|safetensors|pak|db|sqlite|class|jar|pyc|so|lib|obj|o|ttf|otf|woff2?|psd|blend)$/ };
const kindOf = n => { const e = (n.match(/\.([^.\\/]+)$/)?.[1] || '').toLowerCase(); for (const k in EXT) if (EXT[k].test(e)) return k; return 'txt'; };
const size = n => n > 1073741824 ? (n / 1073741824).toFixed(1) + ' ГБ' : n > 1048576 ? (n / 1048576).toFixed(1) + ' МБ' : n > 1024 ? Math.round(n / 1024) + ' КБ' : n + ' Б';
function mdRender(src) { // свой маленький разбор Markdown: сначала экранирование, HTML из файла не выполняется
  const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]), inl = s => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/(^|\W)\*([^*\s][^*]*)\*/g, '$1<i>$2</i>').replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, t, u) => /^https?:/i.test(u.replace(/&amp;/g, '&')) ? `<a href="${u}" target="_blank" rel="noopener noreferrer">${t}</a>` : `<u>${t}</u>`);
  let out = '', code = null, list = 0; for (const l of src.split(/\r?\n/)) {
    if (/^```/.test(l)) { if (code == null) code = ''; else { out += `<pre>${esc(code)}</pre>`; code = null; } continue; } if (code != null) { code += l + '\n'; continue; }
    const li = /^\s*([-*+]|\d+\.)\s+(.*)/.exec(l); if (li) { if (!list) { out += '<ul>'; list = 1; } out += `<li>${inl(li[2]).replace(/^\[x\]/i, '☑').replace(/^\[ \]/, '☐')}</li>`; continue; } if (list) { out += '</ul>'; list = 0; }
    const h = /^(#{1,6})\s+(.*)/.exec(l); if (h) out += `<h${h[1].length}>${inl(h[2])}</h${h[1].length}>`; else if (/^>\s?/.test(l)) out += `<blockquote>${inl(l.replace(/^>\s?/, ''))}</blockquote>`; else if (/^\s*([-*_])\1\1+\s*$/.test(l)) out += '<hr>'; else if (/^\|.*\|$/.test(l.trim())) { if (!/^\|?\s*:?-+/.test(l.trim().slice(1))) out += `<div class="tr">${l.trim().slice(1, -1).split('|').map(c => `<span>${inl(c.trim())}</span>`).join('')}</div>`; } else if (l.trim()) out += `<p>${inl(l)}</p>`;
  } if (code != null) out += `<pre>${esc(code)}</pre>`; if (list) out += '</ul>'; const d = el('div', 'md'); d.innerHTML = out; return d;
}
function analyse(m) { m.addEventListener('play', () => { try { if (!m._an) { const A = window._ac ||= new AudioContext(), s = A.createMediaElementSource(m), a = A.createAnalyser(); a.fftSize = 1024; s.connect(a); a.connect(A.destination); m._an = a; } window._ac.resume(); } catch { } }); return m; }
function preview(name, src, sz, text) { // src: адрес файла; text: как получить текст
  const k = kindOf(name), out = []; let m;
  if (k === 'img') { m = el('img', 'pv'); m.src = src; m.alt = name; m.onclick = () => m.classList.toggle('fit'); m.dataset.tip = 'Щелчок — настоящий размер или по окну'; }
  else if (k === 'aud') { m = analyse(el('audio', 'pv')); m.controls = true; m.src = src; const c = el('canvas', 'vu big'); c.dataset.c = 'beat'; out.push(el('div', 'huge', '♪ ' + name.replace(/\.[^.]+$/, '')), c); }
  else if (k === 'vid') { m = analyse(el('video', 'pv')); m.controls = true; m.src = src; }
  else if (k === 'pdf') { m = el('iframe', 'pv'); m.src = src; }
  else if (k === 'bin' || sz > 3e6) { out.push(el('div', 'dim', k === 'bin' ? 'Это не текст и не медиа, показать содержимое нельзя.' : 'Файл больше 3 МБ, показ текста пропущен.')); }
  else { m = el('div', 'dim', 'Загружаю…'); text().then(t => { m.replaceWith(k === 'md' ? mdRender(t) : Object.assign(el('pre', 'tall code'), { textContent: t })); }, () => { m.textContent = 'Не удалось прочитать: файл больше 3 МБ или нет доступа'; }); }
  if (m) out.push(m); return out;
}
TITLES.view = o => base(o.v); SIZE.view = [640, 520];
fillers.view = (o, w) => { if (w.sig) return; const b = el('div', 'bts'), sz = 0; b.append(btn('ПОКАЗАТЬ В ПРОВОДНИКЕ', () => tx({ m: 'reveal', p: o.v })), btn('ПАПКА', e => open({ k: 'ls', v: o.v.replace(/[\\/][^\\/]*$/, '') }, e)), btn('КОПИРОВАТЬ ПУТЬ', e => { navigator.clipboard.writeText(o.v); e.target.textContent = 'СКОПИРОВАНО'; })); w.bd.classList.add('flex'); return { st: 'done', sig: '1', out: [b, el('div', 'dim', o.v), ...preview(o.v, furl(o.v), sz, () => fetch(furl(o.v)).then(r => r.ok && +r.headers.get('content-length') <= 3e6 ? r.text() : Promise.reject()))] }; };
const BLOBS = new Map(); TITLES.blob = o => BLOBS.get(o.v)?.name || 'Файл'; SIZE.blob = [640, 520];
fillers.blob = (o, w) => { const f = BLOBS.get(o.v); if (w.sig || !f) return; const u = f.url ||= URL.createObjectURL(f); w.onclose = () => { URL.revokeObjectURL(u); BLOBS.delete(o.v); }; w.bd.classList.add('flex'); return { st: 'done', sig: '1', out: [el('div', 'dim', `${f.name} · ${size(f.size)} · перетащен в окно`), ...preview(f.name, u, f.size, () => f.text())] }; };
TITLES.ls = o => 'Папка: ' + (o.v || 'Этот компьютер'); SIZE.ls = [460, 560];
fillers.ls = (o, w) => {
  if (w.sig) return; const list = el('div', 'dim', 'Читаю…'), bar = el('div', 'bts'), inp = el('input'); inp.value = o.v; inp.placeholder = 'путь к папке'; inp.style.flex = 1; inp.onkeydown = e => { if (e.key === 'Enter') open({ k: 'ls', v: inp.value.trim() }, e); };
  bar.append(btn('↑', e => { const p = o.v.replace(/[\\/]+$/, ''), up = /^[A-Za-z]:$/.test(p) ? '' : p.replace(/[\\/][^\\/]*$/, '') + (/^[A-Za-z]:[^\\/]*$/.test(p.replace(/[\\/][^\\/]*$/, '')) ? '\\' : ''); open({ k: 'ls', v: up }, e); }), inp);
  fetch(`/ls?t=${TOK}&p=${encodeURIComponent(o.v)}`).then(r => r.json()).then(d => { if (d.err) { list.textContent = 'Нет доступа: ' + d.err; return; } list.className = ''; list.replaceChildren(...d.items.map(i => { const p = o.v ? (o.v.replace(/[\\/]+$/, '') + '\\' + i.n) : i.n, k = i.d ? '📁' : { img: '🖼', aud: '♪', vid: '🎬', pdf: '📄', md: '📝', bin: '⚙', txt: '📃' }[kindOf(i.n)], r = link(i.d ? { k: 'ls', v: p } : { k: 'view', v: p }, k, i.n + (i.d ? '' : '  · ' + size(i.size))); return r; }), ...(d.more ? [el('div', 'dim', 'Показаны первые 3000')] : [])); }, () => { list.textContent = 'Ошибка чтения'; });
  w.bd.classList.add('flex'); list.style.overflow = 'auto'; list.style.flex = 1; return { st: 'done', sig: '1', out: [bar, list] };
};
addEventListener('dragover', e => { if (e.dataTransfer?.types?.includes('Files')) { e.preventDefault(); document.body.classList.add('dropping'); } });
addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('dropping'); });
addEventListener('drop', e => { if (!e.dataTransfer?.files?.length) return; e.preventDefault(); document.body.classList.remove('dropping'); [...e.dataTransfer.files].slice(0, 8).forEach((f, i) => { const id = 'b' + Date.now() + i; BLOBS.set(id, f); setTimeout(() => open({ k: 'blob', v: id }, i ? null : e), i * 90); }); });

// ---------- окна экосистемы ----------
TITLES.eco = o => { const n = ecos.map.get(o.v) || ecos.gather().find(n => n.id === o.v); return n ? `${ECON[n.kind]}: ${n.name}` : 'Экосистема'; }; SIZE.eco = [460, 460];
fillers.eco = (o, w) => {
  const n = ecos.map.get(o.v) || ecos.gather().find(n => n.id === o.v); if (!n) return; const cs = S.calls.filter(c => ecos.idOf(c) === n.id || (n.kind === 'plugin' && (ecos.idOf(c) || '').startsWith('sk:' + n.name + ':'))), sig = cs.length + '|' + (n.h > .1); if (sig === w.sig) return;
  const out = [kv('Что это', ECON[n.kind])], p = n.pl, s = n.s; if (n.kind === 'core') out.push(kv('Модель', S.model || '—'), kv('Вызовов в сессии', S.calls.length), kv('Навыков и плагинов', ecos.nodes.length));
  if (p) { out.push(kv('Версия', p.v || '—'), kv('Включён', p.on ? 'да' : 'нет')); if (p.d) out.push(el('pre', '', p.d)); out.push(kv('Папка', p.p, { k: 'ls', v: p.p })); for (const [t, L, f] of [['НАВЫКИ', p.skills, x => ({ k: 'eco', v: `sk:${p.n}:${x.n}` })], ['КОМАНДЫ', p.cmds, x => ({ k: 'view', v: x.p })], ['АГЕНТЫ', p.agents, x => ({ k: 'view', v: x.p })]]) if (L.length) { out.push(el('h4', '', `${t}: ${L.length}`)); for (const x of L) out.push(link(f(x), '·', x.n + (x.d ? ' — ' + x.d.slice(0, 90) : ''))); } if (p.hooks.length) out.push(el('h4', '', 'ХУКИ'), el('div', '', p.hooks.join(', '))); }
  if (s) { if (s.d) out.push(el('pre', '', s.d)); out.push(kv('Файл', s.p, { k: 'view', v: /\.md$/.test(s.p) ? s.p : s.p + '\\SKILL.md' })); }
  if (n.kind === 'hook') out.push(el('div', 'dim', 'Хук — команда, которую Claude Code сам запускает на этом событии. Узел вспыхивает, когда событие происходит.'));
  if (n.kind === 'mcp') out.push(el('div', 'dim', 'MCP-сервер даёт Claude дополнительные инструменты.')); out.push(el('h4', '', cs.length ? `ВЫЗОВЫ В СЕССИИ: ${cs.length}` : 'В ЭТОЙ СЕССИИ НЕ ВЫЗЫВАЛСЯ')); cs.slice(-30).reverse().forEach(c => out.push(callRow(c))); return { st: n.h > .1 ? 'busy' : 'done', sig, out };
};
