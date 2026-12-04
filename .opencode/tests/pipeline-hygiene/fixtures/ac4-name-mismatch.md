# Fixture AC4 negative — a [pin] row that names a DIFFERENT direction (#3304; ST-4 line added by #3308)

Expected reading: exit 1. The row carries `[pin]` and `fails if:` but does not contain the
pinned direction name `Copper Grid`; renaming a direction in one carrier must redden the pin
(the carrier-drift control). (ST-4: a valid `**Design choices:**` line is added so the name
mismatch stays the ONLY problem — a pinned section without it would add a second refusal.)

## Software Architect

Files owned: `apps/ui/src/applications/settings-app/components/SettingsSurface.tsx`

## UI/UX Expert

### Design Assets

**Design direction:** Copper Grid | derived from: research/49-pipeline-ui-ux-changes.md section D
**Design choices:** spacing/radius: gap 6, radius xl | typography: serif headings via fonts.heading | motion-or-state: 0.4s fade-in entrance

## QA Expert

| REQ | Test case | Expected | Edge cases |
|-----|-----------|----------|------------|
| AC4 | [pin] Amber Frame baseline | the pane draws the amber frame on first paint | fails if: the frame is absent on first paint |
