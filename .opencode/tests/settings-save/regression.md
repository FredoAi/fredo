# settings-save — Regression

> "Must not change" baseline for the **Settings save/apply contract** (Spec #3487): the persistence
> keys/defaults/encodings of Terminal and SQL Studio, the clamp and tolerant parse, the separate
> SQL Studio layout document, the retired save footer + save-context plumbing, and the retained
> Settings shell / static sections.
>
> **Row ids R-1 .. R-12 are PROVISIONAL (G-549):** new feature domain; ids reserved from a tail
> read at the spec tip `6ad9400` (the folder did not exist before this pass); re-read the folder
> tail before promoting. Rows map to the QA Plan `Q-13 .. Q-24` and `Q-19` in
> `.opencode/tmp/3487/triage.md` `## QA Expert`.
>
> **Verification policy: live** for the rendered rows (R-1, R-2, R-3, R-8, R-9); the structural
> rows say so on the row. Rendered-webview receipts are valid on their own — no `telemetry_spans`
> leg (this feature ships no telemetry producer).
>
> **Overlapping prior suites (run alongside):**
> `.opencode/tests/settings/` (shell chrome, grouped IA, search, legacy discovery — its R-3 / R-12 /
> R-19 / R-21 / R-28 save-footer rows are RE-CUT to the retired contract by this same pass),
> `.opencode/tests/settings-credits/regression.md` R-2 (shell-chrome baseline, re-cut),
> `.opencode/tests/theming/` F-12 (chrome re-tint, re-cut), `.opencode/tests/app-window-presentation/`
> (write-through precedent, no Save footer), `.opencode/tests/terminal-presentation-mode/regression.md`
> R-7 / R-8 (terminal defaults re-cut), `.opencode/tests/postgres-config/regression.md` R-7
> (settings shell intact, re-cut).

## R-1 (R-3.1 / ST-4, live) — no Save footer and no `Save` button on any section, with the probe control

- [ ] **R-1.** Visit the nine static sections plus Terminal and SQL Studio (11 sections). On each,
      read the count of `[data-testid*="save"], [data-testid*="footer"]` nodes and the count of
      `button`s whose whitespace-normalised text is exactly `Save`. Before trusting the zero,
      append `<div data-testid="__probe-save-footer"><button>Save</button></div>` to the content
      region, re-run both queries (each MUST rise by exactly 1), remove it, re-count.
  - **Expected:** both counts are 0 on all 11 sections; the probe raises both by exactly 1; the
    `postgres` section's single `settings-postgres-apply` button reads `Apply`, not `Save`.
  - **Fails if:** any section renders a Save button or a save/footer testid node, or the probe
    control does not move the counts (a blind spot is a FAILED DRIVE, not a zero).
  - **Edge:** the probe node appended inside a content-mode pane (credits, apps, companion).

## R-2 (R-3.2 / ST-4, structural) — the retired save-plumbing symbols are absent from `apps/ui/src` live code

- [ ] **R-2 (structural).** Read base: committed tree at the tested tip. Search universe:
      `apps/ui/src/**/*.{ts,tsx}` excluding `__tests__` (report scanned/excluded counts). Pattern:
      `SaveFooter|SettingsSaveProvider|SettingsSaveContext|useSettingsSaveContext|useSettingsSave|registerSave|\bsaveFn\b|\bSaveFn\b|unified Save|save footer|Save footer|Save shim`.
      Also check `apps/ui/src/applications/settings/SettingsSaveContext.tsx` is gone.
  - **Expected:** the ONLY hits are the five named absence-statement comment controls
    (`PostgresSettings.tsx:18,19`, `BackgroundSettings.tsx:10`, `LayoutSettings.tsx:9`,
    `AppPresentationSettings.tsx:41`, `CompanionSettingsPanel.tsx:318`), each byte-identical to its
    tip-`6ad9400` text; the module file is absent; no import/JSX/call/export of a retired symbol.
    In the `__tests__` universe every hit is a negative assertion or a comment — a positive use is
    a FAIL.
  - **Fails if:** any other production file matches, the module file still exists, one of the five
    controls was edited, or a test file positively uses a retired symbol.
  - **Edge:** `.opencode/tests/**` and `research/**` are outside the universe (they spell the
    tokens legitimately); state the covered vocabulary and the uncovered remainder (G-445).

## R-3 (R-3.1 / ST-4, structural) — the Settings shell mounts no provider/footer; retained shell pins green

- [ ] **R-3 (structural).** Read `apps/ui/src/applications/settings-app/components/SettingsSurface.tsx`
      and run `SettingsSurface.retention.test.tsx` + `SettingsSurface.theming.test.tsx` via
      `run-exitcode.ps1`.
  - **Expected:** EXITCODE=0; `SettingsSurface.tsx` contains none of `SaveFooter`,
    `SettingsSaveProvider`, `useSettingsSave`, `SettingsSaveContext`; the discovery filter,
    `<SettingsSidebar`, `<SettingsSectionShell` and `export const SettingsSurface` non-vacuity
    pins are present; the `AUDITED_FILES` zero-literal guard is intact (the four footer-token
    assertions removed or re-homed, never the guard).
  - **Fails if:** the shell still mounts a provider/footer, a retained pin is missing, the
    zero-literal guard was weakened, or the suite is red.
  - **Edge:** a re-cut is an INVERSION of the Save-shim pins (G-526), never an annotation beside
    the old claim (G-555).

## R-4 (R-1.8 / ST-2, structural) — Terminal persistence contract unchanged

- [ ] **R-4 (structural).** Read `apps/ui/src/applications/terminal/settings.ts` and confirm the
      file is unchanged from tip `6ad9400`; run the Terminal unit suite
      (`TerminalSettings.test.tsx`, re-cut).
  - **Expected:** `WORK_DIR_KEY = 'terminal_work_dir'`; `DEFAULT_CLI_KEY = 'terminal_default_cli'`;
    the value domain is `shell` | `opencode` | `copilot` (`normalizeKind`, `DEFAULT_KIND`); the
    one-way `run_cli_work_dir` migration in `ensureTerminalSettingsMigrated` is untouched and
    still runs at most once per app session; the load order (migration then both reads) unchanged;
    no new Terminal settings key.
  - **Fails if:** a key name, default, normalization or the migration order changes, or a new key
    appears.
  - **Edge:** a stored unrecognised value still falls back to `DEFAULT_KIND`.

## R-5 (R-1.9 / ST-3, structural) — SQL Studio prefs contract unchanged

- [ ] **R-5 (structural).** Read `apps/ui/src/applications/database-client/lib/storage.ts`; run
      `lib/__tests__/storage.test.ts` and the re-cut `DatabaseClientSettings.test.tsx` via
      `run-exitcode.ps1`.
  - **Expected:** `DBCLIENT_PREFS_KEY = 'Fredo_dbclient_prefs'`; `DBCLIENT_LAYOUT_KEY = 'Fredo_dbclient_layout'`;
    defaults `100 / 100 / true`; `parsePrefs` tolerant (corrupt/partial document → defaults for the
    missing fields); the JSON shape `{defaultRowLimit, pageSize, confirmDestructive}`; the other
    `storage.ts` functions (`saveConnections`, `saveLayout`, `saveHistory`, `saveSavedQueries`)
    unchanged; `savePrefs` now returns `Promise<SettingsWriteResult>` and the existing round-trip
    assertion in `storage.test.ts:157` is unchanged (it ignores the return).
  - **Fails if:** a key/default/shape changes, `parsePrefs` becomes strict, another storage
    function changes, or the round-trip assertion is rewritten to fit the new return.
  - **Edge:** `Fredo_dbclient_prefs` holding an array/null → defaults, no throw.

## R-6 (R-1.9 / ST-3, live) — `Fredo_dbclient_layout` stays a separate document untouched by prefs writes

- [ ] **R-6 (live).** Seed `Fredo_dbclient_layout` with a probe document (via the Tauri
      `save_setting` invoke), read it back, commit a SQL Studio prefs change (F-6 leg), re-read
      `Fredo_dbclient_layout`.
  - **Expected:** the layout document is byte-identical before and after the prefs write (the
    probe values intact); `Fredo_dbclient_prefs` carries the new prefs.
  - **Fails if:** a prefs write changes or removes `Fredo_dbclient_layout`.
  - **Edge:** a layout document written while SQL Studio is open; a fresh profile with no layout doc.

## R-7 (R-1.3 / ST-3, live) — clamp bounds unchanged

- [ ] **R-7 (live).** Commit `99999`, `0`, `-5`, `2.7`, blank and `5000`/`1` into
      `db-settings-default-row-limit` and `db-settings-page-size`.
  - **Expected:** `clampPref(value, 1, 5000, default)` — `99999`→`5000`, `0`→`1`, `-5`→`1`,
    `2.7`→`2`, blank/non-finite → the default `100`; the bounds and fallback are unchanged.
  - **Fails if:** a value is persisted outside `1..5000`, truncated differently, or blank maps to
    something other than the default.
  - **Edge:** a value typed and committed while a prior write is in flight (latest wins).

## R-8 (live) — the nine static sections and the `postgres` Apply are unchanged

- [ ] **R-8 (live).** Walk the nine static sections (Companion, Appearance, Telemetry, Apps,
      Background capture, Database, Layout, Installed applications, Credits) and operate one
      harmless control each; read the `postgres` section's controls.
  - **Expected:** each mounts its retained component; `postgres` keeps exactly one
    `settings-postgres-apply` Apply button; the static section component files named in
    `.opencode/tests/settings/regression.md` R-21 are functionally unchanged; the five
    absence-statement comments stay byte-identical.
  - **Fails if:** a static section loses a control or blank-panes, a second Apply appears, or a
    retained absence statement is edited.

## R-9 (ST-2 + ST-3, live) — console clean, no re-render loop

- [ ] **R-9 (live).** Open/close the Settings window, switch sections, commit each migrated
      control, run the forced-failure legs, and switch theme/accent; read
      `tauri_read_logs(source="console", lines=50)` after each.
  - **Expected:** no `Error:`, `Uncaught` or `Maximum update depth exceeded`; no effect loop from
    the new `useSettingsWrite` controllers (no array-`.length`/fresh-object effect dependency).
  - **Fails if:** any console error or a re-render loop appears.

## R-10 (ST-1..ST-5, structural) — no backend / IPC / schema change; human-owned files untouched

- [ ] **R-10 (structural).** Read the slice diff (`git diff --name-only origin/main...HEAD`).
  - **Expected:** no file under `apps/tauri/src-tauri/**`; no new settings key; `save_setting` /
    `get_setting` names and argument shapes unchanged; `settingsService.remove` still unchanged
    (still swallows); `AGENTS.md` and `opencode.json` absent from the diff; the changes are the
    plan's `Files owned` set (`useSettingsWrite.ts` new + `settings/__tests__/useSettingsWrite.test.ts`
    ST-1-owned, `TerminalSettings.tsx`, `DatabaseClientSettings.tsx`,
    `database-client/lib/storage.ts`, `SettingsSurface.tsx`, `SettingsSaveContext.tsx` deleted,
    `FredoApplicationClass.ts`, `SettingsFeature.tsx`, `apps/ui/src/app/theme/system.ts` +
    the extended `apps/ui/src/app/theme/__tests__/globalFocusVisible.test.ts` (ST-5),
    `docs/ARCHITECTURE.md`, and the re-cut suites).
  - **Fails if:** a Rust file is edited, a command is re-shaped, a new key appears, or a
    human-owned file appears in the diff.
  - **Edge:** the re-cut suites under `.opencode/tests/**` are QA-owned and land via `tests-commit`;
    the in-repo unit suites are shipped/edited by the owning ST's Developer.

## R-11 (R-4.1, structural) — build + theme/contrast/composition gates

- [ ] **R-11 (structural).** Via `run-exitcode.ps1`: `pnpm --filter @fredo/ui build`;
      `pnpm --filter @fredo/ui test:run src/app/theme/contract src/app/theme/__tests__/globalFocusVisible.test.ts`;
      `pnpm --filter @fredo/ui contrast:gate`; `pnpm --filter @fredo/ui composition:gate`.
  - **Expected:** all four print `EXITCODE=0`; zero TypeScript errors; zero colour literals / no
    `var(--x)NN` alpha-append in the touched UI files (`useSettingsWrite.ts` and
    `apps/ui/src/app/theme/system.ts` introduce no new colour literal — ST-5 maps tokens only:
    `accent.focusRing`, `status.errorStrong`); ST-5's extended `focusRingViolations` recipe pin is
    green.
  - **Fails if:** any gate exits non-zero, a literal-shaped paint appears in a touched file, or
    the extended `focusRingViolations` pin is red.
  - **Edge:** G-517 — if the Tester cannot build, the Developer verification comment carries the
    `build` `EXITCODE=0` line and the Tester reads that receipt.

## R-12 (ST-4, structural) — product doc describes the retired contract

- [ ] **R-12 (structural).** Read `docs/ARCHITECTURE.md` at `:611`, `:612`, `:876` and quote each
      sentence.
  - **Expected:** `settings/` names `settingsService` + `useSettingsWrite` (not
    `SettingsSaveContext`); `settings-app/` and the `settings` row describe immediate apply with
    per-control feedback and NO "unified Save" claim; `docs/ENGINEERING_RULES.md` holds no
    "unified Save" Settings description; `docs/agentic-pipeline/**` and `research/**` untouched.
  - **Fails if:** a line still claims "unified Save" or `SettingsSaveContext`, or fewer than the
    three lines changed.
  - **Edge:** the retained group/section/search/discovery clauses stay true.

---

_Evidence convention: a pass keeps `- [x]` and appends the observed value; a fail leaves `- [ ]`
with expected-vs-actual + repro; a row that could not run is `UNVERIFIED` with its named blocker._
