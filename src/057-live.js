// ---------- настроение музыки: тихо и плавно — холодные цвета; громко, плотно, часто бьёт — красный, тряска, вспышки ----------
const tint = el('div'); tint.id = 'tint'; $('stage').insertBefore(tint, $('labels')); const MOODS = [[0, 'СПОКОЙНО', 195], [.38, 'РИТМ', 285], [.68, 'АГРЕССИЯ', 0]];
const playing = () => BEAT.on && performance.now() - BEAT.t < 1500 && BEAT.loud > .04;
function moodFrame(dt) {
  const bps = BEAT.beats.length / 8, aim = playing() ? Math.max(0, Math.min(1, (bps - .8) * .32 + (BEAT.loud - .3) * 1.1 + AU.hi * .35 + AU.b * .25)) : 0; BEAT.mood += (aim - BEAT.mood) * Math.min(1, dt * 1.2);
  const m = BEAT.mood, on = playing() ? 1 : 0, hue = m < .5 ? 195 + m * 2 * 90 : 285 + (m - .5) * 2 * 75; tint.style.background = `hsl(${hue % 360} 100% 50%)`; tint.style.opacity = '0';
  if (on) { S.energy = Math.max(S.energy, BEAT.lvl * (.6 + m * .5)); } else ACC.set(cur.a);
  if (frameN % 3 === 0) document.documentElement.style.setProperty('--mood', m.toFixed(2));
}
function moodBeat(v) { } // эффекты на ударах убраны: остаются ASCII-фон и пульс точек
const moodName = () => { let r = MOODS[0]; for (const q of MOODS) if (BEAT.mood >= q[0]) r = q; return playing() ? r[1] : 'ТИШИНА'; };
// ---------- что играет: панель внизу в общем стиле, без всплывающих окон ----------
const HIST = []; let lastTrack = '';
function mediaIn(m) {
  MEDIA = m; const key = (m.title || '') + '|' + (m.artist || ''); if (m.title && key !== lastTrack) { lastTrack = key; HIST.unshift({ t: Date.now(), title: m.title, artist: m.artist, cover: m.cover }); HIST.length = Math.min(HIST.length, 30); if (m.st === 'Playing') { alertBar(`♪ Сейчас играет: ${m.artist ? m.artist + ' — ' : ''}${m.title}`);  MP.el?.animate([{ boxShadow: '0 0 40px var(--a)', borderColor: 'var(--a)' }, {}], 1200); } }
  const w = wins.get('media:media'); if (w) fill(w); musicPanel();
}
const MP = {};
function musicPanel() {
  const p = pn.music; if (!p) return; MP.el = p.d; if (!MP.root) {
    const r = MP.root = el('div', 'mus'), top = el('div', 'mtop'), tx2 = el('div'); MP.img = el('img'); MP.img.alt = ''; MP.ttl = el('b'); MP.art = el('div', 'dim'); MP.bar = el('div', 'mb'); MP.fill = el('i'); MP.bar.append(MP.fill); tx2.append(MP.ttl, MP.art, MP.bar); top.append(MP.img, tx2);
    const b = el('div', 'bts mc'); MP.play = btn('▶', () => tx({ m: 'media', c: 'play' })); b.append(btn('⏮', () => tx({ m: 'media', c: 'prev' })), MP.play, btn('⏭', () => tx({ m: 'media', c: 'next' })), MP.mood = el('em', 'moodl')); MP.c = el('canvas', 'vu'); MP.c.dataset.c = 'beat'; r.append(top, b, MP.c); p.b.replaceChildren(r); r.addEventListener('click', e => { if (!e.target.closest('button')) open({ k: 'media', v: 'media' }, e); }); r.dataset.tip = 'Щёлкните — подробнее и история треков';
  }
  const m = MEDIA, pos = m.st === 'Playing' && m.upd ? m.pos + (Date.now() - m.upd) / 1000 : m.pos || 0; MP.ttl.textContent = m.title || 'Ничего не играет'; MP.art.textContent = m.artist || (m.app ? m.app.replace(/\.exe$/i, '') : 'Запустите трек в Spotify'); if (MP.src !== m.cover) { MP.src = m.cover; MP.img.src = m.cover || ''; MP.img.style.visibility = m.cover ? '' : 'hidden'; }
  MP.fill.style.width = (m.dur ? Math.min(100, pos / m.dur * 100) : 0) + '%'; MP.play.textContent = m.st === 'Playing' ? '⏸' : '▶'; MP.mood.textContent = moodName(); p.c.textContent = m.dur ? `${mtime(pos)} / ${mtime(m.dur)}` : '';
}
fillers.media = (f => (o, w) => { const r = f(o, w), u = w.st; if (!u.hist) { u.hist = el('div'); u.mood = el('div', 'moodbar'); u.root.append(u.mood, el('h4', '', 'ИСТОРИЯ ТРЕКОВ'), u.hist); } u.mood.textContent = `НАСТРОЕНИЕ МУЗЫКИ: ${moodName()} · ${Math.round(BEAT.mood * 100)} %`; u.mood.style.setProperty('--m', BEAT.mood); const hs = HIST.map(h => h.t).join(); if (u.hs !== hs) { u.hs = hs; u.hist.replaceChildren(...HIST.map(h => row(clock(h.t).slice(0, 5), `${h.artist ? h.artist + ' — ' : ''}${h.title}`))); } return r; })(fillers.media);

// ---------- Qwen по поручению Claude ----------
TITLES.qtask = o => { const q = QLOG.find(x => x.t === o.v); return q ? 'Qwen: ' + (q.task || '').slice(0, 60) : 'Задача Qwen'; };
fillers.qtask = (o, w) => { const q = QLOG.find(x => x.t === o.v); if (!q || w.sig) return; return { st: q.err ? 'err' : 'done', sig: '1', out: [kv('Когда', clock(q.t)), kv('Режим', q.tool === 'agent' ? 'агент (сам читает и правит файлы)' : 'вопрос'), kv('Ответ', fmt(q.out || 0) + ' токенов'), kv('Ввод', fmt(q.in || 0) + ' токенов'), kv('Время', secs(q.ms || 0)), ...(q.cwd ? [kv('Папка', q.cwd, { k: 'ls', v: q.cwd })] : []), ...(q.turns ? [kv('Шагов', q.turns)] : []), ...(q.sid ? [btn('ПОКАЗАТЬ ЕГО СЕССИЮ', () => pick(q.sid))] : []), el('h4', '', 'ПОРУЧЕНИЕ'), el('pre', '', q.task || '')] }; };
fillers.lim = (f => (o, w) => { const r = f(o, w); if (!r) return; const d = QLOG.filter(x => x.t > new Date().setHours(0, 0, 0, 0)), a = d.reduce((s, x) => s + (x.out || 0), 0), b = d.reduce((s, x) => s + (x.in || 0), 0); r.out.splice(3, 0, el('h4', '', 'QWEN ВМЕСТО CLAUDE СЕГОДНЯ'), el('div', '', d.length ? `${d.length} поручений · ${fmt(a)} токенов ответа и ${fmt(b)} токенов чтения сделано локально, лимиты не тронуты` : 'Пока нет. Claude может поручать простые задачи Qwen инструментами qwen_ask и qwen_agent.'), ...d.slice(-6).reverse().map(x => link({ k: 'qtask', v: x.t }, clock(x.t).slice(0, 5), (x.err ? '✕ ' : '') + x.task))); return r; })(fillers.lim);

// ---------- редактор кода в стиле Sublime: правка Claude печатается в окне ----------
const KW = new Set('const let var function return if else for while do switch case break continue new class extends import from export default async await try catch finally throw typeof instanceof in of this super null undefined true false def lambda pass yield with as elif not and or is None True False self fn pub mut impl struct enum match use mod trait where loop int float char void bool string public private protected static final package interface param begin end then foreach echo local'.split(' '));
const HASH = /\.(py|ps1|psm1|sh|bash|yml|yaml|toml|rb|pl|r|conf|ini|cmd|bat)$/i;
function hl(s, f) { // одна строка: комментарии, строки, числа, ключевые слова, вызовы функций
  const e = t => t.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]), re = HASH.test(f) ? /(#.*$|"(?:\\.|[^"\\])*"?|'(?:\\.|[^'\\])*'?|\b\d[\w.]*\b|[A-Za-z_$][\w$-]*(?=\s*\()|[A-Za-z_$][\w$]*|[{}()[\];,.:=+\-*/<>!&|?%^~@]+)/g : /(\/\/.*$|\/\*.*?(?:\*\/|$)|<!--.*?(?:-->|$)|"(?:\\.|[^"\\])*"?|'(?:\\.|[^'\\])*'?|`(?:\\.|[^`\\])*`?|\b\d[\w.]*\b|[A-Za-z_$][\w$]*(?=\s*\()|[A-Za-z_$][\w$]*|[{}()[\];,.:=+\-*/<>!&|?%^~@]+)/g;
  let o = '', i = 0; for (const m of s.matchAll(re)) { o += e(s.slice(i, m.index)); const t = m[0], c = /^(\/\/|#|\/\*|<!--)/.test(t) ? 'c' : /^["'`]/.test(t) ? 's' : /^\d/.test(t) ? 'n' : KW.has(t) ? 'k' : /^[A-Za-z_$]/.test(t) && /^\s*\(/.test(s.slice(m.index + t.length)) ? 'f' : /^[A-Z][A-Z0-9_]+$/.test(t) || /^[A-Z]/.test(t) ? 't' : /^[A-Za-z_$]/.test(t) ? '' : 'p'; o += c ? `<i class="h${c}">${e(t)}</i>` : e(t); i = m.index + t.length; } return o + e(s.slice(i));
}
let CODE = { on: 1, tabs: [], files: new Map() }; try { CODE.on = localStorage.code === '0' ? 0 : 1; } catch { }
function codeEv(e) {
  if (e.k !== 'result' || e.err) return; const c = G.calls.get(e.id); if (!c || !/^(Edit|Write|MultiEdit)$/.test(c.n) || !c.f || c.neu == null) return;
  CODE.tabs = [c.f, ...CODE.tabs.filter(f => f !== c.f)].slice(0, 7); CODE.files.set(c.f, { c, at: performance.now() }); if (!CODE.on && !wins.has('code:live')) return;
  const w = wins.get('code:live') || open({ k: 'code', v: 'live' }, null); w.st.show?.(c.f, true);
}
TITLES.code = () => 'Редактор · ' + (CODE.cur ? base(CODE.cur) : 'правки Claude'); SIZE.code = [760, 560];
fillers.code = (o, w) => {
  if (w.sig) return; const u = w.st, tabs = el('div', 'tabs'), wrap = el('div', 'ed'), gut = el('div', 'gut2'), code = el('div', 'code2'), mini = el('canvas', 'mini'), bar = el('div', 'stat'); wrap.append(gut, code, mini); w.bd.classList.add('flex', 'nopad'); w.el.classList.add('sub');
  const auto = btn('', () => { CODE.on ^= 1; keep('code', CODE.on); auto.textContent = CODE.on ? 'АВТО ✓' : 'АВТО ✕'; }); auto.textContent = CODE.on ? 'АВТО ✓' : 'АВТО ✕'; auto.dataset.tip = 'Открывать редактор при каждой правке Claude';
  const drawTabs = () => { tabs.replaceChildren(...CODE.tabs.map(f => { const t = el('span', f === CODE.cur ? 'on' : '', base(f)); t.dataset.tip = f; t.onclick = () => u.show(f, false); return t; }), el('i', 'sp'), auto); };
  const paintMini = (L, a, b) => { const H = mini.clientHeight, W = mini.clientWidth; if (!H) return; mini.width = W; mini.height = H; const x = mini.getContext('2d'), k = Math.min(3, H / Math.max(1, L.length)); x.fillStyle = '#ffffff10'; x.fillRect(0, 0, W, H); L.forEach((l, i) => { const n = Math.min(W - 4, l.replace(/\t/g, '  ').length * .7); x.fillStyle = i >= a && i < b ? '#a6e22e' : /^\s*(\/\/|#)/.test(l) ? '#75715e' : '#f8f8f288'; x.fillRect(2 + (l.match(/^\s*/)[0].length * .7), i * k, n, Math.max(1, k - .5)); }); const v = code.scrollTop / Math.max(1, code.scrollHeight) * L.length * k; x.strokeStyle = '#ffffff55'; x.strokeRect(.5, v, W - 1, code.clientHeight / 19 * k); };
  u.show = async (f, animate) => {
    CODE.cur = f; drawTabs(); w.t.textContent = title(o); const it = CODE.files.get(f), c = it?.c, id = (u.id || 0) + 1; u.id = id; let txt = null;
    try { const r = await fetch(furl(f)); if (r.ok && +r.headers.get('content-length') < 2e6) txt = await r.text(); } catch { } if (u.id !== id) return;
    const neu = c?.neu || '', L = (txt ?? neu).split(/\r?\n/), idx = txt != null && neu ? txt.replace(/\r\n/g, '\n').indexOf(neu.replace(/\r\n/g, '\n')) : 0, a = idx > 0 ? txt.replace(/\r\n/g, '\n').slice(0, idx).split('\n').length - 1 : 0, b = neu ? a + neu.split(/\r?\n/).length : 0;
    gut.replaceChildren(...L.slice(0, 5000).map((_, i) => el('div', i >= a && i < b ? 'chg' : '', String(i + 1)))); const rows = L.slice(0, 5000).map((l, i) => { const d = el('div', i >= a && i < b ? 'chg' : ''); d.innerHTML = hl(l, f) || ' '; return d; }); code.replaceChildren(...rows);
    if (c?.old && animate) { const g = el('div', 'ghost2'); g.textContent = c.old.split('\n').slice(0, 30).join('\n'); rows[a]?.before(g); setTimeout(() => g.classList.add('gone'), 900); setTimeout(() => g.remove(), 1900); }
    const top = Math.max(0, a - 6) * 19; code.scrollTop = top; gut.scrollTop = top; paintMini(L, a, b); bar.textContent = `${f}  ·  строк ${L.length}  ·  ${c ? (c.n === 'Write' ? 'новый файл' : 'правка') + ' строки ' + (a + 1) + '–' + b : 'просмотр'}${txt == null && c ? '  ·  файл не прочитан, показан только новый текст' : ''}`;
    if (animate && b > a) { // печать: новые строки появляются символ за символом
      const seg = rows.slice(a, b), src = L.slice(a, b), total = src.reduce((s, l) => s + l.length + 1, 0), per = Math.max(2, total / 110); let li = 0, ch = 0; seg.forEach(r => { r.innerHTML = ' '; r.classList.add('typing'); });
      const step = () => { if (u.id !== id) return; let n = per; while (n > 0 && li < src.length) { const take = Math.min(n, src[li].length - ch + 1); ch += take; n -= take; seg[li].innerHTML = hl(src[li].slice(0, ch), f) + (ch <= src[li].length ? '<b class="cur">▍</b>' : ''); if (ch > src[li].length) { seg[li].classList.remove('typing'); seg[li].classList.add('done'); li++; ch = 0; } } if (li < src.length) { const r = seg[li]; if (r.offsetTop > code.scrollTop + code.clientHeight - 60) { code.scrollTop = r.offsetTop - code.clientHeight / 2; gut.scrollTop = code.scrollTop; } requestAnimationFrame(step); } };
      requestAnimationFrame(step);
    }
  };
  code.onscroll = () => { gut.scrollTop = code.scrollTop; }; mini.onclick = e => { const k = e.offsetY / mini.clientHeight; code.scrollTop = k * code.scrollHeight - code.clientHeight / 2; };
  drawTabs(); if (CODE.tabs[0]) setTimeout(() => u.show(CODE.tabs[0], false)); else code.append(el('div', 'dim', 'Здесь появится код, когда Claude что-нибудь напишет или исправит.'));
  return { st: 'done', sig: '1', out: [tabs, wrap, bar] };
};
