<!--
  #3307 FIXTURE — a DECLARED-redesign plan fragment.

  It exists ONLY to give the capture row (R-1) a real C1 `**Retention scope:**` declaration, so
  the tester derives the `-Surface` / `-State` values from a plan exactly the way a real redesign
  spec would. The check `.opencode/scripts/check-ui-structure-retained.ps1` NEVER reads a plan
  (its C2 CLI takes `-Surface` / `-State` directly) — the marker is upstream of the capture.
-->

# Fixture plan - a declared redesign of settings-app/appearance

## UI/UX Expert

### Design Assets (or the reasoned N/A / override)

N/A
**N/A reason:** a fixtures-only declared redesign, authored to drive the #3307 structural-retention check.
**Retention scope:** settings-app/appearance | states: default

## Software Architect

Files owned: `.opencode/tests/pipeline-hygiene/fixtures/dom-before.html`
