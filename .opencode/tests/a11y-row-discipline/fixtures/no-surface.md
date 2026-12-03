<!-- Fixture plan for check-a11y-rows-declared.ps1 — NO SURFACE (AC3 non-vacuity close / no trigger).
     The SA file list names NO `apps/ui/` path and the UI/UX section carries no `**Motion/chrome:**`
     line -> there is no trigger, so the check must exit 0 WITHOUT requiring any a11y row.
     In-repo, deterministic (G-172). Read-base: spec tip 075f5fb. -->
## Software Architect

Files owned: `.opencode/scripts/check-a11y-rows-declared.ps1`, `docs/agentic-pipeline/playbooks/qa-expert.md`

## UI/UX Expert

### Design Assets

N/A
**N/A reason:** a planning-exit check script and a playbook edit have no visual surface.

## QA Expert

### QA Plan

| REQ | Test case | Expected | Edge cases |
|-----|-----------|----------|------------|
| R-X | the check runs on a fixture | exit 1 on the mutant | non-existent path exits 2 |
