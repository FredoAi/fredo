/**
 * Spec #3433 ST-R3-2 — the installed-order population's PRODUCTION caller.
 *
 * # Why this hook exists
 *
 * `readInstalledOrderPopulation()` (`shared/app-agent/index.ts`) enumerates every
 * installed application, reads each one's declared order actions over the shipped
 * request/reply pair and registers them through the ONE registrar. It had **no
 * production caller** — only tests invoked it — so `listOrderSurfaceAppIds()` was
 * `[]` in the shipped product, every installed order classified `unknown`, and the
 * run gate refused it with `refused-unknown`. The round-2 control proved that the
 * registrar, the fixture, the declarability rule and the run identity are all
 * correct: invoking the read by hand flips the census to `declared 6 / classified
 * 6 / observed`. **Only the caller was missing** (G-525 — a seam ships with its
 * production caller, not only its exporter).
 *
 * # Two triggers, ONE wire
 *
 * Both triggers run the SAME read, so the census can never be described by two
 * different paths:
 *
 *   1. **Mount** — `refreshInstalledApps()` FIRST, then one read. The installed
 *      STORE is cold in `main` (nothing refreshes at module load, `store.ts`), and
 *      the run's ADDRESSED identity reads it: `orderRunTargetTier`
 *      (`orderRun.ts`) and `addressedHostingId` (`useOrderSkillDispatch.ts`) both
 *      resolve `locateAppDescriptionSource(appId)`, which reads
 *      `getInstalledApps()`. Registering the surface alone would leave every run to
 *      an installed app addressed as `targetTier: 'built-in'`,
 *      `hostingId: 'main'` — which is why the refresh half is part of the fix, not
 *      a convenience.
 *   2. **Store version change** — `subscribeInstalledApps` (`store.ts`): an install,
 *      a removal, a disable/enable, or the settings pane's own `recordInstalledApp`
 *      re-runs the read. Cleanup unsubscribes.
 *
 * # Coalescing — at most two reads per burst
 *
 * One module-scoped in-flight read plus one `rerun` flag: a change that arrives
 * while a read is in flight schedules AT MOST one more pass, never a queue. The
 * mount path refreshes the store and then reads the settled population once; the
 * store's own two notifies during that refresh (loading on, loading off) do not
 * each cost a read, because a change during the hydration window is covered by the
 * read the hydration completion runs — so a mount burst costs one read, and any
 * later burst costs at most two.
 *
 * # Never on a dispatch path
 *
 * Both calls are fire-and-forget. Nothing in `useOrderSkillDispatch` or the
 * `llm-skill-call` listener awaits them, so no turn and no step can block on the
 * read; a failed read cannot stop a built-in run. This hook adds NO listener on
 * `llm-skill-call` / `llm-done` (the shipped host keeps exactly three filters and
 * one `llm-done` handler).
 *
 * # Fail-closed, never a fabricated `observed`
 *
 * The population marker is written by `recordInstalledOrderPopulation` alone. A
 * listing or per-app failure travels back through `readInstalledOrderPopulation`
 * and leaves the marker `'not-observed'`; a read that THROWS is caught here,
 * logged as a typed notice (G-584) and recorded as a failed observation, so an
 * error can never read as `'observed'` and can never be silently dropped.
 *
 * # No new timer, no new IPC
 *
 * The per-app bound is the shipped `INSTALLED_SNAPSHOT_TIMEOUT_MS` (4 s) inside
 * the read; the listing is the shipped `listInstalledApps()`. No command, event,
 * capability or `core:*` admission is added — the read rides the already-granted
 * pair, exactly as it did when a test was its only caller.
 *
 * # Not a startup reader (R-5.5)
 *
 * This is a mount-time read by a SURFACE, never a module-load read. There are
 * TWO production callers, and both are the tree that can dispatch an order turn
 * in its own webview — the declaration must be registered by the time the model
 * selects one:
 *
 *   1. `Home` (`applications/home/components/Home.tsx`) — the dashboard that
 *      installs the order filter and the only tree that dispatches a turn in
 *      `main` (Spec #3433).
 *   2. `InstalledAppHost` (`applications/app-window/InstalledAppHost.tsx`) — the
 *      installed host route (`?view=installed-app&id=<id>`, host identity
 *      `installed-<id>`) (Spec #3564 ST-8). Since #3465 ST-4 the order filter
 *      (`useOrderSkillDispatch`) mounts in the ACTIVE companion host, which is
 *      the installed host window while Fredo is hosted there — so that window
 *      is also a tree that dispatches a turn and must mount the same population
 *      read. The order-classification registry is per-webview module state, so
 *      `main`'s populated registry is invisible here.
 *
 * The ONE wire is unchanged (`hydrateStoreThenRead` → `refreshInstalledApps` →
 * `readInstalledOrderPopulation` → `registerInstalledOrderSurface`), and so is
 * the coalescing/fail-closed contract above: a mount burst costs one read, a
 * later burst at most two, and a failed read is recorded as a failed
 * observation — never a fabricated `observed`. One refresh per mount, no
 * polling and no timer.
 */
import { useEffect } from 'react';

import { refreshInstalledApps, subscribeInstalledApps } from '../installed-apps/store';
import { recordInstalledOrderPopulation } from '../order';
import { readInstalledOrderPopulation } from './index';

/**
 * The typed reason a population read that THREW is recorded under.
 *
 * A record token, never a silent zero: the marker must be able to say "the read
 * itself failed", and exporting it keeps the notice's wording assertable.
 */
export const INSTALLED_ORDER_POPULATION_READ_FAILED = 'installed-order-population-read-failed';

/** The module-scoped in-flight read (one at a time, whatever the trigger). */
let inFlight: Promise<void> | null = null;

/** A change arrived while a read was in flight: schedule AT MOST one more pass. */
let rerunRequested = false;

/** The mount's store hydration, while it is in flight (its completion reads). */
let hydrating: Promise<void> | null = null;

/**
 * Record a read that THREW as a failed observation, with a typed notice (G-584).
 *
 * The write goes through the census's own public writer, so the marker can only
 * ever read `'not-observed'` — never `'observed'` — and the reason travels into
 * `readOrderCoverage().installedFailures`.
 */
function recordReadFailure(error: unknown): void {
  const reason =
    error instanceof Error && error.message.trim() !== ''
      ? error.message
      : INSTALLED_ORDER_POPULATION_READ_FAILED;
  console.warn('[installed-order] the installed population read failed:', reason);
  recordInstalledOrderPopulation({
    complete: false,
    observed: false,
    failures: [{ appId: '', reason }],
  });
}

/** Run ONE population read and fold any change that arrived meanwhile into one rerun. */
function schedulePopulationRead(): void {
  if (inFlight !== null) {
    rerunRequested = true;
    return;
  }
  inFlight = readInstalledOrderPopulation()
    .then(() => undefined)
    .catch(recordReadFailure)
    .then(() => {
      inFlight = null;
      if (!rerunRequested) return;
      rerunRequested = false;
      schedulePopulationRead();
    });
}

/**
 * Refresh the installed store, then read the settled population ONCE.
 *
 * Re-entrant mounts share the in-flight hydration: the second caller waits for the
 * same refresh rather than issuing a second listing, so a mount burst stays at
 * one read.
 */
function hydrateStoreThenRead(): void {
  if (hydrating !== null) return;
  hydrating = refreshInstalledApps()
    .catch(recordReadFailure)
    .then(() => {
      hydrating = null;
      schedulePopulationRead();
    });
}

/**
 * Register every installed application's declared order surface, and keep it
 * current as the installed population changes. Mount beside the order dispatcher.
 */
export function useInstalledOrderPopulation(): void {
  // Trigger 1 — mount: hydrate the installed STORE (the run's addressability) and
  // then read the population. `refreshInstalledApps()` never rejects, but the whole
  // fire-and-forget chain carries its own `.catch` so no path here can leave an
  // unhandled rejection (G-584).
  useEffect(() => {
    hydrateStoreThenRead();
  }, []);

  // Trigger 2 — every store version change (install, remove, disable/enable, the
  // pane's `recordInstalledApp`) re-reads the population. A change during the
  // mount hydration is ignored here because that hydration's completion reads the
  // settled store — the same fact, one read instead of two.
  useEffect(() => {
    const unsubscribe = subscribeInstalledApps(() => {
      if (hydrating !== null) return;
      schedulePopulationRead();
    });
    return unsubscribe;
  }, []);
}
