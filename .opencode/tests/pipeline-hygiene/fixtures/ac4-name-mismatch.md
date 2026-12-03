# Fixture AC4 negative — a [pin] row that names a DIFFERENT direction (#3304)

Expected reading: exit 1. The row carries `[pin]` and `fails if:` but does not contain the
pinned direction name `Copper Grid`; renaming a direction in one carrier must redden the pin
(the carrier-drift control).

## Software Architect

Files owned: `apps/ui/src/applications/settings-app/components/SettingsSurface.tsx`

## UI/UX Expert

### Design Assets

**Design direction:** Copper Grid | derived from: research/49-pipeline-ui-ux-changes.md section D

## QA Expert

| REQ | Test case | Expected | Edge cases |
|-----|-----------|----------|------------|
| AC4 | [pin] Amber Frame baseline | the pane draws the amber frame on first paint | fails if: the frame is absent on first paint |
