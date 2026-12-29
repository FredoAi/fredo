# pipeline-health-measures — fixtures for the #3592 family rollup

Durable, non-draft INPUT artifacts for the `families` read (`--token-export <path>`,
Recipe 18f in `.opencode/skills/telemetry-query/SKILL.md`). They are **inputs**, not
evidence: the evidence is the posted `## Tests Runs` verdict that quotes the command
and its output.

## The committed fixture driver

`families-fixture.ps1` (in this folder) is the ONE committed driver for the `families`
fixture world — no per-round ad-hoc probe is needed. It plants BOTH roots, invokes the
shipped read with CWD at the repo/worktree root, prints the machine output plus
`EXITCODE=<n>`, and sweeps the store and both dispatch dirs in `finally`:

- the RECORD root under a throwaway `FREDO_MOCK_STORE` store
  (`<store>/state/issues/<id>.jsonl`);
- the dispatch records under `<root>/.opencode/tmp/936001/` and `936002/` for the
  `base` world;
- an export file `<store>/families-export.json` (the same three rows as
  `families-export-matched.json`).

```
powershell -File .opencode/tests/pipeline-health-measures/fixtures/families-fixture.ps1 `
    -Action <Run|Up|Down|SelfTest> [-World <base|extended|one>] [-Issue <N>] [-All] [-Json] `
    [-TokenExport <repo-relative path>] [-StoreDir <path>]
```

- `-Action Run` (default) — plant, run `rust-script .opencode/scripts/pipeline-state.rs
  --action families ...` with `FREDO_MOCK_STORE=<store>` and CWD at the repo/worktree
  root, print the output plus `EXITCODE=<n>`, sweep both roots in `finally`, exit with
  the machine's code. A bare `-Action Run` passes the planted export; `-TokenExport
  <repo-relative path>` overrides it (`--json`/`--issue <N>`/`--all` pass through).
- `-Action Up` — plant only; prints `STORE=`, `EXPORT=`, `DISPATCH_DIRS=`,
  `FREDO_MOCK_STORE=`.
- `-Action Down -StoreDir <path>` — sweep the store and both base dispatch dirs.
- `-Action SelfTest` — hermetic; prints `SELFTEST: PASS` (exit 0), `DRIFT: <detail>`
  (exit 1) when the driver's ids/sessions disagree with the shipped builder
  `New-MockHealthFamilyStore` (`.opencode/scripts/test-scripts.ps1:5806-5841`) or the
  committed export fixtures' matched session ids, and exit 2 when a dependency is
  missing or a dispatch dir pre-exists (naming the path — never clobbered).

Never run the driver and `.opencode/scripts/test-scripts.ps1` concurrently: the
harness's C-13 builder plants the SAME `.opencode/tmp/936001`/`936002` dirs (the
driver refuses rather than clobbering). Reachability: the tester and the qa-expert
hold `powershell -File .opencode/tests/*` (direct); the developer — and the other
wrapper holders — reach it through
`powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell -NoProfile -File .opencode/tests/pipeline-health-measures/fixtures/families-fixture.ps1 -Action SelfTest"`.

## The session-id contract (the coupling the fixture store must honour)

The family token join matches an export row's `session_id` to a member's **dispatch
record** by exact string equality. A dispatch record lives at
`.opencode/tmp/<member-id>/dispatch-<role>.<stream>.json` (`app/dispatch.rs:205-208`)
and its `session` field is the join key (`app/dispatch.rs:57-82`, `DispatchRecord`
`:84-107`). A **legacy** role-keyed `dispatch-<role>.json` is still read and projects
`stream = "default"` (Spec #3613 — the fixture files below use that legacy name and
therefore read as `stream = "default"`, `app/dispatch.rs:214-216,233-240`).

**`FREDO_MOCK_STORE` does NOT redirect that path** (`app/metrics.rs:238-249` redirects
the RECORD root only; `dispatch_dir` is `project_root()/.opencode/tmp/<id>` at
`app/dispatch.rs:200-202`, `project_root()` at `app/metrics.rs:206-208`). A fixture
that plants only a record and no dispatch file under `.opencode/tmp/<id>/` reads
**zero attributed sessions** and its token figures read `absent` — a false negative of
the fixture, not of the read. The driver plants BOTH roots and sweeps both in its
`finally`.

## The fixture-id namespace and the base world

The fixture ids are the shipped builder's `936xxx` allocation (the harness convention:
ids `0`/`633` are excluded by name) — a drift outside that namespace is refused, not
absorbed. Session ids are FIXED so the export fixtures match deterministically:

| fixture id | role file | session id |
|---|---|---|
| 936001 | `dispatch-orchestrator.json` (legacy role-keyed -> `stream = "default"`) | `ses_fam_936001` |
| 936002 | `dispatch-qa-expert.json` (legacy role-keyed -> `stream = "default"`) | `ses_fam_936002` |

The base record world matches the shipped builder: `936001` is the lineage root
(`revises:"none"`, `storyPoints:3`, planning @h0, `audit.verdict passed` @h4) and
`936002` revises it (`revises:"936001"`, `storyPoints:2`, planning @h1,
`audit.verdict passed` @h5) — ONE two-slice family keyed `revises:#936001`, story
points 3+2=5.

A dispatch record's minimal shape: `{"role":"orchestrator","target":"fixture",
"branch":"spec/3614","phase":"implementation","round":1,
"recordedAt":"2026-01-01T00:00:00+00:00","session":"ses_fam_936001"}` (the `stream`
key is optional on a legacy record — an absent `stream` reads as `"default"`).

The OTHER driver worlds are record-only (NO dispatch dirs): `-World extended` plants
`936301`/`936302`/`936303` (behaviour P: `featureLabels:"zulu,alfa"` /
`featureLabels:"alfa,zulu"` / `revises:"936301"`), `936310`/`936311` (Q),
`936320` (R, `featureLabels:"solo"`), `936330` (S, unlinked), `936340` (dangling
`revises:"936399"`), `936401`->`936402`->`936403` (chain) and `936411`/`936412`
(`featureLabels:"fam-alfa"`); `-World one` plants `936421` (`revises:"none"`, no
labels).

## The export fixtures

| file | what it drives |
|---|---|
| `families-export-matched.json` | 3 parsed rows / **2 matched** (`ses_fam_936001`, `ses_fam_936002`), one row (`ses_other_spec`) deliberately NOT a family session. Sums over the matched sessions only: input 1200, output 400, reasoning 100, cost 1.20; `rows_contributed` 2, `sessions_matched` 2, `per_story_point` 340.0 = (1200+400+100)/5. A defect that sums the whole file reads input 8977 — the population-leak discriminator. |
| `families-export-unmatched.json` | 1 parsed row / **0 matched** -> `tokens.state: "absent"`, all four figures `null`, `per_story_point` unmeasured, exit 0. |
| `families-export-unreadable-row.json` | 3 parsed rows, **2 unreadable** (row 1 has no `session_id`, row 2 has a blank one), **1 matched** -> `token_export_unreadable: 2` surfaced, never dropped; `tokens.state: "present"` from the single good `ses_fam_936001` row (input 800, `sessions_matched: 1`). |
| `families-export-object.json` | a JSON **object**, not the accepted bare array -> refused by name, and the report does **not** print (a supplied-but-wrong artifact is a caller error, distinct from "no artifact"). |

The `absent`/unreadable-path arm needs no fixture file — pass a path that does not exist.
