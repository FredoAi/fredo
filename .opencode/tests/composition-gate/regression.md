# Composition Gate — Regression

> "Must not change" baseline for the composition gate (#3305). The gate is a **read-only, static,
> in-repo instrument** — it must NOT alter product behaviour, the theme/scale authority, the
> contrast gate, or the existing build. Run this file alongside
> `.opencode/tests/contrast-gate/regression.md` (sibling gate) and `.opencode/tests/theming/`
> (overlapping tokens) whenever a spec touches `apps/ui/src/app/theme/**` or the gates.

## Invariants (must NOT change)

- [ ] **CR-1 (scale authority untouched):** `apps/ui/src/app/theme/system.ts` (the scale AUTHORITY
      that defines the radius/shadow/space scales) is NOT edited by this spec, and the composition
      scanner EXCLUDES `apps/ui/src/app/theme/**` from its roots (scanning the authority would flag
      the definitions themselves). Reference: the Architect's coverage contract.
- [ ] **CR-2 (contrast gate unmodified):** every file under `apps/ui/src/app/theme/contrast/**` is
      byte-identical; the `contrast:gate` script (`apps/ui/package.json`) and the `Contrast gate`
      step (`.github/workflows/validate.yml`) are unmodified; `pnpm --filter @fredo/ui
      contrast:gate` stays green.
- [ ] **CR-3 (shared producer predicate re-used, not forked):** the composition producer re-uses
      the SAME `NON_SOURCE` predicate and the same comment-strip as `rawColorScan.ts` (imported or
      mirrored + asserted equal) — a divergence that changes what either gate treats as a source
      file is a defect.
- [ ] **CR-4 (read-only gate):** no `fs.write*`/`writeFile`/`writeFileSync` anywhere under
      `apps/ui/src/app/theme/composition/**` — the gate never writes a source, the allowlist, or the
      waiver set (edits are PR diffs only).
- [ ] **CR-5 (no new dependency / no build cost):** the `apps/ui/package.json` diff adds only the
      `composition:gate` + `composition:selftest` scripts; vitest is reused; the gate is NOT part of
      `vite build` (no source scan during the UI build); ownership-of-deletes: no existing workflow
      file is added.
- [ ] **CR-6 (whole suite + build green):** `pnpm --filter @fredo/ui test:run` green with the gate
      included; `pnpm --filter @fredo/ui build` exit 0 (zero TS errors).
- [ ] **CR-7 (CI wiring does not reorder/weaken existing steps):** the `Composition gate
      (advisory)` step is ADDED to `ui-validate` after the contrast gate; no existing step is
      weakened, removed or reordered. Editing `validate.yml` re-triggers BOTH `rust-validate` and
      `ui-validate` (their filters name it) — expected CI cost, not a regression.

## Overlapping suites to run alongside

- `.opencode/tests/contrast-gate/regression.md` — the sibling gate's invariants; both gates read
  the same source universe (`NON_SOURCE`) and must agree on what a source file is.
- `.opencode/tests/theming/*` — the theme engine / token / preset invariants (the composition
  scanner reads the theme-derived values it must NOT flag).
