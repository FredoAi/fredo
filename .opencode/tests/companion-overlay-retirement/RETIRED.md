# RETIRED — the superseded #3383 `companion-overlay` window class (spec #3563)

Spec #3563 retires the companion-overlay window class: the host module, its capability file, its
one webview-facing command, its `?view=overlay` route host, its UI surface, its identity gates, its
capability-guard assertions and the docs that describe it.

**A path that is gone but unlisted is a defect; a listed path that still exists is a defect.** The
list below is derived from the carrier census at the pinned tip `f5b9beca826659302401c4c6874209e69823e635`
(the UI/UX section of `.opencode/tmp/3563/triage.md` carries the `file:line` census; the Software
Architect's stale-set search is the executed one).

## Deleted paths

| Path | Reason |
|---|---|
| `apps/tauri/src-tauri/src/infrastructure/companion_overlay.rs` | the class's host half (window builder, positioning, show/hide, `announce_arrival`, the `companion_overlay_ready` command) |
| `apps/tauri/src-tauri/capabilities/overlay-commands.json` | the class's entire authority surface (the third window class) |
| `apps/tauri/src-tauri/examples/overlay_probe.rs` | the non-shipped probe example importing the deleted module |
| `apps/ui/src/applications/companion-overlay/` (`CompanionOverlayHost.tsx`, `overlaySurfaceReport.ts`, `index.ts`) | the `?view=overlay` route host and the one production caller of `companion_overlay_ready` |

## Edited paths (class half removed)

| Path | What goes |
|---|---|
| `apps/tauri/src-tauri/src/lib.rs` | the `companion_overlay_ready` `generate_handler![]` entry |
| `apps/tauri/src-tauri/src/runtime/command_manifest.rs` | the manifest entry and the `overlay_only` exemption |
| `apps/tauri/src-tauri/src/runtime/capability_guard.rs` | the overlay class constants, G-O1..G-O5, the overlay branch of G-O6, controls C1..C7, `SHIPPED_CAPABILITY_FILES` 5→4; G-O7, G-O8 and control C9 are RETAINED, C8 is re-cut to the built-in-only allowlist, and the replacement absence assertion + its reddening control are added (ST-2) |
| `apps/tauri/src-tauri/src/applications/companion_binding/commands.rs` | the `companion_overlay::close_overlay` call and import |
| `apps/tauri/src-tauri/src/applications/companion_binding/state.rs` | the four production doc comments re-cut and the live-fixture `TargetNotAddressable` test re-cut to `app-`; the two absence rows (the teleport-destination vocabulary test and C11) are RETAINED byte-identical |
| `apps/ui/src/shared/window-system/windowIdentity.ts` | `COMPANION_OVERLAY_WINDOW_LABEL`, `isCompanionOverlayWindow`, the `?view=overlay` mapping |
| `apps/ui/src/app/routes/Router.tsx` | the `?view=overlay` branch and import |
| `apps/ui/src/main.tsx`, `apps/ui/src/app/providers/ThemeProvider.tsx`, `apps/ui/src/shared/contexts/CompanionContext.tsx`, `apps/ui/src/shared/components/companion/CompanionEntity.tsx`, `apps/ui/src/shared/components/companion/FredoCompanion.tsx` | the `isCompanionOverlayWindow()` gate halves and the overlay surface-report effect |
| `apps/ui/src/shared/components/companion/replySurfaceLayout.ts` | `overlayContentBox`, `overlayAvatarSeat`, `OverlayContentParts`, `OverlayPartSize` |
| `apps/tauri/src-tauri/gen/schemas/*.json` | regenerated (the permission and the `overlay-commands` capability leave the ACL schema) |
| `docs/ARCHITECTURE.md`, `docs/SECURITY.md` | the class's copy (copy contract rows) |

## Retained neighbours (NOT retired)

`surface === 'overlay'` (the away seat of an ordinary window), `AVATAR_SEAT.overlay`,
`AVATAR_CLEARANCE.overlay`, `avatarClearanceFor('overlay')`, `REPLY_AVATAR_PLACEMENT_OFFSET`,
`overlay.scrim` / `--overlay-bg`, `ZoneOverlay.tsx` (`zone-overlay`), the launcher overlay
(`launcher-overlay`), `REGION_SELECTION_OVERLAY_TESTID`, `regionUnsupported` /
`regionUnsupportedReply`, the launcher's `Send Fredo over` lever, and the shared fixtures
`.opencode/tests/companion-overlay/fixtures/overlay-evidence.ps1` and `window-control.ps1`.
