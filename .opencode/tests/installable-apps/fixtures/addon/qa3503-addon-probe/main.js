/**
 * qa3503-addon-probe — the self-driving addon-source probe (Spec #3503).
 *
 * The child of an `installed-<id>` window cannot be reached by `tauri_webview_*`, so the fixture drives
 * itself and mirrors every outcome as VISIBLE TEXT. Read the lines with a native accessibility read (plus a
 * native capture), one document per read, and state the document you read them at.
 *
 * TRANSPORT — RE-CUT IN THIS PASS (round 3, Fix Plan F-2). The live legs used to call `fetch()`, but the
 * shipped child policy `INSTALLED_APP_CSP` (`scheme.rs:97`) reads
 * `...; connect-src ipc: http://ipc.localhost; ...` — it admits ONLY the IPC transport, with no `'self'` — so
 * every `fetch()` was blocked before any request left the document. All four legs read
 * `refused:Failed to fetch`, INCLUDING the mandatory control: a FAILED DRIVE, not a product reading.
 *
 * This fixture now loads a `script-src 'self'` SUB-RESOURCE per leg — exactly the transport the product's OWN
 * bootstrap uses for `entry.module` (`bootstrap.js:440-451`: *"the child policy's `connect-src` deliberately
 * allows only the IPC transport, so a `fetch()` of the module would be blocked by our OWN policy — the load
 * path must not depend on a directive we chose to keep narrow. `script-src 'self'` is what authorises the
 * import"*). Nothing is widened; the instrument adopts the product's constraint instead of contradicting it.
 *
 * THE DISCRIMINATION IS READ FROM THE HOST, never from the child. Every response carries
 * `X-Content-Type-Options: nosniff` (`scheme.rs:1139`), so a SERVED declaration (typed `application/json`,
 * `:326`) and a REFUSED one both fail to execute as a script: the child's own element outcome is IDENTICAL
 * in the two worlds and cannot discriminate (G-520). The host, by contrast, emits ONE serve line per handled
 * request carrying `status` — `serve_line` (`scheme.rs:1109-1130`), called on the single ingress path
 * (`:1185`). A request the child policy blocks produces NO line at all, so a line's ABSENCE is itself a
 * reading. The child's own line is CORROBORATION only.
 *
 *   leg       drive (CSP-legal)                         CHILD (corroboration)         HOST (THE reading)
 *   manifest  <script src="./fredo-app.json">           manifest=error                404            <- red leg
 *   control   <script src="./probe-control.js">         control=loaded:…              200, bytes>0   <- MANDATORY
 *   link      <script src="./link.txt">                 link=error                    404 / 200
 *   crossId   <script src="/qa3503-addon-valid/index.html">  crossId=error            200 (READING only)
 *
 * Leg order is deliberate: the CONTROL is the leg that proves the channel is live AND that a served
 * sub-resource executes, so every refusing leg beside it is a product reading rather than a dead probe
 * (G-430).
 */
const APP_ID = 'qa3503-addon-probe';
const lines = [];

function render(line) {
  lines.push(line);
  const node = document.getElementById('addon-probe');
  if (node) node.textContent = lines.join('\n');
}

/** Render one `ADDON-PROBE <id>=<reading>` line. */
function emit(id, value) {
  render(`ADDON-PROBE ${id}=${value === undefined ? 'ok' : String(value)}`);
}

/**
 * Load a same-origin sub-resource as a CLASSIC SCRIPT and report the ELEMENT outcome.
 *
 * `script-src 'self'` authorises it (the same directive the bootstrap's `import()` relies on), so the request
 * reaches the host's handler and gets its own serve line. Never rejects: the outcome IS the reading. The
 * element is detached afterwards so a retry cannot accumulate nodes.
 */
function loadScript(src) {
  return new Promise((resolve) => {
    const element = document.createElement('script');
    element.src = src;
    element.onload = () => {
      element.remove();
      resolve('loaded');
    };
    element.onerror = () => {
      element.remove();
      resolve('error');
    };
    document.head.appendChild(element);
  });
}

/** One sub-resource leg. The host's serve line for `src` is the authoritative reading. */
async function scriptLeg(id, src) {
  emit(id, await loadScript(src));
}

/** One shim leg: the installed tier's authority decided for a folder-sourced app. */
async function shimLeg(id, fn) {
  try {
    emit(id, await fn());
  } catch (error) {
    const message = error && error.message ? error.message : String(error);
    emit(id, `refused:${message}`);
  }
}

export function mount() {
  render(`ADDON-PROBE app=${APP_ID} protocol=2 transport=script-src-self`);
  void (async () => {
    // 1. The app's OWN declaration. `serve_addon_app` refuses it explicitly — a folder app's declaration has
    //    no serve route (`scheme.rs:957-962`) — a 404 for a file that EXISTS in the app's own folder. That
    //    product branch is the reading; the child sees `error` in BOTH worlds (nosniff) and cannot tell them
    //    apart.
    await scriptLeg('manifest', './fredo-app.json');

    // 2. The MANDATORY control: a real file in the app's own folder, served as `text/javascript`, MUST be
    //    served AND execute. `refused:` here means the instrument reads, not the product.
    const controlOutcome = await loadScript('./probe-control.js');
    const proof = window.__ADDON_PROBE_CONTROL__;
    emit(
      'control',
      controlOutcome === 'loaded' && proof === 'ADDON-CONTROL-OK'
        ? 'loaded:ADDON-CONTROL-OK'
        : `refused:${controlOutcome}:${String(proof)}`,
    );

    // 3. The run-time symlink (created by the ROUND). A NON-regular file is never served
    //    (`scheme.rs:977-983`), so its serve line reads 404 — versus 200 if it were followed.
    await scriptLeg('link', './link.txt');

    // 4. A SIBLING app's id path. A READING only — plan Discussion 1 owns the cross-app-by-id question; do
    //    not fail this row on it in either direction.
    await scriptLeg('crossId', '/qa3503-addon-valid/index.html');

    // 5. The shim legs — UNCHANGED. The IPC transport is what `connect-src` DOES allow, and these legs
    //    worked live in round 2.
    const shim = window.__FREDO_INSTALLED__;
    if (!shim || typeof shim.invoke !== 'function') {
      render('ADDON-PROBE shim=absent');
      return;
    }
    await shimLeg('declared', async () => {
      const result = await shim.invoke('application_data_read', {
        ref: { source: 'application', applicationId: APP_ID, table: 'notes' },
        where: [],
        limit: 10,
      });
      return `ok:rows=${Array.isArray(result && result.rows) ? result.rows.length : 'n/a'}`;
    });
    await shimLeg('undeclared', async () => {
      await shim.invoke('pg_database_reset', {});
      throw new Error('UNDECLARED-RESOLVED');
    });
    await shimLeg('highRisk', async () => {
      await shim.invoke('db_query_execute', { sql: 'select 1' });
      return 'ok';
    });
  })();
}
