<div align="center">

# 🎰 Dopamine Coding

### Code review that's as addictive as a feed — plus a local-first AI command center for all your GitHub PRs.

![TypeScript](https://img.shields.io/badge/TypeScript-5.6-3178C6?logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black)
![Fastify](https://img.shields.io/badge/Fastify-5-000000?logo=fastify&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-5-646CFF?logo=vite&logoColor=white)
![AI](https://img.shields.io/badge/AI-Claude%20%7C%20Antigravity-D97757)
![OS](https://img.shields.io/badge/OS-macOS%20%7C%20Linux-4B5563)
![Local first](https://img.shields.io/badge/local--first-yes-2ea44f)
![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)

**Paste a PR link → AI slices the diff into short "reels" → you tap ✅ / 🐛 / 🤔 → comments go back to GitHub.**

[![🚀 Try Live Demo](https://img.shields.io/badge/%F0%9F%9A%80%20Try%20Live%20Demo-Interactive%20PR%20%231-d62976?style=for-the-badge)](https://jkpawlowski96.github.io/DopamineCodeReview/)

*One-click interactive demo built from [`demo/`](demo) with pre-generated AI review reels for [PR #1](https://github.com/jkpawlowski96/DopamineCodeReview/pull/1) in English, Polish & Spanish.*

</div>

---

## 📚 Documentation & Guides

| Guide | What's inside |
| --- | --- |
| **[🤖 AI End-to-End Install Prompts](docs/AI_INSTALL.md)** | Copy-paste prompts & CLI one-liners (`claude`, `agy`, `codex`) that install, configure, and verify everything end-to-end **from just the repo URL** |
| **[🍎 macOS Installation Guide](docs/INSTALL_MACOS.md)** | Homebrew prerequisites, `gh` & AI CLI setup, native `launchd` background service, `say` voice alerts, iTerm2/Terminal launcher, troubleshooting |
| **[🐧 Linux Installation Guide](docs/INSTALL_LINUX.md)** | Ubuntu/Debian, Fedora, Arch prerequisites, `systemd --user` background service, SSH tunneling for headless servers, `inotify` & TTS tips |
| **[📚 Features, Configuration & API](docs/FEATURES_AND_API.md)** | Deep dive into every board, all environment variables, local storage layout, and the complete REST + SSE API reference |

---

## ✨ Why?

Reviewing a huge PR means 40 files, 2,000 lines, and a fading attention span. **Dopamine Coding** turns it into
a series of small, self-contained cards — each with context, one question, and one decision to make — while giving you a local-first PR cockpit for tracking your own PRs, team review queues, watchlists, AI briefings, and spoken background automations.

| 😵 Classic review | 🎰 Dopamine Coding |
| --- | --- |
| One giant diff | Short intro slides & 12×8 grid code reels |
| You dig for context yourself | Every card explains *what*, *why*, *relations*, and *what to watch for* |
| Scattered GitHub tabs | Unified **Panel**, **My PRs**, **Review Radar (user + teams)** & **Watchlist** |
| Polling GitHub manually | **Automations** & **AI Hub** with scheduled watchers, briefings & voice alerts |
| Comments written by hand | Decisions become AI-polished inline PR comments ready to publish |

## 🎬 What a Reel Looks Like

```text
┌──────────────────────────────────────────────────────────┐
│  ▓▓▓▓▓▓▓▓▓░░░░░░░░░░░░░░░  9 / 24            🌙 / ☀️    │
├──────────────────────────────────────────────────────────┤
│  📌 What: retry on 503 in the payments client            │
│  🧭 Why:  without it a timeout kills the whole checkout  │
│                                                          │
│  ┌─ client.py ────────────────┐   calls    ┌─ retry.py ─┐│
│  │ + resp = self._send(req)   │ ─────────▶ │ + backoff()││
│  │ + if resp.status == 503:   │            │ + jitter   ││
│  └────────────────────────────┘            └────────────┘│
│  💡 Note: the retry is not idempotent for POST           │
│                                                          │
│     [ ✅ OK ]   [ 🐛 Problem ]   [ 🤔 Not sure ]   [ ↷ ]│
└──────────────────────────────────────────────────────────┘
```

> The AI designs each card on a 12×8 grid using a **10×10 AI slide & code reel catalog**: caller & callee side by side, before/after views, context notes, and arrows between blocks.

---

## 🧩 Features

- 🎞️ **Reels & Intro Slides instead of raw diffs.** AI maps the PR, creates visual context slides (**Explain better** / **More slides** / **To code**), and slices code into logical reels with relation arrows (`calls`, `data`, `depends`, `conflict`, `relates`, `tests`) and severity levels (`info`, `minor`, `major`, `blocker`).
- 🎯 **Fast Decisions & Multi-Round Review.** Tap ✅ OK, 🐛 Problem, 🤷 Unsure, or ↷ Skip (with undo & **Faster** mode), revisit skipped/unsure cards in subsequent rounds, then generate AI-polished review comments, preview before publishing to GitHub, or export as Markdown.
- 📊 **Panel Dashboard & PR Boards.**
  - **My PRs:** track your open/merged/closed PRs, CI status, reviews, and launch local fixes in your repo clone.
  - **Review Radar:** PRs waiting on you directly or via your **GitHub Teams** (`gh auth refresh -s read:org`), highlighting re-reviews and threads needing replies.
  - **PR Watchlist:** pin any GitHub PR URL with custom notes.
- 🧠 **AI Hub.** On-demand **AI PR Briefings**, deep **AI PR Status Inspector** (focus on action needed, discussion, CI/risks, or quick TL;DR), and **Custom Scheduled AI Tasks** with presets and optional local repo access.
- ⚡ **Automations & Voice Alerts.** Background watchers (`my-prs-watch`, `review-radar-watch`) with real-time SSE events, AI change summaries, and spoken alerts with **6 built-in intro chimes** (`airport`, `bell`, `alarm`, `sonar`, `retro_arcade`, `radio_beep`) or custom uploaded audio — via native macOS `say` + `afplay` or Browser Web Speech API on Linux & macOS.
- 🎨 **Themes, Vibes, Languages & Tone.** Switch between **Dopamine** & **Hacker** visual vibes, **Dark / Light** themes, **EN / PL / ES** UI & AI output, and **Corporate vs Sarcastic** review tone.
- 🔄 **1-Click GUI Self-Updater.** Bottom-right version badge checks GitHub for newer commits; click **Update** to `git pull --ff-only`, reinstall deps if needed, rebuild, and restart the service automatically on macOS `launchd`.
- 🔒 **Local-First & `fake` Mode.** Binds strictly to `127.0.0.1`; code stays local and only goes through the local `claude` or `agy` CLI you pick. Includes `DR_ENGINE=fake` for trying the full UI without any AI CLI.

👉 *See the full feature tour and API reference in [docs/FEATURES_AND_API.md](docs/FEATURES_AND_API.md).*

---

## 🤖 Zero-Effort AI Install (From Repo Link Only)

Don't want to run setup steps manually? Paste this prompt into **Claude Code**, **Antigravity (`agy`)**, **Codex**, or **Cursor** — starting from any empty folder with **only the repo link**:

````text
Install and set up Dopamine Coding end-to-end from https://github.com/jkpawlowski96/DopamineCodeReview:
1. Detect my OS (macOS or Linux), check/install prerequisites (Node.js 20+, git, gh), and check `gh auth status` plus `claude` / `agy` CLI availability.
2. Clone the repo into ~/workspace/DopamineCodeReview and run `npm install`.
3. Follow `docs/INSTALL_MACOS.md` (macOS LaunchAgent `com.dopamine-coding`) or `docs/INSTALL_LINUX.md` (Linux `systemd --user` unit `dopamine-coding.service`) so it runs persistently in the background with the right PATH for node, npm, gh, claude, and agy.
4. Verify `/api/health`, `/api/providers`, `/api/version`, and `http://localhost:5173/`, then report status and everyday restart/stop/logs commands.
````

Or run a **one-liner** directly in your terminal with an existing AI CLI:

```bash
# Claude Code
claude "Install and set up Dopamine Coding end-to-end from https://github.com/jkpawlowski96/DopamineCodeReview by reading docs/AI_INSTALL.md and following the Universal Auto-Detect Install for my OS, then verify http://127.0.0.1:4317/api/health and http://localhost:5173/."

# Antigravity CLI
agy "Install and set up Dopamine Coding end-to-end from https://github.com/jkpawlowski96/DopamineCodeReview by reading docs/AI_INSTALL.md and following the Universal Auto-Detect Install for my OS, then verify http://127.0.0.1:4317/api/health and http://localhost:5173/."
```

👉 **More prompts** (macOS-specific, Linux-specific, `fake` mode, `codex` one-liner, upgrade/repair): **[docs/AI_INSTALL.md](docs/AI_INSTALL.md)**.

---

## 🚀 Manual Quick Start (macOS & Linux)

**Requirements:**
- **Node.js 20+** and `npm`
- **Git** (`git` 2.25+)
- **[GitHub CLI (`gh`)](https://cli.github.com)** logged in via `gh auth login` *(optional: `gh auth refresh -s read:org` for GitHub Team filtering in Review Radar)*
- **[`claude` CLI](https://claude.com/claude-code)** and/or **[`agy` CLI](https://antigravity.google)** *(only needed for real AI; skip for `dev:fake`)*

```bash
git clone https://github.com/jkpawlowski96/DopamineCodeReview.git
cd DopamineCodeReview
npm install

npm run dev:fake   # 🧪 no AI CLI needed — explore the full UI immediately
npm run dev        # 🤖 real AI engine (auto-detects claude or agy CLI)
```

Open **[http://localhost:5173](http://localhost:5173)** and paste any GitHub PR link (`https://github.com/<owner>/<repo>/pull/<n>`) or jump straight into your **Panel / PRs / AI Hub / Automations**.

---

## 💻 Platform Guides: macOS vs Linux

| Capability | 🍎 macOS ([Full Guide →](docs/INSTALL_MACOS.md)) | 🐧 Linux ([Full Guide →](docs/INSTALL_LINUX.md)) |
| --- | --- | --- |
| **Package setup** | `brew install node git gh` | `apt` / `dnf` / `pacman` + Node 20+ |
| **Background service** | Native `launchd` LaunchAgent (`com.dopamine-coding`) | Native `systemd --user` (`dopamine-coding.service`) + `linger` |
| **1-Click GUI Self-Update** | Pull, install, build **+ auto `launchctl kickstart -k`** | Pull, install, build (`tsx watch` reloads server; optional `systemctl --user restart`) |
| **Voice Alerts & Chimes** | Native macOS `say` + `afplay` (works with browser closed) **or** Browser Web Speech | Browser Web Speech API + Web Audio API chimes (tab open) |
| **Local Repo & PR Fix** | Auto-discovers local clones + launches **iTerm2 / Terminal.app** | Auto-discovers local clones + copy-paste command for your terminal |
| **Remote / Headless** | Localhost `127.0.0.1` | Localhost `127.0.0.1` + easy SSH tunnel (`-L 5173:... -L 4317:...`) |

- 👉 **[Read the macOS Installation & `launchd` Guide](docs/INSTALL_MACOS.md)**
- 👉 **[Read the Linux Installation & `systemd` Guide](docs/INSTALL_LINUX.md)**

---

## 🏗️ Architecture

```mermaid
flowchart LR
    U([👤 Reviewer]) --> W["🖥️ web<br/>React + Vite :5173"]
    W -- "/api + SSE proxy" --> S["⚙️ server<br/>Fastify :4317"]
    S -- "gh pr / graphql / publish" --> G[(GitHub)]
    S -- "sparse worktrees & state" --> C[("📁 ~/.dopamine-review")]
    S --> A["⚡ Automations & AI Hub<br/>watchers · briefings · voice"]
    S --> E{AI Router}
    E -- "Claude" --> AI["🤖 claude CLI"]
    E -- "Antigravity" --> AGY["🚀 agy CLI"]
    E -- "DR_ENGINE=fake" --> F["🧪 FakeEngine"]
    W -. "types & catalog" .- SH["📦 shared"]
    S -. "types & catalog" .- SH
```

| Package / Folder | Role |
| --- | --- |
| [`server/`](server) | Fastify API, diff parser, reel planner, AI router (`claude`/`agy`/`fake`), sessions, PR boards, watchlist, automations scheduler, self-updater, tests |
| [`web/`](web) | React UI: Start/Panel dashboard, reel feed, PR boards, AI Hub, Automations board, themes, vibes, i18n, sound FX |
| [`shared/`](shared) | Shared TypeScript types, 12×8 card layout logic, and 10×10 AI slide & code reel catalog |
| [`docs/`](docs) | Dedicated guides for [macOS](docs/INSTALL_MACOS.md), [Linux](docs/INSTALL_LINUX.md), [AI End-to-End Install](docs/AI_INSTALL.md), and [Features & API](docs/FEATURES_AND_API.md) |
| [`demo/`](demo) | Static interactive demo with hardcoded AI responses for PR #1 (GitHub Pages) |

---

## 🛠️ Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Start API (`:4317`) + Web UI (`:5173`), auto-detecting `claude` or `agy` |
| `npm run dev:fake` | Start API + Web UI with `DR_ENGINE=fake` (no AI CLI required) |
| `npm test` | Run server unit tests (`vitest`) |
| `npm run build` | Build production web bundle into `web/dist` |
| `npm run build:demo` | Build static interactive demo into `demo/` |

## ⚙️ Key Configuration

| Variable | Default | Description |
| --- | --- | --- |
| `DR_ENGINE` | auto (`claude-cli` → `agy`) | `claude-cli`, `agy`, or `fake` (also switchable in the UI) |
| `DR_PORT` | `4317` | API server port (`127.0.0.1`) |
| `DR_LANG` | `English` | Default language for AI-generated explanations & briefings |
| `DR_CLAUDE_BIN` / `DR_AGY_BIN` | `~/.local/bin/...` or `PATH` | Explicit path overrides for `claude` / `agy` binaries |
| `DR_DATA_DIR` | `~/.dopamine-review` | On-disk storage for sessions, sparse worktrees, watchlist & automations |
| `DR_REPOS_DIR` | standard workspace folders | Extra colon/comma-separated folders scanned for local git clones |

👉 *All 12 environment variables & full REST/SSE API endpoints are documented in [docs/FEATURES_AND_API.md](docs/FEATURES_AND_API.md).*

---

## 🗂️ Repo Layout

```text
.
├── docs/           # macOS, Linux, AI end-to-end install & Features/API guides
├── server/         # Fastify API, planner, diff, AI engines, automations, updater, tests
├── web/            # React UI (Panel, Reels, PR Boards, AI Hub, Automations)
├── shared/         # Shared types, layout engine & 10×10 slide/reel catalog
├── demo/           # Static interactive demo for GitHub Pages
└── package.json    # npm workspaces
```

## 📄 License

[MIT](LICENSE) © Jakub Pawlowski

---

<div align="center">

Built so that reviews actually get finished. 💜

[🍎 macOS Guide](docs/INSTALL_MACOS.md) · [🐧 Linux Guide](docs/INSTALL_LINUX.md) · [🤖 AI Install Prompts](docs/AI_INSTALL.md) · [📚 Features & API](docs/FEATURES_AND_API.md)

</div>
