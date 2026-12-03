/**
 * Shared FREDO avatar — the ONE canonical brand mascot for every surface.
 *
 * Spec #3210 hard cut-over: the hand-authored SVG render path is DELETED. This
 * component now renders the shipped game-ready character through the injected
 * three.js renderer seam (`three/avatarRenderer.ts`), with `AvatarPoster` as the
 * pre-load / unavailable fallback. There is exactly ONE render path — the
 * poster+canvas shell — and no second (SVG) implementation.
 *
 * ## The shell (one probe surface, stable across poster/live)
 *
 * ```
 * <div class="fredo-avatar" data-avatar-render="poster|live"
 *      data-avatar-clip="<applied clip>"      (live only)
 *      data-avatar-motion="play|still"
 *      data-avatar-body-color="#rrggbb"       (live only)
 *      aria-hidden="true" style="width:160px;height:160px;position:relative">
 *   <span data-avatar-poster-layer />          (always mounted; hidden while live)
 *   <canvas data-avatar-canvas />              (mounted only on a WebGL2-capable host)
 * </div>
 * ```
 *
 * ## What this component owns, and what it does NOT
 *
 * - It owns the reserved footprint (`AVATAR_SIZE`), the poster/live swap and the
 *   two live hooks mirrored from the mixer's ACTUAL state (`data-avatar-clip`,
 *   `data-avatar-body-color`) — never the requested values.
 * - It does NOT own whole-element motion. Idle bob/glow, the per-state wrapper
 *   motion, teleport shrink/fade and pointer parallax stay on the CONSUMER's
 *   wrapper (`fredoAvatarIdle.css`, `companion.css`, `useAvatarParallax.ts`);
 *   everything the renderer animates lives INSIDE the canvas (#2850). Since
 *   #3283 the wrapper keyframes are GATED on `data-avatar-anim`: they animate the
 *   poster / still / reduced-motion presentations and are off while the mixer is
 *   running, so exactly one animator owns whole-element motion at a time. The
 *   shell reports the applied source through `onRenderStatusChange`; it never
 *   writes the attribute itself.
 * - It does NOT read the engagement store. The Doom armour performance reaches the
 *   renderer as a plain `doomEngaged` boolean the CONSUMER passes in (plus the
 *   renderer's own palette read), so this shell imports nothing from that store and
 *   adds no Doom-specific DOM hook — the clip name in `data-avatar-clip` is the one
 *   observable.
 *
 * ## The poster is not a backdrop
 *
 * While the canvas is live the poster layer is `visibility: hidden` (mounted, so
 * its rect and the probe survive). A permanently painted poster behind a
 * transparent canvas would reveal an opaque standing `idle` figure through a
 * `teleport-out` dissolve. `AvatarPoster` owns that rule; this shell only feeds
 * it the phase.
 *
 * ## Why `capable` is component state
 *
 * The capability probe is a host property (`probeAvatar3d()`), so it is read
 * once per mount. Under jsdom the global `WebGL2RenderingContext` does not exist,
 * the probe returns false BEFORE any `getContext` call, no canvas is mounted and
 * every suite exercises the PRODUCTION poster path (U-1).
 */

import React, { useEffect, useRef, useState, type CSSProperties } from 'react';

import { useReducedMotion } from '../../hooks/useReducedMotion';
import {
  resolveAvatarAnimationSource,
  type AvatarAnimationSource,
} from './avatarAnimationSource';
import type { AvatarMotion } from './avatarClips';
import { AVATAR_POSTER_HANDOFF_MS, AvatarPoster, type AvatarPosterPhase } from './AvatarPoster';
import { loadAvatarAsset, type AvatarAsset } from './avatarAsset';
import { AVATAR_SIZE, AVATAR_SIZE_ASPECT, type FredoAvatarSize } from './fredoAvatarSizes';
import type { FredoAvatarState } from './fredoAvatarStates';
import { probeAvatar3d } from './three/avatarCapability';
import { useAvatarRenderer, type AvatarRenderMode } from './useAvatarRenderer';
// Wrapper motion (the shipped idle bob + accent glow + per-state desktop motion)
// is NOT an expression overlay — it stays byte-identical and its import stays.
import './fredoAvatarIdle.css';

export type { FredoAvatarState } from './fredoAvatarStates';

/**
 * #3283 ST-2 — the shell's APPLIED render status, reported to the consumer so the
 * consumer can own the `data-avatar-anim` wrapper attribute (whole-element motion
 * belongs to the consumer, #2850 — the shell never writes it).
 */
export interface FredoAvatarRenderReport {
  /** `'poster'` until the first frame of the asset is actually painted. */
  readonly render: AvatarRenderMode;
  /** `'play'` loops the mixer; `'still'` holds one frame (reduced motion / held `talk`). */
  readonly motion: AvatarMotion;
  /** `'renderer'` iff `render === 'live' && motion === 'play'`; else `'css'`. */
  readonly animationSource: AvatarAnimationSource;
}

export interface FredoAvatarProps {
  /**
   * `home` → 160×160 (the square launcher seat); `sm` → 80×100 (the away
   * overlay); `md` → 132×165 (component-only). Each box comes from `AVATAR_SIZE`.
   */
  size: FredoAvatarSize;
  /** Resolved display state — the clip the renderer plays. Default `idle`. */
  state?: FredoAvatarState;
  /** Gates `talk`: held at its first frame while the assistant is not streaming. */
  streaming?: boolean;
  /**
   * Whether the Doom armour performance is engaged. The consumer reads the
   * engagement store and passes a plain boolean — this shell stays store-free.
   */
  doomEngaged?: boolean;
  /** Passthrough class for the avatar root. */
  className?: string;
  /**
   * NEW (#3283 ST-2), optional: the shell's APPLIED render status. Fires on mount
   * and whenever `render` or `motion` changes — never per frame, never on a state
   * change while both are stable. Consumers MUST pass a stable (`useCallback`)
   * handler; the report is a pure function of (render, motion).
   */
  onRenderStatusChange?: (report: FredoAvatarRenderReport) => void;
}

export const FredoAvatar: React.FC<FredoAvatarProps> = ({
  size,
  state = 'idle',
  streaming = false,
  doomEngaged = false,
  className,
  onRenderStatusChange,
}) => {
  const { width, height } = AVATAR_SIZE[size];
  // Spec #3284 R8 — the DECLARED aspect of the box this size paints (1:1 for the
  // square Home seat, 1014:1264 for the portrait overlay), handed to the renderer so
  // an unmeasurable canvas is framed at the seat's own ratio instead of a frozen 0.8.
  const declaredAspect = AVATAR_SIZE_ASPECT[size];
  const reducedMotion = useReducedMotion();

  // A host capability, not a per-render decision: read once per mount.
  const [capable] = useState(() => probeAvatar3d());
  const [asset, setAsset] = useState<AvatarAsset | null>(null);
  // `setCanvas` is a stable callback ref (a state setter never changes identity),
  // so React calls it only on mount/unmount — never on every render.
  const [canvas, setCanvas] = useState<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!capable) return undefined;

    let cancelled = false;
    loadAvatarAsset()
      .then((next) => {
        if (!cancelled) setAsset(next);
      })
      .catch(() => {
        // The poster is the fallback for this mount; `loadAvatarAsset` forgets a
        // failure so a later mount may retry. Never a retry storm.
      });

    return () => {
      cancelled = true;
    };
  }, [capable]);

  const status = useAvatarRenderer({
    canvas,
    asset,
    state,
    streaming,
    enabled: capable,
    doomEngaged,
    declaredAspect: declaredAspect.width / declaredAspect.height,
  });
  const live = status.render === 'live';

  // The poster -> live handoff is an opacity-only 150 ms crossfade; under reduced
  // motion every render boundary is instant. `handoff` is true only for that
  // window, so the poster can stop being painted afterwards.
  const [handoff, setHandoff] = useState(false);
  useEffect(() => {
    if (!live || reducedMotion) {
      setHandoff(false);
      return undefined;
    }

    setHandoff(true);
    const timer = window.setTimeout(() => setHandoff(false), AVATAR_POSTER_HANDOFF_MS);
    return () => window.clearTimeout(timer);
  }, [live, reducedMotion]);

  const posterPhase: AvatarPosterPhase = !live ? 'poster' : handoff ? 'handoff' : 'live';

  // #3283 ST-2 — publish the APPLIED source. The consumer owns the wrapper
  // attribute (`data-avatar-anim`); the shell only reports. Guarded on the last
  // reported (render, motion) pair so an unstable handler identity can never
  // re-fire the report into a consumer state write (#523 re-render-loop class).
  const lastReportedPair = useRef<string | null>(null);
  const animationSource = resolveAvatarAnimationSource(status.render, status.motion);
  useEffect(() => {
    const pair = `${status.render}|${status.motion}`;
    if (lastReportedPair.current === pair) return;
    lastReportedPair.current = pair;
    onRenderStatusChange?.({
      render: status.render,
      motion: status.motion,
      animationSource,
    });
  }, [status.render, status.motion, animationSource, onRenderStatusChange]);

  const rootStyle: CSSProperties = {
    position: 'relative',
    width,
    height,
  };

  const canvasStyle: CSSProperties = {
    position: 'absolute',
    inset: 0,
    width: '100%',
    height: '100%',
    display: 'block',
    pointerEvents: 'none',
    opacity: live ? 1 : 0,
    transition: handoff ? `opacity ${AVATAR_POSTER_HANDOFF_MS}ms linear` : 'none',
  };

  return (
    <div
      className={className ? `fredo-avatar ${className}` : 'fredo-avatar'}
      data-avatar-render={status.render}
      data-avatar-clip={live && status.clip ? status.clip : undefined}
      data-avatar-motion={status.motion}
      data-avatar-body-color={live && status.bodyColor ? status.bodyColor : undefined}
      aria-hidden="true"
      style={rootStyle}
    >
      <AvatarPoster phase={posterPhase} />
      {capable ? <canvas ref={setCanvas} data-avatar-canvas="" style={canvasStyle} /> : null}
    </div>
  );
};
