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
> **The forced-failure lever (G-275) — SCOPED to the carriers that actually write through it.**
> `window.__fredoForceFailSettingWrite` (`SETTINGS_WRITE_FAIL_GLOBAL`,
> `apps/ui/src/applications/settings/useSettingsWrite.ts`) is read by `useSettingsWrite` /
> `settingsService.set`: a non-empty string short-circuits the writer and settles
> `{ ok: false, error: <the string verbatim> }`; absent or `''` → the normal write. Set it with
> `tauri_webview_execute_js`, **assert it landed with a SEPARATE probe call** returning
> `string:<the value>` BEFORE driving, then clear it. A probe that does not return the string is a
> **FAILED DRIVE** → `UNVERIFIED`, never a PASS.
>
> **It reaches ONLY the carriers that write via `settingsService.set`: the Telemetry controls and the
> Postgres PER-CONTROL resets.** It does **NOT** reach `setIngestAutostart`
> (`ingestAutostartStore.ts:103-114` → the Rust `ingest_autostart_set` command,
> `applications/settings/autostart.rs:442`) or `applyPostgresConfig` (`postgresConfigStore.ts:221-231`
> → `pg_config_apply`), so it MUST NEVER be named as their failure lever. Those arms use the levers
> named on their own rows: the ingest receiver's unit assertion (SV3497-1) and the Database batch's
> port-collision path (SV3497-3).
>
> **Read-back is DB-authoritative.** Read each setting through `settingsService.get` / the Tauri
> `get_setting` invoke, never the `localStorage` shadow alone.

- [ ] **SV3497-1 (AC2 / ST-1 + ST-2) — a failed write surfaces inline at the FAILING control: the
      Telemetry leg is LIVE, the Background-capture leg is a DEFENSIVE RECEIVER with a NAMED gap.**
      (a) **Telemetry (live, lever):** with `__fredoForceFailSettingWrite` set and probed, toggle
      `settings-telemetry-tracing`. (b) **Background capture (defensive receiver, unit level):** the
      login-entry switch `settings-ingest-autostart-toggle` does NOT write through `useSettingsWrite`
      (`handleToggle` → `setIngestAutostart` → the Rust `ingest_autostart_set` command), and a grep of
      `applications/settings/autostart.rs` for `ENV`/`FORCE`/`FAIL` returns only a comment-only hit —
      there is **NO failure seam for `ingest_autostart_set` in the shipped set**, so the write-failure
      lever cannot reach it. Assert the receiver that DOES exist at unit level: the `catch → setError(…)`
      path renders `settings-ingest-autostart-error` (`IngestAutostartSettings.tsx:418-419`).
  **Expected (Telemetry, live):** the failing toggle renders the verbatim
      `Couldn't save this setting: forced save failure probe-3497` at its OWN error slot
      (`role="alert"`, `telemetry-tracingEnabled-error`), NOT `Saved`; the persisted value is unchanged
      (DB-authoritative read); the section stays usable (its other controls + the section status region
      remain present). Clear the lever and re-drive → the write succeeds and reports `Saved` at the
      issuing control.
  **Expected (Background capture, defensive receiver):** the component's error surface EXISTS and is
      asserted — the `catch` sets the error state and `settings-ingest-autostart-error` renders with a
      next step; the switch does not falsely report success. Driven at unit level, never a live
      write-failure drive.
  **fails if:** the Telemetry failure is swallowed, the error is at a section level rather than the
      Telemetry control, the persisted value changed despite the forced failure, the Telemetry error
      survives the later successful write, or the ingest receiver's `settings-ingest-autostart-error`
      surface is absent.
  **Differs from (G-476):** the pre-redesign Telemetry world swallowed write failures and rendered
      nothing; the correct world renders the inline error — the readings differ.
  **Reachability gap (NAMED, follow-up owner: QA Expert → Product Owner).** The Background-capture arm
      has NO drivable precondition in the shipped set; an `FREDO_INGEST_AUTOSTART_FAIL`-style seam for
      `ingest_autostart_set` is the follow-up (a separate spec). This is a corrected CLAIM — the row
      previously named a lever that never reached the control — **not** a narrowed AC: the error surface
      still exists and is still asserted, and the Database batch's failure surface is re-cut on SV3497-3.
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
      **Lever: the port-COLLISION path** (stated explicitly). `applyPostgresConfig` does NOT write
      through `useSettingsWrite`/`settingsService.set`, so `__fredoForceFailSettingWrite` cannot reach
      it — the batch failure is driven by a real `pg_config_apply` refusal, not a test-only global.
      **Discover the colliding port AT DRIVE TIME from THIS running env; never hardcode another
      profile's port.** Read `ports.mcp` from the env's OWN manifest (`.opencode/tmp/envs/<envId>/manifest.json`):
      for `spec3497` that is `16491`, the MCP-bridge port the app already binds
      (`dev-env.ps1` port-block slot 50 → base `16000 + 10*(50-1) = 16490`, MCP `= base + 1`, Vite
      `= base`). The legacy `9223` MCP / `4318` OTLP literals are SHARED-profile defaults that this
      isolated slot does NOT hold, so a probe pinned there collides with nothing. Set Port mode = Fixed,
      pin `settings-postgres-port-input` to the discovered env-bound port, change a second field (Log
      verbosity under Advanced) and activate `settings-postgres-apply` once.
      **Premise derivation (G-652 / G-476) — read every field, literal, code or path at its SOURCE
      before it binds, never from a command's NAME and never from a sibling struct's field of the same
      spelling.** The batch outcome's kind literal is the `failureKind` field of
      **`PgConfigApplyResult`** — the APPLY RESULT struct (`state.rs:707-718`; ST-3 adds
      `failure_kind: Option<PgFailureKind>`, wire key `failureKind`; client
      `postgresConfigStore.ts:68-73`, projected in `normalizeApplyResult` via `isFailureKind`) — read
      on the `invoke('pg_config_apply', …)` return value. It is NOT the same-spelled `failureKind` on
      **`PgSupervisorStatusView`** (the `pg_supervisor_status` view, `postgresConfigStore.ts:91-99`):
      two different structs, one spelling. After a collision the supervisor is re-read `ready` with
      `failureKind: null`, so a probe that reads the STATUS view returns `null` and can never satisfy
      this row's clause 1 — the two must not be conflated.
  **Expected:** the `invoke('pg_config_apply', { port: <the discovered env-bound port>,
      logVerbosity: 'info' })` result — the `PgConfigApplyResult` — returns `ok: false` with
      `result.failureKind === 'portInUse'` (its OWN field, NOT `pg_supervisor_status`'s view field);
      the batch failure renders VERBATIM at `settings-postgres-apply-result` / the status strip
      **and** `settings-postgres-port-error` names the port while the draft stays Fixed (the port
      field does NOT unmount); the persisted config is unchanged (DB-authoritative read); typing in
      the port field issues NO write until Apply.
  **fails if:** a write fires per keystroke, a second apply is queued, the batch reports success on the
      port collision, or the collision surfaces only at `settings-postgres-apply-result` with no
      `settings-postgres-port-error`. The `settings-postgres-port-error` clause and the
      verbatim-at-`settings-postgres-apply-result` clause are NEVER narrowed — the ST-3 fix makes both
      reachable; a re-cut that cannot pass on the fixed tree is a product finding, not a licence to
      relax them (G-583).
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
