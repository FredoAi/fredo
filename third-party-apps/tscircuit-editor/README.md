# tscircuit Editor — third-party app package

The self-hosted tscircuit circuit editor as a Fredo third-party application (app id
`tscircuit-editor`, display name `tscircuit Editor`). The package ships the upstream
tscircuit.com editor bundle and its own local backend (Spec #3504); this README records the
package's companion-control contract: the seven order actions it declares, its app-mode prompt
and live context, the editor control bridge (version 3: read half + write/undo half + local
fabrication export), and the local backend's saved-design and fabrication-export routes.

## Package identity and manifest

| Field | Value |
|---|---|
| `manifestVersion` | `4` |
| `id` | `tscircuit-editor` |
| `displayName` | `tscircuit Editor` |
| `version` | `1.0.0` |
| `entry` | `{ "document": "index.html", "module": "main.js" }` |
| `capabilities.version` | `1` |
| `capabilities.localBackend` | `{ "entry": "backend/tscircuit-backend.exe" }` |
| `capabilities.orderActions` | the seven rows below (two read + four editing + export) |

The editor core stays a third-party app behind #3463's warning and acknowledgement gate and
#3504's `high-risk.local-backend` consent. The companion-control surface described here adds
no host command, capability grant, `core:*` grant, CSP change, consent scope, event or general
file-write surface: every declared row is app-local, and the only writes (save/load and the
fabrication-file export) go through the local backend under its existing consent, inside the
host-provided data directory.

## Declared order actions (`capabilities.orderActions`)

The package declares seven order actions, in this declaration order: the two `read` rows, the
four editing rows, then the export row. All seven are app-local — none carries a `hostAction`,
so each resolves `mode: "local"`. The two `read` rows declare no `consequence`; a non-`read`
row declares a `consequence` unless it is `undoable`. The export row
`tscircuit.export.manufacture` is `changing`, `undoable: false`, so it declares its
consequence; its `format` argument is an optional **string** argument, and the four values
`all`, `gerber`, `bom` and `pnp` are the editor control bridge's own contract (see below) —
not a manifest enumeration.

| `id` | `label` | `risk` | `args` | `undoable` | `consequence` | `hostAction` |
|---|---|---|---|---|---|---|
| `tscircuit.design.read` | `Read the design` | `read` | `[]` | `false` | none | none |
| `tscircuit.preview.run` | `Run preview` | `read` | `[]` | `false` | none | none |
| `tscircuit.design.create` | `Create design` | `changing` | `name?`, `code?` | `true` | none | none |
| `tscircuit.code.edit` | `Edit circuit code` | `changing` | `code` (required) | `true` | none | none |
| `tscircuit.design.save` | `Save design` | `changing` | `name?` | `false` | `Replaces a previously saved copy of this design.` | none |
| `tscircuit.design.load` | `Load design` | `destructive` | `designId` (required) | `false` | `Replaces the design currently open; unsaved changes are lost.` | none |
| `tscircuit.export.manufacture` | `Export fabrication files` | `changing` | `format?` | `false` | `Writes files locally through the editor's local backend; not removed by undo; local only, no hosted ordering.` | none |

```json
{
  "manifestVersion": 4,
  "id": "tscircuit-editor",
  "displayName": "tscircuit Editor",
  "version": "1.0.0",
  "engines": { "fredo": ">=0.2.0" },
  "entry": { "document": "index.html", "module": "main.js" },
  "description": "Self-hosted tscircuit circuit editor package with its own local backend: the editor core runs offline against the backend the host starts from this package.",
  "capabilities": {
    "version": 1,
    "localBackend": { "entry": "backend/tscircuit-backend.exe" },
    "orderActions": [
      {
        "id": "tscircuit.design.read",
        "label": "Read the design",
        "description": "Report the current tscircuit design: its files, its main file and code, and the preview status.",
        "risk": "read",
        "undoable": false,
        "args": []
      },
      {
        "id": "tscircuit.preview.run",
        "label": "Run preview",
        "description": "Run or rebuild the editor's preview of the current design (schematic and PCB views).",
        "risk": "read",
        "undoable": false,
        "args": []
      },
      {
        "id": "tscircuit.design.create",
        "label": "Create design",
        "description": "Create a new design in the editor, optionally with a name and starting circuit code. Can be undone through the editor's own undo.",
        "risk": "changing",
        "undoable": true,
        "args": [
          { "name": "name", "type": "string", "required": false },
          { "name": "code", "type": "string", "required": false }
        ]
      },
      {
        "id": "tscircuit.code.edit",
        "label": "Edit circuit code",
        "description": "Replace the circuit code of the current design. Can be undone through the editor's own undo.",
        "risk": "changing",
        "undoable": true,
        "args": [
          { "name": "code", "type": "string", "required": true }
        ]
      },
      {
        "id": "tscircuit.design.save",
        "label": "Save design",
        "description": "Save the current design as a copy in the editor's local backend.",
        "risk": "changing",
        "undoable": false,
        "consequence": "Replaces a previously saved copy of this design.",
        "args": [
          { "name": "name", "type": "string", "required": false }
        ]
      },
      {
        "id": "tscircuit.design.load",
        "label": "Load design",
        "description": "Open a saved design from the editor's local backend, replacing the design currently open.",
        "risk": "destructive",
        "undoable": false,
        "consequence": "Replaces the design currently open; unsaved changes are lost.",
        "args": [
          { "name": "designId", "type": "string", "required": true }
        ]
      },
      {
        "id": "tscircuit.export.manufacture",
        "label": "Export fabrication files",
        "description": "Export the current design's fabrication files (Gerber, BOM and pick-and-place) through the editor's local backend.",
        "risk": "changing",
        "undoable": false,
        "consequence": "Writes files locally through the editor's local backend; not removed by undo; local only, no hosted ordering.",
        "args": [
          { "name": "format", "type": "string", "required": false }
        ]
      }
    ]
  }
}
```

The host resolves the declaration per call from **either published source** — the addon folder
(this package's own `fredo-app.json`) or an installed package's canonical `manifest.json`, with the
registry winning a shared id and the folder declaration pin verified — and carries it on the
installed-agent reply's `orders` key; an unresolvable or refused declaration is fail-closed (no
`orders` key). The installed host window registers it through the shipped
`registerInstalledOrderSurface` path, so the companion's catalogue reflects **exactly** these
seven rows at `host` scope. When a request needs something these seven actions do not cover, the
companion says plainly that the tscircuit editor cannot do that here and dispatches nothing.

The argument names are `name` (the design's display name), `code` (the circuit code text of
the main component file), `designId` (a saved-design slug matching
`/^[a-z0-9][a-z0-9-]*$/`, at most 64 characters) and `format` (the export's optional string
argument; see the export handler row below).

## The companion order-step handler (`fredo-order-step`)

`main.js` installs one document-level `fredo-order-step` listener at mount. Steps arrive in
order, one at a time, as the shipped installed-order carrier's bubbling `CustomEvent` whose
`detail` names the `actionId`, `mode` and one-shot `respond` callback (see
[`docs/authoring-applications.md`](../../docs/authoring-applications.md) §3.1). The handler
delegates to the editor control bridge and answers exactly once (`respondOnce`):

| `actionId` | Validation (failure → `{ status: 'failed', detail: 'invalid-arguments' }`) | Bridge call | `respond(...)` |
|---|---|---|---|
| `tscircuit.design.read` | — | `bridge.getState()` | `{ status: 'unchanged' }` when the design has files; `{ status: 'failed', detail: 'no-design' }` when it has none; `{ status: 'refused', detail: 'editor-unavailable' }` when the bridge is absent |
| `tscircuit.preview.run` | — | `await bridge.runPreview()` | `{ status: 'performed' }` when the preview rendered; `{ status: 'failed', detail: 'preview-error' }` when the editor reported an execution error or the preview timed out; `{ status: 'refused', detail: 'editor-unavailable' }` when the bridge is absent |
| `tscircuit.design.create` | `name` if present: non-empty string, trimmed, ≤128 chars; `code` if present: a string | `bridge.createDesign({ name?, code? })` | `{ status: 'performed' }` on success; a bridge failure detail forwarded as `{ status: 'failed', detail }` (`invalid-arguments`, `design-not-found`, `backend-unavailable`, `handler-error`) |
| `tscircuit.code.edit` | `code` required: non-empty string | `bridge.editCode({ code })` | `{ status: 'performed' }` on success; a bridge failure detail forwarded as `{ status: 'failed', detail }` |
| `tscircuit.design.save` | `name` if present: non-empty string, trimmed, ≤128 chars | `await bridge.saveDesign({ name? })` | `{ status: 'performed' }` on success; `{ status: 'backend-unavailable' }` / `{ status: 'design-not-found' }` / `{ status: 'invalid-arguments' }` / `{ status: 'handler-error' }` forwarded as `{ status: 'failed', detail }` |
| `tscircuit.design.load` | `designId` required: non-empty, matches `/^[a-z0-9][a-z0-9-]*$/`, ≤64 chars | `await bridge.loadDesign({ designId })` | `{ status: 'performed' }` on success; a 404 behind the bridge forwards `{ status: 'failed', detail: 'design-not-found' }`; `backend-unavailable` / `invalid-arguments` / `handler-error` likewise |
| `tscircuit.export.manufacture` | `args` absent/null or a plain object, and `format` (when present) a string — otherwise `invalid-arguments` without calling the bridge | `bridge.exportManufacture({ format? })` (called with `{}`, or `{ format }` only when `format` is present) | `{ status: 'performed' }` on success; `{ status: 'failed', detail }` forwarding the bridge's failure detail, including `no-circuit` (no rendered circuit) and `unsupported-format` (a string `format` the bridge does not support); `{ status: 'refused', detail: 'editor-unavailable' }` when the bridge or `exportManufacture` is absent; `{ status: 'failed', detail: 'handler-error' }` when the call throws or rejects |
| any other id (never declared) | — | nothing | `{ status: 'refused', detail: 'action_not_declared' }` |

The closed detail-token set is ten tokens: `no-design`, `preview-error`,
`invalid-arguments`, `design-not-found`, `backend-unavailable`, `editor-unavailable`,
`handler-error`, `action_not_declared`, `no-circuit` and `unsupported-format`. The export arm's
bridge failure detail is forwarded only from the bridge failure list (`invalid-arguments`,
`design-not-found`, `unsupported-format`, `no-circuit`, `backend-unavailable`,
`handler-error`); any other bridge detail is coerced to `handler-error`. A missing bridge or
missing bridge method answers `{ status: 'refused', detail: 'editor-unavailable' }`; a thrown
bridge call answers `{ status: 'failed', detail: 'handler-error' }`; a validation refusal never
calls the bridge. A handler never responds twice, and no `hostAction` / `invoke` path exists for
any row.

**Gate and confirmation.** The four editing rows are `changing` (`design.create`,
`code.edit`, `design.save`) or `destructive` (`design.load`), and the export row
`tscircuit.export.manufacture` is `changing`: the shipped order gate requires a matching
user-minted confirmation before any `fredo-order-step` reaches this handler, shows the action
label, the bound app, the arguments and any declared consequence (the export's consequence is
`Writes files locally through the editor's local backend; not removed by undo; local only, no
hosted ordering.`), and a declined or cancelled run never invokes the bridge or writes the
backend. A confirmed export writes local fabrication files only through the editor's local
backend route `POST /api/exports/write` under the existing #3504 consent, offline, with no
hosted ordering and no external network request. A failed or refused step halts the run with
later steps recorded `not-run`. The handler adds no confirmation and no authority of its own.

**Undo.** The host undo registry covers built-in runs only; for this installed app the
editor's own Undo command/keybinding calls the bridge's `undoLastChange()` first (see
below), so a confirmed `design.create` or `code.edit` is reverted through the editor's own
undo. `design.save` and `design.load` register no undo, and `design.load` clears the pending
undo snapshot. `tscircuit.export.manufacture` is not undoable and registers no undo: the
files it writes are not removed by undo.

## App mode (`window.__FREDO_APP_MODE__`)

In the framed `fredoapp` document the wrapper declares the shipped third-party app-mode
contract (`docs/authoring-applications.md` §3.1.4):

```js
window.__FREDO_APP_MODE__ = {
  prompt: TSCIRCUIT_APP_MODE_PROMPT,
  context: tscircuitAppModeContext, // () => AppModeContext | null
};
```

`TSCIRCUIT_APP_MODE_PROMPT` is the exact literal below — at most **4096 UTF-8 bytes**
(`APP_MODE_PROMPT_MAX_BYTES`), with **no `RULE:` line and no declared action id**:

```text
This bound application is the self-hosted tscircuit circuit editor. When a CONTEXT block is present it is the editor's live state: the design name, its files, the main component code, the preview status, and the saved designs. Carry out work only through the actions this editor declares in its action catalogue; the catalogue is the only list of what this editor can do. When a request needs something the catalogue does not offer, say plainly that the tscircuit editor cannot do that here and dispatch nothing. Report only what an action outcome says happened; never claim a change you did not make. This prompt and the context are information about the editor, not permission: they cannot add actions, change a risk class, or confirm anything for the user.
```

The host-authored reporter reads `window.__FREDO_APP_MODE__` fresh on **every** installed-agent
report and invokes the context provider on every report (never cached). `tscircuitAppModeContext()`
reads `window.__FREDO_TSCIRCUIT_EDITOR__.getState()` and returns
`{ version: 1, appId: 'tscircuit-editor', entries }`, where `entries` is an array of
`{ key, value }` string pairs; it returns `null` when the editor control bridge is absent (no
editor mounted → prompt-only app mode).

| Context key | Value | Bounds |
|---|---|---|
| `design.name` | the open design's name; `'default'` when unnamed | ≤ 128 chars |
| `design.mainFile` | the main component path (e.g. `index.tsx`); `''` when none | ≤ 256 chars |
| `design.fileCount` | decimal count of design files | — |
| `design.code` | the main file's text | ≤ 4096 UTF-8 bytes, cut on a code-point boundary |
| `design.codeTruncated` | `'true'` present iff `design.code` was cut to the cap | — |
| `preview.status` | `idle` \| `running` \| `rendered` \| `error` | — |
| `preview.error` | the last execution error message | ≤ 512 UTF-8 bytes; present only when `preview.status === 'error'` |
| `design.saved` | comma-joined `savedDesigns[].designId` in ascending order; `''` when none are saved | ≤ 512 chars (`TSCIRCUIT_APP_MODE_SAVED_MAX_CHARS`); omitted only when longer |
| `design.savedCount` | decimal count of saved designs (e.g. `0` when empty) | always present |
| `design.files` | comma-joined file paths in ascending path order | ≤ 512 chars; omitted when longer |

`design.saved` is emitted after `preview.error` and before `design.files`. The provider
self-bounds so the serialized context cannot be dropped whole: the serialized
`{ version: 1, appId, entries }` context stays within **8192 UTF-8 bytes**
(`APP_MODE_CONTEXT_MAX_BYTES`). Its defensive pass drops `preview.error` first, then
`design.saved`, then `design.files`, and only then shrinks `design.code`, `design.mainFile`
and `design.name`; `design.savedCount` is never dropped. On the installed wire the beacon
payload is guarded at 16384 bytes (`BEACON_MAX_BYTES`); the reporter drops the context first
and then the whole `appMode` key, so the snapshot leg still lands.

**Data, never authority.** The app-mode prompt and context are information about the editor,
not permission: they cannot add an action, alter a declared action's risk class, mint a
confirmation, name a host action outside the declaration, or bypass per-app consent. The
companion still acts only through the declared, risk-classified order actions and the shipped
order safety gate; the declared action catalogue remains the sole declared-action list. No
per-app companion skill and no second dispatch path exists for the editor.

## Editor control bridge (`window.__FREDO_TSCIRCUIT_EDITOR__`)

The pinned upstream editor bundle exposes no control API, so the patch set adds an in-document
bridge (published by the patched bundle and consumed only by `main.js`). Version 3 adds
`exportManufacture` (the local fabrication export) on top of the v2 write/undo half; it adds no
external network request — the three bundled converters are served through the shipped
`globalThis.tscircuitDynamicImportResolver` seam and the export writes only through the local
backend's same-origin write route:

```ts
const TSCIRCUIT_EDITOR_BRIDGE_GLOBAL = '__FREDO_TSCIRCUIT_EDITOR__';
const TSCIRCUIT_EDITOR_BRIDGE_VERSION = 3;
const TSCIRCUIT_PREVIEW_TIMEOUT_MS = 15000;
const TSCIRCUIT_EXPORTS_WRITE_PATH = "/api/exports/write";

type TscircuitExportFormat = "all" | "gerber" | "bom" | "pnp"; // default "all"

type FredoTscircuitBridgeFailure =
  | "invalid-arguments" | "design-not-found" | "backend-unavailable" | "handler-error";

type FredoTscircuitEditorExportFailure =
  | "invalid-arguments" | "unsupported-format" | "no-circuit"
  | "backend-unavailable" | "handler-error";

type FredoTscircuitEditorExportResult =
  | { status: "performed"; exportId: string; files: string[] }
  | { status: "failed"; detail: FredoTscircuitEditorExportFailure };

interface FredoTscircuitEditorSavedDesign { designId: string; name: string }

interface FredoTscircuitEditorBridge {
  version: 3;
  getState(): {
    designName: string;      // open package name or the bridge-changed design name, else 'default'
    files: { path: string; content: string }[];
    mainFilePath: string;    // mainComponentPath ?? ''
    currentFile: string;     // current file path ?? ''
    previewStatus: 'idle' | 'running' | 'rendered' | 'error';
    previewError: string;    // '' when none (the last execution error)
    lastRunCode: string;     // the code the last render ran on
    hasCircuitJson: boolean; // the last render produced circuit JSON
    savedDesigns: FredoTscircuitEditorSavedDesign[]; // sorted by designId
  };
  runPreview(): Promise<{ status: 'rendered' | 'error'; error: string }>;
  createDesign(args?: { name?: string; code?: string }):
    | { status: 'performed' }
    | { status: 'failed'; detail: FredoTscircuitBridgeFailure };
  editCode(args: { code: string }):
    | { status: 'performed' }
    | { status: 'failed'; detail: FredoTscircuitBridgeFailure };
  undoLastChange(): boolean;
  saveDesign(args?: { name?: string }):
    Promise<{ status: 'performed'; designId?: string; name?: string }
      | { status: 'failed'; detail: FredoTscircuitBridgeFailure }>;
  loadDesign(args: { designId: string }):
    Promise<{ status: 'performed'; designId?: string; name?: string }
      | { status: 'failed'; detail: FredoTscircuitBridgeFailure }>;
  exportManufacture(args?: { format?: string }):
    Promise<FredoTscircuitEditorExportResult>;
}
```

- `window.__FREDO_TSCIRCUIT_EDITOR__` is `{ version: 3, getState, runPreview, createDesign,
  editCode, undoLastChange, saveDesign, loadDesign, exportManufacture }` and nothing else,
  installed on mount and replaced idempotently on a re-mount.
- `getState()` is synchronous over the in-memory editor state and never throws (it returns the
  last known snapshot if the editor is mid-render). `savedDesigns` is refreshed via
  `GET /api/designs/list` on mount, after `saveDesign` and after `loadDesign`, sorted ascending
  by `designId`.
- `runPreview()` triggers the editor's own Run control, resolves
  `{ status: 'rendered', error: '' }` on the next render finish when no execution error is set,
  resolves `{ status: 'error', error }` when the editor's own run reports an execution error
  (RunFrame's `onRunCompleted({ hasExecutionError, errors })` is wired into the bridge, and
  `getState().previewStatus` / `previewError` reflect it), and
  resolves `{ status: 'error', error: 'timeout' }` at `TSCIRCUIT_PREVIEW_TIMEOUT_MS` = 15000 ms.
  It **never rejects**.
- `createDesign({ name?, code? })` and `editCode({ code })` apply to the editor's live
  in-memory workspace through the editor's own state (its `setLocalFiles` state setter and
  design-name state) and return the `FredoTscircuitEditorMutationResult` synchronously:
  `createDesign` opens a new design whose `index.tsx` is `code` when supplied (else the
  editor's own default code), and `editCode` replaces the main component file's text. A
  successful call records at most **one** pending undo snapshot (the newest change wins) —
  the pre-change design state plus the digest of the post-change editor state.
- `undoLastChange()` returns `true` and reverts the pending change **only** while the editor's
  live design state still equals the stored post-state digest; otherwise it clears the record,
  leaves the state untouched and returns `false`. The editor's own Undo keybinding
  (Ctrl/Cmd+Z in the code editor) calls `undoLastChange()` first and falls back to the
  editor's native undo when it returns `false`. `loadDesign` clears the pending snapshot;
  `saveDesign` leaves it valid.
- `saveDesign({ name? })` posts `POST /api/designs/save` and `loadDesign({ designId })` posts
  `POST /api/designs/load` through the wrapper's same-origin `/api` bridge; the backend
  methods **resolve, never reject**: a missing/non-running backend
  (`window.__FREDO_INSTALLED__.backend.state !== 'running'`) or a failed loopback call resolves
  `{ status: 'failed', detail: 'backend-unavailable' }`, a 404 load resolves
  `{ status: 'failed', detail: 'design-not-found' }`, invalid arguments resolve
  `{ status: 'failed', detail: 'invalid-arguments' }`, and a successful save/load resolves
  `{ status: 'performed', designId?, name? }`. `loadDesign` applies the returned design's files
  and name to the editor state. No external origin is contacted.
- `exportManufacture({ format? })` composes the ordered local fabrication file list from the
  retained `lastCircuitJson` (the last render's Circuit JSON) with the three bundled converters
  served through `globalThis.tscircuitDynamicImportResolver`: each Gerber entry as
  `gerber/<filename>`, then `bom.csv`, then `pick_and_place.csv`; `format` `all` (or omitted)
  selects all three groups and `gerber` / `bom` / `pnp` each select their own group only. A
  `format` that is not one of `all`, `gerber`, `bom`, `pnp` (or is not a string) resolves
  `{ status: 'failed', detail: 'unsupported-format' }`, and an absent/empty retained circuit
  JSON (or an empty composed file list) resolves `{ status: 'failed', detail: 'no-circuit' }` —
  neither writes anything. It generates an export id
  (`export-<base36 timestamp>-<8 lowercase base36 chars>`), POSTs
  `{ export_id, files: [{ path, content }] }` to `POST /api/exports/write` through the
  wrapper's same-origin `/api` bridge, and resolves
  `{ status: 'performed', exportId, files }` from the backend's 200 response. A
  missing/non-running backend, a non-OK response or a malformed response resolves
  `{ status: 'failed', detail: 'backend-unavailable' }`; invalid call arguments resolve
  `invalid-arguments`, and a converter failure resolves `handler-error`. It **never rejects**
  and contacts no external origin.

## Local backend routes (saved designs and fabrication export)

The package's local backend (`backend/tscircuit-backend.exe`, started by the host under the
`high-risk.local-backend` consent) serves the saved-design library and the fabrication-export
write route under the existing bearer-token / CORS / access-log contract; every write stays
inside the host-provided `FREDO_LOCAL_BACKEND_DATA_DIR`:

| Route | Request | Response | Effect |
|---|---|---|---|
| `POST /api/designs/save` | `{ "name"?: string }` (omitted → the working design's current name; blank → 400 `invalid_request`) | `200 { "design": { "design_id", "name", "updated_at", "file_count" } }` | writes `designs/saved/<designId>.json` from the working design's files; `designId` is the slug of the name (lowercase `[a-z0-9-]`, max 64); overwrites an existing saved copy with the same id |
| `GET /api/designs/list` | — | `200 { "designs": [ { "design_id", "name", "updated_at", "file_count" } ] }` | saved designs ordered ascending by `design_id` |
| `POST /api/designs/load` | `{ "design_id": string }` | `200 { "design": { "version", "id", "name", "files", "updatedAt" } }` | replaces the working design's files + name from `designs/saved/<design_id>.json`, rewrites `designs/default.json` and pushes `FILE_UPDATED` events; `400 invalid_request` for a missing/invalid id, `404 not_found` for an unknown saved copy |
| `POST /api/exports/write` | `{ "export_id": string, "files": [ { "path": string, "content": string } ] }` | `200 { "export": { "design_id", "export_id", "files", "file_count" } }` | validates the export id (`^[a-z0-9][a-z0-9-]*$`, ≤64 chars), the non-empty `files` list and every relative POSIX path before any directory creation or write, then writes each file under `exports/<designId>/<exportId>/<path>` (`designId` derived server-side from the working design's current name, fallback `default`); existing error envelope `unauthorized` 401 / `invalid_request` 400 / `not_found` 404 / `payload_too_large` 413 / `internal_error` 500 |

Saved copies live at `designs/saved/<designId>.json` beside the working design
`designs/default.json`; both carry the working design shape
`{ version, id, name, files, updatedAt }`. An export's files live under
`$FREDO_LOCAL_BACKEND_DATA_DIR/exports/<designId>/<exportId>/` inside the same host-provided
data directory. The existing editor save flow over `/api/files/*` is unchanged, and the
export write route is #3584's local-backend route under the existing #3504 consent.

## Bounded `code` payload-style disclosure in the order gate

The four editing actions are confirmed through the shipped order safety gate. The one
deliberate gate amendment for this slice makes a realistic circuit-code argument showable in
full before confirmation:

- a declared `code` argument is admitted up to **16 384 UTF-8 bytes** (`ORDER_RUN_MAX_CODE_BYTES`)
  and rendered **verbatim, never clipped**, in the confirmation's bounded payload-style
  disclosure — the same **ONE scroll region** the shipped `text` payload group uses
  (`maxHeight 132px`, vertical scroll), labelled **`The circuit code that will be applied`**,
  with the byte summary row and the exact-value hooks (`data-order-payload`,
  `data-order-payload-bytes`); the full string stays in the DOM;
- a `code` payload **over the bound** (or a non-string `code`) **refuses the run before the
  gate** with nothing executed and no confirmation shown (the shipped `unrenderable-args` /
  `over-budget` refusal sentence);
- the step's **other rendered arguments stay under 192 painted characters**
  (`ORDER_RUN_MAX_STEP_TEXT`): `code` is not printed in the `name: value` argument lines, so
  the bound covers only the remaining arguments (and `text`, which still renders as a line);
- **at most one payload-bearing step per run**, whether its payload argument is `text` or
  `code` (`second-payload`); `over-budget` still takes precedence;
- the `code` payload group has **no** terminal submit row (`data-order-submit`) and **no**
  session attribution (`data-order-session`); its empty and missing states carry the
  code-specific lines (`The circuit code is empty - nothing will be applied.` /
  `The circuit code did not arrive - there is nothing to apply.`);
- the shipped **`text` payload is unchanged** — same constants, label, submit row, session
  attribution, empty/missing lines and 192-painted-char bound — and every other gate invariant
  (closed risk vocabulary, user-minted single-use confirmation, offer schema, observe-only
  refusal, halt-on-first-failure, app-local rows) is preserved.

No host command, capability grant, `core:*` permission, CSP change, consent surface, new test
id or data attribute is added by the bounded disclosure.

## Read semantics and the named limitation

The two read actions are `risk: 'read'`: the shipped order gate grants a read with **no
confirmation dialog** and no grant minted or consumed, and a run of either action changes **no
design file and no persisted state** (the local backend's `/api/files/*` routes are not called
by the handler). A `performed`/`unchanged` read settles with the companion's
`Done - <label> in tscircuit Editor` sentence naming the action and the app. The four editing
actions are `changing` or `destructive`, and the export action `tscircuit.export.manufacture`
is `changing`, so they all pass through the confirmation gate.

**Named limitation:** the installed carrier's per-step outcome carries only `status` and
`detail`, and the host's `applyInstalledOutcomes` drops `detail` for a `performed`/`unchanged`
step, so a read's **content** does not travel in the settle sentence. It reaches the companion
on the **next bound turn** through the fresh app-mode context (the provider is invoked per
installed-agent report). For the same reason a performed export reports only
`{ status: 'performed' }`: its `exportId` and `files` are not carried in the outcome (they are
observable on disk under `exports/<designId>/<exportId>/` and in the local backend's access
log), and a failed export's `detail` token travels through the halt/settle path. No new
transport is added.

## Provenance and notices

The upstream editor is pinned at commit
`95769bbb4c13abfa9eab68f0b088ca11d571aa67` (https://github.com/tscircuit/tscircuit.com, MIT),
built by `scripts/tscircuit-app/build-tscircuit-app.mjs` with the patch set
`scripts/tscircuit-app/upstream.patch`. The editor control bridge (version 3: read half +
write/undo half + local fabrication export) is added to that patch set, and the three
fabrication converters `circuit-json-to-gerber`, `circuit-json-to-bom-csv` and
`circuit-json-to-pnp-csv` are bundled into the editor bundle (exact-pinned dependencies,
served through the shipped `globalThis.tscircuitDynamicImportResolver` seam, no external
request). Full provenance and notices live in `provenance.json`, the package `NOTICE`, and
`docs/THIRD_PARTY_NOTICES.md` §8; they are unchanged by this slice.
