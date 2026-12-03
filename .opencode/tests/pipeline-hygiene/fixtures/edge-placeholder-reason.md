# Fixture edge — the template's own `<...>` placeholder fails closed (#3304)

Expected reading: exit 1. The reason value is an unfilled placeholder, which C1's validity
rule rejects as ABSENT — so the seeded template can never pass itself.

## Software Architect

Files owned: `.opencode/scripts/check-ui-surface-declared.ps1`

## UI/UX Expert

N/A
**N/A reason:** <one sentence naming the property that makes the work non-visual>

## QA Expert

| REQ | Test case | Expected | Edge cases |
|-----|-----------|----------|------------|
| AC5 | fixture row only | n/a | n/a |
