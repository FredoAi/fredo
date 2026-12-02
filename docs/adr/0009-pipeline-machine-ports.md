# ADR-9: Structural DDD For The Pipeline Machine

- **Status:** Accepted (Spec #3200, slice 1 of the DDD programme)

## Context

The pipeline machine is reached through one stable entry point — `.opencode/scripts/pipeline-state.rs`,
invoked as a `rust-script` — and at the time of this decision that entry point was a single
compilation unit that contained the pipeline's phase model AND every outward dependency it had: the
`gh` CLI, git, the filesystem and the wall clock. (Slice #3202 later restates it as a cargo crate of
modules under `.opencode/scripts/pipeline/` behind that unchanged entry point; the shape this record
fixes is what made that move a relocation rather than a redesign.) Two
of those dependencies were chosen by a boolean evaluated inside the call itself — `fn run_gh` and
`fn run_cmd` each began `if mock_mode() { ... }`. The consequence was that "which world am I in" was
not a decision the program made once; it was re-made at every external call, and a phase decision
could reach an undeclared `gh` call without any seam noticing. The mock was therefore not an
alternative implementation but a branch, and the branch count grew with every new call site. A
second, smaller consequence: `project_root()` spawned `git rev-parse --show-toplevel` on every one of
its call sites, because there was no place for the answer to live.

This record fixes only the SHAPE of the answer. The physical restructuring is deliberately a later
slice (#3202), so that this slice's green harness run is attributable to the seam alone.

## Decision

**Structural DDD only** — folders and ports, no ceremony.

- **Bounded contexts are named after business domains**, not technical layers: the pipeline machine
  (phases, transitions, guards, verdicts, rounds, evidence) is one; the telemetry store is another. A
  folder name answers "what business is this?", never "what framework lives here?".
- **A port at every outward seam.** GitHub, git, the filesystem and the clock each get a trait. Code
  that decides a phase talks to the trait; it cannot reach `gh` or `git` because no such call is
  expressible from where it stands.
- **Physical separation so a dependency is IMPOSSIBLE rather than discouraged.** A structure where
  the wrong import fails to compile is worth more than a convention a refactor can quietly break.
  That is the whole reason for a later crate: not tidiness, but making the bad edge unrepresentable.
- **The minimal folder change.** One new directory for the pipeline machine; one new crate for
  telemetry; the 33 other scripts under `.opencode/scripts/` do not move; `applications/` is not
  restructured; `apps/ui/` is untouched. A programme whose first act is a large reorganisation spends
  its budget on churn and cannot attribute a regression.

**Explicitly rejected programme-wide, restated so no later slice reintroduces them:** repositories,
aggregate-invariant ceremony, domain events, value-object wrapping of primitives, and any markdown
glossary.

## Consequences

- A phase decision cannot reach an undeclared `gh` call: the call is not reachable except through the
  port, so the set of external effects is the trait's method list — readable in one place.
- The mock becomes one implementation of the ports, so the offline harness and the real machine run
  the SAME phase logic and differ only in adapters. Parity stops being a property anyone maintains by
  hand.
- The repo root is resolved once per process instead of once per call site.
- Cost: an indirection at every external call, and a lint-visible question ("which port?") where
  there used to be a bare function call. Accepted: this is developer tooling whose correctness
  matters more than its call-site brevity.
- Cost: the programme is four slices, not one. Accepted deliberately — each slice must produce its
  own green harness run, or a regression cannot be attributed to a seam, a move, a dispatcher change
  or a set of file moves.

## Rejected alternatives

- **A rewrite from scratch.** Rejected: the phase model encodes a year of hard-won incident fixes
  (root leases, serving currency, verdict rounds, worktree identity); a rewrite re-earns every one of
  those bugs with no oracle. The existing harness is the asset — a rewrite discards its accumulated
  assertions rather than inheriting them.
- **Full DDD tactical patterns.** Rejected: repositories, aggregates, domain events and value objects
  would add a vocabulary layer with no carrier in behaviour. The machine is a state machine over
  labels and comments, not a domain with invariants to protect; the ceremony would produce more code
  paths and fewer bugs by no measure, and a reviewer would have to learn a taxonomy to read a phase
  transition.
- **A markdown glossary as the deliverable.** Rejected, on the repository's own precedent:
  [`docs/adr/0005-object-first-vocabulary.md`](0005-object-first-vocabulary.md) records the last
  attempt. It defined a normative glossary of object nouns, with a forbidden-synonym table, in a
  document — and the document outlived its subject. The glossary's vocabulary had no carrier in the
  code, so it described intent rather than constraining what could be built, and when the code it
  described was deleted (#3151) the glossary went with it, leaving nothing but a superseded record. A
  vocabulary without a carrier in the code dies with the code. What survives instead is a port: a
  name the compiler enforces.
- **A big-bang workspace split.** Rejected: moving the machine into a crate, splitting `run_action`
  and restructuring the tree while also introducing the ports would make one green harness run
  attributable to nothing. Sequenced as four slices (#3200, #3202, #3202b, #3201) so each has a
  single cause for its evidence.

## Amendment

Slice 1 (#3200) introduces the four ports and routes every existing call through them, with **no
file moves**. [`docs/adr/0005-object-first-vocabulary.md`](0005-object-first-vocabulary.md) remains
superseded; this record does not revive a glossary — it replaces the glossary's stated function (a
shared vocabulary) with a mechanism that fails to compile when the vocabulary is violated.
