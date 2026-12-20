/**
 * Spec #3531 ST-5 — SecurityCheckReportDialog, the brief companion security
 * report presented before the user decides whether to install a package.
 *
 * Pins the component contract the Settings install flow renders:
 *
 *   - `open === false` or `report === null` renders nothing at all.
 *   - The dialog exposes `role="dialog"` (not `alertdialog`), `aria-modal="true"`,
 *     `aria-labelledby` / `aria-describedby` bound to the id constants, and the
 *     package identity (`displayName`, `version` — never `archivePath`).
 *   - The result is a REAL TEXT NODE (`Pass` / `Not pass` / `Could not complete`)
 *     with `data-result`; colour and glyph are reinforcement only.
 *   - Findings render `finding` + `whyItMatters` for 0/1/3 items; pass-with-zero
 *     renders the no-findings line; could-not-complete renders the not-checked
 *     line + reason copy, never `Pass`, no findings list.
 *   - The legend is present for every result, immediately above the actions.
 *   - Both actions are present and enabled for every result (advisory, never a
 *     gate); initial focus is the decline control; Escape/backdrop route to
 *     `onDecline`; `busy` disables both and ignores Escape/backdrop.
 *   - Static pins: `_motionReduce`, 44px targets, tokens/`tint()` only, no client
 *     import, and the exact UI/UX copy literals.
 */

import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { renderWithChakra } from '@/shared/test-utils/renderWithChakra';
import {
  INSTALLED_APP_SECURITY_RESULTS,
  INSTALLED_APP_SECURITY_UNAVAILABLE_REASONS,
  type InstalledAppSecurityReport,
} from '../types';
import {
  SECURITY_REPORT_COULD_NOT_COMPLETE_LINE,
  SECURITY_REPORT_DECLINE_LABEL,
  SECURITY_REPORT_DECLINED_SENTENCE,
  SECURITY_REPORT_DESCRIPTION_ID,
  SECURITY_REPORT_INSTALL_LABEL,
  SECURITY_REPORT_LEGEND,
  SECURITY_REPORT_NO_FINDINGS_LINE,
  SECURITY_REPORT_REASON_COPY,
  SECURITY_REPORT_RESULT_WORDS,
  SECURITY_REPORT_TITLE,
  SECURITY_REPORT_TITLE_ID,
  SecurityCheckReportDialog,
  type SecurityCheckReportDialogProps,
} from '../SecurityCheckReportDialog';

afterEach(cleanup);

const ARCHIVE_PATH = 'C:/tmp/secret-dir/qa3147-valid-1.0.0.zip';

function makeReport(overrides: Partial<InstalledAppSecurityReport> = {}): InstalledAppSecurityReport {
  return {
    archivePath: ARCHIVE_PATH,
    appId: 'qa3147-valid',
    displayName: 'QA3147 Valid',
    version: '1.0.0',
    result: 'pass',
    findings: [],
    ...overrides,
  };
}

function renderDialog(overrides: Partial<SecurityCheckReportDialogProps> = {}) {
  const onInstall = vi.fn();
  const onDecline = vi.fn();
  const props: SecurityCheckReportDialogProps = {
    open: true,
    report: makeReport(),
    onInstall,
    onDecline,
    ...overrides,
  };
  renderWithChakra(<SecurityCheckReportDialog {...props} />);
  return { onInstall, onDecline };
}

const THREE_FINDINGS = [
  { finding: 'Signs the app can change files outside its folder', whyItMatters: 'It could alter or delete files you did not choose.' },
  { finding: 'Ships an undocumented network call', whyItMatters: 'It could send your data somewhere you did not expect.' },
  { finding: 'Bundles an extra executable', whyItMatters: 'It could run code beyond the app you intended to install.' },
];

describe('#3531 ST-5 — the copy constants carry the exact UI/UX literals', () => {
  it('pins every literal from the Final copy literals table', () => {
    expect(SECURITY_REPORT_TITLE).toBe('Security check report');
    expect(SECURITY_REPORT_RESULT_WORDS).toEqual({
      pass: 'Pass',
      not_pass: 'Not pass',
      could_not_complete: 'Could not complete',
    });
    expect(SECURITY_REPORT_LEGEND).toBe(
      'This is only a small-model security check, not a guarantee or a full audit. Whether to install is your decision.',
    );
    expect(SECURITY_REPORT_COULD_NOT_COMPLETE_LINE).toBe(
      'The security check could not be completed, so this package was not checked.',
    );
    expect(SECURITY_REPORT_REASON_COPY).toEqual({
      companion_unavailable: 'The companion engine is not available on this computer.',
      companion_not_ready: 'The companion engine is not ready to run the check yet.',
      timed_out: 'The check took too long and timed out.',
      unusable_output: 'The check returned an answer that could not be used.',
    });
    expect(SECURITY_REPORT_NO_FINDINGS_LINE).toBe('The check found nothing of concern.');
    expect(SECURITY_REPORT_INSTALL_LABEL).toBe('Install');
    expect(SECURITY_REPORT_DECLINE_LABEL).toBe("Don't install");
    expect(SECURITY_REPORT_DECLINED_SENTENCE).toBe(
      'Nothing was installed — you chose not to install this package.',
    );
    expect(SECURITY_REPORT_TITLE_ID).toBe('security-report-heading');
    expect(SECURITY_REPORT_DESCRIPTION_ID).toBe('security-report-description');
    // The title id constant is distinct from its test id; the description id
    // intentionally doubles as the described region's id (Binding Names Block).
    expect(SECURITY_REPORT_TITLE_ID).not.toBe('security-report-title');
    expect(SECURITY_REPORT_TITLE_ID).not.toBe(SECURITY_REPORT_DESCRIPTION_ID);
  });

  it('covers every closed result and reason in the typed records', () => {
    for (const result of INSTALLED_APP_SECURITY_RESULTS) {
      expect(typeof SECURITY_REPORT_RESULT_WORDS[result]).toBe('string');
      expect(SECURITY_REPORT_RESULT_WORDS[result].length).toBeGreaterThan(0);
    }
    for (const reason of INSTALLED_APP_SECURITY_UNAVAILABLE_REASONS) {
      expect(typeof SECURITY_REPORT_REASON_COPY[reason]).toBe('string');
      expect(SECURITY_REPORT_REASON_COPY[reason].length).toBeGreaterThan(0);
    }
  });
});

describe('#3531 ST-5 — closed / null states render nothing', () => {
  it('open === false renders no DOM, no dialog and no button', () => {
    const { container } = renderWithChakra(
      <SecurityCheckReportDialog
        open={false}
        report={makeReport()}
        onInstall={vi.fn()}
        onDecline={vi.fn()}
      />,
    );
    expect(container.firstChild).toBeNull();
    expect(screen.queryByTestId('security-report-dialog')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('report === null renders no DOM even when open', () => {
    const { container } = renderWithChakra(
      <SecurityCheckReportDialog
        open
        report={null}
        onInstall={vi.fn()}
        onDecline={vi.fn()}
      />,
    );
    expect(container.firstChild).toBeNull();
    expect(screen.queryByTestId('security-report-dialog')).toBeNull();
  });
});

describe('#3531 ST-5 — the dialog contract (role, aria wiring, package identity)', () => {
  it('exposes role dialog, aria-modal, id wiring, package identity and no archivePath', () => {
    renderDialog();

    const dialog = screen.getByTestId('security-report-dialog');
    expect(dialog).toHaveAttribute('role', 'dialog');
    expect(dialog).not.toHaveAttribute('role', 'alertdialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveAttribute('aria-labelledby', SECURITY_REPORT_TITLE_ID);
    expect(dialog).toHaveAttribute('aria-describedby', SECURITY_REPORT_DESCRIPTION_ID);

    const title = screen.getByTestId('security-report-title');
    expect(title).toHaveAttribute('id', SECURITY_REPORT_TITLE_ID);
    expect(title.textContent).toBe(SECURITY_REPORT_TITLE);
    expect(title.textContent).toBe('Security check report');
    expect(document.getElementById(SECURITY_REPORT_TITLE_ID)).toBe(title);

    const description = screen.getByTestId('security-report-description');
    expect(description).toHaveAttribute('id', SECURITY_REPORT_DESCRIPTION_ID);
    expect(document.getElementById(SECURITY_REPORT_DESCRIPTION_ID)).toBe(description);

    // Package identity is displayName + version, never the archive path.
    expect(screen.getByTestId('security-report-package').textContent).toBe('QA3147 Valid 1.0.0');
    expect(dialog.textContent).not.toContain('secret-dir');
    expect(dialog.textContent).not.toContain(ARCHIVE_PATH);

    // Visible labels are the accessible names — no aria-label divergence.
    const decline = screen.getByTestId('security-report-decline');
    const install = screen.getByTestId('security-report-install');
    expect(decline.tagName).toBe('BUTTON');
    expect(install.tagName).toBe('BUTTON');
    expect(decline).toHaveAttribute('type', 'button');
    expect(install).toHaveAttribute('type', 'button');
    expect(decline).toHaveTextContent(SECURITY_REPORT_DECLINE_LABEL);
    expect(decline).toHaveTextContent("Don't install");
    expect(install).toHaveTextContent(SECURITY_REPORT_INSTALL_LABEL);
    expect(install).toHaveTextContent('Install');
    expect(decline.getAttribute('aria-label')).toBeNull();
    expect(install.getAttribute('aria-label')).toBeNull();

    // A glyph is aria-hidden reinforcement only.
    expect(document.querySelector('[aria-hidden="true"]')).not.toBeNull();
  });
});

describe('#3531 ST-5 — result words are text nodes, legend is always present', () => {
  it.each([
    ['pass', 'Pass'],
    ['not_pass', 'Not pass'],
    ['could_not_complete', 'Could not complete'],
  ] as const)('result %s renders the text word %s as a real text node', (result, word) => {
    renderDialog({
      report: makeReport({
        result,
        ...(result === 'could_not_complete'
          ? { reason: 'companion_not_ready' as const }
          : { findings: result === 'not_pass' ? [THREE_FINDINGS[0]] : [] }),
      }),
    });

    const resultNode = screen.getByTestId('security-report-result');
    expect(resultNode).toHaveAttribute('data-result', result);
    expect(resultNode.textContent).toBe(word);
    // The word IS the result: a single real text node, not colour/glyph alone.
    expect(resultNode.childNodes).toHaveLength(1);
    expect(resultNode.firstChild?.nodeType).toBe(Node.TEXT_NODE);
    expect(resultNode.firstChild?.textContent).toBe(word);

    const legend = screen.getByTestId('security-report-legend');
    expect(legend.textContent).toBe(SECURITY_REPORT_LEGEND);
    // The legend is the last body item, directly above the action row.
    expect(legend.parentElement?.lastElementChild).toBe(legend);
  });

  it('the legend is present for every result (pass, not_pass, could_not_complete)', () => {
    for (const result of INSTALLED_APP_SECURITY_RESULTS) {
      renderDialog({
        report: makeReport({
          result,
          ...(result === 'could_not_complete' ? { reason: 'timed_out' as const } : {}),
          ...(result === 'not_pass' ? { findings: [THREE_FINDINGS[0]] } : {}),
        }),
      });
      expect(screen.getByTestId('security-report-legend').textContent).toBe(
        SECURITY_REPORT_LEGEND,
      );
      cleanup();
    }
  });
});

describe('#3531 ST-5 — findings rendering (0 / 1 / 3) and the no-findings line', () => {
  it('pass with zero findings renders the no-findings line and no finding rows', () => {
    renderDialog({ report: makeReport({ result: 'pass', findings: [] }) });

    const empty = screen.getByTestId('security-report-findings-empty');
    expect(empty.textContent).toBe(SECURITY_REPORT_NO_FINDINGS_LINE);
    expect(empty.textContent).toBe('The check found nothing of concern.');
    expect(screen.queryAllByTestId('security-report-finding')).toHaveLength(0);
    expect(screen.getByTestId('security-report-result').textContent).toBe('Pass');
  });

  it('pass with one finding renders finding + whyItMatters with data-index 0', () => {
    renderDialog({ report: makeReport({ result: 'pass', findings: [THREE_FINDINGS[0]] }) });

    const rows = screen.getAllByTestId('security-report-finding');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toHaveAttribute('data-index', '0');
    expect(within(rows[0]).getByTestId('security-report-finding-what').textContent).toBe(
      THREE_FINDINGS[0].finding,
    );
    expect(within(rows[0]).getByTestId('security-report-finding-why').textContent).toBe(
      THREE_FINDINGS[0].whyItMatters,
    );
    expect(screen.queryByTestId('security-report-findings-empty')).toBeNull();
  });

  it('not_pass with three findings renders every finding + whyItMatters in a list', () => {
    renderDialog({ report: makeReport({ result: 'not_pass', findings: THREE_FINDINGS }) });

    const dialog = screen.getByTestId('security-report-dialog');
    const list = within(dialog).getByRole('list');
    expect(within(list).getAllByRole('listitem')).toHaveLength(3);

    const rows = screen.getAllByTestId('security-report-finding');
    expect(rows).toHaveLength(3);
    rows.forEach((row, index) => {
      expect(row).toHaveAttribute('data-index', String(index));
      expect(within(row).getByTestId('security-report-finding-what').textContent).toBe(
        THREE_FINDINGS[index].finding,
      );
      expect(within(row).getByTestId('security-report-finding-why').textContent).toBe(
        THREE_FINDINGS[index].whyItMatters,
      );
    });
    expect(screen.queryByTestId('security-report-findings-empty')).toBeNull();
    expect(screen.getByTestId('security-report-result').textContent).toBe('Not pass');
  });
});

describe('#3531 ST-5 — could-not-complete is honest (never Pass, no findings)', () => {
  it.each(INSTALLED_APP_SECURITY_UNAVAILABLE_REASONS)(
    'renders the not-checked line + reason copy for %s, never Pass and no findings',
    (reason) => {
      renderDialog({
        report: makeReport({
          result: 'could_not_complete',
          reason,
          findings: [THREE_FINDINGS[0]],
        }),
      });

      const dialog = screen.getByTestId('security-report-dialog');
      const resultNode = screen.getByTestId('security-report-result');
      expect(resultNode.textContent).toBe('Could not complete');
      expect(resultNode).toHaveAttribute('data-result', 'could_not_complete');
      expect(dialog.textContent).not.toContain('Pass');

      const block = screen.getByTestId('security-report-could-not-complete');
      expect(block).toHaveAttribute('data-reason', reason);
      expect(block.textContent).toContain(SECURITY_REPORT_COULD_NOT_COMPLETE_LINE);
      expect(block.textContent).toContain(SECURITY_REPORT_REASON_COPY[reason]);

      // No findings list and no no-findings line in this branch.
      expect(screen.queryAllByTestId('security-report-finding')).toHaveLength(0);
      expect(screen.queryByTestId('security-report-findings-empty')).toBeNull();
      expect(screen.getByTestId('security-report-legend').textContent).toBe(
        SECURITY_REPORT_LEGEND,
      );
      cleanup();
    },
  );

  it('with the reason key absent renders the line only and no data-reason', () => {
    const report = makeReport({ result: 'could_not_complete' });
    expect('reason' in report).toBe(false);
    renderDialog({ report });

    const block = screen.getByTestId('security-report-could-not-complete');
    expect(block).not.toHaveAttribute('data-reason');
    expect(block.textContent).toBe(SECURITY_REPORT_COULD_NOT_COMPLETE_LINE);
    expect(screen.getByTestId('security-report-result').textContent).toBe('Could not complete');
  });

  it('handles a non-conforming reason: null boundary input without crashing (G-413)', () => {
    const malformed = makeReport({
      result: 'could_not_complete',
      reason: null as unknown as InstalledAppSecurityReport['reason'],
    });
    renderDialog({ report: malformed });

    expect(screen.getByTestId('security-report-dialog')).toBeInTheDocument();
    expect(screen.getByTestId('security-report-result').textContent).toBe('Could not complete');
    const block = screen.getByTestId('security-report-could-not-complete');
    expect(block).toHaveAttribute('data-testid', 'security-report-could-not-complete');
    expect(block.textContent).toContain(SECURITY_REPORT_COULD_NOT_COMPLETE_LINE);
    expect(block).not.toHaveAttribute('data-reason');
  });
});

describe('#3531 ST-5 — advisory actions: both enabled for every result', () => {
  it.each([
    ['pass', makeReport({ result: 'pass', findings: [] })],
    ['not_pass', makeReport({ result: 'not_pass', findings: [THREE_FINDINGS[0]] })],
    [
      'could_not_complete',
      makeReport({ result: 'could_not_complete', reason: 'companion_unavailable' }),
    ],
  ] as const)('both install and decline are present and enabled for %s', (_name, report) => {
    renderDialog({ report: report as InstalledAppSecurityReport });

    const install = screen.getByTestId('security-report-install');
    const decline = screen.getByTestId('security-report-decline');
    expect(install).toBeVisible();
    expect(decline).toBeVisible();
    expect(install).toBeEnabled();
    expect(decline).toBeEnabled();
    expect(install).not.toBeDisabled();
    expect(decline).not.toBeDisabled();
    expect(install).not.toHaveAttribute('data-loading');
    cleanup();
  });

  it('the install action runs only from an explicit install click', async () => {
    const user = userEvent.setup();
    const { onInstall, onDecline } = renderDialog({
      report: makeReport({ result: 'not_pass', findings: [THREE_FINDINGS[0]] }),
    });

    await user.click(screen.getByTestId('security-report-install'));
    expect(onInstall).toHaveBeenCalledTimes(1);
    expect(onDecline).not.toHaveBeenCalled();
  });

  it('the decline control calls onDecline only', async () => {
    const user = userEvent.setup();
    const { onInstall, onDecline } = renderDialog();

    await user.click(screen.getByTestId('security-report-decline'));
    expect(onDecline).toHaveBeenCalledTimes(1);
    expect(onInstall).not.toHaveBeenCalled();
  });
});

describe('#3531 ST-5 — focus and dismissal contract', () => {
  it('initial focus is the decline control, never the install control', async () => {
    renderDialog();
    const decline = screen.getByTestId('security-report-decline');
    const install = screen.getByTestId('security-report-install');

    await waitFor(() => expect(decline).toHaveFocus());
    expect(install).not.toHaveFocus();
  });

  it('Escape dismisses through onDecline and never onInstall', async () => {
    const user = userEvent.setup();
    const { onInstall, onDecline } = renderDialog();

    await waitFor(() => expect(screen.getByTestId('security-report-decline')).toHaveFocus());
    await user.keyboard('{Escape}');

    await waitFor(() => expect(onDecline).toHaveBeenCalledTimes(1));
    expect(onInstall).not.toHaveBeenCalled();
  });

  it('backdrop dismiss routes to onDecline and never onInstall', async () => {
    const { onInstall, onDecline } = renderDialog();

    await waitFor(
      () => {
        const backdrop = document.querySelector('[data-part="backdrop"]') as HTMLElement | null;
        expect(backdrop).not.toBeNull();
        fireEvent.pointerDown(backdrop!);
        expect(onDecline).toHaveBeenCalled();
      },
      { timeout: 3000, interval: 25 },
    );
    expect(onInstall).not.toHaveBeenCalled();
  });

  it('busy disables both controls, puts install in loading state, and ignores Escape/backdrop', async () => {
    const user = userEvent.setup();
    const { onInstall, onDecline } = renderDialog({ busy: true });

    const install = screen.getByTestId('security-report-install');
    const decline = screen.getByTestId('security-report-decline');
    expect(install).toBeDisabled();
    expect(decline).toBeDisabled();
    expect(install).toHaveAttribute('data-loading');

    fireEvent.click(install);
    fireEvent.click(decline);
    expect(onInstall).not.toHaveBeenCalled();
    expect(onDecline).not.toHaveBeenCalled();

    await user.keyboard('{Escape}');
    await new Promise((resolve) => setTimeout(resolve, 150));
    const backdrop = document.querySelector('[data-part="backdrop"]') as HTMLElement | null;
    if (backdrop) {
      fireEvent.pointerDown(backdrop);
    }

    await waitFor(() => expect(onDecline).not.toHaveBeenCalled());
    expect(onInstall).not.toHaveBeenCalled();
    expect(screen.getByTestId('security-report-dialog')).toBeInTheDocument();
  });
});

describe('#3531 ST-5 — no leakage and presentation pins', () => {
  const source = readFileSync(
    resolve(process.cwd(), 'src/shared/installed-apps/SecurityCheckReportDialog.tsx'),
    'utf8',
  );

  it('renders only report fields — no raw prompt/model text markers', () => {
    renderDialog({
      report: makeReport({ result: 'not_pass', findings: THREE_FINDINGS }),
    });
    const dialog = screen.getByTestId('security-report-dialog');
    const text = dialog.textContent ?? '';

    for (const marker of ['SYSTEM:', 'PROMPT:', '<think>', 'raw reply', 'instruction:', ARCHIVE_PATH]) {
      expect(text).not.toContain(marker);
    }
    // Every finding and its why-it-matters renders verbatim.
    for (const finding of THREE_FINDINGS) {
      expect(text).toContain(finding.finding);
      expect(text).toContain(finding.whyItMatters);
    }
  });

  it('neutralizes the dialog presence transition with _motionReduce', () => {
    expect(source).toContain("_motionReduce={{ transition: 'none', animation: 'none' }}");
  });

  it('sets 44px minimum target size on both controls', () => {
    expect(source).toContain('minH="44px"');
    expect(source).toContain('minW="44px"');
  });

  it('uses theme tokens / tint() only — no hex or rgba literals', () => {
    expect(source).not.toMatch(/#[0-9a-fA-F]{3}(?:[0-9a-fA-F]{3})?\b/);
    expect(source).not.toMatch(/rgba?\(/);
    expect(source).toContain("tint('var(--status-success)', 10)");
    expect(source).toContain("tint('var(--status-warning)', 10)");
  });

  it('is pure presentation — imports no client/command module and invokes no command', () => {
    expect(source).not.toMatch(/from\s+['"][^'"]*client['"]/);
    expect(source).not.toContain('adapterBridge');
    expect(source).not.toContain('installedAppsClient');
    expect(source).not.toMatch(/\.invoke\s*\(/);
    expect(source).not.toMatch(/installed_app_security_check\s*\(/);
  });
});
