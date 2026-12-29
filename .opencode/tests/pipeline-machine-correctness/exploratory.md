# pipeline-machine-correctness — Exploratory

Unscripted probes for #3613 (slice 3). A confirmed finding promotes to `functional.md` as a new
`F-` row. Verification policy: `static` (declared once in the plan's `## QA Expert` section).

## Fence-aware reader

- **Tilde fence.** A section whose fenced block opens with `~~~` and carries a `## ` line inside:
  does `fence_step` treat it like a backtick fence, and does a `~~~` closer with trailing text fail
  to close?
- **Fence length.** An opener of four backticks and a closer of three: does the shorter run leave
  the fence open to EOF (the declared grammar), or does it close early?
- **Unclosed fence to EOF.** A section whose last block is an unclosed fence: is the rest of the
  file captured (to EOF) rather than the section ending at the next `## ` line?
- **Indented code block.** A `## ` line inside an indented (four-space) block: the declared boundary
  is that indented code blocks are NOT fences — record whether it ends the section (expected) and
  whether the docs say so.
- **Parity boundary set.** A section followed by a heading that is NOT one of the ten known A2A
  top-level headings (the seven plan headings + `## Discussion` + `## Convergence: agreed` +
  `## Scope Override`): does the authored-span measurement keep counting past it?

## Dispatch record and token join

- **Same stream re-dispatched.** Two `dispatch --role developer --stream dev-1` runs: does the
  second overwrite the first record (expected — same role+stream) while a `dev-2` run does not?
- **Stream grammar edges.** `--stream` values at the boundaries: a 33-char label (refused), an
  uppercase label (refused), a leading dash (refused), `default` explicitly supplied (same as
  omitted?).
- **`--stream` on a non-dispatch action.** `--action tokens --stream dev-1` and `--action context
  --stream dev-1`: both refused by `stream_argv` naming `--stream` and the action?
- **Unreadable stem.** A malformed record at `dispatch-developer.dev-2.json`: does the unreadable
  coverage line name the stem `developer.dev-2`?
- **Mixed dir.** One attributed record, one unattributed, one pending, one unreadable in one
  `.opencode/tmp/<n>/`: does the `unattributable:` line count `3 of 4` and name all three?
- **Legacy + keyed in one dir.** `dispatch-developer.json` and `dispatch-developer.dev-1.json`
  side by side: are both read (legacy as `default`) without one shadowing the other?

## Staging supersede

- **Two refusals then one acceptance.** `staging.refused`, `staging.refused`, `staging.accepted`:
  is the refusal resolved (the last refusal precedes the acceptance)?
- **Acceptance then a later refusal.** `staging.accepted` then `staging.refused`: does the snapshot
  render the NEW refusal (the resolver only clears a refusal that precedes it)?
- **Empty-dirty early return after a refusal.** Does an empty-dirty `maint-pr` leave the refusal
  unresolved and record no acceptance?

## Durable-suite re-measure leg

- **Two runners in one suite.** Does the leg take the FIRST `verify-*.ps1` (sorted) or run every
  one? Record the reading against the contract (`<suite>/verify-*.ps1`, the first match).
- **Suite dir without `functional.md`.** A directory under `.opencode/tests/` with only `smoke.md`:
  is it excluded from the population (the contract requires `functional.md`)?
- **`tmp/` directory.** Is `.opencode/tests/tmp/` excluded from the population and from
  `UNMEASURED SUITES:`?
- **A runner that prints PASS and exits 1.** Does the leg trust the exit code (expected: FAILED),
  never the printed word?
- **Repeated run determinism.** Two back-to-back `-DurableSuites` runs: same coverage line and same
  measured/unmeasured counts (no repo write between them)?
