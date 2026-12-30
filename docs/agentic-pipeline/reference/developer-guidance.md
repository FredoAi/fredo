# Developer guidance — expansion for `playbooks/developer.md`

Read on demand. The playbook states each rule as the prohibition and the test that falsifies it;
this file carries the worked cases, the receipt recipes and the expansions. Section headings mirror
the playbook's, so you can navigate either way.

## Workflow

The two steps that most often go wrong, expanded.

**Worktree base.** `create-worktree` checks out a remote-tracking ref, so its freshness is the last
`git fetch`. Read the commit you are detached at (`git rev-parse HEAD`) and compare it with
`git ls-remote origin spec/<N>` before editing; a first push rejected non-fast-forward is the
signature of a stale base, and the repair is a fetch plus a rebase onto the CURRENT tip — never a
re-push of the old commit.

**Worktree-vs-root anchoring.** The `write` tool anchors at the workspace root, not your worktree.
After any multi-file edit, `git status` from inside the worktree is the check: an empty worktree diff
with non-empty root diff means every edit landed in the wrong tree, and re-applying them is cheaper
than discovering it at push time.

**Publishing a spike record.** On a spike-profile issue you are the publisher, so the linter run is
the one mechanical gate you own before the draft leaves your worktree:
`powershell -NoProfile -File .opencode/scripts/check-source-trust.ps1 -File <record.md>` (the bare
`-File` spelling runs the same check). When it reports violations, send the draft back to the
Orchestrator rather than editing it — a publisher adds no research judgement. The linter enforces
the source-trust standard (`docs/agentic-pipeline/source-trust-standard.md`); read the
`source-trust-lint` skill (`.opencode/skills/source-trust-lint/SKILL.md`) for its flags, report
format, exit codes and violation codes.

## Verification (definition of done)

A receipt table worth copying into your verification comment:

| Claim | The receipt that carries it | The receipt that does not |
|---|---|---|
| the crate compiles | `cargo check --locked` at the pushed tip | a green run from an earlier commit |
| lint is clean | clippy in the CI invocation form | `cargo check` alone |
| the test set runs | the runner's executed count + profile | a filtered run that selected nothing |
| a shared literal is safe | the full suite that owns its consumers | the module you edited |
| a guard cannot pass vacuously | its planted-violation control, red then green | the guard's green run |

## Guardrails

The worked cases behind the rules the playbook states compactly. Each names the record that owns it.

- **G-525 (seam without a caller).** The canonical shape: a registration function defined, exported,
  barrel-re-exported, owned in the plan — and called only from tests. The product's registry stayed
  empty, so every item classified `unknown`, and the suite was green because the dispatcher's own
  `beforeEach` supplied the registration. Before reporting a seam done, open the production mount and
  confirm the call is there; if the only call site is a test, the seam is not wired.
- **G-527 (a red tree you did not cause).** Three numbers make the claim falsifiable: the baseline
  count before your edit, the count after your commit, and the count after a scratch re-point of the
  files a later capsule owns. If the last equals the first, the delta is outside your ownership. The
  scratch edit is reverted byte-for-byte and never enters the commit; the report says it was scratch.
- **G-520/G-476 (a pin nobody could fail).** Ask the differential question in the form the record
  asks it: name the one-line mutation that must redden the pin, and show the record observing it. A
  pin that only ever ran green is a hypothesis, not a guard. When the pin is a comparator, mutate the
  comparison itself — corrupting the input proves the subject can notice a difference, not that the
  comparator can report one.
- **G-443 (the tree a receipt belongs to).** A number taken in a tree that could not produce the
  defect is true of that tree and false of the claim. Say which tree, at which commit, in which
  state, and reproduce the gate's condition before interpreting a red.
- **G-531 (a test you could not run).** Withdrawal is the correct call, and it must be spoken: what
  the test would have proved, why it could not run, and what unblocks it. An unspoken withdrawal is
  indistinguishable from a test that was never written.
- **G-524 (the population of a reading).** A module-scoped filter cannot prove a crate-wide
  invariant, and a scan that matched nothing reports every item correct over an empty domain. Quote
  the executed count and the population it was taken over.
- **G-627 (capturing a native command's non-ASCII output).** Windows PowerShell 5.1 decodes a native
  child's redirected stdout through the console OEM code page, so a pin that compares a non-ASCII
  character in a rendered report against the expected literal receives mojibake and reddens on a
  correct product. Set the console output encoding to UTF-8 around the capture and restore the
  previous encoding afterwards, or assert an ASCII-safe form; prove the codepoints on the run and
  never relax the literal to the mojibake. Read a non-ASCII mismatch against a correct-looking
  literal as a capture-encoding defect first. The harness ships a shared capture helper for its own
  pins — route a new pin's native capture through it rather than writing a raw capture beside it.
- **G-690 (a marker assertion that reads its own opposite).** A pin that asserts a printed line's
  presence or absence names the line from its start: PowerShell's default matcher is unanchored and
  case-insensitive, so a literal like a measured-marker is satisfied by the unmeasured line that
  embeds it as a suffix. Where one marker literal is a prefix or suffix of its negation, assert both
  together and exercise the pin on a fixture whose output carries both lines; state the case mode.
  The same duty covers a captured body: open the reader's source for its boundary rule before
  pinning the content (a body capture that stops at the next heading never returns that heading
  line), then assert the body before the boundary and the tail's absence.
- **G-628 (the scan scope of a report pin).** Scope a pin's assertion to the line or section that is
  its subject — select it by its label and fail with a named error when the selection is absent —
  never the whole report. Another figure's meaning text can legitimately name a token that matters
  only where the subject line renders it, and a whole-report scan then reddens on correct output as
  soon as an unrelated section adds the word. Keep the narrowed assertion failable: a defect
  printed in the subject region must still redden it.
- **G-630 (keying a completion under an async lifecycle).** Observe the live tool's lifecycle
  ordering before keying pending state: a dispatch tool that returns before its child closes
  delivers completion after the dispatch record closed, so an attach gated on the dispatch still
  being pending never fires, and state keyed by the parent (never consumed) serves the next dispatch
  with a stale snapshot. Identify the child from the live dispatch result at dispatch time, key
  pending state by the child, consume it once on child close, and patch completion onto the record
  when the child closes. Pin the live order (completion after the dispatch record closes) and a
  two-dispatch negative proving no stale snapshot carries over; a pin that pre-seeds the production
  map with the assumed key cannot catch a wrong key.
- **G-405/G-339 (the `dev-verify` draft and its flush title).** The transition flush derives the
  posted title from the DRAFT FILENAME (`dev-verify-ST-1-ST-3.md` → `## Developer ST-1-ST-3 —
  verification`), while your body heading may spell it `ST-1/ST-2/ST-3` — so posting the draft through
  `comment` and leaving the file in place produces a SECOND, duplicate verification comment under a
  nested heading. Keep the filename stem's ST spelling and the body heading's identical, or move the
  draft out of `.opencode/tmp/<N>/` after your `comment` call, so the `implementation → testing`
  flush cannot repost it (#3468; the machine-side consume-on-post / file-keyed dedupe is
  M-DEVVERIFY-IDEMPOTENCE / M-DEVVERIFY-TITLE in the `#3468` machine batch note). Any
  suffix — `-round2`, `-r2`, `-followup` — derives a different title and, when posted through
  `comment`, the flush re-posts the body as a duplicate comment; #3487 re-posted three drafts this
  way (M-3487-C in the `#3487` batch note). **On a RETRY round do NOT reuse the round-1
  `dev-verify-<ST-id>.md` filename**: the flush's idempotency matches a posted TITLE and is
  round-blind, so a reused filename is skipped AND the draft is DELETED — round-2 verification
  evidence can be silently lost (#3507 round 2: both `dev-verify-ST-1.md` and
  `dev-verify-ST-3.md` were deleted because round-1 comments carried the same titles; recovered
  only by reposting under `(rework, round 2)` headings). On a retry round write a
  round-distinguished flush draft (e.g. `dev-verify-ST-1-round2.md` — the title differs from
  round 1, so the flush posts it once) and let the `implementation → testing` flush publish it,
  or write the body to a file name the flush does not claim (not `dev-verify-*.md`) and post it
  through `comment`. The round-blind skip-and-delete machine lever is re-routed as
  M-DEVVERIFY-CONSUME in the `#3507` batch note.
  **The move-aside is NOT executable by the developer role** — its sandbox denies the move and
  delete verbs — and matching the filename stem to the body heading is NOT enough: #3531's
  `dev-verify-ST-4-ST-5.md` and `dev-verify-ST-6-ST-7.md` were posted via `comment` and re-posted
  by the flush under the same filename-derived titles (machine lever re-routed as
  M-DEVVERIFY-CONSUME in the `#3531` batch note). The reliable author-side form is: do not post a
  `dev-verify-<ST-id>.md` draft through `comment` at all — write the draft and let the
  `implementation → testing` flush publish it — or, when the comment must go out before the
  transition, write the body to a file name the flush does not claim (not `dev-verify-*.md`) so no
  live flush draft exists. **When you DO post that draft through `comment`, the call still passes
  `--prefix Status`**: the `## Developer … — verification` heading only selects the posted header,
  and the prefix gate is unchanged (#3541: two of three developers hit `ERROR: comment requires
  --prefix` on a `dev-verify` body and each retried with the prefix).
- **G-578 (the build wrapper's default target dir is the shared absolute dir).** `cargo-isolated.ps1`'s
  default now resolves the shared `apps/tauri/src-tauri/target` dir — the warm target of the
  Vulkan-only `llama-cpp-sys-4` engine build (no CUDA/nvcc path) — through cargo's own config
  discovery, so a worktree resolves the same absolute path as the main checkout and no longer re-pays
  the full engine build (#3468; the wrapper-default lever is M-CARGO-TARGET-WORKTREE-DEFAULT in the
  `#3468` machine batch note). For a genuinely parallel leg, or a live dev instance holding the
  artefacts (`os error 32`), pass an ABSOLUTE `-TargetDir` outside the worktree — the legacy
  escape-hatch path is `.opencode/state/cargo-target` — and still check the wrapper's printed
  `TARGET_DIR` before the build proceeds. A RELATIVE `-TargetDir` spelling is anchored at the script's
  own root, which from a worktree is the worktree root: `-TargetDir .opencode/state/cargo-target` read
  as a path inside `.worktrees/3593-e/` and re-paid the cold build (#3593). The wrapper also prints
  `TARGET_DIR_SHARED=` (`FALSE` names a dir that is not the shared default) and `-CheckTargetDir`
  reports a wrapper-vs-cargo mismatch (exit `4`).
- **G-282 (local runner differs from the CI test runner).** Local `cargo-nextest` may be absent;
  `cargo test --locked` runs all tests in ONE process, so the `applications::llm_server::engine`
  integration tests fail with `BackendAlreadyInitialized` on an unchanged tree while CI's
  `cargo nextest` (one process per test) is green. Disclose the runner substitution against the CI
  command, and never attribute those engine failures to the slice (#3468).
- **G-621 (a whole-file byte guard lives in another package's suite).** A one-line edit to a file
  that a committed digest contract freezes (for example a UI contract test pinning the SHA-256 of a
  Rust source file) reddens that suite, and a run of only your touched pins does NOT see it. Before
  declaring green, search the whole guard tree for the edited file's path and for digest/baseline/
  snapshot vocabulary, and run the covering suite — the leg owned by the other package is exactly
  the one a touched-pin selection omits (#3465 ST-1/ST-2). Re-cut the frozen digest deliberately in
  the same commit (quote old and new, state the product-neutrality argument); never weaken or
  delete the guard. A comment- or prose-only edit moves the bytes too, so sweep the landing set
  first and re-cut a moved entry with the guard's own normalisation (its own digest helper, never a
  hand-computed hex).
- **G-666 (a doc-driven generated artifact is a required co-change).** When you edit the source
  document of a checked-in generator (for example the notices document that feeds the credits
  generator), run the generator in the same commit and commit its output — never hand-edit the
  artifact — and run the staleness gate's covering suite (the generator's own test) before declaring
  green. A plan's zero-diff NFR or QA row does not forbid that artifact; name the generated path as
  the one allowed diff and report the gap to the Orchestrator if the row still binds zero-diff
  (#3505: the credits staleness gate reddened at testing on a round that implemented its plan).
- **G-635 (a shared event listener's emitter census).** A destination/identity guard on a shared
  event listener filters user gestures only; enumerate every emitter of the event — user gestures
  AND host-internal announcements or control tokens — and give each a disposition. Keep the
  destination predicate false for the internal label while routing that emitter through its own
  declared branch, and bind a green-green control for the internal emitter beside the red-then-green
  for the user-destination defect (#3465 round 2: an apps-only listener guard rejected the host's
  arrival announcement and the installed overlay never mounted).
- **G-631 (a late update on a composited row).** When one logical row exists under several session
  keys (the origin and its ancestor composited copies), a late in-place update must patch EVERY
  existing copy — the origin and its ancestor chain — with the same merge, preserve every other
  key, and never create a row for an absent ancestor. Verify on the copy the consuming view
  selects, not only the row the writer addressed: copies identical, absent ancestor gains no row.
- **G-534/G-342 (the exit-code wrapper's granted spelling for `developer`).** The wrapper
  `run-exitcode.ps1` is granted to this role in the bare `powershell -File ...` form only: the
  `-NoProfile -File` spelling is denied (measured #3471; the same parity gap as #3433 item 4). Drop
  the flag and use the granted spelling; the wrapper's `EXITCODE=<n>` line is the receipt. The
  permission parity fix is routed to the Machinist as M-3471-B in the `#3471` machine-batch note. The
  wrapper's inner `-Command` text is tested by the same chain rules, so spell it WITHOUT the call
  operator: a bare `powershell -NoProfile -File .opencode/scripts/<gate>.ps1` runs, while `& '<path>'`
  is refused whole by the `*&*` rule however it is quoted. A brief's copy-paste block carries the
  operator-free form (measured this round on every gate brief; #3612). `cargo-isolated.ps1` takes
  the same bare `-File` grant and appends `--locked` itself, refusing it in `-ExtraArgs` — pass
  only the extras that follow the `--` separator (its header shows the clippy and test spellings).
- **G-677 (a wave-boundary red that belongs to the sequencing).** A wave whose tip holds definitions
  no production code reaches cannot be green: the tree emits a build diagnostic, and the validation
  harness folds build diagnostics into the stream it parses, so the whole run reddens and the reported
  population is not the one measured. Name the diagnostic, the item it came from and the wave that
  owns the caller BEFORE repairing anything, and take the isolating reading — the same run with the
  diagnostics suppressed — so a sequencing artifact is never counted as a defect nor dismissed as
  pre-existing (#3600 wave A: 491/492 with the diagnostics suppressed, the one remaining red an
  environment fact). The remedy is the next wave's push, not an unrelated edit.
- **G-641 (a portaled modal dialog's events reach the host's ancestor handlers).** React's synthetic
  keyboard events travel the COMPONENT tree, so an ancestor handler in the host shell also sees a key
  raised inside an open portaled `aria-modal` dialog. The visible damage is threefold — the host
  collapses under the dialog on Escape, and the dialog's decline feedback never renders; the host's
  send branch takes the Enter that was aimed at the focused dialog control; and a focus move INTO the
  dialog reads to the host as a blur out of itself. Narrow the ancestor handlers on the event's
  TARGET: a key raised inside the dialog belongs to the dialog, and entering the dialog is not
  leaving the host. Where the narrow is applied to a shared listener, apply G-635's emitter census as
  well. The committed pin composes the REAL host shell rather than the isolated leaf, and carries
  non-vacuity controls showing the host's own key sources still fire (#3463 round 1: the isolated
  section test was green while the live launcher lost Escape and Enter to the warning dialog).
- **G-642 (a re-entrancy guard keyed on async React state admits two activations).** Two activations
  landing in one task enter a handler whose only guard is an `installing` flag, because React has not
  committed that flag yet: one double-click starts two install flows and opens two native pickers
  (#3463). Latch the action SYNCHRONOUSLY before its first await — a ref or a module-scoped flag that
  the async action owns, never React state alone — have every re-entrant arm test the latch, and
  clear it in the finally arm for success, refusal and throw alike, so a refused flow leaves its
  controls usable. The pin the developer commits drives both activations with no re-render flush
  between them, asserts the side effect happened exactly once, and adds a second leg that starts a
  fresh flow after a refusal. The busy visual the dialog already had is unchanged; the latch is not a
  new visual state.
- **G-644 (a pinned design trait is an owned component anchor, not an inherited default).** Every trait
  the plan's pinned `**Design choices:**` line names — a radius, a spacing step, a typography token — is
  carried by a prop or a token on the element that actually RENDERS it. Name the component prop and set
  it with the token (never a px literal): a wrapper primitive that merely passes children through
  supplies nothing, and omitting the prop silently hands the surface to the framework's stock recipe
  default. When two surfaces share the control, make the trait an opt-in prop and give it a default that
  leaves the other surface byte-identical. The proof is a committed component pin that reads the emitted
  token reference together with its resolved value, and the pin states its own instrument limit: a
  token-only jsdom run never computes the framework recipe layer (its pre-fix reading is empty), so the
  live `[pin]` row's rendered computed value in each scored preset is the receipt (#3487 round 1: the
  pinned 6 px radius was contradicted by the 4 px the framework recipe rendered on the Inputs and on the
  radio-card items; the rework supplied the prop on each control).
- **G-645 (a target-size floor is an owned floor on the control, not the framework recipe's stock size).**
  A minimum rendered size over interactive controls (a target-size row) is met by an explicit
  component-level size step plus minimum-height/minimum-width floors on BOTH the control root and the
  interactive control track — the framework recipe's stock size is not a floor and source review cannot
  see the rendered box. Read the shipped recipe's size table before choosing the step, never change a
  global recipe for one slice, pin the floors in a committed component style assertion (min-height/min-width
  styles on root and control), and leave the live bounding-box reading as the receipt (jsdom does not
  compute the recipe layer) (#3488 round 1: the three Telemetry switches rendered at the stock 40 × 20
  against the 24 px floor; round 2 set the larger recipe step 48 × 24 and explicit floors on root and
  control). The floor covers every control the target-size row names in a file your capsule edits —
  pre-existing controls included, not only the controls the capsule adds — so the capsule owns the
  recipe step and the committed style pin for each named control (#3526 round 1: a pre-existing SQL
  Studio switch in an edited file rendered 40 × 20 with no floor and no pin; round 2 set the larger
  recipe step and explicit control floors; the planning-exit check that enforces the scheduling is
  routed as M-TARGETSIZE-PLAN-CENSUS in the `#3526` machine-batch note).
- **G-646 (prove a persisted setting on its STORED path, not only the absent-key fallback).** When a
  reader passes a stored raw value through a generic deserializer, the runtime type can differ from the
  declared model (a stored numeric string parses to a number) and a strict comparison against the
  declared-type default is false at the stored default. Read a raw-string setting with a raw-string
  deserializer (or compare against the deserializer's runtime type), and seed the STORE with the
  stored-at-default values in the committed pin — an empty-store fixture never reaches the parse path
  (#3488 round 1: retention `'7'` and aggregation `'60'` parsed to numbers so two reset triggers
  rendered enabled at default; the existing pin left the store empty; round 2 read them with a
  raw-string deserializer and added a stored-at-default leg).
- **G-647 (a promise-returning call inside synchronous `act`).** A shared setter or hook that now
  returns a promise must be awaited inside an ASYNC `act` in every caller test; a synchronous
  expression-bodied `act(() => writer())` returns the thenable un-awaited, leaves the act scope
  interleaved and state never flushes — a pre-existing suite goes red with a warning about an async act
  without await. Update every caller test in the same change and run the caller suite family (a
  touched-file run misses the suite in another file) (#3488 round 1: the Doom-mode provider suite passed
  two promise-returning writers to synchronous `act`, failing two of three tests and reddening the full
  UI run; round 2 awaited the writers inside async `act`).
- **G-528 (a CI-only keyboard race is an ordering defect, never a flake).** A committed functional test
  that dispatches a keyboard interaction (for example Escape to dismiss a dialog) after opening it
  awaits the focus/effect precondition the handler depends on (a `waitFor` on the focused element)
  before the key, because under CI load the key can arrive before the focus listener is installed; a
  full local run green on the same head does not excuse the red. Prove the ordering from the source
  and leave the assertions unchanged rather than loosening or retrying (#3488: `ui-validate` red on an
  Escape-dismiss `waitFor` timeout while the suite passed locally 5378/5378 on the same head; the
  test-only CI fix awaited the Cancel focus before the Escape key). **The repair's scope is the suite
  family, not the failing file:** when the race is fixed in one test, sweep the sibling tests in the
  same suite that open a surface and dispatch a dismiss or focus key without awaiting the focus
  precondition, and add the await there in the same change — a one-file repair leaves the siblings
  racy and the next spec inherits a chronic unrelated red on its required check (#3508: the same
  Escape-dismiss race in `PostgresSettings.functional.test.tsx` failed `ui-validate` four days after
  the #3488 repair, forcing a test-only CI-fix commit, a re-serve and a superseding verdict).
- **G-657 (a confirmation primitive's close-focus restore outruns a deferred hand-off).** When you pass
  a row's own control to a shared confirm dialog as the focus-restore trigger and the confirmed action
  removes that row, the control you handed over is gone by the time the dialog closes. The dialog reads
  its trigger reference at close and falls back to a page heading when the reference is disconnected,
  so the next-frame focus call you scheduled loses to the close restore. Before you close the dialog on
  the success path, assign the reference the connected successor — the same control the next-frame call
  targets, else the install control — and leave cancel and refusal untouched so the original trigger
  still gets focus. Keep the next-frame call only as a safety net; the shared primitive stays out of
  scope.
- **G-658 (a settled pin over a deferred hand-off sees the runner's ordering, not the live one).** A
  test that waits for a next-frame focus call and then asserts the active element is measuring the test
  runner's schedule: the awaited state flush runs the passive close effect first and the frame callback
  second, so the pin observes the callback as the last writer and stays green on the buggy tree. In the
  live webview the close restore can land after the frame. For the pin, stub the scheduler so the
  callback never runs and let the passive effect be the only writer, then assert the settled element;
  prove it reddens when the re-point is reverted and quote that red beside the green.
- **G-663 (a loading/transition control and its child loading indicator both own the reduced-motion suppression).**
  Worked case: the framework's button recipe declares an unconditional default transition and its loading
  indicator is a separate child spinner with its own class and stock spin animation, so a suppression prop
  on the parent never reaches the child. Suppress the control's transition and the spinner's animation,
  then pin both elements with a committed static/unit check plus a synthetic unsuppressed control (reads
  zero) and the stripped real block (reads zero). A design record that says a reused control has no
  unhandled motion is a consumed-property claim read at the recipe or rendered source, never assumed from
  the control's name. #3504 round 1: the consent row's Allow/Revoke button rendered the stock transition
  and spinner animation under the reduce rule with no pin; round 2 suppressed both and passed live
  (M-MOTION-PLAN-CENSUS in the `#3504` machine-batch note).
- **G-673 (a reused slot recipe animates sibling slots beyond the suppressed one).** Worked case: the
  framework's dialog slot recipe animates both the content slot and the backdrop slot unconditionally;
  the shipped component carried the reduce suppression on the content slot only, so the backdrop slot
  still faded under the reduce preference. The UI/UX cross-review read the installed recipe at planning
  and folded the backdrop suppression plus a mirror pin (its own planted-defect controls) and the one
  re-cut file-wide count into the capsule. Read the recipe's slot map before claiming a reused control
  authors no unhandled motion, and suppress every animated slot it lists (#3581).
- **G-664 (a cross-window geometric payload is clamped in the destination's viewport).** When you
  wire a payload carrying geometry (a landing point, a position, a size) from one window into another,
  clamp it in the DESTINATION window's coordinate space before use — at the one arrival boundary,
  reusing the existing clamp helper and the box the destination renders, never a second clamp and
  never the emitter's coordinates verbatim. The emitter sends a HINT; the destination owns its
  viewport. Keep the clamp idempotent for a payload already clamped in the destination's own space
  and ship a green-green control proving the built-in gesture path's landing is unchanged beside the
  red-then-green for the cross-window emitter (#3502 round 1: the launcher computed the landing from
  its own viewport and the destination applied it verbatim, so the companion mounted off-screen in
  the smaller host window; round 2 clamped at the arrival boundary with the one helper).
- **G-665 (a fresh window's route refreshes its per-webview store on mount).** Worked case: the
  installed-apps store is module-scoped, one per webview, empty in a brand-new window. A route that
  resolves a display name from it (the host frame title) must kick the store's own non-throwing
  refresh in a mount effect — one call per mount, no polling — and keep the raw-id fallback while
  the list is still unresolved or the id is unlisted; pin the single mount refresh and the settled
  resolved value beside the existing fallback pins, and census the store's refresh call sites for
  which windows each one covers before trusting a cold window's read. #3502 round 1: the host route
  read the installed-apps store without refreshing, so a cold host window's frame title fell back
  to the raw id; round 2 added the mount effect.
- **G-668 (a self-hosted bundle's loading routes are proven under the served policy).** Worked case:
  the editor bundle's previews stayed empty for three rounds while both Node harnesses (stubbed
  globals; a vm browser-worker-global model) evaluated the emitted assets green. Such a harness
  applies no response policy — it says whether the asset itself throws, nothing more. Walk what the
  bundle pulls in at runtime — every place it starts a worker (classic or module, a blob URL or a
  same-origin URL), compiles WebAssembly (at top level or lazily), or imports a module through a
  runtime URL builder — and record for each the URL source, how it is created, when it compiles and
  which host route answers it. Each route's served-policy reading belongs to the tester's live round
  (the developer sandbox has no live window; the child console is unreachable, so the host serve
  log — a 200 fetch with no effect is the refusal signature — the backend access log and the
  rendered surface are the channel). Repair a refused route with what the policy already permits
  (emit the worker as a same-origin asset, bundle the dependency); never widen the policy. #3568
  rounds 1-3: a top-level wasm compile under `script-src 'self'`, a `blob:` worker with no
  `worker-src`, and a dynamic import on an absent host route each cost a round.
- **G-670 (a shared submit path that gains an await owns the covering suites for OTHER callers).**
  Worked case (#3572): a capsule awaited a bounded installed app-mode read on the shared composer
  submit path and ran only its named suites. A pre-existing test for the installed-host-window
  origin drives that same submit path; it waited for the chat call and got none because nothing
  answered the new installed-agent request, so the required UI leg reddened after the branch
  landed (repaired by a test-only commit answering the request, a re-serve and a superseding
  verdict). Before declaring green, walk the shared entry point's callers and the suites that
  drive them for other origins — the plan's named suite list is not that set — run them, and
  refresh any covering test that must now answer the new request or wait past the new step in
  the same change. Distinct from G-512 (a shared literal), G-633 (an exported surface's
  import-bound dependents) and G-647 (a promise-returning callable inside async act): the
  covering test here may not import the changed function and may spell no changed value.
- **G-671 (a declaration read resolves the ONE shipped published-source resolver, never the canonical store alone).** When you implement or re-point a consumer of a published app declaration, read it through the ONE shipped resolver that spans every published source (registry canonical copy and in-place addon folder, registry wins for a shared id, the folder declaration pin verified before parse) — fail-closed on an absent, malformed or refused declaration, with no cache. A consumer that reads the canonical registry copy alone silently drops the primary addon-folder route (the declaration is read in place there and has no canonical copy); #3507 round 1's bound turns read 0 rows on that route while a zip-installed control read 2. Commit replacement assertions per source route with an executed reddening control (reverting to the canonical-only read must redden the addon-folder test), and treat the re-point as the deliberate host change the boundary clause allows, recording it in the product docs.
- **G-672 (per-leg wait constants and the producer's declared completion signal).** Worked case #3507
  round 1: an installed-agent listener copied the read leg's 2 000 ms bound onto the newly added act
  leg, but the first in-document preview rebuild legitimately answers past that window while still
  inside the frontend's 8 000 ms limit, so the host gave up and reported a host step timeout; the same
  round's error arm never fired because the bridge derived state from a global written by a racing
  effect instead of consuming the editor's declared run-completion callback, leaving the error
  unobservable until the 15 s fallback. What the author does: quote the timing from both ends of the
  contract for each leg (consumer backstop, sibling bound, producer latency), give each work class its
  own constant and a per-correlation TTL, and subscribe to the producer's declared completion/error
  signal while keeping prior success terminal. Pin a beacon inside each window with a swapped-constant
  control, and drive the error arm by reverting the callback wiring. Round 2 took the act leg to
  6 000 ms under the 8 000 ms backstop and wired the declared signal.
- **G-676 (a claim about a tree is answered by a reading taken IN that tree).** Worked case (#3591): a
  capsule's rewrite pushed a governed playbook over a ceiling held in a DIFFERENT committed file, and
  the first attempt to explain that red read the ceiling table's measurement stamp as though it were
  an observation of the branch point, decided the trouble predated the branch, and would have let a
  genuine regression leave the round labelled as inherited. One command settled it: the diff of the
  measured playbook between the stamp commit and the branch point came back EMPTY, so the guard's
  stamped tree and that branch point are the same bytes and every byte of the delta was the round's.
  Before you write "pre-existing", either run the predicate in that tree yourself or demonstrate that
  the measured paths are unchanged between the stamp and it, and say which of the two you did. A stamp,
  a census row and a prior round's count are all PROVENANCE: each is true of the tree it names and
  silent about the tree you are judging. Distinct from G-443 (the tree condition a receipt belongs to -
  a red named pre-existing without a base reading of the SAME predicate is an assertion) and G-606
  (which commit a stamp may name): this rule owns the readership of a provenance record, and the
  referent of a row's own phrase. The read of the `$MeasuredAt` stamp is the ONE rule stated in
  `.opencode/scripts/check-playbook-ceilings.ps1`: the stamp names the carrying commit's immediate
  predecessor (the last commit whose measured files matched the table that came before the
  landing); the carrying commit is its successor. For a same-commit co-change the receipt is that
  predecessor relation, not an empty diff — the diff against the branch point carries the round's
  own bytes by design — and the empty-diff receipt holds only when the landing touches no measured
  file.
- **G-686 (a close-path focus restore over an animated dialog).** When the confirm path puts the surface into a busy state in the same commit that closes the dialog, the trigger is disabled at close and a shared primitive's single close-focus attempt is a no-op; and when the dialog exit is animated the framework keeps its content mounted after that state commit, so an effect keyed on the work settling still sees the dialog's own control as the active element. Never clear the pending restore on an early return: restore only after the dialog has detached from the document (an observer with a bounded timeout and cleanup), and focus only a trigger that is connected and enabled. Write the pin so it holds the dialog mounted until the test releases it and then asserts the settled active element — a test environment that unmounts the dialog synchronously is green on the defect tree and is not coverage for the live row (#3556 rounds 1–3: two rework loops on the same close-path focus row while the round-2 unit pins stayed green).
- **G-680 (two channels documented as equivalent are gated differently).** A `dev-verify-<ST-id>.md` draft is publishable two ways and the two are NOT equivalent in what they ENFORCE: the `implementation → testing` flush refuses a body carrying no `*Authored by …*` footer, while `comment --prefix Status --body-file` posted the same bodies unchanged. Measured on #3593: the flush refused two footer-less drafts, and three verification comments on the timeline end at the draft's own last line with no footer at all — so a footer-less draft is postable through `comment` and not through the flush, and a re-post through the gating channel DUPLICATES rather than repairs. Until the machine arms the same rule on the `comment` path (M-COMMENT-FOOTER-PARITY, Machinist, `#3593` batch note), write the footer on every draft you author and never read a flush refusal as "the body was fine".
- **G-688 (a skip disposition covers the consequence, not only the signature).** Worked case (#3552): a harness that printed one environment reading for an unreplaceable artifact and skipped the pins touching the shadowed machine still reported seven failures for that one lockdown cause, because seven pins had lost their precondition — the per-run store root the machine normally recreates — and failed with missing-path errors from plain script writes. When you implement a disposition that decides "environment, not product", enumerate the failures the unavailable dependency actually causes in the pinned world and add a gated arm for each consequence (gate every arm on the dependency's unavailable state, its own resource named in the error, and the missing-state form). Keep three controls: degraded-and-clean (no failures for that cause, environment exit), degraded-with-a-planted-failure (still failing), and healthy (unchanged). A reading that counts N failures for one environment cause is the disposition's bug, not N product bugs.
