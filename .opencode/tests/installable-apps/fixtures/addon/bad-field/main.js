/**
 * qa3503-bad-field -- the deliberately invalid manifest (FIX-6a).
 *
 * The manifest's ONLY defect is a `description` past the shipped 280-char cap
 * (`manifest.rs:118`), so discovery refuses the folder `manifest_invalid_field`.
 * `index.html` + `main.js` are shipped so that the description really is the only
 * violation: were the entry files absent too, a future re-order of the shipped
 * checks could surface `entry_missing` instead and silently kill the
 * `manifest_invalid_field` folder-context copy pair this fixture exists to keep live.
 *
 * This module is never fetched (the folder is never listed), but it is kept
 * well-formed so the fixture reads as an ordinary app folder with one bad field.
 */
export function mount() {
  const out = document.getElementById('addon-out');
  if (out) {
    out.textContent = 'ADDON-BAD-FIELD mount=ok app=qa3503-bad-field';
  }
}
