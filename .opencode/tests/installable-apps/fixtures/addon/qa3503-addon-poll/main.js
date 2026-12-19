/**
 * qa3503-addon-poll — the folder-disappears-while-open probe (Spec #3503, AC5; re-cut in round 3, Fix F-2).
 *
 * TRANSPORT — RE-CUT IN THIS PASS. The shipped child policy `INSTALLED_APP_CSP` (`scheme.rs:97`) reads
 * `...; connect-src ipc: http://ipc.localhost; ...` — no `'self'` — so the `fetch('./poll.txt')` this probe
 * used to make was blocked before any request left the document: it read `refused:Failed to fetch` from its
 * FIRST tick and could never read `ok` (round 2's F-2). It now loads a `script-src 'self'` sub-resource once
 * per tick — `./poll-control.js?n=<tick>`, served as `text/javascript` (`scheme.rs:324`) — the SAME transport
 * the product's own bootstrap uses for `entry.module` (`bootstrap.js:440-451`).
 *
 * TWO channels, so one instrument cannot carry the row alone (G-500):
 *
 *   CHILD  `ADDON-POLL n=<n> load=ok`       that tick's script was SERVED and EXECUTED
 *          `ADDON-POLL n=<n> load=refused`  it was not (a 404, or a policy-blocked request)
 *   HOST   ONE `installed-app serve` line per tick for the polled path, carrying `status`
 *          (`serve_line`, `scheme.rs:1109-1130`): `200` while the file is there, `404` once the app's folder
 *          is gone. The cache-busting `?n=<tick>` makes every tick a NEW request (a repeated URL in the log
 *          is a stale capture), on top of the host's own `Cache-Control: no-store` (`scheme.rs:1138`).
 *
 * Delete the app's FOLDER from OUTSIDE Fredo (in the round's live copy; `.opencode/` PATH FIRST) while this
 * window is open. The window is NOT closed — nothing told Fredo — and the next tick flips BOTH channels. A
 * tick that keeps reading `ok` after the bytes are gone is a STALE SERVE from missing bytes: the exact
 * failure AC5 forbids. The counter is monotonic, so a stale capture is visible as a repeated `n`.
 */
const TICK_MS = 2000;
let tick = 0;

function render(text) {
  const node = document.getElementById('addon-poll');
  if (node) node.textContent = text;
}

/** One CSP-legal load, tagged with the tick so no cache can answer it. Detached once it settles. */
function loadOnce(n) {
  return new Promise((resolve) => {
    const element = document.createElement('script');
    element.src = `./poll-control.js?n=${n}`;
    element.onload = () => {
      element.remove();
      resolve('ok');
    };
    element.onerror = () => {
      element.remove();
      resolve('refused');
    };
    document.head.appendChild(element);
  });
}

async function poll() {
  tick += 1;
  const n = tick;
  const outcome = await loadOnce(n);
  render(`ADDON-POLL n=${n} load=${outcome}`);
}

export function mount() {
  render('ADDON-POLL n=0 load=starting');
  void poll();
  window.setInterval(() => {
    void poll();
  }, TICK_MS);
}
