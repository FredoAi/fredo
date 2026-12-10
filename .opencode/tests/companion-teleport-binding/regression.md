# companion-teleport-binding — regression

> The **must-not-change** baseline for Spec #3293 slice 1. These are the plan's non-goals and
> preservation invariants (R-1.6 and the capsules' Non-goals). A change to any of them is a FAIL
> even when every functional row is green. This file is also where the retirement's inverted rows
> live when they belong to THIS feature; the cross-feature inversions stay in their own suites
> (`app-intelligibility`, `companion`) and are linked below.

## The teleport choreography is byte-identical (R-1.6)

- [ ] **R-1.** `ANIM_DURATION`, the `arrivalSeq` arrival (`FredoCompanion.tsx:89-94`), the
      same-window / cross-window split (`:115-152`), the auto-return settle (`:171-184`) and the
      render gate (`:242`) are unchanged. **FAIL if:** any timing, key or gate expression moves other
      than the identity expression the re-point replaces.
- [ ] **R-2.** `companion-teleport`'s payload vocabulary is unchanged: `{toWindow, x, y}` gains no
      field and no second event is introduced. **FAIL if:** a new field or a second transport appears.
- [ ] **R-3.** `companion-presence`'s payload is unchanged; only `from` is re-pointed onto
      `readHostingWebviewId()`. **FAIL if:** the presence broadcast gains the binding or a new member.
- [ ] **R-4.** Exactly ONE visible companion across all windows, before / during / after a teleport
      (the companion suite's F-10 leg is the receipt). **FAIL if:** two windows render an interactive
      companion at any settle.

## The unbound path and the untouched surfaces

- [ ] **R-5.** The unbound turn path is byte-identical: `buildTurnScreenContext` +
      `resolveBaseTargetApp`. **FAIL if:** an argument is added, or the geometry path is re-routed
      through the bound builder.
- [ ] **R-6.** `labelFromSearch` (`windowIdentity.ts:70-80`) is byte-identical — it is this round's
      CONTROL (the dev-server/vitest path for a LABEL, which already resolves `app-<id>`). **FAIL if:**
      it is edited to make an identity assertion pass.
- [ ] **R-7.** `SpeechBubble.tsx` is NOT touched (fixed-height `overflow="hidden"` content box,
      `:662-664`; `ReplyScrollArea` in the grown tier). **FAIL if:** the receipt becomes a visible
      footer line inside the bubble.
- [ ] **R-8.** The region modality's refusals are untouched: an installed app refuses a region as
      `regionUnsupported` (shipped, `captureTarget.ts:97-104`); the submit-time region check
      (`pending.appId === appId`, `:2135-2137`) is byte-identical. **FAIL if:** either changes.
- [ ] **R-9.** The composer adds ZERO `aria-live` regions; the reply keeps its ONE polite region; the
      wrapper's `aria-label` ("Fredo's reply") is unchanged. **FAIL if:** a second region appears or
      the badge gets an `aria-label` overriding its text.
- [ ] **R-10.** The badge adds no row, no `composerBoxHeight` term, no new token, no `tint()`
      alpha-append, no animation and no new dependency (D-2/D-5). **FAIL if:** any of them appears.

## Storage and command surface

- [ ] **R-11.** The binding is never persisted: no `SettingsStore` key, no `localStorage` /
      `sessionStorage` key (grep → zero); a restart leaves `{binding: null}`. **FAIL if:** a persisted
      binding can resurrect into a later turn.
- [ ] **R-12.** Three-place command lockstep holds for the three binding commands, and the installed
      tier gains nothing (`installed-app-commands.json` byte-identical, no `core:*`, no new
      capability). **FAIL if:** a command is registered without its grant, or the installed tier
      widens.
- [ ] **R-13.** The shipped `companionBinding.ts` seam is CONSUMED, never re-declared: `isWholeBinding`,
      `readBoundHostingSnapshot`, `PRODUCTION_BOUND_READER` keep their shapes. **FAIL if:** a second
      binding type or a second whole-key predicate appears.

## Neighbouring suites (run, do not duplicate)

- [ ] **R-14.** `.opencode/tests/companion/` — the shipped teleport/presence/composer legs (F-6, F-9,
      F-10, F-175, F-176) stay green.
- [ ] **R-15.** `.opencode/tests/app-intelligibility/` — the read/ground path this feature consumes
      (`#3290`/`#3345`/`#3350` rows) stays green, INCLUDING the inverted `R-20` and the re-pointed
      `F-26`/`F-29` controls.
- [ ] **R-16.** `.opencode/tests/installable-apps/` — the install matrix and its frozen refusal codes
      stay unchanged (the installed half adds no install refusal code).
- [ ] **R-17.** `.opencode/tests/companion-vision/` — the screenshot leg's media placement and visual
      budget stay unchanged (the bound turn reuses `captureTargetRegion` unchanged).
