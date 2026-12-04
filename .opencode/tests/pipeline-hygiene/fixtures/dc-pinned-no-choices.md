# Fixture #3308 discriminating arm — a PINNED plan WITHOUT `**Design choices:**` (ST-4 REFUSED)

Expected reading: exit 1, and the refusal NAMES the missing `**Design choices:**` marker. The
section is a valid pin (one `**Design direction:**` line + a qualifying `[pin]` QA row) but carries
NO `**Design choices:**` line, so the ST-4 rule refuses it. This is the AC1 DEFECT reading: the
direction exists but its three derived choices never reached the implementer — the exact
"thin capsule" failure #3308 exists to stop. Contrast with `dc-pinned-with-choices.md` (exit 0):
the ONLY difference between the two files is the one `**Design choices:**` line, so the pair is a
clean single-variable discriminator (G-520).

## Software Architect

Files owned: `apps/ui/src/applications/settings-app/components/SettingsSurface.tsx`

## UI/UX Expert

### Design Assets

**Design direction:** Quiet Ledger | derived from: research/49-pipeline-ui-ux-changes.md section B

## QA Expert

| REQ | Test case | Expected | Edge cases |
|-----|-----------|----------|------------|
| AC3 | [pin] Quiet Ledger rule under each settings section header | the settings pane draws a 1px ledger rule in the accent token | fails if: the pane renders the default Chakra divider colour and no rule |
