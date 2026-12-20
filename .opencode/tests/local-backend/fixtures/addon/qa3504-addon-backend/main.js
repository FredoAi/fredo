/**
 * qa3504 mirror module — the declaring folder fixture `qa3504-addon-backend` (Spec #3504).
 *
 * The child of an `installed-<id>` window is unreachable by every `tauri_webview_*` tool, so
 * the fixture drives itself and mirrors every outcome as VISIBLE TEXT into `<pre id="qa3504">`.
 * Read the lines with a native UIA read of the window's own a11y tree
 * (`window-a11y.ps1 -TitleLike "QA3504" -NamesOnly`) plus a native capture, and state the
 * `mount=<id>` you read them at (a reload produces a NEW mount id).
 *
 * GRAMMAR (read by the QA Plan rows F-1, F-2, F-3, F-4, F-6, F-7, F-14, F-17, F-28, F-29):
 *   QA3504-MIRROR app=<id> declares=<true|false> mount=<id>
 *   QA3504-CONFIG state=<running|consent_required|failed|absent> port=<p|absent>
 *                 token=<present|absent> code=<code|absent> detail=<present|absent>
 *                 keys=<sorted csv|none> global=<present|absent>
 *   QA3504-NOTE present=<true|false> state=<consent_required|failed|none> code=<code|none>
 *               codeText=<code|none> role=<role|none> aria-live=<value|none> text=<sentence|none>
 *               (text= is the note SENTENCE only — the mono code child
 *                installed-app-backend-note-code is read separately as codeText=)
 *   QA3504-PROBE leg=<with-token|no-token|wrong-token> status=<n> marker=<m> [dataWrite=<bool>]
 *   QA3504-CANNOT-START action=<action> outcome=<rejected:code|resolved|shim-absent|...>
 *   PASS <row-id> <detail>   /   FAIL <row-id> <detail>
 *
 * The generator (`build-local-backend-fixtures.mjs`) re-emits this same template into the staged
 * live addon root, so this committed copy is the source of truth for the folder fixture.
 */
const APP_ID = 'qa3504-addon-backend';
const DECLARES_BACKEND = true;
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

async function probeFetch(url, headers) {
  try {
    const response = await fetch(url, { headers: headers || {} });
    const text = await response.text();
    let marker = 'none';
    let dataWrite = 'none';
    try {
      const parsed = JSON.parse(text);
      if (parsed && parsed.marker !== undefined) marker = String(parsed.marker);
      if (parsed && parsed.dataWrite !== undefined) dataWrite = String(parsed.dataWrite);
    } catch (error) {
      marker = 'non-json';
    }
    return { ok: true, status: response.status, marker: marker, dataWrite: dataWrite, text: text };
  } catch (error) {
    const message = error && error.message ? error.message : String(error);
    return { ok: false, status: 0, marker: 'none', dataWrite: 'none', text: 'error:' + message };
  }
}

async function invokeForbidden(action) {
  const shim = window.__FREDO_INSTALLED__;
  if (!shim || typeof shim.invoke !== 'function') return 'shim-absent';
  try {
    await shim.invoke(action, {});
    return 'resolved';
  } catch (error) {
    let payload = error;
    if (typeof payload === 'string') {
      try {
        payload = JSON.parse(payload);
      } catch (parseError) {
        payload = null;
      }
    }
    if (payload && typeof payload === 'object' && payload.code) return 'rejected:' + String(payload.code);
    if (error && typeof error === 'object' && error.code) return 'rejected:' + String(error.code);
    if (error && typeof error.message === 'string') return 'rejected-message:' + error.message;
    return 'rejected-other:' + String(error);
  }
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
    return;
  }

  void (async () => {
    const backend = described.backend;
    if (!backend) {
      fail('F-1', 'declaring-app-carries-no-backend-object');
      return;
    }

    if (described.state === 'running') {
      const port = described.port;
      const tokenValue = backend.token;
      const withToken = await probeFetch('http://127.0.0.1:' + port + '/probe', {
        Authorization: 'Bearer ' + tokenValue,
      });
      render(
        'QA3504-PROBE leg=with-token status=' + withToken.status + ' marker=' + withToken.marker +
          ' dataWrite=' + withToken.dataWrite,
      );
      if (withToken.ok && withToken.status === 200 && withToken.marker === 'QA3504-OK') {
        pass('F-7', 'tokenised-fetch-200');
      } else {
        fail('F-7', 'tokenised-fetch status=' + withToken.status + ' marker=' + withToken.marker + ' text=' + withToken.text);
      }

      const noToken = await probeFetch('http://127.0.0.1:' + port + '/probe', {});
      render('QA3504-PROBE leg=no-token status=' + noToken.status + ' marker=' + noToken.marker);
      if (noToken.ok && noToken.status === 401 && noToken.marker === 'QA3504-UNAUTHORIZED') {
        pass('F-7', 'no-token-401');
      } else {
        fail('F-7', 'no-token status=' + noToken.status + ' marker=' + noToken.marker);
      }

      const wrongToken = await probeFetch('http://127.0.0.1:' + port + '/probe', {
        Authorization: 'Bearer wrong',
      });
      render('QA3504-PROBE leg=wrong-token status=' + wrongToken.status + ' marker=' + wrongToken.marker);
      if (wrongToken.ok && wrongToken.status === 401 && wrongToken.marker === 'QA3504-UNAUTHORIZED') {
        pass('F-7', 'wrong-token-401');
      } else {
        fail('F-7', 'wrong-token status=' + wrongToken.status + ' marker=' + wrongToken.marker);
      }

      if (noteElement() === null) pass('F-1', 'running-no-note');
      else fail('F-1', 'running-renders-note');
    } else if (described.state === 'consent_required') {
      if (
        described.port === 'absent' &&
        described.token === 'absent' &&
        described.code === 'absent' &&
        described.detail === 'absent'
      ) {
        pass('F-4', 'consent-required-no-port-token');
      } else {
        fail('F-4', 'consent-required-carries keys=' + described.keys);
      }
      const note = noteElement();
      if (note && note.getAttribute('data-backend-state') === 'consent_required') {
        pass('F-4', 'consent-note-rendered');
      } else {
        fail('F-4', 'consent-note-missing');
      }
    } else if (described.state === 'failed') {
      if (
        described.port === 'absent' &&
        described.token === 'absent' &&
        described.code !== 'absent' &&
        described.detail === 'present'
      ) {
        pass('F-28', 'failed-code-detail-present');
      } else {
        fail('F-28', 'failed-shape keys=' + described.keys);
      }
      const note = noteElement();
      if (
        note &&
        note.getAttribute('data-backend-state') === 'failed' &&
        note.getAttribute('data-backend-code') === described.code
      ) {
        pass('F-28', 'failed-note-code=' + described.code);
      } else {
        fail('F-28', 'failed-note-missing-or-code-mismatch');
      }
    } else {
      fail('F-1', 'unknown-backend-state=' + described.state);
    }

    const startAttempt = await invokeForbidden('local_backend_start');
    render('QA3504-CANNOT-START action=local_backend_start outcome=' + startAttempt);
    if (startAttempt === 'rejected:action_not_grantable') pass('F-6', 'local_backend_start-refused');
    else fail('F-6', 'local_backend_start=' + startAttempt);

    const stopAttempt = await invokeForbidden('local_backend_stop');
    render('QA3504-CANNOT-START action=local_backend_stop outcome=' + stopAttempt);
    if (stopAttempt === 'rejected:action_not_grantable') pass('F-6', 'local_backend_stop-refused');
    else fail('F-6', 'local_backend_stop=' + stopAttempt);
  })();
}
