# tscircuit-editor-app — Slice 1 (Spec #3507) fixtures

QA-authored (no ST ships them). These are the Slice 1 instruments named by the QA Plan
(rows `F-43`..`F-62`).

## `tscircuit-order-handler.mjs` — the seam harness

Drives the REAL `third-party-apps/tscircuit-editor/main.js` app-mode declaration
(`window.__FREDO_APP_MODE__`) and its `fredo-order-step` handler through the shipped
installed-agent seam contract (`agent_seam.js:419-456`), with the DOM + bridge state
production supplies (G-583 seam). It mounts `main.js` in the `consent_required` honest
state so the editor bundle is never imported.

**Scope (Fix Plan round 2):** the harness stubs `window.__FREDO_TSCIRCUIT_EDITOR__` — it does
**not** import or execute the real editor control bridge (the bridge is TypeScript compiled
into the content-hashed editor bundle). The bridge contract (constants, `getState()` fields,
`runPreview()` settles / never rejects / the 15 000 ms timeout arm, the `onRunCompleted`
wiring, no write method) is bound by the **structural pins in F-62**; E-32 is
`UNVERIFIED-by-method` with those pin reads as its receipt. The `order-preview-*` cases cover
the `main.js` handler arms only.

```powershell
# first-green leg (instrument self-check, no subject needed)
node .opencode/tests/tscircuit-editor-app/fixtures/tscircuit-order-handler.mjs --selftest
# subject cases
node .opencode/tests/tscircuit-editor-app/fixtures/tscircuit-order-handler.mjs
```

The same through the thin runner (for a role whose shell allowlist admits
`powershell -File .opencode/tests/*` but not a bare `node`; it prints `HARNESS_EXITCODE=<n>`):

```powershell
powershell -File .opencode/tests/tscircuit-editor-app/fixtures/run-order-harness.ps1 -Selftest
powershell -File .opencode/tests/tscircuit-editor-app/fixtures/run-order-harness.ps1
```

Round-2 authoring run (tree `2e67cff3c188caa225204e0e84a646203afea445`):
`SELFTEST=pass positive=true negative=true` (`HARNESS_EXITCODE=0`); subject
`CASES=14 FAILED=0 EXITCODE=0` — the 13 existing cases plus `order-preview-timeout PASS
[{"status":"failed","detail":"preview-error"}]`.

- `SELFTEST=pass` + exit 0 → the instrument is good.
- `CASE <name> PASS` lines + `CASES=<n> FAILED=0 EXITCODE=0` → the subject passes.
- `SELFTEST=fail` (exit 2) → instrument defect, reported distinctly from a subject `FAIL`
  (exit 1, G-315).
- `SUBJECT=absent` (exit 2) → the Slice 1 handler / app-mode declaration is not in `main.js`
  yet (a named blocker, never a PASS).

Cases (14): `app-mode-declared`, `context-null-without-bridge`, `context-entries`, `context-caps`,
`order-read-unchanged`, `order-read-no-design`, `order-read-editor-unavailable`,
`order-read-handler-error`, `order-preview-performed`, `order-preview-error`,
`order-preview-timeout`, `order-preview-editor-unavailable`, `order-preview-handler-error`,
`order-undeclared-id`. (`order-preview-timeout` is the round-2 addition: a stub `runPreview()`
resolving `{status:'error', error:'timeout'}` must map to `failed/preview-error`.)

## `slice1-absence-tokens.txt` — the absence-scan token list

```powershell
powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell -NoProfile -File .opencode/scripts/guard-universe.ps1 -Root third-party-apps/tscircuit-editor -Tokens .opencode/tests/tscircuit-editor-app/fixtures/slice1-absence-tokens.txt"
```

The scan root is the shipped package only (this suite is outside the universe), so the suite
spelling the tokens is not a hit. Expect `HITS: 0`, `EXITCODE=0`, with `SCANNED:` / `EXCLUDED:`.
