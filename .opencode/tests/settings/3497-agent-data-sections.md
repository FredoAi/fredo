# settings — #3497 Telemetry (Agent & data) extension

> Extension of the **settings** feature domain for pipeline feature **#3497** (the Telemetry section
> of the #3471 Settings section design language). These rows extend `functional.md` — the executable
> checklist for the Telemetry section rebuild onto the shared section primitives. Row ids
> `S3497-n` are PROVISIONAL (G-549; re-read the folder tail before promoting).
>
> Rows map to the `## QA Expert` QA Plan in `.opencode/tmp/3497/triage.md`. Owning sub-task: **ST-1**
> (Telemetry carrier `apps/ui/src/applications/home/components/settings/TelemetrySettings.tsx`).
> The Database slice is `.opencode/tests/postgres-config/3497-agent-data-sections.md`; the Background
> capture slice is `.opencode/tests/background-capture/3497-agent-data-sections.md`; the write/error
> contract is `.opencode/tests/settings-save/3497-agent-data-sections.md`; the reset/confirm contract
> is `.opencode/tests/settings-reset-confirm/3497-agent-data-sections.md`.
>
> **Verification policy: live** — rendered-webview receipts (`tauri_webview_dom_snapshot`,
> `tauri_webview_execute_js` DOM / computed-style / geometry reads, `tauri_webview_screenshot`
> attached to the posted `## Tests Runs`) on the served tree at the `Tested commit:`. This feature
> ships **NO telemetry producer** — no `telemetry_spans` leg (G-256 / G-596).
>
> **Tree condition (G-443):** every live row is taken on the built served tree at the `Tested
> commit:` of the round's `## Tests Runs` verdict; structural rows name the pristine tree at the
> same commit.
>
> **Binding surfaces (landed #3471 foundation):** the SHELL's `<h2 data-testid="settings-section-heading">`
> names the section — the `variant="description-only"` `SettingsSectionHeader` branch renders ONLY the
> description `Text` (NO title element; `SettingsSectionPrimitives.tsx:67-74`), so the section's own hook
> is `settings-telemetry-section-description`, **never** `settings-section-title`. Also
> `SettingsSectionGroup`, `SettingsSettingRow`, `SettingsControlField`, `SettingsAdvancedDisclosure`
> (SECTION-SCOPED `telemetry-advanced` / `-trigger` / `-content`), `SettingsResetButton`
> (`SETTINGS_SECTION_RESET_LABEL` = `Reset section to defaults`), `SettingsLoadingSkeleton`,
> `SettingsEmptyState` / `SettingsErrorState`, `SettingsStatusRegion`. Section live region
> `settings-telemetry-status`. **Levers:** the WRITE-failure `window.__fredoForceFailSettingWrite`
> (`SETTINGS_WRITE_FAIL_GLOBAL`, `useSettingsWrite.ts`) and the READ-failure
> `window.__fredoForceFailSettingRead` (`SETTINGS_READ_FAIL_GLOBAL` / `onHostReadFailure`) — set each,
> assert it landed with a SEPARATE probe call returning `string:<the value>`, then drive, then clear.

## Section structure (AC1 / ST-1)

- [ ] **S3497-1 (AC1 / ST-1) — Telemetry renders through the shared section primitives with exactly
      ONE heading.** Open Settings → Agent & data → Telemetry; DOM-snapshot the section region.
  **Expected:** exactly ONE heading names the section — the shell's `settings-section-heading` `<h2>`
  reading `Telemetry` — plus the section's OWN description line
  `settings-telemetry-section-description` (a `Text` line, NOT a heading); NO node carries
  `settings-section-title`; the level-1 controls render inside `SettingsSectionGroup` groups via
  `SettingsSettingRow` — `settings-telemetry-tracing`, `settings-telemetry-metrics`,
  `settings-telemetry-logging` (switches) and `settings-telemetry-retention` (select) with their
  label + description.
  **fails if:** a node carries `settings-section-title`, a bespoke local heading/label node paints a
  second section label, the shell heading testid is absent, the description hook is missing, or a
  level-1 control is not wrapped by a shared row primitive.
  **Differs from (G-476):** the pre-redesign world paints its own heading/label markup; a defect that
  keeps the local label produces TWO label nodes here, and a row asserting `settings-section-title`
  would REDDEN a correct implementation (the description-only branch renders no title element).
  - **Edge:** switch theme mid-section; narrow restored window; long label wrap.

- [ ] **S3497-2 (AC2 / ST-1) — Min Log Level and Aggregation live under Advanced; the level-1
      boundary holds.** With Advanced collapsed, read the rendered controls. Activate
      `telemetry-advanced-trigger`; re-read.
  **Expected — collapsed (MEASURED form):** `aria-expanded="false"`; level-1 shows Tracing / Metrics /
  Logging / Retention / `settings-telemetry-purge`; `telemetry-advanced-content` is PRESENT in the DOM
  carrying the `hidden` attribute (the shipped primitive test measures present-with-`hidden`,
  `SettingsSectionPrimitives.test.tsx:352-371`), and its controls are non-operable/non-visible (a
  `hidden` control is not focusable and takes no click).
  **Expected — expanded:** `aria-expanded="true"`; `telemetry-advanced-content` no longer carries
  `hidden` and holds BOTH `settings-telemetry-log-level` and `settings-telemetry-aggregation`; exactly
  ONE disclosure trigger exists in the section (no nested disclosure).
  **fails if:** the collapsed content is asserted ABSENT from the DOM (that reddens a correct
  implementation), either advanced control is operable at level-1 without activation, `aria-expanded`
  never flips, or a second disclosure nests inside the content.
  **Differs from (G-476):** a defect that leaves both controls operable at the top level reads them BOTH
  interactive while collapsed — the failed world differs from the correct (collapsed, `hidden`) world.
  - **Edge:** collapse/expand repeatedly; a search-anchor jump into a collapsed Advanced control — the
    anchor testid resolves and is FOUND, `focus()` is a no-op on the `hidden` node, and the shell does
    NOT fall back to the `<h2>` (the #3496 NAMED LIMITATION; Architect C1).

## Reset, validation and feedback (AC2 / ST-1)

- [ ] **S3497-3 (AC2 / ST-1) — per-control reset with a datum-bound name; a failed reset RESTORES the
      user value.** Set Retention to `30` (non-default). Read `telemetry-retentionDays-reset`'s
      accessible name and `disabled`; activate it. Then re-set Retention to `30`, set the
      forced-failure lever (assert it landed), and activate the reset again.
  **Expected — success:** the accessible name is datum-bound (`Reset Retention to 7 days`-shaped, NOT
  a bare `Reset`); the reset writes the default immediately (`settings-telemetry-retention` reads
  `7 days`, read-back DB-authoritative) and `telemetry-retentionDays-feedback` settles `Saved`.
  **Expected — forced failure:** the section's previous value is RESTORED (previously persisted value
  unchanged, DB-authoritative read), the non-default value stays visible, and the verbatim
  `Couldn't save this setting: <forced>` renders at the control's own error slot (`role="alert"`).
  **fails if:** the reset name is a bare `Reset`, a failed reset silently discards the user's value,
  or a section-level status is used instead of the row's own slot.
  **Differs from (G-476):** the forced-failure world must read the previous value + an error line;
  a defect that discards anyway reads the default with no error.
  - **Edge:** reset an already-default control (disabled, no write); reset while a write is in flight.

## Loading / error states (AC3 / ST-1)

- [ ] **S3497-4 (AC3 / ST-1) — a loading skeleton renders while the initial read resolves, and a
      forced write failure surfaces inline (never a blank pane, never a swallowed failure).**
      (a) Open Telemetry immediately and capture the section with a MutationObserver (or a bounded
      poll) from activation until the six controls render. (b) With the forced-failure lever set and
      probed, toggle `settings-telemetry-tracing` off→on and read the error slot, the feedback slot
      and `settings-telemetry-status`.
  **Expected — loading:** `telemetry-settings-loading` (`SettingsLoadingSkeleton`, `role="status"`
  `aria-busy="true"`) is present before the read resolves and GONE once the controls render; the
  section is never `null`/empty.
  **Expected — failed READ** (lever `window.__fredoForceFailSettingRead`, probed): the explicit
  `settings-telemetry-load-error` renders with a next step and the controls are NOT shown as if they
  held defaults; the UNSET-read lever does NOT render it (green-green control).
  **Expected — empty:** a SUCCESSFUL read with all four counters zero renders the neutral
  `settings-telemetry-empty`, Purge All Telemetry stays available, and `settings-telemetry-stats`
  carries the retained stats readout in both the zero and non-zero states; a FAILED stats read renders
  `telemetry-stats-error` instead of zero figures.
  **Expected — write error:** the verbatim `Couldn't save this setting: <forced>` renders at
  `telemetry-tracingEnabled-error` (`role="alert"`), NOT `Saved`; the persisted value is unchanged;
  the section's purge button + controls stay present and operable.
  **fails if:** the section renders a blank pane while loading, a failed read shows defaults as if
  stored, a failed write produces no visible error (a silent revert), or the read-error state renders
  while the read lever is UNSET.
  **Differs from (G-476):** the pre-redesign `loadingInitial ? null` world renders an EMPTY pane and
  swallows the failure; the correct world renders the skeleton, the explicit error state and the empty state.
  - **Edge:** hold the read promise pending (skeleton observed); a slow read; the live region is
    persistently mounted (never created with the message).

## Retention + a11y + pin (AC4 / AC5 / ST-1)

- [ ] **S3497-5 (AC4 / ST-1) — retention: every Telemetry anchor resolves and every label is
      byte-identical.** Read `settingsCatalog.ts` for the `telemetry` entry's `settingLabels` (the
      DERIVED set — G-509) and then resolve each anchor on the rendered tree.
  **Expected:** the catalogue still lists `Tracing`, `Metrics`, `Logging`, `Retention`,
  `Min Log Level`, `Aggregation`, `Purge All Telemetry`; each label is byte-identical to the
  pre-redesign value; every anchor resolves at its element class — note that Min Log Level and
  Aggregation declare NO `anchorTestId` (`settingsCatalog.ts:220-228`), so their search jump takes the
  shell's heading fallback unchanged, and this slice adds NO new anchor (G-550 base named).
  **fails if:** an anchor no longer resolves, a label is renamed, or the section lost a control
  (Purge All Telemetry, Retention, Log verbosity equivalents).
  **Differs from (G-476):** the base the pre-change set was read at is named; a defect that drops an
  anchor reads a missing element where the correct world reads the control.
  - **Edge:** collapsed-Advanced anchor found-but-not-focused (disclose); duplicate anchor testids.

- [ ] **S3497-6 (AC4 / ST-1) — perceptual a11y rows on the Telemetry interactive controls.**
      Judge the single-sourced rows (`docs/agentic-pipeline/playbooks/qa-expert.md`, "### Perceptual
      a11y rows (single-sourced)") on the Telemetry controls in dark classic AND light default:
  **Expected — A11Y-FOCUS:** drive the EXPLICIT focus action (`element.focus()` via
      `tauri_webview_execute_js`, programmatic focus disclosed — G-629), NOT a Tab traversal; the
      focused switch/reset/button shows a computed `outline`/`boxShadow` difference from its
      unfocused baseline whose colour resolves from the theme focus token (the `system.ts`
      recipe-layer mapping on `button` / `slotRecipes.switch`), never the framework's stock
      `--chakra-colors-color-palette-focus-ring` (gray `#a1a1aa`) (G-640 / G-365). **The SELECTS are
      the exception (C2):** `chakra.select` is NOT a framework recipe — the shared `selectRecipe`
      (`selectStyles.ts:26-30`) sets `outline: none` plus a 1 px `var(--accent-primary)` box-shadow,
      so the row scores that SHIPPED theme-token ring, NOT a claimed 2 px `var(--accent-strong)`
      recipe ring (the shared-file widening was DECLINED at convergence).
  **Expected — A11Y-TARGET-SIZE:** every interactive control (`settings-telemetry-tracing` /
      `-metrics` / `-logging` control track, `settings-telemetry-retention` select, each
      `telemetry-*-reset` icon button, `settings-telemetry-purge`) measures ≥ 24×24 CSS px by
      `getBoundingClientRect()`; a decorative glyph of the same size (e.g. `LuRotateCcw` 14×14
      `aria-hidden`) MUST NOT fail (G-645: an owned floor on the control root AND its interactive
      track).
  **Expected — A11Y-REDUCED-MOTION:** the skeleton's pulse and the disclosure's chevron/transition
      carry a `@media (prefers-reduced-motion: reduce)` / `_motionReduce` suppression in the loaded
      CSSOM, and the owning unit pins (`SettingsSectionPrimitives.test.tsx`,
      `SettingsSectionStates.test.tsx`) are green.
  **fails if:** no computed focus indicator difference appears; the ring resolves to the stock gray;
      a control measures < 24 in either dimension; a suppression is absent while an animation runs.
  - **Edge:** the live OS-preference flip is undrivable — preference read + CSSOM + unit pin are the
    receipts; measure target size once (theme-independent).

- [ ] **S3497-7 (AC2/AC5 / ST-1) — `[pin]` the rendered design direction on Telemetry.** Judge the
      design pin in `.opencode/tmp/3497/triage.md` `## UI/UX Expert` (direction derived from
      `research/spikes/3469-settings-design-direction.md` §3/§4.2) on the RENDERED Telemetry surface.
  **Expected:** every named trait resolves on the rendered rows/controls — the #3471 primitive scale
      (group stack gap, `SettingsSettingRow` padding, `gap={1}` field stack, `borderRadius="md"`
      controls, Input `size="sm"`, Switch size step) and the §2 typography (label/description/
      feedback/error treatment); the error is a word + `LuCircleAlert` icon, never colour alone.
  **fails if:** a rendered value is the framework's stock default where the direction names a trait,
      the error is colour-only, or a trait is unobservable on the rendered surface (G-644).
  - **Edge:** assert on rendered values (computed style / rect), not source text; reconcile the
    direction name with the UI/UX section at convergence.

## Regression

- [ ] **S3497-R1 (AC5 / ST-1) — retained Telemetry behaviour is unchanged.** The six settings keys and
  their defaults (`tracing.enabled` true, `tracing.metrics_enabled` true, `tracing.logging_enabled`
  true, `tracing.retention_days` `'7'`, `tracing.logging_level` `'INFO'`,
  `tracing.metrics_aggregation_s` `'60'`), the parent-toggle disabled-child logic, the single
  `settings-telemetry-purge` batch and the write path (`apps/ui/src/applications/settings/index.tsx`)
  are byte-unchanged; `settings-telemetry-status` remains ONE persistently-mounted live region.
  **fails if:** a key/default changes, a second live region appears, or an existing assertion is
  weakened/deleted (a refreshed assertion is owned per G-125).
