# companion-overlay — functional (RETIRED)

> **RETIRED by Spec #3563.** This suite was the durable functional record for **Spec #3383** (the
> companion drawn over a third-party application's own window, following it, stepping aside when
> covered and going away when the window is gone) and its #3465 / #3502 re-cuts. Spec #3563 deletes
> the `companion-overlay` window class — host module, `capabilities/overlay-commands.json`, the
> `companion_overlay_ready` command, the `?view=overlay` route host, the UI surface and the identity
> gates — so no row here has a subject.
>
> **A path that is gone but unlisted is a defect; a listed path that still exists is a defect.** The
> deleted/retired paths and their reasons are in [`RETIRED.md`](RETIRED.md). The replacement suite is
> [`../companion-overlay-retirement/`](../companion-overlay-retirement/): `Q-1` … `Q-16` map 1:1 to
> the #3563 QA Plan (AC1..AC4, the three copy-contract rows and the three a11y rows), with
> `**Verification policy: static`**.
>
> **The two shared fixtures STAY at their paths** (cited by three shipped suites; pinned by
> `test-scripts.ps1`):
> - `fixtures/overlay-evidence.ps1` — the native capture / input evidence instrument
> - `fixtures/window-control.ps1` — the OS window-control harness
>
> The probe-only fixtures this suite shipped (`build-probe-example.ps1`, `stage-probe-runtime.ps1`,
> `run-probe.ps1`, `pe-symbol-diff.ps1`, `pe-import-report.ps1`, `loader-failure-scan.ps1`,
> `capture-screen.ps1`, `overlay-probe.manifest`, the four `probe/*.png` receipts) were RETIRED with
> the class and are listed in `RETIRED.md`.

## Where the surviving behaviour is asserted now

| Former subject | Current row |
|---|---|
| An arrival at `installed-<id>` mounts the companion in the host window and creates no second window | `../installed-apps-host/` F-6, F-8, F-9 |
| The shipped route / identity pins and the retired `?view=overlay` branch | `../companion-overlay-retirement/` Q-2, Q-3, Q-11 |
| The capability set (four files), the command manifest and the guard | `../companion-overlay-retirement/` Q-1, Q-4, Q-5, Q-6, Q-7, Q-13 |
| The absence search over production source | `../companion-overlay-retirement/` Q-8 |
| The durable-suite re-cut and the harness pins | `../companion-overlay-retirement/` Q-9, Q-16 |
| The away overlay of an ordinary window (`surface === 'overlay'`) | `../companion/` F-367 … F-393 (unchanged) |
| The shared evidence / window-control instruments | `../companion-overlay-retirement/` Q-9; `test-scripts.ps1` pins |

## Retained neighbours (NOT the retired class)

`surface === 'overlay'` (the away seat of an ordinary window), `AVATAR_SEAT.overlay`,
`AVATAR_CLEARANCE.overlay`, `avatarClearanceFor('overlay')`, `REPLY_AVATAR_PLACEMENT_OFFSET`,
`overlay.scrim` / `--overlay-bg`, `ZoneOverlay.tsx` (`zone-overlay`), the launcher overlay
(`launcher-overlay`), `REGION_SELECTION_OVERLAY_TESTID`, `regionUnsupported` /
`regionUnsupportedReply`, the launcher's `Send Fredo over` lever (addresses `installed-<id>`), and the
two shared fixtures above.
