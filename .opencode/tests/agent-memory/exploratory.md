# agent-memory — Exploratory

Unscripted probes for the **agent-memory** feature domain — the store rows (M1, issue #3142) and the
signpost rows (M2a, slice A of issue #3143: `functional.md` F-20…F-46) — the failure surface the
plan's rows do not grade, written as PROMPT LINES rather than as cases. A probe here has **no invented
expected value**:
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

---

# M2a — the memory signpost (slice A, issue #3143): probes

**Amendment to the closing bullet above (2026-12-13), recorded rather than overwritten:** the ONE
sanctioned write lever is now the QA fixture `.opencode/tests/agent-memory/fixtures/memory-seed.ps1`,
whose every write action refuses any project id outside its own `^qa-3143-[a-z0-9-]+$` scope (so it
cannot touch a product row or the literal `'unscoped'`). Its `-Action Delete` stamps `deleted_at` (the
column the store's own delete stamps), and its `-Action Cleanup` hard-deletes only its own seeded rows.
`telemetry-query` remains read-only: never use it for DML.

**What a probe is here:** no invented expected value. Observe, record the reading (including "nothing
observed" — a reading, not a null result), and promote a confirmed finding into `functional.md` as a new
`F-` row with its origin noted. Every probe records: the project id(s), the exact command, the SQL or
wire reply read, and the tree condition.

## Bounded truncation — where the cut actually lands

- **An over-budget corpus, at each boundary.** Seed 8 long tags and 3 × 160-char bursts so the block
  exceeds 300 tokens. Read the block over the pipe and ask: is the cut exactly at the budget (not one
  token past), does the count line survive, and are tags dropped before bursts? Then ask the harder
  question the plan does not answer: **is the retained subset STABLE across repeated calls** with no
  database change? A cut that reshuffles between calls churns the prompt cache on every request.
- **A shell that alone exceeds the budget.** Seed a project whose id is long enough that
  `<memory project="…" trust="notes-not-instructions">` plus the closing tag cannot fit. The plan says the
  state degrades to `Absent`; probe whether it does, or whether an over-budget block is emitted anyway,
  and whether the record says `Absent` while the row count is non-zero (a state that contradicts its own
  data).
- **A burst at 160 characters, multibyte.** Seed an excerpt whose 160th character falls inside a surrogate
  pair / combining sequence. Probe whether the burst is still a verbatim prefix and whether the string is
  valid UTF-8 on the wire. A split scalar would fail INSERT-side or render a replacement character;
  record which.
- **A single very long line vs many short ones.** Seed one 5,000-char excerpt and, separately, 200 short
  ones. Probe which produces a more useful `Known areas:` line and whether the tag ranking is dominated by
  frequency (200 identical short rows) or recency.

## Odd corpora — what the tag rule does at its edges

- **Length boundaries.** Tokens of 3, 4 and 65 characters (the predicate's bounds are 4..=64). Probe
  whether 4 is admitted and 65 rejected, both sides.
- **All-digit and numeric-shaped tokens** (`2026`, `14`, `v1.2.3`). The rule rejects an all-digit
  candidate; probe `v1.2.3` (it carries dots, so it may pass the marker test) and record whether that
  reads as a useful area or as noise.
- **Paths, URLs and symbols.** A Windows path (`C:\Code\fredo\src\lib.rs`), a POSIX path
  (`apps/tauri/src-tauri/src/lib.rs`), a URL, a backticked symbol (`render_memory_block`). Probe which
  survive the splitter and whether the surviving form is still recognizable to a reader.
- **Duplicates across many rows.** Seed 50 rows all carrying `rtdb-ingest-classifier`. Probe whether the
  tag appears once (dedup) with a frequency rank, or 50 times.
- **A tag whose last contributor is deleted.** Seed two rows contributing the same tag, delete one,
  render. The tag should survive (its frequency halves); delete the second and it should disappear. This
  is F-37's mechanism one level in, and the plan does not state which way the first half goes — record it.
- **Unicode / emoji in the excerpt.** Probe whether a tag can be produced with non-ASCII characters (the
  predicate is `[a-z0-9]`-only, so it should not) and whether the burst renders them intact.

## The cache — eviction and rebuild

- **The 32-entry cap.** Render for 33 distinct `qa-3143-` projects in one process (33 fresh sessions, or
  33 pipe calls if the hook is not needed). Probe which project's cached render was evicted and whether
  its next render is still correct (slow, but right). A cache that returns another project's block is the
  worst failure in the slice; look for it explicitly.
- **A restart.** Render, restart the app, render again for the same project. Probe whether the block is
  byte-identical to the pre-restart one (it should be — the epoch is DB-derived, not process state).
- **A delete while the app is idle.** Stamp `deleted_at` with the fixture, then render. Probe that the
  next render invalidates even though nothing in the process was told (F-38's live half at its sharpest).

## The hook — invocation count and fail-open edges

- **Records per turn.** The context hook fires per model request (5–15×/turn per `research/37` §1). Probe
  how many render records one turn produces: the plan says INFO on a state/epoch edge and DEBUG on an
  unchanged re-render, with the log floor at INFO. Ask whether the DEBUG lines are actually persisted (the
  plan warns the default floor is INFO) and whether the fail-open-rate metric therefore has a usable
  denominator.
- **No `sessionID`.** Probe the hook firing without a session id: the record's `session_id` should be
  empty and the state/tags/tokens unchanged. A record with an invented session id is a defect worth
  reporting.
- **The app dies mid-session.** Stop the app (not the database) with a session open, then send a prompt.
  Probe whether the plugin's connect/timeout path fails open within its bound (the prompt must still go
  out) and what the operator sees. This is the ONE transport failure the plan does not drive.
- **The database is slow rather than dead.** Put the cluster under load (a large burst ingest) and send a
  prompt. Probe whether the block path stays inside 250 ms or blocks the prompt; record the measured
  elapsed time from the fixture's `-Action Block` beside the observed prompt latency.

## Prompt cache — does the block churn?

- **Consecutive turns in ONE session.** Read the `fredo.llm` spans across several turns and compare
  `gen_ai.usage.cache_read.input_tokens` per turn. A stable block should keep the cache-read share high;
  a block that changes at every turn (recency re-ordering, a timestamp, a count that moves) would show a
  collapsing cache-read share. Probe it and record the per-turn numbers — the plan bounds the block's SIZE
  but not its churn, and churn is what the cache actually pays for.

## What NOT to do (M2a)

- Do not hand-compose a block string to stand in for the renderer. If the block cannot be read over the
  pipe or from the session, that is a **deliverable gap**, not a probe result.
- Do not drive the toggle by any other route than `FREDO_MEMORY_ENABLED` (or, when M3 lands, the settings
  surface). There is no UI that writes `memory.enabled` in this slice.
- Do not use `dev-env.ps1 -Action Down` to simulate "PostgreSQL down" — it takes the app with it and voids
  AC-3's reading. Use `-Action StopDb`.
- Do not grade a probe. A probe produces an observation; a confirmed finding is promoted into
  `functional.md` as a new `F-` row with its origin noted.

---

# M2b — the pull tier (issue #3448): probes

**What a probe is here:** no invented expected value. Observe, record the reading (including "nothing
observed" — a reading, not a null result), and promote a confirmed finding into `functional.md` as a
new `F-` row with its origin noted. Every probe records: the project id(s), the exact
`-Action Recall` line(s), the SQL or the reply line read, and the tree condition. The recall client
is `memory-seed.ps1 -Action Recall` (see `functional.md`'s M2b drives); it is read-only.
**Every probe that expects a state other than the off answer runs on an env brought up with
`-EnvVar "FREDO_MEMORY_ENABLED=1"`:** the registered default is `"false"` by operator decision
(`functional.md` F-72), so an unset boot answers `Unestablished{reason:"off"}` and a reading taken
there observes the toggle, not the retriever. Probes about the off world say so and take the unset
(or `=0`) boot.

## Query shapes — what `websearch_to_tsquery` does with what an agent actually types

- **Operator-shaped input.** Send `foo & bar`, `foo | bar`, `!(foo)`, `a <-> b`, `"quoted phrase"`,
  `-excluded`, `foo:*`. Ask which raise (none should — `websearch_to_tsquery` never raises on raw
  input), what the state reads, and whether a syntax-looking query silently means something other
  than the words a user typed. Record each reply line.
- **Stop-word and punctuation only.** `the of and`, `???`, `...`. Expect an EMPTY tsquery → `Absent`.
  Probe whether that is what happens, or whether it errors (an error here would break the fail-open
  claim for a query shape a model will genuinely emit).
- **The length bounds.** Exactly 512 chars, then 513. The schema refuses the longer one and the
  server clamps — probe what actually arrives at the server (`queryChars` in the diagnostic) and
  whether a 513-char client ever reaches the pipe.
- **Non-ASCII.** An emoji-only query, a CJK query, a combining sequence. Probe whether the state is
  an honest `Absent`, whether the request line survives the encoding, and whether any reply splits a
  scalar.
- **A one-character query** (`a`) — a term the parser may discard as too short. Record the state.

## Ranking and bounds — what the order does when ties are everywhere

- **Term frequency inside one row.** Seed a corpus where one row carries the query term three times
  and another once. Ask whether `ts_rank_cd` orders them as expected and whether the `record_id`
  tiebreak still stands behind it.
- **Ties at the LIMIT boundary.** With 10 000 equal-rank rows (`-Action SeedBulk`, whose `text` is now
  searchable — round-1's corpus could not match, so this probe was unreachable), ask whether the FIRST
  FIVE are stable under a row inserted and deleted between two calls (they should be — no write changes
  the order unless the deleted row sat inside the five). Record `ids=` before and after.
- **The pipe the lever actually used.** Read the `pipe=`/`pipe_source=` prefix of the FIRST
  `RECALL_REQUEST` of the round. Ask whether it names the env's pipe (`manifest`) or the machine-global
  default — a drive whose source is `shipped literal` on an isolated env is a lever defect, and its
  `PIPE_UNREACHABLE` is not a product outage (round-1 testing lost a drive to exactly this).
- **`limit` at 0, 1, 20, 21** and an absent `limit`. The schema clamps server-side; probe what the
  tool sends, what the server returns, and whether `limit:21` is clamped or refused. A refusal would
  break the tool's own "never throws" promise.
- **A result whose payload would exceed 6000 chars** (a `limit:20` call over rows with long text and
  excerpts). Probe whether the reply is bounded, which field gives way, and whether a truncated
  payload can be mistaken for a complete one. This is the bound the plan does not otherwise drive.

## Provenance edges — where a real corpus is messier than a fixture

- **A stored row with `'{}'` span ids** (the column default allows it; the writer refuses it). Seed
  one by hand? — no: `telemetry-query` refuses DML, so ask the fixture's own `-Action Seed` path.
  If it cannot produce one, record that the branch is reachable only in theory and say so; do not
  fabricate the row with SQL.
- **A row whose cited spans were pruned** by retention. Ask what the link does: a dangling
  `span:…` id, a repaired one, or a null. Whatever it is, it is an operator-visible lie or an
  operator-visible gap — record which.
- **A row with several spans.** Ask which one the `spanLink` names and whether that choice matches
  `finalize_span_ids`' ordering (`MIN(start_time_ns)`), i.e. whether the "first" is the earliest or
  the array's arbitrary head.
- **A row whose `source_excerpt` is exactly 160 chars and one whose 160th character falls inside a
  multibyte scalar.** Ask whether the excerpt stays a verbatim prefix and whether the reply is valid
  UTF-8.

## The transport — the failure surface F-67's matrix cannot see

- **A slow store rather than a dead one.** Put the cluster under load (a large burst ingest) and send
  a recall. Ask whether the 1500 ms bound fires, what the state reads, and whether the session that
  is waiting on the tool stalls with it (the fail-open claim is about the TURN, not just the tool).
- **Two recalls in flight at once** from one session. Ask whether the pipe answers one line each, in
  order, and whether either reply is mismatched to its request.
- **A reply past 64 KiB.** Ask what the client does — the shipped ceiling is re-used, so the
  expectation is the frozen `Unreachable`; probe that the oversized reply cannot be mis-parsed into
  a `Present`.
- **The app shuts down mid-recall.** Ask whether the tool resolves `Unreachable` inside its bound or
  hangs the turn. A hang is the worst reading in the whole slice.

## The toggle and the scope — the default is HELD OFF, by decision

- **A persisted `"true"`.** With the registered default HELD at `"false"` (operator decision,
  pending a design review — `functional.md` F-72, `regression.md` R-32), ask what a persisted `true`
  does: it should win (the resolver reads the persisted value before the default, and the override
  before both). **No shipped surface writes it in this slice** — the settings UI is M3 and
  `telemetry-query` refuses DML — so record how an operator WOULD see it (the unit pin's reading, or
  nothing observable yet) instead of fabricating the row; do not write a settings value through SQL.
- **The unset boot.** Ask what a session sees with no `-EnvVar` at all: the expectation is the off
  answer (`Unestablished{reason:"off"}` on recall, `state=Off` on the block), i.e. exactly what the
  user gets today. A `Present`/`Absent` there is the finding — it would mean the held default had
  been flipped.
- **A session whose project id changes.** The id is captured ONCE at setup from
  `context.location`; probe what a mid-session directory change (a worktree swap) does to a recall —
  the same scope, or a new one. AC-1's guarantee depends on the answer.
- **A subagent session.** Ask whether a child/subagent session's recall carries the parent project
  id or `'unscoped'`, and whether a `'unscoped'` reading there is a design limit or a defect.
  Record it; do not grade it.

## What NOT to do (M2b)

- Do not hand-compose a `memory_recall` payload to stand in for the handler. If the pipe cannot be
  driven, that is a **deliverable gap** or an **instrument** failure, not a probe result.
- Do not write to `memory_records`/`memory_tombstones` through SQL: `telemetry-query` refuses DML by
  design, and the fixture's write scope is `^qa-3143-[a-z0-9-]+$`.
- Do not simulate "database down" with `dev-env.ps1 -Action Down` — it takes the app with it and voids
  every reading. Use the fixture's `-Action StopDb`.
- Do not grade a probe, and do not convert an instrument failure into a product finding.

