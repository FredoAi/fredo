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
- [ ] **R-5.** The retained application set is exactly the **seven** ids with their current `showable`
      flags (`retainedApplicationSet.test.ts`; the `setup` id is retired by #3468) — adding
      `description` must NOT add/remove/rename an app or flip a `showable` flag beyond that
      retirement.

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
- [ ] **R-11.** The retained application set is exactly the **seven** ids with their current
      `showable` flags (`retainedApplicationSet.test.ts:22-31`, `:48-52`; `theming`/`dev-mode` hidden;
      the retired `setup` id is dropped by #3468) — the conformance check and the seam must NOT add,
      remove, rename or re-flag a registered app beyond that retirement.
- [ ] **R-12.** The installed tier's ACL surface is **unchanged**: no new command, no new capability, no
      `core:*` for `installed-*` (`installed-app-commands.json:6-7`). The reading path must not widen it.
- [ ] **R-13.** The seam re-implements **no** SDK behaviour and **no** styling — a second framework behind
      the adapter is a FAIL of AC4, not an implementation detail.
- [ ] **R-14.** `description` stays the source of "what this app is for" (`resolveAppDescription`); the
      snapshot interface does NOT replace the description path.
- [ ] **R-15 (RE-CUT by #3290 — superseded).** The DOM→outline leg is no longer a *whole-app-turn* invariant: spec
      #3290 replaces the WHOLE-APP turn's structured leg with the app's own component snapshot and RETIRES the
      installed-tier outline **READ PAIR** (`installedOutline.ts`, the `fredo:installed-outline:{request,reply}`
      event pair, `request_outline`, `install_outline_request_listener`, `report_statement` +
      `__FREDO_REPORT_OUTLINE__` in `bootstrap.js`, and the `BeaconPayloadKind::Outline` arm). What survives,
      and what this row now protects: (a) the screenshot leg alone — `captureTargetRegion`
      (`captureTarget.ts:90`) stays and is still the ONE capture seam; (b) the SHARED DOM projector
      (`outline_projector.js` + `__FREDO_SIMPLIFY_DOM__` + the TS projector body + `ScreenOutlineNode.bbox`)
      which is **RETAINED**, because `agent_seam.js:139` consumes it and `AgentComponent` carries no
      geometry — so its lockstep pin `the_installed_carrier_and_the_main_webview_projector_agree` stays
      GREEN AND UNMODIFIED; and (c) the region modality's structured leg, which also stays the DOM
      projection this round (again for want of geometry on the snapshot).
      **Governed now by** `.opencode/tests/app-intelligibility/functional.md` F-31 … F-49 (the #3290 section)
      and `regression.md` R-25 … R-33. **FAIL if:** the screenshot seam is re-routed, cached, or
      re-implemented; the shared projector or its lockstep pin is deleted (that reddens
      `the_installed_carrier_and_the_main_webview_projector_agree` and orphans the installed producer);
      or a later row treats the retired outline READ PAIR as a retained invariant.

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
- [ ] **R-20 (INVERTED by #3293 — the preservation clause is superseded, recorded).** The two-value
      `'terminal' | 'main'` derivation is **ABSENT** from `apps/ui/src`, and the companion membership
      reads `readHostingWebviewId()` (`FredoCompanion.tsx:115`). *Superseded history:* this row used to
      assert the derivation was **byte-identical** and that "the migration is #3293" — #3293 **is**
      that migration, so the clause is inverted over the required property (G-526) rather than deleted.
      The absence pin lives in `windowIdentity.test.ts`; the required-property legs are
      `.opencode/tests/companion-teleport-binding/` F-2 (the source scan) and F-3 (the claim).
      **Non-vacuity close:** the same scan must match a PLANTED occurrence, so a scan that reads zero
      because it looked nowhere is a FAILED instrument. **FAIL if:** the derivation reappears anywhere
      in `apps/ui/src`, or the membership is re-pointed back onto it.
- [ ] **R-21 (RE-CUT by Spec #3502; RE-CUT by Spec #3563).** The **installed tier**'s ACL surface is
      the ordered 8-entry named companion-host capability set (`installed-app-commands.json` —
      `windows: ["installed-*"]`, no `webviews`, no `remote`, `core:event:allow-listen`,
      `core:event:allow-unlisten`, `core:event:allow-emit`, `allow-companion-binding-get`,
      `allow-companion-binding-teleport`, `allow-installed-apps-list`, `allow-llm-chat-with-status`,
      `allow-installed-app-invoke`; every `core:*` entry inside the 3-entry `core:event` allowlist) — no
      new command beyond that set; `INSTALLED_APP_CSP` (`scheme.rs:79`) is byte-identical;
      `default.json`'s grant set is unchanged. **The clause's subject is the INSTALLED tier: a
      capability that targets a NON-installed label is not an installed-tier widening.** Spec #3563
      retired the #3383 third window class — there are exactly two window classes now, the built-in
      class (`main`/`terminal`/`doom`/`app-*`) and the installed tier — and the capability directory
      holds exactly four auto-loaded files; the installed tier's reach is the ordered 8-entry named
      companion-host set (Spec #3502 re-cut). **FAIL if:** the installed tier gains a command or a
      permission outside the ordered named set, a `core:*` outside the 3-entry `core:event` allowlist,
      or a `webviews`/`remote` entry; `INSTALLED_APP_CSP` changes; `default.json`'s grant set changes;
      a capability file beyond the four appears; or ANY capability matches an `installed-*` label
      other than `installed-app-commands.json`.
- [ ] **R-22.** The read path carries **NO per-app enablement branch** (`censusPerAppBranches` stays
      empty, `conformance.ts:246-250`) and the declared `EXEMPT_SURFACES` set is unchanged — the
      cross-webview gather adds no `if (appId === …)` branch.
- [ ] **R-23.** `.opencode/tests/app-intelligibility/functional.md` F-1 … F-21 (the #3244 description +
      per-turn pair AND the #3289 conformance check) stay green — Landing B is additive.

## Neighbouring suites (run, do not duplicate) — #3345

- [ ] **R-24.** `.opencode/tests/installable-apps/` — the install matrix and frozen refusal codes stay
      unchanged (ST-4's beacon/route change adds no install refusal code).

## #3290 — the structured leg, the receipt and the retirement (must not change)

> The **must-not-change** baseline for #3290. These are the plan's preservation invariants (its REQ-1..7
> `Preservation (G-514)` clauses). A change to any of them is a FAIL even when every functional row in the
> `## #3290` section of `functional.md` is green.
>
> **SCOPE SPLIT 2026-12-07 (A/B, D-3290-4/D-3290-9):** every row here is **#3290's** — a preservation
> invariant is checked on whichever tree is under test, and this issue changes none of them. The rows that
> assert something this issue does NOT ship (the ACL enumerating check, the absence check) live in
> `functional.md` as F-43/F-40 and are marked **#3350 ONLY** there. Do not delete any row from either file:
> #3350 is measured against the same durable set.

- [ ] **R-25.** The **screenshot leg** is unchanged and still required: `captureTargetRegion`
      (`captureTarget.ts:90`) keeps its signature and is still the ONE capture seam; its freshness rule
      (rect resolved and screen captured on EVERY call, nothing cached) holds; no image data crosses the
      read transport. **FAIL if:** the capture is memoized, re-routed through a snapshot read channel, or
      re-implemented.
- [ ] **R-26.** The **description leg** is unchanged: `resolveAppDescription` (`description.ts:119`) still
      returns the declared description for both tiers and still returns the typed `noDescription` for a
      blank or absent one; removing the converter must not turn it into a constant, a snapshot-harvested
      label, or an optional extra. **FAIL if:** a component label can satisfy the description, or the
      installed absent-key rule changes.
- [ ] **R-27.** The **shared DOM projector is RETAINED** (this is the narrowing D-3290-5/6 decided, and it
      is a preservation row rather than a deletion row for exactly that reason): `outline_projector.js`,
      `__FREDO_SIMPLIFY_DOM__`, the TS projector body (`simplifyDom` / `projectOutlineInRegion`) and the
      `SCREEN_OUTLINE_MAX_*` caps all survive, and the lockstep pin
      `the_installed_carrier_and_the_main_webview_projector_agree` stays **GREEN AND UNMODIFIED** — it is
      the assertion that reddens a future round deleting the projector without re-sourcing
      `agent_seam.js:139`. **FAIL if:** any of those symbols is deleted, or the lockstep pin is edited,
      weakened or removed.
- [ ] **R-28 (RE-CUT by Spec #3502).** The **installed tier's ACL surface is the ordered 8-entry named
      companion-host capability set**: one capability (`installed-app-commands.json`), the ordered named
      permission set (`core:event:allow-listen`, `core:event:allow-unlisten`, `core:event:allow-emit`,
      `allow-companion-binding-get`, `allow-companion-binding-teleport`, `allow-installed-apps-list`,
      `allow-llm-chat-with-status`, `allow-installed-app-invoke`; every `core:*` entry inside the 3-entry
      `core:event` allowlist; no `webviews`, no `remote`), `INSTALLED_APP_CSP` (`scheme.rs:79`)
      byte-identical. **FAIL if:** the read transport adds a command, a capability, a permission outside
      the ordered named set, a `core:*` outside the 3-entry event allowlist or a CSP relaxation. **#3290
      keeps this row GREEN (it adds no transport, so nothing can widen); the ENUMERATING ACL/CSP CHECK
      that would catch a widening is #3350's (its QA row Q-12 / durable F-43).**
- [ ] **R-29.** The **receipt's preserved field set is byte-identical** in name, type and required-ness:
      `appId`, `taught`, `perAppEntries`, `descriptionBytes`, `screenshotBytes`, `screenshotDigest`,
      `placementId`, `orderActionCount`, `orderSurfaceDigest`, `regionScope`, `regionRect` (ABSENT key for
      a whole-app turn, never `null`/`0`), `orderSurfaceScope`. **No `serde(default)` on any new field.**
      **FAIL if:** a preserved field is renamed, defaulted, made optional, or its absent-key discipline
      changes.
- [ ] **R-30.** The **one composition point** holds: `buildTurnScreenContext(appId, region?)` keeps its
      signature, no dispatch site learns a second call, and no dispatch site grows a second fitter.
      **FAIL if:** an argument is added, a parallel builder appears, or a call site composes the pair
      itself.
- [ ] **R-31.** **No per-app enablement** on the read path: the snapshot read takes no `if (appId === …)`
      branch and consults no per-app table (`censusPerAppBranches` stays empty, `conformance.ts:246-250`);
      the declared `EXEMPT_SURFACES` set stays `{ Doom, terminal, launcher }` and is never inferred from
      the registry. **FAIL if:** a per-app branch appears, or a fourth surface is silently exempted.
- [ ] **R-32.** The **installed window stays unreachable** by `tauri_webview_*` (isolation is the property
      under test) and the fixture generator's self-driving mirror is unchanged. **FAIL if:** a row or a
      probe drives `execute_js` / `dom_snapshot` / `screenshot` against an `installed-*` window.
- [ ] **R-33.** **Neighbouring suites stay green:** `.opencode/tests/companion-vision/` (the screenshot
      leg's media placement and visual budget), `.opencode/tests/companion-embedded-engine/` (the settled
      engine surfaces) and `.opencode/tests/installable-apps/` (the install matrix and its frozen refusal
      codes). Run them, do not duplicate them.

