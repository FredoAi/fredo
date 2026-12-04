# Composition Gate — Regression

> "Must not change" baseline for the composition gate (#3305). The gate is a **read-only, static,
> in-repo instrument** — it must NOT alter product behaviour, the theme/scale authority, the
> contrast gate, or the existing build. Run this file alongside
> `.opencode/tests/contrast-gate/regression.md` (sibling gate) and `.opencode/tests/theming/`
> (overlapping tokens) whenever a spec touches `apps/ui/src/app/theme/**` or the gates.

## Invariants (must NOT change)

- [x] **CR-1 (scale authority untouched):** `apps/ui/src/app/theme/system.ts` (the scale AUTHORITY
      that defines the radius/shadow/space scales) is NOT edited by this spec, and the composition
      scanner EXCLUDES `apps/ui/src/app/theme/**` from its roots (scanning the authority would flag
      the definitions themselves). Reference: the Architect's coverage contract.
- [x] **CR-2 (contrast gate unmodified):** every file under `apps/ui/src/app/theme/contrast/**` is
      byte-identical; the `contrast:gate` script (`apps/ui/package.json`) and the `Contrast gate`
      step (`.github/workflows/validate.yml`) are unmodified; `pnpm --filter @fredo/ui
      contrast:gate` stays green.
- [x] **CR-3 (shared producer predicate re-used, not forked):** the composition producer re-uses
      the SAME `NON_SOURCE` predicate and the same comment-strip as `rawColorScan.ts` (imported or
      mirrored + asserted equal) — a divergence that changes what either gate treats as a source
      file is a defect.
- [x] **CR-4 (read-only gate):** no `fs.write*`/`writeFile`/`writeFileSync` anywhere under
      `apps/ui/src/app/theme/composition/**` — the gate never writes a source, the allowlist, or the
      waiver set (edits are PR diffs only).
- [x] **CR-5 (no new dependency / no build cost):** the `apps/ui/package.json` diff adds only the
      `composition:gate` + `composition:selftest` scripts; vitest is reused; the gate is NOT part of
      `vite build` (no source scan during the UI build); ownership-of-deletes: no existing workflow
      file is added.
- [x] **CR-6 (whole suite + build green):** `pnpm --filter @fredo/ui test:run` green with the gate
      included; `pnpm --filter @fredo/ui build` exit 0 (zero TS errors).
- [x] **CR-7 (CI wiring does not reorder/weaken existing steps):** the `Composition gate
      (advisory)` step is ADDED to `ui-validate` after the contrast gate; no existing step is
      weakened, removed or reordered. Editing `validate.yml` re-triggers BOTH `rust-validate` and
      `ui-validate` (their filters name it) — expected CI cost, not a regression.

## Overlapping suites to run alongside

- `.opencode/tests/contrast-gate/regression.md` — the sibling gate's invariants; both gates read
  the same source universe (`NON_SOURCE`) and must agree on what a source file is.
- `.opencode/tests/theming/*` — the theme engine / token / preset invariants (the composition
  scanner reads the theme-derived values it must NOT flag).

## Round-2 evidence (PASS @ 8840256)

> Recorded by the Tester, round 2. Product subtree unchanged
> (`product-subtree-diff -Served da9fd7c -Intended 8840256` → `PRODUCT_SUBTREE: UNCHANGED`).

| Case | Result | Evidence |
|---|---|---|
| CR-1 | PASS | `git diff --stat origin/main` contains no `apps/ui/src/app/theme/system.ts`; `scanComposition.ts:92,328` `NON_COMPOSITION = /^apps\/ui\/src\/app\/theme\//`; `scanComposition.test.ts:188` asserts the exclusion |
| CR-2 | PASS | no `apps/ui/src/app/theme/contrast/**` path in `git diff --stat origin/main`; `validate.yml:119-120` `Contrast gate` step present and unchanged; contrast suite green in `test:run` |
| CR-3 | PASS | `scanComposition.ts:85` mirrors `rawColorScan.ts:108`; `scanComposition.test.ts:155-174` asserts `NON_SOURCE.source` byte-equal + identical classification |
| CR-4 | PASS | see F-18/Q-5.3 — no write API under `apps/ui/src/app/theme/composition/**`; tree unchanged across a gate run |
| CR-5 | PASS | `apps/ui/package.json` diff adds only `composition:gate` + `composition:selftest`; vitest reused; not part of `vite build` |
| CR-6 | PASS | `test:run` 304 files/4274 (round-1 receipt, same-tree identity — product bytes unchanged) |
| CR-7 | PASS | `validate.yml:125-126` adds the `Composition gate (advisory)` step after the Contrast step; no existing step weakened/removed/reordered |
