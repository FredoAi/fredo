/**
 * shadowed-by-installed -- the R-3.5 shadow fixture's addon folder.
 *
 * Its manifest id (`qa3147-valid`) collides with the committed `qa3147-valid` PACKAGE fixture. It renders
 * one readable line so a native accessibility read of the child window can prove the document really
 * mounted; the row's discrimination is the inventory (`one entry, origin "installed"`) plus the
 * `AddonFolderStatus.shadowed` report, not this line.
 */
export function mount() {
  const out = document.getElementById('addon-out');
  if (out) {
    out.textContent = 'ADDON-SHADOWED mount=ok id=qa3147-valid folder=shadowed-by-installed';
  }
}
