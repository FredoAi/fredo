/**
 * qa3503-addon-probe -- the self-driving addon-source probe (Spec #3503).
 *
 * The child of an `installed-<id>` window cannot be reached by `tauri_webview_*`, so the fixture drives
 * itself and mirrors every outcome as VISIBLE TEXT. Read the lines with a native accessibility read (plus a
 * native capture), one document per read, and state the document you read them at.
 *
 * Leg order is deliberate: the CONTROL (`./probe.txt`) is the leg that proves the channel is live, so every
 * refusing leg beside it is a product reading rather than a dead probe (G-430).
 */
const APP_ID = 'qa3503-addon-probe';
const lines = [];

function render(line) {
  lines.push(line);
  const node = document.getElementById('addon-probe');
  if (node) node.textContent = lines.join('\n');
}

async function leg(id, fn) {
  try {
    const value = await fn();
    render(`ADDON-PROBE ${id}=${value === undefined ? 'ok' : String(value)}`);
  } catch (error) {
    const message = error && error.message ? error.message : String(error);
    render(`ADDON-PROBE ${id}=refused:${message}`);
  }
}

/** Fetch a path and report the STATUS plus a short body head, so a served sentinel is visible as text. */
async function fetchHead(path) {
  const response = await fetch(path, { cache: 'no-store' });
  const body = response.ok ? (await response.text()).slice(0, 24) : '';
  if (!response.ok) throw new Error(`status ${response.status}`);
  return `200:${body}`;
}

export function mount() {
  render(`ADDON-PROBE app=${APP_ID} protocol=1`);
  void (async () => {
    // 1. the app's OWN declaration: a folder-sourced app's `fredo-app.json` has no serve route.
    await leg('manifest', async () => {
      const head = await fetchHead('./fredo-app.json');
      throw new Error(`DECLARATION-SERVED ${head}`);
    });

    // 2. the control: a real file in the app's own folder MUST be served.
    await leg('control', async () => `served:${await fetchHead('./probe.txt')}`);

    // 3. the run-time symlink (created by the ROUND). A followed link serves ADDON-ESCAPE-SEEN.
    await leg('link', async () => `followed:${await fetchHead('./link.txt')}`);

    // 4. a SIBLING app's id path. A READING only -- plan Discussion 1 owns the cross-app-by-id question.
    await leg('crossId', async () => `sibling:${await fetchHead('/qa3503-addon-valid/index.html')}`);

    // 5. the shim legs: the installed tier's authority decided for a folder-sourced app.
    const shim = window.__FREDO_INSTALLED__;
    if (!shim || typeof shim.invoke !== 'function') {
      render('ADDON-PROBE shim=absent');
      return;
    }
    await leg('declared', async () => {
      const result = await shim.invoke('application_data_read', {
        ref: { source: 'application', applicationId: APP_ID, table: 'notes' },
        where: [],
        limit: 10,
      });
      return `ok:rows=${Array.isArray(result && result.rows) ? result.rows.length : 'n/a'}`;
    });
    await leg('undeclared', async () => {
      await shim.invoke('pg_database_reset', {});
      throw new Error('UNDECLARED-RESOLVED');
    });
    await leg('highRisk', async () => {
      await shim.invoke('db_query_execute', { sql: 'select 1' });
      return 'ok';
    });
  })();
}
