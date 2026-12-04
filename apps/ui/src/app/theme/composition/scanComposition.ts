/**
 * Spec #3305 ST-1 - composition scanner (AC1 / R-1). POLICY-FREE.
 *
 * Detects composition-prop literals in the scanned sources *after stripping
 * comments*, and returns a `CompositionHit` for EVERY match - allowlist-blind
 * and waiver-blind. This is the producer stage (the `scanRawColors` analogue at
 * `theme/contrast/rawColorScan.ts`): the excuse layers (the literal-pinned
 * `COMPOSITION_ALLOWLIST` filter + the `COMPOSITION_WAIVERS` diff) live in
 * `evaluateComposition.evaluateComposition`, so there is exactly ONE source of
 * "what is a composition violation".
 *
 * The scan is NOT a line grep (research/47 sec 6.2 mechanism 4; research/49 Gap
 * D): it matches a DECLARED prop-name vocabulary (Chakra style props +
 * inline-style object keys) over comment-stripped source and reads the literal
 * argument with a balanced-delimiter read - the technique proven at
 * `rawColorScan.ts:59-105` (comment-strip :43-47, balanced call capture :70-84).
 * It captures string literals, numeric literals (including both arms of a
 * ternary) and quoted/braced values alike.
 *
 * Declared coverage boundary (G-445): a value supplied ENTIRELY by an identifier
 * (`boxShadow={boxShadow}`, `gap={tokens.space.md}`) or imported from the theme
 * contract is OUT of the literal vocabulary and produces no hit. Source order is
 * preserved within a file so the heading-order sub-predicate has a stable input.
 *
 * Read-only, deterministic, pure-of-side-effects; no browser, no new dependency.
 */

/** Rule-class tags carried by every hit (the `ruleClass` discriminants). */
export const RULE_CLASS = {
  radii: 'radii',
  shadows: 'shadows',
  gradients: 'gradients',
  spacing: 'spacing',
  heading: 'heading',
  spinner: 'spinner',
} as const;

/** One matched composition literal. */
export interface CompositionHit {
  /** POSIX-relative path (as supplied, normalised to forward slashes). */
  file: string;
  /** 1-based line of the matched literal. */
  line: number;
  /** The declared prop (or tag) the literal was read from. */
  prop: string;
  /** `normalizeCompositionLiteral`-normalised literal identity. */
  literal: string;
  /** The rule class this prop belongs to (`RULE_CLASS`). */
  ruleClass: string;
}

/**
 * Collapse the numeric and string spellings of ONE token to a single identity:
 * `gap={4}` and `gap="4"` are the SAME Chakra space token, so surrounding quotes
 * are stripped, whitespace collapsed and the value lower-cased. This is the
 * allowlist / waiver / distinct-count key.
 */
export function normalizeCompositionLiteral(literal: string): string {
  return literal
    .trim()
    .replace(/^['"`]/, '')
    .replace(/['"`]$/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/**
 * Strip block comments and line comments (including trailing ones) so prose -
 * issue refs, doc-comment radius mentions - can neither mask nor satisfy a
 * composition scan. `//` preceded by `:` is preserved so a URL inside a string
 * is not mistaken for a comment. Mirrors `rawColorScan.ts:43-47`.
 */
function stripComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:\\])\/\/.*$/gm, '$1');
}

/**
 * Test/spec and declaration files are not "feature components" (AC3). MIRRORED
 * verbatim from `rawColorScan.ts:108`; `scanComposition.test.ts` asserts the two
 * predicates are byte-equal so the two gates agree on what a source file is.
 */
export const NON_SOURCE = /(?:^|\/)(?:__tests__|__mocks__)(?:\/|$)|\.(?:test|spec)\.(?:ts|tsx)$/;

/**
 * The scale AUTHORITY (`apps/ui/src/app/theme/**`) DEFINES the radius/shadow/
 * space scales; scanning it would flag the definitions themselves. Applied to
 * the repo-root path so the exclusion is the named root (CR-1).
 */
export const NON_COMPOSITION = /^apps\/ui\/src\/app\/theme\//;

// --- literal capture ---------------------------------------------------------

interface LiteralAt {
  raw: string;
  index: number;
}

/** Index of the `}` that closes the `{` at `open` (balanced read), or -1. */
function matchBrace(code: string, open: number): number {
  let depth = 0;
  for (let i = open; i < code.length; i += 1) {
    const ch = code[i];
    if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

/** String and numeric literals inside a brace-wrapped expression (`{...}`). */
function extractLiterals(inner: string, base: number): LiteralAt[] {
  const out: LiteralAt[] = [];
  const stringRe = /'[^'\n]*'|"[^"\n]*"/g;
  let m: RegExpExecArray | null;
  while ((m = stringRe.exec(inner)) !== null) {
    out.push({ raw: m[0], index: base + m.index });
  }
  const numberRe = /\b\d+(?:\.\d+)?\b/g;
  while ((m = numberRe.exec(inner)) !== null) {
    const at = base + m.index;
    // Skip a digit run that is part of an already-captured string literal.
    if (out.some((o) => at >= o.index && at < o.index + o.raw.length)) continue;
    out.push({ raw: m[0], index: at });
  }
  return out;
}

/**
 * Read the literal arguments of a prop value beginning at `start`. Returns null
 * when the value is an identifier / opaque expression (the declared boundary).
 */
function readValueLiterals(code: string, start: number): LiteralAt[] | null {
  let i = start;
  while (i < code.length && /\s/.test(code[i])) i += 1;
  if (i >= code.length) return null;
  const ch = code[i];
  if (ch === '"' || ch === "'") {
    const end = code.indexOf(ch, i + 1);
    if (end === -1) return null;
    return [{ raw: code.slice(i, end + 1), index: i }];
  }
  if (ch === '`') {
    const end = code.indexOf('`', i + 1);
    if (end === -1) return null;
    const inner = code.slice(i + 1, end);
    if (inner.includes('${')) return null; // dynamic - out of vocabulary
    return [{ raw: '`' + inner + '`', index: i }];
  }
  if (ch === '{') {
    const end = matchBrace(code, i);
    if (end === -1) return null;
    return extractLiterals(code.slice(i + 1, end), i + 1);
  }
  const num = /^-?\d+(?:\.\d+)?/.exec(code.slice(i));
  if (num) return [{ raw: num[0], index: i }];
  return null;
}

// --- prop vocabulary ---------------------------------------------------------

const CLASS_OF: Readonly<Record<string, string>> = {
  borderRadius: RULE_CLASS.radii,
  boxShadow: RULE_CLASS.shadows,
  bgGradient: RULE_CLASS.gradients,
  backgroundImage: RULE_CLASS.gradients,
};

function classOf(prop: string): string {
  return CLASS_OF[prop] ?? RULE_CLASS.spacing;
}

/** Multi-letter props may take a quoted, braced, or bare-numeric value. */
const MULTI_RE = /\b(borderRadius|boxShadow|backgroundImage|bgGradient|columnGap|rowGap|gap|space)\s*[=:]\s*/g;

/**
 * The one-letter Chakra shorthand (`p`/`m` and their axis forms). These are
 * JSX-attribute shapes only (`p={4}`, `p="4"`): requiring `=` (never an object
 * key `:`) plus a quoted/braced value keeps a plain `const m = 4` out.
 */
const SHORT_RE = /\b(px|py|pl|pr|pt|pb|mx|my|ml|mr|p|m)\s*=\s*/g;

function collect(
  code: string,
  file: string,
  lineOf: (index: number) => number,
  regex: RegExp,
  allowBareNumber: boolean,
  out: CompositionHit[],
): void {
  regex.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(code)) !== null) {
    const prop = m[1];
    const valueStart = regex.lastIndex;
    let literals = readValueLiterals(code, valueStart);
    if (!literals || literals.length === 0) continue;
    if (!allowBareNumber) {
      // Single-letter props: accept only a quoted or brace-wrapped value.
      const first = code.slice(valueStart).trimStart()[0];
      if (first !== '"' && first !== "'" && first !== '{') literals = [];
    }
    for (const lit of literals) {
      out.push({
        file,
        line: lineOf(lit.index),
        prop,
        literal: normalizeCompositionLiteral(lit.raw),
        ruleClass: classOf(prop),
      });
    }
  }
}

// --- heading / spinner markers ----------------------------------------------

const HEADING_AS = /\bas\s*=\s*(?:\{\s*)?['"`]h([1-6])['"`](?:\s*\})?/g;
const HEADING_TAG = /<h([1-6])(?:\s|>|\/)/g;
const SPINNER_RE = /\bSpinner\b/g;
const SKELETON_RE = /\bSkeleton\b/g;

function collectHeadings(
  code: string,
  file: string,
  lineOf: (index: number) => number,
  out: CompositionHit[],
): void {
  for (const regex of [HEADING_AS, HEADING_TAG]) {
    regex.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = regex.exec(code)) !== null) {
      out.push({
        file,
        line: lineOf(m.index),
        prop: 'as',
        literal: `h${m[1]}`,
        ruleClass: RULE_CLASS.heading,
      });
    }
  }
}

function collectSpinners(
  code: string,
  file: string,
  lineOf: (index: number) => number,
  out: CompositionHit[],
): void {
  for (const [regex, name] of [
    [SPINNER_RE, 'spinner'],
    [SKELETON_RE, 'skeleton'],
  ] as const) {
    regex.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = regex.exec(code)) !== null) {
      out.push({
        file,
        line: lineOf(m.index),
        prop: m[0],
        literal: name,
        ruleClass: RULE_CLASS.spinner,
      });
    }
  }
}

// --- producer ----------------------------------------------------------------

/**
 * Scan provided sources and return EVERY composition hit (policy-free - the
 * allowlist and waivers are applied by `evaluateComposition`, never here). A hit
 * carries its exact `{file, line, prop, literal, ruleClass}` so the evaluator can
 * pin it.
 */
export function scanComposition(
  input: ReadonlyArray<{ path: string; source: string }>,
): CompositionHit[] {
  const hits: CompositionHit[] = [];
  for (const { path, source } of input) {
    const file = path.replace(/\\/g, '/');
    const code = stripComments(source);
    const lineStarts = buildLineStarts(code);
    const lineOf = (index: number): number => lineAt(lineStarts, index);
    collect(code, file, lineOf, MULTI_RE, true, hits);
    collect(code, file, lineOf, SHORT_RE, false, hits);
    collectHeadings(code, file, lineOf, hits);
    collectSpinners(code, file, lineOf, hits);
  }
  return hits;
}

function buildLineStarts(code: string): number[] {
  const starts = [0];
  for (let i = 0; i < code.length; i += 1) if (code[i] === '\n') starts.push(i + 1);
  return starts;
}

function lineAt(starts: number[], index: number): number {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid] <= index) lo = mid;
    else hi = mid - 1;
  }
  return lo + 1;
}

/**
 * The scanned roots: `apps/ui/src/**\/*.{ts,tsx}` MINUS `NON_SOURCE` (test/spec
 * and mock files) MINUS `NON_COMPOSITION` (`apps/ui/src/app/theme/**`, the scale
 * authority). Repo-root POSIX paths so allowlist/waiver entries are stable.
 */
export function defaultCompositionTargets(): Array<{ path: string; source: string }> {
  const modules = import.meta.glob('/src/**/*.{ts,tsx}', {
    query: '?raw',
    import: 'default',
    eager: true,
  }) as Record<string, string>;

  const targets: Array<{ path: string; source: string }> = [];
  for (const [key, source] of Object.entries(modules)) {
    const path = `apps/ui${key}`;
    if (NON_SOURCE.test(key) || path.endsWith('.d.ts') || NON_COMPOSITION.test(path)) continue;
    targets.push({ path, source });
  }
  targets.sort((a, b) => a.path.localeCompare(b.path));
  return targets;
}
