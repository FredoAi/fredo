# Agent UI/UX Research — Removing AI Slop, and What the Evidence Actually Supports

Desk research, 2026-12-02. Scope: (1) what "AI slop" is and how to detect it,
(2) what peer-reviewed / primary HCI sources say about designing *for* agents,
(3) the most-used agent skills and what the good ones structurally do, and
(4) where Fredo already stands and what is missing.

This document is a research record, not a spec. It proposes no product change.

---

## 0. Evidence tiers — read every claim against its tier

| Tier | Sources used here | How much weight to give it |
|---|---|---|
| **A — Peer-reviewed HCI** | Amershi et al. CHI'19; Horvitz CHI'99; Buçinca et al. CSCW'21; Shneiderman IJHCI'20; Doherty & Thadani 1982 | Load-bearing. Design from these. |
| **A− — Position / synthesis paper** | Zhu et al. arXiv 2606.20630 (2026), a systematic synthesis of 106 papers, *not yet peer-reviewed* | Strong scaffolding; treat individual principles as well-sourced claims, not settled fact. |
| **B — Primary industry research** | NN/g articles (2024–2026); Apple HIG; Google PAIR Guidebook; Microsoft HAX | High practical authority, methodologically open. |
| **C — Practitioner synthesis** | Smashing Magazine (Yocco, 2026); agentic-ux.com; Impeccable / Hallmark READMEs | Good pattern vocabulary and craft detail. **Not evidence.** |
| **D — Discursive** | The 2025–26 "AI slop" blog wave, Medium posts, community leaderboards | Signals of a real phenomenon; zero measurement. Use for hypotheses only. |

**The honest gap:** "AI slop" is a 2024–26 coinage. There is **no peer-reviewed
literature measuring "slop."** What is peer-reviewed is the machinery underneath
it — visual perception, working memory, trust calibration, overreliance, mixed
initiative. So the defensible move is: *define slop precisely enough to be
detected mechanically, then justify each detector by an adjacent measured result.*

---

## 1. What AI slop actually is

### 1.1 The mechanism, not the surface

Three independent accounts converge on the same causal story:

1. **Generation without a brief lands on the statistical mean.** Ask for a page
   with no other guidance and the model returns the most probable composition of
   everything it has seen. Impeccable names the outputs directly: "Inter for
   everything. Purple-to-blue gradients. Cards nested in cards, gray text on
   colored backgrounds, a rounded-square icon tile above every heading." The
   failure is not ugliness — it is **the absence of a decision**. (Practitioner
   tier, but the mechanism is a straightforward consequence of next-token
   prediction.)
2. **Production got cheaper than evaluation.** NN/g's *Custodial Era* (Aug 2026):
   "production has become cheaper than UX evaluation. It can now take less time
   to create an experience than to decide whether that experience is useful."
   Result: UX debt accumulated faster than it can be repaid, and the "custodial
   pattern" (idea → rapid build → skipped evaluation → user problems → cleanup).
3. **Acceptance is based on finish, not fitness.** The most repeated sentence in
   the practitioner literature, and the one worth keeping: *"The problem begins
   when designers accept an output because it looks finished rather than because
   it works."*

NN/g's 2026 verdict is blunt: *"Lazy AI features and AI slop are now ubiquitous,
and the shine is fading fast."* Users burned by one bad AI feature are slower to
adopt the next — trust debt compounds. The asymmetry matters: **a missing feature
costs a possibility; a sloppy AI feature costs trust.**

### 1.2 The four surfaces where slop shows up

**Visual (composition tells)**
- Every section is the same shape: eyebrow label, heading, two-line subhead, three equal cards, CTA. No hierarchy, no focal point.
- Uniform spacing (`gap="4"` everywhere), everything centered, no asymmetry.
- One radius, one shadow, one gradient, applied uniformly — decoration standing in for structure.
- Icon tile above every heading; card inside a card inside a card.
- A single neutral palette with one saturated accent used at random, ignoring semantic meaning.
- Stock/AI imagery with no subject relationship to the actual product.

**Interaction (behaviour tells)**
- Spinners where skeletons belong; a static screen during multi-minute work.
- Toasts as the only error channel; nothing persistent, nothing recoverable.
- Destructive actions with no undo, no confirmation, or a confirmation that is the only safety net.
- Agent output that cannot be interrupted, redirected, or scoped.
- Silent state change: something updates and nothing announces it.
- Features that exist because they could be built (NN/g: "powered by AI is not a value proposition").

**Copy (language tells)**
- Benefit hidden behind a feature: *"1M token context window"* sold before *"you can paste the whole repo."*
- Confident assertions with no source, no scope, no confidence.
- Openers that restate the user's request instead of answering it; "Certainly! Here's..."
- Walls of text where the product's own writing principles were violated — NN/g found product-embedded gen-AI repeatably violating the same web-writing rules (jargon, walls of text).

**Agent-era (the new, higher-stakes set)**
- **The endless helpful loop:** task completes, four related tasks are immediately proposed with "Yes" as the easiest click. Users ship four unreviewed outputs.
- **Illusion of determinism:** probabilistic output presented as settled fact.
- **Silent rewriting:** the agent changes intent while the user believes it fixed grammar.
- **Auto-enrolled "smart mode":** behaviour changes before consent.
- **Scope creep:** booking a flight also cancels the old reservation, because it seemed related.
- **Prominence without purpose:** AI occupies the place of honour above the user's actual job.

Each of those last five has a measured cousin — that's what §2 is for.

---

## 2. What the research actually says (and where it contradicts intuition)

Read this table before designing any agent surface. Several rows contradict what
most AI product teams ship.

| # | Finding | Source (tier) | Design consequence |
|---|---|---|---|
| 1 | Autonomy and human control are **two orthogonal axes**, not a slider between two ends. You can have high automation *and* high human control. | Shneiderman, IJHCI 2020 (A) | Stop framing it as "how much autonomy?" Frame it as "what does the human retain *while* the agent runs?" |
| 2 | The useful question is not whether to automate but **when to take initiative**, weighed by expected utility: confidence, cost of a wrong guess, cost of interruption, cost of asking. | Horvitz, CHI'99 (A) | Proactive behaviour needs an explicit cost model. Default to responding, not initiating. |
| 3 | **Adding explanations does *not* reduce overreliance**, and may increase it. | Buçinca et al., CSCW'21, N=199 (A) | "Show your reasoning" is not a safety mechanism. It can be reassurance theatre. |
| 4 | **Cognitive forcing functions do** reduce overreliance — but users give the *least favourable subjective ratings* to the designs that work best, and the benefit accrues more to people high in Need for Cognition (an intervention-generated inequality). | Buçinca et al. (A) | Deliberate friction works and is unpopular. Spend it only on irreversible/high-cost actions, and watch who it disadvantages. |
| 5 | **Predictable errors beat accurate ones.** Users adapt to systematic, compensable error; random error destroys the mental model. | Daronnat 2020, synthesised in Zhu et al. (A−) | Consistency of behaviour is a design requirement, not a nice-to-have. |
| 6 | Not all errors are equal: **errors of inaction harm trust less than errors of commission**; some error types even increase likability. | Aneja 2020; Daronnat 2020 (A−) | Prioritise eliminating the irreversible wrong action over eliminating the visible miss. |
| 7 | Repair works best when **cognitive** (what went wrong) and **affective** (acknowledgement) are combined; AI apologies can outperform human ones when failure is attributed to technical causes, and reverse when framed as internal fault. | Kox 2021; Liu & Cao 2025 (A−) | Error copy is a two-part component. Attribution framing changes whether an apology helps. |
| 8 | **Shared repair beats agent-only or user-only repair**; users most prefer splitting the correction effort. | Foosherian 2022 (A−) | Design the correction path so the user can *steer*, not just retry. |
| 9 | **Non-urgent proactive interruption is poorly tolerated**; urgency moderates acceptance. | Edwards 2021 (A−) | Notification triage by urgency is a correctness requirement. |
| 10 | Higher autonomy in **morally significant** decisions *decreases* trust, perceived control, and agreement. | Verhagen 2025 (A−) | Autonomy must be domain- and stake-scoped, never global. |
| 11 | Over-time principles are the **most consistently violated** by shipped agents: dependency prevention (P10) averages −1.22 on a −2…+2 scale; memory of goals/values (P9) −0.50; relational framing (P3) −0.67. | Zhu et al. 2026, heuristic evaluation of 9 agents (A−) | The frontier of failure is *longitudinal*, not single-turn. Session-scoped design is table stakes. |
| 12 | In that same evaluation, general productivity agents scored highest (ChatGPT +1.14, Claude Chat +0.64, Claude Code +0.43); emotionally-sensitive/high-stakes agents scored negative (Character.ai −0.36, Consensus −0.31, Pine AI −0.25). | Zhu et al. (A−) | Engagement-maximising cues (anthropomorphism, companion framing) amplify vulnerability unless paired with boundary-setting. |
| 13 | **Anthropomorphism is not universally good.** Productivity users often find human-likeness unnecessary; realism is wanted in training/social-skill contexts. | Jung & Bozzon 2023; Grover 2020 (A−) | A persona is a per-task decision with a test, not a default. |
| 14 | Working memory holds **~3–5 chunks**; extraneous load is the only load UI controls. **0.1 s / 1 s / 10 s** are the perception thresholds; sub-400 ms keeps the loop alive (Doherty), RAIL 100 ms / INP ≤ 200 ms. | Cowan; Nielsen; Doherty & Thadani 1982 (A/B) | Already encoded in this repo's `ui-ux-expert.md` — do not re-derive, reuse. |
| 15 | The 18 HAX guidelines are organised by **when they apply** — initially, during interaction, when wrong, over time — not by feature. | Amershi et al., CHI'19 (A) | Guidelines are lifecycle instruments. An agent surface must answer all four phases. |

### 2.1 The one-sentence synthesis

> Slop is a design that was **generated** rather than **decided**; and the
> evidence says the cure is not more explanation or more polish, but
> **committed choices, predictable behaviour, and deliberate friction at the
> points where being wrong is expensive.**

---

## 3. The agent lifecycle — where the design actually lives

Both the primary industry work and the practitioner frameworks converge on the
same three-phase contract. Amershi's four phases and Zhu's four stages are the
same shape; the agent-specific additions are the *surfaces*.

**Before the agent acts — align**
- *Intent-first surface*: the primary screen asks what the user wants, not which feature to click.
- *Intent preview / plan summary*: plain-language steps, scope, risks; Proceed / Edit / Handle it myself. This is the informed-consent moment and the single highest-leverage screen in an agent product.
- *Clarifying questions*: only the ones that change the plan. Converge, don't interrogate.
- *Autonomy scope*: per-domain, per-task-type; start low, earn trust. (Warranted by finding #10.)

**While it works — show the work**
- *Progress ledger*: per-step states (pending/active/done/failed) with artefact links. Semantic **live status**, not "Processing…". Silence reads as failure even when the agent is healthy.
- *Explainable rationale*: grounded in named inputs, preferences, or citations — `"Because you said X, I did Y"`. Not a stack trace, not a reasoning dump. (But see finding #3: rationale is for *comprehension*, never as the primary overreliance control.)
- *Sandbox / preview*: outcome visible before it becomes real. Promotion is a separate, explicit step.
- *Streaming and interruptibility*: partial output as it arrives; a cancel affordance always.

**After it acts — make recovery explicit**
- *Action audit + undo*: chronological, attributed, with the *time window* stated honestly ("undo available for 15 minutes").
- *Escalation pathway*: pause and bring a human in with context — transcript, collected fields, visible handoff.
- *Return moment*: a re-entry briefing for long-horizon work — what happened, what needs you, what failed — with deep links, not a wall of narrative.
- *Memory with provenance*: plain-language entries, each with source, date, and scope, each individually correctable/forgettable. "Full reset is the only way to delete one memory" is the anti-pattern.

**Design rule that falls out of the evidence:** the lifecycle is not a wizard.
The *risk matrix* decides which surfaces exist:

| Dimension | Low | High |
|---|---|---|
| Ambiguity | clarifying questions optional | clarify → intent preview |
| Duration | ledger optional | preview + ledger required |
| Reversibility | light audit | undo + checkpoints + sandbox |
| Stakes (money/safety/legal) | notify | escalate to human |

---

## 4. Craft: how distinctive work actually gets made

The anti-slop literature is unanimous on *one* thing, and it is not a style:

**A design must be committed to one idea derived from the product's job.**

- Pick one direction and execute it precisely. "Refined minimalism and bold maximalism both work — what fails is indecision."
- Build from the job: a page that books, books. A page that reconciles, reconciles. The action sits where the category puts it, and the page ends on it.
- Prefer one concrete artefact over abstraction: Impeccable's case study is a page *built around one picture* — the house at night from the water — with headline, palette and layout all derived from it.
- Type, spacing, radius, shadow and motion each get a **scale**, not a menu. One radius value. One shadow. One accent with semantic assignment.
- Motion budget: one entrance per page, staggered children, 150–300 ms state changes, `transform`/`opacity` only, respect `prefers-reduced-motion`. "No spinning, pulsing, or rainbow effects."
- Copy is design: lead with benefit, one claim per sentence, and every sentence bound to the datum it describes.

This repo's `frontend-design` skill already encodes most of this. The gap is
**enforcement** (§6.2), not knowledge.

---

## 5. A slop linter: making the qualitative mechanical

The strongest idea in the 2026 skill ecosystem is that **taste can be gated
deterministically**. Two independent projects converged on it:

- **Impeccable** ships 62 deterministic rules, no LLM, no API key: exit code 0/1/2, `--json`, `--sarif` for GitHub code scanning, `--github` annotations, per-file inline waivers with a stale-waiver audit (`--report-unused-ignores`), and a **pre-completion hook** so the scan runs on every UI file the agent edits rather than when someone remembers. Its tiering: findings ranked **P0 blocking → P3 polish**.
- **Hallmark** ships `sloplint` in three tiers: **Floor** (never ships: contrast, focus, reduced motion, invented facts, broken phone layout), **Reflex** (default model habits — overridable *on the record*), **Finish** (craft detail, never blocks a ship). It renders in a real browser at **eight widths** and then has a **fresh-context reviewer** take the last word. On redesign it records every link/field/handler/heading first and **fails if one went missing** (`--kept`) — a structural regression gate.

That last mechanism is worth stealing regardless of design taste: *a redesign
that silently drops a control is the most expensive slop failure there is.*

### 5.1 Candidate rule set for Fredo (proposal, not implemented)

**Correction (verified 2026-12-02): part of this already exists.** Spec #3033 built a
deterministic colour gate at `apps/ui/src/app/theme/contrast/` —
`rawColorScan.ts` (hex / `rgba()` / `hsl()` / `var(--x)NN` detection, comment-stripped,
allowlist- and baseline-blind), `rawColorEvaluate.ts` (single source of violation via
`RAW_COLOR_ALLOWLIST` + `RAW_COLOR_BASELINE` diff), `matrix.ts` (531 lines of contrast
matrix), `wcag.ts`, and `evaluate.ts`, wired as `pnpm --filter @fredo/ui contrast:gate`.
So rules 1, 4 and 5 below are **already enforced**; the proposal is to *extend the same
producer→evaluate→baseline architecture* to composition, not to build a second gate.

**Tier 1 — Floor (block merge)**
1. ✅ *exists* — Contrast ≥ 4.5:1 body / 3:1 large & UI, in **both** light and dark presets.
2. Visible focus ring on every interactive element; focus order matches visual order.
3. `prefers-reduced-motion` honoured wherever `animation`/`transition` is set.
4. ✅ *exists* — No hardcoded hex/rgba in component source (tokens or `tint()` only).
5. ✅ *exists* — No `var(--x)NN` alpha-append (invalid CSS; #2770 field bug).
6. Every destructive control has undo **or** confirmation, and the *time window* is stated if undo expires.
7. No interactive target < 24×24 CSS px.
8. `axe`-class violations = 0 on the shipped surface.

**Tier 2 — Reflex (warn, waivable on the record)**
9. Distinct radii ≤ 3, distinct shadows ≤ 3, gradients ≤ 1 per surface.
10. Distinct spacing values ≤ 6 (detects `gap="4"` everywhere).
11. Heading scale monotonic; ≤ 2 heading sizes per view; no skipped levels.
12. One accent hue; every semantic colour from `status.*`.
13. No spinner where a skeleton exists.
14. Centered-layout ratio and equal-card-grid ratio above threshold without a focal element.
15. No eyebrow-above-every-heading repetition across a view.
16. Body line length 45–75ch; measure capped.

**Tier 3 — Finish (report only)**
17. Optical alignment of icon+label pairs; icon stroke weight matches text weight.
18. Motion durations within budget; simultaneous animations ≤ 2.
19. Copy: no feature-before-benefit openers; one claim per sentence; no "Certainly/Great question".
20. Empty state carries an action, not just an illustration.

**Agent-surface rules (Fredo-specific, Tier 1)**
21. Any irreversible agent action has a preview **and** an attributed undo.
22. Live agent work updates within 1 s or the surface must say why it is idle.
23. Every agent-initiated change is announced with *what changed* and *by what authority*.
24. No auto-proposal of a follow-up task on completion (the endless-helpful-loop detector).
25. Uncertainty is expressed in words, not a bare percentage, wherever a claim is probabilistic.

Rules 24–25 are directly traceable to the catalogue in §1.2; the rest to
findings #3–#11.

---

## 6. The agent-skill ecosystem (as of 2026-12-01)

### 6.1 What is actually most used

GitHub star leaderboard, auto-refreshed hourly, top 25 (abridged; design- and
engineering-relevant entries):

| # | Repo | Stars | What it is |
|---|---|---|---|
| 1 | morluto/rea | 486k | Reverse-engineering agent workflows |
| 2 | affaan-m/ECC | 314k | Agent harness optimisation: skills, instincts, memory |
| 3 | multica-ai/andrej-karpathy-skills | 238k | A single CLAUDE.md of LLM coding pitfalls |
| 4 | **anthropics/skills** | 203k | **Official skills; document skills (docx/pdf/pptx/xlsx)** |
| 5 | DietrichGebert/ponytail | 203k | "Laziest senior dev" — minimal-code bias |
| 6 | **nextlevelbuilder/ui-ux-pro-max-skill** | 157k | Design intelligence for UI/UX |
| 8 | garrytan/gstack | 143k | Review, QA, destructive-command guard, evidence-carrying PRs |
| 9 | **Leonxlnx/taste-skill** | 124k | Art direction + reference images + browser check |
| 10 | addyosmani/agent-skills | 122k | Production engineering skills |
| 11 | thedotmack/claude-mem | 121k | Persistent cross-session memory |
| 12 | **pbakaus/impeccable** | 120k | Design vocabulary + 62-rule slop detector |
| 19 | ComposioHQ/awesome-claude-skills | 81k | Curated index |
| 22 | blader/humanizer | 76k | Removes AI-writing tells |
| 24 | **Nutlope/hallmark** | 64k | Anti-slop design skill + `sloplint` |

**Caveats — state these whenever citing this data:**
- Stars ≠ installs ≠ usage. This is a community aggregation of the GitHub Search
  API, not telemetry.
- Several counts are implausibly high for skill repos and the list includes
  projects that are primarily *apps* with a skill attached. Treat the ranking as
  a **category signal**, not a usage census.
- Recency bias: the "trending" section is dominated by repos from the last 30 days.
- Anthropic's own `anthropics/skills` (document skills: `docx`, `pdf`, `pptx`,
  `xlsx`) is the only officially maintained entry and is reliably the most
  *installed* in practice, even where it is not the most starred.

**The category distribution is the real finding.** Six of the top ten
design/engineering skills are about one of: *taste/anti-slop*, *engineering
discipline*, *context and memory*, or *code comprehension*. Nobody's most-used
skill is "generate a landing page." The demand is for **judgment and guardrails**,
not generation.

### 6.2 What the good ones structurally do — six mechanisms

This is the transferable part. Independently, Impeccable, Hallmark, taste-skill
and `anthropics/skills` converged on the same architecture:

1. **A context file written once, read every time.** `PRODUCT.md` (who it's for,
   what it must do, constraints) and `DESIGN.md` (the existing visual system).
   Written by an `init` pass that asks *only what it cannot infer*. This is the
   single highest-leverage mechanism — it converts "generation without a brief"
   into "generation against a brief."
2. **A deterministic detector, not a request.** Rules in code, exit codes,
   machine-readable output, CI integration. No LLM in the loop for the gate.
3. **Tiered gates.** Floor (never ship) / Reflex (overridable on the record) /
   Finish (advisory). Tiering is what makes it adoptable — a gate that blocks on
   taste gets disabled.
4. **Rendered-page checks, not source greps.** Multiple widths, real browser,
   computed styles, contrast against a background image.
5. **A fresh-context reviewer.** A subagent that never saw the generation
   reasoning reviews the result. This directly counteracts the "accept because it
   looks finished" failure.
6. **Named verbs, narrow targets.** `critique pricing cards`, `bolder hero`,
   `quieter settings`, `distill`. A shared vocabulary beats "make it pop", and
   single-section targets beat whole-page reviews.

Two additional ideas worth carrying over:
- **Structural regression gate on redesign** — record every link, field, handler
  and heading before; fail if one disappears.
- **Stale-waiver audit** — an inline ignore that no longer suppresses anything
  fails CI, so suppressions cannot silently rot.

### 6.3 What this implies for Fredo's skill authoring

`docs/agentic-pipeline/agent-skill-guide.md` already prescribes the
description-as-router pattern. The ecosystems above add three things the guide
does not currently require:

- a **context artefact** a skill reads before acting;
- a **deterministic script** the skill runs, with a real exit code;
- **tiers**, so the skill's hard floor never blocks on taste.

A design skill that is pure prose depends on model compliance every single run.
A design skill with a detector holds the floor even when the model drifts.

---

## 7. Where Fredo stands

> Pipeline-level changes (what to alter in the *agentic pipeline* rather than the
> product) are recorded separately in `49-pipeline-ui-ux-changes.md`, including which
> parts of this section the pipeline already enforces mechanically.

### 7.1 Already good (do not re-litigate)

| Asset | What it already covers |
|---|---|
| `docs/ENGINEERING_RULES.md` | Token-first colour law; `tint()` / `color-mix`; no hex; no invalid alpha-append; Chakra v3 naming; NativeSelect pitfall; ordered async persistence; row-store merge semantics |
| `.opencode/skills/frontend-design/SKILL.md` | Committed aesthetic direction; seven directions with token mappings; explicit "what to AVOID" list; motion budget; the perception/Doherty section |
| `docs/agentic-pipeline/playbooks/ui-ux-expert.md` | Cognitive Load Theory with three load types; Doherty; 0.1/1/10 s ladder; loading-by-duration; change blindness; preattentive encoding; notification triage — **all sourced and already operationalised** |
| `docs/adr/0004` | Risk-classified auto-apply with attributed journal + undo — i.e. the agent-lifecycle "after" phase already has a home |
| `docs/adr/0003`, `0006`, `0001` | Launcher-only conversation surface; one declaration, derived surfaces; place tree — the "before" phase is already architected |
| `apps/ui/src/app/theme/contrast/` | **The only real deterministic design gate in the repo** (Spec #3033): raw-colour scanner + allowlist + baseline + 531-line contrast matrix, wired as `contrast:gate`. This is the architectural precedent to extend. |
| `docs/UX_FLUENCY_RESEARCH.md` | Superseded, but its 12-principle table (mixed-initiative, HAI scope disclosure, recognition-over-recall) is still a valid citation set |

Fredo is, on paper, **ahead of most of the ecosystem** on agent-lifecycle
architecture, and it already has one real mechanical design gate. The gap is not
design knowledge. It is **breadth of enforcement** (composition, motion, a11y
beyond contrast) and **measurement**.

### 7.2 Gaps, ranked

| # | Gap | Evidence basis | Cost to close |
|---|---|---|---|
| 1 | **The gate covers colour only.** `contrast:gate` is real and good, but composition, motion, a11y-beyond-contrast and agent-surface rules are prose-only — compliance depends on the model. Root `pnpm lint` is still a stub (`echo "lint: no linters configured yet"`), so the slot exists. | Impeccable/Hallmark prove the rest is mechanisable; #3033 proves this repo can do it | Medium — extend the #3033 pattern with composition rules; wire via the empty `lint` script |
| 2 | **No durable design brief per application.** Aesthetic direction lives in capsules, so it is re-decided (and drifts) per spec. | Mechanism #1 in §6.2; NN/g's `DESIGN.md`/`UX.md` guidance | Low — one `design.md` per application, written once from the app's job |
| 3 | **Seven-direction menu invites tone-shopping.** A menu of extremes is still a menu; the strongest examples derive direction from one concrete artefact. | §4 | Low — change the skill from "pick a direction" to "derive one from the job, then name it" |
| 4 | **No reusable agent-lifecycle component set.** Intent preview, progress ledger, audit row, undo bar exist ad hoc (Mission Monitor, ADR-0004 journal) rather than as shared primitives. | §3 | Medium — `apps/ui/src/shared/agent-ui/`, token-styled |
| 5 | **No UX instrumentation.** No task-success, override rate, time-to-first-useful-output, escalation rate, or undo rate is captured. | Smashing's metrics table; NN/g "make evaluation keep up with production" | Medium — rows already exist; needs a projection |
| 6 | **Cognitive forcing is unallocated.** Nothing decides *where* deliberate friction belongs. | Buçinca: forcing works, is unpopular, and is unequal | Low — a stated policy: irreversible + high-cost actions only |
| 7 | **No stale-waiver / structural-regression discipline on UI redesigns.** Both are cheap and both prevent the most expensive class of regression. | §6.2 | Low |

### 7.3 Candidate sequence (if this becomes work)

1. **~~A design brief per application~~ — WITHDRAWN (2026-12-02, under challenge).** See
   "Why this was withdrawn" below the DESIGN.md note. The per-application intent gap is
   real but narrow, and the repo already has a better-enforced home for it than a new file.
2. **Extend the #3033 gate with composition rules** — Tier 1 + Tier 2 only, reusing `rawColorScan`'s producer→evaluate→baseline shape, with an inline-waiver mechanism and a stale-waiver audit from day one. Wire as advisory, then flip to blocking behind `pnpm lint`.
3. **Shared agent-lifecycle primitives** — preview, ledger, audit row, undo bar; each token-styled, each with its states specified.
4. **UX rows** — override rate and undo rate first; they are the two signals that predict trust damage.
5. **Skill upgrade** — fold mechanisms 1/2/3 from §6.2 into `frontend-design`, replacing the direction menu with derivation.

#### Note on DESIGN.md — verified 2026-12-02

`DESIGN.md` **is a real, specified format with tooling** — but it is *not yet a
ratified standard*, and the name is overloaded.

- **What exists:** `google-labs-code/design.md`, an open-source format spec plus a
  published CLI (`@google/design.md`: `lint`, `diff`, `export`, `spec`). It has a
  token schema (colors / typography / rounded / spacing / motion / components),
  a mandated section order of 10 sections, defined consumer behaviour for unknown
  content, and 11 lint rules (broken token references, contrast, orphaned tokens,
  section order, typo'd keys). It exports to Tailwind v3/v4 and to **DTCG**
  (W3C Design Tokens Format Module).
- **What it is not:** the project states its status is **`version: alpha`** —
  "Expect changes to the format as it matures." It comes from Google Labs, not a
  standards body, and it is *inspired by* DTCG rather than being DTCG. Community
  discussion already notes that "open standard" is doing more work than the
  version number supports.
- **The name collision is real.** At least three different artefacts use it:
  Google's token+prose schema; Impeccable's `DESIGN.md` (a capture of an existing
  visual system, written by `/impeccable document` — a different artefact,
  conformance unverified); and community catalogues (`designmd.app`,
  `getdesign.md`) hosting hundreds of files of varying rigour. **Do not assume
  interoperability between them.**
- **Windows caveat that matters here:** the CLI's bin is literally `design.md`,
  which collides with the Markdown file association on Windows and can produce no
  output. The documented workaround is the dot-free `designmd` alias.

**The Fredo-specific objection — this is the important part.** Google's format is
designed to *own the token values*: `primary: "#1A1C1E"`, `rounded: {sm: 4px}`.
Fredo's colour truth is `apps/ui/src/app/theme/system.ts` → CSS vars → the
**user's runtime theme** (light/dark + accent, which the user can change). A
DESIGN.md with a hardcoded token table is precisely the hardcoding
`ENGINEERING_RULES.md` forbids, and it would either duplicate or contradict
`system.ts` within one release cycle.

So adoption is only sound in one of two shapes:
1. **Prose-only** — Overview, Do's and Don'ts, Voice and Content Strategy, motion
   rationale. The *why*, with no token block. Keeps a single source of truth.
2. **Generated, one-way** — emit the token block from `system.ts` in CI and fail
   if the committed file drifts. Then DESIGN.md is a *view*, never an input.

Shape 2 preserves the format's real benefit (an agent-readable, lintable design
contract) without creating a fourth source of truth. Shape 1 is the cheap start.
Do **not** hand-maintain a token block.

#### Why the per-application design-file recommendation was withdrawn

Challenged on 2026-12-02 ("not sure why I would want a repo design.md"), and the
challenge holds. Three reasons:

1. **The gap is narrower than the fix.** What a design file would add is *per-application
   aesthetic intent*. Design **tokens** are already in `apps/ui/src/app/theme/system.ts`
   (typed, one source). Product-wide design rules are already in
   `ENGINEERING_RULES.md` (injected into every session) and the `frontend-design` skill.
   The only uncovered slice is "what should this one app feel like" — a sentence, not a
   document.
2. **A better home already exists, and it is build-enforced.**
   `FredoApplicationClass.description` (`apps/ui/src/shared/classes/FredoApplicationClass.ts:78`)
   is an **abstract** member: an app that omits it fails `tsc`, by design (Spec #3244 —
   "the build IS the enforcement"). That is precisely the property a `design.md` lacks —
   a file in a folder is only read if a skill or playbook remembers to tell the agent to
   read it, which is the same per-run luck the file was supposed to remove. Adding a doc
   would create a fifth design context with no enforcement and no clear authority.
   *(Caveat: `description` is product-facing — the companion resolves it as `AppDescription`
   and may speak it — so an aesthetic brief must not be stuffed into it. If a typed field
   is ever wanted, it needs its own member with its own consumer, not a repurposed one.)*
3. **The failure is asserted, not observed.** No evidence was gathered that Fredo's
   applications have actually drifted apart, and the per-spec capsule `patterns` already
   carry a direction at generation time. Recommending a durable artefact for an unmeasured
   problem is the same "production cheaper than evaluation" trap this document criticises.

**Verdict:** do not add a design file. If drift is ever *observed* — two apps in the same
shell reading as different products — the fix is a **typed, build-enforced member on the
application declaration** (following ADR-0006, "one declaration, derived surfaces"), not a
document. Until then, the effort belongs in the composition gate (#3), which catches actual
slop deterministically and needs no new source of truth.

#### Impact-rate rubric (added 2026-12-02)

"Impact rate" here is a **1–5 predicted score**, not a measured percentage. A percentage
would require a slop baseline, a treatment group, and a measurement instrument — **none of
which exist**. Every score below is a mechanism-based estimate.

The score answers one question: *if this lands, how much of the slop surface does it remove,
and how reliably?* It blends two factors that are deliberately kept visible rather than
averaged into one opaque number — **coverage** (how much of the UI-generation surface it
touches) and **enforcement** (deterministic gate vs. prose the model may ignore).

| Score | Anchor |
|---|---|
| **5** | Deterministic; removes a high-frequency tell at creation time, across all UI work |
| **4** | Deterministic; removes an expensive class of failure, but only on a subset of changes |
| **3** | Probabilistic (prose/policy); touches all UI work, but compliance is per-run |
| **2** | Narrow surface, or indirect (protects another control rather than reducing slop itself) |
| **1** | Comprehension/clarity only; no behaviour change |

| Suggestion | Score | Basis |
|---|---|---|
| Composition gate (extend #3033) | **5** | Deterministic + covers the highest-frequency visual tells + runs on every UI file |
| Structural-retention gate | **4** | Deterministic, catches the most expensive failure (silently dropped control), redesigns only |
| Accessibility floor | **4** | Deterministic, real harm, but a11y ≠ visual slop — narrower claim |
| Derivation over direction menu | **3** | Attacks the root cause (no brief) but prose-only; no enforcement |
| Copy contract for agent claims | **3** | Catches confident-wrong copy; semantic, so not fully mechanisable |
| UX instrumentation | **3** | Doesn't reduce slop itself; makes every other estimate replaceable with measurement |
| Shared lifecycle primitives | **3** | High consistency value across ~14 apps; standardises rather than prevents |
| Cognitive-forcing policy | **2** | Narrow (irreversible actions only), prose, unpopular by the evidence |
| Stale-waiver audit | **2** | Indirect: its value is holding the composition gate at 5 |

**Caveat to keep attached to this table:** 0 of 9 scores are validated. The instrumentation
row is the precondition for converting any of them into a measured rate — until then, treat
the ordering as an argument, not a result.

---

## 8. Sources

**Peer-reviewed / primary**
- Horvitz, E. *Principles of Mixed-Initiative User Interfaces.* CHI '99. https://erichorvitz.com/chi99horvitz.pdf
- Amershi, S. et al. *Guidelines for Human-AI Interaction.* CHI '19. https://www.microsoft.com/en-us/research/uploads/prod/2019/01/Guidelines-for-Human-AI-Interaction-camera-ready.pdf · toolkit: https://www.microsoft.com/en-us/haxtoolkit/ai-guidelines/
- Buçinca, Z., Malaya, M. B., Gajos, K. Z. *To Trust or to Think: Cognitive Forcing Functions Can Reduce Overreliance on AI.* CSCW '21. https://arxiv.org/abs/2102.09692 · https://doi.org/10.1145/3449287
- Shneiderman, B. *Human-Centered Artificial Intelligence: Reliable, Safe & Trustworthy.* IJHCI 2020. https://doi.org/10.1080/10447318.2020.1741118
- Zhu, H., Wang, C., Xiao, Q., Shen, H. *Design Principles for Human-Agent Interaction.* arXiv:2606.20630 (2026) — position paper, 106-paper synthesis, 14 principles. https://arxiv.org/abs/2606.20630
- Doherty, W. J., Thadani, A. J. (1982) — via this repo's `ui-ux-expert.md`.
- Nielsen, J. *Response Time Limits* — 0.1/1/10 s ladder. https://www.nngroup.com/articles/response-time-limits/
- Google PAIR. *People + AI Guidebook* — Feedback + Control; Errors + Graceful Failure. https://pair.withgoogle.com/guidebook/

**Primary industry research**
- Kaley, A., Budiu, R. *The Custodial Era of UX: Cleaning Up After AI.* NN/g, 2026-08-28. https://www.nngroup.com/articles/ai-ux-debt/
- Moran, K. *AI Features Must Solve Real User Problems.* NN/g, 2024-11-08. https://www.nngroup.com/articles/ai-user-value/
- NN/g. *State of UX 2026: Design Deeper to Differentiate.* https://www.nngroup.com/articles/state-of-ux-2026
- Apple. *Human Interface Guidelines — Generative AI.* https://developer.apple.com/design/human-interface-guidelines/generative-ai

**Practitioner / framework (tier C — vocabulary, not evidence)**
- Yocco, V. *Designing For Agentic AI: Practical UX Patterns For Control, Consent, And Accountability.* Smashing Magazine, 2026-02-11. https://www.smashingmagazine.com/2026/02/designing-agentic-ai-practical-ux-patterns/
- *Agentic UX* — 12 patterns across before/while/after. https://agentic-ux.com/framework
- *The obnoxious AI antipatterns catalogue.* productinterview.com, 2026-06.
- pbakaus/impeccable. https://github.com/pbakaus/impeccable
- Nutlope/hallmark. https://github.com/Nutlope/hallmark
- anthropics/skills. https://github.com/anthropics/skills
- claude-skills-leaderboard (community, stars as of 2026-12-01). https://github.com/clements23/claude-skills-leaderboard

**Discursive (tier D — hypotheses only)**
- The 2025–26 "AI slop" blog wave (smoothui, ralabs, memorisely, tremoloo, and
  Medium pieces). None are cited for a factual claim above; they are the origin
  of the *tells* in §1.2.

---

## 9. Open questions this research did not answer

1. **Does a slop linter actually change outcomes, or just move the mess?** No
   public study. Impeccable and Hallmark report adoption, not measured
   improvement. A before/after on a real surface would be the first evidence.
2. **How much friction is too much?** Buçinca shows forcing works and is
   disliked; nobody has measured where the net trust curve turns.
3. **Is per-application design direction the right granularity for a
   multi-application desktop shell?** Seven directions inside one product could
   read as incoherence rather than intention. This is a Fredo-specific question
   with no external answer.
4. **Accessibility under forcing functions.** Buçinca's Need-for-Cognition
   result implies deliberate friction disadvantages some users. No guidance
   exists for setting the threshold.
