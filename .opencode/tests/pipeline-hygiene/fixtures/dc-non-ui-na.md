# Fixture #3308 AC4 negative — a NON-UI plan pays NOTHING (ST-4 CLEAN)

Expected reading: exit 0 and `RESULT: CLEAN`. No `apps/ui/` path appears in the file list and the
`## UI/UX Expert` section is an `N/A` WITH a reason, so the ST-4 rule does NOT apply: NO
`**Design choices:**` line is required. This is AC4's non-UI negative case — the per-task design
cost is NOT applied where there is nothing to design. Contrast with `dc-pinned-no-choices.md`
(a UI plan, exit 1): the SAME gate reads 0 here and 1 there, so the requirement is provably GATED
on the UI declaration rather than mandated unconditionally.

## Software Architect

Files owned: `.opencode/scripts/check-ui-surface-declared.ps1`

## UI/UX Expert

N/A
**N/A reason:** a pipeline-prose slice edits no user-visible surface, so there is nothing for a design direction or its derived choices to describe.

## QA Expert

| REQ | Test case | Expected | Edge cases |
|-----|-----------|----------|------------|
| AC4 | fixture row only | n/a | n/a |
