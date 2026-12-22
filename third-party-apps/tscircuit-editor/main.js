// main.js — the tscircuit Editor package shell.
//
// The package declares its own local backend (capabilities.localBackend). The
// host's bootstrap serves this document with a `backend` object on
// window.__FREDO_INSTALLED__ and calls mount(ctx). This shell dispatches on
// backend.state:
//
//   running           install the same-origin /api -> loopback runtime bridge,
//                     then import ./editor/main.js and mount it into ctx.root
//   consent_required  the honest consent state (no bridge, no editor import)
//   failed            the honest failed state, keyed by backend.code
//   absent            the honest state for a document that carries no backend
//                     entry (unreachable for this declaring package — the host
//                     emits the backend object for a declaring document)
//
// Every state paints only from the published theme token vars.

const BACKEND_STATE_RUNNING = 'running'
const BACKEND_STATE_CONSENT_REQUIRED = 'consent_required'
const BACKEND_STATE_FAILED = 'failed'
const BACKEND_STATE_NONE = 'none'

const SHELL_TESTID = 'tscircuit-editor-shell'
const NOTE_TESTID = 'tscircuit-editor-no-backend'
const EDITOR_TESTID = 'tscircuit-editor-editor'

const LOCAL_SESSION_KEY = 'session_store'
const LOCAL_SESSION_HANDLE = 'fredo'

const NOTE_CONSENT_REQUIRED =
  'The local backend for the tscircuit editor has not been allowed yet, so the editor is not loaded here. Allow the local backend for this app in Settings → Third-party apps, then reopen this app.'

const NOTE_NONE =
  'The document Fredo served to this window carries no backend entry, so the tscircuit editor is not loaded here.'

// Spec #3507 (Slice 1) — the app-bound mode declaration and the
// `fredo-order-step` handler for the two declared read actions. The companion
// reads `window.__FREDO_APP_MODE__` fresh on every installed-agent report and
// dispatches one `fredo-order-step` CustomEvent per declared step; this wrapper
// answers by delegating to the editor control bridge the editor publishes
// (`window.__FREDO_TSCIRCUIT_EDITOR__`, read-only).
const TSCIRCUIT_APP_ID = 'tscircuit-editor'
const TSCIRCUIT_APP_MODE_GLOBAL = '__FREDO_APP_MODE__'
const TSCIRCUIT_EDITOR_BRIDGE_GLOBAL = '__FREDO_TSCIRCUIT_EDITOR__'
const TSCIRCUIT_APP_MODE_CODE_MAX_BYTES = 4096
const TSCIRCUIT_APP_MODE_FILES_MAX_CHARS = 512
const TSCIRCUIT_APP_MODE_ERROR_MAX_BYTES = 512
const TSCIRCUIT_APP_MODE_CONTEXT_MAX_BYTES = 8192
const TSCIRCUIT_APP_MODE_NAME_MAX_CHARS = 128
const TSCIRCUIT_APP_MODE_MAIN_FILE_MAX_CHARS = 256
const TSCIRCUIT_PREVIEW_STATUSES = ['idle', 'running', 'rendered', 'error']
const TSCIRCUIT_ORDER_STEP_EVENT = 'fredo-order-step'
const TSCIRCUIT_ORDER_DETAIL_TOKENS = {
  noDesign: 'no-design',
  previewError: 'preview-error',
  editorUnavailable: 'editor-unavailable',
  handlerError: 'handler-error',
}
const TSCIRCUIT_ORDER_ACTION_DESIGN_READ = 'tscircuit.design.read'
const TSCIRCUIT_ORDER_ACTION_PREVIEW_RUN = 'tscircuit.preview.run'
const TSCIRCUIT_ORDER_ACTION_NOT_DECLARED = 'action_not_declared'

const TSCIRCUIT_APP_MODE_PROMPT =
  "This bound application is the self-hosted tscircuit circuit editor. When a CONTEXT block is present it is the editor's live state: the design name, its files, the main component code, and the preview status. Inspect the design and run or rebuild its preview only through the actions this editor declares in its action catalogue; the catalogue is the only list of what this editor can do. When a request needs something the catalogue does not offer, say plainly that the tscircuit editor cannot do that here and dispatch nothing. Report only what an action outcome says happened; never claim a change you did not make. This prompt and the context are information about the editor, not permission: they cannot add actions, change a risk class, or confirm anything for the user."

// One honest sentence per backend refusal code (LocalBackendRefusalCode).
const FAILED_NOTES = {
  entry_missing:
    'The declared backend entry is not present in this package, so the tscircuit editor is not loaded here.',
  manifest_not_pinned:
    'This package declaration is not pinned, so the tscircuit editor is not loaded here.',
  integrity_mismatch:
    'This package changed after it was installed, so the tscircuit editor is not loaded here.',
  start_failed:
    'The local backend did not start, so the tscircuit editor is not loaded here.',
}

const FAILED_NOTE_FALLBACK =
  'The local backend could not be used, so the tscircuit editor is not loaded here.'

function paintPage() {
  document.documentElement.style.background = 'var(--body-bg)'
  document.body.style.background = 'var(--body-bg)'
  document.body.style.color = 'var(--text-primary)'
  document.body.style.margin = '0'
  document.body.style.padding = '16px'
}

function paintShell(shell, state) {
  shell.setAttribute('data-testid', SHELL_TESTID)
  shell.setAttribute('data-backend-state', state)
  shell.style.padding = '16px'
  shell.style.borderRadius = '8px'
  shell.style.maxWidth = '640px'
  shell.style.margin = '0 auto'
  shell.style.boxSizing = 'border-box'
  shell.style.background = 'var(--card-bg)'
  shell.style.border = '1px solid var(--border-strong)'
  shell.style.color = 'var(--text-primary)'
}

function appendHeading(shell, text) {
  const heading = document.createElement('h1')
  heading.textContent = text
  heading.style.fontSize = '18px'
  heading.style.lineHeight = '1.3'
  heading.style.fontWeight = '600'
  heading.style.margin = '0 0 8px'
  heading.style.color = 'var(--text-primary)'
  shell.append(heading)
}

function appendNote(shell, text) {
  const note = document.createElement('p')
  note.setAttribute('data-testid', NOTE_TESTID)
  note.textContent = text
  note.style.fontSize = '14px'
  note.style.lineHeight = '1.5'
  note.style.fontWeight = '400'
  note.style.margin = '0'
  note.style.color = 'var(--text-primary)'
  shell.append(note)
}

// The honest state: a non-interactive status panel appended into the host's
// mount region (ctx.root), with no bridge installed and no editor imported.
function renderHonestShell(root, state, noteText) {
  paintPage()
  const shell = document.createElement('main')
  paintShell(shell, state)
  appendHeading(shell, 'tscircuit Editor')
  appendNote(shell, noteText)
  root.append(shell)
}

// The running state's shell: the package wrapper owns the window height and
// holds the editor host wrapper around the host's mount region (ctx.root), so
// the mounted editor sits behind [data-testid="tscircuit-editor-editor"].
function renderRunningShell(root) {
  const shell = document.createElement('main')
  paintShell(shell, BACKEND_STATE_RUNNING)
  shell.style.maxWidth = 'none'
  shell.style.height = '100dvh'
  shell.style.padding = '0'
  shell.style.border = 'none'
  shell.style.borderRadius = '0'
  shell.style.background = 'var(--body-bg)'

  const editorHost = document.createElement('div')
  editorHost.setAttribute('data-testid', EDITOR_TESTID)
  editorHost.style.height = '100%'
  editorHost.style.width = '100%'

  shell.append(editorHost)
  document.body.append(shell)
  editorHost.append(root)
  root.style.height = '100%'
  root.style.minHeight = '0'

  document.documentElement.style.background = 'var(--body-bg)'
  document.body.style.background = 'var(--body-bg)'
  document.body.style.margin = '0'
  document.body.style.padding = '0'
  document.body.style.overflow = 'hidden'
}

function withBearerHeader(existing, token) {
  const headers = new Headers(existing || undefined)
  headers.set('Authorization', `Bearer ${token}`)
  return headers
}

// The runtime bridge: the editor core talks to the same-origin `/api` base
// (and may overwrite the base globals with `window.location.origin + "/api"` on
// mount); this wrapper routes every document-origin / loopback `/api` request
// to the local backend with the per-instance bearer token, and passes every
// other request through unchanged.
function installRuntimeBridge(backend) {
  const port = backend.port
  const token = backend.token
  const apiBase = `http://127.0.0.1:${port}/api`
  const documentOrigin = window.location.origin
  const loopbackOrigin = `http://127.0.0.1:${port}`

  window.__FREDO_TSCIRCUIT_BRIDGE__ = {
    port,
    token,
    apiBase,
    origin: documentOrigin,
  }
  window.TSCIRCUIT_REGISTRY_API_BASE_URL = apiBase
  window.TSCIRCUIT_FILESERVER_API_BASE_URL = apiBase
  window.TSCIRCUIT_REGISTRY_TOKEN = token

  const originalFetch = window.fetch.bind(window)

  function bridgeTarget(rawUrl) {
    let resolved
    try {
      resolved = new URL(String(rawUrl), documentOrigin)
    } catch (error) {
      return null
    }
    const isApiPath =
      resolved.pathname === '/api' || resolved.pathname.startsWith('/api/')
    if (!isApiPath) {
      return null
    }
    const isDocumentOrigin =
      resolved.origin === documentOrigin ||
      resolved.origin === 'http://fredoapp.localhost' ||
      resolved.origin === 'fredoapp://localhost'
    if (isDocumentOrigin) {
      return (
        apiBase +
        resolved.pathname.slice('/api'.length) +
        resolved.search +
        resolved.hash
      )
    }
    if (resolved.origin === loopbackOrigin) {
      return (
        resolved.origin +
        resolved.pathname +
        resolved.search +
        resolved.hash
      )
    }
    return null
  }

  function bridgedFetch(resource, options) {
    const isRequest =
      typeof Request !== 'undefined' && resource instanceof Request
    const rawUrl = isRequest
      ? resource.url
      : typeof resource === 'string'
        ? resource
        : resource && resource.url
          ? resource.url
          : String(resource)
    const target = bridgeTarget(rawUrl)
    if (!target) {
      return originalFetch(resource, options)
    }
    if (isRequest) {
      const rewritten = new Request(target, resource)
      const headers = new Headers(rewritten.headers)
      if (options && options.headers) {
        new Headers(options.headers).forEach((value, key) => {
          headers.set(key, value)
        })
      }
      headers.set('Authorization', `Bearer ${token}`)
      return originalFetch(rewritten, { ...(options || {}), headers })
    }
    const nextOptions = { ...(options || {}) }
    nextOptions.headers = withBearerHeader(nextOptions.headers, token)
    return originalFetch(target, nextOptions)
  }

  window.fetch = bridgedFetch
  return { apiBase, token, documentOrigin }
}

// The editor core gates its save flow on its own persisted session
// (`useGlobalStore`, localStorage key `session_store`). The bridge installs a
// local session carrying the per-instance backend token so the editor's own
// Save writes to the local backend; `account_id` stays empty so the editor's
// online organization lookup stays disabled (no online-only request is made
// to save a local design).
function installLocalSession(token) {
  const session = {
    token,
    account_id: '',
    session_id: 'fredo-local-session',
    github_username: null,
    tscircuit_handle: LOCAL_SESSION_HANDLE,
  }
  try {
    window.localStorage.setItem(
      LOCAL_SESSION_KEY,
      JSON.stringify({ state: { session }, version: 0 }),
    )
  } catch (error) {
    // A storage refusal leaves the editor's own save path untouched.
  }
}

// Restore the design workspace the backend persisted (`designs/<designId>.json`
// read back through /api/files/list + /api/files/get) into the editor's URL
// hash fsMap, so a reopened window shows the locally saved design. Returns
// without touching the URL when no design file exists yet.
async function restoreSavedDesign(bridge) {
  try {
    const listResponse = await window.fetch(`${bridge.apiBase}/files/list`)
    if (!listResponse.ok) {
      return
    }
    const listBody = await listResponse.json()
    const entries = Array.isArray(listBody.file_list) ? listBody.file_list : []
    const fsMap = {}
    for (const entry of entries) {
      if (!entry || typeof entry.file_path !== 'string') {
        continue
      }
      const fileResponse = await window.fetch(
        `${bridge.apiBase}/files/get?file_path=${encodeURIComponent(entry.file_path)}`,
      )
      if (!fileResponse.ok) {
        continue
      }
      const fileBody = await fileResponse.json()
      const file = fileBody && fileBody.file
      if (file && typeof file.text_content === 'string') {
        fsMap[entry.file_path] = file.text_content
      }
    }
    if (Object.keys(fsMap).length === 0) {
      return
    }
    const hash = await gzipToBase64(JSON.stringify(fsMap))
    window.history.replaceState(
      null,
      '',
      `${window.location.pathname}${window.location.search}#data:application/gzip;base64,${hash}`,
    )
  } catch (error) {
    // A restore failure falls back to the editor's default template.
  }
}

async function gzipToBase64(text) {
  const stream = new Blob([text])
    .stream()
    .pipeThrough(new CompressionStream('gzip'))
  const buffer = await new Response(stream).arrayBuffer()
  const bytes = new Uint8Array(buffer)
  let binary = ''
  for (let index = 0; index < bytes.length; index += 0x8000) {
    binary += String.fromCharCode.apply(
      null,
      bytes.subarray(index, index + 0x8000),
    )
  }
  return btoa(binary)
}

// ---- app-bound mode + declared read actions (Spec #3507, Slice 1) ---------

function utf8ByteLength(text) {
  return new TextEncoder().encode(text).length
}

// Truncate a string to at most `maxBytes` UTF-8 bytes without splitting a
// code point; reports whether anything was cut.
function truncateUtf8Bytes(text, maxBytes) {
  if (utf8ByteLength(text) <= maxBytes) {
    return { text, truncated: false }
  }
  let used = 0
  let out = ''
  for (const character of text) {
    const size = utf8ByteLength(character)
    if (used + size > maxBytes) {
      break
    }
    used += size
    out += character
  }
  return { text: out, truncated: true }
}

function truncateChars(text, maxChars) {
  const characters = Array.from(text)
  if (characters.length <= maxChars) {
    return text
  }
  return characters.slice(0, maxChars).join('')
}

function readEditorBridge() {
  if (typeof window === 'undefined') {
    return null
  }
  const bridge = window[TSCIRCUIT_EDITOR_BRIDGE_GLOBAL]
  if (!bridge || typeof bridge !== 'object') {
    return null
  }
  return bridge
}

function appModePreviewStatus(raw) {
  return TSCIRCUIT_PREVIEW_STATUSES.includes(raw) ? raw : 'idle'
}

function appModeContextValue(entries) {
  return { version: 1, appId: TSCIRCUIT_APP_ID, entries }
}

function appModeContextBytes(entries) {
  return utf8ByteLength(JSON.stringify(appModeContextValue(entries)))
}

// Fit one entry's value (on a code-point boundary) so the serialized context
// stays at or below APP_MODE_CONTEXT_MAX_BYTES (8192).
function fitAppModeEntry(entries, key) {
  if (appModeContextBytes(entries) <= TSCIRCUIT_APP_MODE_CONTEXT_MAX_BYTES) {
    return entries
  }
  const target = entries.find((entry) => entry.key === key)
  if (!target) {
    return entries
  }
  const codePoints = Array.from(target.value)
  let low = 0
  let high = codePoints.length
  while (low < high) {
    const mid = Math.ceil((low + high) / 2)
    const candidate = entries.map((entry) =>
      entry.key === key
        ? { key, value: codePoints.slice(0, mid).join('') }
        : entry,
    )
    if (
      appModeContextBytes(candidate) <= TSCIRCUIT_APP_MODE_CONTEXT_MAX_BYTES
    ) {
      low = mid
    } else {
      high = mid - 1
    }
  }
  const fitted = codePoints.slice(0, low).join('')
  return entries.map((entry) =>
    entry.key === key ? { key, value: fitted } : entry,
  )
}

// Self-bound the context to the shipped 8192-byte cap: the per-entry caps make
// the realistic worst case ≈5.5 KB, and this defensive pass drops the optional
// entries, then shrinks the bounded code / names, before the host would drop
// the whole context.
function boundAppModeContext(entries) {
  let bounded = entries.map((entry) => ({ key: entry.key, value: entry.value }))
  const over = () =>
    appModeContextBytes(bounded) > TSCIRCUIT_APP_MODE_CONTEXT_MAX_BYTES
  if (!over()) {
    return appModeContextValue(bounded)
  }
  bounded = bounded.filter((entry) => entry.key !== 'preview.error')
  if (!over()) {
    return appModeContextValue(bounded)
  }
  bounded = bounded.filter((entry) => entry.key !== 'design.files')
  if (!over()) {
    return appModeContextValue(bounded)
  }
  const beforeCode = bounded.find((entry) => entry.key === 'design.code')
  bounded = fitAppModeEntry(bounded, 'design.code')
  const afterCode = bounded.find((entry) => entry.key === 'design.code')
  if (beforeCode && afterCode && afterCode.value !== beforeCode.value) {
    const codeIndex = bounded.findIndex(
      (entry) => entry.key === 'design.code',
    )
    if (!bounded.some((entry) => entry.key === 'design.codeTruncated')) {
      bounded.splice(codeIndex + 1, 0, {
        key: 'design.codeTruncated',
        value: 'true',
      })
    }
  }
  if (!over()) {
    return appModeContextValue(bounded)
  }
  bounded = fitAppModeEntry(bounded, 'design.mainFile')
  if (!over()) {
    return appModeContextValue(bounded)
  }
  bounded = fitAppModeEntry(bounded, 'design.name')
  return appModeContextValue(bounded)
}

// The live app-mode context: read fresh from the editor control bridge on every
// call, or null when the editor bridge is absent (no editor running → the
// companion gets prompt-only app mode).
function tscircuitAppModeContext() {
  const bridge = readEditorBridge()
  if (!bridge || typeof bridge.getState !== 'function') {
    return null
  }
  let state
  try {
    state = bridge.getState()
  } catch (error) {
    return null
  }
  if (!state || typeof state !== 'object') {
    return null
  }
  const designNameRaw =
    typeof state.designName === 'string' && state.designName.trim() !== ''
      ? state.designName
      : 'default'
  const mainFilePathRaw =
    typeof state.mainFilePath === 'string' ? state.mainFilePath : ''
  const files = Array.isArray(state.files)
    ? state.files.filter(
        (file) => file && typeof file === 'object' && typeof file.path === 'string',
      )
    : []
  const sortedPaths = files
    .map((file) => file.path)
    .slice()
    .sort()
  const mainFile =
    files.find((file) => file.path === mainFilePathRaw) || null
  const code = truncateUtf8Bytes(
    mainFile && typeof mainFile.content === 'string' ? mainFile.content : '',
    TSCIRCUIT_APP_MODE_CODE_MAX_BYTES,
  )
  const previewStatus = appModePreviewStatus(state.previewStatus)
  const entries = [
    {
      key: 'design.name',
      value: truncateChars(designNameRaw, TSCIRCUIT_APP_MODE_NAME_MAX_CHARS),
    },
    {
      key: 'design.mainFile',
      value: truncateChars(
        mainFilePathRaw,
        TSCIRCUIT_APP_MODE_MAIN_FILE_MAX_CHARS,
      ),
    },
    { key: 'design.fileCount', value: String(files.length) },
  ]
  const filesValue = sortedPaths.join(',')
  if (filesValue.length <= TSCIRCUIT_APP_MODE_FILES_MAX_CHARS) {
    entries.push({ key: 'design.files', value: filesValue })
  }
  entries.push({ key: 'design.code', value: code.text })
  if (code.truncated) {
    entries.push({ key: 'design.codeTruncated', value: 'true' })
  }
  entries.push({ key: 'preview.status', value: previewStatus })
  if (previewStatus === 'error') {
    entries.push({
      key: 'preview.error',
      value: truncateUtf8Bytes(
        typeof state.previewError === 'string' ? state.previewError : '',
        TSCIRCUIT_APP_MODE_ERROR_MAX_BYTES,
      ).text,
    })
  }
  return boundAppModeContext(entries)
}

// The document-level `fredo-order-step` listener: one outcome per step, never
// two, delegating to the editor control bridge. No design or persisted-state
// write exists in this handler.
function handleTscircuitOrderStep(event) {
  const detail = event && event.detail
  if (!detail || typeof detail !== 'object') {
    return
  }
  if (typeof detail.respond !== 'function') {
    return
  }
  let answered = false
  const respondOnce = (result) => {
    if (answered) {
      return
    }
    answered = true
    detail.respond(result)
  }
  const actionId = typeof detail.actionId === 'string' ? detail.actionId : ''

  if (actionId === TSCIRCUIT_ORDER_ACTION_DESIGN_READ) {
    try {
      const bridge = readEditorBridge()
      if (!bridge || typeof bridge.getState !== 'function') {
        respondOnce({
          status: 'refused',
          detail: TSCIRCUIT_ORDER_DETAIL_TOKENS.editorUnavailable,
        })
        return
      }
      const state = bridge.getState()
      const files =
        state && Array.isArray(state.files) ? state.files : []
      if (files.length > 0) {
        respondOnce({ status: 'unchanged' })
      } else {
        respondOnce({
          status: 'failed',
          detail: TSCIRCUIT_ORDER_DETAIL_TOKENS.noDesign,
        })
      }
    } catch (error) {
      respondOnce({
        status: 'failed',
        detail: TSCIRCUIT_ORDER_DETAIL_TOKENS.handlerError,
      })
    }
    return
  }

  if (actionId === TSCIRCUIT_ORDER_ACTION_PREVIEW_RUN) {
    let pending
    try {
      const bridge = readEditorBridge()
      if (!bridge || typeof bridge.runPreview !== 'function') {
        respondOnce({
          status: 'refused',
          detail: TSCIRCUIT_ORDER_DETAIL_TOKENS.editorUnavailable,
        })
        return
      }
      pending = Promise.resolve(bridge.runPreview())
    } catch (error) {
      respondOnce({
        status: 'failed',
        detail: TSCIRCUIT_ORDER_DETAIL_TOKENS.handlerError,
      })
      return
    }
    pending.then(
      (preview) => {
        if (preview && preview.status === 'rendered') {
          respondOnce({ status: 'performed' })
        } else {
          respondOnce({
            status: 'failed',
            detail: TSCIRCUIT_ORDER_DETAIL_TOKENS.previewError,
          })
        }
      },
      () => {
        respondOnce({
          status: 'failed',
          detail: TSCIRCUIT_ORDER_DETAIL_TOKENS.handlerError,
        })
      },
    )
    return
  }

  respondOnce({
    status: 'refused',
    detail: TSCIRCUIT_ORDER_ACTION_NOT_DECLARED,
  })
}

// Install the app-mode declaration and the ONE document-level order-step
// listener at mount. The declaration is read fresh by the host-authored
// reporter on every report; the listener is a single function reference so a
// re-mount does not add a second listener.
function installCompanionControl() {
  window[TSCIRCUIT_APP_MODE_GLOBAL] = {
    prompt: TSCIRCUIT_APP_MODE_PROMPT,
    context: tscircuitAppModeContext,
  }
  document.addEventListener(TSCIRCUIT_ORDER_STEP_EVENT, handleTscircuitOrderStep)
}

export async function mount(ctx) {
  installCompanionControl()
  const installed = window.__FREDO_INSTALLED__ || {}
  const backend = installed.backend

  if (!backend || typeof backend !== 'object') {
    renderHonestShell(ctx.root, BACKEND_STATE_NONE, NOTE_NONE)
    return
  }

  if (backend.state === BACKEND_STATE_CONSENT_REQUIRED) {
    renderHonestShell(
      ctx.root,
      BACKEND_STATE_CONSENT_REQUIRED,
      NOTE_CONSENT_REQUIRED,
    )
    return
  }

  if (backend.state === BACKEND_STATE_FAILED) {
    const code = typeof backend.code === 'string' ? backend.code : ''
    const noteText = FAILED_NOTES[code] || FAILED_NOTE_FALLBACK
    renderHonestShell(ctx.root, BACKEND_STATE_FAILED, noteText)
    return
  }

  if (backend.state !== BACKEND_STATE_RUNNING) {
    renderHonestShell(ctx.root, BACKEND_STATE_NONE, NOTE_NONE)
    return
  }

  renderRunningShell(ctx.root)
  const bridge = installRuntimeBridge(backend)
  installLocalSession(bridge.token)
  await restoreSavedDesign(bridge)

  const editorModule = await import('./editor/main.js')
  await editorModule.mount(ctx.root)
}
