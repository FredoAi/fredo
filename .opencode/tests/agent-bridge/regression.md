# Agent Bridge — Regression (the "must not change" baseline)

> **Spec #3466.** Everything here is a do-not-break baseline for the agent-bridge slice, the catalogue-aware
> turn context, the dispatcher move and the `source: 'agent'` change delivery.
>
> **Policy: live** (declared once in the plan's `## QA Expert`).
>
> **No existing durable-suite row is invalidated by this slice** — no supersession table is owed. The
> prior suites that overlap this surface are listed at the end and must be re-run on the spec tip.

## A. The `order` offer schema is untouched (the sibling half of AC2)

- [ ] **R-1 (offer schema byte-identity).** `git diff origin/main -- apps/tauri/src-tauri/src/applications/llm_server/order_offer.rs`
  is empty; `cargo test --manifest-path apps/tauri/src-tauri/Cargo.toml --locked --lib order_offer` passes
  `the_binding_names_are_exactly_the_published_ones`,
  `the_offered_schema_declares_exactly_action_and_arguments`,
  `the_offered_schema_carries_no_confirmation_shaped_property`,
  `the_description_scopes_the_skill_to_one_action_in_the_placed_application`; the property set is exactly
  `action` + `arguments`, `required` names `action`, no confirmation-shaped key exists.
  **FAIL if:** any of these pins fails or `order_offer.rs` differs from base `origin/main`.

- [ ] **R-2 (four-skill offer order and registry).** `cargo test --manifest-path apps/tauri/src-tauri/Cargo.toml --locked --lib with_order_support`
  passes `with_order_support_registers_the_four_static_skills_in_order` and
  `with_order_support_keeps_the_three_shipped_declarations_byte_identical`; the offer stays
  `open_app`, `close_app`, `doom_mode`, `order`; no Rust change in this slice (`git diff origin/main -- apps/tauri/src-tauri` empty).
  **FAIL if:** the order changes, a skill declaration drifts, or a Rust file is edited.

- [ ] **R-3 (legacy turn byte-identity).** `pnpm --filter @fredo/ui test:run src/shared/components/companion/__tests__/companionDispatch.test.ts`
  — the existing `[persona, user]` / `[grounding?, screen?, persona, user]` byte-identity controls stay green
  unchanged (`companionDispatch.test.ts:259-297,377-390`). With no `catalogue` supplied, `buildCompanionTurnMessages`
  adds NO message; `companionCatalogueContent({})` is `null`.
  **FAIL if:** an empty catalogue message appears when none was supplied, or a legacy message changes.

## B. The gate, undo, decision and fingerprint are unchanged

- [ ] **R-4 (gate arms).** `pnpm --filter @fredo/ui test:run src/shared/order/__tests__/confirmGate.test.ts src/shared/order/__tests__/orderDispatchPaths.test.ts src/shared/order/__tests__/useOrderSkillDispatch.test.tsx`
  — `read` ⇒ `granted` without store contact; `changing`/`destructive` ⇒ `needs-confirmation` with no
  execution until a confirm; `unknown` ⇒ `refused-unknown` with no dialog; cancel settles `not-started` with
  zero entries; `confirmOrder` minted only at the named `onConfirm` user boundary (source sweep green);
  `git diff origin/main -- apps/ui/src/shared/order/confirmGate.ts` empty.
  **FAIL if:** the truth table moves, a second mint site appears, or a cancel writes entries.

- [ ] **R-5 (undo).** `pnpm --filter @fredo/ui test:run src/shared/order/__tests__/orderUndo.test.ts src/shared/order/__tests__/orderUndoWireframe.test.ts`
  — exactly ONE undo record registers per performed undoable step; stale-safe undo yields `status: 'failed'`
  with the label on a moved app history; `ORDER_UNDO_DEPTH = 20`; `orderUndo.ts` diff empty.
  **FAIL if:** zero or two records register, or a superseded edit is reverted.

- [ ] **R-6 (decision / classification).** `pnpm --filter @fredo/ui test:run src/shared/order/__tests__/orderDecision.test.ts src/shared/order/__tests__/orderClassification.test.ts`
  — `resolveOrderDecision` returns the shipped `ask`/`refuse` outcomes; an unknown id is never downgraded
  to `read`; `assertOrderCoverageTotal()` stays green (no new declared order action in this slice).
  **FAIL if:** an unknown id executes as `read` or the coverage census fails.

- [ ] **R-7 (fingerprint identity).** `pnpm --filter @fredo/ui test:run src/shared/order/__tests__/orderActions.test.ts src/shared/order/__tests__/orderRun.test.ts`
  — `runFingerprint(appId, steps)` and `OrderInvocation.fingerprint` are unchanged; the `source` and
  `observeOnly` additions do not enter the fingerprint or the `runOrderIdentityArgs` args lane; the
  `ORDER_RUN_MAX_STEPS = 8` bound and `runRiskOf` (with `unknown` dominating) are unchanged.
  **FAIL if:** the fingerprint moves between sources, or a shipped identity pin changes.

- [ ] **R-8 (existing hook export surface).** `pnpm --filter @fredo/ui test:run src/shared/order/__tests__/useOrderSkillDispatch.test.tsx`
  — the dispatcher names the shipped tests import from `useOrderSkillDispatch` still resolve after the
  move into `orderDispatch.ts`; the hook remains a thin listener that routes model selections through
  `agentBridgeFor(placementAppId).act(steps)`.
  **FAIL if:** a shipped import breaks or a second dispatch path is introduced.

## C. Snapshot, screen context and installed crossing

- [ ] **R-9 (snapshot projection for unflagged apps).** The unflagged `AgentComponent` projection stays
  byte-identical `{ref, component, label, value, actions}` (keys `hidden`/`secret` ABSENT); hidden/secret
  entries are excluded from `readAppSnapshot`, `snapshot()`, `query('components')` and the screen-context
  whole-app snapshot leg. `pnpm --filter @fredo/ui test:run src/shared/app-agent/__tests__/snapshotFilter.test.ts src/shared/app-intelligibility/__tests__/screenContext.snapshot.test.ts src/shared/app-intelligibility/__tests__/screenSnapshot.test.ts`.
  **FAIL if:** an unflagged entry gains a flag key or a field changes, or a hidden/secret entry leaks.

- [ ] **R-10 (installed-tier crossing).** `pnpm --filter @fredo/ui test:run src/shared/app-agent/__tests__/installedOrder.test.ts src/shared/app-agent/__tests__/installedRunOrdering.test.ts src/shared/order/__tests__/orderInstalledCrossing.test.ts`
  — `runInstalledOrderSteps` crossing, ordering and refusal codes unchanged; no installed-only branch in
  `agentBridge.ts`.
  **FAIL if:** a crossing pin fails or the bridge adds an installed bypass.

- [ ] **R-11 (no new dependency, transport, capability or chord).** `git diff origin/main -- apps/ui/package.json pnpm-lock.yaml`
  empty; `platformChords.ts` unchanged (three chords); no new Tauri command/capability; `@ui-sdk/*` still
  imported only by `shared/app-agent/index.ts` and the SDK pin stays `0.1.0-beta.24` (`pnpm --filter @fredo/ui build`).
  **FAIL if:** any dependency, capability, command, chord or SDK import boundary changes.

## D. Prior suites to re-run on the spec tip (their surviving intent)

- `.opencode/tests/order-loop/` — the placed order loop, gate, confirmation, undo, reply copy; drives the
  same composer/reply/ticker surfaces; its `read`-unconfirmed / confirm / cancel / undo rows are the live
  control for the bridge's `act` path.
- `.opencode/tests/order-run/` — the run gate, ordered step list, run record, halt and `not-run` entries.
- `.opencode/tests/order-confirmation/` — the confirmation dialog hooks (`fredo-order-confirmation*`).
- `.opencode/tests/order-classification/` — classification model, coverage assertion, module-purity sweep.
- `.opencode/tests/order-run-model/` — the run model/identity and limit rows.
- `.opencode/tests/terminal-order/` — the terminal surface's two declared actions and its executor.
- `.opencode/tests/installed-order/` — the installed-tier declaration/crossing.
- `.opencode/tests/companion/` and `.opencode/tests/companion-teleport-binding/` — the companion turn
  path, binding/placement identity, and the `companion.injection` span consumption.
- `.opencode/tests/app-intelligibility/` — the snapshot leg, description contract and per-turn injection span.
- `.opencode/tests/wireframe/` — the Wireframe document store/history, its four declared actions and the
  pointer controls used by the undo stale-safety probe.

> **Verification-policy note:** these rows sit inside the `live` plan; static/structural pins are controls,
> never the verdict's live receipt.
