#!/usr/bin/env node
/**
 * build-local-backend-fixtures.mjs -- the `qa3504-*` fixture set for Spec #3504
 * ("a third-party app declares and ships a local backend that Fredo runs for it").
 *
 * WHAT IT EMITS (under --out, default .opencode/tmp/3504/fixtures)
 * -----------------------------------------------------------------
 *   packages/qa3504-backend-1.0.0.zip            declaring package, healthy backend (F-1, F-7, F-8..F-10, F-15, F-19, F-22..F-27)
 *   packages/qa3504-backend-badexit-1.0.0.zip    declaring package, backend exits 1 immediately -> start_failed (F-28)
 *   packages/qa3504-backend-hang-1.0.0.zip       declaring package, backend never listens -> start_failed on timeout (F-29)
 *   packages/qa3504-control-1.0.0.zip            NON-declaring control, valid v4, no capabilities.localBackend (F-3, F-44)
 *   packages/qa3504-note-control-1.0.0.zip       no-note control: declares highRisk:["high-risk.database-query"] and no
 *                                                 localBackend -> the Settings consent status line falls back to the shipped
 *                                                 shared lines with data-status-source="shared" (F-41; installed only)
 *   packages/qa3504-bad-entry-1.0.0.zip          entry "backend/server.js" -> manifest_invalid_field at capabilities.localBackend.entry (F-11)
 *   packages/qa3504-highrisk-declared-1.0.0.zip  highRisk:["high-risk.local-backend"] -> manifest_invalid_field at capabilities.highRisk[0] (F-12)
 *   packages/qa3504-v3-localbackend-1.0.0.zip    manifestVersion 3 + capabilities.localBackend -> manifest_unknown_field at capabilities.localBackend (F-13)
 *   packages/qa3504-backend-noentry-1.0.0.zip    manifest declares backend/server.exe, archive omits it -> entry_missing (F-14a)
 *   addon-root/qa3504-addon-backend/             declaring folder fixture + the compiled backend/server.exe (the LIVE addon root)
 *   addon-root/qa3504-addon-control/             non-declaring folder control
 *   build/server.exe | server-badexit.exe | server-hang.exe   the three compiled variants
 *
 * WHY A GENERATOR (the #3146 / #3503 precedent)
 * ----------------------------------------------
 * The fixture backend is a committed Rust source (`fixtures/backend/server.rs`, std only)
 * compiled with `rustc` into `backend/server.exe`. One committed source, three compile-time
 * variants: the generator substitutes the `MODE` const in a temporary copy under
 * `<out>/build/` (no `--cfg` flags, so no `unexpected_cfgs` noise on newer rustc) and
 * compiles with `rustc --edition 2021 -O --crate-type bin`.
 *
 * DETERMINISM CONTRACT
 * --------------------
 *   - Node built-ins only (node:child_process, node:crypto, node:fs, node:path, node:url).
 *   - Zip entries are written in a fixed order with the fixed DOS timestamp 1980-01-01
 *     00:00:00 (dosTime 0x0000, dosDate 0x0021) and method 0 (stored), so the archive
 *     writer is a pure function of its inputs. The compiled `.exe` bytes depend on the
 *     local `rustc` version, so NO committed sha256 manifest is shipped: the generator
 *     prints each exe and archive sha256 and self-checks every archive by re-reading its
 *     own bytes. Run it twice and compare the printed archive column for identical exe
 *     bytes.
 *   - Nothing is built from the clock or from randomness.
 *
 * SELF-CHECK (every build; G-314: a gate that never runs is not a gate)
 * --------------------------------------------------------------------
 *   - each archive is re-read from its own bytes (central directory walk, CRC per entry);
 *   - the manifest round-trips inside the archive and every deliberate defect shape is
 *     asserted (bad-entry's entry, highRisk's listing, v3's version, noentry's missing file);
 *   - the healthy declaring packages carry the compiled exe entry whose sha256 matches the
 *     compiled variant;
 *   - the committed addon folder tree carries NO compiled exe (a stray binary would make
 *     the committed tree drift) and the staged addon root DOES carry it;
 *   - every manifest description is at most 280 characters (the shipped field rule).
 *
 * USAGE
 *   node .opencode/tests/local-backend/fixtures/build-local-backend-fixtures.mjs
 *   node ... --out <dir>     override the output directory
 *   node ... --verify        re-read every produced artifact from DISK and re-check it
 *   node ... --help
 *
 * Exit codes: 0 ok / 1 self-check failure / 2 usage or rustc missing.
 */

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '..', '..', '..', '..');
const BACKEND_SOURCE = path.join(HERE, 'backend', 'server.rs');
const ADDON_SOURCE_DIR = path.join(HERE, 'addon');
const DEFAULT_OUT = path.join(REPO_ROOT, '.opencode', 'tmp', '3504', 'fixtures');

const VERSION = '1.0.0';
const ENTRY = 'backend/server.exe';
const DESCRIPTION_CAP = 280;
const MODE_MARKER = 'const MODE: &str = "ok";';

/* ==========================================================================
 * The fixture table -- the manifest shapes the QA Plan rows name.
 * ========================================================================== */

const FIXTURES = [
  {
    id: 'qa3504-backend',
    displayName: 'QA3504 Backend',
    declares: true,
    backendMode: 'ok',
    manifestVersion: 4,
    entry: ENTRY,
    note: 'declaring package, healthy backend',
  },
  {
    id: 'qa3504-backend-badexit',
    displayName: 'QA3504 Backend Badexit',
    declares: true,
    backendMode: 'exit_early',
    manifestVersion: 4,
    entry: ENTRY,
    note: 'declaring package, backend exits before ready',
  },
  {
    id: 'qa3504-backend-hang',
    displayName: 'QA3504 Backend Hang',
    declares: true,
    backendMode: 'never_listen',
    manifestVersion: 4,
    entry: ENTRY,
    note: 'declaring package, backend never accepts',
  },
  {
    id: 'qa3504-control',
    displayName: 'QA3504 Control',
    declares: false,
    backendMode: null,
    manifestVersion: 4,
    entry: null,
    note: 'non-declaring control, valid v4, no capabilities.localBackend',
  },
  {
    // The no-note control for the Settings consent status line (F-41): a declared
    // high-risk capability that supplies neither `grantedNote` nor `blockedNote`, so
    // its row must render the shipped shared lines byte-identically with
    // data-status-source="shared". Installed only; never opened.
    id: 'qa3504-note-control',
    displayName: 'QA3504 Note Control',
    declares: false,
    backendMode: null,
    manifestVersion: 4,
    entry: null,
    highRisk: ['high-risk.database-query'],
    note: 'no-note control, declares high-risk.database-query and no localBackend',
  },
  {
    id: 'qa3504-bad-entry',
    displayName: 'QA3504 Bad Entry',
    declares: true,
    backendMode: null,
    manifestVersion: 4,
    entry: 'backend/server.js',
    note: 'refusal fixture, denied entry extension',
  },
  {
    id: 'qa3504-highrisk-declared',
    displayName: 'QA3504 Highrisk Declared',
    declares: true,
    backendMode: 'ok',
    manifestVersion: 4,
    entry: ENTRY,
    highRisk: ['high-risk.local-backend'],
    note: 'refusal fixture, capability listed in highRisk',
  },
  {
    id: 'qa3504-v3-localbackend',
    displayName: 'QA3504 V3 Localbackend',
    declares: true,
    backendMode: 'ok',
    manifestVersion: 3,
    entry: ENTRY,
    note: 'refusal fixture, capabilities.localBackend at manifestVersion 3',
  },
  {
    id: 'qa3504-backend-noentry',
    displayName: 'QA3504 Backend Noentry',
    declares: true,
    backendMode: null,
    manifestVersion: 4,
    entry: ENTRY,
    omitBackendFile: true,
    note: 'refusal fixture, manifest declares the entry and the archive omits it',
  },
];

function manifestFor(fixture) {
  const manifest = {
    manifestVersion: fixture.manifestVersion,
    id: fixture.id,
    displayName: fixture.displayName,
    version: VERSION,
    engines: { fredo: '>=0.0.0' },
    entry: { document: 'index.html', module: 'main.js' },
    description: 'Spec 3504 fixture (' + fixture.note + '). See .opencode/tests/local-backend/README.md.',
  };
  if (fixture.declares) {
    manifest.capabilities = { version: 1, localBackend: { entry: fixture.entry } };
    if (fixture.highRisk) manifest.capabilities.highRisk = fixture.highRisk;
  } else {
    manifest.capabilities = { version: 1 };
    if (fixture.highRisk) manifest.capabilities.highRisk = fixture.highRisk;
  }
  return manifest;
}

/* ==========================================================================
 * The document and the mirror module (one template; the staged addon root is
 * re-emitted from it, so the committed folder fixture cannot drift).
 * ========================================================================== */

function documentHtml(displayName) {
  // The fixture emits its OWN root (`data-testid="installed-app-root"`) as the body's
  // first (only) block, with the mirror `<pre id="qa3504">` as the root's first child.
  // The host's `already_has_root` check (scheme.rs:1214 / :1301) then finds
  // `data-testid="installed-app-root"` in the entry document and injects NO root of its
  // own (the injected root would otherwise be appended at the end of <body>, after the
  // mirror), and the bootstrap's post-mount `root.focus()` (bootstrap.js:507-531) focuses
  // the fixture's own root at the top of the page: no scroll, mirror on-screen, the child
  // capture non-blank. `moduleJs` keeps writing into `document.getElementById('qa3504')`.
  const label = String(displayName)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
  return (
    '<!doctype html>\n' +
    '<html lang="en">\n' +
    '  <head>\n' +
    '    <meta charset="utf-8" />\n' +
    '    <title>' + label + '</title>\n' +
    '  </head>\n' +
    '  <body>\n' +
    '    <div data-testid="installed-app-root" role="region" aria-label="' + label + '" tabindex="-1"><pre id="qa3504">QA3504 starting</pre></div>\n' +
    '  </body>\n' +
    '</html>\n'
  );
}

function moduleJs(id, declares) {
  const declaresLiteral = declares ? 'true' : 'false';
  return (
    '/**\n' +
    ' * qa3504 mirror module — generated by build-local-backend-fixtures.mjs (Spec #3504).\n' +
    ' * Self-driving: every outcome is rendered as visible text into <pre id="qa3504">.\n' +
    ' * Read it with a native UIA read of the installed window (tauri_webview_* times out\n' +
    ' * against an installed-<id> window). Grammar in .opencode/tests/local-backend/README.md.\n' +
    ' */\n' +
    "const APP_ID = '" + id + "';\n" +
    'const DECLARES_BACKEND = ' + declaresLiteral + ';\n' +
    'const lines = [];\n' +
    '\n' +
    'function render(line) {\n' +
    '  lines.push(line);\n' +
    "  const node = document.getElementById('qa3504');\n" +
    '  if (node) node.textContent = lines.join("\\n");\n' +
    '}\n' +
    '\n' +
    'function pass(id, detail) {\n' +
    "  render('PASS ' + id + (detail ? ' ' + detail : ''));\n" +
    '}\n' +
    '\n' +
    'function fail(id, detail) {\n' +
    "  render('FAIL ' + id + (detail ? ' ' + detail : ''));\n" +
    '}\n' +
    '\n' +
    'function readConfig() {\n' +
    "  const node = document.getElementById('__fredo-config');\n" +
    '  if (!node || !node.textContent) return null;\n' +
    '  try {\n' +
    '    const parsed = JSON.parse(node.textContent);\n' +
    "    return parsed && typeof parsed === 'object' ? parsed : null;\n" +
    '  } catch (error) {\n' +
    '    return null;\n' +
    '  }\n' +
    '}\n' +
    '\n' +
    'function noteElement() {\n' +
    "  return document.querySelector('[data-testid=\"installed-app-backend-note\"]');\n" +
    '}\n' +
    '\n' +
    'function describeNote() {\n' +
    '  const note = noteElement();\n' +
    '  if (!note) {\n' +
    "    return 'QA3504-NOTE present=false state=none code=none codeText=none role=none aria-live=none text=none';\n" +
    '  }\n' +
    "  const state = note.getAttribute('data-backend-state') || 'none';\n" +
    "  const code = note.getAttribute('data-backend-code') || 'none';\n" +
    "  const codeNode = note.querySelector('[data-testid=\"installed-app-backend-note-code\"]');\n" +
    "  const codeText = codeNode ? String(codeNode.textContent || '').trim() : 'none';\n" +
    "  const role = note.getAttribute('role') || 'none';\n" +
    "  const live = note.getAttribute('aria-live') || 'none';\n" +
    '  // text= is the note SENTENCE only: the mono code child (installed-app-backend-note-code,\n' +
    '  // rendered in the failed state) is read separately as codeText=. Clone the note, remove\n' +
    '  // the code child from the clone, and read the clone textContent; the live node is never\n' +
    '  // mutated.\n' +
    '  const clone = note.cloneNode(true);\n' +
    "  const cloneCode = clone.querySelector('[data-testid=\"installed-app-backend-note-code\"]');\n" +
    '  if (cloneCode && cloneCode.parentNode) cloneCode.parentNode.removeChild(cloneCode);\n' +
    "  const text = String(clone.textContent || '').trim();\n" +
    '  return (\n' +
    "    'QA3504-NOTE present=true state=' + state + ' code=' + code + ' codeText=' + codeText +\n" +
    "    ' role=' + role + ' aria-live=' + live + ' text=' + text\n" +
    '  );\n' +
    '}\n' +
    '\n' +
    'function describeBackend() {\n' +
    '  const parsed = readConfig();\n' +
    "  const backend = parsed && parsed.backend && typeof parsed.backend === 'object' ? parsed.backend : null;\n" +
    "  const keys = backend ? Object.keys(backend).sort().join(',') : 'none';\n" +
    "  const state = backend ? String(backend.state) : 'absent';\n" +
    "  const port = backend && backend.port !== undefined && backend.port !== null ? String(backend.port) : 'absent';\n" +
    "  const token = backend && typeof backend.token === 'string' && backend.token.length > 0 ? 'present' : 'absent';\n" +
    "  const code = backend && backend.code !== undefined && backend.code !== null ? String(backend.code) : 'absent';\n" +
    "  const detail = backend && typeof backend.detail === 'string' && backend.detail.length > 0 ? 'present' : 'absent';\n" +
    '  const shim = window.__FREDO_INSTALLED__;\n' +
    "  const globalBackend = shim && shim.backend && typeof shim.backend === 'object' ? 'present' : 'absent';\n" +
    '  return {\n' +
    '    backend: backend,\n' +
    '    keys: keys,\n' +
    '    state: state,\n' +
    '    port: port,\n' +
    '    token: token,\n' +
    '    code: code,\n' +
    '    detail: detail,\n' +
    '    line:\n' +
    "      'QA3504-CONFIG state=' + state + ' port=' + port + ' token=' + token + ' code=' + code +\n" +
    "      ' detail=' + detail + ' keys=' + keys + ' global=' + globalBackend,\n" +
    '  };\n' +
    '}\n' +
    '\n' +
    'async function probeFetch(url, headers) {\n' +
    '  try {\n' +
    '    const response = await fetch(url, { headers: headers || {} });\n' +
    '    const text = await response.text();\n' +
    "    let marker = 'none';\n" +
    "    let dataWrite = 'none';\n" +
    '    try {\n' +
    '      const parsed = JSON.parse(text);\n' +
    '      if (parsed && parsed.marker !== undefined) marker = String(parsed.marker);\n' +
    '      if (parsed && parsed.dataWrite !== undefined) dataWrite = String(parsed.dataWrite);\n' +
    '    } catch (error) {\n' +
    "      marker = 'non-json';\n" +
    '    }\n' +
    '    return { ok: true, status: response.status, marker: marker, dataWrite: dataWrite, text: text };\n' +
    '  } catch (error) {\n' +
    '    const message = error && error.message ? error.message : String(error);\n' +
    "    return { ok: false, status: 0, marker: 'none', dataWrite: 'none', text: 'error:' + message };\n" +
    '  }\n' +
    '}\n' +
    '\n' +
    'async function invokeForbidden(action) {\n' +
    '  const shim = window.__FREDO_INSTALLED__;\n' +
    "  if (!shim || typeof shim.invoke !== 'function') return 'shim-absent';\n" +
    '  try {\n' +
    '    await shim.invoke(action, {});\n' +
    "    return 'resolved';\n" +
    '  } catch (error) {\n' +
    "    let payload = error;\n" +
    "    if (typeof payload === 'string') {\n" +
    '      try {\n' +
    '        payload = JSON.parse(payload);\n' +
    '      } catch (parseError) {\n' +
    '        payload = null;\n' +
    '      }\n' +
    '    }\n' +
    "    if (payload && typeof payload === 'object' && payload.code) return 'rejected:' + String(payload.code);\n" +
    "    if (error && typeof error === 'object' && error.code) return 'rejected:' + String(error.code);\n" +
    "    if (error && typeof error.message === 'string') return 'rejected-message:' + error.message;\n" +
    "    return 'rejected-other:' + String(error);\n" +
    '  }\n' +
    '}\n' +
    '\n' +
    'export function mount(ctx) {\n' +
    "  const mountId = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);\n" +
    "  render('QA3504-MIRROR app=' + APP_ID + ' declares=' + DECLARES_BACKEND + ' mount=' + mountId);\n" +
    '  const described = describeBackend();\n' +
    '  render(described.line);\n' +
    '  render(describeNote());\n' +
    '\n' +
    '  if (!DECLARES_BACKEND) {\n' +
    '    void (async () => {\n' +
    "      if (described.backend === null) pass('F-3', 'control-no-backend-key');\n" +
    "      else fail('F-3', 'control-carries-backend-key keys=' + described.keys);\n" +
    "      if (noteElement() === null) pass('F-3', 'control-no-note');\n" +
    "      else fail('F-3', 'control-renders-note');\n" +
    '    })();\n' +
    '    return;\n' +
    '  }\n' +
    '\n' +
    '  void (async () => {\n' +
    '    const backend = described.backend;\n' +
    '    if (!backend) {\n' +
    "      fail('F-1', 'declaring-app-carries-no-backend-object');\n" +
    '      return;\n' +
    '    }\n' +
    '\n' +
    "    if (described.state === 'running') {\n" +
    '      const port = described.port;\n' +
    '      const tokenValue = backend.token;\n' +
    "      const withToken = await probeFetch('http://127.0.0.1:' + port + '/probe', {\n" +
    "        Authorization: 'Bearer ' + tokenValue,\n" +
    '      });\n' +
    '      render(\n' +
    "        'QA3504-PROBE leg=with-token status=' + withToken.status + ' marker=' + withToken.marker +\n" +
    "          ' dataWrite=' + withToken.dataWrite,\n" +
    '      );\n' +
    "      if (withToken.ok && withToken.status === 200 && withToken.marker === 'QA3504-OK') {\n" +
    "        pass('F-7', 'tokenised-fetch-200');\n" +
    '      } else {\n' +
    "        fail('F-7', 'tokenised-fetch status=' + withToken.status + ' marker=' + withToken.marker + ' text=' + withToken.text);\n" +
    '      }\n' +
    '\n' +
    "      const noToken = await probeFetch('http://127.0.0.1:' + port + '/probe', {});\n" +
    "      render('QA3504-PROBE leg=no-token status=' + noToken.status + ' marker=' + noToken.marker);\n" +
    "      if (noToken.ok && noToken.status === 401 && noToken.marker === 'QA3504-UNAUTHORIZED') {\n" +
    "        pass('F-7', 'no-token-401');\n" +
    '      } else {\n' +
    "        fail('F-7', 'no-token status=' + noToken.status + ' marker=' + noToken.marker);\n" +
    '      }\n' +
    '\n' +
    "      const wrongToken = await probeFetch('http://127.0.0.1:' + port + '/probe', {\n" +
    "        Authorization: 'Bearer wrong',\n" +
    '      });\n' +
    "      render('QA3504-PROBE leg=wrong-token status=' + wrongToken.status + ' marker=' + wrongToken.marker);\n" +
    "      if (wrongToken.ok && wrongToken.status === 401 && wrongToken.marker === 'QA3504-UNAUTHORIZED') {\n" +
    "        pass('F-7', 'wrong-token-401');\n" +
    '      } else {\n' +
    "        fail('F-7', 'wrong-token status=' + wrongToken.status + ' marker=' + wrongToken.marker);\n" +
    '      }\n' +
    '\n' +
    "      if (noteElement() === null) pass('F-1', 'running-no-note');\n" +
    "      else fail('F-1', 'running-renders-note');\n" +
    "    } else if (described.state === 'consent_required') {\n" +
    '      if (\n' +
    "        described.port === 'absent' &&\n" +
    "        described.token === 'absent' &&\n" +
    "        described.code === 'absent' &&\n" +
    "        described.detail === 'absent'\n" +
    '      ) {\n' +
    "        pass('F-4', 'consent-required-no-port-token');\n" +
    '      } else {\n' +
    "        fail('F-4', 'consent-required-carries keys=' + described.keys);\n" +
    '      }\n' +
    '      const note = noteElement();\n' +
    "      if (note && note.getAttribute('data-backend-state') === 'consent_required') {\n" +
    "        pass('F-4', 'consent-note-rendered');\n" +
    '      } else {\n' +
    "        fail('F-4', 'consent-note-missing');\n" +
    '      }\n' +
    "    } else if (described.state === 'failed') {\n" +
    '      if (\n' +
    "        described.port === 'absent' &&\n" +
    "        described.token === 'absent' &&\n" +
    "        described.code !== 'absent' &&\n" +
    "        described.detail === 'present'\n" +
    '      ) {\n' +
    "        pass('F-28', 'failed-code-detail-present');\n" +
    '      } else {\n' +
    "        fail('F-28', 'failed-shape keys=' + described.keys);\n" +
    '      }\n' +
    '      const note = noteElement();\n' +
    '      if (\n' +
    '        note &&\n' +
    "        note.getAttribute('data-backend-state') === 'failed' &&\n" +
    "        note.getAttribute('data-backend-code') === described.code\n" +
    '      ) {\n' +
    "        pass('F-28', 'failed-note-code=' + described.code);\n" +
    '      } else {\n' +
    "        fail('F-28', 'failed-note-missing-or-code-mismatch');\n" +
    '      }\n' +
    '    } else {\n' +
    "      fail('F-1', 'unknown-backend-state=' + described.state);\n" +
    '    }\n' +
    '\n' +
    "    const startAttempt = await invokeForbidden('local_backend_start');\n" +
    "    render('QA3504-CANNOT-START action=local_backend_start outcome=' + startAttempt);\n" +
    "    if (startAttempt === 'rejected:action_not_grantable') pass('F-6', 'local_backend_start-refused');\n" +
    "    else fail('F-6', 'local_backend_start=' + startAttempt);\n" +
    '\n' +
    "    const stopAttempt = await invokeForbidden('local_backend_stop');\n" +
    "    render('QA3504-CANNOT-START action=local_backend_stop outcome=' + stopAttempt);\n" +
    "    if (stopAttempt === 'rejected:action_not_grantable') pass('F-6', 'local_backend_stop-refused');\n" +
    "    else fail('F-6', 'local_backend_stop=' + stopAttempt);\n" +
    '  })();\n' +
    '}\n'
  );
}

/* ==========================================================================
 * Deterministic zip writer / reader (stored, fixed DOS timestamp) -- the same
 * discipline as build-package-fixtures.mjs, self-contained here.
 * ========================================================================== */

const DOS_TIME = 0x0000;
const DOS_DATE = 0x0021;
const VERSION_NEEDED = 20;
const FLAG_UTF8 = 0x0800;

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let bit = 0; bit < 8; bit++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = (c >>> 8) ^ CRC_TABLE[(c ^ buf[i]) & 0xff];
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

/** Walk the central directory and verify every entry (a DIFFERENT path from the writer). */
function verifyZip(buf) {
  if (buf.length < 22) throw new Error('archive too short to hold an EOCD');
  const eocdOffset = buf.length - 22;
  if (buf.readUInt32LE(eocdOffset) !== 0x06054b50) throw new Error('EOCD signature missing');
  const count = buf.readUInt16LE(eocdOffset + 10);
  const cdSize = buf.readUInt32LE(eocdOffset + 12);
  const cdOffset = buf.readUInt32LE(eocdOffset + 16);
  if (cdOffset + cdSize > buf.length) throw new Error('central directory out of bounds');
  const entries = [];
  let cursor = cdOffset;
  for (let i = 0; i < count; i++) {
    if (buf.readUInt32LE(cursor) !== 0x02014b50) throw new Error('bad central header at ' + cursor);
    const method = buf.readUInt16LE(cursor + 10);
    const crc = buf.readUInt32LE(cursor + 16);
    const compressed = buf.readUInt32LE(cursor + 20);
    const uncompressed = buf.readUInt32LE(cursor + 24);
    const nameLen = buf.readUInt16LE(cursor + 28);
    const extraLen = buf.readUInt16LE(cursor + 30);
    const commentLen = buf.readUInt16LE(cursor + 32);
    const localOffset = buf.readUInt32LE(cursor + 42);
    const name = buf.slice(cursor + 46, cursor + 46 + nameLen).toString('utf8');
    if (buf.readUInt32LE(localOffset) !== 0x04034b50) throw new Error('bad local header for ' + name);
    const localNameLen = buf.readUInt16LE(localOffset + 26);
    const localExtraLen = buf.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    const data = buf.slice(dataStart, dataStart + compressed);
    if (method !== 0) throw new Error('unexpected compression method ' + method + ' for ' + name);
    if (data.length !== uncompressed) throw new Error('size mismatch for ' + name);
    if (crc32(data) !== crc) throw new Error('crc mismatch for ' + name);
    entries.push({ name, data, bytes: uncompressed, crc32: crc.toString(16).padStart(8, '0') });
    cursor += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

function readZipEntry(buf, wantedName) {
  for (const entry of verifyZip(buf)) {
    if (entry.name === wantedName) return entry.data;
  }
  return null;
}

/* ==========================================================================
 * rustc: one committed source, three compile-time MODE variants.
 * ========================================================================== */

function compileVariant(mode, outPath) {
  const source = readFileSync(BACKEND_SOURCE, 'utf8');
  if (!source.includes(MODE_MARKER)) {
    throw new Error('server.rs no longer carries the MODE marker: ' + MODE_MARKER);
  }
  const buildDir = path.join(OUT_DIR, 'build');
  mkdirSync(buildDir, { recursive: true });
  const variantPath = path.join(buildDir, 'server-' + mode + '.rs');
  writeFileSync(
    variantPath,
    source.replace(MODE_MARKER, 'const MODE: &str = "' + mode + '";'),
    'utf8',
  );
  try {
    execFileSync(
      'rustc',
      ['--edition', '2021', '-O', '--crate-type', 'bin', '-o', outPath, variantPath],
      { cwd: buildDir, stdio: ['ignore', 'pipe', 'pipe'] },
    );
  } catch (error) {
    if (error && error.code === 'ENOENT') {
      throw new Error(
        'rustc was not found on PATH: the fixture backend cannot be compiled, so every fixture-dependent row is UNVERIFIED (named blocker: rustc absent)',
      );
    }
    const stderr = error && error.stderr ? String(error.stderr) : String(error && error.message);
    throw new Error('rustc failed for mode "' + mode + '": ' + stderr);
  }
  if (!existsSync(outPath) || statSync(outPath).size === 0) {
    throw new Error('rustc reported success but ' + outPath + ' is missing or empty');
  }
  return readFileSync(outPath);
}

/* ==========================================================================
 * Filesystem helpers (no fs.cpSync dependency).
 * ========================================================================== */

function copyTree(sourceDir, targetDir) {
  mkdirSync(targetDir, { recursive: true });
  for (const name of readdirSync(sourceDir)) {
    const sourcePath = path.join(sourceDir, name);
    const targetPath = path.join(targetDir, name);
    if (statSync(sourcePath).isDirectory()) copyTree(sourcePath, targetPath);
    else copyFileSync(sourcePath, targetPath);
  }
}

/* ==========================================================================
 * Package entries + self-check.
 * ========================================================================== */

function packageEntries(fixture, backendBytes) {
  const entries = [];
  entries.push({
    name: 'fredo-app.json',
    data: Buffer.from(JSON.stringify(manifestFor(fixture), null, 2) + '\n', 'utf8'),
  });
  entries.push({ name: 'index.html', data: Buffer.from(documentHtml(fixture.displayName), 'utf8') });
  entries.push({ name: 'main.js', data: Buffer.from(moduleJs(fixture.id, fixture.declares), 'utf8') });
  if (fixture.declares && fixture.backendMode && !fixture.omitBackendFile && fixture.entry === ENTRY) {
    if (!backendBytes) throw new Error(fixture.id + ' needs compiled backend bytes');
    entries.push({ name: ENTRY, data: backendBytes });
  }
  return entries;
}

function selfCheck(fixture, archive, entries, backendBytes) {
  const problems = [];
  const listed = verifyZip(archive);
  const writtenNames = entries.map((entry) => entry.name);
  const readNames = listed.map((entry) => entry.name);
  if (JSON.stringify(writtenNames) !== JSON.stringify(readNames)) {
    problems.push('entry order/names drifted: ' + JSON.stringify(readNames));
  }

  const manifestBytes = readZipEntry(archive, 'fredo-app.json');
  if (!manifestBytes) {
    problems.push('fredo-app.json is missing from the archive');
    return problems;
  }
  let parsed = null;
  try {
    parsed = JSON.parse(manifestBytes.toString('utf8'));
  } catch (error) {
    problems.push('fredo-app.json is not valid JSON: ' + error.message);
    return problems;
  }

  const expected = manifestFor(fixture);
  for (const key of Object.keys(expected)) {
    if (JSON.stringify(parsed[key]) !== JSON.stringify(expected[key])) {
      problems.push('manifest field drifted inside the archive: ' + key);
    }
  }
  if (parsed.id !== fixture.id) problems.push('manifest id drifted: ' + parsed.id);
  if (typeof parsed.description !== 'string' || parsed.description.length > DESCRIPTION_CAP) {
    problems.push('description exceeds the shipped ' + DESCRIPTION_CAP + '-character cap');
  }
  if (parsed.manifestVersion !== fixture.manifestVersion) {
    problems.push('manifestVersion drifted: ' + parsed.manifestVersion);
  }
  if (!/^[a-z0-9-]+$/.test(parsed.id)) problems.push('id is not lowercase-kebab: ' + parsed.id);

  if (fixture.declares) {
    const entryValue = parsed.capabilities && parsed.capabilities.localBackend && parsed.capabilities.localBackend.entry;
    if (entryValue !== fixture.entry) {
      problems.push('capabilities.localBackend.entry drifted: ' + entryValue);
    }
    if (fixture.omitBackendFile) {
      if (readZipEntry(archive, ENTRY)) problems.push('noentry fixture must NOT carry ' + ENTRY);
    } else if (fixture.entry === ENTRY && backendBytes) {
      const exeBytes = readZipEntry(archive, ENTRY);
      if (!exeBytes) problems.push(ENTRY + ' is missing from the archive');
      else if (sha256(exeBytes) !== sha256(backendBytes)) problems.push(ENTRY + ' bytes differ from the compiled variant');
    }
    if (fixture.highRisk) {
      if (!Array.isArray(parsed.capabilities.highRisk) || parsed.capabilities.highRisk[0] !== 'high-risk.local-backend') {
        problems.push('highRisk listing drifted: ' + JSON.stringify(parsed.capabilities.highRisk));
      }
    }
    if (fixture.manifestVersion < 4 && !parsed.capabilities.localBackend) {
      problems.push('the v3 refusal fixture must carry capabilities.localBackend');
    }
  } else {
    if (parsed.capabilities && Object.prototype.hasOwnProperty.call(parsed.capabilities, 'localBackend')) {
      problems.push('the non-declaring control must NOT carry capabilities.localBackend');
    }
    if (readZipEntry(archive, ENTRY)) problems.push('the non-declaring control must NOT carry ' + ENTRY);
    if (fixture.highRisk) {
      if (JSON.stringify(parsed.capabilities.highRisk) !== JSON.stringify(fixture.highRisk)) {
        problems.push('highRisk listing drifted: ' + JSON.stringify(parsed.capabilities.highRisk));
      }
    } else if (parsed.capabilities && Object.prototype.hasOwnProperty.call(parsed.capabilities, 'highRisk')) {
      problems.push('a non-declaring fixture with no highRisk must NOT carry capabilities.highRisk');
    }
  }
  return problems;
}

function sha256(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

/* ==========================================================================
 * Build + stage + verify.
 * ========================================================================== */

let OUT_DIR = DEFAULT_OUT;

function buildAll(options) {
  const problems = [];
  const packagesDir = path.join(OUT_DIR, 'packages');
  mkdirSync(packagesDir, { recursive: true });
  const buildDir = path.join(OUT_DIR, 'build');
  mkdirSync(buildDir, { recursive: true });

  const variants = {};
  for (const [mode, fileName] of [
    ['ok', 'server.exe'],
    ['exit_early', 'server-badexit.exe'],
    ['never_listen', 'server-hang.exe'],
  ]) {
    const outPath = path.join(buildDir, fileName);
    const bytes = compileVariant(mode, outPath);
    variants[mode] = bytes;
    console.log(
      'EXE mode=' + mode + ' path=' + outPath + ' bytes=' + bytes.length + ' sha256=' + sha256(bytes),
    );
  }

  const built = [];
  for (const fixture of FIXTURES) {
    const backendBytes = fixture.backendMode ? variants[fixture.backendMode] : null;
    const entries = packageEntries(fixture, backendBytes);
    const archive = buildZip(entries);
    const fileName = fixture.id + '-' + VERSION + '.zip';
    const filePath = path.join(packagesDir, fileName);
    writeFileSync(filePath, archive);
    const fixtureProblems = selfCheck(fixture, archive, entries, backendBytes);
    for (const problem of fixtureProblems) problems.push(fixture.id + ': ' + problem);
    console.log(
      'FIXTURE id=' + fixture.id + ' file=' + filePath + ' bytes=' + archive.length +
        ' sha256=' + sha256(archive) + ' entries=' + entries.map((entry) => entry.name).join(','),
    );
    built.push({ fixture, fileName, filePath, archive });
  }

  // Stage the live addon root: the committed folder tree is source-only, the exe is compiled in.
  const addonRoot = path.join(OUT_DIR, 'addon-root');
  rmSync(addonRoot, { recursive: true, force: true });
  mkdirSync(addonRoot, { recursive: true });
  for (const folder of ['qa3504-addon-backend', 'qa3504-addon-control']) {
    const sourceFolder = path.join(ADDON_SOURCE_DIR, folder);
    if (!existsSync(sourceFolder)) {
      problems.push('committed addon folder fixture missing: ' + sourceFolder);
      continue;
    }
    const targetFolder = path.join(addonRoot, folder);
    copyTree(sourceFolder, targetFolder);
    const declares = folder === 'qa3504-addon-backend';
    writeFileSync(
      path.join(targetFolder, 'index.html'),
      documentHtml(declares ? 'QA3504 Addon Backend' : 'QA3504 Addon Control'),
      'utf8',
    );
    writeFileSync(path.join(targetFolder, 'main.js'), moduleJs(folder, declares), 'utf8');
    if (declares) {
      mkdirSync(path.join(targetFolder, 'backend'), { recursive: true });
      writeFileSync(path.join(targetFolder, 'backend', 'server.exe'), variants.ok);
      console.log(
        'ADDON_ROOT app=' + folder + ' folder=' + targetFolder + ' entry=' +
          path.join(targetFolder, 'backend', 'server.exe'),
      );
    } else {
      console.log('ADDON_ROOT app=' + folder + ' folder=' + targetFolder + ' entry=none');
    }
  }

  // Control: the committed folder tree must NOT carry a compiled binary (a stray exe drifts it).
  const committedExe = path.join(ADDON_SOURCE_DIR, 'qa3504-addon-backend', 'backend', 'server.exe');
  if (existsSync(committedExe)) {
    problems.push(
      'the committed addon folder tree carries a compiled exe (' + committedExe +
        '): the committed tree is source-only; delete it (the generator stages it into the live root)',
    );
  }

  if (options.verify) {
    // Re-read every artifact from DISK and re-check it (a write failure must not read as a pass).
    for (const item of built) {
      const diskBytes = readFileSync(item.filePath);
      if (sha256(diskBytes) !== sha256(item.archive)) {
        problems.push(item.fixture.id + ': the archive on disk differs from the bytes built in memory');
        continue;
      }
      const entries = verifyZip(diskBytes);
      if (entries.length === 0) problems.push(item.fixture.id + ': re-read from disk has zero entries');
    }
    const stagedExe = path.join(addonRoot, 'qa3504-addon-backend', 'backend', 'server.exe');
    if (!existsSync(stagedExe) || statSync(stagedExe).size === 0) {
      problems.push('the staged addon root is missing a non-empty backend/server.exe');
    }
  }

  if (problems.length > 0) {
    for (const problem of problems) console.error('PROBLEM: ' + problem);
    console.error('RESULT: FAILED (' + problems.length + ' problem(s))');
    process.exit(1);
  }
  console.log(
    'RESULT: OK (' + built.length + ' packages, 2 addon folders staged at ' + addonRoot +
      '; run again with --verify to re-read every artifact from disk)',
  );
}

function parseArgs(argv) {
  const options = { help: false, verify: false, out: DEFAULT_OUT };
  for (let i = 0; i < argv.length; i++) {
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
  let options;
  try {
    options = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error('ERROR: ' + error.message);
    process.exit(2);
  }
  if (options.help) {
    console.log('usage: node build-local-backend-fixtures.mjs [--out <dir>] [--verify]');
    return;
  }
  OUT_DIR = options.out;
  try {
    buildAll(options);
  } catch (error) {
    console.error('ERROR: ' + (error && error.message ? error.message : String(error)));
    process.exit(2);
  }
}

main();
