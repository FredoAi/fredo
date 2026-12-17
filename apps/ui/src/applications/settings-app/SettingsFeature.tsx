import React from 'react';
import type { ReactElement } from 'react';
import type { IconType } from 'react-icons';
import { LuSettings } from 'react-icons/lu';
import { FredoApplicationClass } from '../../shared/classes';
import { SettingsSurface } from './components/SettingsSurface';

/**
 * SettingsFeature — Settings as a first-class Fredo app (Spec #2868 ST-1).
 *
 * Settings used to be a modal mounted by the floating gear. It is now registered
 * like every other app — a `showable` singleton opened in Fredo's own window kernel
 * exactly like Mission Monitor. The shell (sidebar nav + static/auto-discovered
 * sections; every section applies its controls immediately with inline
 * saved/saving/error feedback) lives in feature-owned `SettingsSurface`.
 *
 * The stable `id = 'settings'` doubles as the window key, so `windowStore`'s
 * open/focus dedup raises the existing window instead of spawning a duplicate.
 */
export class SettingsFeature extends FredoApplicationClass {
  readonly id = 'settings';
  readonly name = 'Settings';
  readonly description =
    'Configure Fredo: the companion, appearance, telemetry and per-app options.';
  readonly icon: IconType = LuSettings;
  readonly showable = true;
  readonly isMultiWindow = false;

  render(): ReactElement {
    return <SettingsSurface />;
  }

  // Spec #3289 Landing A — the app-author snapshot surface (through the ONE seam).
  override agentComponents() {
    return [this.agentSurfaceComponent()];
  }
}

export const settingsFeature = new SettingsFeature();
