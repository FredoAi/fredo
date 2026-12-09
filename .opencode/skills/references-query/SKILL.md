---
name: references-query
description: Retrieves ONE guardrail record, or the records matching a pattern, from the pipeline reference store (`docs/agentic-pipeline/playbooks/references.md`), with a hard response cap. Use when a playbook or a `G-NNN` citation needs its record, when looking up a known failure mode by id, or when searching the store by pattern — never read `references.md` end-to-end, because no mode of this skill does that.
---

# References Query — bounded retrieval from the guardrail store

## What this skill does

The pipeline's shared knowledge base is ONE document, `docs/agentic-pipeline/playbooks/references.md`,
holding every `### G-NNN: slug` guardrail record. It is multi-megabyte and it grows on every
curation pass, so **reading it whole is not a lookup** — it is the most expensive thing an agent can
do at wake, and the store's own header forbids it.

This skill is the bounded route. It answers three record-shaped questions and nothing else:

| Mode | Question it answers |
|---|---|
| `-Index` | which records exist? (id, slug, line range — plus the record count) |
| `-Id G-NNN` | what does THIS record say? |
| `-Grep "<regex>"` | which records mention this pattern? |

The store path is **resolved by the script** — you never name it, and you never need it.

**Never read the store whole. There is no mode that does it.** The tool refuses a whole-store
request (exit 2, naming the allowed modes) rather than emitting one, and every answer is capped at
**32768 bytes** by default (**131072** is the absolute ceiling; anything above it is refused). When
an answer is cut it says so: `TRUNCATED: showing <X> of <N>`.

## When to use it

- **A citation needs its record.** A playbook, a plan, a verdict or a peer agent names `G-NNN` —
  retrieve that record by id instead of opening the store.
- **Looking up a known failure mode.** You know the failure class ("a pin that cannot fail", "a
  stale dispatch brief") and want the records that cover it — search by pattern.
- **Before asserting a rule exists.** If you are about to claim "the pipeline says X", fetch the
  record and cite it by id.
- **Do NOT use it to read the store end-to-end.** That request is refused by design, and no
  combination of modes reproduces it.

## Procedure / Steps

Run ONE mode per invocation. The script lives at `.opencode/scripts/references-query.ps1`.

### 1. Find the record — `-Index`

```
powershell -File .opencode/scripts/references-query.ps1 -Index
```

The **first** line is always the complete count (`INDEX: <N> records`), then one line per record:

```
G-572 silent_freeze_is_the_environment_before_the_spec L266-274
```

`L<a>-L<b>` is the record's line range (its heading through the line before the next heading). The
row list is expected to truncate at the default cap — the count line does not, which is exactly why
it comes first.

### 2. Read one record — `-Id`

```
powershell -File .opencode/scripts/references-query.ps1 -Id G-520
```

Prints that record's heading, its line range, then its body verbatim, and **stops at the line
before the next `### G-` heading** — no neighbouring record's text is ever included. An id that does
not exist exits **2** and names the id; it never falls back to a search.

### 3. Search by pattern — `-Grep`

```
powershell -File .opencode/scripts/references-query.ps1 -Grep "<regex>" [-Context N]
```

Prints `MATCHES: <N>` and then each matching record's heading, plus up to `-Context` body lines
(0 by default; when the match is in the body, the lines start at the matching line). A record
matches when its heading OR its body matches. **Zero matches is an answer, not a failure**: exit
**0** with `MATCHES: 0`. The regex is case-sensitive .NET regex — use `(?i)` for case-insensitive.

### 4. Bound the answer (optional)

```
powershell -File .opencode/scripts/references-query.ps1 -Index -MaxBytes 131072
```

`-MaxBytes` defaults to **32768** and may not exceed **131072**. A larger value is refused (exit 2),
not clamped — a silent clamp would make the caller believe it asked for something it did not get.

### 5. Cite what you retrieved

Cite the record **by id**: `G-520`, never by page, line or quotation. The id is the record's stable
identity; line numbers move as the store grows, and a quoted excerpt is not a citation.

## Examples

**"What does G-520 say about an assertion that cannot fail?"**

```
powershell -File .opencode/scripts/references-query.ps1 -Id G-520
```

→ `### G-520: assertion_observes_a_property_the_defect_also_satisfies` + `L807-821` + the record
body. Cite it as `G-520`.

**"Which guardrails cover the harness or the pins?"**

```
powershell -File .opencode/scripts/references-query.ps1 -Grep "harness" -Context 2
```

→ `MATCHES: <N>` then each matching record's heading with two body lines. If it truncates, lower
`-Context` (or narrow the pattern) rather than raising `-MaxBytes` past the ceiling.

**"Does a rule about stale dispatch briefs exist, and what is its id?"**

```
powershell -File .opencode/scripts/references-query.ps1 -Grep "brief" -Context 1
```

→ the matching headings give you the ids; follow up with `-Id G-NNN` on the one that fits.

**A whole-store request is refused, and that is the point:**

```
powershell -File .opencode/scripts/references-query.ps1
REFUSED: no mode given
REFUSED: allowed modes are -Index, -Id G-NNN, -Grep "<regex>" [-Context N]; response cap is 32768 bytes, absolute ceiling 131072 bytes; the whole store is never emitted.
```

Exit **2**, and not one byte of the store is printed.

## Refusals and exit codes

| Request | Result |
|---|---|
| `-Index`, `-Id G-NNN`, `-Grep "<regex>"` | exit **0**, bounded answer |
| `-Grep` with no matches | exit **0**, `MATCHES: 0` |
| no mode, or more than one mode | exit **2**, refused |
| `-All`, `-Whole`, `-Full`, `-Raw` | exit **2**, refused (whole-store request) |
| `-MaxBytes` above 131072, or not a positive integer | exit **2**, refused |
| an unknown argument, or an argument the mode never reads (e.g. `-Context` with `-Index`) | exit **2**, refused |
| `-Id` for an absent or malformed id | exit **2**, the message names the id |
| an unreadable store | exit **2**, the message names the path |
| an invalid `-Grep` regex | exit **2**, the message quotes the pattern |

A refusal never falls back to a default and never emits a partial store.

## Resources

- `.opencode/scripts/references-query.ps1` — the tool (read-only: it never writes the store).
- `docs/agentic-pipeline/playbooks/references.md` — the store. Do not open it to look for a rule;
  query it.
- `docs/agentic-pipeline/common-rules.md` — the pipeline process rules that point at this route.
- `.opencode/skills/pipeline-state/SKILL.md` — the state machine, whose `record-improvement` action
  is how a NEW record is allocated (a write path, not this one).
