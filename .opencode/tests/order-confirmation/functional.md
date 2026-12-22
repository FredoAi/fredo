# order-confirmation — Functional

> **Spec #3433 (the act leg of #3291) — ST-4, the RUN's confirmation surface.** The dialog shows the
> run's ORDERED step list (index, action id, label, the declaration's risk, the arguments as applied)
> and each irreversible step's `consequence`, plus the bound target as **app id AND window/instance** —
> INSIDE the shipped `Dialog.Content` (no new portal, no new z-index, no second scroll region). A run
> the surface cannot show EXACTLY is refused, never narrowed.
>
> **Verification policy: `live`** (declared once in the plan's `## QA Expert`).
>
> **Binding names** (the Architect's `### Binding Names`, confirmation group):
> `ORDER_RUN_STEP_LIST_TESTID` (`fredo-order-confirmation-steps`) · `ORDER_RUN_STEP_TESTID`
> (`fredo-order-confirmation-step`) · `ORDER_RUN_TARGET_TESTID` (`fredo-order-confirmation-target`) ·
> the per-step `data-order-step-index` / `data-order-step-risk` hooks. Shipped names this suite reads:
> `ORDER_CONFIRMATION_TESTID` (`fredo-order-confirmation`), `ORDER_CONFIRMATION_VERB_TESTID`,
> `ORDER_CONFIRMATION_CONSEQUENCE_TESTID`, `ORDER_CONFIRMATION_CONFIRM_TESTID`,
> `ORDER_CONFIRMATION_CANCEL_TESTID`, `data-order-undoable`, and the copy formatters
> `orderRunUnrenderableReply` / `orderRunTooLongReply` / `orderRefusedUnknownReply`. The unrenderable
> formatter's LANDED signature is `orderRunUnrenderableReply(appName: string, cause:
> OrderRunUnrenderableCause)` — **the app clause is part of the sentence**
> (`I can't show you exactly <noun> would do in <App>, so I did not run it.`), and the second parameter is
> the closed `cause` union, never a free-text reason.
>
> **RETIRED hook (Convergence Ruling 2):** `data-order-step-outcome` ships NOWHERE — the dialog
> unmounts on confirm, so a per-step outcome has no paint site. No row here keys on it, by design: the
> outcome is visible in exactly two places, `OrderFlight.run.entries` (read at settle, `order-run`
> F-RUN-5) and the ticker's ONE settle sentence (`order-run` F-RUN-11). The dialog's per-step hooks are
> `data-order-step-index` and `data-order-step-risk`, both READ-ONLY.
>
> **Row ids are PROVISIONAL** (`F-CF-1`, `F-CF-1b`, `F-CF-2`..`F-CF-4`), reserved at
> `6c027efe2d6b2f0293c6aae434815a47b4d4aab4` (G-549).
>
> **The complete authored row set is FIVE rows:** `F-CF-1`, `F-CF-1b`, `F-CF-2`, `F-CF-3`, `F-CF-4`.
> The planning prose's range (`F-CF-2`..`F-CF-7`) is STALE — it was written before the rows were
> authored, and rounds 1–2 confirmed the set: FIVE rows, each mapped to a requirement in this file's
> mapping table with no gap and no lost row. A verdict that hunts for `F-CF-5`/`F-CF-6`/`F-CF-7` is
> reading the stale range, not a missing row (ruling recorded by the Architect in the round-2 Fix Plan).

---

## R-2c — the pinned direction, judged on the rendered surface

- [ ] **F-CF-1b `[pin]` `[live]` — the pinned direction `Consent Ledger` is what the RUN dialog paints (not a Chakra default).**
  The UI/UX Expert pins **`Consent Ledger`**, derived from the shipped payload group
  (`OrderConfirmation.tsx:391-479`): one bordered `bg.canvas` fact block reused row-for-row as the
  run's step list, inside the payload group's own `Dialog.Content` ancestor, same `<Portal>`, same
  `zIndex="modal"`, no new interactive node.
  **Expected (the direction's named traits, read on the RENDERED dialog in both presets):** one block
  inside the shipped `Dialog.Body` painting index, action id, label, the declaration's risk WORD, each
  argument as `name: value`, and each irreversible step's `consequence` beside the bound target's app
  id and window/instance; the group's own numbers — radius **4px**, `p="2"`, `gap="6px"`, rows split
  by a **1px** `border.subtle` top border, the 13px/600 label, 12px mono action id, 11px `fg.muted`
  risk and byte-summary words; Cancel left-most, `Run <label>` right.
  **fails if:** the dialog names the run without the action id, the risk word or the window/instance;
  the block is painted through a second portal or a new z-index; OR the block takes a **Chakra default**
  instead of the group's own numbers — a default radius (8px+), default shadow on a step row, the
  product's default sans for the action id where `fonts.mono` is pinned, or default 16px spacing where
  `gap="6px"` is pinned. That mutation is the discriminator: a generic row would pass it, this one
  reddens (G-476/G-520).
  **Edge:** a 1-step run (the block renders at `count === 1` — the UI/UX GAP-1 reading); an 8-step run
  (no scrollbar: the list is not a scroll region); light AND dark presets (a colour pinned from one
  preset reddens in the other).

## R-2c — the ordered step list and the bound target

- [ ] **F-CF-1 `[live]` — the dialog renders the run's steps IN ORDER with their own risk and the applied arguments, and names the target as app id AND window/instance.**
  Drive a 3-step run (F-RUN-5's script: `notes.create{title:"alpha"}`, `notes.purge`,
  `notes.create{title:"beta"}`) and read the dialog before confirming.
  **Expected:** `[data-testid="fredo-order-confirmation-steps"]` has **exactly 3** children
  `[data-testid="fredo-order-confirmation-step"]`, their `data-order-step-index` reading `0,1,2` in DOM
  order; each row's painted text names its action id, its label, and the argument values as applied
  (`alpha` on row 0, `beta` on row 2); each row's `data-order-step-risk` equals THAT step's declaration
  (`changing, destructive, changing`); `[data-testid="fredo-order-confirmation-target"]` contains BOTH
  the app id (`qa3433-notes`) and the window/instance the steps address.
  **FAILS IF:** rows are sorted by action id (indices read 0,1,2 but the ids are not the authored
  order); every row shows the RUN's maximum risk (the named mutation: pass `run.risk` into each row —
  rows read `destructive, destructive, destructive`); the target omits the window/instance (mutation:
  render the display name only); a row shows the arguments a DIFFERENT step received.
  **Edge:** a one-step run (exactly one row); an 8-step run (`ORDER_RUN_MAX_STEPS`); the same action
  id at two indices with different args; a step declaring no arguments (an empty args cell, never
  `undefined`).

## R-2b — the consequence sentences, painted AND in the accessible description

- [ ] **F-CF-2 `[live]` — every irreversible step's declared `consequence` is shown, and the dialog's accessible description includes every such sentence in the run.**
  Drive a run with TWO irreversible steps, each declaring **its own DIFFERENT** sentence. **The two
  declarations are named, and they are the fixture's own** (`qa3433-notes`, authored by
  `build-order-fixtures.mjs`):
  - **`notes.purge`** — `destructive`, `undoable: false`, consequence
    `Every note in this app is deleted, permanently.`
  - **`notes.archive-purge`** — `destructive`, `undoable: false`, **app-local (no `hostAction`)**, its own
    DIFFERENT consequence `Every archived note is removed for good; the archive cannot be rebuilt.`
  The distinction is what makes the row FAILABLE: with ONE sentence, "only the first was included" and
  "all of them were included" print the SAME text, so the named mutation `consequences[0]` could not
  redden. The generator's own catalog self-check pins that the two sentences are non-empty and DISTINCT
  (`.opencode/tests/installable-apps/fixtures/build-order-fixtures.mjs` → `catalogProblems()`), so a
  fixture that collapsed them would be red before this row ran.
  **Expected:** `[data-testid="fredo-order-confirmation-consequence"]` text contains BOTH declared
  sentences VERBATIM; `aria-describedby` on `fredo-order-confirmation` resolves to a node whose text
  contains BOTH (read the computed attribute AND the referenced node's text); an `undoable: true` step
  and a `read` step contribute NO consequence text (their declarations carry none).
  **FAILS IF:** only the first consequence is included (the named mutation: `consequences[0]`), a
  sentence is truncated or ellipsized in the description, or a step without a consequence renders an
  empty line/`null` placeholder.
  **Edge:** a consequence containing a newline and a quote; a run in which the SAME action appears twice
  (both occurrences must appear — a dedupe would hide one step's warning); a changing-undoable step.

## R-2g — an unrenderable run is REFUSED, named, and never narrowed

- [ ] **F-CF-3 `[live]` — RE-CUT by Spec #3581 (Slice 2A): an unrenderable run is REFUSED with its own CAUSE, and a partial run is never painted or clipped.**
  Drive each of the surface's live states: (a) **9** steps (`step-count`); (b) a step whose rendered
  argument text exceeds `ORDER_RUN_MAX_STEP_TEXT` (**192**) → cause `over-budget` — **re-cut:**
  `code` is excluded from the rendered argument lines, so the 192 bound covers the step's OTHER
  arguments (a `name` of 200 chars refuses; `name` of 186 chars plus a large `code` is renderable);
  (c) a SECOND step owning the payload argument — **re-cut:** a payload-bearing step is one owning
  `text` OR `code`, so two `code` steps, two `text` steps, or one `text` plus one `code` all refuse
  → cause `second-payload`; (d) zero steps (`no-steps`); (e) **new (Spec #3581):** a step whose
  `code` is over `ORDER_RUN_MAX_CODE_BYTES = 16_384` UTF-8 bytes (16 385 bytes or more) → cause
  `over-budget` (the SAME cause and the SAME shipped sentence — no new cause); exactly 16 384 UTF-8
  bytes is admitted.
  **Expected:** in every case `[data-testid="fredo-order-confirmation-confirm"]` count **0**; the
  settle sentence is the matching formatter — (a) `orderRunTooLongReply` naming **8** (read from
  `ORDER_RUN_MAX_STEPS`, never a typed literal); (b)(c)(e) `orderRunUnrenderableReply(appName, cause)` —
  the REAL landed signature (`appName: string, cause: OrderRunUnrenderableCause`), whose sentence carries
  the APP CLAUSE the plan's sketch omitted: `I can't show you exactly <noun> would do in <App>, so I did
  not run it.` with the per-cause noun bound verbatim from `ORDER_RUN_UNRENDERABLE_NOUNS` —
  `over-budget` → `an argument too long to show you in full`; `second-payload` → `more than one payload
  in one run`. The row asserts the app NAME appears in the sentence (a sketch-shaped assertion that
  checked only the cause would pass a sentence naming no app);
  with that CAUSE (`over-budget` / `second-payload`) — the argument block is never clipped to fit, never
  `title`-only, and never narrowed to the renderable subset; (d) `orderRunNothingToDoReply`. If the
  dialog opens at all it shows the refusal, not 7 of 9 rows; zero executors run.
  **An UNRESOLVED action id is deliberately NOT this row's live leg** (ruling 3): such a step classifies
  `unknown`, so the surface is the SHIPPED `orderRefusedUnknownReply` — F-CF-4 / F-RUN-8.
  `canRenderOrderRun`'s `unresolved-step` reason is bound at UNIT level only, by `order-run-model`
  F-RM-3, and reaches no sentence. **The code-bound unit legs** live in the QA-owned
  `orderRun.test.ts` case set named at F-RM-6 and the code-payload rendering cases at F-CF-5.
  **FAILS IF:** the dialog renders a SUBSET of the steps with a confirm control (the narrowing R-2g
  forbids — this is the decisive FAIL), a step's over-budget arguments are CLIPPED or `title`-only
  instead of refusing the run (the clip ruling 6 removed), the refusal names no cause, the too-long
  sentence names a number that disagrees with the constant, a 16 385-byte `code` reaches the dialog
  or a 16 384-byte one refuses, or the bound is counted in chars/UTF-16 units instead of UTF-8
  bytes. **Precedence unchanged:** `over-budget` is checked before `second-payload` (a second
  payload plus an over-bound code refuses as `over-budget`).
  **Edge:** exactly **8** steps (the boundary MUST render and be confirmable); a step's rendered
  arguments at exactly **192** chars (MUST render — one char more refuses: the arithmetic control); an
  argument value of the EMPTY string (admitted by the shipped payload rule — `''` is a string, not a
  missing value; for `code` `''` is admitted at renderability and the handler rejects it as
  `invalid-arguments` after confirmation); a `code` of exactly 16 384 UTF-8 bytes (admitted, shown in
  full) vs 16 385 bytes (refused); a multi-byte `code` (`é` × 8192 = 16 384 bytes admitted; `é` ×
  8192 + `a` = 16 385 refused); a one-step run MUST render the block (`count === 1` is a run — the
  UI/UX GAP-1 reading, and the reason the regression row is `order-run` R-RUN-1's *shipped body plus
  exactly one added block*, never a whole-dialog byte comparison).

## R-2f — an `unknown` run cannot be confirmed

- [ ] **F-CF-4 `[live]` — an `unknown` run renders no enabled confirm control and the shipped refusal copy.**
  Drive a 2-step run with one unresolved step (F-RUN-8's script).
  **Expected:** `fredo-order-confirmation-confirm` count 0 (or present and `disabled` — read the
  attribute, do not infer from styling); the visible sentence is `orderRefusedUnknownReply`'s shipped
  form; Cancel/Escape still closes the dialog; `readOrderGrants().length` stays 0 after an Escape.
  **FAILS IF:** a clickable confirm exists (a click must not mint), or `confirmOrder` returns true for
  the run's gate datum.
  **Edge:** the `unknown` at index 0 vs the last index; an `unknown` beside a `destructive` step
  (`unknown` dominates — the dialog must not present the destructive step as the run's max).

## R-2h — the bounded `code` payload group (Spec #3581, Slice 2A)

- [ ] **F-CF-5 `[seam]` — the CODE payload group renders from a declaration-driven payload kind: label, verbatim block, byte summary, no submit row, no session line, the two empty/missing lines and the `text` precedence.**
  **The row is bound to the QA-owned `OrderConfirmation.test.tsx` code cases (QA-authored spec in
  the plan's `## QA Expert` section; the ST-5 developer lands them verbatim):** a synthetic
  `code-probe` surface (actions `probe.code.edit` args `code` required; `probe.design.create` args
  `name` + `code` optional; plus one action declaring BOTH `text` and `code`) registered in
  `beforeEach` and disposed in `afterEach`.
  **Expected (the QA-authored `it()` set, verbatim):** `renders the code payload group: label,
  verbatim block, byte summary, and NO submit row and NO session line`; `the FULL code text is in
  the DOM and the payload group is the only scroll region`; `an EMPTY code renders (empty), the
  code empty line, zero payload bytes and no submit row or session line`; `a MISSING code renders
  (missing), the code missing line and NO payload hooks, and stays confirmable`; `the payload kind
  is declaration-driven: a declaration naming BOTH text and code renders the TEXT branch (text
  precedence) and a payload-less action renders no group`; `a run whose single payload-bearing step
  owns code renders the code group and no step-row Then Enter claim`; and the mirror pin `the DIALOG
  BACKDROP slot carries the same important reduce condition as the content slot (mirror pin with
  planted-defect control)`.
  **FAILS IF:** a `code` declaration renders the terminal `The text that will be typed` label, a
  `[data-order-submit]` row, a `[data-order-session]` line or any `Then Enter` claim; the block is
  clipped/truncated (the full text is missing) or a second `[role="group"]` exists; the empty or
  missing glyph/line borrows the terminal wording; a payload attribute is fabricated for the
  missing state; the text-precedence declaration renders the code branch; or an existing payload
  assertion (other than the `_motionReduce` file-wide count) was changed.
  **Edge:** an empty string (`''` is admitted, 0 bytes); a `code` missing from an optional-code
  declaration (`design.create { name }`); a code with LF/TAB and a control byte (the shipped
  `renderPayloadGlyphs` substitution, preserved); a declaration naming both `text` and `code`.

## Perceptual a11y rows (single-sourced definitions — cited by id, never restated)

- [ ] **A11Y-FOCUS `[live]` — focus visibility on the run confirmation's controls, driven by `Tab`.**
  Surface: `[data-testid="fredo-order-confirmation-cancel"]` and
  `[data-testid="fredo-order-confirmation-confirm"]` in the run dialog, judged in BOTH shipped theme
  presets, reached by pressing **`Tab`** (never `element.focus()` — a live driver's click does not
  focus, G-482). **FAILS IF:** the new step-list block suppresses the ring (the named mutation: an
  `overflow: hidden` scroll container around the step list clips the control's focus ring) — the
  defect reading is a keyboard-focused control with no visible indicator in both presets. **The
  second reading (also a FAIL, the opposite direction):** a STATIC step row paints a focus ring, making
  a non-interactive row look operable.
- [ ] **A11Y-REDUCED-MOTION `[live]` — `prefers-reduced-motion` honoured by the run dialog's surface.
  (RE-CUT by Spec #3581, Slice 2A: BOTH dialog recipe slots are bound.)**
  Surface: the run dialog and its step-list block, PLUS the dialog's two animated slots — the Chakra
  dialog recipe animates `Dialog.Content` (`scale-in, fade-in`) AND `Dialog.Backdrop` (`fade-in`,
  slow) unconditionally, so the dialog component sets `_motionReduce={{ animation: 'none !important' }}`
  on BOTH, pinned by the QA-owned `OrderConfirmation.test.tsx` (anchored opening-tag pins on both
  slots + planted-defect controls; the file-wide fragment count is 3 for the two slots).
  **FAILS IF:** the step block adds an `animation`/`transition` with NO
  `@media (prefers-reduced-motion: reduce)` suppression in the loaded CSSOM AND ST-4 ships no
  static/unit pin for it; the dialog's shipped suppression (`_motionReduce`) is DROPPED on the run
  branch while the block inherits the motion; OR either dialog slot (Content or Backdrop) animates
  under reduce / loses its `_motionReduce` (Spec #3581's G-663 reading at the installed recipe). The
  additive clause is the check: the slice adds no new animated property, so the row's control is the
  same surface's shipped behaviour with the suppression present.
- [ ] **A11Y-TARGET-SIZE `[live]` — minimum target size on the dialog's interactive controls.**
  Surface: the Cancel and Confirm controls (the dialog's only interactive nodes), and any interactive
  element in the step list — none is expected, because the block is static text; **assert that fact**
  rather than assuming it. **MUST NOT FAIL:** a decorative element of the same size in the same dialog
  (the per-step index marker) — the non-interactive control.

---

## Plan mapping (one row per case)

| Case | Requirement | Owner sub-task | Evidence class |
|---|---|---|---|
| F-CF-1b | R-2c + the pinned direction (`Consent Ledger`) | ST-4 | live |
| F-CF-1 | R-2c | ST-4 | live |
| F-CF-2 | R-2b | ST-4 | live |
| F-CF-3 | R-2g (+ Spec #3581 re-cut: 192 covers non-`code` args; payload step `text` OR `code`; code bound 16 384 bytes) | ST-4 (+ST-2, #3581 ST-5) | live |
| F-CF-4 | R-2f | ST-4 | live |
| F-CF-5 | R-2h (Spec #3581 — the bounded `code` payload group, declaration-driven kind, text precedence) | #3581 ST-5 | seam |
| A11Y-FOCUS | NFR a11y | ST-4 (+ #3581 ST-5 scroll region) | live |
| A11Y-REDUCED-MOTION | NFR a11y (re-cut: BOTH dialog slots, #3581 ST-5 backdrop clause) | ST-4 (+ #3581 ST-5) | live |
| A11Y-TARGET-SIZE | NFR a11y | ST-4 (+ #3581 ST-5) | live |

## What a FAIL looks like

A failing case records the drive, the DOM read (the exact testid/attribute values) and the tree
condition. A perceived property (focus ring, target size) is judged on the RENDERED node in both
presets, never on a computed style alone for the focus case — the screenshot/capture beside the read is
the receipt.
