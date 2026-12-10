# companion-teleport-binding — exploratory

> Unscripted probes. The Tester adds findings here during the round; a **confirmed** finding is
> promoted to `functional.md` as a new `F-` row (keep the origin note) by the QA Expert. Never
> delete a probe — mark it with its outcome.

## Probe prompts (unscripted)

- [ ] **E-1.** Bind, then close the bound window WHILE Fredo is still hosted there (before the idle
      auto-return). What does the surviving window's mirror read? Is the notice lost with the window,
      or does the next window to host Fredo show it? Record both readings.
- [ ] **E-2.** Two rapid teleports to two different app windows (A then B within one animation
      window). Does the record end on B (the last successful teleport), does either land
      `teleportInFlight`, and is the previous binding preserved on the refusal?
- [ ] **E-3.** Teleport into `main` on empty space (refusal), then immediately teleport into an app
      window. Is the refusal notice cleared, or does it linger beside the new binding?
- [ ] **E-4.** With a binding live, uninstall the bound installed app from Settings. Does the loss
      path fire (`appRemoved`), does the notice name the app's display name, and does the badge vanish
      without an error style?
- [ ] **E-5.** Open the composer, then bind elsewhere from another window while the composer is open.
      The badge must update IN PLACE (subscription) with no close, no animation, and the card height
      must not change.
- [ ] **E-6.** A very long app display name bound: does the badge clamp at `maxWidth 45%` with the
      `title` carrying the whole sentence, and does the target chip still ellipsise first (no starved
      chip, no second line)?
- [ ] **E-7.** Mention an app that is NOT installed/registered (e.g. `open NotARealApp` in the
      composer text): does the mention leg fall through to the binding (not to geometry), and does the
      receipt name the bound app?
- [ ] **E-8.** Bind, then change the theme (light ↔ dark, and a non-default accent) with the badge on
      screen: does it re-tint from tokens with no reload and no stale colour?
- [ ] **E-9.** Bind to an app whose window is MINIMIZED. What does the teleport resolve to, and does
      the previous binding survive? (The typed vocabulary has a `windowMinimized` member — check
      whether any shipped path actually emits it.)
- [ ] **E-10.** Reload the hosting window mid-stream (after send, before settle). Is
      `data-companion-grounded-app` absent afterwards (never a stale previous-turn value)?
- [ ] **E-11.** With an in-document app open, submit a turn while that app's window is closed (or
      reloaded) mid-read: does the fault surface as ONE `screenReadFaultReply` sentence on the reply
      surface (never an input cleared with an empty surface), and is the fault logged
      (`[companion] screen-context turn failed before dispatch`)? Record the exact sentence and the
      console line.
