# Concurrency-policy exploratory probes

Unscripted probes for the tester. A confirmed finding promotes into `functional.md` as a
new `F-` row. **Verification policy: `static`** - every probe below is a file read, a diff
or a harness reading; none needs the app.

- [ ] E-1 **Read `HOME` as a reader who never saw the scratch file.** Without opening
  `.opencode/tmp/queue-lanes.md`, can you state: how many lanes, of which kind; how many
  concurrent orchestrators, and why not more; whether the answer is a decision or an
  accident? If any of the three answers needs the scratch file, the policy did not survive
  its deletion - record which fact is missing.

- [ ] E-2 **The retired-trial mention's neighbourhood.** Read the paragraph around the
  "three lanes" hit in `HOME`. Does it read as history ("tried and retired") or could a
  hurried reader take it as the current topology? A sentence that names three lanes without
  a retirement verb is a finding (F-10), even if F-2's keywords are present.

- [ ] E-3 **Does the pointer stay a pointer?** Read `POINTER`'s pointer sentence with its
  neighbours. Does it only send the reader to `HOME`, or does it re-state the topology (a
  second home in prose that the 160-character predicate cannot see when the wording
  differs)? Quote the sentence.

- [ ] E-4 **Is the policy re-decidable?** Search `HOME` for the provenance date and read
  its sentence. A later reader should be able to see WHO decided, WHEN and AT WHAT OPERATING
  POINT. A date in a document header or a changelog line is not provenance at the operating
  point - quote where it sits.

- [ ] E-5 **The new paragraph beside the old one.** Read the appended SEC 11 paragraph of
  `docs/agentic-pipeline/reference/orchestrator-guidance.md` beside the pre-existing SEC 11
  paragraph (base lines 661-667) immediately above it. Do they AGREE? The old note already
  says "a dropped report - not a contended lock - is the failure mode the second overlap
  actually produced" and names the root lease; the new paragraph must say the same thing, not
  a different operating point. A contradiction between two neighbouring paragraphs is a
  finding even when every substring row is green.

- [ ] E-6 **Near-duplicates by eye.** The 160-character predicate catches verbatim windows
  only. Read the new SEC 11 paragraph beside `docs/agentic-pipeline/playbooks/orchestrator.md`
  (its G-506 root-lease entry) and the old SEC 11 note: is any sentence carried in two
  committed homes in different words? A re-wording of the same rule in two committed docs is
  a second home in spirit - record it as a finding.

- [ ] E-7 **The scratch file's other premises.** `queue-lanes.md` also carries lane
  assignments and queue ordering (lines 24-68) that this spec deliberately does NOT commit
  (the policy only). If `HOME` carried a queue or an issue list, that is scope creep - a
  finding to record, not a pass.
