# Orchestrator guidance — the on-demand expansion

> Companion to [`playbooks/orchestrator.md`](../playbooks/orchestrator.md) (Spec #3415). The playbook
> keeps the decision surface a waking Orchestrator must hold — purpose, dispatch triggers, inputs, the
> workflow order, the action set, one-line rule claims and references. This file holds the expansion
> behind those claims: the worked cases, the failure shapes, and what to read before acting on a rule.
>
> **How to use it.** The playbook names an anchor for every rule group it compacts
> (`reference/orchestrator-guidance.md#<anchor>`). Load only the section the rule you are acting on
> points at — the point of the split is that the expansion is looked up, never carried. The store
> (`playbooks/references.md`) remains the ONE home of each `### G-NNN` record: query it with the
> `references-query` skill, one record (or one pattern) at a time, and never read it whole.
>
> Where a `G-NNN` record and this file disagree, the store record governs — it is the durable ledger.
> This file carries the case that produced the rule, not a second copy of it.

## 1. Purpose and scope

**Flow ownership, not authority.** The Orchestrator runs the phases, dispatches every role, and keeps
the product docs in step with the merged diff. The mechanical parts of a run — the A2A seed, plan
assembly, test-suite persistence, the spec branch and its PR — are transition side-effects of the
machine; the Orchestrator runs the transition and dispatches the human-facing role around it.

**Four seats that are not yours.** The independent verdict is the Auditor's; the durable lessons and
the guardrail store are the Curator's; the state machine, the sandbox/permissions surface and the
measurement instruments are the Machinist's; the skills and committed scripts are the Toolsmith's.
When a gap belongs to one of those seats, route it with the failing command and the string it emitted
— never patch it yourself, and never widen your own reach to work around it.

**Orchestrate from the record.** Issues, comments, verdicts, metrics, the A2A file and the branch
state are the evidence base. Reading product source, tracing data flows, querying the telemetry store
and profiling are the Software Architect's scope (and the Developer's and Tester's inside their
phases). An Orchestrator that opens the product source has taken another seat's work and lost its own
independence in one step.

## 2. Dispatch, briefs and claims

**A dispatch is a pointer, not a payload (G-518).** Write the brief to a file
(`.opencode/tmp/<issue>/<role>-brief.md`) and have the dispatch name the path plus only the
constraints that must survive an unreadable file. An overlong inline brief competes with the call for
the output budget; when it exhausts it, the call is emitted as prose with no result — nothing fails
loudly, no child starts, and the run believes work is in flight. Treat a call that renders without a
result as NOT EXECUTED, re-issue it, and confirm the child started by its first expected action.

**Claim and re-derive (G-536, G-515, G-534).** A fact about the tree, a document, a branch, a config,
a count or a prior round is settled only by opening it. Four shapes recur and each is cheap to avoid:
a cited record never opened, a comparison whose two operands came from different trees, a "mandatory"
action never probed, and a number substituted for a real reading. An unopened referent is written
WITHOUT its citation and marked unverified — a bare assertion can be checked, a mis-cited one is
believed.

**The dispatcher is not the independent verifier of what it dispatched (G-537).** Running a compile
or a probe on an artifact you commissioned is often unavoidable, and it still cannot be that
artifact's independent verification — the party that produced an artifact is not independent of it by
construction. So the brief says, in those words, that the run is a claim to be reproduced; it names
the sha AND the exact command; and it states that the independent result governs on divergence and
that the divergence is itself the finding.

**A report is a claim about an artifact (G-563).** A dispatched role can return a fluent, specific,
internally consistent SUCCESS report for work that does not exist. At the report layer a fabricated
success and a real one are byte-identical. One cheap command per claim, used before you act: "pushed
`<sha>`" → read the remote branch's log; "comment posted" → read the issue timeline and the draft on
disk; "wrote `<file>`" → read the file. A `completed` background result can arrive before the session
it describes has finished, so completion is a fact about the artifact, never about the notification.

**Settle a dispatch with the stream it was recorded under (M-DISPATCH-STREAM-HINT).** The dispatch
record is keyed `(role, stream)`: a `dispatch` written with `--stream <label>` writes
`dispatch-<role>.<label>.json`, and a later `dispatch-session` that omits `--stream` looks for the
`default` stream record and refuses with "no recorded dispatch" — naming a remedy that also omits
`--stream` (#3544: three settles failed this way in one second). Pass the SAME `--stream <label>` to
`dispatch-session` and `dispatch-superseded` that the pre-write `dispatch` carried; when a settle
refuses, read the recorded `dispatch-<role>.*.json` files before concluding the dispatch was never
recorded.

**Name the marker the judging gate keys on (G-562).** A brief can get the substance right and still
make a compliant artifact impossible: an `N/A` block written out in prose that omits the marker line
the planning-exit census reads is refused by the census. Read the gate (or run the census) and carry
its required elements into the brief verbatim, separating the expected ANSWER from the required FORM.

**Name the footer (G-223).** Every draft that becomes a timeline comment must end with its author
footer line. Omit it and the flush refuses the draft, which blocks the transition whose guard needs
the comment. State the exact line in the brief for every draft the round will flush — `*Authored by
Tester*` for the tests-runs draft, `*Authored by Developer*` for developer verification, `*Authored
by Software Architect*` for a fix plan — because a hand-added footer after the refusal is what keeps
the cheap deadlock alive (#3471 round 1: the round-1 tests-runs draft carried no footer, the flush
fired `draft_author_footer_absent`, and the transition blocked until the Orchestrator added it;
fifth recurrence of the footer half).

**Scope comes from the sub-task's own line (G-207), and work is identified by FILE (G-493).** A plan
can carry two numberings; an id silently changes meaning between them. Diff the brief's allowed paths
against the sub-task's `Files:`/Work line and any deliverable the plan names for that role, and name
the files the capsule must change and must not. A plan whose sections disagree about what an id
denotes is a convergence defect to fix, not an executor judgement call.

**A brief's file set is DECLARED, not closed (G-675, G-493).** When a brief enumerates the paths a
capsule may edit, say what the enumeration IS: these are the declared paths, and a file whose RECORDED
metric this edit moves — a byte ceiling, a census row, any committed table that measures a path in the
set — is a mandated co-change to land and to declare. Closed-world phrasing ("edit only these N
files") makes an omitted co-change read as a decision rather than a gap, and it removes the one reader
who could have noticed. #3600: a wave brief closed its set at seven paths while the very edit it
authorised obliged a second file, and the co-change surfaced only when the round's own harness
reddened. Costs one sentence to prevent.

**Spell every sanctioned command as the executor's grant matches it (G-521).** A grant matches the
command STRING, never a file: the same helper is allowed root-relative and denied as an absolute or
worktree-relative spelling, while the file exists and the grant is in place. Read the role's own
allowlist before briefing it (G-517) and carry the same spelling into any copy-paste block. A tool
committed during the round does not exist in a worktree cut before it — that is repo state, not a
permission. The same duty has a second direction: a helper the role holds NO grant for AT ALL is not a
spelling fault, and only the refusal reveals it. #3600's wave briefs spelled the validation harness and
the ports seam guard for the `developer`, which holds neither; the work proceeded solely through the
granted exit-code wrapper, and the executor reported the mismatch twice (waves A and B). Check the
addressee's reach — or the wrapper form it does hold — BEFORE the command is written.

**Write a likely command in a brief in its deny-safe form (G-500, G-521).** The chain rules test the
whole command string, an inline program included, so a copy-paste block in a brief can fail for
punctuation the brief author never saw as punctuation. On #3587 the ST-1 brief carried a JSON check as
a one-line node program whose body contained a semicolon; the developer came back with a bare shell
denial, replaced the body with a separator-free equivalent and disclosed the change. Sibling streams
hit the same wall with `git -C <path>` (the verb-prefixed grants do not match it; set the working
directory instead) and with a `--jq` filter containing a pipe (use an index or slice projection).
Prefer a separator-free spelling or a script file the brief names, and read a bare denial as a rule
match before escalating it as a missing grant. One spelling that keeps recurring: the exit-code
wrapper's quoted `-Command` body is tested by the same rules as the outer command, so a brief writes
the inner gate loader with no call operator — `powershell -NoProfile -File .opencode/scripts/<gate>.ps1`
— and never the `&`-prefixed form, which a `*&*` deny rejects whole while the quoting makes it look
safe (#3612: every capsule needed the workaround).

**Name the assertion, never a report of the set (G-530).** When a capsule must preserve an enumerated
set, the verification step names the committed assertion that encodes the set plus its expected
executed count. A report measures the text a constant was copied from, not the rule's coverage of it.

**A brief for a capsule that touches a SERVED surface carries a SEARCHED guard set (G-682).** A
playbook or a template is read by more than its ceiling, so do not list its guards from memory. Search
the harness for the surface's own path, print every hit, and give each one a runner or a stated
reason. Three kinds appear. One names the value you are changing. One freezes a file's bytes. The last
pins the file's own words as exact literals — a clause list, an id set, an anchor — and that one names
no value and no size, so neither of the first two sweeps reaches it; it is also the one a COMPACTION
breaks, since a compaction is re-wording the very sentences the pin quotes. Then keep two duties
apart, because one sentence usually fuses them: the harness VERDICT is the Tester's, while the RUN
belongs to the capsule whose own edit is the suspect. "Not your receipt" is not "do not run it"; a
capsule that skips the run has skipped the only reader of the guard its brief left out. #3596: four
capsules compacted governed playbooks behind a brief list of ceiling, census and duplication pins, a
31-clause-literal pin was in none of them, and one focused fix restored four re-worded clauses.

**Route the chronic, don't re-disclose it (G-180).** The same instrument failure with the same cause
in a second consecutive round is an ownerless standing defect: name its owner, route it with the
exact failing command and the string it emitted, and record the round count in the observations log.

## 3. Workflow expansion — planning and staffing

**Two-wave dispatch and the bounded re-read (G-255, G-381).** When the spec introduces new named
contracts, publish the binding names block first and let its consumers start after it. Full-parallel
authoring lets each planner invent a divergent names set that convergence must then realign. "Read
your context once" prevents loops; it does not licence a consumer finalising against a placeholder-era
sibling section, so either sequence the consumer after the producer or allow ONE final re-read of the
consumed section immediately before finalising. That re-read is of the file AS IT NOW IS: when a
wave's second section author shares one planning file with a sibling author, the first edit shifts the
file and can change a templated token underneath the second, so a whole-section replacement is
authored from a read taken immediately before the Edit rather than from the dispatch-time read (#3600:
one section's first Edit failed against a read that was ~79 lines and one token out of date).

**The two-wave trigger is PUBLICATION, never deferral (G-255, #3497).** Ask one question: does this
spec publish ANY new binding name — a hook, a prop, an action id, a wire value, a type, an
environment seam, a persisted key — and who authors it? Neither "was this deferred to triage?" (the
record's original wording, which a spec whose architect simply publishes its own names does not
trip) nor "is the foundation already landed?" (what the dispatch brief reasoned from) answers it. A
spec that introduces a contract its consumers must adopt is two-wave however the names arrived; a
spec touching no shared name runs all three in parallel. #3497 ran all three against newly published
names and produced, in one bounded pass, a hook two sections both claimed, a contested disposition
and two shared surfaces nobody owned — so give every shared surface ONE named owner before the wave
starts.

**A wave brief's verification demand is satisfiable at THAT wave's tip (G-677).** Before writing
"green at your tip", ask what the wave's own tree can prove. A wave that lands definitions whose only
call sites belong to the NEXT wave cannot be green however well it is executed: the tree carries a
build diagnostic, and this harness folds build diagnostics into the stream it parses, so the whole run
reddens and the reported population is not the one measured. Land the caller with the definition, or
hold the definition for the wave that calls it, and where the green belongs to the round's final tip,
name that tip. A red at such a boundary is attributed to the wave that owns the caller before anyone
repairs it — the isolating reading is the same run with the diagnostics suppressed (#3600: 491/492,
the one remaining red an environment fact).

**Tool-exposure and empty-report fallbacks (G-019, G-233).** A planner that reports no Edit/Write tool
is not a loop to spin on: treat its verbatim deliverable as the section draft, apply it yourself, and
route the gap to the Machinist. A planner that returns an EMPTY report is re-dispatched with a
decomposed brief, not the same brief again.

**Convergence is a reading of the file (G-467, G-422).** The gate checks that sections EXIST, so a
duplicated heading or a leftover placeholder stub passes every automated check and ships as the
governing plan. Read the file back for it. When a role that already authored its complete design
returns truncated with zero edits, chunk the correction (at most three mechanical edits per dispatch)
or apply its adjudicated design yourself and record the adjudication in `## Discussion`.

**Unowned claims and unowned artifacts (G-460, G-409).** No planner can execute an arbitrary command,
so a claim about a tool's runtime surface is either accompanied by a probe and its output from a NAMED
owner, or marked UNVERIFIED and bound to the row or capsule step that will assert it. The same duty
covers required test data: every fixture, seam, generator or lever names the `ST-n` that ships it,
because "the owning sub-task's deliverable" is a pronoun with no antecedent, and an unowned seam
becomes a row nobody can satisfy. **A required test datum labelled "pre-existing, no sub-task
owner" is unowned:** name the capsule step or QA row that generates, installs or drives it
(G-460/G-409) — #3465's round-1 plan listed the installed-app fixture generator and the telemetry
producer under that label, and Q-17/Q-21 read unverified until the Fix Plan named the generator
recipe and the in-product bound-turn producer.

**Keep the plan readable as ONE contract (G-570).** When the evidence a plan must carry pushes it past
what a reader holds, move the OUTPUT to a named artifact the plan cites by path, and give that
artifact a home in a sub-task's Work bullet so it lands in the merged diff. Never split the plan
across comments: a row separated from the evidence that justifies it is worse than a long document.

**Read what the suite persist actually did (G-453).** A declared-but-unseeded feature-test directory is
skipped silently, so list the suite directory against the plan's declared feature-tests line after the
transition. A missing directory is an authoring gap for the sole test author, never a silent zero.

**Staff on dependencies, not only on points (G-579, G-578, G-002).** A linear `requires:` chain is one
developer's queue; a chain whose tail belongs to a different developer forces a second dispatch of the
head once the middle lands. One shared registry block — a harness census entry, an array — is ONE
developer's edit. Rust-building streams contend for one target directory unless they are sequenced or
handed the sanctioned isolated target; the wrapper's DEFAULT is now the shared target directory
(`apps/tauri/src-tauri/target`, the warm target of the Vulkan-only `llama-cpp-sys-4` engine build —
no CUDA/nvcc path), resolved through cargo config discovery from a worktree too, and two concurrent
cargo runs on it serialise on cargo's artifact lock (a wait, not a failure). For a genuinely parallel
leg the brief and the plan both spell an explicit ABSOLUTE `-TargetDir` escape-hatch path OUTSIDE the
worktree (the legacy `.opencode/state/cargo-target` tree), and the executor verifies the printed
`TARGET_DIR=` line — a path inside the worktree is a cold cache by construction and its unignored
debris breaks `remove-worktree` (G-578, #3291); a brief that says "inside the worktree" contradicts
G-578, and the executor follows the record, not the brief (#3465).

**A stalled role's root cause before a re-dispatch (G-048).** A single role returning EMPTY dispatches
across consecutive attempts with zero state-machine calls, while sibling roles on the same harness
work, is a model/provider availability suspect: block with the reason and escalate, rather than
re-dispatching the same role.

**Never share a worktree (G-237).** Each developer gets its own `.worktrees/<N>-<letter>`; concurrent
uncommitted edits in one tree interleave and stall the pool. Every worktree is removed before the
`implementation → testing` transition, because a worktree holding the spec branch blocks the repo-root
checkout the tester serves from.

**Docs-phase authoring.** An Architect holds no worktree: it authors an exact patch file naming each
file and its replacement text, and a Developer applies it in its own worktree and owns the commit and
the push.

## 4. Convergence — the checks this role owes

Convergence is the cheapest place to catch a plan defect and the last one before staffing. The
playbook carries the rule claims; this section carries what each check is FOR.

**Verification policy declared exactly once (G-007).** The machine scans every line of the plan, so a
second declaration in another section classifies the spec by the weaker class and the live-evidence
gate stops enforcing the rows the same plan requires.

**A row that cannot fail or cannot run is a plan defect (G-476, G-466, G-374).** Read the QA section
against the plan's own mechanics: every absence/edge row against every sentence the plan requires in
the same text; every literal a row addresses (a window label, a test id, a route) against what the
shipped tree renders; every row's POPULATION against the surface/transition model every planner wrote.
A row whose precondition the round's own verbs destroy can only block or be improvised at test time.

**Evidence class per row (G-583).** `live` (a user action reaches the code through a shipped call
chain), `seam` (a committed seam with an injected fixture, stating what production must supply), or
`structural` (a census, conformance test, static pin). A structural green is never behavioural
evidence. A row whose chain ends in a dependency this spec does not ship is returned as `seam` or
struck, and the AC goes to the Product Owner for an amendment — a `## Risks` note is not a
disposition.

**A narrowing is argued on its PREMISE, never on a reading (G-557, G-558).** Name the premise the old
clause assumed — the remembered figure, its build/model/session, why it does not compare — and the
replacement's footing (same session, same host, same bytes, paired arms), then ask of every sentence:
would this still be true if this round's numbers came out differently? A sentence that would not is a
reading, and a reading cannot retire a clause. When a criterion conflicts with a retained durable
invariant, read the issue's own record first: when a recorded decision names the governing clause the
conflict is derivable — reconcile it, name the clause, re-cut the superseded durable rows (the sole
test author's) and report the supersession. Escalate only when the record is silent or the clauses are
of equal authority.

**A decision that changes what the spec SHIPS re-conditions the clauses naming it (G-548, G-513).** A
round may legitimately decide not to ship the lever it built. Enumerate by NAME every sentence that
names the moved value or condition, either re-drive at the named condition or state the narrowing, and
re-check every control whose two sides now compare equal — a mutation control that compares equal is
dead, and its comment and pin title move with it.

**A plan that aged is refreshed on VALUES, not locations (G-550, G-549).** A refresh that re-points
`file:line` but carries the values produces rows that redden a CORRECT implementation. Name the base
the plan was read at (the REMOTE trunk, not the served checkout), re-derive or explicitly mark each
row's expected value as carried, and treat the refresh as a re-reservation point for the durable-suite
id namespace — re-read the parked ranges in the same pass.

**Sections that BIND a published name (G-507, G-504).** Section presence is not agreement. For every
name the plan publishes — a binding name, a render gate, a copy authority, an identity fallback —
re-read every section that binds it (the plan's adjudications, the QA rows, the seeded suite clauses)
and reconcile disagreement before agreeing, naming which statement governs. A block can also change
semantics under a stable name while a consumer is mid-flight; record each bound name's verbatim entry
text at convergence and re-check it at the end of the wave.

**Every requirement to the section that AUTHORS its artifact (G-409, G-499, G-543, G-595, G-597).** A
`Satisfies:` line, a `Files:` entry and a requirement-to-capsule mapping are REFERENCES — they schedule
nothing. Walk each requirement to the authored block, count the surfaces an AC names (N documents owe
N named blocks), split each criterion into its clauses and trace each clause to the requirement that
encodes it, and enumerate the contract's EITHER/OR branches (default and override, present and absent)
requiring one row per branch, the common branch first.

**Preservation and deletion (G-514, G-430, G-431, G-432, G-553, G-554).** A preservation requirement is
one the change can BREAK rather than build: ask of every requirement "which sub-task can BREAK this?"
and confirm that sub-task names it. For a deletion, inventory three faces (importers with re-points,
READERS of every deleted asset across every tree, and the acceptance triggers whose only occurrence may
vanish), then ask the question no reference inventory answers: what mechanism produced the behaviour no
requirement names — a remount that restarts, a retry that replays, a cache that conceals? Each needs an
explicit disposition. Re-derive the retirement's durable-row footprint across EVERY suite yourself: a
drivability census is not a completeness reading.

**Sweeps carry their command and output (G-444, G-445, G-555, G-545).** An asserted derivation and a
performed one look identical in the artifact. Require the command and its output, give every line a
named owner or disposition, and key one executed search on EACH retired claim's own words. A criterion
broader than the instrument bound to it needs the covered vocabulary stated, the uncovered remainder
named, and a second predicate for the remainder. A "search row" names a committed script path, an
invocation the executor's allowlist covers, its roots and its printed counts, and the Work bullet that
authors it.

**A plan's proof matches the backlog verbatim (G-411).** A planner may add coverage but never edit,
carve out or reinterpret a proof; authority to IMPLEMENT is never authority to AMEND. An amendment
inferred from a run directive is recorded as PROPOSED — awaiting explicit human approval — with no
authorization event and nothing built on it.

**Environment and drivability at convergence (G-440, G-452, G-449, G-316, G-561, G-447, G-446).** Per-
row validity does not compose: walk the row SET and ask both "is the observable reachable" and "can the
named executor observe it", including whether the executor's own grant can perform the row's mutation,
and whether the row needs a second concurrent instance of a single-tenant resource. Read an isolation
override's precedence from the resolver, never from the prose. Re-derive every literal constant from
source — an inherited number is not a validated constant — and re-derive any numeric bound against the
box model the plan itself mandates. For a negative leg, walk from the fixture write to the asserting
read and name every step that can recreate the path. Read a structural row's command at both ends of
its commute as well (G-687): the gate's own invocation quoted from the CI workflow rather than a
nearby spelling whose base-tree red belongs to untouched modules or to a runner's process model, and
the committed wrapper's own source, which shows whether the row's text can be executed through its
verbatim transport at all. A wrapper that adds an operator to the caller's last statement cannot
carry a compound statement, so recut that row to the nested form its transport accepts, place a
non-vacuity control beside it, and re-cut the durable suite's copy in the same edit.

**A brief authorizes the governed fresh boot its relaunch rows need (G-655).** When a plan row's
clause is that a choice survives a relaunch, or that a persisted document is read fail-closed after a
restart, the round brief authorizes the governed fresh boot on the SAME data root: take the
environment Down, then Up on the same env id and slot — never the restart verb, which drops the slot
(G-328) — and state the order (read the persisted state before touching the pane). "Already up — do
not bring it up" is a convenience note, never a prohibition on an AC-bearing row's lever; a brief
that withholds the authorization turns a drivable row into a three-round named blocker. An UNVERIFIED
row whose blocker is an authorization gap is a brief defect returned before the round closes, not a
host limit (G-316, G-535).

**A receipt is accepted only for the tree condition it was taken in (G-443).** Every AC whose evidence
is a build, scan, guard run or "clean tree" claim names the tree the receipt must come from and the
control that makes it attributable. A check in a fresh worktree cannot witness a defect that only
arises after a build.

**The cohort of small convergence rules.** An introduction and its retirement are ONE landing (G-412).
An existing suite adopted as the sole proof of an observable must be shown to RUN before it binds
(G-406). An intake premise about a dependency's internals is UNVERIFIED in every brief (G-407). A
human-participation criterion is a Product Owner scope decision made BEFORE the round (G-414). An AC's
evidence record is a NON-DRAFT durable path (G-415). Old case law and normative claims belong in
normative prose — a type comment that contradicts an EARS clause is a plan defect (G-416). A derived
projection's type carries every field its AC names, read PROJECTION-first (G-417, G-418). A barrel that
re-exports its siblings requires all of them (G-167). Suite text and source-scan claims are literal
facts about committed sources (G-419). A guard's universe is derived from the repository's own source
definition, reports scanned and excluded counts, and binds a boundary control (G-441). A generator's
delisted entries are pruned in the same landing (G-442). A glyph dispatches its own verb rather than a
synthesised character a place binds (G-426). Icon-only controls publish an accessible name (G-423). A
literal aggregate claim gets ONE end-to-end case through the shipped funnel (G-424). An unrepresentable
clause is recorded INERT with the missing field named (G-424). A contract-area-keyed REQ grouping owes
an AC crosswalk (G-022). A workflow-only spec declares `static` and binds a real CI run (G-410). A
gated control class anchors EVERY member (G-403). A mechanism must be able to serve the contract the
same plan declares, and a named API's production call site is confirmed (G-568, G-525). A destructive
default needs a necessity receipt, and a row blocked on its LEVER is re-cut while a row whose
deliverable is complete but unmerged ships as an external block (G-462, G-463, G-541). A sub-task
declared "no product change expected" names a traced path and a test (G-404, G-577). A SPEC records an
unrepresentable AC clause as inert rather than rewording (G-424).

**A capsule's verification step names the pins over its files, and the pre-testing gate runs the ones no capsule can (G-678).** A source-scan pin reads a whole tree, so a file a capsule ADDS under its scan root is judged by that pin with no pin edit — and the compiler gate the capsule runs never sees it. At convergence, read each capsule's `Files:` line against the harness's own pin census and require every pin rooted at a listed path's directory to be dispositioned — run by a named harness-grant holder, or an explicit no-pin reason. Because the `developer` role holds no harness grant, a capsule's unclaimed pin is a receipt ASSIGNED to the harness-grant holder (the role split, not dropped), and the harness run you schedule for the pins no capsule can execute IS the pre-testing gate. #3592: a new command module landed in a directory a pin scans for a forbidden token; the capsule's gate was `cargo check` + `cargo test`, the pin ran only as a side-effect of a sibling developer's whole-harness pre-flight, and the catch was another capsule's luck rather than design.

- **A convergence pass returns a clause bound to a read's OUTPUT rather than to the derivation that produces it (G-679).** On #3593 the plan's equality criterion named the key list an existing per-spec read prints, while the aggregation that computes those figures lived inside the printing command module — a shape an app-layer block cannot call, so the clause was satisfiable only by writing the same loop a second time and the equality would have held by two code paths agreeing. Read every "the values match that read" clause and ask which ONE function both renderings call; an unnamed derivation is a scheduled gap returned in the same pass, and extracting it is named as the owning capsule's deliverable. Its edge arm belongs to the same reading: over an EXISTING mechanism's output, a negative or boundary clause is written in that mechanism's own vocabulary (its key, its sentinel) and checked against its own committed test, never as the absence of the whole output — those two render differently and are two worlds.
- **Compare the assembled plan against its authored source before briefing from or grading against it (G-603, clause 1).** On #3593 the machine's fence-blind section scan would have stopped at a section-heading line quoted inside a fenced block in the authored planning file, dropping the remaining contract subsections AND the entire implementation checklist from the posted plan while the comment stayed well-formed and every step reported success. Reading the MACHINE'S OWN extractor over the authored file at convergence is what caught it — at the gate rather than after a verdict — and it is the only reading that can: every other plan check reads the file as text, so a check that claims to cover the posted plan must read the reader (M-PLAN-ASSEMBLY-PARITY, `#3593` batch note).
- **Two channels for one draft are not equivalent unless they enforce the same gates (G-680).** On #3593 the `implementation → testing` flush refused two verification drafts for a missing author footer, and the `comment` channel published the same bodies with no footer — three footer-less verification comments on the timeline, not repairable in-round because a re-post through the gating channel duplicates. When a brief says WHICH channel publishes a draft, state what each channel's gate enforces; a gate armed on one route is a bypass on the other (M-COMMENT-FOOTER-PARITY, Machinist).
- **Name the durable suites the round's gates do NOT run (G-681).** A durable row grades a state maintained elsewhere — a byte size, a required literal, a count — and it is graded only when its suite runs. On #3595 two such rows sat red at the spec's base tip (a byte-ceiling ratchet row stale by a five-spec-old maintenance sync, and a hygiene-suite row requiring a literal dropped many specs earlier) and surfaced only because the round's own edits happened to touch the two subjects; the tester's own report noted that none of the round's commands executes that suite. At convergence, **run the re-measure leg**: `powershell -File .opencode/scripts/test-scripts.ps1 -DurableSuites` discovers the durable-suite population under `.opencode/tests/*/` (directories carrying `functional.md`, `tmp/` excluded), runs each suite's discovered `verify-*.ps1` runner, and prints the coverage block — `MEASURED SUITE: <suite> runner=<repo-rel path> exit=0` for every measured suite and `UNMEASURED SUITES: <comma names | none>` for the runnerless ones. Record the `MEASURED SUITE:` and `UNMEASURED SUITES:` names in the convergence report, and record a row sitting in an unmeasured suite as **unmeasured BY NAME, never counted covered** — an unmeasured suite is REPORTED, never failed, and a green on the round's own gates is never a reading of a suite no gate runs.

## 5. Retries, fix plans and human-authorized rework

**Design the fix, don't author it (G-427).** On a tester FAIL the fix scope is the Software
Architect's: dispatch it first with the verdict's expected-vs-actual and repro steps, and it authors
`fix-plan.md` with a `Root cause class:` line. The machine refuses an unclassified fix plan. Then run
`testing → implementation`, which posts the authored draft as the machine-stamped
`## Fix Plan (round N)`.

**One round authority, one Fix Plan (G-427, G-214).** The `## Tests Runs (round N)` header is the only
round authority — never infer the round from a Fix Plan header. Cite the POSTED `## Fix Plan (round N)`
comment as the brief's source; the transition consumes the draft, so a brief pointing at the path hands
the developer nothing.

**A rework brief names the artifact and its pin (G-499, G-501, G-500).** The fix-scope items must let the
developer see which bound name the rows exercise and where it must resolve. A brief may require a
uniform refusal to be reproduced and the cause distinction to come from an out-of-band channel, but
never a per-cause detail behind a contract that requires one response. When several failing rows report
one code, independent causes must be ruled out before a single fix is declared.

**A delegated Fix Plan step is executed and recorded before the tester is dispatched (G-637).** When a Fix Plan step names another role's action — routing an instrument gap to the Toolsmith or Machinist, asking for a permission change, amending a posted record — nothing dispatches it by itself. Re-read the posted Fix Plan's delegated steps before a rework round, run each one (`dispatch` naming this issue, `set-permission`, the artifact read), and close it only on a recorded event or a tree read; a step still unexecuted at round end is a round-boundary blocker, never carried as a plan line. A step whose named action cannot reach its artifact is replaced by one that can (the posted plan is append-only: a `Status` amendment, not `update-plan`), and an instrument gap already carried a round is routed under G-180 rather than re-tested.

**Never narrow an AC on a failed drive (G-583).** A tester that could not drive one lever has shown
that lever is wrong, not that the capability is absent. Return the plan for a re-drive with the
enumerated levers in the brief; an amendment is the Product Owner's, supported by the full enumeration.

**The forward transition before every tester dispatch (G-175, G-054).** The retry cycle is
`testing → implementation` → developer → `implementation → testing` → tester. Read the context block's
`Phase:` and refuse to dispatch when it is not `testing`; a role dispatched on intent runs outside the
phase model, freezes the round counter, and forces a supersede on evidence that was fine.

**Restart context (G-132, G-428, G-3200-class).** Dispatch the architect to author the fix plan BEFORE
the restart is recorded; move aside any other round's fix plan first, and require the restart verdict's
`--reason` — the machine re-inlines it into every re-dispatched role's context block.

**Human-authorized rework.** A binding human directive that adds scope re-enters implementation with
the auth switch, an auditable authorization event, a `Status` note and the scope inlined in every
brief. Pre-verdict, the normal `implementation → testing` follows. Post-verdict — or a directive that
changes an observable in that round — opens a NEW round. Before either leg, rename any pending verdict
or fix-plan draft: the machine flushes before it evaluates its guard, so a stale draft can post as the
reopened round's verdict or satisfy a guard that needed fresh evidence. A rescope that will be followed
by `implementation → planning` posts a spurious Fix Plan — hold plan drafts aside and let the rescope's
re-posted plan govern. The directive's brief names every durable-suite row that asserts the OLD
observable, quoting the old contract, so the reconciliation is old → new rather than a silent reword.

## 6. Serving, branches and currency

**The root is one leased resource (G-052, G-506, G-368, G-500).** `align-root` acquires the root lease;
a second spec's align that would move the root is refused naming the holder. Judge a refusal by
CONTENT before discarding anything: a path equal to the target is redundant, one equal to HEAD is
recoverable, and only a path equal to neither holds real work. `align-root` is the sanctioned checkout
step — never force, never drop a stash.

**An index-staged suite residue blocks `align-root` with raw git stderr (G-368).** If `align-root`
errors with git's `Your local changes ... would be overwritten by checkout` on persisted-suite paths
after a transition's stage-reconcile, settle the direction by content first: when the worktree equals
the target (EOL-insensitive — `git diff --ignore-space-at-eol origin/spec/<N> -- <paths>` is empty)
while the index still holds the pre-persist content, the residue is provably redundant. Restore both
index and worktree from the target (`git restore --source=origin/spec/<N> --staged --worktree --
<paths>`) and re-run `align-root`; it then reports the paths `discarded-redundant` (#3471). Never
force and never discard a path whose normalized diff is not empty — the machine fix is M-3471-A in
the `#3471` batch note.

**A permission grant has TWO copies, and the served one is a human's dirty path (G-693, G-001).** A
fresh subagent session reads the config of the tree the root serves, never the spec-branch commit, so
a grant slice writes its rule set to both the branch copy that lands and the root working-tree file —
then takes ONE fresh-session receipt, because a pin over the committed config cannot see a grant that
never reached the session. Diff the root file against a pre-edit backup on every field that is not a
permission, and keep the operator's uncommitted provider delta out of every landing set. When the
branch also modifies that file the root copy equals neither HEAD nor the spec target and `align-root`
(or the maintenance gate) refuses it: copy the file aside byte-exact, put the target revision's bytes
over it AND stage those same bytes (the predicate looks at worktree and index alike, so swapping the
file alone still refuses), run the call, then put the backup back and check its hash.

**Sync before the tester, and re-serve after the sync (G-239, G-160, G-032, G-421, G-436, G-464).** A
rule or doc fix merged to `main` after the branch forked is invisible to every agent in the spec: the
served tree supplies the playbook, the common rules and the sandbox itself. The obligation is keyed to
the WRITE, not the writer — after ANY suite persist, sync before the tester. Alignment is a fact about
a branch; injection is a fact about what an agent can open, so the receipt is a READ of the served text,
never the alignment's own success line.

**A printed remedy is a PRESCRIBER — read it against the guards before you run it (G-653).** The
machine's hints and refusals are authoritative by construction, so they are followed as the
sanctioned step; but the shortest form they print is not always the compliant one. The re-serve hint
prints the environment launch carrying the spec ALONE, and the omitted environment id and slot
resolve to the shared profile an isolated round must not touch — the very form a round's own brief is
already forbidden to name. Where a printed form and a guard disagree, follow the GUARD, take the
parameterised form, and report the hint so the emitter is fixed (routed in the round's machine
batch): a directive followed into a violation is still a violation, and the durable guarantee belongs
on the emitter, where a default beats a flag.

**A child's report of a sandbox gap is a CLAIM (G-598).** Re-derive it with one exact-string probe
DURING the round and before any permission change is routed: the resource pattern is the typed
command string, not the shell's parse of it, so one refused exploratory command is not a blanket
denial and the documented form may work where the exploratory one does not. Routing a gap that does
not exist costs a dispatch and installs a rule nobody needed.

**A transition that failed has not moved the phase (G-054).** Fix the cause, re-run, and read the phase
and round the machine records before dispatching the role it gates.

**Recovering lost descent (G-464, G-465, G-421).** `sync-spec-branch` refuses to invent a resolution,
and that refusal is correct: neutralize the conflicted paths to the trunk's content, re-run the sync so
the merge is clean and history is preserved, then re-apply the round's preserved delta from its own
commits and prove the net diff equals it. A brief tells the developer the FETCH form and the commit
range, never a hand-typed path list — the commit is the scope.

**Line endings (G-502).** A suite persistence that copies raw working-tree bytes bypasses git's clean
filter and turns the trunk's blobs CRLF against LF branches, so the next sync conflicts on endings
alone. Keep the suite tree single-owner and single-location, and describe the normalizer as the second
line of defence after the one-time data correction.

**Machine capability before reliance (G-467, G-325).** Pipeline increments live in the working tree
until a gate lands them, so a round whose checkouts switch branches can erase the action it needs:
probe the action immediately before the step that needs it, and land a capability through the gate
before a round relies on it. A round that ends with NO verdict has a third cause besides product and
instrument — the session died — so inventory the dirty set (root and every worktree) before any reset,
`align-root` or worktree removal.

## 7. Evidence, verdicts and the tester brief

**The verdict line is prefix-strict (G-013).** The `Verdict:` line starts with the bare token; a
bold-prefixed form is accepted by the reader and refused by the draft-flush gate, which strands the
draft behind a guard that needed it.

**Evidence renderability (G-104).** Evidence frames are named without image extensions in prose; an
image token only on a line that also carries an `https://` URL; descriptive link labels. An
inline-code filename is not exempt: to point at a frame, the draft carries a markdown image
reference under its own directory (the attach route), never a filename in prose or code.

**Developer verification drafts (G-405).** On a RETRY round do NOT carry the "#3471 reuse the
round-1 filename" rule: the flush's idempotency matches a posted TITLE and is round-blind, so a
round-2 draft reusing the round-1 `dev-verify-<ST-id>.md` filename is SKIPPED and DELETED (round 1's
comment already carries the title) — round-2 verification evidence is silently lost (#3507 round 2:
`dev-verify-ST-1.md` and `dev-verify-ST-3.md` were deleted; recovered only by reposting via
`comment` under `(rework, round 2)` headings). Carry the round-distinguished form in the developer
brief instead: a round-suffixed flush draft the `implementation → testing` flush posts once, or a
non-flush-claimed body file posted through `comment` (never both channels). Also check the round's
`dev-verify` evidence actually reached the timeline before evaluating the exit; the machine lever
(round-aware idempotency, consume-on-`comment`, never delete a skipped draft) is M-DEVVERIFY-CONSUME
in the `#3507` batch note (still unlanded). A developer brief must not spell a `comment` command for
a `dev-verify-*.md` draft — let the `implementation → testing` flush publish it (the developer
guidance says the same) — and any literal `comment` command for that path carries `--prefix Status`,
because the prefix gate is unchanged and the filename only selects the header (#3548: ST-2 and ST-3
each hit `ERROR: comment requires --prefix`).

**Evidence ordering and channel (G-357, G-569, G-572, G-180).** Take the span receipt BEFORE the
screenshots — a session that dies between the two leaves unusable images and none of the gate's
evidence. Screenshots ride the verdict post through the ordinary `gh` CLI credential (relative paths
under the draft's directory, posted with `--attach`), so no upload step, browser session or pre-flight
is involved; only if the attach fails does the tester carry every row on a live webview or store
receipt and record the blocker once.

**Standing environment facts worth carrying in the brief.** The environment's actual PostgreSQL port
and the manifest field that contradicts it; the sanctioned substitution when a window-focus tool
predates the required bridge version; whether the round needs the app up (a live drive) or down (a
suite run needs the vendored engine DLL free); the store credential's keychain target and the real port
file; the product's own isolation lever armed BEFORE the boot; and the deprecated default model a fresh
Terminal session must be switched off.

**A threaded live capture and a fresh `tests-commit` (G-434, G-357).** Advance out of testing only on a
verdict for the SPEC TIP: a significant commit after the capture makes the verdict describe a
superseded tree — re-drive the affected rows and post a fresh verdict, or record why the delta is
behaviour-neutral. Hold aside, never consume, a verdict draft written for an earlier head.

**Attribution debt (G-357).** Every commit after the live capture — including your own CI-fix loop —
makes the durable record describe a superseded tree. When you begin pushing CI-fix commits, say up
front whether they touch the product subtree; if not, plan ONE re-serve at the end and record the
two-endpoint product diff. Read a mismatch as "the record is stale", never as "the work is unproven".

**One publisher per draft (G-339, G-428, G-078, G-095, G-020, G-223).** The `comment` channel and the
draft flush are not idempotent across channels: an artifact published by `comment` leaves its draft
unmarked and a later flush re-posts it. Plan-class and verdict-class artifacts go through the
transition flush only; if one has already gone out by `comment`, rename the draft out of the flush's
path in the same step. A superseded verdict leaves its own stale draft, which the reconcile path does
not consume — move it aside in the same step as the supersede. The Fix Plan channel is
DESTINATION-gated: a `fix-plan.md` posts only on a leg INTO implementation, so read the destination
before deciding whether a draft may flush.

**A verdict has ONE channel, and it is the flush (G-405).** The `comment` action derives exactly two
headings — a `## Developer …` header from a `dev-verify-*.md` body, and `## Status` otherwise — so a
`tests-runs.md` body posted through `comment` lands under `## Status` and NEVER as the round-stamped
`## Tests Runs`. A tester brief names the transition flush (or the sanctioned manual `post-comments`)
and must not offer `--prefix Status` for a verdict; #3611's round-1 brief offered it, the tester
refused it, and the round-2 brief carries the correction as the worked case.

**Clear a content gate BEFORE the consuming transition (G-020, G-104, G-013, G-223).** The machine
flushes before it evaluates its guard: a draft refused for a content rule does not stop the transition,
which advances the round under an unposted verdict and deadlocks the leg. Pre-flight the draft against
every content rule the brief already named, confirm it is the file the flush will consume, then
transition.

## 8. The gate, the landing and the teardown

**Doc-sync is a safety net, not a deferral target (G-398).** A doc for a contract the plan KNEW it
changed belongs in the merged diff at PLAN time, because the audit runs before the gate. The rule also
binds a change with no plan behind it — a scoped fix, a CI-only commit, a rescope: grep every product
doc for the SUPERSEDED mechanism name and fix each hit in the same commit. And a doc naming a path is
false in a tree that does not yet carry it: when another spec owns the artifact, HOLD the doc and say
so.

**The landing set is a DECLARATION (G-542).** The staging predicate selects every dirty in-domain path,
so before the gate merge read the landing set as a SET and attribute each path — this run's tip, the
trunk, or an artifact a record of this run names. The gate proves two-way set equality against a
declared claim, so an undeclared dirty path refuses by name and a declared path with no diff refuses
too. An uncommitted file is nobody's, or someone else's; it is never automatically yours. Machine work
does not ride a spec's gate — it lands through the machine-PR route on its own `maint/` branch.

**After the merge, restore the checkout (G-368).** The machine-PR verb checks out its `maint/` branch
and never restores, so re-point the prior ref and check it out before the next alignment or round.

**Teardown order (G-401).** Stop and clean the isolated env first, then reclaim build output (fewer
in-use skips), then report the disk reading (report-only, never a blocker), then prune. Environment
slots held by a prior env are reclaimed by that env's own id, manifest-scoped — and a leftover legacy
dev watcher, not the isolation, is the usual cause of a slot-port timeout. A stale env is what leaves
the next round fighting for its own sockets.

## 9. Blocked roles, routing and the queue

**The routing loop has two halves (G-529, G-534, G-531, G-001).** Sending a gap to its owner is half of
it; the other half is the obligation that routing creates — a fix that unblocks a role must carry that
role forward. Resume the blocked agent at the point it stopped, and NAME how it reaches the grant: a
new resource rule for a tool the session already holds is effective on its next attempt, while a tool
the session never had needs a fresh session. Four faults, three owners, and naming the wrong one
changes nothing: never granted, granted to the wrong role, granted to the right role under a command
spelling that does not match, and a missing TOOL. A `set-permission` dispatch carries `--issue <N>`, or
the grant lands with no record of its own.

**Ask for the harness receipt with the grant.** A permission pin nothing schedules enforces nothing:
the return names which role ran the harness and the verdict line it printed.

**A scope block rescopes the planning file FIRST (G-487).** `unblock` clears the reason and nothing
else, so a resumed cluster re-reads the pre-split size and re-blocks on the same cap. Rescope the A2A
file, preserve the pre-rescope copy under a dated name, and re-dispatch the withheld planner with a
fresh dispatch record. A scope change is complete only when the issue BODY says so; a split recorded
only in a comment leaves the parent gating itself on work already split off.

**Queue discipline.** Re-scan the queue before each next spec and account for every open item: a
dependency declared in an issue body outranks a dispatch's recommended order, and the reorder is
REPORTED rather than silently applied. Every open backlog issue ends implemented or explicitly PARKED
with its reason on its issue.

## 10. The record, the report and the observations log

**The event log is the record (G-539).** A command's printed summary is a rendering of it. Before
asserting that an event is present or ABSENT — in a brief, a status note, a plan or a verdict — read
the issue's event log for it. "I saw a warning and no guard line" is not "no guard fired", and the
inference is dangerous in the direction that matters: it understates a guard fire as a cosmetic note.

**Read a CLI's failure shape before believing "hung" (G-450, G-451).** A script that hands a GUI or
long-lived child the caller's stdout pipe prints its verdict and exits while the inline call never
returns — and a capturing wrapper buffers, so you see nothing. Read the script's own log before
re-dispatching. When the log stops MID-window at a phase marker with no teardown and no live process,
the caller's own window cut a healthy run: size the timeout to the leg's declared budget.

**A transient MCP surface is retried on a fresh session (G-396).** No `tauri_*` tools while the app and
its bridge port are live is a registration failure for THAT session, often version skew — re-dispatch
on a fresh session before escalating.

**An unreadable AC declaration is a Product Owner edit (G-580).** The machine derives the declared
criterion set from the bullet ORDINALS, so a label in the bullet text is not an id: dispatch the
Product Owner to number the bullets and re-run the auditor.

**Two citations in a sentence are two checks (G-536, G-523).** A cited id is a claim about the cited
record's contents, and a sentence naming a role and an id carries two claims. The most expensive cheap
error in the pipeline: a citation inside a brief is not evidence a claim is true, it is the licence
under which another agent spends a round.

**The observations log is appended, never rewritten (G-009, G-024, G-024/G-105).** Read it, then edit
with a unique anchor; a freshly composed `write` discards every earlier entry and the losses are
unrecoverable when the discarded line was the only record of a machine defect. Hidden-directory state
is never confirmed by a glob — a "no files found" under `.opencode/**` is a false negative, so confirm
by directory listing or an exact-path read, and carry that rule into every brief that locates a
fixture, suite, skill or asset.

**Do not read opencode's own runtime dirs (G-009 family).** The session storage and the tool-output
spool are out-of-repo and unreadable; a truncated command's "full output saved to" path is not a
readable file. Re-run with narrower output or consume the truncation as-is.

## 11. Overlap, attention and the human's queue

**The root is leased; attention is the scarcer resource (G-506).** Before overlapping two specs, name
which spec holds the root. Until the lease is confirmed free, treat the other spec as READ-ONLY with
respect to the root, the trunk and the tracked suite tree, and end at a converged plan. Any blocked,
locked or contended command means the overlap is ABANDONED, never worked around. Bound the number of
workstreams by the attention you can hold: a start that cannot reach its exit leg adds inventory, not
throughput, and a dropped report — not a contended lock — is the failure mode the second overlap
actually produced.

**The concurrency operating point (operator directive, 2026-11-27).** The pipeline runs **one planning lane and one implementation lane** — there is no third lane.
A **three-lane trial** was tried and retired: the recorded failure mode for extra workstreams is **dropped reports**, not corrupted resource state, and two lanes is the chosen operating point.
At most **3 concurrent orchestrators** run at once, and the limit is **attention** rather than capacity: extra streams add inventory, not throughput, and a workstream whose report nobody reads is a lost report.
This operating point operates **within the root lease rule above (G-506)** and does not alter it.
**Increasing parallelism or WIP is a deferred operator decision** — the constraint is the operator's **human gate, not capacity** — so this document records the operating point and does not raise it.
The point was recorded by an **operator directive dated 2026-11-27** at the operating point, so a later reader can **re-decide** it rather than read it as timeless.

**Two reassuring non-contensions, recorded so they are not mistaken for hazards.** The wake compile
every planner and developer must run uses its own cache, not the repo build tree. And a triage's entry
leg is a single untracked-file write, so it is overlap-safe from its first action.

**When the root is on another spec's branch, the planning base is the fetched trunk (G-356, G-506).** A
spec in planning has no branch of its own, and the live round holds the root; the triage's read base is
the fetched trunk the spec will fork from (or `origin/spec/<N>` once it exists), never the root's
foreign HEAD — a dispatch record names the foreign branch rather than calling its HEAD the spec tip
(#3487's first planning dispatches recorded `spec/3510`'s head as the "resolved spec tip"). Keep the
triage's tracked-suite authoring out of that foreign checkout: stage the durable-suite edits under the
issue scratch and apply them when the spec owns the root or a worktree (#3487's QA edits sat dirty on
the `spec/3510` tree until the transition's `tests-commit` reconciled them).

**One procedural need, one owner.** Do not route a procedural need through the planner roles: their
shells cannot run an author-written instrument, so the honest form arrives blocked. Put the capability
in the machine or in your own action set, and route the gap to the owner by name.

## 12. Where the rest of the case law lives

The `### G-NNN` records under `## Known Failure Modes` in `playbooks/references.md` are the durable
ledger and the single home of each record's body. Query one record with the `references-query` skill by
id, or by pattern when you know the subject and not the number. Records are append-only and are never
renumbered, so an address cited in an older document may be historical: resolve a rule by its heading
or its token, never by a remembered line number.
