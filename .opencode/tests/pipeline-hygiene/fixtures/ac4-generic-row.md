# Fixture AC4 negative — a pin whose QA row is generic (#3304; ST-4 line added by #3308)

Expected reading: exit 1. The row has no `[pin]` marker and no `fails if:`, so a Chakra
default would satisfy it; it must not qualify. (ST-4: a valid `**Design choices:**` line is added
so the generic row stays the ONLY problem — a pinned section without it would add a second refusal
and blur this fixture's single-cause reading.)

## Software Architect

Files owned: `apps/ui/src/applications/settings-app/components/SettingsSurface.tsx`

## UI/UX Expert

### Design Assets

**Design direction:** Copper Grid | derived from: research/49-pipeline-ui-ux-changes.md section D
**Design choices:** spacing/radius: gap 6, radius xl | typography: serif headings via fonts.heading | motion-or-state: 0.4s fade-in entrance

## QA Expert

| REQ | Test case | Expected | Edge cases |
|-----|-----------|----------|------------|
| AC4 | the settings pane looks consistent | matches the theme | n/a |
