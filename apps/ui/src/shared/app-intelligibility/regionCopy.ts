/**
 * Spec #3246 C1 — the ONE copy source per region fault (G-505).
 *
 * # The rule these sentences obey
 *
 * A refusal may only describe the fault the mechanism can actually distinguish,
 * and only that fault's own surface. The two faults here are genuinely
 * different and are never allowed to borrow each other's words:
 *
 *   - [`regionUnsupportedReply`] — the TIER (R-1.4). The placed app renders in
 *     its own `fredoapp://` webview, so no gesture in Fredo's window can reach
 *     it. The whole-app screen read still works there (Spec #3244), so the
 *     sentence must NOT claim the app cannot be read at all.
 *   - [`regionUnavailableReply`] — the ENVIRONMENT (R-3.2). The app is not
 *     mounted in this webview, or its webview does not hold focus. Those two
 *     causes collapse into ONE wire reason (`regionUnavailable`), so this copy
 *     is deliberately CAUSE-AGNOSTIC: it must not say "isn't open" (the app
 *     may be open and unfocused) and must not blame the capturer.
 *
 * The negotiated sentences are the plan's UI/UX §10 C-8 / C-9 verbatim — they
 * are pinned character-for-character in `__tests__/regionCopy.test.ts`, so a
 * reworded sentence reddens the pin rather than shipping (G-475).
 */

/**
 * A blank app name must not produce a broken sentence ("… .  runs in its own
 * window"). The fallbacks keep each sentence grammatical in its own position:
 * sentence-initial for the tier refusal, mid-sentence for the environment one.
 * A resolved placement always names its app, so this is a belt, not a route.
 */
function appLabel(appName: string, fallback: string): string {
  const trimmed = appName.trim();
  return trimmed === '' ? fallback : trimmed;
}

/**
 * R-1.4 — the placed app runs in a separate webview, so a region of it cannot
 * be pointed at from Fredo's own window. Names the tier, and explicitly keeps
 * the whole-app read alive (C-8).
 */
export function regionUnsupportedReply(appName: string): string {
  const app = appLabel(appName, 'That app');
  return `Areas only work in apps open inside Fredo's window. ${app} runs in its own window, so I can't read a part of it.`;
}

/**
 * R-3.2 — no region can be taken right now: the app is not mounted in this
 * window, or it is not in front of Fredo. Cause-agnostic on purpose (both
 * causes collapse into `regionUnavailable`), and it refuses to guess at what is
 * underneath instead of capturing blind (C-9).
 */
export function regionUnavailableReply(appName: string): string {
  const app = appLabel(appName, 'that app');
  return `I can't take an area of ${app} right now — it has to be open and in front of me in this window. I won't guess at what's underneath.`;
}
