# 🤖 End-to-End AI Installation Prompts (From Repo Link Only)

> **Docs:** [🏠 README](../README.md) · [🍎 macOS Guide](INSTALL_MACOS.md) · [🐧 Linux Guide](INSTALL_LINUX.md) · **🤖 AI End-to-End Install** · [📚 Features, Config & API](FEATURES_AND_API.md)

Don't want to configure anything by hand? Paste one of the prompts below into **Claude Code**, **Antigravity (`agy`)**, **Codex**, **Cursor**, **Windsurf**, or any terminal-capable AI coding agent — **starting from an empty directory with only the repository link**.

The AI agent will detect your OS, check/install prerequisites, clone the repository, install dependencies, configure the background service (`launchd` on macOS or `systemd --user` on Linux), and verify every endpoint end-to-end.

**Repository URL:** `https://github.com/jkpawlowski96/DopamineCodeReview`

---

## 📋 Choose a Prompt

1. [Universal Auto-Detect Install (macOS & Linux — Recommended)](#1-universal-auto-detect-install-macos--linux--recommended)
2. [macOS End-to-End Install (with `launchd` background service)](#2-macos-end-to-end-install-with-launchd-background-service)
3. [Linux End-to-End Install (with `systemd --user` background service)](#3-linux-end-to-end-install-with-systemd---user-background-service)
4. [Quick Local / Demo / `fake` Mode (No AI CLI or Daemon)](#4-quick-local--demo--fake-mode-no-ai-cli-or-daemon)
5. [One-Liner CLI Commands (`claude`, `agy`, `codex`)](#5-one-liner-cli-commands-claude-agy-codex)
6. [Upgrade, Repair & Health-Check Prompt](#6-upgrade-repair--health-check-prompt)

---

## 1. Universal Auto-Detect Install (macOS & Linux — Recommended)

Works on both **macOS** and **Linux** without cloning first. Paste this into any AI coding agent:

````text
Install and set up Dopamine Coding end-to-end from this repository:
https://github.com/jkpawlowski96/DopamineCodeReview

Follow these steps carefully:
1. Detect my OS (`uname -s`), architecture, `$HOME`, user ID (`id -u`), and check installed versions/paths of `git`, `node` (must be >= 20), `npm`, `gh`, `claude`, and `agy`.
   - If Node.js 20+, `git`, or `gh` is missing, install it using the system package manager (Homebrew on macOS; apt/dnf/pacman on Linux) or guide me clearly if elevated permissions are needed.
2. Check GitHub CLI auth (`gh auth status`). If not logged in, pause and ask me to run `gh auth login` (and optionally `gh auth refresh -s read:org` for GitHub team filtering in Review Radar).
3. Choose a clean permanent directory (default `~/workspace/DopamineCodeReview`, or reuse it if already cloned), clone `https://github.com/jkpawlowski96/DopamineCodeReview.git`, and run `npm install`.
4. Read `docs/INSTALL_MACOS.md` (if macOS) or `docs/INSTALL_LINUX.md` (if Linux) in the cloned repo and follow the exact background service instructions:
   - On macOS: stop any process on ports 4317/5173, create `~/.dopamine-coding/logs`, create & `plutil -lint` `~/Library/LaunchAgents/com.dopamine-coding.plist` with full `PATH` (including `node`, `npm`, `gh`, `claude`, `agy` directories), and load it with `launchctl bootstrap gui/<uid>`.
   - On Linux: stop any process on ports 4317/5173, create `~/.config/systemd/user/dopamine-coding.service` with full `PATH` (including `node`, `npm`, `gh`, `claude`, `agy` directories), run `systemctl --user daemon-reload && systemctl --user enable --now dopamine-coding.service`, and enable linger (`loginctl enable-linger $USER`) if supported.
   - If neither `claude` nor `agy` is installed yet, start with `npm run dev:fake` (or ask me if I want `fake` mode until I install an AI CLI).
5. Run end-to-end verification:
   - Service is running cleanly with no errors in logs
   - `curl -s http://127.0.0.1:4317/api/health` returns `{"ok":true,...}`
   - `curl -s http://127.0.0.1:4317/api/providers` shows detected AI CLI providers
   - `curl -s http://localhost:5173/api/version` returns current git commit (and `managedService: "com.dopamine-coding"` on macOS)
   - `curl -sI http://localhost:5173/` returns HTTP 200
6. Print a concise summary with the URL (`http://localhost:5173`), detected AI engine(s), clone path, and everyday start/stop/restart/logs commands for my OS.
````

---

## 2. macOS End-to-End Install (with `launchd` background service)

Paste this into **Claude Code**, **Antigravity (`agy`)**, or **Cursor** on macOS (no prior clone needed):

````text
Install Dopamine Coding end-to-end on macOS as a persistent LaunchAgent (`com.dopamine-coding`) from:
https://github.com/jkpawlowski96/DopamineCodeReview

Do the following:
1. Check `git`, `node` (>= 20), `npm`, `gh`, `claude`, and `agy`. Install missing `node`, `git`, or `gh` via Homebrew if needed. Verify `gh auth status` (if unauthenticated, tell me to run `gh auth login` and optionally `gh auth refresh -s read:org`).
2. Clone `https://github.com/jkpawlowski96/DopamineCodeReview.git` into `~/workspace/DopamineCodeReview` (or pull latest if already present) and run `npm install`.
3. Stop any existing process listening on ports 4317 or 5173.
4. Detect exact absolute paths for `npm`, `node`, `gh`, `claude`, `agy`, `$HOME`, `id -u`, and the repo root.
5. Create `~/.dopamine-coding/logs` and `~/Library/LaunchAgents/com.dopamine-coding.plist`:
   - `Label`: `com.dopamine-coding`
   - `WorkingDirectory`: absolute repo path
   - `ProgramArguments`: `[<path-to-npm>, "run", "dev"]`
   - `EnvironmentVariables`: `HOME` set to `$HOME`, and `PATH` containing the directories of `node`, `npm`, `gh`, `claude`, `agy` plus `~/.local/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin`
   - `RunAtLoad`: `true`, `KeepAlive`: `true`
   - `StandardOutPath`: `~/.dopamine-coding/logs/stdout.log`
   - `StandardErrorPath`: `~/.dopamine-coding/logs/stderr.log`
6. Validate with `plutil -lint`, unload any prior `com.dopamine-coding` / `com.dopamine-review`, and load via `launchctl bootstrap gui/<uid> ~/Library/LaunchAgents/com.dopamine-coding.plist`.
7. Verify:
   - `launchctl print gui/<uid>/com.dopamine-coding` shows `state = running`
   - `http://127.0.0.1:4317/api/health` returns `{"ok":true,...}`
   - `http://localhost:5173/api/version` returns current git SHA & `"managedService":"com.dopamine-coding"`
   - `http://localhost:5173/` returns HTTP 200 and `stderr.log` has no errors
8. Report the final status, URL (`http://localhost:5173`), and restart/stop/logs commands.
````

---

## 3. Linux End-to-End Install (with `systemd --user` background service)

Paste this into **Claude Code**, **Antigravity (`agy`)**, **Codex**, or **Cursor** on Linux (no prior clone needed):

````text
Install Dopamine Coding end-to-end on Linux as a persistent `systemd --user` service (`dopamine-coding.service`) from:
https://github.com/jkpawlowski96/DopamineCodeReview

Do the following:
1. Detect my Linux distro and check `git`, `node` (>= 20), `npm`, `gh`, `claude`, and `agy`. Install missing `git`, Node.js 20+, or `gh` (using the instructions in `docs/INSTALL_LINUX.md` once cloned, or standard distro packages).
2. Verify `gh auth status` (if unauthenticated, pause and tell me to run `gh auth login`, `gh auth setup-git`, and optionally `gh auth refresh -s read:org`).
3. Clone `https://github.com/jkpawlowski96/DopamineCodeReview.git` into `~/workspace/DopamineCodeReview` (or pull latest if already present) and run `npm install`.
4. Stop any process listening on ports 4317 or 5173.
5. Detect exact absolute paths for `npm`, `node` directory, `gh`, `claude`, `agy`, and the repo root.
6. Create `~/.config/systemd/user/dopamine-coding.service` with:
   - `WorkingDirectory=<repo-path>`
   - `ExecStart=<npm-path> run dev`
   - `Restart=always`, `RestartSec=3`
   - `Environment=HOME=%h` and `Environment=PATH=<node-dir>:%h/.local/bin:/usr/local/bin:/usr/bin:/bin` (include dirs of `gh`, `claude`, `agy` if outside standard paths)
7. Run `systemctl --user daemon-reload` and `systemctl --user enable --now dopamine-coding.service`, and attempt `loginctl enable-linger "$USER"` (if no systemd user bus is available, fall back to a detached `tmux` session and let me know).
8. Verify:
   - `systemctl --user is-active dopamine-coding.service` is `active`
   - `http://127.0.0.1:4317/api/health` returns `{"ok":true,...}`
   - `http://127.0.0.1:4317/api/providers` lists detected AI engines
   - `http://localhost:5173/api/version` returns current git SHA
   - `http://localhost:5173/` returns HTTP 200
9. Report the final status, URL (`http://localhost:5173`), SSH tunnel command if this is a remote host (`ssh -N -L 5173:127.0.0.1:5173 -L 4317:127.0.0.1:4317 <user>@<host>`), and restart/stop/logs commands.
````

---

## 4. Quick Local / Demo / `fake` Mode (No AI CLI or Daemon)

Want to try Dopamine Coding locally in 60 seconds without installing `claude`/`agy` or background services?

````text
Clone https://github.com/jkpawlowski96/DopamineCodeReview.git into ~/workspace/DopamineCodeReview, verify Node.js 20+ and npm are installed, run `npm install` and `npm test`, then start it in fake mode (`npm run dev:fake`) and confirm that http://127.0.0.1:4317/api/health and http://localhost:5173/ respond successfully. Give me the link to open in my browser.
````

---

## 5. One-Liner CLI Commands (`claude`, `agy`, `codex`)

If you already have an AI CLI installed on macOS or Linux, you can trigger an end-to-end install directly from a single terminal command:

### Claude Code (`claude`)

```bash
claude "Install and set up Dopamine Coding end-to-end from https://github.com/jkpawlowski96/DopamineCodeReview by reading its docs/AI_INSTALL.md and following the Universal Auto-Detect Install steps for my OS, then verify http://127.0.0.1:4317/api/health and http://localhost:5173/."
```

### Antigravity CLI (`agy`)

```bash
agy "Install and set up Dopamine Coding end-to-end from https://github.com/jkpawlowski96/DopamineCodeReview by reading its docs/AI_INSTALL.md and following the Universal Auto-Detect Install steps for my OS, then verify http://127.0.0.1:4317/api/health and http://localhost:5173/."
```

### OpenAI Codex CLI (`codex`)

```bash
codex "Install and set up Dopamine Coding end-to-end from https://github.com/jkpawlowski96/DopamineCodeReview by reading its docs/AI_INSTALL.md and following the Universal Auto-Detect Install steps for my OS, then verify http://127.0.0.1:4317/api/health and http://localhost:5173/."
```

---

## 6. Upgrade, Repair & Health-Check Prompt

Already installed Dopamine Coding and want an AI agent to pull the latest version, fix a broken service/PATH, or verify everything?

````text
Inspect my local Dopamine Coding installation (from https://github.com/jkpawlowski96/DopamineCodeReview):
1. Locate the cloned repository and check `git status` and `git log -1`.
2. If the working tree is clean, run `git pull --ff-only`, `npm install`, and `npm test`.
3. Check `gh auth status` (including whether `read:org` scope is present for Review Radar teams) and check `claude` / `agy` CLI availability.
4. Check the background service (`com.dopamine-coding` LaunchAgent on macOS or `dopamine-coding.service` on Linux), verify its `PATH` contains `node`, `npm`, `gh`, `claude`, and `agy`, and restart it cleanly.
5. Verify `/api/health`, `/api/providers`, `/api/version`, and `http://localhost:5173/` and report any issues found or fixed.
````

---

## 🔗 Related Guides

- [🏠 Main README](../README.md) — project overview, architecture, and quick start
- [🍎 macOS Installation Guide](INSTALL_MACOS.md) — detailed manual macOS setup, `launchd`, voice alerts, and troubleshooting
- [🐧 Linux Installation Guide](INSTALL_LINUX.md) — detailed manual Linux setup, `systemd --user`, SSH tunneling, and troubleshooting
- [📚 Features, Configuration & API Reference](FEATURES_AND_API.md) — all workspace boards, environment variables, and API endpoints
