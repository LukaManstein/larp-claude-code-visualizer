import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const $ = id => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const base = p => p.split(/[\\/]/).filter(Boolean).pop() || p;
const hash = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
const rng = seed => () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const gauss = r => Math.sqrt(-2 * Math.log(r() + 1e-9)) * Math.cos(6.2832 * r());
const fmt = n => n >= 1e6 ? (n / 1e6).toFixed(2) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'k' : String(n);
const short = n => n.replace(/^mcp__.*__/, '');
const secs = ms => ms < 60000 ? (ms / 1000).toFixed(1) + ' с' : Math.floor(ms / 60000) + ' мин ' + Math.round(ms % 60000 / 1000) + ' с';
const clock = t => new Date(t).toLocaleTimeString('ru');
const VERB = { Read: 'Читает', Write: 'Создаёт файл', Edit: 'Правит', NotebookEdit: 'Правит блокнот', Bash: 'Выполняет команду', PowerShell: 'Выполняет команду', Grep: 'Ищет в файлах', Glob: 'Ищет файлы', WebSearch: 'Ищет в интернете', WebFetch: 'Читает страницу', Agent: 'Запускает агента', Task: 'Запускает агента', Workflow: 'Запускает группу агентов', ToolSearch: 'Подключает инструменты', Skill: 'Загружает навык', AskUserQuestion: 'Спрашивает вас', SendMessage: 'Пишет агенту', TaskStop: 'Останавливает задачу' };
const verb = c => `${VERB[c.n] || 'Использует ' + short(c.n)}: ${c.f ? base(c.f) : c.x || ''}`;

// ---------- данные ----------
// RAW и G — все сессии сразу; S — только выбранная
const S = { ev: [], tools: new Map(), files: new Map(), calls: [], pend: new Map(), usage: new Map(), list: [], cwd: '', last: 0, energy: 0, model: '', err: 0, cur: null };
const G = { calls: new Map(), own: new Map(), live: new Map(), meta: new Map() };
let RAW = [], sel = '', evN = 0; const match = e => !sel || e.s === sel;
const okey = e => e.s + '|' + (e.a || '');
function owner(s, a) { // «владелец»: сама сессия (a='') или её агент
  const k = s + '|' + (a || ''); let o = G.own.get(k);
  if (!o) { o = { k, s, a: a || '', calls: [], ev: [], usage: new Map(), cwd: '', title: '', last: 0, t0: 0, err: 0, cur: null }; G.own.set(k, o); } return o;
}
function note(e, live) {
  if (!e.s) return; e.i = ++evN; const o = owner(e.s, e.a); o.last = Math.max(o.last, e.t); o.t0 ||= e.t; if (e.cwd && !o.cwd) o.cwd = e.cwd;
  if (e.k === 'usage') { o.usage.set(e.id, e); if (o.usage.size > 600) o.usage.delete(o.usage.keys().next().value); o.model = e.model; return; }
  if (e.k === 'prompt' && !o.title) o.title = e.x;
  if (e.k === 'tool') { if (G.calls.has(e.id)) return; const c = { ...e, st: 'run' }; G.calls.set(e.id, c); o.calls.push(c); o.cur = c; if (G.calls.size > 4000) G.calls.delete(G.calls.keys().next().value); if (o.calls.length > 400) o.calls.shift(); }
  else if (e.k === 'result') { const c = G.calls.get(e.id); if (c) { c.st = e.err ? 'err' : 'ok'; c.ms = Math.max(0, e.t - c.t); c.res = e.res; e.n = c.n; e.f = c.f; e.x = e.err ? c.x : ''; if (e.err) o.err++; } }
  o.ev.push(e); if (o.ev.length > 300) o.ev.shift();
}
const metaOf = o => G.meta.get(o.k) || {};
const sesName = s => { const l = G.live.get(s), o = G.own.get(s + '|'); return l?.name || o?.title?.slice(0, 40) || s.slice(0, 8); };
const ownName = o => o.a ? metaOf(o).desc || metaOf(o).type || 'агент ' + o.a : sesName(o.s);
function state(o) { // busy | wait | idle | done
  const l = G.live.get(o.s), age = Date.now() - o.last, run = o.cur?.st === 'run';
  if (o.a) return metaOf(o).done || !l || (l.st === 'idle' && age > 15000) || age > 6e5 ? 'done' : 'busy';
  if (!l) return age < 12000 ? 'busy' : 'done';
  return /busy|run|work|active/i.test(l.st) ? 'busy' : /wait|input|perm|ask|block|need/i.test(l.st) ? 'wait' : l.st ? 'idle' : run || age < 8000 ? 'busy' : 'idle';
}
const STATE = { busy: 'РАБОТАЕТ', wait: 'НУЖЕН ВАШ ОТВЕТ', idle: 'ЖДЁТ ЗАДАЧУ', done: 'ЗАВЕРШЁН' };
const doing = o => { const st = state(o); if (st !== 'busy') return { wait: 'Ждёт вашего ответа в терминале', idle: 'Готов, ждёт задачу', done: 'Завершил работу' }[st]; const c = o.cur; return c?.st === 'run' ? verb(c) : 'Думает…'; };
function ingest(e, live) {
  if (e.k === 'usage') { S.usage.delete(e.a + e.id); S.usage.set(e.a + e.id, e); if (S.usage.size > 600) S.usage.delete(S.usage.keys().next().value); if (!e.a && e.model && e.model[0] !== '<') S.model = e.model; return; }
  S.ev.push(e); if (S.ev.length > 800) S.ev.shift();
  if (e.k === 'tool') {
    const t = S.tools.get(e.n) || { n: 0, err: 0 }; t.n++; S.tools.set(e.n, t);
    const c = G.calls.get(e.id) || e; S.pend.set(e.id, c); S.calls.push(c); if (S.calls.length > 600) S.calls.shift(); S.cur = c;
    if (e.f) { const f = S.files.get(e.f) || { n: 0 }; f.n++; f.t = e.t; f.tool = e.n; S.files.delete(e.f); S.files.set(e.f, f); }
  } else if (e.k === 'result' && S.pend.delete(e.id) && e.err) { S.err++; const t = S.tools.get(e.n); if (t) t.err++; }
  if (live) { S.last = performance.now(); S.energy = Math.min(1.8, S.energy + .55); }
}

