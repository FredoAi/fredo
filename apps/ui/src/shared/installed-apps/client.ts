/**
 * The installed-application command wrappers (Spec #3147, ST-6; the development
 * load added by Spec #3241, ST-2).
 *
 * | Wrapper | Rust command | Args | Success |
 * |---|---|---|---|
 * | `installPackage` | `installed_app_install` | `acknowledgement` + optional `archivePath` (absent ⇒ native picker) | `InstalledAppEntry` |
 * | `installDevelopmentPackage` | `installed_app_install_development` | `acknowledgement` + optional `archivePath` (absent ⇒ native picker) | `InstalledAppEntry` (`mode: development`) |
 * | `listInstalledApps` | `installed_apps_list` | — | `InstalledAppEntry[]` |
 * | `openInstalledApp` | `installed_app_open` | `appId` + optional `acknowledge: true` | `InstalledAppOpenOutcome` |
 * | `closeInstalledApp` | `installed_app_close` | `appId` | `bool` |
 * | `pushTheme` | `installed_apps_push_theme` | `payload` | `()` |
 * | `grantCapabilityConsent` | `installed_app_consent_grant` | `appId`, `capability` | `InstalledAppCapabilityStatus` |
 * | `revokeCapabilityConsent` | `installed_app_consent_revoke` | `appId`, `capability` | `InstalledAppCapabilityStatus` |
 * | `disableInstalledApp` | `installed_app_disable` | `appId` | `InstalledAppEntry` |
 * | `enableInstalledApp` | `installed_app_enable` | `appId` | `InstalledAppEntry` |
 * | `removeInstalledApp` | `installed_app_remove` | `appId` | `InstalledAppRemovalOutcome` |
 * | `getAddonFolder` | `installed_apps_addon_folder_get` | — | `AddonFolderStatus` |
 * | `setAddonFolder` | `installed_apps_addon_folder_set` | optional `folderPath` (absent/blank ⇒ native picker) | `AddonFolderStatus` |
 * | `clearAddonFolder` | `installed_apps_addon_folder_clear` | — | `AddonFolderStatus` |
 * | `checkInstalledAppSecurity` | `installed_app_security_check` | optional `archivePath` (absent/blank ⇒ native picker) | `InstalledAppSecurityCheckOutcome` |
 *
 * # Transport
 *
 * Every call goes through `adapterBridge.invoke()` — the shipped non-React seam
 * (`shared/utils/adapterBridge.ts`). There is deliberately **no static
 * `@tauri-apps/api` import**: the bridge owns the dynamic import and the
 * browser-dev fallback, and a static import would break `pnpm dev:ui`.
 *
 * # Failure is typed, and a malformed rejection cannot crash a pane
 *
 * The Rust commands return `Result<T, InstalledAppError>`, so a rejection
 * carries the error object. `InstalledAppsCommandError` re-throws it as a typed
 * error whose `code` is one of the 22 frozen codes, and `installedAppErrorFrom`
 * narrows ANY caught value (a typed error, a raw wire object, a string, an
 * `undefined` from a missing adapter) into an `InstalledAppError` with a
 * fallback `io_error`. Callers therefore always have a `code` to look a sentence
 * up by — never a crash and never a blank surface.
 */

import { adapterBridge } from '../utils/adapterBridge';
import {
  INSTALL_ACKNOWLEDGEMENT_TOKEN,
  isInstalledAppRefusalCode,
  type AddonFolderStatus,
  type FredoThemeTokens,
  type InstalledAppCapabilityStatus,
  type InstalledAppEntry,
  type InstalledAppError,
  type InstalledAppOpenOutcome,
  type InstalledAppRefusalCode,
  type InstalledAppRemovalOutcome,
  type InstalledAppSecurityCheckOutcome,
} from './types';

/** The `code` a malformed/unknown failure is reported under (the frozen set has no "unknown"). */
const FALLBACK_CODE: InstalledAppRefusalCode = 'io_error';

/** Detail used when a rejection carries nothing usable. */
const FALLBACK_DETAIL = 'the request to Fredo failed for an unknown reason';

/**
 * A command failure with a typed refusal code.
 *
 * Extends `Error` so a stack trace exists, but carries the wire fields
 * (`code`/`detail`/`field`) so a caller can render the sentence and the
 * specifics without re-parsing the message.
 */
export class InstalledAppsCommandError extends Error {
  readonly code: InstalledAppRefusalCode;
  readonly detail: string;
  /** Present iff the refusal concerns one manifest field; ABSENT otherwise. */
  readonly field?: string;

  constructor(refusal: InstalledAppError) {
    super(`[${refusal.code}] ${refusal.detail}`);
    this.name = 'InstalledAppsCommandError';
    this.code = refusal.code;
    this.detail = refusal.detail;
    if (refusal.field !== undefined) this.field = refusal.field;
  }
}

/**
 * Narrow any caught value into an `InstalledAppError`.
 *
 * Accepts (a) a typed `InstalledAppsCommandError`, (b) a raw wire rejection
 * object, (c) anything else (a string, `null`, an `undefined` returned by an
 * unregistered adapter). Never throws — an unusable value becomes
 * `{ code: 'io_error', detail: <fallback> }`, which every surface can render.
 */
export function installedAppErrorFrom(rejection: unknown): InstalledAppError {
  if (rejection instanceof InstalledAppsCommandError) {
    const narrow: InstalledAppError = {
      code: rejection.code,
      detail: rejection.detail,
    };
    if (rejection.field !== undefined) narrow.field = rejection.field;
    return narrow;
  }

  if (rejection !== null && typeof rejection === 'object') {
    const record = rejection as Record<string, unknown>;
    if (isInstalledAppRefusalCode(record.code)) {
      const detail =
        typeof record.detail === 'string' && record.detail.length > 0
          ? record.detail
          : FALLBACK_DETAIL;
      const narrow: InstalledAppError = { code: record.code, detail };
      // Absent-key discipline: only set `field` when it is a non-empty string,
      // so `null`/`undefined` never becomes a rendered value.
      if (typeof record.field === 'string' && record.field.length > 0) {
        narrow.field = record.field;
      }
      return narrow;
    }
  }

  return {
    code: FALLBACK_CODE,
    detail: typeof rejection === 'string' && rejection.length > 0 ? rejection : FALLBACK_DETAIL,
  };
}

/** Re-throw any failure as a typed command error. */
function asCommandError(rejection: unknown): InstalledAppsCommandError {
  if (rejection instanceof InstalledAppsCommandError) return rejection;
  return new InstalledAppsCommandError(installedAppErrorFrom(rejection));
}

/** The adapter returns `undefined` when no backend is registered (browser dev). */
function requireResult<T>(value: T | undefined, what: string): T {
  if (value === undefined) {
    throw new InstalledAppsCommandError({
      code: FALLBACK_CODE,
      detail: `Fredo could not ${what}: the backend did not answer`,
    });
  }
  return value;
}

/**
 * Install a package from a user-chosen `.zip`.
 *
 * `archivePath` omitted means "open the native picker" — the Rust command
 * treats an absent (or blank) path that way.
 */
export async function installPackage(archivePath?: string): Promise<InstalledAppEntry> {
  try {
    const args: Record<string, unknown> = {
      ...(archivePath === undefined || archivePath.trim() === '' ? {} : { archivePath }),
      acknowledgement: INSTALL_ACKNOWLEDGEMENT_TOKEN,
    };
    const entry = await adapterBridge.invoke<InstalledAppEntry>('installed_app_install', args);
    return requireResult(entry, 'install that package');
  } catch (rejection) {
    throw asCommandError(rejection);
  }
}

/**
 * Load a work-in-progress build as a **development build** (Spec #3241).
 *
 * Same argument rule as [`installPackage`]: `archivePath` omitted (or blank) means
 * "open the native picker", because the Rust command treats an absent/blank path
 * that way. The resolved entry carries `mode: 'development'`, and the backend has
 * written `<id>/development.json` into the install directory, so every marking
 * surface reads the same fact.
 *
 * This is the ONLY way to obtain a development build: the mode is a host-side load
 * decision and is not a manifest key, so a package cannot declare itself one.
 */
export async function installDevelopmentPackage(
  archivePath?: string,
): Promise<InstalledAppEntry> {
  try {
    const args: Record<string, unknown> = {
      ...(archivePath === undefined || archivePath.trim() === '' ? {} : { archivePath }),
      acknowledgement: INSTALL_ACKNOWLEDGEMENT_TOKEN,
    };
    const entry = await adapterBridge.invoke<InstalledAppEntry>(
      'installed_app_install_development',
      args,
    );
    return requireResult(entry, 'load that development build');
  } catch (rejection) {
    throw asCommandError(rejection);
  }
}

/** List every listed application (registry packages + addon-folder apps). Rejects with a typed refusal error. */export async function listInstalledApps(): Promise<InstalledAppEntry[]> {
  try {
    const entries = await adapterBridge.invoke<InstalledAppEntry[]>('installed_apps_list');
    const value = requireResult(entries, 'read the app list');
    // A malformed payload is a failed read, not an empty list — an empty list
    // would teach the user "nothing is installed" when the truth is otherwise.
    if (!Array.isArray(value)) {
      throw new InstalledAppsCommandError({
        code: FALLBACK_CODE,
        detail: 'Fredo could not read the app list: the listing was not a list',
      });
    }
    return value;
  } catch (rejection) {
    throw asCommandError(rejection);
  }
}

/**
 * Open an installed application in its own window (focuses an already-open one).
 *
 * Spec #3463: the host gate returns a structured outcome. `acknowledgement_required`
 * means no window was built and the application has no recorded acknowledgement;
 * the caller must show the third-party insecurity warning and retry with
 * `{ acknowledge: true }` only after the user explicitly acknowledges.
 *
 * Absent-key discipline: `acknowledge` is sent ONLY when true — a normal open
 * sends `{ appId }` (never `acknowledge: false`, never `null`).
 */
export async function openInstalledApp(
  appId: string,
  options?: { acknowledge?: boolean },
): Promise<InstalledAppOpenOutcome> {
  try {
    const args: Record<string, unknown> =
      options?.acknowledge === true ? { appId, acknowledge: true } : { appId };
    const outcome = await adapterBridge.invoke<InstalledAppOpenOutcome>(
      'installed_app_open',
      args,
    );
    return requireResult(outcome, 'open that application');
  } catch (rejection) {
    throw asCommandError(rejection);
  }
}

/** Close an installed application's window. `true` iff a window was actually closed. */
export async function closeInstalledApp(appId: string): Promise<boolean> {
  try {
    const closed = await adapterBridge.invoke<boolean>('installed_app_close', { appId });
    return closed === true;
  } catch (rejection) {
    throw asCommandError(rejection);
  }
}

/**
 * Push the host's resolved theme token values into the backend mirror.
 *
 * The producer is the host's theme effect (ST-5); this wrapper is the typed
 * seam, not a second source of theme truth. No optional fields, so there is no
 * absent-key case.
 */
export async function pushTheme(payload: FredoThemeTokens): Promise<void> {
  try {
    await adapterBridge.invoke<void>('installed_apps_push_theme', { payload });
  } catch (rejection) {
    throw asCommandError(rejection);
  }
}

/**
 * Grant one declared high-risk capability to one application (Spec #3146).
 *
 * The command's returned status is the AUTHORITY for that row — the settings
 * surface must not paint "Allowed" before this resolves (a grant is a claim about
 * the host's record, so optimistic UI would lie about a security fact), and it
 * must not re-read the projection afterwards (a reconcile read can paint a false
 * `io_error` verdict over a successful grant).
 *
 * A refusal is a typed [`InstalledAppsCommandError`] carrying one of the frozen
 * 22 install codes (`manifest_invalid_field` with `field: "capability"` for a
 * capability the package did not declare, `id_not_installed` for an unknown id).
 */
export async function grantCapabilityConsent(
  appId: string,
  capability: string,
): Promise<InstalledAppCapabilityStatus> {
  try {
    const status = await adapterBridge.invoke<InstalledAppCapabilityStatus>(
      'installed_app_consent_grant',
      { appId, capability },
    );
    return requireResult(status, 'record that permission');
  } catch (rejection) {
    throw asCommandError(rejection);
  }
}

/** Revoke one capability for one application. Returns the authoritative status. */
export async function revokeCapabilityConsent(
  appId: string,
  capability: string,
): Promise<InstalledAppCapabilityStatus> {
  try {
    const status = await adapterBridge.invoke<InstalledAppCapabilityStatus>(
      'installed_app_consent_revoke',
      { appId, capability },
    );
    return requireResult(status, 'revoke that permission');
  } catch (rejection) {
    throw asCommandError(rejection);
  }
}

// ── Spec #3144 — the three management commands ──────────────────────────────

/**
 * Turn an installed application off (Spec #3144).
 *
 * Returns the recomposed `InstalledAppEntry` — the authority for the row's new
 * state. The surface must paint the state word from THIS result, never
 * optimistically (the word is a claim about the host's record).
 *
 * An unknown id, or a write that fails, rejects with a typed
 * [`InstalledAppsCommandError`] (`id_not_installed` / `io_error` — the frozen
 * vocabulary, never a new code).
 */
export async function disableInstalledApp(appId: string): Promise<InstalledAppEntry> {
  try {
    const entry = await adapterBridge.invoke<InstalledAppEntry>('installed_app_disable', {
      appId,
    });
    return requireResult(entry, 'turn that application off');
  } catch (rejection) {
    throw asCommandError(rejection);
  }
}

/** Turn an installed application back on. Returns the authoritative entry. */
export async function enableInstalledApp(appId: string): Promise<InstalledAppEntry> {
  try {
    const entry = await adapterBridge.invoke<InstalledAppEntry>('installed_app_enable', {
      appId,
    });
    return requireResult(entry, 'turn that application on');
  } catch (rejection) {
    throw asCommandError(rejection);
  }
}

/**
 * Remove an installed application. Returns the removal outcome.
 *
 * `dataKept` is the observed treatment of the application's stored data — the
 * value the pre-confirmation disclosure must have matched. A removal that cannot
 * complete rejects with a typed [`InstalledAppsCommandError`] reusing `io_error`.
 */
export async function removeInstalledApp(appId: string): Promise<InstalledAppRemovalOutcome> {
  try {
    const outcome = await adapterBridge.invoke<InstalledAppRemovalOutcome>(
      'installed_app_remove',
      { appId },
    );
    return requireResult(outcome, 'remove that application');
  } catch (rejection) {
    throw asCommandError(rejection);
  }
}

// ── Spec #3503 — the three addon-folder commands (AC1) ──────────────────────

/**
 * Read the addon folder's status without changing anything (Spec #3503, R-1.1).
 *
 * The read is per call — nothing about the addon folder is cached between calls,
 * so a folder changed outside Fredo is observed on the next read with no restart.
 */
export async function getAddonFolder(): Promise<AddonFolderStatus> {
  try {
    const status = await adapterBridge.invoke<AddonFolderStatus>('installed_apps_addon_folder_get');
    return requireResult(status, 'read the addon folder');
  } catch (rejection) {
    throw asCommandError(rejection);
  }
}

/**
 * Point Fredo at an addon folder (Spec #3503, R-1.1).
 *
 * `folderPath` omitted (or blank) means "open the native folder picker" — the
 * Rust command treats an absent path that way, and a DISMISSED picker is a
 * successful no-op returning the unchanged status. The returned status is the
 * ONLY authority for the block's state (never the requested path).
 */
export async function setAddonFolder(folderPath?: string): Promise<AddonFolderStatus> {
  try {
    const args: Record<string, unknown> =
      folderPath === undefined || folderPath.trim() === '' ? {} : { folderPath };
    const status = await adapterBridge.invoke<AddonFolderStatus>(
      'installed_apps_addon_folder_set',
      args,
    );
    return requireResult(status, 'set the addon folder');
  } catch (rejection) {
    throw asCommandError(rejection);
  }
}

/**
 * Clear the addon folder (Spec #3503, R-1.2).
 *
 * No folder is configured afterwards and the document is KEPT (versioned) with no
 * `addonFolder` key — the returned status reads `state: "unset"` with the `path`
 * key absent.
 */
export async function clearAddonFolder(): Promise<AddonFolderStatus> {
  try {
    const status = await adapterBridge.invoke<AddonFolderStatus>(
      'installed_apps_addon_folder_clear',
    );
    return requireResult(status, 'clear the addon folder');
  } catch (rejection) {
    throw asCommandError(rejection);
  }
}

// ── Spec #3531 — the companion security check wrapper ───────────────────────

/**
 * Run the companion security check on a package archive (Spec #3531,
 * consuming #3491's published `installed_app_security_check`).
 *
 * `archivePath` omitted (or blank) means "open the native picker" — the Rust
 * command treats an absent/blank path that way. The outcome is either
 * `{ kind: 'cancelled' }` (the picker was dismissed) or `{ kind: 'report', report }`;
 * a refusal rejects with the existing typed [`InstalledAppsCommandError`] carrying
 * one of the frozen 22 codes (no new error type, no new code).
 */
export async function checkInstalledAppSecurity(
  archivePath?: string,
): Promise<InstalledAppSecurityCheckOutcome> {
  try {
    const args: Record<string, unknown> =
      archivePath === undefined || archivePath.trim() === '' ? {} : { archivePath };
    const outcome = await adapterBridge.invoke<InstalledAppSecurityCheckOutcome>(
      'installed_app_security_check',
      args,
    );
    return requireResult(outcome, 'run the security check');
  } catch (rejection) {
    throw asCommandError(rejection);
  }
}

/** The fifteen wrappers, also available as one object for injection in tests. */
export const installedAppsClient = {  installPackage,
  installDevelopmentPackage,
  listInstalledApps,
  openInstalledApp,
  closeInstalledApp,
  pushTheme,
  grantCapabilityConsent,
  revokeCapabilityConsent,
  disableInstalledApp,
  enableInstalledApp,
  removeInstalledApp,
  getAddonFolder,
  setAddonFolder,
  clearAddonFolder,
  checkInstalledAppSecurity,
};
