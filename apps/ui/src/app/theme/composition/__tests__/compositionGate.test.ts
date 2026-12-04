/**
 * Spec #3305 ST-3 - the pure mode gate, the committed allowlist/waiver set, and
 * the day-one ADVISORY reading of the real tree. The oracle is the PURE return
 * value of `evaluateComposition` / `gateExitCode` - never a live read. Committed
 * module sources are read via Vite `?raw` (read-only, no filesystem access).
 */

import { describe, expect, it } from 'vitest';
import { defaultCompositionTargets, scanComposition, type CompositionHit } from '../scanComposition';
import {
  evaluateComposition,
  type CompositionEvaluation,
  type CompositionWaiver,
} from '../evaluateComposition';
import { gateExitCode } from '../gate';
import { COMPOSITION_GATE_MODE } from '../constants';
import { COMPOSITION_ALLOWLIST } from '../compositionAllowlist';
import { COMPOSITION_WAIVERS, COMPOSITION_WAIVER_MAX } from '../compositionWaivers';
import waiversSource from '../compositionWaivers.ts?raw';

const FILE = 'src/applications/__probe__/Card.tsx';

function evalOf(source: string): CompositionEvaluation {
  const hits: CompositionHit[] = scanComposition([{ path: FILE, source }]);
  return evaluateComposition(hits, [], [], 0);
}

const FLOOR_EVAL = evalOf('<Heading as="h2">A</Heading><Heading as="h4">B</Heading>');
const REFLEX_EVAL = evalOf(`
  <Box borderRadius="4px" /><Box borderRadius="6px" />
  <Box borderRadius="8px" /><Box borderRadius="10px" />
`);

describe('gateExitCode - mode matrix (Q-2.1, AC2 / R-2)', () => {
  it('advisory prints findings but does NOT fail the build', () => {
    expect(gateExitCode('advisory', FLOOR_EVAL)).toBe(0);
    expect(gateExitCode('advisory', REFLEX_EVAL)).toBe(0);
  });

  it('blocking fails on an unwaived FLOOR finding only', () => {
    expect(gateExitCode('blocking', FLOOR_EVAL)).toBe(1);
    expect(gateExitCode('blocking', REFLEX_EVAL)).toBe(0);
  });

  it('strict fails on ANY finding', () => {
    expect(gateExitCode('strict', FLOOR_EVAL)).toBe(1);
    expect(gateExitCode('strict', REFLEX_EVAL)).toBe(1);
  });
});

describe('gateExitCode - fail closed, even in advisory (Q-4.x, AC4 / R-4)', () => {
  it('a stale waiver returns 2 in EVERY mode', () => {
    const stale: CompositionWaiver[] = [
      { file: 'src/applications/__probe__/Gone.tsx', ruleId: 'distinct-radii', reason: 'stale', issue: 3305 },
    ];
    const result = evaluateComposition(scanComposition([]), [], stale, 1);
    expect(gateExitCode('advisory', result)).toBe(2);
    expect(gateExitCode('strict', result)).toBe(2);
  });

  it('a malformed waiver returns 2 in advisory', () => {
    const bad: CompositionWaiver[] = [
      { file: FILE, ruleId: 'distinct-radii', reason: '', issue: 3305 },
    ];
    const result = evaluateComposition(scanComposition([]), [], bad, 1);
    expect(gateExitCode('advisory', result)).toBe(2);
  });
});

describe('day-one ADVISORY reading of the real tree', () => {
  const hits = scanComposition(defaultCompositionTargets());
  const evaluation = evaluateComposition(
    hits,
    COMPOSITION_ALLOWLIST,
    COMPOSITION_WAIVERS,
    COMPOSITION_WAIVER_MAX,
  );

  it('the scanner sees the tree (non-vacuous: > 0 hits)', () => {
    expect(hits.length).toBeGreaterThan(0);
  });

  it('evaluates with no instrument error and no stale waiver', () => {
    expect(evaluation.errors).toEqual([]);
    expect(evaluation.staleWaivers).toEqual([]);
  });

  it('the advisory gate exits 0 (findings print, the build is not failed)', () => {
    const byRule = new Map<string, number>();
    for (const finding of evaluation.findings) {
      byRule.set(finding.ruleId, (byRule.get(finding.ruleId) ?? 0) + 1);
    }
    console.log(
      `COMPOSITION DAY-ONE ADVISORY READING: ${evaluation.findings.length} unwaived finding(s) across ${new Set(evaluation.findings.map((f) => f.file)).size} file(s)`,
      Object.fromEntries(byRule),
    );
    expect(gateExitCode(COMPOSITION_GATE_MODE, evaluation)).toBe(0);
  });
});

describe('committed data schema', () => {
  it('the landing mode is advisory (this landing)', () => {
    expect(COMPOSITION_GATE_MODE).toBe('advisory');
  });

  it('the waiver set is frozen at its derived cap', () => {
    expect(COMPOSITION_WAIVERS.length).toBe(COMPOSITION_WAIVER_MAX);
  });

  it('every waiver is well-formed and names a live issue (when any exist)', () => {
    for (const waiver of COMPOSITION_WAIVERS) {
      expect(waiver.file.length).toBeGreaterThan(0);
      expect(waiver.reason.trim().length).toBeGreaterThan(0);
      expect(Number.isInteger(waiver.issue) && waiver.issue > 0).toBe(true);
    }
  });

  it('the waiver set header records the derivation run (G-511, never hand-authored)', () => {
    expect(waiversSource).toMatch(/DERIVED, NOT HAND-AUTHORED/);
    expect(waiversSource).toMatch(/Derived at:/);
  });

  it('every allowlist entry is literal-pinned with reviewed, non-empty literals and a note', () => {
    for (const entry of COMPOSITION_ALLOWLIST) {
      expect(entry.file.length).toBeGreaterThan(0);
      expect(entry.literals.length).toBeGreaterThan(0);
      expect(entry.note.trim().length).toBeGreaterThan(0);
    }
  });
});
