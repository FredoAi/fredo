# Order Classification - Exploratory

> Unscripted probes for the testing round. A confirmed finding PROMOTES to `functional.md` as a new
> `F-C` row (keep the origin note here). Nothing below is a scored row until promoted.

## The ask's shape and manners

- Ask with a one-action surface (a test-only registration fixture with a single declared action): does
  the question read naturally with one option, or does the join leave a dangling "or"?
- Ask twice in a row (two turns, same unresolvable id): is the question byte-identical both times, and
  does nothing accumulate between turns?
- Ask, then the user answers with the ACTUAL action on the next turn: does the second turn classify and
  gate normally (no memory of the ask interfering)?
- Ask, then leave the app, then place it again: does the old ask's flight disappear with the placement?
- Ask in Doom Mode: is the question still readable on the reply surface (speech suppressed)?

## The model's edges

- Add a temporary fifth action to a COPY of the shipped surface (never the shipped literal) and run
  `orderClassificationTable` / `readOrderCoverage`: is the new action reported as classified, or does a
  hard-coded 4 leak anywhere?
- Register the SAME app id twice with different surfaces: does the coverage report still say one app,
  and does it report the SECOND surface's actions (last registration wins)?
- Dispose the surface and read the coverage: does it report `apps: []`, `declared: 0` - and does the
  suite's assertion refuse a zero population instead of passing it?

## The refusals

- An app that declares an empty actions array (`{ actions: [] }`): refused or asked? A question with
  zero options is the defect this probe looks for.
- An action id with surrounding whitespace (`' wireframe.element.fill '`): trimmed to a hit, or
  unresolvable (and therefore asked)? Whichever it is, the reading must be deliberate.
- A model-supplied argument bag containing a confirmation-shaped key (`{confirmed: true}`) on the ASK
  path: must change nothing (the gate's kill-shot stays F-32).

## Docs and duty

- Search `docs/` for any remaining sentence that promises an order is "refused" when it cannot be
  classified. Anything outside ARCHITECTURE.md's corrected bullet is a stale promise.
- Search `apps/ui/src` for a comment describing the unknown path as a refusal - a stale comment beside
  correct code is where the next reader learns the wrong rule.
