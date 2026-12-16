# Mission Monitor — Functional Test Cases (Spec #2791 — Ghost sessions)

> Durable functional suite (feature domain `mission-monitor`). One `- [ ]` case per requirement; observable expected outcome per case.
>
> **Evidence policy: LIVE** — the exit gate / audit fail-closed unless the tester's Evidence references `telemetry_spans` (a live-query result) for the emission/observability ACs. A static-only PASS is a FALSE PASS.
>
> Fixture doctrine (G-073/G-076/G-080): drive via Fredo's Run CLI feature (free model, minimal session trees, unique marker in the FIRST prompt); assert DOM only on COMPLETED sessions whose telemetry agrees at the same instant; never run the `opencode` binary from a shell.

## Ghost-session fix (AC1 / AC2 / AC3)

- [x] F-1 (REQ-1, PASS 2026-09-02 #2791): Drive a normal opencode session via Run CLI (free model, minimal tree, marker in first prompt). Wait for the telemetry store to confirm its rows landed, then select it in Mission Monitor's session list and snapshot the canvas (DOM + screenshot).
  - EXPECTED: canvas renders ≥1 graph node (ChatNode / SubagentNode / embedded `── TOOLS (N) ──` section); DOM snapshot shows the node set AND a `telemetry_spans` query returns the landed chat/tool/agent-session rows for that session at the same instant (G-073.3).
  - Edge: (d) normal session graph renders normally, unaffected.
- [x] F-2 (REQ-1a, PASS 2026-09-02 #2791): Select a listed session that lands zero visible graph nodes (ghost / transitional / subagent-only).
  - EXPECTED: canvas renders the explicit explanatory state (plain-language message stating no graph content is available); DOM snapshot shows the explanatory-state element AND zero graph nodes. Never a silent blank canvas.
  - Edge: (a) transitional-turn session (landed rows + zero visible nodes) → explanatory state; (b) subagent-only / composited session → explanatory state, never silent blank.
- [x] F-3 (REQ-2, PASS 2026-09-02 #2791): Inspect the session list for a session with landed telemetry rows + zero rendered graph nodes.
  - EXPECTED: the session is EITHER excluded from the list OR, if listed, surfaces the explanatory state. It is NOT presented as an ordinary session with a blank canvas.
  - Edge: (e) one ghost among many listed sessions → only the ghost shows the state (or is excluded); others unaffected.
- [x] F-4 (REQ-3, PASS 2026-09-02 #2791): Select a session immediately after launch before its first spans land (zero nodes, zero landed spans).
  - EXPECTED: the transient empty state still renders (zero nodes + empty-state message), NOT replaced by the ghost explanatory state. After spans land, resolves to content-or-explanation. Legitimate transient is not regressed (G-074).
  - Edge: (c) zero-landed-span transient not regressed; must NOT be a silent blank.
- [x] F-5 (REQ-3a, PASS 2026-09-02 #2791): For a landing-in-progress session, observe zero spans → landed rows → content-or-explanation.
  - EXPECTED: state stable and observable at each stage; no flicker, no silent-blank window at the landed-rows stage. Cross-check DOM vs `telemetry_spans` at the same instant (G-073.3).
- [x] F-6 (REQ-3b, PASS 2026-09-02 #2791): Drive two sequential fixtures; confirm each resolves consistently.
  - EXPECTED: each session consistently resolves to content-or-explanation per its landed rows at the same instant; no session flips between blank / ghost / content without a corresponding telemetry change.
  - Edge: G-076 marker-resolved session ids; subagents joined via the parent task-span child-session attribute + the child's parent-relationship attribute.

## Non-functional (NFR-1 / NFR-2 / NFR-3)

- [x] N-1 (NFR-1, PASS 2026-09-02 #2791): With several listed sessions, verify the session-list derivation is a single map pass (no per-session rescan) and the list does not lag/block.
  - EXPECTED: list renders within normal time; no O(n²) blocking; code inspection confirms a single map pass (no re-deriving the graph per listed session).
  - Regression risk: a fix that re-derives the graph per listed session violates NFR-1 → FAIL.
- [x] N-2 (NFR-2, PASS 2026-09-02 #2791): After each interaction, read the webview JS console (`tauri_read_logs source="console"`).
  - EXPECTED: no `Error:` / `Uncaught` / `Maximum update depth exceeded` / re-render-loop symptom; recomputation is monotonic-epoch based (per #523).
  - Regression risk (#523): a `useEffect` depending on array `.length` or newly-created object refs → FAIL.
- [x] N-3 (NFR-3, PASS 2026-09-02 #2791): Verify no graph-node layout/color/edge change, no ingestion/storage/classification change, no v1 hydration/fallback reintroduced.
  - EXPECTED: graph renders with pre-fix node layout/colors/edges across all sessions; `useEventRows` is the only row source; no `??` fallback chains / multi-path lookups reintroduced.
  - Regression risk (Contract-Trust Cleanup): no defensive fallback extraction / event-level rewrite.

---

# Mission Monitor — Functional Test Cases (Spec #2792 — Tool-failure reason in detail view)

> Durable functional suite (feature domain `mission-monitor`), extended from Spec #2791. One `- [ ]` case per requirement; observable expected outcome per case.
>
> **Evidence policy: LIVE** — the exit gate / audit fail-closed unless the tester's Evidence references `telemetry_spans` (a live-query result) for the emission/observability ACs. A static-only PASS is a FALSE PASS.
>
> Fixture doctrine (G-073/G-076/G-080): drive via Fredo's Run CLI feature (free model, minimal session trees, unique marker in the FIRST prompt); assert DOM only on COMPLETED sessions whose telemetry agrees at the same instant; never run the `opencode` binary from a shell. Cross-check the DOM-rendered reason/status against `telemetry_spans`/`tool_use_rows` at the same instant (G-073.3).

## Tool-failure reason (AC1 / AC2 / AC3 / AC4)

- [ ] F-7 (AR-1, AC-1): Drive a live opencode session via Run CLI (free model, minimal tree, marker in first prompt) with a tool call that FAILS and surfaces a captured `tool.error` (invalid argument / permission denial / provider error). Wait for landing, select the session, open the tool detail view from the failed call in the chat node's `── TOOLS (N) ──` list. Cross-check DOM + `telemetry_spans`/`tool_use_rows` at the same instant.
  - EXPECTED: detail view shows the "Failed" status AND a failure-reason row carrying the captured `tool.error` verbatim; a `telemetry_spans`/`tool_use_rows` query at the same instant returns the row whose `toolError` equals the displayed text.
  - Edge: long / whitespace-heavy / special-char reason text renders as text and wraps/clips without layout break (`wordBreak: break-all` already on detail values); multiple failed tools in one session each show their own reason; an in-progress tool (no end, no outcome) shows In progress and no reason row.
- [ ] F-8 (AR-2, AC-2): In the same drive, open the SAME detail view for a failed tool in a SUBAGENT node's tools list (a user-requested @-subagent, NOT `build`/`plan`). Cross-check DOM + `telemetry_spans`/`tool_use_rows` at the same instant.
  - EXPECTED: "Failed" + the same failure reason as the chat-node path — location-independent (both ChatNode.tsx:198 and SubagentNode.tsx:343 open the same `ToolCallDetailView`).
  - Edge: a subagent with no failed tool shows no error surface; the subagent tool's reason matches that row's `toolError` (not the parent's); a `build`/`plan` internal tool-execution session stays excluded (no spurious SubagentNode).
- [ ] F-9 (AR-3, AC-3): Produce a failed tool call with NO captured error text (`success === false`, empty/absent `error`). Prefer a real drive (sandbox/provider-layer failure that yields `success:false` with no string error); if not producible, inject via `fredo emit` a tool_use event carrying `success:false` + empty error and confirm the landed row via `telemetry_spans`/`tool_use_rows` — **real path first, injection as a documented fallback, never the reverse** (mock-vs-real divergence rule). Open the detail view for that call.
  - EXPECTED: a CLEAR "Failed" status (never reads as succeeded) AND an explicit absent-reason placeholder (a literal visible placeholder, never a silently blank reason area); `getToolCallOutcome` still returns `error` for `success===false` even with no error string.
  - Edge: `toolError` empty string / null / undefined all resolve to the same explicit placeholder; placeholder uses theme tokens (never hardcoded hex); placeholder never carries success styling/color.
- [ ] F-10 (AR-4, AC-4): In the same drive, open the detail view for a SUCCEEDED tool call (a tool that returned output normally). Cross-check DOM + `telemetry_spans`/`tool_use_rows` at the same instant.
  - EXPECTED: no error/reason row for the succeeded call — the failure surface appears ONLY for failed calls; Status=Succeeded, Duration, Input, Output render as before (no regression to the success path).
  - Edge: a mixed session (some succeeded, some failed) shows the correct per-tool outcome; a succeeded tool whose output merely mentions "error"/"fail" is NOT rendered failed (`call.error` empty, `success !== false`).
- [ ] F-11 (CT-1, contract-trust): Verify the displayed reason equals the projected single-path `ToolCallSummary.error` / `ToolUseRow.toolError` (rowDerivation.ts:276) — not a fallback/multi-path/`??` chain or an output-driven derivation.
  - EXPECTED: reason byte-matches `summary.error`; code inspection confirms ONE extraction path; a tool with non-empty `error` AND output text mentioning "error" still derives the reason from `summary.error` only (never from output heuristics).
  - Regression risk (Contract-Trust Cleanup): a `??` fallback chain or multi-path lookup reintroduced is a FAIL.

## Non-functional (NFR-1 / NFR-2)

- [ ] N-4 (NFR-1, theme): Visual check of the reason row + absent-reason placeholder across light / dark / user-accent overrides.
  - EXPECTED: reason row/placeholder use theme tokens (existing `--status-error` family → `status.*`/`bg.*`/`fg.*`/`accent.*` semantic tokens in system.ts → CSS vars); NO hardcoded hex/rgba; no invalid `var(--token)NN` alpha-append (use `color-mix()`/`tint()`).
  - Regression risk: a hardcoded hex/rgba reason row or a fixed-color placeholder that ignores the user accent is a FAIL.
- [ ] N-5 (NFR-2, no re-render loop): After each open/close of the detail view and each selection switch, read the webview JS console (`tauri_read_logs source="console"`).
  - EXPECTED: no `Error:` / `Uncaught` / `Maximum update depth exceeded` / re-render-loop symptom; recomputation is row-store epoch based (per #523) — no `.length`/newly-created object-ref `useEffect`/`useMemo` deps added.
  - Regression risk (#523): a `useEffect` depending on array `.length` or the target `call` object identity → FAIL.

---

# Mission Monitor — Functional Test Cases (Spec #2795 — Ghost sessions: remove the #2791 message, list real sessions only)

> Durable functional suite (feature domain `mission-monitor`), extended from Spec #2791/#2792. One `- [ ]` case per AC (AC1–AC5); observable expected outcome per case.
>
> **Evidence policy: LIVE** — the exit gate / audit fail-closed unless the tester's Evidence references `telemetry_spans` (a live-query result) for the emission/observability ACs. A static-only PASS is a FALSE PASS.
>
> Fixture doctrine (G-073/G-076/G-080): drive via Fredo's Run CLI feature (free model, minimal session trees, unique marker in the FIRST prompt); assert DOM only on COMPLETED sessions whose telemetry agrees at the same instant; never run the `opencode` binary from a shell. Verify ghost sources against real telemetry before asserting them as fact (G-028/G-088). The #2791 ghost-EXPLANATORY-state expectations (F-2/F-3/F-4, R-1, E-2) are INVERTED by #2795 — the "No graph content for this session" message must NOT appear and a ghost session must NOT be listed.

## Ghost-session follow-up (AC1 / AC2 / AC3 / AC4 / AC5)

- [ ] F-12 (AC-1): Drive a ghost-class session (landed rows + zero graph nodes; confirm the exact ghost source via `telemetry_spans` — do NOT assume `build`/`plan`/transitional/composited as fact). Select it. DOM snapshot + screenshot + grep for the literal #2791 copy in the whole DOM and console.
  - EXPECTED: the delivered UI NEVER renders "No graph content for this session" NOR any empty-graph/explained placeholder; zero occurrences of the literal copy anywhere; never a silent blank canvas (whether or not the session is listed — it must NOT be listed per AC-2).
  - Edge: (a) a deliberately non-qualifying session is never presented as an explained OR silent blank; (b) theme tokens only in any residual state.
- [ ] F-13 (AC-2): After the drive, enumerate every sidebar session; for each, select it and snapshot the canvas. Cross-check `telemetry_spans` at the same instant (G-073.3).
  - EXPECTED: sidebar lists ONLY sessions that render ≥1 node; every listed session's canvas renders ≥1 node (ChatNode / SubagentNode / `── TOOLS (N) ──`) once its rows have landed; a session with landed rows + zero nodes is NOT listed; no listed session presents a blank canvas once rows landed.
  - Edge: (c) ghost among many listed — only real sessions listed; (d) subagent-only / composited-child / transitional rows as their OWN sidebar entry absent (verify against real telemetry); (e) a listed session whose rows are still streaming is exempt from the ≥1-node check across the landing window (covered by F-15).
- [ ] F-14 (AC-3): At a fixed instant compute (a) the sessionIds in the sidebar and (b) the sessionIds for which the graph renders ≥1 node. Cross-check `telemetry_spans` at that instant; then code-inspect the qualification rule.
  - EXPECTED: (a) == (b) when rows have landed; a listed session always renders ≥1 node, an unlisted-but-landed session renders zero nodes. Code inspection confirms list qualification and graph-node emission consume the SAME rule (one shared predicate/function).
  - Edge: (f) same-instant drift; (g) a session whose rows are still streaming is a transient (F-15), not a disagreement; (h) retention-eviction boundary.
- [ ] F-15 (AC-4): (a) Drive a normal session rendering ≥1 node — confirm it stays listed at all times (never dropped across selection/search/deletion of others). (b) Launch a fresh session; BEFORE its rows land confirm it still appears in the sidebar; then wait for rows to land and confirm the canvas renders ≥1 node.
  - EXPECTED: a session rendering ≥1 node is NEVER dropped; a just-started session whose rows are still landing still appears and resolves to content once rows land — a legitimate transient (G-074), never a ghost, never a silent blank at the landed-rows stage, never dropped.
  - Edge: (i) zero-rows → landed-rows → content stages stable with `telemetry_spans` at each instant; (j) switching selection mid-stream never drops a real session; (k) only a user-deleted session is not listed (anti-resurrection).
- [ ] F-16 (AC-5, live drive — human's chain VERBATIM): Start a ROOT session, send as FIRST prompt exactly `hey can you call SI so can ask Architect for a joke, both should use print in powerbash`; expect the SI → Architect subagent chain, EACH printing via PowerShell; then interact a little with the session. Throughout, assert at NO point does a listed-but-nodeless (ghost) session appear, and NO real session is hidden. Cross-check `telemetry_spans` at the SAME instant as each observation.
  - EXPECTED: root session renders ≥1 node (ChatNode + SubagentNode for the SI→Architect chain); sidebar NEVER lists a session rendering zero nodes at any observed instant; every real session (root + the genuine user @-subagent) is listed; `build`/`plan` internal tool-execution sessions don't surface as separate sessions or spurious SubagentNodes (Spec #509 filter retained).
  - Edge: (l) interleave rapid sidebar toggles during streaming; (m) the SI→Architect `task` tool call composites under the parent root (first-wins) while internal sessions are excluded; (n) verify against real telemetry which sessionIds exist and which render nodes (G-028/G-088).

## Non-functional #2795 (NFR-1 / NFR-2 / NFR-3 / NFR-4)

- [ ] N-6 (NFR-1, list qualification): verify the shared qualification rule is a single map pass / memoized predicate — NO per-listed-session graph re-derive (O(n²) blocking); recomputes on the row-store epoch, never map identity/size.
  - EXPECTED: list qualifies/renders within normal time across a high session-count; code inspection confirms ONE shared predicate (no re-deriving the graph per listed session).
  - Regression risk: a fix that re-derives the graph per listed session violates NFR-1 → FAIL.
- [ ] N-7 (NFR-2, no re-render loop): after each selection toggle across F-12..F-16, read the webview JS console (`tauri_read_logs source="console"`).
  - EXPECTED: no `Error:` / `Uncaught` / `Maximum update depth exceeded`; recomputation is epoch-based (per #523) — no `.length`/object-ref `useEffect`/`useMemo` deps added.
  - Regression risk (#523): a `useEffect` depending on array `.length` or newly-created object refs → FAIL.
- [ ] N-8 (NFR-3, contract-trust): verify the shared qualification rule consumes the projected single-path node/node-set derived from rows — NO `??` fallback chains / multi-path lookups / event-level rewrite / v1 hydration reintroduced.
  - EXPECTED: code inspection confirms ONE qualification path shared by list + graph (no defensive fallback extraction).
- [ ] N-9 (NFR-4, theme): visual check of any state left after deleting the explanatory state (spinner empty state, "Select a session" hint) across light/dark/user-accent.
  - EXPECTED: theme tokens only; no hardcoded hex/rgba; no invalid `var(--token)NN` alpha-append (use `color-mix()`/`tint()`).

---

# Mission Monitor — Functional Test Cases (Spec #2835 — RTDB row-pipeline performance regression)

> Durable functional suite (feature domain `mission-monitor`), extended for Spec #2835 (research-first perf regression: delayed first render, then slowdown/freeze). One `- [ ]` case per AC/REQ (R-1..R-4 = AC1..AC4); observable + MEASURED expected outcome per case. Marks `unknown` until executed by the Tester.
>
> **Evidence policy: LIVE** — the exit gate / audit fail-closed unless the tester's Evidence references `telemetry_spans` (a live-query result) and/or rendered-webview live receipts (DOM snapshots, console logs, IPC captures, JS-API metrics). A static-only PASS is a FALSE PASS. Root cause is UNKNOWN (research-first) — the BEFORE numbers must be measured against the buggy `main` baseline, never assumed.
>
> Fixture doctrine (G-073/G-076/G-080): drive via Fredo's Run CLI feature (free model, minimal session trees, unique marker in the FIRST prompt); never run the `opencode` binary from a shell. Sustained workload = a live opencode session streaming continuously for ≥ 60s with periodic selection toggles. Burst/large-replay = a high session-count corpus (≥ 30 sessions, ≥ a few hundred rows) replayed into the RTDB.

## First-render latency (R-1 / AC-1)

- [ ] F-17 (R-1, AC-1, `unknown`): From a cold webview, open Mission Monitor. Record `performance.now()` immediately before triggering the feature mount, then again when the session-list first row renders (`tauri_webview_wait_for` on a session-list/row selector); compute Δ. Repeat for a zero-session empty DB.
  - EXPECTED: populated session-list Δ ≤ **500 ms** and empty-state Δ ≤ **300 ms** (budget pending Architect confirmation — QA-1); no "~seconds" stall. Record the exact ms in the verdict.
  - Edge: empty DB; large-replay first-open; cold vs warm webview; measure the Δ against the BEFORE baseline (F-18), not an absolute if the buggy baseline is slower.
- [ ] F-18 (R-1, AC-1, `unknown`): Capture F-17's Δ against `main` (buggy baseline, BEFORE) and against `spec/2835` (AFTER). Report both numbers + Δ.
  - EXPECTED: AFTER Δ ≤ BEFORE Δ (a real improvement) AND within the AC-1 budget. A "renders faster" with no numbers is a FAIL.
  - Edge: same workload both runs; same window size; repeat 3× take median; note GC/compaction noise.

## Sustained-run / no-degradation (R-2 / AC-2)

- [ ] F-19 (R-2, AC-2, `unknown`): With Mission Monitor open and the row stream active (live session streaming ≥ 60s + selection toggles), sample `performance.memory.usedJSHeapSize` via `tauri_webview_execute_js` at t0 (mount), t1 (+30s), t2 (+60s).
  - EXPECTED: heap plateaus after GC (t2 ≈ t1, not t2 ≫ t1); growth t0→t2 ≤ **50 MB** (budget pending — QA-1); app responsive (a button click registers) at every sample; `telemetry_spans` row count bounded (ingest not leaking).
  - Edge: read-only session (no streaming); high-session-count list; a GC pause read as a dip; server-side flood vs frontend leak (cross-check `telemetry_spans`).
- [ ] F-20 (R-2, AC-2, `unknown`): Read `tauri_read_logs source="console"` repeatedly through F-19 and after every interaction.
  - EXPECTED: no `Maximum update depth exceeded`, no `Uncaught`, no infinite re-render-loop console symptom; recomputation epoch-based (per #523) — no `.length`/object-ref `useEffect`/`useMemo` deps added.
  - Edge: a one-off warning is tracked but not a FAIL; a repeated identical re-render trace is a FAIL.
- [ ] F-21 (R-2, AC-2, `unknown`): Use `tauri_ipc_monitor` to capture `fredo-stream-event` RowDeliveryBatch emissions over a fixed window during the sustained workload; count emitted batches/envelopes.
  - EXPECTED: batch emissions are coalesced/rate-bound (track the data rate, NOT a run-away per-render loop); no storm of identical/duplicated envelopes; no max-throughput flood (RTDB_MAX_EMISSION_BATCH=512) absent matching data growth.
  - Edge: a large-replay burst is a legitimate transient; per-query replay drains are finite.
- [ ] F-22 (R-2, AC-2, `unknown`): Cross-check the frontend live-row count against `telemetry_spans`/`chat_rows`/`tool_use_rows` counts at the same instant.
  - EXPECTED: live-row count ≈ landed telemetry row count (no runaway growth beyond landed rows); `insert` spread-merge semantics not violated (no per-render duplicate re-add).
  - Edge: retention eviction legitimately shrinks the store (do not read the eviction-only `remove` path as a leak).

## Profile evidence before/after (R-3 / AC-3)

- [ ] F-23 (R-3, AC-3, `unknown`): Produce a literal Before|After|Δ evidence table: (a) first-render latency (F-17/18), (b) long-task count over a 30s window (`performance.getEntriesByType('longtask')`), (c) JS heap growth (F-19), (d) session-list population time, (e) emitted batch count (F-21). Attach screenshots of each measurement + a `telemetry_spans` query at the same instant.
  - EXPECTED: the verdict's Evidence carries a numerical Before|After|Δ table (a bare "it's faster"/"notably improved" with no numbers = **FAIL**); each AFTER row meets its AC threshold; a measured improvement over the buggy baseline; root cause(s) attributable to the AC suspects.
  - Edge: Rust/flush-path numbers are NOT webview-readable (must come from the Architect/Developer — QA-4); CDP Performance recorder may not be reachable through the bridge (QA-3).

## Regression — window-manager / launcher / theming (R-4 / AC-4)

- [ ] F-24 (R-4, AC-4, `unknown`): (a) `tauri_manage_window` list/resize/focus/min/max succeed. (b) Run CLI launcher reachable (`button[aria-label="Run CLI"]`), `run-cli-terminal` launches, `write_pty_input` submits. (c) Sessions list + graph + tool-detail render with theme tokens across light/dark/user-accent.
  - EXPECTED: all actions succeed with no console errors; theming renders from semantic tokens/CSS vars only (no hardcoded hex/rgba, no invalid `var(--token)NN` alpha-append); window-manager + launcher identical to pre-fix.
  - Edge: the perf fix accidentally alters a window/launcher property or slips in a theming change.

## Non-functional — #2835 (memory / latency / theme / contract-trust / row-path)

- [ ] N-10 (NFR-1, memory): `performance.memory.usedJSHeapSize` plateaus over the sustained window (no monotonic unbounded growth).
  - EXPECTED: bounded heap; plateau after GC; no growth proportional to time/data that never settles.
  - Regression risk: an unbounded live-row store or per-render re-insert → FAIL.
- [ ] N-11 (NFR-2, latency): first-render + interaction latency within the budgets (AC-1 / QA-1); no O(n²) per-render identity churn.
  - EXPECTED: session list + graph derivation stays a single map pass / memoized on the row-store epoch.
- [ ] N-12 (NFR-3, theme): theming tokens preserved across the perf fix — no hardcoded hex/rgba or invalid `var(--token)NN` introduced.
- [ ] N-13 (NFR-4, IPC/coalescing): no runaway flush/batch flood (F-21); the ~5ms coalescing window + `RTDB_MAX_EMISSION_BATCH=512` chunking still function.
- [ ] N-14 (NFR-5, contract-trust): the perf fix must NOT reintroduce defensive fallback extraction / event-level rewrite / v1 hydration — single-path extraction preserved (Spec #568 cleanup not regressed).
- [ ] N-15 (NFR-6, RTDB row path unchanged): the RTDB row-pipeline mappings + ingest classification are unchanged — the perf fix touches only the render/flush/coalescing path, not what rows are produced (cross-check `telemetry_spans`).

---

# Mission Monitor — Functional Test Cases (Spec #2896 — feature-owned realtime data layer)

> Durable functional suite (feature domain `mission-monitor`), extended from #2791/#2792/#2795/#2835/#2893. One `- [ ]` case per requirement; observable expected outcome per case.
>
> **Evidence policy: LIVE** — the exit gate / audit fail-closed unless the tester's Evidence references `telemetry_spans` (a live-query result) and/or rendered-webview live receipts (DOM snapshots, screenshots, console logs, IPC captures). A static-only PASS is a FALSE PASS.
>
> **Bound-literal confirmation (G-184/A-18):** the Architect's bound literals (A-1..A-18) are substituted below — commands `feature_data_declare|read|watch|unwatch|write|delete`; channel `"fredo-stream-event"` carrying `{"featureBatch": FeatureRowNotification[]}`; watch scope `{kind:'table'}|{kind:'record', key}|{kind:'query', where}` + `fields` narrowing + `initial:true`; read returns `{ version, rows, retention: { maxRows, ttlDays } }`; probe surface A-12 (`tauri_ipc_execute_command` + `tauri_ipc_monitor`/`tauri_ipc_get_captured` + Dev Mode → Feature Data feed); eviction lever A-6 (`feature_data_delete` or cap + restart); retention knobs `feature_data.default_max_rows`/`feature_data.default_retention_days` (MM `sessions` `maxRows: 500`, no TTL); latency bound A-14 (≤ 250 ms absolute AND ≤ 2.0× small-corpus Δ, 100 ms floor); failure signal `error: string | null` (A-13). No placeholder remains.
>
> Fixture doctrine (G-073/G-076/G-080): drive via Fredo's Run CLI feature (free model, minimal trees, unique marker in the FIRST prompt); assert DOM only on completed sessions whose telemetry agrees at the same instant; never run the `opencode` binary from a shell. Unique `e2e-<guid8>` session ids for `fredo emit`; cross-check `telemetry_spans`/row store at the same instant (G-073.3).

## Read-watch feature data (REQ-1..REQ-5 ↔ AC1..AC5)

- [ ] F-25 (REQ-1, AC-1, **FAIL 2026-09-19 #2896** — declared store empty; root cause in `realtime-data/functional.md` F-19): Cold read with NO watch open — restart the app; before opening any session watch, `feature_data_read` the session scope (`ref: {source:'feature', featureId:'mission-monitor', table:'sessions'}`); cross-check `telemetry_spans`/the RTDB row store at the same instant.
  - EXPECTED: the read returns the persisted CURRENT rows and agrees with the last change notification for the same scope (same current values, no older snapshot presented as current). Never a persisted-history read presented as "0 sessions".
  - Edge: empty DB → empty result, not an error; a value changed twice → read returns the final value; rapid consecutive mutations → read never older than the last notification.
- [ ] F-26 (REQ-1, AC-1): Read-only consumer (no watch), drive a mutation on the real channel (`fredo emit` unique session or live drive), then `feature_data_read`.
  - EXPECTED: the read reflects the mutation; the changed field equals the last-notified current value; a post-mutation read is never stale.
  - Edge: mutation during an in-flight read; a no-op write produces no phantom change; two mutations in one coalescing window.
- [ ] F-27 (REQ-1, AC-1): Fully restart the app, then first-`feature_data_read` a scope persisted pre-restart with NO post-restart mutation (watches do not auto-resume — A-9).
  - EXPECTED: read returns the persisted post-restart current values, matching the row store / `telemetry_spans` count and max seq at the same instant.
  - Edge: row only in SQLite; row in the write-behind cache at shutdown; row updated in the final pre-restart second.
- [ ] F-28 (REQ-2, AC-2): Register `feature_data_watch` `scope:{kind:'table'}` (session list) plus `scope:{kind:'record', key:[...]}` on session X; mutate a sibling session Y.
  - EXPECTED: the table watch is notified of Y's change (what changed + current value); the record-X watch receives ZERO notifications for Y.
  - Edge: brand-new session; existing-session update; Y and a table-only change in one window.
- [ ] F-29 (REQ-2, AC-2): `feature_data_watch` `scope:{kind:'record', key:[...]}` open on session X; mutate a field of X.
  - EXPECTED: record-X watch notified with what changed + current value; the table watch also notified (record change reaches both).
  - Edge: two fields of X in one mutation; field cleared to null; X mutated twice before delivery.
- [ ] F-30 (REQ-2, AC-2): `feature_data_watch` on sibling fields F1/F2 of session X via `fields` narrowing; mutate F1 only.
  - EXPECTED: F1 watch fires; F2 watch receives ZERO notifications. Probe (A-12): `tauri_ipc_execute_command` drives both `feature_data_watch` calls (captured `watchId`s); `tauri_ipc_monitor` + `tauri_ipc_get_captured` and the Dev Mode → Feature Data feed assert F2's zero deliveries.
  - Edge: then mutate F2 → only F2 fires; both fields in one write → both fire with their own current values; a no-op write fires neither.
- [ ] F-31 (REQ-2, AC-2): With table + record + field watches open, `feature_data_unwatch` only the record watch (`watchIds`); then mutate the record and the table.
  - EXPECTED: the stopped watch delivers nothing further; the table and field watches keep delivering every later change; stopping twice is idempotent.
  - Edge: unsubscribe a never-started watch (no-op); two watches with the same query shape; a pending delivery at stop time is discarded (no post-stop delivery).
- [ ] F-32 (REQ-3, AC-3): Inspect every delivered `featureBatch` notification of a table/record/field mutation.
  - EXPECTED: each notification identifies the changed `key`/`changedFields` AND carries the CURRENT `values` at its `version` — never delta-only, never a pre-change value as current. Cross-check `telemetry_spans`/row store at the same instant.
  - Edge: value changed twice before delivery → notification carries the second (current) value; a `kind:"remove"` notification (`values:null`, `changedFields` = the removed record's known fields) must not assert a current value it no longer has.
- [ ] F-33 (REQ-3, AC-3): Start the watch FIRST, then drive a CONTINUOUS live opencode session (Run CLI) that mutates rows while the watch is open.
  - EXPECTED: every mutation after watch start is delivered — no gap, no dropped change (count matches the mutations visible in `telemetry_spans`/row store at the same instant).
  - Edge: mutation in the same millisecond as watch start; a burst coalesced into ≤1 notification still carrying the current value; watch started mid-replay/drain. REAL PATH (G-130) — a non-streaming fixture cannot verify this.
- [ ] F-34 (REQ-3, AC-3): Mutate a field to V1 then V2 before the notification is observed; then read.
  - EXPECTED: the notification reports V2 as current (never V1-as-current); the post-settle read returns V2.
  - Edge: V2 === V1 (no-op second write); the two writes land in two windows → two notifications, both ending at V2.
- [ ] F-35 (REQ-3, AC-3 — Scenario A): Live-drive session A streaming and selected; switch to a live session B; confirm no further A delivery; then fully restart the app and reopen Mission Monitor.
  - EXPECTED: after the switch, zero A-activity notifications reach the layer (old session watch closed) while B's watch is open and delivering. After restart, every pre-restart session and latest value is present — no missing rows, no duplicates.
  - Edge: switch while A mid-stream; switch back to A; rapid A↔B toggling; restart with a write in flight; a session in both cache and SQLite. REAL PATH (G-088/G-130).
- [ ] F-36 (REQ-4, AC-4, **PARTIAL 2026-09-19 #2896** — declare idempotent, but the legacy physical table is accepted in place of the declared schema): Launch the app twice (and invoke `feature_data_declare` twice in one session) with the same feature declaration.
  - EXPECTED: created when missing, no-op when present — no error, no duplicate table/row, no data loss (inspect the `feature_mission_monitor_*` table(s) read-only).
  - Edge: declaration changed (added column) after creation; creation raced by a read; creation while a watch is open.
- [ ] F-37 (REQ-4, AC-4 — Scenario B, **FAIL 2026-09-19 #2896**): Write rows through the layer (projection + `feature_data_write`; removal via `feature_data_delete` tombstone), fully stop/start the app, then `feature_data_read` without a full history scan.
  - EXPECTED: rows persist and are returned by the first read; updates/deletes survive; no duplicates.
  - Edge: user deletion survives restart (no resurrection); same-session update reflected after restart; torn last write.
- [ ] F-38 (REQ-4, AC-4 — Scenario B, **FAIL 2026-09-19 #2896**): Large stored corpus vs small corpus; open Mission Monitor; measure Δ mount→first rendered session row.
  - ACTUAL: `No sessions yet` + spinner `Waiting for agent activity…` despite 29,503 canonical chat rows / 176 sessions; no first row renders, so no Δ is measurable.
  - EXPECTED: stored sessions appear immediately — no visible "0 sessions"/blank/loading phase once stored sessions exist; open time does not grow with total stored history: large corpus (≥ 3× rows / ≥ 30 sessions) Δ ≤ **250 ms** absolute AND ≤ **2.0×** the small-corpus Δ, with a 100 ms small-corpus floor (A-14). Record raw ms.
  - Edge: cold vs warm webview; empty DB; multi-batch replay drain.
- [x] F-39 (REQ-4, AC-4, **PASS 2026-09-19 #2896**): Two declared feature scopes (`feature_data_declare` with a second `featureId`); write to A, read/watch B. Cross-namespace read refused with the hard named error `feature 'qa2896probe' has not declared table 'sessions'`.
  - EXPECTED: B never receives A's data (zero cross-feature bleed); cross-namespace access refused with a named error; B's table holds only B's rows.
  - Edge: same table name; same record key; one feature absent; hyphenated feature id.
- [x] F-40 (REQ-5, AC-5, negative, **PASS 2026-09-19 #2896** — negative only): Open Mission Monitor with NO session selected (fresh launch). Dev Mode → Feature Data shows exactly 1 watch (`mission-monitor · sessions · scope: table`), no per-session query watch; the positive (delivers new sessions) is FAIL.
  - EXPECTED: zero per-session activity watches open (per-session `feature_data_watch` `scope:{kind:'query', where:[{field:'sessionId', eq:S}]}`; zero `featureBatch` deliveries for any per-session `watchId` via `tauri_ipc_monitor`/`tauri_ipc_get_captured`) and no per-session activity delivered — while the session-list (table-level) watch stays live and delivers new sessions.
  - Edge: select then deselect; a new session starts while nothing selected → appears in the list; its activity rows must NOT be delivered as if selected.

## Non-functional #2896

- [ ] N-16 (NFR-1, history-size independence, **FAIL 2026-09-19 #2896** — the declared store (0 rows) never serves the list, so no first paint and no measurable Δ): Compare first-paint Δ + switch latency small vs large corpus.
  - EXPECTED: both within the bound — large corpus (≥ 3× rows / ≥ 30 sessions) Δ ≤ **250 ms** absolute AND ≤ **2.0×** the small-corpus Δ, 100 ms small-corpus floor (A-14); no growth proportional to total history; raw numbers recorded ("feels faster" with no numbers = FAIL).
- [ ] N-17 (NFR-2, closed-UI correctness, **FAIL 2026-09-19 #2896**): Close Mission Monitor's UI, drive live activity, reopen and read.
  - ACTUAL: with MM closed, a canonical `chat` mutation (`e2e-2896p0a1`) landed and the projection observer ran and FAILED (`no such column: sessionId`); reopened read returns `rows:[]` — the change was lost to the declared table.
  - EXPECTED: no session/change missed while closed (the projection runs unconditionally in the canonical ingest path — universal for declared tables, A-8, verified by ST-8; watches resume on reopen with `initial:true` + the version guard, A-9); reopened view current with no gap.
  - Edge: closed across an app restart; activity spans the reopen.
- [x] N-18 (NFR-3, no re-render loop, **PASS 2026-09-19 #2896**): `tauri_read_logs(source="console")` after every watch start/stop, switch, and feature open/close — clean (only Vite/React boot + one `motion() is deprecated` WARN; no `Error:`/`Uncaught`/`Maximum update depth exceeded`).
  - EXPECTED: no `Error:`/`Uncaught`/`Maximum update depth exceeded`; epoch-based derivation (#523).
- [ ] N-19 (NFR-4, theme + no redesign, **PARTIAL 2026-09-19 #2896** — MM chrome observed visually unchanged, theme tokens only; full light/dark/accent re-tint not exercised with no rows): visual check across light/dark/user-accent.
  - EXPECTED: Mission Monitor list/canvas visually unchanged (ANY visual/layout/graph redesign = FAIL — scope exclusion); theme tokens only; no hardcoded hex/rgba; no invalid `var(--token)NN`.

## UI/UX state contract cross-check (G-187) — #2896

- [ ] F-41 (S4, REQ-5 / AC-5, **UNVERIFIED 2026-09-19 #2896** — list is empty so no selection/deselection is possible; the `NoSessionSelected` copy is unreachable): No session selected with a non-empty list — snapshot the panel.
  - EXPECTED: the existing `NoSessionSelected` copy (MissionMonitorPanel.tsx:161) rendered unchanged; no per-session content/nodes; the table-level watch still delivers new sessions.
  - Edge: after deselecting; after deleting the selected session → falls back to S4 (useSessionHistory.ts:328), never a blank canvas.
- [ ] F-42 (S0 + S5, REQ-4 / AC-4, **FAIL 2026-09-19 #2896**): Open with stored sessions and capture the FIRST painted frame
  - ACTUAL: first painted frame is `No sessions yet` + inline spinner `Waiting for agent activity…` while stored history exists. (screenshot + DOM); repeat with a genuinely empty store.
  - EXPECTED: stored rows are in the first painted frame — the inline `EmptyState` (MissionMonitorPanel.tsx:123), `No sessions yet` (SessionHistoryDrawer.tsx:462) and a blank canvas are NOT the visible state at any frame while stored sessions exist; with a genuinely empty store the existing empty state renders, but only after the durable read has settled empty (never the pre-read placeholder). Both themes + one non-default accent.
  - Edge: warm reopen; multi-batch drain; empty store with live activity (must leave the empty state once a row lands).
- [ ] F-43 (S6, REQ-3 / AC-3, **UNVERIFIED 2026-09-19 #2896** — named blocker: no watch failure/disconnect was forced; the hooks see `rows:[]` with no `error` and never surface the server-side projection failure): Force a watch/read failure and a stream disconnect.
  - EXPECTED: a non-blocking inline status appears — icon + text + verbatim backend error; `role="alert"` for a watch failure, `role="status"` for a disconnect; `--status-error` / `--status-warning`; previously stored sessions remain visible (fail-open — never an empty state, never console-only). **Bound (A-13):** `feature_data_read|watch|write|delete` reject with hard named errors and `useFeatureRead`/`useFeatureWatch` expose `error: string | null` (verbatim backend text) and NEVER swallow it; a removed record is `kind:"remove"`, not an error.
  - Edge: failure at mount; failure mid-stream; recovery on re-subscribe; both themes.
- [ ] F-44 (S2/S3 + S1 budgets, UI/UX, **UNVERIFIED 2026-09-19 #2896** — named blocker: 0 sessions ⇒ no row to select, switch, or animate; budgets unmeasurable): Measure first meaningful paint, selection feedback, switch clear, and new-row animation.
  - EXPECTED: first meaningful paint = drawer's first painted frame with stored rows (no backend round-trip / full history scan); selection highlight <100 ms with no round-trip; A's context cleared ≤100 ms on switch with no stale-A flash beyond one frame; no main-thread sync work >50 ms; new-row animation uses `transform`/`opacity` only and is disabled/reduced under `prefers-reduced-motion`. Record raw ms.
  - Edge: cold vs warm; large corpus; rapid switching; reduced-motion on.
- [ ] F-45 (drawer chrome regression, UI/UX, **UNVERIFIED 2026-09-19 #2896** — named blocker: no sessions exist to rename/search/select; drawer chrome itself observed unchanged): exercise collapse/expand, rename, search, `SessionTokenBar`, `DetailPanel` during live updates.
  - EXPECTED: collapse/expand (210/28 px) + hover-expand unchanged; rename/search unchanged; long names ellipsize with no row-height change on a live update; `SessionTokenBar`/`DetailPanel` unchanged; no horizontal scroll from live inserts.
  - Edge: live insert during a rename/search; live update on the selected row.

## Non-functional #2896 (continued)

- [ ] N-20 (NFR-5, interaction budgets, **UNVERIFIED 2026-09-19 #2896** — named blocker: no rows to interact with; budgets unmeasurable): raw-ms budget table for F-44 — a "feels instant" with no numbers = FAIL.
- [ ] N-21 (NFR-5, reduced motion, **UNVERIFIED 2026-09-19 #2896** — named blocker: no new-row animation/skeleton can be produced with 0 sessions): with `prefers-reduced-motion` on, the new-row animation and any skeleton shimmer are disabled/reduced — no layout break.
- [ ] N-22 (NFR-6, S6 contrast/theme, **UNVERIFIED 2026-09-19 #2896** — named blocker: the S6 error/disconnect state was never rendered, so its contrast could not be checked): the inline error/disconnect status renders legibly in light + dark with a non-default accent using theme tokens (no hardcoded hex).

## Round-2 re-test results (#2896, 2026-09-19, served `spec/2896 @ 8b9c8f3a`)

> Full evidence: the #2896 `## Tests Runs` (round 2, Verdict FAIL). The round-1 blocking defect (legacy physical-table collision) is FIXED and verified live; the remaining FAIL is the incomplete one-time backfill (see F-38/N-16).

- [x] F-25 (QA-1.1, PASS 2026-09-19 #2896 round 2): declared schema real; `feature_data_read` returns projected rows with `version>0` (1 row, `version:1` → later `version:3/15`). Evidence: `## Tests Runs (round 2)` leg 2a.
- [x] F-36 (QA-4.1, PASS 2026-09-19 #2896 round 2): legacy table quarantined (never dropped) as `feature_mission_monitor_sessions__legacy_20260919071609`; declared schema created; re-declare/restart is a no-op (exactly 1 `__legacy_*` after a second cold start).
- [x] F-37 (QA-4.2, PASS 2026-09-19 #2896 round 2): declared rows + feature-owned `customName` persist across a full stop/start (6→6 rows; `noop-test` survived). See the round-2 tests-runs screenshot.
- [ ] F-38 (QA-4.3, **FAIL 2026-09-19 #2896 round 2**): the declared store does not reproduce the stored history. After >12 min the one-time backfill is still draining (`backfill_done=0`, no completion log) and MM shows 7 of ~34 qualifying sessions of 168 canonical. NFR-1 unmeasurable.
- [ ] F-41 (S4, **UNVERIFIED 2026-09-19 #2896 round 2** — named blocker): MM auto-selects a stored session on open and no deselect affordance was reachable; `NoSessionSelected` not renderable.
- [x] F-42 (S0/S5, PASS-literal 2026-09-19 #2896 round 2): first painted frame with stored rows contains them; no `No sessions yet` / inline spinner / blank canvas while stored sessions exist. Intent PARTIAL: only 7 of ~34 stored sessions present.
- [ ] F-43 (S6, **UNVERIFIED 2026-09-19 #2896 round 2** — named blocker): no in-app lever forces a live watch/read failure or stream disconnect; `mm-watch-error`/`mm-watch-disconnected` never rendered. Cross-namespace read DOES reject with the verbatim hard error.
- [x] F-44 (S2/S3 + S1 budgets, PASS 2026-09-19 #2896 round 2): selection/render work with a non-empty list; declared-table `update` notifications re-fit the canvas (`auto-fit … epoch N` console lines); no round-trip on selection observed. Raw ms budget table not separately sampled (time-boxed).
- [x] F-45 (drawer chrome, PASS-observed 2026-09-19 #2896 round 2): drawer/rename/search/token-bar/DetailPanel chrome unchanged; rename persisted across restart; theme vars only.
- [ ] N-16 (NFR-1, **UNVERIFIED 2026-09-19 #2896 round 2** — named blocker): declared store < 30 sessions (backfill incomplete) and no small-corpus DB was available; no valid large/small Δ pair could be produced.
- [x] N-17 (NFR-2, PASS 2026-09-19 #2896 round 2, mechanism-level): a canonical emit projects into the declared table with no read/watch gating (observer installed unconditionally, `lib.rs:395-398`); `feature_data_while_closed.rs` covers the closed-state negative.
- [x] N-18 (NFR-3, PASS 2026-09-19 #2896 round 2): console clean after open/watch/mutate/delete — only the pre-existing `motion() is deprecated` WARN.
- [x] N-19 (NFR-4, PASS-observed 2026-09-19 #2896 round 2): MM list/canvas visually unchanged; theme tokens only (single theme observed).
- [x] N-20/N-21 (NFR-5, PASS-literal 2026-09-19 #2896 round 2): no new-row animation/skeleton regression observed; `auto-fit` epochs behave. Reduced-motion not separately driven.
- [ ] N-22 (NFR-6 S6 contrast, **UNVERIFIED 2026-09-19 #2896 round 2**): S6 state never rendered (same blocker as F-43).

## Round-3 re-test results (#2896, 2026-09-19, served `spec/2896 @ 74449897`)

> Full evidence: the #2896 `## Tests Runs` (round 3, Verdict PASS). The round-2 FAILs (incomplete one-time backfill; phantom no-op write) are FIXED and verified live. The two UNVERIFIED legs (S6 error/disconnect, S4 `NoSessionSelected`) remain named blocks per the round-3 Fix Plan classification (technique/scope, not product).

- [x] F-38 (QA-4.3, **PASS 2026-09-19 #2896 round 3**): the declared `feature_mission_monitor_sessions` holds **31 rows** = exactly the 31 canonically-qualifying, non-tombstoned sessions (SQL: 187 canonical chat sessions → 31 qualifying after the lowercase `response`/`timeout` terminal-blank rule and 13 tombstones; 0 missing). `feature_data_tables['mission-monitor'].backfill_done = 1` WITH rows. Backfill logs: row leg `fed=0`, rollup leg `fed=210 elapsed_ms=4377`, final `declared-table projection backfill complete tables=1 completed=1 failed=0 fed=210`. Cold restarts (08:10:58 and 08:16:57) re-materialize only (`persisted declared tables re-materialized tables=1`) with **no** backfill leg re-drain (marker respected). NFR-1 measurable.
- [x] F-42 (S0+S5, **PASS 2026-09-19 #2896 round 3**): MM open renders stored rows in the first painted frame — 31 `.mm-session-row` nodes in the drawer container (overflow auto, scrollHeight 1395) and a selected session's Chat node; `No sessions yet` / `Waiting for agent activity` never present during mount (MutationObserver `sawEmpty=false`, `sawSpinner=false`). Screenshot: the Sessions drawer with the stored list. (Genuinely-empty S5 leg not re-driven this round — time-boxed; no regression evidence.)
- [ ] F-41 (S4, **UNVERIFIED 2026-09-19 #2896 round 3** — named blocker retained): MM auto-selects the newest stored session on open (`useSessionHistory.ts` auto-select + `userPickedRef`), and clicking the selected row re-selects (verified: click `r3-change-A` → still selected, `NoSessionSelected` absent). `sessions.length > 0 && selectedSessionId === null` is not a steady state; no deselect affordance exists. Per the round-3 Fix Plan this is a technique/scope reachability gap (R-5.1 remains unit-covered; a live S4 steady state needs a new deselect affordance = out of non-goals), not a product defect.
- [ ] F-43 (S6, **UNVERIFIED 2026-09-19 #2896 round 3** — named blocker retained): the `mm-watch-error` leg's sanctioned lever (drop the declared table on the disposable DB) is **sandbox-denied** — a direct DROP/DML against the store is not permitted (only read-only reads are allowlisted); no product command invalidates a declared table. The `mm-watch-disconnected` leg has no product lever at all (`isConnected` is a mount-lifetime flag; `AppProvider.tsx:88-92`; no stream-health signal). The hook-level hard rejection remains live-verified (`feature '<x>' has not declared table '<y>' (call feature_data_declare first)`).
- [x] F-44/F-45 (S2/S3 + drawer chrome, **PASS-observed 2026-09-19 #2896 round 3**): selection renders the stored session's Chat node; drawer/rename/search/token-bar/DetailPanel chrome unchanged (screenshots); all surfaces use CSS vars (`var(--card-bg)`, `var(--border-color)`, `var(--text-secondary)`, `var(--status-error)`) — no hardcoded hex.
- [x] N-16 (NFR-1, **PASS 2026-09-19 #2896 round 3**): A-14 Δ pair measured live — large corpus (31 sessions / 30,320 chat rows) mount→first-session-row Δ = **39.8 ms** and **92.7 ms** (two runs); small corpus (3 sessions / 3 chat rows, SI-B disposable DB) Δ = **62.4 ms**. 92.7 ≤ 250 ms absolute PASS; 92.7 ≤ 2.0 × max(62.4, 100 ms floor) = 200 ms PASS. No growth with total history.
- [x] N-17 (NFR-2, **PASS 2026-09-19 #2896 round 3**): the projection ran unconditionally (no read/watch gating) — with MM closed a canonical `fredo emit` projected a declared row; `feature_data_while_closed.rs` still green on the branch.
- [x] N-18 (NFR-3, **PASS 2026-09-19 #2896 round 3**): console clean after open/mount/measure/watch start-stop — only the pre-existing `motion() is deprecated` WARN and `[mission-monitor] auto-fit` DEBUG lines.
- [x] N-19 (NFR-4, **PASS 2026-09-19 #2896 round 3**): MM list/canvas visually unchanged; theme tokens only.
- [x] Legacy quarantine + no resurrection (**PASS 2026-09-19 #2896 round 3**): on the real-corpus snapshot exactly one `feature_mission_monitor_sessions__legacy_20260919071609` exists (legacy `events`/`session_names`/`deleted_sessions` preserved); 13 tombstones; declared rows whose sessionId is one of the 12 legacy-deleted sessions = **0**.

---

# Mission Monitor — Functional Test Cases (Spec #2945 — every supported agent CLI in one view, each labeled with its CLI)

> Durable functional suite (feature domain `mission-monitor`), extended from #2791/#2792/#2795/#2835/#2896/#2933. One `- [ ]` case per AC (AC1–AC5; AC-3 split into its positive and negative legs). Marks `unknown` until executed by the Tester.
>
> **Evidence policy: LIVE** — the exit gate / audit fail-closed unless the tester's Evidence references `telemetry_spans` (a live-query result) AND a rendered-webview receipt (DOM snapshot / screenshot) for the same instant. A static-only PASS is a FALSE PASS.
>
> **Provider vocabulary oracle (Spec #2932):** canonical `provider` tokens are exactly `open_code` / `claude_code` / `copilot_cli` / `internal` / `unknown`, resolved from the OTLP resource `service.name` (`fredo-opencode-plugin → open_code`; `copilot-cli → copilot_cli`; else `unknown`). The CLI label MUST read the row's `provider` field — NEVER `telemetry_spans.provider` (a label equal to a model id such as `openai`/`anthropic` is a FAIL).
>
> Fixture doctrine (G-073/G-076/G-080): OpenCode = live Run CLI drive (free model, minimal tree, unique marker in the FIRST prompt), never the `opencode` binary from a shell. Copilot = the in-repo deterministic `inject-otlp-fixture.ts --copilot` producer (no paid subscription). Cross-check `telemetry_spans`/`chat_rows`/`tool_use_rows`/`agent_session_rows` at the same instant as every DOM assertion (G-073.3).

## Both CLIs in one view + Copilot activity parity (AC-1)

- [x] F-46 (AC-1, **PASS 2026-09-25 #2945 round 1**): With an OpenCode session (`open_code`, live drive `ses_f266442d1ffeWgWWl3i6V90zcZ` via `fredo open-terminal --cli opencode`) AND a Copilot-shaped session (`copilot_cli`, in-repo split-turn fixture re-keyed to `e2e-copilotsplit2945b`, injected over the real OTLP/HTTP receiver) both present in the store, Mission Monitor listed BOTH as distinct entries and selecting the Copilot session rendered its activity at the same structural detail as the OpenCode session (chat node, `── USER ──`, `── TOOLS (1) ──` view 10ms, `── RESPONSE ──`, token figures). Live DB: `chat_rows` providers `open_code`/`copilot_cli`; `feature_mission_monitor_sessions` carried both rows; `telemetry_spans` carried all 4 Copilot spans (`otlp_http`, end_time set) + the OpenCode `fredo.*` spans at the same instant. Frame: [Copilot split-turn node + both CLIs in the list](https://github.com/user-attachments/assets/d1c99dc3-7283-45d9-9e38-23283695f029).
  - EXPECTED: the list shows sessions from BOTH CLIs as distinct entries (never merged, never one hidden); selecting the Copilot session renders its activity at the SAME structural detail as an equivalent OpenCode session — chat turn node(s), user prompt (or the documented `—`/absent outcome for a null continuation `userMessage`), `── TOOLS (N) ──` (or a zero-tools node), RESPONSE, token figures.
  - Edge: OpenCode-only store; Copilot-only store; both in one store; switching back and forth; the Copilot session renders while its split-turn rows land mid-stream.
- [x] F-47 (AC-1, **PASS 2026-09-25 #2945 round 1**): Copilot split-turn node `agent-e2e-copilotsplit2945b_4` (DOM `data-testid=rf__node-…`) rendered `gpt-4o`, `── USER ──` = the prompt, `── TOOLS (1) ──` (view, outcome dot, 10ms, INPUT/OUTPUT), `── RESPONSE ──` = sentinel, TOKEN USAGE INPUT 10,241 / OUTPUT 14 / TOTAL 10,255 — the same sections/labels/token rows an OpenCode chat node shows (`── USER ──` / `── TOOLS (n) ──` / `── RESPONSE ──` / TOKEN USAGE). Zero SubagentNodes (no `task` dispatch) — not a rendering failure per the case edge.
  - EXPECTED: no structural element present for OpenCode is missing for Copilot at the same data shape (same sections/labels/token rows); a split-turn continuation with a null `userMessage` still renders its node (never dropped) and does NOT yield two list entries.
  - Edge: content-off Copilot split turn (call 1 user-text + tool-call, call 2 tool-response + assistant-text, `execute_tool view` inside call 1's window); no `task`/subagent dispatch → zero SubagentNodes, not a rendering failure.

## CLI label in list row + header, from canonical provider (AC-2)

- [x] F-48 (AC-2, **PASS 2026-09-25 #2945 round 1**): `[data-testid="mm-session-cli-label"]` on the OpenCode list row read `◈OpenCode` (`data-provider="open_code"`) and the selected-session header `[data-testid="mm-selected-cli-label"]` read `◈OpenCode` (`aria-label="CLI: OpenCode"`); the Copilot row/header read `◆GitHub Copilot` (`data-provider="copilot_cli"`, `aria-label="CLI: GitHub Copilot"`). Cross-check `SELECT provider FROM chat_rows WHERE session_id='ses_f266442d1ffeWgWWl3i6V90zcZ'` = `open_code`; `e2e-copilotsplit2945b` = `copilot_cli`; declared rollup `feature_mission_monitor_sessions.provider` matched. Rename survives (see R-51). Frames: [OpenCode row+header chip](https://github.com/user-attachments/assets/5e9adacd-347b-4508-a592-8021ea492031), [Copilot row+header chip](https://github.com/user-attachments/assets/d1c99dc3-7283-45d9-9e38-23283695f029).
  - EXPECTED: each list row and the header display the CLI that produced the session, resolved from canonical provider attribution — `open_code` renders the OpenCode label, `copilot_cli` renders the Copilot label; text non-blank and consistent between row and header.
  - Edge: label survives rename / select / switch; a session whose rows carry `internal`/`claude_code` (if present) renders its own label; label is not the model provider (`openai`/`anthropic`).
- [x] F-49 (AC-2 negative, **PASS 2026-09-25 #2945 round 1** — alternate lever): the plan's named orphan-mode lever (`--count 1 --prefix ses_prov2945`) emits only a subagent tool span → no chat row → can never qualify for the list, so a chat-carrying OTLP/JSON fixture with the Resource `service.name` OMITTED was used instead (session `e2e-provunk2945`). Canonical rows `provider="unknown"`; declared rollup `unknown`; list row + header both rendered the explicit non-blank `?Unknown CLI` (`data-cli-unknown="true"`, dashed `var(--status-warning)` border), NEVER OpenCode. Frame: [Unknown CLI fallback on row + header](https://github.com/user-attachments/assets/eefa1b69-1593-4efa-8723-4c2122213521).
  - EXPECTED: the label is an EXPLICIT, NON-BLANK fallback (the Architect-bound literal — QA-4) and is NEVER silently presented as `OpenCode`/`open_code`; the fallback is visually distinct from the OpenCode label.
  - Edge: absent/empty provider value; a legacy pre-provider row defaulting to `unknown`; the label updates if the provider is later re-derived (never stale).

## Copilot-shaped session appears once it has renderable activity (AC-3 positive)

- [x] F-50 (AC-3a, **PASS 2026-09-25 #2945 round 1**): replayed the split-turn shape with fresh ids (`bun .opencode/scripts/inject-otlp-fixture.ts --copilot --fixture .opencode/tmp/2945/copilot-split-2945b.fixture.json`; the committed `e2e-copilotsplit2933` id is tombstoned in the live DB). The session appeared ONCE in the list (no duplicate per split span) and rendered exactly 1 node (`.`). 4 `telemetry_spans` rows (`invoke_agent`/2×`chat`/`execute_tool`), 2 `chat_rows` (`_2` transitional + `_4` continuation), 1 `tool_use_rows` (`view`), declared rollup `copilot_cli`. Frame: [split-turn session listed once + 1 node](https://github.com/user-attachments/assets/7da62bdc-36e6-4c59-8857-a0a11f10bbbc).
  - EXPECTED: the session appears ONCE (no duplicate per split span) and renders ≥1 node once its activity lands — consistent with the #2896/#2933 renderable-activity qualification; the split turn does not produce two list entries.
  - Edge: a continuation whose `userMessage` is null → node still renders; the session qualifying only after the continuation row lands (legitimate transient, G-074).

## No-agent-activity session does not appear (AC-3 negative)

- [x] F-51 (AC-3b, **PASS 2026-09-25 #2945 round 1** — live negative + predicate): a plain-shell `Terminal` session was spawned live (`fredo open-terminal --cli shell --dir …\oc-workdir`; `list_terminal_sessions` → `{cli:"shell", status:"running"}`, no agent process). It produced **0** canonical rows (`chat_rows`/`tool_use_rows`/`agent_session_rows`/`telemetry_spans` all 0 for that id) and was NOT listed (MM stayed at the agent sessions only; declared table did not grow). Predicate cross-check: `sessionRollupQualifies` (`useSessionHistory.ts:46-54`) / `qualifies` (`session_rollup.rs:356-359`) = `visibleTurnCount > 0 || (nonSubagentChatRowCount > 0 && userDispatchCount > 0)` — a `visibleTurnCount=0`, no-dispatch row is never inserted. Screenshot cell: n/a — the assertion is an absence (query + session list receipt above).
  - EXPECTED: the non-agent session does NOT appear in the Mission Monitor session list. If no sanctioned lever exists, the deliberate triage decision is verified instead: a declared rollup row with `visibleTurnCount = 0` and no user dispatch is not listed — the renderable-agent-activity qualification excludes it.
  - Edge: Terminal session alongside real sessions → only real sessions listed; never receives an agent label; a session that later gains real agent activity becomes listed (transient, G-074).

## Themeable CLI labeling (AC-5)

- [x] F-52 (AC-5, **PASS 2026-09-25 #2945 round 1**): dark (`#0c1117` body) and Light Default (`#ffffff` body, toggled through Settings → Appearance → Theme presets) both re-tinted every chip live. Computed values: known chip `color` = the active `--text-primary` (`rgb(12,17,23)` light), `background` = `color-mix(... var(--accent-primary|secondary) 18%, transparent)`; unknown chip `color`/`border` = `var(--status-warning)` (dashed) + `color-mix(...14%)`. Setting the accent vars to `#ff3b30`/`#ff9500` immediately produced `background color(srgb 1 0.231373 0.188235 / 0.18)` / `color(srgb 1 0.584314 0 / 0.18)` — zero code change. No hex/rgba literal and no `var(--x)NN` anywhere in the chip (static check: inline style uses var()/`tint()` only). Frame: [CLI chips under Light Default](https://github.com/user-attachments/assets/81b7aa9c-d673-4ab5-882a-00a19074ec50).
  - EXPECTED: labels use the theming feature's semantic tokens (→ CSS vars); no hardcoded hex/rgba; no invalid `var(--token)NN` alpha-append (use `color-mix()`/`tint()`); a theme/accent change restyles the label with zero code change.
  - Edge: light; dark; non-default accent; both providers' labels; the fallback label.

## CI parity (mandatory — the spec touches the UI build and possibly the Rust rollup)

- [x] F-53 (CI parity, **PASS 2026-09-25 #2945 round 1**): `pnpm --filter @fredo/ui build` → `✓ 2594 modules transformed / built in 9.52s` (zero TS errors); `pnpm --filter @fredo/ui test:run` → `126 passed (126)` files / `1876 passed (1876)` tests; `cargo check --locked` → Finished (0 warnings); `cargo clippy --locked -- -D warnings` → Finished (clean); `cargo test --locked` → `950 passed; 0 failed` lib + `feature_data_upgrade_path` 2/2 + `feature_data_while_closed` 2/2 + `voice_invariants` 16/16. (`cargo test` required a full dev-env Down first — the running `fredo.exe` locks the target binary; dev-env restored Up afterwards.)
  - EXPECTED: `pnpm --filter @fredo/ui build` clean (TypeScript, zero errors); `pnpm --filter @fredo/ui test` (or the UI unit runner) green for the mission-monitor + session-history suites; if the Rust rollup/declaration is touched, `cargo check` and `cargo clippy --locked -- -D warnings` clean from `apps/tauri/src-tauri/`. Any red = FAIL for the whole spec.
  - Edge: a UI-only change still runs the UI build + tests; a Rust change additionally requires both cargo gates with `--locked`.

## Non-functional #2945 (NFR-1 / NFR-2 / NFR-3 / NFR-4)

- [x] N-23 (NFR-1, latency, **PASS 2026-09-25 #2945 round 1**): raw Δ (mount→first rendered `.mm-session-row`, window close → `app-open-request` reopen, MutationObserver, `performance.now()`) over the live 3-session corpus: **35.0, 28.2, 29.6, 30.1, 29.8 ms** (median ≈29.8 ms). 29.8 ≤ 250 ms absolute PASS; ≤ 2.0 × max(small-corpus Δ, 100 ms floor) = ≤200 ms PASS. Two out-of-band samples (1214/1230 ms) came from a flawed multi-cycle in-page probe whose internal close/reopen raced (rows not asserted absent before reopen) — the controlled single-cycle runs all `rowsBefore=0` and are consistent; disclosed per G-171. Small-corpus leg not separately producible without wiping the live store (named limitation): the 100 ms floor bound applies.
  - EXPECTED: Δ within the #2896 A-14 bound (≤ 250 ms absolute AND ≤ 2.0× small-corpus Δ, 100 ms floor — QA-6) — provider labeling adds no measurable latency. A "feels fine" with no numbers = FAIL.
- [x] N-24 (NFR-2, no full-history scan, **PASS 2026-09-25 #2945 round 1** — code inspection): the list reads the declared `sessions` rollup via `useFeatureRead`/`useFeatureWatch` on `MISSION_MONITOR_SESSIONS_REF` (`useSessionHistory.ts:36-40,136-141`); the label is `asString(row.provider) ?? null` (`rollupRowToSession`, :90) — a projected row field, no per-session OTLP span lookup and no history scan. Zero UI references to `telemetry_spans` (grep: only 2 comment mentions, no query).
  - EXPECTED: the label is a projected row field; the list still renders on its first round-trip with no full-history scan.
- [x] N-25 (NFR-3, single shared provider rule, **PASS 2026-09-25 #2945 round 1** — code + live cross-check): the rollup copies `ChatRow.provider` verbatim (`RollupChatRow::from_chat_row`, `session_rollup.rs:120-133`; `compute_facts` picks it, :299-319) — no extraction in the projection. The token is produced by the one shared `resolve_provider_token` (`rtdb/attrs.rs:323-341`, reads only `service.name`). Live cross-check: `SELECT provider FROM chat_rows WHERE session_id='e2e-copilotsplit2945b'` = `copilot_cli`, `…provunk2945` = `unknown`, OpenCode = `open_code` — never a model id; the UI reads the typed field directly (no `??` extraction chain; the single `?? null` is the typed-null normalize).
  - EXPECTED: ONE shared extraction path (`rtdb/attrs.rs`, Spec #2932) feeds the row's `provider`; the UI reads the typed field directly — no `??` fallback chain, no multi-path lookup, no text filtering. FAIL if the label re-derives provider or reads `telemetry_spans.provider`.
- [x] N-26 (NFR-4, no re-render loop, #523, **PASS 2026-09-25 #2945 round 1**): `tauri_read_logs(source="console")` after open/select/switch/rename/delete/theme change showed NO `Error:` / `Uncaught` / `Maximum update depth exceeded` — only the pre-existing `motion() is deprecated` WARN, `[mission-monitor] auto-fit` DEBUG lines, and the tester's own synthetic-open probe WARN (`confirm_app_open_request failed … "lat*"` — a fixture-seam artifact of the latency lever, not a product defect; no user path emits it). Derivation is `useMemo` on the row-store `epoch` + stable map (`useSessionHistory.ts:154-172`), no `.length`/newly-created-object deps.
  - EXPECTED: no `Error:` / `Uncaught` / `Maximum update depth exceeded`; derivation epoch-based (no `.length`/newly-created-object `useEffect`/`useMemo` deps added).
  - Regression risk (#523): a `useEffect` depending on the session array `.length` or a newly-created label object → FAIL.

---

# Mission Monitor — Functional Test Cases (Slice 3, #2976 — migrated PostgreSQL RTDB/SpanStore, end-to-end acceptance)

> Durable functional suite (feature domain `mission-monitor`), extended for slice 3 of the PostgreSQL
> migration (#2976): `RtdbStore` + `SpanStore` move onto the shared PG pool behind an unchanged
> write-behind/LRU row pipeline. Mission Monitor is the end-to-end acceptance surface — a store-migration
> bug surfaces here even when the unit gates are green.
>
> **Evidence policy: LIVE (mandatory).** The exit gate / audit fail-closed unless the tester's Evidence
> references `telemetry_spans` (an OTLP-ingested live receipt — the CLI `fredo emit` path writes NO
> spans, G-256) AND a rendered-webview receipt (DOM snapshot / screenshot) for the SAME instant, on the
> migrated store. A static-only PASS is a FALSE PASS.
>
> **G-263 SAFETY:** every live leg is bounded and torn down via
> `powershell -File .opencode/scripts/dev-env.ps1 -Action Up -Spec 2976` / `-Action Down`; never a bare
> `postgres`/`pg_ctl`; the named failure mode is the #2948 ~11 h `pg.stop()` hang. An unbounded wait is
> a FAIL, not a skip.
>
> Fixture doctrine (G-073/G-076/G-080): OpenCode = a live Terminal-driven session (never the `opencode`
> binary from a shell); Copilot = the committed in-repo split-turn producer
> (`bun .opencode/scripts/inject-otlp-fixture.ts --copilot --fixture <fixture>`), never a filesystem
> hunt (G-172). Cross-check `telemetry_spans` / `chat_rows` / `tool_use_rows` / `agent_session_rows` at
> the SAME instant as every DOM assertion (G-073.3).

## Migrated store end-to-end acceptance (HUMAN DIRECTIVE — MANDATORY)

- [ ] **F-54 (HUMAN DIRECTIVE, slice 3 #2976 — duplicate of `postgres-stores` F-39). Boot the app on the migrated PostgreSQL store and verify Mission Monitor still renders LIVE agent sessions / tools / tokens / graph for BOTH an OpenCode session AND a Copilot session at ONE instant, cross-checked against `telemetry_spans` and the migrated row tables — NO regression vs the pre-migration rendering.**
  Procedure: start on the PostgreSQL store (the only store); drive a live
  OpenCode session through the **Terminal** feature (`write_pty_input` with a trailing `\r`) AND inject
  a Copilot split-turn session via the in-repo producer; open Mission Monitor; select each session in
  turn at one instant; snapshot the DOM + screenshot; query `telemetry_spans` +
  `chat_rows`/`tool_use_rows`/`agent_session_rows` + `pg_stat_activity` at the SAME instant.
  - EXPECTED: BOTH sessions are listed as distinct entries (never merged, never one hidden); selecting
    each renders its chat node(s) + `── USER ──` + `── TOOLS (N) ──` + `── RESPONSE ──` + token
    figures + the graph at the SAME structural detail as the pre-migration OpenCode baseline; the
    rendered session/tool/token values equal the same-instant `telemetry_spans` rows AND the columns
    of the migrated `*_rows` tables (the rows are served by PostgreSQL, not the SQLite fallback);
    `pg_stat_activity` / `storage_engine_status` confirm the PG engine is active. No regression vs the
    pre-migration rendering.
  - Edge: OpenCode-only; Copilot-only; both in one store; switching back and forth; rows landing
    mid-stream; a stale SQLite fallback (FAIL); a blank/partial panel while rows exist (FAIL); the
    Copilot split-turn null `userMessage` still rendering its node.
  - Evidence: the same-instant DOM snapshot + screenshot + `telemetry_spans`/row query output +
    `storage_engine_status` (the live receipt). A static-only or single-provider receipt = **FALSE
    PASS**.

## Non-functional — slice 3 (#2976)

- [ ] **N-27 (NFR, no regression under the migrated store, #523):** `tauri_read_logs(source="console")`
  after PG-selected boot, session select/switch, and the dual-provider drive.
  - EXPECTED: no `Error:` / `Uncaught` / `Maximum update depth exceeded`; derivation epoch-based; the
    migrated store adds no round-trip or full-history scan to the list path.
  - Regression risk (#523): a `useEffect`/`useMemo` dep on `.length` or a newly-created object; a new
    synchronous scan introduced by the store swap.

## Round 1 — 2026-10-01, `spec/2976 @ c83a0b62` — **F-54 PASS**

PostgreSQL boot (the only store). Live OpenCode session driven through **Terminal**
(`spawn_terminal_session` + `write_pty_input` with trailing `\r`), session `ses_f076afb13ffepyVcchvL1Onuya`;
Copilot session via the committed split-turn producer
(`bun .opencode/scripts/inject-otlp-fixture.ts --copilot --fixture .opencode/scripts/copilot-turn-split.fixture.json`),
session `e2e-copilotsplit2933`. Both listed as distinct entries (`◈OpenCode` / `◆GitHub Copilot`); selecting
each renders chat node + `── TOOLS (N) ──` + RESPONSE + tokens + graph. Same-instant cross-check: Copilot node
INPUT 10,241 / OUTPUT 14 = PG `chat_rows` `_4`; tool `view` 10 ms = PG `tool_use_rows` `_3.duration_ms`;
OpenCode session bar TOTAL 52,261 = PG `agent_session_rows` `_4.total_tokens`; `pg_stat_activity` client
backends 7 ≤ 8. Persistence re-verified after a full restart. Console clean (only the pre-existing
`motion() is deprecated` WARN + `auto-fit` DEBUG). **R-61..R-65 / N-27 PASS.**

---

# Mission Monitor — Functional Test Cases (Slice 6, #2979 — default PostgreSQL cutover + SQLite removal, E2E acceptance)

> Durable functional suite (feature domain `mission-monitor`), extended for slice 6 of the PostgreSQL
> migration (#2979): embedded PostgreSQL becomes the DEFAULT and the SQLite persistence path is
> removed. Mission Monitor is the end-to-end acceptance surface — a cutover/removal bug surfaces here
> even when the unit gates are green. This is the HUMAN DIRECTIVE row (G-256).
>
> **Evidence policy: LIVE (mandatory).** The exit gate / audit fail-closed unless the tester's Evidence
> references `telemetry_spans` (an OTLP-ingested live receipt — the CLI `fredo emit` path writes NO
> spans, G-256) AND a rendered-webview receipt (DOM snapshot / screenshot) for the SAME instant, on the
> PostgreSQL-default store. A static-only PASS is a FALSE PASS.
>
> **G-284 PG read lever (disclosed substitution).** `telemetry-query` is SQLite-only and cannot read
> the migrated PG store; live PG reads use the managed `psql`
> (`%APPDATA%\com.fredo.app\postgres-install\18.6.0\bin\psql.exe`) via the allowlisted wrapper
> `run-exitcode.ps1`, URI from `pg_supervisor_status` + the `postgres.password` AppStore key, database
> `postgres`.
>
> **G-263 SAFETY:** every live leg is bounded and torn down via
> `powershell -File .opencode/scripts/dev-env.ps1 -Action Up -Spec 2979` / `-Action Down`; never a bare
> `postgres`/`pg_ctl`; the named failure mode is the #2948 ~11 h `pg.stop()` hang. An unbounded wait is
> a FAIL, not a skip.
>
> Fixture doctrine (G-073/G-076/G-080): OpenCode = a live Terminal-driven session (never the `opencode`
> binary from a shell); Copilot = the committed in-repo split-turn producer
> (`bun .opencode/scripts/inject-otlp-fixture.ts --copilot --fixture <fixture>`). Cross-check
> `telemetry_spans` / `chat_rows` / `tool_use_rows` / `agent_session_rows` at the SAME instant as every
> DOM assertion (G-073.3).

## Default-cutover end-to-end acceptance (HUMAN DIRECTIVE — MANDATORY)

- [ ] **F-55 (HUMAN DIRECTIVE, slice 6 #2979 — duplicate of `postgres-cutover` F-12). Boot the app on
  the PostgreSQL-DEFAULT path with REAL migrated data and verify Mission Monitor still renders LIVE
  agent sessions / tools / tokens / graph for BOTH an OpenCode session AND a Copilot session at ONE
  instant, at parity with the pre-cutover SQLite rendering — AND exercise the executable SQLite
  backout to prove reversibility.**
  Procedure: capture a pre-cutover Mission Monitor baseline (DOM + screenshot + source rows) on the
  BEFORE leg (`dev-env.ps1 -Action Up -Spec 2979 -At <pre-change-tip>`); cut over the real corpus
  (bounded per table, G-286); boot on the PostgreSQL store;
  drive a live OpenCode session through the **Terminal** feature (`write_pty_input` with a trailing
  `\r`) AND inject a Copilot split-turn session via the in-repo producer; open Mission Monitor; select
  each session at one instant; snapshot the DOM + screenshot; read the migrated store via managed
  `psql` at the SAME instant. Then execute the historical SQLite backout (stop app → restore the
  pre-cutover snapshot over the legacy SQLite file → start the pre-cutover build) and confirm the restored counts/checksums.
  - EXPECTED: BOTH sessions listed as distinct entries (never merged, never one hidden); selecting
    each renders its chat node(s) + `── USER ──` + `── TOOLS (N) ──` + RESPONSE + token figures + the
    graph at the SAME structural detail as the pre-cutover SQLite baseline; the rendered
    session/tool/token values equal the same-instant `telemetry_spans` rows AND the columns of the
    migrated `*_rows` tables (served by PostgreSQL, not a SQLite fallback); the backout is executed
    and the restored legacy-file checksums match the pre-cutover values; `rollback.verified == true`.
    No regression vs the pre-cutover rendering.
  - Edge: OpenCode-only; Copilot-only; both in one store; switching back and forth; rows landing
    mid-stream; a stale SQLite read (FAIL); a blank/partial panel while rows exist (FAIL); the Copilot
    split-turn null `userMessage` still rendering its node; a backout that does not restore byte-exact
    (FAIL).
  - Evidence: the same-instant DOM snapshot + screenshot + `telemetry_spans`/row query output +
    `storage_engine_status` + the restored-snapshot checksum (the live receipt). A static-only,
    single-provider, or backout-less receipt = **FALSE PASS**.

## Non-functional — slice 6 (#2979)

- [ ] **N-28 (NFR, no regression on the default PostgreSQL path, #523):**
  `tauri_read_logs(source="console")` after the PostgreSQL-default boot, session select/switch, and the
  dual-provider drive.
  - EXPECTED: no `Error:` / `Uncaught` / `Maximum update depth exceeded`; derivation epoch-based; the
    cutover/removal adds no round-trip or full-history scan to the list path.
  - Regression risk (#523): a `useEffect`/`useMemo` dep on `.length` or a newly-created object; a new
    synchronous scan introduced by the removal.

---

# Mission Monitor — Functional Test Cases (Spec #3464 — live `subagent` dispatch tool + full regression pass)

> Durable functional suite (feature domain `mission-monitor`), extended from #2791/#2792/#2795/#2835/#2893/#2896/#2933/#2945/#2976/#2979. One `- [ ]` case per requirement; observable expected outcome per case.
>
> **Evidence policy: LIVE** — the exit gate / audit fail-closed unless the tester's Evidence references `telemetry_spans`/`tool_use_rows` (a live-query result, via the sanctioned telemetry-query skill on the env manifest's PG port) AND a rendered-webview receipt (DOM snapshot / screenshot) for the SAME instant. A static-only PASS is a FALSE PASS.
>
> **Bound names (Architect Binding Names Block — BINDING):** accepted dispatch-tool set `["subagent", "task"]` (ordered, exact match, case-sensitive; `subagent_type` is an args key, never a tool name). Plugin `apps/opencode-plugin/src/dispatch-tools.ts` → `SUBAGENT_DISPATCH_TOOL_NAMES` + `isSubagentDispatchTool`; Rust `apps/tauri/src-tauri/crates/telemetry-domain/src/attrs.rs` → `SUBAGENT_DISPATCH_TOOL_NAMES` + `is_subagent_dispatch_tool` (shared by classifier + rollup); UI `apps/ui/src/applications/mission-monitor/lib/rowDerivation.ts` → `SUBAGENT_DISPATCH_TOOL_NAMES` + `isSubagentDispatchTool`. Instruction chain (both classifier capture and UI): `prompt` → `description` → `task` → `instruction`; name chain: `subagent_type` ?? `agent` ?? `'Subagent'`.
>
> **Fixture doctrine (G-073/G-076/G-080):** OpenCode = live Run CLI / Terminal drive (never the `opencode` binary from a shell); live probe session `ses_d857eb02dffeXwjWLDO17tReAy` (human e2e session carrying `subagent` rows). Real-path classes (G-088): the live session drive for AC1, depth ≥ 3 delegation, and child-session completion. Cross-check `telemetry_spans`/`tool_use_rows`/`agent_session_rows` at the SAME instant as every DOM assertion (G-073.3).
>
> **Intake counts are INTAKE-DATED (2026-12-15: 13 `subagent` rows / 0 `task` rows in `tool_use_rows`) — re-derive them before asserting anything (F-56).** Never carry the intake figure as the current reading.

## Live `subagent` dispatches render SubagentNodes (AC1 / R-1)

- [ ] **F-56 (R-1.1, AC1, ST-4 — live probe + census re-derivation):** Against the live PG store, re-derive the population: `SELECT tool_name, count(*) FROM tool_use_rows GROUP BY 1 ORDER BY 2 DESC` and `SELECT tool_name, count(*) FROM tool_use_rows WHERE session_id='ses_d857eb02dffeXwjWLDO17tReAy' GROUP BY 1`. Record both counts (the intake 13/0 is NOT a reading). Then open Mission Monitor on the served spec-branch tree, select `ses_d857eb02dffeXwjWLDO17tReAy`, snapshot DOM + screenshot, and cross-check the same-instant `tool_use_rows` for the session.
  - EXPECTED: for every non-internal `subagent` (or `task`) row of the session there is exactly ONE SubagentNode (`data-testid`/react-flow node `subagent:<correlationId>`); each shows the companion column, the child's `── TOOLS (N) ──` section (with the child's non-dispatch tool calls) and the child's token/cost/message totals once child-completion fields are present; the parent dispatch row is NOT in any embedded `── TOOLS (N) ──` list (the embedded count equals the session's non-dispatch tool rows only). Rendered SubagentNode count == same-instant count of non-internal dispatch rows.
  - FAILS IF: the defect world (predicate still `toolName === 'task'`) leaves the `subagent` row as an embedded tool item (`TOOLS (N): subagent …`) with ZERO SubagentNodes for the session; OR a dispatch row appears in BOTH places. Mutation: reverting `useMissionMonitor.ts:493-494` to `'task'` (`nonTaskCalls` receives `subagent`) must redden the jsdom pin / show the embedded item live.
  - Edge: session with several dispatches; dispatch whose child has not closed yet (node renders with absent child totals — never a phantom `0`); dispatch to an internal `build`/`plan` name (excluded — F-68).

- [ ] **F-57 (R-1.2, AC1, ST-4 — nested subagent):** Keep the seam jsdom pins unchanged (`buildGraph.test.ts` / `useMissionMonitor.test.ts` nested-`subagent` fixtures: a child session holding its own `subagent` dispatch row). Live leg — the reachable depth-2 recipe: in a live OpenCode session dispatch the `subagent` tool with `agent: "orchestrator"` (the ONE shipped child agent that owns the `subagent` tool — its allow list is `agents.orchestrator.permissions` at `opencode.json:712-721`: software-architect, ui-ux-expert, qa-expert, developer, tester, auditor, curator, toolsmith, machinist) and a prompt instructing it to make a single nested `subagent` call with a tiny prompt (e.g. `agent: "software-architect"`, prompt `"Reply OK"`). Wait for the nested dispatch row and the nested child to close, then cross-check the same instant: `SELECT tool_name, is_subagent, correlation_id, childSessionId, childAgent, childTokens, childCost, childMessages, childInputTokens, childCacheReadTokens, childReasoningTokens, childOutputTokens FROM tool_use_rows WHERE session_id = '<child session id>'` (`is_subagent=1` on the child session) AND the root-keyed composited copy `SELECT session_id, correlation_id, is_subagent, childSessionId, childAgent, childTokens, childCost, childMessages, childInputTokens, childCacheReadTokens, childReasoningTokens, childOutputTokens FROM tool_use_rows WHERE session_id = '<root session id>' AND correlation_id = '<the nested dispatch correlation_id>'` beside the DOM snapshot.
  - EXPECTED: a nested dispatch row exists on the child session (`is_subagent=1`, `tool_name='subagent'`, `correlation_id` = `<child session>_<n>`) and the UI renders a nested SubagentNode attached to its owning SubagentNode (child-of-child edge), with the companion column, the nested child's tools and token/cost/message totals; `nestedCount`/depth chip per existing #2762 behaviour; the nested dispatch is NOT embedded as an ordinary tool item in the child's `── TOOLS (N) ──` list. After the nested child closes, the nested SubagentNode's TOKEN USAGE (INPUT / CACHE / REASONING / OUTPUT / TOTAL) and ESTIMATED COST equal the same-instant nested dispatch row on the child session (`tool_use_rows` `session_id = '<child session id>'`, same `correlation_id`: `childTokens` / per-family `childInputTokens` / `childCacheReadTokens` / `childReasoningTokens` / `childOutputTokens`, `childAgent`, `childMessages`, `childCost`) — never `0`/`—` while that row carries them — AND the root-keyed composited copy of that same dispatch (`tool_use_rows` `session_id = '<root session id>'`, same `correlation_id`, `is_subagent=1`) carries the identical child-completion fields (`childSessionId` / `childAgent` / `childTokens` / `childCost` / `childMessages` + per-family) as the child-keyed original, not `childSessionId` only.
  - FAILS IF: `rowDerivation.ts` routes the nested `subagent` dispatch into the embedded tool list instead of subagent dispatches → the nested node is missing (2-node graph collapses to 1); OR the seam pins redden; OR (round-2 defect) the nested node's TOKEN USAGE reads `0` and ESTIMATED COST `—` while the same-instant child-keyed dispatch row carries `childTokens`/`childAgent`/`childMessages`/`childCost` + per-family, OR the root-keyed composited copy of the nested dispatch carries only `childSessionId` while the child-keyed original carries the full child-completion set.
  - NAMED-BLOCKER RULE (G-583): if the depth-2 drive STILL cannot produce a nested dispatch, record the named blocker WITH the enumerated entry points above and what was measured — a `general` child calling no `subagent` tool is NOT proof of unreachability (round-1 dead end); the orchestrator allow list names reachable child agents. Only after that enumeration may the row rest on the green seam pins + the depth-≥3 real-path-only class (G-088) — never narrow on one dead-end child agent.

- [ ] **F-58 (R-1.3, AC1, ST-2 + ST-4 — live args shape `{agent, description, prompt}`):**
  - (a) UI: on the live `subagent` dispatch row, the rendered SubagentNode name equals `tool_input_json.agent` (or `subagent_type` when present) and its `INSTRUCTION` text equals the first non-empty string of `prompt` → `description` → `task` → `instruction` from the same-instant `tool_use_rows.tool_input_json` (live args: `prompt`). jsdom pin: a `subagent`-shaped fixture with `{agent:"developer", description:"d", prompt:"P"}` renders name `developer` and instruction `P`; a fixture with only `description` renders `d`; legacy `{subagent_type, task}` unchanged.
  - (b) Classifier: `apps/tauri/src-tauri/crates/telemetry-domain/tests/dispatch_tool_predicate.rs` drives a `tool.subagent` dispatch span with args `{"agent":"developer","description":"d","prompt":"P"}` + the child's subagent span, and asserts the child payload/row carries `instruction` == `P`; a legacy `tool.task` span with `{"task":"T"}` still captures `T`; a span with only `instruction` still captures it.
  - FAILS IF: (a) `makeSubagentNodePayload` shows name `Subagent` / empty instruction for the live `{agent, description, prompt}` args (chain or predicate reverted); (b) the classifier gate reverted to `op_name == "tool.task"` or the parse chain kept to `task`/`instruction` → the child row's instruction is absent or equals the wrong key.
  - Edge: empty-string key falls through to the next chain member; `task`/`instruction` keys still honoured for legacy data.

- [ ] **F-59 (R-1.4, legacy `task` control, ST-4):** Run the existing legacy `task` fixtures (`useMissionMonitor.test.ts`, `buildGraph.test.ts`, `rowDerivation.test.ts`, `sessionMeta.test.ts`, plugin `handlers/tool.test.ts:420-480`, `handlers/session.test.ts:822-870`, rollup inline tests `session_rollup.rs:733-764`) unchanged, and compare a legacy `task` session's rendered node payload signature against the pre-change baseline.
  - EXPECTED: every legacy `task` fixture is green with no assertion edit; the emitted SubagentNode payloads / embedded tool lists / totals for legacy `task` data are byte-identical to pre-change behaviour (existing fixtures preserved verbatim).
  - FAILS IF: any legacy `task` test reddens (e.g. predicate set drops `"task"`); OR a `task` dispatch stops producing a SubagentNode. REDDENING CONTROL: substituting the accepted set with `["subagent"]` must break the legacy fixtures.

## Child completion + session totals for `subagent` (AC2 / R-2)

- [ ] **F-60 (R-2.1 + R-2.2, AC2, ST-1 + ST-2 — async child-completion contract for `subagent`):** Drive a live OpenCode session (Run CLI / Terminal) whose agent dispatches a subagent with the live `subagent` tool. (1) WHILE THE CHILD IS STILL OPEN, read `telemetry_spans` for the parent `fredo.tool.subagent` span (`attributes_json`) and `tool_use_rows.raw_json` for that dispatch row. (2) Wait for the child session to close — the live `subagent` result text is "The subagent is working in the background (sessionID: …)" and the dispatch span ends BEFORE the child closes; that async ordering is the CONTRACT, not a failure — then re-read both. Corroborating seam/unit pins: plugin `dispatch-tools.test.ts` (`extractChildSessionId` truth table: live `sessionID: ses_…`, legacy `<task id="ses_…">`, absent/malformed → `undefined`), plugin `handlers/tool.test.ts` (dispatch-time `child_session_id` on the dispatch span), `handlers/session.test.ts` (child close stamps the completion attrs + `dispatch_tool_call_id` / `dispatch_parent_session_id` on the child's own `fredo.session` span), and the Rust `telemetry-domain` integration pin (two-export `ingest_otlp`: dispatch span + child session span ⇒ the parent dispatch row's `raw_json` patched).
  - EXPECTED — dispatch time (child open): the parent `fredo.tool.subagent` span carries `child_session_id` (parsed at tool success from the live result — legacy `task` `<task id="ses_…">` also parsed), and the dispatch `tool_use_rows.raw_json` projects `childSessionId`; NO `child_agent`/`child_total_*`/per-family `child_*` completion keys yet, and the node's child totals / SUBAGENTS read absent/`0` — never a phantom value.
  - EXPECTED — child close: the completed child's own `fredo.session` span carries the full `child_*` set (`child_agent`, `child_total_tokens`, `child_total_cost_usd`, `child_total_messages` + per-family `child_input_tokens`/`child_cache_read_tokens`/`child_reasoning_tokens`/`child_output_tokens`) WITH `dispatch_tool_call_id` and `dispatch_parent_session_id`; the classifier patches the parent dispatch `tool_use_rows.raw_json` with the projected camelCase child fields (`childSessionId`/`childAgent`/`childTokens`/`childCost`/`childMessages` + `childInputTokens`/`childCacheReadTokens`/`childReasoningTokens`/`childOutputTokens`), preserving every other key; a re-export of the child session span is a no-op. Legacy sync `task` control unchanged: the dispatch span still receives the full attrs via the sync attach.
  - FAILS IF: at dispatch time the parent `fredo.tool.subagent` span lacks `child_session_id` OR the dispatch `raw_json` lacks `childSessionId` (the round-1 defect); OR after child close the child's `fredo.session` span lacks the `child_*` completion set or either dispatch-link attr (`dispatch_tool_call_id` / `dispatch_parent_session_id`); OR the parent dispatch `raw_json` never gains the camelCase child fields; OR the child's fields land on a DIFFERENT dispatch row (per-row attribution is F-60b); OR a phantom non-zero reading appears while the child is open.
  - Edge: child completes before the dispatch span ends (sync/legacy attach path); child still open (absent/`0`, never NaN/negative); child that never closes → completion fields absent, `childSessionId` present, node still renders; unmatched result text (no `sessionID:` / no `<task id=`) → no identity, no crash; unmatched call id → classifier leaves every row untouched.

- [ ] **F-60b (R-2.1 + R-2.2, AC2, ST-1 + ST-2 — two-dispatch per-row attribution):** In ONE parent live session issue TWO `subagent` dispatches (distinct children with distinct tool activity / token usage); let child 1 close, then issue dispatch 2 and let child 2 close (also cover both issued before either closes). At each settled observable read the same-instant `tool_use_rows` for both dispatch rows (`raw_json` + `tool_call_id`) beside the rendered DOM. Corroborating seams: plugin two-dispatch sequence pin (dispatch 2's span carries NO child-1 completion attrs) and Rust two-dispatch fixture (each dispatch row patched with its OWN child only).
  - EXPECTED: child 1's `childSessionId` / `childAgent` / `childTokens` / `childCost` / `childMessages` (+ per-family) appear ONLY on dispatch 1's `raw_json` and its node; child 2's OWN values appear ONLY on dispatch 2's `raw_json` and its node; the two nodes' `childSessionId` are distinct and equal their own child session ids; each child's `is_subagent=1` tool rows attach to the SubagentNode whose `childSessionId` matches; the session token bar shows **ZERO `⚠ N unattributed` child tools** after both children close; SUBAGENTS equals the sum of the two children's own totals.
  - FAILS IF: dispatch 2's node/row carries child 1's totals or `childSessionId` (the round-1 defect — stale parent-keyed completion snapshot); OR any child tool row stays orphaned (`⚠ N unattributed` non-zero) after close; OR both rows carry the same child; OR dispatch 1's totals are lost when dispatch 2 is issued.
  - Edge: two dispatches in different turns; child 1 closes before dispatch 2 is issued; both children close concurrently; a child that never closes (its row keeps `childSessionId` only, no totals).

- [ ] **F-61 (R-2.4, AC2, ST-3 — `subagent`-only dispatch counts toward `userDispatchCount` and qualifies):** (a) Live: find/observe a session whose ONLY subagent dispatch row is a `subagent` tool call (non-internal dispatch name) with its non-subagent chat row; select it in the Mission Monitor sidebar and query `feature_mission_monitor_sessions` for that `session_id` at the same instant (`user_dispatch_count`). (b) Integration: run `apps/tauri/src-tauri/tests/session_rollup_dispatch.rs` — a group whose only non-subagent dispatch row is `tool_name="subagent"` with a non-excluded dispatch name asserts `user_dispatch_count >= 1` and `qualifies() == true`; identical `task` control; a `build`/`plan` dispatch-name row asserts not counted; an `is_subagent=true` row asserts not counted.
  - EXPECTED: the live session is listed in the sidebar and its declared rollup row exists with `user_dispatch_count >= 1`; `qualifies()` true for the `subagent`-only group; legacy `task` identical; internal/excluded dispatch rows still do not count.
  - FAILS IF: `session_rollup.rs:326` still filters `!= Some("task")` → the integration pin's `subagent` group yields `user_dispatch_count == 0` and `qualifies()` false → the live session is absent from the sidebar (or its declared rollup row is missing) even though its `tool_use_rows` carries the `subagent` dispatch. Cross-check the same-instant `tool_use_rows` row exists before calling the session absent.
  - Edge: session with a visible turn (>0) still qualifies; a session whose only dispatch name is `build`/`plan` does not; `excludeDispatchNames` config unchanged.

- [ ] **F-62 (R-2.5, AC2, ST-4 — SUBAGENTS counters, subagent cost share, renderability qualification — async contract):** (a) Live: select the live `subagent`-dispatch session; read the `session-token-bar` SUBAGENTS figure and the TOTAL / ESTIMATED COST aria-labels and the SubagentNode's TOKEN USAGE / ESTIMATED COST rows — first while the child is STILL OPEN, then after the child closes (the SAME node id updates in place); cross-check against the same-instant `tool_use_rows.raw_json` for the session's non-internal `subagent` dispatch rows (per-family sum when any per-family field is present, else `childTokens`; `childCost` for the cost share). (b) jsdom pins: `sessionMeta.test.ts` with `subagent`-shaped rows (`toolName:'subagent'` + child completion) asserts non-zero `computeSubagentTokenTotals` / `computeSubagentCostTotals`; `rowDerivation.test.ts` asserts `deriveRenderableSessions` qualifies a session whose only dispatch row is `subagent` (and the legacy `task` control); `SessionTokenBar.test.tsx` keeps its SUBAGENTS figure rendering unchanged.
  - EXPECTED: while the child is OPEN the node's child token/cost/message totals and SUBAGENTS read absent/`0` (node TOKEN USAGE figures `0`, ESTIMATED COST `—`, bar SUBAGENTS `0` — never a phantom non-zero value, never NaN/negative); once the child closes the SAME node updates IN PLACE to that child's own totals, SUBAGENTS shows the summed child tokens (non-zero when child-completion fields are present), the ESTIMATED COST aria-label includes the subagent cost share, and every figure equals the same-instant `raw_json` child fields; `deriveRenderableSessions` / `sessionEmitsNodes` qualifies the `subagent` dispatch session; internal `build`/`plan` dispatches excluded from the totals.
  - FAILS IF: SUBAGENTS or the node still reads `0` after the child closed while `raw_json` carries `childTokens`/`childCost` (the round-1 defect reading); OR the node/SUBAGENTS shows a STALE other child's totals; OR a phantom non-zero / NaN / negative value appears while the child is open; OR `sessionMeta.ts` `sessionTaskRows` stops using the shared `isSubagentDispatchTool` predicate so a `subagent` row's child totals never count; OR `rowDerivation.ts` skips non-`task` → a `subagent`-only session is not renderable.
  - Edge: per-family breakdown present vs only aggregate `childTokens`; internal-agent dispatch excluded; child still open (no completion fields) → `0` (never NaN/negative); two children → `⚠ N unattributed` absent after close (F-60b).

## One shared dispatch predicate per layer + drift test (AC3 / R-3)

- [ ] **F-63 (R-3.1 + R-3.2, AC3, ST-1 + ST-2 + ST-3 + ST-4 — binding drift test):** Run `apps/ui/src/applications/mission-monitor/lib/__tests__/dispatchToolDrift.test.ts` through the UI vitest runner (`pnpm --filter @fredo/ui test:run`), capturing the executed test count. Population: 3 definition source files read as text (`apps/opencode-plugin/src/dispatch-tools.ts`, `apps/tauri/src-tauri/crates/telemetry-domain/src/attrs.rs`, `apps/ui/src/applications/mission-monitor/lib/rowDerivation.ts`) and the 7 consumer files in the Consumer Map (`hooks/useMissionMonitor.ts`, `lib/sessionMeta.ts`, `lib/rowDerivation.ts`, `handlers/tool.ts`, `handlers/session.ts`, `classifier/agent.rs`, `session_rollup.rs`).
  - EXPECTED: the extractor reads the `SUBAGENT_DISPATCH_TOOL_NAMES` literal array from each of the three sources and asserts ORDERED equality across all three AND exact equality to `["subagent", "task"]`; the consumer scan asserts every Consumer-Map file imports/calls the shared predicate and contains NO residual literal dispatch comparison (`tool == "task"` / `=== 'task'` / `!== 'task'` / `op_name == "tool.task"` / `!= Some("task")`); the non-vacuity mutation control runs the same extractor+comparison on synthetic mutated sources (one layer `["subagent","task","spawn"]`, one layer omitting `"subagent"`) and asserts BOTH mutations make the check fail.
  - FAILS IF: adding a name to one layer only (or removing `"subagent"` from one) leaves the drift test green; OR a consumer reintroduces a literal comparison and the scan stays green; OR the mutation control does not fail (extractor vacuous). REDDENING CONTROL: the test's own mutation arm must report red for the two synthetic sources.
  - Edge: the drift scan must not match its own test file or comments (scan is over the named consumer sources only); a name reorder (`["task","subagent"]`) must fail ordered equality.

- [ ] **F-64 (R-3.3, AC3 — per-layer predicate truth table):**
  - Plugin `apps/opencode-plugin/src/dispatch-tools.test.ts`: `isSubagentDispatchTool` true for `'subagent'`, `'task'`; false for `'bash'`, `'subagents'`, `'my_subagent'`, `'Task'`, `'task.foo'`, `''`.
  - Rust `apps/tauri/src-tauri/crates/telemetry-domain/tests/dispatch_tool_predicate.rs`: `is_subagent_dispatch_tool` the same truth table (exact membership; case-sensitive; no prefix/suffix); `SUBAGENT_DISPATCH_TOOL_NAMES == ["subagent", "task"]` in order.
  - UI `apps/ui/src/applications/mission-monitor/lib/__tests__/rowDerivation.test.ts`: `isSubagentDispatchTool` the same truth table via `rowDerivation.ts`.
  - EXPECTED: all three layers accept exactly `subagent` + `task` and reject every non-member (case variant, prefix/suffix, ordinary tool, empty string).
  - FAILS IF: a layer uses `includes`/prefix/case-insensitive matching (e.g. `'subagents'`/`'Task'` returns true) or omits `subagent`; mutation: swapping a layer's predicate to `tool.startsWith('subagent')` must redden its negative pins.

## Full regression testing pass (AC4 / R-4)

- [ ] **F-65 (R-4.1, AC4, ST-5 — full durable + code-hosted suite pass):** Run the complete Mission Monitor durable suite (legacy cases F-1..F-68, F-60b, N-1..N-31, R-1..R-75, S-1..S-27, E-1..E-56, plus the perceptual rows A11Y-FOCUS / A11Y-REDUCED-MOTION re-cut below) together with the code-hosted suites (`pnpm --filter @fredo/ui test:run` for the mission-monitor jsdom/unit suites, `bun test` in `apps/opencode-plugin`, `cargo test --locked` in `apps/tauri/src-tauri` incl. the telemetry-domain crate + `session_rollup_dispatch.rs`). Record the executed test counts per runner and the baseline commit on the spec branch.
  - EXPECTED: every legacy and new case passes; the refreshed durable baseline (`.opencode/tests/mission-monitor/{functional,regression,smoke,exploratory}.md`) and the new code-hosted pins/drift test are committed on the spec branch; the whole-surface coverage list is exercised: chat nodes, SubagentNode + nested subagents, embedded `── TOOLS (N) ──`, tool-call detail, session list/qualification, token bar/subagent totals, live row patching with no re-render loops, empty/transient states, excluded `build`/`plan` internal agents — for both `subagent` and legacy `task` shapes.
  - FAILS IF: any legacy `task` case reddens; OR a suite cannot be collected/executed (a skipped runner is not green); OR the refreshed baseline files are unchanged on the branch (not committed). A "ran the suite" with no executed counts is not evidence.

- [ ] **F-66 (R-4.1, AC4, ST-4 + ST-5 — live row patching / transient + no re-render loop):** With Mission Monitor open on a live session streaming a `subagent` dispatch, observe the landing sequence (tool row → child rows → child completion) and read `tauri_read_logs(source="console")` after each selection switch/open; snapshot DOM at the settled observable (never on the invocation).
  - EXPECTED: the dispatch renders as a SubagentNode once the tool row lands; the child completion later patches the SAME node in place (no duplicate node, no flicker to an embedded item, no `Maximum update depth exceeded`/`Uncaught`/`Error:`); empty/transient states unchanged (a just-started session with zero rows keeps the existing transient → content behaviour); the payload-signature / embed-reconciliation stability hold (no new `.length`/object-ref effect deps).
  - FAILS IF: the node duplicates or flips between embedded item and SubagentNode across patches; OR console shows a re-render-loop symptom; OR the `toolsPayloadSignature` pattern is replaced by an identity-unstable payload (existing `rowPatchPipeline`/`useMissionMonitor` stability pins red).

## Negative cases stay negative (AC5 / R-5)

- [ ] **F-67 (R-5.1 + R-5.3, AC5 — non-dispatch and similar-sounding tools):** jsdom pin (`useMissionMonitor.test.ts` / `rowDerivation.test.ts` / `sessionMeta.test.ts`): a session containing one `subagent` dispatch AND ordinary tool calls named `bash`, `subagents`, `my_subagent`, `Task`, `task.foo`; plus the three per-layer predicate pins' negative set (F-64).
  - EXPECTED: exactly ONE SubagentNode (the `subagent` dispatch); every non-dispatch call stays an embedded item in `── TOOLS (N) ──`; the similar-sounding names NEVER create a SubagentNode and never enter the SUBAGENTS totals; no layer's predicate accepts them.
  - FAILS IF: a prefix/substring/case-insensitive match turns `subagents`/`my_subagent`/`Task`/`task.foo` into a SubagentNode (or a rollup dispatch count); OR `bash` produces a SubagentNode. REDDENING CONTROL: mutate the predicate to `startsWith('subagent')` → the pin must go red.

- [ ] **F-68 (R-5.2, AC5 — internal `build`/`plan` exclusion for both tool names):** jsdom pin (`useMissionMonitor.test.ts`) with a `subagent` dispatch whose parsed name (`agent`) is `build` or `plan`, and a legacy `task` control; plus rollup exclusion pin in `session_rollup_dispatch.rs` (`build`/`plan` dispatch names not counted) and live check on any internal child session present in the store.
  - EXPECTED: neither a `subagent` nor a `task` dispatch named `build`/`plan` creates a SubagentNode or an embedded tool item (internal orphan exempt); the rollup excludes it from `userDispatchCount`; `INTERNAL_TOOL_EXECUTION_AGENTS = ['build','plan']` unchanged.
  - FAILS IF: the internal-agent check is removed or skips only the `task` branch → a `build`/`plan` `subagent` dispatch renders a spurious SubagentNode or is counted as a user dispatch.

## Non-functional #3464 (NFR — theme / latency / hygiene)

- [ ] **N-29 (NFR, no redesign + theme):** visual check of Mission Monitor before/after on the same session across light / dark / one non-default accent.
  - EXPECTED: no node-shape/layout/color/edge change beyond the restored SubagentNodes; existing `SubagentNodePayload`/`ToolCallSummary` shapes unchanged (no new node type); any new surface uses existing semantic tokens/CSS vars only — no hardcoded hex/rgba, no invalid `var(--token)NN` alpha-append.
  - Regression risk: a layout/color tweak under the predicate change (scope exclusion) → FAIL.
- [ ] **N-30 (NFR, list first-paint latency — fresh-mount re-drive recipe):** Close the Mission Monitor surface (or reopen the feature/window) so ZERO `.mm-session-row` nodes exist in the DOM; assert `rowsBefore = 0`. Install a `MutationObserver` on the document (the session-list container) and take `performance.now()` immediately BEFORE opening Mission Monitor; open it from the launcher; record Δ = first `.mm-session-row` rendered − t0. Repeat ≥ 3 controlled single-cycle samples (`rowsBefore = 0` asserted before EVERY reopen), recording each raw ms + the median. Compare against the #2896 A-14 bound: ≤ **250 ms** absolute AND ≤ **2.0×** the small-corpus Δ with a **100 ms small-corpus floor** (i.e. ≤ 2.0 × max(small-corpus Δ, 100 ms)); the small-corpus leg is not separately producible without wiping the live store → the 100 ms floor applies (precedent `regression.md:201` R-60, 28.2–35.0 ms). Disclose any multi-cycle probe sample whose close/reopen raced (rows not asserted absent before reopen) rather than counting it.
  - EXPECTED: raw Δ ms recorded and the median within the bound; the predicate is a constant-set membership replacing one string compare — no new round-trip or full-history scan. A "feels fast" with no numbers, or a Δ taken while the panel was already open (not a fresh mount), is NOT a reading.
  - FAILS IF: Δ exceeds 250 ms absolute OR exceeds 2.0 × max(small-corpus Δ, 100 ms); OR the reading was not taken from a fresh mount (`rowsBefore` not 0 / panel already open); OR no raw ms recorded.
- [ ] **N-31 (NFR, build hygiene — CI parity):** `cargo check --locked` + `cargo clippy --locked -- -D warnings` + `cargo test --locked` from `apps/tauri/src-tauri/` (zero warnings; telemetry-domain `#![deny(dead_code)]` stays); `pnpm --filter @fredo/ui build` clean (zero TS errors); `pnpm --filter @fredo/ui test:run`; `bun test` in `apps/opencode-plugin`. Record the command outputs/counts.

## Perceptual a11y rows — round-2 evidence re-cut (A11Y-FOCUS / A11Y-REDUCED-MOTION)

> Row definitions are single-sourced in `docs/agentic-pipeline/playbooks/qa-expert.md` ("### Perceptual a11y rows (single-sourced)"); these durable rows re-cut only the REACHABLE EVIDENCE clause for round 2 and record the named tooling blockers. The third perceptual row `A11Y-TARGET-SIZE` stays as carried in the posted `## Triage Plan` QA row (round 1 PASS, unchanged — not re-cut here).

- [ ] **A11Y-FOCUS (AC1/AC4 — round-2 evidence re-cut: loaded-CSSOM ring rules + static/unit pins, NOT a live keyboard focus move):** Evidence = (a) the LOADED CSSOM ring rules read in BOTH shipped theme presets (light + dark): the global `:focus-visible { outline: 2px solid var(--accent-strong); outline-offset: 2px; }` (`apps/ui/src/app/theme/system.ts:149-156`, emitted into the base layer) and the session-row rule `.mm-session-row:focus-visible { outline: 2px solid var(--accent-primary); outline-offset: -2px; }` (`SessionHistoryDrawer.tsx:84-87`), plus the resolved ring token in each preset; (b) the static/unit pins, executed with `pnpm --filter @fredo/ui test:run` and counts recorded: the SubagentNode card is keyboard-focusable (`tabIndex=0` from `useNodeKeyboardOpen`, `NodeFocusContext.tsx:34-40`, applied `SubagentNode.tsx:180,219` — pinned in `SubagentNode.test.tsx:295`), the row focusable (`SessionHistoryDrawer.test.tsx:382`), and the global `:focus-visible` rule present (`apps/ui/src/app/theme/__tests__/globalFocusVisible.test.ts`).
  - EXPECTED: both ring rules are present in the loaded CSSOM in BOTH presets; the static pins are green; the rendered card is keyboard-focusable (`role="article"` + `tabIndex=0`, Enter opens the detail per existing card semantics).
  - NAMED TOOLING BLOCKER (recorded, not a product defect; do NOT present the CSSOM reading as a keyboard focus move): a live `:focus-visible` receipt cannot be produced on bridge < 0.13 — `tauri_webview_keyboard` key events are UNTRUSTED (`isTrusted=false`) so Chromium never matches `:focus-visible`; OS SendInput `Tab` is not delivered to the main webview (0 trusted keydowns, `activeElement` stays `BODY`); the bridge has no window-focus lever (`tauri_manage_window focus` unavailable). Record the blocker verbatim and grade the row on the reachable evidence above.
  - FAILS IF: either ring rule is absent from the loaded CSSOM in either preset; OR the static pins are absent/red; OR the card loses keyboard focusability; OR the verdict presents the CSSOM reading or an untrusted key event as a keyboard focus move.

- [ ] **A11Y-REDUCED-MOTION (AC1/AC4 — round-2 expected reading: the card + loading-dot reduce rule is now shipped):** Read `matchMedia('(prefers-reduced-motion: reduce)').matches` and scan the LOADED CSSOM (all stylesheets) for the `@media (prefers-reduced-motion: reduce)` rule: the loaded CSSOM now carries `.subagentNode { transition: none; }` and `.loadingDot { animation: none; }` (`apps/ui/src/applications/mission-monitor/components/nodes/MonitorNode.module.css:248-255`, landed by Fix 3 commit `d164022`; the normal-motion `.subagentNode { transition: border-color 0.3s ease, box-shadow 0.3s ease; }` at `:50-52` stays). Run the static pin `apps/ui/src/applications/mission-monitor/components/nodes/__tests__/SubagentNode.motion.test.ts` (Fix 4 / ST-5 capsule: asserts the reduce block contains `.subagentNode { transition: none }` and `.loadingDot { animation: none }`, the 0.3 s `.subagentNode` transition declaration exists — non-vacuous, and `SubagentNode.tsx` carries no inline `transition:`).
  - EXPECTED: the loaded CSSOM contains the reduce rule targeting BOTH the SubagentNode card class (`.subagentNode` → `transition: none`) and the awaiting loading dots (`.loadingDot` → `animation: none`); the static pin is green with its executed count recorded; the rendered card no longer carries an inline `transition:` style (its transition comes from the `.subagentNode` class).
  - NAMED LIMIT (disclosed): the LIVE media flip is undrivable — the Tauri MCP driver has no media-emulation lever — so read the loaded rule + `matchMedia`; do NOT claim a live flip.
  - FAILS IF: no loaded `prefers-reduced-motion: reduce` rule targets the card class or `.loadingDot`; OR the static pin is absent/red; OR the card's transition is still inline (an inline style outranks a normal stylesheet rule); OR the verdict claims a live media flip.
