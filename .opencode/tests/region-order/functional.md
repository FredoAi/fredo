# Region Order — Functional

> Durable functional suite for the **region-order** feature (issue **#3246**, wave 2 plan).
> A user points at a **region** of the app Fredo is placed in and gives an order; Fredo reads *that
> region* (not the whole app) as the subject, and the region is **never** an order argument — so a
> region order and the typed order naming the same target reach the **same outcome** (AC2).
>
> **Verification policy: `live`** (single-valued — G-007). Rows tagged `[static]` are the plan's
> genuinely static halves and are marked at their own row; the live rows carry a `telemetry_spans`
> receipt or a `tauri_webview_*` read of Fredo's **own** window.
>
> **Binding names are the Architect's `### API Contracts & Data Models` + DOM-hooks blocks**
> (`.opencode/tmp/3246/triage.md`), and the `R-n.x` ids are the Architect's EARS ids verbatim.
> No row drives a name the contract does not own.
>
> **Receipts (the reading surface):**
> - the per-turn **`companion.injection` span** — `telemetry_spans WHERE span_name = 'companion.injection'`,
>   persisted by `apps/tauri/src-tauri/src/applications/llm_server/injection.rs` from the facts the
>   webview builds in `CompanionEntity.screenTurnExtras` (`CompanionEntity.tsx:313-326`); attributes are
>   camelCase (`regionScope`, `regionRect`, `orderSurfaceScope`, `orderActionCount`, `placementId`, …).
> - the composer root `[data-testid="fredo-companion-composer"]` with `data-region-scope`
>   (`app` | `region`, **always present**) and `data-region-rect` (`"x,y,w,h"` CSS px, **absent iff**
>   `app`); input `[data-testid="fredo-companion-composer-input"]`; submit
>   `[data-testid="fredo-companion-composer-submit"]`; dismiss
>   `[data-testid="fredo-companion-composer-dismiss"]`; target chip
>   `[data-testid="fredo-companion-composer-target"]`.
> - the region control `[data-testid="fredo-companion-composer-region"]` (a subject-row toggle, accessible
>   name `Point at an area`, `COMPANION_COMPOSER_REGION_LABEL`, `aria-pressed` = point mode); the **badge**
>   `<w> × <h>` (accessible name `Area in <App>, <w> by <h> pixels`) and the icon-only **Clear** control
>   (name `Clear the selected area`, **removed** when no area); the overlay
>   `[data-testid="fredo-region-selection-overlay"]` with `data-region-selection`
>   (`selecting` | `selected` | `refused`) and the frame label `Area in <App> · <w> × <h>`; the release copy
>   contract is UI/UX §10 (C-1 … C-9).
> - the order ticker `[data-testid="fredo-order-ticker"]` with `data-order-state` /
>   `data-order-target-app`; the Undo control `[data-testid="fredo-order-undo"]`.
> - the Wireframe document hooks `data-wireframe-element-count`, `data-wireframe-selection-fill`,
>   `data-wireframe-stacking` (the executed effect).
>
> **Driving levers (never a fabricated payload):**
> - the shipped composer submit (type → `...-submit`) for a real model turn (PATH-A);
> - the committed order-skill seam `FREDO_ORDER_SKILL_LEVER` + `FREDO_ORDER_SKILL_SCRIPT` +
>   `order_skill_lever_take` (the sanctioned in-repo producer of a changing/destructive action with no
>   model and no human click; **INERT unless armed** — the unarmed read is the control);
> - `tauri_webview_*` against Fredo's **own** window; the `telemetry-query` skill for the span rows;
>   the `dev-environment` skill for launch.
>
> **Two convergence corrections this suite is authored against (they supersede the Architect's C1/C4
> Work lines that say the QA Expert writes `apps/ui` suite bodies — G-517):**
> 1. **Every `apps/ui/src/**` unit pin is DEVELOPER-authored**, owned by its capsule (C1: `regionSelection.test.ts`,
>    `regionStore.test.ts`, `regionCopy.test.ts`; C2: `captureTarget.test.ts`, `screenOutline.test.ts`,
>    `injection.test.ts`, `screenContext.test.ts`, `companionDispatch.test.ts`; C3:
>    `RegionSelectionSurface.test.tsx`, `CompanionComposer.region.test.tsx`; C4: `regionMeasurement.test.ts`,
>    `regionOrderEquivalence.test.tsx`). The QA Expert authors **this** durable suite only.
> 2. **The AC2 record is a post-capture commit.** This suite's files commit BEFORE the live capture; the
>    tester then runs the two turns, runs the committed writer
>    `.opencode/tests/region-order/build-equivalence-record.mjs`, and commits the derived
>    `equivalence.json` — the ONE record-only commit (behaviour-neutral; the product subtree is unchanged
>    across the two endpoints). See F-9 and `README.md`.
>
> **Cross-references:** the whole-app pair is `.opencode/tests/app-intelligibility/` (#3244); the order
> loop / gate / undo is `.opencode/tests/order-loop/` (#3243); the ask vocabulary is
> `.opencode/tests/order-classification/` (#3245). This suite owns **the region modality** only.

---

## AC1 — an indicated region becomes the subject of the order

- [ ] **F-1 (R-1.1, LIVE) — a committed region scopes the turn's screen context and the order acts on it.**
  Place Fredo over **Wireframe** (chip reads `for Wireframe`; composer count 1). Activate the region control
  (`fredo-companion-composer-region`), drag a rectangle over a **sub-area** of the placed app's
  `[data-fredo-app-id]` root that contains at least one shape, then type an order naming
  `wireframe.element.fill` for the shape in that area and submit (`...-submit`). Read the turn's
  `companion.injection` span, the composer `data-region-*` attributes, the ticker, and the Wireframe
  document hooks.
  **Expected — all four observables on the SAME turn:**
  **(i) injection witness:** the span carries `regionScope: "region"` **and** `regionRect` present in
  physical px whose rectangle lies **inside** the placed app's physical rect (a sub-rect, R-3.1), and its
  outline leg is the region-restricted projection; the composer root reads `data-region-scope="region"` and
  `data-region-rect="x,y,w,h"` (CSS px) for the same selection; the persistent surface stays mounted in
  `selected` (`pointer-events:none`) with the frame label `Area in Wireframe · <w> × <h>`, and the card's
  subject row shows the badge `<w> × <h>` plus a named **Clear** control (UI/UX §2/§3).
  **(ii) the ONE screen-context `system` message** carries **exactly one** `REGION: x,y,w,h ...` line (the
  region line; `screenRegionContextLine`).
  **(iii) order dispatch record:** the turn resolves an `OrderInvocation` for the placed app (ticker
  `data-order-state` reaches `done` or `needs-confirmation`, `data-order-target-app="wireframe"`); a reply
  that names the action and the app renders on the reply surface.
  **(iv) executed effect:** on `done`/confirmed, `data-wireframe-selection-fill` for the named shape
  changes to the requested value.
  **Disclosure (PATH-A):** if the model does not select the `order` skill this round, record
  `model-turn not exercised` for legs (iii)/(iv) and drive legs (iii)/(iv) with the **armed**
  `FREDO_ORDER_SKILL_LEVER` targeting a shape known to be inside the selected region; the AC1 **subject**
  proof stays legs (i)/(ii) — the model's input was the region, not the whole app — and the lever leg must
  state it supplies the selection (G-525).
  **FAIL if:** `regionScope` reads `app`, `regionRect` is absent/null, the outline is the whole-app outline,
  there is no `REGION:` line (or more than one), or the action ran in an app other than the chip's target.
  **Control (the mutation that must redden it):** drop the region argument from `buildTurnScreenContext`
  (C3 wiring) — legs (i)/(ii) flip to the whole-app pair and this row reddens. The pre-change tree has no
  `regionScope` field at all.
  **Capsule:** C2 (`buildTurnScreenContext`, outline/capture), C3 (submit wiring, `readPendingRegion`).

- [ ] **F-2 (R-1.1/R-1.2, LIVE) — the region outcome is a subset and the `REGION:` line survives the bound.** (RE-CUT by #3290, in the direction the Architect's D-3290-6 forced: a REGION turn keeps `structuredLegSource: 'outline-projection'` because `AgentComponent` carries no geometry, so the region's structured leg is STILL `projectOutlineInRegion`. A whole-app turn on the same app is the snapshot leg — that contrast is what this row now reads.)
  Same selection as F-1, plus one **no-region** turn on the same app/screen for the whole-app baseline.
  Read both spans' `structuredLegSource`, `regionScope`, `regionRect` and the structured-leg size
  fields — on the region span the projection's own size (its `structuredLegSource:
  'outline-projection'` with the region's node count/bytes read from the composed `OUTLINE:` body, since
  the snapshot block reads its real zeroes on that leg), on the whole-app span
  `snapshotComponentCount` / `snapshotBytes` — and capture the `system` message.
  **Expected:** the region span reads `structuredLegSource: 'outline-projection'` with
  `regionScope: 'region'`; the whole-app span reads `structuredLegSource: 'snapshot'` with
  `regionScope: 'app'` and **no** `regionRect` key; the region's node count is **strictly smaller** than that
  screen's whole-app component count, and every node in the region leg has a bbox that intersects the
  region (`projectOutlineInRegion`, the same viewport-CSS space as `ScreenOutlineNode.bbox`); the `REGION:`
  line is present **after** the byte budget is charged (on the densest screen where the structured leg
  reports itself truncated, the `REGION:` line is still present — it is charged BEFORE the leg is fitted).
  **FAIL if:** the region leg carries a node wholly outside the region, the region's count is not smaller
  than whole-app at the same screen, the `REGION:` line disappears when the leg is truncated (a
  charge-order defect), a region span reads `structuredLegSource: 'snapshot'` (the unsatisfiable reading,
  D-3290-6), or the whole-app baseline carries a `REGION:` line or `regionScope="app"` with a `regionRect`.
  **Control:** charge the structured leg first, then the `REGION:` line — on a truncated screen the line
  drops and this row reddens. (Second control: read the whole-app leg for a region turn — the counts match
  and the row reddens.)
  **Capsule:** C2 (`buildTurnScreenContext`'s region branch, `screenRegionContextLine`,
  `fitScreenContextOutline`); `screenOutline.test.ts` / `companionDispatch.test.ts` remain the developer
  pins for the region arm, and #3290 adds the snapshot suites for the whole-app arm.
  **A region turn is NOT a fallback (the gate trap this row guards):** `structuredLegSource:
  'outline-projection'` with `regionScope: 'region'` is a DIFFERENT READING SUBJECT, not a legacy
  fallback — it must be excluded from the fallback population, or the removal gate can never reach zero
  while any region turn exists.

- [ ] **F-3 (R-1.2, LIVE + static pin) — with no region committed the turn carries NO region fact.** (RE-CUT by #3290: the no-region turn's STRUCTURED LEG is now the component snapshot for a snapshot-capable app, so the "byte-identical legacy pair" clause is falsified and replaced by the region-scope clauses it existed to protect. The legacy-pair clause survives only for a turn with NO screen pair at all, which is `app-intelligibility` R-1's subject, not this row's.)
  Open the composer with a resolved target but **no** region committed; submit an order. Read the span and
  capture the `system` message.
  **Expected:** `regionScope="app"`, **no** `regionRect` key (absent, never `null`/`0`, G-413), **no**
  `REGION:` line in the `system` message, and `fellBackForAppId` reading `""` (a whole-app turn that did
  NOT fall back). The structured leg is whatever the whole-app path serves on that tip.
  **FAIL if:** a `region` key or a `REGION:` line appears on a no-region turn, `regionRect` is emitted as
  `null`/`0` instead of being absent, or `regionScope` reads `region`.
  **Control:** always emit the `REGION:` line / always carry `region` — this row reddens.
  **Capsule:** `buildTurnScreenContext`'s whole-app branch + the message builder; after #3290 the legacy
  no-pair message is pinned in `app-intelligibility` R-1, and this row owns the region FACTS only.

- [ ] **F-4 (R-1.3 as amended at convergence, LIVE) — the region is one-shot: `readPendingRegion()` at submit (non-clearing), `clearPendingRegion()` at the lifetime end (turn settle / composer close / placement change); the ask-answer turn keeps it.**
  Drive four sequences in one session. **(a) submit → settle → second order:** commit a region, submit one
  order, let it **settle** (`done`/`failed`/`refused`), then submit a second order **without re-selecting**.
  **(b) the ask-answer:** commit a region, submit an order that settles to `needs-clarification`, then
  **answer** it by submitting again. **(c) placement change:** commit a region, move the placement (or leave
  and re-place), submit. **(d) composer close:** commit a region, close the composer, reopen, submit.
  **Expected:** (a) turn 1 reads `regionScope="region"`; the **post-settle** second order reads `app` with no
  `regionRect` — a second order cannot inherit because `readPendingRegion()` is **non-clearing** and
  `clearPendingRegion()` runs **at settle**, so the settled turn's clear ends the area's lifetime before the
  next order. (b) the **answer** turn still reads `regionScope="region"` (the in-flight region survives the
  ask; `clearPendingRegion()` fires only when the clarified turn settles). (c)/(d) the clear fires and the
  next turn reads `app`; `data-region-scope` flips back to `app` at the clear.
  **FAIL if:** clearing fires at **submit** (the ask-answer turn reads `app` — AC1 silently falsified in a
  reachable state), or a second order after settle still reads `region` (`clearPendingRegion()` did not run
  at the lifetime end), or a region survives a placement change / composer close.
  **Control:** call `clearPendingRegion()` at submit instead of at the lifetime end → sequence (b) reads
  `app` and this row reddens; skip the settle-time `clearPendingRegion()` → sequence (a)'s second order
  reads `region` and this row reddens.
  **Capsule:** C1 (`regionStore.ts` — `readPendingRegion()` non-clearing submit read + `clearPendingRegion()`
  at the lifetime end; the retired `consumePendingRegion()` does not exist), C3 (calls the clear on settle /
  composer close / placement change).

- [ ] **F-5 (R-1.4, LIVE) — the installed tier is a typed refusal and dispatches no turn.**
  Install and open an **installed** app (a `fredoapp://` webview — e.g. the committed fixture
  `qa3244-untaught`, `app-intelligibility/fixtures/build-intelligibility-fixtures.mjs`), place Fredo over it
  (chip names it), then activate the region control.
  **Expected:** the toggle is **PRESENT** on the installed target (not hidden, not disabled — UI/UX D-3);
  pressing it enters **no** mode (`aria-pressed=false`, overlay not mounted) and refuses **at commit**
  (`pointerup`, UI/UX D-2 — before any submit, so no typed text is lost) with the **typed**
  `regionUnsupportedReply(appName)` sentence (C-8 verbatim: `Areas only work in apps open inside Fredo's
  window. {app} runs in its own window, so I can't read a part of it.`); **no `companion.injection` span is
  emitted** for the attempt (count before = count after, and no `llm-skill-call` is dispatched) — the refusal
  is **not** a silent fallback to a whole-app turn.
  **Population (G-524):** the `companion.injection` row count for that placement's turn, taken before and
  after the attempt.
  **FAIL if:** a whole-app turn is dispatched instead of refusing (a span appears with `regionScope="app"`),
  or the reply is silent, or the refusal reuses the wrong copy (the app-open / no-description sentence —
  G-505).
  **Control:** on the installed tier, fall through to `buildTurnScreenContext(appId)` (whole-app) instead of
  refusing — a span appears and this row reddens.
  **Capsule:** C1 (`classifyRegionCapture` → `separateWebview`, `regionCopy.ts`), C3 (`surfaceScreenUnavailable`
  extension). The installed window is **unreachable** by `tauri_webview_*` — the reply is read from Fredo's
  **own** host window, never the installed webview.

- [ ] **F-6 (R-1.5, LIVE) — a below-side-minimum or out-of-frame selection is rejected visibly and commits nothing.**
  Two drags: **(a)** a drag with **one side below the minimum but area above the floor** — e.g. **20 × 200 px**
  (width `20 < MIN_REGION_SIDE_PX = 24`, area `4000 ≥ MIN_REGION_AREA_PX = 576`), read the constants from
  `regionSelection.ts`, never hardcode `24`; **(b)** a drag that starts inside and ends outside the placed
  app's frame.
  **The area floor is a redundant belt — record it in the row (G-476).** `MIN_REGION_AREA_PX =
  MIN_REGION_SIDE_PX²` (24 × 24 = 576) is algebraically subsumed by the side minimum: a region with **both**
  sides ≥ 24 always has area ≥ 576, so **no drag can redden the area clause alone**. The reachable, fail-able
  control is the **side** minimum — the 20 × 200 drag above is refused **only** if the side guard exists (its
  area passes). A row that drives an area-only failure cannot fail and is a defect. The side guard is the
  primary observable here; the area constant is a redundant belt that cannot fire independently by
  construction.
  **Expected:** (a) `clampRegionToFrame` runs at commit (`pointerup`, UI/UX D-2 — before any submit, so no
  typed text is lost) and the 20 × 200 selection is refused visibly — `data-region-selection="refused"` with
  the label reading C-6 verbatim (`That area is too small. Drag at least {n} by {n} pixels.`, `{n}`
  interpolated from `MIN_REGION_SIDE_PX`, never hardcoded) — **the mode stays armed** (a following valid drag
  retries) and **no** region is committed (`data-region-scope` stays `app`, no `regionRect` on the next
  submit); (b) the drag is **clamped** to the frame (or refused), never committed with coordinates outside the
  app frame; a subsequent submit is either `region`-scoped with a **clamped** rect inside the frame, or the
  whole-app turn — never a rect that leaves the frame.
  **Cancel leaves a previously attached area untouched (C-7):** if an area was already attached, a cancel /
  too-small retry does not drop it (`Pointing cancelled. Nothing changed.` is true only then).
  **FAIL if:** a drag with a side below `MIN_REGION_SIDE_PX` **but area above the floor** (the 20 × 200 drag)
  commits a region, or an out-of-frame drag commits a rect extending beyond the app frame.
  **Control:** remove the **side-minimum** guard → the 20 × 200 drag commits and this row reddens; remove the
  clamp → an out-of-frame rect crosses and this row reddens. Removing the **area** guard alone changes **no**
  reading (it is subsumed) — the row records that so no later reader re-adds an unfailable area-only pin.
  **Capsule:** C1 (`clampRegionToFrame` returns `null` for an undersized/degenerate selection,
  `regionSelection.test.ts`), C3 (the live refusal). **Note:** `MIN_REGION_AREA_PX` is a redundant belt
  (both sides ≥ `MIN_REGION_SIDE_PX` ⇒ area ≥ `MIN_REGION_AREA_PX`); do not write a row that drives an
  area-only failure (G-476).

- [ ] **F-7 (R-1.6, LIVE) — a region turn queued behind an in-flight generation stays region-scoped when drained.**
  Start a generation that keeps the companion busy, then commit a region and submit an order that **queues**
  behind it. When the queue drains, read the drained turn's `companion.injection` span.
  **Expected:** the drained turn's span carries `regionScope="region"` and a `regionRect` present (the pair
  rode the queue), and its injection facts are present (not a `context`-only rebuild); the composer's
  `data-region-scope` was `region` at enqueue.
  **FAIL if:** the drained span reads `regionScope="app"` / lacks the pair (the queue dropped `screen` —
  the pre-change `QueuedCompanionSend` shape), i.e. the region subject vanished through the queue.
  **Control:** revert `QueuedCompanionSend` to `{id,text,context?}` (drop `screen`/`description`) — the
  drained span is app-scoped and this row reddens.
  **Capsule:** C2 (`QueuedCompanionSend` carries `screen`/`description`), C3 (drained-send forwards the pair).

## AC2 — the same order typed names the same target and reaches the same outcome

- [ ] **F-8 (R-2.1, static + unit pin) — the region is never an order argument; region and typed share one fingerprint.**
  Run the committed pin `apps/ui/src/shared/order/__tests__/regionOrderEquivalence.test.tsx` (owner: C4)
  together with the shipped `orderActions.test.ts`, and read the shipped `order` schema.
  **Expected:** `buildOrderInvocation(appId, actionId, args)` for the region turn and the typed turn
  produce the **same** `actionId`, `args` and `fingerprint`; `orderActions.ts:133-155` and the `order`
  schema (`order_offer.rs:58-67`, exactly `action` + `arguments`) are **unchanged**; the region is not a
  member of `OrderInvocation`.
  **FAIL if:** the invocation's arg set or fingerprint differs between the two turns, or the `order` schema
  gained a region member (a new model authority).
  **Control (G-520, comparator control):** the pin carries a **corrupted leg** — a typed turn built with a
  different `actionId` must make the equality report `false`; a comparator that answers "equal"
  unconditionally reddens on that leg.
  **Record:** the green `pnpm --filter @fredo/ui test:run` output for the pin (non-zero executed count),
  quoted in the verdict. **Capsule:** C4 (pin), C2 (`buildOrderInvocation` untouched).

- [ ] **F-9 (R-2.2, LIVE — the success metric) — a measured region turn and typed turn reach the same outcome.**
  Run **two independent acquisitions** of the same order. **(a) region turn:** place over Wireframe, commit a
  region over a named shape, submit the order (or drive the armed lever); read its `companion.injection`
  span `span_id`, `regionScope`, and its dispatch outcome (`actionId`, `args`, `fingerprint`) and executed
  effect. **(b) typed turn:** in a **fresh** placement (new `placementId`), reset the Wireframe document to
  the **same** known starting state (the app's own New / element count), type the **equivalent** order
  naming the **same** target, submit; read its span `span_id`, `regionScope`, dispatch record and effect.
  **Isolation (G-532):** the two acquisitions are separate placements with **distinct `placementId`s**; each
  turn's record is read by its **own `span_id`**; the document is reset between runs so nothing run (a)
  wrote is reachable from run (b); re-register/re-place rather than reuse.
  **Expected:** `regionTurn.regionScope="region"` (with a `regionRect`), `typedTurn.regionScope="app"` (no
  `regionRect`), and the derived record (below) reports `equivalent.sameActionId`,
  `sameArgs`, `sameFingerprint`, `sameOutcome` **all `true`**; "same outcome" = the same `outcome` token
  **and** the same document effect (same shape filled to the same value).
  **Record (the one post-capture commit, G-357/G-415):**
  1. This suite's files commit **before** the live capture (this row included).
  2. Run the two turns above.
  3. Assemble a capture (`capture.template.json` shape: both turns' readings + `runIdentity.commit` = the
     spec-branch tip the tested tree was served at + the two `span_id`s as provenance), then run
     `node .opencode/tests/region-order/build-equivalence-record.mjs --capture <capture.json>`. The writer
     **refuses** a missing/empty `runIdentity.commit`, a missing reading, or an ill-scoped turn — a record
     that cannot name its measured commit is refused, never hand-filled (G-511).
  4. The tester (`--feature region-order` owner) commits the derived
     `.opencode/tests/region-order/equivalence.json` — **the ONE record-only commit** — with
     `git add` / `git commit` / `git push origin HEAD:spec/*`; then the Orchestrator **re-serves** at the
     new tip. The record-only commit is **behaviour-neutral**: the product subtree (`apps/**`) is unchanged
     across the two endpoints (the re-serve's product-subtree diff over `apps/**` is empty).
  **FAIL if:** any `equivalent.*` is `false`, a turn's `regionScope` is wrong (the typed turn reads
  `region` or the region turn reads `app`), the outcome tokens or document effects differ, the record is
  hand-filled (no measured commit / a fabricated value), or the run is a single reused acquisition.
  **Control:** give the region turn a different arg (or dispatch it against the whole-app subject) — the
  `fingerprint`/effect differ and `equivalent.sameFingerprint`/`sameOutcome` flip `false` → red. The
  writer's `--self-check` also pins the corrupted-pair leg (a mismatched `actionId` must report `false`).
  **Capsule:** C4 (`regionMeasurement.ts` builder + the committed writer/record), C1/C2/C3 (the two turns).

- [ ] **F-10 (R-2.3, LIVE + wire pin) — the receipt discriminates the two turns: `regionScope` required, `regionRect` present iff region.**
  Read F-1's and F-3's spans, and run the wire pins.
  **Expected:** every app-targeted turn's span carries `regionScope` (`"app"` | `"region"`, **required, no
  default**); a `region` turn carries `regionRect` in **physical** px; an `app` turn carries **no**
  `regionRect` key (absent, never `null`/`0`). Producing side: the TS serialization drops the `region` key
  for an app turn and carries the physical rect for a region turn. Consuming side: `injection.rs` **refuses**
  a webview payload that omits `regionScope` (mirror of the shipped
  `the_order_loop_receipt_fields_are_required_and_never_defaulted`, `injection.rs:306-319`).
  **FAIL if:** an app turn emits `regionRect: null`/`0`, or `regionScope` is defaulted when absent.
  **Control:** add `#[serde(default)]` to `region_scope` — the "omitting `regionScope` is refused" leg goes
  green on the default and reddens this row; emit `regionRect: null` on an app turn — the absent-key leg
  reddens.
  **Capsule:** C2 (`injection.ts`, `injection.rs` wire pins).

- [ ] **F-11 (R-2.4, LIVE wiring + unit pin — FINDING #3245-1) — `orderSurfaceScope` qualifies the count; a `0` for an installed target is "not visible here".**
  **(wiring leg — supplies nothing, G-525):** mount **Wireframe** through its production registration
  (`WireframeEditor.tsx:73` — the production mount effect registers the surface: **14 actions after
  #3467**, was four), make one app-targeted
  turn, and read its span. **Expected:** `orderActionCount` equals
  `readOrderSurface('wireframe').actions.length` (the shipped **14** after #3467; pre-#3467: four) —
  **never `0`** — `orderSurfaceDigest`
  ≠ the empty-table digest, and `orderSurfaceScope="host"`.
  **(unit pin — supplies a surface, and says so):** in `injection.test.ts` (owner: C2), the three cases
  (the fixture **supplies what production must supply** — it calls `registerWireframeOrderSurface()`):
  **(a)** no registered surface, origin `built-in` → count `0`, empty-table digest, scope `host` (the true
  declares-none); **(b)** after `registerWireframeOrderSurface()` → count `14` (**re-cut #3467**;
  pre-#3467: 4; equals the registry length), digest ≠
  empty, scope `host`; **(c)** an id present in the installed registry only → count `0`, **empty-table
  digest**, scope **`otherWebview`**. (a) and (c) share the count and differ in **scope**; (b) differs from
  (a) everywhere — the row can fail.
  **Mirror wire pin (Rust):** a payload omitting `orderSurfaceScope` is **refused**, never defaulted.
  **FAIL if:** a Wireframe (built-in, declaring) turn reports `orderActionCount: 0`, or `orderSurfaceScope`
  is absent/defaulted, or an installed-only id reads `host`.
  **Control:** revert the #3245-1 fix (the builder keeps `orderSurface` undefined) — the wiring leg reads
  `0`/empty digest for a **14**-action app (re-cut #3467; pre-#3467: four-action) and reddens; make the scope derive from the count (inferred) rather
  than the app origin — (c) reads `host` and reddens.
  **Capsule:** C2 (`injection.ts` internal `readOrderSurface` + origin-derived scope, `injection.rs` pin).

## AC3 — the region is read from the app Fredo is placed in, never another window's content

- [ ] **F-12 (R-3.1, LIVE + unit pin) — the rect is derived from the placed app's own frame and clamped; a sub-rect by construction.**
  Select a region over the placed app; read the span's `regionRect` and the app's physical rect.
  **Expected:** `regionRect` lies **inside** the placed app's physical rect (a sub-rectangle, never the whole
  window/viewport), and `physicalRegionRect` maps CSS→physical by the **shipped recipe**
  (`(window.screenX + left) * dpr`, `captureTarget.ts:107-119`) using the app's frame; a second placed app at
  a **different** screen position yields a `regionRect` offset into **its** frame (not the whole screen), so
  the region is anchored to the app, not to the viewport origin. Assert the physical rect **relates** to the
  CSS `data-region-rect` by `(app-frame offset + css rect) × devicePixelRatio` — **never assert
  CSS px == physical px** (UI/UX §11: equality is wrong on a correct build at any dpr ≠ 1).
  **FAIL if:** the rect is the viewport/window rect, or a region over app B maps into app A's frame (a
  frame-origin defect), or a drag past the edge is not clamped.
  **Control:** resolve the rect from `window.screenX/Y + viewport` instead of the app frame — app B's rect
  lands in the wrong frame and this row reddens.
  **Capsule:** C1 (`physicalRegionRect`, `clampRegionToFrame`, `regionSelection.test.ts`), C2/C3 (live wiring).

- [ ] **F-13 (R-3.2 + AC3 closure, unit pin + contract + copy, residual named blocker) — the focus guard exists (classifier pin), the refusal copy is C-9, and the frame contract carries the affirmative half; `notFrontmost` is not live-forceable (UI/UX §11).**
  **(a) affirmative/contract leg (F-12):** the rect is a sub-rect of the app frame and derived from the
  app's `[data-fredo-app-id]` root — the capture can only reference the app's own coordinates.
  **(b) classifier pin (owner: C1, `regionSelection.test.ts`):** `classifyRegionCapture(region, {origin:'built-in',
  mounted:true, webviewFocused:false})` → `'notFrontmost'`; the **control** `{webviewFocused:true}` → `null`
  (it does **not** refuse when focused).
  **(c) copy leg (unit + shipped reply path):** the typed `regionUnavailableReply(appName)` — C-9 verbatim
  (`I can't take an area of {app} right now — it has to be open and in front of me in this window. I won't
  guess at what's underneath.`) is the sentence the `regionUnavailable` reason surfaces; assert it in
  `regionCopy.test.ts` (owner: C1) and that `surfaceScreenUnavailable` is the render path (source/contract).
  **NOT a live leg (UI/UX §11):** `notFrontmost` is **not user-forceable through the composer** — pressing the
  toggle brings the window to front — so this row does **not** pretend to drive a live unfocused capture; the
  classifier pin + the copy + the frame contract are the proof.
  **FAIL if:** `webviewFocused:false` does not return `notFrontmost` (a capture would be attempted while
  unfocused), or the refusal sentence is missing / reuses C-8's tier wording.
  **Control:** make `classifyRegionCapture` return `null` when unfocused — the capture is attempted and this
  row reddens; or swap C-9's sentence for C-8 — the G-505 leg reddens.
  **Belt (UI/UX D-2):** the commit-time classifier (at `pointerup`) is the brace; `buildTurnScreenContext`'s
  `regionUnsupported` / `regionUnavailable` stays in `ScreenContextUnavailableReason` as the submit-time belt —
  assert it by the type/source pin, not by a live force. C3 may call C1's exported `classifyRegionCapture`.
  **PRE-AUTHORISED NAMED BLOCKER — the occlusion residual (R-3.4):** an **always-on-top OS overlay over a
  *focused* Fredo** is **not inducible in-repo** (no `windows` crate / Win32 `WindowFromPoint`; no role holds
  a native-input instrument). Record `AC3 residual UNVERIFIED — always-on-top overlay over a focused Fredo;
  closure disclosed in SECURITY.md/ARCHITECTURE.md, not claimed`. This is **not a PASS and not a product
  defect**; the affirmative/contract legs (a)/(b)/(c) carry AC3. **No row may claim region pixels can never
  be another window's** (the Architect's binding decision #4).
  **Capsule:** C1 (classifier), C3 (focus wiring, refusal copy), C4 (docs residual).

- [ ] **F-14 (R-3.4, `[static]`) — the residual is RECORDED in the product docs, and no sentence claims closure.**
  > why static: a committed-doc property with no runtime surface.
  Read `docs/SECURITY.md` §Screenshot Application (`236-249`) and `docs/ARCHITECTURE.md` §pair (`698-754`) /
  §order loop (`~1004-1006`).
  **Expected:** both docs carry the region modality's posture (same `xcap` producer, focus guard,
  installed-tier refusal) **and** state the residual (an always-on-top overlay over a focused Fredo) as the
  remaining limitation; **no** sentence asserts that region pixels can never be another window's; the
  §order-loop receipt sentence carries the `orderSurfaceScope` qualifier (the FINDING #3245-1 prose that
  promised a witness the tree did not feed).
  **FAIL if:** a sentence claims closure, or the residual is absent, or the receipt sentence still claims
  the unqualified witness.
  **Control:** delete the residual sentence / restore the absolute claim — this row reddens.
  **Population (G-524):** both named documents and the three named sections; quote each sentence.
  **Capsule:** C4.

- [ ] **F-15 (R-3.3, `[static]`) — no second pixel producer: the region capture delegates to the shipped command.**
  > why static: a source/manifest property — driving it live would prove the same fact more weakly.
  Read `capture_screen_region` (`applications/screenshot/commands.rs:25-73`), `capture_target_region`
  (`applications/screenshot/target.rs:47-65`), `captureTarget.ts`, and the Tauri command manifest +
  `permissions/app/default.toml`.
  **Expected:** `captureTargetRegion(appId, region?)` is an **additive** signature whose no-region form is
  byte-identical; it still issues **one** `capture_target_region` invoke that **delegates verbatim** to
  `capture_screen_region` (signature + return unchanged); **no** new Tauri command, permission or manifest
  entry is added; the shipped `TicTacToe.tsx:69` capture path is untouched.
  **FAIL if:** a second capture command/invoke appears, `capture_screen_region` changes, or a manifest/
  permission entry is added.
  **Control:** add a direct `invoke('capture_screen_region', …)` on the region path — the "one producer"
  population (command manifest + permissions + `lib.rs` registration) gains an entry and this row reddens.
  **Population (G-524):** the full command-manifest + permission set, compared before/after (not a
  name-filtered subset).
  **Capsule:** C2.

## Non-functional

- [ ] **F-16 (NFR · local/offline, `[static]`) — no network on the region path.**
  > why static: a source/dependency property.
  Sweep the spec's new files (`regionSelection.ts`, `regionStore.ts`, `regionCopy.ts`,
  `RegionSelectionSurface.tsx`, `regionMeasurement.ts`, the extended `captureTarget.ts`/`screenContext.ts`/
  `injection.ts`/`companionDispatch.ts`) for a remote client (`fetch(` to a remote origin, `net::`, `http://`,
  `https://`, a new `reqwest`/`hyper` dependency).
  **Expected:** **ZERO** remote origins/clients; the region read is the shipped on-device `xcap` monitor read.
  A doc-comment URL is not a use — state the scan strips comments.
  **FAIL if:** any new remote origin/client.
  **Capsule:** all.

- [ ] **F-17 (NFR · typed failures, LIVE) — every refusal is a typed sentence; no silent no-op, no shared copy.**
  In one session drive each refusal path: **(a)** installed-tier region (`regionUnsupported`, F-5);
  **(b)** unfocused placed app (`regionUnavailable`, F-13c); **(c)** below-minimum/out-of-frame (F-6);
  **(d)** a typed order with **no region attached** still works (F-3).
  **Expected:** (a)/(b) each render a **distinct** typed sentence (`regionUnsupportedReply` vs
  `regionUnavailableReply` — never one borrowed for the other, G-505); (c) is a visible rejection; **none**
  is a silent no-op, a blind capture or an empty pair; (d) the no-region typed order is carried out normally.
  **FAIL if:** any refusal is silent, or the two region sentences share copy, or a refusal falls through to a
  whole-app turn.
  **Capsule:** C1 (`regionCopy.ts`), C3 (`surfaceScreenUnavailable`).

- [ ] **F-18 (a11y, LIVE + unit pin) — names, announcements, and the declared pointer-only limitation.**
  Read the rendered subject row and overlay via `tauri_webview_accessibility`/`dom_snapshot`, and the key
  handling in `RegionSelectionSurface.tsx` (`RegionSelectionSurface.test.tsx`, owner: C3).
  **Expected:** the toggle's accessible name is `Point at an area` (`COMPANION_COMPOSER_REGION_LABEL`) with
  `aria-pressed` reflecting point mode; the **Clear** control's name is `Clear the selected area` (icon-only
  `LuX`, **removed** from the tree when no area — never rendered-but-disabled, G-423); the badge's name is
  `Area in <App>, 240 by 180 pixels` (the app in the name because the chip is a different node — split
  attention); every announcement routes through the **ONE** `role="status" aria-live="polite"` node, **one
  per event** (never per drag move), and a refusal is **not** gated on a prior send (`onAnnounce` is
  ungated); Escape / pointer-cancel is the overlay's **own focused keydown handler** (no new
  `document`/`window` listener — see F-22); the **rectangle builder is pointer-only** — the instruction copy
  `Drag over the part you mean. Escape cancels.` states it (never claims a key-based selection), and the typed
  order is the always-available alternative (UI/UX §6).
  **FAIL if:** any icon-only control has no accessible name, a second live region is created, a move is
  announced, the instruction claims a keyboard rectangle builder, or Escape is wired through a global listener.
  **Capsule:** C3.

- [ ] **F-19 (theme + tokens, LIVE) — the selection affordance is token-native in BOTH presets.**
  In light AND dark (the theming application): render the overlay in `selecting`, `selected` and `refused`.
  **Expected:** ZERO raw hex/`rgba(`/`hsla(` and ZERO alpha-append onto a `var()` in
  `RegionSelectionSurface.tsx` / the composer region control; the three states are distinguishable on **text
  or shape**, not colour alone, in **both** presets; the focus ring renders on the control.
  **FAIL if:** a raw colour appears, or `selecting`/`refused` collapse to the same reading in either preset.
  **Capsule:** C3.

- [ ] **F-20 (states, LIVE) — the selection state matrix is reachable; idle-no-target, too-small-armed, cancel-preserves-prior-area, and Clear behave.**
  Drive the UI/UX §5 matrix states on the shipped path: **(a)** composer open with a resolved target → subject
  row present, toggle `aria-pressed=false`, `data-region-scope="app"` (state 1); **(b)** composer open with
  **no** resolvable target → the subject row is **absent** (never a disabled toggle), chip `No app in front of
  Fredo` (state 2); **(c)** press the toggle → overlay `data-region-selection="selecting"`, toggle
  `aria-pressed=true` (state 3); **(d)** drag → live dimensions paint (state 4); **(e)** release below the
  minimum → `data-region-selection="refused"` + C-6 copy, **mode stays armed** (state 5); **(f)** valid release
  → `"selected"`, composer `data-region-scope="region"` (state 8); **(g)** with an area attached, press Escape
  **before** a new selection → the previously attached area is **untouched** (C-7 true), focus back on the
  toggle (state 13/14 semantics); **(h)** press **Clear** → the area is removed and C-5 (`Area cleared. The
  next instruction is for all of {app}.`) renders, composer back to `app`.
  **Expected:** every declared state is reached by its trigger; a classifier refusal exits the mode with
  `data-region-scope` still `app` (state 6) and a too-small refusal keeps it armed (state 5); reduced-motion
  drops fades but keeps the rect/ticks/label (state 15).
  **FAIL if:** a declared state is unreachable, idle-no-target renders a disabled toggle, too-small exits the
  mode, cancel drops a previously attached area, or Clear leaves the composer `region`.
  **Capsule:** C1 (`classifyRegionCapture`), C3 (`RegionSelectionSurface.tsx`, `CompanionComposer.region.test.tsx`).
  **Note:** state 7 (`notFrontmost`) is not user-forceable through the composer (UI/UX §11) — it is asserted at
  unit level in F-13, never here.

- [ ] **F-21 (edge · the ask, LIVE) — a region order that cannot resolve its action reuses `needs-clarification`; no second ask surface.**
  Commit a region and drive an order whose action id is **unresolvable in an app that DOES declare actions**
  (via the armed lever). Read the ticker and the surface.
  **Expected:** the ticker `data-order-state="needs-clarification"`, its row text is the ask **question**
  (`orderAskWhichActionReply`, naming the app + declared actions), the document is unchanged;
  **`data-region-scope` stays `region`** while the ask is live (D-1 — the subject survives the ask); the ask
  rides the **shipped** ticker + reply bubble — assert **exactly one** ask surface (the existing
  `fredo-order-ticker`) and **no** new testid/surface (a second ask surface is the defect).
  **FAIL if:** a second ask surface is invented, or the region path refuses instead of asking, or the ticker
  reads `Working in <App>…` while the user is asked.
  **Capsule:** C3 (region path reuses the shipped ask), cross-ref `.opencode/tests/order-classification/`
  F-C9.

- [ ] **F-22 (`[static]` + unit pin · keyboard discipline) — a focused terminal swallows the gesture; the three platform chords stay three and no document listener is added.**
  > why static: a source/chord-set property (the runtime consequence is the shipped terminal passthrough).
  Read `shared/window-system/platformChords.ts` (`PLATFORM_CHORDS`), `chordSuppression.ts`
  (`TERMINAL_ROOT_SELECTOR = '[data-fredo-terminal-root="true"]'`, precedence `terminal > modal > text-entry
  > none`), and the region overlay's key handling; run the shipped `chordSuppression` + `platformChords`
  suites.
  **Expected:** `PLATFORM_CHORDS` is **byte-unchanged and exactly three** (set equality); the region path adds
  **no** `document`/`window` keydown listener (Escape is the overlay's own focused handler); with focus inside
  `[data-fredo-terminal-root="true"]`, a platform chord is classified `terminal` and the terminal receives
  the key; the region control's activation is by its own pointer/control, not a global chord.
  **FAIL if:** a fourth chord entry, a new document listener, or a chord that fires the region gesture from a
  focused terminal.
  **Population (G-524):** the `PLATFORM_CHORDS` set (count + identities) and the set of `document`-level
  keydown registrations.
  **Capsule:** C3 (no new listener), static invariant.

- [ ] **F-23 (layout · G-253, LIVE) — the subject row is charged into the card height; the card never overlaps Fredo.**
  At the narrowest supported viewport, measure the composer card's rect against Fredo's avatar rect, the reply
  surface rect, and the command bar — in **all four subject-row × ticker combinations**, explicitly including
  the **first-open state** (app present, no area, no order) and the state with **both** a subject badge and a
  ticker row present, plus a 5-line draft.
  **Expected:** zero intersection and the declared separation; the card's height is the DERIVED
  `boxHeight = textHeight + COMPOSER_PAD*2 + (hasSubjectRow ? ORDER_TICKER_ROW_H : 0) + (hasTicker ? ORDER_TICKER_ROW_H : 0)`
  plus one 4 px gap per present extra row (`CompanionComposer.tsx:631` → `computeComposerPlacement`); a literal
  `96` (or any nominal sum) in a clearance assertion is the **defect** — read the derived value.
  **FAIL if:** any overlap in any of the four combinations (especially first-open), or the assertion pins a
  nominal sum instead of the derived `boxHeight`.
  **Edge:** long outcome sentence (clip paint, not layout); reduced motion.
  **Capsule:** C3 (`CompanionComposer.tsx` box-height + `computeComposerPlacement`); G-273 — C3's acceptance
  carries the behaviour.

---

## #3285 extension — the region control + hooks in the 3-row composer

> Spec **#3285** moves the region control into an always-present **context row** and bumps the control's
> hit area 20 → 24 px (`AC-5`). The region MODALITY (scope/rect, one-shot lifetime, refusals) is a
> NON-GOAL — only its container and measurement move. **Verification policy: live.** Ranges read at tip
> `545d0d7` (PROVISIONAL per G-549).

- [ ] **F-24 (R-3.2 / AC-5, LIVE) — the region control lives in the context row and measures 24×24.**
  Place Fredo over Wireframe (chip `for Wireframe`); read the composer layout: the context row contains
  the target chip + the region control (`[data-testid="fredo-companion-composer-region"]`) ABOVE the
  textarea row; scope a region (drag a rectangle) and read the badge + Clear sizes.
  **Expected:** the region toggle (unscoped) / badge + Clear (scoped) render in the CONTEXT row beside the
  chip, each measuring **24×24** CSS px (`offsetWidth`/`offsetHeight` ≥ 24, up from the shipped 20 px);
  the ids `…-region` / `…-region-badge` / `…-region-clear` are unchanged in meaning; the root's
  `data-region-scope` / `data-region-rect` are unchanged (scoped ⇒ `region` + rect; unscoped ⇒ `app` + rect
  ABSENT, never `null`/`0`).
  **FAIL if:** a region control renders at 20 px, leaves the context row, or a hook's meaning changes.
  **Mutation that MUST redden it:** leave the toggle/badge/Clear at 20 px → the size clause reddens;
  re-inline them into the input row → the context-row clause reddens.
  - **Edge:** the installed tier (typed refusal); the too-small drag; light + dark.
  - **Capture point:** the away-overlay composer; the region overlay for the scoped leg.
  - **Cross-ref:** `companion` F-329/F-336; `.opencode/tests/order-loop/` F-46.

- [ ] **F-25 (R-1.3/R-2.3 as amended, LIVE) — the region modality's one-shot lifetime is unchanged by the relayout.**
  Commit a region, submit one order, let it settle, then submit a second order without re-selecting; and
  separately open the composer with no region for the whole-app baseline.
  **Expected:** `region-order` F-4's contract still holds under the 3-row card — the settled turn's
  `clearPendingRegion()` ends the area's lifetime so the next order reads `app`; the scoped turn's
  `companion.injection` span carries `regionScope="region"` + a `regionRect`; the relayout did not fork the
  region store or the clear timing.
  **FAIL if:** the relayout changes the region's lifetime (e.g. a second order inherits the region), or the
  span's region fields move.
  **Mutation that MUST redden it:** clear the region at SUBMIT instead of at the lifetime end → the
  ask-answer turn reads `app` and both this row and F-4 redden.
  - **Edge:** the ask-answer turn keeps the region (F-4b); a placement change clears it (F-4c).
  - **Cross-ref:** `region-order` F-1..F-4 (the region modality, unchanged).
