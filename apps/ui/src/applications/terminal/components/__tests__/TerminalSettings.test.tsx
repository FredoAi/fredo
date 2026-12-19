/**
 * TerminalSettings tests (Spec 2942 ST-4; Spec #3487 ST-2 immediate apply +
 * failure surfacing).
 *
 * The panel offers THREE session-type choices — Terminal (plain shell),
 * OpenCode, and GitHub Copilot — reusing the `terminal_default_cli` key with a
 * widened value domain (NO new key, NO migration). Spec #3487 ST-2 migrates the
 * panel off the retired Save footer to per-control immediate apply through TWO
 * independent `useSettingsWrite` controllers (kind + directory):
 *  - the default session type commits on `onValueChange` when the normalized
 *    value changes (`source: 'defaultSessionType'`);
 *  - the working directory keeps a local draft and commits on blur or Enter
 *    (`source: 'workingDirectory'`; blank commits verbatim).
 * Each field renders through the shipped #3471 `SettingsControlField` with its
 * own error/feedback testids, and the section live region is
 * `terminal-settings-status` (`SettingsStatusRegion`).
 *
 * R-4.3: changing a default writes ONLY the two settings keys — it never mutates
 * a live session or a persisted record.
 *
 * Spec #2955 ST-3 — the Terminal-only presentation control is SUBSUMED by the
 * platform-wide Settings → Apps section. The superseded Presentation block and
 * its confirm dialog are GONE; Terminal is now one row in the Apps section
 * (covered by `AppPresentationSettings.test.tsx`). This file asserts the
 * subsumption: no competing presentation control remains here.
 *
 * A11Y-REDUCED-MOTION corroborating pin (Q-26): the feedback text is asserted
 * directly on the DOM after flushing only microtasks — no fake timers, no
 * timer advance, and no transition/animation wait.
 */

import type { ReactElement } from 'react';
import { ChakraProvider, createSystem, defaultBaseConfig } from '@chakra-ui/react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { system } from '@/app/theme/system';
import { renderWithChakra } from '@/shared/test-utils/renderWithChakra';
import { adapterBridge } from '@/shared/utils/adapterBridge';
import { TerminalSettings } from '../TerminalSettings';

let settings: Record<string, string> = {};
const saved: Array<{ key: string; value: string }> = [];
const commands: string[] = [];
let failSave: Error | string | null = null;
let holdSave = false;
let releaseSave: (() => void) | null = null;

const invoke = vi.fn(async (command: string, args?: Record<string, unknown>) => {
  commands.push(command);
  if (command === 'get_setting') return settings[String(args?.key)] ?? null;
  if (command === 'save_setting') {
    if (holdSave) {
      await new Promise<void>((resolve) => {
        releaseSave = resolve;
      });
    }
    if (failSave !== null) throw failSave;
    const key = String(args?.key ?? '');
    const value = String(args?.value ?? '');
    saved.push({ key, value });
    settings[key] = value;
    return 'ok';
  }
  return undefined;
});

/** Flush the async write/read promise chain without timers (microtasks only). */
async function flushAsync(): Promise<void> {
  await act(async () => {
    for (let i = 0; i < 12; i += 1) {
      await Promise.resolve();
    }
  });
}

async function renderSettings() {
  const result = renderWithChakra(<TerminalSettings />);
  await flushAsync();
  return result;
}

function radio(value: string): HTMLInputElement | null {
  return document.querySelector<HTMLInputElement>(`input[type="radio"][value="${value}"]`);
}

/** Click a radio's owning label — jsdom forwards label clicks to the control. */
function choose(value: string) {
  const input = radio(value);
  if (!input) throw new Error(`no radio for ${value}`);
  fireEvent.click(input.closest('label') ?? input);
}

function workDirInput(): HTMLInputElement {
  return screen.getByTestId('terminal-working-directory-input') as HTMLInputElement;
}

function liveRegion(): HTMLElement {
  return screen.getByTestId('terminal-settings-status');
}

/**
 * Radius-pin instrument (Spec #3487 round 2 — the `[pin]` row's
 * `borderRadius="md"` radius trait).
 *
 * jsdom 24 cannot parse the `@layer recipes` stylesheets Chakra emits, so the
 * stock recipe's `border-radius: var(--chakra-radii-l2)` never computes here.
 * The pin therefore renders the panel under a token-only system that LIFTS the
 * radii tokens from the app system (`system.token('radii.md')` /
 * `system.token('radii.sm')`, layers disabled so no recipe is emitted): a
 * `borderRadius="md"` control then emits the same `var(--chakra-radii-md)`
 * custom-property reference the product `Provider` emits, and an unset control
 * emits no radius at all. The token value is resolved through the app system's
 * emitted token CSS — `--chakra-radii-md` = `0.375rem` (6 px at the 16 px root)
 * and the stock recipe default `--chakra-radii-l2` (aliased to
 * `--chakra-radii-sm`) = `0.25rem` (4 px) — so the assertion names the token,
 * never a px literal.
 */
const radiusPinSystem = createSystem({
  ...defaultBaseConfig,
  disableLayers: true,
  preflight: false,
  globalCss: {},
  theme: {
    tokens: {
      radii: {
        md: { value: system.token('radii.md') as string },
        sm: { value: system.token('radii.sm') as string },
      },
    },
  },
});

const MD_RADIUS_REF = 'var(--chakra-radii-md)';
const STOCK_L2_RADIUS_REF = 'var(--chakra-radii-l2)';

/** Resolve a `var(--chakra-radii-*)` reference against the app system's emitted token CSS. */
function resolveRadiusRef(radius: string): string | undefined {
  const match = /^var\((--chakra-radii-[a-z0-9]+)\)$/.exec(radius);
  if (!match) return undefined;
  const tokenCss = system.getTokenCss() as unknown as {
    '@layer tokens'?: Record<string, Record<string, string>>;
  };
  const base = tokenCss['@layer tokens']?.['&:where(html, .chakra-theme)'] ?? {};
  let value: string | undefined = base[match[1]];
  const alias = /^var\((--chakra-radii-[a-z0-9]+)\)$/.exec(value ?? '');
  if (alias) value = base[alias[1]];
  return value;
}

async function renderRadiusPin(ui: ReactElement) {
  const result = render(<ChakraProvider value={radiusPinSystem}>{ui}</ChakraProvider>);
  await flushAsync();
  return result;
}

beforeEach(() => {
  settings = {};
  saved.length = 0;
  commands.length = 0;
  failSave = null;
  holdSave = false;
  releaseSave = null;
  localStorage.clear();
  invoke.mockClear();
  adapterBridge.setInvoke(invoke as never);
  adapterBridge.setListen((async () => () => {}) as never);
});

afterEach(() => {
  cleanup();
  adapterBridge.setInvoke(undefined as never);
  adapterBridge.setListen(undefined as never);
  vi.clearAllMocks();
  localStorage.clear();
});

describe('TerminalSettings — controls, wrappers and no Save button', () => {
  it('renders the three session-type choices, working-directory input, idle live region and no Save button', async () => {
    await renderSettings();

    expect(screen.getByText('Default session type')).toBeTruthy();
    expect(screen.getByText('New sessions start as this type.')).toBeTruthy();
    expect(screen.getByText('Working directory')).toBeTruthy();
    expect(screen.getByText('Used to prefill new sessions. Blank = home folder.')).toBeTruthy();

    expect(radio('shell')).toBeTruthy();
    expect(radio('opencode')).toBeTruthy();
    expect(radio('copilot')).toBeTruthy();
    expect(screen.getByText('Terminal')).toBeTruthy();
    expect(screen.getByText('OpenCode')).toBeTruthy();
    expect(screen.getByText('GitHub Copilot')).toBeTruthy();

    // The QA hooks are present for every value (Spec 2942 §10).
    for (const value of ['shell', 'opencode', 'copilot']) {
      expect(
        document.querySelector(`[data-testid="terminal-default-type-${value}"]`),
      ).toBeTruthy();
    }

    // Working-directory hook + preserved placeholder.
    const input = workDirInput();
    expect(input).toHaveAttribute('placeholder', 'C:\\Users\\you\\my-repo');

    // Idle: no feedback, no error, live region mounted and empty.
    expect(screen.queryByTestId('terminal-default-type-feedback')).toBeNull();
    expect(screen.queryByTestId('terminal-default-type-error')).toBeNull();
    expect(screen.queryByTestId('terminal-working-directory-feedback')).toBeNull();
    expect(screen.queryByTestId('terminal-working-directory-error')).toBeNull();
    expect(liveRegion()).toHaveAttribute('role', 'status');
    expect(liveRegion().textContent).toBe('');

    // R-3.1 / R-1.6: no Save button anywhere in the panel — the only buttons are
    // the two per-control reset triggers and the section-reset trigger.
    // (Spec #3526 ST-5 refreshed this assertion: the panel now ships its resets.)
    const buttons = screen.queryAllByRole('button');
    expect(buttons.map((b) => b.getAttribute('data-testid'))).toEqual([
      'terminal-default-type-reset',
      'terminal-working-directory-reset',
      'terminal-section-reset',
    ]);
    expect(screen.queryByRole('button', { name: /save/i })).toBeNull();
  });

  it('defaults to Terminal (plain shell) when no default type has been chosen', async () => {
    await renderSettings();
    expect(radio('shell')).toHaveAttribute('aria-checked', 'true');
    expect(radio('opencode')).toHaveAttribute('aria-checked', 'false');
    expect(radio('copilot')).toHaveAttribute('aria-checked', 'false');
  });

  it('falls back to Terminal for a corrupt stored value', async () => {
    settings = { terminal_default_cli: 'not-a-kind' };
    await renderSettings();
    expect(radio('shell')).toHaveAttribute('aria-checked', 'true');
  });

  it('resolves a legacy stored value (copilot) — the key is reused, not migrated', async () => {
    settings = { terminal_default_cli: 'copilot' };
    await renderSettings();
    expect(radio('copilot')).toHaveAttribute('aria-checked', 'true');
  });

  it('loads the working directory + default type from the persisted values', async () => {
    settings = { terminal_work_dir: 'C:\\repo', terminal_default_cli: 'copilot' };
    await renderSettings();

    expect(workDirInput().value).toBe('C:\\repo');
    expect(radio('copilot')).toHaveAttribute('aria-checked', 'true');
  });
});

describe('TerminalSettings — immediate apply per control', () => {
  it('persists a changed default session type immediately and shows Saved at that control', async () => {
    settings = { terminal_work_dir: 'C:\\repo', terminal_default_cli: 'shell' };
    await renderSettings();

    choose('copilot');
    await flushAsync();

    expect(saved).toEqual([{ key: 'terminal_default_cli', value: 'copilot' }]);
    expect(settings.terminal_default_cli).toBe('copilot');
    expect(radio('copilot')).toHaveAttribute('aria-checked', 'true');
    expect(radio('shell')).toHaveAttribute('aria-checked', 'false');

    // Direct-DOM feedback assertion — no timers/transitions advanced.
    const feedback = screen.getByTestId('terminal-default-type-feedback');
    expect(feedback).toHaveAttribute('role', 'status');
    expect(feedback.textContent).toBe('Saved');
    expect(screen.queryByTestId('terminal-default-type-error')).toBeNull();
    expect(screen.queryByTestId('terminal-working-directory-feedback')).toBeNull();
    expect(liveRegion()).toHaveAttribute('role', 'status');
    expect(liveRegion().textContent).toBe('Saved');
  });

  it('commits the working directory on blur without a per-keystroke write', async () => {
    await renderSettings();
    const input = workDirInput();

    fireEvent.change(input, { target: { value: 'C:\\Code\\fredo-probe' } });
    expect(input.value).toBe('C:\\Code\\fredo-probe');
    // No write and no feedback while the user is still typing.
    expect(saved).toHaveLength(0);
    expect(screen.queryByTestId('terminal-working-directory-feedback')).toBeNull();
    expect(liveRegion().textContent).toBe('');

    fireEvent.blur(input);
    await flushAsync();

    expect(saved).toEqual([{ key: 'terminal_work_dir', value: 'C:\\Code\\fredo-probe' }]);
    expect(settings.terminal_work_dir).toBe('C:\\Code\\fredo-probe');
    const feedback = screen.getByTestId('terminal-working-directory-feedback');
    expect(feedback).toHaveAttribute('role', 'status');
    expect(feedback.textContent).toBe('Saved');
    expect(screen.queryByTestId('terminal-working-directory-error')).toBeNull();
    expect(screen.queryByTestId('terminal-default-type-feedback')).toBeNull();
    expect(liveRegion().textContent).toBe('Saved');
  });

  it('commits the working directory on Enter (same commit as blur)', async () => {
    await renderSettings();
    const input = workDirInput();

    fireEvent.change(input, { target: { value: 'C:\\Code\\fredo-probe' } });
    expect(saved).toHaveLength(0);
    fireEvent.keyDown(input, { key: 'Enter' });
    await flushAsync();

    expect(settings.terminal_work_dir).toBe('C:\\Code\\fredo-probe');
    expect(saved).toEqual([{ key: 'terminal_work_dir', value: 'C:\\Code\\fredo-probe' }]);

    fireEvent.change(input, { target: { value: 'C:\\Code\\fredo-probe2' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    await flushAsync();

    expect(settings.terminal_work_dir).toBe('C:\\Code\\fredo-probe2');
    expect(saved).toEqual([
      { key: 'terminal_work_dir', value: 'C:\\Code\\fredo-probe' },
      { key: 'terminal_work_dir', value: 'C:\\Code\\fredo-probe2' },
    ]);
    expect(screen.getByTestId('terminal-working-directory-feedback').textContent).toBe('Saved');
  });

  it('commits a blank working directory verbatim (no trim) and keeps the placeholder', async () => {
    settings = { terminal_work_dir: 'C:\\repo' };
    await renderSettings();
    const input = workDirInput();
    expect(input).toHaveAttribute('placeholder', 'C:\\Users\\you\\my-repo');

    fireEvent.change(input, { target: { value: '' } });
    fireEvent.blur(input);
    await flushAsync();

    expect(saved).toEqual([{ key: 'terminal_work_dir', value: '' }]);
    expect(settings.terminal_work_dir).toBe('');
    expect(input.value).toBe('');
    expect(input).toHaveAttribute('placeholder', 'C:\\Users\\you\\my-repo');
  });

  it('issues NO write when the committed value equals the last persisted one (R-1.7)', async () => {
    await renderSettings();
    const input = workDirInput();

    // Selecting the already-selected type and blurring the unchanged input.
    choose('shell');
    await flushAsync();
    fireEvent.blur(input);
    await flushAsync();

    expect(saved).toHaveLength(0);
    expect(screen.queryByTestId('terminal-default-type-feedback')).toBeNull();
    expect(screen.queryByTestId('terminal-working-directory-feedback')).toBeNull();
    expect(liveRegion().textContent).toBe('');

    // One changed commit writes once; an equal re-commit does not write again.
    fireEvent.change(input, { target: { value: 'C:\\Code\\fredo-probe' } });
    fireEvent.blur(input);
    await flushAsync();
    expect(saved).toHaveLength(1);

    fireEvent.blur(input);
    await flushAsync();
    expect(saved).toHaveLength(1);
  });

  it('clears the Saved line as soon as the draft is edited (R-1.6)', async () => {
    await renderSettings();
    const input = workDirInput();

    fireEvent.change(input, { target: { value: 'C:\\Code\\fredo-probe' } });
    fireEvent.blur(input);
    await flushAsync();
    expect(screen.getByTestId('terminal-working-directory-feedback').textContent).toBe('Saved');
    expect(liveRegion().textContent).toBe('Saved');

    fireEvent.change(input, { target: { value: 'C:\\Code\\fredo-probe-2' } });
    expect(screen.queryByTestId('terminal-working-directory-feedback')).toBeNull();
    expect(liveRegion().textContent).toBe('');
  });

  it('shows Saving… at the committing control while the write is in flight (Q-3)', async () => {
    await renderSettings();
    const input = workDirInput();
    holdSave = true;

    fireEvent.change(input, { target: { value: 'C:\\Code\\fredo-slow' } });
    fireEvent.blur(input);
    await flushAsync();

    const feedback = screen.getByTestId('terminal-working-directory-feedback');
    expect(feedback).toHaveAttribute('role', 'status');
    expect(feedback.textContent).toBe('Saving…');
    expect(screen.queryByTestId('terminal-working-directory-error')).toBeNull();
    expect(liveRegion()).toHaveAttribute('role', 'status');
    expect(liveRegion().textContent).toBe('Saving…');

    holdSave = false;
    releaseSave?.();
    releaseSave = null;
    await flushAsync();

    expect(screen.getByTestId('terminal-working-directory-feedback').textContent).toBe('Saved');
    expect(liveRegion().textContent).toBe('Saved');
    expect(settings.terminal_work_dir).toBe('C:\\Code\\fredo-slow');
  });

  it('changing the default mutates no existing session or record (R-4.3)', async () => {
    settings = { terminal_work_dir: 'C:\\repo', terminal_default_cli: 'opencode' };
    await renderSettings();

    choose('shell');
    await flushAsync();
    expect(settings.terminal_default_cli).toBe('shell');

    // The panel issues settings reads/writes ONLY — never a session/record
    // mutation command (no spawn/close/resume/delete).
    expect(commands.filter((c) => c !== 'get_setting' && c !== 'save_setting')).toEqual([]);
    expect(
      saved.every((s) => s.key === 'terminal_work_dir' || s.key === 'terminal_default_cli'),
    ).toBe(true);
  });
});

describe('TerminalSettings — failure surfacing and recovery', () => {
  it('surfaces a rejected save_setting at the working-directory control with role="alert", verbatim text and the draft kept', async () => {
    await renderSettings();
    const input = workDirInput();
    failSave = new Error('disk full');

    fireEvent.change(input, { target: { value: 'C:\\Code\\fredo-draft' } });
    fireEvent.blur(input);
    await flushAsync();

    const errorNode = screen.getByTestId('terminal-working-directory-error');
    expect(errorNode).toHaveAttribute('role', 'alert');
    expect(errorNode).toHaveTextContent("Couldn't save this setting: disk full");
    expect(screen.queryByTestId('terminal-working-directory-feedback')).toBeNull();
    expect(screen.queryByTestId('terminal-default-type-error')).toBeNull();

    expect(liveRegion()).toHaveAttribute('role', 'alert');
    expect(liveRegion().textContent).toBe("Couldn't save this setting: disk full");

    // R-2.2: the edited draft stays in the control; the persisted value is unchanged.
    expect(input.value).toBe('C:\\Code\\fredo-draft');
    expect(settings.terminal_work_dir).toBeUndefined();
    expect(saved).toHaveLength(0);
  });

  it('surfaces a failed default session type at the kind control and keeps the selection', async () => {
    await renderSettings();
    failSave = 'forced save failure probe-3487';

    choose('copilot');
    await flushAsync();

    const errorNode = screen.getByTestId('terminal-default-type-error');
    expect(errorNode).toHaveAttribute('role', 'alert');
    expect(errorNode).toHaveTextContent(
      "Couldn't save this setting: forced save failure probe-3487",
    );
    expect(screen.queryByTestId('terminal-default-type-feedback')).toBeNull();
    expect(screen.queryByTestId('terminal-working-directory-error')).toBeNull();

    // The edited selection stays; the group marks its hidden inputs invalid.
    expect(radio('copilot')).toHaveAttribute('aria-checked', 'true');
    expect(radio('copilot')).toHaveAttribute('aria-invalid', 'true');

    expect(liveRegion()).toHaveAttribute('role', 'alert');
    expect(liveRegion().textContent).toBe(
      "Couldn't save this setting: forced save failure probe-3487",
    );
    expect(settings.terminal_default_cli).toBeUndefined();
    expect(saved).toHaveLength(0);
  });

  it('keeps the failed draft for retry and clears the error on the next successful write (R-2.2)', async () => {
    await renderSettings();
    const input = workDirInput();
    failSave = new Error('disk full');

    fireEvent.change(input, { target: { value: 'C:\\Code\\fredo-draft' } });
    fireEvent.blur(input);
    await flushAsync();
    expect(screen.getByTestId('terminal-working-directory-error')).toBeInTheDocument();

    failSave = null;
    fireEvent.blur(input);
    await flushAsync();

    expect(screen.queryByTestId('terminal-working-directory-error')).toBeNull();
    expect(screen.getByTestId('terminal-working-directory-feedback').textContent).toBe('Saved');
    expect(liveRegion()).toHaveAttribute('role', 'status');
    expect(liveRegion().textContent).toBe('Saved');
    expect(settings.terminal_work_dir).toBe('C:\\Code\\fredo-draft');
    expect(saved).toEqual([{ key: 'terminal_work_dir', value: 'C:\\Code\\fredo-draft' }]);
  });

  it('keeps the error while the draft is edited, then clears it on a successful retry', async () => {
    await renderSettings();
    const input = workDirInput();
    failSave = new Error('disk full');

    fireEvent.change(input, { target: { value: 'C:\\Code\\fredo-draft' } });
    fireEvent.blur(input);
    await flushAsync();
    expect(screen.getByTestId('terminal-working-directory-error')).toBeInTheDocument();

    // Editing after an error keeps both the error line and the new draft.
    fireEvent.change(input, { target: { value: 'C:\\Code\\fredo-draft-2' } });
    expect(screen.getByTestId('terminal-working-directory-error')).toBeInTheDocument();
    expect(input.value).toBe('C:\\Code\\fredo-draft-2');

    failSave = null;
    fireEvent.blur(input);
    await flushAsync();

    expect(screen.queryByTestId('terminal-working-directory-error')).toBeNull();
    expect(screen.getByTestId('terminal-working-directory-feedback').textContent).toBe('Saved');
    expect(settings.terminal_work_dir).toBe('C:\\Code\\fredo-draft-2');
    expect(saved).toEqual([{ key: 'terminal_work_dir', value: 'C:\\Code\\fredo-draft-2' }]);
  });

  it('keeps the two controllers independent: a directory success leaves the kind error untouched and retrying kind clears it', async () => {
    await renderSettings();
    const input = workDirInput();
    failSave = new Error('kind down');

    choose('copilot');
    await flushAsync();
    expect(screen.getByTestId('terminal-default-type-error')).toBeInTheDocument();

    failSave = null;
    fireEvent.change(input, { target: { value: 'C:\\Code\\fredo-ok' } });
    fireEvent.blur(input);
    await flushAsync();

    // The directory succeeded; the kind error is untouched and still announced.
    expect(settings.terminal_work_dir).toBe('C:\\Code\\fredo-ok');
    expect(settings.terminal_default_cli).toBeUndefined();
    expect(screen.getByTestId('terminal-working-directory-feedback').textContent).toBe('Saved');
    expect(screen.getByTestId('terminal-default-type-error')).toBeInTheDocument();
    expect(screen.queryByTestId('terminal-default-type-feedback')).toBeNull();
    expect(liveRegion()).toHaveAttribute('role', 'alert');
    expect(liveRegion().textContent).toBe("Couldn't save this setting: kind down");

    // Retrying the kind controller succeeds and leaves the directory's Saved line alone.
    choose('opencode');
    await flushAsync();
    expect(settings.terminal_default_cli).toBe('opencode');
    expect(screen.queryByTestId('terminal-default-type-error')).toBeNull();
    expect(screen.getByTestId('terminal-default-type-feedback').textContent).toBe('Saved');
    expect(screen.getByTestId('terminal-working-directory-feedback').textContent).toBe('Saved');
    expect(liveRegion()).toHaveAttribute('role', 'status');
    expect(liveRegion().textContent).toBe('Saved');
  });

  it('announces the most recent commit controller when both controls are in error', async () => {
    await renderSettings();
    const input = workDirInput();

    failSave = new Error('kind down');
    choose('copilot');
    await flushAsync();
    expect(screen.getByTestId('terminal-default-type-error')).toBeInTheDocument();

    failSave = new Error('dir down');
    fireEvent.change(input, { target: { value: 'C:\\Code\\fredo-draft' } });
    fireEvent.blur(input);
    await flushAsync();

    expect(screen.getByTestId('terminal-default-type-error')).toHaveTextContent(
      "Couldn't save this setting: kind down",
    );
    expect(screen.getByTestId('terminal-working-directory-error')).toHaveTextContent(
      "Couldn't save this setting: dir down",
    );
    // Most recent commit was the working directory → its error text wins.
    expect(liveRegion()).toHaveAttribute('role', 'alert');
    expect(liveRegion().textContent).toBe("Couldn't save this setting: dir down");

    // Retrying kind successfully clears the kind error; the directory error stays announced.
    failSave = null;
    choose('opencode');
    await flushAsync();
    expect(screen.queryByTestId('terminal-default-type-error')).toBeNull();
    expect(screen.getByTestId('terminal-default-type-feedback').textContent).toBe('Saved');
    expect(screen.getByTestId('terminal-working-directory-error')).toHaveTextContent(
      "Couldn't save this setting: dir down",
    );
    expect(liveRegion()).toHaveAttribute('role', 'alert');
    expect(liveRegion().textContent).toBe("Couldn't save this setting: dir down");
  });
});

describe('TerminalSettings — no-transition feedback (A11Y-REDUCED-MOTION corroborating pin)', () => {
  it('asserts the feedback text directly on the DOM after microtask settle — no timer or transition wait', async () => {
    await renderSettings();
    const input = workDirInput();

    fireEvent.change(input, { target: { value: 'C:\\Code\\fredo-probe' } });
    fireEvent.blur(input);
    await flushAsync();

    const feedback = screen.getByTestId('terminal-working-directory-feedback');
    expect(feedback.textContent).toBe('Saved');
    expect(feedback).toHaveAttribute('role', 'status');
    // The feedback chrome carries no transition/animation of its own.
    expect(feedback.style.transition).toBe('');
    expect(feedback.style.animation).toBe('');
  });
});

describe('TerminalSettings — legacy panel contract', () => {
  it('has no duplicate in-panel heading and no legacy CLI copy', async () => {
    await renderSettings();
    expect(screen.getByText('Default session type')).toBeTruthy();
    expect(screen.queryByText(/run[\s-]?cli/i)).toBeNull();
    expect(document.body.textContent ?? '').not.toMatch(/run[\s-]?cli/i);
  });

  it('no longer renders any Terminal presentation control — the Apps section is the ONE place', async () => {
    await renderSettings();

    // The superseded #2947 control is gone: no group, no wire radios, no hint.
    expect(screen.queryByTestId('terminal-presentation-mode')).toBeNull();
    expect(screen.queryByTestId('terminal-presentation-mode-loading')).toBeNull();
    expect(screen.queryByTestId('terminal-presentation-mode-hint')).toBeNull();
    expect(document.querySelector('input[value="same-window"]')).toBeNull();
    expect(document.querySelector('input[value="new-window"]')).toBeNull();

    // No "Presentation" heading / old option labels remain in this panel.
    expect(screen.queryByText('Presentation')).toBeNull();
    expect(screen.queryByText('Same window')).toBeNull();
    expect(screen.queryByText('Separate window')).toBeNull();
  });

  it('no longer owns the confirm-before-ending-sessions dialog', async () => {
    await renderSettings();

    expect(screen.queryByTestId('terminal-presentation-mode-confirm')).toBeNull();
    expect(screen.queryByTestId('terminal-presentation-mode-cancel')).toBeNull();
    expect(screen.queryByTestId('app-presentation-change-confirm')).toBeNull();
    expect(screen.queryByTestId('app-presentation-change-cancel')).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('keeps the other Terminal fields (default type + working directory) intact', async () => {
    await renderSettings();

    expect(screen.getByText('Default session type')).toBeTruthy();
    expect(screen.getByText('Working directory')).toBeTruthy();
    expect(radio('shell')).toBeTruthy();
    expect(screen.getByTestId('terminal-working-directory-input')).toBeTruthy();
    expect(workDirInput()).toHaveAttribute('placeholder', 'C:\\Users\\you\\my-repo');
  });
});

describe('TerminalSettings — pinned borderRadius="md" radius trait (R-3.3 / R-4.1, design pin)', () => {
  it('renders the working-directory Input and the three session-type cards with the md radius token, never the stock l2', async () => {
    await renderRadiusPin(<TerminalSettings />);

    // The token the pinned Design choices line names (0.375rem = 6px at the
    // 16px root) vs the stock Chakra recipe default it excludes (`l2` ->
    // `sm` = 0.25rem = 4px), resolved from the app system's emitted token CSS.
    expect(resolveRadiusRef(MD_RADIUS_REF)).toBe('0.375rem');
    expect(resolveRadiusRef(STOCK_L2_RADIUS_REF)).toBe('0.25rem');

    const cardRadii: Record<string, string> = {};
    for (const value of ['shell', 'opencode', 'copilot'] as const) {
      const hidden = document.querySelector(`[data-testid="terminal-default-type-${value}"]`);
      const card = hidden?.closest('label') as HTMLElement | null;
      expect(card, `session-type card (label) for ${value}`).not.toBeNull();
      cardRadii[value] = getComputedStyle(card as HTMLElement).borderRadius;
    }

    const readings = { input: getComputedStyle(workDirInput()).borderRadius, ...cardRadii };
    expect(readings).toEqual({
      input: MD_RADIUS_REF,
      shell: MD_RADIUS_REF,
      opencode: MD_RADIUS_REF,
      copilot: MD_RADIUS_REF,
    });

    // Resolved through the app token CSS: the md token (0.375rem / 6px), never
    // the stock l2 default (0.25rem / 4px).
    for (const [name, radius] of Object.entries(readings)) {
      expect(resolveRadiusRef(radius), `${name} resolves to the md token`).toBe('0.375rem');
      expect(radius, `${name} must not reference the stock l2`).not.toContain('l2');
      expect(radius, `${name} must not be the stock 4px`).not.toBe('4px');
    }

    // The card's inner control carries the md radius token too (the md token
    // applied at the CliOption ItemControl site).
    for (const value of ['shell', 'opencode', 'copilot'] as const) {
      const hidden = document.querySelector(`[data-testid="terminal-default-type-${value}"]`);
      const itemControl = hidden?.nextElementSibling as HTMLElement | null;
      expect(itemControl, `item control for ${value}`).not.toBeNull();
      expect(
        getComputedStyle(itemControl as HTMLElement).borderRadius,
        `item control radius for ${value}`,
      ).toBe(MD_RADIUS_REF);
    }
  });
});

describe('TerminalSettings — resets (Spec #3526 ST-5, R-1.6)', () => {
  it('renders the two per-control resets and the section reset at defaults, all disabled, with the binding labels', async () => {
    await renderSettings();

    const kindReset = screen.getByTestId('terminal-default-type-reset');
    expect(kindReset).toHaveAttribute('aria-label', 'Reset Default session type to shell');
    expect(kindReset).toHaveAttribute('title', 'Reset Default session type to shell');
    expect(kindReset).toBeDisabled();

    const dirReset = screen.getByTestId('terminal-working-directory-reset');
    expect(dirReset).toHaveAttribute('aria-label', 'Reset Working directory to blank');
    expect(dirReset).toHaveAttribute('title', 'Reset Working directory to blank');
    expect(dirReset).toBeDisabled();

    const sectionReset = screen.getByTestId('terminal-section-reset');
    expect(sectionReset).toHaveTextContent('Reset section to defaults');
    expect(sectionReset).toBeDisabled();
    expect(screen.getByText('Section defaults')).toBeTruthy();
    expect(
      screen.getByText(
        "Restore Terminal's default session type and working directory; live terminal sessions are untouched.",
      ),
    ).toBeTruthy();
  });

  it('per-control resets commit their default through the existing controllers, show Saved and open no dialog', async () => {
    settings = { terminal_default_cli: 'opencode', terminal_work_dir: 'C:\\tmp' };
    await renderSettings();

    const kindReset = screen.getByTestId('terminal-default-type-reset');
    const dirReset = screen.getByTestId('terminal-working-directory-reset');
    expect(kindReset).not.toBeDisabled();
    expect(dirReset).not.toBeDisabled();

    fireEvent.click(kindReset);
    await flushAsync();
    expect(saved).toEqual([{ key: 'terminal_default_cli', value: 'shell' }]);
    expect(settings.terminal_default_cli).toBe('shell');
    expect(radio('shell')).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByTestId('terminal-default-type-feedback').textContent).toBe('Saved');
    expect(liveRegion().textContent).toBe('Saved');
    expect(kindReset).toBeDisabled();
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.queryByTestId('settings-reset-dialog')).toBeNull();

    fireEvent.click(dirReset);
    await flushAsync();
    expect(workDirInput().value).toBe('');
    expect(saved).toEqual([
      { key: 'terminal_default_cli', value: 'shell' },
      { key: 'terminal_work_dir', value: '' },
    ]);
    expect(settings.terminal_work_dir).toBe('');
    expect(screen.getByTestId('terminal-working-directory-feedback').textContent).toBe('Saved');
    expect(dirReset).toBeDisabled();
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('section reset commits both defaults and skips a key already at its persisted default', async () => {
    settings = { terminal_default_cli: 'opencode', terminal_work_dir: 'C:\\tmp' };
    await renderSettings();

    const sectionReset = screen.getByTestId('terminal-section-reset');
    expect(sectionReset).not.toBeDisabled();
    fireEvent.click(sectionReset);
    await flushAsync();

    expect(saved).toEqual([
      { key: 'terminal_default_cli', value: 'shell' },
      { key: 'terminal_work_dir', value: '' },
    ]);
    expect(settings.terminal_default_cli).toBe('shell');
    expect(settings.terminal_work_dir).toBe('');
    expect(radio('shell')).toHaveAttribute('aria-checked', 'true');
    expect(workDirInput().value).toBe('');
    expect(screen.getByTestId('terminal-section-reset-feedback').textContent).toBe('Saved');
    expect(screen.getByTestId('terminal-settings-status').textContent).toBe('Saved');
    expect(screen.queryByTestId('terminal-default-type-feedback')).toBeNull();
    expect(screen.queryByTestId('terminal-working-directory-feedback')).toBeNull();
    expect(sectionReset).toBeDisabled();
    expect(screen.getByTestId('terminal-default-type-reset')).toBeDisabled();
    expect(screen.getByTestId('terminal-working-directory-reset')).toBeDisabled();
  });

  it('section reset with only one key non-default writes ONLY that key', async () => {
    settings = { terminal_default_cli: 'opencode', terminal_work_dir: '' };
    await renderSettings();

    const sectionReset = screen.getByTestId('terminal-section-reset');
    expect(sectionReset).not.toBeDisabled();
    fireEvent.click(sectionReset);
    await flushAsync();

    expect(saved).toEqual([{ key: 'terminal_default_cli', value: 'shell' }]);
    expect(settings.terminal_default_cli).toBe('shell');
    expect(settings.terminal_work_dir).toBe('');
    expect(screen.getByTestId('terminal-section-reset-feedback').textContent).toBe('Saved');
    expect(sectionReset).toBeDisabled();
  });

  it('section reset at both defaults is disabled and issues no write and no status change', async () => {
    await renderSettings();

    const sectionReset = screen.getByTestId('terminal-section-reset');
    expect(sectionReset).toBeDisabled();
    fireEvent.click(sectionReset);
    await flushAsync();

    expect(saved).toHaveLength(0);
    expect(liveRegion().textContent).toBe('');
    expect(screen.queryByTestId('terminal-section-reset-feedback')).toBeNull();
    expect(screen.queryByTestId('terminal-section-reset-error')).toBeNull();
  });

  it('surfaces a failed section reset in terminal-section-reset-error + terminal-settings-status alert and keeps the persisted keys', async () => {
    settings = { terminal_default_cli: 'opencode', terminal_work_dir: 'C:\\tmp' };
    await renderSettings();
    failSave = new Error('disk full');

    fireEvent.click(screen.getByTestId('terminal-section-reset'));
    await flushAsync();

    const errorNode = screen.getByTestId('terminal-section-reset-error');
    expect(errorNode).toHaveAttribute('role', 'alert');
    expect(errorNode).toHaveTextContent("Couldn't save this setting: disk full");
    expect(screen.queryByTestId('terminal-section-reset-feedback')).toBeNull();
    expect(liveRegion()).toHaveAttribute('role', 'alert');
    expect(liveRegion().textContent).toBe("Couldn't save this setting: disk full");
    expect(saved).toHaveLength(0);
    expect(settings.terminal_default_cli).toBe('opencode');
    expect(settings.terminal_work_dir).toBe('C:\\tmp');
  });

  it('resets never mutate a live terminal session or any other persisted record (R-1.6 / R-4.3)', async () => {
    settings = { terminal_default_cli: 'opencode', terminal_work_dir: 'C:\\tmp' };
    await renderSettings();

    fireEvent.click(screen.getByTestId('terminal-default-type-reset'));
    await flushAsync();
    fireEvent.click(screen.getByTestId('terminal-working-directory-reset'));
    await flushAsync();

    expect(commands.filter((c) => c !== 'get_setting' && c !== 'save_setting')).toEqual([]);
    expect(
      saved.every((s) => s.key === 'terminal_work_dir' || s.key === 'terminal_default_cli'),
    ).toBe(true);
  });
});
