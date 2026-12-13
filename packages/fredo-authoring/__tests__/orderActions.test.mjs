/**
 * The DECLARED ORDER SURFACE pins (Spec #3291, ST-1; R-1a).
 *
 * The kit is the SECOND reader of the ONE declarability rule (G-494): for the
 * same manifest text it must report the same refusal `code` and the same dotted
 * `field` path as `applications/installed_apps/manifest.rs` +
 * `order_actions.rs`. This file ships the fixture PAIR — one valid
 * `manifestVersion: 2` package and one refused variant per rule — and drives the
 * REAL command (`node <bin> check --json`), never the validator's internals.
 *
 * The key sets, the declarable risk vocabulary and the argument-type vocabulary
 * are read from the generated schema inside the validator, so a kit literal that
 * drifts from the artifact reddens here (and the artifact's own drift gate in
 * `manifest.rs` reddens if the artifact drifts from the parser).
 *
 * Run with: node --test packages/fredo-authoring/__tests__/orderActions.test.mjs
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
const TMP_ROOT = path.join(REPO_ROOT, '.opencode', 'tmp', '3291', 'authoring-order-actions-test');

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
  writeFileSync(
    path.join(root, 'main.js'),
    "export function mount(ctx) { ctx.root.textContent = 'ok'; }\n",
    'utf8',
  );
}

/** The plan's valid v2 package: one `changing` row and one irreversible `destructive` row. */
function validV2Manifest() {
  return {
    manifestVersion: 2,
    id: 'com-example-notes',
    displayName: 'Notes',
    version: '1.0.0',
    engines: { fredo: '>=0.1.0' },
    entry: { document: 'index.html', module: 'main.js' },
    capabilities: {
      version: 1,
      orderActions: [
        {
          id: 'notes.create',
          label: 'Create note',
          description: 'Create a note with the given text.',
          risk: 'changing',
          undoable: true,
          args: [{ name: 'text', type: 'string', required: true }],
        },
        {
          id: 'notes.purge',
          label: 'Purge all notes',
          description: 'Delete every note irreversibly.',
          risk: 'destructive',
          undoable: false,
          consequence: 'Every note is deleted as soon as you confirm; this cannot be undone.',
          args: [],
        },
      ],
    },
  };
}

/** The same package with its single declaration row replaced. */
function withRow(row) {
  const manifest = validV2Manifest();
  manifest.capabilities.orderActions = [row];
  return manifest;
}

function row(overrides = {}) {
  return {
    id: 'notes.create',
    label: 'Create note',
    description: 'Create a note with the given text.',
    risk: 'changing',
    undoable: true,
    args: [{ name: 'text', type: 'string', required: true }],
    ...overrides,
  };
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
  caseRoot = mkdtempSync(path.join(TMP_ROOT, 'order-actions-'));
});

test.after(() => {
  if (caseRoot !== null) rmSync(caseRoot, { recursive: true, force: true });
});

test('the schema publishes the accepted manifest versions and the declarable risk vocabulary', () => {
  const schema = loadSchema();
  assert.deepEqual(
    schema.properties.manifestVersion.enum,
    [1, 2, 3],
    'manifestVersion is an ordered enum, generated from the parser',
  );
  const actionSchema = schema.$defs.orderAction;
  assert.deepEqual(actionSchema.properties.risk.enum, ['read', 'changing', 'destructive']);
  assert.ok(
    !actionSchema.properties.risk.enum.includes('unknown'),
    'unknown is a verdict, never a declarable risk',
  );
  assert.deepEqual(schema.$defs.orderActionArgument.properties.type.enum, [
    'string',
    'number',
    'boolean',
  ]);
});

test('the valid v2 pair passes check', () => {
  const { status, payload } = check(validV2Manifest());
  assert.equal(status, 0, JSON.stringify(payload));
  assert.equal(payload.valid, true);
  assert.deepEqual(payload.violations, []);
});

test('a v1 manifest without orderActions still passes check (no installed package is bricked)', () => {
  const manifest = validV2Manifest();
  manifest.manifestVersion = 1;
  delete manifest.capabilities;
  const { status, payload } = check(manifest);
  assert.equal(status, 0, JSON.stringify(payload));
  assert.deepEqual(payload.violations, []);
});

test('a v1 manifest carrying orderActions is manifest_unknown_field, and the detail names the DECLARED version', () => {
  const manifest = validV2Manifest();
  manifest.manifestVersion = 1;
  const { status, payload } = check(manifest);
  assert.notEqual(status, 0);
  const [violation] = payload.violations;
  assert.equal(violation.code, 'manifest_unknown_field');
  assert.equal(violation.field, 'capabilities.orderActions');
  assert.match(violation.detail, /manifestVersion 1 /);
  assert.doesNotMatch(
    violation.detail,
    /\[1, ?2\]/,
    'the detail must never interpolate the accepted set where the declared version belongs',
  );
});

test('a manifestVersion beyond the accepted set is unsupported', () => {
  const manifest = validV2Manifest();
  manifest.manifestVersion = 4;
  const { status, payload } = check(manifest);
  assert.notEqual(status, 0);
  assert.equal(payload.violations[0].code, 'unsupported_manifest_version');
  assert.equal(payload.violations[0].field, 'manifestVersion');
});

test('every invalid declaration row is refused at its EXACT field path', () => {
  const variants = [
    ['risk "unknown"', row({ risk: 'unknown' }), 'capabilities.orderActions[0].risk'],
    ['a read row that is undoable', row({ risk: 'read', undoable: true }), 'capabilities.orderActions[0].undoable'],
    [
      'a read row carrying a consequence',
      row({ risk: 'read', undoable: false, consequence: 'Nothing changes.' }),
      'capabilities.orderActions[0].consequence',
    ],
    [
      'an irreversible changing row with no consequence',
      row({ undoable: false }),
      'capabilities.orderActions[0].consequence',
    ],
    [
      'an argument with an unknown type',
      row({ args: [{ name: 'when', type: 'date', required: true }] }),
      'capabilities.orderActions[0].args[0].type',
    ],
    [
      'an argument with a blank name',
      row({ args: [{ name: '  ', type: 'string', required: true }] }),
      'capabilities.orderActions[0].args[0].name',
    ],
  ];

  for (const [label, declaration, field] of variants) {
    const { status, payload } = check(withRow(declaration));
    assert.notEqual(status, 0, `${label} must be refused`);
    const [violation] = payload.violations;
    assert.equal(violation.code, 'manifest_invalid_field', `${label}: ${JSON.stringify(violation)}`);
    assert.equal(violation.field, field, `${label} must name ${field}`);
    assert.ok(violation.detail.length > 0, `${label} must carry a non-empty message`);
  }
});

test('a duplicate action id is refused at the SECOND index', () => {
  const manifest = validV2Manifest();
  manifest.capabilities.orderActions = [row({ id: 'notes.create' }), row({ id: 'notes.create' })];
  const { status, payload } = check(manifest);
  assert.notEqual(status, 0);
  assert.equal(payload.violations[0].code, 'manifest_invalid_field');
  assert.equal(payload.violations[0].field, 'capabilities.orderActions[1].id');
});

test('an empty declared list is legal (zero declared actions, not an error)', () => {
  const manifest = validV2Manifest();
  manifest.capabilities.orderActions = [];
  const { status, payload } = check(manifest);
  assert.equal(status, 0, JSON.stringify(payload));
  assert.deepEqual(payload.violations, []);
});

/* ==========================================================================
 * The ROUTING key — `capabilities.orderActions[i].hostAction` (Spec #3433).
 *
 * The kit is the SECOND reader of this rule too (G-494): for the same manifest
 * text it must report the same refusal `code` and the same dotted `field` path
 * as `order_actions.rs::read_host_action`, and its vocabulary must be the
 * generated schema's `$defs.orderAction.properties.hostAction.enum` — which the
 * schema generator derives from the host's own `DISPATCH_TABLE`.
 * ========================================================================== */

/** The declared v2 package, bumped to `manifestVersion: 3`. */
function validV3Manifest() {
  const manifest = validV2Manifest();
  manifest.manifestVersion = 3;
  return manifest;
}

test('the schema publishes the routing key and the host dispatch vocabulary', () => {
  const schema = loadSchema();
  const hostAction = schema.$defs.orderAction.properties.hostAction;
  assert.ok(hostAction, 'the row publishes its routing key');
  assert.deepEqual(
    hostAction.enum,
    [
      'application_data_read',
      'application_data_write',
      'application_data_delete',
      'application_data_declare',
      'db_query_execute',
      'db_result_page',
      'pg_database_reset',
      'spawn_terminal_session',
    ],
    'the routing vocabulary is DISPATCH_TABLE, in order — never a kit literal',
  );
  assert.ok(
    !schema.$defs.orderAction.required.includes('hostAction'),
    'the routing key is OPTIONAL: a row without it is the app-local step',
  );
});

test('a v3 row carrying its routing key passes, with or without it', () => {
  const routed = validV3Manifest();
  routed.capabilities.orderActions = [row({ hostAction: 'application_data_write' })];
  const withKey = check(routed);
  assert.equal(withKey.status, 0, JSON.stringify(withKey.payload));
  assert.deepEqual(withKey.payload.violations, []);

  const appLocal = validV3Manifest();
  appLocal.capabilities.orderActions = [row()];
  const withoutKey = check(appLocal);
  assert.equal(withoutKey.status, 0, JSON.stringify(withoutKey.payload));
  assert.deepEqual(withoutKey.payload.violations, []);
});

test('a v2 row carrying the routing key is manifest_unknown_field at its exact path', () => {
  // The named mutation for the whole rule: if v2's row key set gains
  // `hostAction`, this pin goes green on a manifest the PARSER refuses.
  const manifest = validV2Manifest();
  manifest.capabilities.orderActions = [row({ hostAction: 'application_data_write' })];
  const { status, payload } = check(manifest);
  assert.notEqual(status, 0);
  const [violation] = payload.violations;
  assert.equal(violation.code, 'manifest_unknown_field');
  assert.equal(violation.field, 'capabilities.orderActions[0].hostAction');
  assert.match(violation.detail, /manifestVersion 2 /);
});

test('a routing key outside the dispatch table is manifest_invalid_field at its exact path', () => {
  for (const hostAction of ['', '   ', 'installed_app_invoke', ' application_data_read']) {
    const manifest = validV3Manifest();
    manifest.capabilities.orderActions = [row({ hostAction })];
    const { status, payload } = check(manifest);
    assert.notEqual(status, 0, `${JSON.stringify(hostAction)} must be refused`);
    const [violation] = payload.violations;
    assert.equal(
      violation.code,
      'manifest_invalid_field',
      `${JSON.stringify(hostAction)}: ${JSON.stringify(violation)}`,
    );
    assert.equal(
      violation.field,
      'capabilities.orderActions[0].hostAction',
      `${JSON.stringify(hostAction)} must name the routing key's path`,
    );
  }
});
