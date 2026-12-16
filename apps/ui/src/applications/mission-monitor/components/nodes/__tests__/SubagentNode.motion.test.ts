/**
 * SubagentNode.motion.test.ts — Spec #3464 Fix 3 / Fix 4 (QA row
 * A11Y-REDUCED-MOTION; A11Y-FOCUS static evidence).
 *
 * jsdom cannot resolve a CSS module's shipped stylesheet, so a computed-style
 * assertion here would be a false pin. What is pinned instead is the SOURCE
 * CONTRACT — the same static-source idiom as `avatarAnimationSource.test.ts`:
 *
 *   1. `MonitorNode.module.css` ships `@media (prefers-reduced-motion: reduce)`
 *      suppressing the card transition (`.subagentNode { transition: none; }`)
 *      and the awaiting loading dots (`.loadingDot { animation: none; }`), while
 *      the normal-motion declarations still exist OUTSIDE the block (the
 *      non-vacuous control — an empty file must redden this pin).
 *   2. `SubagentNode.tsx` carries NO inline `transition:` style (an inline style
 *      outranks a normal stylesheet rule and would defeat the reduce block), and
 *      applies the stylesheet class (`styles.subagentNode`) on the card.
 *   3. The card is keyboard-focusable via `useNodeKeyboardOpen` (`tabIndex: 0`),
 *      and the app-wide `:focus-visible` ring rule exists in `system.ts`
 *      (`globalFocusVisible.test.ts` pins the same rule at the theme level).
 *
 * Mutations that must redden:
 *   · delete the reduced-motion block or either rule → (1) fails;
 *   · move the transition back to an inline style → (2) fails;
 *   · drop `tabIndex: 0` / the keyboard-open wiring → (3) fails.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const readSource = (relative: string): string =>
  readFileSync(fileURLToPath(new URL(relative, import.meta.url)), 'utf8');

/** Strip block comments and line comments (keeping string content). */
const stripComments = (source: string): string =>
  source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');

const REDUCE_MEDIA = '@media (prefers-reduced-motion: reduce)';

/** Returns the index of the closing brace of the block opened at `openIndex`. */
function matchingBrace(source: string, openIndex: number): number {
  let depth = 0;
  for (let i = openIndex; i < source.length; i += 1) {
    if (source[i] === '{') depth += 1;
    else if (source[i] === '}') {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  throw new Error('unbalanced brace block');
}

/** The interior of the `@media (prefers-reduced-motion: reduce)` block. */
function reduceBlockInterior(css: string): string {
  const start = css.indexOf(REDUCE_MEDIA);
  expect(start, 'MonitorNode.module.css must keep its reduced-motion media block').toBeGreaterThan(
    -1,
  );
  const open = css.indexOf('{', start);
  const close = matchingBrace(css, open);
  return css.slice(open + 1, close);
}

/** Everything OUTSIDE the reduced-motion block (the normal-motion rules). */
function outsideReduce(css: string): string {
  const start = css.indexOf(REDUCE_MEDIA);
  if (start === -1) return css;
  const open = css.indexOf('{', start);
  const close = matchingBrace(css, open);
  return `${css.slice(0, start)}\n${css.slice(close + 1)}`;
}

describe('#3464 A11Y-REDUCED-MOTION — MonitorNode.module.css source contract', () => {
  const css = stripComments(readSource('../MonitorNode.module.css'));
  const reduce = reduceBlockInterior(css);
  const normal = outsideReduce(css);

  it('the reduced-motion block suppresses the SubagentNode card transition', () => {
    expect(reduce).toMatch(/\.subagentNode\s*\{[^}]*transition:\s*none\s*;/);
  });

  it('the reduced-motion block suppresses the awaiting loading-dot animation', () => {
    expect(reduce).toMatch(/\.loadingDot\s*\{[^}]*animation:\s*none\s*;/);
  });

  it('non-vacuous control: the normal-motion .subagentNode 0.3s border-color/box-shadow transition still exists OUTSIDE the reduce block', () => {
    expect(normal).toMatch(
      /\.subagentNode\s*\{[^}]*transition:\s*border-color\s+0\.3s\s+ease,\s*box-shadow\s+0\.3s\s+ease\s*;/,
    );
  });

  it('non-vacuous control: the normal-motion loading-dot pulse animation still exists OUTSIDE the reduce block', () => {
    expect(normal).toMatch(
      /\.loadingDot\s*\{[^}]*animation:\s*pulse-dot\s+1\.4s\s+ease-in-out\s+infinite\s*;/,
    );
  });
});

describe('#3464 SubagentNode.tsx — no inline transition; stylesheet class applied; keyboard-focusable', () => {
  const tsx = stripComments(readSource('../SubagentNode.tsx'));
  const focusContext = stripComments(readSource('../../NodeFocusContext.tsx'));

  it('carries NO inline `transition:` style (the stylesheet + reduce block are the one owner)', () => {
    expect(tsx).not.toMatch(/\btransition\s*:/);
    expect(tsx).not.toMatch(/WebkitTransition/);
  });

  it('applies the stylesheet class carrying the transition (`styles.subagentNode`) on the card container', () => {
    expect(tsx).toMatch(/className=\{\s*`[^`]*styles\.subagentNode/);
    expect(tsx).toContain('styles.nodeContainer');
  });

  it('the card is keyboard-focusable: useNodeKeyboardOpen wired, and it supplies tabIndex 0', () => {
    expect(tsx).toContain('useNodeKeyboardOpen');
    expect(tsx).toMatch(/useNodeKeyboardOpen\(data\)/);
    expect(tsx).toMatch(/\{\.\.\.keyboardProps\}/);
    expect(focusContext).toMatch(/tabIndex:\s*0/);
    expect(focusContext).toMatch(/if\s*\(e\.key\s*===\s*['"]Enter['"]\)/);
  });

  it('the app-wide :focus-visible ring rule exists in system.ts (globalFocusVisible.test.ts pins it at theme level)', () => {
    const system = stripComments(readSource('../../../../../app/theme/system.ts'));
    expect(system).toMatch(/['"]?:focus-visible['"]?\s*:/);
    expect(system).toContain("outline: '2px solid var(--accent-strong)'");
    expect(system).toContain("outlineOffset: '2px'");
  });
});
