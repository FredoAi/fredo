# tscircuit-editor-app — Slice 1 (Spec #3507) and Slice 2A (Spec #3581) fixtures

QA-authored (no ST ships them). These are the instruments named by the QA Plan rows
`F-43`..`F-79`, `F-CODE-1b`, `F-CODE-1`, `F-CODE-2`, `F-CODE-3`, `F-DOC-1`..`F-DOC-4` and the
three perceptual a11y rows.

## `tscircuit-order-handler.mjs` — the seam harness

Drives the REAL `third-party-apps/tscircuit-editor/main.js` app-mode declaration
(`window.__FREDO_APP_MODE__`) and its `fredo-order-step` handler through the shipped
installed-agent seam contract (`agent_seam.js:419-456`), with the DOM + `window.__FREDO_INSTALLED__`
+ a **stub v2 `window.__FREDO_TSCIRCUIT_EDITOR__` bridge** that production supplies (G-583 seam).
It mounts `main.js` in the `consent_required` honest state so the editor bundle is never imported.

**Scope:** the harness stubs the editor bridge — it does **not** import or execute the real editor
control bridge (the bridge is TypeScript compiled into the content-hashed editor bundle). The
bridge contract (constants, `version: 2`, `getState()` fields incl. `savedDesigns`, `runPreview()`
settles / never rejects / the 15 000 ms timeout arm, the `onRunCompleted` wiring, the write/undo
half and its stale-safe predicate, no export) is bound by the **structural pins in F-62 and
F-72**; E-32 stays `UNVERIFIED-by-method`. The harness's `order-*` cases cover the `main.js`
handler arms, the manifest/README agreement and the app-mode provider only.

**Slice 2A (Spec #3581) extension:** the stub bridge is now `version: 2` with `createDesign`,
`editCode`, `undoLastChange`, `saveDesign` and `loadDesign` and call capture; `baseState` carries
`savedDesigns`; the undeclared-id case uses `tscircuit.export.manufacture` (the moved export id;
`tscircuit.design.create` is now declared); new cases cover the manifest rows, the manifest↔handler
census, the README↔manifest agreement, the saved-design context cap, the four editing handler
arms, the validation/failure token arms and the `design.saved`/`design.savedCount` context entries.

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

- `SELFTEST=pass positive=true negative=true` + exit 0 → the instrument is good.
- `CASE <name> PASS` lines + `CASES=34 FAILED=0 EXITCODE=0` → the subject passes.
- `SELFTEST=fail` (exit 2) → instrument defect, reported distinctly from a subject `FAIL`
  (exit 1, G-315).
- `SUBJECT=absent` (exit 2) → the handler / app-mode declaration is not in `main.js` yet (a named
  blocker, never a PASS).

Cases (34):

- app-mode: `app-mode-declared`, `context-null-without-bridge`, `context-entries`, `context-caps`,
  `context-saved-caps`
- manifest / README agreement: `manifest-rows`, `manifest-handler-census`,
  `readme-matches-manifest`
- read arms: `order-read-unchanged`, `order-read-no-design`, `order-read-editor-unavailable`,
  `order-read-handler-error`
- preview arms: `order-preview-performed`, `order-preview-error`, `order-preview-timeout`,
  `order-preview-editor-unavailable`, `order-preview-handler-error`
- undeclared control: `order-undeclared-id` (`tscircuit.export.manufacture`)
- editing happy paths: `order-create-performed`, `order-edit-performed`, `order-save-performed`,
  `order-load-performed`
- validation: `order-create-invalid-name`, `order-create-invalid-code`,
  `order-edit-missing-code`, `order-save-invalid-name`, `order-load-invalid-id`
- bridge/method absent: `order-create-editor-unavailable`, `order-edit-editor-unavailable`,
  `order-save-editor-unavailable`, `order-load-editor-unavailable`
- failure tokens: `order-edit-handler-error`, `order-load-not-found`,
  `order-save-backend-unavailable`

**Authoring disclosure:** the Slice 2A extension was authored in a planning dispatch that holds no
shell run grant, so the extension was not executed at authoring; the first-green leg
(`--selftest`) runs before the first case in the testing round (G-566/G-314). A `SELFTEST=fail` at
that point is an instrument defect, never a product row result.

## `slice1-absence-tokens.txt` — the hosted/CDN absence token list (Slice 1, reused by F-58)

```powershell
powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell -NoProfile -File .opencode/scripts/guard-universe.ps1 -Root third-party-apps/tscircuit-editor -Tokens .opencode/tests/tscircuit-editor-app/fixtures/slice1-absence-tokens.txt"
```

Expect `HITS: 0`, `EXITCODE=0`, with `SCANNED:` / `EXCLUDED:`.

## `slice2a-absence-tokens.txt` — the Slice 2A no-export absence token list (F-58, F-78, F-DOC-4)

Tokens: `tscircuit.export.manufacture`, `exportManufacture`, `fredo-fabrication`,
`/api/exports/write`, `unsupportedFormat`, `noCircuitJson`.

```powershell
powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell -NoProfile -File .opencode/scripts/guard-universe.ps1 -Root third-party-apps/tscircuit-editor -Tokens .opencode/tests/tscircuit-editor-app/fixtures/slice2a-absence-tokens.txt"
powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell -NoProfile -File .opencode/scripts/guard-universe.ps1 -Root scripts/tscircuit-app -Tokens .opencode/tests/tscircuit-editor-app/fixtures/slice2a-absence-tokens.txt"
```

Expect `HITS: 0`, `EXITCODE=0` on both roots, with `SCANNED:` / `EXCLUDED:`. Authored search at the
base (grep tool over both roots): zero matches. The converter package names
(`circuit-json-to-gerber`, `circuit-json-to-bom-csv`, `circuit-json-to-pnp-csv`) are deliberately
NOT in the list: the upstream Fabrication Files view references them inside the shipped editor
bundle at the base (a scan hit would not mean this slice added export work); the slice-2B absence
proof is the manifest/README/main.js/backend token set above. The scan roots exclude this suite's
own token files (G-431 allowlist).

## `slice2a-stale-claims.txt` — the retired Slice 1 claims token list (F-DOC-1, F-DOC-2, F-59, F-60)

Tokens: `**exactly two** order actions`, `declares exactly **two** order actions`,
`orderActionCount: 2`, `no write or undo method`, `read-only editor control bridge`,
`TSCIRCUIT_EDITOR_BRIDGE_VERSION = 1`, `the two read rows below`, `Both declared actions are`,
`two rows at`.

```powershell
powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell -NoProfile -File .opencode/scripts/guard-universe.ps1 -Root docs -Tokens .opencode/tests/tscircuit-editor-app/fixtures/slice2a-stale-claims.txt"
powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell -NoProfile -File .opencode/scripts/guard-universe.ps1 -Root third-party-apps/tscircuit-editor -Tokens .opencode/tests/tscircuit-editor-app/fixtures/slice2a-stale-claims.txt"
```

Authored search at the base: `docs` → 1 hit file (`docs/ARCHITECTURE.md`: `orderActionCount: 2`,
`no write or undo method`, `read-only editor control bridge`, `declares exactly **two** order
actions`); `third-party-apps/tscircuit-editor` → 1 hit file (`README.md`: `the two read rows
below`, `**exactly two** order actions`, `two rows at`, `TSCIRCUIT_EDITOR_BRIDGE_VERSION = 1`,
`no write or undo method`, `Both declared actions are`, `read-only editor control bridge`). After
the ST-4a / ST-3a doc and README re-cut both scans must read `HITS: 0`, `EXITCODE=0` with
`SCANNED:` / `EXCLUDED:`. The token file itself lives under `.opencode/tests/` (outside both
roots), so it is not a hit against itself.
