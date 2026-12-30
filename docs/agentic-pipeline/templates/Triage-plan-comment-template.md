# Triage Plan Comment Template — POINTER

> **This file is a POINTER, not a template.** The `## Triage Plan` comment the machine posts is
> assembled from [`triage-plan-template.md`](triage-plan-template.md) — that file is the ONE
> declaration of the plan's shape: the `##` section order, the `## Software Architect` subsection
> order (which opens with the Triage Census), and both number markers (the triage band on the
> triage marker, the recorded spec total on the canonical size line of the staffing section).
>
> This file used to carry a SECOND copy of that shape, and it was stale beyond the order: it
> declared its own section list, its own QA-plan table and a PO sign-off checkbox — none of which
> the machine assembles — and it spoke of a `Decision` comment prefix that has been retired. A file
> that no longer describes a real artifact cannot drift from it, so it is a pointer.

**How a plan is actually produced (unchanged):**

- At the `planning → implementation` transition the **machine** assembles
  `.opencode/tmp/<issue>/triage-plan.md` from the A2A working file
  (`.opencode/tmp/<issue>/triage.md`), replacing the template's `##` sections with the authored
  ones; `update-plan` remains available for an edge/repair edit.
- The `planning → implementation` transition posts that draft as `## Triage Plan` on the feature
  issue and consumes the draft (it is never re-posted).
- The posted comment is the durable record for the **size reader**, which reads **it**; the
  planning-exit census and the planning-exit guard read the A2A working file
  `.opencode/tmp/<issue>/triage.md`, not this directory.

The section content, the Triage Census rule, the cap check and the calibration duty ("record BOTH
totals, each under its own marker, never one restated in the other's place") are documented once, in
[triage-plan-template.md](triage-plan-template.md) and in the
[Software Architect playbook](../playbooks/software-architect.md).

*Authored by Orchestrator*
