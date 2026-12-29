# companion-overlay — regression (RETIRED)

> **RETIRED by Spec #3563.** This suite was the "must-not-change" baseline for Spec #3383 (the ACL
> must not widen, the shipped companion behaviour must not change, the evidence instrument's frozen
> surface) plus its #3465 / #3502 re-cuts. The `companion-overlay` window class is deleted, so every
> row that asserted the class shipped, stayed untouched or kept its pins has no subject.
>
> The retired/deleted paths and their reasons are in [`RETIRED.md`](RETIRED.md); the replacement suite
> is [`../companion-overlay-retirement/`](../companion-overlay-retirement/), whose
> `regression.md` (R-1 … R-6) is the current must-not-change baseline (the #3502 host-window
> companion, the away overlay of an ordinary window, the launcher third-party band, every remaining
> window's chrome, the installed-tier authority boundary, the teleport destination vocabulary).
>
> **The two shared fixtures STAY at their paths** — `fixtures/overlay-evidence.ps1` (its `-SelfTest`
> and its three `test-scripts.ps1` pins are retained) and `fixtures/window-control.ps1`. Their frozen
> surfaces are still guarded by `test-scripts.ps1`; see `../companion-overlay-retirement/` Q-9 / Q-16.

## Invariants that survived (re-homed)

- `BUILT_IN_WINDOW_PATTERNS` is the four built-in patterns; no fifth pattern and no third window
  class exists → `../companion-overlay-retirement/` R-5 and `../installed-apps-host/` R-14.
- The installed tier's boundary is the ordered 8-entry named companion-host set →
  `../companion-overlay-retirement/` R-5.
- `is_known_window_label` / `app_id_for_label` / the teleport-destination vocabulary keep the
  retired label OUTSIDE (absence pins retained byte-identical) → `../companion-overlay-retirement/`
  R-6 and `../companion-teleport-binding/` F-32.
- The shipped companion behaviour (teleport payload `{toWindow, x, y}`, the built-in in-window path,
  the `installed-<id>` host window) → `../companion-overlay-retirement/` R-1, R-2, R-3, R-4.
