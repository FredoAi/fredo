# Mission Monitor — Regression Baseline (Spec #2791 — Ghost sessions)

> The "must not change" baseline for this spec + links to overlapping prior suites. Run on every testing phase that touches the mission-monitor surface.

## Must NOT change (regression invariants)

- [x] R-1 (G-074, PASS 2026-09-02 #2791): A session whose telemetry spans have NOT yet landed (zero nodes + zero landed spans) still renders the transient empty state — selecting it must NOT show the ghost explanatory state and must NOT be a silent blank.
- [x] R-2 (PASS 2026-09-02 #2791): A normal session (landed rows + rendered nodes) still renders its graph with the pre-fix node layout/colors/edges. No layout/color/edge change.
- [x] R-3 (PASS 2026-09-02 #2791): Telemetry ingestion, storage, and tool-outcome classification are unchanged. No v1 hydration / fallback extraction reintroduced; the RTDB row path (`useEventRows`) is the only row source.
- [x] R-4 (PASS 2026-09-02 #2791, #523 compositing semantics): row-level compositing (not event-level rewrite) is respected — the relationship registry's first-wins stamp persists, a re-key never removes rows (only retention eviction emits `kind: remove`), and child-session rows composite under the parent key carrying `parentSessionId` + `compositedChildSessionId`.
- [x] R-5 (PASS 2026-09-02 #2791): No new re-render loops — epoch-based recomputation; no `Maximum update depth exceeded` with `.length`/object-ref effect deps.
- [x] R-6 (PASS 2026-09-02 #2791): Subagent `build`/`plan` internal tool-execution sessions are still excluded from the graph; user-requested @-subagent dispatches still produce SubagentNodes when the parent anchor resolves; subagent chat rows excluded from the graph (isSubagentChatRow) while the parent session still lists.

## Overlapping prior-feature suites

- Priority prior mission-monitor regression legs (chat node rendering, embedded `── TOOLS (N) ──` section, subagent nodes, session list derivation) — inherited and extended by this spec.
- This spec's functional suite: `.opencode/tests/mission-monitor/functional.md` F-1..N and N-1..N-3.

---

# Mission Monitor — Regression Baseline (Spec #2792 — Tool-failure reason in detail view)

> The "must not change" baseline for this spec + links to overlapping prior suites. Run on every testing phase that touches the mission-monitor surface.

## Must NOT change (regression invariants) — Spec #2792

- [ ] R-7 (PASS gate): Tool-outcome classification (`getToolCallOutcome`, graph.ts:123-128) is unchanged — a failed call is still `error` when `call.error` is a non-empty string OR `success === false`; a success/`in-progress` call is never re-classified to `error` merely because a reason row now renders. No change to tool-outcome classification.
- [ ] R-8 (PASS gate): Graph-node colors/edges, chat-node/subagent-node layout, and session-list/graph derivation are unchanged — adding a reason row to the scoped tool-call detail view must NOT alter the graph canvas, node set, or edges.
- [ ] R-9 (PASS gate): Upstream error capture is unchanged — `tool.error` → `ToolUseRow.toolError` remains the single source (EventSubscription.ts:103, classifier); no change to ingest/classification/storage.
- [ ] R-10 (PASS gate): A succeeded tool call still shows NO error/reason row (no regression to the success case — REQ-4).
- [ ] R-11 (PASS gate): Contract-trust preserved — the detail view consumes the projected `ToolCallSummary.error` single path (rowDerivation.ts:276); NO `??` fallback chains / multi-path lookups / output-derived reason (REQ-5).
- [ ] R-12 (PASS gate): No new re-render loop — epoch-based recomputation; no `Maximum update depth exceeded` with `.length`/object-ref `useEffect` deps (NFR-2).
- [ ] R-13 (PASS gate): Subagent `build`/`plan` internal tool-execution sessions remain excluded from the graph; user-requested @-subagent dispatches still produce SubagentNodes when the parent anchor resolves (from Spec #509/#523 — unchanged by #2792).

## Overlapping prior-feature suites

- Priority prior mission-monitor regression legs (chat node rendering, embedded `── TOOLS (N) ──` section, subagent nodes, tool-call accordion/detail views from Spec #2739/#2743/#2764, session list derivation) — inherited and extended by this spec.
- This spec's functional suite: `.opencode/tests/mission-monitor/functional.md` F-7..F-11 and N-4..N-5.

---

# Mission Monitor — Regression Baseline (Spec #2795 — Ghost sessions follow-up)

> The "must not change" baseline for this spec + links to overlapping prior suites. Run on every testing phase that touches the mission-monitor surface.

## Must NOT change (regression invariants) — Spec #2795

- [ ] R-14 (AC-1, INVERTED from #2791): The #2791 explanatory ghost state is REMOVED — "No graph content for this session" is NEVER rendered, and no empty-graph placeholder replaces it. (Supersedes + inverts the #2791 positive R-1/F-2/F-3/F-4/E-2 which asserted the explanatory state.)
- [ ] R-15 (AC-2/AC-3, shared truth): A normal session (landed rows + rendered nodes) still renders its graph with the pre-fix node layout/colors/edges; session-list qualification and graph-node emission share ONE rule — no listed session renders zero nodes once its rows have landed, and no unlisted-but-landed session renders ≥1 node.
- [ ] R-16 (AC-3): Telemetry ingestion, storage, and tool-outcome classification are unchanged; the RTDB row path (`useEventRows`) is the only row source; no v1 hydration / fallback extraction reintroduced.
- [ ] R-17 (AC-4, transient + no-hidden): A just-started session whose rows are still landing still appears and resolves to content (legitimate transient preserved, G-074); a session rendering ≥1 node is NEVER dropped; only a user-deleted session is not listed (anti-resurrection, REQ-3).
- [ ] R-18 (#523 compositing): row-level compositing is respected — the relationship registry's first-wins stamp persists, a re-key never removes rows (only retention eviction emits `kind: remove`), and child-session rows composite under the parent key carrying `parentSessionId` + `compositedChildSessionId`.
- [ ] R-19 (Spec #509): subagent `build`/`plan` internal tool-execution sessions are still excluded from the graph AND from the sidebar; user-requested @-subagent dispatches still produce SubagentNodes when the parent anchor resolves.
- [ ] R-20 (NFR-2): No new re-render loops — epoch-based recomputation; no `Maximum update depth exceeded` with `.length`/object-ref `useEffect`/`useMemo` deps.

## Overlapping prior-feature suites (Spec #2795)

- #2791 ghost-explanatory-state legs (F-2/F-3/F-4, R-1, E-2) are INVERTED — run the AC-1 negative (no explanatory message, ghost not listed) for #2795.
- This spec's functional suite: `.opencode/tests/mission-monitor/functional.md` F-12..F-16 and N-6..N-9.

---

# Mission Monitor — Regression Baseline (Spec #2835 — RTDB row-pipeline performance regression)

> The "must not change" baseline for a perf fix. Run on every testing phase that touches the mission-monitor surface. Perf fixes commonly slip a semantic change under a perf cover — every invariant below is a FAIL if the perf branch changes it.

## Must NOT change (regression invariants) — Spec #2835

- [ ] R-21 (RTDB row-pipeline mappings unchanged): the IngestClassifier maps the SAME OTLP spans / CLI events onto the SAME canonical row upserts — no change to which rows are produced or to any field projection (`rtdb/ingest.rs` / `attrs.rs`). Cross-check `telemetry_spans`/`chat_rows`/`tool_use_rows` count + shape unchanged at the same instant.
- [ ] R-22 (Ingest classification unchanged): the shared extract-rule implementation (`attrs.rs`, NFR-6) is unchanged — no duplicate extraction path introduced between the live classifier and the canonical backfill.
- [ ] R-23 (Contract-trust single-path extraction unchanged): the frontend consumes the projected single-path row fields — no `??` fallback chains / multi-path lookups / output-driven derivation / v1 hydration reintroduced (Spec #568 cleanup not regressed).
- [ ] R-24 (#523 compositing semantics unchanged): row-level compositing (relationship registry first-wins stamp; a re-key NEVER removes rows — only retention eviction emits `kind: remove`; child-session rows composite under the parent carrying `parentSessionId` + `compositedChildSessionId`); no event-level rewrite reintroduced.
- [ ] R-25 (#509 subagent filter unchanged): `build`/`plan` internal tool-execution sessions are still excluded from the graph AND the sidebar; user-requested @-subagent dispatches still produce SubagentNodes when the parent anchor resolves.
- [ ] R-26 (Theming tokens unchanged): the perf fix must not introduce any hardcoded hex/rgba or invalid `var(--token)NN` alpha-append; all colors via semantic tokens → CSS vars → `tint()`/`color-mix()`.
- [ ] R-27 (No cross-feature imports): the fix stays within `apps/ui/src/features/mission-monitor/*`, `apps/ui/src/shared/contexts/StreamContext.tsx`, `apps/ui/src/shared/hooks/useEventRows.ts`, and backend `infrastructure/rtdb/{flush,store,cache,ingest}.rs` + `infrastructure/comm/`; no new cross-feature import introduced.
- [ ] R-28 (Re-render-loop pattern unchanged, Spec #523): no new `.length`/newly-created object-ref `useEffect`/`useMemo` deps; recomputation stays epoch-based; no `Maximum update depth exceeded`.
- [ ] R-29 (Row-store merge semantics unchanged): `insert` spread-merges (init-time fields survive), `update` is seq-guarded with stale-patch drops, `remove` is only ever retention eviction — the perf fix must not bypass these semantics.

## Overlapping prior-feature suites (Spec #2835)

- #2791/#2792/#2795 functional legs (ghost sessions, tool-failure reason, real-sessions-only) — run the unaffected legs; the perf fix must not change graph rendering, list qualification, or tool-detail rendering.
- This spec's functional suite: `.opencode/tests/mission-monitor/functional.md` F-17..F-24 and N-10..N-15.
- The AC-4 window-manager/launcher/theming invariants (R-26) overlap the theming (N-4/N-9), launcher (S-8), and window-manager legs.

---

# Mission Monitor — Regression Baseline (Spec #2893 — row-derivation cost fix)

> The #2893 RD-1..RD-4 fix is **cost-only** (`rowDerivation.ts` WeakMap `rawJson` parse memo + source
> guard, duplicate tool-summary removed, plain code-unit comparator in place of `localeCompare`). The
> derive OUTPUT must be byte-identical; only the parse/sort cost changes. Run on every testing phase
> that touches the mission-monitor derivation.

## Must NOT change (regression invariants) — Spec #2893

- [x] **R-30 (derive output unchanged):** the panel renders the SAME session list, graph nodes and
  edges as before the cost fix — no session/node lost, added, or reordered.
  - **PASS (live, spec/2893 @ cf25127c).** Mission Monitor rendered the same corpus as round 2:
    2 sessions with the same titles (`hey lets create a spec with our PO. [Im…` / `stuck: Get-Process
    -Name fredo -ErrorAc…`), the same **4** react-flow nodes (`agent-ses_…_2/_3/_5`,
    `subagent-ses_…_1`) and **3** edges (`e-chat_2→3`, `e-chat_3→5`, `e-calls_1`), and the same window
    fingerprint (aria-label `Sessions` + header `FSessions`). The in-repo RD-4 pins (one parse per
    row per derive; zero on a second derive; re-parse on in-place `rawJson` change) + the corpus-parity
    and `useMissionMonitor.realCorpus` suites pin the output equivalence.
- [x] **R-31 (parse memo cannot go stale):** `rawPayload` returns a cached parse only when the row
  object AND its `rawJson` source string match; a real mutation (new merged row object) or an in-place
  `rawJson` rewrite re-parses.
  - **PASS (in-repo RD-4 pin (c), positive control).** The developer's positive control (cache GET
    forced off) failed all 3 RD-4 pins (single derive parsed 12 vs expected 7; second derive parsed 12
    vs expected 0; changed-rawJson count 2 vs expected 1), proving the pins detect a reintroduced
    per-call parse. All callers read the returned object (never mutate) — verified in the diff.
- [x] **R-32 (no unbounded new structure):** the parse cache is a `WeakMap` keyed by the row object
  (already retained by the row store) — no new unbounded structure, no retention change.
  - **PASS (static).** Module-scoped `WeakMap<object, { source, parsed }>` in `rowDerivation.ts`; no
    array/map growth keyed by anything but row identity.

## Overlapping prior-feature suites (Spec #2893)

- #2835 F-17..F-24 / N-10..N-15 (first-render latency, sustained-run, long-task) — the cost fix is a
  direct improvement to the F-17/F-23 long-task signal; the remaining #2835 legs are unaffected.
- This spec's functional suite: `.opencode/tests/launcher/functional.md` F-89 (Q-15 window-present
  latency, re-measured PASS) + `companion` F-99..F-105.

---

# Mission Monitor — Regression Baseline (Spec #2896 — feature-owned realtime data layer)

> The Mission Monitor migration to the feature-owned realtime data layer must preserve every Mission Monitor behavior below. Mission Monitor is the first consumer — a data-layer bug surfaces as a Mission Monitor regression. Run on every testing phase that touches the mission-monitor surface.

## Must NOT change (regression invariants) — Spec #2896

- [ ] R-33 (no visual/layout/graph redesign — explicit scope exclusion): the session list, graph canvas, nodes, edges, colors and layout are unchanged; the layer swap must not alter what the panel renders. Compare node/edge sets + titles against a pre-migration capture (same corpus).
- [ ] R-34 (ingest/classification unchanged): the IngestClassifier's rows and the canonical extract rules (`rtdb/ingest.rs` / `attrs.rs`, NFR-6) are unchanged — the layer sits ON TOP of the row pipeline, it does not re-classify; cross-check `telemetry_spans`/row counts + shape at the same instant.
- [ ] R-35 (row-store merge semantics): `insert` spread-merges (init-time fields survive), `update` is seq-guarded with stale-patch drops, `remove` only from retention eviction (`StreamContext.tsx`); the layer must not bypass or replace these semantics.
- [ ] R-36 (#523 compositing + #509 subagent filter): the relationship registry's first-wins stamp persists, a re-key never removes rows, child rows composite under the parent carrying `parentSessionId`/`compositedChildSessionId`; `build`/`plan` internal tool-execution sessions stay excluded from list + graph; user-requested @-subagent dispatches still render SubagentNodes.
- [ ] R-37 (session-list liveness + no resurrection): new sessions appear and existing session details update without reopening; a user-deleted session stays absent across restart (deletion tombstones intact); a just-started session still appears and resolves after rows land (legitimate transient, G-074).
- [ ] R-38 (tool-failure detail + ghost follow-up preserved): the #2792 tool-failure Reason row and the #2795 no-explanatory-message/no-ghost rules are unchanged by the migration.
- [ ] R-39 (contract-trust): no `??` fallback chains / multi-path extraction / v1 hydration reintroduced (#568 cleanup not regressed); the layer's read/watch is the only new data path.
- [ ] R-40 (no cross-feature imports / theming): no cross-feature import introduced; no hardcoded hex/rgba; no invalid `var(--token)NN` (use `tint()`/`color-mix()`).
- [ ] R-41 (no re-render loops, #523): epoch-based recomputation; no `.length`/newly-created object-ref `useEffect`/`useMemo` deps; no `Maximum update depth exceeded` after watch start/stop or session switch.
- [ ] R-42 (deletion cap/retention intact): the 50-session cap + deletion tombstone behavior in `persistence.ts` is preserved (or its replacement demonstrably equivalent) — no orphaned child rows after prune/delete.
- [ ] R-43 (drawer chrome unchanged — UI/UX binding invariant): `SessionHistoryDrawer` collapse/expand (210/28 px) + hover-expand, rename, search, long-name ellipsis/row-height stability, `SessionTokenBar` and `DetailPanel` are unchanged; live inserts must not alter drawer width or cause horizontal scroll; `NoSessionSelected` (MissionMonitorPanel.tsx:161) and the existing empty-state copy/visuals are unchanged (only *when* the list first renders and *how precisely* it live-updates may change).
- [ ] R-44 (existing snapshot/name/deletion semantics unchanged): `loadPersistedSessions` ordering + `session_names` merge, atomic `featureStoreUpdate` (never delete+insert), and the deletion tombstones still behave as before the layer migration.

## Overlapping prior-feature suites (Spec #2896)

- `mission-monitor` functional F-1..F-24 / N-1..N-15 — run every unaffected leg; the layer migration must not change graph rendering, list qualification, tool-detail rendering, or first-render latency budgets.
- The new generic-layer suite `.opencode/tests/realtime-data/` — its REQ-1..REQ-5 legs are the layer's own regression asset.
- Perf legs F-17..F-24 / N-10..N-15 (#2835) — re-run the first-render and sustained legs; F-38/F-39 extend them for #2896.
- This spec's functional suite: `functional.md` F-25..F-40 + N-16..N-19.

---

# Mission Monitor — Regression Baseline (Spec #2933 — Copilot CLI capture, provider coexistence)

> The Mission Monitor must render a captured GitHub Copilot CLI session from the canonical rows with **no feature-specific change** — it is the first row-consuming feature the new provider must reach (AC1 success metric). The existing OpenCode rendering must be unchanged. Run on every testing phase that touches mission-monitor or the row pipeline.

## Must NOT change (regression invariants) — Spec #2933

- [x] R-45 (Copilot session renders without feature changes — AC1): a captured Copilot session (`provider = copilot_cli` rows in `chat_rows`/`tool_use_rows`/`agent_session_rows`) is listed and rendered by Mission Monitor (session identity, chat node, tool section) with **zero mission-monitor code changes**. Read via `useEventRows`; capture the DOM + screenshot.
  - **FAIL (round 1, 2026-09-24, `spec/2933 @ 69ce5850`).** Session identity + chat node render (PASS halves): the real Copilot session `3736fe04-c91c-4948-983e-6882af63c5a8` is listed ("`<current_datetime>2026-09-24T09:51:59.4…`") and selected; session token bar shows INPUT 20,425 / OUTPUT 53 / TOTAL 20,478 / TOTAL MESSAGES 2; one chat node `agent-3736fe04-…_3` renders `mai-code-1.1-flash` with RESPONSE `fredo-copilot-2933-sentinel` and INPUT 10,241 / OUTPUT 14. **Missing: the `── TOOLS (N) ──` section and the `── USER ──` prompt (`USER` renders `—`).**
  - **Expected:** for a prompt-plus-tool Copilot exchange, Mission Monitor renders the chat node with the user prompt and the embedded `── TOOLS (N) ──` section (as the OpenCode baseline does for an equivalent exchange).
  - **Actual:** both are absent. Root cause (deterministic, code-cited): real Copilot splits one user turn across TWO `chat` spans — call 1 carries `gen_ai.input.messages` (the user text) + a `tool_call` output (no text → `agent_reply` empty) → `chatRowStatus = complete` + empty reply → `isTransitionalTurn` suppresses its node (`rowDerivation.ts:224-239`); call 2 carries only the tool response + the assistant text → the visible node (id `…_3`) has `userMessage = null`. The tool span lies INSIDE call 1's window but its anchor resolution (`resolveChildAnchor`/`resolveCompanionEmission`, `rowDerivation.ts:316-361`) requires the same-exchange reply to carry the SAME non-empty `userMessage` — call 2 does not → the tool item is not emitted. OpenCode never exhibits this because each of its chat spans re-emits the FULL accumulated `gen_ai.input.messages`, so its reply row carries the user message.
  - **Repro (deterministic, no quota):** `bun .opencode/scripts/inject-otlp-fixture.ts --copilot --fixture .opencode/tmp/2933/copilot-turn-split.fixture.json` (session `e2e-copilotsplit2933`, chat spans `…_2` user-text + tool-call / `…_4` tool-response + assistant-text, `execute_tool view` `…_3` inside `…_2`'s window) → graph renders exactly ONE node `agent-e2e-copilotsplit2933_4` with `USER —`, RESPONSE `fredo-copilot-2933-sentinel`, and no `TOOLS` section. Also reproduces with the real CLI drive (`3736fe04-…`) and with the committed ST-5 fixture (`e2e-copilot2933`).
  - **Rows are all present and correct** (`chat_rows` `…_2`/`…_3`, `tool_use_rows` `…_1` = `view`, `agent_session_rows` `…_4`; all `provider = copilot_cli`) — this is a rendering/linking gap, not a capture gap. That is why `copilot-capture` F-1..F-11 and R-1..R-5 are PASS while this consumer assertion fails.
  - Evidence: task-panel frame https://github.com/user-attachments/assets/e62e732b-4175-4929-a9ec-b91febae5e2b (real session, USER `—`, no TOOLS) and the deterministic repro https://github.com/user-attachments/assets/f1bd00be-eee2-416a-a6e5-73c07e3d3484 ; OpenCode baseline (USER + `── TOOLS (N) ──` present) https://github.com/user-attachments/assets/b122d065-5cdf-4b4f-bdc7-97346c6bb2e5 .
  - **PASS (round 2, 2026-09-24, `spec/2933 @ c96ab4dd` — ST-3R capture-side carry; consumer untouched).** Deterministic replay of the committed split-turn producer (`bun .opencode/scripts/inject-otlp-fixture.ts --copilot --fixture .opencode/scripts/copilot-turn-split.fixture.json`, session `e2e-copilotsplit2933`): Mission Monitor lists the session ("Read hello.txt and reply with i…") and the selected graph renders the single continuation node `agent-e2e-copilotsplit2933_4` (`gpt-4o`) with **`── USER ──` = "Read hello.txt and reply with its exact contents."** AND **`── TOOLS (1) ──`** (item `view`, outcome dot, `10ms`), plus `── RESPONSE ──` = `fredo-copilot-2933-sentinel` and TOKEN USAGE INPUT 10,241 / OUTPUT 14 / TOTAL 10,255. Session token bar INPUT 20,425 / OUTPUT 53 / TOTAL 20,478 / TOTAL MESSAGES 2. Both round-1 symptoms (`USER —`, missing `TOOLS`) are resolved. Rows agree: `chat_rows …_2` and `…_4` both carry the prompt, `…_4` the sentinel reply; `tool_use_rows …_3` `view` success; all `provider = copilot_cli`. Live delivery of the continuation (`fredo-stream-event` insert for `…_4`) patch = `{agentReply: "fredo-copilot-2933-sentinel", provider: "copilot_cli", promptTokens: 10241, userMessage: "Read hello.txt and reply with its exact contents."}`, terminal envelope `replayCompleteQueryId` == the registered queryId. No `apps/ui/` file in the spec diff (`git diff --stat origin/main HEAD`) — zero mission-monitor code changes. Frame: [Copilot split-turn chat node — USER prompt + `── TOOLS (1) ──`](https://github.com/user-attachments/assets/78c063ed-999e-41b8-a1a7-55c6da837ee7) ; OpenCode baseline unchanged: [OpenCode agent node — USER + THINKING + `── TOOLS (7) ──`](https://github.com/user-attachments/assets/505d9de3-920a-4660-b968-9a2b5b5bac8a) .
- [x] R-46 (OpenCode rendering unchanged — AC5): existing OpenCode sessions render the same session list, graph nodes, edges, colors and layout as the pre-spec baseline (same corpus). Adding a second provider must not alter node/edge derivation.
  - **PASS (2026-09-24, live).** No `apps/ui/` file is touched by the spec diff (`git diff --stat origin/main HEAD`). The same corpus rendered unchanged: the OpenCode session `ses_f358e9c58ffeCnb7iL44S7rR1s` showed its usual node sets, incl. `agent-…_13` with `USER` + `THINKING` + `── TOOLS (11) ──` + RESPONSE and the SubagentNodes' `INSTRUCTION`/`── TOOLS (38) ──`/`── TOOLS (72) ──` sections (DOM text) — identical to the baseline captured this run.
- [x] R-47 (no provider cross-contamination in derivation): a Copilot session and an OpenCode session in one store are never merged into one list entry / graph; no row's `provider` flips; provider-scoped filtering (if added to the panel) never hides OpenCode rows for an unfiltered view.
  - **PASS.** Live provider census (one store): `open_code` 1742/2297/51, `copilot_cli` 13/7/7, `unknown` 70/239/6 — no flip; the Copilot sessions (`e2e-copilot*`, `3736fe04-…`, `76cc4361-…`) and the OpenCode sessions were listed as separate entries; no provider filter exists in the panel (none added).
- [x] R-48 (contract-trust + no re-render loop): the panel consumes projected row fields directly (no `??` fallback / multi-path extraction added for Copilot, #568); no new `.length`/object-ref `useEffect`/`useMemo` deps; no `Maximum update depth exceeded` after a Copilot session's rows land.
  - **PASS.** No panel code changed; console clean after Copilot rows landed and after subscription start/stop (N-5/S-2).
- [x] R-49 (#523/#509 compositing unchanged): row-level compositing (first-wins stamp, re-key never removes rows, child rows composite under the parent carrying `parentSessionId`/`compositedChildSessionId`) and the `build`/`plan` internal-session exclusion are unchanged by Copilot capture.
  - **PASS.** No change to the relationship registry / compositing path (diff touches only the provider-scoped `invoke_agent` promotion + `copilot_cli` token guards); the OpenCode subagent/compositing rendering in the same corpus is unchanged (R-46 evidence).

## Overlapping prior-feature suites (Spec #2933)

- This spec's capture suite: `.opencode/tests/copilot-capture/` (functional F-1..F-11 + N-1..N-7, regression CR-1..CR-11, smoke S-1..S-12).
- `rtdb-provider-attribution` R-1..R-9 — provider vocabulary/resolution the Copilot rows use.
- Unaffected mission-monitor legs above run as-is (graph/list/tool-detail/latency invariants).

---

# Mission Monitor — Regression Baseline (Spec #2945 — every supported agent CLI in one view, each labeled with its CLI)

> Adding a second CLI's sessions to the list and a per-session CLI label must NOT change any existing OpenCode rendering or any mission-monitor behavior. Every invariant below is a FAIL if the spec branch changes it. Run on every testing phase that touches mission-monitor or the row pipeline.

## Must NOT change (regression invariants) — Spec #2945

- [x] R-50 (AC-4, **PASS 2026-09-25 #2945 round 1**): the live OpenCode session rendered its usual list entry + graph node (`build · deepseek-v4.1-flash`, `── USER ──`, `── TOOLS (1) ──` bash 281ms, `── RESPONSE ──` = `finished`, TOKEN USAGE INPUT 0 / CACHE 24,704 / OUTPUT 2 / TOTAL 24,706, "$0.0001") and the session token bar (INPUT 24,690 / CACHE 28,288 / OUTPUT 2 / TOTAL 53,242). Same sections/labels/token rows as the pre-spec OpenCode baseline. Frame: [OpenCode unchanged](https://github.com/user-attachments/assets/eaeaf957-2d64-494a-9480-bb8b5c5805d9).
- [x] R-51 (AC-4, **PASS 2026-09-25 #2945 round 1**): renamed the live OpenCode session to `OC-2945-LIVE-RENAME` (real keyboard flow); the row re-rendered the new name with its `◈OpenCode` chip intact and `aria-label="OC-2945-LIVE-RENAME"` (row name semantics unchanged, #2748). Deleted the contaminated Copilot duplicate session via the row delete control → row removed AND durable tombstone `feature_data_tombstones` `sessions|["e2e-copilotsplit2945"]`; declared table 4→3 rows; the remaining Copilot session's name unchanged.
- [x] R-52 (no session merge/cross-contamination, **PASS 2026-09-25 #2945 round 1**): the one store listed OpenCode + Copilot + unknown sessions as 4 distinct rows (no merge); `chat_rows` provider census showed no flip (`open_code`/`copilot_cli`/`unknown` remained per-session); no provider filter exists in the panel.
- [x] R-53 (provider attribution contract unchanged, **PASS 2026-09-25 #2945 round 1**): `resolve_provider_token` (`rtdb/attrs.rs`) is untouched; live `chat_rows.provider` values `open_code`/`copilot_cli`/`unknown` matched `service.name` (`fredo-opencode-plugin` / `copilot-cli` / absent). The label reads the row's `provider`, never `telemetry_spans.provider` (no UI span query). New `session_rollup.rs` unit tests pin the copy-only pick.
- [x] R-54 (contract-trust, **PASS 2026-09-25 #2945 round 1**): the UI reads the projected typed `provider` directly (`rollupRowToSession`: `asString(row.provider) ?? null`); no `??` fallback chain / multi-path lookup / text filtering / v1 hydration reintroduced. The single legitimate fallback is the closed `Unknown CLI` mapping in `lib/cliLabel.ts` (REQ-3), which uses `hasOwnProperty` (no prototype leak).
- [x] R-55 (list qualification unchanged, **PASS 2026-09-25 #2945 round 1**): `sessionRollupQualifies` (`useSessionHistory.ts:46-54`) matches the backend `qualifies` (`session_rollup.rs:356-359`); every listed session rendered ≥1 node at the same instant; the live plain-shell session (0 canonical rows) was not listed (F-51). No predicate change in the diff.
- [x] R-56 (ingest/classification + row-store semantics unchanged, **PASS 2026-09-25 #2945 round 1**): the spec diff touches only `feature_data/session_rollup.rs` (Rust) + UI label files; `cargo test --locked` 950 lib + integration suites green (ingest/merge/flush/backfill/copilot-capture all green); live `telemetry_spans`/row shapes matched the fixtures (no reclassification).
- [x] R-57 (#523 compositing + #509 subagent filter unchanged, **PASS 2026-09-25 #2945 round 1**): no change to `rtdb/ingest.rs`; `copilot_capture_tests` (incl. `internal_build_plan_agents_are_excluded_from_relationships`) + `relationship_registration_copies_child_rows_under_the_parent_key` green; the `build`/`plan` internal sessions stayed excluded (no spurious nodes observed).
- [x] R-58 (no re-render loop, #523, **PASS 2026-09-25 #2945 round 1**): console clean after select/switch/rename/delete/theme (only pre-existing `motion()` WARN + auto-fit DEBUG + the tester's synthetic-open probe WARN); `useSessionHistory` derives on `epoch` + the stable map, no `.length`/newly-created-object deps.
- [x] R-59 (theming + no cross-feature imports, **PASS 2026-09-25 #2945 round 1**): `CliLabel.tsx` uses `var(--text-primary)`/`var(--accent-primary)`/`var(--accent-secondary)`/`var(--border-color)`/`var(--card-hover-bg)`/`var(--status-warning)` + `tint()` (`color-mix`) only — computed inline style carries no hex/rgba and no `var(--x)NN`. New files live in `features/mission-monitor/`; no cross-feature import added.
- [x] R-60 (list first-paint/latency unchanged, **PASS 2026-09-25 #2945 round 1**): Δ mount→first row 28.2–35.0 ms (median ≈29.8 ms) — well inside #2896 A-14 (≤250 ms absolute; ≤200 ms floor-bound); the label is a projected row field read on the existing first round-trip (N-24). No new round-trip or scan.

## Overlapping prior-feature suites (Spec #2945)

- This spec's functional suite: `.opencode/tests/mission-monitor/functional.md` F-46..F-53 and N-23..N-26.
- `.opencode/tests/copilot-capture/` — the capture-side suite that produces the Copilot rows this spec consumes (incl. the split-turn producer); run its regression legs unchanged.
- `.opencode/tests/rtdb-provider-attribution/` — the `provider` column + `resolve_provider_token` the CLI label depends on; run R-1..R-9 unchanged.
- `mission-monitor` R-45..R-49 (#2933 Copilot provider coexistence) — run as the direct precedence for this spec's AC-1/AC-2/AC-4.
- `mission-monitor` R-33..R-44 (#2896 feature-owned realtime data layer) — run the unaffected legs; the label must not regress first-paint/list behavior.

---

# Mission Monitor — Regression Baseline (Slice 3, #2976 — RtdbStore + SpanStore on the shared PostgreSQL pool)

> The store swap occurs BEHIND an unchanged row contract — Mission Monitor must render exactly as it did
> before, from rows now served by PostgreSQL. Every invariant below is a FAIL if the spec branch changes
> it. Run on every testing phase that touches mission-monitor, the row pipeline, or the store layer.

## Must NOT change (regression invariants) — Slice 3 (#2976)

- [ ] **R-61 (CRITICAL PRESERVATION CONTRACT — RTDB row-pipeline semantics unchanged):** the ~30 ms
  write-behind queue + bounded LRU cache (cache cap 10,000 / queue 4,096 / non-blocking `try_send` /
  60-min prune), the merge/seq semantics (`insert` spread-merge, `update` seq-guarded stale-patch drop,
  `remove` only retention eviction, durable seq `COALESCE(MAX(seq),0)`), the `telemetry_spans`
  read-only stance, and `EventBus.emit_row_delivery_batch` as the ONLY emission path are all unchanged;
  rows cross IPC only as `RowDeliveryBatch` on `"fredo-stream-event"`; `useEventRows(eventType, args,
  options)` is unchanged. Cross-check `rtdb/cache.rs:47-54` constants + the wire types.
  **Edge / FAIL:** any changed constant, a blocking enqueue, a re-key/update emitting remove, a direct
  `app_handle.emit()`, a new event type/payload field.

- [ ] **R-62 (dual-provider rendering on the migrated store — mandate, F-54):** after the store swap,
  Mission Monitor still lists live agent sessions and renders chat / tools / tokens / graph for an
  OpenCode session AND a Copilot session at one instant, from rows served by PostgreSQL — identical
  structural detail to the pre-migration baseline; zero mission-monitor code change required. Cross-check
  `telemetry_spans` + the migrated `*_rows` tables at the same instant.
  **Edge / FAIL:** a blank/partial panel while rows exist; only one provider rendering; a stale SQLite
  fallback serving the rows.

- [ ] **R-63 (ingest/classification + NFR-6 unchanged):** the IngestClassifier's rows and the shared
  `rtdb/attrs.rs` extract implementation (live classifier + canonical backfill) are unchanged by the
  store swap — no reclassification, no second extraction path; provider semantic-convention keys
  (`gen_ai.*`) unchanged.
  **Edge / FAIL:** a duplicated extraction path; a row shape/field change; a provider token flip.

- [ ] **R-64 (contract-trust + no new fallback):** the panel consumes the projected single-path row
  fields — no `??` fallback chains / multi-path lookups / v1 hydration reintroduced (#568 cleanup not
  regressed). The store swap adds no frontend extraction path.
  **Edge / FAIL:** a defensive fallback added while chasing a store migration symptom.

- [ ] **R-65 (no re-render loop, #523):** epoch-based recomputation preserved; no `.length` /
  newly-created object-ref `useEffect`/`useMemo` deps; no `Maximum update depth exceeded` after the
  migrated store starts serving.

## Overlapping prior-feature suites (Slice 3, #2976)

- `.opencode/tests/postgres-stores/` — this slice's own suite (functional F-21..F-39, regression
  R-19..R-27, smoke S-9..S-12); inherits the slice-2 pool/seam suite.
- `.opencode/tests/postgres-lifecycle/` — the supervisor the pool builds on; run its regression legs.
- `mission-monitor` F-46..F-53 / N-23..N-26 (#2945 multi-CLI) — run the unaffected legs; the migrated
  store must not change the multi-CLI list/label behavior.
- `.opencode/tests/copilot-capture/` — the Copilot split-turn producer F-54 consumes; run its
  regression legs.
- `.opencode/tests/realtime-data/` — the feature-owned realtime data layer over the row store.
- This spec's functional suite: `functional.md` F-54 + N-27.

---

# Mission Monitor — Regression Baseline (Spec #3464 — live `subagent` dispatch tool + full regression pass)

> The dispatch-tool predicate change must restore the SubagentNode surface for the live `subagent` tool while leaving every existing Mission Monitor behaviour (especially legacy `task`) byte-identical. Run on every testing phase that touches mission-monitor, the row pipeline, or the telemetry-domain classifier/rollup.

## Must NOT change (regression invariants) — Spec #3464

- [ ] **R-66 (legacy `task` compatibility is binding):** every legacy `task`-shaped fixture and test stays byte-identical and green — UI `useMissionMonitor.test.ts`/`buildGraph.test.ts`/`rowDerivation.test.ts`/`sessionMeta.test.ts`, plugin `handlers/tool.test.ts:420-480` + `handlers/session.test.ts:822-870`, rollup inline tests (`session_rollup.rs:733-764`), classifier instruction capture for `tool.task`; a legacy `task` dispatch still produces the same SubagentNode payload, embedded tool list and totals.
  - **FAIL edge:** the accepted set drops `"task"`, or a legacy fixture is edited to make a test pass, or a legacy `task` dispatch stops rendering a SubagentNode.
- [ ] **R-67 (no Mission Monitor redesign):** no node-shape/layout/color/edge/interaction change beyond the restored SubagentNodes for `subagent` dispatches; `SubagentNodePayload` (`graph.ts:234-292`) and `ToolCallSummary` (`graph.ts:299-336`) unchanged; `INTERNAL_TOOL_EXECUTION_AGENTS = ['build','plan']` unchanged.
  - **FAIL edge:** a styling/layout/new-node-type change slipped into the predicate edit; a payload key renamed.
- [ ] **R-68 (emission contract unchanged):** span names (`fredo.tool.<tool>`), event names, metric names, every `gen_ai.*` key and the `child_*` flat attribute keys (`telemetry-constants.ts:73-82`) are unchanged; NO new `gen_ai.*` key introduced; `gen_ai.*` attributes match the OTel GenAI semantic conventions registry under their current names.
  - **FAIL edge:** a renamed/added span attribute or event key; a legacy `fredo.tool.task`-only statement in docs left uncut (the plan re-cuts `docs/telemetry-reference.md:80-81` and `docs/ARCHITECTURE.md:1269-1273`).
- [ ] **R-69 (relationship/compositing/internal-agent exclusion unchanged, #523/#509):** relationship registration + child→parent compositing (first-wins `compositedChildSessionId` stamp; a re-key never removes rows; child rows copied under the parent) and the `build`/`plan` internal tool-execution agent exclusion in `relationship.rs` are unchanged; instruction INJECTION order in `relationship.rs:220-268` unchanged.
  - **FAIL edge:** a change to the relationship registry or the internal-agent filter under cover of the predicate fix; a `subagent` internal dispatch creating a spurious SubagentNode.
- [ ] **R-70 (contract-trust preserved):** the UI consumes the projected single-path row/payload fields; no `??` fallback-chain cleanup and no NEW multi-path extraction introduced beyond the existing `subagent_type ?? agent` name chain and the existing `prompt ?? description ?? task ?? instruction` UI instruction chain (mirrored in the classifier capture); no v1 hydration.
  - **FAIL edge:** a defensive fallback chain added while chasing the `subagent` rename.
- [ ] **R-71 (no re-render-loop regression, #523):** the payload-signature pattern (`useMissionMonitor.ts:363-365,512-527`) and the reference-stable embed reconciliation (`:554-576`) are untouched; the partition uses the predicate on both sides so `callsOfParent` is fully partitioned; no `.length`/newly-created object-ref `useEffect`/`useMemo` deps; console clean (`Maximum update depth exceeded` absent) after select/switch/live patch.
  - **FAIL edge:** a re-render loop introduced by the new dispatch partition; console loop symptom.
- [ ] **R-72 (rollup semantics unchanged):** `qualifies()` formula (`visible_turn_count > 0 || (non_subagent_chat_row_count > 0 && user_dispatch_count > 0)`), `excludeDispatchNames` semantics, the `subagent_type ?? agent` name chain and every other rollup fact are unchanged; existing rollup inline tests stay byte-identical and green (only the tool-name filter moves to the shared predicate).
  - **FAIL edge:** an over-broad predicate counts non-dispatch rows; a change to `qualifies()` or the internal-agent exclusion list.
- [ ] **R-73 (session-list / renderability consistency unchanged, #2795):** session-list qualification and graph-node emission still consume the same rule; no listed session renders zero nodes once its rows have landed; no ghost session appears; `subagent` and `task` dispatch sessions qualify identically (a `subagent`-only dispatch session now qualifies — the fix, not a regression).
  - **FAIL edge:** list qualification and `deriveRenderableSessions` disagree for `subagent` rows; a ghost regresses.
- [ ] **R-74 (every `task`-literal consumer moved to the shared predicate — no layer left behind):** the drive test is the drift test `apps/ui/src/applications/mission-monitor/lib/__tests__/dispatchToolDrift.test.ts` (functional F-63); the regression invariant is that no consumer file retains a literal dispatch comparison and all three layer definitions declare the ordered set `["subagent", "task"]`.
  - **FAIL edge:** a fourth consumer site or a layer definition diverges — the drift test must go red (its mutation control proves non-vacuity).
- [ ] **R-75 (nested / multi-hop ancestor composited-copy completion propagation — the F-57 invariant):** for a nested dispatch (and any multi-hop ancestor chain), every selected-session composited copy of the dispatch row — each existing `tool_use_rows` row carrying the same `correlation_id` at an ancestor `session_id` (the direct parent-keyed copy AND any deeper ancestor copy) — carries the SAME child-completion fields as the child-keyed original row (`childSessionId`, `childAgent`, `childTokens`, `childCost`, `childMessages`, and per-family `childInputTokens` / `childCacheReadTokens` / `childReasoningTokens` / `childOutputTokens`), merged in place while preserving every other key of that copy (`childSessionId`, `tool_call_id`, `gen_ai.*`); and once the nested child closes, the nested SubagentNode's TOKEN USAGE and ESTIMATED COST are non-zero and equal the same-instant child-keyed dispatch row's child fields. Cross-check a live depth-2 drive (root → `subagent` agent `orchestrator` → nested `subagent` agent `software-architect`, "Reply OK") plus the Rust `dispatch_tool_predicate.rs` nested/multi-hop pins (the `(R, C_1)` and `(G, C_1)` copies patched; absent ancestor copies never created; a copy created by a later re-key inherits the already-patched completion fields).
  - **FAIL edge:** the late child-completion patch writes only the child-session-keyed row, leaving any ancestor-keyed composited copy with `childSessionId` only (the round-2 defect → the nested SubagentNode's totals read `0`/`—` while the original row carries them); OR the patch invents a row for an absent ancestor or rewrites/removes sibling keys on a patched copy; OR a multi-hop ancestor copy is skipped; OR re-exporting the child session span re-patches non-idempotently.

## Overlapping prior-feature suites (Spec #3464)

- `mission-monitor` functional F-1..F-55 / N-1..N-28 / regression R-1..R-65 / smoke S-1..S-23 / exploratory E-1..E-50 — run every unaffected leg as part of the AC4 full regression pass; the predicate change must not alter ghost/list/tool-detail/latency behaviour.
- This spec's functional suite: `functional.md` F-56..F-68 + N-29..N-31.
- This spec's smoke quick path: `smoke.md` S-24..S-27; exploratory probes `exploratory.md` E-51..E-56.
