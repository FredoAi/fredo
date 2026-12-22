# order-run-model — Functional

> **Spec #3433 (the act leg of #3291) — ST-2, the RUN as a typed datum.** Run risk = the maximum over
> an ORDERED step list with `unknown` DOMINATING; the run identity = the SHIPPED `fingerprintOrder`
> extended over that list, on a reserved unreachable action-id lane, so no single-action grant can
> authorise a run and no run grant a single action; renderability a TOTAL predicate with four named
> reasons. Pure module: no React, no DOM, no IPC.
>
> **Verification policy: `live`** (the plan's anchored value, declared once in `## QA Expert`). This
> suite's rows are the `seam`/`structural` arm of that policy: they drive the REAL exported functions
> of `apps/ui/src/shared/order/orderRun.ts` (the production entry), and none is credited as a
> behavioural proof of a user-observable AC — the live receipts are `order-run` F-RUN-11 (a real
> confirmed run) and `installed-order` F-24 (a real refusal in a third-party app).
>
> **Binding names** (the Architect's `### Binding Names`, never re-derived from prose):
> `ORDER_RUN_MAX_STEPS` (8) · `OrderRunStep` · `OrderRun` · `OrderRunRenderability` · `runRiskOf` ·
> `runFingerprint` · `buildOrderRun` · `canRenderOrderRun`. The shipped names this module consumes:
> `fingerprintOrder` / `canonicalOrderArgs` / `buildOrderInvocation` (`shared/order/orderActions.ts`),
> `ORDER_RISK_CLASSES` / `classifyOrder` / `assertDeclarable` (`shared/order/actionRisk.ts`).
>
> **Row ids are PROVISIONAL** (`F-RM-1`..`F-RM-6`; `F-RM-6` added by Spec #3581 Slice 2A), reserved at the article's authoring tip
> `6c027efe2d6b2f0293c6aae434815a47b4d4aab4`; first re-read before promotion (G-549).
>
> **Instrument** (repo root, through the exit-code wrapper so the exit is a reading):
> `powershell -File .opencode/scripts/run-exitcode.ps1 -Command "pnpm --filter @fredo/ui test:run orderRun"`
> — the suite file is `apps/ui/src/shared/order/__tests__/orderRun.test.ts` (ST-2 owns the module; QA
> owns this test file). The filter is `orderRun`, NOT `shared/order/orderRun`: the shipped suites live
> under `__tests__/`, so the longer path is a substring the file name never contains and selects ZERO
> files. A `0` executed-test count is a FAILED DRIVE, never a pass (G-586).

---

## R-2f / R-2e — the run's risk is the maximum over its steps, and `unknown` dominates it

- [ ] **F-RM-1 `[seam]` — `runRiskOf` is the MAXIMUM (order-independent) and `unknown` DOMINATES it.**
  Call the REAL `runRiskOf` with step lists built from the plan's datum (each step carries its
  DECLARATION's `risk`, `orderRun.ts` `OrderRunStep.risk`).
  **Expected (exact values, both orders of every pair):**
  `[read, changing] → 'changing'` · `[changing, read] → 'changing'` · `[changing, destructive] →
  'destructive'` · `[destructive, changing] → 'destructive'` · `[destructive, read] → 'destructive'` ·
  `[read, destructive] → 'destructive'` · `[read] → 'read'` · `[destructive, unknown] → 'unknown'` ·
  `[unknown, destructive] → 'unknown'` · `[] → 'unknown'` (an empty run is NOT confirmable, so it can
  never read `read`).
  **FAILS IF:** the maximum is taken as the LAST step's risk (`[destructive, read]` reads `read`), or
  `unknown` is skipped as "not a real class" (`[unknown, destructive]` reads `destructive`), or the
  empty list reads `read`. Name the mutation in the failing record: `if (step.risk === 'unknown')
  continue;` in the fold, and `steps[steps.length - 1].risk` as the return.
  **Edge:** two identical risks (`[changing, changing]`); a single `unknown`; a step whose action id
  resolves to nothing (`classifyOrder` returns the frozen fail-closed value — pass it through and the
  run must read `unknown`).

## R-3e / R-2e — one run = one invocation identity, DISJOINT from the single-action space

- [ ] **F-RM-2 `[seam]` — `runFingerprint` is the SHIPPED fingerprint extended over the ORDERED list, and its space is disjoint from every single action's.**
  Two legs, both executed:
  **(a) extension:** `runFingerprint(appId, steps)` equals a value RECOMPUTED from the shipped
  `fingerprintOrder(appId, '', args)` where `args` carries the ordered step list (the reserved
  action-id lane is `''` — the one id `assertDeclarable` refuses for any declared action,
  `actionRisk.ts:117-119` — and `OrderRun.gateInvocation.actionId === ''`). Recompute BOTH sides in
  the assertion; never re-serialise one from the other (G-520).
  **(b) disjointness:** seed the registry with the shipped surfaces, then for EVERY declared action id
  assert `fingerprintOrder(appId, actionId, args) !== runFingerprint(appId, [thatOneStep])`.
  **Expected:** (a) equal, for 1, 2 and 8 steps; (b) unequal for every member, with the count printed
  (a zero population is a FAILED DRIVE).
  **FAILS IF:** a second digest function appears (a parallel identity — (a) reddens); the run lane is
  a real action id or the first step's id (a pre-minted single-action grant would authorise the run —
  (b) reddens); the list is hashed as a SET (`[a,b]` and `[b,a]` collide — see the ordering leg
  below); the step count/args are joined without a separator that can collide.
  **Edge:** two identical steps in one run (must not collapse to one); the same steps in reverse order
  (digest MUST differ); the same steps with argument keys inserted in a different order (digest MUST
  be equal — `canonicalOrderArgs` sorts).

## R-2g — renderability is TOTAL over four reasons and THREE declared bounds, and `unknown` is never renderable

- [ ] **F-RM-3 `[seam]` — RE-CUT by Spec #3581 (Slice 2A): `canRenderOrderRun` answers `{renderable:true}` or exactly one of the four reasons, with `unrenderable-args` carrying its CAUSE.**
  **The THREE declared bounds** (read from `apps/ui/src/shared/order/orderRun.ts`):
  `ORDER_RUN_MAX_STEPS = 8`; `ORDER_RUN_MAX_STEP_TEXT = 192` painted chars over the step's rendered
  argument lines — **re-cut:** `code` is excluded from `renderOrderRunStepArgs` / `renderedArgChars`
  and therefore from the 192 budget (the other arguments, including `text`, stay inside it);
  `ORDER_RUN_MAX_CODE_BYTES = 16_384` UTF-8 bytes of the raw `code` value (a present non-string
  `code` is refused, never coerced).
  **Expected:** zero steps → `no-steps`; **9** steps → `step-count` (the bound is
  `ORDER_RUN_MAX_STEPS = 8`); a step whose action id has NO declaration in the registry →
  `unresolved-step` (unit-only: it reaches NO sentence, ruling 3); a step whose rendered (non-`code`)
  argument text exceeds `ORDER_RUN_MAX_STEP_TEXT` (**192**) → `unrenderable-args` with
  `cause: 'over-budget'`; a step whose present `code` is not a string OR exceeds
  `ORDER_RUN_MAX_CODE_BYTES` (16 385 bytes or more) → `unrenderable-args` with
  `cause: 'over-budget'` (the SAME cause — no new cause; exactly 16 384 UTF-8 bytes is admitted;
  multi-byte characters count by UTF-8 bytes, not chars or UTF-16 units); a SECOND step
  **payload-bearing** — **re-cut:** a payload-bearing step is one owning `text` OR `code` (two
  `code` steps, two `text` steps, or one `text` + one `code` all refuse; one step owning BOTH counts
  once) → `unrenderable-args` with `cause: 'second-payload'`; precedence unchanged: `over-budget`
  is checked before `second-payload`; all steps resolved within the bounds →
  `{ renderable: true }`.
  **FAILS IF:** a 9-step run reads renderable (the dialog would then show a subset — the narrowing
  R-2g forbids); an over-budget step reads renderable and the surface then CLIPS it (ruling 6 removed
  the clip); the cause is absent or is one value for both causes; an `unknown`-risk step reads
  renderable; two reasons can be returned at once (the type is a discriminated union, so a
  tuple-shaped return is a compile error AND a red); a 16 385-byte `code` (or a non-string `code`)
  reads renderable; a 16 384-byte `code` refuses; `code` is counted inside the 192-painted-char
  lines; one `text` step plus one `code` step reads renderable; or `second-payload` wins over
  `over-budget`.
  **Edge:** exactly **8** steps (the boundary MUST be renderable); a step's rendered arguments at
  exactly **192** chars (MUST be renderable — one char more refuses: the arithmetic control); a
  step's `{ name: 186 chars, code: 1000 chars }` renderable while `{ name: 187 chars, code: 1000
  chars }` is `over-budget`; ONE payload-bearing step (renderable — only a SECOND refuses); a
  `code` of exactly 16 384 UTF-8 bytes (admitted) vs 16 385 (refused); `é` × 8192 = 16 384 bytes
  admitted, `é` × 8192 + `a` = 16 385 refused; `{ code: 42 }` / `{ code: null }` / `{ code:
  undefined }` (own property present) refused as `over-budget`; `{}` (no `code`) renderable; a
  blank app id (`buildOrderRun` returns `null`, so renderability is never asked — assert that, do
  not let a `null` run reach this predicate); an irreversible step with its `consequence` present
  (still renderable). The unit legs are the QA-authored `orderRun.test.ts` case set at F-RM-6.

## R-2h — the bounded `code` payload disclosure (Spec #3581, Slice 2A)

- [ ] **F-RM-6 `[seam]` — the `code` bound and the `text`/`code` payload rule are pinned by the QA-authored `orderRun.test.ts` cases (authored in the plan's `## QA Expert` section; the ST-5 developer lands them verbatim).**
  Instrument: `powershell -File .opencode/scripts/run-exitcode.ps1 -Command "pnpm --filter @fredo/ui
  test:run orderRun"` — the QA-owned `apps/ui/src/shared/order/__tests__/orderRun.test.ts`; the
  filter is `orderRun` (a zero executed count is a FAILED DRIVE, G-586).
  **Expected — the QA-authored `it()` set inside `describe('Spec #3581 ST-5 — bounded code payload
  disclosure (F-CODE-3)')`, verbatim:** `declares the code bound as 16_384 UTF-8 bytes and the 'code'
  payload-argument name mirror`; `code is excluded from the rendered argument lines and from the
  192-painted-char budget`; `EXACTLY 16_384 UTF-8 bytes of code is admitted and 16_385 refuses as
  unrenderable-args / over-budget`; `a present non-string code refuses as unrenderable-args /
  over-budget`; `a payload-bearing step is one owning text OR code, and a SECOND payload-bearing
  step refuses second-payload`; `PRECEDENCE: over-budget wins over second-payload, including a code
  over-bound`; `the text payload bound and behaviour are unchanged`; `the row is FAILABLE: counting
  code in the 192 budget or counting characters instead of bytes both read differently`.
  **Expected (assertions):** `ORDER_RUN_MAX_CODE_BYTES` imported by value is `16_384` / `16 * 1024`;
  the literal mirrors `const ORDER_RUN_CODE_PAYLOAD_ARG_NAME = 'code'` in `orderRun.ts` and
  `export const ORDER_CODE_PAYLOAD_ARG_NAME = 'code'` in `OrderConfirmation.tsx` (regex-pinned);
  `renderOrderRunStepArgs({ code: 'x'.repeat(1000) }) === ''`; `renderOrderRunStepArgs({ name:
  'blink', code: 'x'.repeat(1000) }) === 'name: blink'`; the boundary facts of F-RM-3; the two
  mutation controls computed beside the real readings.
  **FAILS IF:** any of the eight cases is absent or red; the executed count is zero; `ORDER_RUN_MAX_CODE_BYTES`
  is not exported / not 16 384; a literal mirror drifts from the component; or a mutant leg reads the
  same as the real predicate. The existing `F-RM-3` `text`/192 assertions stay green unchanged.

## R-1c / R-3e — the run datum refuses structurally-empty input and carries ONE identity

- [ ] **F-RM-4 `[seam]` — `buildOrderRun` returns `null` for a blank app id or zero steps, and the built run holds one identity.**
  **Expected:** `buildOrderRun({appId:'' , …})` → `null`; `buildOrderRun({… , steps: []})` → `null`;
  for a valid run: `run.fingerprint === run.gateInvocation.fingerprint`,
  `run.gateInvocation.risk === runRiskOf(run.steps)`, `run.gateInvocation.appId === run.appId`,
  `run.gateInvocation.actionId === ''`, and `run.steps[i].index === i` for every step.
  **FAILS IF:** the gate datum's `actionId` is the first step's id (two identities in one datum — a
  single-action grant would then authorise the run), or a run with a blank app id is BUILT (an
  unaddressed run reaching the gate), or the indices are not the authored order.
  **Edge:** a blank `hostingId` (the run is still BUILT — the caller refuses it with
  `orderRunUnaddressableReply`; `order-run` F-RUN-13 drives that), a run whose every step is
  app-local (`hostAction: null`), an app id with surrounding whitespace (trimmed — the shipped
  `buildOrderInvocation` trims, and a second trimming rule would be a second identity).

## NFR-1 — the run model is PURE (no React, no DOM, no IPC)

- [ ] **F-RM-5 `[structural]` — the shipped module-purity sweep covers `orderRun.ts`, with an injected control that must redden.**
  Instrument: the COMMITTED sweep `.opencode/tests/order-classification/sweep-order-module-purity.ps1`,
  whose module list is HARDCODED and is extended by QA to include
  `apps\ui\src\shared\order\orderRun.ts` in the same pass the module lands (a module the list omits is
  never examined, and a missing module reads `NOT RUN`, exit 2 — never a pass).
  **Expected:** the printed examined count includes `orderRun.ts`; hits = 0 for the sweep's own pattern
  set (`react`, `react-dom`, `adapterBridge`, `@tauri-apps`); exit 0. **The control:** copy the module
  to `.opencode/tmp/3433/probe/orderRun.ts`, inject `import { useEffect } from 'react';`, point the
  sweep at the copy's root → it must report a hit and exit non-zero.
  **FAILS IF:** the module list omits `orderRun.ts` (a zero-examination pass reads as clean — G-586), or
  the injected copy stays green.
  **Edge:** a TYPE-ONLY import is allowed by the sweep's rule (it reads `import` lines for the pattern
  set, and a relative type import carries none of them) — state that, so a correct module is not
  reddened; a JSDoc mention of `window`/`react` must not count (comments are not import lines).

---

## Plan mapping (one row per case)

| Case | Requirement | Owner sub-task | Evidence class |
|---|---|---|---|
| F-RM-1 | R-2f (max + `unknown` dominance), R-2e | ST-2 | seam |
| F-RM-2 | R-3e (run identity, disjoint lane) | ST-2 | seam |
| F-RM-3 | R-2g (total renderability; re-cut by Spec #3581: three declared bounds — 8 steps / 192 non-`code` painted chars / 16 384 `code` UTF-8 bytes; payload step `text` OR `code`) | ST-2 (+ #3581 ST-5) | seam |
| F-RM-4 | R-1c, R-3e (one identity in the datum) | ST-2 | seam |
| F-RM-5 | NFR-1 (purity) | ST-2 | structural |
| F-RM-6 | R-2h (Spec #3581 — the `code` bound + `text`/`code` payload rule, QA-authored `orderRun.test.ts` cases) | #3581 ST-5 | seam |

## What a FAIL looks like

A failing case records the executed command, its FULL output, the exit code and the tree condition
(the spec-branch tip the run was taken in) — never a plausible reading. A case that could not run is
`UNVERIFIED` with its reason. A green exit whose executed-test count is `0` is a FAILED DRIVE.
