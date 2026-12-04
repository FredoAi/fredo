/**
 * Spec #3305 ST-1 - focused unit checks for the composition scanner.
 * Pure (no browser, no fs): all inputs are controlled fixtures. The oracle is the
 * return value of `scanComposition` / `normalizeCompositionLiteral`.
 */

import { describe, expect, it } from 'vitest';
import {
  NON_COMPOSITION,
  NON_SOURCE,
  defaultCompositionTargets,
  normalizeCompositionLiteral,
  scanComposition,
} from '../scanComposition';
import rawColorScanSource from '../../contrast/rawColorScan.ts?raw';

describe('normalizeCompositionLiteral', () => {
  it('collapses the numeric and string spellings of one token', () => {
    expect(normalizeCompositionLiteral('4')).toBe('4');
    expect(normalizeCompositionLiteral('"4"')).toBe('4');
    expect(normalizeCompositionLiteral("'4'")).toBe('4');
    expect(normalizeCompositionLiteral('  "4" ')).toBe('4');
  });

  it('collapses whitespace and lower-cases', () => {
    expect(normalizeCompositionLiteral('VAR(--RADIUS)')).toBe('var(--radius)');
    expect(normalizeCompositionLiteral('0 1px   2px')).toBe('0 1px 2px');
  });
});

describe('scanComposition - detection', () => {
  it('captures a quoted borderRadius literal (ruleClass radii)', () => {
    const hits = scanComposition([
      { path: 'src/applications/__probe__/Radii.tsx', source: '<Box borderRadius="8px" />' },
    ]);
    expect(hits).toEqual([
      {
        file: 'src/applications/__probe__/Radii.tsx',
        line: 1,
        prop: 'borderRadius',
        literal: '8px',
        ruleClass: 'radii',
      },
    ]);
  });

  it('captures a braced numeric spacing value and a bare inline-style object key', () => {
    const hits = scanComposition([
      {
        path: 'src/applications/__probe__/Space.tsx',
        source: '<Box gap={4} style={{ gap: "12px" }} />',
      },
    ]);
    expect(hits.map((h) => [h.prop, h.literal, h.ruleClass])).toEqual([
      ['gap', '4', 'spacing'],
      ['gap', '12px', 'spacing'],
    ]);
  });

  it('captures BOTH arms of a ternary', () => {
    const hits = scanComposition([
      {
        path: 'src/applications/__probe__/Ternary.tsx',
        source: "borderRadius={isMax ? '0px' : '8px'}",
      },
    ]);
    expect(hits.map((h) => h.literal).sort()).toEqual(['0px', '8px']);
    expect(hits.every((h) => h.ruleClass === 'radii')).toBe(true);
  });

  it('captures bgGradient and backgroundImage as gradients', () => {
    const hits = scanComposition([
      {
        path: 'src/applications/__probe__/Grad.tsx',
        source: 'bgGradient="linear-gradient(a,b)"\nbackgroundImage="linear-gradient(c,d)"',
      },
    ]);
    expect(hits.map((h) => h.ruleClass)).toEqual(['gradients', 'gradients']);
    expect(hits.map((h) => h.line)).toEqual([1, 2]);
  });

  it('captures heading levels from <Heading as="hN"> and bare <hN> tags', () => {
    const hits = scanComposition([
      {
        path: 'src/applications/__probe__/Head.tsx',
        source: '<Heading as="h2">A</Heading>\n<h4>B</h4>',
      },
    ]);
    expect(hits).toEqual([
      { file: 'src/applications/__probe__/Head.tsx', line: 1, prop: 'as', literal: 'h2', ruleClass: 'heading' },
      { file: 'src/applications/__probe__/Head.tsx', line: 2, prop: 'as', literal: 'h4', ruleClass: 'heading' },
    ]);
  });

  it('captures Spinner and Skeleton as the spinner class', () => {
    const hits = scanComposition([
      { path: 'src/applications/__probe__/Load.tsx', source: '<Spinner />\n<Skeleton />' },
    ]);
    expect(hits.map((h) => [h.literal, h.ruleClass])).toEqual([
      ['spinner', 'spinner'],
      ['skeleton', 'spinner'],
    ]);
  });

  it('strips block and trailing line comments before scanning', () => {
    const hits = scanComposition([
      {
        path: 'src/applications/__probe__/Comments.tsx',
        source: 'borderRadius="4px"; // borderRadius="99px"\n/* borderRadius="88px" */\n',
      },
    ]);
    expect(hits.map((h) => h.literal)).toEqual(['4px']);
  });
});

describe('scanComposition - declared coverage boundary (G-445)', () => {
  it('does NOT capture an identifier-valued prop', () => {
    const hits = scanComposition([
      {
        path: 'src/applications/__probe__/Ident.tsx',
        source: 'boxShadow={boxShadow} gap={tokens.space.md}\n',
      },
    ]);
    expect(hits).toEqual([]);
  });

  it('does NOT capture a dynamic template literal', () => {
    const hits = scanComposition([
      { path: 'src/applications/__probe__/Tmpl.tsx', source: 'borderRadius={`${r}px`}' },
    ]);
    expect(hits).toEqual([]);
  });

  it('ignores a plain `const m = 4` (single-letter shorthand requires a JSX-shaped value)', () => {
    const hits = scanComposition([
      { path: 'src/applications/__probe__/Var.tsx', source: 'const m = 4;' },
    ]);
    expect(hits).toEqual([]);
  });
});

describe('scanComposition - policy-free', () => {
  it('returns every hit for a file with no allowlist/waiver context', () => {
    const hits = scanComposition([
      {
        path: 'src/applications/__probe__/Many.tsx',
        source: 'borderRadius="4px" borderRadius="6px" borderRadius="8px" borderRadius="10px"',
      },
    ]);
    expect(hits).toHaveLength(4);
  });
});

describe('NON_SOURCE parity with the contrast producer (CR-3)', () => {
  it('is byte-equal to rawColorScan.ts\'s NON_SOURCE predicate', () => {
    const match = rawColorScanSource.match(/const NON_SOURCE = \/(.+)\/;/);
    expect(match, 'NON_SOURCE not found in rawColorScan.ts').not.toBeNull();
    const mirror = new RegExp((match as RegExpMatchArray)[1]);
    // Same pattern source (both are flagless), so the two gates agree by construction.
    expect(NON_SOURCE.source).toBe(mirror.source);
  });

  it('classifies the same sample paths identically to the contrast predicate', () => {
    const mirror = /(?:^|\/)(?:__tests__|__mocks__)(?:\/|$)|\.(?:test|spec)\.(?:ts|tsx)$/;
    const samples = [
      '/src/applications/foo/Bar.tsx',
      '/src/applications/__tests__/Bar.test.ts',
      '/src/applications/foo/Bar.spec.tsx',
      '/src/applications/__mocks__/Thing.ts',
    ];
    for (const path of samples) {
      expect(NON_SOURCE.test(path)).toBe(mirror.test(path));
    }
  });
});

describe('defaultCompositionTargets', () => {
  const targets = defaultCompositionTargets();

  it('covers the product source under applications/ and carries sources', () => {
    const paths = targets.map((t) => t.path);
    expect(paths.some((p) => p.includes('dev-mode/components/DevMode.tsx'))).toBe(true);
    expect(paths.every((p) => p.startsWith('apps/ui/src/'))).toBe(true);
    expect(targets.length).toBeGreaterThan(50);
    expect(targets.every((t) => t.source.length > 0)).toBe(true);
  });

  it('excludes the scale authority (apps/ui/src/app/theme/**) and test/spec files', () => {
    for (const { path } of targets) {
      expect(NON_COMPOSITION.test(path), `theme path leaked: ${path}`).toBe(false);
      expect(/(?:__tests__|__mocks__)/.test(path), `test path leaked: ${path}`).toBe(false);
      expect(/\.(?:test|spec)\.tsx?$/.test(path), `spec path leaked: ${path}`).toBe(false);
    }
  });

  it('excludes the composition gate\'s own module', () => {
    expect(targets.some((t) => t.path.includes('/app/theme/composition/'))).toBe(false);
  });
});
