/**
 * Spec #3471 ST-2 — shared Settings section state components unit suite.
 *
 * Covers the QA Plan rows bound to ST-2 for the state module:
 *  - REQ-6.1 / REQ-1.4 (module side): every Names Block component + prop
 *    interface is exported from `SettingsSectionStates.tsx` with its exact
 *    default testids;
 *  - REQ-2.6: `SettingsLoadingSkeleton` defaults (`rows=3`, `Loading settings`,
 *    `settings-loading-skeleton`), `SettingsEmptyState` (title/description/action
 *    at `settings-empty-state`), `SettingsErrorState` (`role`, `tone`, `testId`,
 *    `dataAttributes`, `nextStep`, `detail`) and `SettingsStatusRegion`
 *    (`role="status"` + `aria-live="polite"`, `settings-status-region`, message);
 *  - A11Y-REDUCED-MOTION (static/unit pin): every Skeleton carries
 *    `_motionReduce={{ animation: 'none' }}` and the module uses no Spinner.
 */

import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, afterEach } from 'vitest';
import { cleanup, screen, within } from '@testing-library/react';
import { renderWithChakra } from '@/shared/test-utils/renderWithChakra';
import * as States from '../SettingsSectionStates';
import {
  SettingsEmptyState,
  SettingsErrorState,
  SettingsLoadingSkeleton,
  SettingsStatusRegion,
} from '../SettingsSectionStates';

const STATES_SOURCE = readFileSync(
  resolve(process.cwd(), 'src/applications/settings-app/components/SettingsSectionStates.tsx'),
  'utf8',
);

/** Mirror the comment-strip used by composition/color scans so prose is not a token. */
function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
}

afterEach(() => {
  cleanup();
});

// ── Names Block exports (REQ-6.1 / REQ-1.4) ──────────────────────────────────

describe('#3471 ST-2 — SettingsSectionStates Names Block exports (REQ-6.1)', () => {
  it('exposes every Names Block component as a runtime export', () => {
    expect(typeof States.SettingsLoadingSkeleton).toBe('function');
    expect(typeof States.SettingsEmptyState).toBe('function');
    expect(typeof States.SettingsErrorState).toBe('function');
    expect(typeof States.SettingsStatusRegion).toBe('function');
  });

  it('declares every Names Block prop interface with its exact spelling', () => {
    for (const name of [
      'SettingsLoadingSkeletonProps',
      'SettingsEmptyStateProps',
      'SettingsErrorStateProps',
      'SettingsStatusRegionProps',
    ]) {
      expect(STATES_SOURCE, `missing interface ${name}`).toContain(`export interface ${name}`);
    }
  });
});

// ── SettingsLoadingSkeleton ──────────────────────────────────────────────────

describe('#3471 ST-2 — SettingsLoadingSkeleton', () => {
  it('defaults to rows=3, label "Loading settings" and testid settings-loading-skeleton', () => {
    const { container } = renderWithChakra(<SettingsLoadingSkeleton />);
    const root = screen.getByTestId('settings-loading-skeleton');
    expect(root).toHaveAttribute('role', 'status');
    expect(root).toHaveAttribute('aria-busy', 'true');
    expect(root).toHaveAttribute('aria-label', 'Loading settings');

    const rowNodes = Array.from(root.children).filter(
      (node) => node.getAttribute('aria-hidden') === 'true',
    );
    expect(rowNodes).toHaveLength(3);
    // Each row holds two skeleton blocks: the left column (label + description
    // bars) and the control block.
    for (const row of rowNodes) {
      expect(row.children).toHaveLength(2);
      expect(row.children[0].children).toHaveLength(2);
      expect(row.children[1].tagName).toBe('DIV');
    }
    expect(container.querySelectorAll('[role="status"]')).toHaveLength(1);
  });

  it('honours rows, label and testId overrides', () => {
    const { container } = renderWithChakra(
      <SettingsLoadingSkeleton rows={2} label="Loading Credits" testId="custom-loading" />,
    );
    const root = screen.getByTestId('custom-loading');
    expect(root).toHaveAttribute('aria-label', 'Loading Credits');
    const rowNodes = Array.from(root.children).filter(
      (node) => node.getAttribute('aria-hidden') === 'true',
    );
    expect(rowNodes).toHaveLength(2);
    for (const row of rowNodes) {
      expect(row.children).toHaveLength(2);
      expect(row.children[0].children).toHaveLength(2);
    }
    expect(container.querySelectorAll('[role="status"]')).toHaveLength(1);
  });
});

// ── SettingsEmptyState ───────────────────────────────────────────────────────

describe('#3471 ST-2 — SettingsEmptyState', () => {
  it('renders title, description and action at testid settings-empty-state, with no heading element', () => {
    renderWithChakra(
      <SettingsEmptyState
        title="No saved layouts"
        description="Save a layout from the Layout editor to see it here."
        action={<button type="button">Open Layout editor</button>}
      />,
    );
    const root = screen.getByTestId('settings-empty-state');
    expect(root).toHaveTextContent('No saved layouts');
    expect(within(root).getByText('Save a layout from the Layout editor to see it here.')).toBeInTheDocument();
    expect(within(root).getByRole('button', { name: 'Open Layout editor' })).toBeInTheDocument();
    // The title is a Text, not a heading — the section heading tree is undisturbed.
    expect(within(root).queryByRole('heading')).toBeNull();
  });

  it('honours testId and omits absent description/action', () => {
    renderWithChakra(<SettingsEmptyState title="Nothing here" testId="custom-empty" />);
    const root = screen.getByTestId('custom-empty');
    expect(root).toHaveTextContent('Nothing here');
    expect(within(root).queryByRole('button')).toBeNull();
    expect(root.querySelectorAll('p')).toHaveLength(1);
  });
});

// ── SettingsErrorState ───────────────────────────────────────────────────────

describe('#3471 ST-2 — SettingsErrorState', () => {
  it('defaults to a block alert at testid settings-error-state with the alert icon', () => {
    renderWithChakra(
      <SettingsErrorState
        message="Could not open the link"
        nextStep="Check the address and try again."
        detail="external link refused: loopback-host"
      />,
    );
    const root = screen.getByTestId('settings-error-state');
    expect(root).toHaveAttribute('role', 'alert');
    expect(root).toHaveAttribute('aria-live', 'assertive');
    expect(within(root).getByText('Could not open the link')).toBeInTheDocument();
    expect(within(root).getByText('Check the address and try again.')).toBeInTheDocument();
    expect(within(root).getByText('external link refused: loopback-host')).toBeInTheDocument();
    const icon = root.querySelector('svg');
    expect(icon).not.toBeNull();
    expect(icon).toHaveAttribute('aria-hidden', 'true');
  });

  it('supports role="status", testId, dataAttributes and action', () => {
    renderWithChakra(
      <SettingsErrorState
        message="Still trying"
        role="status"
        testId="credits-link-error"
        dataAttributes={{ 'data-refusal-code': 'loopback-host' }}
        action={<button type="button">Retry</button>}
      />,
    );
    const root = screen.getByTestId('credits-link-error');
    expect(root).toHaveAttribute('role', 'status');
    expect(root).toHaveAttribute('aria-live', 'polite');
    expect(root).toHaveAttribute('data-refusal-code', 'loopback-host');
    expect(within(root).getByRole('button', { name: 'Retry' })).toBeInTheDocument();
  });

  it('honours tone="inline" distinctly from tone="block"', () => {
    renderWithChakra(
      <>
        <SettingsErrorState message="boom" testId="error-block" />
        <SettingsErrorState message="boom" tone="inline" testId="error-inline" />
      </>,
    );
    const block = screen.getByTestId('error-block');
    const inline = screen.getByTestId('error-inline');
    expect(block.className).not.toBe(inline.className);
    // Tone drives the compact inline padding / weight branch in source.
    expect(STATES_SOURCE).toContain("tone === 'inline' ? 3 : 4");
    expect(STATES_SOURCE).toContain("tone === 'inline' ? 2 : 4");
  });
});

// ── SettingsStatusRegion ─────────────────────────────────────────────────────

describe('#3471 ST-2 — SettingsStatusRegion', () => {
  it('renders a polite status region with the default testid and the outcome message', () => {
    renderWithChakra(<SettingsStatusRegion message="Saved. Could not save: boom" />);
    const root = screen.getByTestId('settings-status-region');
    expect(root).toHaveAttribute('role', 'status');
    expect(root).toHaveAttribute('aria-live', 'polite');
    expect(root).toHaveAttribute('aria-atomic', 'true');
    expect(root).toHaveTextContent('Saved. Could not save: boom');
  });

  it('keeps the region mounted and empty when message is null', () => {
    renderWithChakra(<SettingsStatusRegion message={null} testId="custom-status" />);
    const root = screen.getByTestId('custom-status');
    expect(root).toBeInTheDocument();
    expect(root).toHaveTextContent('');
    expect(root.textContent).toBe('');
  });

  it('tone="alert" switches to an assertive alert region', () => {
    renderWithChakra(<SettingsStatusRegion message="Failed" tone="alert" />);
    const root = screen.getByTestId('settings-status-region');
    expect(root).toHaveAttribute('role', 'alert');
    expect(root).toHaveAttribute('aria-live', 'assertive');
  });

  it('is visually hidden without display:none or visibility:hidden (both silence a live region)', () => {
    const source = stripComments(STATES_SOURCE);
    expect(source).toContain('clip="rect(0, 0, 0, 0)"');
    expect(source).not.toMatch(/display\s*[:=]\s*['"]?none/);
    expect(source).not.toMatch(/visibility\s*[:=]\s*['"]?hidden/);
  });
});

// ── A11Y-REDUCED-MOTION static pin (ST-2 product-unit pin) ───────────────────

describe('#3471 ST-2 — reduced-motion suppression pin (A11Y-REDUCED-MOTION)', () => {
  it('every Skeleton carries _motionReduce animation none and no Spinner is used', () => {
    const suppression = /_motionReduce=\{\{ animation: 'none' \}\}/g;
    expect(STATES_SOURCE.match(suppression) ?? []).toHaveLength(3);
    expect(STATES_SOURCE.match(/_motionReduce=/g) ?? []).toHaveLength(3);
    const code = stripComments(STATES_SOURCE);
    expect(code).toMatch(/\bSkeleton\b/);
    expect(code).not.toMatch(/\bSpinner\b/);
  });
});
