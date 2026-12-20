/**
 * Spec #3147 ST-6 — the five command wrappers, and a malformed rejection that
 * cannot crash a pane.
 *
 * The Rust commands return `Result<T, InstalledAppError>`, so a rejection
 * carries the error object. These tests pin:
 *   - the exact command names and argument shapes (they mirror the Rust
 *     signatures — a field-name drift shows up here);
 *   - every wrapper re-throws as a TYPED `InstalledAppsCommandError` carrying one
 *     of the 22 frozen codes;
 *   - `installedAppErrorFrom` narrows ANY caught value (raw wire object, a
 *     string, `null`, an absent-key `field`) into a usable `InstalledAppError`.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  checkInstalledAppSecurity,
  closeInstalledApp,
  disableInstalledApp,
  enableInstalledApp,
  installPackage,
  installDevelopmentPackage,
  installedAppErrorFrom,
  installedAppsClient,
  InstalledAppsCommandError,
  listInstalledApps,
  openInstalledApp,
  pushTheme,
  removeInstalledApp,
} from '@/shared/installed-apps/client';
import {
  INSTALL_ACKNOWLEDGEMENT_TOKEN,
  INSTALLED_APP_SECURITY_RESULTS,
  INSTALLED_APP_SECURITY_UNAVAILABLE_REASONS,
  isInstalledAppSecurityResult,
  isInstalledAppSecurityUnavailableReason,
  SECURITY_REPORT_REASON_KEY_PIN,
  type InstalledAppSecurityReport,
} from '@/shared/installed-apps/types';

const invokeMock = vi.hoisted(() => ({ current: vi.fn() }));

vi.mock('@/shared/utils/adapterBridge', () => ({
  adapterBridge: {
    invoke: (...args: unknown[]) => invokeMock.current(...args),
  },
}));

const ENTRY = {
  id: 'dev.example.tools',
  displayName: 'Example Tools',
  version: '1.2.0',
  enginesFredo: '^0.1.0',
  installedAt: '2026-01-01T00:00:00Z',
  windowLabel: 'installed-dev.example.tools',
  state: 'working',
};

beforeEach(() => {
  invokeMock.current = vi.fn();
});

afterEach(() => {
  vi.clearAllMocks();
});

describe('#3147 ST-6 — client command wrappers', () => {
  it('installPackage invokes installed_app_install with the acknowledgement token when the path is absent (Spec #3463)', async () => {
    invokeMock.current.mockResolvedValue(ENTRY);
    await expect(installPackage()).resolves.toEqual(ENTRY);
    expect(invokeMock.current).toHaveBeenCalledWith('installed_app_install', {
      acknowledgement: 'third-party-insecure-v1',
    });
    // The wire literal and the exported TS mirror are one string.
    expect(INSTALL_ACKNOWLEDGEMENT_TOKEN).toBe('third-party-insecure-v1');
  });

  it('installPackage forwards a non-blank archivePath, and treats blank as absent (with the acknowledgement token)', async () => {
    invokeMock.current.mockResolvedValue(ENTRY);
    await installPackage('C:/tmp/pkg.zip');
    expect(invokeMock.current).toHaveBeenCalledWith('installed_app_install', {
      archivePath: 'C:/tmp/pkg.zip',
      acknowledgement: 'third-party-insecure-v1',
    });

    invokeMock.current.mockClear();
    await installPackage('   ');
    expect(invokeMock.current).toHaveBeenCalledWith('installed_app_install', {
      acknowledgement: 'third-party-insecure-v1',
    });
  });

  it('installDevelopmentPackage invokes installed_app_install_development with the acknowledgement token when the path is absent (Spec #3241 / #3463)', async () => {
    const DEV_ENTRY = { ...ENTRY, mode: 'development' };
    invokeMock.current.mockResolvedValue(DEV_ENTRY);
    await expect(installDevelopmentPackage()).resolves.toEqual(DEV_ENTRY);
    expect(invokeMock.current).toHaveBeenCalledWith(
      'installed_app_install_development',
      { acknowledgement: 'third-party-insecure-v1' },
    );
  });

  it('installDevelopmentPackage forwards a non-blank archivePath, and treats blank as absent (with the acknowledgement token)', async () => {
    const DEV_ENTRY = { ...ENTRY, mode: 'development' };
    invokeMock.current.mockResolvedValue(DEV_ENTRY);
    await installDevelopmentPackage('C:/tmp/pkg.zip');
    expect(invokeMock.current).toHaveBeenCalledWith(
      'installed_app_install_development',
      { archivePath: 'C:/tmp/pkg.zip', acknowledgement: 'third-party-insecure-v1' },
    );

    invokeMock.current.mockClear();
    await installDevelopmentPackage('   ');
    expect(invokeMock.current).toHaveBeenCalledWith(
      'installed_app_install_development',
      { acknowledgement: 'third-party-insecure-v1' },
    );
  });

  it('installDevelopmentPackage rejects with a typed refusal, exactly like installPackage (Spec #3241)', async () => {
    invokeMock.current.mockRejectedValue({ code: 'already_installed', detail: 'taken' });
    await expect(installDevelopmentPackage()).rejects.toMatchObject({
      code: 'already_installed',
    });
  });

  it('listInstalledApps invokes installed_apps_list', async () => {    invokeMock.current.mockResolvedValue([ENTRY]);
    await expect(listInstalledApps()).resolves.toEqual([ENTRY]);
    expect(invokeMock.current).toHaveBeenCalledWith('installed_apps_list');
  });

  it('listInstalledApps rejects a non-list payload as a typed error (never as "empty")', async () => {
    invokeMock.current.mockResolvedValue({ not: 'a list' });
    await expect(listInstalledApps()).rejects.toBeInstanceOf(InstalledAppsCommandError);
  });

  it('openInstalledApp invokes installed_app_open with appId only and returns the outcome (Spec #3463)', async () => {
    invokeMock.current.mockResolvedValue('opened');
    await expect(openInstalledApp('dev.example.tools')).resolves.toBe('opened');
    expect(invokeMock.current).toHaveBeenCalledWith('installed_app_open', {
      appId: 'dev.example.tools',
    });
    // Absent-key discipline: the `acknowledge` key is NOT present unless true.
    const args = invokeMock.current.mock.calls[0][1] as Record<string, unknown>;
    expect('acknowledge' in args).toBe(false);
    expect(Object.keys(args)).toEqual(['appId']);
  });

  it('openInstalledApp sends acknowledge: true only when explicitly true (Spec #3463)', async () => {
    invokeMock.current.mockResolvedValue('acknowledgement_required');
    await expect(
      openInstalledApp('dev.example.tools', { acknowledge: true }),
    ).resolves.toBe('acknowledgement_required');
    expect(invokeMock.current).toHaveBeenCalledWith('installed_app_open', {
      appId: 'dev.example.tools',
      acknowledge: true,
    });

    // `acknowledge: false` and `{}` still omit the key — never `acknowledge: false`.
    invokeMock.current.mockClear();
    invokeMock.current.mockResolvedValue('opened');
    await openInstalledApp('dev.example.tools', { acknowledge: false });
    expect(invokeMock.current).toHaveBeenCalledWith('installed_app_open', {
      appId: 'dev.example.tools',
    });
    const args = invokeMock.current.mock.calls[0][1] as Record<string, unknown>;
    expect('acknowledge' in args).toBe(false);

    invokeMock.current.mockClear();
    await openInstalledApp('dev.example.tools', {});
    expect(invokeMock.current).toHaveBeenCalledWith('installed_app_open', {
      appId: 'dev.example.tools',
    });
  });

  it('openInstalledApp rejects a missing adapter result as a typed io_error', async () => {
    invokeMock.current.mockResolvedValue(undefined);
    await expect(openInstalledApp('dev.example.tools')).rejects.toMatchObject({
      code: 'io_error',
    });
  });

  it('closeInstalledApp invokes installed_app_close and coerces the boolean', async () => {
    invokeMock.current.mockResolvedValue(true);
    await expect(closeInstalledApp('x')).resolves.toBe(true);

    invokeMock.current.mockResolvedValue(undefined);
    await expect(closeInstalledApp('x')).resolves.toBe(false);
    expect(invokeMock.current).toHaveBeenCalledWith('installed_app_close', { appId: 'x' });
  });

  it('pushTheme invokes installed_apps_push_theme with the payload', async () => {
    invokeMock.current.mockResolvedValue(undefined);
    const payload = { tokens: [{ name: '--body-bg', value: '#fff' }], colorScheme: 'light' as const };
    await pushTheme(payload);
    expect(invokeMock.current).toHaveBeenCalledWith('installed_apps_push_theme', { payload });
  });

  // ── Spec #3144 — the three management wrappers ─────────────────────────────

  it('disableInstalledApp invokes installed_app_disable with appId and returns the entry', async () => {
    const disabled = { ...ENTRY, state: 'disabled' };
    invokeMock.current.mockResolvedValue(disabled);
    await expect(disableInstalledApp('dev.example.tools')).resolves.toEqual(disabled);
    expect(invokeMock.current).toHaveBeenCalledWith('installed_app_disable', {
      appId: 'dev.example.tools',
    });
  });

  it('enableInstalledApp invokes installed_app_enable with appId and returns the entry', async () => {
    invokeMock.current.mockResolvedValue(ENTRY);
    await expect(enableInstalledApp('dev.example.tools')).resolves.toEqual(ENTRY);
    expect(invokeMock.current).toHaveBeenCalledWith('installed_app_enable', {
      appId: 'dev.example.tools',
    });
  });

  it('removeInstalledApp invokes installed_app_remove with appId and returns the outcome', async () => {
    const outcome = { appId: 'dev.example.tools', removed: true, dataKept: true, dataTables: [] };
    invokeMock.current.mockResolvedValue(outcome);
    await expect(removeInstalledApp('dev.example.tools')).resolves.toEqual(outcome);
    expect(invokeMock.current).toHaveBeenCalledWith('installed_app_remove', {
      appId: 'dev.example.tools',
    });
  });

  it('a management command re-throws a wire refusal as a typed error carrying the frozen code', async () => {
    invokeMock.current.mockRejectedValue({ code: 'io_error', detail: 'the write failed' });
    await expect(disableInstalledApp('x')).rejects.toMatchObject({ code: 'io_error' });
  });

  it('an undefined management result becomes a typed io_error, never a crash', async () => {
    invokeMock.current.mockResolvedValue(undefined);
    await expect(enableInstalledApp('x')).rejects.toMatchObject({ code: 'io_error' });
    await expect(removeInstalledApp('x')).rejects.toMatchObject({ code: 'io_error' });
  });

  it('re-throws a wire refusal as a typed error carrying the frozen code', async () => {
    invokeMock.current.mockRejectedValue({
      code: 'no_manifest',
      detail: 'no fredo-app.json at the archive root',
      field: 'fredo-app.json',
    });

    await expect(installPackage()).rejects.toMatchObject({
      code: 'no_manifest',
      detail: 'no fredo-app.json at the archive root',
      field: 'fredo-app.json',
    });
  });

  it('an undefined adapter result becomes a typed io_error, never a crash', async () => {
    invokeMock.current.mockResolvedValue(undefined);
    await expect(installPackage()).rejects.toMatchObject({ code: 'io_error' });
  });
});

describe('#3147 ST-6 — installedAppErrorFrom narrows any caught value', () => {
  it('narrows a raw wire object with an absent-key field (never sets field)', () => {
    const error = installedAppErrorFrom({ code: 'host_incompatible', detail: 'needs ^0.2' });
    expect(error).toEqual({ code: 'host_incompatible', detail: 'needs ^0.2' });
    expect('field' in error).toBe(false);
  });

  it('keeps a present field string', () => {
    const error = installedAppErrorFrom({
      code: 'manifest_invalid_field',
      detail: 'bad version',
      field: 'version',
    });
    expect(error.field).toBe('version');
  });

  it('falls back to io_error for an unrecognised code, a string, and null', () => {
    expect(installedAppErrorFrom({ code: 'not_a_real_code', detail: 'x' }).code).toBe('io_error');
    expect(installedAppErrorFrom('boom').code).toBe('io_error');
    expect(installedAppErrorFrom(null).code).toBe('io_error');
    expect(installedAppErrorFrom(undefined).code).toBe('io_error');
  });

  it('narrows a typed command error back to its wire shape', () => {
    const typed = new InstalledAppsCommandError({ code: 'already_installed', detail: 'dup' });
    expect(installedAppErrorFrom(typed)).toEqual({ code: 'already_installed', detail: 'dup' });
  });
});

// ── Spec #3531 ST-4 — the security-check contract mirror and wrapper ─────────

const PASS_REPORT: InstalledAppSecurityReport = {
  archivePath: 'C:/tmp/qa3147-valid-1.0.0.zip',
  appId: 'qa3147-valid',
  displayName: 'QA3147 Valid',
  version: '1.0.0',
  result: 'pass',
  findings: [],
};

describe('#3531 ST-4 — the security-check wire mirror', () => {
  it('pins the closed result and reason vocabularies and their guards', () => {
    expect(INSTALLED_APP_SECURITY_RESULTS).toEqual(['pass', 'not_pass', 'could_not_complete']);
    expect(INSTALLED_APP_SECURITY_UNAVAILABLE_REASONS).toEqual([
      'companion_unavailable',
      'companion_not_ready',
      'timed_out',
      'unusable_output',
    ]);

    expect(isInstalledAppSecurityResult('pass')).toBe(true);
    expect(isInstalledAppSecurityResult('not_pass')).toBe(true);
    expect(isInstalledAppSecurityResult('could_not_complete')).toBe(true);
    expect(isInstalledAppSecurityResult('ok')).toBe(false);
    expect(isInstalledAppSecurityResult(null)).toBe(false);

    expect(isInstalledAppSecurityUnavailableReason('companion_unavailable')).toBe(true);
    expect(isInstalledAppSecurityUnavailableReason('companion_not_ready')).toBe(true);
    expect(isInstalledAppSecurityUnavailableReason('timed_out')).toBe(true);
    expect(isInstalledAppSecurityUnavailableReason('unusable_output')).toBe(true);
    expect(isInstalledAppSecurityUnavailableReason('bogus')).toBe(false);
    expect(isInstalledAppSecurityUnavailableReason(undefined)).toBe(false);
  });

  it('keeps the absent-reason key pin at `reason` (G-413)', () => {
    expect(SECURITY_REPORT_REASON_KEY_PIN).toBe('reason');
  });
});

describe('#3531 ST-4 — checkInstalledAppSecurity wrapper', () => {
  it('invokes installed_app_security_check with {} when archivePath is absent or blank', async () => {
    invokeMock.current.mockResolvedValue({ kind: 'cancelled' });
    await expect(checkInstalledAppSecurity()).resolves.toEqual({ kind: 'cancelled' });
    expect(invokeMock.current).toHaveBeenCalledWith('installed_app_security_check', {});

    invokeMock.current.mockClear();
    await checkInstalledAppSecurity('   ');
    expect(invokeMock.current).toHaveBeenCalledWith('installed_app_security_check', {});
  });

  it('forwards a named archivePath as { archivePath }', async () => {
    invokeMock.current.mockResolvedValue({ kind: 'report', report: PASS_REPORT });
    await expect(checkInstalledAppSecurity('C:/tmp/qa3147-valid-1.0.0.zip')).resolves.toEqual({
      kind: 'report',
      report: PASS_REPORT,
    });
    expect(invokeMock.current).toHaveBeenCalledWith('installed_app_security_check', {
      archivePath: 'C:/tmp/qa3147-valid-1.0.0.zip',
    });
  });

  it('resolves a pass report exactly, with NO reason key carried', async () => {
    invokeMock.current.mockResolvedValue({ kind: 'report', report: PASS_REPORT });
    const outcome = await checkInstalledAppSecurity();
    expect(outcome.kind).toBe('report');
    if (outcome.kind === 'report') {
      expect(outcome.report).toEqual(PASS_REPORT);
      expect('reason' in outcome.report).toBe(false);
    }
  });

  it('resolves a could-not-complete report for each of the four closed reasons', async () => {
    for (const reason of INSTALLED_APP_SECURITY_UNAVAILABLE_REASONS) {
      const report: InstalledAppSecurityReport = {
        ...PASS_REPORT,
        result: 'could_not_complete',
        reason,
      };
      invokeMock.current.mockResolvedValue({ kind: 'report', report });
      const outcome = await checkInstalledAppSecurity();
      expect(outcome).toEqual({ kind: 'report', report });
    }
  });

  it('rejects with a typed InstalledAppsCommandError preserving a frozen code', async () => {
    invokeMock.current.mockRejectedValue({
      code: 'no_manifest',
      detail: 'no fredo-app.json at the archive root',
    });
    await expect(checkInstalledAppSecurity()).rejects.toBeInstanceOf(InstalledAppsCommandError);
    await expect(checkInstalledAppSecurity()).rejects.toMatchObject({ code: 'no_manifest' });
  });

  it('maps an undefined adapter result to a typed io_error, never a crash', async () => {
    invokeMock.current.mockResolvedValue(undefined);
    await expect(checkInstalledAppSecurity()).rejects.toMatchObject({ code: 'io_error' });
  });

  it('handles a non-conforming reason: null boundary input without crashing (G-413)', async () => {
    const malformed = {
      ...PASS_REPORT,
      result: 'could_not_complete',
      reason: null,
    } as unknown as InstalledAppSecurityReport;
    invokeMock.current.mockResolvedValue({ kind: 'report', report: malformed });
    await expect(checkInstalledAppSecurity()).resolves.toEqual({
      kind: 'report',
      report: malformed,
    });
  });

  it('is exposed on the installedAppsClient object', () => {
    expect(installedAppsClient.checkInstalledAppSecurity).toBe(checkInstalledAppSecurity);
  });
});
