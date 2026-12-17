/**
 * SettingsContributionBoundary — the error boundary that contains a throwing
 * Settings contribution (Spec #3489 ST-3).
 *
 * A contribution's `render()` is invoked by an internal host component during
 * render, so a render-time throw is caught by the class boundary above it. The
 * fallback replaces ONLY that contribution with the shared `SettingsErrorState`
 * card (`settings-contribution-error-<contributionId>`, message
 * `SETTINGS_CONTRIBUTION_ERROR_MESSAGE`); the sidebar, search field, static
 * sections and every other contribution stay mounted and usable.
 *
 * Token-only paint: the card reuses `SettingsErrorState`'s existing token
 * surface (`tint('var(--status-error)', 10)`, `status.errorStrong`), so this
 * file carries zero colour literals and joins `AUDITED_FILES`
 * (`SettingsSurface.theming.test.tsx`). No motion, no focusable control, no
 * new key handling.
 */

import React, { Component } from 'react';
import type { ReactElement } from 'react';
import { SettingsErrorState } from './SettingsSectionStates';

/** Copy shown in the local error card when a contribution throws. */
export const SETTINGS_CONTRIBUTION_ERROR_MESSAGE = "This app's settings could not be displayed.";

export interface SettingsContributionBoundaryProps {
  /** Contribution id — names the fallback testid (`settings-contribution-error-<id>`). */
  readonly contributionId: string;
  /** The contribution's bound render function, invoked by the internal host. */
  readonly render: () => ReactElement;
}

interface SettingsContributionHostProps {
  readonly render: () => ReactElement;
}

/**
 * Internal host: calls the contribution's `render()` during its own render so a
 * throw propagates to the enclosing `SettingsContributionBoundary` and is
 * replaced by the local error card instead of unmounting the shell.
 */
const SettingsContributionHost: React.FC<SettingsContributionHostProps> = ({ render }) => (
  <>{render()}</>
);

interface SettingsContributionBoundaryState {
  readonly hasError: boolean;
}

export class SettingsContributionBoundary extends Component<
  SettingsContributionBoundaryProps,
  SettingsContributionBoundaryState
> {
  state: SettingsContributionBoundaryState = { hasError: false };

  static getDerivedStateFromError(): SettingsContributionBoundaryState {
    return { hasError: true };
  }

  render(): React.ReactNode {
    const { contributionId, render } = this.props;
    if (this.state.hasError) {
      return (
        <SettingsErrorState
          testId={`settings-contribution-error-${contributionId}`}
          message={SETTINGS_CONTRIBUTION_ERROR_MESSAGE}
        />
      );
    }
    return <SettingsContributionHost render={render} />;
  }
}
