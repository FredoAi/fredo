# avatar-motion — Regression Tests (Spec #3283)

> The "must not change" baseline for the avatar motion slice: **one animator, one continuous
> performance, the poster for genuine unavailability only**. Run alongside
> `.opencode/tests/fredo-avatar/`, `.opencode/tests/companion/`, `.opencode/tests/launcher/` and
> `.opencode/tests/doom-mode/` — those suites carry the rows this spec **re-cuts** (listed in R-AM-10).
>
> **Verification policy: live** for every runtime row; **static/source** for R-AM-6's allocation claim
> and R-AM-10's cross-suite consistency. A zero-test / zero-hit receipt is a FAILED DRIVE.
> Every `file:line` is pinned at `origin/main` `21efc75`.

## R-AM-1 `[RETAINED]` — teleport choreography, timing and guards are byte-behaviour-identical

- [ ] R-AM-1: Drive the teleport pair same-window and cross-window (`run-cli-terminal`); timestamp
      each leg and read `data-state` / `data-avatar-clip` / `data-avatar-motion` per leg.
  **Expected:** out ≈ 400 ms / in ≈ 400 ms + ≈ 50 ms settle (`ANIM_DURATION`, `CompanionEntity.tsx:126-131`);
      the `isTeleportingRef` guard holds (a status flow mid-pair does not clobber the motion,
      `CompanionEntity.tsx:1021-1024`); one Fredo visible in exactly one window; the local-dev vs Tauri
      `companion-teleport` broadcast split unchanged. The **only** intended change is the absence of the
      remount and of the wrapper shrink/fade on the 3D path.
  **Per-invariant disposition of the durable teleport pins** (opened; quoted; each stays the suite that
  pins it — cited by ID, not line range, because this round re-cut several of them):
      · `companion/regression.md` **R-4** — **RETAINED as-is** (choreography, `isTeleportingRef`,
      `+50` settle, broadcast split). Its PASS record even documents the pre-change sequence
      `idle→teleport-out→teleport-in→idle` at the preserved window, which this spec keeps.
      · `companion/regression.md` **R-19** — **RE-CUT**: its "the wrapper motion is unchanged
      (`companion.css`)" clause is false on the 3D path after ST-2 (the keyframes are gated off), and
      its `animationName` reading becomes conditional. Re-cut text is live in that file now (`#3283`
      note); the four-state/timing/discriminator clauses are retained verbatim.
      · `companion/regression.md` **R-33** — **RETAINED** for its timing/gesture/guard
      invariants (the extraction does not move them). Its "frozen 58 base rects" clause was already
      retired by **#3210**, not by this spec — do not re-cut it here, do not run it.
      · `companion/regression.md` **R-43** — **RETAINED as-is** (joke/vision, 250 ms
      discriminator, teleport timing, one-Fredo-at-home, persisted keys).
      · `companion/regression.md` **R-55** — **RETAINED** for the bubble/gesture/timing
      invariants; its 58-rect clause is the same pre-existing #3210 retirement as R-33.
      · `companion/regression.md` **R-58** — **RE-CUT**: its `computed animationName` clause and
      its edge sentence "whole-element motion stays on the consumer wrapper" are both falsified for the
      3D path (that sentence is exactly what ST-4 corrects in `docs/ARCHITECTURE.md:1007`). Re-cut text
      is live in that file now (`#3283` note); the state/timing/gesture clauses are retained.
  - **Edge:** a status/teleport mid-joke; the pair fired twice inside the out window (absence simply
    lasts longer, the clamped out clip is **not** replayed — F-AM-14's edge).

## R-AM-2 `[RETAINED]` — gestures, click discriminator, bubble and the game are untouched

- [ ] R-AM-2: Single-click (joke), double-click (TicTacToe 208×268), Ctrl+right-click (teleport); read
      the bubble geometry and the wrapper's `aria-label` at each step.
  **Expected:** identical to the shipped tree — `idle→talk→…→idle`; no joke on a double-click (250 ms
      discriminator); the 240×120 / grown reply bubble and the `above > right > left` ranking unchanged;
      `aria-label="Fredo companion -- <state>"` tracks the resolved state and gains **no** token for the
      transition or for `data-avatar-anim` (that attribute is a styling hook, never announced).
  - **Edge:** a gesture during the 150 ms handoff; a gesture mid-crossfade (the label leads by ≤ 4
    samples, bounded by `CROSSFADE_SECONDS` — a lag is the defect, not a lead).

## R-AM-3 `[RETAINED]` — the reserved footprint does not move

- [ ] R-AM-3: Read `offsetWidth`/`offsetHeight` of `[data-avatar-render]` on all three mount paths
      (G-040 — the offset box, never the transform-scaled rect), in poster and live phase.
  **Expected:** each surface at its OWN seat box — the HOME seat **160 × 160** (1:1, `|w−h| ≤ 1`) and
      the away/floating OVERLAY **80 × 100** — identical between poster and live per surface
      (Δ = 0), no scrollbar/overflow, the launcher command-bar `y` constant within ±1 px. Owning
      durable rows: `fredo-avatar/functional.md` F-AV-3, `fredo-avatar/regression.md` R-AV-7 (sizes are
      not edited by this spec).
  - **`#3284` re-cut (old text, quoted):** *"80×100 on every shipped surface"*. The HOME seat is
    **160 × 160 at 1:1** (`AVATAR_SEAT.home`); 80 × 100 is the away/floating OVERLAY
    (`AVATAR_SEAT.overlay`), so the assertion is per surface.
  - **Edge:** the 900×600 minimum window; companion OFF / ON-home / away; a state change mid-read
    (the wrapper no longer remounts, so the box should be *more* stable than today — a delta is a FAIL).

## R-AM-4 `[RETAINED]` — the poster is never a backdrop under a live canvas

- [ ] R-AM-4: With the avatar `live`, read the poster layer's computed `visibility`; drive a
      `teleport-out` and capture mid-dissolve; re-read after the arrival settles.
  **Expected:** computed `visibility === 'hidden'` while live and after every settle; the mid-dissolve
      capture shows the box **emptying with no ghost idle figure**; the layer stays **mounted**
      (`isConnected`), its rect never collapses. Owning durable row: `fredo-avatar/functional.md`
      **F-AV-18** — **RETAINED**, with one edge sentence re-cut: the mid-dissolve capture must now be
      taken with `data-avatar-anim="renderer"` (live note in that file), because after ST-2 the emptying
      is caused by the **clip alone** — the wrapper no longer shrinks, so a capture that showed a
      wrapper transform would be a defect, not corroboration.
  - **Edge:** the poster is legitimately painted on a mount and during a cross-window arrival
    (F-AM-19) — reading those as failures is the cruel-direction inversion.

## R-AM-5 `[GUARD]` — the two shipped constants are not retuned

- [ ] R-AM-5: Read `AVATAR_POSTER_HANDOFF_MS` and `CROSSFADE_SECONDS`; re-run the committed poster pin
      `pnpm --filter @fredo/ui exec vitest run src/shared/components/fredo-avatar/__tests__/AvatarPoster.test.tsx`
      and report the executed count.
  **Expected:** `AVATAR_POSTER_HANDOFF_MS === 150` (`AvatarPoster.tsx:66`) and
      `CROSSFADE_SECONDS === 0.15` (`avatarRenderer.ts:79`); the poster pin stays green and still asserts
      `transition` contains `opacity 150ms` (`AvatarPoster.test.tsx:167-174`) and that the handoff's
      `transform` is `''` (`:173`). A retune is out of scope: the handoff stops being load-bearing once
      the remount is gone, and 0.15 s is what makes the overlap survive `MAX_FRAME_DELTA_SECONDS`
      (0.1 s).
  - **Edge:** a filtered run executing 0 tests is a FAILED DRIVE; the Doom path's crossfade
    (`avatarRenderer.ts:544`) uses the same constant and must not drift either.

## R-AM-6 `[GUARD]` — frame budget, console clean, and the recorder stays allocation-free

- [ ] R-AM-6: Read `tauri_read_logs(source="console", level="error")` in BOTH windows after every leg;
      drive 5 rapid state changes, a 12-state sweep and a mount/unmount loop. Then **read** the recorder
      source (`avatarMotionProbe.ts`) and the sampling call sites (`avatarRenderer.ts` `frame()` /
      `drawStillFrame()`).
  **Expected:** no `Error:`/`Uncaught`/`Maximum update depth exceeded` (the pre-existing `motion() is
      deprecated` WARN is exempt); no frame-driven React state update; a hidden window runs no RAF ticks;
      the mount/unmount loop leaves no extra `<canvas>`; and the recorder contains **no**
      `getComputedStyle`, **no** `getBoundingClientRect`, no `querySelector` in the per-frame path, and
      no per-frame allocation (one pre-allocated ring, in-place field writes). The 30 fps cap
      (`avatarRenderer.ts:82`) and `MAX_FRAME_DELTA_SECONDS` (`:87`) are unchanged.
  - **Reddens on:** a `getComputedStyle`/layout read inside the frame loop (a jank source the plan
    forbids), an `Array.push`/object literal per frame, or any React state write from a sample.
  - **Edge:** the sample's `posterVisibility`/`posterOpacity` come from the poster layer's **inline**
    `style` values, which is why no style resolution is needed — a recorder that starts reading computed
    style is the regression, even if it "works".

## R-AM-7 `[RETAINED]` — the Doom channel and its suspension are untouched

- [ ] R-AM-7: Engage Doom Mode, settle into the armour idle, then drive a status flow and a teleport.
  **Expected:** the armour keeps the renderer as its animator (`data-avatar-anim === 'renderer'`,
      computed `animationName === 'none'`); the Doom clip set, the suspension for the teleport pair and
      `onDoomClipFinished` unchanged; no new Doom DOM hook. Owning durable rows:
      `fredo-avatar/functional.md` F-AV-27 / `regression.md` R-AV-11 and
      `shared/doom-mode/__tests__/doomVisual.integration.test.tsx` (committed).
  - **Edge:** a teleport during the armour intro; the reduced-motion still under Doom
    (`useAvatarRenderer.reducedMotion.test.tsx`'s Doom leg).

## R-AM-8 `[RETAINED]` — reduced-motion suppression is not weakened

- [ ] R-AM-8: jsdom stub `prefers-reduced-motion: reduce` (G-053 — no live flip) and re-read the
      suppression set: the 7 mood states read `animation: none`, the pair reads the two 400 ms opacity
      fades, the streaming cursor is a static 2 px bar.
  **Expected:** unchanged from `companion.css:128-154` and `fredoAvatarIdle.css:42-49`; the still comes
      from the live canvas, not the poster (`fredo-avatar/functional.md` F-AV-4, retained); the three
      render boundaries are instant. The **only** new thing is the `[data-avatar-anim='css']` qualifier,
      which is strictly redundant here (reduce ⇒ `still` ⇒ `css`) — a developer who restructures the
      block to "fix" the redundancy is moving an unreachable rule, not changing behaviour.
  - **Edge:** a reduce flip while live (`render` must not move); the mascot's own reduce block
    (`launcher/functional.md` F-46 retained).

## R-AM-9 `[RETAINED]` — no vocabulary change, no new surface, and the declared `Fredo_companion_*` key set — **#3287 re-cut (one clause)**

> **#3287 RE-CUT (one clause — not a weakening).** Old text, quoted: *"**no new persisted key**
> (`Fredo_companion_*` set unchanged; `isAway` still transient)"*. #3287 declares a new sibling key
> `Fredo_companion_welcome_seen` (the first-run greeting's seen flag, default `false`,
> `CompanionContext.tsx:27-28`), so the `Fredo_companion_*` set is no longer unchanged. The 23-state
> vocabulary, the clip/asset set, the `aria-hidden` root and the `isAway`-transient clauses survive
> verbatim.

- [ ] R-AM-9: Assert `FREDO_AVATAR_STATES.length === 23` and the clip map's key count is 23; read
      `localStorage` / AppStore for new keys after a toggle, a teleport and a state change.
  **Expected:** the 23-state vocabulary and the clip/asset set unchanged (no new clip, no new state);
      the declared `Fredo_companion_*` set now includes the #3287 sibling `Fredo_companion_welcome_seen`
      (`CompanionContext.tsx:27-28`) alongside `Fredo_companion_visible`; `isAway` still transient; no new
      focusable, no new live region, the avatar root still `aria-hidden="true"`. Owning durable rows:
      `fredo-avatar/regression.md` R-AV-6 / R-AV-12, F-AV-12, F-AV-17.
  - **Edge:** a legacy/malformed persisted value; a fresh profile.

## R-AM-10 `[GUARD]` — the suite no longer contradicts itself about the wrapper's animation

- [ ] R-AM-10: Grep every durable suite for an **unconditional** wrapper `animation-name` assertion
      (`fredo-idle-bob` appears in an `Expected:` line with no `data-avatar-anim="css"` condition) and
      for the retired mechanism. Report the hit list and the four rows' current text.
  **Expected:** exactly these four rows assert the animation **conditionally**, in the same form — *the
      shipped string under `data-avatar-anim="css"`, `none` under `"renderer"`*:
      `fredo-avatar/regression.md` **R-AV-2** (also: its "the file is byte-identical" half is
      unachievable, because ST-3 edits `fredoAvatarIdle.css` — re-cut, not a regression);
      `launcher/functional.md` **F-45**; `launcher/functional.md` **F-47**;
      `companion/regression.md` **R-11**. Plus:
      `fredo-avatar/regression.md` **R-AV-10** is **SUPERSEDED** (its subject — the `animKey`
      re-key — is deleted; its "the seat never blanks" invariant is re-pointed into F-AV-1's re-cut
      leg 2 and into F-AM-1/F-AM-14);
      `fredo-avatar/functional.md` **F-AV-1** is **RE-CUT** (leg 1 retained as the only legitimate
      poster re-presentation; leg 2 re-cut to the AC-1 invariant; its `CompanionEntity.tsx:1858` pointer
      is dead);
      `companion/regression.md` **R-8**'s receipt prose "(`useRef` timers + `animKey`)" is
      corrected (prose, not an assertion); and `companion/regression.md` **R-19** / **R-58** carry their
      own `#3283` re-cut notes (F-AV-18's (b) capture precondition too).
  **Expected additionally:** **zero** durable rows assert that a same-value re-entry **restarts** the
      performance (the Architect's verified-empty control), and no row drives `animKey` as a mechanism.
  - **Population (G-524):** the hit list is the assertion, over the four suites that share this surface
    (`fredo-avatar`, `companion`, `launcher`, `avatar-motion`); quote the hit count and the file set you
    scanned. A one-file scan is not this receipt.
  - **Edge:** a row that merely **quotes** the old contract inside a `#3283` re-cut note is compliance
    (judge polarity), not a stale assertion.
