#!/usr/bin/env node
/**
 * seam-run-harness.mjs -- the EXECUTABLE instrument for the installed run carrier
 * (Spec #3433, QA-R3-2). It drives the REAL seam source out of the repo in a Node
 * VM, with a stubbed `window`/`document`/`Image`, and proves the two child-side
 * decode defects (Fix Plan round 3, B-2) redden BEFORE the fix and go green after.
 *
 * WHY THIS FILE EXISTS
 *   `cargo` cannot evaluate the child source (`beacon.rs:1618-1621` says so), the
 *   fixture generator is only ever run under `--verify` (it never exercises a
 *   document), and no tester tool reaches an `installed-*` webview. So the seam's
 *   contract had no executable reader at all -- which is how two decode defects
 *   shipped. This harness is that reader.
 *
 * THE TWO DEFECTS IT DISCRIMINATES (both in
 * apps/tauri/src-tauri/src/applications/installed_apps/agent_seam.js)
 *
 *   B-2(1)  `decodeSteps` parses ONCE. The host puts the step list at a JS STRING
 *           POSITION through `js_string_literal` (beacon.rs:673-691), which
 *           JSON-serializes first; for an argument that is ALREADY JSON text that
 *           is a SECOND encoding. One parse therefore yields the array's TEXT (a
 *           string), the array test fails, and `__FREDO_RUN_ORDER__` returns at
 *           `steps.length === 0` -- silently, with no report. Measured live as
 *           `installed.beacon.ingress {reason:"timeout", payloadBytes:0}`.
 *
 *   B-2(2)  the run's `report()` passes an already-DECODED nonce into the reporter,
 *           which decodes again. A UUID is not valid JSON, so the second decode
 *           returns "" and the reporter returns at `nonce === ""` -- no beacon can
 *           ever be sent. The read leg is immune (the host hands it the raw literal).
 *
 * THE HOST'S ENCODING IS REPRODUCED, NOT INVENTED (beacon.rs:673-691 + :2144-2154)
 *   `js_string_literal(v)` = JSON-serialize `v`, then escape `\` and `'`, then wrap
 *   in single quotes. The JS VALUE the child's argument holds is therefore exactly
 *   `JSON.stringify(v)`:
 *     - nonce: v = the raw UUID            -> wireNonce = JSON.stringify(uuid)
 *     - steps: v = the steps' JSON TEXT    -> wireSteps = JSON.stringify(stepsJson)
 *   `eval_js_string_literal` (beacon.rs:2148-2154) is the same reader on the Rust
 *   side: strip the quotes, undo the two escapes, `JSON.parse`. The F-18 pin asserts
 *   that result equals `steps_json` -- a STRING, i.e. one more parse away from the
 *   array. That is the two-level shape this harness feeds the seam.
 *
 * THE RED ARMS (a harness that cannot redden is not evidence)
 *   Every green assertion has a named red companion:
 *     RED-B1a  the one-pass mutant computed BESIDE the real reading (text-independent)
 *     RED-B1b  the seam's decoder reverted to one pass IN THE VM -> 0 events
 *     RED-B2a  the reporter handed a DECODED nonce directly -> no beacon
 *     RED-B2b  the seam's report() reverted to the decoded nonce IN THE VM -> no beacon
 *   Each prints PASS only when the mutated world FAILS the assertion the green arm
 *   makes. A RED arm that cannot be constructed prints FAIL with the pattern it
 *   looked for, never a silent skip.
 *
 * NO TEMPLATE LITERALS: this file is written with string CONCATENATION only, so the
 * defect class that broke `build-order-fixtures.mjs` (a Markdown backtick inside an
 * emitted-source template) cannot occur here. A grep for the backtick character in
 * this file returns zero matches.
 *
 * EXECUTION (QA authors; QA cannot run node)
 *   developer:  node .opencode/tests/order-run/seam-run-harness.mjs
 *   tester:     powershell -File .opencode/scripts/run-exitcode.ps1 -Command "node .opencode/tests/order-run/seam-run-harness.mjs"
 *
 * EXPECTED READING
 *   pre-fix tree (b44836d): exit 1, with FAIL lines naming `run.dispatch.count`,
 *     `run.beacon.image` and the RED arms' own lines.
 *   post-fix tree:          exit 0, every arm PASS, the last line `RESULT: PASS`.
 */

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

var HERE = path.dirname(fileURLToPath(import.meta.url));
var REPO_ROOT = path.resolve(HERE, '..', '..', '..');
var SEAM_PATH = path.join(
  REPO_ROOT,
  'apps',
  'tauri',
  'src-tauri',
  'src',
  'applications',
  'installed_apps',
  'agent_seam.js',
);

var STEP_EVENT = 'fredo-order-step';
var REPORT_FUNCTION = '__FREDO_REPORT_AGENT__';
var RUN_FUNCTION = '__FREDO_RUN_ORDER__';
var BEACON_PREFIX = '/__fredo/beacon?nonce=';

/* ------------------------------------------------------------------------- */
/* A tiny assertion ledger. Nothing throws before the first PASS/FAIL line.   */
/* ------------------------------------------------------------------------- */

var failures = 0;
var checks = 0;

function pass(name, detail) {
  checks += 1;
  console.log('PASS ' + name + (detail ? ' :: ' + detail : ''));
}

function fail(name, expected, actual) {
  checks += 1;
  failures += 1;
  console.log('FAIL ' + name + ' :: expected ' + expected + ' :: actual ' + actual);
}

function checkEqual(name, actual, expected) {
  if (actual === expected) {
    pass(name, JSON.stringify(actual));
  } else {
    fail(name, JSON.stringify(expected), JSON.stringify(actual));
  }
}

function checkTrue(name, actual, detail) {
  if (actual === true) {
    pass(name, detail);
  } else {
    fail(name, 'true', String(actual));
  }
}

/* ------------------------------------------------------------------------- */
/* The host encoding (beacon.rs:673-691).                                    */
/* ------------------------------------------------------------------------- */

/** The JS value a `js_string_literal(value)` argument holds in the child. */
function wireValue(value) {
  return JSON.stringify(value);
}

/* ------------------------------------------------------------------------- */
/* The sandbox: window / document / Image / CustomEvent stubs.                */
/* ------------------------------------------------------------------------- */

function CustomEventStub(type, init) {
  this.type = type;
  this.detail = init && init.detail ? init.detail : undefined;
  this.bubbles = Boolean(init && init.bubbles);
}

function ImageStub() {}

function createHarness(appId, onEvent, options) {
  var settings = options || {};
  var events = [];
  var images = [];

  Object.defineProperty(ImageStub.prototype, 'src', {
    configurable: true,
    get: function () {
      return this._src === undefined ? '' : this._src;
    },
    set: function (value) {
      this._src = value;
      images.push(String(value));
    },
  });

  var root = {
    dispatchEvent: function (event) {
      events.push(event);
      if (typeof onEvent === 'function') onEvent(event);
      return true;
    },
    addEventListener: function () {},
    removeEventListener: function () {},
    setAttribute: function () {},
    appendChild: function () {},
    getAttribute: function () {
      return null;
    },
  };

  var config = { textContent: JSON.stringify({ appId: appId }) };

  var documentStub = {
    getElementById: function (id) {
      return id === '__fredo-config' ? config : null;
    },
    querySelector: function (selector) {
      return selector === '[data-testid="installed-app-root"]' ? root : null;
    },
    createElement: function () {
      return {
        setAttribute: function () {},
        appendChild: function () {},
        textContent: '',
      };
    },
    body: root,
    documentElement: root,
    addEventListener: function () {},
  };

  var defaultNodes = [
    { ref: 'notes-panel', component: 'region', label: 'Notes', testid: 'notes-panel' },
    { ref: 'notes-count', component: 'text', label: 'Count', testid: 'notes-count' },
  ];

  var windowStub = {
    __FREDO_SIMPLIFY_DOM__: function (node, maxNodes) {
      return {
        nodes: settings.domNodes ? settings.domNodes : defaultNodes,
      };
    },
  };

  // Spec #3572: the app-exposed global the ST-1 reporter reads
  // (`window.__FREDO_APP_MODE__`). Absent unless the arm supplies a fixture.
  if (Object.prototype.hasOwnProperty.call(settings, 'appMode')) {
    windowStub.__FREDO_APP_MODE__ = settings.appMode;
  }

  var sandbox = {
    window: windowStub,
    document: documentStub,
    Image: ImageStub,
    CustomEvent: CustomEventStub,
    TextEncoder: TextEncoder,
    btoa: btoa,
    console: { log: function () {}, warn: function () {}, error: function () {} },
    setTimeout: function () {
      return 0;
    },
    clearTimeout: function () {},
  };
  sandbox.globalThis = sandbox;
  sandbox.self = sandbox;

  return {
    sandbox: sandbox,
    window: windowStub,
    events: events,
    images: images,
  };
}

/** Evaluate ONE seam source in a fresh VM and return its handles. */
function loadSeam(source, appId, onEvent, options) {
  var harness = createHarness(appId, onEvent, options);
  var context = vm.createContext(harness.sandbox);
  vm.runInContext(source, context, { filename: 'agent_seam.js' });
  harness.context = context;
  return harness;
}

/** Decode one beacon `src` into its nonce and its JSON body. */
function decodeBeacon(src) {
  if (typeof src !== 'string' || src.indexOf(BEACON_PREFIX) !== 0) return null;
  var rest = src.slice(BEACON_PREFIX.length);
  var split = rest.indexOf('&d=');
  if (split < 0) return null;
  var nonce = decodeURIComponent(rest.slice(0, split));
  var encoded = rest.slice(split + 3);
  var base64 = decodeURIComponent(encoded);
  var text = Buffer.from(base64, 'base64').toString('utf8');
  var body = null;
  try {
    body = JSON.parse(text);
  } catch (error) {
    return { nonce: nonce, body: null, decodeError: String(error && error.message) };
  }
  return { nonce: nonce, body: body };
}

/* ------------------------------------------------------------------------- */
/* The scenario: one ordered run through the REAL seam.                      */
/* ------------------------------------------------------------------------- */

var RUN_NONCE = '8f14e45f-ceea-467f-a1b2-3c4d5e6f7a8b';

var THREE_STEPS = [
  {
    runId: 'run-3433-1',
    actionId: 'notes.create',
    mode: 'invoke',
    hostAction: 'application_data_write',
    args: { title: 'alpha', body: 'first' },
  },
  {
    runId: 'run-3433-1',
    actionId: 'notes.focus',
    mode: 'local',
    hostAction: null,
    args: { noteId: 'note-1' },
  },
  {
    runId: 'run-3433-1',
    actionId: 'notes.purge',
    mode: 'invoke',
    hostAction: 'application_data_delete',
    args: {},
  },
];

/**
 * Run one scenario against a seam SOURCE and return what the document saw.
 *
 * `statuses[i]` is the outcome the stubbed app answers step i with; a step whose
 * status is neither performed nor unchanged HALTS the run (the seam's own rule),
 * and the steps after it are never dispatched.
 */
function runScenario(source, options) {
  var settings = options || {};
  var statuses = settings.statuses || ['performed', 'performed', 'performed'];
  var seen = [];

  var harness = loadSeam(source, 'qa3433-notes', function (event) {
    if (!event || event.type !== STEP_EVENT || !event.detail) return;
    var detail = event.detail;
    seen.push(detail);
    var status = statuses[seen.length - 1] || 'performed';
    detail.respond({ status: status });
  });

  var stepsJson = JSON.stringify(settings.steps || THREE_STEPS);
  var wireNonce = wireValue(RUN_NONCE);
  var wireSteps = wireValue(stepsJson);

  var threw = null;
  try {
    harness.window[RUN_FUNCTION](wireNonce, wireSteps, 24);
  } catch (error) {
    threw = String((error && error.message) || error);
  }

  var beacons = harness.images.map(decodeBeacon).filter(function (value) {
    return value !== null;
  });

  return {
    events: harness.events,
    dispatched: seen,
    images: harness.images,
    beacons: beacons,
    threw: threw,
    wireNonce: wireNonce,
    wireSteps: wireSteps,
    stepsJson: stepsJson,
  };
}

/* ------------------------------------------------------------------------- */
/* Spec #3572 -- the READ leg with the app-exposed global.                    */
/* ------------------------------------------------------------------------- */

var APP_MODE_GLOBAL = '__FREDO_APP_MODE__';
var APP_MODE_PROMPT_MAX_BYTES = 4096;
var APP_MODE_CONTEXT_MAX_BYTES = 8192;
var APP_MODE_MAX_BYTES = 16384;
var APP_MODE_APP_ID = 'qa3433-notes';
var APP_MODE_PROMPT = 'Control the notes fixture through its declared actions only.';

/** The read-leg call shape (beacon.rs report statement: RAW wire literal). */
function reportScenario(source, options) {
  var harness = loadSeam(source, APP_MODE_APP_ID, function () {}, options || {});
  var threw = null;
  try {
    harness.window[REPORT_FUNCTION](wireValue(RUN_NONCE), 120);
  } catch (error) {
    threw = String((error && error.message) || error);
  }
  var beacons = harness.images.map(decodeBeacon).filter(function (value) {
    return value !== null;
  });
  return {
    threw: threw,
    images: harness.images,
    beacons: beacons,
    body: beacons.length > 0 && beacons[0].body !== null ? beacons[0].body : null,
    nonce: beacons.length > 0 ? beacons[0].nonce : null,
    rawJsonBytes:
      beacons.length > 0 && beacons[0].body !== null
        ? Buffer.byteLength(JSON.stringify(beacons[0].body), 'utf8')
        : -1,
  };
}

/** A fixture global with a FRESH context provider (the provider counts reads). */
function appModeFixture(calls) {
  return {
    prompt: APP_MODE_PROMPT,
    context: function () {
      calls.n += 1;
      return {
        version: 1,
        appId: APP_MODE_APP_ID,
        entries: [{ key: 'reads', value: 'read-' + calls.n }],
      };
    },
  };
}

function hasKey(object, key) {
  return object !== null && object !== undefined && Object.prototype.hasOwnProperty.call(object, key);
}

/** Serialized context of a fixture entry list, as the reporter emits it. */
function serializedContext(entries) {
  return JSON.stringify({ version: 1, appId: APP_MODE_APP_ID, entries: entries });
}

/* ------------------------------------------------------------------------- */
/* The arms.                                                                 */
/* ------------------------------------------------------------------------- */

function armRunDispatch(source) {
  var result = runScenario(source, {});

  checkEqual('run.no-throw', result.threw, null);
  checkEqual('run.dispatch.count', result.dispatched.length, THREE_STEPS.length);

  for (var index = 0; index < THREE_STEPS.length; index += 1) {
    var expected = THREE_STEPS[index];
    var actual = result.dispatched[index];
    if (!actual) {
      fail('run.step[' + index + ']', 'a dispatched instruction', 'none');
      continue;
    }
    checkEqual('run.step[' + index + '].index', actual.index, index);
    checkEqual('run.step[' + index + '].actionId', actual.actionId, expected.actionId);
    checkEqual('run.step[' + index + '].mode', actual.mode, expected.mode);
    checkEqual('run.step[' + index + '].hostAction', actual.hostAction, expected.hostAction);
    checkEqual('run.step[' + index + '].runId', actual.runId, expected.runId);
    checkEqual(
      'run.step[' + index + '].source',
      actual.source,
      'agent',
    );
    checkEqual(
      'run.step[' + index + '].args',
      JSON.stringify(actual.args),
      JSON.stringify(expected.args),
    );
  }

  var eventTypes = result.events.map(function (event) {
    return event && event.type ? event.type : 'none';
  });
  checkEqual(
    'run.dispatch.event-type',
    JSON.stringify(eventTypes),
    JSON.stringify(THREE_STEPS.map(function () {
      return STEP_EVENT;
    })),
  );
  checkEqual(
    'run.dispatch.bubbles',
    result.events.every(function (event) {
      return event && event.bubbles === true;
    }),
    true,
  );

  return result;
}

function armBeacon(result) {
  checkEqual('run.beacon.image-count', result.beacons.length, 1);
  if (result.beacons.length === 0) {
    fail('run.beacon.decoded', 'a beacon src', JSON.stringify(result.images));
    return;
  }
  var beacon = result.beacons[0];
  checkEqual('run.beacon.nonce', beacon.nonce, RUN_NONCE);
  checkEqual('run.beacon.body-parses', beacon.body !== null, true);
  if (beacon.body === null) {
    fail('run.beacon.body', 'a JSON payload', String(beacon.decodeError));
    return;
  }
  checkEqual('run.beacon.appId', beacon.body.appId, 'qa3433-notes');
  checkEqual(
    'run.beacon.components',
    Array.isArray(beacon.body.components) ? beacon.body.components.length : -1,
    2,
  );
  checkEqual(
    'run.beacon.outcomes-count',
    Array.isArray(beacon.body.outcomes) ? beacon.body.outcomes.length : -1,
    3,
  );
  var statuses = (beacon.body.outcomes || []).map(function (outcome) {
    return outcome && outcome.status ? outcome.status : 'none';
  });
  checkEqual(
    'run.beacon.outcomes-status',
    JSON.stringify(statuses),
    JSON.stringify(['performed', 'performed', 'performed']),
  );
  var actions = (beacon.body.outcomes || []).map(function (outcome) {
    return outcome && outcome.actionId ? outcome.actionId : 'none';
  });
  checkEqual(
    'run.beacon.outcomes-actions',
    JSON.stringify(actions),
    JSON.stringify(THREE_STEPS.map(function (step) {
      return step.actionId;
    })),
  );
}

/** The halt: a non-performed step stops the run and the rest is never attempted. */
function armHalt(source) {
  var result = runScenario(source, { statuses: ['performed', 'failed', 'performed'] });
  checkEqual('halt.dispatch.count', result.dispatched.length, 2);
  if (result.beacons.length === 0) {
    fail('halt.beacon', 'a beacon src', JSON.stringify(result.images));
    return;
  }
  var beacon = result.beacons[0];
  var outcomes = (beacon.body && beacon.body.outcomes) || [];
  checkEqual('halt.outcomes-count', outcomes.length, 2);
  var statuses = outcomes.map(function (outcome) {
    return outcome && outcome.status ? outcome.status : 'none';
  });
  checkEqual(
    'halt.outcomes-status',
    JSON.stringify(statuses),
    JSON.stringify(['performed', 'failed']),
  );
}

/**
 * The negative arms: a non-array, an undecodable value and a THREE-level payload
 * each dispatch nothing and report nothing (the seam's pinned silent return).
 */
function armNegatives(source) {
  var cases = [
    ['negative.undecodable', wireValue('not json at all')],
    ['negative.non-array-object', wireValue(JSON.stringify({ steps: [] }))],
    ['negative.three-level', wireValue(wireValue(JSON.stringify(THREE_STEPS)))],
  ];

  for (var index = 0; index < cases.length; index += 1) {
    var name = cases[index][0];
    var wire = cases[index][1];
    var harness = loadSeam(source, 'qa3433-notes', function () {});
    var threw = null;
    try {
      harness.window[RUN_FUNCTION](wireValue(RUN_NONCE), wire, 24);
    } catch (error) {
      threw = String((error && error.message) || error);
    }
    checkEqual(name + '.no-throw', threw, null);
    checkEqual(name + '.dispatch', harness.events.length, 0);
    checkEqual(name + '.beacon', harness.images.length, 0);
  }
}

/** The READ leg stays byte-identical: one reporter call, NO outcomes key. */
function armReadLeg(source) {
  var harness = loadSeam(source, 'qa3433-notes', function () {});
  var threw = null;
  try {
    // The read statement hands the RAW wire literal straight to the reporter
    // (beacon.rs:659-663), so this is exactly the read path's call shape.
    harness.window[REPORT_FUNCTION](wireValue(RUN_NONCE), 120);
  } catch (error) {
    threw = String((error && error.message) || error);
  }
  checkEqual('read.no-throw', threw, null);
  checkEqual('read.beacon.image-count', harness.images.length, 1);
  if (harness.images.length !== 1) return;
  var beacon = decodeBeacon(harness.images[0]);
  checkEqual('read.beacon.nonce', beacon === null ? null : beacon.nonce, RUN_NONCE);
  checkTrue(
    'read.beacon.no-outcomes-key',
    beacon !== null &&
      beacon.body !== null &&
      !Object.prototype.hasOwnProperty.call(beacon.body, 'outcomes'),
    'the read reply carries no outcomes key (absent, never null/[])',
  );
  checkEqual('read.beacon.appId', beacon === null || beacon.body === null ? null : beacon.body.appId, 'qa3433-notes');
}

/* ------------------------------------------------------------------------- */
/* Spec #3572 -- the app-mode arms (the ST-1 reporter + host wire shape).     */
/* ------------------------------------------------------------------------- */

/** A large projected DOM: `count` leaf nodes whose labels pad to a byte budget. */
function bigDomNodes(count, labelLength) {
  var nodes = [];
  for (var index = 0; index < count; index += 1) {
    nodes.push({
      testid: 'n' + index,
      role: 'text',
      name: new Array(labelLength + 1).join('x'),
    });
  }
  return nodes;
}

/** The app-mode binding names the reporter must carry (source scan, G-419). */
function armAppModeLockstep(source) {
  var literals = [
    'APP_MODE_GLOBAL = "__FREDO_APP_MODE__"',
    'APP_MODE_VERSION = 1',
    'APP_MODE_PROMPT_MAX_BYTES = 4096',
    'APP_MODE_CONTEXT_MAX_BYTES = 8192',
    'BEACON_MAX_BYTES = 16384',
    'function readAppMode(',
  ];
  for (var index = 0; index < literals.length; index += 1) {
    checkTrue(
      'appmode.lockstep[' + index + '] ' + literals[index],
      source.indexOf(literals[index]) >= 0,
      literals[index],
    );
  }
}

/** The carrier: the global is read fresh per report and crosses as `appMode`. */
function armAppModeCarrier(source) {
  var calls = { n: 0 };
  var first = reportScenario(source, { appMode: appModeFixture(calls) });
  checkEqual('appmode.carrier.no-throw', first.threw, null);
  checkEqual('appmode.carrier.beacon-count', first.beacons.length, 1);
  checkTrue('appmode.carrier.body-parses', first.body !== null, 'a JSON payload');
  if (first.body === null) return;

  checkTrue('appmode.carrier.has-appmode-key', hasKey(first.body, 'appMode'), 'body.appMode present');
  checkEqual('appmode.carrier.appId', first.body.appId, APP_MODE_APP_ID);
  checkEqual(
    'appmode.carrier.components',
    Array.isArray(first.body.components) ? first.body.components.length : -1,
    2,
  );
  checkTrue(
    'appmode.carrier.read-leg-no-outcomes',
    !hasKey(first.body, 'outcomes'),
    'the read reply carries no outcomes key',
  );
  if (!hasKey(first.body, 'appMode')) return;

  checkEqual('appmode.carrier.prompt', first.body.appMode.prompt, APP_MODE_PROMPT);
  checkTrue('appmode.carrier.has-context', hasKey(first.body.appMode, 'context'), 'appMode.context present');
  var firstContext = null;
  try {
    firstContext = JSON.parse(first.body.appMode.context);
  } catch (error) {
    fail('appmode.carrier.context-parses', 'JSON text', String(error && error.message));
  }
  checkEqual(
    'appmode.carrier.context-shape',
    JSON.stringify(firstContext),
    JSON.stringify({ version: 1, appId: APP_MODE_APP_ID, entries: [{ key: 'reads', value: 'read-1' }] }),
  );
  checkEqual(
    'appmode.carrier.entry-keys',
    firstContext && firstContext.entries && firstContext.entries[0]
      ? JSON.stringify(Object.keys(firstContext.entries[0]))
      : 'none',
    JSON.stringify(['key', 'value']),
  );
  checkEqual('appmode.carrier.provider-calls-after-first', calls.n, 1);

  var second = reportScenario(source, { appMode: appModeFixture(calls) });
  // A fresh provider per report: the SECOND report's context differs from the
  // first (a cached read repeats read-1 and reddens here).
  checkEqual('appmode.fresh.provider-calls-after-second', calls.n, 2);
  checkTrue(
    'appmode.fresh.second-context-differs',
    second.body !== null &&
      hasKey(second.body, 'appMode') &&
      hasKey(second.body.appMode, 'context') &&
      second.body.appMode.context !== first.body.appMode.context,
    'second report context differs from the first',
  );
  var secondContext = null;
  try {
    secondContext = second.body && hasKey(second.body, 'appMode') ? JSON.parse(second.body.appMode.context) : null;
  } catch (error) {
    secondContext = null;
  }
  checkEqual(
    'appmode.fresh.second-value',
    secondContext && secondContext.entries && secondContext.entries[0] ? secondContext.entries[0].value : 'none',
    'read-2',
  );
}

/** The absent / malformed global omits the key -- never `null`, never a throw. */
function armAppModeAbsent(source) {
  var cases = [
    ['absent', {}],
    ['non-object', { appMode: 'not-an-object' }],
    ['blank-prompt', { appMode: { prompt: '   ' } }],
    ['missing-prompt', { appMode: { context: function () { return { version: 1, appId: APP_MODE_APP_ID, entries: [] }; } } }],
  ];
  for (var index = 0; index < cases.length; index += 1) {
    var name = cases[index][0];
    var result = reportScenario(source, cases[index][1]);
    checkEqual('appmode.' + name + '.no-throw', result.threw, null);
    checkEqual('appmode.' + name + '.beacon-count', result.beacons.length, 1);
    checkTrue(
      'appmode.' + name + '.no-appmode-key',
      result.body !== null && !hasKey(result.body, 'appMode'),
      'no appMode key (absent, never null)',
    );
    checkEqual(
      'appmode.' + name + '.control-appId',
      result.body === null ? null : result.body.appId,
      APP_MODE_APP_ID,
    );
  }
}

/** A malformed / throwing provider degrades to PROMPT-ONLY (no context key). */
function armAppModeMalformedProvider(source) {
  var shapes = [
    ['throwing', { prompt: APP_MODE_PROMPT, context: function () { throw new Error('boom'); } }],
    ['wrong-version', { prompt: APP_MODE_PROMPT, context: function () { return { version: 2, appId: APP_MODE_APP_ID, entries: [] }; } }],
    ['non-array-entries', { prompt: APP_MODE_PROMPT, context: function () { return { version: 1, appId: APP_MODE_APP_ID, entries: 'nope' }; } }],
    ['context-not-function', { prompt: APP_MODE_PROMPT, context: 'nope' }],
    ['context-null', { prompt: APP_MODE_PROMPT, context: function () { return null; } }],
  ];
  for (var index = 0; index < shapes.length; index += 1) {
    var name = shapes[index][0];
    var result = reportScenario(source, { appMode: shapes[index][1] });
    checkEqual('appmode.provider.' + name + '.no-throw', result.threw, null);
    checkEqual('appmode.provider.' + name + '.beacon-count', result.beacons.length, 1);
    checkTrue(
      'appmode.provider.' + name + '.prompt-kept',
      result.body !== null && hasKey(result.body, 'appMode') && result.body.appMode.prompt === APP_MODE_PROMPT,
      'appMode.prompt present',
    );
    checkTrue(
      'appmode.provider.' + name + '.no-context-key',
      result.body !== null && hasKey(result.body, 'appMode') && !hasKey(result.body.appMode, 'context'),
      'no context key',
    );
  }
}

/** Hidden / secret entries are dropped before serialization and before the cap. */
function armAppModeFilter(source) {
  var hidden = {
    prompt: APP_MODE_PROMPT,
    context: function () {
      return {
        version: 1,
        appId: APP_MODE_APP_ID,
        entries: [
          { key: 'visible', value: 'shown' },
          { key: 'hidden-key', value: 'hidden-value', hidden: true },
          { key: 'secret-key', value: 'secret-value', secret: true },
          { key: 'both-key', value: 'both-value', hidden: true, secret: true },
          { key: 'oversize-hidden', value: new Array(20001).join('h'), hidden: true },
        ],
      };
    },
  };
  var result = reportScenario(source, { appMode: hidden });
  checkEqual('appmode.filter.no-throw', result.threw, null);
  checkTrue(
    'appmode.filter.has-appmode',
    result.body !== null && hasKey(result.body, 'appMode') && hasKey(result.body.appMode, 'context'),
    'appMode.context present (the filtered context is under the 8192 cap)',
  );
  if (result.body === null || !hasKey(result.body, 'appMode') || !hasKey(result.body.appMode, 'context')) return;
  var context = JSON.parse(result.body.appMode.context);
  var serialized = result.body.appMode.context;
  checkEqual(
    'appmode.filter.kept-entries',
    JSON.stringify(context.entries),
    JSON.stringify([{ key: 'visible', value: 'shown' }]),
  );
  for (var index = 0; index < ['hidden-key', 'hidden-value', 'secret-key', 'secret-value', 'both-key', 'both-value'].length; index += 1) {
    var token = ['hidden-key', 'hidden-value', 'secret-key', 'secret-value', 'both-key', 'both-value'][index];
    checkTrue('appmode.filter.absent:' + token, serialized.indexOf(token) < 0, 'absent from appMode.context');
  }
  checkTrue(
    'appmode.filter.oversize-hidden-not-omitted',
    serialized.length <= APP_MODE_CONTEXT_MAX_BYTES,
    'the 20000-byte hidden entry was dropped BEFORE the cap (context present)',
  );
}

/** Prompt cap 4096 and context cap 8192 (prompt-only, never truncated). */
function armAppModeCaps(source) {
  // Prompt at exactly 4096 UTF-8 bytes including a multi-byte character.
  var prompt4096 = new Array(4094 + 1).join('a') + '\u00e9';
  checkEqual('appmode.caps.prompt4096-bytes', Buffer.byteLength(prompt4096, 'utf8'), 4096);
  var accepted = reportScenario(source, {
    appMode: { prompt: prompt4096, context: function () { return { version: 1, appId: APP_MODE_APP_ID, entries: [] }; } },
  });
  checkTrue(
    'appmode.caps.prompt4096-accepted',
    accepted.body !== null && hasKey(accepted.body, 'appMode') && accepted.body.appMode.prompt === prompt4096,
    'a 4096-byte multi-byte prompt is carried verbatim',
  );

  // Prompt at 4097 UTF-8 bytes -> no appMode key.
  var prompt4097 = new Array(4095 + 1).join('a') + '\u00e9';
  checkEqual('appmode.caps.prompt4097-bytes', Buffer.byteLength(prompt4097, 'utf8'), 4097);
  var refused = reportScenario(source, {
    appMode: { prompt: prompt4097, context: function () { return { version: 1, appId: APP_MODE_APP_ID, entries: [] }; } },
  });
  checkTrue(
    'appmode.caps.prompt4097-omitted',
    refused.body !== null && !hasKey(refused.body, 'appMode'),
    'no appMode key at 4097 bytes',
  );

  // Context at exactly 8192 serialized UTF-8 bytes -> carried verbatim.
  var base8192 = serializedContext([{ key: 'k', value: '' }]).length;
  var fill8192 = APP_MODE_CONTEXT_MAX_BYTES - base8192;
  var entries8192 = [{ key: 'k', value: new Array(fill8192 + 1).join('x') }];
  checkEqual('appmode.caps.context8192-bytes', serializedContext(entries8192).length, 8192);
  var atCap = reportScenario(source, {
    appMode: { prompt: APP_MODE_PROMPT, context: function () { return { version: 1, appId: APP_MODE_APP_ID, entries: entries8192 }; } },
  });
  checkTrue(
    'appmode.caps.context8192-carried',
    atCap.body !== null && hasKey(atCap.body, 'appMode') && hasKey(atCap.body.appMode, 'context'),
    'an 8192-byte serialized context is carried',
  );

  // One byte over -> prompt-only (context key ABSENT, never truncated).
  var entries8193 = [{ key: 'k', value: new Array(fill8192 + 2).join('x') }];
  checkEqual('appmode.caps.context8193-bytes', serializedContext(entries8193).length, 8193);
  var overCap = reportScenario(source, {
    appMode: { prompt: APP_MODE_PROMPT, context: function () { return { version: 1, appId: APP_MODE_APP_ID, entries: entries8193 }; } },
  });
  checkTrue(
    'appmode.caps.context8193-omitted',
    overCap.body !== null &&
      hasKey(overCap.body, 'appMode') &&
      overCap.body.appMode.prompt === APP_MODE_PROMPT &&
      !hasKey(overCap.body.appMode, 'context'),
    'appMode present with prompt only, NO context key at 8193 bytes',
  );
}

/** The 16384 beacon guard: drop context first, then appMode; the beacon lands. */
function armAppModeSizeGuard(source) {
  // (a) prompt + context + components > 16384, but prompt + components <= 16384:
  //     the guard drops CONTEXT and keeps the prompt.
  var prompt3000 = new Array(3001).join('p');
  var base7000 = serializedContext([{ key: 'k', value: '' }]).length;
  var fill7000 = 7000 - base7000;
  var entries7000 = [{ key: 'k', value: new Array(fill7000 + 1).join('x') }];
  checkEqual('appmode.guard.context7000-bytes', serializedContext(entries7000).length, 7000);
  var nodesA = bigDomNodes(40, 130);
  var armA = reportScenario(source, {
    appMode: { prompt: prompt3000, context: function () { return { version: 1, appId: APP_MODE_APP_ID, entries: entries7000 }; } },
    domNodes: nodesA,
  });
  checkEqual('appmode.guardA.no-throw', armA.threw, null);
  checkEqual('appmode.guardA.beacon-count', armA.beacons.length, 1);
  checkTrue('appmode.guardA.under-cap', armA.rawJsonBytes > 0 && armA.rawJsonBytes <= APP_MODE_MAX_BYTES, 'payload <= 16384');
  checkEqual('appmode.guardA.components', armA.body && Array.isArray(armA.body.components) ? armA.body.components.length : -1, 40);
  checkTrue(
    'appmode.guardA.prompt-kept',
    armA.body !== null && hasKey(armA.body, 'appMode') && armA.body.appMode.prompt === prompt3000,
    'prompt kept after the context drop',
  );
  checkTrue(
    'appmode.guardA.context-dropped',
    armA.body !== null && hasKey(armA.body, 'appMode') && !hasKey(armA.body.appMode, 'context'),
    'context dropped first',
  );
  checkTrue(
    'appmode.guardA.would-have-exceeded',
    armA.rawJsonBytes + serializedContext(entries7000).length + 40 > APP_MODE_MAX_BYTES,
    'the with-context payload exceeds 16384 (so the guard, not the cap, dropped it)',
  );

  // (b) prompt + components > 16384: the guard drops the WHOLE appMode key.
  var nodesB = bigDomNodes(80, 130);
  var armB = reportScenario(source, {
    appMode: { prompt: prompt3000, context: function () { return { version: 1, appId: APP_MODE_APP_ID, entries: entries7000 }; } },
    domNodes: nodesB,
  });
  checkEqual('appmode.guardB.no-throw', armB.threw, null);
  checkEqual('appmode.guardB.beacon-count', armB.beacons.length, 1);
  checkTrue('appmode.guardB.under-cap', armB.rawJsonBytes > 0 && armB.rawJsonBytes <= APP_MODE_MAX_BYTES, 'payload <= 16384');
  checkEqual('appmode.guardB.components', armB.body && Array.isArray(armB.body.components) ? armB.body.components.length : -1, 80);
  checkTrue(
    'appmode.guardB.appmode-dropped',
    armB.body !== null && !hasKey(armB.body, 'appMode'),
    'the whole appMode key is dropped (snapshot leg still lands)',
  );
  checkEqual('appmode.guardB.appId', armB.body === null ? null : armB.body.appId, APP_MODE_APP_ID);
}

/* ------------------------------------------------------------------------- */
/* RED arms -- each proves the green reading is discriminating.              */
/* ------------------------------------------------------------------------- */

/** Replace the seam's `decodeSteps` with a ONE-pass decoder (the B-2(1) world). */
function mutateDecodeStepsToOnePass(source) {
  var onePass =
    'function decodeSteps(stepsJson) {\n' +
    '    if (typeof stepsJson === "string") {\n' +
    '      try {\n' +
    '        stepsJson = JSON.parse(stepsJson);\n' +
    '      } catch (error) {\n' +
    '        return [];\n' +
    '      }\n' +
    '    }\n' +
    '    return Object.prototype.toString.call(stepsJson) === "[object Array]" ? stepsJson : [];\n' +
    '  }';

  var start = source.indexOf('function decodeSteps(');
  if (start >= 0) {
    var bodyStart = source.indexOf('{', start);
    var depth = 0;
    for (var index = bodyStart; index < source.length; index += 1) {
      var character = source.charAt(index);
      if (character === '{') depth += 1;
      else if (character === '}') {
        depth -= 1;
        if (depth === 0) {
          return source.slice(0, start) + onePass + source.slice(index + 1);
        }
      }
    }
  }

  // Fallback: the Fix Plan's own loop shape, bound reduced to ONE pass.
  if (source.indexOf('pass < 2') >= 0) {
    return source.replace('pass < 2', 'pass < 1');
  }
  return null;
}

/** Make the run's `report()` hand the reporter the DECODED nonce (B-2(2)). */
function mutateRunReportToDecodedNonce(source) {
  var match = source.match(/reporter\(\s*([A-Za-z_$][\w$]*)\s*,/);
  if (!match) return null;
  if (match[1] === 'nonce') return null;
  return source.replace(match[0], 'reporter(nonce,');
}

function armRedDecode(source) {
  // RED-B1a: the discrimination is a property of the INPUT, computed here.
  var stepsJson = JSON.stringify(THREE_STEPS);
  var wireSteps = wireValue(stepsJson);
  var onePass = JSON.parse(wireSteps);
  checkTrue(
    'RED-B1a one-pass reading is NOT an array',
    Object.prototype.toString.call(onePass) !== '[object Array]',
    'typeof ' + typeof onePass + ' (so a one-pass decoder yields [])',
  );

  // RED-B1b: the seam reverted to one pass must dispatch NOTHING.
  var mutated = mutateDecodeStepsToOnePass(source);
  if (mutated === null) {
    fail(
      'RED-B1b decodeSteps could be reverted',
      'a `decodeSteps` function (or a `pass < 2` bound) to revert',
      'neither found in the seam',
    );
    return;
  }
  var result = runScenario(mutated, {});
  checkEqual('RED-B1b one-pass seam dispatches nothing', result.dispatched.length, 0);
  checkEqual('RED-B1b one-pass seam sends no beacon', result.images.length, 0);
}

function armRedNonce(source) {
  // RED-B2a: the reporter handed a DECODED nonce sends nothing -- text-independent.
  var harness = loadSeam(source, 'qa3433-notes', function () {});
  var threw = null;
  try {
    harness.window[REPORT_FUNCTION](RUN_NONCE, 120);
  } catch (error) {
    threw = String((error && error.message) || error);
  }
  checkEqual('RED-B2a decoded nonce: no throw', threw, null);
  checkEqual('RED-B2a decoded nonce sends no beacon', harness.images.length, 0);

  // RED-B2b: the seam's report() reverted must send NO beacon either.
  var mutated = mutateRunReportToDecodedNonce(source);
  if (mutated === null) {
    fail(
      'RED-B2b report() could be reverted',
      'a `reporter(<raw>)` call whose argument is not already `nonce`',
      'the seam already passes the decoded nonce (the defect is present)',
    );
    return;
  }
  var result = runScenario(mutated, {});
  checkEqual('RED-B2b decoded-nonce seam sends no beacon', result.images.length, 0);
}

/* ------------------------------------------------------------------------- */
/* Main                                                                      */
/* ------------------------------------------------------------------------- */

function main() {
  console.log('SEAM RUN HARNESS (Spec #3433 QA-R3-2)');
  console.log('seam: ' + SEAM_PATH);

  var source;
  try {
    source = readFileSync(SEAM_PATH, 'utf8');
  } catch (error) {
    fail('seam.read', 'the committed seam source', String(error && error.message));
    console.log('RESULT: FAIL (' + failures + ' of ' + checks + ')');
    process.exitCode = 1;
    return;
  }
  pass('seam.read', source.length + ' bytes');

  // The seam must define BOTH entry points, or nothing below means anything.
  checkTrue(
    'seam.defines-report-entry',
    source.indexOf(REPORT_FUNCTION) >= 0,
    REPORT_FUNCTION,
  );
  checkTrue(
    'seam.defines-run-entry',
    source.indexOf(RUN_FUNCTION) >= 0,
    RUN_FUNCTION,
  );

  var run = armRunDispatch(source);
  armBeacon(run);
  armHalt(source);
  armNegatives(source);
  armReadLeg(source);

  armAppModeLockstep(source);
  armAppModeCarrier(source);
  armAppModeAbsent(source);
  armAppModeMalformedProvider(source);
  armAppModeFilter(source);
  armAppModeCaps(source);
  armAppModeSizeGuard(source);

  armRedDecode(source);
  armRedNonce(source);

  if (failures > 0) {
    console.log('RESULT: FAIL (' + failures + ' of ' + checks + ')');
    process.exitCode = 1;
    return;
  }
  console.log('RESULT: PASS (' + checks + ' checks)');
  process.exitCode = 0;
}

main();
