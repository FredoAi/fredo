# tscircuit-editor-app — Slice 1 (Spec #3507), Slice 2A (Spec #3581), Slice 2B-1 (Spec #3584) and Slice 2B-2 (Spec #3587) fixtures

QA-authored (no ST ships them). These are the instruments named by the QA Plan rows
`F-43`..`F-79`, `F-CODE-1b`, `F-CODE-1`, `F-CODE-2`, `F-CODE-3`, `F-DOC-1`..`F-DOC-4`, the
three perceptual a11y rows, the Slice 2B-1 rows `F-80`..`F-99`, and the Slice 2B-2 rows
`F-100`..`F-114`.

## `tscircuit-order-handler.mjs` — the seam harness

Drives the REAL `third-party-apps/tscircuit-editor/main.js` app-mode declaration
(`window.__FREDO_APP_MODE__`) and its `fredo-order-step` handler through the shipped
installed-agent seam contract (`agent_seam.js:419-456`), with the DOM + `window.__FREDO_INSTALLED__`
+ a **stub v3 `window.__FREDO_TSCIRCUIT_EDITOR__` bridge** that production supplies (G-583 seam).
It mounts `main.js` in the `consent_required` honest state so the editor bundle is never imported.

(RE-CUT by Spec #3584, Slice 2B-1; RE-CUT by Spec #3587, Slice 2B-2)

**Scope:** the harness stubs the editor bridge — it does **not** import or execute the real editor
control bridge (the bridge is TypeScript compiled into the content-hashed editor bundle). The
bridge contract (constants, `version: 3`, `getState()` fields incl. `savedDesigns`, `runPreview()`
settles / never rejects / the 15 000 ms timeout arm, the `onRunCompleted` wiring, the write/undo
half and its stale-safe predicate, and the v3 `exportManufacture` + resolver seam) is bound by the
**structural pins in F-62, F-72 and F-86..F-92**; E-32 stays `UNVERIFIED-by-method`. The harness's
`order-*` cases cover the `main.js` handler arms (including the export arm), the manifest/README
agreement and the app-mode provider only.

**Slice 2A (Spec #3581) extension:** the stub bridge became `version: 2` with `createDesign`,
`editCode`, `undoLastChange`, `saveDesign` and `loadDesign` and call capture; `baseState` carries
`savedDesigns`; cases cover the manifest rows, the manifest↔handler census, the README↔manifest
agreement, the saved-design context cap, the four editing handler arms, the validation/failure
token arms and the `design.saved`/`design.savedCount` context entries.

**Slice 2B-2 (Spec #3587) re-cut:** `DECLARED_IDS` and `EXPECTED_ROWS` are now the **seven**
declared rows (the sixth + `tscircuit.export.manufacture`: label `Export fabrication files`, risk
`changing`, `undoable: false`, the exact consequence string, args `format` optional string, no
`hostAction`; each row's `description` is pinned too); `manifest-rows` no longer refuses an export
row; the stub bridge is `version: 3` with `exportManufacture(args)` call capture and a
`performed` result; `manifest-handler-census` dispatches all seven declared ids; the undeclared
control is `tscircuit.board.fabricate` (the editor truly does not declare it — the old
`tscircuit.export.manufacture` control is now declared); `dispatchOrderStep` passes `args`
verbatim so non-object args reach the handler's validation; six export cases are added
(`order-export-performed`, `order-export-format-performed`, `order-export-invalid-arguments`,
`order-export-editor-unavailable`, `order-export-handler-error`, `order-export-failure-tokens`).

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
- `CASE <name> PASS` lines + `CASES=40 FAILED=0 EXITCODE=0` → the subject passes.
- `SELFTEST=fail` (exit 2) → instrument defect, reported distinctly from a subject `FAIL`
  (exit 1, G-315).
- `SUBJECT=absent` (exit 2) → the handler / app-mode declaration is not in `main.js` yet (a named
  blocker, never a PASS).

Cases (40):

- app-mode: `app-mode-declared`, `context-null-without-bridge`, `context-entries`, `context-caps`,
  `context-saved-caps`
- manifest / README agreement: `manifest-rows`, `manifest-handler-census`,
  `readme-matches-manifest`
- read arms: `order-read-unchanged`, `order-read-no-design`, `order-read-editor-unavailable`,
  `order-read-handler-error`
- preview arms: `order-preview-performed`, `order-preview-error`, `order-preview-timeout`,
  `order-preview-editor-unavailable`, `order-preview-handler-error`
- undeclared control: `order-undeclared-id` (`tscircuit.board.fabricate`)
- editing happy paths: `order-create-performed`, `order-edit-performed`, `order-save-performed`,
  `order-load-performed`
- validation: `order-create-invalid-name`, `order-create-invalid-code`,
  `order-edit-missing-code`, `order-save-invalid-name`, `order-load-invalid-id`
- bridge/method absent: `order-create-editor-unavailable`, `order-edit-editor-unavailable`,
  `order-save-editor-unavailable`, `order-load-editor-unavailable`
- failure tokens: `order-edit-handler-error`, `order-load-not-found`,
  `order-save-backend-unavailable`
- export arm (Spec #3587): `order-export-performed`, `order-export-format-performed`,
  `order-export-invalid-arguments`, `order-export-editor-unavailable`,
  `order-export-handler-error`, `order-export-failure-tokens`

**Authoring disclosure:** the Slice 2A extension and the Slice 2B-2 re-cut were authored in a
planning dispatch that holds no shell run grant, so the edits were not executed at authoring; the
first-green leg (`--selftest`) runs before the first case in the testing round (G-566/G-314). A
`SELFTEST=fail` at that point is an instrument defect, never a product row result.

## `slice1-absence-tokens.txt` — the hosted/CDN absence token list (Slice 1, reused by F-58)

```powershell
powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell -NoProfile -File .opencode/scripts/guard-universe.ps1 -Root third-party-apps/tscircuit-editor -Tokens .opencode/tests/tscircuit-editor-app/fixtures/slice1-absence-tokens.txt"
```

Expect `HITS: 0`, `EXITCODE=0`, with `SCANNED:` / `EXCLUDED:`.

## `slice2a-absence-tokens.txt` — RETIRED (slice 2A no-export token list; its tokens were later shipped by Slice 2B-1, whose list is itself retired by Spec #3587)

Status: **RETIRED by Spec #3584 (Slice 2B-1)** — its tokens `exportManufacture` and
`/api/exports/write` are now shipped by Slice 2B-1, so scanning the package with this list would
redden on the feature itself. Kept for history only; no row scans it.

Historical content: `tscircuit.export.manufacture`, `exportManufacture`, `fredo-fabrication`,
`/api/exports/write`, `unsupportedFormat`, `noCircuitJson`.

## `slice2b1-absence-tokens.txt` — RETIRED by Spec #3587 (Slice 2B-2)

Status: **RETIRED by Spec #3587 (Slice 2B-2)** — its token `tscircuit.export.manufacture` is now
the DECLARED seventh action (row + handler arm), so scanning the package with this list would
redden on the feature itself. Kept for history only; no row scans it.

Historical content: `tscircuit.export.manufacture`, `unsupportedFormat`, `noCircuitJson` (the last
two are retired internal spellings the shipped bridge contract never uses — the tokens are
`unsupported-format` / `no-circuit`, F-89/F-90).

## `slice2b2-stale-claims.txt` — the Slice 2B-2 falsified-claim token list (F-59, F-60, F-100..F-104, F-DOC-4)

Tokens (the tscircuit-specific falsified sentences — deliberately NOT generic tokens such as bare
`no export`, which would hit `docs/CLI_GUIDE.md:98`'s "no exported variable", or `six rows`, which
would hit unrelated pipeline prose in `docs/agentic-pipeline/playbooks/references.md`):

```text
declared yet
the six rows
orderActionCount: 6
declares six actions
has no caller on #3584
the six order actions
declares six order actions
no export action
these six actions
six rows at
no export method
no fabrication module
version: 2;
{ version: 2,
version: 2: read half
no export route
no converter dependency
```

```powershell
powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell -NoProfile -File .opencode/scripts/guard-universe.ps1 -Root docs -Tokens .opencode/tests/tscircuit-editor-app/fixtures/slice2b2-stale-claims.txt"
powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell -NoProfile -File .opencode/scripts/guard-universe.ps1 -Root third-party-apps/tscircuit-editor -Tokens .opencode/tests/tscircuit-editor-app/fixtures/slice2b2-stale-claims.txt"
```

Expect `HITS: 0`, `EXITCODE=0` with `SCANNED:` / `EXCLUDED:` after the ST-2/ST-3 docs re-cut.
Authored base search (at the tested tip before the re-cut): `docs` → 2 hit files (`docs/FAQ.md`
`declares six actions`/`declared yet`; `docs/ARCHITECTURE.md` `the six rows`/`orderActionCount: 6`/
`declared yet`/`has no caller on #3584`); `third-party-apps/tscircuit-editor` → 1 hit file
(`README.md`: `the six order actions`, `the six rows`, `declares six order actions`,
`no export action`, `these six actions`, `six rows at`, `no export method`, `no fabrication module`,
`version: 2;`, `{ version: 2,`, `version 2: read half`, `no export route`, `no converter
dependency`). The token file lives under `.opencode/tests/` (outside both roots), so it is not a
hit against itself. The retained controls (`docs/ARCHITECTURE.md`'s bridge `version: 3` /
route / converter facts, `docs/SECURITY.md:276`'s route facts, `docs/authoring-applications.md`)
carry none of these tokens.

## `scripts/tscircuit-export-probe.ps1` — the Slice 2B-1 live route harness (D-SA-3)

QA-authored (no ST ships it). The existing read-only probe allows `-Method POST` only WITHOUT a
token (a 401 leg), so the authenticated `POST /api/exports/write` drive uses this harness:
it launches the staged `third-party-apps/tscircuit-editor/backend/tscircuit-backend.exe` with its
own fresh loopback port / bearer token / per-run data dir (`.opencode/tmp/3584/export-probe/<run>/`),
drives the route matrix and stops only its own child process.

```powershell
# first-green leg (before the first live route row)
powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell -NoProfile -File .opencode/tests/tscircuit-editor-app/scripts/tscircuit-export-probe.ps1 -Action SelfTest"
# the live route matrix (rows F-80..F-85 / F-94)
powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell -NoProfile -File .opencode/tests/tscircuit-editor-app/scripts/tscircuit-export-probe.ps1 -Action ExportMatrix"
```

Expect `SELFTEST=pass positive=true negative=true pid=<n>` (exit 0) then
`RESULT=pass PASSED=<n> FAILED=0` with `CASE <name> PASS` lines and `EXITCODE=0`; exit 1 = a
subject FAIL (`RESULT=fail ...`), exit 2 = instrument failure (`SELFTEST=fail` / `HARNESS_ERROR`);
`RESULT=blocked EXE_EXISTS=false` = the staged binary is absent (a named blocker, never PASS).
Options: `-Exe <path>` (default the staged package binary), `-DataDirRoot <path>`,
`-RunLabel <text>`. **Authoring disclosure:** not executed at authoring (planning dispatch holds
no shell run grant, G-314/G-566); the `-Action SelfTest` leg runs first in the testing round.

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
