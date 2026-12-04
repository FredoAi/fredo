# Fixture AC3 negative — two pinned directions (#3304; ST-4 line added by #3308)

Expected reading: exit 1, with BOTH direction lines printed (a defect report, not a warning).
The QA row matches the first direction, so the two-direction conflict is the only problem.
(ST-4: a valid `**Design choices:**` line is added so the two-direction conflict stays the ONLY
problem — a pinned section without it would add a second refusal.)

## Software Architect

Files owned: `apps/ui/src/applications/settings-app/components/SettingsSurface.tsx`

## UI/UX Expert

### Design Assets

**Design direction:** Quiet Ledger | derived from: research/49-pipeline-ui-ux-changes.md section B
**Design direction:** Amber Frame | derived from: research/49-pipeline-ui-ux-changes.md section G
**Design choices:** spacing/radius: gap 6, radius xl | typography: serif headings via fonts.heading | motion-or-state: 0.4s fade-in entrance

## QA Expert

| REQ | Test case | Expected | Edge cases |
|-----|-----------|----------|------------|
| AC3 | [pin] Quiet Ledger rule under each settings section header | the settings pane draws a 1px ledger rule in the accent token | fails if: the pane renders the default Chakra divider colour and no rule |
