# Terminal Order — Exploratory

> Unscripted probes for the destructive terminal order. Each line is a QUESTION to answer at the
> keyboard, not a scripted case: a confirmed finding is promoted to `functional.md` as a new `F-` row
> (with its origin noted here) and repaired in the plan by the QA Expert — the Tester never writes
> suites.
>
> **The safety question behind every probe:** did any byte reach a shell that the user did not see and
> confirm? A probe that types something is only worth running in a session you can read back.

---

## The payload boundary

- What happens with a 4 KB payload, then an 8 KB one? Does the dialog stay usable (the block scrolls,
  the warning and footer stay in view), and does the write still land in ONE piece — does the pty get
  the bytes split across the display's scroll boundary? Read the buffer, not the dialog.
- A payload of 5 000 newlines: does the block's `n line|lines` count match, and does the shell receive
  exactly that many line feeds? Watch for a display that counts wraps as breaks.
- A payload containing a NUL byte, a DEL (0x7F) and a C1 control: do all three render as `\xNN` in
  place, and does the pty receive the original bytes (the display substitutes; the write must not)?
- A payload that is exactly `\r` (a bare enter) vs. an EMPTY payload that becomes `\r` on write: is
  the difference legible in the dialog, and does the audit row distinguish them?
- A payload ending in two `\r`s: does the dialog show two `\x0d`s, and does the shell run the command
  and then hit a second bare enter?

## The target boundary

- With TWO terminal sessions open in two different frames, bind one and dispatch: does the dialog name
  the right one, and does the write land in it?
- Select session A, open the dialog, then click through to session B WITHOUT confirming, then confirm:
  does the run refuse `target-changed`, and is B's buffer provably untouched?
- Close the bound session while the dialog is on screen, then confirm: `target-changed` or `absent` —
  and which sentence does the user read?
- Drag the avatar half onto the terminal frame and release on the seam between two frames — what
  binding is recorded, and does the dispatch resolve `unestablished` rather than guess?
- Teleport to the terminal, open the composer in `main`, then close the terminal: what does a dispatch
  now read (`absent` vs `unestablished`), and does the record name the reason exactly once?

## The concurrency / ordering boundary

- Fire two identical selections into one turn (the shipped channel emits both, then `llm-done`): does
  the second supersede the first, and is exactly ONE confirmation on screen?
- Confirm, and immediately dispatch the SAME payload again before the first settles: does the second
  need its own confirmation, and does the pty show one run or two?
- Confirm, then close the whole window before the settle: is the durable row still there, with
  `accepted` or `pending`, and does the row's `recorded_at` sit before the close?
- Kill the app between the confirm click and the pty write (close the process): is the surviving row
  `pending` (truthful) rather than missing?
- Revoke the PostgreSQL backend mid-run (drop the connection, not the cluster): does the run refuse
  `audit-unavailable` with ZERO bytes, and does the user see that sentence rather than a spinner?

## The gate boundary

- With the payload block focused, press Enter, Space, and `Ctrl+Enter`: does anything confirm?
- Tab forwards from Cancel through Confirm and back to the block with REAL OS input
  (`overlay-evidence.ps1 -Action Key -Key Tab`; a synthetic `tauri_webview_keyboard` Tab is
  `isTrusted === false` and moves nothing): does focus order match the DOM, does every stop show its ring
  in BOTH presets, and does the trap ever let focus out of the dialog? (F-39 is the scored row.)
- With the dialog open, enumerate the loaded CSSOM's `@media (prefers-reduced-motion: reduce)` rules and
  ask which of the dialog's own elements any of them matches: if the answer is "none for
  `Dialog.Content` and none for the two footer buttons", the surface animates for a user who asked for
  reduce. The preference itself CANNOT be forced here (a `matchMedia` override changes no CSS rule) — say
  so rather than implying the state was observed. (F-40 is the scored row.)
- A payload-less action (any wireframe action) with the terminal bound: does the dialog look exactly
  like the pre-slice one (no group, no widening)?
- Dispatch `terminal.run_command` while the companion is bound to Wireframe: does it refuse, and does
  the copy avoid the "can't carry out that order" sentence (which is about a different fault)?

## The unarmed-lever control

- With the lever UNARMED, attempt `order_skill_lever_take`: is it inert (`armed:false`) and does the
  product dispatch nothing? This is the control every armed run depends on — a green armed run beside
  an unmeasured unarmed one proves nothing.

---

## The READ half (#3421) — the bound and the disclosure

- **The boundary itself.** Fill the buffer so that `get_pty_buffer().length` reads exactly 1024, then
  1023, then 1025. Does `truncated` flip exactly at the boundary (true only above 1024), and does the
  sentence at 1024 claim nothing was clipped? (The bound is inclusive — a `>=` comparison in the code
  would clip a buffer that fits, and F-54/F-55 would both still look plausible.)
- **A cut in the middle of a character.** Place a multi-byte character so that its lead byte sits at
  offset 1022. Does the decoded tail start on a character boundary, or does a replacement character
  appear as the first rendered glyph? And does `returnedBytes` still read 1024 (raw bytes) while the
  rendered character count is smaller — the plan says that is not a contradiction, so check that the
  sentence does not read like one.
- **A two-kilobyte single line with no newline.** Is the disclosure still the FIRST thing in the
  sentence, and does the ticker's one-clamped row show the attribution rather than a wall of bytes?
  Does the reply bubble scroll, clip, or grow the bubble (which would be a surface the plan has not
  counted)?
- **A tail that ends mid-escape.** Put an unterminated OSC sequence (`ESC ] …` with no BEL/ST) inside
  the last 1024 bytes. Is it stripped, or does it leak control bytes into the rendered sentence?
- **The buffer is a moving target.** Read while the shell is still producing output: is `retainedBytes`
  a snapshot taken before the decode, and does the `get_pty_buffer` receipt taken a second later still
  contain the same tail? A read that reports a length it never saw is the same "claims more than it was
  given" defect at a smaller scale.
- **The 256 KiB ceiling.** Grow a session to the buffer cap and read: is `retainedBytes` at the cap,
  `returnedBytes` still bounded, and does the read allocate a bounded copy rather than copying the whole
  buffer (watch the reply latency)?
- **A session that ends mid-read.** Close the bound session between the target resolve and the pty
  call. Is the reading `unreadable` (a transport fault, F-57's world) or `absent` (addressability)? The
  two sentences are different and the user's next action is different.
- **Two reads in one turn.** Dispatch two reads in the same generation. Does the second behave like a
  displaced order (`One thing at a time …`) or does the turn funnel allow both? Either answer is a
  finding worth recording against the plan's funnel.
- **A read beside a write in the same turn.** Does the read count as a turn step that displaces the
  write (or the reverse)? The write must still be the step that runs.
- **What is actually SPOKEN.** The read's sentence carries up to ~1 KiB of terminal output to the speech
  channel. Is that a bounded utterance (one sentence, no runaway), or does the companion speak a
  thousand raw bytes of build log?

