<!-- Fixture plan for check-a11y-rows-declared.ps1 — MARKER ABSENT (AC1 refusal).
     An apps/ui path triggers the requirement, but the UI/UX section carries NO `**Motion/chrome:**`
     line -> the check must exit 1 (the declaration was skipped).
     In-repo, deterministic (G-172). Read-base: spec tip 075f5fb. -->
## Software Architect

Files owned: `apps/ui/src/applications/home/components/launcher/LauncherShell.tsx`

## UI/UX Expert

### Design Assets

N/A
**N/A reason:** the design is a copy-only tile-label correction with no new surface.

## QA Expert

### QA Plan

| REQ | Test case | Expected | Edge cases |
|-----|-----------|----------|------------|
| R-X | a tile opens the application | the application opens | none |
