# Composition Gate — Exploratory

> Unscripted probes the Tester runs beyond the functional cases. A confirmed finding **PROMOTES**
> to `functional.md` as a new `F-` row (keep the origin note). The gate is static/pure — probes
> target the SCANNER, the ORACLE, the MODE gate, and the WAIVER mechanics, not a running app.

## Probes to try

- [x] **E-1 — Scanner literal vocabulary.** Feed the scanner tricky values: a radius inside a
      ternary (`borderRadius={isMax ? '0px' : '8px'}`), a value inside a template literal, a value
      in a comment (must be STRIPPED, not reported), a numeric vs string form (`gap={4}` vs
      `gap="4"`), and an identifier-only value (`boxShadow={boxShadow}`). Which are captured, which
      are (correctly) out of vocabulary? A comment literal that is reported, or a real literal that
      is missed, is a finding (promotes to F-1..F-9).
- [ ] **E-2 — Surface grouping.** Does `evaluateComposition` group hits by SURFACE (= file)? Put 3
      distinct radii in file A and 3 more in file B: neither file should fire `distinct-radii`
      (each surface is under the bound). Two surfaces conflated into one is a finding (promotes to
      F-1).
- [x] **E-3 — `heading-skipped-levels` gap derivation.** Try: a single level (`h2` only) — no gap,
      no finding; two levels with a one-step gap (`h2`,`h4`); a descending sequence (`h3`,`h1`);
      and a level set with a hole only outside `[min..max]`. Which fire? A one-level surface that
      fires is a finding (promotes to F-5).
- [x] **E-4 — Mode/cap interaction.** Drive `gateExitCode` with each mode against: errors present +
      advisory (must be 2, not 0); a stale waiver + advisory (must be 2); a floor finding at
      `blocking` while a reflex finding is also present. A pass in a mode the contract says must
      fail is a finding (promotes to F-10/F-14/F-15).
- [x] **E-5 — Allowlist over-broad match.** Add a `CompositionAllowlistEntry` for a file and check
      whether a NEW literal (not in `literals`) in that same file is still caught. A file-level
      blanket excuse is a finding — record the exact match semantics (promotes to F-16).
- [x] **E-6 — Waiver ratchet.** Grow `COMPOSITION_WAIVERS` past the frozen `COMPOSITION_WAIVER_MAX`
      and check the gate FAILs. A cap that can silently grow is a finding (promotes to F-15).
- [ ] **E-7 — Determinism under reorder.** Shuffle the input file order and any object key order in
      the fixtures; assert `scanComposition`/`evaluateComposition` output is byte-equal. Order-
      dependent output (findings in a different order, a different first-finding) is a finding
      (promotes to F-8/F-19).
- [x] **E-8 — Coverage-boundary honesty.** Confirm the scanner EXCLUDES `apps/ui/src/app/theme/**`
      (the scale authority) and `NON_SOURCE` (`__tests__`/`*.test.*`/`*.spec.*`). A definition in
      `system.ts` that is flagged, or a test file that is scanned, is a finding (promotes to F-9).
- [x] **E-9 — CI step-name/report-only coupling.** Rename the CI step or flip `COMPOSITION_GATE_MODE`
      to `blocking` and check the F-11/F-13 readings change accordingly. A renaming that F-11 does
      not notice is a finding (promotes to F-11).

## Round-2 evidence (PASS @ 8840256)

> Recorded by the Tester, round 2. Probes are answered from the committed assertions / source
> reads. E-2 and E-7 are left un-marked `- [ ]` — they were NOT driven as a live probe this round
> (no committed fixture exercises a two-file surface or a reordered input), so they are
> logic-verified only, never a silent pass.

| Case | Result | Evidence |
|---|---|---|
| E-1 | PASS | ternary `scanComposition.test.ts:60`; template `:127`; comment-strip `:105`; `{4}`≡`"4"` `:47` + `evaluateComposition.test.ts:153`; identifier `:117` |
| E-2 | not driven | no two-file committed fixture; grouping key is `hit.file` (`evaluateComposition.ts:121-133`) — logic-verified, not a run |
| E-3 | PASS | gap `evaluateComposition.test.ts:76`; descending `:89`; gap computed within `[min..max]` (`rules.ts:159-174`), so a single level and an out-of-range "hole" cannot fire |
| E-4 | PASS | `compositionGate.test.ts:52-67` (errors/stale → 2 in advisory; floor blocks, reflex does not) |
| E-5 | PASS | `evaluateComposition.test.ts:231` (only the pinned literal is excused; an added literal still fires) |
| E-6 | PASS | `evaluateComposition.test.ts:214` (over-cap → error) |
| E-7 | not driven | no committed reorder fixture; output is sorted (`evaluateComposition.ts:134-137`) — logic-verified, not a run |
| E-8 | PASS | `scanComposition.test.ts:188` asserts `NON_COMPOSITION` (theme) and test/spec/mock paths are excluded |
| E-9 | PASS | mode coupling asserted by `compositionGate.test.ts:102-104` (`COMPOSITION_GATE_MODE==='advisory'`); step name read from `validate.yml:125` |
