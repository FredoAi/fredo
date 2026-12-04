# Fixture #3308 malformed arm — a `**Design choices:**` line of unfilled `<...>` placeholders (ST-4 REFUSED)

Expected reading: exit 1. The plan IS pinned (valid `**Design direction:**` + a qualifying `[pin]`
row) and the `**Design choices:**` line carries the three exact labels, but each value is an
unfilled template placeholder (`<value>`), which C1's value-validity rule rejects as ABSENT — the
same rule that makes `edge-placeholder-reason.md` fail closed. A seeded template must not be able
to pass the gate by carrying its own placeholders.

REQUIRES EXECUTION (G-538): this fixture's refusal depends on ST-4 validating the SEMANTIC value
of each label (reusing the `Test-Value` placeholder rule), not only counting the three labels. If
ST-4 counts labels alone, this fixture reads exit 0 — that reading IS the finding, and the ST-4
control that catches it is the value-validity assertion, not this row's prose.

## Software Architect

Files owned: `apps/ui/src/applications/settings-app/components/SettingsSurface.tsx`

## UI/UX Expert

### Design Assets

**Design direction:** Quiet Ledger | derived from: research/49-pipeline-ui-ux-changes.md section B
**Design choices:** spacing/radius: <value> | typography: <value> | motion-or-state: <value>

## QA Expert

| REQ | Test case | Expected | Edge cases |
|-----|-----------|----------|------------|
| AC3 | [pin] Quiet Ledger rule under each settings section header | the settings pane draws a 1px ledger rule in the accent token | fails if: the pane renders the default Chakra divider colour and no rule |
