/**
 * The DECLARED-DATA CAPS pins (Spec #3240, ST-3; R-2.3).
 *
 * `fredo-app check` must refuse exactly what the installer refuses: the same
 * `code`, the same `field`, and the same `detail` for the same input. Four rules,
 * in the installer's order — the table count, one table's row ceiling, a present
 * `retention` with no integer `maxRows`, and the per-package row total — where
 * every limit is INCLUSIVE (exactly the limit passes, limit + 1 is refused).
 *
 * The numbers are NOT re-typed from memory: they are read from the schema's
 * `x-fredo-data-caps` extension (the ONE machine-readable artefact both sides
 * read), and this file pins that the artefact carries the plan's values. So a
 * kit literal that drifts from the artefact, or an artefact that drifts from the
 * parser, reddens here — that is the drift gate's kit-side half.
 *
 * Every case drives the REAL command through `node <bin>` (the channel QA's
 * F-11.14 uses), never an import of the validator's internals.
 *
 * Run with: node --test packages/fredo-authoring/__tests__/caps.test.mjs
 */

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { loadSchema } from '../lib/validate.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PACKAGE_ROOT = path.resolve(HERE, '..');
const REPO_ROOT = path.resolve(PACKAGE_ROOT, '..', '..');
const BIN = path.join(PACKAGE_ROOT, 'bin', 'fredo-app.mjs');
const TMP_ROOT = path.join(REPO_ROOT, '.opencode', 'tmp', '3240', 'authoring-caps-test');

/** The caps as the artefact publishes them — the numbers every case is built from. */
const CAPS = loadSchema()['x-fredo-data-caps'];

/** Run the CLI and capture { status, stdout, stderr }. */
function run(args, cwd = REPO_ROOT) {
  try {
    const stdout = execFileSync(process.execPath, [BIN, ...args], {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return { status: 0, stdout, stderr: '' };
  } catch (error) {
    return {
      status: error.status ?? 1,
      stdout: String(error.stdout ?? ''),
      stderr: String(error.stderr ?? ''),
    };
  }
}

/** Write a package directory with a manifest and the two entry files. */
function writePackage(root, manifest) {
  mkdirSync(root, { recursive: true });
  writeFileSync(path.join(root, 'fredo-app.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  writeFileSync(path.join(root, 'index.html'), '<!doctype html><html><body></body></html>\n', 'utf8');
  writeFileSync(path.join(root, 'main.js'), "export function mount(ctx) { ctx.root.textContent = 'ok'; }\n", 'utf8');
}

function validManifest(overrides = {}) {
  return {
    manifestVersion: 1,
    id: 'com-example-caps',
    displayName: 'Caps',
    version: '1.0.0',
    engines: { fredo: '>=0.1.0' },
    entry: { document: 'index.html', module: 'main.js' },
    ...overrides,
  };
}

/** One legal table declaration; `retention === undefined` OMITS the key. */
function table(name, retention) {
  const declaration = {
    name,
    primaryKey: ['id'],
    columns: [{ name: 'id', type: 'TEXT', nullable: false, owner: 'application' }],
  };
  if (retention !== undefined) declaration.retention = retention;
  return declaration;
}

/** `count` legal tables, each declaring the SAME `retention` (or none). */
function tables(count, retention) {
  return Array.from({ length: count }, (_, index) => table(`table_${index}`, retention));
}

function withTables(tablesDeclared) {
  return validManifest({ capabilities: { version: 1, data: { tables: tablesDeclared } } });
}

let caseRoot = null;
let caseIndex = 0;

/** Author a package dir and run `check --json` on it. */
function check(manifest) {
  caseIndex += 1;
  const dir = path.join(caseRoot, `case-${caseIndex}`);
  writePackage(dir, manifest);
  const { status, stdout, stderr } = run(['check', dir, '--json']);
  let payload = null;
  try {
    payload = JSON.parse(stdout);
  } catch {
    assert.fail(`the CLI did not print JSON (exit ${status}): ${stdout}${stderr}`);
  }
  return { status, payload };
}

test.before(() => {
  mkdirSync(TMP_ROOT, { recursive: true });
  caseRoot = mkdtempSync(path.join(TMP_ROOT, 'caps-'));
});

test.after(() => {
  if (caseRoot !== null) rmSync(caseRoot, { recursive: true, force: true });
});

test('the schema publishes the caps as data, with the plan values and inclusive limits', () => {
  assert.ok(CAPS, 'the schema must carry an x-fredo-data-caps extension');
  assert.equal(CAPS.maxTables, 16);
  assert.equal(CAPS.maxRowsPerTable, 10000);
  assert.equal(CAPS.maxRowsPerPackage, 100000);
  assert.equal(CAPS.rowsPerTableDefault, 10000);
  assert.equal(CAPS.limitsAreInclusive, true);
  assert.deepEqual(CAPS.notExpressibleInJsonSchema, [
    'the per-package row total (a sum over the array, which JSON Schema cannot express)',
    'the per-table default for a table that declares no retention object',
  ]);
});

test('R-1.1: exactly the table cap installs, one more is refused with the count message', () => {
  // Built so the COUNT is the only possible cause: every table declares a small
  // row bound, so the declared total stays far under the package budget.
  const atCap = check(withTables(tables(CAPS.maxTables, { maxRows: 100 })));
  assert.equal(atCap.status, 0, JSON.stringify(atCap.payload));
  assert.equal(atCap.payload.valid, true);
  assert.deepEqual(atCap.payload.violations, []);

  const over = check(withTables(tables(CAPS.maxTables + 1, { maxRows: 100 })));
  assert.notEqual(over.status, 0);
  assert.equal(over.payload.valid, false);
  assert.deepEqual(over.payload.violations, [
    {
      code: 'manifest_invalid_field',
      field: 'capabilities.data.tables',
      detail:
        `capabilities.data.tables declares ${CAPS.maxTables + 1} tables; an installed application ` +
        `may declare at most ${CAPS.maxTables} (the first table beyond the limit is ` +
        `capabilities.data.tables[${CAPS.maxTables}] "table_${CAPS.maxTables}").`,
    },
  ]);
});

test('R-1.2: exactly the row ceiling installs, one more is refused at ITS index', () => {
  // The over-cap table sits at index 3, so a rule reporting index 0 (or a bare
  // array path) cannot pass this case.
  const atCap = tables(4, { maxRows: 100 });
  atCap[3] = table('events', { maxRows: CAPS.maxRowsPerTable });
  const atCapRun = check(withTables(atCap));
  assert.equal(atCapRun.status, 0, JSON.stringify(atCapRun.payload));
  assert.deepEqual(atCapRun.payload.violations, []);

  const over = tables(4, { maxRows: 100 });
  over[3] = table('events', { maxRows: CAPS.maxRowsPerTable + 1 });
  const overRun = check(withTables(over));
  assert.notEqual(overRun.status, 0);
  assert.deepEqual(overRun.payload.violations, [
    {
      code: 'manifest_invalid_field',
      field: 'capabilities.data.tables[3].retention.maxRows',
      detail:
        `capabilities.data.tables[3] ("events") declares maxRows ${CAPS.maxRowsPerTable + 1}; an ` +
        `installed application may declare at most ${CAPS.maxRowsPerTable} rows per table.`,
    },
  ]);
});

test('R-3.2: a present retention without an integer maxRows is refused in all three shapes', () => {
  const expectedDetail =
    `capabilities.data.tables[0] ("notes") declares a retention object without an integer ` +
    `maxRows; an installed application's tables must carry a row bound, so declare maxRows ` +
    `(at most ${CAPS.maxRowsPerTable}); "maxRows": null and a ttlDays-only retention are ` +
    `refused because either leaves the table with no row bound at all.`;
  for (const retention of [{ maxRows: null }, { ttlDays: 30 }, {}]) {
    const { status, payload } = check(withTables([table('notes', retention)]));
    assert.notEqual(status, 0, `retention ${JSON.stringify(retention)} must be refused`);
    assert.deepEqual(payload.violations, [
      {
        code: 'manifest_invalid_field',
        field: 'capabilities.data.tables[0].retention.maxRows',
        detail: expectedDetail,
      },
    ]);
  }
});

test('R-3.1: exactly the package row total installs, one table more is refused at the crossing', () => {
  // Both packages are under the 16-table count, so the TOTAL is the only cause.
  const atCap = 10;
  const atCapRun = check(withTables(tables(atCap, { maxRows: CAPS.maxRowsPerTable })));
  assert.equal(atCapRun.status, 0, JSON.stringify(atCapRun.payload));
  assert.deepEqual(atCapRun.payload.violations, []);

  const over = 11;
  const overRun = check(withTables(tables(over, { maxRows: CAPS.maxRowsPerTable })));
  assert.notEqual(overRun.status, 0);
  assert.deepEqual(overRun.payload.violations, [
    {
      code: 'manifest_invalid_field',
      field: 'capabilities.data.tables',
      detail:
        `capabilities.data.tables declares a total of ${CAPS.maxRowsPerTable * over} rows ` +
        `across ${over} tables; an installed application may declare at most ` +
        `${CAPS.maxRowsPerPackage} rows in total (the running total first exceeds the limit at ` +
        `capabilities.data.tables[10] "table_10").`,
    },
  ]);
});

test('R-3.1 default arm: tables with NO retention sum their default budget', () => {
  // No table declares `maxRows` at all, so the default arm alone crosses the total.
  const count = CAPS.maxRowsPerPackage / CAPS.rowsPerTableDefault; // ten tables at the default
  const atCapRun = check(withTables(tables(count)));
  assert.equal(atCapRun.status, 0, JSON.stringify(atCapRun.payload));

  const overRun = check(withTables(tables(count + 1)));
  assert.notEqual(overRun.status, 0);
  assert.equal(overRun.payload.violations[0].field, 'capabilities.data.tables');
  assert.match(overRun.payload.violations[0].detail, /a total of 110000 rows across 11 tables/);
  assert.match(overRun.payload.violations[0].detail, /capabilities\.data\.tables\[10\] "table_10"/);
});

test('controls: tables: [], no capabilities, and a table with no retention key are all valid', () => {
  const emptyTables = check(withTables([]));
  assert.equal(emptyTables.status, 0, JSON.stringify(emptyTables.payload));
  assert.deepEqual(emptyTables.payload.violations, []);

  const noCapabilities = check(validManifest());
  assert.equal(noCapabilities.status, 0, JSON.stringify(noCapabilities.payload));
  assert.deepEqual(noCapabilities.payload.violations, []);

  const noRetention = check(withTables(tables(2)));
  assert.equal(noRetention.status, 0, JSON.stringify(noRetention.payload));
  assert.deepEqual(noRetention.payload.violations, []);
});

test('shape rules keep precedence: a malformed table outranks the caps', () => {
  // Seventeen tables would breach the count, but table 0 has no `name`, so the
  // kit must report that field — the installer's precedence (caps run LAST).
  const malformed = tables(CAPS.maxTables + 1, { maxRows: 100 });
  delete malformed[0].name;
  const malformedRun = check(withTables(malformed));
  assert.notEqual(malformedRun.status, 0);
  assert.equal(malformedRun.payload.violations[0].field, 'capabilities.data.tables[0]');
  assert.match(malformedRun.payload.violations[0].detail, /`name` is required/);

  // `source` is refused FIRST inside a table, so even an over-cap list reports it.
  const sourced = tables(CAPS.maxTables + 1, { maxRows: 100 });
  sourced[2].source = 'sessions';
  const sourcedRun = check(withTables(sourced));
  assert.notEqual(sourcedRun.status, 0);
  assert.equal(sourcedRun.payload.violations[0].field, 'capabilities.data.tables[2].source');
});
