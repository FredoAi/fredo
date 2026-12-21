# App Mode — Functional

> **Spec #3508 — Part 1 (built-in leg): the app-mode registration seam, the bound-turn
> composition, the binding-leg dispatch + the four `companion.injection` receipt facts, the
> first production caller (Wireframe), and the docs.** Seeded at triage from the plan's QA
> Plan (rows Q-01 … Q-35 → F-1 … F-35, same order). Child #3572 (Part 2 — third-party app-mode
> carrier/verification) is OUT of this plan; no row here binds the third-party leg.
>
> **Policy: live** (declared once in the plan's `## QA Expert`). The live receipts are the
> shipped `companion.injection` span (`telemetry_spans`, `span_name = 'companion.injection'`,
> persisted by `apps/tauri/src-tauri/src/applications/llm_server/injection.rs` from the bound
> turn's own `llm_chat_with_status` call — the PRODUCER is the real companion turn, run with the
> spec-branch isolated env live before it, G-596) read via the telemetry-query skill against the
> env's PostgreSQL, and rendered-webview readings (`tauri_webview_dom_snapshot`). The CLI
> `fredo emit` path writes RTDB rows, never spans (G-256) — no row binds a spans leg to an emit
> command or to app boot. `seam` rows drive the shipped TypeScript/Rust modules directly (what
> production supplies is stated on the row); `structural` rows are diff/search/doc pins and are
> never credited as behavioural.
>
> **Row ids:** `F-1` … `F-35` mirror the plan's QA rows `Q-01` … `Q-35` one-to-one (same number;
> the plan row id is in each heading). Row ids are **PROVISIONAL** (G-549): read the tail of this
> file at `origin/main` immediately before promotion and re-map if a sibling promoted first.
>
> **Binding names** (the Architect's `Binding Names Block`, verbatim): `APP_MODE_VERSION = 1`,
> `APP_MODE_PROMPT_MAX_BYTES = 4096`, `APP_MODE_CONTEXT_MAX_BYTES = 8192`, `APP_MODE_MAX_BYTES = 16384`,
> `AppModeContextEntry { key, value, hidden?, secret? }`, `AppModeContext { version: 1, appId, entries }`,
> `AppModeContextProvider = () => AppModeContext | null`, `AppModeDeclaration { prompt, context? }`,
> `AppModeRegistrationError`, `AppModeTurnData { appId, appName, prompt, context, contextOmitted }`,
> `registerAppMode(appId, declaration): () => void`, `readAppModeTurnData(appId): AppModeTurnData | null`,
> `listAppModeAppIds()`, `resetAppModeForTests()`, `AgentBridgeQueryRequest` + `{ kind: 'app-mode' }`,
> `AgentBridgeQueryResult` + `{ ok: true, kind: 'app-mode', appMode: AppModeTurnData | null }`,
> `CompanionAskOptions.appMode?`, `QueuedCompanionSend.appMode?`, `companionAppModeContent(options): string | null`,
> `APP_MODE_HEADER = 'APP MODE'` → header line `APP MODE (appName / appId):` with the bound app's
> name and id, `APP_MODE_PROMPT_LABEL = 'PROMPT:'`, `APP_MODE_CONTEXT_LABEL = 'CONTEXT:'`,
> `APP_MODE_CONTEXT_OMITTED_MARKER = 'CONTEXT OMITTED: over cap'`,
> turn order `[grounding?, screen-context?, catalogue?, persona, app-mode?, user]`,
> `CompanionInjectionFacts.appModePromptBytes`, `.appModeContextBytes`, `.appModeContextDigest`,
> `.appModeContextOmitted`, `CompanionInjectionSpan.app_mode_prompt_bytes` → `appModePromptBytes`,
> `.app_mode_context_bytes` → `appModeContextBytes`, `.app_mode_context_digest` → `appModeContextDigest`,
> `.app_mode_context_omitted` → `appModeContextOmitted`, `WIREFRAME_APP_MODE_PROMPT`,
> `registerAppMode(WIREFRAME_APP_ID, …)` mount effect in `WireframeEditor.tsx`.
>
> **Driving levers (never a fabricated payload).**
> - **Unit pins:** `pnpm --filter @fredo/ui test:run <path>` (one command per line; command chaining is denied).
> - **Rust pins:** `cargo test --manifest-path apps/tauri/src-tauri/Cargo.toml --locked --lib injection`
>   (and `--lib order_offer`, `--lib with_order_support`, `--lib capability_guard`); run the Rust pins
>   before the dev env is Up — an up `fredo.exe` can hold the build.
> - **Live drive:** the issue's isolated env Up (`dev-env.ps1 -Action Up` with this issue's env id and
>   slot — G-544), companion ON, telemetry live; Ctrl+right-click the companion over the Wireframe
>   window (binding confirmed by the host record `companion_binding_get`), composer
>   `[data-testid="fredo-companion-composer"]` count 1, submit through
>   `fredo-companion-composer-input` / `fredo-companion-composer-submit`; read the newest span via
>   the telemetry-query skill: `SELECT span_id, attributes_json FROM telemetry_spans WHERE span_name =
>   'companion.injection' ORDER BY start_time_ns DESC`.
> - **Order lever (Q-24):** arm `FREDO_ORDER_SKILL_LEVER=1` and `FREDO_ORDER_SKILL_SCRIPT` (a JSON
>   array of `{appId, action, arguments}`), run the UNARMED control FIRST (G-469: unset →
>   `order_skill_lever_take` reads `armed:false`), take the selection, emit it on the shipped
>   `llm-skill-call` channel, then emit `llm-done` (`order_lever.rs:49-161`).
> - **Live hooks (current tree — #3465 retired the composer target chip and bound badge, G-299):**
>   `fredo-companion-composer` / `-input` / `-submit` / `-dismiss` / `-hint-sr`, `fredo-reply-surface`,
>   `data-companion-grounded-app`, `fredo-order-ticker` (`data-order-state`, `data-order-target-app`),
>   `fredo-order-undo`, `fredo-order-confirmation` + `-verb` / `-consequence` / `-confirm` / `-cancel`
>   + `-steps` / `-step`, Wireframe `data-wireframe-element-count` / `data-wireframe-selection-fill`,
>   the host record `companion_binding_get` and the `companion-binding:changed` / `:lost` broadcast.
>   Never cite the retired `fredo-companion-composer-target` or `fredo-companion-composer-bound`.
> - **Induction fixtures for the failure classes** (hidden/secret entries, over-cap prompt/context,
>   malformed/throwing provider, two-app registration, undeclared-action prompt) are fixture providers
>   registered through the shipped `registerAppMode` seam in the owning capsule's unit pin (what
>   production supplies is the registration; the fixture supplies the data — G-525). No out-of-repo
>   fixture.
>
> **Non-draft rule (G-415):** evidence is a posted `## Tests Runs` comment, a committed test path, or
> a live webview receipt — never a `.opencode/tmp/3508/` draft.

---

## R-1 (AC1) — teleport/binding enters the bound mode with the app's prompt and live context

- [ ] **F-1 (Q-01 · R-1a, ST-3 / ST-4) `[live]` — a bound turn over Wireframe writes the four app-mode facts on its `companion.injection` receipt.**
  Tree: served spec tip at the tested commit; the issue's isolated env Up with telemetry live.
  Drive: Ctrl+right-click the companion over the Wireframe window (`companion_binding_get` names
  `wireframe`); composer count 1; submit a request through the shipped composer; query the newest
  `companion.injection` span.
  **Expected:** the span reads `appId='wireframe'`, `boundHostingId` non-empty, `placementId`
  non-empty, `appModePromptBytes` > 0, `appModeContextBytes` > 0, `appModeContextDigest` a non-empty
  string, `appModeContextOmitted` false; the four app-mode keys are present on the stored attributes
  (REQUIRED, no `serde(default)`); `appModePromptBytes` equals the UTF-8 byte length of
  `WIREFRAME_APP_MODE_PROMPT`; `span_name` stays `companion.injection`.
  **fails if:** any of the four keys is absent, `appModePromptBytes` is 0, `appModeContextBytes` is 0,
  the digest is empty, or `appModeContextOmitted` is true — the defect reading is a turn built with
  no `appMode` option (or a receipt stamping constants). Control: F-34 (bound turn over an app with
  no app-mode data reads 0 / `''` / false). **Mutation:** drop the `query({ kind: 'app-mode' })`
  wiring in `handleComposerSubmit` (or omit `appMode` from `screenTurnExtras`) → the bytes fall to 0.
  **Edge:** second bound turn; app-mode + grounding + screen + catalogue all present on one turn.

- [ ] **F-2 (Q-02 · R-1a, ST-2) `[seam]` — the app-mode turn slot and message shape.**
  Tree: spec-branch tip. Pin `src/shared/components/companion/__tests__/companionDispatch.test.ts`:
  `buildCompanionTurnMessages` and `companionAppModeContent`.
  **Expected:** with `appMode` supplied (all other options absent) the list gains EXACTLY ONE
  additional `system` message placed after the `FREDO_CHAT_PERSONA` message and before the user
  message; with grounding, screen, catalogue and `appMode` all supplied the order is
  `[grounding?, screen-context?, catalogue?, persona, app-mode?, user]` and every pre-existing slot's
  content is unchanged; the app-mode message opens with the `APP MODE` header carrying the bound app
  name and id (`APP MODE (Wireframe / wireframe):`), then the `APP_MODE_PROMPT_LABEL` line and the
  prompt, then the `APP_MODE_CONTEXT_LABEL` line and the serialized context;
  `companionAppModeContent` returns `null` when `appMode` is undefined.
  **fails if:** the app-mode message is absent or duplicated, sits before the persona or after the
  user message, the header/labels differ from `APP_MODE_HEADER` / `APP_MODE_PROMPT_LABEL` /
  `APP_MODE_CONTEXT_LABEL`, or a pre-existing slot moves or changes content. **Mutation:** push the
  app-mode message before the persona → the order assertion reddens; return an empty string from
  `companionAppModeContent` when `appMode` is undefined → the `null` assertion reddens.
  **Edge:** app-mode alone; grounding + screen + catalogue + app-mode; catalogue + app-mode without
  grounding.

- [ ] **F-3 (Q-03 · R-1e, ST-2) `[seam]` — the global persona is preserved alongside app mode.**
  Tree: spec-branch tip. Pin `companionDispatch.test.ts`.
  **Expected:** with `appMode` supplied, the persona system message is byte-identical to
  `FREDO_CHAT_PERSONA` and stays in its existing position; the app-mode prompt appears in its own
  additional message, never replacing or editing the persona message; the legacy persona-only
  controls stay green.
  **fails if:** the persona message is missing, reordered, or its content differs when `appMode` is
  supplied, or the app-mode prompt replaces the persona text. **Mutation:** swap the persona content
  for the app-mode prompt when `appMode` is present → the byte-equality assertion reddens.

- [ ] **F-4 (Q-04 · R-1b, ST-1 / ST-2) `[seam]` — switching the bound app replaces the app-mode data (two registrations).**
  Tree: spec-branch tip. Pins `src/shared/app-agent/__tests__/appMode.test.ts` and
  `companionDispatch.test.ts`: register fixture app A and fixture app B through `registerAppMode`
  with distinct prompt and context strings.
  **Expected:** `readAppModeTurnData('A')` returns A's prompt and context and
  `readAppModeTurnData('B')` returns B's; the turn built for B carries B's prompt and context and
  contains none of A's prompt or context strings; the turn built for A contains none of B's;
  `listAppModeAppIds()` lists both.
  **fails if:** B's turn contains any string from A's prompt or context (or the reverse), or
  `readAppModeTurnData` returns another app's data. **Mutation:** key the registry by a constant
  instead of the app id → the cross-absence assertion reddens.

- [ ] **F-5 (Q-05 · R-1b, ST-3 / ST-5) `[live]` — live switch Wireframe → Mission Monitor.**
  Tree: served spec tip at the tested commit; env Up with telemetry live. After F-1's bound Wireframe
  turn, Ctrl+right-click the companion over the Mission Monitor window (`companion_binding_get` names
  `mission-monitor`) and submit a bound turn; read the newest `companion.injection` span.
  **Expected:** the post-switch span reads `appId='mission-monitor'`, `appModePromptBytes` 0,
  `appModeContextBytes` 0, `appModeContextDigest` `''`, `appModeContextOmitted` false; no span in the
  switch window carries Wireframe's app-mode bytes or digest into the Mission Monitor turn; the
  Mission Monitor turn's message list is the legacy list (seam control F-8 / F-27).
  **fails if:** the post-switch span carries non-zero app-mode bytes or a non-empty digest, or `appId`
  is not `mission-monitor`. Defect reading: app-mode cached on the companion instance from the
  previous binding. **Mutation:** memoize the `readAppModeTurnData` result across turns → the
  post-switch span keeps Wireframe's bytes.

- [ ] **F-6 (Q-06 · R-1c, ST-3) `[live]` — binding loss clears app mode.**
  Tree: served spec tip at the tested commit; env Up with telemetry live. Bound over Wireframe
  (F-1 setup), then close the bound app window (binding lost: `companion_binding_get` returns no
  binding, the `companion-binding:lost` broadcast fires), then submit the next turn and read any new
  `companion.injection` span in the window.
  **Expected:** `companion_binding_get` returns no binding after the close; the next submit either
  emits no new `companion.injection` span or emits one whose `appModePromptBytes` 0,
  `appModeContextBytes` 0, `appModeContextDigest` `''`, `appModeContextOmitted` false; zero spans in
  the post-loss window carry a non-zero app-mode value.
  **fails if:** any post-loss turn's span carries non-zero app-mode bytes or a digest. Defect
  reading: the last bound `appMode` kept on the entity and attached when the binding is gone.
  **Mutation:** retain the previous `appMode` option across binding loss → the post-loss turn carries it.

- [ ] **F-7 (Q-07 · R-1c, ST-3) `[seam]` — home-seat and unbound turns carry no `appMode` option.**
  Tree: spec-branch tip. Pin `src/shared/components/companion/__tests__/CompanionEntity.dispatch.test.tsx`:
  drive the home-seat ask path (`askActiveCompanion`, no options) and the unbound / geometry composer
  submit path.
  **Expected:** the home-seat turn passes no options to `buildCompanionTurnMessages` and yields the
  legacy pair; the unbound and geometry submit paths pass an ask options object with no `appMode` key
  and `agentBridgeFor(...).query({ kind: 'app-mode' })` is not called; the built message list contains
  no app-mode message; the injection facts for such a turn (when it has a screen pair) read the four
  app-mode facts as 0 / `''` / false.
  **fails if:** a home-seat or unbound turn's options carry an `appMode` key, the app-mode query is
  called for them, or the message list gains an app-mode message. **Mutation:** query app-mode
  whenever `appId` is non-null instead of only when `addressee.source === 'binding'` → the
  unbound/geometry options gain `appMode` and the spy assertion reddens.

- [ ] **F-8 (Q-08 · R-1d, ST-2) `[seam]` — the legacy message list is byte-identical when no app-mode is supplied.**
  Tree: spec-branch tip. Pin `companionDispatch.test.ts` (the pre-change legacy byte-identity
  controls re-run) plus `createCompanionSendQueue`.
  **Expected:** with `appMode` absent (key undefined), `buildCompanionTurnMessages` output is
  byte-identical to the pre-change list for the legacy pair, grounding-only, screen-only and
  grounding-plus-screen shapes; `companionAppModeContent({})` returns `null`; a queued send with no
  `appMode` stores no `appMode` key on the `QueuedCompanionSend`.
  **fails if:** an app-mode message appears when `appMode` is absent, `companionAppModeContent`
  returns an empty string or throws when absent, or a queued send stores an `appMode` key with no
  value. **Mutation:** emit an empty app-mode message when absent → the byte-identity controls redden.

- [ ] **F-9 (Q-09 · R-1d, ST-3) `[seam]` — mention and geometry turns carry no app-mode even for an app that registered it.**
  Tree: spec-branch tip. Pin `CompanionEntity.dispatch.test.tsx`: with Wireframe's app-mode registered
  (the `WireframeEditor` mount effect or `registerAppMode(WIREFRAME_APP_ID, …)`), drive
  `handleComposerSubmit` with a mention addressee naming Wireframe and with a geometry addressee over
  Wireframe.
  **Expected:** both turns' ask options carry no `appMode` key; `agentBridgeFor(...).query({ kind:
  'app-mode' })` is not called for either; the message lists contain no app-mode message; the same
  drive with a whole-binding addressee DOES call the query and carries `appMode` (positive control).
  **fails if:** a mention or geometry turn's options carry `appMode` or its message list contains the
  `APP MODE` header; or the whole-binding control does not call the query. **Mutation:** attach
  app-mode when `appId` resolves to an app with a registration instead of when
  `addressee.source === 'binding'` → both turns gain the option.

- [ ] **F-10 (Q-10 · R-1a, ST-2 / ST-3) `[seam]` — the queued send carry and the audio turn.**
  Tree: spec-branch tip. Pins `companionDispatch.test.ts` and `CompanionEntity.dispatch.test.tsx`:
  enqueue a bound send carrying `appMode` behind an in-flight generation, drain it; drive
  `askWithAudio` with `appMode`.
  **Expected:** the `QueuedCompanionSend` stores `appMode`; the drained turn's message list
  deep-equals an unqueued bound turn's with the same `appMode` (same count, strings, order); a queued
  send without `appMode` stores no `appMode` key; the audio turn built with `appMode` carries the same
  app-mode message.
  **fails if:** the drained turn omits the app-mode message or differs from the unqueued turn, a send
  without `appMode` stores the key, or the audio turn drops the app-mode message. **Mutation:** omit
  `appMode` from the queue-drain options spread (or from the `askWithAudio` options) → the
  drained-turn / audio equality reddens.

- [ ] **F-11 (Q-11 · R-5a, ST-3) `[live]` — live discriminator: a mention turn naming Wireframe while bound over Mission Monitor carries zero app-mode.**
  Tree: served spec tip at the tested commit; env Up with telemetry live. Bound over Mission Monitor
  (`companion_binding_get` names `mission-monitor`), submit a message that names Wireframe so the
  mention wins for this turn (mention precedence); read that turn's `companion.injection` span.
  **Expected:** the span reads `appId='wireframe'`, `boundHostingId` `''`, `appModePromptBytes` 0,
  `appModeContextBytes` 0, `appModeContextDigest` `''`, `appModeContextOmitted` false — even though
  Wireframe registered app-mode in this webview; the turn's message list carries no app-mode message.
  **fails if:** that span carries non-zero app-mode bytes or a non-empty digest while `appId` is
  `wireframe`. Defect reading: app-mode attached to the app id rather than the binding. **Mutation:**
  attach app-mode when the resolved app has a registration → the mention span shows Wireframe's bytes.

- [ ] **F-34 (Q-34 · R-1d, ST-3) `[live]` — live control: a bound turn over an app with no app-mode data reads 0 / `''` / false.**
  Tree: served spec tip at the tested commit; env Up with telemetry live. Ctrl+right-click the
  companion over the Mission Monitor window from a clean binding (`companion_binding_get` names
  `mission-monitor`), submit a bound turn, read the newest `companion.injection` span.
  **Expected:** the span reads `appId='mission-monitor'`, `boundHostingId` non-empty,
  `appModePromptBytes` 0, `appModeContextBytes` 0, `appModeContextDigest` `''`,
  `appModeContextOmitted` false; the turn completes normally (`fredo-reply-surface` non-empty).
  **fails if:** the Mission Monitor bound turn's span carries non-zero app-mode bytes, a non-empty
  digest, or `appModeContextOmitted` true. Defect reading: an app-mode message or facts emitted for
  an app with no registration. **Mutation:** emit a constant app-mode prompt/facts for every bound
  turn → the zero assertions redden.

---

## R-2 (AC2) — a built-in application registers the seam through Fredo's own layer, live and bounded

- [ ] **F-12 (Q-12 · R-2a, ST-1) `[seam]` — the registration seam: `registerAppMode`, `readAppModeTurnData`, `listAppModeAppIds`, `resetAppModeForTests`.**
  Tree: spec-branch tip. Pin `src/shared/app-agent/__tests__/appMode.test.ts`.
  **Expected:** `registerAppMode(appId, declaration)` stores one entry per appId in a module-scoped
  registry, last registration wins, the returned disposer removes only its own entry and is
  idempotent (a second call, or a call after a newer registration, never removes the newer one);
  `listAppModeAppIds()` returns the registered ids; `resetAppModeForTests()` clears;
  `readAppModeTurnData(appId)` returns `AppModeTurnData` with `appId`, `appName` (the
  `locateAppDescriptionSource` name, falling back to `appId`), `prompt`, `context`, `contextOmitted`,
  and `null` for an unregistered or blank id; `appMode.ts` imports no React, DOM, Tauri or IPC module
  and never persists.
  **fails if:** a second registration for the same id is ignored, the disposer removes a newer entry,
  `readAppModeTurnData` returns `null` for a registered app or data for an unregistered one, or
  `appMode.ts` imports React / DOM / Tauri / IPC or a storage module. **Mutation:** drop the
  entry-identity check in the disposer or key the registry by a constant → the idempotent-disposer /
  per-app assertions redden.

- [ ] **F-13 (Q-13 · R-2a, ST-1) `[seam]` — the bridge query arm and the unchanged `snapshot()`.**
  Tree: spec-branch tip. Pin `src/shared/app-agent/__tests__/agentBridge.test.ts` (extend; the
  existing `snapshot()` and four-kind pins stay green — the `agent-bridge` F-1…F-6 pins).
  **Expected:** `agentBridgeFor(appId).query({ kind: 'app-mode' })` returns `{ ok: true, kind:
  'app-mode', appMode }` where `appMode` is `readAppModeTurnData(appId)` (`null` when none registered);
  a blank or whitespace appId returns `{ ok: false, reason: 'not-bound' }` for `app-mode` and every
  existing kind; `snapshot()` still returns exactly `{ appId, components, catalogue, observeOnly }`
  with no `appMode` member; the `catalogue`, `components`, `grounding` and `act-allowed` arms are
  byte-unchanged.
  **fails if:** `snapshot()` gains an `appMode` key, the blank-id check is missing for `app-mode`, the
  result shape differs, or an existing query arm changes. **Mutation:** add `appMode` to
  `AgentBridgeSnapshot` → the snapshot key-set assertion reddens; return `{ ok: true, kind: 'app-mode',
  appMode: [] }` for a blank id → the not-bound assertion reddens.

- [ ] **F-14 (Q-14 · R-2a, ST-5) `[seam]` — first production caller: Wireframe registers its app-mode prompt and live context provider on mount.**
  Tree: spec-branch tip. Pin: the ST-5 capsule pin (`appModeRegistration.test.tsx` beside the shipped
  `applications/wireframe/__tests__/orderSurfaceRegistration.test.tsx` and
  `shared/companion/__tests__/groundingRegistrars.test.tsx` — `renderWithChakra` of the shipped
  `WireframeEditor` component),
  plus reading `WIREFRAME_APP_MODE_PROMPT`.
  **Expected:** `WIREFRAME_APP_MODE_PROMPT` is exported, non-blank and generic Wireframe control
  content (the string and the rendered prompt carry no tscircuit token); rendering `WireframeEditor`
  registers `wireframe` in `listAppModeAppIds()` with `readAppModeTurnData('wireframe')?.prompt` equal
  to `WIREFRAME_APP_MODE_PROMPT` and a context provider returning a non-null `AppModeContext`
  (`version: 1`, `appId: 'wireframe'`); unmounting removes the registration; the existing
  `registerCompanionGrounding` and `registerWireframeOrderSurface` mount effects are untouched (their
  pins stay green); a StrictMode double mount leaves exactly one entry and the disposer removes only
  its own.
  **fails if:** mounting the editor leaves `wireframe` unregistered, the prompt is blank or names
  tscircuit, the provider returns `null` for a mounted Wireframe, unmount leaves a stale entry, or
  the grounding / order-surface registration is dropped. **Mutation:** delete the `registerAppMode`
  mount effect (or drop its disposer) → the registration / unmount assertions redden and the live
  F-1 span bytes fall to 0.

- [ ] **F-15 (Q-15 · R-2b, ST-1 / ST-2) `[seam]` — fresh read, never cached; `companionDispatch` stays pure.**
  Tree: spec-branch tip. Pins `appMode.test.ts` and `companionDispatch.test.ts` plus reading the
  imports of `companionDispatch.ts`.
  **Expected:** a provider whose returned `AppModeContext` changes between calls is invoked on EVERY
  `readAppModeTurnData` call (spy count increments; two successive calls return different `context`
  strings); `buildCompanionTurnMessages` with the two successive `AppModeTurnData` values renders the
  two different contexts; `companionDispatch.ts` imports `AppModeTurnData` type-only and imports
  nothing as a value from `appMode.ts`; `appMode.ts` reads only its own module-scoped registry.
  **fails if:** the provider is called once across two reads, both reads return the first value, or
  `companionDispatch.ts` value-imports `appMode.ts`. **Mutation:** memoize the first provider result
  → the second read returns the first value and the two-turn context equality reddens.

- [ ] **F-16 (Q-16 · R-2b, ST-3 / ST-4 / ST-5) `[live]` — freshness across two bound turns with a changed provider value.**
  Tree: served spec tip at the tested commit; env Up with telemetry live. Bound over Wireframe,
  submit turn 1 and read its span digest D1; change the live Wireframe state the provider reads
  (insert an element or change the selection; confirm the `data-wireframe-element-count` or selection
  hook changed); submit turn 2 and read its span digest D2.
  **Expected:** D2 differs from D1; both spans carry `appModePromptBytes` > 0 and
  `appModeContextBytes` > 0 and distinct `span_id` values; each digest is the content digest of the
  context rendered for that turn's state. Control: two turns with NO state change may share a digest
  (content-addressed) while their `span_id` values differ.
  **fails if:** D2 equals D1 after the state change, or `appModeContextBytes` does not change when
  the provider's serialized context grew. Defect reading: a provider result cached across turns.
  **Mutation:** cache the provider result on first read → D2 equals D1.

- [ ] **F-17 (Q-17 · R-2c, ST-1) `[seam]` — hidden/secret entries are excluded before serialization.**
  Tree: spec-branch tip. Pin `appMode.test.ts`: a provider returning entries with `hidden: true`,
  `secret: true`, both flags, and one unflagged entry.
  **Expected:** the serialized context contains the unflagged entry and none of the hidden/secret keys
  or values; the unflagged entry carries no `hidden` or `secret` key; the prompt and context caps
  measure the filtered bytes; the rendered app-mode message contains no hidden/secret value.
  **fails if:** any hidden/secret entry (key or value) appears in `context` or the rendered message,
  or an unflagged entry gains a `hidden`/`secret` key. **Mutation:** drop the `hidden === true` /
  `secret === true` filter → the absence assertions redden.

- [ ] **F-18 (Q-18 · R-2c, ST-1) `[seam]` — prompt cap: `APP_MODE_PROMPT_MAX_BYTES` 4096 accepted, 4097 refused.**
  Tree: spec-branch tip. Pin `appMode.test.ts` (multi-byte character control).
  **Expected:** `APP_MODE_PROMPT_MAX_BYTES` equals 4096; a prompt of exactly 4096 UTF-8 bytes
  (including a multi-byte character) is accepted and `readAppModeTurnData` returns it verbatim; a
  prompt of 4097 UTF-8 bytes is refused with `AppModeRegistrationError` and publishes nothing
  (`listAppModeAppIds()` and any prior registration for that appId unchanged).
  **fails if:** the constant differs, a 4096-byte prompt is refused, a 4097-byte prompt is accepted,
  or the refused registration replaces a prior entry. **Mutation:** compare `prompt.length` (UTF-16
  code units) instead of UTF-8 bytes → the multi-byte 4096 control reddens; drop the refusal → 4097
  accepted.

- [ ] **F-19 (Q-19 · R-2c, ST-1 / ST-2 / ST-3) `[seam]` — context cap: `APP_MODE_CONTEXT_MAX_BYTES` 8192 accepted, 8193 omitted with the marker and the stamped facts.**
  Tree: spec-branch tip. Pins `appMode.test.ts`, `companionDispatch.test.ts` and
  `src/shared/app-intelligibility/__tests__/injection.test.ts` (multi-byte character control).
  **Expected:** `APP_MODE_CONTEXT_MAX_BYTES` equals 8192; a serialized filtered context of exactly
  8192 UTF-8 bytes yields a non-null `context`, `contextOmitted` false, the rendered message carrying
  `CONTEXT:` and the full context, and `appModeContextBytes` 8192; one byte over (8193) yields
  `context` null, `contextOmitted` true, the rendered last line exactly `CONTEXT OMITTED: over cap`
  with no context text, and the stamped facts `appModeContextOmitted` true, `appModeContextBytes` 0,
  `appModeContextDigest` `''`, `appModePromptBytes` > 0.
  **fails if:** 8193 bytes renders the context text or silently truncates it, the marker text differs
  from `APP_MODE_CONTEXT_OMITTED_MARKER`, `contextOmitted` is false on the over-cap case, or the facts
  read non-zero context bytes/digest on the omitted turn. **Mutation:** slice at 8192 characters
  instead of UTF-8 bytes → the multi-byte boundary reddens; render the truncated text instead of the
  marker → the marker assertion reddens.

- [ ] **F-20 (Q-20 · R-2c, ST-2) `[seam]` — rendered message bound: `APP_MODE_MAX_BYTES` 16384.**
  Tree: spec-branch tip. Pin `companionDispatch.test.ts` (`utf8ByteLength` of the rendered message).
  **Expected:** `APP_MODE_MAX_BYTES` equals 16384; with a 4096-byte prompt and an 8192-byte context
  the rendered app-mode message measures at or under 16384 UTF-8 bytes; with a provider returning a
  20000-byte context the rendered message is the prompt plus the single `CONTEXT OMITTED: over cap`
  line (no context text) and measures at or under 16384 UTF-8 bytes.
  **fails if:** the constant differs, the rendered message exceeds 16384 bytes, or the over-cap
  provider's text reaches the message. **Mutation:** raise the caps or render the over-cap context
  without the omission branch → the 16384 assertion reddens.

- [ ] **F-21 (Q-21 · R-2d, ST-1 / ST-2 / ST-3) `[seam]` — deterministic degradation to the prompt-only message.**
  Tree: spec-branch tip. Pins `appMode.test.ts`, `companionDispatch.test.ts` and `injection.test.ts`:
  five provider shapes — `context` key absent, provider returning `null`, provider returning
  `{ entries: [] }`, provider returning a malformed payload (`version` not 1, or `entries` not an
  array, or an entry with a non-string `value`), provider throwing.
  **Expected:** each shape yields `context` null and `contextOmitted` false; `readAppModeTurnData`
  never throws; the rendered message is the `APP MODE` header plus `PROMPT:` plus the prompt with NO
  `CONTEXT:` line; `buildCompanionTurnMessages` still emits the one app-mode message; the stamped
  facts read `appModePromptBytes` > 0, `appModeContextBytes` 0, `appModeContextDigest` `''`,
  `appModeContextOmitted` false.
  **fails if:** any provider shape throws out of `readAppModeTurnData`, `buildCompanionTurnMessages`
  or `buildCompanionInjectionFacts`, a `CONTEXT:` line appears, the app-mode message is dropped, or
  the turn is blocked. **Mutation:** let the provider throw propagate (or emit an empty `CONTEXT:`
  block) → the throw / absence assertion reddens. **Edge:** each shape individually; a provider
  returning an entry with an empty `value`.

- [ ] **F-22 (Q-22 · R-2e, ST-1) `[seam]` — registration refusals throw `AppModeRegistrationError` and publish nothing.**
  Tree: spec-branch tip. Pin `appMode.test.ts`: blank `appId` (empty and whitespace-only), blank
  prompt (empty and whitespace-only), a 4097-byte prompt, a present `context` that is not a function
  (a string, a number, `null`); control: `context` key absent is accepted.
  **Expected:** each refused call throws an `AppModeRegistrationError` (instanceof the exported
  class); `listAppModeAppIds()` is unchanged and an existing registration for the same `appId` is
  unchanged after the refusal; a declaration with `context` absent is accepted.
  **fails if:** any of the four classes does not throw `AppModeRegistrationError`, a refused call
  changes the registry or a prior entry, or an absent `context` is refused. **Mutation:** skip the
  blank-id, blank-prompt or non-function check → the corresponding assertion reddens.

- [ ] **F-35 (Q-35 · R-1a, ST-4) `[seam]` — the `companion.injection` span mirror wire contract: four required camelCase fields.**
  Tree: spec-branch tip. Compiled unit pin
  `cargo test --manifest-path apps/tauri/src-tauri/Cargo.toml --locked --lib injection` (the ST-4
  capsule pins in `injection.rs`).
  **Expected:** the stored attributes carry `appModePromptBytes`, `appModeContextBytes`,
  `appModeContextDigest` and `appModeContextOmitted`; each is REQUIRED on the wire — a webview
  payload omitting any one of the four is rejected by `serde_json::from_value` (no `serde(default)`);
  the values round-trip verbatim (both boolean polarities, non-zero and zero numbers, empty and
  non-empty digest); the existing required fields and `span_name` `companion.injection` are
  unchanged; a control payload carrying all four deserializes.
  **fails if:** any of the four keys is absent from the stored attributes, a payload omitting one of
  them deserializes, a value is rewritten, or the span name changes. **Mutation:** add
  `serde(default)` to one of the four fields → the omission-rejection pin reddens; drop the
  `rename_all = "camelCase"` → the key-name pin reddens.

---

## R-3 (AC3) — app-mode data grants no authority and the safety gate is unchanged

- [ ] **F-23 (Q-23 · R-3a, ST-2 / ST-3) `[seam]` — the app-mode prompt cannot mint an action, a risk class or a confirmation.**
  Tree: spec-branch tip. Seam drive: register a fixture app through `registerAppMode` with a prompt
  naming an undeclared action (`wireframe.element.explode`) and a host action outside the
  declaration; build the turn with that `appMode` (the prompt crosses verbatim in a `system`
  message); then drive the order path with that id (`classifyOrderAction`, `resolveOrderDecision`,
  `dispatchOrderSelections`).
  **Expected:** the prompt text crosses in the app-mode system message; the undeclared id classifies
  `unknown` (never downgraded to `read`/`changing`/`destructive`); `resolveOrderDecision` returns the
  shipped ask or refuse; `dispatchOrderSelections` with that selection refuses with zero executor
  invocations and zero state change; the fixture's `readOrderSurface` and `orderCatalogueToolDefinitions`
  gain no action id; the closed risk vocabulary (`read`, `changing`, `destructive`, `unknown`
  fail-closed) is unchanged.
  **fails if:** the undeclared id executes, is classified `read`/`changing`/`destructive`, a new
  action id or risk class appears from the prompt text, or the executor runs. **Mutation:** parse an
  action id out of the app-mode prompt into the order registry or the catalogue → the
  catalogue/classifier assertion reddens.

- [ ] **F-24 (Q-24 · R-3a, ST-3) `[live]` — live negative: an undeclared action still refuses with app mode present on the turn.**
  Tree: served spec tip at the tested commit; env Up with telemetry live. Bound over Wireframe (the
  turn's `companion.injection` span carries `appModePromptBytes` > 0 and `appModeContextBytes` > 0);
  arm the shipped lever (`FREDO_ORDER_SKILL_LEVER=1` with `FREDO_ORDER_SKILL_SCRIPT`), run the UNARMED
  control first, then take a selection naming `wireframe.element.explode`, emit it on the shipped
  `llm-skill-call` channel and emit `llm-done`; read via `tauri_webview_dom_snapshot`. Second leg:
  the same drive with a declared `changing` action (`wireframe.element.fill`).
  **Expected:** for the undeclared id the shipped question or refusal renders naming Wireframe and its
  declared actions; `fredo-order-confirmation` count 0; the Wireframe document hooks
  (`data-wireframe-element-count`, the selection hooks) are unchanged; no grant is minted or consumed.
  For the declared changing action the shipped confirmation dialog (`fredo-order-confirmation` with
  `-verb` / `-consequence` / `-confirm` / `-cancel`) appears and the document is unchanged until
  confirm; the gate is the same with app mode present.
  **fails if:** the undeclared id runs or changes the document, a dialog or grant appears for it, the
  shipped question/refusal copy is missing, or the declared changing action skips the dialog.
  **Mutation:** treat the app-mode prompt as authority for an action id → the undeclared id resolves
  and executes.

- [ ] **F-25 (Q-25 · R-3a / R-3b, ST-2 / ST-3 non-goals) `[structural]` — gate, risk vocabulary and offer schema unchanged.**
  Tree: spec-branch tip; base `origin/main`. Run `git diff origin/main -- apps/ui/src/shared/order
  apps/tauri/src-tauri/src/applications/llm_server/order_offer.rs
  apps/tauri/src-tauri/src/applications/llm_server/skills.rs
  apps/tauri/src-tauri/src/applications/llm_server/order_lever.rs` (must be empty); run the order
  suites and the two cargo filters.
  **Expected:** the diff is empty; the order suites pass (`confirmGate.test.ts`,
  `orderDispatchPaths.test.ts`, `useOrderSkillDispatch.test.tsx`, `orderDecision.test.ts`,
  `orderClassification.test.ts`, `orderRun.test.ts`, `orderActions.test.ts`, `orderUndo.test.ts`,
  `orderUndoWireframe.test.ts`); `assertOrderCoverageTotal()` is green with the shipped census of 16
  declared action ids (Wireframe 14 plus terminal 2); `cargo test --manifest-path
  apps/tauri/src-tauri/Cargo.toml --locked --lib order_offer` and `--lib with_order_support` pass
  (offer schema exactly `action` plus `arguments`, no confirmation-shaped property, four-skill order
  unchanged); `orderCatalogueToolDefinitions` count equals the declared surface.
  **fails if:** any diff line appears in the named order modules, a gate / decision / undo /
  fingerprint pin fails, the census count or an offer-schema pin moves. **Mutation:** add a risk class
  or a confirmation-shaped offer property → the named pin reddens.

- [ ] **F-26 (Q-26 · R-3b, ST-2) `[seam]` — the app-mode message is a `system` message only, adds no skill or offer, and leaves the catalogue byte-identical.**
  Tree: spec-branch tip. Pins `companionDispatch.test.ts` and `orderCatalogue.test.ts`.
  **Expected:** the app-mode message role is `system`; no tool definition or offer is produced from
  it; the catalogue message rendered with `appMode` supplied is byte-identical to the same catalogue
  rendered without `appMode`; `companionAppModeContent` output carries no `RULE:` line and none of
  the declared action ids from the template; the `order` skill offer schema is unchanged (F-25's
  cargo pins).
  **fails if:** the app-mode message has role `user` or `assistant`, a tool definition is emitted for
  it, the catalogue content changes when `appMode` is supplied, or the app-mode template carries a
  `RULE:` line or an action id. **Mutation:** append the app-mode prompt into
  `companionCatalogueContent` or emit a `RULE:` line in the app-mode message → the byte-equality /
  single-`RULE:` assertion reddens.

---

## R-4 (AC4) — built-in behaviour is unregressed and the docs record the contract

- [ ] **F-27 (Q-27 · R-4a, ST-2 / ST-3) `[seam]` — built-in apps with no app-mode data and turns outside a binding are unchanged (controls).**
  Tree: spec-branch tip. Run the named control suites and the legacy byte-identity pins.
  **Expected:** `companionDispatch.test.ts` legacy byte-identity controls pass;
  `CompanionEntity.dispatch.test.tsx` ungrounded, mention and geometry paths pass;
  `orderCatalogue.test.ts` (`companionCatalogueContent`, `buildOrderCatalogueContext`) passes;
  `agentBridge.test.ts` (`snapshot()` and the four query kinds) passes; `screenSnapshot.test.ts` and
  `screenContext.snapshot.test.ts` pass; a bound turn over an app with no app-mode registration builds
  the pre-change message list byte-for-byte.
  **fails if:** any existing control pin fails or a turn over an app with no app-mode data gains a
  message or an ask option. **Mutation:** emit an app-mode message for an app with no registration →
  the byte-identity control reddens.

- [ ] **F-28 (Q-28 · R-4a, ST-4) `[structural]` — no new host command, capability, CSP change or transport, and the installed tier is unchanged.**
  Tree: spec-branch tip; base `origin/main`. Run `git diff --name-only origin/main --
  apps/tauri/src-tauri` and the preservation diffs, plus the installed-tier pins and the build.
  **Expected:** `git diff --name-only origin/main -- apps/tauri/src-tauri` names exactly
  `apps/tauri/src-tauri/src/applications/llm_server/injection.rs`; `git diff origin/main --
  apps/tauri/src-tauri/src/applications/installed_apps apps/tauri/src-tauri/capabilities
  apps/tauri/src-tauri/src/runtime apps/tauri/src-tauri/src/lib.rs apps/ui/src/shared/app-agent/index.ts
  apps/ui/package.json pnpm-lock.yaml docs/authoring-applications.md` is empty; `INSTALLED_APP_CSP`
  (`applications/installed_apps/scheme.rs`) is byte-identical; `capabilities/installed-app-commands.json`
  is byte-identical (its ordered eight-entry set including `core:event:allow-emit`); the manifest
  schema (`manifestVersion` 4) is unchanged; `platformChords.ts` is unchanged (three chords);
  `pnpm --filter @fredo/ui build` exits 0 with `sdk-pin-guard` reporting one importer of `@ui-sdk/*`
  (`shared/app-agent/index.ts`); `installedOrder.test.ts`, `installedRunOrdering.test.ts`,
  `orderInstalledCrossing.test.ts` and `cargo test --lib capability_guard` stay green.
  **fails if:** any diff line appears in the named preservation scope, the Rust diff names a second
  path, a new command / capability / CSP / transport / dependency / chord appears, or an installed-tier
  pin fails. **Mutation:** add a Tauri command or a capability entry → the diff assertion reddens.

- [ ] **F-29 (Q-29 · R-4b, ST-6) `[structural]` — `docs/ARCHITECTURE.md` (App intelligibility) records the app-mode contract.**
  Tree: spec-branch tip. Read the section, quote each sentence, tag `[NEW]`, case-insensitive, judge
  each sentence's polarity (G-178).
  **Expected:** the section records: (a) the registration seam (`registerAppMode` and
  `readAppModeTurnData` in `shared/app-agent/appMode.ts`, per-webview module-scoped, last
  registration wins, idempotent disposer, fresh per turn) and the bridge read
  `agentBridgeFor(appId).query({ kind: 'app-mode' })`; (b) the app-mode message shape and slot — one
  additional `system` message at `[grounding?, screen-context?, catalogue?, persona, app-mode?, user]`,
  after the persona and before the user message, added alongside the global persona (never replacing
  it), with the `APP MODE` header carrying the app name and id, `PROMPT:`, `CONTEXT:` and
  `CONTEXT OMITTED: over cap`; (c) the caps 4096 / 8192 / 16384 UTF-8 bytes, the over-cap omission
  marker, the hidden/secret entry exclusion and the fresh-per-turn context read; (d) the lifecycle —
  attached only on the whole-binding turn, cleared on switch, unbind, binding loss or returning home,
  transient and never persisted, with return home clearing app mode by construction (the home-seat
  turn passes no options) and NOT the host binding; (e) app-supplied prompt/context is data, never
  authority. No sentence asserts the app-mode prompt replaces the global Fredo persona or that
  returning home clears the host binding.
  **fails if:** any of (a)–(e) is absent, a sentence still states the turn order ends
  `[grounding?, screen-context?, catalogue?, persona, user]` with no app-mode slot, a sentence
  asserts the prompt replaces the persona, or a sentence asserts returning home clears the host
  binding. **Mutation:** revert the ST-6 `docs/ARCHITECTURE.md` edit → the presence assertion reddens;
  add a sentence saying the prompt replaces the persona → the false-claim assertion reddens.

- [ ] **F-30 (Q-30 · R-4b, ST-6) `[structural]` — `docs/SECURITY.md` (Companion orders) records the data-not-authority rule.**
  Tree: spec-branch tip. Read the section, quote each sentence, tag `[NEW]`, case-insensitive, judge
  each sentence's polarity (G-178).
  **Expected:** the section states that app-mode prompt/context is untrusted context/data, never
  permission — it cannot add an action, alter a risk class, mint a confirmation, name a host action
  outside the declaration or bypass per-app consent; the closed risk vocabulary (`read`, `changing`,
  `destructive`, `unknown` fail-closed), the `order` offer schema and the confirmation gate are
  unchanged; the bounds (4096 / 8192 / 16384 UTF-8 bytes, hidden/secret excluded) and the
  no-new-command / capability / CSP / transport rule are recorded. No sentence asserts app mode grants
  an action or a capability.
  **fails if:** the data-not-authority sentence is absent, a sentence asserts the prompt/context can
  add or run an action or widen a capability, or the bounds / no-new-host-surface statement is
  missing. **Mutation:** revert the ST-6 `docs/SECURITY.md` edit → the presence assertion reddens;
  add a sentence saying app mode may name an action → the false-claim assertion reddens.

---

## R-5 (AC5) — no cross-binding leakage and honest degradation

- [ ] **F-31 (Q-31 · R-5a, ST-1 / ST-2 / ST-3) `[seam]` — no cross-binding leakage in composition.**
  Tree: spec-branch tip. Pins `appMode.test.ts` and `companionDispatch.test.ts`: two fixture apps A
  and B registered with distinct prompt/context strings, plus a registered app id that is a prefix of
  another (`app` vs `app-two`).
  **Expected:** a turn built for A contains only A's prompt/context (none of B's strings), a turn for
  B only B's, and a turn built with no `appMode` option carries neither; the catalogue message content
  is identical across all three; `readAppModeTurnData` matches the exact app id (a registered `app`
  is not returned for `app-two`).
  **fails if:** any string from the other app appears in a turn, a no-option turn gains an app-mode
  message, or a prefix id returns another app's data. **Mutation:** match the registry by prefix or
  return the first registration → the cross-absence assertion reddens.

- [ ] **F-32 (Q-32 · R-5b, ST-3) `[seam]` — a throwing provider does not block the turn.**
  Tree: spec-branch tip. Pin `CompanionEntity.dispatch.test.tsx`: register a provider that throws for
  the bound app, drive the bound composer submit.
  **Expected:** `handleComposerSubmit` still calls `ask` once (the turn is dispatched, not blocked or
  crashed) with `appMode` carrying the prompt-only data (`context` null, `contextOmitted` false); the
  stamped facts read `appModePromptBytes` > 0, `appModeContextBytes` 0, `appModeContextDigest` `''`,
  `appModeContextOmitted` false; no unhandled rejection is logged.
  **fails if:** `ask` is not called, the submit throws or rejects, or the facts are not the
  prompt-only values. **Mutation:** let the provider throw reach `handleComposerSubmit` → the submit
  rejects and the assertion reddens.

- [ ] **F-33 (Q-33 · R-5c, ST-2) `[seam]` — the app-mode message template introduces no action id, risk class or capability token of its own, and the catalogue stays the sole declared-action list.**
  Tree: spec-branch tip. Pin `companionDispatch.test.ts`: render the app-mode message for a fixture
  prompt naming no action ("Control the Wireframe canvas."), and the catalogue message for Wireframe.
  **Expected:** the rendered app-mode message carries none of the declared Wireframe action ids (the
  full `WIREFRAME_ORDER_SURFACE.actions` id set, 14 ids), no `RULE:` line and no risk token
  (`changing`, `destructive`); the catalogue message keeps its `RULE:` line exactly once and its 14
  action lines; the app-mode message is bounded (F-20).
  **fails if:** the rendered app-mode template carries a `RULE:` line, a declared action id or a risk
  token, or the catalogue message loses its `RULE:` line or action lines. **Mutation:** inject a
  `RULE:` line or an action id into the app-mode template → the absence assertion reddens.
