# settings-save — #3497 Agent & data write / error-surfacing extension

> Extension of the **settings-save** feature domain for pipeline feature **#3497**. These rows
> extend `functional.md` — the immediate-apply + inline-error contract as it now holds in the three
> Agent & data sections (Telemetry, Background capture, Database) after the #3471 redesign. Row ids
> `SV3497-n` are PROVISIONAL (G-549; re-read the folder tail before promoting).
>
> Rows map to the `## QA Expert` QA Plan in `.opencode/tmp/3497/triage.md`. Owning sub-tasks: **ST-1**
> (Telemetry), **ST-2** (Background capture), **ST-3** (Database).
>
> **Verification policy: live** — rendered-webview receipts on the served tree at the `Tested
> commit:`. This slice ships **NO telemetry producer** — no `telemetry_spans` leg (G-256 / G-596).
>
> **Tree condition (G-443):** live rows on the built served tree at the `Tested commit:`; structural
> rows on the pristine committed tree at the same commit.
>
> **The forced-failure lever (G-275).** `window.__fredoForceFailSettingWrite`
> (`SETTINGS_WRITE_FAIL_GLOBAL`, `apps/ui/src/applications/settings/useSettingsWrite.ts`): a non-empty
> string short-circuits the writer and settles `{ ok: false, error: <the string verbatim> }`; absent
> or `''` → the normal write. Set it with `tauri_webview_execute_js`, **assert it landed with a
> SEPARATE probe call** returning `string:<the value>` BEFORE driving, then clear it. A probe that
> does not return the string is a **FAILED DRIVE** → `UNVERIFIED`, never a PASS.
>
> **Read-back is DB-authoritative.** Read each setting through `settingsService.get` / the Tauri
> `get_setting` invoke, never the `localStorage` shadow alone.

- [ ] **SV3497-1 (AC2 / ST-1 + ST-3) — a failed write surfaces inline at the FAILING control in every
      one of the three sections.** With the lever set and probed, drive one write in EACH section: a
      Telemetry switch toggle (`settings-telemetry-tracing`), a Background capture toggle
      (`settings-ingest-autostart-toggle`), and a Postgres field commit (`settings-postgres-port-input`
      on a valid port) / Apply.
  **Expected:** each failing control renders the verbatim
      `Couldn't save this setting: forced save failure probe-3497` at its OWN error slot
      (`role="alert"`), NOT `Saved`; the persisted value is unchanged (DB-authoritative read); the
      section stays usable (its other controls + the section status region remain present). Clear the
      lever and re-drive each → the write succeeds and reports `Saved` at the issuing control.
  **fails if:** any of the three sections shows no error (a swallowed failure), the error is at a
      section level rather than the failing control, the persisted value changed despite the forced
      failure, or the error survives the later successful write.
  **Differs from (G-476):** the pre-redesign Telemetry world swallowed write failures and rendered
      nothing; the correct world renders the inline error — the readings differ.
  - **Edge:** the lever is read per `run()` (F-20); set a second distinct string to prove it is
    verbatim; `Saving…` may not paint (F-3).

- [ ] **SV3497-2 (AC2 / ST-1 + ST-3) — `Saved` renders ONLY at the issuing control; a later success
      clears a prior section error.** On Telemetry, with the lever set, fail a tracing toggle; clear
      the lever, then commit a different control (e.g. retention) and read both feedback slots + the
      section status region. Repeat on Database (fail a port commit, then a page/verbosity success).
  **Expected:** after the successful write, the earlier failing control's error node is gone/empty,
      `Saved` renders at the issuing control only, and the section status region no longer alerts.
  **fails if:** the earlier error persists, `Saved` renders at both controls, or the status region
      still alerts after a later success.
  - **Edge:** rapid option churn; a theme switch mid-edit.

- [ ] **SV3497-3 (AC3 / ST-3) — the Database batch reports its own outcome; no per-keystroke write.**
      With the lever set, change TWO Database fields (port + Log verbosity under Advanced) and
      activate `settings-postgres-apply` once.
  **Expected:** exactly ONE write batch is issued (one apply), the failure renders at
      `settings-postgres-apply-result` / the status strip verbatim, the persisted config is unchanged,
      and typing in the port field issues NO write until Apply.
  **fails if:** a write fires per keystroke, a second apply is queued, or the batch reports success
      on a forced failure.
  - **Edge:** double-click Apply (one restart, F-13 of `postgres-config`); Apply while clean (disabled).

## Regression

- [ ] **SV3497-R1 (AC5 / ST-1 + ST-3) — the retained write contract is unchanged.** No save footer or
  `Save` button appears in any of the three sections; the `settings-save/functional.md` F-1..F-28
  contract rows stay green for Terminal / SQL Studio; `DatabaseClientSettings` / `TerminalSettings` are
  out of this slice's scope; the write path (`apps/ui/src/applications/settings/index.tsx`,
  `useSettingsWrite.ts`) is unchanged except as the slice requires. No existing assertion is
  weakened/deleted (any refreshed assertion owned per G-125). Full contract:
  `.opencode/tests/settings-save/functional.md` F-13 / F-14 / F-15.
  **fails if:** a save footer/Save button reappears, a retired save-plumbing symbol returns, or a
  suite is renamed/removed.
