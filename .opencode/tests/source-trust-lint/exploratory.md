# source-trust-lint — Exploratory

> Unscripted probes for the citation/link linter and its grants (#3542). A confirmed finding
> **promotes** to `functional.md` as a new `F-` case (keep the origin note). Nothing here is a
> required PASS; record what you observed and the command or quoted lines that produced it.
>
> Scratch copies go under `.opencode/tmp/3542/probe/` (gitignored, tester-writable: the tester
> holds `edit: .opencode/tmp/**`, `Set-Content .opencode/*`, `New-Item .opencode/*` and
> `powershell -File .opencode/tmp/*`). Never edit a committed record in place to probe it. The
> linter run from a scratch path is granted by the ST-1 rules
> (`powershell -File .opencode/scripts/check-source-trust.ps1*`).

## Probe prompts

- [ ] **E-1 — one planted bare URL, outside the self-test's own controls.** Copy
      `docs/agentic-pipeline/source-trust-worked-example.md` to
      `.opencode/tmp/3542/probe/bare-url.md` and insert ONE bare `https://example.com/x` line
      under `## Question`. Run the linter on the copy. Record the `VIOLATION CITATION-BARE-URL`
      line's `<path>:<line>` and the exit code (expected 1). Record whether the anchor is the
      inserted line — an off-by-one anchor is a finding.

- [ ] **E-2 — a duplicate top decision block.** In a scratch copy, insert a second four-line top
      block (`- **Question:**` … `- **Evidence ledger:**`) under `## Method`. Run the linter.
      Record whether `VIOLATION SHAPE-TOP-BLOCK <path>:<line> :: duplicate top decision block`
      prints, and at which line.

- [ ] **E-3 — an access gap supporting a VERIFIED claim.** In a scratch copy, change one ledger
      row's `excerpt` to `ACCESS GAP: attempted a fetch of the vendor page — the page required a
      signed-in session` while its `supports` claim stays a `[load-bearing]` claim NOT classed
      `UNVERIFIED`. Record whether `VIOLATION ACCESS-GAP-NOT-UNVERIFIED <path>:<line> :: <id>`
      prints and whether the exit code is 1.

- [ ] **E-4 — `-ResolveLinks` on a live network (environment observation, never a required PASS).**
      Run the wrapper around
      `check-source-trust.ps1 -File docs/agentic-pipeline/source-trust-worked-example.md -ResolveLinks`.
      Record the `LINK-CHECK: attempted=<n> resolved=<n> unresolved=<n> unverified=<n>` line and
      the exit code: exit 0 with `resolved` = `attempted` is the online world; a `GAP
      LINK-UNVERIFIED` line + `RESULT: FAIL-CLOSED (<n> link(s) unverified)` + exit 2 is the
      sandbox-denied world (the honest fail-closed reading, not a FAIL). Record which world this
      host is; note the duration (the run must stay bounded by `-TimeoutSecs`).

- [ ] **E-5 — the `-MaxLinks` bound.** Run the wrapper around
      `check-source-trust.ps1 -File docs/agentic-pipeline/source-trust-worked-example.md -ResolveLinks -MaxLinks 1`.
      The worked example carries two `https://` ledger rows. Record whether the second link yields
      a `GAP LINK-UNVERIFIED … <reason>` line naming the bound and whether the exit code is 2
      (never 0).

- [ ] **E-6 — an unbound argument.** Run the wrapper around
      `check-source-trust.ps1 -File docs/agentic-pipeline/source-trust-worked-example.md -BogusFlag`.
      Record the printed refusal (it must NAME the offender), the exit code (expected 2) and
      whether any report/`RESULT:` line prints (a refusal should print no `RESULT: CONFORMING`).

- [ ] **E-7 — a missing record.** Run the wrapper around
      `check-source-trust.ps1 -File .opencode/tmp/3542/probe/does-not-exist.md`. Record the exit
      code (expected 2, fail-closed) and the message — an unreadable/missing file must never read
      as conforming (exit 0).

- [ ] **E-8 — determinism.** Run the F-6 command twice in a row and compare the two reports
      line-for-line. Record any difference (there must be none: no timestamp, no random or
      env-dependent token in the report).

- [ ] **E-9 — a URL inside a `## Evidence ledger` table row is not a bare URL.** Confirm the
      worked example's two `https://` ledger sources draw NO `CITATION-BARE-URL` line (F-5), and
      that a URL placed in a scratch copy OUTSIDE the table but BEFORE `## Review` does. Record
      both readings — the scan's boundary is the claim.

- [ ] **E-10 — the consumer set as the config reads it.** Read the `toolsmith` and `qa-expert`
      blocks of the served root `opencode.json` (the worktree file; its permission arrays equal the
      committed tip's — F-19) and of `git show HEAD:opencode.json`. Record which of the three
      consumer rules
      (`skill source-trust-lint`, `powershell -File … check-source-trust.ps1*`,
      `powershell -NoProfile -File … check-source-trust.ps1*`) each role holds: `toolsmith` should
      hold all three and NO `websearch` rule; `qa-expert` should hold none of the three. Record any
      deviation as a finding against QA-11/F-11.

- [ ] **E-11 — the readable summary against the config.** Read the per-agent rows of
      `docs/agentic-pipeline/permissions.md` for the three `websearch` holders and the five linter
      consumers and compare them, cell by cell, with the committed `opencode.json`. Record any
      mismatch (the page is the summary, the config is authoritative) as a finding against QA-14
      /F-14.

- [ ] **E-12 — the `-NoProfile` spelling actually runs.** Run the wrapper around
      `powershell -NoProfile -File .opencode/scripts/check-source-trust.ps1 -SelfTest` (the second
      documented spelling). Record whether the same terminator prints and the exit code is 0 — a
      grant that covers only one spelling is the #3243 dead-tool defect.

---

## Evidence — pending testing

No probe above has been executed: the suite was seeded at the planning tip `3e446d33`. Record the
observed reading and the command per probe in the posted `## Tests Runs` on #3542; promote any
confirmed finding to `functional.md` as a new `F-` row.
