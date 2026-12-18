# background-capture — #3497 Background capture section extension (Agent & data redesign)

> Extension of the **background-capture** feature domain for pipeline feature **#3497** (the
> Background capture section of the #3471 Settings section design language). These rows extend
> `functional.md` — the executable checklist for the Login-entry / capture pane rebuilt onto the
> shared section primitives. Row ids `BC3497-n` are PROVISIONAL (G-549; re-read the folder tail
> before promoting).
>
> Rows map to the `## QA Expert` QA Plan in `.opencode/tmp/3497/triage.md`. Owning sub-task: **ST-2**
> (Background capture carrier `apps/ui/src/applications/ingest/IngestAutostartSettings.tsx`).
>
> **Verification policy: live** — rendered-webview receipts on the served tree at the `Tested
> commit:`, plus the committed registry instruments in this folder. This feature ships **NO
> telemetry producer** — no `telemetry_spans` leg for these rows (G-256 / G-596).
>
> **Tree condition (G-443):** live rows on the built served tree at the `Tested commit:`; structural
> rows on the pristine committed tree at the same commit.
>
> **Binding surfaces (landed #3471 foundation):** the SHELL's `<h2 data-testid="settings-section-heading">`
> names the section; the `variant="description-only"` `SettingsSectionHeader` branch renders ONLY the
> description `Text` (NO title element), so the section's own hook is
> `settings-ingest-section-description`, **never** `settings-section-title`. Also
> `SettingsSectionGroup`, `SettingsSettingRow`, `SettingsLoadingSkeleton`, `SettingsEmptyState` /
> `SettingsErrorState`, `SettingsStatusRegion`. Section testids: `settings-ingest-autostart-section`,
> `settings-ingest-autostart-toggle` (`… input`), `settings-ingest-loading`,
> `settings-ingest-unavailable`, `settings-ingest-autostart-error`, `settings-ingest-status`,
> `settings-ingest-autostart-help`, `settings-ingest-capture-status`,
> `settings-ingest-capture-detail`, `settings-ingest-autostart-timing`.
> The RETIRED hooks `settings-ingest-autostart-toggle-skeleton` (loading surface replaced by the
> shared `SettingsLoadingSkeleton`, capability retained — C5), `settings-ingest-autostart-status`
> and `settings-ingest-daemon-status` appear NOWHERE.
>
> **Backend force lever (G-648 — lever-then-read, never "at fresh boot the line reads X"):** the
> capture line comes from a `stream_health` read, so the only lever that moves it is the BACKEND's:
> restart the isolated env with
> `dev-env.ps1 -Action Up … -EnvVar "FREDO_STREAM_HEALTH_FORCE=<value>"`. One force value per env
> restart (one env per issue, G-316). A FRONTEND force token is NOT a lever for this pane. **The
> post-fix round spends exactly ONE restart, at `FREDO_STREAM_HEALTH_FORCE=ingest-down`** — the only
> value that renders `Capture: Not running` plus the reason sentence with the app still up. `degraded`
> renders the SAME treatment and `down` is unreachable by construction (`captureStatus.ts:85-89` maps
> it to `unknown`), so neither is spent. The forced world lives on its OWN row, **BC3497-6**, so a
> lever-blocked leg never gates the section row.

## Section structure (AC1 / ST-2)

- [ ] **BC3497-1 (AC1 / ST-2) — Background capture renders through the shared primitives with exactly
      ONE heading, and the two-register copy is preserved.** Open Settings → Agent & data →
      Background capture; DOM-snapshot the region.
  **Expected:** exactly ONE heading names the section — the shell's `settings-section-heading` `<h2>`
  reading `Background capture` — plus the section's OWN description line
  `settings-ingest-section-description`; NO node carries `settings-section-title`; the
  login-entry switch row renders via the shared row primitives with
  `settings-ingest-autostart-toggle` (`… input`) and help `settings-ingest-autostart-help`; the
  capture-status group renders `settings-ingest-capture-status` / `settings-ingest-capture-detail`
  through the shared group primitive; the permanent scope sentence sits OUTSIDE the live region.
  **fails if:** a duplicate `Background capture` `<h3>` or a bespoke heading remains, the shell
  heading testid is absent, `settings-section-title` is asserted, the retired
  `settings-ingest-autostart-status` id returns, or the copy collapses the capture/login-entry
  registers.
  **Differs from (G-476):** the pre-redesign world paints its own heading/label markup (a duplicate
  `<h3>`); a defect that keeps it reads TWO label nodes, and a copy defect reads the retired
  `Background capture: On/Off` strings.
  - **Edge:** platform-unavailable state; long path in a detail sentence; narrow window.

## States driven lever-then-read (AC3 / ST-2)

- [ ] **BC3497-2 (AC3 / ST-2) — the loading window, the neutral unavailable block, exactly ONE settled
      live region, and the retired hooks absent.** Open the section immediately and capture it with a
      bounded poll until the switch settles; read the SETTLED region; resolve the unavailable block;
      check the retired hooks' absence. (The capture line's FORCED world is its OWN row, **BC3497-6**;
      the ingest write-failure receiver is asserted on **SV3497-1**.)
  **Expected — loading:** the shared `SettingsLoadingSkeleton` bound by `settings-ingest-loading`
  (`role="status"` + `aria-busy="true"`) renders while the reads are unresolved and is gone once they
  settle; the pane is never blank; the RETIRED `settings-ingest-autostart-toggle-skeleton` appears
  NOWHERE (settled — the shared skeleton replaces it, capability retained). The section's status
  region `settings-ingest-status` announces politely/atomically (`aria-live="polite"` +
  `aria-atomic="true"`) and carries NO `aria-busy`: the shared `SettingsStatusRegion` is consumed
  VERBATIM and exposes only `message`/`tone`/`testId`, so the busy state is carried by the loading
  skeleton, NOT the region (same posture as the shell and the select recipe). During the loading
  window the skeleton AND the region may BOTH expose a `status` role; the "exactly ONE live region"
  contract holds in the SETTLED state, once the reads have resolved.
  **Expected — neutral unavailable:** the unavailable-platform state renders the NEUTRAL
  `settings-ingest-unavailable` block with the shipped sentence (NOT an error), the toggle row stays
  MOUNTED and disabled, and `settings-ingest-autostart-timing` is the one testid ABSENT there.
  **Expected — retired hooks absent (settled):** `settings-ingest-autostart-toggle-skeleton`,
  `settings-ingest-autostart-status` and `settings-ingest-daemon-status` appear NOWHERE.
  **fails if:** the pane is blank while loading, the settled state carries more than ONE live region, a
  retired hook is still asserted, or the unavailable state renders as an error.
  **Differs from (G-476):** the pre-redesign world renders an empty pane with a bespoke skeleton and an
  untestid'd `role="status"` region; the correct world renders the shared skeleton + the ONE settled
  region — the readings differ.
  - **Edge:** the unavailable state needs a platform where the session query is unavailable; the settled
    region is read after the reads resolve; the retired hooks are checked in the settled state.

- [ ] **BC3497-6 (AC3 / ST-2) — the capture line's FORCED world (`ingest-down`), driven by ONE backend
      restart.** Lever (G-648, BACKEND, one force value per restart): restart the isolated env with
      `-EnvVar "FREDO_STREAM_HEALTH_FORCE=ingest-down"` — the ONLY value the round spends (see the
      header note); read the capture line LEVER-THEN-READ, never "at fresh boot". Command (verbatim,
      from the round-1 verdict): `powershell -File .opencode/scripts/dev-env.ps1 -Action Down -EnvId
      spec3497`, then `-Action Up -Spec 3497 -EnvId spec3497 -EnvSlot 50 -RequireIsolation -EnvVar
      "FREDO_STREAM_HEALTH_FORCE=ingest-down" -TimeoutSecs 420`.
  **Expected:** `settings-ingest-capture-status` reads `Not running` and `settings-ingest-capture-detail`
  carries the reason sentence with the app still up; the login-entry switch row stays MOUNTED.
  **fails if:** the line is inferred from a fresh boot (no force value set), `ingest-down` reads the
  running line, or the reason sentence is absent.
  **Differs from (G-476):** at `ingest-down` the correct world reads the not-running line while the
  no-lever world reads the running line — the reading differs.
  - **Edge:** one force value at a time; each restart is a 3–5 min cold boot. A restart the round cannot
    spend leaves THIS row **UNVERIFIED** — it must NEVER gate BC3497-2.

## Retention + a11y + pin (AC4 / AC5 / ST-2)

- [ ] **BC3497-3 (AC4 / ST-2) — retention: every Background capture anchor resolves and every label /
      copy string is byte-identical.** Read `settingsCatalog.ts` for the `ingest` entry (the DERIVED
      set — G-509) and resolve each anchor on the rendered tree; read the pane's text.
  **Expected:** the catalogue lists `Start background capture when I sign in`
  (`anchorTestId: settings-ingest-autostart-toggle`) and `Capture status`; both anchors resolve; the
  login-entry truth is stated by the switch's `checked` state + the `settings-ingest-autostart-timing`
  line (the retired `settings-ingest-autostart-status` line is absent); the section root's text does
  NOT contain the literal `Background capture` — the SHELL owns the
  `<h2 data-testid="settings-section-heading">Background capture</h2>`, which sits OUTSIDE
  `settings-ingest-autostart-section` (REQ-1.2) — and instead carries the description-only header
  `settings-ingest-section-description` reading `Capture agent activity even when no Fredo window is
  open.`.
  **fails if:** an anchor no longer resolves, the toggle / capture-status control is dropped, the
  literal `Background capture` reappears inside the section root, or a retired string/id returns.
  **Differs from (G-476):** base named (G-550); a reinstated status line reads a hit where the correct
  world reads absence.
  - **Edge:** disabled/incomplete platform state; long copy wrap.

- [ ] **BC3497-4 (AC4 / ST-2) — perceptual a11y rows on the Background capture controls.**
      Judge the single-sourced rows on the capture switch in dark classic AND light default.
  **Expected — A11Y-FOCUS:** drive the explicit focus action (G-629) on `settings-ingest-autostart-toggle`
      (`input`); the focused switch's control track shows a computed indicator difference resolving
      from the theme focus token via the `system.ts` `slotRecipes.switch` mapping, never the stock gray.
  **Expected — A11Y-TARGET-SIZE:** the switch's interactive control track and root measure ≥ 24×24 CSS
      px by `getBoundingClientRect()` (G-645); a decorative glyph MUST NOT fail.
  **Expected — A11Y-REDUCED-MOTION:** the skeleton pulse + switch transition carry a reduce
      suppression in the loaded CSSOM with the owning unit pins green.
  **fails if:** no indicator difference; the stock gray ring; a control < 24 in either dimension; a
      suppression absent while an animation runs.
  - **Edge:** measure target size once (theme-independent).

- [ ] **BC3497-5 (AC2/AC5 / ST-2) — `[pin]` the rendered design direction on Background capture.**
  **Expected:** every named trait of the pinned direction resolves on the rendered rows/switch/status
  group (primitive scale + typography; state is word + shape + tint, never colour alone).
  **fails if:** a rendered value is the framework's stock default where the direction names a trait,
      or a trait is unobservable (G-644).
  - **Edge:** assert on rendered values, not source text; reconcile the direction name at convergence.

## Regression

- [ ] **BC3497-R1 (AC5 / ST-2) — retained Background capture behaviour is unchanged.** The
  `"<exe>" --background` login-entry write path, the disable/legacy-migration/foreign-preservation
  semantics, the capture-status independence from the login-entry boolean, and the two-register copy
  contract are unchanged; `functional.md` F-0..F-12 and `regression.md` stay green; the committed
  instruments (`registry-entry.ps1`, `launch-background.ps1`) run unchanged. No existing assertion is
  weakened/deleted (a refreshed assertion owned per G-125).
  **fails if:** a login-entry semantic changes, the capture line is used to infer the sign-in state,
  or a suite is renamed/removed.
