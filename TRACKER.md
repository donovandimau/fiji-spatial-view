## 17 December 2026 · Codex · PR 4 · Windows coverage

In progress. Exercise the 24 remaining skips on the existing draft branch.

## 17 December 2026 · Codex · PR 4 · Repair Windows test paths and run the full Vue suite in batches

Support directory junctions for the run-switch fixture, normalize repository paths and TypeScript declaration checks, cache the camera import graph, translate the sky panel close label and test feed timing with a controlled clock. Use four workers in Windows batches and preserve both serial allocation probes.

All 19 previously failing tests passed by name. Full Windows npm test covered 1,526 files with 17,807 passes, 24 existing skips, no cancellations and no failures. Both allocation probes and the Vite production build passed. Vite reported large chunks. The Fiji app and unrelated feature branches were left unchanged.

## 17 December 2026 · Codex · Dependency repairs

Updates affected dependency resolutions and happy-dom. Restricts editorconfig and glob overrides to js-beautify. Leaves the Fiji-specific code separate.

Zero npm audit findings. Clean install and production build passed. Vue mount, DOM registration, browser DOMPurify, formatting dependencies, translation, Vite and loopback WebSocket checks passed. Windows suite with the repository Vue loader in batches across 1,526 files had 17,788 passes, 19 failures and 24 skips. Failures included symlink permissions, path separators, renderer contract checks and an untranslated Close label. Both allocation probes passed. No test or feature changes. Recheck after merge.

# Fiji Spatial View
