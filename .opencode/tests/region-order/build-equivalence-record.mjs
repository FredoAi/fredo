#!/usr/bin/env node
/**
 * build-equivalence-record.mjs — Spec #3246 (C4 / AC2): write the MEASURED region-order equivalence
 * record from a LIVE run's capture.
 *
 * WHAT THIS IS
 *   AC2 (the success metric) requires that "the same order given by typing the equivalent target reaches
 *   the same outcome", MEASURED. This writer takes a run CAPTURE — the two turns' readings read back from
 *   real `telemetry_spans` `companion.injection` records plus the run identity — and writes the committed
 *   record at the path below. It REFUSES a capture that is missing a reading, that is ill-scoped, that
 *   cannot name the commit it was measured at, or that attributes both turns to ONE span (the two
 *   acquisitions were not independent — G-532). A placeholder is not a measurement (G-511).
 *
 * WHAT THE RECORD IS, AND WHAT IT IS NOT
 *   The record carries, per turn, `actionId` / `args` / `fingerprint` / `outcome` / `regionScope`, and four
 *   DERIVED equality flags (`sameActionId` / `sameArgs` / `sameFingerprint` / `sameOutcome`). The region
 *   turn MUST read `regionScope: "region"`; the typed turn MUST read `regionScope: "app"`. The record's
 *   `runIdentity.commit` MUST be the spec-branch tip the tested tree was SERVED at — a record that cannot
 *   name its measured commit is refused, never hand-filled.
 *
 *   The region is NOT an order argument (R-2.1), so the two turns reach ONE `OrderInvocation.fingerprint`.
 *   `equivalent` being all-true IS AC2; a false flag is a real measurement the testing row then FAILs — the
 *   writer never invents a pass.
 *
 * WHERE THE NUMBERS COME FROM (the tester's live leg)
 *   regionTurn / typedTurn  -- each turn's `companion.injection` span `attributes_json`, plus the turn's
 *                              dispatch record (`actionId`, `args`, `fingerprint`) and its outcome token.
 *   regionScope             -- the span's REQUIRED `regionScope` attribute.
 *   regionRect (capture)    -- the region turn's REQUIRED physical `regionRect` (proof a real region was read).
 *   runIdentity.commit      -- the spec-branch tip the tested tree was served at (git rev-parse HEAD).
 *   runIdentity.capturedAt  -- when the turns were captured.
 *   runIdentity.appId       -- the target application.
 *   regionSpanId/typedSpanId -- the two DISTINCT `telemetry_spans` span_ids the readings came from
 *                              (provenance + the G-532 independence guard; printed, not written to the record).
 *
 *   The `--self-check` leg proves the FORMAT deterministically without a live app (Node built-ins only, no
 *   network, no npm package). It does NOT invent a measurement; it only exercises the writer, the derivation
 *   and the refusal guards — including a CORRUPTED pair that must report a difference (the comparator's own
 *   control, G-520).
 *
 * Usage:
 *   node .opencode/tests/region-order/build-equivalence-record.mjs --capture <capture.json>
 *   node .opencode/tests/region-order/build-equivalence-record.mjs --capture <c.json> --out <record.json>
 *   node .opencode/tests/region-order/build-equivalence-record.mjs --self-check
 *   node .opencode/tests/region-order/build-equivalence-record.mjs --help
 */

import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_OUT = path.join(HERE, 'equivalence.json');

const OUTCOMES = ['performed', 'needs-confirmation', 'refused', 'failed'];
const SCOPES = ['app', 'region'];

const fail = (msg) => {
  throw new Error(msg);
};
const isNonEmptyString = (v) => typeof v === 'string' && v.trim() !== '';
const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** Stable canonical form for a string-map so arg ORDER never makes two equal maps differ. */
function canonicalArgs(args) {
  return JSON.stringify(
    Object.keys(args)
      .sort()
      .map((k) => [k, args[k]]),
  );
}

function readTurn(turn, label, expectedScope, mustCarryRect) {
  if (!isPlainObject(turn)) fail(`${label} is missing`);
  for (const key of ['actionId', 'args', 'fingerprint', 'outcome', 'regionScope']) {
    if (!(key in turn)) fail(`${label}.${key} is missing (a placeholder is not a measurement)`);
  }
  if (!isNonEmptyString(turn.actionId)) fail(`${label}.actionId is empty`);
  if (!isNonEmptyString(turn.fingerprint)) fail(`${label}.fingerprint is empty`);
  if (!isPlainObject(turn.args)) fail(`${label}.args is not an object`);
  if (!OUTCOMES.includes(turn.outcome)) {
    fail(`${label}.outcome "${turn.outcome}" is not one of ${OUTCOMES.join('|')}`);
  }
  if (!SCOPES.includes(turn.regionScope)) {
    fail(`${label}.regionScope "${turn.regionScope}" is not one of ${SCOPES.join('|')}`);
  }
  if (turn.regionScope !== expectedScope) {
    fail(`${label}.regionScope must be "${expectedScope}" (read "${turn.regionScope}")`);
  }
  const hasRect = turn.regionRect !== undefined && turn.regionRect !== null;
  if (mustCarryRect && !hasRect) {
    fail(`${label}.regionRect must be PRESENT for a region turn (proof a real region was read)`);
  }
  if (!mustCarryRect && hasRect) {
    fail(`${label}.regionRect must be ABSENT for a whole-app turn (never null/0 — G-413)`);
  }
  return {
    actionId: turn.actionId,
    args: { ...turn.args },
    fingerprint: turn.fingerprint,
    outcome: turn.outcome,
    regionScope: turn.regionScope,
  };
}

function readRunIdentity(identity) {
  if (!isPlainObject(identity)) fail('runIdentity is missing');
  for (const key of ['commit', 'capturedAt', 'appId']) {
    if (!isNonEmptyString(identity[key])) {
      fail(`runIdentity.${key} is empty — a record that cannot name its measured run is refused (G-511)`);
    }
  }
  for (const key of ['regionSpanId', 'typedSpanId']) {
    if (!isNonEmptyString(identity[key])) {
      fail(`runIdentity.${key} is empty — the two turns must name the span each was read from (provenance)`);
    }
  }
  if (identity.regionSpanId === identity.typedSpanId) {
    fail('regionSpanId === typedSpanId — the two acquisitions are NOT independent (G-532)');
  }
  return {
    commit: identity.commit,
    capturedAt: identity.capturedAt,
    appId: identity.appId,
    regionSpanId: identity.regionSpanId,
    typedSpanId: identity.typedSpanId,
  };
}

/** Pure: derive the record, or throw. The ONE authority for the record's shape + refusal guards. */
export function buildRecord(capture) {
  if (!isPlainObject(capture)) fail('capture is missing');
  const identity = readRunIdentity(capture.runIdentity);
  const regionTurn = readTurn(capture.regionTurn, 'regionTurn', 'region', true);
  const typedTurn = readTurn(capture.typedTurn, 'typedTurn', 'app', false);

  return {
    schemaVersion: 1,
    ac: 'AC2',
    runIdentity: {
      commit: identity.commit,
      capturedAt: identity.capturedAt,
      appId: identity.appId,
    },
    regionTurn,
    typedTurn,
    equivalent: {
      sameActionId: regionTurn.actionId === typedTurn.actionId,
      sameArgs: canonicalArgs(regionTurn.args) === canonicalArgs(typedTurn.args),
      sameFingerprint: regionTurn.fingerprint === typedTurn.fingerprint,
      sameOutcome: regionTurn.outcome === typedTurn.outcome,
    },
  };
}

/** Pure: the record's canonical serialization (deterministic key order, trailing newline). */
export function serializeRecord(record) {
  return `${JSON.stringify(record, null, 2)}\n`;
}

function parseArgs(argv) {
  const out = { capture: null, out: DEFAULT_OUT, selfCheck: false, help: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--capture') {
      out.capture = argv[i + 1];
      i += 1;
    } else if (arg === '--out') {
      out.out = argv[i + 1];
      i += 1;
    } else if (arg === '--self-check') {
      out.selfCheck = true;
    } else if (arg === '--help' || arg === '-h') {
      out.help = true;
    }
  }
  return out;
}

const HELP = `build-equivalence-record.mjs — write the AC2 region-order equivalence record from a live capture.

  --capture <capture.json>   the run capture (see capture.template.json); REQUIRED unless --self-check
  --out <record.json>        where to write (default: ${DEFAULT_OUT})
  --self-check               prove the format + refusal guards deterministically (no live app)
  --help                     this text

The writer REFUSES a capture missing a reading, an ill-scoped turn, an empty runIdentity.commit, or two
turns attributed to one span. The committed record is produced BY THE RUN, never hand-filled (G-511).`;

function matchedCapture() {
  return {
    runIdentity: {
      commit: '0000000000000000000000000000000000000000',
      capturedAt: '2026-01-01T00:00:00.000Z',
      appId: 'wireframe',
      regionSpanId: 'span-region',
      typedSpanId: 'span-typed',
    },
    regionTurn: {
      actionId: 'wireframe.element.fill',
      args: { elementId: 'e1', fill: '#ff0000' },
      fingerprint: 'fingerprint-e1-fill-ff0000',
      outcome: 'performed',
      regionScope: 'region',
      regionRect: { x: 10, y: 20, width: 200, height: 120 },
    },
    typedTurn: {
      actionId: 'wireframe.element.fill',
      args: { elementId: 'e1', fill: '#ff0000' },
      fingerprint: 'fingerprint-e1-fill-ff0000',
      outcome: 'performed',
      regionScope: 'app',
    },
  };
}

function expectThrows(label, fn, checks) {
  let threw = false;
  try {
    fn();
  } catch {
    threw = true;
  }
  checks.push({ label, ok: threw });
  return threw;
}

function selfCheck() {
  const checks = [];
  const base = matchedCapture();

  const matched = buildRecord(base);
  checks.push({ label: 'matched pair → sameActionId', ok: matched.equivalent.sameActionId === true });
  checks.push({ label: 'matched pair → sameArgs', ok: matched.equivalent.sameArgs === true });
  checks.push({ label: 'matched pair → sameFingerprint', ok: matched.equivalent.sameFingerprint === true });
  checks.push({ label: 'matched pair → sameOutcome', ok: matched.equivalent.sameOutcome === true });

  // Arg ORDER must not make equal maps differ (the writer compares canonically).
  const reordered = JSON.parse(JSON.stringify(base));
  reordered.regionTurn.args = { fill: '#ff0000', elementId: 'e1' };
  checks.push({ label: 'same args in a different key order → sameArgs', ok: buildRecord(reordered).equivalent.sameArgs === true });

  // CORRUPTED pair — the comparator's own control (G-520): a genuine difference must report false.
  const corruptedAction = JSON.parse(JSON.stringify(base));
  corruptedAction.typedTurn.actionId = 'wireframe.element.delete';
  checks.push({ label: 'corrupted actionId → sameActionId false', ok: buildRecord(corruptedAction).equivalent.sameActionId === false });

  const corruptedFp = JSON.parse(JSON.stringify(base));
  corruptedFp.typedTurn.fingerprint = 'fingerprint-different';
  checks.push({ label: 'corrupted fingerprint → sameFingerprint false', ok: buildRecord(corruptedFp).equivalent.sameFingerprint === false });

  const corruptedArgs = JSON.parse(JSON.stringify(base));
  corruptedArgs.typedTurn.args = { elementId: 'e1', fill: '#00ff00' };
  checks.push({ label: 'corrupted args → sameArgs false', ok: buildRecord(corruptedArgs).equivalent.sameArgs === false });

  const corruptedOutcome = JSON.parse(JSON.stringify(base));
  corruptedOutcome.typedTurn.outcome = 'refused';
  checks.push({ label: 'corrupted outcome → sameOutcome false', ok: buildRecord(corruptedOutcome).equivalent.sameOutcome === false });

  // Refusal guards.
  const noCommit = JSON.parse(JSON.stringify(base));
  noCommit.runIdentity.commit = '';
  expectThrows('absent runIdentity.commit is refused', () => buildRecord(noCommit), checks);

  const sameSpan = JSON.parse(JSON.stringify(base));
  sameSpan.runIdentity.typedSpanId = sameSpan.runIdentity.regionSpanId;
  expectThrows('both turns on ONE span is refused (G-532)', () => buildRecord(sameSpan), checks);

  const missingField = JSON.parse(JSON.stringify(base));
  delete missingField.regionTurn.fingerprint;
  expectThrows('a missing reading is refused', () => buildRecord(missingField), checks);

  const illScope = JSON.parse(JSON.stringify(base));
  illScope.regionTurn.regionScope = 'app';
  expectThrows('an ill-scoped region turn is refused', () => buildRecord(illScope), checks);

  const typedRegion = JSON.parse(JSON.stringify(base));
  typedRegion.typedTurn.regionScope = 'region';
  expectThrows('an ill-scoped typed turn is refused', () => buildRecord(typedRegion), checks);

  const noRect = JSON.parse(JSON.stringify(base));
  delete noRect.regionTurn.regionRect;
  expectThrows('a region turn without regionRect is refused', () => buildRecord(noRect), checks);

  const typedRect = JSON.parse(JSON.stringify(base));
  // A typed (whole-app) turn must never carry a region rect — use a real rect to prove the guard fires.
  typedRect.typedTurn.regionRect = { x: 0, y: 0, width: 1, height: 1 };
  expectThrows('a typed turn carrying regionRect is refused', () => buildRecord(typedRect), checks);

  const emptyAction = JSON.parse(JSON.stringify(base));
  emptyAction.typedTurn.actionId = '   ';
  expectThrows('an empty actionId is refused', () => buildRecord(emptyAction), checks);

  const failed = checks.filter((c) => !c.ok);
  for (const c of checks) console.log(`${c.ok ? 'ok  ' : 'FAIL'}  ${c.label}`);
  if (failed.length > 0) {
    console.error(`\nSELF-CHECK: FAIL (${failed.length}/${checks.length} checks red)`);
    process.exit(1);
  }
  console.log(`\nSELF-CHECK: PASS (${checks.length} checks)`);
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    console.log(HELP);
    return;
  }
  if (opts.selfCheck) {
    selfCheck();
    return;
  }
  if (opts.capture === null) {
    console.error('REFUSED: --capture <capture.json> is required (unless --self-check)');
    process.exit(1);
  }

  let capture;
  try {
    capture = JSON.parse(readFileSync(path.resolve(opts.capture), 'utf8'));
  } catch (error) {
    console.error(`REFUSED: cannot read/parse capture ${opts.capture}: ${error.message}`);
    process.exit(1);
  }

  let record;
  try {
    record = buildRecord(capture);
  } catch (error) {
    console.error(`REFUSED: ${error.message}`);
    process.exit(1);
  }

  const outPath = path.resolve(opts.out);
  writeFileSync(outPath, serializeRecord(record), 'utf8');
  console.log(`capture:  ${path.resolve(opts.capture)}`);
  console.log(`record:   ${outPath}`);
  console.log(`commit:   ${record.runIdentity.commit}`);
  console.log(`appId:    ${record.runIdentity.appId}`);
  console.log(`region:   span ${capture.runIdentity.regionSpanId} (${record.regionTurn.actionId} → ${record.regionTurn.outcome})`);
  console.log(`typed:    span ${capture.runIdentity.typedSpanId} (${record.typedTurn.actionId} → ${record.typedTurn.outcome})`);
  console.log(`equivalent: ${JSON.stringify(record.equivalent)}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
