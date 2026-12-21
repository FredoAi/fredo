/**
 * Spec #3508 ST-1 — the app-mode registration seam.
 *
 * A built-in Fredo application declares, in its own webview, the **control
 * prompt** the companion adopts when it is bound to that app and an optional
 * **live context provider** that is invoked fresh on every read. This module is
 * the ONE registration seam and the ONE synchronous read the agent bridge and
 * the companion consume:
 *
 *   - `registerAppMode(appId, declaration)` stores one entry per `appId` in a
 *     module-scoped `Map` (per webview, never persisted). The LAST registration
 *     for an `appId` wins and the returned disposer is idempotent — calling it
 *     twice, or after a newer registration, never removes the newer entry.
 *   - `readAppModeTurnData(appId)` resolves the per-turn data FRESH on every
 *     call: the context provider is invoked on every read (never cached), and
 *     the result carries the filtered, serialized context bounded by
 *     `APP_MODE_CONTEXT_MAX_BYTES`.
 *   - `listAppModeAppIds()` / `resetAppModeForTests()` are diagnostics and test
 *     reset only.
 *
 * Bounds (UTF-8 bytes):
 *   - prompt: `APP_MODE_PROMPT_MAX_BYTES` (4096) — an over-cap prompt is REFUSED
 *     at registration (`AppModeRegistrationError`, nothing published);
 *   - serialized filtered context: `APP_MODE_CONTEXT_MAX_BYTES` (8192) — an
 *     over-cap context degrades to `context: null, contextOmitted: true` (never
 *     truncated, never blocking);
 *   - rendered app-mode message: `APP_MODE_MAX_BYTES` (16384) — enforced by the
 *     turn composer (`companionDispatch.ts`).
 *
 * Degradation: an absent provider, a provider returning `null`, an empty
 * `entries` list, a malformed payload (`version` not 1, `entries` not an array,
 * an entry with a non-string `key`/`value`) or a throwing provider all degrade
 * deterministically to `context: null, contextOmitted: false` — this module
 * never throws out of a read.
 *
 * Exclusion: an entry flagged `hidden: true` or `secret: true` is dropped
 * BEFORE serialization and before the cap is measured; a surviving entry is
 * serialized as `{ key, value }` only (no `hidden`/`secret` key is carried).
 *
 * Purity: this module imports NO React, DOM, Tauri, IPC or storage module and
 * reads only its own module-scoped registry (plus the shipped description
 * source lookup for the app's display name). It is in-webview TypeScript — no
 * host command, no capability, no transport.
 */

import { locateAppDescriptionSource } from '../app-intelligibility/description';

/** The app-mode payload version (`AppModeContext.version` must equal this). */
export const APP_MODE_VERSION = 1;

/** The prompt cap, in UTF-8 bytes — an over-cap prompt is refused at registration. */
export const APP_MODE_PROMPT_MAX_BYTES = 4096;

/** The serialized filtered context cap, in UTF-8 bytes — over cap is omitted, never truncated. */
export const APP_MODE_CONTEXT_MAX_BYTES = 8192;

/** The rendered app-mode message cap, in UTF-8 bytes (enforced by the turn composer). */
export const APP_MODE_MAX_BYTES = 16384;

/**
 * One context entry. `hidden`/`secret` entries are EXCLUDED from the turn; a
 * surviving entry carries no `hidden`/`secret` key in the serialized context.
 */
export interface AppModeContextEntry {
  readonly key: string;
  readonly value: string;
  readonly hidden?: boolean;
  readonly secret?: boolean;
}

/** The live context an application's provider returns for one turn. */
export interface AppModeContext {
  readonly version: 1;
  readonly appId: string;
  readonly entries: readonly AppModeContextEntry[];
}

/** An application's synchronous context provider — invoked FRESH on every read. */
export type AppModeContextProvider = () => AppModeContext | null;

/** What an application registers: the required prompt and an optional context provider. */
export interface AppModeDeclaration {
  readonly prompt: string;
  readonly context?: AppModeContextProvider;
}

/** The resolved per-turn data the companion reads (fresh, never cached). */
export interface AppModeTurnData {
  readonly appId: string;
  readonly appName: string;
  readonly prompt: string;
  readonly context: string | null;
  readonly contextOmitted: boolean;
}

/** The typed refusal for an invalid app-mode registration — nothing is published. */
export class AppModeRegistrationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AppModeRegistrationError';
  }
}

interface AppModeEntry {
  readonly prompt: string;
  readonly context: AppModeContextProvider | null;
}

/** Module-scoped: the live declarations keyed by `appId` (last registration wins). */
const registry = new Map<string, AppModeEntry>();

/**
 * The UTF-8 byte length of a string — the unit every app-mode cap is expressed
 * in. A surrogate pair counts as ONE four-byte code point (mirrors the shipped
 * `utf8ByteLength` rule; never `.length`, which counts UTF-16 code units).
 */
function utf8ByteLength(value: string): number {
  let bytes = 0;
  for (let index = 0; index < value.length; ) {
    const codePoint = value.codePointAt(index) ?? 0;
    bytes +=
      codePoint <= 0x7f
        ? 1
        : codePoint <= 0x7ff
          ? 2
          : codePoint <= 0xffff
            ? 3
            : 4;
    index += codePoint > 0xffff ? 2 : 1;
  }
  return bytes;
}

/**
 * The bound app's display name, from the ONE description-source resolver, else
 * the id itself (the typed fallback — never a fabricated label).
 */
function appNameFor(appId: string): string {
  const source = locateAppDescriptionSource(appId);
  if (source === null) return appId;
  const name = source.origin === 'built-in' ? source.feature.name : source.entry.displayName;
  const trimmed = typeof name === 'string' ? name.trim() : '';
  return trimmed === '' ? appId : trimmed;
}

/**
 * Resolve one provider's live context into the bounded serialized string.
 *
 * Never throws: every malformed / empty / throwing shape degrades to
 * `{ context: null, contextOmitted: false }`. Only a VALID payload whose
 * filtered serialization exceeds `APP_MODE_CONTEXT_MAX_BYTES` yields
 * `{ context: null, contextOmitted: true }`.
 */
function resolveContext(
  key: string,
  provider: AppModeContextProvider | null,
): { readonly context: string | null; readonly contextOmitted: boolean } {
  const degraded = { context: null, contextOmitted: false } as const;
  if (provider === null) return degraded;

  let raw: unknown;
  try {
    raw = provider();
  } catch {
    return degraded;
  }
  if (raw === null || typeof raw !== 'object') return degraded;

  const candidate = raw as Partial<AppModeContext>;
  if (candidate.version !== APP_MODE_VERSION) return degraded;
  if (!Array.isArray(candidate.entries)) return degraded;

  const filtered: { readonly key: string; readonly value: string }[] = [];
  for (const item of candidate.entries as readonly unknown[]) {
    if (item === null || typeof item !== 'object') return degraded;
    const entry = item as Partial<AppModeContextEntry>;
    // Exclude hidden/secret entries BEFORE validating or measuring their value.
    if (entry.hidden === true || entry.secret === true) continue;
    if (typeof entry.key !== 'string' || typeof entry.value !== 'string') return degraded;
    // Only `{ key, value }` is serialized: no `hidden`/`secret` key is carried.
    filtered.push({ key: entry.key, value: entry.value });
  }
  if (filtered.length === 0) return degraded;

  const serialized = JSON.stringify({
    version: APP_MODE_VERSION,
    appId: key,
    entries: filtered,
  });
  if (utf8ByteLength(serialized) > APP_MODE_CONTEXT_MAX_BYTES) {
    return { context: null, contextOmitted: true };
  }
  return { context: serialized, contextOmitted: false };
}

/**
 * Register one application's app-mode declaration; the returned disposer
 * unregisters it. Both registration and disposal are idempotent: registering
 * again replaces the entry (a StrictMode remount), and calling the disposer
 * twice — or after a newer registration — never removes the newer entry.
 *
 * Refuses (throws `AppModeRegistrationError`, publishing NOTHING) a blank app
 * id, a blank prompt, a prompt over `APP_MODE_PROMPT_MAX_BYTES` UTF-8 bytes, or
 * a `context` that is present and not a function. An absent `context` key is
 * accepted (a prompt-only declaration).
 */
export function registerAppMode(appId: string, declaration: AppModeDeclaration): () => void {
  const key = typeof appId === 'string' ? appId.trim() : '';
  if (key === '') {
    throw new AppModeRegistrationError('app-mode: appId must be a non-blank string');
  }

  const declared =
    declaration !== null && typeof declaration === 'object'
      ? (declaration as Partial<AppModeDeclaration>)
      : {};
  const prompt = typeof declared.prompt === 'string' ? declared.prompt : '';
  if (prompt.trim() === '') {
    throw new AppModeRegistrationError('app-mode: prompt must be a non-blank string');
  }
  if (utf8ByteLength(prompt) > APP_MODE_PROMPT_MAX_BYTES) {
    throw new AppModeRegistrationError(
      `app-mode: prompt exceeds APP_MODE_PROMPT_MAX_BYTES (${APP_MODE_PROMPT_MAX_BYTES}) UTF-8 bytes`,
    );
  }

  const rawContext = declared.context;
  if (rawContext !== undefined && typeof rawContext !== 'function') {
    throw new AppModeRegistrationError('app-mode: context must be a function when supplied');
  }

  const entry: AppModeEntry = {
    prompt,
    context: typeof rawContext === 'function' ? rawContext : null,
  };
  registry.set(key, entry);

  let disposed = false;
  return () => {
    if (disposed) return;
    disposed = true;
    if (registry.get(key) === entry) registry.delete(key);
  };
}

/**
 * A FRESH `AppModeTurnData` for `appId`, or `null` when the app registered
 * nothing (or the id is blank). The context provider is invoked on EVERY read —
 * the result is never cached. Never throws.
 */
export function readAppModeTurnData(appId: string): AppModeTurnData | null {
  const key = typeof appId === 'string' ? appId.trim() : '';
  if (key === '') return null;
  const entry = registry.get(key);
  if (entry === undefined) return null;

  const { context, contextOmitted } = resolveContext(key, entry.context);
  return {
    appId: key,
    appName: appNameFor(key),
    prompt: entry.prompt,
    context,
    contextOmitted,
  };
}

/** Registered app ids (diagnostics/tests only). */
export function listAppModeAppIds(): readonly string[] {
  return [...registry.keys()];
}

/** Test-only: drop every registered declaration. Never call from app code. */
export function resetAppModeForTests(): void {
  registry.clear();
}
