/**
 * qa3503-addon-poll -- the folder-disappears-while-open probe (Spec #3503, AC5).
 *
 * It re-fetches `./poll.txt` (a real file in its OWN folder) every two seconds and renders the outcome.
 * Delete the app's folder from OUTSIDE Fredo while this window is open:
 *
 *   ADDON-POLL n=<n> fetch=ok       the file was SERVED            (the correct world, before the deletion)
 *   ADDON-POLL n=<n> fetch=refused  the request was refused        (the correct world, after the deletion)
 *
 * A line that keeps reading `ok` after the file is gone is a STALE SERVE from missing bytes -- the exact
 * failure the AC forbids. The counter is monotonic, so a stale capture is visible as a repeated `n`.
 */
const TICK_MS = 2000;
let tick = 0;

function render(text) {
  const node = document.getElementById('addon-poll');
  if (node) node.textContent = text;
}

async function poll() {
  tick += 1;
  let outcome = 'refused:fetch-threw';
  try {
    const response = await fetch('./poll.txt', { cache: 'no-store' });
    outcome = response.ok ? 'ok' : `refused:status ${response.status}`;
  } catch (error) {
    outcome = `refused:${error && error.message ? error.message : String(error)}`;
  }
  render(`ADDON-POLL n=${tick} fetch=${outcome}`);
}

export function mount() {
  render('ADDON-POLL n=0 fetch=starting');
  void poll();
  window.setInterval(() => {
    void poll();
  }, TICK_MS);
}
