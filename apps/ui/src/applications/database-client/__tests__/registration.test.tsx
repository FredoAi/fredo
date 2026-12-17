/**
 * database-client registration tests (Spec #2950, ST-7; re-cut by #3489 ST-5).
 *
 * Pins the auto-discovery contract: the feature's `index.ts` registers the
 * singleton (so the eager `import.meta.glob` in `allApplications.ts` finds it with
 * NO central-list edit), the singleton is a non-multi-window feature that
 * declares the declarative `settingsContribution` (Spec #3489 ST-4), and the
 * settings registry stays ADDITIVE (G-220) — a legacy `hasSettings` +
 * `renderSettings()` application is still adapted alongside the declarative
 * entry and is not removed or masked.
 *
 * #3489 ST-5 re-cut: the retired `hasSettings`/`renderSettings()` assertions are
 * replaced by the declarative descriptor + `resolveSettingsContributions`
 * assertions; the additive (G-220) property is preserved through the legacy
 * adapter.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, screen } from '@testing-library/react';
import { renderWithChakra } from '@/shared/test-utils/renderWithChakra';
import type { FredoApplicationClass } from '@/shared/classes/FredoApplicationClass';
import { getApplications, registerApplication } from '../../applicationRegistry';
import { resolveSettingsContributions } from '../../settings-app/settingsContributions';

afterEach(() => cleanup());

describe('database-client registration', () => {
  it('registers the singleton and keeps the settings section additive (G-220)', async () => {
    // Simulate an already-registered legacy application that owns a settings section.
    const existing = {
      id: 'existing-settings',
      name: 'Existing',
      hasSettings: true,
      renderSettings: () => null,
      showable: true,
    } as unknown as FredoApplicationClass;
    registerApplication(existing);

    const { databaseClientFeature } = await import('../index');

    expect(databaseClientFeature.id).toBe('database-client');
    expect(databaseClientFeature.name).toBe('SQL Studio');
    expect(databaseClientFeature.isMultiWindow).toBe(false);
    expect(databaseClientFeature.hasSettings).toBe(false);
    expect(databaseClientFeature.renderSettings).toBeUndefined();
    expect(databaseClientFeature.settingsContribution).toBeDefined();
    expect(databaseClientFeature.settingsContribution!.id).toBe('database-client.preferences');
    expect(databaseClientFeature.settingsContribution!.title).toBe('SQL Studio');
    expect(databaseClientFeature.settingsContribution!.group).toBe('applications');
    expect(databaseClientFeature.settingsContribution!.placement).toBe('section');
    expect(typeof databaseClientFeature.settingsContribution!.render).toBe('function');
    expect(typeof databaseClientFeature.render).toBe('function');

    const features = getApplications();
    expect(features.some((feature) => feature.id === 'database-client')).toBe(true);

    // Additive (G-220): the migrated declarative entry and the legacy-adapted
    // application both resolve; neither is dropped or masked.
    const registry = resolveSettingsContributions(features);
    expect(registry.entries.map((entry) => entry.id)).toEqual(
      expect.arrayContaining(['database-client.preferences', 'existing-settings.settings']),
    );
    expect(registry.entries.find((entry) => entry.id === 'existing-settings.settings')!.legacy).toBe(
      true,
    );
    expect(registry.entries.find((entry) => entry.id === 'database-client.preferences')!.legacy).toBe(
      false,
    );
  });

  it('settingsContribution.render returns the auto-discovered DatabaseClientSettings panel', async () => {
    const { databaseClientFeature } = await import('../index');
    renderWithChakra(<>{databaseClientFeature.settingsContribution!.render()}</>);
    expect(await screen.findByTestId('dbclient-settings')).toBeInTheDocument();
  });
});
