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
 * Spec #3246 C3 EXTENDS this module with the affordance's own sentences
 * (UI/UX §10 C-1…C-7) for the same reason: the toggle, the frame label, the
 * badge, the commit/clear/cancel/too-small announcements and the entry sentence
 * are each ONE string from ONE place. Two modules holding a sentence a user can
 * see is how a label and the behaviour that backs it drift apart (G-475).
 *
 * The negotiated sentences are the plan's UI/UX §10 C-8 / C-9 verbatim — they
 * are pinned character-for-character in `__tests__/regionCopy.test.ts`, so a
 * reworded sentence reddens the pin rather than shipping (G-475).
 */

import { MIN_REGION_SIDE_PX } from './regionSelection';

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

/* ── The affordance's own sentences (UI/UX §10 C-1…C-7) ────────────────────── */

/**
 * C-1 — the control's OWN effect: it enters point mode. Never "read part of the
 * screen", which would claim the read happens on press (it happens at submit).
 */
export const REGION_TOGGLE_COPY = 'Point at an area';

/** C-1 — the icon-only Clear control's accessible name (G-423). */
export const REGION_CLEAR_LABEL = 'Clear the selected area';

/**
 * The instruction the surface's `aria-describedby` points at. It discloses the
 * pointer-only limitation honestly: it asks for a drag and names the cancel key,
 * and deliberately promises no key-based rectangle builder (§6).
 */
export const REGION_SELECTION_INSTRUCTION = 'Drag over the part you mean. Escape cancels.';

/** `240 × 180` — CSS px, rounded for paint (the exact value stays unrounded in the store). */
export function regionSizeLabel(width: number, height: number): string {
  return `${Math.round(width)} × ${Math.round(height)}`;
}

/** C-3 — the frame label: the AREA and the app whose frame it was clamped to. */
export function regionSelectionLabel(appName: string, width: number, height: number): string {
  return `Area in ${appLabel(appName, 'this app')} · ${regionSizeLabel(width, height)}`;
}

/** C-2 — announced AFTER the surface mounts (never when no mode was entered). */
export function regionPointingEntryAnnouncement(appName: string): string {
  return `Pointing at an area in ${appLabel(appName, 'this app')}. ${REGION_SELECTION_INSTRUCTION}`;
}

/** C-4 — the commit announcement: the area, the app, and both input modalities. */
export function regionCommittedAnnouncement(appName: string, width: number, height: number): string {
  return `Area selected: ${Math.round(width)} by ${Math.round(height)} pixels in ${appLabel(appName, 'this app')}. Type or say your instruction, then send.`;
}

/**
 * C-5 — the Clear control's effect, and ONLY that: the next instruction is for
 * the whole app. Clearing the area cancels nothing, so it must not say it did.
 */
export function regionClearedAnnouncement(appName: string): string {
  return `Area cleared. The next instruction is for all of ${appLabel(appName, 'this app')}.`;
}

/**
 * C-7 — cancel: the attachment is unchanged, so "Nothing changed." is true iff
 * cancel really did not drop an attached area (it does not — C3 never clears on
 * a cancel).
 */
export function regionCancelAnnouncement(): string {
  return 'Pointing cancelled. Nothing changed.';
}

/**
 * C-6 — the too-small refusal. `{n}` is INTERPOLATED from `MIN_REGION_SIDE_PX`,
 * never typed, so this sentence cannot drift from the guard that refuses it.
 */
export function regionTooSmallReply(): string {
  return `That area is too small. Drag at least ${MIN_REGION_SIDE_PX} by ${MIN_REGION_SIDE_PX} pixels.`;
}
