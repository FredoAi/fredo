#!/usr/bin/env node
// .opencode/tests/tscircuit-editor-app/fixtures/tscircuit-order-handler.mjs
//
// QA-authored seam harness for Spec #3507 (Slice 1) — extended in place by Spec #3581 (Slice 2A)
// and Spec #3587 (Slice 2B-2): the tscircuit editor's app-bound mode declaration, its
// `fredo-order-step` handler (the two read arms + the four editing arms + the export arm), the
// seven-row manifest/README mirror and the app-mode context.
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
//     the app-mode context entries and caps;
//   - reads `fredo-app.json` and `README.md` to assert the manifest / handler /
//     README agreement (manifest-rows, manifest-handler-census, readme-matches-manifest).
//
// What the fixture SUPPLIES that production supplies (G-583 seam): the stub
// DOM, `window.__FREDO_INSTALLED__`, and the stub `window.__FREDO_TSCIRCUIT_EDITOR__`
// bridge (`version: 3`; `getState` / `runPreview` / `createDesign` / `editCode` /
// `undoLastChange` / `saveDesign` / `loadDesign` / `exportManufacture`). The
// handler + the provider are the real shipped code.
//
// Scope (Spec #3581 + Spec #3587): this harness exercises `main.js`'s app-mode
// declaration + `fredo-order-step` handler ONLY. It does NOT import or execute
// the real editor control bridge (`scripts/tscircuit-app/upstream.patch` -> the
// content-hashed editor bundle), so no bridge-shape / `getState()` field /
// `runPreview()` timeout / `exportManufacture` composition case lives here —
// those are bound by the structural pins in F-62 and F-87..F-92.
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
// FAIL (G-315). `SUBJECT=absent` means the handler / app-mode declaration is not
// in main.js yet (a named blocker, never a PASS).

import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const PACKAGE_DIR = resolve(HERE, '../../../../third-party-apps/tscircuit-editor')
const MAIN_JS = resolve(PACKAGE_DIR, 'main.js')
const MANIFEST_JSON = resolve(PACKAGE_DIR, 'fredo-app.json')
const README_MD = resolve(PACKAGE_DIR, 'README.md')

// The seven declared order action ids (Binding Names Block, Spec #3587).
const DECLARED_IDS = [
  'tscircuit.design.read',
  'tscircuit.preview.run',
  'tscircuit.design.create',
  'tscircuit.code.edit',
  'tscircuit.design.save',
  'tscircuit.design.load',
  'tscircuit.export.manufacture',
]

// The seven-row manifest contract (API Contract §1 of Spec #3587): id, label,
// description, risk, undoable, consequence (null = absent), args
// (name/type/required in order).
const EXPECTED_ROWS = [
  {
    id: 'tscircuit.design.read',
    label: 'Read the design',
    description:
      'Report the current tscircuit design: its files, its main file and code, and the preview status.',
    risk: 'read',
    undoable: false,
    consequence: null,
    args: [],
  },
  {
    id: 'tscircuit.preview.run',
    label: 'Run preview',
    description:
      "Run or rebuild the editor's preview of the current design (schematic and PCB views).",
    risk: 'read',
    undoable: false,
    consequence: null,
    args: [],
  },
  {
    id: 'tscircuit.design.create',
    label: 'Create design',
    description:
      "Create a new design in the editor, optionally with a name and starting circuit code. Can be undone through the editor's own undo.",
    risk: 'changing',
    undoable: true,
    consequence: null,
    args: [
      { name: 'name', type: 'string', required: false },
      { name: 'code', type: 'string', required: false },
    ],
  },
  {
    id: 'tscircuit.code.edit',
    label: 'Edit circuit code',
    description:
      "Replace the circuit code of the current design. Can be undone through the editor's own undo.",
    risk: 'changing',
    undoable: true,
    consequence: null,
    args: [{ name: 'code', type: 'string', required: true }],
  },
  {
    id: 'tscircuit.design.save',
    label: 'Save design',
    description: "Save the current design as a copy in the editor's local backend.",
    risk: 'changing',
    undoable: false,
    consequence: 'Replaces a previously saved copy of this design.',
    args: [{ name: 'name', type: 'string', required: false }],
  },
  {
    id: 'tscircuit.design.load',
    label: 'Load design',
    description:
      "Open a saved design from the editor's local backend, replacing the design currently open.",
    risk: 'destructive',
    undoable: false,
    consequence: 'Replaces the design currently open; unsaved changes are lost.',
    args: [{ name: 'designId', type: 'string', required: true }],
  },
  {
    id: 'tscircuit.export.manufacture',
    label: 'Export fabrication files',
    description:
      "Export the current design's fabrication files (Gerber, BOM and pick-and-place) through the editor's local backend.",
    risk: 'changing',
    undoable: false,
    consequence:
      "Writes files locally through the editor's local backend; not removed by undo; local only, no hosted ordering.",
    args: [{ name: 'format', type: 'string', required: false }],
  },
]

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

const settle = () => new Promise((r) => setTimeout(r, 15))

let runCounter = 0

function dispatchOrderStep(env, detail) {
  const calls = []
  runCounter += 1
  const instruction = {
    runId: `qa-3581-${runCounter}`,
    index: 0,
    actionId: detail.actionId,
    mode: 'local',
    hostAction: null,
    source: 'agent',
    // Pass `args` verbatim when the caller provided the key (so non-object args
    // reach the handler's validation); omit it -> `{}` as before.
    args: Object.prototype.hasOwnProperty.call(detail, 'args') ? detail.args : {},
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
    console.log('SUBJECT=absent (the order handler/app-mode declaration is not in main.js yet)')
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

// A stub v3 bridge with call capture (production supplies the real bridge object;
// the harness supplies this stub — G-583 seam). `overrides` replace methods for
// the failure arms; `__calls` records the editing/export method invocations.
function bridgeWith(state, overrides) {
  const calls = {
    createDesign: [],
    editCode: [],
    undoLastChange: 0,
    saveDesign: [],
    loadDesign: [],
    exportManufacture: [],
  }
  const bridge = {
    version: 3,
    getState: () => state,
    runPreview: async () => ({ status: 'rendered', error: '' }),
    createDesign: (args) => {
      calls.createDesign.push(args)
      return { status: 'performed' }
    },
    editCode: (args) => {
      calls.editCode.push(args)
      return { status: 'performed' }
    },
    undoLastChange: () => {
      calls.undoLastChange += 1
      return false
    },
    saveDesign: async (args) => {
      calls.saveDesign.push(args)
      return { status: 'performed', designId: 'blink', name: 'Blink' }
    },
    loadDesign: async (args) => {
      calls.loadDesign.push(args)
      return { status: 'performed', designId: args && args.designId, name: 'Blink' }
    },
    exportManufacture: (args) => {
      calls.exportManufacture.push(args)
      return {
        status: 'performed',
        exportId: 'export-qa-1',
        files: ['gerber/F_Cu.gbr', 'bom.csv', 'pick_and_place.csv'],
      }
    },
    __calls: calls,
  }
  return Object.assign(bridge, overrides || {})
}

function bridgeWithout(method, state) {
  const bridge = bridgeWith(state)
  delete bridge[method]
  return bridge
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
      savedDesigns: [
        { designId: 'alpha', name: 'Alpha' },
        { designId: 'beta', name: 'Beta' },
      ],
    },
    overrides || {},
  )
}

function parseManifest() {
  try {
    return { ok: true, json: JSON.parse(readFileSync(MANIFEST_JSON, 'utf8')) }
  } catch (error) {
    return { ok: false, error: error && error.message ? error.message : String(error) }
  }
}

function argsEqual(actual, expected) {
  try {
    return JSON.stringify(actual) === JSON.stringify(expected)
  } catch {
    return false
  }
}

function manifestRowsCase() {
  const parsed = parseManifest()
  if (!parsed.ok) return case_('manifest-rows', false, `manifest unreadable: ${parsed.error}`)
  const manifest = parsed.json
  const capabilities = manifest && manifest.capabilities ? manifest.capabilities : {}
  const rows = Array.isArray(capabilities.orderActions) ? capabilities.orderActions : []
  const problems = []
  if (manifest.manifestVersion !== 4) problems.push(`manifestVersion=${manifest.manifestVersion}`)
  if (capabilities.version !== 1) problems.push(`capabilities.version=${capabilities.version}`)
  if (
    !capabilities.localBackend ||
    capabilities.localBackend.entry !== 'backend/tscircuit-backend.exe'
  ) {
    problems.push('localBackend.entry changed')
  }
  if (rows.length !== EXPECTED_ROWS.length) problems.push(`rows=${rows.length}`)
  for (let i = 0; i < Math.max(rows.length, EXPECTED_ROWS.length); i += 1) {
    const row = rows[i]
    const expected = EXPECTED_ROWS[i]
    if (!row || !expected) {
      problems.push(`row ${i} missing`)
      continue
    }
    if (row.id !== expected.id) problems.push(`row ${i} id=${row.id}`)
    if (row.label !== expected.label) problems.push(`row ${i} label=${row.label}`)
    if (row.description !== expected.description) {
      problems.push(`row ${i} description=${JSON.stringify(row.description)}`)
    }
    if (row.risk !== expected.risk) problems.push(`row ${i} risk=${row.risk}`)
    if (row.undoable !== expected.undoable) problems.push(`row ${i} undoable=${row.undoable}`)
    if (Object.prototype.hasOwnProperty.call(row, 'hostAction')) {
      problems.push(`row ${i} carries hostAction`)
    }
    const consequence = row.consequence === undefined || row.consequence === null ? null : row.consequence
    if (consequence !== expected.consequence) problems.push(`row ${i} consequence=${consequence}`)
    if (!argsEqual(row.args, expected.args)) problems.push(`row ${i} args=${JSON.stringify(row.args)}`)
  }
  return case_(
    'manifest-rows',
    problems.length === 0,
    problems.length === 0 ? `rows=${rows.length}` : problems.join('; '),
  )
}

async function manifestCensusCase(env) {
  const problems = []
  const fullBridge = () => bridgeWith(baseState())
  const argsFor = (id) => {
    if (id === 'tscircuit.design.create') return { name: 'Census', code: 'census-code' }
    if (id === 'tscircuit.code.edit') return { code: 'census-code' }
    if (id === 'tscircuit.design.save') return { name: 'Census' }
    if (id === 'tscircuit.design.load') return { designId: 'alpha' }
    return {}
  }
  for (const id of DECLARED_IDS) {
    env.win.__FREDO_TSCIRCUIT_EDITOR__ = fullBridge()
    const calls = dispatchOrderStep(env, { actionId: id, args: argsFor(id) })
    await settle()
    if (calls.length !== 1) {
      problems.push(`${id} respond=${calls.length}`)
      continue
    }
    const got = calls[0] || {}
    if (got.status === 'refused' && got.detail === 'action_not_declared') {
      problems.push(`${id} action_not_declared`)
    }
  }
  // The undeclared control is an id the editor truly does not declare (the old
  // `tscircuit.export.manufacture` control is now declared — Spec #3587).
  env.win.__FREDO_TSCIRCUIT_EDITOR__ = fullBridge()
  const undeclaredCalls = dispatchOrderStep(env, { actionId: 'tscircuit.board.fabricate', args: {} })
  await settle()
  if (!respondIs(undeclaredCalls, { status: 'refused', detail: 'action_not_declared' })) {
    problems.push(`undeclared control=${callsText(undeclaredCalls)}`)
  }
  return case_(
    'manifest-handler-census',
    problems.length === 0,
    problems.length === 0 ? `ids=${DECLARED_IDS.length}` : problems.join('; '),
  )
}

function readmeMatchesManifestCase() {
  let readme = ''
  let mainJs = ''
  try {
    readme = readFileSync(README_MD, 'utf8')
    mainJs = readFileSync(MAIN_JS, 'utf8')
  } catch (error) {
    return case_('readme-matches-manifest', false, `read failed: ${error && error.message}`)
  }
  const problems = []
  for (const row of EXPECTED_ROWS) {
    if (!readme.includes(row.id)) problems.push(`README missing id ${row.id}`)
    if (!readme.includes(row.label)) problems.push(`README missing label ${row.label}`)
    if (!mainJs.includes(`'${row.id}'`) && !mainJs.includes(`"${row.id}"`)) {
      problems.push(`main.js missing id literal ${row.id}`)
    }
    if (row.consequence !== null && !readme.includes(row.consequence)) {
      problems.push(`README missing consequence for ${row.id}`)
    }
    for (const arg of row.args) {
      if (!readme.includes(arg.name)) problems.push(`README missing arg ${arg.name} of ${row.id}`)
    }
  }
  return case_(
    'readme-matches-manifest',
    problems.length === 0,
    problems.length === 0 ? `rows=${EXPECTED_ROWS.length}` : problems.join('; '),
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
  const promptNoIds = DECLARED_IDS.every((id) => !prompt.includes(id))
  results.push(
    case_(
      'app-mode-declared',
      !!appMode &&
        typeof appMode.context === 'function' &&
        promptBytes > 0 &&
        promptBytes <= 4096 &&
        !/^RULE:/m.test(prompt) &&
        promptNoIds &&
        prompt.includes('saved designs'),
      `promptBytes=${promptBytes} context=${typeof (appMode && appMode.context)} noIds=${promptNoIds}`,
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
    'design.saved',
    'design.savedCount',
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
    map.get('design.saved') === 'alpha,beta' &&
    map.get('design.savedCount') === '2' &&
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

  // --- context saved-design cap --------------------------------------------
  const manySaved = []
  for (let i = 0; i < 40; i += 1) {
    const suffix = String(i).padStart(3, '0')
    manySaved.push({
      designId: `long-saved-design-identifier-${suffix}-xxxxxxxxxxxxxxxxxxxx`,
      name: `Saved ${suffix}`,
    })
  }
  env.win.__FREDO_TSCIRCUIT_EDITOR__ = bridgeWith(baseState({ savedDesigns: manySaved }))
  const savedCapped = appMode.context()
  const savedCappedMap =
    savedCapped && Array.isArray(savedCapped.entries)
      ? new Map(savedCapped.entries.map((e) => [e.key, e.value]))
      : new Map()
  const savedCapOk =
    !!savedCapped &&
    !savedCappedMap.has('design.saved') &&
    savedCappedMap.get('design.savedCount') === '40' &&
    Buffer.byteLength(JSON.stringify(savedCapped), 'utf8') <= 8192
  results.push(
    case_(
      'context-saved-caps',
      savedCapOk,
      `savedOmitted=${!savedCappedMap.has('design.saved')} savedCount=${savedCappedMap.get('design.savedCount')} bytes=${savedCapped ? Buffer.byteLength(JSON.stringify(savedCapped), 'utf8') : -1}`,
    ),
  )

  // --- the manifest / README agreement (reads the shipped package files) ----
  results.push(manifestRowsCase())
  results.push(await manifestCensusCase(env))
  results.push(readmeMatchesManifestCase())

  // --- handler arms: reads --------------------------------------------------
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
    version: 3,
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

  // --- handler arms: preview ------------------------------------------------
  // preview, rendered -> performed
  env.win.__FREDO_TSCIRCUIT_EDITOR__ = bridgeWith(baseState())
  calls = dispatchOrderStep(env, { actionId: 'tscircuit.preview.run' })
  await settle()
  results.push(case_('order-preview-performed', respondIs(calls, { status: 'performed' }), callsText(calls)))

  // preview, error -> failed/preview-error
  env.win.__FREDO_TSCIRCUIT_EDITOR__ = {
    version: 3,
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
    version: 3,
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
    version: 3,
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

  // undeclared id -> refused/action_not_declared (defensive arm; unreachable via
  // the host gate). Spec #3587: `tscircuit.export.manufacture` is now DECLARED,
  // so the undeclared control is an id the editor truly does not declare.
  env.win.__FREDO_TSCIRCUIT_EDITOR__ = bridgeWith(baseState())
  calls = dispatchOrderStep(env, { actionId: 'tscircuit.board.fabricate' })
  await settle()
  results.push(
    case_(
      'order-undeclared-id',
      respondIs(calls, { status: 'refused', detail: 'action_not_declared' }),
      callsText(calls),
    ),
  )

  // --- handler arms: the four editing actions (happy path) -------------------
  let bridge = bridgeWith(baseState())
  env.win.__FREDO_TSCIRCUIT_EDITOR__ = bridge
  calls = dispatchOrderStep(env, {
    actionId: 'tscircuit.design.create',
    args: { name: 'Blink', code: 'export default () => <board />' },
  })
  await settle()
  results.push(
    case_(
      'order-create-performed',
      respondIs(calls, { status: 'performed' }) &&
        bridge.__calls.createDesign.length === 1 &&
        bridge.__calls.createDesign[0].name === 'Blink' &&
        bridge.__calls.createDesign[0].code === 'export default () => <board />',
      `${callsText(calls)} bridge=${JSON.stringify(bridge.__calls.createDesign)}`,
    ),
  )

  bridge = bridgeWith(baseState())
  env.win.__FREDO_TSCIRCUIT_EDITOR__ = bridge
  calls = dispatchOrderStep(env, {
    actionId: 'tscircuit.code.edit',
    args: { code: 'export default () => <board width="10mm" />' },
  })
  await settle()
  results.push(
    case_(
      'order-edit-performed',
      respondIs(calls, { status: 'performed' }) &&
        bridge.__calls.editCode.length === 1 &&
        bridge.__calls.editCode[0].code === 'export default () => <board width="10mm" />',
      `${callsText(calls)} bridge=${JSON.stringify(bridge.__calls.editCode)}`,
    ),
  )

  bridge = bridgeWith(baseState())
  env.win.__FREDO_TSCIRCUIT_EDITOR__ = bridge
  calls = dispatchOrderStep(env, { actionId: 'tscircuit.design.save', args: { name: 'Blink' } })
  await settle()
  results.push(
    case_(
      'order-save-performed',
      respondIs(calls, { status: 'performed' }) &&
        bridge.__calls.saveDesign.length === 1 &&
        bridge.__calls.saveDesign[0].name === 'Blink',
      `${callsText(calls)} bridge=${JSON.stringify(bridge.__calls.saveDesign)}`,
    ),
  )

  bridge = bridgeWith(baseState())
  env.win.__FREDO_TSCIRCUIT_EDITOR__ = bridge
  calls = dispatchOrderStep(env, { actionId: 'tscircuit.design.load', args: { designId: 'alpha' } })
  await settle()
  results.push(
    case_(
      'order-load-performed',
      respondIs(calls, { status: 'performed' }) &&
        bridge.__calls.loadDesign.length === 1 &&
        bridge.__calls.loadDesign[0].designId === 'alpha',
      `${callsText(calls)} bridge=${JSON.stringify(bridge.__calls.loadDesign)}`,
    ),
  )

  // --- handler arms: validation failures -------------------------------------
  bridge = bridgeWith(baseState())
  env.win.__FREDO_TSCIRCUIT_EDITOR__ = bridge
  calls = dispatchOrderStep(env, { actionId: 'tscircuit.design.create', args: { name: '   ' } })
  await settle()
  const createBlank = respondIs(calls, { status: 'failed', detail: 'invalid-arguments' })
  calls = dispatchOrderStep(env, { actionId: 'tscircuit.design.create', args: { name: 'n'.repeat(129) } })
  await settle()
  const createLong = respondIs(calls, { status: 'failed', detail: 'invalid-arguments' })
  results.push(
    case_(
      'order-create-invalid-name',
      createBlank && createLong && bridge.__calls.createDesign.length === 0,
      `blank=${createBlank} long=${createLong} bridgeCalls=${bridge.__calls.createDesign.length}`,
    ),
  )

  bridge = bridgeWith(baseState())
  env.win.__FREDO_TSCIRCUIT_EDITOR__ = bridge
  calls = dispatchOrderStep(env, { actionId: 'tscircuit.design.create', args: { name: 'Blink', code: 42 } })
  await settle()
  results.push(
    case_(
      'order-create-invalid-code',
      respondIs(calls, { status: 'failed', detail: 'invalid-arguments' }) &&
        bridge.__calls.createDesign.length === 0,
      `${callsText(calls)} bridgeCalls=${bridge.__calls.createDesign.length}`,
    ),
  )

  bridge = bridgeWith(baseState())
  env.win.__FREDO_TSCIRCUIT_EDITOR__ = bridge
  calls = dispatchOrderStep(env, { actionId: 'tscircuit.code.edit', args: {} })
  await settle()
  const editMissing = respondIs(calls, { status: 'failed', detail: 'invalid-arguments' })
  calls = dispatchOrderStep(env, { actionId: 'tscircuit.code.edit', args: { code: '' } })
  await settle()
  const editEmpty = respondIs(calls, { status: 'failed', detail: 'invalid-arguments' })
  calls = dispatchOrderStep(env, { actionId: 'tscircuit.code.edit', args: { code: 7 } })
  await settle()
  const editNonString = respondIs(calls, { status: 'failed', detail: 'invalid-arguments' })
  results.push(
    case_(
      'order-edit-missing-code',
      editMissing && editEmpty && editNonString && bridge.__calls.editCode.length === 0,
      `missing=${editMissing} empty=${editEmpty} nonString=${editNonString} bridgeCalls=${bridge.__calls.editCode.length}`,
    ),
  )

  bridge = bridgeWith(baseState())
  env.win.__FREDO_TSCIRCUIT_EDITOR__ = bridge
  calls = dispatchOrderStep(env, { actionId: 'tscircuit.design.save', args: { name: '' } })
  await settle()
  const saveBlank = respondIs(calls, { status: 'failed', detail: 'invalid-arguments' })
  calls = dispatchOrderStep(env, { actionId: 'tscircuit.design.save', args: { name: 'n'.repeat(129) } })
  await settle()
  const saveLong = respondIs(calls, { status: 'failed', detail: 'invalid-arguments' })
  results.push(
    case_(
      'order-save-invalid-name',
      saveBlank && saveLong && bridge.__calls.saveDesign.length === 0,
      `blank=${saveBlank} long=${saveLong} bridgeCalls=${bridge.__calls.saveDesign.length}`,
    ),
  )

  bridge = bridgeWith(baseState())
  env.win.__FREDO_TSCIRCUIT_EDITOR__ = bridge
  const invalidIds = [
    {},
    { designId: '' },
    { designId: 'Alpha' },
    { designId: '-alpha' },
    { designId: 'a'.repeat(65) },
    { designId: 'a/b' },
  ]
  let invalidIdsOk = true
  for (const args of invalidIds) {
    calls = dispatchOrderStep(env, { actionId: 'tscircuit.design.load', args })
    await settle()
    if (!respondIs(calls, { status: 'failed', detail: 'invalid-arguments' })) invalidIdsOk = false
  }
  results.push(
    case_(
      'order-load-invalid-id',
      invalidIdsOk && bridge.__calls.loadDesign.length === 0,
      `invalid=${invalidIdsOk} bridgeCalls=${bridge.__calls.loadDesign.length}`,
    ),
  )

  // --- handler arms: bridge / method absent -> refused/editor-unavailable ----
  const unavailableArms = [
    ['order-create-editor-unavailable', 'createDesign', 'tscircuit.design.create', { name: 'Blink' }],
    ['order-edit-editor-unavailable', 'editCode', 'tscircuit.code.edit', { code: 'code' }],
    ['order-save-editor-unavailable', 'saveDesign', 'tscircuit.design.save', { name: 'Blink' }],
    ['order-load-editor-unavailable', 'loadDesign', 'tscircuit.design.load', { designId: 'alpha' }],
  ]
  for (const [name, method, actionId, args] of unavailableArms) {
    env.win.__FREDO_TSCIRCUIT_EDITOR__ = bridgeWithout(method, baseState())
    calls = dispatchOrderStep(env, { actionId, args })
    await settle()
    results.push(
      case_(name, respondIs(calls, { status: 'refused', detail: 'editor-unavailable' }), callsText(calls)),
    )
  }

  // --- handler arms: bridge throws -> failed/handler-error -------------------
  env.win.__FREDO_TSCIRCUIT_EDITOR__ = bridgeWith(baseState(), {
    editCode: () => {
      throw new Error('stub editCode boom')
    },
  })
  calls = dispatchOrderStep(env, { actionId: 'tscircuit.code.edit', args: { code: 'code' } })
  await settle()
  results.push(
    case_('order-edit-handler-error', respondIs(calls, { status: 'failed', detail: 'handler-error' }), callsText(calls)),
  )

  // --- handler arms: backend refusals mapped through -------------------------
  env.win.__FREDO_TSCIRCUIT_EDITOR__ = bridgeWith(baseState(), {
    loadDesign: async () => ({ status: 'failed', detail: 'design-not-found' }),
  })
  calls = dispatchOrderStep(env, { actionId: 'tscircuit.design.load', args: { designId: 'no-such-design' } })
  await settle()
  results.push(
    case_('order-load-not-found', respondIs(calls, { status: 'failed', detail: 'design-not-found' }), callsText(calls)),
  )

  env.win.__FREDO_TSCIRCUIT_EDITOR__ = bridgeWith(baseState(), {
    saveDesign: async () => ({ status: 'failed', detail: 'backend-unavailable' }),
  })
  calls = dispatchOrderStep(env, { actionId: 'tscircuit.design.save', args: { name: 'Blink' } })
  await settle()
  results.push(
    case_(
      'order-save-backend-unavailable',
      respondIs(calls, { status: 'failed', detail: 'backend-unavailable' }),
      callsText(calls),
    ),
  )

  // --- handler arms: the export action (Spec #3587, Slice 2B-2) -------------
  // export, args absent / null -> bridge.exportManufacture({}) once, performed.
  bridge = bridgeWith(baseState())
  env.win.__FREDO_TSCIRCUIT_EDITOR__ = bridge
  calls = dispatchOrderStep(env, { actionId: 'tscircuit.export.manufacture' })
  await settle()
  const exportAbsent = respondIs(calls, { status: 'performed' })
  calls = dispatchOrderStep(env, { actionId: 'tscircuit.export.manufacture', args: null })
  await settle()
  const exportNull = respondIs(calls, { status: 'performed' })
  calls = dispatchOrderStep(env, { actionId: 'tscircuit.export.manufacture', args: undefined })
  await settle()
  const exportUndefined = respondIs(calls, { status: 'performed' })
  const exportCallsAbsent = bridge.__calls.exportManufacture
  results.push(
    case_(
      'order-export-performed',
      exportAbsent &&
        exportNull &&
        exportUndefined &&
        exportCallsAbsent.length === 3 &&
        exportCallsAbsent.every((entry) => argsEqual(entry, {})),
      `absent=${exportAbsent} null=${exportNull} undefined=${exportUndefined} bridge=${JSON.stringify(exportCallsAbsent)}`,
    ),
  )

  // export, format present -> the format is passed ONLY when present.
  bridge = bridgeWith(baseState())
  env.win.__FREDO_TSCIRCUIT_EDITOR__ = bridge
  calls = dispatchOrderStep(env, { actionId: 'tscircuit.export.manufacture', args: { format: 'gerber' } })
  await settle()
  const exportFormatOk =
    respondIs(calls, { status: 'performed' }) &&
    bridge.__calls.exportManufacture.length === 1 &&
    argsEqual(bridge.__calls.exportManufacture[0], { format: 'gerber' }) &&
    Object.keys(bridge.__calls.exportManufacture[0]).length === 1
  results.push(
    case_(
      'order-export-format-performed',
      exportFormatOk,
      `${callsText(calls)} bridge=${JSON.stringify(bridge.__calls.exportManufacture)}`,
    ),
  )

  // export, invalid arguments: non-plain-object args or a non-string format ->
  // failed/invalid-arguments WITHOUT calling the bridge; a string format
  // (including an unsupported string) is forwarded to the bridge.
  bridge = bridgeWith(baseState())
  env.win.__FREDO_TSCIRCUIT_EDITOR__ = bridge
  const exportInvalidArgs = [
    [],
    'export',
    7,
    { format: 7 },
    { format: true },
    { format: null },
    { format: {} },
    { format: [] },
  ]
  let exportInvalidOk = true
  for (const args of exportInvalidArgs) {
    calls = dispatchOrderStep(env, { actionId: 'tscircuit.export.manufacture', args })
    await settle()
    if (!respondIs(calls, { status: 'failed', detail: 'invalid-arguments' })) exportInvalidOk = false
  }
  const exportInvalidBridgeCalls = bridge.__calls.exportManufacture.length
  calls = dispatchOrderStep(env, { actionId: 'tscircuit.export.manufacture', args: { format: 'all' } })
  await settle()
  const exportValidString = respondIs(calls, { status: 'performed' })
  calls = dispatchOrderStep(env, { actionId: 'tscircuit.export.manufacture', args: { format: 'stl' } })
  await settle()
  const exportUnsupportedStringForwarded =
    respondIs(calls, { status: 'performed' }) &&
    argsEqual(bridge.__calls.exportManufacture[1], { format: 'stl' }) &&
    bridge.__calls.exportManufacture.length === 2
  results.push(
    case_(
      'order-export-invalid-arguments',
      exportInvalidOk &&
        exportInvalidBridgeCalls === 0 &&
        exportValidString &&
        exportUnsupportedStringForwarded,
      `invalid=${exportInvalidOk} invalidBridgeCalls=${exportInvalidBridgeCalls} validString=${exportValidString} forwarded=${exportUnsupportedStringForwarded}`,
    ),
  )

  // export, bridge absent / exportManufacture absent or not a function ->
  // refused/editor-unavailable.
  env.win.__FREDO_TSCIRCUIT_EDITOR__ = bridgeWithout('exportManufacture', baseState())
  calls = dispatchOrderStep(env, { actionId: 'tscircuit.export.manufacture' })
  await settle()
  const exportNoMethod = respondIs(calls, { status: 'refused', detail: 'editor-unavailable' })
  delete env.win.__FREDO_TSCIRCUIT_EDITOR__
  calls = dispatchOrderStep(env, { actionId: 'tscircuit.export.manufacture' })
  await settle()
  const exportNoBridge = respondIs(calls, { status: 'refused', detail: 'editor-unavailable' })
  env.win.__FREDO_TSCIRCUIT_EDITOR__ = bridgeWith(baseState(), { exportManufacture: 'not-a-function' })
  calls = dispatchOrderStep(env, { actionId: 'tscircuit.export.manufacture' })
  await settle()
  const exportNotFunction = respondIs(calls, { status: 'refused', detail: 'editor-unavailable' })
  results.push(
    case_(
      'order-export-editor-unavailable',
      exportNoMethod && exportNoBridge && exportNotFunction,
      `noMethod=${exportNoMethod} noBridge=${exportNoBridge} notFunction=${exportNotFunction}`,
    ),
  )

  // export, bridge throws synchronously or rejects -> failed/handler-error.
  env.win.__FREDO_TSCIRCUIT_EDITOR__ = bridgeWith(baseState(), {
    exportManufacture: () => {
      throw new Error('stub exportManufacture boom')
    },
  })
  calls = dispatchOrderStep(env, { actionId: 'tscircuit.export.manufacture' })
  await settle()
  const exportThrows = respondIs(calls, { status: 'failed', detail: 'handler-error' })
  env.win.__FREDO_TSCIRCUIT_EDITOR__ = bridgeWith(baseState(), {
    exportManufacture: () => Promise.reject(new Error('stub exportManufacture reject')),
  })
  calls = dispatchOrderStep(env, { actionId: 'tscircuit.export.manufacture' })
  await settle()
  const exportRejects = respondIs(calls, { status: 'failed', detail: 'handler-error' })
  results.push(
    case_(
      'order-export-handler-error',
      exportThrows && exportRejects,
      `throws=${exportThrows} rejects=${exportRejects}`,
    ),
  )

  // export, bridge failure tokens are forwarded; unknown details coerce to
  // handler-error (the extended TSCIRCUIT_ORDER_BRIDGE_FAILURE_TOKENS list).
  const exportFailureTokens = [
    'no-circuit',
    'unsupported-format',
    'backend-unavailable',
    'handler-error',
    'invalid-arguments',
    'design-not-found',
  ]
  let exportTokensOk = true
  const exportTokenReadings = []
  for (const detail of exportFailureTokens) {
    env.win.__FREDO_TSCIRCUIT_EDITOR__ = bridgeWith(baseState(), {
      exportManufacture: async () => ({ status: 'failed', detail }),
    })
    calls = dispatchOrderStep(env, { actionId: 'tscircuit.export.manufacture' })
    await settle()
    const ok = respondIs(calls, { status: 'failed', detail })
    if (!ok) exportTokensOk = false
    exportTokenReadings.push(`${detail}:${ok ? 'ok' : callsText(calls)}`)
  }
  env.win.__FREDO_TSCIRCUIT_EDITOR__ = bridgeWith(baseState(), {
    exportManufacture: async () => ({ status: 'failed', detail: 'not-in-the-closed-set' }),
  })
  calls = dispatchOrderStep(env, { actionId: 'tscircuit.export.manufacture' })
  await settle()
  const exportUnknownDetail = respondIs(calls, { status: 'failed', detail: 'handler-error' })
  env.win.__FREDO_TSCIRCUIT_EDITOR__ = bridgeWith(baseState(), {
    exportManufacture: async () => ({ status: 'failed' }),
  })
  calls = dispatchOrderStep(env, { actionId: 'tscircuit.export.manufacture' })
  await settle()
  const exportMissingDetail = respondIs(calls, { status: 'failed', detail: 'handler-error' })
  results.push(
    case_(
      'order-export-failure-tokens',
      exportTokensOk && exportUnknownDetail && exportMissingDetail,
      `tokens=${exportTokenReadings.join(',')} unknown=${exportUnknownDetail} missing=${exportMissingDetail}`,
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
