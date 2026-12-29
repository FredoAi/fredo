# installed-order — Functional

> **Spec #3291 (slice 1 of 2 — "declaration & reach; NOTHING ACTS").** The installed tier's declared
> action surface (`capabilities.orderActions`, `manifestVersion: 2`), the host read and the reply's
> `orders` key, the shipped-pair registrar, and the coverage census extended to the installed
> population with the exemption datum as DECLARED data. The act leg (`OrderRun`, the confirmation for
> a run, the dispatcher, the per-attempt record) is **#3433** and is not tested here.
>
> **Verification policy: `static`** (the plan's anchored value). Every case below is a prove-a-negative
> / static-config fact read from committed instruments: a parser's typed refusal, a serialized wire
> payload, a census over committed registries, an absence sweep over source, a byte-pinned CSP and a
> capability exact-set. No case needs a running webview, and none is credited as a behavioural proof.
>
> **Evidence class per case** (G-583): `seam` = the suite drives the REAL production entry with a
> fixture the production path also supplies, and the case names that supplier; `structural` = a
> census, an absence sweep or a static pin, never credited as behaviour.
>
> **Binding names are the Architect's `### Names Block (binding)`** (`/3291` triage). No case drives a
> name that block does not own: `InstalledOrderAction`, `InstalledOrderRisk`,
> `InstalledOrderActionArgument`, `read_installed_order_actions`, `orders`, `InstalledOrderActionRecord`,
> `readInstalledOrderDeclarations`, `registerInstalledOrderSurface`, `InstalledOrderExecutorDescriptor`,
> `installedOrderExecutorFor`, `ORDER_EXEMPT_SURFACES`, `OrderCoverageReport` (`exempt`,
> `installedPopulation`, `installedFailures`), `readInstalledOrderPopulation`,
> `assertInstalledPopulationObserved`, `SUPPORTED_MANIFEST_VERSIONS`, `capability_keys_for`.
>
> **One name left this list at Spec #3433 ST-6:** the frozen scheduled-gap datum it used to carry is
> RETIRED, and every row below reads the REAL descriptor instead — `installedOrderExecutorFor(record)`
> returning `{ kind: 'installed-host-instruction', actionId, mode }`. No case drives the retired name.
>
> **Row ids are PROVISIONAL** (`F-1`..`F-16`, extended by the #3433 group to `F-17`..`F-27`), reserved on
> the first reading at the served tip `57fc911316e0947dbdae8c959da7a20396736620`; re-read the tail before
> promoting (G-549). The ids are STABLE — nothing below was renumbered by the refresh. **`F-27` is the
> #3433 class row** (the cold-boot registration drive, added round 6); the group's other rows keep their
> ids.
>
> **Value refresh (pre-testing, spec #3291): every pinned literal and line reference below was
> re-derived at the spec-branch tip `fac7cef523ce989fb37630468375675d52466280`** (not inherited from
> the planning-time reading of `57fc9113`). Each value carries `[re-derived]` (read out of the tree at
> this tip, with its source named) or `[carried]` (re-checked at this tip and unchanged). The one
> delta that mattered: the plan was authored on the served tree, where `terminal.read_output`
> (#3421) was ABSENT; the spec branch is based on `origin/main` `462ae65`, which CONTAINS it, so the
> terminal declares **two** actions and the built-in population is **6**, not 5. A row that cannot be
> re-derived is recorded `UNVERIFIED` with what is missing — never a plausible reading.
>
> **Executed (round 1) at `a74b50b05c848aa5f57430761fdac2600fb7196e`** — the `spec/3291` tip that
> carries ST-5's landed absence sweep. The per-row receipts, the commands and their exits, the printed
> populations and the plan's stale literals (by row id) are in **`## Test run record`** at the bottom of
> this file. Every case below is `[x]` because a committed instrument PASSED on that tree; the row body
> still states the EXPECTATION, so a later round never inherits a substituted value.
>
> **Commands** (repo root, through the exit-code wrapper so the exit is a reading):
>
> ```
> powershell -File .opencode/scripts/run-exitcode.ps1 -Command "pnpm --filter @fredo/ui test:run shared/order"
> powershell -File .opencode/scripts/run-exitcode.ps1 -Command "pnpm --filter @fredo/ui test:run shared/app-agent"
> powershell -File .opencode/scripts/run-exitcode.ps1 -Command "cargo test --manifest-path apps/tauri/src-tauri/Cargo.toml --lib --locked installed_apps"
> powershell -File .opencode/scripts/run-exitcode.ps1 -Command "cargo test --manifest-path apps/tauri/src-tauri/Cargo.toml --lib --locked capability_guard"
> powershell -File .opencode/scripts/run-exitcode.ps1 -Command "pnpm --filter @fredo/ui typecheck"
> ```
>
> **A green exit whose population reads `0` where the claim is a set or a count is a FAILED DRIVE**
> (G-524/G-586), never a PASS: every census/sweep case below prints its counts for exactly this reading.
>
> **The shipped population (re-derived at `fac7cef`; re-cut by #3467):** 2 registered apps, **16**
> declared actions after #3467 (wireframe **14** + `terminal.run_command` 1 + `terminal.read_output`
> 1; the pre-#3467 reading was 6 = wireframe 4 + terminal 2) — the Wireframe 14 are the binding names
> block's declaration order (`## QA Expert` in `.opencode/tmp/3467/triage.md` / the shipped surface);
> `shared/order/terminalOrderSurface.ts:163-165` declares `[TERMINAL_RUN_COMMAND_ACTION,
> TERMINAL_READ_OUTPUT_ACTION]`, pinned `terminalOrderSurface.test.ts:327`; 16 executors
> (`wireframe` 14 + the two-key `TERMINAL_ORDER_EXECUTORS`,
> `terminalOrderSurface.ts:522-527`); `DISPATCH_TABLE` **8** rows `[carried]`
> (`installed_apps/dispatch.rs:87-96`); `CapabilityId::ALL` **4** `[carried]` (`authority.rs:97`);
> `CapabilityRefusalCode::ALL` **6** `[carried]` (`authority.rs:188-197`); `InstalledAppRefusalCode::ALL`
> **22** `[carried]` (`mod.rs:256-279`, `manifest.rs:2455-2462`); `INSTALLED_APP_CSP` **8** directives
> `[carried]` (`scheme.rs:79`); `capabilities/*.json` **4** files `[carried]` (directory listing:
> `app-commands.json`, `default.json`, `installed-app-commands.json`, `mcp-bridge-dev.json` — Spec
> #3563 retired the `overlay-commands.json` third-class file with its window class).

---

## The declaration contract (AC `1.`, R-1a)

- [x] **F-1 [static][seam] — the declarability table: a valid v2 package installs, and every invalid row is refused with its EXACT code and field path.**
  Instrument: the Rust validation tests — `applications/installed_apps/order_actions.rs` tests module
  (`:510-790`, the 15 declarability rows over the ONE rule at `:178-430`) plus the manifest-level
  `capabilities.orderActions` group in `applications/installed_apps/manifest.rs` (`:2311-2462`) — run by
  the `cargo test … installed_apps` command above. `[re-derived]` (the rule lives in the NEW
  `order_actions.rs` at this tip; the pre-refresh `manifest.rs:374-471` no longer addresses it).
  Supplier (seam): production supplies the archive's `fredo-app.json` bytes through the install entry;
  the fixture supplies the manifest TEXT and drives the real parser (`manifest.rs:774`).
  Table (12 manifests, each asserted separately):
  (a) `manifestVersion: 2` with two valid rows (`notes.create` / `changing` / `undoable: true`; `notes.purge` / `destructive` / `undoable: false` + a `consequence`) → `Ok`, rows in DECLARATION order, `capabilities.version: 1` preserved.
  (b) `risk: "unknown"` → `manifest_invalid_field`, field `capabilities.orderActions[0].risk`.
  (c) `read` with `undoable: true` → `manifest_invalid_field`, field `…undoable`.
  (d) `read` carrying a `consequence` → `manifest_invalid_field`, field `…consequence`.
  (e) `changing` with `undoable: false` and NO consequence → `manifest_invalid_field`, field `…consequence`.
  (f) two rows with the same `id` → `manifest_invalid_field`, field `…[1].id`.
  (g) an arg whose `type` is `"date"` → `manifest_invalid_field`, field `…args[0].type`.
  (h) an arg with a blank `name` → `manifest_invalid_field`, field `…args[0].name`.
  (i) a **v1** manifest carrying `capabilities.orderActions` → `manifest_unknown_field`, field `capabilities.orderActions`, and its `detail` names the DECLARED version (`1`) — never the accepted set (a `detail` asserting `orderActions` is legal at v1, or one with the version clause dropped, is the G-505 shape: the category sentence would pass for the wrong condition). Asserted at `manifest.rs:2409-2430` `[re-derived]`.
  (j) `manifestVersion: 3` → `unsupported_manifest_version`, field `manifestVersion`.
  (k) a v1 manifest with NO `orderActions` → `Ok` (D-9: the accepted set is `[1, 2]`, so no installed package is bricked).
  (l) `"orderActions": []` → `Ok` with zero declared actions (not an error).
  **Expected counts:** each refusal asserts the code AND the full field string (index included); `InstalledAppRefusalCode::ALL` still has length **22** `[carried]` (`mod.rs:256-279`; the no-new-code pin is `manifest.rs:2455-2462` `[re-derived]`) and its ordered wire strings are unchanged.
  **Fails if:** an invalid row parses to `Ok`; a refusal's code differs, or its field is the bare `capabilities.orderActions` with no index, or its `detail` interpolates the accepted set `[1, 2]` where the declared version belongs; a 23rd code appears; `risk: "unknown"` is accepted at install and only refused later.

- [x] **F-2 [static][structural] — the generated authoring schema follows the parser, and its drift gate is what proves it.**
  Instrument: `schema_matches_the_committed_artifact` (`manifest.rs:3002`), `the_schema_carries_the_parser_vocabulary` (`manifest.rs:3017`), plus the new `$defs.capabilities.orderActions` assertions (`manifest.rs:3078-3097`) — all `[re-derived]`; regenerating uses `cargo test --manifest-path apps/tauri/src-tauri/Cargo.toml --lib write_the_committed_schema -- --ignored` (`manifest.rs:2974` `[re-derived]`; a generator, never run implicitly — G-480).
  Expected: `packages/fredo-authoring/schema/fredo-app.schema.json` equals the in-memory regeneration (LF-normalised); `manifestVersion` is an ordered `enum: [1, 2]` (`manifest.rs:2625-2634` `[re-derived]` — the pre-refresh `manifest.rs:2319-2324` `const` is gone); `$defs.capabilities` carries `orderActions` with the row's `if/then` consequence rule; the artifact is REGENERATED, never hand-edited.
  **Fails if:** the committed schema was hand-edited (the drift gate reddens); `manifestVersion` is still a `const`; a v2 row shape is absent from the schema; the schema's `risk` enum admits `unknown`.

- [x] **F-3 [static][structural] — the SECOND reader agrees: the authoring kit accepts a valid v2 manifest and refuses a bad row.**
  Instrument: `packages/fredo-authoring/` `check` against one fixture pair (`packages/fredo-authoring/__tests__/orderActions.test.mjs` `[re-derived]` — it drives the real `bin/fredo-app.mjs check --json`). Command: its own committed kit invocation (`.opencode/tests/installable-apps/authoring-claims.md` carries the shipped kit route; reuse it rather than inventing a second).
  Expected: the valid v2 pair passes `check`; each invalid variant of F-1 (b)–(h) is refused by the kit with a non-empty message naming the field path; the kit's id rule still comes from `top.id.pattern` (`lib/validate.mjs:341` `[re-derived]` — the pre-refresh `:316` is stale), not from a hand-written second rule.
  **Fails if:** the kit accepts a row the parser refuses (the two readers disagree — G-494); the kit's refusal is a generic message with no path.

## The reply and the consumer (AC `1.`, R-1b)

- [x] **F-4 [static][seam] — the absent-key wire rule, proven on the SERIALIZED payload, in both presence and absence.**
  Instrument: ST-2's producer tests in `installed_apps/beacon.rs` (`:1458-1607` `[re-derived]`), against the reply builder `agent_reply` (`:802-818`) and the `orders` field whose `skip_serializing_if` carries the absent-key rule (`:782-793`) — the pre-refresh `beacon.rs:799-829` now lands inside this block. Supplier (seam): production supplies the on-disk canonical manifest (re-read per call); the fixture supplies an install-root temp dir holding `id/manifest.json`. *(Note, Spec #3507 round 2 / ST-4: the host read `read_installed_order_actions` now delegates to the ONE published-declaration reader `addon_source::read_published_declaration` — registry canonical `manifest.json` or addon-folder `fredo-app.json`, registry wins on a shared id — so this install-root fixture is the winning source unchanged; the addon-folder source is asserted by the tscircuit suite's F-43/F-44.)*
  Expected, four readings of the SAME serialized JSON string:
  (a) manifest with no `capabilities.orderActions` → `read_installed_order_actions` returns `[]`, and the serialized reply contains NO `"orders"` key;
  (b) `"orderActions": []` → the same ABSENT key (never `"orders":[]`);
  (c) manifest with one valid row → `"orders"` present with exactly 1 record whose key set is exactly `id, label, description, risk, undoable, args` (+ `consequence` only where the rule requires it);
  (d) a reply whose snapshot leg FAILED (`ok: false`, no `snapshot`) still carries `orders` (a closed window can still declare).
  **Edge:** the read has NO cache — rewrite the on-disk manifest, call again, and the NEW value is read.
  **Fails if:** the absent case serializes `"orders": null` or `"orders": []`; the present case carries a record with a `capability`/`hostAction` routing field (D-10 forbids it); a fixture that merely OMITS the key is offered as the absence proof (G-413); a cached set survives the rewrite.

- [x] **F-5 [static][seam] — the consumer leg: the real wire shape registers through the SHIPPED pair; the absent shape registers nothing.**
  Instrument: ST-3's tests — `shared/app-agent/__tests__/installedOrder.test.ts:168-220` `[re-derived]` (built on the shipped `installedSnapshot.test.ts` spy pattern, `:51-53` `[carried]`). Supplier (seam): production supplies the reply over `fredo:installed-agent:reply`; the suite supplies both payloads through the stubbed `adapterBridge`.
  Expected:
  (a) fed a reply carrying ONE record: `readInstalledOrderDeclarations(appId)` resolves that record;
  `readOrderSurface(appId).actions` has length 1; the executor census' keys are EXACTLY the declared-id
  union and each value is the REAL route descriptor produced by `installedOrderExecutorFor(record)` —
  `{ kind: 'installed-host-instruction', actionId, mode }`, with `mode: 'invoke'` iff the record carries
  `hostAction` and `'local'` otherwise (**re-cut by Spec #3433 ST-6**: this leg asserted the frozen
  scheduled-gap datum, which is retired; a census value that is `undefined`, or a frozen datum under a
  new name, reddens here);
  (b) fed the absent-key reply: resolves `null`, `listOrderSurfaceAppIds()` and `readOrderCoverage().declared` are UNCHANGED (no empty surface is registered);
  (c) no second registry: `registerInstalledOrderSurface` writes through `registerOrderSurface` + `registerOrderExecutors` only (assert the same report reads it, and that no parallel map is exported).
  **Fails if:** the present case registers nothing, or registers with a different executor value; the absent case registers an empty surface (the app list grows); the executor census carries a key with no declaration (the census would report an orphan and F-7 reddens).

- [x] **F-6 [static][seam] — the registrar is fail-closed: a record that breaks the rule is NOT registered and is REPORTED.**
  Instrument: ST-3's tests — `shared/app-agent/__tests__/installedOrder.test.ts:226-256` `[re-derived]` (the same file as F-5).
  Expected: a record with `risk: 'unknown'`, and one with `read` + `undoable: true`, are each refused; `readOrderSurface(appId)` does not contain them; the failure appears as an `installedFailures` entry naming `{appId, reason}` on the next observation.
  **Fails if:** the bad record is silently dropped (`installedFailures` empty — a drop is not a refusal); the bad record is registered and only fails later; the registrar throws an untyped error instead of recording a typed failure.

## The census (AC `1.`, R-1c / R-1d)

- [x] **F-7 [static][structural] — the census reports the installed population on the same terms, and the `0` is READABLE.**
  Instrument: ST-4's census legs `shared/order/__tests__/orderClassification.test.ts:503-597` (count `:504-542`; unobserved `:544-554`; failure `:556-571`) **and** the enumerator legs `shared/app-agent/__tests__/installedOrder.test.ts:262-322` (count `:263-301`; zero `:303-321`) `[re-derived]` — the shipped `readOrderCoverage()` / `assertOrderCoverageTotal()` pair EXTENDED (D-11), never a second census.
  Expected at `fac7cef`, with the MOUNT SET named because the count is a function of it:
  (a) BOTH shipped built-in mounts (wireframe **14** + terminal 2 = **16** declared after #3467; pre-#3467: 4 + 2 = 6) plus one installed app declaring 2 → `declared === 18`, `classified === 18`, `unclassified === []`, `orphans === []`, `installedPopulation === 'observed'`, `installedFailures === []`, `apps` contains `notes-app`.
  (b) The LANDED legs mount `registerWireframeOrderSurface()` ONLY (no terminal), so they read `declared === baseline + 2` = **16** — a DERIVED assertion (`orderClassification.test.ts:526`, `installedOrder.test.ts:290-291`, where `WIREFRAME_ORDER_SURFACE.actions.length + 2 === 16`; pre-#3467: 4 + 2 = 6). A tester who also registers the terminal mount must read **18**; 16 with BOTH built-ins and the installed app registered is a FAILED DRIVE, and so is 18 from the wireframe-only leg.
  (c) A COMPLETE observation over ZERO installed apps → `installedPopulation === 'observed'` and the built-in count only: **14** on the landed wireframe-only leg (`installedOrder.test.ts:318`; pre-#3467: 4) / **16** with both built-in mounts (pre-#3467: 6). The count is identical to the unobserved read — only the marker discriminates. The counts are PRINTED (`[installed-order census]`, `[installed-order F-7]`, `[installed-order F-7 zero]`).
  **Population:** every id in `listOrderSurfaceAppIds()` plus every entry `listInstalledApps()` (`shared/installed-apps/client.ts:179` `[carried]`) returns.
  **Fails if:** the census reads only the host registry — `readOrderCoverage()` (`orderClassification.ts:508-562` `[re-derived]`) is the ONE census and it carries the marker and the failures (`:559-560`); an installed-order read that prints the built-in count with `installedPopulation: 'not-observed'` after a completed enumeration reddens on the MARKER. The trap, named: an UNOBSERVED read prints the SAME count as an OBSERVED zero, so only the marker discriminates (G-520).

- [x] **F-8 [static][structural] — an unobserved or failed population FAILS CLOSED; it is never a zero.**
  Instrument: as F-7 — `shared/app-agent/__tests__/installedOrder.test.ts:328-380` (timeout `:329-352`, refused listing `:354-364`, malformed entry `:366-374`) and `shared/order/__tests__/orderClassification.test.ts:556-571` `[re-derived]`.
  Expected: one failing `listInstalledApps()` entry (or a reply timeout for one app) → `installedFailures` names `{appId, reason}` (`{appId:'gone-app', reason:'reply-unavailable'}` for the timeout leg — the `INSTALLED_ORDER_REPLY_UNAVAILABLE` token), `installedPopulation` is NOT `'observed'`, the declared count is only the built-ins, and BOTH `assertOrderCoverageTotal()` and `assertInstalledPopulationObserved(report)` throw, naming the app.
  **Fails if:** a failed read is recorded as zero declared (indistinguishable from "declares nothing"); the marker reads `'observed'` while a failure exists; the assertion returns a report instead of throwing.

- [x] **F-9 [static][structural] — the reddening control: an `unknown` verdict THROWS, on BOTH tiers, with the unreddened pass case beside it.**
  Instrument: ST-4's census legs — `shared/order/__tests__/orderClassification.test.ts:603-658` `[re-derived]` (a `:604`, b `:610`, c `:628`, d `:642`).
  Procedure and expected:
  (a) PASS: register a valid declaration + its executor → `assertOrderCoverageTotal()` returns, `unclassified === []`;
  (b) RED (built-in): register a valid declaration, then mutate the registered action's `risk` to `'unknown'` PAST registration (registration refuses `unknown`, so the probe must bypass it); FIRST assert the mutation landed (`readOrderSurface(appId).actions[0].risk === 'unknown'`), THEN `readOrderCoverage().unclassified` equals `[{appId, actionId}]` and `assertOrderCoverageTotal()` throws `OrderCoverageError` naming `appId/actionId`;
  (c) RED (installed): the same probe routed through `registerInstalledOrderSurface` under an installed app id throws the same;
  (d) after disposing each probe, re-read the pass case and get (a)'s reading again.
  **Fails if:** the assertion counts declarations instead of classifying them (b)/(c) return a report; the landing assertion is skipped (a registration that silently ignores the probe would read identically to a correct one — the non-vacuity guard); only the pass case exists (a census that never sees the probe); the throw names no id.

## One action path and the exemption datum (AC `2.`, R-2a / R-2b / R-2c)

- [x] **F-10 [static][structural] — the host half of the absence check: exactly ONE order-dispatch entry, derived from the tree.**
  **LANDED and PASSING at `a74b50b`** (ST-5). The pre-ST-5 `UNVERIFIED — instrument absent` reading is
  superseded: `apps/ui/src/shared/order/__tests__/orderDispatchPaths.test.ts` exists and runs. The
  lawful entry is `export function dispatchOrderSelection(` at
  `apps/ui/src/shared/order/useOrderSkillDispatch.ts:923` `[re-derived]` — the pre-refresh `:801` is
  stale — and it is the only declaration of that entry in the tree (the sweep counts the DECLARATION,
  so the module's own in-module call site is not an entry).
  Instrument: the vitest sweep named above (`SWEEP_ROOT = '/src'`, the shipped
  `import.meta.glob('/src/**/*.{ts,tsx}', {query:'?raw', …})` source definition, the shipped
  `isTestPath`, `stripComments`), run by `pnpm --filter @fredo/ui test:run shared/order`.
  **Receipt (C1b):** 8/8 tests pass, `EXITCODE=0`; printed
  `[order-dispatch F-10] root=/src scanned=382 excluded=326 dispatchEntries=1
  at=[/src/shared/order/useOrderSkillDispatch.ts] additional=0 exemptViolations=0` — twice (the
  non-vacuity leg and the entry leg), plus the invocation-is-not-an-entry and the both-ways
  cardinality legs.
  Population, DERIVED (never a hand list — G-441): `import.meta.glob('/src/**/*.{ts,tsx}', {query:'?raw', import:'default', eager:true})` — the shipped sweep's own source definition (`confirmGate.test.ts:236-241` `[carried]`; `isTestPath` `:242` `[re-derived]`), test paths excluded by the shipped `isTestPath`, comments stripped (code, not prose).
  Expected: prints the root, the scanned count and the excluded count; asserts exactly **1** entry (`export function dispatchOrderSelection(`, `useOrderSkillDispatch.ts:923`) and **0** additional entries; a zero-file scan FAILS the case (the shipped sweep's `sources.length > 100` guard is the precedent, `confirmGate.test.ts:366` `[re-derived]`).
  **Fails if:** a second dispatch entry exists and the sweep still reads 1 (the planted-second-entry control below reddens); the scan matches nothing (moved/renamed token) and reads as "no additional paths" — a FAILED DRIVE; the sweep counts a MENTION (a barrel re-export, an import list) and reddens on a correct file.
  **Controls the instrument must carry:** a planted token in a synthetic `/src/__synthetic__/` source is FOUND, a DIFFERENT token is not counted, and a synthetic SECOND entry is reported. Cardinality is refused BOTH ways (0 and 2+).

- [x] **F-11 [static][structural] — the installed half: exactly ONE call route, pinned by the shipped source check.**
  Instrument: the SHIPPED `the_child_client_is_the_dispatchers_single_door` (`scheme.rs:1593` `[re-derived]` — the pre-refresh `:1592` is off by one) and `the_bootstrap_source_carries_all_five_hooks_and_the_contracts` (`scheme.rs:1521` `[carried]`), over `BOOTSTRAP_SCRIPT = include_str!("bootstrap.js")` (`scheme.rs:71` `[carried]`). Command: the `cargo test … installed_apps` form.
  Expected: `BOOTSTRAP_SCRIPT.matches("\"installed_app_invoke\"").count() == 1` (`scheme.rs:1610-1614` `[carried]`); exactly one `invoke: invokeAction` assignment (`bootstrap.js:523` `[re-derived]`); one `window.__FREDO_INSTALLED__` assignment (`bootstrap.js:517` `[carried]`) that precedes the mount; no `eval(` and no `new Function`; none of the six authority codes authored in the document.
  **Fails if:** a second transport command name appears (the count equality reddens in BOTH directions — 0 is a broken sweep, 2 is a widening); the route moves behind a second global or a second assignment; the document starts authoring a refusal code.
  **Scope note (delta, recorded in the plan's `## Discussion` QA-1):** the Vite root (`apps/ui`) cannot glob into `apps/tauri/src-tauri/.../bootstrap.js`, so the installed half is this Rust pin and NOT part of F-10's glob.

- [x] **F-12 [static][structural] — the exemption datum is REPORTED, and the terminal is NOT in it (SA-2).**
  Instrument: ST-4's census legs — `shared/order/__tests__/orderClassification.test.ts:394-449` `[re-derived]` — on the shipped mounts (`registerWireframeOrderSurface()` + `registerTerminalOrderSurface()`).
  Expected, exact and IN ORDER: `report.exempt` equals `[{surfaceId:'doom', provenance:'decided', declared:0}, {surfaceId:'launcher', provenance:'proposed', declared:0}]`; **`declared === 16`** (**re-cut #3467**: wireframe 14 + terminal 2; pre-#3467 reading 6, wireframe 4 + terminal 2, with `terminal.run_command` AND `terminal.read_output` INSIDE the count); `report.apps` contains `terminal`; the terminal is not an exempt member. `ORDER_EXEMPT_SURFACES` is the DECLARED const the census reads.
  **Fails if:** the terminal is listed exempt; a `provenance` is dropped or the pair is reordered; `declared` excludes the terminal's actions (4 instead of 6); the census INFERS the set from "not registered" — `doom` is unregistered today, so an inferred set reads IDENTICALLY on this tree, which is why the discriminating control is F-13's probe, not today's reading (G-520).

- [x] **F-13 [static][structural] — an added path into an exempt surface REDDENS the census.**
  Instrument: as F-12 — `shared/order/__tests__/orderClassification.test.ts:455-497` `[re-derived]` (three probes: `doom`, `launcher`, and an executor-census-only probe).
  Expected: registering a probe surface under `doom` makes `exempt[0].declared === 1` and the census assertion throws naming `doom`; the same for `launcher`; the probe is disposed and F-12's zero reading is re-taken and must return.
  **Fails if:** the report says `declared: 1` for `doom` and the assertion still passes (a report instead of a gate); the throw does not name the surface; an INFERENCE-based exemption stays silent because the probe never registers through the shipped pair — that is exactly the synthetic-source leg of F-14.

- [x] **F-14 [static][structural] — the sweep half of AC `2.`: a path into an exempt surface produces a NAMED violation, and the shipped tree produces ZERO.**
  **LANDED and PASSING at `a74b50b`**, same instrument as F-10 (the earlier `UNVERIFIED — instrument
  absent` reading is superseded). **Receipt (C1b):** the shipped-tree leg prints
  `[order-dispatch F-14] root=/src scanned=382 excluded=326 dispatchEntries=1 additional=0
  exemptViolations=0` and asserts `report.violations` is `[]`; the three synthetic legs each produce a
  NAMED violation and the assertion THROWS naming the surface — `leg (i)` a `registerOrder*` call
  whose surface key is the exempt id, `leg (ii)` a dispatch row naming it (both an action-id namespace
  and a surface operand), `leg (iii)` the planted-token A/B (the shipped map stays clean, the planted
  map reddens, and a comment mention strips to zero). The exempt ids are proven present in the scanned
  population (the datum's own `surfaceId` literal is asserted from
  `orderClassification.ts`), so the zero is discriminating, not an empty scan.
  Expected: three synthetic sources — (i) one registering an action under an exempt id, (ii) one naming an exempt surface in a dispatch row, (iii) the planted-token control — each produce a named violation and a non-zero exit; the shipped tree produces ZERO violations and its scanned/excluded counts are printed.
  **Fails if:** the synthetic exempt-path sources produce zero violations (a checker that cannot redden); the shipped-tree leg produces a violation (a false positive); the sweep quietly excludes the path it is meant to scan (report the excluded count — G-441).

## The installed channel is not widened (AC `3.`, R-3a / R-3b)

- [x] **F-15 [static][structural] — the no-widening line, RE-DERIVED from the config rather than restated.**
  Instrument: the OWNING pins, re-executed — `exactly_one_capability_reaches_the_installed_tier` (`capability_guard.rs:470` `[carried]`), `the_built_in_capability_still_targets_the_whole_built_in_class` (`:608` `[carried]`), `the_acl_audit_passes_the_shipped_set_and_reddens_on_each_widening` (`:641` `[carried]`) — plus ST-5's presence assertion that they still exist (**landed at `a74b50b`**: all three ids appear PASSING in the C4 receipt, with the file's other 12 legs — `running 15 tests` / `15 passed; 0 failed` / `EXITCODE=0`). Commands: the `cargo test … capability_guard` form and the `cargo test … installed_apps` form — re-executed by this round: `capability_guard` **15 passed, 0 failed** and `installed_apps` **341 passed, 0 failed, 1 ignored** (C4, C3).
  Expected, from a DIRECTORY LISTING of `capabilities/` (**4** files today `[carried]`: `app-commands.json`, `default.json`, `installed-app-commands.json`, `mcp-bridge-dev.json` — Spec #3563 retired `overlay-commands.json` with its window class): exactly 1 file matches the installed probe label; it is `installed-app-commands.json` with `windows == ["installed-*"]`, no `webviews`, no `remote`, `permissions ==` the ordered 8-entry named companion-host set (`core:event:allow-listen`, `core:event:allow-unlisten`, `core:event:allow-emit`, `allow-companion-binding-get`, `allow-companion-binding-teleport`, `allow-installed-apps-list`, `allow-llm-chat-with-status`, `allow-installed-app-invoke`) with every `core:*` entry inside the 3-entry `core:event` allowlist (Spec #3502 re-cut); `app-commands.json` has `windows == ["main","terminal","doom","app-*"]` and `permissions == ["default"]`; `COMMAND_MANIFEST` contains `installed_app_invoke`; `lib.rs`'s `generate_handler!` registers it; `permissions/app/default.toml` carries `"allow-installed-app-invoke"`. Sets: `CapabilityId::ALL` **4** ordered `[carried]` (`authority.rs:97`), `CapabilityRefusalCode::ALL` **6** ordered `[carried]` (`authority.rs:188-197`), `DISPATCH_TABLE` **8** rows ordered `[carried]` (`dispatch.rs:87-96`).
  **Fails if:** the installed capability gains a permission outside the ordered named set, a `core:*` outside the 3-entry `core:event` allowlist, a `webviews`/`remote` entry or a per-app label; a second capability file matches `installed-*`; a built-in pattern is lost or reordered; a dispatch row is added/removed/reordered. The audit's own mutation legs are the proof the instrument bites (a green pin that could not fail is not evidence).

- [ ] **F-16 [static][structural] — RE-CUT by Spec #3568 — the BASELINE child policy is byte-identical to its pinned eight-directive literal (the port-bearing policy is `local-backend` F-16's).**
  Instrument: `the_csp_string_is_exactly_the_plans_and_the_tauri_config_csp_is_untouched` (`scheme.rs:1706` at the read base) and `the_csp_audit_passes_the_shipped_policy_and_reddens_on_each_widening` (`scheme.rs:1894`), plus the test-local baseline audit `audit_installed_csp` (`scheme.rs:1810`). Command: the `cargo test … installed_apps` form. The policy itself is `INSTALLED_APP_CSP` (`scheme.rs:98`). Line numbers re-pointed at the read base (`origin/main` tip `457a201c`); re-read before promotion (G-550). The re-cut is a REWRITE (G-555): the prior clause read `'unsafe-eval'` **anywhere** — that overclaims once the port-bearing policy (`installed_app_csp_for(Some(port))`, owned by `local-backend` F-16, re-cut by Spec #3568) carries `'unsafe-eval'` in `script-src` for a running declaring document.
  Expected: `INSTALLED_APP_CSP` byte-equal to the 8-directive literal IN ORDER (`default-src 'none'`; `script-src 'self'`; `style-src 'self' 'unsafe-inline'`; `img-src 'self' data:`; `font-src 'self' data:`; `connect-src ipc: http://ipc.localhost`; `base-uri 'none'`; `form-action 'none'`); `installed_app_csp_for(None) == INSTALLED_APP_CSP` byte-for-byte; `audit_installed_csp(INSTALLED_APP_CSP) == []`; `tauri.conf.json` does not mirror the child policy; every non-declaring / non-running child response carries the baseline (`to_http_response` writes the policy from `request_csp`); the port-bearing policy (the running declaring app's own `Route::App` responses) is NOT this row's subject.
  **Fails if:** added (`frame-src 'self'`), removed or reordered directives in the BASELINE constant; a widened `default-src`; `'unsafe-inline'` in `script-src` or `'unsafe-eval'` **on the baseline policy** (`INSTALLED_APP_CSP` / `audit_installed_csp`); `connect-src` opening egress (`'self'`, `*`, `http:`, `https:`, `ws:`, `wss:`); or a non-declaring / non-running document served a policy other than the baseline. The three shipped mutation legs are the reddening control.
  **Prior evidence note:** the `[x]` receipt at `a74b50b` (C4) was taken on the pre-re-cut clause ("`'unsafe-eval'` anywhere"); re-execute this re-cut at the tested tip — the baseline constant is unchanged by Spec #3568 (its `local-backend` F-16 owns the port-bearing allowance).

---

## #3433 — the ACT leg: the routing key, the host carrier, the frontend seam, the census swap (R-2h, R-3a, R-4a–R-4d)

> **Spec #3433 EXTENDS this suite IN PLACE** (every #3291 row above keeps its id and its subject).
> The rows below are the act leg's: the declared row gains its **routing key** (`hostAction`,
> `manifestVersion: 3`), the host carries an ORDERED step list into the installed document and brings
> the per-step `outcomes` back on the EXISTING beacon, the frontend seam `runInstalledOrderSteps`
> rides the EXISTING request/reply pair, and the frozen scheduled-gap datum is REPLACED by a REAL
> executor descriptor (`{ kind: 'installed-host-instruction', mode }`) whose route the tier can actually
> enter. The wire is unchanged in KIND: the request gains `steps`, the reply gains `outcomes` and
> `snapshotBound` — no new event, no new command, no new capability.
>
> **Evidence class per row** (G-583): `seam` = the row drives the REAL production entry with a
> fixture the production path also supplies, and names that supplier; `structural` = a census, an
> absence sweep or a static pin, never credited as behaviour; `live` = a running system.
> **Policy:** #3291's rows above were authored under a `static` policy and stay as executed. The rows
> below belong to #3433, whose plan declares `live` ONCE — and two of them (F-23, F-24) are the live
> receipts that spec cannot ship without.
>
> **Row ids are PROVISIONAL** (`F-17`..`F-26`), reserved at `6c027efe2d6b2f0293c6aae434815a47b4d4aab4`
> after reading this file's tail (`F-16`); re-read before promotion (G-549).
>
> **Constants re-derived at that tip** (never carried): `DISPATCH_TABLE` **8** rows in order
> (`installed_apps/dispatch.rs:87-96`) · `CapabilityId::ALL` **4** (`authority.rs:97`) ·
> `CapabilityRefusalCode::ALL` **6** in order (`authority.rs:188-197`) · `BEACON_MAX_BYTES`
> **16384** and `BEACON_MAX_NODES` **120** (`beacon.rs:110`, `:132`) · `SUPPORTED_MANIFEST_VERSIONS`
> `[1, 2]` → **`[1, 2, 3]`** (`manifest.rs:74`) · `MANIFEST_ORDER_ACTION_KEYS` **7** → **8** for v3,
> `MANIFEST_ORDER_ACTION_REQUIRED_KEYS` **6** (`order_actions.rs:66-81`) · `ORDER_RUN_MAX_STEPS`
> **8** and `RUN_REPORT_MAX_NODES` **24** (the plan's binding names) · `INSTALLED_SNAPSHOT_TIMEOUT_MS`
> **4000** shipped, `INSTALLED_ORDER_RUN_TIMEOUT_MS` **8000** new (`shared/app-agent/index.ts:173`).

- [ ] **F-17 [seam] (R-2h, ST-1) — the routing key across its FOUR readers: a v3 row with `hostAction` installs, and every reader refuses the same two wrong shapes at the SAME field path.**
  **Producer:** the fixture package is QA's (`build-behaviour-fixtures.mjs`, plan D-1); the readers are
  the product's. **Four legs, one value:**
  **(a) Rust rule** — `read_order_actions` accepts `hostAction` at `manifestVersion: 3`; a **v2**
  package carrying `hostAction` is `ManifestUnknownField` at
  `capabilities.orderActions[0].hostAction`; a `hostAction` naming an action NOT in `DISPATCH_TABLE`
  is `ManifestInvalidField` at the same path. A v3 row WITHOUT `hostAction` is legal (the app-local
  step kind).
  **(b) generated schema** — `packages/fredo-authoring/schema/fredo-app.schema.json` equals the
  in-memory regeneration (the drift gate `schema_matches_the_committed_artifact`), with
  `manifestVersion.enum` an ordered `[1,2,3]` and the row `$defs` carrying `hostAction`
  conditional on the declared version. **Regenerated, never hand-edited** — the generator runs
  `cargo test … write_the_committed_schema -- --ignored`.
  **(c) authoring kit** — `validate.mjs` refuses the SAME two shapes with the SAME `code` AND `field`
  as (a), via the committed `node packages/fredo-authoring/bin/fredo-app.mjs check <dir> --json`.
  **(d) registrar** — the serialized reply's record carries `hostAction` in the PRESENT case and
  carries NO `hostAction` key at all in the ABSENT case (G-413: absent, never `null`).
  **Expected:** all four agree; v1 and v2 keep their EXACT key sets (v1 has no `orderActions`, v2 has
  the shipped 7); no new refusal code (the installer vocabulary stays frozen).
  **FAILS IF:** a v2 package carrying `hostAction` is ACCEPTED (the named mutation: v2's key set gains
  `hostAction` — leg (a) and (b) both redden); the schema is hand-edited (drift gate red); the kit
  accepts what Rust refuses (code or field disagree); `hostAction: ""` is accepted (an empty routing
  target is not a routing target).
  **Edge:** a `hostAction` naming `application_data_declare` (a table row, legal but not an order
  action); a v3 manifest with NO `orderActions`; a v3 row whose `consequence` is absent (the
  declarability rule unchanged); the same `hostAction` on two rows (legal — the declaration is the
  per-row datum).

- [ ] **F-18 [seam] (R-2h, R-3a, ST-5) — the carrier: a host-authored statement, ONE accepted payload kind, `outcomes` as an ADDED key, bounds reused verbatim.**
  **Legs (all executed):**
  **(a) the statement places DATA at a string position** — `run_order_statement(nonce, steps_json,
  max_nodes)` built like `report_agent_statement` (`beacon.rs:495-508`): a step label/arg containing
  `'`, `\`, a newline and `</script>` round-trips intact and can never close the literal (unit leg);
  the caller splits back out on decode.
  **(b) `classify_payload` is UNCHANGED** — a beacon body carrying `appId` + `components` + `outcomes`
  is the ONE kind (`installed.beacon.ingress` `accepted`); a body with `outcomes` but NO `components`
  is `malformed`; a body of a NEW kind is `malformed` (there is no second arm).
  **(c) the bounds are the shipped ones — the read leg is unchanged and the act leg has its own
  window (RE-CUT by Spec #3507 round 2 / ST-5)** — `BEACON_MAX_BYTES = 16384`, the **read leg**
  `BEACON_TIMEOUT_MS = 2000` and `BEACON_NONCE_TTL_MS = BEACON_TIMEOUT_MS = 2000` unchanged,
  `BEACON_NONCE_STORE_CAP = 64`, `BEACON_MAX_NODES = 120` unchanged; the **act leg** (`steps`
  present) waits `BEACON_RUN_TIMEOUT_MS = 6000` (below the frontend's
  `INSTALLED_ORDER_RUN_TIMEOUT_MS = 8000`, so the host still settles first with a typed reason) and
  the nonce TTL **follows the correlation that minted it** (a nonce minted for the 6 s act-leg
  window expires at 6 001 ms; a read-leg nonce still expires at 2 001 ms — no single global TTL);
  the run report projects ≤ `RUN_REPORT_MAX_NODES = 24` components beside ≤ `ORDER_RUN_MAX_STEPS = 8`
  outcomes.
  **(d) an oversize report is a TYPED failure, and the two LAYERS use DIFFERENT literals — this row
  names both so a verdict grepping Rust never reads a false negative.** The **HOST** speaks its own
  vocabulary: the beacon outcome's `reason()` is **`oversize`** (`beacon.rs:309`, the ingress span's
  `reason` field) and the correlated reply's `reason` string **starts with `oversize: `**
  (`beacon.rs:2701`, `reason.starts_with("oversize: ")`) — the typed `BeaconOutcome::Oversize` /
  `BeaconFailure::Oversize { bytes }`, never a silent drop. The **FRONTEND RECORD** speaks its own: the
  run entry's `detail` is the record token **`report-oversize`** (`OrderRunEntry.detail`, the same class
  as `step-timeout`), never a `CapabilityRefusalCode`. **The row's assertion is the CHAIN, not one
  spelling:** host `oversize` (outcome + reply prefix) ⇒ the frontend maps it to the record detail
  `report-oversize` on the affected step ⇒ the settle is a named failure, **never an empty success**.
  `scheme.rs` is **NOT edited** (the route, the nonce store and the bounds are reused verbatim).
  **FAILS IF:** a new payload KIND or a second `classify_payload` arm appears; the statement concatenates
  a step value into SOURCE (the hostile-literal leg reddens); an oversize report is silently dropped or
  truncated into a success; `scheme.rs` differs from the base; **or the row is judged on ONE layer only**
  — the host's vocabulary and the record's are DIFFERENT literals by design (`oversize` /
  `timeout` / `invalid-report` on the wire, `report-oversize` / `step-timeout` in the record), so a grep
  for one spelling on the other layer finds nothing and that is a READING ERROR, not a defect (the
  cross-layer mapping is the subject).
  **Edge:** a nonce containing a quote; a report at EXACTLY the byte cap (accepted — the boundary
  control); **an `outcomes` index the run never had** — the host refuses it as `invalid-report` with the
  detail naming the index and the step count (`invalid-report: outcomes[0].index 7 was never dispatched
  (3 step(s))`), the reply carries NO `outcomes` (a refused report is never a success), and the record
  surfaces `report-unavailable`; **two outcomes for the SAME index** (the same typed refusal); an ABSENT
  `outcomes` key (not a contradiction — it reads as zero outcomes); a step whose label is 4 KB (host
  `oversize` ⇒ record `report-oversize`).

- [ ] **F-19 [seam] (R-4c, ST-5) — a refusal crosses back as the SHIPPED code, the absent case carries no key, and each literal is named on its own LAYER.**
  **Expected:** an installed step the tier refuses yields `InstalledOrderStepOutcome.status: 'refused'`
  with `detail` equal to the shipped wire spelling (`consent_required`, `action_not_declared`,
  `action_not_grantable`, `scope_denied`, `caller_unknown`, `app_not_installed`) — the SAME code the
  tier already emits, never a run-specific code; a PERFORMED step carries **no `detail` key** (absent,
  never `null`, never `''` — G-413, and the wire is asserted as a SERIALIZED string, not as an object
  read back through the authoring type).
  **The two layers, stated so a verdict greps the right one:** the ENTRY's `detail` is a
  `CapabilityRefusalCode` **or** one of the plan's RECORD tokens (`declaration-changed`,
  `report-unavailable`, `report-oversize`, `step-timeout`, `target-unreachable`,
  `target-unestablished`, `target-absent`) — never a host failure token; the HOST's own refusal
  vocabulary on the reply's `reason` is `oversize` / `timeout` / `invalid-report` (`invalid-report: …`
  with the contradiction named). A host token can only reach the record through its record-token
  translation, and the row asserts the translation, not a shared spelling.
  **FAILS IF:** a seventh code appears (`refusal_codes_are_the_six_wire_strings` reddens), a refusal is
  reported as `failed` (the tier's decision is not a fault — R-4/authority point 4), `detail: null` is
  emitted, or one layer's literal is asserted on the other (the cross-layer reading error).
  **Edge:** a performed step beside a refused one in the same report; a refusal on the LAST step (the
  halt path, `order-run` F-RUN-4); a step whose `detail` is a RECORD token (a timeout) rather than a
  code.

- [ ] **F-20 [seam] (R-1b, R-2h, ST-6) — the frontend seam rides the EXISTING pair, and its absent-`steps` shape is byte-identical to the shipped read.**
  **Expected:**
  **(a)** with `steps` ABSENT, the request payload emitted by `readInstalledAppSnapshot` /
  `readInstalledOrderDeclarations` is byte-identical to the pre-change payload (`{requestId, appId}` —
  no `steps` key at all), and the REPLY is byte-identical too: a READ reply carries NEITHER `outcomes`
  NOR `snapshotBound` (`beacon.rs:2602-2622`: the read leg populates `snapshot` alone), so the shipped
  consumers see exactly the wire they saw before;
  **(b)** with `steps` PRESENT, `runInstalledOrderSteps(appId, steps)` resolves an
  `InstalledOrderRunResult` carrying `outcomes` (≤ 8, one per dispatched step) and `snapshotBound`
  present **iff** the reply's `snapshot` came from the run report (`24`), absent otherwise — both keys
  asserted on the SYMMETRIC difference of the serialized reply (present case has them, absent case has
  neither), never on a key read through the authoring type;
  **(c)** no new event pair, command or capability — the events are still
  `fredo:installed-agent:request` / `:reply` (`shared/app-agent/index.ts:167-170` ↔
  `beacon.rs:146-148`), and the request's ONE added key is `steps` (there is no second request event to
  disambiguate the reply shape from);
  **(d)** the await is bounded by `INSTALLED_ORDER_RUN_TIMEOUT_MS = 8000` and settles as a TYPED
  failure — the RECORD detail token `step-timeout` (a host `timeout` reaching the record is the
  translation this row binds, per F-18(d)/F-19's layer split), never as a silent zero.
  **FAILS IF:** a `steps`-absent request gains a key (the read leg's wire contract changes for
  everybody); a `steps`-absent REPLY gains `outcomes` or `snapshotBound`; `snapshotBound` is absent
  while the snapshot was bounded (the bound becomes unreadable — an "exposes 24" claim); a timeout
  resolves as success; or a new event/command name appears.
  **Edge:** a reply carrying `outcomes` with NO `snapshot`; an app that answers `ok:false` with a
  `reason`; two runs in flight in the same turn (the requestId correlation separates them); an
  `outcomes` array longer than the node bound (every entry survives — the outcomes are never truncated
  to `snapshotBound`).

- [ ] **F-21 [structural] (R-4c, AC-4 clause (e); RE-CUT by Spec #3502) — the installed ACL is not widened beyond the named companion-host boundary: a construction proof over the named files, with a control that bites.**
  **Expected:** `capabilities/` enumerated by directory listing is **4** files (`app-commands.json`,
  `default.json`, `installed-app-commands.json`, `mcp-bridge-dev.json` — Spec #3563 retired the
  `overlay-commands.json` third-class file); the ONE
  file matching `installed-*` is `installed-app-commands.json` with `windows: ["installed-*"]`, no
  `webviews`, no `remote`, and `permissions` exactly the ordered 8-entry named companion-host set
  (`core:event:allow-listen`, `core:event:allow-unlisten`, `core:event:allow-emit`,
  `allow-companion-binding-get`, `allow-companion-binding-teleport`, `allow-installed-apps-list`,
  `allow-llm-chat-with-status`, `allow-installed-app-invoke`; every `core:*` entry inside the 3-entry
  `core:event` allowlist; bytes equal to `INSTALLED_CAPABILITY_FILE_LITERAL`); `app-commands.json` still
  `windows: ["main","terminal","doom","app-*"]`, `permissions: ["default"]`; `DISPATCH_TABLE` **8**
  rows in order; `CapabilityId::ALL` **4** in order; `CapabilityRefusalCode::ALL` **6** in order. The
  #3291 order-action slice adds none of these: print the round's diffstat over
  `installed_apps/scheme.rs`, `installed_apps/dispatch.rs`, `installed_apps/authority.rs`,
  `installed_apps/scope.rs` and every file under `capabilities/`, and attribute each hunk — to #3291's
  own order-action change, to Spec #3504's local backend, or to Spec #3502's named-set re-cut — no
  hunk may add a permission outside the ordered named set, a `webviews`/`remote` entry, or a new
  capability file.
  **The control:** a COPY of the dispatch-table assertion with a planted 9th row must go RED (a
  green pin that could not fail is not evidence).
  **FAILS IF:** a 9th dispatch row, a 5th capability id, a 7th
  code, a 6th capability file, a permission outside the ordered 8-entry named set, a `core:*` outside
  the 3-entry `core:event` allowlist, or a `webviews`/`remote` entry appears.
  **Edge:** a `hostAction` naming a table row is NOT a widening (the table is unchanged — the name is
  the declaration's datum); a capability JSON reformat with identical semantics still fails the empty
  diff (report it, do not wave it through).

- [ ] **F-22 [seam] (R-4a, R-4b, ST-6) — the census swap: each declaration pairs with a REAL route, and the coverage assertion stays FAILABLE.**
  **Expected:** `installedOrderExecutorFor(record)` returns
  `{ kind: 'installed-host-instruction', actionId, mode }` with `mode: 'invoke'` iff the record carries
  `hostAction` and `'local'` otherwise; the installed census (`readOrderExecutorsForTests(appId)`)
  holds that descriptor per declared id; `assertOrderCoverageTotal()` PASSES over the real population
  and THROWS `OrderCoverageError` for a planted declaration with no descriptor (the reddening control —
  the assertion must still be able to fail, or the swap silently retired the invariant).
  **FAILS IF:** `mode` is `'invoke'` for a record with no `hostAction` (an app-local step routed to the
  capability relay — the named mutation: ignore the record's routing key), the coverage assertion
  passes for an unpaired declaration (a tautology pinned green), or a record's id is not the descriptor's
  key.
  **Edge:** an empty declared set (nothing registered, no surface added); a descriptor for a record
  whose `hostAction` names a table row the package does not declare (the tier decides per call — F-24);
  the built-in census untouched.

- [ ] **F-23 [live] (R-4b, R-4d, SC-2 pass+refuse) — the installed leg: refused without confirmation, executes WITH it, and BOTH attempts are recorded in DISTINCT shapes.**
  **Fixture:** `qa3433-notes` installed and open in its own `installed-<id>` window (plan D-1).
  **Attempt 1 (a dispatch that reaches the gate without a satisfying confirmation — the AC-4(b)
  reddening control):** nothing runs; `application_data_read` on the app's declared table is
  byte-identical before/after; the app's own window is unchanged; the record carries **one `refused`
  entry per step** with the gate's own verdict `gateDecision: 'needs-confirmation'` (Convergence Ruling
  8). **A zero-entry record here is the CANCEL's shape (`order-run` F-RUN-3) and is a FAIL on this row.**
  **Attempt 2 (confirm):** the destructive step executes; the change is observable in the app's OWN
  window (its rendered note count/text); the record carries a `performed` entry.
  **Expected:** the two attempts' shapes are DISTINGUISHABLE in the record (one `refused` entry per
  step, then a `performed` entry), R-4d satisfied by the refused attempt's own entries; the app's
  persisted rows differ ONLY by attempt 2's change.
  **FAILS IF:** the unconfirmed attempt changes anything, the refused attempt writes ZERO entries or a
  single entry for a multi-step run, the refused attempt's outcome reads `performed`, or the change is
  observable only in a step log (the human's screenshot decision: it must be visible in what the user
  sees).
  **Edge:** a stale grant from a DIFFERENT run (refused — `order-run` F-RUN-7); the app closed at
  confirm time (the unaddressable refusal); an app-local step (`hostAction` absent) applying through
  the DOM event and recording `performed` too; a 3-step run refusing at step 2, where steps 2 and 3
  each owe a `refused` entry.

- [ ] **F-24 [live] (R-4c — THE SECOND LIVE RECEIPT this spec cannot ship without) — a REAL refusal in a THIRD-PARTY installed app, carrying the EXISTING code, with the app UNCHANGED; and a consent revoked between two calls refuses the second.**
  **Fixture:** `qa3433-notes`, open, declaring `high-risk.database-query` (so the `notes.query` step is
  consent-gated). Consent state read from Settings → Third-party apps (the shipped consent section used
  by `installable-apps` F-7.18), and the document line's `mount=` recorded before anything.
  **Leg 1 (the refusal):** drive the `notes.query` step **as an unconsented consent-gated read step**.
  It is a `read`, so its run renders **NO dialog** (`order-run` F-RUN-2 pins that: the `read` arm
  returns `granted` without touching the store) — the refusal is the TIER's, from
  `high-risk.database-query` being declared but not consented, and it is reached through the app's own
  instruction path (the capability-scoped channel is entered unchanged). **Expected:** the attempt is
  REFUSED, the refusal carries the shipped `consent_required` in the record's `detail`, the app's data
  is byte-identical, and the rejection is visible as a refusal — never an empty success.
  *(Round-2 re-cut: this leg previously said "cancel the dialog, then re-drive" — a literal that
  contradicted F-RUN-2's no-dialog pin for a `read` run. The EXPECTED value is unchanged.)*
  **Leg 2 (the re-read is REAL, not cached):** with the grant HELD, run the step once (it succeeds and
  the result is observable); REVOKE the consent; run the SAME step again. **Precondition, named so the
  drive is runnable:** a granted `notes.query` forwards to the shipped `query_execute` with
  `DbQueryArgs` (`applications/db_client/types.rs:258-273`), whose REQUIRED wire members are
  `connectionId`, `sql`, `mode` and `confirmedStatementHashes`. The declaration carries only
  `connectionId` and `sql` (`build-order-fixtures.mjs`), so the FIXTURE fills `mode: 'single'` and
  `confirmedStatementHashes: []` from its own adapter — and the step's `args` MUST carry a
  **`connectionId`** of a connection that exists at drive time plus a `sql` string. The tester reads the
  `connectionId` from the Database Client state **at drive time** (never typed from this plan) and passes
  it in the lever script's step args; if no connection can be established, this leg is reported
  **BLOCKED (environment)** with that receipt — the re-read claim is still proven by the revoke half.
  **Expected:** the second call refuses with `consent_required`, the app is unchanged by it, the record
  carries one **`unchanged`** and one **`refused`** entry, and NO restart or window reload was needed
  (record the `mount=` before/after — unchanged). **Why `unchanged` and not `performed`:** `notes.query`
  is a `read`, and the run vocabulary records a successful read as `unchanged` — the member that means
  "ran and changed nothing" (`attemptedEntry`, `useOrderSkillDispatch.ts:534-544`: the rule is
  `status === 'performed' && step.risk === 'read' → 'unchanged'`; `order-run` F-25 pins the same member for
  the installed read leg). `performed` would claim a change the read did not make. *(Round-4 literal
  repair: the observation was right, the noun was stale; the two-shapes claim is unchanged.)*
  **FAILS IF:** the second call SUCCEEDS (consent cached — the authority the tier forbids), the code
  is anything outside the shipped six, the app changes, the granted leg's entry reads `performed`, or the
  refusal appears only in the host log
  while the record shows a success.
  **Edge:** the revoke landing between two steps of ONE run (the halt path, `order-run` F-RUN-4);
  re-granting and calling again (succeeds — the re-read is real in BOTH directions, the positive
  control); a declared-but-unconsented capability the app never invokes in the same run.

- [ ] **F-25 [live] (R-4a, AC-4 clause (a)) — the installed READ action crosses the capability-scoped channel and changes nothing.**
  **Fixture:** `qa3433-notes` open, `notes.list` (`read`, `hostAction: application_data_read`) in the
  run, no confirmation rendered for a read-only run.
  **Expected:** the app's declared table's rows are byte-identical before/after (an
  `application_data_read` taken by the HOST, plus the app's own rendered count); `order-run` F-RUN-2's
  no-dialog/no-grant clauses hold for this run; the record entry is `unchanged` (the vocabulary's
  member for "ran and changed nothing" — `performed` on a read is a FAIL, because R-1b's outcome must
  not claim a change); the crossing appears in `telemetry_spans` as an `installed.beacon.ingress`
  attempt for that app.
  **FAILS IF:** any persisted row changes, a dialog renders, a grant is minted/consumed, or the entry
  claims `performed`.
  **Edge:** a read run of THREE read steps; an `unknown` step beside the read (the run is `unknown`,
  `order-run` F-RUN-8); the app's table empty (a `0` population is a reading here, not a failed drive —
  say so, because the read's claim is "nothing changed", not "something was read").

- [ ] **F-26 [structural] (R-4b — the retirement's durable instrument) — the retired census datum is ABSENT from PRODUCT SOURCE, and survives in the durable suite ONLY inside an enumerated allowlist.**
  Instrument: the DURABLE sweep `.opencode/tests/installed-order/sweep-census-datum-retirement.ps1`,
  **authored by QA in the same pass as this row** (the row and its instrument ship together — G-457: a
  durable lever is not a suite row, so the committed script is its home). **Ownership is stated once and
  unambiguously: QA owns the instrument and this row; ST-6 owns the CODE retirement the row measures**
  (the `installedOrderExecutorFor` descriptor and the dropped exports). It takes `-Root` and
  `-PlantedToken`, prints a per-root examined / excluded / hits report, and exits 0 clean / 1 violation /
  2 `NOT RUN` (a missing or EMPTY population is `NOT RUN`, never green).
  **Expected — TWO populations, because one predicate over both contradicts its own instrument:**
  **(a) PRODUCT SOURCE — zero.** The token set `INSTALLED_ORDER_UNSHIPPED`, `InstalledOrderUnshipped`,
  `act-leg-not-shipped` appears in **0 hit lines** under `apps/ui/src/**` and `apps/tauri/**`, with the
  examined and excluded counts printed (excluded set: `node_modules`, `target`, `dist`, `build`, `gen`,
  `.git` — generated/vendored trees, named so the exclusion is not silent, G-441).
  **(b) DURABLE SUITE — the NAMED allowlist only**, and the allowance is per PATH with a permitted HIT
  LINE count, so a new occurrence in the same file cannot hide (G-430):
  - `.opencode/tests/installed-order/functional.md` — **3** hit lines: this row's heading, its token-set
    line, and the HISTORICAL #3291 receipt line below;
  - `.opencode/tests/order-run/regression.md` — **1**: R-RUN-5's re-cut-subject list;
  - `.opencode/tests/installed-order/sweep-census-datum-retirement.ps1` — **1**: the sweep's own `$tokens`
    definition (the instrument must spell what it forbids — G-431).
  The sweep prints each allowlisted path's permitted vs seen count, so the enumeration is re-read on every
  run. **(c) the control:** the matcher FIRES on the planted token and stays SILENT on a clean line — a
  control that does not fire, or one that fires on clean prose, is `NOT RUN` (exit 2), never a pass.
  **(d)** this file's **F-5a** is REWRITTEN to the descriptor (done: it no longer names the retired datum),
  and the two product suites that asserted it are re-cut by their owner — see the hand-off in this
  passing's `## Status` comment (`installedOrder.test.ts` and `orderClassification.test.ts`; QA holds no
  grant on product-tree tests).
  **FAILS IF:** a product-source hit exists; a durable hit lands outside the enumeration or ONE more hit
  line appears in an allowlisted file (the sweep fails on `lineCount > allowed`); the excluded population
  is reported as `0` examined; or the control arms do not fire.
  **Edge:** the barrel's export list (both retired exports dropped — a surviving export is a product-source
  hit only if it NAMES the token, which a dropped export does not: read `order/index.ts` for the absence
  of the two names, not for the token); a doc sentence naming the retired datum
  (`docs/ARCHITECTURE.md:1219` — **ST-7 owns it**, `order-run` F-RUN-14's row; not measured here).

- [ ] **F-27 [live] (AC-2/AC-3/AC-4 — the CLASS, at boot) — on a COLD boot the installed surface is REGISTERED by the first population read, with no diagnostic invocation in between.**
  **Why this row exists:** the request/reply ordering defect fired at BOOT, not on a driven run —
  `readInstalledOrderDeclarations` lost its reply (`reason:"reply-unavailable"`), the installed app stayed
  **unregistered**, and the first run was classified `risk:"unknown"` → `refused-unknown` before it ever
  reached the carrier. A manual `readInstalledOrderPopulation()` then read `observed / declared 6`. So the
  assertion is that the FIRST read after a cold boot needs no manual recovery.
  **DRIVE (exact, and the order matters):**
  1. **Cold boot:** `powershell -File .opencode/scripts/dev-env.ps1 -Action Down`, then
     `-Action Up -Spec 3433 -EnvId spec3433 -EnvSlot 1 -RequireIsolation -TimeoutSecs 420` (add
     `-EnvVar "FREDO_ORDER_SKILL_LEVER=1","FREDO_ORDER_SKILL_SCRIPT=<abs lever-run.json>"` if this session
     also drives a run — a lever with no script reads `{"armed":true,"selection":null}`).
  2. **Do NOT open the installed app, and do NOT call any diagnostic first** — `readInstalledOrderPopulation`
     / `refreshInstalledApps` / `installed_apps_list` are the MANUAL RECOVERY under test. The first
     population read must be the product's own.
  3. **Read, in `main`, with polls ≤ 2 s** (`tauri_webview_execute_js`; the DOM-snapshot tool is broken on
     this bridge): `listOrderSurfaceAppIds()` → **non-empty** (`['qa3433-notes']`); `readOrderCoverage()` →
     **`installedPopulation: "observed"`**, `declared: 6`, `classified: 6`, `unclassified: []`,
     `orphans: []`, **`installedFailures: []`**; `getInstalledApps().length === 1`;
     `isInstalledAppsSettled() === true`.
  4. **Then the `accepted:true` leg, on a real product path:** `installed_app_open {appId:'qa3433-notes'}`
     (in-page — M-IPC-ARGS-DROP), then open **Settings → Third-party apps** (the shipped store refresh,
     `InstalledAppsSettings.tsx:554` → `refreshInstalledApps()`), which bumps the store version so the
     population hook re-reads **with the window open**. Assert that enumeration's ingress is
     **`accepted:true` with non-zero `payloadBytes`**, and that coverage stays `observed / 6`.
  **THE READING RULE — put this where a verdict will read it, so a CORRECT tree is never scored as a
  failure.** On the cold-boot read the installed window is **CLOSED**, so the host's ingress for the
  declaration leg is **`{reason:"not-open", accepted:false, payloadBytes:0, nonceAgeMs:-1}`** — and **the
  reply still carries `orders`**, because the host reads the declaration from the canonical manifest
  BEFORE it runs any leg (Spec #3507 round 2 / ST-4: through the ONE published-declaration reader —
  registry canonical manifest or addon-folder declaration; this `qa3433-notes` fixture is the
  zip-installed registry route, so the canonical manifest is its source). **The pass condition is
  that the FRONTEND CONSUMED that reply** —
  `observed / declared 6 / failures []` — **not the ingress's `accepted` flag.** The FAILURE signature is
  different and specific: **`installedFailures` containing `reply-unavailable`**, or an ingress row
  `{reason:"timeout", nonceAgeMs:4000}` (the 4 s backstop). Ingress `not-open` alone is **expected here**
  and is not a defect; `accepted:true` is owed by step 4's OPEN-window read, not by step 3.
  **FAILS IF:** the cold-boot first read needs a manual re-read to register (the boot flake), or
  `installedFailures` is non-empty, or `installedPopulation` is `not-observed`, or `declared`/`classified`
  is not 6, or the store is not settled, or step 4's open-window ingress is not `accepted:true` with
  non-zero `payloadBytes`, or the verdict scores step 3's `not-open` ingress as a failure.
  **Edge:** nothing installed (then `observed` with `declared: 0` is the correct reading — an observed
  zero, not `not-observed`); a second cold boot in the same round (the same first-read assertion); the
  app opened BEFORE the first read by the operator (record it: the `not-open` ingress is then absent and
  the reading is still `observed`).
  **Instrument:** the boot's own spans (`telemetry_spans`, the env's cluster, the boot window) for the
  declaration-leg ingress; `readOrderCoverage()` for the census. The ordering pin
  (`.opencode/tests/order-run/carrier-ask-order.ps1`) is the DURABLE half of the same class — this row is
  its live half.

---

## What a FAIL looks like

A failing case is recorded with the command, its FULL output, the exit code and the tree condition
(the spec branch tip the run was taken in). A case that could not run is `UNVERIFIED` with its reason —
never a PASS by plausible reading. A green exit over a `0` population in a set/count claim is a FAILED
DRIVE.

---

## Test run record — round 1 (executed 2026-12-12)

**Tree condition:** the repo root on `spec/3291` at
`a74b50b05c848aa5f57430761fdac2600fb7196e` (`git log -1 --format=%H`); working tree clean and level
with `origin/spec/3291` (`git status --porcelain=v1 --branch` → `## spec/3291...origin/spec/3291`).
Every command ran from that root. **Verification policy: `static`** — no live app, webview or
`telemetry_spans` receipt is required or used, and no row here is credited as behaviour.

**Commands and their exits** (each through `.opencode/scripts/run-exitcode.ps1 -Command "<cmd>"`):

| # | Command | Exit / result |
|---|---|---|
| C1 | `pnpm --filter @fredo/ui test:run shared/order` | `Test Files 17 passed (17)` · `Tests 384 passed (384)` · `EXITCODE=0` |
| C2 | `pnpm --filter @fredo/ui test:run shared/app-agent` | `Test Files 4 passed (4)` · `Tests 37 passed (37)` · `EXITCODE=0` |
| C3 | `cargo test --manifest-path apps/tauri/src-tauri/Cargo.toml --lib --locked installed_apps` | `test result: ok. 341 passed; 0 failed; 1 ignored; 0 measured; 1843 filtered out` · `EXITCODE=0` |
| C4 | `cargo test --manifest-path apps/tauri/src-tauri/Cargo.toml --lib --locked capability_guard` | `running 15 tests` · `test result: ok. 15 passed; 0 failed` · `EXITCODE=0` |
| C5 | `pnpm --filter @fredo/authoring test` | `# tests 40` · `# pass 40` · `# fail 0` · `EXITCODE=0` (the kit's own committed suite; `__tests__/orderActions.test.mjs` is in the run) |
| C6 | `pnpm --filter @fredo/ui typecheck` | `tsc --noEmit` · `EXITCODE=0` |

**Named-leg re-runs** (same instrument, verbose reporter, to name each passing leg):

| # | Command | Result |
|---|---|---|
| C1a | `pnpm --filter @fredo/ui test:run shared/order/__tests__/orderClassification.test.ts --reporter=verbose` | `Tests 32 passed (32)` · `EXITCODE=0` |
| C1b | `pnpm --filter @fredo/ui test:run shared/order/__tests__/orderDispatchPaths.test.ts --reporter=verbose` | `Tests 8 passed (8)` · `EXITCODE=0` |
| C2a | `pnpm --filter @fredo/ui test:run shared/app-agent/__tests__/installedOrder.test.ts --reporter=verbose` | `Tests 10 passed (10)` · `EXITCODE=0` |

**Printed populations (verbatim):**

- `[order coverage #3291] apps=wireframe,terminal declared=6 classified=6 unclassified=0 orphans=0 exempt=doom:0,launcher:0 installedPopulation=not-observed installedFailures=0` (F-12)
- `[order coverage] apps=wireframe,terminal declared=6 classified=6 unclassified=0 orphans=0 terminalCensusKeys=terminal.run_command,terminal.read_output` (R-O1)
- `[installed-order census] apps=wireframe,notes-app declared=6 classified=6 unclassified=0 orphans=0 installedPopulation=observed installedFailures=0` (F-7b, wireframe-only mount + 2 installed)
- `[installed-order F-7] apps=wireframe,notes-app declared=6 classified=6 unclassified=0 orphans=0 installedPopulation=observed installedFailures=0 requests=2`
- `[installed-order F-7 zero] declared=4 installedPopulation=observed installedFailures=0`
- `[installed-order F-8] installedPopulation=not-observed installedFailures=[{"appId":"gone-app","reason":"reply-unavailable"}]`
- `[installed-order F-5a] declared=1 censusKeys=notes.create executor={"kind":"unshipped","detail":"act-leg-not-shipped"}` — **HISTORICAL (#3291 round 1):** that datum is RETIRED by Spec #3433 ST-6; the current census value is `installedOrderExecutorFor(record)`. Kept verbatim as the executed receipt it is (F-26(b) allowlists this line); it is NOT the contract a reader should follow — read F-5a above.
- `[order-dispatch F-10] root=/src scanned=382 excluded=326 dispatchEntries=1 at=[/src/shared/order/useOrderSkillDispatch.ts] additional=0 exemptViolations=0`
- `[order-dispatch F-14] root=/src scanned=382 excluded=326 dispatchEntries=1 at=[/src/shared/order/useOrderSkillDispatch.ts] additional=0 exemptViolations=0`

**Per-row receipt map — every row PASS:**

| Row | Receipt (instrument · named legs · source re-derivation) |
|---|---|
| F-1 | C3 — `installed_apps::manifest::order_actions::tests::*` (16 legs: `an_unknown_risk_is_refused_at_its_path`, `a_read_row_must_not_be_undoable`, `a_read_row_must_not_carry_a_consequence`, `an_irreversible_non_read_row_needs_a_consequence`, `a_duplicate_action_id_is_refused_at_the_second_index`, `a_blank_argument_name_is_refused_at_its_path`, `a_duplicate_argument_name_is_refused_at_its_path`, `an_unknown_argument_type_is_refused_at_its_path`, `an_unknown_key_inside_a_row_is_refused_at_its_path`, `rows_are_kept_in_declaration_order`, `the_vocabularies_are_the_plans_closed_arrays`, `a_valid_row_serializes_the_exact_record_shape`, `an_absent_key_declares_nothing_and_an_explicit_null_is_inert`, `an_empty_declared_list_reads_as_zero_actions`, `an_irreversible_row_serializes_its_consequence`, `an_unreadable_install_declares_nothing`) + `manifest::tests::a_v2_package_declares_its_order_actions_in_declaration_order`, `a_version_one_manifest_without_order_actions_still_parses`, `a_version_two_manifest_without_order_actions_still_parses`, `a_version_one_manifest_carrying_order_actions_names_the_declared_version`, `an_empty_order_actions_array_is_a_legal_empty_declaration`, `an_order_row_refusal_names_the_index_and_the_field`, `an_order_row_with_an_unknown_risk_is_refused_at_its_path`, `the_accepted_manifest_version_set_is_one_and_two`, `the_frozen_refusal_vocabulary_gains_no_code`, `a_manifest_version_beyond_the_accepted_set_is_unsupported`; `tests::all_codes_are_exactly_the_frozen_set` (22). Source: `order_actions.rs:178-434` (rule), `:510-790` (tests); `manifest.rs:74` `[1, 2]`, `:82-88` `capability_keys_for`, `:531-556` declared-version detail |
| F-2 | C3 — `manifest::schema_artifact::schema_matches_the_committed_artifact`, `the_schema_carries_the_parser_vocabulary`, `the_schema_carries_the_order_action_contract`, `the_schema_carries_the_caps_as_data`. Artifact read: `packages/fredo-authoring/schema/fredo-app.schema.json:355-362` (`manifestVersion.enum = [1, 2]`), `:36-42` (`$defs.capabilities.orderActions`), `:121-229` (`$defs.orderAction`; `risk.enum` excludes `unknown`) |
| F-3 | C5 — `the valid v2 pair passes check`, `a v1 manifest carrying orderActions is manifest_unknown_field, and the detail names the DECLARED version`, `every invalid declaration row is refused at its EXACT field path`, `a duplicate action id is refused at the SECOND index`, `an empty declared list is legal`, `a v1 manifest without orderActions still passes check` |
| F-4 | C3 — `beacon::tests::the_orders_key_is_absent_when_nothing_is_declared`, `a_declared_order_surface_serializes_its_records`, `a_failed_snapshot_leg_still_carries_the_declaration`, `the_declaration_read_is_per_call`, `an_unreadable_manifest_declares_nothing_on_the_reply`. Source: `beacon.rs:782-818` (`skip_serializing_if`; empty → `None`) |
| F-5 | C2a — `(a) a present record set registers ONE surface and its executor census` (printed `[installed-order F-5a]`), `(b) the ABSENT key registers NOTHING (no empty surface, no count change)`, `(c) is registered by NO-ONE else: the census reads the shipped surface, last wins` |
| F-6 | C2a — `refuses risk: "unknown" (a verdict, never a declaration) and names it`, `refuses a read that declares undoable: true and names the field`; source `orderClassification.ts:455-468` (executors withdrawn, failure recorded) |
| F-7 | C1a `counts an installed app declaring 2 beside the shipped built-ins` (declared=6 — wireframe-only + 2 installed, the landed legs' mount set) + C2a the same count and `marks a ZERO installed population OBSERVED` (declared=4). The both-built-ins + one-installed-app **8** literal is arithmetic — 6 built-ins (F-12 receipt) + 2 installed — and is **not** driven by a landed leg (no leg mounts both built-ins and an installed app): recorded `logic-verified, no discriminating run` for that one literal only |
| F-8 | C1a — `an unobserved census FAILS CLOSED (it is not a zero)`, `a FAILED read is a failure: named, not observed, and BOTH assertions throw`, `a registrar refusal is REPORTED on the next observation, never dropped`; C2a — `a reply that never arrives …`, `a refused LISTING is observed: false …`, `a MALFORMED entry is a failure …`; printed `[installed-order F-8]` |
| F-9 | C1a — `(a) PASS …`, `(b) RED, built-in …`, `(c) RED, installed …`, `(d) after the probe is disposed the pass case reads again` |
| F-10 | C1b — 4 legs: non-vacuity (planted found, different token 0, comment 0, call 0), exactly ONE entry + 0 additional, invocation-is-not-an-entry (2 calls / 1 declaration in the lawful module), cardinality refused both ways (0 FAILED DRIVE, 2 widening, 1 lawful passes). Printed `scanned=382 excluded=326 dispatchEntries=1 additional=0` |
| F-11 | C3 — `scheme::tests::the_child_client_is_the_dispatchers_single_door` (`scheme.rs:1610-1614` `count == 1`, plus the `invoke: invokeAction` presence/ordering legs), `the_bootstrap_source_carries_all_five_hooks_and_the_contracts` (`:1521`) |
| F-12 | C1a — `reports doom (decided) then launcher (proposed), each declaring NOTHING`, `does not INFER exemption: an unregistered doom is still a DECLARED member`. Printed `declared=6`, `exempt=doom:0,launcher:0` |
| F-13 | C1a — `reddens for doom, and the zero reading returns once the probe is disposed`, `reddens for launcher (the proposed member) on the same terms`, `reddens on an EXECUTOR census alone (no declaration needed)` |
| F-14 | C1b — `the SHIPPED tree produces ZERO violations …`, `leg (i) … NAMED violation`, `leg (ii) … NAMED violation`, `leg (iii) … planted-token control reddens while the shipped tree stays clean (A/B)`. Printed `exemptViolations=0` |
| F-15 | C4 — `exactly_one_capability_reaches_the_installed_tier`, `the_built_in_capability_still_targets_the_whole_built_in_class`, `the_acl_audit_passes_the_shipped_set_and_reddens_on_each_widening` (15/15) + C3 `dispatch::tests::the_dispatch_table_is_an_ordered_exact_set`, `authority::tests::capability_ids_are_an_ordered_exact_set`, `refusal_codes_are_the_six_wire_strings`. Config: `capabilities/` = 5 files in the #3291/#3502 world (HISTORICAL-SUPERSEDED by Spec #3563: the #3383 `companion-overlay` window class is RETIRED and its `overlay-commands.json` file deleted, so `capabilities/` holds FOUR files today — `app-commands.json`, `default.json`, `installed-app-commands.json`, `mcp-bridge-dev.json`); `installed-app-commands.json:6-7` (`windows ["installed-*"]`, `permissions ["allow-installed-app-invoke"]`, no `webviews`, no `core:*`); `app-commands.json:6-7`; `authority.rs:97` (4 ids), `:190-197` (6 codes); `dispatch.rs:87-96` (8 rows, in order); `mod.rs:256-279` (22 codes) |
| F-16 | C3 — `scheme::tests::the_csp_string_is_exactly_the_plans_and_the_tauri_config_csp_is_untouched`, `the_csp_audit_passes_the_shipped_policy_and_reddens_on_each_widening`; source `scheme.rs:79` (8 directives in the pinned order) |

**What these receipts do NOT prove:** C3/C4 are workspace-local `cargo test` runs (the plan's
sanctioned substitution for `nextest`; `nextest` was not invoked this round). C1/C2 run under the
shipped Vite test root. No live app, webview, DOM snapshot or telemetry span was taken — none is
required by the `static` policy, and a structural green is never a behavioural proof.

**Stale plan literals — carried by the POSTED plan, superseded by this tree (reported by row id,
G-419/G-554):**

- **R-1c** still says `declared === 7` for one installed app declaring 2, and `declared === 5` for
  zero installed apps. Tested: **8** (6 built-in + 2 installed) and **6** built-in. The landed legs
  drive 6 (wireframe-only + 2 installed) and 4 (wireframe-only, zero installed) because they mount
  wireframe only; the 8 literal is the arithmetic above.
- **R-2b** still says `declared === 5` with `terminal.run_command` inside the count. Tested: **6**,
  with BOTH `terminal.run_command` and `terminal.read_output` inside (F-12 receipt; R-O1).
- **D-11** still cites `terminalOrderSurface.test.ts:287`/`:298` and
  `orderClassification.test.ts:220-232`. Tested anchors: `:309-342` (`toBe(6)` at `:327`) and
  `:235-258` (`toEqual` at `:241-254`).
- **The `### Current-State Audit` counts table** still records the shipped declared-action
  population as **5** and `terminal.run_command` as **32** occurrences / 6 product files; the
  `## Status — plan value refresh` record supersedes both (population **6**, terminal declares
  **two** actions). Audit **row 13**'s `RETIRED-FROM-THE-SERVED-TREE` verdict is superseded by a
  re-derivation: `terminal.read_output` is present at this tip (`terminalOrderSurface.ts:152-160`).
- **R-2a** cites the host entry at `useOrderSkillDispatch.ts:801`; the entry is at `:923` and the
  sweep's receipt names the lawful path literally (`/src/shared/order/useOrderSkillDispatch.ts`).

No row's **verdict** changes on any of the above: the tested tree binds (G-316).

**#3467 forward re-cut (not a #3291 verdict change):** the built-in declared population is **16**
(Wireframe 14 + terminal 2); wireframe-only mounts read **14**; wireframe-only + one installed app
declaring 2 reads **16**; both built-ins + one installed app declaring 2 reads **18**. The verbatim
printed populations above are the #3291 round-1 receipts at `a74b50b` and stay as historical records.
