## 18 December 2026 · Codex · Fiji flight feed recovery

Recovered six commits after PR 1 into the Fiji localization branch. Kept the Merchant journal and updated toolchain. Fixed the trial coverage label, rejected unsafe provider redirects and future timestamps, and kept credentials out of provider error logs.

All 13 Node tests passed. Simulated simultaneous clients, stale data, retry limits and recovery. Checked the built globe in Chrome at 390 and 1440 pixels using mock responses. No live feed, account, hosting or provider configuration changes.

## 17 December 2026 · Codex · Dependency repairs

Refreshes Wrangler, Miniflare and ws on fiji-localization only. No feature or branch changes.

Zero npm audit findings. Clean install and all five branch tests passed. App and Worker TypeScript checks passed. Production build passed. Recheck after merge.

# Fiji Spatial View

## 13 December 2026 · Codex · Ops 2734 · Dimau Merchant

A fixed destination opens the Fiji Spatial View journal without sending coordinates, layers or other data. This source change targets only fiji-localization. The Ops continuity record references older work and cannot currently be resumed.
