/**
 * RemoveInstalledAppDialog — the removal confirmation (Spec #3144, AC-3;
 * UI/UX §3; **Spec #3498 ST-3** — a thin adapter over the shared
 * `SettingsDestructiveConfirm` primitive).
 *
 * The window between "the user asked to remove" and "the application is gone".
 * It exists for exactly ONE reason: to state, BEFORE any confirmation, what will
 * happen to the data the application stored — and the design keeps that data, so
 * the statement says so. Nothing is removed until
 * `installed-apps-remove-confirm` is pressed; opening the dialog is not an action
 * on the application.
 *
 * # The disclosure is SPECIFIC, never "some data may be affected"
 *
 * The datum is whether the application declares the ordinary `data.tables`
 * capability (it can store data). Two variants, both naming THIS application and
 * THIS treatment, both stating the stored data is kept (the binding
 * `dataKept: true` outcome):
 *
 *   - declares `data.tables`: "… Its stored data is kept, in the tables it
 *     declared."
 *   - otherwise:              "… Nothing of its own is removed. Its stored data
 *     is kept."
 *
 * # Focus contract (Spec #3498 ST-3; re-cut round 2)
 *
 * Confirm is NEVER the initial focus (a destructive default). The shared
 * `SettingsDestructiveConfirm` primitive owns the `role="alertdialog"` modal,
 * initial focus on Cancel, Escape/Cancel calling `onCancel` without performing
 * anything, and focus return to `triggerRef.current` — read lazily in BOTH close
 * sites (the close effect and Ark's `finalFocusEl`). On Cancel/Escape the trigger
 * is the connected Remove control that opened the dialog. On a successful
 * removal the parent re-points `triggerRef` to the next row's toggle, else
 * `installed-apps-install-button`, BEFORE closing, so the primitive's close
 * return lands on that connected control; the primitive's section-`<h2>`
 * fallback (taken only when the trigger is disconnected) is unreachable on this
 * flow. The primitive generates the dialog's title id; the retired
 * `REMOVE_DIALOG_HEADING_ID` / `installed-apps-remove-dialog-heading` element id
 * is gone.
 *
 * Token-only presentation comes from the shared primitive — no hex, no rgba,
 * no new contrast pair.
 */

import React, { useRef } from 'react';

import type { InstalledAppEntry } from '../../../shared/installed-apps/types';
import { SettingsDestructiveConfirm } from './SettingsSectionPrimitives';

/** The confirm button's visible label (also its accessible name). */
export const REMOVE_CONFIRM_LABEL = 'Remove application';

/** The cancel button's visible label (also its accessible name). */
export const REMOVE_CANCEL_LABEL = 'Cancel';

/** The dialog's heading text — names the application being removed. */
export function removalDialogTitle(displayName: string): string {
  return `Remove ${displayName}?`;
}

/**
 * The disclosure sentence (AC-3's pre-confirmation data statement).
 *
 * Both variants name the treatment specifically and state the data is kept; only
 * the first clause differs (a `data.tables`-declaring application is told WHICH
 * tables are kept).
 */
export function removalDisclosureSentence(entry: InstalledAppEntry): string {
  const base = `Removing ${entry.displayName} removes it from Fredo and from the launcher.`;
  return entry.capabilities.declared.includes('data.tables')
    ? `${base} Its stored data is kept, in the tables it declared.`
    : `${base} Nothing of its own is removed. Its stored data is kept.`;
}

export interface RemoveInstalledAppDialogProps {
  /** The application being removed; `null` renders nothing (open = entry !== null). */
  entry: InstalledAppEntry | null;
  /** True while the removal command is in flight (Confirm shows its loading state). */
  busy: boolean;
  /** The user dismissed the dialog (Cancel / Escape) — nothing is removed. */
  onCancel: () => void;
  /** The user confirmed — the parent runs the removal. */
  onConfirm: () => void;
  /** The Remove control that opened the dialog; the shared primitive returns focus to it. */
  triggerRef?: React.RefObject<HTMLElement | null>;
}

/**
 * Thin adapter over `SettingsDestructiveConfirm`: the primitive stays mounted
 * across the open → closed transition so its focus-return effect can hand focus
 * back to `triggerRef` (returning `null` on `entry === null` would unmount it
 * before the effect sees the close).
 */
export const RemoveInstalledAppDialog: React.FC<RemoveInstalledAppDialogProps> = ({
  entry,
  busy,
  onCancel,
  onConfirm,
  triggerRef,
}) => {
  const fallbackTriggerRef = useRef<HTMLElement | null>(null);
  const open = entry !== null;

  return (
    <SettingsDestructiveConfirm
      open={open}
      title={entry !== null ? removalDialogTitle(entry.displayName) : ''}
      consequence={entry !== null ? removalDisclosureSentence(entry) : ''}
      confirmLabel={REMOVE_CONFIRM_LABEL}
      cancelLabel={REMOVE_CANCEL_LABEL}
      onConfirm={onConfirm}
      onCancel={onCancel}
      triggerRef={triggerRef ?? fallbackTriggerRef}
      busy={busy}
      testId="installed-apps-remove-dialog"
      titleTestId="installed-apps-remove-title"
      consequenceTestId="installed-apps-remove-disclosure"
      cancelTestId="installed-apps-remove-cancel"
      confirmTestId="installed-apps-remove-confirm"
    />
  );
};
