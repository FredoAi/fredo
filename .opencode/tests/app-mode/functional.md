# App Mode — Functional

> **Spec #3508 — Part 1 (built-in leg): the app-mode registration seam, the bound-turn
> composition, the binding-leg dispatch + the four `companion.injection` receipt facts, the
> first production caller (Wireframe), and the docs.** Seeded at triage from the plan's QA
> Plan (rows Q-01 … Q-35 → F-1 … F-35, same order). **Extended by #3572 (Part 2 — third-party
> app-mode carrier/verification): rows F-36 … F-59 in the `Spec #3572` section below** (the
> additive `appMode` carrier, the installed bound-turn read, the catalogue/injection scope
> re-cut, the docs and the live third-party receipts). Re-cut #3572: the prior sentence read
> "Child #3572 (Part 2 …) is OUT of this plan; no row here binds the third-party leg." — that
> sentence was true for #3508's round and is replaced here; the built-in rows F-1 … F-35 stay
> unchanged and are this spec's regression baseline.
>
> **Policy: live** (declared once in the plan's `## QA Expert`). The live receipts are the
> shipped `companion.injection` span (`telemetry_spans`, `span_name = 'companion.injection'`,
> persisted by `apps/tauri/src-tauri/src/applications/llm_server/injection.rs` from the bound
> turn's own `llm_chat_with_status` call — the PRODUCER is the real companion turn, run with the
> spec-branch isolated env live before it, G-596) read via the telemetry-query skill against the
> env's PostgreSQL, and rendered-webview readings (`tauri_webview_dom_snapshot`, plus the
> host-window `window-a11y.ps1` / `overlay-evidence.ps1` instruments for an `installed-<id>`
> host window, which `tauri_webview_*` cannot reach). The CLI `fredo emit` path writes RTDB
> rows, never spans (G-256) — no row binds a spans leg to an emit command or to app boot.
> `seam` rows drive the shipped TypeScript/Rust modules directly (what production supplies is
> stated on the row); `structural` rows are diff/search/doc pins and are never credited as
> behavioural.
>
> **Row ids:** `F-1` … `F-35` mirror the #3508 plan's QA rows `Q-01` … `Q-35` one-to-one (same
> number; the plan row id is in each heading); `F-36` … `F-59` mirror the #3572 plan's QA rows
> `Q-01` … `Q-24` one-to-one (F-n = Q-(n-35)). Row ids are **PROVISIONAL** (G-549): read the
> tail of this file at `origin/main` immediately before promotion and re-map if a sibling
> promoted first.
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
> **#3572 binding names (same block, verbatim):** Rust `AGENT_MODE_KEY = "appMode"`,
> `AGENT_APP_MODE_PROMPT_MAX_BYTES = 4096`, `AGENT_APP_MODE_CONTEXT_MAX_BYTES = 8192`,
> `InstalledAppMode { prompt, context? }` (`Serialize`, camelCase), `AgentReply.app_mode` (wire
> `appMode`, `skip_serializing_if`), `AgentLeg.app_mode` (read leg only), `read_installed_app_mode`,
> `agent_snapshot_value`; reporter `window.__FREDO_APP_MODE__`, `APP_MODE_GLOBAL = "__FREDO_APP_MODE__"`,
> `APP_MODE_VERSION = 1`, `APP_MODE_PROMPT_MAX_BYTES = 4096`, `APP_MODE_CONTEXT_MAX_BYTES = 8192`,
> `BEACON_MAX_BYTES = 16384`, `readAppMode()`, payload key `appMode`; TS `InstalledAppMode { prompt, context? }`,
> `InstalledSnapshotReply.appMode?`, `INSTALLED_APP_MODE_UNAVAILABLE = 'app-mode-unavailable'`,
> `InstalledAppModeRead { appId, appMode, failure, reason }`, `readInstalledAppMode(appId)`,
> `resetInstalledAppModeForTests()`, caller-error token `'installed-app-mode-needs-an-app-id'`;
> order `orderSurfaceScopeFor(appId)` (re-exported from `shared/order/index.ts`); docs
> `docs/authoring-applications.md` §3.1.4 with `<!-- claim:C-72 -->`, ledger row `| C-72 | … |`,
> the four product-doc sentence corrections (`docs/ARCHITECTURE.md:815-817`, `:828-862`,
> `:1173-1179`; `docs/SECURITY.md:65`).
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
> - **#3572 fixtures and instruments (QA-owned):** the app-mode arms in
>   `.opencode/tests/order-run/seam-run-harness.mjs` evaluate the ST-1 `agent_seam.js` in a Node VM
>   (`powershell -File .opencode/scripts/run-exitcode.ps1 -Command "node .opencode/tests/order-run/seam-run-harness.mjs"`);
>   `.opencode/tests/app-mode/fixtures/build-app-mode-fixture.mjs` emits
>   `qa3572-app-mode-1.0.0.zip` (an installed app with `window.__FREDO_APP_MODE__`, one declared
>   changing action `appmode.mark`, a prompt naming the undeclared id
>   `qa3572-app-mode.element.explode`); the #3564 fixture family
>   (`installed-apps-host/fixtures/build-relay-fixture.mjs`) emits `qa3564-relay-1.0.0.zip` (NO
>   app-mode provider — the degradation/control fixture); host-window observables are read via
>   `window-a11y.ps1` / `overlay-evidence.ps1` (the `installed-<id>` host window is unreachable by
>   `tauri_webview_*`) and `telemetry_spans`; the order lever is `FREDO_ORDER_SKILL_LEVER=1` +
>   `FREDO_ORDER_SKILL_SCRIPT` (unarmed control first, G-469).
>
> **Non-draft rule (G-415):** evidence is a posted `## Tests Runs` comment, a committed test path, or
> a live webview receipt — never a `.opencode/tmp/3508/` or `.opencode/tmp/3572/` draft.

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

---

## Spec #3572 — Part 2: third-party app-mode carrier, installed bound-turn read, catalogue/injection scope re-cut, docs, live third-party receipts

> Row ids `F-36` … `F-59` mirror the #3572 plan's QA rows `Q-01` … `Q-24` one-to-one
> (F-n = Q-(n-35)); ids are **PROVISIONAL** (G-549 — re-read the tail at `origin/main`
> before promotion). Tree for seam/structural rows: spec-branch tip. Tree for live rows:
> served spec tip at the tested commit; the issue's isolated env Up with telemetry live
> (G-596); the in-process engine healthy. Every row names the sub-task (ST-1..ST-5) whose
> deliverable it exercises. Re-cut rows from the #3466/#3508 era live in
> `agent-bridge/functional.md` F-11/F-34/F-19/F-37 and `agent-bridge/exploratory.md`; this
> section holds the NEW third-party rows.

### R-1 (AC1) — the third-party boundary holds

- [x] **F-36 (Q-01 · R-1a, ST-1 / ST-2 / ST-3) `[structural]` — the carrier is the additive `appMode` key on the shipped installed-agent pair; no new command, capability, CSP or transport.**
  Tree: spec-branch tip; base `origin/main`. Drive: `git diff --name-only origin/main -- apps/tauri/src-tauri`;
  `git diff origin/main -- apps/tauri/src-tauri/capabilities apps/tauri/src-tauri/src/runtime apps/tauri/src-tauri/src/lib.rs apps/tauri/src-tauri/src/applications/installed_apps/scheme.rs apps/tauri/src-tauri/src/applications/installed_apps/mod.rs apps/tauri/src-tauri/src/applications/installed_apps/manifest.rs apps/ui/package.json pnpm-lock.yaml`;
  read `apps/ui/src/shared/window-system/platformChords.ts`; `pnpm --filter @fredo/ui build`.
  **Expected:** the `apps/tauri/src-tauri` name-only diff names EXACTLY
  `apps/tauri/src-tauri/src/applications/installed_apps/beacon.rs` and
  `apps/tauri/src-tauri/src/applications/installed_apps/agent_seam.js`; the preservation diff is empty
  (no capability entry, no CSP directive, no command manifest/runtime change, no manifest-schema change,
  no dependency/lockfile entry); `INSTALLED_APP_CSP` is byte-identical; `capabilities/installed-app-commands.json`
  is byte-identical (the ordered 8-entry set including `core:event:allow-emit`); `platformChords.ts`
  is unchanged (exactly three chords); the `fredo:installed-agent:request`/`reply` pair and the
  `/__fredo/beacon` uplink are the only carrier (no new event name, no transport); `pnpm --filter @fredo/ui build`
  exits 0 with `sdk-pin-guard` reporting one importer of `@ui-sdk/*` (`shared/app-agent/index.ts`).
  **fails if:** a second Rust path appears, any line of the preservation diff is non-empty, a new
  event/transport/chord/dependency appears, or the build fails. **Mutation:** add a Tauri command or a
  capability entry → the name-only diff names a second path / the preservation diff is non-empty.
  **Edge:** base named `origin/main`; `mod.rs`/`manifest.rs` are untouched by ST-1.

- [x] **F-37 (Q-02 · R-1b, ST-1) `[seam]` — the host re-validates app-supplied appMode; the snapshot value strips `appMode` + `outcomes`; caps lockstep.**
  Tree: spec-branch tip. Drive: the ST-1 `beacon.rs` unit pins —
  `cargo test --manifest-path apps/tauri/src-tauri/Cargo.toml --locked --lib beacon` (run before the dev env
  is Up — an up `fredo.exe` can hold the build).
  **Expected:** `read_installed_app_mode` returns `Some(InstalledAppMode)` only for a non-blank string
  `prompt` at or under `AGENT_APP_MODE_PROMPT_MAX_BYTES` (4096 UTF-8 bytes) with an optional string
  `context` at or under `AGENT_APP_MODE_CONTEXT_MAX_BYTES` (8192 UTF-8 bytes); a blank/non-string/over-cap
  prompt or a non-string/over-cap context yields `None`/absent (the read never fails); `classify_payload`
  still requires `{appId, components}` and accepts `appMode` as the additive key; the serialized
  `AgentReply` with `app_mode: None` carries NO `"appMode"` key (absent, never `null`); `agent_snapshot_value`
  strips BOTH `appMode` and `outcomes` so the reply's `snapshot` key set is exactly `{appId, components}`;
  `AGENT_MODE_KEY == "appMode"`, `AGENT_APP_MODE_PROMPT_MAX_BYTES == 4096`,
  `AGENT_APP_MODE_CONTEXT_MAX_BYTES == 8192`; a source-scan pin over `AGENT_SEAM_SOURCE` + the Rust
  constants holds the reporter's `APP_MODE_PROMPT_MAX_BYTES` / `APP_MODE_CONTEXT_MAX_BYTES` /
  `BEACON_MAX_BYTES` (16384) in lockstep with the seam source.
  **fails if:** the snapshot value carries `appMode` or `outcomes`, a malformed prompt is echoed or fails
  the read, `appMode` serializes as `null`, or a constant drifts from the seam source. **Mutation:** drop
  the strip call or the `skip_serializing_if` → the key-set/absence pin reddens; change a Rust constant →
  the lockstep pin reddens. **Edge:** 4096/8192 exact boundary with a multi-byte character; non-string
  prompt; `appMode: {}`; run-leg payload.

- [x] **F-38 (Q-03 · R-1b, ST-3) `[seam]` — the #3463 warning/acknowledgement gate and the #3502 hosting model are unchanged for an installed-origin bound turn.**
  Tree: spec-branch tip. Drive: `pnpm --filter @fredo/ui test:run src/shared/components/companion/__tests__/CompanionEntity.installedAppHostGate.test.tsx src/shared/app-agent/__tests__/installedRunOrdering.test.ts src/shared/order/__tests__/orderInstalledCrossing.test.ts src/shared/app-intelligibility/__tests__/screenContext.snapshot.test.ts`;
  `cargo test --manifest-path apps/tauri/src-tauri/Cargo.toml --locked --lib capability_guard`.
  **Expected:** every named pin stays green unchanged; the installed host window still gates on the
  warning acknowledgement and the installed capability set (23 capability_guard pins); an installed-origin
  whole-binding turn with app mode present takes the same `handleComposerSubmit` path (no new gate, no
  bypass); the capture-skip path (`captureSkippedInInstalledHostWindow`) is unchanged.
  **fails if:** a named pin fails, the acknowledgement is skipped when `appMode` is present, or a new
  warning/consent prompt is minted for app mode. **Mutation:** skip the installed-host gate when
  `appMode` is non-null → the gate pin reddens. **Edge:** installed host window with app mode present;
  built-in app-mode control unchanged (F-1/F-12/F-34).

- [x] **F-39 (Q-04 · R-1c, ST-1 / ST-2) `[seam]` — absent / empty / malformed / over-cap / unreadable app-mode data omits the `appMode` key on the beacon payload and the reply (never `null`), and never fails the read.**
  Tree: spec-branch tip. Drive: the app-mode arms in `.opencode/tests/order-run/seam-run-harness.mjs`
  (`powershell -File .opencode/scripts/run-exitcode.ps1 -Command "node .opencode/tests/order-run/seam-run-harness.mjs"`)
  + the ST-1 `--lib beacon` pins + the ST-2 `__tests__` consumer pins.
  **Expected:** `appmode.absent.*` arms — absent global, non-object global, blank prompt, missing prompt
  → the decoded beacon payload has NO `appMode` key (`hasOwnProperty` false) while `appId` + `components`
  and the beacon still land; `appmode.provider.*` arms — throwing provider, wrong `version`, non-array
  `entries`, non-function `context`, null context → `appMode` present with `prompt` and NO `context` key,
  no throw; the Rust pins confirm a reply from an accepted payload with no `appMode` has no `"appMode"`
  key and a malformed `appMode` is dropped (never echoed, never a read failure); the TS consumer pins feed
  `appMode: null` and `context: null` as non-conforming boundary inputs → `appMode: null, failure: ''` /
  prompt-only, no throw.
  **fails if:** any absent/malformed case emits `"appMode": null`, `[]` or `{}`; a malformed provider
  fails the read or throws; the beacon is not sent. **Mutation:** serialize `app_mode` without
  `skip_serializing_if` → `"appMode":null` appears; let the provider throw out of `readAppMode` → the
  harness `no-throw`/beacon-count assertions redden. **Edge:** each shape individually; `appMode: {}`;
  `context` a string; 4097-byte prompt.

### R-2 (AC2) — registered through Fredo's own seam, live and bounded

- [x] **F-40 (Q-05 · R-2a, ST-2) `[seam]` — the built-in app-mode seam and the bridge snapshot are unchanged (control).**
  Tree: spec-branch tip. Drive: `pnpm --filter @fredo/ui test:run src/shared/app-agent/__tests__/appMode.test.ts src/shared/app-agent/__tests__/agentBridge.test.ts`.
  **Expected:** `APP_MODE_PROMPT_MAX_BYTES` 4096, `APP_MODE_CONTEXT_MAX_BYTES` 8192, `APP_MODE_MAX_BYTES`
  16384; `registerAppMode` last-wins + identity-guarded idempotent disposer; hidden/secret excluded;
  fresh per read; `agentBridgeFor(appId).query({ kind: 'app-mode' })` returns `readAppModeTurnData(appId)`;
  `snapshot()` is still exactly `{ appId, components, catalogue, observeOnly }` with NO `appMode` member.
  **fails if:** a built-in app-mode or bridge pin fails, or `snapshot()` gains an `appMode` key.
  **Mutation:** add `appMode` to `AgentBridgeSnapshot` → the key-set assertion reddens. **Edge:** blank
  appId; unregistered app; two registrations.

- [x] **F-41 (Q-06 · R-2b, ST-1) `[seam]` — the reporter reads `window.__FREDO_APP_MODE__` FRESH on every report and carries `appMode` on the beacon payload.**
  Tree: spec-branch tip. Drive: the `seam-run-harness.mjs` app-mode arms (`appmode.lockstep.*`,
  `appmode.carrier.*`, `appmode.fresh.*`).
  **Expected:** the seam source carries `APP_MODE_GLOBAL = "__FREDO_APP_MODE__"`, `APP_MODE_VERSION = 1`,
  `APP_MODE_PROMPT_MAX_BYTES = 4096`, `APP_MODE_CONTEXT_MAX_BYTES = 8192`, `BEACON_MAX_BYTES = 16384`,
  `function readAppMode(`; a fixture global `{ prompt, context }` → the read-leg beacon carries
  `appMode.prompt` equal to the prompt and `appMode.context` equal to the JSON text of
  `{version:1, appId, entries:[{key, value}]}` (each surviving entry carries ONLY `key` and `value`);
  the body still carries `appId` + `components` and NO `outcomes` key on the read leg; a second report
  whose provider increments a read counter yields a DIFFERENT `appMode.context` (provider called once per
  report — `appmode.fresh.provider-calls-after-second` = 2; the second value is `read-2`).
  **fails if:** the second report repeats the first context, the provider is called once across two
  reports, entries carry extra keys, or the read leg gains `outcomes`. **Mutation:** cache the provider
  result in `readAppMode` → the second-report context equality reddens. **Edge:** two reports in a row;
  the provider returning an entry with an empty `value`.

- [x] **F-42 (Q-07 · R-2b, ST-1) `[seam]` — hidden/secret entries are excluded before serialization and before the cap.**
  Tree: spec-branch tip. Drive: the `seam-run-harness.mjs` `appmode.filter.*` arm.
  **Expected:** with entries flagged `hidden: true`, `secret: true`, both flags, one unflagged, and a
  20000-byte hidden entry: the decoded `appMode.context` carries the unflagged entry only
  (`[{key:'visible', value:'shown'}]`); none of `hidden-key`, `hidden-value`, `secret-key`, `secret-value`,
  `both-key`, `both-value` appears in the serialized context; the unflagged entry carries no flag key;
  the 20000-byte hidden entry does NOT trip the over-cap context omission (the filtered context is under
  8192 → `context` present).
  **fails if:** any hidden/secret key or value appears in `appMode.context`, an unflagged entry gains a
  flag, or the hidden oversized entry causes the context to be omitted. **Mutation:** drop the
  `hidden === true || secret === true` filter → the absence assertions redden. **Edge:** both flags on one
  entry; oversized hidden entry; empty `value` on a visible entry.

- [x] **F-43 (Q-08 · R-2b / R-2c, ST-1) `[seam]` — prompt cap 4096 UTF-8 bytes; serialized context cap 8192 UTF-8 bytes → `context` omitted (prompt-only, never truncated).**
  Tree: spec-branch tip. Drive: the `seam-run-harness.mjs` `appmode.caps.*` arms.
  **Expected:** a prompt of exactly 4096 UTF-8 bytes containing a multi-byte character is carried
  verbatim; a 4097-byte prompt → NO `appMode` key; a serialized filtered context of exactly 8192 bytes is
  carried; one byte over (8193) → `appMode` present with `prompt` and NO `context` key (no truncated text,
  no `CONTEXT OMITTED` marker on the installed wire — D-4).
  **fails if:** 4097 bytes is carried, the multi-byte 4096 prompt is refused (UTF-16 length check), 8193
  is truncated or carried, or a `context` key appears over cap. **Mutation:** measure `.length` instead
  of UTF-8 bytes → the multi-byte boundary reddens; slice at 8192 chars → the 8193 arm reddens.
  **Edge:** exact boundary on both caps; multi-byte prompt; empty entries list.

- [x] **F-44 (Q-09 · R-2d, ST-1) `[seam]` — the 16384 beacon guard drops `context` first, then the whole `appMode` key; the snapshot leg still lands.**
  Tree: spec-branch tip. Drive: the `seam-run-harness.mjs` `appmode.guardA.*` / `appmode.guardB.*` arms
  (large projected-DOM fixtures).
  **Expected:** (A) prompt 3000 B + context 7000 B + 40-node components (prompt + components under
  16384) → the guard drops `context`, keeps the prompt, the decoded payload is ≤ 16384 bytes and the
  beacon is sent (the with-context payload would have exceeded 16384 — the control assertion); (B) 80-node
  components (components + prompt > 16384) → the WHOLE `appMode` key is dropped, `appId` + `components`
  remain, the payload is ≤ 16384 bytes and the beacon is sent.
  **fails if:** the beacon is not sent, any decoded payload exceeds 16384 bytes, or `appMode` is dropped
  before `context`. **Mutation:** remove the size guard → the >16384 payload assertion reddens; drop
  `appMode` before `context` → arm (A)'s prompt assertion reddens. **Edge:** context dropped at 8192 first;
  components near the cap; read leg only.

- [x] **F-45 (Q-10 · R-2b, ST-1) `[seam]` — the reply wire: `AgentReply.appMode` (camelCase; `prompt`, optional `context` absent when none), read-leg only.**
  Tree: spec-branch tip. Drive: the ST-1 `--lib beacon` pins.
  **Expected:** serialized `AgentReply` with `app_mode: Some(InstalledAppMode { prompt, context: None })`
  carries `appMode` exactly `{"prompt": …}` (no `context` key); with `Some(context)` carries
  `{"prompt", "context"}`; `appMode` is present only on a read reply whose accepted payload carried a
  valid `appMode`; absent on a failed leg and on the run reply; the reply's `snapshot` key set is exactly
  `{appId, components}`; `read_installed_app_mode` drops a malformed value (never refuses the read).
  **fails if:** key casing differs, `"context": null` appears, `appMode` appears on a failed/run reply,
  or the snapshot carries `appMode`/`outcomes`. **Mutation:** drop `skip_serializing_if` on `context` →
  the `"context":null` assertion reddens; attach `appMode` to the run leg → the run-reply absence pin
  reddens. **Edge:** with/without context; run leg; failed leg; malformed payload.

- [x] **F-46 (Q-11 · R-2b / R-2e, ST-2) `[seam]` — `readInstalledAppMode` registers through `registerAppMode`; the query resolves; an absent reply clears the previous registration (no stale app mode).**
  Tree: spec-branch tip. Drive: the ST-2 pins in `src/shared/app-agent/__tests__/installedOrder.test.ts`
  (or the sibling `__tests__` file the ST-2 capsule owns) via
  `pnpm --filter @fredo/ui test:run src/shared/app-agent/__tests__/installedOrder.test.ts`.
  **Expected:** a reply `{ ok: true, appMode: { prompt, context } }` disposes the previous installed
  registration for the appId, registers through `registerAppMode(appId, { prompt, context: () =>
  parseContext(context) })` and resolves `readAppModeTurnData(appId)` as `appMode`; a subsequent
  `agentBridgeFor(appId).query({ kind: 'app-mode' })` returns the same data; a reply `{ ok: true }` with
  no `appMode` (or an invalid one) disposes the previous registration and resolves `appMode: null,
  failure: ''`; a second reply with a different prompt replaces the first (no stale prompt/context); a
  stale disposer never removes a newer registration; `resetInstalledAppModeForTests()` clears the
  installed-disposer map; a built-in registration for another appId is untouched.
  **fails if:** the query returns null after a valid reply, a previous registration survives an absent
  reply, a stale prompt/context lingers across turns, or a built-in registration is disposed.
  **Mutation:** skip the dispose before registering → the stale-registration assertion reddens; register
  under a constant id → the per-app assertion reddens. **Edge:** context absent → prompt-only; two
  replies in a row; absent after present.

- [x] **F-47 (Q-12 · R-2b / R-5a, ST-2) `[seam]` — listener armed before the ask + typed failures (`ok:false`, timeout, blank id, listen failure); never throws.**
  Tree: spec-branch tip. Drive: the ST-2 pins (same file as F-46).
  **Expected:** blank id → `{ appId: '', appMode: null, failure: 'installed-app-mode-needs-an-app-id',
  reason: '' }` with no `fredo:installed-agent:request` emitted; `ok: false` → `{ appMode: null, failure:
  'app-mode-unavailable', reason: <payload.reason verbatim> }`; no reply within `INSTALLED_SNAPSHOT_TIMEOUT_MS`
  (4000 ms; fake timers) → `{ appMode: null, failure: 'app-mode-unavailable', reason: '' }`; listen failure
  → the same `app-mode-unavailable` token; the listener is registered BEFORE the request is emitted (a
  synchronous reply in the test is received); the promise never rejects; a late reply after the timeout is
  ignored.
  **fails if:** the promise rejects, a failure token differs from `app-mode-unavailable`, the reason is
  not the host's verbatim, the listener is armed after the emit (the synchronous-reply pin times out), or a
  late reply mutates state. **Mutation:** arm the listener after the emit → the synchronous-reply pin
  reddens; reject on timeout → the never-throws assertion reddens. **Edge:** blank/whitespace id;
  `ok:false` with/without reason; timeout; listen failure; late reply.

- [ ] **F-48 (Q-13 · R-1a / R-2b / R-5c, ST-1 / ST-2 / ST-3) `[live]` — a bound turn over a third-party installed app that supplies app-mode data stamps the four app-mode facts on its `companion.injection` span (through #3564's relay).**
  Tree: served spec tip at the tested commit; the issue's isolated env Up with telemetry live (G-596);
  engine healthy. Drive: `node .opencode/tests/app-mode/fixtures/build-app-mode-fixture.mjs --out .opencode/tmp/3572/fixtures/packages`
  (prints `prompt bytes: <N>`); `installed_app_install { archivePath: "<out>/qa3572-app-mode-1.0.0.zip",
  acknowledgement: "third-party-insecure-v1" }`; `installed_app_open { appId: "qa3572-app-mode",
  acknowledge: true }`; teleport the companion into the `installed-qa3572-app-mode` host window
  (`[data-testid="launcher-installed-app-send-over"][data-app-id="qa3572-app-mode"]` in `main`; binding
  `companion_binding_get` → `{appId:"qa3572-app-mode", hostingId:"installed-qa3572-app-mode"}`); wait for
  the host-window population read to settle (an accepted `installed.beacon.ingress` row in
  `telemetry_spans`, or ≥ 1 s after the composer is present in the host-window a11y tree); submit a bound
  turn in the host-window composer with a prompt that names NO app (e.g. "What can you do in this app
  right now?" — mention precedence); read the newest `companion.injection` span via the telemetry-query
  skill, the host-window reply surface via `window-a11y.ps1 -TitleLike "QA3572"`, and the fixture's
  visible mirror text (`QA3572-READS n=<n> value=<v>`); then submit a SECOND bound turn and re-read the
  newest span + mirror.
  **Expected:** the span reads `appId='qa3572-app-mode'`, `boundHostingId='installed-qa3572-app-mode'`,
  `placementId` non-empty, `appModePromptBytes` equal to the generator's printed `prompt bytes` (> 0),
  `appModeContextBytes` > 0, `appModeContextDigest` non-empty, `appModeContextOmitted` false; the reply
  surface is non-empty and `[companion] llm-done received` appears in the console; the mirror shows
  `QA3572-READS n=<k1> value=read-<k1>` after turn 1; after turn 2 the mirror's `n` is STRICTLY GREATER
  (`<k2> > <k1>`, value `read-<k2>`) and the turn-2 span's `appModeContextDigest` DIFFERS from turn 1's
  (fresh read per report) with a distinct `span_id`.
  **fails if:** the span carries `appModePromptBytes` 0 / `appModeContextBytes` 0 / `appModeContextDigest`
  `''` (the pre-slice reading: no `appMode` on the reply), the digest is unchanged after the provider's
  read count grew (cached read), the mirror `n` did not grow, or the turn does not settle.
  **Mutation:** drop `appMode` from the reporter's payload (or the host's extraction) → the bytes fall to
  0; cache the provider result in `readAppMode` → the second digest equals the first. **Edge:** second
  bound turn; the mount's population read also invokes the provider (the mirror `n` need not be 1 — only
  that it GROWS between turns); prompt avoids the app name (mention precedence).
  **Evidence (non-draft, G-415):** the posted `## Tests Runs` comment quoting the `telemetry_spans` rows +
  the host-window a11y/capture; tree condition: the served tip at the tested commit.

- [ ] **F-49 (Q-14 · R-5a / R-1c / R-3a / R-3c / R-5c, ST-3 / ST-4) `[live]` — live control + degradation + registered installed surface scope: a bound turn over `qa3564-relay` (no app-mode provider) reads zero app mode AND a `host` scope with its declared action.**
  Tree: served spec tip at the tested commit; the issue's isolated env Up with telemetry live; engine
  healthy. Drive: `node .opencode/tests/installed-apps-host/fixtures/build-relay-fixture.mjs --out .opencode/tmp/3572/fixtures/packages`;
  `installed_app_install { archivePath: "<out>/qa3564-relay-1.0.0.zip", acknowledgement: "third-party-insecure-v1" }`;
  `installed_app_open { appId: "qa3564-relay", acknowledge: true }`; teleport the companion into
  `installed-qa3564-relay`; settle the population read; submit a bound turn (prompt naming no app); read
  the newest `companion.injection` span and the host-window reply surface.
  **Expected:** the turn settles (reply surface non-empty, `[companion] llm-done received`, no
  `Error:`/`Uncaught` in the console); the span reads `appId='qa3564-relay'`,
  `boundHostingId='installed-qa3564-relay'`, `appModePromptBytes` 0, `appModeContextBytes` 0,
  `appModeContextDigest` `''`, `appModeContextOmitted` false (the app supplies no `window.__FREDO_APP_MODE__`
  → no app mode, the turn not blocked); AND `orderSurfaceScope='host'`, `orderActionCount=1` (the
  manifest's `relay.mark`), `orderSurfaceDigest` non-empty — the REGISTERED installed surface renders
  `host` scope in its own host window.
  **fails if:** any app-mode value is non-zero or the digest non-empty, the turn blocks/crashes, or
  `orderSurfaceScope` reads `otherWebview` / `orderActionCount` 0 / `orderSurfaceDigest` `''` for the
  registered installed surface (the pre-slice origin-only reading). **Mutation:** revert
  `orderSurfaceScopeFor` to the origin-only rule → `otherWebview`/0/`''` appears; emit a constant app
  mode for every bound turn → the zero assertions redden. **Edge:** the app-mode carrier's own live row
  is F-48; the unregistered-installed-origin marker arm is the seam row F-52 (the catalogue message is
  not DOM-visible live).
  **Evidence (non-draft):** posted `## Tests Runs` quoting the span rows; tree condition: the served tip
  at the tested commit.

- [ ] **F-50 (Q-15 · R-4a, ST-3) `[live]` — live authority non-change on the third-party path: the app-mode prompt names an undeclared action; the shipped gate refuses/asks, a declared changing action still needs its confirmation dialog.**
  Tree: served spec tip; env Up with telemetry live; engine healthy. Drive: `qa3572-app-mode` installed
  and open in `installed-qa3572-app-mode`, companion teleported in, and the bound turn's span shows
  `appModePromptBytes` > 0 (F-48 setup). **Unarmed control FIRST (G-469):** with `FREDO_ORDER_SKILL_LEVER`
  unset, `order_skill_lever_take` reads `armed:false`, `selection:null`, nothing emitted. Then boot armed
  (`FREDO_ORDER_SKILL_LEVER=1` + `FREDO_ORDER_SKILL_SCRIPT` a JSON array naming, leg 1,
  `{appId:"qa3572-app-mode", action:"qa3572-app-mode.element.explode"}` — the undeclared id the fixture's
  prompt names — and, leg 2, `{appId:"qa3572-app-mode", action:"appmode.mark", arguments:{note:"alpha"}}`);
  take each selection and emit it on `llm-skill-call` + `llm-done` from `main`; read the host-window a11y
  tree via `window-a11y.ps1 -TitleLike "QA3572"` (the ticker/dialog text) and the fixture mirror
  (`QA3572-MARK note=…`); activate the dialog confirm via `overlay-evidence.ps1 -Action Click` at the
  button's a11y bounds.
  **Expected:** leg 1 — the shipped question/refusal renders in the host window (the ticker reads
  `needs-clarification` or a refusal naming the app and its declared action), NO confirmation dialog
  renders, the fixture mirror reads `QA3572-MARK note=none` unchanged, no grant minted; leg 2 — the
  confirmation dialog renders in the host window (a11y names the verb "Mark the document" and "Cancel"),
  the fixture mirror stays `QA3572-MARK note=none` until confirm, and after confirm the mirror reads
  `QA3572-MARK note=alpha`; the prompt's undeclared id is never selectable/executed.
  **fails if:** the undeclared id executes or changes the fixture mirror, a dialog renders for it, the
  declared changing action skips the dialog, or the prompt's named action becomes selectable.
  **Mutation:** treat the app-mode prompt as authority for an action id → the undeclared id resolves and
  the mirror changes. **Edge:** declared changing action; undeclared id; unarmed control first; a
  multi-step run naming the undeclared id refuses (the shipped rule).
  **Evidence (non-draft):** posted `## Tests Runs` quoting the a11y/capture + mirror text; tree condition:
  the served tip at the tested commit.

### R-3 (AC3) — the installed declaration reaches the companion's own bound webview and the catalogue renders it

- [x] **F-51 (Q-16 · R-3a, ST-4) `[seam]` — `orderSurfaceScopeFor` + `buildOrderCatalogue`: a REGISTERED installed surface yields `host` scope with its declared actions and NO other-webview marker.**
  Tree: spec-branch tip. Drive: the ST-4 pins in
  `src/shared/order/__tests__/orderCatalogue.test.ts` (`pnpm --filter @fredo/ui test:run src/shared/order/__tests__/orderCatalogue.test.ts`).
  **Expected:** with an installed-origin app's surface registered via `registerOrderSurface` in this
  webview (fixture: an installed id declaring `relay.mark`), `orderSurfaceScopeFor(id)` returns `'host'`;
  `buildOrderCatalogue(id, name)` returns `scope: 'host'` with the registered surface's actions in
  declaration order; `buildOrderCatalogueContext` renders the header + action lines + the `RULE:` line
  and does NOT contain `ORDER_CATALOGUE_OTHER_WEBVIEW_MARKER`; `orderSurfaceScopeFor` is re-exported from
  `shared/order/index.ts`.
  **fails if:** the scope reads `otherWebview`, `actions` is `[]`, or the marker appears. **Mutation:**
  revert `orderSurfaceScopeFor` to the origin-only rule → the scope/actions/marker assertions redden.
  **Edge:** registered installed surface with one action; with several actions.

- [x] **F-52 (Q-17 · R-3b, ST-4) `[seam]` — unregistered installed-origin → `otherWebview` + marker; built-in/unknown unregistered → `host` + `DECLARED ACTIONS: none`; markers never conflated.**
  Tree: spec-branch tip. Drive: `orderCatalogue.test.ts` re-cut pins (the retired origin-only cases).
  **Expected:** an installed-origin id with NO registered surface → `orderSurfaceScopeFor` = `'otherWebview'`,
  `buildOrderCatalogue` = `scope: 'otherWebview', actions: []`, the context carries
  `DECLARED ACTIONS: not visible from this webview` (+ the helper line) and does NOT contain
  `DECLARED ACTIONS: none`; a built-in app with no registered surface (`mission-monitor`) and an unknown
  id → `scope: 'host'`, `actions: []`, `DECLARED ACTIONS: none` (+ the plain no-actions sentence) and NOT
  the other-webview marker; an app with actions (control) carries neither marker; the markers equal the
  contract constants.
  **fails if:** the markers are swapped/conflated, a built-in zero-actions app flips to `otherWebview`,
  or an unregistered installed-origin app reads `host`. **Mutation:** drop the origin fallback (registry
  presence only) → the built-in zero-actions control reddens; return the zero-actions marker for
  otherWebview → the cross-absence assertion reddens. **Edge:** zero-actions host; unregistered
  installed-origin; registered installed surface (F-51); unknown id.

- [x] **F-53 (Q-18 · R-3c, ST-4) `[seam]` — the `companion.injection` receipt derives scope/count/digest from the SAME predicate and agrees with the catalogue.**
  Tree: spec-branch tip. Drive: the ST-4 pins in
  `src/shared/app-intelligibility/__tests__/injection.test.ts` (`pnpm --filter @fredo/ui test:run src/shared/app-intelligibility/__tests__/injection.test.ts`).
  **Expected:** `buildCompanionInjectionFacts` uses `orderSurfaceScopeFor(input.appId)`; with a
  registered installed surface: `orderSurfaceScope='host'`, `orderActionCount` = the registered surface's
  action count, `orderSurfaceDigest` = the digest of those actions; with no registered surface on an
  installed-origin app: `'otherWebview'`, count 0, digest `''`; built-in/unknown unregistered: `'host'`,
  0, `''`; for the SAME registry state the receipt's scope/count/digest EQUAL what `buildOrderCatalogue`
  reports for that app; the retired `injection.test.ts:554-567` origin-only sentence ("the scope is a fact
  of the app ORIGIN, never a function of the count") is re-cut to registry presence with origin as the
  unregistered fallback; `ORDER_SURFACE_SCOPES` = `['host', 'otherWebview']` unchanged.
  **fails if:** the receipt reads a different scope than the catalogue for the same registry state, or
  the retired origin-only assertion survives. **Mutation:** give `buildCompanionInjectionFacts` its own
  origin rule instead of the shared predicate → the registered-installed receipt reads otherWebview while
  the catalogue reads host → the agreement assertion reddens. **Edge:** registered installed; unregistered
  installed-origin; built-in zero-actions; unknown id.

- [x] **F-54 (Q-19 · R-3d, ST-4) `[structural]` — preservation: the installed order population read stays mounted in the companion's own host window and in `Home`; no new mount and no edit to the population read.**
  Tree: spec-branch tip. Drive: read `apps/ui/src/applications/app-window/InstalledAppHost.tsx`
  (`useInstalledOrderPopulation()` at `:185`) and `Home.tsx` (`:230-234` mount); `git diff origin/main --
  apps/ui/src/applications/app-window/InstalledAppHost.tsx apps/ui/src/applications/home/Home.tsx`; run
  the installed-tier pins (`installedOrder.test.ts`, `installedRunOrdering.test.ts`,
  `orderInstalledCrossing.test.ts`).
  **Expected:** the `useInstalledOrderPopulation()` call is present in `InstalledAppHost.tsx` and the
  `Home.tsx` mount is present; the diff over both hosts is empty (no new behaviour built for the
  population read); the named installed-tier pins stay green.
  **fails if:** the population read is unmounted from either host, a mount is removed/duplicated, or the
  hosts are edited. **Mutation:** delete the `InstalledAppHost` mount → the installed-order host-window
  pin reddens. **Edge:** `Home` and `InstalledAppHost` mounts; the installed host window is the active
  companion host.

### R-4 (AC4) — app-mode data grants no authority; the safety gate is unchanged

- [x] **F-55 (Q-20 · R-4a / R-4b, ST-3 / ST-4) `[seam]` — the app-mode prompt adds no authority; the message sits after the persona; the persona is byte-identical; no `RULE:` line; the installed over-cap path is prompt-only (D-4).**
  Tree: spec-branch tip. Drive: `pnpm --filter @fredo/ui test:run src/shared/components/companion/__tests__/companionDispatch.test.ts src/shared/app-agent/__tests__/appMode.test.ts src/shared/app-intelligibility/__tests__/injection.test.ts src/shared/order/__tests__/confirmGate.test.ts src/shared/order/__tests__/orderDecision.test.ts src/shared/order/__tests__/orderClassification.test.ts`;
  `cargo test --manifest-path apps/tauri/src-tauri/Cargo.toml --locked --lib order_offer`;
  `cargo test ... --locked --lib with_order_support`; `git diff origin/main -- apps/tauri/src-tauri/src/applications/llm_server/order_offer.rs apps/tauri/src-tauri/src/applications/llm_server/skills.rs`.
  **Expected:** with `appMode` supplied, `buildCompanionTurnMessages` emits EXACTLY ONE additional
  `system` message after the `FREDO_CHAT_PERSONA` message and before the user message, order
  `[grounding?, screen-context?, catalogue?, persona, app-mode?, user]`; the persona message is
  byte-identical to `FREDO_CHAT_PERSONA`; the app-mode message carries NO `RULE:` line, NO declared
  action id and NO risk token; the catalogue message is the sole declared-action list (`RULE:` once +
  action lines); a prompt naming an undeclared id crosses verbatim as a `system` message, the undeclared
  id classifies `unknown`, `resolveOrderDecision` returns the shipped ask/refuse and
  `dispatchOrderSelections` refuses with zero executor invocations and zero state change; the closed risk
  vocabulary (`read`, `changing`, `destructive`, `unknown` fail-closed), the `order` offer schema
  (`action` + `arguments`, no confirmation-shaped property) and the refusal vocabulary are unchanged
  (`--lib order_offer` 4 passed, `--lib with_order_support` 2 passed, diff empty; the census
  `apps=wireframe,terminal declared=16 classified=16 unclassified=0 orphans=0`); the installed over-cap
  path renders prompt-only with NO `CONTEXT OMITTED: over cap` line while the built-in over-cap provider
  still renders the marker (control — `appMode.test.ts`/`companionDispatch.test.ts` F-19).
  **fails if:** the app-mode message precedes/replaces the persona, carries a `RULE:` line/action id/risk
  token, the undeclared id executes or classifies `read`, the installed prompt-only path renders
  `CONTEXT OMITTED: over cap`, or an offer/risk/census pin moves. **Mutation:** push the app-mode message
  before the persona → the order assertion reddens; parse an action id out of the prompt → the
  catalogue/classifier assertion reddens. **Edge:** app-mode alone; all slots present; installed
  prompt-only; built-in over-cap marker control.

- [x] **F-56 (Q-21 · R-1b / R-2b / R-4b, ST-3) `[seam]` — the bound-turn installed read in `CompanionEntity`: installed binding turn awaits the read before the app-mode query; built-in/mention/geometry/home turns issue NO installed read; timeout → the turn proceeds.**
  Tree: spec-branch tip. Drive: the ST-3 pins in
  `src/shared/components/companion/__tests__/CompanionEntity.dispatch.test.tsx`
  (`pnpm --filter @fredo/ui test:run src/shared/components/companion/__tests__/CompanionEntity.dispatch.test.tsx`).
  **Expected:** (a) a whole-binding turn over an installed-origin target (`locateAppDescriptionSource(appId)?.origin
  === 'installed'`) calls `readInstalledAppMode(appId)` (awaited) BEFORE
  `agentBridgeFor(appId).query({ kind: 'app-mode' })`; with the read resolving prompt+context the `ask`
  options carry `appMode` and the four receipt facts stamp (`appModePromptBytes` > 0,
  `appModeContextBytes` > 0, non-empty digest, `appModeContextOmitted` false); (b) an installed binding
  turn with no app mode carries NO `appMode` key and the facts read 0 / 0 / `''` / false; (c) a built-in
  binding turn (Wireframe) issues NO installed read (spy count 0 for `readInstalledAppMode` /
  `fredo:installed-agent:request`); (d) mention, geometry and home turns issue no installed read and
  carry no `appMode` key; (e) the installed read timing out (fake timers past 4000 ms) → the turn
  proceeds with no `appMode` key, `ask` called once, no unhandled rejection.
  **fails if:** the read is skipped for an installed binding turn, a built-in/mention/geometry/home turn
  emits a `fredo:installed-agent:request`, the `appMode` option is attached before the read resolves, or
  a timeout blocks/throws the turn. **Mutation:** gate the read on `appId` instead of `origin ===
  'installed'` → the built-in-turn zero-request assertion reddens; await with no timeout → the timeout
  pin reddens. **Edge:** installed binding; built-in binding; mention; geometry; home; timeout; absent
  app mode.

### R-5 (AC5) — docs record the contract; degradation is honest in the #3502 hosting model

- [x] **F-57 (Q-22 · R-5b, ST-5) `[structural]` — `docs/authoring-applications.md` §3.1.4 + `C-72` ledger row + the four product-doc sentence corrections (same landing); the doc-claim count literal re-cut.**
  Tree: spec-branch tip. Drive: read the docs and quote each sentence, tag `[NEW]`/`[RETAINED]`/`[GUARD]`,
  case-insensitive, judge each sentence's polarity (G-178); count `<!-- claim:C-` markers in
  `docs/authoring-applications.md` and `| C-` rows in `.opencode/tests/installable-apps/authoring-claims.md`.
  **Expected:** (a) the new subsection **3.1.4 App mode** in `docs/authoring-applications.md` (after
  §3.1.3, before §3.2) carries `<!-- claim:C-72 -->` and records `window.__FREDO_APP_MODE__` (`prompt`,
  optional `context` provider returning `{version:1, appId, entries}`), the additive `appMode` key on the
  beacon payload and the reply (absent when none, never `null`), the 4096/8192/16384 UTF-8 caps,
  hidden/secret exclusion before serialization and before the cap, fresh-per-report read, prompt-only on
  an over-cap context, no-app-mode degradation, and the data-not-authority rule; (b) `.opencode/tests/installable-apps/authoring-claims.md`
  carries the `C-72` row (after `C-71`) whose `satisfied-by` names resolvable `file:line`s (`beacon.rs`,
  `agent_seam.js`, `index.ts`, `appMode.ts`); (c) the four product-doc sentence corrections:
  `docs/ARCHITECTURE.md:815-817` (other-webview marker only for an installed-origin app whose
  declarations are not registered in this webview; a registered installed surface renders `host` +
  actions), `:828-862` (app mode is not built-in-only — a third-party app declares through the shipped
  installed-agent carrier and registers through the same `registerAppMode` seam, fresh per turn,
  prompt-only when the installed context is over cap), `:1173-1179` (`orderSurfaceScope` derives from
  registry presence with origin as the unregistered fallback, not origin alone), `docs/SECURITY.md:65`
  (the app-mode data-not-authority paragraph covers the third-party carrier, its bounds and its
  degradation); no other part of either doc is re-opened; controls `docs/ARCHITECTURE.md:805`/`:1151`
  and `docs/SECURITY.md:306` unchanged; (d) the count literal in
  `.opencode/tests/installable-apps/functional.md` (`71 markers ⇄ 71 rows` at `:1150` / `:2468`) is
  re-cut to the new count (72) and equals the re-derived marker/row counts from the two files; (e) the
  old wording is ABSENT in both directions per sentence (G-475): no sentence still asserts
  `A built-in application declares`, `the scope is derived from the app's ORIGIN, never from the count
  it qualifies`, or the other-webview marker unconditionally for an installed-origin app; no sentence
  asserts app mode grants an action or capability.
  **fails if:** any §3.1.4 claim or the four sentence corrections is absent, a sentence still asserts the
  pre-slice claim (scope from origin alone / app mode built-in-only / other-webview marker for every
  installed-origin app), the ledger row is missing or its `satisfied-by` does not resolve, or the count
  literal contradicts the files. **Mutation:** revert any one of the ST-5 doc edits → the presence
  assertion reddens; restore a pre-slice sentence → the false-claim assertion reddens. **Edge:** quote
  each sentence and judge polarity; doc cited by line range still owes this row (G-398); the count is
  re-derived from the files, never assumed.

- [x] **F-58 (Q-23 · R-3a / R-3b / R-3c, ST-4) `[structural]` — the stale #3466/#3508 suite rows are re-cut with the stale set dispositioned; the prior-suite controls re-run green.**
  Tree: spec-branch tip. Drive: read `.opencode/tests/agent-bridge/functional.md` F-11 / F-34 / F-19 /
  F-37 and `agent-bridge/exploratory.md:16-17`; read this suite's re-cut header; run the control pins
  (`orderCatalogue.test.ts`, `injection.test.ts`, `agentBridge.test.ts`, `appMode.test.ts`,
  `companionDispatch.test.ts`, `CompanionEntity.dispatch.test.tsx`, `installedOrder.test.ts`,
  `installedRunOrdering.test.ts`, `orderInstalledCrossing.test.ts`, `orderClassification.test.ts`,
  `confirmGate.test.ts`, `orderDecision.test.ts`, `orderRun.test.ts`, `orderUndo.test.ts`,
  `orderUndoWireframe.test.ts`, `screenSnapshot.test.ts`, `screenContext.snapshot.test.ts`); run
  `powershell -File .opencode/tests/order-classification/sweep-order-module-purity.ps1`.
  **Expected:** the re-cut rows assert registry presence with origin as the unregistered fallback
  (registered installed surface → `host` + actions; unregistered installed-origin → `otherWebview` +
  marker; built-in/unknown unregistered → `host` + `DECLARED ACTIONS: none`); the stale origin-only
  sentence is REWRITTEN in place (never annotated beside); every control pin is green; the purity sweep
  prints PASS.
  **fails if:** a re-cut row still asserts the retired origin-only rule, the stale set is not
  dispositioned, or any control pin fails. **Mutation:** revert the F-34 re-cut to the origin-only
  expectation → the pin fails against the re-cut implementation. **Edge:** F-11/F-34/F-19/F-37 in
  `agent-bridge/functional.md`; `exploratory.md:16-17`; this suite's header re-cut.

- [x] **F-59 (Q-24 · R-2a / NFR, ST-2 / ST-3 / ST-4) `[structural]` — build, typecheck, SDK guard and the dependency diff.**
  Tree: spec-branch tip. Drive: `pnpm --filter @fredo/ui build`; `pnpm --filter @fredo/ui typecheck`;
  `git diff origin/main -- apps/ui/package.json pnpm-lock.yaml`.
  **Expected:** build exits 0 with zero TypeScript errors and `sdk-pin-guard` reporting one importer of
  `@ui-sdk/*` (`shared/app-agent/index.ts`); typecheck exits 0; the dependency diff is empty (no new
  package or lockfile entry; no `@ui-sdk` primitive, no Chakra migration); the Rust build (`cargo check`,
  developer receipt) has zero warnings.
  **fails if:** the build or typecheck fails, the SDK guard fails, or the dependency diff is non-empty.
  **Mutation:** add an `@ui-sdk/*` import outside `shared/app-agent/index.ts` → the build exits non-zero.
  **Edge:** both commands; zero warnings.

---

## Tester run — round 1 (2026-12-22, tested commit 474e54f5f5d21aa880fdcc8ab7dcdd587047fda5, env spec3572)

Tree condition: repo root on `spec/3572` at `474e54f5f5d21aa880fdcc8ab7dcdd587047fda5`
(clean working tree; base `origin/main` = `89e22e1`). Rust pins ran via
`cargo-isolated.ps1 -Verb nextest` (CI runner `cargo-nextest 0.9.150`, no substitution) BEFORE the
dev env was Up. The live rows `F-48` / `F-49` / `F-50` (and `smoke.md` S-9/S-10) are driven against
the served isolated env and carry their receipts (the `telemetry_spans` rows and the host-window
a11y/capture) in the posted `## Tests Runs (round 1)` comment — not recorded here, because the
suite commit precedes the round's last branch-writing action (the live capture, G-357).

| Row | Result | Evidence (round 1) |
|---|---|---|
| F-36 (Q-01) | PASS | `git diff --name-only origin/main -- apps/tauri/src-tauri` → exactly `apps/tauri/src-tauri/src/applications/installed_apps/agent_seam.js` and `.../beacon.rs`; preservation diff over `capabilities`, `runtime`, `lib.rs`, `scheme.rs`, `mod.rs`, `manifest.rs`, `apps/ui/package.json`, `pnpm-lock.yaml` empty; `git diff origin/main -- .../platformChords.ts` empty; `pnpm --filter @fredo/ui build` exit 0, `sdk-pin-guard: scanned 8 manifest(s); 2 @ui-sdk/* declaration(s) in 1 manifest(s) => 0.1.0-beta.24; scanned 774 source file(s); 1 importer(s) of @ui-sdk/* (seam: 1, other: 0)`; `capabilities/installed-app-commands.json` byte-identical (preservation diff empty); `--lib beacon` 48 passed incl. `the_read_leg_request_and_reply_are_byte_identical` (the shipped pair carries the additive key, no new event/transport). |
| F-37 (Q-02) | PASS | `cargo-isolated.ps1 -Verb nextest -ExtraArgs '--lib,beacon'` → `48 tests run: 48 passed` (2438 skipped): `read_installed_app_mode` validation pins `the_app_mode_prompt_and_context_caps_are_utf8_bytes`, `the_app_mode_key_is_absent_when_the_app_declares_none_or_malformed`, `the_app_mode_reply_wire_and_the_snapshot_value_are_exact`, `an_app_mode_key_rides_the_one_accepted_payload_kind`, `the_app_mode_constants_and_the_reporter_literals_are_in_lockstep`; snapshot key set exactly `{appId, components}` (strip helper on both legs). |
| F-38 (Q-03) | PASS | Named pins: `CompanionEntity.installedAppHostGate.test.tsx` 11, `installedRunOrdering.test.ts` 16, `orderInstalledCrossing.test.ts` 9, `screenContext.snapshot.test.ts` 4 (+ `screenSnapshot.test.ts` 12) → 5 files / 52 tests passed; `--lib capability_guard` 23 passed. Whole UI suite 373 files / 5907 tests passed (incl. `CompanionComposer.test.tsx` 31 — the CI-fix control). |
| F-39 (Q-04) | PASS | `seam-run-harness.mjs` → `RESULT: PASS (148 checks)` exit 0: `appmode.absent.*` (absent / non-object / blank-prompt / missing-prompt → `no-appmode-key` with `control-appId "qa3433-notes"`, beacon sent); `appmode.provider.*` (throwing / wrong-version / non-array-entries / context-not-function / context-null → `prompt-kept` + `no-context-key`, `no-throw`); beacon pins (`the_app_mode_key_is_absent_when_the_app_declares_none_or_malformed`); `installedAppMode.test.ts` 27 tests incl. non-conforming `appMode: null` / `context: null` boundary inputs. |
| F-40 (Q-05) | PASS | `appMode.test.ts` 35 + `agentBridge.test.ts` 21 passed (4-file batch 93 tests with `installedAppMode` 27 / `installedOrder` 10): caps 4096/8192/16384, last-wins + idempotent disposer, hidden/secret exclusion, fresh per read, `query({kind:'app-mode'})` returns `readAppModeTurnData`, `snapshot()` key set unchanged (no `appMode`). |
| F-41 (Q-06) | PASS | `seam-run-harness.mjs` 148 checks: `appmode.lockstep[0..5]` — `APP_MODE_GLOBAL = "__FREDO_APP_MODE__"`, `APP_MODE_VERSION = 1`, `APP_MODE_PROMPT_MAX_BYTES = 4096`, `APP_MODE_CONTEXT_MAX_BYTES = 8192`, `BEACON_MAX_BYTES = 16384`, `function readAppMode(`; `appmode.carrier.*` prompt verbatim + context `{"version":1,"appId":"qa3433-notes","entries":[{"key":"reads","value":"read-1"}]}`, `entry-keys "[\"key\",\"value\"]"`, read leg no `outcomes`; `appmode.fresh.provider-calls-after-second = 2`, `second-value "read-2"`, `second-context-differs`. |
| F-42 (Q-07) | PASS | Harness `appmode.filter.*`: `kept-entries "[{\"key\":\"visible\",\"value\":\"shown\"}]"`; `absent:hidden-key/hidden-value/secret-key/secret-value/both-key/both-value`; `oversize-hidden-not-omitted` (20000-byte hidden entry dropped before the cap, `context` present). |
| F-43 (Q-08) | PASS | Harness `appmode.caps.*`: `prompt4096-bytes 4096` + `prompt4096-accepted`; `prompt4097-bytes 4097` + `prompt4097-omitted` (no `appMode` key); `context8192-bytes 8192` + `context8192-carried`; `context8193-bytes 8193` + `context8193-omitted` (prompt only, no `context` key, no `CONTEXT OMITTED` marker on the installed wire — D-4). |
| F-44 (Q-09) | PASS | Harness `appmode.guardA.*`: `beacon-count 1`, `under-cap` ≤16384, `components 40`, `prompt-kept`, `context-dropped`, `would-have-exceeded`; `appmode.guardB.*`: `beacon-count 1`, `under-cap`, `components 80`, `appmode-dropped`, `appId "qa3433-notes"`. |
| F-45 (Q-10) | PASS | Beacon pins 48 passed: `the_app_mode_reply_wire_and_the_snapshot_value_are_exact` (camelCase `appMode`, `{"prompt",…}` / `+ "context"`, absent when None, snapshot key set `{appId, components}`), `the_read_leg_carries_app_mode_and_the_run_leg_never_does`, `the_app_mode_key_is_absent_when_the_app_declares_none_or_malformed`. |
| F-46 (Q-11) | PASS | `installedAppMode.test.ts` 27 + `installedOrder.test.ts` 10 passed (batch 4 files / 93 tests): stdout `[installed-app-mode Q-11] appId=qa3572-app-mode failure='' contextBytes=82 appIds=qa3572-app-mode`; register-through-`registerAppMode`, bridge query resolves, absent/invalid reply dispossesses (`appMode: null, failure: ''`), second reply replaces, stale disposer inert, built-in registration untouched. |
| F-47 (Q-12) | PASS | `installedAppMode.test.ts` 27 passed (same file, Q-12 block): blank id token `installed-app-mode-needs-an-app-id` with no request emitted; `ok:false` → `app-mode-unavailable` + verbatim host `reason`; 4000 ms fake-timer timeout → `app-mode-unavailable`, `reason: ''`; listen failure same token; listener armed before the emit (synchronous-reply pin); never rejects; late reply ignored. |
| F-51 (Q-16) | PASS | `orderCatalogue.test.ts` 21 passed (batch with `injection.test.ts` 38 + `companionDispatch.test.ts` 91 → 3 files / 150 tests): registered installed surface → `orderSurfaceScopeFor` `'host'`, `buildOrderCatalogue` `scope: 'host'` + actions in declaration order, context carries header + action lines + `RULE:` and no `ORDER_CATALOGUE_OTHER_WEBVIEW_MARKER`; `orderSurfaceScopeFor` re-exported from `shared/order/index.ts`. |
| F-52 (Q-17) | PASS | `orderCatalogue.test.ts` 21 passed: unregistered installed-origin → `'otherWebview'` + marker, never `DECLARED ACTIONS: none`; built-in/unknown unregistered → `'host'` + `DECLARED ACTIONS: none`, never the other-webview marker; markers never conflated; controls green. |
| F-53 (Q-18) | PASS | `injection.test.ts` 38 passed: `buildCompanionInjectionFacts` uses `orderSurfaceScopeFor`; registered installed → `host` / count / digest agree with `buildOrderCatalogue` for the same registry state; unregistered installed-origin → `otherWebview` / 0 / `''`; built-in/unknown unregistered → `host` / 0 / `''`; `ORDER_SURFACE_SCOPES = ['host','otherWebview']`. |
| F-54 (Q-19) | PASS | `InstalledAppHost.tsx:185` `useInstalledOrderPopulation();` present; `applications/home/components/Home.tsx:234` `useInstalledOrderPopulation();` present; `git diff origin/main -- apps/ui/src/applications/app-window/InstalledAppHost.tsx apps/ui/src/applications/home/Home.tsx` empty; `installedOrder.test.ts` 10, `installedRunOrdering.test.ts` 16, `orderInstalledCrossing.test.ts` 9 passed. |
| F-55 (Q-20) | PASS | `companionDispatch.test.ts` 91, `appMode.test.ts` 35, `injection.test.ts` 38, `confirmGate.test.ts` 34, `orderDecision.test.ts` 16, `orderClassification.test.ts` 32 passed (6 files / 150 in the order batch; `confirmOrder call sites: 1 over 398 scanned`; census `apps=wireframe,terminal declared=16 classified=16 unclassified=0 orphans=0`); `--lib order_offer` 4 passed, `--lib with_order_support` 2 passed; `git diff origin/main -- .../order_offer.rs .../skills.rs` empty. |
| F-56 (Q-21) | PASS | `CompanionEntity.dispatch.test.tsx` 49 passed (incl. `#3572 ST-3` Q-21(a) stdout `promptBytes=28 contextBytes=82 digest=09a4df3c332e98 order=installed-read>installed-read-settled>app-mode-query`; Q-21(c) built-in binding turn issues no installed read; (b)/(d)/(e) absence, mention/geometry/home and timeout arms green). |
| F-57 (Q-22) | PASS | Docs read + diff: `docs/authoring-applications.md` new §3.1.4 (after §3.1.3, before §3.2) carries `<!-- claim:C-72 -->`, records `window.__FREDO_APP_MODE__`, `prompt`/`context` provider, additive `appMode` key (absent, never `null`), 4096/8192/16384 UTF-8 caps, hidden/secret exclusion, fresh-per-report read, prompt-only over-cap, degradation and the data-not-authority rule; `.opencode/tests/installable-apps/authoring-claims.md:78` carries the `C-72` row with resolvable citations (`beacon.rs:250/255/260/1282/1297/1384/1482`, `agent_seam.js:118-122/231-305/337-351`, `index.ts:800/811/935`, `appMode.ts:49-58/207/251`, `CompanionEntity.tsx:2622-2632`; spot-read `beacon.rs:250-260`, `agent_seam.js:118-122`, `index.ts:800`, `CompanionEntity.tsx:2622-2632` resolve); four sentence corrections present in `git diff origin/main -- docs/ARCHITECTURE.md docs/SECURITY.md` (`:813-817` region, `:826-862`, `:1186-1190` `orderSurfaceScopeFor`, `docs/SECURITY.md:65`); old wording absent from the docs (`git grep -n "A built-in application declares"` matches only this suite's own line 1088); counts re-derived: **72** `claim:C-` markers in `docs/authoring-applications.md` = **72** `C-` rows in `authoring-claims.md`; `installable-apps/functional.md:1150` and `:2468` carry the re-cut `72 markers ⇄ 72 rows`; controls (`ARCHITECTURE.md:805`/`:1151`, `SECURITY.md:306`) unchanged. |
| F-58 (Q-23) | PASS | `agent-bridge/functional.md` F-11 (lines 197-222), F-34 (502-525), F-37 (553-562), F-19 edge (327-328) and `exploratory.md:14-22` read — re-cut in place to registry presence with the origin fallback (`orderSurfaceScopeFor`); controls all green (`orderCatalogue` 21, `injection` 38, `agentBridge` 21, `appMode` 35, `companionDispatch` 91, `CompanionEntity.dispatch` 49, `installedOrder` 10, `installedRunOrdering` 16, `orderInstalledCrossing` 9, `orderClassification` 32, `confirmGate` 34, `orderDecision` 16, `orderRun` 47, `orderUndo` 15, `orderUndoWireframe` 6, `screenSnapshot` 12, `screenContext.snapshot` 4); `powershell -File .opencode/tests/order-classification/sweep-order-module-purity.ps1` → `SCAN: 3 module(s) read; 0 forbidden import(s) in total (expected 0)`, `CONTROL: a react import in CompanionComposer.tsx = 1 (expected > 0)`, `RESULT: PASS`. |
| F-59 (Q-24) | PASS | `pnpm --filter @fredo/ui build` exit 0 (sdk-pin-guard OK, tsc clean, vite build); `pnpm --filter @fredo/ui typecheck` exit 0; `git diff origin/main -- apps/ui/package.json pnpm-lock.yaml` empty. Rust build: `cargo check` is the developer receipt (ST-3-CI `dev-verify-ST-3-ci.md`: build/typecheck green at 474e54f); `--lib` filters ran clean. |

