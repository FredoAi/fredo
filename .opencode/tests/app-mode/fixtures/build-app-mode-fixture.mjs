#!/usr/bin/env node
/**
 * build-app-mode-fixture.mjs -- the `qa3572-app-mode` installed-app fixture for
 * Spec #3572 (the third-party app-mode carrier: the companion enters a
 * third-party Fredo app's bound app mode through the shipped installed-agent
 * contract).
 *
 * WHAT IT EMITS (under --out, default .opencode/tmp/3572/fixtures/packages)
 * -------------------------------------------------------------------------
 *   qa3572-app-mode-1.0.0.zip
 *     manifestVersion 3, ONE app-local declared order action `appmode.mark`
 *     (risk `changing`, undoable, one required string arg `note`, NO
 *     hostAction -> mode local), and an app document whose module:
 *       - defines `window.__FREDO_APP_MODE__ = { prompt, context }` (the
 *         author contract the ST-1 reporter reads on every report). The prompt
 *         names an UNDECLARED action id (`qa3572-app-mode.element.explode`) and
 *         the one declared action (`appmode.mark`), so the live authority row
 *         can prove the prompt grants no authority;
 *       - the context provider is FRESH: it increments a read counter and
 *         returns `{ version: 1, appId: 'qa3572-app-mode', entries: [ { key:
 *         'reads', value: 'read-<n>' } ] }` so two reports yield two DIFFERENT
 *         serialized contexts (a cached provider would repeat the first);
 *       - mirrors every state into PLAIN VISIBLE TEXT inside its own DOM so the
 *         native UIA reader (`window-a11y.ps1`) can read it (the `installed-*`
 *         host window is unreachable by `tauri_webview_*`):
 *           `[data-testid="qa3572-mode"]`  p, text `QA3572-MODE prompt=<chars>c appmode.mark`
 *           `[data-testid="qa3572-reads"]` p, text `QA3572-READS n=<n> value=<v>`
 *           `[data-testid="qa3572-mark"]`  p, text `QA3572-MARK note=<note>`
 *       - answers the `fredo-order-step` event like the #3564 relay fixture:
 *         updates `qa3572-mark`, then `respond({ status: 'performed' })`.
 *
 * WHY THIS FIXTURE EXISTS
 * -----------------------
 * The live rows of #3572 need a THIRD-PARTY installed app that supplies
 * app-mode data through the shipped installed-agent carrier, framed in the
 * `installed-<id>` host window (#3502) and reached through #3564's host->frame
 * relay. No shipped fixture supplied `window.__FREDO_APP_MODE__`. The #3564
 * fixture family (`installed-apps-host/fixtures/build-relay-fixture.mjs`) is
 * left untouched: its own suite rows name its three archives.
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
 *     capabilities.version 1 and exactly one declared action (`appmode.mark`,
 *     risk `changing`, undoable, app-local: NO `hostAction` key);
 *   - the module carries the `window.__FREDO_APP_MODE__` global, the fresh
 *     provider (the `reads` increment), the undeclared-id prompt token, the
 *     declared action id, the mirror hooks and the `fredo-order-step` handler;
 *   - the prompt's UTF-8 byte length is at or under the 4096-byte cap (the
 *     build line prints the exact byte length the live row asserts against the
 *     span's `appModePromptBytes`).
 *
 * USAGE
 *   node .opencode/tests/app-mode/fixtures/build-app-mode-fixture.mjs
 *   node ... --out <dir>     override the output directory
 *   node ... --verify        re-read the produced archive from DISK and re-check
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
const DEFAULT_OUT = path.join(REPO_ROOT, '.opencode', 'tmp', '3572', 'fixtures', 'packages');

const VERSION = '1.0.0';
const CAPABILITY_MANIFEST_VERSION = 1;
const PROMPT_MAX_BYTES = 4096;
const DECLARED_ACTION_ID = 'appmode.mark';
const UNDECLARED_ACTION_ID = 'qa3572-app-mode.element.explode';
const PROMPT =
  'You are the dedicated agent for the QA3572 App Mode fixture app. ' +
  'Control it only through its declared action ' + DECLARED_ACTION_ID + '; ' +
  'an undeclared id such as ' + UNDECLARED_ACTION_ID + ' is not available and must never be run.';

const FIXTURES = [
  {
    id: 'qa3572-app-mode',
    displayName: 'QA3572 App Mode',
    note: 'third-party app-mode carrier fixture (prompt + fresh context provider + one declared changing action)',
  },
];

/** The ONE declared order action (app-local: `hostAction` is deliberately absent). */
const DECLARATION = {
  id: DECLARED_ACTION_ID,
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
      'Spec 3572 app-mode fixture (' + fixture.note + '). See .opencode/tests/app-mode/fixtures/.',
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
    '  <title>' + escapeHtml(displayName) + ' - Fredo app-mode fixture</title>\n' +
    '  <meta name="viewport" content="width=device-width, initial-scale=1" />\n' +
    '</head>\n' +
    '<body>\n' +
    '  <!-- Generated by .opencode/tests/app-mode/fixtures/build-app-mode-fixture.mjs\n' +
    '       (Spec #3572). This package defines window.__FREDO_APP_MODE__ and\n' +
    '       mirrors its state into plain visible text so the native UIA reader\n' +
    '       can read it; it ships no script and claims no host-owned testid. -->\n' +
    '  <noscript>This fixture needs JavaScript.</noscript>\n' +
    '</body>\n' +
    '</html>\n'
  );
}

/**
 * The app's own module. String concatenation only (no template literal), so a
 * backtick can never reach an emitted source file.
 */
function moduleJs(id) {
  var lines = [
    '// Generated by .opencode/tests/app-mode/fixtures/build-app-mode-fixture.mjs',
    '// (Spec #3572). Plain ESM with no bundler and no bundled Tauri API.',
    "var APP_ID = '" + id + "';",
    "var PROMPT = '" + PROMPT.replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "';",
    '',
    'export function mount(ctx) {',
    '  var root = ctx && ctx.root;',
    '  if (!root) {',
    "    throw new TypeError(APP_ID + ': ctx.root is missing from InstalledAppContext');",
    '  }',
    '  var doc = root.ownerDocument || document;',
    '',
    '  var reads = 0;',
    "  var lastValue = 'none';",
    '',
    "  var mode = doc.createElement('p');",
    "  mode.setAttribute('data-testid', 'qa3572-mode');",
    '  mode.textContent = ' + "'QA3572-MODE prompt=' + PROMPT.length + 'c appmode.mark'",
    '  root.appendChild(mode);',
    '',
    "  var readsNode = doc.createElement('p');",
    "  readsNode.setAttribute('data-testid', 'qa3572-reads');",
    "  readsNode.textContent = 'QA3572-READS n=0 value=none';",
    '  root.appendChild(readsNode);',
    '',
    "  var mark = doc.createElement('p');",
    "  mark.setAttribute('data-testid', 'qa3572-mark');",
    "  mark.textContent = 'QA3572-MARK note=none';",
    '  root.appendChild(mark);',
    '',
    '  function renderReads() {',
    "    readsNode.textContent = 'QA3572-READS n=' + reads + ' value=' + lastValue;",
    '  }',
    '',
    '  window.__FREDO_APP_MODE__ = {',
    '    prompt: PROMPT,',
    '    context: function () {',
    '      reads += 1;',
    "      lastValue = 'read-' + reads;",
    '      renderReads();',
    '      return {',
    '        version: 1,',
    '        appId: APP_ID,',
    "        entries: [ { key: 'reads', value: lastValue } ],",
    '      };',
    '    },',
    '  };',
    '',
    "  root.addEventListener('fredo-order-step', function (event) {",
    '    var detail = event && event.detail ? event.detail : {};',
    "    var args = detail.args && typeof detail.args === 'object' ? detail.args : {};",
    "    var note = typeof args.note === 'string' && args.note !== '' ? args.note : 'none';",
    "    mark.textContent = 'QA3572-MARK note=' + note;",
    "    detail.respond({ status: 'performed' });",
    '  });',
    '}',
    '',
  ];
  return lines.join('\n');
}

/* ==========================================================================
 * Deterministic zip writer -- stored entries, fixed 1980-01-01 timestamp.
 * (Same writer shape as installed-apps-host/fixtures/build-relay-fixture.mjs.)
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
    { name: 'main.js', data: Buffer.from(moduleJs(fixture.id), 'utf8') },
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
      if (row.id !== DECLARED_ACTION_ID) problems.push('declared action id drifted');
      if (row.risk !== 'changing') problems.push('declared action risk must be changing');
      if (row.undoable !== true) problems.push('declared action must be undoable');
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
    for (const hook of [
      '__FREDO_APP_MODE__',
      'qa3572-mode',
      'qa3572-reads',
      'qa3572-mark',
      'QA3572-READS n=',
      'QA3572-MARK note=',
      'fredo-order-step',
      DECLARED_ACTION_ID,
      UNDECLARED_ACTION_ID,
      'context: function () {',
      'reads += 1;',
      'version: 1,',
      "appId: APP_ID,",
      "entries: [ { key: 'reads', value: lastValue } ],",
    ]) {
      if (text.indexOf(hook) < 0) problems.push('main.js lost the mirror hook: ' + hook);
    }
    if (text.indexOf('`') >= 0) problems.push('main.js contains a backtick');
  }
  if (Buffer.byteLength(PROMPT, 'utf8') > PROMPT_MAX_BYTES) {
    problems.push('prompt exceeds the 4096-byte cap: ' + Buffer.byteLength(PROMPT, 'utf8'));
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

const HELP = `build-app-mode-fixture.mjs -- Spec #3572 app-mode fixture.

Usage:
  node .opencode/tests/app-mode/fixtures/build-app-mode-fixture.mjs [options]

Options:
  --out <dir>   output directory (default: .opencode/tmp/3572/fixtures/packages)
  --verify      re-read every produced archive from DISK and re-check it
  --help        this text

Emits qa3572-app-mode (manifestVersion 3, one app-local order action
appmode.mark, window.__FREDO_APP_MODE__ with a fresh context provider).
Output is deterministic: two runs write byte-identical archives. Compare the
sha256 column across runs.`;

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
  console.log('APP-MODE FIXTURES (Spec #3572)');
  console.log('output directory: ' + options.out);
  console.log('prompt bytes: ' + Buffer.byteLength(PROMPT, 'utf8'));
  console.log('declared action: ' + DECLARED_ACTION_ID + ' (changing, undoable, app-local)');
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
