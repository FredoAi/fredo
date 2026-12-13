# order-confirmation — Regression

> **Must not change** while ST-4 adds the step list INSIDE the shipped dialog. The shipped single-action
> confirmation is the closest shipped precedent (#3295) and its invariants are load-bearing.
>
> **Verification policy: `live`** (declared once in the plan's `## QA Expert`).

- [ ] **R-CF-1 `[live]` — the shipped dialog's testids and text are unrenamed.**
  **Expected:** `fredo-order-confirmation`, `-verb`, `-consequence`, `-confirm`, `-cancel` all still
  present with their shipped text (`Confirm this order`; the Cancel label `Cancel`); the confirm
  control's accessible name still comes from its label, and the dialog's name still comes from
  `aria-labelledby` (never a bare `aria-label`, which would erase the verb and the consequence from a
  screen reader).
  **FAILS IF:** a testid is renamed to make the step list fit, or `aria-labelledby` is replaced by an
  `aria-label`.

- [ ] **R-CF-2 `[live]` — ONE portal, ONE z-index, ONE scroll region.**
  **Expected:** the dialog still renders inside `Dialog.Positioner zIndex="modal"` with a single
  `Portal`; no new portal, no new z-index, and no second scroll container beyond the payload group it
  already owns; the dialog's stacking is unchanged beside the ticker and the composer (read the
  painted result, not a DOM dump).
  **FAILS IF:** a second portal appears (the stacking sweep hazard #3295/#3389 names), or the step
  list introduces a scroll region that clips the consequence block.

- [ ] **R-CF-3 `[live]` — Cancel takes focus on open, and Escape cancels.**
  **Expected:** on every open (single-action AND run), focus lands on Cancel within a frame; Escape
  routes to `onCancel`; a stray outside click does nothing (`closeOnInteractOutside={false}`).
  **FAILS IF:** focus lands on Confirm for a run (the safety invariant), or Escape confirms.

- [ ] **R-CF-4 `[structural]` — tokens only, no literal colours on the new step block.**
  **Expected:** the step block's borders, backgrounds and fills come from theme tokens or their CSS vars
  (`bg.* / fg.* / border.* / status.*`, `border.default`, `bg.surface`); the committed colour-literal
  scan (allowlist `transparent` / `inherit` / `currentColor` / `none`) reports no new hit in
  `OrderConfirmation.tsx`; a planted `#ff0000` in a temp COPY reddens the same scan.
  **FAILS IF:** a hex/rgba literal is added, or a risk badge is distinguished by COLOUR ALONE (the
  irreversible variant is distinguished on text first, icon second, fill third — the shipped rule).
