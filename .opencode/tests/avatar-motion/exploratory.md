# avatar-motion — Exploratory

> Unscripted probes for the motion-continuity slice. A confirmed finding **promotes** to
> `functional.md` as a new `F-AM-<n>` row (keep the origin note); it never stays here as a "note".
> Live policy — every probe carries its capture + its same-task DOM/probe read.

## Prompt lines (start here; then go where the round's evidence points)

- [ ] E-AM-1: **Hitch behaviour.** Suspend the process mid-crossfade (drag the window, break in the
      debugger, or park the compositor) and read the probe across the resume: does `totalWeight` ever reach
      0, and does the overlap still occur? (`MAX_FRAME_DELTA_SECONDS = 0.1` is the guard being probed;
      `CROSSFADE_SECONDS = 0.15` is the budget it must not consume.)
- [ ] E-AM-2: **Two changes in one window.** Fire `idle→talk→thinking` faster than 150 ms and read the
      probe: is `fromClip` ever overwritten mid-fade (an incoming clip fading from a clip that is itself
      still fading out), and does `totalWeight` stay > 0 throughout?
- [ ] E-AM-3: **Rapid gesture storm.** Ten Ctrl+right-clicks in two seconds, then a joke and a double-click:
      does the pair still land on the clamped target with `data-avatar-anim` still `'renderer'`, and does
      the console stay clean?
- [ ] E-AM-4: **Theme flip mid-crossfade.** Change the accent while a crossfade is in flight: does the
      recorder's per-frame path stay free of style resolution (no jank), and does `data-avatar-body-color`
      update without a poster sample?
- [ ] E-AM-5: **Window hide/show.** Hide the window mid-transition and show it again: is the mixer's next
      frame clamped (no jump to the end of the fade), and does the ring show a `t` gap rather than a
      `totalWeight` dip?
- [ ] E-AM-6: **Reduced motion toggled at the OS level while mounted** (outside the driver's reach in most
      rounds — record the limitation): does the surface cross from a playing loop to a still without a
      poster sample or a doubled animator?
- [ ] E-AM-7: **Doom engaged mid-crossfade.** Engage the armour during a status crossfade: one mixer, no
      second canvas, `data-avatar-anim` unchanged, no poster.
