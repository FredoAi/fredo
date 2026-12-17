# settings-reset-confirm — Exploratory

> Unscripted edge/failure probes for the **Settings reset / destructive-confirmation /
> section-status** retained slice (Spec #3488). A confirmed finding **promotes** to
> `functional.md` as a new `F-` row (keep the origin note).
>
> **Row ids E-1 .. E-8 are PROVISIONAL (G-549):** new feature domain (folder absent at the
> spec tip `e550e373`, 2026-12-17 — directory read). Re-read the folder tail before promoting.

- [ ] **E-1: Double-open / rapid trigger.** Activate a destructive trigger twice in quick
  succession: at most one dialog opens, no stacked dialogs, at most one action on confirm.

- [ ] **E-2: Reset then immediate edit.** Activate a per-control reset and immediately edit
  the same control before the write settles — the latest attempt wins; no stale saved/error
  state overwrites the newer outcome; the persisted value matches the last edit.

- [ ] **E-3: Reset / confirm with the section unmounted mid-write.** Trigger a reset, switch
  to another Settings section before the write resolves — no console error, no crash, the
  write settles and the persisted value is coherent on return.

- [ ] **E-4: Failed write then cancel / dismiss.** With the forced-failure lever set + probed,
  confirm a dialog so its inline error appears, then cancel/re-open: the ack state is reset on
  open, the stale error is cleared, the dialog is usable again.

- [ ] **E-5: Theming affordance extremes.** (a) Diverge many tokens; (b) type a blank/very
  long preset name; (c) save a name colliding with a built-in; (d) switch preset while the
  affordance is open; (e) Discard with keyboard only. The affordance never traps focus, never
  blocks the preset `<select>`, and clears on a preset change.

- [ ] **E-6: Telemetry loading extremes.** Throttle/slow the initial read (or open the
  section immediately after a theme switch): the skeleton stays until the read settles, no
  flash of empty card, no console error, controls land with the persisted values.

- [ ] **E-7: Confirmation focus fallback.** Open a confirmation from a trigger and then make
  the trigger disconnected (e.g. re-render the section) before closing: focus returns to the
  section `<h2>` instead of throwing; no keyboard trap.

- [ ] **E-8: Reset while another control is in flight.** Reset one Telemetry control while
  another write is saving; each control's error/feedback stays attributed to its own `source`
  (`TelemetrySettingSource`); the section status region announces the latest outcome only.
