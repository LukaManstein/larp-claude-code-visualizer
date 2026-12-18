'use strict';
// MCP-сервер для Claude Code: Claude отдаёт простые задачи локальному Qwen и не тратит на них свои токены.
// Протокол: JSON-RPC 2.0 построчно через stdin/stdout. Журнал задач: qwen-log.jsonl рядом с этим файлом (его показывает Neuro).
const http = require('http'), fs = require('fs'), path = require('path'), { spawn } = require('child_process');
const PORT = +process.env.LOCAL_LLM_PORT || 8080, MODEL = process.env.LOCAL_LLM_MODEL || 'qwen4-35b-a3b-gsq-rco-iq3_xxs', STRATA = (process.env.STRATA_CMD || 'M:\\Strata\\terminal\\current\\bin\\strata.cmd'), LOG = path.join(__dirname, 'qwen-log.jsonl');
const ENV = { ANTHROPIC_BASE_URL: `http://127.0.0.1:${PORT}`, ANTHROPIC_AUTH_TOKEN: 'strata-local', ANTHROPIC_MODEL: MODEL, ANTHROPIC_SMALL_FAST_MODEL: MODEL, ANTHROPIC_DEFAULT_SONNET_MODEL: MODEL, ANTHROPIC_DEFAULT_OPUS_MODEL: MODEL, ANTHROPIC_DEFAULT_HAIKU_MODEL: MODEL, CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1', DISABLE_AUTOUPDATER: '1', DISABLE_TELEMETRY: '1', CLAUDE_CODE_MAX_CONTEXT_TOKENS: '65536', CLAUDE_CODE_MAX_OUTPUT_TOKENS: '8192' };
const log = o => { try { fs.appendFileSync(LOG, JSON.stringify({ t: Date.now(), ...o }) + '\n'); } catch { } };
const up = () => new Promise(r => { const q = http.get({ host: '127.0.0.1', port: PORT, path: '/v1/models', timeout: 2500 }, s => { let b = ''; s.on('data', d => b += d); s.on('end', () => r(b.includes(MODEL))); }); q.on('error', () => r(false)); q.on('timeout', () => { q.destroy(); r(false); }); });
async function ensure() { // если Qwen выключен, запускает его и ждёт до 3 минут
  if (await up()) return; if (!fs.existsSync(STRATA)) throw new Error('Strata не найдена на диске M:');
  spawn('cmd.exe', ['/d', '/s', '/c', `""${STRATA}" launch --preset "Qwen4 64K" --no-tui --yes"`], { windowsHide: true, windowsVerbatimArguments: true, stdio: 'ignore', env: { ...process.env, STRATA_DATA_DIR: 'M:\\Strata', STRATA_RAM_KEEP_GIB: '3' } }).on('error', () => { });
  for (let i = 0; i < 90; i++) { await new Promise(r => setTimeout(r, 2000)); if (await up()) return; } throw new Error('Qwen не запустился за 3 минуты');
}
function chat(messages, max) {
  return new Promise((res, rej) => {
    const body = JSON.stringify({ model: MODEL, messages, max_tokens: max, stream: false }), t0 = Date.now();
    const q = http.request({ host: '127.0.0.1', port: PORT, path: '/v1/chat/completions', method: 'POST', headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) }, timeout: 900000 }, s => { let b = ''; s.setEncoding('utf8'); s.on('data', d => b += d); s.on('end', () => { try { const o = JSON.parse(b); if (!o.choices) throw new Error(b.slice(0, 300)); res({ text: o.choices[0].message.content || '', u: o.usage || {}, ms: Date.now() - t0 }); } catch (e) { rej(e); } }); });
    q.on('error', rej); q.on('timeout', () => q.destroy(new Error('Qwen не ответил за 15 минут'))); q.end(body);
  });
}
async function ask({ prompt, files = [], system, max_tokens = 4096 }) {
  if (typeof prompt !== 'string' || !prompt.trim()) throw new Error('Нужен prompt'); await ensure(); let ctx = '', total = 0;
  for (const f of (Array.isArray(files) ? files : []).slice(0, 30)) { let t; try { t = fs.readFileSync(f, 'utf8'); } catch (e) { ctx += `\n\n=== ${f}: не прочитан (${e.code}) ===`; continue; } if (total + t.length > 180000) t = t.slice(0, Math.max(0, 180000 - total)) + '\n…[обрезано]'; total += t.length; ctx += `\n\n=== ${f} ===\n${t}`; }
  const m = [{ role: 'system', content: system || 'Ты аккуратный помощник-исполнитель. Отвечай по делу, без вступлений. Если задачу нельзя выполнить надёжно, так и скажи.' }, { role: 'user', content: prompt + ctx }];
  const r = await chat(m, Math.min(8192, max_tokens | 0 || 4096)); log({ tool: 'ask', task: prompt.slice(0, 200), files: files.length, in: r.u.prompt_tokens || 0, out: r.u.completion_tokens || 0, ms: r.ms });
  return `${r.text.trim()}\n\n[Qwen: ${r.u.completion_tokens || '?'} ток. ответа, ${r.u.prompt_tokens || '?'} ток. ввода, ${(r.ms / 1000).toFixed(1)} с]`;
}
async function agent({ task, cwd, allow_bash = false, timeout_s = 600 }) {
  if (typeof task !== 'string' || !task.trim()) throw new Error('Нужен task'); if (typeof cwd !== 'string' || !path.isAbsolute(cwd) || !fs.existsSync(cwd)) throw new Error('cwd должен быть существующей папкой (полный путь)'); await ensure();
  const env = {}; for (const [k, v] of Object.entries(process.env)) if (!/^(CLAUDE|ANTHROPIC_API_KEY)/i.test(k)) env[k] = v; Object.assign(env, ENV);
  const tools = ['Read', 'Grep', 'Glob', 'Edit', 'Write', 'MultiEdit', 'LS', ...(allow_bash ? ['Bash', 'PowerShell'] : [])].join(','), t0 = Date.now();
  return new Promise((res, rej) => {
    const p = spawn('cmd.exe', ['/d', '/c', 'claude', '-p', '--output-format', 'json', '--model', MODEL, '--allowedTools', tools, '--permission-mode', 'acceptEdits'], { cwd, env, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] }); let out = '', err = '';
    p.stdout.on('data', d => out += d); p.stderr.on('data', d => err += d); p.stdin.end(task); const k = setTimeout(() => { spawn('taskkill', ['/pid', String(p.pid), '/t', '/f'], { windowsHide: true }); }, Math.min(3600, timeout_s | 0 || 600) * 1000);
    p.on('error', e => { clearTimeout(k); rej(e); }); p.on('close', () => { clearTimeout(k); let o; try { o = JSON.parse(out.slice(out.indexOf('{'))); } catch { return rej(new Error('Агент Qwen завершился без ответа: ' + (err || out).slice(-400))); } const u = o.usage || {};
      log({ tool: 'agent', task: task.slice(0, 200), cwd, in: (u.input_tokens || 0) + (u.cache_read_input_tokens || 0), out: u.output_tokens || 0, ms: Date.now() - t0, turns: o.num_turns, sid: o.session_id, err: !!o.is_error });
      res(`${String(o.result || '').trim()}\n\n[агент Qwen: ${o.num_turns || '?'} шагов, ${((Date.now() - t0) / 1000).toFixed(0)} с, сессия ${o.session_id || '?'}${o.is_error ? ', С ОШИБКОЙ' : ''}]`); });
  });
}
const TOOLS = [
  { name: 'qwen_ask', description: 'Ask the local Qwen4 model (free, no Claude tokens). For simple self-contained work: summarize or explain files, drafts, translations, boilerplate, regexes, small scripts, test data. Pass file paths in `files`: the server reads them, so their content never enters your context. Check the answer before relying on it.', inputSchema: { type: 'object', properties: { prompt: { type: 'string' }, files: { type: 'array', items: { type: 'string' }, description: 'absolute paths, read by the server' }, system: { type: 'string' }, max_tokens: { type: 'integer' } }, required: ['prompt'] } },
  { name: 'qwen_agent', description: 'Run a Claude Code agent on the local Qwen4 model in a folder (free). It can read, search and edit files there (Bash only with allow_bash). For simple, well-specified multi-step chores; give exact instructions and review its changes.', inputSchema: { type: 'object', properties: { task: { type: 'string' }, cwd: { type: 'string', description: 'absolute folder' }, allow_bash: { type: 'boolean' }, timeout_s: { type: 'integer' } }, required: ['task', 'cwd'] } }
];
const INSTR = 'Local Qwen4 (35B, ~150 tok/s, free). Delegate simple, low-risk tasks to it to save Claude tokens: summaries of big files (pass paths in files), boilerplate, translations, drafts, simple edits via qwen_agent. Keep planning, hard reasoning and final review yourself.';
const send = o => process.stdout.write(JSON.stringify(o) + '\n');
let buf = ''; process.stdin.setEncoding('utf8'); process.stdin.on('data', d => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (l) handle(l); } });
async function handle(l) {
  let m; try { m = JSON.parse(l); } catch { return; } const { id, method, params } = m; if (id === undefined) return;
  if (method === 'initialize') return send({ jsonrpc: '2.0', id, result: { protocolVersion: params?.protocolVersion || '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'qwen', version: '1.0.0' }, instructions: INSTR } });
  if (method === 'tools/list') return send({ jsonrpc: '2.0', id, result: { tools: TOOLS } }); if (method === 'ping') return send({ jsonrpc: '2.0', id, result: {} });
  if (method === 'tools/call') { const f = { qwen_ask: ask, qwen_agent: agent }[params?.name]; if (!f) return send({ jsonrpc: '2.0', id, error: { code: -32602, message: 'нет такого инструмента' } }); try { send({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: await f(params.arguments || {}) }] } }); } catch (e) { log({ tool: params.name, err: true, task: String(params.arguments?.prompt || params.arguments?.task || '').slice(0, 200) }); send({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: 'Ошибка: ' + e.message }], isError: true } }); } return; }
  send({ jsonrpc: '2.0', id, error: { code: -32601, message: 'метод не поддерживается' } });
}
