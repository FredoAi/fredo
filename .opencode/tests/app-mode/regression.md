# App Mode — Regression (the "must not change" baseline)

> **Spec #3508 — Part 1 (built-in leg).** Everything here is a do-not-break baseline for the
> app-mode seam, the bound-turn composition, the binding-leg dispatch, the four additive
> `companion.injection` span fields and the docs edits.
>
> **Policy: live** (declared once in the plan's `## QA Expert`).
>
> **No existing durable-suite row is invalidated by this slice** — no supersession table is owed.
> The prior suites that overlap this surface are listed at the end and must be re-run on the spec
> tip. The third-party leg (#3572) is out of this plan — nothing here binds it.

## A. The turn composition and the bridge facade are untouched when no app mode is supplied

- [x] **R-1 (legacy turn byte-identity).** `pnpm --filter @fredo/ui test:run
  src/shared/components/companion/__tests__/companionDispatch.test.ts` — the existing
  `[persona, user]` / `[grounding?, screen?, persona, user]` / `[grounding?, screen?, catalogue?,
  persona, user]` byte-identity controls stay green unchanged; with no `appMode` supplied,
  `buildCompanionTurnMessages` adds NO message; `companionAppModeContent({})` is `null`.
  **FAIL if:** an empty app-mode message appears when none was supplied, or a legacy message changes.

- [x] **R-2 (`snapshot()` and the four query kinds).** `pnpm --filter @fredo/ui test:run
  src/shared/app-agent/__tests__/agentBridge.test.ts src/shared/app-agent/__tests__/snapshotFilter.test.ts`
  — the `agent-bridge` F-1…F-6 pins stay green: `snapshot()` is exactly `{ appId, components,
  catalogue, observeOnly }` with NO `appMode` member; `catalogue`, `components`, `grounding` and
  `act-allowed` are byte-unchanged; a blank appId answers `{ ok: false, reason: 'not-bound' }` for
  every kind including `app-mode`; hidden/secret component exclusion unchanged.
  **FAIL if:** `snapshot()` gains an `appMode` key, a query arm changes, or the blank-id check is
  missing for the new kind.

- [x] **R-3 (purity of `companionDispatch.ts`).** Read the imports of
  `apps/ui/src/shared/components/companion/companionDispatch.ts`: `AppModeTurnData` is imported
  TYPE-only; no value import of `apps/ui/src/shared/app-agent/appMode.ts`; no React / DOM / IPC /
  registry value read. **FAIL if:** a value import of the app-mode registry (or any React/DOM/IPC
  module) appears.

- [x] **R-4 (home, unbound, mention and geometry turns).** `pnpm --filter @fredo/ui test:run
  src/shared/components/companion/__tests__/CompanionEntity.dispatch.test.tsx` — the ungrounded,
  mention and geometry paths stay green and carry no `appMode` option; the home-seat ask path
  (`askActiveCompanion`) passes no options; the built message lists stay legacy.
  **FAIL if:** a non-binding turn gains an `appMode` option or an app-mode message.

- [x] **R-5 (built-in apps with no app-mode data and the screen/description slots).**
  `pnpm --filter @fredo/ui test:run src/shared/order/__tests__/orderCatalogue.test.ts
  src/shared/app-intelligibility/__tests__/screenSnapshot.test.ts
  src/shared/app-intelligibility/__tests__/screenContext.snapshot.test.ts` — the catalogue message,
  its markers and the `RULE:` line are unchanged; the screen-context and snapshot projections are
  unchanged. **FAIL if:** any of these pins fails or a turn over an app with no app-mode registration
  gains a message.

## B. The order safety gate, risk vocabulary and offer schema are untouched

- [x] **R-6 (gate, decision, undo, fingerprint, classification).** `pnpm --filter @fredo/ui test:run
  src/shared/order/__tests__/confirmGate.test.ts src/shared/order/__tests__/orderDispatchPaths.test.ts
  src/shared/order/__tests__/useOrderSkillDispatch.test.tsx src/shared/order/__tests__/orderDecision.test.ts
  src/shared/order/__tests__/orderClassification.test.ts src/shared/order/__tests__/orderRun.test.ts
  src/shared/order/__tests__/orderActions.test.ts src/shared/order/__tests__/orderUndo.test.ts
  src/shared/order/__tests__/orderUndoWireframe.test.ts` — `read` ⇒ `granted` unconfirmed;
  `changing` / `destructive` ⇒ `needs-confirmation`; `unknown` ⇒ `refused-unknown` with no dialog;
  cancel settles `not-started`; exactly one undo record per performed undoable step; the fingerprint
  identity is unchanged; `assertOrderCoverageTotal()` is green with the shipped census (Wireframe 14
  plus terminal 2 = 16 action ids). **FAIL if:** any truth-table arm, the census, or a fingerprint
  pin moves.

- [x] **R-7 (order modules and offer schema diff).** `git diff origin/main --
  apps/ui/src/shared/order apps/tauri/src-tauri/src/applications/llm_server/order_offer.rs
  apps/tauri/src-tauri/src/applications/llm_server/skills.rs
  apps/tauri/src-tauri/src/applications/llm_server/order_lever.rs` is empty;
  `cargo test --manifest-path apps/tauri/src-tauri/Cargo.toml --locked --lib order_offer` and
  `--lib with_order_support` pass (offer schema exactly `action` plus `arguments`, no
  confirmation-shaped property, four-skill order unchanged). **FAIL if:** the diff is non-empty or a
  named pin fails.

## C. No new host surface; the installed tier is unchanged

- [x] **R-8 (the only Rust change is the span mirror).** `git diff --name-only origin/main --
  apps/tauri/src-tauri` names exactly
  `apps/tauri/src-tauri/src/applications/llm_server/injection.rs`; no new Tauri command in
  `lib.rs`, no change to `runtime/command_manifest.rs` or `runtime/capability_guard.rs`.
  **FAIL if:** a second Rust path appears or a command/capability is added.

- [x] **R-9 (installed tier byte-identical).** `git diff origin/main --
  apps/tauri/src-tauri/src/applications/installed_apps apps/tauri/src-tauri/capabilities
  apps/tauri/src-tauri/src/runtime apps/tauri/src-tauri/src/lib.rs
  apps/ui/src/shared/app-agent/index.ts docs/authoring-applications.md` is empty;
  `INSTALLED_APP_CSP` (`applications/installed_apps/scheme.rs`) is unchanged;
  `capabilities/installed-app-commands.json` is byte-identical (ordered eight-entry set including
  `core:event:allow-emit`); the manifest schema (`manifestVersion` 4) is unchanged;
  `installedOrder.test.ts`, `installedRunOrdering.test.ts`, `orderInstalledCrossing.test.ts` and
  `cargo test --manifest-path apps/tauri/src-tauri/Cargo.toml --locked --lib capability_guard` stay
  green. **FAIL if:** any diff line appears in the named scope or an installed-tier pin fails.

- [x] **R-10 (no new dependency, transport, chord, or SDK importer).** `git diff origin/main --
  apps/ui/package.json pnpm-lock.yaml` is empty; `platformChords.ts` is unchanged (exactly three
  chords); `pnpm --filter @fredo/ui build` exits 0 and `sdk-pin-guard` reports one importer of
  `@ui-sdk/*` (`shared/app-agent/index.ts`). **FAIL if:** a dependency, transport, chord or SDK
  importer changes.

- [x] **R-11 (no persistence).** Read `apps/ui/src/shared/app-agent/appMode.ts`: no `localStorage`,
  no settings key, no backend/IPC write; the registry is module-scoped per webview; the turn option
  is per-turn and carried only across a FIFO wait (`QueuedCompanionSend`). A webview reload drops
  the registry and the `WireframeEditor` mount effect re-registers it (re-run F-1 after a reload as
  the live control). **FAIL if:** any storage or persistence call appears, or a reload keeps the old
  registry alive.

- [x] **R-12 (documented contracts kept).** Read `docs/ARCHITECTURE.md` (App intelligibility) and
  `docs/SECURITY.md` (Companion orders): the pre-existing documented contracts (grounding,
  description, screen-context pair, catalogue turn context, the order gate/risk vocabulary) are
  still present and not contradicted; `docs/authoring-applications.md` is unchanged.
  **FAIL if:** an existing documented contract sentence is removed or contradicted, or
  `docs/authoring-applications.md` differs.

## D. Prior suites to re-run on the spec tip (their surviving intent)

- `.opencode/tests/agent-bridge/` — the bridge facade, `snapshot()`, the catalogue turn context, the
  order gate reuse, `source: 'agent'` change delivery and honest refusal. **Stale-hook note (G-299):**
  its live rows F-12/F-21 name the composer target chip `fredo-companion-composer-target` and badge
  `fredo-companion-composer-bound`, which #3465 retired; read the bound app via
  `companion_binding_get` and the `companion.injection` span instead (recorded, not silently
  substituted).
- `.opencode/tests/companion-teleport-binding/` — the teleport/binding identity, the #3465 re-cut
  (no composer context row; `companion_binding_get` + `companion.injection` `boundHostingId` as the
  binding observables), the bound and unbound turn paths.
- `.opencode/tests/app-intelligibility/` — the snapshot leg, the description contract and the
  per-turn `companion.injection` span (its fallback census reads the same span).
- `.opencode/tests/companion/` — the companion turn path, the `llm-skill-call` channel and the
  composer/reply surfaces.
- `.opencode/tests/order-loop/`, `.opencode/tests/order-confirmation/`,
  `.opencode/tests/order-classification/`, `.opencode/tests/order-run/`,
  `.opencode/tests/order-run-model/`, `.opencode/tests/terminal-order/` — the placed order loop,
  confirmation dialog hooks, classification sweep/census, run model and the terminal surface.
- `.opencode/tests/installed-order/` and `.opencode/tests/installed-apps-*` — the installed-tier
  declaration/crossing and the installed-app hosting model.
- `.opencode/tests/wireframe/` and `.opencode/tests/wireframe-order/` — the Wireframe document
  store/history, the pointer controls and the 14 declared order actions the app-mode turn sits
  beside.

> **Verification-policy note:** these rows sit inside the `live` plan; static/structural pins are
> controls, never the verdict's live receipt.

---

## Tester run — round 1 (2026-12-21, tested commit fad8aee, env 3508)

All 12 regression rows PASS on the served spec tip (`fad8aeecbc1bd13cb948faafd40909a9130852d8`).

| Row | Result | Evidence |
|---|---|---|
| R-1 | PASS | `companionDispatch.test.ts` 91 tests — legacy `[persona, user]` / `[grounding?, screen?, persona, user]` / `[grounding?, screen?, catalogue?, persona, user]` byte-identity controls green; `companionAppModeContent({})` null; no app-mode message when absent. |
| R-2 | PASS | `agentBridge.test.ts` 21 + `snapshotFilter.test.ts` 5 — `snapshot()` exactly `{appId, components, catalogue, observeOnly}` (no `appMode`); four existing query arms byte-unchanged; blank appId `not-bound` for every kind incl. `app-mode`; hidden/secret exclusion unchanged. |
| R-3 | PASS | `companionDispatch.ts` imports `AppModeTurnData` type-only from `../../app-agent/appMode` (pin Q-15 in `companionDispatch.test.ts`); no value import, no registry symbol, no React/DOM/IPC. |
| R-4 | PASS | `CompanionEntity.dispatch.test.tsx` 42 tests — ungrounded, mention, geometry paths green and carry no `appMode`; home-seat ask passes no options; legacy message lists. |
| R-5 | PASS | `orderCatalogue.test.ts` 19, `screenSnapshot.test.ts` 12, `screenContext.snapshot.test.ts` 4 — catalogue message, markers, `RULE:` line, snapshot projections unchanged. |
| R-6 | PASS | Order suites 12 files / 259 tests: `confirmGate` 34 (`confirmOrder call sites: 1 over 397 scanned`), `orderDispatchPaths` 8, `useOrderSkillDispatch` 51, `orderDecision` 16, `orderClassification` 32 (census `apps=wireframe,terminal declared=16 classified=16 unclassified=0 orphans=0`), `orderRun` 47, `orderActions` 15, `orderUndo` 15, `orderUndoWireframe` 6. |
| R-7 | PASS | `git diff origin/main -- apps/ui/src/shared/order …/order_offer.rs …/skills.rs …/order_lever.rs` empty; `--lib order_offer` 4 passed; `--lib with_order_support` 2 passed. |
| R-8 | PASS | `git diff --name-only origin/main -- apps/tauri/src-tauri` → exactly `apps/tauri/src-tauri/src/applications/llm_server/injection.rs`; no change in `lib.rs` / `runtime/` (preservation diff empty). |
| R-9 | PASS | Installed-tier + preservation diff empty (installed_apps, capabilities, runtime, lib.rs, app-agent/index.ts, authoring-applications.md); `installedOrder.test.ts` 10, `installedRunOrdering.test.ts` 16, `orderInstalledCrossing.test.ts` 9 passed; `--lib capability_guard` 23 passed. |
| R-10 | PASS | `apps/ui/package.json` + `pnpm-lock.yaml` diff empty; `platformChords.ts` unchanged; `pnpm --filter @fredo/ui build` exit 0, `sdk-pin-guard: 1 importer(s) of @ui-sdk/*`. |
| R-11 | PASS | `appMode.ts` read: module-scoped `Map`, no `localStorage`/settings/IPC/persistence (import pin Q-12); the registry is dropped with the webview and the `WireframeEditor` mount effect re-registers it — the lever-armed boot 2 (fresh app process, fresh `app-wireframe` window) produced a bound turn span `a86647a4-…` with `appModePromptBytes=363`, `appModeContextBytes=345` (F-1 re-run after the fresh mount). |
| R-12 | PASS | `docs/ARCHITECTURE.md` App intelligibility + `docs/SECURITY.md` Companion orders read: pre-existing contracts (grounding, description, screen-context pair, catalogue turn context, order gate/risk vocabulary) remain present and uncontradicted; `docs/authoring-applications.md` unchanged (preservation diff empty). |

*Authored by Tester (round 1)*
