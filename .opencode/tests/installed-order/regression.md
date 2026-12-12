# installed-order — Regression

> **Spec #3291 (slice 1).** The "must not change" baseline for the installed declaration route, plus
> the pins this landing must RE-CUT in place (never delete, never loosen — G-374/G-500) and the prior
> suites whose surface it overlaps.
>
> **Verification policy: `static`** (the plan's anchored value): every case is a committed instrument's
> exit. **Nothing acts in this slice** — no case here may be credited as an acted outcome.

---

## Must-not-change baseline

- [ ] **R-O1 — the shipped declared-action population is 5, and stays 5.**
  `wireframe.selection.describe`/`read`, `wireframe.element.fill`/`changing`, `wireframe.element.delete`/`destructive`,
  `wireframe.document.new`/`destructive` (4) + `terminal.run_command`/**destructive**/irreversible (1) — in
  registration order. This slice adds NO built-in action and reclassifies none. The pin
  `terminalOrderSurface.test.ts:287-298` (`declared === 5`, `classified === 5`, `orphans === []`,
  `apps` contains `wireframe` and `terminal`) stays green and UNEDITED. **A move of the count is a
  defect**, not an accepted delta.

- [ ] **R-O2 — D-11's exact-equality report row is RE-CUT to the new field set, and stays exact.**
  `shared/order/__tests__/orderClassification.test.ts:220-232` compares the WHOLE report with
  `toEqual({apps, declared, classified, unclassified, orphans})`. The three new fields (`exempt`,
  `installedPopulation`, `installedFailures`) make it RED, so it is re-cut IN THE SAME CHANGE to the
  new field list — **never `toMatchObject`**, which would delete the population claim's regression
  invariant. **FAILS IF** the re-cut loosens the comparison, drops a field from the expectation, or
  the shipped row is left red.

- [ ] **R-O3 — the order GATE is untouched.**
  `shared/order/confirmGate.ts` (verdicts, grant store, `mintOrderGrant` provenance, `ORDER_GRANT_LIMIT`
  = 20) is not edited; `confirmGate.test.ts` stays green, including its source sweep
  (`mintOrderGrant` is CALLED only from `confirmGate.ts`) and its AC-7 user-event classification.

- [ ] **R-O4 — the dispatcher's shipped semantics are untouched.**
  `shared/order/useOrderSkillDispatch.ts` keeps its at-most-one-act-per-turn rule, its single lawful
  `read` → act pair, its halt on `unknown`, and its one dispatch entry
  (`export function dispatchOrderSelection(`, `:801`). This slice adds no run, no step list and no
  outcome body (that is #3433's, D-13).

- [ ] **R-O5 — a v1 package still installs and still has reach.**
  The accepted manifest-version set becomes `[1, 2]` (D-9), so a `manifestVersion: 1` package still
  parses, still installs, and `read_authority_grants` still returns its grants per call —
  `authority.rs:361-383` fails closed to ZERO REACH on an unreadable manifest, so an exact-equality
  bump would brick every already-installed package. `CAPABILITY_MANIFEST_VERSION` stays **1**
  (`mod.rs:116`) and `capabilities.version` inside the document stays 1.
  **FAILS IF** a v1 package is refused, or `read_manifest_version` still demands exact equality.

- [ ] **R-O6 — both refusal vocabularies are frozen.**
  `InstalledAppRefusalCode::ALL` stays **22** with byte-identical ordered wire strings
  (`mod.rs:175-279`); `CapabilityRefusalCode::ALL` stays **6**, ordered
  (`authority.rs:172-209`). This slice adds NO code to either. A new code, a renamed wire string or a
  reorder is a defect (the frontend's `INSTALL_REFUSAL_COPY` map keys on exactly these strings).

- [ ] **R-O7 — no new transport, no second event pair, no CSP change.**
  `bootstrap.js` is untouched: it still names exactly ONE transport command
  (`"installed_app_invoke"` count `== 1`, `scheme.rs:1610-1614`), still exposes `invoke: invokeAction`,
  and still assigns `window.__FREDO_INSTALLED__` once (`bootstrap.js:517`). The event pair stays
  `fredo:installed-agent:request` / `fredo:installed-agent:reply` (`shared/app-agent/index.ts:147`,
  `:150`). **A byte-equality reading of the file is a CONTROL, never the assertion** (G-585): the
  assertion is the behaviour (one route, one command, one pair).

- [ ] **R-O8 — the installed tier's authority surface is no wider.**
  The two owning pin groups stay green and UNEDITED: `runtime::capability_guard` (exactly one
  capability matches `installed-*`, one permission `allow-installed-app-invoke`, no `core:*`, one
  command; `app-commands.json` still targets `["main","terminal","doom","app-*"]` with
  `["default"]`) and `installed_apps::scheme` (the 8-directive `INSTALLED_APP_CSP` byte-equal, the
  audit's three mutation legs still redden). `DISPATCH_TABLE` stays **8** rows in order.

- [ ] **R-O9 — the terminal's shipped declaration is untouched (SA-2).**
  `terminal.run_command` keeps its `destructive` class, `undoable: false`, its non-empty `consequence`
  and its executor (`terminalOrderSurface.ts:102-120`, `:295`); the terminal is NOT an exempt surface
  and its action stays INSIDE the census. Its suite (`terminalOrderSurface.test.ts`) stays green and
  unedited. **FAILS IF** the slice removes, reclassifies or exempts the terminal's action — that would
  reverse a `done` spec's acceptance behaviour (#3295) under an issue that adds no check by doing it.

---

## Re-cuts this landing owes (in place, in the same change)

| # | Pin | Today's reading | After this slice | Owner |
|---|---|---|---|---|
| 1 | `shared/order/__tests__/orderClassification.test.ts:220-232` | `toEqual({apps, declared: 4, classified: 4, unclassified: [], orphans: []})` | the same row with the three new fields added to the expectation (values read from the report, not invented) | ST-4 |
| 2 | `terminalOrderSurface.test.ts:287-298` | `declared === 5` with 2 apps | UNCHANGED — this is the control that the installed population did not leak into the built-in count | ST-4 |
| 3 | `packages/fredo-authoring/schema/fredo-app.schema.json` | `manifestVersion` a `const: 1` | regenerated: `enum: [1, 2]` + `$defs.capabilities.orderActions` (never hand-edited; the drift gate proves it) | ST-1 |
| 4 | `manifest.rs` tests `assert_eq!(SUPPORTED_MANIFEST_VERSION, 1)` | exact equality on 1 | re-cut to the accepted-SET assertion `[1, 2]` on `SUPPORTED_MANIFEST_VERSIONS` (the const the reader consults), with the single-version pin retained for `CAPABILITY_MANIFEST_VERSION` | ST-1 |

---

## Overlapping prior suites (run them; do not renumber them)

- **`.opencode/tests/order-classification/`** — OWNS the census instrument: F-C1/F-C2 (totality over the
  registry), F-C3 (`unknown` is not declarable), F-C17 (the assertion reddens in every direction). This
  slice EXTENDS that instrument (D-11); its rows keep their ids and their subjects, and R-O2 is the one
  re-cut owed there.
- **`.opencode/tests/installable-apps/`** — OWNS the manifest/refusal/authority surface: F-2.5 (the
  installed tier's reach is exactly one command), F-2.6 (label identity and the one pattern family),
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
