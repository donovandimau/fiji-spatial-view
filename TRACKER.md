## 18 December 2026 · Codex · PR 4 review

Keep the first failing test exit code, require the expected serial files and
benchmarks, and isolate Blender, live feed and performance flags. Preserve
the Windows profile cache restriction and check nested and redirected
directories. Use Node�s main module flag so linked checkouts run the suite.
The localization and feature branches stay separate.

The renderer checks now run on Windows. Updated ownership declarations
for the existing Sky View, weather balloon and eclipse modules. All 156
package groups passed. The complete run covered 17,834 tests with zero
skips and two timing failures. All 42 geographic import tests and all
eight benchmarks passed in focused reruns at unchanged limits. Both
allocation probes passed, as did the build and all 15 Street Level steps.

## 17 December 2026 · Codex · PR 4 · Windows coverage

Run `npm run test:complete` on Node 24 or 26 with Git Bash, Blender 5.2+ and internet access. Ordinary `npm test` keeps the live services, Blender and timing gates opt-in. The complete run isolates benchmarks, exercises real Blender and OpenUSD, and checks both live ocean feeds. Windows fixtures now use Git Bash, junctions, a named pipe and a controlled partial write. The renderer batches density updates, reuses unchanged ranks and paints the map in smaller loops.

The initial full run executed 17,831 tests with zero skips and one wildlife timing failure. After the rendering fixes, all eight benchmarks passed together with a 64 MiB Node semi-space limit for the Windows timing group only. The timing thresholds and separate allocation gates are unchanged. Together the full run and focused reruns cover all 17,831 tests, including all 24 prior skips by name. Timing is sensitive to load. The final wildlife and test-runner check passed 236 tests. Both allocation probes passed. Twelve map textures were byte-identical to the previous draft. The production build passed with a large-chunk warning.

## 17 December 2026 · Codex · PR 4 · Repair Windows test paths and run the full Vue suite in batches

Support directory junctions for the run-switch fixture, normalize repository paths and TypeScript declaration checks, cache the camera import graph, translate the sky panel close label and test feed timing with a controlled clock. Use four workers in Windows batches and preserve both serial allocation probes.

All 19 previously failing tests passed by name. Full Windows npm test covered 1,526 files with 17,807 passes, 24 existing skips, no cancellations and no failures. Both allocation probes and the Vite production build passed. Vite reported large chunks. The Fiji app and unrelated feature branches were left unchanged.

## 17 December 2026 · Codex · Dependency repairs

Updates affected dependency resolutions and happy-dom. Restricts editorconfig and glob overrides to js-beautify. Leaves the Fiji-specific code separate.

Zero npm audit findings. Clean install and production build passed. Vue mount, DOM registration, browser DOMPurify, formatting dependencies, translation, Vite and loopback WebSocket checks passed. Windows suite with the repository Vue loader in batches across 1,526 files had 17,788 passes, 19 failures and 24 skips. Failures included symlink permissions, path separators, renderer contract checks and an untranslated Close label. Both allocation probes passed. No test or feature changes. Recheck after merge.

# Fiji Spatial View
