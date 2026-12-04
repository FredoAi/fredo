# App Intelligibility — Regression

> The **must-not-change** baseline for the app-intelligibility work (#3244). Every regression invariant
> is drawn from the plan's non-goals and the Architect's Domain Model. Run this suite on every testing
> phase whose Domain Model overlaps the companion turn assembly, the app registry, or the installed-app
> install matrix.

## Companion turn assembly

- [ ] **R-1.** Without a grounding context, `buildCompanionTurnMessages(text, persona)` returns the
      **byte-identical legacy `[persona, user]` pair** — the description+pair injection must NOT alter
      the no-context turn (`apps/ui/src/shared/components/companion/companionDispatch.ts`; pin
      `companionDispatch.test.ts`).
- [ ] **R-2.** The existing `registerCompanionGrounding(appId, provider)` seam
      (`apps/ui/src/shared/companion/grounding.ts`) keeps its contracts: last registration wins, the
      disposer is idempotent, `readCompanionGrounding` returns a **fresh** payload or `null`, and the
      **16384-byte** `COMPANION_CAPABILITY_LIMITS.maxContextBytes` guard is unchanged.
- [ ] **R-3.** A turn with NO context still emits NO grounding `system` message — exactly one
      grounding message is prepended when context exists, never two, never zero.

## Application registry

- [ ] **R-4.** `registerApplication()` stays a plain push with the #2826 double-registration contract;
      `dedupeByApplicationId` is unchanged (first-wins, keyed by `id`).
- [ ] **R-5.** The retained application set is still exactly the eight ids with their current `showable`
      flags (`retainedApplicationSet.test.ts`) — adding `description` must NOT add/remove/rename an app
      or flip a `showable` flag.

## Installed-app install matrix

- [ ] **R-6.** The 22 frozen refusal codes and the install/integrity decision matrix are unchanged
      (`.opencode/tests/installable-apps/`): no package that installs today may start refusing, and no
      refusal code may be re-pointed. The no-description failure must **NOT** add a 23rd install-refusal
      code — it is a **companion reply outcome** (UI/UX constraint), a separately-versioned vocabulary.
- [ ] **R-7.** The installed window stays **unreachable** by `tauri_webview_*` (isolation is the
      property under test): `execute_js`/`dom_snapshot`/`find_element`/`screenshot` still time out
      against an `installed-*` windowId, and the capability fixtures' self-driving mirror is unchanged.

## Neighbouring suites (run, do not duplicate)

- [ ] **R-8.** `.opencode/tests/companion-vision/functional.md` — the screenshot leg's media placement +
      visual-budget behaviour must be unaffected by the new per-turn injection.
- [ ] **R-9.** `.opencode/tests/companion-embedded-engine/` — the settled engine surfaces (F-8 vision,
      F-9 audio, F-16 settle, F-22 non-functional) stay green.

## #3289 — the committed interface + the conformance check (must not change)

> The **must-not-change** baseline for the app-author interface + conformance check (#3289, Landing A).
> These invariants are the plan's non-goals; a change to any of them is a FAIL.

- [ ] **R-10.** `registerApplication()` stays a plain push onto the module-scoped registry with the #2826
      double-registration contract, and `dedupeByApplicationId` stays **first-wins, keyed by `id`**
      (`apps/ui/src/applications/applicationRegistry.ts:22`, `:81-90`). The new snapshot surface must NOT
      change the enumeration's identity.
- [ ] **R-11.** The retained application set is still exactly the **eight** ids with their current
      `showable` flags (`retainedApplicationSet.test.ts:22-31`, `:48-52`; `theming`/`dev-mode` hidden) — the
      conformance check and the seam must NOT add, remove, rename or re-flag a registered app.
- [ ] **R-12.** The installed tier's ACL surface is **unchanged**: no new command, no new capability, no
      `core:*` for `installed-*` (`installed-app-commands.json:6-7`). The reading path must not widen it.
- [ ] **R-13.** The seam re-implements **no** SDK behaviour and **no** styling — a second framework behind
      the adapter is a FAIL of AC4, not an implementation detail.
- [ ] **R-14.** `description` stays the source of "what this app is for" (`resolveAppDescription`); the
      snapshot interface does NOT replace the description path.
- [ ] **R-15.** The DOM→outline leg and the screenshot leg are **unchanged** here — the DOM→outline
      deprecation is #3290's (out of scope), and `captureTargetRegion` stays. This slice retires/renames
      nothing (no G-554 sweep is owed unless implementation retires a value).

## Neighbouring suites (run, do not duplicate) — #3289

- [ ] **R-16.** `.opencode/tests/app-intelligibility/functional.md` F-1 … F-9 (the #3244 description +
      per-turn pair) stay green — the new snapshot interface is additive to the description path.
- [ ] **R-17.** `.opencode/tests/installable-apps/` — the installed-app install matrix and its frozen
      refusal codes stay unchanged (the snapshot path adds no install refusal code).

## #3345 — Landing B (must not change)

> The **must-not-change** baseline for the live snapshot + cross-webview read (#3345). These are the
> plan's non-goals; a change to any of them is a FAIL. Landing A's `apps`/`AppReport` slice must stay
> GREEN (G-514).

- [ ] **R-18.** Landing A's `ConformanceReport.apps` / `AppReport` (the main-webview per-application
      slice) is **UNCHANGED**: `buildConformanceReport` still produces `apps` with the same
      `{appId, status, reason, snapshotObtained, componentCount}` shape and the same verdicts
      (`conformance.ts`, `conformance.test.ts`); `hostings` is **ADDED**, not a replacement. The
      Landing A assertions (`R-1`…`R-14` in that file) stay green.
- [ ] **R-19.** The `AgentComponent` / `AppSnapshot` SHAPE is **unchanged** (exact field set,
      `apps/ui/src/shared/app-agent/index.ts:66-85`) and the `@ui-sdk/*` pin
      (`SDK_VERSION`, `sdk-pin-guard.mjs`) is untouched.
- [ ] **R-20.** `MY_WINDOW` (`CompanionEntity.tsx:218`, `CompanionContext.tsx:125`) is **byte-identical**:
      Landing B adds a NEW identity (`readHostingWebviewId`) and does NOT migrate teport/presence —
      the `toWindow === MY_WINDOW` membership (`FredoCompanion.tsx:115`) is a preservation invariant
      (the migration is #3293).
- [ ] **R-21.** The installed tier's ACL surface is **unchanged**: no new command, no new capability,
      no `core:*` for `installed-*` (`installed-app-commands.json:6-7`); `INSTALLED_APP_CSP`
      (`scheme.rs:79`) is byte-identical; `default.json`'s grant set is unchanged.
- [ ] **R-22.** The read path carries **NO per-app enablement branch** (`censusPerAppBranches` stays
      empty, `conformance.ts:246-250`) and the declared `EXEMPT_SURFACES` set is unchanged — the
      cross-webview gather adds no `if (appId === …)` branch.
- [ ] **R-23.** `.opencode/tests/app-intelligibility/functional.md` F-1 … F-21 (the #3244 description +
      per-turn pair AND the #3289 conformance check) stay green — Landing B is additive.

## Neighbouring suites (run, do not duplicate) — #3345

- [ ] **R-24.** `.opencode/tests/installable-apps/` — the install matrix and frozen refusal codes stay
      unchanged (ST-4's beacon/route change adds no install refusal code).
