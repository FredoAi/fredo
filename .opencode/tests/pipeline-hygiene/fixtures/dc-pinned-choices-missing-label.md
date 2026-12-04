# Fixture #3308 malformed arm — a `**Design choices:**` line MISSING one label (ST-4 REFUSED)

Expected reading: exit 1. The plan IS pinned (valid `**Design direction:**` + a qualifying `[pin]`
row) and DOES carry a `**Design choices:**` line, but the line omits the `motion-or-state:` label.
The ST-4 rule requires all three exact labels (`spacing/radius:`, `typography:`,
`motion-or-state:`), so a two-label line is a partial record and is refused. This is the arm that
proves the rule counts LABELS rather than merely testing for the marker token: a check satisfied by
the marker alone would read this fixture exit 0.

## Software Architect

Files owned: `apps/ui/src/applications/settings-app/components/SettingsSurface.tsx`

## UI/UX Expert

### Design Assets

**Design direction:** Quiet Ledger | derived from: research/49-pipeline-ui-ux-changes.md section B
**Design choices:** spacing/radius: gap 6, radius xl | typography: serif headings via fonts.heading

## QA Expert

| REQ | Test case | Expected | Edge cases |
|-----|-----------|----------|------------|
| AC3 | [pin] Quiet Ledger rule under each settings section header | the settings pane draws a 1px ledger rule in the accent token | fails if: the pane renders the default Chakra divider colour and no rule |
