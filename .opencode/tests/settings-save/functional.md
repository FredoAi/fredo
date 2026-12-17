# settings-save — Functional

> Durable functional suite for the **Settings save/apply contract** (Spec #3487): immediate apply
> of Terminal and SQL Studio settings with per-control saved/saving/error feedback, the
> failed-save error surface, and the retirement of the unified Save footer + save-context
> plumbing.
>
> **Row ids F-1 .. F-28 are PROVISIONAL (G-549):** this is a NEW feature domain, so the ids were
> reserved from a tail read at the spec tip `6ad9400` (the folder did not exist before this pass);
> re-read the folder tail before promoting. Rows map 1:1 to the QA Plan `Q-1 .. Q-28` in
> `.opencode/tmp/3487/triage.md` `## QA Expert`.
>
> **Verification policy: live.** Every row here is a user-observable runtime behaviour (an edit
> persists with no Save action; the feedback line reads `Saving…` / `Saved`; the failed-save error
> line renders at the control with `role="alert"`; no Save footer renders on any section). Rendered-
> webview receipts (`tauri_webview_dom_snapshot`, `tauri_webview_execute_js` DOM / computed-style /
> geometry reads, `tauri_webview_screenshot` attached to the posted `## Tests Runs`) are valid
> evidence on their own — **this feature ships NO telemetry producer, so no row binds
> `telemetry_spans`** (G-256 / G-596). F-12, F-20, F-21, F-23 and F-24 are `seam` / `structural`
> receipts (unit shells + exit codes + committed-tree reads) and say so on the row.
>
> **Read-back is DB-authoritative.** When a row says "read back", read `settingsService.get(key)`
> (or the Tauri `get_setting` invoke through the dev env's `withGlobalTauri`) — **never the
> `localStorage` shadow alone**, because `settingsService.set` writes that shadow synchronously
> BEFORE the IPC settles (`apps/ui/src/applications/settings/index.tsx:85-97`). A shadow-only
> read passes in the defect world where the IPC write failed.
>
> **The forced-failure lever (ST-1, G-275 / G-460).** `window.__fredoForceFailSettingWrite`
> (`SETTINGS_WRITE_FAIL_GLOBAL` in `apps/ui/src/applications/settings/useSettingsWrite.ts`) is
> read on every `run()`: a **non-empty string** short-circuits the writer and settles
> `{ ok: false, error: <the string verbatim> }`; absent or `''` → the normal write. Set it with
> `tauri_webview_execute_js` and **assert with a named probe that it landed BEFORE driving the
> save**:
>
> ```js
> // 1 — set
> window.__fredoForceFailSettingWrite = 'forced save failure probe-3487';
> // 2 — probe (a SEPARATE execute_js call; read the returned string)
> typeof window.__fredoForceFailSettingWrite + ':' + window.__fredoForceFailSettingWrite
> // must read: string:forced save failure probe-3487
> // 3 — clear
> delete window.__fredoForceFailSettingWrite;
> ```
>
> A probe that does not return the string is a **FAILED DRIVE** — record `UNVERIFIED` with its
> reason, re-drive, never a PASS and never a product FAIL.
>
> **Driving the controls.** A Chakra v3 `RadioCard` / `Switch` accepts activation only with focus
> (G-482): focus the input first (`el.focus()`), then activate it — a bare `.click()` on the
> wrapper is an untrusted event that may look inert on a working pane. The RadioCard hidden inputs
> are `terminal-default-type-shell` / `-opencode` / `-copilot` (each carries `aria-checked`); the
> switch's hidden input is inside `db-settings-confirm-destructive`, its visible control is
> `db-settings-confirm-destructive-control`.
>
> **Where the contract is defined.** Names Block: `.opencode/tmp/3487/triage.md` `## Software
> Architect` → `### Names Block`. Literals: `Saving…` (U+2026), `Saved`, and
> `Couldn't save this setting: <error>` (`settingsWriteErrorText`). Control testids:
> `terminal-default-type-{error,feedback}`, `terminal-working-directory-{error,feedback}`,
> `terminal-settings-status` (section live region), `db-settings-default-row-limit-{error,feedback}`,
> `db-settings-page-size-{error,feedback}`, `db-settings-confirm-destructive-{error,feedback}`, and
> `db-settings-status` (the section live region, preserved testid).

---

## F-1 (R-1.1 / ST-1 + ST-2, live) — Terminal default session type applies immediately for all three values

- [ ] **F-1.** Open Settings from the launcher tile (`#fredo-launcher-grid [role="button"][aria-label="Settings"]`
      — prove the tile count is **1** before clicking; a count of 0 is a FAILED DRIVE) →
      Applications › Application settings → Terminal (`settings-nav-terminal`). Confirm the
      section shows **no Save button** first. Then for each of `shell`, `opencode`, `copilot`: focus
      and activate the `terminal-default-type-<value>` input, read `terminal_default_cli` back
      through `settingsService.get` / `get_setting`, and read all three `aria-checked` attributes.
  - **Expected:** each activation writes `terminal_default_cli` = that wire value
    (`shell` / `opencode` / `copilot`, `normalizeKind` applied); the chosen input carries
    `aria-checked="true"` and the other two `"false"`; no Save action is pressed or present
    anywhere in the section; a full reload + re-open reads the last chosen value back and shows
    its input checked.
  - **Fails if:** the key still holds the previous value after the activation (or only changes
    after some other action — e.g. only on a Save press), `aria-checked` stays on the old choice,
    or a Save button is the only writer.
  - **Edge:** pick the value that was ALREADY selected first (no write, F-5) and then a different
    one; a value seeded from a previous spec (`run_cli_work_dir` legacy state — F-19).

## F-2 (R-1.2 / ST-1 + ST-2, live) — Terminal working directory commits on blur AND on Enter

- [ ] **F-2.** Open Terminal. Type `C:\Code\fredo-probe` into
      `terminal-working-directory-input`, click a neutral area to blur it, read `terminal_work_dir`
      back. Then focus, replace with `C:\Code\fredo-probe2`, press **Enter**, read back. Then clear
      the field and read its `placeholder`.
  - **Expected:** `terminal_work_dir` = `C:\Code\fredo-probe` after the blur; = `C:\Code\fredo-probe2`
    after Enter; the input's `placeholder` is `C:\Users\you\my-repo`; the key does NOT change
    while the user is still typing (read it mid-type: still the previous value, no feedback line
    shown); a re-mount shows the committed value in the field.
  - **Fails if:** blur does not persist, Enter does not persist, a per-keystroke write occurs (the
    key or the feedback line changes while the field is mid-typing), or the placeholder changed.
  - **Edge:** an empty commit (blank = home folder — persists `''`); commit then immediately switch
    section (see `exploratory.md` E-1).

## F-3 (R-1.5 / ST-1 + ST-2, live + seam) — `Saving…` / `Saved` at the control; idle shows neither

- [ ] **F-3.** Open Terminal with a **fresh** section mount (no commit yet) and read the feedback
      nodes and the live region. Then install a `MutationObserver` over
      `terminal-default-type-feedback`, `terminal-working-directory-feedback` and
      `terminal-settings-status` (`childList: true, subtree: true, characterData: true`), commit a
      changed session-type value, and read the recorded text sequence plus the settled DOM.
  - **Expected — idle:** neither control displays feedback text (`terminal-default-type-feedback`
    and `terminal-working-directory-feedback` hold no `Saving…` and no `Saved`);
    `terminal-settings-status` carries no message.
  - **Expected — settled:** after the write settles `{ ok: true }`, the committing control's
    feedback node reads **exactly** `Saved`, and the live region no longer carries `Saving…`.
  - **Expected — sequence:** the recorded mutation sequence contains `Saving…` before `Saved` —
    **and**, because a sub-frame intermediate React commit may not paint, the `saving` status
    transition with the exact literal `Saving…` (U+2026) is also pinned by the ST-1 unit suite
    `apps/ui/src/applications/settings/__tests__/useSettingsWrite.test.ts` (the named receipt for
    that element; a missing or red pin is a FAIL of this row).
  - **Fails if:** the feedback node shows no `Saved` after a successful commit, its text is not
    exactly `Saved` (e.g. `Saved.`), any feedback or the live region shows text on an idle mount,
    or the ST-1 unit pin is absent / red.
  - **Edge:** the SQL Studio shared controller — see F-6/F-11; `terminal-settings-status` is a
    `SettingsStatusRegion` (visually hidden, persistently mounted — never `display: none`).

## F-4 (R-1.6 / ST-1 + ST-2, live + seam) — editing clears `Saved`

- [ ] **F-4.** After F-3's `Saved` shows on `terminal-working-directory-feedback`, focus the input
      and type ONE character without blurring (do not commit); read the feedback node. On SQL
      Studio: commit a changed page size → `Saved` shows on `db-settings-page-size-feedback` →
      type one character without committing → read it.
  - **Expected:** as soon as the draft differs from the last persisted value, that control's
    feedback shows no `Saved` (it is cleared BEFORE the next commit); a `clearSaved()` that runs
    while the controller is in `error` or `saving` never clears that state (ST-1 unit pin:
    `clearSaved()` maps `saved` → `idle` only).
  - **Fails if:** `Saved` remains visible while the draft differs from the persisted value, or
    `clearSaved()` clears an `error` / an in-flight `saving` (unit pin).
  - **Edge:** typing back to the last-persisted value (still no `Saved` until a commit); a
    session-type selection replaces `Saved` with the next write's own state.

## F-5 (R-1.7 / ST-1 + ST-2 + ST-3, live + seam) — committing an equal value issues NO write

- [ ] **F-5.** On Terminal, read `terminal_default_cli`, then focus and activate the
      **already-selected** `terminal-default-type-<value>`; read the feedback nodes and the live
      region (and the F-3 observer sequence). On Terminal again: focus the working-directory
      input, leave the text unchanged, blur. On SQL Studio: read `Fredo_dbclient_prefs`, put the
      same `defaultRowLimit` back (e.g. `100`) and blur.
  - **Expected:** no write is issued — the feedback nodes stay empty (no `Saving…`, no `Saved`),
    the section live region stays empty, and the persisted keys are unchanged; the ST-2 / ST-3
    re-cut unit suites assert the writer spy is called **zero** times on an unchanged commit and
    once on a changed commit (the control).
  - **Fails if:** a commit of an equal value shows `Saved` (a write was issued), persists a new
    write (or a new value), or the unit pin is absent.
  - **Edge:** a number input normalised by `clampPref` back to the stored value; the first commit
    after a fresh mount.

## F-6 (R-1.3 / ST-1 + ST-3, live) — SQL Studio row limit + page size commit on blur / Enter, clamped, whole document persisted

- [ ] **F-6.** Open SQL Studio (`settings-nav-database-client`). For
      `db-settings-default-row-limit`: type `99999`, commit (blur); read the field's value and
      `Fredo_dbclient_prefs`. Type `0`, press Enter, read. Clear the field, blur, read. Repeat
      the out-of-range leg on `db-settings-page-size`. Then commit a row-limit change and read the
      WHOLE JSON document.
  - **Expected:** the displayed AND persisted values are clamped into `1..5000`
    (`99999` → `5000`, `0` → `1`, blank/non-finite → the default `100`); each commit persists the
    WHOLE `Fredo_dbclient_prefs` document with the other two fields holding their current values
    (a row-limit commit never resets `pageSize` or `confirmDestructive`, and vice versa); the
    `Saved` feedback appears at the committing control only; no Save action.
  - **Fails if:** an out-of-range value is persisted unclamped or displayed unclamped, the commit
    persists nothing, the document loses or changes another field, or a Save button is needed.
  - **Edge:** `-5`; `2.7` (truncated to `2` by `clampPref`); a value typed while the previous
    write is in flight (F-12).

## F-7 (R-1.4 / ST-1 + ST-3, live) — SQL Studio confirm-destructive switch persists immediately

- [ ] **F-7.** Toggle `db-settings-confirm-destructive` (focus the hidden input, then activate the
      `db-settings-confirm-destructive-control`): `true → false`, read `Fredo_dbclient_prefs`; then
      `false → true`, read again.
  - **Expected:** each toggle persists the whole document immediately with `confirmDestructive` =
    the new boolean and the numeric fields intact, read back DB-authoritatively; the `Saved`
    feedback renders at the control; no Save action.
  - **Fails if:** the toggle only changes the control (or the `localStorage` shadow) until another
    action, persists no boolean, or resets the numeric fields.
  - **Edge:** rapid double toggle; toggle then immediately leave the section.

## F-8 (R-2.1 + R-2.3 / ST-1 + ST-2, live) — Terminal failed-save path: inline error, no `Saved`, then error cleared on the next success

- [ ] **F-8.** Open Terminal; note `terminal_default_cli`. **Set the lever**
      (`window.__fredoForceFailSettingWrite = 'forced save failure probe-3487'` via
      `tauri_webview_execute_js`) and **run the probe** (a separate call returning
      `typeof window.__fredoForceFailSettingWrite + ':' + window.__fredoForceFailSettingWrite`).
      Only after the probe reads `string:forced save failure probe-3487`, activate a
      `terminal-default-type-<value>` that differs from the persisted value. Read:
      `[data-testid="terminal-default-type-error"]` (tag, `role`, whitespace-normalised text),
      `[data-testid="terminal-default-type-feedback"]`, `[data-testid="terminal-settings-status"]`
      (tag, `role`, `aria-live`, text) and `terminal_default_cli`. Then **clear the lever**
      (`delete window.__fredoForceFailSettingWrite`), re-run the probe (reads `undefined` or `''`),
      commit a different value again, and re-read all four.
  - **Expected — failed leg:** `terminal-default-type-error` is a `role="alert"` node whose
    whitespace-normalised text is **exactly** `Couldn't save this setting: forced save failure
    probe-3487`; the control shows **no** `Saved` (its feedback node is empty or carries no
    `Saved`); `terminal-settings-status` carries `role="alert"` with the same text; and
    `terminal_default_cli` still holds the pre-failure value (the forced failure did not persist).
  - **Expected — green leg:** the error node is gone/empty; `terminal-default-type-feedback` reads
    exactly `Saved`; the live region no longer carries the error text; `terminal_default_cli` now
    holds the second value.
  - **Fails if:** the probe did not read the global (FAILED DRIVE → `UNVERIFIED`, never PASS); no
    error line appears; the error text differs from `Couldn't save this setting: <error verbatim>`
    (e.g. a generic "Failed to save"); the error node lacks `role="alert"`; `Saved` renders on the
    failed control; the persisted key changes despite the forced failure; or the error survives
    the later successful commit.
  - **Edge:** `Saving…` may not paint (F-3); the lever is read per `run()` (F-20); the error text
    is the exact string set on the global (set a second distinct string to prove it is verbatim,
    not a constant).

## F-9 (R-2.1 / ST-1 + ST-3, live) — SQL Studio failed-save path per control (row limit, switch)

- [ ] **F-9.** With the lever set and probed as in F-8: on `db-settings-default-row-limit` type
      `250` and commit → read `[data-testid="db-settings-default-row-limit-error"]`, the control's
      feedback node, `[data-testid="db-settings-status"]` (tag, `role`, `aria-live`, text) and
      `Fredo_dbclient_prefs`. Then toggle `db-settings-confirm-destructive` with the lever still
      set → read `[data-testid="db-settings-confirm-destructive-error"]` and the same three. Clear
      the lever and run the green leg (see F-11).
  - **Expected:** each failing control renders its own `role="alert"` error node with
    `Couldn't save this setting: forced save failure probe-3487` (verbatim); that control's
    feedback node shows no `Saved`; `db-settings-status` carries `role="alert"` with the same
    text; the persisted document is unchanged from before the failing write.
  - **Fails if:** the error is missing at the failing control, carries the wrong testid/role/text,
    `Saved` is shown, the document changed, or the section live region is not alerting.
  - **Edge:** the shared controller carries ONE error `source` — an error from row-limit and then
    an error from the switch moves the error line to the new `source`.

## F-10 (R-2.2 / ST-2 + ST-3, live) — a failed write keeps the edited draft; the error persists until a later success or unmount

- [ ] **F-10.** Terminal: with the lever set and probed, type `C:\Code\fredo-draft` into
      `terminal-working-directory-input` and blur → read the field's value, the error node,
      `terminal_work_dir`, wait ~5 s, read again, then click another section (Companion) and
      return to Terminal. SQL Studio: with the lever set, toggle the switch → read the switch's
      checked state and the persisted document.
  - **Expected:** the field still displays `C:\Code\fredo-draft` (the user's edit is NOT reverted);
    the error line stays visible while the section stays mounted (unchanged after the wait);
    `terminal_work_dir` still holds the previous persisted value; after leaving the section and
    returning, the error is gone (the control unmounted — the R-2.2 "or unmount" clause) and the
    field shows the persisted value. SQL Studio: the switch keeps the user's toggled state while
    the persisted document is unchanged, and the error stays until a later success.
  - **Fails if:** the field reverts to the previously persisted value on failure (the edit is
    lost), the error disappears without a successful write or unmount, or the persisted value
    changed.
  - **Edge:** switch section while the write is in flight; reload with the error showing (state
    is component-local — no error survives a reload).

## F-11 (R-2.3 / ST-1 + ST-3, live) — SQL Studio: a later success from another control clears the section error and shows `Saved` only at the issuing control

- [ ] **F-11.** With the lever set and probed, commit a row-limit change → error at
      `db-settings-default-row-limit-error` and `db-settings-status` alerting (F-9). Delete the
      lever, re-run the probe (reads `undefined`), then commit a **page-size** change; read
      `db-settings-default-row-limit-error`, `db-settings-page-size-feedback`,
      `db-settings-default-row-limit-feedback` and `db-settings-status`.
  - **Expected:** the section error state is cleared by the later successful write — the
    row-limit error node is gone/empty; `Saved` renders at the issuing control
    (`db-settings-page-size-feedback`) and NOT at the row-limit control (a control whose `source`
    does not match the settled outcome renders neither line); the live region no longer carries
    the error text; the document carries the new page size and the unchanged row limit.
  - **Fails if:** the row-limit error persists after the successful page-size write, `Saved`
    renders at both controls, the live region still alerts, or the document's row limit was
    overwritten.
  - **Edge:** a success from the SAME control that failed (F-8 green leg); a second failure from
    another control after the success.

## F-12 (R-2.4 / ST-1, seam) — overlapping writes: only the latest attempt's outcome is applied

- [ ] **F-12 (seam — unit pin).** In `apps/ui/src/applications/settings/__tests__/useSettingsWrite.test.ts`
      (**ST-1 `Files owned`** — the ST-1 Developer ships it, implementing the assertions QA
      authored here and in QA Plan Q-12): start attempt A with a deferred writer, start attempt B,
      then resolve B `{ ok: true }` and resolve A `{ ok: false, error: 'stale' }` → read the
      settled state; then the reverse — settle B `{ ok: false, error: 'boom' }` first and resolve
      A `{ ok: true }` after → read the settled state. **Live corroboration:** with the Terminal working directory,
      set the lever, commit a draft (attempt A fails), immediately delete the lever and commit a
      second draft (attempt B succeeds); read the settled feedback/error and the persisted key.
  - **Expected:** A's stale failure is discarded (state `saved`, `error === null`, no error line);
    A's stale success does NOT mask B's later failure (state `error`, `error === 'boom'`); the
    live settled state matches the LAST commit's outcome (`Saved`, no error, the second value
    persisted).
  - **Fails if:** a stale earlier outcome overwrites a later one in the unit pin, the live settled
    state matches the earlier attempt, or the unit pin is absent.
  - **Edge:** a sub-frame overlap is not observable live — if the two live commits cannot be
    overlapped, record that and let the unit pin carry the row (the pin is the discriminating leg).

## F-13 (R-3.1 / ST-4, live) — NO save footer and NO Save button on any section (with the probe control)

- [ ] **F-13.** Visit every section — the nine static `settings-nav-*` rows AND
      `settings-nav-terminal` AND `settings-nav-database-client` (population: 11 sections). On
      each, read (a) the count of `[data-testid*="save"], [data-testid*="footer"]` nodes, and
      (b) the count of `button` elements whose whitespace-normalised text is exactly `Save`.
      **Before trusting any zero**, append
      `<div data-testid="__probe-save-footer"><button>Save</button></div>` to the active content
      region, re-run (a)+(b) → both MUST rise by exactly 1; remove it; re-count → back to the
      previous value (G-430 non-vacuity).
  - **Expected:** (a) = 0 and (b) = 0 on all 11 sections INCLUDING Terminal and SQL Studio; the
    probe raises both by exactly 1 on every section it was run on; the `postgres` section's
    `Apply` button is `Apply`, not `Save`.
  - **Fails if:** any section renders a Save button or a save/footer testid node, or the probe
    control does not move the counts (a blind spot is a FAILED DRIVE, not a zero).
  - **Edge:** the probe node is appended after the last section's own children (a `button` whose
    text has surrounding whitespace counts after normalisation); credits/apps/companion are
    content-mode panes — include them.

## F-14 (R-3.2 / ST-4, structural) — the retired save-plumbing symbols are absent from live code; the five absence-statement comments are the named controls

- [ ] **F-14 (structural).** Read base: committed tree at the tested tip (record the commit sha).
      Search universe: `apps/ui/src/**/*.{ts,tsx}` **excluding** `__tests__` directories (report
      scanned and excluded counts). Pattern (executed with the repo Grep tool, limit ≥ 300):
      `SaveFooter|SettingsSaveProvider|SettingsSaveContext|useSettingsSaveContext|useSettingsSave|registerSave|\bsaveFn\b|\bSaveFn\b|unified Save|save footer|Save footer|Save shim`.
      Also list `apps/ui/src/applications/settings/` (the `SettingsSaveContext.tsx` module must not
      exist). Then search the **test** universe (`apps/ui/src/**/__tests__/**`) with the same
      pattern and classify every hit.
  - **Expected:** in the production universe the ONLY hits are the five named absence-statement
    comment controls — `apps/ui/src/applications/settings-app/components/PostgresSettings.tsx:18,19`,
    `apps/ui/src/applications/home/components/background/BackgroundSettings.tsx:10`,
    `apps/ui/src/applications/settings-app/components/LayoutSettings.tsx:9`,
    `apps/ui/src/applications/settings-app/components/AppPresentationSettings.tsx:41`,
    `apps/ui/src/shared/components/companion/CompanionSettingsPanel.tsx:318` — each **byte-identical**
    to its tip-`6ad9400` text (those five hits are the row's positive control: the same search
    reports them, so the instrument's sight is proven); no other production match; no import,
    JSX use, call, export or type of a retired symbol remains; `SettingsSaveContext.tsx` does not
    exist. In the test universe every hit sits inside a negative assertion (`not.toContain(...)`,
    an absence pin) or a comment; a positive `import`/`render(<SettingsSaveProvider`/
    `useSettingsSave(` call is a FAIL. (`AppPresentationSettings.test.tsx:5,161` are test-domain
    controls naming a "no Save footer" state.)
  - **Fails if:** any non-control production file matches, `SettingsSaveContext.tsx` still exists,
    one of the five named comment controls was edited, or a test file positively uses a retired
    symbol.
  - **Edge:** comment issue-refs and the word "footer" outside the pattern's vocabulary are not
    hits (state the covered vocabulary and the uncovered remainder — G-445); `.opencode/tests/**`
    and `research/**` are OUTSIDE the scan universe (they legitimately spell the tokens).

## F-15 (R-3.1 / ST-4, structural) — the shell mounts no provider/footer; the retained shell pins are green

- [ ] **F-15 (structural).** Read `apps/ui/src/applications/settings-app/components/SettingsSurface.tsx`
      at the tested tip and run `SettingsSurface.retention.test.tsx` + `SettingsSurface.theming.test.tsx`
      through `powershell -NoProfile -File .opencode/scripts/run-exitcode.ps1 -Command "pnpm --filter @fredo/ui test:run src/applications/settings-app/components/__tests__/SettingsSurface.retention.test.tsx src/applications/settings-app/components/__tests__/SettingsSurface.theming.test.tsx"`
      (also run `FredoApplicationClass.ts` / `SettingsFeature.tsx` reads for the re-cut guidance
      comments).
  - **Expected:** `EXITCODE=0`; the shadowing pins assert `SettingsSurface.tsx` contains none of
    `SaveFooter`, `SettingsSaveProvider`, `useSettingsSave`, `SettingsSaveContext`; the
    discovery-filter pin (`dedupeByApplicationId(getApplications()).filter(f => f.hasSettings && typeof f.renderSettings === 'function')`),
    the `<SettingsSidebar`, `<SettingsSectionShell` and `export const SettingsSurface`
    non-vacuity pins are present; the `AUDITED_FILES` zero-literal guard is intact and the four
    retired footer-token assertions are removed or re-homed (NOT the guard); the re-cut guidance
    in `FredoApplicationClass.ts` and `SettingsFeature.tsx` no longer tells a panel to call
    `useSettingsSave` or claims a "unified Save footer".
  - **Fails if:** the shell still mounts a provider/footer, a retained pin is missing, the
    zero-literal guard was dropped/weakened, or the suite is red.
  - **Edge:** `SettingsSurface.retention.test.tsx`'s Save-shim describe block is INVERTED (G-526),
    never annotated beside the old claim (G-555).

## F-16 (R-3.3 / ST-2, live) — Terminal controls retained (hooks, labels, placeholder, heading, live region)

- [ ] **F-16.** Open Settings → Terminal and read the DOM snapshot: the three session-type hooks
      `terminal-default-type-shell` / `-opencode` / `-copilot` (each an `input` with `aria-checked`),
      the text labels `Default session type` and `Working directory`, the `input` testid
      `terminal-working-directory-input` with its `placeholder`, the shell-owned heading
      `settings-section-heading` reading `Terminal`, and the live region `terminal-settings-status`.
  - **Expected:** every listed node exists; `placeholder` is `C:\Users\you\my-repo`; the heading
    reads `Terminal`; `terminal-settings-status` is mounted while idle; every control is operable
    (driven in F-1 / F-2).
  - **Fails if:** any testid/label/placeholder is missing or renamed, the heading is missing, or a
    control is non-operable.
  - **Edge:** a legacy `run_cli_work_dir` session seed (F-19); narrow window wrap.

## F-17 (R-3.3 / ST-3, live) — SQL Studio controls retained (hooks, labels, persistent live region)

- [ ] **F-17.** Open Settings → SQL Studio (`settings-nav-database-client`) and read the DOM
      snapshot of `[data-testid="dbclient-settings"]`: `db-settings-default-row-limit`,
      `db-settings-page-size`, `db-settings-confirm-destructive`,
      `db-settings-confirm-destructive-control`, `db-settings-status`; the labels `Default row
      limit`, `Page size`, `Confirm destructive statements`; the shell heading `SQL Studio`.
  - **Expected:** every listed node exists; `db-settings-status` is present **while idle** (the
    `SettingsStatusRegion` is persistently mounted, never `display: none`); the labels read as
    listed; every control is operable (driven in F-6 / F-7).
  - **Fails if:** any testid/label is missing or renamed, `db-settings-status` is absent when idle
    (i.e. not a persistent live region), or a control is non-operable.
  - **Edge:** the old `SQL Studio preferences` panel title text is not a required hook; the shell
    heading is `SQL Studio`.

## F-18 (R-3.4 / ST-2 + ST-3, live) — committed values read back equal after a reload

- [ ] **F-18.** Set Terminal (`copilot`, `C:\Code\fredo-probe`) and SQL Studio (row limit `250`,
      page size `75`, confirm `false`). Reload the webview (or restart the app). Re-open both
      sections; read the control values and read the keys
      (`terminal_default_cli`, `terminal_work_dir`, `Fredo_dbclient_prefs`) back DB-authoritatively.
  - **Expected:** all five values survive the reload and read back equal — `copilot`,
    `C:\Code\fredo-probe`, `defaultRowLimit: 250`, `pageSize: 75`, `confirmDestructive: false`;
    no value resets to a default or is silently lost.
  - **Fails if:** any value is lost or reset after reload, or a control shows a stale default.
  - **Edge:** reload mid-edit (an uncommitted draft is discarded, the persisted value restored).

## F-19 (R-1.8 + R-1.9 / ST-2 + ST-3, structural + live) — keys, defaults, encodings and the separate layout document are preserved

- [ ] **F-19 (structural).** Read `apps/ui/src/applications/terminal/settings.ts`
      (`WORK_DIR_KEY = 'terminal_work_dir'`, `DEFAULT_CLI_KEY = 'terminal_default_cli'`, the
      one-way `run_cli_work_dir` migration in `ensureTerminalSettingsMigrated`) and
      `apps/ui/src/applications/database-client/lib/storage.ts`
      (`DBCLIENT_PREFS_KEY = 'Fredo_dbclient_prefs'`, `DBCLIENT_LAYOUT_KEY = 'Fredo_dbclient_layout'`,
      `DEFAULT_DB_CLIENT_PREFS = { defaultRowLimit: 100, pageSize: 100, confirmDestructive: true }`,
      the tolerant `parsePrefs`). (**Live legs:**) seed `Fredo_dbclient_layout` with a probe
      document (e.g. `{"leftSidebarWidth":321,"rightSidebarWidth":280,"editorResultsHeight":220,"connectionsSchemaHeight":220}`),
      commit a SQL Studio prefs change, re-read `Fredo_dbclient_layout`; seed
      `Fredo_dbclient_prefs` with `not json` (via the Tauri `save_setting` invoke), re-mount SQL
      Studio and read the control values.
  - **Expected:** the key names, defaults and value encodings are unchanged from tip `6ad9400`
    (no new key, no renamed key); the terminal migration is still one-way and leaves the legacy
    key untouched; `Fredo_dbclient_layout` is byte-identical before and after a prefs write; the
    garbage prefs document heals to `100 / 100 / true` with no throw and no crash; `terminal_work_dir`
    blank = home-folder semantics unchanged.
  - **Fails if:** a key name, default or encoding changed; a prefs write changes or removes
    `Fredo_dbclient_layout`; or corrupt prefs crash the section.
  - **Edge:** the legacy `run_cli_work_dir` read when `terminal_work_dir` is empty; a partial
    prefs document (`{"pageSize":50}` → the other two defaults).

## F-20 (ST-1, seam) — the forced-failure lever's semantics

- [ ] **F-20 (seam — unit pin).** In `apps/ui/src/applications/settings/__tests__/useSettingsWrite.test.ts`
      (**ST-1 `Files owned`** — the ST-1 Developer ships it, implementing the assertions QA
      authored here and in QA Plan Q-20): assert `SETTINGS_WRITE_FAIL_GLOBAL === '__fredoForceFailSettingWrite'`.
      With the global **absent** and with `''`: `run(writer)` calls `writer` (spy count 1) and
      applies its real result (`{ ok: true }` → `saved`; `{ ok: false, error }` → `error` with the
      verbatim message) — never a forced failure. With a non-empty string: `writer` is NOT called
      (spy count 0) and the outcome is `{ ok: false, error: <the string verbatim> }`. Then set the
      global AFTER a successful run and run again → the next run fails (read per `run()`, not once
      at module load). A writer that throws maps to `{ ok: false, error }` via the same
      string/Error/String rule and `run` never rejects. **Live corroboration:** with no global set
      (F-1 normal path) every commit persists for real — no forced failure on a clean page.
  - **Expected:** every assertion above holds; the global's literal equals the Names Block value;
    the source path is `apps/ui/src/applications/settings/useSettingsWrite.ts`.
  - **Fails if:** the global is read once at module load (set-after-mount has no effect), a blank
    or absent global forces failure, a non-empty global still calls the writer, or `run` rejects.
  - **Edge:** the global holding a non-string (e.g. `true`) — only a non-empty string short-circuits.

## F-21 (ST-0, structural) — pre-flight gate baseline recorded before any product edit

- [ ] **F-21 (structural).** ST-0's executor runs, on the pre-change tree, recorded into
      `.opencode/tmp/3487/preflight-gates.txt`: `node --version`, `pnpm --version`, and through
      `run-exitcode.ps1`: `pnpm --filter @fredo/ui build`;
      `pnpm --filter @fredo/ui test:run src/applications/settings-app src/applications/settings src/applications/terminal/components/__tests__/TerminalSettings.test.tsx src/applications/database-client`;
      `pnpm --filter @fredo/ui test:run src/app/theme/contract`; `pnpm --filter @fredo/ui contrast:gate`;
      `pnpm --filter @fredo/ui composition:gate`. The receipt is the posted
      `## Developer ST-0 — verification` comment quoting each command's `EXITCODE=<n>` and the two
      version lines (the scratch file is support only — G-415).
  - **Expected:** all five commands ran pre-change with an exit code recorded, both versions
    printed, and any red baseline handed to the Orchestrator as-is.
  - **Fails if:** the comment names fewer than the five commands, omits an exit code or a version
    line, or the baseline was taken after a product edit.
  - **Edge:** a red baseline is recorded as-is, not fixed in ST-0.

## F-22 (R-4.1 / ST-1..ST-5, structural) — final gates all exit 0

- [ ] **F-22 (structural).** Run through `run-exitcode.ps1` on the tested tree:
      `pnpm --filter @fredo/ui build`; `pnpm --filter @fredo/ui test:run src/app/theme/contract src/app/theme/__tests__/globalFocusVisible.test.ts`
      (the theme contract suite + ST-5's extended `focusRingViolations` recipe pin);
      `pnpm --filter @fredo/ui contrast:gate`; `pnpm --filter @fredo/ui composition:gate`
      (G-517: if the Tester's sandbox refuses `build`, the Developer's
      `## Developer ST-n — verification` comment carries that `EXITCODE=0` line and the Tester
      verifies by reading that receipt and independently re-running the other three).
  - **Expected:** every command prints `EXITCODE=0`, quoted with its test counts; zero TypeScript
    errors; ST-5's extended `focusRingViolations` recipe pin is green (the ST-5 theme edit maps
    tokens only — `accent.focusRing`, `status.errorStrong` — and leaves the existing `button` /
    `accordion` / Wireframe mappings byte-identical controls).
  - **Fails if:** any gate exits non-zero, a TS error appears, an exit code is not quoted, or the
    extended `focusRingViolations` pin is red.
  - **Edge:** the pre-existing chunk-size warning is disclosed, not attributed.

## F-23 (R-4.1 / ST-1..ST-5, structural) — updated Settings suites + new suites green, no weakened assertion

- [ ] **F-23 (structural).** Run through `run-exitcode.ps1`:
      `pnpm --filter @fredo/ui test:run src/applications/settings-app src/applications/settings src/applications/terminal/components/__tests__/TerminalSettings.test.tsx src/applications/database-client src/app/theme/__tests__/globalFocusVisible.test.ts`.
      Read the posted `## Developer ST-n — verification` comments for every refreshed assertion
      (G-125).
  - **Expected:** `EXITCODE=0` with totals quoted; green and present: the re-cut
    `TerminalSettings.test.tsx` (immediate apply on change / blur / Enter, no Save button, error at
    the failing control from a rejected `save_setting`, error cleared on next success, no
    redundant write; the feedback text asserted directly on the DOM without waiting on a
    transition) and `DatabaseClientSettings.test.tsx` (per-control immediate commit, clamp
    preserved, the `Switch.Root` sizing clause, error at the failing control, error cleared on
    next success, no-transition feedback assertion); the re-cut
    `SettingsSurface.retention.test.tsx` and `SettingsSurface.theming.test.tsx`; the unchanged
    `settingsService.test.ts` and `lib/__tests__/storage.test.ts`; the ST-1
    `useSettingsWrite.test.ts` (ST-1 `Files owned`); and the extended `focusRingViolations` pin in
    `apps/ui/src/app/theme/__tests__/globalFocusVisible.test.ts` (ST-5 — the three merged recipes:
    `input` focus colour + invalid pair, `switch` variant-level `control` `focusRingColor`,
    `radioCard` `base.item` `&:has(input:focus-visible)` outline, + the switch `control`/`thumb`
    `_motionReduce` clause).
  - **Fails if:** a named suite is missing or red, an assertion was deleted rather than inverted,
    a re-cut suite still imports `SettingsSaveContext`, the `focusRingViolations` pin no longer
    covers one of the three recipes or the `_motionReduce` clause, or a refreshed assertion is not
    owned in the Developer verification comment.
  - **Edge:** `storage.test.ts:157`'s `await savePrefs(prefs)` ignores the new return value — the
    round-trip assertion must be unchanged, not rewritten to fit.

## F-24 (ST-4, structural) — product-doc truthfulness: `docs/ARCHITECTURE.md` `:611`, `:612`, `:876`

- [ ] **F-24 (structural).** Read `docs/ARCHITECTURE.md` at the three lines ST-4 re-cuts — `:611`
      (the `settings/` directory-map line), `:612` (the `settings-app/` line), `:876` (the Active UI
      applications `settings` row) — and quote each sentence (G-178).
  - **Expected:** the `settings/` line names `settingsService` + the settings write hooks
    (`useSettingsWrite`) and no longer `SettingsSaveContext`; the `settings-app/` line and the
    `settings` row describe immediate apply with per-control saved/saving/error feedback and
    carry NO "unified Save" claim; the retained statements (five task groups, nine static
    sections, Settings-local search, legacy `hasSettings` + `renderSettings()` discovery) stay
    true; polarity positive; proper nouns case-sensitive (`[NEW]` the immediate-apply/no-footer
    wording, `[RETAINED]` the group/section/search/discovery clauses).
  - **Fails if:** any of the three lines still carries "unified Save" or `SettingsSaveContext`,
    does not describe immediate apply / no footer, or only fewer than the three lines changed.
  - **Edge:** no declarative `SettingsContribution` claim; `docs/agentic-pipeline/**` and
    `research/**` untouched.

## F-25 (A11Y-FOCUS / ST-5 + ST-2 + ST-3, live) — focus visibility on the migrated controls in both shipped presets

- [ ] **F-25.** Judge the single-sourced `A11Y-FOCUS` row
      (`docs/agentic-pipeline/playbooks/qa-expert.md`, "Perceptual a11y rows (single-sourced)") on
      the migrated controls: `terminal-working-directory-input`, `db-settings-default-row-limit`,
      `db-settings-page-size` (text inputs), the RadioCard `terminal-default-type-<value>` group
      and the Switch `db-settings-confirm-destructive`, in dark classic and light default.
      **Mechanism:** the RECIPE-LAYER focus-ring mapping in `apps/ui/src/app/theme/system.ts`,
      which outranks the base-layer `:focus-visible` rule (G-365/G-640). At tip `6ad9400` the
      theme maps only `recipes.button.base.focusRingColor: 'accent.focusRing'` (`:198`) and the
      `slotRecipes` `segmentGroup` (`:270`) / `numberInput` (`:309`) / `accordion` (`:333`) — none
      of the three control recipes in scope. This slice — **ST-5**'s Work bullet
      (`apps/ui/src/app/theme/system.ts` + the extended `globalFocusVisible.test.ts` pin) — adds:
      `theme.recipes.input` focus colour → `accent.focusRing` (and its `_invalid` pair →
      `status.errorStrong`), `theme.slotRecipes.switch` `solid` variant `control`
      `focusRingColor: 'accent.focusRing'`, and `theme.slotRecipes.radioCard` `base.item`
      `&:has(input:focus-visible)` outline `accent.focusRing`, pinned by the extended
      `focusRingViolations` predicate in `apps/ui/src/app/theme/__tests__/globalFocusVisible.test.ts`.
      **Red state at tip `6ad9400`:** the Input and Switch paint the stock `colorPalette.focusRing`
      (`#a1a1aa`) and the RadioCard's visible card draws no ring (the outline lands on the sr-only
      hidden input). **Drive with the explicit focus action (G-629)** — not a Tab traversal: focus
      the element (`el.focus()` in `tauri_webview_execute_js`; a text input matches `:focus-visible`
      on programmatic focus) and read the computed `outlineColor` / `outlineStyle` / `outlineWidth` /
      `boxShadow` of the focused control against its unfocused baseline.
  - **Expected:** a visible focus indicator difference in BOTH presets on every one of the three
    recipes; the ring colour resolves from the theme focus token (`--accent-strong` /
    `--chakra-colors-accent\.focus-ring`), never the stock gray `#a1a1aa` (`colorPalette.focusRing`)
    and never `outline: none`; the failed-save invalid Input's ring/border resolves the contract
    `status.errorStrong`, not Chakra's stock red; ST-5's extended `focusRingViolations` recipe pin
    is green.
  - **Fails if:** no computed outline/box-shadow difference appears on the focused control in
    either preset (any of Input, Switch, RadioCard), the ring resolves to the stock gray literal,
    the invalid Input paints Chakra stock red, the extended `focusRingViolations` pin does not
    cover one of the three recipes or is red, or a recipe/global override removed the indicator.
  - **Edge:** a RadioCard/Switch recipe whose `:focus-visible` needs keyboard modality — focus the
    real hidden input and read the rendered indicator; record which element carried the ring.

## F-26 (A11Y-REDUCED-MOTION / ST-5 + ST-2 + ST-3, live + seam) — `prefers-reduced-motion` honoured on the feedback surface

- [ ] **F-26.** Judge the single-sourced `A11Y-REDUCED-MOTION` row on the migrated controls'
      feedback surface. Read `matchMedia('(prefers-reduced-motion: reduce)').matches`; scan the
      loaded CSSOM (`document.styleSheets` rules) for `@media (prefers-reduced-motion: reduce)`
      blocks; list each migrated control's computed `transitionProperty` / `transitionDuration`
      and the feedback/error nodes' computed `animationName` / `transitionProperty`; read
      **ST-5's extended `focusRingViolations` recipe pin** in
      `apps/ui/src/app/theme/__tests__/globalFocusVisible.test.ts` — the **owning unit pin** for
      this row's suppression leg (it pins the switch `control`/`thumb` `_motionReduce:
      { transition: 'none' }` clause) — and, as the **corroborating** pin, the direct-DOM
      no-transition feedback assertions in the re-cut ST-2 `TerminalSettings.test.tsx` / ST-3
      `DatabaseClientSettings.test.tsx` (feedback text asserted present without waiting on or
      advancing a transition/timer). Per the UI/UX §7 record: the feedback chrome adds NO
      transition/animation (text swaps instantly); the only motion on the six controls is the
      stock Chakra `Switch` transition, suppressed by ST-5's `_motionReduce: { transition: 'none' }`
      clause on the `slotRecipes.switch` `solid` `control` + `thumb`.
  - **Expected:** the matchMedia + CSSOM reading is quoted; the state channels are TEXT (`Saving…`,
    `Saved`, the error text are DOM text, not motion); ST-5's `slotRecipes.switch` reduce clause
    is present in the loaded CSSOM AND the extended `focusRingViolations` recipe pin (the owning
    unit pin) is green, with the ST-2/ST-3 no-transition feedback assertions (corroborating pin)
    green.
  - **Fails if:** the reading is missing; the Switch `control`/`thumb` `animation`/`transition` runs
    under the reduce rule with no ST-5 `_motionReduce` clause in the CSSOM; the extended
    `focusRingViolations` pin does not cover the `_motionReduce` clause or is red; or the state is
    motion-gated (the feedback text appears only after a transition completes).
  - **Edge:** the live OS-preference flip is undrivable through the driver (no media-emulation
    lever) — the preference read + CSSOM + unit pin are the receipts.

## F-27 (A11Y-TARGET-SIZE / ST-3 + ST-5, live) — minimum target size on the migrated interactive controls

- [ ] **F-27.** Judge the single-sourced `A11Y-TARGET-SIZE` row. Measure `getBoundingClientRect`
      width × height of the rendered INTERACTIVE elements: the RadioCard items' pressable surface
      for `shell` / `opencode` / `copilot` (the element the user actually presses — NOT the
      visually hidden `terminal-default-type-<value>` input), `terminal-working-directory-input`,
      `db-settings-default-row-limit`, `db-settings-page-size`, and the confirm-destructive
      `Switch.Root` (`db-settings-confirm-destructive`). Design baseline per UI/UX §7: inputs clear
      24×24 natively (`Input size="sm"` renders 36 px tall) and the radio-card items clear 24×24;
      the `md` `Switch` renders a 40×20 px `control` — **red at tip `6ad9400`** — so the sizing-only
      fix is an **ST-3 Work bullet** (required behaviour in the already-owned
      `DatabaseClientSettings.tsx`): `Switch.Root` `minH="32px"` `minW="32px"` with its existing
      `alignItems="center"` (interactive root 40×32; testids/aria-label/persistence unchanged); the
      controls' recipes are the ones **ST-5** maps in `apps/ui/src/app/theme/system.ts` (no
      per-consumer sizing/outline in either panel). Control: measure a decorative element of
      comparable size (a section icon) — it MUST NOT fail.
  - **Expected:** each interactive element measures ≥ 24 × 24 CSS px (record each pair); the
    confirm-destructive interactive root measures 40×32 px (or ≥ 24 in both dimensions); the
    decorative control of the same size is not failed.
  - **Fails if:** any interactive control measures under 24 in either dimension (the un-sized `md`
    `Switch` `control` at 40×20 is the red state), or the decorative control is failed.
  - **Edge:** theme-independent — measured once.

## F-28 (design pin / ST-2 + ST-3, live) — `[pin]` the rendered save-feedback surface reads the pinned design direction

- [ ] **F-28.** Judge the design pin published in `.opencode/tmp/3487/triage.md` `## UI/UX Expert`
      — `**Design direction:** Immediate-apply inline feedback` (derived from
      `research/spikes/3469-settings-design-direction.md` §3.3) and its `**Design choices:**` — on
      the RENDERED Terminal and SQL Studio save-feedback surface: the six controls through
      `SettingsControlField` (Terminal "Default session type" + "Working directory"; SQL Studio
      "Default row limit" + "Page size") and `SettingsSettingRow` (SQL Studio "Confirm destructive
      statements"), the `Saving…` / `Saved` feedback lines and the `role="alert"` error line, in
      both shipped presets. Read the direction's named traits from that section and assert each on
      the rendered surface (spacing/radius, typography, state styling).
  - **Expected:** every named trait of `Immediate-apply inline feedback` is observable on the
    rendered controls and their feedback lines in both presets — the #3471 primitive scale (12 px
    group stack gap, `py={3}` row padding, `gap={1}` field stack, `borderRadius="md"` controls,
    Input `size="sm"`, Switch `size="md"`), the §2 typography (label `fontSize="sm" fontWeight={500}
    color="fg.default"`, description `fontSize="sm" color="fg.muted"`, feedback `fontSize="xs"
    color="fg.muted"`, error `fontSize="sm" color="fg.default"` beside a `status.errorStrong`
    `LuCircleAlert` icon), and the instant text-swap state (no animation on the feedback chrome;
    an error as word + icon + placement beneath the control, never colour alone).
  - **Fails if:** a rendered value is the stock Chakra default where the direction names a
    primitive trait (default Chakra spacing/radius, a non-token font size or colour on the
    feedback/error line), the feedback chrome animates (a transition/animation on the
    `Saving…`/`Saved`/error line), an error is colour-only (no word or no `LuCircleAlert` icon), or
    the direction's named traits are not observable on this surface.
  - **Edge:** assert on the rendered surface (computed style / rect), not source text.
  - **Pin:** the QA Plan's last row carries the `[pin]` marker bound to this name; if the UI/UX
    direction name or choices line changes, re-read this row and that row together.

---

_Evidence convention: a pass keeps `- [x]` and appends the observed value; a fail leaves `- [ ]`
with expected-vs-actual + repro; a row that could not run is `UNVERIFIED` with its named blocker.
A FAILED DRIVE (probe did not land, tile count 0, probe control did not move the counts) is never a
PASS._
