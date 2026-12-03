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

- [ ] **R-1.** A turn with **no** screen pair, and a turn with the shipped **whole-app** pair and **no**
      region, both stay **byte-identical** to their pre-change form: no `region` key, no `REGION:` line, same
      outline bytes, exactly `[grounding?, screen?, persona, user]` with ONE screen-context `system` message
      (`apps/ui/src/shared/components/companion/companionDispatch.ts`; pin `companionDispatch.test.ts`,
      green and unmodified for the legacy branch).
      **FAIL if:** a `REGION:` line or `region` key leaks into a no-region turn.

- [ ] **R-2.** `simplifyDom` is **unchanged** and still the projection used by the whole-app path;
      `SCREEN_OUTLINE_MAX_NODES = 120` and `SCREEN_OUTLINE_MAX_BYTES = 8192` are **unchanged**; the region
      outline is fitted by the SAME `fitOutlineToBytes` under the SAME byte cap (`screenOutline.ts`).
      **FAIL if:** a cap constant moves or the region path gains a second fitter.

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

- [ ] **R-8.** `applications/installed_apps/outline_projector.js` does **NOT** grow a region filter — the
      installed tier is refused for regions, so a mirrored filter would be dead code and a drift site (C2
      non-goal). The installed window stays unreachable by `tauri_webview_*` (isolation is the property under
      test). Cross-ref `.opencode/tests/app-intelligibility/` and `.opencode/tests/installable-apps/`.
      **FAIL if:** the installed projector gains a region branch, or a row drives `tauri_webview_*` against an
      installed window.

- [ ] **R-9.** `measurement.ts` and its committed AC-4 record
      (`.opencode/tests/app-intelligibility/measurement/`) are **NOT** edited — AC-2's record is a separate
      artifact (`.opencode/tests/region-order/equivalence.json`); reusing AC-4's schema would require a v3
      and weaken #3244's pin.
      **FAIL if:** `measurement.ts` or `ac4-screen-read-record.json` changes.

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
