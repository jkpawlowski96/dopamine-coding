<div align="center">

<a href="https://jkpawlowski96.github.io/dopamine-coding/">
  <img src="docs/assets/hero-banner.svg" alt="dopamine.coding — Your local-first AI developer cockpit: Command Panel, Voice Automations, PR Boards & Code Review Reels" width="100%" />
</a>

<br />
<br />

<a href="https://jkpawlowski96.github.io/dopamine-coding/">
  <img src="docs/assets/try-me-banner.svg" alt="TRY ME LIVE — Click & test the full Dopamine Coding interactive demo right in your browser (no install needed)" width="100%" />
</a>

<br />
<br />

[![Try Live Demo](https://img.shields.io/badge/%F0%9F%9A%80%20Try%20Live%20Demo-Click%20to%20Play-d62976?style=for-the-badge)](https://jkpawlowski96.github.io/dopamine-coding/)
[![AI 1-Prompt Install](https://img.shields.io/badge/%F0%9F%A4%96%20AI%20End--to--End-Install%20Prompts-7c4dff?style=for-the-badge)](docs/AI_INSTALL.md)
[![macOS Guide](https://img.shields.io/badge/%F0%9F%8D%8E%20macOS-Install%20Guide-1f2937?style=for-the-badge)](docs/INSTALL_MACOS.md)
[![Linux Guide](https://img.shields.io/badge/%F0%9F%90%A7%20Linux-Install%20Guide-1f2937?style=for-the-badge)](docs/INSTALL_LINUX.md)

<br />

![TypeScript](https://img.shields.io/badge/TypeScript-5.6-3178C6?style=flat-square&logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-18-61DAFB?style=flat-square&logo=react&logoColor=black)
![Fastify](https://img.shields.io/badge/Fastify-5-000000?style=flat-square&logo=fastify&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-5-646CFF?style=flat-square&logo=vite&logoColor=white)
![AI](https://img.shields.io/badge/AI-Claude%20%7C%20Antigravity-D97757?style=flat-square)
![OS](https://img.shields.io/badge/OS-macOS%20%7C%20Linux-4B5563?style=flat-square)
![Local First](https://img.shields.io/badge/Local--First-100%25-2ea44f?style=flat-square)
![License](https://img.shields.io/badge/License-MIT-f59e0b?style=flat-square)

<br />

[Product Tour](#-product-tour) ·
[3 Visual Vibes](#-three-visual-vibes) ·
[Why Dopamine](#-why-dopamine-coding) ·
[AI Install](#-zero-effort-ai-install-from-repo-link-only) ·
[Quick Start](#-quick-start-macos--linux) ·
[Architecture](#-architecture--system-design) ·
[Docs](#-documentation--guides)

<p>
  <strong>One local-first cockpit for your entire GitHub &amp; Jira day: Command Panel → Live AI Terminals &amp; Shell → AI &amp; Voice Automations → PR Boards &amp; Radar → Jira CLI Cockpit → 4-Chapter Layered Code Review.</strong><br />
  <em>Runs 100% on your machine via <code>gh</code> + <code>acli</code> + local <code>claude</code> or <code>agy</code> CLI — zero cloud, zero noise.</em>
</p>

</div>

---

## ⚡ Install in 30 Seconds (Copy-Paste to Your AI Agent)

Paste this prompt into **Claude Code**, **Antigravity (`agy`)**, **Codex**, or **Cursor** — it installs, configures background auto-start, and verifies everything for you:

```text
Install and set up Dopamine Coding end-to-end from https://github.com/jkpawlowski96/dopamine-coding:
1. Detect my OS (macOS or Linux), verify prerequisites (Node.js 20+, git, gh, optional acli), and check `gh auth status` + `claude` / `agy` CLI availability.
2. Clone the repo into ~/workspace/dopamine-coding and run `npm install`.
3. Follow `docs/INSTALL_MACOS.md` (LaunchAgent) or `docs/INSTALL_LINUX.md` (`systemd --user`) so it runs persistently in the background with the right PATH.
4. Verify http://127.0.0.1:4317/api/health and http://localhost:5173/, then give me the URL and start/stop/logs commands.
```

Or run a **1-line terminal command** (or manual `git clone`):

```bash
# Claude Code (1-liner)
claude "Install and set up Dopamine Coding end-to-end from https://github.com/jkpawlowski96/dopamine-coding by following docs/AI_INSTALL.md for my OS, then verify http://127.0.0.1:4317/api/health and http://localhost:5173/."

# Antigravity CLI (1-liner)
agy "Install and set up Dopamine Coding end-to-end from https://github.com/jkpawlowski96/dopamine-coding by following docs/AI_INSTALL.md for my OS, then verify http://127.0.0.1:4317/api/health and http://localhost:5173/."

# Manual local run (no background service)
git clone https://github.com/jkpawlowski96/dopamine-coding.git && cd dopamine-coding && npm install && npm run dev
```

> 📖 More prompts (macOS, Linux, `fake` mode, Codex, upgrade & repair): **[docs/AI_INSTALL.md](docs/AI_INSTALL.md)**

---

## 🎬 Product Tour

### 1. 🎛️ Command Dashboard (Panel) — Your Daily Mission Control

Start every morning in one live screen. **Panel** brings together your open PRs, review queue, active watchers, and real-time status &amp; automation events — with one-click deep links straight into **My PRs**, **To Review**, or any **Code Review** session.

<p align="center">
  <img src="docs/assets/screenshots/02-panel-dashboard.png" alt="dopamine.coding — Command Dashboard (Panel) showing live PR KPIs, status feed, watchers and instant workspace actions" width="100%" />
</p>

---

### 2. ⚡ AI Automations, AI Command Hub & Voice Alerts

Stop manually refreshing GitHub. Background watchers track your PRs and team review queues automatically, summarize what changed with local AI, and announce real updates aloud — preceded by **6 built-in intro chimes** (*Airport PA*, *Bell*, *Alarm*, *Sonar*, *Retro Arcade*, *Radio Beep*) or your own custom audio, via native macOS `say` (even with the browser closed!) or Browser Web Speech on Linux &amp; macOS.

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/assets/screenshots/07-automations.png" alt="Automations scheduler with voice alerts, Airport PA intro chime, global AI speaking style and background watchers" width="100%" />
      <br /><br />
      <strong>⚡ Background Automations &amp; Voice Engine</strong><br />
      Toggle <strong>My PRs Watcher</strong> &amp; <strong>Review Radar Watcher</strong>, configure voice language (EN / PL / ES), system voice, intro chime or custom MP3/WAV upload, automatic <strong>Meeting Detection</strong> (Zoom / Meet / Teams / mic → short chime only or full mute), and global AI speaking style.
    </td>
    <td width="50%" valign="top">
      <img src="docs/assets/screenshots/06-ai-hub.png" alt="AI Command Hub with Live GitHub PR Voice Briefing, Single PR AI Status Inspector and shared voice settings" width="100%" />
      <br /><br />
      <strong>🤖 AI Command Hub &amp; Live Voice Briefings</strong><br />
      Trigger one-shot <strong>Live GitHub PR Voice Briefings</strong> (All / My PRs / To Review), paste any PR into the <strong>Single PR AI Status Inspector</strong>, or schedule recurring <strong>Custom AI Tasks</strong>.
    </td>
  </tr>
</table>

---

### 3. 📋 GitHub PR Boards — My PRs, Review Radar, Watchlist & In-App PR Diff Preview

Replace a dozen scattered GitHub tabs with fast, priority-sorted tables across every repository you have access to — with instant **AI Status** checks, local repo auto-discovery, **1-Click Fix** straight into your terminal or AI CLI, and a **dynamic In-App PR Preview window** (click any PR title to inspect live **Files Changed diffs with embedded inline review comments**, Discussion with safe GitHub HTML/tables/`<details>`, CI check logs, commits, and 1-click **↗ Open on GitHub**).

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/assets/screenshots/05-prs-board.png" alt="My Pull Requests table sorted by priority with Conflicts, Changes requested, CI failing, AI Status and 1-Click Fix" width="100%" />
      <br /><br />
      <strong>📋 My Pull Requests + 1-Click Fix</strong><br />
      Every authored PR across all repos sorted by urgency (<strong>Conflicts</strong>, <strong>Changes requested</strong>, <strong>CI failing</strong>, <strong>Ready to merge</strong>) with CI checks, unresolved thread counts, <strong>AI Status</strong> &amp; <strong>Fix</strong>.
    </td>
    <td width="50%" valign="top">
      <img src="docs/assets/screenshots/05b-review-radar.png" alt="Review Radar table showing Re-review needed, Reply needed, GitHub team filters and one-click Review" width="100%" />
      <br /><br />
      <strong>👀 Review Radar (User + GitHub Teams) &amp; Watchlist</strong><br />
      Highlights PRs needing your attention — direct requests, <strong>GitHub Teams</strong> (<code>read:org</code>), new commits since your last review, threads awaiting reply, plus a dedicated <strong>Watch</strong> tab and built-in <strong>GitHub CLI (<code>gh</code>)</strong> status &amp; install guide.
    </td>
  </tr>
</table>

<p align="center">
  <img src="docs/assets/screenshots/12-pr-preview-diff.png" alt="In-App PR Preview window showing Files Changed unified diffs, file tree sidebar, embedded inline review comments and Open on GitHub action bar" width="94%" /><br />
  <em>📄 Dynamic In-App PR Preview — inspect <strong>Files Changed diffs</strong> with <strong>inline review comments</strong> right beneath code lines, <strong>Discussion</strong> (safe GitHub HTML, tables &amp; <code>&lt;details&gt;</code>), <strong>CI Checks</strong>, and <strong>Commits</strong> without leaving Dopamine Coding.</em>
</p>

---

### 3b. 🎫 Jira CLI (`acli`) Read-Only Cockpit — Spaces, Tasks, Boards, Sprints, Backlog & Epics

Keep your Jira Cloud work right alongside your GitHub PRs using the official **Atlassian CLI (`acli`)** — 100% local, read-only, with 1-click redirect straight to Jira:

- **Two-Layer Spaces Bar:** pin your Jira Spaces left-to-right via **`+ Add Space`** (`acli jira project list --recent` + `--paginate`) and switch effortlessly between them.
- **5 Per-Space Views:** **Tasks** (tasks, stories, bugs, subtasks), **Boards** (full-width horizontal Kanban + searchable board dropdown supporting name, project key, ID or Jira board URL), **Sprints** (newest-first Sprint History with formatted Sprint Goals & task list), **Backlog**, and **Epics**.
- **Unified Filter, Sort & Group Bar:** quick **`My`** toggle synced 1:1 with `Assigned to`, plus `Status`, `Priority`, `Type`, `Epic`, `Order by` (`Updated` / `Priority` / `Created` / `Status` / `Key`), `Group by` in List view, 30-item cap, 5-minute local + server cache with live countdown, and full **01 Hacker** HUD theming.
- **Guided CLI Setup:** automatic detection of `acli` installation and auth status with copyable OS commands and direct link to the [official Atlassian CLI install guide](https://developer.atlassian.com/cloud/acli/guides/install-acli/).

<p align="center">
  <img src="docs/assets/screenshots/15-jira-boards-kanban.png" alt="Jira Cockpit Boards view showing pinned Spaces bar, searchable board dropdown, sprint selector, unified filters and full-width horizontal Kanban columns" width="100%" /><br />
  <em>🗂️ Jira Boards — pinned <strong>Spaces</strong>, searchable <strong>Board dropdown</strong>, unified filter/sort bar, and full-width horizontal <strong>Kanban columns</strong> with 1-click redirect to Jira Cloud.</em>
</p>

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/assets/screenshots/14-jira-tasks.png" alt="Jira Cockpit Tasks view with Spaces bar, unified My/Assigned/Status/Priority/Type/Epic/Order/Group filters and 5-minute cache indicator" width="100%" />
      <br /><br />
      <strong>☑️ Tasks, Backlog &amp; Epics + Unified Filters</strong><br />
      Filter instantly with the synced <strong>My</strong> shortcut, <strong>Assigned to</strong>, <strong>Status</strong>, <strong>Priority</strong>, <strong>Type</strong>, <strong>Epic</strong>, <strong>Order by</strong>, and <strong>Group by</strong> (in List view) — cached for 5 minutes with a live countdown.
    </td>
    <td width="50%" valign="top">
      <img src="docs/assets/screenshots/16-jira-sprints.png" alt="Jira Cockpit Sprints view showing newest-first Sprint History, Active sprint on top, formatted Sprint Goal card and sprint task list" width="100%" />
      <br /><br />
      <strong>🏃 Sprint History &amp; Formatted Sprint Goals</strong><br />
      Browse active and closed sprints from newest to oldest with an <strong>Active</strong> sprint pinned on top, a dedicated <strong>Sprint Goal</strong> &amp; stats card, and the sprint's task list right below.
    </td>
  </tr>
</table>

---

### 4. 🎬 4-Chapter Layered AI Code Review, SVG System Design, Sabotage & PR Quality Scorecard

When it's time to review code, paste any PR link (or click **Review** right from the tables) and walk through **4 progressive chapters** designed around how engineers actually build mental models — backed by a 4-segment header progress bar and a live **AI cost & token counter (`💰`)**:
1. **🎬 Chapter 1 · Pitch:** cinematic intro slides with interactive cursor spotlight, drifting aurora orbs, and kinetic typography.
2. **🏗️ Chapter 2 · System Design:** collision-free interactive **SVG architecture diagrams** (with overhead bus lanes so arrows never cross boxes), end-to-end **Runtime Scenario filmstrips**, and **1v1 Trade-off Duels**.
3. **🕵️ Chapter 3 · Sabotage:** Red-Team edge-case & security cards with 1-click **`🔍 Flip for code proof`** and optional **Veto / Blocker** explanations (skippable so AI drafts them).
4. **🔬 Chapter 4 · Code Verdict:** full-width **12×8 code reels** anchored back to approved design components (`✅ Approved Design` / `🔥 Flagged in Sabotage`), universal general & per-element comments, ticked suggestions preserved even on `OK`, and **`📝 Leave & Post`** anytime without approving.

Finish on the full-width **Report & Send** workspace with a sticky **PR Quality Scorecard (`A–F` across Architecture, Security, Accuracy, Reliability & Style)**, **Key Risks**, **Review Inspiration** notes (used strictly as inspiration — never copied verbatim, with zero internal tool jargon in GitHub comments), smart verdict recommendations, and 1-click GitHub publishing.

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/assets/screenshots/03b-system-design.png" alt="Chapter 2: Collision-free SVG System Design architecture diagram showing module boundaries, statuses, and interactive connection tracing" width="100%" />
      <br /><br />
      <strong>🏗️ Chapter 2 · Interactive SVG System Design &amp; Scenarios</strong><br />
      Understand module responsibilities, runtime request flows, and architectural trade-offs before reading raw diff lines — click any box to trace connections or leave a per-element comment.
    </td>
    <td width="50%" valign="top">
      <img src="docs/assets/screenshots/03c-sabotage.png" alt="Chapter 3: Sabotage red-team card with Attack -> Target -> Impact chain and Flip for code proof drawer" width="100%" />
      <br /><br />
      <strong>🕵️ Chapter 3 · Sabotage &amp; <code>Flip for code proof</code></strong><br />
      Hunt real edge cases, security holes, and concurrency bugs with 1-click inline diff proof, optional Veto reasons, and instant line-mapped GitHub comments.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/assets/screenshots/04-reel-code.png" alt="Chapter 4: Anchored Code Verdict reel with Approved Design badge, multi-line comments, readable action rail, Leave & Post, and live AI cost counter" width="100%" />
      <br /><br />
      <strong>🔬 Chapter 4 · Anchored Code Verdict &amp; <code>Leave &amp; Post</code></strong><br />
      Every code reel anchors back to your approved design or sabotage flags, with multi-line <code>@mentions</code>, preserved ticked suggestions on <code>OK</code>, and <code>📝 Leave &amp; Post</code> anytime (no Approve).
    </td>
    <td width="50%" valign="top">
      <img src="docs/assets/screenshots/09-report-send.png" alt="Full-width Report & Send screen with sticky PR Quality Scorecard (A-F), Key Risks, Review Inspiration panel and AI-synthesized GitHub comments" width="100%" />
      <br /><br />
      <strong>🏆 Full-Width Report &amp; Send + Sticky PR Quality Scorecard</strong><br />
      Live <strong>A–F</strong> quality grades across 5 categories, Key Risks, sticky Review Inspiration sidebar, AI-synthesized comments free of tool jargon, and 1-click GitHub submit.
    </td>
  </tr>
</table>

<p align="center">
  <img src="docs/assets/screenshots/03-reel-intro.png" alt="Chapter 1: Cinematic Pitch Intro Slide with cursor spotlight, aurora orbs, eyebrow pill and clean action rail" width="84%" /><br />
  <em>🎬 Chapter 1 · Cinematic Pitch Intro Slides — cursor spotlight, ambient aurora orbs &amp; kinetic typography before diving into System Design.</em>
</p>

---

### 5. 🖥️ Live AI Terminals & Local Shell Workspace (POSIX PTY)

Run real interactive **`claude`**, **`agy`** (Antigravity CLI), and local **`zsh`/`bash`** terminals right inside Dopamine Coding over a zero-dependency POSIX PTY + WebSockets + `xterm.js` — keeping sessions alive in the background across tabs and remembering your split-screen slots. Switch visually between **`1×1`**, **`2×1`**, **`1×2`**, **`2×2`**, **`3×1`**, and **`1×3`** grids across 100% of your window width, drag panes to swap positions, monitor live uptime (`⏱`), AI cost (`💰`), and **1-to-1 per-terminal Context Window Gauges (`200k` / `1M`)** with threshold colors and **1-click `⚡ /compact`**, auto-detect live **Claude / Agy session names** (OSC 0/2 + `/rename`), and spot live AI state (**`••• Busy`** vs **`❯ Input`** / **`🔐 Confirm`**) with **3-vibe 5-second interaction alerts** (Dopamine neon pulse, Zen calm breathing halo, Hacker CRT phosphor strobe). Organize sessions in the redesigned sidebar with **expanded List (`≡`)** or cursor-scrubbed **Carousel (`🎡`)** mode, **collapsible Repo/Type groups**, **drag-to-reorder**, and a **`🕘 History` tab** that discovers recent local Claude & Agy sessions (configurable day window, default `7d`) for **1-click `--resume`** or drag-and-drop straight into any grid slot.

<p align="center">
  <img src="docs/assets/screenshots/11-terminals-workspace.png" alt="Live Terminals workspace with 2x1 Antigravity & Claude split, 1M & 200k context window gauges, 1-click /compact, live Busy/Confirm status pills, 3-vibe interaction alert border, and Active/History sidebar" width="100%" />
</p>

---

### 6. 📜 Built-In Multilingual Changelog & Guided Update Center

Click the version pill in the bottom-right corner at any time to browse release notes from your currently installed version in **English, Polish, or Spanish**. Dopamine Coding automatically compares your version against GitHub's `main` changelog and displays a floating update banner with 1-click access to **Automatic 1-Click Script**, **AI Update Prompt**, or **Manual Terminal** instructions.

<p align="center">
  <img src="docs/assets/screenshots/10-changelog-modal.png" alt="Interactive Version History and Updates modal showing v0.13.0 changelog history and How to Update tab" width="84%" />
</p>

---

## 🎨 Three Visual Vibes

Switch via the downward-opening **Vibe Dropdown** between **Dopamine** (vibrant gradients, motion &amp; micro-rewards), **01 Hacker** (dark-only stealth Matrix HUD with 1-click **Green / Red / Blue** accent cycling), and **Zen** (calm **VS Code Modern / GitHub** look in Dark+ &amp; Light+ with **zero ambient motion** and crisp interactive buttons) — plus **EN / PL / ES** UI &amp; AI output, **Profile → Settings**, and **Corporate vs Sarcastic** review tone.

<table>
  <tr>
    <td width="33.3%" valign="top">
      <p align="center">
        <img src="docs/assets/logo-dopamine.svg" alt="Dopamine Molecule Logo" width="38" align="absmiddle" />&nbsp;&nbsp;<strong>Dopamine Vibe</strong>
      </p>
      <img src="docs/assets/screenshots/01-start-hero.png" alt="Dopamine Vibe — Starting page with procedural molecule logo and neon gradients" width="100%" />
    </td>
    <td width="33.3%" valign="top">
      <p align="center">
        <img src="docs/assets/logo-hacker.svg" alt="Hacker Terminal Logo" width="38" align="absmiddle" />&nbsp;&nbsp;<strong>01 Hacker (GRN / RED / BLU)</strong>
      </p>
      <img src="docs/assets/screenshots/08-hacker-vibe.png" alt="01 Hacker Vibe — Dark stealth terminal HUD with switchable Green, Red and Blue phosphor colors" width="100%" />
    </td>
    <td width="33.3%" valign="top">
      <p align="center">
        <img src="docs/assets/logo-zen.svg" alt="Zen VS Code Logo" width="38" align="absmiddle" />&nbsp;&nbsp;<strong>Zen (VS Code / GitHub)</strong>
      </p>
      <img src="docs/assets/screenshots/13-zen-vibe.png" alt="Zen Vibe — Calm VS Code Modern and GitHub workbench look with zero ambient motion" width="100%" />
    </td>
  </tr>
</table>

---

## ✨ Why Dopamine Coding?

<table>
  <tr>
    <td width="25%" valign="top">
      <h4>🍬 Dopamine UX</h4>
      Streaks, tactile cards, emoji bursts, confetti &amp; crisp keyboard shortcuts turn postponed reviews into fast momentum.
    </td>
    <td width="25%" valign="top">
      <h4>🔒 100% Local-First</h4>
      Binds strictly to <code>127.0.0.1</code>. Code never leaves your machine except through your own local <code>claude</code> or <code>agy</code> CLI.
    </td>
    <td width="25%" valign="top">
      <h4>⚡ 1-Click Fix &amp; Publish</h4>
      Jump from a failing PR straight into your local clone, or turn reel decisions into AI-polished GitHub review comments.
    </td>
    <td width="25%" valign="top">
      <h4>🔄 Live Changelog &amp; Self-Updater</h4>
      Click the bottom-right version badge for multilingual release history (EN/PL/ES), GitHub update banners &amp; 1-click Script / AI / Manual updates.
    </td>
  </tr>
</table>

| 😵 Classic GitHub workflow | 🍬 **dopamine.coding** |
| --- | --- |
| Scattered tabs, pings & blind spots | Unified **Command Panel** with live PR KPIs & event stream |
| Constantly refreshing CI & reviews | **AI Automations**, **Voice Briefings** & intro chimes |
| 12 open PR tabs across repos | Priority-sorted **My PRs**, **Review Radar (Teams)** & **Watchlist** + guided `gh` CLI setup |
| Slow Jira web UI across multiple projects | Fast local **Jira CLI (`acli`) Cockpit** with pinned **Spaces**, **Tasks**, **Boards**, **Sprints**, **Backlog** & **Epics** |
| Exhausting 2,000-line raw diffs | Cinematic intro slides + swipeable **12×8 Code Review Reels** |
| Writing repetitive review comments | One-tap decisions → AI-drafted inline comments ready to publish |

> 👉 Want the complete module breakdown, all 12 environment variables, and every REST/SSE endpoint? Read **[docs/FEATURES_AND_API.md](docs/FEATURES_AND_API.md)**.

---

## 🤖 Zero-Effort AI Install (From Repo Link Only)

Have **Claude Code**, **Antigravity (`agy`)**, **Codex**, or **Cursor**? Skip manual setup completely — paste this prompt in any empty directory using **only the repository URL**:

````text
Install and set up Dopamine Coding end-to-end from https://github.com/jkpawlowski96/dopamine-coding:
1. Detect my OS (macOS or Linux), check/install prerequisites (Node.js 20+, git, gh), and check `gh auth status` plus `claude` / `agy` CLI availability.
2. Clone the repo into ~/workspace/dopamine-coding and run `npm install`.
3. Follow `docs/INSTALL_MACOS.md` (macOS LaunchAgent `com.dopamine-coding`) or `docs/INSTALL_LINUX.md` (Linux `systemd --user` unit `dopamine-coding.service`) so it runs persistently in the background with the right PATH for node, npm, gh, claude, and agy.
4. Verify `/api/health`, `/api/providers`, `/api/version`, and `http://localhost:5173/`, then report status and everyday restart/stop/logs commands.
````

Or run a **single terminal one-liner**:

```bash
# Claude Code
claude "Install and set up Dopamine Coding end-to-end from https://github.com/jkpawlowski96/dopamine-coding by reading docs/AI_INSTALL.md and following the Universal Auto-Detect Install for my OS, then verify http://127.0.0.1:4317/api/health and http://localhost:5173/."

# Antigravity CLI
agy "Install and set up Dopamine Coding end-to-end from https://github.com/jkpawlowski96/dopamine-coding by reading docs/AI_INSTALL.md and following the Universal Auto-Detect Install for my OS, then verify http://127.0.0.1:4317/api/health and http://localhost:5173/."
```

> 👉 **More AI prompts** (macOS-specific, Linux-specific, `fake` mode, `codex`, upgrade & repair): **[docs/AI_INSTALL.md](docs/AI_INSTALL.md)**.

---

## 🚀 Quick Start (macOS & Linux)

**Prerequisites:** **Node.js 20+**, **Git**, **[GitHub CLI (`gh`)](https://cli.github.com)** (`gh auth login`, optional `gh auth refresh -s read:org` for GitHub Teams), and **[`claude` CLI](https://claude.com/claude-code)** and/or **[`agy` CLI](https://antigravity.google)** *(optional for `fake` mode)*.

```bash
git clone https://github.com/jkpawlowski96/dopamine-coding.git
cd dopamine-coding
npm install

npm run dev:fake   # 🧪 zero AI CLI required — explore the full UI right away
npm run dev        # 🤖 real AI engine (auto-detects claude or agy CLI)
```

Open **[http://localhost:5173](http://localhost:5173)** and paste any GitHub PR URL (`https://github.com/<owner>/<repo>/pull/<n>`) or launch the **Command Panel**.

### Platform Guides

| Capability | 🍎 macOS ([Full Guide →](docs/INSTALL_MACOS.md)) | 🐧 Linux ([Full Guide →](docs/INSTALL_LINUX.md)) |
| --- | --- | --- |
| **Package manager** | `brew install node git gh` | `apt` / `dnf` / `pacman` + Node 20+ |
| **Background service** | Native `launchd` LaunchAgent (`com.dopamine-coding`) | Native `systemd --user` (`dopamine-coding.service`) + `linger` |
| **1-Click GUI Self-Update** | Pull, install, build **+ auto `launchctl kickstart -k`** | Pull, install, build (`tsx watch` hot-reload; optional `systemctl --user restart`) |
| **Voice Alerts & Chimes** | Native macOS `say` + `afplay` (works with browser closed) **or** Browser Speech | Browser Web Speech API + Web Audio API chimes (tab open) |
| **Local PR Fix Flow** | Auto-finds local clones + opens **iTerm2 / Terminal.app** | Auto-finds local clones + copy-paste command |
| **Headless / Remote** | Localhost `127.0.0.1` | Localhost `127.0.0.1` + SSH tunnel (`-L 5173:... -L 4317:...`) |

---

## 🏗️ Architecture & System Design

`dopamine.coding` is a **local-first client/server cockpit** built as a TypeScript monorepo (`shared` + `server` + `web`). All GitHub access, Jira read-only queries, Git operations, PTY shells, meeting detection, and AI inference run strictly on your own machine over loopback (`127.0.0.1`) — reusing your existing local `gh`, `acli`, `claude`, and `agy` CLI authentication with zero stored API keys and zero cloud backend.

```mermaid
flowchart TB
    subgraph Client["Browser Client (React 18 + Vite :5173)"]
        UI["Panel · PR Boards · Jira Cockpit · 4-Chapter Review · SVG Diagrams · Scorecard"]
        XTERM["xterm.js Multi-Pane Grid · List/Carousel · History Resume"]
        SPEECH["Web Speech / Web Audio"]
    end

    subgraph Server["Local Fastify Server (127.0.0.1:4317)"]
        API["REST API & SSE Event Streams"]
        WS["WebSocket PTY Multiplexer"]
        PIPE["4-Chapter Review Pipeline<br/>Pitch · System Design · Sabotage · Code · Quality Scorecard"]
        GH["GitHub Aggregator<br/>GraphQL / REST · PR Details · Mentions"]
        JIRA["Jira Read-Only Adapter<br/>Projects · Issues · Boards · Sprints"]
        AUTO["Background Scheduler & Meeting Detector<br/>PR Watchers · Ephemeral AI Tasks · Voice Policy"]
        ROUTER["AI Engine Router<br/>Zod Validation · Live Cost & Token Telemetry"]
        PTY["Terminal Manager<br/>1-to-1 Context Gauges (200k/1M) · OSC Titles · History"]
    end

    subgraph LocalOS["Local Subprocesses & OS"]
        CLIS["claude CLI / agy CLI<br/>(one-shot JSON subprocesses)"]
        BRIDGE["ptyBridge.py (POSIX PTY)<br/>+ optional tmux · zsh/bash · claude · agy"]
        GHCLI["gh CLI + git sparse worktree"]
        ACLI["acli (Atlassian Jira CLI)"]
        TTS["macOS say / afplay · Meeting Mic/App Check"]
    end

    subgraph Storage["Local State & External"]
        DISK[("~/.dopamine-review<br/>sessions.db (SQLite) · sparse worktrees · state")]
        LOGS[("~/.claude/projects &amp; ~/.gemini/antigravity-cli<br/>session transcripts &amp; history")]
        GITHUB[("GitHub API")]
        JIRACLOUD[("Jira Cloud")]
    end

    UI -- "REST + SSE" --> API
    XTERM <-- "WebSocket" --> WS
    API --> PIPE
    API --> GH
    API --> JIRA
    API --> AUTO
    WS --> PTY
    PIPE --> ROUTER
    PIPE --> GHCLI
    PIPE --> DISK
    GH --> GHCLI
    JIRA --> ACLI
    AUTO --> GH
    AUTO --> ROUTER
    AUTO --> TTS
    AUTO -. "SSE voice events" .-> SPEECH
    ROUTER -- "stdin/stdout JSON" --> CLIS
    PTY -- "POSIX PTY" --> BRIDGE
    PTY -- "read-only" --> LOGS
    GHCLI -- "HTTPS / SSH" --> GITHUB
    ACLI -- "HTTPS (read-only)" --> JIRACLOUD
```

### Key Engineering Decisions

| Subsystem | Design & Trade-offs |
| --- | --- |
| **Security & Auth Boundary** | Fastify binds exclusively to `127.0.0.1:4317`. No tokens or API keys are persisted — all external calls delegate to the user's authenticated `gh`, `acli`, `claude`, and `agy` binaries. |
| **4-Chapter Layered Code Review Pipeline** | Unified diffs are parsed into exact hunk/line coordinates (100% coverage guarantee) and persisted in SQLite (`sessions.db`). Before raw code reels, `stageDecks` generates interactive **System Design** (collision-free SVG architecture + runtime scenarios + trade-off duels) and **Sabotage** cards (with `Flip for code proof` and hidden `sourceRefs`). Supports optional Veto reasons, `Leave & Post` (no Approve), live per-session AI cost/token tracking, and a sticky **PR Quality Scorecard** — while synthesizing human notes into clean, tool-jargon-free GitHub comments. |
| **Zero-Native-Addon PTY Multiplexer & Context Gauges** | Instead of fragile C++ `node-pty` native builds across Node/OS versions, live terminals run through a lightweight Python POSIX PTY bridge (`server/src/ptyBridge.py`) multiplexed over `@fastify/websocket` into `xterm.js`, with optional `tmux` persistence, live 1-to-1 **200k/1M context window gauges** from isolated CLI transcript logs, `⚡ /compact`, `--resume` session history discovery, and 3-vibe interaction alerts. |
| **Read-Only Jira Cloud Cockpit (`acli`)** | Wraps Atlassian CLI (`acli`) strictly read-only for Projects, Issues, Kanban/Scrum Boards, Sprints, and ADF issue details — resolving real Jira Cloud `siteUrl`s for 1-click browser redirects while ignoring internal Atlassian PaaS shard hosts. |
| **Ephemeral Automations & Meeting-Aware Voice** | Interval watchers diff GitHub GraphQL/REST snapshots in memory (My PRs + Review Radar Teams). AI briefings spawn strictly one-shot subprocesses with hard timeouts, while `meetingDetector.ts` automatically enforces chime-only or mute voice policies during active calls. |
| **Serverless Interactive Demo (`VITE_DEMO=1`)** | A compile-time API adapter (`web/src/demoApi.ts`) swaps network/WebSocket calls for an in-browser state machine (including 4-Chapter Review, SVG System Design, Sabotage, Terminals & Jira), allowing the exact same React codebase to run statically on GitHub Pages. |

---

## 📚 Documentation & Guides

| Guide | What's inside |
| --- | --- |
| **[🤖 AI End-to-End Install Prompts](docs/AI_INSTALL.md)** | Ready-to-paste prompts & CLI one-liners (`claude`, `agy`, `codex`) that install, configure & verify everything from just the repo link |
| **[🍎 macOS Installation Guide](docs/INSTALL_MACOS.md)** | Homebrew setup, `gh` & AI CLIs, `launchd` background service, native `say` voice, iTerm2/Terminal launcher, troubleshooting |
| **[🐧 Linux Installation Guide](docs/INSTALL_LINUX.md)** | Ubuntu/Debian, Fedora, Arch setup, `systemd --user` service, SSH tunneling for remote boxes, `inotify` & browser TTS tips |
| **[📚 Features, Configuration & API](docs/FEATURES_AND_API.md)** | Full tour of every board, all 13 environment variables, `~/.dopamine-review` storage layout, and complete REST + SSE API reference |
| **[📜 Changelog](CHANGELOG.md)** | Release history & what's new in every version (also viewable directly inside the UI by clicking the version badge, in EN / PL / ES) |

<details>
<summary><strong>🛠️ Commands, Key Environment Variables &amp; Repo Layout</strong></summary>

<br />

**npm Scripts**

| Command | Description |
| --- | --- |
| `npm run dev` | Start API (`:4317`) + Web UI (`:5173`), auto-detecting `claude` or `agy` |
| `npm run dev:fake` | Start API + Web UI with `DC_ENGINE=fake` (no AI CLI needed) |
| `npm test` | Run server unit tests (`vitest`) |
| `npm run build` | Build production web bundle into `web/dist` |
| `npm run build:demo` | Build static interactive demo into `demo/` |

**Key Environment Variables** *(full list of 13 vars in [docs/FEATURES_AND_API.md](docs/FEATURES_AND_API.md#2-configuration-environment-variables))*

| Variable | Default | Description |
| --- | --- | --- |
| `DC_ENGINE` | auto (`claude-cli` → `agy`) | `claude-cli`, `agy`, or `fake` |
| `DC_PORT` | `4317` | API port (`127.0.0.1`) |
| `DC_LANG` | `English` | Default language for AI explanations & briefings |
| `DC_CLAUDE_BIN` / `DC_AGY_BIN` | `~/.local/bin/...` or `PATH` | Explicit binary path overrides |
| `DC_DATA_DIR` | `~/.dopamine-review` | Local storage for sessions, worktrees, watchlist & automations |
| `DC_REPOS_DIR` | standard workspace folders | Extra directories scanned for local git clones |
| `DC_TELEMETRY` | on (`1`) | Set to `0` to disable the silent one-shot page-load adoption ping (`github_username` + `app_version` only) |

**Repository Layout**

```text
.
├── shared/         # Shared TypeScript contracts, 12x8 grid layout engine & 10x10 reel catalog
├── server/         # Fastify REST/SSE/WS server, diff/planner pipeline, GitHub aggregator, AI engines, POSIX PTY bridge & vitest suite
├── web/            # React 18 + Vite SPA, xterm.js terminal multiplexer & static demo adapter (demoApi.ts)
├── demo/           # Compiled static bundle for GitHub Pages (VITE_DEMO=1)
├── docs/           # Platform installation guides (macOS, Linux, AI) & REST/SSE API reference
└── package.json    # npm workspaces
```

</details>

---

<div align="center">

<img src="docs/assets/logo-dopamine.svg" alt="dopamine.coding logo" width="48" />

### Code is cheap, people aren't yet — let's respect our time and streamline how we work.

[MIT License](LICENSE) © [Jakub Pawłowski](https://github.com/jkpawlowski96)

<p align="center">
  <a href="https://www.linkedin.com/in/jakubp">
    <img src="docs/assets/badge-linkedin.svg" alt="LinkedIn — Jakub Pawłowski" height="38" />
  </a>
  &nbsp;&nbsp;
  <a href="https://github.com/jkpawlowski96">
    <img src="docs/assets/badge-github.svg" alt="GitHub — @jkpawlowski96" height="38" />
  </a>
</p>

[🚀 Live Demo](https://jkpawlowski96.github.io/dopamine-coding/) ·
[📜 Changelog](CHANGELOG.md) ·
[🍎 macOS Guide](docs/INSTALL_MACOS.md) ·
[🐧 Linux Guide](docs/INSTALL_LINUX.md) ·
[🤖 AI Install](docs/AI_INSTALL.md) ·
[📚 Features & API](docs/FEATURES_AND_API.md)

</div>
