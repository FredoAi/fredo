# companion-overlay-retirement — Regression

The "must not change" baseline for the retirement of the superseded #3383 `companion-overlay`
window class (Issue #3563). Run on every testing phase that touches the capability files, the
window-identity predicates, the companion gates or the launcher's third-party band.

> **Verification policy: `static` — every row** (construction proof over committed sources + the
> committed suites, never a running app).

## Must not change (AC4)

- [ ] **R-1 — The #3502 host-window companion.** `installed-<id>` keeps its fail-closed affordances
  (`voiceUsable` false, order-confirmation suppression) and its full avatar title
  (`… | Ctrl+right-click to teleport` — truthful because that capability set grants
  `core:event:allow-emit`). Only the `isCompanionOverlayWindow()` half of each shared gate is
  removed; the `isInstalledAppHostWindow()` half stays.
  - **FAIL if:** an `installed-<id>` affordance changed, or the avatar title in `installed-<id>`
    lost the teleport clause.

- [ ] **R-2 — The away overlay of an ordinary window.** `surface === 'overlay'` (fixed-position
  seat, 80×80 avatar, 22 px reply offset, `AVATAR_SEAT.overlay`, `AVATAR_CLEARANCE.overlay`,
  `REPLY_AVATAR_PLACEMENT_OFFSET`) renders in `app-*`, `terminal`, `doom` and `installed-*` and is
  unchanged.
  - **FAIL if:** an away-seat constant or `surface === 'overlay'` branch was deleted with the class.

- [ ] **R-3 — The launcher third-party band.** Tile chrome, the `Send Fredo over` lever
  (`SEND_FREDO_OVER_TEXT`, `SEND_FREDO_OVER_ACCESSIBLE_NAME`, `LauncherOpenIntent`), the shared
  `ThirdPartyWarningDialog`, the decline strip and the refusal block are unchanged. The lever
  addresses `installed-${entry.id}` (the #3502 host window), never a removed label.
  - **FAIL if:** the lever or its copy was removed, or its destination label changed.

- [ ] **R-4 — Every remaining window's chrome.** Toaster mount, body background colour and presence
  broadcast keep today's behaviour; only the overlay-specific branch is deleted.
  - **FAIL if:** `main.tsx`, `ThemeProvider.tsx` or `CompanionContext.tsx` changed behaviour for a
    shipped window.

- [ ] **R-5 — The installed-tier authority boundary.** `capabilities/installed-app-commands.json`
  keeps its ordered eight-entry named companion-host permission set and the three-entry
  `core:event` allowlist; `capabilities/app-commands.json` keeps
  `["main","terminal","doom","app-*"]` and `["default"]`; every other capability matches no
  `installed-*` label; the committed guard's surviving controls still redden on each widening.
  - **FAIL if:** any of those sets moved, or a widening control no longer reddens.

- [ ] **R-6 — The teleport destination vocabulary.** `isTeleportDestinationLabel` (TS) and
  `is_teleport_destination_label` (Rust) keep `terminal`, `doom`, `app-<appId>` and
  `installed-<id>` as destinations and refuse `main`, the empty string and unknown labels; the
  Rust vocabulary test keeps its non-vacuity close.
  - **FAIL if:** a destination class was added or removed, or a vocabulary assertion was deleted
    instead of re-cut.

## Overlapping prior suites (read their re-cut rows)

- `.opencode/tests/companion-overlay/` — the retired class's own suite: its class rows are retired
  in place (see its `RETIRED.md`); its shared fixtures
  (`fixtures/overlay-evidence.ps1`, `fixtures/window-control.ps1`) STAY — three shipped suites cite
  them.
- `.opencode/tests/installed-apps-host/` — R-3 ("the overlay class stays shipped and untouched")
  is FALSIFIED by this retirement and is re-cut to assert the retirement; F-1/F-10/F-21/F-31's
  `companion-overlay` expectations are re-cut.
- `.opencode/tests/companion-teleport-binding/` — label enumerations and the cross-suite link.
- `.opencode/tests/webview-security-boundary/` — F-1/F-3/R-11 capability-file count 5 → 4.
- `.opencode/tests/installed-order/`, `installable-apps/`, `installed-apps-disclosure/`,
  `app-intelligibility/`, `local-backend/`, `resident-shell/`, `settings-credits/`,
  `terminal-order/`, `app-mode/`, `tscircuit-editor-app/`, `companion/`, `settings/`,
  `security-check-report/`.
- `.opencode/tests/companion-command-removal/` — the retirement-suite precedent (guard shape).
- `.opencode/tests/navigation-retirement/` — the retirement-suite precedent (row shape).
