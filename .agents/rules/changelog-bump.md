---
trigger: always_on
description: Always ask the user whether to bump the version (patch/minor/major) and update the multilingual changelog after code or feature changes.
---

# Changelog & Version Bump Rule

After implementing any meaningful code, UI, API, or documentation change in this repository (before committing or wrapping up), **always ask the user** whether they want to bump the version and add a new changelog entry:

1. Ask clearly: **Patch (`x.y.Z`)**, **Minor (`x.Y.0`)**, **Major (`X.0.0`)**, or **Skip** — briefly suggesting the most appropriate bump level based on the change.
2. If the user chooses a bump:
   - Sync `"version"` across `package.json`, `shared/package.json`, `server/package.json`, and `web/package.json`.
   - Prepend the new release entry to `changelog.json` (and update `"latest"`), describing what changed since the previous version in **all 3 supported languages (`en`, `pl`, `es`)**: `title`, `summary`, and `highlights`.
   - Mirror the new release at the top of `CHANGELOG.md`.
   - Rebuild `demo/` (`npm run build:demo && touch demo/.nojekyll`) when UI or changelog entries change so GitHub Pages stays in sync.
