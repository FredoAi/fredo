# references-query functional tests

Durable suite for the M15 retrieval tool, its skill, its grants and the route that replaces the bare
path (#3351). Every receipt is static: the committed harness pins in
`.opencode/scripts/test-scripts.ps1`, the spec PR's own `git diff`, and a `read` of the named file.
No app, webview or telemetry surface exists for this slice (see the plan's single
verification-policy line; it is not restated here).

**Levers and the Tester's grants (do not substitute a lever the Tester does not hold):**

- `powershell -File .opencode/scripts/test-scripts.ps1` -- runs pins P1..P7 and P12 (allowed).
- `git diff`, `git show`, `git log` -- the diff and byte-identity receipts (allowed).
- `read` on any path -- `opencode.json`, the 13 AC2 surfaces, the store (allowed).
- The Tester does **NOT** hold a direct `powershell -File .opencode/scripts/references-query.ps1`
  rule and holds no `Get-Item`/`Get-Content` rule. Every case below therefore takes the script's
  behaviour from a pin's printed output, never from a direct invocation.

---

- [ ] F-1 (AC1) The index census binds the anchored count, not a token count.
      Run the harness and read pin P2. Expected: P2 prints `INDEX: 560 records`, with the store
      count and the index count derived on BOTH sides from the anchored `^### G-\d{3}:`
      tokenization, and the floor is 560. Edge: the store also carries inline mentions of
      `### G-` (the unanchored token count is 573), so a counter that tokenizes without the anchor
      prints 573 and reddens this pin -- record both numbers if the pin prints them.

- [ ] F-2 (AC1) `-Id` returns exactly ONE record.
      Read pin P4. Expected: the printed record is its `### G-` heading through the line before
      the next `### G-` heading, with zero lines from a neighbouring record. Edge: the last record
      ends at EOF (no next heading); an absent id exits 2 naming the requested id and does NOT
      fall back to a search.

- [ ] F-3 (AC1) `-Grep` reports every match plus a total.
      Read pin P5. Expected: `MATCHES: N` equals the number of records whose heading OR body
      matches the pattern, and a zero-match pattern exits 0 with `MATCHES: 0` (an answer, never a
      pass-by-absence). Edge: a pattern matching a heading only and a pattern matching a body only
      both appear in the total.

- [ ] F-4 (AC1) Every answer is size-capped and says so.
      Read pin P6. Expected: each mode's stdout is at or below its `-MaxBytes`, and a cut answer
      prints `TRUNCATED: showing X of N`. Edge: `-MaxBytes 131072` is allowed and 131073 is
      refused; the 560-row index is expected to truncate at the 32768 default, so the count line
      must be emitted first and must survive truncation; two identical runs print identical bytes.

- [ ] F-5 (AC1) A whole-store request is refused, not merely discouraged.
      Read pin P3. Expected: all six refusal spellings (no mode, `-All`, `-Whole`, `-Full`, `-Raw`,
      `-MaxBytes 200000`) exit 2, name the three allowed modes and the 131072 ceiling, and emit no
      store content (not one `### G-` heading). Edge: no mode must never default to `-Index`; an
      unknown flag exits 2; a missing or unreadable `-Store` exits 2.

- [ ] F-6 (AC4) The refusal is load-bearing (mutation control).
      Read pin P7 and the harness summary. Expected: the same refusal body run against a scratch
      copy of the script with the refusal arm deleted FAILS, and against the pristine script
      PASSES; P7 names the assertion that reddened. Also expected: the harness summary total is at
      least 348 AND the run prints a syntax line for `references-query.ps1` (the `$scripts` census
      entry), so a new script cannot silently miss its syntax pin while the total holds at 348.
      Edge: the mutation deletes the refusal ARM only (not the cap, not the mode dispatch) -- a
      mutation that reddens for an unrelated reason is not a control.

- [ ] F-7 (AC5) The skill is loadable AND its script is runnable, for every role told to use it.
      Read pin P12. Expected: 22 of 22 allow cells -- `permission.skill` for `references-query`
      and `permission.shell` for `powershell -File .opencode/scripts/references-query.ps1 -Id
      G-520`, for each of the 11 identities (auditor, curator, developer, machinist, orchestrator,
      product-owner, qa-expert, software-architect, tester, toolsmith, ui-ux-expert). Deny control
      (a): a scratch config copy with one member's two allows removed resolves deny for both --
      this proves the `skill:*` and `shell:*` wildcards are load-bearing. Deny control (b): an
      agent name absent from the config resolves deny for both. Edge: the 11 identities are the
      COMPLETE `agents` set, so the deny half has no natural member and must be provisioned by the
      scratch copy -- an unprovisioned deny leg is a vacuous PASS (G-524). The exact granted
      spelling is what is asserted; `powershell -NoProfile -File ...` is a different spelling and
      is uncovered unless ST-3 grants it.

- [ ] F-8 (AC2) All 11 identities and the two doc surfaces name the query route.
      `git diff` the spec PR for `.opencode/agents`, `docs/agentic-pipeline/common-rules.md` and
      `.opencode/skills/frontend-design/SKILL.md`, then `read` each file's final state at the
      quoted line. Expected: 13 of 13 carry the route -- each of the 11 identity files holds a
      `## References` line naming the `references-query` skill (7 rewritten from a bare bullet,
      4 added: software-architect, developer, qa-expert, product-owner); `common-rules.md:60`
      instructs the query route instead of the whole-file read, with its `:77` path-list bullet
      updated; `frontend-design/SKILL.md:240` names the route. Zero of the 11 identity files still
      carries a bare `- references.md` read bullet. Edge: the Curator's two lines keep their
      ownership clause AND gain the route (a line with only one half fails); `ui-ux-expert.md:121`
      and the 11 playbook `## References` bullets belong to #3364 and must be byte-identical here.

- [ ] F-9 (AC2 control) The write-ledger citations are untouched.
      `git diff --name-only` between the baseline commit and the spec PR head, then check the
      control set: `retro-analysis/SKILL.md`, `pipeline-state/SKILL.md`, `state-machine.md`,
      `pipeline.md`, `templates/Pipeline-improvement-comment-template.md`, `doc-sync/SKILL.md`,
      `playbooks/references.md`, `README.md`, `principles.md`, `permissions.md`,
      `pipeline-rationale.md`, `agent-skill-guide.md`. Expected: none appears, so each is
      byte-identical. Edge: a rewrite of `pipeline-state/SKILL.md:70` (a WRITE target) would break
      the Curator's write path and must show up here; `references.md` must never appear
      (Curator-owned records).

- [ ] F-10 (ST-0) The measurement is a byte delta plus a record count, never a token claim.
      Compare the developer's BEFORE reading at `5b42451` (store 2,262,399 bytes and 560 records;
      playbooks orchestrator 170,832, tester 128,899, qa-expert 126,737, software-architect
      107,818, developer 74,675, auditor 43,269) against the AFTER reading on the spec PR head:
      pin P2's printed store byte and record figures plus `git diff --name-only` over the same
      seven paths. Expected: all seven paths are ABSENT from the diff, so every delta is exactly
      0 bytes and the record count stays 560 (this issue edits none of them; the playbook trim is
      #3364). Any token figure is recorded as UNMEASURED. Edge: a reported non-zero delta on these
      files means the wrong tree was measured; a printed token number with no telemetry reading is
      a fabricated baseline (G-511).
