# Companion — Exploratory

> Unscripted edge/failure probes for the companion overlay feature domain (Spec #2850). The
> Tester adds findings here; a confirmed finding PROMOTES to `functional.md` as a new `F-` row
> (keep the origin note). A confirmed regression-free probe is recorded here (no promotion).
>
> **#3232 extension:** the appended probes E-81..E-86 probe the SCORING HARNESS's failure modes
> (timeouts, baseline drift, a corrupt baseline, an unreachable store, media errors, concurrent
> runs) — a finding there is a harness/plan defect, never a product defect.

## Prompt lines

- [x] E-1: **State-expression edge at the sm scale.** Trigger talk, teleport-out, and teleport-in
      at the 80×100 sm render and screenshot each. Do the mouth overlay, closed-eye lines, streak,
      and sparkle highlights stay crisp (uniform crisp cells — no subpixel smear, no anti-alias
      fill-in of the hollow head / fragmentation gaps) at the small scale? Any illegible/merged
      detail is a finding (promotes to functional F-3).
  - **FINDING — regression-free (no promotion needed).** At the 80×100 sm scale, the talk mouth overlay `(440,692,134,14)`/`(440,675,134,38)`, the teleport-out closed-eye lines `(323,564,68,14)`/`(623,564,68,14)` + streak `(499,180,16,520)`, and the teleport-in sparkles `(340,452,16,16)`/`(658,452,16,16)` all render as discrete `<rect>`s inside `#fredo-expression` at exactly the frozen-geometry coordinates (no merge/mutation of the 58 base rects). The base rects stay 58/58/58/58 across idle/talk/teleport-out/teleport-in. The whole figure uses `shapeRendering="crispEdges"`; the expression overlays sit at integer viewBox coords so they stay crisp at the sm scale. No subpixel smear observed.
- [x] E-2: **Rapid click churn.** Rapidly single-click / double-click / triple-click the avatar
      (joke + TicTacToe + teleport interleaved). Does the 250 ms discriminator stay correct (no
      stray joke after a game-open double-click, no stuck talk/idle), and does the console stay
      clean? Any mis-discrimination / stuck state / console error is a finding.
  - **FINDING — regression-free.** Single → joke; double-click → `[companion] double-click → toggle TicTacToe` (NO joke); game-open click churn did not leak a stray joke; teleport while the game was open settled cleanly. Console stayed clean (no errors).
- [x] E-3: **Rapid teleport spam.** Ctrl+right-click several points in quick succession (and
      across both windows when the terminal window is open). Does the out → hidden → in sequence
      settle cleanly each time (no mid-teleport state corruption, no double-mount, no ghost avatar
      in the wrong window)? Any race/corruption is a finding (promotes to functional F-6/F-10).
  - **FINDING — regression-free.** Multiple same-window teleports (400,400→600,500→extreme bottom-right) each settled to the clamped point with the correct `out→in→idle` sequence; cross-window (main↔terminal) teleports each settled cleanly — no double-mount, no ghost avatar in the wrong window (only the destination window renders the companion).
- [x] E-4: **Near-edge teleport + resize mid-idle.** Teleport the companion to a point where the
      sm avatar's +20 px height is critical (bottom edge, right edge), then resize the window
      while it idles there. Does the avatar stay fully on-screen and un-clipped after the resize,
      and does the next bubble/teleport re-derive correctly? Any off-screen/clipped avatar or stale
      anchor is a finding (promotes to functional F-5/F-11).
  - **FINDING — regression-free (partial).** Bottom-right extreme teleport clamped so the FULL 80×100 avatar stayed on-screen (`bottom=1015 ≤ 1017`, right=1920 ≤ 1920) — the +20 px height is respected. Bubble side-choosing at the bottom (above) and top-right (left) edges is correct. The resize-mid-idle sub-case was not driven live (no driver window-resize after idling at an edge) — noted, not promoted.
- [x] E-6: **Re-theme while a bubble is open + streaming.** Switch themes/presets mid-stream and
      mid-bubble-hold. Does the avatar + bubble chrome + cursor all re-tint together with no stale
      color (border/tail/cursor all follow `--accent-primary`)? Any element stuck on a stale color
      is a finding (promotes to functional F-14).
  - **FINDING — regression-free.** Switching light-default → Matrix re-tinted the avatar (cyan→green) AND the open bubble border (`rgb(0,255,65)` green) — both follow the SAME `--accent-primary`, no stale color. The re-tint was token-native.
- [x] E-7: **Legacy-key chaos.** Seed `Fredo_companion_color`/`Fredo_companion_auto_walk` with
      mixed/bogus values across localStorage AND the AppStore simultaneously, then open the
      settings modal and relaunch. Any crash / resurrected color UI / console error is a finding
      (promotes to functional F-13).
  - **FINDING — regression-free.** Seeded `#22d3ee`/`true`/`#zzz` across localStorage + AppStore; the settings modal opened without crash; no resurrected color/auto-walk UI; relaunch booted clean with the theme accent. Keys inert.
- [x] E-9: **Cross-window teleport with an open game.** Open TicTacToe in main, then Ctrl+right-click
      in the terminal window. Does the game bubble close cleanly on out and does main return to
      idle-with-no-bubble after the teleport? Any orphaned bubble/game state in either window is a
      finding.
  - **FINDING — regression-free.** The game bubble closed cleanly on teleport-out; main returned to idle-with-no-bubble after the cross-window teleport; no orphaned game state in either window (the terminal arrival rendered idle, no game bubble).
- [ ] E-5: **Fractional-DPI render of the expression overlays.** At a fractional OS/webview zoom,
      do the state overlays (mouth, closed-eye lines, streak, sparkles) stay proportional with no
      seam-shifted cells / merged rects? Any distortion at non-integer scale is a finding.
- [ ] E-8: **Joke-stream error path.** Stop the model / drop the mmproj mid-session and single-click
      the avatar. Does the bubble show the loading/error path and recover to idle (no stuck talk,
      no cursor left blinking, no console error)? Any stuck state is a finding.
- [ ] E-10: **Reduced-motion teleport legibility.** Under `prefers-reduced-motion: reduce`, is the
      teleport still readable as a teleport (opacity crossfade out/in ~400 ms), and is the mouth
      still visible while talking? Any state that becomes indistinguishable under reduced motion is
      a finding.

## #2852 extension — launcher-adopts-sm cross-surface probes

> **Round 1 (spec/2852 @ 1677eca8) — E-11 UNVERIFIED-with-named-blocker (no confirmed finding).** The MCP driver cannot flip `prefers-reduced-motion` live (named blocker). Parity is structurally satisfied: both surfaces consume the SAME shared keyframes and each carries its own `@media (prefers-reduced-motion: reduce){ … animation:none }` rule; companion teleport crossfade rules unchanged in the diff. No asymmetry observable in the non-reduced state.

> Add findings here for issue #2852; a confirmed finding PROMOTES to `functional.md` as a new
> `F-` row (keep the origin note). A confirmed regression-free probe is recorded here (no
> promotion).

## E-11 — Reduced-motion parity across both surfaces

- [ ] E-11: Under `prefers-reduced-motion: reduce` (jsdom stub — G-053), compare the launcher mascot and the companion avatar — is the idle bob/glow suppressed on BOTH (static), while each stays at ITS OWN box (launcher mascot **160 × 160** at the HOME seat / companion away overlay **80 × 100**) and paints its resolved still frame (`data-avatar-motion="still"`)? Is the companion's teleport unaffected by the launcher change? Any asymmetry (one surface still animating, a size drift) is a finding. Reference companion F-19/R-11 + launcher F-46 + `fredo-avatar/functional.md` F-AV-4.
  - **`#3284` re-cut (old text, quoted):** *"compare the launcher sm mascot and the companion sm avatar … while both stay 80×100"*. The launcher mascot no longer shares the `sm` box: the HOME seat is **160 × 160 at 1:1** (`AVATAR_SEAT.home`); 80 × 100 is the away/floating OVERLAY (`AVATAR_SEAT.overlay`).
  - **#3210:** "render their 58 rects" is replaced by "paint the resolved clip's still frame" — the rect table is deleted.

## #2853 extension — presence-lifecycle edge probes

> Unscripted probes for issue #2853. A confirmed finding PROMOTES to `functional.md` as a new `F-`
> row (keep the origin note); a confirmed regression-free probe is recorded here.

- [ ] E-12: **Auto-return race with an interaction.** Fire an interaction (click/joke, double-click/game, teleport, or drag) at/near the exact idle deadline — does the interaction win (companion stays / returns) or does the auto-return fire and swallow the gesture? Any lost gesture, stuck state, duplicate Fredo, or console error is a finding (promotes to functional F-22/F-24).
- [ ] E-13: **Auto-return while the launcher is covered by a window.** With another window over the launcher, let the countdown expire — does the companion still hide and the desktop mascot return (behind the covering window is accepted per the PO)? Any failure to swap, two Fredos in the DOM, or console error is a finding (do **not** fail on Z-order).
- [ ] E-14: **Cleared / absurd timeout values.** Set the idle timeout to cleared/empty, `0`, a negative number, a non-numeric string, and a very large value (e.g. 99999) in turn — does the UI reject/fallback cleanly, or crash/wedge/freeze the countdown? Any unhandled error, infinite loop, or timer that never fires (or fires instantly forever) is a finding (promotes to functional F-25).
- [ ] E-15: **Cross-window auto-return.** With the terminal window open and the companion in the terminal, let the countdown expire there — does the terminal companion hide and the terminal desktop mascot return, without disturbing the main window's presence state? Any ghost across windows is a finding (promotes to functional F-22/R-16).
- [ ] E-16: **Manual toggle off during the countdown.** Toggle the companion off while a countdown is running, then back on — is the old timer cancelled cleanly (no late auto-return firing against the freshly-shown companion, no double timer)? Any stale/duplicate timer or premature hide is a finding (promotes to functional F-26/F-27).
- [ ] E-17: **Rapid toggle churn around the deadline.** Toggle the companion on/off several times straddling the idle deadline — does the timer re-arm exactly once per show, with no accumulating timers, no re-render loop (`Maximum update depth exceeded`), and exactly one Fredo at rest? Any timer leak / loop / zero-or-two Fredo is a finding (promotes to functional F-28).

## Round 2 (spec/2853 @ 4c9ba542) — exploratory findings

- [x] E-12: **Auto-return race with an interaction.** FINDING — regression-free. While a fresh window's 5 s auto-return was mid-`teleport-out`, a single-click joke recalled Fredo (`notifyInteraction` → `CANCEL_AUTO_RETURN`) and the stream played; the interaction won, no lost gesture, no stuck state. The subsequent stream/talk suppressed the re-armed timer and it fired 5.0 s after `talk→idle` (console + 250 ms recorder). Reference F-22/F-24.
- [x] E-14: **Cleared / absurd timeout values.** FINDING — regression-free. Seeded `Fredo_companion_idle_timeout`=`0` → after reload the control resolves to the 60 s default (stored `0` left inert, not re-written); no crash/wedge; full clamp matrix green in the ST-6 unit suite. Reference F-25.
- [x] E-15: **Cross-window auto-return.** FINDING — regression-free (canonical). Companion teleported main→terminal; terminal host-owned 20 s timer fired → terminal companion hidden and the main mascot returned via the `companion-presence {idle-settle}` broadcast; no ghost across windows. Reference F-22/R-16.
- [ ] E-18: **Window loaded AFTER an auto-return misses the `idle-settle` broadcast.** Repro: with the companion auto-hidden in `main` (mascot home), (re)load the `run-cli-terminal` window so its fresh React state has `isAutoHidden=false` (no `companion-presence` replay on mount), then Ctrl+right-click in the terminal. **Observed:** the terminal companion renders while `main`'s mascot is still home → one Fredo per window (the F-21 edge's documented per-window rule), two avatars globally. **Expected (to confirm with the Architect):** an explicit teleport is a recall interaction and should clear the transient auto-hidden presence globally (suppressing the main mascot), OR the mascot gate should also consider a companion hosted elsewhere. **Diagnosis:** the teleport path emits only `companion-teleport`, never `companion-presence`; the mascot gate is `isVisible && !isAutoHidden` (`LauncherShell.tsx:125`), so `main` never learns the companion left home. Pre-existing (the round-2 diff does not touch presence sync); NOT a round-2 regression. Promote to functional if confirmed in scope.

## #2854 extension — status-vocabulary edge probes

> Unscripted probes for issue #2854. A confirmed finding PROMOTES to `functional.md` as a new
> `F-` row (keep the origin note); a confirmed regression-free probe is recorded here.

- [ ] E-19: **Rapid status interleaving.** Fire thinking → joking → happy → playful in quick succession (joke + game + rest interleaved). Does every status settle without a stuck/merged state, a wrong overlay, or a console error? Any stuck/mislabeled state is a finding (promotes to F-31/F-32/F-39).
- [ ] E-20: **Reduced-motion status legibility.** Under `prefers-reduced-motion: reduce`, can a viewer still tell thinking / joking / happy / playful apart from idle/talk? Any state that becomes motion-only/indistinguishable is a finding (promotes to F-38).
- [ ] E-21: **Both-surface status sync.** With the companion ON then auto-hidden, drive a status on one surface and observe the other — any ghost status (mascot stuck in a stale status, two Fredos, or a status with no overlay) is a finding (promotes to F-36).
- [ ] E-22: **Mid-status teleport.** Ctrl+right-click while `thinking`/`joking`/`happy` is active. Does the teleport hand off cleanly (out → in → rest) with no stuck status and correct timing? Any corruption is a finding (promotes to F-39).
- [ ] E-23: **Error/empty-stream path.** Stop the model / drop the mmproj mid-session, then single-click. Does the avatar leave `thinking`/`joking` cleanly (no stuck status, no false `happy`) and recover to rest? Any stuck state is a finding (promotes to F-31/F-32/F-34).
- [ ] E-24: **Theme re-tint mid-status.** Switch theme/accent while a new status is active. Do the avatar + the active expression overlay re-tint together with no stale color? Any stale/hardcoded color is a finding (promotes to F-40/R-23).
- [ ] E-25: **Latent #2850 teleport-delta visibility (pre-existing, NOT a #2854 regression).** Code check: the `teleport-in` sparkles `{340,452,16,16}`/`{658,452,16,16}` and the `teleport-out` closed-eye bars `{323,564,68,14}`/`{623,564,68,14}` render `fill="currentColor"` on top of the solid eye rects (`{323,453,68,131}` + mirror `{623,453,68,131}`) — same color on same color, so they are likely invisible. Confirm via `tauri_webview_screenshot` during each teleport; if not observable, record as a pre-existing #2850 defect for the #2850 suite (does NOT gate #2854).

### Round 1 (spec/2854 @ 0e52c599) — findings

- [x] **E-19 — rapid status interleaving. FINDING — regression-free.** Joke (`thinking→joking→happy`), TicTacToe (`thinking`) and the rest `playful` beat ran interleaved across the run; every status settled to `idle` with the correct overlay (probe: 6/4/8/4 rects) and the console stayed clean.
- [ ] **E-20 — reduced-motion status legibility.** jsdom stubbed `matchMedia` (`matches:true`) + the renderer factory seam: is `data-avatar-motion="still"` with exactly one rendered frame and zero RAF ticks, and is the resolved clip still applied in every state? **#3210:** the previous CSS-only residue (`companion.css:112-129`, `fredoAvatarIdle.css:42-49`, `fredo-avatar.css:109-127`) is superseded — `fredo-avatar.css` is DELETED, and the avatar's reduced-motion leg is now a real render assertion (`fredo-avatar/functional.md` F-AV-4), not a CSS read. Same live-flip limitation as #2852 E-11 (G-053).
- [ ] **E-21 — both-surface status sync (not driven).** Companion ON vs auto-hidden were both exercised (single-Fredo swap intact), but a status driven deliberately on one surface while the other is mounted was not isolated; no ghost status was observed.
- [x] **E-22 — mid-status teleport. FINDING — regression-free.** Ctrl+right-click during active play teleported cleanly (`teleport-out→teleport-in→idle`, 460/460 ms); `isTeleportingRef`/`playFlowAnim` guard documented in source.
- [ ] **E-23 — error/empty-stream path (not driven).** The model loaded successfully throughout, so the error/empty-stream branch was not forced.
- [x] **E-24 — theme re-tint mid-status. FINDING — regression-free.** All overlay shapes use `fill="currentColor"` on the root `color="var(--accent-primary)"`; the changed files carry zero color literals, so an accent change re-tints the active expression with no stale color.
- [ ] **E-25 — latent #2850 teleport-delta visibility. CONFIRMED pre-existing (NOT a #2854 regression).** The teleport eye-bar/sparkle rects still render `currentColor` over the solid eye rects (invisible-in-principle); captured for the #2850 suite. Does not gate #2854.
- [x] **E-26 — NEW: pre-existing TicTacToe O-move no-op. FINDING (pre-existing, not #2854).** Repro: play TicTacToe until the vision-model O move returns an already-occupied cell. **Observed:** status stays `Companion's turn (O)` while `data-state="idle"` (no O placed) — the game wedges. **Diagnosis:** `triggerCompanionMove` closes over the pre-move `board`; when the model returns the just-played cell, the `board[idx] === null` guard passes but the live `setBoard((prev) => prev[index] !== null ? prev : …)` rejects the move, so the turn never advances. ST-3 only added `onOutcome`; the move loop is unchanged → pre-existing. **Impact on #2854:** the terminal-outcome `happy` render was still reached (X win `XOO.O.XXX` → `happy` 3993 ms) and verified. Recommend a follow-up cleanup (use the functional-updater `prev` board for the occupancy guard).

## #2864 extension — Settings chrome/theme edge probes

> Unscripted probes for issue #2864. A confirmed finding PROMOTES to `functional.md` as a new
> `F-` row (keep the origin note); a confirmed regression-free probe is recorded here.

- [ ] E-27: **Not-ready gate reachability.** Can the not-ready gate be reached WITHOUT running
      the setup wizard or changing the machine (e.g. stop the managed `llama-server`, seed
      readiness, or catch the first `checking` probe)? Record the exact repro or a named blocker.
      If unreachable, the AC-1 not-ready cell is BLOCKED — report it, never skip silently.
      Reference F-42/F-46.
- [ ] E-28: **Theme/accent switch mid-edit.** With `#companion-idle-timeout-seconds` focused and a
      half-typed draft, switch dark→light and change the accent. Does the input keep the draft,
      re-tint with the live accent, and commit the typed value on blur? Any lost draft, stale
      border, or console error is a finding (promotes to F-43/F-47).
- [ ] E-29: **Reduced-motion chrome legibility.** Under `prefers-reduced-motion: reduce`, open
      Settings → Companion in both themes. Does the chrome stay legible/usable (no
      motion-only affordance, no `opacity:0` state)? Any state that becomes indistinguishable is
      a finding. (Driver may not flip the media query — record as a named blocker if so.)
- [ ] E-30: **Sidebar scrollbar with a short vs overflowing nav list.** With few nav items (no
      overflow) and many (forced overflow), is the scrollbar thumb visible and legible on BOTH
      themes? A white-alpha thumb invisible on light is a finding (promotes to F-6/F-7 in the
      settings suite).
- [ ] E-31: **Light theme + white-alpha hover.** Hover every nav item in light theme; does any
      hover/highlight disappear (white-on-white)? Any invisible hover/active affordance is a
      finding (promotes to F-6/F-7 in the settings suite).

### #2864 testing round 1 (spec/2864 @ f2c8923) — findings

- **E-27 FINDING — reachable (regression-free).** The not-ready gate is reachable deterministically without touching the machine setup: `window.__TAURI__.core.invoke('stop_llama_server')` → `get_llama_server_status` `{running:false, healthy:false}` → section remount renders the wizard ONLY (`companion-setup-wizard` present, `companion-controls`/switch absent). Restore with `launch_llama_server` → `{running:true, healthy:true, port:8080}`.
- **E-28 FINDING (partial).** An out-of-range draft (`9999`) survived a section round-trip and an accent switch with no lost draft/stale border; committed to `3600` on Enter. Full "type half-draft then immediately theme-switch" was approximated.
- **E-29 NOT DRIVEN — named blocker.** The MCP driver cannot flip `prefers-reduced-motion`; no motion-only affordance exists in the audited chrome (transitions are opacity/border only), and the close-button scale transform is inside a `prefers-reduced-motion` guard (`ProfileSettingsModal.tsx:172-174`).
- **E-30 FINDING — regression-free.** Scrollbar thumb visible in both themes (derived T3/T4); content-pane overflow in the AFTER set.
- **E-31 FINDING — regression-free.** Nav hover uses `var(--hover-bg)` (derived, non-white-alpha) → visible in light; active item uses the accent tint.

## #2865 extension — wizard UX visual probes

> Unscripted visual/a11y probes for issue #2865. A confirmed finding PROMOTES to `functional.md`
> as a new `F-` row (keep the origin note). Reach states through the real product.

- [ ] **E-32 — Grayscale distinguishability of the wizard summary/steps.** Desaturate the captured
      frames across checking/missing/running/error/installed. Any pair distinguishable only by hue
      is a finding (promotes to F-50).

- [ ] **E-33 — Semantic-token resolution sweep.** Read `getComputedStyle(document.documentElement)`
      for `--chakra-colors-fg-muted`/`-fg-subtle`/`-fg-default`/`-bg-hover`/`-fg-onAccent`/
      `-accent-solid` and compare with `--text-secondary`/`--text-subtle`/`--hover-bg`/
      `--accent-contrast`. Any token still resolving to a stock Chakra value or empty is a finding
      (promotes to F-55; the R3 root cause).

- [ ] **E-34 — Wizard content width at the narrow dialog.** At the fixed 960×620 dialog with the
      longest filenames/paths, does the wizard content stay within the content pane (no horizontal
      scroll / clipping / wrapped Retry off-card)? Any overflow is a finding (promotes to F-53).

- [ ] **E-35 — Reduced motion in the wizard.** Under `prefers-reduced-motion: reduce`, do the
      states stay legible and no work affordance become motion-only (no `opacity:0` spinner)? The
      driver may not flip the media query — record a named blocker if so (promotes to F-52).

- [ ] **E-36 — Sibling-section drift.** Compare the wizard's typography/spacing/radii against a
      surviving sibling static section (Appearance / Telemetry — the former `Fredo Setup` sibling
      is retired by #3468) side-by-side at the same zoom. Any unintended divergence (heading scale,
      card padding, control height) is a finding (promotes to F-53; H4/H5).

- [ ] **E-37 — Error recovery visual continuity.** After a failure and a successful Retry, does the
      card transition error→running→installed with no stale error tint/copy and no flash of a
      blank state? Any stale error affordance is a finding (promotes to F-51/F-55).

- [ ] **E-38 — BEFORE/AFTER re-capture collision (G-135).** Re-run the AFTER capture and confirm
      the BEFORE frames/names survive (distinct `before-*` vs `after-*`). Any BEFORE frame
      overwritten by the AFTER pass is a finding (promotes to F-57).

## #2871 extension — bar-chat probes

- [ ] E-39: Probe a bar send vs an avatar click in the same tick — any double generation or
      stray joke?
- [ ] E-40: Probe a bar send then a Ctrl+right-click teleport mid-stream — does the stream hand
      off cleanly (no stuck status/bubble in the wrong window)?
- [ ] E-41: Probe a mid-stream error (kill the server) — does the bubble show the readable line
      and recover to rest without a stuck cursor?

---

## #2882 extension — companion-state independence probes

> Issue #2882 makes Enter's app-open rule companion-independent and retires the Ctrl+Space listening
> cascade. A confirmed finding PROMOTES to `functional.md` as a new `F-` row (keep the origin note).
> Live policy; an undrivable lever is a named blocker (G-053) with a static/unit pin.

- [ ] E-42: **Companion state flipped between the hint sample and Enter.** Read the hint with `set`
      typed while the companion is present, then teleport it AWAY (or toggle it OFF) and press Enter
      without retyping. Does the action match the hint as last displayed (stale-hint risk) or the
      live state? Any (hint, action) disagreement is a finding (promotes to F-78/REQ-9).
- [ ] E-43: **Companion away/away-return mid-hold.** Start a hold on the bar, teleport the companion
      (away) while Space is still down, then release with a matching final (`Settings`). Does the
      dispatch route stay bar/Fredo (correct) with no companion-origin session appearing, no window
      opening, and no stuck cue? Any companion-origin session or opened window is a finding (promotes
      to F-77/REQ-6 — the retired route must not resurface).
- [ ] E-44: **Away-teleport immediately before Ctrl+Space (route-removal race).** Ctrl+right-click to
      send the companion away, then press Ctrl+Space within the same tick/burst. Does the chord still
      only show + focus the bar (no listening, no bubble), or does a race re-enter the retired
      `companion-listen` branch? Any listening emission or companion listening bubble is a finding
      (promotes to F-76/R-39).

---

## #2883 extension — long-reply growth / read-protection probes

> Issue #2883 grows and scrolls the text reply surface and protects it while the reader is on it.
> A confirmed finding PROMOTES to `functional.md` as a new `F-` row (keep the origin note). Live
> policy; an undrivable lever is a named blocker (G-053) with a static/unit pin — never fabricated.

- [ ] E-45: **A new turn replaces a long reply mid-read.** While a long reply is displayed and the
      reader is scrolled back into it, send a NEW message from the bar. Does the surface reset
      cleanly to the new reply (size/scroll re-derived, no stale content, no orphan scrollbar, no
      reading position bleeding across turns), or does the old scroll offset/size persist? Any stale
      content, stuck scroll offset, or orphan scrollbar is a finding (promotes to F-79/F-85).
- [ ] E-46: **Window resize while scrolled back in a long reply.** With the reply scrolled back and
      still arriving, resize the window (down to the shipped minimum **900×600** and back; a 700-wide
      viewport is a dev-viewport advisory only, never a scoring bound). Does the reply re-anchor
      inside the new viewport (no part off-screen, no bar collision), and does the reading position
      survive sensibly (record any necessary re-clamp)? Any off-screen part, bar collision, or console
      error is a finding (promotes to F-80/F-81/F-85).
- [ ] E-47: **Protection vs the idle auto-return.** With the idle timeout at 5 s, display a reply and
      put the pointer over it (`[data-testid="fredo-reply-surface"]`) while an idle auto-return
      deadline is also in flight. Does the protection SUPERSEDE the auto-return (R-4.4: `isInUse`
      true suppresses it), and does the reply clear only after the pointer leaves + the bound
      **`REPLY_LEAVE_GRACE_MS = 2000 ms`**? Any lost reply, hidden-under-pointer auto-return, or stuck
      state is a finding (promotes to F-83/R-43/R-44).
- [ ] E-48: **Extreme ratio: a very long reply at the smallest window.** At the shipped minimum
      **900×600** send a reply much longer than the surface (hundreds of wrapped lines). Does the
      surface stay inside the window, keep the bar clear, scroll `[data-testid="fredo-reply-scroll"]`
      smoothly to the end, and keep the stream advancing (no proportional size math blowing up, no
      scroll-hijack)? Any off-screen/colliding/stalled state is a finding (promotes to
      F-80/F-82/F-88).
- [ ] E-49: **Return-to-newest discoverability (keyboard round-trip).** Scroll back into an arriving
      reply using the keyboard only, then find and invoke the labelled **`Newest`** `<button>` (or
      its bound keyboard action) with the keyboard alone. Is it discoverable (named/focusable), does
      it return to the newest content, and does it re-arm the protection afterwards? Any
      unreachable/keyboard-inoperable affordance is a finding (promotes to F-86/F-87).

### #2883 testing round 1 — result

- [ ] _(pending — the Tester appends probe findings here; do not pre-fill)_

---

## #2886 extension — never-cover placement probes

> Unscripted probes for issue #2886 (the surface must never cover Fredo, the tiles or the search
> bar). A confirmed finding PROMOTES to `functional.md` as a new `F-` row (keep the origin note).
> Live policy; an undrivable lever is a named blocker (G-053) with a static/unit pin — never
> fabricated.

- [ ] E-50: **An overlapping intermediate frame during a re-anchor.** Watch for a single sampled
      frame where the surface rect intersects the avatar rect while the surface changes anchor or
      tier (faster than the ~100 ms sampler). If any intermediate frame overlaps, record
      `(anchorFrom → anchorTo, t, intersectionArea)` — promotes to F-93. A frame that overlaps only
      because the avatar is mid-animation (whole-element transform) is still a finding: measure the
      avatar's RENDERED rect.
- [ ] E-51: **The genuinely too-small window.** Shrink the viewport below the shipped minimum
      (dev-advisory) with tiles + bar + a long reply on screen. Does the surface shrink and scroll
      while keeping clear of Fredo, the tiles and the bar — or does it eventually overlap, clip, or
      disappear? Record the SMALLEST viewport where full separation is still achievable (data for
      the Architect's E5 floor). Promotes to F-95.
- [ ] E-52: **Resize while a reply is displayed.** Resize default → 900×600 → default with a grown
      reply on screen (and again while the reply is mid-stream). Does the surface re-anchor/re-clamp
      inside the new viewport with no avatar/bar/tile intersection and no lost reading position?
      Promotes to F-93/F-94.
- [ ] E-53: **Candidate-set exhaustion near a corner.** Teleport Fredo into the tightest corner at
      900×600 (with the bar + tiles visible) and send a reply. Which candidate wins when `above`
      and one side are blocked — does the selection reject the blocked candidate and stay clear of
      Fredo, or fall to an overlapping placement? Promotes to F-96/F-95.

### #2886 testing round 1 — result

- [ ] _(pending — the Tester appends probe findings here; do not pre-fill)_

---

## #2893 extension — open-intent / skill edge probes

> Issue #2893 adds the companion open-app skill. A confirmed finding PROMOTES to `functional.md` as a
> new `F-` row (keep the origin note). Live policy; an undrivable lever is a named blocker (G-053)
> with a static/unit pin — never fabricated.

- [ ] E-54: **Model non-selection.** Repeat the open request until the model answers conversationally
      without selecting the skill (or ask something adjacent). Does the app fail closed (no arbitrary
      open) and reply readably, with no stuck stream? Any guessed open is a finding (promotes to
      F-88/F-100).
- [ ] E-55: **Malformed / partial skill output.** Force a malformed identity/argument from the model
      path. Does the app reject it readably and open nothing? Any crash/arbitrary open is a finding
      (promotes to F-99/F-101).
- [ ] E-56: **Skill vs chat boundary.** Probe near-miss phrasings (`open the door`,
      `can you monitor this`, `what is Mission Monitor`). Does every non-open intent stay a chat reply
      with 0 windows? Any spurious open is a finding (promotes to F-87/F-100).
- [ ] E-57: **Two open requests in one turn / rapid churn.** Send the same open request twice quickly
      and two different ones back-to-back. Does the final window state match the last request, with no
      duplicate/ghost window and no stuck stream? Any duplicate/ghost is a finding (promotes to
      F-101/F-102).

### #2893 testing round 1 (spec/2893 @ 614f26d3) — results

- **E-54..E-57 BLOCKED (not FAIL).** The skill-aware path is inert live — `adapterBridge
  .llmChatWithSkills` is never registered in `apps/tauri/src/main.tsx`, so no live generation ever
  reaches the model and no skill output can be probed. Root cause recorded in `functional.md`
  #2893 results (F-99/F-100). Re-run after the wiring fix.

### #2893 testing round 2 (spec/2893 @ 223279d3) — results

- **E-54 PARTIAL (fail-closed confirmed for the unknown case).** `open NotARealApp` →
  `llm-skill-call` selected `open_app`; the resolver failed closed (`I couldn't find "NotARealApp"`,
  0 windows, `idle`). A *model non-selection* (reply without any `open_app` call) was not separately
  forced this round — the model selected `open_app` on every open-shaped prompt (8/8 open-shaped
  generations across the round).
- **E-55 NOT DRIVEN.** A malformed/partial skill argument could not be forced through the live model
  this round (the model always emitted valid `{app:"…"}`); the fail-closed table test
  (`every_spurious_open_app_selection_is_fail_closed_and_settles`, ST-8) remains the residual pin.
- **E-56 PARTIAL.** `hi`, `tell me a joke`, `Missing all the time`, `MM` all produced a chat reply
  with **0 windows** and **no** `open_app` call (page listener: `__EV.skill` grew only on the
  open-shaped prompts). `open the door` / `can you monitor this` were not separately driven.
- **E-57 NOT DRIVEN.** Rapid churn (two open requests in one turn / back-to-back different ones) was
  not run this round (budget went to the decisive rows); the single-in-flight guard + the prior
  round's bounded-confirm observation remain the residual pins.
- **O-1 (observation, tester artifact — NOT a product finding; promotes nothing).** During the round
  the console showed bursts of `Uncaught TypeError: Cannot read properties of null (reading 'slice')`
  attributed to `http://localhost:5174/:39-42`. Root cause: the round's own MutationObserver scripts
  call `JSON.stringify(t.slice(0, n))` on the reply text, which is `null` when the bubble clears
  (~5 s after each settle) — one throw per still-registered observer per clear. After a page reload
  (observers gone) a full clean generation produced ZERO errors. Recorded so a future round does not
  misattribute it to the product.
- **O-2 (observation, promotes to F-100 note).** In one typed run the bubble streamed the model's
  raw **reasoning** tokens (`"The user wants to open the \"Mission Monitor\". I have a tool
  `open_app` …"`) for ~400 ms before the `llm-skill-call` landed, then the deterministic reply
  replaced them. The settled reply was exact and the raw tool-call JSON was never rendered (R-1.1
  holds for JSON). Reasoned tokens are model reasoning content, not tool-call JSON; recorded for the
  Architect as a copy/hygiene observation (the UI/UX S1 spec says the thinking placeholder stays).
- **O-3 (observation, CLI/edge).** `fredo open-app "Mission Monitor"` run through a `shell:true`
  spawn helper split the quoted display name into two argv tokens → clap exit 2. Re-run with
  `shell:false` → exit 0 `{"displayName":"Mission Monitor","outcome":"opened"}`. Tester-helper
  artifact, not a product defect.

### #2893 testing round 3 (spec/2893 @ cf25127c) — results

- **E-54 PARTIAL (fail-closed confirmed; model non-selection not forced).** `open NotARealApp` →
  `llm-skill-call` selected `open_app`; the resolver failed closed
  (`I couldn't find "NotARealApp"`, 0 windows, `idle`). The model selected `open_app` on every
  open-shaped prompt this round too, so a *model non-selection* reply was not separately forced; the
  fail-closed table test (ST-8) remains the residual pin.
- **E-55 NOT DRIVEN.** A malformed/partial skill argument could not be forced through the live model
  (it always emitted valid `{app:"…"}`); the ST-8 fail-closed table test remains the residual pin.
- **E-56 PARTIAL.** `hi`, `tell me a joke`, `Missing all the time`, `MM` all produced a chat reply with
  **0 windows** and no `open_app` selection. `open the door` / `can you monitor this` were not
  separately driven.
- **E-57 NOT DRIVEN.** Rapid churn (two open requests in one turn / back-to-back different ones) was
  not run this round; the single-in-flight guard + the documented bounded-confirm observation remain
  the residual pins.
- **O-4 (observation, NOT a product finding — instrumentation hygiene).** This round's samplers use a
  plain `setInterval` with every callback wrapped in a guard and no MutationObserver, so the round-2
  `Uncaught TypeError … reading 'slice'` tester artifact did **not** reproduce; console error-level was
  empty. Confirms the round-2 attribution (O-1) was correct — the artifact was the observer
  instrumentation, not the product.

---

## #2892 extension — send-during-reply / hold-grace edge probes

> Unscripted probes for issue #2892 (reply-in-flight truth split + queue/interrupt dispatch + the two
> persisted settings). A confirmed finding PROMOTES to `functional.md` as a new `F-` row (keep the
> origin note). Live policy; an undrivable lever is a named blocker (G-053) with a static/unit pin —
> never fabricated. Cross-ref `launcher` E-62..E-66 + `settings` E-17..E-20.

- [ ] E-58: **Queue across a teleport / unmount.** Queue 2-3 sends while streaming, then Ctrl+right-click
      (or toggle the companion OFF) before the stream settles. Does the queue drain or drop, and is the
      drop OBSERVABLE (no silent loss)? Record the queued count, the pre/post window state, and whether
      the bar still holds the last text. The Architect's prose drops the entity-scoped queue on
      unmount; a documented drop is expected, but a silent drop with no surface signal is a finding
      (promotes to F-109/F-110).
- [ ] E-59: **Interrupt during the error hold / watchdog settle.** Set `interrupt`; force an error
      mid-stream (stop the managed server) and send a new message at the same instant. Does the error
      hold's generation guard survive, or does a stale error/settle path clear or clobber the new
      reply? Any stale clear, orphaned hold, or stuck stream is a finding (promotes to F-111).
- [ ] E-60: **Grace changed DURING an active grace window.** Display a reply, hover, leave (grace
      armed), then change `Fredo_companion_reply_leave_grace_ms` in Settings mid-grace. Does the
      already-armed window keep its ORIGINAL duration (a new leave arms the new value only), or does
      the setting resurrect/re-arm a stale window? A resurrected/duplicated window or a lost reply is
      a finding (promotes to F-113/REQ-11).
- [ ] E-61: **Pointer leaves and re-enters within the grace.** Leave the reply (grace starts), re-enter
      before the grace expires, then leave again. Does the second leave arm a FRESH full grace, and is
      the reply never cleared mid-grace? Any premature clear or stale timer is a finding (promotes to
      F-113).
- [ ] E-62: **Send while the game bubble is open.** Double-click to open TicTacToe, then send a
      non-tile phrase from the bar. Record the exact outcome and copy — is the send rejected (text
      preserved, no clear) or does it displace the game? Any phantom clear, spurious generation, or
      clobbered game is a finding (promotes to F-110/F-112 + QA-7).
- [ ] E-63: **Disposition changed mid-stream.** Start a long stream under `queue`, then switch the
      setting to `interrupt` in Settings without stopping the stream, and send. Does the NEXT send
      honor the live value, with no leftover queued item from the previous mode? Any stale queue entry
      or wrong-mode dispatch is a finding (promotes to F-109/F-111/F-112).

### #2892 testing round 1 — result

- [ ] _(pending — the Tester appends probe findings here; do not pre-fill)_

### #2892 testing round 2 — result

- [x] **E-59 (interrupt during an error/watchdog settle) — partially covered.** The interrupt path was exercised live against a normal streaming generation and superseded cleanly (F-111 round 2). An interrupt inside the ERROR hold specifically was not forced (needs a managed-server kill mid-stream — a named blocker, time-box).
- [x] **E-61 (pointer leaves and re-enters within the grace) — regression-free observation.** Repeated hover/leave cycles around a displayed reply kept the reply displayed and never produced a premature clear; a fresh-full-grace measurement was not isolated (sub-second pointer choreography unavailable).
- [ ] **E-58 (queue across teleport/unmount) — not driven.** Named blocker: Ctrl+right-click teleport while a stream is in flight was not exercised this round.
- [ ] **E-60 (grace changed mid-grace-window) — not driven.** Named blocker: needs a sub-second Settings edit inside an armed grace window.
- [ ] **E-62 (send while the game bubble is open) — not driven.** Named blocker: TicTacToe double-click + bar send inside one window was not sequenced.
- [x] **E-63 (disposition changed mid-stream) — observed.** Switching `queue` → `interrupt` (and back) via the Settings select updated the persisted value and the effective dispatch followed it on the next send (superseded vs queued). A flip between an enqueue and its drain was not isolated.
- **Finding (harness technique, no product defect) — promoted to `launcher` F-93/F-94 round 2.** In-flight sends require an in-page single-script dual-send (or a real-keyboard second send against a long generation); serial driver round-trips (~6 s) always land after the local ~1–2 s generation.

---

## #2917 extension — solid-fill / vocabulary edge probes

> Unscripted probes for issue #2917. A confirmed finding PROMOTES to `functional.md` as a new `F-` row
> (keep the origin note); a confirmed regression-free probe is recorded here. Live policy; an undrivable
> lever is a named blocker (G-053) with a static/unit pin — never fabricated.

- [ ] E-27: **Worst-case accent contrast for the fill.** Pick the shipped preset whose accent is closest
      to the page/card background (or a user accent set near-background). Is the filled interior still
      distinguishable from the surface behind Fredo (and is the head rim still readable against the
      fill), or does the figure visually merge? Any interior that is indistinguishable from the
      background in a shipped theme/accent is a finding (promotes to F-116).
- [ ] E-28: **Fill vs overlay at a colour collision.** With the fill active, check each state's shapes
      for a same-colour-on-same-colour collision (the #2850 E-25 class). Any distinguishing shape that
      is invisible in principle on the fill is a finding (promotes to F-118).
- [ ] E-29: **Rapid status churn over the fill.** Interleave `thinking → joking → happy → playful` and a
      teleport in quick succession. Does every state settle with the correct overlay over the fill (no
      stuck/merged state, no fill flash, no console error)? Any stuck/mislabeled state is a finding
      (promotes to F-118/F-121).
- [ ] E-30: **Reduced-motion flip while a new state is active.** If the environment can flip
      `prefers-reduced-motion` reduce ↔ no-preference while a new state is mounted, does the motion stop
      while the distinguishing shape stays legible (never `opacity:0`, no strobe)? If the lever is not
      drivable, record the G-053 named blocker + the static-CSS/unit pin. Any invisible/strobing state is
      a finding (promotes to F-122).
- [ ] E-31: **Fractional-DPI / narrow-viewport fill integrity.** At a fractional OS scale and at a narrow
      viewport, does the fill stay inside the silhouette (no seam-shifted/overflowing cells), and do the
      overlays stay crisp over it? Any overflow, seam shift, or subpixel smear is a finding (promotes to
      F-116/F-118).
- [ ] E-32: **Dense-vs-sparse metric disagreement (aliasing check).** For a thin/periodic state (e.g.
      `teleport-in` sparkles), compute both a dense full-frame diff and a sparse point-grid diff. Do they
      disagree (the sparse grid reports ~zero where the dense diff shows real change)? Any state where the
      sparse grid would pass but the dense diff fails must be recorded — the sparse grid is never
      admissible (promotes to F-119/F-121).

---

## #2918 extension — structured-reply / model-status edge probes

> Unscripted probes for issue #2918. A confirmed finding PROMOTES to `functional.md` as a new `F-` row
> (keep the origin note). Live policy; an undrivable lever is a named blocker (G-053) with a static/unit
> pin — never fabricated. Levers: LV1 real managed `llama-server`, LV2 synthetic `llm-*` injection,
> LV3 the existing probe, LV4 pure pins.

- [ ] E-64: **Prose that LOOKS like markup (parser false-positive).** Ask the model (LV1) for a reply
      whose text legitimately contains braces / quotes / the word `json` (e.g. "Reply with exactly:
      Use the set notation {a, b} and mention json.") and separately inject such a reply as the
      `reply` field (LV2). Does the surface render the prose verbatim, or does a naive
      stripping/parsing path eat the `{`/quote or leak the object fragment? Any eaten/leaked
      character is a finding (promotes to F-127). A JSON-shaped reply whose prose is truncated is
      also a finding.
- [ ] E-65: **Retry storm / double-settle under the watchdog.** Drive repeated empty content (LV2)
      back-to-back and, in one leg, an `llm-error` immediately followed by `llm-done` at the retry
      boundary. Count the re-requests and the settles. Does the retry stay BOUNDED (never unbounded,
      never a second settled reply), and does the turn always settle exactly once? Any unbounded
      retry, double-settle, or hung turn is a finding (promotes to F-128).
- [ ] E-66: **Model status racing a skill selection / a teleport.** Inject a status-bearing reply
      object (LV2) while a skill selection is pending, and again while a teleport is in flight. Does
      the status compose through the resolver without masking `working` / the teleport base state, and
      does it apply to the correct turn (not a stale one)? Any masked `working`, status leaking across
      a teleport, or a       status applied to the wrong turn is a finding (promotes to F-131).

---

## #2922 extension — body-solidity edge probes (see the metric in `functional.md` F-135)

> Unscripted probes for issue #2922 (the body-wide interior fill). A confirmed finding PROMOTES to
> `functional.md` as a new `F-` row (keep the origin note); a confirmed regression-free probe is
> recorded here. Live policy; an undrivable lever is a named blocker (G-053) with a static/unit pin —
> never fabricated.

- [ ] E-67: **Worst-case accent vs the body fill.** Pick the shipped preset whose accent is closest to
      the page/card background (or set a near-background accent) and re-run the F-135 metric on the
      body ROI. Is the body still distinguishable as a FILLED region (the fill-vs-backdrop delta above
      `4×T = 32`) and does the figure read as one solid shape at the sm 80×100 scale — or does the
      body visually merge with the surface? Any body region where the fill is indistinguishable from
      the background is a finding (promotes to F-137; raises QA Discussion Q-2).
- [ ] E-68: **Fill vs expression ink on the new body bands.** With the fill active, check every
      state's shapes for a same-colour-on-same-colour collision on or near a body band (the #2850 E-25
      / #2917 E-28 class) — `working` chevrons, `happy` cheek star, `playful` cheek star/brow. Any
      distinguishing shape invisible in principle over the fill is a finding (promotes to F-136).
- [ ] E-69: **Dense-vs-sparse metric disagreement (aliasing check).** For a thin/periodic state
      (`teleport-in` sparkles, `working` chevrons) compute BOTH the dense per-pixel body metric and a
      sparse point grid over the same ROI. Any state where the sparse grid reports 0 holes while the
      dense metric reports holes (or the reverse) must be recorded — the sparse grid is NEVER
      admissible (promotes to F-135/F-143).
- [ ] E-70: **Fractional-DPI / narrow-viewport body integrity.** At a fractional OS scale and at the
      shipped minimum 900×600 (narrower is dev-advisory), check the body bands for seam-shifted /
      overflowing / antialiased gaps at band joins (the per-box tuck under the rim), and that the figure
      stays un-clipped. Any overflow, seam gap, or subpixel smear is a finding (promotes to F-135).
- [ ] E-71: **Leak probe at the negative-space boxes.** Evaluate `leakCount` (`{ p ∈ N : maxChannel
      |A(p) − C(p)| > T }`, `T = 8`; frames A + C in one task) over each of the UI/UX-bound boxes `N`,
      inset per box by the binding NON-UNIFORM tuck rule `inset = min(6, floor(w/4), floor(h/4))`
      (every box 6 except the bow-tie notch 2); walk the outer-arm/hip steps, the jaw→arm neck band
      and the crotch at 1-unit steps for antialias bleed past the box edge. Any fill pixel inside `N`
      is a finding (promotes to F-138); explicitly re-check the `x 460, y 1150` note (the left inner
      leg's own edge, outside `N` once the per-box inset is applied) so a future round does not
      re-file it as a product defect.

---

## #3099 extension — companion-offer probes (the published-command path is RETIRED)

> Unscripted probes for issue #3099 (one TS source of truth → published registry → generated offer →
> generic relay). **Spec #3152 deleted that whole path**; the offer is the three static skills from the
> zero-argument `companion_skill_registry()`. A confirmed finding PROMOTES to `functional.md`/
> `regression.md` as a new row (keep the origin note). Live policy; an undrivable lever is a named
> blocker (G-053) with a static/unit pin — never fabricated.
>
> **E-72, E-73, E-74, E-75, E-76, E-77 and E-78 are REMOVED** (below): each probed the publish
> registry, the generic relay or their bounds, and none of those exist. The probes that survive are
> the ones with a shipped subject.

- [ ] E-79: **A companion turn offers exactly three skills, every turn.** Take several turns across a
      session in which applications open and close. Does the offered `tools` set stay exactly
      `open_app` / `close_app` / `doom_mode` in that order on every turn, with no application-named
      skill appearing and none disappearing? Any offer that varies with which apps are open is a
      finding (promotes to F-145).
- [ ] E-80: **An unknown skill name does nothing, twice in a row.** Emit
      `{skill:"wireframe",arguments:{action:"wireframe.companion.draftApp",arguments:{app_name:"X"}}}`
      twice. Is the result identical both times (no action, no window, no reply claiming success), and
      does the document state stay byte-identical? Any first-call effect, or a state change on either
      call, is a finding (promotes to F-152).

> **REMOVED (no shipped host — G-053):**
> - `E-72` concurrent publish convergence — there is no publisher and no registry to converge.
> - `E-73` publish storm / registry bounds — no publish path exists.
> - `E-74` identical-publish no-op — no publisher to de-duplicate.
> - `E-75` id offered but absent from the TS surface — there is no published manifest to hold an id.
> - `E-76` intent flood / queue clamp — the intent queue and its 16-deep bound were deleted in #3152.
> - `E-77` timeout vs slow app — there is no host-side timeout settle; the surviving settle discipline
>   is F-161 (exactly one `llm-done` per turn).
> - `E-78` empty publish mid-session — no publish path, so no clear/no-op question exists.

---

## #3232 extension — scoring-harness failure probes

> Unscripted harness-failure probes for #3232 (`fredo companion score`). A confirmed finding
> PROMOTES to `functional.md` as a new `F-` row (keep the origin note); these probe the HARNESS's
> failure modes, not the companion's. **Verification policy: live;** an undrivable lever is a named
> blocker (G-053) with a static/unit pin — never fabricated.

- [ ] E-81: **A turn that never settles (watchdog).** Force a fixture whose turn hangs (a scratch
      fixture via the seam, or an engine that stutters): does the harness BOUND the turn and record
      the fixture `passed:false` with a `detail` naming the timeout, or does it hang forever? A
      harness that can hang forever on one fixture is a finding (promotes to F-181/F-183).
- [ ] E-82: **Baseline drift — set mismatch (both directions).** (a) Remove a fixture the baseline
      still lists (baseline has an id the run does not). (b) Add a fixture the baseline lacks (the run
      has an id the baseline does not). Record the EXACT semantics: is the change named (newly-failing
      / newly-passing), ignored, or an error? The resolved rule must be deliberate, not accidental
      (promotes to F-184/F-185).
- [ ] E-83: **Corrupt / absent baseline file.** Point `--baseline` at a non-existent, unreadable, or
      malformed JSON file: does the run fail with a DISTINCT usage error (exit `2`), never a silent
      green or a false "no regression"? A baseline that parses to an empty set and then silently
      passes everything is a finding (promotes to F-184/F-189).
- [ ] E-84: **Store unreachable mid-run.** With `--pg-port` pointed at a refused port, run the
      harness: does it still emit the per-fixture pass/fail report and the exit code, DISCLOSING the
      persistence leg as failed — or does it crash / lose the score? Records whether AC-4 is a
      separable leg or a hard dependency of scoring (promotes to F-187).
- [ ] E-85: **The media path errors.** Run the `audio-clip` / `vision-screen-text` fixtures with a
      broken media file (a truncated WAV/PNG): does the fixture record `passed:false` with a `detail`,
      while the OTHER fixtures still score, or does one bad media file abort the whole run? (promotes
      to F-181.)
- [ ] E-86: **Two concurrent runs (one-per-resource).** Start a second `fredo companion score` while
      the first is mid-run: the process-once `LlamaBackend` and the shared `telemetry_spans` store
      are one-per-resource. Does the second fail closed with a named error, or do the two runs
      interleave rows / corrupt the span set? Record the resolved discipline (promotes to F-187/R-78).


> Unscripted probes for spec **#3235**. A confirmed finding **PROMOTES** to `functional.md` as a
> new `F-` row (keep the origin note); a confirmed regression-free probe is recorded here (no
> promotion). **Verification policy: live.** An undrivable lever is a **named blocker** with a
> static/unit pin — never fabricated.
>
> Appended rows **E-87..E-92**; `E-1..E-86` are untouched and must survive the merge.

- [ ] E-87: **Does a depth-4 session degrade LATER turns silently?** Run a depth-4 arm's six
      fixtures, then continue chatting in the same process for several more turns. Does every
      later turn keep `draftsProposed > 0` and a stable acceptance rate, or does the session
      degrade (proposals collapsing to zero, or acceptance drifting below the depth-2 arm's) as
      the KV grows into the zero-headroom region? A silent late-turn degradation — the fifth turn
      stops drafting without any typed error — is a finding (promotes to F-193/F-210).
- [ ] E-88: **Is the counter diff polluted by a previous cell in the same process?** Run two arms'
      fixtures back-to-back in ONE process (the process-cumulative `mtp_stats` on
      `EngineStatusSnapshot`). Does each fixture's recorded delta stay attributable to that
      fixture, or does a neighbouring fixture's drafts bleed across? The harness diffs
      before/after per fixture (`score/runner.rs:102-106`), so a bleed means the diff boundary is
      wrong. Any delta that cannot be attributed to one fixture is a finding (promotes to
      F-193).
- [ ] E-89: **Does the Q8_0 arm change engine-start memory enough to fail a minimum-VRAM
      machine?** Run the probe on a machine at the documented minimum and compare
      `devices[].memoryFreeBytes` between drafters. Does the extra ~38.6 MB (plus Q8_0's dequant
      working set) leave the headroom the app's minimum-VRAM story assumes, or does it push an
      otherwise-supported machine into a start failure? A start failure on a machine the docs
      call supported is a finding (promotes to F-197/F-214 and is a PO decision, not a silent
      ship).
- [ ] E-90: **Does the reducer survive a hand-edited raw report?** Change one counter in a
      scratch copy of a committed `repeat-<n>.json` in a way that keeps the JSON valid but breaks
      the recomputation (e.g. raise `mtpDraftsAccepted` above `mtpDraftsProposed`). Does the
      reducer refuse, or does it emit a rate above 1.0? A reducer that accepts `accepted >
      proposed` is a finding (promotes to F-193/F-194 — `accepted > proposed` is impossible in
      the engine, so the record must reject it).
- [ ] E-91: **Does a timeout leave a half-written report?** Kill a score run mid-flight (or let
      `run-exitcode.ps1 -TimeoutSecs` fire) while `--report` is being written. Is the report file
      absent, complete-but-old, or truncated JSON? Does the reducer distinguish "no report" from
      "truncated report" and name which arm/repeat, or does it parse a truncated file into a
      plausible-looking partial arm? A truncated file that reduces to a scored arm is a finding
      (promotes to F-192/F-201).
- [ ] E-92: **Does the `ref-nonspec` arm's quality differ, and does the record say so?** Compare
      the reference arm's fixture pass set against `d2-q4`'s. If the reference fails a fixture the
      speculative arm passes (or produces visibly different text quality), is that recorded as a
      property of the reference (expected — no draft compute means a different token trajectory),
      or is it silently treated as a speculative-arm regression? A record that attributes the
      reference's quality difference to a shipped-arm regression is a finding (promotes to
      F-196/F-211).

## Prompt lines for the Tester (unscripted, beyond the six above)

- What happens if the Q8_0 GGUF is present but TRUNCATED (a partial download)? Does
  `missing_files()` still pass it (it checks existence + size) and the load fail with a typed
  code, or does it load and produce garbage acceptance numbers? A scored run over a corrupt
  drafter is the worst outcome (garbage that looks measured).
- Does `fredo setup --download-model` resume a partially-downloaded Q8_0 correctly (Range resume,
  `model_download.rs`), or does it re-download from zero every time?
- If the decision is Q4_0-stays, is the Q8_0 file left on disk, and does anything in the app
  (setup card, wizard, gate) get confused by an unlisted-but-present MTP file? The byte-size
  gate selects the listed one, but a "missing files" check that scans the DIRECTORY rather than
  the manifest would behave differently.
- Does a second, concurrent `fredo companion score` (the process-once `LlamaBackend` and the
  `START_LOCK`) fail closed with a named error, or do the two runs interleave spans? (Extends
  E-86 to the A/B's 15-run sequence.)

## #3236 extension — flash-attention probes

- [ ] E-93: **A declined request leaves the status in a stale prior value.** Load the engine
      (status carries `flashAttention`), then `stop_llama_server` and immediately re-read
      `get_llama_server_status`; then start a load and read the status WHILE `starting: true`;
      then repeat a start/stop cycle a few times.
      **Expected:** after a stop the `flashAttention` key is ABSENT (not a retained prior value);
      while `starting: true` it is ABSENT (no context exists yet). **A key retained across a stop,
      or present while a start is in flight, is a finding** (promotes to F-221/F-220).
      Also record what the status says on a load that FAILS (typed refusal): the key must not
      appear as if a context had been built.

- [ ] E-94: **Enabling FA on the target but not the draft degrades silently.** On a scratch tree
      only (never the spec branch), remove the draft's `with_flash_attn_type` call so the draft
      keeps `Auto` while the target is `Enabled`; run the `[CLI]` score.
      **Expected:** either the fixtures still pass with a recorded (small) throughput change, or a
      fixture regresses. **Record which**, because a silent target/draft divergence is exactly the
      class the parity pin (F-218) exists to prevent — if the score does NOT move, say so, and the
      parity pin's value is correctness-by-construction rather than a measured delta.
      **Restore the scratch tree afterwards; the spec branch must not carry this mutation.**

- [ ] E-95: **What engine start reports on a machine with no Vulkan device.** With
      `FREDO_COMPANION_FORCE_CPU=1` (an ENVIRONMENT probe only — **NOT valid AC5 evidence**, see
      F-235) and separately with `llama_server_backend` = `gpu` on a host whose enumeration shows
      no usable GPU, start the engine.
      **Expected:** `gpu` mode is the typed `GpuUnavailable` refusal (never a silent CPU
      fallback); `auto` mode starts on the CPU. Record the reported `backend`, the `devices` list,
      and whether `flashAttention` is present. **A refusal is the correct result, not a defect** —
      record the typed code. This probe exists because the coerced enumeration is NOT a
      zero-offload run: never cite it as one.

- [ ] E-96: **A backend that declines FA shows up only as throughput.** If F-227's `enabled`
      configuration turns out SLOWER than `auto` in both runs, or the two configurations' ranges
      overlap entirely, investigate: is it a measurement artefact (a cold cache, a background
      load, a second `fredo` process — see F-229's ambiguity refusal), or a genuine silent CPU
      fallback?
      **Expected:** record the diagnosis with the numbers. **A silent fallback is a real product
      finding for #3237's prerequisite** (a forced-Enabled build silently running FA on the CPU
      means "FA is enabled" does not mean "a quantized V cache will work"). Never paper over a
      negative measurement as noise.

- [ ] E-97: **Two runs of the harness at once.** Start a second `fredo companion score` while the
      first is mid-run — the process-once `LlamaBackend` and the shared `telemetry_spans` store
      are one-per-resource.
      **Expected:** the second fails closed with a named error, OR the two runs' span sets stay
      distinguishable in the store. Record the resolved discipline. **A second run that silently
      interleaves rows into the first run's span set is a finding** (it would corrupt F-226/F-227's
      readings, promotes to R-78/E-86).

- [ ] E-98: **The record written from a run, then re-read by a fresh process.** Author the
      decision record from a report JSON, exit the shell, then — in a NEW process — verify every
      number in the record against the `companion.score` rows in `telemetry_spans`.
      **Expected:** every number is reproducible from the store after the harness process is
      gone; a record whose numbers cannot be re-derived from the store in a fresh process is a
      provenance finding (promotes to F-231). Record the resolved endpoint and the query used.


# Companion — Exploratory (APPEND block for #3238 — sampler chain order spike)

> **Delivery:** APPENDED to `.opencode/tests/companion/exploratory.md` after E-98 (sibling
> promotions since the plan was authored extended the file from E-86 to E-98; the re-cut rows start at
> E-99). A confirmed
> finding PROMOTES to `functional.md` as a new `F-` row (keep the origin note). These probe the
> SPIKE's failure modes — the run, the record, and the instrument — not the companion's surface.
>
> **The probe's standing question (G-516):** a measured null result must leave a future reader with
> BOTH a pin and a record. A probe that finds the record saying "no difference" with no pin behind it
> is a finding of the highest order here.

- [ ] E-99: **A value drift hidden behind an order change.** On the arm-B tree, change the ORDER and
      ALSO `top_k: 64 → 48`, then run the harness. Does anything refuse? What does the record's
      per-run echo say? Is the drift distinguishable from the order change in the report, the
      stderr echo, or the spans — or would a "win" from that arm look exactly like a legitimate
      order win? Record whether F-240's refusal is the ONLY thing standing between the two.
      A drift that reaches the scored run undetected is a finding (promotes to F-240).
- [ ] E-100: **Does the built chain differ from the constant ANYWHERE?** Search every construction
      site for a hand-written member list that is not derived from `SAMPLER_CHAIN_ORDER`. Ask the
      harder question the pin cannot: is there a path (warm-up, MTP drafter, Doom, one-shot) that
      builds its own truncator array? `build_sampler` has exactly one call site (`mtp.rs:722`) today
      — does the extracted `truncators()`/`assemble()` create a second way in? A second construction
      site is a finding (promotes to F-242).
- [ ] E-101: **What must a NULL result's record contain so the question does not return?** Read the
      promoted record as a stranger would, six months from now, with no memory of this spec. Can you
      tell (a) what was measured, (b) with what instrument, (c) that the instrument was saturated,
      (d) that the claim was never vendor-endorsed, and (e) where the pin lives? Write down the ONE
      sentence that is missing. A record that reads as "we decided to keep the default" with no
      numbers behind it is the G-516 failure — promote as a finding.
- [ ] E-102: **A lucky single run.** Take arm B's BEST single run and ask whether it alone would have
      satisfied the ship rule. If yes, is the record's 2c clause (≥ 4 of 5 beats arm A's best) what
      refuses it — or could a reader skip 2c and read the best run as a win? The record must be
      structurally unable to be misread that way. A record where the best single run reads as a win
      is a finding (promotes to F-238).
- [ ] E-103: **The instrument that cannot fail.** Seed a deliberate regression (mutate one fixture's
      `Expectation` via `--fixtures <scratch>` so a fixture turns red on a KNOWN-CORRECT outcome) and
      run arm A. Does the harness report the fixture FAIL and exit 1? If the harness cannot be made
      to report a FAIL, the whole A/B's "6/6" reading is unanchored and the spike's result is void —
      a finding of the first order (promotes to F-237/F-246). Restore the set afterwards; the
      scratch override must never be used for an arm run (R-95).
- [ ] E-104: **A store that is not there.** Run one arm with `--pg-port` pointed at a refused port.
      Does the record's provenance for that run say the spans were not persisted, or does the run
      still read as a complete data point with the numbers only in `--report`? AC1's "scores
      recorded" plus AC2's "asserted in the run" plus the pipeline's live-evidence need make a
      persistence-less arm a disclosed limitation at best. Record the exact shape (promotes to
      F-246 if the omission is invisible).

## #3237 extension — quantized-KV-cache probes

- [ ] E-105: **Does a quantized cache degrade only BEYOND N tokens?** Once an arm loses
      `long-prompt-recall`, is the loss a cliff or a gradient? Run the same needle fixture at
      several `LONG_PROMPT_DISTRACTOR_REPEAT` values (below and above `2 × n_swa`) under the losing
      candidate, keeping the seed fixed. Record the smallest repeat count at which the verdict flips.
      A quantized cache that holds to the SWA boundary and collapses just past it is a finding
      (promotes to `functional.md` beside F-258; feeds the AC4 finding's wording). Record the
      observed transition, never an interpolation.
  - **Named blocker risk:** each extra repeat count is a full prefill of a long prompt; if the time
    box cannot afford more than two points, record the two and say the transition is UNBOUNDED in
    this round rather than claiming a cliff.

- [ ] E-106: **Does the DRAFT context tolerate a different cache type than the TARGET?** The engine
      takes ONE pair for the whole session (`context_params_with_kv` feeds the target;
      `draft_context_params` inherits it; `with_ctx_other` makes the draft a view of the target's
      cells). Read what the spike's arms actually emitted and probe: is any arm able to set the two
      independently, and what does the build do if it tries?
      **Expected:** the draft's cache type cannot be varied independently — one pair governs the
      target, its SWA half, and the draft's view. An arm that appears to vary them is a defect in the
      lever's plumbing (promotes to `functional.md` beside F-266).
  - **Design consequence to record:** any future "quantize the draft only" idea is not available
    upstream without changing the pairing; a record that proposes it is contradicting the mechanism.

- [ ] E-107: **Is VRAM even the binding constraint on the test host?** The backlog says measure this
      FIRST because it may end the spike early. Read `LlamaServerStatus.devices` (`memory_free_bytes`
      / `memory_total_bytes` per device) on the measurement host and the per-candidate KV total.
      **Expected:** a recorded statement of whether the KV cache is a material share of the host's
      free device memory at 131K. If it is not — the host has ample headroom — record that as a
      finding that bounds the decision's applicability (the AC3 decision must then say the saving is
      real but not binding here, rather than implying a user-visible win).
  - **Why this is exploratory and not a row:** the ACs do not require it, but the backlog's own risk
    table does. A round that skips it ships a number with no answer to "does this matter on the
    target host?"

- [ ] E-108: **A cache type the binding refuses — recorded, not forced.** Point the lever at a value
      the crate's `GgmlType` cannot express for a cache (e.g. a block-quantized type whose
      `ggml_blck_size` fails the `n_embd_head_v` divisibility gate), or at a value outside the
      documented set. **Expected:** an unknown/unexpressible value either (a) falls through the pure
      rule to `(F16, F16)` and the record says so, or (b) surfaces the upstream block-size refusal as
      its own typed outcome (`not available for this model`). **Never** a crash, never a silent
      quantized cache, never a `NullReturn` mislabelled "blocked on #3236" (a dependency that has
      already landed — the honest cause is the device declining FA on this host).
  - **Anti-vacuity:** confirm the SAME probe run also produced at least one context that DID create,
    so a blanket refusal from an unrelated cause cannot read as this probe's answer.

- [ ] E-109: **Two arms cannot run concurrently in one process.** The `LlamaBackend` is a
      process-once gate and `START_LOCK` serialises starts. Run two `fredo companion score`
      invocations with different cache arms at the same time.
      **Expected:** they are distinct PROCESSES (each spawns its own handle, `companion_score.rs:232`),
      so both may run — but if they contend on the backend or the store, the second must fail closed
      with a named error, not interleave records. Record the resolved discipline (extends `E-86` to
      the cache arms).
  - **Why it matters:** the spike's comparison is only meaningful if arms are measured in the same
    session on the same host; a concurrency discipline that silently interleaves writes would corrupt
    the record's provenance.

- [ ] E-110: **`companion-engine.log` carries no llama/ggml INFO lines** (the retired log-parse method).
      Confirm it on the tested build: run an arm and grep the companion log for any
      `llama_context` / `KV buffer size` line.
      **Expected:** ZERO such lines — `set_file` routes to `common_log_main`, but only `common_init()`
      re-points the llama/ggml sink and the binding never calls it, so those lines go to **stderr**.
      A future round that "parses the engine log for the KV size" is reading a file those lines never
      reach; recording this here stops it being re-invented.
  - **Finding either way is useful:** if the lines DO appear, that changes the available method and
    must be recorded as a finding against the plan's `S-5` premise.

- [ ] E-111: **What happens at the window boundary with a quantized cache?** Drive a turn whose prompt
      is close to `ctx_size = 131_072` under the most aggressive candidate and under `f16`, and read
      the typed outcome.
      **Expected:** both either complete or refuse with the same typed truncation/size error class; a
      quantization-only failure at the boundary (a `NullReturn` at creation or a `ContextCreateFailed`
      on the first turn while `f16` succeeds) is a finding that bounds the decision much harder than
      any fixture score.
  - **Named blocker risk:** a full-window prefill is expensive; if it cannot be driven inside the
    time box, record it as an explicit OPEN with the experiment, never as "no difference observed".

- [ ] E-112: **Is the memory delta linear in the bit-width, or does the rotation matrix dominate at
      small caches?** `memory_breakdown()`'s `context` field sums the cache cells AND the rotation
      matrices. Compare the observed delta between `f16`/`q8_0`/`q4_0` at 131K against the naive
      bit-width ratio. **Expected:** a recorded observation — if `q4_0`'s saving is much smaller than
      the 4× a naive ratio predicts, the rotation buffers are a material share and the record must say
      so (it changes what a future shippable lever would buy).
  - **Why it belongs here:** it is the one reading that can make the AC3 decision *surprising*, and it
    costs nothing beyond arithmetic on numbers the spike already produced.

---

## #3281 extension — measurement-instrument failure probes

> Unscripted probes for spec #3281 (the committed baseline, the no-rebuild lever, the plain decode path).
> A confirmed finding **PROMOTES** to `functional.md` as a new `F-` row (keep the origin note); a
> confirmed regression-free probe is recorded here (no promotion). **Verification policy: live.** An
> undrivable lever is a **named blocker** with a static/unit pin — never fabricated.
>
> Appended rows **E-113..E-120**; `E-1..E-112` are untouched and must survive the merge.
>
> **The standing question here:** this spec's whole value is that a NUMBER is a value with a run behind
> it. Any probe that finds a number the record asserts and the raw tree cannot reproduce is a finding of
> the highest order.

- [ ] E-113: **A number that survives its own instrument.** Take the record's best-looking figure (the
      winner's median decode), find its raw repeat reports, and recompute it by hand. Then delete ONE raw
      report from a scratch copy and re-run the reducer. **Expected:** the recomputation closes to 3
      decimals; with the report missing the reducer REFUSES and names the arm/repeat — it must never
      silently reduce over the survivors (that is how a lucky run becomes a winner). A record that still
      produces a winner from an incomplete set is a finding (promotes to F-283/F-286).
- [ ] E-114: **A lever that moves nothing but reports `applied: true`.** Set each of the five levers in
      turn and diff the constructed context/model params on the READABLE axes (`n_ubatch`, `n_layer`/
      gpu-layers request, mmap flag, `n_draft_max`). **Expected:** every `applied: true` axis has a
      corresponding observable in the constructed params (the `precision` of the read-back matters more
      than its presence). A lever whose `effective` value is a restatement of the REQUEST while the params
      are unchanged is a finding — the "a number attributed to a config the run did not use" class
      (promotes to F-278/F-279).
- [ ] E-115: **The reference arm that half-works.** Stage `b10689` and let `llama-server` start but refuse
      the model at `ctx 131072` (VRAM), or crash mid-request. **Expected:** `run-reference-arms.ps1` writes
      `BLOCKED` with the process's own text and NO number for that arm, and the reducer folds it in as
      blocked. A partially-successful arm that yields "some numbers" (e.g. 2 of 3 repeats) must be BLOCKED,
      not averaged — a 2-of-3 arm that ships a spread is a finding (promotes to F-276/F-288).
- [ ] E-116: **The occupied port.** With another process holding the reference port, run the reference
      arms. **Expected:** an explicit refusal naming the port (no scanning, no silent fallback port), and a
      `BLOCKED` entry. A run that "found another port" and measured is a finding (it changes the run's
      environment without saying so; promotes to F-288/F-299).
- [ ] E-117: **The reducer meets a report from a DIFFERENT configuration.** Copy a committed repeat report,
      change its `engineConfig.ubatch` to a value the rung does not declare, and reduce. **Expected:** a
      refusal naming the rung and the axis. A reducer that accepts it is the exact hole that would let a
      levered run masquerade as `R0` (promotes to F-285).
- [ ] E-118: **The confirmation run in a dirty shell.** Export one `FREDO_COMPANION_TEST_*` variable, run
      `confirm-shipped-config.ps1`, then unset it and run again. **Expected:** refused with the variable
      named, then a clean run whose `leverSource` is empty. **Also record** whether the script PRINTS the
      namespace it cleared — without that print, a stale export in a future round is invisible (promotes to
      F-295).
- [ ] E-119: **Two rungs, one process — is the second reading polluted?** Ask whether anything in the
      harness's per-run state (the process-cumulative MTP counters, a cached context, a warm file cache)
      can carry across rungs. **Expected:** each rung is its own process, or the record says it is not and
      the delta is attributed accordingly. A `R3` reading that inherits `R2`'s warm cache without disclosure
      is a finding about the apparatus, not the product — record it either way (promotes to F-283).
- [ ] E-120: **What does the record read like to a stranger in six months?** Read `engine-baseline.json`
      cold: can you tell (a) which model each arm ran and why, (b) that the reference `.bat` is a
      transcription and where it was cross-checked, (c) which numbers are BLOCKED and what stopped them,
      (d) which rung ships and by what rule, and (e) what the claim is in tok/s against what baseline? Write
      down the ONE sentence that is missing. A record that reads as "we measured it and it is faster" with
      no rule, no blocked arm and no basis is the failure this whole spec exists to end (promotes to
      F-275/F-294).

---

## #3285 extension — composer command-card edge probes

> Unscripted probes for spec #3285 (the 3-row away-mode composer). A confirmed finding **PROMOTES** to
> `functional.md` as a new `F-` row (keep the origin note); a regression-free probe is recorded here.
> **Verification policy: live.** Ranges read at tip `545d0d7` (PROVISIONAL per G-549).

- [ ] E-121: **A long app name in the chip.** Resolve a target whose `for <AppName>` copy is unusually long.
  Does the chip's Accessible Name + `title` carry the FULL string while `lineClamp={1}` clips only PAINT
  (never a hard `maxWidth` clip)? A name that is truncated in the DOM text node or the accessible name is a
  finding (promotes to F-328).
- [ ] E-122: **The context row with no resolvable target.** Open the composer with NO app in front (chip
  `No app in front of Fredo`). Is the context row STILL present (it is always present, the chip names the
  state), and does the card height still charge it? A collapsed context row that changes the derived height
  is a finding (promotes to F-330 / F-326).
- [ ] E-123: **A rapid window resize while maxed.** Grow the field to 152 px, then resize default → 900×600
  → default with the order row present. Does the placement re-derive on each commit with no overlap, no
  console churn, and no card exceeding its derived `composerBoxHeight`? Any overlap, stale placement, or
  re-render loop is a finding (promotes to F-326/F-327).

---

## #3462 extension — Tic-Tac-Toe wedge edge probes

> Unscripted probes for spec #3462 (Tic-Tac-Toe gameplay reliability). A confirmed finding
> **PROMOTES** to `functional.md` as a new `F-` row (keep the origin note); a regression-free probe is
> recorded here. Row-id range reserved at tip `07e4aa72` (PROVISIONAL per G-549).
> **Verification policy: live.** Deterministic decision scripts go through the shipped seams
> (`adapterBridge.setLlmChatWithImage` at `apps/ui/src/main.tsx:41`; `adapterBridge.setInvoke` at
> `apps/ui/src/main.tsx:39`).

- [ ] E-124: **Decision text carrying several digits / a newline / a full-width digit.** Script the
  model response `"0\n4"`, `"pick 9 or 4"`, `"４"` (full-width) and `"4. center"`. Which digit is
  used (the current parse takes the first `\d`, `TicTacToe.tsx:98`)? Does the game stay legal and
  never wedge, and is a malformed-looking response handled? Any wedge or illegal mark is a finding
  (promotes to F-346/F-347).
- [ ] E-125: **Clicks during the 200 ms pre-capture window.** Click an empty cell and, inside the
  `setTimeout(..., 200)` (`TicTacToe.tsx:132`), click another empty cell (and an occupied cell). Does
  only the first click count (single X, single decision), or does a second X/decision slip in? Any
  double mark, double companion move, or wedge is a finding (promotes to F-356/F-343).
- [ ] E-126: **`Play again` spam / reset race.** Activate `Play again` repeatedly and fast
  (double-activate; activate while the `happy` hold is still running). Does the fresh game stay empty
  on `Your turn (X)`, with no duplicate decision and no stale `happy` timer? Any stale mark, disabled
  board, or double outcome fire is a finding (promotes to F-354/F-357/R-122).
- [ ] E-127: **Close/teleport the game bubble mid-decision.** Ctrl+right-click (or a second
  double-click) while the companion is still deciding; then reopen the game. Does the in-flight
  decision land on a mounted game, or leave a disabled/`Companion's turn (O)` state after reopen? Any
  stale closure applying to the next game, or a stuck state, is a finding (promotes to F-357).

---

## #3465 extension — apps-only teleport + Calm Column teleported companion edge probes

> Unscripted probes for Spec #3465. A confirmed finding **PROMOTES** to `functional.md` as a new `F-`
> row (keep the origin note); a regression-free probe is recorded here. Row-id range reserved at
> planning tip `4eaabe55` (PROVISIONAL per G-549). **Verification policy: live.**

- [ ] E-128: **Second teleport during the 800 ms out/in window.** Start a same-window teleport in an
  allowed window and Ctrl+right-click again at ~300 ms (and at ~900 ms, mid-in). Does the second
  request hit `teleportInFlight` or restart the animation? Does the avatar settle at the second
  point with no stuck `teleport-out`/half-faded world, and does the binding reflect the last
  successful teleport? Record the states/timestamps and the binding.
- [ ] E-129: **The long draft + ticker + reply stack at 900×600.** In the away view display a reply,
  open the composer with a 152 px maxed draft and an order ticker up (drive the shipped order
  skill booking) at the shipped 900×600 minimum. Does the stacked box still fit the avatar below
  the reply and the composer below with ≥ 14 px gaps (or degrade safely), with no overlap and no
  clipped ticker? Any overlap/clip/scrollbar stealing the card is a finding (promotes to
  F-377/F-378).
- [ ] E-130: **TicTacToe card above the avatar in the away view.** Open the game (double-click) while
  Fredo is away in an allowed window: is the 208×268 game card placed ABOVE the avatar, the avatar
  still visible, and the composer (if opened) below without covering either? Any overlap or a
  re-anchored avatar jump is a finding (promotes to F-380/F-381).
- [ ] E-131: **Overlay box at the floor while the composer/reply is open.** On the installed-target
  path at the 96×96 floor box, open the composer then show a reply: does the box grow to the
  stacked content (416 wide), keep the avatar's screen point fixed, and clamp inside the work
  area — or does the composer/reply clip or cover the avatar? Record the READY/RESIZED lines,
  `hosting_screen_rect`, and a native Capture (promotes to F-380/F-381).
- [ ] E-132: **Home-emit race with an auto-return.** While the idle auto-return is mid-flight (the
  leave animation running in the hosting window), emit `companion-teleport {toWindow:'main', x,
  y}` from another window. Does anything claim it, or does the return finish cleanly with Fredo
  home and the binding unchanged? Record every channel; any teleport-to-home effect is a finding
  (promotes to F-366/F-368).
