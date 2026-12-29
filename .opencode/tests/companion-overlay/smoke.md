# companion-overlay — smoke (RETIRED)

> **RETIRED by Spec #3563.** The #3383 `companion-overlay` window class (its host module, capability
> file, one command, `?view=overlay` route host, UI surface and identity gates) is deleted, so this
> suite has no subject. Every class row was retired in place; the deleted and retired paths and their
> reasons are in [`RETIRED.md`](RETIRED.md). The replacement suite is
> [`../companion-overlay-retirement/`](../companion-overlay-retirement/) (`Q-1` … `Q-16`, the three
> copy-contract rows and the three a11y rows).
>
> **The two shared fixtures STAY at their paths** — they are cited by three shipped suites and pinned
> by `test-scripts.ps1`; they are instruments, not class rows:
> - `fixtures/overlay-evidence.ps1`
> - `fixtures/window-control.ps1`

## What this suite was

The class's smoke (app boots, no console errors, the installed fixture, the geometry instrument, the
overlay window absent before any arrival, the binding empty at boot, the transition channel, a
screenshot, the window-control harness self-check, the evidence-instrument self-test) plus the #3465
overlay-geometry quick paths (S-11 … S-13). Every row named the retired class as a shipped surface —
none is executable now.

## Current world

- No `companion-overlay` window can be created (no host module, no window builder, no route host).
- An arrival at `installed-<id>` mounts the companion in that `installed-<id>` HOST window — see
  `../installed-apps-host/` (`smoke.md` S-4, `functional.md` F-6/F-8).
- The shared evidence/input instruments remain usable against any window label.
