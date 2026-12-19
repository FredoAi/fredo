/**
 * qa3503-addon-poll / poll-control.js — the poll's per-tick served file (Spec #3503, AC5; re-cut in round 3,
 * Fix Plan F-2).
 *
 * One `script-src 'self'` load per tick. The shipped child policy (`scheme.rs:97`) authorises this
 * transport, so each tick produces ONE `installed-app serve` line for this path (the HOST channel the row
 * reads) and — while the file is served — an executing script (the CHILD channel). Deleting the app's folder
 * out of band flips BOTH: the serve line's `status` 200 → 404, and the child's line `ok` → `refused`.
 *
 * It deliberately sets no global: the poll's reading is the per-tick load outcome, read from both channels.
 */
