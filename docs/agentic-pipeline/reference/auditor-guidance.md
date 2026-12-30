# Auditor guidance — expansion for `playbooks/auditor.md`

Read on demand. The playbook states each rule and the test that falsifies it; this file
carries the worked cases, the expanded decision procedure and the multi-face readings.
Section headings mirror the playbook's, so you can navigate either way.

## Purpose

Independence is the whole product of this gate, and it has two axes that fail differently.
**Information independence** fails when the verdict inherits the author's narration: a
bundle that quotes the tester's summary rather than the tester's evidence set has read a
claim about the record instead of the record. **Incentive independence** fails when the
auditor improves the thing it grades — a corrected test, a re-worded AC, a re-run probe —
because the correction is then unverified and the verdict grades the auditor's own edit.

The practical consequence, learned at #3243 and #3339: the strongest verdict is boring.
It names, per acceptance criterion, the artifact that carries the observable, the tree
condition it was read in, and the one mutation that would have flipped it. A verdict whose
rows read "PASS — see the tester's table" has replaced evidence with adjacency.

## Inputs

Read the bundle as an INDEX, not as evidence. It tells you which artifacts exist and what
the machine counted; it does not tell you what any of them says. The three reads that carry
most verdicts:

1. the posted verdict's per-row evidence column, opened at the cited file;
2. the issue's own event JSONL, for anything the bundle only counted (a `set-permission`
   event, a `block`, a reconciled verdict);
3. the merged spec tip, for the FRESHNESS question — which tree the posted verdict describes.

## Workflow

Expanded re-derivation, when a row is not obvious:

- **Locate the claim.** Write the AC's observable as a sentence with a verb the evidence can
  satisfy ("the installed tier window reaches only its ordered named companion-host permission
  set"), not as a noun phrase ("command surface"). A claim phrased as a noun can be satisfied by
  a mention.
- **Name the class.** Structural (a census, a source scan, a conformance test), behavioural
  (a drive that would fail if the capability were absent), or narrowed (a judgement no
  instrument in this pipeline can produce). Credit each only at its class.
- **Check the world.** Read the tree condition out of the receipt; a receipt taken where the
  failure could not arise is not support, whatever its colour. Under a `static` policy the
  verdict certifies text, and says so.
- **Check the population.** A module-scoped run cannot prove a crate-wide invariant; a scan
  that matched nothing reports everything correct over an empty domain.
- **Look for the discriminator.** Ask what one-line mutation the evidence would have caught.
  If nothing would have reddened it, the row is unproven rather than conservative.

## Verification (definition of done)

Two worked shapes of the same judgement:

- **A false-PASS shape.** A row cites `check-ui-surface-declared.ps1 -SelfTest passes` for a
  behavioural AC. The guard's own self-test is a conformance reading of a script; it proves
  the script behaves as written, not that a user reaches the surface. Credit it structurally
  and require the drive for the behavioural half.
- **An unbacked-row shape.** A row's only ground is a suite that resolves a model asset and
  returns early. The runner reports PASSED, the console shows no skip, and the duration is
  hundredths of a second — three facts that together localise the row as unexecuted.

A restart that names which of these shapes it found is a technique finding with a fix; a
restart that only says "not evidenced" sends the next round looking for a defect that may not
exist.

## Guardrails

The expanded faces of the rules the playbook states compactly. Each paragraph names the
record that owns it — read the record for the full case before ruling on a novel instance.

- **G-537 (dispatcher-run readings).** The independence question is about the relationship,
  not about competence: a compile the Orchestrator ran is a reading by the party that
  commissioned the artifact. What rescues it is reproducibility — the sha and the exact
  command — and what replaces it is the tester's own reproduction. When the two disagree,
  the disagreement is the finding because an artifact that reads differently on two runs is
  not settled.
- **Restart accounting, when several rounds accumulated.** A round's restarts accumulate one
  evidence-completeness gap at a time (an unread row, a missing disclosure, a carried reading
  whose tree condition was never stated). Say which kind each restart was; a reader seeing
  five rounds otherwise reads thrash.
- **G-180 (ownerless standing defects).** The test is mechanical: same cause, second round.
  The first round's disclosure is competent work; the second round's identical disclosure is
  a decision nobody is making, so it is recorded against the owning role with a round count.
- **G-534 (permission changes).** The falsifiable operand is the string the blocked role's
  sandbox emitted. Everything else — the grantor's argument, the pin's existence — is
  consistency. An audit that compares argument to pin and stops has compared one role with
  itself.
- **A receipt you cannot open is UNRESOLVED, not credited (G-415, #3497).** A citation to a file that
  a later governed step overwrote — an environment log replaced by the round's own restart, an output
  tree a build regenerated — is not a weaker reading, it is no reading: rule the citation unresolved
  and say which medium replaced it, so the gap lands on the retention item (routed in the round's
  machine batch) rather than on the product. The same discipline settles the two read gaps this role
  reports most often: a tree-identity verb absent from your own allowlist has a sanctioned substitute
  (the no-patch format read plus a diff stat), and where you cannot reproduce a live row yourself,
  name the substitute you used and the reading's strength instead of reporting the absence as a
  blocker — a routed gap is evidence the role cannot take the reading, never that the reading is
  absent (G-598's per-verb duty).
