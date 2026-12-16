# installed-order — Exploratory

> **Spec #3291 (slice 1).** Unscripted probes beyond the script: shapes the declaration contract, the
> reply and the census do not spell out. A confirmed finding PROMOTES into `functional.md` as a new
> `F-` row (keeping the origin note); a probe that stays a judgement is recorded here with its reading.
>
> These probes are cheap: every one is a source/fixture reading, no launch is needed.
>
> **Value refresh (pre-testing, spec #3291):** the one pinned literal these probes quote (E-8's
> comparison count) was re-derived at `fac7cef523ce989fb37630468375675d52466280` — the built-in
> declared population is **6**, not 5 (#3421's `terminal.read_output` is in this branch's base). No
> probe's SUBJECT changed.

- [x] **E-1 — `"orderActions": []` versus the key being ABSENT.**
  Probe: a package whose manifest carries an EMPTY array, and one whose manifest omits the key.
  Question: do both serialize a reply with NO `orders` key, and does either register a surface?
  A reading where the empty array produces `"orders": []` is a finding (the absent-key rule is about
  "nothing declared", and an empty array is nothing declared).

- [x] **E-2 — two installed packages declaring the SAME action id.**
  Probe: app `a` and app `b` both declare `notes.create`. Ids are unique PER PACKAGE, so this is
  legal. Question: does the census key by `appId` + `actionId` (no cross-app orphan, no collision in
  the executor census)?
  A reading where one app's executor census shadows the other's is a finding.

- [ ] **E-3 — an installed package whose id collides with an exemption id.**
  **READING (round 1, `a74b50b`) — open observation, not an AC failure.** `doom` is **not** in
  `RESERVED_APP_IDS` (`manifest.rs:95-104`: `wireframe`, `terminal`, `mission-monitor`,
  `database-client`, `theming`, `setup`, `settings`, `dev-mode` — historical eight-id reading;
  #3468 drops `setup`, leaving the seven built-ins), and the id pattern accepts it
  (`^[a-z0-9][a-z0-9-]*$`), so a package with `id: "doom"` is **not refused at install**. Its
  declarations then reach `registerInstalledOrderSurface('doom', …)` → `registerOrderSurface('doom', …)`,
  and `readOrderCoverage()` reports `exempt[0].declared >= 1`, so `assertOrderCoverageTotal()` throws
  naming `doom` (`orderClassification.ts:543-591`) — i.e. the collision **reddens** the census
  (R-2c's fail-closed shape) instead of silently exempting anything. No AC is failed (nothing acts in
  this slice and the exemption cannot be reached silently); the observation is disclosed for #3433
  (a reserved-exemption-id check at install would turn the tripwire into an early refusal).
  Probe: install a package with `id: "doom"`. Question: is it refused by the reserved-id rule before
  it can ever be counted as an exempt surface (so the exemption cannot be reached by installing an
  app named like one)? A reading where an installed `doom` becomes a declared surface inside an exempt
  id is a finding — and a gate hole, not a nuance.

- [x] **E-4 — a manifest that changes under a registered surface.**
  Probe: register declarations from a reply, then rewrite the on-disk manifest, then re-observe.
  Question: does the second observation read the new set (per-call, no cache) and does the FIRST
  surface stay registered until replaced? A reading where the stale set survives is a finding.

- [x] **E-5 — a large declaration set (20 rows).**
  Probe: an installed package declaring 20 actions with mixed risk. Question: does the census report
  20 with `orphans === []` and no truncation, and does the reply stay under whatever bound the
  transport imposes? A truncation or a silent cap is a finding worth an `F-` row.

- [x] **E-6 — a declaration row whose `args` carries a reserved-looking name.**
  Probe: an arg named `confirmed`, or `__proto__`. Question: is it accepted as an ordinary typed arg
  (no consent-shaped key is read anywhere, so it must be inert) and does it stay inert through
  registration? A reading where a key name changes a gate decision is a finding.

- [x] **E-7 — the census when ONLY an installed app declares and no built-in is mounted.**
  Probe: reset the registries, observe one installed app, then assert. Question: does the report read
  `apps` = the installed id, `declared` = its count, `installedPopulation: 'observed'` — and does the
  shipped "zero population is a failed drive" rule fire only when the app list is genuinely empty?
  A reading where an installed-only registry is treated as empty is a finding.

- [x] **E-8 — an app that declares an action and then goes away.**
  Probe: observe an app, then remove its package from the install root, then re-observe. Question:
  does the new observation report the app in `installedFailures` (a failed read is never a zero) or
  remove it from the population with the marker still `'observed'` — and is that distinction visible
  in the printed counts? A reading where the two are indistinguishable is a finding (it is the same
  trap as the unobserved/observed **6**: both print the same declared count, so only the
  `installedPopulation` marker separates them — `[re-derived]` at `fac7cef`, where the built-in
  population is 6).

---

## Round 1 readings — `a74b50b05c848aa5f57430761fdac2600fb7196e` (policy `static`)

Every probe below was settled by a source read of the tested tree; where no committed fixture drives
the probe, the reading says so (`logic-verified, no discriminating run`). None is a behavioural proof
and none is credited as an acted outcome (D-13 — nothing acts in slice 1).

| Probe | Reading |
|---|---|
| E-1 | **Answered.** Both shapes are the ABSENT key: `beacon.rs:802-818` turns an empty resolved list into `None` (`skip_serializing_if`), so `"orderActions": []` and an omitted key serialize identically; the consumer treats an absent `orders` as `null` and registers nothing (`app-agent/index.ts:341-343`); the registrar returns a no-op for an empty set (`orderClassification.ts:443-446`). C3's `an_absent_key_declares_nothing_and_an_explicit_null_is_inert` + `an_empty_declared_list_reads_as_zero_actions` and C2a's absent-key leg are the executed controls. |
| E-2 | **Answered — logic-verified, no discriminating run** for the cross-app case (no fixture declares the same id in two apps). The census iterates `listOrderSurfaceAppIds()` and keys executors per `appId` (`orderClassification.ts:508-541`), so `appId` + `actionId` is the identity and one app's executor census cannot shadow another's; the rule dedupes ids inside one package only (`order_actions.rs:195-207`). |
| E-3 | **FINDING (open observation)** — see the probe above: not refused at install; the census reddens (fail-closed). Disclosed, not an AC failure. |
| E-4 | **Answered.** The read is per call (`order_actions.rs:493-508` re-reads the canonical manifest through `store::read_manifest_file`, which re-parses) and C3's `the_declaration_read_is_per_call` drives the rewrite leg; a re-observation re-registers through the shipped registrars (last registration wins, `orderClassification.ts:433-469`). The FIRST surface stays registered until the replacement lands — no stale-set *read*, but a stale registration is possible only where the app stops being enumerated (see E-8). |
| E-5 | **Answered — logic-verified, no discriminating run** for the 20-row case (no 20-row fixture ships). Nothing in `read_order_actions` caps the row count (`order_actions.rs:195-207` is an unbounded `Vec` over the declared array), and the reply is not node-counted (the beacon's node bound is the snapshot's), so 20 rows register + census as 20 with `orphans === []` provided each row's executor is published (the registrar pairs every declared id, `orderClassification.ts:448-453`). A cap, if one is ever added, must redden this probe. |
| E-6 | **Answered — logic-verified, no discriminating run** (no fixture uses those arg names). `args[].name` is validated only as non-empty/unique and inert data (`order_actions.rs:212-434`); nothing assigns by an arg name (the executor census keys on `actionId`, `orderClassification.ts:448-453`), and no consent-shaped key is read anywhere on this path, so `confirmed` / `__proto__` are ordinary typed args. |
| E-7 | **Answered — logic-verified, no discriminating run** for an installed-only registry. `assertOrderCoverageTotal()` throws only on `apps.length === 0` (`orderClassification.ts:576-581`); an installed-only registry has `apps = [installedId]`, so the zero-population rule does not fire, and the marker reads `'observed'` when the enumeration completed. The landed F-7 legs exercise the wireframe-only variants, not this one. |
| E-8 | **Answered — with one disclosed limitation.** A reply that never arrives IS named in `installedFailures` (F-8 receipt). A package *removed* after an observation is a different shape: `readInstalledOrderPopulation()` enumerates only what `listInstalledApps()` returns (`app-agent/index.ts:375-391`), so a removed app produces **no failure entry** and the marker can stay `'observed'`, while its earlier registration (and executor census) is NOT withdrawn — the disposer returned by `readInstalledOrderDeclarations` is not retained. Nothing acts in this slice, so no AC is failed; the act leg (#3433) must handle liveness before a removed app's stale declaration can be read as reachable. Disclosed, not promoted. |
