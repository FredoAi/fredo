/**
 * Spec #3246 C1 — the region copy source (R-1.4 / R-3.2, G-505 / G-475).
 *
 * One copy source per fault, pinned character-for-character against the plan's
 * UI/UX §10 C-8 / C-9. Each assertion is a mutation target:
 *
 *   - swapping the two sentences (or reusing one for both faults) reddens both
 *     exact pins — the two causes are different and must never share words;
 *   - rewording either sentence reddens its pin;
 *   - making the tier refusal deny the whole-app read (still available there,
 *     Spec #3244) reddens the negative assertion;
 *   - making the environment refusal name a cause the wire collapses
 *     ("isn't open", a screenshot failure) reddens the cause-agnostic pins.
 */

import { describe, expect, it } from 'vitest';

import {
  regionUnavailableReply,
  regionUnsupportedReply,
} from '@/shared/app-intelligibility/regionCopy';

/** UI/UX §10 C-8 — the tier refusal, verbatim. */
const C8 = (app: string) =>
  `Areas only work in apps open inside Fredo's window. ${app} runs in its own window, so I can't read a part of it.`;

/** UI/UX §10 C-9 — the environment refusal, verbatim (one em dash). */
const C9 = (app: string) =>
  `I can't take an area of ${app} right now — it has to be open and in front of me in this window. I won't guess at what's underneath.`;

describe('regionUnsupportedReply — the installed TIER (R-1.4, C-8)', () => {
  it('is C-8 verbatim, naming the app', () => {
    expect(regionUnsupportedReply('Wireframe')).toBe(C8('Wireframe'));
  });

  it('keeps the whole-app read alive — it never claims the app cannot be read', () => {
    const copy = regionUnsupportedReply('Wireframe');
    expect(copy).toContain("Areas only work in apps open inside Fredo's window.");
    // The whole-app screen read still works for an installed app (#3244), so
    // "I can't read Wireframe" would be false.
    expect(copy).not.toContain("I can't read Wireframe");
    expect(copy).not.toContain('isn\u2019t open');
  });

  it('names the app exactly once', () => {
    const copy = regionUnsupportedReply('Mission Monitor');
    expect(copy.split('Mission Monitor')).toHaveLength(2);
  });
});

describe('regionUnavailableReply — the ENVIRONMENT (R-3.2, C-9)', () => {
  it('is C-9 verbatim, naming the app', () => {
    expect(regionUnavailableReply('Wireframe')).toBe(C9('Wireframe'));
  });

  it('is CAUSE-AGNOSTIC — it names neither an unopened app nor a capture failure', () => {
    const copy = regionUnavailableReply('Wireframe');
    // `notMounted` and `notFrontmost` collapse into ONE wire reason, so the
    // sentence may not pick one cause over the other…
    expect(copy).not.toContain("isn't open");
    expect(copy).not.toContain('not open');
    // …and the cause class is focus/mount/tier, never the capturer.
    expect(copy).not.toContain('screenshot');
    expect(copy).not.toContain('capture failed');
    expect(copy).toContain('open and in front of me in this window');
    expect(copy).toContain("I won't guess at what's underneath.");
  });

  it('names the app exactly once', () => {
    const copy = regionUnavailableReply('Mission Monitor');
    expect(copy.split('Mission Monitor')).toHaveLength(2);
  });
});

describe('one copy source per fault (G-505)', () => {
  it('the two faults get DISTINCT sentences — never one borrowed sentence', () => {
    expect(regionUnsupportedReply('Wireframe')).not.toBe(regionUnavailableReply('Wireframe'));
    expect(regionUnsupportedReply('Wireframe')).not.toBe(C9('Wireframe'));
    expect(regionUnavailableReply('Wireframe')).not.toBe(C8('Wireframe'));
  });

  it('interpolates the app name and leaves no placeholder behind', () => {
    for (const copy of [
      regionUnsupportedReply('Wireframe'),
      regionUnavailableReply('Wireframe'),
    ]) {
      expect(copy).not.toContain('{app}');
      expect(copy).toContain('Wireframe');
    }
  });

  it('uses the trimmed name', () => {
    expect(regionUnsupportedReply('  Wireframe  ')).toBe(C8('Wireframe'));
    expect(regionUnavailableReply('  Wireframe  ')).toBe(C9('Wireframe'));
  });

  it('stays grammatical for a blank name (each sentence gets its own fallback)', () => {
    // Sentence-initial for the tier refusal, mid-sentence for the environment
    // one — a shared fallback would capitalise mid-sentence or lowercase after
    // a full stop.
    expect(regionUnsupportedReply('')).toBe(C8('That app'));
    expect(regionUnavailableReply('')).toBe(C9('that app'));
    expect(regionUnsupportedReply('   ')).toBe(C8('That app'));
    expect(regionUnavailableReply('   ')).toBe(C9('that app'));
    // No double space where the name was.
    expect(regionUnsupportedReply('')).not.toContain('  ');
    expect(regionUnavailableReply('')).not.toContain('  ');
  });
});
