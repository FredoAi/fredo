# installed-apps-disclosure — Exploratory Tests

Unscripted probes for the third-party warning / acknowledgement gate (#3463). A confirmed finding
**promotes** to `functional.md` as a new `F-` row (keep the origin note). Probes are cheap live checks
in the isolated DEV env; writes stay under `.opencode/*` (the env root `.opencode/tmp/envs/<envId>` or
`.opencode/tmp/3463/`).

## Prompts (seed probes)

- [ ] **E-1 — Store write failure on install (best-effort).** Install with a valid token while
  `installed-apps-acknowledgements.json` is made unwritable/read-only (or replaced by a directory at
  that path); verify the install still completes and the open gate still asks for acknowledgement.
  - EXPECT: install resolves; no partial/failed install; a later open returns
    `"acknowledgement_required"`.
  - WHY: the plan says an acknowledgement write failure must not turn a completed install into a
    reported failure.

- [ ] **E-2 — Removal with no acknowledgement store present.** Remove an installed app when the
  acknowledgement store file is absent or corrupt.
  - EXPECT: removal succeeds and leaves no error; a reinstall later asks for acknowledgement again.
  - WHY: removal's forget is best-effort; a broken store must not block removal.

- [ ] **E-3 — `acknowledge: false` is treated as not acknowledged.** Call
  `installed_app_open { appId, acknowledge: false }` (and `{ appId, acknowledge: null }` if accepted by
  the wire).
  - EXPECT: `"acknowledgement_required"` and no window; the store is unchanged.
  - WHY: the argument is `Option<bool>` with only `Some(true)` acknowledging.

- [ ] **E-4 — `Acknowledge` double-activation while the picker is opening.** Double-click the
  `third-party-warning-acknowledge` control quickly.
  - EXPECT: at most one install flow starts (busy state disables the control); no two pickers, no
    console error.

- [ ] **E-5 — Unknown extra fields in the acknowledgement store.** Write
  `{"version":1,"acknowledged":["qa3147-valid"],"extra":true}`.
  - EXPECT: fail-closed (the document is rejected/empty) OR a clearly recorded accepted shape —
    record which; the plan's `AcknowledgementDocument` uses `deny_unknown_fields` so the expected
    reading is fail-closed (`"acknowledgement_required"` after ack exists).
  - WHY: fail-closed semantics for the store must be uniform.

- [ ] **E-6 — Unacknowledged open of an app that is also turned off / damaged record.** With the app
  unacknowledged AND `disabled` (or its `record.json` corrupted), call `installed_app_open`.
  - EXPECT: the existing pre-window refusals (`id_not_installed` / `integrity_mismatch`) still fire
    before/independently of the acknowledgement outcome; record the order (order of operations in the
    plan: normalize → disabled check → `resolve_open_target` → ack gate).
  - WHY: the gate must sit AFTER the existing verify-before-window checks, not replace them.

- [ ] **E-7 — Send Fredo over on an acknowledged app.** With the app acknowledged, click the
  send-over lever directly.
  - EXPECT: opens (or focuses) the app window and proceeds to the overlay without any warning dialog,
    same as before #3463.
  - WHY: regression probe for the send-over happy path after the gate was inserted.

- [ ] **E-8 — Keyboard-only decline/dismiss.** Focus into the warning dialog, press Escape and
  activate decline via keyboard.
  - EXPECT: both route to decline; no acknowledgement; a visible declined message; focus returns to
    the activating control without a trap leak.

- [ ] **E-9 — Copy consistency across both dialog contexts.** Compare the rendered title/body of the
  install-context dialog and the open-context dialog (which names the app).
  - EXPECT: the identical insecurity sentence(s), differing only by the app-name interpolation; record
    the exact rendered copy so a later copy drift is attributable.
