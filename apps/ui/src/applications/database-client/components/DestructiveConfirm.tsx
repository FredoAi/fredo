/**
 * DestructiveConfirm — blocking confirmation for a destructive/unknown statement
 * (Spec #2950, ST-5; R-5.3 UI; **Spec #3556 ST-5** — a thin adapter over the
 * shared `SettingsDestructiveConfirm` primitive, the same shape as
 * `RemoveInstalledAppDialog.tsx:88-122`).
 *
 * The backend returns `confirmationRequired` (class + statement hash + preview)
 * instead of executing. This dialog names the detected class and shows the
 * preview, then requires an EXPLICIT confirm — it never auto-confirms:
 *
 *   - the shared primitive owns `role="alertdialog"`, initial focus on Cancel,
 *     the acknowledgement gate, Cancel/Escape/dismiss calling `onCancel` and
 *     performing nothing, at-most-once `onConfirm` (its `confirmedRef`), and
 *     focus return to `triggerRef`;
 *   - the acknowledgement (`DESTRUCTIVE_ACK_LABEL`) gates "Run statement" — a
 *     SQL statement that reaches this dialog is irreversible;
 *   - the parent echoes `statementHash` back via `confirmedStatementHashes` only
 *     after the user acknowledges AND presses "Run statement".
 *
 * The primitive stays MOUNTED across the open → closed transition with
 * `open={confirmation !== null}` so its focus-return effect sees the close —
 * returning `null` on `confirmation === null` would unmount it before the
 * effect could hand focus back to `triggerRef`.
 *
 * Deliberate behaviour change (Spec #3556, plan R-2.3): the retired bespoke
 * dialog set `closeOnInteractOutside={false}` and `closeOnEscape={false}`; the
 * shared primitive closes on Escape / overlay dismiss and calls `onCancel`,
 * which clears the confirmation and performs nothing.
 *
 * `busy` is NOT wired: the parent nulls `confirmation` before it executes, so
 * the dialog has already closed while the statement runs and the primitive
 * renders `busy={false}`. `error` is passed as `undefined` — a post-confirm
 * execution error renders in the editor / results grid as it does today.
 *
 * Token-only presentation comes from the shared primitive — no hex, no rgba,
 * no new contrast pair.
 */

import React, { useRef } from 'react';
import type { DbConfirmationRequired } from '../lib/types';
import { SettingsDestructiveConfirm } from '../../settings-app/components/SettingsSectionPrimitives';

/** The dialog title (unchanged from the bespoke dialog; Copy appendix). */
const DESTRUCTIVE_CONFIRM_TITLE = 'Confirm destructive statement';

/** The acknowledgement sentence gating the confirm (PO decision: irreversible). */
export const DESTRUCTIVE_ACK_LABEL =
  'I understand this statement changes data and cannot be undone';

/** The confirm button's visible label (also its accessible name). */
const DESTRUCTIVE_CONFIRM_LABEL = 'Run statement';

/** The cancel button's visible label (also its accessible name). */
const DESTRUCTIVE_CANCEL_LABEL = 'Cancel';

/**
 * The ONE `consequence: string` the shared primitive renders. It carries the
 * detected statement class word AND the full preview verbatim — the primitive
 * has a single consequence line, so both live in this one string (the retired
 * `db-destructive-class` / `db-destructive-preview` hooks have no counterpart).
 */
function destructiveStatementConsequence(confirmation: DbConfirmationRequired): string {
  return (
    `This statement is classified ${confirmation.statementClass}. ` +
    'Running it can modify or delete data and cannot be undone. ' +
    'Nothing runs until you confirm.\n\n' +
    `Statement preview:\n${confirmation.preview}`
  );
}

export interface DestructiveConfirmProps {
  /** `null` → the dialog is closed (the primitive stays mounted). */
  readonly confirmation: DbConfirmationRequired | null;
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
  /**
   * The control that opened the dialog; the shared primitive returns focus to
   * it on every close path. A local fallback ref is used when omitted.
   */
  readonly triggerRef?: React.RefObject<HTMLElement | null>;
}

export const DestructiveConfirm: React.FC<DestructiveConfirmProps> = ({
  confirmation,
  onConfirm,
  onCancel,
  triggerRef,
}) => {
  const fallbackTriggerRef = useRef<HTMLElement | null>(null);
  // The last non-null confirmation keeps the title / consequence props valid
  // during the exit paint, when `confirmation` is already null.
  const lastConfirmationRef = useRef<DbConfirmationRequired | null>(null);
  if (confirmation !== null) lastConfirmationRef.current = confirmation;
  const shown = confirmation ?? lastConfirmationRef.current;
  const open = confirmation !== null;

  return (
    <SettingsDestructiveConfirm
      open={open}
      title={DESTRUCTIVE_CONFIRM_TITLE}
      consequence={shown !== null ? destructiveStatementConsequence(shown) : ''}
      acknowledgeLabel={DESTRUCTIVE_ACK_LABEL}
      confirmLabel={DESTRUCTIVE_CONFIRM_LABEL}
      cancelLabel={DESTRUCTIVE_CANCEL_LABEL}
      onConfirm={onConfirm}
      onCancel={onCancel}
      triggerRef={triggerRef ?? fallbackTriggerRef}
      error={undefined}
      testId="db-destructive-confirm"
      titleTestId="db-destructive-title"
      consequenceTestId="db-destructive-consequence"
      ackTestId="db-destructive-ack"
      cancelTestId="db-destructive-cancel"
      confirmTestId="db-destructive-run"
      errorTestId="db-destructive-error"
    />
  );
};
