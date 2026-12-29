/**
 * Spec #3471 ST-2 — shared Settings section primitives unit suite.
 *
 * Covers the QA Plan rows bound to ST-2:
 *  - REQ-6.1 / REQ-1.4 (module side): every Names Block component + prop
 *    interface is exported from `SettingsSectionPrimitives.tsx` with its exact
 *    default testids;
 *  - REQ-2.1: `SettingsAdvancedDisclosure` collapsed by default, inline reveal
 *    on activation, `aria-expanded` / `aria-controls`, single level, defaults;
 *  - REQ-2.2: `SettingsResetButton` direct vs confirmed reset, initial focus on
 *    Cancel, focus return to trigger, single `onReset`, `disabled`, Esc/Cancel
 *    discard nothing, keyboard activation;
 *  - REQ-2.3: `SettingsSettingRow` / `SettingsControlField` error (`role="alert"`
 *    + default testid) / feedback (`role="status"` + default testid) / anchor
 *    hook (`data-testid` + `tabIndex=-1` on the root);
 *  - REQ-2.6 (harness half): an injected failure string renders as the alert at
 *    the failing control;
 *  - A11Y-REDUCED-MOTION (static/unit pin): every animated node in the module
 *    carries `_motionReduce` and its transition/animation is suppressed.
 */

import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, screen, waitFor, within, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithChakra } from '@/shared/test-utils/renderWithChakra';
import * as Primitives from '../SettingsSectionPrimitives';
import {
  SETTINGS_SECTION_RESET_LABEL,
  SettingsAdvancedDisclosure,
  SettingsControlField,
  SettingsDestructiveConfirm,
  SettingsResetButton,
  SettingsSectionGroup,
  SettingsSectionHeader,
  SettingsSettingRow,
} from '../SettingsSectionPrimitives';

const PRIMITIVES_SOURCE = readFileSync(
  resolve(process.cwd(), 'src/applications/settings-app/components/SettingsSectionPrimitives.tsx'),
  'utf8',
);

afterEach(() => {
  cleanup();
});

// ── Names Block exports (REQ-6.1 / REQ-1.4) ──────────────────────────────────

describe('#3471 ST-2 — SettingsSectionPrimitives Names Block exports (REQ-6.1)', () => {
  it('exposes every Names Block component as a runtime export', () => {
    expect(typeof Primitives.SettingsSectionHeader).toBe('function');
    expect(typeof Primitives.SettingsSectionGroup).toBe('function');
    expect(typeof Primitives.SettingsSettingRow).toBe('function');
    expect(typeof Primitives.SettingsControlField).toBe('function');
    expect(typeof Primitives.SettingsAdvancedDisclosure).toBe('function');
    expect(typeof Primitives.SettingsResetButton).toBe('function');
    expect(typeof Primitives.SettingsDestructiveConfirm).toBe('function');
    expect(Primitives.SETTINGS_SECTION_RESET_LABEL).toBe('Reset section to defaults');
  });

  it('declares every Names Block prop interface with its exact spelling', () => {
    for (const name of [
      'SettingsSectionHeaderProps',
      'SettingsSectionGroupProps',
      'SettingsSettingRowProps',
      'SettingsControlFieldProps',
      'SettingsAdvancedDisclosureProps',
      'SettingsResetButtonProps',
      'SettingsDestructiveConfirmProps',
    ]) {
      expect(PRIMITIVES_SOURCE, `missing interface ${name}`).toContain(`export interface ${name}`);
    }
  });

  it('consumes the ST-1 anchor hook on the row and field roots', () => {
    expect(PRIMITIVES_SOURCE).toContain('settingsAnchorAttributes');
    expect(PRIMITIVES_SOURCE).toContain('extends SettingsAnchorProps');
    const spreads = PRIMITIVES_SOURCE.match(/\.\.\.settingsAnchorAttributes\(anchorTestId\)/g) ?? [];
    expect(spreads.length).toBe(2);
  });

  it('keeps the heading scale to h2 + h3 only, non-decreasing in source order', () => {
    expect(PRIMITIVES_SOURCE.match(/as="h[1-6]"/g)).toEqual(['as="h2"', 'as="h3"']);
    expect(PRIMITIVES_SOURCE.indexOf('as="h2"')).toBeLessThan(PRIMITIVES_SOURCE.indexOf('as="h3"'));
  });
});

// ── SettingsSectionHeader ────────────────────────────────────────────────────

describe('#3471 ST-2 — SettingsSectionHeader', () => {
  it('renders the content-mode h2 with the default title/description testids', () => {
    renderWithChakra(<SettingsSectionHeader title="Credits" description="Licences and notices" />);

    const title = screen.getByTestId('settings-section-title');
    expect(title.tagName).toBe('H2');
    expect(title).toHaveTextContent('Credits');
    const description = screen.getByTestId('settings-section-description');
    expect(description).toHaveTextContent('Licences and notices');
    expect(document.querySelectorAll('h1')).toHaveLength(0);
  });

  it('honours titleTestId / descriptionTestId overrides and omits an absent description', () => {
    renderWithChakra(
      <SettingsSectionHeader
        title="Apps"
        titleTestId="custom-title"
        descriptionTestId="custom-description"
      />,
    );
    expect(screen.getByTestId('custom-title')).toHaveTextContent('Apps');
    expect(screen.queryByTestId('custom-description')).toBeNull();
    expect(screen.queryByTestId('settings-section-description')).toBeNull();
  });

  it('description-only variant renders NO heading element and only the description', () => {
    const { container } = renderWithChakra(
      <SettingsSectionHeader
        title="Appearance"
        description="Theme and colours"
        variant="description-only"
      />,
    );
    expect(screen.queryByRole('heading')).toBeNull();
    expect(container.querySelector('h1, h2, h3, h4, h5, h6')).toBeNull();
    expect(screen.getByTestId('settings-section-description')).toHaveTextContent('Theme and colours');
    expect(screen.queryByTestId('settings-section-title')).toBeNull();
  });

  it('description-only variant without a description renders nothing (no empty node)', () => {
    const { container } = renderWithChakra(
      <SettingsSectionHeader title="Appearance" variant="description-only" />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});

// ── SettingsSectionGroup ─────────────────────────────────────────────────────

describe('#3471 ST-2 — SettingsSectionGroup', () => {
  it('renders an h3 heading, optional description and children with custom testids', () => {
    renderWithChakra(
      <SettingsSectionGroup
        title="Trademarks"
        description="Notices"
        testId="group-trademarks"
        headingTestId="group-trademarks-heading"
        descriptionTestId="group-trademarks-description"
      >
        <p data-testid="group-body">Body</p>
      </SettingsSectionGroup>,
    );
    const root = screen.getByTestId('group-trademarks');
    const heading = screen.getByTestId('group-trademarks-heading');
    expect(heading.tagName).toBe('H3');
    expect(heading).toHaveTextContent('Trademarks');
    expect(screen.getByTestId('group-trademarks-description')).toHaveTextContent('Notices');
    expect(within(root).getByTestId('group-body')).toBeInTheDocument();
  });

  it('omits the description node when no description is supplied', () => {
    renderWithChakra(
      <SettingsSectionGroup title="Design references" testId="group-design">
        <span>Body</span>
      </SettingsSectionGroup>,
    );
    expect(screen.getByTestId('group-design').querySelector('p')).toBeNull();
  });
});

// ── SettingsSettingRow (REQ-2.3) ─────────────────────────────────────────────

describe('#3471 ST-2 — SettingsSettingRow error / feedback / anchor (REQ-2.3)', () => {
  it('renders label, description, control and trailing reset with no error/feedback node', () => {
    renderWithChakra(
      <SettingsSettingRow
        label="Theme"
        description="Choose the interface theme"
        testId="row-theme"
        controlTestId="row-theme-control"
        reset={<button type="button" data-testid="row-reset-probe">reset</button>}
      >
        <input data-testid="row-control-probe" />
      </SettingsSettingRow>,
    );
    expect(screen.getByText('Theme')).toBeInTheDocument();
    expect(screen.getByText('Choose the interface theme')).toBeInTheDocument();
    const root = screen.getByTestId('row-theme');
    expect(root).not.toHaveAttribute('tabindex');
    const cluster = screen.getByTestId('row-theme-control');
    expect(within(cluster).getByTestId('row-control-probe')).toBeInTheDocument();
    expect(within(cluster).getByTestId('row-reset-probe')).toBeInTheDocument();
    // The reset sits AFTER the control inside the trailing cluster.
    const control = screen.getByTestId('row-control-probe');
    const reset = screen.getByTestId('row-reset-probe');
    expect(control.compareDocumentPosition(reset) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByTestId('settings-setting-error')).toBeNull();
    expect(screen.queryByTestId('settings-setting-feedback')).toBeNull();
  });

  it('renders a non-empty error as role="alert" with the default testid', () => {
    renderWithChakra(
      <SettingsSettingRow label="Theme" error="boom">
        <input />
      </SettingsSettingRow>,
    );
    const error = screen.getByTestId('settings-setting-error');
    expect(error).toHaveAttribute('role', 'alert');
    expect(error).toHaveTextContent('boom');
  });

  it('renders feedback as role="status" with the default testid, and honours overrides', () => {
    renderWithChakra(
      <SettingsSettingRow
        label="Theme"
        feedback="Saved"
        errorTestId="custom-error"
        feedbackTestId="custom-feedback"
      >
        <input />
      </SettingsSettingRow>,
    );
    const feedback = screen.getByTestId('custom-feedback');
    expect(feedback).toHaveAttribute('role', 'status');
    expect(feedback).toHaveTextContent('Saved');
    expect(screen.queryByTestId('custom-error')).toBeNull();
  });

  it('error takes precedence over feedback (one line at a time)', () => {
    renderWithChakra(
      <SettingsSettingRow label="Theme" error="boom" feedback="Saved">
        <input />
      </SettingsSettingRow>,
    );
    const error = screen.getByTestId('settings-setting-error');
    expect(error).toHaveAttribute('role', 'alert');
    expect(screen.queryByTestId('settings-setting-feedback')).toBeNull();
  });

  it('anchors the root with data-testid + tabIndex=-1 via settingsAnchorAttributes', () => {
    renderWithChakra(
      <SettingsSettingRow label="Theme" testId="row-theme" anchorTestId="settings-anchor-probe">
        <input />
      </SettingsSettingRow>,
    );
    const root = screen.getByTestId('settings-anchor-probe');
    expect(root).toHaveAttribute('tabindex', '-1');
    // The anchor wins the root's data-testid (spread AFTER data-testid={testId}).
    expect(screen.queryByTestId('row-theme')).toBeNull();
  });

  it('honours errorTestId override on the error line', () => {
    renderWithChakra(
      <SettingsSettingRow label="Theme" error="boom" errorTestId="row-error-custom">
        <input />
      </SettingsSettingRow>,
    );
    expect(screen.getByTestId('row-error-custom')).toHaveAttribute('role', 'alert');
    expect(screen.queryByTestId('settings-setting-error')).toBeNull();
  });
});

// ── SettingsControlField (REQ-2.3) ───────────────────────────────────────────

describe('#3471 ST-2 — SettingsControlField error / feedback / anchor (REQ-2.3)', () => {
  it('renders the label, required word, description, control and optional lines', () => {
    renderWithChakra(
      <SettingsControlField
        label="Port"
        required
        description="Local database port"
        testId="field-port"
        controlTestId="field-port-control"
      >
        <input data-testid="field-port-input" />
      </SettingsControlField>,
    );
    expect(screen.getByText('Port')).toBeInTheDocument();
    expect(screen.getByText('(required)')).toBeInTheDocument();
    expect(screen.getByText('Local database port')).toBeInTheDocument();
    expect(screen.getByTestId('field-port')).toBeInTheDocument();
    expect(within(screen.getByTestId('field-port-control')).getByTestId('field-port-input')).toBeInTheDocument();
    expect(screen.queryByTestId('settings-setting-error')).toBeNull();
    expect(screen.queryByTestId('settings-setting-feedback')).toBeNull();
  });

  it('renders error first (role="alert") then feedback (role="status") when both are supplied', () => {
    renderWithChakra(
      <SettingsControlField label="Port" error="boom" feedback="Saved">
        <input />
      </SettingsControlField>,
    );
    const error = screen.getByTestId('settings-setting-error');
    const feedback = screen.getByTestId('settings-setting-feedback');
    expect(error).toHaveAttribute('role', 'alert');
    expect(error).toHaveTextContent('boom');
    expect(feedback).toHaveAttribute('role', 'status');
    expect(feedback).toHaveTextContent('Saved');
    expect(
      error.compareDocumentPosition(feedback) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('honours errorTestId / feedbackTestId overrides', () => {
    renderWithChakra(
      <SettingsControlField
        label="Port"
        error="boom"
        feedback="Saved"
        errorTestId="field-error-custom"
        feedbackTestId="field-feedback-custom"
      >
        <input />
      </SettingsControlField>,
    );
    expect(screen.getByTestId('field-error-custom')).toHaveAttribute('role', 'alert');
    expect(screen.getByTestId('field-feedback-custom')).toHaveAttribute('role', 'status');
    expect(screen.queryByTestId('settings-setting-error')).toBeNull();
    expect(screen.queryByTestId('settings-setting-feedback')).toBeNull();
  });

  it('anchors the root with data-testid + tabIndex=-1 via settingsAnchorAttributes', () => {
    renderWithChakra(
      <SettingsControlField label="Port" testId="field-port" anchorTestId="settings-anchor-probe">
        <input />
      </SettingsControlField>,
    );
    const root = screen.getByTestId('settings-anchor-probe');
    expect(root).toHaveAttribute('tabindex', '-1');
    expect(screen.queryByTestId('field-port')).toBeNull();
  });

  it('renders a failed-write error string at the failing control (REQ-2.6 harness)', () => {
    // A settingsService failure resolves { ok: false, error: 'boom' }; the section
    // passes that string to the field primitive.
    const writeResult: { ok: boolean; error?: string } = { ok: false, error: 'boom' };
    renderWithChakra(
      <SettingsControlField label="Port" error={writeResult.ok ? undefined : writeResult.error}>
        <input />
      </SettingsControlField>,
    );
    expect(screen.getByTestId('settings-setting-error')).toHaveAttribute('role', 'alert');
    expect(screen.getByTestId('settings-setting-error')).toHaveTextContent('boom');
  });
});

// ── SettingsAdvancedDisclosure (REQ-2.1) ─────────────────────────────────────

describe('#3471 ST-2 — SettingsAdvancedDisclosure (REQ-2.1)', () => {
  it('is collapsed by default: aria-expanded=false, aria-controls resolving to the content, children hidden', () => {
    renderWithChakra(
      <SettingsAdvancedDisclosure>
        <p data-testid="advanced-child">Hidden advanced option</p>
      </SettingsAdvancedDisclosure>,
    );
    const root = screen.getByTestId('settings-advanced-disclosure');
    const trigger = screen.getByTestId('settings-advanced-trigger');
    const content = screen.getByTestId('settings-advanced-content');
    expect(root).toBeInTheDocument();
    expect(trigger).toHaveTextContent('Advanced');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    const controls = trigger.getAttribute('aria-controls');
    expect(controls).toBeTruthy();
    expect(document.getElementById(controls!)).toBe(content);
    expect(content).toHaveAttribute('hidden');
    expect(screen.getByTestId('advanced-child')).toBeInTheDocument();
    // Single level: exactly one disclosure trigger in the default render.
    expect(screen.getAllByTestId('settings-advanced-trigger')).toHaveLength(1);
  });

  it('reveals children inline on activation and keeps the trigger in place', async () => {
    const user = userEvent.setup();
    renderWithChakra(
      <SettingsAdvancedDisclosure>
        <p data-testid="advanced-child">Advanced option</p>
      </SettingsAdvancedDisclosure>,
    );
    const trigger = screen.getByTestId('settings-advanced-trigger');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');

    await user.click(trigger);

    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(trigger).toHaveFocus();
    const content = screen.getByTestId('settings-advanced-content');
    expect(content).not.toHaveAttribute('hidden');
    expect(screen.getByTestId('advanced-child')).toBeVisible();
    expect(content).toContainElement(screen.getByTestId('advanced-child'));
    expect(document.getElementById(trigger.getAttribute('aria-controls')!)).toBe(content);
  });

  it('supports defaultOpen, label/description and custom testids', () => {
    renderWithChakra(
      <SettingsAdvancedDisclosure
        label="Layout editor"
        description="Opens the zone editor"
        defaultOpen
        testId="custom-disclosure"
        triggerTestId="custom-trigger"
        contentTestId="custom-content"
      >
        <span>Body</span>
      </SettingsAdvancedDisclosure>,
    );
    expect(screen.getByTestId('custom-disclosure')).toBeInTheDocument();
    const trigger = screen.getByTestId('custom-trigger');
    expect(trigger).toHaveTextContent('Layout editor');
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByTestId('custom-content')).not.toHaveAttribute('hidden');
    // The description stays visible outside the trigger.
    expect(screen.getByText('Opens the zone editor')).toBeInTheDocument();
  });
});

// ── SettingsResetButton (REQ-2.2) ────────────────────────────────────────────

describe('#3471 ST-2 — SettingsResetButton (REQ-2.2)', () => {
  it('without confirmLabel calls onReset exactly once on activation and opens no dialog', async () => {
    const user = userEvent.setup();
    const onReset = vi.fn();
    renderWithChakra(<SettingsResetButton label="Reset to default" onReset={onReset} />);

    const trigger = screen.getByTestId('settings-reset-button');
    expect(trigger.tagName).toBe('BUTTON');
    expect(trigger).toHaveAttribute('aria-label', 'Reset to default');
    expect(trigger).toHaveAttribute('title', 'Reset to default');

    await user.click(trigger);

    expect(onReset).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('without confirmLabel responds to keyboard activation (Enter)', async () => {
    const user = userEvent.setup();
    const onReset = vi.fn();
    renderWithChakra(<SettingsResetButton label="Reset to default" onReset={onReset} />);
    const trigger = screen.getByTestId('settings-reset-button');
    trigger.focus();
    await user.keyboard('{Enter}');
    expect(onReset).toHaveBeenCalledTimes(1);
  });

  it('with confirmLabel opens an alertdialog, focuses Cancel first, and does NOT reset yet', async () => {
    const user = userEvent.setup();
    const onReset = vi.fn();
    renderWithChakra(
      <SettingsResetButton
        label="Reset to default"
        onReset={onReset}
        confirmLabel="Reset"
        confirmMessage="Resets this setting to its default value."
      />,
    );

    await user.click(screen.getByTestId('settings-reset-button'));

    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toBeInTheDocument();
    expect(onReset).not.toHaveBeenCalled();
    expect(screen.getByText('Resets this setting to its default value.')).toBeInTheDocument();

    const cancel = screen.getByTestId('settings-reset-cancel');
    await waitFor(() => expect(cancel).toHaveFocus());
  });

  it('confirm invokes onReset exactly once, closes the dialog, and returns focus to the trigger', async () => {
    const user = userEvent.setup();
    const onReset = vi.fn();
    renderWithChakra(
      <SettingsResetButton
        label="Reset to default"
        onReset={onReset}
        confirmLabel="Reset"
        confirmMessage="Resets this setting."
      />,
    );

    const trigger = screen.getByTestId('settings-reset-button');
    await user.click(trigger);
    const confirm = await screen.findByTestId('settings-reset-confirm');

    await user.click(confirm);

    expect(onReset).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    await waitFor(() => expect(trigger).toHaveFocus());
  });

  it('a double activation of the confirm button still invokes onReset exactly once', async () => {
    const user = userEvent.setup();
    const onReset = vi.fn();
    renderWithChakra(
      <SettingsResetButton
        label="Reset to default"
        onReset={onReset}
        confirmLabel="Reset"
        confirmMessage="Resets this setting."
      />,
    );

    await user.click(screen.getByTestId('settings-reset-button'));
    const confirm = await screen.findByTestId('settings-reset-confirm');
    fireEvent.click(confirm);
    fireEvent.click(confirm);

    expect(onReset).toHaveBeenCalledTimes(1);
  });

  it('Cancel closes without resetting and returns focus to the trigger', async () => {
    const user = userEvent.setup();
    const onReset = vi.fn();
    renderWithChakra(
      <SettingsResetButton
        label="Reset to default"
        onReset={onReset}
        confirmLabel="Reset"
        confirmMessage="Resets this setting."
      />,
    );

    const trigger = screen.getByTestId('settings-reset-button');
    await user.click(trigger);
    const cancel = await screen.findByTestId('settings-reset-cancel');
    await waitFor(() => expect(cancel).toHaveFocus());

    await user.click(cancel);

    expect(onReset).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    await waitFor(() => expect(trigger).toHaveFocus());
  });

  it('Escape closes the confirmation without resetting, discarding nothing', async () => {
    const user = userEvent.setup();
    const onReset = vi.fn();
    renderWithChakra(
      <SettingsResetButton
        label="Reset to default"
        onReset={onReset}
        confirmLabel="Reset"
        confirmMessage="Resets this setting."
      />,
    );

    const trigger = screen.getByTestId('settings-reset-button');
    await user.click(trigger);
    const cancel = await screen.findByTestId('settings-reset-cancel');
    await waitFor(() => expect(cancel).toHaveFocus());

    await user.keyboard('{Escape}');

    expect(onReset).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  });

  it('disabled prevents activation (direct and confirmed)', async () => {
    const user = userEvent.setup();
    const onResetDirect = vi.fn();
    const onResetConfirmed = vi.fn();
    renderWithChakra(
      <>
        <SettingsResetButton label="Reset direct" onReset={onResetDirect} disabled />
        <SettingsResetButton
          label="Reset confirmed"
          onReset={onResetConfirmed}
          confirmLabel="Reset"
          disabled
          testId="settings-reset-button-confirmed"
        />
      </>,
    );

    const direct = screen.getByTestId('settings-reset-button');
    const confirmed = screen.getByTestId('settings-reset-button-confirmed');
    expect(direct).toBeDisabled();
    expect(confirmed).toBeDisabled();

    await user.click(direct);
    await user.click(confirmed);

    expect(onResetDirect).not.toHaveBeenCalled();
    expect(onResetConfirmed).not.toHaveBeenCalled();
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('honours custom testid overrides for trigger, cancel and confirm', async () => {
    const user = userEvent.setup();
    renderWithChakra(
      <SettingsResetButton
        label="Reset to default"
        onReset={vi.fn()}
        confirmLabel="Reset"
        confirmMessage="Resets this setting."
        testId="custom-reset-trigger"
        confirmCancelTestId="custom-reset-cancel"
        confirmTestId="custom-reset-confirm"
      />,
    );
    await user.click(screen.getByTestId('custom-reset-trigger'));
    expect(await screen.findByTestId('custom-reset-cancel')).toBeInTheDocument();
    expect(screen.getByTestId('custom-reset-confirm')).toBeInTheDocument();
  });
});

// ── SettingsResetButton extensions (#3488 ST-1) ──────────────────────────────

describe('#3488 ST-1 — SettingsResetButton text variant and acknowledgement gate', () => {
  it('variant="text" renders a labelled outline button whose visible label is its accessible name', async () => {
    const user = userEvent.setup();
    const onReset = vi.fn();
    renderWithChakra(
      <SettingsResetButton
        label={SETTINGS_SECTION_RESET_LABEL}
        onReset={onReset}
        variant="text"
        testId="theme-reset-defaults"
      />,
    );

    const trigger = screen.getByTestId('theme-reset-defaults');
    expect(trigger.tagName).toBe('BUTTON');
    expect(trigger).toHaveTextContent('Reset section to defaults');
    expect(trigger).not.toHaveAttribute('aria-label');

    await user.click(trigger);
    expect(onReset).toHaveBeenCalledTimes(1);
  });

  it('acknowledgeLabel gates the confirm: unchecked on open, disabled until checked, reset on re-open', async () => {
    const user = userEvent.setup();
    const onReset = vi.fn();
    renderWithChakra(
      <SettingsResetButton
        label="Reset section"
        onReset={onReset}
        confirmLabel="Reset section"
        confirmMessage="This restores the defaults."
        acknowledgeLabel="I understand this cannot be undone."
      />,
    );

    const trigger = screen.getByTestId('settings-reset-button');
    await user.click(trigger);

    const confirm = await screen.findByTestId('settings-reset-confirm');
    const ack = screen.getByTestId('settings-reset-ack');
    expect(ack).not.toBeChecked();
    expect(confirm).toBeDisabled();
    expect(screen.getByTestId('settings-reset-dialog')).toHaveAttribute('aria-modal', 'true');

    // An unacknowledged confirm performs nothing.
    fireEvent.click(confirm);
    expect(onReset).not.toHaveBeenCalled();

    fireEvent.click(ack);
    await waitFor(() => expect(confirm).not.toBeDisabled());
    expect(ack).toBeChecked();

    await user.click(confirm);
    expect(onReset).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());

    // Re-open: the acknowledgement is reset and the confirm is gated again.
    await user.click(trigger);
    const reConfirm = await screen.findByTestId('settings-reset-confirm');
    await waitFor(() => expect(screen.getByTestId('settings-reset-ack')).not.toBeChecked());
    expect(reConfirm).toBeDisabled();
  });

  it('honours confirmDialogTestId and confirmAckTestId overrides', async () => {
    const user = userEvent.setup();
    renderWithChakra(
      <SettingsResetButton
        label="Reset section"
        onReset={vi.fn()}
        confirmLabel="Reset section"
        acknowledgeLabel="I understand."
        confirmDialogTestId="custom-reset-dialog"
        confirmAckTestId="custom-reset-ack"
      />,
    );

    await user.click(screen.getByTestId('settings-reset-button'));
    expect(await screen.findByTestId('custom-reset-dialog')).toBeInTheDocument();
    expect(screen.getByTestId('custom-reset-ack')).toBeInTheDocument();
    expect(screen.queryByTestId('settings-reset-dialog')).toBeNull();
    expect(screen.queryByTestId('settings-reset-ack')).toBeNull();
  });

  it('returns focus to the section h2 when the reset trigger is disconnected on close', async () => {
    const user = userEvent.setup();
    const onReset = vi.fn();
    renderWithChakra(
      <>
        <h2 tabIndex={-1}>Database</h2>
        <SettingsResetButton
          label="Reset to default"
          onReset={onReset}
          confirmLabel="Reset"
          confirmMessage="Resets this setting."
        />
      </>,
    );

    const trigger = screen.getByTestId('settings-reset-button');
    await user.click(trigger);
    const cancel = await screen.findByTestId('settings-reset-cancel');
    await waitFor(() => expect(cancel).toHaveFocus());

    // Simulate the trigger being disconnected from the document at close time.
    Object.defineProperty(trigger, 'isConnected', { configurable: true, get: () => false });
    await user.click(cancel);

    expect(onReset).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    await waitFor(() => expect(screen.getByRole('heading', { level: 2 })).toHaveFocus());
  });
});

// ── SettingsDestructiveConfirm (#3488 ST-1) ──────────────────────────────────

interface DestructiveHarnessProps {
  readonly acknowledgeLabel?: string;
  readonly error?: string;
  readonly busy?: boolean;
  readonly cancelLabel?: string;
  readonly customTestIds?: boolean;
  readonly stayOpenOnConfirm?: boolean;
  readonly onConfirm?: () => void;
  readonly onCancel?: () => void;
}

const DestructiveHarness: React.FC<DestructiveHarnessProps> = ({
  acknowledgeLabel,
  error,
  busy,
  cancelLabel,
  customTestIds = false,
  stayOpenOnConfirm = false,
  onConfirm,
  onCancel,
}) => {
  const [open, setOpen] = React.useState(false);
  const triggerRef = React.useRef<HTMLButtonElement | null>(null);
  return (
    <>
      <h2 tabIndex={-1}>Database</h2>
      <button
        ref={triggerRef}
        type="button"
        data-testid="open-destructive-confirm"
        onClick={() => setOpen(true)}
      >
        Reset database…
      </button>
      <SettingsDestructiveConfirm
        open={open}
        title="Reset the database?"
        consequence="This permanently deletes all stored data. This action cannot be undone."
        acknowledgeLabel={acknowledgeLabel}
        confirmLabel="Reset database"
        cancelLabel={cancelLabel}
        onConfirm={() => {
          onConfirm?.();
          if (!stayOpenOnConfirm) setOpen(false);
        }}
        onCancel={() => {
          onCancel?.();
          setOpen(false);
        }}
        triggerRef={triggerRef}
        busy={busy}
        error={error}
        testId={customTestIds ? 'custom-destructive' : undefined}
        titleTestId={customTestIds ? 'custom-destructive-title' : undefined}
        consequenceTestId={customTestIds ? 'custom-destructive-consequence' : undefined}
        ackTestId={customTestIds ? 'custom-destructive-ack' : undefined}
        cancelTestId={customTestIds ? 'custom-destructive-cancel' : undefined}
        confirmTestId={customTestIds ? 'custom-destructive-confirm' : undefined}
        errorTestId={customTestIds ? 'custom-destructive-error' : undefined}
      />
    </>
  );
};

describe('#3488 ST-1 — SettingsDestructiveConfirm (R-2.1, R-2.2, R-2.3, R-2.4)', () => {
  it('renders nothing while closed', () => {
    renderWithChakra(<DestructiveHarness />);
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.queryByTestId('settings-destructive-confirm')).toBeNull();
  });

  it('opens an alertdialog with aria-modal, labelled title (never a heading), consequence and Cancel initial focus', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    renderWithChakra(<DestructiveHarness onConfirm={onConfirm} />);

    await user.click(screen.getByTestId('open-destructive-confirm'));

    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(screen.getByTestId('settings-destructive-confirm')).toBe(dialog);

    const title = screen.getByTestId('settings-destructive-title');
    expect(title).toHaveTextContent('Reset the database?');
    expect(title.tagName).not.toMatch(/^H[1-6]$/);
    expect(dialog).toHaveAttribute('aria-labelledby', title.id);
    expect(dialog.querySelector('h1, h2, h3, h4, h5, h6')).toBeNull();
    expect(screen.getByTestId('settings-destructive-consequence')).toHaveTextContent(
      'This permanently deletes all stored data. This action cannot be undone.',
    );
    expect(screen.getByTestId('settings-destructive-cancel')).toHaveTextContent('Cancel');
    expect(screen.getByTestId('settings-destructive-confirm-run')).toHaveTextContent('Reset database');
    expect(screen.queryByTestId('settings-destructive-ack')).toBeNull();
    expect(screen.queryByTestId('settings-destructive-error')).toBeNull();

    const cancel = screen.getByTestId('settings-destructive-cancel');
    await waitFor(() => expect(cancel).toHaveFocus());
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('confirm calls onConfirm once, closes, and returns focus to the opening trigger', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    renderWithChakra(<DestructiveHarness onConfirm={onConfirm} />);

    const trigger = screen.getByTestId('open-destructive-confirm');
    await user.click(trigger);
    const confirm = await screen.findByTestId('settings-destructive-confirm-run');
    expect(confirm).not.toBeDisabled();

    await user.click(confirm);

    expect(onConfirm).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    await waitFor(() => expect(trigger).toHaveFocus());
  });

  it('a double activation of confirm calls onConfirm at most once', async () => {
    const onConfirm = vi.fn();
    renderWithChakra(<DestructiveHarness onConfirm={onConfirm} stayOpenOnConfirm />);

    await userEvent.setup().click(screen.getByTestId('open-destructive-confirm'));
    const confirm = await screen.findByTestId('settings-destructive-confirm-run');
    fireEvent.click(confirm);
    fireEvent.click(confirm);

    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('acknowledgement gates confirm for irreversible actions and resets on every re-open', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    renderWithChakra(
      <DestructiveHarness
        acknowledgeLabel="I understand all data will be deleted."
        onConfirm={onConfirm}
      />,
    );

    const trigger = screen.getByTestId('open-destructive-confirm');
    await user.click(trigger);

    const confirm = await screen.findByTestId('settings-destructive-confirm-run');
    const ack = screen.getByTestId('settings-destructive-ack');
    expect(ack).not.toBeChecked();
    expect(confirm).toBeDisabled();
    expect(screen.getByText('I understand all data will be deleted.')).toBeInTheDocument();

    fireEvent.click(confirm);
    expect(onConfirm).not.toHaveBeenCalled();

    fireEvent.click(ack);
    await waitFor(() => expect(confirm).not.toBeDisabled());
    expect(ack).toBeChecked();

    await user.click(confirm);
    expect(onConfirm).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());

    await user.click(trigger);
    await waitFor(() => expect(screen.getByTestId('settings-destructive-ack')).not.toBeChecked());
    expect(screen.getByTestId('settings-destructive-confirm-run')).toBeDisabled();
  });

  it('Cancel calls onCancel only, performs nothing and returns focus to the trigger', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    renderWithChakra(<DestructiveHarness onConfirm={onConfirm} onCancel={onCancel} />);

    const trigger = screen.getByTestId('open-destructive-confirm');
    await user.click(trigger);
    const cancel = await screen.findByTestId('settings-destructive-cancel');
    await waitFor(() => expect(cancel).toHaveFocus());

    await user.click(cancel);

    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    await waitFor(() => expect(trigger).toHaveFocus());
  });

  it('Escape calls onCancel only, performs nothing and closes the dialog', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    renderWithChakra(<DestructiveHarness onConfirm={onConfirm} onCancel={onCancel} />);

    const trigger = screen.getByTestId('open-destructive-confirm');
    await user.click(trigger);
    await waitFor(() => expect(screen.getByTestId('settings-destructive-cancel')).toHaveFocus());

    await user.keyboard('{Escape}');

    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    await waitFor(() => expect(trigger).toHaveFocus());
  });

  it('busy disables both actions, suppresses dismissal and keeps the confirm label beside progress', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    const { rerender } = renderWithChakra(
      <DestructiveHarness onConfirm={onConfirm} onCancel={onCancel} />,
    );

    await user.click(screen.getByTestId('open-destructive-confirm'));
    const cancel = await screen.findByTestId('settings-destructive-cancel');
    await waitFor(() => expect(cancel).toHaveFocus());

    rerender(<DestructiveHarness onConfirm={onConfirm} onCancel={onCancel} busy />);

    const busyCancel = screen.getByTestId('settings-destructive-cancel');
    const busyConfirm = screen.getByTestId('settings-destructive-confirm-run');
    expect(busyCancel).toBeDisabled();
    expect(busyConfirm).toBeDisabled();
    expect(busyConfirm).toHaveTextContent('Reset database');

    await user.keyboard('{Escape}');
    fireEvent.click(busyConfirm);
    fireEvent.click(busyCancel);

    expect(onCancel).not.toHaveBeenCalled();
    expect(onConfirm).not.toHaveBeenCalled();
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
  });

  it('renders a non-empty error as an inline verbatim role="alert" line and omits it when empty', async () => {
    const user = userEvent.setup();
    const { rerender } = renderWithChakra(
      <DestructiveHarness error="Couldn't reset the database: boom" stayOpenOnConfirm />,
    );

    await user.click(screen.getByTestId('open-destructive-confirm'));
    const error = await screen.findByTestId('settings-destructive-error');
    expect(error).toHaveAttribute('role', 'alert');
    expect(error).toHaveTextContent("Couldn't reset the database: boom");
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();

    rerender(<DestructiveHarness error="" stayOpenOnConfirm />);
    expect(screen.queryByTestId('settings-destructive-error')).toBeNull();
  });

  it('returns focus to the section h2 when the trigger is disconnected on close', async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();
    renderWithChakra(<DestructiveHarness onCancel={onCancel} />);

    const trigger = screen.getByTestId('open-destructive-confirm');
    await user.click(trigger);
    const cancel = await screen.findByTestId('settings-destructive-cancel');
    await waitFor(() => expect(cancel).toHaveFocus());

    Object.defineProperty(trigger, 'isConnected', { configurable: true, get: () => false });
    await user.click(cancel);

    expect(onCancel).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    await waitFor(() => expect(screen.getByRole('heading', { level: 2 })).toHaveFocus());
  });

  it('honours cancelLabel and every testid override', async () => {
    const user = userEvent.setup();
    renderWithChakra(
      <DestructiveHarness
        acknowledgeLabel="I understand."
        cancelLabel="Dismiss"
        customTestIds
        error="boom"
      />,
    );

    await user.click(screen.getByTestId('open-destructive-confirm'));
    expect(await screen.findByTestId('custom-destructive')).toBeInTheDocument();
    expect(screen.getByTestId('custom-destructive-title')).toHaveTextContent('Reset the database?');
    expect(screen.getByTestId('custom-destructive-consequence')).toBeInTheDocument();
    expect(screen.getByTestId('custom-destructive-ack')).toBeInTheDocument();
    expect(screen.getByTestId('custom-destructive-cancel')).toHaveTextContent('Dismiss');
    expect(screen.getByTestId('custom-destructive-confirm')).toBeInTheDocument();
    expect(screen.getByTestId('custom-destructive-error')).toHaveAttribute('role', 'alert');
    expect(screen.queryByTestId('settings-destructive-confirm')).toBeNull();
  });
});

// ── Acknowledgement-row target floor (#3526 retry round 2, ST-6) ─────────────

/**
 * A11Y-TARGET-SIZE (Spec #3526 retry round 2, ST-6) — the acknowledgement
 * `Checkbox.Root` label row is the scored clickable target (the 20×20
 * `Checkbox.Control` is context only). The live round-1 census measured the
 * `layout-delete-ack` row at 1886 × 20 (single-line 14 px label line box, zero
 * padding). Both ack rows — `SettingsDestructiveConfirm` and the identical
 * sibling row in `SettingsResetButton`'s confirm dialog — carry a 24 px
 * `minH` floor on the `Checkbox.Root`; the Control is not resized.
 */
describe('#3526 retry round 2 — acknowledgement label-row 24 px target floor (A11Y-TARGET-SIZE)', () => {
  function ackRowRoot(ackTestId: string): HTMLElement {
    const ack = screen.getByTestId(ackTestId);
    // Chakra v3 renders `Checkbox.Root` as the `<label>` wrapping the sr-only
    // hidden input; the root carries the style props (the slot class name is
    // not emitted in jsdom's recipe-less render).
    const root =
      ack.closest('.chakra-checkbox__root') ?? ack.closest('label') ?? ack.parentElement;
    if (!(root instanceof HTMLElement)) {
      throw new Error(`no checkbox root ancestor for ${ackTestId}`);
    }
    return root;
  }

  function ackControl(root: HTMLElement): HTMLElement {
    const control =
      root.querySelector('.chakra-checkbox__control') ?? root.querySelector('[data-part="control"]');
    if (!(control instanceof HTMLElement)) {
      throw new Error(`no checkbox control inside ack row: ${root.outerHTML}`);
    }
    return control;
  }

  it('applies the 24 px min-height floor to the SettingsDestructiveConfirm ack row (Control stays 20×20)', async () => {
    const user = userEvent.setup();
    renderWithChakra(
      <DestructiveHarness
        acknowledgeLabel="I understand all data will be deleted."
        stayOpenOnConfirm
      />,
    );

    await user.click(screen.getByTestId('open-destructive-confirm'));
    await screen.findByTestId('settings-destructive-ack');
    const root = ackRowRoot('settings-destructive-ack');
    expect(root).toHaveStyle({ minHeight: '24px' });

    // Non-goal guard: the visible 20×20 Checkbox.Control is not resized.
    const control = ackControl(root);
    expect(control.style.minHeight).toBe('');
    expect(control.style.minWidth).toBe('');
  });

  it('applies the same 24 px floor to the sibling SettingsResetButton confirm ack row', async () => {
    const user = userEvent.setup();
    renderWithChakra(
      <SettingsResetButton
        label="Reset section"
        onReset={vi.fn()}
        confirmLabel="Reset section"
        confirmMessage="This restores the defaults."
        acknowledgeLabel="I understand this cannot be undone."
      />,
    );

    await user.click(screen.getByTestId('settings-reset-button'));
    await screen.findByTestId('settings-reset-ack');
    const root = ackRowRoot('settings-reset-ack');
    expect(root).toHaveStyle({ minHeight: '24px' });

    const control = ackControl(root);
    expect(control.style.minHeight).toBe('');
  });
});

// ── A11Y-REDUCED-MOTION static pin (ST-2 product-unit pin) ───────────────────

describe('#3471 ST-2 — reduced-motion suppression pin (A11Y-REDUCED-MOTION)', () => {
  it('every animated node in SettingsSectionPrimitives carries _motionReduce with transition+animation none', () => {
    const suppression = /_motionReduce=\{\{ transition: 'none', animation: 'none' \}\}/g;
    // Spec #3556 ST-5 (PO-executed "Named carve-out — shared-primitives landing
    // set"): the two `Dialog.Backdrop` slots of the shared dialogs joined the
    // suppression set, so the file-wide count moved 4 → 6 on BOTH counts.
    expect(PRIMITIVES_SOURCE.match(suppression) ?? []).toHaveLength(6);
    expect(PRIMITIVES_SOURCE.match(/_motionReduce=/g) ?? []).toHaveLength(6);
    // The one animated transition (the chevron rotation) is suppressed for reduced motion.
    expect(PRIMITIVES_SOURCE).toContain('transition="transform 150ms ease"');
  });
});

// ── Spec #3556 ST-5 — per-slot Dialog.Backdrop reduced-motion pins ───────────
//
// The `dialog` slot recipe animates exactly TWO slots unconditionally (content
// and backdrop; `@chakra-ui/react` 3.34.0 `esm/theme/recipes/dialog.js:9-25,
// 38-57,188-194`). The content slots carried `_motionReduce` since #3471; the
// two `Dialog.Backdrop` slots (`<Dialog.Backdrop bg="overlay.scrim" />`) did
// not — so a backdrop still faded under `prefers-reduced-motion: reduce`.
//
// ONE file-wide count is NOT enough: it would be satisfied by a suppression on
// any other node, and it cannot tell which slot is unguarded. Each dialog gets
// its OWN pin, anchored on that slot's own opening tag, each with a planted
// defect control (drop `_motionReduce` from THAT backdrop → its pin reddens
// while the sibling's stays green) — G-673.

/** The exact suppression fragment both dialog slots must carry. */
const BACKDROP_SUPPRESSION = "_motionReduce={{ transition: 'none', animation: 'none' }}";

interface BackdropSlot {
  /** The slot's own opening tag, `<Dialog.Backdrop … />`. */
  readonly tag: string;
  /** Its byte offset in the source (occurrence-based — the two tags are identical). */
  readonly start: number;
}

/** Every `Dialog.Backdrop` element's own opening tag, in file order, with offsets. */
function backdropSlots(source: string): BackdropSlot[] {
  const slots: BackdropSlot[] = [];
  const re = /<Dialog\.Backdrop\b[\s\S]*?\/>/g;
  let match = re.exec(source);
  while (match !== null) {
    slots.push({ tag: match[0], start: match.index });
    match = re.exec(source);
  }
  return slots;
}

/** The nth `Dialog.Backdrop` element's own opening tag ('' when absent). */
function backdropTag(source: string, slot: number): string {
  return backdropSlots(source)[slot]?.tag ?? '';
}

/** The two dialog declarations in file order: reset-confirm, then destructive. */
const DESTRUCTIVE_DECL = 'export const SettingsDestructiveConfirm';

/** The slot's own starting offset inside the source. */
function backdropOffset(source: string, slot: number): number {
  return backdropSlots(source)[slot]?.start ?? -1;
}

/** Does THIS slot carry the suppression? (the per-slot predicate) */
function backdropSuppressed(source: string, slot: number): boolean {
  const tag = backdropTag(source, slot);
  return tag.length > 0 && tag.includes(BACKDROP_SUPPRESSION);
}

/** Replace THIS slot's opening tag, leaving the rest of the file byte-identical. */
function rewriteBackdropSlot(
  source: string,
  slot: number,
  transform: (tag: string) => string,
): string {
  const entry = backdropSlots(source)[slot];
  if (entry === undefined) throw new Error(`no Dialog.Backdrop slot ${slot}`);
  const next = transform(entry.tag);
  if (next === entry.tag) throw new Error(`slot ${slot} was not rewritten by the mutation`);
  return source.slice(0, entry.start) + next + source.slice(entry.start + entry.tag.length);
}

/**
 * The DEFECT world for one slot: that backdrop loses `_motionReduce`, the rest
 * of the file byte-identical. Returns the mutated source.
 */
function dropSuppressionFromBackdrop(source: string, slot: number): string {
  return rewriteBackdropSlot(source, slot, (tag) => {
    const without = tag.replace(` ${BACKDROP_SUPPRESSION}`, '');
    if (without === tag) throw new Error(`slot ${slot} carries no suppression to drop`);
    return without;
  });
}

describe('#3556 ST-5 — per-slot Dialog.Backdrop reduced-motion pins (A11Y-REDUCED-MOTION)', () => {
  it('the file carries exactly TWO Dialog.Backdrop slots, in the pinned dialog order', () => {
    const tags = PRIMITIVES_SOURCE.match(/<Dialog\.Backdrop\b[\s\S]*?\/>/g) ?? [];
    expect(tags).toHaveLength(2);
    // Slot 0 is the reset-confirm dialog's backdrop (inside SettingsResetButton);
    // slot 1 is the destructive-confirm dialog's (inside SettingsDestructiveConfirm).
    const destructiveDecl = PRIMITIVES_SOURCE.indexOf(DESTRUCTIVE_DECL);
    expect(destructiveDecl).toBeGreaterThan(0);
    expect(backdropOffset(PRIMITIVES_SOURCE, 0)).toBeLessThan(destructiveDecl);
    expect(backdropOffset(PRIMITIVES_SOURCE, 1)).toBeGreaterThan(destructiveDecl);
    // NON-VACUITY: both captures are really the backdrop element's opening tag.
    for (const slot of [0, 1]) {
      expect(backdropTag(PRIMITIVES_SOURCE, slot)).toContain('bg="overlay.scrim"');
      expect(backdropTag(PRIMITIVES_SOURCE, slot).split('_motionReduce')).toHaveLength(2);
    }
  });

  it('the RESET-CONFIRM dialog backdrop carries the suppression (drops reddens this pin only)', () => {
    expect(backdropSuppressed(PRIMITIVES_SOURCE, 0)).toBe(true);

    // Planted defect: drop `_motionReduce` from THIS backdrop.
    const defectWorld = dropSuppressionFromBackdrop(PRIMITIVES_SOURCE, 0);
    expect(defectWorld).not.toBe(PRIMITIVES_SOURCE);
    expect(backdropTag(defectWorld, 0)).not.toContain('_motionReduce');
    expect(backdropSuppressed(defectWorld, 0)).toBe(false);
    // The sibling slot's pin is untouched — the two pins are independent.
    expect(backdropSuppressed(defectWorld, 1)).toBe(true);
    // …and the other two suppressions of the file are untouched too.
    expect(defectWorld.match(/_motionReduce=/g) ?? []).toHaveLength(5);
  });

  it('the DESTRUCTIVE-CONFIRM dialog backdrop carries the suppression (drops reddens this pin only)', () => {
    expect(backdropSuppressed(PRIMITIVES_SOURCE, 1)).toBe(true);

    // Planted defect: drop `_motionReduce` from THIS backdrop.
    const defectWorld = dropSuppressionFromBackdrop(PRIMITIVES_SOURCE, 1);
    expect(defectWorld).not.toBe(PRIMITIVES_SOURCE);
    expect(backdropTag(defectWorld, 1)).not.toContain('_motionReduce');
    expect(backdropSuppressed(defectWorld, 1)).toBe(false);
    // The sibling slot's pin is untouched.
    expect(backdropSuppressed(defectWorld, 0)).toBe(true);
    expect(defectWorld.match(/_motionReduce=/g) ?? []).toHaveLength(5);
  });

  it('a WEAKENED backdrop condition (a bare animation-only form) does not satisfy either pin', () => {
    for (const slot of [0, 1]) {
      const weakened = rewriteBackdropSlot(PRIMITIVES_SOURCE, slot, (tag) =>
        tag.replace(BACKDROP_SUPPRESSION, "_motionReduce={{ animation: 'none' }}"),
      );
      expect(weakened).not.toBe(PRIMITIVES_SOURCE);
      expect(backdropSuppressed(weakened, slot)).toBe(false);
      // …and the sibling slot is untouched by this mutation.
      expect(backdropSuppressed(weakened, slot === 0 ? 1 : 0)).toBe(true);
    }
  });
});
