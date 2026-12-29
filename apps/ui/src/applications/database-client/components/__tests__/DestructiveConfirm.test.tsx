/**
 * DestructiveConfirm tests (Spec #2950, ST-5; R-5.3 UI; **Spec #3556 ST-5**
 * re-cut to the shared `SettingsDestructiveConfirm` adapter).
 *
 * Pins the migrated contract (QA Q-4 / Q-5 / Q-6, plan R-2.1–R-2.3):
 *   - ONE `role="alertdialog"` node (`aria-modal="true"`, `aria-labelledby`
 *     resolving to the title rendered as a non-heading `div`) and ZERO
 *     `role="dialog"` nodes;
 *   - the ONE `db-destructive-consequence` string carries the detected statement
 *     class word AND the full preview verbatim;
 *   - the three retired bespoke hooks `db-destructive-class`,
 *     `db-destructive-preview` and `db-destructive-backdrop` render ZERO nodes;
 *   - `db-destructive-ack` carries the pinned acknowledgement sentence and gates
 *     `db-destructive-run` (disabled until ticked, reset on every re-open);
 *   - it NEVER auto-confirms, confirms at most once, cancels without executing;
 *   - initial focus lands on Cancel and focus returns to `triggerRef` on the
 *     close (the primitive stays mounted across open → closed).
 */
import { useRef, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithChakra } from '@/shared/test-utils/renderWithChakra';
import { DESTRUCTIVE_ACK_LABEL, DestructiveConfirm } from '../DestructiveConfirm';
import type { DbConfirmationRequired } from '../../lib/types';

const confirmation: DbConfirmationRequired = {
  statementClass: 'destructive',
  statementHash: 'hash-123',
  preview: 'DELETE FROM users WHERE active = false',
};

/** The pinned consequence sentence (Copy appendix, verbatim). */
const CONSEQUENCE_SENTENCE =
  'This statement is classified destructive. Running it can modify or delete data and cannot be undone. Nothing runs until you confirm.';

afterEach(() => {
  cleanup();
});

/**
 * The real open → closed flow: a trigger button that captures itself as the
 * opening control and a parent that owns the confirmation state (the same shape
 * `QueryTabs` uses).
 */
const OpenCloseHarness: React.FC<{
  onConfirm: () => void;
  onCancel?: () => void;
  initial?: DbConfirmationRequired;
}> = ({ onConfirm, onCancel, initial }) => {
  const [pending, setPending] = useState<DbConfirmationRequired | null>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  return (
    <>
      <button
        type="button"
        data-testid="probe-run"
        ref={triggerRef}
        onClick={(event) => {
          triggerRef.current = event.currentTarget;
          setPending(initial ?? confirmation);
        }}
      >
        Run
      </button>
      <DestructiveConfirm
        confirmation={pending}
        onConfirm={onConfirm}
        onCancel={() => {
          onCancel?.();
          setPending(null);
        }}
        triggerRef={triggerRef}
      />
    </>
  );
};

describe('DestructiveConfirm — the shared alertdialog (R-2.1 / Q-4)', () => {
  it('renders nothing when there is no pending confirmation', () => {
    renderWithChakra(
      <DestructiveConfirm confirmation={null} onConfirm={() => {}} onCancel={() => {}} />,
    );
    expect(screen.queryByTestId('db-destructive-confirm')).toBeNull();
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('opens exactly ONE role=alertdialog with aria-modal and a non-heading title, and ZERO role=dialog', async () => {
    renderWithChakra(
      <DestructiveConfirm confirmation={confirmation} onConfirm={() => {}} onCancel={() => {}} />,
    );

    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveAttribute('data-testid', 'db-destructive-confirm');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(screen.queryAllByRole('dialog')).toHaveLength(0);
    expect(screen.getAllByRole('alertdialog')).toHaveLength(1);

    // aria-labelledby resolves to the title, which is a `div` — never a heading.
    const title = screen.getByTestId('db-destructive-title');
    expect(title.tagName).toBe('DIV');
    expect(title).toHaveTextContent('Confirm destructive statement');
    expect(dialog).toHaveAttribute('aria-labelledby', title.id);
    expect(document.getElementById(title.id)).toBe(title);
    expect(screen.queryByRole('heading', { name: 'Confirm destructive statement' })).toBeNull();
  });

  it('carries the class word AND the preview verbatim in the ONE consequence string (R-2.1)', async () => {
    renderWithChakra(
      <DestructiveConfirm confirmation={confirmation} onConfirm={() => {}} onCancel={() => {}} />,
    );

    await screen.findByRole('alertdialog');
    const consequence = screen.getByTestId('db-destructive-consequence');
    expect(consequence).toHaveTextContent(CONSEQUENCE_SENTENCE);
    expect(consequence).toHaveTextContent('Statement preview:');
    expect(consequence).toHaveTextContent('DELETE FROM users WHERE active = false');
  });

  it('renders the class word for EVERY statement class, and a long preview verbatim', async () => {
    const longPreview = Array.from({ length: 40 }, (_, i) => `DELETE FROM t${i}`).join('\n');
    for (const statementClass of ['read', 'write', 'ddl', 'destructive', 'unknown'] as const) {
      cleanup();
      renderWithChakra(
        <DestructiveConfirm
          confirmation={{
            statementClass,
            statementHash: `hash-${statementClass}`,
            preview: longPreview,
          }}
          onConfirm={() => {}}
          onCancel={() => {}}
        />,
      );
      await screen.findByRole('alertdialog');
      const consequence = screen.getByTestId('db-destructive-consequence');
      expect(consequence).toHaveTextContent(
        `This statement is classified ${statementClass}.`,
      );
      expect(consequence.textContent).toContain(longPreview);
    }
  });

  it('renders ZERO nodes for the retired bespoke hooks (class / preview / backdrop)', async () => {
    renderWithChakra(
      <DestructiveConfirm confirmation={confirmation} onConfirm={() => {}} onCancel={() => {}} />,
    );

    await screen.findByRole('alertdialog');
    expect(screen.queryByTestId('db-destructive-class')).toBeNull();
    expect(screen.queryByTestId('db-destructive-preview')).toBeNull();
    expect(screen.queryByTestId('db-destructive-backdrop')).toBeNull();
  });

  it('pins the acknowledgement sentence and the confirm / cancel labels', async () => {
    renderWithChakra(
      <DestructiveConfirm confirmation={confirmation} onConfirm={() => {}} onCancel={() => {}} />,
    );

    await screen.findByRole('alertdialog');
    expect(DESTRUCTIVE_ACK_LABEL).toBe(
      'I understand this statement changes data and cannot be undone',
    );
    expect(screen.getByTestId('db-destructive-ack')).toBeInTheDocument();
    expect(screen.getByText(DESTRUCTIVE_ACK_LABEL)).toBeInTheDocument();
    expect(screen.getByTestId('db-destructive-run')).toHaveTextContent('Run statement');
    expect(screen.getByTestId('db-destructive-cancel')).toHaveTextContent('Cancel');
    // The error host is wired as a testid only — the primitive renders none.
    expect(screen.queryByTestId('db-destructive-error')).toBeNull();
  });
});

describe('DestructiveConfirm — the acknowledgement gate + at-most-once (R-2.1 / R-2.3 / Q-4 / Q-6)', () => {
  it('never auto-confirms, and gates Run statement on the acknowledgement', async () => {
    const onConfirm = vi.fn();
    renderWithChakra(
      <DestructiveConfirm confirmation={confirmation} onConfirm={onConfirm} onCancel={() => {}} />,
    );

    await screen.findByRole('alertdialog');
    const ack = screen.getByTestId('db-destructive-ack');
    const run = screen.getByTestId('db-destructive-run');

    expect(onConfirm).not.toHaveBeenCalled();
    expect(ack).not.toBeChecked();
    expect(run).toBeDisabled();

    // A press before the acknowledgement does nothing at all.
    fireEvent.click(run);
    expect(onConfirm).not.toHaveBeenCalled();

    fireEvent.click(ack);
    await waitFor(() => expect(screen.getByTestId('db-destructive-run')).toBeEnabled());

    fireEvent.click(screen.getByTestId('db-destructive-run'));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onConfirm.mock.calls[0]).toHaveLength(0);
  });

  it('confirms at most once even when Run statement is double-activated', async () => {
    const onConfirm = vi.fn();
    renderWithChakra(
      <DestructiveConfirm confirmation={confirmation} onConfirm={onConfirm} onCancel={() => {}} />,
    );

    await screen.findByRole('alertdialog');
    fireEvent.click(screen.getByTestId('db-destructive-ack'));
    await waitFor(() => expect(screen.getByTestId('db-destructive-run')).toBeEnabled());

    const run = screen.getByTestId('db-destructive-run');
    fireEvent.click(run);
    fireEvent.click(run);
    fireEvent.click(run);

    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('cancels without executing anything', async () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    renderWithChakra(<OpenCloseHarness onConfirm={onConfirm} onCancel={onCancel} />);

    fireEvent.click(screen.getByTestId('probe-run'));
    await screen.findByRole('alertdialog');
    // Even with the acknowledgement ticked, Cancel performs nothing.
    fireEvent.click(screen.getByTestId('db-destructive-ack'));
    await waitFor(() => expect(screen.getByTestId('db-destructive-run')).toBeEnabled());
    fireEvent.click(screen.getByTestId('db-destructive-cancel'));

    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });
});

describe('DestructiveConfirm — focus contract (R-2.2 / Q-5)', () => {
  it('puts initial focus on the least-destructive action (Cancel)', async () => {
    renderWithChakra(
      <DestructiveConfirm confirmation={confirmation} onConfirm={() => {}} onCancel={() => {}} />,
    );
    await waitFor(() => expect(screen.getByTestId('db-destructive-cancel')).toHaveFocus());
  });

  it('returns focus to triggerRef on Cancel, resets the acknowledgement on re-open', async () => {
    const user = userEvent.setup();
    renderWithChakra(<OpenCloseHarness onConfirm={vi.fn()} />);

    const trigger = screen.getByTestId('probe-run');
    fireEvent.click(trigger);
    await screen.findByRole('alertdialog');
    await waitFor(() => expect(screen.getByTestId('db-destructive-cancel')).toHaveFocus());

    fireEvent.click(screen.getByTestId('db-destructive-ack'));
    await waitFor(() => expect(screen.getByTestId('db-destructive-run')).toBeEnabled());
    fireEvent.click(screen.getByTestId('db-destructive-cancel'));

    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    // The primitive stayed mounted across open → closed, so its focus-return
    // effect handed focus back to the captured trigger — never document.body.
    await waitFor(() => expect(trigger).toHaveFocus());
    expect(document.activeElement).not.toBe(document.body);

    // Re-open: the acknowledgement is reset unchecked and Run is disabled again.
    fireEvent.click(trigger);
    await screen.findByRole('alertdialog');
    await waitFor(() => expect(screen.getByTestId('db-destructive-ack')).not.toBeChecked());
    expect(screen.getByTestId('db-destructive-run')).toBeDisabled();
    await waitFor(() => expect(screen.getByTestId('db-destructive-cancel')).toHaveFocus());

    // Escape now CANCELS (the retired bespoke dialog blocked it) and performs
    // nothing; focus still returns to the trigger.
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    await waitFor(() => expect(trigger).toHaveFocus());
  });

  it('works with no triggerRef passed (local fallback ref) — cancel still closes', async () => {
    const onCancel = vi.fn();
    renderWithChakra(
      <DestructiveConfirm confirmation={confirmation} onConfirm={() => {}} onCancel={onCancel} />,
    );
    await screen.findByRole('alertdialog');
    fireEvent.click(screen.getByTestId('db-destructive-cancel'));
    await waitFor(() => expect(onCancel).toHaveBeenCalledTimes(1));
  });
});
