<!-- Fixture plan for check-a11y-rows-declared.ps1 — STAGED MUTANT (AC2).
     Surface PRESENT (an apps/ui path + a `**Motion/chrome:** present` marker);
     the three a11y rows are ABSENT -> the check must exit 1 naming the missing ids.
     In-repo, deterministic (G-172). Read-base: spec tip 075f5fb. -->
## Software Architect

Files owned: `apps/ui/src/applications/home/components/launcher/LauncherShell.tsx`

## UI/UX Expert

### Design Assets

N/A
**N/A reason:** the design is a copy-only tile-label correction with no new surface.
**Motion/chrome:** present | the launcher tiles animate in on open.

## QA Expert

### QA Plan

| REQ | Test case | Expected | Edge cases |
|-----|-----------|----------|------------|
| R-X | a tile opens the application | the application opens | none |
