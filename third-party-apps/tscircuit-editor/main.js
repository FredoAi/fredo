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

export async function mount(ctx) {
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
