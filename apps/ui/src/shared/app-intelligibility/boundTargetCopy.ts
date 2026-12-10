/**
 * Spec #3350 ST-7 — the ONE copy source per bound-target refusal (G-505).
 *
 * # The rule these sentences obey
 *
 * A refusal may only describe the fault the mechanism can actually distinguish,
 * and only that fault's own surface. The two bound-target faults are genuinely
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
 *
 * # Why they cannot borrow each other's words (or the shipped sentences')
 *
 * `beaconUnavailable` (`I can't read <who>'s screen right now, …`),
 * `appNoDescriptionReply` (`<name> declares no description, …`) and
 * `appOpenUnknownReply` (`I couldn't find "<spoken>"`) each describe a DIFFERENT
 * fault. A partial key is not an unreadable screen, a missing description or an
 * unresolved name; a vanished instance is not an unknown app. Two faults sharing
 * one sentence is exactly what G-505 forbids, so the two formatters here are
 * pinned character-for-character and asserted to differ from all three neighbours
 * in `__tests__/companionBinding.test.ts`.
 *
 * # The copy contract
 *
 * ASCII quote characters, the WHOLE bubble text (no prefix, no suffix), the app
 * name echoed trimmed, and a blank name falling back to `that app` (a resolved
 * binding always names its app, so the fallback is a belt, never a route).
 *
 * Pure text — no React, no theme values, no state.
 */

/**
 * A blank app name must not produce a broken sentence ("I know you mean , but …").
 * A resolved binding always names its app, so this is a belt, not a route.
 */
function appLabel(appName: string): string {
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
