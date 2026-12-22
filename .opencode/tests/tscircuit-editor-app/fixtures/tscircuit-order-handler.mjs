#!/usr/bin/env node
// .opencode/tests/tscircuit-editor-app/fixtures/tscircuit-order-handler.mjs
//
// QA-authored seam harness for Spec #3507 (Slice 1) — the tscircuit editor's
// app-bound mode declaration and its `fredo-order-step` handler.
//
// It mounts the REAL third-party-apps/tscircuit-editor/main.js in the
// `consent_required` honest state (so it never imports the editor bundle) with
// a minimal DOM / window stub, then drives the shipped installed-agent seam
// contract (agent_seam.js:419-456) directly:
//
//   - dispatches a `fredo-order-step` CustomEvent whose `detail` is the seam's
//     instruction `{ runId, index, actionId, mode, hostAction, source, args,
//     respond }` and collects the `respond({ status, detail })` calls;
//   - calls `window.__FREDO_APP_MODE__.context()` with stub bridges to assert
//     the app-mode context entries and caps.
//
// What the fixture SUPPLIES that production supplies (G-583 seam): the stub
// DOM and the stub `window.__FREDO_TSCIRCUIT_EDITOR__` bridge (`getState` /
// `runPreview`). The handler + the provider are the real shipped code.
//
// Scope (Fix Plan round 2): this harness exercises `main.js`'s app-mode
// declaration + `fredo-order-step` handler ONLY. It does NOT import or execute
// the real editor control bridge (`scripts/tscircuit-app/upstream.patch` ->
// the content-hashed editor bundle), so no bridge-shape / `getState()` field /
// `runPreview()` timeout case lives here — those are bound by the structural
// pins in F-62 (and E-32 is UNVERIFIED-by-method).
//
// Usage:
//   node .opencode/tests/tscircuit-editor-app/fixtures/tscircuit-order-handler.mjs --selftest
//   node .opencode/tests/tscircuit-editor-app/fixtures/tscircuit-order-handler.mjs
//
// Exit codes:
//   0  all subject cases PASS (or SELFTEST=pass)
//   1  a subject case FAILed
//   2  instrument failure (SELFTEST=fail) or subject absent
//
// A SELFTEST=fail is an instrument defect, reported distinctly from a subject
// FAIL (G-315). `SUBJECT=absent` means the Slice 1 handler / app-mode
// declaration is not in main.js yet (a named blocker, never a PASS).

import { pathToFileURL } from 'node:url'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const MAIN_JS = resolve(HERE, '../../../../third-party-apps/tscircuit-editor/main.js')

// ---- minimal DOM / window stubs -------------------------------------------

function makeEvent(type, detail, bubbles) {
  return { type, detail, bubbles: bubbles === true }
}

function makeElement(tag) {
  const listeners = new Map()
  const el = {
    tagName: String(tag || 'div').toUpperCase(),
    style: {},
    attributes: new Map(),
    children: [],
    textContent: '',
    parentNode: null,
    setAttribute(name, value) {
      this.attributes.set(name, String(value))
    },
    getAttribute(name) {
      return this.attributes.has(name) ? this.attributes.get(name) : null
    },
    removeAttribute(name) {
      this.attributes.delete(name)
    },
    append(...nodes) {
      for (const node of nodes) {
        if (node && typeof node === 'object') node.parentNode = this
        this.children.push(node)
      }
    },
    appendChild(node) {
      this.append(node)
      return node
    },
    remove() {},
    querySelector() {
      return null
    },
    querySelectorAll() {
      return []
    },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set())
      listeners.get(type).add(fn)
    },
    removeEventListener(type, fn) {
      const set = listeners.get(type)
      if (set) set.delete(fn)
    },
    dispatchEvent(event) {
      const set = listeners.get(event.type)
      if (set) {
        for (const fn of Array.from(set)) fn(event)
      }
      return true
    },
  }
  return el
}

function makeDocument() {
  const doc = makeElement('document')
  doc.documentElement = makeElement('html')
  doc.body = makeElement('body')
  doc.createElement = (tag) => makeElement(tag)
  doc.createElementNS = (_ns, tag) => makeElement(tag)
  return doc
}

function makeWindow(doc) {
  const win = makeElement('window')
  win.document = doc
  win.location = {
    origin: 'http://fredoapp.localhost',
    pathname: '/',
    search: '',
    hash: '',
  }
  win.history = { replaceState() {} }
  win.localStorage = {
    getItem() {
      return null
    },
    setItem() {},
    removeItem() {},
  }
  win.fetch = async () => ({ ok: false, status: 404, json: async () => ({}) })
  win.Headers = class Headers {
    constructor() {}
    set() {}
    get() {
      return null
    }
    forEach() {}
  }
  win.URL = URL
  win.__FREDO_INSTALLED__ = {
    appId: 'tscircuit-editor',
    backend: { state: 'consent_required' },
  }
  return win
}

function installStubs() {
  const doc = makeDocument()
  const win = makeWindow(doc)
  globalThis.window = win
  globalThis.document = doc
  globalThis.location = win.location
  globalThis.CustomEvent = class CustomEvent {
    constructor(type, init) {
      this.type = type
      this.detail = init ? init.detail : undefined
      this.bubbles = !!(init && init.bubbles)
    }
  }
  return { doc, win }
}

// ---- driving helpers ------------------------------------------------------

const settle = () => new Promise((r) => setTimeout(r, 10))

function dispatchOrderStep(env, detail) {
  const calls = []
  const instruction = {
    runId: 'qa-3507',
    index: 0,
    actionId: detail.actionId,
    mode: 'local',
    hostAction: null,
    source: 'agent',
    args: detail.args && typeof detail.args === 'object' ? detail.args : {},
    respond(raw) {
      calls.push(raw)
    },
  }
  const event = makeEvent('fredo-order-step', instruction, false)
  // Dispatch to each candidate target WITHOUT bubbling: whichever one the
  // handler registered on receives it exactly once.
  env.doc.dispatchEvent(event)
  if (env.root) env.root.dispatchEvent(event)
  env.win.dispatchEvent(event)
  return calls
}

function case_(name, ok, detail) {
  return { name, ok: !!ok, detail: detail || '' }
}

function finish(results, state) {
  let failed = 0
  for (const r of results) {
    console.log(`CASE ${r.name} ${r.ok ? 'PASS' : 'FAIL'}${r.detail ? ' ' + r.detail : ''}`)
    if (!r.ok) failed += 1
  }
  if (state === 'absent') {
    console.log('SUBJECT=absent (the Slice 1 handler/app-mode declaration is not in main.js yet)')
    return 2
  }
  console.log(`CASES=${results.length} FAILED=${failed} EXITCODE=${failed === 0 ? 0 : 1}`)
  return failed === 0 ? 0 : 1
}

function respondIs(calls, expected) {
  if (!Array.isArray(calls) || calls.length !== 1) return false
  const got = calls[0]
  if (!got || got.status !== expected.status) return false
  if (expected.detail === undefined) {
    return got.detail === undefined || got.detail === ''
  }
  return got.detail === expected.detail
}

function callsText(calls) {
  try {
    return JSON.stringify(calls)
  } catch {
    return String(calls)
  }
}

// ---- instrument self-check (no subject needed) ----------------------------

function selftest() {
  const env = installStubs()
  // positive leg: a listener on document receives a dispatched event and its
  // respond callback runs.
  let received = 0
  const calls = []
  env.doc.addEventListener('fredo-order-step', (ev) => {
    received += 1
    ev.detail.respond({ status: 'selftest' })
  })
  env.doc.dispatchEvent(makeEvent('fredo-order-step', { respond: (r) => calls.push(r) }, false))
  const positive = received === 1 && calls.length === 1 && calls[0].status === 'selftest'
  // negative (corrupted-input) leg: a dispatch to a different target must NOT
  // reach the document listener.
  let leaked = 0
  const other = makeElement('div')
  other.dispatchEvent(makeEvent('fredo-order-step', { respond: () => (leaked += 1) }, false))
  const negative = leaked === 0
  const ok = positive && negative
  console.log(`SELFTEST=${ok ? 'pass' : 'fail'} positive=${positive} negative=${negative}`)
  return ok ? 0 : 2
}

// ---- subject cases --------------------------------------------------------

function bridgeWith(state) {
  return {
    version: 1,
    getState: () => state,
    runPreview: async () => ({ status: 'rendered', error: '' }),
  }
}

function baseState(overrides) {
  return Object.assign(
    {
      designName: 'default',
      files: [{ path: 'index.tsx', content: 'export default () => <board />' }],
      mainFilePath: 'index.tsx',
      currentFile: 'index.tsx',
      previewStatus: 'rendered',
      previewError: '',
      lastRunCode: 'export default () => <board />',
      hasCircuitJson: true,
    },
    overrides || {},
  )
}

async function runSubject() {
  const env = installStubs()
  const root = makeElement('div')
  env.root = root

  let mod
  try {
    mod = await import(pathToFileURL(MAIN_JS).href)
  } catch (error) {
    return finish(
      [case_('subject-import', false, `import failed: ${error && error.message}`)],
      'absent',
    )
  }
  if (!mod || typeof mod.mount !== 'function') {
    return finish([case_('subject-import', false, 'main.js exports no mount')], 'absent')
  }
  await mod.mount({ root, appId: 'tscircuit-editor', theme: {} })

  const results = []
  const appMode = env.win.__FREDO_APP_MODE__

  // --- app-mode declaration ------------------------------------------------
  const prompt = appMode && typeof appMode.prompt === 'string' ? appMode.prompt : ''
  const promptBytes = Buffer.byteLength(prompt, 'utf8')
  results.push(
    case_(
      'app-mode-declared',
      !!appMode &&
        typeof appMode.context === 'function' &&
        promptBytes > 0 &&
        promptBytes <= 4096 &&
        !/^RULE:/m.test(prompt) &&
        !prompt.includes('tscircuit.design.read') &&
        !prompt.includes('tscircuit.preview.run'),
      `promptBytes=${promptBytes} context=${typeof (appMode && appMode.context)}`,
    ),
  )

  if (!appMode || typeof appMode.context !== 'function') {
    return finish(results, 'absent')
  }

  // --- context null without a bridge --------------------------------------
  delete env.win.__FREDO_TSCIRCUIT_EDITOR__
  const noBridge = appMode.context()
  results.push(case_('context-null-without-bridge', noBridge === null, `context()=${JSON.stringify(noBridge)}`))

  // --- context entries with a stub bridge ---------------------------------
  env.win.__FREDO_TSCIRCUIT_EDITOR__ = bridgeWith(baseState())
  const ctx = appMode.context()
  const entries = ctx && Array.isArray(ctx.entries) ? ctx.entries : null
  const map = entries ? new Map(entries.map((e) => [e.key, e.value])) : new Map()
  const keys = entries ? entries.map((e) => e.key).sort() : []
  const expectedKeys = [
    'design.code',
    'design.fileCount',
    'design.files',
    'design.mainFile',
    'design.name',
    'preview.status',
  ]
  const entriesOk =
    !!ctx &&
    ctx.version === 1 &&
    ctx.appId === 'tscircuit-editor' &&
    entries !== null &&
    JSON.stringify(keys) === JSON.stringify(expectedKeys) &&
    map.get('design.name') === 'default' &&
    map.get('design.mainFile') === 'index.tsx' &&
    map.get('design.fileCount') === '1' &&
    map.get('design.files') === 'index.tsx' &&
    map.get('design.code') === 'export default () => <board />' &&
    map.get('preview.status') === 'rendered' &&
    !map.has('design.codeTruncated') &&
    !map.has('preview.error')
  results.push(
    case_(
      'context-entries',
      entriesOk && Buffer.byteLength(JSON.stringify(ctx), 'utf8') <= 8192,
      `keys=${JSON.stringify(keys)} bytes=${ctx ? Buffer.byteLength(JSON.stringify(ctx), 'utf8') : -1}`,
    ),
  )

  // --- caps ----------------------------------------------------------------
  const manyFiles = []
  for (let i = 0; i < 60; i += 1) manyFiles.push({ path: `components/very-long-component-name-${i}.tsx`, content: '' })
  env.win.__FREDO_TSCIRCUIT_EDITOR__ = bridgeWith(
    baseState({
      files: [{ path: 'index.tsx', content: 'x'.repeat(5000) }],
      previewStatus: 'error',
      previewError: 'e'.repeat(600),
    }),
  )
  const capped = appMode.context()
  const cappedMap = capped && Array.isArray(capped.entries) ? new Map(capped.entries.map((e) => [e.key, e.value])) : new Map()
  const codeVal = cappedMap.get('design.code') || ''
  const errVal = cappedMap.get('preview.error') || ''
  const capCodeOk = Buffer.byteLength(codeVal, 'utf8') <= 4096 && cappedMap.get('design.codeTruncated') === 'true'
  const capErrOk = cappedMap.has('preview.error') && Buffer.byteLength(errVal, 'utf8') <= 512
  env.win.__FREDO_TSCIRCUIT_EDITOR__ = bridgeWith(baseState({ files: manyFiles, mainFilePath: 'components/very-long-component-name-0.tsx' }))
  const cappedFiles = appMode.context()
  const cappedFilesMap = cappedFiles && Array.isArray(cappedFiles.entries) ? new Map(cappedFiles.entries.map((e) => [e.key, e.value])) : new Map()
  const capFilesOk = !cappedFilesMap.has('design.files')
  results.push(
    case_(
      'context-caps',
      capCodeOk && capErrOk && capFilesOk,
      `codeBytes=${Buffer.byteLength(codeVal, 'utf8')} truncated=${cappedMap.get('design.codeTruncated')} errBytes=${Buffer.byteLength(errVal, 'utf8')} filesOmitted=${capFilesOk}`,
    ),
  )

  // --- handler arms --------------------------------------------------------
  // read, design has files -> unchanged
  env.win.__FREDO_TSCIRCUIT_EDITOR__ = bridgeWith(baseState())
  let calls = dispatchOrderStep(env, { actionId: 'tscircuit.design.read' })
  await settle()
  results.push(case_('order-read-unchanged', respondIs(calls, { status: 'unchanged' }), callsText(calls)))

  // read, no design files -> failed/no-design
  env.win.__FREDO_TSCIRCUIT_EDITOR__ = bridgeWith(baseState({ files: [], mainFilePath: '' }))
  calls = dispatchOrderStep(env, { actionId: 'tscircuit.design.read' })
  await settle()
  results.push(
    case_('order-read-no-design', respondIs(calls, { status: 'failed', detail: 'no-design' }), callsText(calls)),
  )

  // read, bridge absent -> refused/editor-unavailable
  delete env.win.__FREDO_TSCIRCUIT_EDITOR__
  calls = dispatchOrderStep(env, { actionId: 'tscircuit.design.read' })
  await settle()
  results.push(
    case_(
      'order-read-editor-unavailable',
      respondIs(calls, { status: 'refused', detail: 'editor-unavailable' }),
      callsText(calls),
    ),
  )

  // read, getState throws -> failed/handler-error
  env.win.__FREDO_TSCIRCUIT_EDITOR__ = {
    version: 1,
    getState: () => {
      throw new Error('stub getState boom')
    },
    runPreview: async () => ({ status: 'rendered', error: '' }),
  }
  calls = dispatchOrderStep(env, { actionId: 'tscircuit.design.read' })
  await settle()
  results.push(
    case_('order-read-handler-error', respondIs(calls, { status: 'failed', detail: 'handler-error' }), callsText(calls)),
  )

  // preview, rendered -> performed
  env.win.__FREDO_TSCIRCUIT_EDITOR__ = bridgeWith(baseState())
  calls = dispatchOrderStep(env, { actionId: 'tscircuit.preview.run' })
  await settle()
  results.push(case_('order-preview-performed', respondIs(calls, { status: 'performed' }), callsText(calls)))

  // preview, error -> failed/preview-error
  env.win.__FREDO_TSCIRCUIT_EDITOR__ = {
    version: 1,
    getState: () => baseState({ previewStatus: 'error', previewError: 'boom' }),
    runPreview: async () => ({ status: 'error', error: 'boom' }),
  }
  calls = dispatchOrderStep(env, { actionId: 'tscircuit.preview.run' })
  await settle()
  results.push(
    case_('order-preview-error', respondIs(calls, { status: 'failed', detail: 'preview-error' }), callsText(calls)),
  )

  // preview, timeout arm (the bridge's 15 s timeout settles as status:'error',
  // error:'timeout' — main.js must map it to failed/preview-error, not performed)
  env.win.__FREDO_TSCIRCUIT_EDITOR__ = {
    version: 1,
    getState: () => baseState({ previewStatus: 'error', previewError: 'timeout' }),
    runPreview: async () => ({ status: 'error', error: 'timeout' }),
  }
  calls = dispatchOrderStep(env, { actionId: 'tscircuit.preview.run' })
  await settle()
  results.push(
    case_('order-preview-timeout', respondIs(calls, { status: 'failed', detail: 'preview-error' }), callsText(calls)),
  )

  // preview, bridge absent -> refused/editor-unavailable
  delete env.win.__FREDO_TSCIRCUIT_EDITOR__
  calls = dispatchOrderStep(env, { actionId: 'tscircuit.preview.run' })
  await settle()
  results.push(
    case_(
      'order-preview-editor-unavailable',
      respondIs(calls, { status: 'refused', detail: 'editor-unavailable' }),
      callsText(calls),
    ),
  )

  // preview, runPreview throws -> failed/handler-error
  env.win.__FREDO_TSCIRCUIT_EDITOR__ = {
    version: 1,
    getState: () => baseState(),
    runPreview: () => {
      throw new Error('stub runPreview boom')
    },
  }
  calls = dispatchOrderStep(env, { actionId: 'tscircuit.preview.run' })
  await settle()
  results.push(
    case_('order-preview-handler-error', respondIs(calls, { status: 'failed', detail: 'handler-error' }), callsText(calls)),
  )

  // undeclared id -> refused/action_not_declared (defensive arm; unreachable via the host gate)
  env.win.__FREDO_TSCIRCUIT_EDITOR__ = bridgeWith(baseState())
  calls = dispatchOrderStep(env, { actionId: 'tscircuit.design.create' })
  await settle()
  results.push(
    case_(
      'order-undeclared-id',
      respondIs(calls, { status: 'refused', detail: 'action_not_declared' }),
      callsText(calls),
    ),
  )

  return finish(results, 'ran')
}

const selftestOnly = process.argv.includes('--selftest')
if (selftestOnly) {
  process.exit(selftest())
} else {
  runSubject()
    .then((code) => process.exit(code))
    .catch((error) => {
      console.log(`SELFTEST=fail harness-threw ${error && error.message}`)
      process.exit(2)
    })
}
