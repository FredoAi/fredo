# Agent Permissions & Tool Access

Every pipeline agent runs under a **deny-by-default sandbox** (`opencode.json` per-agent
`agents.<role>.permissions` ordered rule arrays): only the allowlisted actions/resources work;
everything else is **DENIED**. Each agent's array starts with a catch-all
`{ "action": "*", "resource": "*", "effect": "deny" }`, so an unlisted tool is denied rather
than left at V2's default `ask`. If you attempt something outside your allowlist the sandbox
blocks it and you stall. **Do not retry a denied command** - read this page (and your playbook),
use what you have, and report the gap to the orchestrator in your final report (see the required
`Issues & tool-access gaps` section below).

The `opencode.json` per-agent `permissions` arrays are the authoritative source; this page is the
readable summary. If you find a mismatch, report it - do not work around the sandbox.

## Shared baseline (all agents)

- **edit:** `.opencode/tmp/**` + `docs/agentic-pipeline/playbooks/references.md` (the
  agent-editable knowledge base).
- **shell:** deny-by-default. Everyone gets read-only `gh` (`gh issue view/list`, `gh pr view/list/checks`)
  + `rust-script .opencode/scripts/pipeline-state.rs*` (your state-machine reads).
  **Read-only `git` (`git log/status/diff/branch/show/fetch/remote`) exists ONLY for
  `developer`/`tester`/`orchestrator`** — the three triage planners (`software-architect`,
  `ui-ux-expert`, `qa-expert`) have **no read-only git verbs at all** (deny-by-default breaks
  tool-loops, see [Loop mitigation](#loop-mitigation)). A planner never needs them — it edits
  its A2A section and reads repo files. **`qa-expert` is the one exception, and only on the
  LANDING cycle**: it is the sole test author, so it holds `git add*`,
  `git commit*` and `git push origin HEAD:spec/<N>` **(the write side)** plus the
  **non-fast-forward recovery pair** `git fetch origin*`, `git rebase origin/spec/*` and
  `git rebase --abort` **(#3448 — the same cycle's repair step, argued below)** — and nothing
  else git-shaped (both inline exceptions are argued in the #3201 / #3448 notes below, with the
  harness pin that enforces them).
- **Command chaining is DENIED for everyone** - `&&`, `;`, `|` never work. Run one command
  per line. **The chain-deny family is ALWAYS re-emitted last (#3098 residual, FIXED).**
  `set-permission` used to append a rule at the END of `agents.<role>.permissions`, and V2
  evaluates last-match-wins — so an appended `shell` allow prefix (`git rm*`, `git clone*`,
  `git apply*`, `Test-Path*`, `git worktree add*`/`remove*`, `cargo*`) matched AFTER the
  chain denies and could re-allow a compound command (`cargo build && git push origin main`
  resolved to ALLOW). The action now moves the chain-deny family to the end of the array on
  every write, so no allow can ever win a chain, and it **heals** an array an earlier append
  already left exposed (a reorder-only write reports `CHAIN-DENY ORDER REPAIRED` instead of
  no-opping). The `test-scripts.ps1` harness pins all four properties: an append leaves a
  compound command denied, the family is last for EVERY agent, a synthetic pre-exposed
  array is repaired, and the repair is reachable from a **remove-absent** leg (that leg used
  to return `NO-OP` before the reorder ran, so the heal was unreachable exactly when a
  caller asked for a removal — see the `set-permission` row in `state-machine.md`). The
  chain rule is now belt-and-braces rather than advisory — one command per call remains
  the rule.
- **Denied for all:** `gh issue create/edit/close`, `gh pr create/edit/merge/close`,
  force-push, `git push` to `main`/`master`, and edits outside your edit allowlist.
  No agent ever calls `gh`/`git` to write (single-writer rule) - draft content and request
  the state-machine action instead.
- **Out-of-repo access is DENY-by-default (`external_directory`).** V2 now ALLOWS
  `external_directory` by default, so each agent's ordered rules must carry an explicit
  `{ "action": "external_directory", "resource": "*", "effect": "deny" }` and then re-allow
  ONLY the sanctioned paths (last-match-wins). The sanctioned out-of-repo paths are the
  **app-data directory** (`%APPDATA%\com.fredo.app`, or `%LOCALAPPDATA%` on non-roaming installs —
  it holds the embedded PostgreSQL cluster), the **installed-plugin path**
  (`~/.config/opencode/plugins/`), and — for `software-architect`, `developer`, and `tester` only —
  the **local Cargo registry source tree** (`~/.cargo/registry/src/**`) so an agent can read a
  pinned dependency's actual source during research/implementation; everything else must be
  denied. **An explicit deny for one path is not repo-scoping** (G-009 default-deny variant): the
  rule set must deny by default and re-allow only those documented paths. The Machinist owns this
  via `set-permission --tool external_directory`. `external_directory` is the lever that scopes
  reads to the repo; in V2 a `read` rule is
  `{ "action": "read", "resource": "*", "effect": ... }`. **`external_directory` has no read/write
  split** — a path rule re-allows the whole path, not one verb — so the Cargo entry is a
  *path*-scoped re-allow (the registry source tree only), not a verb-scoped read-only exception.
  Keep it that narrow: never widen it to `~/.cargo/**`, and grant it to no role outside the three
  named here.

## Editing agent permissions (the Machinist owns this)

An agent that hits a missing allowlist verb (a denied deletion, a new prerequisite command)
does **not** route the change to the human. The **Machinist applies it itself**, through
the state machine's `set-permission` action:

```
rust-script .opencode/scripts/pipeline-state.rs --agent machinist --action set-permission \
  --role <agent> --tool <action> [--pattern "<resource>"] --decision allow|ask|deny|remove
```

- Scope is the **`agents.<role>.permissions` array only** — the action refuses anything else,
  refuses a role that does not exist, and refuses a V1-shaped config. It is text-surgical and
  order-preserving, because V2 evaluates permission rules **last-match-wins**; a new rule is
  appended (so an `allow` beats the preceding catch-all `deny`), and the document is re-validated
  before write.
- `--tool` is the V2 **action** name (`shell`, `edit`, `read`, `skill`, `subagent`,
  `external_directory`, an MCP action such as `chakra_ui_*`, ...). V1 aliases `bash` → `shell`,
  `task` → `subagent`, `write`/`patch` → `edit`, and `chakra-ui_*` → `chakra_ui_*` are accepted.
  `doom_loop` is refused — V2 has no such action.
- `--pattern` is the V2 **resource**. With it, the exact `(action, resource)` rule is set or
  removed; **without it, a set uses resource `*`** and `remove` deletes every rule for that
  action (the V1 "remove the whole category" behaviour).
- The rest of `opencode.json` (models, MCP servers, tool wiring, top-level settings) and
  `AGENTS.md` remain **human-owned**. A change there is proposed to the human, not applied.
- Runtime note: a **resource-pattern rule for a tool the session already has** is re-read in the
  running session — an appended `allow` unblocks a command on the very next attempt, an appended
  `deny` blocks on the very next attempt, and removing either takes effect on the next attempt after
  that, so **no `opencode` restart is required** for such a change to reach a live session. A rule
  that would **add a tool the session never had** is a different fault and was not measured here: the
  remedy for a genuinely absent tool is a **fresh session**, not a restart (`### G-001` records that
  observed case — a session reporting no `Edit`/`Write` tool at all). Either way, **probe once before
  concluding a grant is unavailable**: if the rule is right (the role, and the exact command string —
  the sandbox matches the typed STRING and never a file) and the command is still refused, the fault
  is **scope or spelling**; if a **tool** is still absent, it is a fresh session. Record the probe's
  reading in the `Status` note when you apply one. **Verification route:** the two recorded probes on
  #3356 (an appended `deny` refused the very next attempt in the same session and an appended `allow`
  admitted it, each reversed by its removal, with `opencode.json` byte-identical throughout, two
  cycles each, each with a sibling-allowed control); the plugin pin `@opencode-ai/plugin@1.18.8`
  (`.opencode/package.json:3`) — **the runtime version itself could not be read by the probing role**,
  because `opencode --version` is not in the Machinist's allowlist, and that limitation is stated
  rather than smoothed over; and the vendor docs at `https://opencode.ai/docs/config/` and
  `https://opencode.ai/docs/permissions/`, neither of which documents a reload path. The measurement
  covers **rule evaluation for a tool the running session already has**, and says nothing about
  whether a newly spawned session inherits a mid-write file differently, nor about tool exposure.

## Loop mitigation (deny-by-default + pipeline guards)

Subagents (especially `deepseek-v4-flash` planners) can fall into **tool-call loops**: emitting the
same tool call (or close variants) repeatedly instead of integrating the result and acting — the
#2694 triage spun 177 state-machine context reads and minutes of repeated `git log` with no plan
written. These layers stop a loop; keep them enabled:

1. **Runtime loop detection (verify on V2).** V2 has no `doom_loop` permission action, so the V1
   `doom_loop: allow` knob no longer exists. If the V2 runtime still injects its recovery prompt
   when a tool call repeats with identical input, follow it: **STOP repeating the tool call** and
   switch to a text summary + a different action (see common-rules). If V2 does not, layers 2–4 are
   the whole guard — add a plugin-side repeat detector if this regresses.
2. **Deny-by-default breaks the attractor.** An ALLOWED command returns identical output every run,
   giving a looping model nothing novel — the loop can run forever. A DENIED command returns an
   error (a novel signal), which breaks the repetition and forces a tactic change. That is why the
   triage planners hold no READ-ONLY git verbs, and why you must **never retry a denied command**:
   the denial is the signal to change approach, not to retry (common-rules: *Know and respect your
   sandbox*). *`qa-expert` is the one carving-out and it is deliberate:* the sole test author holds
   the three WRITE-side verbs of the landing cycle (`git add*`, `git commit*`,
   `git push origin HEAD:spec/<N>`) **plus its repair pair** (`git fetch origin*`,
   `git rebase origin/spec/*`, `git rebase --abort`, #3448) **plus execution of the committed test
   tree it authors** (`powershell -File .opencode/tests/*`, #3448 second half) and nothing else
   shell-shaped beyond its `gh` reads, so there is no `git log`/`git diff` probe loop for its
   deny-by-default to attract. The recovery pair is one-shot by nature — it is run in response to a
   REJECTED push, whose stderr is itself the novel signal — so it adds no repeat surface. The
   execution grant is bounded the same way: a fixture's `-SelfTest` is deterministic, so a repeated
   identical run is the same attractor shape as a read verb — never re-run a failing self-test
   without changing something, and never retry a denied command.
3. **`steps` cap (recommended config).** V2 supports an agent `steps` cap: it forces a text
   summary after N agentic iterations, bounding a loop that runtime detection misses (e.g. variant
   probes with different inputs). Set it on the triage planners in `opencode.json`. Sampling
   options such as `temperature` belong on a model variant, not the agent entry, in V2.
4. **Pipeline-level guards (state machine).** The `context` action refuses a streak of ≥ 8
   consecutive context reads with no intervening action; the `comment` action refuses the A2A
   triage file as a body. Documented in `state-machine.md`.


## Per-agent

| Agent | edit | extra shell (beyond baseline) | gotchas / what is DENIED |
|-------|------|-----------------------------|--------------------------|
| `product-owner` | tmp + refs | (baseline only) | GitHub output: `create-issue` (the ONLY agent admitted - every other role is refused by name) + `Status` comments (PO amendments, #2734); never gate artifacts. |
| `software-architect` | tmp + refs | **`websearch` allow** + **`check-source-trust.ps1`** (both spellings) + the `source-trust-lint` **skill** allow (#3542 — the spike search set and the citation linter; this role authors and reviews technical research artefacts, see "The spike search and citation-lint grants (#3542)" below). Baseline shell is otherwise unchanged — the `telemetry-query` **skill** is held (`opencode.json:71`), but its `telemetry-query.ps1` wrapper is **NOT granted**: the shell allow exists for `developer` (`opencode.json:304`) and `tester` (`:391`) only. The skill/script split is the recorded gap `M-TELEMETRY-PAIR` (`references.md:271`, restated `:864`); closing it (grant the wrapper, or drop the skill) is the Machinist's decision and is **not** made by this page. The `telemetry-query.ps1` deny is **`cannot run`** (this role holds no `run-exitcode.ps1` wrapper; `opencode.json:54-98` has no `run-exitcode` rule). | Research/planning only - no code edits, no gh/git writes. `external_directory` denies opencode's runtime dir and re-allows `~/.cargo/registry/src/**` (pinned dependency sources, path-scoped) - no other path is granted. Every per-script deny beyond its direct grants (e.g. `check-plan-drivability.ps1`, `test-scripts.ps1`) is **`cannot run`**: no direct grant and no `run-exitcode.ps1` wrapper. |
| `ui-ux-expert` | tmp + refs | **`websearch` allow** + **`check-source-trust.ps1`** (both spellings) + the `source-trust-lint` **skill** allow (#3542 — the spike search set and the citation linter; this role authors and reviews UX research artefacts, see "The spike search and citation-lint grants (#3542)" below). Baseline shell is otherwise unchanged. | Design assets only - no code edits. No `run-exitcode.ps1` wrapper: every per-script deny (`check-plan-drivability.ps1`, `test-scripts.ps1`, `telemetry-query.ps1` — `opencode.json:99-144` grants none of them) is **`cannot run`**. |
| `qa-expert` | tmp + refs + `.opencode/tests/**` + **`apps/tauri/src-tauri/crates/*/tests/**`** (the crate test tree, #3201) | **No telemetry grant** — neither the `telemetry-query` **skill** nor its `telemetry-query.ps1` wrapper is held (`opencode.json:145-202`; the wrapper is shell-granted to `developer`/`tester` only, `:304`/`:391`); the skill/script split is the recorded gap `M-TELEMETRY-PAIR` (`references.md:271`, restated `:864`), decision owed to the Machinist — the `telemetry-query.ps1` deny is **`cannot run`** (this role holds no `run-exitcode.ps1` wrapper). **`git add*`**, **`git commit*`**, **`git push origin HEAD:spec/<N>`** (the LANDING cycle, #3201 AC2 second half) + **`git fetch origin*`**, **`git rebase origin/spec/*`**, **`git rebase --abort`** (that cycle's non-fast-forward REPAIR, #3448) + **`powershell -File .opencode/tests/*`** (EXECUTION of the committed test tree it authors, #3448 second half), with a **`*..*` deny** after it so the tree prefix cannot traverse out | **Sole test author** — writes the durable document suites under `.opencode/tests/` **and** the code-hosted pins a compiler must see, **and lands them on `spec/<N>`**, **and can recover a rejected landing** (fetch the moved tip → rebase onto `origin/spec/<N>` → abandon a conflicted replay), **and can run the fixtures/suites it commits** (their hermetic `-SelfTest`, which is the author's own pre-handoff verification). Holds the crate `tests/` tree ONLY: the crate's `src/`/`Cargo.toml` stay denied (see the #3201 note below). **No tree verb**: `git checkout/switch/reset/restore/merge/worktree` and a bare `git push` are DENIED — the root is aligned by the machine (`align-root`), so the cycle needs none of them, and each of those can discard another role's in-flight work in the shared root or move product code. The #3448 recovery is the ONE history-moving verb it holds, and it is bounded to `origin/spec/*` with `--abort` so a conflicted replay is abandoned rather than hand-resolved. **No blanket stage**: `git add -A/-a/.` and `git commit -a` are DENIED (the grant is a prefix; on a shared root a blanket stage sweeps a sibling's work into this commit), and `git commit --amend*` + `--no-verify` are DENIED (history rewrite / hook bypass on a branch the developer also pushes). The three `git push origin HEAD:spec/* <main\|master\|-flag>` denies mirror the developer block verbatim plus a `+*` force-refspec deny (the `HEAD:spec/*` allow is a prefix and would otherwise swallow an extra refspec or a force flag). **No machine/product script**: `dev-env.ps1`, `telemetry-query.ps1`, the gate artifacts and every `.opencode/scripts/**` path stay denied — **`cannot run`** for every one of them (no direct grant and no `run-exitcode.ps1` wrapper), including `check-plan-drivability.ps1` and `test-scripts.ps1`; the execution grant is the tree the role authors and nothing else. |
| `developer` | **allow (all files)** | `git checkout/restore/switch/add/commit/rebase/stash`, `git worktree add*/remove*` (#3098), `git push origin HEAD:spec/<N>` (never main/master/force), `cargo/pnpm/npm/npx/node/rustc`, **`cargo-isolated.ps1`** (additive convenience: `cargo*` already covers every verb it wraps, so this is a narrower route to the same capability, not a widening — and it is the collision-free route when its explicit `-TargetDir` escape hatch points outside the shared default dir, so a Rust leg cannot meet the live env's DLL lock), **`guard-universe.ps1`** (both spellings — the committed absence instrument it must RUN per #3201 ST-8 rather than hand-roll a divergent copy), `copilot*` (Copilot CLI live-capture leg, spec #2933), `Remove-Item .opencode/*`, `run-exitcode.ps1`, `check-navigation-prose-retired.ps1` (#3153), `gate-release-artifact.ps1` + `gate-artifact-window.ps1` (#3181, `-File` and `-NoProfile -File` forms), **`scripts/tscircuit-app/build-backend.ps1`** (#3584 D-SA-2 — the one per-script, root-relative grant for ST-3's backend rebuild + stage + package-budget measurement: `powershell -File scripts/tscircuit-app/build-backend.ps1*`), **`websearch` allow** + **`check-source-trust.ps1`** (both spellings) + the `source-trust-lint` **skill** allow (#3542 — the spike search set and the citation linter; this role is a spike author and the spike publisher, see "The spike search and citation-lint grants (#3542)" below) | NO `gh pr create/edit`, NO `git push` to main/master/force, NO `git merge main/master`, NO `git commit --no-verify`. **Read-only wrappers only** — the two `powershell -File` entries are a thin exit-code printer (`run-exitcode.ps1`, 39 lines: `Invoke-Expression` + `EXITCODE=<n>`) and a file-scanner absence guard that reads its roots and writes transient probes under its own roots **and deletes them**; neither performs a product write. They are granted per-script, never as a `.opencode/scripts/*` wildcard. **NO `git pull`** — deliberately not granted (#3098): sync with `git fetch` then `git rebase origin/spec/<N>`, since a bare pull can merge main outside the SHA-pinned form. Deliberately excluded from `product-subtree-diff.ps1` (a head-moving judgement the tester/orchestrator record) and `ledger-audit.ps1` (the Curator's ledger) — both direct-grant denies are **`wrapper-reachable`** for the developer (it holds `run-exitcode.ps1`, `opencode.json:326`). `external_directory` denies opencode's runtime dir and re-allows `~/.cargo/registry/src/**` (pinned dependency sources, path-scoped) - no other path is granted. |
| `tester` | tmp + refs + `.opencode/tests/**` | `dev-env.ps1`, `test-scripts.ps1`, `telemetry-query.ps1`, `git checkout/add/commit`, `git worktree add*/remove*` (#3098), `git push origin HEAD:spec/<N>`, `bun/npm/pnpm`, `cargo check/clippy/test` (CI-parity re-run of the Rust gates), **`cargo-isolated.ps1`** (the cargo wrapper — default: the shared target dir; its explicit `-TargetDir` escape hatch is the sanctioned remedy for the `os error 32` artefact lock while a dev instance is up), **`window-a11y.ps1`** (the committed read-only native accessibility reader for `installed-*`/`app-*` child windows, which `tauri_webview_*` cannot reach), **`guard-universe.ps1`** + **`product-subtree-diff.ps1`** (both spellings — the committed absence instrument whose universe receipt a PASS row must carry, G-441, and the product-subtree delta that justifies a supersede, G-434), `copilot*` (Copilot CLI live-capture leg, spec #2933), `Test-Path`, `fredo`, `Copy-Item/New-Item/Remove-Item/Set-Content .opencode/*`, `$env:OPENCODE_ENABLE_TELEMETRY=...`, `gate-release-artifact.ps1` + `gate-artifact-window.ps1` (#3181, both invocation forms), `gh release download*` (#3181 — fetches the historical `app-v0.2.4` installer for the AC5 fail-closed demonstration), `opencode*` + `Get-FileHash*` + `powershell -File .opencode/tests/*` (#3197 — the external-session live-capture leg, the artifact-currency hash proof, and the durable suite scripts the QA authors), **`check-source-trust.ps1`** (both spellings) + the `source-trust-lint` **skill** allow (#3542 — the citation linter it runs when verifying a research artefact at testing, see "The spike search and citation-lint grants (#3542)" below) | NO raw `Remove-Item` outside `.opencode/*` - the store is reset via `dev-env.ps1 -Action Clean`, NOT a direct path (sandbox denies it, G-009). **NO `git pull`** (same decision as the developer: fetch + rebase). NO gh writes, NO command chains. **NO `websearch`**: the tester is outside the #3542 spike search set — it verifies a posted search receipt rather than searching, so no rule exists in its array and the opening catch-all deny stands. **NO `powershell -NoProfile -File` form** — the `-NoProfile` spelling does not match the granted `.opencode/tmp/*` / `.opencode/tests/*` resource patterns (one wasted round-trip per leg); the `pipeline-checks` script grants and the #3542 `check-source-trust.ps1` are the deliberate exceptions and hold **both** spellings per-script, because the skill spells `-NoProfile` and a brief typically does not. A per-script spelling deny for the tester is **`wrapper-reachable`** (it holds `run-exitcode.ps1`, `opencode.json:432`; the `-NoProfile` child spelling can be typed inside `-Command`). **`opencode` is the external-session leg ONLY**, never an in-app driver or a diagnosis route (see the note below) — in-app live sessions are launched through Fredo's Terminal feature (`write_pty_input`). `external_directory` **denies by default** — the app-data directory, the installed-plugin path, and `~/.cargo/registry/src/**` (pinned dependency sources, path-scoped) are the only re-allowed paths (G-009), so no other out-of-repo read/write is reachable. |
| `orchestrator` | **allow** | `dev-env.ps1`, `test-scripts.ps1`, **`check-plan-drivability.ps1`** (both spellings — the planning-exit drivability census, G-440's convergence gate), **`product-subtree-diff.ps1`** (both spellings — the two-endpoint product diff that makes a post-capture delta judgement auditable, G-357/G-434), `git add/commit/push`, `git merge` (never main/master), `git checkout`, `git restore`, `git push origin HEAD:spec/<N>`, `bun/npm/pnpm/cargo`, `.opencode/*` file ops, `$env:OPENCODE_ENABLE_TELEMETRY=...` | NO `git push origin main` (denied — the post-audit gate opens + merges (reviewed, no `--admin`) the single `maint/<N>` SPEC MAINT PR through the machine's `maint-pr` action instead), NO force-push, NO merge of main/master, NO gh writes. Deliberately excluded from `guard-universe.ps1` (the absence-evidence producers' instrument; the orchestrator records the census, not the universe) and `ledger-audit.ps1` (the Curator's) — both direct-grant denies are **`cannot run`** for the orchestrator (it holds no `run-exitcode.ps1` wrapper). NO direct `opencode` CLI invocation — live opencode sessions run only via Fredo's Terminal feature. **`subagent` allow set (#3357):** `software-architect`, `ui-ux-expert`, `qa-expert`, `developer`, `tester`, `auditor`, `curator`, `toolsmith`, `machinist`, **`product-owner`**. The PO is in the set because the Orchestrator is the role that dispatches it — at intake (the PO hands off to the Orchestrator, and a body correction mid-round is the PO's alone: a `--body-file` `edit-issue` is refused in `implementation`/`testing`/`audit` for every actor except `product-owner`, so an issue whose body blocks its own gate can only be unstuck by dispatching the actor that may edit it). Its absence was a standing gap, not a per-spec quirk: the dispatchable set and the set of roles whose actions the Orchestrator must be able to request had drifted. |
| `auditor` | tmp only | `inspect-webview-config.ps1` (read-only static inspector — re-executes the predicate it judges) plus the **reproduction set** — `test-scripts.ps1`, `run-exitcode.ps1`, `guard-universe.ps1`, each in **both** spellings (it re-runs the harness, the numeric exit-code wrapper and the universe guard it grades; the trailing `*` on each covers the guard's `-Root`/`-Tokens`/`-PristineRoot`/`-AllowHits` and the wrapper's `-Command`) | Read-only verification gate — no code/plan/test/record edits; its only output is the `audit-record` verdict. No gh/git writes. The reproduction set re-produces a reading a report asserted; it holds **no mutating instrument, no launcher, and no write verb of its own at all** as a direct grant (the `%TEMP%` scratch the granted scripts touch is a property of those scripts, never of the Auditor's command surface) — although every script it is denied directly is **`wrapper-reachable`** through its `run-exitcode.ps1 -Command` grant (see "The `run-exitcode.ps1 -Command` wrapper exception (Spec #3614)" below). `check-navigation-prose-retired.ps1` stays **denied** (see "Guard-evidence access" below — a different decision this change does not amend); `product-subtree-diff.ps1` and `ledger-audit.ps1` stay excluded on their own ownership reasons. All three are direct-grant denies only and **`wrapper-reachable`** for the auditor (it holds `run-exitcode.ps1` in both spellings, `opencode.json:687-688`). |
| `curator` | tmp + `docs/agentic-pipeline/**` (`principles.md` denied) | `test-scripts.ps1` (validates its own pipeline-doc edits), **`ledger-audit.ps1`** (both spellings — the ledger's own hygiene read: records/Pending/stale/stubs/duplicate ids, which IS the curation step) | Durable lessons only — edits playbooks/`references.md`/pipeline docs; never product source. No gh/git writes. |
| `toolsmith` | tmp + `.opencode/skills/**` + `.opencode/scripts/**` (`pipeline-state.rs` denied) + `.opencode/tests/**` | `test-scripts.ps1`, `inspect-webview-config.ps1` (runs the guard it must prove), **`cargo*`**, **`cargo-isolated.ps1` + `window-a11y.ps1`** (the two committed tools it ships — a role that cannot execute its own artifact can only ever smoke-test it by harness proxy), **`check-source-trust.ps1`** (both spellings) + the `source-trust-lint` **skill** allow (#3542 — it authors the citation linter and must run its `-SelfTest`, see "The spike search and citation-lint grants (#3542)" below) | Reusable capability only — every script ships with its skill + a test. No gh/git writes. `cargo*` is what lets the tool-building role actually BUILD: without it the toolsmith could not run the cargo-wrapper leg it must smoke-test. Any `.opencode/scripts/*.ps1` outside this per-script set is **`cannot run`** (no direct grant and no `run-exitcode.ps1` wrapper). |
| `machinist` | tmp + `.opencode/scripts/pipeline-state.rs` + **`.opencode/scripts/pipeline/**`** (the machine crate the shim fronts) + **`.opencode/scripts/check-ports-seam.ps1`** (the seam guard that scans it) + `.opencode/pipeline.json` + `.opencode/skills/pipeline-state/**` + `docs/agentic-pipeline/state-machine.md` + `docs/agentic-pipeline/permissions.md` (the sandbox contract this role owns — without it the "document a sandbox change in the same pass" rule is unexecutable by the only role allowed to change the sandbox) | `test-scripts.ps1`, `git worktree list*`, `git rev-parse*` (read-only tree identity — the machine must be able to verify a worktree claim it is asked to judge, #3197) | The state machine, permissions/sandbox, and measurement. Every state-machine edit passes `test-scripts.ps1`. No gh/git writes. **Holds `land-machine-pr`** (with the orchestrator) — the reviewed landing for a machine edit that belongs to no spec: it needs no shell grant because it is a state-machine ACTION, and the action itself stages only a declared path set and merges only on a green required check, never `--admin`. Any `.opencode/scripts/*.ps1` outside this per-script set is **`cannot run`** (no direct grant and no `run-exitcode.ps1` wrapper). |

> **Deny-cell tokens (Spec #3614).** A per-script deny in this table and throughout this page is a **direct-grant** deny: the role holds no rule for that script itself. Because `developer`, `tester` and `auditor` hold the `run-exitcode.ps1 -Command` wrapper — a granted runner whose child process the sandbox cannot see — every per-script deny carries the literal **`wrapper-reachable`** when the role is a wrapper holder (the script can still be run through that route) or **`cannot run`** when it is not (no direct grant and no wrapper). See "The `run-exitcode.ps1 -Command` wrapper exception (Spec #3614)" below.

### Per-agent notes

**Guard-evidence access (#3153).** An agent expected to **evidence** a committed absence
guard must be able to **execute** it. `developer` (authoring role) carries
`check-navigation-prose-retired.ps1` **and** `run-exitcode.ps1` so it can both run the guard
and capture the numeric `EXITCODE=`/`HITS:` receipt; `tester` (verifying role) drives the
same guard through its existing `run-exitcode.ps1 -Command "..."` route, which is how its
rows are written (G-399) — no extra direct grant is needed. The `auditor` stays **deliberately
not** widened *for the navigation/prose guard*: it re-derives the tester's rows from the
record, not from the tree, and an absence guard is exactly the kind of predicate a judge
should not be handed the lever for (auditor playbook, "Never research code or telemetry"; its
sandbox's baseline read set is the record). That deny is direct-grant only and is
**`wrapper-reachable`** for the auditor — it holds `run-exitcode.ps1` (`opencode.json:687-688`),
so the withheld lever is the direct grant, not reach through the wrapper (see "The
`run-exitcode.ps1 -Command` wrapper exception (Spec #3614)" below). **The universe guard is a different case and is now
granted** (see "The Auditor's reproduction set" below): `guard-universe.ps1` does not author or
launch anything — it re-runs the Tester's own universe predicate against the tree, which IS the
reproduction the Auditor's verdict now owes (G-607's `presence ≠ resolution`), and the Auditor
authored nothing it is handed the lever for. The config inspector
(`inspect-webview-config.ps1`) remains the **static, read-only** re-execution it always was —
see "Inspector re-execution" below: it re-executes, it never launches, mutates, or manufactures
evidence. Any future guard that a role must evidence gets the same per-script treatment via
`set-permission` — never a general `.opencode/scripts/*` glob. For a wrapper-holder role
(`developer`, `tester`, `auditor`) such a per-script deny is **`wrapper-reachable`**; for a
non-wrapper role it is **`cannot run`** (see the wrapper-exception subsection below). Pinned by the harness
assertions `Guard-evidence roles can run the retirement/prose guards they must prove (#3153)`
(the navigation/prose guard stays denied — a direct-grant deny, **`wrapper-reachable`** for the
auditor) and
`pipeline-checks scripts reach their documented consumers and no others (a skill entry is not a
grant)` (the universe guard's Auditor cell is a holder, both spellings).

**Release-gate execution (#3181).** A role that must RUN the release gate must be able to
execute its two committed scripts. `developer` (authors the harness, runs
`gate-release-artifact.ps1 -SelfTest`) and `tester` (real gate runs plus the negative
legs) each carry **per-script** grants for `gate-release-artifact.ps1` and
`gate-artifact-window.ps1` — the latter is the in-window CDP hook that
`launch-artifact-probe.ps1 -CdpProbe` invokes, so it is granted alongside the harness
rather than only on its own. Both the `powershell -File` and
`powershell -NoProfile -File` invocation forms are granted, because CI-shaped and
interactive runs spell the command differently and an exact script-path glob does not
cover a prefix it was not given. The `tester` additionally carries `gh release download*`
— its ONLY release-asset route — so the AC5 fail-closed demonstration can fetch the
historical known-broken `app-v0.2.4` installer and prove the gate names the broken
property. As with every script grant, this stays per-script: never a general
`.opencode/scripts/*` glob.

**External-session live capture (#3197).** `tester` carries `opencode*` because an acceptance criterion can require a session that Terminal cannot produce (a client started **outside** Fredo against the shared service configuration, where the service — not the app's Terminal wiring — is the capture point). Three sandbox facts come with it, all by design:

- **In-app rows are unchanged.** A live session *inside* Fredo is still driven only through the Terminal feature (`write_pty_input`, never `opencode run`). The binary is the EXTERNAL leg's lever only, and the verdict says which leg it ran; it is never a substitute driver and never a diagnosis route (G-051).
- **Delegation escape.** `opencode run "<prompt>"` starts a child agent under the global default agent's permissions — the child is NOT bounded by the tester's rule set, because the tester's sandbox ends at the process boundary. This is the same grant shape as `copilot*` (#2933): granted for capture legs only, never as a general task runner.
- **Chain-rule override (the #3098 residual).** `set-permission` appends, and V2 is last-match-wins, so an appended `opencode*` allow is matched after the `;`/`&&`/`|` chain denies: a compound command *starting with* `opencode` can bypass them. Still issue one command per call; the durable fix is state-machine logic, not this rule.
- `Get-FileHash*` is read-only and pairs with the existing `external_directory` allow on the installed-plugin path, replacing the ad-hoc hashing scripts the artifact-currency guard (G-084) had been improvising.
- **Suite-script execution (`powershell -File .opencode/tests/*`) is a tree glob, deliberately.** It departs from the per-script discipline (#3153/#3181) because the tree IS the tester/QA suite: the tester already holds `edit: .opencode/tests/**`, so it could always author and drive a suite script there. Do NOT widen it to `.opencode/scripts/*` (Toolsmith-owned pipeline tooling the tester does not own) and do NOT grant it to `developer` (it does not run the QA suite).
- **Declined:** no `opencode*` for `developer` or `orchestrator` (their legs build/install and orchestrate; neither starts an external client). A role that later needs it reports the gap and the Machinist grants it per-role.

**Inspector re-execution, consumer skills, and the recurring dev-loop grants.** A batch of
grants for denials the pipeline hit repeatedly across recent specs:

- **`inspect-webview-config.ps1` is per-script granted to `toolsmith` and `auditor`** (it was
  already held by `software-architect`, `developer`, and `tester`). `toolsmith` authors the
  probe and must be able to RUN the guard it ships; `auditor` must be able to re-execute the
  predicate it judges instead of only reading it. It is **static and read-only** — it parses
  `tauri.conf.json`, the capability set, and the bridge registration, launches nothing, and
  writes nothing — so re-running it re-derives an inspection result rather than producing
  evidence. It is no longer the Auditor's *only* widening (the reproduction set below is a
  second, argued grant), but the boundary it established is unchanged: the **live** probe
  (`launch-artifact-probe.ps1`) and every other mutating/launching script remain DENIED to the
  auditor, which still does not research the tree or manufacture evidence (the #3153 rule
  stands for every mutating/launching script). That deny is direct-grant only and
  **`wrapper-reachable`** for the auditor (it holds `run-exitcode.ps1`, `opencode.json:687-688`);
  the withheld lever is the direct grant, not reach through the wrapper. The harness is now granted — but as a
  **re-run of a committed, read-only oracle**, not as evidence manufacture (see "The Auditor's
  reproduction set").
- **`webview-security-evidence` is granted as a `skill`** to `tester`, `developer`, `auditor`,
  and `toolsmith` — the roles that cite it. It was documented but granted to no role, so the
  skill that names the two committed probes was unreachable by every agent told to use it. A
  documented skill with no consumer is a dead surface: a skill grant is part of shipping it.
- **`git restore*` is granted to `developer` and `orchestrator`**, alongside the long-standing
  `git checkout*`. Only the checkout spelling existed, so both roles worked around restoring a
  path with `git checkout HEAD -- <path>`; the identical verb now has its own grant. It is a
  working-tree restore, not a history operation.
- **`test-scripts.ps1` is granted to `curator`** — it edits pipeline docs
  (`docs/agentic-pipeline/**`) and must be able to run the harness that validates them; a role
  required to keep the machine's docs in step could not execute the gate that checks them.

**A skill entry is not a grant (#3243).** Four scripts shipped under
`.opencode/scripts/`, were **documented in the `pipeline-checks` skill**, and were **granted to
no role**. The skill taught four capabilities no agent could exercise, and nothing reddened,
because the failure lived in prose. This is the documentation-side twin of the
seam-with-no-caller — and unlike that one, no test would ever have caught it. It bit for real:
spec #3201's plan mandates reusing `guard-universe.ps1` as-is at ST-8 and QA row F-7 (a second
absence scanner would be a divergent copy of a committed instrument), and the developer
assigned to ST-8 could not run the command the row requires. **The rule: a script (or skill)
that ships is not shipped until its documented consumer holds the grant for the exact
invocation string, and that grant is pinned against the enumerated minimal set.** Rationale per
script and the deliberate exclusions:

- **`guard-universe.ps1`** → `developer` + `tester` + `auditor`. The two **absence-evidence
  producers** plus the **reproducer**. `tester` drives absence rows and must carry the universe
  receipt (G-441: the same commit in a built tree *and* a pristine checkout). `developer`
  authors such guards and must **run** the committed instrument rather than hand-roll a
  divergent copy (#3201 ST-8). `auditor` **re-runs the Tester's own universe predicate against
  the tree** — that is reproduction, not authorship: the #3153 rule withholds the lever from a
  judge that would *author or launch* the predicate, and the Auditor authors nothing here; it
  reproduces the receipt a PASS row rests on (G-607's `presence ≠ resolution`). This supersedes
  the earlier "Not `auditor`" note: the reason it gave — "an absence guard is the kind of
  predicate a judge should not be handed the lever for" — does not apply to re-running an
  instrument another role authored. The **navigation/prose** guard stays denied for exactly
  that reason (see "Guard-evidence access" above) — a direct-grant deny that is
  **`wrapper-reachable`** for the auditor (it holds `run-exitcode.ps1`, `opencode.json:687-688`);
  the two guards are not the same case.
- **`check-plan-drivability.ps1`** → `orchestrator` only. The **planning-exit** instrument;
  G-440's whole-plan drivability census is the Orchestrator's convergence gate. #3201 recorded
  that "no session in this lane holds `powershell -File .opencode/scripts/*`", so the census was
  run **by hand and recorded as a substitute**. **Not `qa-expert`** — a check whose decision point
  is the exit the Orchestrator owns is not the test author's instrument. (The historical reason
  also cited the triage planners' **shell-free** sandbox. That stopped being true of this one when
  the landing grant gave `qa-expert` three git verbs, so the exclusion now rests on **ownership of
  the census**, not on an empty shell — see the #3201 landing note below. `software-architect` and
  `ui-ux-expert` remain shell-free and that argument still holds for them.) For these three
  non-wrapper roles (`qa-expert`, `software-architect`, `ui-ux-expert`) `check-plan-drivability.ps1`
  is **`cannot run`**: no direct grant and no `run-exitcode.ps1` wrapper.
- **`product-subtree-diff.ps1`** → `tester` + `orchestrator`. The two actors who **move the
  head**: the tester's post-capture suite commit and the Orchestrator's CI-fix loop. The
  instrument decides whether that delta invalidates served evidence (G-357 / G-434), and both
  are required to record the **two-endpoint product diff** that makes the judgement auditable.
  **Not `auditor`** — it re-derives the delta independently from the `git diff*` read set it
  already holds; re-running the tester's exact instrument would be a repetition, not an
  independent check. That direct-grant deny is **`wrapper-reachable`** for the auditor (it holds
  `run-exitcode.ps1`, `opencode.json:687-688`).
- **`ledger-audit.ps1`** → `curator` only. Ledger hygiene (dedup, stale `Pending`, duplicate
  ids) **is** the Curator's curation step. Not a tester/auditor/developer/machinist instrument —
  the guardrail ledger is durable lessons, which is the Curator's scope. For `developer`, `tester`
  and `auditor` (all wrapper holders) that direct-grant deny is **`wrapper-reachable`**; for
  `machinist` (a non-wrapper role) it is **`cannot run`**.

Both documented spellings are granted per script (`powershell -File …` **and**
`powershell -NoProfile -File …`), because the skill spells one and a brief typically spells the
other, and an exact script-path glob covers only the prefix it was given (#3181). A grant that
covers one spelling is the #3243 "dead tool" defect wearing a green. The harness pin
**`pipeline-checks scripts reach their documented consumers and no others (a skill entry is not
a grant)`** enumerates the expected set per script and asserts **every** (script, spelling,
agent) cell — allowed for its consumers, **denied for every other role**, and the visited cell
count must equal the declared population (G-524, so a typo'd script name cannot report "all
correct" over an empty scan). Each **denied** cell in that pin is a direct-grant deny: for a
wrapper-holder role (`developer`, `tester`, `auditor`) it is **`wrapper-reachable`** through
`run-exitcode.ps1 -Command`; for a non-wrapper role it is **`cannot run`**. A later "grant
everything" pass has to argue with that test.

**The Auditor's reproduction set (Spec #3422) — the written minimality argument.** The
Auditor is the last gate on every spec; before this change it could only re-*read* the readings
it graded. Its own disclosure named the gap exactly — *"no `test-scripts.ps1` grant — the three
legs are the Tester's executed readings corroborated structurally, disclosed"* (#3406, #3415) —
so the grant is bounded by that reported string and nothing wider: the harness, the numeric
exit-code wrapper, and the universe guard, **each in both invocation spellings**. The trailing
`*` on each rule covers the four `guard-universe.ps1` parameters (`-Root`, `-Tokens`,
`-PristineRoot`, `-AllowHits`) and the wrapper's `-Command "…"`; they are documented by the
wildcard, not added as extra rules. A read-only script outside the reported gap (e.g.
`disk-space-guard.ps1`) is **excluded by the ceiling**, never granted because it looks harmless
(an unneeded capability is a widening). A ceiling exclusion is a direct-grant deny and is
**`wrapper-reachable`** for the auditor (it holds `run-exitcode.ps1`, `opencode.json:687-688`).

| Grant rule | Why this role needs *this* spelling |
|---|---|
| `test-scripts.ps1`, `-File` | The oracle. Every machine spec's total and most pins are this harness; the Auditor's own disclosure names it as the reading it could not take. |
| `test-scripts.ps1`, `-NoProfile -File` | The spelling every playbook and skill actually writes; the bare-only grant has been refused on record three times (`M-HARNESS-SPELLING`) and each refusal cost a round. |
| `run-exitcode.ps1`, `-File` | The numeric `EXITCODE=<n>` channel the Tester's rows are written in (G-399). Without it the Auditor can read a printed number but cannot reproduce it. |
| `run-exitcode.ps1`, `-NoProfile -File` | Same spelling argument; it is also the wrapper the Auditor uses to re-run a *denied-verb* command through the sanctioned route. |
| `guard-universe.ps1`, `-File` | The universe receipt (scanned / excluded / hits / `-PristineRoot` equality) is a Tester row's observable (G-441). Re-running the Tester's predicate against the tree is **reproduction**; without it the Auditor reads a receipt it cannot reproduce (G-607). |
| `guard-universe.ps1`, `-NoProfile -File` | Same spelling argument; the `pipeline-checks` skill documents this guard with `-NoProfile`. |

**Retained, not new:** `inspect-webview-config.ps1` (one spelling) and `references-query.ps1`
(both spellings) stay exactly as they were. **No other role's set changes** (AC7): `developer`
holds `edit: *` and its own wrapper route; `tester` already holds all three; `orchestrator`
holds the harness but records verdicts rather than reproducing numeric receipts; `machinist`
authors and runs the harness but the wrapper and the guard are not its instruments (both are
**`cannot run`** for the machinist — it holds no `run-exitcode.ps1` wrapper);
`curator`/`toolsmith` own docs/tooling with no audit reading resting on them; and
`qa-expert`/`software-architect`/`ui-ux-expert` hold no shell grant by design — for the scripts
in this census they are **`cannot run`** (no direct grant and no `run-exitcode.ps1` wrapper).

**The exclusion set — every one of the 32 non-granted scripts, one line each.** The derived
population of committed `.opencode/scripts/*.ps1` is **37**; the received set is **5** (the
three granted scripts plus the two retained helpers — the Auditor's reproduction set, unchanged by
#3542, which grants `check-source-trust.ps1` to its five consumer roles and not to the Auditor),
so the exclusion set is the remaining
**32** — set-equal to `population − received`, each absent from it. **Every row below is a
direct-grant deny, and `wrapper-reachable` for the auditor** (it holds `run-exitcode.ps1` in
both spellings, `opencode.json:687-688`); for any **non-wrapper** role the same row is
**`cannot run`** unless that role holds the script directly (e.g. `orchestrator` +
`check-plan-drivability.ps1`, `curator` + `ledger-audit.ps1`, and the five #3542 linter
consumers + `check-source-trust.ps1`):

- `window-a11y.ps1` — attaches to a live child window to read native accessibility state; the audit drives no app, and the tester owns that evidence.
- `wait-telemetry.ps1` — bounded poll of the LIVE telemetry store; the audit has no live env and holds no telemetry grant (the deliberate boundary), so a poller would be a second unreachable capability.
- `verify-installer-payload.ps1` — its subject is a produced installer, not the record; release-gate owner.
- `verify-env-isolation.ps1` — env-isolation trace reader; the audit starts no environment.
- `verify-domain-boundary.ps1` — crate boundary guard; a product-tree guard whose owner moves the tree.
- `stage-engine-payload.ps1` — writes the staged engine payload into the install tree; excluded on the write boundary.
- `setup-version-shim.ps1` — writes a fixture `opencode` shim onto a PATH; a launcher, not a reading.
- `product-subtree-diff.ps1` — head-moving delta instrument pinned to `tester`+`orchestrator`; the Auditor re-derives the delta from the `git diff*` it holds.
- `process-hygiene.ps1` — process inventory plus an opt-in `-KillOrphans`; it mutates host process state.
- `pre-commit.ps1` — the trunk-commit hook; it guards commits the Auditor never makes.
- `check-ports-seam.ps1` — the machine-crate port-seam guard; the Machinist's instrument, and the harness executes it.
- `check-recorded-metric-cochange.ps1` — the recorded-metric co-change gate, composed by `check-plan-drivability.ps1` (a planning-exit instrument the Orchestrator runs); the harness's own `recorded-metric-cochange: selftest` pin drives it, so the harness grant covers the reading.
- `check-source-trust.ps1` — the #3542 citation/link linter; granted per-script (both spellings) plus its `source-trust-lint` skill allow to its five enumerated consumers (`ui-ux-expert`, `software-architect`, `developer`, `tester`, `toolsmith`) and to no other role. The Auditor authors and verifies no research artefact, so it sits outside the minimal consumer set — a direct-grant deny, **`wrapper-reachable`** for the Auditor.
- `check-a11y-rows-declared.ps1` — plan-row census (a planning artifact's shape), not a record reading.
- `check-navigation-retired.ps1` — a retirement guard; sibling of the prose guard whose auditor denial is pinned, excluded for the same reason.
- `check-playbook-duplication.ps1` — playbook duplication guard; the harness executes it, so the harness grant covers the reading.
- `cargo-isolated.ps1` — cargo wrapper (default: the shared target dir; explicit `-TargetDir` escape hatch); it builds product code, and the audit runs no build (AC5 forbids overlap with one).
- `check-playbook-ceilings.ps1` — playbook byte ceilings; the harness's `green-root` pin executes it, covered by the harness grant.
- `check-navigation-prose-retired.ps1` — the #3153 guard the auditor is **explicitly and separately denied**; granting it would reverse an argued decision this change does not amend. That deny is direct-grant only — **`wrapper-reachable`** for the auditor (it holds `run-exitcode.ps1`, `opencode.json:687-688`).
- `build-output-gc.ps1` — deletes build output; destructive.
- `check-plan-drivability.ps1` — the planning-exit census, `orchestrator`-gated; it runs before the audit exists.
- `check-companion-commands-retired.ps1` — retirement guard for CLI commands; a product-tree guard.
- `gate-artifact-window.ps1` — the in-window CDP hook; it launches and drives a live artifact.
- `disk-space-guard.ps1` — read-only and harmless, but outside the reported gap and no audit row rests on it: excluded by the **ceiling**, not by a write concern.
- `dev-env.ps1` — mutates the environment (starts and writes the store).
- `check-ui-surface-declared.ps1` — UI-surface census over a plan's file list; a planning instrument.
- `check-ui-structure-retained.ps1` — UI structure guard; a product-tree guard.
- `check-sqlite-retired.ps1` — sqlite-retirement guard; a product-tree guard.
- `gate-release-artifact.ps1` — release gate; it builds and launches the artifact.
- `ledger-audit.ps1` — ledger hygiene, `curator`-only.
- `launch-artifact-probe.ps1` — launches a live artifact probe; the launcher boundary.
- `new-synthetic-pe.ps1` — writes a synthetic PE DLL for the payload gates' negative legs; a write, for a release scenario.

Five `.psm1` modules live beside these scripts (`fredo-cdp`, `gate-artifact-negative`,
`detach-process`, `pg-credential`, `pe-imports`) — they are *dependencies* of granted scripts (e.g.
`run-exitcode.ps1` imports `detach-process.psm1`), not invocation surfaces, so they are neither
granted nor listed as exclusions; and `telemetry-query.ps1` sits under
`.opencode/skills/telemetry-query/`, outside the `*.ps1` population — but it is **not ungranted**: it is
shell-granted per-script to `developer` (`opencode.json:304`) and `tester` (`:391`), and to no other role
(the auditor included, which is what this exclusion set records) — for the auditor that deny is
direct-grant only and **`wrapper-reachable`** (it holds `run-exitcode.ps1`, `opencode.json:687-688`),
and for every non-wrapper role it is **`cannot run`**. The `telemetry-query` **skill** is held
more widely — `product-owner` (`:21`), `software-architect` (`:71`), `developer` (`:226`), `tester`
(`:370`) — so the pair is split: two skill holders (`product-owner` and `software-architect`, both
non-wrapper roles) **cannot run** the script. That is the recorded gap
`M-TELEMETRY-PAIR` (`references.md:271`, restated `:864`); whether to close it by granting the wrapper or
by dropping the skill is the Machinist's decision, and this census neither makes it nor narrows it. A
skill entry is still not a grant — the two are separate rules even when both exist. The set is pinned by the harness assertion
`pipeline-checks scripts reach their documented consumers and no others (a skill entry is not a
grant)`, which reads the live agent population and asserts **allow** for each enumerated holder
and **deny** for every other cell. Each **deny** cell is a direct-grant deny: **`wrapper-reachable`**
for a wrapper-holder role (`developer`, `tester`, `auditor`) and **`cannot run`** for a non-wrapper role.

**Promoted-tool execution — the consumer must be able to invoke what it is told to use.** Two tools were committed under `.opencode/scripts/` (Spec #3241) and, for a full round, were **dead code**: no role that needed them could invoke either, because each is spelled `powershell -File …`, which no `cargo*`-style rule covers.

- **`tester`** carries both, per-script. It was the primary consumer and could reach neither. Its existing `cargo check/clippy/test/build` rules do **not** cover the wrapper — the grant is the invocation string, not the verb.
- **`toolsmith`** carries both **plus `cargo*`**. The tool-building role could not run the tools it ships and verified only by harness proxy — a structural problem, not a one-off: a role that cannot execute its own artifact cannot smoke-test it. `cargo*` is the build capability the wrapper leg needs.
- **`developer`** carries `cargo-isolated.ps1` as **additive convenience**, NOT a capability gap: it already holds `cargo*`, so the wrapper adds no verb it lacked. The reason to grant it is the one thing the wrapper does that raw `cargo` cannot — an explicit `-TargetDir` escape hatch (its default is now the shared `apps/tauri/src-tauri/target` dir) for a target dir outside the shared default, so a Rust leg cannot collide with a live env's DLL lock (`os error 32`). The developer playbook records that pain (`cargo` regenerates tracked schemas; a locked target blocks a rebase/teardown), so the route is worth having. `window-a11y.ps1` is deliberately **not** granted to the developer — child-window evidence is a tester/auditor concern, and the developer does not report UI visual state; that deny is **`wrapper-reachable`** for the developer (it holds `run-exitcode.ps1`, `opencode.json:326`).

Both grants keep the per-script discipline (#3153/#3181): never a general `.opencode/scripts/*` glob. As with every grant, a **resource-pattern rule for a tool the session already has** is re-read in the running session, so such a grant applied mid-run DOES reach a live agent — a denial a tester sees after one is therefore a **scope or spelling** mismatch, never a propagation delay. Runtime note: record the probe's reading in the dispatch brief.

**The sole test author must be able to land a test the COMPILER can see (#3201 AC2).** A grant contradiction shipped: the plan parked #3201's central acceptance criterion on `apps/tauri/src-tauri/crates/telemetry-domain/tests/derivation_equivalence.rs` — a Rust **integration test** that must compile against the crate's own dependency graph — and the sole test author **could not write it**. The QA Expert's `edit` grant was `.opencode/tmp/**` + `.opencode/tests/**` + `references.md` **only**. The pin was authored in full under `.opencode/tmp/` and could not be landed; the round failed its central AC on a sandbox rule, not a product defect. **`.opencode/tests/` holds DOCUMENTS** (the markdown suites); the crate holds CODE. A role can author the former and be unable to write the latter, and the conflict is invisible until a spec's central AC depends on a code-hosted test — which is why it survived to #3201.

**The authorship rule is `qa-expert.md`, not G-521 — that misattribution aimed the first fix at the wrong role.** G-521 is about the **layer** an artifact is verified at; the sole-test-author rule is `qa-expert.md:9,34,50`, corroborated by `tester.md:17` ("the Tester never writes suites"). The grant was briefly given to the `tester` on the strength of the misattribution and has been **moved to `qa-expert`**. Nothing about authorship is adjudicated here — the two permission rules simply agree with the playbooks instead of contradicting them.

- **Granted: `qa-expert` → `edit: apps/tauri/src-tauri/crates/*/tests/**`** — the crate-owned integration-test tree. The `*` rather than the literal `telemetry-domain` is deliberate and still **one narrow path**: it is the spec-owned test tree for *any* extracted crate, so a future extraction's pin lands without a second sandbox argument. It reaches the **tests tree only** — the crate's `src/`, its `Cargo.toml`, and the workspace manifest stay **denied**, and the harness asserts that denial beside the allow. The author can land a test the compiler sees without touching a line of product code.
- **AND THE `tester` MUST STAY DENIED on that tree — this is the load-bearing half.** A tester with write reach to a test tree can satisfy a row by **editing the assertion** rather than driving the product: the exact substitution `tester.md:17` forbids, and a far worse failure than an unwritable file, because it greens a verdict without touching the product. Reach to the tests tree therefore goes to the **author** and is withheld from the **judge**. The harness asserts the tester's denial beside the author's allow, so a future "grant it to the tester too" pass has to argue with a test and state why a judge should hold the pen.
- **NOT granted: `apps/**` wholesale.** That hands the author product source, which is precisely what the sandbox withholds.
- **Granted: `qa-expert` → `edit: apps/ui/src/shared/order/__tests__/orderRun.test.ts` (#3433)** — the FIRST code-hosted *frontend* test a spec has genuinely required, so the absence this bullet used to record has been argued and closed for one path. The plan's `F-RM-1`…`F-RM-5` rows name a unit instrument for `apps/ui/src/shared/order/orderRun.ts`, and G-586 refuses re-cutting them to "the reviewer reads the source"; the sole test author staged the file in full under `.opencode/tmp/` and could not land it because its `edit` allows covered `.opencode/tmp/**`, `.opencode/tests/**`, `references.md` and the crate tests tree only. **The grant is the ONE path the row names, NOT the general `apps/ui/src/**/__tests__/**` tree.** G-534 bounds a grant by the reported gap — the failing command string is the ceiling, not a starting point for a tidier rule — and the ~150 colocated `__tests__` dirs (a real React product tree) remain the "to be safe" widening this document rejects. Another frontend module's code-hosted test is a NEW argument, argued here and pinned, not pre-granted. The author still cannot reach product source (`apps/ui/src/shared/order/orderRun.ts`, `actionRisk.ts`, `index.ts` stay denied), and **the tester stays denied on the same path** — the load-bearing half: a judge handed write reach to a test greens a verdict by editing the assertion (`tester.md:17`).
- **The frontend pin's absence assertions (#3433).** The harness pin `frontend test tree: the sole test AUTHOR (qa-expert) can land the #3433 code-hosted test and the TESTER cannot` mirrors the crate pin for the one granted path: `qa-expert` allow; `tester` deny; frontend product source (`orderRun.ts`, `actionRisk.ts`, `index.ts`) deny; **exactly ONE** explicit `edit` allow naming a frontend `__tests__` tree and it belongs to `qa-expert`; the other sandboxed roles deny; and a computed visited-cell count so an emptied enumeration reddens instead of passing at a smaller scan (G-524/G-534).
- **The absence assertions.** The harness pin `crate test tree: the sole test AUTHOR (qa-expert) can land it and the TESTER cannot (#3201 AC2)` asserts the author reaches the tree; the **tester is denied** on it; the author cannot reach product source; **exactly ONE** explicit `edit` allow names a crate test tree and it belongs to `qa-expert`; and the other sandboxed roles stay denied. It is proved failable in **both** directions (author's grant absent → red naming `triage.md:814`; tester granted → red naming the edit-the-test substitution). Note honestly: `developer` and `orchestrator` already hold `edit: *` (pre-existing, untouched here, and out of the machine's remit to revoke), so they cannot be asserted denied without asserting something false; their protection is the exactly-one-explicit-rule assertion.
- **Not the alternative that was rejected.** Routing the authored pin to a developer as a mechanical landing step is worse than granting the author the reach: a developer landing a test it did not author is a second hand-off, and the second hand-off is where "the test was never written" recurs. #3201 is the proof — the authoring succeeded; only the landing was impossible.

**AND THE AUTHOR MUST BE ABLE TO LAND IT — the second half of the same defect.** The `edit` grant alone reproduced the failure one step later: the sole test author could **write** the crate test and held **zero `git` grants** (its whole shell allowlist was `gh`/`rust-script`), so the authored file had no path to `spec/<N>`. That is G-521's class *moved one step* — a deliverable with an assigned owner and no path to the consumer, and again nothing reddens, because the artifact's absence looks like a plan that did not produce it. The #3201 pin was authored in full under `.opencode/tmp/` and could not be committed; previously it could not be written at all.

- **Granted: `qa-expert` → `git add*`, `git commit*`, `git push origin HEAD:spec/<N>`.** The minimal LANDING cycle is `edit → git add <path> → git commit → git push origin HEAD:spec/<N>`, run from a root **already aligned to the spec branch**.
- **The cycle's PRECONDITION is the machine's, and it is not satisfiable during triage — state this in the dispatch brief.** `align-root` is `orchestrator`-gated and legal **only in `implementation`/`testing`**, and `spec/<N>` itself is created by the `planning → implementation` transition. So the landing grant is **necessary but not sufficient at triage time**: an authoring round in **planning** still cannot land a crate test, because there is no spec branch to push to and no aligned root to commit from. The working shape is to dispatch the sole test author for a code-hosted test **in `implementation`**, against a root the orchestrator has already aligned (or from the aligned root itself, since `git add`/`commit`/`push` need no branch move). This is a **sequencing** fact, not a missing grant: the excluded verbs would not have fixed it (`git checkout` would let QA move the root, which is exactly the concurrent-work hazard the root lease exists to prevent), and the honest fix is the round's dispatch order.
- **NOT granted, and each for a stated reason rather than caution.** `git checkout`/`switch`/`reset`/`restore` can **discard another role's in-flight work** in the shared repo root (the failure `align-root` exists to prevent — it refuses a path that differs from both HEAD and the target precisely because the tree is one resource); `git merge` would let a test author move product code; `git worktree` would hand a planner a second checkout the round's **root lease** does not track; and a bare `git push` is the trunk by default. None is needed for the cycle, so none is granted.
- **The trunk denials are mirrored from the `developer` block VERBATIM**: `git push origin HEAD:spec/* main*`, `… master*`, `… -*`, plus `git commit --no-verify*`. The `HEAD:spec/*` allow is a **prefix**, so it swallows an appended refspec or a flag (`git push origin HEAD:spec/1 main` matches it whole) — without those three denies the allow itself re-opens the trunk, and without the `--no-verify` deny the commit allow rides over a hook bypass.
- **Two DENY-ONLY additions beyond the mirror, both earning their place.** `git push origin HEAD:spec/* +*` closes the force-refspec spelling (`git push origin HEAD:spec/1 +main`), which the developer's `+main`/`+refs/heads/*` rules catch only for the plain forms.
- **The BLANKET-STAGE family is denied because the grant is a PREFIX.** `git add*` and `git commit*` both match their swipe-everything forms (`git add -A`, `git add -a`, `git add --all`, `git add .`, `git commit -a`), and on the **shared** repo root a blanket stage sweeps a sibling role's uncommitted work into the test author's commit — the same in-flight-work hazard that makes `git checkout`/`reset`/`restore` un-grantable here. `git commit --amend*` is denied for the sibling reason: it rewrites history on a branch the `developer` also pushes to. The landing grant is for the file it authored; naming that path is the whole cycle. None of these grants anything — a deny can only remove reach — and all are listed here rather than slipped in silently. The pin's second allow cell (`git add <named fixture path>`) is the DISCRIMINATING control: a deny aimed at `git add -A` must not have swallowed the named-path add.
- **A trailing `* *` rule was tried and REMOVED**: the harness's own matcher model (and V2's) makes a ` <suffix>` tail **optional** (`Get-WildcardEscaped`: a pattern ending in ` .*` becomes `( .*)?`), so `git push origin HEAD:spec/* *` also matches the plain landing push and would deny the very grant it protects. The reasoning is from the matcher source in `test-scripts.ps1`, not a measured red — the rule was removed on that basis and the pin's landing-allow cells now guard it.
- **The `tester` stays DENIED on the crate test tree**, re-asserted in the new pin because this change lands directly beside the grant. The reasoning is worth keeping where a reader will be tempted to sweep the tester in: *an unwritable file costs a round and is visible; a tester that can rewrite an assertion greens a verdict without touching the product, and nothing reddens.*
- **The pin, and its failable proof.** `qa-expert can LAND the test it authors (add/commit/push HEAD:spec) and reaches neither a tree verb nor the trunk` asserts four landing allow cells, thirty-three denials (every trunk spelling including the `+refspec` force form, the tree verbs, a bare `git push`, `--no-verify`, `--amend`, and the blanket `git add -A/-a/--all/.` + `git commit -a` forms), **four recovery allow cells and twelve recovery denials (#3448 — below)**, **the holder/deny matrix over the live agent population (22 cells: every block × `git rebase origin/spec/<N>` and `git rebase --abort`)**, **a ten-cell `git fetch origin` baseline (8 pre-existing holders must keep it, the 2 planner roles must not gain it)**, three compound-command shapes, a **per-block** chain-deny-order scan (an append can regress this block without any other agent's block changing, so the all-agents pin is not sufficient), and the tester's denial — with each list asserted **non-empty by name** and reaching a declared floor, and the visited count pinned to the sum of the enumerated counts (derived, not hand-tallied), so an emptied or shortened enumeration reddens instead of passing at a smaller scan (G-524). A second pin `the qa-expert landing-grant pin is FAILABLE` removes the grants from a scratch config and requires the pin to redden **naming add, commit, push, fetch, rebase and `--abort`**, inserts a `git checkout*` allow **before** the chain family in an otherwise valid config and requires red for the verb alone, replaces the two bounded rebase rules with a blanket `git rebase*` and requires red **naming the cells it swallows** (`git rebase --continue`, `git rebase origin/main`) without the order scan firing — the world that distinguishes "can recover" from "can rewrite anything" (G-529) — and requires the live config to be clean (G-522) — a pin that cannot fail is the vacuous-instrument defect wearing a green.

As with every grant, a **resource-pattern rule for a tool the session already has** is re-read in the running session, so a role already dispatched sees the new git allowlist on its very next attempt — and a `git push` refusal in a live round is therefore **evidence about the rule**, not about propagation: check the role, the spelling of the command string, and the chain-deny family before concluding anything about the tree. Record the probe's reading in the dispatch brief.

### The landing cycle needs a REPAIR step — a non-fast-forward push is a dead end without one (#3448)

**The measured failure.** The landing grant above is write-side only, and a write-side cycle is half a cycle. On #3448 the sole test author authored and COMMITTED a suite re-cut (`75d7689`) on a tip that a developer had already moved, and `git push origin HEAD:spec/3448` was **rejected non-fast-forward**. The remedy every playbook prescribes — `git fetch`, then `git rebase` onto the CURRENT `origin/spec/<N>` tip — was **unexecutable for that role as configured**: it held no `git fetch*` and no `git rebase*`. So the sole test author could not land its own work in any round where a developer pushed first, which is the NORMAL ordering of a rework round, not an edge case. A structural dead end, and the second half of the same class as #3201 (the author could not land what it wrote) one step later (it could now write and commit, and could still not deliver).

- **Granted, three rules and no more:** `git fetch origin*`, `git rebase origin/spec/*`, `git rebase --abort`. Fetch moves the remote-tracking tip; the rebase replays the author's one local commit onto it; `--abort` lets a conflicted replay of **a teammate's content** be abandoned instead of hand-resolved by a test author. All three reach `qa-expert` on its **next attempt** (a resource-pattern rule for a tool the session already has is re-read in the running session) — no restart.
- **The minimal role set, with the reason per role.** `qa-expert` — the sole test author, the role that must land what it authors and therefore owns its own repair. It is deliberately **the only role this change touches**:
  - `developer` — already holds `git fetch*` and `git rebase*` (pre-existing, untouched here); its push-recovery path is the one the playbook has always described.
  - **Every other role is EXCLUDED because it holds no push verb**, so it has no landing of its own to repair: `software-architect`/`ui-ux-expert` hold no git verb at all, `auditor`/`curator` are read-only, `product-owner`/`machinist`/`toolsmith`/`orchestrator` do not land a commit on `spec/<N>`. A history-moving verb in the **shared repo root** for a role that is not the round's lander is the in-flight-work hazard the root lease exists to prevent — the same reason `git checkout`/`reset`/`restore` are withheld above.
  - **Reported, not fixed: the `tester` shares part of this class and is left as it is.** It holds `git push origin HEAD:spec/*` and `git fetch*` but **no `git rebase*`**; its escape from a rejected push is the branch-reset form (`git checkout -B spec/<N> origin/spec/<N>`, which it holds), i.e. discard-and-re-commit rather than replay. Whether that is the right durable answer for the tester is a scope decision of its own — it is recorded here as an observation and in the final report, **not** quietly granted.
- **The bound is the reported gap (G-534), and what stays denied.** The granted strings are the ones the failure named. Denied beside them: any rebase onto the trunk or a local base (`git rebase origin/main`, `main`, `master`), a rewrite of an arbitrary range (`git rebase HEAD~3`, `--root`, `-i`), continuing or skipping a conflicted replay (`--continue`, `--skip` — a conflicted rebase of a teammate's commit is ABANDONED, not hand-resolved), a whole-tree/`--all`/`upstream` fetch, and the tree verbs entirely (`git checkout -B …` is the reset this grant deliberately is not).
- **Two prefix residuals, stated rather than asserted away.** (a) `git rebase origin/spec/<N> --onto <ref>` MATCHES the allow; re-rooting the branch makes the next push non-fast-forward and the force push that would publish it is denied, so the failure is loud and the remedy is the plain rebase again. (b) `git fetch origin <refspec>` (a `+refspec` included) also matches — it can move a **LOCAL** ref. That is not a trunk reach (fetch writes no remote, and the only push this role holds is `HEAD:spec/*`), and a per-refspec deny family would widen the surface this change is scoped to; it is named here so the next reader does not discover it as a surprise. An earlier draft of the pin asserted (b) as a DENY and the harness corrected it: a pin that asserts a denial the config does not make is a failed instrument, not a stricter one (G-524).
- **Where this lands relative to the queued records.** `references.md` already carries `M-QA-READ-VERBS` / `M-GIT-READ-VERBS-TEST-AUTHOR` naming this gap: this grant closes the **fetch/rebase half** of it. The read-verb half (`git status`/`diff`/`log`/`show` so the author can inspect what it is about to commit) remains **open** — it was not part of #3448's measured failure, and the brief bounds the grant to the reported gap.

### An author must be able to RUN the artifact it commits — the execution half (#3448)

**The measured failure.** `qa-expert` authors the committed fixtures under `.opencode/tests/**` — in #3448, `.opencode/tests/agent-memory/fixtures/memory-seed.ps1`, the recall/block client every live row drives — and held **no `powershell` grant at all**. It could therefore not run its own fixture's **hermetic** self-test (`-Action SelfTest`: no cluster, no pipe, no env), so the fixture shipped into a full tester round **unexecuted** and the round burned on UNVERIFIED rows; the author's only verification route was reading PowerShell by eye. This is the third instance of one shape in this round, and the pattern is now explicit: an artifact with an assigned owner and **no path to its own consumer** fails silently — the author could not WRITE it (#3201), then could not LAND it (#3448), and here could not RUN it.

- **Granted: `powershell -File .opencode/tests/*`** (the committed test tree), with **`*..*` denied after it** so the prefix cannot traverse out. Both reach `qa-expert` on its **next attempt** (a resource-pattern rule for a `shell` action the session already uses is re-read in the running session — #3356), no restart.
- **Why the TREE and not one file, one mode, or a second spelling — each measured, not preferred.**
  - **Not per-file.** The role owns the whole committed tree (`edit: .opencode/tests/**`) and each spec's fixture is a NEW file, so a per-file grant makes every fixture a fresh permission round-trip — and the **`tester` already holds this exact class verbatim** (`powershell -File .opencode/tests/*`, #3197). Author and runner are the two consumers of ONE artifact class, so they hold ONE rule.
  - **Not self-test-only.** The committed scripts do not share a flag: the agent-memory fixture takes `-Action SelfTest`, the overlay fixture takes `-SelfTest`, and several committed probes (`probe-count-files.ps1`, `probe-machine-refs.ps1`) ARE the hermetic instrument and take no argument at all. A pattern per convention would be false precision that refuses the next script.
  - **Not the `-NoProfile` spelling.** Every `.opencode/tests` invocation in the tree that spells `-NoProfile` does so **inside an `RC(...)` payload** (`RC("X")` = `powershell -File .opencode/scripts/run-exitcode.ps1 -Command "X"`, so `SUITE(x)` = `RC("powershell -NoProfile -File .opencode/tests/x")`), and the sandbox matches the **typed** string, never a quoted child's argv. The role that needs the DIRECT spelling — the author running its own fixture's self-test — types `powershell -File …`, which is exactly what the agent-memory suite docs spell. The direct `-NoProfile` form is pinned **deny**, so a future promotion must argue with a test — for `qa-expert` (a non-wrapper role) that exact spelling is **`cannot run`** (no direct `-NoProfile` grant and no `run-exitcode.ps1` wrapper to type it through); the granted `-File` spelling runs the same script.
  - **The traversal deny is half the bound.** The matcher's `*` is `.*` and it crosses `/`, so `powershell -File .opencode/tests/*` ALONE admits `.opencode/tests/../scripts/dev-env.ps1` — every script in the repo. `*..*` is the tester's own guard for this shape, mirrored here **after** the allow (last-match-wins) as the DENY half: without it the "tree" grant is a prefix over the whole `.opencode` tree. For `qa-expert` (a non-wrapper role) the traversal spelling is **`cannot run`** (no direct grant and no `run-exitcode.ps1` wrapper).
- **Not granted, and each for its own reason:** `dev-env.ps1`, `telemetry-query.ps1`, `build-output-gc.ps1`, the gate artifacts and every other `.opencode/scripts/**` path (machine/product tooling — the author neither owns nor verifies them); `apps/**` scripts; the general `powershell*` form; a bare `*`. A test author's execution surface is its own tree — every item here is **`cannot run`** for `qa-expert` (no direct grant and no `run-exitcode.ps1` wrapper).
- **The pin (G-534, both directions).** `the sole test author can RUN the fixture it authors, and the grant is the committed test TREE only (#3448)` asserts four allow cells (the reported `-Action SelfTest` string, a no-arg committed probe, a sibling fixture's `-SelfTest` switch, and a `-Action Seed` run), ten deny cells (three traversal spellings, three machine/product scripts, an `apps/**` script, the general `-Command` form, the bare directory, and the direct `-NoProfile` spelling — all **`cannot run`** for `qa-expert`, which holds no wrapper), the **order** half read from this block (`*..*` after the allow, chain family last of all), and the **holder matrix over the live agent population** — the two consumers (`qa-expert`, `tester`) must allow and all nine other blocks must deny (those deny cells are direct-grant denies: **`wrapper-reachable`** for the wrapper-holder blocks `developer` and `auditor`, **`cannot run`** for the rest). A second pin is FAILABLE in both directions: the grant removed ⇒ red naming the author's execution **and** the traversal bound; a `powershell -File .opencode/scripts/*` allow injected ⇒ red on the machine script; the live config must be clean.
- **The role-class census this grant prompted (reported, deliberately NOT fixed here).**
  - **`toolsmith`** holds `edit: .opencode/scripts/**` + `.opencode/tests/**` with a **per-script** execution set, so a NEW script it authors is not executable by it until a Machinist grant lands. That is the G-573 pair rule doing its job (a script and the skill documenting it are one change, and the pair is granted in the same pass) — but it means the authoring hand cannot self-test its new script **before** that grant, which is the same class one step earlier. A script outside its per-script set is **`cannot run`** (toolsmith holds no `run-exitcode.ps1` wrapper).
  - **`machinist`** authors `.opencode/scripts/pipeline/**` (the state machine crate) and `check-ports-seam.ps1` but can execute only `test-scripts.ps1` directly. Both authored surfaces ARE reachable through that one wrapper (it compiles/tests the crate and runs the seam guard's self-test), so no gap is owed — but a targeted run of its own guard is not available to it. These are per-script direct-grant denies and **`cannot run`** (machinist holds no `run-exitcode.ps1` wrapper); the harness-proxy route above is the coverage mechanism, not the wrapper exception.
  - **`developer`** holds `edit: *` with a per-script execution set; the class exists in principle, and in practice its authored surface is product code covered by `cargo*`/`pnpm*`. `developer` is a wrapper holder, so any per-script deny it carries is **`wrapper-reachable`**, never `cannot run`.
  - **A pre-existing defect found while measuring, in the `tester` block (NOT this change's scope):** its `*..*` deny (line ~412) sits **before** its later `powershell -File .opencode/tests/*` allow (~458), so last-match-wins makes the traversal spelling resolve **allow** for the tester. The guard is decorative in that block; the remedy is the placement this change used for `qa-expert` (deny AFTER the allow). Reported rather than fixed, because the brief bounds this edit to `qa-expert`.

### The spike search and citation-lint grants (#3542)

**The reported gap (the ceiling).** Two capabilities the spike profile's roles must exercise were
granted to **no role**. (a) **Search:** `websearch` had zero matches in `opencode.json` — every
block carried `webfetch` and no search rule — so a spike author or independent reviewer could fetch
a URL it already knew but could not search for a source at all. (b) **The citation linter:**
`.opencode/scripts/check-source-trust.ps1` and its `source-trust-lint` skill ship with this slice,
and a script (or skill) that ships is not shipped until its documented consumer holds the grant for
the **exact invocation string** (#3243) — a skill entry is not a grant, and an ungranted linter is a
dead tool wearing a green.

**Granted rules — 18, the same set in both landing targets.** Three `websearch` allows (the search
holder set) plus five consumer roles × (one `skill` allow + both shell spellings) = 18:

| Rule | Roles |
|---|---|
| `{ "action": "websearch", "resource": "*", "effect": "allow" }` | `ui-ux-expert`, `software-architect`, `developer` |
| `{ "action": "skill", "resource": "source-trust-lint", "effect": "allow" }` | `ui-ux-expert`, `software-architect`, `developer`, `tester`, `toolsmith` |
| `{ "action": "shell", "resource": "powershell -File .opencode/scripts/check-source-trust.ps1*", "effect": "allow" }` | the same five |
| `{ "action": "shell", "resource": "powershell -NoProfile -File .opencode/scripts/check-source-trust.ps1*", "effect": "allow" }` | the same five |

- **The `websearch` holder set is MINIMAL: `ui-ux-expert`, `software-architect`, `developer`.** It
  is derived from `.opencode/pipeline.json`'s `profiles.spike`: the authors (`ux` → `ui-ux-expert`,
  `technical` → `software-architect`, `code` → `developer`) and the reviewers
  (`ui-ux-expert` → `software-architect`, `software-architect` → `ui-ux-expert`, `developer` →
  `software-architect`) are the **same three roles**, so the search set is exactly the roles that
  write or review a research artefact. The **eight other blocks** (`product-owner`, `qa-expert`,
  `tester`, `machinist`, `toolsmith`, `curator`, `auditor`, `orchestrator`) carry **no** `websearch`
  rule — the opening catch-all deny stands, and `webfetch` is unchanged for every role.
- **The rule shape** is the shipped `webfetch` precedent: appended **after** the opening catch-all
  deny (V2 is last-match-wins, so an appended `allow` wins), resource `*` (the query is free text —
  a resource pattern cannot spell it), and no `.opencode/scripts/*` wildcard, no blanket allow. The
  `set-permission` action re-emits the chain-deny family last on every write, so none of the 18
  rules can win a compound command.
- **The linter consumer set is MINIMAL: `ui-ux-expert`, `software-architect`, `developer`,
  `tester`, `toolsmith`.** The three spike roles author and review the artefact (they run the
  linter as their own pre-submit check); `tester` verifies the artefact at testing; `toolsmith`
  authors the script and must run its `-SelfTest`. **Not `qa-expert`** — it holds no shell grant
  beyond the test-tree runner (`powershell -File .opencode/tests/*`) and is not a consumer.
  **Not `auditor`** — it grades the record rather than linting a research artefact (a judge is not
  handed the lever for the predicate it judges); **not `curator`** (it documents the standard in
  `docs/agentic-pipeline/source-trust-standard.md`, it does not lint a record);
  **not `product-owner`/`machinist`/`orchestrator`** (they file scope, own the machine, and
  orchestrate). Every excluded role's deny is a **direct-grant deny**: **`wrapper-reachable`** for a
  wrapper holder (`developer`, `tester`, `auditor`), **`cannot run`** for a non-wrapper role.
- **Both spellings per script** (`powershell -File …` **and** `powershell -NoProfile -File …`): the
  skill spells one and a brief typically spells the other, and an exact script-path glob covers only
  the prefix it was given (#3181). A single-spelling grant is the #3243 dead-tool defect wearing a
  green.
- **Runtime note.** All three rule shapes (`shell`, `skill`, `websearch`) are resource-pattern
  rules for tools the session already has, so they are **re-read in the running session** and reach
  a dispatched role on its very next attempt — no restart. A genuinely absent *tool* is still a
  **fresh session** (G-001), not a restart; and a denial a granted role sees is a **scope or
  spelling** mismatch (invoke the script repo-root-relative from the repo/worktree root, one command
  per call), never a propagation delay.
- **Two landing targets, ONE landing (the rules must be effective in TWO files).** The
  runtime-effective config for a granted role's session is the **served root working-tree
  `opencode.json`**, not the spec-branch commit; the **committed spec tip** is what the static reads
  judge. So the 18 rules are applied **twice** via `set-permission --issue 3542`: with
  `--config-file .worktrees/3542/opencode.json` (the spec-branch copy the developer commits on
  `spec/3542` → the permission-only diff) **and** with no `--config-file` (the root serving file).
  `set-permission` is text-surgical and edits ONLY the `agents.<role>.permissions` arrays
  (re-emitting the chain-deny family last), so the human's `model` pins, `providers` block,
  `description`s and every other key stay byte-identical; the root file stays **dirty**
  (` M opencode.json`) and its human delta is **never** staged or committed. A worktree-only write
  would leave the `websearch` allow arm ungrantable in the served config (a permission denial) and
  the harness pin reading an un-granted root file.
- **The grant pin.** The harness pin `source-trust-lint and websearch grants reach their documented
  holders and no others` enumerates **every** (action/script, spelling, agent) cell over the live
  agent population — the `source-trust-lint` skill allow, both `check-source-trust.ps1` shell
  spellings and the `websearch` allow — asserting **allow** for each enumerated holder and **deny**
  for every other cell, with the visited cell count equal to the declared population (G-524, so a
  typo'd script name cannot report "all correct" over an empty scan) and a partial population
  reddening. Each deny cell is a direct-grant deny: **`wrapper-reachable`** for a wrapper holder
  (`developer`, `tester`, `auditor`), **`cannot run`** for a non-wrapper role. It is the #3243
  "a skill entry is not a grant" pin applied to a new script + skill pair — the same shape as
  `pipeline-checks scripts reach their documented consumers and no others (a skill entry is not a
  grant)`.
- **Also re-cut in the same pass (ST-3 owns `.opencode/scripts/test-scripts.ps1`):** the
  `spike-profile P17` allow-rule literals move from 21 / 22 to **25 / 26** for `software-architect`
  / `ui-ux-expert` — the four allows this grant adds to each expert role (`websearch`, the
  `source-trust-lint` skill allow and both `check-source-trust.ps1` shell spellings) — so the
  harness stays green on the slice's own grants. P17's `edit` count check (exactly 2 edit allows per
  expert) and its no-git-verb scan stay green: the added rules are skill/shell/websearch only.

### The tscircuit backend rebuild script — one per-script grant (#3584 D-SA-2)

**The reported gap (the ceiling).** The #3584 planning audit (`D-SA-2`, `.opencode/tmp/3584/triage.md`) recorded that ST-3 must run `powershell -File scripts/tscircuit-app/build-backend.ps1` to rebuild and stage `third-party-apps/tscircuit-editor/backend/tscircuit-backend.exe` (cargo build `--release --locked` + copy + sha256 verify + the package-budget measurement that prints `RESULT=OK`), and that the `developer` shell allowlist lacked that path (it held `cargo*`, `node*`, `pnpm*` and the `.opencode/scripts/*` wrappers, not `scripts/tscircuit-app/*`).

- **Granted rule (exact, one rule):** `developer` → `shell` → `powershell -File scripts/tscircuit-app/build-backend.ps1*` = `allow`, applied via `set-permission --issue 3584` (recorded in `.opencode/state/issues/3584.jsonl`; the chain-deny family re-emitted last). Not a `powershell*`, `scripts/*` or `scripts/tscircuit-app/*` glob — the trailing `*` covers the script's own arguments only, and no `-NoProfile` spelling is granted (the brief and plan spell `-File` only; a role that needs another spelling reports it).
- **Minimal role set, with the reason per role.** `developer` only — it is the role that executes ST-3 (authored build + staged binary commit). Every other role is deliberately **excluded**: `toolsmith`/`machinist`/`curator` own tooling/machine/docs and never build this product slice's package binary; `tester`/`auditor`/`qa-expert` are judges or test authors (the script mutates the committed staged binary and the package budget — not a read-only verification instrument, and a judge is not handed the lever for the predicate it judges); `orchestrator` records the round and holds `cargo*` but does not build product binaries; the three shell-free planners (`software-architect`, `ui-ux-expert`, `product-owner`) hold no shell grant by design; `product-owner` files scope. A later role that genuinely needs the script is a NEW argument pinned in the same pass, never pre-granted. The exclusion is a direct-grant deny: for `tester` and `auditor` (both hold `run-exitcode.ps1`) the script is **`wrapper-reachable`**; for every other excluded role — `toolsmith`, `machinist`, `curator`, `qa-expert`, `orchestrator`, `software-architect`, `ui-ux-expert`, `product-owner` — it is **`cannot run`** (no wrapper).
- **Spelling and runtime note.** The sandbox matches the typed command string, so invoke it repo-relative from the repo/worktree root (`powershell -File scripts/tscircuit-app/build-backend.ps1`); one command per call (the chain-deny family still denies `&&`/`;`/`|`). A resource-pattern rule for a tool the session already has is re-read in the running session, so the developer reaches it on its very next attempt — no restart.
- **Owed follow-up (disclosed, not claimed):** the G-534 two-direction harness pin over the live agent population (allow for `developer`, deny for every other block, both invocation spellings) was **not** added in this planning-phase minimal grant, which was bounded to the machine action + this documentation; it is listed in the Machinist's #3584 report as an open follow-up.

### The `run-exitcode.ps1 -Command` wrapper exception (Spec #3614)

**Why this subsection exists.** A granted general-purpose command runner turns every per-script deny into an available path, so a per-script deny must never be read as "this role cannot run that script". `opencode.json` is the authoritative source and this page is its readable summary; this subsection states the exception once so every deny cell can carry an honest token.

**The wrapper-holder set (derived from `opencode.json`).** `run-exitcode.ps1` is granted to exactly **three** roles in **four** rule lines: `developer` (`opencode.json:326`, `powershell -File .opencode/scripts/run-exitcode.ps1*`), `tester` (`:432`, the same `-File` spelling), and `auditor` (`:687` the `-File` spelling and `:688` the `-NoProfile -File` spelling). A grep of `opencode.json` for `run-exitcode` returns those four lines and no others (the harness pin `pipeline-checks scripts reach their documented consumers and no others (a skill entry is not a grant)` pins that same holder set: `FileRoles` = `developer`, `tester`, `auditor`; `NoProfileRoles` = `auditor`). The **non-wrapper roles** are the other eight agent blocks: `product-owner`, `software-architect`, `ui-ux-expert`, `qa-expert`, `orchestrator`, `curator`, `toolsmith` and `machinist` — none holds a `run-exitcode.ps1` rule.

**The child-process principle (`run-exitcode.ps1:96-109`).** The wrapper writes the caller's `-Command` string verbatim to a temp `.ps1` file (`:96-99` — its own comment calls it a verbatim transport, appending only the `| Out-String` drain and the exit-code trailer), then spawns a child `powershell.exe` with `-NoProfile -ExecutionPolicy Bypass -File "<temp>.ps1"` (`:101-109`, via `Start-DetachedProcess`) and prints the child's `EXITCODE=<n>`. **The sandbox matches the typed shell string, not a child's argv.** That principle is already recorded in this page: "the sandbox matches the **typed** string, never a quoted child's argv" (the #3448 execution note), "the tester's sandbox ends at the process boundary" (`## Shared baseline`, External-session live capture), and "the gate matches the AGENT'S COMMAND STRING, not the processes a script starts" (the #3197 in-session reload note). So a wrapper-holder role can run **any** script through `powershell -File .opencode/scripts/run-exitcode.ps1 -Command "..."` whether or not it holds a direct grant for that script. The wrapper is neither removed nor narrowed by this slice (`opencode.json` is zero-diff; removing or narrowing the wrapper is a separate design decision).

**The two tokens — the rule every per-script deny follows.** Every per-script deny assertion in this page carries exactly one of two literals:

- **`wrapper-reachable`** — the role is a wrapper holder (`developer`, `tester`, `auditor`): the script is denied as a direct grant, but it can still be run through `run-exitcode.ps1 -Command`. No wrapper-holder's per-script deny may read `cannot run`.
- **`cannot run`** — the role is NOT a wrapper holder (no direct grant and no `run-exitcode.ps1` rule): the deny is a real capability boundary.

**Proving `cannot run` (AC5, the negative).** For a non-wrapper role the map can prove the role genuinely cannot run a denied script: it holds no direct rule for the script and no `run-exitcode.ps1` rule (`grep run-exitcode opencode.json` → four rule lines across three roles only). For example, `software-architect`, `ui-ux-expert` and `qa-expert` are **`cannot run`** for `check-plan-drivability.ps1`, `test-scripts.ps1` and `telemetry-query.ps1` — none of the three is directly granted those scripts and none holds the wrapper. Conversely, a wrapper-holder is **never** recorded `cannot run` for a `.opencode/scripts/*.ps1` it is denied directly: e.g. `auditor` + `check-navigation-prose-retired.ps1` reads **`wrapper-reachable`**. A role that holds a script directly is a holder, not a deny cell (e.g. `orchestrator` + `check-plan-drivability.ps1`, `curator` + `ledger-audit.ps1`).

## Trunk reach — the audit, and the two holes it found (2026-11-28)

**The finding this section exists for.** Seven commits reached `main` as direct hand-commits in one session (`chore(permissions):`, `docs(pipeline):`, `fix(security):`, `chore(pipeline):`), each with a locally-true justification, and **no gate measured it** — `git grep` over `pipeline-state.rs` found no reference to trunk commits at all. The pattern, not any single commit, was the defect. The detector (`trunk-bypass`, `state-machine.md`) is the symptom-watcher; **this section is the cause audit**, because a detector over a reachable grant is worth nothing.

**Who can write the trunk, read from the live config over all 11 agent blocks: NOBODY.** Every block denies `git push origin main`, `… master`, `… HEAD:main`, `… +main`, `… --force origin main`, `--all`/`--mirror`, and every `upstream` trunk form. The only two roles with any `git push` reach at all are **`developer`** and **`qa-expert`/`tester`**, and both are scoped to `HEAD:spec/*` — the delivery branch, never the trunk. `software-architect` and `ui-ux-expert` hold no git verb; `auditor` and `curator` are read-only. That is re-asserted by the pin `trunk reach: no role can push main, and delivery reach is spec-scoped`, which enumerates **15 trunk spellings × 11 blocks** and asserts `deny` on every cell.

**The seven commits were therefore NOT made by an agent route.** The record confirms it: all seven carry the serving checkout's author identity (`Coder (via opencode)`, `coder@opencode.dev` — the repo's configured `user.name`/`user.email`, i.e. whatever ran `git commit` in this checkout), and `.git/hooks/pre-commit` — the composed guard against main commits — **`exit 0`s unconditionally with its entire body commented out**. So the guard that would have caught them is inert regardless of identity, and `git push origin main` would have been refused *by the agent sandbox* but the commits were created and pushed by a route outside it. **Two mechanisms, both defeated: the permission layer only bounds agent tool calls, and the commit hook is disabled.** That is the real defect this audit records; the detector is the instrument that would have made the consequence visible.

**Two reachability holes found and closed while auditing** (both were live, both found by the new pin rather than by reasoning):

1. **A bare `git push` and a bare `git push origin` were ALLOWED for `developer` and `orchestrator`.** The blocks carried a catch-all `git push*` → `allow`, and while many `git push origin <trunk>` spellings were denied, the two **refspec-less** forms were not: `git push` pushes the current branch's upstream, and from a root that is on `main` that IS the trunk. Fixed by **removing** the `git push*` allow from both blocks (`set-permission --decision remove`). Everything the blocks legitimately push — `HEAD:spec/*` — has its own narrower allow, so nothing lawful was withdrawn. **A prefix allow is a grant of the whole family, and the deny list enumerated spellings rather than the family** — the same "the allow is a prefix" hazard `permissions.md` already documents for `HEAD:spec/*`, found one level up.

2. **`git -c core.editor=true *` matches `git -c core.editor=true push origin main`.** `developer` holds that allow (for `git commit`'s editor), and it is a **prefix whose trailing group is optional**, so it matched a push that no `git push …` deny can see — the command string simply does not begin with `git push`. Closed with a targeted `git -c core.editor=true push*` → `deny`, which is deny-only and cannot remove any reach the role needs (the editor form is for commits).

**Both are recorded here rather than silently patched**, because the class is the point: **a sandbox's trunk guarantee is only as strong as its weakest prefix allow**, and an allow added for a different verb, an allow for a bare form, or an optional trailing group all silently re-open the trunk. The pin now covers the `-c core.editor` spelling explicitly, so re-introducing either hole reddens.

**What this audit does NOT claim.** The reachability holes did not commit anything — no agent route can, given the above. Closing them narrows what a compromised or mistaken agent *could* do, and it is defence in depth, not an account of what happened. The trunk writes in the record came from a route that bypasses the permission layer entirely, and the durable fix for THAT is the commit hook (human-owned, currently disabled) plus this detector making the consequences visible.

**Answer a reported denial by finding the ALREADY-GRANTED route first (#3243).** Three denials came out of one implementation round, were reported as capability gaps, and each turned out to be **reachable through a grant the role already held**. The defect was not a missing rule; it was that no reader could find the route. So the durable answer here is documentation + a harness pin, **not** a wider allowlist. The pin is `a permission need is answered by an already-granted route (documented equivalents)` in `test-scripts.ps1`; it asserts each route below ALLOWED **and** each deliberate denial still DENIED, so a later "grant everything" pass has to argue with a test.

- **A grant matches the exact command STRING the caller types — never a file, and never a second spelling of its path.** This is the root cause of the #3243 "dead tool" report and the lesson worth keeping. The grant is `powershell -File .opencode/scripts/cargo-isolated.ps1*`, so it matches a **root-relative** invocation **only**. From a developer's worktree the same script is `../../.opencode/scripts/cargo-isolated.ps1`, and by absolute path it is `C:\Code\fredo\...` — **neither is the granted string**, so both are denied **even though the role holds the grant and the file exists** — a spelling deny, not a capability one: it is **`wrapper-reachable`** for the developer (it holds `run-exitcode.ps1`, `opencode.json:326`). Two developers independently hit this and were right to report it. The rule for briefs: **invoke scripts by their repo-root-relative spelling, from the repo root.** A tool that is not committed is doubly unreachable — it has no copy in the worktree at all (the worktree was cut before it was authored), which is a **repo-state** fact, not a permission one. The harness pins both non-matching spellings (`../` and absolute) as DENY so the distinction is measured rather than remembered.
- **Realigning a DIVERGED developer worktree needs no `git reset --hard`.** `developer` already holds `git rebase*` and `git checkout*` (with `git restore*`). Rebase **replays local commits onto the moved `spec/<N>` tip**, which is the correct operation for a branch that has diverged rather than merely fallen behind; a **detached checkout of the tip** (`git checkout --detach origin/spec/<N>`) lands exactly on the tip and discards local commits — `reset --hard`'s HEAD effect — without wiping the working tree. `git reset --hard` stays **denied** on purpose: it destroys uncommitted work with no record and no confirmation, and the machine already owns the sanctioned clean-slate pair (`remove-worktree` / `create-worktree`). Both realign routes are pinned ALLOWED and `reset --hard` pinned DENIED.
- **The cargo wrapper's actual value is `--target-dir`, and that is already accepted by every existing verb rule.** `developer` holds `cargo*`; `tester` holds `cargo check/clippy/test/build`; all cover the wrapper's whole argv, so an explicit escape-hatch target dir needs no grant at all. The wrapper is worth having for its **shared default** (the converged `apps/tauri/src-tauri/target` dir, so the `llama-cpp-sys-4` OUT_DIR-keyed engine build is reused instead of re-paid per issue), and the legacy explicit escape-hatch path `.opencode/state/cargo-target` is gitignored, so a target dir there never dirties a tree. Where the wrapper cannot be invoked, `cargo <verb> --manifest-path apps/tauri/src-tauri/Cargo.toml --locked --target-dir .opencode/state/cargo-target` is the **disclosed equivalent** for that escape-hatch path — the same capability, on the already-granted verb.
- **`2>&1` is refused on purpose, and the route is `run-exitcode.ps1`.** A PowerShell redirect is not a command join, but `2>&1` contains a literal `&` and the **chain-deny family matches `*&*` anywhere in the string**, so a redirected run is denied while the identical command unredirected is allowed. This is **intended, not a gap**: narrowing `*&*` would re-open the `&` call/background operator, a far larger hole than the convenience is worth. `run-exitcode.ps1` is the sanctioned route — it captures stdout *and* stderr and prints an `EXITCODE=<n>` line, which is also what makes an exit-code assertion possible without a shell chain. Both directions are pinned (`cargo test --lib` ALLOWED, `cargo test --lib 2>&1` DENIED).
- **A truncated command's spill file stays unreadable, and that is by design.** Output past the shell's size threshold spills to `~/.local/share/opencode/shell/**`, which **every** role denies via `external_directory`. Do not read the spill: project the field with `gh … --json … --jq` (the existing allowlist already covers it), narrow with a targeted `grep`, or rely on a **background** command's output arriving inline on its completion notification. The Machinist reproduced this denial on its own tooling this pass (`Get-FileHash`, `certutil`, and reading a background `.out` were all denied) — the denial is uniform, so it is a known constraint rather than a per-role fault. Note the corollary: **the role that owns `opencode.json` holds no hashing command at all**, and no hashing command is granted to it, so it cannot self-serve the ability to verify the config hash it maintains — an operator verifying a hash must do it outside the sandbox (recorded as an open tool-access gap).

**Reading a large record without a `--jq` grant (the correction that mattered).** An earlier report claimed the sandbox denies `gh … --jq`. **It does not**, and the claim cost cycles. All three forms work under the existing `gh issue view*` allowlist:

```
gh issue view <N> --json title --jq .title
gh issue view <N> --json comments --jq ".comments[].body"
gh issue view <N> --json comments --jq "[.comments[].body]"
```

The failure agents actually hit was **gh's own argument error** — `cannot use --jq without specifying --json` — misread as a sandbox refusal. **No `--jq` permission is owed and none is granted** (a `--jq` rule in `opencode.json` is the wrong lever; the allowlist already covers the invocation). The real defect was truncation spilling to `~/.local/share/opencode/shell/**`, a path every role denies; the `pipeline-state` skill now documents the projection recipe instead. Reading the spill directory remains **denied by design** — dump-then-read is a worse trade than teaching `--jq`, and a broad home-dir read would widen every role's reach for a convenience.

**In-session reload, and what the gate actually matches (#3197).** A **resource-pattern rule for a tool the session already has** is re-read in the running session, so such a grant applied mid-run reaches an already-running agent on its very next attempt — an appended `allow` admits it and an appended `deny` refuses it, both reversed by their removal. Two consequences, both operational:

- **A mid-run permission need is answered by the ALREADY-GRANTED route, never by "wait for the restart".** The working pattern is the pre-granted script runner: a role that may run scripts under its scratch tree can invoke through them what it may not invoke directly, and the round states which route it used.
- **The gate matches the AGENT'S COMMAND STRING, not the processes a script starts.** So a grant is a statement about what the agent may TYPE, not about the capability it holds — a general-purpose runner therefore confers everything its body can invoke. Never grant one (the existing runner grants are thin, single-purpose wrappers), and never read a denial as a capability boundary.

## Final-report issues section (required)

Every agent's **final report** back to the Orchestrator MUST end with an
`## Issues & tool-access gaps` section listing:

1. **problems** you hit (blockers, stalls, confusing behavior),
2. **tools/commands you could NOT use** (and why - permission denied? not installed? wrong path?),
3. **tools you would like to have** (and what you would use them for),
4. **recurring ad-hoc scripts** — any launcher, port probe, config inspector, or receipt script you improvised under `.opencode/tmp/<issue>/`, with its path and how many runs/rounds it recurred (a one-off dump stays ad-hoc; a script run more than once is a promotion candidate the Orchestrator routes to the Toolsmith; the motivating case is #3077).

This is the channel by which the Orchestrator learns about subagent pain points. If you had no issues,
state that explicitly ("none"). The Orchestrator reads this section and routes/tracks the gaps.
