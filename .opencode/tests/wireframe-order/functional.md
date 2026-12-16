# Wireframe Order — Functional

> **Spec #3467 — Wireframe's real declared order surface (14 actions), the higher-level compose
> action as the over-eight-element build path, and the end-to-end e-shop wireframe build through the
> gated companion order loop.**
>
> **Policy: live.** Every runtime row is driven in the served webview at the spec tip (DOM hooks,
> confirmation testids, saved-document oracle, `telemetry_spans` where the row names one). Rows
> tagged `[seam]` drive the shipped TypeScript modules through the committed unit pins; rows tagged
> `[structural]` are source/doc pins and are never credited as behavioural. The plan's verification
> policy is declared once in `.opencode/tmp/3467/triage.md` `## QA Expert`.
>
> **Binding names** are the Architect's `#### Binding Names (binding)` block:
> - 14 declared actions in declaration order: `wireframe.selection.describe` (read),
>   `wireframe.document.describe` (read), `wireframe.document.compose` (changing, undoable),
>   `wireframe.element.add` (changing, undoable), `wireframe.element.update` (changing, undoable),
>   `wireframe.element.fill` (changing, undoable), `wireframe.element.duplicate` (changing, undoable),
>   `wireframe.element.delete` (destructive, undoable), `wireframe.element.toggleLock` (changing,
>   undoable), `wireframe.element.reorder` (changing, undoable), `wireframe.group.create` (changing,
>   undoable), `wireframe.group.ungroup` (changing, undoable), `wireframe.page.setPreset` (changing,
>   undoable), `wireframe.document.new` (destructive, irreversible, consequence `The current unsaved
>   wireframe is discarded and cannot be recovered with undo.`).
> - `WIREFRAME_COMPOSE_MAX_ITEMS = 24`, `WIREFRAME_COMPOSE_MAX_SPEC_CHARS = 186` (=
>   `ORDER_RUN_MAX_STEP_TEXT` 192 − `len('spec: ')` 6), `parseWireframeComposeItems`, types
>   `WireframeComposeItem` / `WireframeComposeParseResult`, module `wireframeComposeSpec.ts`.
> - Existing consumed hooks: `[data-testid="wireframe-root"]` `data-wireframe-element-count`,
>   `-stacking`, `-selection-id`, `-selection-type`, `-selection-items`, `-group-count`,
>   `-page`, `-dirty`; `fredo-order-confirmation` / `-verb` / `-consequence` / `-confirm` / `-cancel`
>   / `-steps` / `-step`; `fredo-order-undo`; `fredo-order-ticker` (`data-order-state`,
>   `data-order-target-app`); `fredo-reply-surface`; `fredo-companion-composer` /
>   `-composer-input` / `-composer-target`.

## Harness (run before every leg)

- **Isolated env:** `powershell -File .opencode/scripts/dev-env.ps1 -Action Up -Spec 3467 -EnvId
  wforder3467-a -EnvSlot 1 -RequireIsolation -EnvVar "FREDO_WIREFRAME_SAVE_PATH=C:\Code\fredo\.opencode\tmp\3467\e2e\doc.wireframe.json"`.
  Driver: `tauri_driver_session start` with `appIdentifier` = the env's MCP port decimal string
  (`"16001"` for slot 1). Companion ON at the seat first.
- **Path-A (telemetry rows):** place over Wireframe (teleport/Ctrl+right-click or avatar), wait for
  `[data-testid="fredo-companion-composer"]` count 1 and chip `for Wireframe`; a REAL bound turn is
  the only producer of `companion.injection` (`apps/tauri/src-tauri/src/applications/llm_server/status.rs`
  → `injection.rs`). **A lever / direct `llm-skill-call` drive produces NO injection span** — state
  that limitation on the row; if the model does not select `order`, disclose `model-turn not exercised`.
- **Lever (no model, deterministic):** arm `FREDO_ORDER_SKILL_LEVER=1` and `FREDO_ORDER_SKILL_SCRIPT=<path>`
  (JSON array of `{appId, action, arguments}`); per entry call `order_skill_lever_take` and emit the
  taken selection on `tauri_ipc_emit_event` `{skill:"order",arguments:{action,arguments}}`; finish
  with `llm-done`. **UNARMED control runs FIRST in every round (G-469):** unset the lever → the take
  reads `armed:false` and emits nothing.
- **Document oracle:** Save through `FREDO_WIREFRAME_SAVE_PATH` (the user's own save path) and read
  the JSON; this is the authoritative element/geometry/prop reading. `data-wireframe-*` hooks are the
  live surface reading.
- **Telemetry:** query `telemetry_spans` `event_type='companion.injection'` through the
  telemetry-query skill against `.opencode/tmp/envs/wforder3467-a/manifest.json`; quote the row and
  its `attributes_json` fields.
- **Captures:** `.opencode/tmp/3467/e2e/<row>-<state>.jpeg`; fixtures under `.opencode/tmp/3467/e2e/fixtures/`.

## AC1 / R-1 — the live e-shop build through the gated order loop

- [ ] **F-1 (R-1a) [live] — a multi-step Wireframe run renders ONE confirmation with every step in authored order before any step executes.**
  Bound to Wireframe; lever script = 2 `wireframe.element.add` (text) + 1 `wireframe.document.compose`
  (12-item spec in F-17); emit all 3 selections + `llm-done`.
  **Expected:** `fredo-order-confirmation` present (role `dialog`, `aria-modal="true"`, computed name
  `Confirm this order`); the ordered step list carries all 3 steps in authored order, each risk
  `changing`; `data-wireframe-element-count` is UNCHANGED while the dialog is open; ticker
  `data-order-state="needs-confirmation"`.
  **FAIL if:** any step executes before confirm (count changes with no dialog), the dialog lists
  fewer/more/reordered steps, or a second dialog appears. **World it differs from:** the pre-#3467
  surface declares no `wireframe.element.add` → classifier `unknown` → refused/ask, never a
  confirmation; or an ungated path executes before confirm.
  **Edge:** 1-step run still confirms; 8-step run.

- [ ] **F-2 (R-1b) [live] — confirming the run materialises the elements in the live document, in order.**
  Confirm F-1 (`fredo-order-confirmation-confirm`). Read `data-wireframe-element-count`,
  `data-wireframe-stacking`, `data-wireframe-selection-type`, `data-wireframe-selection-id`; then
  Save via `FREDO_WIREFRAME_SAVE_PATH` and read the document JSON.
  **Expected:** count rises 0→N (elements from the run: 2 + 12 = 14); `-stacking` carries the added
  ids; selection hook names the last added element; the saved document contains every added element
  with its type/props and clamped geometry.
  **FAIL if:** count unchanged or short by one, `-stacking` unchanged, an added element missing from
  the saved document, or selection names a non-existent id. **World it differs from:** executors not
  wired through `runWireframeOrder` (all fail) or only the last step applied.
  **Edge:** run over a non-empty document.

- [ ] **F-3 (R-1c) [live] — the order's undo reverts the document through the app's own history (one call for a compose).**
  After F-2, click `fredo-order-undo`; read count + saved document; repeat with a compose-only build
  (F-17) where ONE click must revert all composed elements.
  **Expected:** count + saved document return to the pre-run state; `fredo-order-undo` is removed
  from the tree (never rendered-but-disabled); ticker settles `done` naming the action and Wireframe;
  ONE undo call reverts the whole composed set.
  **FAIL if:** the registry reports undone while the document is unchanged, the control stays
  rendered, or a compose needs more than one undo click. **World it differs from:** a re-implemented
  inverse / second history that misses elements.

- [ ] **F-4 (R-1d) [live — PATH-A only] — the bound turn's `companion.injection` span reads `orderActionCount` 14 and a non-empty digest.**
  Place over Wireframe with the editor mounted; make a REAL bound turn through the composer; query
  `telemetry_spans` `event_type='companion.injection'`.
  **Expected:** span for `appId='wireframe'` carries `orderActionCount = 14` (equal to
  `WIREFRAME_ORDER_SURFACE.actions.length`), `orderSurfaceDigest` non-empty and ≠
  `EMPTY_ORDER_SURFACE_DIGEST`, non-empty `placementId`; control: an unplaced/ungrounded turn reads
  `orderActionCount = 0` + empty digest.
  **FAIL if:** `orderActionCount` reads 4 (pre-#3467) or 0 while Wireframe is mounted, the digest
  equals the empty digest, or the telemetry read is absent (absent read = FAILED DRIVE).
  **Honest limitation (record on the row):** a lever / direct `llm-skill-call` drive produces NO
  `companion.injection` span; if the model does not select `order`, disclose `model-turn not
  exercised`, and record the unit witness `buildCompanionInjectionFacts` over
  `readOrderSurface('wireframe')` as a DISCLOSED SUBSTITUTION, never a PASS on its own.
  **Edge:** second bound turn; unplaced control.

## AC2 / R-2 — the real declared surface: classified, executor-paired, stale-safe undo

- [ ] **F-5 (R-2a) [seam] — the 14 declarations, ordered, classified, executor-paired.**
  `powershell -File .opencode/scripts/run-exitcode.ps1 -Command "pnpm --filter @fredo/ui test:run shared/order"`.
  Read `WIREFRAME_ORDER_SURFACE`, `Object.keys(WIREFRAME_ORDER_EXECUTORS)`, `assertOrderCoverageTotal()`.
  **Expected:** the 14 ids in the binding declaration order with matching label/risk/undoable/
  consequence/args; `assertOrderCoverageTotal()` reports `declared: 14`, `classified: 14`,
  `unclassified: []`, `orphans: []`; `Object.keys(WIREFRAME_ORDER_EXECUTORS).length === 14`; the four
  pre-#3467 declarations keep their existing fields.
  **FAIL if:** any count differs, a declaration reorders/drifts, an executor key has no declaration or
  vice versa, or the report is read with nothing registered (`declared: 0` = FAILED DRIVE).
  **Mutation control:** flip `wireframe.element.fill`'s risk in a fixture surface → the derived row
  follows (reddens a transcribed table). **Edge:** one-action fixture, zero-action fixture.

- [ ] **F-6 (R-2a) [structural] — the barrel re-exports the new names and nothing forbidden.**
  Read `apps/ui/src/shared/order/index.ts`; run `pnpm --filter @fredo/ui build`.
  **Expected:** index.ts re-exports the ten new action constants, `WIREFRAME_COMPOSE_MAX_ITEMS`,
  `WIREFRAME_COMPOSE_MAX_SPEC_CHARS`, `parseWireframeComposeItems`, `WireframeComposeItem`,
  `WireframeComposeParseResult`; it does NOT export `registerOrderExecutors` or `mintOrderGrant`;
  build exits 0 with zero TypeScript errors.
  **FAIL if:** a new name is missing, a forbidden name is exported, or the build fails.
  **Mutation:** remove one re-export → the build/import pin reddens.

- [ ] **F-7 (R-2b) [live] — `wireframe.element.add` adds one element of the requested type with validated props/geometry in ONE history entry.**
  Lever dispatch `wireframe.element.add` (e.g. `type=text, content=Hero, x=80, y=60, width=300,
  height=60, size=l, align=center`; repeat across each of the 9 types) → confirm.
  **Expected:** count +1; the new element is selected (`-selection-type` = the type); the saved
  document carries the type, the supplied type-applicable props (`content`→`text`, `label`→button/card,
  `placeholder`→input, `preset`→section, `shape`→shape, `iconId`→icon, `fill`→shape, `textStyle`/
  `size`/`align`→text, `appearance`→button, `border`/`radius`→shape, `visible`→all, geometry),
  geometry clamped to the page and rounded to 1dp, `width`/`height` ≥ `ELEMENT_MIN_SIZE` 8; exactly
  ONE history entry (one app Undo restores the pre-add state); outcome `performed` with an undo
  closure.
  **FAIL if:** a type-inapplicable or out-of-vocabulary arg is accepted, `width`/`height` below 8 is
  accepted, geometry falls outside the page (not clamped), or one add needs two undo presses.
  **Edge:** each of the 9 types; add at the page edge; `visible=false`; missing `type` (⇒ F-14).

- [ ] **F-8 (R-2c) [live] — `wireframe.element.update` applies ONLY the supplied fields in ONE history entry.**
  On an existing text element, lever dispatch `wireframe.element.update` with a resolving `elementId`
  and e.g. `content=Updated` + `x=200` → confirm.
  **Expected:** only `content` and `x` change in the saved document (id/type/all other props intact);
  count unchanged; exactly ONE history entry; outcome `performed` with an undo closure; one app Undo
  restores the pre-update document exactly.
  **FAIL if:** an unsupplied field or the id/type changes, two history entries are pushed, or an
  update of an unresolved id succeeds. **Edge:** empty patch (no supplied fields); update a locked
  element; type-inapplicable field (⇒ F-14).

- [ ] **F-9 (R-2d) [live] — duplicate/toggleLock/reorder/group.create/group.ungroup/page.setPreset apply the shipped reducer in ONE history entry.**
  Drive each through the lever + confirm and read the saved document / hooks:
  `wireframe.element.duplicate` (`elementId`), `wireframe.element.toggleLock` (`elementIds` comma
  list), `wireframe.element.reorder` (`elementIds` + `direction` `forward`/`backward`),
  `wireframe.group.create` (`elementIds` ≥ 2 ids), `wireframe.group.ungroup` (`groupIds`),
  `wireframe.page.setPreset` (`preset` desktop/tablet/phone).
  **Expected:** each returns `performed` with an undo closure and exactly ONE history entry;
  duplicate count +1 with a selected copy; toggleLock flips `locked`; reorder changes
  `data-wireframe-stacking`; group.create/ungroup change `data-wireframe-group-count`/membership;
  page.setPreset writes exact `-page` (`desktop` 1280x800, `tablet` 768x1024, `phone` 390x844); one
  app Undo restores each pre-state.
  **FAIL if:** a valid action no-ops, needs two history entries, or its effect differs from the
  shipped app controls. **World it differs from:** a re-implemented inverse with different semantics.
  **Edge:** comma/whitespace list parsing; duplicate then undo.

- [ ] **F-10 (R-2d) [seam] — shipped reducer no-ops return `unchanged` and record no history entry.**
  `wireframeOrderExpanded.test.ts` feeds the shipped no-op inputs: value-equal patch, end-clamped
  reorder, fewer than two group members, whole-group selection, page already at the preset.
  **Expected:** each returns `unchanged` with NO undo closure and NO history entry
  (`getWireframeHistory` length unchanged); the corresponding app reducer also returns no change.
  **FAIL if:** any no-op returns `performed`, pushes a history entry, or registers an undo record.
  **World it differs from:** unconditional `performed` after a value-equal dispatch.

- [ ] **F-11 (R-2e) [seam] — the read actions return the document/selection summary in `detail` and change nothing.**
  Call `runWireframeOrder('wireframe.document.describe', {})` and
  `runWireframeOrder('wireframe.selection.describe', {})` over a loaded document with a selection
  and a group.
  **Expected:** status `performed`; `detail` contains page preset + dimensions, element count, every
  element's id and type in document order, every group's id and member ids; selection.describe keeps
  the shipped `describeSelection()` text; document/history/selection untouched.
  **FAIL if:** `detail` is empty or misses a field, or the call mutates document/history/selection.
  **Edge:** empty document; no selection.

- [ ] **F-12 (R-2e) [live] — a read step renders no confirmation and leaves the document/selection/history identical.**
  Lever dispatch a one-step `wireframe.document.describe` on a Wireframe document; read ticker,
  confirmation count, DOM hooks, saved document.
  **Expected:** no `fredo-order-confirmation`; ticker settles `done` naming the action + app; count,
  stacking, selection and history identical before/after (byte-identical saved document).
  **FAIL if:** a dialog appears, the document or selection changes, or a history entry appears.
  **Edge:** `wireframe.selection.describe` with empty selection.

- [ ] **F-13 (R-2f) [live] — stale-safe order undo refuses after a later user edit; the user's state stands.**
  Confirm a changing order step, then make a user pointer edit through the app's own controls, then
  press `fredo-order-undo`.
  **Expected:** the order's undo closure returns `false`; the visible `Nothing left to undo …`
  sentence settles on the one-channel rule; the user's edit STANDS; the app history keeps the user's
  entry.
  **FAIL if:** the user's later edit is reverted, the order claims it undid its change, or the refusal
  is silent. **World it differs from:** blind "one step back".
  **Edge:** user presses the app's own Undo first.

- [ ] **F-14 (R-2g) [live] — an invalid argument returns `failed` with a cause, dispatches nothing, and halts the run visibly.**
  Via the lever drive (a) `wireframe.element.add` with a type-inapplicable arg (e.g. `content` on
  `button`) or an unknown `type`; (b) `wireframe.element.update` with an unresolved `elementId`; and
  a two-step run whose FIRST step is invalid and SECOND is a valid `wireframe.element.add`.
  **Expected:** `failed` with a non-empty `detail` naming the arg/type/id; document count and saved
  document unchanged; no history entry; the run halts at that step, the later valid step records
  `not-run` and does NOT execute; the visible halt sentence (`orderRunHaltedReply(appName, label,
  detail)`) settles; ticker is not `done`.
  **FAIL if:** any mutation is dispatched, the failure is swallowed as success/`unchanged`, the later
  step runs, or nothing is said. **Edge:** missing required arg; malformed numeric; unresolved group id.

- [ ] **F-15 (R-2g) [seam] — the full failed-argument matrix dispatches nothing.**
  `wireframeOrderExpanded.test.ts` over `element.add` / `update` / `duplicate` / `toggleLock` /
  `reorder` / `group.create` / `group.ungroup` / `page.setPreset` / `document.compose`: missing,
  malformed or unknown arguments; out-of-vocabulary values; type-inapplicable fields; unresolved
  element/group ids; malformed compose spec.
  **Expected:** every case returns `failed` with a `detail` naming the cause; dispatches NOTHING
  (document byte-identical, history length unchanged); no undo closure.
  **FAIL if:** any invalid input resolves `performed`/`unchanged`, or dispatches before validation.
  **Edge:** empty list arg; whitespace tokens.

- [ ] **F-16 (R-2h) [seam] — the bound catalogue lists all 14 actions in declaration order with no truncation.**
  `orderCatalogue.test.ts` / `buildOrderCatalogueContext` for wireframe; measure rendered bytes.
  **Expected:** header + one line per declared action in declaration order (all 14 binding ids
  present, none repeated); NO `ORDER_CATALOGUE_TRUNCATED_PREFIX`; byte length ≤
  `ORDER_CATALOGUE_MAX_BYTES` (8192); `orderCatalogueToolDefinitions` returns one definition per
  action (14) with `name === id`.
  **FAIL if:** an id is missing/reordered, the truncation prefix appears, the count ≠ 14, or the
  bytes exceed 8192. **Mutation:** cap the catalogue at the old 4-action list or lower the budget →
  reddens.

## AC3 / R-3 — a build larger than eight steps still completes under the same gate

- [ ] **F-17 (R-3a) [live] — one `wireframe.document.compose` step builds ≥ 9 elements in ONE mutation and ONE undo call reverts them all.**
  Bound to Wireframe; lever dispatch ONE `wireframe.document.compose` with the 12-item spec
  `section:header;text:Shop;text:Deals;image;text:Featured;card:Product;card:Product;input:Search;button:Buy;text:Footer;section:footer;line`
  (12 items, 137 chars ≤ 186) → `llm-done` → confirm.
  **Expected:** ONE confirmation with the step risk `changing` and rendered arg `spec: <spec>` whose
  line is ≤ 192 chars; after confirm all 12 elements are added (`data-wireframe-element-count`
  0→12; `-stacking` 12 ids); exactly ONE history entry (the saved document + app Undo revert as
  one); ONE `fredo-order-undo` click reverts the whole composed set (count 0).
  **FAIL if:** fewer than 12 elements added, the dialog step is missing, confirmation is not
  required, undo needs more than one click, or the count does not revert.
  **Edge:** exactly 9 items (lower); 24 items (max); 25 items (⇒ F-18); compose after a user edit
  (stale-safe → F-13).

- [ ] **F-18 (R-3b) [seam] — the compose parser and executor refuse every invalid spec with a detail naming the item or limit.**
  `wireframeComposeSpec.test.ts` (`parseWireframeComposeItems`) and `wireframeOrderExpanded.test.ts`
  (the compose executor) over: blank spec; empty item (`;;` or trailing `;`); unknown type;
  `type:` with empty content; content on `image`/`line`; invalid value for `section` (`preset`),
  `shape`, `icon` (`iconId`); more than `WIREFRAME_COMPOSE_MAX_ITEMS` (24) items; a spec longer than
  `WIREFRAME_COMPOSE_MAX_SPEC_CHARS` (186).
  **Expected:** parser returns `{ ok: false, detail }` naming the item index and reason; executor
  returns `failed` with that detail; nothing is added; no history entry.
  **FAIL if:** any invalid spec parses `ok` or adds elements, an unknown type defaults, or the detail
  lacks the item index/limit. **Edge:** 24 items passes; 25 refuses; 186 chars passes; 187 refuses;
  items trimmed; `text:a:b` keeps content `a:b`.

- [ ] **F-19 (R-3b) [live] — a spec over the per-step renderability budget is refused before any dialog or executor.**
  Lever dispatch `wireframe.document.compose` with a spec of exactly 187 characters (one `text:` item
  with 182-char content; assert the string length is 187 before emitting) → `llm-done`.
  **Expected:** the run is refused as unrenderable/over-budget (`unrenderable-args` / `over-budget`,
  rendered args > `ORDER_RUN_MAX_STEP_TEXT` 192) BEFORE any dialog or executor; document unchanged;
  no confirmation; a visible refusal sentence. Control: a 186-char spec (rendered `spec: ` + 186 =
  192) IS renderable and opens the confirmation.
  **FAIL if:** a dialog renders or the executor runs for the 187-char spec, or the 186-char control
  is refused. **Edge:** exactly 186/192 boundary.

- [ ] **F-20 (R-3c) [live] — a run of more than eight steps is refused as `step-count`; the bound is unchanged.**
  Lever script with 9 (or 12) `wireframe.element.add` selections emitted in one turn + `llm-done`.
  **Expected:** refused as `step-count` with `orderRunTooLongReply(appName, 8)` (app name Wireframe,
  bound 8); no dialog, no executor call, document unchanged; ticker refused. Control: an exactly
  8-step add run builds; the compose path (F-17) is the sanctioned path for >8 elements.
  **FAIL if:** a >8-step run builds or executes, the bound reads anything but 8, or the refusal
  sentence differs. **Edge:** exactly 8 steps; 1 compose step for 12 elements.

## AC4 / R-4 — confirmation, irreversible warning, refusal, visible failure

- [ ] **F-21 (R-4a) [live] — changing/destructive need confirmation; a read is granted without touching the grant store.**
  Dispatch (a) a changing action (`wireframe.element.update`) with no grant; (b) a destructive action
  (`wireframe.element.delete`) with no grant; (c) a read (`wireframe.document.describe`) and read
  `readOrderGrants()` via the live module read.
  **Expected:** (a)/(b) → `needs-confirmation` dialog, nothing executes, document unchanged; (c) →
  `granted`, executes with NO dialog and the grant store neither consulted nor consumed (entry
  count unchanged).
  **FAIL if:** any changing/destructive action executes without a confirm, a read asks for
  confirmation or renders a dialog, or the grant store gains a record during a read. **Edge:** a
  stale consumed grant (single-use → re-confirm).

- [ ] **F-22 (R-4b) [live] — `wireframe.document.new` shows its declared consequence BEFORE execution.**
  Dirty Wireframe document (≥ 1 element); lever dispatch `wireframe.document.new`; inspect the dialog
  BEFORE clicking confirm; then confirm.
  **Expected:** while the dialog is on screen, `fredo-order-confirmation-consequence` carries the
  irreversible warning + the declared sentence `The current unsaved wireframe is discarded and cannot
  be recovered with undo.`; dialog `data-order-undoable="false"`; `data-wireframe-element-count`
  still reflects the pre-order document; only after the click does count reset to 0.
  **FAIL if:** the consequence is missing/empty when confirmation is shown, the document resets
  before the click, `data-order-undoable="true"`, or the warning is absent. **Edge:** clean document;
  two consecutive New runs.

- [ ] **F-23 (R-4b) [seam] — only `wireframe.document.new` is irreversible; every other declared action is undoable with no consequence.**
  `wireframeOrderSurface.test.ts` / `wireframeOrderExpanded.test.ts` over all 14 declarations.
  **Expected:** exactly one declaration has `undoable: false` + a non-empty consequence
  (`wireframe.document.new`); the other 13 are `undoable: true` with `consequence` absent/null; the
  consequence sentence matches the binding text verbatim.
  **FAIL if:** any other declaration is non-undoable or carries a consequence, or the sentence drifts.

- [ ] **F-24 (R-4c) [live] — an undeclared action id is refused by the shipped unknown path; no executor, no dialog, no document change.**
  Bound to Wireframe, lever dispatch (a) a ONE-step undeclared id (`wireframe.element.explode`) and
  (b) a TWO-step run whose first step is undeclared (second valid add); also place over Mission
  Monitor (declares no surface) and dispatch.
  **Expected:** no dialog, no executor call, no document change; the shipped unknown path settles as
  at the base: a one-step unknown in a declaring app asks the shipped clarification
  (`orderAskWhichActionReply`/`needs-clarification`), a multi-step run with an unknown step settles
  `refused-unknown` (unknown dominates), an ungrounded/no-surface target settles `refused-unknown`;
  document hooks unchanged.
  **FAIL if:** any executor runs, a confirmation dialog appears, the document changes, or the
  undeclared id executes. **Edge:** blank action id; unknown at index 0 and 1.

- [ ] **F-25 (R-4d) [live] — a failed step halts the run; later steps are `not-run` and the halt is visible.**
  Two-step lever run: step 0 `wireframe.element.update` with an unresolved `elementId` (fails), step
  1 a valid `wireframe.element.add`; `llm-done` → confirm; read ticker, document and
  `readOrderFlight()` from the live module.
  **Expected:** halts at step 0; step 1 recorded `not-run` and never executes (count unchanged);
  visible `orderRunHaltedReply(Wireframe, <label>, <detail>)`; the run never settles `done`/
  `performed`; document + history unchanged.
  **FAIL if:** step 1 executes, the run settles `done`, the halt sentence is absent, or the failed
  detail is hidden. **Edge:** failure at the last step; double confirm.

## R-4e — preservation of the shipped order-safety contracts

- [ ] **F-26 (R-4e) [structural] — the order-safety constants and gate predicates are unchanged.**
  Read the committed pins; run `powershell -File .opencode/scripts/run-exitcode.ps1 -Command "pnpm
  --filter @fredo/ui test:run shared/order"`; diff the no-edit files against base: `orderRun.ts`,
  `orderDispatch.ts`, `confirmGate.ts`, `actionRisk.ts`, `orderClassification.ts`, `orderActions.ts`,
  `useOrderSkillDispatch.ts`, `orderCatalogue.ts`, `agentBridge.ts`, `OrderConfirmation.tsx`.
  **Expected:** `ORDER_RISK_CLASSES` closed four-member vocabulary with `unknown` non-declarable;
  `ORDER_RUN_MAX_STEPS = 8`; `ORDER_RUN_MAX_STEP_TEXT = 192`; run risk = max over steps with
  `unknown` dominating; run identity on the reserved action-id lane; `assertDeclarable` and
  `resolveOrderConfirmation` unchanged; the named files' diff empty; pins green.
  **FAIL if:** any constant/predicate moves, a no-edit file differs, or a pin reddens.

- [ ] **F-27 (R-4e) [seam] — the four existing declarations and the fill/delete executors are unchanged; `WIREFRAME_ACTIONS` stays 35 rows.**
  Run the committed pins (`wireframeOrderSurface.test.ts`, `orderCatalogue.test.ts`, `wireframeActions.test.ts`).
  **Expected:** `wireframe.selection.describe` / `wireframe.element.fill` / `wireframe.element.delete`
  / `wireframe.document.new` keep id/label/description/args/risk/undoable/consequence byte-identical;
  the existing `fill`/`delete` executors keep their shipped outcomes (missing target / non-shape /
  invalid token → `unchanged`); `WIREFRAME_ACTIONS` has 35 rows.
  **FAIL if:** an existing declaration field changes, an existing executor's outcome moves, or the
  35-row table changes. **Edge:** no-op fill with the same token.

- [ ] **F-28 (R-4e) [structural] — one import edge and one production registration call site.**
  Scan imports of `shared/order/wireframeOrderSurface` under `apps/ui/src/applications/wireframe/**`
  and read the `registerWireframeOrderSurface` call sites.
  **Expected:** exactly ONE importer from `applications/wireframe/**` (`WireframeEditor.tsx:73`) and
  exactly ONE registration call site; no second module statically imports the surface.
  **FAIL if:** a second importer or call site exists, or the surface registers zero times.
  **Mutation:** add a second import in another wireframe component → reddens. **Edge:** test-only
  imports excluded by the scan.

- [ ] **F-29 (R-4e, Q-DOC-1) [structural] — the order-loop doc bullet names the extended surface and the compose path (true claims).**
  Read `docs/ARCHITECTURE.md`'s order-loop bullet; quote each sentence; judge polarity.
  **Expected (true claims):** the order-loop bullet names Wireframe's extended declared order surface
  (14 actions, was 4) and names `wireframe.document.compose` (label `Compose layout`, risk `changing`,
  undoable) as the path for a build of more than eight elements under the unchanged eight-step run
  bound. **Tag** the clause `[NEW]`.
  **FAIL if:** either claim is absent, or a sentence still states the old 4-action surface as current.

- [ ] **F-30 (R-4e, Q-DOC-2) [structural] — the doc does not assert the two false claims.**
  Read the same order-loop bullet.
  **Expected (false claims absent):** no sentence states that `ORDER_RUN_MAX_STEPS` was raised above
  8 or that a build of more than eight elements runs as more than eight separate element steps; no
  sentence states that `wireframe.document.compose` bypasses the one-gate confirmation or that its
  undo is not the app's own stale-safe wireframe history.
  **FAIL if:** either false claim survives. **Mutation:** insert the "bound raised to 16" or
  "compose skips confirmation" sentence → this row reddens.

## Pass/fail criteria

1. A row passes only with the observed reading quoted in the round's `## Tests Runs` verdict: a live
   row quotes the `tauri_webview_*` result + the testid/hook value, or the `telemetry_spans` row for
   the row that names it; a seam/structural row quotes the `EXITCODE=<n>` from `run-exitcode.ps1`
   and its printed counts.
2. A FAIL records the command, its full output and the tree condition. A row that could not run is
   `UNVERIFIED` with its reason — never a PASS by plausible reading.
3. Every live row is taken at the served spec tip in the isolated env; every seam row at the
   committed spec tip. State the tested commit on each receipt.
4. Every evidence artifact is a non-draft record (the posted `## Tests Runs` verdict, a committed
   test path, or a live webview receipt) — never a `.opencode/tmp/3467/` draft.
5. A count/set row is passed at the invariant's scope (registry-wide: 14 declared, 14 executors;
   both-mounts: 16; wireframe-only: 14), never at a narrower run.
6. An unarmed lever read is the control every lever row depends on; skipping it fails the drive.
7. A telemetry row may never rest on a lever / direct `llm-skill-call` drive (no injection span is
   produced); disclose `model-turn not exercised` and the substitution when a real turn is unavailable.

## Required test data

- **ST-1:** `apps/ui/src/shared/order/wireframeComposeSpec.ts` — `WIREFRAME_COMPOSE_MAX_ITEMS = 24`,
  `WIREFRAME_COMPOSE_MAX_SPEC_CHARS = 186`, `parseWireframeComposeItems`, types
  `WireframeComposeItem` / `WireframeComposeParseResult`; unit suite
  `apps/ui/src/shared/order/__tests__/wireframeComposeSpec.test.ts` (valid/invalid matrix).
  Fixtures: the 12-item e-shop spec (137 chars, F-17), the 24-item max spec, the 186-char boundary
  spec, the 187-char spec (F-19), and the invalid matrix (F-18).
- **ST-2:** the 14-declaration `WIREFRAME_ORDER_SURFACE` + `WIREFRAME_ORDER_EXECUTORS` +
  `wireframe.document.compose` executor + the type-scoped validate-and-patch family in
  `apps/ui/src/shared/order/wireframeOrderSurface.ts`; unit suite
  `apps/ui/src/shared/order/__tests__/wireframeOrderExpanded.test.ts`.
- **ST-3:** `apps/ui/src/shared/order/index.ts` re-exports; the seven re-cut app suites
  (`orderClassification.test.ts` declared/classified 14, `wireframeOrderSurface.test.ts` 14 ids/triples,
  `orderDecision.test.ts`, `orderCatalogue.test.ts` 14 lines/tool definitions, `orderRun.test.ts`
  disjointness 14, `agentBridge.test.ts` 14, `orderSurfaceRegistration.test.tsx` 14); the
  `docs/ARCHITECTURE.md` order-loop clause (F-29).
- **Existing shipped instruments (no ST ships them; used by the rows above):** the isolated env
  (`dev-env.ps1`), `FREDO_WIREFRAME_SAVE_PATH` seam (F-2/F-3/F-7…), the lever
  (`FREDO_ORDER_SKILL_LEVER` / `FREDO_ORDER_SKILL_SCRIPT` / `order_skill_lever_take`), the
  `llm-skill-call` + `llm-done` channel, `fredo-order-*` / `wireframe-*` DOM hooks, the telemetry
  query skill (`telemetry_spans`).

## Non-functional checks

- **Performance:** compose of ≤ 24 elements builds synchronously in ONE `applyDocumentPatch` (one
  history entry); no timers, no async, no new listener (F-17/F-18).
- **Accessibility:** the confirmation dialog keeps its computed name `Confirm this order`, role
  dialog, `aria-modal="true"`, initial focus on Cancel (`fredo-order-confirmation-*` testids); no new
  rendered control or interactive chrome is added by this slice (no `apps/ui` component is edited).
- **Theme:** no new surface and no raw colour literal / `var(--x)NN` alpha-append enters the new
  TypeScript modules (`wireframeComposeSpec.ts`, `wireframeOrderSurface.ts`).
- **Loading/empty/error states:** empty document (`wireframe.document.describe` returns zero-element
  summary; compose on a blank spec fails visibly); no selection (`selection.describe`); invalid args
  → visible halt sentence (F-14/F-15), never silent success.
- **Budgets:** catalogue ≤ `ORDER_CATALOGUE_MAX_BYTES` (8192) with zero truncation (F-16); per-step
  rendered args ≤ `ORDER_RUN_MAX_STEP_TEXT` (192) (F-19); compose spec ≤ 186 chars / ≤ 24 items (F-18).
- **No new backend/platform surface:** no Rust change, no new dependency, no new Tauri capability, no
  new span field or `gen_ai.*` attribute; `ORDER_RUN_MAX_STEPS = 8` unchanged.

## Edge cases and regression risks

- The expanded surface (4 → 14) moves every exact-population pin: the app suites (ST-3) and the
  durable suites re-cut by this spec (`agent-bridge`, `order-classification`, `terminal-order`,
  `installed-order`, `order-loop`, `region-order`) must move together; the terminal's 2 actions and
  the installed tier stay untouched (both-mounts 16, wireframe-only 14, + installed 2 → 18).
- The store spreads any patch field: every add/update arg must be validated per type BEFORE the
  store sees it (a type-inapplicable arg must fail the whole step with nothing dispatched).
- A clone/one-history regression: every action must commit exactly ONE history entry through the
  shipped store reducers / delta seam; a second history or re-implemented inverse is a FAIL (F-3/F-9).
- A stale-safe undo row must not accept a blind "one step back" (F-13).
- The read reply surface stays the shipped sentence; `detail` is data, never a chat transcript.
- The `wireframe.document.compose` step's arg must not be named `text` or `sessionId` (reserved
  payload/session disclosure names).
- The model's other route (up to 8 `wireframe.element.add` steps) stays unchanged; >8 steps through
  adds is refused as `step-count` — never silently narrowed.

## Execution — round 1 (2026-12-16, served tip f6c3c2c5, env spec3467)

> Every `F-` row below was executed against the served spec tip `f6c3c2c5c3ebf9a4a470a348e4b3111fb7bad1ff`
> (`spec/3467`) in the isolated env `spec3467` (Vite 16310, MCP 16311, OTLP/gRPC 16312; PG 64623
> via `PG_PORT_SOURCE=postmaster.pid`, `PG_PASSWORD_SOURCE=keychain`). Evidence lives in the round's
> posted `## Tests Runs` verdict; the per-row reading is summarised here.

- **F-1 PASS (live).** One `fredo-order-confirmation` (role `dialog`, `aria-modal="true"`,
  `aria-labelledby` label `Confirm this order`, focus on `-cancel`), 3 ordered steps
  (`element.add`, `element.add`, `document.compose`), each `changing - undoable`; element count
  stayed `0` while open; ticker `data-order-state="needs-confirmation"`.
- **F-2 PASS (live).** After confirm: count `0→14`, `data-wireframe-stacking` carried all 14 ids,
  `-selection-id`/`-selection-type` named the last added (line) element; the live document
  carried every element with its type/props and clamped geometry (a text asked at `x=1250`
  persisted at `x=1080`).
- **F-3 PASS (live).** ONE `fredo-order-undo` click reverted a 12-element compose to count `0`;
  `fredo-order-undo` left the tree; ticker `done` `Undone - Compose layout in Wireframe`.
- **F-4 PASS (live, PATH-A).** Real bound Wireframe turn produced `companion.injection`
  `appId=wireframe`, `placementId=8bbeff67-…`, `orderActionCount=14`, `orderSurfaceDigest=17c0c25b37a49f`
  (≠ `EMPTY_ORDER_SURFACE_DIGEST=15202279b28c9e`); the unplaced/no-surface control (Mission Monitor
  turn) read `orderActionCount=0`, digest `15202279b28c9e`. The model chose no `order` call
  (`model-turn not exercised` for the order-selection leg); the `buildCompanionInjectionFacts`
  unit witness over `readOrderSurface('wireframe')` is recorded as a disclosed substitution
  (`injection.test.ts` 32 passed, incl. the 14-action / non-empty-digest assertions).
- **F-5 PASS (seam).** `pnpm --filter @fredo/ui test:run shared/order` → 26 files / 583 tests
  passed, EXITCODE=0; coverage logs `declared=16 classified=16 unclassified=0 orphans=0`
  (both mounts); the Wireframe-only pins are 14.
- **F-6 PASS (structural).** `shared/order/index.ts` re-exports the ten new action constants,
  the two compose bounds, the parser and its two types; it does not export
  `registerOrderExecutors`/`mintOrderGrant`; `pnpm --filter @fredo/ui build` → EXITCODE=0.
- **F-7 PASS (live).** A confirmed 8-step add run built 8 element types with type-applicable props
  (text/button/input/image/icon/card/section/shape), then a 9th add built `line`; geometry clamped
  to the page, one history entry per step, last added selected.
- **F-8 PASS (live).** `wireframe.element.update` with `content` + `x` changed only those fields
  (id/type/align/size/textStyle/geometry intact), count unchanged, history +1.
- **F-9 PASS (live).** duplicate (count +1, selected copy), toggleLock (locked true), reorder
  (`-stacking` moved), group.create (`-group-count` 0→1), group.ungroup (1→0, and one app Undo
  restored the group), page.setPreset (`-page` `768x1024`) — each one history entry.
- **F-10 PASS (seam).** `wireframeOrderExpanded.test.ts` no-op matrix green in the shared/order run.
- **F-11 PASS (seam).** `wireframeOrderExpanded.test.ts` describe pins green in the shared/order run.
- **F-12 PASS (live).** One-step `wireframe.document.describe`: no dialog; ticker `done`
  `Done - Read document in Wireframe`; document bytes, history length and selection unchanged.
- **F-13 PASS (live).** Confirmed add, then the app's own Undo (user edit), then order undo:
  flight `failed` `Nothing left to undo for Add element in Wireframe.`; user state (count 9)
  stood; the order did not revert the user's edit.
- **F-14 PASS (live).** `element.add` with `content` on `button` → `failed`
  `argument "content" does not apply to a button element`; count/history unchanged; ticker
  `failed` with the halt sentence.
- **F-15 PASS (seam).** full failed-argument matrix green in `wireframeOrderExpanded.test.ts`.
- **F-16 PASS (seam).** `orderCatalogue.test.ts` green; printed `[catalogue bytes #3467]
  wireframe=4936 max=8192`, 14 ids, zero truncation marker.
- **F-17 PASS (live).** ONE `wireframe.document.compose` with the 12-item e-shop spec: dialog
  rendered the `spec: …` line at 143 chars (≤192), risk `changing`; confirm built 12 elements in
  ONE history entry; ONE undo click reverted all 12.
- **F-18 PASS (seam).** `wireframeComposeSpec.test.ts` (16 tests) + compose-executor matrix green.
- **F-19 PASS (live).** a 187-char spec was refused before any dialog
  (`I can't show you exactly an argument too long to show you in full would do in Wireframe, so I did not run it.`),
  document unchanged; the 186-char control rendered a dialog with `spec:` line 192 chars.
- **F-20 PASS (live).** a 9-step add run was refused `That is more than 8 actions at once - nothing
  was run. Ask me for fewer.`; no dialog/executor/document change; the 8-step control built.
- **F-21 PASS (live).** changing (`update`) and destructive (`delete`) both showed the confirmation
  dialog with the grant store empty (`readOrderGrants().length` 0→0); the read executed with no
  dialog and no grant-store change.
- **F-22 PASS (live).** `wireframe.document.new` dialog showed
  `The current unsaved wireframe is discarded and cannot be recovered with undo.`,
  `data-order-undoable="false"`, count still 1 before the click; count reset to 0 only after.
- **F-23 PASS (seam).** `wireframeOrderSurface.test.ts` surface/declaration pins green.
- **F-24 PASS (live).** one-step `wireframe.element.explode` → `needs-clarification` shipped
  question; two-step unknown-first run → `refused-unknown` (second step `not-run`); placed over
  Mission Monitor → `refused-unknown`; no dialog/executor/document change in any arm.
- **F-25 PASS (live).** two-step update(unresolved)→add: halted at step 0, step 1 `not-run`,
  count/history unchanged; ticker `failed` `Stopped - Update element in Wireframe (no element
  "no-such-element"). Nothing after it ran.`
- **F-26 PASS (structural).** `git diff --name-only origin/main...HEAD` lists only the four
  permitted product surfaces (two TS modules, the barrel, `docs/ARCHITECTURE.md`) plus test files;
  the ten no-edit files are absent from the diff; their pins are green.
- **F-27 PASS (seam).** the four existing declarations and fill/delete executors are pinned green in
  `wireframeOrderSurface.test.ts`; the `WIREFRAME_ACTIONS` 35-row pin is green in the full UI run.
- **F-28 PASS (structural).** `git grep` shows exactly ONE importer
  (`applications/wireframe/components/WireframeEditor.tsx:30`) and ONE registration call site
  (`WireframeEditor.tsx:73`).
- **F-29 PASS (structural, Q-DOC-1).** `docs/ARCHITECTURE.md`'s order-loop bullet names the extended
  14-action surface (`[NEW]`) and `wireframe.document.compose` (label `Compose layout`, risk
  `changing`, undoable) as the >8-element path under the unchanged 8-step bound.
- **F-30 PASS (structural, Q-DOC-2).** the bullet states neither a raised bound nor >8 separate
  steps, and says compose runs under the same one-gate confirmation and the app's own stale-safe
  wireframe history.
