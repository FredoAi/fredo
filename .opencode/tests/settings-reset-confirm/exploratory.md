# settings-reset-confirm — Exploratory

> Unscripted edge/failure probes for the **Settings reset / destructive-confirmation /
> section-status** retained slice (Spec #3488). A confirmed finding **promotes** to
> `functional.md` as a new `F-` row (keep the origin note).
>
> **Row ids E-1 .. E-8 are PROVISIONAL (G-549):** new feature domain (folder absent at the
> spec tip `e550e373`, 2026-12-17 — directory read). Re-read the folder tail before promoting.

- [x] **E-1: Double-open / rapid trigger.** Activate a destructive trigger twice in quick
  succession: at most one dialog opens, no stacked dialogs, at most one action on confirm.

- [x] **E-2: Reset then immediate edit.** Activate a per-control reset and immediately edit
  the same control before the write settles — the latest attempt wins; no stale saved/error
  state overwrites the newer outcome; the persisted value matches the last edit.

- [ ] **E-3: Reset / confirm with the section unmounted mid-write.** Trigger a reset, switch
  to another Settings section before the write resolves — no console error, no crash, the
  write settles and the persisted value is coherent on return.

- [x] **E-4: Failed write then cancel / dismiss.** With the forced-failure lever set + probed,
  confirm a dialog so its inline error appears, then cancel/re-open: the ack state is reset on
  open, the stale error is cleared, the dialog is usable again.

- [ ] **E-5: Theming affordance extremes.** (a) Diverge many tokens; (b) type a blank/very
  long preset name; (c) save a name colliding with a built-in; (d) switch preset while the
  affordance is open; (e) Discard with keyboard only. The affordance never traps focus, never
  blocks the preset `<select>`, and clears on a preset change.

- [x] **E-6: Telemetry loading extremes.** Throttle/slow the initial read (or open the
  section immediately after a theme switch): the skeleton stays until the read settles, no
  flash of empty card, no console error, controls land with the persisted values.

- [ ] **E-7: Confirmation focus fallback.** Open a confirmation from a trigger and then make
  the trigger disconnected (e.g. re-render the section) before closing: focus returns to the
  section `<h2>` instead of throwing; no keyboard trap.

- [x] **E-8: Reset while another control is in flight.** Reset one Telemetry control while
  another write is saving; each control's error/feedback stays attributed to its own `source`
  (`TelemetrySettingSource`); the section status region announces the latest outcome only.

---

## Round 1 execution log — 2026-12-17, served tree `spec/3488 @ 65bd504`

- **E-1 PASS** — `settings-telemetry-purge` clicked twice synchronously: exactly ONE
  `[role="alertdialog"]` (`settings-telemetry-purge-confirm`), `document.activeElement` =
  `settings-telemetry-purge-confirm-cancel`; Escape closed it.
- **E-2 PASS** — retention `30`, then `telemetry-retentionDays-reset` clicked and the select
  immediately changed to `14` before the write settled: visible value `14`, feedback `Saved`,
  no error, reset enabled; DB `tracing.retention_days` = `14` (latest attempt won).
- **E-4 PASS** — lever set + probed (`string:forced settings write failure probe-3488`), purge
  dialog acked + confirm: inline `settings-telemetry-purge-confirm-error` rendered
  `Couldn't save this setting: forced settings write failure probe-3488` (`role=alert`), dialog
  stayed open, `telemetry_purge` never invoked; Cancel then re-open: ack unchecked, confirm
  disabled, stale error cleared, focus on Cancel.
- **E-5 PARTIAL (not ticked)** — (b) blank name: Save disabled, no invented error; (d)
  preset switch while the affordance is open applies immediately and clears it. (a) many
  tokens, (c) name colliding with a built-in, (e) discard via keyboard only: not driven.
- **E-3 / E-6 / E-7 / E-8 NOT DRIVEN this round** — the unmount-mid-write, throttled-read,
  live disconnected-trigger re-render and concurrent-write probes were not executed live; the
  h2 focus fallback for a disconnected trigger is pinned by the unit test
  (`SettingsSectionPrimitives.test.tsx` "returns focus to the section h2 when the reset
  trigger is disconnected on close", passed) and the live theme-defaults confirm fell back to
  the section `h2` when the trigger unmounted.
- No NEW exploratory finding beyond the QA-plan rows; the two failing clauses (F-2 / F-30) and
  the red doom suite (F-22) came from the functional/regression rows and were recorded there.

---

## Round 2 execution log (RETRY) — 2026-12-17, served tree `spec/3488 @ 1206a3c`

- **E-6 PASS (fresh)** — second open of Settings → Telemetry captured a MutationObserver
  record: `telemetry-settings-loading` seen at +1073 ms, gone at +1214 ms (`role=status`,
  `aria-busy=true`, `aria-label="Loading telemetry settings"`, 18 bars), the section status
  region mounted while loading (`role=status`, `aria-live=polite`, empty text); the six
  controls landed with the persisted values (retention `30` after reload, aggregation `60`);
  no console error.
- **E-8 PASS (fresh)** — while tracing was OFF (tracing write settled), the retention and
  aggregation resets wrote independently with their own per-source feedback
  (`telemetry-retentionDays-feedback` = `Saved`, then `telemetry-aggregationWindow-feedback` =
  `Saved`) and the section status region announced the latest outcome only; the lever-driven
  retention failure rendered at `telemetry-retentionDays-error` only and did not mask the
  tracing row's later `Saved`.
- **E-3 / E-5 / E-7 unchanged** — not re-driven this round (no code path touched since
  round 1; round-1 receipts stand).
