#!/usr/bin/env node
/**
 * build-relay-fixture.mjs -- the `qa3564-*` fixture set for Spec #3564
 * ("live theme push and the companion's read/act reach the framed third-party
 * document" -- the host->frame eval-seam relay).
 *
 * WHAT IT EMITS (under --out, default .opencode/tmp/3564/fixtures/packages)
 * ------------------------------------------------------------------------
 *   qa3564-relay-1.0.0.zip     manifestVersion 3, ONE app-local order action
 *                              (`relay.mark`, no hostAction -> mode local),
 *                              a visible theme mirror, a visible step log and a
 *                              frame-only marker. The `relay.mark` handler calls
 *                              `respond({ status: 'performed' })`.
 *   qa3564-silent-1.0.0.zip    the SAME manifest; the handler accepts the step,
 *                              updates the log and NEVER calls `respond` -- the
 *                              in-repo induction lever for the typed `timeout`
 *                              (QA-2.3b).
 *   qa3564-oversize-1.0.0.zip  the SAME manifest; the handler responds with a
 *                              20,000-character `detail` so the beacon payload
 *                              exceeds `BEACON_MAX_BYTES` (16384) -- the in-repo
 *                              induction lever for the typed `oversize` refusal
 *                              (QA-2.3c).
 *
 * WHY THIS FIXTURE EXISTS
 * -----------------------
 * The `installed-*` host window is unreachable by `tauri_webview_*` (the
 * child-window JS channel boundary), so the framed document's observables are
 * read through the sanctioned native instruments (`window-a11y.ps1` UIA text
 * read, a native capture) and through `telemetry_spans`. This fixture therefore
 * mirrors every state the QA rows assert into PLAIN VISIBLE TEXT inside its own
 * DOM (which the UIA tree exposes as Text nodes) and keeps its own DOM small
 * and deterministic so the projected snapshot component count is derivable:
 *
 *   the served root `[data-testid="installed-app-root"]` (aria-label = the
 *   displayName) emits 1 node, and the four named leaf children below emit 4
 *   more = 5 components:
 *     - `[data-testid="qa3564-frame-only"]`  section, aria-label `QA3564 Frame Only`
 *     - `[data-testid="qa3564-theme-mirror"]` p, text `QA3564-THEME ...`
 *     - `[data-testid="qa3564-log"]`          p, text `QA3564-LOG ...`
 *     - `[data-testid="qa3564-mark"]`         p, text `QA3564-MARK ...`
 *   (Per `outline_projector.js`: a node is emitted ONLY when its accessible name
 *   is non-empty; the name precedence is aria-label -> alt -> title ->
 *   placeholder -> visible text; a non-interactive element WITH children has an
 *   empty text name, and every leaf below is either aria-labelled or leaf-text.)
 *
 * DETERMINISM CONTRACT
 * --------------------
 *   - Node built-ins only (node:crypto, node:fs, node:path, node:url).
 *   - Zip entries are written in a fixed order with the fixed DOS timestamp
 *     1980-01-01 00:00:00 (dosTime 0x0000, dosDate 0x0021) and method 0
 *     (stored), so two runs produce byte-identical archives.
 *   - Nothing is built from the clock or from randomness.
 *
 * SELF-CHECK (every build; G-314: a gate that never runs is not a gate)
 * --------------------------------------------------------------------
 *   - each archive is re-read from its own bytes (central-directory walk, CRC
 *     per entry);
 *   - the manifest round-trips inside the archive and carries manifestVersion 3,
 *     capabilities.version 1 and exactly one declared action (`relay.mark`,
 *     app-local: NO `hostAction` key);
 *   - the module carries its variant's mode literal and the named mirror hooks;
 *   - the oversize variant's emitted `detail` expression yields a value ABOVE
 *     16384 characters (derived from the expression, not from a comment).
 *
 * USAGE
 *   node .opencode/tests/installed-apps-host/fixtures/build-relay-fixture.mjs
 *   node ... --out <dir>     override the output directory
 *   node ... --verify        re-read the produced archives from DISK and re-check
 *   node ... --help
 *
 * Exit codes: 0 ok / 1 self-check failure / 2 usage.
 */

import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '..', '..', '..', '..');
const DEFAULT_OUT = path.join(REPO_ROOT, '.opencode', 'tmp', '3564', 'fixtures', 'packages');

const VERSION = '1.0.0';
const CAPABILITY_MANIFEST_VERSION = 1;
const OVERSIZE_CHARS = 20000;

/* ==========================================================================
 * The fixture catalog.
 * ========================================================================== */

const FIXTURES = [
  {
    id: 'qa3564-relay',
    displayName: 'QA3564 Relay',
    mode: 'respond',
    note: 'the happy-path relay fixture: answers relay.mark with performed',
  },
  {
    id: 'qa3564-silent',
    displayName: 'QA3564 Silent',
    mode: 'withhold',
    note: 'accepts relay.mark and never responds (typed timeout lever)',
  },
  {
    id: 'qa3564-oversize',
    displayName: 'QA3564 Oversize',
    mode: 'oversize',
    note: 'responds with a 20000-character detail (typed oversize lever)',
  },
];

/** The ONE declared order action (app-local: `hostAction` is deliberately absent). */
const DECLARATION = {
  id: 'relay.mark',
  label: 'Mark the document',
  description: 'Set a marker inside the framed document so the companion can prove the act ran there.',
  risk: 'changing',
  undoable: true,
  args: [{ name: 'note', type: 'string', required: true }],
};

function manifestFor(fixture) {
  return {
    manifestVersion: 3,
    id: fixture.id,
    displayName: fixture.displayName,
    version: VERSION,
    engines: { fredo: '>=0.0.0' },
    entry: { document: 'index.html', module: 'main.js' },
    description:
      'Spec 3564 relay fixture (' + fixture.note + '). See .opencode/tests/installed-apps-host/fixtures/.',
    capabilities: {
      version: CAPABILITY_MANIFEST_VERSION,
      orderActions: [
        {
          id: DECLARATION.id,
          label: DECLARATION.label,
          description: DECLARATION.description,
          risk: DECLARATION.risk,
          undoable: DECLARATION.undoable,
          args: DECLARATION.args.map((argument) => ({
            name: argument.name,
            type: argument.type,
            required: argument.required,
          })),
        },
      ],
    },
  };
}

function escapeHtml(text) {
  return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function documentHtml(displayName) {
  return (
    '<!doctype html>\n' +
    '<html lang="en">\n' +
    '<head>\n' +
    '  <meta charset="utf-8" />\n' +
    '  <title>' + escapeHtml(displayName) + ' - Fredo relay fixture</title>\n' +
    '  <meta name="viewport" content="width=device-width, initial-scale=1" />\n' +
    '</head>\n' +
    '<body>\n' +
    '  <!-- Generated by .opencode/tests/installed-apps-host/fixtures/build-relay-fixture.mjs\n' +
    '       (Spec #3564). This package mirrors its state into plain visible text so\n' +
    '       the native UIA reader can read it; it ships no script and claims no\n' +
    '       host-owned testid. -->\n' +
    '  <noscript>This fixture needs JavaScript.</noscript>\n' +
    '</body>\n' +
    '</html>\n'
  );
}

/**
 * The app's own module. String concatenation only (no template literal), so a
 * backtick can never reach an emitted source file.
 */
function moduleJs(mode, id) {
  var lines = [
    '// Generated by .opencode/tests/installed-apps-host/fixtures/build-relay-fixture.mjs',
    '// (Spec #3564). Plain ESM with no bundler and no bundled Tauri API.',
    "var MODE = '" + mode + "';",
    'var OVERSIZE_CHARS = ' + OVERSIZE_CHARS + ';',
    '',
    'export function mount(ctx) {',
    '  var root = ctx && ctx.root;',
    '  if (!root) {',
    "    throw new TypeError('" + id + ": ctx.root is missing from InstalledAppContext');",
    '  }',
    '  var doc = root.ownerDocument || document;',
    '  var el = doc.documentElement;',
    '',
    "  var marker = doc.createElement('section');",
    "  marker.setAttribute('data-testid', 'qa3564-frame-only');",
    "  marker.setAttribute('aria-label', 'QA3564 Frame Only');",
    "  marker.textContent = 'QA3564 Frame Only';",
    '  root.appendChild(marker);',
    '',
    "  var theme = doc.createElement('p');",
    "  theme.setAttribute('data-testid', 'qa3564-theme-mirror');",
    '  root.appendChild(theme);',
    '',
    "  var log = doc.createElement('p');",
    "  log.setAttribute('data-testid', 'qa3564-log');",
    "  log.textContent = 'QA3564-LOG steps=0 last=none source=none';",
    '  root.appendChild(log);',
    '',
    "  var mark = doc.createElement('p');",
    "  mark.setAttribute('data-testid', 'qa3564-mark');",
    "  mark.textContent = 'QA3564-MARK note=none';",
    '  root.appendChild(mark);',
    '',
    '  var events = 0;',
    '  var steps = 0;',
    "  var last = 'none';",
    "  var lastSource = 'none';",
    '',
    '  function readToken() {',
    '    var inline = el && el.style ? el.style.getPropertyValue(\'--body-bg\') : \'\';',
    '    var computed = \'\';',
    '    try { computed = window.getComputedStyle(el).getPropertyValue(\'--body-bg\'); } catch (error) { computed = \'\'; }',
    '    var value = inline || computed || \'unset\';',
    '    return value.trim();',
    '  }',
    '  function renderTheme() {',
    "    var scheme = el && el.style && el.style.colorScheme ? el.style.colorScheme : 'unset';",
    "    theme.textContent = 'QA3564-THEME --body-bg=' + readToken() + ' colorScheme=' + scheme + ' events=' + events;",
    '  }',
    '  function renderLog() {',
    "    log.textContent = 'QA3564-LOG steps=' + steps + ' last=' + last + ' source=' + lastSource;",
    '  }',
    '  renderTheme();',
    '  renderLog();',
    '',
    '  if (el && typeof el.addEventListener === \'function\') {',
    "    el.addEventListener('fredo-theme-change', function () {",
    '      events += 1;',
    '      renderTheme();',
    '    });',
    '  }',
    '',
    "  root.addEventListener('fredo-order-step', function (event) {",
    '    var detail = event && event.detail ? event.detail : {};',
    "    var args = detail.args && typeof detail.args === 'object' ? detail.args : {};",
    "    var note = typeof args.note === 'string' && args.note !== '' ? args.note : 'none';",
    '    steps += 1;',
    "    last = typeof detail.actionId === 'string' && detail.actionId !== '' ? detail.actionId : 'none';",
    "    lastSource = typeof detail.source === 'string' && detail.source !== '' ? detail.source : 'none';",
    "    mark.textContent = 'QA3564-MARK note=' + note;",
    '    renderLog();',
    "    if (MODE === 'withhold') {",
    '      return;',
    '    }',
    "    if (MODE === 'oversize') {",
    "      detail.respond({ status: 'performed', detail: new Array(OVERSIZE_CHARS + 1).join('x') });",
    '      return;',
    '    }',
    "    detail.respond({ status: 'performed' });",
    '  });',
    '}',
    '',
  ];
  return lines.join('\n');
}

/* ==========================================================================
 * Deterministic zip writer -- stored entries, fixed 1980-01-01 timestamp.
 * ========================================================================== */

const DOS_TIME = 0x0000;
const DOS_DATE = 0x0021;
const VERSION_NEEDED = 20;
const FLAG_UTF8 = 0x0800;

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let bit = 0; bit < 8; bit += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) c = (c >>> 8) ^ CRC_TABLE[(c ^ buf[i]) & 0xff];
  return (c ^ 0xffffffff) >>> 0;
}

function buildZip(entries) {
  const parts = [];
  const centralParts = [];
  let offset = 0;
  for (const entry of entries) {
    const name = Buffer.from(entry.name, 'utf8');
    const data = entry.data;
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(VERSION_NEEDED, 4);
    local.writeUInt16LE(FLAG_UTF8, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt16LE(DOS_TIME, 10);
    local.writeUInt16LE(DOS_DATE, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    parts.push(local, name, data);

    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(VERSION_NEEDED, 4);
    cd.writeUInt16LE(VERSION_NEEDED, 6);
    cd.writeUInt16LE(FLAG_UTF8, 8);
    cd.writeUInt16LE(0, 10);
    cd.writeUInt16LE(DOS_TIME, 12);
    cd.writeUInt16LE(DOS_DATE, 14);
    cd.writeUInt32LE(crc, 16);
    cd.writeUInt32LE(data.length, 20);
    cd.writeUInt32LE(data.length, 24);
    cd.writeUInt16LE(name.length, 28);
    cd.writeUInt16LE(0, 30);
    cd.writeUInt16LE(0, 32);
    cd.writeUInt16LE(0, 34);
    cd.writeUInt16LE(0, 36);
    cd.writeUInt32LE(0, 38);
    cd.writeUInt32LE(offset, 42);
    centralParts.push(cd, name);
    offset += local.length + name.length + data.length;
  }
  const centralStart = offset;
  const centralDirectory = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDirectory.length, 12);
  eocd.writeUInt32LE(centralStart, 16);
  eocd.writeUInt16LE(0, 20);
  return Buffer.concat([...parts, centralDirectory, eocd]);
}

function readZipEntries(buf) {
  if (buf.length < 22) throw new Error('archive too short');
  const eocdOffset = buf.length - 22;
  if (buf.readUInt32LE(eocdOffset) !== 0x06054b50) throw new Error('EOCD signature missing');
  const count = buf.readUInt16LE(eocdOffset + 10);
  let cursor = buf.readUInt32LE(eocdOffset + 16);
  const out = [];
  for (let i = 0; i < count; i += 1) {
    if (buf.readUInt32LE(cursor) !== 0x02014b50) throw new Error('bad central header');
    const crc = buf.readUInt32LE(cursor + 16);
    const compressed = buf.readUInt32LE(cursor + 20);
    const nameLen = buf.readUInt16LE(cursor + 28);
    const extraLen = buf.readUInt16LE(cursor + 30);
    const commentLen = buf.readUInt16LE(cursor + 32);
    const localOffset = buf.readUInt32LE(cursor + 42);
    const name = buf.slice(cursor + 46, cursor + 46 + nameLen).toString('utf8');
    if (buf.readUInt32LE(localOffset) !== 0x04034b50) throw new Error('bad local header for ' + name);
    const localNameLen = buf.readUInt16LE(localOffset + 26);
    const localExtraLen = buf.readUInt16LE(localOffset + 28);
    const start = localOffset + 30 + localNameLen + localExtraLen;
    const data = buf.slice(start, start + compressed);
    if (crc32(data) !== crc) throw new Error('crc mismatch for ' + name);
    out.push({ name, data });
    cursor += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

function packageEntries(fixture) {
  return [
    {
      name: 'fredo-app.json',
      data: Buffer.from(JSON.stringify(manifestFor(fixture), null, 2) + '\n', 'utf8'),
    },
    { name: 'index.html', data: Buffer.from(documentHtml(fixture.displayName), 'utf8') },
    { name: 'main.js', data: Buffer.from(moduleJs(fixture.mode, fixture.id), 'utf8') },
  ];
}

function selfCheck(fixture, archive) {
  const problems = [];
  const entries = readZipEntries(archive);
  const names = entries.map((entry) => entry.name);
  const expectedNames = ['fredo-app.json', 'index.html', 'main.js'];
  if (JSON.stringify(names) !== JSON.stringify(expectedNames)) {
    problems.push('entry order/names drifted: ' + JSON.stringify(names));
  }
  const manifestEntry = entries.find((entry) => entry.name === 'fredo-app.json');
  if (!manifestEntry) {
    problems.push('fredo-app.json is missing');
    return problems;
  }
  let manifest = null;
  try {
    manifest = JSON.parse(manifestEntry.data.toString('utf8'));
  } catch (error) {
    problems.push('fredo-app.json is not valid JSON: ' + error.message);
  }
  if (manifest) {
    if (manifest.manifestVersion !== 3) problems.push('manifestVersion must be 3');
    if (manifest.id !== fixture.id) problems.push('manifest id drifted');
    if (!manifest.capabilities || manifest.capabilities.version !== CAPABILITY_MANIFEST_VERSION) {
      problems.push('capabilities.version must be ' + CAPABILITY_MANIFEST_VERSION);
    }
    const rows = manifest.capabilities && manifest.capabilities.orderActions;
    if (!Array.isArray(rows) || rows.length !== 1) {
      problems.push('capabilities.orderActions must carry exactly one row');
    } else {
      const row = rows[0];
      if (row.id !== DECLARATION.id) problems.push('declared action id drifted');
      if (Object.prototype.hasOwnProperty.call(row, 'hostAction')) {
        problems.push('the declared action must be app-local (no hostAction key)');
      }
    }
    if (typeof manifest.description !== 'string' || manifest.description.length > 280) {
      problems.push('manifest description exceeds the 280-character cap');
    }
  }
  const moduleEntry = entries.find((entry) => entry.name === 'main.js');
  if (!moduleEntry) {
    problems.push('main.js is missing');
  } else {
    const text = moduleEntry.data.toString('utf8');
    if (!/export function mount\s*\(/.test(text)) problems.push('main.js does not export mount');
    if (text.indexOf("var MODE = '" + fixture.mode + "';") < 0) {
      problems.push('main.js does not carry the ' + fixture.mode + ' mode literal');
    }
    for (const hook of [
      'qa3564-frame-only',
      'qa3564-theme-mirror',
      'qa3564-log',
      'qa3564-mark',
      'QA3564-THEME --body-bg=',
      'QA3564-LOG steps=',
      'QA3564-MARK note=',
      'fredo-order-step',
      'fredo-theme-change',
    ]) {
      if (text.indexOf(hook) < 0) problems.push('main.js lost the mirror hook: ' + hook);
    }
    if (fixture.mode === 'oversize') {
      const match = text.match(/var OVERSIZE_CHARS = ([0-9]+);/);
      if (!match) {
        problems.push('oversize variant lost its OVERSIZE_CHARS constant');
      } else if (Number(match[1]) <= 16384) {
        problems.push('oversize variant detail length ' + match[1] + ' is not above BEACON_MAX_BYTES (16384)');
      }
    }
    if (fixture.mode === 'withhold' && text.indexOf("if (MODE === 'withhold') {") < 0) {
      problems.push('silent variant lost its withhold branch');
    }
    if (text.indexOf('`') >= 0) problems.push('main.js contains a backtick');
  }
  return problems;
}

function sha256(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

function buildAll() {
  return FIXTURES.map((fixture) => {
    const archive = buildZip(packageEntries(fixture));
    const problems = selfCheck(fixture, archive);
    if (problems.length > 0) {
      throw new Error(fixture.id + ' failed its self-check:\n  - ' + problems.join('\n  - '));
    }
    return {
      fixture,
      fileName: fixture.id + '-' + VERSION + '.zip',
      archive,
      bytes: archive.length,
      sha256: sha256(archive),
    };
  });
}

const HELP = `build-relay-fixture.mjs -- Spec #3564 host->frame relay fixtures.

Usage:
  node .opencode/tests/installed-apps-host/fixtures/build-relay-fixture.mjs [options]

Options:
  --out <dir>   output directory (default: .opencode/tmp/3564/fixtures/packages)
  --verify      re-read every produced archive from DISK and re-check it
  --help        this text

Emits qa3564-relay, qa3564-silent and qa3564-oversize (manifestVersion 3, one
app-local order action relay.mark). Output is deterministic: two runs write
byte-identical archives (fixed entry order, fixed 1980-01-01 DOS timestamp,
stored entries). Compare the sha256 column across runs.`;

function parseArgs(argv) {
  const options = { out: DEFAULT_OUT, verify: false, help: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') options.help = true;
    else if (arg === '--verify') options.verify = true;
    else if (arg === '--out') {
      const value = argv[++i];
      if (!value) throw new Error('--out needs a directory');
      options.out = path.resolve(process.cwd(), value);
    } else {
      throw new Error('unknown argument: ' + arg);
    }
  }
  return options;
}

function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    console.log(HELP);
    return;
  }
  if (options.verify) {
    const problems = [];
    for (const fixture of FIXTURES) {
      const file = path.join(options.out, fixture.id + '-' + VERSION + '.zip');
      let archive = null;
      try {
        archive = readFileSync(file);
      } catch (error) {
        problems.push('cannot read ' + file + ': ' + error.message);
        continue;
      }
      const entryProblems = selfCheck(fixture, archive);
      for (const problem of entryProblems) problems.push(fixture.id + ': ' + problem);
      if (entryProblems.length === 0) {
        console.log('VERIFY OK ' + fixture.id + ' bytes=' + archive.length + ' sha256=' + sha256(archive));
      }
    }
    if (problems.length > 0) {
      console.error('VERIFY FAILED:');
      for (const problem of problems) console.error('  - ' + problem);
      process.exitCode = 1;
      return;
    }
    return;
  }

  const built = buildAll();
  mkdirSync(options.out, { recursive: true });
  for (const item of built) {
    writeFileSync(path.join(options.out, item.fileName), item.archive);
  }
  console.log('RELAY FIXTURES (Spec #3564)');
  console.log('output directory: ' + options.out);
  console.log('');
  console.log('id                     zip                              bytes    sha256');
  for (const item of built) {
    console.log(
      (item.fixture.id + '                      ').slice(0, 23) +
        ' ' +
        (item.fileName + '                                ').slice(0, 32) +
        ' ' +
        String(item.bytes).padStart(7, ' ') +
        '  ' +
        item.sha256
    );
  }
  console.log('');
  console.log('built ' + built.length + ' archives (' + FIXTURES.length + ' required)');
}

main();
