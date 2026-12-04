# Fixture AC3/AC4 — one pinned direction, a valid `**Design choices:**` line, and a qualifying [pin] row (#3304, updated by #3308/ST-4)

Expected reading: exit 0 and `RESULT: CLEAN`.

ST-4 (#3308) UPDATE: a PINNED section must also carry ONE valid `**Design choices:**` line with the
three exact labels (`spacing/radius:`, `typography:`, `motion-or-state:`). This fixture's verdict
stays CLEAN, so it MUST carry the line (a pinned CLEAN fixture without it would flip to exit 1 and
falsify F-27/F-28's CLEAN reading). See `dc-pinned-with-choices.md` (same shape, the ST-4 pass arm).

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
