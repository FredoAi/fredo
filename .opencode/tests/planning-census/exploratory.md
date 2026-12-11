# planning-census — Exploratory

> Unscripted probes for the planning-exit triage census (#3404). A confirmed finding **promotes** to
> `functional.md` as a new `F-` case (keep the origin note). Nothing here is a required PASS; record
> what you observed and the command that produced it.
>
> Scratch mutations go under `.opencode/tmp/3404/mut/` (gitignored, tester-writable). Copy a
> COMMITTED fixture, apply the one edit there, run against the scratch path, and delete it. Never
> edit a committed fixture in place.

## Probe prompts

- [ ] **E-1 — what does the plan arm do with a plan that has the seven sections in a DIFFERENT order**
      (e.g. `## Staffing Plan` before `## Summary`)? The pin binds the `###` order INSIDE
      `## Software Architect`; does it (correctly) ignore the `##` skeleton order, which the template
      seeds and the assembler replaces section-by-section? Record the reading and whether the plan's
      contract C says anything about it.
- [ ] **E-2 — a census subsection placed LAST but with the identical heading.** Does the predicate
      still refuse it (it should: contract C's "first `###` matches `triagecensus`")? If it passes,
      the prefix test is being applied to any position rather than the first.
- [ ] **E-3 — two census headings in one section** (a duplicate subsection). Is there a refusal for
      the ambiguity, or does the first one win silently? Record which, and whether that is a gap
      worth promoting.
- [ ] **E-4 — the triage marker on an indented (four-space) line.** Contract D declares an indented
      code block OUT of scope for the line-class filter; confirm the marker arm's behaviour there and
      record it as the declared boundary rather than a defect.
- [ ] **E-5 — a plan whose `## Staffing Plan` carries BOTH the copied blockquote and a real size
      line** (the real-world seeded shape). The real line must win. If the arm refuses, the filter is
      reading the quoted copy — a FAIL to promote.
- [ ] **E-6 — `-WarnOnly` on a REFUSING fixture** (`CENSUS(-WarnOnly -File …/plan-full-skeleton-triage-absent.md)`).
      Expect `RESULT: WARN (omit -WarnOnly to fail the check)` with `EXITCODE=0` and the `PROBLEM:`
      lines still printed. This is the drivable half of contract H's degradation.
- [ ] **E-7 — the census over the A2A file of a spec whose Architect section was never filled**
      (a fresh seed). Contract A says an unfilled seed must be REFUSED by the plan arm — which means
      the census is only meaningful after an Architect has written its section. Confirm the refusal
      names the placeholder form and that it does NOT read as a template-arm problem.
- [ ] **E-8 — the ceiling check's own `-SelfTest`** (`RESULT: CLEAN (21 controls)`). If ST-2 added a
      control rather than a row, the harness `selftest-count` pin is the thing that catches it —
      record whether the count moved.
