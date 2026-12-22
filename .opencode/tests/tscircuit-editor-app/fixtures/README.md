# tscircuit-editor-app — Slice 1 (Spec #3507) fixtures

QA-authored (no ST ships them). These are the Slice 1 instruments named by the QA Plan
(rows `F-43`..`F-62`).

## `tscircuit-order-handler.mjs` — the seam harness

Drives the REAL `third-party-apps/tscircuit-editor/main.js` app-mode declaration
(`window.__FREDO_APP_MODE__`) and its `fredo-order-step` handler through the shipped
installed-agent seam contract (`agent_seam.js:419-456`), with the DOM + bridge state
production supplies (G-583 seam). It mounts `main.js` in the `consent_required` honest
state so the editor bundle is never imported.

```powershell
# first-green leg (instrument self-check, no subject needed)
node .opencode/tests/tscircuit-editor-app/fixtures/tscircuit-order-handler.mjs --selftest
# subject cases
node .opencode/tests/tscircuit-editor-app/fixtures/tscircuit-order-handler.mjs
```

- `SELFTEST=pass` + exit 0 → the instrument is good.
- `CASE <name> PASS` lines + `CASES=<n> FAILED=0 EXITCODE=0` → the subject passes.
- `SELFTEST=fail` (exit 2) → instrument defect, reported distinctly from a subject `FAIL`
  (exit 1, G-315).
- `SUBJECT=absent` (exit 2) → the Slice 1 handler / app-mode declaration is not in `main.js`
  yet (a named blocker, never a PASS).

Cases: `app-mode-declared`, `context-null-without-bridge`, `context-entries`, `context-caps`,
`order-read-unchanged`, `order-read-no-design`, `order-read-editor-unavailable`,
`order-read-handler-error`, `order-preview-performed`, `order-preview-error`,
`order-preview-editor-unavailable`, `order-preview-handler-error`, `order-undeclared-id`.

## `slice1-absence-tokens.txt` — the absence-scan token list

```powershell
powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell -NoProfile -File .opencode/scripts/guard-universe.ps1 -Root third-party-apps/tscircuit-editor -Tokens .opencode/tests/tscircuit-editor-app/fixtures/slice1-absence-tokens.txt"
```

The scan root is the shipped package only (this suite is outside the universe), so the suite
spelling the tokens is not a hit. Expect `HITS: 0`, `EXITCODE=0`, with `SCANNED:` / `EXCLUDED:`.
