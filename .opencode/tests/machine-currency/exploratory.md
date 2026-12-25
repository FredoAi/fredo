# Machine currency (root/trunk) exploratory probes

Unscripted edge/failure probes for the currency precondition and the teardown. A confirmed finding
promotes into `functional.md` as a new `F-` row.

---

- [ ] E-1 What does the guard read when `origin/main` does not resolve at all in the local clone
  (no remote-tracking ref)? Expected: `Unmeasured` → refuse naming the read — never read as current.
- [ ] E-2 What happens when the behind COUNT is `0` but the shas still differ (a force-push rewrite)?
  Expected: the arms are discriminated by the `ahead`/`behind` pair, and a world that is neither
  ahead nor behind but not equal is read as `Diverged` → proceeds (never refused as behind).
- [ ] E-3 What does the guard do when the root is a detached HEAD at a commit that IS the trunk tip?
  Expected: `Current` (behind = 0, ahead = 0) → proceeds.
- [ ] E-4 Does a refused guarded action leave the record clean (no half-written artifact, no
  `phase.started` entry)? Expected: refusal only — the action's own writes never start.
- [ ] E-5 Does the refusal text's remedy clause name a command the addressed role can actually run
  (the orchestrator holds `git fetch*` and `git checkout*`)? Expected: yes; a remedy naming a denied
  verb is a finding.
- [ ] E-6 Does the A2A/planning path change for a `transition` refused by the guard on the
  `planning` leg (an unposted `triage-plan.md` draft left behind)? Expected: the draft is kept, not
  consumed, so the round can re-run after the root is aligned.
- [ ] E-7 What is the guard's behaviour when the root is behind by a very large count (e.g. 500)?
  Expected: the count is reported as data, no truncation, no arithmetic bound.
- [ ] E-8 Does the teardown's read-back step run when the close REFUSED (R-2a)? Expected: the
  teardown stops on the refusal; the root is left where it is and the blocker is reported — a silent
  checkout after a refused close is a finding.
