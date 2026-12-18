/**
 * Spec #3503 ST-3 — AppSourceClassBadge (AC3 / R-3.1, UI/UX §"The source-class
 * label").
 *
 * The label is TEXT-BEARING (the visible word IS the accessible name), NOT a
 * control, and its hook derives from the CLASS (`app-source-badge-<class>`) —
 * one hook per class, not per surface. The pair separates on the WORD channel,
 * so a greyscale render still distinguishes the classes (hue is reinforcement).
 *
 * The two committed id strings are asserted LITERALLY: they are the QA plan's
 * bound hooks (R-3.1a), and a re-cut that renamed one would otherwise pass.
 */

import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, screen } from '@testing-library/react';

import { renderWithChakra } from '@/shared/test-utils/renderWithChakra';
import { AppSourceClassBadge } from '../AppSourceClassBadge';

afterEach(cleanup);

describe('#3503 ST-3 — AppSourceClassBadge', () => {
  it('paints the in-build word on the committed hook', () => {
    renderWithChakra(<AppSourceClassBadge sourceClass="in-build" />);
    const badge = screen.getByTestId('app-source-badge-in-build');
    expect(badge.textContent).toBe('In-build');
  });

  it('paints the third-party word on the committed hook', () => {
    renderWithChakra(<AppSourceClassBadge sourceClass="third-party" />);
    const badge = screen.getByTestId('app-source-badge-third-party');
    expect(badge.textContent).toBe('Third-party');
  });

  it('the two classes render DIFFERENT words (the pair separates on the word channel)', () => {
    const { unmount } = renderWithChakra(<AppSourceClassBadge sourceClass="in-build" />);
    const inBuildWord = screen.getByTestId('app-source-badge-in-build').textContent;
    unmount();
    renderWithChakra(<AppSourceClassBadge sourceClass="third-party" />);
    const thirdPartyWord = screen.getByTestId('app-source-badge-third-party').textContent;
    expect(inBuildWord).not.toBe(thirdPartyWord);
  });

  it('is TEXT-BEARING — the painted word IS the class carrier, with no aria-label', () => {
    renderWithChakra(<AppSourceClassBadge sourceClass="third-party" />);
    const badge = screen.getByTestId('app-source-badge-third-party');
    expect(badge.getAttribute('aria-label')).toBeNull();
    expect(badge.getAttribute('aria-hidden')).toBeNull();
    // The visible text is the ONLY carrier: no separate name can diverge from it.
    expect(badge.textContent).toBe('Third-party');
  });

  it('is NOT a control — no role, no live region, not focusable', () => {
    renderWithChakra(<AppSourceClassBadge sourceClass="in-build" />);
    const badge = screen.getByTestId('app-source-badge-in-build');
    expect(badge.getAttribute('role')).toBeNull();
    expect(badge.getAttribute('aria-live')).toBeNull();
    expect(badge.getAttribute('tabindex')).toBeNull();
    expect(badge.tagName.toLowerCase()).toBe('span');
    // It is a span, not a control: nothing about it is exposed as a button.
    expect(screen.queryByRole('button', { name: 'In-build' })).toBeNull();
  });
});
