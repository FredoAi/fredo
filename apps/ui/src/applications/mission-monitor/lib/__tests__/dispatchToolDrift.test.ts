/**
 * dispatchToolDrift.test.ts — Spec #3464 R-3.1 / R-3.2 (QA row F-63), the
 * binding cross-layer drift test for the subagent-dispatch-tool vocabulary.
 *
 * The accepted set `["subagent", "task"]` is declared ONCE per layer:
 *   - plugin: apps/opencode-plugin/src/dispatch-tools.ts
 *   - Rust:   apps/tauri/src-tauri/crates/telemetry-domain/src/attrs.rs
 *   - UI:     apps/ui/src/applications/mission-monitor/lib/rowDerivation.ts
 *
 * This pin reads the three definition files AS TEXT (never imported) and
 * asserts ORDERED equality across all three AND exact equality to
 * `["subagent", "task"]`. It also scans the Consumer-Map files for residual
 * literal dispatch comparisons (the drift class: one consumer left on
 * `=== 'task'` while the shared predicate accepts the live `subagent` name),
 * and runs the same extractor + comparison over synthetic MUTATED sources as a
 * non-vacuity control (the extractor must fire and the comparison must
 * discriminate on both a widened and a narrowed set).
 *
 * Repo-root resolution mirrors the firstExisting idiom in
 * apps/ui/src/shared/components/companion/__tests__/fredoReplyStatus.test.ts:
 * vitest runs with cwd = apps/ui when the workspace filter is used, and with
 * cwd = repo root otherwise.
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

const repoPath = (...segments: string[]): string => resolve(process.cwd(), ...segments);

/** cwd-tolerant lookup: `apps/ui` when filtered, the repo root otherwise. */
function firstExisting(candidates: string[], label: string): string {
  const hit = candidates.find((candidate) => existsSync(candidate));
  if (!hit) throw new Error(`${label} not found (cwd=${process.cwd()})`);
  return hit;
}

function readRepoSource(relPath: string): string {
  // `apps/ui` when the workspace filter is used → repo root is two levels up;
  // the repo root itself is the other candidate.
  const file = firstExisting(
    [repoPath('..', '..', relPath), repoPath(relPath)],
    relPath,
  );
  return readFileSync(file, 'utf8');
}

const EXPECTED_DISPATCH_TOOL_NAMES = ['subagent', 'task'] as const;

const PLUGIN_DEFINITION = 'apps/opencode-plugin/src/dispatch-tools.ts';
const RUST_DEFINITION =
  'apps/tauri/src-tauri/crates/telemetry-domain/src/attrs.rs';
const UI_DEFINITION =
  'apps/ui/src/applications/mission-monitor/lib/rowDerivation.ts';

const DEFINITION_SOURCES = [
  { label: 'plugin', path: PLUGIN_DEFINITION },
  { label: 'rust', path: RUST_DEFINITION },
  { label: 'ui', path: UI_DEFINITION },
] as const;

/** The plan's Consumer Map — every consumer of the shared predicate. */
const CONSUMER_MAP = [
  'apps/ui/src/applications/mission-monitor/hooks/useMissionMonitor.ts',
  'apps/ui/src/applications/mission-monitor/lib/sessionMeta.ts',
  'apps/ui/src/applications/mission-monitor/lib/rowDerivation.ts',
  'apps/opencode-plugin/src/handlers/tool.ts',
  'apps/opencode-plugin/src/handlers/session.ts',
  'apps/tauri/src-tauri/crates/telemetry-domain/src/classifier/agent.rs',
  'apps/tauri/src-tauri/src/infrastructure/application_data/session_rollup.rs',
] as const;

/** Strip comments so a doc-comment mention of a legacy comparison can never
 *  false-positive the residual-literal scan (the scan is over code, and only
 *  over the named Consumer-Map files — never this test file). */
function stripComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1');
}

/**
 * Extract the `SUBAGENT_DISPATCH_TOOL_NAMES` literal array from a source text.
 * Matches the TypeScript `export const ... = [...] as const` and the Rust
 * `pub const ...: [&str; 2] = [...]` declaration shapes. Throws when the
 * declaration or its literal array is missing (never returns a vacuous []).
 */
const DECLARATION_PATTERN =
  /(?:export\s+)?(?:pub\s+)?const\s+SUBAGENT_DISPATCH_TOOL_NAMES\b[^=]*=\s*\[([^\]]*)\]/;

function extractDispatchToolNames(source: string): string[] {
  const match = DECLARATION_PATTERN.exec(source);
  if (!match) {
    throw new Error('SUBAGENT_DISPATCH_TOOL_NAMES declaration array not found');
  }
  const body = match[1];
  const names: string[] = [];
  const literal = /"([^"]*)"|'([^']*)'/g;
  let m: RegExpExecArray | null;
  while ((m = literal.exec(body)) !== null) {
    names.push(m[1] ?? m[2] ?? '');
  }
  if (names.length === 0) {
    throw new Error('SUBAGENT_DISPATCH_TOOL_NAMES array literal is empty');
  }
  return names;
}

/** The one three-way drift check: ordered equality across all three layers AND
 *  exact equality to the expected ordered pair. Shared with the mutation arm so
 *  the control exercises the SAME comparison the real assertion uses. */
function expectThreeWayNamesEquality(sources: { label: string; source: string }[]): void {
  expect(sources).toHaveLength(3);
  const extracted = sources.map(({ label, source }) => ({
    label,
    names: extractDispatchToolNames(source),
  }));
  for (const { label, names } of extracted) {
    expect(
      names,
      `${label}: SUBAGENT_DISPATCH_TOOL_NAMES must be exactly ${JSON.stringify([
        ...EXPECTED_DISPATCH_TOOL_NAMES,
      ])} in order`,
    ).toEqual([...EXPECTED_DISPATCH_TOOL_NAMES]);
  }
  // ORDERED equality across all three layers.
  expect(extracted[1].names, 'plugin ↔ rust ordered equality').toEqual(extracted[0].names);
  expect(extracted[2].names, 'plugin ↔ ui ordered equality').toEqual(extracted[0].names);
}

function syntheticDefinition(names: string[]): string {
  return `export const SUBAGENT_DISPATCH_TOOL_NAMES = [${names
    .map((name) => JSON.stringify(name))
    .join(', ')}] as const;\n`;
}

const definitionSources = DEFINITION_SOURCES.map(({ label, path }) => ({
  label,
  source: readRepoSource(path),
}));

// ── Assertion 1: three-way ordered equality + exact expected pair ────────────

describe('Spec #3464 F-63 — cross-layer SUBAGENT_DISPATCH_TOOL_NAMES drift', () => {
  it('reads the literal array from all three definition sources and asserts ordered equality across all three AND exact equality to ["subagent", "task"]', () => {
    expect(definitionSources.map((s) => s.label)).toEqual(['plugin', 'rust', 'ui']);
    for (const { source } of definitionSources) {
      expect(source.length).toBeGreaterThan(0);
      expect(source).toContain('SUBAGENT_DISPATCH_TOOL_NAMES');
    }

    expectThreeWayNamesEquality(definitionSources);
  });

  it('every definition source declares the predicate name too (plugin/ui isSubagentDispatchTool, rust is_subagent_dispatch_tool)', () => {
    const plugin = stripComments(readRepoSource(PLUGIN_DEFINITION));
    const ui = stripComments(readRepoSource(UI_DEFINITION));
    const rust = stripComments(readRepoSource(RUST_DEFINITION));
    expect(plugin).toMatch(/\bfunction\s+isSubagentDispatchTool\s*\(/);
    expect(ui).toMatch(/\bfunction\s+isSubagentDispatchTool\s*\(/);
    expect(rust).toMatch(/\bfn\s+is_subagent_dispatch_tool\s*\(/);
  });
});

// ── Assertion 3: non-vacuity mutation control ────────────────────────────────

describe('Spec #3464 F-63 — mutation control (extractor fires, comparison discriminates)', () => {
  it('a layer with ["subagent","task","spawn"] FAILS the same check', () => {
    const mutated = definitionSources.map((entry) =>
      entry.label === 'plugin'
        ? { ...entry, source: syntheticDefinition(['subagent', 'task', 'spawn']) }
        : entry,
    );
    expect(() => expectThreeWayNamesEquality(mutated)).toThrow();
  });

  it('a layer omitting "subagent" (["task"]) FAILS the same check', () => {
    const mutated = definitionSources.map((entry) =>
      entry.label === 'rust' ? { ...entry, source: syntheticDefinition(['task']) } : entry,
    );
    expect(() => expectThreeWayNamesEquality(mutated)).toThrow();
  });

  it('a reorder ["task","subagent"] FAILS ordered equality', () => {
    const mutated = definitionSources.map((entry) =>
      entry.label === 'ui'
        ? { ...entry, source: syntheticDefinition(['task', 'subagent']) }
        : entry,
    );
    expect(() => expectThreeWayNamesEquality(mutated)).toThrow();
  });

  it('an unparseable source (no declaration) throws rather than returning a vacuous empty list', () => {
    expect(() => extractDispatchToolNames('export const SOMETHING_ELSE = ["task"];')).toThrow();
  });
});

// ── Assertion 2: Consumer-Map predicate adoption + residual literal scan ─────

const RESIDUAL_DISPATCH_COMPARISONS: { label: string; pattern: RegExp }[] = [
  { label: 'comparison against "task"/\'task\'', pattern: /[=!]={1,2}\s*['"]task['"]/ },
  { label: 'reversed comparison against "task"/\'task\'', pattern: /['"]task['"]\s*[=!]={1,2}/ },
  {
    label: 'comparison against Some("task")',
    pattern: /[=!]={1,2}\s*Some\(\s*['"]task['"]\s*\)|[=!]={1,2}\s*Some\(\s*['"]tool\.task['"]\s*\)/,
  },
  {
    label: 'reversed comparison against Some("task")',
    pattern: /Some\(\s*['"]task['"]\s*\)\s*[=!]={1,2}/,
  },
  { label: 'quoted "tool.task" op literal', pattern: /['"]tool\.task['"]/ },
];

function splitDecisions(source: string): { code: string; hits: string[] } {
  const code = stripComments(source);
  const hits: string[] = [];
  for (const { label, pattern } of RESIDUAL_DISPATCH_COMPARISONS) {
    const match = pattern.exec(code);
    if (match) hits.push(`${label}: ${JSON.stringify(match[0])}`);
  }
  return { code, hits };
}

/** Files that import the predicate from the shared module (the three that
 *  define their own layer predicate — rowDerivation.ts — are handled below). */
const IMPORTING_CONSUMERS = [
  {
    path: 'apps/ui/src/applications/mission-monitor/hooks/useMissionMonitor.ts',
    predicate: 'isSubagentDispatchTool',
    importPattern:
      /import\s*\{[\s\S]*?\bisSubagentDispatchTool\b[\s\S]*?\}\s*from\s*['"]\.\.\/lib\/rowDerivation['"]/,
  },
  {
    path: 'apps/ui/src/applications/mission-monitor/lib/sessionMeta.ts',
    predicate: 'isSubagentDispatchTool',
    importPattern:
      /import\s*\{[\s\S]*?\bisSubagentDispatchTool\b[\s\S]*?\}\s*from\s*['"]\.\/rowDerivation['"]/,
  },
  {
    path: 'apps/opencode-plugin/src/handlers/tool.ts',
    predicate: 'isSubagentDispatchTool',
    importPattern:
      /import\s*\{[\s\S]*?\bisSubagentDispatchTool\b[\s\S]*?\}\s*from\s*['"]\.\.\/dispatch-tools['"]/,
  },
  {
    path: 'apps/opencode-plugin/src/handlers/session.ts',
    predicate: 'isSubagentDispatchTool',
    importPattern:
      /import\s*\{[\s\S]*?\bisSubagentDispatchTool\b[\s\S]*?\}\s*from\s*['"]\.\.\/dispatch-tools['"]/,
  },
  {
    path: 'apps/tauri/src-tauri/crates/telemetry-domain/src/classifier/agent.rs',
    predicate: 'is_subagent_dispatch_tool',
    importPattern:
      /use\s+crate::attrs::\{[\s\S]*?\bis_subagent_dispatch_tool\b[\s\S]*?\}/,
  },
] as const;

describe('Spec #3464 F-63 — Consumer Map uses the shared predicate and carries no residual literal comparison', () => {
  it('the Consumer Map names exactly the seven covered consumer files', () => {
    expect([...CONSUMER_MAP].sort()).toEqual([
      'apps/opencode-plugin/src/handlers/session.ts',
      'apps/opencode-plugin/src/handlers/tool.ts',
      'apps/tauri/src-tauri/crates/telemetry-domain/src/classifier/agent.rs',
      'apps/tauri/src-tauri/src/infrastructure/application_data/session_rollup.rs',
      'apps/ui/src/applications/mission-monitor/hooks/useMissionMonitor.ts',
      'apps/ui/src/applications/mission-monitor/lib/rowDerivation.ts',
      'apps/ui/src/applications/mission-monitor/lib/sessionMeta.ts',
    ]);
  });

  for (const consumer of IMPORTING_CONSUMERS) {
    it(`${consumer.path} imports and calls ${consumer.predicate}`, () => {
      const raw = readRepoSource(consumer.path);
      expect(raw.length).toBeGreaterThan(0);
      const { code, hits } = splitDecisions(raw);
      expect(hits, `${consumer.path} residual literal dispatch comparison`).toEqual([]);
      expect(code, `${consumer.path} must import ${consumer.predicate}`).toMatch(
        consumer.importPattern,
      );
      const identifierUses = (code.match(new RegExp(`\\b${consumer.predicate}\\b`, 'g')) ?? [])
        .length;
      // import + at least one call site
      expect(
        identifierUses,
        `${consumer.path} must USE ${consumer.predicate}, not only import it`,
      ).toBeGreaterThanOrEqual(2);
    });
  }

  it('apps/ui/src/applications/mission-monitor/lib/rowDerivation.ts defines the layer predicate and consumes it (definition file, not an importer)', () => {
    const raw = readRepoSource(
      'apps/ui/src/applications/mission-monitor/lib/rowDerivation.ts',
    );
    const { code, hits } = splitDecisions(raw);
    expect(hits).toEqual([]);
    expect(code).toMatch(/export\s+const\s+SUBAGENT_DISPATCH_TOOL_NAMES\b/);
    expect(code).toMatch(/export\s+function\s+isSubagentDispatchTool\s*\(/);
    const callSites = (code.match(/\bisSubagentDispatchTool\s*\(/g) ?? []).length;
    // definition + at least one consumer call site
    expect(callSites).toBeGreaterThanOrEqual(2);
  });

  it('apps/tauri/src-tauri/src/infrastructure/application_data/session_rollup.rs calls the qualified shared Rust predicate', () => {
    const raw = readRepoSource(
      'apps/tauri/src-tauri/src/infrastructure/application_data/session_rollup.rs',
    );
    const { code, hits } = splitDecisions(raw);
    expect(hits).toEqual([]);
    expect(code).toMatch(
      /telemetry_domain::attrs::is_subagent_dispatch_tool\b/,
    );
  });
});
