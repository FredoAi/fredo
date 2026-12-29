# RETIRED — the superseded #3383 `companion-overlay` window class (spec #3563)

Spec #3563 retires the `companion-overlay` window class: the host module
(`apps/tauri/src-tauri/src/infrastructure/companion_overlay.rs`), its capability file
(`apps/tauri/src-tauri/capabilities/overlay-commands.json`), its one webview-facing command
(`companion_overlay_ready`), its `?view=overlay` route host and UI surface, its identity gates, its
capability-guard assertions and the docs that describe it. This folder was the class's own durable
suite; every class row is retired in place and the probe-only fixtures are deleted.

**A path that is gone but unlisted is a defect; a listed path that still exists is a defect.**
The lists below are derived from the retired subject's own sites in this folder (the QA section's
durable-suite re-cut table; set-equal with ST-7's `Files owned:`).

## Deleted paths

| Path | Issue | Reason |
|---|---|---|
| `.opencode/tests/companion-overlay/fixtures/build-probe-example.ps1` | #3563 | Probe-only: builds `apps/tauri/src-tauri/examples/overlay_probe.rs` (the example is deleted with the host module, so there is no binary to build). |
| `.opencode/tests/companion-overlay/fixtures/stage-probe-runtime.ps1` | #3563 | Probe-only: stages engine DLLs beside the deleted `overlay_probe` example binary. |
| `.opencode/tests/companion-overlay/fixtures/run-probe.ps1` | #3563 | Probe-only: runs the deleted `overlay_probe` example (the ST-1 mechanism probe vehicle). |
| `.opencode/tests/companion-overlay/fixtures/pe-symbol-diff.ps1` | #3563 | Probe-only diagnostic: PE import/export diff over the deleted example binary's vehicle defect. |
| `.opencode/tests/companion-overlay/fixtures/pe-import-report.ps1` | #3563 | Probe-only diagnostic: PE import resolver for the same vehicle-defect investigation. |
| `.opencode/tests/companion-overlay/fixtures/loader-failure-scan.ps1` | #3563 | Probe-only diagnostic: loader-failure scanner whose default subject (`overlay_probe`) is deleted. |
| `.opencode/tests/companion-overlay/fixtures/capture-screen.ps1` | #3563 | Probe-only: the native screen-capture harness used by the ST-1 probe receipts (no other suite cites it). |
| `.opencode/tests/companion-overlay/fixtures/overlay-probe.manifest` | #3563 | Probe-only: the Common-Controls v6 application manifest for the deleted `overlay_probe` example. |
| `.opencode/tests/companion-overlay/probe/unpainted-visible.png` | #3563 | The ST-1 probe's committed screenshot receipt — its subject (the overlay window) is deleted. |
| `.opencode/tests/companion-overlay/probe/painted-overlay.png` | #3563 | The ST-1 probe's committed screenshot receipt — its subject is deleted. |
| `.opencode/tests/companion-overlay/probe/moved-painted.png` | #3563 | The ST-1 probe's committed screenshot receipt — its subject is deleted. |
| `.opencode/tests/companion-overlay/probe/before-move.png` | #3563 | The ST-1 probe's committed screenshot receipt — its subject is deleted. |

## Retired in place (class rows retired; file kept on disk)

| Path | Issue | Reason |
|---|---|---|
| `.opencode/tests/companion-overlay/smoke.md` | #3563 | Every row was the retired class's smoke (the overlay window, its geometry quick paths, its evidence instrument self-test); rewritten to the retirement notice. |
| `.opencode/tests/companion-overlay/functional.md` | #3563 | The class's functional suite (F-1 … F-52, the #3465 box/seat rows, the #3502 re-cut rows); rewritten to the retirement notice and the surviving-subject map. |
| `.opencode/tests/companion-overlay/regression.md` | #3563 | The class's must-not-change baseline (R-1 … R-24); rewritten to the retirement notice and the re-homed invariants. |
| `.opencode/tests/companion-overlay/exploratory.md` | #3563 | The class's unscripted probes (E-1 … E-13); rewritten to the retirement notice. |
| `.opencode/tests/companion-overlay/probe.md` | #3563 | The ST-1 mechanism-probe receipt set; rewritten to the retirement notice (its probe files are deleted above). |

## KEPT at their paths (NOT retired — shared instruments)

| Path | Issue | Reason |
|---|---|---|
| `.opencode/tests/companion-overlay/fixtures/overlay-evidence.ps1` | #3563 | Cross-suite evidence instrument (native capture + OS input) cited by `installed-apps-host`, `tscircuit-editor-app`, `terminal-order`, `app-mode`, `security-check-report`, `local-backend` and `companion`; pinned by `test-scripts.ps1` (`-SelfTest`, the closed action set, the INPUT-ABI pin). Moving it would be an instrument move across every suite. |
| `.opencode/tests/companion-overlay/fixtures/window-control.ps1` | #3563 | Cross-suite OS window-control harness cited by the shipped suites and pinned by `test-scripts.ps1`. |

## Replacement suite

`.opencode/tests/companion-overlay-retirement/` — `functional.md` (Q-1 … Q-16, the three
copy-contract rows and the three a11y rows), `regression.md` (R-1 … R-6), `smoke.md`,
`exploratory.md`, `RETIRED.md` (the class-carrier ledger). Verification policy: `static`.

## Retained neighbours (NOT retired)

`surface === 'overlay'` (the away seat of an ordinary window), `AVATAR_SEAT.overlay`,
`AVATAR_CLEARANCE.overlay`, `avatarClearanceFor('overlay')`, `REPLY_AVATAR_PLACEMENT_OFFSET`,
`overlay.scrim` / `--overlay-bg`, `ZoneOverlay.tsx` (`zone-overlay`), the launcher overlay
(`launcher-overlay`), `REGION_SELECTION_OVERLAY_TESTID`, `regionUnsupported` /
`regionUnsupportedReply`, and the launcher's `Send Fredo over` lever (addresses `installed-<id>`).

*Authored by QA Expert*
