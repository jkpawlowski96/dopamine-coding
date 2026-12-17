# 📚 Features, Configuration & API Reference

> **Docs:** [🏠 README](../README.md) · [🍎 macOS Guide](INSTALL_MACOS.md) · [🐧 Linux Guide](INSTALL_LINUX.md) · [🤖 AI End-to-End Install](AI_INSTALL.md) · **📚 Features, Config & API**

Complete reference for everything inside **Dopamine Coding**: all workspace boards, AI review workflows, environment variables, REST/SSE API endpoints, and local storage paths.

---

## 📋 Table of Contents

- [1. Workspace Boards & Features](#1-workspace-boards--features)
- [2. Configuration (Environment Variables)](#2-configuration-environment-variables)
- [3. Local Storage & Files](#3-local-storage--files)
- [4. npm Scripts](#4-npm-scripts)
- [5. REST & SSE API Reference](#5-rest--sse-api-reference)

---

## 1. Workspace Boards & Features

### 🏠 Start & Panel Dashboard
- Unified command center with instant navigation across **Terminals**, **Review**, **PRs**, **AI Hub**, and **Automations**.
- Live status counters prefetched in the background (active AI/shell terminals, open PRs, PRs awaiting your review, watched PRs, unread automation alerts).
- Switchable **3 Visual Vibes** via a downward-opening dropdown: **Dopamine** (Dark / Light), **01 Hacker** (dark-only stealth HUD with 1-click **Green / Red / Blue** phosphor accent cycling), and **Zen** (calm **VS Code Modern / GitHub** Dark+ & Light+ with zero idle/ambient motion and crisp button feedback), plus **EN / PL / ES** UI & AI output, **Profile → Settings** (housing **Reset app data**), and **Corporate vs Sarcastic** review tone.

### 🖥️ Live AI Terminals & Local Shell (`Terminals`)
- **Real Local POSIX PTY + WebSockets + `xterm.js`:** spawns native `claude`, `agy` (Antigravity CLI), or `zsh`/`bash` processes locally in your chosen repository via a zero-dependency Python 3 PTY bridge (`server/src/ptyBridge.py`) with streaming UTF-8 decoding and `TIOCSWINSZ` / `SIGWINCH` resize support.
- **Graphical Multi-Grid & Drag-to-Swap:** switch between `1×1`, `2×1`, `1×2`, `2×2`, `3×1`, and `1×3` layouts across 100% of the window width (with persisted slot assignments in `localStorage`), collapse/expand the sidebar (`◀`/`▶`), quick-add terminals in 1 click (`+ Terminal`, `+ Agy`, `+ Claude`), and drag headers or sidebar cards onto any tile to swap positions.
- **Per-Terminal 1-to-1 Context Window Gauge (`200k` / `1M`) & `/compact`:** tracks live context usage for both **Claude Code (`200k`/`1M`)** and **Antigravity CLI (`1M`)** by isolating each terminal to its own JSONL/transcript log plus PTY status parsing — displayed as a micro-bar + `%` badge on sidebar cards and a full gauge pill in the pane header with threshold colors (`<65%`, `65–84%`, `≥85%`) and 1-click **`⚡ /compact`** (`POST /api/terminals/:id/compact`).
- **Live Session Telemetry, Activity Pills & 3-Vibe Interaction Alerts:** live uptime (`⏱`), AI cost (`💰`), automatic **live session name detection** (OSC 0/2 + `/rename`), accurate **`••• Busy`** vs **`❯ Input`** / **`🔐 Confirm`** status pills (filtering out invisible ANSI cursor blinks & `SIGWINCH` layout-resize redraws), and a toggleable **`🔔 AI Alerts`** 5-second visual alert on card & pane border tailored to **Dopamine** (neon pulse), **Zen** (calm breathing halo), and **Hacker** (CRT phosphor strobe).
- **Redesigned Sidebar (List / Carousel, Collapsible Groups, Drag-to-Reorder & History Resume):** single-row dropdown menus for **Filter**, **Group** (**Repo** / **Type** with collapsible headers), and **History time range** (default `7d` + custom days), drag-to-reorder persistence, toggle between expanded **List (`≡`)** and cursor-scrubbed hover-expand **Carousel (`🎡`)**, plus a **`🕘 History` tab** (`GET /api/terminals/history`) discovering local Claude Code & Antigravity CLI sessions for 1-click `--resume` or drag-and-drop into any grid slot.
- **Native Folder Picker & Light/Dark Readability:** browse any directory with native OS Finder (`osascript`) / Linux `zenity`/`kdialog` (`POST /api/local/pick-directory`), pop out into native `iTerm2`/`Terminal.app`, and enjoy `COLORFGBG` + **OSC 10/11** + light-mode ANSI bubble remapping so terminals look native in both Light and Dark themes.

### 🎞️ Reel-Based Code Review
- **PR Map & Intro Slides:** before diving into code, the AI maps the PR's goal, modules, decisions, and generates context slides using a **10-style AI slide catalog** (including flow, compare, list, risks, scope, timeline, etc.).
- **Interactive Intro Controls:** tap **Explain better** on any intro slide to unpack it in a clearer visual format, or **More slides** for deeper context, or jump straight **To code**.
- **12×8 Grid Code Reels:** a **10-style code reel catalog** placing caller/callee or before/after blocks side by side with relation arrows (`calls`, `data`, `depends`, `conflict`, `relates`, `tests`) and severity levels (`info`, `minor`, `major`, `blocker`).
- **Fast Review Loop & Multi-Line Inline Comments:** tap **✅ OK**, **🐛 Problem**, **🤷 Unsure**, or **↷ Skip** (with full undo and **Faster** mode); click anywhere on a code line or **drag across multiple lines** to leave single- or multi-line (`start_line`–`line`) inline comments with live **GitHub `@mention` autocomplete** — saved immediately to the session so notes are never lost.
- **Report & Send (Verdict Reasoning, AI Rewrite & Publishing):** rich review analytics (coverage, severities, OK/flagged breakdown), clear recommendation (**Approve** / **Comment** / **Request Changes**), **🔄 Refresh AI** & **✨ AI Prompt** rewriting on both the overall review comment and every individual inline comment, an actionable **Continue Review / Stop Preparing More Reels** banner when opened mid-review, and **1-Click Send** (Private Pending Draft or immediate submit — which also automatically stops background reel generation) plus **Manual Terminal (`gh api`)** and **Export Markdown**.

### 📬 PR Boards (`PRs`)
- **My PRs:** overview of your `open`, `merged`, `closed`, or `all` pull requests with CI check states, review decisions, merge readiness, and a **PR Fix Modal** that locates your local git clone (`DC_REPOS_DIR` + standard workspace folders) and prepares/launches fix commands.
- **Review Radar:** tracks PRs waiting for your review — both direct requests and **GitHub Team** review requests (requires `gh auth refresh -s read:org` to list your org teams), flagging re-reviews, new commits, and threads needing your reply.
- **PR Watchlist:** pin any GitHub PR URL with an optional personal note and monitor its live status alongside your boards.
- **Dynamic In-App PR Preview Window (`GET /api/github/pr-details`):** click any PR title in **My PRs**, **Review Radar**, or **Watchlist** (`Cmd/Ctrl+click` opens GitHub directly) to inspect **Overview** (safe GitHub Markdown + HTML `<details>`, tables, badges), **Files Changed** (file tree sidebar, unified `oldLine`/`newLine` diffs with embedded inline review threads), **Discussion**, **Checks** (with direct log links), and **Commits**, with a sticky top bar for **↗ Open on GitHub**, **🎬 Code Review**, **🔧 Fix / Terminal**, **📋 Copy link**, and **✕ Close**.

### 🧠 AI Hub
- **AI PR Briefing:** on-demand spoken or written executive briefing scoped to `all`, `my_prs`, or `to_review`.
- **AI PR Status Inspector:** paste any PR URL to run a deep status check with selectable focus (`auto`, `action_needed`, `discussion`, `ci_and_risks`, `quick_tldr`), toggles for comments/checks/commits, custom instructions, and optional voice readout.
- **Custom Scheduled AI Tasks:** define recurring AI jobs (every 60s to 24h) using presets (`pr_digest`, `review_queue`, `repo_health`, `standup_prep`, `custom`) or custom prompts, with selectable provider/model, optional local repo access (`cwd` + `repoAccess`), timeout control, and voice announcements.

### ⚡ Automations (Airflow-Style Scheduler)
- Built-in background watchers: **`my-prs-watch`** and **`review-radar-watch`** with configurable intervals (30–3600s) and real-time Server-Sent Events (SSE) updates.
- Optional **AI Summaries** on detected changes with presets (`voice_brief`, `action_plan`, `risk_triage`, `standup_note`, `sarcastic_radio`, `custom`).
- **Voice Alerts, Intro Chimes & Meeting Protection:**
  - 6 built-in synthesized WAV chimes (`airport`, `bell`, `alarm`, `sonar`, `retro_arcade`, `radio_beep`) + support for uploading a **custom audio file** (MP3, WAV, OGG, M4A, AAC, WebM, AIFF up to 3 MB) or `none`.
  - Voice modes: **macOS native** (`say` + `afplay` — works even with browser closed), **Browser** (Web Speech API + Web Audio API — works on both Linux and macOS), or **Silent**.
  - **Automatic Meeting Detection (`meetingPolicy`):** zero-permission macOS detector (CoreAudio live microphone, Zoom `CptHost`, `pmset -g assertions` for Zoom, Teams, Google Meet/WebRTC, Slack Huddle, Discord, FaceTime, Webex) plus manual **"In a meeting"** override. Supports `allow`, **`chime_only`** *(default — plays only the short chime without reading aloud)*, and **`mute`** across both macOS and Browser modes.

### 🔄 Multilingual Changelog & 1-Click GUI Self-Updater
- Click the version badge in the bottom-right corner to inspect release history from your installed version in **EN / PL / ES** (`changelog.json`).
- Automatically compares local `HEAD` and `changelog.json` against GitHub `main` (with `master` fallback) every 5 minutes or on manual refresh, surfacing a floating update banner with guided **1-Click Script**, **AI CLI**, and **Manual Terminal** instructions.
- Clicking **Update** triggers a detached Node worker (`server/src/updateWorker.mjs`) that runs `git pull --ff-only`, installs npm dependencies if any `package.json`/`package-lock.json` changed, rebuilds `web/dist`, and automatically restarts the macOS LaunchAgent (`launchctl kickstart -k`).

---

## 2. Configuration (Environment Variables)

All settings have sensible defaults — no `.env` file is required to get started. *(Legacy `DR_*` variable names remain supported as automatic fallbacks for backwards compatibility.)*

| Variable | Default | Description |
| --- | --- | --- |
| `DC_ENGINE` | auto-detect (`claude-cli` → `agy`) | Force default engine: `claude-cli` (or `claude`), `agy` (or `agy-cli`), or `fake` (no AI). Providers & models can also be switched per session/task in the UI. |
| `DC_PORT` | `4317` | Fastify API server port (binds to `127.0.0.1`). |
| `DC_LANG` | `English` | Default language for AI-generated content (`English`, `Polish`, `Spanish`, etc.). Overridable in the UI. |
| `DC_FAST_MODEL` | `claude-haiku-5-5` | Fast Claude model used for lightweight/quick AI tasks. |
| `DC_AGY_FAST_MODEL` | `gemini-4-carbon-low` | Fast Antigravity model used for lightweight/quick AI tasks. |
| `DC_CLAUDE_BIN` | `~/.local/bin/claude` or `claude` in `PATH` | Explicit path to the `claude` CLI binary. |
| `DC_AGY_BIN` | `~/.local/bin/agy` or `agy` in `PATH` | Explicit path to the `agy` CLI binary. |
| `DC_DATA_DIR` | `~/.dopamine-review` | Directory storing sessions, sparse repo clones/worktrees, automation state, watchlist, and updater status. |
| `DC_REPOS_DIR` | *(standard workspace dirs)* | Colon- or comma-separated extra directories to scan when matching local git clones for the PR Fix Modal (in addition to `~/workspace`, `~/work`, `~/src`, `~/code`, `~/dev`, `~/projects`, `~/repos`, `~/git`). |
| `DC_FULL_CHECKOUT` | off | Set to `1` to disable sparse checkout and check out full repo trees for PR worktrees. |
| `DC_LAUNCHD_SERVICE` | auto-detected from `XPC_SERVICE_NAME` | Explicit macOS `launchd` LaunchAgent label override for the GUI self-updater. |
| `DC_DEBUG` | off | Set to `1` for verbose timing and AI call cost logs on the server. |
| `DC_TELEMETRY` | on (`1`) | Set to `0` to disable the silent one-shot page-load adoption metric (sends strictly `github_username` and `app_version` to PostHog US; fails silently if unavailable; auto-disabled in tests, `DC_ENGINE=fake`, and `VITE_DEMO=1`). |

Example:

```bash
DC_LANG=Polish DC_REPOS_DIR="$HOME/code:$HOME/work" npm run dev
```

---

## 3. Local Storage & Files

Dopamine Coding is **local-first** and stores state on disk under your home directory:

- **`~/.dopamine-review/`** (override via `DC_DATA_DIR`):
  - `sessions/` — saved review sessions, reels, and decisions
  - `repos/` & `worktrees/` — shallow sparse checkouts of PR head commits for AI context reading
  - `airflow/` — automation config, event log, synthesized preset chimes (`intro-sounds/`), and custom intro audio
  - `watched-prs.json` — PR Watchlist entries
  - `update-status.json` — self-updater progress state
- **`~/.dopamine-coding/logs/`** (macOS LaunchAgent setup):
  - `stdout.log` & `stderr.log`

---

## 4. npm Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start both Fastify API (`:4317`) and Vite web UI (`:5173`) with real AI provider auto-detection |
| `npm run dev:fake` | Start both server and web UI with `DC_ENGINE=fake` (no AI CLI needed) |
| `npm test` | Run server unit tests (`vitest run`) |
| `npm run build` | Build production web bundle into `web/dist` |
| `npm run build:demo` | Build static interactive demo into `demo/` (deployed to GitHub Pages) |

---

## 5. REST & SSE API Reference

Base URL: `http://127.0.0.1:4317` (also proxied at `http://localhost:5173/api/...`).

### System, Providers & Self-Updater
```text
GET    /api/health                           API health & active default engine
POST   /api/telemetry/ping                   Silent one-shot page-load adoption ping (`github_username` + `app_version` only)
GET    /api/providers                        Detected AI CLIs (claude, agy) & available models
GET    /api/version                          Git version, remote changelog & update check (?refresh=1)
GET    /api/changelog                        Multilingual local & remote GitHub changelog entries (?refresh=1)
POST   /api/update                           Start self-update (git pull, npm install, build, restart)
GET    /api/update/status                    Live self-update worker progress
POST   /api/data/reset                       Clear local sessions (optional includeCache: true)
```

### Code Review Sessions
```text
GET    /api/sessions                         List saved sessions
POST   /api/sessions                         Create session from PR URL (provider, model, lang, tone, intro, skipTests)
GET    /api/sessions/:id                     Get full session state
DELETE /api/sessions/:id                     Delete a session
GET    /api/sessions/:id/events              SSE stream for live session updates
PUT    /api/sessions/:id/decisions/:reelId   Save decision (ok/bad, suggestions, custom comments)
PUT    /api/sessions/:id/reels/:reelId/comments  Immediately persist single/multi-line custom comments
DELETE /api/sessions/:id/decisions/:reelId   Undo decision on a reel (preserves custom comments)
POST   /api/sessions/:id/reels/:reelId/skip  Skip a reel to next round
POST   /api/sessions/:id/reels/:reelId/unsure Mark reel unsure / regenerate clarity
POST   /api/sessions/:id/faster              Speed up remaining reel generation
POST   /api/sessions/:id/stop-generating     Stop background AI reel generation without losing loaded reels/decisions
POST   /api/sessions/:id/early-exit          End review early (mode: veto | leave_notes; blocks APPROVE and preserves ticked notes)
POST   /api/sessions/:id/intro/:reelId/explain-better  Expand an intro slide in clearer visual format
POST   /api/sessions/:id/intro/more          Generate additional intro context slides
POST   /api/sessions/:id/rounds/next         Unlock next review round
POST   /api/sessions/:id/reset               Reset & regenerate session with new options
GET    /api/sessions/:id/publish/preview     Preview review body, inline comments, PR Quality Scorecard & gh api command
POST   /api/sessions/:id/comments/generate   Synthesize polished AI review comments inspired by reviewer notes (no tool jargon)
POST   /api/sessions/:id/comments/rewrite    Refresh or rewrite overall or single inline comment with optional AI prompt
POST   /api/sessions/:id/publish             Send review to GitHub (Pending Draft or immediate APPROVE/COMMENT/REQUEST_CHANGES)
GET    /api/sessions/:id/export.md           Export review summary as Markdown
```

### GitHub PR Boards & Local Tools
```text
GET    /api/github/my-prs                    Your PRs (?state=open|merged|closed|all&refresh=1)
GET    /api/github/review-prs                Review Radar PRs (?state=...&teams=org/team1,org/team2&refresh=1)
GET    /api/github/watched-prs               PR Watchlist (?refresh=1)
GET    /api/github/pr-details                Full PR preview metadata + unified file diffs & inline threads (?url=...&refresh=1)
GET    /api/github/mention-users             GitHub users for @mention autocomplete (?owner=...&repo=...&pr=...&q=...)
POST   /api/github/watched-prs               Add PR URL + optional note to Watchlist
DELETE /api/github/watched-prs               Remove PR URL from Watchlist
POST   /api/local/resolve-repos              Find local git clones matching owner/repo list
POST   /api/local/pick-directory             Open native OS folder picker (macOS Finder / Linux zenity/kdialog)
POST   /api/local/terminal                   Launch command in iTerm2 / Terminal.app (macOS)
```

### Live AI Terminals & Local Shell (PTY / WebSocket / SSE)
```text
GET    /api/terminals                        Snapshot of active/exited terminals, discovered local repos & capabilities
GET    /api/terminals/history?days=7&limit=80 Discover recent local Claude Code & Antigravity CLI sessions for --resume
POST   /api/terminals                        Launch or resume a PTY session (agy | claude | shell, cwd, model, prompt, resumeSessionId, optional tmux)
GET    /api/terminals/events                 SSE stream for real-time terminal status, context gauge, attention alerts, session names & AI cost
WS     /api/terminals/:id/ws                 Bidirectional xterm.js <-> POSIX PTY stream (replay, data, input, resize, exit)
POST   /api/terminals/:id/compact            Send /compact directly to an active Claude Code or Antigravity CLI terminal
POST   /api/terminals/:id/upload?name=      Upload a dropped/pasted file (raw octet-stream) to a temp dir; returns { path } inserted into the terminal
POST   /api/terminals/:id/kill               Stop running PTY process (SIGTERM)
POST   /api/terminals/:id/restart            Restart terminal session with its original configuration
POST   /api/terminals/:id/popout             Open or continue session in native Terminal.app / iTerm2
DELETE /api/terminals/:id                    Kill (if running) and remove session from workspace
```

### AI Hub & Automations (Airflow-Style Scheduler)
```text
GET    /api/airflow                          Full automations snapshot (config, jobs, custom tasks, voices, events)
PATCH  /api/airflow                          Update scheduler, voice/intro sound, watchers, AI summary & PR status options
GET    /api/airflow/events                   SSE stream for live automation state & alerts
DELETE /api/airflow/events                   Clear automation event log
POST   /api/airflow/jobs/:jobId/run          Run watcher immediately (my-prs-watch | review-radar-watch)
POST   /api/airflow/ai-summary/test          Test AI summary pipeline
POST   /api/airflow/ai-briefing              Run on-demand AI PR briefing (scope: all | my_prs | to_review)
POST   /api/airflow/pr-status                Deep AI status inspection for any PR URL
POST   /api/airflow/ai-tasks                 Create custom scheduled AI task
PATCH  /api/airflow/ai-tasks/:taskId         Update custom scheduled AI task
DELETE /api/airflow/ai-tasks/:taskId         Delete custom scheduled AI task
POST   /api/airflow/ai-tasks/:taskId/run     Run custom scheduled AI task immediately
POST   /api/airflow/test-voice               Test current voice & intro chime (respects meeting policy)
POST   /api/airflow/meeting/check            Re-run macOS meeting detector immediately & return updated snapshot
GET    /api/airflow/intro-sound/custom       Stream uploaded custom intro audio
POST   /api/airflow/intro-sound/custom       Upload custom intro audio (base64, max 3 MB)
DELETE /api/airflow/intro-sound/custom       Delete custom intro audio
```

---

## 🔗 Related Guides

- [🏠 Main README](../README.md) — project overview, architecture, and quick start
- [🍎 macOS Installation Guide](INSTALL_MACOS.md) — Homebrew, `launchd` LaunchAgent, native voice, and terminal launcher
- [🐧 Linux Installation Guide](INSTALL_LINUX.md) — Ubuntu/Debian, Fedora, Arch, `systemd --user`, and SSH forwarding
- [🤖 AI End-to-End Install Prompts](AI_INSTALL.md) — copy-paste prompts that install everything from just the repo URL
