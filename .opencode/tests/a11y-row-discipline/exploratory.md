# a11y-row-discipline — Exploratory

> Unscripted probes the Tester runs beyond the functional cases. A confirmed finding **PROMOTES** to
> `functional.md` as a new `F-` row (keep the origin note). The check is static/pure — probes target
> the CHECK, the CENSUS composition, and the FIXTURES, plus the live demonstration surface. Read-base:
> `075f5fb`.

## Probes to try

- [ ] **E-1 — Trigger completeness.** A plan whose SA file list names an `apps/ui/` path ONLY in a
      line range (`path:12-20`) or only in prose — does the check still trigger? A UI-touching plan
      that escapes the trigger is a finding (promotes to F-1/F-3).
- [ ] **E-2 — Marker edge forms.** `**Motion/chrome:**present` (no space), a marker as the FIRST
      content line of the UI/UX section, two markers in one section, and a `present` value with no
      surface sentence. Which forms are accepted/refused? An accepted malformed marker is a finding
      (promotes to F-3/F-5).
- [ ] **E-3 — Id-as-leading-token strictness.** A QA row whose id appears mid-cell (not as the
      LEADING token), a row whose id is backticked, and a row naming only two of three ids. Does the
      check miss or over-count? A backticked id that counts as present, or the playbook definition
      block counted as a QA row, is a finding (promotes to F-1/F-4).
- [ ] **E-4 — Census merge fidelity.** Force the a11y child to exit 2 (e.g. point `-File` at a
      directory) and confirm the census propagates 2, not 0/1; force a child refusal and confirm the
      existing QA-predicate problems are not lost. A swallowed child code is a finding (promotes to F-8).
- [ ] **E-5 — `-WarnOnly` interaction.** Does `-WarnOnly` on the census pass the flag to BOTH
      children and exit 0 while still printing the refusals? A `-WarnOnly` that hides a child problem
      is a finding (promotes to F-8).
- [ ] **E-6 — Idempotence / no writes.** Run the check twice on each fixture; the exit code and
      output are identical and `git status --porcelain` is clean. A clock/random/network read or a
      write is a finding (promotes to F-9; regression R-6).
- [ ] **E-7 — Live staged-defect revert discipline.** After each of F-11/F-12/F-13, confirm the
      injected `<style>`/element is removed and the PASSING reading returns (the revert is part of the
      leg). A leg that leaves the page dirty is a finding (promotes to F-11/F-12/F-13).
- [ ] **E-8 — Reduced-motion read robustness.** Confirm the CSSOM scan finds the suppression rule
      whether it is a linked stylesheet, an injected `<style>`, or a CSS-in-JS construct; a surface
      whose suppression ships only through a construct the scan misses is a finding (promotes to F-12).
