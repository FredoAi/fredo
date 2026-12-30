# Product Owner Backlog Template

> The card is a promise for a conversation (the 3 C's) — just enough to identify and remind. The richness lives in the context links and the acceptance criteria. The **why** is forced before the **how**; implementation is banned from the problem statement.

---

## Title

`As a <specific role/persona>, I can <outcome>, so that <value>`

- One line, Connextra format, **specific role** — never a lazy "As a user".
- If no real end-user role fits (backend, compliance, tooling), mark the item type honestly instead of faking a story.
- The "so that" is the value carrier — if it can't be written, the item isn't ready.

---

## Problem / Why now  [REQUIRED — the value carrier]

- **Who** is affected, **what** the problem is, **why** it matters *now*.
- **No solutions here.** NN/g rule: a problem statement must not contain a solution. If you're describing any part of the UI, you're missing the point.
- Quantify the impact when possible (metric, behavior change, effort saved).
- If this section can't be written, don't create the issue — investigate first.

---

## Intended users

- Who benefits? Personas or roles. "Unknown — to be refined" is acceptable; "As a user" is not.
- If you don't know who the users are and why they'd use it, don't write the story yet.

---

## Proposed behavior / Scope  [REQUIRED — "how" second]

- What we will build, in user terms, with the user journey.
- Free of implementation detail (no frameworks, no components, no endpoints).
- **Constraint of the slice:** state what's deliberately included (e.g., happy path only, one data source, one platform) so the split is intentional and reviewable.

---

## Success metrics  [REQUIRED]

- The business outcomes that prove this was worth building (usage, retention, effort saved).
- Distinct from acceptance criteria: metrics = did it matter? AC = does it work?
- If unmeasurable, say so explicitly.

---

## Acceptance criteria  [REQUIRED — 3–5 "conditions of satisfaction"]

- [ ] 1. <observable, independently verifiable behavior>
- [ ] 2. <...>
- [ ] 3. <at least one edge / negative case where relevant>

Rules (Cohn/Pichler):
- **The bullet ORDINAL is the criterion id** — the pipeline derives the declared id set from the numbers, so every bullet carries `N.`; a label in the bullet text is not an id (G-580). **The ordinal is written BARE** — emphasis, backticks or bold around the number make the bullet declare nothing, and the refusal surfaces only at the audit gate (G-619).
- **3–5 bullets by default** — observable outcomes, not implementation internals.
- You would **reject the story** if any one of these is missing.
- Each must be verifiable and demo-able.

**Complex scenarios (only where needed):** for the 1–2 genuinely multi-condition cases (business rules, edge interactions), use Given-When-Then:
```
Scenario: <one behavior, one line>
  Given <system state, past/passive>
  When  <a single action>
  Then  <observable outcome>
```
- One `When` per scenario. Observables in `Then` — never database internals.
- Declarative, not imperative: "When the user logs in" not "When I click the login button".
- If the team won't automate it, plain bullets are enough — Gherkin without automation is ceremony.

---

## Out of scope / constraints

- **Non-goals:** what this ticket explicitly is *not* doing.
- Dependencies: what it blocks / is blocked by.
- NFRs that apply (performance, security, accessibility) — NFRs don't fit story syntax, keep them as a checklist.

---

## Priority & value

- **Record the Priority on its own line** — the machine reads the text after the marker, so nothing
  else may share that line:
- **Priority:** P<n>
- `P<n>` is one of `P0`–`P3` (`P0` highest … `P3` lowest). No more granular — diminishing returns.
- Put the **rationale on the FOLLOWING line**, never on the Priority line itself — a trailing note
  (`- **Priority:** P2 — urgent`) makes the line unreadable as a value, so the field stays empty
  rather than being guessed at.
- **Project-field taxonomy:** the board mirrors this recorded `Priority` (`P0`–`P3`), plus a `Size`
  band (`XS` / `S` / `M` / `L` / `XL`) and an `Estimate`, both derived from the plan's story-point
  total. An absent value leaves its field **empty** — it is never invented.
- Value signal at gut-check: **Reach** (how many), **Impact** (0.25–3), **Confidence** (50–100%).
- Category: Must / Should / Could / Won't.
- Strategic goal this serves (OKR / initiative / epic link).

---

## INVEST self-check  [gate before creating the issue]

| Letter | Question | Fail → |
|--------|----------|--------|
| **I** | Independent — schedulable in any order? | split (playbook 1b) |
| **N** | Negotiable — no pre-baked solution? | remove the "how" |
| **V** | Valuable to the *customer*? | rewrite or kill |
| **E** | Roughly sizeable? | split (playbook 1b) |
| **S** | Small — fits within ~half a sprint? | split (SPIDR — playbook 1b) |
| **T** | Testable — can you imagine the test? | add ACs |

**Ready statement:** Clear + feasible + testable + fits a sprint + the team understands it.

**Split rule (I/E/S fail — do not skip):** the pipeline is **single-issue** — sub-issues are removed by design and the Architect decomposes a spec into capsules on ONE issue, so an oversized backlog can never be split downstream. Propose an **N-way SPIDR split**, get the human's approval, and create **N** backlog issues (each INVEST-clean, each with its own revision linkage). Never create one multi-feature issue. See `playbooks/product-owner.md` step 1b.

**When a `## Scope Override` is recorded, the `S` row NAMES the override** (the honest total is stated once, on the override's own line) rather than restating a story-point figure, so a later size correction touches one line and cannot leave the body asserting two totals (G-684).

---

## Scope Override

- Recorded ONLY when a coherent feature's honest plan exceeds the 15 SP A1 cap AND the work is one
  indivisible value stream (not independently shippable slices).
- `**Approver:**` names the approving human | `**Approval:**` cites the decision/dispatch | `Recorded by: Product Owner`
- `**Why one slice:**` states what the natural split axis would move vs keep, and why it does not split
- `**Decomposition:**` states ONE issue, sub-tasks `ST-1..ST-N` on one spec branch; the Triage Census is still recorded

---

## Done statement

Reference the shared **Definition of Done** (tested, reviewed, demo-able, no regressions) — do not restate org-wide quality per item.

---

## Item type  [required]

- **Native GitHub Issue Type:** one of `Feature`, `Bug`, `Task` — passed to `create-issue` as `--issue-type <Feature|Bug|Task>` (the only accepted values; the retired `backlog` and `impl-plan` values are refused naming the allowed set). The type is **native** — there is no `type:*` label.
- Intake kind (for the dialogue): `user story` — end-user value
- `business story` — process/stakeholder value
- `technical story` / `task` — must still state the product "why now", but is not forced into story syntax
- `spike` — investigation, time-boxed; activate the spike run profile at creation with `create-issue --profile spike --spike-type <ux|technical|code>`
- `bug` — see bug variant
- `NFR` — non-functional

**Classification labels (applied by `create-issue`):**

- **Area (required):** exactly one `area:<slug>` label — pass the bare slug with `--area <slug>`.
- **Feature family (optional, repeatable):** one `feature:<slug>` label per `--feature-label <slug>`.
- **Revision intent (only with a revision):** `revision:fix` / `revision:enhancement`, applied from `--revises <N> --intent fix|enhancement`; with no `--revises`, neither `revision:*` label is applied.

---

## Links & evidence

- Related issues, epic/initiative, story-map position, mockups, designs, competitive references.
- **Revises:** #N (`fix` | `enhancement`) — or `none` for a genuinely new feature. Confirmed with the human at intake (never inferred); pass `--revises`/`--intent` to `create-issue`, which applies the matching `revision:fix` / `revision:enhancement` label (and neither `revision:*` label when the linkage is `none`). The link is stored forward, so the revised issue is never reopened.
- Put the *how* in the conversation, not the card — preserves negotiability.

---

## Bug variant

Replace Problem/Scope/AC with:
- **Expected behavior** — what should happen
- **Actual behavior** — what actually happens
- **Steps to reproduce** — numbered, mandatory
- **Environment** — version, OS, browser/provider
- **Frequency** — every time / often / sometimes / only once
- **Severity** — blocker / critical / major / minor
- **Logs / screenshots**
