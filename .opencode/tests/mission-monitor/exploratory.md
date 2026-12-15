# Mission Monitor — Exploratory Probes (Spec #2791 — Ghost sessions)

> Unscripted edge/failure probes. A CONFIRMED finding promotes to `functional.md` as a new `F-` case (keep the origin note).

## Probes to run beyond the script

- [x] E-1 (PASS 2026-09-02 #2791): Rapidly toggle selection between a normal session and a ghost session — does the canvas ever show a stale or wrong-session graph (previously-selected session's nodes)? The screenshot must show the state the AC asserts (G-035): confirm the selected session via DOM before capture. — Selected parent (normal: ChatNode+SubagentNode) → child (ghost explanatory state) → parent (normal) — each canvas updated correctly, no stale/wrong-session graph. Confirm per-switch via DOM.
- [x] E-2 (COVERED-NOTE 2026-09-02 #2791): Open a session, then let it stream more turns while selecting — does any window render a silent blank canvas (the defect) mid-stream? Cross-check DOM + `telemetry_spans` at the same instant. — Two completed fixtures observed post-landing: content-or-explanation at every selection; no silent-blank window at the landed-rows stage (ghost renders the explanatory state, never a blank). Mid-stream streaming windows not separately observed (fixtures drove to completion before selection).
- [x] E-3 (PARTIAL 2026-09-02 #2791): Composited / multi-hop session (delegation depth ≥ 3) — does the subagent-only or re-keyed session render a silent blank? NOTE: this behavior class may not be modelable by single-copy fixtures — require a real drive / real-corpus replay (G-088) before declaring PASS/FAIL. — Single-hop subagent/composited class covered (a `task`-tool child session is listed but renders zero nodes → ghost; child composites under parent's SubagentNode). The delegation-depth-≥3 multi-hop re-key class was NOT exercised in a single drive (opencode ran tools in-session for the primary, no depth-≥3 tree spawned). REMAINS OPEN for the depth-≥3 class — a real-corpus replay of a prior depth-≥3 session is the closest decisive path; not covered this round.
- [x] E-4 (PASS 2026-09-02 #2791): High session-count list — does the session list lag or block (per-session rescan regression, NFR-1)? — 13 listed sessions rendered without visible lag; selection switches were immediate (single map pass, no per-session rescan).
- [x] E-5 (PASS 2026-09-02 #2791): Console check on every probe — any `Maximum update depth exceeded` or `Uncaught` is an environment/code defect to report in the verdict (invalidate the leg's evidence even if the visual assertion renders). — `tauri_read_logs source="console"` clean after every interaction (no Error/Uncaught/Maximum update depth).

---

# Mission Monitor — Exploratory Probes (Spec #2792 — Tool-failure reason in detail view)

> Unscripted edge/failure probes for the tool-failure-reason surface. A CONFIRMED finding promotes to `functional.md` as a new `F-` case (keep the origin note).

## Probes to run beyond the script

- [ ] E-6 (OPEN): Rapidly open/close the detail view across a failed and a succeeded tool — does the reason row ever linger on a now-selected successful call, or show a reason from a previously-selected call (stale `call` reference)? The screenshot must show the state the AC asserts; confirm the selected call via DOM before capture.
- [ ] E-7 (OPEN): A very long error message (multi-KB, many newlines, special characters) — does the reason row render within the panel without overflow and without breaking the panel layout?
- [ ] E-8 (OPEN): A session containing the failed-no-reason tool (`success:false`, empty error) — does it render the explicit absent-reason placeholder on first open AND after re-selecting the session (no silent blank, no stale "succeeded" state)?
- [ ] E-9 (OPEN): Live streaming — open the detail view for a tool still in-progress, let it complete as a failure that gains a reason — does the reason row appear without a re-render loop or a flash of a stale/blank state?
- [ ] E-10 (OPEN, confirmed finding promotes to functional): Theme/accent override — does the reason row and placeholder re-tint with the user accent (no hardcoded hex) across light/dark? A fixed non-token color is a defect (NFR-1).
- [ ] E-11 (OPEN): Open the detail view from a `build`/`plan` internal tool-execution context — is it correctly NOT surfaced as a subagent node, and does the reason still render on the parent's tool list if applicable (subagent filter regression, Spec #509)?

---

# Mission Monitor — Exploratory Probes (Spec #2795 — Ghost sessions follow-up)

> Unscripted edge/failure probes for the real-sessions-only surface. A CONFIRMED finding promotes to `functional.md` as a new `F-` case (keep the origin note).

## Probes to run beyond the script

- [ ] E-12 (OPEN): Rapidly toggle selection between a real session and a ghost-class session during the streaming window — does any window render a silent blank canvas or a stale/wrong-session graph? Confirm the selected session via DOM before capture (G-035); cross-check `telemetry_spans` at the same instant.
- [ ] E-13 (OPEN): Live streaming — select a freshly launched session, let rows land while observing: does the sidebar qualify it at the moment rows land (no ghost window), and does the canvas resolve to ≥1 node without a silent-blank at the landed-rows stage?
- [ ] E-14 (OPEN): High session-count list (many real + several row-landed-zero-node sessions) — does the sidebar list ONLY real sessions without lag/block (single shared predicate, NFR-1)? Does list qualification match graph emission at every instant (AC-3)?
- [ ] E-15 (OPEN): Composited / multi-hop (delegation depth ≥ 3) session — does the re-keyed/composited session appear as its OWN zero-node sidebar entry (which must NOT happen), or only composite under the parent? Requires a real drive / real-corpus replay (G-088); verify against real telemetry before declaring a ghost source.
- [ ] E-16 (OPEN): Console check on every probe — any `Maximum update depth exceeded` or `Uncaught` is a defect that invalidates the leg's evidence (NFR-2). `tauri_read_logs source="console"` clean after every interaction.
- [ ] E-17 (OPEN, confirmed finding promotes to functional): The deleted #2791 explanatory state's a11y — after removal does selecting a non-qualifying session (if reachable) leave a clean announce region / no broken `role="region"` with a stale "No graph content for this session" heading?

---

# Mission Monitor — Exploratory Probes (Spec #2835 — RTDB row-pipeline performance regression)

> Unscripted edge/failure probes for the perf-regression surface. A CONFIRMED finding promotes to `functional.md` as a new `F-` case (keep the origin note). Root cause is UNKNOWN — probe for the growth/flood/re-render-loop classes the ACs name.

## Probes to run beyond the script

- [ ] E-18 (OPEN): Sustained unbounded-growth probe — keep the row stream active for a long window (≥ 60s, longer if practical): does JS heap or DOM grow without bound, or plateau? Sample `performance.memory.usedJSHeapSize` every ~15s; a heap that grows proportionally to time/data and never settles is the unbounded-growth defect (suspect: unbounded live-row store). Distinguish a GC-reading dip from a real leak.
- [ ] E-19 (OPEN): Burst/large-replay — mount Mission Monitor right after a large telemetry replay (≥ 30 sessions, ≥ a few hundred rows): does first-render + replay drain stay responsive, or does the IPC `fredo-stream-event` flood / freeze the app? Watch `tauri_ipc_monitor` for max-throughput batch emission (suspect: IPC/flush batch flooding — RTDB_MAX_EMISSION_BATCH=512, coalescing, per-query replay drains) and measure first-render Δ.
- [ ] E-20 (OPEN): Rapid-switch — rapidly toggle between sessions during active streaming (and across a ghost-class and a normal session): any stale/wrong-session graph, re-render loop, or freeze? Confirm the selected session via DOM before capture (G-035); cross-check `telemetry_spans` at the same instant.
- [ ] E-21 (OPEN): Rapid feature open/close — open and close Mission Monitor repeatedly (leaving the row stream active): does the app accumulate without bound or freeze after many cycles? Checks a per-mount leak / subscription not torn down (suspect: register-before-snapshot / replay drain re-run per mount).
- [ ] E-22 (OPEN): High session-count + streaming — with many listed sessions AND a live stream: does interaction latency degrade over time (vs. staying bounded)? Measures O(n²)/per-render identity churn (suspect: O(n²)/per-render identity) rather than an outright loop.
- [ ] E-23 (OPEN): Repeated select/delete during stream — delete a session while others stream: does a re-render loop or a stale-row hit appear? Cross-check `telemetry_spans` for the deleted sessionId; persistence across mount/unmount (deleted session IDs) must survive (module-scoped state, not `useRef`).
- [ ] E-24 (OPEN): Console check on every probe — any `Maximum update depth exceeded` or `Uncaught` is a defect to report in the verdict (invalidates that leg's evidence). `tauri_read_logs source="console"` clean after every interaction.

---

# Mission Monitor — Exploratory Probes (Spec #2896 — feature-owned realtime data layer)

> Unscripted edge/failure probes for the read/watch layer + Mission Monitor migration. A CONFIRMED finding promotes to `functional.md` as a new `F-` case (keep the origin note). Real-path classes (G-088): multi-hop compositing, contested ownership, mid-switch timing — fixture-only evidence is invalid.

## Probes to run beyond the script

- [ ] E-25 (OPEN): Rapid A↔B session switching while BOTH sessions stream continuously — does any previous-session activity leak into the newly selected session's watch, or does the new watch miss a change during the switch window? Cross-check `telemetry_spans` + IPC captures at the same instant.
- [ ] E-26 (OPEN): Start a watch, then immediately (same tick) emit a mutation — is the change delivered, or lost in the register-vs-mutate race? Repeat 10×; a single loss is a delivery-guarantee defect (REQ-3).
- [ ] E-27 (OPEN): Stop a watch while a delivery for it is pending — does a post-stop delivery still arrive (stale delivery), or is it correctly discarded? Repeat across coalescing windows.
- [ ] E-28 (OPEN): Delete the currently selected session while its watch is open and it is streaming — does the watch close cleanly (no orphan subscription, no delivery for the deleted key), and does the session stay deleted across a restart (no resurrection)?
- [ ] E-29 (OPEN): Close Mission Monitor mid-stream, keep driving the live session, reopen — is any change missed while the UI was closed (NFR closed-UI correctness)? Compare reopened state vs `telemetry_spans`.
- [ ] E-30 (OPEN): Restart the app while a write is in flight — does the first read after restart show a torn/partial row presented as current, or does it settle to a consistent current value (REQ-1 no-stale/current guarantee)?
- [ ] E-31 (OPEN): Two feature scopes with the SAME table name and the SAME record key — verify zero cross-feature bleed and a named refusal on cross-namespace access (REQ-4 isolation).
- [ ] E-32 (OPEN): Field-watch isolation churn — mutate two sibling fields in alternating order across many writes; does either sibling watch ever fire spuriously (REQ-2 field isolation)? Probe (A-12): `tauri_ipc_execute_command` drives two `feature_data_watch` calls with `fields` narrowing; `tauri_ipc_monitor`/`tauri_ipc_get_captured` and the Dev Mode → Feature Data feed read the deliveries.
- [ ] E-33 (OPEN): Very large corpus (history far exceeding one replay batch) + no session selected — does the table watch stay live and responsive, and does a newly created session appear without a full-history rescan (REQ-4/REQ-5)?
- [ ] E-34 (OPEN): Console check on every probe — any `Maximum update depth exceeded` or `Uncaught` invalidates that leg's evidence (NFR-3).

---

# Mission Monitor — Exploratory Probes (Spec #2945 — multi-CLI sessions + CLI labeling)

> Unscripted edge/failure probes for the multi-CLI session list + CLI label. A CONFIRMED finding promotes to `functional.md` as a new `F-` case (keep the origin note). Real-path classes (G-088): provider re-derivation, mid-flight provider patches, and mixed-provider corpora — fixture-only evidence is invalid where the probe is about live behavior.

## Probes to run beyond the script

- [ ] E-35 (OPEN): Two sessions with the SAME `session_id` but different providers (a Copilot CLI and the plugin both emitting the same id) — does the list show one merged entry with the wrong label, two entries, or the correct attribution? Cross-check `chat_rows`/`tool_use_rows` at the same instant.
- [ ] E-36 (OPEN): A session whose provider is the fallback `unknown` at first sight and is later re-derived to a real token on a live update (Spec #2932 upgrade path) — does the label update without a flicker/blank frame, or does it stay stale? Cross-check the row's `provider` before/after.
- [ ] E-37 (OPEN): A provider token with unusual formatting reaching the label (uppercase, hyphen, underscore, whitespace, empty string) — does the label render a sane, non-blank string or surface a raw/empty value? (Reads the row's `provider`; the classifier's normalization is `rtdb-provider-attribution` E-2.)
- [x] E-38 (PASS 2026-09-25 #2945 round 1): switched selection across OpenCode → Copilot → Unknown repeatedly; after each click the header chip's `data-provider`/text matched the newly selected session (never the previous CLI's label); the list chips stayed per-row-stable. Cross-checked against the selected row's declared `provider` at the same instant.
- [ ] E-39 (OPEN): A Copilot session that later gains a `task`/subagent dispatch (if the CLI ever produces one) — does a SubagentNode appear with the same structural detail as an OpenCode subagent, and does the CLI label remain correct? (Guards the AC-1 parity claim beyond the split-turn shape.)
- [ ] E-40 (OPEN): The list at a high mixed-provider session count (many real + several `unknown` + both CLIs) — does the label derivation stay a single map pass without lag/block, and does every row show exactly one label? (NFR-1/NFR-2.)
- [x] E-41 (PASS 2026-09-25 #2945 round 1): renamed the OpenCode session (`OC-2945-LIVE-RENAME`) — the `◈OpenCode` chip stayed on the renamed row; deleted a Copilot session — the row was absorbed cleanly (no orphan/blank row, durable tombstone `["e2e-copilotsplit2945"]`), the sibling sessions' labels unaffected; no resurrection on the next read.
- [x] E-42 (PASS 2026-09-25 #2945 round 1 → promoted to F-52): both providers' labels + the fallback re-tint with the user theme/accent — dark, Light Default, and a `#ff3b30`/`#ff9500` accent override all recomputed the chips' `color-mix` values live; zero hardcoded colour. Confirmed finding; F-52 carries the evidence.
- [x] E-43 (PASS 2026-09-25 #2945 round 1): `tauri_read_logs(source="console")` after every interaction — no `Maximum update depth exceeded`, no `Uncaught`, no `Error:`. The only non-product line is the synthetic-open probe WARN (`confirm_app_open_request failed … "lat*"`), disclosed as a fixture-seam artifact of the latency lever.

---

# Mission Monitor — Exploratory Probes (Slice 3, #2976 — migrated PostgreSQL RTDB/SpanStore)

> Unscripted edge/failure probes for the migrated store behind Mission Monitor. A confirmed finding
> **promotes** to `functional.md` as a new `F-` row (keep the origin note). Real-path classes (G-088):
> sustained live streaming, write-behind overflow, and mid-switch timing — fixture-only evidence is
> invalid where the probe is about live behavior. **G-263 SAFETY:** every probe is time-bounded and torn
> down via `dev-env.ps1`; never an unbounded run.

## Probes to run beyond the script (Slice 3)

- [ ] **E-44:** While Mission Monitor is open on the migrated store, stream a live OpenCode session
  continuously and compare the panel's live updates against `telemetry_spans` at intervals — does any
  change lag/drop, or does a row-shape difference surface from PostgreSQL? Cross-check the migrated
  `chat_rows`/`tool_use_rows`/`agent_session_rows` at the same instant.
- [ ] **E-45:** With MM open, run a burst of canonical mutations via `fredo emit` — does the panel
  update live, and does the delivered batch count stay below the row count (coalescing preserved on the
  migrated store)?
- [ ] **E-46:** Switch selection rapidly between a streaming session and a static one during active
  writes — any stale/wrong-session graph or missed update introduced by the store swap?
- [ ] **E-47:** Restart the app on the migrated store (same PG data dir) and reopen MM — do all
  sessions and the current values return, with no duplicate and no reset seq visible in the rows?
- [ ] **E-48:** Induce a PG store failure (`FREDO_PG_POOL_FORCE_FAIL=1` / a corrupt `FREDO_PG_DATA_DIR`
  under `.opencode/tmp/2976/`) — does MM fail closed with a structured reason (with any legacy SQLite
  file untouched), or does it blank?
- [ ] **E-49:** A large live corpus (many sessions / rows) on the migrated store — does MM's first paint
  and interaction latency stay bounded (no full-history scan introduced by the store swap)?
- [ ] **E-50 (console):** `tauri_read_logs(source="console")` after every probe — any `Error:` /
  `Uncaught` / `Maximum update depth exceeded` invalidates that leg's evidence (#523).

---

# Mission Monitor — Exploratory Probes (Spec #3464 — live `subagent` dispatch tool + full regression pass)

> Unscripted edge/failure probes for the `subagent` dispatch-tool rename + regression pass. A CONFIRMED finding **promotes** to `functional.md` as a new `F-` row (keep the origin note). Real-path classes (G-088): live child-session completion, nested dispatch, mid-stream landing — fixture-only evidence is invalid where the probe is about live behaviour. **G-263 SAFETY:** every live probe is time-bounded and torn down via `dev-env.ps1`; never an unbounded run.

## Probes to run beyond the script (Spec #3464)

- [ ] **E-51 (future rename / similar-name drift):** feed a synthetic tool named `subagent_v2`, `Subagent`, `subagents` or `my_subagent` into the UI jsdom pin (and a `tool.subagent_v2` span into the classifier pin) — does every layer keep it as an ordinary embedded tool / reject it from dispatch counting? Then mutate ONE layer's `SUBAGENT_DISPATCH_TOOL_NAMES` to add `"spawn"` on paper and run the drift test — does it go red? (A future rename must be caught by the drift test, not silently degrade the UI.)
- [ ] **E-52 (nested dispatch mid-stream):** in a live session, let a subagent itself dispatch a subagent (`subagent` → `subagent`) while Mission Monitor is open on the root — does the nested SubagentNode appear exactly once when the nested tool row lands, without a duplicate node or a flicker to an embedded item? Cross-check `tool_use_rows` (`is_subagent=1` child rows) at the same instant.
- [ ] **E-53 (late child completion):** watch a `subagent` dispatch whose child session closes AFTER the SubagentNode already rendered — does the same node update in place with `childSessionId`/child totals (no duplicate node, no re-render loop, no phantom zero before the fields arrive)? Cross-check `tool_use_rows.raw_json` before/after; console clean.
- [ ] **E-54 (rapid select/switch between dispatch-heavy and legacy/empty sessions):** toggle selection rapidly between a session with `subagent` dispatches, a session with legacy `task` dispatches, and an empty/transient session — any stale/wrong-session graph, a dispatch item appearing in the previous session's canvas, or a re-render loop? Confirm the selected session via DOM before each capture (G-035).
- [ ] **E-55 (dispatch whose child never closes):** a `subagent` dispatch whose child session stays open / never emits a completion — does the SubagentNode still render from the dispatch-only data with its documented absent state (absent child totals, never a phantom `0`), and does the session still qualify/count? Cross-check `tool_use_rows.raw_json` for absent `child*` fields.
- [ ] **E-56 (console check on every probe):** `tauri_read_logs(source="console")` after every probe — any `Error:` / `Uncaught` / `Maximum update depth exceeded` invalidates that leg's evidence (#523).
