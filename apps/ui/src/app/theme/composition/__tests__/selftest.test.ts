/**
 * Spec #3305 ST-4 - the composition gate's SELF-TEST (AC3 / R-3).
 *
 * NINE controls, pure in-memory fixtures (no live read):
 *   1-7  reddening - one planted fixture per rule makes THAT rule fire (a control
 *        that stops asserting moves the count and reddens the harness pin);
 *   8    non-vacuity - a clean, theme-derived fixture reports ZERO findings;
 *   9    stale-waiver - a waiver matching nothing returns exit 2 (fail closed).
 *
 * The suite prints the exact anchor `SELFTEST: PASS (9 controls)`, which
 * `.opencode/scripts/test-scripts.ps1` pins verbatim - deleting OR neutering any
 * ONE control moves that literal.
 */

import { describe, expect, it } from 'vitest';
import { scanComposition, type CompositionHit } from '../scanComposition';
import {
  evaluateComposition,
  type CompositionEvaluation,
  type CompositionWaiver,
} from '../evaluateComposition';
import { gateExitCode } from '../gate';

const FILE = 'src/applications/__probe__/Selftest.tsx';

function scan(source: string): CompositionHit[] {
  return scanComposition([{ path: FILE, source }]);
}

function evaluate(source: string, waivers: CompositionWaiver[] = []): CompositionEvaluation {
  return evaluateComposition(scan(source), [], waivers, 0);
}

/** Runs one control; a thrown assertion reddens the whole self-test. */
const ran: string[] = [];
function control(name: string, fn: () => void): void {
  fn();
  ran.push(name);
}

/** Assert the fixture trips EXACTLY the named rule and reddens strict mode. */
function reddens(name: string, ruleId: string, source: string): void {
  const evaluation = evaluate(source);
  expect(evaluation.findings.map((f) => f.ruleId), name).toEqual([ruleId]);
  expect(gateExitCode('strict', evaluation), name).toBe(1);
}

describe('composition gate self-test (nine controls)', () => {
  it('runs all nine controls and prints the anchor', () => {
    // 1 - distinct-radii (FOUR distinct radii > RADII_MAX=3).
    control('distinct-radii', () => {
      reddens(
        'distinct-radii',
        'distinct-radii',
        `<Box borderRadius="4px" /><Box borderRadius="6px" />
         <Box borderRadius="8px" /><Box borderRadius="10px" />`,
      );
    });

    // 2 - distinct-shadows (FOUR distinct shadows > SHADOWS_MAX=3).
    control('distinct-shadows', () => {
      reddens(
        'distinct-shadows',
        'distinct-shadows',
        `<Box boxShadow="a" /><Box boxShadow="b" />
         <Box boxShadow="c" /><Box boxShadow="d" />`,
      );
    });

    // 3 - distinct-gradients (TWO distinct gradients > GRADIENTS_MAX=1).
    control('distinct-gradients', () => {
      reddens(
        'distinct-gradients',
        'distinct-gradients',
        `<Box bgGradient="linear-gradient(red,blue)" />
         <Box bgGradient="linear-gradient(green,yellow)" />`,
      );
    });

    // 4 - spacing-value-count (ONE value across >= 4 sites).
    control('spacing-value-count', () => {
      reddens(
        'spacing-value-count',
        'spacing-value-count',
        `<Box gap="4" /><Box gap="4" /><Box gap="4" /><Box gap="4" />`,
      );
    });

    // 5 - heading-skipped-levels (the ONLY floor rule): h2 -> h4.
    control('heading-skipped-levels', () => {
      const evaluation = evaluate('<Heading as="h2">A</Heading><Heading as="h4">B</Heading>');
      expect(evaluation.findings.map((f) => f.ruleId)).toEqual(['heading-skipped-levels']);
      expect(evaluation.findings[0].tier).toBe('floor');
      expect(gateExitCode('strict', evaluation)).toBe(1);
    });

    // 6 - heading-sizes-per-view (THREE distinct sizes > HEADING_SIZES_MAX=2).
    control('heading-sizes-per-view', () => {
      reddens(
        'heading-sizes-per-view',
        'heading-sizes-per-view',
        `<Heading as="h1">A</Heading><Heading as="h2">B</Heading><Heading as="h3">C</Heading>`,
      );
    });

    // 7 - spinner-where-skeleton (Spinner alongside Skeleton).
    control('spinner-where-skeleton', () => {
      reddens('spinner-where-skeleton', 'spinner-where-skeleton', '<Spinner /><Skeleton />');
    });

    // 8 - non-vacuity: the clean, theme-derived fixture reports ZERO findings.
    control('clean fixture (non-vacuity)', () => {
      const clean = evaluate(`
        <Box gap={tokens.space.md} p={4} borderRadius="var(--radius-md)"
             boxShadow={elevation.card}
             style={{ backgroundImage: tint('var(--accent-primary)', 22) }}>
          <Heading as="h2">Title</Heading>
        </Box>
      `);
      expect(clean.findings).toEqual([]);
      expect(gateExitCode('strict', clean)).toBe(0);
    });

    // 9 - stale-waiver: a waiver matching NO finding returns exit 2 in advisory too.
    control('stale waiver (fail closed)', () => {
      const stale: CompositionWaiver[] = [
        {
          file: 'src/applications/__probe__/Gone.tsx',
          ruleId: 'distinct-radii',
          reason: 'stale entry',
          issue: 3305,
        },
      ];
      const evaluation = evaluate('<Box borderRadius="4px" />', stale);
      expect(evaluation.staleWaivers).toHaveLength(1);
      expect(gateExitCode('advisory', evaluation)).toBe(2);
    });

    expect(ran).toHaveLength(9);
    console.log('SELFTEST: PASS (9 controls)');
  });
});
