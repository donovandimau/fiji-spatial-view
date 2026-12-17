## 17 December 2026 · Codex · codex/spatial-fork-dependencies-1712

In progress. Repair the existing test failures on Windows and rerun the full suite.

## 17 December 2026 · Codex · Dependency repairs

Updates affected dependency resolutions and happy-dom. Restricts editorconfig and glob overrides to js-beautify. Leaves the Fiji-specific code separate.

Zero npm audit findings. Clean install and production build passed. Vue mount, DOM registration, browser DOMPurify, formatting dependencies, translation, Vite and loopback WebSocket checks passed. Windows suite with the repository Vue loader in batches across 1,526 files had 17,788 passes, 19 failures and 24 skips. Failures included symlink permissions, path separators, renderer contract checks and an untranslated Close label. Both allocation probes passed. No test or feature changes. Recheck after merge.

# Fiji Spatial View
