import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useCompanion } from '../../contexts/CompanionContext';
import {
  ANIM_DURATION,
  CompanionEntity,
  IS_TAURI,
  computeTeleportTarget,
  getActiveCompanionEntity,
  recordTeleportBinding,
} from './CompanionEntity';
import { AVATAR_SM } from '../fredo-avatar';
import {
  COMPANION_OVERLAY_WINDOW_LABEL,
  isCompanionOverlayWindow,
  isTeleportDestinationLabel,
  readHostingWebviewId,
} from '../../window-system/windowIdentity';
import { subscribeCompanionComposerOpen } from '../../companion/composerBridge';
import { adapterBridge } from '../../utils/adapterBridge';
import { readCompanionAppRefs } from '../../installed-apps/companionTargetRefs';
// Spec #3293 ST-3 round 3 (P-4) — the installed registry is a PER-WEBVIEW mirror,
// so the window that renders a binding must refresh it or the bound app's display
// name does not resolve (the raw id renders and the refusal sentence lies).
import { refreshInstalledApps } from '../../installed-apps/store';
import { boundInstanceGoneReply } from '../../app-intelligibility/boundTargetCopy';
import type { CompanionBinding } from '../../app-intelligibility/companionBinding';
// Spec #3383 ST-3R-4 — the overlay's surface report: the ONE production caller of
// `companion_overlay_ready` (the paint gate + measured box + presence the host
// needs, and the proof this window's teleport listener is armed).
import {
  readOverlayComposerOpen,
  readOverlaySurfaceBox,
  reportOverlaySurface,
} from '../../../applications/companion-overlay/overlaySurfaceReport';
import {
  COMPANION_BINDING_CHANGED_EVENT,
  COMPANION_BINDING_LOST_EVENT,
  hydrateCompanionBinding,
} from '../../companion/companionBindingStore';
import type {
  CompanionBindingChangedPayload,
  CompanionBindingLostPayload,
} from '../../companion/companionBindingStore';
// Spec #3465 ST-4 — the order skill listener is mounted ONCE per webview by the
// ACTIVE companion host (this file), gated by `isActiveCompanionHost` below, so
// the hosting application window dispatches orders in its own placement/flight
// store (and `Home.tsx` no longer mounts a second listener in `main`).
import { useOrderSkillDispatch } from '../../order/useOrderSkillDispatch';

/**
 * Spec #3465 ST-4 — the ONE active-host predicate for the order skill listener.
 *
 * Exactly ONE webview is the order host at a time:
 *   - the home window (`main`) while Fredo is HOME (`!isAway`);
 *   - the destination window while Fredo is HOSTED there
 *     (`isAway && isInThisWindow && !isAutoHidden`).
 * Every other window (a second `app-*` window, the overlay, `main` while away)
 * returns false, so the `llm-skill-call` listener is never registered twice.
 */
export interface ActiveCompanionHostInput {
  readonly windowLabel: string;
  readonly isAway: boolean;
  readonly isInThisWindow: boolean;
  readonly isAutoHidden: boolean;
}

export function isActiveCompanionHost(input: ActiveCompanionHostInput): boolean {
  const { windowLabel, isAway, isInThisWindow, isAutoHidden } = input;
  if (windowLabel === 'main') return !isAway;
  return isAway && isInThisWindow && !isAutoHidden;
}

/**
 * The shipped `useOrderSkillDispatch` hook's mount point: an inert element
 * rendered only while this webview is the active companion host, so the hook's
 * own effect owns the listener registration/unregistration (unchanged hook,
 * unchanged dispatcher/gate/executors).
 */
function OrderSkillHost(): null {
  useOrderSkillDispatch();
  return null;
}

/** The default landing point for a composer request when Fredo is not hosted here. */
function defaultComposerTeleportPoint(): { x: number; y: number } {
  return computeTeleportTarget(window.innerWidth - 24, window.innerHeight - 24);
}

// ── Component ────────────────────────────────────────────────────────────────

export const FredoCompanion: React.FC = () => {
  const {
    state, confirmAutoReturn, setHosting, markAway, notifyInteraction, teleport,
    openComposer, closeComposer,
  } = useCompanion();
  const { isAway, isAutoHidden, isAutoReturning, position } = state;

  // The interactive body lives in CompanionEntity. The host keeps every
  // window-level concern exactly once per window (never per surface): the
  // cross-window `companion-teleport` listener, the Ctrl+right-click gesture
  // handler, the auto-return settle, and the hosting report — driving whichever
  // entity surface is currently active through the module-scoped registry
  // (`getActiveCompanionEntity`). At home that is the launcher SEAT; while away
  // it is this host's OVERLAY.
  const isInThisWindowRef = useRef(readHostingWebviewId() === 'main');
  const [isInThisWindow, setIsInThisWindow] = useState(readHostingWebviewId() === 'main');
  // #3120 (rework) ST-2 — the ONE hosting predicate (R-3.12), mirrored into a ref
  // so the bridge subscription never re-registers on a presence change.
  const hostedHereRef = useRef(false);
  hostedHereRef.current = isAway && isInThisWindow && !isAutoHidden;
  // Pending teleport-in destination — applied once the overlay becomes active
  const pendingTeleportInRef = useRef<{ x: number; y: number } | null>(null);
  // Bumped on every cross-window arrival so the arrive effect fires even when
  // `isInThisWindow` was already true (rapid leave→return within one settle).
  const [arrivalSeq, setArrivalSeq] = useState(0);
  // Spec #3383 ST-3R-4 — the overlay's report reads the auto-hidden state from a
  // ref so the `ResizeObserver` callback (created once per effect run) always sees
  // the CURRENT value without re-creating the observer.
  const isAutoHiddenRef = useRef(isAutoHidden);
  isAutoHiddenRef.current = isAutoHidden;
  // The `companion-teleport` listener's registration promise. The surface report
  // must wait for it: the report is the host's proof the listener is armed, so a
  // report that lands first would let the host emit the arrival into a window that
  // cannot receive it.
  const teleportListenerArmedRef = useRef<Promise<void> | null>(null);
  // Spec #3465 ST-3-R2 — the live `isAway` mirrored into a ref for the
  // binding-loss listener (registered once in a `[]` effect): a bound hosting
  // window closing while Fredo is AWAY here must drive the return-home settle and
  // queue the ONE notice for the home-seat entity; already-home keeps the direct
  // `surfaceNotice` path.
  const isAwayRef = useRef(isAway);
  isAwayRef.current = isAway;
  // The queued loss sentence, drained exactly once by the effect below when the
  // home-seat entity registers after the state commit. Cleared on delivery so a
  // StrictMode replay or a repeat event cannot deliver it twice.
  const pendingLossNoticeRef = useRef<string | null>(null);

  // Auto-return settle timer (distinct from the teleport sequence timer):
  // observed from `isAutoReturning`, cleared on cancel/unmount.
  const autoReturnTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // #2853 ST-2 / #2870 ST-2b: report host identity to the context so ONLY the
  // webview that currently displays the companion arms the host-owned idle
  // auto-return timer. Hosting now also requires Fredo to be AWAY from the home
  // seat, so the #2853 timer arms only for an out Fredo (never while he sits at
  // the seat).
  useEffect(() => { setHosting(isAway && isInThisWindow); }, [isAway, isInThisWindow, setHosting]);

  // Spec #3465 ST-3-R1(b) — destination ownership clears on EVERY away→false
  // transition (auto-return `confirmAutoReturn`, `SET_VISIBLE`, a remote
  // `SYNC_PRESENCE` idle-settle/show). Leaving `isInThisWindowRef`/`isInThisWindow`
  // stale made the NEXT `companion-teleport` to this window take the same-window
  // `teleportTo`/direct-`teleport()` branch instead of the cross-window arrival
  // branch, so a second arrival mounted `idle` and skipped `teleport-in`.
  const wasAwayRef = useRef(isAway);
  useEffect(() => {
    if (wasAwayRef.current && !isAway) {
      isInThisWindowRef.current = false;
      setIsInThisWindow(false);
    }
    wasAwayRef.current = isAway;
  }, [isAway]);

  // #3120 (rework) ST-2 / ST-2-R4 — a composer open request (command-bar `Ask`,
  // keyboard) is handled in exactly ONE of two ways, and never both:
  //   - ALREADY HOSTED → open the box in place; no teleport, no arrival bump.
  //   - NOT HOSTED → queue the teleport to the default point; the OPEN is owned by
  //     the destination OVERLAY's settle effect (keyed on `teleportSeq`), so the
  //     `TELEPORT` reset can never discard the requested open.
  useEffect(() => {
    return subscribeCompanionComposerOpen(() => {
      if (hostedHereRef.current) {
        openComposer();
        return;
      }
      // Spec #3465 ST-3 — the self-teleport names THIS window's own label, so
      // the apps-only rule refuses it at a non-destination window (home `main`,
      // the overlay): no state change, no away mount.
      if (!isTeleportDestinationLabel(readHostingWebviewId())) return;
      const dest = defaultComposerTeleportPoint();
      isInThisWindowRef.current = true;
      pendingTeleportInRef.current = dest;
      teleport(dest.x, dest.y);
      setIsInThisWindow(true);
      setArrivalSeq((n) => n + 1);
    });
  }, [teleport, openComposer]);

  // Leaving this window (or an auto-hide) closes the instruction box; the next
  // arrival settle re-opens it.
  useEffect(() => {
    if (!isInThisWindow || isAutoHidden) closeComposer();
  }, [isInThisWindow, isAutoHidden, closeComposer]);

  // Once this window becomes active (cross-window arrival), fire the queued
  // teleport-in. Keyed on `arrivalSeq` (not `isInThisWindow`) so a return leg
  // whose state was already true still plays the in motion; the overlay mounts in
  // this commit and registers its handle before the host's effect runs (child
  // passive effects run first), so `getActiveCompanionEntity()` is the overlay.
  useEffect(() => {
    if (!pendingTeleportInRef.current) return;
    const dest = pendingTeleportInRef.current;
    pendingTeleportInRef.current = null;
    getActiveCompanionEntity()?.arrive(dest);
  }, [arrivalSeq]);

  // Cross-window teleport via Tauri global events.
  // #3120 (rework) ST-2-R5b — the `listen` promise resolves AFTER React's
  // StrictMode cleanup (which runs synchronously during the mount replay), so a
  // `cancelled` gate is REQUIRED on both sides of the async boundary (the same
  // shipped idiom as `CompanionContext.tsx:568-587`): bail BEFORE calling
  // `listen` if we were already cleaned up, and if the cleanup lands while
  // `listen` is in flight, immediately call the resolved unlisten. Without it a
  // StrictMode remount leaks a second `companion-teleport` listener → every emit
  // dispatches `teleportTo` twice (two 450 ms timers per gesture).
  useEffect(() => {
    if (!IS_TAURI) return;
    let unlisten: (() => void) | null = null;
    let cancelled = false;

    const armed = import('@tauri-apps/api/event').then(({ listen }) => {
      if (cancelled) return;
      return listen<{ toWindow: string; x: number; y: number }>('companion-teleport', (ev) => {
        const { toWindow, x, y } = ev.payload;
        // Spec #3465 ST-3 / ST-3-R5 — the apps-only destination predicate is the
        // USER teleport-destination rule: `main` (home), blank and unknown labels
        // stay inert here — no teleport, no markAway, no presence or hosting
        // change; Fredo stays where he is. The host's single internal arrival
        // token `companion-overlay` (`announce_arrival` in
        // `companion_overlay.rs`) is the ONE non-destination token admitted, so
        // the overlay window mounts the companion from its own arrival and a
        // hosting window runs its leave branch. `isTeleportDestinationLabel`
        // itself is unchanged (false for `companion-overlay` and `main`).
        if (
          !isTeleportDestinationLabel(toWindow) &&
          toWindow !== COMPANION_OVERLAY_WINDOW_LABEL
        ) {
          return;
        }

        if (toWindow === readHostingWebviewId()) {
          if (isInThisWindowRef.current) {
            // Same-window teleport: the active entity (seat at home, overlay when
            // away) plays out → in at the clicked point. No entity mounted (e.g.
            // a window with no surface yet) → settle directly on the context.
            const entity = getActiveCompanionEntity();
            if (entity) entity.teleportTo({ x, y });
            else teleport(x, y);
          } else {
            // Cross-window arrival: mark Fredo AWAY + set the landing position
            // NOW so the overlay is eligible to mount at the landing point (ST-2b
            // gates it on `isAway`); the queued teleport-in then fires via the
            // effect. `teleport` also broadcasts the away presence — this window is
            // the authoritative destination.
            //
            // Spec #3502 ST-2-FIX-1 (F-6 / S-4) — the DESTINATION owns its own
            // coordinate space: the payload's `{x, y}` is a point in the EMITTER's
            // window (the launcher computes it from `main`'s 1920×1017 viewport, the
            // Ctrl+right-click gesture from its own window), so it is clamped into
            // THIS window's viewport before queuing/teleporting. The ONE clamp is
            // `computeTeleportTarget` with the away-overlay box `AVATAR_SM` (80×80),
            // treating the payload point as the avatar CENTER — the same rule the
            // gesture's emitter applies, so an already-clamped point is unchanged
            // (idempotent: the green-green control).
            isInThisWindowRef.current = true;
            const landing = computeTeleportTarget(
              x + AVATAR_SM.width / 2,
              y + AVATAR_SM.height / 2,
              AVATAR_SM,
            );
            pendingTeleportInRef.current = landing;
            teleport(landing.x, landing.y);
            setIsInThisWindow(true);
            setArrivalSeq((n) => n + 1);
          }
        } else if (isInThisWindowRef.current) {
          // Companion is leaving this window.
          isInThisWindowRef.current = false;
          const entity = getActiveCompanionEntity();
          if (entity?.surface === 'overlay') {
            // Away overlay: play the out motion, then hide on the preserved
            // settle (the overlay stays mounted through the out via the ref gate).
            entity.leaveWindow(() => setIsInThisWindow(false));
          } else {
            // Home seat (or no entity): the seat belongs to the launcher, not
            // this host, so `markAway` drops it immediately and there is no
            // overlay out-motion to await — settle this window synchronously
            // (never two Fredos, and `isAway && isInThisWindow` can not leave the
            // host idle timer armed).
            markAway();
            setIsInThisWindow(false);
          }
        }
      }).then(fn => {
        if (cancelled) { fn(); return; }
        unlisten = fn;
      });
    });
    // The surface report awaits THIS promise (ST-3R-4): the listener is armed
    // exactly when it settles.
    teleportListenerArmedRef.current = armed.then(() => undefined);

    return () => {
      cancelled = true;
      unlisten?.();
      unlisten = null;
    };
  }, [markAway, teleport]);

  // Spec #3383 ST-3R-4 / ST-3R-7 — the overlay's surface report: the ONE
  // production caller of `companion_overlay_ready`. It runs only AFTER the
  // `companion-teleport` listener above has resolved (the report is the host's
  // proof the listener is armed, so the host may then deliver the re-addressed
  // arrival), and it re-reports when the CONTENT changes:
  //
  //   - a `ResizeObserver` on the PARTS the box is derived from (the avatar, the
  //     composer card, the reply/game card) — not `document.body`, whose box is
  //     the window and therefore never changes when a `position: fixed` part
  //     opens (the F-3 defect);
  //   - a `MutationObserver` on the body for a part MOUNT/UNMOUNT (composer
  //     open/close, reply appear/disappear, TicTacToe) and for a REQUESTED-size
  //     change (`data-composer-box` / `data-reply-box`);
  //   - the `isAutoHidden` dependency (a transparent, contentless window still
  //     blocks clicks over the third-party app, so the host must hide it).
  //
  // Reads are rAF-coalesced and DEDUPED by the last sent
  // `{width, height, present, composerOpen}`, so a mutation storm (streaming
  // text) produces one invoke per real change, never one per mutation. Every
  // invoke is caught and logged — never an unhandled rejection (G-584).
  useEffect(() => {
    if (!IS_TAURI || !isCompanionOverlayWindow()) return;
    let cancelled = false;
    let frame: number | null = null;
    let resizeObserver: ResizeObserver | null = null;
    let mutationObserver: MutationObserver | null = null;
    let lastSent: string | null = null;

    const parts = (): HTMLElement[] => {
      const found = document.querySelectorAll<HTMLElement>(
        '.fredo-companion-avatar, [data-testid="fredo-companion-composer"], ' +
          '[data-testid="fredo-reply-surface"], [data-testid="fredo-game-bubble"]',
      );
      return Array.from(found);
    };

    /** Re-target the part observer: a part that mounted/unmounted changes the box. */
    const observeParts = () => {
      if (!resizeObserver) return;
      resizeObserver.disconnect();
      for (const part of parts()) resizeObserver.observe(part);
    };

    const send = () => {
      frame = null;
      if (cancelled) return;
      const present = !isAutoHiddenRef.current;
      const { width, height } = readOverlaySurfaceBox();
      const composerOpen = readOverlayComposerOpen();
      const key = `${width}x${height}|${present}|${composerOpen}`;
      if (key === lastSent) return; // dedupe: one invoke per real change
      lastSent = key;
      void reportOverlaySurface(present);
    };

    const schedule = () => {
      if (cancelled || frame !== null) return;
      frame = requestAnimationFrame(() => {
        observeParts();
        send();
      });
    };

    const armed = teleportListenerArmedRef.current ?? Promise.resolve();
    void armed.then(() => {
      if (cancelled) return;
      if (typeof ResizeObserver !== 'undefined') {
        resizeObserver = new ResizeObserver(() => schedule());
        observeParts();
      }
      if (typeof MutationObserver !== 'undefined') {
        mutationObserver = new MutationObserver(() => schedule());
        mutationObserver.observe(document.body, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ['data-composer-box', 'data-reply-box'],
        });
      }
      // The FIRST report is immediate (the paint gate); later ones are coalesced.
      send();
    });
    return () => {
      cancelled = true;
      if (frame !== null) cancelAnimationFrame(frame);
      resizeObserver?.disconnect();
      mutationObserver?.disconnect();
    };
  }, [isAutoHidden]);

  // ── Spec #3293 ST-2 — the per-webview mirror of the host-owned binding ──────
  // The HOST owns the binding (`applications/companion_binding`); this window
  // mirrors it. The mount seed (`companion_binding_get`) covers a window that
  // opened AFTER the binding was recorded; `companion-binding:changed` keeps the
  // mirror current; a LOSS raises the ONE loss sentence on whichever surface is
  // hosting Fredo. This effect NEVER writes the binding — the store's hydration is
  // host-driven, and no presence/auto-return path touches it (R-3.3).
  useEffect(() => {
    if (!IS_TAURI) return;
    let cancelled = false;
    let offChanged: (() => void) | null = null;
    let offLost: (() => void) | null = null;

    void (async () => {
      try {
        const seed = await adapterBridge.invoke<{ binding: CompanionBinding | null }>(
          'companion_binding_get',
        );
        if (cancelled) return;
        hydrateCompanionBinding(seed?.binding ?? null);
        // Spec #3293 ST-3 round 3 (P-4) — a NON-NULL binding hydrates in EVERY
        // webview, but the installed registry is a per-webview mirror populated by
        // only two surfaces. Refresh it here so the bound app's display name resolves
        // in THIS window (the badge renders `bound to <displayName>`, never the raw
        // id). `void` — it never rejects (the store catches internally). Never on the
        // submit path (the round-2 bounded-await invariant) and no host broadcast.
        if ((seed?.binding ?? null) !== null) void refreshInstalledApps();

        const changed = await adapterBridge.listen<CompanionBindingChangedPayload>(
          COMPANION_BINDING_CHANGED_EVENT,
          (payload) => {
            if (!payload) return;
            const next = payload.binding ?? null;
            hydrateCompanionBinding(next);
            // Spec #3293 ST-3 round 3 (P-4) — same refresh whenever a non-null
            // binding arrives, so a binding written by a teleport in ANOTHER window
            // still resolves its display name here.
            if (next !== null) void refreshInstalledApps();
          },
        );
        if (cancelled) {
          changed();
          return;
        }
        offChanged = changed;

        const lost = await adapterBridge.listen<CompanionBindingLostPayload>(
          COMPANION_BINDING_LOST_EVENT,
          (payload) => {
            if (!payload) return;
            // ONE fault, ONE sentence (G-505): the shipped loss copy, naming the
            // app — never the raw window label.
            const appName =
              readCompanionAppRefs().find((app) => app.id === payload.binding.appId)?.name ?? '';
            const notice = boundInstanceGoneReply(appName);
            if (readHostingWebviewId() === 'main' && isAwayRef.current) {
              // Spec #3465 ST-3-R2 — closing the bound hosting window while Fredo
              // is hosted there: the closing webview was the only presence emitter,
              // so the home window never learned he was back. Drive the SHIPPED
              // return-home settle (`confirmAutoReturn`: local `isAway:false`, then
              // the `companion-presence {reason:'idle-settle', autoHidden:true,
              // away:false}` broadcast) — never a teleport — and queue the ONE
              // notice for the home-seat entity to drain once it mounts.
              pendingLossNoticeRef.current = notice;
              confirmAutoReturn();
              return;
            }
            // Already home (F-9): the seat entity is mounted, deliver immediately.
            getActiveCompanionEntity()?.surfaceNotice(notice);
          },
        );
        if (cancelled) {
          lost();
          return;
        }
        offLost = lost;
      } catch {
        // A window without the binding commands (an older host) simply mirrors
        // nothing: the composer then reads "no binding", which claims nothing.
      }
    })();

    return () => {
      cancelled = true;
      offChanged?.();
      offLost?.();
    };
  }, []);

  // Spec #3465 ST-3-R2 — drain the queued loss sentence to the home-seat entity
  // once it has mounted after the return-home state commit. `isAway` is the
  // dependency so the effect runs on the return-home commit; the seat's own
  // registration effect runs in the same commit before this host's (the launcher
  // subtree precedes FredoCompanion). The ref is cleared BEFORE the delivery
  // call, so a StrictMode replay of this effect or a repeat loss event can never
  // deliver the sentence twice.
  useEffect(() => {
    const pending = pendingLossNoticeRef.current;
    if (pending === null) return;
    const entity = getActiveCompanionEntity();
    if (!entity) return;
    pendingLossNoticeRef.current = null;
    entity.surfaceNotice(pending);
  }, [isAway]);

  // ── Idle auto-return (host-initiated, distinct from teleport) ──────────────
  // The context requests the return when the host idle timer fires. Play the
  // existing teleport-out leave motion, then settle to hidden after the
  // preserved +50 ms gap and let the provider broadcast the global presence.
  // NOT startTeleportOut — that path re-enters via startTeleportIn.
  useEffect(() => {
    if (!isAutoReturning) return;
    getActiveCompanionEntity()?.playLeave();
    autoReturnTimerRef.current = setTimeout(() => {
      autoReturnTimerRef.current = null;
      confirmAutoReturn();
    }, ANIM_DURATION['teleport-out'] + 50);
    return () => {
      if (autoReturnTimerRef.current) {
        clearTimeout(autoReturnTimerRef.current);
        autoReturnTimerRef.current = null;
      }
    };
  }, [isAutoReturning, confirmAutoReturn]);

  // Ctrl+right-click — teleport companion to THIS window at clicked position.
  // The gesture handler is registered exactly once per window; it dispatches to
  // the active entity surface. When NO entity is mounted in this window (e.g.
  // Fredo sits at the main-window seat and the gesture fires in the terminal
  // window), the host dispatches the request itself so the cross-window hand-off
  // still starts — the clamp uses the declared away-overlay `AVATAR_SM` box.
  const handleMouseDown = useCallback((e: MouseEvent) => {
    if (e.button !== 2 || !e.ctrlKey) return;
    // Spec #3383 ST-4 — the companion overlay holds no `core:event:allow-emit`
    // grant, so the Ctrl+right-click teleport gesture does not exist there: it
    // must not fire at all (no binding record, no emit, no rejection).
    if (isCompanionOverlayWindow()) return;
    // Spec #3465 ST-3 — apps-only teleport: only an application window is a
    // destination. In the home window (`main`) the gesture is inert — no
    // binding record, no emit and no local teleport; Fredo stays where he is.
    if (!isTeleportDestinationLabel(readHostingWebviewId())) return;
    e.preventDefault();
    const entity = getActiveCompanionEntity();
    if (entity) {
      entity.requestTeleport(e.clientX, e.clientY);
      return;
    }
    // #2853 ST-3: a teleport request is a companion interaction — reset the idle timer.
    notifyInteraction();
    const target = computeTeleportTarget(e.clientX, e.clientY);
    if (IS_TAURI) {
      // Spec #3293 ST-2 (AC-3) — with NO entity mounted in this window (Fredo is
      // hosted elsewhere) this host is still the DESTINATION the payload names, so
      // it records the binding for the clamped landing point. Same ONE
      // implementation as the entity path, so the gesture and the record agree.
      const size = AVATAR_SM;
      void recordTeleportBinding(readHostingWebviewId(), {
        x: target.x + size.width / 2,
        y: target.y + size.height / 2,
      }).catch(() => {
        // The teleport itself must still run (the binding record is best-effort at
        // the gesture; a refusal is surfaced where an entity can render it).
      });
      // Broadcast to all webview windows (including this one) — the destination
      // arrival / source leave both run in the `companion-teleport` listener.
      import('@tauri-apps/api/event')
        .then(({ emit }) => {
          emit('companion-teleport', { toWindow: readHostingWebviewId(), x: target.x, y: target.y });
        })
        .catch((error) => {
          // A transport refusal is LOGGED, never an unhandled rejection: the
          // gesture already ran, and the binding record above carries the typed
          // outcome the reply surface would name.
          console.warn('[companion] teleport broadcast failed', error);
        });
    } else {
      // Dev mode: no entity to animate — settle the context directly.
      isInThisWindowRef.current = true;
      setIsInThisWindow(true);
      teleport(target.x, target.y);
    }
  }, [notifyInteraction, teleport]);

  const handleContextMenu = useCallback((e: MouseEvent) => {
    if (e.ctrlKey) e.preventDefault();
  }, []);

  useEffect(() => {
    window.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('contextmenu', handleContextMenu);
    return () => {
      window.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('contextmenu', handleContextMenu);
    };
  }, [handleMouseDown, handleContextMenu]);

  useEffect(() => () => {
    if (autoReturnTimerRef.current) clearTimeout(autoReturnTimerRef.current);
  }, []);

  // #2870 ST-2b / ST-2c: the overlay is the AWAY representation only. It renders
  // when Fredo is away AND this window is the active destination. The gate reads
  // the synchronous `isInThisWindowRef` (not the state) so a same-tick `away` —
  // the local `markAway` on a cross-window leave, or the destination's
  // `companion-presence {away:true}` broadcast — can never re-mount an overlay in
  // the LEAVING window while its out motion is still playing. The state stays true
  // through the leave motion (so the out animation completes); the ref clears
  // immediately. At home the launcher renders the seat.
  const overlayActive = isAway && isInThisWindowRef.current && !isAutoHidden;

  // Spec #3465 ST-4 — the order skill listener mounts ONCE per webview from here,
  // behind the single active-host gate: `main` while Fredo is home, the hosting
  // destination window while he is away. The hosted window's own placement
  // (`readWindowAppId()`/frames → `placeFredo`), its app surface/executors and
  // its module-scoped `orderFlight` (which the away composer subscribes to) are
  // all in this webview — so the ticker renders on an in-flight order.
  const orderHostActive = isActiveCompanionHost({
    windowLabel: readHostingWebviewId(),
    isAway,
    isInThisWindow,
    isAutoHidden,
  });

  return (
    <>
      {orderHostActive ? <OrderSkillHost /> : null}
      {overlayActive ? (
        <CompanionEntity
          surface="overlay"
          x={position.x}
          y={position.y}
        />
      ) : null}
    </>
  );
};
