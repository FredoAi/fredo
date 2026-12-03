# Fixture AC5 pass arm — a docs-touching N/A WITH a complete copy contract (#3304)

Expected reading: exit 0 and `RESULT: CLEAN`. One `true` claim and one `false` claim, each
naming the QA row that checks it.

## Software Architect

Files owned: `docs/CLI_GUIDE.md`

## UI/UX Expert

N/A
**N/A reason:** the change is a wording correction in a help page with no new surface.
**Copy contract:**
- true: `fredo emit` injects one mock event per invocation | row: F-24
- false: `fredo emit` writes a telemetry span | row: F-25

## QA Expert

| REQ | Test case | Expected | Edge cases |
|-----|-----------|----------|------------|
| AC5 | fixture row only | n/a | n/a |
