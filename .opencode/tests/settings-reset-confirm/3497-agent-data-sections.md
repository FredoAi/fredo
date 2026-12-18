# settings-reset-confirm — #3497 Agent & data reset / destructive-confirm extension

> Extension of the **settings-reset-confirm** feature domain for pipeline feature **#3497**. These
> rows extend `functional.md` — the per-control / per-section reset and the ONE destructive
> confirmation as they now hold in the three Agent & data sections (Telemetry, Background capture,
> Database) after the #3471 redesign. Row ids `RC3497-n` are PROVISIONAL (G-549; re-read the folder
> tail before promoting).
>
> Rows map to the `## QA Expert` QA Plan in `.opencode/tmp/3497/triage.md`. Owning sub-tasks: **ST-1**
> (Telemetry), **ST-3** (Database). Background capture declares no default-reset in this slice.
>
> **Verification policy: live** — rendered-webview receipts on the served tree at the `Tested
> commit:`. This slice ships **NO telemetry producer** — no `telemetry_spans` leg (G-256 / G-596).
>
> **Tree condition (G-443):** live rows on the built served tree at the `Tested commit:`.
>
> **Binding surfaces:** `SettingsResetButton` (`testId` = `settings-reset-button`,
> `SETTINGS_SECTION_RESET_LABEL` = `Reset section to defaults`; dialog `settings-reset-dialog` /
> `settings-reset-confirm` / `settings-reset-cancel` / `settings-reset-ack`),
> `SettingsDestructiveConfirm`, the Telemetry purge dialog (`settings-telemetry-purge`,
> `settings-telemetry-purge-confirm`, `-ack`, `-cancel`, `-run`, `-error`) and the Postgres reset
> dialog (`settings-postgres-reset-dialog`, `-ack`, `-cancel`, `-confirm`, `-error`).
>
> **The forced-failure lever (G-275).** `window.__fredoForceFailSettingWrite` — a non-empty string
> forces a failed write. Assert the lever landed with a SEPARATE probe call BEFORE driving.

- [ ] **RC3497-1 (AC2 / ST-1 + ST-3) — every default reset is discoverable, datum-named and disabled
      at default.** On Telemetry: read each `telemetry-<source>-reset` and
      `settings-telemetry-reset-section`. On Database: read `settings-postgres-port-mode-reset`,
      `settings-postgres-port-reset`, `settings-postgres-verbosity-reset`,
      `settings-postgres-reset-section`.
  **Expected:** each per-control reset's accessible name is datum-bound (`Reset <label> to <resolved
      default>`); each is DISABLED while its field already sits at its default (fresh mount AND after
      a reload/restart — the stored-path default, not the absent-key fallback, G-646); the section
      reset carries `Reset section to defaults`; activating a reset writes only the default and
      announces it. **`Reset database` is NOT among them and is never a default reset.**
  **fails if:** a reset is enabled at default (the #3488 round-1 stored-default defect), a name is a
      bare `Reset`, `Reset database` is grouped with the default resets, or the section reset is absent
      where a default exists.
  **Differs from (G-476):** a stored-default read defect leaves the retention/aggregation resets
      ENABLED at default; the correct world reads them disabled — the readings differ.
  - **Edge:** reset an already-default field (no-op); a section already at all defaults; a reset while
    a write is in flight.

- [ ] **RC3497-2 (AC2 / ST-1 + ST-3) — a failed reset RESTORES the user value (never a silent
      discard).** Set Telemetry Retention to `30` and Postgres verbosity to a non-default; set the
      forced-failure lever and probe it; activate the corresponding reset / section reset in each.
  **Expected:** for each, the previously persisted value is UNCHANGED (DB-authoritative read), the
      non-default value stays visible in the control, and the verbatim
      `Couldn't save this setting: forced save failure probe-3497` renders at the reset's own error
      slot (`role="alert"`). Clear the lever and re-drive → the reset succeeds and reports the default.
  **fails if:** a failed reset silently discards the user value, the error is missing, or the section
      reports success.
  - **Edge:** the Postgres section reset only moves the FORM drafts (nothing commits until Apply); the
    password stays write-only and is never reset-able.

- [ ] **RC3497-3 (AC2 / ST-1 + ST-3) — the two destructive actions confirm with focus + ack.**
      Activate `settings-telemetry-purge` (Telemetry) and `settings-postgres-reset` (Database).
  **Expected — Telemetry purge:** ONE `settings-telemetry-purge-confirm` (`role="alertdialog"`
      `aria-modal="true"`), title `Purge telemetry data?`, consequence line naming permanent deletion
      of spans/metrics/logs, ack `settings-telemetry-purge-confirm-ack` (label
      `I understand this permanently deletes all telemetry data`), initial focus on
      `settings-telemetry-purge-confirm-cancel`, confirm `…-run` DISABLED until ack.
  **Expected — Reset database:** ONE `settings-postgres-reset-dialog` (`role="alertdialog"`), title
      `Reset the database?`, consequence naming permanent deletion with no backup, ack
      `settings-postgres-reset-ack`, initial focus on `settings-postgres-reset-cancel`, confirm
      `settings-postgres-reset-confirm` DISABLED until ack.
  **Expected — both:** on confirm / cancel / Escape focus returns to the trigger; a rapid
      double-activation invokes the action AT MOST once; NO default reset and NO other control invokes
      `telemetry_purge` / `reset_postgres_database`.
  **fails if:** the confirm is enabled before ack, initial focus is on the destructive confirm, focus
      is lost to `body`, a default reset purges/resets, or a bespoke dialog opens.
  **Differs from (G-476):** a defect that reuses the shared reset for the destructive action or drops
      the ack gate reads a different dialog state than the correct world.
  - **Edge:** ack state resets on each re-open; Escape with the ack checked.

## Regression

- [ ] **RC3497-R1 (AC5 / ST-1 + ST-3) — the retained reset/confirm contract is unchanged.** The
  `settings-reset-confirm/functional.md` F-1..F-30 rows stay green; the Theming resets + the
  Appearance/Layout #3496 rows (`RC3496-1..RC3496-4`) stay green; the shared
  `SettingsResetButton` / `SettingsDestructiveConfirm` primitives are unchanged; the Telemetry
  section reset writes the six keys in ONE pass and never calls `telemetry_purge`. No existing
  assertion is weakened/deleted (a refreshed assertion owned per G-125).
  **fails if:** a retained row is weakened, the shared dialog contract changes, or a suite is
  renamed/removed.
