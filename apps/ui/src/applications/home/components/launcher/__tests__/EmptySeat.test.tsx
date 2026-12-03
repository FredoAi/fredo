import { describe, expect, it } from 'vitest';

import { renderWithChakra } from '@/shared/test-utils/renderWithChakra';

import { AVATAR_HOME_SEAT_CSS } from '@/shared/components/fredo-avatar/fredoAvatarSizes';

import { EmptySeat } from '../EmptySeat';

/**
 * #2870 ST-3-R3 — the away placeholder must render at the exact seat footprint.
 *
 * Regression pin for the Chakra token-scale trap: `width={80}` resolves to the
 * `sizes.80` theme token (320px) instead of px. The placeholder therefore has
 * to pass unit strings, and the RESOLVED rendered size — not the source prop — is
 * what these assertions measure.
 *
 * #3284 ST-2 — the seat is the HOME box (160 × 160 at 1:1), read from the ONE seat
 * table (`AVATAR_HOME_SEAT_CSS`), so the placeholder and the seated companion paint
 * the same square and the command bar never jumps.
 */
describe('EmptySeat — rendered footprint (#2870 ST-3-R3, #3284 ST-2)', () => {
  it('renders the away placeholder at exactly 160×160 px (unit strings, not a token scale)', () => {
    const { container } = renderWithChakra(<EmptySeat />);
    const seat = container.querySelector('[data-state="away"]');

    expect(seat).not.toBeNull();
    const style = getComputedStyle(seat as HTMLElement);

    // The Home seat's declared pair — square, unit strings.
    expect(AVATAR_HOME_SEAT_CSS).toEqual({ width: '160px', height: '160px' });
    expect(style.width).toBe('160px');
    expect(style.height).toBe('160px');
    expect(style.width).toBe(style.height);
    // Never the 320px `sizes.80` token, and never the retried 80 × 100 portrait box.
    expect(style.width).not.toBe('320px');
    expect(style.width).not.toBe('80px');
  });

  it('is an inert, non-interactive visual marker with the documented hooks', () => {
    const { container } = renderWithChakra(<EmptySeat />);
    const seat = container.querySelector('[data-state="away"]') as HTMLElement;

    expect(seat.getAttribute('role')).toBe('img');
    expect(seat.getAttribute('aria-label')).toBe('Fredo is away');
    expect(getComputedStyle(seat).pointerEvents).toBe('none');
  });
});
