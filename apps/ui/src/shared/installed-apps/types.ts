/**
 * Wire mirrors for the installed-application commands (Spec #3147, ST-6).
 *
 * Every shape here is the TypeScript side of a Rust struct in
 * `apps/tauri/src-tauri/src/applications/installed_apps/` — the Rust is
 * authoritative and these interfaces are a faithful copy of its `camelCase`
 * serialisation:
 *
 * | TS type | Rust source |
 * |---|---|
 * | `InstalledAppRefusalCode` | `mod.rs` — `InstalledAppRefusalCode`, serde `snake_case`, FROZEN at 22 |
 * | `InstalledAppError` | `mod.rs` — `InstalledAppError` (`code`, `detail`, optional `field`) |
 * | `InstalledAppEntry` | `store.rs` — `InstalledAppEntry` (the list projection) |
 * | `InstalledAppCapabilityStatus` | `store.rs` — `InstalledAppCapabilityStatus` (the `capabilities` member) |
 * | `CapabilityRefusal` | `authority.rs` — the six-code dispatch refusal (the spine's type) |
 * | `FredoThemeToken(s)` | `theme_state.rs` — `ThemeToken` / `ThemePayload` |
 *
 * # The optional-field rule (G-413)
 *
 * Optional values crossing Rust → webview are `Option<T>` with
 * `#[serde(skip_serializing_if = "Option::is_none")]` on the Rust side, so an
 * unset optional arrives as an **ABSENT KEY, never an explicit `null`**. That is
 * why `field` and `description` are optional properties here rather than
 * `| null`: every renderer tests for the KEY (`entry.description !== undefined`),
 * so no `undefined`/`null` can leak into the DOM.
 */

/**
 * The frozen refusal vocabulary (22 codes), in the backend's documented order.
 *
 * The array is the ONE runtime source and the union is derived from it, so the
 * client can narrow a rejection payload against it (`isInstalledAppRefusalCode`)
 * without a second hand-kept list. These strings are the wire form of the Rust
 * enum's `as_str()` and are part of the shipped contract — the copy map in
 * `refusals.ts` keys on exactly these. Never extend the array; a read path that
 * wants a new code reuses an existing one (see the `io_error` note in
 * `refusals.ts`).
 */
export const INSTALLED_APP_REFUSAL_CODES = [
  'not_a_zip',
  'no_manifest',
  'manifest_malformed',
  'manifest_unknown_field',
  'manifest_invalid_field',
  'unsupported_manifest_version',
  'id_invalid',
  'id_reserved',
  'version_invalid',
  'engines_range_invalid',
  'host_incompatible',
  'entry_missing',
  'entry_invalid',
  'unsafe_path',
  'reserved_path',
  'archive_too_large',
  'already_installed',
  'io_error',
  'integrity_mismatch',
  'integrity_record_corrupt',
  'id_not_installed',
  'id_is_installed_app',
] as const;

/** The frozen refusal code union (derived from the runtime list above). */
export type InstalledAppRefusalCode = (typeof INSTALLED_APP_REFUSAL_CODES)[number];

/** Runtime guard: is this value one of the 22 frozen codes? */
export function isInstalledAppRefusalCode(value: unknown): value is InstalledAppRefusalCode {
  return (
    typeof value === 'string' &&
    (INSTALLED_APP_REFUSAL_CODES as readonly string[]).includes(value)
  );
}

/**
 * The `Err` side of every installed-app command.
 *
 * A rejected command call carries this object (Tauri serialises the Rust
 * `Err(InstalledAppError)` into the rejection payload).
 */
export interface InstalledAppError {
  code: InstalledAppRefusalCode;
  /** Human-readable detail. Rendered, never parsed. */
  detail: string;
  /** Present iff the refusal concerns one manifest field; an ABSENT KEY otherwise. */
  field?: string;
}

/**
 * The three lifecycle states a listed application can be in (Spec #3144).
 *
 * The array is the ONE runtime source; the union is derived from it, so the
 * client can narrow a wire value without a second hand-kept list. These strings
 * are the wire form of the Rust `InstalledAppState` (`snake_case`) and are part
 * of the shipped contract — never rename one.
 *
 * Precedence is the backend's, not this module's: `disabled` > `failing` >
 * `working`. The UI reads the single resolved `state` off the entry; it never
 * re-derives the precedence (a second derivation would be a second source of
 * truth for one claim).
 */
export const INSTALLED_APP_STATES = ['working', 'failing', 'disabled'] as const;

/** A listed application's lifecycle state. */
export type InstalledAppLifecycleState = (typeof INSTALLED_APP_STATES)[number];

/** Runtime guard: is this value one of the three lifecycle states? */
export function isInstalledAppLifecycleState(
  value: unknown,
): value is InstalledAppLifecycleState {
  return (
    typeof value === 'string' &&
    (INSTALLED_APP_STATES as readonly string[]).includes(value)
  );
}

/**
 * How an installed application was loaded (Spec #3241).
 *
 * The array is the ONE runtime source; the union is derived from it. These
 * strings are the wire form of the Rust `InstalledAppMode` (`snake_case`) and are
 * part of the shipped contract — never rename one.
 *
 * Deliberately DIFFERENT from the painted word: the wire value is the
 * machine-readable `development`, while every painted surface shows the token
 * `DEVELOPMENT_MARKER_TOKEN` (`Development`). A later "cleanup" that aligned the
 * two would break either the serde contract or the uniformity rule — do not
 * attempt it.
 */
export const INSTALLED_APP_MODES = ['released', 'development'] as const;

/** How an installed application was loaded. */
export type InstalledAppMode = (typeof INSTALLED_APP_MODES)[number];

/** Runtime guard: is this value one of the two install modes? */
export function isInstalledAppMode(value: unknown): value is InstalledAppMode {
  return (
    typeof value === 'string' &&
    (INSTALLED_APP_MODES as readonly string[]).includes(value)
  );
}

// ── Spec #3503 — the app source classes (AC3) and the entry origin (R-3.5) ────

/**
 * The two SOURCE CLASSES an app inventory entry can carry (Spec #3503, AC3).
 *
 * The array is the ONE runtime source; the union is derived from it. These are
 * the machine-readable spellings of the two classes the product now names in
 * user-facing copy — `in-build` (Fredo's bundled apps, registered as React
 * components) and `third-party` (the configured addon folder, or a zip-installed
 * package). The painted WORD (`In-build` / `Third-party`) is
 * `SOURCE_CLASS_TOKENS` in `shared/app-inventory/appInventory.ts`; the wire-free
 * class is never spelled with a capital.
 *
 * Deliberately NOT the retired vocabulary: `built-in`/`native` must never appear
 * as a class value (the PO's vocabulary decision, Spec #3503).
 */
export const APP_SOURCE_CLASSES = ['in-build', 'third-party'] as const;

/** The source class of an app inventory entry. */
export type AppSourceClass = (typeof APP_SOURCE_CLASSES)[number];

/** Runtime guard: is this value one of the two source classes? */
export function isAppSourceClass(value: unknown): value is AppSourceClass {
  return (
    typeof value === 'string' && (APP_SOURCE_CLASSES as readonly string[]).includes(value)
  );
}

/**
 * How a THIRD-PARTY listed application was sourced (Spec #3503, R-3.5).
 *
 * The array is the ONE runtime source; the union is derived from it. These
 * strings are the wire form of the Rust `AppOrigin` (`serde` `snake_case`) and
 * are part of the shipped contract — never rename one. A folder-sourced app
 * reads `addon-folder`; a zip-installed package (the shipped registry) reads
 * `installed`. Never a third member: the class is `AppSourceClass`, not this.
 */
export const APP_ORIGINS = ['installed', 'addon-folder'] as const;

/** How a third-party application was sourced. */
export type AppOrigin = (typeof APP_ORIGINS)[number];

/** Runtime guard: is this value one of the two origins? */
export function isAppOrigin(value: unknown): value is AppOrigin {
  return typeof value === 'string' && (APP_ORIGINS as readonly string[]).includes(value);
}

/**
 * The ONE visible token every painted marking surface shows (Spec #3241).
 *
 * Painted verbatim, capitalised exactly like this, as a whole word on S1 (the
 * title's leading run), S2 (the band sentence's leading phrase), S3 (the settings
 * chip) and S4 (the launcher chip). It is **not** the wire value
 * (`InstalledAppMode` is `development`), and it is **not** the spoken form
 * (`appInventoryAccessibleName` says `development build` in lower case since
 * Spec #3503 ST-3 retired `installedAppEntryAccessibleName`, because a mid-name
 * capital can be spelled out by some screen readers).
 */
export const DEVELOPMENT_MARKER_TOKEN = 'Development';

/**
 * The list projection — what the settings pane and the launcher render.
 *
 * `enginesFredo` is the declared range **verbatim**, never resolved to a
 * boolean: the host already refused an incompatible package at install time, so
 * the UI only reports what the package declared.
 */
export interface InstalledAppEntry {
  id: string;
  displayName: string;
  version: string;
  enginesFredo: string;
  /** RFC 3339 timestamp of the completed install. */
  installedAt: string;
  /** Derived by the backend: `installed-<id>`. */
  windowLabel: string;
  /** ABSENT KEY when the manifest omitted a description — never `null`. */
  description?: string;
  /**
   * The application's lifecycle state (Spec #3144). ALWAYS present. `working` is
   * a claim about the HOST'S RECORD ("no recorded failure"), never a claim that
   * the application is running (G-475) — the surface must word it as a record.
   */
  state: InstalledAppLifecycleState;
  /**
   * The host's witness code for a `failing` state (Spec #3144). An **ABSENT KEY**
   * when the state is not `failing` (Adjudication 10.6), never `null`.
   *
   * The landable domain is `integrity_mismatch | integrity_record_corrupt |
   * io_error`: `id_not_installed` is deliberately NOT landable here, because an
   * application with no install directory cannot be listed at all (Adjudication
   * 10.4). Render the reason through `installedAppFailureReason` (the inventory's
   * own copy authority) — never through the install/open `refusalCopy`.
   */
  failureCode?: InstalledAppRefusalCode;
  /**
   * The declared/granted backend reach (Spec #3146). ALWAYS present — the
   * backend always emits the three arrays (empty when the package declared
   * nothing), so read it directly: no `?.`, no `?? []`.
   */
  capabilities: InstalledAppCapabilityStatus;
  /**
   * How this application was loaded (Spec #3241). **ALWAYS present** — never
   * optional, never `null`, exactly like `state` and `capabilities`.
   *
   * Read it directly (`entry.mode === 'development'`) with no fallback chain: an
   * absent member would be a wire-contract break, not an older host, because the
   * backend constructor cannot omit it (all four take the mode).
   */
  mode: InstalledAppMode;
  /**
   * How this THIRD-PARTY application was sourced (Spec #3503, R-3.5). ALWAYS
   * emitted by the host for a listed entry — an absent member would be the same
   * wire-contract break the other always-present members already refuse.
   *
   * Typed OPTIONAL here in the same ONE landing that introduces it: the backend
   * field lands with ST-2, and forcing every existing `InstalledAppEntry` literal
   * in the tree to restate it would make this otherwise-additive mirror a
   * whole-tree reshape (the plan binds `types.ts`'s diff as additive). A consumer
   * that needs the CLASS reads `AppSourceClass` off the inventory projection,
   * never this field directly.
   */
  origin?: AppOrigin;
}

/**
 * What a completed removal did (Spec #3144). Mirrors `commands_manage.rs` —
 * `InstalledAppRemovalOutcome`, `camelCase`.
 *
 * `dataKept` is the MEANING the pre-confirmation disclosure must match; the
 * design keeps stored data (`true`), so no destructive primitive is introduced.
 */
export interface InstalledAppRemovalOutcome {
  appId: string;
  removed: boolean;
  dataKept: boolean;
  dataTables: string[];
}

/**
 * The closed capability vocabulary (`capabilities.version: 1`, Spec #3146),
 * in the backend's documented order (`mod.rs` — `CAPABILITY_IDS`).
 *
 * The array is the ONE runtime source; the union is derived from it. The STRING
 * VALUES are the wire form of a package manifest's `capabilities` declaration
 * and of the runtime's action→capability table, so they are part of the shipped
 * contract — never rename one, and never add an id without adding it here (the
 * backend refuses an undeclared id at install).
 */
export const CAPABILITY_IDS = [
  'data.tables',
  'high-risk.database-query',
  'high-risk.database-reset',
  'high-risk.process-spawn',
  'high-risk.local-backend',
] as const;

/** A declared capability id. */
export type CapabilityId = (typeof CAPABILITY_IDS)[number];

/**
 * The capability ids that require a per-application consent grant, derived by
 * FILTERING the union on the `high-risk.` prefix.
 *
 * The filter is load-bearing: a new `high-risk.*` id joined to `CapabilityId`
 * becomes a member of this union automatically, which makes
 * `CAPABILITY_CONSENT_COPY` (typed `Record<HighRiskCapabilityId, …>` in
 * `capabilityRefusals.ts`) a COMPILE ERROR until it has copy. A new dangerous
 * capability therefore cannot ship with no consequence sentence to show the
 * user.
 */
export type HighRiskCapabilityId = Extract<CapabilityId, `high-risk.${string}`>;

/** Runtime guard: is this value one of the five capability ids? */
export function isCapabilityId(value: unknown): value is CapabilityId {
  return (
    typeof value === 'string' && (CAPABILITY_IDS as readonly string[]).includes(value)
  );
}

/**
 * What an installed application may reach, as the host currently understands it.
 *
 * Mirrors `store.rs` — `InstalledAppCapabilityStatus`. Every array is ALWAYS
 * present (empty is a fact, not an absence) and sorted by the backend.
 */
export interface InstalledAppCapabilityStatus {
  /** The installed application this status is about (the derived id). */
  appId: string;
  /** Every declared capability id, sorted. */
  declared: CapabilityId[];
  /** The declared ids that need a per-application consent grant, sorted. */
  highRisk: CapabilityId[];
  /** The granted subset of `highRisk` for THIS application, sorted. */
  consented: CapabilityId[];
}

/**
 * Compile-time pin of the projection's member name (Spec #3146).
 *
 * The wire name is `capabilities`; the phrase `installedAppCapabilities` from an
 * early planning discussion is STALE and must not exist as a type member. If
 * `capabilities` ever disappears, OR a member with the stale spelling ever
 * appears, this declaration stops compiling — and `pnpm --filter @fredo/ui build`
 * runs `tsc`, so the two spellings can never both live.
 */
type CapabilityProjectionKey = Extract<keyof InstalledAppEntry, 'capabilities'>;
type StaleCapabilityProjectionKey = Extract<
  keyof InstalledAppEntry,
  'installedAppCapabilities'
>;
export const CAPABILITY_PROJECTION_KEY_PIN: [
  CapabilityProjectionKey,
  StaleCapabilityProjectionKey,
] extends ['capabilities', never]
  ? 'capabilities'
  : never = 'capabilities';

/**
 * Compile-time pin of the mode projection's member name and type (Spec #3241).
 *
 * The wire member is `mode`, and its type is `InstalledAppMode` — NOT an optional
 * and NOT `string`. If the member is ever dropped, made optional, or widened,
 * this declaration stops compiling, which `pnpm --filter @fredo/ui build` (a
 * `tsc` run) turns into a build failure. That is the TS half of the
 * "always-present projection member" migration gate: a `mode`-less
 * `InstalledAppEntry` literal anywhere in `apps/ui/src` is a compile error too.
 */
type ModeProjectionKey = Extract<keyof InstalledAppEntry, 'mode'>;
type ModeProjectionType = InstalledAppEntry['mode'];
export const MODE_PROJECTION_KEY_PIN: [ModeProjectionKey, ModeProjectionType] extends [
  'mode',
  InstalledAppMode,
]
  ? [InstalledAppMode] extends [ModeProjectionType]
    ? 'mode'
    : never
  : never = 'mode';

/**
 * The six-code AUTHORITY refusal vocabulary (Spec #3146) — a vocabulary
 * separate from the installer's frozen 22. The installed application receives
 * one of these when it calls `window.__FREDO_INSTALLED__.invoke(action, args)`.
 *
 * The backend type is the spine's `CapabilityRefusalCode` (`authority.rs`); these
 * strings are its `snake_case` wire form. The set is closed: a code outside it is
 * never invented here, and the 22 installer codes never absorb one of these.
 */
export const CAPABILITY_REFUSAL_CODES = [
  'action_not_declared',
  'action_not_grantable',
  'consent_required',
  'scope_denied',
  'caller_unknown',
  'app_not_installed',
] as const;

/** A refusal code from the six-code authority vocabulary. */
export type CapabilityRefusalCode = (typeof CAPABILITY_REFUSAL_CODES)[number];

/**
 * Runtime guard: is this value one of the six authority refusal codes?
 *
 * An older app bundle can receive a code a newer host added (or the reverse), so
 * a caller must be able to test the value instead of assuming it.
 */
export function isCapabilityRefusalCode(value: unknown): value is CapabilityRefusalCode {
  return (
    typeof value === 'string' &&
    (CAPABILITY_REFUSAL_CODES as readonly string[]).includes(value)
  );
}

/**
 * The rejection an installed application's `invoke` produces.
 *
 * `appId` is the CALLER'S OWN derived id (never one the caller supplied), and
 * `capability` is an ABSENT KEY when the refusal does not concern one capability
 * (G-413) — never `null`.
 */
export interface CapabilityRefusal {
  code: CapabilityRefusalCode;
  /** The caller's own derived id — echoing it discloses nothing. */
  appId: string;
  /** The action the caller asked for. */
  action: string;
  /** Host-authored specifics. Rendered, never parsed. */
  detail: string;
  /** Present iff the refusal names the capability the action belongs to. */
  capability?: CapabilityId;
}

/** One theme custom property: the CSS name (`--body-bg`) and its resolved value. */
export interface FredoThemeToken {
  name: string;
  value: string;
}

/** The theme transport payload. No optional fields, so no absent-key case. */
export interface FredoThemeTokens {
  tokens: readonly FredoThemeToken[];
  /** Derived host-side from the resolved `--body-bg` luminance. */
  colorScheme: 'light' | 'dark';
}

// ── Spec #3463 — the third-party disclosure contract ─────────────────────────

/**
 * The outcome of an `installed_app_open` call (Spec #3463).
 *
 * Mirrors `commands_window.rs` / `mod.rs` — `InstalledAppOpenOutcome`, serde
 * `snake_case`: `"opened"` means the window was built or focused;
 * `"acknowledgement_required"` means no acknowledgement is recorded for the
 * application and NO window was built — the caller must show the third-party
 * insecurity warning and retry with `acknowledge: true` only after the user
 * explicitly acknowledges.
 */
export type InstalledAppOpenOutcome = 'opened' | 'acknowledgement_required';

/**
 * The literal acknowledgement token the two install commands require (Spec #3463).
 *
 * Mirrors the Rust `THIRD_PARTY_DISCLOSURE_ACKNOWLEDGEMENT` const in
 * `applications/installed_apps/acknowledgement.rs`. A committed cross-source pin
 * (`__tests__/acknowledgementToken.test.ts`) reads BOTH sources and asserts they
 * are equal — the literal is ONE wire contract, never two drifting strings.
 */
export const INSTALL_ACKNOWLEDGEMENT_TOKEN = 'third-party-insecure-v1';

// ── Spec #3503 — the addon-folder contract (AC1 / AC2 / R-3.3 / R-3.5) ────────

/**
 * The addon folder's condition (Spec #3503, R-1.4) — an ORDERED closed set.
 *
 * Mirrors the Rust `AddonFolderState` (`addon_folder.rs`, serde `snake_case`).
 * It is a STATE, never one of the frozen 22 refusal codes: `missing` /
 * `unreadable` / `empty` are reported plainly, and only a per-FOLDER failure
 * (an invalid subfolder) carries a code. The array is the ONE runtime source;
 * never add a member without adding it to the Rust enum too.
 */
export const ADDON_FOLDER_STATES = ['unset', 'ok', 'missing', 'unreadable', 'empty'] as const;

/** The addon folder's condition. */
export type AddonFolderState = (typeof ADDON_FOLDER_STATES)[number];

/** Runtime guard: is this value one of the five addon-folder states? */
export function isAddonFolderState(value: unknown): value is AddonFolderState {
  return (
    typeof value === 'string' && (ADDON_FOLDER_STATES as readonly string[]).includes(value)
  );
}

/**
 * One VALID app folder discovered in the addon folder (Spec #3503, R-2.1).
 *
 * `id` is the MANIFEST id (the app's identity — never the folder name), and
 * `folder` is the direct subfolder it was read from.
 */
export interface AddonFolderApp {
  id: string;
  displayName: string;
  folder: string;
}

/**
 * One direct subfolder of the addon folder that is NOT a valid Fredo app package
 * (Spec #3503, R-2.2): the folder name, one of the FROZEN 22 codes, and the
 * backend's `detail`. The code renders a FOLDER-context sentence via
 * `folderRefusalCopy` — a folder is not a package and there is no archive, so the
 * shipped package/archive sentence would be false of this datum.
 */
export interface InvalidAddonFolder {
  folder: string;
  code: InstalledAppRefusalCode;
  detail: string;
}

/**
 * Two app folders inside the addon folder declaring the SAME id (Spec #3503,
 * R-3.3). Exactly ONE entry is listed for the id, and this row names the id, BOTH
 * folder names and which one was picked (code-unit first) — the user cannot audit
 * a silent choice.
 */
export interface AddonIdConflict {
  id: string;
  folders: string[];
  /** The folder name that comes first by code unit — the one Fredo lists. */
  picked: string;
}

/**
 * A VALID addon app whose id an installed PACKAGE already provides (Spec #3503,
 * R-3.5). The registry wins, so the listing carries one entry for the id; this
 * row is what makes the drop AUDITABLE rather than silent.
 */
export interface ShadowedAddonApp {
  id: string;
  folder: string;
  /** The frozen `already_installed` code — semantically exact; no 23rd code. */
  code: InstalledAppRefusalCode;
}

/**
 * The addon folder's status (Spec #3503, AC1/AC2) — the ONE wire shape every
 * addon-folder command returns.
 *
 * Mirrors the Rust `AddonFolderStatus` (`commands_addon_folder.rs`, `camelCase`).
 * `path` is an **ABSENT KEY** when no folder is configured (`state: "unset"`) —
 * never `null` (G-413), so a renderer tests `'path' in status`, never for null.
 * `appCount` counts VALID app folders only (a shadowed folder is valid, so it is
 * counted); a folder CONDITION is a state, never a refusal code.
 */
export interface AddonFolderStatus {
  /** The configured folder — ABSENT when none is configured. */
  path?: string;
  state: AddonFolderState;
  /** VALID app folders discovered (0 when unset/missing/unreadable). */
  appCount: number;
  /** One row per valid app folder, sorted by the backend. */
  apps: AddonFolderApp[];
  /** Every invalid direct subfolder, folder-name ascending. */
  invalidFolders: InvalidAddonFolder[];
  /** The duplicate-id conflicts inside the folder, id ascending. */
  conflicts: AddonIdConflict[];
  /** Every valid app whose id an installed package already provides, id ascending. */
  shadowed: ShadowedAddonApp[];
}

/**
 * Compile-time pin of the absent-`path` contract (Spec #3503, G-413).
 *
 * `path` must stay OPTIONAL: the wire omits the key entirely when no folder is
 * configured, and a renderer discriminates on the KEY. Making it required (or
 * `| null`) stops this compiling, which `pnpm --filter @fredo/ui build` (a `tsc`
 * run) turns into a build failure — so "unset" can never be modelled as an
 * explicit null.
 */
type AddonFolderPathIsOptional = undefined extends AddonFolderStatus['path'] ? 'optional' : never;
type AddonFolderPathIsNotNullable = null extends AddonFolderStatus['path'] ? never : 'not-null';
export const ADDON_FOLDER_PATH_KEY_PIN: [
  AddonFolderPathIsOptional,
  AddonFolderPathIsNotNullable,
] extends ['optional', 'not-null']
  ? 'optional'
  : never = 'optional';

// ── Spec #3531 — the companion security-check contract (ST-4) ────────────────

/**
 * The three security-check results (Spec #3531, consuming #3491's published
 * contract). Mirrors `security_check.rs` — `InstalledAppSecurityResult`, serde
 * `snake_case`.
 *
 * The array is the ONE runtime source; the union is derived from it, so the
 * dialog narrows a wire value without a second hand-kept list. These strings are
 * the wire form of the Rust enum and are part of the shipped contract — never
 * rename one.
 */
export const INSTALLED_APP_SECURITY_RESULTS = [
  'pass',
  'not_pass',
  'could_not_complete',
] as const;

/** A security-check result. */
export type InstalledAppSecurityResult = (typeof INSTALLED_APP_SECURITY_RESULTS)[number];

/** Runtime guard: is this value one of the three security-check results? */
export function isInstalledAppSecurityResult(
  value: unknown,
): value is InstalledAppSecurityResult {
  return (
    typeof value === 'string' &&
    (INSTALLED_APP_SECURITY_RESULTS as readonly string[]).includes(value)
  );
}

/**
 * The four closed reasons a security check could not complete (Spec #3531).
 * Mirrors `security_check.rs` — `InstalledAppSecurityUnavailableReason`, serde
 * `snake_case`. The array is the ONE runtime source; never add a member without
 * adding it to the Rust enum too.
 */
export const INSTALLED_APP_SECURITY_UNAVAILABLE_REASONS = [
  'companion_unavailable',
  'companion_not_ready',
  'timed_out',
  'unusable_output',
] as const;

/** Why a security check could not complete. */
export type InstalledAppSecurityUnavailableReason =
  (typeof INSTALLED_APP_SECURITY_UNAVAILABLE_REASONS)[number];

/** Runtime guard: is this value one of the four unavailable reasons? */
export function isInstalledAppSecurityUnavailableReason(
  value: unknown,
): value is InstalledAppSecurityUnavailableReason {
  return (
    typeof value === 'string' &&
    (INSTALLED_APP_SECURITY_UNAVAILABLE_REASONS as readonly string[]).includes(value)
  );
}

/**
 * One finding of the security check (Spec #3531). Mirrors
 * `security_check.rs` — `InstalledAppSecurityFinding` (`camelCase`): what was
 * seen and why it matters, both rendered verbatim.
 */
export interface InstalledAppSecurityFinding {
  finding: string;
  whyItMatters: string;
}

/**
 * The security-check report (Spec #3531). Mirrors `security_check.rs` —
 * `InstalledAppSecurityReport` (`camelCase`).
 *
 * `findings` is ALWAYS an array (0..3). `reason` is an **ABSENT KEY** unless
 * `result === 'could_not_complete'` — never `null` (G-413), so it stays optional
 * and non-nullable here and is read only in the could-not-complete branch.
 */
export interface InstalledAppSecurityReport {
  archivePath: string;
  appId: string;
  displayName: string;
  version: string;
  result: InstalledAppSecurityResult;
  findings: InstalledAppSecurityFinding[];
  reason?: InstalledAppSecurityUnavailableReason;
}

/**
 * What `installed_app_security_check` resolves (Spec #3531). Mirrors
 * `security_check.rs` — `InstalledAppSecurityCheckOutcome`, internally tagged on
 * `kind` (`camelCase`): a dismissed picker is `cancelled`; a completed check is
 * a `report`.
 */
export type InstalledAppSecurityCheckOutcome =
  | { kind: 'cancelled' }
  | { kind: 'report'; report: InstalledAppSecurityReport };

/**
 * Compile-time pin of the absent-`reason` contract (Spec #3531, G-413).
 *
 * `reason` must stay OPTIONAL and NOT nullable: the wire omits the key unless
 * `result === 'could_not_complete'`, and the dialog discriminates on the KEY.
 * Making it required (or `| null`) stops this compiling, which
 * `pnpm --filter @fredo/ui build` (a `tsc` run) turns into a build failure — so
 * a non-could-not-complete report can never be modelled with an explicit null.
 */
type SecurityReportReasonIsOptional = undefined extends InstalledAppSecurityReport['reason']
  ? 'optional'
  : never;
type SecurityReportReasonIsNotNullable = null extends InstalledAppSecurityReport['reason']
  ? never
  : 'not-null';
export const SECURITY_REPORT_REASON_KEY_PIN: [
  SecurityReportReasonIsOptional,
  SecurityReportReasonIsNotNullable,
] extends ['optional', 'not-null']
  ? 'reason'
  : never = 'reason';
