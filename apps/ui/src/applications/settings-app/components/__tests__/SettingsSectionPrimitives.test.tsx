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
  SettingsAdvancedDisclosure,
  SettingsControlField,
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
  });

  it('declares every Names Block prop interface with its exact spelling', () => {
    for (const name of [
      'SettingsSectionHeaderProps',
      'SettingsSectionGroupProps',
      'SettingsSettingRowProps',
      'SettingsControlFieldProps',
      'SettingsAdvancedDisclosureProps',
      'SettingsResetButtonProps',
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

// ── A11Y-REDUCED-MOTION static pin (ST-2 product-unit pin) ───────────────────

describe('#3471 ST-2 — reduced-motion suppression pin (A11Y-REDUCED-MOTION)', () => {
  it('every animated node in SettingsSectionPrimitives carries _motionReduce with transition+animation none', () => {
    const suppression = /_motionReduce=\{\{ transition: 'none', animation: 'none' \}\}/g;
    expect(PRIMITIVES_SOURCE.match(suppression) ?? []).toHaveLength(3);
    expect(PRIMITIVES_SOURCE.match(/_motionReduce=/g) ?? []).toHaveLength(3);
    // The one animated transition (the chevron rotation) is suppressed for reduced motion.
    expect(PRIMITIVES_SOURCE).toContain('transition="transform 150ms ease"');
  });
});
