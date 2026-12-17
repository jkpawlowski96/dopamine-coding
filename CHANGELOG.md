# 📜 Changelog — Dopamine Coding

All notable changes to **Dopamine Coding** are tracked here and in [`changelog.json`](changelog.json) (which powers the in-app **Changelog History** and **Update Available** banner in English, Polish & Spanish).

> **Docs:** [🏠 README](README.md) · [🍎 macOS Guide](docs/INSTALL_MACOS.md) · [🐧 Linux Guide](docs/INSTALL_LINUX.md) · [🤖 AI Install](docs/AI_INSTALL.md) · [📚 Features & API](docs/FEATURES_AND_API.md)

---

## v0.13.0 — 2026-12-17
### 4-Chapter Layered Code Review, SVG System Design Diagrams, Sabotage & PR Quality Scorecard

- **4-Chapter Layered Review (`🎬 Pitch → 🏗️ System Design → 🕵️ Sabotage → 🔬 Code`):** replaces flat diff scrolling with a progressive 4-chapter review flow, 4-segment header progress bar (`web/src/ProgressBar.tsx`), rich Chapter Complete panels (`web/src/ReelFeed.tsx`), and anchored Code Verdict badges (`✅ Approved Design` / `🔥 Flagged in Sabotage`).
- **Collision-free SVG System Design Diagrams & Interactive Visual Cards (`web/src/VisualStageCards.tsx`, `shared/src/catalog.ts`):** adds 5 new visual slide styles (`blueprint`, `filmstrip`, `duel`, `exploit`, `blast_radius`) featuring a true SVG architecture canvas with dedicated overhead bus lanes so arrows never cross node boxes, runtime dynamics scenarios, trade-off duels, and Sabotage cards with **`🔍 Flip for code proof`**.
- **Cinematic Pitch Intro Slides (`web/src/ReelCard.tsx`, `web/src/fx.css`):** interactive cursor spotlight sheen, drifting aurora orbs, style eyebrow pills, hero emoji halo, kinetic headline sheen, and frosted glass micro-interactions across all intro slide types.
- **Universal Comments, Optional Veto Reason, `Leave & Post` & Zero Tool Jargon (`server/src/sessions.ts`, `server/src/publish.ts`, `server/src/engine/prompts.ts`):**
  - Comment generally or per clicked diagram/flow element on every reel, with ticked suggestions preserved even when clicking `OK`.
  - Clicking `Veto` / `Blocker` / `Stop & Post` prompts for an optional explanation (skippable so AI drafts it); `📝 Leave & Post` lets you exit at any moment and post current notes while blocking `Approve`.
  - Human notes are treated strictly as inspiration (never copied verbatim), and all GitHub review text is completely free of internal tool jargon.
- **Live AI Cost Counter & Full-Width Summary with Sticky PR Quality Scorecard (`web/src/SessionView.tsx`, `web/src/Summary.tsx`):** real-time `💰` cost & token badge in the session header, disabled accidental mouse-wheel reel switching, and a full-width 2-column Summary featuring a sticky **PR Quality Scorecard** (`A–F` across Architecture, Security, Accuracy, Reliability & Style), Key Risks, and Review Inspiration panel.

---

## v0.12.0 — 2026-12-16
### AI Terminal Context Gauges (200k/1M), Carousel Mode, Session History Resume & 3-Vibe Alerts

- **Per-terminal 1-to-1 Context Window Gauge (`server/src/terminals.ts`, `web/src/TerminalPane.tsx`):** tracks live context usage across both **Claude Code (`200k` / `1M`)** and **Antigravity CLI (`1M`)** by binding each terminal exclusively to its own session JSONL/transcript log and parsing PTY status & `/compact` output — complete with threshold colors (`<65%` ok, `65–84%` amber, `≥85%` pulsing red) and a 1-click **`⚡ /compact`** action (`POST /api/terminals/:id/compact`).
- **Redesigned Terminals sidebar (`web/src/AiTerminalsBoard.tsx`, `web/src/terminals.css`):** deduplicated compact cards with provider accent stripes and bottom context bars, single-row **Filter / Group / Days** dropdown menus, **collapsible Repo & Type groups**, **drag-to-reorder** persistence, and a toggle between classic expanded **List (`≡`)** and cursor-scrubbed hover-expand **Carousel (`🎡`)**.
- **Historical AI sessions & `--resume` (`GET /api/terminals/history`):** new **`⚡ Active | 🕘 History`** sidebar tabs scanning local `~/.claude/projects` and `~/.gemini/antigravity-cli/brain` sessions (default 7 days, configurable presets + custom days) with 1-click resume, drag-and-drop directly onto any grid slot, and quick-resume chips in empty slots.
- **Accurate live AI activity & 3-vibe 5-second interaction alerts:** clear **`••• Busy`** vs **`❯ Input`** / **`🔐 Confirm`** status pills (filtering out invisible ANSI cursor blinks and layout-resize `SIGWINCH` redraws) plus a toggleable **`🔔 AI Alerts`** 5-second visual alert on both sidebar card and pane border tailored to **Dopamine** (neon pulse), **Zen** (calm breathing halo), and **Hacker** (CRT phosphor strobe).

---

## v0.11.1 — 2026-12-14
### Fix Jira Redirect Links (Ignore Internal Atlassian PaaS Shard Hosts)

- **Proper Jira Cloud browser URLs (`server/src/jira.ts`):** rejects internal Atlassian REST API shard hostnames (`*.atl-paas.net`, `api.atlassian.com`, `*.atlassian.io`) and always prioritizes `status.siteUrl` from `acli jira auth status` when building issue, board, and project URLs.
- **Cache-safe UI URL resolution (`web/src/JiraBoard.tsx`):** added `resolveIssueUrl` and `resolveBoardUrl` safeguards so even previously cached items redirect cleanly to `https://<site>.atlassian.net`.

---

## v0.11.0 — 2026-12-14
### Read-Only Jira CLI (acli) Cockpit, Spaces Bar & Guided GitHub/Jira CLI Setup

- **Read-only Jira Cloud cockpit (`server/src/jira.ts`, `web/src/JiraBoard.tsx`):** new top-level **Jira** tab powered by Atlassian CLI (`acli`) with `/api/jira/status`, `/api/jira/projects`, `/api/jira/issues`, `/api/jira/issues/:key`, `/api/jira/boards`, and `/api/jira/boards/:id/items` endpoints, read-only issue preview (ADF description + comments), and 1-click redirect to Jira Cloud.
- **Two-layer Spaces bar & 5 per-Space views:** pin your Jira Spaces left-to-right via **`+ Add Space`** (`acli jira project list --recent` + `--paginate`) and browse **Tasks** (excluding Epics), **Boards** (full-width horizontal Kanban + searchable board dropdown supporting name/project/ID/URL), **Sprints** (newest-first Sprint History with formatted Sprint Goals & task list), **Backlog**, and **Epics**.
- **Unified filtering, sorting, grouping & 5-minute cache:** consistent toolbar across all 5 views with a **`My`** shortcut synced 1:1 with `Assigned to`, plus `Status`, `Priority`, `Type`, `Epic`, `Order by`, `Group by` (in List view), 30-item limit, 5-minute `localStorage` + server cache with live GitHub-style countdown (`⚡ cache 4m 30s`), and full 3-color **01 Hacker** HUD theming.
- **Guided GitHub CLI (`gh`) & Jira CLI (`acli`) setup + official icons:** added `GET /api/github/status` and `GitHubCliGuide.tsx` (auto-warning banner on PRs & Code Review tabs + dedicated `GitHub CLI` sub-tab with OS install commands and official `cli.github.com` links), plus bundled official **Jira** and **GitHub** brand icons.

---

## v0.10.0 — 2026-12-14
### Automatic Meeting Detection & Smart Voice Mute / Chime-Only Mode

- **Zero-permission macOS meeting detector (`server/src/meetingDetector.ts`):** automatically detects active calls on **Zoom** (`CptHost` + power assertions), **Google Meet / browser WebRTC**, **Microsoft Teams**, **Slack Huddle**, **Discord**, **FaceTime**, **Webex**, and any live **CoreAudio microphone** input — without requiring Screen Recording or Accessibility permissions, and without false positives on music/YouTube playback.
- **3 meeting policies (`allow` / `chime_only` / `mute`):** defaults to **`chime_only`** (plays only the short notification chime without reading the alert aloud) or **`mute`** (complete silence) across both **macOS `say`** and **Browser Web Speech** modes.
- **Live UI controls & manual override (`POST /api/airflow/meeting/check`):** new meeting protection bar in **Automations** voice settings with a live detected-source status pill, a 1-click manual **"In a meeting"** toggle, and an on-demand **"Check now"** button.

---

## v0.9.0 — 2026-12-14
### Silent Minimal Adoption & Version Metric

- **Minimal business metric (`POST /api/telemetry/ping`):** sends a single silent `app_opened` ping on page load carrying strictly `github_username` (from `gh api user --jq .login`, never email) and `app_version` so the creator can see active adoption and which versions remain in use — with zero invasive tracking (no OS, no code, no activity logs).
- **100% silent & fail-safe:** if `gh` authentication, version lookup, or network is unavailable, telemetry silently skips without throwing errors or affecting app startup/UI.
- **Opt-out & safe defaults:** disable anytime with `DC_TELEMETRY=0`; automatically disabled in tests, `DC_ENGINE=fake`, and static GitHub Pages demo (`VITE_DEMO=1`).

---

## v0.8.0 — 2026-12-11
### Terminal Copy/Paste, Right-Click Menu, File Drag & Drop and Auto-Focus

- **Copy / paste:** `Cmd+C` / `Ctrl+Shift+C` copies the selection (plain `Ctrl+C` still sends SIGINT); `Option`/`Shift`-drag selects text inside mouse-aware TUIs like Claude Code.
- **Right-click menu:** Copy and Paste entries (EN/PL/ES), paste also handles images.
- **File drag & drop / image paste:** dropped files and pasted screenshots are uploaded (`POST /api/terminals/:id/upload`) and their absolute path is inserted.
- **Auto-focus:** selecting a terminal from the list immediately focuses it for typing.

---

## v0.7.0 — 2026-12-09
### Procedural Molecule Logo, Calm Zen (VS Code / GitHub) Vibe, 3-Color Hacker HUD & Light Mode Terminal Polish

- **Procedural JS/SVG Dopamine Molecule `{ >_ }` logo & transparent thumbnails:** replaced the old candy icon with a procedural JavaScript/SVG molecule lockup (`DOPAMINE <CODING/>`), transparent `favicon.svg` / `favicon.png`, transparent doc badges, and cleaner Starting Page hero (removed the eyebrow banner above the logo).
- **New `Zen` visual vibe (VS Code Modern Dark+ / Light+ & GitHub):** flat distraction-free `#181818` / `#f3f3f3` workbench surfaces, `#0078d4` VS Code top accent bar and active tab highlight, VS Code syntax accents (Blue / Teal / Yellow / Purple) across pillars & KPIs, and **zero ambient/idle motion** while keeping responsive hover, active, and focus button interactions.
- **Dark-only 3-color `01 Hacker` HUD (`Green` / `Red` / `Blue`):** Hacker mode stays stealth-dark at all times and replaces the Dark/Light button with a 1-click phosphor color cycler (`GRN` → `RED` → `BLU`) that updates the logo, favicon, matrix rain, grid, switches, and `xterm.js` terminal palette instantaneously.
- **Spacious 3-vibe dropdown & `Profile → Settings` menu:** upgraded the vibe switcher into a wide downward-opening dropdown (`Dopamine`, `01 Hacker`, `Zen`) and moved **Reset app data** under a compact **Profile → Settings** menu in the top-right navbar.
- **Light Mode buttons, Command Dashboard banner & Claude light-terminal fix:** lightened buttons and hardware toggle switches (`cockpit-switch` / `amp-switch`) across light themes, scoped global `header` styles to `.shell > header` so the **Command Dashboard** banner renders as a matching panel card, and fixed dark Claude Code prompt bubbles in light-mode terminals via `adaptAnsiForLightTheme`, `minimumContrastRatio: 4.5`, OSC 10/11 responses, and `COLORFGBG`.

---

## v0.6.0 — 2026-12-09
### In-App PR Preview Window (Files Changed Diffs & Inline Comments), GitHub HTML Markdown & Full-Width Terminals

- **Dynamic In-App PR Preview window (`GET /api/github/pr-details`):** click any PR title in **My PRs**, **Review Radar**, or **Watchlist** (keep `Cmd/Ctrl+click` or `↗` for direct GitHub) to open a crisp portal-mounted PR preview window with a sticky action bar (**↗ Open on GitHub**, **🎬 Code Review**, **🔧 Fix / Terminal**, **📋 Copy link**, **↻ Refresh**, **⤡/⤢ Wide**, **✕ Close** / `Esc`).
- **GitHub-style Files Changed diff viewer with inline comments:** fetches GraphQL PR metadata and `gh pr diff` in parallel, rendering a file-tree sidebar, **All files / With comments** and **Show/Hide resolved** filters, **Expand/Collapse all**, unified `oldLine`/`newLine` diffs, and inline review threads embedded directly underneath their target code lines (including multi-line ranges and outdated fallbacks).
- **Safe GitHub-Flavored Markdown + HTML renderer (`web/src/GithubMarkdown.tsx`):** cleanly renders GitHub bot & human comments containing `<details>/<summary>`, HTML & GFM pipe tables, linked images/badges, `<br>`, `<b>/<i>/<code>/<del>`, checkboxes, and HTML entities while stripping `<!-- ... -->` comments and protecting code blocks/backticks.
- **Terminals & Starting Page polish:** persisted split-screen terminal slot assignments across tab switches & reloads (`dr.terminals.slots`), removed the `1680px` width cap so `Terminals` expands cleanly to 100% of any window width, and updated the Starting Page (`HomeHub.tsx`) in EN/PL/ES to showcase **Live AI Terminals** and **In-App PR Diff Preview**.

---

## v0.5.0 — 2026-12-09
### Live AI Terminals & Local Shell Workspace (POSIX PTY, Multi-Grid, Live Session Names & Costs)

- **New `🖥️ Terminals` tab (real POSIX PTY + WebSockets + `xterm.js`):** launch and interact with real local **`claude`**, **`agy`** (Antigravity CLI), and **`zsh`/`bash`** shell sessions directly inside Dopamine Coding. Sessions keep running in the background when you switch tabs and support `^C`, `⊞ Fit`, `Restart`, `Pop out` to native Terminal/iTerm2, and optional `tmux` dual-attach (`GET/POST/DELETE /api/terminals*`, `WS /api/terminals/:id/ws`, `SSE /api/terminals/events`).
- **Multi-pane grid & drag-to-swap:** graphical layout switcher (`1×1`, `2×1`, `1×2`, `2×2`, `3×1`, `1×3`), collapsible sidebar (`◀`/`▶`), 1-click quick-add bar (`+ Terminal`, `+ Agy`, `+ Claude`), and drag-and-drop headers/sidebar cards with live **Swap positions / Place in slot** prompts.
- **Live session telemetry & automatic Claude/Agy session names:** every terminal pane and sidebar card shows a live uptime timer (`⏱`), real-time AI session cost (`💰` exact parsed from CLI or live token estimate), and live **session name detection** from both **Claude Code** and **Antigravity CLI** (OSC 0/2 window titles + `/rename` & `/resume` output).
- **Native folder picker, sidebar management & PR Fix integration:** native OS directory explorer (`POST /api/local/pick-directory` via macOS Finder / Linux zenity/kdialog) with remembered default & recent folders, sidebar delete/clear-exited controls, filtering and grouping by **Type (`⊞`)** or **Repository (`📁`)**, plus 1-click **🖥️ Run in Dopamine Terminals** in the PR Fix modal.
- **UI & rendering polish:** streaming UTF-8 PTY decoding (`StringDecoder`) and clean WebSocket-open `TIOCSWINSZ` synchronization for razor-sharp Claude/Agy TUI alignment across layout switches, seamless transparent `.xterm-viewport` bottom area, and a subtle circular glass Dopamine Overdrive button in the bottom-left corner.

---

## v0.4.2 — 2026-12-08
### MacBook Pro Desktop Review Preview & Full Starting Page Showcase

- **MacBook Pro desktop preview:** replaced the outdated mobile phone mockup with an interactive **MacBook Pro** frame (`web/src/MacBookReviewMock.tsx`) on both the Starting Page and the New Code Review tab, toggling between a real **12×8 Code Reel** (multi-line `L8–L10` selection, `@mention` inline comment, Edge Cases, AI suggestions) and **Report & Send** (verdict reasoning, Refresh AI / AI Prompt, 1-click send).
- **Full Starting Page feature coverage (EN / PL / ES):** added showcase cards & hero CTAs for **Voice Alerts, AI Command Hub & Automations** (live soundwave, 6 intro chimes + custom MP3/WAV, background watchers, voice briefings) and **Command Panel, Dual Vibes & Live Changelog**, upgraded **PR Boards** to highlight **Review Radar (Teams)** & **Watchlist**, and expanded the daily dopamine loop to 4 clickable steps.

---

## v0.4.1 — 2026-12-08
### Cleaner Review Loading Flow & Background Generation Control

- **No premature publish CTA during loading:** removed the `Summary & Publish` button from the `🍳 More code is cooking…` screen and added a live PR diff preparation progress bar (`%` + reviewed reels/lines) so reviewers aren't tempted to interrupt mid-review.
- **Clear header hierarchy:** the `Summary` nav tab stays visually secondary while code reels are still loading or unreviewed, and highlights once the round is 100% complete.
- **Actionable incomplete-review banner in Report & Send:** shows exact progress (`reviewed/total`), a 1-click **🎬 Continue Review (`N` left)** button, and an explicit **⏹ Stop preparing more reels** action when background AI generation is still running.
- **Background generation stop API:** added `POST /api/sessions/:id/stop-generating` (plus automatic stop on `POST /api/sessions/:id/publish`) to cleanly cancel queued/in-flight AI batches without losing loaded reels or decisions.

---

## v0.4.0 — 2026-12-08
### Multi-Line Review Comments, GitHub `@mentions`, Smart Report & Send & Live Changelog

- **Fixed custom review notes:** comments now persist immediately before and after OK/Bad verdicts (`PUT /api/sessions/:id/reels/:reelId/comments`) and survive Undo & tab switches.
- **Click any line & multi-line drag selection:** click anywhere on a code row or drag across multiple lines to leave native GitHub multi-line (`start_line`–`line`) inline comments.
- **Live GitHub `@mention` autocomplete:** type `@` in any review or Report & Send editor to mention PR authors, reviewers, participants, and repository collaborators (`GET /api/github/mention-users`).
- **Rebuilt End-of-Round & Report & Send screens:** Report & Send prioritized above optional Round 2, rich review analytics (coverage, files, severities, OK/flagged), clear **Approve / Comment / Request Changes** reasoning, **🔄 Refresh AI** & **✨ AI Prompt** per comment and on the overall review message, plus crystal-clear **1-Click Send (Private Pending Draft vs Submit Immediately)** vs **Manual Terminal (`gh api`)**.
- **Interactive Multilingual Changelog & Update Guide:** click the version badge in the UI to browse release history in EN/PL/ES; automatic checks against GitHub's `main` changelog show a prominent update banner with 1-click access to **Script / AI / Manual** update instructions.
- **Environment variables & Demo:** migrated env vars to `DC_*` (with automatic `DR_*` fallback), set live GitHub Pages demo defaults to English UI & English Voice, refreshed docs & screenshots, and added the prominent **TRY ME LIVE** banner.

---

## v0.3.0 — 2026-12-08
### Command Panel, AI Command Hub, Voice Automations & PR Watchlist

- Unified **Command Dashboard (Panel)** with live PR KPIs, real-time event feed, and instant workspace jump buttons.
- **Automations** scheduler monitoring **My PRs** and **Review Radar** in the background with SSE updates, AI summaries, and spoken alerts (native macOS `say` + `afplay` or Browser Web Speech) with 6 built-in intro chimes and custom audio uploads.
- **AI Command Hub** with Live GitHub PR Voice Briefings, Single PR AI Status Inspector, and Custom Scheduled AI Tasks.
- **PR Watchlist** to pin and track any GitHub PR URL, plus enhanced intro controls (**Explain Better** / **More Slides** / feedback memory).

---

## v0.2.0 — 2026-12-07
### Review Radar (User + GitHub Teams), 10×10 AI Catalog & GUI Self-Updater

- **Review Radar** board tracking direct requests, **GitHub Teams** (`read:org`), re-reviews after new commits, and threads waiting for replies.
- **10×10 AI visual catalog:** 10 intro slide styles and 10 specialized code reel styles with dedicated widgets.
- Version badge in the UI with GitHub update checks and 1-click GUI self-updater worker (including automatic macOS `launchd` restart).

---

## v0.1.0 — 2026-12-03
### Dopamine Coding Launch: Swipeable Code Reels, My PRs & Dual Vibes

- Initial release with swipeable 12×8 AI code review reels, relation links, severity suggestions, multi-round flow, GitHub publish preview, and Markdown export.
- **My PRs** board across all repos with CI status, conflict detection, and 1-click local Terminal / AI CLI fix launcher.
- Local-first engines for **Claude CLI**, **Antigravity (`agy`) CLI**, and `fake` mode, plus EN/PL/ES i18n, Corporate vs Sarcastic tone, Dark/Light themes, and **Dopamine** vs **01 Hacker** visual vibes.
