/**
 * Settings — Infrastructure module (NOT an FredoApplicationClass / grid feature).
 *
 * This module is structural infrastructure shared across the app — it provides
 * persistence to all other features. It does not register in applicationRegistry
 * and does not render in the Home grid.
 *
 * SAD equivalent: `infrastructure/storage/` in the Rust backend.
 *
 * ──────────────────────────────────────────────────────────────────────────────
 * Settings Service — the single place where all settings persistence lives.
 *
 * Every read and write goes through here. The service:
 *   1. Tries the Tauri `save_setting` / `get_setting` SQLite commands first.
 *   2. Falls back to localStorage for the Vite dev server (no Tauri host) — and,
 *      with a host PRESENT, a thrown `get_setting` is reported as a read FAILURE
 *      through `get`'s optional trailing `onHostReadFailure` channel (#3496 ST3-2)
 *      before the same fallback value is returned.
 *
 * Usage (non-React):
 *   import { settingsService } from '@/applications/settings';
 *   await settingsService.set('my_key', 'value');
 *   const v = await settingsService.get('my_key', 'default');
 *
 * Usage (React):
 *   const [theme, setTheme] = usePersistedSetting('Fredo_theme', 'classic');
 *   // or call settingsService directly inside async handlers
 */

import { adapterBridge } from '../../shared/utils/adapterBridge';

// ── Core service ──────────────────────────────────────────────────────────────

/**
 * Result of a settings write. `{ ok: true }` means the `save_setting` invocation
 * resolved; `{ ok: false, error }` carries the rejection's message verbatim so a
 * failed write surfaces at the caller instead of being swallowed.
 */
export type SettingsWriteResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly error: string };

/**
 * G-275 read lever (Spec #3496 ST3-2), the READ sibling of the shipped
 * `SETTINGS_WRITE_FAIL_GLOBAL` (`./useSettingsWrite.ts`): a `window` global read
 * on every read. A non-empty string short-circuits the host read, reports that
 * string verbatim through the same `onHostReadFailure` channel a genuine host
 * read failure uses, and returns the shadow/default. Absent/empty/non-string is
 * inert. It is test-only, touches no backend/IPC surface, and exists so the
 * failed-read path (L1.7 / AC3) has a live lever.
 */
export const SETTINGS_READ_FAIL_GLOBAL = '__fredoForceFailSettingRead';

/** Read the forced-read-failure lever per call. Only a non-empty string short-circuits. */
function readForcedReadFailure(): string | null {
  if (typeof window === 'undefined') return null;
  const raw = (window as unknown as Record<string, unknown>)[SETTINGS_READ_FAIL_GLOBAL];
  return typeof raw === 'string' && raw.length > 0 ? raw : null;
}

/** Same string / `Error.message` / `String(e)` rule as `settingsService.set`. */
function readErrorMessage(e: unknown): string {
  return typeof e === 'string' ? e : e instanceof Error ? e.message : String(e);
}

/**
 * The ONE read implementation (Spec #3496 ST3-2). `settingsService.get` is a thin
 * entry point over it; the optional trailing `onHostReadFailure` channel is how a
 * caller that cares about FAILURE observability (the zone-layout store, L1.7)
 * learns that a HOST read failed — without changing any return value.
 *
 * A thrown transport error is the "no Tauri host (Vite dev server)" signal ONLY
 * where no Tauri host exists (`'__TAURI_INTERNALS__' in window` is the same host
 * predicate `adapterBridge.invoke` itself uses). With a host PRESENT a thrown
 * `get_setting` invocation is a read FAILURE: it is reported through the channel
 * AND the shadow/default is returned, byte-identical to before.
 */
async function readSetting<T>(
  key: string,
  defaultValue: T,
  parse: (raw: string) => T,
  onHostReadFailure?: (detail: string) => void,
): Promise<T> {
  // The lever short-circuits BEFORE the host read, so a forced failure exercises
  // the SAME channel a real host read failure uses (one world, not a third).
  const forced = readForcedReadFailure();
  if (forced !== null) {
    onHostReadFailure?.(forced);
    return readShadow(key, defaultValue, parse);
  }

  // 1. Try SQLite via Tauri
  let raw: string | null | undefined;
  try {
    raw = await adapterBridge.invoke<string | null>('get_setting', { key });
  } catch (e) {
    // No host → the shadow fallback (unchanged). Host present → a real read
    // failure, reported through the channel before the same fallback is returned.
    if (typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window) {
      onHostReadFailure?.(readErrorMessage(e));
    }
    return readShadow(key, defaultValue, parse);
  }

  // No adapter registered (jsdom / plain Vite dev server): the bridge resolves
  // `undefined` instead of a real DB answer. That is the no-host signal, NOT an
  // authoritative "absent", so the shadow fallback still applies here.
  if (raw === undefined) return readShadow(key, defaultValue, parse);

  // The DB read succeeded, so it is authoritative: an absent value (`null`/`""`)
  // resolves to `defaultValue` and must NEVER be overridden by a stale
  // localStorage shadow (AC4: absent → default). A corrupt value is likewise
  // authoritative-absent — the shadow is not consulted.
  if (raw === null || raw === '') return defaultValue;
  try {
    return parse(raw);
  } catch {
    return defaultValue;
  }
}

export const settingsService = {
  /**
   * Read a setting.
   * Returns `defaultValue` if the key has never been saved.
   *
   * The ADDITIVE trailing `onHostReadFailure` channel (Spec #3496 ST3-2) is
   * optional, so every existing call shape is unchanged by construction; it fires
   * only when a host is present and the `get_setting` invocation threw (or when
   * the read lever is set). Known limitation: a genuine host read failure whose
   * invocation RESOLVES `undefined` is indistinguishable from "no adapter
   * registered" and is not reported.
   */
  async get<T>(
    key: string,
    defaultValue: T,
    deserialize?: (raw: string) => T,
    onHostReadFailure?: (detail: string) => void,
  ): Promise<T> {
    return readSetting(key, defaultValue, deserialize ?? defaultDeserialize<T>, onHostReadFailure);
  },

  /**
   * Persist a setting.
   * Writes to localStorage first (synchronous, instant), then to SQLite via Tauri.
   * Never rejects: a failed `save_setting` resolves `{ ok: false, error }` with
   * the rejection's message verbatim so callers can surface it.
   */
  async set(key: string, value: string): Promise<SettingsWriteResult> {
    // Keep localStorage in sync so dev server and same-session reads work
    try { localStorage.setItem(key, value); } catch { /* quota exceeded */ }

    // Persist to SQLite when running inside Tauri
    try {
      await adapterBridge.invoke('save_setting', { key, value });
      return { ok: true };
    } catch (e) {
      const error = typeof e === 'string' ? e : e instanceof Error ? e.message : String(e);
      return { ok: false, error };
    }
  },

  /**
   * Remove a setting from both stores.
   */
  async remove(key: string): Promise<void> {
    localStorage.removeItem(key);
    try { await adapterBridge.invoke('save_setting', { key, value: '' }); } catch { /* dev */ }
  },
};

// ── Helpers ───────────────────────────────────────────────────────────────────

/**
 * Read a value from the localStorage shadow store. Used ONLY when no Tauri host
 * answered the DB read (a thrown transport error, or an unregistered bridge in
 * the Vite dev server / jsdom) or when the read lever forces a failure. A
 * successful DB read is authoritative and never reaches here — see `readSetting`.
 */
function readShadow<T>(key: string, defaultValue: T, parse: (raw: string) => T): T {
  const stored = localStorage.getItem(key);
  if (stored != null) {
    try { return parse(stored); } catch { /* corrupted — use default */ }
  }
  return defaultValue;
}

function defaultDeserialize<T>(raw: string): T {
  try { return JSON.parse(raw) as T; } catch { return raw as unknown as T; }
}

/** Serialize any value to a string for storage. */
export function serializeValue<T>(value: T): string {
  return typeof value === 'string' ? value : JSON.stringify(value);
}

