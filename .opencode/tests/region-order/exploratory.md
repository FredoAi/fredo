# Region Order — Exploratory

> Unscripted probes for the **region-order** feature (#3246). The Tester adds `E-n` rows here while probing
> edge/failure states beyond `functional.md`; a confirmed finding **promotes** to `functional.md` as a new
> `F-` row (keep the origin note). Leave these prompts as starting points.

## Selection geometry

- What happens when the drag starts on a child element vs the app root vs the app's padding/gutter? Does the
  clamp still produce a sub-rect of the app frame?
- A drag with one side below `MIN_REGION_SIDE_PX` but area above the floor (e.g. 20 × 200 px) — refused by
  the **side** minimum? (The area floor `MIN_REGION_AREA_PX = 24 × 24` is a redundant belt: both sides ≥ 24 ⇒
  area ≥ 576, so an area-only failure cannot occur — do not probe one.)
- A region that covers the **entire** app frame — is it committed as `region`, or treated as whole-app? Which
  is correct, and is the reading unambiguous?
- The placed app moves/resizes while the overlay is open — does the overlay re-clamp, refuse, or capture a
  stale frame?

## Lifecycle / concurrency

- Commit a region, start an in-flight generation, then submit **twice** quickly — does only the first drained
  turn keep the region (R-1.3 + R-1.6)?
- Commit a region, then change placement **while a turn is in flight** — is the pending region cleared without
  corrupting the in-flight turn?
- Close the composer mid-selection (overlay open) — is the overlay torn down and no region committed?

## Refusal / error

- Attempt a region over an installed app that is **not open** (not mounted) — `notMounted` vs `separateWebview`
  copy: is the sentence the right one for the state?
- Blur/refocus the placed app between committing a region and submitting — does the focus guard fire at
  **capture** time (R-3.2 says capture time), not at selection time?
- A region turn whose model reply never settles (watchdog) — does the region remain one-shot (not re-used by
  the next turn)?

## Theme / a11y

- The `refused` and `selecting` overlay states at the narrowest viewport — legible in both presets?
- Screen-reader traversal of the composer with the region control present — does the control announce its
  name and state without adding a second live region?

## #3285 composer relayout (#3285)

> The region control moved to an always-present context row and grew 20 → 24 px. Probe beyond `functional.md`.

- With the composer's context row present but NO resolvable target, does the region control still render
  (or is it correctly absent), and does its hit area stay ≥ 24×24?
- Tab-order with the region control in the context row — does focus land on the toggle BEFORE the textarea
  (region-toggle → textarea → Send → Close → Undo), and on Clear first when a region is scoped?
- A region scoped while the field is maxed (152 px) — does the card's clearance still hold against the
  companion with the context row charged? (Calibrate on `composerBoxHeight` 188/216, never 184.)
