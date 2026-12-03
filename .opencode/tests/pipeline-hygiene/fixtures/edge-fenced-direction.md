# Fixture edge — a record written INSIDE a fenced block must NOT count (#3304)

Expected reading: exit 1. The section is pinned (`### Design Assets` is skipped as a heading; its
first content line is the prose below) but its only `**Design direction:**` line sits inside a
fence, so it is an EXAMPLE, not a record: the direction count is ZERO (C1/C2 `strip`).

## Software Architect

Files owned: `apps/ui/src/applications/settings-app/components/SettingsSurface.tsx`

## UI/UX Expert

### Design Assets

```
**Design direction:** Quiet Ledger | derived from: research/49-pipeline-ui-ux-changes.md section B
```

A single settings surface with no new widget.

## QA Expert

| REQ | Test case | Expected | Edge cases |
|-----|-----------|----------|------------|
| AC3 | fixture row only | n/a | n/a |
