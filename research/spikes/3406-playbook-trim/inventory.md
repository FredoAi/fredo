# Shed-rule inventory - #3406 playbook trim

**Status: BLOCKED at ST-1.** The BEFORE reading AC2 depends on is measured and recorded
below: the committed predicate finds **89 duplicated regions on the pristine tree**, 47 of
them between files this landing does not own. AC2's zero is therefore not reachable inside
this issue's boundary (see `## Blocker`), so no trim has been applied and the per-playbook
row tables are intentionally empty.

This file is the rule-home map the plan's `### API Contracts` section 2 defines. It is
committed ONCE the reading below is stable, so the measurement survives the round rather
than living in a consumed `.opencode/tmp` draft.

## BEFORE reading (G-443: taken FIRST, before the landing's first playbook edit)

Tree: `.worktrees/3406`, detached at `102196e6c76c551f01a1302aef359c0be824a3ed`
(`git rev-parse HEAD` in the worktree), playbooks byte-identical to `7ca6a56`'s recorded rows.

### Ceiling checker (executed)

```
powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell -NoProfile -File .opencode/scripts/check-playbook-ceilings.ps1"
ROOT=C:\Code\fredo\.worktrees\3406
TABLE measuredAt=7ca6a56f5697fdc61887bbe1e865204ef1c0638e entries=11 ondisk=11 compared=11 excluded=references.md
MEASURED n=11
MEASURED auditor.md bytes=47135 ceiling=47135 delta=0
MEASURED curator.md bytes=23303 ceiling=23303 delta=0
MEASURED developer.md bytes=78794 ceiling=78794 delta=0
MEASURED machinist.md bytes=36351 ceiling=36351 delta=0
MEASURED orchestrator.md bytes=193970 ceiling=193970 delta=0
MEASURED product-owner.md bytes=14962 ceiling=14962 delta=0
MEASURED qa-expert.md bytes=136203 ceiling=136203 delta=0
MEASURED software-architect.md bytes=118929 ceiling=118929 delta=0
MEASURED tester.md bytes=137995 ceiling=137995 delta=0
MEASURED toolsmith.md bytes=16526 ceiling=16526 delta=0
MEASURED ui-ux-expert.md bytes=24081 ceiling=24081 delta=0
RESULT: WITHIN CEILINGS (n=11)
EXITCODE=0
```

Every row is at `delta=0` (the ratchet), so ANY byte change to any of the eleven reddens
the check until the row is re-cut - which is why the re-cut is the LAST step of a landing
that touches a playbook.

### P1/P2 baselines - `^#{2,3} ` heading sets and distinct `G-NNN` id sets

Measured over the pristine tree; each block is the exact set the pin `trim-loss:
heading-and-id-census` compares against (a pre-trim member that disappears is a LOSS).

### Baseline: software-architect.md

```
BEGIN HEADINGS software-architect.md
Artifacts produced
Fix Plan authoring (retry rounds)
GitHub conventions
Guardrails
Inputs
Purpose
References
Verification (definition of done)
When dispatched
Workflow
END HEADINGS software-architect.md
BEGIN IDS software-architect.md
G-007
G-009
G-019
G-022
G-023
G-024
G-028
G-033
G-046
G-052
G-103
G-105
G-123
G-124
G-167
G-169
G-170
G-209
G-211
G-220
G-221
G-235
G-236
G-255
G-265
G-266
G-267
G-273
G-274
G-275
G-299
G-314
G-316
G-320
G-322
G-327
G-330
G-337
G-366
G-373
G-374
G-377
G-378
G-397
G-398
G-402
G-403
G-404
G-406
G-407
G-408
G-409
G-411
G-412
G-413
G-416
G-417
G-419
G-423
G-424
G-426
G-430
G-431
G-432
G-435
G-438
G-440
G-441
G-442
G-443
G-444
G-445
G-447
G-449
G-452
G-457
G-459
G-460
G-463
G-466
G-468
G-469
G-473
G-474
G-475
G-477
G-478
G-479
G-480
G-481
G-483
G-484
G-485
G-486
G-490
G-491
G-493
G-494
G-499
G-500
G-501
G-509
G-511
G-512
G-514
G-515
G-516
G-517
G-520
G-522
G-524
G-525
G-526
G-528
G-529
G-530
G-531
G-533
G-536
G-541
G-545
G-547
G-550
G-551
G-553
G-557
G-559
G-561
G-564
G-566
G-567
G-568
G-570
G-578
G-579
G-583
G-584
G-585
G-587
G-588
G-590
G-591
G-592
G-593
G-595
G-597
END IDS software-architect.md
```


### Baseline: developer.md

```
BEGIN HEADINGS developer.md
Artifacts produced
GitHub conventions
Guardrails
Inputs
Purpose
References
Verification (definition of done)
When dispatched
Workflow
END HEADINGS developer.md
BEGIN IDS developer.md
G-004
G-009
G-011
G-031
G-046
G-047
G-051
G-061
G-091
G-092
G-142
G-143
G-156
G-172
G-174
G-182
G-186
G-199
G-222
G-253
G-254
G-268
G-274
G-282
G-314
G-315
G-342
G-346
G-373
G-397
G-398
G-407
G-413
G-419
G-430
G-432
G-433
G-435
G-437
G-441
G-442
G-443
G-444
G-446
G-447
G-450
G-458
G-464
G-465
G-468
G-473
G-476
G-480
G-481
G-483
G-484
G-485
G-499
G-503
G-509
G-510
G-512
G-517
G-520
G-522
G-524
G-525
G-526
G-527
G-528
G-529
G-530
G-531
G-532
G-560
G-565
G-567
G-571
G-573
G-574
G-578
G-584
G-587
G-588
G-591
END IDS developer.md
```


### Baseline: auditor.md

```
BEGIN HEADINGS auditor.md
Artifacts produced
GitHub conventions
Guardrails
Inputs
Purpose
References
Verification (definition of done)
When dispatched
Workflow
END HEADINGS auditor.md
BEGIN IDS auditor.md
G-099
G-180
G-316
G-337
G-399
G-406
G-415
G-429
G-430
G-434
G-435
G-438
G-440
G-441
G-443
G-444
G-445
G-476
G-492
G-511
G-512
G-513
G-520
G-524
G-525
G-526
G-527
G-531
G-532
G-534
G-535
G-536
G-537
G-538
G-540
G-571
G-574
G-575
G-582
G-583
END IDS auditor.md
```


### The store's per-playbook hit partition (executed)

One in-process census over `playbooks/references.md` (592 records, 6,252 lines, 2,533,088
bytes), classifying each record that names one of the six governed paths. `C1-home` = a line
carrying `home:` and the path; `C2-line-address` = a printed `path:NNN`; `C3` = the residual.

| File | total | C1-home | C2-line-address | C3 = total - C1 - C2 |
|---|---|---|---|---|
| orchestrator.md | 306 | 306 | 0 | 0 |
| tester.md | 169 | 169 | 0 | 0 |
| qa-expert.md | 214 | 214 | 0 | 0 |
| software-architect.md | 220 | 220 | 0 | 0 |
| developer.md | 118 | 118 | 0 | 0 |
| auditor.md | 27 | 27 | 0 | 0 |

The six totals reproduce the plan's recorded `-Grep` counts exactly (306 / 169 / 214 / 220 /
118 / 27), so the partition is arithmetic over one executed total and two executed
sub-counts. **Divergence from the plan, measured:** the plan expected `C2 = 2` store-wide
(`references.md:217` -> `qa-expert.md:192`, `references.md:229` -> `orchestrator.md:241`).
An executed search finds **zero** line-address citations into any of the six paths today -
`-Grep "playbooks/.*\.md:[0-9]"` -> `MATCHES: 0` - so the H1 premise no longer holds in
this tree. Both cited texts are gone from the store (no `A11Y-TARGET-SIZE` record exists),
so the child's ledger note would describe a citation that is no longer present. Recorded,
not worked around: the note is #3415's scope.

### The pristine duplication scan (the AC2 BEFORE reading)

```
powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell -NoProfile -File .opencode/scripts/check-playbook-duplication.ps1"
ROOT=C:\Code\fredo\.worktrees\3406
POPULATION files=13 chars=3292028 windows=3289961 excluded=references.md
hits=89
RESULT: DUPLICATE (hits=89)
EXITCODE=1
```

Population: the 11 governed playbooks, the store, and `reference/README.md` (created by
this landing, before any playbook edit - so the population is the shipped universe).

Pair classification (executed, grouping the 89 regions):

```
TOTAL_HITS=89 touching_a_trimmed_file=42 no_trimmed_file=47
auditor.md <-> developer.md = 1
curator.md <-> references.md = 2
developer.md <-> machinist.md = 1
developer.md <-> orchestrator.md = 1
developer.md <-> product-owner.md = 2
developer.md <-> references.md = 2
developer.md <-> tester.md = 4
machinist.md <-> references.md = 5
machinist.md <-> software-architect.md = 1
orchestrator.md <-> product-owner.md = 1
orchestrator.md <-> qa-expert.md = 2
orchestrator.md <-> references.md = 10
orchestrator.md <-> software-architect.md = 2
orchestrator.md <-> tester.md = 1
product-owner.md <-> qa-expert.md = 1
qa-expert.md <-> references.md = 11
qa-expert.md <-> software-architect.md = 9
qa-expert.md <-> ui-ux-expert.md = 3
references.md <-> software-architect.md = 13
references.md <-> tester.md = 10
software-architect.md <-> tester.md = 1
software-architect.md <-> ui-ux-expert.md = 5
tester.md <-> ui-ux-expert.md = 1
```

Every region, with the normalized window the predicate matched:

```
hits=89
DUPLICATE playbooks/auditor.md:14527 playbooks/developer.md:18421 ication from a fresh worktree with no build output, or a "clean" measured before the step that dirties the tree, is true of that tree and false of the tree the 
DUPLICATE playbooks/curator.md:18421 playbooks/references.md:261946 e record-improvement action's machine side owns only the deterministic part ? allocating the g-nnn id and stamping guardrailid on the pipeline.improvement event
DUPLICATE playbooks/curator.md:18748 playbooks/references.md:262295 machine-written on_the_go_improvement stub with a real record (rename the heading to the failure class; fill target_failure / observed / home / effectiveness). 
DUPLICATE playbooks/developer.md:37353 playbooks/machinist.md:10244 path a derived-value fix must not shift, the deliberate direction a legibility fix must not invert, the property a relaxed predicate must keep protecting ? and 
DUPLICATE playbooks/developer.md:46191 playbooks/tester.md:114680 equivalent runner (cargo test) and disclose the substitution against the ci command ? never claim the unavailable run. report the missing tool as a tooling gap 
DUPLICATE playbooks/developer.md:47899 playbooks/tester.md:114934 you rely on it (g-517). a prescribed substitution ? "tool x is unavailable, use y" ? carries a claim about the environment, and it can go stale while the brief 
DUPLICATE playbooks/developer.md:48210 playbooks/tester.md:115257 hat the brief said, what is actually available, what you ran). a stale premise silently downgrades every receipt that follows it, and the disclosure that makes 
DUPLICATE playbooks/developer.md:53874 playbooks/references.md:1229251 date search with a newly named path re-introduces the defect the search existed to prevent, and a second shipped instance of the same single-layout assumption i
DUPLICATE playbooks/developer.md:63593 playbooks/references.md:462028 atform-dependent input ? a scratch/temp root, a home or config path, a shell built-in ? from the runtime's own portable resolver with an explicit fallback chain
DUPLICATE playbooks/developer.md:76901 playbooks/tester.md:135004 n. ## references - docs/agentic-pipeline/common-rules.md - docs/agentic-pipeline/permissions.md (your deny-by-default sandbox - read before acting; final report
DUPLICATE playbooks/developer.md:76916 playbooks/product-owner.md:14176 s - docs/agentic-pipeline/common-rules.md - docs/agentic-pipeline/permissions.md (your deny-by-default sandbox - read before acting; final report must end with 
DUPLICATE playbooks/developer.md:76948 playbooks/orchestrator.md:188670 -rules.md - docs/agentic-pipeline/permissions.md (your deny-by-default sandbox - read before acting; final report must end with '## issues & tool-access gaps') 
DUPLICATE playbooks/developer.md:77020 playbooks/product-owner.md:14280 andbox - read before acting; final report must end with '## issues & tool-access gaps') (research + references usage) - docs/agentic-pipeline/pipeline.md#phase-
DUPLICATE playbooks/machinist.md:5542 playbooks/references.md:1223206 tip), it opens no delivery pull request when a merged one already records the work, and it fails closed with an actionable message when the branch is genuinely 
DUPLICATE playbooks/machinist.md:9195 playbooks/references.md:760175  wrong default in a measurement (a displayed statistic, a duration, a diagnostic count) is a display bug; a wrong default in a semantic triage (a gate choosing 
DUPLICATE playbooks/machinist.md:10244 playbooks/software-architect.md:17238 path a derived-value fix must not shift, the deliberate direction a legibility fix must not invert, the property a relaxed predicate must keep protecting ? and 
DUPLICATE playbooks/machinist.md:12114 playbooks/references.md:699149 nst a document shape the file did not have (a nested-key spelling that matched nothing), so it scanned zero blocks and printed that every block was correct ? a 
DUPLICATE playbooks/machinist.md:19183 playbooks/references.md:652257  only its holders has stated an omission, not a minimal set, and the exclusion reason is what lets a later reader tell a deliberate absence from a forgotten one
DUPLICATE playbooks/machinist.md:20279 playbooks/references.md:654352  rewrite an assertion held write reach to the tree an assertion lives in, and the sole test author was given write reach without the means to land what it wrote
DUPLICATE playbooks/orchestrator.md:34360 playbooks/references.md:542884 criterion describes; where a criterion names a condition, that condition is the premise the receipt must be taken under and is never derived from the constant. 
DUPLICATE playbooks/orchestrator.md:79979 playbooks/tester.md:91009 ever read opencode's own runtime dirs (g-009 family) ? they are not the repo. ~/.local/share/opencode/ (session storage + the tool-output/ spool) is out-of-repo
DUPLICATE playbooks/orchestrator.md:88452 playbooks/references.md:450585 ransition runs ? and carry its required elements into the brief verbatim (a required heading, a reason line for every n/a/edge disposition, a mandatory section)
DUPLICATE playbooks/orchestrator.md:88931 playbooks/references.md:451182 t or a driver ? any artifact a downstream gate or parser reads. this is the artifact-side twin of "an instruction the addressed role cannot execute is a defect"
DUPLICATE playbooks/orchestrator.md:89859 playbooks/references.md:833768 ll that renders without a result as not executed and re-issue it, and verify the child actually started (an expected first action) before assuming it is running
DUPLICATE playbooks/orchestrator.md:90275 playbooks/references.md:834033  after its effect is a notification, not a cancellation ? the receiver must be idempotent (post once, refuse to re-post), which the machine's post-phase guard a
DUPLICATE playbooks/orchestrator.md:118312 playbooks/references.md:1369697  waiting for its slot ports ? especially with a build failure naming the app binary as un-removable or a "blocking on file lock for the artifact directory" line
DUPLICATE playbooks/orchestrator.md:118856 playbooks/references.md:1370244 led by the legacy teardown), then retry the isolated up. never loop down/up on the isolated slot to escape a failure actually caused by a stale legacy watcher. 
DUPLICATE playbooks/orchestrator.md:121766 playbooks/qa-expert.md:16627 ntity synchronously with no motion, that surface is a mount class and can never host a same-window out-then-in pair, so a row multiplying paths by runs over it 
DUPLICATE playbooks/orchestrator.md:141202 playbooks/references.md:872833 allback), re-read every section that binds it ? the plan's own adjudications, the qa rows, and the seeded suite clauses ? and reconcile any disagreement before 
DUPLICATE playbooks/orchestrator.md:142499 playbooks/software-architect.md:92683 ? integration-test targets, #[cfg(test)] modules inside production files, non-frontend trees ? because an importer sweep of the frontend source finds none of th
DUPLICATE playbooks/orchestrator.md:142968 playbooks/references.md:1256999 tance clause, name the trigger that demonstrates it and confirm the deletion does not remove that trigger's only occurrence ? an importer census cannot see this
DUPLICATE playbooks/orchestrator.md:154081 playbooks/qa-expert.md:9528 ed, fielded record (reader + version, os, route, ordered log, attester, instrument disclosure) whose log is the app's real accessibility-tree/live-region text, 
DUPLICATE playbooks/orchestrator.md:170585 playbooks/software-architect.md:79978  binding the model lacks), record an explicit inert resolution naming the missing field and the follow-up that would make it live ? never silently reword the ac
DUPLICATE playbooks/orchestrator.md:181857 playbooks/references.md:66241 re/release is explicit ? acquired by the align, released when the round ends (a verdict leaving testing) or the gate closes ? never inferred from branch state. 
DUPLICATE playbooks/orchestrator.md:188670 playbooks/product-owner.md:14208 -rules.md - docs/agentic-pipeline/permissions.md (your deny-by-default sandbox - read before acting; final report must end with '## issues & tool-access gaps') 
DUPLICATE playbooks/product-owner.md:14280 playbooks/qa-expert.md:133838 andbox - read before acting; final report must end with '## issues & tool-access gaps') (research + references usage) - docs/agentic-pipeline/pipeline.md#phase-
DUPLICATE playbooks/qa-expert.md:7721 playbooks/references.md:2131960 duces the real timing/volume class ? a real transfer, or a fixture with a deliberately idle/slow stream and a partial at a realistic offset ? never only a fast 
DUPLICATE playbooks/qa-expert.md:22666 playbooks/software-architect.md:13485 ated with any resolutions) stays in the a2a file; the triage ? implementation transition auto-assembles the implementation plan and fills your section from it, 
DUPLICATE playbooks/qa-expert.md:23647 playbooks/software-architect.md:23907 triage.md) carries your section draft and ## discussion points. you never post comments to the issue ? all triage deliberation happens in the a2a file (your ## 
DUPLICATE playbooks/qa-expert.md:23814 playbooks/ui-ux-expert.md:2663 rt section + agent-tagged ## discussion points). the state machine refuses to post the a2a file itself as a comment body (hardened after #2694 posted the raw te
DUPLICATE playbooks/qa-expert.md:24011 playbooks/software-architect.md:24280 ). anything that must reach the issue timeline (a product owner question, a human decision) is routed by the orchestrator. ## verification (definition of done) 
DUPLICATE playbooks/qa-expert.md:29014 playbooks/references.md:507351 g a zero diff over it), a carried-forward reading that quotes the old mechanism's wording, a row that cites the mechanism as the reason a behaviour holds ? and 
DUPLICATE playbooks/qa-expert.md:31668 playbooks/software-architect.md:97597  cluster, one process, one bind, nothing changed, never a second instance ? the instrument is an equality between two readings, and two empty readings are equal
DUPLICATE playbooks/qa-expert.md:37732 playbooks/references.md:1919860 verage constants and a per-target floor ? corroborated by a human/vision read; a computed-style or animation-property observation is never sufficient evidence. 
DUPLICATE playbooks/qa-expert.md:37913 playbooks/references.md:1920032 s a full cycle, or supplement a fixed short window with a full-cycle seek, so a window that lands inside one cycle phase cannot present as a one-shot settle. - 
DUPLICATE playbooks/qa-expert.md:43120 playbooks/references.md:1821096 e in the required-test-data line; when only a non-qualifying lever exists, name the equivalent that does qualify, or write the row as a predicate-level negative
DUPLICATE playbooks/qa-expert.md:45199 playbooks/references.md:1676573 e asserting an error/failure path ? even when it is not a backlog ac ? must name an in-repo induction lever, or be scoped as a static/unit pin and marked non-ac
DUPLICATE playbooks/qa-expert.md:47022 playbooks/references.md:1624840 ed test artifact actually exists in the tree (a deliberately skipped artifact is withdrawn, never cited). validate every error-path lever against the runtime's 
DUPLICATE playbooks/qa-expert.md:62547 playbooks/software-architect.md:36819 5's argument face): on #3245 the plan asserted a placed surface reports four actions, while the only production call that builds the witness omits the surface (
DUPLICATE playbooks/qa-expert.md:73397 playbooks/references.md:1193676 thetic input to the event the substrate actually emits (a canvas that consumes gestures through its own handler emits nothing the driver's typing path produces)
DUPLICATE playbooks/qa-expert.md:85916 playbooks/references.md:455369 lement ? each padding, border, gap and inset its own acceptance criteria name, and the conditional presence of each sibling ? is an operand, never an assumption
DUPLICATE playbooks/qa-expert.md:93278 playbooks/references.md:1130564 nd never about the build's cache state. state the one observable only the poisoned input can produce (the named error literal together with the absence of the c
DUPLICATE playbooks/qa-expert.md:107286 playbooks/software-architect.md:106468 path in a plan command (g-322). name such a flag optional and state that the committed script probes the location internally; avoid comma/multi-path arguments. 
DUPLICATE playbooks/qa-expert.md:107630 playbooks/references.md:1589275 ry; when the staged copy does not become ready, drive the real runtime from the default install directory, disclose the substitution, and never present a stub. 
DUPLICATE playbooks/qa-expert.md:115535 playbooks/software-architect.md:72721  test runner, a guard driver or a harness probe whose subject ? the pin, the script or the fixture it targets ? is produced by a later sub-task, the instrument 
DUPLICATE playbooks/qa-expert.md:121933 playbooks/software-architect.md:83154  a synthesis onto a bindable character is unavoidable, enumerate every place in the surface that binds that character and prove the glyph still resolves to its 
DUPLICATE playbooks/qa-expert.md:133719 playbooks/ui-ux-expert.md:22853 ). ## references - docs/agentic-pipeline/common-rules.md - docs/agentic-pipeline/permissions.md (your deny-by-default sandbox - read before acting; final report
DUPLICATE playbooks/qa-expert.md:133840 playbooks/software-architect.md:116871 dbox - read before acting; final report must end with '## issues & tool-access gaps') (research + references usage) - docs/agentic-pipeline/pipeline.md#phase-2-
DUPLICATE playbooks/qa-expert.md:133934 playbooks/ui-ux-expert.md:23068 h + references usage) - docs/agentic-pipeline/pipeline.md#phase-2-triage - docs/agentic-pipeline/artifacts.md#implementation-plan-issue - docs/agentic-pipeline/
DUPLICATE playbooks/references.md:338955 playbooks/software-architect.md:54104 ant) or host-internal (called by host code only ? never registered, never granted, absent from all three places). a host-internal seam is not a lockstep command
DUPLICATE playbooks/references.md:341394 playbooks/software-architect.md:43084  the shared canceller would end a live hold (the inverse defect) ? and make the stuck state unrepresentable with an invariant that self-heals on the next read. 
DUPLICATE playbooks/references.md:480948 playbooks/software-architect.md:90405 rigger is undefined for this measurement, the rule below governs, and this is a narrowing disclosed in the record and the verdict with what it costs that clause
DUPLICATE playbooks/references.md:636727 playbooks/tester.md:106771 guage, an accent, a resolution) must be named by the ac or it is not the blocker's business, and a probe whose numbers satisfy the product's usability contract 
DUPLICATE playbooks/references.md:636957 playbooks/tester.md:106992 spositions are then a blank reading (a row fail) or the drive the probe makes possible. then search the record for a prior refutation on the same environment: a
DUPLICATE playbooks/references.md:755180 playbooks/software-architect.md:39333 ssible before this change and possible after it, and is that reading in this round?* if the answer is a property the fix assumes (that a mechanism stays inert, 
DUPLICATE playbooks/references.md:807074 playbooks/software-architect.md:87134 ing constraint (state the numbers ? the prompt-token count against the cap that never engaged) so a later reader does not re-open it expecting a parameter fix. 
DUPLICATE playbooks/references.md:846210 playbooks/software-architect.md:41030 es the invariant's precondition, which sub-task owns keeping it, and ? where the change alters that precondition ? the re-point line the executor must perform. 
DUPLICATE playbooks/references.md:1030330 playbooks/software-architect.md:102127 breaks is usually an ordinary assertion in a module the removal never touches, and its most likely author is the neighbouring spec that last touched the surface
DUPLICATE playbooks/references.md:1116085 playbooks/tester.md:88418 ng, not a product wedge, and not evidence about the leg. re-drive only after changing the window or the route; repeating the same oversized call at the default 
DUPLICATE playbooks/references.md:1280245 playbooks/software-architect.md:80310  that asserts every projected surface in a single snapshot; a per-cell matrix is supplementary, never the proof. an aggregate count over a global selector must 
DUPLICATE playbooks/references.md:1323077 playbooks/software-architect.md:78292  if the proof genuinely cannot be met, the only route is a product owner amendment recorded on the issue ? never a silent plan-side relaxation. at convergence, 
DUPLICATE playbooks/references.md:1359369 playbooks/software-architect.md:76387 lassification requirement, confirm the statement reaches the classifier arm at the pinned parser version ? a keyword-arm move is necessary but not sufficient: a
DUPLICATE playbooks/references.md:1359849 playbooks/software-architect.md:76916  an observable the mechanism certainly covers, and record any residual the mechanism cannot cover as a named follow-up ? never fold it into the ac implicitly. a
DUPLICATE playbooks/references.md:1360481 playbooks/software-architect.md:77729 plements g-377 (a dependency-provided observable must be produced by the dependency) and g-316 (a lever/expectation must match the runtime's real behaviour). - 
DUPLICATE playbooks/references.md:1367552 playbooks/tester.md:94138 e that defines it, or search the whole workspace for the exact token (including non-frontend trees) ? and state the searched surface and the exact token in the 
DUPLICATE playbooks/references.md:1372156 playbooks/software-architect.md:63935 sumer in the same change. a derived mirror kept for compatibility is never left as a silently-degrading path: either migrate the consumer or remove the mirror. 
DUPLICATE playbooks/references.md:1385353 playbooks/tester.md:114271  the script and is not subject to the direct deny or the no-command-chaining rule. only when the wrapper also fails is the leg a named tooling blocker (g-053). 
DUPLICATE playbooks/references.md:1589273 playbooks/tester.md:112119 tory; when the staged copy does not become ready, drive the real runtime from the default install directory, disclose the substitution, and never present a stub
DUPLICATE playbooks/references.md:2041134 playbooks/tester.md:93651 rd it as an explicit observation with raw numbers and judge it against the acceptance criterion's qualitative bar and the plan's sampling unit (per reply length
DUPLICATE playbooks/references.md:2240282 playbooks/tester.md:80518 the default paid model selected. a fixture costing more than a handful of llm turns per session requires explicit orchestrator + human sign-off before driving. 
DUPLICATE playbooks/references.md:2289482 playbooks/tester.md:78760 in the feature's durable smoke suite (written by the developer once) so every tester round executes the same proven sequence instead of rediscovering the driver
DUPLICATE playbooks/references.md:2402821 playbooks/tester.md:64027 ms window on a quiescent graph (a live-streaming graph restarts the sim on every structural change by design ? settle must be observed with no new deliveries). 
DUPLICATE playbooks/software-architect.md:13262 playbooks/ui-ux-expert.md:1864  resolve discussion ? answer every ## discussion point aimed at your section, resolving it or explicitly deferring with a reason. no point is left unaddressed. 
DUPLICATE playbooks/software-architect.md:13483 playbooks/ui-ux-expert.md:2084 pdated with any resolutions) stays in the a2a file; the triage ? implementation transition auto-assembles the implementation plan and fills your section from it
DUPLICATE playbooks/software-architect.md:23907 playbooks/ui-ux-expert.md:2493 triage.md) carries your section draft and ## discussion points. you never post comments to the issue ? all triage deliberation happens in the a2a file (your ## 
DUPLICATE playbooks/software-architect.md:24280 playbooks/ui-ux-expert.md:2860 ). anything that must reach the issue timeline (a product owner question, a human decision) is routed by the orchestrator. ## verification (definition of done) 
DUPLICATE playbooks/software-architect.md:116869 playbooks/tester.md:135123 andbox - read before acting; final report must end with '## issues & tool-access gaps') (research + references usage) - docs/agentic-pipeline/pipeline.md#phase-
DUPLICATE playbooks/software-architect.md:116871 playbooks/ui-ux-expert.md:22974 dbox - read before acting; final report must end with '## issues & tool-access gaps') (research + references usage) - docs/agentic-pipeline/pipeline.md#phase-2-
DUPLICATE playbooks/tester.md:135123 playbooks/ui-ux-expert.md:22972 andbox - read before acting; final report must end with '## issues & tool-access gaps') (research + references usage) - docs/agentic-pipeline/pipeline.md#phase-
```


## Disposition of the BEFORE reading

`hits = resolved-by-the-trim + BLOCKER` - the plan's third bucket
(`dispositioned-in-the-store-note`) is the CHILD's note, which this issue is explicitly
forbidden to write, so it is not available here.

- **resolved-by-the-trim: 0** - no trim was applied (see the blocker). The 42 regions that
  involve `software-architect.md`, `developer.md` or `auditor.md` are the ones a completed
  trim could plausibly resolve, because the duplicated text in those files is case-law the
  store already carries and the trim moves it out.
- **BLOCKER: 47** - regions between files this issue does not own, or between a playbook and
  the store. No deletion inside this landing can resolve them (see `## Blocker`).

## Scope table (closed world: every `*.md` under the playbooks dir minus `references.md`)

| playbook | disposition | shed rules | destination files |
|---|---|---|---|
| `software-architect.md` | trimmed (target at or below 40000) | pending the blocker | `reference/software-architect-guidance.md` |
| `developer.md` | trimmed (target at or below 30000) | pending the blocker | `reference/developer-guidance.md` |
| `auditor.md` | trimmed (target at or below 40000) | pending the blocker | `reference/auditor-guidance.md` |
| `orchestrator.md` | ratchet (trim is #3415) | 0 | - |
| `tester.md` | ratchet (trim is #3415) | 0 | - |
| `qa-expert.md` | ratchet (trim is #3415) | 0 | - |
| `curator.md` | ratchet | 0 | - |
| `machinist.md` | ratchet | 0 | - |
| `toolsmith.md` | ratchet | 0 | - |
| `ui-ux-expert.md` | ratchet | 0 | - |
| `product-owner.md` | ratchet | 0 | - |

## Row schema (filled per trimmed playbook when the trim runs)

| `#` | `playbook:lines` | `rule` (imperative, <= 140 chars) | `rule key` (kebab-case, <= 60 chars) | `G-ids` | `destination kind` | `destination anchor` | `proof (executed read)` | `owner` |

`destination kind` is exactly one of `CORE` (compacted in place), `REFERENCE`
(`reference/<role>-guidance.md` + section anchor), `STORE` (`references.md#G-NNN`, permitted
only for case-law the store already carries, proof = an `-Id G-NNN` read quoting the
record's own sentence), or `LEDGER` (the single historical-address note, #3415's).

`proof (executed read)` is the command AND the line it returned - never a claim.

## Reconciliation (per trimmed playbook, filled at close-out)

| playbook | removed lines (diff) | sum of row spans | in-place compaction lines | residual |

`residual` must read `0`, and `removed lines (diff)` is taken from the branch diff
independently of this map (`git diff <base> <tip> -- <path>`, the removed-line count).

## Blocker

AC2's predicate is a property of the WHOLE tree, and the pristine tree already carries 89
duplicated regions. 47 of them do not involve any file this landing trims:

- **store <-> playbook (53 of the 89; 38 of those are outside this landing's three files):**
  `orchestrator` 10, `qa-expert` 11, `tester` 10, `machinist` 5, `curator` 2 (+ `developer` 2 and
  `software-architect` 13, which a completed trim could resolve) - the store's records quote
  guardrail prose these playbooks also carry verbatim. Resolving a region means DELETING the
  playbook's copy (the store is its home) or rewriting the store record. The first is a trim of
  #3415's three files (or of `machinist`/`curator`, owned by no landing), and the second is
  forbidden to this issue.
- **playbook <-> playbook (36):** the eleven `## References` lists share long identical
  bullets (`permissions.md ... final report must end with ...`, `common-rules.md`,
  `pipeline.md#phase-2-triage`, ...), and several guardrail passages are byte-identical
  across `qa-expert`/`software-architect`/`ui-ux-expert`/`orchestrator`/`tester`. Nine of the
  36 involve no file this landing trims; resolving any of them means editing the References
  region or the body of a file this landing does not own.

So the predicate cannot read zero at this issue's tip, and AC2 cannot be satisfied by
`resolved-by-the-trim` alone. The three shapes that would satisfy it all need a decision
above this role: (i) an AC amendment scoping AC2's zero to duplication the landing
INTRODUCES, with this measured set frozen as the baseline; (ii) folding the six-playbook
trim and the store-side disposition into one landing (#3415 plus the store note); or
(iii) a PO amendment that narrows the predicate's source set. None of the three may be
assumed by the developer, and the AC is never satisfied by prose.
