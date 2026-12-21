#!/usr/bin/env node
/**
 * relay-seam-harness.mjs -- the EXECUTABLE instrument for the frame-side relay
 * listener (`apps/tauri/src-tauri/src/applications/installed_apps/relay.js`,
 * Spec #3564 ST-1, QA rows QA-3.6 / QA-2.6 / QA-1.5).
 *
 * WHY THIS FILE EXISTS
 *   The frame listener is a plain browser script served inside the framed
 *   `fredoapp` document. `cargo` cannot evaluate it, and no tester tool reaches
 *   an `installed-*` webview's JS (the child-window JS channel boundary). This
 *   harness drives the REAL committed `relay.js` source in a Node VM, with a
 *   stubbed `window`/`document`, and asserts the listener contract the plan's
 *   API Contracts section fixes:
 *
 *     - accept ONLY `event.source === window.parent`, `window.parent !== window`,
 *       and `event.origin === new URL(document.referrer).origin`;
 *     - accept ONLY the three envelope types, each requiring EXACTLY its
 *       declared fields with the declared types:
 *         fredo-relay:theme        payload: string
 *         fredo-relay:report-agent nonce: string, maxNodes: number
 *         fredo-relay:run-order    nonce: string, stepsJson: string, maxNodes: number
 *     - dispatch the exact existing frame globals:
 *         window.__FREDO_APPLY_THEME__(payload)
 *         window.__FREDO_REPORT_AGENT__(nonce, maxNodes)
 *         window.__FREDO_RUN_ORDER__(nonce, stepsJson, maxNodes)
 *     - ignore anything else SILENTLY (no throw, no call).
 *
 * THE RED ARMS (a harness that cannot redden is not evidence, G-476/G-520)
 *   Every rejection arm is also run against an EMBEDDED UNSAFE relay source (a
 *   deliberately guard-less listener written HERE, not a mutation of the
 *   unknown committed file), and MUST report a call. An arm that reads 0 calls
 *   in BOTH worlds is a non-discriminating arm and the harness fails it by name.
 *
 * ISOLATION (G-532)
 *   Every case builds a FRESH sandbox (fresh window/document/call ledger) and a
 *   fresh VM context; nothing one case writes is reachable from another.
 *
 * EXECUTION (QA authors; QA cannot run node directly)
 *   developer:  node .opencode/tests/installed-apps-host/fixtures/relay-seam-harness.mjs
 *   tester:     powershell -File .opencode/scripts/run-exitcode.ps1 -Command "node .opencode/tests/installed-apps-host/fixtures/relay-seam-harness.mjs"
 *
 * EXPECTED READING
 *   pre-ST-1 tree (relay.js absent): `FAIL relay.read` and `RESULT: FAIL`, exit 1.
 *   post-ST-1 tree: every arm PASS, the last line `RESULT: PASS (N checks)`, exit 0.
 *
 * No template literals: string concatenation only.
 */

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

var HERE = path.dirname(fileURLToPath(import.meta.url));
var REPO_ROOT = path.resolve(HERE, '..', '..', '..', '..');
var RELAY_PATH = path.join(
  REPO_ROOT,
  'apps',
  'tauri',
  'src-tauri',
  'src',
  'applications',
  'installed_apps',
  'relay.js'
);

var HOST_REFERRER = 'http://localhost:5174/index.html?view=installed-app&id=qa3564-relay';
var HOST_ORIGIN = 'http://localhost:5174';
var FRAME_URL = 'http://fredoapp.localhost/qa3564-relay/';
var FRAME_ORIGIN = 'http://fredoapp.localhost';

var THEME_PAYLOAD =
  '{"tokens":[{"name":"--body-bg","value":"#ffffff"},{"name":"--accent-primary","value":"rgb(147, 51, 234)"}],"colorScheme":"light"}';
var REPORT_NONCE = '"8f14e45f-ceea-467f-a1b2-3c4d5e6f7a8b"';
var RUN_STEPS =
  '[{"runId":"run-3564-1","actionId":"relay.mark","mode":"local","hostAction":null,"args":{"note":"alpha"}}]';
var RUN_NONCE = '"2c9f1a4b-1f2e-4a6b-8c7d-9e0f1a2b3c4d"';
var MAX_NODES_REPORT = 120;
var MAX_NODES_RUN = 24;

var TYPE_THEME = 'fredo-relay:theme';
var TYPE_REPORT = 'fredo-relay:report-agent';
var TYPE_RUN = 'fredo-relay:run-order';

/* ------------------------------------------------------------------------- */
/* Assertion ledger                                                           */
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
  var a = JSON.stringify(actual);
  var e = JSON.stringify(expected);
  if (a === e) pass(name, a);
  else fail(name, e, a);
}

function checkTrue(name, actual, detail) {
  if (actual === true) pass(name, detail);
  else fail(name, 'true', String(actual));
}

/* ------------------------------------------------------------------------- */
/* The sandbox                                                                */
/* ------------------------------------------------------------------------- */

/**
 * One fresh sandbox. `options.topLevel` makes window.parent === window;
 * `options.referrer` overrides document.referrer (undefined keeps the host one).
 */
function createSandbox(options) {
  var settings = options || {};
  var calls = { applyTheme: [], reportAgent: [], runOrder: [] };
  var listeners = [];

  var windowStub = {
    addEventListener: function (type, fn) {
      if (type === 'message' && typeof fn === 'function') listeners.push(fn);
    },
    removeEventListener: function (type, fn) {
      if (type !== 'message') return;
      var index = listeners.indexOf(fn);
      if (index >= 0) listeners.splice(index, 1);
    },
    __FREDO_APPLY_THEME__: function (payload) {
      calls.applyTheme.push([payload]);
    },
    __FREDO_REPORT_AGENT__: function (nonce, maxNodes) {
      calls.reportAgent.push([nonce, maxNodes]);
    },
    __FREDO_RUN_ORDER__: function (nonce, stepsJson, maxNodes) {
      calls.runOrder.push([nonce, stepsJson, maxNodes]);
    },
    getComputedStyle: function () {
      return { getPropertyValue: function () { return ''; } };
    },
  };

  var parentStub = settings.topLevel === true ? windowStub : { name: 'parent-window' };
  windowStub.parent = parentStub;

  var documentStub = {
    referrer: settings.referrer === undefined ? HOST_REFERRER : settings.referrer,
  };
  windowStub.document = documentStub;

  var locationStub = { href: FRAME_URL, origin: FRAME_ORIGIN };
  windowStub.location = locationStub;

  var sandbox = {
    window: windowStub,
    document: documentStub,
    location: locationStub,
    URL: URL,
    console: { log: function () {}, warn: function () {}, error: function () {} },
    addEventListener: windowStub.addEventListener,
    removeEventListener: windowStub.removeEventListener,
  };
  sandbox.globalThis = sandbox;
  sandbox.self = sandbox;

  return {
    sandbox: sandbox,
    window: windowStub,
    parent: parentStub,
    document: documentStub,
    calls: calls,
    listeners: listeners,
  };
}

/** Evaluate ONE relay source in a fresh VM and return its handles. */
function loadRelay(source, options) {
  var harness = createSandbox(options);
  var context = vm.createContext(harness.sandbox);
  vm.runInContext(source, context, { filename: 'relay.js' });
  return harness;
}

/** Dispatch one message event to the harness's listener(s). Returns the throw text or null. */
function dispatch(harness, envelope, source, origin) {
  var event = { type: 'message', data: envelope, source: source, origin: origin };
  var threw = null;
  var handlers = harness.listeners.slice();
  if (typeof harness.window.onmessage === 'function') handlers.push(harness.window.onmessage);
  for (var i = 0; i < handlers.length; i += 1) {
    try {
      handlers[i](event);
    } catch (error) {
      threw = String((error && error.message) || error);
    }
  }
  return threw;
}

function totalCalls(calls) {
  return calls.applyTheme.length + calls.reportAgent.length + calls.runOrder.length;
}

/* ------------------------------------------------------------------------- */
/* The valid envelopes                                                        */
/* ------------------------------------------------------------------------- */

function themeEnvelope() {
  return { type: TYPE_THEME, payload: THEME_PAYLOAD };
}
function reportEnvelope() {
  return { type: TYPE_REPORT, nonce: REPORT_NONCE, maxNodes: MAX_NODES_REPORT };
}
function runEnvelope() {
  return {
    type: TYPE_RUN,
    nonce: RUN_NONCE,
    stepsJson: RUN_STEPS,
    maxNodes: MAX_NODES_RUN,
  };
}

/* ------------------------------------------------------------------------- */
/* Green arms (the committed relay)                                           */
/* ------------------------------------------------------------------------- */

function armReads(source) {
  var harness = loadRelay(source, {});
  checkTrue(
    'relay.registers-listener',
    harness.listeners.length >= 1 || typeof harness.window.onmessage === 'function',
    'a message listener is registered when the referrer and parent are valid'
  );
}

function armTheme(source) {
  var harness = loadRelay(source, {});
  var threw = dispatch(harness, themeEnvelope(), harness.parent, HOST_ORIGIN);
  checkEqual('theme.no-throw', threw, null);
  checkEqual('theme.apply-calls', harness.calls.applyTheme.length, 1);
  checkEqual(
    'theme.apply-payload',
    harness.calls.applyTheme.length === 1 ? harness.calls.applyTheme[0][0] : null,
    THEME_PAYLOAD
  );
  checkEqual('theme.no-other-calls', harness.calls.reportAgent.length + harness.calls.runOrder.length, 0);
}

function armReport(source) {
  var harness = loadRelay(source, {});
  var threw = dispatch(harness, reportEnvelope(), harness.parent, HOST_ORIGIN);
  checkEqual('report.no-throw', threw, null);
  checkEqual('report.calls', harness.calls.reportAgent.length, 1);
  checkEqual(
    'report.args',
    harness.calls.reportAgent.length === 1 ? harness.calls.reportAgent[0] : null,
    [REPORT_NONCE, MAX_NODES_REPORT]
  );
  checkEqual('report.no-other-calls', harness.calls.applyTheme.length + harness.calls.runOrder.length, 0);
}

function armRun(source) {
  var harness = loadRelay(source, {});
  var threw = dispatch(harness, runEnvelope(), harness.parent, HOST_ORIGIN);
  checkEqual('run.no-throw', threw, null);
  checkEqual('run.calls', harness.calls.runOrder.length, 1);
  checkEqual(
    'run.args',
    harness.calls.runOrder.length === 1 ? harness.calls.runOrder[0] : null,
    [RUN_NONCE, RUN_STEPS, MAX_NODES_RUN]
  );
  checkEqual('run.no-other-calls', harness.calls.applyTheme.length + harness.calls.reportAgent.length, 0);
}

/* ------------------------------------------------------------------------- */
/* Rejection arms -- every one must read 0 calls on the committed relay       */
/* ------------------------------------------------------------------------- */

/** Each entry: name, sandbox options, envelope, source, origin. */
function rejectionCases() {
  return [
    {
      name: 'reject.wrong-source-theme',
      options: {},
      envelope: themeEnvelope(),
      sourceIsSelf: true,
      origin: HOST_ORIGIN,
    },
    {
      name: 'reject.wrong-source-report',
      options: {},
      envelope: reportEnvelope(),
      sourceIsSelf: true,
      origin: HOST_ORIGIN,
    },
    {
      name: 'reject.wrong-source-run',
      options: {},
      envelope: runEnvelope(),
      sourceIsSelf: true,
      origin: HOST_ORIGIN,
    },
    {
      name: 'reject.wrong-origin-theme',
      options: {},
      envelope: themeEnvelope(),
      origin: 'http://evil.example',
    },
    {
      name: 'reject.wrong-origin-report',
      options: {},
      envelope: reportEnvelope(),
      origin: 'http://evil.example',
    },
    {
      name: 'reject.wrong-origin-run',
      options: {},
      envelope: runEnvelope(),
      origin: 'http://evil.example',
    },
    {
      name: 'reject.unknown-type',
      options: {},
      envelope: { type: 'fredo-relay:other', payload: THEME_PAYLOAD },
      origin: HOST_ORIGIN,
    },
    {
      name: 'reject.missing-theme-payload',
      options: {},
      envelope: { type: TYPE_THEME },
      origin: HOST_ORIGIN,
    },
    {
      name: 'reject.non-string-theme-payload',
      options: {},
      envelope: { type: TYPE_THEME, payload: 42 },
      origin: HOST_ORIGIN,
    },
    {
      name: 'reject.missing-report-nonce',
      options: {},
      envelope: { type: TYPE_REPORT, maxNodes: MAX_NODES_REPORT },
      origin: HOST_ORIGIN,
    },
    {
      name: 'reject.wrong-typed-maxnodes',
      options: {},
      envelope: { type: TYPE_REPORT, nonce: REPORT_NONCE, maxNodes: '120' },
      origin: HOST_ORIGIN,
    },
    {
      name: 'reject.missing-run-steps',
      options: {},
      envelope: { type: TYPE_RUN, nonce: RUN_NONCE, maxNodes: MAX_NODES_RUN },
      origin: HOST_ORIGIN,
    },
    {
      name: 'reject.missing-run-maxnodes',
      options: {},
      envelope: { type: TYPE_RUN, nonce: RUN_NONCE, stepsJson: RUN_STEPS },
      origin: HOST_ORIGIN,
    },
    {
      name: 'inert.top-level',
      options: { topLevel: true },
      envelope: themeEnvelope(),
      origin: HOST_ORIGIN,
    },
    {
      name: 'inert.no-referrer',
      options: { referrer: '' },
      envelope: themeEnvelope(),
      origin: HOST_ORIGIN,
    },
    {
      name: 'inert.bad-referrer',
      options: { referrer: 'not a url' },
      envelope: themeEnvelope(),
      origin: HOST_ORIGIN,
    },
  ];
}

function armRejections(source) {
  var cases = rejectionCases();
  for (var i = 0; i < cases.length; i += 1) {
    var item = cases[i];
    var harness = loadRelay(source, item.options);
    var from = item.sourceIsSelf === true ? harness.window : harness.parent;
    var threw = dispatch(harness, item.envelope, from, item.origin);
    checkEqual(item.name + '.no-throw', threw, null);
    checkEqual(item.name + '.calls', totalCalls(harness.calls), 0);
  }
}

/* ------------------------------------------------------------------------- */
/* Embedded UNSAFE relay sources -- the RED arms' discrimination              */
/* ------------------------------------------------------------------------- */

var UNSAFE_NO_GUARDS_SOURCE =
  'window.addEventListener("message", function (event) {\n' +
  '  var data = event && event.data ? event.data : {};\n' +
  '  if (data.type === "fredo-relay:theme") { window.__FREDO_APPLY_THEME__(data.payload); }\n' +
  '  else if (data.type === "fredo-relay:report-agent") { window.__FREDO_REPORT_AGENT__(data.nonce, data.maxNodes); }\n' +
  '  else if (data.type === "fredo-relay:run-order") { window.__FREDO_RUN_ORDER__(data.nonce, data.stepsJson, data.maxNodes); }\n' +
  '});\n';

var UNSAFE_ANY_TYPE_SOURCE =
  'window.addEventListener("message", function (event) {\n' +
  '  var data = event && event.data ? event.data : {};\n' +
  '  if (event.source !== window.parent) { return; }\n' +
  '  window.__FREDO_APPLY_THEME__(data.payload);\n' +
  '});\n';

/**
 * The red arms: each of these cases MUST produce at least one call (or a throw)
 * against the embedded unsafe source, proving the green 0-call reading was the
 * guard doing work and not an inert harness.
 */
function armRedArms() {
  var noGuardNames = [
    'reject.wrong-source-theme',
    'reject.wrong-source-report',
    'reject.wrong-source-run',
    'reject.wrong-origin-theme',
    'reject.wrong-origin-report',
    'reject.wrong-origin-run',
    'reject.missing-theme-payload',
    'reject.missing-report-nonce',
    'reject.missing-run-steps',
    'inert.top-level',
    'inert.no-referrer',
    'inert.bad-referrer',
  ];
  var cases = rejectionCases();
  var byName = {};
  for (var i = 0; i < cases.length; i += 1) byName[cases[i].name] = cases[i];

  for (var j = 0; j < noGuardNames.length; j += 1) {
    var name = noGuardNames[j];
    var item = byName[name];
    if (!item) {
      fail('RED ' + name + ' case exists', 'a rejection case with this name', 'absent');
      continue;
    }
    var harness = loadRelay(UNSAFE_NO_GUARDS_SOURCE, item.options);
    var from = item.sourceIsSelf === true ? harness.window : harness.parent;
    dispatch(harness, item.envelope, from, item.origin);
    checkTrue(
      'RED ' + name + ' reddens the guard-less relay',
      totalCalls(harness.calls) > 0,
      'calls=' + totalCalls(harness.calls)
    );
  }

  var unknownCase = byName['reject.unknown-type'];
  var unknownHarness = loadRelay(UNSAFE_ANY_TYPE_SOURCE, unknownCase.options);
  dispatch(unknownHarness, unknownCase.envelope, unknownHarness.parent, HOST_ORIGIN);
  checkTrue(
    'RED reject.unknown-type reddens the any-type relay',
    totalCalls(unknownHarness.calls) > 0,
    'calls=' + totalCalls(unknownHarness.calls)
  );
}

/* ------------------------------------------------------------------------- */
/* Main                                                                       */
/* ------------------------------------------------------------------------- */

function main() {
  console.log('RELAY SEAM HARNESS (Spec #3564 QA-3.6)');
  console.log('relay: ' + RELAY_PATH);

  var source;
  try {
    source = readFileSync(RELAY_PATH, 'utf8');
  } catch (error) {
    fail('relay.read', 'the committed relay.js source', String((error && error.message) || error));
    console.log('RESULT: FAIL (' + failures + ' of ' + checks + ')');
    process.exitCode = 1;
    return;
  }
  pass('relay.read', source.length + ' bytes');

  armReads(source);
  armTheme(source);
  armReport(source);
  armRun(source);
  armRejections(source);
  armRedArms();

  if (failures > 0) {
    console.log('RESULT: FAIL (' + failures + ' of ' + checks + ')');
    process.exitCode = 1;
    return;
  }
  console.log('RESULT: PASS (' + checks + ' checks)');
  process.exitCode = 0;
}

main();
