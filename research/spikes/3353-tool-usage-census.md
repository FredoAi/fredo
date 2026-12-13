# #3353 — per-role tool-usage census

**Question.** Does any of the 11 pipeline roles carry a tool it demonstrably does not use — by
measurement, not by inspection — so that a trimmed tool surface could be proposed with evidence
attached?

**Answer (this reading).** **No role qualifies.** Every role sits below the pre-registered
measurability floor (`≥ 30 tool-invocations AND ≥ 3 sessions`), so no reduction may be proposed and
`opencode.json` is unchanged (byte-identical, hash below). The window is a **real, populated** reading
— the positive control holds (a non-zero cell **and** a closing population identity) — so this is
`unmeasurable at n=…`, **not** "no tools are used" and **not** an impossibility arm: the store was
reached and its bounds are quoted.

**Governing plan.** The posted `## Triage Plan` comment is **truncated by an assembly defect** — the
state machine's section splitter (`.opencode/scripts/pipeline/src/domain/doc.rs:8-25`) is fence-unaware
and cut the Software-Architect section at `## Reading conditions` inside the C-1 fenced layout,
dropping **C-2..C-6 (all four SQL blocks) and the whole `### Sub-issue Decomposition`**. This artifact
is governed by the intact A2A planning file `.opencode/tmp/3353/triage.md` (`## Software Architect`
C-1..C-6 / N-1..N-13 / ST-1..ST-3, `## QA Expert` rows R-1..R-4).

Reading path: `## Reading conditions` → `## Declared surface` → `## Usage matrix` →
`## Population check` → `## Decisions` → `## Candidates` → `## Outcome` → `## Re-derivation`, in the
order C-1 fixes.

---

## Reading conditions

| Field | Value |
|---|---|
| Census run (window **hi**) | `2026-12-13T00:18:26.516Z` |
| Window (**lo**) | `2026-12-06T00:18:26.516Z` — trailing 7 days ending at **hi** (the retention maximum, `tracing.retention_days` default `"7"`) |
| Data source | `telemetry_spans` (+ `telemetry_logs` for the secondary refusal signal) in the embedded PostgreSQL cluster of the **shared/live** app-data instance (`%APPDATA%\com.fredo.app`) — the instance that served the pipeline's own runs. Read only through `.opencode/skills/telemetry-query/telemetry-query.ps1` |
| STORE SELECTOR (N-12) | **`-PgPort 62976`** (explicit). Postmaster pid **4860**, `<appdata>/postgres/cluster/postmaster.pid` line 8 = `ready`; `fredo.exe` pid 872 alive |
| `PG_PORT_SOURCE=` | **`explicit`** — the wrapper prints `PG_PORT_SOURCE=` only for a non-explicit resolution (`telemetry-query.ps1:163-165`), so an absent line on an explicit-port run IS the `explicit` channel |
| `PG_PASSWORD_SOURCE=` | **`keychain`** (printed on stderr by every wrapper run in this census) |
| Store age (N-7) | store-wide `MIN(ingested_at)` = `2026-11-23T19:56:42.511Z`, `MAX(ingested_at)` = `2026-12-13T00:18:35.643Z`, `COUNT` = 7306 spans → ≈ **19.2 days**, i.e. the store is OLDER than the 7-day window. The window is **not** a fragment of a young store |
| Pinned surface | SHA-256 of `opencode.json` at this reading = `2628f969a4587b94b2e043f788c7cf3083b898dacf11cdf17aedb9d58b364ad7` |
| Declared role population | **11** literals, all present in this document (see `## Usage matrix`) |

**Pinned-surface command and output** (worktree at `spec/3353` tip; the repo-root copy is the same
commit):

```
node -p "require('crypto').createHash('sha256').update(require('fs').readFileSync('opencode.json')).digest('hex')"
2628f969a4587b94b2e043f788c7cf3083b898dacf11cdf17aedb9d58b364ad7
```

### Capture-population pre-flight (N-10) — the census's FIRST reading

| Population of the window's `execute_tool` spans | Spans | Share |
|---|---|---|
| names one of the **11 declared role literals** | **346** | 78.1 % |
| `(unattributed)` — `gen_ai.agent.name` absent | **97** | 21.9 % |
| `(non-pipeline)` — a role literal outside the 11 | **0** | 0 % |
| **tool spans in window** (Q2) | **443** | 100 % |

Per-role session counts are in `## Usage matrix` (one row set per role). The
`(non-pipeline)` bucket is **0 rows by enumeration**: Q1's `role` column yields exactly four values
(`(unattributed)`, `developer`, `product-owner`, `tester`) and no other agent literal occurs in the
window — no internal `build`/`plan` session tool span is present. Neither bucket is allocated to a
role.

**Two disclosed measurement hazards.**

1. **Self-observation.** The census's own tool calls are `execute_tool` spans attributed to the role
   running it (`developer` here; `tester` during verification). They land inside the window and
   inflate those roles' counts; the `developer` rows below are *mostly* this census's own reading.
   This inflates, never truncates, and it cannot manufacture a floor-clearing role (all counts are
   published, so the reader can see the magnitude).
2. **A moving window.** C-2/C-3 bound the window at `lo` with `now()` and no upper bound, so the
   population grows as the pipeline runs. Executed readings therefore bound the window **at both
   ends** (`> lo AND <= hi`, `hi` = the run instant above), which is what makes the reading replayable
   at a recorded instant instead of `now()`. The canonical C-2..C-5 text is pasted verbatim in
   `## Re-derivation`; the executed form differs from it only by substituting the recorded literals
   for `now()` and adding the `hi` bound. Disclosed because a re-run at `now()` would otherwise see a
   different (larger) population and fail row-for-row comparison.

---

## Declared surface

`opencode.json` holds an `agents` object with **11** blocks, **747** permission rules in total, each an
ordered `{action, resource, effect}` triple evaluated last-match-wins from a `*[deny]` catch-all.
Ordered distinct `action[effect] × count` per role, verbatim command output:

**Command** (worktree, at the pinned hash):

```
node -p "Object.entries(require('./opencode.json').agents).map(([r,a])=>r+': '+Array.from(new Set(a.permissions.map(p=>p.action+'['+p.effect+']'))).map(k=>k+' x'+a.permissions.filter(p=>p.action+'['+p.effect+']'===k).length).join(', ')).join('\n')"
```

**Output (11 lines, in `opencode.json` order):**

```
product-owner: *[deny] x1, edit[deny] x1, edit[allow] x2, read[allow] x1, webfetch[allow] x1, question[allow] x1, skill[deny] x1, skill[allow] x3, shell[deny] x10, shell[allow] x15, subagent[deny] x1, subagent[allow] x1, external_directory[deny] x2
software-architect: *[deny] x1, edit[deny] x1, edit[allow] x2, read[allow] x1, webfetch[allow] x1, glob[allow] x1, grep[allow] x1, subagent[deny] x1, question[deny] x1, skill[deny] x1, skill[allow] x4, shell[deny] x10, shell[allow] x10, external_directory[deny] x2, external_directory[allow] x1
ui-ux-expert: *[deny] x1, edit[deny] x1, edit[allow] x2, read[allow] x1, webfetch[allow] x1, glob[allow] x1, grep[allow] x1, chakra_ui_*[allow] x1, reactbits_*[allow] x1, subagent[deny] x1, question[deny] x1, skill[deny] x1, skill[allow] x6, shell[deny] x10, shell[allow] x8, external_directory[deny] x2
qa-expert: *[deny] x1, edit[deny] x1, edit[allow] x4, read[allow] x1, webfetch[allow] x1, glob[allow] x1, grep[allow] x1, subagent[deny] x1, question[deny] x1, skill[deny] x1, skill[allow] x4, shell[deny] x21, shell[allow] x11, external_directory[deny] x2
developer: *[deny] x1, edit[allow] x1, read[allow] x1, webfetch[allow] x1, glob[allow] x1, grep[allow] x1, subagent[deny] x1, question[deny] x1, tauri_*[deny] x1, reactbits_*[deny] x1, chakra_ui_*[allow] x1, skill[deny] x1, skill[allow] x11, shell[deny] x54, shell[allow] x59, external_directory[deny] x2, external_directory[allow] x1
tester: *[deny] x1, edit[deny] x1, edit[allow] x3, read[allow] x1, webfetch[allow] x1, subagent[deny] x1, question[deny] x1, tauri_*[allow] x1, reactbits_*[deny] x1, chakra_ui_*[deny] x1, skill[deny] x1, skill[allow] x8, shell[deny] x24, shell[allow] x67, external_directory[deny] x2, external_directory[allow] x4
machinist: *[deny] x1, edit[deny] x1, edit[allow] x9, read[allow] x1, webfetch[allow] x1, glob[allow] x1, grep[allow] x1, subagent[deny] x1, question[deny] x1, skill[deny] x1, skill[allow] x2, shell[deny] x10, shell[allow] x18, external_directory[deny] x2
toolsmith: *[deny] x1, edit[deny] x2, edit[allow] x4, read[allow] x1, webfetch[allow] x1, glob[allow] x1, grep[allow] x1, subagent[deny] x1, question[deny] x1, skill[deny] x1, skill[allow] x5, shell[deny] x10, shell[allow] x20, external_directory[deny] x2
curator: *[deny] x1, edit[deny] x2, edit[allow] x2, read[allow] x1, webfetch[allow] x1, glob[allow] x1, grep[allow] x1, subagent[deny] x1, question[deny] x1, skill[deny] x1, skill[allow] x3, shell[deny] x10, shell[allow] x18, external_directory[deny] x2
auditor: *[deny] x1, edit[deny] x1, edit[allow] x1, read[allow] x1, webfetch[allow] x1, glob[allow] x1, grep[allow] x1, subagent[deny] x1, question[deny] x1, skill[deny] x1, skill[allow] x3, shell[deny] x10, shell[allow] x22, external_directory[deny] x2
orchestrator: *[deny] x1, edit[allow] x1, read[allow] x1, webfetch[allow] x1, glob[allow] x1, grep[allow] x1, subagent[deny] x1, subagent[allow] x10, question[deny] x1, tauri_*[deny] x1, reactbits_*[deny] x1, chakra_ui_*[deny] x1, skill[deny] x1, skill[allow] x6, shell[deny] x56, shell[allow] x43, external_directory[deny] x2
```

Per-role rule totals at the pinned hash (verbatim command output, same hash):

```
node -p "JSON.stringify(Object.entries(require('./opencode.json').agents).map(([r,a])=>({role:r,rules:a.permissions.length,allow:a.permissions.filter(p=>p.effect==='allow').length,deny:a.permissions.filter(p=>p.effect==='deny').length,ask:a.permissions.filter(p=>p.effect==='ask').length})),null,1)"
[
 {"role":"product-owner","rules":40,"allow":24,"deny":16,"ask":0},
 {"role":"software-architect","rules":38,"allow":21,"deny":17,"ask":0},
 {"role":"ui-ux-expert","rules":39,"allow":22,"deny":17,"ask":0},
 {"role":"qa-expert","rules":51,"allow":23,"deny":28,"ask":0},
 {"role":"developer","rules":139,"allow":77,"deny":62,"ask":0},
 {"role":"tester","rules":118,"allow":85,"deny":33,"ask":0},
 {"role":"machinist","rules":50,"allow":33,"deny":17,"ask":0},
 {"role":"toolsmith","rules":51,"allow":33,"deny":18,"ask":0},
 {"role":"curator","rules":45,"allow":27,"deny":18,"ask":0},
 {"role":"auditor","rules":47,"allow":30,"deny":17,"ask":0},
 {"role":"orchestrator","rules":129,"allow":64,"deny":65,"ask":0}
]
```

Sum: 40+38+39+51+139+118+50+51+45+47+129 = **747** rules = the file's declared surface at the pinned
hash. The ordered rule bodies themselves are `opencode.json` at that hash; the hash is what pins them,
and the inventory above is what a reader re-derives without transcribing.

---

## Usage matrix

The unit is a **`tool-invocation`** — one per ISSUED tool call (`app/opencode-plugin`
`handlers/tool.ts`, "every ISSUED call counts once, failed/interrupted included"), attributed by the
span's own (`gen_ai.agent.name`, `gen_ai.tool.name`). It is **not** `agent_calls` (retired in #3400):
no per-role call total and no cost claim is made here, and no dispatch record was read for any count.

**Q1 output verbatim** (27 rows; `first_seen`/`last_seen` rendered in the psql session timezone
`-06`, the same instants as the UTC window bounds):

```
      role      |            tool            | invocations | sessions |         first_seen         |         last_seen
----------------+----------------------------+-------------+----------+----------------------------+----------------------------
 (unattributed) | shell                      |          59 |        3 | 2026-12-07 19:14:10.236-06 | 2026-12-12 18:18:25.901-06
 (unattributed) | read                       |          13 |        3 | 2026-12-07 19:14:26.056-06 | 2026-12-12 18:17:36.66-06
 (unattributed) | edit                       |           9 |        2 | 2026-12-07 19:14:27.94-06  | 2026-12-12 18:17:30.489-06
 (unattributed) | grep                       |           8 |        1 | 2026-12-12 18:13:44.717-06 | 2026-12-12 18:16:10.888-06
 (unattributed) | subagent                   |           3 |        2 | 2026-12-07 19:35:20.188-06 | 2026-12-12 18:17:25.477-06
 (unattributed) | write                      |           3 |        1 | 2026-12-12 18:15:53.597-06 | 2026-12-12 18:17:12.465-06
 (unattributed) | question                   |           1 |        1 | 2026-12-07 19:24:17.475-06 | 2026-12-07 19:24:17.475-06
 (unattributed) | glob                       |           1 |        1 | 2026-12-12 18:16:16.835-06 | 2026-12-12 18:16:16.835-06
 developer      | read                       |           5 |        1 | 2026-12-12 18:12:26.675-06 | 2026-12-12 18:12:52.842-06
 developer      | shell                      |           5 |        1 | 2026-12-12 18:12:34.521-06 | 2026-12-12 18:13:26.131-06
 developer      | grep                       |           2 |        1 | 2026-12-12 18:12:21.823-06 | 2026-12-12 18:12:51.157-06
 developer      | glob                       |           2 |        1 | 2026-12-12 18:12:21.445-06 | 2026-12-12 18:12:34.326-06
 product-owner  | read                       |          31 |        1 | 2026-12-07 19:35:40.215-06 | 2026-12-07 19:39:20.733-06
 product-owner  | shell                      |          23 |        1 | 2026-12-07 19:35:37.349-06 | 2026-12-07 19:39:39.898-06
 product-owner  | skill                      |           1 |        1 | 2026-12-07 19:35:34.298-06 | 2026-12-07 19:35:34.298-06
 tester         | read                       |         110 |        2 | 2026-12-07 19:11:06.296-06 | 2026-12-12 18:16:56.976-06
 tester         | tauri_webview_execute_js   |          82 |        1 | 2026-12-07 19:11:11.805-06 | 2026-12-07 19:40:09.314-06
 tester         | shell                      |          30 |        2 | 2026-12-07 19:11:10.957-06 | 2026-12-12 18:16:37.358-06
 tester         | tauri_webview_screenshot   |          16 |        1 | 2026-12-07 19:11:14.717-06 | 2026-12-07 19:40:26.652-06
 tester         | tauri_webview_interact     |          15 |        1 | 2026-12-07 19:12:15.283-06 | 2026-12-07 19:38:16.446-06
 tester         | tauri_webview_keyboard     |           7 |        1 | 2026-12-07 19:12:18.08-06  | 2026-12-07 19:30:52.608-06
 tester         | tauri_ipc_execute_command  |           6 |        1 | 2026-12-07 19:15:11.832-06 | 2026-12-07 19:32:49.925-06
 tester         | tauri_manage_window        |           4 |        1 | 2026-12-07 19:24:21.008-06 | 2026-12-07 19:36:45.607-06
 tester         | tauri_webview_dom_snapshot |           3 |        1 | 2026-12-07 19:12:04.804-06 | 2026-12-07 19:37:22.482-06
 tester         | skill                      |           2 |        2 | 2026-12-07 19:15:01.796-06 | 2026-12-12 18:16:02.6-06
 tester         | write                      |           1 |        1 | 2026-12-07 19:11:25.288-06 | 2026-12-07 19:11:25.288-06
 tester         | tauri_read_logs            |           1 |        1 | 2026-12-07 19:33:32.146-06 | 2026-12-07 19:33:32.146-06
(27 filas)
```

### One row per role — all 11 literals (N-9)

`n` = summed `invocations`; `s` = distinct sessions. A role below the floor carries the token
`unmeasurable at n=<inv>/s=<sessions>` (never "never used"). Roles with no observed span get an
`n=0` row — a **present** row.

| # | role (`opencode.json`) | rules | n | s | reading |
|---|---|---|---|---|---|
| 1 | `product-owner` | 40 | 55 | 1 | `unmeasurable at n=55/s=1` (31 read + 23 shell + 1 skill) |
| 2 | `software-architect` | 38 | 0 | 0 | `unmeasurable at n=0/s=0` |
| 3 | `ui-ux-expert` | 39 | 0 | 0 | `unmeasurable at n=0/s=0` |
| 4 | `qa-expert` | 51 | 0 | 0 | `unmeasurable at n=0/s=0` |
| 5 | `developer` | 139 | 14 | 1 | `unmeasurable at n=14/s=1` (5 read + 5 shell + 2 grep + 2 glob; largely this census's own reading, see Reading conditions) |
| 6 | `tester` | 118 | 277 | 2 | `unmeasurable at n=277/s=2` (read 110, execute_js 82, shell 30, screenshot 16, interact 15, keyboard 7, ipc 6, manage_window 4, dom_snapshot 3, skill 2, write 1, read_logs 1) |
| 7 | `machinist` | 50 | 0 | 0 | `unmeasurable at n=0/s=0` |
| 8 | `toolsmith` | 51 | 0 | 0 | `unmeasurable at n=0/s=0` |
| 9 | `curator` | 45 | 0 | 0 | `unmeasurable at n=0/s=0` |
| 10 | `auditor` | 47 | 0 | 0 | `unmeasurable at n=0/s=0` |
| 11 | `orchestrator` | 129 | 0 | 0 | `unmeasurable at n=0/s=0` |
| — | `(unattributed)` **bucket** | — | 97 | per-tool 3/3/2/1/2/1/1/1 | not a role; reported as the share of the window (21.9 %), **never allocated** |
| — | `(non-pipeline)` **bucket** | — | 0 | — | no other agent literal occurs in the window (Q1's `role` column has 4 values) |

Every one of the 11 literals has a row; the derived-vs-artifact set diff is **0 in both directions**
(11 of 11 declared literals present; no role in the matrix that `opencode.json` does not declare; the
two buckets are labelled as buckets, not roles).

---

## Population check

**Identity (N-11(b)):** because Q1 emits `(unattributed)` as a *row of the same GROUP BY*, the
unattributed share is already inside `Σ(role × tool)`; the identity is therefore
`Σ(role × tool) + (non-pipeline) = tool_spans_in_window`, with the unattributed share reported as the
subset it is.

| Quantity | Value | Source |
|---|---|---|
| `Σ(role × tool)` over Q1 (includes the `(unattributed)` rows) | **443** | Q1: 97 `(unattributed)` + 14 `developer` + 55 `product-owner` + 277 `tester` |
| of which `(unattributed)` | **97** | Q1; Q2 `unattributed_tool_spans` = 97 |
| of which attributed to a declared role | **346** | 443 − 97 |
| `(non-pipeline)` | **0** | Q1 enumeration (only 4 `role` values) |
| `tool_spans_in_window` (Q2) | **443** | Q2 |

**443 = 443 → the identity closes.** Q2 output verbatim:

```
 tool_spans_in_window | unattributed_tool_spans | all_spans_in_window
----------------------+-------------------------+---------------------
                  443 |                      97 |                 872
(1 fila)
```

The 429 spans of `all_spans_in_window` that are not `execute_tool` (`872 − 443`) are session/model
spans, correctly excluded — `fredo.llm` / `fredo.session` spans are never counted as tool invocations.

**N-11 verdict: the reading COUNTS.** (a) at least one non-zero (role × tool) cell — yes, 27 non-zero
cells (largest: `tester`×`read` = 110). (b) the population identity closes — yes, 443 = 443. The
window is therefore a **populated** reading, not `population empty`, and the emptiness of 8 roles is a
*sample-size* finding, not an absent-capture artefact.

---

## Decisions

**Class vocabulary (N-3)**, applied per declared rule and never conflated:

- `carried+exercised` — an **allow** rule whose action has observed usage > 0 in the window.
- `carried+unexercised` — an **allow** rule whose observed usage is 0. Reported as *unexercised*,
  **never** as "not carried".
- `not-carried` — no allow rule for that action, or a **deny** rule. For these the invocation count is
  *irrelevant by construction*: a refusal proves the rule exists, not that the role needs the tool.
- `(unmapped)` — an observed tool name that no declared action of that role covers; printed and
  dispositioned, never silently folded into a neighbouring class.

**Action ↔ tool mapping rule (disclosed, per C-6).** The permission `action` vocabulary and the
opencode tool-name vocabulary are different namespaces. This census uses only couplings that exist
in-repo or by name identity, and invents none: `shell`↔`shell` (verified,
`app/opencode-plugin/src/handlers/activity.ts`), `subagent`↔`task` (the `set-permission` V1 alias,
`permissions.md` — *and in this store the observed name is literally `subagent`*), the wildcard
`tauri_*`↔observed `tauri_*` prefix, and **name identity** for `read`, `edit`, `grep`, `glob`,
`webfetch`, `question`, `skill` (plus the documented V1 alias `write → edit`). An observed tool with
no corresponding declared action is printed as `(unmapped)`.

Observed tools per role are the Q1 cells; the class is derived mechanically from them.

| role | action (declared) | allow rules | observed tool(s) → invocations | class of the ALLOW rules | notes |
|---|---|---|---|---|---|
| `product-owner` | `read` | 1 | read → 31 | **carried+exercised** | |
| `product-owner` | `shell` | 15 | shell → 23 | **carried+exercised** | |
| `product-owner` | `skill` | 3 | skill → 1 | **carried+exercised** | |
| `product-owner` | `edit` | 2 | — → 0 | carried+unexercised | |
| `product-owner` | `webfetch` | 1 | — → 0 | carried+unexercised | |
| `product-owner` | `question` | 1 | — → 0 | carried+unexercised | `question` observed only in the `(unattributed)` bucket, never for this role |
| `product-owner` | `subagent` | 1 | — → 0 | carried+unexercised | |
| `product-owner` | deny rules: `edit` ×1, `skill` ×1, `shell` ×10, `subagent` ×1, `external_directory` ×2, `*` ×1 | — | — | **not-carried** (deny) | 16 deny rules |
| `developer` | `read` | 1 | read → 5 | **carried+exercised** | |
| `developer` | `shell` | 59 | shell → 5 | **carried+exercised** | 54 of those shell rules are denies |
| `developer` | `grep` | 1 | grep → 2 | **carried+exercised** | |
| `developer` | `glob` | 1 | glob → 2 | **carried+exercised** | |
| `developer` | `edit` | 1 | — → 0 | carried+unexercised | no `edit`/`write` observed |
| `developer` | `webfetch`, `chakra_ui_*`, `skill` (11), `external_directory` (1) | 14 | — → 0 | carried+unexercised | |
| `developer` | deny rules: `subagent` ×1, `question` ×1, `tauri_*` ×1, `reactbits_*` ×1, `skill` ×1, `shell` ×54, `external_directory` ×2, `*` ×1 | — | — | **not-carried** (deny) | 62 deny rules |
| `tester` | `read` | 1 | read → 110 | **carried+exercised** | |
| `tester` | `shell` | 67 | shell → 30 | **carried+exercised** | 24 shell denies |
| `tester` | `skill` | 8 | skill → 2 | **carried+exercised** | |
| `tester` | `tauri_*` (wildcard) | 1 | tauri_webview_execute_js 82, tauri_webview_screenshot 16, tauri_webview_interact 15, tauri_webview_keyboard 7, tauri_ipc_execute_command 6, tauri_manage_window 4, tauri_webview_dom_snapshot 3, tauri_read_logs 1 = **134** | **carried+exercised** | one wildcard rule covers all 8 observed `tauri_*` names |
| `tester` | `edit` | 3 | write → 1 (documented V1 alias `write→edit`) | **carried+exercised** | |
| `tester` | `webfetch`, `external_directory` (4) | 5 | — → 0 | carried+unexercised | |
| `tester` | deny rules: `edit` ×1, `subagent` ×1, `question` ×1, `reactbits_*` ×1, `chakra_ui_*` ×1, `skill` ×1, `shell` ×24, `external_directory` ×2, `*` ×1 | — | — | **not-carried** (deny) | 33 deny rules |
| `software-architect`, `ui-ux-expert`, `qa-expert`, `machinist`, `toolsmith`, `curator`, `auditor`, `orchestrator` | every allow rule — **253 rules** (21+22+23+33+33+27+30+64) | — | **none observed (n=0/s=0)** | **carried+unexercised** for every allow rule | This is the N-3 distinction the spec exists for: these roles **carry** the tool and we have **no observation**, so they are `unexercised` at n=0 — **not** `not-carried`, and never a reduction candidate |
| `software-architect` … `orchestrator` | every deny rule — **197 rules** (17+17+28+17+18+18+17+65) | — | — | **not-carried** (deny) | 197 deny rules |

**`(unmapped)` observed tool names:** **none.** Every observed tool name maps to a declared action of
the role it was attributed to (`read`, `shell`, `grep`, `glob`, `skill`, `edit`/`write`, `tauri_*`
prefix), and the `(unattributed)` bucket's names (`shell`, `read`, `edit`, `grep`, `subagent`,
`write`, `question`, `glob`) are not allocated to any role — their disposition is the bucket row
itself, which is 21.9 % of the window.

**Classification coverage.** Every one of the 747 declared rules appears in exactly one row of the
table above (grouped by `action`, the finest partition the observed vocabulary supports — a rule's
`resource` is not an observed attribute, so a per-resource split would be invented). Counts:
747 = 24+21+22+23+77+85+33+33+27+30+64 allow (439) + 16+17+17+28+62+33+17+18+18+17+65 deny (308).

**Unit restated:** `tool-invocations`, per (role × tool). No per-role call total, no cost claim.

---

## Candidates

**None.** The pre-registered candidate floor is `invocations = 0` for a (role, tool) **AND** the role
measurable (`≥ 30 tool-invocations AND ≥ 3 sessions`) **AND** a written failure-mode answer **AND** a
committed observation window. **No role is measurable**, so no pair can reach the floor and no
reduction is proposed. A zero count alone is never a candidate (AC2).

**R-4 enumeration, printed:** declared rules examined = **747**; rules carrying zero observed
invocations = **586** (308 deny + 278 unexercised allow; the other **161** allow rules are
`carried+exercised`: `product-owner` 19 = 1 read + 15 shell + 3 skill, `developer` 62 = 1 read + 59
shell + 1 grep + 1 glob, `tester` 80 = 1 read + 67 shell + 8 skill + 1 `tauri_*` + 3 edit); pairs whose
role meets the N-2 floor = **0 of 586**; pairs disqualified naming their conjunct = **586 of 586** — the
three roles with any usage are disqualified on `sessions < 3` (`product-owner` s=1, `tester` s=2,
`developer` s=1) and the eight silent roles on **both** conjuncts (`n=0 AND s=0`). At the
(role × tool) level the same reading is 27 non-zero cells summing to 443 invocations, 0 cells whose
role is measurable. Because the qualifying population is empty, R-2 and R-3 are recorded
`not executed (no candidate)`.

No `set-permission` call was made; `opencode.json` was not edited.

---

## Outcome

### `no role qualifies — unmeasurable at n=55/s=1, n=277/s=2, n=14/s=1` (all other roles `n=0/s=0`)

Stated as the pre-registered N-10 outcome rule requires, decided **by the reading, not by
preference**:

- **Not arm B ("measurement impossible").** The store was **REACHED**: selector `-PgPort 62976`,
  `PG_PORT_SOURCE=explicit`, `PG_PASSWORD_SOURCE=keychain`, and the store's own bounds
  (`2026-11-23T19:56:42.511Z` .. `2026-12-13T00:18:35.643Z`, 7306 spans) are quoted as coverage
  evidence. The source is present and older than the window.
- **Not "no tools are used".** The positive control holds (27 non-zero cells, identity 443 = 443).
  The finding is a **sample-size** finding: in the trailing 7 days the store holds tool spans for
  only three role literals, over **four** sessions in total (1 + 1 + 2), and no role accumulates the
  `≥ 3` sessions (or, for the 8 silent roles, any observation at all) that would license a statement
  about a tool being unused by that role.

**Capture prerequisite (what would have to be running for the pipeline's own runs to be captured).**
A Fredo app with the installed OpenCode plugin and a **live OTLP receiver**, with the pipeline's
sessions **started under it** (so the plugin emits and the receivers persist), for **more than three
sessions per role** and **≥ 30 tool calls per role** inside one retention window. Two measured gaps
stand between this reading and that prerequisite:

1. **Dispatch volume.** The 7-day window contains pipeline activity on only two days
   (`2026-12-07`, `2026-12-12`); a role needs ≥ 3 dispatched sessions in 7 days, and only `tester`
   reached 2. The prerequisite is *more instrumented rounds*, not a better query.
2. **Agent-name resolution.** **97 of 443** tool spans (21.9 %) carry **no** `gen_ai.agent.name`
   (`(unattributed)`), and are therefore unallocatable by construction (Domain Model §3). Even a
   higher-volume window would leave that share unusable unless the session's agent totals resolve at
   `session.created`/first model turn.

**AC4 record — "no change needed".** The measurement is attached (this committed artifact, arm-A
form, non-empty); `opencode.json` remains **byte-identical** at
`2628f969a4587b94b2e043f788c7cf3083b898dacf11cdf17aedb9d58b364ad7`; no rule was added, removed or
amended; no `set-permission` call was made. The `--decision allow` rollback does not apply (nothing
was applied).

**Secondary signal (N-3 column, never a count):** the committed Q4 `tool_decision` receipt is
**0 rows** in the window — no `accept`/`reject` decisions were logged. This neither corroborates nor
contradicts the matrix: whether a rule-level deny emits a `permission.replied` event is **not
verified** in this repo, so this column can never substitute for an invocation count.

---

## Re-derivation

Everything above is re-derivable with an allowlisted command — **no new script, no new grant**.

**Store selector for a re-run (N-12 / G-307).** The port is **EPHEMERAL**: a reader must re-resolve it
from line 4 of `<appdata>/postgres/cluster/postmaster.pid` (or `pg_supervisor_status`) and pass it as
`-PgPort <n>`. **Never reuse 62976 blindly** — it was this run's port, not a stable one. Then:

```
powershell -File .opencode/skills/telemetry-query/telemetry-query.ps1 -Query "<Qn>" -PgPort <n>
```

**Window substitution.** The canonical blocks below use `now()`; the executed forms substitute the
recorded literals `lo = '2026-12-06T00:18:26.516Z'` and `hi = '2026-12-13T00:18:26.516Z'` for
`now()`, and add the `hi` upper bound (see Reading conditions, hazard 2). `Σ` and every count below
are the **executed** forms' outputs, pasted in full. A re-run at a later `now()` sees a **larger**
population and must NOT be compared row-for-row; replay at the recorded `hi`.

### Q1 — the primary reading (role × tool) — C-2

Canonical (verbatim from the plan):

```sql
WITH w AS (SELECT (EXTRACT(EPOCH FROM now()) - 86400 * 7) * 1000000000 AS lo)
SELECT COALESCE(NULLIF(s.attributes_json::jsonb ->> 'gen_ai.agent.name', ''), '(unattributed)') AS role,
       COALESCE(NULLIF(s.attributes_json::jsonb ->> 'gen_ai.tool.name', ''), '(no-tool-name)') AS tool,
       COUNT(*)                     AS invocations,
       COUNT(DISTINCT s.session_id) AS sessions,
       MIN(to_timestamp(s.start_time_ns / 1000000000.0)) AS first_seen,
       MAX(to_timestamp(s.start_time_ns / 1000000000.0)) AS last_seen
FROM telemetry_spans s, w
WHERE s.attributes_json::jsonb ->> 'gen_ai.operation.name' = 'execute_tool'
  AND s.start_time_ns > w.lo
GROUP BY 1, 2
ORDER BY role, invocations DESC
```

Executed (differ from canonical only in the `w` CTE and the added `hi` bound):

```sql
WITH w AS (SELECT (EXTRACT(EPOCH FROM TIMESTAMPTZ '2026-12-06T00:18:26.516Z')) * 1000000000 AS lo, (EXTRACT(EPOCH FROM TIMESTAMPTZ '2026-12-13T00:18:26.516Z')) * 1000000000 AS hi)
SELECT COALESCE(NULLIF(s.attributes_json::jsonb ->> 'gen_ai.agent.name', ''), '(unattributed)') AS role,
       COALESCE(NULLIF(s.attributes_json::jsonb ->> 'gen_ai.tool.name', ''), '(no-tool-name)') AS tool,
       COUNT(*) AS invocations,
       COUNT(DISTINCT s.session_id) AS sessions,
       MIN(to_timestamp(s.start_time_ns / 1000000000.0)) AS first_seen,
       MAX(to_timestamp(s.start_time_ns / 1000000000.0)) AS last_seen
FROM telemetry_spans s, w
WHERE s.attributes_json::jsonb ->> 'gen_ai.operation.name' = 'execute_tool'
  AND s.start_time_ns > w.lo AND s.start_time_ns <= w.hi
GROUP BY 1, 2
ORDER BY role, invocations DESC
```

Output — **27 rows**, pasted in full in `## Usage matrix` (same run, same command line; row count
`(27 filas)` printed there). Sum of `invocations` = **443**.

### Q2 — the population identity (G-524) — C-3

Canonical (verbatim):

```sql
WITH w AS (SELECT (EXTRACT(EPOCH FROM now()) - 86400 * 7) * 1000000000 AS lo)
SELECT COUNT(*) FILTER (WHERE s.attributes_json::jsonb ->> 'gen_ai.operation.name' = 'execute_tool') AS tool_spans_in_window,
       COUNT(*) FILTER (WHERE s.attributes_json::jsonb ->> 'gen_ai.operation.name' = 'execute_tool'
                          AND s.attributes_json::jsonb ->> 'gen_ai.agent.name' IS NULL)             AS unattributed_tool_spans,
       COUNT(*)                                                                                     AS all_spans_in_window
FROM telemetry_spans s, w
WHERE s.start_time_ns > w.lo
```

Executed:

```sql
WITH w AS (SELECT (EXTRACT(EPOCH FROM TIMESTAMPTZ '2026-12-06T00:18:26.516Z')) * 1000000000 AS lo, (EXTRACT(EPOCH FROM TIMESTAMPTZ '2026-12-13T00:18:26.516Z')) * 1000000000 AS hi)
SELECT COUNT(*) FILTER (WHERE s.attributes_json::jsonb ->> 'gen_ai.operation.name' = 'execute_tool') AS tool_spans_in_window,
       COUNT(*) FILTER (WHERE s.attributes_json::jsonb ->> 'gen_ai.operation.name' = 'execute_tool' AND s.attributes_json::jsonb ->> 'gen_ai.agent.name' IS NULL) AS unattributed_tool_spans,
       COUNT(*) AS all_spans_in_window
FROM telemetry_spans s, w
WHERE s.start_time_ns > w.lo AND s.start_time_ns <= w.hi
```

Output (**1 row**):

```
 tool_spans_in_window | unattributed_tool_spans | all_spans_in_window
----------------------+-------------------------+---------------------
                  443 |                      97 |                 872
(1 fila)
```

### Q3 — the window / store bounds (Recipe 6) — C-4

Canonical (verbatim):

```sql
SELECT MIN(ingested_at) AS oldest_span, MAX(ingested_at) AS newest_span, COUNT(*) AS total_spans
FROM telemetry_spans
```

Output (**1 row**, run at the census instant):

```
             oldest_span             |             newest_span             | total_spans
-------------------------------------+-------------------------------------+-------------
 2026-11-23T19:56:42.511310300+00:00 | 2026-12-13T00:18:35.642892500+00:00 |        7306
(1 fila)
```

### Q4 — the secondary refusal signal (with its caveat, never a count) — C-5

Canonical (verbatim):

```sql
SELECT attributes_json::jsonb ->> 'agent'    AS role,
       attributes_json::jsonb ->> 'tool_name' AS tool,
       attributes_json::jsonb ->> 'tool_type' AS action,
       attributes_json::jsonb ->> 'decision'  AS decision,
       COUNT(*) AS events
FROM telemetry_logs
WHERE attributes_json::jsonb ->> 'event.name' = 'tool_decision'
  AND timestamp::timestamptz > now() - interval '7 days'
GROUP BY 1, 2, 3, 4
ORDER BY events DESC
```

Executed (window literals substituted):

```sql
SELECT attributes_json::jsonb ->> 'agent' AS role,
       attributes_json::jsonb ->> 'tool_name' AS tool,
       attributes_json::jsonb ->> 'tool_type' AS action,
       attributes_json::jsonb ->> 'decision' AS decision,
       COUNT(*) AS events
FROM telemetry_logs
WHERE attributes_json::jsonb ->> 'event.name' = 'tool_decision'
  AND timestamp::timestamptz > TIMESTAMPTZ '2026-12-06T00:18:26.516Z'
  AND timestamp::timestamptz <= TIMESTAMPTZ '2026-12-13T00:18:26.516Z'
GROUP BY 1, 2, 3, 4
ORDER BY events DESC
```

Output — **0 rows**:

```
 role | tool | action | decision | events
------+------+--------+----------+--------
(0 filas)
```

### Exact command lines (the receipt)

```
# pin the surface (worktree at spec/3353)
node -p "require('crypto').createHash('sha256').update(require('fs').readFileSync('opencode.json')).digest('hex')"

# the declared surface inventory
node -p "Object.entries(require('./opencode.json').agents).map(([r,a])=>r+': '+Array.from(new Set(a.permissions.map(p=>p.action+'['+p.effect+']'))).map(k=>k+' x'+a.permissions.filter(p=>p.action+'['+p.effect+']'===k).length).join(', ')).join('\n')"

# Q1 / Q2 / Q3 / Q4 — always with the re-resolved ephemeral port
powershell -File .opencode/skills/telemetry-query/telemetry-query.ps1 -Query "<Qn>" -PgPort 62976
```

### Coverage cross-check (N-8 — never a count)

The dispatch/event record was **not** read for any number above, and `--action tokens` was not used.
One cross-check only, and its limit stated: `.opencode/state/issues/*.jsonl` holds `dispatch.*` events
for runs after #3201 and none for older runs, so it can corroborate *that a role ran*, never *how many
tool calls it issued*. Its non-durability (gitignored scratch) is why it is a cross-check and not a
source.
