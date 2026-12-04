# Fixture edge — an override beside design assets is a contradiction (#3304; ST-4 line added by #3308)

Expected reading: exit 1, naming BOTH facts (REQ-8): the section carries design assets AND an
override. The direction and the QA row are valid, so the contradiction is the only problem —
one surface, one answer. (ST-4: a valid `**Design choices:**` line is added so the contradiction
stays the ONLY problem — a pinned section without it would add a second refusal.)

## Software Architect

Files owned: `apps/ui/src/applications/settings-app/components/SettingsSurface.tsx`

## UI/UX Expert

### Design Assets

**Design direction:** Quiet Ledger | derived from: research/49-pipeline-ui-ux-changes.md section B
**Design choices:** spacing/radius: gap 6, radius xl | typography: serif headings via fonts.heading | motion-or-state: 0.4s fade-in entrance
**Design override:** apps/ui/src/applications/settings-app/components/SettingsSurface.tsx | why: the only edit is a prop rename with no new rendered state.

## QA Expert

| REQ | Test case | Expected | Edge cases |
|-----|-----------|----------|------------|
| AC4 | [pin] Quiet Ledger rule under each settings section header | the settings pane draws a 1px ledger rule in the accent token | fails if: the pane renders the default Chakra divider colour and no rule |
