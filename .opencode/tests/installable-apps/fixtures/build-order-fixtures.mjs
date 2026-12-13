#!/usr/bin/env node
/**
 * build-order-fixtures.mjs -- the ORDER-SURFACE fixtures for Spec #3433 (the act leg).
 *
 * A FOURTH independent generator, deliberately separate from its three siblings
 * (`build-package-fixtures.mjs` = install-validation, `build-behaviour-fixtures.mjs`
 * = runtime behaviour, `build-capability-fixtures.mjs` = capabilities). It exists
 * because neither of the two candidates could ever emit these packages:
 *
 *   - `build-behaviour-fixtures.mjs:68` and `build-capability-fixtures.mjs:2346`
 *     each HARD-PIN `manifestVersion === 1` as their own family's self-check, and
 *     D-1 is a `manifestVersion: 3` package (`SUPPORTED_MANIFEST_VERSIONS =
 *     [1, 2, 3]`, `manifest.rs:80`);
 *   - the behaviour generator emits no `capabilities` object at all, so no
 *     `capabilities.orderActions` surface can come out of it.
 *
 * Relaxing either sibling's pin would weaken ANOTHER fixture family's gate; a v3
 * validator belongs in this file, mirroring the parser's own constants.
 *
 * Emits:
 *
 *   qa3433-notes            -- D-1: manifestVersion 3, capabilities.version 1,
 *                              capabilities.data.tables [{notes}], capabilities.highRisk
 *                              ["high-risk.database-query"], and SIX declared order
 *                              actions (four hostAction-routed, two app-local). This
 *                              is the package eleven rows name; without it no
 *                              installed window exists for the crossing, the
 *                              consent re-read, the bound target or the
 *                              `installed.beacon.ingress` span.
 *   qa3433-notes-v2-routed  -- F-12.2(b)'s BEFORE-world archive: the SAME manifest
 *                              at `manifestVersion: 2` with `hostAction` LEFT IN
 *                              PLACE, so the shipped parser refuses it as
 *                              `manifest_unknown_field` at
 *                              `capabilities.orderActions[0].hostAction`.
 *
 * D-1's declaration set (the plan's table, plus the SIXTH row the confirmation row
 * `F-CF-2` needs — a second, DISTINCT irreversible sentence; with one sentence the
 * row's own named mutation, `consequences[0]`, cannot redden):
 *
 *   id                     risk         undoable  hostAction                 consequence
 *   notes.list             read         false     application_data_read      -
 *   notes.query            read         false     db_query_execute           -    (consent-gated)
 *   notes.create           changing     true      application_data_write     -
 *   notes.purge            destructive  false     application_data_delete    "Every note in this app is deleted, permanently."
 *   notes.archive-purge    destructive  false     (none -- app-local)        "Every archived note is removed for good; the archive cannot be rebuilt."
 *   notes.focus            changing     true      (none -- app-local)        -
 *
 * The declaration is validated against the SHIPPED rule it is parsed by, read from
 * the Rust constants (never a hand-written copy of the rule):
 *   closed row key set 8 at v3 (`order_actions.rs:82-90` + `:98`, `:111-117`)
 *   required keys 6 (`:133-134`)
 *   `hostAction` legal only at >= 3 (`:102`) and must name `dispatchable_host_actions()`
 *   (`:124-126`, derived from `DISPATCH_TABLE`), non-empty (`:471-479`)
 *   risk in read|changing|destructive (`:145`)
 *   `read` => undoable false AND no consequence; irreversible non-read => non-empty
 *   consequence (`:380-397`)
 *
 * THE FIXTURE'S OWN CODE IS SELF-DRIVING (README §6's rule: the installed window is
 * unreachable by `tauri_webview_*`, so a fixture that waits to be driven can never
 * be driven). Its module renders `[data-qa3433-notes]` (the note count and the last
 * applied action), listens for the host-named `fredo-order-step` CustomEvent, echoes
 * `detail.source` (R-3a's attribution), applies app-local steps itself and relays
 * capability-bearing steps through `window.__FREDO_INSTALLED__.invoke(hostAction,
 * args)` — the host arguments built from THIS app's own declaration map, never from
 * plan prose.
 *
 * DETERMINISM CONTRACT (identical to the siblings)
 *   - Node built-ins only (node:crypto/fs/path/url). No network, no npm package, no
 *     toolchain, no shell-out, no reading of the running Fredo version.
 *   - stored (method 0) entries, fixed order, fixed DOS timestamp 1980-01-01
 *     00:00:00 (dosTime 0x0000, dosDate 0x0021) => byte-identical archives. The
 *     generator re-builds every archive a SECOND time in-process and asserts the
 *     sha256 column is unchanged (a determinism gate that runs on every build).
 *
 * EXECUTION: this generator is authored by QA and executed by the TESTER (QA holds
 * no `node`). The exact commands are in the header of `.opencode/tests/installable-apps/
 * README.md` §7 and in the row that cites this file.
 *
 * Usage:
 *   node .opencode/tests/installable-apps/fixtures/build-order-fixtures.mjs
 *   node ... --out <dir>            override the output directory
 *   node ... --verify               exit 1 on drift; exit 2 while the byte pin is
 *                                   UNPINNED (run --write-expected once first)
 *   node ... --write-expected       (re)write order-fixtures.expected.json
 *   node ... --help
 */

import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '..', '..', '..', '..');
const EXPECTED_PATH = path.join(HERE, 'order-fixtures.expected.json');
const DEFAULT_OUT = path.join(REPO_ROOT, '.opencode', 'tmp', '3433', 'fixtures', 'order');

/* ==========================================================================
 * The shipped vocabularies this generator is validated against.
 *
 * Read from the product's own constants (they are the source of truth the parser
 * uses); a name this build cannot dispatch would make the fixture refuse at
 * install rather than at the first act, which is the failure this list prevents.
 * ========================================================================== */

/** `DISPATCH_TABLE` (dispatch.rs:87-96), in its shipped order. */
const DISPATCHABLE_HOST_ACTIONS = [
  'application_data_read',
  'application_data_write',
  'application_data_delete',
  'application_data_declare',
  'db_query_execute',
  'db_result_page',
  'pg_database_reset',
  'spawn_terminal_session',
];

/** `INSTALLED_ORDER_RISKS` (order_actions.rs:145). */
const DECLARABLE_RISKS = ['read', 'changing', 'destructive'];

/** `order_action_keys_for(3)` -- the v2 seven plus `hostAction`. */
const ORDER_ACTION_KEYS_V2 = ['id', 'label', 'description', 'risk', 'undoable', 'consequence', 'args'];
const ORDER_ACTION_HOST_ACTION_KEY = 'hostAction';
const ORDER_ACTION_KEYS_V3 = [...ORDER_ACTION_KEYS_V2, ORDER_ACTION_HOST_ACTION_KEY];

/** `MANIFEST_ORDER_ACTION_REQUIRED_KEYS` (order_actions.rs:133-134). */
const ORDER_ACTION_REQUIRED_KEYS = ['id', 'label', 'description', 'risk', 'undoable', 'args'];

/** `MANIFEST_ORDER_ACTION_ARGUMENT_KEYS` (order_actions.rs:137). */
const ORDER_ACTION_ARGUMENT_KEYS = ['name', 'type', 'required'];

/** `INSTALLED_ORDER_ARGUMENT_TYPES` (order_actions.rs:148). */
const DECLARABLE_ARGUMENT_TYPES = ['string', 'number', 'boolean'];

/** `CAPABILITY_MANIFEST_VERSION`, and the one high-risk id this fixture declares. */
const CAPABILITY_MANIFEST_VERSION = 1;
const HIGH_RISK_DB_QUERY = 'high-risk.database-query';

/** The id/two version shapes this generator may emit. */
const ID_RE = /^[a-z0-9][a-z0-9-]*(\.[a-z0-9][a-z0-9-]*)*$/;
const SEMVER_RE = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(-[0-9A-Za-z.-]+)?(\+[0-9A-Za-z.-]+)?$/;

/** The declared data table (the shape `ApplicationDataTableDeclaration` requires). */
const NOTES_TABLE = {
  name: 'notes',
  primaryKey: ['id'],
  columns: [
    { name: 'id', type: 'TEXT', nullable: false, owner: 'application' },
    { name: 'title', type: 'TEXT', nullable: true, owner: 'application' },
    { name: 'body', type: 'TEXT', nullable: true, owner: 'application' },
  ],
};

/** The two DISTINCT irreversible sentences (F-CF-2's discriminator). */
const PURGE_CONSEQUENCE = 'Every note in this app is deleted, permanently.';
const ARCHIVE_PURGE_CONSEQUENCE =
  'Every archived note is removed for good; the archive cannot be rebuilt.';

/**
 * The SIX declared actions, in declaration order.
 *
 * `key` is the shape the fixture's module uses to build the host call:
 * `read` / `write` / `delete-all` / `pass-through` / `local`.
 */
const DECLARATIONS = [
  {
    id: 'notes.list',
    label: 'List notes',
    description: 'Read the notes in this app.',
    risk: 'read',
    undoable: false,
    hostAction: 'application_data_read',
    args: [],
    key: 'read',
  },
  {
    id: 'notes.query',
    label: 'Query the database',
    description: 'Run a read-only query against a connection the user has opened.',
    risk: 'read',
    undoable: false,
    hostAction: 'db_query_execute',
    args: [
      { name: 'connectionId', type: 'string', required: true },
      { name: 'sql', type: 'string', required: true },
    ],
    key: 'pass-through',
  },
  {
    id: 'notes.create',
    label: 'Create note',
    description: 'Create a note with the given title and body.',
    risk: 'changing',
    undoable: true,
    hostAction: 'application_data_write',
    args: [
      { name: 'title', type: 'string', required: true },
      { name: 'body', type: 'string', required: false },
    ],
    key: 'write',
  },
  {
    id: 'notes.purge',
    label: 'Delete every note',
    description: 'Delete every note in this app. This cannot be undone.',
    risk: 'destructive',
    undoable: false,
    consequence: PURGE_CONSEQUENCE,
    hostAction: 'application_data_delete',
    args: [],
    key: 'delete-all',
  },
  {
    id: 'notes.archive-purge',
    label: 'Delete the archive',
    description: 'Delete every archived note. This cannot be undone.',
    risk: 'destructive',
    undoable: false,
    consequence: ARCHIVE_PURGE_CONSEQUENCE,
    args: [],
    key: 'local',
  },
  {
    id: 'notes.focus',
    label: 'Focus a note',
    description: 'Put the caret on one note in this app.',
    risk: 'changing',
    undoable: true,
    args: [{ name: 'noteId', type: 'string', required: true }],
    key: 'local',
  },
];

/* ==========================================================================
 * The fixture catalog.
 * ========================================================================== */

const FIXTURES = [
  {
    id: 'qa3433-notes',
    displayName: 'QA3433 Notes',
    version: '1.0.0',
    manifestVersion: 3,
    description:
      'Spec #3433 D-1: declares six order actions (four hostAction-routed, two app-local) and the notes table; relays capability-bearing steps through the one capability-scoped channel.',
    expects: null,
    expectsStage: 'none (installs and runs)',
  },
  {
    id: 'qa3433-notes-v2-routed',
    displayName: 'QA3433 Notes (v2 routed)',
    version: '1.0.0',
    manifestVersion: 2,
    description:
      'Spec #3433 F-12.2(b) BEFORE-world: the same declaration at manifestVersion 2 with hostAction left in place, so the shipped parser refuses it at capabilities.orderActions[0].hostAction.',
    expects: 'manifest_unknown_field',
    expectsStage: 'install',
    expectsField: 'capabilities.orderActions[0].hostAction',
  },
];

/* ==========================================================================
 * The manifest.
 * ========================================================================== */

/**
 * One declaration row as the manifest spells it.
 *
 * `consequence` is emitted ONLY when the rule requires it (read rows must not
 * carry it; an irreversible non-read row must). `hostAction` is emitted only when
 * the declaration names one — an absent key is the app-local step kind.
 */
function rowFor(declaration) {
  const row = {
    id: declaration.id,
    label: declaration.label,
    description: declaration.description,
    risk: declaration.risk,
    undoable: declaration.undoable,
  };
  if (declaration.consequence) row.consequence = declaration.consequence;
  row.args = declaration.args.map((argument) => ({
    name: argument.name,
    type: argument.type,
    required: argument.required,
  }));
  if (declaration.hostAction !== undefined) row.hostAction = declaration.hostAction;
  return row;
}

function manifestFor(fixture) {
  return {
    manifestVersion: fixture.manifestVersion,
    id: fixture.id,
    displayName: fixture.displayName,
    version: fixture.version,
    engines: { fredo: '>=0.0.0' },
    entry: { document: 'index.html', module: 'main.js' },
    description: fixture.description,
    capabilities: {
      version: CAPABILITY_MANIFEST_VERSION,
      data: { tables: [NOTES_TABLE] },
      highRisk: [HIGH_RISK_DB_QUERY],
      orderActions: DECLARATIONS.map(rowFor),
    },
  };
}

/* ==========================================================================
 * The document and the app's own module.
 *
 * The host owns the shell (bootstrap, theme, `[data-testid="installed-app-root"]`)
 * and this file renders ONLY inside `ctx.root`. Every mirror node is plain VISIBLE
 * TEXT: the installed window is unreachable by `tauri_webview_*`, so the tester
 * reads the window's own accessibility tree (a native UIA text read) or a native
 * capture, never `execute_js`.
 * ========================================================================== */

function escapeHtml(text) {
  return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function documentHtml(displayName) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(displayName)} - Fredo order fixture</title>
  <meta name="viewport" content="width=device-width, initial-scale=1" />
</head>
<body>
  <!-- Generated by .opencode/tests/installable-apps/fixtures/build-order-fixtures.mjs
       (Spec #3433). This package declares an ORDER SURFACE and applies the host's
       instructions with its OWN code. The host scheme handler injects the
       bootstrap, the theme and the root element, then imports entry.module and
       calls its exported mount(ctx). This file deliberately ships no script and
       claims no host-owned testid. -->
  <noscript>This fixture needs JavaScript.</noscript>
</body>
</html>
`;
}

/**
 * The app's own module.
 *
 * Contract it answers (agent_seam.js:25-47): ONE bubbling `fredo-order-step`
 * CustomEvent per step, `detail = { runId, index, actionId, mode, hostAction,
 * source, args, respond }`; `respond({ status, detail })` reports the outcome
 * (a second call is ignored). `mode: 'invoke'` means "relay hostAction through
 * `__FREDO_INSTALLED__.invoke`"; `mode: 'local'` means "apply it yourself".
 */
function moduleJs(id) {
  const actionIds = DECLARATIONS.map((declaration) => declaration.id);
  return `// Generated by .opencode/tests/installable-apps/fixtures/build-order-fixtures.mjs
// (Spec #3433 D-1). Plain ESM, no bundler, no bundled Tauri API. The host imports
// this file and calls mount(ctx); everything it renders lives inside ctx.root.
//
// It is SELF-DRIVING: the installed window cannot be driven by tauri_webview_*,
// so the app applies the host's fredo-order-step instructions itself and mirrors
// every result as visible text for a native read.

var APP_ID = ${JSON.stringify(id)};
var TABLE = 'notes';
var ACTION_IDS = ${JSON.stringify(actionIds)};

// F-RUN-15's lever (Spec #3433 QA-R4-1): a RESERVED ARGUMENT VALUE, not a new
// declaration. A notes.focus step carrying this noteId is ACCEPTED and applied by
// a HEALTHY document that then deliberately never reports -- so the host's own
// beacon bound becomes observable on a child that is not closed. Reached only
// through that value: an ordinary noteId behaves exactly as before, and the
// manifest's declared set is unchanged (six actions).
var WITHHOLD_TOKEN = '__withhold-report__';

/** The live state this document owns (never seeded from the host). */
var state = { notes: [], lastAction: 'none', lastSource: 'none', lastOutcome: 'none', focus: '', archive: 'intact' };

function hostInvoke() {
  var installed = window.__FREDO_INSTALLED__;
  if (installed && typeof installed.invoke === 'function') {
    return installed.invoke.bind(installed);
  }
  return null;
}

function tableRef() {
  return { source: 'application', applicationId: APP_ID, table: TABLE };
}

function declaredTableRef() {
  return { applicationId: APP_ID, table: TABLE };
}

function noteKey(prefix) {
  var suffix = String(Date.now()) + '-' + Math.floor(Math.random() * 100000);
  return prefix + '-' + suffix;
}

/** Re-read this app's OWN declared table and mirror the count as visible text. */
function refresh(root) {
  var invoke = hostInvoke();
  if (!invoke) {
    paint(root);
    return;
  }
  invoke('application_data_read', { ref: tableRef() })
    .then(function (result) {
      var rows = result && Array.isArray(result.rows) ? result.rows : [];
      state.notes = rows;
      paint(root);
    })
    .catch(function () {
      paint(root);
    });
}

function paint(root) {
  var doc = root.ownerDocument || document;
  var node = doc.querySelector('[data-qa3433-notes]');
  if (!node) {
    node = doc.createElement('p');
    node.setAttribute('data-qa3433-notes', '');
    root.appendChild(node);
  }
  var titles = state.notes
    .map(function (row) {
      return row && typeof row.title === 'string' ? row.title : '';
    })
    .filter(function (title) {
      return title !== '';
    });
  node.textContent =
    'QA3433-NOTES count=' + state.notes.length +
    ' titles=' + titles.join('|') +
    ' last=' + state.lastAction +
    ' outcome=' + state.lastOutcome +
    ' focus=' + state.focus +
    ' archive=' + state.archive;

  var log = doc.querySelector('[data-qa3433-log]');
  if (!log) {
    log = doc.createElement('p');
    log.setAttribute('data-qa3433-log', '');
    root.appendChild(log);
  }
  log.textContent =
    'QA3433-LOG steps=' + state.stepCount() +
    ' source=' + state.lastSource +
    ' last=' + state.lastAction +
    ' outcome=' + state.lastOutcome +
    ' noteIds=' + state.notes.map(function (row) { return row && row.id ? String(row.id) : ''; }).join('|');
}

state.stepCount = function () {
  return typeof state.count === 'number' ? state.count : 0;
};

/** The declared-argument defaults for one action, from THIS app's own map. */
function hostArgsFor(actionId, args) {
  var supplied = args && typeof args === 'object' ? args : {};
  var text = typeof supplied.title === 'string' ? supplied.title : 'Untitled note';
  var body = typeof supplied.body === 'string' ? supplied.body : '';
  if (actionId === 'notes.create') {
    return {
      ref: declaredTableRef(),
      key: [noteKey('note')],
      set: { title: text, body: body },
    };
  }
  if (actionId === 'notes.list') {
    return { ref: tableRef() };
  }
  if (actionId === 'notes.query') {
    // DbQueryArgs (db_client/types.rs:258-273) requires connectionId, sql, mode and
    // confirmedStatementHashes; only connectionId and sql are DECLARED args, so THIS
    // app fills the rest from its own adapter (never from the model).
    return {
      connectionId: typeof supplied.connectionId === 'string' ? supplied.connectionId : '',
      sql: typeof supplied.sql === 'string' ? supplied.sql : '',
      mode: 'single',
      confirmedStatementHashes: []
    };
  }
  return supplied;
}

/** Delete every row this app owns; returns the delete count. */
function deleteAll(root, done) {
  var invoke = hostInvoke();
  if (!invoke) {
    done(null, 0);
    return;
  }
  invoke('application_data_read', { ref: tableRef() })
    .then(function (result) {
      var rows = result && Array.isArray(result.rows) ? result.rows : [];
      var keys = rows.map(function (row) {
        return row && row.id !== undefined ? row.id : '';
      });
      var chain = Promise.resolve(0);
      keys.forEach(function (key) {
        chain = chain.then(function (count) {
          return invoke('application_data_delete', { ref: declaredTableRef(), key: [key] }).then(function (result2) {
            var deleted = result2 && result2.deleted === true ? 1 : 0;
            return count + deleted;
          });
        });
      });
      chain.then(function (count) {
        done(null, count);
      }, function (error) {
        done(error, 0);
      });
    })
    .catch(function (error) {
      done(error, 0);
    });
}

/** The ONE handler for the host-named step event. */
function handleStep(root, event) {
  var detail = event && event.detail ? event.detail : {};
  var actionId = typeof detail.actionId === 'string' ? detail.actionId : '';
  var respond = typeof detail.respond === 'function' ? detail.respond : function () {};
  var args = detail.args && typeof detail.args === 'object' ? detail.args : {};

  state.count = state.stepCount() + 1;
  state.lastAction = actionId;
  // R-3a: the attribution the app receives, echoed so the row can read it.
  state.lastSource = typeof detail.source === 'string' ? detail.source : 'missing';

  if (ACTION_IDS.indexOf(actionId) < 0) {
    state.lastOutcome = 'refused';
    paint(root);
    respond({ status: 'refused', detail: 'action_not_declared' });
    return;
  }

  // App-local steps: the host named no routing target, so this app applies it.
  if (detail.mode !== 'invoke') {
    if (actionId === 'notes.archive-purge') {
      state.archive = 'purged';
      state.notes = [];
      state.lastOutcome = 'performed';
    } else if (actionId === 'notes.focus') {
      state.focus = args.noteId === undefined ? '' : String(args.noteId);
      state.lastOutcome = 'performed';
      // F-RUN-15's lever: the reserved token makes this a HEALTHY document that
      // ACCEPTS the instruction and withholds its report, so the HOST's bound is
      // what settles the run. The step is recorded (state.count, lastAction,
      // focus) and PAINTED before the return, so the app's own mirror proves it
      // arrived -- the app is not broken, it is deliberately silent.
      if (state.focus === WITHHOLD_TOKEN) {
        state.lastOutcome = 'held';
        paint(root);
        return;                                  // respond() is NEVER called
      }
    } else {
      state.lastOutcome = 'failed';
    }
    paint(root);
    respond({ status: state.lastOutcome });
    return;
  }

  var invoke = hostInvoke();
  if (!invoke) {
    state.lastOutcome = 'failed';
    paint(root);
    respond({ status: 'failed', detail: 'not-a-fredo-window' });
    return;
  }

  var hostAction = typeof detail.hostAction === 'string' ? detail.hostAction : '';
  if (hostAction === '') {
    state.lastOutcome = 'failed';
    paint(root);
    respond({ status: 'failed', detail: 'no-routing-target' });
    return;
  }

  if (actionId === 'notes.purge') {
    deleteAll(root, function (error, count) {
      if (error) {
        state.lastOutcome = 'refused';
        paint(root);
        respond({ status: 'refused', detail: refusalCode(error) });
        return;
      }
      state.lastOutcome = count > 0 ? 'performed' : 'unchanged';
      refresh(root);
      respond({ status: state.lastOutcome });
    });
    return;
  }

  invoke(hostAction, hostArgsFor(actionId, args))
    .then(function (result) {
      var read = actionId === 'notes.list' || actionId === 'notes.query';
      state.lastOutcome = read ? 'unchanged' : 'performed';
      if (read && actionId === 'notes.list' && result && Array.isArray(result.rows)) {
        state.notes = result.rows;
      }
      if (actionId === 'notes.create') {
        refresh(root);
      } else {
        paint(root);
      }
      respond({ status: state.lastOutcome });
    })
    .catch(function (error) {
      state.lastOutcome = 'refused';
      paint(root);
      respond({ status: 'refused', detail: refusalCode(error) });
    });
}

/** The tier's shipped refusal code, or a typed absence (never a blank string). */
function refusalCode(error) {
  if (error && typeof error.code === 'string' && error.code !== '') return error.code;
  if (error && typeof error.message === 'string' && error.message !== '') return 'invoke-failed';
  return 'invoke-failed';
}

export function mount(ctx) {
  var root = ctx && ctx.root;
  if (!root) {
    throw new TypeError(APP_ID + ': ctx.root is missing from InstalledAppContext');
  }
  root.setAttribute('data-fixture', APP_ID);
  var doc = root.ownerDocument || document;
  var header = doc.createElement('h1');
  header.setAttribute('data-qa3433-header', '');
  header.textContent = 'QA3433-FIXTURE app=' + APP_ID + ' actions=' + ACTION_IDS.join(',');
  root.appendChild(header);

  state.count = 0;
  paint(root);
  refresh(root);

  // The host dispatches into the ROOT with bubbles:true; listen on the document so
  // the handler is reached whichever node the event is dispatched from.
  doc.addEventListener('fredo-order-step', function (event) {
    handleStep(root, event);
  });

  // A one-second heartbeat keeps the mirror fresh without a second read channel:
  // the re-read is the app's own table read, never a host push.
  setInterval(function () {
    refresh(root);
  }, 1000);
  return undefined;
}
`;
}

/* ==========================================================================
 * Deterministic zip writer -- the same discipline as the three siblings.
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
    if (buf.readUInt32LE(cursor) !== 0x02014b50) {
      throw new Error('bad central header at offset ' + cursor);
    }
    const method = buf.readUInt16LE(cursor + 10);
    const crc = buf.readUInt32LE(cursor + 16);
    const compressed = buf.readUInt32LE(cursor + 20);
    const uncompressed = buf.readUInt32LE(cursor + 24);
    const nameLen = buf.readUInt16LE(cursor + 28);
    const extraLen = buf.readUInt16LE(cursor + 30);
    const commentLen = buf.readUInt16LE(cursor + 32);
    const localOffset = buf.readUInt32LE(cursor + 42);
    const name = buf.slice(cursor + 46, cursor + 46 + nameLen).toString('utf8');

    if (buf.readUInt32LE(localOffset) !== 0x04034b50) {
      throw new Error('bad local header for ' + name);
    }
    const localNameLen = buf.readUInt16LE(localOffset + 26);
    const localExtraLen = buf.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    const data = buf.slice(dataStart, dataStart + compressed);

    if (method !== 0) throw new Error('unexpected compression method ' + method + ' for ' + name);
    if (data.length !== uncompressed) throw new Error('size mismatch for ' + name);
    if (crc32(data) !== crc) throw new Error('crc mismatch for ' + name);

    entries.push({ name, bytes: uncompressed, crc32: crc.toString(16).padStart(8, '0') });
    cursor += 46 + nameLen + extraLen + commentLen;
  }

  return entries;
}

function readZipEntry(buf, wantedName) {
  const eocdOffset = buf.length - 22;
  const count = buf.readUInt16LE(eocdOffset + 10);
  let cursor = buf.readUInt32LE(eocdOffset + 16);

  for (let i = 0; i < count; i++) {
    const compressed = buf.readUInt32LE(cursor + 20);
    const nameLen = buf.readUInt16LE(cursor + 28);
    const extraLen = buf.readUInt16LE(cursor + 30);
    const commentLen = buf.readUInt16LE(cursor + 32);
    const localOffset = buf.readUInt32LE(cursor + 42);
    const name = buf.slice(cursor + 46, cursor + 46 + nameLen).toString('utf8');

    if (name === wantedName) {
      const localNameLen = buf.readUInt16LE(localOffset + 26);
      const localExtraLen = buf.readUInt16LE(localOffset + 28);
      const start = localOffset + 30 + localNameLen + localExtraLen;
      return buf.slice(start, start + compressed);
    }
    cursor += 46 + nameLen + extraLen + commentLen;
  }

  return null;
}

function sha256(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

/* ==========================================================================
 * Self-checks -- run on EVERY build, never behind a flag.
 * ========================================================================== */

/** Validate ONE declaration against the shipped rule; returns problems. */
function declarationProblems(declaration, manifestVersion) {
  const problems = [];
  const where = 'capabilities.orderActions[' + DECLARATIONS.indexOf(declaration) + ']';
  const keys = manifestVersion >= 3 ? ORDER_ACTION_KEYS_V3 : ORDER_ACTION_KEYS_V2;

  for (const required of ORDER_ACTION_REQUIRED_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(declaration, required)) {
      problems.push(where + ' is missing the required key "' + required + '"');
    }
  }
  for (const key of Object.keys(declaration)) {
    if (key === 'key') continue; // the generator's own dispatch selector
    if (!keys.includes(key)) {
      problems.push(where + ' carries the key "' + key + '", which ' + manifestVersion + ' does not define');
    }
  }
  if (!DECLARABLE_RISKS.includes(declaration.risk)) {
    problems.push(where + '.risk "' + declaration.risk + '" is not one of ' + DECLARABLE_RISKS.join(', '));
  }
  if (typeof declaration.undoable !== 'boolean') {
    problems.push(where + '.undoable must be a boolean');
  }
  const hasConsequence =
    typeof declaration.consequence === 'string' && declaration.consequence.trim() !== '';
  if (declaration.risk === 'read') {
    if (declaration.undoable !== false) {
      problems.push(where + ' is a read row and MUST declare undoable:false');
    }
    if (hasConsequence) {
      problems.push(where + ' is a read row and MUST NOT carry a consequence');
    }
  } else if (declaration.undoable === false && !hasConsequence) {
    problems.push(where + ' is irreversible and MUST carry a non-empty consequence');
  }
  if (declaration.hostAction !== undefined) {
    if (manifestVersion < 3) {
      problems.push(where + '.hostAction is only legal at manifestVersion >= 3');
    }
    if (!DISPATCHABLE_HOST_ACTIONS.includes(declaration.hostAction)) {
      problems.push(where + '.hostAction "' + declaration.hostAction + '" is not dispatchable');
    }
  }
  const names = new Set();
  for (const argument of declaration.args) {
    const argKeys = Object.keys(argument);
    if (argKeys.length !== ORDER_ACTION_ARGUMENT_KEYS.length ||
        argKeys.some((key) => !ORDER_ACTION_ARGUMENT_KEYS.includes(key))) {
      problems.push(where + '.args carries keys outside ' + ORDER_ACTION_ARGUMENT_KEYS.join(', '));
    }
    if (typeof argument.name !== 'string' || argument.name.trim() === '') {
      problems.push(where + '.args has a row with no name');
    }
    if (names.has(argument.name)) {
      problems.push(where + '.args declares "' + argument.name + '" twice');
    }
    names.add(argument.name);
    if (!DECLARABLE_ARGUMENT_TYPES.includes(argument.type)) {
      problems.push(where + '.args "' + argument.name + '" has an unknown type');
    }
    if (typeof argument.required !== 'boolean') {
      problems.push(where + '.args "' + argument.name + '" must declare required');
    }
  }
  return problems;
}

/**
 * The CATALOG checks -- the ones that would have caught "no generator could emit
 * it". Each is a claim a row depends on, so each must be able to redden.
 */
function catalogProblems() {
  const problems = [];

  // 1) The six declarations, validated against the shipped rule at v3.
  for (const declaration of DECLARATIONS) {
    problems.push(...declarationProblems(declaration, 3));
  }
  const declarationIds = DECLARATIONS.map((declaration) => declaration.id);
  if (new Set(declarationIds).size !== declarationIds.length) {
    problems.push('the declaration ids are not unique');
  }

  // 2) F-CF-2's discriminator: TWO irreversible non-read rows with DISTINCT
  //    sentences. With one sentence the row's own mutation prints the same text.
  const irreversible = DECLARATIONS.filter(
    (declaration) => declaration.risk !== 'read' && declaration.undoable === false,
  );
  if (irreversible.length < 2) {
    problems.push('F-CF-2 needs at least TWO irreversible declarations, found ' + irreversible.length);
  }
  const sentences = irreversible.map((declaration) => declaration.consequence);
  if (new Set(sentences).size !== sentences.length) {
    problems.push('the irreversible consequences must be DISTINCT (F-CF-2 asserts two different sentences)');
  }

  // 3) Both step KINDS must exist: a routed row (mode invoke) and an app-local row
  //    (no hostAction => mode local). F-23 and F-RUN-6 drive both.
  if (!DECLARATIONS.some((declaration) => declaration.hostAction !== undefined)) {
    problems.push('no declaration is hostAction-routed, so no step can be mode:invoke');
  }
  if (!DECLARATIONS.some((declaration) => declaration.hostAction === undefined)) {
    problems.push('no declaration is app-local, so no step can be mode:local');
  }

  // 4) The consent-gated row: `notes.query` must route to db_query_execute, which
  //    dispatch.rs maps to HighRiskDatabaseQuery, and the package must DECLARE that
  //    high-risk capability — otherwise F-24's `consent_required` has no trigger.
  const query = DECLARATIONS.find((declaration) => declaration.id === 'notes.query');
  if (!query || query.hostAction !== 'db_query_execute') {
    problems.push('notes.query must route to db_query_execute (the consent-gated capability)');
  }

  // 5) D-1's two fixed ids.
  const ids = FIXTURES.map((fixture) => fixture.id);
  if (ids[0] !== 'qa3433-notes' || ids[1] !== 'qa3433-notes-v2-routed') {
    problems.push('the fixture ids must be qa3433-notes and qa3433-notes-v2-routed, in that order');
  }
  for (const id of ids) {
    if (!ID_RE.test(id)) problems.push('"' + id + '" is not a valid package id');
  }

  // 6) The v2 BEFORE-world sibling must carry row 0's hostAction, and that key
  //    must be OUTSIDE the v2 closed set (that is exactly why it is refused).
  const v2Row = rowFor(DECLARATIONS[0]);
  if (!Object.prototype.hasOwnProperty.call(v2Row, ORDER_ACTION_HOST_ACTION_KEY)) {
    problems.push('F-12.2(b) needs row 0 to carry hostAction at manifestVersion 2');
  }
  if (ORDER_ACTION_KEYS_V2.includes(ORDER_ACTION_HOST_ACTION_KEY)) {
    problems.push('hostAction must NOT be a v2 row key (the refusal would not fire)');
  }
  const v2Fixture = FIXTURES[1];
  if (v2Fixture.expects !== 'manifest_unknown_field') {
    problems.push('the v2 sibling must record manifest_unknown_field');
  }
  if (v2Fixture.expectsField !== 'capabilities.orderActions[0].hostAction') {
    problems.push('the v2 sibling must record the exact refusal path');
  }

  // 7) The manifest's capabilities object.
  const manifest = manifestFor(FIXTURES[0]);
  if (manifest.capabilities.version !== CAPABILITY_MANIFEST_VERSION) {
    problems.push('capabilities.version must be ' + CAPABILITY_MANIFEST_VERSION);
  }
  const table = manifest.capabilities.data.tables[0];
  for (const required of ['name', 'primaryKey', 'columns']) {
    if (!Object.prototype.hasOwnProperty.call(table, required)) {
      problems.push('capabilities.data.tables[0] is missing "' + required + '" (the parser requires it)');
    }
  }
  if (table.name !== 'notes') problems.push('the declared table must be named "notes"');
  if (!Array.isArray(table.primaryKey) || table.primaryKey.length === 0) {
    problems.push('the declared table needs a non-empty primaryKey');
  }
  if (!Array.isArray(table.columns) || table.columns.length === 0) {
    problems.push('the declared table needs at least one column');
  }
  if (!manifest.capabilities.highRisk.includes(HIGH_RISK_DB_QUERY)) {
    problems.push('capabilities.highRisk must declare ' + HIGH_RISK_DB_QUERY);
  }
  if (manifest.manifestVersion !== 3) {
    problems.push('D-1 must be manifestVersion 3');
  }

  return problems;
}

/** Re-open the archive and check what the rows will read. */
function archiveProblems(item) {
  const { fixture, entries, archive } = item;
  const problems = [];

  const listed = verifyZip(archive);
  const writtenNames = entries.map((entry) => entry.name);
  const readNames = listed.map((entry) => entry.name);
  if (JSON.stringify(writtenNames) !== JSON.stringify(readNames)) {
    problems.push('entry order/names drifted: ' + JSON.stringify(readNames));
  }
  if (listed.length !== entries.length) {
    problems.push('archive read back ' + listed.length + ' entries, expected ' + entries.length);
  }

  const manifestBytes = readZipEntry(archive, 'fredo-app.json');
  if (!manifestBytes) {
    problems.push('fredo-app.json is missing from the archive');
  } else {
    let parsed = null;
    try {
      parsed = JSON.parse(manifestBytes.toString('utf8'));
    } catch (error) {
      problems.push('fredo-app.json is not valid JSON: ' + error.message);
    }
    if (parsed) {
      const expected = manifestFor(fixture);
      if (JSON.stringify(parsed) !== JSON.stringify(expected)) {
        problems.push('the archived manifest is not the object this generator meant to write');
      }
      if (!Array.isArray(parsed.capabilities?.orderActions)) {
        problems.push('the archived manifest carries no capabilities.orderActions array');
      } else if (parsed.capabilities.orderActions.length !== DECLARATIONS.length) {
        problems.push(
          'the archived manifest declares ' +
            parsed.capabilities.orderActions.length +
            ' actions, expected ' +
            DECLARATIONS.length,
        );
      }
    }
  }

  const documentBytes = readZipEntry(archive, 'index.html');
  if (!documentBytes || documentBytes.length === 0) {
    problems.push('index.html is missing or empty');
  } else if (!documentBytes.toString('utf8').includes('<!doctype html>')) {
    problems.push('index.html is not an HTML document');
  }

  const moduleBytes = readZipEntry(archive, 'main.js');
  const moduleText = moduleBytes ? moduleBytes.toString('utf8') : '';
  if (moduleText === '') {
    problems.push('main.js is missing or empty');
  } else {
    // THE PARSE GATE (round 2): the emitted module is generated text, so a broken
    // brace, an unterminated string or a stray template delimiter would otherwise
    // only surface when the HOST imports it. `new Function` COMPILES the body and
    // never runs it, so this is a pure syntax check -- and it is what would have
    // caught a Markdown backtick smuggled into the app source's comments.
    const compiled = moduleText.replace(/\bexport\s+(?=(function|const|let|var|class)\b)/g, '');
    try {
      // eslint-disable-next-line no-new-func
      new Function(compiled);
    } catch (error) {
      problems.push('the emitted main.js does not PARSE: ' + error.message);
    }
    if (!/export function mount\s*\(/.test(moduleText)) {
      problems.push('main.js does not export the mount function the host calls');
    }
    // The mirror + the two step paths the rows read.
    for (const needle of ['data-qa3433-notes', 'fredo-order-step', '__FREDO_INSTALLED__', 'respond']) {
      if (!moduleText.includes(needle)) {
        problems.push('main.js does not mention "' + needle + '" (a row reads it)');
      }
    }
    // F-RUN-15's WITHHOLD mode (QA-R4-1): the lever is a reserved ARG VALUE on the
    // app-local `notes.focus` step, so the manifest's declared set is unchanged and
    // the app stays a HEALTHY document. Pinned as an ORDERED BLOCK -- the guard, the
    // recorded outcome, the paint and the `return` that skips every `respond` -- so
    // removing the return (or the paint) reddens this build instead of silently
    // turning the lever into an ordinary step.
    const withholdBlock =
      "if (state.focus === WITHHOLD_TOKEN) {\n" +
      "        state.lastOutcome = 'held';\n" +
      "        paint(root);\n" +
      "        return;";
    if (!moduleText.includes('WITHHOLD_TOKEN = ' + "'" + '__withhold-report__' + "'")) {
      problems.push('main.js does not declare the withhold token (F-RUN-15 has no lever)');
    }
    if (!moduleText.includes(withholdBlock)) {
      problems.push(
        'main.js does not carry the withhold block (guard -> outcome held -> paint -> return, in that order)',
      );
    }
    // The lever is reachable ONLY through the reserved value: the ordinary focus
    // arm must still fall through to the shared respond below.
    const withholdAt = moduleText.indexOf('if (state.focus === WITHHOLD_TOKEN)');
    const localRespondAt = moduleText.indexOf("respond({ status: state.lastOutcome });");
    if (withholdAt < 0 || localRespondAt < 0 || withholdAt > localRespondAt) {
      problems.push('the withhold guard must precede the shared app-local respond');
    }
    // The mirror must show the action and its outcome (the drive reads them).
    for (const mirrorNeedle of ["' last='", "' outcome='"]) {
      if (!moduleText.includes(mirrorNeedle)) {
        problems.push('the mirror does not carry ' + mirrorNeedle + ' (F-RUN-15 reads it)');
      }
    }
    // Every declared action must have a handler path in the app's own code.
    for (const declaration of DECLARATIONS) {
      if (!moduleText.includes(JSON.stringify(declaration.id))) {
        problems.push('main.js never names the declared action "' + declaration.id + '"');
      }
    }
  }

  return problems;
}

/* ==========================================================================
 * Build
 * ========================================================================== */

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

function buildAll() {
  const built = [];
  for (const fixture of FIXTURES) {
    const entries = packageEntries(fixture);
    const archive = buildZip(entries);
    const item = {
      fixture,
      entries,
      fileName: fixture.id + '-' + fixture.version + '.zip',
      archive,
      bytes: archive.length,
      sha256: sha256(archive),
      listed: verifyZip(archive),
    };
    const problems = [...archiveProblems(item)];

    // DETERMINISM, asserted on every build: the same inputs must produce the same
    // bytes. A clock or a random value anywhere in the bodies reddens here.
    const second = buildZip(packageEntries(fixture));
    if (sha256(second) !== item.sha256) {
      problems.push('the build is NOT deterministic: two in-process builds differ');
    }
    if (second.length !== item.bytes) {
      problems.push('the build is NOT deterministic: the second build has a different size');
    }

    if (problems.length > 0) {
      throw new Error(item.fileName + ' failed its self-check:\n  - ' + problems.join('\n  - '));
    }
    built.push(item);
  }
  return built;
}

/** The committed catalog projection. Byte pins are added by --write-expected. */
function expectedManifest(built, pinned) {
  return {
    description:
      'Committed expected-output manifest for the Spec #3433 order fixtures. Read each ' +
      'fixture id, its declaration table and (for the v2 sibling) its refusal code and ' +
      'field from HERE. The sha256 pins are written by the FIRST --write-expected run ' +
      'on a checkout (QA authors this file but cannot execute node); --verify REFUSES ' +
      '(exit 2) while any pin is null and exits 1 on a mismatch.',
    generator: '.opencode/tests/installable-apps/fixtures/build-order-fixtures.mjs',
    schemaVersion: 1,
    pinned,
    dispatchableHostActions: DISPATCHABLE_HOST_ACTIONS,
    zipPolicy: {
      method: 'stored (0)',
      dosTimestamp: '1980-01-01T00:00:00 (dosTime 0x0000, dosDate 0x0021)',
      entryOrder: 'fredo-app.json, index.html, main.js',
    },
    declarations: DECLARATIONS.map((declaration) => ({
      id: declaration.id,
      risk: declaration.risk,
      undoable: declaration.undoable,
      hostAction: declaration.hostAction ?? null,
      consequence: declaration.consequence ?? null,
      args: declaration.args,
    })),
    fixtures: built.map((item) => ({
      id: item.fixture.id,
      displayName: item.fixture.displayName,
      version: item.fixture.version,
      manifestVersion: item.fixture.manifestVersion,
      file: item.fileName,
      bytes: pinned ? item.bytes : null,
      sha256: pinned ? item.sha256 : null,
      expects: item.fixture.expects,
      expectsStage: item.fixture.expectsStage,
      ...(item.fixture.expectsField ? { expectsField: item.fixture.expectsField } : {}),
      entries: item.listed.map((entry) => ({ name: entry.name, bytes: pinned ? entry.bytes : null })),
    })),
  };
}

/* ==========================================================================
 * CLI
 * ========================================================================== */

const HELP = `build-order-fixtures.mjs -- Spec #3433 order-surface fixtures.

Usage:
  node .opencode/tests/installable-apps/fixtures/build-order-fixtures.mjs [options]

Options:
  --out <dir>       output directory (default: .opencode/tmp/3433/fixtures/order)
  --verify          exit 1 on drift; exit 2 while the byte pin is UNPINNED
                    (run --write-expected once on this checkout first)
  --write-expected  (re)write order-fixtures.expected.json beside this script
  --help            this text

Emits qa3433-notes (manifestVersion 3, six declared order actions) and
qa3433-notes-v2-routed (the F-12.2(b) BEFORE-world archive: the same declaration at
manifestVersion 2 with hostAction left in place).

QA authors this file and does NOT execute it (no node in the QA sandbox). The
TESTER runs it through .opencode/scripts/run-exitcode.ps1.`;

function parseArgs(argv) {
  const options = { out: DEFAULT_OUT, verify: false, writeExpected: false, help: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') options.help = true;
    else if (arg === '--verify') options.verify = true;
    else if (arg === '--write-expected') options.writeExpected = true;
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

function pad(value, width) {
  const text = String(value);
  return text.length >= width ? text : text + ' '.repeat(width - text.length);
}

function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    console.log(HELP);
    return;
  }

  const problems = catalogProblems();
  if (problems.length > 0) {
    for (const problem of problems) console.error('CATALOG ERROR: ' + problem);
    process.exitCode = 1;
    return;
  }

  const built = buildAll();
  const unpinned = expectedManifest(built, false);
  const pinned = expectedManifest(built, true);

  if (options.verify) {
    let committed;
    try {
      committed = JSON.parse(readFileSync(EXPECTED_PATH, 'utf8'));
    } catch (error) {
      console.error('VERIFY FAILED: cannot read ' + EXPECTED_PATH + ': ' + error.message);
      process.exitCode = 1;
      return;
    }
    const drift = [];
    const committedIds = new Set((committed.fixtures ?? []).map((item) => item.id));
    for (const item of pinned.fixtures) {
      if (!committedIds.has(item.id)) drift.push('missing from the committed manifest: ' + item.id);
    }
    for (const item of committed.fixtures ?? []) {
      if (!pinned.fixtures.some((built2) => built2.id === item.id)) {
        drift.push('the committed manifest names a fixture this generator no longer builds: ' + item.id);
      }
    }
    // The CATALOG pins are byte-independent, so they are checked even while unpinned.
    for (const item of pinned.fixtures) {
      const known = (committed.fixtures ?? []).find((candidate) => candidate.id === item.id);
      if (!known) continue;
      // Entry NAMES are always compared; the BYTE count only once the committed
      // manifest carries a real pin (an unpinned manifest has byte:null by design).
      const knownNames = (known.entries ?? []).map((entry) => entry.name);
      const builtNames = item.entries.map((entry) => entry.name);
      if (JSON.stringify(knownNames) !== JSON.stringify(builtNames)) {
        drift.push('entry drift for ' + item.id + ': ' + JSON.stringify(knownNames) + ' vs ' + JSON.stringify(builtNames));
      }
      for (const builtEntry of item.entries) {
        const knownEntry = (known.entries ?? []).find((entry) => entry.name === builtEntry.name);
        if (knownEntry && typeof knownEntry.bytes === 'number' && knownEntry.bytes !== builtEntry.bytes) {
          drift.push('entry byte drift for ' + item.id + '/' + builtEntry.name);
        }
      }
      if (JSON.stringify(known.expects) !== JSON.stringify(item.expects)) {
        drift.push('expected-code drift for ' + item.id);
      }
      if (JSON.stringify(known.expectsField ?? null) !== JSON.stringify(item.expectsField ?? null)) {
        drift.push('expected-field drift for ' + item.id);
      }
    }
    if (JSON.stringify(committed.declarations) !== JSON.stringify(pinned.declarations)) {
      drift.push('the committed declaration table drifted from this generator');
    }
    if (drift.length > 0) {
      console.error('VERIFY FAILED:');
      for (const problem of drift) console.error('  - ' + problem);
      process.exitCode = 1;
      return;
    }
    const anyUnpinned = (committed.fixtures ?? []).some((item) => item.sha256 === null || item.sha256 === undefined);
    if (anyUnpinned) {
      console.error(
        'NOT PINNED: the committed manifest carries no sha256 pin yet. Run ' +
          '--write-expected ONCE on this checkout and commit order-fixtures.expected.json ' +
          '(the QA sandbox has no node; this is the TESTER step), then re-run --verify.',
      );
      process.exitCode = 2;
      return;
    }
    for (const item of pinned.fixtures) {
      const known = (committed.fixtures ?? []).find((candidate) => candidate.id === item.id);
      if (known && known.sha256 !== item.sha256) {
        console.error(
          'VERIFY FAILED: sha256 drift for ' + item.id + ': committed ' + known.sha256 + ', built ' + item.sha256,
        );
        process.exitCode = 1;
        return;
      }
    }
    console.log('VERIFY OK: ' + pinned.fixtures.length + ' fixtures match ' + EXPECTED_PATH);
    return;
  }

  if (options.writeExpected) {
    writeFileSync(EXPECTED_PATH, JSON.stringify(pinned, null, 2) + '\n', 'utf8');
    console.log('WROTE ' + EXPECTED_PATH + ' (byte pins included)');
    console.log('');
  }

  mkdirSync(options.out, { recursive: true });
  for (const item of built) {
    writeFileSync(path.join(options.out, item.fileName), item.archive);
  }

  const lines = [
    'Spec #3433 order fixtures',
    'generated by .opencode/tests/installable-apps/fixtures/build-order-fixtures.mjs',
    '',
    'output directory: ' + options.out,
    '',
    pad('id', 28) + pad('manifestVersion', 16) + pad('expects', 24) + pad('bytes', 8) + 'sha256',
  ];
  for (const item of built) {
    lines.push(
      pad(item.fixture.id, 28) +
        pad(item.fixture.manifestVersion, 16) +
        pad(item.fixture.expects === null ? '(installs)' : item.fixture.expects, 24) +
        pad(item.bytes, 8) +
        item.sha256,
    );
  }
  lines.push('');
  lines.push('declared actions: ' + DECLARATIONS.length + ' (' + DECLARATIONS.map((d) => d.id).join(', ') + ')');
  lines.push(
    'irreversible sentences: ' + irreversibleSentences().length + ' (distinct: ' +
      (new Set(irreversibleSentences()).size === irreversibleSentences().length ? 'yes' : 'NO') + ')',
  );
  writeFileSync(path.join(options.out, 'ORDER-FIXTURES.txt'), lines.join('\n') + '\n', 'utf8');
  console.log(lines.join('\n'));

  // The --verify gate reads the COMMITTED pin, so this build must also show what it
  // would write; the unpinned projection is printed when nothing is committed yet.
  if (!options.writeExpected) {
    const anyPinned = (() => {
      try {
        const committed = JSON.parse(readFileSync(EXPECTED_PATH, 'utf8'));
        return (committed.fixtures ?? []).every((item) => typeof item.sha256 === 'string');
      } catch (error) {
        return false;
      }
    })();
    if (!anyPinned) {
      console.log('');
      console.log(
        'UNPINNED: ' + EXPECTED_PATH + ' carries no sha256 yet (' +
          unpinned.fixtures.length + ' fixtures). Run --write-expected once, then --verify.',
      );
    }
  }
}

function irreversibleSentences() {
  return DECLARATIONS
    .filter((declaration) => declaration.risk !== 'read' && declaration.undoable === false)
    .map((declaration) => declaration.consequence);
}

/** Exported for the suite that reads the catalog without executing the CLI. */
export { DECLARATIONS, DISPATCHABLE_HOST_ACTIONS, FIXTURES, manifestFor, rowFor };

const invokedDirectly =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (invokedDirectly) {
  main();
}
