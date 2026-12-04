/**
 * The app-agent conformance check (Spec #3289 Landing A, ST-2 + ST-4; extended by
 * Spec #3345 Landing B, ST-5).
 *
 * ONE check that enumerates the application registry (deduped by id), reads each
 * application's snapshot through the ONE seam (`readAppSnapshot`), and reports, per
 * application, whether a snapshot with at least one NAMED component is obtained — with
 * the denominator measured on every run and the scoped-against figure reported beside
 * it (never assumed, never echoed).
 *
 * # The declared, ratified exemption set (R-3)
 *
 * `{ Doom, terminal, launcher }` is a DECLARED literal below — never inferred from
 * what happens to be registered. The three facts:
 *   - `Doom` is NOT registered (`doom/index.ts` has no `registerApplication`; it is
 *     reached only via `?view=doom`, `Router.tsx`);
 *   - `terminal` IS registered (`terminal/index.ts`), so its exemption is an EXPLICIT
 *     carve-out, not an absence — and it exposes NO snapshot (below);
 *   - `launcher` is NOT a registry entry (a Home sub-tree, `LauncherShell`).
 * Adding or removing an entry is a visible change.
 *
 * # Universality, both directions (AC1/AC3)
 *
 * The check reddens in BOTH directions: an in-scope application that satisfies the
 * registry but exposes no named component FAILS and is named (R-5), and the conforming
 * tree PASSES (R-6). `evaluateConformance` takes a report so both directions — and a
 * silent exemption (R-7) — are demonstrated without mutating the shipped registry.
 *
 * The per-hosting-webview read IS present (Landing B, ST-5): the report carries a
 * `hostings` slice (`HostingRow[]`) beside the `apps` slice, composed from the
 * host-mediated gather (`gatherHostingSnapshots`) so an application readable in the
 * main webview and unreadable in its own `app-<appId>` window is a failure that NAMES
 * both its `appId` AND its `hostingId` (AC6). `apps` stays the main-webview slice.
 */
import type { FredoApplicationClass } from '../classes';
import { dedupeByApplicationId } from '../../applications/applicationRegistry';
import { readAppSnapshot } from './index';
import type { AppSnapshot } from './index';
import type { HostingWebviewId } from '../window-system/windowIdentity';
import { readHostingWebviewId } from '../window-system/windowIdentity';
import type { HostingSnapshot } from './hosting';

/** Per-application conformance row. */
export interface AppReport {
  readonly appId: string;
  readonly status: 'in-scope' | 'out-of-scope' | 'exempt';
  readonly reason: string;
  /**
   * `true` iff a snapshot with at least one NAMED component was read for this
   * application. An out-of-scope OR exempt surface is reported with its status, never
   * as obtained coverage.
   */
  readonly snapshotObtained: boolean;
  readonly componentCount: number;
}

/** The ONE conformance report. */
export interface ConformanceReport {
  /** The deduped registry size, MEASURED on this run. */
  readonly denominator: number;
  /** The count the slice was scoped against (the 8 built-ins); reported, never assumed. */
  readonly scopedAgainst: number;
  /** One row per application (in-scope) plus the declared exemption rows. */
  readonly apps: readonly AppReport[];
  /**
   * One row per `(application, hosting webview)` (Spec #3345, Landing B, ST-5).
   *
   * Composed from the host-mediated gather. Landing A's `apps` slice above is the
   * MAIN-webview reading and is UNCHANGED; `hostings` is ADDITIVE, and defaults to
   * the single LOCAL hosting row (one per application, keyed by this window's
   * `readHostingWebviewId()`) so a caller that passes no gather preserves the
   * Landing A behaviour.
   */
  readonly hostings: readonly HostingRow[];
  /** `false` iff an in-scope app exposes none OR an exemption reads conforming. */
  readonly passed: boolean;
}

/**
 * One `(application, hosting webview)` conformance row (Spec #3345, Landing B,
 * ST-5). AC6's per-webview report: an application readable in the main webview but
 * unreadable in its own `app-<appId>` window is a FAILURE that NAMES both.
 */
export interface HostingRow {
  readonly appId: string;
  readonly hostingId: HostingWebviewId;
  readonly status: 'in-scope' | 'out-of-scope' | 'exempt';
  readonly reason: string;
  /** `true` iff THIS hosting returned >=1 NAMED component for this application. */
  readonly snapshotObtained: boolean;
  readonly componentCount: number;
}

/** The declared, ratified exemption set (R-3) — the subject of a census, never a trim of a prior list. */
export interface ExemptSurface {
  readonly id: string;
  readonly reason: string;
}

/** The count of built-ins this slice was scoped against (8 built-ins, 7 in scope). */
export const SCOPED_AGAINST = 8;

/**
 * The declared exemption set literal `{ Doom, terminal, launcher }` (R-3).
 *
 * Never inferred from the registry, never an absence. Each entry is an
 * out-of-contract surface with its reason; `terminal` is a REGISTERED app, so its
 * exemption is an explicit read-contract carve-out (Q7 / terminal control = #3295,
 * out of scope).
 */
export const EXEMPT_SURFACES: readonly ExemptSurface[] = [
  {
    id: 'Doom',
    reason:
      'Not a registry entry — reached only via `?view=doom` (`Router.tsx`), so it is out of the agent-readable contract.',
  },
  {
    id: 'terminal',
    reason:
      'A registered application, exempt by explicit read-contract carve-out only (no terminal-control path; Q7 = #3295). It exposes no snapshot.',
  },
  {
    id: 'launcher',
    reason:
      'Not a registry entry — a Home sub-tree (`LauncherShell`), so it is out of the agent-readable contract.',
  },
];

/** A report without the verdict — what `buildConformanceReport` produces. */
export type UnjudgedReport = Omit<ConformanceReport, 'passed'>;

/**
 * Compose the per-`(application, hosting webview)` rows from a host-mediated gather
 * (Spec #3345 Landing B, ST-5).
 *
 * Each `HostingSnapshot` becomes ONE `HostingRow`: the status is `exempt` for a
 * declared-exempt surface, otherwise `in-scope`; `snapshotObtained` is `true` iff
 * THIS hosting returned at least one NAMED component. An unknown hosting token is
 * still reported (never dropped), so a not-obtained hosting is visible rather than
 * silently absent.
 */
export function buildHostingRows(hostings: readonly HostingSnapshot[]): HostingRow[] {
  const exemptById = new Map(EXEMPT_SURFACES.map((surface) => [surface.id, surface.reason]));
  return hostings.map((hosting) => {
    const exemptReason = exemptById.get(hosting.appId);
    if (exemptReason !== undefined) {
      return {
        appId: hosting.appId,
        hostingId: hosting.hostingId,
        status: 'exempt' as const,
        reason: exemptReason,
        snapshotObtained: false,
        componentCount: 0,
      };
    }
    const components = hosting.snapshot === null ? [] : [...hosting.snapshot.components];
    const named = components.filter((component) => component.label.trim().length > 0);
    return {
      appId: hosting.appId,
      hostingId: hosting.hostingId,
      status: 'in-scope' as const,
      reason: `A registry application in scope, read in hosting webview "${hosting.hostingId}".`,
      snapshotObtained: named.length >= 1,
      componentCount: components.length,
    };
  });
}

/**
 * Enumerate the registry (deduped by id) and build the per-application report.
 *
 * The denominator is the deduped registry size MEASURED here; the declared exemption
 * rows are added whether or not they are registry members. `readSnapshot` defaults to
 * the ONE seam read and is injectable so a caller can drive a controlled reading
 * (reddening controls, fixtures).
 *
 * `hostings` (Spec #3345 Landing B, ST-5) is the host-mediated cross-webview gather.
 * When OMITTED it defaults to the single LOCAL hosting row — one `HostingRow` per
 * application, keyed by `readHostingWebviewId()` — which preserves the Landing A
 * behaviour (the main-webview `apps` slice is the only reading).
 */
export function buildConformanceReport(
  registry: readonly FredoApplicationClass[],
  readSnapshot: (appId: string) => AppSnapshot | null = readAppSnapshot,
  hostings?: readonly HostingSnapshot[],
): UnjudgedReport {
  const applications = dedupeByApplicationId([...registry]);
  const exemptById = new Map(EXEMPT_SURFACES.map((surface) => [surface.id, surface.reason]));

  const apps: AppReport[] = [];
  for (const app of applications) {
    const exemptReason = exemptById.get(app.id);
    if (exemptReason !== undefined) {
      apps.push({
        appId: app.id,
        status: 'exempt',
        reason: exemptReason,
        snapshotObtained: false,
        componentCount: 0,
      });
      continue;
    }
    const snapshot = readSnapshot(app.id);
    const components = snapshot === null ? [] : [...snapshot.components];
    const named = components.filter((component) => component.label.trim().length > 0);
    apps.push({
      appId: app.id,
      status: 'in-scope',
      reason: 'A registry application in scope for the agent-readable contract.',
      snapshotObtained: named.length >= 1,
      componentCount: components.length,
    });
  }

  // Declared exemption surfaces that are NOT registry members are still reported, so
  // an exempt surface always reads as exempt (never as an absence or a pass).
  for (const surface of EXEMPT_SURFACES) {
    if (applications.some((app) => app.id === surface.id)) continue;
    apps.push({
      appId: surface.id,
      status: 'exempt',
      reason: surface.reason,
      snapshotObtained: false,
      componentCount: 0,
    });
  }

  return {
    denominator: applications.length,
    scopedAgainst: SCOPED_AGAINST,
    apps,
    hostings:
      hostings === undefined
        ? apps.map((row) => ({ ...row, hostingId: readHostingWebviewId() }))
        : buildHostingRows(hostings),
  };
}

/**
 * Judge a report. Returns `passed` and the list of failures (each NAMING the surface).
 *
 * A report is judged RED when any of these holds (R-5/R-7):
 *   - an in-scope application exposes no named component;
 *   - a declared-exempt surface is reported as anything other than `exempt` (a silent
 *     exemption — the AC3 scenario);
 *   - a row carries no reason; or
 *   - `scopedAgainst` is not the declared figure.
 *
 * Landing B (ST-5) adds the per-hosting judgment (AC6, R-2b/R-2e): an `in-scope`
 * hosting row that returned no named component REDDENS and NAMES BOTH its `appId`
 * and its `hostingId`, so an application readable in the main webview and unreadable
 * in its own `app-<appId>` window is a failure that names both windows.
 */
export function evaluateConformance(report: UnjudgedReport): {
  readonly passed: boolean;
  readonly failures: readonly string[];
} {
  const failures: string[] = [];
  const exemptIds = new Set(EXEMPT_SURFACES.map((surface) => surface.id));

  for (const row of report.apps) {
    if (row.status === 'in-scope' && !row.snapshotObtained) {
      failures.push(
        `in-scope application "${row.appId}" exposes no snapshot ` +
          `(a registry-satisfying app with no named component)`,
      );
    }
    if (exemptIds.has(row.appId) && row.status !== 'exempt') {
      failures.push(
        `declared-exempt surface "${row.appId}" is reported "${row.status}" ` +
          `(an exemption reported as conforming)`,
      );
    }
    if (row.reason.trim().length === 0) {
      failures.push(`application "${row.appId}" carries no reason`);
    }
  }

  for (const row of report.hostings) {
    if (row.status === 'in-scope' && !row.snapshotObtained) {
      failures.push(
        `application "${row.appId}" is unreadable in hosting webview "${row.hostingId}" ` +
          `(a hosting webview that exposes no named component for the app)`,
      );
    }
    if (exemptIds.has(row.appId) && row.status !== 'exempt') {
      failures.push(
        `declared-exempt surface "${row.appId}" is reported "${row.status}" ` +
          `in hosting webview "${row.hostingId}" (an exemption reported as conforming)`,
      );
    }
    if (row.reason.trim().length === 0) {
      failures.push(
        `hosting webview "${row.hostingId}" carries no reason for application "${row.appId}"`,
      );
    }
  }

  if (report.scopedAgainst !== SCOPED_AGAINST) {
    failures.push(
      `scopedAgainst is ${report.scopedAgainst}, expected the declared ${SCOPED_AGAINST}`,
    );
  }

  return { passed: failures.length === 0, failures };
}

/**
 * Build AND judge the report in one call: the shipped check.
 */
export function runAppAgentConformance(
  registry: readonly FredoApplicationClass[],
  readSnapshot: (appId: string) => AppSnapshot | null = readAppSnapshot,
  hostings?: readonly HostingSnapshot[],
): ConformanceReport {
  const report = buildConformanceReport(registry, readSnapshot, hostings);
  return { ...report, passed: evaluateConformance(report).passed };
}

/** One source file the censuses scan. */
export interface SourceEntry {
  readonly path: string;
  readonly text: string;
}

/**
 * The dependency scope, split so this file never contains the banned literal itself
 * (G-431 — a guard must not count its own evidence).
 */
const DEPENDENCY_SCOPE = '@ui-sdk' + '/';

/**
 * R-12 — the direct dependency import census.
 *
 * Returns every entry whose source imports the pinned dependency directly. The seam is
 * the ONLY permitted importer (this is the check's half of the `sdk-pin-guard.mjs`
 * census), and NO application source may (`apps/ui/src/applications/**`).
 */
export function censusDirectImports(entries: readonly SourceEntry[]): string[] {
  return entries
    .filter((entry) => entry.text.includes(DEPENDENCY_SCOPE))
    .map((entry) => entry.path);
}

/**
 * R-14 — the per-application enablement census over the read path.
 *
 * Returns every entry that branches on the application id against a string literal
 * (an application-specific `appId` comparison) on the snapshot read path. The
 * declaration set (`EXEMPT_SURFACES`) and the app's own `agentComponents()` are NOT
 * enablement: the former is compared on `surface.id`/`app.id`, never `appId`, and
 * grants no alternate read route; the latter is the application's OWN declaration,
 * exactly as `description` is.
 */
export function censusPerAppBranches(entries: readonly SourceEntry[]): string[] {
  return entries
    .filter((entry) => /\bappId\s*(===|!==|==|!=)\s*['"]/.test(entry.text))
    .map((entry) => entry.path);
}

