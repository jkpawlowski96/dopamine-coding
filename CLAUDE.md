# Claude Code Instructions — Dopamine Coding

Follow all repository rules defined in `AGENTS.md`:

- **Changelog & Version Bump Rule:** After implementing any meaningful change in this repo (and before committing/finishing), always ask the user if they want to bump the version (**patch**, **minor**, **major**, or **skip**). When confirmed, sync `"version"` across `package.json`, `shared/package.json`, `server/package.json`, and `web/package.json`, prepend a localized entry (`en`, `pl`, `es`) describing changes since the previous release to `changelog.json`, mirror it in `CHANGELOG.md`, and rebuild `demo/` (`npm run build:demo && touch demo/.nojekyll`).
