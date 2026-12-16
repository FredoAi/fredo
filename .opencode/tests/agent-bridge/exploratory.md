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
  sentence, and is the otherWebview marker absent? Then construct an installed-origin catalogue — does it
  carry `DECLARED ACTIONS: not visible from this webview` with NO `DECLARED ACTIONS: none` substring?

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

- Read the `companion.injection` span for a bound Wireframe turn. Does `orderActionCount` equal 4 and
  `orderSurfaceScope='host'` (the shipped injection facts), with the structured-leg keys still present and
  unchanged from the base? A missing receipt field is a FAIL, not a skip.

- Read `docs/ARCHITECTURE.md`'s turn-context and order-loop paragraphs. Quote the sentences and check that
  no surviving sentence describes the pre-change message list or the retired out-of-process sidecar.
