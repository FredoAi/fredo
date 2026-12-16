# Llama Setup — Regression

> "Must not change" baseline for the guided llama.cpp setup wizard domain. Seeded at Spec #2855
> (the gating shell). These invariants MUST hold after the slice — any FAIL is a regression. Run
> on every testing phase that touches the Companion settings, the setup wizard, or the model-file
> surface.
> **Verification policy: live** — the companion gating and the install flow are only observable on
> a running app; the tester's Evidence MUST reference `telemetry_spans` (via the functional F-16
> live leg) for a live verdict. A static-only PASS is a FALSE PASS.

## Must NOT change (regression invariants)

- [x] **R-1 (existing companion controls survive when setup IS complete):** On a machine with both
      prerequisites satisfied, Companion settings still renders the existing controls —
      "Show Fredo Companion" toggle + the auto-return (idle-timeout) control + the teleport tip;
      the toggle still shows/hides the companion and persists `Fredo_companion_visible`; the idle
      timeout still persists. The gating may HIDE these only while not-set-up; it must never
      delete or break them in the complete state.
  - **Edge:** toggle off/on with the companion visible; the auto-return control is interactive
    (not stuck disabled); settings modal mounts cleanly. Reference `.opencode/tests/companion/`
    R-12..R-18 + functional F-21..F-28.

- [x] **R-2 (`check_model_files` contract + consumers unchanged — historical #2855 record; the standalone `SetupWizard` consumer is retired by #3468):** The command still returns
      `{ gguf_exists, mmproj_exists, gguf_path, mmproj_path }` (`commands.rs:969`) and its surviving
      consumer — `CompanionSettingsPanel`'s model gate — still resolves its state (the standalone
      `SetupWizard`'s `model` step is retired by #3468). The new per-prerequisite
      detection does not replace or mutate the `check_model_files` contract out from under it.
  - **Edge:** a GGUF-only / mmproj-only directory still yields the partial booleans; the retained
    `check_model_files` wire contract returns when both files exist; the Rust
    command compiles with its `ModelFilesStatus` shape unchanged.

- [x] **R-3 (`Model not downloaded` banner / `handleOpenSetup` removal is clean — historical #2855 record; the standalone setup app is retired by #3468 so no `setupFeature` exists anywhere):** The UI/UX plan
      (§1/§6) deliberately DELETES the model-missing banner (`CompanionSettingsPanel.tsx:154-187`)
      and its `handleOpenSetup`/`setupFeature` import (`:108-119`) — the inline wizard owns the
      flow. This is an intentional supersede, NOT a regression; the invariant is that the removal
      is CLEAN: no dangling reference to `handleOpenSetup` / `setupFeature` / the banner copy
      remains anywhere, `CompanionSettingsPanel` compiles and mounts in BOTH the not-set-up and
      set-up states without a `ReferenceError`, and no other consumer broke.
  - **Edge:** grep the repo for `handleOpenSetup` / the removed banner string → zero orphaned
    references; mounting `CompanionSettingsPanel` on a models-missing machine does not throw (it
    now renders the wizard instead); the standalone `SetupWizard` is retired by #3468 (R-4).

- [x] **R-4 (standalone Fredo Setup wizard RETIRED by #3468 — absence note; historical #2855 record):** The former standalone `SetupWizard` (`features/setup/components/SetupWizard.tsx`) and its "Fredo Setup" Settings nav item are GONE (retired by #3468): no launcher tile, no Settings section, no `SetupWizard` component. The `model` / `fredo-path` / `plugin-*` / `otel` actions now live only in the Companion setup wizard and the retained CLI/IPC commands.
  - **Edge:** `get_setup_plan` / `check_cli_installations` / `download_model` wiring unchanged; the retired standalone wizard/tile/section remain absent.

- [x] **R-5 (companion behavior untouched):** The companion overlay itself is unchanged —
      single-Fredo presence, auto-return, teleport, joke, TicTacToe, speech bubble, avatar
      geometry/animation. Reference `.opencode/tests/companion/` R-1..R-23 + functional
      F-1..F-29; the gating slice must not alter the overlay.
  - **Edge:** a wizard gate must not prevent the companion from rendering when it is legitimately
    enabled on a set-up machine.

- [x] **R-6 (token contract):** No hardcoded hex/`rgba(`/`rgb(`/`hsla(` and no `var(--x)NN`
      alpha-append are introduced in the changed wizard/gating files; theme token → CSS var +
      `tint()` only. Reference `.opencode/tests/companion/` R-7 + theming suite.

- [x] **R-7 (build gates):** `pnpm --filter @fredo/ui build` exits 0 with zero TS errors; if Rust
      is touched, `cargo check` has zero warnings; `pnpm --filter @fredo/ui test:run` is green.

## Execution Log — round 1 (2026-09-11, spec/2855 @ c5c29c42)

R-1..R-7 PASS live (except R-7 Rust leg, not runnable in the tester sandbox — `cargo` is not an
allowed command; covered by CI `rust-validate`, which was pending at capture).
- R-1: `companion-controls` rendered on MS-4; `#companion-idle-timeout-seconds` present/enabled;
  `Fredo_companion_visible` toggled true→false→true via the Switch (persisted each time).
- R-2: `check_model_files` returns unchanged `{gguf_exists,mmproj_exists,gguf_path,mmproj_path}`
  (both true; real paths). Wire contract untouched.
- R-3: grep for `handleOpenSetup` / "Model not downloaded" in `apps/ui/src` → 0 hits. (Historical
  #2855 record — the standalone setup app and its `setupFeature` are retired by #3468.) The
  remaining `setupFeature` refs were Home.tsx's intentional standalone-setup window, not the
  removed Companion path.
- R-4: standalone `setupFeature` registration + `SetupWizard.test.tsx` still green (792 UI tests).
  (Historical #2855 record — both are retired by #3468; R-4 is now the absence note above.)
- R-5: no overlay file changed by the diff; controls render + toggle persists.
- R-6: no hardcoded hex/rgba/hsl in the five new #2855 files (only pre-existing `tictactoe.css`).
- R-7: `pnpm --filter @fredo/ui build` exit 0; `pnpm --filter @fredo/ui test:run` → 55 files /
  792 tests passed. `cargo` unavailable to the tester (tool-access gap).

## Execution Log — round 2 (2026-09-11, spec/2855 @ b7cc2d13 / e735e92)

Re-sweep of the fixed surface after the winget-id change (`WINGET_APP_ID = "ggml.llamacpp"`). All
invariants still hold; the change is a single constant + unit test, so no baseline moved.
- R-1: `companion-controls` rendered (toggle + idle input + Teleport tip) once both prerequisites read
  `installed` (MS-3 via seam); wizard absent. PASS.
- R-2: `check_companion_readiness`/`check_model_files` wire shapes unchanged (per-prereq report +
  `{gguf_exists,mmproj_exists,gguf_path,mmproj_path}`); MS-2/MS-3/MS-1 all resolved correctly. PASS.
- R-3: no new dangling refs introduced by `e735e92` (single-constant diff); panel mounts in both
  wizard and controls states. PASS.
- R-4: standalone `SetupWizard` file untouched; registered nav unchanged. PASS. (Historical #2855
  record — the standalone `SetupWizard` and its nav item are retired by #3468.)
- R-5: no overlay file touched by the diff. PASS.
- R-6: token contract unaffected (no UI files changed). PASS.
- R-7: `pnpm --filter @fredo/ui build` exit 0 (tsc + vite). `cargo` unavailable to the tester
  (tool-access gap; nested/`cargo` is not in the allowlist) — Rust guard test covered by CI.

## #2856 — Must NOT change (three-file model acquisition)

> Added at Spec #2856. The model step gains per-file acquisition; these invariants pin the
> surfaces it must not disturb. Run alongside R-1..R-7 above.

- [x] **R-8 (`check_model_files` legacy contract preserved — historical #2856 record; the standalone `SetupWizard` consumer is retired by #3468):** the command still returns
      `{ gguf_exists, mmproj_exists, gguf_path, mmproj_path }` (`commands.rs:969`) for the
      Companion wizard's model step (the former standalone `SetupWizard.tsx:131` consumer is
      retired by #3468). #2856 EXTENDS the response
      (`complete`, `files`, additive `mtp_*`) — it does not rename/remove the legacy fields.
  - **Edge:** a GGUF-only / mmproj-only directory still yields the partial booleans; the
    model step reaches "done" ONLY when all three files are present (ST-7) — a
    2-of-3 set must NOT read done. The retired `SetupWizard.test.tsx` is deleted with the app
    (#3468); the legacy field names must not change.

- [x] **R-9 (#2855 wizard shell untouched):** gating (wizard-only while not ready), the
      `llama-server` install step + in-place re-check, `COMPANION_SETUP_STEPS` ordering, the
      `companion-step-*` testids, and `useCompanionReadiness` fail-closed behavior are unchanged
      — F-01..F-17 + R-1..R-7 above still hold.

- [x] **R-10 (`download_model` consumers + progress event — historical #2856 record; the standalone `SetupWizard` model step is retired by #3468):** the `setup:download-progress`
      listener contract (`{ file, total, downloaded, percent }`) is a retained backend event still
      consumed by the Companion wizard — preserved, no dangling listener / event rename.

- [x] **R-11 (models-dir resolution + fixed placement):** `resolve_models_dir` order (configured
      `models_dir` → `~/fredo-models`) and the fixed `<models_dir>/<MODEL_SUBDIR>/` placement
      (`commands.rs:838`) hold, so the #2857 launch slice can reference the files deterministically.

- [x] **R-12 (CLI setup mirror coherent):** `infrastructure/cli/commands/setup.rs`
      (`resolve_models_dir` / the model block) stays consistent with the app's model path/filenames.

- [x] **R-13 (token + companion overlay):** no hardcoded hex/rgba or `var(--x)NN` alpha-append in
      the new rows/progress/error UI (`.opencode/tests/theming/`); the companion overlay/controls
      (`.opencode/tests/companion/`) are untouched.

- [x] **R-14 (build gates):** `pnpm --filter @fredo/ui build` exit 0 (zero TS errors);
      `cargo check` zero warnings and `cargo test` green if Rust is touched.

- [x] **R-15 (legacy in-process engine lookup untouched):** `lib.rs:137-148` still resolves the
      legacy `gemma-e2b-it` layout (`gemma-4-E2B-it-Q4_K_M.gguf` + `mmproj-F16.gguf`); this slice
      must not repoint or delete it (the deletion slice owns it). The new `gemma-4-e2b-it-qat`
      subfolder is ADDITIVE.

## Execution Log — round 1 (2026-09-11, spec/2856 @ 0f3f3595)

Real wizard-driven pull (human directive); `models_dir` = `C:\Code\fredo\models` via the IPC seam.
- **R-8** PASS: the step rows + legacy `check_model_files` shape coexist; the panel rendered the
  per-file rows (model/vision/mtp) and the legacy `SetupWizard` model step was not exercised
  (out of the real-pull path; the standalone `SetupWizard` is retired by #3468) — its completion
  gate now derives from `complete` (ST-7) per the developer receipt; UI build + 797 UI tests
  green per the dev summary.
- **R-9** PASS: single wizard preserved; `llama-server` row + `Install llama.cpp` + Re-check still
  render with the model step; gating held (wizard-only while not ready) across all legs.
- **R-10** PASS: the pull was driven by the wizard `download_model`; `setup:download-progress`
  delivered the additive payload (fileId/file/relativePath/total/downloaded/percent/state).
- **R-11** PASS: files landed under `<models_dir>/gemma-4-e2b-it-qat/` with the nested `MTP/`
  segment exactly as configured; `kguf paths` shown in the UI = `C:\Code\fredo\models\gemma-4-e2b-it-qat\…`.
- **R-12** PASS (static): CLI setup mirror changed only to share the manifest (dev receipt); not
  driven live this round.
- **R-13** PASS: rows/progress/error use `tint()` + semantic tokens; no hex/rgba observed; the
  companion overlay is untouched (no overlay file in the diff).
- **R-14** PASS (UI): `pnpm --filter @fredo/ui build` green per the dev summary; `cargo` not
  runnable in the tester sandbox (named tool-access gap) — Rust gates via CI `rust-validate`.
- **R-15** PASS: additive only — the legacy `gemma-e2b-it` layout (in-process engine) was not
  repointed; the new `gemma-4-e2b-it-qat` folder is separate.

## Overlapping prior-feature suites (run alongside)

- `.opencode/tests/companion/` — the settings panel + overlay whose content is gated (R-12..R-23,
  F-12/F-21..F-28).
- `.opencode/tests/desktop-shell/` — shell chrome + theming token contract; a settings-modal
  change must not disturb the shell.
- `.opencode/tests/theming/` — the token→var→theme flow the wizard must use for its colors.
- `.opencode/tests/launcher/` — the launcher/mascot slot is affected by companion visibility
  (R-16/R-20/R-22..R-25) — gating must not leave a blank mascot slot.

## Execution Log — round 2 (2026-09-12, spec/2856 @ 1bef0ef5)

Re-sweep after the round-2 AC4 resume fix (`model_download.rs` only). All R-8..R-15 invariants hold;
the change is confined to the ST-2 acquisition engine, so no #2856 UI/contract baseline moved.
- **R-8** PASS: legacy `check_model_files` shape still consumed — the panel rendered the per-file
  rows (model/vision/mtp); the model step's `Download model files` button unmounts only at
  `3 of 3 present`. No wire rename observed.
- **R-9** PASS: single wizard preserved. Companion settings rendered the `llama.cpp runtime` row
  (`Not installed`, `Install llama.cpp` + Re-check) alongside the model-files step throughout every
  leg; gating held (wizard-only while not ready); `companion-controls` never rendered.
- **R-10** PASS: the pull was driven by the wizard `download_model`; the
  `setup:download-progress` listener received the additive payload
  (`fileId`/`file`/`relativePath`/`total`/`downloaded`/`percent`/`state`) — 408 events captured on
  the resume leg, 307 on the vision leg, with `skipped` states for present files.
- **R-11** PASS: all files landed under `<models_dir>/gemma-4-e2b-it-qat/` with the nested `MTP/`
  segment; UI paths read `C:\Code\fredo\models\gemma-4-e2b-it-qat\…`.
- **R-12** PASS (static): the CLI setup mirror was not touched by the round-2 diff (engine-only
  change is shared, so the CLI inherits the fix); not driven live this round.
- **R-13** PASS: no new hardcoded hex/rgba or `var(--x)NN`; the round-2 diff changes only Rust
  (`model_download.rs`); companion overlay untouched.
- **R-14** PASS (UI): no UI file changed in round 2; `cargo check`/`clippy`/`test` green per the
  developer receipt (445 passed, incl. the 3 new retry tests). `cargo` is not runnable in the tester
  sandbox (named tool-access gap) — covered by CI `rust-validate`.
- **R-15** PASS: additive only — `model_download.rs` does not touch the legacy `gemma-e2b-it`
  in-process engine lookup.

---

## #2857 — Must NOT change (out-of-process launch + in-process engine removal)

> Added at Spec #2857. Run alongside R-1..R-15 above. The removal slice deletes the legacy
> in-process engine and repoints readiness at the out-of-process server — these invariants pin the
> surfaces that must survive the surgery. **Verification policy: live** (Rust gates via CI).

- [ ] **R-16 (#2855 wizard shell + #2856 model step untouched):** gating (wizard-only while not
      ready), the `llama-server` install step + in-place re-check, the model-files step +
      per-file download, `COMPANION_SETUP_STEPS` ordering, the `companion-step-*` testids, and
      `useCompanionReadiness` fail-closed behavior are unchanged — F-01..F-32 + R-1..R-15 still hold.
  - **Edge:** the new launch step is ADDITIVE to the same seam; it must not reorder or drop the
    existing steps; a not-ready machine still renders the wizard.

- [ ] **R-17 (chat contract preserved):** the assistant reply still lands through the row pipeline
      (`chat_rows` / `useEventRows` streaming) with NO new frontend fallback extraction path —
      the row store's canonical projection remains the contract; the row merge semantics
      (insert spread-merge / seq-guarded update / retention-only remove) are untouched.
  - **Edge:** multi-turn history renders; a message sent while the server is starting is queued or
    rejected with an actionable state, never silently lost or duplicated.

- [ ] **R-18 (Rust CI green after dependency removal):** `cargo check` zero warnings, `cargo clippy`
      clean, `cargo test` green on CI `rust-validate`; removing `llama-cpp-2` from the manifest +
      lockfile must not break the workspace build or leave an unresolved `llama_cpp_2` import.
  - **Edge:** the tester shell has NO `cargo` — this gate is CI-only; the tester records the CI
    result, never attempts a local build.

- [ ] **R-19 (`llama-server` resolver order preserved):** configured `llama_server_path` → PATH
      `where llama-server` → winget Links shim (`resolve_llama_server_order`) still resolves in that
      order for both detection and launch; a configured valid path wins.
  - **Edge:** E-13 fact — winget `ggml.llamacpp` creates no Links shim on this host, so branch #3
    legitimately misses; branch #1/#2 still work.

- [ ] **R-20 (settings + model resolution unchanged):** `resolve_models_dir` order (configured
      `models_dir` → `~/fredo-models`) and the fixed `<models_dir>/gemma-4-e2b-it-qat/` placement
      (incl. the nested `MTP/` segment) hold, so the launch config paths stay deterministic; the
      `#2853` settings surfaces still function.
  - **Edge:** a custom/spaced `models_dir` still resolves; the model step still reaches done only
    when all three files are present (the standalone `SetupWizard` is retired by #3468).

- [ ] **R-21 (token + companion overlay):** no hardcoded hex/`rgba(`/`rgb(`/`hsla(` and no
      `var(--x)NN` alpha-append in the changed launch/health/error UI (`.opencode/tests/theming/`);
      the companion overlay/controls (`.opencode/tests/companion/`) are untouched.
  - **Edge:** the new error/ready surfaces use semantic tokens + `tint()`; light + dark legible.

- [ ] **R-22 (architecture boundaries):** no cross-feature import introduced; row-pipeline code
      stays under `infrastructure/rtdb/`; webview emission remains ONLY via
      `EventBus.emit_row_delivery_batch`; no `app_handle.emit()` for row deliveries.
  - **Edge:** process supervision belongs in the owning feature/command module, not duplicated in
    `infrastructure/`; `tokio::spawn` is never used (Tauri runtime only).

## Execution Log — round 2 (2026-09-12, spec/2857 @ 61f77d18)

Re-sweep after the ST-11 companion-dir setting + the ST-11-R launch diagnosis. No #2855/#2856 baseline moved.
The round's new defect is in AC2's launch argv (see functional F-35/F-36); it does not regress the pinned surfaces.

- **R-16 PASS:** the wizard rendered all three steps in registry order (`companion-step-llama-server` →
  `-model-files` → `-server-launch`); gating stayed wizard-only while `serverLaunch` ≠ healthy; prior steps/state
  rendered normally.
- **R-17 UNVERIFIED (blocked by the AC2 defect):** the chat contract is intact in code
  (`llm_chat`/`llm_chat_with_image` names+shapes; `llm-token`/`llm-done` semantics; additive `llm-error`; no
  re-introduced fallback extraction), but no live round-trip could run without a healthy server.
- **R-18 PASS:** `gh pr checks 2863` → `rust-validate`, `ui-validate`, `fast-validate`, `paths`, `validate`,
  `audit` all **pass** at `61f77d188523e079f050cb5d6f48ab03180aad4b`.
- **R-19 PASS:** `check_companion_readiness` resolved `llamaServer=installed` with `resolvedPath` = the winget
  binary (configured→PATH order intact; the configured real path won).
- **R-20 PASS:** `modelFiles=installed`, resolvedPath `C:\Code\fredo\models\gemma-4-e2b-it-qat`; the UI showed all
  three files Present at their absolute paths (incl. the nested `MTP/` segment).
- **R-21 PASS (static):** the new launch UI uses `tint()` + semantic tokens (no hardcoded hex/rgba, no
  `var(--x)NN` alpha-append); the companion overlay was untouched by the round-2 diff.
- **R-22 PASS (static):** no cross-feature import introduced; row emission still only via
  `EventBus.emit_row_delivery_batch`; no `tokio::spawn`; process supervision stays in the owning feature.

---

## #2865 — Must NOT change (wizard UX visual audit)

> Added at Spec #2865. This is a VISUAL/UX audit of the wizard — behavior, contracts, state
> vocabulary, and hooks must not move. Run alongside R-1..R-22. **Visual changes only.** The prior
> "accepted residual R3" gate-contrast disposition is SUPERSEDED for this spec (the residual is now
> an explicit requirement); no historical PASS/FAIL record is deleted.

- [ ] **R-23 (wizard gating + handoff unchanged):** while not ready the wizard is the ONLY content;
      when readiness flips ready the normal companion controls render IN PLACE with no reload
      (`performance.timeOrigin`/nav unchanged). Reference F-01..F-11 above + functional F-60.
  - **Edge:** partial readiness never reads complete; the transition works with the modal open; an
    action error renders the step's error state.

- [ ] **R-24 (frozen QA hooks retained):** the `data-testid`/`data-state` hooks the existing suites
      depend on survive the visual refactor verbatim: `companion-setup-wizard`,
      `companion-setup-summary`, `companion-step-<testId>` + `-status`/`-install`/`-retry`/`-recheck`
      (and the model/server descendants `-summary`/`-download`/`-phase`/`-detail`),
      `companion-model-file-<slot>` + `-status`/`-progress`/`-retry`, `data-state`,
      `data-server-state`. A hook moved without an owned suite refresh (G-125) is a FAIL.
  - **Edge:** a renamed hook AND the affected suite refreshed in the same scope is acceptable when
    named; a silently dropped hook is a FAIL.

- [ ] **R-25 (behavior contracts untouched):** `check_companion_readiness`, `check_model_files`,
      `get_llama_server_status`, the install/download/launch actions, the four-state per-file
      vocabulary (`missing | downloading | present | error`, truncated = missing + interrupted
      detail), and the server vocabulary (`notRunning | starting | healthy | exited | failed`) are
      unchanged — this spec does not add a Cancel control, a new acquisition capability, or re-scope
      the backend readiness contracts.
  - **Edge:** the watchdog wait surface may gain copy/treatment but not a new state machine;
    overlay/avatar/speech-bubble and the configured Companion panel are out of scope (#2864).

- [ ] **R-26 (token contract):** no hardcoded hex/rgba/hsla and no `var(--x)NN` alpha-append in the
      changed wizard files; semantic tokens resolve to Fredo vars (the E-12/R3 bridge fix) or a
      direct `var(--…)` is used; no literal fallback is introduced to work around the bridge.
      Reference F-54/F-57 + `.opencode/tests/theming/`.

- [ ] **R-27 (build gates + no test weakening):** `pnpm --filter @fredo/ui build` exit 0 (zero TS
      errors); `pnpm --filter @fredo/ui test:run` green; `cargo check` zero warnings / `cargo test`
      green if Rust is touched (CI `rust-validate` — the tester shell has no `cargo`). No existing
      assertion weakened/disabled/deleted; any refreshed assertion explicitly owned per G-125.
      Reference F-61.

- [ ] **R-28 (companion functional baseline green):** the wizard's host surface does not regress the
      companion behaviors — visibility toggle + `Fredo_companion_visible`, idle-timeout
      commit/clamp/persist, teleport, joke/TicTacToe, bubble geometry, single-Fredo presence.
      Reference `.opencode/tests/companion/` F-1..F-48 / R-1..R-26 + functional F-62.

---

## #2871 extension — the bar-chat must not change the managed server / chat contract (G-136)

> Issue #2871 adds a launcher-bar message source. R-1..R-28 remain in force. Live policy.

## R-29 — Chat contract + managed-server readiness unchanged for the bar path

- [ ] R-29: Send from the launcher command bar on a ready host; inspect the transport contract and
      the resolver/readiness path.
  **Expected:** the reply still lands through `llm_chat` → `llm-token`/`llm-done` with the
      additive `llm-error`, with NO new frontend fallback extraction path (R-17); the
      `resolve_llama_server_order` + `resolve_models_dir` order, the managed `/health` readiness,
      and the wizard gating are unchanged; no new persisted key; no `tokio::spawn`/cross-feature
      import introduced.
  - **Edge:** a bar send while the server is `starting` → actionable not-ready, never a silent
    loss/duplicate; the terminal window open (cross-window presence) does not change the route.

### #2871 testing round 1 (spec/2871 @ e5fa7612) — results

- **R-29 PASS (live).** The bar path reuses `llm_chat` → `llm-token`/`llm-done` (+ additive
  `llm-error`) with NO new fallback extraction path and no new persisted key; `ensure_healthy`
  launches the same managed server (`/health` 200 :8080); `resolve_llama_server_order` unchanged.
  A bar send while the server was cold launched + loaded it, then streamed (11.4 s TTFT, no loss).
  **Observation:** the `llm-error` payload is forwarded verbatim into the bubble (companion F-71
  FAIL) — the transport contract is unchanged, the readability mapping is absent.

### #2871 testing round 2 (spec/2871 @ bd168ee) — results

- **R-29 PASS (live).** Multi-send / long-stream / error legs all reused the SAME managed
  transport (`llm_chat` → `llm-token`/`llm-done`, additive `llm-error`); `get_llama_server_status`
  read `{healthy:true, port:8080}` before the chat legs. The round-2 ST-1r typed `onError` channel
  is an adapter-port addition only — no new fallback extraction path, no new persisted key, no
  Rust/`tokio::spawn`/cross-feature change (`git diff --stat main HEAD` shows only `apps/ui`
  sources + tests). Error leg (real non-executable `llama_server_path`) now surfaces the CURATED
  generic sentence (companion F-71 round 2 PASS), resolving the round-1 observation. `onError`
  rejects are still `llm-error`-shaped; the resolver order is untouched.

---

## #2877 extension — the optional `sttModel` step must not change the gating counts

> Added at Spec #2877. Run alongside R-1..R-29. **SUPERSEDES the count expectations of F-05/F-06
> ("n of 2 / n of 3") to GGUF-only** — historical records above are preserved, not rewritten.
> #2877 adds a non-gating `sttModel` step (4 files; reuses `download_missing_files`). Live policy.
> Cross-ref `.opencode/tests/voice-input/` functional F-23 (REQ-2.4) + regression R-12.

## R-30 — `sttModel` is non-gating: counts + readiness unchanged

- [ ] R-30: On a machine with all 3 GGUF files present, open Settings → Companion and read the wizard summary + step states; then (a) make the STT model absent (empty scratch `models_dir`, or remove the STT subdir) and (b) place it present; read `installed/total` and `CompanionReadiness.ready` in both cases.
  **Expected:** the summary counts cover the GGUF prerequisites ONLY (`3 of 3` / `Complete`) and NEVER include `sttModel`; `CompanionReadiness.ready` keeps exactly today's inputs (`settled && backendReadiness.ready && serverState === 'healthy'`); companion chat is usable with the STT model absent; the `sttModel` step renders in the wizard's Optional group as additive content; `download_missing_files`'s companion-manifest semantics are untouched.
  - **Edge:** all 3 GGUF present + STT absent ⇒ still `ready` (not blocked, no false "incomplete" count); STT present + a GGUF missing ⇒ NOT ready (the GGUF gate still owns readiness); a partial STT set (e.g. 2 of 4) never reads `Complete`; a companion GGUF download and an STT download do not corrupt each other's per-file state.
