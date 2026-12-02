# Pipeline-Level UI/UX Changes

Research record, 2026-12-02. Question: **what should change in Fredo's agentic
pipeline** — not in product code — so that UI/UX quality becomes systematic instead
of dependent on how well a capsule happened to be worded.

Companion documents:
- `47-agent-ui-ux-anti-slop.md` — the design discipline this assumes (slop definition,
  evidence, impact-rate rubric).
- `48-ui-ux-design-for-deepseek-v4-1-flash.md` — model-specific surfaces.

---

## 1. What is already enforced (do not re-propose)

The pipeline is stronger here than a gap analysis usually assumes. Verified against
the tree, not remembered:

| Already real | Where | Why it matters |
|---|---|---|
| Colour + contrast gate runs in CI | `.github/workflows/validate.yml:115` → `pnpm --filter @fredo/ui contrast:gate` | A deterministic design gate already exists and is already blocking |
| Raw-colour scanner with allowlist + baseline | `apps/ui/src/app/theme/contrast/` (#3033) | The producer→evaluate→baseline architecture any new gate should copy |
| Named guard steps with `-SelfTest` | `validate.yml` ("Ports seam guard", "Navigation prose absence guard") | The house pattern: script + self-test + named CI step |
| Tester drives the real UI, captures DOM **and** screenshot, reads console, must open the image | `docs/agentic-pipeline/playbooks/tester.md:24–30` | Visual evidence is already mandatory and already vision-checked |
| Accessibility rows for icon-only controls | `qa-expert.md` G-423 | a11y is not absent from the QA plan |
| Rendered-leg rows per gate member | `qa-expert.md` G-403 | A gate auditing a class already needs one row per member |
| Contrast floors clear the pre-change control | `qa-expert.md` G-235 | Design gates already avoid unsatisfiable absolutes |
| Plan-drivability census | `.opencode/scripts/check-plan-drivability.ps1` + `pipeline-checks` skill | The "refuse undrivable rows at the planning exit" precedent, enforced twice (script + A3 guard) |

**Conclusion:** the pipeline does not lack UI testing, a11y awareness, or a
deterministic-gate culture. It lacks **routing** (is this work UI work at all?) and
**pinning** (was a design decision actually made, and can anyone verify it later?).

---

## 2. The gaps, stated precisely

### Gap A — "backend-only" is a self-classification nobody checks

`ui-ux-expert.md` says: *"N/A is correct when the work has no user-visible surface."*
Nothing verifies that claim. A spec that touches `apps/ui/**` can return `N/A` from the
UI/UX role and proceed. The only artefact that could contradict it — the plan's own file
list — is never cross-checked against it.

### Gap B — the aesthetic direction is unrecorded and therefore unverifiable

`frontend-design` offers **seven** aesthetic directions. `ui-ux-expert.md` says the
direction is *encoded into the capsule's `patterns` field*, and the skill says the
Orchestrator *"checks the PR against these aesthetic patterns alongside functional
acceptance criteria."*

But a capsule is planning-time state that is discarded when the spec closes. So:
- there is no durable record of which direction a surface committed to;
- the Orchestrator's "check" has no reference to check against;
- the Auditor correctly refuses to judge taste, so after implementation **nothing owns
  the aesthetic outcome at all**.

A seven-item menu plus no record is structurally the same as no decision.

### Gap C — the Developer never loads the design skill

`frontend-design` § Capsule Integration states it plainly:

> *"The Developer receives this capsule and implements accordingly — no skill loading
> needed at Developer level."*

This means design fidelity is a function of capsule wording alone. A thin capsule
produces a generic surface, and nothing downstream can tell the difference between
"the design was not followed" and "the design was never specified".

### Gap D — CI is blind to composition

`contrast:gate` catches colour. Nothing catches: four radii, six shadows, a gradient per
card, `gap="4"` everywhere, a spinner where a skeleton belongs, a non-monotonic heading
scale. These are the *visual* tells from `47` §1.2, and they are as mechanisable as
contrast was.

### Gap E — perceptual coverage is ad hoc, not default

G-423 covers icon-only accessible names. Nothing makes **focus visibility**,
**`prefers-reduced-motion`**, or **target size** default rows when a surface has motion
or interactive chrome. They appear when someone remembers.

---

## 3. The changes

Impact rate uses the rubric in `47` § "Impact-rate rubric" (1–5; coverage × enforcement;
**predicted, not measured**).

| # | Change | Impact | Pros | Cons | Files |
|---|---|---|---|---|---|
| 1 | **UI-surface gate** — if the plan's file list touches `apps/ui/**`, the UI/UX section cannot be bare `N/A` | **5** | Closes the only path by which a user-visible spec skips design review; mechanical; lands *before* implementation, the cheapest point to fix | File-list heuristics false-positive on shared utils/stores; needs a declared, reviewed override | `.opencode/scripts/check-ui-surface-declared.ps1` (new) · `pipeline-checks/SKILL.md` · state-machine A3 guard |
| 2 | **Pin the aesthetic direction** — one named direction + the concrete artefact it was derived from, recorded in the plan; QA binds a row to the pin | **5** | Turns taste into a checkable claim so the Auditor verifies a pin instead of an opinion; kills tone-shopping; gives the Orchestrator's existing "check" something to check | A pin can be declared and then ignored unless #3 lands; adds a mandatory field some planners will treat as ceremony | `playbooks/ui-ux-expert.md` · `templates/triage-plan-template.md` · `playbooks/qa-expert.md` |
| 3 | **Composition gate** — radii/shadows/gradients, spacing-value count, heading scale, spinner-vs-skeleton; a sibling of `contrast/` with `-SelfTest` | **5** | Deterministic; catches the visual tells CI cannot see; inherits the #3033 architecture; keeps #2 honest | Source greps are fragile across JSX/CSS-in-JS; waiver debt if the rule set is broad; needs an owner | `apps/ui/src/app/theme/composition/` (new) · `validate.yml` · root `package.json` (`lint` stub) |
| 4 | **Make the capsule carry the direction verbatim — or let the Developer load `frontend-design`** | **4** | Removes the fidelity leak in Gap C; either fix is small | Loading the skill costs context on every UI task; verbatim capsules bloat; doing both is waste | `frontend-design/SKILL.md` § Capsule Integration · `playbooks/ui-ux-expert.md` |
| 5 | **Default perceptual rows** — focus ring visible, `prefers-reduced-motion` honoured, targets ≥24×24, applied conditionally on motion/interactive chrome | **4** | Extends proven a11y practice to the two failures that ship most often; deterministic | Row-fatigue if applied unconditionally; some rows need a rendered leg | `playbooks/qa-expert.md` (new G-record) · `templates/Tests-runs-comment-template.md` |
| 6 | **`N/A` must state its reason + a copy contract** | **3** | Reuses the precedent already used for docs-only slices in the same playbook; every N/A becomes auditable | Adds a paragraph to every backend spec; the copy half only applies to language changes | `playbooks/ui-ux-expert.md` |
| 7 | **Structural-retention gate on UI redesigns** — record links/fields/handlers/headings, fail if one disappears | **4** | Prevents the most expensive regression class: a redesign silently dropping a working control | Snapshot format needed; noisy under conditional rendering; intentional removals need an argued allowlist | `.opencode/scripts/check-ui-structure-retained.ps1` (new) · `validate.yml` |

### Why 1 and 2 are the same fix

Both replace a judgement with a record:

- Gap A: *"this is backend-only"* → a file-list fact that can contradict it.
- Gap B: *"the design follows direction X"* → a pinned claim that can be falsified.

The pipeline's own design principle is already this — `staffing.md`: *"No material
information lives only in an agent's ephemeral context. If it isn't on the issue
timeline, it didn't happen."* The aesthetic decision is currently exactly the material
information that violates that rule.

---

## 4. Adoption order

| Phase | Rows | Cost | Why this order |
|---|---|---|---|
| 1 | 2, 1 | hours (prose + template) | No code; immediately makes design decisions durable and auditable |
| 2 | 3 | the only real build | Keeps phase 1 honest — a pin nothing verifies is better prose, not a control |
| 3 | 4, 5, 7 | small, independent | Cheap gates once the record exists |
| 4 | 6 | trivial | Quality-of-life; do it whenever the playbook is next edited |

**Boundaries held:** none of these require `opencode.json` (human-owned). Row 3 lands
**advisory before blocking**, matching how the colour gate was adopted. Every new script
must ship with `-SelfTest` and be pinned by the harness — the `pipeline-checks` contract.

---

## 5. Open questions

1. **Does a composition gate change outcomes, or just relocate the argument into waiver
   files?** No public evidence either way; the honest test is running it advisory on the
   current tree and reading the findings by hand.
2. **Is "one direction per application" even the right granularity** for a shell hosting
   ~14 applications? Too many directions read as incoherence; one direction may flatten
   genuinely different jobs. Fredo-specific, no external answer.
3. **Row 4's trade-off is real, not obvious:** context cost on every UI task vs. design
   fidelity. Needs a deliberate decision, not a default.

---

## 6. Sources

**Repo (primary for this document)**
- `.github/workflows/validate.yml` — CI gate surface (contrast gate at :115)
- `apps/ui/src/app/theme/contrast/` — #3033 gate architecture
- `.opencode/skills/frontend-design/SKILL.md` — direction menu; § Capsule Integration
- `.opencode/skills/pipeline-checks/SKILL.md` — the four committed instruments
- `docs/agentic-pipeline/playbooks/ui-ux-expert.md` — N/A policy, copy-contract precedent, a11y/contrast guardrails
- `docs/agentic-pipeline/playbooks/qa-expert.md` — G-235, G-403, G-423
- `docs/agentic-pipeline/playbooks/tester.md` — UI evidence protocol (:24–30)
- `docs/agentic-pipeline/staffing.md` — the ephemeral-context rule
- `.opencode/scripts/check-plan-drivability.ps1` — the pre-flight precedent

**External** — see `47` §8. This document adds no new external sources; it is an
application of that evidence to this pipeline.
