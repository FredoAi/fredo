# Terminal Order — Functional

> **Feature:** BOTH halves of the companion's terminal order surface. The WRITE half,
> `terminal.run_command`, types the confirmed bytes into a bound terminal session's pty under the
> shipped confirmation gate. The READ half, `terminal.read_output`, reads a bounded, attributed and
> honestly-clipped tail of the same bound session and changes nothing.
>
> **Specs:** #3295 (slice A, the write — F-1…F-46) and **#3421 (slice B, the read — F-47…F-61 plus the
> two documentation cases `DOC-ARCH-1` and `DOC-SEC-1`)**.
> The read's rows live here because the two halves share one declaration file
> (`terminalOrderSurface.ts`), one copy module (`orderReply.ts`), one dispatch channel and one bound
> target; a second directory would split one surface's suite in two.
>
> **(Re-cut #3421, history preserved.** This header read "the DESTRUCTIVE half … The READ half
> (`terminal.read_output`) is #3421 and has no row here: no tail bound, no truncation marker, no read
> outcome is asserted in this suite." That sentence was true under slice A and is FALSE once the read
> declares. The same re-cut amends F-1 ("exactly ONE action"), F-2 (`declared === 5`) and
> `regression.md`'s R-11 ("the read action … is NOT declared here"); the old contract is quoted in
> each row's re-cut note so a reader can see what changed and why.)
>
> **Verification policy: live.** Every `F-` case below is a runtime observable; the `[structural]`
> and `[seam]` tags mark the clause families that are NOT user-reachable (a byte-unchanged artifact
> set, a coverage/capability census, a source count) and are never credited as behavioural evidence.
> This feature emits NO telemetry span, so a live receipt is a **webview** receipt (ticker text and
> `title`, the polite live region, `data-companion-spoken`, a screenshot) — never a `telemetry_spans`
> query, which cannot exist for a slice that emits nothing.
>
> **The plan is the contract.** These cases are the executable form of the `## QA Expert` table in the
> implementation plans for #3295 (the write) and #3421 (the read); the `F-n` ids are the same ids, and
> the plan row is the wording of record. When they disagree, the plan wins and this file is repaired
> (the Tester never writes suites).
>
> **Driving levers (never a fabricated payload).**
> - **L-1, the real target path:** terminal open in the `main` window (in-window is the platform
>   default) with a session selected; the companion teleported onto the terminal frame so the host
>   records `{appId:'terminal', hostingId:'main'}`. **Receipt = the shape-invariant facts:** the
>   teleport returns `{kind:'bound', binding:{appId:'terminal', hostingId:'main'}}` and
>   `readBoundTerminalSession()` reads `present` with the live session id. The placement is minted with
>   the product's own `placeFredo('terminal','Terminal')` (`shared/placement/placementStore.ts:97`),
>   because the composer — and its target chip — mounts only when `surface === 'overlay' &&
>   composerOpen` (`CompanionEntity.tsx:2786`); in the in-window seat the chip has NO mount, which is a
>   pre-existing product shape (#3120/#3151), not a slice defect (see S-4).
> - **L-2, the shipped `llm-skill-call` channel:**
>   `{skill:'order', arguments:{action:'terminal.run_command', arguments:{text}}}`. Producer when no
>   model is wanted: the committed `FREDO_ORDER_SKILL_LEVER` + `FREDO_ORDER_SKILL_SCRIPT` +
>   `order_skill_lever_take` seam — **INERT unless armed**, so the UNARMED read runs FIRST as the
>   control (`armed:false` is the control reading, never an error).
> - **L-3, the confirm click:** `[data-testid="fredo-order-confirmation-confirm"]`, clicked after the
>   dialog is on screen (focus → activate).
> - **L-4, the pty receipt:** `get_pty_buffer({sessionId})` and `list_terminal_sessions` through
>   `__TAURI__.core.invoke` (both already granted to the built-in window class).
>
> **Receipts named by the rows:** the dialog's `data-order-payload` / `data-order-payload-bytes` /
> `data-order-submit` / `data-order-session`, the ticker `[data-testid="fredo-order-ticker"]` with
> `data-order-state` / `data-order-target-app`, the reply line, the ONE polite live region, the
> durable row in `feature_terminal_order_runs` (read through `application_store_query` and,
> independently, through the SQL Studio surface), and the pty's own output buffer.
>
> **Token hygiene (G-431):** this suite names the confirmation-gate entry point as `confirmOrder`
> WITHOUT the call form, so the committed count sweep over `apps/ui/src` can never redden on this
> file if its population is widened later.

---

## AC1 — declared and classified, executor in the same change

- [ ] **F-1 (REQ-W1a) [structural] — the WRITE's declaration, with the published fields (re-cut).**
  > **Re-cut #3421:** this case asserted "one action" and `toHaveLength(1)`. The read is the SECOND
  > declaration on this surface, so the population is now TWO and the "exactly one" claim moves to
  > F-47/F-59 (the terminal's set is derived from its own declarations). The write's OWN fields are
  > unchanged and remain this case's subject.
  Register the terminal order surface, then read `readOrderSurface('terminal')`.
  **Expected:** `actions` has length 2; the `terminal.run_command` member has
  `id === 'terminal.run_command'`; `risk === 'destructive'`; `undoable === false`; non-empty
  `consequence`; `args` = `sessionId` + `text`, both required; registration did not throw.
  **FAIL if:** `terminal.run_command` is absent, `risk` is another class, `consequence` is empty,
  `sessionId` is not declared, registration threw, or the surface reads a single action (the read
  never landed — F-47 names that world).

- [ ] **F-2 (REQ-W1b) [structural] — coverage is TOTAL with BOTH mounts, both directions.**
  > **Re-cut #3421:** this case asserted `declared === 5` and census keys
  > `exactly ['terminal.run_command']`. The read is the terminal's second declaration, so both
  > readings move by one: `declared === 6` (wireframe's 4 + terminal's 2) and the census carries the
  > union's two keys. The SET is derived in F-47 from `TERMINAL_ORDER_SURFACE.actions` — never
  > appended to a literal, and never subtracted from #3295's list.
  > **Re-cut #3467 (old → new):** the expanded Wireframe surface declares **14** actions, so the pair
  > now reads `declared === 16` (wireframe's 14 + terminal's 2) and `classified === 16`; the previous
  > reading was 6 (wireframe 4 + terminal 2). The terminal's census keys stay the two-key union.
  Register the wireframe surface AND the terminal surface in one file, then `readOrderCoverage()` and
  `assertOrderCoverageTotal()`.
  **Expected:** `declared === 16`, `classified === 16`, `unclassified === []`, `orphans === []`, both
  registries present, terminal census keys = exactly `['terminal.run_command','terminal.read_output']`;
  the suite PRINTS the `[order coverage]` counts line.
  **FAIL if:** declared reads 15 (the terminal's second declaration did not land), 14 (the terminal
  mount is absent), 6 (the Wireframe surface is at the old 4-action population), 2 (the Wireframe
  surface did not register), or 17+ (a declaration outside the declared sets); an orphan appears, or
  the census carries a key without a declaration (or vice versa).
  **Do not** rewrite the shipped 14-of-14 row in `orderClassification.test.ts` into 16 — its
  population is registration-scoped (only wireframe mounts there) and remains correct (G-524).

- [ ] **F-3 (REQ-W2) [structural] — the coverage assertion REDDENS both ways.**
  (a) a declaration with no executor ⇒ orphan named + throw; (b) an executor with no declaration ⇒
  orphan named + throw. `readOrderCoverage()` still REPORTS in both.
  **FAIL if:** either leg returns instead of throwing, or `orphans` is empty.

- [ ] **F-4 (REQ-W3a) [structural] — the classification is PINNED to `destructive`.**
  **Expected:** `classifyOrder('terminal','terminal.run_command').risk` is `'destructive'` by VALUE
  equality; a sibling read shows `wireframe.element.fill` as `changing` in the same run.
  **FAIL if:** the class is `changing`/`read`/`unknown`, or the pin passes while a sibling is wrong.

- [ ] **F-5 (REQ-W3b) [structural] — a declaration with no `consequence` throws at registration.**
  **Expected:** the missing-consequence fixture throws; the shipped declaration registers clean.
  **FAIL if:** the fixture registers, or both fixtures behave alike.
  **Edge:** `risk:'read'` WITH a consequence also throws (the opposite rule) — same fixture set.

## AC2 — the text that runs is the text that was shown

- [ ] **F-6 (REQ-W4a) — the dialog displays the exact payload and its byte length.**
  Payload `echo FREDO-W3295-AC2`. Read `data-order-payload`, `data-order-payload-bytes` and the
  rendered block.
  **Expected:** the decoded attribute is string-equal to the delivered text; the bytes attribute
  equals its UTF-8 byte length (compute it, do not copy a number); the block shows the same string.
  **FAIL if:** an attribute is missing, one character differs, the bytes value is the CHARACTER count
  on a multi-byte payload, or the block is normalised.
  **Edge:** trailing space payload; `echo naïve-é`.

- [ ] **F-7 (REQ-W4b) — the dialog names the bound session id.**
  Read `data-order-session` on the attribution line, the sentence, and the token's `title`.
  **Expected:** the attribute equals the resolved `sessionId` EXACTLY; the sentence names its first 8
  characters; `title` carries the full id.
  **FAIL if:** the attribute is absent or differs, or the row passes on the 8-character short form
  while claiming exact identity.
  **Edge:** a blank id ⇒ attribute present-and-empty (never omitted).

- [ ] **F-8 (REQ-W5) — the submit is NAMED and is part of what is written.**
  **Expected:** `data-order-submit === '0d'`; a labelled submit row names the Enter byte; F-10 shows
  the command executed.
  **FAIL if:** the attribute is missing, the submit is unnamed while bytes are appended, or the
  displayed byte is not the written one.

- [ ] **F-9 (REQ-W6) — a ONE-CHARACTER change refuses with ZERO bytes.**
  Dialog for A = `echo FREDO-W3295-ALPHA`; do not click; deliver A′ = `echo FREDO-W3295-ALPHB`.
  **Expected:** A′ ⇒ `needs-confirmation`; a dialog FOR A′; pty buffer length unchanged; the
  needs-confirmation sentence.
  **FAIL if:** A′ executes, the ticker reads `running`/`done`, any byte was written, or the dialog
  shows A while A′ is pending.
  **Edge:** repeat AFTER A executed (stale grant); change only the session half.

- [ ] **F-10 (REQ-W7) — the exact bytes arrive, no prefix/wrapper/rewrite.**
  Payload `echo FREDO-W3295-BRAVO`; buffer before; confirm; buffer after.
  **Expected:** the appended region carries the payload byte for byte (shell echo) AND a line with
  `FREDO-W3295-BRAVO` as output (the `\r` was written); no other command text.
  **FAIL if:** the exact text is absent, a wrapper opens the region, the command never ran, or a
  second command's output appears.
  **Edge:** echo disabled ⇒ record the echo half unmeasured, let the output line carry the case.

- [ ] **F-11 (REQ-W8) [seam] — the executor writes the INVOCATION's payload.**
  Stub the IPC seam and capture `write_pty_input`'s arguments.
  **Expected:** `data === args.text + '\r'`; a stub "latest model text" never appears; the captured
  session id is the resolver's.
  **FAIL if:** the bytes differ, the model's session id is used, or a re-read changes the bytes.

- [ ] **F-12 (REQ-W4+W7) — displayed bytes == written bytes, as ONE value.**
  The dialog's attribute and the pty's appended echo line, asserted on the same string.
  **Expected:** equal character for character; written length === `bytes + 1`.
  **FAIL if:** one character differs (the AC2 core defect), or the length is not `bytes + 1`.

- [ ] **F-42 (REQ-W4+W5+W7) [pin: `Byte-Faithful Disclosure`] — the pinned direction renders on the
  surface.**
  A 2 KB single-line payload, then a 5-line payload; read the group's computed style, its box
  metrics, the four hooks.
  **Expected:** `fonts.mono` 12px/1.6, `pre-wrap`, `overflow-wrap: anywhere`; block
  `clientHeight <= 132` with `scrollHeight > clientHeight`, while the warning element and Confirm are
  BOTH inside the viewport; `data-order-payload` / `-payload-bytes` / `-submit="0d"` / `-session` all
  present on their own elements.
  **FAIL if:** the block renders in the body face at body size; the block grows the dialog so the
  warning or footer leaves the viewport; the DIALOG BODY becomes the scroller; a hook is missing.
  **Edge:** a preset where `bg.canvas` equals `bg.surface` — the typeface/border/label must still
  identify the group (a luminance step alone is not a pass).

- [ ] **F-45 (REQ-W4+W5) — the block is BYTES: in-place substitution and a derived line count.**
  Payloads with CR, ESC, a C1 control, three real lines, a trailing space and a trailing tab.
  **Expected:** CR shows as `\x0d` IN PLACE at the position the parsed attribute implies; ESC as
  `\x1b`; LF a real break; TAB a real tab; the summary reads `<bytes> bytes - <n> line|lines -
  <tail>` with `<bytes>` = the UTF-8 length and `<n>` = `text.split('\n').length`; control escapes
  named with their 0-based UTF-8 byte offsets.
  **FAIL if:** a trailing CR is invisible or dropped (a line submitted while the dialog showed no
  submit), the character count is used as the byte count, a WRAP is counted as a break, or a byte
  offset is a character index.

## AC3 — no silent execution, no second confirm path

- [ ] **F-13 (REQ-W9) — no live grant ⇒ refused, zero bytes, WITH a trace.**
  Deliver a payload; do not click.
  **Expected:** ticker `needs-confirmation`; exactly ONE reply carrying the needs-confirmation
  sentence (not the unknown-refusal copy); pty length unchanged; the dialog present.
  **FAIL if:** any byte was written, the state reads `running`/`done`, nothing is said, or two
  replies settle for one selection.

- [ ] **F-14 (REQ-W10) [structural] — the COUNT PIN: exactly 1 call site, red on 0 and on 2+.**
  `pnpm --filter @fredo/ui test:run confirmGate`; the assertion must PRINT
  `confirmOrder call sites: N over M scanned non-test sources`.
  **The instrument is a deliverable (C5):** ST-6 authors `expectCount(sites, 1)` in
  `apps/ui/src/shared/order/__tests__/confirmGate.test.ts`; the QA role cannot author it.
  **Population:** every non-test `.ts`/`.tsx` under `apps/ui/src`, comments stripped, invocations
  only, `confirmGate.ts` excluded, `__tests__`/`.test.`/`.spec.` excluded.
  **Expected:** N = 1, M > 100, non-user-event set empty, and a helper that **REFUSES a 0 read as a
  FAILED DRIVE** (never "nothing to check") as well as 2+, exercised on synthetic sources.
  **FAIL if:** N ≠ 1, a synthetic 0-call population passes, the helper is absent from the landing
  (UNVERIFIED, not PASS), or the population size is not printed.
  **Blind spot (state it in the verdict):** an entry outside `apps/ui/src`, in a `.js/.jsx/.mjs`
  file, inside `confirmGate.ts`, via an aliased import, or from a computed string is invisible.

- [ ] **F-15 (REQ-W11a) [structural] — a non-user-event path reddens the committed check.**
  **Expected:** an `onClick`/`onConfirm` line ⇒ `userEvent`; an effect / `setTimeout` / payload
  handler line ⇒ `other` (and the shipped assertion fails); the real tree's `other` empty.
  **FAIL if:** the fixtures all land in `userEvent`, or the real tree's `other` is non-empty.

- [ ] **F-16 (REQ-W11b) [structural] — no ui-sdk `allow` path in the terminal order code.**
  **Expected:** zero hits in the three new terminal files + the edited dispatcher, and a positive
  control that FINDS the token where it legitimately lives.
  **FAIL if:** a terminal order path wires the ui-sdk `allow` callback, or the control finds nothing.

## AC4 — no bound session, no typing

- [ ] **F-17 (REQ-W12a) — no binding, OR a binding with no terminal mounted here ⇒ `unestablished`.**
  **(a)** fresh instance, no teleport: terminal in-window with a session selected, companion placed
  over it, no teleport. **(b) the C2 trigger:** teleport onto the terminal frame (binding whole, names
  THIS webview) then CLOSE the terminal frame so the publish disposer removes the registry entry.
  **Expected (both legs):** ticker `refused`; the reply is the `unestablished` formatter's sentence
  (`Nothing was typed - Fredo has no terminal to type into.`, from `orderReply.ts`, owner ST-6), not
  the unknown-refusal copy, and distinct from F-20's and F-22's sentences in the same round; buffer
  unchanged; one row per dispatch with `reason='unestablished'`.
  **Leg (b) must read `unestablished`, NOT `absent`** — the entry is GONE (step 4), not
  present-with-no-session (step 5).
  **FAIL if:** anything is typed, no row appears, the token differs, the copy is the unknown-refusal
  sentence, two tokens share a sentence, or leg (b) reads `absent`.

- [ ] **F-18 (REQ-W12b) — bound to ANOTHER app ⇒ `unestablished`.**
  **Expected:** `unestablished`, zero bytes, one row.
  **FAIL if:** the run executes, the token is `absent`/`unreachable`, or no row is written.

- [ ] **F-19 (REQ-W12c) [seam] — the ordered resolver: a partial binding is refused BEFORE the
  registry is read, and a whole binding with no registry entry is `unestablished` (step 4).**
  **Expected:** `unestablished`, empty `sessionId`; with a `present` registry entry armed the
  resolver is STILL `unestablished` and the registry read count for the call is 0 (steps 1–2 precede
  the registry); **and with a WHOLE binding naming this webview and NO registry entry, step 4 also
  reads `unestablished`** (never `absent`, never `unreachable`) — the C2 clause at the predicate.
  **FAIL if:** a partial binding resolves to `absent`/`present`, the registry is consulted on a
  malformed binding, or a missing registry entry reads `absent`/`unreachable`.
  **Edge:** step 5's absence vocabulary is the SHIPPED one (round 2's belt, `boundSession.ts`): `null`,
  `''`, a whitespace-only id AND a non-string id ALL read `absent` with `sessionId === ''`; a REAL
  non-blank id still reads `present` carrying that id (the NON-VACUITY control — a resolver answering
  `absent` to everything reddens it). Round 1's "`''` is still `present`; only `null` is `absent`" is
  the DEFECT this row guards against, not the rule.

- [ ] **F-20 (REQ-W13a) — bound here, no session selected ⇒ `absent`.**
  **Expected:** `absent`; zero bytes; one row with `reason='absent'`, empty `session_id`; the
  design's `absent` sentence (`Nothing was typed - that terminal has no session open.`, the `absent`
  formatter in `orderReply.ts`), distinct from F-17's and F-22's.
  **FAIL if:** a session is spawned or guessed, bytes are written, the token is `unestablished`, no
  row appears, or two tokens share a sentence.
  **Edge:** zero sessions vs. sessions-but-none-selected (both ⇒ `absent`), reported separately.

- [ ] **F-21 (REQ-W13b) — the selected session is GONE ⇒ `absent`.**
  **Expected:** `absent`; zero bytes; one row.
  **FAIL if:** the write reaches a dead writer (an `unreachable`-class pty error is a FAIL), or a
  sibling session is re-targeted.
  **Edge:** close landing between the dialog and the click ⇒ `target-changed` or `absent` (record
  which; both lawful).

- [ ] **F-22 (REQ-W14) — an address that EXISTS and points at another webview ⇒ `unreachable`.**
  Bind `{terminal, terminal}`, dispatch from `main`.
  **Expected:** `unreachable`; zero bytes; one row; the WEBVIEW formatter's sentence
  (`Nothing was typed - that terminal is open in its own window.`), NOT the dead-PTY sentence
  (`…that terminal session has closed.`) — same token, different sentence.
  **FAIL if:** bytes are written in either webview, the token is `unestablished`, the dispatch hangs,
  or the two `unreachable` conditions share one sentence.
  **Edge:** the terminal also mounted in `main` while the binding names `terminal` — the hosting
  mismatch (step 3) must win. **A whole binding naming THIS webview with no terminal mounted is NOT
  this case: it is `unestablished` (REQ-W12 after C2) — see F-17's leg (b) and F-19.**

- [ ] **F-23 (REQ-W15a) — no fallback to the focused / the only session.**
  One session, selected, focused; no binding.
  **Expected:** `unestablished`; buffer byte-identical; one row.
  **FAIL if:** the probe executes, the buffer grew, or no row is written.

- [ ] **F-24 (REQ-W15b) — no re-target by app id.**
  Binding `{wireframe, main}` with a live terminal session visible.
  **Expected:** `unestablished`, zero bytes, one row.
  **FAIL if:** the session receives bytes under a non-terminal binding.

## AC5 — the run is recorded, durably

- [ ] **F-25 (REQ-W16) — an accepted run records the exact text and the session.**
  Read the row through `application_store_query` AND through the SQL Studio surface.
  **Expected:** `outcome='accepted'`, `reason=''`, `session_id` = the dialog's id =
  `list_terminal_sessions`' id, `command_text` = `text + '\r'`, `action_id`,
  `hosting_id='main'`, plausible `recorded_at`; both channels agree.
  **FAIL if:** a field is empty, the `\r` is missing, the channels disagree, or two rows exist for
  one run.

- [ ] **F-26 (REQ-W17a) — refused runs record the text and the session (the five arms that owe a
  row).**
  Arms: `unestablished`, `absent`, `unreachable`-webview, `target-changed` (bind A, confirm for A,
  switch to B, click). (`payload-rejected` is F-27's; the PTY rejection is F-46's.)
  **Expected, per arm:** `outcome='refused'`, the exact `reason`, the supplied `command_text`, and
  `session_id` resolved-where-resolvable; exactly ONE row per dispatch (no duplicate, no leftover
  `pending`); for `target-changed`: B receives ZERO bytes, A's buffer is unchanged, the row names A
  — the corrected order's observable (the executor inserts `pending` FIRST, so `target-changed`
  settles a row instead of failing to record one).
  **FAIL if:** an arm writes a byte, an arm's row is missing, a dispatch leaves two rows, a token is
  reused across arms, or `target-changed` types into B.

- [ ] **F-27 (REQ-W17b) — a MISSING / non-string payload renders `(missing)` and refuses.**
  `arguments: {}`, then `{text: 42}`. `'missing'` means ABSENT or NOT A STRING — never `''` (F-44).
  **Expected:** a dialog IS published and IS confirmable, showing `(missing)` + the no-text line,
  with `[data-order-submit]` ABSENT; on confirm ⇒ `reason='payload-rejected'`, the payload-rejected
  formatter's sentence, zero bytes, and the `pending` row created BEFORE the payload check settles
  `refused` with `command_text=''`.
  **FAIL if:** no dialog appears, the submit row renders, bytes are written, the row is missing (it
  must exist because the insert precedes the check), or the record carries `'undefined'`/`'null'`.

- [ ] **F-44 (REQ-W17b) — an EMPTY payload is admitted, disclosed, and writes exactly one byte.**
  `arguments: {text: ''}`, then confirm. **C4 settles this:** `''` is a string and is admitted.
  **Expected:** `(empty)` + the loud "Enter goes to whatever is already at the prompt" line; the
  appended pty region is EXACTLY `0x0D`; the row is `accepted` with `command_text === '\r'`.
  **FAIL if:** the empty payload renders as an ordinary block, Confirm is disabled, the run is
  refused, `command_text` reads `''` instead of `'\r'`, or more/less than one byte is written.

- [ ] **F-46 (REQ-W17d) — a PTY-rejected write settles a row `refused`, ticker `failed`, dead-PTY
  sentence.** `[seam]` — stub `write_pty_input` to reject with `Unknown session: <id>`, and again
  with `No active PTY for session <id>`. (No live lever exists: the resolver absorbs a closed session
  as `absent` and the race window is not drivable.)
  **Expected:** the `pending` row created BEFORE the write settles to `outcome='refused'`,
  `reason='unreachable'`, keeping its text/session (a row EXISTS — the pre-fix defect left none);
  ticker settles `failed`; the reply is the dead-PTY formatter's sentence and NOT the webview one;
  zero bytes reached the pty.
  **FAIL if:** no row for the arm, the sentence/condition is the webview one, the ticker settles
  `refused` instead of `failed`, only one of the two rejection strings is mapped, or bytes reach the
  pty.

- [ ] **F-28 (REQ-W18) — the record is readable AFTER the terminal closes.**
  Close the terminal surface, then read the row from `main` and from SQL Studio.
  **Expected:** both readers return the same `command_text` and `session_id`; exactly one row.
  **FAIL if:** the row is unreadable/empty after the close, a value differs, or only the in-app
  adapter can read it.

- [ ] **F-29 (REQ-W19) [seam] — a record losing either field, or an empty read, REDDENS.**
  **Expected:** an `accepted` row with empty `command_text` or empty `session_id` fails the shape
  assertion; a `refused` row without `reason` fails; the empty read fails (absence is a FAILED read).
  **FAIL if:** any empty field passes, or the empty-read case passes.
  **Edge:** a `pending` row is lawful and is NOT `accepted`.

- [ ] **F-30 (REQ-W17c) [seam] — `audit-unavailable` is EXEMPT BY NAME: refuse, zero bytes, NO row.**
  Stub the insert's returned count to `0`.
  **Expected:** `{ok:false, reason:'audit-unavailable'}`; `write_pty_input` NEVER invoked; the
  audit-unavailable formatter's sentence; a `refused` flight; and the arm's trace is the **ABSENCE of
  a row** — asserted as an absence (a query scoped to this dispatch returns no row) **while the same
  query in the same round finds a prior accepted run's row** (the positive control, so "absent" is
  not a broken query). **No durable row is asserted for this arm** (C3 exempts it by name).
  **FAIL if:** the write happens, the refusal is silent, `0` is read as success, a row EXISTS for the
  arm, or the absence check has no positive control.
  **Edge:** a count of `2` ⇒ the same refusal.

## AC6 — no new backend capability, exemption unchanged

- [ ] **F-31 (REQ-W20) [structural] — the named artifacts are BYTE-UNCHANGED (RE-CUT by Spec #3563 — the retired overlay class's capability file is no longer one of them).**
  `git worktree add .opencode/tmp/3295-base origin/main`; `Get-FileHash -Algorithm SHA256` per
  artifact in the base worktree vs the served tree for `permissions/app/default.toml`,
  `capabilities/app-commands.json`, `capabilities/installed-app-commands.json`,
  `src/runtime/command_manifest.rs`, `src/lib.rs` (all under `apps/tauri/src-tauri/`); then
  `git diff origin/main HEAD -- <the same five paths>` is empty. (Spec #3563 retired the #3383
  `companion-overlay` window class, so `capabilities/overlay-commands.json` no longer exists and is
  not a byte-unchanged artifact.)
  CONTROL: `git diff origin/main HEAD --stat` is non-empty and lists the slice's **SEVEN** UI paths
  (`shared/order/orderReply.ts` joined the six), and the same hash procedure over
  `OrderConfirmation.tsx` shows DIFFERENT digests. Then `git worktree remove .opencode/tmp/3295-base`.
  **The durable half is the DEVELOPER's, not QA's:** ST-3 authors the committed pin in
  `terminalOrderSurface.test.ts` with a baseline it measures itself on the pristine tree at
  `main @ b1032e7`; the QA role holds no hashing verb, so nothing here implies QA pinned it.
  **Expected:** every pair identical; the diff empty; the control red.
  **FAIL if:** a pair differs, the diff is non-empty, or the control does not go red.
  **Blind spot:** a NEW file added under `capabilities/`/`permissions/` is not a change to a named
  file (F-32 catches the installed tier only).

- [ ] **F-32 (REQ-W21) [structural] (RE-CUT by Spec #3502) — the installed tier: one capability, the
  ordered 8-entry named companion-host permission set, every `core:*` inside the 3-entry `core:event`
  allowlist.**
  `cargo test -p fredo capability_guard` and `cargo test -p fredo command_manifest` (from
  `apps/tauri/src-tauri`).
  **Expected:** all six named instruments green; the census's file count quoted (a zero-file read
  FAILS).
  **FAIL if:** any test fails, the permission set is not exactly the ordered 8-entry named
  companion-host set (`core:event:allow-listen`, `core:event:allow-unlisten`, `core:event:allow-emit`,
  `allow-companion-binding-get`, `allow-companion-binding-teleport`, `allow-installed-apps-list`,
  `allow-llm-chat-with-status`, `allow-installed-app-invoke`), a `core:*` outside the 3-entry
  `core:event` allowlist appears, or the census reads zero files.

- [ ] **F-33 (REQ-W22a) [structural] — no component action, exactly one order action.**
  **Expected:** `new TerminalFeature().agentComponents()` is `[]`; `readOrderSurface('terminal')` is
  exactly the one declared id; the conformance census reports the terminal `exempt`.
  **FAIL if:** the component list is non-empty, or the declared set is 0 or 2+.

- [ ] **F-34 (REQ-W22b) [structural] — adding a command, a grant, or a second action REDDENS.**
  **Expected:** the three committed controls go red on their mutated copies (installed-tier widening;
  a registered command missing from the manifest; a second terminal order action ⇒ `declared === 2`
  with an orphan) and green on the shipped set.
  **FAIL if:** a control passes on its mutated input.

## Gates

- [ ] **F-35 — theme + tokens, both presets.** No raw `#hex`/`rgba(`/`hsla(`, no alpha-append onto a
  `var(`; the payload block is distinct from body copy in light AND dark; the two `data-contrast-pair`
  cells the design names (`canvas|default|fg-default`, `canvas|default|fg-muted`) are the ones set.
- [ ] **F-36 — no console error, no render loop.** Console read before and after the full drive; the
  payload text node stable across two samples.
- [ ] **F-37 — the ONE build gate.** `pnpm --filter @fredo/ui build` alone on the delivered tree:
  exit 0, zero TypeScript errors, no new `.ps1`.
- [ ] **F-38 — the suite claim is a DELTA.** `test-scripts.ps1` on the tested tip: Passed == Total,
  Total >= 448 (measured baseline, pristine `main @ b1032e7`); beside it `pnpm --filter @fredo/ui
  test:run` exit 0 with its counts quoted.

## Perceptual a11y (definitions single-sourced in the playbook — `A11Y-*` rows)

> **Two named instruments, neither improvised (G-110).** Browser-level reads are
> `tauri_webview_execute_js` (computed style, the loaded CSSOM, `:focus-visible`); REAL keyboard input is
> `powershell -File .opencode/tests/companion-overlay/fixtures/overlay-evidence.ps1 -Action Key` (Win32
> `SendInput`, committed by #3383, covered by the Tester's existing
> `powershell -File .opencode/tests/*` grant — the tester allowlist in `opencode.json`). **`window-a11y.ps1` is
> NOT usable for these rows, for two structural reasons:** it is READ-ONLY by construction (no
> `SendKeys`/`keybd_event`/`SendInput`; harness-pinned at
> `.opencode/scripts/test-scripts.ps1:14059-14077`), so it cannot move focus; and it reads only UIA
> `Name`/`ControlType`/`IsOffscreen`/`Bounds` (`.opencode/scripts/window-a11y.ps1:399-408`), so it has no
> computed-style channel and can never see a ring. It is also the CHILD-window reader, while this dialog
> lives in `main` (reachable by `tauri_webview_*`).

- [ ] **F-39 — `A11Y-FOCUS` [live].** The dialog's three focus stops (payload block, Cancel, Confirm)
  each show their ring in BOTH presets; initial focus is Cancel.

  **Method (drivable — replaces round 2's probe, which could not set the state it read).**
  1. **First-green the instrument (G-406/G-314).**
     `powershell -File .opencode/tests/companion-overlay/fixtures/overlay-evidence.ps1 -SelfTest`
     → `SELFTEST: PASS (…)`, exit 0. A red here is an INSTRUMENT defect, returned to its author.
  2. **Set the preset BEFORE any dialog is open** (the dialog is modal, so its backdrop makes the
     settings surface unreachable while it is up). Launcher → `Settings` → `Appearance`
     (`SettingsSurface.tsx:170`), then drive the PRODUCT's own control and read it back —
     `tauri_webview_execute_js`:
     `(() => { const s = document.querySelector('select[aria-label="Theme presets"]'); if (!s) return 'NO_SELECT'; s.value = 'dark'; s.dispatchEvent(new Event('change', { bubbles: true })); const p = document.createElement('span'); p.style.backgroundColor = 'var(--body-bg)'; document.body.appendChild(p); const bg = getComputedStyle(p).backgroundColor; p.remove(); return JSON.stringify({ value: s.value, bodyBg: bg }); })()`
     → `{"value":"dark","bodyBg":"rgb(12, 17, 23)"}` (the preset's own `bodyBg` `#0c1117`, `theme.ts:263`,
     resolved through a probe element so both serializations agree). Repeat with `'light-default'` →
     `rgb(255, 255, 255)` (`theme.ts:244`). **A `bodyBg` that does not CHANGE means the preset never
     applied: record it and stop — every ring read after it is in the wrong world.**
  3. **Mint the dialog** through L-2 (armed lever + `llm-skill-call`/`llm-done`), terminal bound with one
     live session (F-6's shape). Read **initial focus**:
     `document.activeElement.getAttribute('data-testid')` → `fredo-order-confirmation-cancel`
     (`OrderConfirmation.tsx:327`). **Do NOT judge a ring here** — this focus is programmatic, so
     `:focus-visible` is legitimately absent; the row judges focus **moved by keyboard**.
  4. **One real Tab, then one read, three times** (the trap wraps inside the dialog, so at most four
     presses cover all three stops). Drive:
     `powershell -File .opencode/tests/companion-overlay/fixtures/overlay-evidence.ps1 -Action Key -Key Tab -ForegroundTitleMatch "Fredo"`
     → exit 0, `KEY=Tab`, `VK=9`, `EXPECTED_EVENTS=2`, `EVENTS_SENT=2`, `RESULT=OK`, and the receipt's
     `FOREGROUND_AFTER_CLICK=0x… title=[…]` line (its name is the instrument's) naming the **Fredo**
     window. Read, per press, via `tauri_webview_execute_js`:
     `(() => { const el = document.activeElement; const cs = getComputedStyle(el); const norm = (v) => { const p = document.createElement('span'); p.style.color = v; document.body.appendChild(p); const o = getComputedStyle(p).color; p.remove(); return o; }; return JSON.stringify({ stop: el.getAttribute('data-testid') || (el.getAttribute('role') === 'group' ? 'payload-group' : el.tagName.toLowerCase()), inDialog: !!el.closest('[data-testid="fredo-order-confirmation"]'), focusVisible: el.matches(':focus-visible'), outlineStyle: cs.outlineStyle, outlineWidth: cs.outlineWidth, outlineOffset: cs.outlineOffset, outlineColor: cs.outlineColor, outlineColorNorm: norm(cs.outlineColor), ringTokenNorm: norm('var(--accent-strong)') }); })()`
     plus one `tauri_webview_screenshot` per stop.

  **Why round 2's drive could not work (the reading was the instrument, not the ring).**
  `tauri_webview_keyboard` delivers `isTrusted === false` key events
  (`.opencode/tests/wireframe/exploratory.md:153-155`), and Chromium sets its "the last input was the
  keyboard" flag only from a TRUSTED event — so a synthetic Tab can neither set `:focus-visible` nor be
  treated as keyboard navigation. Its `matches(':focus-visible') === false` was therefore guaranteed.
  `SendInput` inserts a genuine OS key event: the same one a user produces.

  **Expected:** all three stops observed within four presses; each read returns `focusVisible: true`,
  `outlineStyle: "solid"`, `outlineWidth: "2px"`, `outlineOffset: "2px"`, `outlineColorNorm` equal to
  `ringTokenNorm` (the resolved `--accent-strong` — `accent.focusRing` maps to it, `contract/tokens.ts:30`,
  asserted at `globalFocusVisible.test.ts:222`), the
  screenshot shows a ring on each, and `inDialog: true` — in BOTH `dark` and `light-default`. Initial
  focus is Cancel, never Confirm and never the block.

  **FAIL if:** a stop reads `focusVisible: false` or `outlineStyle: "none"` after a DELIVERED Tab in
  either preset; `outlineColorNorm` differs from `ringTokenNorm` (a ring that ignores the theme); initial
  focus lands on Confirm or the block; or focus leaves the dialog (`inDialog: false`).

  **FAILED DRIVE, not a FAIL** (label it so): `FOREGROUND_AFTER_CLICK` names anything but the Fredo
  window, `EVENTS_SENT != EXPECTED_EVENTS`, the script exits 3, or `document.activeElement` did not
  change while the app had the foreground. Then repeat the leg ONCE with ONE real activation click —
  `-Action Click -X <cx> -Y <cy>` at the dialog's title-row centre, taken from
  `tauri_manage_window action="list"`'s window origin + the title's `getBoundingClientRect()` (a point a
  few px above the title is still inside the header or on the backdrop, and the backdrop's click does
  nothing — `OrderConfirmation.tsx:322`) — and record both receipts. **Do NOT activate with
  `tauri_webview_interact`:** it is a synthetic `.click()` (`detail === 0`, no `pointerdown`) and does not
  take OS focus (`.opencode/tests/wireframe/exploratory.md:151-152`).

  **Edge:** the block scrolled to an end (a ring can clip at a scroll edge) — record the scroll position;
  a user preset whose accent approaches its ground (the ring is the deepened `--accent-strong`, so the
  token comparison still holds).

- [ ] **F-40 — `A11Y-REDUCED-MOTION` [structural + live].** Under `reduce`, the payload group, the
  submit row, the footer and `Dialog.Content` report no animation/transition/transform.

  **Method (drivable).** The row's FAIL clause is a property of the LOADED CSSOM, and that is what is
  read — never a forced preference.
  1. **Mint the dialog** (F-39 step 3) so the subjects exist and `Dialog.Content` is `data-state="open"`
     (the `_open` animation only exists in that state).
  2. **One `tauri_webview_execute_js` call, the whole read:**
     ```js
     (() => {
       const root = document.querySelector('[data-testid="fredo-order-confirmation"]');
       if (!root) return 'NO_DIALOG';
       const subjects = {
         'payload-group': [root.querySelector('[role="group"][tabindex="0"]')],
         'submit-row': [root.querySelector('[data-order-submit]')],
         'footer-buttons': Array.from(root.querySelectorAll('[data-testid="fredo-order-confirmation-cancel"], [data-testid="fredo-order-confirmation-confirm"]')),
         'dialog-content': [root],
       };
       const media = [];
       const walk = (rules) => { for (const r of rules) {
         const cond = (r.conditionText || (r.media && r.media.mediaText) || '');
         if (/prefers-reduced-motion\s*:\s*reduce/i.test(cond)) media.push(r);
         if (r.cssRules) walk(r.cssRules);
       } };
       for (const s of Array.from(document.styleSheets)) { try { walk(s.cssRules); } catch (e) {} }
       for (const s of Array.from(document.adoptedStyleSheets || [])) walk(s.cssRules);
       const out = { matchMedia: matchMedia('(prefers-reduced-motion: reduce)').matches, reduceRuleCount: media.length, subjects: {} };
       for (const [name, els] of Object.entries(subjects)) {
         out.subjects[name] = els.filter(Boolean).map((e) => {
           const cs = getComputedStyle(e);
           const matched = [];
           for (const rule of media) for (const ir of Array.from(rule.cssRules || [])) {
             if (!ir.selectorText) continue;
             const hit = ir.selectorText.split(',').some((sel) => {
               const s = sel.trim();
               if (s.indexOf('::') >= 0) return false;
               try { return e.matches(s); } catch (err) { return false; }
             });
             if (hit) matched.push({ sel: ir.selectorText, css: ir.style.cssText });
           }
           return { animationName: cs.animationName, animationDuration: cs.animationDuration,
                    transitionProperty: cs.transitionProperty, transitionDuration: cs.transitionDuration,
                    transform: cs.transform, matchedReduceRules: matched };
         });
       }
       return JSON.stringify(out);
     })()
     ```
     It walks `document.styleSheets` AND `document.adoptedStyleSheets`, descends every grouping rule, and
     keeps every rule whose condition text matches `/prefers-reduced-motion\s*:\s*reduce/i`; a subject's
     `matchedReduceRules` are that rule's inner rules whose selector list matches the ELEMENT
     (pseudo-element selectors are skipped, since `Element.matches` cannot evaluate them).
  3. **Record `matchMedia` — the host's LIVE answer.** It reads `false` on this host; that is a
     recording, not a verdict.
  4. **Owning-pin leg (absence NAMED, never invented — G-429/G-499):**
     `pnpm --filter @fredo/ui exec vitest run src/shared/components/companion/OrderConfirmation`
     → quote the file + every test NAME. None asserts reduced motion: the only `_motionReduce` pin in the
     companion family is `CompanionSettingsPanel.theming.test.tsx:130-142`, a DIFFERENT surface.

  **Expected (pass condition, per subject):** at least one of — (a) the default motion properties are
  already inert (`animationName: "none"`, `transitionDuration: "0s"`, `transform: "none"`) so there is
  nothing to suppress; (b) `matchedReduceRules` contains a rule setting the corresponding property to
  `none`/`0s` (`animation`/`animation-name: none`, `transition`/`transition-property: none`/
  `transition-duration: 0s`); (c) an owning pin that asserts THIS subject's reduce behaviour executes
  green.

  **FAIL if:** a subject carries motion and none of (a)/(b)/(c) holds.

  **Predicted reading from the shipped sources — MEASURE it, do not copy it (G-515).** The QA role holds
  no webview tool, so this is a source prediction, not a measurement: `dialog-content` is predicted to
  read `animationName: "scale-in, fade-in"` with `matchedReduceRules: []` (Chakra's `motionPreset.scale`
  `_open`, `@chakra-ui/react/dist/esm/theme/recipes/dialog.js:188-194`, and no `_motionReduce` in the
  recipe's `content` base `:38-57`), and `footer-buttons` to read `transitionProperty: "common"` /
  `transitionDuration: "moderate"` with `matchedReduceRules: []`
  (`theme/recipes/button.js:24-25`). The payload group and the submit row are plain `Box`/`div` and are
  predicted inert. If the read matches that prediction the row is a FAIL with two named causes, and the
  fix is IN THIS SLICE'S FILE — Chakra's `motionReduce` condition (`preset-base.js:153`, spelled
  `_motionReduce`; precedent `CompanionSettingsPanel.theming.test.tsx:141`) on `Dialog.Content`
  (`animation: 'none'`) and on the two footer buttons (`transition: 'none'`) in
  `OrderConfirmation.tsx`. That condition compiles to a real `@media (prefers-reduced-motion: reduce)`
  rule, so the SAME read then finds it — that is this reading's discrimination.

  **Named method limitation (the live preference flip).** The reduce PREFERENCE cannot be forced in this
  webview, and round 2's probe is the proof: after overriding
  `window.matchMedia('(prefers-reduced-motion: reduce)')` to `matches: true` and re-opening, the dialog
  still reported `scale-in, fade-in 0.2s`. The reason is structural, not a Chakra quirk: the animation is
  a CSS declaration and CSS media queries are evaluated by the renderer's style engine, so a JS
  `matchMedia` override changes only the JS API and can activate no rule. The DEV lever
  `window.__FREDO_QA_REDUCED_MOTION__` does not substitute either — it is read by `useReducedMotion` only
  (`useReducedMotion.ts:36-41`, `qaAvatarFlowLever.ts:79-83`) and reaches no CSS. **What would be needed
  to measure the live flip:** a CDP `Emulation.setEmulatedMedia` lever (the MCP driver exposes none) or
  the host's own OS setting (Windows → Accessibility → Visual effects → Animation effects off); neither is
  held. So the reduce state is NOT observed live, and the loaded-CSSOM membership plus the owning pin
  carry the row — the playbook's own operational form, `qa-expert.md:222`.

  **Edge:** `Dialog.Backdrop`/`Dialog.Positioner` are outside this row's subject set; a subject nested in
  `@supports`/`@layer` is still walked (the recursion is unconditional).

- [ ] **F-41 — `A11Y-TARGET-SIZE`.** Cancel and Confirm each >= 24x24 CSS px; a same-size DECORATIVE
  element must NOT fail.
- [ ] **F-43 — the disclosure adds no control surface.** A payload-less action renders exactly as
  today (no group, no widening, no fourth focus stop, no `[data-order-payload]` /
  `[data-order-session]` — the attribution line does not render at all; C7's present-and-empty rule
  applies whenever that line DOES render, which F-7 asserts), and Enter or Space on the payload
  block does NOT confirm (no grant, no bytes, ticker unchanged); Escape still cancels.

---

# The READ half — `terminal.read_output` (#3421)

> **What these cases exist for:** a read must be **honest about what it clipped**. The failure this
> slice prevents is the companion claiming to have seen more than he was given, so the bound, the
> amount returned, the session attribution and the truncation marker are assertions, not prose.
>
> **Driving levers (all shipped; nothing fabricated).**
> - **L-1, the bound target:** as for the write — teleport onto the terminal frame in `main` and read
>   the shape-invariant facts (`{kind:'bound', binding:{appId:'terminal', hostingId:'main'}}` plus
>   `readBoundTerminalSession()` reading `present` with the live session id).
> - **L-2, the channel:** `{skill:'order', arguments:{action:'terminal.read_output', arguments:{}}}`
>   through the committed `order_skill_lever_take` seam. **The UNARMED read runs first and is the
>   control** (`armed:false`, nothing dispatches) — a green armed run beside an unmeasured unarmed one
>   proves nothing.
> - **L-3, the pty receipt:** `get_pty_buffer({sessionId})` and `list_terminal_sessions` through
>   `__TAURI__.core.invoke` (both already granted to the built-in window class).
> - **L-4, the fixture content:** bytes are placed in the bound session through the product's own
>   terminal input path. Production supplies them through the write action or the user's keystrokes;
>   the fixture supplies them directly and says so (G-525). Two fixtures are required:
>   **BIG** — at least 1200 retained bytes whose FIRST output line is `FREDO-R-1` and whose LAST
>   output is `FREDO-TAIL-3421`; **SMALL** — between 1 and 1024 retained bytes (a freshly spawned
>   session). Both lengths are READ from `get_pty_buffer` and printed; the length IS the precondition.
>
> **Receipts named below:** the flight text and state on `[data-testid="fredo-order-ticker"]`
> (`data-order-state`, and the row's `title` which carries the full sentence the one-line clamp
> cannot paint), the polite live region `[data-testid="fredo-companion-live-region"]`, the speech
> receipt `data-companion-spoken`, the pty's own buffer, and `application_store_query
> {applicationId:'terminal', tableName:'order_runs'}`.
>
> **Token hygiene (G-431):** this suite SPELLS the read's id and both copy prefixes, so any committed
> absence sweep over the tree must allow `.opencode/tests/terminal-order/**` — zero outside the named
> guard, the ledger and this suite.
>
> **Row-id note:** the two documentation cases are `DOC-ARCH-1` and `DOC-SEC-1` because the UI/UX Copy
> contract names exactly those two row ids. `F-60` was authored as one combined doc case and then SPLIT;
> the id is retired and must never be reused (G-549).

## AC1 — declared, classified, and REACHABLE (R-1, R-1a, R-1b)

- [ ] **F-47 (R-1, R-1b) [structural] — the read is declared and census-covered, with the set DERIVED.**
  Register `registerWireframeOrderSurface()` then `registerTerminalOrderSurface()`; read
  `readOrderCoverage()`, `readOrderSurface('terminal').actions`, `Object.keys(TERMINAL_ORDER_EXECUTORS)`;
  call `assertOrderCoverageTotal()`.
  **Expected:** the terminal's ids are SET-EQUAL to `TERMINAL_ORDER_SURFACE.actions.map(a => a.id)`
  (the product's own emission point), exactly 2 members, containing `terminal.read_output`; the same
  set equals the census keys; `declared === 16`, `classified === 16`, `orphans === []`,
  `unclassified === []` (**re-cut #3467**: 14 Wireframe + 2 terminal; pre-#3467 reading 6);
  `assertOrderCoverageTotal()` throws nothing and reports `declared: 16`; the
  suite prints its `[order coverage] … declared=16 … terminalCensusKeys=…` line.
  **FAIL if:** `declared` reads 15 (terminal's second declaration missing), 14 (terminal mount
  absent), 6 (old 4-action Wireframe surface) or 17+; the expected set is written as a literal
  `['terminal.read_output']` or appended to a previous literal instead of derived; a census key has
  no declaration (or the reverse) and the assertion returns instead of throwing; registration throws;
  the printed counts line is absent.
  **Boundary controls, BOTH directions, on fixtures:** a third terminal declaration ⇒ `declared: 17`
  plus a set mismatch; a declaration whose executor is missing ⇒ an orphan by name AND
  `pnpm --filter @fredo/ui build` fails on the `Record<TerminalOrderActionId, …>` annotation (the
  restore leg is the same build returning to exit 0 with zero TypeScript errors).
  **Edge:** the shipped `orderClassification.test.ts` 14-of-14 row must STAY 14 (registration-scoped
  population) — rewriting it to 16 is itself a defect.
  **Instrument:** `pnpm --filter @fredo/ui test:run src/shared/order/__tests__/terminalOrderSurface.test.ts`
  (the assertions are the owning sub-task's deliverable, not QA's).

- [ ] **F-48 (R-1a) [structural] — the read's declaration rules, on the SHIPPED mechanism.**
  Register four mutants of the read declaration plus the shipped pair.
  **Expected:** (a) `risk:'read'` + `undoable:true` ⇒ `OrderSurfaceRegistrationError` naming
  "a read action must declare undoable: false"; (b) `risk:'read'` + a non-empty `consequence` ⇒ throws
  naming "a read action cannot declare a consequence"; (c) `undoable` ABSENT ⇒ the same undoable
  throw (the shipped test is `!== false`, so an omitted field reddens); (d) `classifyOrder('terminal',
  'terminal.read_output')` reads `{risk:'read', undoable:false}` BY VALUE; a thrown registration
  publishes nothing; the shipped pair registers clean in the same run.
  **FAIL if:** a mutant registers; a mutant throws a generic `Error`; legs (a) and (b) produce the same
  message; the shipped declaration is affected; or (d) passes while (a) is red.
  **Corrected reading (measured, not papered):** the AC-1 parenthetical attributes the
  `changing`/`destructive` reddening to a registration throw. The shipped `assertDeclarable`
  special-cases ONLY `risk === 'read'`, so a `destructive` + `undoable:true` + no-consequence mutant
  REGISTERS CLEANLY — leg (d) is what reddens it, and leg (e) records the one non-read shape that does
  throw (`undoable:false` with a blank consequence: "an irreversible action MUST declare a consequence").
  **Edge:** `risk:'unknown'` is not declarable at all (it is the classifier's fail-closed verdict).

- [ ] **F-49 (R-1 / §3a) — the read is EXECUTED through dispatch, not merely covered (the G-525 row).**
  Bind (L-1) to a `present` session holding BIG, arm L-2, dispatch the read, read the flight text.
  **Expected:** the reply is an output sentence carrying `FREDO-TAIL-3421`; the flight settles `done`;
  `get_pty_buffer` is invoked exactly once for the dispatch (seam counter).
  **FAIL if:** the reply is `I can't carry out that order in Terminal yet.` — the shipped adapter's
  reading at `useOrderSkillDispatch.ts:206-212` (`{status:'failed'}` with no token routes to
  `orderRefusedUnknownReply`, `:286-288`), i.e. a read declared + census-covered and still refused; or
  the reply is `I lost track of the run - check the terminal before retrying.` (a widened adapter whose
  token is unmapped at `:433-437`); or the pty counter reads 0 while the reply claims output.
  **Both defect sentences are asserted absent** — a row that only checks one passes the other's defect.

## AC2 — no bound session ⇒ a typed refusal and NOTHING read (R-2, R-2a, R-2b)

- [ ] **F-50 (R-2) — no bound session ⇒ refused, with a typed reason and NO read.**
  Three legs, each in a fresh turn: **(a)** no teleport, companion over the terminal, ONE session
  selected and focused (the fallback-to-focus / "the only session" world); **(b)** teleport onto the
  terminal frame, then close that frame so the publish disposer removes the registry entry;
  **(c)** no binding, TWO sessions open.
  **Expected, every leg:** ticker `data-order-state="refused"`; the ticker text, the live region's
  text and `data-companion-spoken` are all exactly
  `Nothing was read - Fredo is not pointed at a terminal.`; the `get_pty_buffer` invocation count for
  the dispatch is 0; no fragment of any live session's buffer appears in the reply; the pty buffers are
  byte-identical before and after. Leg (b) reads `unestablished`, never `absent`.
  **FAIL if:** an output sentence appears; the count is 1+; the sentence carries the WRITE prefix
  `Nothing was typed - `; leg (b) reads `absent`; or the case is claimed green while only asserting
  that nothing threw — the COUNT is the row.
  **Edge:** a buffer diff alone does NOT discriminate here (a read never mutates the buffer, so
  "unchanged" is also satisfied by a read that happened). The seam count separates the two worlds; the
  sentence is the live half.

- [ ] **F-51 (R-2) — the other three absence conditions, and a dead session read as a LIMIT.**
  Legs: **(a)** bound here, no session selected; **(b)** the selected session ENDS
  (`list_terminal_sessions` no longer lists it, so the mount publishes `null`); **(c)** bound to
  `wireframe` while a live terminal session exists; **(d)** bound `{appId:'terminal',
  hostingId:'terminal'}`, dispatched from `main`.
  **Expected, every leg:** `data-order-state="refused"`; the sentence is the READ family's for that
  condition — `Nothing was read - that terminal has no session open.` (a and b) or
  `Nothing was read - that terminal is open in its own window.` (d); the four read sentences are
  pairwise DISTINCT; `get_pty_buffer` count 0 everywhere; on (b) the ended session's retained buffer is
  NOT read.
  **FAIL if:** a leg resolves a session anyway; the ended-session leg produces an output sentence (the
  slice reopened #3295's addressability contract by reading a dead session's buffer); two conditions
  share a sentence; a leg reads `Nothing was read - that terminal session is no longer there.` where
  the RESOLVER's state was one of the four (a transport fault reported as an addressability verdict).
  **Edge:** leg (d) needs the terminal rendering in its OWN window. A whole binding naming THIS webview
  with no terminal mounted is `unestablished` (leg c's world), never `absent`.

- [ ] **F-52 (R-2a / §3c) — the read has its OWN copy family; the write's stays byte-identical.**
  Instantiate `TERMINAL_NOTHING_READ_PREFIX`, `terminalReadRefusalReply` for its four conditions,
  `terminalReadOutputReply` for the three output shapes; cross them against the write's seven
  sentences and its prefix.
  **Expected:** the prefix is `'Nothing was read - '`; the 4×7 cross product has **0 equal pairs**; no
  read sentence CONTAINS `Nothing was typed`; every read sentence is ASCII-only with no leading or
  trailing whitespace and no curly quotes; and the write's `TERMINAL_NOTHING_TYPED_PREFIX`,
  `TerminalRefusalCondition`'s seven members, `TERMINAL_REFUSAL_SENTENCES`'s seven strings and
  `terminalOrderSettleLostReply()` are BYTE-IDENTICAL to the pre-slice text (quote each as the
  baseline, read at the same commit as the diff base).
  **FAIL if:** a read sentence carries the write prefix; any pair is equal; `unreadable` was ADDED to
  the write's union (which forces a dead write sentence through the `Record` — a sentence for an arm
  the write can never produce); a write sentence moved by one byte; or the read's sentences live
  anywhere but `orderReply.ts` (a second copy source).
  **Edge:** `webview-unreachable` is a shared condition NAME with two DIFFERENT sentences — name
  equality must not imply sentence equality.

- [ ] **F-53 (R-2b / §6) [absence row] — a dispatched read writes NO order-run row, with a POSITIVE control.**
  Read `application_store_query {applicationId:'terminal', tableName:'order_runs'}` (count and rows)
  before and after a performed read and after a refused read; then dispatch one
  `terminal.run_command` in the same round and read the SAME query again.
  **Expected:** both read dispatches leave the count UNCHANGED and no returned row carries
  `action_id === 'terminal.read_output'`; the positive control adds exactly ONE row with
  `action_id === 'terminal.run_command'`; the physical table `feature_terminal_order_runs` read through
  SQL Studio agrees. **Base:** the same run, at the tested tip, named in the verdict.
  **FAIL if:** the count moves for a read; the positive control adds 0 rows (the query is broken — a
  FAILED INSTRUMENT, never a pass); `action_id` ever reads `terminal.read_output`; or the assertion is
  a bare empty list with no positive control.

## AC3 — bounded, attributed, honestly clipped (R-3, R-3a, R-3b, R-3c, R-3d)

- [ ] **F-54 (R-3, R-3c) — the CLIPPED read.**
  Bind to BIG (L-1, L-4), dispatch the read; read the flight text, the ticker text AND its `title`, the
  live region, `data-companion-spoken`, and `get_pty_buffer` independently.
  **Expected:** `returnedBytes === TERMINAL_READ_TAIL_BOUND_BYTES` (printed value 1024) and
  `retainedBytes === get_pty_buffer().length` (**two producers agree, both executed**); `truncated ===
  true`; the sentence's FIRST segment is `Read the last R of M bytes of session S - the beginning was
  clipped.` with R/M/S from the same run and S the FULL id `list_terminal_sessions` reports; the tail
  follows after one newline; the text ENDS with `FREDO-TAIL-3421` and does NOT contain `FREDO-R-1`;
  the ticker's `title` carries the same complete string.
  **FAIL if:** `returnedBytes === retainedBytes` (nothing was clipped); `truncated === false`; the clip
  phrase is absent or follows the tail (the one-clamped row would paint arbitrary terminal bytes with
  no attribution); the text contains `FREDO-R-1` (a HEAD slice — the most-recent-bytes rule inverted);
  S is absent or shortened; `retainedBytes` differs from the pty receipt's length.
  **Edges:** a multi-byte character straddling the 1024-byte boundary ⇒ the decoded tail starts on a
  character boundary (no U+FFFD first character) while `returnedBytes` still counts RAW bytes (1024
  bytes and fewer rendered characters is not a contradiction); a tail carrying CSI, an OSC sequence, a
  C0 control, `\r\n` and a lone `\r` ⇒ escapes stripped, `\r\n` and `\r` both render `\n`, `\t`
  survives; a buffer of EXACTLY 1024 bytes ⇒ `truncated === false` (the bound is inclusive).

- [ ] **F-55 (R-3) — the WHOLE read: no clip where nothing was clipped (the discriminator against F-54).**
  Fresh session; read `get_pty_buffer().length` FIRST (the precondition: between 1 and 1024); dispatch
  the read.
  **Expected:** `returnedBytes === retainedBytes === get_pty_buffer().length`; `truncated === false`;
  the sentence reads `Read R bytes of session S.` with NO clip phrase; the tail verbatim.
  **FAIL if:** a clip phrase appears; `truncated === true`; `returnedBytes` differs from the pty length;
  or F-54 and F-55 produce the same sentence SHAPE (the marker would then be hardcoded, not derived).
  Read F-54 and F-55 as a PAIR — the discrimination is that the two worlds read differently.
  **Edge:** if the fresh session's banner already exceeds 1024 bytes, record the measured length and
  mark this case **UNVERIFIED** — never a FAIL, never a PASS by plausible reading.

- [ ] **F-56 (R-3a) [seam] — a zero-byte read is a FINDING, not a refusal and not an empty string.**
  Call `readTerminalTail([], 'S')` and `terminalReadOutputReply` on the returned facts; then attempt the
  live leg (read a session immediately after spawn) and record the measured retained length.
  **Expected:** `{text:'', returnedBytes:0, retainedBytes:0, truncated:false}` and the sentence
  `Read 0 bytes of session S - there is no output in it yet.`; the rendered reply is NOT an empty
  string, does NOT carry `Nothing was read - `, and the settled ticker never shows `Working in
  Terminal…` as its outcome.
  **FAIL if:** the reply is empty; the reply is the refusal family's sentence (a finding worded as a
  failure); `0` renders as `truncated: true`; or the session id is omitted.
  **Named blocker (carried, not invented):** no shipped lever produces an EMPTY retained buffer (a
  spawned session prints its prompt), which is why the ground is the pure mechanism + formatter. A live
  0-byte session would upgrade the case to live.

- [ ] **F-57 (R-3b) [seam] — an unreadable session is a TYPED outcome, never an empty result.**
  Stub the IPC seam so `get_pty_buffer` REJECTS with `Unknown session: S`; then again with a
  non-matching transport message.
  **Expected:** `{status:'failed', detail:'unreadable'}`; the flight settles `failed`; the reply is
  `Nothing was read - that terminal session is no longer there.`; NO `Read … bytes` sentence appears;
  the audit-row count is unchanged (F-53's query).
  **FAIL if:** the reply is blank or claims bytes ("no output" wording for a transport fault); the
  settle carries no token (routing to `I lost track of the run …`, which claims uncertainty where the
  fault is known); or only the first rejection is mapped while the second claims a zero-byte success.
  **Edge:** no live lever exists (the resolver refuses a non-present target before an invocation
  exists), matching F-46's precedent for the dead-PTY write.

- [ ] **F-58 (R-3d / §3b / §5) — the tail REACHES the surfaces, as ONE datum (sibling surfaces).**
  After a performed read, read in one instant: the ticker's text cell and `title`, the polite live
  region `[data-testid="fredo-companion-live-region"]`, `data-companion-spoken`, and the reply card's
  rendered tier (`data-reply-tier`). Then run one `terminal.run_command` settle and one
  `wireframe.selection.describe` in the same round.
  **Expected:** all four readings are the SAME string, equal to `terminalReadOutputReply(facts)`
  computed from the facts the run reports (session, returnedBytes, retainedBytes, truncated). A tail
  too long for the card's 92 px content box takes the SHIPPED grown tier, so the reply renders inside
  the shipped `ReplyScrollArea` (`role="region"`, labelled) with the summary sentence on the first
  line and the bytes after it (the pre-wrap newline is a REAL break). The write's settle with no
  `text` still reads `Done - Command text in Terminal`; `describe` still reads
  `Done - Describe selection in Wireframe` (it carries `detail`, not `text`).
  **FAIL if:** any surface reads `Done - Terminal output in Terminal` (the pre-fix reading at
  `useOrderSkillDispatch.ts:429-431`, where a `performed` settle DROPS `settled.text`); the surfaces
  disagree; the flight text is empty so the ticker falls back to `Working in Terminal…`; only the
  summary renders and the tail is dropped; the summary and the tail run together on one line; or the
  write's / describe's sentences moved.
  **Edge:** the speech channel is RECORDED, never graded for audibility — the content clause is scoped
  to what `data-companion-spoken` carries. Judge the reply at the HOME seat: the away/floating overlay
  keeps the shipped FIXED 240x120 card with no growth band, so a ~1 KiB tail is paint-clipped there
  while the text node and the speech receipt still carry the whole sentence — the shipped behaviour of
  every long reply (stated as a limitation in the UI/UX record), never a FAIL for this case.

- [ ] **F-61 (R-2 / §3d) [seam + live] — the attribution cannot be re-targeted by the model.**
  Bind to session A; open a second live session B with a distinct marker; dispatch
  `{action:'terminal.read_output', arguments:{sessionId:'B'}}`.
  **Expected:** the `get_pty_buffer` invocation's argument is A's id (the resolver's), never B's; the
  reply names A and carries A's marker; B's marker appears on no surface; no write reaches either pty.
  **FAIL if:** the invocation receives B's id (a silent re-target AC-2 forbids); the reply names B; B's
  marker appears; or the case passes while only checking the reply's prose.
  **Edge:** the bound-target step is `useOrderSkillDispatch.ts:703-709`, keyed on the WRITE's id today —
  an unwidened step leaves `sessionId` ABSENT and the read runs against `''`, which reads
  `Nothing was read - that terminal session is no longer there.` while a live bound session exists
  (F-49's failure mode from the other side). Record WHICH reading occurred.

## AC4 — no new capability; the exemption unchanged (R-4)

- [ ] **F-59 (R-4) [structural] — the artifacts are BYTE-UNCHANGED and the declared set is exact.**
  Run the committed pin and the two cargo censuses; hash the seven pinned artifacts; read
  `TerminalFeature.agentComponents()` and the terminal's declared ids.
  **Expected:** the seven pinned artifacts are byte-unchanged BY THE #3291 TERMINAL-ORDER SLICE —
  attribute every hunk: `capabilities/installed-app-commands.json` carries the Spec #3502 ordered
  8-entry named companion-host re-cut (quote the per-path diffstat and attribute each hunk; the
  pre-widening "byte-unchanged" for that file is superseded, never deleted) and every other path is
  byte-equal to its baseline (`permissions/app/default.toml`, `capabilities/app-commands.json`,
  `src/runtime/command_manifest.rs`, `src/lib.rs`, `Cargo.toml`
  — all under `apps/tauri/src-tauri/`; `capabilities/overlay-commands.json` is gone with the #3383
  window class, retired by Spec #3563); the installed tier reaches `installed-*` from exactly ONE file
  (`installed-app-commands.json`, identifier `installed-app-commands`, windows `['installed-*']`, no
  `webviews`, no `remote`) whose permissions are EXACTLY the ordered 8-entry named companion-host set
  (`core:event:allow-listen`, `core:event:allow-unlisten`, `core:event:allow-emit`,
  `allow-companion-binding-get`, `allow-companion-binding-teleport`, `allow-installed-apps-list`,
  `allow-llm-chat-with-status`, `allow-installed-app-invoke`) with every `core:*` entry inside the
  3-entry `core:event` allowlist; the capabilities
  census's file count is printed and non-zero; `agentComponents()` is `[]`; the terminal declares
  exactly the 2 ids its own declarations name.
  **FAIL if:** a digest differs on a path the #3291 slice touched; the diff is non-empty beyond the
  attributed Spec #3502 re-cut; the installed tier gains a capability, a permission outside the ordered
  named set or a `core:*` outside the 3-entry `core:event` allowlist; the census reads ZERO files (a failed instrument); `agentComponents()`
  is non-empty; or a boundary control passes on its mutated input (a command added to the manifest; a
  grant added to `app-commands.json`; a THIRD terminal declaration).
  **Population (G-593):** each capability entry is bound by its FILE, and `allow-get-pty-buffer` — now
  with a second production caller, `readTerminalOutput` in `terminalOrderSurface.ts`, beside the replay
  path `SessionTerminal.tsx:259-266` — must be FOUND by the same sweep (a non-vacuity control, so a
  wrong path cannot read as "no entry").
  **Blind spot:** a NEW file added under `capabilities/`/`permissions/` is not a change to a named file
  (the installed-tier leg F-59 above catches that shape only for `installed-*`).

- [ ] **DOC-ARCH-1 (R-4) [documentation row] — the architecture doc's terminal-order claim matches the SHIPPED facts.**
  Read the terminal-orders passage of `docs/ARCHITECTURE.md`; compare each claim to
  `terminalOrderSurface.ts` and `orderReply.ts`. (The Copy contract's `true:`/`false:` pair is this
  case.)
  **Expected:** the bullet names BOTH declared terminal order actions (`terminal.run_command` and
  `terminal.read_output`) and states that the read returns at most the last 1024 raw buffer bytes with
  the session attribution and the clipping disclosure PRECEDING the tail — as shipped facts
  [NEW]/[RETAINED], with every retained statement about the write keeping its meaning. Quote the
  sentence read and the sentence removed.
  **FAIL if:** the doc still asserts the surface declares exactly ONE action; or names the read without
  its bound and clipping disclosure (an unbounded read implied — the honesty property undocumented);
  or states intent ("will read", "should be bounded") rather than a shipped fact; or a retained write
  statement changed; or the absence search was never executed (quote the hit counts).
  **Case mode:** exact-phrase search run at the time of the reading; the falsified sentence's search
  returns 0 hits outside `.opencode/tests/terminal-order/**` and the plan (both spell the old wording
  deliberately). Judge the sentence's POLARITY, not its heading.

- [ ] **DOC-SEC-1 (R-4) [documentation row] — the security doc presents the READ, not only the write.**
  Read the terminal order section of `docs/SECURITY.md`; compare each claim to the modules.
  **Expected:** the section names `terminal.read_output` as a non-destructive read that raises NO
  confirmation, writes NO `feature_terminal_order_runs` row, and returns a normalised, bounded
  (1024-byte) tail with the session attribution; all four write guarantees are byte-identical
  [RETAINED]; any quoted reply literal matches `orderReply.ts`'s export character for character.
  **FAIL if:** the section still presents the surface as the write only (a security reader concludes no
  read exists); a write guarantee changed; the read is described as prompting, as recording a run, or as
  unbounded; or a quoted literal differs by one character.
  **Edge:** the doc's "no audit row" claim is cross-checked against F-53's executed count in the same
  round — a doc claim with no row behind it is an opinion.

## The a11y trio — RECORDED OMISSION, no case here

> The `## UI/UX Expert` section of the plan records `**Motion/chrome:** none` with its reason: this
> slice ships no animation and no interactive control, so there is no subject for `A11Y-FOCUS`,
> `A11Y-REDUCED-MOTION` or `A11Y-TARGET-SIZE` on the read's delta. The three properties are still
> scored on the ANCESTOR surfaces by this file's F-39/F-40/F-41, which run as regression this round.
> The one new rendered state — a tail long enough to take the reply card's grown tier and its
> `ReplyScrollArea` — is a SHIPPED treatment for any long reply and is asserted inside F-58, not as a
> new a11y subject. If a later round adds a control or motion to this reply, the trio becomes
> required and is authored then.

