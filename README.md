<div align="center">

# 🎰 Dopamine Code Review

### Code review that's as addictive as a feed. Swipe through changes instead of scrolling diffs.

![TypeScript](https://img.shields.io/badge/TypeScript-5.6-3178C6?logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black)
![Fastify](https://img.shields.io/badge/Fastify-5-000000?logo=fastify&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-5-646CFF?logo=vite&logoColor=white)
![Claude](https://img.shields.io/badge/AI-Claude%20%7C%20Antigravity-D97757)
![Local first](https://img.shields.io/badge/local--first-yes-2ea44f)
![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)

**Paste a PR link → AI slices the diff into short "reels" → you tap ✅ / 🐛 / 🤔 → comments go back to GitHub.**

[![🚀 Try Live Demo](https://img.shields.io/badge/%F0%9F%9A%80%20Try%20Live%20Demo-Interactive%20PR%20%231-d62976?style=for-the-badge)](https://jkpawlowski96.github.io/DopamineCodeReview/)

*One-click interactive demo built from [`demo/`](demo) with pre-generated AI review reels for [PR #1](https://github.com/jkpawlowski96/DopamineCodeReview/pull/1) in English, Polish & Spanish.*

</div>

---

## ✨ Why?

Reviewing a huge PR means 40 files, 2,000 lines and a fading attention span. **Dopamine Code Review** turns it into
a series of small, self-contained cards. Each one has context, one question and one decision to make.
Add a progress bar, confetti and a fast "next!" loop, and you actually finish the review instead of postponing it.

| 😵 Classic review | 🎰 Dopamine review |
| --- | --- |
| One giant diff | Dozens of short cards |
| You dig for context yourself | Every card explains *what*, *why* and *what to watch for* |
| No idea how much is left | Progress bar and a summary at the end |
| Comments written by hand | Decisions become PR comments |

## 🎬 What it looks like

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

> The AI designs each card's layout on a 12×8 grid: code next to code (caller and callee, before and after),
> context notes, and arrows between blocks.

## 🧩 Features

- 🎞️ **Reels instead of diffs.** The AI splits a PR into logical pieces: plain hunks, cross-cutting changes, context and design decisions.
- 🗺️ **PR map.** Purpose, modules, design decisions and file dependencies before you start.
- 🕸️ **Relations on screen.** Arrows in six kinds: `calls`, `data`, `depends`, `conflict`, `relates`, `tests`.
- 🚦 **Severity levels.** `info` · `minor` · `major` · `blocker`.
- 🎯 **Quick decisions.** ✅ OK, 🐛 problem, 🤷 unsure, ↷ skip. Undo or change them any time.
- 🔁 **Rounds.** Come back to whatever you skipped or weren't sure about.
- 🎉 **Dopamine.** Emoji bursts and confetti at the end, respecting `prefers-reduced-motion`.
- 🌗 **Dark and light themes.**
- 🌍 **Multi-language (EN / PL / ES).** Switch between English, Polish, and Spanish — updates both the entire UI and the language the AI uses to translate and explain PR changes.
- 🌶️ **Corporate Mode vs Sarcastic Mode.** Pick crisp, HR-approved senior feedback or brutally witty, metaphor-packed roasts that turn dry diffs into dopamine micro-rewards.
- 📤 **Publish to GitHub** with a preview before sending, plus **Markdown export**.
- 🔒 **Local-first.** Session data stays on your machine; code goes nowhere except through the local `claude` or `agy` CLI you choose.
- 🎬 **Interactive static demo.** Pre-rendered in [`demo/`](demo) with hardcoded AI responses for [PR #1](https://github.com/jkpawlowski96/DopamineCodeReview/pull/1) and auto-deployed to GitHub Pages.
- 🧪 **`fake` mode.** The whole UI works without AI, for demos and development.

## 🏗️ Architecture

```mermaid
flowchart LR
    U([👤 Reviewer]) --> W["🖥️ web<br/>React + Vite :5173"]
    W -- "/api (proxy)" --> S["⚙️ server<br/>Fastify :4317"]
    S -- "gh pr view / diff" --> G[(GitHub)]
    S -- "sparse checkout" --> C[("📁 ~/.dopamine-review")]
    S --> E{Engine}
    E -- "Claude" --> AI["🤖 claude CLI"]
    E -- "Antigravity" --> AGY["🚀 Antigravity (agy CLI)"]
    E -- "DR_ENGINE=fake" --> F["🧪 FakeEngine"]
    S -. "publish comments" .-> G
    W -. "types" .- SH["📦 shared"]
    S -. "types" .- SH
```

| Package | Role |
| --- | --- |
| [`server/`](server) | API, diff parser, reel planner, AI engines, sessions and on-disk storage, publishing |
| [`web/`](web) | Card feed, session view, summary, themes, effects |
| [`shared/`](shared) | Shared types and card layout logic |

## 🚀 Quick start

**Requirements**

- Node.js 20+ and npm
- [`gh`](https://cli.github.com), logged in (`gh auth login`) with access to the repos you review
- [`claude` CLI](https://claude.com/claude-code) and/or [`agy` CLI](https://antigravity.google) (Antigravity CLI), only for real AI engines

```bash
git clone git@github.com:jkpawlowski96/DopamineCodeReview.git
cd DopamineCodeReview
npm install

npm run dev:fake   # 🧪 no AI, just to play with the UI
npm run dev        # 🤖 real engine (claude CLI)
```

Open **http://localhost:5173** and paste a link like `https://github.com/<owner>/<repo>/pull/<n>`.

## 🛠️ Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | server + web, Claude engine |
| `npm run dev:fake` | server + web, `fake` engine |
| `npm test` | server tests (vitest) |
| `npm run build` | build the web app into `web/dist` |
| `npm run build:demo` | build the static interactive demo into `demo/` |

## ⚙️ Configuration

| Variable | Default | Description |
| --- | --- | --- |
| `DR_ENGINE` | `claude-cli` | default provider (`claude-cli`, `agy`, or `fake` for no AI); you can also switch provider & model in the UI |
| `DR_PORT` | `4317` | API port |
| `DR_LANG` | `English` | language of AI-generated text |
| `DR_FAST_MODEL` | `claude-haiku-5-5` | fast model for Claude quick tasks |
| `DR_AGY_FAST_MODEL` | `gemini-4-carbon-low` | fast model for AGY quick tasks |
| `DR_CLAUDE_BIN` | from `PATH` | path to the `claude` binary |
| `DR_AGY_BIN` | from `PATH` | path to the `agy` binary |
| `DR_DATA_DIR` | `~/.dopamine-review` | sessions and repo checkouts |
| `DR_FULL_CHECKOUT` | off | full checkout instead of sparse |
| `DR_DEBUG` | off | extra logs (timing, cost of AI calls) |

For example, a review in Polish:

```bash
DR_LANG=Polish npm run dev
```

## 🔌 API at a glance

```text
GET    /api/providers                      available AI providers and models
POST   /api/sessions                       new session from a PR link
GET    /api/sessions/:id/events            progress stream
PUT    /api/sessions/:id/decisions/:reel   save a decision
POST   /api/sessions/:id/rounds/next       next round
GET    /api/sessions/:id/publish/preview   preview comments + inline snippets + gh api command
POST   /api/sessions/:id/comments/generate generate polished AI review comments from selections
POST   /api/sessions/:id/publish           send to GitHub
GET    /api/sessions/:id/export.md         export as Markdown
```

## 🗂️ Repo layout

```text
.
├── server/   # Fastify API, planner, diff, AI engines, tests
├── web/      # React UI
├── shared/   # shared types
├── demo/     # static interactive demo + hardcoded AI responses for PR #1
└── package.json   # npm workspaces
```

## 📄 License

[MIT](LICENSE) © Jakub Pawlowski

---

<div align="center">

Built so that reviews actually get finished. 💜

</div>
