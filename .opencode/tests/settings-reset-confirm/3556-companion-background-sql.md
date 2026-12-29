# settings-reset-confirm — #3556 Companion / Background / SQL Studio extension

> Extension of the **settings-reset-confirm** feature domain for pipeline feature **#3556** (Slice B
> of #3526's split). These rows extend `functional.md` — the reset-to-defaults contract, the ONE
> destructive confirmation and the per-section write-result status as they must now hold on the
> three remaining feature-owned surfaces: **Companion** (Voice input group + Behavior group),
> **Background** (Desktop Background group in Appearance) and **SQL Studio** (the migrated
> destructive confirmation). Row ids `RC3556-n` / `RC3556-A n` / `RC3556-R n` are **PROVISIONAL
> (G-549)** — re-read this file's tail before promoting.
>
> Rows map 1:1 to the `## QA Expert` QA Plan in `.opencode/tmp/3556/triage.md` (rows Q-1 … Q-16, the
> three perceptual a11y rows, and the regression rows). Owning sub-tasks (as declared in that
> plan's `### Sub-issue Decomposition` at `8849431b`): **ST-1** `CompanionContext` setter contract,
> **ST-2** Voice input group reset + truthful status, **ST-3** Behavior group reset + engine-group
> status, **ST-4** Background reset + `SettingsStatusRegion`, **ST-5** SQL Studio destructive
> confirmation migration. ST-2/ST-3 require ST-1.
>
> **Verification policy: live** — rendered-webview receipts on the built served tree at the
> `Tested commit:`. This slice ships **NO telemetry producer** — no `telemetry_spans` leg
> (G-256 / G-596); the CLI emit path writes RTDB rows, never spans. The receipt is a
> `tauri_webview_*` DOM / computed-style / geometry read or a screenshot attached to the posted
> `## Tests Runs` verdict.
>
> **Tree condition (G-443).** Every live row is taken on the built served tree at the
> `Tested commit:` — the Settings window and the SQL Studio window opened from the running app in
> the issue's isolated env slot (`dev-env.ps1 -Action Up -Spec 3556 -EnvId spec3556 -EnvSlot 1
> -RequireIsolation`). Structural rows name the pristine committed tree at the same commit.
>
> **Read-back is DB-authoritative.** "read back" means
> `window.__TAURI__.core.invoke('get_setting', { key })` in the webview (or the embedded store
> through `telemetry-query.ps1 -Manifest .opencode/tmp/envs/spec3556/manifest.json`) — **never** the
> `localStorage` shadow alone, because `settingsService.set` writes that shadow synchronously BEFORE
> the IPC settles (`apps/ui/src/applications/settings/index.tsx:151`).
>
> **The forced-failure lever (G-275).** `window.__fredoForceFailSettingWrite`
> (`SETTINGS_WRITE_FAIL_GLOBAL`, `apps/ui/src/applications/settings/useSettingsWrite.ts:47`) — a
> **non-empty string** short-circuits the writer and settles `{ ok: false, error: the string
> verbatim }`; absent or `''` → the normal write. Set it with `tauri_webview_execute_js`, assert it
> landed with a **SEPARATE** probe call BEFORE driving, clear it afterwards:
>
> ```js
> // 1 — set
> window.__fredoForceFailSettingWrite = 'forced settings write failure probe-3556';
> // 2 — probe (SEPARATE execute_js call; read the returned string)
> typeof window.__fredoForceFailSettingWrite + ':' + window.__fredoForceFailSettingWrite
> // must read: string:forced settings write failure probe-3556
> // 3 — clear after the case
> delete window.__fredoForceFailSettingWrite;
> ```
>
> A probe that does not return the string is a **FAILED DRIVE** — record `UNVERIFIED` with its
> reason, re-drive, never a PASS and never a product FAIL.
>
> **Lever reach (G-475 / G-294).** At the pinned tip `8849431b` the lever is read ONLY in
> `useSettingsWrite.ts:58-62,92-95` and `zoneLayoutStore.ts:168-173`; the three writers this slice
> surfaces (the Companion setters, `backgroundStore.selectBackground`, the backend-mode write) do
> **not** consult it. The plan's ST-1/ST-3/ST-4 route those writes through `useSettingsWrite`
> controllers (or an equivalent per-write lever read, the `zoneLayoutStore.ts:168-173` precedent) —
> **RC3556-7 and RC3556-8 are UNVERIFIED until that lands** (G-275 / G-300), never a PASS by
> plausible reading.
>
> **Pinned binding surfaces (`## UI/UX Expert` record, direction `Quiet Recovery`).**
> `companion-voice-group-reset` (`Reset Voice input to defaults`, row `Voice input defaults`,
> feedback/error `companion-voice-group-reset-feedback` / `-error`, outcome
> `Voice input reset to defaults.`); `companion-group-behavior-reset` (`Reset Behavior to defaults`,
> row `Behavior defaults`, feedback/error `companion-group-behavior-reset-feedback` / `-error`,
> outcome `Behavior reset to defaults.`) — the hook name is **settled** (planning round 1): it is
> `companion-group-behavior-reset` in the UI/UX binding table, the Architect's ST-3 / API sketch and
> QA row Q-2 (the earlier `companion-behavior-group-reset` spelling is retired); the reset restores
> all FIVE Behavior-scope keys; `desktop-background-reset` (`Reset Desktop Background to None`, row
> `Desktop Background defaults`, feedback/error `desktop-background-reset-feedback` / `-error`);
> `desktop-background-status` (the new `SettingsStatusRegion`); SQL Studio
> `db-destructive-confirm` / `-title` / `-consequence` / `-ack` / `-cancel` / `-run` / `-error` (the
> retired bespoke hooks `db-destructive-class`, `db-destructive-preview`, `db-destructive-backdrop`
> render ZERO nodes); acknowledgement label
> `I understand this statement changes data and cannot be undone`; dialog title
> `Confirm destructive statement`; consequence sentence
> `This statement is classified ` + class word + `. Running it can modify or delete data and cannot
> be undone. Nothing runs until you confirm.` then `Statement preview:` and the preview verbatim.
> Shared status literals: `Saving…`, `Saved`, `Couldn't save this setting: ` + the error verbatim.

---

## AC1 — Reset to defaults (Voice input group · Behavior group · Desktop Background)

- [x] **RC3556-1 (Q-1 · ST-2, requires ST-1) — Voice input group: per-control resets preserved, group-level reset added.**
  Settings → Companion (`settings-nav-companion`). Persist non-defaults: voice **on**
  (`Fredo_companion_voice_enabled` `true`) and a non-default input device id
  (`Fredo_companion_voice_device_id` non-empty); read back both keys. Read the two shipped
  per-control resets by accessible name — `Reset Hold Space to dictate to default`
  (`VoiceInputSettings.tsx:172,456`) and `Reset Input device to default` (`:175,572`) — then
  activate `companion-voice-group-reset` inside `companion-group-voice-input`.
  **Expected:** both per-control resets still exist and each returns ONLY its own key; the
  group-level reset writes BOTH keys to their defaults (`false`, `''`) through the same
  `settingsService.set` path as a normal edit (read back with `get_setting`);
  `companion-voice-settings-announcer` announces `Voice input reset to defaults.` on success (row
  feedback `Saving…` then `Saved`); the reset is `disabled` only when BOTH keys sit at their
  defaults; **no** acknowledgement checkbox, **no** destructive dialog.
  **fails if:** only per-control resets exist, a group reset opens an ack-gated destructive dialog,
  or only one of the two keys returns.
  **Differs from (G-476):** the shipped tree has NO group reset and the keys read back unchanged; the
  correct world reads two defaults plus a status message.
  - **Edge:** group already at all defaults (disabled; an all-default activation issues no write and
    no status change); one key non-default and one at default; voice OFF while the device id is
    non-default; reset while a write is in flight; a live dictation session is stopped when the
    reset disables voice.

- [x] **RC3556-2 (Q-2 · ST-3, requires ST-1) — Behavior group: ONE group reset restores the FIVE Behavior-scope keys.**
  Persist non-defaults: visibility OFF (`Fredo_companion_visible` `false`), auto-return `90`
  (`Fredo_companion_idle_timeout`), send-during-reply `interrupt`
  (`Fredo_companion_send_during_reply`), grace `5000` (`Fredo_companion_reply_leave_grace_ms`),
  backend mode GPU (`llama_server_backend`). Read the five per-control resets by accessible name —
  `Reset Show Fredo Companion to default` (`CompanionSettingsPanel.tsx:708`),
  `Reset Auto-return after inactivity to default` (`:750`),
  `Reset Sending while Fredo is replying to default` (`:793`),
  `Reset Keep replies open after the pointer leaves to default` (`:824`),
  `Reset Companion backend to default` (`:216`, inside the `Companion engine` group in the collapsed
  `Advanced` disclosure). Then activate `companion-group-behavior-reset` inside
  `companion-group-behavior`.
  **Expected:** each per-control reset still exists and returns its own control to its default; ONE
  group reset returns ALL FIVE to their defaults — visible `true`, idle `60`, send `'queue'`, grace
  `2000`, backend `'auto'` — each read back with `get_setting` through the same persistence path a
  normal edit uses; the four in-group legs announce `Behavior reset to defaults.` in
  `companion-settings-commit-announcer` (row feedback `Saving…` then `Saved`), the backend leg
  announces in `companion-backend-announcer` and errors in `companion-backend-mode-error`; the row
  description names the backend explicitly (G-475); no acknowledgement checkbox, no destructive
  dialog.
  **fails if:** the group exposes per-control resets only, the group reset restores a SUBSET (grace
  stays `5000`, send stays `interrupt`, backend stays `gpu`), a per-control reset is dropped, or it
  routes through a destructive dialog.
  **Differs from (G-476):** the shipped tree renders no group reset and leaves every non-default in
  place; a four-key implementation leaves `llama_server_backend` at `gpu`.
  - **Edge:** a key already at its default (not rewritten); the backend-mode row sits in the
    `companion-group-engine` group inside the collapsed `Advanced` disclosure (the group reset still
    writes it — AC1's Scope bullet names backend mode in the Behavior group); an invalid draft in
    the idle/grace number inputs at reset time; visibility OFF→ON still broadcasts presence
    (`CompanionContext.tsx:558-567`).

- [x] **RC3556-3 (Q-3 · ST-4) — Desktop Background: the section reset returns the background to `'none'`.**
  Settings → Appearance (`settings-nav-appearance`). Pick a non-default tile
  (`desktop-background-option-ID`, e.g. `grid`) and read back
  `get_setting('Fredo_desktop_background')` = that id; then activate `desktop-background-reset`
  (label `Reset Desktop Background to None`, row `Desktop Background defaults`, feedback/error
  `desktop-background-reset-feedback` / `-error`; the ONE reset row is BOTH the per-control and the
  section-level reset — the background is a single-setting section).
  **Expected:** the persisted key reads back `none` (`DEFAULT_BACKGROUND_ID`, `backgroundStore.ts:38`);
  `desktop-background-option-none` is the ONE selected tile (`aria-checked="true"`,
  `data-selected="true"`, exactly one in the radiogroup); the shell backdrop repaints off (the same
  module store, `useBackgroundId`); `desktop-background-status` announces the outcome (`Saved` on
  success — see RC3556-9); no ack dialog.
  **fails if:** `desktop-background-reset` is absent, the reset writes an empty/unknown value instead
  of `none`, or the radiogroup still marks the previous tile selected.
  **Differs from (G-476):** the shipped tree has zero reset controls in the group and keeps the
  selected id persisted; the correct world reads `none` and one checked tile.
  - **Edge:** already at `none` (disabled); reset FROM the `life` tile (the engine-backed thumbnail
    must not start the automaton); reset while `hydrateBackground` is still in flight (dirty guard
    `backgroundStore.ts:100-119` must not let the late read clobber the reset).

- [x] **RC3556-4 (Q-16 · ST-2, ST-3, ST-4) — no default reset is treated as a destructive action.**
  Enumerate every default-reset affordance on the three surfaces (the three group/section resets
  plus the seven per-control resets) and activate each one.
  **Expected:** none opens a `role="alertdialog"` with a `settings-destructive-ack` /
  `settings-reset-ack` checkbox; none carries the `status.errorTint` / `status.errorStrong`
  destructive treatment; none invokes a data-modifying command. The ONLY acknowledged confirmation
  on these surfaces is SQL Studio's statement dialog (RC3556-5).
  **fails if:** a default reset opens an acknowledgement gate or is painted as destructive.
  - **Edge:** a default reset immediately followed by a destructive confirm.

---

## AC2 — SQL Studio destructive confirmation onto the ONE shared alertdialog (ST-5)

- [x] **RC3556-5 (Q-4 · ST-5) — one shared `alertdialog`, consequence in words, acknowledgement required.**
  SQL Studio window (`database-client`), an ordinary READ-WRITE connection. Create a QA scratch table
  (`CREATE TABLE qa_3556(x int)`) and run a destructive statement against it
  (`DELETE FROM qa_3556`, `UPDATE qa_3556 SET x = 1`, `DROP TABLE qa_3556`) — the backend answers
  `confirmationRequired` (`lib/types.ts:163-173`) instead of executing. Read the dialog that renders.
  **Expected:** exactly ONE `role="alertdialog"` node (`aria-modal="true"`, `aria-labelledby`
  resolving to a `Dialog.Title` rendered as a `div`, never a heading element) — the shared
  `SettingsDestructiveConfirm` (`SettingsSectionPrimitives.tsx:717-905`) through the thin
  `DestructiveConfirm.tsx` adapter; **ZERO `[role="dialog"]` nodes**; hook mapping
  `db-destructive-confirm` (testId), `db-destructive-title` (`Confirm destructive statement`),
  `db-destructive-consequence` (carries both the class word — `read` / `write` / `ddl` /
  `destructive` / `unknown` — and the full preview verbatim, in the pinned sentence),
  `db-destructive-ack` (`I understand this statement changes data and cannot be undone`),
  `db-destructive-cancel` (`Cancel`), `db-destructive-run` (`Run statement`),
  `db-destructive-error`; the retired hooks `db-destructive-class`, `db-destructive-preview`,
  `db-destructive-backdrop` render ZERO nodes; `db-destructive-run` is `disabled` until
  `db-destructive-ack` is ticked.
  **fails if:** a `[role="dialog"]` renders, no `[role="alertdialog"]` opens, the class word or the
  preview is missing from `db-destructive-consequence`, a retired hook still renders, or the run
  button is enabled before the acknowledgement is ticked.
  **Differs from (G-476):** the shipped tree renders `[role="dialog"]` `db-destructive-confirm` with
  an unconditionally enabled `db-destructive-run` plus the three retired hooks; the correct world
  renders one `[role="alertdialog"]` with the run button disabled until ack.
  - **Edge:** every statement class renders its own class word; a very long preview is carried
    verbatim inside the one consequence text; the ack resets on re-open (confirm disabled again).

- [x] **RC3556-6 (Q-5 · ST-5) — initial focus Cancel, focus returns to the trigger on EVERY close path.**
  Open the confirmation (RC3556-5) and read `document.activeElement`; then close by (i) Cancel,
  (ii) Escape, (iii) confirm/run, (iv) outside-dismiss — after EVERY path read
  `document.activeElement` again. Drive at least one open from the Run button (`db-query-run`) and
  one from the editor's Ctrl+Enter path.
  **Expected:** on open `document.activeElement` is `db-destructive-cancel`; after EVERY close path
  the active element is the control that opened the dialog — the `triggerRef` captured synchronously
  in `QueryTabs.tsx` `handleRun` (`:347-353`) as `document.activeElement` when it is a connected
  `HTMLElement` other than `body` (`db-query-run` on click, `db-query-editor` on Ctrl+Enter), else
  `[data-testid="db-query-run"]` — and the primitive stays MOUNTED across open→closed
  (`open={confirmation !== null}`) so its focus-return effect sees the close
  (`SettingsSectionPrimitives.tsx:752-765`); never `document.body`, never a detached node.
  **fails if:** focus lands anywhere but `db-destructive-cancel` on open, or returns to `body` or
  nowhere after close, or the `triggerRef` prop is not wired from `QueryTabs.tsx`.
  **Differs from (G-476):** the shipped tree sets `restoreFocus={false}` (`DestructiveConfirm.tsx:53`)
  so the close leaves `document.activeElement` on `body`; the correct world reads `db-query-run` (or
  the editor) back.
  - **Edge:** trigger unmounted between open and close (defensive arm — SQL Studio renders no `h2`
    and the Run button/editor stay mounted under the dialog); `busy` is NOT wired — while the
    statement runs the dialog has already closed (`handleConfirm` nulls `confirmation` before
    `execute`); Escape while the ack is ticked; re-open lands focus back on `db-destructive-cancel`.
  - **Round 1 (2026-12-29, served tree `spec/3556 @ 535c2e4d`, isolated env `spec3556`) — FAIL
    (confirm close path when the trigger is the Run button).**
    **Expected:** after EVERY close path the active element is the control that opened the dialog
    (the `triggerRef`), never `document.body`.
    **Actual:** open focus is `db-destructive-cancel` on every open (Run-button click, focused
    button + click, Ctrl+Enter) ✓; cancel → focus returns to the captured trigger (`db-query-editor`
    when the editor was the trigger) ✓; Escape → focus returns to `db-query-run` when the Run
    button was the trigger ✓; Ctrl+Enter + confirm → focus returns to `db-query-editor` ✓; **confirm
    when the Run button was the trigger → `document.activeElement === document.body`, and it stays
    `BODY` after the statement finishes.** Measured with a 5 ms sampler: at confirm-click +15..25 ms
    `db-query-run.disabled === true` (the statement is running; `execute` sets `running: true` in the
    same state update that nulls `confirmation`), the dialog content unmounts (~135 ms) and focus
    falls to `BODY`; no `focusin` event fires at all; `runDisabled` flips back to `false` at ~36 ms,
    but focus is never restored.
    **Repro (live):** SQL Studio → connect read-write connection → type `DELETE FROM qa_3556` (or any
    destructive statement) → focus the Run button (`document.querySelector('[data-testid="db-query-run"]').focus()`)
    and click it (activeElement at `handleRun` = `db-query-run`) → dialog opens with focus on Cancel
    → tick the acknowledgement → click `db-destructive-run` → read `document.activeElement` after
    200 ms and 900 ms: `BODY` (expected `db-query-run`).
    **Cause:** `SettingsSectionPrimitives.tsx:752-765` calls `target.focus()` on `triggerRef.current`
    in the `open→false` effect; on the confirm path the trigger (the Run button) is `disabled` for
    the duration of the execution (the same commit that closes the dialog), so `focus()` is a no-op
    and the dialog unmounts leaving focus on `body`. (Cancel/Escape paths work because the trigger is
    not disabled then; the editor-trigger path works because a textarea is not disabled while
    running.)
    **Failing clause:** "focus lands on `body` … after close" (Q-5 fails-if) / "focus returns to the
    trigger on every close path" (QA pass/fail criteria).
  - **Round 2 (RETRY, 2026-12-29, served tree `spec/3556 @ 4fc39fd1` after the re-serve, isolated env
    `spec3556`) — FAIL (STILL). The round-2 fix (`pendingConfirmFocusRef` + settle effect in
    `QueryTabs.tsx`) does not restore focus live.**
    **Expected (round 2):** after the confirm close path, once the statement settles,
    `document.activeElement` is the captured trigger (`db-query-run` / `db-query-run-all` /
    `db-query-editor`), never `document.body`.
    **Actual (three live drives, all identical):** open focus `db-destructive-cancel` ✓; Cancel →
    `db-query-run` ✓; Escape → `db-query-run` ✓; Ctrl+Enter + confirm → `db-query-editor` ✓;
    **confirm with the Run button as the trigger → `document.body` at 1.5 s after settle** (5 ms
    sampler, three runs: `16 ms db-destructive-ack|runDisabled=true|dialogs=1` → `37 ms
    db-destructive-ack|runDisabled=false|dialogs=1` (settle commit) → `127 ms BODY|dialogs=0` →
    stays `BODY`; zero `focusin` events). **The `db-query-run-all` trigger leg is the same:**
    `17 ms db-destructive-ack|runAllDisabled=true|dialogs=1` → `38 ms
    db-destructive-ack|runAllDisabled=false|dialogs=1` → `125 ms BODY|dialogs=0` → stays `BODY`.
    **The confirm-button-focused activation (focus on `db-destructive-run`, the real mouse/keyboard
    state) is the same:** `22 ms db-destructive-run|runDisabled=true|dialogs=1` → `44 ms
    db-destructive-run|runDisabled=false|dialogs=1` → `115 ms BODY|dialogs=0` → stays `BODY`.
    **Cause (live):** the settle effect runs in the commit where `running` flips true→false
    (~37–44 ms). At that commit the Ark dialog's exit `Presence` has NOT yet unmounted the dialog
    (it unmounts at ~115–127 ms after the exit animation), so `document.activeElement` is still the
    dialog's focused control (`db-destructive-ack` or `db-destructive-run`) — **not `body`**. The
    effect's no-steal guard (`if (document.activeElement !== document.body) return;`) therefore
    returns early **and the line before it has already cleared `pendingConfirmFocusRef.current =
    false`**, so no second attempt ever runs; when the exit `Presence` unmounts the dialog, focus
    falls to `document.body` and stays there. The jsdom unit pins (`QueryTabs.test.tsx` 32 passed,
    including the deferred-promise focus test) are green because jsdom unmounts the dialog
    synchronously on `open=false` (no exit animation), so the guard passes there; the real browser
    exit animation separates the settle from the unmount. **Fix direction for round 3:** keep the
    pending flag until focus is actually restored (don't clear it when the guard returns), and
    restore after the dialog content is gone — e.g. wait for the dialog element/unmount (rAF or the
    primitive's exit-complete / `role="alertdialog"` gone) with a bounded retry, then focus the
    trigger when `document.activeElement === document.body` (or the dialog is detached) and the
    trigger is connected and enabled.
    **Repro (live):** open SQL Studio at `4fc39fd1` → connect the read-write connection → type a
    destructive statement → focus `db-query-run` and activate it → dialog opens (focus on Cancel) →
    tick the acknowledgement → activate `db-destructive-run` → sample `document.activeElement` every
    5 ms: it is `db-destructive-run`/`db-destructive-ack` at the settle (`disabled` false, dialog
    still in DOM), then `BODY` once the dialog unmounts, and stays `BODY` (expected `db-query-run`).
    **Failing clause:** Q-5 fails-if "focus lands on `body` … after close" / "focus returns to the
    trigger on every close path".
  - **Round 3 (RETRY, 2026-12-29, served tree `spec/3556 @ 33d4c955` after the re-serve, isolated env
    `spec3556`) — PASS. The detach-aware restore effect restores focus to the captured trigger on
    the confirm close path after the exiting alertdialog detaches (one `focusin`), and Cancel /
    Escape still return focus to the trigger.**
    **Expected (round 3):** open focus `db-destructive-cancel`; after the confirm close path, once
    the statement settles AND the exiting `[role="alertdialog"]` detaches, `document.activeElement`
    is the captured trigger (`db-query-run` / `db-query-run-all` / `db-query-editor`), never
    `document.body`, with exactly one `focusin` on the trigger after the confirm (rounds 1–2
    recorded zero).
    **Actual (5 ms sampler + `focusin` capture listener per drive):**
    - **Run-button trigger, confirm:** open focus `db-destructive-cancel`; `23 ms
      db-destructive-ack|runDisabled=true|dialogs=1` → `45 ms db-destructive-ack|runDisabled=false|
      dialogs=1` (settle commit; the waiter arms, no restore yet) → **`130 ms focusin:db-query-run`
      with `db-query-run|runDisabled=false|dialogs=0`** → activeElement at 1.8 s = `db-query-run`;
      exactly ONE `focusin` (`db-query-run`); history 25 → 26 (executed once).
    - **`db-query-run-all` trigger, confirm:** `17 ms db-destructive-ack|runAllDisabled=true|dialogs=1`
      → `45 ms db-destructive-ack|runAllDisabled=false|dialogs=1` → **`154 ms
      focusin:db-query-run-all` with `dialogs=0`** → activeElement `db-query-run-all`; exactly ONE
      `focusin`; history 26 → 27.
    - **Confirm-button-focused activation (fresh open via Run button, ack ticked, focus on
      `db-destructive-run`):** `16 ms db-destructive-run|runDisabled=true|dialogs=1` → `39 ms
      db-destructive-run|runDisabled=false|dialogs=1` → **`148 ms focusin:db-query-run` with
      `dialogs=0`** → activeElement `db-query-run`; exactly ONE `focusin`; history 28 → 29.
    - **Editor Ctrl+Enter trigger, confirm:** open focus `db-destructive-cancel`; the primitive's
      close-focus attempt restores the editor at the close commit (`16 ms focusin:db-query-editor`,
      `17 ms db-query-editor|dialogs=1`) and the detach waiter takes the no-steal branch (focus
      stays `db-query-editor` through `117 ms dialogs=0`); activeElement `db-query-editor` at 1.8 s.
    - **Cancel (Run-button trigger):** open focus `db-destructive-cancel`; Cancel → dialog closed,
      focus `db-query-run`, history 29 → 29.
    - **Escape (Run-button trigger):** open focus `db-destructive-cancel`; Escape → dialog closed,
      focus `db-query-run` at 400 ms and 1200 ms (stable), history 29 → 29.
    - **Synchronous double activation of `db-destructive-run`:** `20 ms db-destructive-ack|dialogs=1`
      → `153 ms focusin:db-query-run` with `dialogs=0` → activeElement `db-query-run`; history
      31 → 32 (executed once); `UPDATE qa_3556 SET x = x + 20` applied once (x [42,43,44] →
      [62,63,64]).
    - **No-steal leg (live, attempted):** focusing another control while the exiting dialog is still
      mounted is bounced back into the dialog by the Ark focus trap until the dialog detaches (the
      waiter then sees the dialog's control → detach → body → restores the trigger); the no-steal
      branch itself is unit-pinned (`QueryTabs.test.tsx` detach-aware no-steal leg) — disclosed, not
      a failure.
    **Repro (live):** SQL Studio at `33d4c955` → connect the read-write connection → type a
    destructive statement → focus `db-query-run` and activate it → dialog opens (focus Cancel) →
    tick the acknowledgement → activate `db-destructive-run` → sample every 5 ms: `runDisabled=true`
    (~16–23 ms) → settle with the dialog still mounted (~39–45 ms) → dialog detaches + exactly one
    `focusin` on `db-query-run` (~130–154 ms, `dialogs=0`) → activeElement `db-query-run`.

- [x] **RC3556-7 (Q-6 · ST-5) — cancel or dismiss performs no change; confirm runs at most once.**
  With the statement staged and the dialog open: cancel; separately Escape; separately
  outside-dismiss — after each read `SELECT count(*) FROM qa_3556` and the table rows; then tick the
  acknowledgement and confirm, then double-activate the confirm synchronously.
  **Expected:** after cancel / Escape / outside-dismiss the statement did NOT execute (row count and
  rows unchanged; the confirmation is not echoed back — `confirmedStatementHashes` not extended) and
  the dialog closed; Escape and outside-dismiss now CANCEL (`onCancel` = `handleCancelConfirm`,
  `QueryTabs.tsx:391-394`) — a deliberate change from the bespoke dialog, which blocked both; after
  ack + confirm the statement executes exactly ONCE (a double activation executes once, the
  primitive's `confirmedRef`).
  **fails if:** any non-confirm close path executes the statement, a dismiss path closes and runs,
  Cancel cannot close, or a double activation executes twice.
  - **Edge:** Escape with the ack ticked; re-open after cancel shows the ack unchecked and the
    confirm disabled again; the double activation while the statement is slow — bounded by the
    primitive's `confirmedRef` plus the confirmation being nulled before `execute` (`busy` is NOT
    wired, settled in planning round 1).
  - **Round 1 (2026-12-29, served tree `spec/3556 @ 535c2e4d`, isolated env `spec3556`) — PASS
    against the plan's pass/fail criteria, with ONE plan-wording defect reported BY ROW ID
    (G-419): outside-dismiss does NOT close the dialog.** Observed: Cancel closes, executes nothing
    (`SELECT count(*) FROM qa_3556` stayed 3; history unchanged); Escape closes, executes nothing
    (same reads); **outside-dismiss (real click at (50, 900) on the dialog positioner / backdrop
    area, plus pointerdown+pointerup+click) leaves the dialog OPEN and executes nothing** — the
    statement did not run, `confirmedStatementHashes` was not extended, the dialog was not closed;
    ack + confirm executed exactly ONCE (one history entry; `UPDATE … SET x = x + 1` from rows
    (1,2,3) read back [2,3,4]); a synchronous double-activation executed once; re-open after a
    close shows the ack unchecked and `db-destructive-run` disabled again.
    **Plan-wording defect (report by row id):** this row's Expected and `R-2.3` / `## UI/UX Expert`
    §3 say "Escape and outside-dismiss now CANCEL the dialog … and the dialog closes". The shared
    `SettingsDestructiveConfirm` primitive is consumed verbatim (only the two `Dialog.Backdrop`
    `_motionReduce` lines are carved out) and renders `Dialog.Root role="alertdialog"`; Ark's dialog
    machine defaults `closeOnInteractOutside: modal && !alertDialog` → **false** for an alertdialog
    (`@zag-js/dialog` `dialog.machine.mjs:19`), and `modal: true` arms `pointerBlocking` +
    `pointer-events: none` on `#root`/the backdrop while open. The primitive never passes
    `closeOnInteractOutside`, so an outside press calls `event.preventDefault()` and never closes —
    the same behaviour #3488 F-13 disclosed ("outside/backdrop-click dismissal was NOT observed …
    left the dialog open"). Slice B cannot change it without editing the shared primitive outside
    the carve-out. The row's PASS/FAIL criteria ("cancel or dismiss changes nothing") and its
    fails-if list are all satisfied (no dismiss path executes; Cancel closes; confirm runs once);
    the "the dialog closed" clause for the outside-dismiss path is the unmet sentence. **Recommend
    the plan row + R-2.3/§3 wording be corrected to match the shared alertdialog contract** (outside
    pointer interaction is blocked; Escape and Cancel close), or a PO amendment widening the
    carve-out if closing on outside-dismiss is truly required.
  - **Round 2 (2026-12-29, served tree `spec/3556 @ 4fc39fd1`, isolated env `spec3556`) — PASS on
    the CORRECTED wording (recorded in the posted `## Fix Plan (round 2)`): outside pointer
    interaction is blocked by the modal alertdialog (the dialog stays open and nothing executes);
    Escape and Cancel close the dialog; both perform no change; confirm runs at most once.**
    Live re-drive at `4fc39fd1`: Cancel closes, focus returns to `db-query-run`, history unchanged
    (19 → 19); Escape closes, focus `db-query-run`, history unchanged (20 → 20); outside pointer
    interaction (real click at (50, 900) on `.chakra-dialog__positioner` + pointerdown/pointerup/
    click) leaves the dialog OPEN (`alertdialogs` 1, 2 runs), focus stays `db-destructive-cancel`,
    history unchanged (20 → 20); the backdrop/`#root` compute `pointer-events: none` while open;
    ack + synchronous double activation of `db-destructive-run` executed ONCE (history 20 → 21,
    `UPDATE qa_3556 SET x = x + 4` read back [11,12,13] — +4 once, not +8); re-open after a close
    shows `db-destructive-ack` unchecked and `db-destructive-run` disabled, open focus
    `db-destructive-cancel`; Cancel then returns focus to `db-query-run` and adds no history entry
    (22 → 22). No product change was made for the wording correction; AC2 is unchanged.

---

## AC3 — Per-section state/status consistency

- [x] **RC3556-8 (Q-7 · ST-1 + ST-2 + ST-3) — Companion writes report the REAL result (no optimistic announcement).**
  Set and probe the forced-failure lever (header protocol). Drive, one at a time: the voice enable
  toggle, the input-device select, the visibility toggle, the idle auto-return commit, the
  send-during-reply select, the reply-grace commit, and a backend-mode segment selection. Read the
  surface's status region text and any per-control error line. Clear the lever and re-drive each.
  **Expected (lever set):** the surface does NOT claim success — the failure is reported carrying
  the probe string VERBATIM (`forced settings write failure probe-3556`) in the surface's status
  region (`companion-voice-settings-announcer`, `companion-settings-commit-announcer`,
  `companion-backend-announcer`; `tone="alert"` / `role="alert"`) and/or the control's error line
  (`role="alert"`, the same text); the optimistic copy (`Voice input is on.` / `Voice input is off.`,
  `Input device set to system default.`,
  `Companion backend set to ` + label + `. Applies the next time the companion engine starts.`) is
  NOT published for a failed write; the DB read-back shows the previous value. **After clearing the
  lever:** the saved outcome is reported and the DB read-back shows the new value. The announcements
  are the pinned ones — while in flight `Saving…`; on success `Voice input is on.` / `off`,
  `Input device set to ` + device, `Show Fredo Companion set to on` / `off`,
  `Auto-return set to ` + N + ` s`, `Sending while Fredo is replying set to ` + option label,
  `Reply hold-open grace set to ` + N + ` s`; on failure the region flips to `tone="alert"` carrying
  the prefix `Couldn't save this setting: ` followed by the error verbatim, and the row's error slot
  shows the same text; the backend's sentence never precedes the settled result — its failed write
  reverts the selection and reports `COMPANION_BACKEND_SAVE_ERROR_COPY` (`companion-backend-announcer`
  + `companion-backend-mode-error`).
  **fails if:** the optimistic text is announced while the write failed, a sentence is published
  BEFORE the result settles, or no failure text carries the probe.
  **Differs from (G-476):** the shipped tree reads `Voice input is on.` /
  `Companion backend set to CPU. Applies the next time the companion engine starts.` with no probe
  string (`VoiceInputSettings.tsx:370-371,408-411,431-432`; `CompanionSettingsPanel.tsx:451-453`);
  the correct world reads the probe and never the success copy.
  - **Edge:** a failed write followed by a successful one shows only the latest outcome (no stale
    error); a failure on one control does not paint an error on its sibling; lever cleared without a
    re-drive leaves no stale failure; a failed group reset of one key.

- [x] **RC3556-9 (Q-8 · ST-4) — Background mounts the shared `SettingsStatusRegion` and reports the outcome.**
  Settings → Appearance. Read the DOM BEFORE any write: `desktop-background-status` is mounted with
  `role="status"` and empty. Select a non-default tile → read the region text plus
  `get_setting('Fredo_desktop_background')`. Then set + probe the lever, select another tile, and
  read the region text plus the DB read-back.
  **Expected:** the region is present BEFORE any write (persistently mounted, `aria-live="polite"`,
  1px clip-sized); a successful write reports `Saving…` then `Saved` and the key persists; with the
  lever set the region reports the prefix `Couldn't save this setting: ` followed by the probe
  string VERBATIM with `tone="alert"` (never the saved wording) and the DB read-back still shows
  the previously persisted tile (the write did not land); a later successful write clears the prior
  error and returns the region to `tone="status"`.
  **fails if:** no `role="status"` region exists in `BackgroundSettings`, the write result is
  discarded, or a failed write still reads as a successful selection with no error.
  **Differs from (G-476):** the shipped tree mounts no status region and `selectBackground` discards
  `{ ok: false, error }` (`backgroundStore.ts:79-92`); the correct world reads a mounted region
  carrying the probe.

- [x] **RC3556-10 (Q-9 · ST-1..ST-4) — persistence preserved: no setting silently lost, reset or left unsaved.**
  Set a non-default in every surface (voice device id, visibility OFF, idle `90`, send `interrupt`,
  grace `5000`, backend `cpu`, background `grid`), `location.reload()`, re-open Settings and read
  each control + each persisted key; then governed restart (`dev-env.ps1 -Action Down` then
  `-Action Up -Spec 3556 -EnvId spec3556 -EnvSlot 1 -RequireIsolation`) and read again.
  **Expected:** every value survives reload and restart; no key changes without a user action; the
  key names/defaults/serialization are unchanged — `Fredo_companion_voice_enabled` `false`,
  `Fredo_companion_voice_device_id` `''`, `Fredo_companion_visible` `true`,
  `Fredo_companion_idle_timeout` `60`, `Fredo_companion_send_during_reply` `'queue'`,
  `Fredo_companion_reply_leave_grace_ms` `2000`, `llama_server_backend` `'auto'`,
  `Fredo_desktop_background` `'none'`; a failed write never reports the value as saved.
  **fails if:** a setting is lost or silently reset after reload or restart (e.g. a group reset
  writing defaults during hydration, or a widened setter dropping the write).
  - **Edge:** reset then reload; failure then reload; two windows open on the same store.

---

## AC4 — Tests and gates

- [x] **RC3556-11 (Q-10 · all five STs) — the new/updated suite artifacts execute and the FULL run is green.**
  Run `pnpm --filter @fredo/ui test:run` (through `.opencode/scripts/run-exitcode.ps1`) on the tested
  tree; record the executed count for each updated suite (ST-1 `CompanionContext.test.tsx`, ST-2
  `VoiceInputSettings.test.tsx`, ST-3 `CompanionSettingsPanel*.test.tsx`, ST-4
  `BackgroundSettings.test.tsx` / `backgroundStore.test.ts` / `background.invariants.test.tsx`, ST-5
  `DestructiveConfirm.test.tsx` / `QueryTabs.test.tsx`) and each NEW functional artifact.
  **Expected:** every named file exists, reports more than 0 executed tests and 0 failures; the FULL
  run exits 0 — no pre-existing suite red on the tested tree.
  **fails if:** a new artifact is absent, a suite that mocks/calls the `CompanionContext` setters
  synchronously is left red after the widening (the #3488 `ThemeProvider.doom.test.tsx` precedent —
  it must be UPDATED, never deleted), or the full run exits non-zero.
  - **Edge:** a targeted run green while the full run is red — the full run is the reading.

- [x] **RC3556-12 (Q-11 · all five STs) — build/typecheck + theme contract + contrast + composition gates green; primitives untouched apart from the ONE carve-out, which is IN EFFECT.**
  Run, each through `.opencode/scripts/run-exitcode.ps1`: `pnpm --filter @fredo/ui build`,
  `pnpm --filter @fredo/ui contrast:gate`, `pnpm --filter @fredo/ui composition:gate`,
  `pnpm --filter @fredo/ui composition:selftest`, and
  `pnpm --filter @fredo/ui test:run -- src/app/theme/contract`.
  **Expected:** every command exits 0; zero raw colour literals (hex/rgba) and zero `var(--token)NN`
  alpha-append in the touched files; `git diff --name-only origin/main...HEAD` names NONE of
  `SettingsSectionStates.tsx`, `settings/index.tsx`, `useSettingsWrite.ts`,
  `usePersistedSetting.ts`, no Rust file, no new Tauri command, no `gen_ai.*` change.
  `SettingsSectionPrimitives.tsx` is the ONE carved-out path and the carve-out is IN EFFECT — the
  Product Owner executed the `edit-issue` scope amendment (the "Named carve-out —
  shared-primitives landing set" on the issue body: `SettingsSectionPrimitives.tsx` +
  `SettingsSectionPrimitives.test.tsx`) and **ST-5 owns it** (G-673): the diff is limited to the two
  `Dialog.Backdrop` `_motionReduce` additions (`:596`, `:794`) plus the pin re-cut in
  `SettingsSectionPrimitives.test.tsx:1091-1097` (4 → 6, both the fragment count and the total
  `_motionReduce=` count) with one per-slot backdrop pin per dialog and its planted-defect control.
  **fails if:** a gate exits non-zero, a literal is introduced, a shared primitive is edited outside
  that carve-out, the carve-out is unused (the two backdrop suppressions absent), or a gate did not
  run (UNVERIFIED, never PASS).
  - **Edge:** a gate that fails only on the composition selftest; the amendment landed but ST-5
    skipping it, in which case the A11Y-REDUCED-MOTION backdrop clause reddens (G-673).

- [x] **RC3556-13 (Q-12 · Tester) — the live receipt bundle covers reset, confirmation and error feedback.**
  On the `## Tests Runs` verdict for the tested commit, attach rendered-webview receipts for
  (i) a group/section reset on each of the three surfaces with the DB read-back, (ii) the migrated
  SQL Studio confirmation: open → initial focus Cancel → ack gate → confirm → focus back to the
  trigger, (iii) the error feedback driven by the probed lever on Companion and Background. Each
  screenshot is attached and described in words (surface, captured state, assertion it supports).
  **Expected:** all three classes present at the `Tested commit:`; the receipt names its producer.
  **fails if:** a class is missing, or the receipt is a structural reading only.

- [x] **RC3556-14 (Q-14 · all five STs) — no re-render loop / clean console.**
  After every drive above, read `tauri_read_logs(source="console", lines=50)`.
  **Expected:** no `Error:` / `Uncaught` / `Maximum update depth exceeded`; no `useEffect` keyed on
  an array `.length` or a freshly created object reference (the #523 rule).
  **fails if:** the console carries an error or a depth-exceeded warning after a reset or a failed
  write.

---

## Perceptual a11y (the three single-sourced rows)

- [x] **RC3556-A1 (A11Y-FOCUS · ST-2..ST-5) — focus visibility on every recipe-mapped control.**
  Score `accent.focusRing` (rejecting the stock `#a1a1aa`) for the recipe-mapped controls only — the
  three new text reset triggers and the preserved icon resets (all `Button` via the shipped reset
  primitive; `system.ts:197-199` `recipes.button.base.focusRingColor: 'accent.focusRing'`), the two
  switches (`system.ts:394-408`), the two `chakra.select` controls (`selectStyles.ts:17-32`), the
  Desktop Background tiles (`_focusVisible` outline `2px solid var(--accent-strong)`), and the SQL
  dialog's `Button`s (`db-destructive-cancel`, `db-destructive-run`). Drive with the EXPLICIT focus
  action (`el.focus()` / `tauri_webview_interact action="focus"`), never a Tab traversal.
  **`db-destructive-ack` (Chakra `checkmarkRecipe`, no `checkbox` mapping in `system.ts`) is driven
  for visible-ring PRESENCE only** — its stock `#a1a1aa` ring is a known out-of-slice theme-owner
  gap (same adjudication as Slice A / #3526), NOT a failure of this row.
  **Expected:** each recipe-mapped control's computed focus indicator resolves to `--accent-strong`
  in BOTH shipped presets (light and dark) and never the stock palette gray; `db-destructive-ack`
  shows a visible ring.
  **fails if:** keyboard focus shows no visible ring in either preset on a recipe-mapped control,
  or a recipe-mapped control's ring resolves to the stock palette gray.
  - **Edge:** an icon-only reset trigger (ring on the button, not the glyph); a disabled trigger;
    the acknowledgement checkbox row (presence-only leg).

- [x] **RC3556-A2 (A11Y-REDUCED-MOTION · ST-5, which owns the backdrop amendment) — `prefers-reduced-motion` honoured on BOTH animated slots.**
  Read the loaded CSSOM for a `@media (prefers-reduced-motion: reduce)` suppression on each of the
  dialog slot recipe's TWO unconditionally animated slots — the dialog `content` AND the
  `.chakra-dialog__backdrop` element — for the migrated SQL Studio confirmation and the
  reset-confirm dialog; read `matchMedia('(prefers-reduced-motion: reduce)').matches`; run the
  owning sub-task's committed product-unit pin for the `_motionReduce` suppression fragments. The
  LIVE preference flip is undrivable (the MCP driver has no media-emulation lever) and is not
  required.
  **Expected:** the suppression rule is present in the loaded CSSOM for EACH slot AND the owning
  sub-task's committed pin is green; every slot has its OWN pin (the backdrop pins per dialog, with
  their own planted-defect controls; the file-wide pin count re-cut 4 → 6).
  **fails if:** the dialog content OR backdrop transition/animation still runs under reduce with no
  suppression in the CSSOM, only the content slot was pinned, or the pin count re-cut is missing.
  **Differs from (G-476):** the shipped 4-count state at the pinned tip `8849431b` suppresses only
  `content` and leaves the `.chakra-dialog__backdrop` fade running; the correct world reads a
  suppression per slot and a pin per slot (count 6).
  - **Edge:** a sibling slot left unsuppressed because only the slot the framework already
    suppresses was pinned; the Slice B controls add no CSS transition/animation (only the existing
    Desktop Background tile transition, `BackgroundSettings.tsx:203-204`, already suppressed).
  - **G-409 note — RESOLVED (planning round 1).** The Product Owner executed the `edit-issue` scope
    amendment (the "Named carve-out — shared-primitives landing set" adds
    `SettingsSectionPrimitives.tsx` + `SettingsSectionPrimitives.test.tsx`: `_motionReduce` on both
    `Dialog.Backdrop` slots `:596` / `:794`, pin re-cut 4 → 6, per-slot backdrop pins with
    planted-defect controls) and the Architect's **ST-5 owns the two suppressions, the pins and the
    re-cut unconditionally**. This row is therefore a **required deliverable**, measured absent at
    the pinned tip.

- [x] **RC3556-A3 (A11Y-TARGET-SIZE · ST-2..ST-5) — every interactive control at or above 24x24 CSS px, pinned floors met.**
  Measure `getBoundingClientRect()` width/height (CSS px) on the three new text reset triggers
  (`companion-voice-group-reset`, `companion-group-behavior-reset`, `desktop-background-reset` —
  expected height at or above 32 px), the preserved icon resets (at or above 24x24), the dialog's
  Cancel (`db-destructive-cancel`) and Confirm (`db-destructive-run`) buttons (height at or above
  32 px), the acknowledgement row `db-destructive-ack` (the CLICKABLE label row, `minH="24px"`; the
  inner 20x20 `Checkbox.Control` is NOT the scored box), the two switches, the two selects and the
  Desktop Background tiles. These box figures are the `## UI/UX Expert` expected-geometry table —
  expectations to measure, never stated facts.
  **Expected:** every interactive control at or above 24x24 CSS px; the pinned floors met (text
  resets / dialog buttons 32 high, acknowledgement row 24 high); a decorative, non-interactive
  element of the same or smaller size (the `LuRotateCcw` reset glyph, the tile check badge, the
  `LuTriangleAlert` icon) is NOT scored and must NOT fail.
  **fails if:** an interactive control measures under 24 in either dimension, or a pinned floor is
  missed.
  **Differs from (G-476):** the #3488 round-1 precedent reads the three Telemetry switches at 40x20
  and the #3526 round-1 precedent reads the acknowledgement row at 20 px; the correct world reads at
  or above the floors.
  - **Edge:** a disabled reset trigger; the tile reset inside a grid tile.

---

## Regression — must not change

- [x] **RC3556-R1 — the retained reset / destructive-confirm / section-status contract is unchanged.**
  `settings-reset-confirm/functional.md` F-1..F-30 stay green; the #3496 rows (`RC3496-1..4`) and
  the #3497 rows (`RC3497-1..3`) stay green; the shared `SettingsResetButton` /
  `SettingsDestructiveConfirm` / `SettingsStatusRegion` primitives are unchanged apart from the ONE
  PO-amended backdrop suppression carve-out; no retained assertion is weakened or deleted.
  **fails if:** a retained row is weakened, a primitive changes outside the carve-out, or a suite is
  renamed/removed.

- [x] **RC3556-R2 — the Settings shell, catalogue and other sections unchanged.**
  Five groups / nine static sections render; `settings-nav-companion`, `settings-nav-appearance`,
  `settings-nav-postgres` reachable; the `companion`, `voice-input`, `sql-studio`, `settings`,
  `settings-save`, `theme-contract`, `composition-gate`, `contrast-gate` durable suites still exist
  and run.
  **fails if:** a nav id changes, a section disappears, or an overlapping suite is removed.

- [x] **RC3556-R3 — zero backend / IPC / persistence-schema change.**
  `git diff --name-only origin/main...HEAD` lists only `apps/ui/**` TypeScript + the docs this plan
  declares; no Rust file, no new Tauri command, no `save_setting`/`get_setting` payload change, no
  `Preferences`/`Settings` shape change, no `gen_ai.*` change.
  **fails if:** any Rust or schema file is in the diff.

- [x] **RC3556-R4 — existing per-control behaviour of the touched surfaces.**
  Voice input: enable switch stops + releases the mic when turned OFF while listening; model-audio
  capability row unchanged; `focusRowControl` stays only in the reset handlers. Behavior: idle /
  grace inputs clamp and reject an invalid draft; the backend control reverts its painted selection
  on a rejected write; the collapsed `Advanced` disclosure and the one engine render site are
  unchanged. Background: the radiogroup keyboard model (roving tabindex, Arrow/Home/End move AND
  select), the always-visible Life licence notice and the motion status line unchanged.
  **fails if:** a retained behaviour of a touched surface regresses.

---

## Exploratory — probes (promote a confirmed finding to `functional.md`)

- [x] **E-3556-1: reset during an in-flight write.** Activate a per-control reset and immediately a
  group reset: the latest attempt wins, no stale saved/error overwrites the newer outcome, the
  persisted value matches the last action.
- [x] **E-3556-2: failed write then immediate retry.** With the lever set, drive a write (error
  shown); clear the lever and re-drive immediately — the error clears and the saved outcome lands.
- [ ] **E-3556-3: two Settings windows, one store.** Reset in one window; the other window's
  Background/Voice state reacts (module store), no stale optimistic copy survives.
- [x] **E-3556-4: destructive confirm with a vanished trigger.** Open the SQL Studio confirmation,
  force a re-render that disconnects the run trigger, close with Cancel: focus falls back to the
  section fallback target, no throw, no keyboard trap.
- [x] **E-3556-5: ack-gated confirm double activation with a slow statement.** Tick ack, activate
  confirm twice rapidly while the statement runs: exactly one execution.
- [x] **E-3556-6: reset from the Life background tile.** Activate the Background reset while the
  engine-backed Life tile is selected: the automaton does not start, the desktop repaints to none.

---

## Round log

### Round 1 — 2026-12-29, served tree `spec/3556 @ 535c2e4df6c4c21bab93f34353afdc3fc7af1f66` (isolated env `spec3556`)

**Status: 20 PASS / 1 FAIL (`RC3556-6` / Q-5) + 1 PASS-with-plan-defect (`RC3556-7` / Q-6
outside-dismiss wording) + 1 UNVERIFIED-by-method (`E-3556-3`).**

Live instruments: `tauri_driver_session start {host 127.0.0.1, port 16001}`,
`tauri_webview_execute_js`, `tauri_webview_dom_snapshot`, `tauri_webview_interact`,
`tauri_webview_keyboard`, `tauri_webview_screenshot`, `tauri_read_logs(source="console")`,
`tauri_manage_window`, DB-authoritative read-backs through
`window.__TAURI__.core.invoke('get_setting', { key })`; gates through
`.opencode/scripts/run-exitcode.ps1`.

- **Env (three readings):** env `spec3556` brought up with `dev-env.ps1 -Action Up -Spec 3556
  -EnvId spec3556 -EnvSlot 1 -RequireIsolation`; app PID 756 (then 25564 after the Q-9 governed
  restart) alive + MCP :16001 bound; driver connected and `ref:true` (`{mcp:true,ref:true}`);
  `get_setting` returned a value (no auth error).
- **RC3556-1 / Q-1 PASS** — Voice input: enable switch → DB `Fredo_companion_voice_enabled` `true`,
  announcer `Voice input is on.` (role=status); device select → `Micrófono (Iriun Webcam)` DB
  `Fredo_companion_voice_device_id` set, announcer `Input device set to Micrófono (Iriun Webcam).`;
  both per-control resets present (`Reset Hold Space to dictate to default`, `Reset Input device to
  default`); enable reset returned ONLY the enable key (device stayed); device reset returned ONLY
  the device key (voice stayed on), announcer `Input device set to system default.`, focus moved to
  the device select; group reset `companion-voice-group-reset` (177.66 × 32) wrote BOTH keys to
  `false`/`''` (DB read-back), `Saving…` then `Voice input reset to defaults.`, row feedback
  `Saved`, disabled after, 0 alertdialogs / 0 ack.
- **RC3556-2 / Q-2 PASS** — Behavior: non-defaults visible `false`, idle `90`, send `interrupt`,
  grace `5000`, backend `gpu`; all five per-control resets present by accessible name; each returned
  ONLY its own key (visibility → `Show Fredo Companion set to on`; idle → `Auto-return set to 60 s`;
  send → `Sending while Fredo is replying set to Queue until Fredo finishes`; grace → `Reply
  hold-open grace set to 2 s`; backend → `Companion backend set to Automatic. Applies the next time
  the companion engine starts.`); ONE group reset `companion-group-behavior-reset` restored ALL
  FIVE (true / 60 / queue / 2000 / auto, DB read-back), announcers `Saving…` → backend sentence →
  `Behavior reset to defaults.`, row feedback `Saved`, disabled after, no alertdialog/ack.
- **RC3556-3 / Q-3 PASS** — Desktop Background: tile `aurora` → DB `aurora`, status `Saving…` →
  `Saved`, one checked tile; backdrop `desktop-backdrop` `data-background-id=aurora`; reset
  `desktop-background-reset` (`Reset Desktop Background to None`, 216.05 × 32) → DB `none`,
  `desktop-background-option-none` the ONE checked/selected tile, backdrop absent, status `Saved`,
  row feedback `Saved`, reset disabled after, no alertdialog/ack.
- **RC3556-4 / Q-16 PASS** — every default-reset affordance on the three surfaces was activated
  (3 group/section resets + 7 per-control resets): none opened a `role="alertdialog"` or an ack
  checkbox (0/0 on every immediate read); reset buttons compute transparent bg / `fg.default` or
  `fg.muted` text / `border.default` (no `status.errorTint`/`status.errorStrong`); no data-modifying
  command invoked.
- **RC3556-5 / Q-4 PASS** — SQL Studio, read-write connection `qa_3556_rw` (ordinary connection
  created live against the embedded cluster port 56342, database `fredo`), `CREATE TABLE
  qa_3556(x int)` + 3 rows seeded; `DELETE FROM qa_3556` → ONE `role="alertdialog"`
  (`db-destructive-confirm`, `aria-modal="true"`, `aria-labelledby` resolving to the
  `db-destructive-title` DIV — title `Confirm destructive statement`, 16px / 600, non-heading);
  zero `role="dialog"` inside the SQL window frame and zero inside the confirm subtree (the only
  document-wide `role="dialog"` is the pre-existing launcher surface outside the SQL window);
  consequence verbatim with `classified destructive` + `Statement preview:\nDELETE FROM qa_3556`
  (`classified unknown` also observed for `EXPLAIN ANALYZE SELECT 1`); ack label `I understand
  this statement changes data and cannot be undone`; `db-destructive-run` disabled until ack ticked
  (then enabled); retired hooks `db-destructive-class` / `-preview` / `-backdrop` = 0 nodes.
- **RC3556-6 / Q-5 FAIL** — see the FAIL block on the row. Open focus = `db-destructive-cancel`
  (all opens); Cancel → trigger; Escape → trigger (`db-query-run` when the Run button opened it);
  Ctrl+Enter + confirm → `db-query-editor`; **confirm when the Run button opened it → focus lands
  on `document.body` (stays body after the statement finishes)**; cause: the trigger is disabled
  while the statement runs at the commit where the primitive's focus-return effect calls
  `focus()`.
- **RC3556-7 / Q-6 PASS (plan-defect disclosure on outside-dismiss)** — see the row note. Cancel /
  Escape execute nothing (count stayed 3, history unchanged); outside-dismiss leaves the dialog
  open and executes nothing (shared primitive's alertdialog default `closeOnInteractOutside=false`
  + modal pointer blocking — plan wording defect by row id); confirm after ack executed exactly
  once (history 1 entry; `UPDATE … SET x = x + 1` read back [2,3,4]); synchronous double activation
  executed once; re-open after a close shows the ack unchecked and the confirm disabled.
- **RC3556-8 / Q-7 PASS** — lever `forced settings write failure probe-3556` set and probed
  (`string:forced settings write failure probe-3556` in a separate call); with the lever set all
  seven drives (voice enable toggle, input-device select, visibility toggle, idle commit, send
  select, grace commit, backend-mode segment) reported the failure verbatim
  (`Couldn't save this setting: forced settings write failure probe-3556`, role=alert /
  aria-live=assertive) and never the optimistic success copy, with DB read-back unchanged and the
  backend announcing only `COMPANION_BACKEND_SAVE_ERROR_COPY` + reverting to `cpu`; after clearing
  the lever each re-drove successfully (`Voice input is on.`, `Input device set to Micrófono
  (Steam Streaming Microphone).`, `Show Fredo Companion set to off`/`on`, `Auto-return set to
  100 s`, `Sending while Fredo is replying set to Queue until Fredo finishes`, `Reply hold-open
  grace set to 3 s`, `Companion backend set to GPU. Applies the next time the companion engine
  starts.`) with DB updated. Observation (G-556 note for the developer): a lever-forced failure on a
  Switch leaves the Ark hidden input's DOM `checked` flipped while the React state does not move, so
  the NEXT click is consumed (toggles the desynced DOM back) and needs a second click to turn on —
  recorded, not a row failure.
- **RC3556-9 / Q-8 PASS** — `desktop-background-status` mounted before writes (role=status,
  aria-live=polite, aria-atomic=true, empty, 1 × 1 CSS px, display block); tile select → `Saving…`
  → `Saved`; with the lever set → `Couldn't save this setting: forced settings write failure
  probe-3556`, role=alert / aria-live=assertive, DB still the previously persisted tile, checked
  tile unchanged; lever cleared → `Saving…` → `Saved`, role back to status, DB updated.
- **RC3556-10 / Q-9 PASS** — set voice device `Micrófono (Iriun Webcam)`, visible `false`, idle
  `90`, send `interrupt`, grace `5000`, backend `cpu`, background `constellation`;
  `location.reload()` → all 8 keys and controls unchanged; governed restart (`Down` then `Up` same
  env/slot — PIDs 11296/756/24908 → 25764/25564/19256, new manifest `startedAt`) → all 8 keys
  unchanged and controls (visibility unchecked, idle 90, send interrupt, grace 5, device Iriun
  Webcam, backend cpu checked, background tile constellation checked, backdrop constellation).
- **RC3556-11 / Q-10** — full `pnpm --filter @fredo/ui test:run` recorded in the verdict.
- **RC3556-12 / Q-11 PASS (structural)** — `pnpm --filter @fredo/ui build` EXITCODE=0
  (sdk-pin-guard OK, tsc clean, 2866 modules); `contrast:gate` EXITCODE=0 (4 files / 50 tests);
  `composition:gate` EXITCODE=0 (4 files / 54 tests; day-one advisory 7 unwaived unchanged);
  `composition:selftest` EXITCODE=0 (`SELFTEST: PASS (9 controls)`);
  `pnpm --filter @fredo/ui test:run -- src/app/theme/contract` EXITCODE=0 (14 tests);
  `git diff --name-only origin/main origin/spec/3556` = 19 paths, all `apps/ui/**` TypeScript (no
  Rust, no `gen_ai.*`, none of `SettingsSectionStates.tsx` / `settings/index.tsx` /
  `useSettingsWrite.ts` / `usePersistedSetting.ts`); `SettingsSectionPrimitives.tsx` diff = exactly
  the two `Dialog.Backdrop` `_motionReduce` lines; `SettingsSectionPrimitives.test.tsx` pin re-cut
  4 → 6 + per-slot backdrop pins (diff read); literal scan of the 7 touched product files: zero
  code colour literals / `rgba(` / `var(--x)NN` alpha-appends (only `#<spec>` comment references).
- **RC3556-13 / Q-12** — receipt bundle attached to the verdict (screenshots under
  `.opencode/tmp/3556/e2e/`, described in words).
- **RC3556-14 / Q-14 PASS** — `tauri_read_logs(source="console", level="error")` → no output;
  console tail shows only MCP-bridge / React DevTools info lines after the drives and reloads.
- **RC3556-A1 / A11Y-FOCUS PASS** — classic, `light-default` and `dark` presets: button resets
  outline `2px solid <resolved --accent-strong>` (classic `color(srgb 0.677059 0.47 0.864706)`,
  light-default `color(srgb 0.0211765 0.480784 0.491373)`, dark `color(srgb 0.404118 0.858431
  0.86549)`), never the stock `rgb(161, 161, 170)`; switches' control outline = resolved
  `--accent-strong`; selects boxShadow `0 0 0 1px` = `rgb(0, 209, 209)` (`--accent-primary`); tiles
  outline 2px solid resolved `--accent-strong` (offset 2px); SQL dialog Cancel / Confirm outline =
  resolved `--accent-strong`; `db-destructive-ack` shows a visible ring (2px solid resolved
  `--accent-strong`).
- **RC3556-A2 / A11Y-REDUCED-MOTION PASS** — `matchMedia('(prefers-reduced-motion: reduce)')`
  = false (live flip not drivable); loaded CSSOM carries `@media (prefers-reduced-motion: reduce)`
  rules `.css-cwesab { transition: none; animation: … none }` (the backdrop slot) and `.css-ka1k3e
  { transition: none; animation: … none }` (the content slot) for BOTH the SQL Studio alertdialog
  and the shared reset-confirm dialog (`settings-reset-dialog`); the unit pin re-cut (4 → 6 + two
  per-slot backdrop pins with planted-defect controls) is green in `SettingsSectionPrimitives.test.tsx`.
- **RC3556-A3 / A11Y-TARGET-SIZE PASS** — text resets 177.66 × 32, 164.11 × 32, 216.05 × 32 (≥ 32
  high); icon resets 24 × 40 (≥ 24×24); SQL dialog Cancel 75.86 × 40, Confirm 126.8 × 40 (≥ 32
  high); ack clickable row 1886 × 24 (minH 24px); switches root 48 × 32 / control 48 × 24; selects
  260 × 32, 184 × 32; background tiles 114.6 × 96.9; nothing under 24 in either dimension.
- **[pin] Quiet Recovery PASS** — defaults row: py 12px / columnGap 12px / rowGap 4px; label 14px /
  500; description 14px `fg.muted`; text reset 12px (xs), minH 32px, radius 6px; icon reset minH
  24px, radius 6px; dialog content radius 6px / padding 16px / `border.default` / `bg.surface`
  (classic `rgb(45,45,45)`, light `rgb(247,248,250)`, dark `rgb(21,26,33)`); title
  `Dialog.Title` = `DIV`, 16px / 600, 0 heading elements inside the dialog; consequence 14px /
  19.25px; ack label 14px; Cancel/Confirm minH 32px.
- **RC3556-R1 PASS** — `settings-reset-confirm/functional.md` F-1..F-30 untouched and green in the
  full `test:run`; the shared primitives unchanged apart from the two-line backdrop carve-out;
  retained assertions not weakened or deleted.
- **RC3556-R2 PASS** — Settings shell: five groups / nine static sections rendered; Appearance,
  Companion, Telemetry, Database nav reachable; the overlapping durable suites
  (`settings`, `settings-save`, `theming`, `postgres-config`, `theme-contract`,
  `composition-gate`, `contrast-gate`) exist and ran in the full run.
- **RC3556-R3 PASS** — the diff names no Rust file, no new Tauri command, no persistence-schema
  change, no `gen_ai.*` change.
- **RC3556-R4 PASS (spot checks)** — voice: switching voice on/off kept the model-audio row and the
  device probe intact; behavior: idle/grace inputs clamp on commit (invalid draft treatment
  observed by source; clamped values persisted), backend selection reverts on a rejected write
  (lever drive), the collapsed `Advanced` disclosure and single engine render site unchanged;
  background: roving tabindex on tiles (tabindex 0 on the checked tile, -1 on the rest), Life
  licence notice and motion status line present.
- **E-3556-1 PASS** — idle per-control reset followed immediately by the Behavior group reset
  (same tick): status sequence `Saving…` → `Behavior reset to defaults.` (no stale outcome), final
  DB idle 60 / send queue / grace 2000 / backend auto.
- **E-3556-2 PASS** — lever-set device-select failure (error shown, DB unchanged), lever cleared
  and immediate re-drive: `Input device set to Micrófono (Iriun Webcam).` (role=status), DB
  updated, 0 alert nodes left (error cleared).
- **E-3556-3 UNVERIFIED-by-method** — the shell renders ONE Settings window; no affordance opens a
  second Settings window, so "two Settings windows, one store" is not drivable live (module-store
  reactivity is covered by unit pins). Named reason recorded.
- **E-3556-4 PASS (disclosure)** — with the SQL confirmation open (Run-button trigger), the Run
  button was removed from the DOM and Cancel activated: dialog closed, no thrown error
  (`window` error listener empty), no keyboard trap; `document.activeElement` fell to `BODY`
  because the primitive's defensive fallback target (`document.querySelector('h2')`) does not exist
  in SQL Studio (0 `h2` nodes).
- **E-3556-5 PASS** — ack ticked, `db-destructive-run` clicked twice synchronously: exactly ONE
  execution (one `UPDATE qa_3556 SET x = x + 1` history row; rows read back `[2,3,4]`).
- **E-3556-6 PASS** — `desktop-background-option-life` selected (backdrop `data-background-id=life`,
  `desktop-backdrop-life-canvas` + 1 canvas, DB `life`); Background reset → DB `none`, backdrop
  absent (life canvas gone), status `Saved` (role=status), reset disabled, `none` the checked tile.

### Round 2 (RETRY) — 2026-12-29, served tree `spec/3556 @ 4fc39fd19243dbff3288918e56b343656228741f` (isolated env `spec3556`, re-served after `Down` then `Up`)

**Scope of this round:** re-drive the round-1 failing row (`RC3556-6` / Q-5) + a regression sweep of
the fixed surface (SQL Studio destructive confirmation) + structural gates; all other round-1 PASS
rows stand on unchanged surfaces (diff of the round-2 delta = `QueryTabs.tsx` + `QueryTabs.test.tsx`
only; `SettingsSectionPrimitives.tsx` diff still exactly the two `Dialog.Backdrop` `_motionReduce`
lines).

**Status: RC3556-6 / Q-5 STILL FAIL (live) — verified three times; regression sweep PASS
(RC3556-5 / Q-4, RC3556-7 / Q-6 per the corrected wording, E-3556-4, E-3556-5); gates green.**

- **Env / liveness:** `Down` then `Up -Spec 3556 -EnvId spec3556 -EnvSlot 1 -RequireIsolation`
  (app PID 25304, launcher 18468, Vite 3364; manifest `servedCommit` `4fc39fd1`); driver connected,
  `{mcp:true, ref:true}`; `get_setting` returned `none` (no auth error); the webview painted ~35 s
  after env-ready (booting webview, G-386) — disclosed. The persisted `qa_3556_rw` connection's
  port was stale (56342; the restarted embedded cluster bound 58853) → edited the connection's port
  live to 58853 (Edit, blank password = unchanged) and connected (`Connected · PostgreSQL 18.6`);
  the `qa_3556` table (3 rows) and history survived the restart.
- **RC3556-6 / Q-5 — FAIL (round-2 fix does not restore focus live; see the Round 2 block on the
  row).** Open focus `db-destructive-cancel` ✓ on every open; Cancel → `db-query-run` ✓; Escape →
  `db-query-run` ✓; Ctrl+Enter + confirm → `db-query-editor` ✓; **Run-button confirm →
  `document.body` after settle (3 drives: settle at 37 ms / 38 ms / 44 ms while the dialog is still
  mounted and focus is on `db-destructive-ack` / `db-destructive-run`, unmount at 115–127 ms →
  `BODY`, stays `BODY` at 1.5 s, zero `focusin`)**; **`db-query-run-all` confirm → `BODY`** (same
  shape: settle 38 ms `dialogs=1`, unmount 125 ms → `BODY`). Cause: the settle effect runs before
  the Ark exit `Presence` unmounts the dialog; the no-steal guard sees focus inside the still-mounted
  dialog (not `body`) and clears `pendingConfirmFocusRef` before the unmount. jsdom unit pins are
  green (`QueryTabs.test.tsx` 32 passed) because jsdom unmounts the dialog synchronously.
- **RC3556-5 / Q-4 PASS (regression)** — one `role="alertdialog"` (`db-destructive-confirm`,
  `aria-modal="true"`, `aria-labelledby` → `db-destructive-title` DIV, 16 px / 600, 0 headings in
  the dialog); zero `role="dialog"` inside the SQL window frame and inside the confirm subtree (the
  only document-wide `role="dialog"` is the shell launcher surface); consequence carries
  `classified destructive` + `Statement preview:` verbatim; ack label / Cancel / Run statement
  labels and testids unchanged; `db-destructive-run` disabled before ack, enabled after; retired
  hooks `db-destructive-class` / `-preview` / `-backdrop` = 0 nodes; dialog content radius 6 px,
  padding 16 px; ack row 24 px high (minH 24 px); Run minH 32 px.
- **RC3556-7 / Q-6 PASS (corrected wording)** — Cancel closes + nothing executes (history 19 → 19);
  Escape closes + nothing executes (20 → 20); outside pointer interaction (real click at (50, 900)
  on the positioner + pointerdown/pointerup/click) leaves the dialog OPEN and executes nothing
  (history 20 → 20; `#root` and backdrop `pointer-events: none`); ack + synchronous double
  activation of `db-destructive-run` executed ONCE (history 20 → 21; `UPDATE … SET x = x + 4`
  [7,8,9] → [11,12,13]); re-open after a close: ack unchecked, confirm disabled, focus Cancel;
  Cancel → `db-query-run`, history unchanged.
- **E-3556-4 PASS (disclosure, unchanged)** — Run button removed from the DOM with the dialog open,
  Cancel: dialog closes, no thrown error, no trap; focus falls to `BODY` (SQL Studio renders 0 `h2`).
- **E-3556-5 PASS** — double activation executed once (above).
- **Gates at `4fc39fd1`:** `pnpm --filter @fredo/ui build` EXITCODE=0 (sdk-pin-guard OK, tsc clean,
  2866 modules); `contrast:gate` EXITCODE=0 (4 files / 50 tests); `composition:gate` EXITCODE=0
  (4 files / 54 tests; day-one advisory 7 unwaived unchanged); `composition:selftest` EXITCODE=0
  (`SELFTEST: PASS (9 controls)`); `test:run -- src/app/theme/contract` EXITCODE=0 (14 tests);
  `QueryTabs.test.tsx` + `DestructiveConfirm.test.tsx` 2 files / 44 tests passed (32 + 12); full
  `test:run` recorded in the round-2 verdict; round-2 delta `git diff --stat 9c0af977 4fc39fd1` =
  `QueryTabs.tsx` (+55) + `QueryTabs.test.tsx` (+243); `git diff --stat origin/main origin/spec/3556`
  = 19 files all `apps/ui/**` TypeScript; `SettingsSectionPrimitives.tsx` diff = the two
  `_motionReduce` lines; literal scan of the 7 touched product files = comment `#<spec>` references
  only (no code colour literals / `rgba(` / alpha-appends); console error log empty.

### Round 3 (RETRY) — 2026-12-29, served tree `spec/3556 @ 33d4c955830c87bcccb6ff5233f55fead14d687a` (isolated env `spec3556`, re-served after `Down` then `Up`)

**Scope:** re-drive the failing row (`RC3556-6` / Q-5) live, regression sweep of the SQL Studio
destructive confirmation surface, structural gates at `33d4c955`; round-1 PASS rows on unchanged
surfaces stand (round-3 delta = `QueryTabs.tsx` + `QueryTabs.test.tsx` only; `SettingsSectionPrimitives.tsx`
diff still exactly the two `Dialog.Backdrop` `_motionReduce` lines).

**Status: RC3556-6 / Q-5 PASS (live, all four trigger paths + Cancel/Escape); regression sweep PASS
(RC3556-5 / Q-4, RC3556-7 / Q-6 per the corrected wording, E-3556-4, E-3556-5); gates green.**

- **Env / liveness:** `Down` then `Up -Spec 3556 -EnvId spec3556 -EnvSlot 1 -RequireIsolation`
  (manifest `servedCommit` `33d4c955830c87bcccb6ff5233f55fead14d687a`; app PID 18764, launcher 2068,
  Vite 9432); driver connected `{mcp:true, ref:true}`; `get_setting` returned `none` (no auth error);
  the webview painted ~35 s after env-ready (booting webview, G-386 — disclosed). The embedded PG
  bound a new port (`postmaster.pid` line 4 = 60218) → the saved `qa_3556_rw` connection's port was
  edited live 58853 → 60218 (Edit, blank password = unchanged) and connected (`Connected ·
  PostgreSQL 18.6`); `qa_3556` (3 rows) and history survived the restart.
- **RC3556-6 / Q-5 PASS (round 3)** — see the Round 3 block on the row. Run-button confirm:
  settle at 45 ms with the dialog still mounted → dialog detaches at ~130 ms → exactly one `focusin`
  on `db-query-run`, activeElement `db-query-run` at 1.8 s. `db-query-run-all` confirm: settle 45 ms
  → `focusin:db-query-run-all` at 154 ms → activeElement `db-query-run-all`. Confirm-button-focused
  activation: settle 39 ms → `focusin:db-query-run` at 148 ms → `db-query-run`. Ctrl+Enter confirm:
  focus on `db-query-editor` at close and through detach (no steal). Cancel → `db-query-run`
  (history unchanged 29 → 29); Escape → `db-query-run` at 400/1200 ms (history unchanged 29 → 29).
  Synchronous double activation: one execution (history 31 → 32; x [42,43,44] → [62,63,64]).
- **RC3556-5 / Q-4 PASS (regression)** — one `role="alertdialog"` (`db-destructive-confirm`,
  `aria-modal="true"`, `aria-labelledby=":rf:"` → `db-destructive-title` DIV, 16 px / 600, 0 heading
  elements in the dialog); zero `role="dialog"` inside the SQL window frame and inside the confirm
  subtree (the only document-wide `role="dialog"` is the shell launcher surface); consequence
  carries `classified destructive` + `Statement preview:` verbatim; ack checkbox unchecked on open,
  label `I understand this statement changes data and cannot be undone`, row 24 px (minH 24 px);
  `db-destructive-run` disabled before ack → enabled after ack (minH 32 px); Cancel enabled; dialog
  content radius 6 px / padding 16 px; retired hooks `db-destructive-class` / `-preview` /
  `-backdrop` = 0 nodes; open focus `db-destructive-cancel`.
- **RC3556-7 / Q-6 PASS (corrected wording, re-confirmed)** — outside pointer interaction (real
  click at (50, 900) on `.chakra-dialog__positioner` + pointerdown/pointerup/click) leaves the
  dialog OPEN and executes nothing (alertdialogs 1, history 30 → 30; `#root` and
  `.chakra-dialog__backdrop` compute `pointer-events: none`); Cancel closes, focus `db-query-run`,
  history unchanged (30 → 30); Escape closes, focus `db-query-run`, history unchanged; re-open ack
  unchecked + confirm disabled; synchronous double activation once (above).
- **E-3556-4 PASS (disclosure, unchanged)** — Run button removed from the DOM with the dialog open,
  Cancel: dialog closes, no thrown error (`window` error listener empty), history unchanged
  (33 → 33), focus falls to `BODY` (SQL Studio renders 0 `h2`).
- **E-3556-5 PASS** — double activation executed once (above).
- **Gates at `33d4c955`:** `pnpm --filter @fredo/ui build` EXITCODE=0 (sdk-pin-guard OK, tsc clean,
  2866 modules); `contrast:gate` EXITCODE=0 (4 files / 50 tests); `composition:gate` EXITCODE=0
  (4 files / 54 tests; day-one advisory 7 unwaived unchanged); `composition:selftest` EXITCODE=0
  (`SELFTEST: PASS (9 controls)`); `test:run -- src/app/theme/contract` EXITCODE=0 (14 tests);
  `QueryTabs.test.tsx` + `DestructiveConfirm.test.tsx` 2 files / 48 tests passed (36 + 12); full
  `test:run` recorded in the round-3 verdict; round-3 delta `git diff --stat f6d001e0 33d4c955` =
  `QueryTabs.tsx` + `QueryTabs.test.tsx` only; `git diff --name-only origin/main origin/spec/3556`
  = 19 files all `apps/ui/**` TypeScript; `SettingsSectionPrimitives.tsx` diff = the two
  `_motionReduce` lines; literal scan of the 7 touched product files = comment `#<spec>` references
  only; console error log empty.
