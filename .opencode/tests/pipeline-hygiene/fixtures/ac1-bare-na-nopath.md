# Fixture AC1 control — a bare N/A with NO apps/ui path (#3304)

Expected reading: exit 1 (an N/A must state its reason), and the refusal text does NOT
contain `apps/ui/`. This is the control that proves the path is what makes the OTHER
fixture's refusal name a path.

## Software Architect

Files owned: `.opencode/scripts/check-ui-surface-declared.ps1`

## UI/UX Expert

N/A

## QA Expert

| REQ | Test case | Expected | Edge cases |
|-----|-----------|----------|------------|
| AC1 | fixture row only | n/a | n/a |
