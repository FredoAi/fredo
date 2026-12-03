<!-- Fixture plan for check-a11y-rows-declared.ps1 — GREEN (AC2 non-vacuity close).
     Same surface as staged-mutant.md but the three a11y rows are PRESENT -> the check must exit 0.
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
| R-1 | A11Y-FOCUS: focus ring visible under keyboard focus | rendered state: both theme presets | fails if: the focused tile shows no ring in both presets |
| R-2 | A11Y-REDUCED-MOTION: animation suppressed under the reduce preference | rendered state: reduce (loaded-CSSOM read) | fails if: no suppression rule in the CSSOM |
| R-3 | A11Y-TARGET-SIZE: interactive targets at or above 24x24 CSS px | rendered state: theme-independent | fails if: an interactive control measures 20x20 |
