# Wireframe Order — Exploratory

> Unscripted edge/failure probes for the expanded Wireframe order surface. Nothing here is an AC;
> a confirmed finding **PROMOTES** to `functional.md` as a new `F-` row (keep the origin note). An
> error/failure state probed MUST name an in-repo induction lever or be marked non-AC (G-300).

## The surface and the catalogue

- Drive the 14 declared ids through the lever one at a time and read each outcome (`performed` /
  `unchanged` / `failed` + `detail`). Is any declared id unreachable, or does any valid input come
  back `failed` for a valid input? Cross-check against the binding table.
- Read the bound catalogue for Wireframe at 14 actions and measure its bytes. Is it still inside
  8192 with no truncation? What is the actual byte count and how much headroom remains before the
  next declaration would truncate?
- Add a 15th declaration in a scratch fixture and push the catalogue over budget: does the
  truncation marker appear at the tail (never silently dropping an action with no marker)?
- Declare an arg named `text` or `sessionId` on a scratch action: does `OrderConfirmation` treat it
  as a terminal-style payload/session disclosure? (This is why the slice forbids those names.)

## The compose action

- Feed `wireframe.document.compose` a spec with 24 items, then 25; a 186-char spec, then 187; an
  item with two colons (`text:a:b`); leading/trailing whitespace around items; `;;`; a trailing `;`.
  Record which return `{ ok: true }` and whether any unknown type defaults instead of failing.
- Compose 24 elements and undo once. Does the whole set revert in ONE call? Then compose, make a
  user edit, and press `fredo-order-undo`: does the stale-safe closure refuse and leave the user's
  edit intact?
- Compose with an `image`/`line` item carrying content — does it fail with a detail naming the item
  index, or silently drop the content?
- A compose whose spec is exactly at the per-step rendered-args budget (186 chars → 192 rendered):
  does the confirmation render without `unrenderable-args/over-budget`? A 187-char spec: is it
  refused BEFORE the dialog?

## The gate and the run

- A two-step run with a failing first step and a valid second: does the run halt, record the second
  `not-run`, and show the halt sentence? Does a double-confirm execute twice?
- A 9-step `wireframe.element.add` run vs one compose step for 9 elements: which is refused and
  which completes? Does the count of `readOrderFlight()?.run.entries` match the steps in each case?
- A one-step unknown id vs a multi-step run with an unknown step in a declaring app: which asks and
  which settles `refused-unknown`, and does either change the document?
- A `wireframe.element.update` with a valid patch on a locked element: is it applied, and does it
  commit one history entry?

## Undo / history

- Confirm `element.add`, then `element.update` on the same element, then press the order's undo:
  does it revert only the update (the newest record), or the lone add? Does LIFO match the user's
  mental model?
- Toggle lock, ungroup, and reorder in one run; undo once — does it revert only the last applied
  step, or all three? Record the history length after each step.
- A value-equal patch (`fill` with the same token): does it return `unchanged` and commit no entry,
  or push a redundant entry?

## Telemetry

- Read the `companion.injection` span for a REAL bound Wireframe turn: is `orderActionCount` 14 and
  the digest non-empty and ≠ the empty digest? Then compare an unplaced turn (`0` + empty digest).
- Drive a lever selection and confirm no `companion.injection` span appears (lever drives produce
  none) — this is the limitation the telemetry row discloses, not a defect.
- Read the digest input (the ordered `[id, risk, undoable]` triples) and recompute the digest;
  does it equal the span's `orderSurfaceDigest` in the same reading?
