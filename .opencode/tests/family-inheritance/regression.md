# Family inheritance regression tests

The "must not change" baseline for the continuation-slice inheritance surface (Spec #3596). This
slice is ADDITIVE: one optional `###` plan subsection, one new planning-exit arm, one new optional
flag on an existing action. Everything listed below is a retained invariant — a diff against the
named path, or a pre-existing pin that must stay green, is the receipt.

**Verification policy: `static`.** **Oracle:** the committed offline harness
`.opencode/scripts/test-scripts.ps1`, plus empty-diff construction proofs over the named paths and
the machine's own reads. No app, webview or `telemetry_spans` surface exists in this slice.

---

- [ ] R-1 **The planning-exit gate is not weakened.** The required-heading set, the size-cap arm
  and the placeholder arm behave as today (`domain/guards.rs` planning arm), and a plan WITHOUT the
  record is admitted with byte-for-byte today's outcome. The record is OPTIONAL and adds no check
  when absent. Receipt: the two existing no-record pins stay green AND unmodified (a pin body
  edited to plant a record would green the arm while destroying its control).
- [ ] R-2 **The post-audit success gate stays per-spec.** Every member still needs all three of:
  branch descent from the main tip, its OWN `pipeline.improvement` event, and the merged
  maintenance receipt. A batched pass substitutes nothing. Receipt: the per-member success-exit and
  refusal pins stay green, and a run over two members with only one satisfying the conditions
  refuses on the other.
- [ ] R-3 **The audit verdict stays per-spec and independent.** No batched pass writes an
  `audit.verdict`, relaxes an evidence requirement, or moves the verdict's owner. The audit
  AC-coverage gate is untouched.
- [ ] R-4 **No new phase, no new label.** The phase model and the label vocabulary are unedited;
  `record-improvement` stays ONE action with ONE outcome spelling in the census (the batched call is
  a FLAG, not a second action).
- [ ] R-5 **One family computation.** The family join, key grammar, selector and rollup are
  consumed, never re-derived: the family module, the final-status KPI module and the metrics module
  show an empty diff against the fork tip. Any member set or key the feature renders comes from that
  one computation.
- [ ] R-6 **The record is a plan artifact, not a second persistence path.** The suite-declaration
  parser and its first-entry-only persistence call site are unedited; an inherited suite is a
  CITATION of the source member's declared suite names.
- [ ] R-7 **The single-spec improvement path is unchanged.** Without the family flag the call
  posts one comment and one event with today's attribute set, allocates one guardrail id, and the
  pre-existing single-spec pins stay green.
- [ ] R-8 **The guidance carriers stay inside their committed guards.** The playbook byte-ceiling
  pins, the playbook-duplication delta pin (`new=0`), the playbook reference-route pin, and the
  template-order/marker arm of the planning-exit census all stay green. Growing a governed playbook
  requires re-cutting its ceiling AND the literal targets in the same pass — never a silent
  ratchet relaxation.
- [ ] R-9 **The harness count is relational.** `Total:` at the tested tip equals the fork-point
  `Total:` plus the declared new-pin count; `Passed:` equals `Total:`; no `Failed:` line. A shrink
  is lost coverage and a larger-than-declared growth is an undeclared pin.
- [ ] R-10 **The record stays append-only.** `--action verify` reports `INTEGRITY: OK` after the
  run; no arm rewrites or backdates an event.

## Overlapping prior suites

- [`.opencode/tests/pipeline-hygiene/`](../pipeline-hygiene/) — the pipeline machine's ports,
  emit-token shapes and the design-record planning-exit gates. Its planning-exit and harness-parity
  rows overlap the gate this slice extends.
- [`.opencode/tests/pipeline/`](../pipeline/) — the `--action help` actor-gate baseline. It must
  show NO new action entry for this slice (the family pass is a flag).
- [`.opencode/tests/machine-landing/`](../machine-landing/) — the post-audit SPEC MAINT PR route and
  the maintenance receipt the post-audit gate reads (R-2's third condition).
- [`.opencode/tests/pipeline-kpis/`](../pipeline-kpis/) — the family rollup and Final Status KPI
  family table, i.e. the ONE family computation R-5 protects.
- [`.opencode/tests/planning-census/`](../planning-census/) — the triage-census and plan-shape pins
  the template arm of the planning-exit census belongs to.
