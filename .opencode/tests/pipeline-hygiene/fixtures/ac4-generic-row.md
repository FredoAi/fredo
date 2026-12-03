# Fixture AC4 negative — a pin whose QA row is generic (#3304)

Expected reading: exit 1. The row has no `[pin]` marker and no `fails if:`, so a Chakra
default would satisfy it; it must not qualify.

## Software Architect

Files owned: `apps/ui/src/applications/settings-app/components/SettingsSurface.tsx`

## UI/UX Expert

### Design Assets

**Design direction:** Copper Grid | derived from: research/49-pipeline-ui-ux-changes.md section D

## QA Expert

| REQ | Test case | Expected | Edge cases |
|-----|-----------|----------|------------|
| AC4 | the settings pane looks consistent | matches the theme | n/a |
