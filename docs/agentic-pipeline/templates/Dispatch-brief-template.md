# Dispatch Brief Template

> Written by the **Orchestrator** to `.opencode/tmp/<issue>/<role>-brief.md` and named — not inlined — by the
> dispatch (G-518: a dispatch is a POINTER, not a PAYLOAD). This template is the brief's CONTENT shape; the
> role's playbook stays the authority for its duties.
>
> **Why a template and not another playbook paragraph:** a rule the Orchestrator reads in its playbook and does
> not restate has to survive being re-derived at the moment it composes a brief, and that is exactly where this
> pipeline's errors are made. The brief is the artifact the executing agent acts on, so a rule that must be
> executed belongs in the artifact, not one level up.

---

## 0. Header — the facts a brief cannot omit

- **Issue**, **branch / worktree**, and the **plan source** (the POSTED `## Triage Plan`, or the plan text pasted
  if the executor cannot read the comment — never a consumed draft).
- **For a UI capsule, the plan's design records** — the pinned `**Design direction:** <name> | derived from:
  <artefact>` line AND its `**Design choices:** spacing/radius: <v> | typography: <v> | motion-or-state: <v>`
  line — NAMED in the brief. The brief POINTS at the plan (G-518), so the implementer reads the direction and
  its three derived choices from the dispatch artefact, never from a capsule mention alone.
- **What you own** and **what you must NOT touch**, by FILE (G-493/G-207: never by sub-task id alone).
- **Root lease** state beside the branch fact (G-519), in one of the two literal forms.
- The timeline draft's **exact author-footer line** (G-223).
- The grant's **scope and exact command string**, and the **one probe** to take before treating it as unavailable: a resource-pattern rule for a tool the session already has takes effect on the agent's next attempt with no restart, so a refusal is a scope or spelling fault — while a **tool** the session never had needs a fresh session, not a restart (G-001).

## 1. The claim-and-re-derive rule — EVERY brief, EVERY role

> **Re-derive from the artifact before you assert anything about it.** A fact about the tree, a document, a
> branch, a config, a count or a prior round is a claim about an artifact, and a claim about an artifact is
> settled only by opening it — not by remembering it, not by reading a neighbouring summary, and not by
> inference from what the last round said.

This is the single most repeated error this pipeline commits, so it is stated in the brief rather than left to
the executor's discipline. It binds in four shapes, all observed:

- **A cited record.** Before an id is used to justify a scope, a role boundary or a verification step, open the
  record and quote or paraphrase its OWN heading (G-536). A real id carrying a plausible neighbouring rule is
  the dangerous form: the id, each noun and the rule are each true and the joint sentence is false.
- **A document compared against a tree.** Name the tree the document was read FROM. A comparison whose two
  operands came from different trees (a doc on the branch, a code path on the trunk) produces a finding that is
  true of no single tree.
- **A mandatory action.** Before brief, assert or sequence an action as mandatory, confirm the state that makes
  it necessary — read the phase, the tip, the lease, the label. A "mandatory restart" that was not reproduced is
  an instruction that costs a round.
- **A number.** A story-point total, a count, a capacity, a test tally is re-read from the artifact that carries
  it, never transcribed from an earlier pass and never re-estimated. A number that changed without a source is
  indistinguishable from a fabricated one, and it will be acted on.

If you cannot open the referent, write the claim **without** the citation and mark it unverified. A bare
assertion is a claim a reader can check; a mis-cited one is a claim a reader will trust.

## 2. Verification the executor owes

- **The command, and its exit status** — spelled exactly as the role's allowlist matches it, root-relative from
  the repo root (a grant matches the command STRING, never a file).
- **The reading's POPULATION** when the claim is cross-cutting (G-524): the assertion at the invariant's scope
  with its executed count, never a narrower run whose green is a true statement about the scope the executor
  happened to touch.
- **The mutation that must redden each new pin** (G-520), or the explicit statement that the pin is a
  green-green control.
- **What was NOT run, and why** — a named gap, never a silent one. An unrun test is withdrawn, not committed
  (G-531).

## 3. Substitution and disclosure

- A substitution for a planned method is disclosed where the row is scored, with what it cannot mask (G-316).
- A failed drive is localised to a LAYER before it is reported as a product finding (G-527).
- A named blocker carries its probe, its predicate in the product's own contract terms, and the record's earlier
  readings on the same environment (G-535).

## 4. Return

- The final report, ending with `## Issues & tool-access gaps` (common-rules).
- The report names the artifact and the observation; a report that says only what landed hides the gap.

---

*Authored by Curator*
