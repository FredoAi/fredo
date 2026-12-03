# Fixture AC5 negative — a docs-touching N/A with no copy contract (#3304)

Expected reading: exit 1, naming the missing copy-contract half. The plan's file list names a
PRODUCT doc (`docs/CLI_GUIDE.md`, outside `docs/agentic-pipeline/`), so the N/A owes a copy
contract (REQ-7).

## Software Architect

Files owned: `docs/CLI_GUIDE.md`

## UI/UX Expert

N/A
**N/A reason:** the change is a wording correction in a help page with no new surface.

## QA Expert

| REQ | Test case | Expected | Edge cases |
|-----|-----------|----------|------------|
| AC5 | fixture row only | n/a | n/a |
