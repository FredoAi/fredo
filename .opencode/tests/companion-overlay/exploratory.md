# companion-overlay — exploratory

> Unscripted probes. The Tester adds findings here during the round; a **confirmed** finding is
> promoted to `functional.md` as a new `F-` row (keep the origin note) by the QA Expert. Never delete
> a probe — mark it with its outcome.
>
> The first probe is the plan's NAMED RESIDUAL, restated as a probe so a future round has a home for
> its reading. It is never a PASS criterion (no row claims the residual is solved).

## Probe prompts (unscripted)

- [ ] **E-1. The named residual.** With the overlay drawn over the target and the target still
      focused, raise a NON-activating always-on-top foreign window over the target — a tooltip, a
      notification toast, a small always-on-top utility window — and record whether the surface stays
      visible. Record the exact covering artefact (process, title, style) and a native screenshot.
      **This is the residual the plan discloses: no implementation of this mechanism hides on a
      cover that never takes focus. A visible surface here is the EXPECTED reading, not a defect** —
      what would be a finding is a claim elsewhere that it hides.
- [ ] **E-2. Two installed targets in quick succession.** With the overlay over installed app A,
      teleport to installed app B within the arrival animation window. Does ONE overlay end up over B
      (reused window, re-positioned), or do two overlay windows exist? Does the previous binding
      survive a refusal? Record the window list before/after and the transition lines.
- [ ] **E-3. Who can close the overlay?** It is decorationless and skip-taskbar, and it holds no
      `core:window:*` grant, so it cannot close itself. Quit and relaunch the app: is the overlay
      recreated at boot (it MUST NOT be — created on demand), and does a stale overlay window survive
      a governed Down/Up on the same data root? Record the window list at each step.
- [ ] **E-4. Focus round-trip through a third window.** Bind to A (overlay over A) → open B (B takes
      focus; the overlay should hide) → close B. Does the overlay RESTORE over A, or does it stay
      hidden because nothing re-foregrounds A? Record which, with the transition lines.
- [ ] **E-5. Maximise / restore the target.** If any lever can maximise the target, does the overlay
      re-anchor to the maximised rect, and does it survive the restore? If no lever exists, record
      that as the blocker and do not improvise one.
- [ ] **E-6. Theme flip with the overlay drawn.** Switch light ↔ dark and change the accent while the
      overlay is on screen. Does it re-tint from tokens with no reload, and is there a WHITE FLASH on
      the transparent window (a known transparent-window artefact class)? Native screenshots before /
      during / after.
- [ ] **E-7. Scale arithmetic.** On a 125 % (or 150 %) display, teleport with a large anchor
      (`anchorX:300, anchorY:220`) and compare the overlay's measured origin against
      `target origin + anchor × scale`. A constant offset that grows with the anchor is a scale bug;
      a constant offset independent of the anchor is a window-frame bug. Record both numbers.
- [ ] **E-8. A target straddling two monitors.** With the target spanning a monitor boundary (if the
      geometry lever can place it there), where does the overlay land, and does it stay inside the
      target's client rect? Record both rects and every monitor's bounds.
- [ ] **E-9. A third window steals focus MID-TURN.** Start a turn in the overlay, then let another
      window take focus before the reply settles. Does the overlay hide mid-stream (losing the reply
      from view), and does the reply still land on the surface when it returns? Record the surface
      text before/after and the transition lines.
- [ ] **E-10. Click-through around the surface.** The overlay is a small box over a large window. With
      the overlay drawn, click INSIDE the third-party application's document OUTSIDE the overlay's
      rect (a point the overlay does not cover). Does the click reach the application? Then click the
      overlay's own avatar — does the composer open (the surface is interactive) while the rest of the
      third-party window still receives its own clicks? Record both readings; this is the design's
      "small owned surface, not a full-size sheet" rationale in the field.

## The input route (#3389) — probes with no scripted row

- [ ] **E-11. WHICH child does the click point resolve to, and does `SetFocus` on THAT child deliver?**
      The route's premise is `GetAncestor(WindowFromPoint, GA_ROOT)` = the overlay and
      `WindowFromPoint` = the child it focuses — but a point inside a WebView2 can resolve to
      `Chrome_WidgetWin_0`, `Chrome_RenderWidgetHostHWND`, or an inner host HWND, and focusing the
      WRONG one reads `FOCUS_SET=true` while nothing types. Record the observed `CHILD_HWND_CLASS`
      verbatim on at least three points inside the composer (top-left, centre, bottom-right), and
      whether `KEYBOARD_FOCUS_AFTER` equals the reported child on each. **A class that varies by point
      is a finding to promote into F-36's expected block**: the instrument must then focus the HWND
      that RECEIVES the keys, and which one that is becomes DATA the row quotes rather than a
      prefix it asserts.
- [ ] **E-12. Two `Turn` drives inside ONE auto-hide window.** Run F-37, then immediately re-run the
      same `Turn` with a fresh nonce while the reply may still be streaming. Does the second delivery
      land, or does the composer refuse input while the turn is in flight (`readOnly` / a streaming
      guard)? Record both receipts, the composer's `activeElement` after each, and whether the first
      `DELIVERED_TEXT` was still in the textarea when the second click arrived — **a residue after a
      submit is a READING to record, not a defect this probe predicts**: whether the submit clears the
      textarea is the product's behaviour, and the probe's job is to record it, never to assume it. If
      the second drive is refused, that is a
      SUITE-shape finding: every row in this suite assumes one drive per auto-hide window.
- [ ] **E-13. `-KeepConsole` / `-DetachConsole` and whether the console steals the delivery.** Run the
      same `Turn` three ways — default hide, `-KeepConsole`, `-DetachConsole` — and compare
      `CONSOLE_HIDDEN=`, `FOREGROUND_AFTER_CLICK=` and the delivery outcome. A default-hide run that
      delivers while `-KeepConsole` does not (or vice versa) localises the remaining failure to the
      FOREGROUND handshake rather than to the webview's input queue — and would re-cut F-36's
      `FOREGROUND_AFTER_CLICK` expectation, which today only requires "not `none`".
