/**
 * settingsContributions — the pure, synchronous Settings contribution resolver
 * (Spec #3489 ST-2).
 *
 * One validated, deterministically ordered registry is the whole contract every
 * other Settings capsule consumes:
 *  - resolves each application's declarative `settingsContribution` descriptor
 *    and the retained legacy `hasSettings` + `renderSettings()` adapter path;
 *  - refuses an invalid descriptor with a named `SettingsContributionRefusal`
 *    (first failing check in the pinned order: reservedId → invalidId →
 *    unknownGroup → invalidPlacement → missingTargetSection / unknownTargetSection
 *    → nonFiniteOrder → missingTitle → invalidSaveSemantics → missingRender →
 *    duplicateId);
 *  - resolves duplicate ids first-registered-wins (`duplicateId` refuses every
 *    later registration, naming the first-registered application);
 *  - orders accepted entries by group catalogue index, then `order` ascending,
 *    then `title` and `id` in code-unit order (no `localeCompare`);
 *  - reports each unique refusal message once via `console.error` (bounded
 *    module-scoped set — the only module-scoped state).
 *
 * Marked pure: no I/O, no runtime React import (type-only imports), no
 * `localeCompare`, no new dependency. The shell (`SettingsSurface.tsx`) is the
 * production caller.
 */

import type { ReactElement } from 'react';
import type { IconType } from 'react-icons';
import type {
  FredoApplicationClass,
  SettingsContribution,
  SettingsContributionPlacement,
  SettingsContributionSaveSemantics,
  SettingsGroupId,
} from '../../shared/classes';
import { SETTINGS_GROUPS, SETTINGS_SECTIONS } from './settingsCatalog';
import type { SettingsDiscoveredEntry, SettingsSectionId } from './settingsCatalog';

/** Legacy adapter slug: `<appId>.settings`. */
export const LEGACY_CONTRIBUTION_SLUG = 'settings';
/** Legacy adapter order within its group. */
export const LEGACY_CONTRIBUTION_ORDER = 100;
/** Lowercase kebab-case slug shape for the part after `<appId>.`. */
export const SETTINGS_CONTRIBUTION_ID_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export type SettingsContributionRefusalCode =
  | 'invalidId'
  | 'reservedId'
  | 'unknownGroup'
  | 'invalidPlacement'
  | 'missingTargetSection'
  | 'unknownTargetSection'
  | 'nonFiniteOrder'
  | 'missingTitle'
  | 'invalidSaveSemantics'
  | 'missingRender'
  | 'duplicateId';

export interface SettingsContributionRefusal {
  readonly code: SettingsContributionRefusalCode;
  readonly appId: string;
  readonly contributionId: string | null;
  /** `Settings contribution refused (<code>): app "<appId>" id "<id|(missing)>": <detail>` */
  readonly message: string;
}

export interface SettingsContributionEntry {
  readonly id: string;
  readonly appId: string;
  readonly title: string;
  /** Owning application's icon (the contract has no icon field). */
  readonly icon: IconType;
  readonly group: SettingsGroupId;
  readonly placement: SettingsContributionPlacement;
  /** Narrowed to a static section id after validation. */
  readonly targetSectionId?: SettingsSectionId;
  readonly order: number;
  readonly keywords: readonly string[];
  readonly saveSemantics: SettingsContributionSaveSemantics;
  /** Bound (`() => contribution.render()`), so `this` is preserved. */
  readonly render: () => ReactElement;
  /** `settings-nav-${id}` */
  readonly testId: string;
  /** True only for the adapted `hasSettings` / `renderSettings()` app. */
  readonly legacy: boolean;
}

export interface SettingsContributionRegistry {
  /** Accepted entries, sorted by `compareSettingsContributions`. */
  readonly entries: readonly SettingsContributionEntry[];
  readonly refusals: readonly SettingsContributionRefusal[];
}

/** One refusal message is reported at most once across calls (bounded set). */
const reportedRefusalMessages = new Set<string>();

const GROUP_IDS: ReadonlySet<string> = new Set(SETTINGS_GROUPS.map((group) => group.id));

const REFUSAL_DETAILS: Readonly<Record<SettingsContributionRefusalCode, string>> = {
  invalidId: 'id must be "<appId>.<slug>" with slug lowercase kebab-case',
  reservedId: 'id is a reserved static section id',
  unknownGroup: 'group is not one of the five Settings groups',
  invalidPlacement: 'placement must be "section" or "in-section"',
  missingTargetSection: 'placement "in-section" requires a non-blank targetSectionId',
  unknownTargetSection: 'targetSectionId is not a static section id',
  nonFiniteOrder: 'order must be a finite number',
  missingTitle: 'title must be a non-blank string',
  invalidSaveSemantics: 'saveSemantics must be "immediate"',
  missingRender: 'render must be a function',
  duplicateId: 'duplicate id',
};

function buildRefusal(
  code: SettingsContributionRefusalCode,
  appId: string,
  contributionId: string | null,
  detail?: string,
): SettingsContributionRefusal {
  const message = `Settings contribution refused (${code}): app "${appId}" id "${
    contributionId ?? '(missing)'
  }": ${detail ?? REFUSAL_DETAILS[code]}`;
  return { code, appId, contributionId, message };
}

function groupRank(group: SettingsGroupId): number {
  const index = SETTINGS_GROUPS.findIndex((entry) => entry.id === group);
  return index === -1 ? SETTINGS_GROUPS.length : index;
}

/**
 * Deterministic ordering of contributions: group (catalogue index) → `order`
 * ascending → `title` code-unit ascending → `id` code-unit ascending. Uses
 * string `<`/`>` comparison (UTF-16 code units), never `localeCompare`.
 */
export function compareSettingsContributions(
  a: Pick<SettingsContributionEntry, 'group' | 'order' | 'title' | 'id'>,
  b: Pick<SettingsContributionEntry, 'group' | 'order' | 'title' | 'id'>,
): number {
  const groupDelta = groupRank(a.group) - groupRank(b.group);
  if (groupDelta !== 0) return groupDelta;
  if (a.order !== b.order) return a.order < b.order ? -1 : 1;
  if (a.title !== b.title) return a.title < b.title ? -1 : 1;
  if (a.id !== b.id) return a.id < b.id ? -1 : 1;
  return 0;
}

/** Canonical rendering of a refusal (its own `message`). */
export function formatSettingsContributionRefusal(refusal: SettingsContributionRefusal): string {
  return refusal.message;
}

/**
 * Report every unique refusal message once via `console.error` (never more than
 * once per distinct message until `resetReportedSettingsContributionRefusalsForTests`).
 */
export function reportSettingsContributionRefusals(
  refusals: readonly SettingsContributionRefusal[],
): void {
  for (const refusal of refusals) {
    const message = formatSettingsContributionRefusal(refusal);
    if (reportedRefusalMessages.has(message)) continue;
    reportedRefusalMessages.add(message);
    console.error(message);
  }
}

/** Test-only reset of the once-per-message reported-refusal set. */
export function resetReportedSettingsContributionRefusalsForTests(): void {
  reportedRefusalMessages.clear();
}

function normalizeKeywords(raw: unknown): readonly string[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((keyword): keyword is string => typeof keyword === 'string');
}

/**
 * Resolve the applications' settings contributions into one ordered registry.
 *
 * A candidate is either the application's declarative
 * `settingsContribution` (precedence: when present, the legacy fields are
 * ignored and an invalid descriptor is refused, never replaced by the legacy
 * adapter) or — only when `settingsContribution === undefined`,
 * `hasSettings === true` and `renderSettings` is a function — a synthesized
 * legacy contribution (`id: '<appId>.settings'`, `title: app.name`,
 * `group: 'applications'`, `placement: 'section'`, `order: 100`, no keywords,
 * `legacy: true`). `hasSettings: true` without `renderSettings` yields no
 * candidate and no refusal.
 *
 * `staticSections` defaults to the nine static `SETTINGS_SECTIONS`; its ids are
 * the reserved-id set and the valid `targetSectionId` set.
 */
export function resolveSettingsContributions(
  applications: readonly FredoApplicationClass[],
  staticSections: readonly { readonly id: string }[] = SETTINGS_SECTIONS,
): SettingsContributionRegistry {
  const staticIds = new Set(staticSections.map((section) => section.id));
  const acceptedIds = new Map<string, string>();
  const entries: SettingsContributionEntry[] = [];
  const refusals: SettingsContributionRefusal[] = [];

  for (const app of applications) {
    const declared: unknown = app.settingsContribution;
    const legacy =
      declared === undefined &&
      app.hasSettings === true &&
      typeof app.renderSettings === 'function';
    if (declared === undefined && !legacy) continue;

    const appId = app.id;
    // A non-object declarative value is treated as an empty descriptor (it
    // fails the invalidId check below rather than throwing).
    const descriptor: Record<string, unknown> =
      declared !== undefined
        ? typeof declared === 'object' && declared !== null
          ? (declared as Record<string, unknown>)
          : {}
        : {
            id: `${appId}.${LEGACY_CONTRIBUTION_SLUG}`,
            title: app.name,
            group: 'applications',
            placement: 'section',
            order: LEGACY_CONTRIBUTION_ORDER,
            keywords: [],
            saveSemantics: 'immediate',
          };

    const rawId = descriptor.id;
    const contributionId = typeof rawId === 'string' && rawId.length > 0 ? rawId : null;

    // 1. reservedId — BEFORE the id-shape rule: an id equal to a static section
    //    id refuses with reservedId, any other malformed id refuses invalidId.
    if (typeof rawId === 'string' && staticIds.has(rawId)) {
      refusals.push(buildRefusal('reservedId', appId, contributionId));
      continue;
    }

    // 2. invalidId — must be `<appId>.<slug>` (lowercase kebab-case slug).
    if (
      typeof rawId !== 'string' ||
      !rawId.startsWith(`${appId}.`) ||
      !SETTINGS_CONTRIBUTION_ID_SLUG.test(rawId.slice(appId.length + 1))
    ) {
      refusals.push(buildRefusal('invalidId', appId, contributionId));
      continue;
    }
    const id = rawId;

    // 3. unknownGroup — one of the five Settings groups.
    const rawGroup = descriptor.group;
    if (typeof rawGroup !== 'string' || !GROUP_IDS.has(rawGroup)) {
      refusals.push(
        buildRefusal(
          'unknownGroup',
          appId,
          contributionId,
          `unknown group ${typeof rawGroup === 'string' ? `"${rawGroup}"` : '(missing)'} — expected one of: general, companion, agent-data, applications, about`,
        ),
      );
      continue;
    }
    const group = rawGroup as SettingsGroupId;

    // 4. invalidPlacement — 'section' | 'in-section'.
    const rawPlacement = descriptor.placement;
    if (rawPlacement !== 'section' && rawPlacement !== 'in-section') {
      refusals.push(
        buildRefusal(
          'invalidPlacement',
          appId,
          contributionId,
          `placement must be "section" or "in-section" (got ${
            typeof rawPlacement === 'string' ? `"${rawPlacement}"` : '(missing)'
          })`,
        ),
      );
      continue;
    }
    const placement: SettingsContributionPlacement = rawPlacement;

    // 5. missingTargetSection / unknownTargetSection — required iff in-section.
    let targetSectionId: SettingsSectionId | undefined;
    if (placement === 'in-section') {
      const rawTarget = descriptor.targetSectionId;
      if (typeof rawTarget !== 'string' || rawTarget.trim().length === 0) {
        refusals.push(buildRefusal('missingTargetSection', appId, contributionId));
        continue;
      }
      if (!staticIds.has(rawTarget)) {
        refusals.push(
          buildRefusal(
            'unknownTargetSection',
            appId,
            contributionId,
            `targetSectionId "${rawTarget}" is not a static section id`,
          ),
        );
        continue;
      }
      targetSectionId = rawTarget as SettingsSectionId;
    }

    // 6. nonFiniteOrder — a finite number.
    const rawOrder = descriptor.order;
    if (typeof rawOrder !== 'number' || !Number.isFinite(rawOrder)) {
      refusals.push(buildRefusal('nonFiniteOrder', appId, contributionId));
      continue;
    }
    const order = rawOrder;

    // 7. missingTitle — a non-blank string.
    const rawTitle = descriptor.title;
    if (typeof rawTitle !== 'string' || rawTitle.trim().length === 0) {
      refusals.push(buildRefusal('missingTitle', appId, contributionId));
      continue;
    }
    const title = rawTitle;

    // 8. invalidSaveSemantics — must declare 'immediate'.
    const rawSaveSemantics = descriptor.saveSemantics;
    if (rawSaveSemantics !== 'immediate') {
      refusals.push(
        buildRefusal(
          'invalidSaveSemantics',
          appId,
          contributionId,
          `saveSemantics must be "immediate" (got ${
            typeof rawSaveSemantics === 'string' ? `"${rawSaveSemantics}"` : '(missing)'
          })`,
        ),
      );
      continue;
    }
    const saveSemantics: SettingsContributionSaveSemantics = 'immediate';

    // 9. missingRender — render must be a function.
    const rawRender = legacy ? app.renderSettings : descriptor.render;
    if (typeof rawRender !== 'function') {
      refusals.push(buildRefusal('missingRender', appId, contributionId));
      continue;
    }

    // 10. duplicateId — collision against already-accepted ids (first wins).
    const firstAppId = acceptedIds.get(id);
    if (firstAppId !== undefined) {
      refusals.push(
        buildRefusal(
          'duplicateId',
          appId,
          contributionId,
          `duplicate id — first registered by app "${firstAppId}"`,
        ),
      );
      continue;
    }

    // Bound render so `this` is preserved: `contribution.render()` for declarative,
    // `app.renderSettings()` for the adapted legacy app.
    const render: () => ReactElement = legacy
      ? () => (app.renderSettings as () => ReactElement)()
      : () => (declared as SettingsContribution).render();

    acceptedIds.set(id, appId);
    entries.push({
      id,
      appId,
      title,
      icon: app.icon,
      group,
      placement,
      ...(targetSectionId !== undefined ? { targetSectionId } : {}),
      order,
      keywords: normalizeKeywords(descriptor.keywords),
      saveSemantics,
      render,
      testId: `settings-nav-${id}`,
      legacy,
    });
  }

  const sorted = [...entries].sort(compareSettingsContributions);
  return { entries: sorted, refusals };
}

/** Project an accepted entry into the catalogue's `SettingsDiscoveredEntry` shape. */
export function toSettingsDiscoveredEntry(
  entry: SettingsContributionEntry,
): SettingsDiscoveredEntry {
  return {
    id: entry.id,
    label: entry.title,
    icon: entry.icon,
    order: entry.order,
    group: entry.group,
    placement: entry.placement,
    ...(entry.targetSectionId !== undefined ? { targetSectionId: entry.targetSectionId } : {}),
    testId: entry.testId,
    heading: 'shell',
    keywords: entry.keywords,
    settingLabels: [],
  };
}
