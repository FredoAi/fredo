# order-run-model — Regression

> **Must not change** while ST-2 lands the run datum. Run on the testing phase of #3433 and on any
> later spec touching `apps/ui/src/shared/order/`.
>
> **Verification policy: `live`** (declared once in the plan's `## QA Expert`; these rows are the
> `structural` arm).

## The single-action identity is UNTOUCHED

- [ ] **R-RM-1 `[structural]` — `buildOrderInvocation` / `fingerprintOrder` / `canonicalOrderArgs` keep their shipped contract.**
  **Expected:** `pnpm --filter @fredo/ui test:run shared/order/__tests__/orderActions` green and the
  file `apps/ui/src/shared/order/orderActions.ts` UNMODIFIED against the spec branch's base (empty
  diff over that one path, printed as `git diff --stat <base>..HEAD -- <path>` = no output). The
  shipped pins that must stay green: the same app+action+args ⇒ the same fingerprint; a different arg
  VALUE, NAME or action id ⇒ a different fingerprint; a blank app or action id ⇒ `null`.
  **FAILS IF:** `orderActions.ts` is edited by this slice (a second identity rule entering the shipped
  module — the plan's constraint is reuse, never extension), or a shipped fingerprint value changes.
  **Edge:** `canonicalOrderArgs` key sorting (insertion order must not matter).

## The declaration rule is UNTOUCHED

- [ ] **R-RM-2 `[structural]` — `actionRisk.ts`'s closed vocabulary and `assertDeclarable` are unmodified.**
  **Expected:** `ORDER_RISK_CLASSES` is exactly `['read','changing','destructive','unknown']`; the
  reserved run lane `''` is still REFUSED as a declared action id
  (`an order action needs a non-empty id`); `actionRisk.ts` has an empty diff against the base.
  **FAILS IF:** a fifth class appears, or `''` becomes declarable (the run lane would then collide
  with a real action — the disjointness property F-RM-2 exists to hold).
  **Edge:** a declared `unknown` still refused; a `read` row still required to declare
  `undoable: false`.

## The shipped order suites still pass

- [ ] **R-RM-3 `[seam]` — the order surface's existing suites are green, unmodified where they do not
  name a retired subject.**
  **Expected:** `pnpm --filter @fredo/ui test:run shared/order` green; `pnpm --filter @fredo/ui
  test:run shared/app-agent` green; the only edited suite rows are the ones the plan's stale-set
  disposition names (ST-3's funnel rows and ST-6's census rows) — every other row is byte-identical
  (G-444: re-run the enumeration after the edits and reconcile row by row on meaning).
  **FAILS IF:** a suite row is deleted rather than re-cut, or a green run is claimed from a filtered
  population that excludes the re-cut files (quote the executed count).
  **Edge:** `order-loop`, `order-classification`, `terminal-order`, `installed-order` all inherit this
  surface — see `order-run/regression.md` R-RUN-5 for the cross-suite set.
