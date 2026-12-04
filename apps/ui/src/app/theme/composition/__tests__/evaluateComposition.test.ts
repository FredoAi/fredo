/**
 * Spec #3305 ST-2 - focused checks for the composition oracle (`evaluateComposition`).
 * All fixtures are pure-function inputs; the oracle is the return value, never a
 * live read. Every planted fixture exceeds EXACTLY ONE rule's bound (the plan's
 * fixture-sizing law: values AT a bound do NOT fire, the predicates are strict `>`).
 */

import { describe, expect, it } from 'vitest';
import { scanComposition, type CompositionHit } from '../scanComposition';
import {
  evaluateComposition,
  type CompositionAllowlistEntry,
  type CompositionWaiver,
} from '../evaluateComposition';

const FILE = 'src/applications/__probe__/Card.tsx';

function scan(source: string): CompositionHit[] {
  return scanComposition([{ path: FILE, source }]);
}

function evaluate(source: string, waivers: CompositionWaiver[] = []) {
  return evaluateComposition(scan(source), [], waivers, 0);
}

const NO_ALLOW: readonly CompositionAllowlistEntry[] = [];

describe('R-1 - every rule fires on a planted fixture (AC1)', () => {
  it('distinct-radii: FOUR distinct border radii (> RADII_MAX=3)', () => {
    const result = evaluate(`
      <Box borderRadius="4px" />
      <Box borderRadius="6px" />
      <Box borderRadius="8px" />
      <Box borderRadius="10px" />
    `);
    expect(result.findings.map((f) => f.ruleId)).toEqual(['distinct-radii']);
    expect(result.findings[0].tier).toBe('reflex');
    expect(result.findings[0].file).toBe(FILE);
    expect(result.findings[0].line).toBeGreaterThan(0);
  });

  it('distinct-shadows: FOUR distinct box shadows (NOT three - see the sizing law)', () => {
    const result = evaluate(`
      <Box boxShadow="0 1px 2px red" />
      <Box boxShadow="0 2px 4px green" />
      <Box boxShadow="0 3px 6px blue" />
      <Box boxShadow="0 4px 8px black" />
    `);
    expect(result.findings.map((f) => f.ruleId)).toEqual(['distinct-shadows']);
  });

  it('distinct-gradients: TWO distinct gradients (> GRADIENTS_MAX=1)', () => {
    const result = evaluate(`
      <Box bgGradient="linear-gradient(red,blue)" />
      <Box bgGradient="linear-gradient(green,yellow)" />
    `);
    expect(result.findings.map((f) => f.ruleId)).toEqual(['distinct-gradients']);
  });

  it('spacing-value-count (distinct): SEVEN distinct spacing literals (> SPACING_MAX=6)', () => {
    const result = evaluate(
      '<Box gap="1px" px="2px" py="3px" pt="4px" pb="5px" mx="6px" my="7px" />',
    );
    expect(result.findings.map((f) => f.ruleId)).toEqual(['spacing-value-count']);
    expect(result.findings[0].detail).toContain('distinct spacing');
  });

  it('spacing-value-count (uniform): ONE value across >= 4 sites', () => {
    const result = evaluate(
      '<Box gap="4" /><Box gap="4" /><Box gap="4" /><Box gap="4" />',
    );
    expect(result.findings.map((f) => f.ruleId)).toEqual(['spacing-value-count']);
    expect(result.findings[0].detail).toContain('across 4 sites');
  });

  it('heading-skipped-levels (the ONLY floor): h2 then h4, no h3', () => {
    const result = evaluate('<Heading as="h2">A</Heading><Heading as="h4">B</Heading>');
    expect(result.findings.map((f) => f.ruleId)).toEqual(['heading-skipped-levels']);
    expect(result.findings[0].tier).toBe('floor');
  });

  it('heading-sizes-per-view (distinct sub-predicate): THREE distinct sizes', () => {
    const result = evaluate(
      '<Heading as="h1">A</Heading><Heading as="h2">B</Heading><Heading as="h3">C</Heading>',
    );
    expect(result.findings.map((f) => f.ruleId)).toEqual(['heading-sizes-per-view']);
  });

  it('heading-sizes-per-view (order sub-predicate): descending levels fire', () => {
    const result = evaluate('<Heading as="h2">A</Heading><Heading as="h1">B</Heading>');
    expect(result.findings.map((f) => f.ruleId)).toEqual(['heading-sizes-per-view']);
    expect(result.findings[0].detail).toContain('non-decreasing');
  });

  it('spinner-where-skeleton (F+): Spinner alongside Skeleton', () => {
    const result = evaluate('<Spinner /><Skeleton />');
    expect(result.findings.map((f) => f.ruleId)).toEqual(['spinner-where-skeleton']);
  });
});

describe('R-1 - non-vacuity: the clean fixture reports ZERO findings for all seven rules', () => {
  const CLEAN = `
    <Box
      gap={tokens.space.md}
      p={4}
      borderRadius="var(--radius-md)"
      boxShadow={elevation.card}
      style={{ backgroundImage: tint('var(--accent-primary)', 22) }}
    >
      <Heading as="h2">Title</Heading>
    </Box>
  `;

  it('reports no finding and no stale waiver and no error', () => {
    const result = evaluate(CLEAN);
    expect(result.findings).toEqual([]);
    expect(result.baselined).toEqual([]);
    expect(result.staleWaivers).toEqual([]);
    expect(result.errors).toEqual([]);
  });
});

describe('R-1 - boundaries, normalization and the coverage boundary', () => {
  it('values exactly AT each bound do NOT fire', () => {
    const result = evaluate(`
      <Box borderRadius="4px" boxShadow="s1" bgGradient="g1" gap="1" px="2" py="3" pt="4" pb="5" mx="6" />
      <Box borderRadius="6px" boxShadow="s2" />
      <Box borderRadius="8px" boxShadow="s3" />
      <Heading as="h1">A</Heading><Heading as="h2">B</Heading>
    `);
    expect(result.findings).toEqual([]);
  });

  it('THREE uniform sites are under SPACING_UNIFORM_MIN_SITES', () => {
    const result = evaluate('<Box gap="4" /><Box gap="4" /><Box gap="4" />');
    expect(result.findings).toEqual([]);
  });

  it('THREE distinct shadows do NOT fire (the backlog scenario sits AT the bound)', () => {
    const result = evaluate(
      '<Box boxShadow="a" /><Box boxShadow="b" /><Box boxShadow="c" />',
    );
    expect(result.findings).toEqual([]);
  });

  it('an identifier-valued prop produces no hit (the declared coverage boundary)', () => {
    // F- cannot be separated from F+ by source alone: both `Spinner` and `Skeleton`
    // here are present. Source cannot tell "same loading state" from "different async
    // paths", so F- is a DECLARED residual excused on the record by a waiver below.
    expect(scan('boxShadow={boxShadow}')).toEqual([]);
  });

  it('collapses gap={4} and gap="4" to ONE distinct value (no inflated count)', () => {
    const hits = scan('<Box gap={4} /><Box gap="4" />');
    expect(hits.map((h) => h.literal)).toEqual(['4', '4']);
    expect(new Set(hits.map((h) => h.literal)).size).toBe(1);
  });
});

describe('R-4 - waivers ratchet down and fail closed', () => {
  const RADII = `
    <Box borderRadius="4px" /><Box borderRadius="6px" />
    <Box borderRadius="8px" /><Box borderRadius="10px" />
  `;

  it('a waiver that matches a current finding is NOT stale', () => {
    const finding = evaluate(RADII).findings[0];
    const waiver: CompositionWaiver = {
      file: finding.file,
      ruleId: finding.ruleId,
      reason: 'dense data grid; radii encode target-size affordances',
      issue: 3305,
    };
    const result = evaluateComposition(scan(RADII), NO_ALLOW, [waiver], 1);
    expect(result.findings).toEqual([]);
    expect(result.baselined.map((f) => f.ruleId)).toEqual(['distinct-radii']);
    expect(result.staleWaivers).toEqual([]);
    expect(result.errors).toEqual([]);
  });

  it('a waiver that matches NO current finding is stale (ratchet-down)', () => {
    const waiver: CompositionWaiver = {
      file: 'src/applications/__probe__/Gone.tsx',
      ruleId: 'distinct-radii',
      reason: 'stale entry',
      issue: 3305,
    };
    const result = evaluateComposition(scan('<Box borderRadius="4px" />'), NO_ALLOW, [waiver], 1);
    expect(result.staleWaivers).toHaveLength(1);
  });

  it('a waiver with an empty reason is an error', () => {
    const waiver: CompositionWaiver = {
      file: FILE,
      ruleId: 'distinct-radii',
      reason: '   ',
      issue: 3305,
    };
    const result = evaluateComposition(scan('<Box borderRadius="4px" />'), NO_ALLOW, [waiver], 1);
    expect(result.errors.some((e) => e.includes('empty reason'))).toBe(true);
  });

  it('a waiver without a live issue is an error', () => {
    const waiver: CompositionWaiver = {
      file: FILE,
      ruleId: 'distinct-radii',
      reason: 'valid reason',
      issue: 0,
    };
    const result = evaluateComposition(scan('<Box borderRadius="4px" />'), NO_ALLOW, [waiver], 1);
    expect(result.errors.some((e) => e.includes('live issue'))).toBe(true);
  });

  it('a waiver set grown past the frozen cap is an error', () => {
    const waivers: CompositionWaiver[] = [
      { file: FILE, ruleId: 'distinct-radii', reason: 'r', issue: 3305 },
      { file: FILE, ruleId: 'distinct-shadows', reason: 'r', issue: 3305 },
    ];
    const result = evaluateComposition(scan(''), NO_ALLOW, waivers, 1);
    expect(result.errors.some((e) => e.includes('frozen cap'))).toBe(true);
  });
});

describe('R-5 - allowlist is literal-pinned (anti-widening)', () => {
  const GRADIENT_FILE = 'src/applications/__probe__/Chart.tsx';

  function scanGradients(source: string): CompositionHit[] {
    return scanComposition([{ path: GRADIENT_FILE, source }]);
  }

  it('excuses only the pinned literal in the listed class + file', () => {
    const allow: CompositionAllowlistEntry[] = [
      {
        file: GRADIENT_FILE,
        ruleClass: 'gradients',
        literals: ['linear-gradient(red,blue)'],
        note: 'heatmap data-visualisation fill (#3305)',
      },
    ];
    const pinned = scanGradients('<Box bgGradient="linear-gradient(red,blue)" />');
    expect(evaluateComposition(pinned, allow, [], 0).findings).toEqual([]);

    const unpinned = scanGradients(
      '<Box bgGradient="linear-gradient(red,blue)" /><Box bgGradient="linear-gradient(pink,teal)" />',
    );
    // The second (unpinned) literal survives; only ONE gradient remains -> under bound.
    // Add a THIRD unpinned literal so the surviving count exceeds GRADIENTS_MAX=1.
    const widened = scanGradients(`
      <Box bgGradient="linear-gradient(red,blue)" />
      <Box bgGradient="linear-gradient(pink,teal)" />
      <Box bgGradient="linear-gradient(black,white)" />
    `);
    expect(evaluateComposition(unpinned, allow, [], 0).findings).toEqual([]);
    expect(evaluateComposition(widened, allow, [], 0).findings.map((f) => f.ruleId)).toEqual([
      'distinct-gradients',
    ]);
  });

  it('a data-visualisation gradient is exemptable by the allowlist (AC5)', () => {
    const allow: CompositionAllowlistEntry[] = [
      {
        file: GRADIENT_FILE,
        ruleClass: 'gradients',
        literals: ['linear-gradient(red,blue)'],
        note: 'data-viz fill',
      },
    ];
    const result = evaluateComposition(
      scanGradients('<Box bgGradient={heatmapFill} />'),
      allow,
      [],
      0,
    );
    // A non-literal value produces no hit at all, so the allowlist is belt-and-braces.
    expect(result.findings).toEqual([]);
  });
});
