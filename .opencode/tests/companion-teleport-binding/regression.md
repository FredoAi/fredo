# companion-teleport-binding — regression

> The **must-not-change** baseline for Spec #3293 slice 1. These are the plan's non-goals and
> preservation invariants (R-1.6 and the capsules' Non-goals). A change to any of them is a FAIL
> even when every functional row is green. This file is also where the retirement's inverted rows
> live when they belong to THIS feature; the cross-feature inversions stay in their own suites
> (`app-intelligibility`, `companion`) and are linked below.

## The teleport choreography is byte-identical (R-1.6)

- [ ] **R-1 (re-cut by #3465).** The teleport choreography SHAPE — the `arrivalSeq` arrival
      (`FredoCompanion.tsx:89-94`), the same-window / cross-window split (`:115-152`), the
      auto-return settle (`:171-184`), the render gate (`:242`) and the +50 ms settle gap — is
      unchanged; the DURATION VALUES are re-derived by #3465 ST-2/ST-3 to `TELEPORT_OUT_MS` /
      `TELEPORT_IN_MS` = 800 ms (and the auto-return timer reads `ANIM_DURATION['teleport-out'] + 50`).
      **FAIL if:** any key/gate/settle expression moves other than the identity expression (#3293)
      and the duration values (#3465); or a duration is still 400 ms.
- [ ] **R-2.** `companion-teleport`'s payload vocabulary is unchanged: `{toWindow, x, y}` gains no
      field and no second event is introduced. **FAIL if:** a new field or a second transport appears.
- [ ] **R-3.** `companion-presence`'s payload is unchanged; only `from` is re-pointed onto
      `readHostingWebviewId()`. **FAIL if:** the presence broadcast gains the binding or a new member.
- [ ] **R-4.** Exactly ONE visible companion across all windows, before / during / after a teleport
      (the companion suite's F-10 leg is the receipt). **FAIL if:** two windows render an interactive
      companion at any settle.

## The unbound path and the untouched surfaces

- [ ] **R-5.** The unbound turn path's SUCCESS shape is unchanged (`buildTurnScreenContext` +
      `resolveBaseTargetApp`: no new argument, the geometry path never re-routed through the bound
      builder) **and the unbound path DISPATCHES and settles** (F-24). The round-1 invariant "the
      unbound path is byte-identical" was FALSE — the path parked on an unbounded capture await and
      died silently — so it is REPLACED by the **bounded-await invariant**: no `await` on the submit
      path may lack a timeout or a guaranteed-settling branch. **FAIL if:** an argument is added, the
      geometry path is re-routed through the bound builder, or the unbound path hangs before `ask()`.
- [ ] **R-5b.** The installed-registry refresh stays OFF the submit path (round-3 P-4): the binding
      effect fires it as a bare `void refreshInstalledApps()` (`FredoCompanion.tsx:211,222`) — never an
      awaited step inside `handleComposerSubmit`, never a host broadcast, and never a second writer of
      the per-webview store. **FAIL if:** an `await refreshInstalledApps()` (or any installed-registry
      read) appears on the submit path, or the refresh gains a broadcast.
- [ ] **R-6.** `labelFromSearch` (`windowIdentity.ts:70-80`) is byte-identical — it is this round's
      CONTROL (the dev-server/vitest path for a LABEL, which already resolves `app-<id>`). **FAIL if:**
      it is edited to make an identity assertion pass.
- [ ] **R-7.** `SpeechBubble.tsx` is NOT touched (fixed-height `overflow="hidden"` content box,
      `:662-664`; `ReplyScrollArea` in the grown tier). **FAIL if:** the receipt becomes a visible
      footer line inside the bubble.
- [ ] **R-8.** The region modality's refusals are untouched: an installed app refuses a region as
      `regionUnsupported` (shipped, `captureTarget.ts:97-104`); the submit-time region check
      (`pending.appId === appId`, `:2135-2137`) is byte-identical. **FAIL if:** either changes.
- [ ] **R-9 (re-cut by #3465).** The composer adds ZERO `aria-live` regions; the reply keeps its ONE
      polite region; the wrapper's `aria-label` ("Fredo's reply") is unchanged. **FAIL if:** a second
      region appears, or a removed context-row control is resurrected with an `aria-label`
      overriding its text.
- [ ] **R-10 (re-cut by #3465).** The retired badge contributes nothing: the clean teleported
      composer's card has NO context row and no `composerBoxHeight` subject-row term (resting
      `data-composer-box` is `400x64`; with ticker `400x92`), no new colour token, no `tint()`
      alpha-append, no animation beyond the shipped states, and no new dependency (D-2/D-5).
      **FAIL if:** a context-row element or height term, the retired badge/chip/region control or
      its hook, a new token, or an alpha-append appears.

## Storage and command surface

- [ ] **R-11.** The binding is never persisted: no `SettingsStore` key, no `localStorage` /
      `sessionStorage` key (ripgrep `grep` / `git grep` → zero, the instrument's completion recorded);
      a governed restart (F-7(d)) leaves `{binding: null}`. **FAIL if:** a persisted binding can
      resurrect into a later turn.
- [ ] **R-12 (RE-CUT by Spec #3502).** Three-place command lockstep holds for the **TWO** registered binding commands
      (`companion_binding_get`, `companion_binding_teleport`); `companion_binding_clear` is
      HOST-INTERNAL and must be ABSENT from the manifest, `generate_handler![]` and the grant
      (`permissions/app/default.toml:151` — "There is no `clear` grant"); and the installed tier's
      capability is the Spec #3502 re-cut ordered 8-entry named companion-host set
      (`capabilities/installed-app-commands.json`) — which includes `allow-companion-binding-get` and
      `allow-companion-binding-teleport` (the binding commands reach the installed host window), does
      NOT include `companion_binding_clear`, carries no `core:*` outside the 3-entry `core:event`
      allowlist and no `webviews`/`remote` entry, and is the ONE capability matching `installed-*`.
      **FAIL if:** a command is registered without its grant, a `companion_binding_clear` entry
      appears, or the installed tier widens beyond the ordered 8-entry named companion-host set.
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
      budget stay unchanged. The BOUND turn now resolves the bound window's rect via
      `hosting_screen_rect` (round-2 ITEM 2) — the UNBOUND DOM recipe (`resolveInWindowRect`) and the
      region modality stay byte-identical. **FAIL if:** the unbound path or the region branch changes,
      or the media placement / visual budget moves. (The round-1 "reuses `captureTargetRegion`
      unchanged" claim is superseded: `captureTargetRegion` gains the hostingId path.)

---

## #3465 extension — apps-only teleport + clean away composer must not disturb the binding contract

> **Spec #3465** makes `main`/home a non-destination and removes the teleported composer's context row
> (badge/chip/region). Row ids **R-18…R-22** are **PROVISIONAL** — read at the planning tip
> `4eaabe55`; re-read the tail at the tested tip (G-549). R-1…R-17 stay in force with the #3465
> re-cuts applied above (R-1, R-9, R-10).

- [ ] **R-18.** `companion-teleport`'s payload vocabulary is unchanged: exactly `{toWindow, x, y}` —
  no new field, no second event or transport. The apps-only rule is enforced by the destination
  predicate at the emitters/listener plus the host `homeDestination` refusal, never by widening the
  payload. **FAIL if:** a field, a new event name or a second transport appears.
- [ ] **R-19.** Exactly ONE visible companion across all windows before/during/after an allowed
  teleport (the companion suite's F-10/F-30 leg is the receipt), and a home request leaves Fredo at
  his current host with no second companion. **FAIL if:** two windows render an interactive
  companion at any settle, or a home request moves him.
- [ ] **R-20.** The binding's single authority stays the HOST record (`companion_binding_teleport` /
  `companion_binding_get`) + the module-scoped per-webview mirror (`companionBindingStore.ts`); the
  removed badge was a consumer only — removing it adds NO write path, no second store, no second
  binding type, and the binding is still never persisted (no settings/localStorage/sessionStorage
  key; the governed-restart read leaves `{binding:null}`). **FAIL if:** a second authority/type
  appears, the removed badge removal changes a write path, or a persistence key appears.
- [ ] **R-21.** Return-home paths are NOT teleports: the idle auto-return settle, `SET_VISIBLE`,
  remote presence `show`/`idle-settle`, and bound-window close/loss keep their shipped behaviour and
  do NOT depend on a `companion-teleport {toWindow:'main'}` event (that event is inert post-#3465 —
  F-28/F-31). **FAIL if:** an auto-return / host-close / presence path moves, or home return starts
  requiring a home-addressed teleport.
- [ ] **R-22.** Neighbouring suites run (do not duplicate): `.opencode/tests/companion/` (F-1…F-10,
  the new #3465 rows, and the re-cut F-323…F-339), `.opencode/tests/companion-overlay-retirement/`
  (the retirement of the #3383 `companion-overlay` window class — Spec #3563 RETIRED the former
  `.opencode/tests/companion-overlay/` suite in place; see its `RETIRED.md`; its shared fixtures
  `overlay-evidence.ps1` / `window-control.ps1` stay at their paths), `.opencode/tests/app-intelligibility/` (read/ground
  path), `.opencode/tests/installable-apps/`, `.opencode/tests/region-order/` (toggle rows
  re-cut to absence while the region store/component rows stay controls). **FAIL if:** any of
  them regresses.
