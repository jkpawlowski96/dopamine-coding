# Claude Code Instructions — Dopamine Coding

Follow all repository rules defined in `AGENTS.md`:

- **Changelog & Version Bump Rule:** After implementing any meaningful change in this repo (and before committing/finishing), always ask the user if they want to bump the version (**patch**, **minor**, **major**, or **skip**). When confirmed, always:
  1. Sync `"version"` across `package.json`, `shared/package.json`, `server/package.json`, and `web/package.json`.
  2. Prepend a localized entry (`en`, `pl`, `es`) describing changes since the previous release to `changelog.json` and mirror it in `CHANGELOG.md`.
  3. Rebuild the interactive demo app (`npm run build:demo && touch demo/.nojekyll`, keeping English defaults).
  4. Update `README.md` / `docs/*.md` descriptions and re-render fresh UI screenshots (`docs/assets/screenshots/`) and any affected graphics (`docs/assets/`).
