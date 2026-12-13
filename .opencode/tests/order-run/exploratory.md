# order-run — Exploratory

> Unscripted probes for the run gate/dispatcher/record. A confirmed finding **promotes** to
> `functional.md`. Probes run last, so a probe result is never a row's evidence.

- Drive a run of **8** steps (`ORDER_RUN_MAX_STEPS`) where step 8 trips the installed beacon's size
  bound. Is the halt attributed to step 8 with `report-oversize`, and does the record still carry 8
  entries (a truncation must not silently shorten the record)?
- Drive the SAME selection twice inside one turn with DIFFERENT args. Does the run treat them as two
  steps (two entries, one gate) or does the second displace the first (the retired funnel's
  behaviour)? Record which, because a displacement is the funnel surviving under a new name.
- Drive a run while the user moves Fredo off the placement mid-flight. Does the settle still arrive
  once and name the ORIGINAL app, and does the record read `null` afterwards (R-RUN-4)?
- Drive a run whose step 1 is `read` and step 2 is `destructive`, and confirm the dialog twice in a row
  (two clicks). Does the second click mint a SECOND grant and re-run the destructive step? (A double
  mint is the standing-grant facility the authority design refuses.)
- With the lever ARMED but the script file ABSENT, call `order_skill_lever_take`: does the turn settle
  with `orderRunNothingToDoReply` (a named absence) rather than an empty success?
- Emit `llm-error` instead of `llm-done` after two selections. Does the run settle as failed/halted
  with the entries it attempted, or does it leave the record `running` forever?
