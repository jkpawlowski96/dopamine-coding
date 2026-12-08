# Repository Rules — Dopamine Coding

## Changelog & Version Bump Rule (Always Ask After Changes)

Whenever you implement new features, bug fixes, UI updates, or notable changes in this repository (and before committing or finishing the change), **always ask the user if they want to bump the version and update the changelog**:

- Offer clear options:
  - **Patch (`x.y.Z`)** — bug fixes, small polish, docs/config tweaks
  - **Minor (`x.Y.0`)** — new features, UX improvements, new endpoints/boards
  - **Major (`X.0.0`)** — breaking changes or major architectural milestones
  - **Skip** — keep the current version without adding a changelog entry
- When the user confirms a version bump:
  1. Update `"version"` in all 4 manifests so they stay in sync:
     - `package.json`
     - `shared/package.json`
     - `server/package.json`
     - `web/package.json`
  2. Prepend a new release entry to `changelog.json` (and update `"latest"`), writing clear, concise descriptions of **what changed since the previous version** in **all 3 supported languages (`en`, `pl`, `es`)**: `title`, `summary`, and `highlights`.
  3. Add the matching release section at the top of `CHANGELOG.md`.
  4. If the interactive demo is affected, rebuild `demo/` (`npm run build:demo && touch demo/.nojekyll`) so the live GitHub Pages demo reflects the new version and changelog.
