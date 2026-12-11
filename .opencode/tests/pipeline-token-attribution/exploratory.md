# pipeline-token-attribution — Exploratory

Unscripted probes for the tester. A confirmed finding **promotes** to `functional.md` as a new `F-`
row (keep the origin note). Probe beyond the script — the rows below are prompts, not cases.

## The record and its three states

- What happens to a record whose `session` is a **whitespace-padded** or **empty-string** value — is
  it refused by the writer, or does it reach the report as an id that can never match a span? (A
  whitespace-carrying id is a silent zero-attribution.)
- Two settles for the same role: the second names a **different** id, then the **same** id. Read
  both outputs — which is refused, which is a NO-OP, and does either write a second `dispatch.session`
  event?
- A settle for a role with **no** record: does it refuse **by name**, mirroring
  `dispatch-superseded`, or does it create a record (a record asserting a dispatch that never
  happened)?
- A settle against a **`legacy`** record: does it refuse with a message naming the missing field, or
  does it silently write an id into a record whose session was never captured? Then a **re-dispatch**
  over that same role: does it overwrite the legacy record cleanly (the documented recovery), or does
  the two-write path leave a half-settled record?
- `--session-id` supplied **without** a value, and `--session-id ""`. Neither may produce a record
  whose session is blank.
- `--session-id legacy` typed by an operator: is it refused as a reserved read-side literal, or does
  it become a writer-emitted `legacy` (which would make a derived absence indistinguishable from a
  real session id)?

## The report

- An issue with **no** `.opencode/tmp/<n>/` directory at all: does `--action tokens --issue <n>`
  print `no dispatch records (.opencode/tmp/<n>/ absent)` with every bucket `absent` (never `0`),
  refuse, or crash? The absence must be a named reading, not an error and not a zero.
- A **corrupt** record (truncated JSON) in the scratch dir: is it counted in `unreadable: N (roles…)`
  with its role named, and do its valid neighbours still list? (F-18 is the scripted form; probe what
  happens with **two** malformed files and with a malformed file whose name carries an unknown role.)
- A **`legacy`** record (six fields, no `session`) beside a `session: "unattributed"` record: do the
  two read `reason=legacy` and `reason=declared` respectively, and can a reader tell them apart from
  the bucket line alone? A report that prints one shared reason has collapsed the two absences.
- A `legacy` record and a `pending` record side by side: neither may appear in `attributed`, and the
  `pending` count must not absorb the legacy one (they are different claims: "not settled yet" versus
  "never captured").
- `--json` on `tokens`: is the shape machine-readable and does it keep `absent` as a literal rather
  than `null` (a `null` reads as "no data" and a `0` as "nothing spent" — both are the conflation
  the AC forbids)?
- The report run against a record whose `phase` is the empty string (a legacy record): which bucket
  does it land in, and does the `(role, phase)` pair still render?
- `--all` with a large number of issue directories: is the output bounded, and does it name the
  issue each record belongs to?

## The store read

- The recipe with the fragment pasted but the **window widened** to a year: do the sums grow
  proportionally, or does the join silently narrow to the fragment's sessions?
- A session id recorded on a **dispatch of another spec** that happens to appear in this spec's
  store: it must land in that other spec's bucket, never this one.
- The remainder leg when the window's `fredo.llm` count is **0**: quote the three numbers and check
  the identity is not satisfied by zero-equals-zero.
- `PG_PASSWORD_SOURCE=` channel on the store read: does a `fallback` channel read the same numbers as
  `keychain`, and is the difference disclosed rather than silently substituted?

## Sequencing and honesty

- What does the report read when the store is reachable but the **round's sessions emitted into a
  different env** (spans absent)? The buckets must read `absent`, not `0`, and the evidence must say
  which env's manifest was read.
- Re-run the whole read after an agent turn: are the previously-read buckets a **prefix** of the new
  ones (monotone), or can a bucket shrink? A shrinking bucket means the window or the join is not
  stable.
