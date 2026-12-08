# 🐧 Installing & Running Dopamine Coding on Linux

> **Docs:** [🏠 README](../README.md) · [🍎 macOS Guide](INSTALL_MACOS.md) · **🐧 Linux Guide** · [🤖 AI End-to-End Install](AI_INSTALL.md) · [📚 Features, Config & API](FEATURES_AND_API.md)

Complete guide for installing **Dopamine Coding** on Linux (Ubuntu/Debian, Fedora/RHEL, Arch, WSL2, or remote dev boxes), configuring GitHub & AI CLIs, and running it permanently in the background with **`systemd --user`**.

> **Want an AI agent to do all of this for you?** Jump to the [Linux End-to-End AI Install Prompt](AI_INSTALL.md#3-linux-end-to-end-install-with-systemd---user-background-service) — just paste it with the repo URL.

---

## 📋 Table of Contents

- [1. Prerequisites](#1-prerequisites)
- [2. Clone & Install](#2-clone--install)
- [3. First Run & Verification](#3-first-run--verification)
- [4. Run in the Background (`systemd --user`)](#4-run-in-the-background-systemd---user)
- [5. Remote / Headless Linux Server (SSH Tunnel)](#5-remote--headless-linux-server-ssh-tunnel)
- [6. Linux Platform Notes (Voice, Terminal, Self-Updater)](#6-linux-platform-notes-voice-terminal-self-updater)
- [7. Updating](#7-updating)
- [8. Troubleshooting](#8-troubleshooting)
- [9. Uninstalling](#9-uninstalling)

---

## 1. Prerequisites

| Tool | Required? | Purpose | Minimum / Notes |
| --- | --- | --- | --- |
| **Node.js & npm** | **Required** | Runs API server (Fastify) & web UI (Vite) | **Node.js 20+** |
| **Git** | **Required** | Cloning, sparse worktrees, self-updater | `git` 2.25+ (for `--cone` sparse-checkout) |
| **GitHub CLI (`gh`)** | **Required** (for real GitHub PRs) | PR diffs, My PRs, Review Radar, Watchlist, publishing comments | Authenticated via `gh auth login` |
| **Claude CLI (`claude`)** and/or **Antigravity CLI (`agy`)** | Required for real AI *(optional for `fake` mode)* | AI PR mapping, reels, briefings, PR status checks, automations | At least one authenticated in terminal |

### Install prerequisites by distribution

#### Ubuntu / Debian

```bash
# Base tools
sudo apt-get update
sudo apt-get install -y curl git ca-certificates gnupg

# Node.js 22 LTS (NodeSource) — or use nvm (https://github.com/nvm-sh/nvm)
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs

# Official GitHub CLI (gh)
sudo mkdir -p -m 755 /etc/apt/keyrings
curl -fsSL https://cli.github.com/packages/githubcli-archive-keyring.gpg | sudo tee /etc/apt/keyrings/githubcli-archive-keyring.gpg >/dev/null
sudo chmod go+r /etc/apt/keyrings/githubcli-archive-keyring.gpg
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/githubcli-archive-keyring.gpg] https://cli.github.com/packages stable main" | sudo tee /etc/apt/sources.list.d/github-cli.list >/dev/null
sudo apt-get update
sudo apt-get install -y gh
```

#### Fedora / RHEL / Rocky

```bash
sudo dnf install -y git curl nodejs npm gh
```

*(If your distro ships Node.js < 20, install Node 20/22 via `nvm` or `dnf module`.)*

#### Arch Linux / Manjaro

```bash
sudo pacman -Syu --needed git curl nodejs npm github-cli
```

### Verify versions

```bash
node -v   # v20.x or newer
npm -v
git --version
gh --version
```

### Authenticate GitHub CLI (`gh`)

```bash
gh auth login
```

**Optional (recommended for GitHub Team filtering in Review Radar):** grant `read:org` so Dopamine Coding can list your GitHub teams:

```bash
gh auth refresh -s read:org
```

Verify authentication:

```bash
gh auth status
```

> **Important for background `git fetch` / GUI self-update:** configure `gh auth setup-git` (for HTTPS remotes) or have an SSH key available without interactive passphrase prompt, because background `git fetch` runs with `GIT_TERMINAL_PROMPT=0`.

### Install & sign in to at least one AI CLI (for real AI mode)

- **Claude Code (`claude`):** follow [claude.com/claude-code](https://claude.com/claude-code) and verify with `claude --version`.
- **Antigravity CLI (`agy`):** follow [antigravity.google](https://antigravity.google) and verify with `agy --version`.

> **Tip:** Both binaries are auto-detected in `~/.local/bin` or `PATH`. You can also set `DR_CLAUDE_BIN` / `DR_AGY_BIN` explicitly (see [Configuration](FEATURES_AND_API.md#2-configuration-environment-variables)).

---

## 2. Clone & Install

Choose a permanent folder (for example `~/workspace/DopamineCodeReview`):

```bash
mkdir -p ~/workspace
cd ~/workspace

# HTTPS (works seamlessly with `gh auth setup-git`)
git clone https://github.com/jkpawlowski96/DopamineCodeReview.git

# Or SSH
# git clone git@github.com:jkpawlowski96/DopamineCodeReview.git

cd DopamineCodeReview
npm install
```

Optional sanity check (runs server unit tests):

```bash
npm test
```

---

## 3. First Run & Verification

Start in **real AI mode** (auto-detects `claude` or `agy`):

```bash
npm run dev
```

Or test the entire UI **without any AI CLI** using the built-in fake engine:

```bash
npm run dev:fake
```

Verify in another terminal or browser:
- **Web UI:** [http://localhost:5173](http://localhost:5173)
- **API Health:** `curl -s http://127.0.0.1:4317/api/health` -> `{"ok":true,"engine":"claude-cli"}` (or `agy-cli` / `fake`)
- **Providers:** `curl -s http://127.0.0.1:4317/api/providers`

Press `Ctrl+C` to stop the foreground server before setting up `systemd --user`.

---

## 4. Run in the Background (`systemd --user`)

Using a **`systemd --user`** service runs Dopamine Coding persistently without root privileges, captures logs in `journald`, and automatically restarts on failure.

### Step 1: Collect your local paths

```bash
echo "USER:  $(whoami)"
echo "HOME:  $HOME"
echo "REPO:  $(pwd)"
echo "NPM:   $(which npm)"
echo "NODE_DIR: $(dirname "$(which node)")"
echo "GH:    $(which gh)"
echo "CLAUDE:$(which claude 2>/dev/null || echo 'not installed')"
echo "AGY:   $(which agy 2>/dev/null || echo 'not installed')"
```

Make sure ports `4317` and `5173` are free:

```bash
ss -ltnp | grep -E ':(4317|5173)\b' || true
```

### Step 2: Create the user unit file

```bash
mkdir -p ~/.config/systemd/user
```

Create `~/.config/systemd/user/dopamine-coding.service` (replace `<REPO_PATH>`, `<NPM_PATH>`, and `<NODE_DIR>` — e.g., `/usr/bin` or `%h/.nvm/versions/node/v22.x.x/bin`):

```ini
[Unit]
Description=Dopamine Coding (local AI code review & PR hub)
After=network-online.target

[Service]
Type=simple
WorkingDirectory=<REPO_PATH>
ExecStart=<NPM_PATH> run dev
Restart=always
RestartSec=3
Environment=HOME=%h
Environment=PATH=<NODE_DIR>:%h/.local/bin:/usr/local/bin:/usr/bin:/bin

[Install]
WantedBy=default.target
```

> **Tip:** Add any optional env vars via additional `Environment=` lines, for example:
> `Environment=DR_LANG=Polish` or `Environment=DR_REPOS_DIR=%h/workspace:%h/src`.

### Step 3: Enable, start, and verify

```bash
systemctl --user daemon-reload
systemctl --user enable --now dopamine-coding.service

# Optional: keep the service running even after you log out (recommended on servers/workstations)
loginctl enable-linger "$USER"
```

Wait ~3 seconds, then verify:

```bash
systemctl --user status dopamine-coding.service --no-pager
curl -s http://127.0.0.1:4317/api/health
curl -s http://localhost:5173/api/version
```

### Everyday `systemd --user` commands

| Action | Command |
| --- | --- |
| **Live logs** | `journalctl --user -u dopamine-coding -f` |
| **Recent logs (last 100 lines)** | `journalctl --user -u dopamine-coding -n 100 --no-pager` |
| **Service status** | `systemctl --user status dopamine-coding` |
| **Restart** | `systemctl --user restart dopamine-coding` |
| **Stop** | `systemctl --user stop dopamine-coding` |
| **Disable autostart** | `systemctl --user disable --now dopamine-coding` |

> **No `systemd --user` (e.g., containers or minimal WSL2)?** You can run Dopamine Coding inside `tmux`:
> ```bash
> tmux new-session -d -s dopamine-coding "cd ~/workspace/DopamineCodeReview && npm run dev"
> ```

---

## 5. Remote / Headless Linux Server (SSH Tunnel)

For security, Dopamine Coding binds strictly to **`127.0.0.1`** (local-first). If you install it on a remote Linux workstation, cloud VM, or devbox, forward ports `5173` and `4317` over SSH from your local machine:

```bash
ssh -N -L 5173:127.0.0.1:5173 -L 4317:127.0.0.1:4317 user@your-linux-host
```

Then open **http://localhost:5173** in your local browser — everything works seamlessly, including live SSE streams and Browser Web Speech alerts.

---

## 6. Linux Platform Notes (Voice, Terminal, Self-Updater)

| Capability | Behavior on Linux |
| --- | --- |
| **Core Review Reels, AI Hub, PR Boards, Automations** | **100% supported** — identical to macOS. |
| **Voice Alerts & Intro Chimes** | Automatically uses **Browser Web Speech API** (`browser` mode) + Web Audio API for the 6 built-in intro chimes & custom audio uploads. Keep the Dopamine Coding tab open to hear spoken alerts. *(If your browser reports no TTS voices on Linux, install `speech-dispatcher` and `espeak-ng`, e.g. `sudo apt install speech-dispatcher espeak-ng`, then restart your browser.)* |
| **Local Repo Discovery & PR Fix Modal** | Scans `~/workspace`, `~/work`, `~/src`, `~/code`, `~/dev`, `~/projects`, `~/repos`, `~/git` + `DR_REPOS_DIR` just like macOS. Native `osascript` terminal spawning is macOS-only, so on Linux copy-paste the generated fix command into your terminal. |
| **1-Click GUI Self-Updater** | Clicking **Update** in the bottom-right version badge runs `git pull --ff-only`, installs updated npm deps if needed, and runs `npm run build`. In `npm run dev` mode, `tsx watch` reloads changed server files automatically; for a clean full restart after major updates, run `systemctl --user restart dopamine-coding`. |

---

## 7. Updating

- **From the GUI:** click **Update** in the bottom-right version badge (then optionally run `systemctl --user restart dopamine-coding`).
- **Manual CLI update:**
  ```bash
  cd ~/workspace/DopamineCodeReview
  git pull --ff-only
  npm install
  systemctl --user restart dopamine-coding   # if running as systemd --user service
  ```

---

## 8. Troubleshooting

| Symptom | Cause | Fix |
| --- | --- | --- |
| `ENOSPC: System limit for number of file watchers reached` | Linux default `inotify` watch limit is too low for `tsx watch` / Vite | Increase it: `echo fs.inotify.max_user_watches=524288 \| sudo tee -a /etc/sysctl.conf && sudo sysctl -p` |
| `claude` or `agy` not detected under `systemd --user` | Service `PATH` misses `~/.local/bin` or `nvm`/`fnm` bin dir | Check `which claude` / `which agy`, add their directory to `Environment=PATH=...` (or set `DR_CLAUDE_BIN` / `DR_AGY_BIN`), then `systemctl --user daemon-reload && systemctl --user restart dopamine-coding` |
| `Missing read:org scope in gh CLI` in Review Radar | `gh` token lacks org-read scope | Run `gh auth refresh -s read:org` |
| `git fetch` fails in background updater | Git prompts for credentials with `GIT_TERMINAL_PROMPT=0` | Run `gh auth setup-git` (HTTPS) or configure passwordless SSH agent / deploy key |
| `systemctl --user` says `Failed to connect to bus` | No user D-Bus session (common in Docker or `su` shells) | Use a normal login shell (`ssh user@host`), export `XDG_RUNTIME_DIR=/run/user/$(id -u)`, or run via `tmux` |
| `EADDRINUSE` on port `4317` or `5173` | Another instance is already running | Stop it (`fuser -k 4317/tcp 5173/tcp`) or set `DR_PORT` |
| No speech audio in browser alerts | Linux desktop lacks speech backend | Install `speech-dispatcher` + `espeak-ng` and restart Chromium/Firefox |

---

## 9. Uninstalling

```bash
# 1. Stop and remove systemd --user unit (if installed)
systemctl --user disable --now dopamine-coding.service 2>/dev/null || true
rm -f ~/.config/systemd/user/dopamine-coding.service
systemctl --user daemon-reload

# 2. Remove local data/cache (sessions, sparse checkouts, automation state)
rm -rf ~/.dopamine-review ~/.dopamine-coding

# 3. Remove the cloned repository
rm -rf ~/workspace/DopamineCodeReview
```

---

## 🔗 Related Guides

- [🏠 Main README](../README.md) — project overview, architecture, and quick start
- [🍎 macOS Installation Guide](INSTALL_MACOS.md) — Homebrew, `launchd` LaunchAgent, native `say` voice, and iTerm2/Terminal launcher
- [🤖 AI End-to-End Install Prompts](AI_INSTALL.md) — copy-paste prompts that install everything from just the repo URL
- [📚 Features, Configuration & API Reference](FEATURES_AND_API.md) — full feature tour, all environment variables, and API endpoints
