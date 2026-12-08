---
trigger: always_on
description: Always ask the user whether to bump the version (patch/minor/major) and update the multilingual changelog, demo app, README/docs, and screenshots after code or feature changes.
---

# Changelog & Version Bump Rule

After implementing any meaningful code, UI, API, or documentation change in this repository (before committing or wrapping up), **always ask the user** whether they want to bump the version and add a new changelog entry:

1. Ask clearly: **Patch (`x.y.Z`)**, **Minor (`x.Y.0`)**, **Major (`X.0.0`)**, or **Skip** — briefly suggesting the most appropriate bump level based on the change.
2. If the user chooses a bump, **always perform all of the following**:
   - Sync `"version"` across `package.json`, `shared/package.json`, `server/package.json`, and `web/package.json`.
   - Prepend the new release entry to `changelog.json` (and update `"latest"`), describing what changed since the previous version in **all 3 supported languages (`en`, `pl`, `es`)**: `title`, `summary`, and `highlights`.
   - Mirror the new release at the top of `CHANGELOG.md`.
   - **Re-render / rebuild the interactive demo app (`demo/`)**: run `npm run build:demo && touch demo/.nojekyll` (keeping English default UI & voice) so GitHub Pages always matches the new version and changelog.
   - **Update Markdown docs, README descriptions, and graphics/screenshots**: update `README.md` and relevant `docs/*.md` files, and re-render fresh UI screenshots in `docs/assets/screenshots/` (e.g., via Playwright against the rebuilt `demo/`) as well as any affected graphics/SVGs in `docs/assets/`.
