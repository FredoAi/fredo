/**
 * Spec #3433 ST-3d — **the run copy family's NAME CENSUS and its lost-report split.**
 *
 * Three readings, each a fact no unit call can establish:
 *
 *   (1) **`orderRunUnaddressableReply` is RETIRED (0 occurrences)** in product
 *       source. The crossing (ST-3c) removed its only caller, so a surviving
 *       export is a dead plan name — this pin keeps the name from coming back
 *       without a caller (the plan's `### Binding Names` list is corrected in the
 *       ST-3d verification comment instead).
 *   (2) **`orderRunUnansweredReply` is the ONE settle sentence a lost report
 *       speaks**, and it is SELECTED by the closed `OrderRunUnansweredDetail`
 *       Record — so the halt sentence ("Nothing after it ran.") can never be lent
 *       to a report the app never answered.
 *   (3) the halt sentence is still used where it IS provable: a REPORTED failure
 *       (`haltOrderRun`'s arm) keeps it verbatim.
 *
 * The census derives its universe the shipped way (`import.meta.glob('/src/**'`,
 * the shipped `isTestPath`, the shipped comment stripper — `confirmGate.test.ts` /
 * `orderDispatchPaths.test.ts`), with a non-vacuity floor and a planted-token
 * control so a zero can never be an empty scan.
 */
import { describe, expect, it } from 'vitest';

import {
  isOrderRunUnansweredDetail,
  orderRunHaltedReply,
  orderRunUnansweredReply,
  orderRunUnrenderableReply,
} from '../orderReply';

/* ------------------------------------------------------------------------- */
/* 1. The source census — the shipped sweep shape, restated here              */
/* ------------------------------------------------------------------------- */

const UI_SOURCES = import.meta.glob('/src/**/*.{ts,tsx}', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

/** The shipped test-path predicate (`orderDispatchPaths.test.ts:110-114`). */
function isTestPath(path: string): boolean {
  return /(?:^|\/)__tests__(?:\/|$)/.test(path) || /\.(?:test|spec)\.(?:ts|tsx)$/.test(path);
}

/** The shipped comment stripper — prose is not a definition or a call. */
function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:\\])\/\/.*$/gm, '$1');
}

/** Non-overlapping occurrence count. */
function countOccurrences(haystack: string, needle: string): number {
  let count = 0;
  let index = haystack.indexOf(needle);
  while (index !== -1) {
    count += 1;
    index = haystack.indexOf(needle, index + needle.length);
  }
  return count;
}

/** How many product sources mention `token` (comments stripped, tests excluded). */
function productOccurrences(sources: Readonly<Record<string, string>>, token: string): number {
  let total = 0;
  for (const [path, source] of Object.entries(sources)) {
    if (isTestPath(path)) continue;
    total += countOccurrences(stripComments(source), token);
  }
  return total;
}

function productSourceCount(sources: Readonly<Record<string, string>>): number {
  return Object.keys(sources).filter((path) => !isTestPath(path)).length;
}

describe('the run copy family name census', () => {
  it('the instrument is NOT vacuous: it reads the real tree and can SEE a planted name', () => {
    expect(productSourceCount(UI_SOURCES)).toBeGreaterThan(100);
    // The positive control: the matcher finds the token in a synthetic source…
    const planted = {
      '/src/__synthetic__/planted.ts': 'export function orderRunUnaddressableReply() {}',
    };
    expect(productOccurrences(planted, 'orderRunUnaddressableReply')).toBe(1);
    // …and genuinely discriminates: a different name is not counted.
    expect(productOccurrences(planted, 'orderRunUnansweredReply')).toBe(0);
    // …and a COMMENT mention is prose, not a name.
    const prose = {
      '/src/__synthetic__/prose.ts': '// orderRunUnaddressableReply is retired\nexport const x = 1;',
    };
    expect(productOccurrences(prose, 'orderRunUnaddressableReply')).toBe(0);
  });

  it('`orderRunUnaddressableReply` is RETIRED: 0 occurrences in product source', () => {
    expect(productOccurrences(UI_SOURCES, 'orderRunUnaddressableReply')).toBe(0);
  });

  it('its replacement is SELECTED: `orderRunUnansweredReply` is defined and called', () => {
    // The declaration in the copy module + the import and the call in the
    // dispatcher — three occurrences, and never zero (a zero would be a scan miss).
    const occurrences = productOccurrences(UI_SOURCES, 'orderRunUnansweredReply');
    expect(occurrences).toBeGreaterThanOrEqual(2);
  });
});

/* ------------------------------------------------------------------------- */
/* 2. The split — which sentence each fault speaks                            */
/* ------------------------------------------------------------------------- */

describe('a lost report and a reported failure never share a sentence', () => {
  it('the no-report vocabulary is a CLOSED set of exactly the three record tokens', () => {
    expect(isOrderRunUnansweredDetail('step-timeout')).toBe(true);
    expect(isOrderRunUnansweredDetail('report-oversize')).toBe(true);
    expect(isOrderRunUnansweredDetail('report-unavailable')).toBe(true);
    // A REFUSAL CODE is not a no-report token, and neither is the halt's own shape.
    expect(isOrderRunUnansweredDetail('consent_required')).toBe(false);
    expect(isOrderRunUnansweredDetail('')).toBe(false);
  });

  it('the lost-report sentence states the unknown outcome and NEVER claims nothing ran', () => {
    const sentence = orderRunUnansweredReply('Notes', 'step-timeout');
    expect(sentence).toBe(
      'Notes did not answer - I stopped there. I cannot tell what it did (step-timeout).',
    );
    // The whole point of the split (G-505): no borrowed claim about the steps.
    expect(sentence).not.toContain('Nothing after it ran');
    expect(sentence).not.toContain("can't carry out");
    expect(sentence).not.toContain("couldn't");
  });

  it('the halt sentence keeps "Nothing after it ran." for a REPORTED failure', () => {
    expect(orderRunHaltedReply('Notes', 'Purge note', 'consent_required')).toBe(
      'Stopped - Purge note in Notes (consent_required). Nothing after it ran.',
    );
    // Green-green control: the sibling sentence family is unchanged by the split.
    expect(orderRunUnrenderableReply('Notes', 'second-payload')).toContain(
      'more than one payload in one run',
    );
  });
});
