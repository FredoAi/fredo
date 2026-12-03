<!-- Fixture plan for check-a11y-rows-declared.ps1 — OMISSION (AC3).
     Surface present but the marker declares `none` with a non-empty reason; the three a11y rows are
     ABSENT -> the check must exit 0 and RECORD the omission (rows not required).
     In-repo, deterministic (G-172). Read-base: spec tip 075f5fb. -->
## Software Architect

Files owned: `apps/ui/src/applications/home/components/launcher/LauncherShell.tsx`

## UI/UX Expert

### Design Assets

N/A
**N/A reason:** the design is a copy-only tile-label correction with no new surface.
**Motion/chrome:** none | reason: the surface has neither motion nor interactive chrome.

## QA Expert

### QA Plan

| REQ | Test case | Expected | Edge cases |
|-----|-----------|----------|------------|
| R-X | a tile opens the application | the application opens | none |
