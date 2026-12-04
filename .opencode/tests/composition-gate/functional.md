# Composition Gate — Functional

> Formalizes the `## QA Expert` QA Plan rows `Q-1.x..Q-5.3` from `.opencode/tmp/3305/triage.md`
> (EARS R-1..R-5, AC1..AC5). Every case lists the observable expected outcome and required test
> data. **Verification policy: static** — this feature is a source scanner + a pure oracle + a
> pure mode gate + a vitest self-test + a committed harness pin + a CI step; its ACs are proven by
> running the named commands (`pnpm --filter @fredo/ui composition:gate`,
> `pnpm --filter @fredo/ui composition:selftest`, `powershell -File .opencode/scripts/test-scripts.ps1`,
> the seeded pin-guard runner) and reading committed source/config. No running app, no DOM, no
> telemetry. The oracle is the **pure `evaluateComposition` / `gateExitCode` return value** — never
> a live read. Rule bounds are read from `apps/ui/src/app/theme/composition/constants.ts`
> (`RADII_MAX=3`, `SHADOWS_MAX=3`, `GRADIENTS_MAX=1`, `SPACING_MAX=6`,
> `SPACING_UNIFORM_MIN_SITES=4`, `HEADING_SIZES_MAX=2`). Every row is read at the spec-branch tip
> (the `Tested commit:` stamp); fixtures are in-memory `{path, source}` inputs, never on-disk.
>
> **Fixture sizing law:** every planted fixture exceeds EXACTLY ONE rule's bound. Values AT a bound
> do NOT fire (the predicates are strict `>`), so the backlog Scenario's "three shadows" is AT
> `SHADOWS_MAX=3` and does NOT fire — a `distinct-shadows` fixture carries FOUR.
>
> **The seed:** the seven rule ids + bounds and the three rubber-stamp names (`gateExitCode`,
> `evaluateComposition`, `scanComposition`) come from the Architect's binding names block
> (`## Software Architect` § API Contracts & Data Models). Do not invent parallel names.

## AC1 — every rule can fail dirty and pass clean (R-1)

- [x] **F-1 (R-1 / AC1, Q-1.1) `distinct-radii`:** Pure: `scanComposition([{ path:
      'src/applications/__probe__/Radii.tsx', source: <fixture with FOUR distinct `borderRadius`
      literals, e.g. '4px','6px','8px','10px'> }])` -> `evaluateComposition(hits, [], [], N)`;
      `findings` contains `{ ruleId: 'distinct-radii', tier: 'reflex', file, line }` and
      `gateExitCode('strict', eval) === 1`.
      **Expected:** one finding named `distinct-radii` with the file + line; `RADII_MAX=3`, 4 > 3 fires.
      **Edge (the world it differs from):** the SAME fixture with exactly THREE distinct radii -> NO
      finding (3 is not `> 3`). The mutation that must redden this row is changing the predicate to
      `>=` or setting `RADII_MAX=4`. A scanner that does not capture `borderRadius` returns zero
      findings -> the row FAILS.

- [x] **F-2 (R-1 / AC1, Q-1.2) `distinct-shadows`:** Pure fixture with **FOUR** distinct `boxShadow`
      literals (NOT three — see the sizing law) -> one finding `{ ruleId: 'distinct-shadows' }`,
      `gateExitCode('strict', eval) === 1`.
      **Expected:** `SHADOWS_MAX=3`, 4 > 3 fires; file + line named.
      **Edge:** THREE distinct shadows -> NO finding (this is the boundary the backlog Scenario sits
      on). A fixture with three shadows that reddens means the scanner used `>=` -> FAIL.

- [x] **F-3 (R-1 / AC1, Q-1.3) `distinct-gradients`:** Pure fixture with **TWO** distinct
      `bgGradient`/`backgroundImage` literals -> one finding `{ ruleId: 'distinct-gradients' }`,
      `gateExitCode('strict', eval) === 1`.
      **Expected:** `GRADIENTS_MAX=1`, 2 > 1 fires; file + line named.
      **Edge:** ONE gradient -> NO finding (1 is not `> 1`). The most common false positive: a single
      token-derived gradient reported because the scanner counted the token AND the literal.

- [x] **F-4 (R-1 / AC1, Q-1.4) `spacing-value-count`:** Pure, TWO branches, both must fire:
      (a) **distinct branch** — SEVEN distinct spacing literals across `gap`/`rowGap`/`columnGap`/
      `p`/`px`/`py`/`m` -> one finding (`SPACING_MAX=6`, 7 > 6);
      (b) **uniform branch** — ONE distinct value across >= 4 sites (`gap="4"` x4) ->
      `siteCount >= SPACING_UNIFORM_MIN_SITES (4)` AND `distinct === 1` -> one finding.
      **Expected:** both branches produce a `{ ruleId: 'spacing-value-count' }` finding.
      **Edge:** SIX distinct values -> NO finding; THREE uniform sites -> NO finding. A fixture that
      fires the uniform branch at three sites means the `>= 4` bound moved -> FAIL.

- [x] **F-5 (R-1 / AC1, Q-1.5) `heading-skipped-levels` (the ONLY `floor` rule):** Pure fixture whose
      heading-level set has a gap within `[min..max]` (e.g. `h2` then `h4`, no `h3`) -> one finding
      `{ ruleId: 'heading-skipped-levels', tier: 'floor' }`, `gateExitCode('strict', eval) === 1`.
      **Expected:** the gap is reported with file + line; tier is `floor`.
      **Edge:** `h1,h2,h3` (no gap) -> NO finding. This is the one rule admissible as a blocking
      finding, so a mis-tiered `reflex` reading here must FAIL.

- [x] **F-6 (R-1 / AC1, Q-1.6) `heading-sizes-per-view`:** Pure fixture with EITHER **THREE distinct**
      heading sizes (`> HEADING_SIZES_MAX=2`) OR levels not non-decreasing in source order ->
      one finding `{ ruleId: 'heading-sizes-per-view' }`.
      **Expected:** both sub-predicates fire; file + line named. **Scope is PINNED to `surface =
      file`** — the gate's only scope — so the row credits the per-FILE reading, not a literal
      per-view one.
      **Edge:** TWO distinct sizes, non-decreasing -> NO finding; a fixture whose levels descend
      (`h2` then `h1`) must fire the order sub-predicate. **Declared residual:** a file is not a
      view (a layout file hosts every view; a view can span several files) and source order is not
      render order — a multi-file view can exceed 2 sizes with no single file doing so. The row
      credits the pinned per-file reading and STATES this residual (`heading-skipped-levels` shares it).

- [x] **F-7 (R-1 / AC1, Q-1.7) `spinner-where-skeleton`:** TWO discriminating fixtures:
      **(F+)** a file where `Spinner` and `Skeleton` serve the SAME async/loading state -> one
      finding `{ ruleId: 'spinner-where-skeleton' }`;
      **(F-)** a file that imports/renders both but for DIFFERENT async paths -> NO finding (or an
      explicit `CompositionWaiver` with a named reason).
      **Expected:** F+ fires; F- does not (or is waived on the record).
      **Edge:** a fixture with ONLY `Spinner` (no `Skeleton`) -> NO finding; a fixture with only
      `Skeleton` -> NO finding. If source alone cannot separate F+ from F-, F- is a DECLARED
      coverage-boundary residual (G-445) — record which it is, never a silent false positive.

- [x] **F-8 (R-1 / AC1, Q-1.8, non-vacuity):** Pure: the CLEAN fixture (every value theme-derived —
      `color-mix()`/`tint()` output, semantic tokens, allowlisted palette literals) -> `findings`
      is EMPTY and `baselined`/`staleWaivers`/`errors` are empty; `gateExitCode('strict', cleanEval)
      === 0`.
      **Expected:** ZERO findings for all SEVEN rules (population = 7); the gate is not a permanent
      red.
      **Edge:** the row is vacuous unless the dirty fixtures (F-1..F-7) also fire — read the two
      together.

- [x] **F-9 (R-1 / AC1, Q-1.9, boundary + normalization + coverage boundary):** Each rule's value
      exactly AT its bound (3 radii / 3 shadows / 1 gradient / 6 distinct spacing / 3 uniform sites /
      2 heading sizes) -> NO finding; a value supplied ENTIRELY by an identifier
      (`boxShadow={boxShadow}`, `gap={tokens.space.md}`) -> NO hit (the DECLARED coverage boundary);
      and `normalizeCompositionLiteral` COLLAPSES the numeric and string spellings of one token
      (`gap={4}` and `gap="4"` are the SAME Chakra space token) so one real scale does not inflate
      the distinct count.
      **Expected:** all at-bound fixtures are silent; identifier-valued props produce no hit;
      `normalizeCompositionLiteral` maps `4` and `"4"` to one distinct value.
      **Edge:** the scanner counting identifiers, using `>=`, OR counting `{4}` and `"4"` as SEPARATE
      distinct values reddens this row -> FAIL.

## AC2 — advisory on landing, blocking tier derived (R-2)

- [x] **F-10 (R-2 / AC2, Q-2.1):** Pure mode matrix on the row fixtures above:
      `gateExitCode('advisory', evalWithFindings) === 0` (findings print, build NOT failed);
      `gateExitCode('blocking', evalWithFloorFinding) === 1` (an unwaived `heading-skipped-levels`
      finding);
      `gateExitCode('blocking', evalWithReflexOnlyFinding) === 0` (no rule blocks on taste);
      `gateExitCode('strict', evalWithAnyFinding) === 1`.
      **Expected:** the four readings above.
      **Edge:** a gate that hard-fails in `advisory` reddens the first leg; a gate that blocks on a
      `reflex` finding reddens the third; both are the defect class AC2 exists to prevent.

- [x] **F-11 (R-2 / AC2, Q-2.2):** Read the committed artifacts + CI:
      (a) `apps/ui/src/app/theme/composition/compositionWaivers.ts` — `COMPOSITION_WAIVERS` is a
      DERIVED set whose header names the advisory run's commit/date (G-511: never hand-authored);
      (b) the gate suite reads `COMPOSITION_GATE_MODE === 'advisory'` (this landing);
      (c) `.github/workflows/validate.yml` — the `ui-validate` job carries a step named
      `Composition gate (advisory)` running `pnpm --filter @fredo/ui composition:gate`;
      (d) the owner's reviewed reading is recorded in the POSTED Product Owner `Status` comment
      (routed by the Orchestrator), naming which findings were waived vs baselined vs fixed.
      **Expected:** the waiver set is provenance-headed, the landing mode is `advisory`, the step
      exists and is advisory, and the reading is on the timeline.
      **Edge (the world it differs from):** a `blocking` step in this landing reddens (c) — the
      step's NAME says advisory; a hand-authored waiver set with no provenance header reddens (a).

## AC3 — self-test contract + harness pin (R-3)

- [x] **F-12 (R-3 / AC3, Q-3.1):** `pnpm --filter @fredo/ui composition:selftest` exits 0 and prints
      exactly `SELFTEST: PASS (9 controls)`.
      **Expected:** NINE controls execute: 7 reddening (one per rule) + 1 non-vacuity (the pristine
      clean fixture) + 1 stale-waiver control (`gateExitCode === 2`).
      **Edge:** neutering or deleting any ONE control moves the `9 controls` literal -> the harness
      pin (F-13) reddens; a vacuous clean fixture that never fires any rule is caught by the dirty
      fixtures (F-1..F-7).

- [x] **F-13 (R-3 / AC3, Q-3.2):** Run `powershell -File .opencode/scripts/test-scripts.ps1` — the
      `ui-composition: -SelfTest passes all nine controls` pin PASSES and the harness exits 0.
      Then run `powershell -File .opencode/tests/composition-gate/fixtures/run-composition-pin-guard.ps1`
      (grant-safe for the tester: `powershell -File .opencode/tests/*`): it extracts the committed
      pin's `Test-Path` guard OUT of `.opencode/scripts/test-scripts.ps1` and executes it against the
      PRESENT detector (`apps/ui/src/app/theme/composition/scanComposition.ts` -> no throw) and an
      ABSENT scratch path (`.opencode/tmp/3305/__absent__/scanComposition.ts` -> throw naming the path).
      **Expected:** harness pin PASS; runner prints
      `RESULT: CLEAN (composition pin guard reddens on absence)` and exits 0.
      **Edge (the world it differs from):** WITHOUT the pin the harness names the pin absent; WITHOUT
      the `Test-Path` guard the runner's mutation leg does not throw and prints REFUTED -> exit 1.
      A pin whose guard fires for the PRESENT detector (a broken-path literal) is caught by LEG 1.

## AC4 — waivers ratchet, fail closed (R-4)

- [x] **F-14 (R-4 / AC4, Q-4.1):** Pure: `evaluateComposition(hits, [], [waiverMatchingNoFinding], N)`
      -> `staleWaivers` non-empty -> `gateExitCode('advisory', e) === 2` AND `gateExitCode('strict',
      e) === 2` (fail closed EVEN in advisory).
      **Expected:** a waiver that suppresses nothing on the current tree FAILS.
      **Edge:** a waiver that MATCHES a current finding -> not stale -> `gateExitCode('advisory', e)
      === 0`. The discriminator is the match, not the waiver's presence.

- [x] **F-15 (R-4 / AC4, Q-4.2):** Pure: a `CompositionWaiver` with an empty (or missing) `reason`
      -> `errors` non-empty -> `gateExitCode('advisory', e) === 2`; a waiver whose `issue` is `0` or
      missing -> `errors` non-empty -> `=== 2`. `evaluateComposition` refuses (throws/records the
      error) naming the offending waiver.
      **Expected:** the malformed waiver is refused (exit 2), never silently accepted.
      **Edge:** a well-formed per-file waiver (`{ file, ruleId, reason, issue }`, non-empty reason,
      live `issue`) -> no error. `COMPOSITION_WAIVER_MAX` is the ratchet-down cap; growing it past
      the frozen count must FAIL (mirrors the contrast `BASELINE_MAX`).

## AC5 — required values silent, report-only (R-5)

- [x] **F-16 (R-5 / AC5, Q-5.1):** Pure fixture whose values are the repo's REQUIRED ones:
      `tint()`/`color-mix(...)` output (non-literal), semantic-token-derived spacing
      (`gap={tokens.space.md}` — identifier), a data/art palette literal named by a
      `CompositionAllowlistEntry { file, ruleClass, literals, note }`, AND a **data-visualisation
      gradient** (a heatmap/chart fill that ENCODES data, not decoration) exempted by file + class
      on `COMPOSITION_ALLOWLIST` -> ZERO findings.
      **Expected:** all required-value classes produce no finding; the data-viz gradient is
      exemptable via `{ file, ruleClass: 'gradients', literals, note }` (without it
      `distinct-gradients <= 1` reds correct code).
      **Edge (the world it differs from):** the SAME structural prop carrying a RAW literal NOT in
      the allowlist -> a finding (the discriminator). An allowlist that excuses a file wholesale
      (not literal-pinned) would let the control literal through -> FAIL.

- [x] **F-17 (R-5 / AC5, Q-5.2):** A literal `gap="4"` repeated across ONE surface (>= 4 sites,
      one distinct value) -> a `spacing-value-count` finding; a deliberately dense layout (a
      telemetry table / toolbar with > 3 radii and > 6 spacing values) -> NO finding on the record.
      **Expected:** the literal repetition is reported; the declared dense layout is not.
      **Edge:** the dense layout is excused ONLY by `COMPOSITION_ALLOWLIST` (named `ruleClass` +
      enumerated literals) or a per-file `CompositionWaiver { file, ruleId, reason, issue }` whose
      `reason` names the LAYOUT property (e.g. "dense data grid; radii encode target-size
      affordances") — never the word "waive". If the implementation uses a different mechanism,
      re-bind this row before it is credited (see the QA Discussion point).

- [x] **F-18 (R-5 / AC5, Q-5.3, report-only):** (i) Source grep: no `fs.write*` / `writeFile` /
      `writeFileSync` / `fs.promises.write` in `apps/ui/src/app/theme/composition/**`.
      (ii) Executed: run `pnpm --filter @fredo/ui composition:gate`, then a hash (or
      `git status --porcelain`) of the composition dir + the scanned roots is UNCHANGED.
      **Expected:** the gate never writes any file.
      **Edge (command control, G-544):** a deliberate scratch write (`Set-Content .opencode/tmp/3305/
      __probe__.md`) makes the same reading NON-empty — proving the instrument can SEE a write; a
      reading that stays "unchanged" for the probe too is a failed instrument, not a pass.

## Gates

- [x] **F-19 (NF):** `pnpm --filter @fredo/ui composition:gate` green;
      `pnpm --filter @fredo/ui test:run` green with the gate included;
      `pnpm --filter @fredo/ui build` exit 0 (zero TS errors, no `any`);
      `apps/ui/package.json` diff adds only the `composition:gate` + `composition:selftest` scripts
      (no new runtime/test dependency).
      **Expected:** all green; the gate file duration < ~5 s.
      **Edge:** no existing assertion weakened/disabled/deleted; `contrast:gate` and the
      `Contrast gate` CI step unchanged.

## Round-2 evidence (PASS @ 8840256)

> Recorded by the Tester, round 2 — re-verification after the QA Expert's durable-suite repair at
> `8840256`. Verification policy: **static**. The product subtree is provably unchanged from
> `da9fd7c` (`product-subtree-diff -Served da9fd7c -Intended 8840256` → `PRODUCT_SUBTREE: UNCHANGED`),
> so the committed-assertion reads below are a **same-tree identity** (G-443). Cheap product
> receipts re-run at `8840256`: `pnpm --filter @fredo/ui composition:gate` → 4 files / 54 tests
> passed; `pnpm --filter @fredo/ui composition:selftest` → `SELFTEST: PASS (9 controls)`; the
> `ui-composition` harness pin → PASS (341/341).

| Case | Result | Evidence |
|---|---|---|
| F-1 | PASS | `__tests__/evaluateComposition.test.ts:29` "distinct-radii: FOUR distinct border radii (> RADII_MAX=3)" — `ruleId==='distinct-radii'`, `tier==='reflex'`, file+line; `scanComposition.test.ts:143` (4 hits) |
| F-2 | PASS | `evaluateComposition.test.ts:42` (four shadows fire); boundary `:139` (three → no finding) |
| F-3 | PASS | `evaluateComposition.test.ts:52` (two gradients); `scanComposition.test.ts:71` (both props captured) |
| F-4 | PASS | `evaluateComposition.test.ts:60` (7 distinct), `:68` (1 value ≥4 sites); control `:134` (3 uniform → no finding) |
| F-5 | PASS | `evaluateComposition.test.ts:76` — `tier === 'floor'`, gap h2→h4 |
| F-6 | PASS | `evaluateComposition.test.ts:82` (3 distinct sizes), `:89` (descending order, `detail` contains 'non-decreasing') |
| F-7 | PASS (F− declared residual) | `evaluateComposition.test.ts:95` (F+ fires); F− recorded as DECLARED residual at `:146-150` |
| F-8 | PASS | `evaluateComposition.test.ts:114-120` (clean fixture → all empty); `selftest.test.ts:112` control 8 |
| F-9 | PASS | `evaluateComposition.test.ts:124,146,153` (at-bound silent; identifier no hit; `{4}`≡`"4"`); `scanComposition.test.ts:17` normalizer |
| F-10 | PASS | `compositionGate.test.ts:34-49` (advisory 0/0, blocking 1/0, strict 1/1) |
| F-11 | PASS | `compositionWaivers.ts:10-27` (DERIVED header); `constants.ts:41` + `compositionGate.test.ts:102-104` (mode advisory); `validate.yml:125-126` step; POSTED `## Status` AC2 reading |
| F-12 | PASS | `composition:selftest` → `SELFTEST: PASS (9 controls)` exit 0 |
| F-13 | PASS (repaired at 8840256) | `run-composition-pin-guard.ps1` → `RESULT: CLEAN (composition pin guard reddens on absence)` exit 0; harness pin `ui-composition: -SelfTest passes all nine controls` PASS (341/341). The round-1 FAIL here was a durable-suite instrument defect, fixed by the QA Expert at `8840256` (G-509) |
| F-14 | PASS | `evaluateComposition.test.ts:181`; `compositionGate.test.ts:52` (stale → 2 in every mode) |
| F-15 | PASS | `evaluateComposition.test.ts:192,203,214`; `compositionGate.test.ts:61` |
| F-16 | PASS | `evaluateComposition.test.ts:231,259`; clean fixture `:101-121` |
| F-17 | PASS (mechanism) | `evaluateComposition.test.ts:68` (uniform spacing fires), `:166` (per-file waiver); committed sets empty on this landing |
| F-18 | PASS | no write API in the 7 source files / 4 tests; `git status` unchanged across a gate run; scratch-write control non-empty (G-544) |
| F-19 | PASS | `composition:gate` 54/54; `test:run` 304 files/4274 (round-1 receipt, same-tree identity); build leg passed in PR #3343's first `ui-validate` run on the byte-identical product tree (the later red is a wireframe-test flake); `package.json` diff = only the two scripts |

Round-2 commands: `pnpm --filter @fredo/ui composition:gate` (0), `pnpm --filter @fredo/ui composition:selftest` (0), `powershell -File .opencode/scripts/test-scripts.ps1` (0, 341/341), `powershell -File .opencode/tests/composition-gate/fixtures/run-composition-pin-guard.ps1` (0), `powershell -File .opencode/scripts/product-subtree-diff.ps1 -Served da9fd7c -Intended 8840256` (0, UNCHANGED).
