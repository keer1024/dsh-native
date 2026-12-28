# Changelog

All notable changes to `dsh-rust-exec` (the DSH Host plugin) and its `dsh-rust-worker` sidecar.

## 1.8.1 — 2026-12-28

DSH 0.4.0-rc.1 is the current desktop runtime. The plugin's 1.8.0 peer ranges only covered
0.1/0.2/0.3 rc lines, so the host compatibility gate reported `incompatible-version` before the
bundle could load. The slot contract used by the client tab is unchanged in 0.4.0-rc.1
(`plugins.tab` is still the root list slot; `settings.plugins.tab` remains a harmless legacy
registration behind `ctx.slots.inject`).

### Fixed — loads on DSH 0.4.0-rc.1
- `package.json`: both `@deepseek-ai/dsh-client-locale` and `@deepseek-ai/dsh-client-ui-slots` peers
  gained `|| ^0.4.0-rc.1`.
- Added `tools/host_compat_test.mjs`, which runs the host's own
  `evaluatePluginCompatibility` against the installed desktop runtime. It failed on the old peer
  ranges and passes once both peers include `^0.4.0-rc.1`.

### Verified
- `node tools/host_compat_test.mjs`: `compatible: dsh-rust-exec@1.8.0 with dsh 0.4.0-rc.1`.
- Real host `plugin_manager list_bundles`: `dsh-rust-exec` 1.8.0 is enabled and has no `error`.
- Regression: monitor/panel/projection render tests, `check_client_identity` (20/20),
  `tool_switch_test`, `harness` (failures: 0) and `mount` (ready, routes=8) all pass.

### Release
- GitHub Release tarball only (no npm publish); version bumped to 1.8.1 for the market entry.

## 1.8.0 — 2026-12-14

DSH 0.3.0-rc.1 refuses to load 1.7.8 outright: `plugin_manager` reports
`incompatible-version` because both client peers stopped at `^0.2.1-rc.1`. Relaxing the range alone
was not enough — 0.3.0 also **removed** the `settings.plugins.tab` slot this plugin registered into,
so the settings page would have stayed empty even after the bundle loaded.

### Fixed — loads and shows its tab on 0.3.0
- `package.json`: both `@deepseek-ai/dsh-client-locale` and `@deepseek-ai/dsh-client-ui-slots` peers
  gained `|| ^0.3.0-rc.1`. Per `dsh-app-boot/src/plugin-compatibility.ts`, an unsatisfied
  `@deepseek-ai/dsh*` peer is what produces `incompatible-version`, so this is the gate.
- `client.js`: the settings tab now registers on **both** slot names — `plugins.tab` (the root-level
  list slot 0.3.0 ships, `id: 'dsh-rust-exec'`, `order: 20`, lazy `label`) and the old
  `settings.plugins.tab`. `ctx.slots.inject(name, cb)` only runs `cb` when the slot exists, so each
  host sees exactly one tab; neither registration needs the other's props.
- `RustExecPanel` still takes no props, so the owner-props contract of the new slot
  (`install` / `update` / `openPackage`) is not something this tab has to implement.

### Tests
- `tools/monitor_render_test.mjs`: new block filters registrations by `options.id === 'dsh-rust-exec'`
  and asserts the tab appears under **both** names with `order === 20` and a function `label`, and
  that `plugins.tab` is in the additive list names. Red before the change
  (`FAIL tab registered on plugins.tab (dsh 0.3.0+)`), green after.

### Verified on the real host
- `plugin_manager list_bundles`: `dsh-rust-exec` reports `version: "1.8.0"` with no `error` and no
  `requirements` field (was `incompatible-version` on 1.7.8); `set_bundle enabled:true` answers
  `application: "applied"`.
- `rust_health`: worker came up, host `restarts 0`, `http routes: 8 mounted`.
- Regression: `monitor_render_test` / `projection_render_test` ALL PASS, `panel_render_test` ALL
  CHECKS PASSED.

## 1.7.8 — 2026-11-05

1.7.7 shipped the per-tool switches, and the report came back the same day: "where in the UI am I
supposed to see them?" They existed — in `settings.plugins.tab`, below two screens of other
controls. Wrong place, not missing feature.

### Fixed — the switches live in the window people actually open
- `MonitorDialog` (opened from the resource strip under the composer) now renders `ToolsCard`
  directly under the title, above the charts. The settings-tab copy stays for completeness.
- `ToolsCard` keeps a local mirror of the switch state (`useState` + `useEffect` on the incoming
  `tools`), so a flip shows up immediately instead of waiting for the dialog's next poll, and the
  host's reply (`body.tools`) wins when present.
- Three states are now labelled separately: `registered` (in the tool registry), `off` (the user
  disabled it — `config.tools` says so), and `not loaded yet` (progressive disclosure: the dormant
  tools are registered on first use, they were never disabled). 1.7.7 called all three "off",
  which was simply wrong for this host's default config.

### Tests
- `tools/monitor_render_test.mjs`: fixture grows the 11-key `tools` map; the fetch stub now splits
  GET/POST and records bodies, and `/config` answers `{ applied, tools }`. New block asserts the
  card sits inside the dialog, that 11 rows render as `role="switch"`, that flipping `rust_write`
  posts exactly `{ tools: { rust_write: false } }`, that the switch flips without waiting for a
  poll, and that a dormant tool reads "not loaded" while a user-disabled one reads "off".
- Full run: `monitor_render_test` 62 checks ALL PASS, `panel_render_test` ALL CHECKS PASSED.

## 1.7.7 — 2026-11-05

Two reports from the 1.7.6 build: the monitor dialog opened at the bottom of the conversation and
let the wheel scroll the page, and the documented per-tool switches were still nowhere in the UI.

### Fixed — the monitor dialog is a real top-layer overlay
- The dialog used `position: fixed` but rendered inside `conversation.composer.dock`. Ancestor
  `transform`/`contain` (the composer card) makes a fixed element relative to that ancestor, which
  is why it appeared pinned to the bottom of the conversation instead of the viewport. It is now
  portaled to `document.body` with `react-dom`'s `createPortal` — the same thing the host's own
  schedule overlay does — with an inline fallback when `react-dom` is not reachable.
- Opening it locks page scroll (`document.body.style.overflow = 'hidden'`, previous value restored
  on close) and the panel uses `overscroll-behavior: contain`. A wheel listener on the overlay stops
  propagation, so a wheel over the dialog never reaches the conversation's scroll container.
- `tools/monitor_render_test.mjs` grew an 8-check block for exactly this: portaled onto `body`, not
  inside the slot subtree, fixed overlay with `zIndex >= 2147483000`, `overflow: auto` +
  `overscroll-behavior: contain`, body locked while open, document-level wheel handler must stay
  silent, body scroll restored on close. Five of them fail against 1.7.6.

### Added — per-tool switches ("工具管理")
- The settings tab lists all eleven tools (`rust_exec`, `rust_read`, `rust_search`, `rust_health`,
  `native_help` and the six dormant ones) with a switch each, showing how many are registered.
- Toggling is live: `ctx.tools.register()` returns the exact disposer for that tool, so switching
  off calls it and switching on registers again — no plugin reload, and the native tool of the same
  name gets the slot back. The state is read from the registry (`GET /metrics.tools`), not from the
  settings file, so the panel cannot claim a tool is on while it is not.
- `POST /config` accepts `{ tools: { <name>: boolean } }` next to the existing keys, ignores unknown
  names, persists the result under `settings.json`'s `tools` object, and answers with `tools`.
- `tools/tool_switch_test.mjs` mounts the plugin on a fake Cordis context and asserts: 11 registered
  by default, a switch really disposes (and the recorded disposer ran), `/metrics` reflects the live
  registry while `config.tools` keeps the intent, switching back re-registers, an unknown name is
  ignored, and the value lands in `settings.json`.

### Changed — the panel test reads the repository, not the workspace copy
- `tools/panel_render_test.mjs` used to load `client.js` from the dev workspace mirror, so edits in
  the repository were invisible to it (a tool card added in the repo never appeared in the test).
  It now resolves the source from the repository like the monitor test does.

## 1.7.6 — 2026-11-04

Rename plus a settings page that actually shows the switches the README documents. No tool schema,
route or worker-binary change.

### Changed — the package is now `dsh-rust-exec`
- `package.json` name, bundle id in `cordis.patch.yml`, client registration ids (`dsh-rust-exec`,
  `dsh-rust-exec-view`, `dsh-rust-exec-strip`), the state directory (`%LOCALAPPDATA%\dsh-rust-exec`)
  and every visible label moved from `dsh-native` to `dsh-rust-exec`. The GitHub repository name,
  its URL and the marketplace entry (`keer1024/dsh-native#packages/dsh-rust-exec`) are unchanged.
- Upgrading from 1.7.5: change the `dependencies` key and the `dsh.profile.bundles` entry in the
  profile to `dsh-rust-exec`, then `pnpm install` and restart DSH. `check_client_identity` now
  asserts the new name end to end.

### Added — feature switches in the settings page
- The panel has a "Feature switches" section: `progressiveDisclosure`, `compactReads`,
  `prewarmIndex`, `deferStart`, `startDelayMs` plus `maxShells`. They were documented in the README
  but had no UI.
- `POST /config` accepts those keys next to the six pool keys and answers with
  `{ applied, switches, requiresReload }`; `requiresReload` lists the mount-time keys
  (`progressiveDisclosure`, `prewarmIndex`, `deferStart`, `startDelayMs`).
- Switches the loader config did not pin are written to `dsh-rust-exec/settings.json` (atomic
  temp-file rename) and re-applied on the next mount; an explicit loader value still wins.

### Fixed — the panel form was empty on a real host
- `GET /metrics` returned only `lanes`, `maxQueueDepth` and `defaultTimeoutMs` in `config`, while the
  form reads `maxWorkers`, `maxInFlightPerSession`, `idleReapMs`, `rssSoftLimitMb`,
  `cpuSoftLimitPct`. The payload now carries the full settings snapshot, and `panel_render_test`
  feeds a real-shaped payload instead of a hand-filled one.

### Changed — artifact name
- `bin/dsh-rust-exec-1.7.6.tgz` (+ `.sha256`); the tarball and the GitHub Release asset carry the
  new name.

## 1.7.5 — 2026-11-04

Housekeeping release: one visible label change, a README rewrite, and a storage rule that keeps the
repository to one copy of each artifact. No tool schema, route, wire-protocol or worker-binary change.

### Changed — one label for the plugin's own name
- The composer status strip, its tooltip, the conversation-view header and the conversation-view tab
  label now all read `dsh-native`. Previously the strip said `R-Native`, the tooltip said
  `R-Native · dsh-native 实时资源 · 点击查看监控`, and the tab said `dsh-native 视图` — three names for
  the same plugin in one screen. `monitor_render_test` asserts the new label and the absence of the
  legacy one.

### Docs — README reduced to current usage
- Root `README.md` rewritten around install / upgrade / tools / routes / config / troubleshooting;
  the per-release narrative, the UI-detail sections, the benchmark tables and the directory listing
  are gone. Counts are corrected to 11 tools (10 `rust_*` plus `native_help`) and 8 routes; the
  locale and `package.json` descriptions said 7 routes.
- `docs/rust-exec-plugin/DISTRIBUTION.md` acceptance table and `PUBLISHING.md` follow the same wording.

### Changed — artifacts keep only the current version
- `build_plugin.mjs` prunes `dist/` to the current tarball (it used to accumulate every release) and
  deletes the `dsh-rust-worker-<version>[-N].exe` / `*.old` backups after each build, so
  `packages/dsh-rust-exec/bin/` holds exactly one binary. Rule documented in
  `DISTRIBUTION.md §6`: anything reproducible from a git tag is not kept locally.

## 1.7.4 — 2026-10-29

Report-only release: the savings row now measures itself against **DSH's own tool schemas** instead of
this plugin's 1.4.1. No tool schema, wire-protocol, route or worker-binary change.

### Changed — native baseline for the per-request saving
- `fixedPerTurn` is now `1583 − 719 = 864` tok. The old `1093` came from comparing the plugin with its
  own 1.4.1 (ten resident tools, 1,812 tok), which is a version-to-version delta, not a native one.
- The 1,583 is measured, not estimated: the runtime was unpacked from the installed
  `app.asar` (`@deepseek-ai/dsh-desktop-runtime` 0.2.1-rc.3), every `dsh-tool-*/lib/index.js` was
  loaded with a stub `ctx`, and each `defineTool({ name, description, parameters })` was tokenised with
  cl100k_base exactly like the 1,812 / 719 figures were. Per-tool: `read 99 / write 174 / edit 234 /
  glob 166 / grep 152 / pwsh 758`; all 34 native tools of this profile total 6,045.
- Why the six and not all 34: the plugin registers **in addition to** the native tools (nothing is
  unregistered), so only the tools `rust_*` actually stands in for are a fair subtraction;
  `str_replace_editor` is excluded because `dsh-base` does not enable that package in this profile.
  Full method and the per-tool table: `docs/rust-exec-plugin/NATIVE_SCHEMA_2026-10-29.md`.
- `/metrics.savings` now also returns `nativeTools` (the per-tool table) and a `note` naming the native
  surface, so the number can be audited from the endpoint alone (`schema` stays `…/savings@1`).
- `client.js`: the per-request card's subtitle reads `原生 1,583 → 当前 719` (`native 1,583 → now 719`);
  the no-payload fallback constant moved 1093 → 864.
- `tools/monitor_render_test.mjs`: fixtures and assertions follow (864, 11,257 tok total), plus a new
  assertion that the subtitle says 1,583 and never 1,812. 48 PASS / 0 FAIL.

## 1.7.3 — 2026-10-28

Report-only release: the monitor dialog gains a savings row. No tool schema, wire-protocol, route or
worker-binary change.

### Added — savings row in the monitor dialog
- `MetricsStore.savingsSnapshot()` reports one object in `/metrics.savings`:
  `fixedPerTurn = 1812 − 719 = 1093`, `turns` (summed from the newest session logs), `calls` and
  `byTool` (model-facing tool calls only), `callTokens`, `savedTokens`, `savedSeconds`,
  `outputTokPerSec`, `indexBaselineMs`, `perCall`, `basis: 'lower-bound'` and the per-session rows.
- The per-call table (`read 33 / write 26 / edit 22 / stat 31 / exec 13`) is the measured difference
  between the 1.4.1 renderer and the current one, recorded in the plan's §3.1/§3.5; tools that were
  never calibrated (`ls`, `search`, `symbols`, `session_open`, `health`) count as 0 instead of being
  guessed. Provider-side cache hit rate and model p95 are deliberately **not** reported: the host
  cannot observe them, and a fabricated number is worse than a missing one.
- `WorkerPool` counts calls per tool (`#sessionStats[].byTool`) and refreshes `turns` from the newest
  five session logs at most every 30 s, cached by `id:size:mtimeMs`; `index.status`, `session.open`
  and metrics sampling are host-internal and never counted as model calls.
- `client.js` renders a `savings` row after the cache row: four cards (per-request fixed saving,
  tokens saved so far, estimated time saved, index speedup), a stacked bar of per-tool savings and a
  three-row session table. Estimated values carry an `est` badge; missing fields render `—`.

### Verified
- `node tools/monitor_render_test.mjs` — all checks pass, 0 failures (6 new savings assertions plus a
  degrade path with no `savings` payload).
- `node tools/check_client_identity.mjs` — 20/20; `node _native/measure/harness.mjs` — 11 tools, 0
  failures; `_native/measure/savings_probe.mjs` — `/metrics.savings` = `fixedPerTurn 1093, turns 65,
  basis lower-bound`.

## 1.7.2 — 2026-10-28

Monitor presentation only: the dialog gets shorter and the session card's "last call" cell can now
express long spans. No wire-protocol, tool-schema, route or worker-binary change.

### Changed — the monitor dialog is 15% shorter
- `MonitorDialog` panel `maxHeight: '88vh'` → `'75vh'` (−14.8%). Nothing is removed: the chart
  cards, the card rows and the footer stay, the extra content scrolls inside the dialog.

### Added — `fmtSpan()` for long time spans
- New `fmtSpan(ms)` renders 秒 / 分钟 / 小时 / 天 / 月 / 年 (`20 小时`, `2 天`, `3 月`), with
  `fmtSpanAgo(ms)` adding 前 / ago. It exists only for the "last call" cell: `fmtDuration()` and
  `ago()` are shared by the heartbeat, activity, index age and ttl/build cells, so changing them
  would have moved unrelated numbers.
- The session card now reads `20 小时前 · 42 ms` — the age is always shown, the duration is appended
  when the session has a `lastCallMs`. Cells support an optional third element
  (`[label, value, title]`), so hovering shows the full ISO timestamp instead of a derived value.
- A session with neither timestamp nor duration still renders `—` rather than `NaN`.

### Verified
- `node tools/monitor_render_test.mjs` → `---- ALL PASS ----` (37 existing + 5 new assertions:
  `75vh`, 20-hour / 2-day / 3-month spans, hover timestamp).
- `check_client_identity.mjs` 20/20, `panel_render_test.mjs` / `projection_render_test.mjs` pass,
  `_native/measure/harness.mjs` 11 tools / 0 failures, `mount.mjs` pending → ready.

## 1.7.1 — 2026-10-28

Monitoring cards only: three fixes reported from the panel (heartbeat counter, a click target for the
status strip, and session rows that had degraded to `—`). No wire-protocol, tool-schema or worker
binary change.

### Added — a heartbeat counter on the worker card
- `RustWorker` counts the `ping` frames it actually sends (`#beats`, exposed as the `beatCount`
  getter) and reports it in `health().local.beats`; `WorkerPool.#workerInfo()` copies it into
  `workersDetail[].beatCount`, so `/metrics` and `rust_health` carry it.
- The worker card renders `2s ago · #128` in the heartbeat cell. Without the field it falls back to
  the bare age instead of printing `#—`.

### Added — the composer status strip opens the monitor
- `MetricsStrip` is now a `role="button"` element (`tabIndex=0`, Enter/Space handled, hover border,
  focus ring) that opens the existing `MonitorDialog` in place. No new page, no `location.reload`;
  Escape still closes it.

### Fixed — session rows no longer degrade to `—`
- `WorkerPool.info()` listed only sessions with in-flight calls, so an idle session disappeared from
  `pool.sessions` and every cell of its card became `—`. Sessions now come from the union of the
  in-flight table and the 30-minute statistics table, with `inflight: 0` for idle ones.
- `sessionCards()` had two id-shape mismatches: `/sessions` returns the session **directory name**
  (possibly `session-`-prefixed, differently cased) while `pool.sessions` carries the DSH sessionId.
  Both sides are normalised before matching, `inflight` shows a real `0` instead of a dash, and the
  last-call cell falls back from `N ms` to `N ago`.
- Once `/sessions` has answered, its list is authoritative: a deleted session loses its card on the
  next poll instead of being resurrected by the pool fallback. `/sessions` is now polled on every
  tick (the dialog already ran at 1 Hz), so a deletion clears within a second.
- `pool.sessions` entries in `WorkerPool.info()` are TTL-filtered (30 min) so ended sessions cannot
  accumulate forever.

### Tests
- `tools/monitor_render_test.mjs` reads `client.js` from its own repository (deps still resolve from
  the dev workspace) and adds five assertions: heartbeat counter, strip is a keyboard-reachable
  button, strip click opens the dialog, idle session shows `inflight 0`, and a deleted session's
  card disappears on the next poll. 37 assertions, all pass.

## 1.7.0 — 2026-10-26

Package identity only: the npm name goes back to the unscoped **`dsh-native`**. No runtime, wire
protocol, tool-schema or performance change — the worker binary and `index.js` are byte-identical to
1.6.2.

### Changed — package name drops the `@keer1024` scope
- `package.json` `name`: `@keer1024/dsh-native` → `dsh-native`. The unscoped name was reserved by
  this repository on npm (`0.0.0-stage`), so 1.7.0 publishes under it; the old scoped 1.6.1 stays
  available for anyone who has not migrated.
- The three identities move together: `package.json` `name`, `cordis.patch.yml` `id`/`name`, and the
  `__ModuleLoader__.load({ id })` literal in `client.js`. `tools/check_client_identity.mjs` fails the
  build if they drift.
- `tools/build_plugin.mjs` no longer tries to rename the tarball when the package has no scope (npm
  already emits `dsh-native-<version>.tgz`, and renaming onto itself raised ENOENT).

### Migration
- In `~/.dsh/profiles/<profile>/package.json` rename the dependency key **and** the
  `dsh.profile.bundles` entry from `@keer1024/dsh-native` to `dsh-native`, then `pnpm install` and
  restart DSH. Leaving the old link in `node_modules/@keer1024/` makes the client graph ambiguous;
  `check_client_identity.mjs` reports it as `stale node_modules alias`.
- Step-by-step, plus rollback, in [docs/rust-exec-plugin/PACKAGE_RENAME_1.7.0.md](../../docs/rust-exec-plugin/PACKAGE_RENAME_1.7.0.md).

## 1.6.2 — 2026-10-26

Small-file `fs.*` throughput: the per-write cache rewrite is gone, reads stop hashing the whole
file when nobody needs the digest, and stat/list gained batch and slim shapes.

### Fixed — a write no longer pays for a full index-cache rewrite
- `fs.write` / `fs.edit` used to call `index::note_change`, which re-parsed the file, re-sorted the
  table and then re-serialized the *entire* index cache to disk on every single write. On this host
  that was 45,721 B per write; on a real repository it is megabytes. The in-memory index is still
  updated immediately (a `search.text` right after the write finds the new symbol), but the disk
  cache is now coalesced by a single background thread at most twice a second
  (`CACHE_FLUSH_DEBOUNCE_MS = 500`).
- If that thread cannot start, `mark_cache_dirty()` returns false and the caller falls back to the
  old synchronous save — "skip one disk write" must never turn into "never persist".

### Added
- `fs.read` takes `hash: "full" | "prefix" | "none"` (default `full`). `rust_read` now asks for
  `prefix`: the footer only ever shows 16 hex chars, and 16 chars is still a valid `expectedHash`
  prefix for `rust_write` / `rust_edit`.
- A digest cache keyed by `(path, size, mtime)` (256 entries, cleared when full) — repeated reads of
  an unchanged file no longer recompute SHA-256 over the whole content.
- `fs.stat` accepts `paths: string[]` (≤256) and answers `{ entries: [...] }` — one round-trip for a
  fan-out of existence checks. `rust_stat` exposes it as `paths` and renders one line per path.
- `fs.list` takes `sizes: false` to skip the per-entry `metadata()` call when only names are needed.

### Changed — read windows are sliced, not split
- `fs.read` counted and sliced lines with `Vec<&str>` over the whole file (a 2,400-line file
  allocated a 38 KB pointer table for a 40-line window). It now counts with `memchr` and slices by
  byte offset; the cut still lands on a `\n`, so it is always on a UTF-8 boundary.

### Changed — the install artifact drops the npm scope prefix
- `npm pack` names the file after the scoped package (`keer1024-dsh-native-1.6.2.tgz`).
  `tools/build_plugin.mjs` now renames it to **`dsh-native-<version>.tgz`** right after packing, and
  `bin/` also gets rid of orphaned `.sha256` files left behind by the previous name.
  The package *inside* is still `@keer1024/dsh-native`; only the filename changes.

### Measured (2026-10-26, this host, alternating old/new binaries, 40–150 runs per op)
- `fs.write` in an indexed root: p50 **17.7–47.8 ms → 4.3–6.3 ms**; the old bimodal spikes (up to
  90 ms) disappear because there is no longer a full cache rewrite in the hot path.
- `fs.read` of 40 lines from an 84 KB file: p50 **1.84 → 1.16 ms**.
- `fs.stat` / `fs.list` / small reads: unchanged within noise (no regression).

## 1.6.1 — 2026-10-23

Diagnostics and the fix for `拒绝访问 (os error 5)` on `rust_write` / `rust_edit` / shell writes.

### Fixed — the worker no longer runs at Low integrity
- DSH's sandbox stamps `Mandatory Label\Low Mandatory Level` on executables that live inside a
  workspace, and Windows starts such an image at Low IL even when the parent is High. The worker
  could run commands and read the whole disk, but a write to any file the user owns was denied —
  which is what `rust_write`, `rust_edit` and `Set-Content` via `rust_exec` hit.
- The label travels with the file, not with the path or the parent, so `relocateWorker()` copies
  the image to `%LOCALAPPDATA%\dsh-native\bin\dsh-rust-worker-<size>-<mtime>.exe` (unlabelled,
  atomic `.partial` + rename, one older generation kept) and spawns that copy. A worker installed
  outside a workspace is left alone: `imageIntegrity()` runs `icacls` once and only relocates on a
  `low` verdict.
- `#reapStale` compares image stems, so a lock left by a relocated worker still matches
  `dsh-rust-worker.exe` instead of leaking an orphan (`tasklist` sees the copy's file name).
- Proof: `node tools/verify_low_il_fix.mjs` — original image: read ok, write denied; relocated
  copy: write ok, 21 bytes.

### Added — a diagnostics log you can read after the fact
- `%LOCALAPPDATA%\dsh-native\logs\rust-exec-<host pid>.log`, JSONL, one line per event, rotated at
  2 MB to `.1`. Records `plugin.mounted` (version, worker source, cwd, lanes), `worker.relocated`
  / `worker.relocate-failed`, `worker.spawn`, `worker.ready` (pid, protocol, startup ms),
  `worker.exit` (exit message + last 500 bytes of stderr), `worker.restart-scheduled`,
  `tool.error` (method, path, code, worker pid, integrity, message) and `tool.slow` (>5 s).
- `rust_health` (and `/health`) now reports `workerPath`, `sourceWorkerPath`, `relocated`,
  `integrity`, `logPath` and `recentErrors`, so "why can't the worker write this file?" is
  answerable from a chat instead of from a stack trace.
- An access-denied failure now carries an actionable hint: which image runs, at what integrity,
  and where the log is — instead of a bare `os error 5`.

### Added — maintainability and packaging
- Chinese comments across every source file (`index.js`, `client.js`, `main.rs`, `index.rs`,
  `session.rs`, `metrics.rs`): module-level headers with the invariants, one short doc block per
  function/struct/component, and inline notes where the logic is not obvious (timeouts, lane lease,
  byte caps, version guard, cache TTL, readiness transitions, a11y attributes). Comments only —
  `git diff --numstat` shows zero deleted lines.
- `tools/build_plugin.mjs`: one command for `cargo build --release --locked` → swap
  `packages/dsh-rust-exec/bin/dsh-rust-worker.exe` (rename-then-copy, because Windows refuses to
  overwrite a running image) → `npm pack` → publish into the repo-root `bin/` (latest only, tracked
  by git) and `dist/` (archive), each with a `<hash>  <name>` `.sha256`. Flags: `--skip-rust`
  (pack the existing binary) and `--no-archive` (skip `dist/`). The version has a single source of
  truth: `packages/dsh-rust-exec/package.json`.
- Repo-root `bin/keer1024-dsh-native-<version>.tgz` + `.sha256`: the offline-install tarball now
  ships with the repository instead of only in the gitignored `dist/`.
- README: new "构建与打包（维护者）" section (§3.5), directory tree updated with `bin/` and
  `tools/build_plugin.mjs`, plus the 1.6.0/1.6.1 behaviour that was missing from the manual
  (8 routes incl. `/cache`, async start, `deferStart`/`startDelayMs`/`prewarmIndex`/
  `progressiveDisclosure`/`compactReads`, `DSH_RUST_PREWARM`, monitor card rows, readiness
  state machine).

### Known limitation
- If a policy labels the relocated copy as well, writes stay denied; the log and the hint then
  name the path and the integrity level, which is the fastest way to tell that apart from a
  read-only directory.

## 1.6.0 — 2026-10-23

Async start plus the monitor redesign: DSH paints first and the worker follows, and the panel
shows one row per class instead of two tables at the bottom.

### Changed — the worker starts after the host, not during it
- `deferStart` (default `true`) schedules `pool.start()` `startDelayMs` (default 1200 ms) after
  the plugin mounts; `prewarmIndex` (default `true`) now warms the code index *after* the worker
  answers instead of at process start. The sidecar honours `DSH_RUST_PREWARM=0`, which skips
  both the index prewarm thread and the PowerShell lane prewarm.
- `/health` reports `phase: pending | starting | ready | failed` plus `readiness`
  (`readyMs`, `workerPid`, `index`, `error`). A probe while `pending` counts as a demand signal
  and starts the worker immediately, so a page refresh never waits out the delay.
  `/metrics` carries the same object, so the panel and the route cannot disagree.
- The metrics sampler stays quiet until `phase` is `ready`: the one-second tick can no longer
  spawn the worker ahead of the schedule.
- The panel jumps its next poll forward the moment `phase` turns `ready`, then refills
  `/metrics`, `/sessions`, `/health` and `/cache` without a page reload.

### Changed — monitor cards
- Worker, session and cache cards are two-column, ~196–244 px wide, with a 9 px label above an
  11 px value; every value keeps a `title` with the full text.
- Session cards carry a status dot (green while `inflight > 0`, muted when idle) with
  `aria-label` and `title`, so the state is never colour-only.
- The chart block moved under the worker row and follows the selected card: `worker #id · pid`,
  one two-minute series per metric read from `/metrics.workers[i].history`. The global ring
  stays as the fallback when only one worker is running.
- The trailing `Workers (lanes)` and `会话进行时` tables are gone; the per-class rows and the
  chart block replace them.

### Fixed
- `MetricsStore.readiness` was never linked to the runtime object, so `/metrics` reported
  `readiness: null` while `/health` reported the live phase.

## 1.5.1 — 2026-10-23

### Changed — the status strip reads as `label: value - label: value`
- The composer strip is now `● R-Native  CPU: 0%  -  RSS: 26M  -  运行中: 1  -  队列: 0`: every
  metric gets a `label:` prefix and the four are separated by a muted ` - `.
- RSS switches from `MB` to `M` (`16 MB` → `16M`) and its fixed slot narrows to `5ch`, so the
  line is shorter without losing the no-jump guarantee earned in 1.4.2.

### Fixed — scoped package name finished in all three identity places
- `package.json` and `cordis.patch.yml` already said `@keer1024/dsh-native`, but `client.js` still
  registered `dsh-native` and the profile still listed the unscoped bundle. That is exactly the
  mismatch that fails web boot with `duplicate factory registration`, so the client id, the patch
  id and the profile dependency/bundle are now all `@keer1024/dsh-native`.
  `tools/check_client_identity.mjs` is back to 20/20.

## 1.5.0 — 2026-10-22

Token and latency pass: the model-facing surface got ~62% smaller, oversized outputs are now
bounded at the source, and the code index survives a worker restart.

### Added
- `native_help` — the one discovery tool. The six rarely-used tools (`rust_write`, `rust_edit`,
  `rust_stat`, `rust_ls`, `rust_symbols`, `rust_session_open`) are no longer resident: they are
  registered on demand by `native_help({ tools: ["write"] })` (or `["all"]`), which also lists
  what is still activatable. Resident set is now `rust_exec`, `rust_read`, `rust_search`,
  `rust_health`, `native_help` = **719 tok** of schema per request, down from 1,812 for all ten;
  set `progressiveDisclosure: false` for the old always-on behaviour.
- `rust_read({ compact: true })` — comment-only lines become blank lines (line numbers stay
  valid) and the common indent is removed before the page is rendered. Measured with the real
  renderer: −32.6% on a 200-line Rust page, −25.0% at 400 lines, −8…−23% on JS, −12.6%/−18.3%
  for whole-file reads. Opt in per call or globally with `compactReads: true`.
- Disk-persisted code index (`DSH_RUST_INDEX_CACHE_DIR`, else `%LOCALAPPDATA%\dsh-native\index`),
  keyed by scope root and invalidated per file by `size`/`mtime`; parsing runs on up to 8 threads.
  Same workspace (1,278 files / 6,770 symbols): cold build 313 → **171 ms**, warm start
  313 → **92 ms**, `index.drop` → rebuild from cache 72–94 ms.
- `GET /api/dsh-rust-exec/cache` — one payload for both cache layers (`read`: entries/bytes/
  hits/misses/ttl; `index`: files/symbols/buildMs/reusedFiles/parsedFiles/cachePath/roots).
  `/metrics` now also carries `workers[]` and `cache`, so the new monitor cards need no second
  fetch.
- Monitor cards: one non-wrapping row each for workers (one card per worker), live sessions (one
  card per session, newest three expanded), and cache; overflowing rows fade their right edge and
  report the hidden count as `+N`.

### Changed
- Read/search/stat/list footers and hit lines use **workspace-relative paths**, and hashes are
  printed as a 16-hex prefix that `rust_write`/`rust_edit` accept as `expectedHash`. A 64-hex
  digest cost 36 tok per occurrence and an absolute path 31 tok versus 5 relative.
- An unchanged re-read now renders one line (`[unchanged 12s ago · path · 1513 lines · sha …]`,
  36 tok instead of 71), and the happy-path `complete=true` marker is gone from every footer.
- Tool descriptions and parameter docs were rewritten to be terse (`rust_exec` 180 → 54 tok,
  `rust_search` 110 → 57, `rust_health` 68 → 36).
- `rust_exec` output is capped at 24,000 B by default (`maxBytes` overrides) and now reports
  `truncated` / `shownBytes` / `totalBytes` instead of streaming gigabytes into the transcript.

### Fixed
- `rust_health` could fail with `value is not lossless JSON`: the metrics snapshot stored
  `last.raw = undefined`, which JSON.stringify drops but DSH's lossless encoder rejects. The
  snapshot no longer carries that key.
- `rust_write`/`rust_edit` accept the 16-hex `sha` prefix printed by `rust_read` as
  `expectedHash`; previously only a full 64-hex digest or `"absent"` passed the version guard.

### Packaging
- Renamed to **`@keer1024/dsh-native`** (GitHub Packages requires the scope to match the owner)
  and published there via `.github/workflows/publish.yml`; the scope mapping lives in `.npmrc`.
  Existing installs must update `dsh.profile.bundles` to `@keer1024/dsh-native`.

## 1.4.2 — 2026-10-22

### Changed — kind filter is a dropdown, metric slots no longer jump
- The kind chips (`all / system / user / assistant / tool`) are now **one `<select>`**. Every kind
  found in the projection lands in it automatically, so a future kind needs no code change; known
  kinds keep a fixed order (system → user → assistant → tool) and unknown ones sort alphabetically
  after them. The old chip row grew with each kind and pushed the header — which is height-pinned
  against the DSH scrollport — taller.
- The composer strip (`R-Native CPU … RSS … …`) splits each label from its value and gives the value
  a fixed `ch`-wide, right-aligned slot (`4ch / 7ch / 2ch / 2ch`, `tabular-nums` + `"tnum"`).
  Tabular digits alone were not enough: `0% → 100%` and `9 MB → 1024 MB` change the string length,
  so the centred strip shifted left and right on every poll.
- Tests: `projection_render_test` now pins "one select, no chip buttons, option order, filter →
  `1 / 2`, reset → 2 rows"; `monitor_render_test` pins the four fixed slots and re-renders with an
  extreme sample to prove the slot widths do not depend on the values.
- `route_retry_test` sets `progressiveDisclosure: false` so its "tools register even without a
  webServer" assertion counts all ten tools instead of the five resident ones.

## 1.4.1 — 2026-10-22

### Changed — `meta.description` is the pitch, README is the manual
- `locale/{zh,en}.json` `meta.description` and `package.json` `description` now carry the
  medium-length pitch: what the resident worker owns (commands, sha256-guarded IO, index/search,
  session projection, sampling), what the host stays (JSON-RPC, lane scheduling, 7 routes) and what
  the UI adds (pinned-header projection view, Grafana-style monitor with lifetime min/max, R-Native
  strip). The old copy still said `DF`; it is gone.
- README rewritten as the full reference instead of a quick tour: problem statement, design
  principles, architecture and the path of one tool call, all 10 tools with parameters, all 7 routes
  with fields, a config table with ranges and defaults, env vars, the lock-file contract, UI details
  (scrollport measurement for the pinned header, fixed 420 px detail, filter semantics, monitor
  cards), performance with methodology, install/upgrade/uninstall, a troubleshooting table, the test
  matrix, compatibility, layout and the docs index.
- `docs/rust-exec-plugin/PUBLISHING.md`: market YAML `description.en/zh` now mirror
  `meta.description`; post-install checklist mentions the monitor dialog and the R-Native strip.

## 1.4.0 — 2026-10-22

### Changed — renamed to `dsh-native`, strip label `DF` → `R-Native`
- The plugin is now published under the name **`dsh-native`** (npm bare name was free on 2026-10-22;
  the former name `dsh-flash` had been taken by an unrelated package). The package `name`, the
  `cordis.patch.yml` `name`/`id`, and the `client.js` registry id all changed together, so
  `tools/check_client_identity.mjs` stays green.
- Slot ids follow: `dsh-native-view`, `dsh-native-strip`; the settings tab is registered as
  `dsh-native`, and the UI titles read `dsh-native worker` / `R-Native 视图`.
- The composer status strip label is now **`R-Native`** (was `DF`), with the hint
  `R-Native · dsh-native 实时资源`; the strip order stays CPU → memory → running → queue.
- Internals kept their names on purpose: directory `packages/dsh-rust-exec`, route prefix
  `/api/dsh-rust-exec`, worker image `dsh-rust-worker.exe`, lock and env vars. Renaming those would
  break running profiles for no user-visible gain.

## 1.3.1 — 2026-10-22

### Fixed — the conversation view really is pinned now
- The 1.3.0 layout only stated the intent: DSH mounts plugin conversation views inside its shared
  scrollport (`[data-conversation-scroll]`), whose CSS forces the mounted view to `flex: 1 0 auto;
  min-height: auto`. An auto-height parent makes `height: 100%` resolve to `auto`, so the header and
  the detail pane still scrolled away with the whole tab.
- The view now measures that scrollport's visible box, subtracts its bottom padding, the view's own
  layout offset (scroll-position independent: `rect.top - box.top + scrollTop`) and the floating
  composer band (`[data-composer-seat]`, falling back to `--dsh-composer-height`, clamped to 0–280 px)
  and pins itself to the resulting pixel height. Result: the header and the fixed 420 px detail pane
  stay put, only the message/tool list and the detail body scroll, and the outer tab has no scrollbar.
- Re-measures on scrollport/composer/ancestor resize, window resize, and once after mount; falls back
  to `--dsh-conversation-viewport-height` or the window height when the scrollport is absent.

## 1.3.0 — 2026-10-22

### Added — Grafana-style monitor dialog
- The tab header now has a single **监控器 / Monitor** button. It replaces the old 资源监控 /
  资源监控明细 buttons and their overlay with one dialog: eight stat cards (CPU per core, working
  set, private bytes, handles, queue depth, running, index files, index symbols), each showing the
  current value, lifetime min/max, a zero-dependency SVG sparkline (last 120 samples) and a usage
  bar where a soft limit exists. Below them sit a workers table and an active-sessions table
  (sessionId, inflight, calls, lastCallMs, last activity).
- `/metrics` now returns `extremes`: per-field min/max/last accumulated for the lifetime of the host
  process (cleared by a DSH restart, preserved across page refreshes). The session view now carries
  `calls`, `lastCallMs`, `lastTool` and `lastSeenAt` per session.

### Changed — conversation view
- The header (message/tool counts, mode, fuzzy search, kind chips, tool dropdown, refresh, monitor)
  is pinned; only the message list and the detail pane scroll, and the outer view never scrolls.
- Fuzzy subsequence filtering (case-insensitive, over preview/name/kind/seq) with `<mark>` highlights,
  kind chips plus a tool-name dropdown, a `filtered / total` counter and an explicit empty state.
- The detail pane is a fixed 420 px column (stacked, max 45 % height, below 720 px wide), no longer
  draggable, and selects the first message automatically once the projection loads.
- The composer strip label reads `DF` instead of `flash` (tooltip kept), and its order is now
  CPU → memory (RSS) → running → queue.

## 1.2.1 — 2026-10-21

### Fixed — restart no longer fails
- **The host crashed the Web UI on every restart.** `package.json` said `dsh-flash`, but `client.js`
  still registered its module as `dsh-rust-exec`. DSH keys client modules by package name, so the
  loader could not match the module it had just executed, re-fetched the script, and the second run
  died with `client-modules: duplicate factory registration for "dsh-rust-exec"` — reported by the
  desktop host as `web boot: 1 entry did not activate` / `dsh-flash: import failed`. The
  registration id now matches the package name; `tools/check_client_identity.mjs` guards it.
- **A stale lock could kill an innocent process.** `#reapStale()` signalled whatever pid the lock
  file named. Windows reuses pids, so the number could belong to the DSH host, a shell, or the user's
  browser after a reboot. The pid is now verified against the worker image (`tasklist`) before any
  signal, and the host and its parent are never candidates. If the image probe itself fails, the lock
  is left alone rather than dropped — a silent drop used to leak the real orphan.
- **The lock was never written at all.** DSH starts images that live in the workspace at low
  integrity, and a low-integrity process cannot write `~/.dsh` (`拒绝访问`, os error 5), so the
  worker's own `claim_lock` always failed. The host now writes `~/.dsh/run/dsh-rust-worker-<profile>.lock`
  after the handshake and removes it on `kill`, which makes cross-instance reaping work again.
- **`kill()` leaked the PowerShell shell server.** Closing stdin first made the worker exit on EOF,
  and `taskkill /T` could no longer reach the grandchildren, which kept the pipes open. The tree is
  killed before the pipes are torn down.
- **Shell server could not start under the sandbox.** The server script was written to `%TEMP%`
  (`dsh-rust-worker-shell-<pid>.ps1`) and launched with `-File`; a low-integrity worker is denied
  every write outside the workspace, so each lane failed with `write shell server script … 拒绝访问
  (os error 5)`. The script is now handed over with `-EncodedCommand` (UTF-16LE base64, no temp file),
  the sweep identifies orphans by that flag plus a dead parent, and shells left by earlier versions
  are still cleaned up.

### Changed
- **One truncation contract.** `rust_read`, `rust_search` and `rust_symbols` now stamp every result with
  `complete`, or `truncated by lines|bytes · omitted N · complete=false`, so a caller can tell "this is
  everything" from "there is more" without reading prose. Modelled on dsh-ops' paging contract; see
  `docs/rust-exec-plugin/DSH_OPS_COMPARISON.md`.

## 1.2.0 — 2026-10-21

### Changed
- **Renamed to `dsh-flash`** (package name, bundle id, panel titles, locale `meta.title`). Tool wire
  names and HTTP routes are deliberately unchanged (`rust_*`, `/api/dsh-rust-exec/*`) so existing
  scripts and session logs keep working.
- 「在飞」 wording unified to 「运行中」 (host panel, dashboard, launcher).

### Removed
- The lane badge above the composer (`conversation.input.dock` registration). The input area now has
  no plugin-owned row; the composer-dock ambient strip below it is unchanged.

### UI
- Monitor overlay titled `dsh-flash`, and **all charts are gone** — numbers only cards (CPU / working
  set / handles / queue / running / index / calls), on both the overlay and the settings tab.
- **Resource monitor buttons live at the top of the `dsh-flash` settings tab** (`资源监控` /
  `资源监控明细`); the left panel-rail entries introduced earlier are removed.
- Conversation view: row columns are clamped with `text-overflow: ellipsis` (the third column can no
  longer overlap the preview), and the list/detail divider is **draggable** while the detail pane
  keeps a hard **300 px** floor.

## 1.1.0 — 2026-10-21

### Fixed
- **Metrics routes vanished (panel showed `HTTP 404`).** DSH activates services in dependency
  order, so this plugin's `apply()` can run before `webServer` exists; the old code logged one
  warning and gave up forever. Routes now mount on a backoff (0/100/250/500/1000/2000 ms, then a
  15 s slow retry that never stops), and the outcome is visible in `rust_health` and `GET /health`
  as `routes: { attempts, mounted, errors, mountedAt, exhausted }`.

### Added
- **`session.open` head mode** (`partial` / `hasMore`): decode only as many Zstandard frames as the
  current page needs, and build the full snapshot in a background thread. First page of a 5.5 MB
  session drops from ~1069 ms (full cold build) to **34.2 ms**.
- **`session.body` RPC + `GET /api/dsh-rust-exec/session/body`**: full message text for a bounded
  set of `seq`s (blocks: `text` / `reasoning` / `tool-call` arguments), ~15–25 ms for a page.
- **`conversation.view` upgrade**: on-demand full text, minimal markdown (`**bold**`, `` `code` ``,
  fenced blocks, bullets), collapsible tool-call cards, and windowed row rendering (a 400-message
  page mounts 18 rows).
- `scripts.check` / `scripts.pack:check` in `package.json`, this changelog in the published `files`.

### Changed
- Client view reads its own projection route instead of relying on host conversation state; the
  shipped `chat` view is untouched (additive slot, `replaceRisk: none`).

## 1.0.0 — 2026-10-20

Initial working version after the performance programme:

- `dsh-rust-worker`: JSON-RPC over LSP-style `Content-Length` frames; lane pool with per-call
  shell leases and path-keyed write locks; fs read/write/edit/stat/list; regex symbol index with
  `search.text` / `search.symbol`; metrics sampled through `psapi` FFI; companion lifecycle
  (hello/welcome handshake, bidirectional heartbeat, host-pid watchdog).
- `dsh-rust-exec`: 10 host tools (`rust_exec`, `rust_read`, `rust_write`, `rust_edit`, `rust_stat`,
  `rust_ls`, `rust_search`, `rust_symbols`, `rust_health`, `rust_session_open`), metrics/config
  HTTP routes, settings panel, composer strip, and an additive `conversation.view`.
