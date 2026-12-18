# postgres-config — #3497 Database section extension (Agent & data redesign)

> Extension of the **postgres-config** feature domain for pipeline feature **#3497** (the Database
> section of the #3471 Settings section design language). These rows extend `functional.md` — the
> executable checklist for the Database section rebuild onto the shared section primitives. Row ids
> `PG3497-n` are PROVISIONAL (G-549; re-read the folder tail before promoting).
>
> Rows map to the `## QA Expert` QA Plan in `.opencode/tmp/3497/triage.md`. Owning sub-task: **ST-3**
> (Database carrier `apps/ui/src/applications/settings-app/components/PostgresSettings.tsx`).
>
> **Verification policy: live** — rendered-webview receipts on the served tree at the `Tested
> commit:`. This feature ships **NO telemetry producer** — no `telemetry_spans` leg (G-256 / G-596).
> The pre-existing `functional.md` F-2/F-3/F-12 `telemetry_spans` legs are unrelated to the section
> redesign and stay as they are; the redesign rows below ride rendered-webview receipts only.
>
> **Tree condition (G-443):** live rows on the built served tree at the `Tested commit:`; structural
> rows on the pristine committed tree at the same commit.
>
> **Binding surfaces (landed #3471 foundation):** the SHELL's `<h2 data-testid="settings-section-heading">`
> names the section; the `variant="description-only"` `SettingsSectionHeader` branch renders ONLY the
> description `Text` (NO title element), so the section's own hook is
> `settings-postgres-section-description`, **never** `settings-section-title`. Also
> `SettingsSectionGroup`, `SettingsSettingRow`, `SettingsControlField`, `SettingsAdvancedDisclosure`
> (SECTION-SCOPED `settings-postgres-advanced` / `-trigger` / `-content`), `SettingsResetButton`,
> `SettingsLoadingSkeleton`, `SettingsEmptyState` / `SettingsErrorState`, `SettingsDestructiveConfirm`.
> Section testids:
> `settings-postgres-section`, `settings-postgres-status`, `settings-postgres-password`,
> `settings-postgres-port-mode` (`settings-postgres-port-mode-auto` / `-fixed`),
> `settings-postgres-port-input`, `settings-postgres-port-error`,
> `settings-postgres-log-verbosity`, `settings-postgres-apply`, `settings-postgres-apply-result`,
> `settings-postgres-empty`, `settings-postgres-load-error`,
> `settings-postgres-reset`, `settings-postgres-reset-dialog` (+`-ack` / `-cancel` / `-confirm` /
> `-error`), and the per-field resets `settings-postgres-port-mode-reset` / `-port-reset` /
> `-verbosity-reset` / `-reset-section`.

## Section structure (AC1 / ST-3)

- [ ] **PG3497-1 (AC1 / ST-3) — Database renders through the shared primitives with exactly ONE
      heading.** Open Settings → Agent & data → Database; DOM-snapshot the region.
  **Expected:** exactly ONE heading names the section — the shell's `settings-section-heading` `<h2>`
  reading `Database` — plus the section's OWN description line
  `settings-postgres-section-description`; NO node carries `settings-section-title`; level-1
  controls render through the shared row primitives — `settings-postgres-password`,
  the Port-mode radiogroup (`settings-postgres-port-mode-auto` / `-fixed`) and
  `settings-postgres-port-input`, `settings-postgres-apply`, `settings-postgres-reset` — and the
  status strip `settings-postgres-status` is preserved.
  **fails if:** a duplicate `PostgreSQL store` `<h3>` or a bespoke heading/padding wrapper
  (`p={0}`/unstyled) paints, the shell heading testid is absent, `settings-section-title` is asserted,
  or a listed control is missing/renamed.
  **Differs from (G-476):** the pre-redesign world keeps its own `<h3>PostgreSQL store</h3>` and
  padding wrapper; a defect that duplicates the heading reads TWO heading nodes here.
  - **Edge:** dirty vs clean drafts; invalid port; narrow restored window.

## Advanced disclosure (AC2 / ST-3)

- [ ] **PG3497-2 (AC2 / ST-3) — Log verbosity lives under Advanced and is applied in the SAME Apply
      batch.** With Advanced collapsed, read the controls; activate `settings-postgres-advanced-trigger`;
      change Log verbosity from `info` to a non-default and activate `settings-postgres-apply`; read
      `pg_config_get`.
  **Expected — collapsed (MEASURED form):** level-1 shows password / Port mode / Port / Apply / Reset
  database and NOT `settings-postgres-log-verbosity` as an operable control;
  `settings-postgres-advanced-content` is PRESENT in the DOM carrying the `hidden` attribute (the
  shipped primitive test measures present-with-`hidden`, `SettingsSectionPrimitives.test.tsx:352-371`).
  **Expected — expanded:** `settings-postgres-advanced-content` no longer carries `hidden` and holds
  `settings-postgres-log-verbosity` (a themed select, never an unstyled native `<select>`); after Apply
  the cluster restarts with the new verbosity and `pg_config_get` reads it — i.e. the advanced field was
  included in the SAME batch (exactly ONE `settings-postgres-apply` exists; no second Apply/Save).
  **fails if:** the collapsed content is asserted ABSENT from the DOM (that reddens a correct
  implementation), Log verbosity is operable at level-1, the Advanced content omits it, a SECOND
  Apply/Save exists, or the changed advanced field is not committed by the batch.
  **Differs from (G-476):** a defect that drops the advanced field from the batch leaves
  `pg_config_get` at `info` after Apply while the correct world reads the new value.
  - **Edge:** Apply disabled while the draft is clean or invalid; Advanced toggled while Apply is
    pending (pane busy/disabled).

## Reset + destructive confirm (AC2 / ST-3)

- [ ] **PG3497-3 (AC2 / ST-3) — Reset database uses the ONE shared destructive confirm; default
      resets never reset the cluster.** Activate `settings-postgres-reset`; read the dialog. Separately
      activate each default reset (`settings-postgres-port-mode-reset`, `-port-reset`,
      `-verbosity-reset`, `-reset-section`) and observe the cluster.
  **Expected — reset database:** exactly one `settings-postgres-reset-dialog` (`role="alertdialog"`
  `aria-modal="true"`), INITIAL FOCUS on `settings-postgres-reset-cancel`, confirm
  (`settings-postgres-reset-confirm`) DISABLED until `settings-postgres-reset-ack` is checked, a
  consequence sentence naming permanent deletion with no backup, focus returns to the trigger on
  confirm / cancel / Escape.
  **Expected — default resets:** every default reset writes only the FORM default (port mode `auto`,
  port cleared, verbosity `info`) and never invokes `reset_postgres_database` (cluster postmaster
  start time and stored rows unchanged); the reset control is disabled at its default.
  **fails if:** the confirm is enabled before ack, initial focus is on the destructive confirm, focus
  is lost to `body`, `Reset database` is used as a default reset, or a default reset wipes the cluster.
  **Differs from (G-476):** a defect that routes a default reset through `reset_postgres_database`
  reads a NEW postmaster start time / lost rows; the correct world leaves them unchanged.
  - **Edge:** ack state resets on every re-open; double-activation of confirm invokes at most once;
    a reset while a write is in flight.

## States + validation (AC3 / ST-3)

- [ ] **PG3497-4 (AC3 / ST-3) — loading / not-ready / error states, and inline port validation.**
      Open the section while supervisor state loads (MutationObserver or bounded poll); then pin the
      DISCOVERED env-bound port as the fixed port and Apply — read `ports.mcp` from the env's own
      manifest (`.opencode/tmp/envs/<envId>/manifest.json`; `spec3497` = `16491`, the MCP-bridge port
      the app already binds), NEVER the legacy SHARED-profile `9223`/`4318` (this isolated slot does
      not hold them, so no collision would occur); then set an out-of-range port (`0`).
  **Expected — loading:** the shipped status-strip skeleton renders while config/supervisor state load,
  drafts mounted and disabled; the pane is never blank.
  **Expected — not-ready (LEVER NAMED):** a NOT-READY supervisor after a SUCCESSFUL read renders the
  NEUTRAL empty state `settings-postgres-empty` carrying the shipped `Database is not ready.`, controls
  mounted and disabled — never an error block. **Lever (G-648, restart form):**
  `FREDO_PG_FORCE_START_FAIL=1` (`applications/pg_supervisor/mod.rs:178`) makes the supervisor's
  `start()` fail closed, so `pg_supervisor_status` reports a `failed` state that is not
  `authMismatch` → `classifySupervisor` → `unavailable` → the not-ready world, while `pg_config_get`
  still succeeds (it reads the persisted view). Drive it with the same
  `-EnvVar "FREDO_PG_FORCE_START_FAIL=1"` restart form as the other backend levers.
  (`FREDO_PG_FORCE_AUTH_MISMATCH` is a DIFFERENT seam — `mod.rs:209` — and drives the drifted world,
  not this arm.)
  **Expected — failed read (DEFENSIVE RECEIVER, G-626):** the failed-config-READ arm
  `settings-postgres-load-error` has an UNREACHABLE precondition today — `pg_config_get` is declared
  `-> PgConfigView`, **not** a `Result` (`applications/pg_supervisor/state.rs:1285-1287`), so the
  shipped command cannot report a read failure and `getPostgresConfig()` can only throw on a malformed
  payload. Assert it AS a defensive receiver: the `catch` guard EXISTS (`SettingsErrorState`,
  `role="alert"`, message + next step + Retry) and does NOT hydrate drafts from `DEFAULT_PG_CONFIG` as
  if it were the stored config; driven at unit level. **Gap + follow-up owner:** a `Result`-returning
  read or a read-failure seam is needed to drive it live (candidate follow-up). This unreachable arm
  must NOT gate the reachable not-ready / port-collision arms.
  **Expected — apply failure + validation:** an apply failure renders at `settings-postgres-apply-result`
  with `settings-postgres-port-error` naming the port (the port-collision lever, SV3497-3); an
  out-of-range draft sets `aria-invalid="true"` and renders the inline range-error sentence at
  `settings-postgres-port-input` with `settings-postgres-apply` DISABLED.
  **fails if:** the pane is blank while loading, the not-ready arm renders as an ERROR, the drafts are
  hydrated as if stored on a failed read, an invalid/in-use draft reports success, the error is a toast
  rather than inline, or Apply is enabled on an invalid draft.
  **Differs from (G-476):** the defect world (a false success or a blank pane) differs from the
  correct world (inline failure, Apply disabled).
  - **Edge:** clear the field; stale `FREDO_PG_PASSWORD_FILE`; double-click Apply (one restart).

## Retention + a11y + pin (AC4 / AC5 / ST-3)

- [ ] **PG3497-5 (AC4 / ST-3) — retention: every Database anchor resolves and every label is
      byte-identical.** Read `settingsCatalog.ts` for the `postgres` entry (the DERIVED set — G-509)
      and resolve each anchor on the rendered tree.
  **Expected:** the catalogue lists `Database password`, `Port mode`, `Port`, `Log verbosity`,
  `Apply`, `Reset database` with their `anchorTestId`s (`settings-postgres-password`,
  `-port-mode`, `-port-input`, `-log-verbosity`, `-apply`, `-reset`); every label is byte-identical;
  each anchor resolves (Log verbosity AFTER one Advanced activation — record which).
  **fails if:** an anchor no longer resolves, a label is renamed, or a control (password / port /
  verbosity / Apply / Reset database) is dropped or hidden without a path.
  **Differs from (G-476):** base named (G-550); a dropped control reads a missing element.
  - **Edge:** collapsed-Advanced anchor (disclose); duplicate anchor testids.

- [ ] **PG3497-6 (AC4 / ST-3) — perceptual a11y rows on the Database interactive controls.**
      Judge the single-sourced rows on the Database controls in dark classic AND light default.
  **Expected — A11Y-FOCUS:** drive the explicit focus action (`element.focus()`, programmatic focus
      disclosed — G-629) on the password input, the port input, a Port-mode radio option, the
      verbosity select, Apply and Reset database; each focused control shows a computed
      `outline`/`boxShadow` difference whose colour resolves from the theme focus token via the
      `system.ts` recipe layer (`input` / `slotRecipes.radioCard` / `recipes.button.base`), never the
      framework's stock gray `#a1a1aa` (G-640 / G-365). **The verbosity SELECT is the exception (C2):**
      `chakra.select` is not a framework recipe — `selectRecipe` (`selectStyles.ts:26-30`) paints
      `outline: none` + a 1 px `var(--accent-primary)` box-shadow, so the row scores that SHIPPED
      theme-token ring, NOT a claimed 2 px `var(--accent-strong)` recipe ring.
  **Expected — A11Y-TARGET-SIZE:** each interactive control (password input, port input, the
      Port-mode radiocards' pressable surface, verbosity select, `settings-postgres-apply`,
      `settings-postgres-reset`, each `-reset` icon button) measures ≥ 24×24 CSS px; a decorative
      glyph MUST NOT fail (G-645).
  **Expected — A11Y-REDUCED-MOTION:** the skeleton + dialog transitions carry a reduce suppression in
      the loaded CSSOM with the owning unit pins green.
  **fails if:** no focus-indicator difference appears; the ring is the stock gray; a control measures
      < 24 in either dimension; a suppression is absent while an animation runs.
  - **Edge:** measure target size once (theme-independent); a disabled Apply still ≥ 24×24.

- [ ] **PG3497-7 (AC2/AC5 / ST-3) — `[pin]` the rendered design direction on Database.** Judge the
      design pin in `.opencode/tmp/3497/triage.md` `## UI/UX Expert` on the RENDERED Database surface.
  **Expected:** every named trait resolves on the rendered rows/controls (primitive scale +
      typography), the status strip and the destructive dialog match the sibling sections' treatment.
  **fails if:** a rendered value is the framework's stock default where the direction names a trait,
      or a trait is unobservable (G-644).
  - **Edge:** assert on rendered values, not source text; reconcile the direction name at convergence.

## Regression

- [ ] **PG3497-R1 (AC5 / ST-3) — retained Database behaviour is unchanged.** `DEFAULT_PG_CONFIG`
  (`portMode: 'auto'`, `logVerbosity: 'info'`), the persisted keys, the ONE Apply batch semantics
  (applyPostgresConfig), the write-only password clearing, the port-validation predicate and the
  supervisor restart path are unchanged; the pre-existing `functional.md` F-1..F-13 + `regression.md`
  rows stay green; no existing assertion is weakened/deleted (a refreshed assertion owned per G-125).
  **fails if:** a key/default changes, a second Apply appears, or a suite is renamed/removed.
