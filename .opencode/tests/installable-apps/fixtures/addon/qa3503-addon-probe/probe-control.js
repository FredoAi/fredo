/**
 * qa3503-addon-probe / probe-control.js — the probe's MANDATORY control (Spec #3503; re-cut in round 3, Fix
 * Plan F-2).
 *
 * A real file in the app's OWN folder, loaded by the probe as a `script-src 'self'` sub-resource. The shipped
 * child policy `INSTALLED_APP_CSP` (`scheme.rs:97`) authorises exactly this transport, and the host serves
 * `.js` as `text/javascript; charset=utf-8` (`scheme.rs:324`), so this file MUST be served AND EXECUTE:
 *
 *   HOST  its `installed-app serve` line must read `status=200` with a non-zero `bytes`
 *         (`serve_line`, `scheme.rs:1109-1130`);
 *   CHILD the marker below is the execution proof the probe renders as `control=loaded:ADDON-CONTROL-OK`.
 *
 * A control that refuses — or whose serve line is absent — is a FAILED DRIVE, never a PASS (G-430): beside a
 * refusing leg it is what separates a product reading from a dead instrument.
 */
window.__ADDON_PROBE_CONTROL__ = 'ADDON-CONTROL-OK';
