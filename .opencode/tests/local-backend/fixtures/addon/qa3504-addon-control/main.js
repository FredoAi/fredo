/**
 * qa3504 mirror module — the non-declaring folder control `qa3504-addon-control` (Spec #3504).
 *
 * The same mirror template the generator emits for the package fixtures (see the
 * declaring fixture's `main.js` for the grammar). This control declares NO
 * `capabilities.localBackend`: it must render `QA3504-CONFIG state=absent ... keys=none`,
 * `QA3504-NOTE present=false`, and `PASS F-3 control-no-backend-key` /
 * `PASS F-3 control-no-note`.
 */
const APP_ID = 'qa3504-addon-control';
const DECLARES_BACKEND = false;
const lines = [];

function render(line) {
  lines.push(line);
  const node = document.getElementById('qa3504');
  if (node) node.textContent = lines.join('\n');
}

function pass(id, detail) {
  render('PASS ' + id + (detail ? ' ' + detail : ''));
}

function fail(id, detail) {
  render('FAIL ' + id + (detail ? ' ' + detail : ''));
}

function readConfig() {
  const node = document.getElementById('__fredo-config');
  if (!node || !node.textContent) return null;
  try {
    const parsed = JSON.parse(node.textContent);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch (error) {
    return null;
  }
}

function noteElement() {
  return document.querySelector('[data-testid="installed-app-backend-note"]');
}

function describeNote() {
  const note = noteElement();
  if (!note) {
    return 'QA3504-NOTE present=false state=none code=none codeText=none role=none aria-live=none text=none';
  }
  const state = note.getAttribute('data-backend-state') || 'none';
  const code = note.getAttribute('data-backend-code') || 'none';
  const codeNode = note.querySelector('[data-testid="installed-app-backend-note-code"]');
  const codeText = codeNode ? String(codeNode.textContent || '').trim() : 'none';
  const role = note.getAttribute('role') || 'none';
  const live = note.getAttribute('aria-live') || 'none';
  // text= is the note SENTENCE only: the mono code child (installed-app-backend-note-code,
  // rendered in the failed state) is read separately as codeText=. Clone the note, remove
  // the code child from the clone, and read the clone textContent; the live node is never
  // mutated.
  const clone = note.cloneNode(true);
  const cloneCode = clone.querySelector('[data-testid="installed-app-backend-note-code"]');
  if (cloneCode && cloneCode.parentNode) cloneCode.parentNode.removeChild(cloneCode);
  const text = String(clone.textContent || '').trim();
  return (
    'QA3504-NOTE present=true state=' + state + ' code=' + code + ' codeText=' + codeText +
    ' role=' + role + ' aria-live=' + live + ' text=' + text
  );
}

function describeBackend() {
  const parsed = readConfig();
  const backend = parsed && parsed.backend && typeof parsed.backend === 'object' ? parsed.backend : null;
  const keys = backend ? Object.keys(backend).sort().join(',') : 'none';
  const state = backend ? String(backend.state) : 'absent';
  const port = backend && backend.port !== undefined && backend.port !== null ? String(backend.port) : 'absent';
  const token = backend && typeof backend.token === 'string' && backend.token.length > 0 ? 'present' : 'absent';
  const code = backend && backend.code !== undefined && backend.code !== null ? String(backend.code) : 'absent';
  const detail = backend && typeof backend.detail === 'string' && backend.detail.length > 0 ? 'present' : 'absent';
  const shim = window.__FREDO_INSTALLED__;
  const globalBackend = shim && shim.backend && typeof shim.backend === 'object' ? 'present' : 'absent';
  return {
    backend: backend,
    keys: keys,
    state: state,
    port: port,
    token: token,
    code: code,
    detail: detail,
    line:
      'QA3504-CONFIG state=' + state + ' port=' + port + ' token=' + token + ' code=' + code +
      ' detail=' + detail + ' keys=' + keys + ' global=' + globalBackend,
  };
}

export function mount(ctx) {
  const mountId = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
  render('QA3504-MIRROR app=' + APP_ID + ' declares=' + DECLARES_BACKEND + ' mount=' + mountId);
  const described = describeBackend();
  render(described.line);
  render(describeNote());

  if (!DECLARES_BACKEND) {
    void (async () => {
      if (described.backend === null) pass('F-3', 'control-no-backend-key');
      else fail('F-3', 'control-carries-backend-key keys=' + described.keys);
      if (noteElement() === null) pass('F-3', 'control-no-note');
      else fail('F-3', 'control-renders-note');
    })();
  }
}
