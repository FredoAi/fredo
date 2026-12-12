/**
 * Spec #3421 ST-1 — the terminal READ path's copy family.
 *
 * Everything here is about the ONE copy source (`orderReply.ts`): the read's four
 * refusal sentences, its three output renderings, and — the green-green control
 * this round is measured against — the WRITE family's byte-identity.
 *
 * Three properties are pinned, and each has a discriminator rather than a
 * presence check:
 *
 *  1. **The read never borrows the write's disclosure** (R-2a). The write's seven
 *     sentences and the read's four refusals are crossed in FULL (28 pairs, zero
 *     equal), so "the read has its own family" is a reading and not a claim.
 *  2. **Three output shapes, and "clipped" is DERIVED** (R-3, R-3a, R-3c). The
 *     attribution + clip disclosure lead the string; the zero case is worded as a
 *     FINDING so it can never read as a refusal; and a facts object that LIES
 *     about `truncated` still renders the shape the COUNTS imply, which is what
 *     makes the marker a derivation rather than a hardcoded flag.
 *  3. **The write's words are byte-identical** (this round's control). The seven
 *     sentences are quoted here as the pre-slice baseline and compared character
 *     for character, so a single moved byte fails.
 *
 * Pure text: no React, no IPC, no store.
 */

import { describe, expect, it } from 'vitest';

import {
  TERMINAL_NOTHING_READ_PREFIX,
  TERMINAL_NOTHING_TYPED_PREFIX,
  terminalOrderRefusalReply,
  terminalOrderSettleLostReply,
  terminalReadOutputReply,
  terminalReadRefusalReply,
  type TerminalReadOutputFacts,
  type TerminalReadRefusalCondition,
  type TerminalRefusalCondition,
} from '../orderReply';

/* ------------------------------------------------------------------------- */
/* The write's pre-slice baseline (this round's control — quoted, not retyped)*/
/* ------------------------------------------------------------------------- */

/**
 * The WRITE family as it stood before this slice, quoted from `orderReply.ts` at
 * the pre-slice tip. `TERMINAL_REFUSAL_SENTENCES` is module-private, so the
 * baseline is asserted through the ONE public formatter — which is also the only
 * path a user's sentence takes.
 */
const WRITE_REFUSAL_BASELINE: ReadonlyArray<readonly [TerminalRefusalCondition, string]> = [
  ['unestablished', 'Fredo has no terminal to type into.'],
  ['absent', 'that terminal has no session open.'],
  ['webview-unreachable', 'that terminal is open in its own window.'],
  ['target-changed', 'the terminal changed since I showed you the text.'],
  ['payload-rejected', 'there was no text to send.'],
  ['audit-unavailable', 'I could not record the run, so I did not type it.'],
  ['pty-unreachable', 'that terminal session has closed.'],
];

const READ_REFUSAL_CONDITIONS: readonly TerminalReadRefusalCondition[] = [
  'unestablished',
  'absent',
  'webview-unreachable',
  'unreadable',
];

/* ------------------------------------------------------------------------- */
/* A small reusable shape-reader                                              */
/* ------------------------------------------------------------------------- */

interface SentenceProbe {
  readonly condition: TerminalReadRefusalCondition | 'output-truncated' | 'output-whole' | 'output-zero';
  readonly text: string;
}

const OUTPUT_FACTS: Readonly<Record<'truncated' | 'whole' | 'zero', TerminalReadOutputFacts>> = {
  truncated: {
    sessionId: 'sess-bound',
    text: 'FREDO-TAIL-3421',
    returnedBytes: 1024,
    retainedBytes: 2048,
    truncated: true,
  },
  whole: {
    sessionId: 'sess-bound',
    text: 'FREDO-TAIL-3421',
    returnedBytes: 16,
    retainedBytes: 16,
    truncated: false,
  },
  zero: {
    sessionId: 'sess-bound',
    text: '',
    returnedBytes: 0,
    retainedBytes: 0,
    truncated: false,
  },
};

function readSentences(): readonly SentenceProbe[] {
  return [
    ...READ_REFUSAL_CONDITIONS.map((condition) => ({
      condition,
      text: terminalReadRefusalReply(condition),
    })),
    { condition: 'output-truncated', text: terminalReadOutputReply(OUTPUT_FACTS.truncated) },
    { condition: 'output-whole', text: terminalReadOutputReply(OUTPUT_FACTS.whole) },
    { condition: 'output-zero', text: terminalReadOutputReply(OUTPUT_FACTS.zero) },
  ];
}

/** Print a reading so a failure names the string, not just the assertion. */
function describeSentences(label: string, sentences: readonly SentenceProbe[]): void {
  console.info(`[${label}] ` + sentences.map((s) => `${s.condition}=${JSON.stringify(s.text)}`).join(' '));
}

/* ------------------------------------------------------------------------- */
/* R-2a / §3c — the read's OWN family, and the write's byte-identity          */
/* ------------------------------------------------------------------------- */

describe('terminalReadReply — the read has its OWN refusal family (R-2a)', () => {
  it('the read prefix is `Nothing was read - `, and it is not the write prefix', () => {
    expect(TERMINAL_NOTHING_READ_PREFIX).toBe('Nothing was read - ');
    expect(TERMINAL_NOTHING_TYPED_PREFIX).toBe('Nothing was typed - ');
    expect(TERMINAL_NOTHING_READ_PREFIX).not.toBe(TERMINAL_NOTHING_TYPED_PREFIX);
  });

  it('every read refusal carries the READ prefix and names its condition', () => {
    expect(READ_REFUSAL_CONDITIONS).toHaveLength(4);
    for (const condition of READ_REFUSAL_CONDITIONS) {
      const sentence = terminalReadRefusalReply(condition);
      expect(sentence.startsWith(TERMINAL_NOTHING_READ_PREFIX)).toBe(true);
      expect(sentence.length).toBeGreaterThan(TERMINAL_NOTHING_READ_PREFIX.length);
    }
    // The exact four sentences, so a reword is a failing run rather than a review.
    expect(READ_REFUSAL_CONDITIONS.map((condition) => terminalReadRefusalReply(condition))).toEqual([
      'Nothing was read - Fredo is not pointed at a terminal.',
      'Nothing was read - that terminal has no session open.',
      'Nothing was read - that terminal is open in its own window.',
      'Nothing was read - that terminal session is no longer there.',
    ]);
  });

  it('four DISTINCT read refusals (no condition borrows another condition sentence)', () => {
    const sentences = READ_REFUSAL_CONDITIONS.map((condition) => terminalReadRefusalReply(condition));
    expect(new Set(sentences).size).toBe(READ_REFUSAL_CONDITIONS.length);
  });

  it('the read refusals x the write sentences is 28 pairs with ZERO equal', () => {
    const readRefusals = READ_REFUSAL_CONDITIONS.map((condition) =>
      terminalReadRefusalReply(condition),
    );
    const writeRendered = WRITE_REFUSAL_BASELINE.map(
      ([condition, sentence]) =>
        [
          condition,
          terminalOrderRefusalReply(condition),
          `${TERMINAL_NOTHING_TYPED_PREFIX}${sentence}`,
        ] as const,
    );
    // Non-vacuity: every baseline row renders as prefix + sentence, so the
    // population compared below is the WRITE's real sentences.
    for (const [, rendered, expected] of writeRendered) {
      expect(rendered).toBe(expected);
    }
    expect(readRefusals).toHaveLength(4);
    expect(writeRendered).toHaveLength(7);

    const crossed: Array<{ read: string; write: string }> = [];
    for (const read of readRefusals) {
      for (const [, write] of writeRendered) {
        crossed.push({ read, write });
      }
    }
    expect(crossed).toHaveLength(28);
    expect(crossed.filter((pair) => pair.read === pair.write)).toEqual([]);
  });

  it('no read sentence CONTAINS the write disclosure `Nothing was typed`', () => {
    for (const sentence of readSentences()) {
      expect(sentence.text).not.toContain('Nothing was typed');
    }
  });

  it('every read sentence is ASCII, has no curly quotes and no leading/trailing whitespace', () => {
    describeSentences('read copy', readSentences());
    for (const { condition, text } of readSentences()) {
      // The TAIL is terminal output and may be any decoded text; the authored
      // segment is everything before the first newline. Both are checked for the
      // copy rules that are about the SENTENCE, and the ASCII rule is applied to
      // the authored segment only (a UTF-8 tail is not copy).
      const authored = text.split('\n')[0];
      expect({ condition, authored, ascii: /^[\x20-\x7e]*$/.test(authored) }).toEqual({
        condition,
        authored,
        ascii: true,
      });
      expect(authored).not.toMatch(/[\u2018\u2019\u201c\u201d]/);
      expect(authored).toBe(authored.trim());
      expect(text.startsWith(' ')).toBe(false);
    }
  });

  it("the WRITE family is BYTE-IDENTICAL (this round's green-green control)", () => {
    // The prefix, the seven sentences, and the lost-track sentence — all compared
    // character for character against the pre-slice text.
    expect(TERMINAL_NOTHING_TYPED_PREFIX).toBe('Nothing was typed - ');
    expect(terminalOrderSettleLostReply()).toBe(
      'I lost track of the run - check the terminal before retrying.',
    );
    for (const [condition, sentence] of WRITE_REFUSAL_BASELINE) {
      expect(terminalOrderRefusalReply(condition)).toBe(
        `${TERMINAL_NOTHING_TYPED_PREFIX}${sentence}`,
      );
    }
    // The lost-track sentence is the ONE that must NOT carry the prefix (it cannot
    // prove zero bytes reached the shell), so the family is exactly seven.
    expect(terminalOrderSettleLostReply().startsWith(TERMINAL_NOTHING_TYPED_PREFIX)).toBe(false);
  });
});

/* ------------------------------------------------------------------------- */
/* R-3 / R-3a / R-3c — the three output renderings                            */
/* ------------------------------------------------------------------------- */

describe('terminalReadReply — the three output shapes (R-3, R-3a, R-3c)', () => {
  it('CLIPPED: names both counts, discloses the clip, leads with the summary (R-3, R-3c)', () => {
    const sentence = terminalReadOutputReply(OUTPUT_FACTS.truncated);
    const [summary, ...tailLines] = sentence.split('\n');
    expect(summary).toBe(
      'Read the last 1024 of 2048 bytes of session sess-bound - the beginning was clipped.',
    );
    expect(tailLines).toEqual(['FREDO-TAIL-3421']);
    // R-3c: the disclosure PRECEDES the tail — the ticker paints one clamped row,
    // and anything after the tail would be invisible there.
    expect(sentence.indexOf('the beginning was clipped.')).toBeLessThan(
      sentence.indexOf('FREDO-TAIL-3421'),
    );
  });

  it('WHOLE: no clip phrase where nothing was clipped (F-55)', () => {
    const sentence = terminalReadOutputReply(OUTPUT_FACTS.whole);
    expect(sentence.split('\n')[0]).toBe('Read 16 bytes of session sess-bound.');
    expect(sentence).not.toContain('clipped');
    expect(sentence).toBe('Read 16 bytes of session sess-bound.\nFREDO-TAIL-3421');
  });

  it('ZERO: a FINDING, never a refusal and never an empty string (R-3a)', () => {
    const sentence = terminalReadOutputReply(OUTPUT_FACTS.zero);
    expect(sentence).toBe('Read 0 bytes of session sess-bound - there is no output in it yet.');
    expect(sentence).not.toBe('');
    expect(sentence.startsWith(TERMINAL_NOTHING_READ_PREFIX)).toBe(false);
    expect(sentence.startsWith('Nothing was read')).toBe(false);
    // It still NAMES the session: "0 bytes" is attributed like any other read.
    expect(sentence).toContain('sess-bound');
  });

  it('the three shapes are three DIFFERENT strings (the comparator leg)', () => {
    const shapes = [
      terminalReadOutputReply(OUTPUT_FACTS.truncated),
      terminalReadOutputReply(OUTPUT_FACTS.whole),
      terminalReadOutputReply(OUTPUT_FACTS.zero),
    ];
    expect(new Set(shapes).size).toBe(3);
  });

  it('the clip marker is DERIVED from the counts, never read from the flag (G-520)', () => {
    // A facts object that LIES: it claims to be whole while it is clipped.
    const lyingWhole: TerminalReadOutputFacts = { ...OUTPUT_FACTS.truncated, truncated: false };
    expect(terminalReadOutputReply(lyingWhole)).toContain('the beginning was clipped.');
    // …and the other direction: it claims to be clipped while it is whole.
    const lyingClipped: TerminalReadOutputFacts = { ...OUTPUT_FACTS.whole, truncated: true };
    expect(terminalReadOutputReply(lyingClipped)).toBe(
      'Read 16 bytes of session sess-bound.\nFREDO-TAIL-3421',
    );
    expect(terminalReadOutputReply(lyingClipped)).not.toContain('clipped');
  });

  it('an empty tail carries no separator, and a non-empty one carries exactly ONE newline', () => {
    // A tail that normalised to nothing (an escape-only slice) must not render a
    // dangling newline; a real tail must be separated by exactly one.
    const emptyTail: TerminalReadOutputFacts = { ...OUTPUT_FACTS.whole, text: '' };
    expect(terminalReadOutputReply(emptyTail)).toBe('Read 16 bytes of session sess-bound.');
    const oneLine: TerminalReadOutputFacts = { ...OUTPUT_FACTS.whole, text: 'only' };
    expect(terminalReadOutputReply(oneLine).split('\n')).toEqual([
      'Read 16 bytes of session sess-bound.',
      'only',
    ]);
  });

  it('a blank session id still renders a total sentence (never `undefined`)', () => {
    const sentence = terminalReadOutputReply({ ...OUTPUT_FACTS.zero, sessionId: '' });
    expect(sentence).toContain('Read 0 bytes of session ');
    expect(sentence).not.toContain('undefined');
    // …and the same for a refusal-shaped fact (a non-number count is not a lie).
    const coerced = terminalReadOutputReply({
      ...OUTPUT_FACTS.whole,
      returnedBytes: Number.NaN,
      retainedBytes: Number.NaN,
    });
    expect(coerced).not.toContain('NaN');
  });
});
