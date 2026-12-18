/**
 * qa3503-addon-valid -- the plain valid addon app.
 *
 * It renders one readable line so a native accessibility read of the child window can prove the document
 * really mounted (the `control` leg every refusing row is paired with).
 */
export function mount() {
  const out = document.getElementById('addon-out');
  if (out) {
    out.textContent = 'ADDON-VALID mount=ok app=qa3503-addon-valid';
  }
}
