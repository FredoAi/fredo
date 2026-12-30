# spike-profile — Exploratory

> Unscripted probes for the spike run profile (#3541, slice B). A confirmed finding **promotes** to
> `functional.md` as a new `F-` case (keep the origin note). Nothing here is a required PASS; record
> what you observed and the command or quoted lines that produced it.
>
> Scratch copies go under `.opencode/tmp/3541/probe/` (gitignored, tester-writable). Never edit a
> committed document or a committed pin to probe it.
>
> **Note on fixtures.** The machine's own verbs for the spike profile can only be driven safely in
> the harness mock world (`FREDO_MOCK_GH=1`, set by `test-scripts.ps1`); a probe that would call a
> writing verb outside it must not be run. Read-only verbs (`--action help`, `--issue 3541` context)
> are safe from the repo root.

## Probe prompts

- [ ] **E-1 — `--spike-type` paired with the explicit default profile.** Try
      `create-issue --profile standard --spike-type ux` in the harness world. Record whether the
      refusal names the pairing rule (spike-type requires the spike profile), and whether the issue
      type stays untouched. A silent accept that records `spikeType` on a standard issue is a
      finding.
- [ ] **E-2 — an artefact whose `Outcome:` disagrees with the recorded run outcome.** With an
      `Outcome: rejected` artefact and `spike-decide --outcome adopt`, record whether the refusal
      names BOTH tokens (the artefact token and the recorded outcome) or only one. Also probe
      `Outcome: adopted` with `spike-decide --outcome reject`.
- [ ] **E-3 — two rows for one claim id.** Plant an artefact whose `## Review` carries a
      `- C-1: pass` row AND a `- C-1: fail — …` row. Record which verdict wins; the fail row must win
      (the gate must not pass because a pass row exists).
- [ ] **E-4 — the two accepted artefact forms.** Try a record at
      `research/spikes/<fixture-id>-<slug>/README.md` (directory form) and one at
      `research/spikes/<fixture-id>-<slug>.md` (file form). Record whether each is accepted, and
      whether one of each (two candidates) is refused naming both candidates.
- [ ] **E-5 — `--follow-up` self-reference.** On an `adopt` fixture, try
      `--follow-up #<the same issue id>`. Record whether a self-reference is accepted (an adopt that
      links only itself links no implementation) or refused.
- [ ] **E-6 — whitespace-only inputs.** Try `--rationale " "`, `--revisit-trigger "	"` and
      `--time-box-reading "  "`. Record whether "blank" treats whitespace-only as blank (each must
      be refused), or whether whitespace passes.
- [ ] **E-7 — profile resolution on a re-created issue record.** With a fixture whose event log
      carries a SECOND `create-issue` event (different profile/spike-type attributes), record which
      event's attributes the context block resolves (the contract says the LAST `create-issue`
      event, mirroring `recorded_phase`).
- [ ] **E-8 — `spike-decide` from an early phase.** Call `spike-decide --outcome inconclusive` on a
      spike-profile fixture still in `backlog`. Record whether a phase precondition is enforced or
      the decision is admitted from any phase; if admitted, note whether the non-build rule still
      holds for later transitions.
- [ ] **E-9 — the `Profile gates:` line order.** Compare the order of the `Profile gates:` line and
      the `profile_gates` JSON array against the `pipeline.json` `profiles.spike.gates` array. Record
      whether the printed order is the config order (not a hard-coded list).
- [ ] **E-10 — the `no-change` refusal text.** Drive an artefact with `Outcome: no-change` through
      the gate. Quote the refusal in full: it must name the PO route (the Product Owner is the only
      route to a fourth run outcome) and offer the re-record as `rejected` — it must NOT translate
      the token silently.
