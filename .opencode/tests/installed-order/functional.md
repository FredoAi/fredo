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
> `readInstalledOrderDeclarations`, `registerInstalledOrderSurface`, `INSTALLED_ORDER_UNSHIPPED`,
> `ORDER_EXEMPT_SURFACES`, `OrderCoverageReport` (`exempt`, `installedPopulation`, `installedFailures`),
> `readInstalledOrderPopulation`, `assertInstalledPopulationObserved`, `SUPPORTED_MANIFEST_VERSIONS`,
> `capability_keys_for`.
>
> **Row ids are PROVISIONAL** (`F-1`..`F-16`), reserved on the first reading at the served tip
> `57fc911316e0947dbdae8c959da7a20396736620`; re-read the tail before promoting (G-549). The ids are
> STABLE — nothing below was renumbered by the refresh.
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
> **The shipped population, re-derived at `fac7cef` (not inherited):** 2 registered apps, **6**
> declared actions (wireframe 4 + `terminal.run_command` 1 + `terminal.read_output` 1) `[re-derived]`
> — `shared/order/terminalOrderSurface.ts:163-165` declares `[TERMINAL_RUN_COMMAND_ACTION,
> TERMINAL_READ_OUTPUT_ACTION]`, pinned `terminalOrderSurface.test.ts:327`; 6 executors
> `[re-derived]` (`wireframe` 4 + the two-key `TERMINAL_ORDER_EXECUTORS`,
> `terminalOrderSurface.ts:522-527`); `DISPATCH_TABLE` **8** rows `[carried]`
> (`installed_apps/dispatch.rs:87-96`); `CapabilityId::ALL` **4** `[carried]` (`authority.rs:97`);
> `CapabilityRefusalCode::ALL` **6** `[carried]` (`authority.rs:188-197`); `InstalledAppRefusalCode::ALL`
> **22** `[carried]` (`mod.rs:256-279`, `manifest.rs:2455-2462`); `INSTALLED_APP_CSP` **8** directives
> `[carried]` (`scheme.rs:79`); `capabilities/*.json` **5** files `[carried]` (directory listing:
> `app-commands.json`, `default.json`, `installed-app-commands.json`, `mcp-bridge-dev.json`,
> `overlay-commands.json`).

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
  Instrument: ST-2's producer tests in `installed_apps/beacon.rs` (`:1458-1607` `[re-derived]`), against the reply builder `agent_reply` (`:802-818`) and the `orders` field whose `skip_serializing_if` carries the absent-key rule (`:782-793`) — the pre-refresh `beacon.rs:799-829` now lands inside this block. Supplier (seam): production supplies the on-disk canonical manifest (re-read per call); the fixture supplies an install-root temp dir holding `id/manifest.json`.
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
  (a) fed a reply carrying ONE record: `readInstalledOrderDeclarations(appId)` resolves that record; `readOrderSurface(appId).actions` has length 1; the executor census' keys are EXACTLY the declared-id union and the value IS `INSTALLED_ORDER_UNSHIPPED` (`{ kind: 'unshipped', detail: 'act-leg-not-shipped' }`, frozen by reference);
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
  (a) BOTH shipped built-in mounts (wireframe 4 + terminal 2 = **6** declared) plus one installed app declaring 2 → `declared === 8`, `classified === 8`, `unclassified === []`, `orphans === []`, `installedPopulation === 'observed'`, `installedFailures === []`, `apps` contains `notes-app`.
  (b) The LANDED legs mount `registerWireframeOrderSurface()` ONLY (no terminal), so they read `declared === baseline + 2` = **6** — a DERIVED assertion (`orderClassification.test.ts:526`, `installedOrder.test.ts:290-291`, where `WIREFRAME_ORDER_SURFACE.actions.length + 2 === 6`). A tester who also registers the terminal mount must read **8**; 6 with BOTH built-ins and the installed app registered is a FAILED DRIVE, and so is 8 from the wireframe-only leg.
  (c) A COMPLETE observation over ZERO installed apps → `installedPopulation === 'observed'` and the built-in count only: **4** on the landed wireframe-only leg (`installedOrder.test.ts:318`) / **6** with both built-in mounts. The count is identical to the unobserved read — only the marker discriminates. The counts are PRINTED (`[installed-order census]`, `[installed-order F-7]`, `[installed-order F-7 zero]`).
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
  Expected, exact and IN ORDER: `report.exempt` equals `[{surfaceId:'doom', provenance:'decided', declared:0}, {surfaceId:'launcher', provenance:'proposed', declared:0}]`; **`declared === 6`** `[re-derived]` (`:430`; wireframe 4 + terminal 2, with `terminal.run_command` AND `terminal.read_output` INSIDE the count); `report.apps` contains `terminal`; the terminal is not an exempt member. `ORDER_EXEMPT_SURFACES` is the DECLARED const the census reads.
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
  Expected, from a DIRECTORY LISTING of `capabilities/` (**5** files today `[carried]`: `app-commands.json`, `default.json`, `installed-app-commands.json`, `mcp-bridge-dev.json`, `overlay-commands.json`): exactly 1 file matches the installed probe label; it is `installed-app-commands.json` with `windows == ["installed-*"]`, no `webviews`, `permissions == ["allow-installed-app-invoke"]`, no `core:*`, `allow-` remainder `== ["installed-app-invoke"]`; `app-commands.json` has `windows == ["main","terminal","doom","app-*"]` and `permissions == ["default"]`; `COMMAND_MANIFEST` contains `installed_app_invoke`; `lib.rs`'s `generate_handler!` registers it; `permissions/app/default.toml` carries `"allow-installed-app-invoke"`. Sets: `CapabilityId::ALL` **4** ordered `[carried]` (`authority.rs:97`), `CapabilityRefusalCode::ALL` **6** ordered `[carried]` (`authority.rs:188-197`), `DISPATCH_TABLE` **8** rows ordered `[carried]` (`dispatch.rs:87-96`).
  **Fails if:** the installed capability gains a permission, a `core:*` entry, a `webviews` entry or a per-app label; a second capability file matches `installed-*`; a built-in pattern is lost or reordered; a dispatch row is added/removed/reordered. The audit's own mutation legs are the proof the instrument bites (a green pin that could not fail is not evidence).

- [x] **F-16 [static][structural] — the child policy is byte-identical to its pinned eight-directive literal.**
  Instrument: `the_csp_string_is_exactly_the_plans_and_the_tauri_config_csp_is_untouched` (`scheme.rs:1334` `[carried]`) and `the_csp_audit_passes_the_shipped_policy_and_reddens_on_each_widening` (`scheme.rs:1476` `[carried]`). Command: the `cargo test … installed_apps` form. The policy itself is `INSTALLED_APP_CSP` at `scheme.rs:79` `[carried]`.
  Expected: `INSTALLED_APP_CSP` byte-equal to the 8-directive literal IN ORDER `[carried]` (`default-src 'none'`; `script-src 'self'`; `style-src 'self' 'unsafe-inline'`; `img-src 'self' data:`; `font-src 'self' data:`; `connect-src ipc: http://ipc.localhost`; `base-uri 'none'`; `form-action 'none'`); `audit_installed_csp(INSTALLED_APP_CSP) == []` (`scheme.rs:1392` `[re-derived]`); `tauri.conf.json` does not mirror the child policy; every child response carries it (`scheme.rs:1026` `[re-derived]`).
  **Fails if:** added (`frame-src 'self'`), removed or reordered directives; a widened `default-src`; `'unsafe-inline'` in `script-src` or `'unsafe-eval'` anywhere; `connect-src` opening egress (`'self'`, `*`, `http:`, `https:`, `ws:`, `wss:`). The three shipped mutation legs are the reddening control.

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
- `[installed-order F-5a] declared=1 censusKeys=notes.create executor={"kind":"unshipped","detail":"act-leg-not-shipped"}`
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
| F-15 | C4 — `exactly_one_capability_reaches_the_installed_tier`, `the_built_in_capability_still_targets_the_whole_built_in_class`, `the_acl_audit_passes_the_shipped_set_and_reddens_on_each_widening` (15/15) + C3 `dispatch::tests::the_dispatch_table_is_an_ordered_exact_set`, `authority::tests::capability_ids_are_an_ordered_exact_set`, `refusal_codes_are_the_six_wire_strings`. Config: `capabilities/` = 5 files; `installed-app-commands.json:6-7` (`windows ["installed-*"]`, `permissions ["allow-installed-app-invoke"]`, no `webviews`, no `core:*`); `app-commands.json:6-7`; `authority.rs:97` (4 ids), `:190-197` (6 codes); `dispatch.rs:87-96` (8 rows, in order); `mod.rs:256-279` (22 codes) |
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
