# Fixture #3308 pass arm — a PINNED plan WITH a valid `**Design choices:**` line (ST-4 CLEAN)

Expected reading: exit 0 and `RESULT: CLEAN`. The section is PINNED (one valid
`**Design direction:**` line), it carries exactly ONE valid `**Design choices:**` line with the
three exact labels (`spacing/radius:`, `typography:`, `motion-or-state:`), and it carries a
qualifying `[pin]` QA row. Under the ST-4 rule this is the AC1 pass arm: the direction AND its
three derived choices are BOTH on the posted plan, so an independent reader can state them.

## Software Architect

Files owned: `apps/ui/src/applications/settings-app/components/SettingsSurface.tsx`

## UI/UX Expert

### Design Assets

**Design direction:** Quiet Ledger | derived from: research/49-pipeline-ui-ux-changes.md section B
**Design choices:** spacing/radius: gap 6, radius xl | typography: serif headings via fonts.heading | motion-or-state: 0.4s fade-in entrance

## QA Expert

| REQ | Test case | Expected | Edge cases |
|-----|-----------|----------|------------|
| AC3 | [pin] Quiet Ledger rule under each settings section header | the settings pane draws a 1px ledger rule in the accent token | fails if: the pane renders the default Chakra divider colour and no rule |
