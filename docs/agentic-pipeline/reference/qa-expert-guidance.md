# QA Expert — guidance and worked cases

> On-demand expansion for [`../playbooks/qa-expert.md`](../playbooks/qa-expert.md). **Never read at
> wake.** The playbook carries each rule's imperative and the test that falsifies it; this file
> carries the worked case behind it — the round it was earned in, the shape that failed, the counter
> shape that passed. A store record remains the third step for any id: `references-query -Id G-NNN`.
> Sections are named for the subject of a rule, and the playbook points at them by name.

## Row validity

The question underneath every other rule in this file is whether a row can distinguish the world it
is meant to catch from the world it must pass on. Three checks get asked before a row binds, and the
counter-moves below are what each check has caught.

**Failability (G-476).** State the value or identity the row asserts and name the control that makes
it fail: reverting the change must redden it, or the pre-change tree must fail to satisfy it. An
assertion that a thing EXISTS is not failability. A round once ratified an icon-swap row written as
"an svg is present" — the replaced glyph satisfied it — and it only became a proof after it compared
glyph identity and the implementation was shown to redden on a revert of that glyph.

**Runnability (G-476).** Derive every literal and every precondition from the tree that will actually
be driven: the real window label, the real test id, the real constant, the route the round's verbs
can reach. A route that closes a window by a label the app never renders is a silent no-op; a
precondition the round's own quit verb destroys can only block or be improvised. A record-shape
literal is read from the shipped emitter's branch for THAT outcome: an accepted row and a refusal
row can carry different fields, so a literal copied from one branch onto the other is a plan defect
(#3564 round 1: the accepted ingress row was pinned with the app id the refusal branch carries,
while the shipped accepted shape leaves the session id empty and omits the app-id key; the oversize
variant carries neither field).

**Origin of the premise (G-652 — and the machine table's shape).** A row's expected value is a claim
about whatever produces the reading. The row contract is the machine's FOUR columns —
`REQ | Test case | Expected outcome | fails if:` — with the evidence class carried INSIDE the last
cell (`Class: live|seam|structural`), never as a fifth column: the plan template and the artifacts
doc define the four-column form, and no committed check reads a class cell on its own. Before the row
binds, ask where its premise came from. Where the row rests on the behaviour of something the slice
CONSUMES rather than owns — a disclosure said to unmount, a load call said to reject, an error or
loading flag said to exist, a host member a drive step says it can replace — the premise is read in
that subject: its own committed test first, its source next, and a live property read for anything a
drive step patches. One round paid for all three of those in a single spec: a closure row built on a
prop NAME instead of the primitive's own test (the content was mounted-and-hidden, and the
primitive's suite pinned exactly that), a load-error row built on a call that cannot reject (the
failure was destroyed one layer below the store, so a failed read silently rendered defaults), and an
immediacy control whose drive step replaced a host member that is neither writable nor configurable,
which made the control leg vacuous while it read green. A drive step is therefore a claim about its
subject's properties too: state the property and read it, or record the leg as unable to
discriminate. One more direction belongs to the same rule — WHEN the read is taken. A row whose
operand is a state read AFTER the operation it is about reads a later world: key the row on the field
the operation's own RESULT carries, because a post-hoc read of the component that was driven can
report healthy while the failure the row names has already been reported once and dropped. #3497's
round-2 → round-3 rework was exactly that — a pane keyed its failure branch on the supervisor's
post-apply status (ready, no kind, after the recovery restart) instead of the apply result's own
classified field, so the row's named observable was unreachable and a wire contract had to be re-cut
across three files.

**Resting state (G-648).** A row that needs a subsystem quiet or inactive does not get that state
from a fresh boot. Read the shipped startup path first: an auto-start, a restored session or a
background initialiser can move the subsystem out of the resting state within seconds of launch, and
then a row saying "at boot the thing is idle" can never hold without changing shipped behaviour. Name
the shipped command that puts the subsystem in the wanted state, order the row so the lever runs
before the read, and add a control that the lever actually took effect — #3491's four companion rows
assumed an idle fresh boot while the pre-existing launch auto-start started the engine, and the
tester had to reach not-ready through the shipped stop command instead.

**Mount-time auto-launch re-arms a stopped subsystem (G-662).** A stop lever is not the last word
when the recipe's own navigation mounts a surface whose one-shot auto-launch restarts the subsystem.
Read the shipped MOUNT path for every surface the recipe visits: a settings section whose readiness
hook fires a one-shot start when the subsystem is not running will undo a stop applied before that
panel mounts. Order the recipe so the auto-launching surface is mounted while the subsystem is
healthy (consuming the one-shot), then navigate away, THEN apply the stop lever and run the flow;
name that order and the control that the stop still holds at the check — #3531 round 2: QA-6
stopped the companion engine, then opened Settings (default section Companion), whose one-shot
auto-launch restarted it, and the check returned a live timed-out result instead of the not-ready
one; the working order was Companion-while-healthy → Third-party apps → stop → flow.

**Planted-defect rows (G-689).** When a negative-control row introduces a defect and counts what it makes fail, that count belongs to the artifact's consumers: a syntax break in a shared script fails the script's own syntax check and also every check that calls the script (#3552 round 1 predicted one failure; the planted parse error broke three — the syntax check and two forwarder checks — so a healthy tree read as a FAIL on a counting mismatch). List the expected pins, or assert the behaviour where the consumer set is too wide; when a mismatch forces a re-cut, keep both sides failable by adding the count that tells planted failures apart from environment-caused rows, never by only moving a number, so a repair that hides the plant or leaves the environment rows failing still goes red.

**Degraded-world skip populations (G-688).** A row over a run whose dependency is unavailable (a shadowed tool, a dead store, a locked artifact) names the full skip population it expects — not only the rows that touch the shadowed tool, but every row whose precondition that dependency normally supplies and which therefore fails downstream (#3552 round 1: seven store-writing pins failed with missing-path errors under one lock cause because the disposition matched only the mechanism's own marker and signature). The expected reading states every failure class the environment produces and the exit that goes with it, so an author who forgets a consequence arm fails at authoring rather than in the round; the repair adds a gated arm per consequence and keeps a planted genuine failure failing in the same degraded run.

**Difference (G-520).** The subtle one, and the reason two adjacent guardrails exist. A row can be
failable in principle and still read identically in both worlds because it observes a property both
of them satisfy. The canonical case is a value that crosses a serializer or a persistence boundary
and gets pinned by the SHAPE OF ITS CARRIER rather than by a round trip back to what went in: a
literal that only had to "open with a quote" was satisfied by a double-quoted carrier and broke every
outline the product had ever written. Before a row binds, write the one-line mutation that must turn
it red, then confirm the row sees that mutation. Prefer a column or field that can actually differ
between the two worlds. When the evidence is an outcome token, enumerate every path that can emit it
and show the guarded path is not one of them — an outcome the failure also produces cannot evidence
its absence.

**Comparators (G-520).** A comparison can be green under a comparator that answers "equal"
unconditionally, and no corruption of the input will expose it, because corrupting the input only
proves the subject can notice a difference. So a comparison row ships two legs in the same test: the
comparison on real input, and a corrupted input that must make the comparison red. A green
comparison without its control is recorded as *not yet shown to discriminate* — never as a pass. The
best form is the one where the control cannot reach the real input at all, for instance a fixture
built into the test binary whose corrupted variant is an in-memory copy; that closes the
write-then-restore hazard by construction instead of by ordering.

**Instrument (G-571).** A pin is a claim that can only be read if something executes it. A
`@ts-expect-error` directive asserts a type-check failure, and a directory the type-check program
excludes plus a runner that does not type-check means no leg in the round ever read it; it read as
coverage to a reviewer and to every source scan. Ask, of each pin, which tool evaluates this
assertion: a type-level directive needs the file inside the type-check program, a compiler attribute
needs a build in the verification set, a linter suppression needs that linter on a leg. When no such
instrument exists, re-pin the property in the language that does run and say which instrument reads
the replacement.

**Adopted controls (G-577).** When the row names an existing pin, guard or harness case as its
acceptance control, open that control's body and trace its path to the subject before the row binds:
name the call it makes and the gate or decider it reaches. A control that runs, passes and never
invokes the deciding code — it posts through a mock helper, asserts a neighbouring surface, or drives
the happy path upstream of the gate — is vacuous however green it is. Replace it, or add a case that
does reach the gate, and prove the replacement reddens on the defect. Keep the neighbours distinct:
G-404 asks whether the product mechanism's input is covered, G-476 whether the row can fail or run,
G-525 whether the capture point is reached in the harness's world, G-406 whether an adopted suite has
ever run.

**Cause detail (G-500, G-501).** A refusal code, an exit status or a single failure bucket is not a
diagnosis: two independent causes can emit the same token, so a round that fixes the reported one
re-fails the same rows on the other. Where a row is the sole evidence for a fix decision, bind at
least two channels that can disagree — the child's rendered outcome, the host's log line for the same
call, a read-back on the host side, an executed store leg. The mirror case matters as much: a
security or privacy contract that requires a uniform response means the row asserts the UNIFORMITY
(identical text across distinct causes, no existence signal) and proves the distinction out of band.
An instrument that gains discrimination by weakening the uniform response is not admissible.

**Evidence class (G-583).** Write the class beside the row. `live` means a user action reaches the
code under test through a shipped call chain; derive it by walking back from the code to the action,
then forward through every call, and put both in the row. `seam` means a committed seam is exercised
with an injected fixture and the row says what production must supply. `structural` means a census,
a conformance test or a static pin, and it is never credited as behavioural: a census, a conformance
test that already passes on the pre-fix tree, and a metric about carriers all read the same in the
world where nobody can reach the feature. A limitation named in the plan's risk list does not stop a
row depending on it, because the risk list is prose and the row is a proof.

**Isolation between acquisitions (G-532).** When the ground is that two runs match, two snapshots are
equal, a before and after differ, or an A/B flips exactly one variable, the test data line states how
the two acquisitions were kept independent: a fresh buffer, sink, instance or schema per run, with
nothing one run writes reachable from the other. If the second acquisition could not have produced a
different result, the reading is a verdict about the apparatus.

**Withdrawn pins (G-531).** A developer withdrawing a pin it could not run is doing the right thing;
the obligation does not dissolve with it. Record what the pin would have proved, the blocker that
stopped it, and the change that unblocks it, and write the row against that post-change state so it
runs unconditionally when it lands. A withdrawn pin nobody reschedules is a gap wearing a clean plan.

**Forbidden states (G-526).** Ask whether an absence stays required after the work lands. If the
change is what makes the state appear, the row you are writing is green today and red on the fix, and
no sensitivity setting rescues it: restate it over the required property (exactly one at the named
site rather than none anywhere) and carry a non-vacuity guard so a zero-population scan cannot
satisfy the positive form. Say beside the row why any remaining absence is still required, so a
later reader can tell a deliberate absence from a stale one.

**Async effects (G-528).** Name the settled observable — the rendered value, the store entry, the
emitted event — and wait and read that, never the invocation. Establish the order from the source;
where the row is a durable case, keep the deliberate-delay reproduction that shows the interleaving
is real, because a row that can sample before the effect is a race that passes locally and fails in
CI, and the agent who meets it will loosen the assertion instead of ordering the read. A row over a
promise-returning shared writer (G-647) names the settled state the promise completes, never the
call's invocation, and the durable test awaits the returned promise inside an async act (a synchronous
act expression returns the thenable un-awaited, leaving the state unflushed — #3488 round 1). A row
whose key or click rides a focus-dependent handler names the focus precondition it awaits before the
key (G-667), and a durable test that repairs such a race sweeps its sibling tests in the same suite
for the same missing await.

**Unblocked properties (G-529).** When a capsule adds a grant, a seam or a re-point that makes
something observable for the first time, the row that observes it belongs to that capsule's
acceptance, and the unarmed or inactive control is ordered BEFORE the active leg in the same round.
When two worlds were previously indistinguishable — a denial and an inert mechanism read the same —
say so, so the pair is read as a discriminator rather than as a formality.

**Population (G-524, G-509, G-597).** A cross-cutting invariant cannot be receipted by the module the
change touched. Name the invariant's scope in the row, bind the whole-scope instrument, and quote its
executed count; a zero-population reading is a failed instrument, not a pass. Where a row enumerates
the members a surface can be in, derive each member from the code path that paints or emits it and
give every member, including the ones you remove, a site. A set repaired by trimming the set that was
wrong inherits the wrongness, because the error was in how the set was derived: a re-cut that dropped
an unpaintable state also dropped a state the product genuinely paints on an ordinary failure settle.
The control for a narrowing is a witnessed member of the removed set that the product does produce.
Where the contract is an either/or, the row set owes one row per branch, with the default branch
getting its own row before the emphasised one, and each row's expected value differing between the
branches — a set in which every row passes on both branches leaves the clause unfalsifiable.

**Fixture self-checks (G-503).** A fixture's built-in check asserts that the read resolves to a
non-empty value for its subject, not that the source mentions the identifier. A check that only greps
for a name cannot see a read path aimed at a property nobody writes, so the fixture passes its own
gate while every read prints empty; make it non-vacuous with a mutation control. When the path being
proved is executable — a P/Invoke export, a DLL load, a dispatch — the check must CALL it: a source
mention cannot see a wrong library, a missing export or an unbound entry point.

**Folded records (G-552, G-511).** When your harness derives a field from other fields, the reducer
asserts each input is present before publishing and refuses the fold by name when one did not
resolve — a formatter cannot fail on its own, and a null folds deterministically, so the artifact's
hash stays stable while the sentence is nonsense. The same row owns the record's identity: the block
that reports a run's numbers takes that run's own commit, timestamp and binary identity from an
artifact the run wrote, never a neighbouring artefact's stamp.

**Reused codes and copies (G-505, G-475).** When the code vocabulary is frozen and a condition has no
honest code, keep the code and bind the row to the observable plus a copy that does not misdescribe
the condition. Never let a consumer borrow another context's sentence. For a copy row, drive the
state that discriminates the claim: a status sentence whose sibling is a setting is judged with the
control off and the capability working, and a retained sentence must be read against every reachable
state of the surface it now sits on.

**Real-store legs (G-196).** Unit coverage against a fake and an observation of the handler body
cannot reach store semantics: a write to an absent key creating the first row, an identical write
being a no-op that does not advance the version, a re-declare plus restart leaving the row intact.
Bind one env-gated integration leg for those, take its first-green precondition (G-406), quote its
run line by line, and record a unit-only proof as a disclosed substitution with what it cannot show.

**Stored-default rows (G-646).** A row asserting a control's "at default" state (for example a reset
affordance disabled) seeds the store with the STORED default values — not an absent key — because an
absent-key read takes the reader's fallback branch and never exercises its deserialization path; bind a
separate absent-key row if that fallback is part of the contract. The row names both the stored-
representation type (a raw string where the setting is a string) and the at-default observable, with no
write (#3488 round 1: stored `'7'`/`'60'` parsed to numbers and two resets rendered enabled at default;
the existing pin's empty store never reached the parse path).

**Behaviour over bytes (G-585, G-586, G-584).** A preserved path is preserved by a row that fails if
the behaviour changed — the action still dispatches, the turn still settles — with byte identity as a
control rather than the proof, because a byte-equality reading can be true while the path is already
broken. A structural row names the sanctioned search or the committed wrapper and records examined,
excluded and hit counts plus the exit: an abandoned scan and a complete zero-hit scan print the same
nothing, so "not measured" must never become "not present". A suppression row reads the trace the
suppression leaves; "nothing happened" is satisfied equally by a hang and by a silent refusal.

**Whole-artifact byte guards (G-621, G-512).** A row over files the slice edits names the
committed guard that freezes those files WHOLE, not only a guard that spells the changed value:
a whole-file digest table, a whole-output baseline or a frozen snapshot moves when the bytes
move. Read the plan's landing set against the guard tree and give every such guard its own row —
the pin's file, which entries move, which must stay byte-identical, and the suite that owns the
pin as the receipt on the PR head. A prose-only sweep reddens the same tables, and its covering
suite is the one that owns the pin (a UI contract test's digest table belongs to the UI test
leg, not the crate suites). The plan's "no pin covers these files" sentence is accepted only as
the output of an executed enumeration over the landing paths. Worked case (#3565 round 1):
twenty-one edited prose files included four frozen by a six-entry whole-file digest table in a
UI contract test; the QA plan carried no row for it, the UI leg failed alone, and round 2 re-cut
the four moved entries using the table's own digest normalisation and passed. A re-cut row names
that normalisation (line-ending folding, hash over UTF-8) and reads the measured value from the
same instrument rather than transcribing a digest.

**Against the requirement, not only the sub-task (G-374).** Cross-check each row's expected
observable against the REQUIREMENT it maps to as well as the sub-task that satisfies it: a row that
adds a claim the requirement does not carry — an accepted degradation recorded as a no-op while the
row expects a live effect — is a plan defect. Read the mapped requirement's own clause and the
accepted dispositions it names; a row whose expected value contradicts the requirement it cites is
re-cut to the requirement's real mechanism before staffing (#3502 round 1: a row expected the host
canvas to re-tint live while the plan's accepted degradation said the live theme push is a no-op
while framed; the QA Expert re-cut it in round 2). A clause about an existing surface's behaviour is
read from that surface's shipped mechanism at the tip — the spec's intent that it stay unchanged is
not the mechanism (#3564 round 1: a built-in-window row asserted a live re-tint on theme change; the
shipped window reads the theme only at mount, so the clause was re-cut).

## Drivability

An individually plausible row set can be collectively undrivable, and the executor pays the
difference in a whole round: one drive reported 34 of 43 rows green with four failures and five
unverified, and none of the nine problem rows was a product defect.

**Observe it (G-440).** For every live row ask whether the named executor can observe the thing.
Take it by consequence, not plausibility: follow the synthetic input to the event the substrate
actually emits (a canvas that consumes gestures through its own handler emits nothing a driver's
typing path produces), check that geometry and layering make the named pointer or keyboard target
exist at all (one maximised window means no target "outside" it), and confirm every environment
precondition a row demands is compatible with every other row sharing that environment — two legs
needing opposite values of one seam are two environments or two sequential boots, never one. Re-read
each row's stated mechanism against its stated expected value, because a mechanism that performs the
action its own expectation forbids is a defect in the prose.

**The window class's capability set is part of the reach (G-440).** A driver tool available in the
main window does not imply the bridge reaches a child window: a window's named capability set governs
which commands its documents may invoke, and a bridge invoke outside that set times out. At
authoring, read the target window class's capability set for the row's receipt producer — a row
whose evidence names the dev bridge's JS/DOM/log channel inside an installed-app child window
whose named set excludes the bridge is undrivable as written. Re-cut the row to the reachable
instruments on that window class (the same shipped route rendered in the main window, committed
tests, native accessibility/capture, the host log) and record the channel boundary as a named
limitation; never widen the capability set to let the bridge in, because a named-set boundary is
what the AC's isolation clause protects (#3502 round 1: four rows named the child-window bridge and
came back UNVERIFIED; round 2 re-cut them). The same read covers the row's SUBJECT, not only the
channel that receipts it: every command the expected behaviour's call chain invokes must sit in the
executing window's named set. Where the plan's own acceptance clause forbids widening that set, a
step outside it is a typed refusal the row will settle on (#3564 round 1: a host-window bound turn
read its snapshot, then the product's screen-context code called two capture commands that only the
main and built-in window permission sets grant — the turn ended on the unavailable sentence, and the
rows were re-cut). Walk the chain against the set before the row binds and state the observable that
window's set actually admits.

**Count it at a seam that exists (G-613).** A row asserting an INVOCATION COUNT — "nothing was read",
"no command ran", "exactly one call" — is an observation row, so its instrument is named like any
other, and the two surfaces a plan naturally implies cannot carry it: the driver's IPC monitor returns
an empty capture for invokes issued from `execute_js`, and the platform's internals object is not
writable. Name the product's own dispatch seam in the row, and make the count a PAIR — one leg where
the same instrument reads 1 with the call's arguments, and every refusal leg where it reads 0. A zero
with no performed leg beside it is a blind instrument wearing a measurement's clothes.

**A native sibling window is a neighbour of the measurement, not part of it (G-614).** A row that
drives or reads a native window (the terminal's own window, an installed application's window) names
the window label it targets and the window-list reading that settles the outcome, and never reads the
outcome from the call that moves it: a close issued to that window kills its own target inside the
call and returns a timeout while succeeding. Order any main-window focus row BEFORE a sibling window
opens — the sibling takes the OS foreground, and a focus instrument then reports the sibling's title
and satisfies no row.

**Perform it (G-440, G-517).** A row whose mechanism is a mutation — delete a key and capture the
compile failure, invert an assertion, corrupt a fixture — needs the role that may EDIT, not the role
that may read. A role's reaches are separate facts: read, run, edit, land, and build. The sole-test-
author principle is an authorship fact and says nothing about edit reach; a plan that assigned a
product-source deletion to the author of the suite whose edit grant covers the test trees and the
scratch tree was undrivable as written. When the mutation must happen in a tree the observing role
cannot write, re-cut the row around the observation the editing role's verified receipt establishes.
When a leg needs a native rebuild no single role can both perform and measure, split by role: the one
that can build executes the measurement, the one that can observe verifies it independently, and the
row names which receipt the verifier reads.

**Value it (G-440).** Ask a third question the first two miss: can the expected value exist at all, in
the form it is written? One row expected a derived aggregate to read zero while the aggregate's own
class anchor counted a helper window, so no build of that framework could ever read zero; the repair
was to anchor the predicate on the subject and print the exclusion in the same receipt. Another named
the mechanism that would implement a contract where the shipped code implements the same contract by a
different idiom — assert the contract, never the idiom.

**Native keyboard (G-639).** A row whose observable is native Enter/Space button activation,
Tab/Shift+Tab focus traversal, Escape, arrow keys or keyboard-only text entry names the
committed trusted-input instrument as its drive (WebView2 DevTools `Input.dispatchKeyEvent`
over the shared CDP client, documented in the `dev-environment` skill) and the launch
prerequisite the isolated env must carry (the WebView2 DevTools port variable); an untrusted
synthetic keydown (`isTrusted=false`: no native default action, no traversal) is never the
named drive of those rows, and is an oracle only for a row that binds a handler's own
decision. An OS SendInput probe with no read keyboard-focus premise is not a drive either —
its zero DOM keydowns is a layer to localise (G-527), not a product finding.

**Method (G-452, G-316, G-544).** The row's own command is part of producibility. An ancestry proof
spelled with a verb the executor's allowlist omits, or with a `..` range the sandbox treats as
chaining, forces either a disclosed substitution or an undrivable row nobody needed. Validate the
recipe against the shipped grammar and the resolver's branch order, against the visibility flags of
every surface it opens, and against the provisioned tooling's own invariants: a second instance of a
one-per-thing resource, or a capability a script refuses by an ownership or serialization rule, is a
plan defect to fix at authoring, not a refusal for the tester to absorb. Where two instances cannot
coexist, the row states the order AND the discriminator that makes the sequenced form a real proof —
a value only the instance under test could have produced. Where the property is a non-change, prefer
a construction proof: an empty diff over the named sources with a command control that does read
non-empty establishes it more strongly than a second live world the one-root lease makes unobtainable.

**Command provenance (G-687).** A structural row's command has two properties its prose never shows.
First, quote it from the CI workflow that judges the round: the gate's own clippy invocation and its
own test-runner invocation, with the profile and flags that file names, because a neighbouring
spelling can be red at the base tree for reasons the slice did not cause — a lint sweep that widens
the target set picks up pre-existing findings in untouched test modules, and a runner that executes
the whole suite in one process trips module-level singletons and sibling races that a
process-per-test runner does not. A red from such a proxy cannot be attributed to the change, and a
green claim about it answers the wrong question (#3551: the widened lint sweep measured 44 base
lints and the one-process runner 9 base failures, none in the landing set, while the gate's own
nextest invocation passed 2561 tests on the same commit). Second, check the command against the
committed wrapper's own source before the row binds: the exit-code wrapper writes the caller's text
verbatim and appends a pipeline operator to its LAST statement, so a compound PowerShell statement
handed to it directly becomes a syntax error and the leg cannot run at all. The form the transport
accepts nests the statement in a separate PowerShell invocation inside the wrapper's command
argument (escape a space or literal parenthesis in the inner pattern), and a deliberately
non-matching pattern beside it proves the leg returns the failure code. When the plan's spelling is
corrected in the round, re-cut the durable suite's copy in the same edit — a corrected plan beside a
stale mirror teaches the old spelling back (G-554).

**Geometry (G-476).** Establish that two surfaces can be co-present in the shipped architecture before
placing one over the other; two surfaces in different webview contexts can never be composited. When
the product refuses a tier, the observable is the refusal — the typed refusal with its copy plus the
classifier's verdict for that origin — which is drivable everywhere and is exactly what the scope
boundary claims. A drive SHAPE is a precondition like any literal: read which window and route the
shipped address or mint path resolves before writing the row's entry point (#3564 round 1: an
installed app lives in its own window while the placement mint resolved only composer-target
geometry, so an act-leg row addressed from the main window could not be reached; the rows were
re-cut to the hosted installed window).

**Two producers (G-546).** When the ground is that a product path and a committed writer emit the
same artifact, both operands must come from their own producer on the same input. A second operand
re-serialised from the subject's own input measures the schema you wrote: it passes while the peer
differs, and it passes in the defect world and the correct one alike. Where the peer is committed,
running it is the cheapest reading available; where only one producer can run, narrow the claim to
what ran and record the unexecuted half as a named gap.

**Judgement tiers (G-440, G-414).** Some criteria carry a judgement no machine makes: two
performances that must be "visibly distinct", an announcement a person must find sensible. Bind two
tiers at authoring — the structural tier the round can fail (every member is real and byte-distinct,
every member applies its own asset, only the fallback member applies the fallback, the applied
identity on every mount path) and the judgement tier with the instrument that carries it and the role
that reads it. When no role can be that reader — a single agent cannot be blind to sheets it authored
— say so, and require the verdict to record the judgement tier as a named method limitation. It is
neither a pass on the structural tier alone nor a failure.

## Evidence

**Non-draft records (G-415).** A written artifact named as evidence must be a posted timeline comment
or a committed, non-consumed path. The per-issue scratch drafts — the developer summary, the
tests-runs draft, the triage plan, a fix plan — are posted and then consumed by the transition, so
they are gone when the tester looks; a consumed draft may be the authoring channel, never the record.

**Base (G-550).** An absence or exact-set row is exactly the shape an intervening spec breaks, and a
re-read cannot see an addition. Write the base into the row, and on any refresh or re-convergence
re-execute the row's own predicate at that base rather than re-reading its line number, recording the
command and its output beside the row. When the literal has already reached the durable suite, re-cut
it in the same round the plan is corrected, because the suite is what the next round follows
verbatim.

**Shared constants and permission files (G-590, G-593).** A least-privilege addition normally adds a
separate class constant and leaves the dual-purpose one untouched, so a row pinning one constant
asserts exclusivity — exactly one matching artifact, exactly its entries — with a second-match
control that must redden. A capability permission row names each entry's production caller and binds
the file, never the plan's count, which ages.

**Content boxes (G-592).** Bind the box to the content's own elements plus the declared gutter, never
to a container the window sized; require the stamp to report the current size and drive the live
stamp path rather than only the constants feeding it. The independent derivation is the row's oracle,
and the capture must agree with it.

**Landing a suite (G-542).** Stage explicit paths. A directory-scoped add sweeps another hand's
uncommitted work into your commit, and the commit message then attributes it to the wrong author;
name each file you touched.

**Retirements (G-554, G-555).** A retirement has two duties, both yours. Derive the durable-row set
from the retired subject's own sites and from the claims its retirement falsifies — a row asserting
the surface unchanged, a carried-forward reading quoting the old wording, a row citing the mechanism
as the reason a behaviour holds — and give every hit a re-cut or a reason. Then land it in the round:
commit the re-cut to the spec branch before the verdict is posted, because after the audit passes the
merge deletes the branch and the issue's exit is terminal. A re-cut is a rewrite, never an annotation
beside the sentence a reader follows: a row that keeps its opening claim and adds the opposite below
asserts both values at once, and the reader follows the first. Search on both keys — the retired
value's spellings and the retired symbol — and disposition every hit by surface, because the retired
magnitude is often still correct on a neighbouring surface that must stay byte-identical and is the
round's control. A user-facing vocabulary retirement has FOUR footprints — rendered copy, product
docs, shipped copy-string constants OUTSIDE the UI tree WITH the product tests that pin the retired
literal, and the durable suites' human-readable step prose; sweep all four and re-run a
wrap-anchored pass for a label split across a line break (G-337, G-512).

**Conflicts (G-558).** You are the sole test author, not the arbiter of a clause conflict. When an
acceptance criterion mandates a behaviour a retained durable row forbids, quote both clauses and
decline to pick a side; the convergence pass reconciles it from the issue's own record, and when the
record is silent the Product Owner decides. The failure this prevents runs both ways — re-cutting
rows for a retained invariant the criterion has overtaken, and weakening a retained row without the
supersession being recorded.

**Keep-out rows (G-170).** Before writing "never covers X", confirm X is rendered in the tested state
and assert against its resting rect. A product path that unmounts or collapses X makes the guarantee
vacuous, and when the requirement says X must stay visible, hiding it is a defect rather than a way
to pass.

**One-owner and no-change rows (G-469).** The instrument here is an equality between two readings,
and two empty readings are equal. Require it to hard-fail when its input is absent, to refuse a blank
pair and demand two non-empty values naming the same subject, to print the resolved input path and
how it resolved, and to cross-check one independent source that would expose a misaimed probe. Name
the artifact both readings come from, never "the environment". A manifest path compared against a
cluster path made one ownership clause read zero-equals-zero for a whole round while the product was
correct and only the proof was absent.

## Test data and levers

**Owning sub-task (G-409).** An artifact nobody is tasked to author makes its rows unverified by
construction and invites a pass by substitution. Every case that needs a composed scenario, a new
pin, a new suite case or a data item names the sub-task whose work bullet ships it. A pre-authorised
named blocker is the honest outcome when an item genuinely cannot ship this round; it is not a
substitute for a one-line assignment that merely went unassigned. The same applies to failure-
injection seams: an unowned seam behind pre-authorised blocker language left five rows unverified.

**In-repo data (G-172, G-238).** Name only assets that live in the repository or are produced by a
committed deterministic generator, or evidence obtainable through a sanctioned lever. An agent sent
after a recorded-media asset, a model, or sample data that only exists in a user directory stalls on
a denied read. When the asset genuinely cannot exist in-repo, write the row as a named blocker with
the residual in-repo evidence and raise the gap as an agent-tagged discussion point.

**Human-only evidence (G-414).** The required-test-data line may name only what a pipeline role or a
sanctioned lever can produce. Participant rows, a participant mix, a quote or a session verdict
cannot exist inside a round; raise the human leg as a scope deferral and plan the machine-checkable
half. A manual leg that reduces to an artifact is planned as a committed, fielded record whose log is
the app's own live-region text, with a mechanical row for the tester; the irreducible human half is
an operator review-window item, never a row the tester must fail.

**Induction levers (G-275, G-300).** For an external runtime's error path — fail-closed start, kill
on hang, stale or wiped state, no-kill safety — name the concrete in-repo lever that induces it: a
state directory the tester can write under the issue scratch tree, an env or flag override to one,
plus an injectable seam for the control that must fail. A failure-injection row whose fixture lives
outside the sandbox write scope, or that has no seam, ships unverified and burns a round. Edges that
are not backlog criteria need the same lever, or an explicit static or unit scoping marked non-AC.

**A live unavailable-state row names a drivable shipped lever (G-660).** A row for a live
not-ready, unavailable or error state names a DRIVABLE SHIPPED LEVER — a shipped command or
setting the executing role can invoke, with its default permission entry and the capability
grant to the invoking window read from the shipped surface — and never an environment premise
("the isolated env is not model-free", "no lever empties it"). Verify the premise against the
shipped resolver's fallback branch before binding it: an isolated environment is not empty of a
machine-global fallback (the model directory resolves from the machine-global home directory
even on a fresh isolated boot). Name the lever and its restore step in Required test data; a
probe that refutes the premise is a failed drive / plan defect (G-535, G-316), never a blocker,
and a shipped command is the induction lever G-275 asks for (#3531 round 1: QA-6 was authored on
"no model files in the isolated env" while the shipped stop-engine and model-directory-setting
commands, granted to the main window, make the companion not-ready — the arm shipped UNVERIFIED
and the round restarted).

**Fixture boundary (G-088, G-130).** Behaviours whose real delivery shape a fixture cannot model —
delegation depth of three or more, multi-hop compositing or re-keying, contested-ownership joins —
are verified on the real path, and fixture-injected evidence for those classes is an explicit
failure row. A long, streamed or resumable transfer needs at least one leg reproducing its real
timing and volume class: a fixture with a deliberately idle stream and a partial at a realistic
offset, never only a fast stub — a resume test whose fixture never idles cannot verify a resume.

**Static fixture trees and set-equality (G-656, G-285).** A hand-committed fixture tree is a fixture
source and owes the same validation read against the consuming validator as a generated tree — run
the validator over it at authoring and convergence, or pin the consumer's invariants over the tree
with a committed guard; a README's claim that a fixture is valid is not a reading, and a generated
sibling's validation is not inherited by adjacency (#3503: two hand-committed folders exceeded the
shipped description-length cap, so four live rows could not run while the README declared both
valid). An expectation over the valid or invalid fixture set is SET-EQUALITY to the intended members
and their codes, never open-ended ("one row per invalid folder", "one of the codes") — an extra
invalid folder satisfies an open-ended form instead of reddening it (the G-520 question applied to
fixture data).

**Fresh-store provenance (§3464).** A row whose expected reading depends on an intake probe session
driven before the isolated environment existed must make the freshly driven live session its PRIMARY
lever and keep the probe-session check as a disclosed conditional: a fresh isolated store holds zero
rows for a session recorded in the shared store, so the probe reading is unreachable by construction.
Name that probe reading as an optional cross-check with its substitution disclosed, never a row the
tester must fail.

**Wire contracts (G-413).** When the observable crosses an IPC or language boundary, require a leg on
the producing side that compares the serialized output against the shared fixture, including a case
asserting an absent optional is not carried, and a leg that feeds the real wire value into the
consumer. A leg built from the authoring type never exercises the wire: a serializer that emits an
explicit null passes it and crashes the consumer only live.

**Derived traces (G-416).** When a row's evidence re-derives the plan's own tables, run the trace
against the draft at convergence and split any column whose header can carry two meanings — a value
at dispatch versus the value after it. A contradiction a reader would find is a plan defect returned
in that pass; found after implementation it costs a dispatch per fix.

**Counts restated over a binding table (G-530, G-416).** A QA row that restates a count from the
plan's own binding table (or its expected-outcome prose) is a derived trace of that table: derive
it from the table's rows or name the predicate per class, and never write an arithmetic prose
summary, because the prose drifts while the binding table and the committed assertion stay correct
(#3467: a seam row said "the other 13 are `undoable: true`" while the table — and the test —
stated three non-undoable declarations including the two reads, eleven undoable, and one
consequence declaration). At convergence, diff prose counts against the table they restate; a
tester who finds the divergence grades the invariant and records the wording discrepancy rather
than scoring the loose prose or returning a false FAIL.

**Render ownership (G-273).** For every edge or design rule naming a rendering behaviour — scroll,
no-clip, wrap, overflow affordance, ordering — state which sub-task's acceptance carries it. A
behaviour no sub-task owns is silently omitted and surfaces only as a live failure.

**Live-receipt levers (G-256, G-596).** Name the lever precisely. The CLI emit path writes RTDB
rows, never spans, and the app emits no spans at its own boot; a live span count comes only from a
producer SESSION that actually emits OTLP spans, with the receiving env live before that session
runs (G-596) — an in-process companion generation emits no OTLP spans either. Where the feature
ships no OTLP producer of its own, the live receipt is the rendered-webview DOM/geometry/screenshot
receipt and the row says so. Put the expected evidence table and qualifier in the required-test-data
line, so the tester does not improvise the lever live. Where the observable depends on an entity
being listed by a consumer, verify the lever lands a canonical row that satisfies the qualifier: a
span or a non-qualifying row is not enough, and a predicate-level negative with a named blocker is
the honest alternative.

**Sub-task ids are a cross-section join key (G-493).** Your QA rows annotate the Software
Architect's sub-task ids; when the decomposition is renumbered mid-planning, re-bind your own
section's annotations, and expect the architect to announce the renumber in `## Discussion`. A row
annotated to a stale id points at a different deliverable (#3468: the rows still annotated the old
four after the decomposition moved to five; a bounded per-author correction at convergence fixed
them before staffing).

**Trigger and state recipes (G-265, G-299, G-220, G-223).** For a trigger that must be reachable
before the feature operates — fresh, empty, zero panes — start the row from that state and assert the
trigger there, rather than seeding the feature's state to make it reachable. Before binding a row to
a rendering or derivation mechanism, trace the consuming component in the current tree and cite it,
because a mechanism named from a leftover comment may no longer govern. For every declared state,
name a trigger that reaches it on the shipped path and check that a new state does not overlap and
outrank an existing state's only trigger on the same signal.

**Build-from-source and gated suites (G-314, G-033, G-406, G-150, G-279).** A build script that has
never run is not evidence, and a stub standing in for the artifact is never a pass. An env-gated or
previously unexercised suite needs its run command, the precondition that it has been shown green on
the current tip, and an owning Files entry; a row resting on a suite rotted behind its gate fails as a
plan-level blocker, not as a product signal, and the gate must be shown active rather than its skip
notice.

**Shipped grammar (G-316).** Read the grammar or parser and use only accepted tokens; trace the
resolver's branch order, since an earlier branch can make a later fallback step unreachable; check
the visibility flags of every surface a recipe opens; confirm every named test artifact exists, and
withdraw a deliberately skipped one. Validate each error-path lever against the runtime's real effect
and each time-advancing expectation against its stepping model — a lockstep runtime does not advance
while idle, so frame rows are step-driven.

**Isolation precedence (G-452, G-449).** Read the product's resolution order before asserting what an
isolation override does, on both the set and the blank side. A blank override reads as unset, not as
a redirect, and a premise that names the shared OS profile is also an isolation hazard. The drivable
form of a legacy-layout row is an explicit override under the issue scratch tree.

**Perceptual expectations (G-393, G-535).** Derive the expectation from the fixture's real capability.
When the sanctioned fixture is content-poor, the row's expectation matches what that fixture produces
on the shipped path, and the acoustic clause becomes a named blocker rather than an assertion the row
will fail. A pre-authorised blocker's predicate is written in the product's own contract terms — read
its usability contract and write that, never a stricter quality judgement, which would make a host
that satisfies the contract satisfy the blocker. Where the predicate is quantitative, name the exact
reading that establishes it.

**Global services and artifacts (G-461, G-462, G-463).** A session the app launches may attach to one
shared background service that also hosts the pipeline and cannot be stopped by any role. Name the
non-destructive lever first — a receiver or store at the endpoint the service already emits to — and
never a restart of it. An escape hatch that says "record it as a finding and it does not fail" must
also name the mechanism's owner and route the finding for re-justification in the same round; a
durable row whose expected outcome the round falsified is re-cut in that round, because a row that
teaches a disproved rationale is a false instruction to every later tester.

**Expected text (G-466).** A row and a pin are two statements about the same string and are often
written apart. For every row asserting non-existence or a forbidden token, check it against every
sentence the plan requires in the same text: if the plan requires a sentence about the removed thing,
the row tests the negation (no positive claim it is available, no instruction to run it, no offer of
it) and exempts the removal statement explicitly. A row quoting a shipped constant quotes its actual
wording. A plan that both prescribes a sentence and bans a token inside it is one defect to resolve
on the draft, saying which side wins. **A token-SHAPE predicate names the class it means (G-694):**
a row that bounds a file's token shape (a count of angle-bracket tokens, "no new placeholder", "only
these forms") quantifies over the SUBSTITUTION placeholders the assembler substitutes and exempts a
backticked CLI-usage metavariable, which is intended prose in a command example and not a
placeholder (#3544: the plan's own mandated wording carried `--feature <name>` and the row counted
`<name>` as a new placeholder). A mandated wording carrying an angle-bracket CLI-usage string is
read against every shape predicate over the same file; where they disagree, the property governs
and the conflict is resolved on the draft (re-cut the row's parenthetical or reword the string) and
landed in the same round (G-554).

**Runtime facts and probes (G-460, G-457, G-545, G-566).** You cannot execute a probe here, so a
recipe depending on how a tool behaves cites a recorded probe from a named owner or binds the row
that asserts the verified value at execution time; never restate a probe as done. A lever that needs
a program names the committed script home and the capsule that ships it there, because a script left
beside a suite's prose never reaches the trunk. A row whose ground is a search names the script path,
the invocation its allowlist covers, the roots it scans, the counts it prints and its control. An
instrument whose subject is produced by a later sub-task states its first-green leg — the role, the
command, the earliest point instrument and subject coexist — and reports an instrument failure
distinctly from a subject result. If you hold no run grant for what you author, say so.

**Self-test parity for a live probe (G-674).** #3584's PowerShell export probe carried a first-green
self-test (comparator legs, escaping, a loopback listener) that read green, and its matrix action's
first run then reported fifteen instrument reds. Each lay in a path the self-test never entered:
the matrix threw away a shared helper's return where the self-test kept it, so the helper's printed
lines disappeared; the seed file was written with the host shell's default encoding and the
backend's parser rejected it; and an accepted-path boundary vector was copied from the contract's
total-length ceiling into a single path segment that the filesystem caps at 255. A probe's
self-test must therefore walk the matrix's own routes — the same helper invocation shape for the
same discard or capture form, the same seed path read back through the product's parser, and every
boundary vector the matrix checks. Measure a platform limit on the host instead of deriving it from
a contract's summary number, and when the product binary is built by a later capsule, prove those
routes against a fixture or the pre-change binary. The committed-tests execution grant is yours:
run the parity pass before the tester's round so a harness repair never costs a verification cycle.

**State shape and gate classes (G-397, G-403, G-366).** A reshaped piece of state gets a row per
migrated consumer that acts on the whole set and commits exactly one undo step; a primary-only row
passes against a consumer still reading the derived mirror. A gate class spanning components gets a
rendered leg per member, each exposing the class anchor, or the class is explicitly enumerated.

**Accessible names (G-423).** Every icon-only control gets a row asserting the rendered control's
accessible name from the names block; a framework dialog trigger renders no name by default, so
role-plus-name reachability must read the name, and a names block that lists a hook without a name is
a plan defect to surface at convergence.

**Aggregates (G-424).** A literal "several projections all reflect one change" gets a single
end-to-end case driving the change once through the shipped funnel and asserting every projected
surface in one snapshot. A global selector count needs every shipped contributor enumerated first: a
status bar that is itself a live region makes a document-wide count of seven where the plan said one,
so assert the feature's own node.

**Build ownership (G-425, G-419).** A row reading a bundle, a dist tree, a generated manifest or a
packaged output declares how it is produced: build it as a step, assert it is fresh for the tested
tree, or skip with a named precondition. Source the key names from the producer through one shared
facts module; an invented alias or a per-script re-derivation aborts rows outright, and the expensive
version is a blank that reads as zero.

**Decided mechanisms and glyphs (G-438, G-426).** Where the architect recorded a mechanism as the
route to a success metric, write a row that reads that mechanism's own observable, because a criterion
whose literal words are satisfiable by destroying and rebuilding the mechanism passes every row while
defeating the metric. A display glyph denotes an intent: bind it to its declared verb and drive it
from every place that binds the collided character, since place-local bindings win over root aliases.

**Equality, order and currency (G-479, G-480, G-494).** Write the field list for each side of an
equality row and confirm every named field exists in the document. A value set shared across a
boundary is asserted as an ordered sequence on every side, with one artifact both sides read. A
currency gate gets its three mutation drives in the row itself, and the row states which step builds
and which runs tests, because a producer scheduled before the gate makes it vacuous.

**Focus-gated activation (G-482).** Prescribe focus, then activation, then the post-state, and say
that the live driver's click is untrusted and does not focus. A unit row using a real user-event
click does not cover this, because its click focuses first.

**Filtered commands and asset-gated pins (G-435).** A filtered command names the filter its harness
proves it selects: quote the executed count and require it non-zero, since a command-name filter
against test names carrying a module path selects nothing and exits success. A pin that resolves a
large external asset and returns early when it is absent reports a pass while asserting nothing
wherever that asset is missing, and the runner hides a passing test's output; give the row a literal
pure pin or a live run and label the gated pin corroboration only.

**Producer-contract rows (G-484, G-485, G-486).** Feed the default producer's value through the real
path — a stock install, no preset, no override, cold reload — and assert the user-visible effect;
drive the real fallback when the runner has no GPU, with a clean console and a capability probe
proven not to touch the unavailable API; and where a fallback layer sits behind a transparent live
layer, read the fallback's computed visibility while live plus a mid-transition capture in both
themes, because a presence-only assertion cannot see a ghost fallback through a fade.

**Repeated edges (G-490, G-491).** A phased performance gets the interleavings its own table admits —
release and re-engage inside one in-flight one-shot, two edges inside one entrance — and asserts the
settled predicate after every completion from the state snapshot, never from a captured frame. From
an authored clip, derive the loop flag and duration from the authoring manifest and assert it played
and returned; a looping clip's end is the plan's schedule, so never wait for a completion signal that
cannot arrive.

**Mutating a served artifact (G-440, G-447).** Walk from the mutation to the asserting read and ask
what can re-materialise it: a loader cache serving bytes after the file is gone, a sanctioned boot
that restores the product tree, a producer that regenerates the path. If any can, the lever is not a
drive; write the row with its named substitute and say which half of the requirement the live leg will
not observe, then record the leg as unverified by method rather than looping against a cache the
round cannot evict.

**Row-id ranges and declared pins (G-549, G-499).** A new row-id range is read from the target suite's
tail, stamped with the tip it was read at and marked provisional, then re-read immediately before
promotion, because a sibling spec can promote into the same tail first; a collision found at promotion
costs a re-cut. A test the plan's binding table names as the proof of a bound name is yours to write
or the table is re-cut before the round binds it: a declared-but-unwritten test reads as coverage, and
an enumerated set is re-read against the product's reachable vocabulary, naming each unreachable
member with its reason. A store-level assertion never discharges a DOM-level claim.

## Rendered and a11y rows

The three perceptual rows are single-sourced in the playbook and cited by id. What follows is how the
rendered evidence around them was earned.

**Perceptual rows follow the UI/UX declaration (G-273).** Do not add the perceptual a11y rows
preemptively before the UI/UX section records whether the slice has rendered motion/chrome: a recorded
`**Motion/chrome:** none | reason:` marker is what makes them not required, and rows drafted for a
no-UI slice measure pre-existing shipped controls, so they are unowned rows removed at convergence.
Read the slice's file list or wait for the UI/UX record before adding them.

**Expected surface follows the driving path (G-316).** An expected cell names the surface the path
your row drives actually renders on: the reply surface that shows model prose is generation-gated, so
on a generation-less lever path the shipped settle/refusal sentence renders on the order ticker
instead. Name the surface for the driven path, or scope the expected cell to the constant sentence
and disclose the container difference.

**Separation and motion (G-169, G-213, G-216).** A separation that must hold through motion needs at
least one sample whose measured transform matrix is non-identity, and its envelope is derived from
every composed transform, because a scale about a bottom origin moves the top edge beyond its
translate. Visibility of a patterned or thin-lined surface pairs a sparse fixed-point sampler with a
dense full-frame diff — a sparse grid can alias with the pattern's spatial period and report nothing
for a surface plainly applied — and both thresholds are stated. A perceived-motion criterion binds
the rendered target's pixel delta over time: a full-frame diff between frames a defined interval
apart with named cadence, window, delta and coverage constants, corroborated by a human read, planned
across a full cycle so a short window inside one phase cannot present as a one-shot settle.

**A settled negative control on an animated surface is defined against the product's declared state (G-636).**
When the moving subject carries a looping idle clip (declared `loop: true`), a settled pixel-stillness
control cannot hold for the whole frame: define settled against the declared state/phase (the motion
phase ended, `idle`, no teleport animation) or bound the rest delta to the declared animated footprint
with a bound derived from the clip's authored amplitude — never raise the motion floor to make the
control pass. Derive every band boundary from the product's own constants: a pair is `pre` only when
wholly before the gesture, and the settled band starts at the declared settle gap after the leg ends,
not at a fixed end instant. Prove the control on a replay of the real timeline (a first-green
`-SelfTest` on synthetic frames does not catch a live boundary shift or the living idle clip), and
keep the control failable: a motionless or wrongly timed input still FAILS.

**Floors and geometry (G-221, G-235, G-253).** State each perceptibility floor as a value derived from
the authored shape's rendered pixel union times the measured antialias factor with a margin, and
declare whether the gate is the pairwise delta or the window delta; an undeclared choice lets one
state flip colour on a definition. Before binding an absolute contrast floor over a surface the change
touches, check the pre-change control clears it on every shipped preset; a control already below the
floor makes the absolute criterion unsatisfiable, so the row becomes a two-tier gate with the tier
named. A pinned element above conditionally rendered siblings needs a geometry row in every render
state whose stack differs, including the app's ordinary first-open state, because only the
all-siblings state cannot see a hardcoded offset.

**Legibility (G-221, G-495, G-491, G-228).** Convert authored geometry into rendered pixels at the
smallest box the surface actually renders in and state what resolves there: a glyph family at six or
seven pixels reads as a family and not as a polarity, so the discriminating feature moves to a second
channel and every pair sharing a glyph names it. Sample the phase the asset's author marked: read the
authored timeline, state the sample instants, start them after any reveal, and keep each still-scoped
clause scoped to the states whose still is authored as marked. A still taken at the first frame where
props appear later is mark-less by design, so every state reads blank and a widened clause guarantees
a spurious failure on a correct build.

**Documentary rows (G-477, G-478, G-178, G-419).** A prose criterion row names the allowlist row that
authorises the sentence it checks and quotes what it read. Never express an absence requirement as a
bare token ban: carry the disposition list for benign occurrences, treat a hit inside a negative
sentence as compliance, and judge the quoted sentence's polarity rather than counting hits. A literal
search states its case mode, and a presence row is tagged new, retained or guard, because an untagged
presence row passes on an unchanged tree. Suite titles and negative claims are literal facts about the
committed sources: cite a title verbatim, strip comments and string text before a symbolic token ban
while still scanning interpolations as code, and cite a ledger record by id rather than by line
number, since the ledger gains records at its head. A product-doc citation names the section heading or
the quoted sentence, not a line number: lines move when the doc is edited, so a line-pinned durable row
is re-derived in the SAME round the doc changes (G-419; #3487's doc edit shifted four `settings-save`
citations by two lines).

**Rescopes (G-136, G-428).** A rescope or a post-verdict directive can change the shipped surface with
no new planning pass, and every durable literal that asserted the old surface goes stale. Re-derive
counts, geometry and contract literals from the shipped tree before the round, amend rows old to new
with the history preserved, and quote the old contract in the supersession note. You own the suite's
contract text; a tester records execution outcomes.

**Focus-visibility rows (G-629).** Plan a focus-visibility row's METHOD as the focus lever it will
be driven with: the driver's explicit focus action on the named control, followed by a read of the
focus-visible state and the computed focus indicator in every scored theme preset. "Keyboard focus"
alone is a plan defect here — the webview driver's injected Tab did not move document focus off the
document body (#3462), while the focus action established it live. State in the row that focus is
set programmatically, keep an unresolved Tab-traversal leg a named driver blocker, and never let the
row fall back to static or unit receipts while the focus action can produce the live reading.

**Focus-ring mechanism (G-640, G-365).** A focus-visibility row on a control rendered through a
component recipe binds the RECIPE path as its observed mechanism: the focused control's computed
focus indicator must resolve through the theme's focus token to the preset-resolved theme value, and
must not be the framework's stock palette value — read in every scored preset. Measuring only that a
ring exists, or reading the global base-layer rule's declaration, does not prove the component's own
ring, because the component recipe layer outranks the base layer (#3471 round 1: the design record
pinned the global rule, the focused buttons and triggers computed the stock gray ring at 2.41:1 on
the light card surface, and the recipe-level mapping fixed it in round 2). Name the recipe layer the
design record's Focus clause commits to (G-640), and read the resolved token/variable on the focused
element beside the outline value so the reading names the mechanism, not only the colour.

**Pinned-trait rows (G-644).** A `[pin]` row covers each trait the design record's `**Design choices:**`
line names INDIVIDUALLY, with the resolved expected value and a `fails if` that rejects the framework's
stock default (for example the rendered computed border radius equals the named token's resolved value in
every scored preset, never the stock recipe default). Read the rendered computed value live — a
token-only jsdom pin cannot compute the framework's recipe-layer default and can only pin the emitted
token reference plus its resolved value (#3487 round 1: the live pin read the stock 4 px radius against
the pinned 6 px token and named the omitted component prop; round 2 passed in both presets). A pinned
component prop omitted in the implementation is a row FAIL, never a design-record narrowing.
The fails-if clause's SCOPE is the traits the design record names (G-661): a `fails if:` that
rejects a framework recipe default realizing no named trait (a stock shadow, border or focus
ring) judges an un-declared trait and cannot stand as an honest PASS — a disclosure does not
clear a literal fails-if. Where the design intends to own such a trait, the design record names
it in its `**Design choices:**` line and the capsule sets the component-level token prop (G-644)
before the row binds; otherwise the clause is re-cut. At convergence, diff every `[pin]`
fails-if against the design record's named traits (#3531 round 1: the pin row's fails-if named
"a stock shadow" while the design record named spacing/radius, typography and motion-or-state
only, and the dialog carried the framework's stock dialog-recipe shadow).

**Target-size rows (G-645).** A minimum target-size row names each control's root test id AND its
interactive control element, and binds the live rendered bounding-box reading of both (root and
interactive control) with a fails-if on either dimension below the floor — never a source scan of a
size prop. State that the floor applies to every control the slice adds or touches so one undersized
control names itself, and expect the implementation to set an explicit recipe size step plus minimum
floors on root and track; the framework's stock recipe size is not a floor (#3488 round 1: three
Telemetry switches rendered 40 × 20 against a 24 px floor under the stock size; round 2 passed at
48 × 24 with explicit floors).

**Expected values are requirements, not inferences (G-659).** Write each control's expected floor as
an expected-to-measure the row will read live; never carry a design record's unmeasured claim that a
target "exceeds" the floor as the reason to leave a control out of the row or untouched — a clickable
label row's height is its line box, whatever its width. Score the target the row names and record the
inner non-scored box as context only (#3526 round 1: a full-width acknowledgement row measured
1886 × 20 against a design-record claim of "exceeds 24×24"). Where the control belongs to a shared
primitive outside the plan's edit set, the failing leg is fixed only after a Product Owner scope
amendment.

**Reduced-motion rows on a loading/transition control (G-663).** A row or edge case asserting the reduced-motion
suppression of a control that carries a loading or transition state names BOTH elements — the control and the CHILD
loading indicator it renders — and the committed pin, because the framework's button recipe declares an unconditional
default transition and its loading indicator is a separate child spinner element with its own class and stock spin
animation, so a suppression on the parent does not reach it. The row's OR arms (a loaded-CSSOM suppression OR a
committed static/unit pin) both need an owning sub-task Work bullet that names the suppression on both elements and
the pin as a deliverable (G-409, G-273); an edge case asserting a rendered a11y behaviour that no capsule owns is a
plan defect returned at convergence. The committed pin asserts the suppression on both elements with non-vacuity
controls (#3504 round 1: the consent row's Allow/Revoke button carried no suppression on either element and no pin;
round 2 set both and added the pin, and the live row passed).

**Reduced-motion rows on a compound control whose slot recipe animates sibling slots (G-673).** When the slice
reuses or extends a dialog, overlay or other compound control whose framework slot recipe animates more than one
slot, the A11Y-REDUCED-MOTION row and the committed pin name EVERY animated slot the recipe source animates (for
example a dialog's content slot AND its backdrop slot), not only the slot the component previously suppressed.
The committed pin anchors each slot with its own planted-defect control and re-cuts any file-wide suppression
count in the same commit; the design record must not claim a reused control authors no motion until the
recipe's slot map is read (#3581: the dialog recipe animates content and backdrop; the backdrop slot carried no
suppression until the planning cross-review folded it in).

**Close-path focus rows over an animated dialog (G-686).** A row whose pass criterion is that focus
returns to the trigger on every close path is scored on the settled active element read AFTER the dialog
has detached — not at a short fixed interval while an exit animation may still be running — and it keeps
the fail-if that focus landing on the document body after close fails. A committed unit pin only stands
for that row when it models the exit-presence delay (the dialog stays mounted after the close until the
test releases it); a test environment that unmounts the dialog synchronously is green on the defect tree,
so the live read remains the receipt (#3556 rounds 1–3: the close-path focus row failed live twice while
the round-2 unit pins were green).

**Fixture text extraction and mirror placement.** A row expecting a sentence text beside a named child element states
which node's text it reads — an element's whole text content includes its child elements' text, so read the sentence
node, not the element's whole text (#3504: a fixture's note-text helper included the mono code child while the row
expected the sentence). A native child-window capture fixture places its mirror where the app's post-mount focus does
not scroll it off-screen — a mirror above the host-injected root was scrolled away by the app's mount focus, leaving
the native capture blank and the UIA read `offscreen=1` while the UIA text transport still carried every line; keep
the mirror in view after the mount focus so the capture leg reads the surface.

## Absence and guards

**Literal predicates (G-430, G-431).** A bound absence guard implements the criterion's exact token,
root and text mode — a raw-text criterion is scanned raw, a symbolic purity ban strips comments and
string text — with a real non-vacuity control and a named evidence allowlist holding no product
source. A guard whose header claims the clause but whose passes never implement it is a suite defect
to fix at authoring. Where the apparatus must spell the banned token, word the row as "zero outside
the named enforcement guard and evidence ledger", or require the token to be constructed, and never
write a repo-wide literal zero the instrument itself contradicts. The evidence allowlist you author
must also name the durable suite you seed in the same pass, or the suite's own prose becomes a hit
against itself.

**Vocabulary (G-445).** A token-class guard proves its declared classes and nothing else. When the
clause is broader — "no surviving suite teaches a deleted subject" versus "these tokens are absent" —
the row states the covered vocabulary and the uncovered remainder and binds a second explicit
predicate for the remainder, one literal search per subject with its hits dispositioned. Widening the
token list is not that second predicate: a list misses a subject named by bare filename or in prose,
and a zero-tolerance widening then reddens on the very absence assertions the suites correctly spell.

**Scan universe (G-441).** A guard that scans the wrong universe returns a confident green while the
banned token ships in tracked source, and a total-count comparison between two trees cannot see the
difference. Require the guard to derive its exclusions from the repository's own definition of source
consulted per path — never a hand-picked list of build-output names, since a name that is build
output in one root is tracked source in another — and to report both the scanned and the excluded
counts. Bind the boundary control explicitly: an untracked, non-ignored probe inside the root is
caught, an ignored one is not, and the self-test asserts the exclusion table's own content so
re-introducing a bad name fails rather than narrowing silently. Bind the equality receipt too: the
same guard on a built tree and on a pristine checkout at one commit reports the same universe, and a
difference between them is the defect.

**Tree condition (G-443).** Name the tree the receipt must come from, and say when the condition under
test can arise in only one of them: a defect that arises from a build must be proven in a tree that
has been built, a property of committed source in a clean checkout. Require a discriminating control
inside the row rather than leaving it to the tester to improvise — a second reading that flips one
variable, so the verdict is attributable. An expected evidence of "the tree is clean" without naming
which tree hands the tester a claim no receipt can settle.

**Sweeps (G-444, G-473).** Do not accept a planner's list of surviving files on its authority: re-run
the search yourself at authoring and again after any row or file the sweep changes, because correcting
one subject changes what the next search returns. Every hit is either owned by a named sub-task or
carries a stated disposition. Then diff the rows the sweep writes against the surviving rows speaking
to the same subject — in a suite that already records a subject as absent, a new row asserting it
present is wrong until the reverse is proven. A surface removal is swept by the surface name and
covers the test modules that assert the surface exists, which is usually an ordinary assertion in a
module the removal never touches.

**Count claims (G-691).** When a retirement reduces a COUNT (capability files, identifiers, labels, commands, windows), a durable row that records the old number names no retired subject, so a token-keyed derivation is blind to it. Search the old count spelling as its own predicate — the number word and the digit beside the noun it counts — over every durable suite, and re-cut the EXPECTED cell, the carried-forward reading, the intro prose and the historical-receipt cell on the spec branch before the verdict (G-554's deadline). A re-cut table set-equal to the files the plan listed still misses these rows because they never appeared in the token search's result.

**Mixed-root absence rows (G-692).** When a retirement retains absence controls byte-identical (G-444/G-469) or adds replacement reddening controls, the retired tokens deliberately live inside test-only code, so an absence-token scan over a mixed production+test source root cannot read zero. Write the row two-part: clean roots that carry no test code read zero hits; each mixed source root runs with the allow-hits switch, expects its measured hit count, and carries a discriminating listing whose hit-FILE set equals the named retained test-only files (zero production-code hits). Name the retained hit-file set in the plan so the tester grades an equality against a named set, never a bare count.

**Search-results and residuals (G-564).** An unrun "the only residual is here" or "zero hits" is an
unverified claim, not a criterion. The row's own text — its command string, its prose, the suite you
seed in the same pass — is a member of the searched universe, and a line-based search cannot match a
phrase wrapped across a break, so a file-and-line expectation is written only when the target sits on
one line. Otherwise state the property as a scoped predicate over the carriers, with a non-vacuity
control.

**Persistence and identity (G-196, G-446, G-437, G-447).** See the real-store leg above for the
semantics a fake cannot reach. A produced artifact is bound to an identity — length, digest, write
time — and no later leg re-produces it at the same path: a probe that drives the real build, a
negative control that re-bundles an incomplete copy, and any packaging setup all overwrite it, so
those legs get a copy under the scratch tree or are ordered after every row measured on the shipped
artifact, and the plan says which. A step that consumes a build artifact names the step that produces
it and proves the producer ran cold, because a cache-restored fingerprint makes the producer a no-op.
A negative leg is designed against the producer order: name the step that reads the fixture and every
step between, and if anything in that path can recreate it — a compile, a generator, a cache restore,
a packaging stage — the fixture cannot live there.

## Artifacts and instruments

**Literals and paths (G-320, G-322, G-323).** A pinned checksum is sourced from the enforcing script
or from the artifact itself, and the row says which artifact it belongs to, because an archive digest
and an extracted-file digest are different artifacts. An out-of-repo toolchain path is named optional,
with the committed script probing internally; comma and multi-path forms are avoided. A staging
script exiting zero does not prove the runtime is ready from the named install directory: gate on the
runtime's own readiness probe, and when the staged copy never becomes ready, drive the real runtime
from the default install directory, disclose the substitution, and never present a stub.

**Expected output of a command (G-643).** A row — and any durable-suite row it seeds — that pins what a
script prints quotes that script's OWN output statement (the format string in the shipped source), not
a plausible rendering of a good run. Put runtime-varying numbers in as placeholders, and keep the
property being graded apart from a total that varies with the tree: the navigation-prose guard prints
its allowlisted-hit count as the first number of its `HITS:` line, so a clean tree still shows a
non-zero total; the ports-seam guard prints no `Scanned files:` line at all, only its `PORTS SEAM: OK`
receipt; and the ui-structure self-test ends `RESULT: CLEAN (10 controls)`, never a bare `PASS`
(#3510: a plan row and three durable rows expecting `HITS: 0 (0 not covered …)` and a bare `PASS` were
unsatisfiable by any correct run). Where no execution grant lets you run the script, its output
statement is the derivation and the row names the role that runs it first (G-460); a literal whose
source you could not read is carried as the property with the authored expectation marked beside it,
never as a quoted receipt. A mismatch discovered at test time belongs to the plan: re-cut the durable
row inside the same round (G-550, G-554) and put the erratum on the channel its reader consumes
(G-599).

**Worked case — the same literal, authored again (G-643; #3540, 2026-12-30).** Twelve days after
#3510 a QA plan row pinned the same guard's zero-hit rendering of its `HITS:` line and a prose
paraphrase of its `RESULT:` line, while the shipped script's own output statement prints its
allowlist branch — the exact mismatch the paragraph above quotes. Both developers flagged the row
independently and the tester carried the correction, but the posted plan comment stayed stale and
the correction arrived at testing. The derivation is a READ, not an execution: open the named
script, find the statement that prints the receipt, and copy its format — a rendering no statement
in the script can produce is never a literal, however plausible; where the quoted receipt is not in
that statement, write the graded property and mark the expectation as authored.

**Identity and reachability (G-371, G-372, G-024, G-093).** For a rename, every enumerated surface's
row asserts the new name is present; removing the old name is necessary and not sufficient, and an
absence-only or tool-neutral copy is not a pass for that surface. Confirm the executing role can reach
every named live fixture — no keychain-only secret it cannot read, no manual step it cannot take — and
name the sanctioned in-repo equivalent where one is needed. Never prove a suite absent with a glob:
dot-directories are invisible to it, so "no files found" under the test tree is a false negative.
Detect an existing suite by reading the directory and extend it, because a shared regression asset
must grow.

**Measurements (G-547, G-515, G-516, G-511).** With N repeats per configuration, require a per-repeat
disposition — a re-taken flag with its reason, or the rejected run retained beside the accepted one —
so the re-taken set is machine-enumerable; a limitation sentence is not a marker because it cannot be
counted. Require at least one deterministic quantity identical across repeats, and require the verdict
to recompute the decision with the re-taken repeats dropped: if the outcome flips, the selection
effect is the finding. A premise imported from outside the tree gets a row that measures it on the
pinned artifact, chosen so it can come back negative, and the falsification's numbers are recorded so
nobody re-opens it expecting a parameter fix. A falsified premise is preserved as a scored regression
pin whose generator ships beside it, and a derived-value pin compares the symbol so a constant move
does not redden it. An artifact a criterion calls recorded or measured is produced by the run it
names; a guard that keeps a fabricated artifact from being committed unseen is fail-closed and states
its own limit — it makes a fake visible, not impossible.

**Shared literals (G-512, G-513).** A row keeping a label, copy string or constant green is bound to
the suite that owns that literal's consumers — for a shared UI literal, the full unit run — never the
one or two suites the editing capsule touched, because a touched-suite receipt cannot see a consumer
living elsewhere. When a change alters a condition a retained pin relies on to elicit its subject, the
row re-points the pin with its assertions byte-identical and binds a reddening control that reproduces
the pre-change redness.

**Coverage and immutability (G-404, G-411).** Check every example an acceptance criterion names in a
parenthetical against the mechanism's real coverage: an example the mechanism does not cover makes the
criterion over-claim its guarantee. For classification rows, confirm the statement reaches the
classifier at all, because an unparseable statement never reaches the arm and the arm is dead code.
A binding criterion's proof is immutable — matching it verbatim and surfacing any conflict as a
Product Owner amendment, never a silent row-level relaxation. A live row's expected behaviour is
read from the shipped mechanism's execution target at the pinned tip — a product doc sentence or a
module doc-comment is a lead, never evidence (G-407): where the shipped model carries an accepted
limitation that contradicts the doc, the row asserts the shipped coverage and the gap is a named
limitation routed to its owning follow-up (G-583). A zero-diff row over a tree that holds a
doc-driven generated artifact names that artifact as the ONE allowed diff and asserts its header /
source-document hash equals the current document; a generated-artifact row names the generator's
source document and its covering suite (G-666, G-621).

**Projections and titles (G-418, G-417).** When a row promises fields of a derived projection, assert
them on the projection: present, non-empty, shaped as the criterion states. Take the projection's
type from the criterion's field list, not only from the architect's names block, and remember a green
test is not evidence for its title.

## Copy and store claims

**Instruments that remember (G-470, G-315, G-306, G-472).** Two contracts were earned together. When
launching the product inside an isolated environment, build the entire variable block from the env
manifest and documented layout, clear any inherited namespace before injecting, assert every derived
path is inside the env root and exists, and refuse to spawn otherwise — an omitted block attached a
child to the machine-global database cluster and wrote test telemetry into a human's data while the
manifest still reported an isolated run. A dry-run that prints the resolved block, executable and
arguments makes isolation reviewable without spawning, and the row pastes that block as its receipt.
For presence and absence, absence is a first-class reading: a success exit with a named absent token
and a printed code-to-state map, never an error, with a genuinely absent input as the distinct
non-zero case; an unset or stderr-merged exit code must never coerce to success in either direction,
because a stop-on-error preference turned a query tool's stderr into a terminating error and blinded
it to "not installed", its commonest state. Beyond that: a published field has one writer, so a value
the owning action never rewrites is stale state to re-derive rather than compute a verdict from; an
aggregate result names the clause that failed; a local may not collide case-insensitively with a
script parameter or automatic variable; and inside double quotes a variable followed immediately by a
colon, a period or an opening bracket must be braced, with a parse-only pass over the file as the
cheapest first green.

**Subject identity (G-472).** Derive the subject's identity and its legitimate multiplicity rather than
assuming them: name the manifest, status or pid-file entry that identifies the owning process,
re-derive its liveness at read time, refuse with a named non-zero when it is missing or ambiguous, and
never fall back to a plausible-but-different process. An instrument can compare listener owners
against the server while the product's contract makes the client the owner, or demand one row where
the platform legitimately binds two address families; both print a confident failure on a correct
tree. Assert ownership separately from row count, and print the resolved identity, its source and
every candidate considered.

**Repairs that unblock observation (G-529, G-180, G-575, G-576).** A mutation on a shared-channel
harness is not surgical: removing a guarded call orphans the code only it used, and on a
warning-emitting harness those diagnostics land on the stream every output-parsing pin reads, so the
negative leg reddens pins unrelated to the mutation. Bind the row to the named pin's message and write
the collateral you expect beside it, and pair a negative leg with a positive one where a guard could
refuse everything, because a one-sided row cannot tell a correct implementation from a
refuse-everything one. Where the mutation's subject is compiled, the restore is followed by a real
rebuild — compile marker present, an up-to-date marker a failure — with an immediate second build of
the same restored tree reading up-to-date as the discriminating control, since a source hash proves
the tree and not the binary the restored leg executes. A failed instrument read returns to the
instrument's owner with its cause and the fix location.

**Documentation of a mechanism (G-398 in the product docs).** When a change alters a stated mechanism,
the blast radius over documents is enumerated in the same commit: search every product document for
the superseded mechanism's name, fix each hit, and say which documents were touched.

**A portaled modal dialog's flow pin composes the real host (G-641).** A synthetic React key event
travels the component tree, so the host shell's ancestor handlers also receive Escape and Enter aimed
at a control inside an open portaled `aria-modal` dialog: the host collapses before the dialog's
decline feedback can render, and its send branch takes the keystroke (#3463 round 1). A row covering a
flow that lives over such a dialog pins the REAL host composition — never the isolated leaf — asserts
that the decline feedback renders, and adds non-vacuity controls proving the host's own key sources
still behave (Escape on the host search still collapses it; Enter on a typed query still sends).

**A stateful acknowledge control's row includes a double-activation arm (G-642).** A guard keyed on
async React state is not a re-entrancy guard: a second activation in the same task reads the stale
state and the async action runs twice (here two native pickers, #3463). A row for a confirm or
acknowledge action that opens an OS dialog or commits once names a double-activation leg (two
synchronous activations with no re-render between, asserting the side effect ran once) and a
release-after-refusal leg (a refused action leaves the control live for a fresh flow); single-
activation tests alone do not prove idempotence.

**A seam pin over a deferred hand-off suppresses the scheduler (G-658).** When a row's clause is a settled focus or state moved by a next-frame or timer callback, the committed pin for it states that the deferred callback is stubbed out so the passive effect under test is the sole writer, then asserts the settled value — never a pin that lets the callback run after the runner's state flush, which observes the runner's order and stays green on the defect tree.

**A self-hosted bundle's preview, worker or wasm row names the served-policy reading and its channel (G-668).** When a live row's observable is a self-hosted bundle's rendered preview or its worker/wasm path, the row names the served document policy the route runs under and the channel that reads admission — the host serve log line for the worker, wasm or imported asset (a 200 fetch with no effect is the refusal signature, never a pass), the backend access log for a dynamic import's route answer, and the rendered surface — because the child window's console is unreachable. The row is `live`: a static pin or a unit harness cannot establish that the served policy admits the route. #3568: the previews stayed empty for three rounds while both developer Node harnesses passed; the rows that carried the ACs read the host serve log and the rendered captures. The row names the suppression and the mutation that reddens the pin (revert the fix), and when a live row and a seam pin disagree the pin's ordering is the suspect.

**A control-pin row over a changed shared submit path names the pre-existing covering suite for other origins (G-670).** When a capsule adds an await or a new asynchronous step to a shared submit or call path, the control-pin list names the pre-existing suite(s) that drive that path for other callers/origins — not only the suites the capsule lists — and the covering test that must now answer the new request is refreshed in the same change. #3572: the plan's Q-03/Q-23 control lists omitted the composer suite that exercises the shared submit path for the installed-host-window origin; every round receipt was green and the required UI leg reddened after the branch landed (a test-only fix, a re-serve and a superseding verdict).

**A published-declaration row names the plan's pre-state route AND its control route (G-671).** When a live row's observable is a declaration reaching a consumer, name the pre-state route the plan actually ships (for an app package: the in-place addon folder OR the registry canonical install) and a control on the other route; a row that only reads the convenient canonical-installed state passes there while the primary route carries no declaration at all (#3507 round 1: the addon-folder bound turns read 0 rows / `otherWebview` while a zip-installed control of the same package read 2 / `host`). The resolver that spans both sources is the one to assert against.

**A live row for a timed act leg quotes the elapsed time against the bound, and its error arm rides the producer's declared completion signal (G-672).** For a multi-second action, record dispatch-to-outcome elapsed beside the bound it settled inside (and the consumer's own longer backstop), assert the accept-within-window leg beside a still-expired-after-the-read-window control, and cover the error arm by the producer's declared completion/error callback rather than a derived status — a row whose error arm can only be reached through an unwired signal is unreachable and stays green on a stale success status (#3507 round 1: a 2 000 ms wait cut off a preview rebuild that reported `performed` after it, and the error arm never published `preview.status: 'error'`).

**A suite README or row that credits a harness case opens the committed fixture's own case table first (G-419).** A credited harness case that does not exist in the fixture is a suite-text defect, not a coverage receipt: open the committed fixture, confirm the case exists in its case list, and trace that it reaches the subject before naming it; otherwise add the case or re-cut the row honestly (e.g. `UNVERIFIED-by-method` with the structural pin as receipt). #3507 round 1: the README and E-32/F-62 credited a bridge/timeout harness case while the fixture had 13 cases and none exercised the bridge; round 2 added the timeout case (14) and re-cut E-32.
