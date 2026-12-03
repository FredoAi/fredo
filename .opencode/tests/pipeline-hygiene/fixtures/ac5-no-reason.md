# Fixture AC5 negative — an N/A with no reason on a NON-UI plan (#3304)

Expected reading: exit 1. Every N/A states its reason, UI-touching or not (REQ-6). No
`apps/ui/` path appears, so REQ-1 cannot be the reason for the refusal.

## Software Architect

Files owned: `.opencode/scripts/check-ui-surface-declared.ps1`

## UI/UX Expert

N/A

## QA Expert

| REQ | Test case | Expected | Edge cases |
|-----|-----------|----------|------------|
| AC5 | fixture row only | n/a | n/a |
