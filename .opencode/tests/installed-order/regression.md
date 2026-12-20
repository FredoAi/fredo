# installed-order — Regression

> **Spec #3291 (slice 1).** The "must not change" baseline for the installed declaration route, plus
> the pins this landing must RE-CUT in place (never delete, never loosen — G-374/G-500) and the prior
> suites whose surface it overlaps.
>
> **Verification policy: `static`** (the plan's anchored value): every case is a committed instrument's
> exit. **Nothing acts in this slice** — no case here may be credited as an acted outcome.
>
> **Value refresh (pre-testing, spec #3291): every pinned literal and line reference below was
> re-derived at the spec-branch tip `fac7cef523ce989fb37630468375675d52466280`.** Each value carries
> `[re-derived]` (read at this tip, source named) or `[carried]` (re-checked, unchanged). The landed
> delta that moved this file: `terminal.read_output` (#3421) is in the branch's base (`origin/main`
> `462ae65`) and NOT in the plan's served tree (`57fc9113`), so the built-in declared population is
> **6** and the census-with-one-installed-app reading is **8**. Case ids are STABLE.

---

## Must-not-change baseline

- [x] **R-O1 — the shipped declared-action population is 16 (14 Wireframe + 2 terminal), re-cut by #3467.**
  **Re-cut #3467 (old → new):** the shipped built-in population was 6 (Wireframe 4 + terminal 2);
  after the expanded Wireframe order surface it is **16** (Wireframe 14 + terminal 2) — the binding
  names order's 14 (`wireframe.selection.describe`/`read`, `wireframe.document.describe`/`read`,
  `wireframe.document.compose`/`changing`, `wireframe.element.add`/`changing`,
  `wireframe.element.update`/`changing`, `wireframe.element.fill`/`changing`,
  `wireframe.element.duplicate`/`changing`, `wireframe.element.delete`/`destructive`,
  `wireframe.element.toggleLock`/`changing`, `wireframe.element.reorder`/`changing`,
  `wireframe.group.create`/`changing`, `wireframe.group.ungroup`/`changing`,
  `wireframe.page.setPreset`/`changing`, `wireframe.document.new`/`destructive`) +
  `terminal.run_command`/**destructive**/irreversible (1) +
  `terminal.read_output`/**read**/`undoable: false`/no `consequence` (1) — in registration order, and
  the terminal's two are the terminal surface's own array order (`terminalOrderSurface.ts:163-165`).
  The original four Wireframe declarations keep their ids/classes/undoability; #3467 adds ten and
  reclassifies none; the installed tier adds NO built-in action. The pin
  `terminalOrderSurface.test.ts:310-341` — the pre-refresh `:287-298` is the "unwarnable declaration"
  block, NOT a count — asserts `declared === 16` (`:327`),
  `classified === 16` (`:328`), `unclassified === []`, `orphans === []`, `apps` contains `wireframe`
  and `terminal` (`:331-332`), beside the DERIVED sum
  `WIREFRAME_ORDER_SURFACE.actions.length + TERMINAL_ORDER_SURFACE.actions.length` (`:324-326`). The
  assertion is updated to the new population in the same change (ST-3). **A move of the count is a
  defect**, not an accepted delta.

- [x] **R-O2 — D-11's exact-equality report row is RE-CUT to the new field set, and stays exact.**
  **Re-cut #3467 (old → new):** the whole-report row's `declared: 4` / `classified: 4` (wireframe
  ONLY mounted) becomes `declared: 14` / `classified: 14`; the row is also the control that the
  installed population does not leak into the built-in count (no terminal, no installed app).
  TWO rows compare the WHOLE report: `shared/order/__tests__/orderClassification.test.ts:235-258`
  (shipped population, `toEqual` at `:241-254`) and `:339-355` (empty registry). Both are `[re-derived]`
  — the pre-refresh `:220-232` addresses the one-action/zero-action edge test, NOT the report row.
  The landed re-cut adds `exempt` (`[doom decided 0, launcher proposed 0]`), `installedPopulation`
  (`'not-observed'` — no enumeration ran in that suite, the honest default) and `installedFailures`
  (`[]`) to the expectation, with the re-cut `declared: 14` above. **Never `toMatchObject`**, which
  would delete the population claim's regression invariant. **FAILS IF** the re-cut loosens the
  comparison, drops a field from the expectation, or either row is left red.

- [x] **R-O3 — the order GATE is untouched.**
  `shared/order/confirmGate.ts` (verdicts, grant store, `mintOrderGrant` provenance, `ORDER_GRANT_LIMIT`
  = 20) is not edited; `confirmGate.test.ts` stays green, including its source sweep
  (`mintOrderGrant` is CALLED only from `confirmGate.ts`) and its AC-7 user-event classification.

- [x] **R-O4 — the dispatcher's shipped semantics are untouched.**
  `shared/order/useOrderSkillDispatch.ts` keeps its at-most-one-act-per-turn rule, its single lawful
  `read` → act pair, its halt on `unknown`, and its one dispatch entry
  (`export function dispatchOrderSelection(`, `:923` `[re-derived]` — the pre-refresh `:801` is
  stale; `:923` is the ONE declaration of that entry in the tree). This slice adds no run, no step
  list and no outcome body (that is #3433's, D-13).

- [x] **R-O5 — a v1 package still installs and still has reach.**
  The accepted manifest-version set becomes `[1, 2]` (D-9) — `SUPPORTED_MANIFEST_VERSIONS` at
  `manifest.rs:74` `[re-derived]`, consulted by the reader at `manifest.rs:587-644` `[re-derived]` —
  so a `manifestVersion: 1` package still parses, still installs, and `read_authority_grants` still
  returns its grants per call — `authority.rs:361-383` `[carried]` fails closed to ZERO REACH on an
  unreadable manifest, so an exact-equality bump would brick every already-installed package.
  `CAPABILITY_MANIFEST_VERSION` stays **1** (`mod.rs:116` `[carried]`) and `capabilities.version`
  inside the document stays 1 (`manifest.rs:827` `[re-derived]`); the legacy `SUPPORTED_MANIFEST_VERSION`
  const stays **1** (`mod.rs:105`) with its own pin at `mod.rs:454` `[re-derived]`.
  **FAILS IF** a v1 package is refused, or `read_manifest_version` still demands exact equality.

- [x] **R-O6 — both refusal vocabularies are frozen.**
  `InstalledAppRefusalCode::ALL` stays **22** with byte-identical ordered wire strings
  (`mod.rs:175-279` `[carried]`; the count is pinned at `mod.rs:359` and `manifest.rs:2455-2462`
  `[re-derived]`); `CapabilityRefusalCode::ALL` stays **6**, ordered (`authority.rs:172-197`
  `[re-derived]` — the enum plus its `ALL`, which now ends at `:197`; the pre-refresh `:172-209`
  overran into `as_str`). This slice adds NO code to either. A new code, a renamed wire string or a
  reorder is a defect (the frontend's `INSTALL_REFUSAL_COPY` map keys on exactly these strings).

- [x] **R-O7 — no new transport, no second event pair, no CSP change.**
  `bootstrap.js` is untouched: it still names exactly ONE transport command
  (`"installed_app_invoke"` count `== 1`, `scheme.rs:1610-1614` `[carried]`), still exposes
  `invoke: invokeAction` (`bootstrap.js:523` `[re-derived]`), and still assigns
  `window.__FREDO_INSTALLED__` once (`bootstrap.js:517` `[carried]`). The event pair stays
  `fredo:installed-agent:request` / `fredo:installed-agent:reply`
  (`shared/app-agent/index.ts:167`, `:170` `[re-derived]` — the pre-refresh `:147`, `:150` are stale).
  **A byte-equality reading of the file is a CONTROL, never the assertion** (G-585): the assertion is
  the behaviour (one route, one command, one pair).

- [x] **R-O8 — the installed tier's authority surface is no wider (RE-CUT by Spec #3502; the
  pre-widening single-permission clause is superseded, never deleted).**
  The two owning pin groups stay green with the Spec #3502 re-cut assertions: `runtime::capability_guard`
  (exactly one capability matches `installed-*`, granting the ordered 8-entry named companion-host
  permission set — `core:event:allow-listen`, `core:event:allow-unlisten`, `core:event:allow-emit`,
  `allow-companion-binding-get`, `allow-companion-binding-teleport`, `allow-installed-apps-list`,
  `allow-llm-chat-with-status`, `allow-installed-app-invoke` — with every `core:*` entry inside the
  3-entry `core:event` allowlist, no `webviews`, no `remote`; `app-commands.json` still targets
  `["main","terminal","doom","app-*"]` with `["default"]`) and `installed_apps::scheme` (the 8-directive
  `INSTALLED_APP_CSP` byte-equal, `scheme.rs:79` `[carried]`; the audit's three mutation legs still
  redden, `scheme.rs:1476-1509` `[re-derived]`). `DISPATCH_TABLE` stays **8** rows in order
  (`dispatch.rs:87-96` `[carried]`).

- [x] **R-O9 — the terminal's shipped declarations are untouched (SA-2).**
  `terminal.run_command` keeps its `destructive` class, `undoable: false`, its non-empty `consequence`
  and its executor (`terminalOrderSurface.ts:116-129` `[re-derived]` — the pre-refresh `:102-120` is
  inside the doc comment above it; executor `runTerminalCommand` `:264-332`, census key `:525`), and
  `terminal.read_output` keeps its `read` class, `undoable: false` and NO `consequence`
  (`:152-160` `[re-derived]`; executor `readTerminalOutput` `:481-507`, census key `:526`). The
  terminal is NOT an exempt surface and both actions stay INSIDE the census. Its suite
  (`terminalOrderSurface.test.ts`) stays green and unedited. **FAILS IF** the slice removes,
  reclassifies or exempts either terminal action — that would reverse a `done` spec's acceptance
  behaviour (#3295's write, #3421's read) under an issue that adds no check by doing it.

---

## Re-cuts this landing owes (in place, in the same change)

| # | Pin | Reading at the tip (re-derived) | Landed state at `fac7cef` | Owner |
|---|---|---|---|---|
| 1 | `shared/order/__tests__/orderClassification.test.ts:235-258` (was `:220-232`) | `toEqual({apps: [WIREFRAME_APP_ID], declared: 4, classified: 4, unclassified: [], orphans: [], exempt: [doom decided 0, launcher proposed 0], installedPopulation: 'not-observed', installedFailures: []})` | RE-CUT and GREEN: the whole-report rows carry the three new fields (`:241-254`; empty-registry twin `:342-354`) — `toEqual`, never `toMatchObject` | ST-4 |
| 2 | `terminalOrderSurface.test.ts:310-341` (was `:287-298`) | `declared === 6` with 2 apps (`:327`) | UNCHANGED by this slice — the control that the installed population did not leak into the built-in count. Its `6` is #3421's read half landing before this branch was cut, NOT this slice's delta | ST-4 |
| 3 | `packages/fredo-authoring/schema/fredo-app.schema.json` | `manifestVersion` is an ordered `enum: [1, 2]` (`manifest.rs:2625-2634`) + `$defs.capabilities.orderActions` | REGENERATED and GREEN (the drift gate `schema_matches_the_committed_artifact`, `manifest.rs:3002`, proves it) | ST-1 |
| 4 | `manifest.rs` tests | `SUPPORTED_MANIFEST_VERSIONS = [1, 2]` (`manifest.rs:74`), asserted at `manifest.rs:1950`; the legacy `SUPPORTED_MANIFEST_VERSION = 1` (`mod.rs:105`) keeps its own exact pin at `mod.rs:454`; `CAPABILITY_MANIFEST_VERSION` = 1 at `mod.rs:116` | RE-CUT and GREEN: the accepted-SET assertion on the const the reader consults, with the single-version pins retained | ST-1 |

> **#3467 supersedes the population literals in this table** (the table is the #3291 plan-time record):
> the built-in declared population is now **16** (Wireframe 14 + terminal 2), the wireframe-only leg
> reads **14**, wireframe-only + one installed app declaring 2 reads **16**, and both built-ins + one
> installed app declaring 2 reads **18** — see the R-O1 / R-O2 re-cuts above and
> `functional.md` F-7/F-12.

---

## Overlapping prior suites (run them; do not renumber them)

- **`.opencode/tests/order-classification/`** — OWNS the census instrument: F-C1/F-C2 (totality over the
  registry), F-C3 (`unknown` is not declarable), F-C17 (the assertion reddens in every direction). This
  slice EXTENDS that instrument (D-11); its rows keep their ids and their subjects, and R-O2 is the one
  re-cut owed there.
- **`.opencode/tests/installable-apps/`** — OWNS the manifest/refusal/authority surface: F-2.5 (the
  installed tier's reach is the ordered 8-entry named companion-host permission set — re-cut by Spec
  #3502), F-2.6 (label identity and the one pattern family),
  F-3.2/F-3.x (the install refusal family), F-7.2 (the tier classifier and the refusal wire shape),
  F-7.3 (the dispatch table as an ordered exact set). This slice WIDENS none of them.
- **`.opencode/tests/terminal-order/`** — OWNS the terminal's shipped action (R-O9). Its `functional.md:6`
  note about a read leg is a forward-looking note; nothing here revises it (the plan's SA-3 correction).
- **`.opencode/tests/order-loop/`** (via `order-classification/regression.md`) — the gate/undo rows
  (F-23/F-27 superseded, F-24/F-25/F-26/F-31/F-33/F-34/F-38 retained). Untouched here: nothing acts.

---

## Absence-sweep allowlist (G-431) and universe (G-441)

The F-10/F-14 sweep's universe is `import.meta.glob('/src/**/*.{ts,tsx}')` rooted at `apps/ui` — this
suite lives under `.opencode/tests/`, OUTSIDE that root by construction, so no row in this file can
become a hit against itself. The tokens this file spells (`installed_app_invoke`,
`window.__FREDO_INSTALLED__`, `dispatchOrderSelection`, `terminal.run_command`) are exactly the tokens
the sweep and the Rust pins count, and they are spelled here on purpose: the allowlist is the root,
not a hand-maintained list.

**Caveat, recorded at the tip:** the host sweep is now **LANDED at `a74b50b`**
(`apps/ui/src/shared/order/__tests__/orderDispatchPaths.test.ts`, ST-5) and green: 8/8 legs, printed
`scanned=382 excluded=326 dispatchEntries=1 additional=0 exemptViolations=0`. The earlier
`UNVERIFIED — instrument absent` reading (taken at `fac7cef`, before ST-5 landed) is superseded. The
Rust half (F-11) is landed and green. Full receipts, commands and exits: see
`functional.md` → `## Test run record`.

---

## Run record — round 1 (`a74b50b05c848aa5f57430761fdac2600fb7196e`, `static`)

Commands (through `run-exitcode.ps1`): **C1** `pnpm --filter @fredo/ui test:run shared/order` → 17
files / 384 tests passed, `EXITCODE=0`; **C2** `… shared/app-agent` → 4 files / 37 tests passed,
`EXITCODE=0`; **C3** `cargo test … --lib --locked installed_apps` → 341 passed / 0 failed / 1
ignored, `EXITCODE=0`; **C4** `cargo test … --lib --locked capability_guard` → 15 passed / 0 failed,
`EXITCODE=0`; **C5** `pnpm --filter @fredo/authoring test` → 40 pass / 0 fail, `EXITCODE=0`.

| Row | Receipt |
|---|---|
| R-O1 | C1 `[order coverage] apps=wireframe,terminal declared=6 classified=6 unclassified=0 orphans=0 terminalCensusKeys=terminal.run_command,terminal.read_output`; `terminalOrderSurface.test.ts` (52 tests) green, `toBe(6)` at `:327` |
| R-O2 | C1a `orderClassification.test.ts` 32/32 — the shipped-population `toEqual` (`:241-254`) and the empty-registry twin (`:342-354`) both green with the three new fields |
| R-O3 | C1 `confirmGate.test.ts` (34 tests) green — incl. the ONE-call-site sweep (`confirmOrder call sites: 1 over 382 scanned non-test sources`) |
| R-O4 | C1 `useOrderSkillDispatch.test.tsx` (50 tests) green; F-10's receipt shows the entry count is 1 and the in-module call is not a second entry |
| R-O5 | C3 `manifest::tests::a_version_one_manifest_without_order_actions_still_parses`, `a_version_one_manifest_carrying_order_actions_names_the_declared_version`, `the_accepted_manifest_version_set_is_one_and_two`; `tests::the_capability_contract_major_is_one` |
| R-O6 | C3 `tests::all_codes_are_exactly_the_frozen_set` (22), `the_frozen_wire_strings_are_the_plans_names`, `authority::tests::refusal_codes_are_the_six_wire_strings` |
| R-O7 | C3 `scheme::tests::the_child_client_is_the_dispatchers_single_door`, `the_bootstrap_source_carries_all_five_hooks_and_the_contracts`; source `bootstrap.js` unchanged (`scheme.rs:71` `include_str!`) |
| R-O8 | C4 15/15 (the three owning pins named in F-15); C3 `dispatch::tests::the_dispatch_table_is_an_ordered_exact_set`; CSP pins green (F-16) |
| R-O9 | C1 `terminalOrderSurface.test.ts` 52/52 green and UNEDITED; `terminalOrderSurface.ts:163-165` declares both ids, `:522-527` keys both executors |
