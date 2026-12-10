/**
 * outline-pair-retirement.mjs -- the #3350 ST-6 committed AC-3 absence check.
 *
 * WHY THIS FILE EXISTS
 * --------------------
 * Spec #3350's AC-3 deletes the installed-tier OUTLINE READ PAIR — the parallel
 * second read transport that #3290-A opened a deprecation window on — while the
 * shared DOM projector, its caps and the lockstep pin stay BYTE-IDENTICAL. A
 * deletion without a committed absence proof is a claim nobody can re-run, and a
 * proof that also forbids the RETAINED tokens reddens a CORRECT tree. So this
 * script asserts BOTH halves:
 *
 *   - every RETIRED identifier is counted to ZERO, each INDEPENDENTLY (a pin that
 *     asserts one identifier and lets the other fifteen survive is a partial
 *     retirement reported as complete); and
 *   - every RETAINED identifier is asserted PRESENT (the non-vacuity close — a
 *     zero-population scan cannot satisfy a presence assertion).
 *
 * THE MATCH IS WORD-BOUNDARY, AND THAT IS LOAD-BEARING
 * ----------------------------------------------------
 * The RETAINED `report_agent_statement` (Rust) and `REPORT_AGENT_FUNCTION` (the
 * JS reporter global) are NEIGHBOURS of the retired `report_statement` /
 * `REPORT_FUNCTION`. `report_agent_statement` does not spell `report_statement`,
 * but a substring matcher cannot tell the two identifier families apart, and the
 * `beacon.rs` pins that exercise the retained function are named
 * `the_report_agent_statement_...`. `\b` is a boundary between a word character
 * and a non-word one, and `_` is a word character — so `\breport_statement\b`
 * does NOT match `report_agent_statement`, and a literal matcher would redden a
 * correct tree. This script builds
 * `new RegExp('\\b' + escapeRegex(token) + '\\b', 'g')` for every token.
 *
 * THE DECLARED SCOPE (never widen it to make the run green)
 * ---------------------------------------------------------
 * Roots: `apps/ui/src`, `apps/tauri/src-tauri/src`, `docs/ARCHITECTURE.md`.
 * A missing root is an IO/SCOPE error (exit 2), never a zero-hit reading: an
 * absent input must never coerce to a green pass (G-470).
 *
 * ONE NAMED EXCLUSION, PRINTED AS `EXCLUDED` AND NEVER AS A PASS
 * --------------------------------------------------------------
 *   1. `.opencode/tests/**` — the prior spec's RECORD. R-15/F-40 assert this
 *      retirement's absence BY DESIGN, so the record legitimately names every
 *      retired identifier. Excluded as a record, never as evidence.
 *
 * The RETAINED shared projector (`outline_projector.js`) is NOT excluded. Its
 * doc comment was re-cut to name its CURRENT caller (`report_agent_statement` /
 * `__FREDO_REPORT_AGENT__`), so it is scanned like any other source file — and
 * `--self-check`'s C8 proves a retired token planted there would redden.
 *
 * A COMMENT/DOC HIT STILL COUNTS HERE. This is a retirement, not a symbolic
 * purity ban: a doc comment that still calls the deleted function is exactly the
 * drift the check exists to catch (G-430's text-mode rule: an AC proven by a raw
 * grep is scanned RAW).
 *
 * USAGE
 *   node .opencode/tests/app-intelligibility/scripts/outline-pair-retirement.mjs
 *   node ... --self-check
 *   node ... --json
 *   node ... --repo-root <dir>
 *   node ... --help
 *
 * EXIT CODES
 *   0  every retired identifier has HITS 0 and every retained identifier is PRESENT
 *   1  a retired identifier still has a hit, or a retained identifier is missing
 *   2  usage / IO error (a missing root or a missing named exclusion)
 *
 * WHAT THIS CANNOT SEE (its stated limit)
 * ---------------------------------------
 * It is a LITERAL, word-boundary sweep. It proves no in-scope file spells a
 * retired identifier. It cannot decide a reference assembled at runtime, nor a
 * transport re-created under a new name — those are outside what a source sweep
 * of this shape can decide at all.
 */

import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
/** `scripts/` -> `app-intelligibility/` -> `tests/` -> `.opencode/` -> repo root. */
const DEFAULT_REPO_ROOT = path.resolve(HERE, '..', '..', '..', '..');

/** The declared scope. A path that does not exist is a SCOPE error (exit 2). */
const ROOTS = [
  { path: 'apps/ui/src', kind: 'dir' },
  { path: 'apps/tauri/src-tauri/src', kind: 'dir' },
  { path: 'docs/ARCHITECTURE.md', kind: 'file' },
];

/**
 * The one named exclusion. `path` is repo-relative; a MISSING exclusion path is
 * an IO error (exit 2) — an exclusion that silently matches nothing would make
 * the report claim an exclusion it never applied.
 */
const EXCLUSIONS = [
  {
    path: '.opencode/tests',
    kind: 'dir',
    why: "the prior spec's record (R-15/F-40 assert this retirement's absence by design)",
  },
];

/**
 * The sixteen retired identifiers, each counted to zero INDEPENDENTLY. The order
 * is the plan's; the count is asserted (a list that silently loses a member is a
 * partial retirement).
 */
const RETIRED = [
  'installedOutline',
  'fredo:installed-outline',
  'request_outline',
  'install_outline_request_listener',
  'report_statement',
  '__FREDO_REPORT_OUTLINE__',
  'BeaconPayloadKind::Outline',
  'BEACON_REQUEST_EVENT',
  'BEACON_REPLY_EVENT',
  'REPORT_FUNCTION',
  'OUTLINE_REQUEST_EVENT',
  'OUTLINE_REPLY_EVENT',
  'OUTLINE_REQUEST_TIMEOUT_MS',
  'OutlineReply',
  'OutlineRequest',
  'outline_node_count',
];

/**
 * The retained identifiers, asserted PRESENT. These are the projector, its caps
 * and the lockstep pin — the round's CONTROL. Forbidding them reddens a correct
 * tree, so this script asserts the OPPOSITE polarity for them.
 */
const RETAINED = [
  'outline_projector.js',
  '__FREDO_SIMPLIFY_DOM__',
  'simplifyDom',
  'projectOutlineInRegion',
  'ScreenOutlineNode.bbox',
  'SCREEN_OUTLINE_MAX_NODES',
  'SCREEN_OUTLINE_MAX_BYTES',
  'BEACON_MAX_NODES',
  'the_installed_carrier_and_the_main_webview_projector_agree',
];

const HELP = `outline-pair-retirement.mjs -- the #3350 ST-6 committed AC-3 absence check.

Usage:
  node .opencode/tests/app-intelligibility/scripts/outline-pair-retirement.mjs [options]

Options:
  --repo-root <dir>  repo root to resolve the scope from (default: this file's repo root)
  --json             emit the report as JSON instead of text
  --self-check       prove the instrument is non-vacuous against temp fixtures, then clean up
  --help             this text

Roots (never widen them to make the run green):
${ROOTS.map((root) => '  ' + root.path).join('\n')}

Named exclusions (printed as EXCLUDED, never as a pass):
${EXCLUSIONS.map((entry) => '  ' + entry.path + '  -- ' + entry.why).join('\n')}

Retired identifiers (each word-boundary matched, each counted to zero independently):
${RETIRED.map((token) => '  ' + token).join('\n')}

Retained identifiers (asserted PRESENT -- the round's control):
${RETAINED.map((token) => '  ' + token).join('\n')}

Exit codes: 0 = retired all zero + retained all present, 1 = a violation, 2 = usage/IO.

LIMIT: a LITERAL word-boundary sweep. It cannot decide a reference assembled at runtime.`;

class UsageError extends Error {}

/* ==========================================================================
 * Token matching -- WORD-BOUNDARY, per identifier
 * ========================================================================== */

function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * A word-boundary matcher for `token`. `\b` is ASCII word-character based, which
 * is the identifier alphabet of both languages this sweeps (Rust and
 * TypeScript/JavaScript) — and, critically, `_` IS a word character, so
 * `\breport_statement\b` cannot match inside `report_agent_statement`.
 */
function matcher(token) {
  return new RegExp('\\b' + escapeRegex(token) + '\\b', 'g');
}

/* ==========================================================================
 * Scope resolution
 * ========================================================================== */

function collectFiles(absPath, out) {
  const stat = statSync(absPath);
  if (stat.isFile()) {
    out.push(absPath);
    return out;
  }
  for (const entry of readdirSync(absPath, { withFileTypes: true })) {
    const child = path.join(absPath, entry.name);
    if (entry.isDirectory()) collectFiles(child, out);
    else if (entry.isFile()) out.push(child);
  }
  return out;
}

function relative(repoRoot, absPath) {
  return path.relative(repoRoot, absPath).replace(/\\/g, '/');
}

/**
 * Resolve the declared scope into the concrete scanned set, applying the two
 * named exclusions. Everything is fail-closed: a missing root or a missing
 * exclusion is an exit-2 error, never an empty reading.
 */
function resolveUniverse(repoRoot) {
  const exclusionAbs = EXCLUSIONS.map((entry) => ({
    ...entry,
    absPath: path.join(repoRoot, entry.path),
  }));
  for (const entry of exclusionAbs) {
    let stat;
    try {
      stat = statSync(entry.absPath);
    } catch (error) {
      throw new UsageError(
        'named exclusion is missing: ' + entry.absPath + ' (' + error.code + '). An exclusion that ' +
          'matches nothing would be a claim this run never applied.'
      );
    }
    const isFile = stat.isFile();
    if (entry.kind === 'dir' && isFile) {
      throw new UsageError('named exclusion should be a directory but is a file: ' + entry.absPath);
    }
    if (entry.kind === 'file' && !isFile) {
      throw new UsageError('named exclusion should be a file but is a directory: ' + entry.absPath);
    }
  }

  const scanned = [];
  const roots = [];
  for (const root of ROOTS) {
    const absPath = path.join(repoRoot, root.path);
    let stat;
    try {
      stat = statSync(absPath);
    } catch (error) {
      throw new UsageError(
        'scope root is missing: ' + absPath + ' (' + error.code + '). A missing root is a ' +
          'scope/IO error, never a zero-hit reading.'
      );
    }
    const isFile = stat.isFile();
    if (root.kind === 'dir' && isFile) {
      throw new UsageError('scope root should be a directory but is a file: ' + absPath);
    }
    if (root.kind === 'file' && !isFile) {
      throw new UsageError('scope root should be a file but is a directory: ' + absPath);
    }
    const files = collectFiles(absPath, []);
    roots.push({ ...root, absPath, files });
    scanned.push(...files);
  }

  // Apply the named exclusions. A file under an excluded DIRECTORY, or the
  // excluded FILE itself, is dropped from the scanned set and reported.
  const excludedPaths = new Set();
  const kept = [];
  for (const absFile of scanned) {
    const rel = relative(repoRoot, absFile);
    const hit = exclusionAbs.find((entry) =>
      entry.kind === 'dir' ? rel === entry.path || rel.startsWith(entry.path + '/') : rel === entry.path
    );
    if (hit) excludedPaths.add(rel);
    else kept.push(absFile);
  }

  return { roots, files: kept.sort(), excluded: exclusionAbs, excludedPaths: [...excludedPaths].sort() };
}

/* ==========================================================================
 * The scan
 * ========================================================================== */

function lineAt(text, offset) {
  let line = 1;
  for (let index = 0; index < offset; index += 1) {
    if (text[index] === '\n') line += 1;
  }
  return line;
}

function countToken(text, token) {
  const pattern = matcher(token);
  const hits = [];
  let match;
  while ((match = pattern.exec(text)) !== null) {
    if (match[0].length === 0) {
      pattern.lastIndex += 1;
      continue;
    }
    hits.push({ offset: match.index, line: lineAt(text, match.index) });
  }
  return hits;
}

/** Scan the resolved universe for every token, returning per-identifier readings. */
function scan(universe, repoRoot) {
  const texts = universe.files.map((absFile) => ({
    file: relative(repoRoot, absFile),
    text: readFileSync(absFile, 'utf8'),
  }));

  const readRetired = RETIRED.map((token) => {
    const hits = [];
    for (const source of texts) {
      for (const hit of countToken(source.text, token)) {
        hits.push({ file: source.file, line: hit.line });
      }
    }
    return { token, hits, count: hits.length };
  });

  const readRetained = RETAINED.map((token) => {
    let count = 0;
    const files = new Set();
    for (const source of texts) {
      const hits = countToken(source.text, token);
      if (hits.length > 0) {
        count += hits.length;
        files.add(source.file);
      }
    }
    return { token, count, files: [...files].sort() };
  });

  return {
    scanned: texts.length,
    retired: readRetired,
    retained: readRetained,
  };
}

function verdictOf(reading) {
  const surviving = reading.retired.filter((entry) => entry.count > 0);
  const missing = reading.retained.filter((entry) => entry.count === 0);
  return {
    verdict: surviving.length === 0 && missing.length === 0 ? 'PASS' : 'FAIL',
    surviving,
    missing,
  };
}

/* ==========================================================================
 * Reporting
 * ========================================================================== */

function report(reading, universe, repoRoot) {
  const { verdict, surviving, missing } = verdictOf(reading);
  const lines = [];
  lines.push('Outline read-pair retirement — Spec #3350 ST-6 (AC-3 / REQ-6, REQ-7)');
  lines.push('repo root: ' + repoRoot);
  lines.push(
    'roots: ' +
      ROOTS.length +
      ' (' +
      ROOTS.map((root) => root.path).join(', ') +
      ')'
  );
  lines.push('SCANNED ' + reading.scanned + ' file(s)');
  for (const entry of universe.excluded) {
    lines.push('EXCLUDED ' + entry.path + '  -- ' + entry.why);
  }
  lines.push(
    'retired: ' +
      RETIRED.length +
      ' identifier(s), each WORD-BOUNDARY matched and counted INDEPENDENTLY (HITS must be 0)'
  );
  for (const entry of reading.retired) {
    lines.push('  HITS ' + entry.count + '  ' + entry.token);
    for (const hit of entry.hits) {
      lines.push('           ' + hit.file + ':' + hit.line);
    }
  }
  lines.push(
    'retained: ' + RETAINED.length + ' identifier(s), asserted PRESENT (non-vacuity — never forbidden)'
  );
  for (const entry of reading.retained) {
    lines.push(
      '  ' +
        (entry.count > 0 ? 'PRESENT' : 'MISSING') +
        '  ' +
        entry.token +
        '  (' +
        entry.count +
        ' reference(s)' +
        (entry.files.length > 0 ? ' in ' + entry.files.join(', ') : '') +
        ')'
    );
  }
  lines.push(
    'RESULT: ' +
      verdict +
      '  retired=' +
      RETIRED.length +
      ' surviving=' +
      surviving.length +
      ' retained=' +
      RETAINED.length +
      ' missing=' +
      missing.length +
      ' scanned=' +
      reading.scanned +
      ' excluded=' +
      universe.excluded.length
  );
  if (surviving.length > 0) {
    lines.push('SURVIVING: ' + surviving.map((entry) => entry.token).join(', '));
  }
  if (missing.length > 0) {
    lines.push('MISSING: ' + missing.map((entry) => entry.token).join(', '));
  }
  return { text: lines.join('\n'), verdict, surviving, missing };
}

/* ==========================================================================
 * The run (returns an exit code so the self-check can drive it)
 * ========================================================================== */

function execute(options) {
  let universe;
  try {
    universe = resolveUniverse(options.repoRoot);
  } catch (error) {
    if (error instanceof UsageError) {
      console.error('IO ERROR: ' + error.message);
      return { code: 2 };
    }
    throw error;
  }

  let reading;
  try {
    reading = scan(universe, options.repoRoot);
  } catch (error) {
    if (error instanceof UsageError) {
      console.error('IO ERROR: ' + error.message);
      return { code: 2 };
    }
    throw error;
  }

  const summary = report(reading, universe, options.repoRoot);
  if (options.silent) {
    // The self-check drives this same path; its own controls report the reading.
  } else if (options.json) {
    console.log(
      JSON.stringify(
        {
          repoRoot: options.repoRoot,
          verdict: summary.verdict,
          scanned: reading.scanned,
          excluded: universe.excluded.map((entry) => entry.path),
          retired: reading.retired.map((entry) => ({
            token: entry.token,
            hits: entry.count,
            where: entry.hits,
          })),
          retained: reading.retained.map((entry) => ({
            token: entry.token,
            present: entry.count > 0,
            count: entry.count,
            files: entry.files,
          })),
        },
        null,
        2
      )
    );
  } else {
    console.log(summary.text);
  }
  return { code: summary.verdict === 'PASS' ? 0 : 1, summary, reading };
}

/* ==========================================================================
 * --self-check -- prove the instrument is NON-VACUOUS
 * ==========================================================================
 *
 * Controls, all built on the SAME resolveUniverse/scan/countToken code the real
 * run uses:
 *
 *   C1  EVERY retired identifier, planted alone, reddens AND is named — one
 *       sub-run per identifier, so the per-identifier reading is proved
 *       INDEPENDENT (a matcher that conflated two tokens would show up here).
 *   C2  the OTHER fifteen identifiers read HITS 0 in each C1 sub-run (the
 *       planted token is attributable, not a blanket match).
 *   C3  a file carrying ALL retained tokens stays GREEN and every retained token
 *       reads PRESENT (the non-vacuity close in the other direction).
 *   C4  WORD-BOUNDARY: `report_agent_statement` / `REPORT_AGENT_FUNCTION` /
 *       `the_report_agent_statement_...` are NOT counted as the retired
 *       `report_statement` / `REPORT_FUNCTION` (the beacon.rs test-name hazard).
 *   C5  the NAMED EXCLUSION really excludes: a retired token planted under
 *       `.opencode/tests/` is NOT scanned, and the exclusion is PRINTED as
 *       EXCLUDED.
 *   C6  a MISSING root exits 2 (an absent input must never coerce to a pass).
 *   C7  a MISSING named exclusion exits 2 (an exclusion never applied is not an
 *       exclusion).
 *   C8  the RETAINED projector is SCANNED, not excluded: a retired token planted
 *       at `outline_projector.js` reddens the run (the non-vacuity control for
 *       the ST-6 residual clean-up that removed its exclusion).
 */

function writeTree(root, files) {
  for (const [relPath, content] of Object.entries(files)) {
    const absPath = path.join(root, relPath);
    mkdirSync(path.dirname(absPath), { recursive: true });
    writeFileSync(absPath, content, 'utf8');
  }
}

/** The minimum tree that satisfies the scope + the exclusion, with one payload file. */
function baseTree(payloadByRoot) {
  return {
    'apps/ui/src/payload.ts': payloadByRoot.ui || 'export const nothing = 1;\n',
    'apps/tauri/src-tauri/src/payload.rs': payloadByRoot.rs || 'pub const NOTHING: u8 = 1;\n',
    'docs/ARCHITECTURE.md': payloadByRoot.docs || '# Architecture\n',
    'apps/tauri/src-tauri/src/applications/installed_apps/outline_projector.js':
      payloadByRoot.projector || '/* retained control */\n',
    '.opencode/tests/app-intelligibility/record.md': payloadByRoot.record || 'the prior record\n',
  };
}

function runSelfCheck() {
  const root = mkdtempSync(path.join(os.tmpdir(), 'fredo-3350-outline-'));
  const controls = [];
  const pass = (id, detail) => controls.push({ id, ok: true, detail });
  const fail = (id, detail) => controls.push({ id, ok: false, detail });

  try {
    // C1 + C2 -- one sub-run per retired identifier.
    const perIdentifier = [];
    for (const token of RETIRED) {
      const tree = path.join(root, 'c1-' + RETIRED.indexOf(token));
      writeTree(tree, baseTree({ ui: 'export const planted = "' + token + '";\n' }));
      const run = execute({ repoRoot: tree, json: true, silent: true });
      const reading = run.reading;
      const planted = reading
        ? reading.retired.find((entry) => entry.token === token)
        : null;
      const others = reading
        ? reading.retired.filter((entry) => entry.token !== token && entry.count > 0)
        : [];
      const named = planted && planted.hits.length === 1 && planted.hits[0].file === 'apps/ui/src/payload.ts';
      perIdentifier.push({ token, code: run.code, planted: planted ? planted.count : null, others: others.length, named: !!named });
    }
    const badPlanted = perIdentifier.filter(
      (entry) => entry.code !== 1 || entry.planted !== 1 || !entry.named || entry.others !== 0
    );
    if (badPlanted.length === 0) {
      pass(
        'C1-every-retired-identifier-reddens-and-is-named',
        RETIRED.length + ' sub-runs: each planted token read HITS 1 at its own file, every other token HITS 0, verdict FAIL'
      );
    } else {
      fail('C1-every-retired-identifier-reddens-and-is-named', JSON.stringify(badPlanted));
    }
    if (perIdentifier.every((entry) => entry.others === 0)) {
      pass(
        'C2-per-identifier-readings-are-independent',
        'in every C1 sub-run the other ' + (RETIRED.length - 1) + ' identifiers read HITS 0'
      );
    } else {
      fail('C2-per-identifier-readings-are-independent', JSON.stringify(perIdentifier));
    }

    // C3 -- every retained token, present, stays GREEN.
    {
      const tree = path.join(root, 'c3-retained');
      const retainedSource = RETAINED.map((token) => 'const kept = "' + token + '";').join('\n') + '\n';
      writeTree(tree, baseTree({ ui: retainedSource }));
      const run = execute({ repoRoot: tree, json: true, silent: true });
      const reading = run.reading;
      const missing = reading ? reading.retained.filter((entry) => entry.count === 0) : RETAINED;
      const survived = reading ? reading.retired.filter((entry) => entry.count > 0) : [];
      if (run.code === 0 && missing.length === 0 && survived.length === 0) {
        pass(
          'C3-retained-tokens-are-present-and-do-not-redden',
          RETAINED.length + ' retained tokens read PRESENT and the verdict is PASS (a forbidden retained token would redden a correct tree)'
        );
      } else {
        fail(
          'C3-retained-tokens-are-present-and-do-not-redden',
          'code=' + run.code + ' missing=' + missing.length + ' surviving=' + survived.length
        );
      }
    }

    // C4 -- the word-boundary control (the beacon.rs test-name hazard).
    {
      const tree = path.join(root, 'c4-boundary');
      writeTree(
        tree,
        baseTree({
          ui: RETAINED.map((token) => 'const kept = "' + token + '";').join('\n') + '\n',
          rs:
            'fn the_report_agent_statement_ships_the_projector_the_seam_and_one_call() {}\n' +
            'const REPORT_AGENT_FUNCTION: &str = "__FREDO_REPORT_AGENT__";\n' +
            'fn the_report_agent_statement_literal_evaluates_back_to_the_minted_nonce() {}\n',
        })
      );
      const run = execute({ repoRoot: tree, json: true, silent: true });
      const reading = run.reading;
      const statement = reading ? reading.retired.find((entry) => entry.token === 'report_statement') : null;
      const reportFunction = reading ? reading.retired.find((entry) => entry.token === 'REPORT_FUNCTION') : null;
      if (run.code === 0 && statement && statement.count === 0 && reportFunction && reportFunction.count === 0) {
        pass(
          'C4-word-boundary-excludes-the-substring-neighbour',
          'report_agent_statement / REPORT_AGENT_FUNCTION / the_report_agent_statement_... read HITS 0 for the retired tokens'
        );
      } else {
        fail(
          'C4-word-boundary-excludes-the-substring-neighbour',
          'code=' + run.code + ' report_statement=' + (statement ? statement.count : 'n/a') +
            ' REPORT_FUNCTION=' + (reportFunction ? reportFunction.count : 'n/a')
        );
      }
    }

    // C5 -- the prior-record exclusion really excludes, and is printed as EXCLUDED.
    {
      const tree = path.join(root, 'c5-exclusions');
      const planted = RETIRED.join(' ');
      writeTree(
        tree,
        baseTree({
          ui: RETAINED.map((token) => 'const kept = "' + token + '";').join('\n') + '\n',
          record: 'prior record: ' + planted + '\n',
        })
      );
      const run = execute({ repoRoot: tree, json: true, silent: true });
      const reading = run.reading;
      const survived = reading ? reading.retired.filter((entry) => entry.count > 0) : [];
      const printed = run.summary && run.summary.text
        ? run.summary.text.split('\n').filter((line) => line.startsWith('EXCLUDED ')).length
        : 0;
      if (run.code === 0 && survived.length === 0 && printed === EXCLUSIONS.length) {
        pass(
          'C5-named-exclusion-excludes-and-is-printed',
          'a retired token planted under .opencode/tests/ was NOT scanned; ' +
            printed + ' EXCLUDED line(s)'
        );
      } else {
        fail(
          'C5-named-exclusion-excludes-and-is-printed',
          'code=' + run.code + ' surviving=' + survived.length + ' excludedPrinted=' + printed
        );
      }
    }

    // C6 -- a missing root exits 2.
    {
      const tree = path.join(root, 'c6-missing-root');
      writeTree(tree, baseTree({}));
      rmSync(path.join(tree, 'docs', 'ARCHITECTURE.md'), { force: true });
      const run = execute({ repoRoot: tree, json: true, silent: true });
      if (run.code === 2) {
        pass('C6-a-missing-root-exits-2', 'a tree without docs/ARCHITECTURE.md returned exit 2, never 0');
      } else {
        fail('C6-a-missing-root-exits-2', 'code=' + run.code);
      }
    }

    // C7 -- a missing named exclusion exits 2.
    {
      const tree = path.join(root, 'c7-missing-exclusion');
      writeTree(tree, baseTree({}));
      rmSync(path.join(tree, '.opencode', 'tests'), { recursive: true, force: true });
      const run = execute({ repoRoot: tree, json: true, silent: true });
      if (run.code === 2) {
        pass(
          'C7-a-missing-named-exclusion-exits-2',
          'a tree without the prior-record exclusion returned exit 2, never a silent pass'
        );
      } else {
        fail('C7-a-missing-named-exclusion-exits-2', 'code=' + run.code);
      }
    }

    // C8 -- the RETAINED projector is SCANNED, not excluded: a retired token
    // planted inside it reddens the run (the non-vacuity control for removing
    // the projector's exclusion in the ST-6 residual clean-up).
    {
      const tree = path.join(root, 'c8-projector-scanned');
      writeTree(
        tree,
        baseTree({
          ui: RETAINED.map((token) => 'const kept = "' + token + '";').join('\n') + '\n',
          projector: '/* retired: report_statement */\n',
        })
      );
      const run = execute({ repoRoot: tree, json: true, silent: true });
      const reading = run.reading;
      const planted = reading ? reading.retired.find((entry) => entry.token === 'report_statement') : null;
      const atProjector =
        planted &&
        planted.hits.some(
          (hit) => hit.file === 'apps/tauri/src-tauri/src/applications/installed_apps/outline_projector.js'
        );
      if (run.code === 1 && planted && planted.count === 1 && atProjector) {
        pass(
          'C8-retained-projector-is-scanned-not-excluded',
          'a retired token planted at outline_projector.js read HITS 1 at that file and reddened the run'
        );
      } else {
        fail(
          'C8-retained-projector-is-scanned-not-excluded',
          'code=' + run.code + ' report_statement=' + (planted ? planted.count : 'n/a') +
            ' atProjector=' + !!atProjector
        );
      }
    }

    const failed = controls.filter((control) => !control.ok);
    for (const control of controls) {
      console.log((control.ok ? 'PASS ' : 'FAIL ') + control.id + '  ' + control.detail);
    }
    console.log(
      'SELF-CHECK RESULT: ' +
        (failed.length === 0 ? 'PASS' : 'FAIL') +
        ' controls=' +
        controls.length +
        ' failed=' +
        failed.length +
        ' fixture=' +
        root
    );
    return failed.length === 0 ? 0 : 1;
  } finally {
    try {
      rmSync(root, { recursive: true, force: true });
    } catch (error) {
      console.error('cleanup of ' + root + ' failed: ' + error.message);
    }
  }
}

/* ==========================================================================
 * CLI
 * ========================================================================== */

function parseArgs(argv) {
  const options = { repoRoot: DEFAULT_REPO_ROOT, json: false, selfCheck: false, help: false };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--help' || arg === '-h') options.help = true;
    else if (arg === '--json') options.json = true;
    else if (arg === '--self-check') options.selfCheck = true;
    else if (arg === '--repo-root') {
      const value = argv[++index];
      if (!value) throw new UsageError('--repo-root needs a directory');
      options.repoRoot = path.resolve(process.cwd(), value);
    } else if (arg.startsWith('--')) {
      throw new UsageError('unknown argument: ' + arg);
    } else {
      throw new UsageError('unexpected positional argument: ' + arg);
    }
  }
  return options;
}

function main() {
  let options;
  try {
    options = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error('USAGE ERROR: ' + error.message);
    console.error('Try --help.');
    return 2;
  }
  if (options.help) {
    console.log(HELP);
    return 0;
  }
  if (options.selfCheck) return runSelfCheck();
  return execute(options).code;
}

process.exitCode = main();
