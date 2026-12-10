/**
 * Spec #3244 — the app-intelligibility module (ST-1, the sole creator).
 *
 * The ONE seam that turns an application's declared description into a resolved
 * `AppDescription`, or the typed `noDescription` failure. Later capsules
 * (ST-3/ST-4/ST-6) add their own files to this module (the capture seam, the
 * screen-outline projector, the measurement surface) and re-export them here —
 * no other stream re-declares this module.
 */

export {
  locateAppDescriptionSource,
  resolveAppDescription,
} from './description';
export type {
  AppDescription,
  AppDescriptionOrigin,
  AppDescriptionResolution,
  AppDescriptionSource,
  AppIntelligibilityFailure,
} from './description';

// Spec #3244 ST-4 — the screen-outline projector (the injected pair's DOM leg).
// ONE added re-export line; the module itself is ST-1's and nothing else here
// changes.
export * from './screenOutline';

// Spec #3290 ST-1 — the structured leg (the app's own component snapshot, or the
// retained DOM projection for a region turn) and the pair that carries it beside
// the unchanged screenshot member.
export * from './screenSnapshot';

// Spec #3244 ST-6 — the screen-read measurement surface (AC-4). ONE added
// re-export line; the module itself is ST-1's and nothing else here changes.
export * from './measurement';

// Spec #3350 ST-6 — the installed-tier OUTLINE read pair is RETIRED: the
// installed tier is read through the capability-scoped agent-snapshot channel
// (`../app-agent`'s `readInstalledAppSnapshot`), which ST-5 re-pointed the
// composition onto. There is deliberately NO re-export of the retired module: a
// second read transport beside the shipped one is the accumulation #3290 exists
// to remove, and the absence is pinned by
// `.opencode/tests/app-intelligibility/scripts/outline-pair-retirement.mjs`.
