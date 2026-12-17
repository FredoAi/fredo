import React from 'react';
import { FredoApplicationClass, type SettingsContribution } from '../../shared/classes';
import { TerminalSettings } from './components/TerminalSettings';
import { TerminalEntry } from './components/TerminalEntry';
import { LuTerminal } from 'react-icons/lu';
import type { IconType } from 'react-icons';

export class TerminalFeature extends FredoApplicationClass {
  readonly id = 'terminal';
  readonly name = 'Terminal';
  readonly description = 'Run shell commands in an in-app terminal with resumable sessions.';
  readonly icon: IconType = LuTerminal;
  readonly isMultiWindow = false;
  readonly showable = true;
  readonly settingsContribution: SettingsContribution = {
    id: 'terminal.defaults',
    title: 'Terminal',
    group: 'applications',
    placement: 'section',
    order: 1,
    keywords: ['session', 'shell', 'working directory', 'terminal default', 'pty'],
    saveSemantics: 'immediate',
    render: () => <TerminalSettings />,
  };

  /**
   * In-window Terminal host (Spec #2947 ST-3, reworked by #2955 ST-4): the
   * render-time trampoline (`new-window` → `TerminalLauncher`) is RETIRED.
   * `TerminalEntry` always renders the real workspace (`TerminalWindow`); the
   * per-app presentation choice is owned by the ONE presentation-aware opener
   * (`Home.openApp`), which routes a `new-window` app to its native host before
   * this in-window entry is ever created. Every in-window entry point — the
   * launcher tile, the dock/toolbar desktop item, `open-app`/`openSelf` — flows
   * through that ONE opener, so the mode is honoured everywhere with no second
   * spawner and no event-target change.
   */
  render() {
    return <TerminalEntry />;
  }

  /**
   * Spec #3289 Landing A — the terminal is a DECLARED EXEMPT surface, so it exposes
   * NO agent-readable snapshot. The exemption is a READ-contract carve-out only: it
   * grants no terminal-control path (Q7 / terminal control = #3295, out of scope), and
   * the conformance check reports it `exempt` (never in-scope, never counted as
   * coverage). See `shared/app-agent/conformance.ts::EXEMPT_SURFACES`.
   */
  override agentComponents() {
    return [];
  }
}
