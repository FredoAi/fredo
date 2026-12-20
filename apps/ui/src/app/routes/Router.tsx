import React from 'react';
import { Home } from '../../applications/home';
import { TerminalWindow } from '../../applications/terminal';
import { DoomWindow } from '../../applications/doom';
import { StandaloneAppWindow } from '../../applications/app-window';
import { InstalledAppHost } from '../../applications/app-window/InstalledAppHost';
import { CompanionOverlayHost } from '../../applications/companion-overlay';

export const Router: React.FC = () => {
  // Terminal window route — opened as a separate Tauri webview
  if (new URLSearchParams(window.location.search).get('view') === 'terminal') {
    return <TerminalWindow />;
  }

  // Doom window route — the dedicated `doom` webview (Spec #2968 CU-4/ST-6)
  if (new URLSearchParams(window.location.search).get('view') === 'doom') {
    return <DoomWindow />;
  }

  // Generic standalone app-window route (Spec #2955 ST-5) — the native window
  // built by `open_app_window` for any non-bespoke app loads this.
  if (new URLSearchParams(window.location.search).get('view') === 'app') {
    return <StandaloneAppWindow />;
  }

  // Installed third-party app HOST route (Spec #3502 ST-2) — the native window
  // built by `open_installed_app_window` at `index.html?view=installed-app&id=<id>`
  // loads this: the third-party document framed full-viewport (or the typed
  // unknown-id fallback). The companion mounts from `main.tsx`, never here.
  if (new URLSearchParams(window.location.search).get('view') === 'installed-app') {
    return <InstalledAppHost />;
  }

  // Companion OVERLAY route (Spec #3383 ST-4) — the always-on-top surface Fredo
  // is drawn over a third-party window in. It must NOT render the launcher: an
  // empty transparent host only, so the app behind it shows through. The
  // companion itself mounts from `main.tsx` once an arrival names this label.
  if (new URLSearchParams(window.location.search).get('view') === 'overlay') {
    return <CompanionOverlayHost />;
  }

  // Spec #3122 ST-4 — the retired page-router branches (`showDiagram`, the dead
  // `currentPage === 'dev-mode'` page) are gone with the deleted hidden apps.
  // Dev Mode stays reachable through the window kernel (Home's Konami Easter egg).
  return <Home />;
};
