/**
 * Companion OVERLAY window route host (Spec #3383 ST-4).
 *
 * The `companion-overlay` window is the always-on-top surface Fredo is drawn
 * over a third-party window in. It loads Fredo's OWN bundle at
 * `index.html?view=overlay`, so this route replaces the launcher entirely:
 *
 *   - NO `<Home />`, no launcher, no toaster chrome — the window must be a
 *     transparent host that paints nothing of its own, so the third-party
 *     document behind it shows through (the opaque-body suppression lives in
 *     `ThemeProvider` and the Toaster gate in `main.tsx`).
 *   - The companion itself is NOT mounted here: `main.tsx` mounts
 *     `<FredoCompanion />` around the router in every bundle window, and the
 *     away overlay mounts only once a `companion-teleport` arrival names this
 *     window's label.
 *
 * It is deliberately inert: an empty, transparent, full-viewport box.
 */
import React from 'react';

export const CompanionOverlayHost: React.FC = () => (
  <div
    data-testid="companion-overlay-host"
    aria-hidden="true"
    style={{ background: 'transparent', width: '100%', height: '100%' }}
  />
);

CompanionOverlayHost.displayName = 'CompanionOverlayHost';
