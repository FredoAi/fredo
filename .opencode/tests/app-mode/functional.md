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

- [x] **F-1 (Q-01 · R-1a, ST-3 / ST-4) `[live]` — a bound turn over Wireframe writes the four app-mode facts on its `companion.injection` receipt.**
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

- [x] **F-2 (Q-02 · R-1a, ST-2) `[seam]` — the app-mode turn slot and message shape.**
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

- [x] **F-3 (Q-03 · R-1e, ST-2) `[seam]` — the global persona is preserved alongside app mode.**
  Tree: spec-branch tip. Pin `companionDispatch.test.ts`.
  **Expected:** with `appMode` supplied, the persona system message is byte-identical to
  `FREDO_CHAT_PERSONA` and stays in its existing position; the app-mode prompt appears in its own
  additional message, never replacing or editing the persona message; the legacy persona-only
  controls stay green.
  **fails if:** the persona message is missing, reordered, or its content differs when `appMode` is
  supplied, or the app-mode prompt replaces the persona text. **Mutation:** swap the persona content
  for the app-mode prompt when `appMode` is present → the byte-equality assertion reddens.

- [x] **F-4 (Q-04 · R-1b, ST-1 / ST-2) `[seam]` — switching the bound app replaces the app-mode data (two registrations).**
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

- [x] **F-5 (Q-05 · R-1b, ST-3 / ST-5) `[live]` — live switch Wireframe → Mission Monitor.**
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

- [x] **F-6 (Q-06 · R-1c, ST-3) `[live]` — binding loss clears app mode.**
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

- [x] **F-7 (Q-07 · R-1c, ST-3) `[seam]` — home-seat and unbound turns carry no `appMode` option.**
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

- [x] **F-8 (Q-08 · R-1d, ST-2) `[seam]` — the legacy message list is byte-identical when no app-mode is supplied.**
  Tree: spec-branch tip. Pin `companionDispatch.test.ts` (the pre-change legacy byte-identity
  controls re-run) plus `createCompanionSendQueue`.
  **Expected:** with `appMode` absent (key undefined), `buildCompanionTurnMessages` output is
  byte-identical to the pre-change list for the legacy pair, grounding-only, screen-only and
  grounding-plus-screen shapes; `companionAppModeContent({})` returns `null`; a queued send with no
  `appMode` stores no `appMode` key on the `QueuedCompanionSend`.
  **fails if:** an app-mode message appears when `appMode` is absent, `companionAppModeContent`
  returns an empty string or throws when absent, or a queued send stores an `appMode` key with no
  value. **Mutation:** emit an empty app-mode message when absent → the byte-identity controls redden.

- [x] **F-9 (Q-09 · R-1d, ST-3) `[seam]` — mention and geometry turns carry no app-mode even for an app that registered it.**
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

- [x] **F-10 (Q-10 · R-1a, ST-2 / ST-3) `[seam]` — the queued send carry and the audio turn.**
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

- [x] **F-11 (Q-11 · R-5a, ST-3) `[live]` — live discriminator: a mention turn naming Wireframe while bound over Mission Monitor carries zero app-mode.**
  Tree: served spec tip at the tested commit; env Up with telemetry live. Bound over Mission Monitor
  (`companion_binding_get` names `mission-monitor`), submit a message that names Wireframe so the
  mention wins for this turn (mention precedence); read that turn's `companion.injection` span.
  **Expected:** the span reads `appId='wireframe'`, `boundHostingId` `''`, `appModePromptBytes` 0,
  `appModeContextBytes` 0, `appModeContextDigest` `''`, `appModeContextOmitted` false — even though
  Wireframe registered app-mode in this webview; the turn's message list carries no app-mode message.
  **fails if:** that span carries non-zero app-mode bytes or a non-empty digest while `appId` is
  `wireframe`. Defect reading: app-mode attached to the app id rather than the binding. **Mutation:**
  attach app-mode when the resolved app has a registration → the mention span shows Wireframe's bytes.

- [x] **F-34 (Q-34 · R-1d, ST-3) `[live]` — live control: a bound turn over an app with no app-mode data reads 0 / `''` / false.**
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

- [x] **F-12 (Q-12 · R-2a, ST-1) `[seam]` — the registration seam: `registerAppMode`, `readAppModeTurnData`, `listAppModeAppIds`, `resetAppModeForTests`.**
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

- [x] **F-13 (Q-13 · R-2a, ST-1) `[seam]` — the bridge query arm and the unchanged `snapshot()`.**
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

- [x] **F-14 (Q-14 · R-2a, ST-5) `[seam]` — first production caller: Wireframe registers its app-mode prompt and live context provider on mount.**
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

- [x] **F-15 (Q-15 · R-2b, ST-1 / ST-2) `[seam]` — fresh read, never cached; `companionDispatch` stays pure.**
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

- [x] **F-16 (Q-16 · R-2b, ST-3 / ST-4 / ST-5) `[live]` — freshness across two bound turns with a changed provider value.**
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

- [x] **F-17 (Q-17 · R-2c, ST-1) `[seam]` — hidden/secret entries are excluded before serialization.**
  Tree: spec-branch tip. Pin `appMode.test.ts`: a provider returning entries with `hidden: true`,
  `secret: true`, both flags, and one unflagged entry.
  **Expected:** the serialized context contains the unflagged entry and none of the hidden/secret keys
  or values; the unflagged entry carries no `hidden` or `secret` key; the prompt and context caps
  measure the filtered bytes; the rendered app-mode message contains no hidden/secret value.
  **fails if:** any hidden/secret entry (key or value) appears in `context` or the rendered message,
  or an unflagged entry gains a `hidden`/`secret` key. **Mutation:** drop the `hidden === true` /
  `secret === true` filter → the absence assertions redden.

- [x] **F-18 (Q-18 · R-2c, ST-1) `[seam]` — prompt cap: `APP_MODE_PROMPT_MAX_BYTES` 4096 accepted, 4097 refused.**
  Tree: spec-branch tip. Pin `appMode.test.ts` (multi-byte character control).
  **Expected:** `APP_MODE_PROMPT_MAX_BYTES` equals 4096; a prompt of exactly 4096 UTF-8 bytes
  (including a multi-byte character) is accepted and `readAppModeTurnData` returns it verbatim; a
  prompt of 4097 UTF-8 bytes is refused with `AppModeRegistrationError` and publishes nothing
  (`listAppModeAppIds()` and any prior registration for that appId unchanged).
  **fails if:** the constant differs, a 4096-byte prompt is refused, a 4097-byte prompt is accepted,
  or the refused registration replaces a prior entry. **Mutation:** compare `prompt.length` (UTF-16
  code units) instead of UTF-8 bytes → the multi-byte 4096 control reddens; drop the refusal → 4097
  accepted.

- [x] **F-19 (Q-19 · R-2c, ST-1 / ST-2 / ST-3) `[seam]` — context cap: `APP_MODE_CONTEXT_MAX_BYTES` 8192 accepted, 8193 omitted with the marker and the stamped facts.**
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

- [x] **F-20 (Q-20 · R-2c, ST-2) `[seam]` — rendered message bound: `APP_MODE_MAX_BYTES` 16384.**
  Tree: spec-branch tip. Pin `companionDispatch.test.ts` (`utf8ByteLength` of the rendered message).
  **Expected:** `APP_MODE_MAX_BYTES` equals 16384; with a 4096-byte prompt and an 8192-byte context
  the rendered app-mode message measures at or under 16384 UTF-8 bytes; with a provider returning a
  20000-byte context the rendered message is the prompt plus the single `CONTEXT OMITTED: over cap`
  line (no context text) and measures at or under 16384 UTF-8 bytes.
  **fails if:** the constant differs, the rendered message exceeds 16384 bytes, or the over-cap
  provider's text reaches the message. **Mutation:** raise the caps or render the over-cap context
  without the omission branch → the 16384 assertion reddens.

- [x] **F-21 (Q-21 · R-2d, ST-1 / ST-2 / ST-3) `[seam]` — deterministic degradation to the prompt-only message.**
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

- [x] **F-22 (Q-22 · R-2e, ST-1) `[seam]` — registration refusals throw `AppModeRegistrationError` and publish nothing.**
  Tree: spec-branch tip. Pin `appMode.test.ts`: blank `appId` (empty and whitespace-only), blank
  prompt (empty and whitespace-only), a 4097-byte prompt, a present `context` that is not a function
  (a string, a number, `null`); control: `context` key absent is accepted.
  **Expected:** each refused call throws an `AppModeRegistrationError` (instanceof the exported
  class); `listAppModeAppIds()` is unchanged and an existing registration for the same `appId` is
  unchanged after the refusal; a declaration with `context` absent is accepted.
  **fails if:** any of the four classes does not throw `AppModeRegistrationError`, a refused call
  changes the registry or a prior entry, or an absent `context` is refused. **Mutation:** skip the
  blank-id, blank-prompt or non-function check → the corresponding assertion reddens.

- [x] **F-35 (Q-35 · R-1a, ST-4) `[seam]` — the `companion.injection` span mirror wire contract: four required camelCase fields.**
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

- [x] **F-23 (Q-23 · R-3a, ST-2 / ST-3) `[seam]` — the app-mode prompt cannot mint an action, a risk class or a confirmation.**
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

- [x] **F-24 (Q-24 · R-3a, ST-3) `[live]` — live negative: an undeclared action still refuses with app mode present on the turn.**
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

- [x] **F-25 (Q-25 · R-3a / R-3b, ST-2 / ST-3 non-goals) `[structural]` — gate, risk vocabulary and offer schema unchanged.**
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

- [x] **F-26 (Q-26 · R-3b, ST-2) `[seam]` — the app-mode message is a `system` message only, adds no skill or offer, and leaves the catalogue byte-identical.**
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

- [x] **F-27 (Q-27 · R-4a, ST-2 / ST-3) `[seam]` — built-in apps with no app-mode data and turns outside a binding are unchanged (controls).**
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

- [x] **F-28 (Q-28 · R-4a, ST-4) `[structural]` — no new host command, capability, CSP change or transport, and the installed tier is unchanged.**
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

- [x] **F-29 (Q-29 · R-4b, ST-6) `[structural]` — `docs/ARCHITECTURE.md` (App intelligibility) records the app-mode contract.**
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

- [x] **F-30 (Q-30 · R-4b, ST-6) `[structural]` — `docs/SECURITY.md` (Companion orders) records the data-not-authority rule.**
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

- [x] **F-31 (Q-31 · R-5a, ST-1 / ST-2 / ST-3) `[seam]` — no cross-binding leakage in composition.**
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

- [x] **F-32 (Q-32 · R-5b, ST-3) `[seam]` — a throwing provider does not block the turn.**
  Tree: spec-branch tip. Pin `CompanionEntity.dispatch.test.tsx`: register a provider that throws for
  the bound app, drive the bound composer submit.
  **Expected:** `handleComposerSubmit` still calls `ask` once (the turn is dispatched, not blocked or
  crashed) with `appMode` carrying the prompt-only data (`context` null, `contextOmitted` false); the
  stamped facts read `appModePromptBytes` > 0, `appModeContextBytes` 0, `appModeContextDigest` `''`,
  `appModeContextOmitted` false; no unhandled rejection is logged.
  **fails if:** `ask` is not called, the submit throws or rejects, or the facts are not the
  prompt-only values. **Mutation:** let the provider throw reach `handleComposerSubmit` → the submit
  rejects and the assertion reddens.

- [x] **F-33 (Q-33 · R-5c, ST-2) `[seam]` — the app-mode message template introduces no action id, risk class or capability token of its own, and the catalogue stays the sole declared-action list.**
  Tree: spec-branch tip. Pin `companionDispatch.test.ts`: render the app-mode message for a fixture
  prompt naming no action ("Control the Wireframe canvas."), and the catalogue message for Wireframe.
  **Expected:** the rendered app-mode message carries none of the declared Wireframe action ids (the
  full `WIREFRAME_ORDER_SURFACE.actions` id set, 14 ids), no `RULE:` line and no risk token
  (`changing`, `destructive`); the catalogue message keeps its `RULE:` line exactly once and its 14
  action lines; the app-mode message is bounded (F-20).
  **fails if:** the rendered app-mode template carries a `RULE:` line, a declared action id or a risk
  token, or the catalogue message loses its `RULE:` line or action lines. **Mutation:** inject a
  `RULE:` line or an action id into the app-mode template → the absence assertion reddens.

---

## Tester run — round 1 (2026-12-21, tested commit fad8aee, env 3508)

Served tree: repo root on `spec/3508` @ `fad8aeecbc1bd13cb948faafd40909a9130852d8`; isolated env id
`3508` (slot 5; Vite 16040 / MCP 16041 / OTLP gRPC 16042 / HTTP 16043; PG 51943 boot 1, 52840 boot 2
after the lever-armed Down/Up). Live receipts: `telemetry_spans` queried through the telemetry-query
skill against `.opencode/tmp/envs/3508/manifest.json` (`PG_PORT_SOURCE=postmaster.pid`,
`PG_PASSWORD_SOURCE=keychain`); driver `tauri_driver_session` on MCP 16041 (`ref:true`).

**Verdict: 35/35 PASS** (no FAIL, no UNVERIFIED). Seam command: `pnpm --filter @fredo/ui test:run`
over the seven app-mode pins → **7 files / 238 tests passed**; controls → **12 files / 259 tests**;
installed-tier + wireframe order-surface pins → **4 files / 40 tests**; build →
`pnpm --filter @fredo/ui build` exit 0 (`sdk-pin-guard: 1 importer(s) of @ui-sdk/*`);
Rust (cargo-isolated.ps1, out-of-tree target): `--lib injection` **13 passed** (incl. the two app-mode
pins), `--lib order_offer` **4 passed**, `--lib with_order_support` **2 passed**,
`--lib capability_guard` **23 passed** (all `EXITCODE=0`).

| Row | Class | Result | Evidence (round 1) |
|---|---|---|---|
| F-1 (Q-01) | live | PASS | Span `fb466979-e73e-49ef-8a10-2d3c3a75b453` (boot 2: `a86647a4-1d1b-49cf-a78a-6d7e73485768`, `2cbf5a3d-9e20-452b-a779-f51f41a8c8ad`): `appId='wireframe'`, `boundHostingId='app-wireframe'`, `placementId` non-empty, `appModePromptBytes=363` (= UTF-8 bytes of `WIREFRAME_APP_MODE_PROMPT`), `appModeContextBytes=345`, `appModeContextDigest='13c40e59f29832'`, `appModeContextOmitted=false`; all four keys present; `span_name='companion.injection'`. Turn text "What is on the canvas right now?" (no mention → whole-binding leg); `[companion] llm-done received`. |
| F-2 (Q-02) | seam | PASS | `companionDispatch.test.ts` 91 tests incl. `#3508 ST-2` block: constants verbatim, `companionAppModeContent` null-when-absent, header/labels, EXACTLY ONE system message after persona and before user, order `[grounding, screen-context, catalogue, persona, app-mode, user]`. |
| F-3 (Q-03) | seam | PASS | `companionDispatch.test.ts` Q-03 pins: persona byte-identical to `FREDO_CHAT_PERSONA`, one persona message, app-mode prompt in its own message; legacy `[persona, user]` control. |
| F-4 (Q-04) | seam | PASS | `appMode.test.ts` Q-04/Q-31 + `companionDispatch.test.ts` Q-04/Q-31: fixture apps A/B keep their own prompt/context, none of the other's strings, `listAppModeAppIds` lists both. |
| F-5 (Q-05) | live | PASS | Post-switch bound turn over Mission Monitor: span `28ae7394-21cc-4fdb-9b68-4bcb795c3888` (boot 2 `a1cc00f8-4210-4575-be2c-0b8ba7001eeb`): `appId='mission-monitor'`, `boundHostingId='app-mission-monitor'`, `appModePromptBytes=0`, `appModeContextBytes=0`, `appModeContextDigest=''`, `appModeContextOmitted=false`; no Wireframe app-mode bytes/digest in the switch window. |
| F-6 (Q-06) | live | PASS | Closed `app-wireframe` (`close_app_window` → windows list main+app-mission-monitor); `companion_binding_get` → `{binding:null}`; loss notice rendered ("The Wireframe window I was working in is gone. I won't switch to a different one — open it again and ask me again."); post-loss home-seat turn in `main` (runGeneration 09:31:57Z, llm-done 09:32:01Z) emitted NO new span (count stayed 4, newest `ingested_at` 09:28:26). |
| F-7 (Q-07) | seam | PASS | `CompanionEntity.dispatch.test.tsx` Q-07 pins: home-seat ask passes no options (`lastDispatchOptions` undefined), unbound submit passes no options, bridge never called, no app-mode message, facts 0/0/''/false. |
| F-8 (Q-08) | seam | PASS | `companionDispatch.test.ts` Q-08: legacy pair / grounding-only / screen-only / grounding+screen byte-identical with `appMode` absent or explicit `undefined`; queued send stores no `appMode` key. |
| F-9 (Q-09) | seam | PASS | `CompanionEntity.dispatch.test.tsx` Q-09: geometry and mention turns over a registered Wireframe carry no `appMode` key and never query `app-mode`; whole-binding positive control DOES query once and stamps 363/345/digest. |
| F-10 (Q-10) | seam | PASS | `companionDispatch.test.ts` + `CompanionEntity.dispatch.test.tsx` Q-10: queued send stores `appMode`, drained turn deep-equals the unqueued turn, audio turn carries the same app-mode message, queued send without `appMode` stores no key. |
| F-11 (Q-11) | live | PASS (re-derived drive, G-476) | Mention turn naming Wireframe (`"What is on the Wireframe canvas right now?"`) in the `app-wireframe` webview where Wireframe IS registered: span `847291d9-78bd-4a0f-a2e3-35cf720525ea` → `appId='wireframe'`, `boundHostingId=''`, `appModePromptBytes=0`, `appModeContextBytes=0`, `appModeContextDigest=''`, `appModeContextOmitted=false` (the bound turns in the same webview carry 363/345 — the discriminator the fails-if names). **Literal Mission-Monitor-window variant disclosed:** a mention naming Wireframe submitted from `app-mission-monitor` (bound over Mission Monitor) is refused BEFORE dispatch (`[data-testid="fredo-reply-surface"]` notice, input retained, no llm-done) because the mentioned app is not mounted in that webview (screen context `beaconUnavailable`) — no span; span count stayed 4. The app-mode property is proven where the registered app is mounted. |
| F-12 (Q-12) | seam | PASS | `appMode.test.ts` Q-12: one entry per appId, last wins, identity-guarded idempotent disposer, list/reset, `readAppModeTurnData` shape + appName fallback, unregistered/blank → null; source imports only `../app-intelligibility/description` (no React/Tauri/IPC/storage). |
| F-13 (Q-13) | seam | PASS | `agentBridge.test.ts` app-mode arm: blank/whitespace → `not-bound`; `{ok:true,kind:'app-mode',appMode:null}` before registration and `readAppModeTurnData` after; fresh per query; `snapshot()` key set unchanged (no `appMode`). |
| F-14 (Q-14) | seam | PASS | `appModeRegistration.test.tsx` 7 tests: `WIREFRAME_APP_MODE_PROMPT` non-blank, ≤4096 B, no tscircuit token, no action id; mount registers with prompt equal and non-null live context; live mutation changes the context; unmount removes; StrictMode exactly one entry; stale disposer inert; grounding + order-surface untouched. |
| F-15 (Q-15) | seam | PASS | `appMode.test.ts` Q-15 (provider invoked on every read; two reads differ) + `companionDispatch.test.ts` Q-15 (two rendered contexts differ; `companionDispatch.ts` imports `AppModeTurnData` type-only; no registry symbol referenced). |
| F-16 (Q-16) | live | PASS | D1 `13c40e59f29832` (span `fb466979`, 345 B; state page 1280×800, zoom 32) → changed live state (zoom-in 32→42, page preset desktop→phone 390×844; hooks `data-wireframe-zoom`, `data-wireframe-page`) → turn 2 span `82dce3a8-220f-443e-beb2-70cd8970e105`: `appModeContextDigest='18c3d95cd0987c'`, `appModeContextBytes=342` (grew/changed with the state), prompt 363 > 0; distinct span_ids. Control: three no-state-change turns (`a86647a4`, `2cbf5a3d`, `fb466979`) share digest `13c40e59f29832` with distinct span_ids. |
| F-17 (Q-17) | seam | PASS | `appMode.test.ts` Q-17: hidden/secret/both-flagged excluded (no key or value in context), unflagged entries carry only `{key,value}`, cap measured over filtered bytes (20000-byte hidden entry does not trip the omission). |
| F-18 (Q-18) | seam | PASS | `appMode.test.ts` Q-18: `APP_MODE_PROMPT_MAX_BYTES=4096`; 4096-byte ASCII and multi-byte prompts accepted verbatim; 4097 refused (`AppModeRegistrationError`), prior registration kept, nothing published; 4096 UTF-16 units / 12288 bytes refused. |
| F-19 (Q-19) | seam | PASS | `appMode.test.ts` + `companionDispatch.test.ts` + `injection.test.ts`: 8192-byte serialized filtered context crosses (bytes 8192, digest of same bytes); 8193 → `context:null`, `contextOmitted:true`, last line `CONTEXT OMITTED: over cap`, facts omitted true / context bytes 0 / digest '' / prompt bytes > 0. |
| F-20 (Q-20) | seam | PASS | `companionDispatch.test.ts` Q-20: `APP_MODE_MAX_BYTES=16384`; 4096-byte prompt + 8192-byte context ≤16384; 20000-byte provider context → prompt + single marker line ≤16384, no context text. |
| F-21 (Q-21) | seam | PASS | `appMode.test.ts` Q-21 (all malformed/absent/null/empty/throwing shapes → prompt-only, never throws) + `companionDispatch.test.ts` Q-21 (7 shapes → prompt-only message, one app-mode message, turn not blocked) + `injection.test.ts` Q-21 (prompt-only facts). |
| F-22 (Q-22) | seam | PASS | `appMode.test.ts` Q-22: blank appId (empty/whitespace), blank prompt, 4097-byte prompt, non-function context (string/number/null) each throw `AppModeRegistrationError` and publish nothing; prior registration unchanged; absent `context` accepted. |
| F-23 (Q-23) | seam | PASS | `companionDispatch.test.ts` Q-23 pin: undeclared prompt (`wireframe.element.explode`) crosses verbatim in a `system` message; `classifyOrder` for the undeclared id = `{risk:'unknown',undoable:false,consequence:null}`; declared `wireframe.element.fill` = `changing`; catalogue id set unchanged (14, no explode); `ORDER_RISK_CLASSES = ['read','changing','destructive','unknown']`. `orderDecision.test.ts` pins the gate: unknown id refused before AND after `resolveOrderDecision`, no grant minted/consumed. |
| F-24 (Q-24) | live | PASS | Boot 2 with `FREDO_ORDER_SKILL_LEVER=1` + `FREDO_ORDER_SKILL_SCRIPT` (script entries consumed one per call). **Unarmed control (boot 1, lever unset):** `order_skill_lever_take` → `{"armed":false,"selection":null}`. **Armed take:** `{"armed":true,"selection":{"appId":"wireframe","action":"wireframe.element.explode"}}` then `{"armed":true,"selection":{"appId":"wireframe","action":"wireframe.element.fill","arguments":{"elementId":"el-1","fill":"accent"}}}`. Leg 1 (undeclared `wireframe.element.explode`): emitted on `llm-skill-call` + `llm-done`; `fredo-order-ticker` `data-order-state=needs-clarification`, `data-order-target-app=wireframe`, text `I'm not sure which action you mean in Wireframe. Did you mean: Describe selection, Read document, or Compose layout (and 11 more)?`; `fredo-order-confirmation` count 0; `data-wireframe-element-count=0`, `data-wireframe-selection-count=0` unchanged; DOM snapshot of the ticker captured. Leg 2 (declared changing `wireframe.element.fill`): `fredo-order-confirmation` count 1 with `-verb` "Fill element", `-consequence` "You can undo this afterwards.", `-confirm` "Run Fill element", `-cancel` "Cancel", `-steps` "1. Fill element / changing - undoable / wireframe.element.fill / elementId: el-1 / fill: accent"; DOM structure snapshot of the dialog captured; document hooks 0/0 unchanged before confirm; app-mode present on the bound turn's span (`a86647a4`/`2cbf5a3d`: 363/345). |
| F-25 (Q-25) | structural | PASS | `git diff origin/main -- apps/ui/src/shared/order …/order_offer.rs …/skills.rs …/order_lever.rs` empty; order suites 12 files / 259 tests passed (census `apps=wireframe,terminal declared=16 classified=16 unclassified=0 orphans=0`, `confirmOrder call sites: 1 over 397 scanned`); `--lib order_offer` 4 passed, `--lib with_order_support` 2 passed (schema exactly `action`+`arguments`). |
| F-26 (Q-26) | seam | PASS | `companionDispatch.test.ts` Q-26/Q-33: app-mode message role `system`, no tool definition/offer from it, catalogue content byte-identical with/without `appMode`, `RULE:` once + 14 action lines, app-mode content has no `RULE:`/action id/risk token; `orderCatalogueToolDefinitions` names = the 14 declared ids. |
| F-27 (Q-27) | seam | PASS | Control suites: `companionDispatch.test.ts` (91), `CompanionEntity.dispatch.test.tsx` (42), `orderCatalogue.test.ts` (19), `agentBridge.test.ts` (21), `screenSnapshot.test.ts` (12), `screenContext.snapshot.test.ts` (4) — all green. |
| F-28 (Q-28) | structural | PASS | `git diff --name-only origin/main -- apps/tauri/src-tauri` → exactly `apps/tauri/src-tauri/src/applications/llm_server/injection.rs`; preservation diff (installed_apps, capabilities, runtime, lib.rs, app-agent/index.ts, package.json, pnpm-lock.yaml, docs/authoring-applications.md) empty; `platformChords.ts` unchanged; `pnpm --filter @fredo/ui build` exit 0, `sdk-pin-guard: 1 importer(s) of @ui-sdk/*`; installed pins 10+16+9 passed; `--lib capability_guard` 23 passed. |
| F-29 (Q-29) | structural | PASS | `docs/ARCHITECTURE.md` App-intelligibility section read: the new `Spec #3508` bullet records the seam (`registerAppMode`/`readAppModeTurnData` in `shared/app-agent/appMode.ts`, per-webview module-scoped, last wins, idempotent disposer, fresh per turn), the bridge read `agentBridgeFor(appId).query({ kind: 'app-mode' })`, the slot `[grounding?, screen-context?, catalogue?, persona, app-mode?, user]`, alongside-not-replacing the persona, header `APP MODE (<appName> / <appId>):`, `PROMPT:`, `CONTEXT:`, `CONTEXT OMITTED: over cap`, caps 4096/8192/16384, hidden/secret exclusion, lifecycle (binding-leg only, cleared on switch/unbind/loss/return-home, never persisted, return-home clears app mode by construction and NOT the host binding), data-not-authority; the catalogue bullet's order sentence was updated to include the `app-mode?` slot. No sentence asserts persona replacement or that returning home clears the host binding. |
| F-30 (Q-30) | structural | PASS | `docs/SECURITY.md` Companion-orders section read: the new `Spec #3508` bullet states the prompt/context are untrusted data, never permission (no action added, no risk class altered, no confirmation minted, no host action outside the declaration, no consent bypass), the closed risk vocabulary + offer schema + confirmation gate unchanged, caps 4096/8192/16384 + hidden/secret exclusion + `CONTEXT OMITTED: over cap`, no new command/capability/CSP/transport. No sentence asserts app mode grants an action or capability. |
| F-31 (Q-31) | seam | PASS | `appMode.test.ts` Q-04/Q-31 and `companionDispatch.test.ts` Q-04/Q-31: A/B isolation, no-option turn carries neither, catalogue content identical across A/B/none, exact-id match (`app` not returned for `app-two` / `app-thre` / `app-tw` / `a`). |
| F-32 (Q-32) | seam | PASS | `CompanionEntity.dispatch.test.tsx` Q-32: throwing provider → `ask` dispatched once, prompt-only `appMode` (`context:null`, `contextOmitted:false`), facts 363 / 0 / '' / false, no unhandled rejection, console error not called. |
| F-33 (Q-33) | seam | PASS | `companionDispatch.test.ts` Q-33: app-mode message for a neutral prompt carries none of the 14 Wireframe action ids, no `RULE:` line, no `changing`/`destructive`/`read` token, exact 3-line message, ≤16384 B; catalogue message keeps `RULE:` once and 14 action lines. |
| F-34 (Q-34) | live | PASS | Bound turn over Mission Monitor: span `28ae7394-…` (boot 2 `a1cc00f8-4210-4575-be2c-0b8ba7001eeb`): `appId='mission-monitor'`, `boundHostingId='app-mission-monitor'`, `appModePromptBytes=0`, `appModeContextBytes=0`, `appModeContextDigest=''`, `appModeContextOmitted=false`; reply non-empty (263 chars, `data-companion-grounded-app='mission-monitor'`); `[companion] llm-done received`. |
| F-35 (Q-35) | seam | PASS | `cargo-isolated.ps1 -Verb test -ExtraArgs '--lib,injection'` → 13 passed, incl. `the_app_mode_receipt_fields_are_required_and_never_defaulted` (control payload deserializes; each omitted key refused) and `the_app_mode_receipt_values_round_trip_verbatim_under_camel_case_keys` (both polarities, zero/non-zero, empty/non-empty digest; snake_case keys absent); `span_name` `companion.injection` unchanged. |

*Authored by Tester (round 1)*
