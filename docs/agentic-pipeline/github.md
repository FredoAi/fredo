# GitHub Conventions

GitHub is the communication backbone and the log ([principles.md](principles.md#5-github-is-the-communication-backbone-and-the-log)). This file defines the mechanics: issue types, labels, branch naming, PR checklist, comment prefixes, and the single-writer rule.

> **Single-writer rule (principle 2 point 8):** the **state machine** owns all pipeline GitHub writes — creating issues, writing pipeline comments, creating branches/worktrees, merging PRs, closing issues, and toggling the `blocked` modifier label. It applies **no** phase label (phase is recorded in the issue's event log, not on a label). Agents draft content and request an action through the state machine ([state-machine.md](state-machine.md#the-action-request-api)); they never call `gh`/`git` to write. They read GitHub directly.

---

## Issue Model

Each feature/epic produces **one feature (backlog) issue — the single source of truth**. There is **no separate Implementation Plan issue** and no sub-issues or tester issue: the plan is posted as a `## Triage Plan` timeline comment **on the feature issue**, and the tester posts its `## Tests Runs` verdict on the feature issue. Issue templates live in [artifacts.md](artifacts.md) and `templates/PO-issue-template.md`; the state machine validates every body a `create-issue` presents against the PO template (the backlog-phase bodies — all three native Issue Types `Feature`, `Bug` and `Task`, incl. the bug-variant body) — other bodies are drafted to their templates without machine re-validation.

| Issue type | Created by (drafted by) | References | Labels |
|------------|-----------|------------|--------|
| Backlog Issue | State machine (Product Owner drafts) | — | classification only — one `area:*` label (required), any `feature:*` label(s), and (with a revision) one `revision:*`; phase is recorded in `.opencode/state/issues/<N>.jsonl`, never on a label |

The **feature** (backlog issue) is the **single source of truth** — it carries all `Status` comments, the `## Triage Plan` plan comment, and the tester's `## Tests Runs` verdict. Its pipeline **phase** lives in the recorded event log (the last `phase.started` event), **not** on a label; the only pipeline label is the `blocked` modifier.

> **Closed `temp:` issues are test-harness artifacts, not pipeline issues.** The validation harness `.opencode/scripts/test-scripts.ps1` creates scratch issues titled `temp: <test>` to exercise the state machine (transitions, comment gates, close/cancel, etc.), then closes them in each run's `finally` block. They accumulate with test runs and are closed + harmless. The pipeline itself never creates `temp:` issues. **The public-repo hardening NEVER locks a `temp:` issue** (they must stay commentable + closable during a test run) — both `hardening-lock-open-issues` and the `create-issue` lock-on-create side-effect skip any title starting with `temp:`.

---

## Pipeline issue comment protection (public-repo hardening)

`FredoAi/fredo` is now **PUBLIC**, so untrusted third-party issue comments are a prompt-injection / context-poisoning risk for the agentic pipeline, which reads issue comments as trusted context. The mitigation is **machine side-effects** (principle 9: mechanics are machine actions, never an agent playbook step) — three controls, all issued through the state machine's `run_gh` seam (`gh api`), never by an agent calling `gh`:

| Control | Type | Mechanism | Re-apply |
|---------|------|-----------|----------|
| **Per-conversation lock** | durable | `PUT /repos/{owner}/{repo}/issues/{n}/lock` with `lock_reason: off-topic` — a locked issue is commentable only by users with write access | permanent (until unlocked); the one-shot `hardening-lock-open-issues` locks every currently-OPEN pipeline issue; `create-issue` locks a new issue at birth |
| **Repo interaction limit** | **temporal** | `PUT /repos/{owner}/{repo}/interaction-limits` with `{ limit: "collaborators_only", expiry: "six_months" }` — a repo-wide belt-and-suspenders | **GitHub `expiry` enum max is `six_months`; must be re-applied** after the window lapses. The durable guard is the per-conversation lock-on-create — never mistake this for a permanent control (the literal `6_months` is rejected with HTTP 422) |
| **Trusted-author comment filter** | durable (code) | the state machine reads comment `authorAssociation` and excludes non-write-role comments from every context/verdict read path; each exclusion emits a `guard.fired` metric event + a surfaced note (never silent) | permanent (in the machine tree, `.opencode/scripts/pipeline/**`) |

**Lock reason:** `active_lock_reason` is one of GitHub's four enum values — the triage-chosen value is **`off-topic`** (least-misleading for "public commentary on a maintainer-controlled pipeline thread"; `too heated`/`spam` imply conflict/abuse, `resolved` misrepresents an in-flight issue). It is **informational metadata only** — it does not change who may comment; the lock itself does. GitHub's enum set uses a HYPHEN: `off-topic | too heated | resolved | spam` (the underscore variant `off_topic` is rejected with HTTP 422).

**Trusted (write-capable) comment-author roles** the filter allows: `OWNER`, `MEMBER`, `COLLABORATOR`, PLUS the pipeline's own posting principal `BOT`/`MANNEQUIN` — the state machine posts `Status`/`Triage Plan`/`Tests Runs` as a bot/mannequin, so excluding those would break verdict parsing and AC3. **Flagged (untrusted)** roles (excluded from every read): `NONE`, `CONTRIBUTOR`, `FIRST_TIME_CONTRIBUTOR`, `FIRST_TIMER`. Bots/dependabot that are NOT the pipeline's own principal are external and flagged.

**Non-goals of the hardening:** does NOT disable GitHub Issues; does NOT redact/delete any comment body; does NOT close/cancel/unlabel an issue; does NOT use `contributors_only`/`existing_users` (both admit non-collaborators). The interaction limit is repo-wide and affects ALL issues (a collaborator on a non-pipeline issue is unaffected — only non-collaborators are stopped).

---

## Labels

**Labels are NOT phase state.** An issue's pipeline **phase** is resolved from its recorded event log `.opencode/state/issues/<N>.jsonl` — `recorded_phase(issue)` = the last `phase.started` event; `current_phase(issue) = recorded_phase(issue).unwrap_or(Phase::Backlog)`. The machine reads no label for phase and **applies no phase label** on create, transition, `audit-record` or close (AC1/AC5, R-1/R-5). The only pipeline label is the **`blocked` modifier** (`block` sets it, `unblock` clears it) — a condition on any active phase, not a step in the flow.

| Label | Meaning | Toggled by |
|-------|---------|------------|
| `blocked` | Work is stalled on a dependency (a modifier on any active phase — never a phase label) | `block` / `unblock` (Orchestrator, Developer, Tester) |

### Classification labels (applied by `create-issue`)

Beyond the `blocked` modifier, a machine-created issue carries its **classification**: the labels answer *where it belongs, whether it fixes or extends prior work*, and are applied by `create-issue`. They are descriptors, **not** phase state and **not** flow labels.

| Family | Flag | Cardinality on one create |
|--------|------|---------------------------|
| `area:<slug>` | `--area <slug>` (required) | exactly one |
| `feature:<slug>` | `--feature-label <slug>` (repeatable, optional) | `0..n` |
| `revision:fix` / `revision:enhancement` | `--revises <N> --intent fix\|enhancement` | at most one — neither `revision:*` label is applied with no `--revises` |

The `--area` and `--feature-label` values are **bare slugs** (`--area pipeline`); the machine renders the label (`area:pipeline`). The vocabulary lives in exactly ONE place — `.opencode/pipeline.json`'s top-level `labels` object (`areas[]`, `features[]`, `revision_intent`) — and an unseeded slug is **refused naming the allowed set** — never silently skipped and never auto-created.

**Issue TYPE is native, never a label.** The issue's type is the **native GitHub Issue Type**, set from `--issue-type <Feature|Bug|Task>` — the only accepted values (the retired `backlog` and `impl-plan` values are refused naming the allowed set). There is no `type:*` label family, and **no `type:*` label is ever applied**.

**The retired labels are listed for removal (human prerequisite, H-6).** Phase labels `backlog`, `planning`, `ready-for-dev`, `testing`, `audit`, `post-audit`, `cleanup`, `done`; legacy sub-issue workflow labels `capsule`, `ready-for-review`, `ready-for-test`, `in-progress-dev`, `spec:ready-for-e2e`, `pr:approved`; and a stale `triage` if present. **`blocked` is KEPT.** Delete them from the repo label set **only AFTER the label-free machine change is merged to `main`** — the machine then reads phase from the event log, so label removal cannot reset any issue to `Backlog`.

**Phase transitions** are executed by the state machine via the `transition` action — never by an agent calling `gh issue edit` directly. The machine appends the phase events (the `phase.started` event is the phase anchor) and rejects transitions that skip phases or whose guards aren't met; it writes **no** label.

### Phase → Project Status (the 1:1 map)

Every phase maps **1:1** onto a GitHub Project Status option of the same name — no two phases share an option. `pipeline.json → project.status_by_phase`:

| Phase key | Status option name |
|-----------|--------------------|
| `backlog` | `Backlog` |
| `planning` | `Planning` |
| `implementation` | `Implementation` |
| `testing` | `Testing` |
| `audit` | `Audit` |
| `post-audit` | `Post-audit` |
| `cleanup` | `Cleanup` |
| `done` | `Done` |
| `canceled` | `Canceled` |

The sync **resolves the option id by exact option NAME** at sync time (asserting the configured `status_field_id`), so no option-id handoff is needed. **Self-healing provisioning — a missing Status option is created, not just a failed sync.** When the mapped Status option NAME is absent from the configured Project v2 `Status` field, the sync issues ONE `updateProjectV2Field(input:{fieldId, singleSelectOptions:[…]})` mutation that **echoes every existing option with its `id`** (`name`/`description`/`color` verbatim) and appends only the missing pipeline Status options — the `project.status_by_phase` NAMEs absent from the field, in canonical phase order, each with `description:""`, `color:GRAY` and no `id` — then **re-reads** the `Status` field, re-resolves the mapped option id by exact NAME, and sets the item's `Status` to it in the same run. The `singleSelectOptions` list is a GraphQL **document literal** (`$f` still passed with `-f`) because `gh` cannot send a JSON array; **no existing option is ever dropped, renamed, reordered or stripped of its `id`**, so existing item Status values survive. **Idempotent on a converged field:** provisioning runs ONLY when at least one pipeline option NAME is missing, so a converged field issues NO `updateProjectV2Field` mutation and repeated syncs never duplicate an option. A successful provisioning is **recorded AND surfaced**: the machine appends a non-failure `project.status_provisioned` event (actor `pipeline-state`, outcome `success`, attributes `site: sync-project-status`, `phase`, `status`, `provisioned` — the comma-separated provisioned NAMEs in append order) **and prints** `PROJECT STATUS PROVISIONED: #<N> <phase> -> <Status>: <names>` on stdout. The provisioning failure arms stay loud and phase-safe: a failed provisioning mutation (reason naming `Status option provisioning failed`) or a re-read that still lacks the mapped option NAME (reason `option '<name>' not found in the Status field options after provisioning`) takes the SAME wrapper path — a `state_machine.failure` event plus `PROJECT STATUS SYNC FAILED: #<N> <phase> -> <Status>: <reason>` — with NO `project.status_provisioned` event, NO item update, and the recorded phase unchanged. The other failure modes (field-id assertion, item resolution, a transport read) are unchanged and never issue a provisioning mutation. **Project `Priority` (`P0`–`P3`) is NOT provisionable:** it is a field derived from issues, and GitHub refuses `updateProjectV2Field` on it (`UNPROCESSABLE: Only custom fields can be updated. Fields derived from issues or pull requests must be updated through their respective APIs.`) — a **human prerequisite**, never attempted by the machine. The retired legacy options `Coding`, `Reviewing`, `E2E` are deleted (human prerequisite H-1). The machine syncs Status on every phase-change path (`create-issue`, `transition`, `audit-record`, both `close-issue` done legs, and `canceled`); a sync failure is recorded (`state_machine.failure`) **and** printed (`PROJECT STATUS SYNC FAILED: #<N> <phase> -> <Status>: <reason>`) and never changes the phase. At `done` both close legs set Status `Done` and the machine **closes the issue** (`gh issue close <N> --reason completed`); `canceled` sets Status `Canceled` and closes with `--reason "not planned"`. No auto-archive is applied, so closed Done work stays in the Done view.

### Project field taxonomy (Priority, Size, Estimate — the board's other three fields)

Beside Status, the board carries three **derived** fields so it answers *"how urgent, how big?"*
without opening the issue. Each is resolved by **exact field NAME at write time** — no field id and
no option id is ever stored:

| Field | Kind | Value | Written by |
|-------|------|-------|------------|
| `Priority` | single-select | the issue's RECORDED `P0`/`P1`/`P2`/`P3` | `create-issue` (AFTER the Status sync, which mints the item) |
| `Size` | single-select | the band NAME for the plan's story-point total: `XS` (≤2), `S` (≤5), `M` (≤8), `L` (≤13), `XL` otherwise | the `planning → implementation` transition (plan assembly) |
| `Estimate` | number | that same story-point total | the `planning → implementation` transition (plan assembly) |

An **absent** value leaves its field EMPTY — the machine never invents one: an unrecorded Priority
prints `PRIORITY NOT RECORDED: #<N> — no P0–P3 value in the body`, and a plan with no canonical
effort line leaves `Size`/`Estimate` unset — neither issues any field write. A failed write is a
one-way, non-fatal mirror: it is recorded (`state_machine.failure`, `site=project-fields`) and
printed (`PROJECT FIELDS SYNC FAILED: #<N> <field> -> <value>: <reason>`) and never aborts the
action or changes the phase.

### Human-applied GitHub UI prerequisites (H-1..H-8)

These are the human half — applied in the GitHub UI, never an automated pipeline step:

- **H-1** Project `FredoAi/projects/1` ("Fredo") Status single-select field: add options `Implementation`, `Testing`, `Audit`, `Post-audit`, `Cleanup`; keep `Backlog`, `Planning`, `Done`, `Canceled`; delete the legacy options `Coding`, `Reviewing`, `E2E`. Option ids need no handoff — the machine resolves each option id by exact NAME.
- **H-2** Project auto-add workflow: add every new issue in `FredoAi/fredo` to the project.
- **H-3** Views: `Active` (`is:open`, group by Status); `Backlog` (Status `Backlog`, sorted by Created); `Done` (Status `Done`, completed work visible).
- **H-4** Auto-archive: turn the project's auto-archive for `Done` items OFF so closed Done work stays visible (the machine adds no archive path).
- **H-5** One-time manual archive of the historical Done items.
- **H-6** Delete the retired labels (the removal list above); keep `blocked`; sequence AFTER the label-free machine change is merged to `main`.
- **H-7** (optional, recorded) If the project has a built-in workflow that archives items on close, disable it (same as H-4).
- **H-8** Project-field taxonomy: `FredoAi/projects/1` ("Fredo") carries the fields the machine mirrors — a `Priority` single-select with options `P0`, `P1`, `P2`, `P3`; a `Size` single-select with options `XS`, `S`, `M`, `L`, `XL`; and an `Estimate` number field. While any is unmet the corresponding write **fails loudly by NAME** — recorded (`state_machine.failure`, `site=project-fields`) and printed (`PROJECT FIELDS SYNC FAILED: #<N> <field> -> <value>: <reason>`) — and **neither the issue nor the plan is affected** (the create/plan action still succeeds). Option ids need no handoff — the machine resolves each option id by exact NAME at write time.

---

## Branch Naming

- `spec/<spec-issue>` — the **spec integration branch**, one per spec. Auto-created by the state machine when the feature enters `implementation`. All developer work, testing, and evidence accumulates here. It is **never deleted** (it carries the visual evidence trail), so `prune` leaves `spec/*` alone.
- There are **no per-developer branches.** The developer works in a **worktree detached at the tip of `spec/<N>`** (`create-worktree` adds `--detach`) and pushes with `git push origin HEAD:spec/<N>`. Detached worktrees allow many developers in parallel (git forbids two *attached* worktrees on one branch, but allows unlimited detached ones).
- The base branch (`main`) stays stable; the spec integration branch is the working base for a spec's whole lifecycle.
- **Worktrees are created by the state machine** via the `create-worktree` action once the feature's **recorded phase** is `Implementation` (read from the event log, never a label); the base is the feature's own `spec/<N>` branch. The `Testing` recorded phase is also accepted (G-164) so a scoped CI fix can land on the open spec branch while the feature is in `testing`. `remove-worktree` cleans up; `prune` removes orphaned worktrees.

**Keep the spec branch synced with `main`'s pipeline config.** Agents' sandbox/tool permissions are read from the `opencode.json` in the working tree they are launched from. When a spec branch forks before pipeline-config changes land on `main` (agent permission allowlists, script paths, skill wiring, docs), agents launched from that stale branch run with the **old** permissions — silent failures (blocked `powershell -File` scripts, missing tool patterns). Before dispatching any agent to a spec branch (especially the **tester**), sync the spec branch with `main`: `git fetch origin main && git merge origin/main` (or rebase) and push. The spec PR then carries the current pipeline config alongside the feature's product code. Developers must also `git fetch origin spec/<N>` + reset their worktree to the new tip before starting.

**PRs:** the **spec PR** (`spec/<N>` → `main`) is the product PR — auto-created by the state machine when the feature enters `testing`, and auto-merged when the tester passes and the feature moves to `audit`. **Exception — the NO-PR round:** on a post-merge restart into `testing` the previous round's spec PR was squash-merged and its head branch deleted, so there is no head to open a PR from and nothing left to merge; the machine recreates `spec/<N>` from the trunk tip, opens no PR, and records a `spec-branch.recreated` event (`pr: none`). The Orchestrator must re-serve the root at the recreated tip before the tester runs, because the tree is identical but the commit is new. The other PR is the post-audit **SPEC MAINT PR** (`maint/<N>` — the pipeline's own edits + the product docs, merged by the machine through the reviewed no-force route (`gh pr merge --squash`, no `--admin`; the covering required leg must have RUN and SUCCEEDED); see the single-writer exception below). Both are deterministic side-effects of the `transition`/`maint-pr` actions — no hand-run PR commands.

---

## The trunk rule (a tracked-tree change to `main` goes through a PR)

**Any tracked-tree change to `main` — `opencode.json` included — goes through a pull request, never a direct push.** A direct push silently skips `validate`, and the three facts that make that true are verifiable: **(i)** the `Main` ruleset's required status context name is **`validate`** (`.github/workflows/validate.yml:1-3`, job at `:595`); **(ii)** `.github/workflows/validate.yml` has **no `push:` trigger** — it fires on `pull_request` alone (`:5-6`), which is *why* the required check is silent on a direct push; **(iii)** the ruleset's **`bypass_actors` is unconditional** (`bypass_mode: "always"`), and that bypass belongs to the **operator's own credential** — the account every pipeline agent acts under. That is why the **RULE, not the ruleset, is the enforcement**: the ruleset cannot refuse the credential the pipeline runs as. **This is advisory for agents acting under the operator credential.** It does **not** change `ENGINEERING_RULES.md`'s human-owned status for `opencode.json` — a human-owned file stays human-owned whether or not a PR would be required. **Occurrence:** `b7804c6`, settled **forward-only** (never reverted).

---

## Spec PR Checklist

The **spec PR** (`spec/<N>` → `main`) is auto-created by the state machine when the feature transitions to testing — except on a post-merge restart into `testing`, where the machine recreates the branch and opens NO PR (the previous round's PR already merged; see the NO-PR round note above). It must complete this checklist before merge; the Orchestrator verifies it.

```markdown
- [ ] References the feature issue (spec #<N>)
- [ ] CI green
- [ ] Developer pushed to `spec/<N>` (implementation gate: commits ahead of main)
- [ ] Tester verdict passed on the feature issue (`## Tests Runs`, PASS with live evidence per the plan's Verification policy)
- [ ] Docs updated (if the change affects documented surface)
- [ ] Scope: only files belonging to the spec
```

---

## Comment Conventions

Every pipeline comment is a **structured, authored, machine-posted** message. The `@`-handle on a comment is the machine's `gh` principal (the human's account), so **the author must live in the body**: every comment ends with its literal `*Authored by <Agent>*` footer (anti-spoofing — the flush gate refuses an unattributed draft). Comments are posted by the state machine; **agents never write to GitHub directly** — they draft the comment as a `.md` file in `.opencode/tmp/<issue>/` using the comment templates in [templates/](templates/), and the state machine reads that file and posts it. For the `comment` action the body file is **REQUIRED** (`--body-file`, 2026-11-24): the implicit conventional path is retired, so a call that does not name its body is refused rather than publishing whatever draft sits at the default path. The phase-owned actions (`audit-record`, `record-improvement`, `close-issue`, the transition flush) still accept their own `--body-file` with a conventional default.

### The header set — one structured comment per phase

| Phase | Author | Header | Template |
|-------|--------|--------|----------|
| planning | triage cluster (assembled by the machine) | `## Triage Plan` | `Triage-plan-comment-template.md` |
| implementation | **each** developer | `## Developer <ST-id> — verification` | per-developer comment (see [artifacts.md](artifacts.md#developer-verification-comment)) |
| implementation (roll-up) | machine (from the pool's drafts) | `## Development Summary` | `Development-summary-comment-template.md` |
| retry round | Software Architect | `## Fix Plan (round N)` | `Fix-plan-comment-template.md` |
| testing | tester | `## Tests Runs (round N)` | `Tests-runs-comment-template.md` |
| audit | **auditor** (one message at its turn) | `## Audit Verdict` | `Audit-verdict-comment-template.md` |
| post-audit | Curator (**one** comment) | `## Pipeline Improvement` | `Pipeline-improvement-comment-template.md` |
| done | orchestrator | `## Final Status` | `Final-status-comment-template.md` |

**The free-form `## Decision` header is dropped.** The audit verdict is the structured `## Audit Verdict` (verdict + per-AC re-derivation). There is no bare machine verdict with no author.

### Ad-hoc comments — the only agent-facing prefix

| Prefix | Purpose | Requested by | Template |
|--------|---------|--------------|----------|
| `Status` | The ONLY agent-facing prefix: blockers, escalations, and state changes — never routine progress (a push is visible via commits/CI) | Any pipeline agent | `Status-comment-template.md` |

**Removed prefixes** (PO decision, #2756 data — 1 Question + 1 Decision across a 2,826-comment spec):
- `Evidence` — the canonical verdict is the `## Tests Runs` timeline draft (machine round-stamped); screenshots are attached WITH the post (a relative-under-draft-dir markdown reference the machine posts through the ordinary `gh` CLI credential, `gh issue comment --attach`, so the reference is rewritten in place to a `user-attachments` URL). Caused the G-006/G-020/G-029 bug class.
- `Question` — genuine ambiguity IS a blocker until answered: use the `block` action (`--reason`, label + SLA); the orchestrator resolves and re-dispatches with the answer inlined in the brief. A parallel Q/A channel nobody reads (workers get answers via briefs, never by scanning threads).
- `Decision` (free-form) — REMOVED: the audit verdict is now the structured `## Audit Verdict` comment (posted by `audit-record`), and decisions reach the record via `audit-record --reason` or a PO amendment through `Status`. No bare `## Decision` comment is posted.

**Rules:**
- One topic per comment; blockers get the label too (`block` action posts the Status + sets it).
- Evidence lives in the `## Tests Runs` draft: links, screenshots, log excerpts — not "it worked."
- **Every comment — the structured phase comments AND the ad-hoc `Status` comments — ends with its literal `*Authored by <Agent Name>*` footer.** The machine posts through the human's `gh` auth, so the footer is the only in-body attribution.
- The state machine validates the prefix is `Status` before posting; anything else is refused with a pointer to the correct channel.

**Timeline comments (the issue narrative):** the transition / `audit-record` / `record-improvement` / `close-issue` auto-post the structured comments above from `.opencode/tmp/<issue>/` drafts (templates in [templates/](templates/)): `## Triage Plan` (triage→implementation), the per-developer `## Developer <ST-id> — verification` (posted by the `comment` action), `## Development Summary` (implementation→testing), `## Fix Plan (round N)` (rework re-entry — Architect-authored), `## Tests Runs` (testing — carries the verdict, read by the gate), `## Audit Verdict` (audit), `## Pipeline Improvement` (post-audit — Curator), `## Final Status` (done — closes the issue). **The issue BODY is the single PO Backlog** — no `## PO Backlog` comment is posted (it duplicated the body; PO feedback #2688).

**Retry rounds are machine-stamped on the timeline.** The state machine derives the current round from the event log (the count of `phase.started` entries for `testing`, advanced early by an implementation re-entry from `testing`/`audit` so a rework in flight — before the next testing entry — is already on the new round, never stuck at "round 1") and stamps it on retry-relevant comments — never the drafting agent:
- the restart `## Audit Verdict` comment reads `Verdict: **RESTART → <phase> (round N)**` and lists the missed ACs for round N;
- `## Development Summary`, `## Tests Runs`, and `## Fix Plan` post as `## <title> (round N)`.

`## Triage Plan` is posted once (round-1 only) and stays untagged; the full plan is never re-posted on retry — a compact `## Fix Plan (round N)` carries the deltas. **The Fix Plan is authored by the Software Architect** (draft `.opencode/tmp/<issue>/fix-plan.md` from the tester's FAIL verdict; footer `*Authored by Software Architect*`) — the Orchestrator dispatches the architect before re-entering implementation, and the machine round-stamps and posts it; when no authored draft exists the machine falls back to deriving a compact plan from the Triage Plan draft. The **round-aware verification guard** enforces the round: a retry round is only satisfied by evidence carrying the current round, so a stale round-1 PASS can never clear a round-2 audit (`latest_evidence_comment` parses `(round N)` from the `## Tests Runs` header; untagged evidence counts as round 1).

**The Product Owner's GitHub output is deterministic:** `create-issue` creates the issue whose BODY is the backlog (the single PO Backlog), and after #2734 the PO may post `Status` comments (PO amendments) — but never gate-critical artifacts (verdicts are `## Tests Runs`; decisions are machine-only). The `post-comments` action remains gated to reject `product-owner`.

**Triage deliberation usage:** during Phase 2, the detailed back-and-forth happens in the A2A working file `.opencode/tmp/<issue>/triage.md` (ephemeral, gitignored) — **not** in comments. Each planner writes its section draft under its own `## <Agent>` heading and appends agent-tagged points to `## Discussion`; the planners reply to each other's points there. **The triage deliverable IS the implementation plan (the A2A file)** — no convergence `Decision` comment is posted; the triage exit gate checks the file itself (all required sections + `## Convergence: agreed`). If an agent looks for a GitHub comment and finds none, it reads the `.md` files under `.opencode/tmp/<issue>/`. GitHub carries only:
- the final **Implementation Plan** — auto-assembled by the `triage → implementation` transition into the `## Triage Plan` timeline comment **on the feature issue** (single-issue model — no separate plan issue).

---

## GitHub Write Model (replaces a separate automation roadmap)

Because the state machine is the **single writer**, mechanical label/project bookkeeping is not a separate automation layer — it is the state machine's job, executed at write time. The Action Request API ([state-machine.md](state-machine.md#the-action-request-api)) covers:

| Capability | State machine action |
|-----------|----------------------|
| Auto-assemble the plan into the `## Triage Plan` feature-issue comment | `transition` side-effect (`triage → implementation`); `update-plan` (orchestrator-gated, idempotent per-section replacement of the `triage-plan.md` draft) remains for edge/repair only |
| Persist feature test suites to `main` | `tests-commit` (auto side-effect of `triage → implementation`; shared with the Tester) |
| Phase change + Project Status mirror (no phase label written) | `transition` (the `phase.started` event is the phase anchor; the board Status is mirrored 1:1 — `Backlog`, `Planning`, `Implementation`, `Testing`, `Audit`, `Post-audit`, `Cleanup`, `Done`; `Canceled` — with the option id resolved by exact NAME) |
| Auto A2A seed + spec branch + spec PR + merge | `transition` side-effects: `→ triage` seeds the A2A file; `triage → implementation` assembles the `## Triage Plan` comment + persists test suites (`tests-commit`) + creates `spec/<N>`; `→ testing` opens the spec PR — **or, on a post-merge restart, recreates `spec/<N>` from `origin/main` and opens NO PR** (the previous round's PR already merged; a `spec-branch.recreated` event records it); `testing → audit` merges it |
| Timeline comments (the issue narrative) | auto-posted from `.opencode/tmp/<issue>/*.md` drafts (`triage-plan.md` / `fix-plan.md` / `dev-summary.md` / `dev-verify-<ST-id>.md` / `tests-runs.md` / `audit-verdict.md` / `pipeline-improvement.md` / `final-status.md`) on every transition, `audit-record`, `record-improvement`, and `close-issue`; `post-comments` flushes pending drafts; a `## Tests Runs` draft is refused unless it carries a literal `Verdict:` line AND every image reference is an `https://` URL (bare filenames/local paths are unviewable evidence — refused, draft kept) |
| Project Status sync (the one-way board mirror) | every phase change mirrors the new phase onto the GitHub project Status field through the 1:1 map `project.status_by_phase` (`Backlog`, `Planning`, `Implementation`, `Testing`, `Audit`, `Post-audit`, `Cleanup`, `Done`; `canceled` → `Canceled`), resolving the option id by exact option NAME; when the mapped option NAME is absent the sync **provisions the missing pipeline Status options itself** with ONE `updateProjectV2Field` append that preserves every existing option and its `id`, then re-reads the field and resolves the mapped option by NAME (idempotent on a converged field: no mutation is issued and no option duplicated; a successful provisioning appends a non-failure `project.status_provisioned` event and prints `PROJECT STATUS PROVISIONED: #<N> <phase> -> <Status>: <names>`, while a provisioning failure (`Status option provisioning failed`) or a re-read that still lacks the option (`option '<name>' not found in the Status field options after provisioning`) keeps the recorded-and-printed `PROJECT STATUS SYNC FAILED:` arm and never changes the phase); the item is resolved by the issue's node id (no project-wide first-100 scan); `create-issue` adds the issue to the project; a finished `done` sets **Done** and the machine **closes the issue** (`gh issue close <N> --reason completed`), and `canceled` sets **Canceled**; the `Priority` field is a derived field — GitHub refuses `updateProjectV2Field` on it, so it is a human prerequisite and never provisioned — a sync failure is recorded (`state_machine.failure`) and printed (`PROJECT STATUS SYNC FAILED: #<N> <phase> -> <Status>: <reason>`), never silent, and never changes the phase |
| SLA escalation on `blocked` | surfaced via the `health` report's **overdue-blocker list** (issues blocked past the default 4h SLA) — not a `blockedDuration` metric |
| Worktree lifecycle | `create-worktree` / `remove-worktree` (developer); `prune` removes orphaned worktrees; `spec/*` branches are never pruned |
| Hardening: lock all OPEN pipeline issues | `hardening-lock-open-issues` (Machinist) — enumerate OPEN pipeline issues (**those carrying a recorded phase** — a `.opencode/state/issues/<N>.jsonl` record; the phase is read from the event log, not a label) and `PUT .../issues/<n>/lock` with `lock_reason: off-topic`; skips `temp:` harness issues; one-shot |
| Hardening: repo interaction limit | `interaction-limit` (Machinist) — `PUT .../interaction-limits` `{ limit: "collaborators_only", expiry: "six_months" }`; temporal |
| Hardening: lock-on-create | `create-issue` side-effect — a newly created non-`temp:` pipeline issue is locked immediately (best-effort) so it is comment-safe at birth |

**The one deliberate exception to single-writer — a role pushes to the spec integration branch.**

1. **Two roles push to the spec integration branch, and neither is the Orchestrator.** The `developer` commits in a detached worktree and pushes `git push origin HEAD:spec/<N>` (allowed in the developer permission set; `main`/`master` and `HEAD:main` denied); the `qa-expert` holds the same `HEAD:spec/<N>` verb — with `git add*`/`git commit*` — because it is the sole test author and must be able to LAND a code-hosted test the compiler sees (`permissions.md`, #3201 AC2). Rationale: `spec/<N>` is the round's shared *work product* — the worktree sits at its tip, pushing is how the plan's checklist work lands, and the test author's crate-test reaching the branch is part of that work product rather than a pipeline-state mutation (issues, labels, comments, merges, closes). Both are held to the same denials: no tree verb (`checkout`/`switch`/`reset`/`restore`/`merge`/`worktree`), no bare `git push`, no trunk, no force, and for QA no blanket stage (`git add -A/-a/--all/.`, `git commit -a`), no `--amend` and no `--no-verify` — the landing cycle runs from a root the machine already aligned. Everything *around* the push is still the state machine's: worktree creation/removal (`create-worktree`/`remove-worktree`) and cleanup (`prune`). The **spec PR** (`spec/<N>` → `main`) is created and merged automatically by `transition` (the post-audit **SPEC MAINT PR** is the other, opened by `maint-pr`).

2. **The post-audit gate merges through the machine, not a direct push.** The Orchestrator is the product-doc owner and, at the post-audit gate, opens **ONE consolidated SPEC MAINT PR** (`maint/<N>`) through the state machine's `maint-pr` action — carrying both the pipeline's own edits (playbooks/references, skills, state-machine/config) and the product docs (ARCHITECTURE.md, CLI_GUIDE.md, SETUP.md, SECURITY.md, FAQ.md). The machine merges it through the **reviewed no-force route** — the covering required legs must have RUN and SUCCEEDED (an absent/skipped covering leg refuses; `gh pr merge --squash`, no `--admin`) — and the feature cannot reach `done` unless it merged. The machine performs the branch push + merge, so the orchestrator's `git push origin main` is **denied** in its sandbox (G-395). Everything force-ish or indirect stays denied: `--all`, `--mirror`, `--delete`, `--force`/`--force-with-lease` to `main`, `HEAD`-based pushes, `-u`/`--set-upstream origin main`, any `upstream` push to `main`, and **any push to `master`** remain denied.

Agents never call `gh`/`git` to write GitHub state — the state machine does. Reads stay direct. **Exception:** the `developer` and the `qa-expert` push `HEAD:spec/<N>` only (QA's is the landing cycle for authored tests, with the tree verbs, blanket stage, `--amend` and `--no-verify` denied); the post-audit gate merges through the machine's `maint-pr` action (see above).
