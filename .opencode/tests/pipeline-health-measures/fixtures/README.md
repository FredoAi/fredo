# pipeline-health-measures — fixtures for the #3592 family rollup

Durable, non-draft INPUT artifacts for the `families` read (`--token-export <path>`,
Recipe 18f in `.opencode/skills/telemetry-query/SKILL.md`). They are **inputs**, not
evidence: the evidence is the posted `## Tests Runs` verdict that quotes the command
and its output. Read at tip `f4f071291160724defed9a6ad68db4cc95788642` (provisional).

## The session-id contract (the coupling the fixture store must honour)

The family token join matches an export row's `session_id` to a member's **dispatch
record** by exact string equality. A dispatch record lives at
`.opencode/tmp/<member-id>/dispatch-<role>.<stream>.json` (`app/dispatch.rs`) and its
`session` field is the join key (`app/dispatch.rs:67-84`). A **legacy** role-keyed
`dispatch-<role>.json` is still read and projects `stream = "default"` (Spec #3613 — the
fixture files below use that legacy name and therefore read as `stream = "default"`).

**`FREDO_MOCK_STORE` does NOT redirect that path** (`app/metrics.rs:193-204` redirects the
RECORD root only; `dispatch_dir` is `project_root()/.opencode/tmp/<id>` at
`app/dispatch.rs:139-141`). A fixture that plants only a record and no dispatch file under
`.opencode/tmp/<id>/` will therefore read **zero attributed sessions** and its token figures
will read `absent` — a false negative of the fixture, not of the read. The `families` fixture
helper must create BOTH: the record under `<FREDO_MOCK_STORE>/state/issues/<id>.jsonl` AND the
dispatch file(s) under the real `.opencode/tmp/<id>/`, and must sweep `.opencode/tmp/<id>/`
in its `finally`.

The fixture ids below are `>= 900000` (the harness convention: ids `0`/`633` are
excluded by name). Session ids are FIXED so the export fixtures match deterministically:

| fixture id | role file | session id |
|---|---|---|
| 900010 | `dispatch-developer.json` (legacy role-keyed → `stream = "default"`) | `sess-fam-900010-dev` |
| 900011 | `dispatch-ui-ux-expert.json` (legacy role-keyed → `stream = "default"`) | `sess-fam-900011-ux` |
| 900012 | `dispatch-qa-expert.json` (legacy role-keyed → `stream = "default"`) | `sess-fam-900012-qa` |

A dispatch record's minimal shape: `{"role":"developer","stream":"default","target":"f4f07129",
"branch":"spec/900010","phase":"implementation","round":1,
"recordedAt":"2026-01-01T00:00:00+00:00","session":"sess-fam-900010-dev"}` (the `stream` key is
optional on a legacy record — an absent `stream` reads as `"default"`).

## The export fixtures

| file | what it drives |
|---|---|
| `families-export-matched.json` | 4 parsed rows / **3 matched**, one row (`sess-other-spec`) deliberately NOT a family session. Sums over the matched sessions only: input 1500, output 600, reasoning 150, cost 1.80. A defect that sums the whole file reads input 101499 — the population-leak discriminator. |
| `families-export-unmatched.json` | 1 parsed row / **0 matched** -> `tokens.state: "absent"`, all four figures `null`, `per_story_point` unmeasured, exit 0. |
| `families-export-unreadable-row.json` | 3 parsed rows, **2 unreadable** (row 1 has no `session_id`, row 2 has a blank one), **1 matched** -> `token_export_unreadable: 2` surfaced, never dropped; `tokens.state: "present"` from the single good row (input 1000). |
| `families-export-object.json` | a JSON **object**, not the accepted bare array -> refused by name, and the report does **not** print (a supplied-but-wrong artifact is a caller error, distinct from "no artifact"). |

The `absent`/unreadable-path arm needs no fixture file — pass a path that does not exist.
