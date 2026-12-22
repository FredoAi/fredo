# Agent Bridge — Exploratory

> Unscripted probes for the Tester. **Policy: live** (declared once in the plan's `## QA Expert`). Nothing
> here is an AC — findings are observations, and any error/failure state probed MUST name an in-repo
> induction lever or be marked non-AC (G-300). **A confirmed finding PROMOTES to `functional.md` as a new
> row** (keep the origin note). No filesystem hunts for out-of-repo assets.

## Catalogue message + turn context

- With grounding, screen context AND a bound catalogue all present on one turn, is the system-message order
  exactly `[grounding?, screen-context?, catalogue?, persona, user]`, and is there exactly ONE catalogue
  message? (Use the unit pin `companionDispatch.test.ts` to read the array; the order is the contract.)

- Bind the companion to a zero-actions built-in (`mission-monitor`) and read the rendered catalogue string
  via `buildOrderCatalogueContext`. Does it carry `DECLARED ACTIONS: none` and the plain no-actions
  sentence, and is the otherWebview marker absent? Then construct an installed-origin catalogue with NO
  registered surface — does it carry `DECLARED ACTIONS: not visible from this webview` with NO
  `DECLARED ACTIONS: none` substring? Then register that installed app's surface in this webview
  (`registerOrderSurface`) and rebuild — does the catalogue read `scope: 'host'` with the declared action
  lines and the `RULE:` line, and are BOTH markers absent? (Re-cut #3572: the prior probe assumed an
  installed-origin catalogue ALWAYS carries the marker; the rule is now registry presence with origin as
  the unregistered fallback — `orderSurfaceScopeFor`; the unregistered arm stays the control.)

- Build a synthetic catalogue whose rendered body sits at 8192 UTF-8 bytes exactly, and one byte over,
  with a multi-byte description. Does the truncation drop whole lines (no mid-line cut), keep the header,
  and emit `CATALOGUE TRUNCATED: <shown> of <total> actions shown` with true counts? (Non-AC probe — the
  boundary is pinned by F-19.)

- Queue two bound sends with DIFFERENT catalogues behind an in-flight generation. Does each drained turn
  get its own catalogue, and does a send with no catalogue store no `catalogue` key? (Probe beyond F-17.)

- Place a bound app, then leave the placement and drain a queued send. Does a queued send survive or get
  dropped as the shipped queue rule dictates — and never carry a stale catalogue into a new placement?

## The bridge facade and observe-only

- Drive `agentBridgeFor(app, { observeOnly: true })` with an EMPTY steps array. Does it return the typed
  refusal with no flight begun, or throw? (Empty steps is an edge of the act-boundary check.)

- Build a dev webview with `VITE_FREDO_AGENT_BRIDGE_OBSERVE_ONLY=1` (Vite env flag lever from ST-2) and
  drive a bound request naming a declared action. Does the visible refusal copy render on the reply
  surface (`Observe-only mode is on - I can't carry out that order in <app>`), with zero executor change
  and zero dialog? This is OPTIONAL live corroboration of the seam pins F-6/F-7 — record it as an
  observation, never substitute it for the seam pins.

- Call `snapshot()` and all four `query` kinds in observe-only mode, then compare the app state, the flight
  and the grant store before/after. Is everything untouched (and is `act-allowed` exactly
  `{ ok: true, allowed: false, reason: 'observe-only' }` with no extra key)?

- With the flag set to `'0'` / `'true'` / blank, does `readAgentBridgeObserveOnly()` return false? (G-452
  precedence-style probe: only the literal `'1'` must enable observe-only.)

## Change delivery and undo

- With a surface registered carrying a throwing `onChange` (induction lever: the shipped
  `registerOrderSurface` seam in a unit fixture; no shipped app handler in this slice per PO Decision 2),
  drive a two-step run. Does the second step still execute, does the settle still render, and is the run
  record's per-step outcome unchanged?

- Register an `onChange` listener, then drive a `source: 'user'` run through the direct hook path. Is the
  listener's call count ZERO? Then drive the same step through `agentBridgeFor(app).act([step])` — does
  the listener fire exactly once with a frozen event?

- After a bridge-sourced fill and undo, press the app's OWN Undo first, then the order's
  `fredo-order-undo`. Does the order refuse to claim it undid its own change (stale-safe), or revert the
  user's later edit?

- What does `readOrderSurface(app)?.onChange` return for a surface declared WITHOUT `onChange` — is the
  key absent (not `undefined` stored)? Does a second registration replace the first listener (last-wins)?

## Honesty and refusals

- Bound to Wireframe, ask a natural-language request the declared surface cannot fulfil (e.g. create an
  e-shop site). Record the reply surface sentence VERBATIM with the method limitation (model-dependent
  prose); check the deterministic part only: zero dispatch, no dialog, ticker never `done`, no
  performed-outcome reply.

- Drive an undeclared action id through the lever on a one-step run (bound to Wireframe). Does the shipped
  question or refusal render, and does the document stay byte-identical? Repeat with a two-step run — does
  the multi-step run refuse rather than ask?

- Bound to `mission-monitor` (zero declared actions), drive an order selection through the lever. Is the
  refusal visible and the reply non-empty, with zero state change?

- Unarmed control (G-469): with `FREDO_ORDER_SKILL_LEVER` unset, call `order_skill_lever_take`. Does it
  read `armed:false` and emit nothing? (Every lever-driven row depends on this.)

## Surfaces that must not move

- After the dispatcher move, re-run the order loop's live smoke (`order-loop` S-1..S-4) on the spec tip.
  Does the confirmation dialog keep its computed name `Confirm this order`, initial focus on Cancel, and
  the ticker's `data-order-state`/`data-order-target-app`?

- Read the `companion.injection` span for a bound Wireframe turn. Does `orderActionCount` equal the
  mounted Wireframe surface's declared-action count (**14** after #3467; the pre-#3467 reading was 4) and
  `orderSurfaceScope='host'` (the shipped injection facts), with the structured-leg keys still present and
  unchanged from the base? A missing receipt field is a FAIL, not a skip.

- Read `docs/ARCHITECTURE.md`'s turn-context and order-loop paragraphs. Quote the sentences and check that
  no surviving sentence describes the pre-change message list or the retired out-of-process sidecar.

---

## Round 1 observations — 2026-12-16 (tip `2c068cc`)

- **Unarmed control (G-469).** Unarmed boot: `order_skill_lever_take` → `{success:true, result:{armed:false,
  selection:null}}`. Armed boot (`FREDO_ORDER_SKILL_LEVER=1` + `FREDO_ORDER_SKILL_SCRIPT`) with an empty
  script → `{armed:true, selection:null}`; a taken entry is removed from the script file (one per call).
- **Observation — lever-driven settle sentence surface.** On the generation-less LEVER path the shipped
  settle/refusal sentence renders on the order record (`fredo-order-ticker`), not on `fredo-reply-surface`
  (`applyAppOpenReply` is generation-gated: `generationUsesSkillsRef.current && isGeneratingRef.current`);
  the model-turn PATH-A reply bubble renders model prose. The same one copy source produced
  `Done - Describe selection in Wireframe`, `I'm not sure which action you mean in Wireframe. Did you mean:
  Describe selection, Fill element, or Delete element (and 1 more)?`, `I can't carry out that order in
  Mission Monitor yet.`, `Undone - Fill element in Wireframe`, `Nothing left to undo for Fill element in
  Wireframe.` (rows F-22/F-36 name `fredo-reply-surface` in their expected text — a plan-wording
  discrepancy, recorded, not a silent substitution).
- **Observation — mention precedence (design, not a finding).** A composer message whose text names an app
  (`…wireframe…`) routes that turn to the named app (turn-only mention, UI/UX D-1): while bound over
  Mission Monitor, `Create a wireframe for an e-shop website.` grounded in `wireframe`
  (`companion.injection` span `b73948e1-…`: `appId=wireframe, orderActionCount=4, boundHostingId=""`);
  re-driven with `Create an e-shop site for my bakery.` (no app name) grounded in `mission-monitor`
  (`appId=mission-monitor, orderActionCount=0, boundHostingId=main`).
- **Observation — placement lifetime.** The composer (and the placement it mints) closes on the companion
  idle auto-return (~60 s default) and on app switches; a lever selection emitted after the composer closed
  refuses ungrounded: `I can't carry out that order - there is no app in front of me yet.` (ticker
  `refused`). Every lever-driven live row must re-place first.
- **Observation — event payload shape.** `tauri_ipc_emit_event` delivered the payload as a JSON STRING in
  this round (probe listener on `plugin:event|listen`: `payload` was
  `"{\"a\": 1, \"nested\": {\"b\": \"x\"}}"`), so object-shaped app channels (`llm-skill-call`) were
  ignored; the same Tauri event channel emitted from the page's own `plugin:event|emit` delivered an
  object payload (`{a:2, nested:{b:'y'}}`). The lever rows used the page-emit on the SAME shipped
  `llm-skill-call`/`llm-done` channel with object payloads; disclosed in the verdict.
- **Observation — wireframe insert menu.** The Menu items (`wireframe-insert-item`) need a keyboard
  highlight (ArrowDown / hover-highlight) + Enter or Ark's `onSelect`; a raw DOM `click()`/pointer click
  closed the menu without inserting. Text/Button/etc. insert immediately; Rectangle/Shape inserts a
  `shape` (fill `muted`) — the fill executor requires `type === 'shape'` (`runFill`: non-shape → `unchanged`).
- **Observation — boot console.** The first cold boot logged one application-data `ERROR` (PostgreSQL pool
  not installed yet) while PG finished starting ~12 s after the webview; the next launch was clean.
