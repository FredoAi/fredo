/**
 * Spec #3350 ST-7 — the ONE copy source per bound-target refusal (G-505).
 *
 * # The rule these sentences obey
 *
 * A refusal may only describe the fault the mechanism can actually distinguish,
 * and only that fault's own surface. The bound-target faults are genuinely
 * different from each other and from every sentence already shipped beside them:
 *
 *   - [`boundTargetPartialReply`] — the ADDRESS is incomplete. The app is known
 *     (the turn named it); what is missing is WHICH window of it. The sentence
 *     must therefore say the address is incomplete and must NOT claim the app is
 *     unknown or unavailable — the app may be perfectly readable, the key is just
 *     partial.
 *   - [`boundInstanceGoneReply`] — the ADDRESS was whole and the INSTANCE is
 *     gone. The sentence names the app as the lost target and says only that that
 *     window is gone. It must NOT say the app is "not installed"/"unknown", and
 *     it names NO raw window label (a `hostingId` like `installed-<uuid>` is not
 *     user-facing vocabulary).
 *   - [`teleportRefusalReply`] (Spec #3293 ST-2) — a TELEPORT was refused, so no
 *     binding was written and the PREVIOUS one still stands. This is a THIRD,
 *     distinct fault family: a refusal is NOT an invalidation. It must never claim
 *     the target was lost (that is the `boundInstanceGoneReply` fault), never claim
 *     the address is incomplete (that is the partial fault), and never render a raw
 *     window label. Each non-loss reason gets its OWN sentence, so the user can tell
 *     "that window is minimized" from "that window is closed" from "there was no app
 *     where you dropped me" from "I can't teleport home" (`homeDestination`, Spec
 *     #3465 ST-1 — home is not a teleport destination: the sentence says Fredo
 *     teleports only to other apps, cannot teleport home, and that the previous
 *     binding is unchanged; it never names the raw `main` label).
 *
 * # Why they cannot borrow each other's words (or the shipped sentences')
 *
 * `beaconUnavailable` (`I can't read <who>'s screen right now, …`),
 * `appNoDescriptionReply` (`<name> declares no description, …`) and
 * `appOpenUnknownReply` (`I couldn't find "<spoken>"`) each describe a DIFFERENT
 * fault. A partial key is not an unreadable screen, a missing description or an
 * unresolved name; a vanished instance is not an unknown app. Two faults sharing
 * one sentence is exactly what G-505 forbids, so the formatters here are pinned
 * character-for-character and asserted to differ from all three neighbours in
 * `__tests__/companionBinding.test.ts`.
 *
 * [`screenReadFaultReply`] (Spec #3293 round 2, ITEM 1) is the FIFTH family: the
 * turn's read/capture FAULTED (rejected, never settled, or threw before dispatch).
 * That is neither "unavailable" (`beaconUnavailable` says the app cannot be read
 * right now) nor a refusal — nothing was decided about the target, the reading
 * simply did not complete — so it gets its own sentence and its own pin.
 *
 * # The copy contract
 *
 * ASCII quote characters, the WHOLE bubble text (no prefix, no suffix), the app
 * name echoed trimmed, and a blank name falling back to `that app` (a resolved
 * binding always names its app, so the fallback is a belt, never a route).
 *
 * Pure text — no React, no theme values, no state.
 */
import type { TeleportRefusalReason } from '../companion/companionBindingStore';

/**
 * A blank app name must not produce a broken sentence ("I know you mean , but …").
 * A resolved binding always names its app, so this is a belt, not a route.
 *
 * Exported (Spec #3293 ST-2) so the composer's bound-scope badge imports the ONE
 * `that app` fallback instead of re-implementing it.
 */
export function appLabel(appName: string): string {
  const trimmed = appName.trim();
  return trimmed === '' ? 'that app' : trimmed;
}

/**
 * The bound address is PARTIAL — the app id is known, the window/instance is not.
 * Names the app and says only that the ADDRESS is incomplete; never that the app
 * is unknown or unavailable.
 */
export function boundTargetPartialReply(appName: string): string {
  return `I know you mean ${appLabel(appName)}, but the target is incomplete — I don't know which window of it. Open the window you mean and ask again.`;
}

/**
 * The bound INSTANCE is GONE. Names the app as the lost target and says only that
 * that window is gone; names no raw window label and never claims the app is
 * uninstalled or unknown.
 */
export function boundInstanceGoneReply(appName: string): string {
  return `The ${appLabel(appName)} window I was working in is gone. I won't switch to a different one — open it again and ask me again.`;
}

/**
 * A TELEPORT was REFUSED (Spec #3293 ST-2, AC-3/R-3.4).
 *
 * ONE user-observable sentence per NON-LOSS [`TeleportRefusalReason`], from a CLOSED
 * switch — a missing arm is a compile error, so the vocabulary can never ship a
 * reason with no sentence. A refusal is NOT an invalidation: every sentence below
 * says only what the host actually decided, and each says the PREVIOUS target still
 * stands (the binding is unchanged — R-3.6). No sentence names a raw window label,
 * and none is the loss sentence or the partial sentence (G-505: one fault, one
 * sentence).
 */
export function teleportRefusalReply(reason: TeleportRefusalReason): string {
  switch (reason) {
    case 'targetNotAddressable':
      return "There's no app where you dropped me, so I can't tell what to look at. Drop me on an app and ask again.";
    case 'unknownWindow':
      return "I don't know that window, so I haven't changed what I'm looking at.";
    case 'homeDestination':
      return "I only teleport to other apps — I can't teleport home. Nothing about what I'm working on changes.";
    case 'windowClosed':
      return "That window isn't open any more, so I haven't changed what I'm looking at.";
    case 'windowMinimized':
      return "That window is minimized, so I can't work in it. Restore it and ask me again.";
    case 'teleportInFlight':
      return "I'm already moving — give me a moment and ask again.";
    default: {
      // Exhaustiveness: a new refusal reason with no sentence is a compile error.
      const unhandled: never = reason;
      return unhandled;
    }
  }
}

/**
 * The RECEIPT's divergence sentence (Spec #3293 ST-3, AC-4/R-4.4).
 *
 * The settled turn's own grounded app DIFFERS from the app the target chip promised
 * — a read genuinely fell back. ONE sentence names the app the turn was ACTUALLY
 * grounded in, announced once per generation through the shipped single polite
 * region. It is a different fault from every refusal above: nothing was refused and
 * nothing was lost; the reply is simply about another app than the one promised.
 */
export function companionGroundedDivergenceReply(appName: string): string {
  return `I ended up reading a different app than I promised — this reply is about ${appLabel(appName)}.`;
}

/**
 * The turn's screen read/capture FAILED (Spec #3293 round 2, ITEM 1).
 *
 * The submit path's read or capture faulted — a rejected seam, a seam that never
 * settled, or any other pre-dispatch failure. This is a DIFFERENT fault from
 * `beaconUnavailable` ("I can't read … right now", the app is not readable) and
 * from every refusal above: the reading did not produce an answer at all, so the
 * sentence says the turn was not sent and that it can be retried. ONE fault, ONE
 * sentence (G-505) — and the turn is never a silent death (input cleared, empty
 * surface, no span).
 */
export function screenReadFaultReply(appName: string): string {
  return `I couldn't finish reading ${appLabel(appName)}'s screen, so I haven't sent that. Ask me again in a moment.`;
}
