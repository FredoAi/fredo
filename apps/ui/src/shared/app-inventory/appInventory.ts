/**
 * appInventory — the ONE app inventory projection and the ONE open path
 * (Spec #3503, AC3; UI/UX §"Surface 2", §"The source-class label").
 *
 * # Why this module exists
 *
 * AC3's "one app inventory" cannot exist in the backend: the in-build class is
 * only a registry of React components (`applications/applicationRegistry.ts`),
 * while the third-party class is a host listing (`installed_apps_list`). The two
 * models meet NOWHERE today. This module is the ONE place they meet — a pure
 * projection that merges both classes into one labelled list, plus the ONE
 * dispatcher every entry activation goes through.
 *
 * # The projection is pure and total
 *
 * `buildAppInventory` invents no member and drops none: its output set is the
 * union of its two operands. Order is IN-BUILD FIRST (registration order,
 * deduped by id) then third-party by id ascending. An in-build id can never be
 * produced twice (the registry is deduped at its own boundary,
 * `dedupeByApplicationId`), and a third-party id can never collide with an
 * in-build id (the reserved set is refused at discovery, R-3.2); the defensive
 * dedupe keeps the in-build class and is a belt.
 *
 * # The class rides in the NAME, not only the paint
 *
 * Both launcher tiles are `aria-label`-named elements whose `aria-label`
 * REPLACES the subtree's accessible name, so a painted badge is never announced.
 * `appInventoryAccessibleName` therefore composes the class clause into the
 * name; the development clause is retained THIRD in order
 * (`"<name>, third-party app, development build"`). This helper SUPERSEDES the
 * shipped `installedAppEntryAccessibleName` (retired in the same landing — two
 * helpers composing one name is the duplicate-source window).
 *
 * # The ONE open path
 *
 * `openAppEntry` is the ONE dispatcher: an `in-build` entry goes to the host's
 * own app host, a third-party entry through the shipped acknowledgement flow
 * (`openInstalledApp` + `ThirdPartyWarningDialog`). The two BACKEND window
 * classes are deliberately NOT unified (unifying them would move the capability
 * boundary — an in-build app renders Fredo's own bundle with the built-in
 * command surface, while a third-party app opens in its `installed-<id>` host
 * window, which loads the same Fredo bundle at the host route and frames the
 * third-party `fredoapp` document cross-origin; that window holds the ordered
 * eight-entry named companion-host permission set the framed document shares,
 * and everything outside that named set stays ACL-refused).
 *
 * The in-build arm takes an OPTIONAL host from the caller: the launcher supplies
 * its shipped presentation-aware opener, so a user's `same-window` preference is
 * not regressed; with no host supplied the arm falls back to the host's own
 * window (`openAppInOwnWindow`, the plan's §E contract). The call is made
 * SYNCHRONOUSLY (before any `await`) when a host is supplied, because the
 * launcher's Enter/click path is synchronous by shipped contract.
 */

import type { FredoApplicationClass } from '../classes/FredoApplicationClass';
import type { InstalledAppEntry, AppOrigin, AppSourceClass } from '../installed-apps/types';
import { openInstalledApp } from '../installed-apps/client';
import { openAppInOwnWindow } from '../window-system/appWindows';

/** The two painted words, single-sourced so the two bands cannot drift. */
export const SOURCE_CLASS_TOKENS: Record<AppSourceClass, string> = {
  'in-build': 'In-build',
  'third-party': 'Third-party',
};

/** The class clause composed into an entry's accessible name. */
const SOURCE_CLASS_NAME_CLAUSE: Record<AppSourceClass, string> = {
  'in-build': 'in-build app',
  'third-party': 'third-party app',
};

/** The shipped development clause, retained THIRD in the composed name. */
const DEVELOPMENT_NAME_CLAUSE = 'development build';

/**
 * One entry of the ONE app inventory — the union shape both classes project to.
 *
 * `origin` is present iff `sourceClass === 'third-party'` (an ABSENT key on an
 * in-build entry, never `null`); `thirdParty`/`inBuild` carry the authoritative
 * source object for the entry's class, so a consumer never re-derives it.
 */
export interface AppInventoryEntry {
  readonly id: string;
  readonly displayName: string;
  readonly sourceClass: AppSourceClass;
  /** Present iff `sourceClass === 'third-party'`. */
  readonly origin?: AppOrigin;
  /** The authoritative listed row — present iff `sourceClass === 'third-party'`. */
  readonly thirdParty?: InstalledAppEntry;
  /** The registered class — present iff `sourceClass === 'in-build'`. */
  readonly inBuild?: FredoApplicationClass;
}

/** The outcome of activating an inventory entry. */
export type AppOpenOutcome = 'opened' | 'acknowledgement_required' | 'refused';

/** The in-build host an entry activation uses (the shipped per-app presenter). */
export type InBuildHost = (id: string, feature: FredoApplicationClass) => void;

export interface OpenAppEntryOptions {
  /**
   * The in-build host. The launcher supplies its shipped presentation-aware
   * opener so a `same-window` preference is honoured; omitted, the in-build arm
   * opens the host's own window (`openAppInOwnWindow`).
   */
  readonly openInBuildHost?: InBuildHost;
  /** Third-party only: retry the open with an explicit acknowledgement. */
  readonly acknowledge?: boolean;
}

/**
 * Project ONE registered in-build feature into the inventory shape.
 *
 * This is the ONE construction site for an in-build entry — `buildAppInventory`
 * and both bands' renderers use it, so the class and the display name cannot
 * drift between the projection and a tile.
 */
export function inBuildInventoryEntry(feature: FredoApplicationClass): AppInventoryEntry {
  return {
    id: feature.id,
    displayName: feature.name,
    sourceClass: 'in-build',
    inBuild: feature,
  };
}

/**
 * Project ONE listed third-party entry into the inventory shape.
 *
 * The wire `origin` is ALWAYS emitted by the host (ST-2); the `?? 'installed'`
 * covers only an entry constructed before that field landed, and `installed`
 * (the shipped registry) is the correct default — it is never `null`.
 */
function thirdPartyInventoryEntry(entry: InstalledAppEntry): AppInventoryEntry {
  return {
    id: entry.id,
    displayName: entry.displayName,
    sourceClass: 'third-party',
    origin: entry.origin ?? 'installed',
    thirdParty: entry,
  };
}

/**
 * The ONE app inventory projection (AC3).
 *
 * Pure and total: no invented member, no dropped member, deterministic order —
 * in-build first (registration order, deduped by id) then third-party by id
 * ascending. Defensive dedupe keeps the IN-BUILD class (a third-party id can
 * never legally equal an in-build id — R-3.2 refuses the reserved set at
 * discovery — so this is a belt, never the mechanism).
 */
export function buildAppInventory(
  inBuild: readonly FredoApplicationClass[],
  thirdParty: readonly InstalledAppEntry[],
): AppInventoryEntry[] {
  const seen = new Set<string>();
  const entries: AppInventoryEntry[] = [];

  for (const feature of inBuild) {
    if (seen.has(feature.id)) continue;
    seen.add(feature.id);
    entries.push(inBuildInventoryEntry(feature));
  }

  for (const entry of [...thirdParty].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))) {
    if (seen.has(entry.id)) continue;
    seen.add(entry.id);
    entries.push(thirdPartyInventoryEntry(entry));
  }

  return entries;
}

/**
 * The composed accessible name for one inventory entry.
 *
 * The class clause is ALWAYS present (both tiles' `aria-label` masks their
 * subtree, so the painted badge is otherwise never announced); the shipped
 * development clause is retained THIRD.
 */
export function appInventoryAccessibleName(entry: AppInventoryEntry): string {
  const base = `${entry.displayName}, ${SOURCE_CLASS_NAME_CLAUSE[entry.sourceClass]}`;
  return entry.thirdParty?.mode === 'development'
    ? `${base}, ${DEVELOPMENT_NAME_CLAUSE}`
    : base;
}

/**
 * The ONE open dispatcher (R-3.4).
 *
 * - `in-build` → the caller's host (the shipped presentation-aware opener) or,
 *   with none supplied, the host's own window (`openAppInOwnWindow`).
 * - `third-party` → the shipped acknowledgement flow: the first call carries no
 *   acknowledgement; `'acknowledgement_required'` propagates so the caller
 *   renders `ThirdPartyWarningDialog` and retries with `{ acknowledge: true }`.
 *   A refusal rejection propagates typed (the caller renders the refusal block).
 */
export async function openAppEntry(
  entry: AppInventoryEntry,
  options?: OpenAppEntryOptions,
): Promise<AppOpenOutcome> {
  if (entry.sourceClass === 'in-build') {
    const feature = entry.inBuild;
    if (feature === undefined) return 'refused';
    const host = options?.openInBuildHost;
    if (host !== undefined) {
      // Synchronous by contract: the launcher's Enter/click path asserts the
      // open synchronously, and the shipped host is already presentation-aware.
      host(feature.id, feature);
      return 'opened';
    }
    await openAppInOwnWindow(feature.id, feature.name);
    return 'opened';
  }

  // One CALL expression with an exact argument tuple, so the unacknowledged open
  // carries EXACTLY ONE argument — the shipped first-call shape the acknowledgement
  // suite pins (`mock.calls[0]` has length 1).
  const thirdPartyArgs: [string, { acknowledge?: boolean }?] =
    options?.acknowledge === true ? [entry.id, { acknowledge: true }] : [entry.id];
  const outcome = await openInstalledApp(...thirdPartyArgs);
  return outcome === 'opened' ? 'opened' : 'acknowledgement_required';
}
