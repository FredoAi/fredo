/**
 * #3489 ST-5 — Settings contribution contract, resolver and search folding
 * (QA rows Q-1, Q-4, Q-5, Q-12, Q-13, Q-14, Q-15).
 *
 * Pins the pure, synchronous contribution registry (Spec #3489 ST-2):
 *  - every refusal code with the pinned validation ORDER and the exact refusal
 *    message shape `Settings contribution refused (<code>): app "<appId>" id
 *    "<id|(missing)>": <detail>`;
 *  - collision first-registered-wins in BOTH input orders (`duplicateId` names
 *    the first-registered application);
 *  - the deterministic comparator (group catalogue index → order → title
 *    code-unit → id code-unit), no `localeCompare`, stable across input order;
 *  - the legacy `hasSettings` + `renderSettings()` adapter (`<appId>.settings`,
 *    title `app.name`, group `applications`, placement `section`, order 100,
 *    `legacy: true`), declarative precedence, and the no-row/no-refusal
 *    `hasSettings: true` without `renderSettings` shape;
 *  - `reportSettingsContributionRefusals` once per unique message + the test
 *    reset; `formatSettingsContributionRefusal`;
 *  - `toSettingsDiscoveredEntry` projection and the `searchSettings` folding
 *    (in-section contributions fold label + keywords into their target static
 *    section and never yield their own row; section entries match
 *    `[title, ...keywords]` and append after static matches).
 *
 * Pure module test — no DOM render, no registry mock.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { ReactElement } from 'react';
import { LuActivity } from 'react-icons/lu';
import type { FredoApplicationClass, SettingsContribution } from '../../shared/classes';
import {
  LEGACY_CONTRIBUTION_ORDER,
  LEGACY_CONTRIBUTION_SLUG,
  SETTINGS_CONTRIBUTION_ID_SLUG,
  compareSettingsContributions,
  formatSettingsContributionRefusal,
  reportSettingsContributionRefusals,
  resetReportedSettingsContributionRefusalsForTests,
  resolveSettingsContributions,
  toSettingsDiscoveredEntry,
} from '../settingsContributions';
import type {
  SettingsContributionEntry,
  SettingsContributionRefusal,
  SettingsContributionRefusalCode,
} from '../settingsContributions';
import { searchSettings } from '../settingsCatalog';

// ── Fixture helpers ───────────────────────────────────────────────────────────

interface FakeAppShape {
  id: string;
  name: string;
  icon?: unknown;
  hasSettings?: boolean;
  renderSettings?: () => ReactElement;
  settingsContribution?: unknown;
}

function makeApp(id: string, name: string, extra: Partial<FakeAppShape> = {}): FredoApplicationClass {
  return {
    id,
    name,
    icon: LuActivity,
    hasSettings: false,
    ...extra,
  } as unknown as FredoApplicationClass;
}

function validDescriptor(overrides: Partial<SettingsContribution> = {}): SettingsContribution {
  return {
    id: 'myapp.preferences',
    title: 'My App',
    group: 'applications',
    placement: 'section',
    order: 0,
    keywords: ['alpha', 'beta'],
    saveSemantics: 'immediate',
    render: () => null,
    ...overrides,
  };
}

function resolveOne(descriptor: unknown, appId = 'myapp', name = 'My App') {
  return resolveSettingsContributions([
    makeApp(appId, name, { settingsContribution: descriptor }),
  ]);
}

function refusalOf(registry: ReturnType<typeof resolveSettingsContributions>): SettingsContributionRefusal {
  expect(registry.entries).toEqual([]);
  expect(registry.refusals).toHaveLength(1);
  return registry.refusals[0]!;
}

function refusalMessage(
  code: SettingsContributionRefusalCode,
  appId: string,
  id: string | null,
  detail: string,
): string {
  return `Settings contribution refused (${code}): app "${appId}" id "${
    id ?? '(missing)'
  }": ${detail}`;
}

afterEach(() => {
  resetReportedSettingsContributionRefusalsForTests();
  vi.restoreAllMocks();
});

// ── Constants ────────────────────────────────────────────────────────────────

describe('#3489 — contract constants', () => {
  it('pins the legacy adapter slug/order and the id slug grammar', () => {
    expect(LEGACY_CONTRIBUTION_SLUG).toBe('settings');
    expect(LEGACY_CONTRIBUTION_ORDER).toBe(100);
    expect(SETTINGS_CONTRIBUTION_ID_SLUG.test('preferences')).toBe(true);
    expect(SETTINGS_CONTRIBUTION_ID_SLUG.test('row-limit-2')).toBe(true);
    expect(SETTINGS_CONTRIBUTION_ID_SLUG.test('Preferences')).toBe(false);
    expect(SETTINGS_CONTRIBUTION_ID_SLUG.test('row--limit')).toBe(false);
    expect(SETTINGS_CONTRIBUTION_ID_SLUG.test('row_limit')).toBe(false);
    expect(SETTINGS_CONTRIBUTION_ID_SLUG.test('-leading')).toBe(false);
    expect(SETTINGS_CONTRIBUTION_ID_SLUG.test('trailing-')).toBe(false);
  });
});

// ── Valid resolution ─────────────────────────────────────────────────────────

describe('#3489 — valid declarative resolution (R-1.1)', () => {
  it('resolves a valid descriptor into an accepted entry with every contract field', () => {
    const render = () => null;
    const registry = resolveSettingsContributions([
      makeApp('myapp', 'My App', {
        settingsContribution: validDescriptor({ render }),
      }),
    ]);

    expect(registry.refusals).toEqual([]);
    expect(registry.entries).toHaveLength(1);
    const entry = registry.entries[0]!;
    expect(entry).toMatchObject({
      id: 'myapp.preferences',
      appId: 'myapp',
      title: 'My App',
      icon: LuActivity,
      group: 'applications',
      placement: 'section',
      order: 0,
      keywords: ['alpha', 'beta'],
      saveSemantics: 'immediate',
      testId: 'settings-nav-myapp.preferences',
      legacy: false,
    });
    expect('targetSectionId' in entry).toBe(false);
    // The bound render invokes the descriptor's render.
    expect(entry.render).toBeTypeOf('function');
    expect(entry.render()).toBeNull();
    expect(render).toBeTypeOf('function');
  });

  it('resolves an in-section descriptor with its narrowed targetSectionId', () => {
    const registry = resolveOne(
      validDescriptor({
        id: 'myapp.panel',
        placement: 'in-section',
        targetSectionId: 'appearance',
        order: 3,
      }),
    );
    expect(registry.refusals).toEqual([]);
    expect(registry.entries).toHaveLength(1);
    expect(registry.entries[0]!.placement).toBe('in-section');
    expect(registry.entries[0]!.targetSectionId).toBe('appearance');
  });

  it('normalizes non-string keywords away and treats a missing keywords field as empty', () => {
    const withJunk = resolveOne(
      validDescriptor({ keywords: ['ok', 42, null, 'also'] as unknown as readonly string[] }),
    );
    expect(withJunk.entries[0]!.keywords).toEqual(['ok', 'also']);

    const noKeywords = validDescriptor();
    delete (noKeywords as unknown as Record<string, unknown>).keywords;
    const missing = resolveOne(noKeywords);
    expect(missing.entries[0]!.keywords).toEqual([]);
  });

  it('ignores applications that declare neither settingsContribution nor a legacy settings shape', () => {
    const registry = resolveSettingsContributions([
      makeApp('plain', 'Plain'),
      makeApp('showable-only', 'Showable'),
    ]);
    expect(registry.entries).toEqual([]);
    expect(registry.refusals).toEqual([]);
  });
});

// ── Every refusal code + the pinned message shape ────────────────────────────

describe('#3489 — refusal codes and pinned message shape (R-2.1, Q-12)', () => {
  it('reservedId — an id equal to a static section id refuses as reservedId BEFORE invalidId', () => {
    // 'appearance' has no dot so it would also fail invalidId; reservedId is checked first.
    const refusal = refusalOf(resolveOne(validDescriptor({ id: 'appearance' })));
    expect(refusal).toEqual({
      code: 'reservedId',
      appId: 'myapp',
      contributionId: 'appearance',
      message: refusalMessage('reservedId', 'myapp', 'appearance', 'id is a reserved static section id'),
    });
    // Every static section id is reserved.
    for (const reserved of [
      'companion',
      'appearance',
      'telemetry',
      'apps',
      'ingest',
      'postgres',
      'layout',
      'installed-apps',
      'credits',
    ]) {
      const refused = refusalOf(resolveOne(validDescriptor({ id: reserved })));
      expect(refused.code, reserved).toBe('reservedId');
    }
  });

  it('invalidId — malformed ids refuse with invalidId and the exact detail', () => {
    const cases: Array<[string, string | null]> = [
      ['myapp', 'myapp'],
      ['other.preferences', 'other.preferences'],
      ['myapp.Preferences', 'myapp.Preferences'],
      ['myapp.row--limit', 'myapp.row--limit'],
      ['myapp.row_limit', 'myapp.row_limit'],
      ['', null],
    ];
    for (const [id, contributionId] of cases) {
      const refusal = refusalOf(resolveOne(validDescriptor({ id })));
      expect(refusal.code, JSON.stringify(id)).toBe('invalidId');
      expect(refusal.contributionId, JSON.stringify(id)).toBe(contributionId);
      expect(refusal.message, JSON.stringify(id)).toBe(
        refusalMessage(
          'invalidId',
          'myapp',
          contributionId,
          'id must be "<appId>.<slug>" with slug lowercase kebab-case',
        ),
      );
    }
  });

  it('invalidId — a missing/non-string id reports id "(missing)" and never throws', () => {
    const missing = validDescriptor();
    delete (missing as unknown as Record<string, unknown>).id;
    const refusal = refusalOf(resolveOne(missing));
    expect(refusal.code).toBe('invalidId');
    expect(refusal.contributionId).toBeNull();
    expect(refusal.message).toContain('id "(missing)"');

    // A non-object declarative value is treated as an empty descriptor.
    const nonObject = resolveOne(42);
    expect(nonObject.entries).toEqual([]);
    expect(nonObject.refusals).toHaveLength(1);
    expect(nonObject.refusals[0]!.code).toBe('invalidId');
    expect(nonObject.refusals[0]!.message).toContain('id "(missing)"');
  });

  it('unknownGroup — refuses naming the offending group and the five-group domain', () => {
    const refusal = refusalOf(resolveOne(validDescriptor({ group: 'elsewhere' as never })));
    expect(refusal).toEqual({
      code: 'unknownGroup',
      appId: 'myapp',
      contributionId: 'myapp.preferences',
      message: refusalMessage(
        'unknownGroup',
        'myapp',
        'myapp.preferences',
        'unknown group "elsewhere" — expected one of: general, companion, agent-data, applications, about',
      ),
    });

    const missingGroup = validDescriptor();
    delete (missingGroup as unknown as Record<string, unknown>).group;
    const refusalMissing = refusalOf(resolveOne(missingGroup));
    expect(refusalMissing.code).toBe('unknownGroup');
    expect(refusalMissing.message).toContain('unknown group (missing)');
  });

  it('invalidPlacement — refuses with the offending placement value', () => {
    const refusal = refusalOf(resolveOne(validDescriptor({ placement: 'inline' as never })));
    expect(refusal).toEqual({
      code: 'invalidPlacement',
      appId: 'myapp',
      contributionId: 'myapp.preferences',
      message: refusalMessage(
        'invalidPlacement',
        'myapp',
        'myapp.preferences',
        'placement must be "section" or "in-section" (got "inline")',
      ),
    });

    const missingPlacement = validDescriptor();
    delete (missingPlacement as unknown as Record<string, unknown>).placement;
    const refusalMissing = refusalOf(resolveOne(missingPlacement));
    expect(refusalMissing.code).toBe('invalidPlacement');
    expect(refusalMissing.message).toContain('(got (missing))');
  });

  it('missingTargetSection — in-section without a non-blank targetSectionId', () => {
    for (const target of [undefined, '', '   ']) {
      const descriptor = validDescriptor({ placement: 'in-section', targetSectionId: target });
      const refusal = refusalOf(resolveOne(descriptor));
      expect(refusal.code, JSON.stringify(target)).toBe('missingTargetSection');
      expect(refusal.message, JSON.stringify(target)).toBe(
        refusalMessage(
          'missingTargetSection',
          'myapp',
          'myapp.preferences',
          'placement "in-section" requires a non-blank targetSectionId',
        ),
      );
    }
  });

  it('unknownTargetSection — an in-section target that is not a static section id', () => {
    const refusal = refusalOf(
      resolveOne(validDescriptor({ placement: 'in-section', targetSectionId: 'nope' })),
    );
    expect(refusal).toEqual({
      code: 'unknownTargetSection',
      appId: 'myapp',
      contributionId: 'myapp.preferences',
      message: refusalMessage(
        'unknownTargetSection',
        'myapp',
        'myapp.preferences',
        'targetSectionId "nope" is not a static section id',
      ),
    });
  });

  it('nonFiniteOrder — NaN, Infinity, -Infinity and a non-number refuse', () => {
    for (const order of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, '0' as never]) {
      const refusal = refusalOf(resolveOne(validDescriptor({ order })));
      expect(refusal.code, String(order)).toBe('nonFiniteOrder');
      expect(refusal.message, String(order)).toBe(
        refusalMessage('nonFiniteOrder', 'myapp', 'myapp.preferences', 'order must be a finite number'),
      );
    }
  });

  it('missingTitle — a missing or blank title refuses', () => {
    for (const title of ['', '   ', undefined]) {
      const refusal = refusalOf(resolveOne(validDescriptor({ title: title as never })));
      expect(refusal.code, JSON.stringify(title)).toBe('missingTitle');
      expect(refusal.message, JSON.stringify(title)).toBe(
        refusalMessage('missingTitle', 'myapp', 'myapp.preferences', 'title must be a non-blank string'),
      );
    }
  });

  it('invalidSaveSemantics — anything other than "immediate" refuses with the offending value', () => {
    const refusal = refusalOf(resolveOne(validDescriptor({ saveSemantics: 'deferred' as never })));
    expect(refusal).toEqual({
      code: 'invalidSaveSemantics',
      appId: 'myapp',
      contributionId: 'myapp.preferences',
      message: refusalMessage(
        'invalidSaveSemantics',
        'myapp',
        'myapp.preferences',
        'saveSemantics must be "immediate" (got "deferred")',
      ),
    });

    const missingSave = validDescriptor();
    delete (missingSave as unknown as Record<string, unknown>).saveSemantics;
    const refusalMissing = refusalOf(resolveOne(missingSave));
    expect(refusalMissing.code).toBe('invalidSaveSemantics');
    expect(refusalMissing.message).toContain('(got (missing))');
  });

  it('missingRender — a descriptor without a render function refuses', () => {
    const descriptor = validDescriptor();
    delete (descriptor as unknown as Record<string, unknown>).render;
    const refusal = refusalOf(resolveOne(descriptor));
    expect(refusal).toEqual({
      code: 'missingRender',
      appId: 'myapp',
      contributionId: 'myapp.preferences',
      message: refusalMessage('missingRender', 'myapp', 'myapp.preferences', 'render must be a function'),
    });
  });

  it('duplicateId — the later registration is refused naming the first-registered app', () => {
    // The id shape is `<appId>.<slug>`, so a duplicate id arises from duplicate
    // registration of the same application id (the #2826 double-registration shape).
    const registry = resolveSettingsContributions([
      makeApp('dupapp', 'First', {
        settingsContribution: validDescriptor({ id: 'dupapp.preferences', title: 'First' }),
      }),
      makeApp('dupapp', 'Second', {
        settingsContribution: validDescriptor({ id: 'dupapp.preferences', title: 'Second' }),
      }),
    ]);
    expect(registry.entries.map((entry) => entry.title)).toEqual(['First']);
    expect(registry.refusals).toEqual([
      {
        code: 'duplicateId',
        appId: 'dupapp',
        contributionId: 'dupapp.preferences',
        message: refusalMessage(
          'duplicateId',
          'dupapp',
          'dupapp.preferences',
          'duplicate id — first registered by app "dupapp"',
        ),
      },
    ]);
  });

  it('covers every refusal code in the contract (11 codes)', () => {
    const seen = new Set<SettingsContributionRefusalCode>();
    const collect = (registry: ReturnType<typeof resolveSettingsContributions>) => {
      for (const refusal of registry.refusals) seen.add(refusal.code);
    };
    collect(resolveOne(validDescriptor({ id: 'appearance' })));
    collect(resolveOne(validDescriptor({ id: 'bad' })));
    collect(resolveOne(validDescriptor({ group: 'nope' as never })));
    collect(resolveOne(validDescriptor({ placement: 'nope' as never })));
    collect(resolveOne(validDescriptor({ placement: 'in-section' })));
    collect(resolveOne(validDescriptor({ placement: 'in-section', targetSectionId: 'nope' })));
    collect(resolveOne(validDescriptor({ order: Number.NaN })));
    collect(resolveOne(validDescriptor({ title: '' })));
    collect(resolveOne(validDescriptor({ saveSemantics: 'x' as never })));
    {
      const descriptor = validDescriptor();
      delete (descriptor as unknown as Record<string, unknown>).render;
      collect(resolveOne(descriptor));
    }
    collect(
      resolveSettingsContributions([
        makeApp('dupapp', 'A', { settingsContribution: validDescriptor({ id: 'dupapp.x' }) }),
        makeApp('dupapp', 'B', { settingsContribution: validDescriptor({ id: 'dupapp.x' }) }),
      ]),
    );
    expect([...seen].sort()).toEqual([
      'duplicateId',
      'invalidId',
      'invalidPlacement',
      'invalidSaveSemantics',
      'missingRender',
      'missingTargetSection',
      'missingTitle',
      'nonFiniteOrder',
      'reservedId',
      'unknownGroup',
      'unknownTargetSection',
    ]);
  });
});

// ── Pinned validation order ──────────────────────────────────────────────────

describe('#3489 — pinned validation order (R-2.1)', () => {
  it('reservedId → invalidId → unknownGroup → invalidPlacement → missingTargetSection → nonFiniteOrder → missingTitle → invalidSaveSemantics → missingRender → duplicateId', () => {
    // Every earlier rule is broken too; the FIRST failing check wins each time.
    const allBroken = {
      id: 'appearance',
      title: '',
      group: 'nope',
      placement: 'inline',
      order: Number.NaN,
      saveSemantics: 'x',
      render: undefined,
    };
    expect(refusalOf(resolveOne(allBroken)).code).toBe('reservedId');

    expect(
      refusalOf(
        resolveOne({
          ...allBroken,
          id: 'bad',
          group: 'nope',
        }),
      ).code,
    ).toBe('invalidId');

    expect(
      refusalOf(
        resolveOne({
          id: 'myapp.x',
          title: '',
          group: 'nope',
          placement: 'inline',
          order: Number.NaN,
          saveSemantics: 'x',
        }),
      ).code,
    ).toBe('unknownGroup');

    expect(
      refusalOf(
        resolveOne({
          id: 'myapp.x',
          title: '',
          group: 'general',
          placement: 'inline',
          order: Number.NaN,
          saveSemantics: 'x',
        }),
      ).code,
    ).toBe('invalidPlacement');

    expect(
      refusalOf(
        resolveOne({
          id: 'myapp.x',
          title: '',
          group: 'general',
          placement: 'in-section',
          order: Number.NaN,
          saveSemantics: 'x',
        }),
      ).code,
    ).toBe('missingTargetSection');

    expect(
      refusalOf(
        resolveOne({
          id: 'myapp.x',
          title: '',
          group: 'general',
          placement: 'section',
          order: Number.NaN,
          saveSemantics: 'x',
        }),
      ).code,
    ).toBe('nonFiniteOrder');

    expect(
      refusalOf(
        resolveOne({
          id: 'myapp.x',
          title: '',
          group: 'general',
          placement: 'section',
          order: 0,
          saveSemantics: 'x',
        }),
      ).code,
    ).toBe('missingTitle');

    expect(
      refusalOf(
        resolveOne({
          id: 'myapp.x',
          title: 'Title',
          group: 'general',
          placement: 'section',
          order: 0,
          saveSemantics: 'x',
          render: undefined,
        }),
      ).code,
    ).toBe('invalidSaveSemantics');

    // missingRender is checked BEFORE duplicateId: the second registration has
    // both a duplicate id and no render — missingRender wins.
    const registry = resolveSettingsContributions([
      makeApp('dupapp', 'First', {
        settingsContribution: validDescriptor({ id: 'dupapp.preferences' }),
      }),
      makeApp('dupapp', 'Second', {
        settingsContribution: {
          ...validDescriptor({ id: 'dupapp.preferences' }),
          render: undefined,
        },
      }),
    ]);
    expect(registry.entries).toHaveLength(1);
    expect(registry.refusals).toHaveLength(1);
    expect(registry.refusals[0]!.code).toBe('missingRender');
  });
});

// ── Collision first-wins in both input orders ────────────────────────────────

describe('#3489 — duplicate id first-wins in both input orders (R-2.2, Q-14)', () => {
  it('accepts the first-registered descriptor and refuses the later one — both input orders', () => {
    // Duplicate registration of the same application id (#2826): both candidates
    // declare the same id and the first-registered one wins.
    const first = makeApp('dupapp', 'Alpha', {
      settingsContribution: validDescriptor({ id: 'dupapp.settings-panel', title: 'Alpha Panel' }),
    });
    const second = makeApp('dupapp', 'Beta', {
      settingsContribution: validDescriptor({ id: 'dupapp.settings-panel', title: 'Beta Panel' }),
    });

    const orderAB = resolveSettingsContributions([first, second]);
    expect(orderAB.entries.map((entry) => entry.title)).toEqual(['Alpha Panel']);
    expect(orderAB.refusals).toHaveLength(1);
    expect(orderAB.refusals[0]).toMatchObject({
      code: 'duplicateId',
      appId: 'dupapp',
      contributionId: 'dupapp.settings-panel',
    });
    expect(orderAB.refusals[0]!.message).toBe(
      refusalMessage(
        'duplicateId',
        'dupapp',
        'dupapp.settings-panel',
        'duplicate id — first registered by app "dupapp"',
      ),
    );

    const orderBA = resolveSettingsContributions([second, first]);
    expect(orderBA.entries.map((entry) => entry.title)).toEqual(['Beta Panel']);
    expect(orderBA.refusals).toHaveLength(1);
    expect(orderBA.refusals[0]).toMatchObject({
      code: 'duplicateId',
      appId: 'dupapp',
      contributionId: 'dupapp.settings-panel',
    });
    expect(orderBA.refusals[0]!.message).toBe(
      refusalMessage(
        'duplicateId',
        'dupapp',
        'dupapp.settings-panel',
        'duplicate id — first registered by app "dupapp"',
      ),
    );
  });

  it('a third registration of the same id is refused too, naming the first-registered app', () => {
    const registry = resolveSettingsContributions([
      makeApp('dupapp', 'Alpha', {
        settingsContribution: validDescriptor({ id: 'dupapp.shared', title: 'Alpha' }),
      }),
      makeApp('dupapp', 'Beta', {
        settingsContribution: validDescriptor({ id: 'dupapp.shared', title: 'Beta' }),
      }),
      makeApp('dupapp', 'Gamma', {
        settingsContribution: validDescriptor({ id: 'dupapp.shared', title: 'Gamma' }),
      }),
    ]);
    expect(registry.entries.map((entry) => entry.title)).toEqual(['Alpha']);
    expect(registry.refusals).toHaveLength(2);
    for (const refusal of registry.refusals) {
      expect(refusal.code).toBe('duplicateId');
      expect(refusal.appId).toBe('dupapp');
      expect(refusal.message).toContain('first registered by app "dupapp"');
    }
  });
});

// ── Comparator (R-2.3, Q-15) ─────────────────────────────────────────────────

describe('#3489 — deterministic comparator (R-2.3, Q-15)', () => {
  const entry = (
    group: SettingsContributionEntry['group'],
    order: number,
    title: string,
    id: string,
  ): Pick<SettingsContributionEntry, 'group' | 'order' | 'title' | 'id'> => ({
    group,
    order,
    title,
    id,
  });

  it('orders by group catalogue index first (General → Companion → Agent & data → Applications → About)', () => {
    const entries = [
      entry('about', 0, 'A', 'a.x'),
      entry('applications', 0, 'A', 'a.x'),
      entry('agent-data', 0, 'A', 'a.x'),
      entry('companion', 0, 'A', 'a.x'),
      entry('general', 0, 'A', 'a.x'),
    ];
    expect([...entries].sort(compareSettingsContributions).map((e) => e.group)).toEqual([
      'general',
      'companion',
      'agent-data',
      'applications',
      'about',
    ]);
  });

  it('orders by ascending `order` within the same group', () => {
    const entries = [
      entry('applications', 10, 'A', 'a.ten'),
      entry('applications', 0, 'B', 'a.zero'),
      entry('applications', 1, 'C', 'a.one'),
      entry('applications', 100, 'D', 'a.hundred'),
    ];
    expect([...entries].sort(compareSettingsContributions).map((e) => e.order)).toEqual([0, 1, 10, 100]);
  });

  it('tie-breaks on title in UTF-16 code-unit order, not locale collation', () => {
    // Code-unit order: 'B' (66) < 'a' (97) < 'b' (98). A localeCompare sort
    // would place 'a' before 'B'.
    const entries = [
      entry('general', 0, 'b', 'app.b'),
      entry('general', 0, 'B', 'app.B'),
      entry('general', 0, 'a', 'app.a'),
    ];
    expect([...entries].sort(compareSettingsContributions).map((e) => e.title)).toEqual(['B', 'a', 'b']);
  });

  it('tie-breaks on id in UTF-16 code-unit order when group, order and title are equal', () => {
    const entries = [
      entry('general', 0, 'Same', 'zeta.same'),
      entry('general', 0, 'Same', 'Alpha.same'),
      entry('general', 0, 'Same', 'beta.same'),
    ];
    expect([...entries].sort(compareSettingsContributions).map((e) => e.id)).toEqual([
      'Alpha.same',
      'beta.same',
      'zeta.same',
    ]);
  });

  it('returns 0 for identical keys and is stable across input order (resolver output identical)', () => {
    expect(compareSettingsContributions(entry('general', 0, 'T', 'a.t'), entry('general', 0, 'T', 'a.t'))).toBe(0);

    const apps = [
      makeApp('zeta', 'Zeta', {
        settingsContribution: validDescriptor({ id: 'zeta.panel', group: 'about', order: 1, title: 'Zeta' }),
      }),
      makeApp('alpha', 'Alpha', {
        settingsContribution: validDescriptor({ id: 'alpha.panel', group: 'general', order: 0, title: 'Alpha' }),
      }),
      makeApp('mid', 'Mid', {
        settingsContribution: validDescriptor({ id: 'mid.panel', group: 'general', order: 0, title: 'Alpha' }),
      }),
    ];
    const forward = resolveSettingsContributions(apps).entries.map((e) => e.id);
    const reversed = resolveSettingsContributions([...apps].reverse()).entries.map((e) => e.id);
    expect(forward).toEqual(['alpha.panel', 'mid.panel', 'zeta.panel']);
    expect(reversed).toEqual(forward);
  });

  it('uses no `localeCompare` and imports no React at runtime (source pins, comment-stripped)', () => {
    const source = readFileSync(
      resolve(process.cwd(), 'src/applications/settings-app/settingsContributions.ts'),
      'utf8',
    );
    const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    expect(code).not.toContain('localeCompare');
    // Type-only React import is allowed; a runtime import/require is not.
    expect(code).not.toMatch(/^import\s+(?!type\b)[\s\S]*?from\s+['"]react['"]/m);
    expect(code).not.toMatch(/\brequire\(\s*['"]react['"]\s*\)/);
    expect(code).toMatch(/^import\s+type\s+.*from\s+['"]react['"];$/m);
  });
});

// ── Legacy adapter (R-1.2, Q-5) ──────────────────────────────────────────────

describe('#3489 — legacy adapter (R-1.2, Q-5)', () => {
  it('adapts hasSettings + renderSettings into <appId>.settings at order 100, bound to the app', () => {
    let thisSeen: unknown = null;
    const legacyRender = function legacyRender(this: unknown): ReactElement {
      thisSeen = this;
      return null;
    };
    const app = makeApp('legacyapp', 'Legacy App', {
      hasSettings: true,
      renderSettings: legacyRender as unknown as () => ReactElement,
    });

    const registry = resolveSettingsContributions([app]);
    expect(registry.refusals).toEqual([]);
    expect(registry.entries).toHaveLength(1);
    const entry = registry.entries[0]!;
    expect(entry).toMatchObject({
      id: 'legacyapp.settings',
      appId: 'legacyapp',
      title: 'Legacy App',
      icon: LuActivity,
      group: 'applications',
      placement: 'section',
      order: 100,
      keywords: [],
      saveSemantics: 'immediate',
      testId: 'settings-nav-legacyapp.settings',
      legacy: true,
    });
    expect('targetSectionId' in entry).toBe(false);
    entry.render();
    expect(thisSeen).toBe(app);
  });

  it('declarative settingsContribution takes precedence over the legacy fields', () => {
    const declarativeRender = () => null;
    const legacyRender = vi.fn(() => null);
    const app = makeApp('bothapp', 'Both App', {
      hasSettings: true,
      renderSettings: legacyRender,
      settingsContribution: validDescriptor({
        id: 'bothapp.panel',
        title: 'Both Panel',
        render: declarativeRender,
      }),
    });

    const registry = resolveSettingsContributions([app]);
    expect(registry.refusals).toEqual([]);
    expect(registry.entries).toHaveLength(1);
    const entry = registry.entries[0]!;
    expect(entry.id).toBe('bothapp.panel');
    expect(entry.title).toBe('Both Panel');
    expect(entry.legacy).toBe(false);
    entry.render();
    expect(legacyRender).not.toHaveBeenCalled();
  });

  it('an invalid declarative descriptor is refused, never silently replaced by the legacy adapter', () => {
    const legacyRender = vi.fn(() => null);
    const app = makeApp('bothapp', 'Both App', {
      hasSettings: true,
      renderSettings: legacyRender,
      settingsContribution: validDescriptor({ id: 'not-valid' }),
    });

    const registry = resolveSettingsContributions([app]);
    expect(registry.entries).toEqual([]);
    expect(registry.refusals).toHaveLength(1);
    expect(registry.refusals[0]!.code).toBe('invalidId');
    expect(legacyRender).not.toHaveBeenCalled();
  });

  it('hasSettings: true without renderSettings yields NO row and NO refusal', () => {
    const registry = resolveSettingsContributions([makeApp('broken', 'Broken', { hasSettings: true })]);
    expect(registry.entries).toEqual([]);
    expect(registry.refusals).toEqual([]);
  });

  it('hasSettings: false with renderSettings yields NO row and NO refusal', () => {
    const registry = resolveSettingsContributions([
      makeApp('hidden', 'Hidden', { hasSettings: false, renderSettings: () => null }),
    ]);
    expect(registry.entries).toEqual([]);
    expect(registry.refusals).toEqual([]);
  });

  it('legacy entries sort after declarative entries in the same group (order 100)', () => {
    const registry = resolveSettingsContributions([
      makeApp('legacyapp', 'Legacy', { hasSettings: true, renderSettings: () => null }),
      makeApp('modernapp', 'Modern', {
        settingsContribution: validDescriptor({ id: 'modernapp.panel', title: 'Modern', order: 0 }),
      }),
    ]);
    expect(registry.entries.map((entry) => entry.id)).toEqual(['modernapp.panel', 'legacyapp.settings']);
    expect(registry.entries[1]!.legacy).toBe(true);
  });
});

// ── Refusal reporting (R-2.4, Q-13) ──────────────────────────────────────────

describe('#3489 — reportSettingsContributionRefusals once per unique message (R-2.4, Q-13)', () => {
  const refusalA: SettingsContributionRefusal = {
    code: 'invalidId',
    appId: 'app-a',
    contributionId: 'bad',
    message: 'Settings contribution refused (invalidId): app "app-a" id "bad": shared message',
  };
  const refusalADuplicate: SettingsContributionRefusal = { ...refusalA };
  const refusalB: SettingsContributionRefusal = {
    code: 'missingTitle',
    appId: 'app-b',
    contributionId: 'app-b.x',
    message: 'Settings contribution refused (missingTitle): app "app-b" id "app-b.x": title must be a non-blank string',
  };

  it('formatSettingsContributionRefusal returns the refusal message verbatim', () => {
    expect(formatSettingsContributionRefusal(refusalA)).toBe(refusalA.message);
    expect(formatSettingsContributionRefusal(refusalB)).toBe(refusalB.message);
  });

  it('reports each unique message once via console.error; a repeat call logs nothing; reset re-enables', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    reportSettingsContributionRefusals([refusalA, refusalADuplicate, refusalB]);
    expect(spy).toHaveBeenCalledTimes(2);
    expect(spy.mock.calls.map((call) => String(call[0]))).toEqual([refusalA.message, refusalB.message]);

    // Without a reset, the same messages are not logged again.
    reportSettingsContributionRefusals([refusalA, refusalB]);
    expect(spy).toHaveBeenCalledTimes(2);

    // A new distinct message is reported even without a reset.
    const refusalC: SettingsContributionRefusal = {
      code: 'missingRender',
      appId: 'app-c',
      contributionId: 'app-c.x',
      message: 'Settings contribution refused (missingRender): app "app-c" id "app-c.x": render must be a function',
    };
    reportSettingsContributionRefusals([refusalC]);
    expect(spy).toHaveBeenCalledTimes(3);

    resetReportedSettingsContributionRefusalsForTests();
    reportSettingsContributionRefusals([refusalA, refusalB]);
    expect(spy).toHaveBeenCalledTimes(5);
  });

  it('reports refusals produced by the resolver (a refused descriptor is never returned in entries)', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const registry = resolveSettingsContributions([
      makeApp('goodapp', 'Good', {
        settingsContribution: validDescriptor({ id: 'goodapp.panel', title: 'Good' }),
      }),
      makeApp('badapp', 'Bad', {
        settingsContribution: validDescriptor({ id: 'bad' }),
      }),
    ]);
    expect(registry.entries.map((entry) => entry.id)).toEqual(['goodapp.panel']);
    expect(registry.refusals).toHaveLength(1);

    reportSettingsContributionRefusals(registry.refusals);
    reportSettingsContributionRefusals(registry.refusals);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(String(spy.mock.calls[0]![0])).toBe(
      refusalMessage('invalidId', 'badapp', 'bad', 'id must be "<appId>.<slug>" with slug lowercase kebab-case'),
    );
  });
});

// ── toSettingsDiscoveredEntry + search folding (Q-4) ─────────────────────────

describe('#3489 — toSettingsDiscoveredEntry + searchSettings folding (R-1.1, Q-4)', () => {
  const apps = [
    makeApp('database-client', 'SQL Studio', {
      settingsContribution: validDescriptor({
        id: 'database-client.preferences',
        title: 'SQL Studio',
        group: 'applications',
        placement: 'section',
        order: 0,
        keywords: ['sql', 'database', 'query', 'row limit', 'page size', 'destructive'],
      }),
    }),
    makeApp('terminal', 'Terminal', {
      settingsContribution: validDescriptor({
        id: 'terminal.defaults',
        title: 'Terminal',
        group: 'applications',
        placement: 'section',
        order: 1,
        keywords: ['session', 'shell', 'working directory', 'terminal default', 'pty'],
      }),
    }),
    makeApp('theming', 'Theming', {
      settingsContribution: validDescriptor({
        id: 'theming.appearance',
        title: 'Theming',
        group: 'general',
        placement: 'in-section',
        targetSectionId: 'appearance',
        order: 0,
        keywords: ['theme', 'themes', 'accent', 'font', 'preset', 'colour', 'color'],
      }),
    }),
  ];
  const registry = resolveSettingsContributions(apps);
  const discovered = registry.entries.map(toSettingsDiscoveredEntry);

  it('projects an accepted entry into the SettingsDiscoveredEntry shape', () => {
    const sectionEntry = registry.entries.find((entry) => entry.id === 'database-client.preferences')!;
    expect(toSettingsDiscoveredEntry(sectionEntry)).toEqual({
      id: 'database-client.preferences',
      label: 'SQL Studio',
      icon: sectionEntry.icon,
      order: 0,
      group: 'applications',
      placement: 'section',
      testId: 'settings-nav-database-client.preferences',
      heading: 'shell',
      keywords: ['sql', 'database', 'query', 'row limit', 'page size', 'destructive'],
      settingLabels: [],
    });
    expect('targetSectionId' in toSettingsDiscoveredEntry(sectionEntry)).toBe(false);

    const inSectionEntry = registry.entries.find((entry) => entry.id === 'theming.appearance')!;
    const projected = toSettingsDiscoveredEntry(inSectionEntry);
    expect(projected).toMatchObject({
      id: 'theming.appearance',
      label: 'Theming',
      group: 'general',
      placement: 'in-section',
      targetSectionId: 'appearance',
      heading: 'shell',
      testId: 'settings-nav-theming.appearance',
    });
  });

  it('resolves the three contributions in comparator order with zero refusals', () => {
    expect(registry.refusals).toEqual([]);
    expect(registry.entries.map((entry) => entry.id)).toEqual([
      'theming.appearance',
      'database-client.preferences',
      'terminal.defaults',
    ]);
  });

  it('matches a section contribution by title and declared keywords, appending after static matches', () => {
    for (const query of ['row limit', 'SQL Studio', 'destructive', 'database query']) {
      const result = searchSettings(query, discovered);
      expect(result.matches.map((match) => match.sectionId), query).toEqual([
        'database-client.preferences',
      ]);
      expect(result.matches[0]!.matchedSettingLabels, query).toEqual([]);
    }
    expect(searchSettings('pty', discovered).matches.map((match) => match.sectionId)).toEqual([
      'terminal.defaults',
    ]);
    // The contribution id is not a searchable field — title + keywords only.
    expect(searchSettings('database-client.preferences', discovered).empty).toBe(true);

    // Section matches follow every static match in the supplied resolver order.
    const many = searchSettings('a', discovered);
    const ids = many.matches.map((match) => match.sectionId);
    const firstContribution = ids.findIndex((id) => id === 'database-client.preferences' || id === 'terminal.defaults');
    expect(firstContribution).toBeGreaterThan(-1);
    expect(ids.slice(0, firstContribution).every((id) => !id.includes('.'))).toBe(true);
    expect(ids.slice(firstContribution)).toEqual(['database-client.preferences', 'terminal.defaults']);
  });

  it('folds an in-section contribution title + keywords into its target static section and never yields its own row', () => {
    // matchedSettingLabels stays scoped to the static section's DECLARED setting
    // labels — the folded contribution contributes no invented sub-lines.
    const expectedLabels: Readonly<Record<string, readonly string[]>> = {
      accent: ['Accent Colors'],
      preset: ['Theme Presets'],
      theming: [],
      colour: [],
    };
    for (const query of Object.keys(expectedLabels)) {
      const result = searchSettings(query, discovered);
      const ids = result.matches.map((match) => match.sectionId);
      expect(ids, query).toContain('appearance');
      expect(ids, query).not.toContain('theming.appearance');
      expect(result.matches.find((match) => match.sectionId === 'appearance')!.matchedSettingLabels, query).toEqual(
        expectedLabels[query],
      );
    }
    // The folded keywords match the static Appearance section exactly once.
    const accent = searchSettings('accent', discovered);
    expect(accent.matches.filter((match) => match.sectionId === 'appearance')).toHaveLength(1);
    expect(accent.matches.map((match) => match.sectionId)).toEqual(['appearance']);
  });

  it('is deterministic across repeated calls', () => {
    expect(searchSettings('row limit', discovered)).toEqual(searchSettings('row limit', discovered));
    expect(searchSettings('accent', discovered)).toEqual(searchSettings('accent', discovered));
  });
});
