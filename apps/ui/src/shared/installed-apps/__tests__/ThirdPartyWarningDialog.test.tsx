/**
 * Spec #3463 ST-2 — ThirdPartyWarningDialog, the shared third-party insecurity gate.
 *
 * Pins the component contract the two hosts (Settings install / Launcher open)
 * share, and the QA seam rows F-3 (role/aria + explicit ack), F-9 (decline and
 * dismiss call `onDecline` only), and F-14's copy composition:
 *
 *   - `open === false` renders nothing (no DOM, no focusable node).
 *   - The alertdialog exposes `role="alertdialog"`, `aria-modal="true"`, and
 *     `aria-labelledby` / `aria-describedby` bound to the id constants (which
 *     differ from the test ids).
 *   - Install context renders the bare sentence; open context prefixes the
 *     application name; blank/absent names degrade to the bare sentence.
 *   - `onAcknowledge` runs ONLY from the acknowledge control; the decline
 *     control, Escape and backdrop dismiss all route to `onDecline`.
 *   - Initial focus is the DECLINE control; while `busy` both controls are
 *     disabled and Escape/backdrop are ignored.
 *   - Static pin: `_motionReduce` neutralizes the dialog presence transition
 *     (A11Y-REDUCED-MOTION unit pin) and the component uses theme tokens /
 *     `tint()` only — no hex/rgba literals.
 */

import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { renderWithChakra } from '@/shared/test-utils/renderWithChakra';
import {
  ThirdPartyWarningDialog,
  THIRD_PARTY_INSTALL_DECLINED_SENTENCE,
  THIRD_PARTY_OPEN_DECLINED_SENTENCE,
  THIRD_PARTY_WARNING_ACKNOWLEDGE_LABEL,
  THIRD_PARTY_WARNING_BODY,
  THIRD_PARTY_WARNING_BODY_ID,
  THIRD_PARTY_WARNING_DECLINE_LABEL,
  THIRD_PARTY_WARNING_TITLE,
  THIRD_PARTY_WARNING_TITLE_ID,
  thirdPartyWarningBody,
  type ThirdPartyWarningDialogProps,
} from '../ThirdPartyWarningDialog';

afterEach(cleanup);

function renderDialog(overrides: Partial<ThirdPartyWarningDialogProps> = {}) {
  const onAcknowledge = vi.fn();
  const onDecline = vi.fn();
  const props: ThirdPartyWarningDialogProps = {
    open: true,
    context: 'install',
    onAcknowledge,
    onDecline,
    ...overrides,
  };
  renderWithChakra(<ThirdPartyWarningDialog {...props} />);
  return { onAcknowledge, onDecline };
}

describe('#3463 ST-2 — the six copy constants and the body derivation', () => {
  it('carries the exact UI/UX copy values', () => {
    expect(THIRD_PARTY_WARNING_TITLE).toBe('Third-party apps are insecure');
    expect(THIRD_PARTY_WARNING_BODY).toBe(
      'Third-party apps run code Fredo did not write or review. Installing or opening one is an insecure activity — check the app before you install or open it.',
    );
    expect(THIRD_PARTY_WARNING_ACKNOWLEDGE_LABEL).toBe('I understand, continue');
    expect(THIRD_PARTY_WARNING_DECLINE_LABEL).toBe('Cancel');
    expect(THIRD_PARTY_INSTALL_DECLINED_SENTENCE).toBe(
      'Nothing was installed — you declined the third-party app warning.',
    );
    expect(THIRD_PARTY_OPEN_DECLINED_SENTENCE).toBe(
      'The app was not opened — you declined the third-party app warning.',
    );
  });

  it('thirdPartyWarningBody pins all three branches (install, open named, open blank/absent)', () => {
    // Install context: bare body, even if an appName is passed.
    expect(thirdPartyWarningBody('install')).toBe(THIRD_PARTY_WARNING_BODY);
    expect(thirdPartyWarningBody('install', 'Example Tools')).toBe(THIRD_PARTY_WARNING_BODY);

    // Open context with a name: app-name prefix + the shared body.
    expect(thirdPartyWarningBody('open', 'QA3147 Valid')).toBe(
      `QA3147 Valid is a third-party app. ${THIRD_PARTY_WARNING_BODY}`,
    );

    // Defensive edges: blank or absent name degrades to the bare body, never "undefined".
    expect(thirdPartyWarningBody('open')).toBe(THIRD_PARTY_WARNING_BODY);
    expect(thirdPartyWarningBody('open', '')).toBe(THIRD_PARTY_WARNING_BODY);
    expect(thirdPartyWarningBody('open', '   ')).toBe(THIRD_PARTY_WARNING_BODY);
    expect(thirdPartyWarningBody('open', '   ')).not.toContain('undefined');
  });
});

describe('#3463 ST-2 — the alertdialog contract (F-3 / F-14)', () => {
  it('closed renders nothing at all', () => {
    const { container } = renderWithChakra(
      <ThirdPartyWarningDialog
        open={false}
        context="install"
        onAcknowledge={vi.fn()}
        onDecline={vi.fn()}
      />,
    );
    expect(container.firstChild).toBeNull();
    expect(screen.queryByTestId('third-party-warning-dialog')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('install context: role alertdialog, aria-modal, aria-id wiring, test ids and copy', () => {
    renderDialog({ context: 'install' });

    const dialog = screen.getByTestId('third-party-warning-dialog');
    expect(dialog).toHaveAttribute('role', 'alertdialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');

    // The id constants are distinct from the test ids and bound on both sides.
    expect(THIRD_PARTY_WARNING_TITLE_ID).not.toBe('third-party-warning-title');
    expect(THIRD_PARTY_WARNING_BODY_ID).not.toBe('third-party-warning-body');
    expect(THIRD_PARTY_WARNING_TITLE_ID).not.toBe(THIRD_PARTY_WARNING_BODY_ID);
    expect(dialog).toHaveAttribute('aria-labelledby', THIRD_PARTY_WARNING_TITLE_ID);
    expect(dialog).toHaveAttribute('aria-describedby', THIRD_PARTY_WARNING_BODY_ID);

    const title = screen.getByTestId('third-party-warning-title');
    expect(title).toHaveAttribute('id', THIRD_PARTY_WARNING_TITLE_ID);
    expect(title.textContent).toBe(THIRD_PARTY_WARNING_TITLE);
    expect(title.textContent).toBe('Third-party apps are insecure');
    expect(document.getElementById(THIRD_PARTY_WARNING_TITLE_ID)).toBe(title);

    const body = screen.getByTestId('third-party-warning-body');
    expect(body).toHaveAttribute('id', THIRD_PARTY_WARNING_BODY_ID);
    expect(body.textContent).toBe(THIRD_PARTY_WARNING_BODY);
    expect(document.getElementById(THIRD_PARTY_WARNING_BODY_ID)).toBe(body);

    const decline = screen.getByTestId('third-party-warning-decline');
    const acknowledge = screen.getByTestId('third-party-warning-acknowledge');
    // Visible label IS the accessible name — no aria-label divergence.
    expect(decline).toHaveTextContent(THIRD_PARTY_WARNING_DECLINE_LABEL);
    expect(decline).toHaveTextContent('Cancel');
    expect(decline.getAttribute('aria-label')).toBeNull();
    expect(acknowledge).toHaveTextContent(THIRD_PARTY_WARNING_ACKNOWLEDGE_LABEL);
    expect(acknowledge).toHaveTextContent('I understand, continue');
    expect(acknowledge.getAttribute('aria-label')).toBeNull();

    // Both controls are native buttons.
    expect(decline.tagName).toBe('BUTTON');
    expect(acknowledge.tagName).toBe('BUTTON');
    expect(decline).toHaveAttribute('type', 'button');
    expect(acknowledge).toHaveAttribute('type', 'button');
  });

  it('open context names the application in the body, title unchanged (F-14)', () => {
    renderDialog({ context: 'open', appName: 'QA3147 Valid' });

    expect(screen.getByTestId('third-party-warning-title').textContent).toBe(
      'Third-party apps are insecure',
    );
    expect(screen.getByTestId('third-party-warning-body').textContent).toBe(
      `QA3147 Valid is a third-party app. ${THIRD_PARTY_WARNING_BODY}`,
    );
  });

  it('open context with a blank or absent appName degrades to the bare body (never undefined)', () => {
    renderDialog({ context: 'open', appName: '   ' });
    const body = screen.getByTestId('third-party-warning-body');
    expect(body.textContent).toBe(THIRD_PARTY_WARNING_BODY);
    expect(body.textContent).not.toContain('undefined');
    cleanup();

    renderDialog({ context: 'open' });
    expect(screen.getByTestId('third-party-warning-body').textContent).toBe(
      THIRD_PARTY_WARNING_BODY,
    );
  });

  it('initial focus is the decline control, never the acknowledge control', async () => {
    renderDialog();
    const decline = screen.getByTestId('third-party-warning-decline');
    const acknowledge = screen.getByTestId('third-party-warning-acknowledge');

    await waitFor(() => expect(decline).toHaveFocus());
    expect(acknowledge).not.toHaveFocus();
  });
});

describe('#3463 ST-2 — explicit acknowledge vs decline/dismiss (F-3 / F-9)', () => {
  it('acknowledge runs ONLY from the explicit acknowledge control', async () => {
    const user = userEvent.setup();
    const { onAcknowledge, onDecline } = renderDialog();

    await user.click(screen.getByTestId('third-party-warning-acknowledge'));

    expect(onAcknowledge).toHaveBeenCalledTimes(1);
    expect(onDecline).not.toHaveBeenCalled();
  });

  it('the decline control calls onDecline only', async () => {
    const user = userEvent.setup();
    const { onAcknowledge, onDecline } = renderDialog();

    await user.click(screen.getByTestId('third-party-warning-decline'));

    expect(onDecline).toHaveBeenCalledTimes(1);
    expect(onAcknowledge).not.toHaveBeenCalled();
  });

  it('Escape dismisses through onDecline and never onAcknowledge', async () => {
    const user = userEvent.setup();
    const { onAcknowledge, onDecline } = renderDialog();

    await waitFor(() => expect(screen.getByTestId('third-party-warning-decline')).toHaveFocus());
    await user.keyboard('{Escape}');

    await waitFor(() => expect(onDecline).toHaveBeenCalledTimes(1));
    expect(onAcknowledge).not.toHaveBeenCalled();
  });

  it('backdrop/outside dismiss routes to onDecline and never onAcknowledge', async () => {
    const { onAcknowledge, onDecline } = renderDialog();

    // @zag-js/dialog defers the dismissable layer by a frame and then registers
    // its document pointerdown listener after a setTimeout(0). Poll the attempt
    // until the layer is live so the test is not timer-fragile under load.
    await waitFor(
      () => {
        const backdrop = document.querySelector('[data-part="backdrop"]') as HTMLElement | null;
        expect(backdrop).not.toBeNull();
        fireEvent.pointerDown(backdrop!);
        expect(onDecline).toHaveBeenCalled();
      },
      { timeout: 3000, interval: 25 },
    );
    expect(onAcknowledge).not.toHaveBeenCalled();
  });

  it('while busy both controls are disabled and Escape/backdrop are ignored', async () => {
    const user = userEvent.setup();
    const { onAcknowledge, onDecline } = renderDialog({ busy: true });

    const decline = screen.getByTestId('third-party-warning-decline');
    const acknowledge = screen.getByTestId('third-party-warning-acknowledge');
    expect(decline).toBeDisabled();
    expect(acknowledge).toBeDisabled();

    fireEvent.click(acknowledge);
    fireEvent.click(decline);
    expect(onAcknowledge).not.toHaveBeenCalled();
    expect(onDecline).not.toHaveBeenCalled();

    await user.keyboard('{Escape}');
    // Let the deferred dismissable layer mount before the backdrop attempt.
    await new Promise((resolve) => setTimeout(resolve, 150));
    const backdrop = document.querySelector('[data-part="backdrop"]') as HTMLElement | null;
    if (backdrop) {
      fireEvent.pointerDown(backdrop);
    }

    await waitFor(() => expect(onDecline).not.toHaveBeenCalled());
    expect(onAcknowledge).not.toHaveBeenCalled();
    // The dialog stays mounted (the parent never saw a decline).
    expect(screen.getByTestId('third-party-warning-dialog')).toBeInTheDocument();
  });
});

describe('#3463 ST-2 — presentation pins (A11Y-REDUCED-MOTION, target size, tokens only)', () => {
  const source = readFileSync(
    resolve(process.cwd(), 'src/shared/installed-apps/ThirdPartyWarningDialog.tsx'),
    'utf8',
  );

  it('neutralizes the dialog presence transition with _motionReduce', () => {
    expect(source).toContain("_motionReduce={{ transition: 'none', animation: 'none' }}");
  });

  it('sets 44px minimum target size on both controls', () => {
    expect(source).toContain('minH="44px"');
    expect(source).toContain('minW="44px"');
  });

  it('uses theme tokens / tint() only — no hex or rgba literals', () => {
    expect(source).not.toMatch(/#[0-9a-fA-F]{3}(?:[0-9a-fA-F]{3})?\b/);
    expect(source).not.toMatch(/rgba?\(/);
    expect(source).toContain("tint('var(--status-warning)', 10)");
  });

  it('carries the warning as text plus an aria-hidden glyph shape', () => {
    expect(screen.queryByTestId('third-party-warning-dialog')).toBeNull();
    renderDialog();
    expect(screen.getByTestId('third-party-warning-body').textContent).toContain(
      'insecure activity',
    );
    const icon = document.querySelector('[aria-hidden="true"]');
    expect(icon).not.toBeNull();
  });
});
