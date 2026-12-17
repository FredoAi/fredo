import React from 'react';
import type { ReactElement } from 'react';
import { LuPalette } from 'react-icons/lu';
import { FredoApplicationClass, type SettingsContribution } from '../../shared/classes';
import { ThemingSettings } from './components/ThemingSettings';

/**
 * ThemingFeature — non-showable settings-only feature.
 * Adds a "Theming" tab to the Settings modal with live color and font customization.
 */
export class ThemingFeature extends FredoApplicationClass {
  readonly id = 'theming';
  readonly name = 'Theming';
  readonly description = "Customise Fredo's colours, fonts and overall appearance.";
  readonly icon = LuPalette;
  readonly showable = false;
  readonly settingsContribution: SettingsContribution = {
    id: 'theming.appearance',
    title: 'Theming',
    group: 'general',
    placement: 'in-section',
    targetSectionId: 'appearance',
    order: 0,
    keywords: ['theme', 'themes', 'accent', 'font', 'preset', 'colour', 'color'],
    saveSemantics: 'immediate',
    render: () => <ThemingSettings />,
  };

  render(): ReactElement {
    return React.createElement(React.Fragment, null);
  }

  // Spec #3289 Landing A — the app-author snapshot surface (through the ONE seam).
  override agentComponents() {
    return [this.agentSurfaceComponent()];
  }
}
