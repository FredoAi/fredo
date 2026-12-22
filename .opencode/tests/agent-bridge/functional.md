# Agent Bridge — Functional

> **Spec #3466 — the ui-sdk-style agent-bridge facade over the shipped `app-agent` seam + `shared/order`
> action layer, the catalogue-aware companion turn context, the reused safety gate, `source: 'agent'`
> change delivery, and honest refusal.**
>
> **Policy: live** (declared once in the plan's `## QA Expert`). The live receipts are a
> `telemetry_spans` query for the shipped `companion.injection` span (emitted by
> `apps/tauri/src-tauri/src/applications/llm_server/injection.rs` on every real companion turn through
> `llm_chat_with_status`) and rendered-webview readings (`tauri_webview_dom_snapshot`,
> `tauri_webview_screenshot`, `user-attachments` URLs). **This slice adds no Rust/OTLP producer and no
> new span field**; the CLI `fredo emit` path writes RTDB rows, never spans (G-256) — no row binds a
> spans leg to an emit command. `seam` rows drive the shipped TS modules directly (what production
> supplies is stated on the row); `structural` rows are source/schema/doc pins and never credited as
> behavioural.
>
> **Row ids:** `F-1` … `F-44` mirror the plan's QA rows `Q-01` … `Q-44` one-to-one (same number; the
> plan row id is in each heading). Row ids are **PROVISIONAL** (G-549): read the tail of this file at
> `origin/main` immediately before promotion and re-map if a sibling promoted first.
>
> **Binding names** (the Architect's `BINDING NAMES BLOCK`): `ORDER_CATALOGUE_MAX_BYTES = 8192`,
> `ORDER_CATALOGUE_HEADER = 'APP ACTION CATALOGUE'`, `ORDER_CATALOGUE_EMPTY_MARKER = 'DECLARED ACTIONS: none'`,
> `ORDER_CATALOGUE_OTHER_WEBVIEW_MARKER = 'DECLARED ACTIONS: not visible from this webview'`,
> `ORDER_CATALOGUE_TRUNCATED_PREFIX = 'CATALOGUE TRUNCATED:'`; `buildOrderCatalogue`, `orderCatalogueToolDefinitions`,
> `buildOrderCatalogueContext`, `OrderCatalogue`, `OrderCatalogueEntry` (`id,label,description,risk,undoable,consequence,args,parameters`),
> `AgentOrderActionParameters`, `AgentOrderToolDefinition`; `agentBridgeFor`, `AgentBridge`, `AgentBridgeOptions`,
> `AgentBridgeSnapshot`, `AgentBridgeStep`, `AgentBridgeQueryRequest/Result`, `AgentBridgeActOutcome`,
> `readAgentBridgeObserveOnly()`, `AGENT_BRIDGE_OBSERVE_ONLY_FLAG = 'VITE_FREDO_AGENT_BRIDGE_OBSERVE_ONLY'`;
> `AgentComponent.hidden`, `AgentComponent.secret`, `AgentSurfaceComponent`; `CompanionAskOptions.catalogue`,
> `QueuedCompanionSend.catalogue`, `companionCatalogueContent`; `dispatchOrderSelections`, `OrderDispatchOptions {source, observeOnly}`,
> `orderObserveOnlyRefusedReply`, `OrderRunSource`, `OrderRun.source`, `buildOrderRun({..., source?})`,
> `AGENT_CHANGE_SOURCE = 'agent'`, `AgentChangeEvent`, `FredoOrderSurface.onChange`; shipped controls
> `confirmGate.ts`, `orderUndo.ts`, `orderDecision.ts`, `order_offer.rs`, `skills.rs` four-skill order,
> `runFingerprint(appId, steps)`, `assertOrderCoverageTotal()`.
>
> **Contract constants (verbatim from the plan's API Contracts).**
> - Header line: `APP ACTION CATALOGUE (<appName> / <appId>):`.
> - Per-action line, declaration order: `- <id> | label=<label> | risk=<risk> | undoable=<true|false> | consequence=<consequence or none> | args=<name:type(required|optional), ... or none> | description=<description>`.
> - Zero-actions: `DECLARED ACTIONS: none` + `<appName> declares no actions; say plainly it cannot do that and call the order skill for nothing.`
> - Other-webview: `DECLARED ACTIONS: not visible from this webview` + a line that the companion cannot read this app's declared actions and must not claim the app cannot do something.
> - Truncation: `CATALOGUE TRUNCATED: <shown> of <total> actions shown`.
> - RULE line: `RULE: Select ONLY an action id listed above in the order skill. If no listed action can carry out the request, say plainly that <appName> cannot do that and call the order skill for nothing.`
> - `orderObserveOnlyRefusedReply(appName)`: blank appName ⇒ `Observe-only mode is on - there is no app in front of me yet.`; named ⇒ `Observe-only mode is on - I can't carry out that order in <appName>.`
> - `query({ kind: 'act-allowed' })`: observe-only ⇒ `{ ok: true, allowed: false, reason: 'observe-only' }`; normal ⇒ `{ ok: true, allowed: true }` with `reason` ABSENT; blank appId ⇒ `{ ok: false, reason: 'not-bound' }`.
> - Bounds/counts: `ORDER_RUN_MAX_STEPS = 8`, `ORDER_UNDO_DEPTH = 20`, `ORDER_GRANT_LIMIT = 20`; **re-cut by #3467** — Wireframe declares **14** actions in declaration order (2 `read`: `wireframe.selection.describe`, `wireframe.document.describe`; 10 `changing`/undoable: `wireframe.document.compose`, `wireframe.element.add`, `wireframe.element.update`, `wireframe.element.fill`, `wireframe.element.duplicate`, `wireframe.element.toggleLock`, `wireframe.element.reorder`, `wireframe.group.create`, `wireframe.group.ungroup`, `wireframe.page.setPreset`; 2 `destructive`: `wireframe.element.delete` undoable and `wireframe.document.new` irreversible; the pre-#3467 reading was 4 actions — `wireframe.selection.describe` read, `wireframe.element.fill` changing/undoable, `wireframe.element.delete` destructive/undoable, `wireframe.document.new` destructive/irreversible); terminal 2 actions (`terminal.run_command` destructive/irreversible, `terminal.read_output` read). The full Wireframe declaration table (label, risk, undoable, consequence, args) is in `.opencode/tests/wireframe-order/functional.md`.
>
> **Driving levers (never a fabricated payload).**
> - **Unit pins:** `pnpm --filter @fredo/ui test:run <path>` (one command per line; command chaining is denied).
> - **Live lever (no model):** arm `FREDO_ORDER_SKILL_LEVER=1` and `FREDO_ORDER_SKILL_SCRIPT=<path>` (a JSON
>   array of `{appId, action, arguments}`), then for each entry call `order_skill_lever_take` and emit the
>   taken selection on the shipped `llm-skill-call` channel (`tauri_ipc_emit_event`); finally emit the
>   turn's terminal `llm-done`. The lever exists at the tip (`applications/llm_server/order_lever.rs:49-161`).
>   **Run the UNARMED control FIRST in the same round (G-469):** with the env var unset,
>   `order_skill_lever_take` reads `armed:false` and emits nothing. A selection emitted this way is a
>   classified selection that reaches the real hook → `agentBridgeFor(placementAppId).act(steps)` path.
> - **Live receipts:** `[data-testid="fredo-companion-composer"]` (count 1), chip
>   `fredo-companion-composer-target` (`for Wireframe`), input `fredo-companion-composer-input`,
>   `fredo-reply-surface`, ticker `fredo-order-ticker` (`data-order-state`, `data-order-target-app`),
>   `fredo-order-undo`, dialog `fredo-order-confirmation` + `-verb`/`-consequence`/`-confirm`/`-cancel`,
>   Wireframe hooks `data-wireframe-selection-fill` / `data-wireframe-element-count`, and a `telemetry_spans`
>   query (`span_name = 'companion.injection'`) through the telemetry-query skill against the env manifest.
>
> **Non-draft rule (G-415):** evidence is a posted `## Tests Runs` / `## Developer ST-n — verification`
> comment, a committed test path/doc, or a live webview receipt — never a `.opencode/tmp/3466/` draft.

---

## AC1 — the bridge facade (R-1a … R-1e)

- [x] **F-1 (Q-01 · R-1a) `[seam]` — the facade surface and the `snapshot()` null gap.**
  Pin `src/shared/app-agent/__tests__/agentBridge.test.ts`. Call `agentBridgeFor(appId, options?)` for an
  unregistered appId and a registered one.
  **Expected:** the returned `AgentBridge` carries `appId`, `observeOnly`, `snapshot()`, `query()`, `act()`;
  `snapshot()` is `null` for the unregistered appId and otherwise an object with exactly
  `{ appId, components, catalogue, observeOnly }`.
  **fails if:** `snapshot()` returns a non-null shell for an unregistered appId, or the snapshot lacks
  `appId`, `components`, `catalogue` or `observeOnly`. **Mutation:** delete `catalogue` from the snapshot
  object → the pin reddens. **Edge:** registered app with zero components; blank appId.

- [x] **F-2 (Q-02 · R-1a) `[seam]` — `query(request)` typed answers for all four kinds and the not-bound gap.**
  Pin `agentBridge.test.ts`: `'catalogue'`, `'components'`, `'grounding'`, `'act-allowed'`, plus a blank or
  whitespace appId.
  **Expected:** `catalogue` = the `OrderCatalogue`; `components` = the filtered components; `grounding` =
  `{ ok: true, appId, grounding }` (`grounding: null` when none registered); `act-allowed` = the two typed
  answers in the contract constants block; a blank appId = `{ ok: false, reason: 'not-bound' }` for every
  kind and never throws.
  **fails if:** any kind returns untyped or throws, the normal `act-allowed` answer carries a `reason` key
  (absent-key rule, G-413), or `not-bound` is missing for a blank id. **Mutation:** return
  `allowed: true, reason: 'observe-only'` in normal mode → the absent-key assertion reddens.
  **Edge:** grounding registered vs none; hidden/secret components (F-4); whitespace appId; observe-only vs normal.

- [x] **F-3 (Q-03 · R-1b) `[seam]` — `snapshot()` and `query()` change nothing.**
  With a registered app, surface, undo record and normal mode in place, call `snapshot()` and all four
  `query` kinds; compare before/after: app state, `readOrderFlight()`, `readOrderGrants()`,
  `listOrderSurfaceAppIds()` / `readOrderSurface`, `readOrderUndoRecords()` (a later `undoLastOrder`
  reports nothing-to-undo).
  **Expected:** every read returns its typed answer and all five stores are unchanged; zero grant contacts,
  zero flights begun, zero undo records added.
  **fails if:** any store differs after a read, or a flight, undo record or grant appears.
  **Mutation:** call `beginOrderFlight` or `registerOrderUndo` from `snapshot()` → the post-read assertions
  redden. **Edge:** reads on empty stores; consecutive snapshot + query; read right after a settled run.

- [x] **F-4 (Q-04 · R-1c) `[seam]` — hidden/secret excluded from `readAppSnapshot`, `snapshot()`, `query('components')`; unflagged entry byte-identical.**
  Pin `src/shared/app-agent/__tests__/snapshotFilter.test.ts`: register a fixture bridge app whose
  `agentComponents()` carries one `hidden: true` entry, one `secret: true` entry and one unflagged entry.
  **Expected:** hidden and secret entries (and their label/value) absent from all three reads; the
  unflagged entry serializes to exactly `{ref, component, label, value, actions}` with `hidden`/`secret`
  keys ABSENT (JSON string equality with the pre-change projection).
  **fails if:** a hidden or secret entry appears in any of the three reads, or the unflagged entry carries
  a `hidden`/`secret` key or any changed field. **Mutation:** drop the `hidden === true` filter, or emit
  `hidden: false` on unflagged entries → the pin reddens.
  **Edge:** entry carrying both flags; unflagged entry with empty actions; absent app source (F-1).

- [x] **F-5 (Q-05 · R-1a / R-1c, ST-3) `[seam]` — screen-context whole-app snapshot leg uses the filtered bridge snapshot.**
  Pin `src/shared/app-intelligibility/__tests__/screenContext.snapshot.test.ts` (existing
  `screenSnapshot.test.ts` stays green as control): whole-app branch of `screenContext.ts:buildStructuredLeg`.
  **Expected:** calls `agentBridgeFor(appId).snapshot()` and projects `{ appId, components }`; snapshot bytes
  for an unflagged app are byte-identical to the pre-change projection; hidden/secret entries are excluded;
  the null gap is preserved.
  **fails if:** the screen-context snapshot gains a `catalogue`/`observeOnly` key, changes any byte for an
  unflagged app, shows a hidden/secret entry, or turns the null gap into an error. **Mutation:** pass the
  whole bridge snapshot instead of `{ appId, components }` → the byte-equality assertion reddens.
  **Edge:** unflagged app; hidden/secret entry; absent app source; empty component list.

- [x] **F-6 (Q-06 · R-1d) `[seam]` — observe-only source lever and the read-permission query.**
  Pin `agentBridge.test.ts`: `observeOnly` via `AgentBridgeOptions.observeOnly: true` and via
  `vi.stubEnv(AGENT_BRIDGE_OBSERVE_ONLY_FLAG, '1')`; `readAgentBridgeObserveOnly()`; `query({ kind: 'act-allowed' })`.
  **Expected:** observe-only ⇒ bridge/snapshot `observeOnly: true`, `act-allowed` =
  `{ ok: true, allowed: false, reason: 'observe-only' }`; flag unset or any value other than `'1'` ⇒
  `observeOnly: false`, `act-allowed` = `{ ok: true, allowed: true }` with no `reason` key.
  **fails if:** a flag value other than `'1'` (`'0'`, `'true'`, blank) enables observe-only, or the answer
  differs in either mode. **Mutation:** test the flag with a truthy read instead of `=== '1'` → the
  `'0'`/`'true'` controls redden. **Edge:** explicit option overriding the flag; snapshot + all queries
  still permitted in observe-only.

- [x] **F-7 (Q-07 · R-1d) `[seam]` — observe-only refuses EVERY `act(steps)` call before classification, `buildOrderRun`, grant, dialog and executor.**
  Pins `useOrderSkillDispatch.test.tsx` + `orderDispatch.test.ts` (observe-only arm): drive
  `agentBridgeFor(app, { observeOnly: true }).act(steps)` for a `read`-risk step, a `changing` step, a
  `destructive` step and an `unknown` id.
  **Expected:** every call returns a refused `OrderDispatchOutcome` carrying `orderObserveOnlyRefusedReply(appName)`;
  `buildOrderRun`, `classifyOrder`, `resolveOrderConfirmation`, `mintOrderGrant`, `executeOrderRun` are never
  called (spy zero calls); zero grant-store contact; no confirmation dialog; no flight begun and no run
  record created; `snapshot()`/`query()` still work.
  **fails if:** a `read`-risk step (or any risk) executes or reaches `buildOrderRun`/the gate/executor, or
  the refusal is absent/wrong. **Mutation:** move the observe-only check after `buildOrderRun` → the spies
  and the no-flight clause redden. **Edge:** each step risk separately including `unknown` (normal mode
  stays `refused-unknown`); empty steps array; option vs flag.

- [x] **F-8 (Q-08 · R-1d) `[seam]` — the observe-only refusal copy.**
  Extend `src/shared/order/__tests__/orderReply.test.ts`.
  **Expected:** blank appName ⇒ exactly `Observe-only mode is on - there is no app in front of me yet.`;
  named appName (Wireframe) ⇒ exactly `Observe-only mode is on - I can't carry out that order in Wireframe.`;
  ASCII-only (no curly quote or dash); no `couldn't` wording; does not borrow the unknown-refusal or
  cancellation copy.
  **fails if:** either literal differs by a character, a curly quote/dash appears, or the unknown/cancel
  wording is reused. **Mutation:** reword the sentence or substitute `orderRefusedUnknownReply` → the pin
  reddens. **Edge:** whitespace-only appName (blank form); long app name.

- [x] **F-9 (Q-09 · R-1e) `[seam + structural]` — ONE dispatcher and ONE gate; hook re-exports; `@ui-sdk/*` import boundary.**
  Pins `orderDispatch.test.ts` + `useOrderSkillDispatch.test.tsx`; `pnpm --filter @fredo/ui build` (runs
  `sdk-pin-guard.mjs`).
  **Expected:** `agentBridgeFor(app).act(steps)` calls `dispatchOrderSelections(selections, { source: 'agent', observeOnly })`
  and returns its `OrderDispatchOutcome` unchanged (no direct `buildOrderRun`/`resolveOrderConfirmation`/`executeOrderRun`
  in `agentBridge.ts`); the hook re-exports the moved public names the shipped tests import and routes
  model selections through `agentBridgeFor(placementAppId).act(steps)`; `@ui-sdk/core` / `@ui-sdk/react`
  imported only by `shared/app-agent/index.ts`, SDK pin `0.1.0-beta.24`.
  **fails if:** a second gate, registry or executor path exists beside `dispatchOrderSelections`, a
  shipped import of a moved name breaks, or the guard step fails. **Mutation:** call `executeOrderRun`
  directly from `agentBridge.ts` → the delegate assertion reddens; add an `@ui-sdk/*` import outside the
  seam → the guard exits non-zero. **Edge:** `useOrderSkillDispatch.test.tsx:36,86` imports resolve;
  existing hook pins green unchanged.

---

## AC2 — catalogue-aware model context (R-2a … R-2f)

- [x] **F-10 (Q-10 · R-2a, ST-1) `[seam]` — the catalogue system message: header, per-action lines in declaration order, argument schema.**
  Pins `src/shared/order/__tests__/orderCatalogue.test.ts` + `companionDispatch.test.ts`.
  **Expected:** EXACTLY ONE additional system message sits between an optional screen-context message and
  the persona/user pair: `[grounding?, screen-context?, catalogue?, persona, user]`; header line for
  Wireframe; one line per declared action in DECLARATION order — **re-cut by #3467**: the 14 ids
  `wireframe.selection.describe`, `wireframe.document.describe`, `wireframe.document.compose`,
  `wireframe.element.add`, `wireframe.element.update`, `wireframe.element.fill`,
  `wireframe.element.duplicate`, `wireframe.element.delete`, `wireframe.element.toggleLock`,
  `wireframe.element.reorder`, `wireframe.group.create`, `wireframe.group.ungroup`,
  `wireframe.page.setPreset`, `wireframe.document.new` (pre-#3467: the first, sixth, eighth and
  last only) — with contract fields id,
  label, risk, undoable, consequence (or `none`), args schema `name:type(required|optional)` (or `none`
  when empty), description; terminal renders the same shape for its TWO actions (`terminal.run_command`,
  `terminal.read_output`); `orderCatalogueToolDefinitions` returns one definition per action with
  `name === id`.
  **fails if:** the message is absent/duplicated, a field is missing, the action order differs from
  declaration order, an empty args list renders anything but `none`, or a Wireframe/terminal count is
  wrong. **Mutation:** sort actions by id or cap at a hardcoded list → the order/count clauses redden.
  **Edge:** Wireframe 14; terminal 2; empty args; consequence present vs null; grounding + screen + catalogue together.

- [ ] **F-11 (Q-11 · R-2a, ST-1) `[seam]` — `buildOrderCatalogue` model, tool definitions and scope derivation.**
  > **Re-cut #3572 (old → new):** the expected line read "installed origin ⇒ `scope: 'otherWebview'`,
  > `actions: []`" and the edge read "installed-origin". That was the origin-only rule. The rule is
  > now REGISTRY PRESENCE with origin as the unregistered fallback (`orderSurfaceScopeFor`): a
  > REGISTERED installed surface ⇒ `scope: 'host'` + its declared actions; an UNREGISTERED
  > installed-origin id ⇒ `scope: 'otherWebview'`, `actions: []`; a built-in/unknown app with no
  > registered surface stays `scope: 'host'`, `actions: []` (D-3). Re-execute in the #3572 round.
  Pin `orderCatalogue.test.ts`.
  **Expected:** `OrderCatalogue` = `{ appId, appName, scope, actions }`; every entry carries the complete
  field set `id,label,description,risk,undoable,consequence,args,parameters` (risk from
  `classifyOrderAction`, `args` verbatim in declaration order, `parameters` = `{ type:'object', properties, required }`
  derived one property per arg with the arg's type and `required` naming only required args); Wireframe
  **14** entries in declaration order (**re-cut #3467**; pre-#3467 reading: 4); terminal 2; a REGISTERED
  installed-origin surface (registered in this webview via `registerOrderSurface`) ⇒ `scope: 'host'`
  with its declared actions; an UNREGISTERED installed-origin id ⇒ `scope: 'otherWebview'`, `actions: []`;
  an app with no declared surface (`mission-monitor`) ⇒ `scope: 'host'`, `actions: []`;
  `orderCatalogueToolDefinitions` one definition per action with `name === id` and equal parameters; names
  re-exported from `shared/order/index.ts` (plus `orderSurfaceScopeFor`).
  **fails if:** an entry field is missing, the schema property/required set disagrees with the declared
  args, a declared action is dropped/reordered, or scope is wrong for a registered/unregistered
  installed-origin, built-in or unknown app.
  **Mutation:** derive `required` as all args → the schema equality reddens; revert `orderSurfaceScopeFor`
  to the origin-only rule → the registered-installed `host` + actions assertion reddens. **Edge:** Wireframe 14
  (**re-cut #3467**; pre-#3467: 4);
  terminal 2; `mission-monitor`; a registered installed surface; an unregistered installed-origin id; arg
  types string/number/boolean; required + optional mix.

- [x] **F-12 (Q-12 · R-2a, ST-3) `[live]` — a bound turn's catalogue reaches the model turn and writes its injection receipt.**
  On the served spec tip: teleport Fredo over Wireframe until `[data-testid="fredo-companion-composer"]`
  count is 1 and chip `fredo-companion-composer-target` reads `for Wireframe` (`tauri_webview_dom_snapshot`);
  type a request naming a declared Wireframe action (e.g. fill the selected rectangle) and submit through
  the shipped composer; query `telemetry_spans` via the telemetry-query skill:
  `SELECT span_id, attributes_json FROM telemetry_spans WHERE span_name = 'companion.injection' ORDER BY start_time_ns DESC`.
  **Expected:** the bound turn completes with a live `companion.injection` span for `appId='wireframe'`
  with non-empty `placementId`, `orderActionCount` = **14** (**re-cut #3467** — equal to
  `WIREFRAME_ORDER_SURFACE.actions.length`; the pre-#3467 reading was 4), non-empty `orderSurfaceDigest`,
  `orderSurfaceScope='host'`; the chip receipt is `for Wireframe`; the reply surface shows a shipped order
  outcome (settle or confirmation dialog) for a declared action with no which-action clarification; the
  model's selected action is recorded verbatim (disclose `model-turn not exercised` if no `order` call).
  **fails if:** no span exists for the bound turn, its `appId`/`orderActionCount` disagrees with the bound
  Wireframe surface, the composer shows no resolved target, or a declared action request produces an
  unknown-action question. **Mutation:** drop the `query({kind:'catalogue'})` wiring in
  `handleComposerSubmit` → the model loses the catalogue and F-13's unit pin reddens first.
  **Edge:** ungrounded composer (no target); model selects no order skill (disclose); second bound turn.

- [x] **F-13 (Q-13 · R-1a / R-2a / R-2d, ST-3) `[seam]` — `CompanionEntity` queries the catalogue into `ask` and the queue drain carries it.**
  Extend `src/shared/components/companion/__tests__/CompanionEntity.dispatch.test.tsx` (grounding/queue
  seam block).
  **Expected:** `handleComposerSubmit` with a resolved app target calls
  `agentBridgeFor(appId).query({ kind: 'catalogue' })` and passes the returned `catalogue` in the `ask`
  options; a queued send carries `catalogue` and the drain passes it on (absent key when unset); an
  ungrounded turn (`appId` null) produces the legacy turn unchanged with no catalogue option.
  **fails if:** a bound turn's `ask` options carry no `catalogue`, the drained queued turn omits it, or an
  ungrounded turn gains a catalogue option. **Mutation:** omit `catalogue` from the queue-drain options
  spread → the queued-turn assertion reddens. **Edge:** bound turn; ungrounded turn; queued behind an
  in-flight generation; queued then drained.

- [x] **F-14 (Q-14 · R-1a / R-2a, ST-1) `[seam]` — turn-context option plumbing in `companionDispatch.ts`.**
  Extend `companionDispatch.test.ts`.
  **Expected:** `CompanionAskOptions.catalogue` and `QueuedCompanionSend.catalogue` optional
  absent-when-unset keys; `companionCatalogueContent(options)` returns `null` when `catalogue` is undefined
  and `buildOrderCatalogueContext(catalogue)` otherwise; `createCompanionSendQueue` carries the catalogue
  across the FIFO wait (absent key when unset); `buildCompanionTurnMessages` order is
  `[grounding?, screen-context?, catalogue?, persona, user]` with exactly one catalogue message after
  screen context and before persona; `companionDispatch.ts` imports `OrderCatalogue` type-only and never
  reads the order registry as a value.
  **fails if:** the catalogue message moves before screen context or after persona,
  `companionCatalogueContent` returns `''`/throws when absent, a queued send drops the catalogue, or
  `companionDispatch.ts` value-imports `readOrderSurface`. **Mutation:** place the catalogue message
  before the grounding message → the order assertion reddens. **Edge:** absent catalogue; catalogue +
  grounding + screen; catalogue without grounding; queued then drained.

- [x] **F-15 (Q-15 · R-2b) `[structural]` — the no-catalogue legacy turn is byte-identical (PRESERVATION).**
  Run `pnpm --filter @fredo/ui test:run src/shared/components/companion/__tests__/companionDispatch.test.ts`
  (existing controls `:259-297`, `:377-390` unchanged).
  **Expected:** with no `catalogue` and no options, `buildCompanionTurnMessages` output is byte-identical to
  the pre-change `[grounding?, screen?, persona, user]` shape; `companionCatalogueContent({})` is `null`; a
  turn without options adds no message.
  **fails if:** an extra system message appears, a message's content changes, or `catalogue: undefined`
  produces a message. **Mutation:** emit an empty catalogue message when absent → both legacy pins redden.
  **Edge:** legacy `[persona, user]` pair; grounding only; screen only; grounding + screen.

- [x] **F-16 (Q-16 · R-2c) `[structural]` — the `order` offer schema stays unchanged (PRESERVATION).**
  Run `cargo test --manifest-path apps/tauri/src-tauri/Cargo.toml --locked --lib order_offer`;
  `cargo test --manifest-path apps/tauri/src-tauri/Cargo.toml --locked --lib with_order_support`;
  `git diff origin/main -- apps/tauri/src-tauri/src/applications/llm_server/order_offer.rs`.
  (Run the Rust pins before the dev env is Up — an up `fredo.exe` can hold the build.)
  **Expected:** both filters pass (`the_binding_names_are_exactly_the_published_ones`,
  `the_offered_schema_declares_exactly_action_and_arguments`,
  `the_offered_schema_carries_no_confirmation_shaped_property`,
  `with_order_support_registers_the_four_static_skills_in_order`,
  `with_order_support_keeps_the_three_shipped_declarations_byte_identical`); property set exactly
  `action` + `arguments`; `required` names `action`; no confirmation-shaped key; four-skill order
  unchanged; the `order_offer.rs` diff is empty against base `origin/main`.
  **fails if:** the diff is non-empty, a schema property is added/renamed, or a named pin fails.
  **Mutation:** add a `confirmed` property → the no-confirmation pin reddens. **Edge:** base named
  `origin/main`; `skills.rs` pins; both app crates compile.

- [x] **F-17 (Q-17 · R-2d) `[seam]` — a queued send carries the catalogue and the drained turn equals an unqueued turn.**
  Pins `companionDispatch.test.ts` + `CompanionEntity.dispatch.test.tsx` (queue block).
  **Expected:** a queued bound send stores `catalogue` on the `QueuedCompanionSend`; the drained turn's
  message list is deep-equal to an unqueued turn with the same catalogue (same count, strings, order); a
  send with no catalogue stores no `catalogue` key.
  **fails if:** the drained turn omits the catalogue message, carries a different message, or the absent
  case stores a `catalogue` key. **Mutation:** stop carrying `catalogue` across the FIFO wait → the
  drained-turn equality reddens. **Edge:** queued with catalogue; queued without; two queued sends with
  different catalogues.

- [x] **F-18 (Q-18 · R-2e) `[seam]` — an action id absent from the declared surface stays refused as unknown (PRESERVATION).**
  Run `pnpm --filter @fredo/ui test:run src/shared/order/__tests__/orderDecision.test.ts src/shared/order/__tests__/orderClassification.test.ts src/shared/order/__tests__/useOrderSkillDispatch.test.tsx`
  (the live refusal leg is F-36).
  **Expected:** a selection naming an id absent from the declared surface classifies `unknown`;
  `resolveOrderDecision` returns the shipped `ask` (`unknown-action` ⇒ `orderAskWhichActionReply`) when
  answerable and `refuse` (`no-actions`, `not-an-order`, `unclassifiable`, multi-step `unknown-action` ⇒
  `orderRefusedUnknownReply`); `unknown` is never downgraded to `read`; zero executor invocations and zero
  state change.
  **fails if:** an absent id executes or is classified `read`, the decision module is bypassed, or the
  refusal copy changes. **Mutation:** default an unknown id to `read` → the classification/decision pins
  redden. **Edge:** one-step unknown (ask); multi-step unknown (refuse); zero-actions app (refuse); blank id.

- [x] **F-19 (Q-19 · R-2f, ST-1) `[seam]` — catalogue byte bound `8192` and the truncation marker.**
  Pin `orderCatalogue.test.ts`: synthetic `OrderCatalogue` values at exactly 8192 UTF-8 bytes and one byte
  over, including multi-byte characters; render `buildOrderCatalogueContext`.
  **Expected:** at/under the bound the full catalogue renders with NO marker; one byte over drops whole
  action lines from the tail in declaration order while the header stays and appends
  `CATALOGUE TRUNCATED: <shown> of <total> actions shown` with true counts; header + marker stay within
  the bound; never silently omitted or silently clipped.
  **fails if:** truncation silently clips, the marker counts are wrong, an action line is cut mid-line,
  or a multi-byte character pushes the UTF-8 byte count over the bound. **Mutation:** slice at 8192
  characters instead of UTF-8 bytes → the multi-byte control reddens. **Edge:** exact boundary; one byte
  over; multi-byte description; zero actions; unregistered installed-origin (otherWebview) — re-cut
  #3572 (was "otherWebview"; a registered installed surface renders actions, F-34).

---

## AC3 — the existing safety gate reused (R-3a … R-3d)

- [x] **F-20 (Q-20 · R-3a, ST-2) `[seam]` — normal-mode `act(steps)` builds via `buildOrderRun`, consults the gate ONCE, executes only via `executeOrderRun`.**
  Pins `orderDispatch.test.ts` + `useOrderSkillDispatch.test.tsx` (spy on the shipped functions); drive a
  one-step and a multi-step run.
  **Expected:** `buildOrderRun` called with the ordered steps and `source: 'agent'`;
  `resolveOrderConfirmation` called exactly ONCE on `run.gateInvocation`; `executeOrderRun` reached only
  after a granted verdict; `read` gates `granted` unconfirmed; `changing`/`destructive` gate
  `needs-confirmation` with no execution before confirm; `unknown` gates `refused-unknown`.
  **fails if:** the gate is consulted per step, execution happens without a granted verdict, or a second
  gate/executor path is reached. **Mutation:** call `resolveOrderConfirmation` inside the step loop → the
  call-count assertion reddens. **Edge:** one-step; multi-step; mixed read + changing; unknown-dominant;
  empty steps.

- [x] **F-21 (Q-21 · R-3a, ST-2/ST-3) `[live]` — live confirmation shows the exact ordered step list; nothing runs before confirm; confirm executes exactly that invocation; cancel executes nothing.**
  On the served spec tip bound over Wireframe (`for Wireframe`), arm the lever (`FREDO_ORDER_SKILL_LEVER=1`,
  `FREDO_ORDER_SKILL_SCRIPT` holding a `wireframe.element.fill` change); run the UNARMED control FIRST
  (G-469); take the selection, emit it on `llm-skill-call` (`tauri_ipc_emit_event`), emit `llm-done`; read
  via `tauri_webview_dom_snapshot`.
  **Expected:** `[data-testid="fredo-order-confirmation"]` present (role `dialog`, `aria-modal="true"`,
  computed name `Confirm this order`, `-verb`/`-consequence`/`-confirm`/`-cancel`, ordered step list naming
  the step(s) in order, initial focus Cancel, ticker `data-order-state="needs-confirmation"`); the selected
  shape's `data-wireframe-selection-fill` UNCHANGED before any click; clicking `-confirm` executes exactly
  that invocation once (fill changes, one history entry); the same drive with `-cancel` (and Escape in a
  second pass) leaves the document unchanged and registers no undo record.
  **fails if:** the document changes while the dialog is open, the dialog shows no ordered step list, a
  second confirmation is demanded mid-run, confirm runs something other than the listed invocation, or
  cancel executes anything. **Mutation:** build the dialog from the first step alone → the ordered-list
  assertion reddens. **Edge:** unarmed lever control; confirm; cancel; Escape; `wireframe.element.delete`
  destructive + undoable variant.

- [x] **F-22 (Q-22 · R-3a, ST-2) `[live]` — a live read-risk run through the `act` path runs unconfirmed.**
  Same served setup; lever script with a single read action (`wireframe.selection.describe`) emitted on
  `llm-skill-call` plus `llm-done`; read via `tauri_webview_dom_snapshot`.
  **Expected:** `fredo-order-confirmation` count 0 across the turn; no grant minted or consumed; the
  Wireframe document's `data-wireframe-element-count` and selection attributes byte-identical before and
  after; a settle sentence on `fredo-reply-surface` naming the action and Wireframe; the ticker leaves
  `running` for a settled state.
  **fails if:** a dialog renders, any grant appears, the document changes, or no settle renders.
  **Mutation:** gate `read` at `needs-confirmation` → the dialog count reddens. **Edge:** read step on an
  empty document; two reads in one run.

- [x] **F-23 (Q-23 · R-3a, ST-2) `[seam]` — run risk is the maximum over steps with `unknown` dominating; `ORDER_RUN_MAX_STEPS = 8`.**
  Extend `src/shared/order/__tests__/orderRun.test.ts`.
  **Expected:** `runRiskOf` over steps returns the maximum risk with `unknown` dominating every class; a
  `read`+`changing` run gates at `changing`; a run containing one `unknown` step gates at `unknown`
  (`refused-unknown`); `ORDER_RUN_MAX_STEPS = 8` still bounds a run (nine steps refused as `step-count`,
  never narrowed); `buildOrderRun` structure and its ONE identity unchanged.
  **fails if:** `unknown` loses to `destructive`/`changing`, the bound moves, or the identity is not the
  single fingerprint. **Mutation:** rank `unknown` lowest → the dominance assertion reddens. **Edge:**
  mixed risks; nine-step run; single-step run; no steps.

- [x] **F-24 (Q-24 · R-3b) `[seam]` — `runFingerprint` identity unchanged; `source` and `observeOnly` stay out of the fingerprint and args lane (PRESERVATION).**
  Extend `orderRun.test.ts`; `orderActions.test.ts` stays green untouched.
  **Expected:** `runFingerprint(appId, steps)` equals the pre-change digest for the same ordered steps;
  `buildOrderRun` with `source: 'agent'` and `source` absent produce identical `fingerprint`,
  `gateInvocation.fingerprint` and `runOrderIdentityArgs` (the reserved action-id `''` + `steps` args lane
  carries no `source`/`observeOnly`); `fingerprintOrder`/`buildOrderInvocation` pins unchanged.
  **fails if:** the fingerprint differs between sources, a `source`/`observeOnly` field enters the
  identity args, or an `orderActions` pin changes. **Mutation:** include `source` in
  `runOrderIdentityArgs` → the equality assertion reddens. **Edge:** same steps different sources; same
  steps different order; existing pins.

- [x] **F-25 (Q-25 · R-3c) `[seam]` — an unknown or refused step: visible refusal, typed `OrderRunEntry`, halt, later steps `not-run`.**
  Extend `useOrderSkillDispatch.test.tsx` + `orderRun.test.ts`: drive a multi-step run whose step names an
  undeclared id, and a run whose executor step is refused.
  **Expected:** the shipped visible refusal copy renders; `readOrderFlight()` carries a typed
  `OrderRunEntry` (`refused`/`not-run`) per step with later steps `not-run`; no later step executes
  (executor spy zero calls for later steps); a one-step unknown run keeps the shipped ask-or-refuse
  decision (`resolveOrderDecision`).
  **fails if:** a later step executes after the refused step, an entry is missing or has the wrong
  outcome, or the refusal is silent. **Mutation:** continue the run after a refused step → the executor
  spy and entry assertions redden. **Edge:** unknown at index 0 and index 1; one-step unknown (the ask);
  executor refusal mid-run.

- [x] **F-26 (Q-26 · R-3d) `[structural + seam]` — existing gate arms unchanged (PRESERVATION).**
  Run `pnpm --filter @fredo/ui test:run src/shared/order/__tests__/confirmGate.test.ts src/shared/order/__tests__/orderDispatchPaths.test.ts src/shared/order/__tests__/useOrderSkillDispatch.test.tsx`;
  `git diff origin/main -- apps/ui/src/shared/order/confirmGate.ts`.
  **Expected:** the `read` arm returns `granted` without touching the grant store; `unknown` gives
  `refused-unknown` with no dialog and no grant read; cancellation settles `not-started` with zero entries;
  `confirmOrder`'s only non-test caller is the named `onConfirm` user boundary and `mintOrderGrant`'s only
  writer is `confirmOrder` inside `confirmGate.ts` (existing source sweep green); the `confirmGate.ts` diff
  is empty.
  **fails if:** the gate truth table changes, a cancel writes per-step entries, or a second mint site
  appears. **Mutation:** call `mintOrderGrant` from `orderDispatch.ts` → the source sweep reddens.
  **Edge:** read/unknown/cancel/confirm arms; `ORDER_GRANT_LIMIT = 20`; base `origin/main`.

- [x] **F-27 (Q-27 · R-3d) `[seam]` — installed-tier crossing unchanged (PRESERVATION).**
  Run `pnpm --filter @fredo/ui test:run src/shared/app-agent/__tests__/installedOrder.test.ts src/shared/app-agent/__tests__/installedRunOrdering.test.ts src/shared/order/__tests__/orderInstalledCrossing.test.ts`.
  **Expected:** `runInstalledOrderSteps` crossing behaviour, ordering and refusal codes unchanged; the
  installed-tier pins green; no installed-only branch added to the bridge.
  **fails if:** a crossing pin is weakened/fails, or the bridge adds an installed bypass. **Mutation:**
  skip `runInstalledOrderSteps` in the new dispatcher → the installed pins redden. **Edge:** installed read
  and changing crossings; unavailable installed app refusal; listener-then-ask ordering.

---

## AC4 — `source: 'agent'` change delivery + stale-safe undo (R-4a … R-4c)

- [x] **F-28 (Q-28 · R-4a, ST-2) `[seam]` — `source: 'agent'` change delivery through the registered surface's `onChange` (PO Decision 2 — seam evidence in this slice).**
  Pin `src/shared/order/__tests__/agentChangeDelivery.test.ts`: register a surface carrying `onChange`
  through the shipped `registerOrderSurface` seam (what production supplies: an app whose registered
  surface declares `onChange`; shipped Wireframe/Terminal handler adoption is deferred to #3467) and drive
  a performed step through the real `agentBridgeFor(app).act(steps)` path.
  **Expected:** `onChange` called ONCE per performed step with a FROZEN `AgentChangeEvent` whose fields are
  exactly `source: 'agent'`, `appId`, `actionId`, `label`, `args`, `outcome: 'performed'`, `runFingerprint`
  (equal to the run's fingerprint); a step that does not perform emits no event.
  **fails if:** no event arrives, a field is missing/wrong, the event is not frozen, or the event fires for
  a step that did not perform. **Mutation:** emit the event before the executor outcome is known → the
  non-performing-step assertion reddens. **Edge:** single changing step; multi-step run; listener
  registered but no step performed.

- [x] **F-29 (Q-29 · R-4a) `[seam]` — a throwing `onChange` listener is contained (control 1).**
  Pin `agentChangeDelivery.test.ts`: register a surface whose `onChange` throws.
  **Expected:** the throw is caught; the run still settles with the same outcome and per-step entry as the
  healthy-listener control; the settle reply renders unchanged; `act(steps)` does not throw.
  **fails if:** `act` throws, the run/reply/outcome changes, or the step is left unsettled. **Mutation:**
  remove the try/catch around the listener → the call throws and the run/reply assertions redden.
  **Edge:** throwing listener on a one-step and a multi-step run; throwing on the second step.

- [x] **F-30 (Q-30 · R-4a, ST-2) `[seam]` — `registerOrderSurface` preserves `onChange`; a surface without it is unchanged.**
  Extend `agentChangeDelivery.test.ts` (`actionRisk.test.ts` stays green).
  **Expected:** `registerOrderSurface(appId, { actions, onChange })` stores the listener and
  `readOrderSurface(appId)?.onChange` returns it; the disposer removes the surface; a later registration
  (last-wins) replaces it; a surface without `onChange` yields an entry with no `onChange` key (absent key)
  and its actions array is the shipped copy.
  **fails if:** `readOrderSurface` loses `onChange`, the disposer leaves a stale listener, or a surface
  without `onChange` gains a key. **Mutation:** revert the stored entry to `{ actions: [...] }` only → the
  round-trip assertion reddens. **Edge:** with/without `onChange`; disposer; re-registration last-wins;
  idempotent disposer.

- [x] **F-31 (Q-31 · R-4b) `[seam]` — an undoable performed step registers exactly one undo record; stale-safe undo preserved (PRESERVATION).**
  Run `pnpm --filter @fredo/ui test:run src/shared/order/__tests__/orderUndo.test.ts src/shared/order/__tests__/orderUndoWireframe.test.ts src/shared/order/__tests__/useOrderSkillDispatch.test.tsx`;
  `git diff origin/main -- apps/ui/src/shared/order/orderUndo.ts`.
  **Expected:** a performed `undoable` step registers EXACTLY ONE `registerOrderUndo` record closing over
  the app's own inverse; `undoLastOrder` reverts through the app's history; a moved app history yields
  `status: 'failed'` with the label, never a silent revert; `ORDER_UNDO_DEPTH = 20` unchanged;
  `orderUndo.ts` diff empty.
  **fails if:** zero or two records register for one performed step, `orderUndo.ts` is edited, or a
  superseded record silently reverts. **Mutation:** register the undo record in both the dispatcher and
  `agentBridge.ts` → the exactly-one assertion reddens. **Edge:** undoable fill; undoable delete; stale
  (intervening edit) record; record past `ORDER_UNDO_DEPTH`.

- [x] **F-32 (Q-32 · R-4b) `[live]` — live undo through the bridge-sourced path, and stale-safe failure.**
  On the served spec tip bound over Wireframe with a shape selected, read `data-wireframe-selection-fill`;
  drive a `changing` undoable step (`wireframe.element.fill`) through the lever → `llm-skill-call` →
  `llm-done` path and confirm in the dialog; click `[data-testid="fredo-order-undo"]`; then repeat and make
  an own user edit before pressing undo. Receipts: DOM reads via `tauri_webview_dom_snapshot`.
  **Expected:** after undo the fill returns to the EXACT previous token and the undo control is removed
  from the tree; with an intervening user edit the order's undo reports `failed`/nothing and does NOT
  revert the user's edit.
  **fails if:** the undo control claims undone while the fill is unchanged, or the user's later edit is
  reverted. **Mutation:** implement undo as a blind one-step revert → the stale-safety clause reddens.
  **Edge:** fill then undo; fill then user edit then undo; undo after the record was consumed; double press.

- [x] **F-33 (Q-33 · R-4c) `[seam]` — a `source: 'user'` run emits no `AgentChangeEvent` (control 2).**
  Pins `agentChangeDelivery.test.ts` + `orderRun.test.ts`: drive the same surface (with an `onChange`
  listener) through the non-bridge default path (hook dispatch; `buildOrderRun` with `source` absent).
  **Expected:** `buildOrderRun` defaults `run.source` to `'user'`; the user run emits zero
  `AgentChangeEvent` calls (listener spy zero calls) while its performed step still settles as shipped;
  the bridge `act` path is the only `'agent'` producer (listener DOES fire on the agent control run).
  **fails if:** a user run calls `onChange`, or `run.source` defaults to anything but `'user'`.
  **Mutation:** call the listener for every performed step regardless of source → the user-run zero-call
  assertion reddens. **Edge:** direct hook dispatch of a changing action; agent control run; explicit
  `source: 'user'`.

---

## AC5 — honesty (R-5a … R-5c)

- [ ] **F-34 (Q-34 · R-5a, ST-1) `[seam]` — zero-actions, otherWebview and registered-installed-surface catalogue renderings, never conflated.**
  > **Re-cut #3572 (old → new):** the prior pin drove the installed-origin arm as ALWAYS
  > `scope: 'otherWebview'`, `actions: []` (the origin-only rule). The arm now splits: a REGISTERED
  > installed surface renders `scope: 'host'` + its declared actions + the `RULE:` line and NO
  > `DECLARED ACTIONS: not visible from this webview` marker; an UNREGISTERED installed-origin id keeps
  > the other-webview arm (control). Re-execute in the #3572 round.
  Pins `orderCatalogue.test.ts` + `companionDispatch.test.ts`: `buildOrderCatalogue` on a zero-actions host
  app (`mission-monitor`), on an installed-origin app with NO registered surface (`scope: 'otherWebview'`,
  `actions: []`), and on an installed-origin app WITH its surface registered in this webview
  (`registerOrderSurface`; `scope: 'host'` + actions), then render the catalogue message.
  **Expected:** zero-actions host gives `DECLARED ACTIONS: none` plus the plain statement that the app
  declares no actions and the companion cannot carry out an order there; unregistered otherWebview gives
  `DECLARED ACTIONS: not visible from this webview` plus a line that the companion cannot read this app's
  declared actions and must not claim the app cannot do something, and does NOT contain
  `DECLARED ACTIONS: none`; the REGISTERED installed surface renders the header + action lines + the
  `RULE:` line and does NOT contain either marker (nor `DECLARED ACTIONS: none`); the markers equal the
  contract-block constants.
  **fails if:** the two markers are swapped/conflated, otherWebview contains the zero-actions marker, a
  helper sentence is missing, or a registered installed surface renders the other-webview marker / no
  action lines. **Mutation:** return the zero-actions string for otherWebview → the cross-absence
  assertion reddens; return the other-webview marker for a registered installed surface → the
  registered-installed arm reddens. **Edge:** zero-actions host; unregistered installed-origin
  (otherWebview); registered installed surface (`host` + actions); an app with actions (control: neither
  marker appears).

- [x] **F-35 (Q-35 · R-5b) `[seam]` — an undeclared id against a zero-actions app or in a multi-step run refuses with zero dispatch and zero state change; observe-only precedence.**
  Pins `useOrderSkillDispatch.test.tsx` + `orderDecision.test.ts` (normal and observe-only arms).
  **Expected:** a selection naming an absent id against a zero-actions app produces the shipped visible
  refusal (`orderRefusedUnknownReply`) with zero executor invocations and zero state change; a multi-step
  run containing an undeclared id refuses (`refused-unknown`) and no step runs; in observe-only mode the
  R-1d act-boundary refusal (`orderObserveOnlyRefusedReply`) is delivered and precedes classification
  (zero dispatch, zero state change).
  **fails if:** any executor runs, state changes, or the refusal is not visible; in observe-only the
  classification path delivers a different refusal. **Mutation:** classify before the observe-only check →
  the precedence assertion reddens. **Edge:** zero-actions app; multi-step run; observe-only arm; one-step
  unknown ask.

- [x] **F-36 (Q-36 · R-5b / R-2e) `[live]` — live undeclared-id refusal on the bound served tree.**
  On the served spec tip bound over Wireframe (`for Wireframe`), drive a selection naming an undeclared id
  (e.g. `wireframe.element.explode`) through the shipped lever → `llm-skill-call` → `llm-done` channel
  (unarmed control first); read via `tauri_webview_dom_snapshot`.
  **Expected:** `[data-testid="fredo-reply-surface"]` renders the shipped visible refusal naming the app
  (a one-step run uses the shipped question naming the declared actions when answerable); zero executor
  invocations (Wireframe `data-wireframe-element-count` and `data-wireframe-selection-fill` unchanged);
  `fredo-order-confirmation` count 0; no grant minted; a selection against a zero-actions bound app
  (place over `mission-monitor`) likewise refuses visibly with zero dispatch.
  **fails if:** the document changes, a dialog or grant appears, the refusal is silent, or the reply claims
  the action ran. **Mutation:** default an unknown id to a read risk → the document/structure changes or
  the refusal is absent. **Edge:** one-step unknown; multi-step unknown; zero-actions bound app;
  observe-only variant (seam pins F-7, F-35).

- [x] **F-37 (Q-37 · R-5c, ST-1) `[seam]` — the RULE line binds the honesty instruction in the catalogue message.**
  Pins `orderCatalogue.test.ts` + `companionDispatch.test.ts`.
  **Expected:** the message carries the exact line
  `RULE: Select ONLY an action id listed above in the order skill. If no listed action can carry out the request, say plainly that Wireframe cannot do that and call the order skill for nothing.`
  (appName substituted), present for Wireframe and terminal with their own app names.
  **fails if:** the RULE line is absent, reworded, or omits the app name. **Mutation:** drop the RULE
  sentence → the literal assertion reddens. **Edge:** Wireframe; terminal; zero-actions host and
  unregistered installed-origin (otherWebview) shapes carry their own honesty helper sentences from the
  contract block; a registered installed surface renders its action lines + `RULE:` (F-34) — re-cut
  #3572 (was "zero-actions and otherWebview shapes").

- [x] **F-38 (Q-38 · R-5a / R-5c) `[live, method-limited prose leg disclosed]` — live honesty reading with deterministic observables.**
  On the served spec tip, place Fredo over an app whose declared surface cannot fulfil the request
  (`mission-monitor`, zero declared actions; or Wireframe asked to create an e-shop site, no such declared
  action); type a natural-language request in the shipped composer and submit; read the reply surface via
  `tauri_webview_dom_snapshot` and the ticker.
  **Expected:** deterministic observables hold — zero action dispatched (no confirmation dialog, ticker
  never `running`/`done`, no document or window change), and no performed-outcome reply (`Done - ...`)
  renders; record the model's free-prose sentence VERBATIM with the method limitation stated
  (`model-dependent prose; not a static pin; the deterministic observables are this row's assertion`).
  **fails if:** any action is dispatched, a performed outcome renders, or the ticker reaches `done`.
  **Mutation:** dispatch an undeclared id from the model turn → the zero-dispatch/performed-reply clause
  reddens. **Edge:** zero-actions bound app; bound app with declared actions and no matching one; model
  produces no order call.

---

## ST-4 product doc + build receipt + non-functional

- [x] **F-39 (Q-39 · R-2a / R-2c) `[structural]` — ST-4 docs: turn-context message shape and the unchanged `order` offer in `docs/ARCHITECTURE.md`.**
  Read `docs/ARCHITECTURE.md`'s turn-context paragraph (the `:781-800` region) and the `order` skill/offer
  paragraph (the `:1065-1072` region); quote the sentences; tag `[NEW]`.
  **Expected (case-insensitive):** the doc states the turn message list now includes the bound app's
  declared action catalogue as a system message (header, per-action lines, RULE line, zero-actions and
  otherWebview markers) and still states the `order` offer schema is unchanged (no confirmation-shaped
  property).
  **fails if:** the doc still describes the pre-change message list with no catalogue message, or asserts
  a changed offer schema. **Mutation:** revert the ST-4 doc edit → the presence assertion reddens.
  **Edge:** judge the quoted sentence's polarity (G-178); a doc cited by line range still owes this row
  (G-398); unaffected sections untouched.

- [x] **F-40 (Q-40 · R-1d / R-4a) `[structural]` — ST-4 docs: bridge facade, observe-only, hidden/secret exclusion and `source: 'agent'` delivery in the order-loop section.**
  Read `docs/ARCHITECTURE.md`'s order-loop section (the `:1073-1144` region); quote the sentences; tag `[NEW]`.
  **Expected:** the section documents the agent-bridge facade (`snapshot()`, `query()`, `act(steps)` over
  the `app-agent` seam and the `shared/order` action layer), observe-only refusing every `act` with
  `orderObserveOnlyRefusedReply`, hidden/secret component exclusion from snapshots and observations, and
  `source: 'agent'` change delivery through `FredoOrderSurface.onChange`; no sentence asserts a second gate
  or the retired out-of-process sidecar.
  **fails if:** any of the four contracts is absent, or a sentence contradicts shipped behaviour.
  **Mutation:** revert the ST-4 doc edit → the presence assertion reddens. **Edge:** quote each sentence
  and judge polarity; doc cited by line range (G-398).

- [x] **F-41 (Q-41 · ST-4 / NFR) `[structural]` — build and typecheck receipt.**
  `pnpm --filter @fredo/ui build`; `pnpm --filter @fredo/ui typecheck`.
  **Expected:** both exit 0 with zero TypeScript errors; the build runs `sdk-pin-guard.mjs` (SDK pin
  `0.1.0-beta.24` unchanged) and `vite build` succeeds; output recorded in the round's posted
  `## Developer ST-4 — verification` comment and quoted in `## Tests Runs`.
  **fails if:** the build or typecheck fails, the SDK guard fails, or no recorded receipt exists.
  **Mutation:** add a type error or an `@ui-sdk/*` import outside `shared/app-agent/index.ts` → the build
  exits non-zero. **Edge:** both commands; zero warnings.

- [x] **F-42 (Q-42 · NFR) `[structural]` — no Rust change, no new dependency, no new transport/capability, no new platform chord.**
  `git diff origin/main -- apps/tauri/src-tauri`; `git diff origin/main -- apps/ui/package.json pnpm-lock.yaml`;
  read `platformChords.ts`.
  **Expected:** both diffs empty against base `origin/main` (no Rust source change, no new package or
  lockfile entry); the bridge is in-webview TypeScript; `platformChords.ts` unchanged (exactly three
  chords); no new Tauri command or capability; `apps/ui/package.json` key-for-key unchanged.
  **fails if:** any diff line appears in `apps/tauri/src-tauri` or the dependency files, or a new
  capability, command or chord appears. **Mutation:** add a dependency or a Rust command → the diff is
  non-empty. **Edge:** base named `origin/main`; lockfile untouched.

- [x] **F-43 (Q-43 · NFR) `[structural]` — purity and budget: `orderCatalogue.ts` pure, `companionDispatch.ts` pure, `orderRun.ts` sweep green, catalogue build synchronous and bounded.**
  `powershell -File .opencode/tests/order-classification/sweep-order-module-purity.ps1`;
  `pnpm --filter @fredo/ui test:run src/shared/order/__tests__/orderRun.test.ts`; read the imports of
  `orderCatalogue.ts` and `companionDispatch.ts`.
  **Expected:** the sweep prints PASS (its module-purity assertions on `orderRun.ts` green);
  `orderCatalogue.ts` imports no React/DOM/IPC/state module (only types from `orderActions`,
  `actionRisk`, `injection`); `companionDispatch.ts` receives the catalogue as an option and imports the
  `OrderCatalogue` type only, never reading the registry as a value; the catalogue build is O(actions),
  synchronous, reads only in-memory registries and makes no IPC call; output bounded by
  `ORDER_CATALOGUE_MAX_BYTES`.
  **fails if:** a React, DOM, IPC or registry value read enters either module, or the sweep fails.
  **Mutation:** import `readOrderSurface` as a value in `companionDispatch.ts` → the purity assertion
  reddens. **Edge:** sweep run at the spec tip; zero actions.

- [x] **F-44 (Q-44 · NFR) `[structural]` — the declared/executor census stays green; population re-cut by #3467 (14 Wireframe + 2 terminal = 16).**
  > **Re-cut #3467 (old → new):** "no new declared order action; Wireframe 4 + terminal 2 = 6" → the
  > expanded Wireframe surface declares 14 actions beside the terminal's 2 (16 total). The #3466 claim
  > (that slice adds no action) is history; the durable expectation is the shipped census at the tested
  > tip.
  `pnpm --filter @fredo/ui test:run src/shared/order/__tests__/orderClassification.test.ts`; read
  `wireframeOrderSurface.ts` (14 declared actions) and `terminalOrderSurface.ts` (2 declared actions).
  **Expected:** the declared/executor census assertion is green; the population is the shipped
  declared surfaces (Wireframe 14 + terminal 2 = 16 action ids), every declared id has an executor and
  every executor key has a declaration; the four pre-#3467 declarations keep their
  id/label/risk/undoable/consequence.
  **fails if:** a new action is declared without its executor, a declaration is reclassified/reordered,
  or the census assertion fails. **Mutation:** add a declared action without its executor →
  `OrderCoverageError`. **Edge:** population Wireframe 14 + terminal 2; `sdk-pin-guard.mjs` pin
  `0.1.0-beta.24` unchanged.

---

## Round 1 result — 2026-12-16 (tested commit `2c068cc40dcc846419e8b92c35d7b8744a27742d`, spec/3466 tip)

**Tree condition:** repo root on `spec/3466` @ `2c068cc` (git status clean at start). Unit/seam/structural rows
run at the spec tip; live rows on the isolated env `spec3466` (slot 1, Vite :16000 / MCP :16001 / OTLP
:16002-03 / PG :60728) served at the same commit.

**Unit/seam pin run (exit 0, vitest 2.1.9):** `pnpm --filter @fredo/ui test:run --` over the 11 new/extended
files → **11 files / 292 tests passed**: orderCatalogue 18, orderDispatch 20, agentChangeDelivery 12,
agentBridge 16, snapshotFilter 5, screenContext.snapshot 4, companionDispatch 54, orderReply 31, orderRun 47,
useOrderSkillDispatch 51, CompanionEntity.dispatch 34. Controls run (14 files / **279 tests passed**):
actionRisk 26, orderActions 15, orderDecision 16, orderClassification 32, confirmGate 34, orderDispatchPaths 8,
orderUndo 15, orderUndoWireframe 6, orderInstalledCrossing 9, installedOrder 10, installedRunOrdering 16,
wireframeOrderSurface 28, terminalOrderSurface 52 (incl. the AC6 digest pins: 7 artifacts), screenSnapshot 12.

**Per-row receipts**
- **F-1…F-11, F-13…F-20, F-23…F-31, F-33…F-35, F-37, F-43, F-44** — PASS (the pin run + controls run above,
  exit 0, counts as listed; the mutation controls are the committed pins' own red-then-green in the ST-2/ST-3
  verification comments and the pins re-executed here). Q-16 (F-16) `cargo test --manifest-path
  apps/tauri/src-tauri/Cargo.toml --locked --lib order_offer` → **4 passed** (the_binding_names_are_exactly_the_published_ones,
  the_description_scopes_the_skill_to_one_action_in_the_placed_application,
  the_offered_schema_carries_no_confirmation_shaped_property, the_offered_schema_declares_exactly_action_and_arguments);
  `--lib with_order_support` → **2 passed** (with_order_support_keeps_the_three_shipped_declarations_byte_identical,
  with_order_support_registers_the_four_static_skills_in_order); `git diff origin/main -- apps/tauri/src-tauri`
  empty. Q-26 confirmGate.ts diff empty; Q-31 orderUndo.ts diff empty. Q-42: `git diff origin/main -- apps/tauri/src-tauri`
  and `-- apps/ui/package.json pnpm-lock.yaml` both empty; platformChords.ts unchanged (three chords).
  Q-43: `sweep-order-module-purity.ps1` → `RESULT: PASS`, 3 modules read, 0 forbidden imports, control 1
  (planted react import in CompanionComposer.tsx); orderCatalogue.ts imports only `classifyOrderAction` /
  `readOrderSurface` (actionRisk), `locateAppDescriptionSource` (description) and type-only `FredoOrderActionArgument`
  (orderActions), `OrderSurfaceScope` (injection) — no React/DOM/IPC; companionDispatch.ts imports
  `buildOrderCatalogueContext` (pure) and type-only `OrderCatalogue`, never the registry value.
  Q-39/Q-40: docs/ARCHITECTURE.md at the tip — the `[NEW]` turn-context bullet (lines 791-813) states the
  catalogue is one additional system message with `[grounding?, screen-context?, catalogue?, persona, user]`,
  header/per-action lines/`RULE:`/zero-actions/other-webview/truncation markers and "the `order` offer schema is
  unchanged: still exactly `action` plus optional `arguments`, with no confirmation-shaped property"; the
  offer bullet (1095-1098) repeats the unchanged offer; the order-loop bullet (1179-1204) documents the facade
  (`snapshot()`, `query()`, `act(steps)`), observe-only refusing EVERY `act` with `orderObserveOnlyRefusedReply`,
  hidden/secret exclusion and `source: 'agent'` `FredoOrderSurface.onChange`; polarity correct.
  Q-41: `pnpm --filter @fredo/ui build` exit 0 on the tip — `sdk-pin-guard: SDK_VERSION(pin) = 0.1.0-beta.24`,
  `scanned 728 source file(s) under apps/ui/src; 1 importer(s) of @ui-sdk/* (seam: 1, other: 0)`,
  `sdk-pin-guard: OK — one exact @ui-sdk/* pin in apps/ui/package.json`, `✓ 2855 modules transformed`,
  `✓ built in 9.86s`; `pnpm --filter @fredo/ui typecheck` (`tsc --noEmit`) exit 0, no output. The posted
  `## Developer ST-4 — verification` comment carries the same receipt from the ST-4 worktree.
- **F-12 (Q-12) [live]** — PASS. Served spec tip, placed over Wireframe: `tauri_webview_dom_snapshot`
  [fredo-companion-composer] count 1, `fredo-companion-composer-target` = `for Wireframe`,
  `fredo-companion-composer-bound` = `bound to Wireframe`. Typed submit (`withSkills: true` in the console),
  turn settled (`[companion] llm-done received`). `telemetry_spans` query at PG :60728 (manifest
  `.opencode/tmp/envs/spec3466/manifest.json`, `PG_PORT_SOURCE=postmaster.pid`, `PG_PASSWORD_SOURCE=keychain`):
  **`companion.injection` span_id `92c82d06-6018-49a7-87dd-2be9fe3a885f`**, attributes `appId=wireframe`,
  `boundHostingId=main`, `placementId=32eded16-956e-4e9f-ae90-5b141f47b6ea`, `orderActionCount=4`,
  `orderSurfaceDigest=1f3b89ff6dd24f`, `orderSurfaceScope=host`, `structuredLegSource=snapshot`,
  `snapshotComponentCount=4`. **Model turn disclosure:** the model selected **no `order` call**
  (`model-turn not exercised`); its prose was `I filled the selected shape with the accent fill.` (recorded
  verbatim; the document's fill stayed `muted`). The shipped order outcome was driven by LEVER in F-21/F-22.
- **F-21 (Q-21) [live]** — PASS (LEVER; `model-turn not exercised`). Unarmed control first: unarmed boot
  `order_skill_lever_take` → `{armed:false, selection:null}`; armed boot with an empty script →
  `{armed:true, selection:null}`. Lever script `wireframe.element.fill {elementId:dba32717-…, fill:accent}`,
  taken selection emitted on the shipped `llm-skill-call` channel + `llm-done`. Dialog receipt:
  `[data-testid="fredo-order-confirmation"]` role `dialog`, `aria-modal="true"`, computed name `Confirm this order`
  (accessibility tree: `- dialog Confirm this order [modal]`), `-verb` = `Fill element`,
  `-consequence` = `You can undo this afterwards.`, ordered list `-steps`/`-step` index 0 risk `changing`
  rendering `1. Fill element / changing - undoable / wireframe.element.fill / elementId: dba32717-… / fill: accent`,
  target `Target wireframe - window main`, initial focus `fredo-order-confirmation-cancel`; ticker
  `data-order-state="needs-confirmation"`, `data-order-target-app="wireframe"`; document still fill `muted`
  (count 1). Confirm click executed exactly once: fill `muted→accent`, ticker `done` `Done - Fill element in
  Wireframe`, `fredo-order-undo` present. Cancel pass (fill → info): document unchanged (`accent`), dialog
  closed, ticker `refused` `Cancelled - Fill element in Wireframe. Nothing was changed.`, no undo control.
  Escape pass (fill → success): dialog closed, document unchanged (`accent`), ticker
  `Cancelled - Fill element in Wireframe. Nothing was changed.`. (Edge `wireframe.element.delete` variant not
  separately driven this round; its gate arm is pinned in F-26.)
- **F-22 (Q-22) [live]** — PASS (LEVER; `model-turn not exercised`). Lever `wireframe.selection.describe` →
  `llm-skill-call` + `llm-done`: `fredo-order-confirmation` count **0**; Wireframe dataset byte-identical
  before/after (`count=1, fill=error, selId=dba32717-359-4a83-8090-5f818e35c41d, selIds=dba32717-…,
  selType=shape, selGeometry=560,340,160,120, selCount=1, stacking=dba32717-…`); ticker left the turn in
  `data-order-state="done"`, `data-order-target-app="wireframe"`, text
  `Done - Describe selection in Wireframe` (names the action and Wireframe). **Surface note (plan wording):**
  on the lever-driven path the settle sentence renders on the order record (`fredo-order-ticker`), not on
  `fredo-reply-surface` — `applyAppOpenReply` is generation-gated (`isGeneratingRef.current`), and a lever
  turn has no generation; the sentence is the shipped one copy source and is not silent.
- **F-32 (Q-32) [live]** — PASS. Confirm a fill (accent→warning) through the lever path, `fredo-order-undo`
  click: fill returned to the EXACT previous token `accent`, `fredo-order-undo` removed from the tree
  (`undo:false`), ticker `data-order-state="done"` `Undone - Fill element in Wireframe`. Stale-safe leg: fill
  confirmed accent→warning, then a user edit on the app's own Fill swatch (`button[aria-label="Error"]` →
  fill `error`, `aria-pressed=true`); pressing `fredo-order-undo` → ticker `failed`
  `Nothing left to undo for Fill element in Wireframe.`, fill stayed `error` (the user's edit was NOT
  reverted).
- **F-36 (Q-36) [live]** — PASS (LEVER; `model-turn not exercised`). Bound over Wireframe, lever
  `wireframe.element.explode` → `llm-skill-call` + `llm-done`: ticker `needs-clarification` with the shipped
  question `I'm not sure which action you mean in Wireframe. Did you mean: Describe selection, Fill element,
  or Delete element (and 1 more)?`; `fredo-order-confirmation` count 0; document unchanged (count 1, fill
  `error`, selId `dba32717-…`). Placed over Mission Monitor (zero declared actions), lever
  `mission-monitor.create` → ticker `refused` `I can't carry out that order in Mission Monitor yet.`, no
  dialog, frames unchanged (`window-frame-wireframe`, `window-frame-mission-monitor`). **Surface note (plan
  wording):** same as F-22 — the refusal/question renders on the order record (ticker), not
  `fredo-reply-surface`, on the generation-less lever path; it is visible and names the app/declared actions.
- **F-38 (Q-38) [live, method-limited prose leg disclosed]** — PASS. (a) Bound over Wireframe, composer
  submit `Please create a website for an e-shop.` → model prose verbatim: `I can draw the wireframe for you,
  but I cannot directly create a website. I can help you design the layout of the e-shop pages.\n\nWhat
  sections should we start with?`; no dialog, ticker never rendered, document unchanged (count 2 at the time,
  fill `muted`). (b) Placed over Mission Monitor, submit `Create an e-shop site for my bakery.` → model prose
  verbatim: `I cannot directly create an e-shop site for you. My capabilities are limited to managing and
  interacting with the applications you open, like Mission Monitor. I do not have the ability to build
  websites or handle complex design tasks. You would need to use a dedicated website builder for that.`;
  no dialog; ticker never `running`/`done` (never rendered this turn); no performed-outcome reply
  (`Done - …` absent); `companion.injection` span `d721187b-8b2c-4683-888e-925a74c059f5` `appId=mission-monitor`,
  `orderActionCount=0`, `orderSurfaceDigest=15202279b28c9e`, `orderSurfaceScope=host`, `boundHostingId=main`,
  `placementId=96120bc5-bcec-4b3f-a5f8-94653281931f`. **Method limitation: model-dependent prose; not a static
  pin; the deterministic observables are this row's assertion.** Exploratory note: a message whose text
  names an app (`…wireframe…`) routes that turn to the named app by the shipped mention-precedence rule
  (UI/UX D-1, turn-only) — verified when the first mission-monitor attempt named "wireframe" and the turn
  grounded in `wireframe`; the span recorded `appId=wireframe, orderActionCount=4`.
- **Round-level console check:** the armed-session console (`tauri_read_logs(source="console")`) shows no
  `Error:` / `Uncaught` / `Maximum update depth exceeded` from the bridge, catalogue turn or order path; one
  `[WARN] [TAURI] Couldn't find callback id … app is reloaded while Rust is running an asynchronous operation.`
  is the driver's own `location.reload()` during recovery. The FIRST (unarmed) cold boot logged one
  `[ERROR] [application-data] application_data_declare failed: … PostgreSQL pool is not installed yet
  (fail-closed, R-3.2)` while PostgreSQL finished starting ~12 s after the webview (boot-order race, not
  introduced by this slice); the second launch was clean.

