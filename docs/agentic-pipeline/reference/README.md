# Reference hub

Expansion material for `docs/agentic-pipeline/playbooks/`. **Read on demand, never at
wake:** a playbook carries the imperative and its falsifiable test; the worked case,
the case-law and the multi-face expansion live here, and a reader who needs one of
those opens one file, not the whole directory.

## The rule this directory exists for

A rule has exactly ONE home. An imperative and its falsifiable test stay in the
playbook (compacted, never weakened); its worked example, its case-law and its
expanded faces move here or are dropped because the store already carries them.
Neither is ever copied into `docs/agentic-pipeline/playbooks/references.md`, and no
block of 160 characters or more may appear in two of these files - the committed
predicate `.opencode/scripts/check-playbook-duplication.ps1` fails the harness when
it does.

## Contents

| File | Source playbook | What it holds | When to read it |
|---|---|---|---|
| `software-architect-guidance.md` | `playbooks/software-architect.md` | Worked plan-authoring cases: the sizing census, the EARS/REQ-id expansions, the decomposition and Fix-Plan shapes the playbook states compactly | Authoring or re-cutting a plan section and unsure how a rule was applied in a past round |
| `developer-guidance.md` | `playbooks/developer.md` | Worked implementation cases: worktree and build-hygiene recipes, receipt shapes, and the guardrail expansions the playbook names by id only | Taking a receipt, reproducing a gate condition, or deciding which tree a reading belongs to |
| `auditor-guidance.md` | `playbooks/auditor.md` | The verdict procedure's expanded faces: evidence-bundle reads, the permission-change audit, and the completeness checks stated compactly in the playbook | Assembling an audit evidence bundle or judging a completeness claim |

## Retrieval order

1. The playbook rule line - the imperative you were sent to follow, with its id and its test.
2. The section of the matching `-guidance.md` this playbook names, for the worked case.
3. The store record for the id: `references-query -Id G-NNN` (one record, verbatim).

Never read the store whole. The one command spelling lives here and in
`.opencode/skills/references-query/SKILL.md`; every playbook points at the route
rather than repeating the invocation.

```
powershell -NoProfile -File .opencode/scripts/references-query.ps1 -Id G-520
```

## Not a second home for the store

A `-Id` read is the third step, never a copy. If a sentence here restates a store
record, the store remains the rule's home and this file's sentence is a pointer that
must name the id - a paraphrase with no id is a second home the duplication
predicate cannot see, and a reviewer will return it.
