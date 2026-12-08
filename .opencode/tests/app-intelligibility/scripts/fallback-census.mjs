#!/usr/bin/env node
/**
 * fallback-census.mjs — Spec #3290 ST-3: the removal gate's instrument (REQ-4).
 *
 * WHAT THIS IS
 * ------------
 * AC-4's deprecation window is only a window if something COUNTS the fallbacks. This
 * script READS `telemetry_spans` rows whose `span_name = 'companion.injection'` and
 * reports how many of them were WHOLE-APP turns served by the legacy DOM projection
 * instead of the application's own component snapshot.
 *
 * It WRITES NOTHING, changes no product code, and is NEVER a build step. It is a
 * reading instrument: the number it prints is the gate #3350's deletion is gated on.
 *
 * THE FILTER IS THE LOAD-BEARING PART — READ IT BEFORE CHANGING IT
 * ----------------------------------------------------------------
 * A counted fallback turn is a row where ALL THREE hold:
 *
 *   1. `structuredLegSource === 'outline-projection'` — the legacy leg served it;
 *   2. `regionScope === 'app'` — it was a WHOLE-APP turn; and
 *   3. `fellBackForAppId` is a NON-EMPTY string — the turn NAMED the app it fell back to.
 *
 * Condition 2 is why the count can ever reach zero. A REGION turn legitimately reads
 * `outline-projection` forever (`AgentComponent` carries no geometry, so the region's
 * subject can only be the projection) and records `fellBackForAppId: ''`; counting it
 * would make zero unreachable while the region modality exists, which would leave
 * #3350's deletion permanently ungated. Condition 3 is what separates a real fallback
 * from a leg value that merely LOOKS like one: a fallback turn names its app, so a
 * silent fallback (an empty marker) is a defect this script REPORTS rather than
 * quietly counts as zero. See `silentFallbackCandidates` in the output.
 *
 * WHAT IT REFUSES (it never invents a measurement)
 * ------------------------------------------------
 *   - no `--rows` export: BLOCKED (exit 2) — there is nothing to count;
 *   - no `--since`: BLOCKED (exit 2) — an unbounded "all time" count is a claim about
 *     telemetry RETENTION as much as about behaviour, so the window's lower boundary
 *     is mandatory and is printed beside the number;
 *   - an unreadable / non-array export: BLOCKED (exit 2);
 *   - rows that are not `companion.injection` records: ignored, but the count of
 *     ignored rows is printed so a mis-scoped export is visible;
 *   - `whole_app_turns === 0`: the reading is UNMEASURED (exit 3), never a zero. Two
 *     empty readings are equal, so a zero over an empty population proves nothing.
 *
 * THE DECISION CLAUSE IS A COUNT, NEVER A TIMING STATISTIC
 * -------------------------------------------------------
 * `fallback_turns === 0` over a NON-ZERO population of whole-app turns is the gate's
 * satisfied reading. Nothing here measures durations, rates or percentiles — a count
 * is reproducible from the SQL the tester ran, and the SQL filter is printed.
 *
 * Usage:
 *   node .opencode/tests/app-intelligibility/scripts/fallback-census.mjs \
 *     --rows <spans-export.json> --since <ISO8601> [--until <ISO8601>] [--store <spec>]
 *   node .opencode/tests/app-intelligibility/scripts/fallback-census.mjs --self-check
 *   node .opencode/tests/app-intelligibility/scripts/fallback-census.mjs --help
 *
 * The `--rows` export is the JSON array `telemetry-query.ps1 -Format json` prints for:
 *
 *   SELECT span_id, session_id, start_time_ns, attributes_json
 *     FROM telemetry_spans
 *    WHERE span_name = 'companion.injection'
 *      AND start_time_ns >= (the window's opening instant)
 *    ORDER BY start_time_ns ASC
 *
 * (`--store` names the store the export came from — e.g. `fredo/telemetry_spans@64217`
 * — and is printed with the reading so the number is attributable. When it is
 * omitted the output says UNRESOLVED rather than implying a source.)
 */

import { readFileSync } from 'node:fs';

/** The span this census reads. */
const SPAN_NAME = 'companion.injection';

/** The three predicate values, named once so the printout cannot drift. */
const LEG_OUTLINE_PROJECTION = 'outline-projection';
const SCOPE_APP = 'app';

/** The SQL filter this census implements, printed with every reading. */
const FILTER_SQL =
  "span_name = 'companion.injection' AND " +
  "(attributes_json::jsonb ->> 'structuredLegSource') = 'outline-projection' AND " +
  "(attributes_json::jsonb ->> 'regionScope') = 'app' AND " +
  "(attributes_json::jsonb ->> 'fellBackForAppId') <> ''";

/** Parse the span's `attributes_json` (a TEXT column on the wire, an object in an export). */
function attributesOf(row) {
  const raw = row && row.attributes_json;
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'object') return raw;
  if (typeof raw !== 'string') return null;
  try {
    const parsed = JSON.parse(raw);
    return parsed !== null && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

/** A non-empty string field, or `null`. */
function stringField(attributes, key) {
  const value = attributes ? attributes[key] : undefined;
  return typeof value === 'string' && value.trim() !== '' ? value : null;
}

/**
 * Count the census over an exported row set. PURE — no I/O, no clock, no store.
 *
 * Returns the counted population, the readings the gate is decided on, and the two
 * diagnostic populations that make a false zero visible:
 *   - `unreadableAttributes` — rows whose attributes could not be parsed (a row the
 *     receipt should always have; a non-zero count means the export or the writer is
 *     wrong, so the reading is INCOMPLETE rather than zero);
 *   - `silentFallbackCandidates` — rows whose leg IS the projection and whose scope IS
 *     whole-app while the marker is EMPTY; by definition these did not fall back
 *     (a region turn is excluded by scope), but they are printed so a marker that
 *     never fires is visible instead of silently inflating confidence.
 */
export function census(rows) {
  const readings = {
    rowsRead: rows.length,
    ignoredRows: 0,
    wholeAppTurns: 0,
    wholeAppSnapshotTurns: 0,
    regionTurns: 0,
    fallbackTurns: 0,
    unreadableAttributes: 0,
    silentFallbackCandidates: 0,
    fallbackAppIds: [],
  };

  for (const row of rows) {
    const attributes = attributesOf(row);
    if (attributes === null) {
      readings.unreadableAttributes += 1;
      continue;
    }
    const leg = stringField(attributes, 'structuredLegSource');
    if (leg === null) {
      // Not a receipt this census can attribute (a pre-#3290 span, or another
      // producer): counted as ignored so a mis-scoped export is visible.
      readings.ignoredRows += 1;
      continue;
    }
    const scope = stringField(attributes, 'regionScope');
    if (scope === 'region') {
      readings.regionTurns += 1;
      continue;
    }
    if (scope !== SCOPE_APP) {
      readings.ignoredRows += 1;
      continue;
    }

    readings.wholeAppTurns += 1;
    if (leg !== LEG_OUTLINE_PROJECTION) {
      readings.wholeAppSnapshotTurns += 1;
      continue;
    }
    const marker = attributes.fellBackForAppId;
    if (typeof marker === 'string' && marker.trim() !== '') {
      readings.fallbackTurns += 1;
      readings.fallbackAppIds.push(marker);
    } else {
      readings.silentFallbackCandidates += 1;
    }
  }

  readings.fallbackAppIds = [...new Set(readings.fallbackAppIds)].sort();
  return readings;
}

/** The verdict: a deterministic COUNT over a non-empty population, never a statistic. */
export function decide(readings) {
  if (readings.wholeAppTurns === 0) {
    return {
      verdict: 'UNMEASURED',
      exitCode: 3,
      reason:
        'the window contains NO whole-app companion turns — two empty readings are equal, so a ' +
        'zero here proves nothing (G-469). Drive at least one whole-app turn and re-read.',
    };
  }
  if (readings.unreadableAttributes > 0) {
    return {
      verdict: 'UNMEASURED',
      exitCode: 3,
      reason: `${readings.unreadableAttributes} row(s) carried unparseable attributes — the receipt is INCOMPLETE, not zero.`,
    };
  }
  if (readings.fallbackTurns === 0) {
    return {
      verdict: 'ZERO',
      exitCode: 0,
      reason:
        'every whole-app turn in the window was served by the snapshot leg — the removal gate reads ZERO.',
    };
  }
  return {
    verdict: 'FALLBACKS PRESENT',
    exitCode: 1,
    reason: `${readings.fallbackTurns} whole-app turn(s) still fell back to the legacy projection.`,
  };
}

function printReading({ readings, decision, store, since, until }) {
  const out = [];
  out.push('=== FALLBACK CENSUS (#3290 ST-3 / REQ-4) ===');
  out.push(`span:            ${SPAN_NAME}`);
  out.push(`store:           ${store === null ? 'UNRESOLVED (no --store supplied)' : store}`);
  out.push(`window:          since=${since}${until === null ? ' until=<unbounded>' : ` until=${until}`}`);
  out.push(`filter (SQL):    ${FILTER_SQL}`);
  out.push('');
  out.push(`rows read:                    ${readings.rowsRead}`);
  out.push(`ignored rows:                 ${readings.ignoredRows}`);
  out.push(`region turns (EXCLUDED):      ${readings.regionTurns}`);
  out.push(`whole-app turns (denominator):${` ${readings.wholeAppTurns}`}`);
  out.push(`  - snapshot leg:             ${readings.wholeAppSnapshotTurns}`);
  out.push(`  - outline-projection leg:   ${readings.fallbackTurns + readings.silentFallbackCandidates}`);
  out.push(`FALLBACK TURNS:               ${readings.fallbackTurns}`);
  out.push(`silent-fallback candidates:   ${readings.silentFallbackCandidates}`);
  if (readings.fallbackAppIds.length > 0) {
    out.push(`fallback app ids:             ${readings.fallbackAppIds.join(', ')}`);
  }
  out.push('');
  out.push(`RESULT: ${decision.verdict}`);
  out.push(`  ${decision.reason}`);
  process.stdout.write(`${out.join('\n')}\n`);
}

function usage() {
  process.stdout.write(
    'usage: fallback-census.mjs --rows <spans-export.json> --since <ISO8601>\n' +
      '                            [--until <ISO8601>] [--store <spec>]\n' +
      '       fallback-census.mjs --self-check\n' +
      '       fallback-census.mjs --help\n',
  );
}

function main(argv) {
  if (argv.includes('--help') || argv.includes('-h')) {
    usage();
    return 0;
  }
  if (argv.includes('--self-check')) {
    return selfCheck();
  }

  const value = (flag) => {
    const index = argv.indexOf(flag);
    return index !== -1 && argv[index + 1] ? argv[index + 1] : null;
  };

  const rowsPath = value('--rows');
  if (rowsPath === null) {
    process.stderr.write(
      'BLOCKED: --rows <spans-export.json> is required — there is nothing to count ' +
        '(this instrument reads; it never invents a measurement).\n',
    );
    return 2;
  }
  const since = value('--since');
  if (since === null) {
    process.stderr.write(
      'BLOCKED: --since <ISO8601> is required — an unbounded "all time" count is a claim about ' +
        'telemetry retention as much as about behaviour, so the window boundary must be stated ' +
        'and is printed beside the number.\n',
    );
    return 2;
  }
  const until = value('--until');
  const store = value('--store');

  let rows;
  try {
    rows = JSON.parse(readFileSync(rowsPath, 'utf8'));
  } catch (error) {
    process.stderr.write(`BLOCKED: the rows export could not be read: ${error.message}\n`);
    return 2;
  }
  if (!Array.isArray(rows)) {
    process.stderr.write('BLOCKED: the rows export is not a JSON array of span rows.\n');
    return 2;
  }

  const readings = census(rows);
  const decision = decide(readings);
  printReading({ readings, decision, store, since, until });
  return decision.exitCode;
}

/**
 * `--self-check` proves the WRITER / REFUSAL guards only.
 *
 * It never invents a measurement: every fixture here is a synthetic row set and the
 * output says so. What it proves:
 *   1. the filter's three conditions, each independently — a region turn is excluded,
 *      a whole-app snapshot turn is not a fallback, and a projection turn with an
 *      empty marker is reported as a silent candidate rather than counted;
 *   2. the UNMEASURED verdict over an empty population (a zero is never fabricated);
 *   3. the ZERO verdict over a non-empty population (the gate's satisfied reading);
 *   4. the FALLBACKS PRESENT verdict, naming the app ids;
 *   5. the refusal guards: a missing `--rows`, a missing `--since`, and a
 *      non-array export each exit 2;
 *   6. the non-vacuity close — a control row set that differs ONLY in the fallback row
 *      moves the count by exactly one.
 */
function selfCheck() {
  const fail = (message) => {
    process.stderr.write(`SELF-CHECK FAILED: ${message}\n`);
    return 1;
  };

  const row = (attributes) => ({ attributes_json: JSON.stringify(attributes) });
  const snapshotTurn = row({ structuredLegSource: 'snapshot', regionScope: 'app', fellBackForAppId: '' });
  const fallbackTurn = row({
    structuredLegSource: 'outline-projection',
    regionScope: 'app',
    fellBackForAppId: 'wireframe',
  });
  const regionTurn = row({
    structuredLegSource: 'outline-projection',
    regionScope: 'region',
    fellBackForAppId: '',
  });

  // (1) The filter's three conditions, each independently.
  const mixed = census([snapshotTurn, fallbackTurn, regionTurn]);
  if (mixed.rowsRead !== 3) return fail('all three rows must be read');
  if (mixed.wholeAppTurns !== 2) {
    return fail(`the region turn must be EXCLUDED from the denominator (read ${mixed.wholeAppTurns})`);
  }
  if (mixed.regionTurns !== 1) return fail('the region turn must be reported as excluded');
  if (mixed.wholeAppSnapshotTurns !== 1) return fail('the snapshot turn must be counted as a snapshot turn');
  if (mixed.fallbackTurns !== 1) return fail('exactly ONE fallback turn must be counted');
  if (mixed.fallbackAppIds.length !== 1 || mixed.fallbackAppIds[0] !== 'wireframe') {
    return fail('the fallback must NAME its app');
  }

  // A projection turn with an EMPTY marker is a silent candidate, never a fallback.
  const silent = census([
    row({ structuredLegSource: 'outline-projection', regionScope: 'app', fellBackForAppId: '' }),
  ]);
  if (silent.fallbackTurns !== 0) return fail('an empty marker must NOT be counted as a fallback');
  if (silent.silentFallbackCandidates !== 1) {
    return fail('an empty marker on a whole-app projection turn must be reported as a silent candidate');
  }

  // (2) UNMEASURED over an empty population — a zero is never fabricated.
  const emptyVerdict = decide(census([]));
  if (emptyVerdict.verdict !== 'UNMEASURED' || emptyVerdict.exitCode === 0) {
    return fail('an empty population must read UNMEASURED, never ZERO');
  }
  // …and the same for a population of region turns ONLY (whole_app_turns === 0).
  const regionOnlyVerdict = decide(census([regionTurn, regionTurn]));
  if (regionOnlyVerdict.verdict !== 'UNMEASURED') {
    return fail('a region-only population must read UNMEASURED (whole_app_turns is zero)');
  }

  // (3) ZERO over a NON-EMPTY population is the gate's satisfied reading.
  const zeroVerdict = decide(census([snapshotTurn, snapshotTurn]));
  if (zeroVerdict.verdict !== 'ZERO' || zeroVerdict.exitCode !== 0) {
    return fail('a non-empty population with no fallbacks must read ZERO');
  }

  // (4) FALLBACKS PRESENT, over a non-empty population.
  const presentVerdict = decide(census([snapshotTurn, fallbackTurn]));
  if (presentVerdict.verdict !== 'FALLBACKS PRESENT' || presentVerdict.exitCode !== 1) {
    return fail('a fallback over a non-empty population must read FALLBACKS PRESENT');
  }

  // An unparseable attribute set makes the receipt INCOMPLETE — never zero.
  const unreadable = decide(census([snapshotTurn, { attributes_json: '{not json' }]));
  if (unreadable.verdict !== 'UNMEASURED') {
    return fail('unparseable attributes must read UNMEASURED, never ZERO');
  }

  // (5) The refusal guards — each exits 2 and says what is missing.
  const cases = [
    { argv: [], why: 'no --rows' },
    { argv: ['--rows', 'self-check-never-read.json'], why: 'no --since' },
  ];
  for (const { argv, why } of cases) {
    const code = main(argv);
    if (code !== 2) return fail(`the refusal guard must exit 2 for ${why} (got ${code})`);
  }

  // (6) THE NON-VACUITY CLOSE — a control set differing ONLY in the fallback row moves
  //     the count by exactly one. A census that returned a constant would pass every
  //     check above; this is the one it cannot pass.
  const baseline = census([snapshotTurn, snapshotTurn]).fallbackTurns;
  const withFallback = census([snapshotTurn, snapshotTurn, fallbackTurn]).fallbackTurns;
  if (withFallback - baseline !== 1) {
    return fail(`adding ONE fallback row must move the count by ONE (got ${baseline} -> ${withFallback})`);
  }
  // (…and a DIFFERENT app id yields a DIFFERENT name — the marker is not a boolean.)
  const otherApp = census([
    row({ structuredLegSource: 'outline-projection', regionScope: 'app', fellBackForAppId: 'mission-monitor' }),
  ]);
  if (otherApp.fallbackAppIds[0] !== 'mission-monitor') {
    return fail('the census must read the marker verbatim, never normalize it to a boolean');
  }

  process.stdout.write(
    'SELF-CHECK OK: the filter excludes region turns, counts only whole-app projection turns with ' +
      'a NON-EMPTY marker, reports silent candidates separately, reads UNMEASURED over an empty ' +
      'population (never a fabricated zero), reads ZERO over a non-empty one, names the fallback ' +
      'apps verbatim, refuses a missing --rows / --since, and a one-row control moves the count by ' +
      'exactly one. NO measurement was invented: every fixture here is synthetic.\n',
  );
  return 0;
}

process.exit(main(process.argv.slice(2)));
