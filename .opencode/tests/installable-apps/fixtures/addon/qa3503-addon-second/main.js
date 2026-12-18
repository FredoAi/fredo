/** qa3503-addon-second -- the neighbour app's mount line (see qa3503-addon-valid/main.js). */
export function mount() {
  const out = document.getElementById('addon-out');
  if (out) {
    out.textContent = 'ADDON-SECOND mount=ok app=qa3503-addon-second';
  }
}
