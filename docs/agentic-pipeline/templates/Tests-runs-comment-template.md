# Tests Runs Comment Template

> Drafted by the **Tester** as `.opencode/tmp/<issue>/tests-runs.md`, auto-posted by any transition leaving `testing` — `testing → audit` on PASS, `testing → implementation` on a rework re-entry — or via `post-comments`. The verification gate reads `## Tests Runs` for the verdict + `telemetry_spans` evidence. This is the only verdict path — the `--prefix Evidence` alias was removed.

<!-- V1 — the verdict `Verdict:` line MUST be present ("Verdict: **PASS**" / "Verdict: **FAIL**"). -->
<!-- The machine prepends and round-stamps the `## Tests Runs` heading, and the verdict reader
     now accepts that header on ANY line (BOM/leading-whitespace tolerant — C3). Prefer writing
     no heading; a heading written lower in the body is tolerated, but the `Verdict:` line is
     still mandatory. Stamp `Tested commit:` with the merged spec tip you actually tested so the
     machine can reject a verdict written against a superseded head (B5). The machine reads the
     LEADING whitespace-delimited token of that line and trims backticks, so trailing context is
     tolerated — but only a bare 7-40 hex SHA is accepted, and a malformed leading token is
     refused while naming the value it recognised (#3198 round 2 was the splice era; the
     leading-token rule retired it). Put the SHA first and any context on the next line. -->

Verdict: **PASS** (N/N ACs)
Tested commit: <bare sha of the spec tip you tested — 7-40 hex characters; the machine reads the LEADING token, so put any context on the next line>

## Per-AC results

| AC | Result | Evidence type | Screenshot | Evidence |
|----|--------|---------------|------------|----------|
| GA-1 | PASS | `live` | ![GA-1](e2e/ga-1.png) | `SELECT ... FROM telemetry_spans ...` → row excerpt |
| GA-2 | PASS | `live` | ![GA-2](e2e/ga-2.png) | <query output> |
| GA-3 | FAIL | `live` | ![GA-3](e2e/ga-3.png) | <query output — none/incorrect> |
| GA-4 | UNVERIFIED | — | n/a — not visually observable | <could not run; state why> |

<!-- `live` = real telemetry-query / DOM / screenshot result you produced.
     `static` allowed ONLY if the plan declares `> Verification policy: static`.
     A case you could not run live is UNVERIFIED/FAIL, never PASS.

     A row the spec's own PR cannot discriminate (no diff can produce the leg — a skipped
     leg, a rejected leg, a single-stack filter match) is pre-authorized by the plan as
     `logic-verified, no discriminating run`: quote the post-change logic that carries the
     property beside it and state why the leg is unproducible. Use that literal phrase so the
     Auditor recognises the pre-authorized shape; never induce a red required check and never
     open a throwaway PR to manufacture a leg (G-410).

     ONE screenshot per AC: every AC row references its own image as a relative path
     under this draft's own directory (e.g. `![AC1](e2e/ac1.png)`, the file saved under
     `.opencode/tmp/<issue>/e2e/`); the machine attaches it at post with
     `gh issue comment --body-file <staged body> --attach <rel>#<alt>` and `gh` rewrites the
     reference in place to a https:// user-attachments URL. An `https://` URL from an
     earlier post is accepted as-is (no attach added). NEVER a bare filename, an absolute
     path, a scratch `.opencode/tmp/` path, or a prose image token — those are dead strings
     on GitHub, unrenderable and unclickable; the state machine REFUSES any draft whose
     image references are neither `https://` nor a relative-under-draft-dir file. The refusal is
     PER LINE (an image extension with no `https://` on the same line), and the line that trips it
     is usually a Caveats/disclosure line that spells a frame's path in full — name the frame
     descriptively there (G-104). An AC
     with no observable visual rendering (backend/telemetry-only) states
     `n/a — not visually observable` in the Screenshot cell — never omit the row, never
     reuse one image for all ACs. -->

## Test runs

| Run | Prompt/marker | Date | Result |
|-----|---------------|------|--------|
| 1 | `e2e-<rand>` — chat | <date> | LLM span present |
| 2 | tool prompt | <date> | tool span present |
| 3 | subagent prompt | <date> | run_agent span persisted |

## Caveats

- <CI status, env limits, anything not fully proven>

*Authored by Tester*
