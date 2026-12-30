# Tester guidance — the case law behind `playbooks/tester.md`

> On-demand expansion for the Tester. The playbook carries the claim, its `G-NNN` id and a pointer
> here; this file carries the reasoning, the worked examples and the environment recipes. Each
> section is the anchor the playbook names. Nothing here overrides the playbook: when the two
> disagree, the playbook's claim governs and this file is the evidence behind it.

## verification-policy

The plan's `> Verification policy` chooses the METHOD, and the tester enforces it before any row is
driven.

- **`static`** is settled by reading the exact source, config or built artifact the plan names, plus
  the committed gate wrapper (`run-exitcode.ps1`) when an exit code is the observable. An improvised
  launch, a screenshot script, or a window-enumeration probe is not a static receipt (G-408).
- **A prove-a-negative or static-config row planned `live` is a plan defect.** The surface the AC
  declares absent is exactly the surface a live probe would need, so stop and surface the method for
  amendment instead of driving something the criterion says is not there (G-408; #3077).
- **`live`** is reserved for a runtime behaviour a user can observe. Its evidence carries a real
  `telemetry_spans` query/result or a live webview receipt; a static-only PASS is a false PASS and
  the gate rejects it.
- **A research record is checked mechanically before you verify it.** A row over a spike record or
  another research artefact is judged against the source-trust standard
  (`docs/agentic-pipeline/source-trust-standard.md`); the linter is the offline reading of its
  citation and shape half, and it names each defect it finds:
  `powershell -NoProfile -File .opencode/scripts/check-source-trust.ps1 -File <record.md>` (the
  bare `-File` spelling runs the same check). The flags, report lines, exit codes and closed
  violation-code set are the `source-trust-lint` skill
  (`.opencode/skills/source-trust-lint/SKILL.md`).
- **A `static` row this PR's own diff cannot discriminate** is recorded with the plan's literal
  disclosure `logic-verified, no discriminating run`: quote the post-change logic that carries the
  property, state why the leg is unproducible by the change, and neither upgrade it to a bare PASS
  nor fail it for want of a run the change cannot make (G-410). Where the plan binds a real CI run,
  cite the run and its final head SHA — never induce a red required check, and never open a
  throwaway PR to manufacture a leg.
- **A case you could not run live is UNVERIFIED/FAIL, never PASS.** A case with no evidence is
  never a guess.
- **A `static`-policy PASS is not a runtime certificate.** Say in the verdict which runtime
  observables you did NOT observe and which durable suite owns each, so "the words are true and
  present" is never read as "the behaviour was witnessed" (#3196: a docs-only PASS certified the
  written claims, not the tray, the close path, the login start or the second-instance hand-off).

## live-receipt

- **The CLI emit path writes no spans.** `fredo emit` routes into the RTDB row pipeline, so it can
  never satisfy a `telemetry_spans` receipt gate. When the plan names it as the receipt lever,
  substitute the drive window's REAL spans — an OTLP-ingested app action, or an active companion
  generation — and disclose the substitution rather than stalling on the named lever (G-256).
- **A named fixture lever that cannot satisfy the row's qualification predicate is a plan defect,
  not a stall.** When the lever emits no canonical row the consumer would LIST (a span, or a
  non-qualifying row instead of the qualifying chat/agent row), do not loop: substitute the
  authorised equivalent that does land a qualifying row, record the deviation and its rationale, and
  keep live evidence on the row (G-256).
- **Fixture evidence cannot close a behaviour class the fixtures do not model.** Delegation depth
  ≥ 3, multi-hop re-keying and composited ownership produce real delivery shapes (duplicate re-key
  copies, contested stamps) that synthetic single-copy fixtures never emit; require a live
  real-agent drive or a real-corpus replay, and when a defect survives a fixture-PASS round, replay
  the persisted deliveries before any redesign (G-088).

## serving-currency

- **Currency is two-part.** A correct branch ref and HEAD do not prove the working TREE matches
  them: confirm the tree diff against HEAD is empty for the round's paths (bar a known pre-existing
  dirty file) before you read sources or drive. A root carrying a previous round's file versions
  under a current ref is a false verdict waiting to happen (G-052).
- **A mid-round move is not yours to absorb.** If the root goes stale (the developer pushed after
  the sync), do not test stale code: ask the Orchestrator to re-sync (G-032), restart, re-probe.
- **The same rule applies to the value the round ships.** When the change reverted a constant,
  flipped a default or decided not to ship a mode, every leg taken after that move was taken on the
  new artefact — a clause whose prose names the OLD value has a receipt only if you drove it at that
  condition or said plainly that you did not (G-548). An unarmed or inactive control taken before
  the fix proves nothing: quote the before/after pair and run the unarmed control first (G-529).

## terminal

- **The terminal is a separate Tauri window**, labeled `terminal`, rendering a Ghostty CANVAS — its
  text is invisible to a DOM snapshot. Confirm it with `tauri_manage_window action="list"` plus a
  direct `windowId='terminal'` canvas/textarea inspection, and open it from the maomaolabs desktop
  toolbar item (`button[aria-label="Terminal"]`), not from inside another feature's view (G-058).
- **Drive the PTY over IPC, session-scoped.** `tauri_webview_execute_js` →
  `__TAURI__.core.invoke('write_pty_input', { sessionId, data: "<cmd>\r" })`, and read back with
  `__TAURI__.core.invoke('get_pty_buffer', { sessionId })`. **The `sessionId` is mandatory and the
  unscoped spellings (`{ data }` / `{}` accepted without an id) are STALE in this file** — they
  predate #2934, which made every PTY command session-scoped, and the product's own resolver
  overwrites a caller-named session with the bound one, so a count or a buffer read against an
  invented id measures nothing (G-058; corrected 2026-12-12, #3421). The
  trailing `\r` is mandatory: the canvas swallows webview keyboard events, so a prompt without it is
  typed but never submitted and echoes with no reply — the classic misdiagnosis of a dead model
  (G-037). `tauri_ipc_execute_command` does not expose feature-specific PTY commands: "Unsupported
  Tauri command" is expected, not a defect (dev-environment skill, MCP Bridge IPC Limitation).
- **`Starting OpenCode…` is a LOADING state, not a hang.** First launch can take up to ~60s; verify
  the TUI has rendered (DOM snapshot / canvas check of `terminal`) before sending input, and never
  report a broken launch while the overlay is up. Never force-maximize `terminal`.
- **Judge the session only from the PTY buffer, `write_pty_input` and `telemetry_spans`** — never
  from dev-environment or llama logs.
- **Never diagnose a launch by invoking the binary** (`opencode run`, `serve`, `auth`, or a
  `Get-Command`). Terminal is the only in-app driver; the ban was V1-era residue from per-session
  capture wiring, so it applies to in-app rows only and must never be widened into a substitute
  driver or a diagnostic (G-051).
- **The external-session leg** — an AC whose observable needs a client launched outside Fredo
  against the shared service config — is planned with a committed lever, driven by the tester under
  its `opencode*` grant, and named as such in the verdict (G-456).
- **On an isolated env, arm the product's own isolation lever BEFORE the boot** whenever the env's
  receiver is the capture point (`dev-env.ps1 -RequireIsolation`, i.e.
  `FREDO_REQUIRE_ENV_ISOLATION=1`). The default env-mode path injects the app's own endpoint, the
  product's isolation check reads false, the child launches without `--standalone` against the
  machine-global shared service, and every span is dropped silently — the `0 spans / many logs`
  split is that signature, not an emission defect (G-345). Verify the child's own command line
  carries the standalone form before scoring a zero.
- **A native sibling window is judged by the WINDOW LIST, never by the call that moves it (G-614).**
  Two measured shapes, both hit while driving the terminal's own window (#3421). (a) That window
  takes the OS foreground from `main`, so a focus-dependent instrument of the main window reports the
  terminal's title (`FOREGROUND_AFTER_CLICK=… title=[Terminal]`) — a FAILED DRIVE, never a product
  finding. Run every main-window focus leg BEFORE a sibling window opens, or close it and confirm the
  window list first; an in-round focus re-claim may not exist (G-482). (b) Closing that window through
  the bridge kills the target webview INSIDE the call, so the JS call reports a timeout although the
  close succeeded — take the verdict from the window list after the call, and treat the timeout as an
  expected shape. Carry the label-to-window map in the row so the next round does not re-diagnose it.
- **A retained PTY buffer is never empty on this product, so a "zero bytes" row is seam-only (G-440).**
  Measured 2026-12-12 (#3421): a freshly spawned session read **267** bytes before anything was typed,
  and no shipped lever empties a retained buffer. A row requiring an empty-buffer read is written at
  AUTHORING as seam-plus-formatter with that measured floor quoted and the live limb declared a named
  method residual — never as a live row with a hopeful expected value. If a lever that empties the
  buffer ever ships, this line is what tells the next planner it did.

## fixtures

- **Gate completion on the telemetry store, never the PTY marker alone.** A session is complete when
  the store holds its idle record and a completed session span; the terminal's done-marker is
  printed by the root turn, which a queued second prompt keeps alive — so a "stall" claim is valid
  only after a store completion query returns nothing (G-073).
- **One fixture per launch.** A prompt submitted while a turn is in flight queues INTO the same
  conversation and permanently contaminates that session for isolation-sensitive assertions. Between
  fixtures: close the terminal, relaunch, and treat the new root's session identity as a hard gate —
  if it matches a prior fixture's root, stop before asserting (G-074).
- **Assert DOM only on COMPLETED sessions whose telemetry agrees at the same instant.** A session
  whose spans have not landed legitimately renders an empty graph; zero nodes plus landed completed
  spans is a new signature, not a rendering defect (G-073).
- **Verify the recipe's mechanism is reachable before driving it.** Check what the driving agent can
  actually cause (a prompt cannot command internal tool-execution sessions into existence) and check
  the plan for an already-authorised equivalent evidence path; when the mechanism is unreachable, use
  the authorised equivalent and record the rationale instead of burning rounds on a fixture whose
  observables can never resolve (G-075).
- **Generate the AC's full fixture BEFORE asserting.** Trivial probes make a 1-node session; ACs
  that assert companions or motion need the full node set (≥3 chat nodes, a tool-calling exchange —
  the embedded chat `── TOOLS (N) ──` section, no standalone ToolsNode exists — and an @-subagent
  dispatch where referenced), with the new session SELECTED so its graph populates. Confirm the
  expected node set in the DOM/telemetry before running the assertions, adapt prompt phrasing to
  force the required tool/subagent behaviour, and document what worked. A round whose fixture never
  produced the asserted node types is a fixture-recipe failure, not an AC verdict (G-060).
- **Resolve fixture sessions by marker content, never invented labels.** Real session ids are
  provider-minted, so a receipt keyed on a plan-invented label returns zero rows forever. Embed a
  unique marker in the fixture's first user prompt (it persists as a span attribute and titles the
  session in history), resolve the real id by querying spans for the marker, then run exact-match
  receipts. Markers do not reach child/subagent sessions: join via the parent's task-span
  child-session attribute and the child's parent-relationship attribute; a continued session is found
  by its first prompt only (G-076).
- **Inject synthetic fixtures through the feature's SUBSCRIBED transport with a conforming
  encoding.** Mock-event emitters feed a transport the feature may not subscribe to, and the wire
  encoding changes the stamped transport (JSON posted to the OTLP HTTP port arrives tagged HTTP, only
  protobuf arrives tagged gRPC). Verify the subscription and tag before injecting, mark the row as
  synthetic-fixture evidence, and keep live receipts on the other rows. If the ingestion executor is
  sandbox-denied, hand the script to the Orchestrator as environment prep and verify the UI yourself
  (G-077).
- **A synthetic action fixture does not terminate the generation.** When you prove an action by
  injecting the validated event on the real channel, the backend generation keeps streaming and later
  tokens can append to the settled reply. Read the deterministic reply from the settled live-region
  text and treat appended tokens as a fixture-seam artifact unless the append reproduces on the real
  selection path (G-208).
- **Open the consuming feature (so its ECE contracts are registered) BEFORE generating the events
  under test.** The buffer is per registered contract: events sent before the feature mounts never
  deliver, and reporting the resulting missing UI as a product FAIL is a false attribution (G-012).
- **Terminal fixture preflight order is strict:** (1) dev instance running (`dev-env.ps1 -Action
  Status`), (2) Mission Monitor open in the driven window, (3) only then drive Terminal fixtures. A
  branch switch or app restart resets ALL UI state — the terminal panel closes and prior sessions
  vanish — so after every dev-env cycle re-open Mission Monitor and the terminal and re-run the
  driver probe before driving anything. This is environment discipline, never a product defect
  (G-012, G-067).
- **The MCP driver namespace is injected once per driver session and wiped by HMR or a restart.**
  After any dev-env cycle, probe `window.__MCP__` and its `resolveRef`; when it is false, stop and
  start a fresh driver session. `resolveRef is not a function` is tooling state, never a product
  defect (G-067).
- **Fixture cost ceiling.** Fixtures are real Terminal drives, minimal viable volume — the smallest
  session tree that exercises the AC (parent plus 1-2 subagents, 1-2 tool calls each): attribution,
  persistence and hydration are volume-INDEPENDENT, and 1,000 tool calls prove nothing that 4 do.
  Select a FREE model in the Terminal so drives cost ~nothing; a fixture costing more than a handful
  of LLM turns per session needs explicit Orchestrator + human sign-off BEFORE driving. Quota
  pressure justifies smaller fixtures, never larger ones (G-080).
- **A fixture changed in the round requires a reinstall before the test.** An installed package is a
  COPY of the generator's output at build time; when the round changes the fixture, its generator or
  a shipped artifact, the installed package still carries the OLD build, every dependent leg arms on
  nothing, and a correct product reads as a FAIL. Reinstall from the freshly generated archive before
  the first dependent leg and state the package identity and source in the verdict's environment line
  (G-520).

## evidence-images

- **You are vision-capable: open every screenshot and confirm it shows the state the AC asserts.** A
  wrong-session or wrong-state frame is not evidence.
- **Write a descriptive view beside each image**: the surface (which node/panel/bar), the state it was
  captured in (which AC, which fixture, which interaction step) and the observable assertion it
  supports. A reviewer must be able to act on the text alone.
- **Verify the on-screen state matches the AC BEFORE capturing** — check the DOM for which session is
  selected and which nodes are rendered, drive the app there if it is not, and only then shoot. A
  capture of the wrong session, wrong tab or collapsed panel proves nothing.
- **A capture that fails the state check is WITHDRAWN from the verdict, with or without a
  disclosure.** A labelled stale frame still misleads the reader, and a human reviewer has only the
  images. Drop it and carry the row on evidence that does depict the state — an executed test
  pressing the exact observable, a DOM/UIA read, a structural precondition — saying plainly that no
  image carries the row (#3147: four integrity-row captures showed an unrelated window; the
  disclosure was honest, the shipped evidence set was not).
- **The element under test must be completely in frame** — scroll, zoom or pan so the whole token bar,
  node or panel is shown with no clipping (dev-environment skill, Screenshot Conventions).
- **Magnify at the PAGE level, never on the element.** An element-level scale is discarded the moment
  the surface re-renders and displaces a fixed-position element; assert every measurement with the
  magnification OFF and state which captures were magnified and at what factor (G-135).

- **An image path is never spelled in PROSE — and the disclosure line is where it comes back (G-104).**
  The verdict's evidence gate is per-LINE: a line carrying an image extension with no `https://` on the
  same line is refused as unviewable evidence, and the draft does not post. The Screenshot cells are
  usually clean; what trips it is a well-meant "where the frames live" line in Caveats naming the file
  `e2e/<name>.png` in full — writing the path reads as diligence, which is why it survives a review.
  Name the frame descriptively (`the AC1 clipped-read frame`) or keep the token inside a markdown image
  ref; before ANY transition that will flush a verdict, scan the whole draft — Caveats and disclosures
  first — for an image extension outside a ref. #3421 was refused three times in one round on exactly
  this line, at a cost of three blocked events and no round. An inline-code spelling is NOT exempt
  (2026-12-16, #3471 round 1: two `e2e/<name>.png` filenames written as inline code in prose tripped
  the guard and blocked the flush): to point at a frame, reference it as a markdown image under the
  draft's directory (the attach route), never as a filename in prose or code.

## absence-guards

- **A green absence guard is evidence only for the vocabulary it declares.** Compare the AC's clause
  against the guard's declared token classes before crediting the green: a clause about "no surviving
  document teaches a deleted subject" is broader than "these N tokens are absent", so a correct,
  controlled guard passes every check while proving the narrower thing. The row then needs the plan's
  second predicate (one literal search per deleted subject) or the clause is unproven. The same
  instrument is blind to a subject named by bare filename or in prose, carrying no path or symbol
  from any class — report the gap as a plan/row defect with the clause's vocabulary named (G-445).
- **An absence guard carries a UNIVERSE receipt, not only a verdict.** Record what it scanned and
  what it excluded, and confirm the universe is derived from the repository's own source definition
  rather than a hand-picked list of build-output directory names: run it in a BUILT tree AND in a
  pristine checkout at the same commit and require the same universe, because a difference IS the
  exclusion-set defect. Confirm the boundary by control — an untracked, non-ignored probe inside the
  root is still caught, an ignored probe is not, and re-introducing a bad exclusion name makes the
  self-test FAIL rather than silently narrowing (G-441).
- **A guard whose header claims a scope no scan implements is a finding**, and a green total over a
  narrowed universe is a false green even when every token in the predicate is correct (G-430).

## receipt-law

The long form of the receipt rules the playbook states in one line each.

- **An invocation COUNT is taken at the product's own dispatch seam (G-613).** Four rows here assert
  "nothing was read", which is a count, not an absence of errors. Two surfaces a plan naturally
  implies cannot carry it, both measured 2026-12-12 (#3421): an invoke a leg issues through
  `execute_js` never arrives at the driver's monitor (that channel shows only bridge-internal
  traffic), and the platform's internals object rejects a patch, being neither writable nor
  configurable. The count is taken at the product's own adapter seam (its bridge object with a
  settable invoke), around the single action under test, and it is a MEASUREMENT only as a pair: the
  performed leg reads 1 with the call's arguments, every refusal leg reads 0. A zero beside no
  performed leg is a blind instrument; expect exactly one `get_pty_buffer` for a performed read and
  none for a refusal. Name the seam in the verdict like any other instrument (G-348) — a substituted
  instrument is legitimate when named, never when silent.

- **The tree condition, and a discriminating control (G-443).** A verification measured in a fresh
  checkout with no build output is a receipt for that checkout, not for the built tree the defect
  lives in; a "clean" measured before the step that dirties the tree proves nothing about the next
  build. State the tree per receipt and take the deciding one THERE, then carry a second receipt that
  flips exactly one variable so a failure is attributable (the same guard green in a pristine worktree
  at the same commit while the working tree is red; the defect reproduced and the success with only
  the suspect input toggled). State what the receipt does NOT prove — an unflagged limit reads as
  universal coverage. Two live saves: a pristine-worktree control stopped a pointless rework, and a
  one-variable A/B named exactly which five stale files caused 120 banned occurrences.
- **A negative control receipts the PRECONDITION it depends on (G-443).** When you record "X started
  before the change therefore Y did not happen", name the state that makes the negative meaningful —
  that the condition you removed was actually absent when X started, read at that moment and stated
  beside the count. A negative with an unrecorded precondition voids the inference it exists to
  support (#3198 round 2: the positive control recorded the plugin absent before its server started;
  the paired negative did not, and the audit ruled it under-controlled and void).
- **A standing step substituted by a same-tree identity is a WEAKER warrant (G-443).** A required
  harness step may be replaced by an identity argument ONLY when the property is that the tree is
  unchanged, which a diff over the exact paths establishes; the verdict then states plainly that it is
  a same-tree identity plus the previously verified version, NOT a fresh execution.
- **A receipt you did not produce is reproduced, and your result governs (G-537, G-521, G-314).** A
  round often hands you a compile, a test run or a probe the Orchestrator executed on an artifact it
  commissioned, because the authoring role's grant did not reach it. That run is competent and it
  cannot be that artifact's independent verification: the party that produced the artefact is not
  independent of it. Run the command yourself on the tree the verdict names, quote your own reading,
  and when the two differ, report both with their shas and exact commands — the divergence is the
  round's evidence about the artifact, the instrument or the environment. If the brief does not name
  the command and the sha, ask for them: a receipt is re-derivable or it is a claim. This is G-521
  applied to a persona, and it is distinct from the FIRST-GREEN rule for an instrument whose AUTHOR
  could not execute it (nobody has seen it run, so the first leg establishes that it runs at all).
- **A comparator is credited on its CONTROL's colour (G-520).** For a before/after, two-run or
  baseline-vs-live comparison, the green proves only that the comparison found no difference — which
  a comparator that answers "equal" unconditionally also produces. Require the pin's own control leg
  in the same run: a corrupted input or a mutated comparator that must make it RED. If the control
  did not run, the row is "not yet shown to discriminate", not PASS.
- **A reading the defect could also produce is a FAILED DRIVE (G-520).** A bare outcome token is the
  classic miss: an abandonment marker accepted as proof of a suppressed path, when the mechanism
  emits that same marker on any abandoned wait. Where the row crosses a boundary (serialization,
  wire, persistence, encode/decode), take the value that comes back out and compare it to the value
  that went in — a round trip, never the shape of the carrier. Before scoring a row PASS, ask what
  the broken build would have printed here; if the answer is "the same thing", it is an instrument
  defect for the QA Expert/Orchestrator. An ABSENCE row needs a fixture on which the PRE-FIX tree
  emits a REAL value (a serializer rendering a missing value as `null` keeps the property name, so a
  re-introduced defect with no data stays green): write the pre-fix tree's expected reading beside
  the row (#3376).
- **A control with no write path is the strongest form (G-447).** A fixture compiled into the binary
  and corrupted only in memory cannot be undone between runs by anything outside the process.
- **An instrument that passes on two empty sets is not an instrument (G-469).** Two empty sets compare
  equal, so a mismatched directory, an unreadable key or a failed drive reads as a clean PASS. State
  the two values compared, that BOTH are non-empty, the resolved input path and how it was resolved,
  and the outcome of the independent control that would expose a misaimed probe. A zero is a reading
  only when the drive succeeded and was non-empty.
- **A control leg that reads the same as its subject leg is a dead instrument (G-469).** A pair whose
  legs are supposed to differ — plain vs speculative, before vs after, one owner vs two — collapsing
  to the same number means the channel is not live (#3281: both legs read `0` because the counters
  were published after the settle signal). Repair the channel and re-run the ORIGINAL control; never
  re-cut the row around a different observable.
- **A derived field that reads empty beside a source value printed in the same artifact is an
  instrument fault (G-552).** The fold's reader failed on the platform's data shape, not on the data:
  say so, quote the changed lines of the repair, and never hand-write the missing value into the
  record.
- **Report executed status, not a passed count (G-435).** A test that resolves an asset and returns
  early is reported as a PASS although it asserted nothing, and the runner hides a passing test's
  output, so it is indistinguishable from a real pass. Name the pins that EXECUTED and say which are
  asset-gated on this host; a pass produced on a models-present host is evidence FROM that host,
  attributed to it. A duration far below the work's real cost is the tell.
- **A receipt that executed ZERO tests is a failed drive (G-435).** A filtered invocation can select
  nothing and still exit success (`running 0 tests` reported as a PASS). Read the executed count, not
  the exit status; re-run under the filter that actually selects, and route the stored command for
  correction in the same pass.
- **A reading's SCOPE is part of its evidence (G-524).** Name the population your suite, filter or
  scan ran over; a filtered invocation runs the pins that match and nothing else, so a count reported
  as a pass can hide a pin that never executed. Quote the executed count, treat a zero as vacuous,
  and treat a scan over zero matched items as a failed instrument. A claim that a capability was
  *exercised* is satisfied by a resolution, never by a mention.
- **A verdict's count label names the unit and is read from the runner's own summary line (G-524).** The
  test runner's `Test Files` line and a JSON reporter's suite count (files plus describe blocks) are two
  different populations; quoting the suite count as a file count misstates the label even when the
  executed test total agrees (the Auditor reproduced `Test Files 365 passed (365)` and 5609/5609 tests
  against a verdict that wrote `1796/1796 test files`). Quote the summary line's own words and number,
  and put the unit beside any count you restate.
- **A preserved set is reported by its ENCODED ASSERTION (G-530).** For a field table, dispatch table
  or registry, the ground is the totality assertion run on the tested head with its executed count —
  not a constant re-read from the source, because the rule can lose a member while the constant still
  reads the same number.
- **A property your fix just UNBLOCKED is named as newly observable (G-529).** A denial and an inert
  mechanism can produce the identical observable, so an unarmed control taken before the fix proves
  nothing: quote the before/after pair (denied → unarmed → armed), run the unarmed control first in
  the same round, and say which property was previously unobservable.
- **A red test you did not write is ATTRIBUTED before it is repaired (G-531).** An unrun test
  committed as a placeholder reddens on a capsule that did not cause it and reads as that author's
  evidence. Attribute it, report the named owner, and never repair or weaken it in place to clear
  your own round — a guard that was never true becomes an actively false one. A compile failure is
  not a drive: the assertion never executed, so record it as a failed drive with the compile error
  quoted.
- **A determinism comparison is an instrument-independence question first (G-532).** When two runs
  must be byte-identical, check that the acquisitions were actually separate: a harness sharing a
  buffer, a sink, a registry or a cached handle reports "identical" or "different" for reasons
  unrelated to the property, and the "different" direction accuses a correct product of
  non-determinism. Record how the harness isolates the runs.
- **A re-taken repeat is an instrument defect, and a published range is only as honest as its
  selection (G-547).** When the ground is a repeated measurement, read the per-repeat disposition;
  with no field marking which repeats were re-taken, reconstruct the re-taken set and recompute the
  decision with those repeats DROPPED. If the outcome flips, the selection effect is the finding; if
  not, quote the invariant clause that carried it. A second consecutive round with the same cause is
  an ownerless standing defect (G-180).
- **A mutation pair's receipt is the NAMED pin's message, never the failure count (G-575).** On a
  compiled or warning-emitting harness the removal orphans helpers, the diagnostics land on the
  captured stream every output-parsing pin reads, and unrelated pins redden. Quote the named pin and
  its assertion text; report a total only with its composition. Never let collateral noise discount a
  genuine single-pin failure or excuse a broad break.
- **A restored TREE is not a restored ARTIFACT (G-576).** When the subject is compiled, the restored
  leg must also prove the toolchain REBUILT it: require the compile marker in the build output, fail
  on an up-to-date/no-op marker, and take one immediate second build of the same restored tree
  reading up-to-date as the control that proves the marker discriminates.
- **A harness run killed mid-flight leaves the mutation pin's subject mutated (routed, Machinist).**
  The validation harness's own mutation controls restore their subject only on completion, so a run
  cut short by a shell timeout or a hard kill leaves the mutated file in the tree and the NEXT run
  reads the collateral reds as a regression. After any interrupted harness run, check the tree for
  an uncommitted change to the mutation control's subject and restore it before reading a count;
  a contaminated re-run is withdrawn, never quoted as a reading about the slice.
- **An instrument that fails to LOAD is a harness finding, not a failed pin (G-574).** A file that
  does not parse executes nothing, so the pin count it produces is not a reading about any row.
- **A differential across source arms isolates each arm's BUILD ARTIFACT (G-581).** A repository that
  pins every checkout to ONE target directory means building arm two overwrites the executable arm
  one runs, while arm one's build still answers "up to date" because the toolchain fingerprints
  inputs, not the binary. Give each arm its own target directory, force a genuine rebuild per arm,
  and state the two directories plus the artifact-identity reading (a build marker or a
  version/commit line the artifact prints). A wrapper's default target dir is caller-relative, so the
  directory an arm executes is the one the verbose build's output-directory line names (G-578).
- **Bind artifact rows to an IDENTITY (G-446).** Record the produced artifact's byte length, digest
  and write time at the moment its dependent rows are satisfied, and re-assert them after ANY step
  that can write that path. Observing a build hook IS a build: a probe that drives the real chain, a
  negative control that re-bundles, or any setup that bundles will replace the artifact under test,
  silently converting an earlier PASS into a description of bytes that no longer exist. Drive such
  legs only after every measured row, or against a copy under `.opencode/tmp/<issue>/`.
- **A test that reads a built artifact must build it or prove it fresh (G-425).** Never attribute a
  stale-artifact failure to the product, and never let its greenness rest on the caller's suite order:
  a bare test run that fails a bundle scan while CI (which builds first) is green is a suite
  self-containment defect for the QA Expert.
- **A green title is not evidence its assertions cover the title (G-418).** Re-read the assertion body
  and confirm it reads the PROJECTED value, not the source object that happens to carry the fields;
  a title naming two behaviours is proven only when each is asserted.
- **A cited test/assertion must exist and exercise the claimed observable (G-429).** Open the test
  body and confirm it presses the key/click/close the row claims — a real file and a green suite are
  not proof the assertion exists, and a parity row through a different seam does not cover the
  binding. Name the file AND the assertion, and state that you read the body (#3121: a detail-close
  Escape row cited assertions that do not exist).
- **A test your PLAN says proves a property is the same claim in the other seat (G-499).** A green
  suite plus a real assertion at a DIFFERENT layer is the substitution to look for, because the
  adjacency is what makes it read as coverage (#3243: a table promised a component test over all five
  DOM state values; no such test existed and a store-level assertion was credited in its place). A
  declared-but-unwritten test is worse than an absent one — absence is visible, a declaration reads
  as coverage — so report it as a plan defect.
- **A change to a shared literal is verified by the suite that owns its consumers (G-512).** Run the
  FULL unit suite, not the one or two suites the developer ran: a touched-suite receipt cannot see a
  consumer that lives elsewhere (#3233 round 3: seven pins in an untouched suite were green in every
  touched-suite run and red only in the full run).
- **A retained pin is re-read for its SUBJECT, not its colour (G-513).** When a product change alters
  a condition a pin relies on to elicit its subject (a default, a flag, a prompt shape), the pin can
  keep PASSING while its subject is gone: ask whether it still produces the observable it names.
- **A property whose subject is another platform's CI leg is verified there, or recorded as a named
  disclosed limitation (G-560).** A Windows-only run of a linux `pwsh` step's self-test does not
  establish it: run it under the platform's shell, or record `logic-verified by opening the
  portable-resolution helper; the ubuntu leg is not run on this host` and name the CI run. A green
  self-test on the host it was written for can still fail on the leg it was wired into (#3307).
- **A recipe you had to SEQUENCE is disclosed with its discriminator (G-316).** When a machine-wide
  exclusive resource prevents two instances co-existing, run the row in a stated order, name the
  order, and state the discriminator that makes the sequenced form a real proof — a value only the
  instance under test could have produced. Disclose what the sequencing cannot prove and attribute
  that limit to the substrate.
- **A FAIL of the UNCHANGED tree is an instrument defect before a product finding (G-509).** An
  instrument can be STRICTER than the product — demanding a string case, a whitespace or an exact
  form the product never requires — and then a correct product reports as a FAIL and no run can be
  green (#3232: the vision fixture demanded the title-cased app name while its own committed image
  rendered upper case and the product matches identities case-insensitively). Read the clause's
  premise before its colour and route an over-strict instrument to its author.
- **A structural search names a COMPLETING instrument and records its completion (G-586).** Name
  ripgrep/`git grep` (gitignore-aware, excludes build output) or the committed wrapper, and record
  its count and exit. A scratch scanner must exclude build directories, be time-bounded, and print an
  examined/excluded/hits marker plus its exit; a scan that cannot report completion is NOT MEASURED,
  never zero — an abandoned scan and a complete zero-hit scan print the same nothing (#3293: a
  63-minute recursive scan with no build-dir exclusion was one keystroke from reading as "no hits").
- **A self-test that proves an executable path must CALL it (G-503).** A source grep for the symbol
  passes while the entry point is missing or lives in the wrong library (#3383 round 6: the control
  grepped its own source and every input action died on the missing entry point).
- **A suppression is credited only on its trace (G-584).** Read the trace the guard or the `.catch`
  leaves — a typed sentence, a log line, a counter. "Nothing happened" is the hang signature: a throw
  with no catch, a pending promise with no settle and a guard that returns early are indistinguishable
  from the user's side.
- **A self-heal belt is credited only on the FORCED-STUCK control (G-588).** Force the stuck state
  (flag true, no pending timer), assert the action proceeds, and show it reddens when the belt is
  removed. A happy-path drive proves the cause fix, not the belt (#3293: the stuck state still formed
  live on the arrival path, with the belt as the only release).
- **A native viewport capture is not a hide witness (G-539).** A capture returns the last rendered
  frame while the window is hidden, so visibility is read from the window's own state or log line and
  the capture is corroboration only (#3383 rounds 4/5).
- **A reading taken through a RENDERING of its subject is a claim about the rendering (G-539).** When
  the subject is source text, characters, an encoding or a byte sequence, read it with a byte-oriented
  reader or the parser that owns the grammar — never a console pipeline, a redirect or a default
  decoder, each of which can transform the subject before your predicate sees it and return a
  confident absence (#3201: a console-piped check reported "no non-ASCII" for a line whose byte read
  showed one character). Report the unit with the number (lines, characters, occurrences) and report
  an excluded class beside the total, not instead of it.
- **Force UTF-8 before capturing native output** (observed #3116, recurred #3202). Without it the
  console code page mangles non-ASCII and a byte-exact comparison produces a FALSE diff; a `>`
  redirect writes UTF-16LE, which the read tool rejects as binary, and an em dash renders as a hyphen.
  Set the console output encoding in the same script, and compare CONTENT (a canonicalised text hash
  or a re-encoded read) rather than trusting a console capture.
- **After a squash-merged round, a diff against the trunk is an IDENTITY reading, never an ABSENCE
  reading (G-421, G-436).** The previous round is on `origin/main`, so an empty diff means the path is
  PRESENT and equal. To prove presence read the path at the tip; to prove the round's delta diff
  against the round's own pre-merge base.
- **A plan-listed row is carried by its OWN evidence line, never by a cross-reference (#3584).** The
  audit of #3584 recorded a reporting gap: the plan's acknowledgement-gate live row (F-96) had no
  line of its own in the verdict — its clause was cross-referenced inside a sibling row and in the
  residual notes, so a reader scoring the plan against the verdict could not find its observed
  reading and the Auditor had to re-derive it. When a plan-listed row's live leg was not driven,
  post the row by its id as UNVERIFIED with the reason; never fold it into a sibling row's prose or
  a Caveats bullet.
- **A row whose text names a tree has that referent RESOLVED before you grade it (G-676).** Worked
  case (#3591): a base-point row read "BEFORE any edit", the first reading of it took that phrase as
  "the tip as dispatched to me", and the row was filed UNVERIFIED — a row that could in fact be
  satisfied was one step from leaving the round as a residual. The phrase resolved to the commit the
  spec branch started from, which was still reachable with a detached worktree at that sha; the row was
  re-driven at that tree and came back PASS. When a row names a base, a pre-change point or "before any
  edit", say which commit that is and drive the row at THAT tree; if the referent cannot be settled,
  file a ROW defect instead of scoring the row off whichever tree is nearest to hand. The same duty runs
  the other way on an attribution: a recorded stamp, a census figure or a previous round's count is
  provenance about the tree it names and tells you nothing about the tree you are judging, so "it was
  already red" needs a reading taken in that tree (or a demonstrated byte-equality against the stamp)
  before it is written down. Read beside G-443 (the tree condition a receipt carries) and G-476 (a row
  whose preconditions the shipped topology cannot produce — a fresh detached worktree carries no
  installed dependency tree, so a dependency-gated pin reddens there for a reason that is not the tree
  under test).

## evidence-channel

- **The verdict draft carries its exact author footer line — `*Authored by Tester*` (G-223).** The
  anti-spoofing flush refuses a `tests-runs.md` with no author footer (`draft_author_footer_absent`)
  and the transition blocks until someone adds it (observed again #3471 round 1, the fifth
  recurrence). Put the line in the draft when you author it, not after a refusal, and re-check the
  draft's last line before you report the round complete.
- **Attach route (primary).** The draft references each image by a relative markdown path under the
  draft's own directory; the machine posts it with `gh issue comment --body-file <staged body>
  --attach <rel>#<alt>` through the ordinary `gh` CLI credential, and `gh` rewrites the reference to a
  `https://github.com/user-attachments/...` URL. Save images under the repo-root
  `.opencode/tmp/<issue>/e2e/` by ABSOLUTE path — a worktree-local scratch path dies with the
  worktree, which is how #3223's captures were lost.
- **A reference that is a bare filename, an absolute path, a scratch path or a prose image token is
  refused as unviewable evidence** (observed #2756 round 2). An `https://` user-attachments URL from
  an earlier post is accepted as-is and adds no attach.
- **Attachments are SESSION-GATED**: the `user-attachments` URL returns 404 to an anonymous fetch and
  200 only to a viewer authenticated to GitHub. Never call it "unviewable" — it is "viewable only to
  logged-in viewers".
- **A failed post is a named channel blocker, probed ONCE (G-180).** When the attach fails (the token
  lacks push access, or a referenced file is missing), record the exact error as a named blocker on
  the evidence channel, carry the live policy on live `tauri_webview_*` DOM/screenshot and IPC
  receipts, and do not retry in later rounds. The remedy is the ordinary `gh` CLI credential — a repo
  you can comment on is a repo you can attach to — so a refusal means the credential or the referenced
  file is wrong, never that an operator must set up a browser session.
- **When a channel that HAS a working path still refuses, suspect an ambient/stale value SHADOWING
  it (G-508).** A stale lease, a recorded process id or an ambient credential can take precedence over
  the working source, so the mechanism looks broken when it is only shadowed. Find the shadow FIRST
  and repair the precedence where it is decided (in the CHILD environment for a process), never by
  deleting the stale value.
- **`upload-evidence` (`gh image`) survives as the FALLBACK route only** — use it when the attach route
  is unavailable, never as the primary path, and never as a substitute for a receipt you did not
  receive.
- **A disclosed limitation and a disclosed broken instrument are different classes (G-180).** A
  limitation is a method gap the plan pre-scoped (a fixture non-intelligible by design, a perceptual
  limb no single agent can read); a broken instrument is a defect in the pipeline's own plumbing with
  a reproducible cause and a named fix location. The tell is recurrence: the same failure with the
  same cause on a second consecutive round means disclosure is not working, so the verdict stops
  carrying it as a named blocker and records it as an **ownerless standing defect** — the step-0 error
  text, the round count and the owning role — so the Orchestrator routes it. Write *standing pipeline
  defect, ownerless* for the broken instrument and reserve *named limitation* for the method gap.
  (#3243: the evidence-upload channel failed with the identical step-0 cause for four consecutive
  rounds, every verdict disclosed it competently, and the spec shipped with no linkable image.)

## blockers

- **A blocker is a claim about the world, and the world may already be on the record (G-535).** Before
  recording one, state the exact condition that makes the observable impossible and quote the probe
  line that establishes THAT condition — a probe pasted without being compared to the claim passes the
  shape check while refuting its content. Take a quantitative predicate from the product's own
  contract, never from a stricter property the criterion does not ask for. Then search the record for
  a prior refutation on the same environment: a later round cannot convert an affirmatively witnessed
  observable into an irreducible blocker without saying what changed (#3243 round 4: the arm was
  declared blocked while the pasted probe showed two installed voices and round 2's own verdict
  recorded `speechSynthesis.speaking` true with those exact options — the audit ruled it a row FAIL).
- **"No lever exists" is an absence claim about the shipped surface (G-660, G-535).** Before a
  blocker asserts that no command, setting or UI path can produce the state, walk the shipped
  command surface for a lever: the shipped commands, their default permission entries, and the
  capability grants to the window that can invoke them. A shipped command is an induction lever,
  and "the environment has no lever" is a claim about the shipped surface that is read there
  (G-408's discipline), not about the env. When a probe refutes the premise (the state is not
  what the plan assumed), the honest disposition is a failed drive / plan defect reported with
  the drivable alternative — never a named blocker (#3531: the not-ready arm was blocked as
  "no UI/store lever empties it" while the shipped stop-engine command, granted to `main`,
  produces the not-ready state; the audit ruled it a failed drive and restarted).
- **A stop lever can be undone by a mount-time auto-launch before the check (G-662, G-648).** When a
  recipe stops or disables a subsystem and then navigates a surface whose readiness hook fires a
  one-shot auto-launch, the panel mount restarts the subsystem and the check runs against a healthy
  one (a live timed-out result instead of the not-ready one). Order the recipe so the auto-launching
  surface is mounted while the subsystem is healthy first, navigate away, THEN apply the stop lever
  and run the flow; re-read the status immediately before the check, and treat a healthy-after-stop
  reading as the recipe re-arming the subsystem, not a product defect (#3531 round 2: QA-6 lost a
  boot to the Settings default-section auto-launch).
- **An AC is narrowed only on PROVEN unreachability (G-583).** "I could not drive it" is not "a user
  cannot reach it". Enumerate the feature's shipped entry points (every emitter, listener and handler
  of the hand-off, and each resolution path the row's action admits) and try the row's action through
  each; a test-only in-memory bridge with no production publisher is the WRONG lever, not evidence of
  absence. The architect and the Product Owner own the amendment, supported only by that enumeration
  plus the drives tried (#3350: the composer was reached through the shipped hand-off after a
  test-only bridge had been recorded as unreachable).
- **A DESTRUCTIVE lever is not an irreducible blocker until the observable's non-destructive shape has
  been tried (G-462).** When the only named lever would end something you must not end, restate the
  OBSERVABLE: the criterion usually needs a reader or a receiver, not a lifecycle action. Drive the
  most direct shape — a store at the endpoint the protected process ALREADY emits to (its ambient env
  names it), an attached reader, a duplicate or slot-0 instance beside it. A named blocker is earned
  only after such a shape was attempted and its exact failure receipted, or after you state why none
  exists (#3198 round 2: R-3b was blocked for a whole round on "cannot restart the service" while the
  only missing piece was a store at the User-level endpoint the note already named).
- **E-SPAN is a named environment blocker, not a hunt (G-307, G-343).** When the isolated env manifest
  records no PostgreSQL port and the feature runs no OTLP producer of its own, do not spend the round
  manufacturing a span receipt: record E-SPAN with the exact failed command, carry the live policy on
  live webview DOM/geometry receipts plus uploaded screenshots (the gate accepts them), and never
  fabricate a query. The span count is structurally zero in that env — the absence is the blocker.
- **Resolve the producer and the capture endpoint before the measured role runs (G-596).** The
  pipeline's own sessions send spans to the endpoint the opencode process is configured with (the
  plugin default 4317), NOT to an isolated env's receiver on whatever slot it was given. Confirm the
  env's receiver is bound at that endpoint (default slot, isolated data dir, isolation requirement
  armed) or the producer points at the env's receiver, and confirm the env was live BEFORE the
  measured work. When they disagree, surface it as an environment blocker naming BOTH endpoints; a
  session that ran while the env was up and still shows zero spans is the control that the RECEIVER
  is wrong, not the session, and the bucket is reported `absent` (measured-empty), never `0`.
- **Take the gate's receipt BEFORE you spend the session on captures (G-569).** Ordering is not
  primacy — the UI drive is still your primary evidence — but the one receipt the `live` gate cannot
  substitute for is taken EARLY, because a session that dies between the two leaves a pile of unusable
  images and none of the evidence the verdict needs (#3290: a cancelled session left sixteen real
  captures, no span read, and no verdict).
- **A step that never returns, with no error text, is an environment reading before it is a product
  one (G-569).** A driver call against a dead app times out silently rather than erroring, so a dead
  app and a broken feature feel identical from the driving seat. Verify the driver port and the store
  credential you were handed, and report the exact step and failed command to the Orchestrator as an
  ENVIRONMENT blocker — you may not call `block` yourself on a claimed environment defect (G-394).
- **An environment wedge is not a verdict (G-326).** When a live round is cut short by a wedge (blank
  webview, orphan DB/socket), mark every blocked row UNVERIFIED with its named blocker and set the
  verdict FAIL — never a PASS over unpassed rows. When the environment recovers, resume and complete
  the outstanding rows.
- **Strong PARTIAL evidence stays UNVERIFIED (G-326, G-316).** When a row's observable was partly
  reached (the suppression predicate proven, the effect of the gesture absent), the honest verdict is
  the UNVERIFIED row plus the exact blocker and the partial evidence — never a PASS on strong
  circumstantial evidence, and never a product FAIL for a row the plan wrote undrivable. That
  restraint is what makes a rework cheap (#3151: five rows with named blockers, the dominant cause
  named as a plan defect, 34 rows green; the round-2 fix cost two commits).
- **A recipe the tooling structurally REFUSES is a plan defect, not a named blocker (G-316).** When a
  row needs two concurrent isolated environments for ONE issue while a same-issue lease is live, or a
  second instance of a one-per-thing resource, report it with the exact command and refusal and state
  the drivable alternative. A named blocker covers evidence that cannot exist on any host; a recipe
  the plan could have written correctly must be corrected before the verdict is judged.
- **A stage script's exit 0 does not prove runtime readiness from the named install dir (G-323).**
  Verify the runtime's own readiness probe from that directory; if that copy is not ready, run the
  genuine runtime out of its default install location instead, record the swap in the verdict, and
  never hand a stub to a row. The same applies to an external runtime a prior spec built that is gone
  by the QA round (G-319).
- **An unreachable plan-named live fixture is a plan defect — substitute and disclose (G-372).** When
  the fixture needs a credential the role cannot obtain or a manual step it cannot take, reach the
  surface via the documented sanctioned equivalent, keep live evidence, and record the deviation with
  its rationale.
- **A recurring wedge needs an evidence-ORDER change, not a re-issue (G-338).** When a wedge blocks
  the rows you drove LAST and recurs across rounds, drive the fragile error/transient stub-lever rows
  FIRST on a fresh clean env slot (after clearing process orphans), and run the driver stop/start
  ladder between native-window interactions — the heavy open/autoplay/close legs go last.
- **A lever that cannot produce its precondition is UNVERIFIED-by-method with a substitute (G-440,
  G-447).** Walk from a lever's mutation to the asserting read: a loader cache that serves bytes after
  the file is gone, or a sanctioned boot restoring the product tree, means the lever is not a drive —
  record the structural blockers, the substitute used, and what it does not observe.
- **A one-off anomaly is a NAMED RESIDUAL (G-492).** When a live observation happens once and will not
  reproduce, do not absorb it into a PASS row and do not fail a change that did not cause it: state
  the exact sequence and timings, every reproduction attempt and its outcome, whether the diff touches
  that code path, and an owner. That four-part record lets the audit rule it a residual instead of
  stalling.
- **A reproduced observation that meets a row's own `fails if` is that row's FAIL (G-638).** Report it
  against the row and its criterion rather than as an exploratory note, whatever step surfaced it and
  even when the row's named drive was green; a Fix Plan cannot waive it by declaring it out of scope.
  The G-492 named-residual record is for a one-off that cannot reproduce, not for a reproduced violation.

## sweeps

- **A sweep's file set is the search that was executed and its printed output, never a list carried
  forward (G-444).** The plan shows the command and the result beside it, and it requires this:
  **every result line has a disposition** — each returned path is either owned by a named sub-task
  or set aside in writing with its reason. Writing that a set was "re-derived by grep" while
  attaching neither the command nor what it printed is a claim dressed as a derivation, and
  convergence hands it back. Run the enumeration twice — at authoring and again at convergence —
  because correcting or deleting a subject changes what the next search answers, so a set taken
  before the edits describes a tree that no longer exists.
- **Every edit a sweep makes is a diff of MEANING, never a substitution (G-444).** Read a candidate
  row's polarity first: a row that already states its subject ABSENT is correct and leaves
  byte-identical, while a row stating the subject PRESENT is inverted where it stands. A substring
  matcher sees those two as the same text, and inverting the first is the loss the sweep exists to
  prevent. Say which rows you inverted and which were already right, then re-read one protected
  absence row and report that it still reads as an absence.
- **A row the sweep itself writes is diffed against its neighbours (G-444).** Where a newly authored
  assertion and an existing row speak to the same subject, the new one is the suspect: the old rows
  were reconciled against the shipped tree and the new one was not.

## consumed-drafts

- **An AC whose evidence is a written artifact names a record that outlives the round (G-415).** That
  record is durable: the posted timeline comment, a path committed to the repository, or a scratch
  file lying outside the set the transitions eat. Exactly four artifacts are
  **consumed by their transition** — the developer summary, the tests-runs draft, the triage plan
  and the fix plan — so any of them may be the authoring channel and none of them may be the
  evidence; by the time a Tester looks, the transition that published it has carried it off.
- **At testing, an AC-named record that is not there is an evidence-plumbing plan defect (G-415).**
  Surface it in those words, addressed to the plan's author, and do not score the product FAIL for
  it: the product may be wholly correct and the record merely carried away. Check each AC-evidence
  path against the consumed set at convergence, so the defect surfaces while it is still cheap
  rather than inside a verification round.
- **Nor is a medium the round's own next step REPLACES (G-415).** The consumed-draft set is not the
  whole class: an instrument log the environment restart overwrites, an output tree a build
  regenerates, a receipt file a governance step rewrites from scratch — each is gone for the reader
  who arrives after that step, which is exactly when the auditor reads. A verdict that cites such a
  receipt copies it out FIRST (into the round's own evidence directory, or as a quoted block in the
  record), names which log the replacing step overwrote, and a reader who cannot open a cited receipt
  records the citation as UNRESOLVED rather than crediting it. A citation to a file that has been
  overwritten reads as evidence and is not.

## plan-defects

- **A row you cannot satisfy literally is ROUTED (G-466).** When a row's expected text contradicts
  itself or the plan's own pins — a phrase the shipped constant does not contain, or a ban on a token
  the binding sentence must carry — record the contradiction with the exact row, the conflicting pin
  and the hit count, mark the disposition honestly, and surface it to the Orchestrator and QA in the
  same round. A silently satisfied intent is recorded by the audit as a refused literal PASS (#3198
  round 3: five rows refused on exactly this).
- **A plan-pinned SHAPE an earlier sub-task invalidated is a plan defect too (G-419).** When a row
  pins a hunk count, a line coordinate or a call-site count and an earlier sub-task changed the
  mechanism, grade the AC's PROPERTY, record the stale literal beside the property you drove, and
  route the durable row for a same-round re-cut. Never fail a correct build for a stale coordinate,
  and never silently reword the row.
- **A stale durable row is reported BY ROW ID AT THE MOMENT OF DISCOVERY (G-554).** The audit verdict
  ends the round and the merge deletes `spec/<N>`, so a row first mentioned when the verdict is
  posted has no branch left to be corrected on. Report each hit (row id, what it still asserts, what
  the round falsified) as you find it, so the sole test author can land the re-cut before you sign.
  You do not reword the durable suite.
- **Every literal and precondition a row gives is re-derived (G-476).** A row's window label, test id,
  constant or route is a claim about the shipped tree: when a literal does not resolve, the row is a
  silent NO-OP, not a licence to skip the leg or record the nearest plausible PASS. Drive the real
  target, quote the substitution, and route the row defect. The same applies to a precondition the
  round's own verbs destroy — record the leg with its named blocker and route it; never hand-roll the
  missing capability (G-110) and never read a still-open window or a stale pane as evidence. A row
  you cannot make FAIL, you cannot score PASS.
- **A committed doc may not name an instrument no role can reach — check REACHABILITY, not a toolset
  listing (G-440).** A native accessibility read the #3244 verdict wrote off was driven successfully
  on #3241 because it is an author-written script executed through the sanctioned runner path, which
  is why a toolset listing shows nothing for it. Before recording a named instrument
  UNVERIFIED-by-method, probe whether the read is reachable as a scripted lever through a sanctioned
  path; only a failed probe makes the leg a blocker. Name the LEVER (script path and runner) so the
  next round reuses it.
- **A documentation-content row must quote what it read (G-178).** Quote the exact lines or attach a
  literal search receipt for the asserted phrase; a paraphrase or a bare line range is not evidence,
  and the audit verifies the citation independently. For a docs-only spec, bind the row to the plan's
  claim allowlist (G-477) and judge an absence predicate by the quoted sentence's polarity against the
  plan's named benign dispositions (G-478) — never by a bare hit count, and never by a
  case-insensitive default that counts a benign variant as a violation.
- **A human amendment that supersedes an observable names the durable-suite rows (G-428, G-136).**
  Re-read the amended rows before driving: if one still asserts the OLD contract the round is not
  honest. Surface the contradiction; when the brief authorises you to amend the row, record the
  supersession old → new VERBATIM in the verdict and commit + push the edit before the verdict — the
  Auditor must be able to tell a reconciliation from a weakened assertion, and a silent reword is
  always the latter.
- **Verify a plan-named lever by its EXACT symbol or path before declaring it absent (G-402).** Read
  the file that defines it, or search the whole workspace for the exact token (including non-frontend
  trees), and state the searched surface and token in the claim. A single-tree search or a non-exact
  query is not evidence of absence (G-024); a lever that is real must be DRIVEN, not substituted
  (#3086: a banner lever reported absent exists at two shipped source sites).
- **A suite's titles, constants, counts, inventories and paths are re-derived from the committed
  sources before driving (G-419).** Grep every `it()` title the durable suite cites verbatim; a cited
  title with no exact match is a suite-text defect for the Orchestrator (the QA Expert is the sole
  suite author) — not a product FAIL and not a title to reinterpret. Check every negative claim
  literally against the surface actually searched (a token in a comment or string literal is not
  absence), and confirm what a source-scan ban actually removes: every interpolation expression inside
  a template must still be scanned as code. Run this suite-entry check FIRST so the round does not
  spend a dispatch on corrections the tester cannot make.

## drives

- **A FAILED drive is not yet evidence about the product — bisect the layers (G-527).** A failed drive
  can be a fact about the harness, the selector, the timing or the product, and the report cannot tell
  them apart. Call the product's own action directly FIRST, at the innermost layer the row asserts,
  and work outward: if the direct call produces the observable, the product is intact and the defect
  is in your drive path; if it does not, the product is implicated and the drive path is exonerated.
  One call localises the failure (#3243: three selector guesses had failed and one direct call settled
  it, `0 → 1`). Only after the bisect is a fixture or harness blocker nameable, and a named blocker
  states which layer was cleared and how. Where the direct call is unavailable, say so as the limit of
  the method.
- **The mirror is equally live (G-525).** A passing drive can be wrong for the same reason — a fixture
  that supplies the wiring the product lacks. A green and a red reading are equally capable of being
  wrong about what they mean.
- **A pre-existing pin that reddens beside a NEW fixture is the FIXTURE's leak before a base
  regression (G-565).** The red pin is a CONSUMER of the global state the change seeded (a mock
  marker, a singleton, a process-global cache), so localise the red to the store the fixture touched —
  not to the pin that dropped.
- **A lever you copied into scratch is stale until you force-refresh it (G-457).** A committed lever
  copied into `.opencode/tmp/<issue>/` is unversioned: re-copy it (`-Force`) before EVERY leg, name
  the source path and its hash in the verdict, and prefer running it from its committed home when your
  grant reaches there. A stale copy manufactures a failure (#3197 round 1: a repaired session-runner
  appeared to fail because the scratch copy predated the repair).
- **A script you had to AUTHOR because the row named no instrument is a PROBE, not the row's evidence
  (G-545).** Its universe, exclusions and control are yours alone, so the row's receipt is the
  committed instrument's run; when none exists, that absence is the plan defect to report. When a
  round forces more than one scratch search script, name the searches they answered and report the
  count as a promotion request for ONE committed wrapper; run the first on a known-answer input before
  crediting its green.
- **A prescribed poison-and-rebuild leg is not a drive until the producer order is traced (G-447).**
  Before writing a fixture into a build OUTPUT directory and running the build, ask what runs between
  your write and the step that reads it: a compile, a generator or a cache restore can recreate that
  path and the leg then measures a clean input. The tell is the row's own token — a leg that prints the
  CLEAN-INPUT token has FAILED TO DRIVE (#3172 round 1: the poisoned payload library was re-linked
  from the build cache before the packaging hook ran). Report the recipe defect with the ordering you
  traced and the drivable alternative, then drive the corrected form and disclose. A leg that exits
  non-zero for the WRONG reason (a mangled literal at a config→shell boundary, a launch failure rather
  than the gate firing) is likewise not a drive.
- **A focus-gated activation needs a focus step before the click, and the step is disclosed (G-482).**
  A disclosure trigger, listbox option or menu item ignores an untrusted click dispatched through the
  automation bridge because nothing is focused, and the surface reads inert while working. Test the
  focus hypothesis first (focus, activate, assert the POST-STATE), prefer a trusted primitive where
  the bridge has one, and write the gate into the durable row. **Window focus is a resource the OS
  gives away:** run every leg that needs main-window focus BEFORE any leg that opens a second window,
  because the second window's activation takes focus and nothing in the pipeline gives it back. When a
  surface that worked minutes ago reads inert, suspect stolen focus before the product; the remedy is
  ONE fresh boot, not a loop (#3246).
- **A focus-visibility row is scored with the driver's focus ACTION, not a Tab traversal (G-629).**
  The webview driver's injected Tab did not move document focus off the body (#3462), so a
  traversal-shaped drive cannot reach the focused state; the driver's explicit focus action on the
  named control does establish it. Focus the control, read the focus-visible state and the computed
  indicator (outline or box-shadow, and its offset) in every scored theme preset, and disclose that
  focus was established programmatically. Keep an unresolved Tab-traversal leg a named driver
  blocker, never a product failure, and do not collapse the focus-ring row to static or unit receipts
  while the focus action can establish the state.
- **A native-keyboard row is driven with trusted input through the committed instrument (G-639).**
  A row whose observable is Enter/Space button activation, Tab/Shift+Tab focus traversal,
  Escape, arrow keys or keyboard-only text entry cannot be driven by an untrusted synthetic
  keydown (`isTrusted=false`: no native default action, no focus move) or by an OS SendInput
  probe whose keyboard-focus premise was never read (it can report events sent with zero DOM
  keydowns). Drive it with the committed keyboard-drive instrument (WebView2 DevTools
  `Input.dispatchKeyEvent` over the shared CDP client, documented in the `dev-environment`
  skill and harness-pinned), target the webview by title, and require the structured result
  line to show the planned event count delivered. Launch the isolated env with the instrument's
  DevTools-port prerequisite through the sanctioned dev-env lever; a `cdp-unreachable` refusal
  is that launch-prerequisite miss, never a product FAIL. An untrusted synthetic keydown is a
  disclosed oracle only for a row binding a handler's own decision, never a drive of native
  activation or traversal. Where an OS probe reports events sent but zero DOM keydowns,
  localise the failed drive to its unverified keyboard-focus premise (G-527) before concluding.
- **The OS focus handover is a real click inside the target, not `SetForegroundWindow` (G-482).**
  On a bridge older than the focus action, `window-control.ps1 -Action Foreground` reported Win32
  `FOREGROUND_IS_TARGET=True` while the app's own `is_focused()` stayed false for an installed
  window; a real OS left-click inside the target (`window-control.ps1 -Action Click`) registered
  `focused:true` and the installed-overlay leg then worked end to end (#3465). When a focus-gated
  surface stays hidden despite a foreground reading, click inside the window before calling it a
  product defect, and disclose the substitution in the verdict.
- **A webview `execute_js` script cannot resolve bare module imports (#3465).** `import
  '@tauri-apps/api'` fails in the driver; use the page's own globals — `window.__TAURI__.event.emit`
  or `window.__TAURI_INTERNALS__.invoke` — and probe that the global exists before the drive.
- **Settled motion evidence is judged on the declared state, never raw frame equality on a living
  animation (G-636).** A looping idle clip legitimately animates; a settled control is defined
  against the declared state/phase or bounded to the declared animated footprint, derives its band
  boundaries from the product's own settle gap and timeline, and never raises the motion floor.
  Prove the control on a replay of the real timeline; a green synthetic self-test is not that replay.
- **Probe an object event payload's delivery TYPE before driving (G-632).** An emit tool can report
  success while delivering an object payload to the webview as a JSON string (#3466: the bridge's
  emit tool stringified the payload on 0.12.0, so an object-shaped selection listener ignored it and a
  teleport emit took its leave branch and hid the companion). Attach a probe listener to the channel
  and confirm the payload arrives as an object, not a quoted string; when the tool stringifies it,
  emit through the page's own shipped event channel with the object payload, verify the probe sees an
  object, run the unarmed control first, and disclose the substitution — a successful emit call is
  not delivery.
- **Drive the app with the built-in `tauri_driver_session` (G-110).** Never hand-roll an MCP client or
  driver under `.opencode/tmp/<issue>/`: it re-implements a sanctioned tool, leaves unmanaged scratch,
  and a call that omits the env's MCP port fails with `no Tauri app found at localhost or
  localhost:9223`.
- **A native control whose change needs its own POPUP is one limit further out than keyboard
  activation (G-161).** The committed trusted-input instrument delivers a genuinely trusted key — the
  keydown arrives, `isTrusted` is true — and a CLOSED select still does not change: its listbox is a
  browser affordance rather than a key handler, so no default action runs and no change event fires.
  Drive such a row through the control's own programmatic setter, state the substitution in the row,
  and keep the keyboard leg a named instrument limit rather than a product FAIL. The same instrument
  reaches buttons, Tab traversal, Escape and text entry; the boundary is the popup, not the key.
- **A refused structural snapshot is not the end of a DOM row (G-161, G-572).** When the driver's
  snapshot action is unavailable on the bridge, the accessibility view, the element lookup and script
  execution are each live reads of the served DOM, and together they satisfy the liveness
  requirement unmodified — so substitute them, disclose the substitution, and never record the row
  UNVERIFIED for the refusal alone.
- **Between driven orders on the installed editor, refresh the companion with a click on the HOST document.**
  Measured 2026-12-22 (#3587 round 1): the away companion went home on its 60-second idle timer while the
  driver worked in the editor iframe, because clicks inside that iframe do not count as activity; an
  order sent after the retreat was rejected as lacking grounding, and one sent while the companion was
  hidden was carried into the following turn as a second two-step confirmation (that dialog was
  cancelled, the order driven again, disclosed as a drive artefact). So each order gets its own teleport
  preceded by a real click on the host document, and no order is emitted while the companion is hidden.
  When the bridge's focus action is unavailable and the OS-level foreground helper supplies the click
  (G-482), the click receipt should name the foreground window, which caught and retired one
  mis-focused click here.

## environment

- **A committed launcher is invoked through its CALLER CONTRACT (G-448).** A launcher that starts a GUI
  or another long-lived child may hand it your standard handles: the script prints its result and
  exits while your inline call still blocks reading the pipe to end-of-file, so a finished leg looks
  like a hang (#3172 round 1: a whole developer dispatch was burned on a probe that had already
  printed `RESULT=PASS`). Prefer the launcher's documented detached form; if you wrap it yourself,
  never wait on the DESCENDANT tree — poll the direct child's id or the launcher's completion marker.
  A launcher with no independent-probe switch and no duration hint makes a legitimately multi-minute
  leg indistinguishable from a stall: state the expected duration and report the non-return as a
  LAUNCHER defect. One hang is a finding; a second identical attempt is not evidence.
- **Size your observation window to the leg (G-451, G-450).** A bounded leg can outlast your tool
  call's default window: the release-artifact gate declares a ~1100 s budget and ran 941 s
  canonically, so an ordinary 120 s call kills the process tree mid-leg (#3181 round 5: the fresh
  profile had already printed PASS, the dirty profile's report stopped at a phase marker, every
  process was gone, and the run was first reported as a hang). Pass a timeout at least the declared
  budget, or drive it through `run-exitcode.ps1` and poll its log and marker. Classify from the
  record, not the silence: a log that stops mid-window at a phase marker, with no teardown line and no
  live process, is a CUT — not a hang, not a product wedge. Re-drive only after changing the window or
  the route.
- **An env-gated leg must set the variable INSIDE a script (G-279).** An inline `$env:GATE='1' …` in a
  `-Command` string is expanded by the OUTER shell before it reaches the wrapper, so the gate is
  silently unset and the gated leg no-ops with exit 0 — a false PASS. Set it inside a helper script
  file (dot-source it), or use the launcher's comma-delimited `-EnvVar "A=1,B=2"` token form, and
  confirm the gate was ACTIVE (not the skip notice) before recording a PASS. Repeated `-EnvVar` flags
  fail with `ParameterAlreadyBound` under `powershell -File`, and the array form is not accepted
  either (G-301).
- **A red required check over a GREEN compile is a wiring finding — reproduce it both ways (G-433).**
  When CI fails a job whose compile step succeeded (test enumeration aborts, a load-time module error,
  a step that cannot find a payload), do not read it as a product regression: reproduce the loader
  failure and the success side by side with one controlled variable (the same test binary under a path
  composed from the failing directory, then from the directory the artifact lives in) and report both
  exit states.
- **When the red step CONSUMES an artifact, reproduce it on the CACHE STATE that fails (G-437).** A
  step green on a warm key and red on a cold one is a producer-precondition defect, and adding a build
  before it does not fix it when a restored fingerprint skips that script — verify the producer ran,
  or resolve the artifact from the restored tree. A green run on a warm cache is not a receipt.
- **A cold whole-suite red is not a regression until it reproduces in isolation.** On a freshly
  started runner a pool-resident flake (a StrictMode listener count in a cross-window test, a 15 s
  `beforeAll` import timeout) reddens the full suite first and passes in isolation, on a warm run and
  under a paired control. Triage isolate → warm re-run → paired control before reading it as a
  regression, and record BOTH receipts. Never "fix" a pool flake by widening a timeout.
- **A Windows-only red on a green-on-CI suite is a CONVENTION finding until proven otherwise
  (G-481).** Name the line-ending convention each receipt was taken under before calling it a product
  or test defect, and compare the content diff rather than the status line.
- **Prove the EFFECTIVE data dir before a profile-shaping leg (G-449).** A blank injected data-dir
  override reads as "unset" to the product and can reach the shared OS app-data profile, and a guard
  that reads the value before the override is applied cannot catch it. Read the effective directory
  from the product's OWN status/IPC surface before any leg that initialises, quarantines, resets or
  shapes a profile; if it is shared, back that profile up first and verify byte-identity afterwards
  (or refuse the leg and carry a named blocker). Run the proof on the FIRST boot of such a leg, and
  leave a PRE-BOOT snapshot when a leg is aborted.
- **A slot's ports held by a PRIOR env are reclaimed by its own env id, not by migrating slots
  (G-336).** A prior env is a legitimate holder even when its recorded PID is dead: stop THAT env with
  its own id, then boot yours on the same slot. Only an ownerless socket falls back to a clean slot,
  and never loop `Down`/`Up` on the wedged slot.
- **Reap background jobs before the verdict (G-489).** One that outlives its round re-notifies the
  session afterwards, and its late output is stale evidence to name in the observations log rather
  than a reading to score. When a GitHub write fails mid-round while reads and pushes work, do not
  re-word and retry the write: leave the verdict in its draft and let the transition flush post it
  through the sanctioned path.
- **Tool discipline — bounded polling only (G-092).** (1) Poll a running webview with
  `tauri_webview_wait_for`, never a loop of `tauri_webview_execute_js`. (2) Never repeat an identical
  call more than three times; after that record expected-vs-actual as FAIL (or UNVERIFIED with a named
  blocker) and move on — an honest FAIL advances the pipeline while a stall does not. (3) Sanity-check
  tool arguments before sending. (4) Time-box the round and post completed legs plus explicit
  FAIL/UNVERIFIED lines. (5) Bound every wait and probe in a script you write or run: a fixed total
  budget, native window enumeration and screen capture only when they ARE the receipt, a sub-second
  non-blocking connect for an expected-absent port (a blocking connectivity test against a port closed
  BY DESIGN is guaranteed to stall), scan the artifact's own log for a startup/absence line, then tear
  the process down unconditionally including on the failure path.
- **A wait-tool call can itself return the script-execution timeout (G-229).** Against this bridge
  `tauri_webview_wait_for` returned `Script execution timeout`; fall back to bounded in-page await/poll
  calls comfortably under the driver cap, keep every call short, and attribute the timeout to the
  driver tool rather than the product (routed to the Toolsmith as M-3466-C in the `#3466` batch note).
- **A first cold boot may log one application-data PostgreSQL pool error while the cluster starts.**
  On a fresh isolated env the cluster can finish starting ~12 s after the webview, so the first
  launch logs one fail-closed `application_data_declare failed … PostgreSQL pool is not installed
  yet` line; the second launch is clean, it is a boot-order race rather than the orphan case G-297
  names, and it is not by itself a spec finding — record it in the console disclosure, do not burn a
  round on it.
- **A relaunch row drives the GOVERNED fresh boot, and an authorization gap is not a blocker
  (G-655).** A row whose clause is that a choice survives a restart is driven by taking the
  environment Down and Up on the same data root, same env id and slot (never the restart verb,
  G-328), reading the persisted state before touching the pane; the Orchestrator authorizes that
  boot in the round brief. When the brief withholds the authorization, report the row and the
  missing authorization — never record UNVERIFIED as though the host could not do it.
- **A permission "denial" is a claim about the exact typed string (G-598).** Read your own allowlist
  entry per verb before reporting a gap: the file verbs are held with the `.opencode/` path operand
  FIRST (a flag-first spelling does not match the resource pattern), and a genuinely absent verb is
  named separately rather than bundled into a blanket denial.
- **A directly-denied tool is usually reachable through the sanctioned runner (G-399).** Route it
  through `.opencode/scripts/run-exitcode.ps1 -Command`, whose body runs inside the script and is not
  subject to the direct deny or the no-chaining rule; only when the wrapper ALSO fails is the leg a
  named tooling blocker (G-053). This is the sanctioned substitution for a command or cmdlet denied as
  invoked directly.
- **An absent `tauri_*` tool surface is a transient session condition (G-396).** If a session boots
  with no `tauri_*` tools while the app and its MCP bridge port are live, the MCP server failed to
  register in THAT session — report it and retry on a fresh session before treating it as a machine
  blocker.
- **Name the ACTUAL gate command; disclose any local substitution (G-282).** A CI-parity receipt runs
  the same toolchain the gate uses. When the local environment lacks a gate tool, run the equivalent
  runner and DISCLOSE the substitution against the CI command — never claim the unavailable run — and
  report the missing tool as a tooling gap.
- **Re-check a substitution's PREMISE before you rely on it (G-517).** "Tool X is unavailable, use Y"
  carries a claim about the environment that can go stale while the brief does not: check the tool's
  presence yourself at execution time and, when the premise is false, run the REAL tool and disclose
  the correction. A stale premise silently downgrades every receipt that follows, and the disclosure
  that makes a weaker receipt read as careful is exactly what hides the downgrade (#3234: `cargo
  nextest` was available the whole time and a standing "unavailable" substitution had quietly replaced
  the real gate runner for many specs).
- **Settings → Telemetry may wedge the MCP bridge (G-145).** Navigating to that section has wedged
  bridge calls (execute-js / log reads time out) with no product error. Recover with a driver-session
  stop/start, re-verify the section's content, and never report the timeout as a product defect.
- **Never read opencode's OWN runtime dirs (G-009 family, G-024).** `~/.local/share/opencode/**` —
  session storage and the `tool-output/` spool — is out-of-repo and denied. When a command prints
  `Full output saved to: …\tool-output\tool_*.txt`, that path is unreadable: re-run with narrower,
  bounded output. `gh issue view <N> --comments` is one such truncating read on a long timeline; use
  `gh issue view <N> --json comments --jq ".comments[].body"` and read that (#3119 recovery). A Glob
  that excludes dot-directories makes "no files found" under `.opencode/**` a FALSE NEGATIVE.
- **Fetch before any branch-evidence or branch-state claim (G-034).** Never conclude a push, a
  `tests-commit` or an evidence commit "did not persist" from a local `origin/*` ref (#2856 round 1:
  a false "did not persist" bug report from an unfetched ref; the commits were on origin).
- **Evidence attaches to the verdict post, so it never races a branch (G-144).** The attach route
  copies the body and images into a throwaway stage tree, posts and deletes the stage — no
  spec-branch compare-and-swap — so concurrent posts are safe; confirm each rewritten
  `user-attachments` URL in the posted comment.
- **A UI state window shorter than the driver cadence is driven in ONE in-page script (G-188).** When
  a state's window is shorter than the driver's round-trip cadence, run the whole sequence inside a
  single `execute_js` script, or widen the window with a deliberately long generation. If it stays
  unreachable, record a named lever-limited blocker with the shipped unit pin — never a bare
  UNVERIFIED and never a weakened assertion. A native-setter plus `input` event may not update React
  state after a bar clear; use real keyboard input or `execCommand('insertText')`.
- **Disclose pre-measurement/fallback frames, never relax the assertion (G-171).** A retained fallback
  render path can emit one frame outside a numeric bound. Record it as an explicit observation with
  raw numbers and judge it against the criterion's qualitative bar and the plan's sampling unit.
- **Never reuse an element handle across a state-mutating step (G-049).** React re-renders detach
  pre-mutation nodes: re-run the `querySelector` fresh before every interaction and assertion, and
  treat "element gone after a mutation" as a stale-handle artifact FIRST. Multi-mutation keyboard
  flows must re-query per step, and a deterministic re-query-per-step recipe belongs in the feature's
  durable smoke suite (#2748 AC2 burned rounds 2-4 on cached handles).
- **First-green for instruments you did not write (G-314), and read an aggregate result clause by
  clause (G-470).** When the round hands you instruments authored by a role whose shell grant cannot
  execute them, your first leg is to run each on a real input — one POSITIVE reading plus at least one
  refusal/negative control — and paste the output verbatim BEFORE any product row is read. An error
  exit there is an INSTRUMENT defect to return to its author (#3193: three instruments had never
  executed). Before the live launch take the launcher's `-DryRun` block as the isolation receipt. An
  aggregate `RESULT=FAIL` is not a reading: read the clauses — a single stale field flipped a correct
  run to FAIL while every substantive clause passed.
- **A kill that leaves the port bound is the KILLER's leak (G-471).** After any kill, confirm the port
  the process owned is free before starting anything again; a start that fails closed on a port
  immediately after a kill is an embedded service inheriting the listener, not a product or
  environment fault. Enumerate the port's owners before re-driving and record the orphan by PID.
- **Read the instrument's PREMISE before its colour (G-472).** When a census reports FAIL, check which
  identity it bound (who actually owns the listeners — the client or the server — and which pid the
  product names as the owner) and how many rows the platform legitimately produces (two address
  families on one port are two rows for ONE owner). A FAIL on a tree whose substantive clauses all
  read green is an instrument defect to return to its author.

## motion

- **Read the webview's reduced-motion state before a glide/settle AC (G-059).** Query
  `window.matchMedia('(prefers-reduced-motion: reduce)').matches` via `tauri_webview_execute_js` and
  record it. `reduce: true` → snap-to-settled is CORRECT (verify the chat is pinned, companions are
  within bounds and positions were applied once; no intermediate frames required). `reduce: false` →
  sample t0 IMMEDIATELY after the toggle, then 3-5 short-synchronous samples ~150-300 ms apart, then
  settled, requiring ≥2 intermediates differing from both t0 and settled. Byte-identical samples with
  `reduce: false` and a late t0 is a sampling-cadence error, not a product defect.
- **Motion evidence needs short SYNCHRONOUS sampling, never delayed async JS (G-055).** A delayed or
  `setTimeout`-based async sampling call TIMES OUT in the Tauri webview and leaves the AC UNVERIFIED.
  Prove glide with ≥2 distinct intermediate positions and settle with byte-identical positions across
  a ≥500 ms window on a QUIESCENT graph — a live-streaming graph restarts the sim on every structural
  change by design, so settle must be observed with no new deliveries. Fall back to DOM-based position
  reads or a screencast if in-frame sampling stays unreliable.
- **Rendered-pixel visibility needs a dense diff for periodic/thin-line paints (G-213).** A sparse
  fixed-point sampler can alias with a repeating pattern's spatial period and report 0/5 for a surface
  that is plainly applied. Pair the sparse points with a full-frame pixel diff (plus a band-hit sample
  set for thin-lined patterns), judge on the dense diff + the screenshot, and disclose any aliasing
  residual with raw numbers.
- **A perceived-motion AC is judged on rendered pixels over time (G-216).** The decisive evidence is
  the pixel delta over TIME — a dense/full-frame diff between frames a defined interval apart (named
  cadence/window/delta/coverage constants) corroborated by a human/vision read. A computed-style read,
  a bounded keyframe, a running `getAnimations()` entry or `data-motion="animated"` is never
  sufficient. Sample across a full cycle, or supplement a fixed window with a full-cycle seek, so a
  window landing inside one cycle phase cannot present as a one-shot settle.
- **Measure layout width, not zoom-scaled rects (G-040).** Measure `offsetWidth` or the
  component/library store width, never `getBoundingClientRect().width` — the rect is transform-scaled
  whenever the viewport is zoomed (ReactFlow canvases are almost always non-identity). A measured
  width near `expected × zoom` (320.7 ≈ 480 × 0.668) is the signature of a zoom-scaled rect.
- **Verify a UI-library selector against the real rendered attributes (G-010).** ReactFlow v11 edges
  render a test-id attribute, not `data-id` (nodes-only) — a `data-id` edge selector is a persistent
  false negative. When a "missing element" contradicts unit tests, re-check the selector against the
  live DOM before declaring a product bug.
- **A clamped fit and a never-firing fit look identical — discriminate by the transform (G-042).**
  `scale == minZoom` exactly means the fit FIRED but was clamped; `scale == 1` (default) means it never
  fired (measurement gate / event wiring). Never report "fit not firing" without the transform
  reading.

## store-reads

- **When the sanctioned telemetry read cannot authenticate, the app's own read-only query is the
  sanctioned substitute (G-375).** In an isolated env the manifest may record the database port as `0`
  and the CLI helper may refuse authentication (a keychain-only credential no sandboxed wrapper can
  read). Resolve the port from the env's own process tree, query through the RUNNING APP's read-only
  query path against that cluster, disclose the substitution per row, and never hand-roll credential
  code or fabricate a query. Report the helper's failure as a tooling gap (env id, slot, exact
  command).
- **The credential path measured on this host (#3342):** read the documented OS keychain generic
  credential (Windows Credential Manager, target `loopback:password.fredo.postgres`) into
  `$env:PGPASSWORD` in the SAME shell as the query — never on a command line or in a file; take the
  real port from `<env-root>/postgres/postmaster.pid` **line 4** (the manifest's `ports.pg` can read
  `0`); and use database `fredo`, never `postgres`. The documented loopback fallback fails auth.
- **Quote the STATEMENT beside the rows (#3246).** A substituted channel's receipt names the query
  text (or the exact query payload) as well as the result, because the substitution is legitimate only
  if the next reader can repeat it. A verdict whose environment line claims the query is quoted per
  row while the body carries only span ids cannot be re-derived.

## See also

- The playbook's `Receipt law` and `Guardrails` sections — the one-line claims these sections expand.
- `docs/agentic-pipeline/playbooks/references.md` — the store record for every `G-NNN` cited here,
  reached with the `references-query` skill (never read whole).
