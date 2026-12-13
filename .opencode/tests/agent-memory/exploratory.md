# agent-memory — Exploratory

Unscripted probes for the **agent-memory store (M1)** — the failure surface the plan's rows do not
grade, written as PROMPT LINES rather than as cases. A probe here has **no invented expected value**:
you observe, record what happened, and promote a confirmed finding into `functional.md` as a new
`F-` row (keeping the origin note). A probe that turns out to be a product defect is recorded with
the observation, not converted into a FAIL against an acceptance criterion the plan never wrote.

> **Verification policy: live** — every probe below needs the running app plus a store read.
> Environment, ports and safety per `smoke.md`'s header (dev-env lever only; never a bare
> `postgres`/`pg_ctl`; never guess a port).
>
> **Every probe must record:** the session id(s) used, the exact ledger/command run, the SQL read,
> and the observed result — including "nothing observed", which is a reading, not a null result.
>
> **HD-2 amendment (2026-11-26).** The `source_span_ids` intro was re-cut (the `group` argument no
> longer exists — ST-4 issues its own read), the stale "the session's own span is always a candidate"
> claim was replaced (the injected fixture's span is a TOOL op, and an IPC-only session correctly
> **refuses**), the `Timeout` probe no longer implies the span path can reach it, and a new
> **running/ended boundary** section was added — the highest-value probes here, because the naive
> version of ST-7 silently marks every in-flight session complete on its first export.
>
> **Path re-point (2026-12-13, no probe re-cut).** The classifier and its rules moved into the
> `telemetry-domain` crate: `crates/telemetry-domain/src/{attrs.rs,rows.rs,merge.rs,event.rs}` and
> `crates/telemetry-domain/src/classifier/{mod,agent,session,turn,tool,relationship}.rs`;
> **`infrastructure/rtdb/ingest.rs` no longer exists**. Probes below cite current paths; a line
> number not re-read carries *verify against main at implementation time*.

## The `source_span_ids` join — owned rule, still the riskiest piece

The plan requires every `source_span_ids` member to resolve in `telemetry_spans`, and no canonical row
persists a span id, so the projection JOINS cluster rows back to spans. **The rule is owned** (ST-4's
`source_span_ids_for(canonical, session_id) -> Result<Vec<String>>` — its **own** `begin_read_only` read:
JOIN `session_id` + `start_time_ns` consuming `rtdb/backfill.rs:351-377`'s predicate, **then** a
session-level span fallback, **then** a **refusal**; ordered by `(start_time_ns ASC, span_id ASC)`,
deduped, capped at `SOURCE_SPAN_IDS_CAP` = 64). **The `group` argument from the earlier draft does not
exist** — `RollupToolRow` carries no `started_at_ns` (`session_rollup.rs:144-150`), which is why ST-4
issues its own read. The probes below test the rule's EDGES rather than its existence:

- **Same-nanosecond collisions.** Drive two spans of one session starting at the same nanosecond.
  The plan's stated behaviour: **both ids are emitted** (dropping a real span would make the array
  incomplete), ordered by `span_id ASC` for determinism. Probe whether that holds, and whether the
  pair stays stable across a re-run. A same-ns pair emitting both ids is a **correct pass** — do not
  score it as a one-to-one mismatch.
- **The fallback vs the join.** Drive a session whose rows have **no** `started_at_ns` (the IPC shape)
  but whose spans exist. The plan says the **session-level span query** fills the array. Probe which
  leg actually produced the ids, and whether every one still resolves. **Note the correction the
  earlier text got wrong:** the injected fixture's `fredo.tool.read` span is a TOOL op, so it is never
  "the session's own span" — a probe that assumes that describes the wrong mechanism.
- **The refusal boundary.** Drive a session with **no spans at all** and an attributable project.
  The plan says the projection **refuses** and logs, writing no row. Probe whether any `'{}'` or NULL
  array reaches `memory_records` (it must not), and whether the refusal names a RULE rather than
  content. `functional.md` F-19 grades this; the probe asks what an operator actually sees.
- **Composite / re-keyed rows.** Drive a parent session with an `@`-subagent child so the classifier
  copies child rows under the parent key with `parentSessionId` + `compositedChildSessionId` stamps.
  The plan says the chat arm's `COALESCE` resolves them to the **child's** spans and dedup collapses
  the parent-keyed copy. Probe whether a parent episode cites the child's spans (expected) or the
  parent's, and whether every id still resolves.
- **Subagent children.** Ask whether a child session reaching terminal produces its OWN episode and
  whether that is intended, or an unintended duplicate of the parent's memory. The plan says a
  parent's array is the union of its own spans plus those of the child rows it composited.
- **A session with ZERO chat/tool rows but WITH a session span.** The plan's session-level fallback
  should still fill the array. Probe it: a refusal here (no memories) is correct behaviour only if no
  span exists at all — if a session span IS present and no row appears, that is a genuine defect.
- **The cap boundary.** Drive a session with more than `SOURCE_SPAN_IDS_CAP` candidate spans. Ask
  whether the truncation is stable across a re-run (it must be — the cap is on the ordered select)
  and whether the retained subset still all resolve.

## HD-2 — the running/ended boundary (the highest-value probes in this file)

ST-7 derives a session row's terminal state from span timing, and the naive version of that fix marks
**every in-flight session complete on first export** (an unended `uint64` serializes as `"0"`, and a
presence test reads `"0"` as present). `functional.md` F-18 grades the two-phase control. These probes
ask what the boundaries actually do:

- **The three not-completed forms.** Post a session span with `endTimeUnixNano` absent, with `"0"`, and
  with a non-numeric value (e.g. `"abc"`). All three must read `state='init'` and start no projection.
  Probe each **separately** — a guard that handles `"0"` but not an absent key passes F-18 and still
  fails on a provider that omits the field.
- **A session exported repeatedly before it ends.** A real `BatchSpanProcessor` exports on a cadence
  (`DEFAULT_BSP_SCHEDULE_DELAY_MS`, 1000 ms), so an in-flight span may be exported several times. Ask
  whether the episode count stays 0 across ALL of them, and whether the row's `state` never flickers to
  `response` and back.
- **A session that ends but whose chat/tool spans arrive later.** Ask whether the episode written at
  the terminal transition is missing the later content — and whether that matches the documented
  behaviour (the read is persisted ∪ overlay) or is a silent truncation. Probe what the overlay does
  for rows that do not exist yet at all.
- **An `Error`-status session span.** ST-7 does **not** derive `Error` from span status (a named
  follow-up). Probe what a span with `status.code = ERROR` produces: `Response` (the timing rule
  ignores status) or something else. Record the observation; do not score it as an AC failure — no AC
  asks for span-status-derived `Error`.
- **Two terminal signals for one session** (e.g. a re-export and a late IPC `--state response`). Ask
  whether a second episode appears; the occurrence key should absorb it.

## Trigger and dedup edges

- **A session that goes terminal TWICE.** Drive `--state response` twice for one session (same id,
  fresh correlation ids). The plan claims `record_id` makes this a no-op. Verify by counting rows, and
  probe the harder variant: terminal once as `response`, then again as `error`. Ask whether the
  second terminal state mints a second episode or is absorbed — the plan does not say.
- **An out-of-order trigger.** Drive the terminal row BEFORE injecting the session's spans, then
  inject. Ask whether the episode was written with empty/partial provenance and never repaired. (The
  plan's ordering argument assumes the session span completes last.)
- **A `Timeout` state.** `SESSION_ENDED_STATES` declares it, but **no shipped lever produces it** — not
  the CLI (`CliEventState` has four variants, no `Timeout`) and not the span path (`row_state_of` has no
  `Timeout` arm, `crates/telemetry-domain/src/classifier/mod.rs:532-539`; `rtdb/store.rs:254-261` only
  *parses* `"timeout"`). **HD-2 does not change this** — a completed span yields `Response`. Probe
  whether any path (a stale row read back, a hand-edited row, a future emitter) can produce
  `state='timeout'`, and whether the projection then fires. A trigger state nothing can reach is a
  latent row-narrowing hazard; record the observation, do **not** grade it either way.
- **A re-delivered span.** Re-inject an identical OTLP export (same `span_id`). Ask whether the
  episode's `source_span_ids` grows, duplicates, or stays stable.

## Project identity edges

- **A blank / whitespace `project.id`.** Emit `{"project.id":"   "}` and `{"project.id":""}`. The
  plan says a blank falls through to `project.directory`, then to `'unscoped'`. Ask which branch
  actually runs, and confirm no empty-string `project_id` is stored (`NOT NULL` alone would accept
  one — the trap the plan names).
- **Two worktrees of ONE repository.** Drive sessions from two `git worktree`s of the same repo. Ask
  whether they resolve to the same `project_id` (probably correct) or two — and, critically, whether
  the answer is STABLE across sessions rather than dependent on which field the plugin happened to
  emit (`project.id` vs `project.directory`). This is the AC-5 risk the plan defers to ST-0.
- **A session with BOTH fields present but disagreeing.** Emit `project.id` = A and
  `project.directory` = B. Ask which wins and whether the loser is recorded anywhere (it is not, per
  the resolution rule) — an operator may later be unable to explain a memory's scope.
- **The plugin's opt-out path.** With `FREDO_TELEMETRY=0`, ask whether the project-identity emission
  is fully suppressed (AC-5 must be additive only, `index.ts:324`) and whether any new attribute
  leaks onto a span/log on the opt-out path.

## Availability and failure

- **The projection runs while PostgreSQL is briefly unavailable.** Stop or restart the cluster (via
  the dev-env lever, never a raw `pg_ctl`) with a session's terminal row in flight. Ask: does the
  projection's error path log-and-continue, does the terminal `agent_session_rows` row stay durable
  and readable, and does the shared pool recover for the next writer — or does the failure poison the
  pool? (F-13 grades the structural half; this probe asks what a real outage looks like, since no
  in-session error seam exists — the Architect confirmed the static/unit pin and added an ST-5 non-goal
  against reintroducing a failure-injection seam.)
- **Pool saturation during a burst.** Push a burst large enough to occupy every pool connection while
  a projection is in flight. Ask whether the projection's acquire is bounded (`PG_POOL_ACQUIRE_TIMEOUT`,
  5 s), whether the ingest path stalls, and whether the bounded acquire surfaces as a logged warning
  or a silent drop.
- **A secret shard across the template boundary.** Split a credential-shaped value so the template
  carries part and the excerpt the rest. The gate must catch it on whichever field carries it — probe
  the shard that lands ONLY in `text` and the one that lands ONLY in `source_excerpt`, and check that
  the refusal log names the rule and never the value.
- **A `source_excerpt` at the truncation boundary.** Land a user message one character either side of
  `EXCERPT_MAX_LEN`. Ask whether the boundary splits a multi-byte character into invalid UTF-8 (an
  INSERT would fail) and whether the excerpt stays a verbatim prefix in both cases.
- **A memory whose provenance is later pruned.** After 7 days (or by forcing the retention sweep),
  `SpanStore::delete_expired` removes the spans an episode cites. Ask what a later read shows: a
  dangling array with no signal, or a recorded `source_evicted_at` stamp. #3143 inherits this
  question; record what the shipped code does with it today.

## What NOT to do

- Do not treat a probe as an acceptance criterion. A probe has no PASS/FAIL; it produces an
  observation and, if confirmed, a promoted `F-` row.
- Do not improvise a new join/derivation to stand in for F-1's provenance half — the rule is ST-4's
  (`source_span_ids_for`, with its pin). A probe may DESCRIBE a discrepancy against that rule; it may
  not substitute a hand-rolled derivation for the committed one.
- Do not write to `telemetry_spans` or `memory_*` through SQL: `telemetry-query` refuses DML by
  design, and the store's delete is reachable only through the integration suite.
