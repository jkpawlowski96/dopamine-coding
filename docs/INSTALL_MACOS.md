# 🍎 Installing & Running Dopamine Coding on macOS

> **Docs:** [🏠 README](../README.md) · **🍎 macOS Guide** · [🐧 Linux Guide](INSTALL_LINUX.md) · [🤖 AI End-to-End Install](AI_INSTALL.md) · [📚 Features, Config & API](FEATURES_AND_API.md)

Complete guide for installing **Dopamine Coding** on macOS (Apple Silicon & Intel), configuring GitHub & AI CLIs, and running it permanently in the background as a native `launchd` LaunchAgent with 1-click GUI self-updates.

> **Want an AI agent to do all of this for you?** Jump to the [macOS End-to-End AI Install Prompt](AI_INSTALL.md#2-macos-end-to-end-install-with-launchd-background-service) — just paste it with the repo URL.

---

## 📋 Table of Contents

- [1. Prerequisites](#1-prerequisites)
- [2. Clone & Install](#2-clone--install)
- [3. First Run & Verification](#3-first-run--verification)
- [4. Run in the Background (`launchd` LaunchAgent)](#4-run-in-the-background-launchd-launchagent)
- [5. macOS-Specific Features](#5-macos-specific-features)
- [6. Updating](#6-updating)
- [7. Troubleshooting](#7-troubleshooting)
- [8. Uninstalling](#8-uninstalling)

---

## 1. Prerequisites

| Tool | Required? | Purpose | Minimum / Notes |
| --- | --- | --- | --- |
| **Homebrew** | Recommended | Easy package installs | [brew.sh](https://brew.sh) |
| **Node.js & npm** | **Required** | Runs API server (Fastify) & web UI (Vite) | **Node.js 20+** |
| **Git** | **Required** | Cloning, sparse worktrees, self-updater | Preinstalled or via Xcode CLT / Homebrew |
| **GitHub CLI (`gh`)** | **Required** (for real GitHub PRs) | PR diffs, My PRs, Review Radar, Watchlist, publishing comments | Authenticated via `gh auth login` |
| **Claude CLI (`claude`)** and/or **Antigravity CLI (`agy`)** | Required for real AI *(optional for `fake` mode)* | AI PR mapping, reels, briefings, PR status checks, automations | At least one authenticated in terminal |

### Install tools with Homebrew

```bash
# 1. Install Homebrew if you don't have it yet
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"

# 2. Install Node.js (20+), Git, and GitHub CLI
brew install node git gh
```

Verify versions:

```bash
node -v   # v20.x or newer
npm -v
git --version
gh --version
```

> **Using `nvm`, `fnm`, or `volta`?** That works too — just make sure Node 20+ is active and note the exact path returned by `which npm` and `which node` when configuring `launchd` below.

### Authenticate GitHub CLI (`gh`)

```bash
gh auth login
```

Recommended selections:
- Host: `GitHub.com`
- Protocol: `SSH` or `HTTPS` (whichever you use with `git`)
- Authenticate with browser or token

**Optional (recommended for GitHub Team filtering in Review Radar):** grant the `read:org` scope so Dopamine Coding can list your GitHub teams:

```bash
gh auth refresh -s read:org
```

Verify GitHub authentication:

```bash
gh auth status
```

### Install & sign in to at least one AI CLI (for real AI mode)

Dopamine Coding is **local-first**: it never asks for raw API keys in the browser and delegates AI calls to your locally authenticated CLI (`claude` and/or `agy`).

- **Claude Code (`claude`):** install from [claude.com/claude-code](https://claude.com/claude-code) and verify with `claude --version`.
- **Antigravity CLI (`agy`):** install from [antigravity.google](https://antigravity.google) and verify with `agy --version`.

> **Tip:** Both CLIs are auto-detected from `~/.local/bin` or your `PATH`. You can override their exact binary paths using `DR_CLAUDE_BIN` and `DR_AGY_BIN` (see [Configuration](FEATURES_AND_API.md#2-configuration-environment-variables)).

---

## 2. Clone & Install

Choose a permanent directory (for example `~/workspace/DopamineCodeReview`):

```bash
mkdir -p ~/workspace
cd ~/workspace

# HTTPS (works out of the box)
git clone https://github.com/jkpawlowski96/DopamineCodeReview.git

# Or SSH (if your SSH key is configured on GitHub)
# git clone git@github.com:jkpawlowski96/DopamineCodeReview.git

cd DopamineCodeReview
npm install
```

Optional sanity test (runs the server unit test suite with Vitest):

```bash
npm test
```

---

## 3. First Run & Verification

Start in **real AI mode** (auto-detects `claude` or `agy`):

```bash
npm run dev
```

Or test the full UI immediately **without any AI CLI** using the built-in fake engine:

```bash
npm run dev:fake
```

Once running:
- **Web UI:** [http://localhost:5173](http://localhost:5173)
- **API Health:** [http://127.0.0.1:4317/api/health](http://127.0.0.1:4317/api/health) -> `{"ok":true,"engine":"claude-cli"}` (or `agy-cli` / `fake`)
- **Providers check:** [http://127.0.0.1:4317/api/providers](http://127.0.0.1:4317/api/providers)

Press `Ctrl+C` to stop the foreground dev server before setting up the background service.

---

## 4. Run in the Background (`launchd` LaunchAgent)

Running Dopamine Coding as a native macOS **LaunchAgent** (`com.dopamine-coding`) means:
- Starts automatically when you log in to macOS
- Restarts automatically if it crashes
- Enables **1-click self-update & automatic restart** directly from the bottom-right version badge in the GUI
- Keeps background **Automations** (My PRs watcher, Review Radar watcher, scheduled AI tasks, native `say` voice briefings) running even when your browser is closed

### Step 1: Collect your local paths

```bash
echo "USER:  $(whoami)"
echo "UID:   $(id -u)"
echo "HOME:  $HOME"
echo "REPO:  $(pwd)"
echo "NPM:   $(which npm)"
echo "NODE:  $(which node)"
echo "GH:    $(which gh)"
echo "CLAUDE:$(which claude 2>/dev/null || echo 'not installed')"
echo "AGY:   $(which agy 2>/dev/null || echo 'not installed')"
```

Make sure no foreground dev server is still holding ports `4317` or `5173`:

```bash
lsof -i :4317 -i :5173
```

### Step 2: Create the log directory and plist

```bash
mkdir -p ~/.dopamine-coding/logs ~/Library/LaunchAgents
```

Create `~/Library/LaunchAgents/com.dopamine-coding.plist` (replace `<YOUR_USER>`, `<REPO_PATH>`, `<NPM_PATH>`, and add your `node`/`nvm` bin folder to `PATH` if you use a Node version manager):

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>com.dopamine-coding</string>

  <key>WorkingDirectory</key>
  <string><REPO_PATH></string>

  <key>ProgramArguments</key>
  <array>
    <string><NPM_PATH></string>
    <string>run</string>
    <string>dev</string>
  </array>

  <key>EnvironmentVariables</key>
  <dict>
    <key>HOME</key>
    <string>/Users/<YOUR_USER></string>
    <key>PATH</key>
    <string>/Users/<YOUR_USER>/.local/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin</string>
  </dict>

  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <true/>

  <key>StandardOutPath</key>
  <string>/Users/<YOUR_USER>/.dopamine-coding/logs/stdout.log</string>
  <key>StandardErrorPath</key>
  <string>/Users/<YOUR_USER>/.dopamine-coding/logs/stderr.log</string>
</dict>
</plist>
```

> **Using `nvm` / `fnm` / `volta`?** Prepend the directory of `which node` (for example `/Users/<YOUR_USER>/.nvm/versions/node/v22.14.0/bin`) to the `PATH` key inside `EnvironmentVariables` so `launchd` finds `node`, `npm`, `npx`, and globally installed CLIs.

### Step 3: Validate, register, and start

```bash
# Validate XML syntax
plutil -lint ~/Library/LaunchAgents/com.dopamine-coding.plist

# Unload any older instance (ignore error if not loaded)
launchctl bootout gui/$(id -u) ~/Library/LaunchAgents/com.dopamine-coding.plist 2>/dev/null || true

# Load and start
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.dopamine-coding.plist
```

### Step 4: Verify everything is healthy

Wait ~3 seconds for Vite and Fastify to come up, then run:

```bash
launchctl print gui/$(id -u)/com.dopamine-coding | head -n 25
curl -s http://127.0.0.1:4317/api/health
curl -s http://localhost:5173/api/version
```

In `/api/version`, verify you see `"managedService": "com.dopamine-coding"` — that confirms the GUI self-updater detected the LaunchAgent and can restart it automatically.

### Everyday `launchd` commands

| Action | Command |
| --- | --- |
| **Live logs** | `tail -f ~/.dopamine-coding/logs/stdout.log ~/.dopamine-coding/logs/stderr.log` |
| **Service status** | `launchctl print gui/$(id -u)/com.dopamine-coding \| head -n 25` |
| **Restart** | `launchctl kickstart -k gui/$(id -u)/com.dopamine-coding` |
| **Stop & unload** | `launchctl bootout gui/$(id -u) ~/Library/LaunchAgents/com.dopamine-coding.plist` |
| **Reload after editing plist** | `launchctl bootout gui/$(id -u) ~/Library/LaunchAgents/com.dopamine-coding.plist && launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.dopamine-coding.plist` |

---

## 5. macOS-Specific Features

### 🔊 Native Voice Alerts & Intro Chimes (`say` + `afplay`)
- In **Automations**, macOS defaults to native `macos` voice mode using `say` (spoken alerts) and `afplay` (6 built-in synthesized chimes: `airport`, `bell`, `alarm`, `sonar`, `retro_arcade`, `radio_beep`, or your own uploaded audio up to 3 MB).
- Native macOS voice alerts work **even when the browser tab is closed**.
- You can pick any installed macOS voice (`say -v '?'`), or switch to `browser` (Web Speech API) / `silent` in the UI.
- To install higher-quality voices: **System Settings → Accessibility → Spoken Content → System Voice → Manage Voices…**.

### 💻 One-Click Terminal Launcher (iTerm2 / Terminal.app)
- From **My PRs** and the **PR Fix Modal**, Dopamine Coding scans common workspace folders (`~/workspace`, `~/work`, `~/src`, `~/code`, `~/dev`, `~/projects`, `~/repos`, `~/git` plus `DR_REPOS_DIR`) to match local git clones by remote URL.
- On macOS, clicking **Launch in Terminal** opens **iTerm2** (preferred if `/Applications/iTerm.app` exists) or **Terminal.app** via `osascript` and runs the command in the matched repo directory.
- On first use, macOS may prompt you to allow Automation permission for Terminal/iTerm2 — approve it in **System Settings → Privacy & Security → Automation**.

### 🔄 1-Click GUI Self-Updater
- When running under `launchd`, the version badge in the bottom-right corner checks `origin` for new commits.
- Clicking **Update** runs a detached updater worker that performs `git pull --ff-only`, installs updated npm dependencies if `package.json` / `package-lock.json` changed, runs `npm run build`, and cleanly restarts `com.dopamine-coding` via `launchctl kickstart -k`.

---

## 6. Updating

- **From the GUI (recommended when using `launchd`):** click the **Update** button in the bottom-right version badge.
- **Manual CLI update:**
  ```bash
  cd ~/workspace/DopamineCodeReview
  git pull --ff-only
  npm install
  launchctl kickstart -k gui/$(id -u)/com.dopamine-coding   # if running as LaunchAgent
  ```

---

## 7. Troubleshooting

| Symptom | Cause | Fix |
| --- | --- | --- |
| `claude` or `agy` shows as unavailable in UI under `launchd` | LaunchAgent `PATH` doesn't include where the CLI is installed | Run `which claude` / `which agy`, add their parent folder to `PATH` in `com.dopamine-coding.plist` (or set `DR_CLAUDE_BIN` / `DR_AGY_BIN`), then reload the plist |
| `env: node: No such file or directory` in `stderr.log` | `launchd` doesn't load `~/.zshrc` (so `nvm`/`fnm` isn't in `PATH`) | Add the directory from `dirname $(which node)` to `PATH` in the plist and reload |
| `Missing read:org scope in gh CLI` in Review Radar | `gh` token lacks org-read scope for team listing | Run `gh auth refresh -s read:org` |
| `EADDRINUSE` on port `4317` or `5173` | Another dev instance is already running | Stop it (`lsof -ti :4317,:5173 \| xargs kill`) or change `DR_PORT` |
| Self-updater says `local repository has uncommitted changes` | Dirty working tree | Run `git status`, commit or stash local edits, then retry **Update** |
| Terminal launcher fails with AppleScript error | macOS Automation permission denied | Enable permission in **System Settings → Privacy & Security → Automation** |

---

## 8. Uninstalling

```bash
# 1. Stop and remove the LaunchAgent (if installed)
launchctl bootout gui/$(id -u) ~/Library/LaunchAgents/com.dopamine-coding.plist 2>/dev/null || true
rm -f ~/Library/LaunchAgents/com.dopamine-coding.plist

# 2. Remove logs and local data/cache (sessions, sparse checkouts, automation state)
rm -rf ~/.dopamine-coding ~/.dopamine-review

# 3. Remove the cloned repository
rm -rf ~/workspace/DopamineCodeReview
```

---

## 🔗 Related Guides

- [🏠 Main README](../README.md) — project overview, architecture, and quick start
- [🐧 Linux Installation Guide](INSTALL_LINUX.md) — Ubuntu/Debian, Fedora, Arch, `systemd --user`, and SSH forwarding
- [🤖 AI End-to-End Install Prompts](AI_INSTALL.md) — copy-paste prompts that install everything from just the repo URL
- [📚 Features, Configuration & API Reference](FEATURES_AND_API.md) — full feature tour, all environment variables, and API endpoints
