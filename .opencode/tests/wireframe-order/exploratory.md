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

## Execution — round 1 (2026-12-16, served tip f6c3c2c5, env spec3467)

- **E-1 (compose bounds) OBSERVED.** Live: a 187-char compose spec was refused before any dialog;
  the 186-char control rendered a dialog whose `spec:` line measured 192 chars (the exact
  `ORDER_RUN_MAX_STEP_TEXT` boundary). Seam: `wireframeComposeSpec.test.ts` covers 24 items pass /
  25 refuse, `text:a:b` keeps `a:b`, `;;`/trailing `;`/unknown type/content-on-image/line all
  refuse with an item index — all green in the shared/order run.
- **E-2 (compose undo) OBSERVED.** A 12-element compose reverted in ONE `fredo-order-undo` click
  (count 12→0) and the control left the tree.
- **E-3 (run length) OBSERVED.** 8 adds build; 9 adds are refused as `step-count`; one compose step
  for 12 elements completes inside the unchanged 8-step bound.
- **E-4 (unknown/refusal branches) OBSERVED.** one-step unknown in Wireframe asks the shipped
  clarification; a two-step run with an unknown first step settles `refused-unknown` and records the
  later step `not-run`; placed over Mission Monitor the same id refuses `refused-unknown`. No dialog
  and no document change in any arm.
- **E-5 (undo LIFO / stale-safe) OBSERVED.** After a confirmed add followed by the app's own Undo,
  the order undo returned `Nothing left to undo for Add element in Wireframe.` and the user's state
  stood (count 9); a confirmed group ungroup is restored by ONE app Undo (group count 1).
- **E-6 (environment) OBSERVED.** The companion overlay's idle auto-return (~60 s) closes the
  composer and clears the placement; a fixture selection emitted after that refuses ungrounded
  `I can't carry out that order - there is no app in front of me yet.` Re-place before each lever
  drive (this matches the shipped lifetime recorded by the agent-bridge suite).
- **E-7 (telemetry) OBSERVED.** The bound Wireframe turn emitted `companion.injection` with
  `orderActionCount=14` and `orderSurfaceDigest=17c0c25b37a49f`; the Mission Monitor control emitted
  `0` + `15202279b28c9e` (= `EMPTY_ORDER_SURFACE_DIGEST`). The model chose no `order` call on the
  bound turn (`model-turn not exercised`); the unit witness is recorded in F-4.
