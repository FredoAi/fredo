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
- [ ] **E-3 (#3465 re-cut).** Ctrl+right-click on empty space in `main` (home — now INERT, not a
      refusal), then immediately teleport into an allowed app window. Record whether the home gesture
      produced any event/notice at all (expected: none), and whether any previously shown refusal
      notice lingers beside the new binding; drive a command-surface refusal (`targetLabel:'main'`,
      F-29) separately and record the sentence channel.
- [ ] **E-4.** With a binding live, uninstall the bound installed app from Settings. Does the loss
      path fire (`appRemoved`), does the notice name the app's display name, and does the composer
      render no badge/raw label (#3465 — the badge is retired)?
- [ ] **E-5 (#3465 re-cut).** Open the clean composer, then bind elsewhere from another window while
      the composer is open. The per-webview mirror is updated by the broadcast; the composer renders
      no badge (retired) and its clean content/height must not change (no context row).
- [ ] **E-6 (#3465 re-cut).** A very long app display name bound: the composer renders no badge and
      no target chip; record that the long name never leaks into composer text, and that the loss
      notice (F-9) names the display name without the raw label.
- [ ] **E-7.** Mention an app that is NOT installed/registered (e.g. `open NotARealApp` in the
      composer text): does the mention leg fall through to the binding (not to geometry), and does the
      receipt name the bound app?
- [ ] **E-8 (#3465 re-cut).** Bind, then change the theme (light ↔ dark, and a non-default accent) with
      the clean away composer and reply on screen: do they re-tint from tokens with no reload and no
      stale colour?
- [ ] **E-12 (#3465).** With Fredo hosted in `app-wireframe`, emit `companion-teleport {toWindow:'main',
      x, y}` (home). Does anything move — does `app-wireframe` drop Fredo, does `main` claim it, does
      presence change? Record every channel; expected: nothing happens (the listener early-returns
      before teleport/markAway/presence).
- [ ] **E-13 (#3465).** Try the composer-bridge self-teleport from `main` while Fredo is NOT hosted
      there (a shipped seam with no production publisher in this tree) and from an allowed destination
      window: is the home call inert and the allowed call local? Record which surfaces responded.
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
