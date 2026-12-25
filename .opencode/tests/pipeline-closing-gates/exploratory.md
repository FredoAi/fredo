# Closing-channel content gates exploratory probes

Unscripted edge/failure probes for the closing/verification channels. A confirmed finding promotes
into `functional.md` as a new `F-` row.

---

- [ ] E-1 What happens when a `dev-verify-*.md` draft is posted through `comment` with a body that
  carries a footer in a NON-canonical shape (lowercase `*authored by`)? Expected: the predicate is
  case-insensitive (`to_lowercase().contains("*authored by")`), so it posts and is consumed — record
  the exact accepted spellings.
- [ ] E-2 What happens when the same draft is passed to `comment` TWICE (the second call after the
  consume)? Expected: the second call fails on the missing body file with a clear message — never a
  silent no-op and never a second post.
- [ ] E-3 What happens when a `dev-verify-*.md` draft carries the footer but its stem is not a known
  `ST-<id>` (e.g. `dev-verify-scratch.md`)? Expected: the header derivation still applies (the
  discovery predicate is the filename prefix), and the draft is consumed.
- [ ] E-4 What happens on a `close-issue --to-phase canceled` when `.opencode/tmp/<n>/doc-sync.md`
  exists? Expected: the fold belongs to the DONE channel only; a cancel must NOT post a `## Final
  Status` and must NOT consume the fold input silently.
- [ ] E-5 What does the `## Doc sync` fold do when the template's own rule is followed (the summary
  is already inside the drafted `final-status.md`) AND a `doc-sync.md` exists with different bytes?
  Expected: leg (i) of F-7 — exactly ONE `## Doc sync` section, carrying the DRAFT's bytes.
- [ ] E-6 Does `maint-pr --path` still refuse a declared path that is NOT dirty
  (`declared-but-not-dirty`)? Expected: refused by name — the two-way arm survives the `--path`
  wiring.
- [ ] E-7 What happens when `--path` names a path OUTSIDE the machine surface? Expected: refused by
  name (the closed-world check is not weakened by honouring the flag).
- [ ] E-8 Is the `CONSUMED: ` / `DOC SYNC FOLDED: ` receipt printed on stdout as well as reachable in
  the harness output? Expected: yes — a receipt only on stderr is a finding (the tester reads the
  captured output).
