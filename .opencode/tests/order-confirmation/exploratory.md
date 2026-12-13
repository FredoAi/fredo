# order-confirmation — Exploratory

> Unscripted probes on the run confirmation. A confirmed finding **promotes** to `functional.md`.

- Drive a run whose steps are long enough to overflow the dialog. Read the consequence block and the
  step list with the payload group present and absent: does anything clip, or does the dialog grow past
  the viewport with the confirm control unreachable?
- Drive a run of **8** steps and read the dialog at 100 % zoom and at the smallest window size the
  product supports: is the confirm control still reachable by keyboard, and does the step list scroll
  INSIDE the dialog rather than pushing the controls off-screen?
- Drive a run whose bound target is an installed app open in its own window, then move Fredo. Does the
  dialog's target re-read to the new instance (it must NOT — the target is the run's), and does the
  target text stay the datum the user confirmed?
- Drive a run containing an action whose label is empty-ish (whitespace padded) — is the label
  trimmed in the row and in the accessible description, and does the verb sentence read sanely?
- Open the run dialog with a screen reader's reading order in mind: does the accessible description
  read the consequence sentences BEFORE the confirm control, and does it include the bound target?
- Cancel with Escape while the step list is scrolled. Does the cancel still register (the Escape
  handler must not be swallowed by the scroll container)?
