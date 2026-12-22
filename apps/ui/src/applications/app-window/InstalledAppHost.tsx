/**
 * InstalledAppHost — the installed third-party app HOST route root (Spec #3502 ST-2).
 *
 * The Rust `open_installed_app_window` host builds the `installed-<id>` window at
 * `index.html?view=installed-app&id=<id>` (a Fredo-bundle host document); this
 * component is what that window loads (the `?view=installed-app` branch in
 * `Router.tsx`).
 *
 * # Framed Guest
 *
 * The host window IS the third-party app, edge-to-edge: ONE full-viewport
 * cross-origin `<iframe>` at the app's own `fredoapp` document URL, with no Fredo
 * header, launcher or toaster chrome around it. The companion that `main.tsx`
 * already mounts in every bundle window paints above the frame — this route
 * deliberately mounts NO companion of its own (a second mount would render two).
 *
 * No `sandbox` attribute is added: the frame is the same-webview `fredoapp`
 * origin sharing the window's named capability set (accepted boundary); the
 * enforced boundary is that capability set plus the host CSP
 * `frame-src http://fredoapp.localhost fredoapp:`.
 *
 * # Unknown / invalid id
 *
 * When the `?id=` is absent, blank, or fails the installed-app id charset
 * (`/^[a-z0-9][a-z0-9-]*$/`), the route renders the static
 * `installed-app-host-unknown` card INSTEAD of the frame — no iframe, no button,
 * no focusable control (`installed_app_close` is NOT in the `installed-*` named
 * capability set, so a close control would offer a command the window refuses).
 *
 * The route authors no motion: the framed document paints in place over
 * `bg.canvas` and the unknown-id fallback is a static resting state.
 */
import React, { useEffect, useRef } from 'react';
import { Box, Heading, Icon, Text } from '@chakra-ui/react';
import { LuTriangleAlert } from 'react-icons/lu';

import { useInstalledOrderPopulation } from '../../shared/app-agent/useInstalledOrderPopulation';
import { useInstalledApps } from '../../shared/installed-apps/useInstalledApps';
import { tint } from '../../shared/utils/colorTint';
import { installInstalledAppHostRelay } from './installedAppRelay';

/** The `?view=` token the installed-app host route carries (mirror of Rust `INSTALLED_APP_HOST_VIEW`). */
export const INSTALLED_APP_HOST_VIEW = 'installed-app';
/** Binding root testid for a valid-id host route. */
export const INSTALLED_APP_HOST_ROOT_TESTID = 'installed-app-host';
/** Binding testid for the full-viewport framed document. */
export const INSTALLED_APP_FRAME_TESTID = 'installed-app-frame';
/** Binding fallback testid for an invalid/absent installed-app id. */
export const INSTALLED_APP_HOST_UNKNOWN_TESTID = 'installed-app-host-unknown';

/** The unknown-id fallback heading copy (exact). */
export const INSTALLED_APP_HOST_UNKNOWN_HEADING = "This app window can't be opened";
/** The unknown-id fallback body copy (exact). */
export const INSTALLED_APP_HOST_UNKNOWN_BODY =
  'This window has no valid installed-app id, so there is no app to show here. Close this window and open the app again from Fredo.';

/** The installed-app id charset — the same rule the host manifest enforces. */
const INSTALLED_APP_ID_PATTERN = /^[a-z0-9][a-z0-9-]*$/;

/**
 * Read the installed-app id from the `id` query param
 * (`index.html?view=installed-app&id=<id>`). Trimmed; absent, blank, or failing
 * the id charset → `null`.
 */
export function readInstalledAppHostId(
  search: string = window.location.search,
): string | null {
  const raw = new URLSearchParams(search).get('id');
  const trimmed = raw?.trim();
  if (!trimmed) return null;
  return INSTALLED_APP_ID_PATTERN.test(trimmed) ? trimmed : null;
}

/**
 * The `fredoapp` document origin, in the platform's own spelling — the TS mirror
 * of Rust `INSTALLED_APP_ORIGIN` (`installed_apps/window.rs`): Tauri maps the
 * custom scheme to `http://fredoapp.localhost` on Windows/Android and
 * `fredoapp://localhost` everywhere else. The protocol of the HOST document
 * (`http:` on Windows/Android) selects the spelling.
 */
export function installedAppOrigin(protocol: string = window.location.protocol): string {
  return protocol === 'http:' ? 'http://fredoapp.localhost' : 'fredoapp://localhost';
}

/** The framed document URL for an installed application: `<origin>/<id>/`. */
export function installedAppDocumentUrl(
  id: string,
  protocol: string = window.location.protocol,
): string {
  return `${installedAppOrigin(protocol)}/${id}/`;
}

/**
 * The static unknown-id fallback — a centered card on `bg.canvas` (the card on
 * `bg.surface`, `border.subtle`, `borderRadius="lg"`, `padding="4"`, inner
 * `gap="3"`). Heading on `fonts.heading` in `fg.default`; body on `fonts.body`
 * in `fg.muted`; a warning glyph chip tinted with the shared `tint()` helper.
 * No focusable control, no live region, no motion.
 */
const InstalledAppHostUnknown: React.FC = () => (
  <Box
    bg="bg.canvas"
    style={{ position: 'fixed', inset: 0 }}
    display="flex"
    alignItems="center"
    justifyContent="center"
    padding="4"
  >
    <Box
      data-testid={INSTALLED_APP_HOST_UNKNOWN_TESTID}
      bg="bg.surface"
      borderWidth="1px"
      borderColor="border.subtle"
      borderRadius="lg"
      padding="4"
      display="flex"
      flexDirection="column"
      alignItems="center"
      gap="3"
      maxW="md"
      textAlign="center"
    >
      <Box
        display="flex"
        alignItems="center"
        justifyContent="center"
        boxSize="40px"
        borderRadius="full"
        color="status.warning"
        style={{ background: tint('var(--status-warning)', 16) }}
        aria-hidden="true"
      >
        <Icon as={LuTriangleAlert} boxSize="20px" />
      </Box>
      <Heading as="h1" size="md" fontFamily="fonts.heading" color="fg.default">
        {INSTALLED_APP_HOST_UNKNOWN_HEADING}
      </Heading>
      <Text fontFamily="fonts.body" color="fg.muted" fontSize="sm">
        {INSTALLED_APP_HOST_UNKNOWN_BODY}
      </Text>
    </Box>
  </Box>
);

InstalledAppHostUnknown.displayName = 'InstalledAppHostUnknown';

/**
 * The installed-app host route root.
 *
 * Valid id → ONE root (`installed-app-host`, `data-app-id={id}`) painting
 * `bg.canvas` behind ONE full-viewport `<iframe data-testid="installed-app-frame">`
 * at the app's `fredoapp` document URL, titled with the app's display name
 * (resolved from the installed-apps store, falling back to the raw id while the
 * list is unresolved or the app is not listed).
 *
 * Spec #3502 ST-2-FIX-2 (F-1) — the installed-apps registry is a per-webview
 * mirror, so a cold host window has an EMPTY store and the frame title would be
 * the raw id. This route is a user-opened window (never startup work — R-5.5), so
 * its mount hydrates the list ONCE (the launcher's shipped pattern); the store
 * notifies `useInstalledApps()` and the title resolves the displayName.
 *
 * Spec #3564 ST-8 — the mount ALSO registers the installed-order population:
 * `useInstalledOrderPopulation()` hydrates the installed store and then runs ONE
 * `readInstalledOrderPopulation()` over the ONE population wire, so this
 * window's per-webview order-classification registry carries every installed
 * application's declared order surface. This window is the ACTIVE order host
 * while Fredo is hosted in an installed app (the companion's active-host gate
 * mounts the order filter here), so an installed-target run classifies its
 * declared risk (`changing` → the needs-confirmation dialog) instead of the
 * fail-closed `unknown`. One refresh and one population read per mount; no
 * polling, no timer, no module-load read.
 *
 * Invalid/absent id → the static `installed-app-host-unknown` card INSTEAD of
 * the frame.
 */
export const InstalledAppHost: React.FC = () => {
  const id = readInstalledAppHostId();
  const entries = useInstalledApps();
  // Spec #3564 ST-8 — called unconditionally (before the unknown-id early
  // return), beside `useInstalledApps()`. The hook's own mount hydrates the
  // installed store ONCE, then reads the settled population ONCE; it also
  // re-reads on store changes (its second trigger). One refresh per mount, no
  // polling and no timer — the #3502 ST-2-FIX-2 (F-1) property holds through
  // the hook's mount, so the route calls no store refresh itself.
  useInstalledOrderPopulation();
  const frameRef = useRef<HTMLIFrameElement | null>(null);

  // Spec #3564 ST-2 — install the host-to-frame relay global the backend eval
  // statements call (`theme_push.rs`, `beacon.rs`), keyed on the app id. The
  // returned cleanup deletes the global and clears the pending queue on unmount
  // (the host window reload re-creates the iframe and re-installs the relay). On
  // the unknown-id fallback there is no frame: the relay is installed with a
  // null iframe, so an eval is a harmless `false` and never throws.
  useEffect(() => {
    return installInstalledAppHostRelay(frameRef.current, installedAppOrigin());
  }, [id]);

  if (!id) {
    return <InstalledAppHostUnknown />;
  }

  const listed = entries.find((entry) => entry.id === id);
  const displayName = listed && listed.displayName.trim().length > 0 ? listed.displayName : id;

  return (
    <Box
      data-testid={INSTALLED_APP_HOST_ROOT_TESTID}
      data-app-id={id}
      bg="bg.canvas"
      style={{ position: 'fixed', inset: 0, overflow: 'hidden' }}
    >
      <iframe
        ref={frameRef}
        data-testid={INSTALLED_APP_FRAME_TESTID}
        src={installedAppDocumentUrl(id)}
        title={displayName}
        style={{
          position: 'fixed',
          inset: 0,
          width: '100vw',
          height: '100vh',
          border: 0,
          display: 'block',
        }}
      />
    </Box>
  );
};

InstalledAppHost.displayName = 'InstalledAppHost';
