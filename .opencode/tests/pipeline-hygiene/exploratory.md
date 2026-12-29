# Pipeline hygiene exploratory tests

Unscripted probes — add findings on the fly; confirmed findings promote to `functional.md` as `F-<n>` rows (keep the origin note). **This is a config-only / static-policy slice (G-089) — no product runtime, no `telemetry_spans`.** The probes below target GitHub's comment-authorization + lock behavior, the repo interaction-limit semantics, and the pipeline state machine's comment read/write path. Each probe is verified against the GitHub REST API / `gh` CLI / the offline harness, not the Fredo app.

- [ ] E-1 Probe: **re-application cadence of the temporary interaction limit.** The repo interaction limit has `expiry` max `six_months` (NFR-WINDOW-1). What is the observed/configured expiry? Does anything remind or re-apply it before it lapses? Simulate/probe the state after expiry — does the repo silently return to comment-open, and is that documented? (The durable guard should be the per-conversation lock-on-create, not this temporal control.)
- [ ] E-2 Probe: **lock-reason metadata semantics.** `active_lock_reason: "off-topic"` is informational only — it does not gate commentability (the lock itself does). Confirm by: reading the lock reason, then confirming that a maintainer/machine comment still lands (proves reason does not restrict the write-capable). Does the reason survive issue state changes (reopen/close)? Is the four-value enum (`off-topic`/`too heated`/`resolved`/`spam`) respected, and is a value outside the enum rejected?
- [ ] E-3 Probe: **REST vs GraphQL lock-state consistency.** Read lock state via `gh api repos/.../issues/<n>` (`locked`, `active_lock_reason`) AND via GraphQL `locked { lockedReason }`. Are they consistent (both `true` / `off-topic`)? Note any field-name/casing drift the verifier must account for.
- [ ] E-4 Probe: **non-pipeline bot/dependabot comments.** A bot that is NOT the state machine's own principal (e.g. dependabot, or any GitHub App) — is its comment flagged as external? Confirm the allowlist is role-based and does not blanket-trust every `BOT`/`MANNEQUIN`, but only the pipeline's own posting principal.
- [ ] E-5 Probe: **belt-and-suspenders gap.** If an issue is NOT locked (e.g. a `temp:` harness issue, or a pre-hardening open issue that slipped the lock pass) but the repo interaction limit is `collaborators_only`, is a non-collaborator comment actually blocked by the limit alone? Does the limit alone close the AC2 boundary for an unlocked issue, or is the per-issue lock necessary?
- [ ] E-6 Probe: **repo-wide interaction-limit blast radius.** `collaborators_only` is repo-wide — probe a NON-pipeline issue: can a collaborator still comment? Can a non-collaborator still OPEN a new issue (interaction limits restrict commenting/creating based on the limit value)? Record whether the limit over-restricts legitimate public contribution (e.g. a genuinely external bug report on a non-pipeline issue).
- [ ] E-7 Probe: **lock-on-create timing.** Does the newly created backlog issue become `locked:true` in the SAME `create-issue` action (no manual follow-up, config completeness — NFR/AC4), or is there a window between creation and lock where a comment could land? Probe the create flow with the offline mock (`FREDO_MOCK_GH=1`) and, if permitted, a scratch issue.
- [ ] E-8 Probe: **mock fidelity (harness vs real GitHub).** The offline mock must model `gh api` lock/interaction-limit and comment `authorAssociation` so `test-scripts.ps1` stays green. Probe that a `gh api` lock/interaction-limit call driven through `FREDO_MOCK_GH=1` behaves the same as the real one (same args, same response shape) — a divergence is a harness fidelity gap.
- [ ] E-9 Probe: **pre-lock vs post-lock external comment timestamps.** For flagged (external) comments, does the trusted-author filter key off `authorAssociation` alone, or also off a timestamp relative to the lock? Confirm that no pre-lock external comment can silently become trusted context (AC5 "never silently feeds agent context") merely because it predates the lock.
- [ ] E-10 Probe: **the state machine does not lose write access on a locked issue.** The machine's token runs as the write-access principal (the `pktron`/maintainer principal in `.github/CODEOWNERS:1`). Probe that a locked pipeline issue remains fully write-capable for the machine across a real post-lock comment, a verdict flush, and the `testing → audit` merge — no 403 and no token re-auth needed (NFR-CAPABILITY-1).
- [ ] E-11 Probe: **`author_association` for the feature issue's own timeline.** For #2797 itself (rather than a scratch issue), list comments and inspect `author_association` values — does the set include a non-write role that the pipeline must exclude, and does the round-aware verification guard's `latest_evidence_comment` correctly skip it?

---

# #3200 exploratory — probes for the ports refactor (ADDED by Spec #3200)

These are the questions the plan cannot answer from source alone. Each names what a *finding* would
look like, so a tester who hits one can promote it to a functional row rather than improvise.

- [ ] E-12 Probe: **the root cache initialised OUTSIDE a git work tree.** What does the machine do when
  the first `Workspace::root()` call happens with the cwd outside any repo (or with `git` absent)? The
  plan says `Err` is never cached, so every call should fail identically. Probe: run a per-issue action
  from a directory outside the repo with `git` on `PATH`, then again with `git` absent from `PATH`;
  capture the error text and the exit status of each. **A finding:** the second call in the same process
  behaves differently from the first (a cached `Err`), or the exit status is 0.
  **Promotes to:** a functional `R-3b` row with the exact error text.
- [ ] E-13 Probe: **is a PARTIAL migration detectable?** If some call sites were ported and some were
  not, does anything report it? `SM-2` targets "0 external call sites outside the adapters", so the
  honest probe is: temporarily count the remaining external call sites with the documented command and
  ask whether a **single** site left behind is visible in any receipt other than a hand-run grep.
  **A finding:** a partially-ported tree passes `test-scripts.ps1` green, `verify` OK and `-SelfTest`
  OK — meaning the only detector is the guard's own scan. If so, say so: it makes the guard's coverage
  the spec's single point of failure, which is worth recording even though it is not a defect.
- [ ] E-14 Probe: **can the mock still be REACHED after a behaviour change?** The AC4 pair asserts the
  mock exists as a trait implementation and that the harness exercises it. Probe the narrower failure:
  a mock adapter whose `impl` is present but whose **selection** never fires (e.g. the `OnceLock` is
  initialised before `FREDO_MOCK_GH` is read, or from a different env var). **A finding:** every
  mock-backed action silently takes the real path, so `test-scripts.ps1` either writes to the real
  repository or fails wholesale. This is the worst-case failure of the seam and deserves its own probe
  even though S-9 catches the common case.
- [ ] E-15 Probe: **what happens on a second, conflicting `mock_mode()` read?** The design's whole claim
  is that the boolean is read **once**. Probe whether a second read anywhere (including a survivor) can
  produce a different answer mid-process — e.g. is `FREDO_MOCK_GH` re-read by any surviving branch after
  `ports()` has memoised the selection? **A finding:** a survivor reads the env var at call time while
  the seam memoised an earlier value, so one process can be in two worlds. Note it as a design
  observation; it does not fail AC4 as written.
- [ ] E-16 Probe: **`git -C` versus the no-`-C` form under a worktree action.** AC3 scopes to the
  root-resolution spawn, and the identity probe legitimately spawns `git -C <path> rev-parse
  --show-toplevel`. Probe a worktree action on a **linked** worktree: do the two counts stay separate,
  and does the identity probe still resolve that worktree's own root (not the enclosing checkout — the
  #3197 hazard)? **A finding:** a classifier that counted the `-C` form as `root-resolution` would make
  a correct tree fail F-16 on every worktree action — and the shipped guard's classification control
  (`CLASSIFICATION CONTROL: bare -> root-resolution, -C <path> -> identity-probe (the split is REAL)`)
  is the reading that proves it does not.
- [ ] E-17 Probe: **the harness's raw-source reads after a rename.** The harness parses
  `pipeline-state.rs` as **text** at several sites, one of which landed during this spec's own planning.
  Probe: rename a token the harness greps for (in a throwaway copy) and see whether the harness reports
  a **typed** failure or a silent skip. **A finding:** a raw-source pin that a rename silently passes
  (e.g. a `-match` that tolerates absence) is a vacuous pin and belongs in `regression.md` as a row with
  a mutation control.
- [ ] E-18 Probe: **`OnceLock` initialisation order against a failing port.** Ask what happens when the
  FIRST action's port call fails (e.g. the network-backed `GithubApi` in a sandbox with no `gh` auth)
  and a later call in the same process would have succeeded. Since `PORTS` caches the **selection** and
  not a per-call result, this should be harmless — but the probe is worth running because the plan
  explicitly chose a process-global `OnceLock` over threaded parameters, so any surprising interaction
  between selection memoisation and call failure is a design fact worth recording.

---

# #3355 exploratory — probes for the `edit-issue` title channel (ADDED by Spec #3355)

Each probe names what a *finding* would look like, so a tester who hits one promotes it to a
`functional.md` row (with the origin note) rather than improvising. Static policy: no product runtime,
no `telemetry_spans`.

- [ ] E-19 Probe: **a title that differs only by case or by internal whitespace.** The comparison is
  EXACT string equality, so `temp: Title` versus `temp: title` must be an EDIT, not a NO-OP. Probe the
  boundary the plan does not spell out: does the implementation normalize case, collapse runs of
  spaces, or trim? **A finding:** any normalization makes the plain-repeat NO-OP row (F-50) pass for
  the wrong reason, and it means two different titles can read as "unchanged" — a title could then
  never be corrected to one that differs only in case.
- [ ] E-20 Probe: **a title edit on an issue whose LABELS carry several (possibly retired) phase
  labels.** Re-cut by Spec #3590: the label-derived phase resolver was retired (ST-1) and
  `edit-issue` now reads `current_phase(issue)`, which is `recorded_phase(issue)` — the last
  `phase.started` in `.opencode/state/issues/<N>.jsonl` — so label order selects nothing. Probe an
  issue carrying BOTH `done` and `ready-for-dev` labels (labels the human has not yet stripped —
  H-6 is pending) with a recorded phase in between: does the title-only edit take the closed-issue
  exemption or the live-round lock from the RECORDED phase, and is that independent of the label
  array order in the JSON? **A finding:** the answer still depends on label order (or on a label at
  all) → a label read survived on the `edit-issue` path; promote to a row that names the recorded
  phase it should have read.
- [ ] E-21 Probe: **the `--title` value as a shell-quoting edge.** `run_gh` passes argv directly, so a
  title containing a quote, a backtick or a `$` is written literally. Probe through the harness with a
  title carrying one of each, and read it back. **A finding:** the stored title differs from the
  supplied one (shell interpolation somewhere in the path) — that is a real defect, because the PO
  would be correcting a title and shipping a mangled one.
- [ ] E-22 Probe: **the mock journal under a concurrent second invocation.** The journal is one line
  per invocation, appended. Probe two `edit-issue` calls in the same session against the same issue
  and confirm the journal has exactly two lines in order, each with its own channel flags.
  **A finding:** a single-line journal (truncated rather than appended) would make every "exactly ONE
  invocation" row pass on a two-invocation defect — the one defect AC2 exists to catch.

---

# #3590 exploratory — probes for the recorded-phase state machine (ADDED by Spec #3590)

Each probe names what a *finding* would look like, so a tester who hits one can promote it to a
`functional.md` row with the origin note. Static policy: no product runtime, no `telemetry_spans`,
no live GitHub write. Ids continue from E-22.

- [ ] E-23 Probe: **can a hand-added phase label still grant the worktree / entry gate?** After
  the change, `create-worktree` and `entry_ok` gate on the recorded phase (`Implementation` /
  `Testing`), not on a label. Probe an issue recorded `backlog` that someone labels
  `ready-for-dev` (a label the human has not yet deleted): does `create-worktree` still refuse?
  **A finding:** the label still opens the gate → a label read survived on `domain/guards.rs`.
  **Promotes to:** a `functional.md` row naming the recorded phase the gate must read.
- [ ] E-24 Probe: **a `phase.started` event whose `phase` value `Phase::from_str` rejects.** A
  hand-edited or corrupt record line carrying `phase: "in-progress"` (not a `Phase` key) — does
  `recorded_phase` SKIP it and take the previous valid anchor, or return `backlog`? **A finding:**
  the resolver takes the corrupt value's nearest neighbour inconsistently, or silently returns
  `backlog` for an issue with a long valid history — worth promoting to a row naming the exact
  fallback rule (`Phase::from_str` accepts only the 8 keys).
- [ ] E-25 Probe: **two `phase.started` events appended in the same second.** Order is APPEND
  order, not timestamp order. Probe a record whose last two `phase.started` lines share a `ts`:
  does the resolver read the later-appended one (expected), or the timestamp-max one? **A finding:**
  a timestamp sort that can invert two same-second anchors. **Promotes to:** a row naming the
  append-order rule.
- [ ] E-26 Probe: **a Project Status option that exists only under its LEGACY name.** With H-1 not
  yet applied, the board still carries `Coding`/`Reviewing`/`E2E`. The machine resolves the option
  by exact NAME — probe `project-status-options.json` seeded with the legacy names only (`Coding`,
  `Reviewing`, `E2E`, `Backlog`, `Done`): the sync provisions the exact pipeline NAMEs
  (`Planning`, `Implementation`, `Testing`, `Audit`, `Post-audit`, `Cleanup`) through ONE
  `updateProjectV2Field` append that preserves every legacy option and its `id`, and sets the
  mapped NAME (`Planning`) — it never picks a legacy or neighbouring option or the first option of
  the field. **A finding:** a fallback that accepts the legacy name (or any single-select option)
  instead of provisioning the mapped NAME is the silent-substitution defect R-2.2 exists to stop.
- [ ] E-27 Probe: **`gh issue close` fails after the Status sync succeeded.** The done legs order
  Final Status → Status `Done` → `gh issue close --reason completed` → `close-issue` event. Probe
  the close call failing (mock fidelity: is there a lever to make the mock's `gh issue close`
  fail? if not, record the gap rather than improvise): is the failure surfaced and is the
  `close-issue` event withheld, or is a success event appended for a close that never happened?
  **A finding:** an appended success event for a failed close, or a silent swallow — promote to a
  row naming the failure literal.
