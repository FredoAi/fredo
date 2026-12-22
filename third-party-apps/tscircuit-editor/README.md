# tscircuit Editor — third-party app package

The self-hosted tscircuit circuit editor as a Fredo third-party application (app id
`tscircuit-editor`, display name `tscircuit Editor`). The package ships the upstream
tscircuit.com editor bundle and its own local backend (Spec #3504); this README records the
package's companion-control contract: the six order actions it declares, its app-mode prompt
and live context, the editor control bridge (version 2: read half + write/undo half), and the
local backend's saved-design routes.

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
| `capabilities.orderActions` | the six rows below (two read + four editing) |

The editor core stays a third-party app behind #3463's warning and acknowledgement gate and
#3504's `high-risk.local-backend` consent. The companion-control surface described here adds
no host command, capability grant, `core:*` grant, CSP change, consent scope, event or general
file-write surface: every declared row is app-local, and the only writes (save/load) go
through the local backend under its existing consent, inside the host-provided data
directory.

## Declared order actions (`capabilities.orderActions`)

The package declares six order actions, in this declaration order: the two `read` rows then
the four editing rows. All six are app-local — none carries a `hostAction`, so each resolves
`mode: "local"`. The two `read` rows declare no `consequence`; a non-`read` row declares a
`consequence` unless it is `undoable`. The package declares **no export action** on this
slice.

| `id` | `label` | `risk` | `args` | `undoable` | `consequence` | `hostAction` |
|---|---|---|---|---|---|---|
| `tscircuit.design.read` | `Read the design` | `read` | `[]` | `false` | none | none |
| `tscircuit.preview.run` | `Run preview` | `read` | `[]` | `false` | none | none |
| `tscircuit.design.create` | `Create design` | `changing` | `name?`, `code?` | `true` | none | none |
| `tscircuit.code.edit` | `Edit circuit code` | `changing` | `code` (required) | `true` | none | none |
| `tscircuit.design.save` | `Save design` | `changing` | `name?` | `false` | `Replaces a previously saved copy of this design.` | none |
| `tscircuit.design.load` | `Load design` | `destructive` | `designId` (required) | `false` | `Replaces the design currently open; unsaved changes are lost.` | none |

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
six rows at `host` scope. When a request needs something these six actions do not cover, the
companion says plainly that the tscircuit editor cannot do that here and dispatches nothing.

The argument names are `name` (the design's display name), `code` (the circuit code text of
the main component file) and `designId` (a saved-design slug matching
`/^[a-z0-9][a-z0-9-]*$/`, at most 64 characters).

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
| any other id (never declared) | — | nothing | `{ status: 'refused', detail: 'action_not_declared' }` |

The closed detail-token set is `no-design`, `preview-error`, `editor-unavailable`,
`handler-error`, `invalid-arguments`, `design-not-found`, `backend-unavailable` and the
shipped `action_not_declared`. A missing bridge or missing bridge method answers
`{ status: 'refused', detail: 'editor-unavailable' }`; a thrown bridge call answers
`{ status: 'failed', detail: 'handler-error' }`; a validation refusal never calls the bridge.
A handler never responds twice, and no `hostAction` / `invoke` path exists for any row.

**Gate and confirmation.** The four editing rows are `changing` (`design.create`,
`code.edit`, `design.save`) or `destructive` (`design.load`): the shipped order gate requires
a matching user-minted confirmation before any `fredo-order-step` reaches this handler, shows
the action label, the bound app, the arguments and any declared consequence, and a declined
or cancelled run never invokes the bridge or writes the backend. A failed or refused step
halts the run with later steps recorded `not-run`. The handler adds no confirmation and no
authority of its own.

**Undo.** The host undo registry covers built-in runs only; for this installed app the
editor's own Undo command/keybinding calls the bridge's `undoLastChange()` first (see
below), so a confirmed `design.create` or `code.edit` is reverted through the editor's own
undo. `design.save` and `design.load` register no undo, and `design.load` clears the pending
undo snapshot.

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
bridge (published by the patched bundle and consumed only by `main.js`). Version 2 adds the
write/undo half; there is still **no export method**, no fabrication module, and no new
dependency or external network request:

```ts
const TSCIRCUIT_EDITOR_BRIDGE_GLOBAL = '__FREDO_TSCIRCUIT_EDITOR__';
const TSCIRCUIT_EDITOR_BRIDGE_VERSION = 2;
const TSCIRCUIT_PREVIEW_TIMEOUT_MS = 15000;

type FredoTscircuitBridgeFailure =
  | 'invalid-arguments' | 'design-not-found' | 'backend-unavailable' | 'handler-error';

interface FredoTscircuitEditorSavedDesign { designId: string; name: string }

interface FredoTscircuitEditorBridge {
  version: 2;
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
}
```

- `window.__FREDO_TSCIRCUIT_EDITOR__` is `{ version: 2, getState, runPreview, createDesign,
  editCode, undoLastChange, saveDesign, loadDesign }` and nothing else, installed on mount and
  replaced idempotently on a re-mount.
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

## Local backend saved-design routes

The package's local backend (`backend/tscircuit-backend.exe`, started by the host under the
`high-risk.local-backend` consent) serves the saved-design library under the existing
bearer-token / CORS / access-log contract; every write stays inside the host-provided
`FREDO_LOCAL_BACKEND_DATA_DIR`:

| Route | Request | Response | Effect |
|---|---|---|---|
| `POST /api/designs/save` | `{ "name"?: string }` (omitted → the working design's current name; blank → 400 `invalid_request`) | `200 { "design": { "design_id", "name", "updated_at", "file_count" } }` | writes `designs/saved/<designId>.json` from the working design's files; `designId` is the slug of the name (lowercase `[a-z0-9-]`, max 64); overwrites an existing saved copy with the same id |
| `GET /api/designs/list` | — | `200 { "designs": [ { "design_id", "name", "updated_at", "file_count" } ] }` | saved designs ordered ascending by `design_id` |
| `POST /api/designs/load` | `{ "design_id": string }` | `200 { "design": { "version", "id", "name", "files", "updatedAt" } }` | replaces the working design's files + name from `designs/saved/<design_id>.json`, rewrites `designs/default.json` and pushes `FILE_UPDATED` events; `400 invalid_request` for a missing/invalid id, `404 not_found` for an unknown saved copy |

Saved copies live at `designs/saved/<designId>.json` beside the working design
`designs/default.json`; both carry the working design shape
`{ version, id, name, files, updatedAt }`. The existing editor save flow over `/api/files/*`
is unchanged, and no export route or `exports/` directory exists on this slice.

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
actions are `changing` or `destructive`, so they always pass through the confirmation gate.

**Named limitation:** the installed carrier's per-step outcome carries only `status` and
`detail`, and the host's `applyInstalledOutcomes` drops `detail` for a `performed`/`unchanged`
step, so a read's **content** does not travel in the settle sentence. It reaches the companion
on the **next bound turn** through the fresh app-mode context (the provider is invoked per
installed-agent report). No new transport is added.

## Provenance and notices

The upstream editor is pinned at commit
`95769bbb4c13abfa9eab68f0b088ca11d571aa67` (https://github.com/tscircuit/tscircuit.com, MIT),
built by `scripts/tscircuit-app/build-tscircuit-app.mjs` with the patch set
`scripts/tscircuit-app/upstream.patch`. The editor control bridge (version 2: read half +
write/undo half) is added to that patch set — no new third-party dependency is bundled and no
converter dependency is added. Full provenance and notices live in `provenance.json`, the
package `NOTICE`, and `docs/THIRD_PARTY_NOTICES.md` §8; they are unchanged by this slice.
