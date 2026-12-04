# Machine landing exploratory probes

Unscripted edge/failure probes for the machine landing surface. A confirmed finding promotes into
`functional.md` as a new `F-` row.

---

- [ ] E-1 What happens when the declared set is EMPTY but the tree is dirty? (`land-machine-pr`
  with no `--path`, or an empty `staging-claim.txt`.) Expected: refused naming the declared-set
  rule — never a whole-surface sweep.
- [ ] E-2 What happens when TWO untracked `.opencode/tests` suites exist, one declared and one
  not? Expected: only the declared one is staged; the second neither blocks nor rides along.
- [ ] E-3 What happens when the covering leg is present but `pending` (rollup `validate-check=pending`)?
  Expected: the bounded poll waits, then refuses naming the still-not-SUCCESS leg.
- [ ] E-4 What happens when an untracked foreign suite `foo` is a PREFIX sibling of a declared
  path (e.g. declared `.opencode/tests/pipeline-hygiene/functional.md`, foreign
  `.opencode/tests/pipeline-hygiene/extra.md`)? Expected: the foreign sibling is not staged.
- [ ] E-5 What happens when a `.opencode/tests` path is `dirty` (tracked modification) rather than
  untracked, and undeclared? Expected: refuse (the carve-out is untracked-only).
- [ ] E-6 Does the R-1b disclosure name the skipped leg and the uncovered landing, and is it
  printed on stdout (not only stderr)? Probe the exact text; a silent merge is a finding.
