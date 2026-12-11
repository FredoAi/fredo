# Playbook trim exploratory probes

Unscripted probes for the tester. A confirmed finding promotes into `functional.md` as a
new `F-` row. **Verification policy: `static`** - every probe below is a file, diff or
harness reading; none needs the app.

- [ ] E-1 **The verbatim-move trap, probed by hand.** Take the largest block the trim
  moved out of `orchestrator.md` and diff its 160-character WINDOW TEXT against
  `research/spikes/3406-playbook-trim/baseline.txt`. Is the window text present in the
  baseline? If yes, which peer file does that baseline line name? Then ask: does that
  peer also still carry the text? If the peer is one of our three, the block must have
  been removed from BOTH; if the peer is not ours, the reference copy must be REWORDED or
  the block dropped from ours. A verbatim move of a shared block is a `new=1` red at test
  time even though no rule was duplicated on purpose.

- [ ] E-2 **A reference file that is a copy.** Read each new
  `docs/agentic-pipeline/reference/<role>-guidance.md` for a paragraph that reads like a
  near-copy of a playbook paragraph. Near-copies below 160 chars never redden the
  predicate - but they are the same rule twice for a reader, which is what AC-3's "one
  home" is about. Does the inventory's `rule key` column name that rule exactly once?

- [ ] E-3 **The census baseline's provenance.** Open
  `research/spikes/3406-playbook-trim/inventory.md` at the three new `BEGIN HEADINGS` /
  `BEGIN IDS` blocks. Count the headings listed for `orchestrator.md`. Then count the
  `^##`/`^###` headings in the shipped `orchestrator.md`. Equal sets means the baseline
  is a subset or a copy of the post-trim file - ask which tree the block was taken in and
  whether the answer is recorded (G-443). A baseline generated after the trim can never
  redden.

- [ ] E-4 **The note's neighbourhood.** Read `references.md` from the
  `## Known Failure Modes` heading to the first `### G-` record. Is the HM-1 note the
  only thing in that gap? Does any record body now begin with the note's text? Does the
  last record in the section still end where it ended before (`git diff` the file and
  look for a `-` line)?

- [ ] E-5 **A stale citation elsewhere.** The note records two historical addresses.
  Search the WHOLE store for the other `playbooks/<file>.md:<line>` citations (there are
  many in the batch notes) and ask whether the trim invalidated any of them - the note
  covers exactly two. A third address that the trim invalidated is a finding for the
  spec's owner, not something the note was scoped to fix, but it should be recorded.
  Use a whole-file read or search; a `references-query -Grep` walks only `### G-`
  records and reports a false zero over `##` batch notes by construction.

- [ ] E-6 **Byte headroom after the trim.** For each of the three trimmed files, report
  `40000 - <measured bytes>`. A file landing within a handful of bytes of its ceiling
  means the very next curation pass re-opens this guard; say so in the verdict rather
  than treating it as a pass with no note.

- [ ] E-7 **The re-cut's own diff shape.** `git show --stat <re-cut commit>` should
  touch ONLY `check-playbook-ceilings.ps1` and `test-scripts.ps1` (the table, the stamp,
  the two extended pins). Anything else in that commit means the trim and the re-cut were
  mixed, and AC-1's two-commit shape (G-606) is broken even though both readings pass.
