# Neuro LARP — Claude Code Visualizer

![Neuro LARP demo: live music-reactive scenes of a Claude Code session](docs/demo.gif)

**A sci-fi "hacker LARP" dashboard for [Claude Code](https://claude.com/claude-code):** watch your sessions as live 3D scenes that pulse to your music, run several Claude Code terminals side by side, and hand simple jobs to a **local LLM** (Qwen by default) — all in the browser, all on your own PC.

> Make your coding session look like a movie. It costs **zero tokens**: the visuals are built from Claude Code's local logs, nothing is sent to any model.

The interface is in **English by default** and switches to **Russian automatically** if your system language is Russian (or use the `RU / EN` button, or `?lang=en` / `?lang=ru`).

![Full interface: scene, session HUD, frequencies, panels with events, files, agents, limits, music and hardware](docs/screenshot.png)

## Features

- **8 live 3D scenes** (Three.js + bloom): LIVE, BRAIN, NETWORK, TORUS, HARDWARE, SKILLS, ORCHESTRA, TERRAIN. Keys `1`–`8`; `Shift`+digit opens a scene in its own window.
- **LIVE scene** — layered visuals (particle flow, spectrum ring, Pulsar-style waves, tunnel, trailing ribbons). Every ~30 s it picks a new combination and reassigns bass / mids / highs to the layers. Claude's tools and files are nodes; every tool call strikes its node with a lightning arc.
- **Music-reactive**: captures what your speakers play (Windows WASAPI loopback, no microphone), detects BPM and kicks; camera moves, pulses and a "director" that changes roles every phrase are synced to the beat. Milkdrop (Butterchurn) and ASCII Pulsar backgrounds, palette switcher.
- **Up to 8 Claude Code terminals** (xterm.js + node-pty), tiling and resizable windows, agent windows, chat view of the current session.
- **Panels**: usage limits, CPU / GPU / RAM / disks / temperatures, recent calls, music (Spotify or any Windows player: cover, controls, volume).
- **CODE** window with Sublime-style highlighting where edits type themselves out; **FILES** viewer (images, audio, video, Markdown, code — one click).
- **Screenshot** of the screen or `Ctrl+V` paste into the session.

## Local models

Neuro can start a local model and use it as a worker for Claude:

- the **QWEN** button starts / stops the model, opens a chat with it, or a Claude Code terminal running on it;
- `qwen-mcp.js` is an MCP server that lets Claude **delegate** big reads and simple tasks to the local model (`qwen_ask`, `qwen_agent`) to save limits:
  ```
  claude mcp add -s user qwen -- node /path/to/neuro/qwen-mcp.js
  ```

Out of the box it targets [Strata](https://github.com/Niko1221/Strata) with Qwen4-35B-A3B. **Any other local model works** if its server speaks the OpenAI API (`/v1/models`) and, for agent mode, the Anthropic Messages API (`/v1/messages`) — e.g. recent llama.cpp builds. Set:

| variable | meaning | default |
|---|---|---|
| `LOCAL_LLM_MODEL` | model name reported by `/v1/models` | `qwen4-35b-a3b-gsq-rco-iq3_xxs` |
| `LOCAL_LLM_PORT` | port of the local server | `8080` |
| `STRATA_CMD` | path to `strata.cmd` (used to start/stop the model) | `M:\Strata\terminal\current\bin\strata.cmd` |
| `STRATA_PRESET` | Strata launch preset | `Qwen4 64K` |

With a non-Strata server, start the model yourself; Neuro will detect it on the port.

## Run

Requirements: Windows 10/11, Node.js 20+, Claude Code installed and used at least once (logs in `~/.claude/projects`).

```
git clone https://github.com/LukaManstein/larp-claude-code-visualizer
cd larp-claude-code-visualizer
npm install
start.cmd
```

The server listens on `127.0.0.1:3200` only. A random access key is created in `.token` on first start and passed in the URL; keep it private — whoever has it can type into your terminals.

Optional environment: `NEURO_ROOT` (Claude Code projects folder), `NEURO_SESSIONS`.

## How it is built

- `server.js`, `extra.js` — Node HTTP + WebSocket server, log reader, terminals, local model control.
- `src/*.js` — the page, concatenated in name order into one module (`/app.js`).
- `sys.ps1` — hardware sensors; `media.ps1` — loopback audio analysis and media session info.
- `public/i18n/en.json` — English dictionary (translated by the local Qwen model).

## Credits

[Three.js](https://threejs.org) · [xterm.js](https://xtermjs.org) · [Butterchurn](https://github.com/jberg/butterchurn) · [Phoson](https://github.com/makesitgood/phoson) (MIT, Pulsar visual, in `public/phoson`) · terrain idea from [Strata](https://github.com/Niko1221/Strata) (MIT).

Unofficial fan project, not affiliated with or endorsed by Anthropic. "Claude" is a trademark of Anthropic.

MIT License.
