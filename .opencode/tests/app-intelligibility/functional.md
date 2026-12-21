# App Intelligibility — Functional

> Durable functional suite for the **app-intelligibility** feature (issue **#3244**): every shipped app
> declares a plain-language **description**; on every order turn the companion automatically receives a
> **screenshot + a structured representation** of the app's current screen; the mechanism is
> **uniform**, so an installed app Fredo was never taught is the same path as a shipped one.
>
> **The structured leg is no longer the DOM→outline projection for a WHOLE-APP turn (spec #3290, superseded).**
> Since #3290 the whole-app turn's structured leg is the application's OWN component snapshot
> (`readAppSnapshot` / `readInstalledAppSnapshot` / `gatherHostingSnapshots`, the #3289/#3345 seam), and
> the installed-tier outline **READ PAIR** (`installedOutline.ts`, the `fredo:installed-outline:{request,reply}`
> event pair, `request_outline`, `install_outline_request_listener`, `report_statement` +
> `__FREDO_REPORT_OUTLINE__`, the `BeaconPayloadKind::Outline` arm) is the set **RETIRED by #3350** (F-40
> asserts the absence; this note keeps the names as the record of what was removed). The SHARED DOM
> projector (`outline_projector.js`, `__FREDO_SIMPLIFY_DOM__`, `simplifyDom`, `projectOutlineInRegion`,
> the `SCREEN_OUTLINE_MAX_*` caps) and its lockstep pin are **RETAINED**: `agent_seam.js:139` consumes the
> projector and `AgentComponent` carries no geometry, so a REGION turn keeps the outline leg. See the
> `## #3290` section below; rows that still name `simplifiedHtml*` state their re-cut there, and
> **F-31 … F-49** govern the structured leg from #3290 onward.
>
> One `- [ ]` case per acceptance-criterion leg (AC-1 … AC-5 + NFR-1), plus the plan's beacon
> ingress-hardening row (ING-1) — see `fixtures/BEACON-INGRESS-CONTROLS.md`.
>
> **Verification policy: live.** AC-2/AC-3 are runtime observables of a running app + companion; AC-4 is
> a genuine runtime measurement; AC-5 is a driven row (the human bound its subject on 2026-11-26).
> **AC-1a/AC-1b/AC-2b are STATIC/CI** (labeled per case) — their receipt is the green CI run on the
> spec PR head SHA + the non-draft `## Developer ST-<id> — verification` comment. **`telemetry_logs` is
> NOT an accepted live receipt (gate gap M9)** — live cases name a `telemetry_spans` result, a
> `tauri_webview_*` receipt, or a `user-attachments` URL.
>
> **Data:** every fixture these rows drive is produced by the committed deterministic generator
> `.opencode/tests/app-intelligibility/fixtures/build-intelligibility-fixtures.mjs`; conventions,
> invocation, the determinism receipt and the child-evidence transport fact are in
> `.opencode/tests/app-intelligibility/fixtures/README.md`. **No `installed-*` window is reachable by
> `tauri_webview_*`** — every receipt for an installed window is the host's own `telemetry_spans` row,
> never an `execute_js` read (and no role holds a native-input instrument, so no row may depend on a
> post-mount gesture).
>
> **Turn-input receipt:** a plan-emitted per-turn **injection span** is the primary live receipt for
> AC-2/AC-3/AC-4 (`appId`, `taught`, `descriptionBytes`, `screenshotBytes`, screenshot digest, and — 
> since **#3290** — `structuredLegSource`, `snapshotComponentCount`, `snapshotBytes`, `snapshotDigest`,
> `snapshotTruncated`, `fellBackForAppId`, `boundHostingId`; the four retired `simplifiedHtml*` keys are
> gone). If the plan does not emit it, the live cases have no accepted receipt and are UNSATISFIABLE AS
> WRITTEN — a named blocker, never a substitution.
>
> **Cross-references:** the screenshot leg's media placement + visual budget live in
> `.opencode/tests/companion-vision/` (#3234); the in-process engine suite is
> `.opencode/tests/companion-embedded-engine/`. This suite owns the **description contract**, the
> **per-turn pair injection**, the **freshness**, and the **measurement**.

## AC1A — every shipped app declares a description

- [ ] **F-1 (AC-1a, STATIC/CI).** Unit pin over the live registry: load `allApplications`, iterate
      `getApplications()` and read each app's `description`
      (`apps/ui/src/applications/__tests__/retainedApplicationSet.test.ts` is the pattern to extend).
  - **Expected:** every registered app exposes a **non-empty `description`** for all seven retained
    ids (`wireframe`, `terminal`, `mission-monitor`, `database-client`, `theming`, `settings`,
    `dev-mode` — the `setup` id is retired by #3468). **FAIL on the pre-change tree** (no `description` member on `FredoApplicationClass`).
  - **Record:** green UI-test CI job log on the tested head SHA + `## Developer ST-n — verification`.
  - **Edge:** a whitespace-only description FAILS; hidden-but-shipped `theming`/`dev-mode` must declare
    one too; a description present only on installed packages but absent from the first-party contract
    FAILS.
  - **Data:** the seven retained app ids (the retired `setup` id is dropped by #3468).

## AC1B — a missing description is a visible, typed failure

- [ ] **F-2 (AC-1b, STATIC + optional LIVE).** Unit pin on the **typed outcome vocabulary**: driving
      the missing/blank-description input yields a **new closed member** (`noDescription`, beside
      `'success'|'unknown'|'ambiguous'|'failed'` in
      `apps/ui/src/shared/components/companion/appOpenReply.ts`) plus a typed muted row marker at the
      registry description slot. Optionally corroborate on the live reply surface.
  - **Expected:** the missing-description path yields a **named typed failure** — a discriminated
    outcome value **surfaced to the caller** — never `undefined`, never `''`, never a silent no-op.
    The reply sentence names the app + the cause ("declares no description") and does **NOT** reuse the
    frozen install-refusal codes (`apps/ui/src/shared/installed-apps/types.ts:39-62`) nor the
    "couldn't open it" copy (G-505).
  - **Record:** green CI + `## Developer ST-n — verification` quoting the typed member; a
    `tauri_webview_*` receipt / `user-attachments` URL of the reply sentence if the live leg is run.
  - **Edge:** an empty-string description counts as MISSING; `null` fails identically; **do NOT squeeze
    this into a new install-refusal code** — a missing description is not an install/load refusal.

## AC2 — an untaught app is operable from its description + the injected pair

- [ ] **F-3 (AC-2, LIVE).** Open the **untaught** fixture package `qa3244-untaught` (zero references
      under `apps/**`), then trigger **one** companion order turn targeting it; read the per-turn
      injection record.
  - **Expected:** one turn-input record for the untaught app id carries **(i)** the declared
    `description`, **(ii)** the injected pair (screenshot leg AND the **structured** leg — the app's
    component snapshot since #3290, `snapshotComponentCount` / `snapshotDigest`), **(iii)** a
    uniformity witness (`taught=false` / no per-app provider) — the SAME path with **no per-app
    enablement**.
  - **Receipt:** `telemetry_spans` query result for the injection span (PRIMARY) + `upload-evidence` of
    the reply surface as a `user-attachments` URL (secondary).
  - **Edge:** the observable is the **turn-input receipt**, NOT a completed order loop — **no leg
    requires #3243**. An app with no description must take the F-2 typed-failure path, never produce a
    silently description-less pair.
  - **Data:** fixture `qa3244-untaught`, produced by the committed deterministic generator
    `.opencode/tests/app-intelligibility/fixtures/build-intelligibility-fixtures.mjs`
    (see `.opencode/tests/app-intelligibility/fixtures/README.md` §1/§5). Never `tauri_webview_*` — the
    `installed-*` window is unreachable by design, and no post-mount gesture is available to any role;
    the receipt is the host's own `telemetry_spans` row.

## AC2B — no per-app enablement, proven by absence

- [ ] **F-4 (AC-2b, STATIC).** Executed sweep of the **description+pair path** for the fixture id
      `qa3244-untaught`; read `buildCompanionTurnMessages`
      (`apps/ui/src/shared/components/companion/companionDispatch.ts`).
  - **Expected:** **zero product-code hits** for the fixture app id in the description+pair modules;
    the description+pair assembly is **one shared code path** with **no per-app conditional branch**.
  - **Record:** the committed sweep's quotable last line —
    `bun .opencode/tests/app-intelligibility/scripts/scoped-source-sweep.mjs` →
    `SWEEP RESULT: PASS … hits=0` — quoted in the `## Tests Runs` verdict, corroborated by the F-3
    turn span. (Not a bare `rg` command: the committed artifact is the record, and the matcher
    distinguishes a product-code hit from a comment/test mention; see `fixtures/README.md` §7.)
  - **Edge:** a helper special-casing a "known" app id, or a shipped-id lookup table **in the
    description+pair modules**, FAILS this even when F-3 passes. A shipped unit test naming the id as
    a fixture value is **not** a product hit — the sweep reports it as `test` and does not fail.
    `.opencode/**` is a **false negative** for repo-wide greps (G-024): "the pipeline's grep found
    nothing" never means the sweep is missing.

## AC3 — the injected pair is fresh each turn

- [ ] **F-5 (AC-3, LIVE).** With the app open, drive two turns separated by a visible screen change;
      read the two injection records.
  - **Expected:** both pair legs **differ** between the turns; the second reflects the app's **current**
    screen (the changed text appears in the **structured** leg — the snapshot's component `label`/
    `value` since #3290; the outline's node `name` applies only to a REGION turn, because the
    installed-tier outline read pair is RETIRED by #3350 — see F-40); each record's capture time ≈
    its turn time — no reuse of the earlier capture.
  - **Receipt:** two `telemetry_spans` records with **distinct** `span_id` and distinct digests (PRIMARY).
  - **Edge:** a turn with **no** screen change must still re-read (fresh capture) — checkable via a
    distinct capture-time/generation counter even when content is byte-identical; a stale snapshot
    (identical digest after a visible change) is a **FAIL**.
  - **Data:** fixture `qa3244-untaught` and its own change levers — a **visible screen change** is
    either a keyboard activation of `[data-qa3244-mutate]` (advances `QA3244-SCREEN step=<n> token=…`)
    or the guaranteed `[data-qa3244-live]` tick (every 1000 ms). Both are plain text inside the
    projected root, so the change lands in the structured leg's own text (the projection's node
    `name`, or the snapshot's component `label`/`value` where the app exposes one). Generated by
    `.opencode/tests/app-intelligibility/fixtures/build-intelligibility-fixtures.mjs`; never
    `tauri_webview_*` (`fixtures/README.md` §1/§5) — the receipt is the host's `telemetry_spans` row.

## AC4 — the screen-read limit is measured

- [ ] **F-6 (AC-4, LIVE).** Record the pair's screen-read limit from a live run over the progressive
      dense-screen ladder, with the committed writer.
  - **Expected — the recorded NUMBER is `structured.utf8Bytes` (schema v3), under these seven asserts:**
    1. the committed record **parses** (`parseScreenReadRecord`) — non-placeholder: no `null`, no
       `"PENDING"` string;
    2. `structured.leg` is one of the CLOSED vocabulary (`snapshot` | `outline-projection`) and names
       the leg the round actually drove — a `0` count is only readable beside it;
    3. `0 < structured.utf8Bytes <= capsInForce.maxBytes` **and**
       `0 < structured.entityCount <= capsInForce.maxEntities` — a record can never claim an over-cap
       leg crossed;
    4. `structured.bytesHeadroom === capsInForce.maxBytes - structured.utf8Bytes`, and
       `structured.bindingCap` is consistent with (`truncated`, `entityCount`, `maxEntities`) by the one
       rule in `measurement.ts` (`none` if not truncated; `entities` if truncated with the entity count
       at the cap; else `bytes`);
    5. `capsInForce` are THAT leg's own constants (the snapshot's pair for a `snapshot` leg, the
       retained projector's for `outline-projection`) — one authority per leg, never one shared number;
    6. **the cap is observed**: on the rung the record names, `structured.truncated === true` (the
       `-120`/`-160` rungs are the ones that must bite), **or** `bindingCap: "none"` is recorded as an
       explicit finding;
    7. **the discriminator (the non-vacuity of the new meaning):** across **≥2** rungs captured in the
       same run, `structured.utf8Bytes` **differs**, while `screenshot.encodedImageTokens` may be — and
       in practice is — **identical**. **A constant `encodedImageTokens` is EXPECTED and is never a
       FAIL.**
  - **Receipt:** the committed `measurement/ac4-screen-read-record.json` (non-draft, filled by
    `build-ac4-record.mjs --capture <capture.json>` from the run's `companion.injection` span) + that
    span's `telemetry_spans` row.
  - **Edge:** a hard-coded constant presented as a "measurement" FAILS. **`screenshot.encodedImageTokens`
    is NOT the AC-4 number** — it is the engine's fixed cost for one window capture
    (density-invariant, observed 840 on every turn) and is recorded only as rig context for NFR-1.
    Do not re-assert #3234's 1120 visual-token **budget** here either. A probe needing #3234's
    harness/assets is a **named blocker**, never a PASS by substitution. A **v1 or v2** record is
    refused by the parser — do not re-cut a stale file into place.
  - **Data:** the `qa3244-dense-*` ladder (`-08`, `-32`, `-72`, `-120`, `-160`, `-url11k`) from
    `.opencode/tests/app-intelligibility/fixtures/build-intelligibility-fixtures.mjs` — six rungs of
    declared named-control density (see `fixtures/README.md` §1; rung `-120` sits exactly at
    `SCREEN_SNAPSHOT_MAX_COMPONENTS = 120` and must report `truncated=true`). The writer
    `.opencode/tests/app-intelligibility/measurement/build-ac4-record.mjs` fills
    `measurement/ac4-screen-read-record.json` from the run's `companion.injection` span — including
    `structured.truncated` from the span's own **`snapshotTruncated`** field (a snapshot leg) or from
    the region turn's composed `OUTLINE:` body (a projection leg, where the span's snapshot block is
    zeroes by design). The rung declares density; **the bytes/entities are the run's reading**
    (G-511) — never a number from this suite. The record carries the **densest rung that bites**; if no
    rung bites, the densest rung's measured number with `bindingCap: "none"` plus that finding. Do not
    average rungs.

## AC5 — release-one demonstrates the claim on one untaught app

- [ ] **F-7 (AC-5, LIVE — driven).** Drive **one** companion order turn on the built-in
      **`mission-monitor`** — a Fredo app Fredo was never taught **for the description+pair path**
      (the human bound this subject on 2026-11-26) — through the shipped composer submit
      (`CompanionEntity.handleComposerSubmit`, `CompanionEntity.tsx:1676` → `buildTurnTarget` →
      `buildTurnScreenContext` → `ask`). Then read the per-turn injection span back from
      `telemetry_spans` **and** run the committed scoped source-sweep.
  - **Expected — the observables are the NEGATIVE WITNESS, all three parts on the SAME run:**
    **(i)** `taught: false` **and** `perAppEntries: 0` on that run's `companion.injection` span
    (`attributes_json`); **(ii)** the committed sweep
    (`bun .opencode/tests/app-intelligibility/scripts/scoped-source-sweep.mjs`, subject
    `mission-monitor`) reports **zero product-code subject-id hits** in the description+pair modules —
    its `SWEEP RESULT: PASS … hits=0` line is the quote. The sweep also prints separately every
    `comment`/`test` mention it did **not** grade (as `not-graded …` lines): a mention in a doc
    comment or a unit test is a fixture/documentation value, not a per-app runtime branch, and the
    row's claim is the absence of a **special case** (`--strict` shows the literal any-mention count
    as a diagnostic). **(iii)** the positive injection receipt on that same run
    (the span exists, carries the subject's `appId`, and its `descriptionBytes` /
    `screenshotBytes` are non-zero, with its `structuredLegSource` naming the leg that ran). A
    successful operation **alone is not
    the witness** — "operating a built-in successfully proves little if Fredo has a hand-written path
    to it; proving there is NOT one is the point."
  - **The confound this row NAMES (`MissionMonitorPanel.tsx:881`):** MM carries a hand-written per-app
    **grounding registrar** (`registerCompanionGrounding('mission-monitor', …)`). It supplies
    **selection metadata only** — no description, no per-turn pair — so it is **NOT enablement** and
    does not make MM operable without the description+pair path. This row therefore proves the
    **description+pair path has no per-app entry**; it must **never** be read as, or rewritten to,
    "MM has zero per-app Fredo code" (it does not). The sweep is scoped to the description+pair
    modules for exactly this reason.
  - **Record:** the `telemetry_spans` receipt for the per-turn injection span (PRIMARY, live) +
    the sweep's `SWEEP RESULT: PASS … hits=0` line — both quoted in the `## Tests Runs` verdict.
    Neither is a `.opencode/tmp/3244/` draft (G-415).
  - **Edge:** a per-app resolution turns part (i) red (`taught: true` or `perAppEntries > 0`); a
    subject-id branch in any description+pair module makes part (ii) exit 1 — **never widen the
    sweep's scope to green it**; a turn that fails to operate leaves part (iii) absent, which is a
    FAIL, not a partial PASS. All three parts must be on the SAME run: a span from one turn and a
    sweep re-run later is not the witness.
  - **Data:** the built-in id `mission-monitor`; the committed sweep
    `.opencode/tests/app-intelligibility/scripts/scoped-source-sweep.mjs`; the per-turn
    `companion.injection` span, persisted by
    `apps/tauri/src-tauri/src/applications/llm_server/injection.rs` from the facts the webview
    derives in `screenTurnExtras` (`CompanionEntity.tsx:287`) and passes as the `injection` argument
    of `llm_chat_with_status`. The installed fixtures are **not** this row's subject (AC-2's
    `qa3244-untaught` is).

## NFR1 — the injected pair fits the context budget

- [ ] **F-8 (NFR-1, LIVE + STATIC).** Measure the serialized injected pair (screenshot token cost +
      simplified-HTML bytes + description bytes) against the companion's context budget; read the cap.
  - **Expected:** the pair's size is a **recorded number within the budget**; the assembly
    **refuses/degrades** an over-budget pair rather than silently truncating it into an unusable
    payload (mirrors `companionGroundingContent`'s over-cap → `null`).
  - **Receipt:** the recorded size number (committed / NON-DRAFT) + the code-read of
    `COMPANION_CAPABILITY_LIMITS.maxContextBytes` (`apps/ui/src/shared/companion/grounding.ts`, 16384
    bytes) and the model-context budget.
  - **Edge:** a pair exactly at the boundary; a dense screen yielding an over-budget pair must degrade
    observably, never truncate silently.

## ING1 — the beacon ingress treats its payload as untrusted input

- [ ] **F-9 (ING-1, LIVE).** Drive every beacon-ingress negative control the committed fixture can
      produce, and read the host's **typed** outcome for each from `telemetry_spans`.
  - **Steps:** open `qa3244-beacon-control` (the three mount-time controls fire on their own). Then drive **three** companion turns targeting it, in order: **turn 1** yields the replay pair (`accepted` + `unknown-nonce` ≈2.25 s later); **turn 2** yields `timeout`; **turn 3** is a plain `accepted` control. **Do not arm anything — the fixture self-arms off the report-call index.** **Between turn 1 and turn 2 you MUST wait for turn 1's replay span to land and record it against turn 1** before starting turn 2 (see the attribution bullet below). The full control table, the expected typed reason per control, and the reading instrument are in `.opencode/tests/app-intelligibility/fixtures/BEACON-INGRESS-CONTROLS.md`.
  - **Expected:** **one `installed.beacon.ingress` span per attempt**, each carrying the typed reason the control plan names — `oversize`, `missing-nonce`, `unknown-nonce` — and, for the two turn-coupled legs, **each by its confound-proof shape**:
    **(a) `E-TIMEOUT` (turn 2) requires BOTH halves:** a `reason=timeout`, `accepted=false` span with `appId=qa3244-beacon-control` **AND zero `reason=unknown-nonce` / `reason=accepted` spans for that turn.** A bare `timeout` span is **NOT** a PASS: `request_agent_snapshot` records `timeout` on any abandoned wait (`beacon.rs:602-614`), and a nonce-rejected turn also times out, so a row accepting a bare `timeout` is passable by the very defect it exists to catch.
    **(b) `D-REPLAY-AFTER-TTL` (turn 1) is read as a PAIR:** the turn's own beacon must read **`accepted`** and the replay ≈2.25 s later must read **`unknown-nonce`**. Every rejection carries `accepted=false`. The typed reason **is** the observable: a beacon that merely does not crash, or a fixture panel that rendered, is **not** a PASS. A rejected beacon must also produce **no turn input**.
  - **Attribution (order-sensitive — record the timeline, do not infer it):** attribute spans per turn by **span count and `start_time_ns` ordering**. The concrete collision: turn 1's replay fires `BEACON_TIMEOUT_MS + 250` ≈ 2.25 s after turn 1's report — **after** turn 1's own 2.0 s wait has ended — so it lands inside, or just before, turn 2's window. Unless turn 1's replay is recorded against turn 1 first, it reddens turn 2's "zero `unknown-nonce`" clause and the discriminator is itself confounded.
  - **Receipt:** the `telemetry_spans` rows (`SELECT span_id, status_message, attributes_json FROM telemetry_spans WHERE span_name = 'installed.beacon.ingress' ORDER BY start_time_ns`), quoted in the `## Tests Runs` verdict. `telemetry_logs` is refused (M9). The child's mirrored text is corroboration only, never the gate.
  - **Edge:** a control that produced no span is a FAIL, not "skipped" — the ingress records a span on
    every attempt, accepted or not. The `expired` reason is **not fixture-reachable** (the shipped TTL
    equals the correlation timeout and the nonce is closed when the wait ends); it is pinned by the
    unit test `an_expired_nonce_is_dropped` in `beacon.rs`, and that limit is stated in the control
    plan §4 rather than papered over. `chunk-incomplete` is likewise not producible from a child; if
    GATE-0 concluded no chunking is needed, say so in those words. Never `tauri_webview_*` against the
    installed window — and never plan a row around a native click or a native/UIA read: no role holds
    such an instrument, and the fixture self-arms instead.
  - **Data:** fixture `qa3244-beacon-control` from
    `.opencode/tests/app-intelligibility/fixtures/build-intelligibility-fixtures.mjs`; the beacon
    contract (`BEACON_PATH`, `BEACON_MAX_BYTES`, `BEACON_TIMEOUT_MS`, `BEACON_INGRESS_SPAN_NAME`) in
    `apps/tauri/src-tauri/src/applications/installed_apps/beacon.rs`.

## #3289 — the committed app-author interface + the conformance check (Landing A)

> Added by spec **#3289** (Landing A = AC1, AC3, AC4, AC5). One check enumerates the application
> registry in the **main webview** and reports, per application, whether a snapshot with ≥1 named
> component is obtained **from the running app**; the dependency is **pinned behind ONE Fredo-owned
> seam**; no second read source exists. **AC2 (liveness) and AC6 (cross-webview reachability +
> addressability) are #3345 — Landing B: they ARE tested in this suite (see the `## #3345 — Landing B`
> section below, rows F-22 … F-30).**
>
> **Policy:** this feature is **`live`** — AC1 (a snapshot from the running app) and AC3 (the check
> reddens and passes) are runtime observables; AC4's import census / pin singularity and AC5's
> no-second-source are **static** rows sitting inside the `live` plan. **The check emits no span** —
> the live receipt is a `tauri_webview_*` read of the check in the served **main** webview (a
> `telemetry_spans` result is NOT a requirement for this feature, and none exists).
>
> **Data:** the fixtures these rows drive are authored by the conformance-check harness (ST-4) under
> this folder; the 7 built-in ids are pinned by
> `apps/ui/src/applications/__tests__/retainedApplicationSet.test.ts:22-31` (the `setup` id is
> retired by #3468).

- [ ] **F-10 (R-1, LIVE).** Run the conformance check in the **main webview**; read its
      `ConformanceReport`.
  - **Expected:** the check enumerates the **deduped** registry (`dedupeByApplicationId(getApplications())`,
    `applicationRegistry.ts:81-90`); `denominator` equals the deduped registry size **measured this run**;
    every in-scope app's `snapshotObtained === true` with `componentCount >= 1` (≥1 named `AgentComponent`).
  - **Record:** the check's report read live in the served main webview (`tauri_webview_*`) + the committed
    report artifact.
  - **Control (fail):** make `readAppSnapshot` return `null` for one in-scope app → that app reads
    `snapshotObtained: false` and `passed: false`.
  - **Edge:** duplicate registration must dedupe to one row per id; hidden-but-registered `theming`/`dev-mode`
    (`showable=false`) are still enumerated.

- [ ] **F-11 (R-2, LIVE).** Read every `AppReport` from the same run.
  - **Expected:** each entry's `status ∈ {in-scope, out-of-scope, exempt}` and carries a **non-empty
    `reason`**; an exempt surface reads `status:'exempt'` with its reason — never `in-scope`, never a bare
    pass/fail.
  - **Control (fail):** set an exempt surface's status to `'in-scope'` → reddens (F-12/F-16).
  - **Edge:** an absent reason string FAILS; an unknown status token FAILS.

- [ ] **F-12 (R-3, LIVE+STATIC).** Assert the check **declares** the ratified exemption set literally
      `{ Doom, terminal, launcher }` and the report marks exactly those three `exempt`.
  - **Expected:** the check SOURCE holds the set as a literal declaration (not inferred from the registry);
    exactly three surfaces read `exempt` with reasons; none counted toward coverage. **Sites (G-509):**
    `Doom` NOT registered (`doom/index.ts`; reached only via `?view=doom`, `Router.tsx:14-16`); `terminal`
    REGISTERED (`terminal/index.ts:7`) → an **explicit carve-out, not an absence**; `launcher` NOT a registry
    entry (`applications/home/components/launcher/LauncherShell.tsx`).
  - **Control (fail):** remove `terminal` from the declared set → it becomes in-scope with no snapshot →
    F-14 reddens; add a 4th entry → the exempt count reads 4 (a visible change).
  - **Edge:** `terminal`'s exemption is **read-contract only** (no terminal-control path; Q7 = #3295); an
    inferred/emptied exemption set FAILS; an exempt surface counted as coverage FAILS.

- [ ] **F-13 (R-4, LIVE).** Read `scopedAgainst`, the in-scope count and `denominator` from the report.
  - **Expected:** `scopedAgainst === 7` (built-ins the slice was scoped against — the `setup` id is
    retired by #3468) and in-scope `=== 6`, **reported as figures on this run's report**; `denominator`
    is measured and DISTINCT from `scopedAgainst`.
  - **Control (fail, G-520):** register an 8th built-in on a scratch branch → `denominator` reads 8 while
    `scopedAgainst` stays 7 (in-scope 7); a check whose two figures **both stay 7** (hard-coded) or **both
    move** (one echoes the other) is RED.
  - **Edge:** 7 built-ins / 6 in scope ⇔ exactly `terminal` among the 7 is exempt; the installed tier is
    measured at run time, so `denominator` may exceed `scopedAgainst`.

- [ ] **F-14 (R-5, LIVE).** Register a fixture app `conforming-no-snapshot` (satisfies
      `FredoApplicationClass`, exposes NO snapshot); run the check.
  - **Expected:** `passed === false`; the report names that app (`status:'in-scope'`,
    `snapshotObtained:false`) AND the check's own output/exit names it.
  - **Control:** remove the fixture → `passed === true` (F-15).
  - **Edge:** an app that registers a snapshot with **zero** named components counts as exposing none → FAILS.

- [ ] **F-15 (R-6, LIVE).** Run the check on the conforming shipped tree.
  - **Expected:** `passed === true`; every in-scope app `snapshotObtained === true`.
  - **Non-vacuity control:** the F-14 fixture makes it RED — a check that can only pass is a FAIL.

- [ ] **F-16 (R-7, LIVE).** Report Doom, terminal **or** the launcher as **conforming**
      (`status:'in-scope'` / `snapshotObtained:true`); run the check.
  - **Expected:** `passed === false` — a silent exemption reddens (the AC3 scenario).
  - **Control:** the conforming report (exempt read `exempt`) passes (F-12).
  - **Edge:** each of the three exempt surfaces, individually, reddens.

- [ ] **F-17 (R-10, STATIC).** Read the ONE `@ui-sdk/*` version declaration.
  - **Expected:** one exact version string, declared in exactly one place (the seam's dependency line /
    `apps/ui/package.json` + the vendored path), **no floating range** (`^`/`~`/`*`/`x`/`>=`).
  - **Population (G-524):** the set of `@ui-sdk/*` version declarations across the repo's manifests —
    **exactly 1**.
  - **Control (fail):** change the declaration to `^<v>` → the check/guard reddens.
  - **Edge:** a vendored/transitive copy carrying its own version is still a declaration → F-20.

- [ ] **F-18 (R-11, STATIC).** Read the build/version guard; drive it with a resolved version ≠ the one the
      interface was written against.
  - **Expected:** the build **FAILS**, naming the mismatch.
  - **Control (fail):** mutate the resolved/vendored version → the build exits non-zero with the mismatch
    named; restore → green.
  - **Edge:** the guard is committed and wired into the build (not an ad-hoc `.opencode/tmp/` script).

- [ ] **F-19 (R-12, STATIC).** Import census over `apps/ui/src/applications/**`.
  - **Expected:** **zero** direct `@ui-sdk/*` imports in application source; the seam module is the ONLY
    importer site. **Population (G-524):** every application source file — quote files scanned + hits.
  - **Control (fail):** add `import … from '@ui-sdk/…'` to an application → the check reddens **and names
    that application**.
  - **Edge:** a **type-only** import counts; a dynamic `import('@ui-sdk/…')` counts too.

- [ ] **F-20 (R-13, STATIC).** Add a **second** `@ui-sdk/*` version declaration; run the check.
  - **Expected:** the check **FAILS**.
  - **Control:** the single-declaration tree passes.
  - **Edge:** a second declaration anywhere in the dependency graph (not just a second root `package.json`).

- [ ] **F-21 (R-14, STATIC + census + LIVE corroboration).** Sweep the snapshot read path
      (`readAppSnapshot` + its call sites) for a per-application enablement table.
  - **Expected:** the ONE route is the seam; **zero** per-application enablement tables on the read path; the
    exemption list is NOT such a table (it grants no alternate read). The same run's live read (F-10) takes
    no per-app branch.
  - **Control (fail):** add a per-app override / an `if (appId === …)` branch on the read path → the sweep
    reddens.
  - **Edge:** the sweep strips comments and string text before the token ban (G-419/G-445); a second read
    source (a per-app fallback) FAILS even when F-10 passes.

## #3289 — perceptual a11y (OMITTED — recorded)

> The `## UI/UX Expert` section declares `**Motion/chrome:** none` (the deliverable is a non-visual seam
> module plus a build/test conformance check — nothing is seen or interacted with by a user), so the
> single-sourced `A11Y-FOCUS` / `A11Y-REDUCED-MOTION` / `A11Y-TARGET-SIZE` rows are **not required** and are
> **not carried**. This omission is recorded, not an unseen gap.

## #3345 — Landing B: live state + cross-webview reachability + addressability

> Added by spec **#3345** (Landing B = AC2 + AC6). Landing A's `## #3289` section asserted the
> check reads the MAIN webview only; **these rows make the per-hosting read real** and re-cut the
> stale sentence at the top of the `## #3289` section.
>
> **Sampled app (QA-picked, pending Architect confirm):** `wireframe` — `showable`, module-scoped
> store populated before first render, client-only. **Installed-leg fixture:** the existing
> `qa3244-untaught` (no generator change — ST-4's seam projects the live DOM generically).
>
> **Policy:** these rows live inside the **`live`** plan; AC2 and the two AC6 halves are runtime
> observables. **R-2d is a prove-a-negative STATIC row** sitting inside the live plan (config/const
> census, G-408). The installed-`<id>` leg's receipt is the **host `telemetry_spans` row** — NEVER
> `tauri_webview_*` (an `installed-*` window is unreachable by design, `fixtures/README.md` §5);
> the bundle hostings (main, `app-<appId>`) ARE reachable by `tauri_webview_*`.

- [ ] **F-22 (R-1a, LIVE).** Open the sampled app **`wireframe`**; drive a visible state change via
      its own control plane (click `[data-testid="wireframe-insert"]`, then a
      `[data-testid="wireframe-insert-item"]`), then read the NEXT snapshot through the seam.
  - **Expected:** the post-change snapshot's component set or a component `value` **DIFFERS** from
    the pre-change read and reflects the new document state.
  - **Control (FAIL, G-520):** the pre-change tree's `WireframeFeature.agentComponents()` returns the
    static `[this.agentSurfaceComponent()]` (`WireframeFeature.tsx:38`) → the before/after reads are
    **byte-identical** → RED. Revert ST-3 and the row MUST redden.
  - **Population (G-524):** `wireframe` in ONE hosting (the main webview; the store is per-bundle).
  - **Record:** `tauri_webview_*` `execute_js`/DOM read of the snapshot in the served main webview +
    the committed report artifact. (NOT a `.opencode/tmp/3345/` draft — G-415.)
  - **Edge:** a value-equal mutation is a legitimate no-op (`reduceDocument` → null,
    `wireframeDocumentStore.ts:609`) — use a lever that commits; a snapshot that "changes" only by a
    fresh object identity or a re-sampled clock FAILS.

- [ ] **F-23 (R-1b, LIVE).** Freshly open `wireframe` and read the snapshot on the **FIRST** read
      (no wait-one-render).
  - **Expected:** ≥1 named component on the first read, with no delay.
  - **Control (FAIL, G-520):** move the live source into post-commit state (a `useEffect`-set
    `useRef`/`useState`) → the first read is empty → RED; the correct source is module-scoped and
    populated before the first React commit (`wireframeDocumentStore.ts:209,248`).
  - **Record:** `tauri_webview_*` read on open.
  - **Edge:** the store survives open→close→open — a first read after **RE-open** must also be
    populated; a read that succeeds only on the 2nd call FAILS.

- [ ] **F-24 (R-2a, LIVE).** Render `wireframe` in the **main webview** AND its own `app-wireframe`
      window; install+open the fixture **`qa3244-untaught`** in its own `installed-qa3244-untaught`
      webview; run `gatherHostingSnapshots` / the conformance check; read `ConformanceReport.hostings`.
  - **Expected:** one `HostingRow` per hosting with `snapshotObtained: true` and `componentCount >= 1`
    — the main host, `app-wireframe`, and `installed-qa3244-untaught` (a third-party installed app).
  - **Control (FAIL, G-520):** the pre-change tree has NO `hostings` field, each bundle reads only its
    OWN module-scoped map (disjoint, `index.ts:100`), and the installed tier has no map → the
    2-bundle + installed reading is unreachable → RED.
  - **Evidence PER HOSTING (state which applies):** `main` + `app-wireframe` → a `tauri_webview_*`
    read; `installed-qa3244-untaught` → the host `telemetry_spans` row on the installed ingress
    channel (the generalised `installed.beacon.ingress` or the sibling `__fredo/` route's span —
    ST-4's deliverable) + the committed report artifact. **Never `tauri_webview_*`, never a native
    gesture, for the installed leg.**
  - **Edge:** a missing expected webview must read not-obtained, not silently absent (the host
    enumerates the EXPECTED hosting set — G-520); an app readable in main but not in its own window
    is RED.

- [ ] **F-25 (R-2b, LIVE).** Read the report's per-`(appId, hostingId)` rows; then drive F-28's
      control (remove the seam from the app's own window) for `wireframe`.
  - **Expected:** ONE row per `(appId, hostingId)`; the induced failure string **NAMES BOTH** — app
    `wireframe` in hosting `app-wireframe`.
  - **Control (FAIL):** a report collapsing to per-application only (the pre-change `apps` slice)
    cannot name the hosting → RED.
  - **Record:** report artifact + `tauri_webview_*` read.
  - **Edge:** an app readable in main and unreadable in its window must be a failure naming both; a
    report naming only the app FAILS; an unknown `hostingId` token FAILS.

- [ ] **F-26 (R-2c, LIVE + STATIC pin).** (a) Pin: assert `hostingIdFromLabel` over the shipped label
      space. (b) Live: open **TWO** app windows (`app-wireframe`, `app-mission-monitor`) and read each
      window's `readHostingWebviewId()`.
  - **Expected:** `hostingIdFromLabel('app-wireframe') === 'app-wireframe'` and `!== 'main'`;
    `hostingIdFromLabel('app-wireframe') !== hostingIdFromLabel('app-mission-monitor')`; live: the two
    RUNNING windows report **DISTINCT** identities, neither `'main'`.
  - **Control (FAIL, G-520):** the RETIRED two-value derivation reads `'main'` for every `app-*`
    window (`CompanionEntity.tsx:222-224` at `b656a04`; retired by #3293) → a row asserting the
    app-window identity is `'main'` **REDDENS**; collapsing two windows onto one identity reddens the
    distinctness assertion. The defect model is kept as the control; the derivation itself must be
    GONE from `apps/ui/src` (see `regression.md` R-20).
  - **Record:** the committed `apps/ui/src/shared/window-system/__tests__/windowIdentity.test.ts` pin
    (the STATIC half) + a `tauri_webview_*` read of the reported identity in each window (the LIVE half).
  - **Edge:** a pure pin alone is not the live proof — the live leg reads the identity from each
    RUNNING window; the two-value derivation must NOT exist (required property — #3293 inverted this
    clause); a window reading `'main'` FAILS.

- [ ] **F-27 (R-2d, STATIC + live corroboration).** Census `capabilities/**`, `permissions/**` and
      `runtime/capability_guard.rs` against the Landing A base; assert `INSTALLED_APP_CSP`
      (`scheme.rs:79`) byte-identical; confirm the seam is host-authored, `include_str!`-embedded and
      injected via `Webview::eval`.
  - **Expected (RE-CUT by Spec #3502):** NO new command, NO new capability beyond the Spec #3502 re-cut
    — the installed tier's grant set is the ordered 8-entry named companion-host permission set
    (`installed-app-commands.json`: `core:event:allow-listen`, `core:event:allow-unlisten`,
    `core:event:allow-emit`, `allow-companion-binding-get`, `allow-companion-binding-teleport`,
    `allow-installed-apps-list`, `allow-llm-chat-with-status`, `allow-installed-app-invoke`; every
    `core:*` entry inside the 3-entry `core:event` allowlist); `default.json`'s grant set unchanged;
    `INSTALLED_APP_CSP` byte-identical.
  - **Control (FAIL, G-408):** add ANY command/capability → the census reddens; the instrument parses
    the capability JSON directly, independent of the claim.
  - **Record:** the direct parse + the committed gate wrapper; live corroboration = the SAME run's
    installed `telemetry_spans` row (F-24).
  - **Edge:** a TEST-ONLY host inject/read path (REFUSED) must not be conflated with ST-4's shipped
    product seam; a widened CSP directive FAILS.

- [ ] **F-28 (R-2e-1, LIVE — reddening control).** Remove the read seam from **ONE** hosting (the
      sampled app's own `app-wireframe` window) and run the check.
  - **Expected:** that `(wireframe, app-wireframe)` row reads `snapshotObtained: false` AND the report
    reads NOT conforming (`passed: false`), naming BOTH `appId` and `hostingId`.
  - **Control (non-vacuity close):** restore the seam → the row reads obtained and the report IS
    conforming.
  - **Record:** report artifact + `tauri_webview_*` read.
  - **Edge:** the removal must be confined to ONE hosting; a report that stays conforming under the
    removal is a FAIL.

- [ ] **F-29 (R-2e-2, LIVE + STATIC pin — reddening control).** Collapse two windows onto one
      identity and run the check.
  - **Expected:** the addressability (distinctness) assertion **REDDENS**, naming the collapsed identity.
  - **Control (non-vacuity close):** distinct identities → the assertion is green.
  - **Record:** the committed `windowIdentity.test.ts` control + report artifact.
  - **Edge:** a distinctness assertion that passes with both windows reporting `'main'` is VACUOUS
    (the pre-#3293 behaviour) → FAIL; the control MUST read the app-window's own identity, never the
    retired two-value derivation (inverted by #3293 — see `regression.md` R-20).

- [ ] **F-30 (R-2e-3, LIVE — non-vacuity).** Run the check on the conforming shipped tree.
  - **Expected:** `passed: true`; every hosted `(appId, hostingId)` row `snapshotObtained: true`.
  - **Control:** F-28 / F-29 make it RED.
  - **Record:** report artifact + `tauri_webview_*` read (main/app hostings) + the installed
    `telemetry_spans` row.
  - **Edge:** a check that can only pass is a FAIL.

## #3345 — perceptual a11y (OMITTED — recorded)

> The `## UI/UX Expert` section declares `**Motion/chrome:** none` (the deliverable is a non-visual
> seam + identity module + conformance check — nothing is seen or interacted with by a user), so the
> single-sourced `A11Y-FOCUS` / `A11Y-REDUCED-MOTION` / `A11Y-TARGET-SIZE` rows are **not required**
> and are **not carried**. This omission is recorded, not an unseen gap.

## #3290 — the app's own component snapshot as the structured leg + the truthful receipt + the retirement window

> Added by spec **#3290**. The structured leg of a companion turn becomes the application's OWN component
> snapshot (#3289/#3345's seam) for a WHOLE-APP turn; the region turn keeps the DOM projection (an
> `AgentComponent` carries no geometry — see the plan's D-3290-6); a per-turn receipt records which leg
> produced the input; and the installed-tier outline **READ PAIR** was retired by **#3350** once the
> fallback count reached zero (the F-39 gate).
>
> **Policy:** `live` (the receipt is a `telemetry_spans` emission and the leg selection is a runtime
> observable). The prove-a-negative rows inside this plan are marked so per row: **Q-5 (the read-channel
> type pin) and Q-19 (the composition-point census) are this issue's STATIC rows; Q-9 (the committed
> absence check) and Q-12 (the ACL/CSP pin) are #3350's** and are marked STATIC in that issue's plan.
>
> **Renumbering note (G-549):** this range starts at `F-31`, read from this file's tail (`F-30`) at
> `origin/main` = `df80b76` **and re-read immediately before promotion**. The range is PROVISIONAL: a
> sibling spec promoting into this tail first shifts it, and the shift is recorded as an old→new mapping
> — never renumbered by memory.
>
> **Receipt keys:** `structuredLegSource`, `snapshotComponentCount`, `snapshotBytes`, `snapshotDigest`,
> `snapshotTruncated`, `fellBackForAppId`, `boundHostingId` (all REQUIRED on the wire, no
> `serde(default)`). Read them off `span_name = 'companion.injection'`.
>
> **The gate distinction this whole section turns on:** `structuredLegSource = 'outline-projection'` does
> **not** mean "fallback". A REGION turn takes the outline leg ALWAYS (it is a different reading
> subject); a FALLBACK turn takes it because the snapshot read failed and is the only thing the
> `fellBackForAppId` gate counts. A row that conflates them makes the removal gate unreachable.
>
> **SCOPE SPLIT 2026-12-07 (A/B, D-3290-4/D-3290-9) — READ THIS BEFORE MAKING ANY ROW BELOW GREEN.**
> This section was authored for the WHOLE spec and split afterwards, so it holds rows for two issues and
> **no row is deleted by the split**: deleting one would drop an assertion the other issue is measured
> against. **#3290's rows are F-31, F-34, F-35, F-36, F-37, F-38, F-39, F-42, F-44, F-45, F-46, F-48,
> F-49** — plus F-3/F-5/F-6 earlier in this file. **F-32 (installed snapshot), F-33 + F-33b (binding
> seam), F-40 (the committed absence check), F-41 (retained ingress + the beacon bounds), F-43 (ACL/CSP
> exact-set + reddening control), F-47 (`gatherHostingSnapshots` production census), F-50 (the honest
> metric) and F-51 (the ARCHITECTURE hook list) are #3350's.** #3290's round is closed; **#3350's round
> drives its rows now** — they were un-gated when #3350 entered implementation, so a red on one of them
> is a #3350 defect, never a #3290 one. **F-36's STATIC half (no image member on the read-channel types)
> is green from #3290; its live numeric half (ingress `payloadBytes` vs `screenshotBytes`) is #3350's and
> is driven now that the installed read exists.**

- [ ] **F-31 (REQ-1, LIVE).** One companion turn on the built-in `wireframe`; read the turn's injection
      span and, in the SAME live webview, `readAppSnapshot('wireframe')` via `tauri_webview_*`.
  - **Expected:** `structuredLegSource="snapshot"`; `snapshotComponentCount` EQUALS the live read's count;
    `snapshotBytes` = UTF-8 length of the serialized snapshot; `snapshotDigest` = a digest recomputed from
    that same serialization; every component carries `ref`, `component`, `label`, `value`, `actions`.
  - **Control (FAIL on the pre-change tree):** the base commit reads `outline-projection` and carries NO
    `snapshot*` key. Second control: drive `[data-testid="wireframe-insert"]` → `wireframe-insert-item`
    between two turns — `snapshotDigest` MUST move (a hardcoded list does not).
  - **Edge:** a zero-component app reads `0` WITH `structuredLegSource="snapshot"`; a
    duplicate-registered app reads one snapshot, not two.
  - **Data:** `wireframe`; its document store is module-scoped, so the control commits.

- [ ] **F-32 (REQ-1/REQ-2, A1, LIVE).** One companion turn targeting the installed fixture
      `qa3244-untaught` open in its own `installed-qa3244-untaught` webview.
  - **Expected:** on ONE turn's `companion.injection` span (`telemetry_spans`,
    `span_name='companion.injection'`, `appId='qa3244-untaught'`, the run's `start_time_ns` window):
    `structuredLegSource="snapshot"`, `snapshotComponentCount >= 1`, `snapshotBytes > 0`, non-empty
    `snapshotDigest`, `snapshotTruncated=false`; and that SAME turn's `installed.beacon.ingress` span
    reads `kind="agent-snapshot"` with `reason="accepted"`. Components carry non-empty `ref`,
    `component`, `label`; `value:""` and `actions:[]` are the producer's DOCUMENTED shape
    (`agent_seam.js:124-130`) and are asserted as PRESENT, not as content.
  - **Control:** revert the installed leg's re-point → the ingress body carries `{nodes,truncated}`
    (NO `components` key) and the span reads `structuredLegSource="outline-projection"`; both the
    count clause and the `kind` clause redden. The ST-5 unit control (`screenContext.test.ts`, old
    arm) asserts the same two facts at unit speed.
  - **Edge:** receipt is the host's own `telemetry_spans` rows, NEVER `tauri_webview_*` against an
    `installed-*` window; a beacon timeout (`reason=timeout`) is a typed failure, never a PASS. **Do
    NOT assert installed `value`/`actions` content** — unsatisfiable by any correct implementation
    (G-404).
  - **Data:** `qa3244-untaught` from `fixtures/build-intelligibility-fixtures.mjs`; ST-5's
    `apps/ui/src/shared/app-agent/__tests__/installedSnapshot.test.ts` (correlated reply, stale
    requestId ignored, `ok:false`→null, timeout→null) and the installed case in
    `screenContext.test.ts`.

- [ ] **F-33 (REQ-3/REQ-5, A2 whole key + vanished instance, SEAM + receipt).** A third-party turn
      addressed by the recorded binding as a WHOLE (app id + window/instance), driven through the
      CONSUMER SEAM with an INJECTED fixture binding. **There is no binding producer at base and #3293
      is backlog — no live teleport drive exists and none may be fabricated.**
  - **Expected (positive, has a span):** `readBoundHostingSnapshot({appId, hostingId}, reader)` calls
    the injected `BoundHostingReader.read` exactly ONCE with the WHOLE binding and returns the bound
    hosting's snapshot; the turn receipt's `boundHostingId` EQUALS the fixture binding's hosting id.
    A sibling hosting of the same `appId` is never read and never returned.
  - **Expected (vanished, NO span):** a closed bound instance yields the typed `boundInstanceGone`
    naming the lost binding, AND the reader is called ONLY with the bound binding (once) — its `null`
    is NOT substituted by the sibling's NON-NULL snapshot. Assert the sibling read is absent, not
    merely that the result is null (a null is also what a live sibling returns).
  - **Expected (copy):** the rendered reply is, verbatim,
    `I know you mean ${app}, but the target is incomplete — I don't know which window of it. Open the window you mean and ask again.`
    for the partial case (F-33b) and
    `The ${app} window I was working in is gone. I won't switch to a different one — open it again and ask me again.`
    for the vanished case, with `${app}` the trimmed app name (blank → `that app`), whole-bubble with
    no prefix/suffix, naming NO raw window label. Both MUST differ from `beaconUnavailable`
    (`I can't read ${who}'s screen right now, so I won't guess. Open it and ask me again.`), from
    `appNoDescriptionReply`, and from `appOpenUnknownReply` (G-505). The expected home of the two
    formatters is `apps/ui/src/shared/app-intelligibility/boundTargetCopy.ts` (ST-7), imported by the
    reason→copy branches in `apps/ui/src/shared/components/companion/CompanionEntity.tsx`
    (`:2143-2151`); the row binds the RENDERED/refused copy regardless of inlining.
  - **Record:** the committed seam suite's last line + the typed reason constant read from source. A
    refused turn emits no span (`screenTurnExtras` is `undefined` for a pairless turn) — this class
    requires execution at the seam, and the plan says so.
  - **Edge:** a never-existent hosting reads the SAME uniform refusal as a closed one (no existence
    signal, G-501); `boundHostingId:""` must never appear on a bound turn; the fixture is configured
    with the bound row ABSENT and a sibling row NON-NULL so "returned null" and "returned the sibling"
    are distinguishable.
  - **Data:** fixture binding `{appId: qa3244-untaught, hostingId: installed-qa3244-untaught}` and the
    injected `BoundHostingReader` spy (ST-7's `companionBinding.test.ts` fixture; supplies what
    production supplies at #3293).

- [ ] **F-33b (REQ-4, A2 partial key, SEAM — the partial leg F-33 does not cover).** The SAME seam,
      addressed by a PARTIAL key (app id present, no non-empty `hostingId`).
  - **Expected:** `buildBoundTurnScreenContext` yields the typed reason `boundTargetPartial`; the
    reader spy records **ZERO** calls; the capture seam records **ZERO** calls; NO injection span is
    emitted; the rendered reply is the exact partial sentence above.
  - **Control:** the defect reads a sibling window on a partial key → the spy records a call and a
    snapshot leg is built; the row reddens on `reader.calls === 0`. The zero-call leg AND the copy leg
    are both required; a green on one alone is *not yet shown to discriminate*.
  - **Edge:** `hostingId: ''`, `hostingId: '   '`, and an absent `hostingId` each read the SAME typed
    refusal; a blank app id is still partial, never a sibling read; no capture may run before the
    refusal.
  - **Data:** ST-7's `companionBinding.test.ts` fixture; `apps/ui/src/shared/app-intelligibility/
    boundTargetCopy.ts` for the sentence.

- [ ] **F-34 (REQ-1, LIVE).** A non-exempt app whose snapshot read FAILS (seam fixture returning null).
  - **Expected:** the turn is NOT dispatched with an empty snapshot; a typed
    `ScreenContextUnavailableReason` member is surfaced, distinguishable from the exempt answer (F-48) and
    the unknown-target answer.
  - **Control:** swallow the null into `components: []` → the failure becomes indistinguishable from a
    legal empty app, and the row reddens because `snapshotComponentCount: 0` would appear on a FAILED
    read.
  - **Edge:** a whitespace-only description is a DESCRIPTION failure (F-42), not a screen failure —
    different copy, never shared (G-505).

- [ ] **F-35 (REQ-2, LIVE).** Two turns on the same app separated by a visible change, then one region turn.
  - **Expected:** distinct `span_id` and distinct `screenshotDigest` across the two turns; the region turn
    reads `regionScope="region"` with a `regionRect` EQUAL to the physical rect recomputed in the same
    webview (devicePixelRatio applied ONCE); a whole-app turn has an ABSENT `regionRect` key.
  - **Control:** memoize the capture → the digests coincide.
  - **Edge:** no visible change must still re-capture (fresh identity, advancing time) — that is a PASS.
    `regionRect` as `null` or all-zero is a FAIL (G-413).

- [ ] **F-36 (REQ-2, LIVE numeric + STATIC wire pin).** One installed snapshot turn; read the ingress
      span's `payloadBytes` beside the turn's `screenshotBytes`; read the read channels' request/reply
      types.
  - **Expected:** `payloadBytes` ≤ the declared snapshot bound while `screenshotBytes` is an order of
    magnitude larger — the image provably did not travel the read channel; no request/reply member carries
    a base64 image.
  - **Control:** route the capture through the read transport → `payloadBytes` ≥ the screenshot size.
  - **Edge:** compare WITHIN a turn, never across turns (a tiny screenshot must not mask a large payload);
    a `<=` claim over a ZERO-delivery set is unmeasured, not a PASS.

- [ ] **F-37 (REQ-3, LIVE).** Three turns on the same app in one round: whole-app snapshot, region,
      whole-app FALLBACK.
  - **Expected:** region = (`outline-projection`, `region`, `regionRect` present, `fellBackForAppId:""`),
    fallback = (`outline-projection`, `app`, no `regionRect`, `fellBackForAppId` = the app id),
    snapshot = (`snapshot`, `app`, no `regionRect`, `fellBackForAppId:""`). `regionScope` derives from the
    RECTANGLE's presence; nothing is a call-site flag.
  - **Control:** ship `structuredLegSource` as a literal → both `outline-projection` turns redden; derive
    the scope from a flag → the region/whole-app pair collapses.
  - **Edge:** a queued/replayed turn carries the scope it was COMPOSED with; a region turn for an app that
    is also fallback-eligible still reads `fellBackForAppId:""`.

- [ ] **F-38 (REQ-4, LIVE).** One whole-app fallback turn and one whole-app snapshot turn inside the window.
  - **Expected:** the fallback turn's `fellBackForAppId` NAMES the app; the snapshot turn's is `""`
    (REQUIRED empty string — not absent, not `null`); a region turn's is `""`.
  - **Control:** omit the marker on a fallback turn → the count reads zero while the read pair still
    serves (the false zero this field exists to prevent).
  - **Edge:** an exempt surface also reads `""` (F-48); `null`/absent is a FAIL in both directions.

- [ ] **F-39 (REQ-4, LIVE count).** Read the fallback count over the window with the boundary in the SQL,
      then read the deletion commit.
  - **Expected:** count = 0, WHERE `regionScope='app'` (region turns EXCLUDED — they are not fallbacks)
    AND `fellBackForAppId` is non-empty, window ENDS at or before the deletion commit, BOTH bounding
    commits quoted, plus the retention boundary and the `whole_app_turns` denominator quoted beside
    the count. **The instrument is ST-3's committed census**
    (`.opencode/tests/app-intelligibility/scripts/fallback-census.mjs`): run it over the round's
    `telemetry-spans` export and quote its `RESULT:` line, its denominator, its window and its
    `filter (SQL):` line — the filter is printed WITH the reading so the population is attributable.
  - **Control:** the F-38 fallback turn inside the window makes the count 1 while the read pair serves;
    adding a region turn to the population moves the count with no fallback occurring (false positive).
    The census's own `--self-check` pins both (it excludes a region turn from the denominator and reports
    a whole-app projection turn with an EMPTY marker as a `silent-fallback candidate`, never a fallback).
  - **Edge:** an unbounded "all time" count is a claim about retention, not behaviour — the census
    REFUSES a missing `--since` (exit 2) for exactly that reason. `whole_app_turns = 0` is an
    UNMEASURED drive, and the census reports `RESULT: UNMEASURED` (exit 3), never a zero. A zero-length
    window needs the plan's declaration AND a shown fallback branch at the pre-deletion commit.

- [ ] **F-40 (REQ-6, A3, STATIC — prove-a-negative).** Run ST-6's committed absence check
      `.opencode/tests/app-intelligibility/scripts/outline-pair-retirement.mjs` through
      `run-exitcode.ps1` at the deletion commit; quote `SCANNED` / `EXCLUDED` / `HITS`.
  - **Expected:** **per-identifier** `HITS 0` for EVERY one of the sixteen retiring identifiers, each
    counted to zero INDEPENDENTLY (a pin that asserts one identifier and lets the other fifteen survive
    is a partial retirement reported as complete): `installedOutline`, `fredo:installed-outline`,
    `request_outline`, `install_outline_request_listener`, `report_statement`,
    `__FREDO_REPORT_OUTLINE__`, `BeaconPayloadKind::Outline`, `BEACON_REQUEST_EVENT`,
    `BEACON_REPLY_EVENT`, `REPORT_FUNCTION`, `OUTLINE_REQUEST_EVENT`, `OUTLINE_REPLY_EVENT`,
    `OUTLINE_REQUEST_TIMEOUT_MS`, `OutlineReply`, `OutlineRequest`, `outline_node_count`. Roots:
    `apps/ui/src`, `apps/tauri/src-tauri/src`, `docs/ARCHITECTURE.md`. **The ONLY named exclusion is
    `.opencode/tests/**`** (the prior spec's record) — the check prints ONE
    `EXCLUDED .opencode/tests  -- the prior spec's record (…)` line and never counts it as a pass.
    **`outline_projector.js` is SCANNED, NOT excluded:** its header still named the DELETED
    `report_statement` / `__FREDO_REPORT_OUTLINE__`, was re-cut to name its CURRENT caller
    (`report_agent_statement` / `__FREDO_REPORT_AGENT__`) at `9a94f27`, and the file is now swept like
    any other source file. Read at the tip `9a94f27`: `SCANNED 929 file(s)`, `EXCLUDED 1`
    (`.opencode/tests`), sixteen `HITS 0` lines, nine `PRESENT` lines, and
    `RESULT: PASS  retired=16 surviving=0 retained=9 missing=0 scanned=929 excluded=1` — the file count
    is tree-dependent; the SHAPE (exactly ONE `EXCLUDED` line, 16 × `HITS 0`, 9 × `PRESENT`,
    `surviving=0`, `missing=0`) is what this row asserts.
    **AND the retained tokens must NOT be listed as hits** (`outline_projector.js`,
    `__FREDO_SIMPLIFY_DOM__`, `simplifyDom`, `projectOutlineInRegion`, `ScreenOutlineNode.bbox`,
    `SCREEN_OUTLINE_MAX_NODES`, `SCREEN_OUTLINE_MAX_BYTES`, `BEACON_MAX_NODES`,
    `the_installed_carrier_and_the_main_webview_projector_agree`) — the check asserts them PRESENT
    (non-vacuity) and forbidding them reddens a CORRECT tree.
  - **Control:** `--self-check` runs EIGHT controls and must read
    `SELF-CHECK RESULT: PASS controls=8 failed=0`: **C1** plants one retired identifier per sub-run —
    each reddens AND is named at its own file; **C2** the other fifteen read `HITS 0` in every C1
    sub-run (the per-identifier reading is independent, not a blanket match); **C3** a file carrying
    every retained token stays GREEN and each reads PRESENT (the non-vacuity close in the other
    direction); **C4** the word-boundary control (the retained reporter names read `HITS 0` for the
    retired pair); **C5** the `.opencode/tests` exclusion really excludes AND is printed as `EXCLUDED`;
    **C6** a missing root exits 2; **C7** a missing named exclusion exits 2; and **C8** proves the
    RETAINED projector is INSIDE the scanned universe — a retired token planted at
    `outline_projector.js` reads `HITS 1` at that file and reddens the run (the non-vacuity control
    for removing its exclusion). Both legs are required; a green without its control is *not yet shown
    to discriminate*.
  - **Edge:** matching is **WORD-BOUNDARY**, not a literal substring match —
    `new RegExp('\\b' + escapeRegex(token) + '\\b', 'g')` per token — and that is load-bearing because
    the retired set holds ordinary identifiers (`report_statement`, `REPORT_FUNCTION`,
    `OutlineRequest`, `OutlineReply`) whose RETAINED neighbours are the reporter function
    `report_agent_statement` (`beacon.rs:502`) and the global `REPORT_AGENT_FUNCTION`
    (`beacon.rs:151`) that REPLACED the retired pair: that family shares BOTH words
    (`report` + `statement`) without spelling the retired identifier, and the pins exercising it are
    named `the_report_agent_statement_…` (`beacon.rs:1075`, `beacon.rs:1339`). `_` is a word character,
    so `\b` bounds each match to the WHOLE identifier — an identifier that merely embeds or extends a
    retired token's spelling is not counted, which is what keeps every reading attributable to the
    exact retired name (a matcher that split identifiers into word components would read
    `report_agent_statement` as the retired pair and redden a correct tree). A comment/doc hit still
    counts here (this is a retirement, not a symbolic purity ban); a missing root is exit 2, never 0.
    Read at the tip `9a94f27` (the predicates were first authored against base `88582c9`).

- [ ] **F-41 (REQ-7, A3 preservation, LIVE + STATIC pin).** One installed turn; plus a read of the
      beacon bounds and the retained event pair.
  - **Expected:** an `accepted` ingress span on `BEACON_PATH` (`/__fredo/beacon`); the reply lands on the
    RETAINED `fredo:installed-agent:{request,reply}` pair; `BEACON_MAX_BYTES` (16 KiB),
    `BEACON_TIMEOUT_MS`, `BEACON_NONCE_TTL_MS`, `BEACON_NONCE_STORE_CAP` and `BEACON_MAX_NODES` are
    byte-identical to base; the beacon route still resolves.
  - **Control:** raise `BEACON_MAX_BYTES` on a scratch copy → the STATIC pin reddens while the live leg
    stays green (independent legs by design).
  - **Edge:** a body exactly at the bound is accepted; the retired outline pair must be gone (F-40) while
    the agent pair survives — the two are NOT interchangeable.

- [ ] **F-42 (REQ-5, LIVE + unit pin).** `resolveAppDescription` for one built-in, one installed, one
      blank/absent fixture, in one run.
  - **Expected:** the declared description for both tiers; `descriptionBytes` = its UTF-8 length; the
    blank/absent fixture still yields the typed `noDescription`. The declared description MUST differ from
    every component label, so a harvested label is a visible mismatch.
  - **Control:** harvest a component label into the description → the mismatch reddens.
  - **Edge:** whitespace-only = ABSENT; an omitted installed key reads the SAME failure as a blank one; a
    280-character description survives untruncated.

- [ ] **F-43 (REQ-8, A4, STATIC — exact set + the reddening control).** Run the capability guard, the
      CSP pin and ST-8's two pure predicates through `run-exitcode.ps1` (and the committed
      `inspect-webview-config.ps1`, whose `capabilities.installed-tier.exact` assertion already encodes
      this set; the `webview-security-evidence` skill documents both probes).
  - **Expected (RE-CUT by Spec #3502):** `capabilities/installed-app-commands.json` PARSES to windows
    `installed-*`, no `webviews`, no `remote`, and the ordered 8-entry named companion-host permission
    set (`core:event:allow-listen`, `core:event:allow-unlisten`, `core:event:allow-emit`,
    `allow-companion-binding-get`, `allow-companion-binding-teleport`, `allow-installed-apps-list`,
    `allow-llm-chat-with-status`, `allow-installed-app-invoke`) with every `core:*` entry inside the
    3-entry `core:event` allowlist (the pre-widening "EXACTLY ONE permission and NO `core:*`" is
    superseded); the guard's pinned set names exactly one capability file/identifier; `INSTALLED_APP_CSP`
    byte-identical to base; and the two pure predicates `audit_capability_set` (ST-8,
    `runtime/capability_guard.rs`) and `audit_installed_csp` (ST-8, `installed_apps/scheme.rs`) return a
    NAMED violation for every mutated fixture.
  - **Control (the row that proves the control REDDENS):** on a FIXTURE compiled into the test binary —
    never a write to the shipped file (G-447) — (i) add a second permission (`core:default`) → the
    predicate names it; (ii) change `windows` to a `*` pattern → the predicate names it; (iii) add a
    `core:*` grant → the predicate names it; (iv) make a one-character edit to a CSP directive → the
    byte comparison reddens and names the difference. A guard merely GREEN on the shipped tree is not
    evidence, and a predicate that answers "no violations" unconditionally is caught by its own
    mutation leg — a green without it is *not yet shown to discriminate*.
  - **Edge:** a second capability matching `installed-*` reddens; any `core:*` reddens. The instrument
    PARSES the JSON (never a token grep — the file legitimately names the installed namespace, G-430).
    Read base: `88582c9`.

- [ ] **F-44 (REQ-7, seam + typed refusal).** A snapshot-without-screenshot turn at the composition seam.
  - **Expected:** the pair's screenshot member stays REQUIRED; the composition returns a typed unavailable
    result; no turn carrying an empty image is dispatched.
  - **Control:** relax the member to optional → the refusal disappears.
  - **Edge:** whitespace-only base64 = ABSENT; a region turn whose crop yields nothing is REFUSED, not
    captured whole; the copy must not reuse the description vocabulary or the install-refusal codes.

- [ ] **F-45 (REQ-7, LIVE, window-bounded).** A screenshot-without-snapshot WHOLE-APP turn inside the window.
  - **Expected:** dispatched with `structuredLegSource="outline-projection"` **and** `regionScope="app"`
    (i.e. it is a WHOLE-APP turn whose snapshot read failed, not a region turn) **and**
    `fellBackForAppId` naming the app — the facts together are the degraded marker. Outside the window the
    same input takes the F-34 typed-refusal path.
  - **Control:** drop the marker → the turn reads as an ordinary snapshot-path turn with an outline leg and
    the degradation is hidden.
  - **Edge:** a REGION turn reading `outline-projection` is NOT this row's subject (its
    `fellBackForAppId` is `""`); a degraded turn keeps its own `screenshotDigest`; the marker is not
    inferable from the screenshot.

- [ ] **F-46 (REQ-7 preservation, STATIC pin).** The pair type and its importers.
  - **Expected:** the screenshot member keeps its name/type and stays non-optional; the structured member
    is the snapshot; the fitter still charges the screenshot before the structured leg.
  - **Control:** rename the screenshot member in a fixture → the type check FAILS at EVERY importer, and
    that error list is the population.
  - **Edge:** an `outline` member surviving BESIDE the snapshot member is an accumulation finding; a second
    fitter is a finding.

- [ ] **F-47 (REQ-3/REQ-6, STRUCTURAL census — NOT a reachability control).** Census the PRODUCT call
      sites of `gatherHostingSnapshots(` under `apps/`, with the definition and `__tests__/` EXCLUDED,
      and split product vs test.
  - **Expected:** at least ONE product-site caller (the plan names ST-7's `PRODUCTION_BOUND_READER` in
    `companionBinding.ts`) with the EXACT site quoted and both counts printed; the census's `--self-check`
    half runs the SAME predicate over a pre-fix fixture entry list and reads 0. Base `88582c9` = product
    0 (only `conformance.test.ts:378,396`), so the row cannot pass unchanged.
  - **Control:** the pre-fix fixture entry list (product 0) and the base `88582c9` product count of 0; a
    test-only caller leaves it at 0.
  - **Edge:** a caller behind a permanently-off flag is not a production caller; a caller that gathers and
    DISCARDS the result is a finding. **A green census proves a product-code REFERENCE exists; it does
    NOT prove a user can reach the bound read — the live initiator is #3293. Do not read this row's
    green as proof the feature is usable.** **Honest limit (G-520/G-538):** the binding producer is
    #3293, so this row is a STATIC census + pre-fix control and is NOT a live user-action row; no live
    cross-webview gather drive is claimed here (F-32 is the installed read's live initiator receipt).
    Instrument: ST-7's `apps/ui/src/shared/app-agent/__tests__/hostingInitiator.test.ts` (a `node:fs`
    source census; precedent `windowIdentity.test.ts:161`).

- [ ] **F-48 (exempt / unknown surfaces, LIVE).** One turn each on `terminal`, the launcher, Doom.
  - **Expected:** **`terminal` ANSWERS** — `structuredLegSource="snapshot"`, `snapshotComponentCount=0`,
    `fellBackForAppId=""`. It is registered, showable and description-bearing, and an EMPTY component list
    is a REAL reading (`app-agent/index.ts:117-118`). The launcher and Doom are not registry entries and
    refuse one step earlier via the typed `noDescription` → `unknownApp`; that is their PRE-CHANGE reading
    too. NONE of the three may read a non-empty `fellBackForAppId`.
  - **Control:** treat `agentComponents() === []` as `null` → `terminal` flips to the refusal branch and the
    row reddens by name; force the fallback branch for it → the marker appears and F-39's count rises.

- [ ] **F-49 (NFR bound, LIVE over the dense ladder + STATIC pin).** Every `qa3244-dense-*` rung.
  - **Expected:** the bound is a NAMED constant read from source (the decided shape: 120 components /
    8192-byte message budget) and sits INSIDE `BEACON_MAX_BYTES` (16 KiB); each turn's `snapshotBytes` ≤
    it; an over-cap leg reads `snapshotTruncated=true` (or `[]` + `truncated:true`), never a silently
    shortened list.
  - **Control:** raise the declared bound above `BEACON_MAX_BYTES` → the pin reddens while the live leg
    stays green.
  - **Edge:** exactly at the bound passes; a zero-component app is not an over-cap case; ONE authority for
    the bound — a second copy in Rust is a drift finding (G-466).

- [ ] **F-50 (honest metric, STATIC — the claim the spec may make, and the one it may NOT).** Read the
      round's `## Tests Runs` receipt narrative and the spec's own row set against the retained
      projector.
  - **Expected:** the receipt states the **duplicate read path** reduction — two read transports for one
    question (the outline pair + the agent snapshot pair) → one (the agent snapshot pair) — AND names
    the shared projector as RETAINED (consumed at `agent_seam.js:139`; `AgentComponent` carries no
    geometry). No row, receipt or doc in this round claims **"three carriers → one"**.
  - **Control:** a receipt or row claiming the un-met three-to-one headline reddens this row BY NAME;
    the claim is a FAIL, never a PASS. (The pre-change tree satisfies the same reading — this row is
    about the CLAIM, and its control is the false claim itself.)
  - **Edge:** "the projector is retained" must be stated, not merely implied by silence; a metric stated
    as "one read path" without naming what was reduced is too vague to be a claim and reads as a FAIL.

- [ ] **F-51 (ARCHITECTURE hook list, STATIC — the copy-contract doc claim).** Read
      `docs/ARCHITECTURE.md`'s bootstrap-hook list after ST-6's re-cut.
  - **Expected:** the list names the shipped agent reporter (`window.__FREDO_REPORT_AGENT__` /
    `report_agent_statement`) and no longer presents the retired `__FREDO_REPORT_OUTLINE__` /
    `report_statement` as a live child hook.
  - **Control:** the pre-ST-6 doc (`ARCHITECTURE.md:270` names `__FREDO_REPORT_OUTLINE__`) reddens the
    row; a list that names NEITHER reporter also reddens (the agent reporter must be present).
  - **Edge:** the retired name may survive only inside an explicitly historical sentence; a live-present
    hook-list entry for it is a FAIL. The UI/UX copy contract's `docs/ARCHITECTURE.md` rows bind here.
  - **Data:** ST-6's `docs/ARCHITECTURE.md` edit.

> **Recorded omission (perceptual a11y) — the omission is REAL, and the record says why.** The
> `## UI/UX Expert` section for #3290 landed `N/A` + `**N/A reason:**` + `**Motion/chrome:** none |
> reason: …` (the swap replaces a VALUE consumed by the prompt and the span, and paints nothing), so
> `A11Y-FOCUS` / `A11Y-REDUCED-MOTION` / `A11Y-TARGET-SIZE` are NOT carried here or in the plan table;
> carrying them would judge a rendered surface this change does not touch. The row definitions are
> single-sourced in the playbook (AC4) and are not restated. **Conditional re-open, wired to F-48:** if an
> exempt-surface REFUSAL ships (a new reply sentence for a `terminal` turn that answers today), the `N/A`
> is void, the plan owes all three rows plus a copy contract, and F-48 would be the row that reddened
> first — which is why that row asserts an ANSWER, not a refusal.

> The `## UI/UX Expert` section declares `**Motion/chrome:** none` (the deliverable is a non-visual
> seam + identity module + conformance check — nothing is seen or interacted with by a user), so the
> single-sourced `A11Y-FOCUS` / `A11Y-REDUCED-MOTION` / `A11Y-TARGET-SIZE` rows are **not required**
> and are **not carried**. This omission is recorded, not an unseen gap.
