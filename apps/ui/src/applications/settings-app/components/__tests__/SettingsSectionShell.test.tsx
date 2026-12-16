/**
 * Spec #3470 ST-3 — SettingsSectionShell (padded content pane + section heading +
 * focus placement).
 *
 * Covers QA rows Q-7 (shell-heading mode: one `<h2 data-testid="settings-section-heading">`
 * with `tabIndex={-1}` and region `aria-labelledby`), Q-8 (content-heading mode:
 * no shell heading; region `aria-label`; the shipped content `<h2>` is the single
 * heading), Q-17 (setting-label activation: declared `anchorTestId` scroll+focus
 * when the anchor exists, deterministic heading fallback when the label declares
 * no anchor or the anchor is absent), and the shell-focus half of Q-33 (the focus
 * effect places focus synchronously on commit — no transition dependency; no
 * focus steal on mount or passive/prop-only render).
 */
import React, { useState } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { screen, fireEvent, cleanup } from '@testing-library/react';
import { renderWithChakra } from '@/shared/test-utils/renderWithChakra';
import { SettingsSectionShell } from '../SettingsSectionShell';
import type { SettingsSectionFocusRequest } from '../SettingsSectionShell';

// jsdom does not implement Element#scrollIntoView — record calls on the prototype.
let scrollSpy: ReturnType<typeof vi.fn>;

beforeEach(() => {
  scrollSpy = vi.fn();
  (Element.prototype as unknown as { scrollIntoView: unknown }).scrollIntoView = scrollSpy;
});

afterEach(() => {
  delete (Element.prototype as unknown as { scrollIntoView?: unknown }).scrollIntoView;
  cleanup();
});

describe('SettingsSectionShell — heading modes (Q-7 shell / Q-8 content)', () => {
  it('shell mode renders one H2 data-testid="settings-section-heading" with tabIndex -1 and names the region via aria-labelledby (Q-7)', () => {
    renderWithChakra(
      <SettingsSectionShell
        sectionId="appearance"
        label="Appearance"
        heading="shell"
        focusRequest={null}
      >
        <div data-testid="appearance-controls" />
      </SettingsSectionShell>,
    );

    const shell = screen.getByTestId('settings-section-shell');
    const region = screen.getByTestId('settings-section-region');
    expect(shell).toContainElement(region);
    expect(region.tagName).toBe('SECTION');

    const heading = screen.getByTestId('settings-section-heading');
    expect(heading.tagName).toBe('H2');
    expect(heading).toHaveTextContent('Appearance');
    expect(heading).toHaveAttribute('id', 'appearance-section-heading');
    expect(heading).toHaveAttribute('tabindex', '-1');
    expect(region).toContainElement(heading);
    expect(region).toHaveAttribute('aria-labelledby', 'appearance-section-heading');
    expect(region).not.toHaveAttribute('aria-label');
    expect(screen.getByTestId('appearance-controls')).toBeInTheDocument();

    // Exactly one heading in the shell, at level h2 (no skipped levels).
    expect(shell.querySelectorAll('h1, h2, h3, h4, h5, h6')).toHaveLength(1);
  });

  it('content mode renders NO shell heading and names the region via aria-label; the shipped H2 is the single heading (Q-8)', () => {
    renderWithChakra(
      <SettingsSectionShell
        sectionId="credits"
        label="Credits"
        heading="content"
        focusRequest={null}
      >
        <h2 id="credits-heading">Credits</h2>
      </SettingsSectionShell>,
    );

    expect(screen.queryByTestId('settings-section-heading')).toBeNull();

    const region = screen.getByTestId('settings-section-region');
    expect(region).toHaveAttribute('aria-label', 'Credits');
    expect(region).not.toHaveAttribute('aria-labelledby');

    const shippedHeading = region.querySelector('h2');
    expect(shippedHeading).not.toBeNull();
    expect(shippedHeading).toHaveTextContent('Credits');
    // Not made programmatically focusable until a focus request lands on it.
    expect(shippedHeading).not.toHaveAttribute('tabindex');
    expect(region.querySelectorAll('h1, h2, h3, h4, h5, h6')).toHaveLength(1);
  });
});

describe('SettingsSectionShell — focus effect (Q-17 / Q-33)', () => {
  it('a plain section request (settingLabel null) in shell mode focuses the shell H2 heading', () => {
    renderWithChakra(
      <SettingsSectionShell
        sectionId="appearance"
        label="Appearance"
        heading="shell"
        focusRequest={{ sectionId: 'appearance', settingLabel: null, token: 1 }}
      >
        <div />
      </SettingsSectionShell>,
    );

    expect(screen.getByTestId('settings-section-heading')).toHaveFocus();
    expect(scrollSpy).not.toHaveBeenCalled();
  });

  it('a plain section request in content mode focuses the content region first H2 and marks it tabIndex -1', () => {
    renderWithChakra(
      <SettingsSectionShell
        sectionId="credits"
        label="Credits"
        heading="content"
        focusRequest={{ sectionId: 'credits', settingLabel: null, token: 1 }}
      >
        <h2 id="credits-heading">Credits</h2>
      </SettingsSectionShell>,
    );

    const shippedHeading = screen.getByRole('heading', { level: 2, name: 'Credits' });
    expect(shippedHeading).toHaveFocus();
    expect(shippedHeading).toHaveAttribute('tabindex', '-1');
    expect(scrollSpy).not.toHaveBeenCalled();
  });

  it('a setting-label request scrolls and focuses the declared anchorTestId when the anchor exists in the content (Q-17, content mode)', () => {
    renderWithChakra(
      <SettingsSectionShell
        sectionId="installed-apps"
        label="Installed applications"
        heading="content"
        focusRequest={{
          sectionId: 'installed-apps',
          settingLabel: 'Install application package',
          token: 1,
        }}
      >
        <h2 id="installed-apps-heading">Installed applications</h2>
        <button type="button" data-testid="installed-apps-install-button">
          Install application package
        </button>
      </SettingsSectionShell>,
    );

    const anchor = screen.getByTestId('installed-apps-install-button');
    expect(anchor).toHaveFocus();
    expect(scrollSpy).toHaveBeenCalledTimes(1);
    expect(scrollSpy).toHaveBeenCalledWith({ block: 'center' });
    expect(scrollSpy.mock.instances[0]).toBe(anchor);

    const shippedHeading = screen.getByRole('heading', { level: 2, name: 'Installed applications' });
    expect(shippedHeading).not.toHaveFocus();
    expect(shippedHeading).not.toHaveAttribute('tabindex');
  });

  it('a setting-label request scrolls and focuses the declared anchorTestId in shell mode without focusing the shell heading (Q-17)', () => {
    renderWithChakra(
      <SettingsSectionShell
        sectionId="postgres"
        label="Database"
        heading="shell"
        focusRequest={{ sectionId: 'postgres', settingLabel: 'Database password', token: 1 }}
      >
        <input data-testid="settings-postgres-password" aria-label="Database password" />
      </SettingsSectionShell>,
    );

    const anchor = screen.getByTestId('settings-postgres-password');
    expect(anchor).toHaveFocus();
    expect(scrollSpy).toHaveBeenCalledTimes(1);
    expect(scrollSpy).toHaveBeenCalledWith({ block: 'center' });
    expect(scrollSpy.mock.instances[0]).toBe(anchor);
    expect(screen.getByTestId('settings-section-heading')).not.toHaveFocus();
  });

  it('falls back to the shell heading when the setting label declares no anchorTestId (Q-17)', () => {
    renderWithChakra(
      <SettingsSectionShell
        sectionId="telemetry"
        label="Telemetry"
        heading="shell"
        focusRequest={{ sectionId: 'telemetry', settingLabel: 'Tracing', token: 1 }}
      >
        <button type="button" data-testid="telemetry-tracing-toggle">
          Tracing
        </button>
      </SettingsSectionShell>,
    );

    expect(screen.getByTestId('settings-section-heading')).toHaveFocus();
    expect(scrollSpy).not.toHaveBeenCalled();
  });

  it('falls back to the shell heading when the declared anchor is absent from the content (Q-17)', () => {
    renderWithChakra(
      <SettingsSectionShell
        sectionId="postgres"
        label="Database"
        heading="shell"
        focusRequest={{ sectionId: 'postgres', settingLabel: 'Database password', token: 1 }}
      >
        <div data-testid="postgres-pane-other-controls" />
      </SettingsSectionShell>,
    );

    expect(screen.getByTestId('settings-section-heading')).toHaveFocus();
    expect(scrollSpy).not.toHaveBeenCalled();
  });

  it('falls back to the content region first H2 when the declared anchor is absent in content mode (Q-17)', () => {
    renderWithChakra(
      <SettingsSectionShell
        sectionId="installed-apps"
        label="Installed applications"
        heading="content"
        focusRequest={{
          sectionId: 'installed-apps',
          settingLabel: 'Install application package',
          token: 1,
        }}
      >
        <h2 id="installed-apps-heading">Installed applications</h2>
      </SettingsSectionShell>,
    );

    const shippedHeading = screen.getByRole('heading', { level: 2, name: 'Installed applications' });
    expect(shippedHeading).toHaveFocus();
    expect(shippedHeading).toHaveAttribute('tabindex', '-1');
    expect(scrollSpy).not.toHaveBeenCalled();
  });

  it('never steals focus on initial mount when focusRequest is null (shell and content modes)', () => {
    renderWithChakra(
      <SettingsSectionShell
        sectionId="appearance"
        label="Appearance"
        heading="shell"
        focusRequest={null}
      >
        <div />
      </SettingsSectionShell>,
    );
    expect(screen.getByTestId('settings-section-heading')).not.toHaveFocus();
    expect(document.activeElement).toBe(document.body);
    cleanup();

    renderWithChakra(
      <SettingsSectionShell
        sectionId="credits"
        label="Credits"
        heading="content"
        focusRequest={null}
      >
        <h2 id="credits-heading">Credits</h2>
      </SettingsSectionShell>,
    );
    const shippedHeading = screen.getByRole('heading', { level: 2, name: 'Credits' });
    expect(shippedHeading).not.toHaveFocus();
    expect(shippedHeading).not.toHaveAttribute('tabindex');
    expect(document.activeElement).toBe(document.body);
  });

  it('never moves focus when a request targets a different sectionId (passive / same-section-less render)', () => {
    renderWithChakra(
      <SettingsSectionShell
        sectionId="layout"
        label="Layout"
        heading="shell"
        focusRequest={{ sectionId: 'appearance', settingLabel: null, token: 1 }}
      >
        <div />
      </SettingsSectionShell>,
    );

    expect(screen.getByTestId('settings-section-heading')).not.toHaveFocus();
    expect(document.activeElement).toBe(document.body);
  });

  it('a prop-only re-render (new request object, same token) does not re-run the focus effect', () => {
    const request: SettingsSectionFocusRequest = {
      sectionId: 'appearance',
      settingLabel: null,
      token: 1,
    };
    const { rerender } = renderWithChakra(
      <SettingsSectionShell
        sectionId="appearance"
        label="Appearance"
        heading="shell"
        focusRequest={request}
      >
        <button type="button" data-testid="child-control">
          Child control
        </button>
      </SettingsSectionShell>,
    );
    expect(screen.getByTestId('settings-section-heading')).toHaveFocus();

    const child = screen.getByTestId('child-control');
    child.focus();
    expect(child).toHaveFocus();

    // Same token in a fresh object (and a changed label) — no new focus request.
    rerender(
      <SettingsSectionShell
        sectionId="appearance"
        label="Appearance renamed"
        heading="shell"
        focusRequest={{ ...request }}
      >
        <button type="button" data-testid="child-control">
          Child control
        </button>
      </SettingsSectionShell>,
    );

    expect(screen.getByTestId('child-control')).toHaveFocus();
    expect(screen.getByTestId('settings-section-heading')).not.toHaveFocus();
  });

  it('a new focusRequest.token re-runs the focus effect (focus regains the heading)', () => {
    const Harness: React.FC = () => {
      const [request, setRequest] = useState<SettingsSectionFocusRequest | null>(null);
      return (
        <>
          <button
            type="button"
            data-testid="request-token-1"
            onClick={() => setRequest({ sectionId: 'appearance', settingLabel: null, token: 1 })}
          >
            token 1
          </button>
          <button
            type="button"
            data-testid="request-token-2"
            onClick={() => setRequest({ sectionId: 'appearance', settingLabel: null, token: 2 })}
          >
            token 2
          </button>
          <SettingsSectionShell
            sectionId="appearance"
            label="Appearance"
            heading="shell"
            focusRequest={request}
          >
            <div />
          </SettingsSectionShell>
        </>
      );
    };

    renderWithChakra(<Harness />);
    const heading = screen.getByTestId('settings-section-heading');
    expect(heading).not.toHaveFocus();

    fireEvent.click(screen.getByTestId('request-token-1'));
    expect(heading).toHaveFocus();

    // Move focus away, then issue the same section with a new token.
    const token2 = screen.getByTestId('request-token-2');
    token2.focus();
    expect(token2).toHaveFocus();
    fireEvent.click(token2);
    expect(heading).toHaveFocus();
  });

  it('under React.StrictMode double-invoked effects: no focus steal on mount, and a matched request still focuses the heading', () => {
    renderWithChakra(
      <React.StrictMode>
        <SettingsSectionShell
          sectionId="appearance"
          label="Appearance"
          heading="shell"
          focusRequest={null}
        >
          <div />
        </SettingsSectionShell>
      </React.StrictMode>,
    );
    expect(screen.getByTestId('settings-section-heading')).not.toHaveFocus();
    expect(document.activeElement).toBe(document.body);
    cleanup();

    renderWithChakra(
      <React.StrictMode>
        <SettingsSectionShell
          sectionId="appearance"
          label="Appearance"
          heading="shell"
          focusRequest={{ sectionId: 'appearance', settingLabel: null, token: 1 }}
        >
          <div />
        </SettingsSectionShell>
      </React.StrictMode>,
    );
    expect(screen.getByTestId('settings-section-heading')).toHaveFocus();
  });
});
