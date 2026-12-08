#!/usr/bin/env node
/**
 * build-ac4-record.mjs -- write the AC-4 screen-read measurement record from a
 * LIVE run's capture.
 *
 * WHAT THIS IS
 *   AC-4 requires the amount of screen Fredo can act on to be a RECORDED NUMBER
 *   derived from a run, never asserted and never hand-authored (G-511). This
 *   generator takes a run CAPTURE (the values read back from a real companion
 *   turn's `telemetry_spans` `companion.injection` record plus the run identity)
 *   and writes the committed record at the path below. It REFUSES a capture that
 *   is missing any measured number -- a placeholder is not a measurement.
 *
 * SCHEMA v3 (Spec #3290 ST-2) -- THE STRUCTURED LEG, WHICHEVER ONE IT IS
 *   v1/v2 recorded an `outline` unconditionally, because the structured leg WAS
 *   always the DOM projection. Since #3290 a WHOLE-APP turn's leg is the
 *   application's own component snapshot, so the record NAMES the leg it measured
 *   (`structured.leg`) and counts its entities generically:
 *
 *     structured.leg            -- the receipt's `structuredLegSource`
 *                                  ("snapshot" | "outline-projection")
 *     structured.utf8Bytes      -- THE AC-4 NUMBER: the leg's measured size
 *     structured.entityCount    -- components (snapshot) or nodes (projection)
 *     structured.truncated      -- did a cap bite this leg
 *     structured.bytesHeadroom  -- DERIVED: bytes left under the byte budget
 *     structured.bindingCap     -- DERIVED: which cap bound first
 *                                  (bytes | entities | none)
 *
 *   `screenshot.encodedImageTokens` is RETAINED but DEMOTED to rig-cost context for
 *   NFR-1: it is the engine's encoded visual-token count for one fixed-size window
 *   capture, so it is DENSITY-INVARIANT by construction (observed 840 on every turn
 *   regardless of leg size). It cannot express a screen-read limit, so it is not
 *   the AC-4 number -- v1's premise, retired. A v1 or v2 capture/record is REFUSED
 *   by this writer and by `parseScreenReadRecord`
 *   (apps/ui/src/shared/app-intelligibility/measurement.ts).
 *
 * WHERE THE NUMBERS COME FROM (the tester's live leg), PER LEG
 *   leg = "snapshot" (a whole-app turn):
 *     structured.utf8Bytes / entityCount / truncated --
 *       the injection span's `snapshotBytes` / `snapshotComponentCount` /
 *       `snapshotTruncated` attributes.
 *   leg = "outline-projection" (a REGION turn, or a whole-app FALLBACK turn):
 *     the span's snapshot block is ZEROES BY DESIGN on this leg (a zero is readable
 *     only beside `structuredLegSource`), so it cannot supply the size. Take
 *     `utf8Bytes` / `entityCount` / `truncated` from the region turn's own
 *     serialized `OUTLINE:` body in the composed `system` message (the same bytes
 *     the turn carried), and `regionScope` from the span to prove which subject the
 *     reading is about. A capture that names a leg it has no numbers for is
 *     REFUSED, never filled with zeroes.
 *   screenshot.encodedImageTokens  -- the injection span's `imageTokens`
 *                                     attribute (the engine's
 *                                     `MediaPlan::image_tokens`), rig context.
 *   bytesHeadroom / bindingCap     -- DERIVED here from the leg and the caps
 *                                     (never read from the span).
 *   appId / injectionSpanId        -- the span's `session_id` / `span_id`.
 *   commit / capturedAt             -- the run identity (the spec-branch tip the
 *                                     tested tree was served at, and when the pair
 *                                     was captured).
 *   capsInForce                     -- `SCREEN_SNAPSHOT_MAX_COMPONENTS` /
 *                                     `SCREEN_SNAPSHOT_MAX_BYTES` for a snapshot leg,
 *                                     `SCREEN_OUTLINE_MAX_NODES` /
 *                                     `SCREEN_OUTLINE_MAX_BYTES` for a projection leg
 *                                     (read them from
 *                                     `apps/ui/src/shared/app-intelligibility/`).
 *
 *   The `--self-check` leg proves the FORMAT deterministically without a live app
 *   (Node built-ins only, no network, no npm package). It does NOT invent a
 *   measurement; it only exercises the writer, the derivation and the refusal
 *   guards.
 *
 * Usage:
 *   node .opencode/tests/app-intelligibility/measurement/build-ac4-record.mjs --capture <capture.json>
 *   node .opencode/tests/app-intelligibility/measurement/build-ac4-record.mjs --capture <c.json> --out <record.json>
 *   node .opencode/tests/app-intelligibility/measurement/build-ac4-record.mjs --self-check
 *   node .opencode/tests/app-intelligibility/measurement/build-ac4-record.mjs --help
 */

import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_OUT = path.join(HERE, 'ac4-screen-read-record.json');

const SCHEMA_VERSION = 3;
const AC = 'AC-4';

/** The closed leg vocabulary -- the ONE set both sides of the wire declare. */
const LEG_SOURCES = ['snapshot', 'outline-projection'];

/** The only values `bindingCap` may take. */
const BINDING_CAPS = ['bytes', 'entities', 'none'];

/** The caps each leg is produced under -- mirror the product's ONE constants. */
const LEG_CAPS = {
  snapshot: { maxEntities: 120, maxBytes: 8192 },
  'outline-projection': { maxEntities: 120, maxBytes: 8192 },
};

/** A finite, non-negative integer, or `null` when the value is missing/invalid. */
function asCount(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? Math.round(value)
    : null;
}

/**
 * THE `bindingCap` rule, stated once (mirrors `deriveBindingCap` in
 * `apps/ui/src/shared/app-intelligibility/measurement.ts` -- the product owns the
 * rule; this writer restates it rather than inventing a second meaning):
 *   - `none`     -- nothing was truncated;
 *   - `entities` -- truncated AND the entity count reached the entity cap;
 *   - `bytes`    -- truncated with the entity count under the cap, i.e. the byte
 *                   fitter was the last binder and is the cap that limited what
 *                   crossed.
 */
export function deriveBindingCap(truncated, entityCount, maxEntities) {
  if (!truncated) return 'none';
  if (entityCount >= maxEntities) return 'entities';
  return 'bytes';
}

/** Validate a capture and project it into the record shape (fixed key order). */
export function buildRecord(capture) {
  const runIdentity = capture && capture.runIdentity ? capture.runIdentity : {};
  const structured = capture && capture.structured ? capture.structured : {};
  const screenshot = capture && capture.screenshot ? capture.screenshot : {};

  const leg = structured.leg;
  const missing = [];

  // The LEG is the record's subject and is checked FIRST: a record that cannot say
  // which leg it measured is not a measurement of anything.
  if (!LEG_SOURCES.includes(leg)) {
    missing.push(`structured.leg (must be one of ${LEG_SOURCES.join('|')})`);
  }
  const caps = LEG_CAPS[leg] || { maxEntities: null, maxBytes: null };

  const utf8Bytes = asCount(structured.utf8Bytes);
  const entityCount = asCount(structured.entityCount);
  const encodedImageTokens = asCount(screenshot.encodedImageTokens);

  if (utf8Bytes === null) missing.push('structured.utf8Bytes');
  if (entityCount === null) missing.push('structured.entityCount');
  if (encodedImageTokens === null) missing.push('screenshot.encodedImageTokens');
  // The truncation flag is NOT optional: it is what makes `bindingCap` a derived
  // fact. A capture naming no flag could only be invented -- the writer refuses
  // rather than guesses.
  if (typeof structured.truncated !== 'boolean') missing.push('structured.truncated');
  for (const key of ['commit', 'capturedAt', 'appId', 'injectionSpanId']) {
    if (typeof runIdentity[key] !== 'string' || runIdentity[key].trim() === '') {
      missing.push(`runIdentity.${key}`);
    }
  }
  if (missing.length > 0) {
    throw new Error(
      `the AC-4 capture is missing a measured value: ${missing.join(', ')}. ` +
        'The record must be DERIVED FROM A RUN -- never hand-author a number (G-511).',
    );
  }

  // An over-cap leg cannot have crossed a turn: a record claiming one is not a
  // measurement of anything the product did (and would make `bytesHeadroom` a lie).
  if (utf8Bytes > caps.maxBytes) {
    throw new Error(
      `the AC-4 capture claims an over-cap leg crossed: structured.utf8Bytes=${utf8Bytes} ` +
        `exceeds capsInForce.maxBytes=${caps.maxBytes}. A leg over the cap cannot have crossed ` +
        'a turn, so this is not a measurement (G-511).',
    );
  }
  if (entityCount > caps.maxEntities) {
    throw new Error(
      `the AC-4 capture claims an over-cap leg crossed: structured.entityCount=${entityCount} ` +
        `exceeds capsInForce.maxEntities=${caps.maxEntities}. A leg over the cap cannot have ` +
        'crossed a turn, so this is not a measurement (G-511).',
    );
  }

  return {
    schemaVersion: SCHEMA_VERSION,
    ac: AC,
    runIdentity: {
      commit: runIdentity.commit,
      capturedAt: runIdentity.capturedAt,
      appId: runIdentity.appId,
      injectionSpanId: runIdentity.injectionSpanId,
    },
    structured: {
      leg,
      utf8Bytes,
      entityCount,
      truncated: structured.truncated,
      // DERIVED, never captured.
      bytesHeadroom: Math.max(0, caps.maxBytes - utf8Bytes),
      bindingCap: deriveBindingCap(structured.truncated, entityCount, caps.maxEntities),
    },
    screenshot: { encodedImageTokens },
    capsInForce: { maxEntities: caps.maxEntities, maxBytes: caps.maxBytes },
  };
}

/** The exact committed JSON text (2-space indent, stable key order). */
export function serializeRecord(record) {
  return JSON.stringify(record, null, 2) + '\n';
}

function main(argv) {
  if (argv.includes('--help') || argv.includes('-h')) {
    process.stdout.write(
      'usage: build-ac4-record.mjs --capture <capture.json> [--out <record.json>]\n' +
        '       build-ac4-record.mjs --self-check\n',
    );
    return 0;
  }

  if (argv.includes('--self-check')) {
    return selfCheck();
  }

  const captureIndex = argv.indexOf('--capture');
  if (captureIndex === -1 || !argv[captureIndex + 1]) {
    process.stderr.write('BLOCKED: --capture <capture.json> is required\n');
    return 2;
  }
  const capturePath = argv[captureIndex + 1];
  const outIndex = argv.indexOf('--out');
  const outPath = outIndex !== -1 && argv[outIndex + 1] ? argv[outIndex + 1] : DEFAULT_OUT;

  let capture;
  try {
    capture = JSON.parse(readFileSync(capturePath, 'utf8'));
  } catch (error) {
    process.stderr.write(`BLOCKED: the capture could not be read: ${error.message}\n`);
    return 2;
  }

  let record;
  try {
    record = buildRecord(capture);
  } catch (error) {
    process.stderr.write(`BLOCKED: ${error.message}\n`);
    return 1;
  }

  writeFileSync(outPath, serializeRecord(record), 'utf8');
  process.stdout.write(
    `wrote ${outPath}\n  appId=${record.runIdentity.appId} leg=${record.structured.leg} ` +
      `legBytes=${record.structured.utf8Bytes} entities=${record.structured.entityCount} ` +
      `truncated=${record.structured.truncated} headroom=${record.structured.bytesHeadroom} ` +
      `bindingCap=${record.structured.bindingCap} ` +
      `imageTokens=${record.screenshot.encodedImageTokens} (rig context, not the limit)\n`,
  );
  return 0;
}

/** A capture with every measured value present, parameterised so controls can vary it. */
function completeCapture(overrides = {}) {
  return {
    runIdentity: {
      commit: 'b'.repeat(40),
      capturedAt: '2026-11-26T00:00:00.000Z',
      appId: 'qa3244-dense-160',
      injectionSpanId: 'span-1',
    },
    structured: { leg: 'snapshot', utf8Bytes: 1234, entityCount: 37, truncated: false },
    screenshot: { encodedImageTokens: 840 },
    ...overrides,
  };
}

function selfCheck() {
  const fail = (message) => {
    process.stderr.write(`SELF-CHECK FAILED: ${message}\n`);
    return 1;
  };

  /** Did `buildRecord` refuse this capture? */
  const refuses = (capture) => {
    try {
      buildRecord(capture);
      return false;
    } catch {
      return true;
    }
  };

  // (a) A capture with NO `structured.truncated` is REFUSED -- `bindingCap` cannot
  //     be derived from a flag that was never measured.
  const noTruncated = completeCapture();
  delete noTruncated.structured.truncated;
  if (!refuses(noTruncated)) {
    return fail('a capture with no structured.truncated must be refused');
  }

  // (b) A capture with NO leg is REFUSED -- the record must say what it measured.
  const noLeg = completeCapture();
  delete noLeg.structured.leg;
  if (!refuses(noLeg)) {
    return fail('a capture with no structured.leg must be refused');
  }

  // (c) A capture naming a leg OUTSIDE the closed vocabulary is REFUSED.
  if (!refuses(completeCapture({ structured: { leg: 'a-third-leg', utf8Bytes: 10, entityCount: 1, truncated: false } }))) {
    return fail('a capture naming an unknown leg must be refused');
  }

  // (d) A capture missing the engine's encoded image-token count is REFUSED.
  if (!refuses(completeCapture({ screenshot: {} }))) {
    return fail('a capture with no image tokens must be refused');
  }

  // (e) An OVER-CAP capture (utf8Bytes > maxBytes) is REFUSED.
  if (
    !refuses(
      completeCapture({ structured: { leg: 'snapshot', utf8Bytes: 8193, entityCount: 40, truncated: true } }),
    )
  ) {
    return fail('a capture whose leg exceeds the byte cap must be refused');
  }

  // (f) An OVER-CAP entity count is REFUSED.
  if (
    !refuses(
      completeCapture({ structured: { leg: 'snapshot', utf8Bytes: 100, entityCount: 121, truncated: true } }),
    )
  ) {
    return fail('a capture whose leg exceeds the entity cap must be refused');
  }

  // (g) THE DISCRIMINATOR -- two captures with IDENTICAL encodedImageTokens but
  //     different leg sizes produce different AC-4 NUMBERS. This is the whole point
  //     of the schema: the rig constant does not move while the measured amount of
  //     screen does.
  const small = buildRecord(
    completeCapture({ structured: { leg: 'snapshot', utf8Bytes: 1049, entityCount: 11, truncated: false } }),
  );
  const dense = buildRecord(
    completeCapture({ structured: { leg: 'snapshot', utf8Bytes: 8029, entityCount: 68, truncated: true } }),
  );
  if (small.screenshot.encodedImageTokens !== dense.screenshot.encodedImageTokens) {
    return fail('the discriminator control requires an IDENTICAL image-token count');
  }
  if (small.structured.utf8Bytes === dense.structured.utf8Bytes) {
    return fail('the AC-4 number must differ when the leg differs');
  }
  if (!(dense.structured.bytesHeadroom < small.structured.bytesHeadroom)) {
    return fail('the denser leg must have less byte headroom');
  }

  // (h) `bindingCap` derives all three branches by ONE rule.
  if (deriveBindingCap(false, 10, 120) !== 'none') {
    return fail('bindingCap must be `none` when nothing was truncated');
  }
  if (deriveBindingCap(true, 120, 120) !== 'entities') {
    return fail('bindingCap must be `entities` when the entity cap was reached');
  }
  if (deriveBindingCap(true, 68, 120) !== 'bytes') {
    return fail('bindingCap must be `bytes` when the byte fitter trimmed under the entity cap');
  }

  // (i) BOTH legs are recordable, and each carries ITS OWN caps (one authority per
  //     leg -- a snapshot must never be judged against the projector's caps).
  const projection = buildRecord(
    completeCapture({
      structured: { leg: 'outline-projection', utf8Bytes: 7980, entityCount: 74, truncated: true },
    }),
  );
  if (projection.structured.leg !== 'outline-projection') {
    return fail('a projection leg must be recorded as such');
  }
  for (const key of ['maxEntities', 'maxBytes']) {
    if (!(key in projection.capsInForce) || !(key in small.capsInForce)) {
      return fail(`capsInForce is missing \`${key}\``);
    }
  }

  // (j) A complete capture builds deterministically (two runs byte-identical), and
  //     carries every declared key -- including the v3 additions.
  const capture = completeCapture();
  const first = serializeRecord(buildRecord(capture));
  const second = serializeRecord(buildRecord(capture));
  if (first !== second) {
    return fail('the record is not deterministic');
  }
  const parsed = JSON.parse(first);
  for (const key of ['schemaVersion', 'ac', 'runIdentity', 'structured', 'screenshot', 'capsInForce']) {
    if (!(key in parsed)) {
      return fail(`the record is missing \`${key}\``);
    }
  }
  if (parsed.schemaVersion !== SCHEMA_VERSION) {
    return fail(`the record must declare schemaVersion ${SCHEMA_VERSION}`);
  }
  for (const key of ['leg', 'utf8Bytes', 'entityCount', 'truncated', 'bytesHeadroom', 'bindingCap']) {
    if (!(key in parsed.structured)) {
      return fail(`the structured leg is missing \`${key}\``);
    }
  }
  if (!BINDING_CAPS.includes(parsed.structured.bindingCap)) {
    return fail(`bindingCap is not one of ${BINDING_CAPS.join('|')}`);
  }
  if (parsed.structured.bytesHeadroom !== parsed.capsInForce.maxBytes - parsed.structured.utf8Bytes) {
    return fail('the derived bytesHeadroom does not match bytes and the byte budget');
  }

  process.stdout.write(
    'SELF-CHECK OK: the writer refuses a missing number (image tokens, leg, truncation flag, ' +
      'over-cap leg), derives bytesHeadroom/bindingCap, is deterministic, records BOTH legs with ' +
      'their own caps, and its AC-4 number discriminates two screens with an IDENTICAL ' +
      'image-token count\n',
  );
  return 0;
}

process.exit(main(process.argv.slice(2)));
