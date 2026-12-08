# Region Order — Regression

> The **must-not-change** baseline for the region-order work (#3246). Every invariant is drawn from the
> Architect's capsule non-goals (`.opencode/tmp/3246/triage.md`, C1–C4) and the Domain Model's traced
> seams. Run this suite on every testing phase whose Domain Model overlaps the companion turn assembly, the
> screen-capture seam, the order loop, or the installed-app boundary.
>
> These rows are **not** re-assertions of the new behaviour (that is `functional.md`); each asserts a
> shipped contract the region slice must leave intact. Where a row is `[static]`, it is a source/manifest
> or unit-pin property.

## Companion turn assembly & screen capture

- [ ] **R-1 (RE-CUT by #3290 — the whole-app clause narrowed to the region FACTS).** A turn with **no**
      screen pair, and a turn with the shipped **whole-app** pair and **no** region, both carry no region
      fact: no `region` key, no `REGION:` line, `regionScope="app"` with `regionRect` ABSENT, exactly
      `[grounding?, screen?, persona, user]` with ONE screen-context `system` message
      (`apps/ui/src/shared/components/companion/companionDispatch.ts`; pin `companionDispatch.test.ts`,
      green and unmodified for the **no-pair** legacy branch). **The "byte-identical outline" half is
      FALSIFIED by #3290** — the whole-app turn's structured leg becomes the component snapshot, so its
      message bytes legitimately change; that clause now lives in `app-intelligibility` R-1 (the no-pair
      turn) and R-30 (one composition point). **FAIL if:** a `REGION:` line or `region` key leaks into a
      no-region turn, or `regionRect` is emitted as `null`/`0` instead of being absent.

- [ ] **R-2 (RE-CUT by #3290 — the subject narrowed, the invariant kept).** `simplifyDom` and
      `SCREEN_OUTLINE_MAX_NODES = 120` / `SCREEN_OUTLINE_MAX_BYTES = 8192` are **RETAINED and unchanged**: the
      shared DOM projector survives #3290 (`agent_seam.js:139` consumes it and `AgentComponent` carries no
      geometry), and the region modality's structured leg is still the DOM projection, filtered by the same
      `projectOutlineInRegion` / `intersectsRegion` over `ScreenOutlineNode.bbox`. What #3290 does NOT keep is
      the *whole-app* turn's use of it: that leg becomes the component snapshot, fitted by
      `fitSnapshotToBytes` under its own message budget. So this row has TWO clauses now:
      (a) the shared projector and its caps are unchanged, and the region path still fits through the same
      fitter under the same byte cap — **FAIL if** a cap constant moves or the region path gains a second
      fitter; (b) the whole-app order-surface bound is the snapshot's, not the outline's — **FAIL if** a
      whole-app turn is still fitted by `fitOutlineToBytes`. **Governed now by**
      `.opencode/tests/app-intelligibility/functional.md` F-37 (the region/whole-app leg split on the
      receipt), F-40 (the absence check must NOT forbid the retained symbols) and F-49 (the whole-app
      bound).

- [ ] **R-3.** The capture seam is untouched in its shipped form: `capture_screen_region` keeps its
      signature and return (`applications/screenshot/commands.rs`), `capture_target_region` still delegates
      verbatim (`target.rs`), and the shipped game capture path `TicTacToe.tsx:69` is byte-unchanged.
      **FAIL if:** any of these signatures/returns change or a second capture command is added.

- [ ] **R-4.** The screenshot/media and vision behaviour is unaffected: `.opencode/tests/companion-vision/`
      and `.opencode/tests/companion-embedded-engine/` stay green (the region leg is one `xcap` read per
      turn, same producer).

## The order loop (unchanged identity — AC2's premise)

- [ ] **R-5.** `buildOrderInvocation(appId, actionId, args)` and `orderActions.ts` are **unchanged**, and the
      `order` skill schema is still exactly `action` + `arguments` (`order_offer.rs:58-67`). The region is
      **never** an order argument (R-2.1). Pin `orderActions.test.ts` green and unmodified.
      **FAIL if:** the invocation's arg set or fingerprint recipe changes, or the schema gains a member.

- [ ] **R-6.** The shipped order-loop surfaces are unchanged: the composer testids
      (`fredo-companion-composer`, `-input`, `-submit`, `-dismiss`, `-target`), the order ticker
      (`fredo-order-ticker` + `data-order-state` / `data-order-target-app`), the Undo control
      (`fredo-order-undo`), the hold-Space dictation gesture, and the ONE polite live region stay as shipped.
      The region control is **additive**; no shipped testid is renamed or removed.
      **FAIL if:** a shipped testid/gesture changes.

- [ ] **R-7.** The ask vocabulary is the shipped one: an unresolvable id in a declaring app still yields
      `data-order-state="needs-clarification"` on the **existing** ticker (no second ask surface). Cross-ref
      `.opencode/tests/order-classification/` (F-C7–F-C12) — those rows must stay green; the region path
      reuses, not forks, the ask.

## Installed-app boundary & the persistent-store seams

- [ ] **R-8 (RE-CUT by #3290 — the subject narrowed, the invariant kept).** `applications/installed_apps/outline_projector.js`
      is **RETAINED**, not deleted: #3290 retires the installed-tier outline **READ PAIR** but keeps the shared
      projector, because `agent_seam.js:139` is a live consumer of `__FREDO_SIMPLIFY_DOM__` and
      `AgentComponent` carries no geometry. So this row keeps its original force — the installed projector must
      **NOT** grow a region filter; an installed app is refused for regions (`regionUnsupported`), so a mirrored
      filter would be dead code and a drift site. The installed window stays unreachable by `tauri_webview_*`
      (isolation is the property under test). **Governed now by**
      `.opencode/tests/app-intelligibility/functional.md` F-40 (whose token set must NOT forbid the
      retained projector) and
      `.opencode/tests/app-intelligibility/regression.md` R-27. Cross-ref `.opencode/tests/installable-apps/`.
      **FAIL if:** the retained installed projector gains a region branch, or a row drives `tauri_webview_*`
      against an installed window.

- [ ] **R-9 (RE-CUT by #3290 — the schema premise is superseded; the independence claim kept).**
      The region-order equivalence record (`.opencode/tests/region-order/equivalence.json`) remains a
      **separate artifact** and is **NOT** reusing AC-4's schema: `measurement.ts` now declares schema
      **v3** (Spec #3290 ST-2 named the STRUCTURED LEG, which is what makes a region turn's projection
      leg recordable at all), so AC-4's record is not a template the region record may borrow — a second
      consumer would need a v4 and would weaken #3244's pin.
      **FAIL if:** `region-order/equivalence.json` gains any of AC-4's keys (`structured`,
      `screenshot.encodedImageTokens`, `capsInForce`), or `measurement.ts` gains a region-specific field
      (a region fact belongs on the receipt span, not in the AC-4 record).

- [ ] **R-10.** The order-surface registry is host-webview module-scoped and unchanged
      (`shared/order/actionRisk.ts`); the delivered #3245-1 fix only *resolves* it internally — it does not
      move the registry, register a second surface, or make an installed app's declarations visible to the
      host. `wireframeOrderSurface.ts` still registers its four actions from the production mount
      (`WireframeEditor.tsx:73`).
      **FAIL if:** the registry moves app, or a registration is added/removed.

## Neighbouring suites (run, do not duplicate)

- [ ] **R-11.** `.opencode/tests/app-intelligibility/` — the description + whole-app pair path (#3244) is
      unaffected by the region leg (the no-region turn is byte-identical, R-1).
- [ ] **R-12.** `.opencode/tests/order-loop/` — the gate, confirmation, undo, one-action rule and reply
      copy are unchanged by the region modality.
- [ ] **R-13.** `.opencode/tests/wireframe/` — the Wireframe app's own document hooks
      (`data-wireframe-element-count`, `data-wireframe-selection-fill`, `data-wireframe-stacking`) keep their
      contract; the region rows read them, they do not change them.
- [ ] **R-14.** `pnpm --filter @fredo/ui test:run` — the **full** UI unit run (the shared-literal owner,
      G-512) stays green; `cargo check` is warning-free after the `injection.rs` extension.
      **#3285 note:** after the #3285 relayout the region control + its `data-region-*` hooks are
      re-verified by `companion` F-329/F-336 and `region-order` F-24; this full-run row is where the
      `CompanionComposer.region.test.tsx` pin is confirmed green with its MEANING unchanged (the contract
      constants `ORDER_TICKER_ROW_H` etc. move only in the companion geometry suites).
