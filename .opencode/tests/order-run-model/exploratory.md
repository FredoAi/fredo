# order-run-model — Exploratory

> Unscripted probes on the run datum. A confirmed finding **promotes** to `functional.md` as a new
> `F-RM-n` row (keep the origin note). Probes are run only after the scripted rows, so a probe result
> is never mistaken for a row's evidence.

- Probe `runRiskOf` with a step whose declared `risk` is `'unknown'` (a record that BYPASSED
  registration — `classifyOrderAction`'s frozen fail-closed value). Does the run read `unknown`, and
  does `canRenderOrderRun` refuse it, or does one of the two paths treat an unclassified step as
  benign?
- Probe `runFingerprint` with steps whose `args` contain a value that differs only by surrounding
  whitespace (`"a"` vs `" a"`). Two runs that a user would call identical must not share a grant; two
  the user would call different must not collide — record which one this contract chooses and whether
  the choice is stable under key reordering.
- Probe the 8-step bound from both sides with an app that declares only ONE action: 8 steps of the
  same action. Is a run of 8 repeats lawful, and do the record's entries stay 8 (two identical steps
  must not collapse)?
- Probe `buildOrderRun` with an app id that is a BUILT-IN window label (`main`, `terminal`, `doom`).
  Is a run addressed to a window that declares nothing refused downstream (F-RUN-9) rather than built
  into a confirmable run?
- Probe the reserved lane directly: `fingerprintOrder(appId, '', {})` versus
  `runFingerprint(appId, [])`. If they collide, an empty run's fingerprint is shared with a
  constructed single-action invocation — record it as a finding against F-RM-2's disjointness claim.
