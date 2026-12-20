/**
 * Launcher → third-party apps (Spec #3147, ST-6; UI/UX §3.2; Spec #3503, ST-3).
 *
 * The launcher's THIRD-PARTY band: the second half of AC3's one app inventory.
 * It is a **sibling** of the in-build app grid — not inside it, not a gridcell,
 * not part of `showableFeatures` — and it contributes **no verb, no place and no
 * stroke**: third-party apps are ordinary focusable buttons outside Fredo's
 * declared navigation surface, so arrow keys never move into them and the grid's
 * keyboard contract is untouched.
 *
 * # The band reads the ONE projection (Spec #3503, R-3.1)
 *
 * The rows are the third-party slice of `buildAppInventory` — never a second
 * model — so every entry carries its `sourceClass`, its composed accessible name
 * and its own `AppSourceClassBadge`, and the order is the projection's
 * (third-party by id ascending). The class is painted AND spoken: the tile's
 * `aria-label` masks its subtree, so `appInventoryAccessibleName` composes
 * `"<displayName>, third-party app"` (development clause retained third).
 *
 * # Absence, not an empty container (§5)
 *
 * With nothing installed (or when the query filters everything out, or when every
 * installed application is turned off — Spec #3144) the section renders
 * **nothing** — no heading, no box. A user with no openable third-party apps is
 * not taught about a shelf that has nothing on it.
 *
 * # "own window" (§8(iii))
 *
 * Every entry's secondary line names its version and the literal words
 * `own window`, in uppercase `fg.subtle`. This is the non-colour carrier of the
 * accepted v1 limitation, placed exactly where the user is about to click — the
 * one place they might otherwise expect the app to appear inside Fredo.
 *
 * # Open refused (§3.2)
 *
 * `integrity_mismatch`, `integrity_record_corrupt`, `id_not_installed` and
 * `id_is_installed_app` all refuse **before any window exists**, so the failure
 * has no child document to live in. It is therefore reported here, directly
 * below the entries, and it is not sticky — the next activation attempt clears it.
 *
 * # Third-party insecurity gate (Spec #3463)
 *
 * Both levers — the tile's open and "Send Fredo over this app" — share ONE
 * `attemptOpen(entry, intent)` path, which routes through the ONE
 * `openAppEntry(entry)` dispatcher (Spec #3503, R-3.4). The first call carries no
 * acknowledgement: on `'acknowledgement_required'` the shared
 * `ThirdPartyWarningDialog` opens naming the application and NO window is built.
 * Only an explicit acknowledge retries through the dispatcher with
 * `{ acknowledge: true }`; a decline / Escape / backdrop renders the visible
 * `launcher-installed-app-open-declined` `role="alert"` strip. The binding +
 * `companion-teleport` emit run ONLY after an `'opened'` outcome — never on a
 * decline, a refusal, or an unacknowledged open.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Box, chakra, HStack, Icon, Text } from '@chakra-ui/react';
import { LuPackageOpen, LuShieldAlert } from 'react-icons/lu';

import { tint } from '../../../../shared/utils/colorTint';
import { installedAppErrorFrom } from '../../../../shared/installed-apps/client';
import { InstalledAppModeBadge } from '../../../../shared/installed-apps/InstalledAppModeBadge';
import { InstalledAppOpenRefusal } from '../../../../shared/installed-apps/RefusalBlocks';
import { refreshInstalledApps } from '../../../../shared/installed-apps/store';
import {
  ThirdPartyWarningDialog,
  THIRD_PARTY_OPEN_DECLINED_SENTENCE,
} from '../../../../shared/installed-apps/ThirdPartyWarningDialog';
import { useInstalledApps } from '../../../../shared/installed-apps/useInstalledApps';
import {
  AppSourceClassBadge,
} from '../../../../shared/app-inventory/AppSourceClassBadge';
import {
  appInventoryAccessibleName,
  buildAppInventory,
  openAppEntry,
} from '../../../../shared/app-inventory/appInventory';
import type { AppInventoryEntry } from '../../../../shared/app-inventory/appInventory';
import { folderRefusalCopy } from '../../../../shared/installed-apps/refusals';
import type {
  AppOrigin,
  InstalledAppEntry,
  InstalledAppError,
} from '../../../../shared/installed-apps/types';
// Spec #3383 ST-4 — the user-facing "send Fredo over" lever addresses the SHIPPED
// `companion-teleport` channel to the app's `installed-<id>` label. The binding
// record + the clamp default are the SAME ONE implementation the Ctrl+right-click
// gesture uses (never a second teleport path).
import { IS_TAURI, recordTeleportBinding } from '../../../../shared/components/companion/CompanionEntity';

/**
 * The section's decorative heading (the region's `aria-label` is the accessible
 * name). Spec #3503 ST-3 (SWEEP-1): the band holds exactly the third-party class
 * (each installed package + each valid addon app), so the retired
 * `| INSTALLED APPS` spelling becomes `| THIRD-PARTY APPS`.
 */
export const INSTALLED_APPS_HEADING = '| THIRD-PARTY APPS';

/** The region's accessible name — the same class the heading names (Spec #3503 ST-3). */
export const INSTALLED_APPS_REGION_LABEL = 'Third-party apps';

/** The non-colour carrier of the v1 "not an in-window panel" limitation. */
export const OWN_WINDOW_LABEL = 'own window';

/**
 * The user-facing lever's VISIBLE text (Spec #3383 ST-4). It is a text-bearing
 * control, never icon-only.
 */
export const SEND_FREDO_OVER_TEXT = 'Send Fredo over';

/**
 * The lever's ACCESSIBLE name (Spec #3383 ST-4). The installed-app row's own
 * `aria-label` masks its subtree, so this control is a SIBLING of that row (never
 * nested) and carries its own name — the visible text alone would be too terse to
 * say WHICH app it sends Fredo over.
 */
export const SEND_FREDO_OVER_ACCESSIBLE_NAME = 'send Fredo over this app';

/**
 * RETIRED by Spec #3503 ST-3 (G-412): `installedAppEntryAccessibleName` composed
 * this entry's accessible name for the third-party band. It is SUPERSEDED by
 * `appInventoryAccessibleName` (`shared/app-inventory/appInventory.ts`), which
 * composes the SAME development clause as its third element and additionally
 * carries the class clause the band now needs. Two helpers composing one name is
 * the duplicate-source window, so the replacement landed WITH the retirement —
 * there is no second composer here any more.
 *
 * The composed form is `"<displayName>, third-party app"`, or
 * `"<displayName>, third-party app, development build"` for a development build.
 * The PAINTED chip still says `Development` (capitalised, for cross-surface
 * uniformity) while the SPOKEN form is `development build` in lower case,
 * because an accessible name is a spoken sentence and some screen readers spell
 * out a mid-name capital. A comma separates name and qualifiers (a bare `—` is
 * read as "dash" by several engines, and parentheses are elided).
 */

/**
 * The query filter — drops turned-off applications (Spec #3144), then matches
 * `displayName` only, case-insensitive substring (the grid's own rule).
 *
 * A `disabled` application cannot be opened, so offering it here would be a
 * dead button. A `failing` application STAYS listed (its own window renders the
 * failure + Retry — architect §5: hiding it would be "silently absent").
 */
export function filterInstalledApps(
  entries: readonly InstalledAppEntry[],
  query: string,
): readonly InstalledAppEntry[] {
  const openable = entries.filter((entry) => entry.state !== 'disabled');
  const needle = query.trim().toLowerCase();
  if (!needle) return openable;
  return openable.filter((entry) => entry.displayName.toLowerCase().includes(needle));
}

export interface LauncherInstalledAppsSectionProps {
  /** The launcher's live query — the SAME source the grid filters from. */
  query: string;
}

/** Which launcher lever opened the third-party warning gate (Spec #3463). */
type LauncherOpenIntent = 'open' | 'send-over';

interface PendingAck {
  /** The ONE inventory entry (`shared/app-inventory`) — never a bare row. */
  entry: AppInventoryEntry;
  intent: LauncherOpenIntent;
}

export const LauncherInstalledAppsSection: React.FC<LauncherInstalledAppsSectionProps> = ({
  query,
}) => {
  const entries = useInstalledApps();
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [openError, setOpenError] = useState<
    { readonly error: InstalledAppError; readonly origin?: AppOrigin } | null
  >(null);
  // Spec #3463 — the pending acknowledgement target and the visible decline strip.
  const [pendingAck, setPendingAck] = useState<PendingAck | null>(null);
  const [acknowledging, setAcknowledging] = useState(false);
  const [openDeclined, setOpenDeclined] = useState(false);

  // The section appears when the launcher engages, so this is a user action —
  // never startup work (R-5.5). A `[]` dependency: the store notifies on its own.
  useEffect(() => {
    void refreshInstalledApps();
  }, []);

  /**
   * Spec #3383 ST-4 — the "send Fredo over this app" effect.
   *
   * It FIRST ensures the app's own window is live (the ONE dispatcher focuses an
   * already-open one) — there is no window to host Fredo otherwise — and then
   * addresses the SHIPPED `companion-teleport` channel to that app's
   * `installed-<id>` label. The destination window's own `companion-teleport`
   * listener mounts the companion there (Spec #3502: the `installed-<id>` window
   * is the Fredo-bundle host route that frames the third-party document, and
   * nothing of Fredo's is injected into that document). The binding record is the
   * same AC-3 write the Ctrl+right-click gesture makes, so the host owns exactly
   * one record of where Fredo was sent.
   *
   * Spec #3463: invoked ONLY after an `'opened'` outcome (the first call when the
   * app was already acknowledged, or the acknowledged retry) — never on a
   * decline, a refusal, or an unacknowledged open.
   */
  const sendFredoOver = useCallback((entry: AppInventoryEntry) => {
    const toWindow = `installed-${entry.id}`;
    // The default landing point (the shipped composer-teleport default): the
    // destination window mounts the companion from `companion-teleport` at this
    // initial seat.
    const landing = { x: window.innerWidth - 24, y: window.innerHeight - 24 };
    void recordTeleportBinding(toWindow, landing).catch((error) => {
      console.warn('[companion] send-over binding record failed', error);
    });
    if (IS_TAURI) {
      void import('@tauri-apps/api/event')
        .then(({ emit }) => {
          emit('companion-teleport', { toWindow, x: landing.x, y: landing.y });
        })
        .catch((error) => {
          console.warn('[companion] send-over teleport broadcast failed', error);
        });
    }
  }, []);

  /**
   * The ONE open path both levers share (Spec #3463, UI/UX flow B; Spec #3503
   * ST-3 — R-3.4 routes it through the ONE `openAppEntry` dispatcher).
   *
   * The first call carries NO acknowledgement. `'acknowledgement_required'`
   * opens the warning dialog and performs no open/binding/teleport; `'opened'`
   * keeps the shipped behaviour; a rejection renders the existing refusal block
   * and never opens the dialog.
   */
  const attemptOpen = useCallback(
    async (entry: AppInventoryEntry, intent: LauncherOpenIntent) => {
      if (openingId !== null) return;
      // Not sticky: the previous attempt's refusal/decline is cleared by the next attempt.
      setOpenError(null);
      setOpenDeclined(false);
      setOpeningId(entry.id);
      try {
        const outcome = await openAppEntry(entry);
        if (outcome === 'acknowledgement_required') {
          setPendingAck({ entry, intent });
          return;
        }
        // Fail closed: only an explicit `'opened'` outcome continues to the
        // send-over binding/teleport; no other value ever reaches it.
        if (outcome === 'opened' && intent === 'send-over') {
          sendFredoOver(entry);
        }
      } catch (rejection) {
        // Spec #3503 R-2.4b — the STALE entry's source rides with the refusal, so
        // the block can render the FOLDER-context sentence for a vanished folder.
        setOpenError({ error: installedAppErrorFrom(rejection), origin: entry.origin });
      } finally {
        setOpeningId(null);
      }
    },
    [openingId, sendFredoOver],
  );

  /** Explicit acknowledge: retry with `acknowledge: true` and continue only on `opened`. */
  const handleWarningAcknowledge = useCallback(async () => {
    const pending = pendingAck;
    if (pending === null || acknowledging) return;
    const { entry, intent } = pending;
    setAcknowledging(true);
    setOpeningId(entry.id);
    setOpenError(null);
    try {
      const outcome = await openAppEntry(entry, { acknowledge: true });
      if (outcome !== 'opened') {
        // Defensive edge: the gate is still unsatisfied (or an unexpected
        // outcome). Keep the dialog open, idle; perform no open/binding/teleport.
        setAcknowledging(false);
        setOpeningId(null);
        return;
      }
      setPendingAck(null);
      setAcknowledging(false);
      setOpeningId(null);
      setOpenDeclined(false);
      if (intent === 'send-over') sendFredoOver(entry);
    } catch (rejection) {
      setPendingAck(null);
      setAcknowledging(false);
      setOpeningId(null);
      setOpenError({ error: installedAppErrorFrom(rejection), origin: entry.origin });
    }
  }, [acknowledging, pendingAck, sendFredoOver]);

  /** Decline / Escape / backdrop: nothing opens, nothing binds, nothing teleports. */
  const handleWarningDecline = useCallback(() => {
    if (pendingAck === null || acknowledging) return;
    setPendingAck(null);
    setAcknowledging(false);
    setOpeningId(null);
    setOpenDeclined(true);
  }, [acknowledging, pendingAck]);

  // The ONE app inventory (Spec #3503 ST-3): the third-party band of the shared
  // projection. The band reads the projection — never a second model — so its
  // order is the projection's (third-party by id ascending), and every entry
  // carries its class.
  const inventory = useMemo(
    () => buildAppInventory([], filterInstalledApps(entries, query)),
    [entries, query],
  );

  // An entries list that empties while the dialog is open unmounts the dialog
  // and drops the pending intent — no binding, no teleport (Spec #3463).
  useEffect(() => {
    if (inventory.length === 0) {
      setPendingAck(null);
      setAcknowledging(false);
    }
  }, [inventory.length]);

  // An all-filtered-out query (or an empty registry) is an ABSENCE, never an empty
  // `| THIRD-PARTY APPS` box — and with no entries there is no row for the refusal
  // to sit under. The refusal state itself is not lost: it clears on the next
  // activation attempt and cannot be produced without a click on an entry.
  if (inventory.length === 0) return null;

  return (
    <Box
      role="region"
      aria-label={INSTALLED_APPS_REGION_LABEL}
      data-testid="launcher-installed-apps-section"
      width="100%"
      display="flex"
      flexDirection="column"
      gap={3}
    >
      <Text
        as="div"
        aria-hidden="true"
        color="fg.muted"
        fontSize="11px"
        textTransform="uppercase"
        letterSpacing="0.05em"
      >
        {INSTALLED_APPS_HEADING}
      </Text>

      <Box display="flex" flexWrap="wrap" gap={3} width="100%">
        {inventory.map((entry) => {
          // The authoritative row for the third-party class. `buildAppInventory`
          // always supplies it for a `third-party` entry, so this is a total
          // narrowing, never a fallback.
          const app = entry.thirdParty;
          if (app === undefined) return null;
          return (
          <Box
            key={entry.id}
            // Spec #3383 ST-4 — the per-entry wrapper is a ROW: the lever is a
            // SIBLING of the tile (never nested — a button inside a button would
            // swallow the tile's open click) and stretches to the tile's height.
            display="flex"
            alignItems="stretch"
            gap={1}
          >
            <chakra.button
              type="button"
              data-testid="launcher-installed-app"
              data-app-id={entry.id}
              // The mode as its own attribute (separate from the painted chip and
              // from the lifecycle state).
              data-app-mode={app.mode}
              // The SPOKEN carrier: an `aria-label` masks the subtree, so BOTH the
              // mode mark and the source CLASS must ride in the name (Spec #3503
              // R-3.1/R-3.4 — the badge is the only class carrier on a tile).
              aria-label={appInventoryAccessibleName(entry)}
              aria-busy={openingId === entry.id ? 'true' : undefined}
              disabled={openingId !== null}
              onClick={() => void attemptOpen(entry, 'open')}
              display="flex"
              alignItems="center"
              gap={2.5}
              textAlign="left"
              // G-274: the ONLY per-entry clamp; the name is the sole ellipsizing child.
              maxWidth="200px"
              paddingX={3}
              paddingY={2}
              borderRadius="8px"
              borderWidth="1px"
              borderStyle="solid"
              cursor="pointer"
              bg="var(--card-bg)"
              borderColor="var(--border-color)"
              color="var(--text-primary)"
              transition="background-color 0.15s ease, border-color 0.15s ease, transform 0.15s ease"
              _hover={{ bg: tint('var(--accent-primary)', 14) }}
              _active={{ transform: 'translateY(1px)' }}
              _disabled={{ cursor: 'default', opacity: 0.7 }}
              css={{
                '&:focus-visible': {
                  outline: '2px solid var(--accent-primary)',
                  outlineOffset: '2px',
                },
              }}
            >
              <Box as="span" display="flex" flexShrink={0} aria-hidden="true">
                <Icon as={LuPackageOpen} boxSize="20px" color="var(--accent-primary)" />
              </Box>
              <Box display="flex" flexDirection="column" minWidth={0}>
                {/* The ONE ellipsizing child (G-274). */}
                <Text fontSize="12px" lineHeight="tight" lineClamp={1} color="fg.default">
                  {app.displayName}
                </Text>
                {/* Non-colour limitation label — exempt from the clamp (G-274). */}
                <Text fontSize="10px" color="fg.subtle" textTransform="uppercase" letterSpacing="0.04em">
                  {app.version} · {OWN_WINDOW_LABEL}
                </Text>
                {/* The class label + the mode chip (Spec #3503 ST-3 / Spec #3241) —
                    the SAME renderers as the grid band, so neither word can drift. A
                    released entry renders NO mode node; the row is reserved on every
                    entry so the shelf's wrap grid never goes ragged. */}
                <Box minHeight="16px" display="flex" alignItems="center" gap={1}>
                  <AppSourceClassBadge sourceClass={entry.sourceClass} />
                  <InstalledAppModeBadge
                    mode={app.mode}
                    testId="launcher-installed-app-mode"
                    size="shelf"
                  />
                </Box>
              </Box>
            </chakra.button>

            {/* Spec #3383 ST-4 — the "send Fredo over this app" lever. A SIBLING of
                the tile (the tile's `aria-label` masks its subtree, so nesting would
                erase this control's name). Text-bearing, never icon-only; it reuses
                the tile's own chrome pair verbatim (no new token, no new motion). */}
            <chakra.button
              type="button"
              data-testid="launcher-installed-app-send-over"
              data-app-id={entry.id}
              aria-label={SEND_FREDO_OVER_ACCESSIBLE_NAME}
              aria-busy={openingId === entry.id ? 'true' : undefined}
              disabled={openingId !== null}
              onClick={() => void attemptOpen(entry, 'send-over')}
              display="flex"
              alignItems="center"
              justifyContent="center"
              minWidth="44px"
              minHeight="44px"
              paddingX={3}
              paddingY={2}
              borderRadius="8px"
              borderWidth="1px"
              borderStyle="solid"
              cursor="pointer"
              bg="var(--card-bg)"
              borderColor="var(--border-color)"
              color="var(--text-primary)"
              fontSize="12px"
              transition="background-color 0.15s ease, border-color 0.15s ease, transform 0.15s ease"
              _hover={{ bg: tint('var(--accent-primary)', 14) }}
              _active={{ transform: 'translateY(1px)' }}
              _disabled={{ cursor: 'default', opacity: 0.7 }}
              css={{
                '&:focus-visible': {
                  outline: '2px solid var(--accent-primary)',
                  outlineOffset: '2px',
                },
              }}
            >
              <Text as="span" lineClamp={1}>{SEND_FREDO_OVER_TEXT}</Text>
            </chakra.button>
          </Box>
          );
        })}
      </Box>

      {/* Below the entries, never sticky — the code names which app failed via its
          row immediately above (§3.2). */}
      {openError !== null ? (
        <InstalledAppOpenRefusal
          code={openError.error.code}
          detail={openError.error.detail}
          // R-2.4b — the FOLDER-context sentence when the clicked entry was
          // folder-sourced; a registry entry keeps the shipped install-tier one.
          reasonText={
            openError.origin === 'addon-folder' ? folderRefusalCopy(openError.error.code) : undefined
          }
        />
      ) : null}

      {/* Spec #3463 — the visible decline verdict (role=alert). Not a refusal
          code: a decline is the user's choice, never a failed command. */}
      {openDeclined ? (
        <Box
          data-testid="launcher-installed-app-open-declined"
          role="alert"
          bg={tint('var(--status-warning)', 10)}
          borderWidth="1px"
          borderStyle="solid"
          borderColor="border.default"
          borderRadius="md"
          px={3}
          py={2.5}
        >
          <HStack align="flex-start" gap={2}>
            <Icon
              as={LuShieldAlert}
              boxSize="4"
              color="var(--status-warning)"
              aria-hidden="true"
              flexShrink={0}
              mt="0.5"
            />
            <Text fontSize="sm" color="fg.default" lineHeight="short">
              {THIRD_PARTY_OPEN_DECLINED_SENTENCE}
            </Text>
          </HStack>
        </Box>
      ) : null}

      {/* Spec #3463 — the shared third-party insecurity warning gate (open
          context; the body names the application). Rendered only while an
          unacknowledged open is pending; an empty entries list unmounts it. */}
      <ThirdPartyWarningDialog
        open={pendingAck !== null}
        context="open"
        appName={pendingAck?.entry.displayName}
        busy={acknowledging}
        onAcknowledge={() => void handleWarningAcknowledge()}
        onDecline={handleWarningDecline}
      />
    </Box>
  );
};
