/**
 * #3283 ST-2 — who owns whole-element motion for the currently mounted avatar.
 *
 * The avatar has TWO animators: the mixer inside the canvas and the CSS keyframes
 * on the consumer's motion wrapper. They are keyed on the SAME resolved state, so
 * every mood that has both a keyframe and a clip was animated twice (a wrapper
 * transform/filter AND the mixer pose) — the defect this module exists to end.
 *
 * The fix is a GATE, never a deletion: the wrapper keyframes remain the ONLY
 * animator of the poster / still / reduced-motion presentations (a still image
 * cannot move itself), and they are switched off only while the renderer is
 * actually mixing frames. `data-avatar-anim` on the wrapper is that switch.
 *
 * The rule is one pure function of the shell's APPLIED status:
 *
 *   `render === 'live' && motion === 'play'` → `'renderer'`
 *   everything else                          → `'css'`
 *
 * `still` on a live canvas (`talk` while the assistant is not streaming) is a
 * `css` surface: the canvas is frozen, so its state keyframe (the talk pulse) is
 * load-bearing, not dead code. The poster path, the reduced-motion path and a
 * host without WebGL2 are all `css` for the same reason.
 */

import type { AvatarMotion } from './avatarClips';
import type { AvatarRenderMode } from './useAvatarRenderer';

/** Who owns whole-element motion for the currently mounted avatar. */
export type AvatarAnimationSource = 'renderer' | 'css';

/**
 * The attribute the CONSUMER puts on its motion wrapper — both
 * `.fredo-companion-avatar` (seat + away overlay) and `.fredo-avatar-idle` (the
 * companion-OFF mascot). Deliberately NEVER on the `[data-avatar-render]` root:
 * the root is the shell's own probe surface, and a motion-source attribute there
 * would create a second authority for a fact the consumer owns (#2850).
 */
export const AVATAR_ANIMATION_SOURCE_ATTRIBUTE = 'data-avatar-anim' as const;

/**
 * `renderer` iff the shell is drawing mixed 3D frames; `css` everywhere else
 * (poster render, still motion, reduced motion).
 */
export function resolveAvatarAnimationSource(
  render: AvatarRenderMode,
  motion: AvatarMotion,
): AvatarAnimationSource {
  return render === 'live' && motion === 'play' ? 'renderer' : 'css';
}
