# Wireframe Order — Regression (the "must not change" baseline)

> **Spec #3467** extends Wireframe's declared order surface from 4 to 14 actions and adds the
> `wireframe.document.compose` action. Everything here is a do-not-break baseline for the surfaces
> the slice must not move. Rows are tagged `[structural]` / `[seam]` / `[live]`; the plan's
> verification policy is declared once in `.opencode/tmp/3467/triage.md` `## QA Expert`.

## Must NOT change

- [ ] **R-1 (the shipped order-safety contracts).** `ORDER_RISK_CLASSES` stays the closed
  four-member vocabulary with `unknown` a non-declarable verdict; `ORDER_RUN_MAX_STEPS = 8`;
  `ORDER_RUN_MAX_STEP_TEXT = 192`; run risk = max over steps with `unknown` dominating; run
  identity on the reserved blank action-id lane; `assertDeclarable` and
  `resolveOrderConfirmation` unchanged; `orderRun.ts`, `orderDispatch.ts`, `confirmGate.ts`,
  `actionRisk.ts`, `orderClassification.ts`, `orderActions.ts`, `useOrderSkillDispatch.ts`,
  `orderCatalogue.ts`, `agentBridge.ts` and `OrderConfirmation.tsx` are not edited by this slice.
  **FAIL if:** any of these files differs from the spec base `origin/main` (the new edit surface is
  `wireframeOrderSurface.ts`, `index.ts`, the new `wireframeComposeSpec.ts` and `docs/ARCHITECTURE.md`).

- [ ] **R-2 (the existing four declarations and executors).** `wireframe.selection.describe`,
  `wireframe.element.fill`, `wireframe.element.delete`, `wireframe.document.new` keep their id,
  label, description, args, risk, undoable and consequence byte-identical; the shipped
  `fill`/`delete` executor outcomes (missing target / non-shape / invalid token → `unchanged`) are
  unchanged. **FAIL if:** any existing declaration field or executor outcome moves.

- [ ] **R-3 (the catalogue byte budget).** The 14-action Wireframe catalogue stays within
  `ORDER_CATALOGUE_MAX_BYTES = 8192` with zero truncation and lists all 14 ids in declaration order.
  **FAIL if:** `ORDER_CATALOGUE_TRUNCATED_PREFIX` appears or a declared action is missing.

- [ ] **R-4 (the terminal surface and the installed tier are untouched).** Terminal declares its two
  actions (`terminal.run_command`, `terminal.read_output`); installed-tier declarations/crossing are
  unchanged; `WIREFRAME_ACTIONS` stays 35 rows; `wireframeOrderSurface.ts` stays reachable from
  `applications/wireframe/**` through exactly ONE importer (`WireframeEditor.tsx:73`) with one
  registration call site. **FAIL if:** the terminal surface or installed tier moves, a new
  `WIREFRAME_ACTIONS` row appears, or a second importer/call site appears.

- [ ] **R-5 (the one-histories and stale-safe undo).** Every mutation commits exactly ONE history
  entry through `wireframeDocumentStore` / `applyDocumentPatch`; no second history, no
  re-implemented inverse; a value-equal no-op commits nothing; a later user edit makes the order's
  undo closure return `false` and leaves the user's state standing. **FAIL if:** two entries commit,
  an inverse is re-implemented, or a stale undo reverts a user edit.

- [ ] **R-6 (the unknown/refusal path).** An undeclared action id never executes: no dialog, no
  executor call, no document change; the shipped ask-or-refuse path is unchanged (one-step unknown
  in a declaring app asks; multi-step unknown settles `refused-unknown`; ungrounded/no-surface
  refuses). **FAIL if:** an undeclared id executes or asks while mutating.

- [ ] **R-7 (the single reply source and no new surface).** `shared/order/orderReply.ts` remains the
  only order copy source; the shipped single-step read reply stays `Done - Describe selection in
  Wireframe`; no new rendered control/testid is added (no component is edited); no Rust, dependency,
  capability, platform chord or persisted settings key is added. **FAIL if:** a second copy source or
  new rendered surface appears, or a dependency/capability/chord moves.

- [ ] **R-8 (the durable-suite population re-cuts).** The QA-owned durable rows that pinned the old
  4-action Wireframe population are re-cut in place, old → new, with history preserved:
  `agent-bridge/` (`functional.md` contract/edge/count rows + `regression.md` + `exploratory.md`),
  `order-classification/` (population table, F-C1/F-C2/F-C16/F-C17/F-C21, pass/fail criterion 4,
  `regression.md` R-C1), `terminal-order/` (`functional.md` F-2/F-47, `regression.md` R-1),
  `installed-order/` (`regression.md` R-O1/R-O2, `functional.md` population/F-7/F-12,
  `smoke.md` S-3), `order-loop/regression.md` E-3, `region-order/functional.md` F-11. The `= 8`
  bound rows stay TRUE. **FAIL if:** a row still pins 4/6/8/4-of-4, or a re-cut loosened an exact
  set instead of moving the exact population.

## Overlapping prior-feature suites (run alongside)

- `.opencode/tests/order-loop/` — the placed order loop (gate, confirmation, undo, reply copy).
- `.opencode/tests/order-run/` — the run model, ordered step list, halt and `not-run` entries.
- `.opencode/tests/order-confirmation/` — the confirmation dialog hooks (`fredo-order-confirmation*`).
- `.opencode/tests/order-classification/` — classification model, coverage assertion, module-purity sweep.
- `.opencode/tests/agent-bridge/` — the bridge facade, catalogue-aware context, observe-only.
- `.opencode/tests/terminal-order/` and `.opencode/tests/installed-order/` — the two sibling order surfaces.
- `.opencode/tests/wireframe/` — document store/history, canvas, pointer strip.
- `.opencode/tests/companion/` + `.opencode/tests/companion-teleport-binding/` — teleport/binding and the
  `companion.injection` span.

## Execution — round 1 (2026-12-16, served tip f6c3c2c5, env spec3467)

- **R-1 PASS.** `git diff --name-only origin/main...HEAD` lists no no-edit file (`orderRun.ts`,
  `orderDispatch.ts`, `confirmGate.ts`, `actionRisk.ts`, `orderClassification.ts`,
  `orderActions.ts`, `useOrderSkillDispatch.ts`, `orderCatalogue.ts`, `agentBridge.ts`,
  `OrderConfirmation.tsx`); the pins over them are green in the full UI run.
- **R-2 PASS.** `wireframeOrderSurface.test.ts`/`orderCatalogue.test.ts` green; the four existing
  declarations' fields and the fill/delete `unchanged` outcomes are unchanged.
- **R-3 PASS.** `orderCatalogue.test.ts` printed `[catalogue bytes #3467] wireframe=4936 max=8192`
  with 14 ids and no truncation marker.
- **R-4 PASS.** `terminalOrderSurface.test.ts` 16 declared/16 classified (both mounts) with the
  terminal's two actions; the installed census tests green; the `WIREFRAME_ACTIONS` 35-row pin and
  the ONE-importer/ONE-call-site scan are green/verified (`WireframeEditor.tsx:30,73`).
- **R-5 PASS.** Live F-9/F-13/F-17: every action committed exactly one history entry (duplicate,
  lock, reorder, group create/ungroup, page preset, compose — history +1 each), and the stale-safe
  undo refused after a later user edit while the user's state stood.
- **R-6 PASS.** Live F-24: undeclared ids never executed, no dialog, no document change; the shipped
  ask (one step in a declaring app) / `refused-unknown` (multi-step + no-surface target) arms held.
- **R-7 PASS.** No component, reply source, Rust, dependency, capability, chord or settings key is in
  the diff; the reply text remains the shipped `orderReply.ts` sentence (F-12 read reply).
- **R-8 PASS.** The durable 4-action rows were re-cut in place (`agent-bridge/functional.md:45`
  now names the 14-action surface; `order-classification/functional.md:82` and
  `terminal-order/regression.md:17`/`installed-order/regression.md:45` carry the old→new re-cut
  notes). Historical PASS records that quote a prior round's `orderActionCount=4` are preserved as
  history (G-136), not current pins; no current expected row pins 4/6/8/4-of-4.
