/**
 * AppSourceClassBadge — the ONE source-class label renderer (Spec #3503, AC3;
 * UI/UX §"The source-class label").
 *
 * Mirrors the shipped `InstalledAppModeBadge` in shape: a `chakra.span`,
 * **text-bearing** (the visible word IS the accessible name — no `aria-label`,
 * no `aria-hidden`, so what is painted and what is announced cannot diverge),
 * **not a control** (no hover, `cursor` untouched, not focusable, no role, no
 * live region — a class is static state, and a `role="status"` here would
 * announce on every re-render), `whiteSpace="nowrap"`, `flexShrink={0}`.
 *
 * # The word is single-sourced
 *
 * `SOURCE_CLASS_TOKENS` (the ONE `app-inventory` module) is the only place the
 * two words exist, so the two bands cannot drift. The word is painted VERBATIM —
 * no `textTransform` — so `In-build` reads identically on any surface.
 *
 * # The hook derives from the CLASS, not the surface
 *
 * `data-testid` is `app-source-badge-${sourceClass}` — one hook per CLASS, not
 * per surface, so the class is addressable wherever it is painted. There is
 * deliberately no `testId` prop: a per-surface override would be a second name
 * for one claim.
 *
 * # Hue is reinforcement, never the carrier
 *
 * The two grounds differ so the pair separates on TWO channels (word + ground):
 *  - in-build → `bg.subtle` / `border.subtle` / `fg.muted` (the pane's shipped
 *    muted pair);
 *  - third-party → `tint('var(--status-warning)', 10)` / `border.default` /
 *    `fg.default` — the exact pair the shipped #3463 third-party band uses, so
 *    the same hue carries the same meaning. ZERO new tokens; `tint()` (never an
 *    alpha-append onto a `var()`, which is invalid CSS).
 */

import React from 'react';
import { chakra } from '@chakra-ui/react';

import { tint } from '../utils/colorTint';
import type { AppSourceClass } from '../installed-apps/types';
import { SOURCE_CLASS_TOKENS } from './appInventory';

export interface AppSourceClassBadgeProps {
  /** The class this badge names. The hook and the word both derive from it. */
  sourceClass: AppSourceClass;
}

/** The two grounds, one per class. Same silhouette; the pair separates on WORD too. */
const GROUND: Record<AppSourceClass, { bg: string; borderColor: string; color: string }> = {
  'in-build': { bg: 'bg.subtle', borderColor: 'border.subtle', color: 'fg.muted' },
  'third-party': {
    bg: tint('var(--status-warning)', 10),
    borderColor: 'border.default',
    color: 'fg.default',
  },
};

export const AppSourceClassBadge: React.FC<AppSourceClassBadgeProps> = ({ sourceClass }) => {
  const ground = GROUND[sourceClass];
  return (
    <chakra.span
      data-testid={`app-source-badge-${sourceClass}`}
      // The word is painted VERBATIM (no textTransform) so the token is identical
      // on every painted surface.
      fontSize="10px"
      fontWeight={600}
      lineHeight="1.6"
      padding="0 6px"
      letterSpacing="0.04em"
      borderRadius="sm"
      borderWidth="1px"
      borderStyle="solid"
      bg={ground.bg}
      borderColor={ground.borderColor}
      color={ground.color}
      flexShrink={0}
      whiteSpace="nowrap"
    >
      {SOURCE_CLASS_TOKENS[sourceClass]}
    </chakra.span>
  );
};
