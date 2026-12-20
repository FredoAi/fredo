//! `fredo-app.json` decoding and every manifest field rule (Spec #3147, ST-2).
//!
//! # The one hard rule
//!
//! The manifest is read with `serde_json` **only**. No other parser, no
//! evaluation, no macro, no `eval` of any kind touches the archive's bytes — so
//! AC-3's "nothing is executed" holds by construction rather than by discipline.
//!
//! # Error precedence (binding, and tested)
//!
//! A package with several defects must produce ONE stable code, so the checks
//! run in this order and the first failure wins:
//!
//! 1. the bytes are not JSON at all ⇒ [`ManifestMalformed`]
//! 2. not a JSON object ⇒ [`ManifestMalformed`]
//! 3. an unknown **top-level** key ⇒ [`ManifestUnknownField`]
//! 4. `manifestVersion` present but not a number ⇒ [`ManifestInvalidField`]
//! 5. `manifestVersion` missing ⇒ [`ManifestInvalidField`]
//! 6. `manifestVersion` outside [`SUPPORTED_MANIFEST_VERSIONS`] ⇒
//!    [`UnsupportedManifestVersion`]
//! 7. `id` / `displayName` / `version` / `entry` failures ⇒ their own codes
//! 8. `capabilities` defects ⇒ [`ManifestUnknownField`] (an unknown key inside
//!    the object or inside an action declaration row) or
//!    [`ManifestInvalidField`] (a wrong major, an unknown high-risk id, a needless
//!    `source`, an unusable table, an unroutable `hostAction`), always naming the
//!    exact path (`capabilities.version`, `capabilities.highRisk[1]`,
//!    `capabilities.orderActions[0].hostAction`, …)
//! 9. `engines.fredo` `*`/empty/unparseable ⇒ [`EnginesRangeInvalid`]
//! 10. a well-formed range excluding the host ⇒ [`HostIncompatible`]
//!
//! [`ManifestMalformed`]: super::InstalledAppRefusalCode::ManifestMalformed
//! [`ManifestUnknownField`]: super::InstalledAppRefusalCode::ManifestUnknownField
//! [`ManifestInvalidField`]: super::InstalledAppRefusalCode::ManifestInvalidField
//! [`UnsupportedManifestVersion`]: super::InstalledAppRefusalCode::UnsupportedManifestVersion
//! [`EnginesRangeInvalid`]: super::InstalledAppRefusalCode::EnginesRangeInvalid
//! [`HostIncompatible`]: super::InstalledAppRefusalCode::HostIncompatible
//!
//! # Why unknown keys are refused
//!
//! `manifestVersion: 1` is a closed schema. Accepting an unknown key would let a
//! package declare something this build silently ignores, which reads to the
//! author as accepted consent. `capabilities` is the ONE additive answer to that
//! (Spec #3146): it is a **declaration of reach**, it is versioned on its own,
//! and its absence means NO access — never "everything except a deny list".

use std::collections::BTreeSet;

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

use crate::infrastructure::application_data::declaration::{
    ApplicationDataDeclaration, ApplicationDataTableDeclaration,
};

use super::authority::CapabilityId;
use super::{
    InstalledAppError, InstalledAppRefusalCode, InstalledAppResult, CAPABILITY_MANIFEST_VERSION,
    HOST_FREDO_VERSION,
};

#[path = "order_actions.rs"]
pub mod order_actions;

/// Every `manifestVersion` this build reads, in ascending order.
///
/// Spec #3291 (D-9): the accepted set replaces the exact-equality check,
/// because `store::read_manifest_file` **re-runs the whole parser on every
/// call** — an exact-equality bump would make every already-installed package
/// unreadable on its next call, and `authority::read_authority_grants` fails
/// closed to ZERO REACH on an unreadable manifest: a silent, total capability
/// regression.
///
/// * `manifestVersion: 2` adds exactly one CAPABILITY key
///   ([`order_actions::MANIFEST_ORDER_ACTIONS_KEY`]).
/// * `manifestVersion: 3` adds exactly one ROW key inside that block —
///   [`order_actions::MANIFEST_ORDER_ACTION_HOST_ACTION_KEY`], the declared
///   action's routing target (Spec #3433). It adds NO capability key, and
///   `capabilities.version` stays [`CAPABILITY_MANIFEST_VERSION`], because the
///   capability contract is additive within a major.
/// * `manifestVersion: 4` adds exactly one CAPABILITY key —
///   [`MANIFEST_LOCAL_BACKEND_KEY`] (`capabilities.localBackend`, Spec #3504) —
///   declaring the application's local backend. `capabilities.version` stays
///   [`CAPABILITY_MANIFEST_VERSION`] (additive within a major).
pub const SUPPORTED_MANIFEST_VERSIONS: [u32; 4] = [1, 2, 3, 4];

/// The `capabilities.localBackend` key (`manifestVersion: 4` and later).
///
/// The local backend's ONE declaration route (Spec #3504, R-2.2): the capability
/// id `high-risk.local-backend` is declared by the PRESENCE of this object and
/// never by `capabilities.highRisk` (which refuses it).
pub const MANIFEST_LOCAL_BACKEND_KEY: &str = "localBackend";

/// The `capabilities` object keys a given `manifestVersion` defines.
///
/// v1 defines the shipped three; v2 and later add `orderActions` (v3 extends the
/// declaration ROW, not this object — see
/// [`order_actions::order_action_keys_for`]); v4 and later add `localBackend`
/// (Spec #3504). The set is closed for each version, so a v1 package carrying
/// `capabilities.orderActions`, or a v1–v3 package carrying
/// `capabilities.localBackend`, is refused with
/// [`InstalledAppRefusalCode::ManifestUnknownField`] at the exact path
/// (`capabilities.orderActions` / `capabilities.localBackend`) — no new refusal
/// code is added.
pub fn capability_keys_for(manifest_version: u32) -> Vec<&'static str> {
    let mut keys = MANIFEST_CAPABILITIES_KEYS.to_vec();
    if manifest_version >= 2 {
        keys.push(order_actions::MANIFEST_ORDER_ACTIONS_KEY);
    }
    if manifest_version >= 4 {
        keys.push(MANIFEST_LOCAL_BACKEND_KEY);
    }
    keys
}

/// The built-in applications a package may never claim (R-3.2 / `id_reserved`).
///
/// These are exactly the seven ids `retainedApplicationSet.test.ts` pins as the
/// built-in set; a package that could install under one of them would shadow a
/// shipped application.
pub const RESERVED_APP_IDS: [&str; 7] = [
    "wireframe",
    "terminal",
    "mission-monitor",
    "database-client",
    "theming",
    "settings",
    "dev-mode",
];

/// `id` maximum length, in characters.
pub const MAX_APP_ID_CHARS: usize = 96;
/// `displayName` maximum length, in characters.
pub const MAX_DISPLAY_NAME_CHARS: usize = 64;
/// `description` maximum length, in characters.
pub const MAX_DESCRIPTION_CHARS: usize = 280;

/// Declared data bound: the most tables one package may declare.
///
/// **Inclusive** — exactly this many tables install; one more is refused
/// (`capabilities.data.tables`, R-1.1). This copies the shipped archive-budget
/// semantics (`archive.rs` refuses only past its cap).
pub const MAX_DECLARED_TABLES: usize = 16;

/// Declared data bound: the most rows one declared table may declare
/// (`retention.maxRows`), and the default a table that declares no `retention`
/// receives.
///
/// **Inclusive** — exactly this many rows install; one more is refused
/// (`capabilities.data.tables[<i>].retention.maxRows`, R-1.2). Must equal
/// `infrastructure::application_data::lifecycle::DEFAULT_MAX_ROWS`, pinned by a
/// test **deliberately as two independent literals** so a drift in either side
/// reddens (an alias could not fail).
pub const MAX_DECLARED_ROWS_PER_TABLE: u64 = 10_000;

/// Declared data bound: the most rows one PACKAGE may declare, summed over its
/// tables (`capabilities.data.tables`, R-3.1).
///
/// **Inclusive** — exactly this many declared rows install; one more is
/// refused. Must equal `infrastructure::rtdb::store::RTDB_DEFAULT_MAX_ROWS` —
/// the canonical store's own global row cap, i.e. an installed package may not
/// declare a larger footprint than the store's own declared budget. Pinned by a
/// test as an independent literal.
pub const MAX_DECLARED_ROWS_PER_PACKAGE: u64 = 100_000;

/// The document-extension rule for `entry.document`.
pub const ENTRY_DOCUMENT_EXTENSION: &str = ".html";
/// The module-extension rule for `entry.module`.
pub const ENTRY_MODULE_EXTENSION: &str = ".js";

/// The extension a `capabilities.localBackend.entry` path MUST end with on
/// Windows (Spec #3504, R-2.2).
pub const BACKEND_ENTRY_EXTENSION_WINDOWS: &str = ".exe";

/// The extensions a `capabilities.localBackend.entry` path MUST NOT end with on
/// every other platform (Spec #3504, R-2.2): no interpreter, no shell script.
pub const BACKEND_ENTRY_DENIED_EXTENSIONS: [&str; 15] = [
    ".bat", ".cmd", ".ps1", ".psm1", ".sh", ".bash", ".js", ".mjs", ".cjs", ".py", ".rb", ".pl",
    ".php", ".vbs", ".wsf",
];

/// Every top-level key `manifestVersion: 1` defines. Any other key is
/// [`InstalledAppRefusalCode::ManifestUnknownField`].
///
/// `capabilities` is the 8th key (Spec #3146): optional, additive, and the only
/// declaration of an installed application's backend reach.
pub const MANIFEST_TOP_LEVEL_KEYS: [&str; 8] = [
    "manifestVersion",
    "id",
    "displayName",
    "version",
    "engines",
    "entry",
    "description",
    "capabilities",
];

/// `entry` object keys.
pub const MANIFEST_ENTRY_KEYS: [&str; 2] = ["document", "module"];
/// `engines` object keys.
pub const MANIFEST_ENGINES_KEYS: [&str; 1] = ["fredo"];

/// `capabilities` object keys. Closed: an unknown key is refused with the exact
/// path (`capabilities.<key>`), because a declaration this build does not read
/// must never look accepted.
pub const MANIFEST_CAPABILITIES_KEYS: [&str; 3] = ["version", "data", "highRisk"];
/// `capabilities.data` object keys.
pub const MANIFEST_CAPABILITY_DATA_KEYS: [&str; 1] = ["tables"];
/// One `capabilities.data.tables[i]` object's keys.
///
/// `source` is deliberately ABSENT: a declared `source` reads a CANONICAL table
/// (the user's own chats/tool calls/agent sessions), so an installed package may
/// never declare one. The refusal is a named rule below, not a generic
/// unknown-key hit, so the author sees WHY.
pub const MANIFEST_CAPABILITY_TABLE_KEYS: [&str; 4] = ["name", "primaryKey", "columns", "retention"];
/// `capabilities.localBackend` object keys (Spec #3504, R-2.2). Closed: an
/// unknown key inside the object is `ManifestUnknownField` at
/// `capabilities.localBackend.<key>`.
pub const MANIFEST_CAPABILITY_LOCAL_BACKEND_KEYS: [&str; 1] = ["entry"];

/// The `capabilities.localBackend` declaration (Spec #3504, R-2.2).
///
/// Presence declares the `high-risk.local-backend` capability. `entry` is a
/// relative POSIX package path resolved inside the package's own serve root —
/// never an arbitrary executable, absolute path or shell command
/// ([`validate_backend_entry_path`]).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct LocalBackendDeclaration {
    pub entry: String,
}

/// The `capabilities` object: what an installed application asks to reach.
///
/// Absent ⇒ zero declared capabilities (fail-safe). Every field is validated at
/// install; the normalized form is what `<id>/manifest.json` records and what
/// the runtime re-reads on every call.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct InstalledAppCapabilities {
    /// The capability-contract major (`CAPABILITY_MANIFEST_VERSION`).
    pub version: u32,
    /// Presence declares the `data.tables` capability.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub data: Option<CapabilityDataDeclaration>,
    /// The declared `high-risk.*` ids, sorted by wire spelling.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub high_risk: Vec<CapabilityId>,
    /// The declared order surface (`manifestVersion: 2` only; Spec #3291).
    ///
    /// `None` — the key is absent — declares nothing. `Some(vec![])` is the
    /// declared-empty form; BOTH mean "declares no action" and both read as zero
    /// declared actions ([`order_actions::read_installed_order_actions`]).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub order_actions: Option<Vec<order_actions::InstalledOrderAction>>,
    /// The declared local backend (`manifestVersion: 4` and later; Spec #3504).
    ///
    /// `None` — the key is absent — declares nothing: the application gets no
    /// backend, no consent row and no spawn. Presence declares the
    /// `high-risk.local-backend` capability (its ONE declaration route).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub local_backend: Option<LocalBackendDeclaration>,
}

/// The `capabilities.data` object: the declared tables.
#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct CapabilityDataDeclaration {
    pub tables: Vec<ApplicationDataTableDeclaration>,
}

impl InstalledAppCapabilities {
    /// The declared ids as typed vocabulary values, ordered by wire spelling.
    ///
    /// This is what the runtime gate reads (`authority::read_authority_grants`),
    /// so the authority path never re-derives a capability from a string.
    pub fn declared_ids(&self) -> Vec<CapabilityId> {
        let mut declared: Vec<CapabilityId> = Vec::new();
        if self.data.is_some() {
            declared.push(CapabilityId::DataTables);
        }
        declared.extend(self.high_risk.iter().copied());
        if self.local_backend.is_some() {
            declared.push(CapabilityId::HighRiskLocalBackend);
        }
        declared.sort_by_key(|id| id.as_str());
        declared.dedup();
        declared
    }

    /// Every declared capability id in its WIRE spelling, sorted — the
    /// projection's `declared` array.
    pub fn declared(&self) -> Vec<String> {
        self.declared_ids()
            .into_iter()
            .map(|id| id.as_str().to_string())
            .collect()
    }

    /// The declared HIGH-RISK ids in wire spelling, sorted — the projection's
    /// `highRisk` array, and exactly the set that needs a consent grant.
    ///
    /// `high-risk.local-backend` is included when `capabilities.localBackend` is
    /// declared (Spec #3504, R-2.2): the capability is consent-gated like the
    /// other high-risk ids even though its ONE declaration route is the
    /// `localBackend` object, never `capabilities.highRisk`.
    pub fn high_risk(&self) -> Vec<String> {
        let mut high_risk: Vec<&str> = self.high_risk.iter().map(|id| id.as_str()).collect();
        if self.local_backend.is_some() {
            high_risk.push(CapabilityId::HighRiskLocalBackend.as_str());
        }
        high_risk.sort_unstable();
        high_risk.dedup();
        high_risk.into_iter().map(str::to_string).collect()
    }

    /// The declared data tables (empty when `capabilities.data` is absent).
    pub fn data_tables(&self) -> &[ApplicationDataTableDeclaration] {
        match &self.data {
            Some(data) => &data.tables,
            None => &[],
        }
    }

    /// The tables in the ONE declaration model the application-data registry
    /// materialises, or `None` when the package declares no table at all.
    ///
    /// This is the shape the window-open path hands to
    /// `DeclarationRegistry::declare` (Spec #3146, W-1): the package's declared
    /// tables, in manifest order, under `app_id`'s namespace and at the SAME
    /// `declaration_revision` the install validator records
    /// ([`data_declaration_revision`]) — so the open path and the install
    /// validator can never disagree about the revision.
    ///
    /// `None` — not an empty declaration — for a package with no declared table:
    /// the open path then does no database work at all.
    pub fn data_declaration(
        &self,
        app_id: &str,
        app_version: &str,
    ) -> Option<ApplicationDataDeclaration> {
        let data = self.data.as_ref()?;
        if data.tables.is_empty() {
            return None;
        }
        Some(ApplicationDataDeclaration {
            feature_id: app_id.to_string(),
            declaration_revision: data_declaration_revision(app_version),
            tables: data.tables.clone(),
        })
    }
}

/// The declaration revision every declared table of a package carries.
///
/// ONE helper: the install validator ([`read_capability_data`]) and the
/// window-open composer ([`InstalledAppCapabilities::data_declaration`]) both
/// read it here, because a revision that disagreed would make the same package
/// look changed on every open (G-494).
pub fn data_declaration_revision(app_version: &str) -> String {
    format!("manifest:{app_version}")
}

/// A validated `fredo-app.json`.
///
/// Produced only by [`parse_manifest`], so holding one means every rule below
/// has already passed. Field names are the manifest's own (`camelCase` on the
/// wire) because this type is ALSO written verbatim as
/// `<id>/manifest.json` — the canonical normalized copy.
///
/// `PartialEq` only (no `Eq`): the declared tables carry a JSON `source` model
/// whose `Value` members are not `Eq`; the table model itself refuses `source`
/// for installed packages, but the shared declaration type keeps its full shape.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AppManifest {
    pub manifest_version: u32,
    pub id: String,
    pub display_name: String,
    pub version: String,
    pub engines: EnginesDeclaration,
    pub entry: EntryDeclaration,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
    /// The declared backend reach. An ABSENT key on the wire when the package
    /// declared none — never `null`, never `{}` (R-8.4).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub capabilities: Option<InstalledAppCapabilities>,
}

/// The `engines` object (`{ fredo: string }`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct EnginesDeclaration {
    /// A semver RANGE, kept verbatim — never resolved to a boolean here.
    pub fredo: String,
}

/// The `entry` object (`{ document, module }`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct EntryDeclaration {
    pub document: String,
    pub module: String,
}

/// The id pattern: `^[a-z0-9][a-z0-9-]*$`.
///
/// Lowercase ASCII letters and digits, starting with a letter or digit, then
/// letters, digits and hyphens only — **no dots**.
///
/// # Why the charset is exactly the label charset
///
/// The id is not only an address: it becomes part of the window label
/// (`installed-<id>`, [`super::window::installed_app_window_label`]). Tauri's
/// own window-label rule is the alphanumerics plus `-`, `/`, `:` and `_` — a
/// dot is refused there (`tauri-runtime`, `window::is_label_valid`). The two
/// charsets are therefore kept EQUAL by construction: a dot is refused here,
/// as an `id_invalid`, instead of being silently deleted while building the
/// label (a dot-deleting sanitise is not injective — it would map distinct ids
/// onto one label, one window, one identity). This is the invariant whose
/// absence let a dotted id install and then never open.
///
/// Implemented by hand rather than with a regex crate: the rule is small, the
/// repo has no `regex` dependency it uses for validation of this kind, and a
/// hand-written scan gives an exact error message per clause.
pub fn is_valid_app_id(id: &str) -> bool {
    if id.is_empty() || id.chars().count() > MAX_APP_ID_CHARS {
        return false;
    }
    let mut chars = id.chars();
    let first = chars.next().unwrap_or_default();
    if !(first.is_ascii_lowercase() || first.is_ascii_digit()) {
        return false;
    }
    chars.all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
}

/// Is `id` one of the built-in application ids?
pub fn is_reserved_app_id(id: &str) -> bool {
    RESERVED_APP_IDS.contains(&id)
}

/// Validate an `entry` path: relative POSIX, no `..`, no absolute/drive/UNC
/// form, and ending with `extension`.
///
/// The archive-safety rule proper lives in [`super::archive`] (it must run over
/// every entry, not just the two the manifest names); this is the narrower
/// *manifest-level* rule that makes a bad `entry` value a
/// [`InstalledAppRefusalCode::EntryInvalid`] rather than a later `unsafe_path`.
pub fn validate_entry_path(path: &str, extension: &str) -> std::result::Result<(), &'static str> {
    if path.is_empty() {
        return Err("must not be empty");
    }
    if path.contains('\\') {
        return Err("must use POSIX separators ('/'), not backslashes");
    }
    if path.starts_with('/') {
        return Err("must be relative, not absolute");
    }
    if path.contains(':') {
        return Err("must not carry a drive or scheme prefix");
    }
    if path.split('/').any(|segment| segment == "..") {
        return Err("must not contain a '..' component");
    }
    if path.split('/').any(str::is_empty) {
        return Err("must not contain an empty path segment");
    }
    if !path.ends_with(extension) {
        return Err(match extension {
            ENTRY_DOCUMENT_EXTENSION => "must end with '.html'",
            ENTRY_MODULE_EXTENSION => "must end with '.js'",
            _ => "must carry the required extension",
        });
    }
    Ok(())
}

/// The shell metacharacters a `capabilities.localBackend.entry` path may never
/// carry (Spec #3504, R-2.2): the entry is a package-relative path, never a
/// command string, so no character that a shell would interpret is legal.
const BACKEND_ENTRY_SHELL_METACHARACTERS: &str = "&|;$><`\"'^%!(){}[]";

/// Validate a `capabilities.localBackend.entry` path (Spec #3504, R-2.2).
///
/// The rule, in the order the checks run (each refusal names its rule):
///
/// 1. relative POSIX only — non-empty, no NUL, no backslash, no leading `/`,
///    no `:` (drive/scheme prefix), no `..` segment, no empty segment;
/// 2. the host-reserved `__fredo` segment is refused (the host owns it inside a
///    served document);
/// 3. no shell metacharacter (`& | ; $ > < \` " ' ^ % ! ( ) { } [ ]`);
/// 4. extension: on Windows the path MUST end with
///    [`BACKEND_ENTRY_EXTENSION_WINDOWS`] (`.exe`); on every other platform it
///    MUST NOT end with any of [`BACKEND_ENTRY_DENIED_EXTENSIONS`] (no
///    interpreter, no shell script).
///
/// A violation is a [`InstalledAppRefusalCode::ManifestInvalidField`] refusal at
/// `capabilities.localBackend.entry` — the caller (`read_local_backend`) adds the
/// code and field; this function returns the rule name.
pub fn validate_backend_entry_path(entry: &str) -> std::result::Result<(), &'static str> {
    if entry.is_empty() {
        return Err("must not be empty");
    }
    if entry.contains('\0') {
        return Err("must not contain a NUL character");
    }
    if entry.contains('\\') {
        return Err("must use POSIX separators ('/'), not backslashes");
    }
    if entry.starts_with('/') {
        return Err("must be relative, not absolute");
    }
    if entry.contains(':') {
        return Err("must not carry a drive or scheme prefix");
    }
    if entry.split('/').any(|segment| segment == "..") {
        return Err("must not contain a '..' component");
    }
    if entry.split('/').any(str::is_empty) {
        return Err("must not contain an empty path segment");
    }
    if entry
        .split('/')
        .any(|segment| segment == super::RESERVED_PATH_SEGMENT)
    {
        return Err("must not claim the host-reserved '__fredo' segment");
    }
    if entry
        .chars()
        .any(|character| BACKEND_ENTRY_SHELL_METACHARACTERS.contains(character))
    {
        return Err("must not contain a shell metacharacter");
    }

    #[cfg(target_os = "windows")]
    {
        if !entry.ends_with(BACKEND_ENTRY_EXTENSION_WINDOWS) {
            return Err("must end with '.exe' on Windows");
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let lowered = entry.to_ascii_lowercase();
        if BACKEND_ENTRY_DENIED_EXTENSIONS
            .iter()
            .any(|extension| lowered.ends_with(extension))
        {
            return Err("must not carry a script extension");
        }
    }

    Ok(())
}

/// Parse + validate a `fredo-app.json` payload.
///
/// Errors carry the specific [`InstalledAppRefusalCode`] for the FIRST failing
/// rule (see the module docs for the binding order).
pub fn parse_manifest(bytes: &[u8]) -> InstalledAppResult<AppManifest> {
    let value: Value = serde_json::from_slice(bytes).map_err(|error| {
        InstalledAppError::new(
            InstalledAppRefusalCode::ManifestMalformed,
            format!("fredo-app.json is not valid JSON: {error}"),
        )
    })?;

    let Value::Object(object) = value else {
        return Err(InstalledAppError::new(
            InstalledAppRefusalCode::ManifestMalformed,
            "fredo-app.json must contain a JSON object",
        ));
    };

    reject_unknown_keys(
        &object,
        &MANIFEST_TOP_LEVEL_KEYS,
        "fredo-app.json",
        "",
        declared_manifest_version(&object),
    )?;

    let manifest_version = read_manifest_version(&object)?;

    let id = read_string_field(&object, "id")?;
    if !is_valid_app_id(&id) {
        return Err(InstalledAppError::field(
            InstalledAppRefusalCode::IdInvalid,
            "id",
            format!(
                "id \"{id}\" must match ^[a-z0-9][a-z0-9-]*$ and be at most \
                 {MAX_APP_ID_CHARS} characters"
            ),
        ));
    }
    if is_reserved_app_id(&id) {
        return Err(InstalledAppError::field(
            InstalledAppRefusalCode::IdReserved,
            "id",
            format!("\"{id}\" is an in-build Fredo application id and cannot be installed"),
        ));
    }

    let display_name = read_string_field(&object, "displayName")?;
    let display_name_chars = display_name.chars().count();
    if !(1..=MAX_DISPLAY_NAME_CHARS).contains(&display_name_chars) {
        return Err(InstalledAppError::field(
            InstalledAppRefusalCode::ManifestInvalidField,
            "displayName",
            format!("displayName must be 1..{MAX_DISPLAY_NAME_CHARS} characters (found {display_name_chars})"),
        ));
    }

    let version = read_string_field(&object, "version")?;
    if version.starts_with('v') || semver::Version::parse(&version).is_err() {
        return Err(InstalledAppError::field(
            InstalledAppRefusalCode::VersionInvalid,
            "version",
            format!("version \"{version}\" must be SemVer 2.0.0 with no \"v\" prefix"),
        ));
    }

    let engines = read_engines(&object, Some(manifest_version))?;
    let entry = read_entry(&object, Some(manifest_version))?;
    let capabilities = read_capabilities(&object, manifest_version, &id, &version)?;

    let description = match object.get("description") {
        None | Some(Value::Null) => None,
        Some(Value::String(text)) => {
            let chars = text.chars().count();
            if chars > MAX_DESCRIPTION_CHARS {
                return Err(InstalledAppError::field(
                    InstalledAppRefusalCode::ManifestInvalidField,
                    "description",
                    format!("description must be at most {MAX_DESCRIPTION_CHARS} characters (found {chars})"),
                ));
            }
            Some(text.clone())
        }
        Some(_) => {
            return Err(InstalledAppError::field(
                InstalledAppRefusalCode::ManifestInvalidField,
                "description",
                "description must be a string when present",
            ))
        }
    };

    // The range checks run LAST so a package with both a bad field and a bad
    // range reports the field (the more actionable defect).
    check_engines_range(&engines.fredo)?;

    Ok(AppManifest {
        manifest_version,
        id,
        display_name,
        version,
        engines,
        entry,
        description,
        capabilities,
    })
}

/// Reject any key in `object` that is not in `allowed`.
///
/// `field_prefix` is the dotted path of the object being scanned (`""` at the
/// top level, `"capabilities."` for the capability object), so a refusal names
/// the exact manifest path rather than a bare key.
///
/// `declared_version` is the version the PACKAGE declared — never the accepted
/// set. The frozen category sentence this detail accompanies says the package
/// "declares a field this version of Fredo doesn't recognise", so the detail must
/// name the version that did not recognise it; interpolating the accepted set
/// `[1, 2]` would assert the key is legal at v1 (the exact misdescription UIX-1
/// forbids). It is `None` only where the version could not be read at all (the
/// top-level scan runs before `manifestVersion` is validated).
fn reject_unknown_keys(
    object: &Map<String, Value>,
    allowed: &[&str],
    where_: &str,
    field_prefix: &str,
    declared_version: Option<u32>,
) -> InstalledAppResult<()> {
    let allowed: BTreeSet<&str> = allowed.iter().copied().collect();
    let declared = match declared_version {
        Some(version) => version.to_string(),
        None => "unreadable".to_string(),
    };
    for key in object.keys() {
        if !allowed.contains(key.as_str()) {
            return Err(InstalledAppError::field(
                InstalledAppRefusalCode::ManifestUnknownField,
                format!("{field_prefix}{key}"),
                format!(
                    "{where_} carries the unknown field \"{key}\"; manifestVersion \
                     {declared} defines exactly {:?}",
                    allowed
                ),
            ));
        }
    }
    Ok(())
}

/// The `manifestVersion` the payload DECLARED, read best-effort.
///
/// Used only by the top-level unknown-key scan, which runs before
/// [`read_manifest_version`] validates the value — so the scan's detail can still
/// name the version the package declared instead of the accepted set.
fn declared_manifest_version(object: &Map<String, Value>) -> Option<u32> {
    object
        .get("manifestVersion")
        .and_then(Value::as_u64)
        .and_then(|raw| u32::try_from(raw).ok())
}

fn read_string_field(object: &Map<String, Value>, key: &str) -> InstalledAppResult<String> {
    match object.get(key) {
        Some(Value::String(text)) => Ok(text.clone()),
        Some(_) => Err(InstalledAppError::field(
            InstalledAppRefusalCode::ManifestInvalidField,
            key,
            format!("{key} must be a string"),
        )),
        None => Err(InstalledAppError::field(
            InstalledAppRefusalCode::ManifestInvalidField,
            key,
            format!("{key} is required"),
        )),
    }
}

/// `manifestVersion`: present, numeric, and one of [`SUPPORTED_MANIFEST_VERSIONS`].
fn read_manifest_version(object: &Map<String, Value>) -> InstalledAppResult<u32> {
    let value = object.get("manifestVersion").ok_or_else(|| {
        InstalledAppError::field(
            InstalledAppRefusalCode::ManifestInvalidField,
            "manifestVersion",
            "manifestVersion is required",
        )
    })?;

    let number = match value {
        Value::Number(number) => number,
        other => {
            return Err(InstalledAppError::field(
                InstalledAppRefusalCode::ManifestInvalidField,
                "manifestVersion",
                format!("manifestVersion must be a number (found {other})"),
            ))
        }
    };

    let Some(version) = number.as_u64() else {
        return Err(InstalledAppError::field(
            InstalledAppRefusalCode::ManifestInvalidField,
            "manifestVersion",
            format!("manifestVersion must be a non-negative integer (found {number})"),
        ));
    };

    let version = u32::try_from(version).map_err(|_| {
        InstalledAppError::field(
            InstalledAppRefusalCode::ManifestInvalidField,
            "manifestVersion",
            format!("manifestVersion {version} does not fit in 32 bits"),
        )
    })?;

    if !SUPPORTED_MANIFEST_VERSIONS.contains(&version) {
        return Err(InstalledAppError::field(
            InstalledAppRefusalCode::UnsupportedManifestVersion,
            "manifestVersion",
            format!(
                "manifestVersion {version} is not supported; this Fredo reads \
                 manifestVersion {}",
                supported_manifest_versions_clause()
            ),
        ));
    }
    Ok(version)
}

/// The accepted versions as an English clause (`1 or 2`), for refusal details.
fn supported_manifest_versions_clause() -> String {
    let mut versions = SUPPORTED_MANIFEST_VERSIONS.iter();
    let Some(first) = versions.next() else {
        return "none".to_string();
    };
    let mut clause = first.to_string();
    for version in versions {
        clause.push_str(&format!(" or {version}"));
    }
    clause
}

/// `engines`: an object with exactly `fredo: string`.
fn read_engines(
    object: &Map<String, Value>,
    declared_version: Option<u32>,
) -> InstalledAppResult<EnginesDeclaration> {
    let Some(Value::Object(engines)) = object.get("engines") else {
        return Err(match object.get("engines") {
            Some(_) => InstalledAppError::field(
                InstalledAppRefusalCode::ManifestInvalidField,
                "engines",
                "engines must be an object with a single \"fredo\" string",
            ),
            None => InstalledAppError::field(
                InstalledAppRefusalCode::ManifestInvalidField,
                "engines",
                "engines is required",
            ),
        });
    };

    reject_unknown_keys(engines, &MANIFEST_ENGINES_KEYS, "engines", "", declared_version)?;

    let fredo = read_string_field(engines, "fredo").map_err(|error| InstalledAppError {
        code: error.code,
        detail: error.detail.replacen("engines.", "", 1),
        field: Some("engines.fredo".to_string()),
    })?;

    Ok(EnginesDeclaration { fredo })
}

/// `entry`: an object with exactly `document` and `module`, both valid paths.
fn read_entry(
    object: &Map<String, Value>,
    declared_version: Option<u32>,
) -> InstalledAppResult<EntryDeclaration> {
    let Some(Value::Object(entry)) = object.get("entry") else {
        return Err(match object.get("entry") {
            Some(_) => InstalledAppError::field(
                InstalledAppRefusalCode::ManifestInvalidField,
                "entry",
                "entry must be an object with \"document\" and \"module\" strings",
            ),
            None => InstalledAppError::field(
                InstalledAppRefusalCode::ManifestInvalidField,
                "entry",
                "entry is required",
            ),
        });
    };

    reject_unknown_keys(entry, &MANIFEST_ENTRY_KEYS, "entry", "", declared_version)?;

    let document = read_string_field(entry, "document").map_err(|error| InstalledAppError {
        code: error.code,
        detail: error.detail,
        field: Some("entry.document".to_string()),
    })?;
    validate_entry_path(&document, ENTRY_DOCUMENT_EXTENSION).map_err(|reason| {
        InstalledAppError::field(
            InstalledAppRefusalCode::EntryInvalid,
            "entry.document",
            format!("entry.document \"{document}\" {reason}"),
        )
    })?;

    let module = read_string_field(entry, "module").map_err(|error| InstalledAppError {
        code: error.code,
        detail: error.detail,
        field: Some("entry.module".to_string()),
    })?;
    validate_entry_path(&module, ENTRY_MODULE_EXTENSION).map_err(|reason| {
        InstalledAppError::field(
            InstalledAppRefusalCode::EntryInvalid,
            "entry.module",
            format!("entry.module \"{module}\" {reason}"),
        )
    })?;

    Ok(EntryDeclaration { document, module })
}

/// `capabilities`: the declared backend reach (Spec #3146).
///
/// Absent — or an explicit `null`, treated as absent like `description` — is
/// [`None`], which means **zero declared capabilities**. There is no
/// "everything except a deny list" default: a package that declares nothing can
/// reach nothing.
fn read_capabilities(
    object: &Map<String, Value>,
    manifest_version: u32,
    app_id: &str,
    app_version: &str,
) -> InstalledAppResult<Option<InstalledAppCapabilities>> {
    let Some(value) = object.get("capabilities") else {
        return Ok(None);
    };
    if value.is_null() {
        return Ok(None);
    }

    let Value::Object(capabilities) = value else {
        return Err(InstalledAppError::field(
            InstalledAppRefusalCode::ManifestInvalidField,
            "capabilities",
            "capabilities must be an object",
        ));
    };

    // The closed key set is versioned by `manifestVersion` (D-9): a v1 package
    // carrying `capabilities.orderActions` is `ManifestUnknownField` at the exact
    // path, because at v1 the field genuinely is one this version does not define.
    reject_unknown_keys(
        capabilities,
        &capability_keys_for(manifest_version),
        "capabilities",
        "capabilities.",
        Some(manifest_version),
    )?;

    let version = read_capability_version(capabilities)?;
    let data = read_capability_data(capabilities, manifest_version, app_id, app_version)?;
    let high_risk = read_high_risk(capabilities)?;
    // The DECLARED version selects the row key set: a v2 row carrying the v3
    // routing key is an unknown field at `capabilities.orderActions[i].hostAction`.
    let order_actions = order_actions::read_order_actions(capabilities, manifest_version)?;
    // Spec #3504 — the local-backend declaration ladder runs AFTER the order
    // actions reader, so every existing refusal keeps its precedence.
    let local_backend = read_local_backend(capabilities, manifest_version)?;

    Ok(Some(InstalledAppCapabilities {
        version,
        data,
        high_risk,
        order_actions,
        local_backend,
    }))
}

/// `capabilities.version`: present, numeric, and exactly
/// [`CAPABILITY_MANIFEST_VERSION`].
///
/// A major this build does not implement is refused **loudly** — silently
/// ignoring an unknown contract major would let an author believe their
/// declaration was understood.
fn read_capability_version(capabilities: &Map<String, Value>) -> InstalledAppResult<u32> {
    const FIELD: &str = "capabilities.version";
    let Some(value) = capabilities.get("version") else {
        return Err(InstalledAppError::field(
            InstalledAppRefusalCode::ManifestInvalidField,
            FIELD,
            "capabilities.version is required",
        ));
    };

    let number = match value {
        Value::Number(number) => number,
        other => {
            return Err(InstalledAppError::field(
                InstalledAppRefusalCode::ManifestInvalidField,
                FIELD,
                format!("capabilities.version must be a number (found {other})"),
            ))
        }
    };

    let Some(raw) = number.as_u64() else {
        return Err(InstalledAppError::field(
            InstalledAppRefusalCode::ManifestInvalidField,
            FIELD,
            format!("capabilities.version must be a non-negative integer (found {number})"),
        ));
    };

    let version = u32::try_from(raw).map_err(|_| {
        InstalledAppError::field(
            InstalledAppRefusalCode::ManifestInvalidField,
            FIELD,
            format!("capabilities.version {raw} does not fit in 32 bits"),
        )
    })?;

    if version != CAPABILITY_MANIFEST_VERSION {
        return Err(InstalledAppError::field(
            InstalledAppRefusalCode::ManifestInvalidField,
            FIELD,
            format!(
                "capabilities.version {version} is not supported; this Fredo implements \
                 capabilities.version {CAPABILITY_MANIFEST_VERSION}. The capability contract is \
                 additive within a major, so a different major cannot be read safely"
            ),
        ));
    }

    Ok(version)
}

/// The declared row budget of ONE table: its `retention.maxRows` when it
/// declares one, else [`MAX_DECLARED_ROWS_PER_TABLE`].
///
/// This is the ONE place the "declared `retention.maxRows`, else the per-table
/// default" rule is written — the per-table ceiling and the per-package total
/// both read a table's budget through it, so the two can never disagree.
fn declared_row_budget(table: &ApplicationDataTableDeclaration) -> u64 {
    table
        .retention
        .as_ref()
        .and_then(|retention| retention.max_rows)
        .unwrap_or(MAX_DECLARED_ROWS_PER_TABLE)
}

/// The declared-data caps (R-1.1, R-1.2, R-3.1, R-3.2).
///
/// Run **LAST** inside [`read_capability_data`], after the per-table reader and
/// after the shared declaration model's `validate()`, so every existing refusal
/// keeps its exact precedence and text (NFR-2): a package that is within the
/// caps sees no change at all, and a package with an earlier defect still gets
/// that defect's code.
///
/// Pure: the whole input is the parsed declaration — no clock, no store query,
/// no filesystem call, no `SettingsStore` read (NFR-5). That is what lets
/// [`super::store::install_archive`] refuse before the first filesystem
/// mutation.
///
/// Order (binding — the count wins over the total, so a 17-table package always
/// sees the count message regardless of what it declares per table):
/// R-1.1 table count → R-1.2 per-table ceiling → R-3.2 no unbounded `retention`
/// → R-3.1 per-package row total.
fn check_declared_data_budget(
    tables: &[ApplicationDataTableDeclaration],
) -> InstalledAppResult<()> {
    // R-1.1 — the table count.
    if tables.len() > MAX_DECLARED_TABLES {
        let count = tables.len();
        let first_over = tables[MAX_DECLARED_TABLES].name.as_str();
        return Err(InstalledAppError::field(
            InstalledAppRefusalCode::ManifestInvalidField,
            "capabilities.data.tables",
            format!(
                "capabilities.data.tables declares {count} tables; an installed application may \
                 declare at most {MAX_DECLARED_TABLES} (the first table beyond the limit is \
                 capabilities.data.tables[{MAX_DECLARED_TABLES}] \"{first_over}\")."
            ),
        ));
    }

    // R-1.2 — one table's declared row ceiling.
    for (index, table) in tables.iter().enumerate() {
        let Some(declared) = table
            .retention
            .as_ref()
            .and_then(|retention| retention.max_rows)
        else {
            continue;
        };
        if declared > MAX_DECLARED_ROWS_PER_TABLE {
            return Err(InstalledAppError::field(
                InstalledAppRefusalCode::ManifestInvalidField,
                format!("capabilities.data.tables[{index}].retention.maxRows"),
                format!(
                    "capabilities.data.tables[{index}] (\"{}\") declares maxRows {declared}; an \
                     installed application may declare at most {MAX_DECLARED_ROWS_PER_TABLE} \
                     rows per table.",
                    table.name
                ),
            ));
        }
    }

    // R-3.2 — a PRESENT `retention` must carry an integer `maxRows`. Under
    // `resolve_retention` a present object whose `maxRows` is absent or null
    // normalises the whole bound to idle, so `{"maxRows": null}`, `{}` and a
    // `ttlDays`-only object all leave the table with NO row bound at all. A
    // table that declares no `retention` key at all is fine (it gets the
    // default), which is why this checks presence first.
    for (index, table) in tables.iter().enumerate() {
        let Some(retention) = table.retention.as_ref() else {
            continue;
        };
        if retention.max_rows.is_none() {
            return Err(InstalledAppError::field(
                InstalledAppRefusalCode::ManifestInvalidField,
                format!("capabilities.data.tables[{index}].retention.maxRows"),
                format!(
                    "capabilities.data.tables[{index}] (\"{}\") declares a retention object \
                     without an integer maxRows; an installed application's tables must carry a \
                     row bound, so declare maxRows (at most {MAX_DECLARED_ROWS_PER_TABLE}); \
                     \"maxRows\": null and a ttlDays-only retention are refused because either \
                     leaves the table with no row bound at all.",
                    table.name
                ),
            ));
        }
    }

    // R-3.1 — the declared row total across the package.
    let total = tables
        .iter()
        .fold(0u64, |sum, table| sum.saturating_add(declared_row_budget(table)));
    if total > MAX_DECLARED_ROWS_PER_PACKAGE {
        // Name the table at which the RUNNING total first exceeds the limit
        // (manifest order), and report the whole declared total.
        let mut running = 0u64;
        let mut crossing = tables.len() - 1;
        for (index, table) in tables.iter().enumerate() {
            running = running.saturating_add(declared_row_budget(table));
            if running > MAX_DECLARED_ROWS_PER_PACKAGE {
                crossing = index;
                break;
            }
        }
        let crossing_name = tables[crossing].name.as_str();
        let table_count = tables.len();
        return Err(InstalledAppError::field(
            InstalledAppRefusalCode::ManifestInvalidField,
            "capabilities.data.tables",
            format!(
                "capabilities.data.tables declares a total of {total} rows across \
                 {table_count} tables; an installed application may declare at most \
                 {MAX_DECLARED_ROWS_PER_PACKAGE} rows in total (the running total first \
                 exceeds the limit at capabilities.data.tables[{crossing}] \
                 \"{crossing_name}\")."
            ),
        ));
    }

    Ok(())
}

/// `capabilities.data`: presence declares the `data.tables` capability.
fn read_capability_data(
    capabilities: &Map<String, Value>,
    manifest_version: u32,
    app_id: &str,
    app_version: &str,
) -> InstalledAppResult<Option<CapabilityDataDeclaration>> {
    let Some(value) = capabilities.get("data") else {
        return Ok(None);
    };
    if value.is_null() {
        return Ok(None);
    }

    let Value::Object(data) = value else {
        return Err(InstalledAppError::field(
            InstalledAppRefusalCode::ManifestInvalidField,
            "capabilities.data",
            "capabilities.data must be an object with a \"tables\" array",
        ));
    };

    reject_unknown_keys(
        data,
        &MANIFEST_CAPABILITY_DATA_KEYS,
        "capabilities.data",
        "capabilities.data.",
        Some(manifest_version),
    )?;

    let Some(tables_value) = data.get("tables") else {
        return Err(InstalledAppError::field(
            InstalledAppRefusalCode::ManifestInvalidField,
            "capabilities.data.tables",
            "capabilities.data.tables is required when capabilities.data is present; declare an \
             empty list when the application writes to no tables",
        ));
    };

    let Value::Array(entries) = tables_value else {
        return Err(InstalledAppError::field(
            InstalledAppRefusalCode::ManifestInvalidField,
            "capabilities.data.tables",
            "capabilities.data.tables must be an array of table declarations",
        ));
    };

    let mut tables: Vec<ApplicationDataTableDeclaration> = Vec::with_capacity(entries.len());
    for (index, entry) in entries.iter().enumerate() {
        tables.push(read_capability_table(entry, index, manifest_version)?);
    }

    // The shared declaration model is the ONE table validator (NFR-6): the
    // manifest does not re-implement name/charset/primary-key/column rules.
    // `declaration_revision` is inert here — the validator only checks that it
    // is non-empty — so the package version is recorded rather than invented.
    let declaration = ApplicationDataDeclaration {
        feature_id: app_id.to_string(),
        declaration_revision: data_declaration_revision(app_version),
        tables: tables.clone(),
    };
    if let Some(error) = declaration.validate().into_iter().next() {
        return Err(InstalledAppError::field(
            InstalledAppRefusalCode::ManifestInvalidField,
            "capabilities.data.tables",
            format!("capabilities.data.tables is not a usable declaration: {error}"),
        ));
    }

    // The declared-data caps run LAST (NFR-2): every rule above — and every
    // refusal this reader already produced — keeps its exact precedence, so no
    // existing fixture's code moves. See `check_declared_data_budget`.
    check_declared_data_budget(&tables)?;

    Ok(Some(CapabilityDataDeclaration { tables }))
}

/// One `capabilities.data.tables[i]` declaration.
fn read_capability_table(
    value: &Value,
    index: usize,
    manifest_version: u32,
) -> InstalledAppResult<ApplicationDataTableDeclaration> {
    let path = format!("capabilities.data.tables[{index}]");

    let Value::Object(table) = value else {
        return Err(InstalledAppError::field(
            InstalledAppRefusalCode::ManifestInvalidField,
            path.clone(),
            format!("{path} must be an object"),
        ));
    };

    // `source` is checked FIRST so the refusal names the rule, not a generic
    // unknown key. A declared projection reads a CANONICAL table — the user's own
    // chat/tool/agent-session rows — which no installed package may reach.
    if table.contains_key("source") {
        return Err(InstalledAppError::field(
            InstalledAppRefusalCode::ManifestInvalidField,
            format!("{path}.source"),
            format!(
                "{path}.source is refused: a declared source projection reads Fredo's canonical \
                 tables (your own sessions and tool activity), which an installed application may \
                 never declare"
            ),
        ));
    }

    let prefix = format!("{path}.");
    reject_unknown_keys(
        table,
        &MANIFEST_CAPABILITY_TABLE_KEYS,
        path.as_str(),
        &prefix,
        Some(manifest_version),
    )?;

    serde_json::from_value::<ApplicationDataTableDeclaration>(value.clone()).map_err(|error| {
        InstalledAppError::field(
            InstalledAppRefusalCode::ManifestInvalidField,
            path.clone(),
            format!("{path} is not a valid table declaration: {error}"),
        )
    })
}

/// `capabilities.highRisk`: the declared consent-gated capability ids.
///
/// Each id is parsed through [`CapabilityId::parse`] and must be
/// [`CapabilityId::is_high_risk`] — so `data.tables` can never be smuggled into
/// the consent machinery, and a future id cannot become consentable by accident —
/// and may appear once. The result is sorted by wire spelling, so the projection's
/// arrays are deterministic.
///
/// `high-risk.local-backend` is REFUSED here (Spec #3504, R-2.2): its ONE
/// declaration route is the `capabilities.localBackend` object, never this
/// array — listing it here would be a second declaration route.
fn read_high_risk(capabilities: &Map<String, Value>) -> InstalledAppResult<Vec<CapabilityId>> {
    let Some(value) = capabilities.get("highRisk") else {
        return Ok(Vec::new());
    };
    if value.is_null() {
        return Ok(Vec::new());
    }

    let Value::Array(entries) = value else {
        return Err(InstalledAppError::field(
            InstalledAppRefusalCode::ManifestInvalidField,
            "capabilities.highRisk",
            "capabilities.highRisk must be an array of capability ids",
        ));
    };

    // The high-risk ids THIS array may name: every high-risk id except the
    // local backend, whose sole declaration route is `capabilities.localBackend`.
    let allowed: Vec<&str> = CapabilityId::ALL
        .iter()
        .filter(|id| id.is_high_risk() && **id != CapabilityId::HighRiskLocalBackend)
        .map(|id| id.as_str())
        .collect();

    let mut seen: Vec<CapabilityId> = Vec::new();
    let mut high_risk: Vec<CapabilityId> = Vec::with_capacity(entries.len());
    for (index, entry) in entries.iter().enumerate() {
        let path = format!("capabilities.highRisk[{index}]");
        let Some(id) = entry.as_str() else {
            return Err(InstalledAppError::field(
                InstalledAppRefusalCode::ManifestInvalidField,
                path.clone(),
                format!("{path} must be a capability id string (found {entry})"),
            ));
        };
        if CapabilityId::parse(id) == Some(CapabilityId::HighRiskLocalBackend) {
            return Err(InstalledAppError::field(
                InstalledAppRefusalCode::ManifestInvalidField,
                path,
                format!(
                    "\"{id}\" is declared by the capabilities.localBackend object, not by \
                     capabilities.highRisk; declare the local backend with \
                     capabilities.localBackend"
                ),
            ));
        }
        let Some(capability) = CapabilityId::parse(id).filter(|id| id.is_high_risk()) else {
            return Err(InstalledAppError::field(
                InstalledAppRefusalCode::ManifestInvalidField,
                path,
                format!(
                    "\"{id}\" is not a high-risk capability this Fredo can ask you to consent to; \
                     the declared ids are {allowed:?}"
                ),
            ));
        };
        if seen.contains(&capability) {
            return Err(InstalledAppError::field(
                InstalledAppRefusalCode::ManifestInvalidField,
                path,
                format!("\"{id}\" is declared more than once"),
            ));
        }
        seen.push(capability);
        high_risk.push(capability);
    }

    high_risk.sort_by_key(|id| id.as_str());
    Ok(high_risk)
}

/// `capabilities.localBackend`: the declared local backend (Spec #3504, R-2.2).
///
/// Absent ⇒ `None` (no declaration, zero reach). Present ⇒ the validation ladder,
/// in binding order:
///
/// 1. present but not a JSON object ⇒ [`InstalledAppRefusalCode::ManifestInvalidField`]
///    at `capabilities.localBackend`;
/// 2. an unknown key inside ⇒ [`InstalledAppRefusalCode::ManifestUnknownField`]
///    at `capabilities.localBackend.<key>`;
/// 3. `entry` missing or not a string ⇒
///    [`InstalledAppRefusalCode::ManifestInvalidField`] at
///    `capabilities.localBackend.entry`;
/// 4. the path/extension rule ([`validate_backend_entry_path`]) ⇒
///    [`InstalledAppRefusalCode::ManifestInvalidField`] at
///    `capabilities.localBackend.entry`, naming the rule.
///
/// At `manifestVersion < 4` the key is refused FIRST by
/// [`read_capabilities`]'s closed-key check as
/// [`InstalledAppRefusalCode::ManifestUnknownField`] at
/// `capabilities.localBackend`.
fn read_local_backend(
    capabilities: &Map<String, Value>,
    manifest_version: u32,
) -> InstalledAppResult<Option<LocalBackendDeclaration>> {
    let Some(value) = capabilities.get(MANIFEST_LOCAL_BACKEND_KEY) else {
        return Ok(None);
    };

    // 1. not an object.
    let Value::Object(local_backend) = value else {
        return Err(InstalledAppError::field(
            InstalledAppRefusalCode::ManifestInvalidField,
            "capabilities.localBackend",
            format!(
                "capabilities.localBackend must be an object with an \"entry\" string (found {value})"
            ),
        ));
    };

    // 2. unknown key inside the object.
    reject_unknown_keys(
        local_backend,
        &MANIFEST_CAPABILITY_LOCAL_BACKEND_KEYS,
        "capabilities.localBackend",
        "capabilities.localBackend.",
        Some(manifest_version),
    )?;

    // 3. entry missing / not a string.
    let entry = match local_backend.get("entry") {
        Some(Value::String(entry)) => entry.clone(),
        Some(other) => {
            return Err(InstalledAppError::field(
                InstalledAppRefusalCode::ManifestInvalidField,
                "capabilities.localBackend.entry",
                format!("capabilities.localBackend.entry must be a string (found {other})"),
            ))
        }
        None => {
            return Err(InstalledAppError::field(
                InstalledAppRefusalCode::ManifestInvalidField,
                "capabilities.localBackend.entry",
                "capabilities.localBackend.entry is required when capabilities.localBackend is \
                 present; name the package-relative backend entry file",
            ))
        }
    };

    // 4. the path/extension rule, naming the rule that failed.
    validate_backend_entry_path(&entry).map_err(|reason| {
        InstalledAppError::field(
            InstalledAppRefusalCode::ManifestInvalidField,
            "capabilities.localBackend.entry",
            format!("capabilities.localBackend.entry \"{entry}\" {reason}"),
        )
    })?;

    Ok(Some(LocalBackendDeclaration { entry }))
}

/// Is `range` a semver RANGE that admits the running Fredo version?
///
/// `*`, an empty string and an unparseable range are
/// [`EnginesRangeInvalid`]; a well-formed range that excludes the host is
/// [`HostIncompatible`]. The two families are deliberately distinct — collapsing
/// them would tell a user whose package declares `>=2` that their range is
/// malformed.
///
/// [`EnginesRangeInvalid`]: InstalledAppRefusalCode::EnginesRangeInvalid
/// [`HostIncompatible`]: InstalledAppRefusalCode::HostIncompatible
pub fn check_engines_range(range: &str) -> InstalledAppResult<()> {
    let trimmed = range.trim();
    if trimmed.is_empty() || trimmed == "*" {
        return Err(InstalledAppError::field(
            InstalledAppRefusalCode::EnginesRangeInvalid,
            "engines.fredo",
            format!(
                "engines.fredo \"{range}\" must be a semver range such as \">=0.1.0\"; \"*\" and \
                 an empty string are refused"
            ),
        ));
    }

    let requirement = semver::VersionReq::parse(trimmed).map_err(|error| {
        InstalledAppError::field(
            InstalledAppRefusalCode::EnginesRangeInvalid,
            "engines.fredo",
            format!("engines.fredo \"{range}\" is not a valid semver range: {error}"),
        )
    })?;

    let host = semver::Version::parse(HOST_FREDO_VERSION).map_err(|error| {
        InstalledAppError::new(
            InstalledAppRefusalCode::HostIncompatible,
            format!(
                "this build's own version \"{HOST_FREDO_VERSION}\" is not parseable as SemVer: {error}"
            ),
        )
    })?;

    if !requirement.matches(&host) {
        return Err(InstalledAppError::field(
            InstalledAppRefusalCode::HostIncompatible,
            "engines.fredo",
            format!(
                "this package requires Fredo \"{range}\", but the running Fredo is \
                 {HOST_VERSION}",
                HOST_VERSION = host
            ),
        ));
    }

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A minimal valid manifest object, mutated per case.
    fn valid_manifest_json() -> Value {
        serde_json::json!({
            "manifestVersion": 1,
            "id": "qa3147-sample",
            "displayName": "QA3147 Sample",
            "version": "1.0.0",
            "engines": { "fredo": ">=0.0.0" },
            "entry": { "document": "index.html", "module": "main.js" },
            "description": "A sample package."
        })
    }

    fn parse_value(value: &Value) -> InstalledAppResult<AppManifest> {
        let bytes = serde_json::to_vec(value).expect("serialize");
        parse_manifest(&bytes)
    }

    fn code_of(value: &Value) -> InstalledAppRefusalCode {
        let error = parse_value(value).expect_err("expected a refusal");
        error.code
    }

    // ── The happy path ─────────────────────────────────────────────────────

    #[test]
    fn a_valid_manifest_is_accepted_and_round_trips() {
        let manifest = parse_value(&valid_manifest_json()).expect("valid manifest");
        assert_eq!(manifest.id, "qa3147-sample");
        assert_eq!(manifest.display_name, "QA3147 Sample");
        assert_eq!(manifest.version, "1.0.0");
        assert_eq!(manifest.engines.fredo, ">=0.0.0");
        assert_eq!(manifest.entry.document, "index.html");
        assert_eq!(manifest.entry.module, "main.js");
        assert_eq!(manifest.description.as_deref(), Some("A sample package."));

        // The canonical copy round-trips through serde unchanged.
        let encoded = serde_json::to_value(&manifest).expect("encode");
        let reparsed = parse_value(&encoded).expect("reparse");
        assert_eq!(reparsed, manifest);
    }

    #[test]
    fn an_absent_description_omits_the_key_entirely() {
        let mut value = valid_manifest_json();
        value.as_object_mut().expect("object").remove("description");
        let manifest = parse_value(&value).expect("valid without description");
        assert_eq!(manifest.description, None);

        let encoded = serde_json::to_value(&manifest).expect("encode");
        assert!(
            !encoded.as_object().expect("object").contains_key("description"),
            "an unset description must be an ABSENT key, never null"
        );
    }

    #[test]
    fn an_explicit_null_description_reads_as_absent() {
        let mut value = valid_manifest_json();
        value.as_object_mut().expect("object").insert("description".into(), Value::Null);
        let manifest = parse_value(&value).expect("null description is inert");
        assert_eq!(manifest.description, None);
    }

    // ── Rule 1-2: malformed ────────────────────────────────────────────────

    #[test]
    fn unparseable_json_is_manifest_malformed() {
        let error = parse_manifest(b"{ not json").expect_err("bad json");
        assert_eq!(error.code, InstalledAppRefusalCode::ManifestMalformed);
        assert!(error.detail.contains("not valid JSON"));
        assert_eq!(error.field, None, "a malformed document names no field");
    }

    #[test]
    fn a_json_array_is_manifest_malformed() {
        assert_eq!(
            parse_manifest(b"[]").expect_err("array").code,
            InstalledAppRefusalCode::ManifestMalformed
        );
    }

    #[test]
    fn an_empty_payload_is_manifest_malformed() {
        assert_eq!(
            parse_manifest(b"").expect_err("empty").code,
            InstalledAppRefusalCode::ManifestMalformed
        );
    }

    // ── Rule 3: unknown top-level key ──────────────────────────────────────

    /// INVERTED IN PLACE (Spec #3146): `capabilities` used to be the canonical
    /// unknown key. It is now the 8th allowed top-level key, so this test asserts
    /// the SAME property (an unknown top-level key is refused, naming the key
    /// exactly) against a key that is still unknown — and the next test proves
    /// `capabilities` itself is accepted.
    #[test]
    fn an_unknown_top_level_key_is_manifest_unknown_field() {
        let mut value = valid_manifest_json();
        value
            .as_object_mut()
            .expect("object")
            .insert("sandbox".into(), serde_json::json!(true));
        let error = parse_value(&value).expect_err("unknown key");
        assert_eq!(error.code, InstalledAppRefusalCode::ManifestUnknownField);
        assert_eq!(error.field.as_deref(), Some("sandbox"));
    }

    #[test]
    fn capabilities_is_the_eighth_allowed_top_level_key() {
        assert_eq!(MANIFEST_TOP_LEVEL_KEYS.len(), 8);
        assert_eq!(MANIFEST_TOP_LEVEL_KEYS[7], "capabilities");

        let mut value = valid_manifest_json();
        value["capabilities"] = serde_json::json!({ "version": 1 });
        let manifest = parse_value(&value).expect("capabilities is accepted");
        let capabilities = manifest.capabilities.expect("declared");
        assert_eq!(capabilities.version, 1);
        assert!(capabilities.declared().is_empty(), "no capability ids declared");
        assert!(capabilities.data_tables().is_empty());
    }

    #[test]
    fn an_unknown_key_inside_engines_is_refused() {
        let mut value = valid_manifest_json();
        value["engines"] = serde_json::json!({ "fredo": ">=0.0.0", "node": ">=18" });
        assert_eq!(
            code_of(&value),
            InstalledAppRefusalCode::ManifestUnknownField
        );
    }

    #[test]
    fn an_unknown_key_inside_entry_is_refused() {
        let mut value = valid_manifest_json();
        value["entry"] = serde_json::json!({
            "document": "index.html",
            "module": "main.js",
            "style": "main.css"
        });
        assert_eq!(
            code_of(&value),
            InstalledAppRefusalCode::ManifestUnknownField
        );
    }

    // ── capabilities (Spec #3146) ──────────────────────────────────────────

    /// A manifest declaring every capability family, with one declared table.
    fn declared_manifest_json() -> Value {
        let mut value = valid_manifest_json();
        value["id"] = serde_json::json!("qa3146-app-a");
        value["capabilities"] = serde_json::json!({
            "version": 1,
            "data": {
                "tables": [{
                    "name": "records",
                    "primaryKey": ["id"],
                    "columns": [
                        { "name": "id", "type": "TEXT", "nullable": false, "owner": "application" },
                        { "name": "value", "type": "TEXT", "nullable": true, "owner": "application" }
                    ]
                }]
            },
            "highRisk": ["high-risk.process-spawn", "high-risk.database-query"]
        });
        value
    }

    #[test]
    fn an_absent_capabilities_key_declares_nothing() {
        let manifest = parse_value(&valid_manifest_json()).expect("valid manifest");
        assert_eq!(manifest.capabilities, None, "absent ⇒ no access");

        let encoded = serde_json::to_value(&manifest).expect("encode");
        assert!(
            !encoded
                .as_object()
                .expect("object")
                .contains_key("capabilities"),
            "an undeclared capability set must be an ABSENT key, never null or {{}}: {encoded}"
        );
    }

    #[test]
    fn an_explicit_null_capabilities_key_reads_as_absent() {
        let mut value = valid_manifest_json();
        value
            .as_object_mut()
            .expect("object")
            .insert("capabilities".into(), Value::Null);
        let manifest = parse_value(&value).expect("null is inert (fail-safe)");
        assert_eq!(manifest.capabilities, None);
    }

    /// W-1 — the composer the window-open path hands to the registry: the
    /// manifest's tables verbatim and IN ORDER, under the derived application id,
    /// at the install validator's own revision, and with no `source` projection
    /// (an installed package can never declare one).
    #[test]
    fn the_open_declaration_carries_the_manifests_tables() {
        let mut value = declared_manifest_json();
        value["capabilities"]["data"]["tables"] = serde_json::json!([
            {
                "name": "notes",
                "primaryKey": ["id"],
                "columns": [
                    { "name": "id", "type": "TEXT", "nullable": false, "owner": "application" },
                    { "name": "body", "type": "TEXT", "nullable": true, "owner": "application" }
                ]
            },
            {
                "name": "shared_log",
                "primaryKey": ["id"],
                "columns": [
                    { "name": "id", "type": "TEXT", "nullable": false, "owner": "application" }
                ]
            }
        ]);
        let manifest = parse_value(&value).expect("a two-table declaration is valid");
        let capabilities = manifest.capabilities.as_ref().expect("declared");

        let declaration = capabilities
            .data_declaration(&manifest.id, &manifest.version)
            .expect("a package that declares tables composes a declaration");

        assert_eq!(declaration.feature_id, "qa3146-app-a");
        assert_eq!(
            declaration.declaration_revision,
            data_declaration_revision(&manifest.version),
            "one helper: the open path and the install validator share the revision"
        );
        assert_eq!(declaration.declaration_revision, "manifest:1.0.0");
        assert_eq!(
            declaration
                .tables
                .iter()
                .map(|table| table.name.as_str())
                .collect::<Vec<_>>(),
            ["notes", "shared_log"],
            "manifest order is preserved verbatim"
        );
        for table in &declaration.tables {
            assert!(
                table.source.is_none(),
                "an installed package's declared table never carries a source projection: {table:?}"
            );
        }
        // The composed declaration is one the registry accepts as-is.
        assert_eq!(declaration.validate(), Vec::<String>::new());
    }

    /// W-1 — a package with no declared table composes NOTHING (so the open path
    /// does no database work), and that includes the present-but-empty list.
    #[test]
    fn a_package_without_data_tables_composes_no_declaration() {
        assert!(
            parse_value(&valid_manifest_json())
                .expect("valid")
                .capabilities
                .is_none(),
            "control: this package declares no capabilities at all"
        );

        let mut empty = declared_manifest_json();
        empty["capabilities"]["data"]["tables"] = serde_json::json!([]);
        let manifest = parse_value(&empty).expect("an empty table list is valid");
        let capabilities = manifest.capabilities.as_ref().expect("declared");
        assert_eq!(capabilities.data_tables().len(), 0);
        assert_eq!(
            capabilities.data_declaration(&manifest.id, &manifest.version),
            None,
            "no declared table ⇒ no composition ⇒ no database work on open"
        );

        // ... and a package with no capabilities key at all is the same answer.
        let mut absent = valid_manifest_json();
        absent.as_object_mut().expect("object").remove("capabilities");
        let manifest = parse_value(&absent).expect("valid without capabilities");
        assert_eq!(manifest.capabilities, None);
    }

    #[test]
    fn a_declaration_round_trips_through_the_canonical_manifest() {
        let manifest = parse_value(&declared_manifest_json()).expect("declared manifest");
        let capabilities = manifest.capabilities.as_ref().expect("declared");
        assert_eq!(
            capabilities.declared(),
            [
                "data.tables",
                "high-risk.database-query",
                "high-risk.process-spawn"
            ],
            "declared ids are sorted and include data.tables for the data half"
        );
        assert_eq!(
            capabilities.high_risk(),
            ["high-risk.database-query", "high-risk.process-spawn"],
            "the high-risk subset is sorted (declaration order is not preserved)"
        );
        assert_eq!(capabilities.data_tables().len(), 1);
        assert_eq!(capabilities.data_tables()[0].name, "records");

        // The canonical copy re-parses to the same value (it is WHAT the runtime
        // re-reads on every call).
        let encoded = serde_json::to_value(&manifest).expect("encode");
        let reparsed = parse_value(&encoded).expect("canonical manifest reparses");
        assert_eq!(reparsed.capabilities, manifest.capabilities);
    }

    #[test]
    fn capabilities_must_be_an_object() {
        let mut value = valid_manifest_json();
        value["capabilities"] = serde_json::json!([1, 2, 3]);
        let error = parse_value(&value).expect_err("array");
        assert_eq!(error.code, InstalledAppRefusalCode::ManifestInvalidField);
        assert_eq!(error.field.as_deref(), Some("capabilities"));
    }

    #[test]
    fn an_unknown_key_inside_capabilities_is_refused_with_its_path() {
        let mut value = valid_manifest_json();
        value["capabilities"] = serde_json::json!({ "version": 1, "dataWatch": true });
        let error = parse_value(&value).expect_err("unknown capability key");
        assert_eq!(error.code, InstalledAppRefusalCode::ManifestUnknownField);
        assert_eq!(error.field.as_deref(), Some("capabilities.dataWatch"));
    }

    #[test]
    fn capabilities_version_is_required_numeric_and_exactly_one() {
        // Missing.
        let mut value = valid_manifest_json();
        value["capabilities"] = serde_json::json!({ "highRisk": [] });
        let error = parse_value(&value).expect_err("missing version");
        assert_eq!(error.code, InstalledAppRefusalCode::ManifestInvalidField);
        assert_eq!(error.field.as_deref(), Some("capabilities.version"));

        // Not a number.
        value["capabilities"] = serde_json::json!({ "version": "1" });
        let error = parse_value(&value).expect_err("string version");
        assert_eq!(error.code, InstalledAppRefusalCode::ManifestInvalidField);
        assert_eq!(error.field.as_deref(), Some("capabilities.version"));

        // An unknown contract major is refused LOUDLY, never ignored.
        for major in [0, 2, 99] {
            value["capabilities"] = serde_json::json!({ "version": major });
            let error = parse_value(&value).expect_err("unknown major");
            assert_eq!(
                error.code,
                InstalledAppRefusalCode::ManifestInvalidField,
                "capabilities.version {major} must be refused"
            );
            assert_eq!(error.field.as_deref(), Some("capabilities.version"));
            assert!(error.detail.contains("capabilities.version"));
        }
    }

    #[test]
    fn an_unknown_high_risk_id_is_refused_with_its_index() {
        let mut value = declared_manifest_json();
        value["capabilities"]["highRisk"] =
            serde_json::json!(["high-risk.database-query", "high-risk.everything"]);
        let error = parse_value(&value).expect_err("unknown capability id");
        assert_eq!(error.code, InstalledAppRefusalCode::ManifestInvalidField);
        assert_eq!(error.field.as_deref(), Some("capabilities.highRisk[1]"));
        assert!(error.detail.contains("high-risk.everything"));
    }

    #[test]
    fn data_tables_is_not_a_high_risk_id() {
        let mut value = declared_manifest_json();
        value["capabilities"]["highRisk"] = serde_json::json!(["data.tables"]);
        let error = parse_value(&value).expect_err("data.tables is never consentable");
        assert_eq!(error.code, InstalledAppRefusalCode::ManifestInvalidField);
        assert_eq!(error.field.as_deref(), Some("capabilities.highRisk[0]"));
    }

    #[test]
    fn a_duplicate_high_risk_id_is_refused() {
        let mut value = declared_manifest_json();
        value["capabilities"]["highRisk"] =
            serde_json::json!(["high-risk.database-reset", "high-risk.database-reset"]);
        let error = parse_value(&value).expect_err("duplicate");
        assert_eq!(error.code, InstalledAppRefusalCode::ManifestInvalidField);
        assert_eq!(error.field.as_deref(), Some("capabilities.highRisk[1]"));
    }

    #[test]
    fn a_non_string_high_risk_entry_is_refused() {
        let mut value = declared_manifest_json();
        value["capabilities"]["highRisk"] = serde_json::json!([42]);
        let error = parse_value(&value).expect_err("number");
        assert_eq!(error.code, InstalledAppRefusalCode::ManifestInvalidField);
        assert_eq!(error.field.as_deref(), Some("capabilities.highRisk[0]"));
    }

    // ── capabilities.localBackend (Spec #3504, ST-1) ──────────────────────

    /// A v4 manifest declaring the local backend with `entry`.
    fn local_backend_manifest_json(entry: &str) -> Value {
        let mut value = valid_manifest_json();
        value["manifestVersion"] = serde_json::json!(4);
        value["capabilities"] = serde_json::json!({
            "version": 1,
            "localBackend": { "entry": entry }
        });
        value
    }

    /// R-2.2 — a v4 manifest declaring `capabilities.localBackend` is accepted,
    /// the declaration round-trips through the canonical copy, and presence
    /// declares `high-risk.local-backend` on BOTH `declared()` and `high_risk()`.
    #[test]
    fn a_v4_local_backend_declaration_is_accepted_and_declares_the_capability() {
        let manifest =
            parse_value(&local_backend_manifest_json("backend/server.exe")).expect("v4 declares");
        assert_eq!(manifest.manifest_version, 4);
        let capabilities = manifest.capabilities.as_ref().expect("declared");
        assert_eq!(capabilities.version, 1, "capabilities.version stays 1");
        assert_eq!(
            capabilities.local_backend,
            Some(LocalBackendDeclaration {
                entry: "backend/server.exe".to_string()
            })
        );
        assert_eq!(
            capabilities.declared_ids(),
            [
                CapabilityId::HighRiskLocalBackend,
            ],
            "presence of capabilities.localBackend declares the capability id"
        );
        assert_eq!(
            capabilities.high_risk(),
            ["high-risk.local-backend"],
            "the local backend is consent-gated: it is in the high-risk set"
        );

        // The canonical copy round-trips unchanged (it is WHAT the runtime
        // re-reads on every call), and a package declaring nothing omits the key.
        let encoded = serde_json::to_value(&manifest).expect("encode");
        assert_eq!(
            encoded["capabilities"]["localBackend"]["entry"],
            serde_json::json!("backend/server.exe")
        );
        let reparsed = parse_value(&encoded).expect("canonical v4 copy re-parses");
        assert_eq!(reparsed, manifest);

        let plain = parse_value(&valid_manifest_json()).expect("valid");
        let encoded = serde_json::to_value(&plain).expect("encode");
        assert!(
            !encoded
                .as_object()
                .expect("object")
                .contains_key("capabilities"),
            "a non-declaring package carries no localBackend key: {encoded}"
        );
    }

    /// A declaration beside the other capability families: the declared set is
    /// sorted by wire spelling and includes the local backend id.
    #[test]
    fn a_local_backend_joins_the_declared_and_high_risk_projections() {
        let mut value = local_backend_manifest_json("backend/server.exe");
        value["capabilities"]["highRisk"] = serde_json::json!(["high-risk.database-query"]);
        value["capabilities"]["data"] = serde_json::json!({ "tables": [] });
        let manifest = parse_value(&value).expect("v4 declares");
        let capabilities = manifest.capabilities.as_ref().expect("declared");
        assert_eq!(
            capabilities.declared(),
            [
                "data.tables",
                "high-risk.database-query",
                "high-risk.local-backend",
            ],
            "declared ids are sorted by wire spelling, local backend included"
        );
        assert_eq!(
            capabilities.high_risk(),
            ["high-risk.database-query", "high-risk.local-backend"],
            "high-risk ids are sorted and include the local backend"
        );
    }

    /// F-13 — the manifestVersion gate: a v1–v3 manifest carrying
    /// `capabilities.localBackend` is refused `manifest_unknown_field` at the
    /// exact path `capabilities.localBackend`.
    #[test]
    fn a_pre_v4_manifest_carrying_local_backend_is_manifest_unknown_field() {
        for version in [1, 2, 3] {
            let mut value = local_backend_manifest_json("backend/server.exe");
            value["manifestVersion"] = serde_json::json!(version);
            let error = parse_value(&value).expect_err("pre-v4 localBackend");
            assert_eq!(
                error.code,
                InstalledAppRefusalCode::ManifestUnknownField,
                "manifestVersion {version} does not define capabilities.localBackend"
            );
            assert_eq!(error.field.as_deref(), Some("capabilities.localBackend"));
            assert!(
                error
                    .detail
                    .contains(&format!("manifestVersion {version} defines")),
                "the detail names the declared version: {}",
                error.detail
            );
        }
    }

    /// F-13 — the `read_local_backend` validation ladder, in binding order.
    #[test]
    fn the_local_backend_validation_ladder_refuses_each_step_at_its_path() {
        // (1) present but not an object ⇒ manifest_invalid_field at the object.
        for bad in [
            serde_json::json!("backend/server.exe"),
            serde_json::json!(["backend/server.exe"]),
            serde_json::json!(true),
            serde_json::json!(null),
        ] {
            let mut value = local_backend_manifest_json("unused");
            value["capabilities"]["localBackend"] = bad.clone();
            let error = parse_value(&value).expect_err("not an object");
            assert_eq!(
                error.code,
                InstalledAppRefusalCode::ManifestInvalidField,
                "{bad} must be refused as an invalid field"
            );
            assert_eq!(error.field.as_deref(), Some("capabilities.localBackend"));
        }

        // (2) an unknown key inside ⇒ manifest_unknown_field at the key's path.
        let mut value = local_backend_manifest_json("backend/server.exe");
        value["capabilities"]["localBackend"]["args"] = serde_json::json!(["--port"]);
        let error = parse_value(&value).expect_err("unknown key inside");
        assert_eq!(error.code, InstalledAppRefusalCode::ManifestUnknownField);
        assert_eq!(
            error.field.as_deref(),
            Some("capabilities.localBackend.args"),
            "the refusal names the unknown key's exact path"
        );

        // (3) entry missing or not a string ⇒ manifest_invalid_field at entry.
        let mut value = local_backend_manifest_json("unused");
        value["capabilities"]["localBackend"] = serde_json::json!({});
        let error = parse_value(&value).expect_err("entry missing");
        assert_eq!(error.code, InstalledAppRefusalCode::ManifestInvalidField);
        assert_eq!(
            error.field.as_deref(),
            Some("capabilities.localBackend.entry")
        );

        for not_a_string in [serde_json::json!(42), serde_json::json!(["x"]), serde_json::json!(null)] {
            let mut value = local_backend_manifest_json("unused");
            value["capabilities"]["localBackend"] = serde_json::json!({ "entry": not_a_string });
            let error = parse_value(&value).expect_err("entry not a string");
            assert_eq!(error.code, InstalledAppRefusalCode::ManifestInvalidField);
            assert_eq!(
                error.field.as_deref(),
                Some("capabilities.localBackend.entry")
            );
        }

        // (4) the path/extension rule ⇒ manifest_invalid_field at entry, naming
        // the rule.
        for illegal in ["backend/server.js", "/abs/server.exe", "C:/server.exe"] {
            let error = parse_value(&local_backend_manifest_json(illegal))
                .expect_err("illegal entry");
            assert_eq!(error.code, InstalledAppRefusalCode::ManifestInvalidField);
            assert_eq!(
                error.field.as_deref(),
                Some("capabilities.localBackend.entry"),
                "{illegal:?} must be refused at the entry path"
            );
            assert!(
                error.detail.contains(illegal),
                "the detail names the offending value: {}",
                error.detail
            );
        }
    }

    /// F-12 — listing `high-risk.local-backend` in `capabilities.highRisk` is
    /// refused `manifest_invalid_field` at `capabilities.highRisk[i]`; the
    /// capability has ONE declaration route; the existing highRisk ids are
    /// unaffected.
    #[test]
    fn high_risk_refuses_the_local_backend_and_keeps_the_other_ids() {
        let mut value = valid_manifest_json();
        value["manifestVersion"] = serde_json::json!(4);
        value["capabilities"] = serde_json::json!({
            "version": 1,
            "highRisk": ["high-risk.local-backend"]
        });
        let error = parse_value(&value).expect_err("local backend in highRisk");
        assert_eq!(error.code, InstalledAppRefusalCode::ManifestInvalidField);
        assert_eq!(error.field.as_deref(), Some("capabilities.highRisk[0]"));
        assert!(
            error.detail.contains("capabilities.localBackend"),
            "the refusal names the ONE declaration route: {}",
            error.detail
        );

        // At index 1 too — the refusal names the index.
        value["capabilities"] = serde_json::json!({
            "version": 1,
            "highRisk": ["high-risk.database-query", "high-risk.local-backend"]
        });
        let error = parse_value(&value).expect_err("local backend at index 1");
        assert_eq!(error.code, InstalledAppRefusalCode::ManifestInvalidField);
        assert_eq!(error.field.as_deref(), Some("capabilities.highRisk[1]"));

        // CONTROL: the existing three high-risk ids are unaffected.
        value["capabilities"] = serde_json::json!({
            "version": 1,
            "highRisk": [
                "high-risk.database-query",
                "high-risk.database-reset",
                "high-risk.process-spawn"
            ]
        });
        let manifest = parse_value(&value).expect("the existing highRisk ids still install");
        assert_eq!(
            manifest
                .capabilities
                .as_ref()
                .expect("declared")
                .high_risk(),
            [
                "high-risk.database-query",
                "high-risk.database-reset",
                "high-risk.process-spawn",
            ]
        );
    }

    /// F-11 — the `validate_backend_entry_path` matrix: accepts the control
    /// `backend/server.exe` and refuses every illegal shape and wrong/denied
    /// extension, each naming its rule.
    #[test]
    fn the_backend_entry_path_matrix_accepts_server_exe_and_refuses_each_illegal_shape() {
        assert_eq!(
            validate_backend_entry_path("backend/server.exe"),
            Ok(()),
            "the control entry is accepted"
        );
        assert_eq!(validate_backend_entry_path("server.exe"), Ok(()));
        assert_eq!(validate_backend_entry_path("bin/deep/nested/server.exe"), Ok(()));

        let illegal_shapes: [(&str, &str); 10] = [
            ("", "empty"),
            ("/backend/server.exe", "absolute"),
            ("C:/backend/server.exe", "drive prefix"),
            ("C:backend/server.exe", "drive prefix"),
            ("//server/share/server.exe", "UNC"),
            ("backend\\server.exe", "backslash"),
            ("../server.exe", "parent segment"),
            ("backend/../server.exe", "parent segment"),
            ("backend//server.exe", "empty segment"),
            ("backend/server.exe/", "empty segment"),
        ];
        for (entry, label) in illegal_shapes {
            assert!(
                validate_backend_entry_path(entry).is_err(),
                "{label} entry {entry:?} must be refused"
            );
        }

        // NUL and each shell metacharacter.
        assert!(
            validate_backend_entry_path("backend/ser\0ver.exe").is_err(),
            "a NUL must be refused"
        );
        for metacharacter in ['&', '|', ';', '$', '>', '<', '`', '"', '\'', '^', '%', '!', '(', ')', '{', '}', '[', ']'] {
            let entry = format!("backend/ser{metacharacter}ver.exe");
            assert!(
                validate_backend_entry_path(&entry).is_err(),
                "shell metacharacter {metacharacter:?} in {entry:?} must be refused"
            );
        }

        // The reserved `__fredo` segment.
        assert!(
            validate_backend_entry_path("__fredo/server.exe").is_err(),
            "the host-reserved __fredo segment must be refused"
        );
        assert!(
            validate_backend_entry_path("backend/__fredo/server.exe").is_err(),
            "a nested __fredo segment must be refused"
        );

        // The extension rule: every denied extension is refused; on Windows the
        // entry must be a `.exe` at all.
        assert_eq!(BACKEND_ENTRY_DENIED_EXTENSIONS.len(), 15);
        assert_eq!(
            BACKEND_ENTRY_DENIED_EXTENSIONS,
            [
                ".bat", ".cmd", ".ps1", ".psm1", ".sh", ".bash", ".js", ".mjs", ".cjs", ".py",
                ".rb", ".pl", ".php", ".vbs", ".wsf"
            ]
        );
        for extension in BACKEND_ENTRY_DENIED_EXTENSIONS {
            let entry = format!("backend/server{extension}");
            assert!(
                validate_backend_entry_path(&entry).is_err(),
                "denied extension {extension} must be refused"
            );
        }
        #[cfg(target_os = "windows")]
        {
            assert_eq!(BACKEND_ENTRY_EXTENSION_WINDOWS, ".exe");
            for wrong in ["backend/server.bin", "backend/server", "backend/server.EXE"] {
                assert!(
                    validate_backend_entry_path(wrong).is_err(),
                    "on Windows {wrong:?} is not the '.exe' entry"
                );
            }
        }
    }

    #[test]
    fn a_declared_source_projection_is_refused_at_its_exact_path() {
        let mut value = declared_manifest_json();
        value["capabilities"]["data"]["tables"][0]["source"] =
            serde_json::json!({ "kind": "row", "from": "chat", "select": [] });
        let error = parse_value(&value).expect_err("source projection");
        assert_eq!(
            error.code,
            InstalledAppRefusalCode::ManifestInvalidField,
            "the source rule is an invalid-field refusal, not a generic unknown key"
        );
        assert_eq!(
            error.field.as_deref(),
            Some("capabilities.data.tables[0].source")
        );
    }

    #[test]
    fn an_unknown_key_inside_a_declared_table_is_refused_with_its_path() {
        let mut value = declared_manifest_json();
        value["capabilities"]["data"]["tables"][0]["engine"] = serde_json::json!("sqlite");
        let error = parse_value(&value).expect_err("unknown table key");
        assert_eq!(error.code, InstalledAppRefusalCode::ManifestUnknownField);
        assert_eq!(
            error.field.as_deref(),
            Some("capabilities.data.tables[0].engine")
        );
    }

    #[test]
    fn an_unusable_declared_table_is_refused_by_the_shared_validator() {
        // A missing primary key: the shared declaration model owns this rule, and
        // the manifest reports it under the declaration path.
        let mut value = declared_manifest_json();
        value["capabilities"]["data"]["tables"][0]["primaryKey"] = serde_json::json!([]);
        let error = parse_value(&value).expect_err("unusable table");
        assert_eq!(error.code, InstalledAppRefusalCode::ManifestInvalidField);
        assert_eq!(error.field.as_deref(), Some("capabilities.data.tables"));
    }

    #[test]
    fn capabilities_data_requires_a_tables_array() {
        let mut value = valid_manifest_json();
        value["capabilities"] = serde_json::json!({ "version": 1, "data": {} });
        let error = parse_value(&value).expect_err("no tables");
        assert_eq!(error.code, InstalledAppRefusalCode::ManifestInvalidField);
        assert_eq!(error.field.as_deref(), Some("capabilities.data.tables"));
    }

    // ── Declared-data caps (Spec #3240, ST-1) ──────────────────────────────
    //
    // All three limits are INCLUSIVE (exactly the limit installs, limit + 1 is
    // refused) — the shipped archive-budget semantics, so the install
    // vocabulary has ONE boundary shape.

    /// One declared table carrying exactly one application-owned column and, if
    /// given, a raw `retention` object (the refusal under test turns on the
    /// OBJECT's shape, so the fixture authors it verbatim).
    fn caps_table_json(name: &str, retention: Option<Value>) -> Value {
        let mut table = serde_json::json!({
            "name": name,
            "primaryKey": ["id"],
            "columns": [
                { "name": "id", "type": "TEXT", "nullable": false, "owner": "application" }
            ]
        });
        if let Some(retention) = retention {
            table["retention"] = retention;
        }
        table
    }

    /// A valid manifest whose `capabilities.data.tables` is exactly `tables`.
    fn caps_manifest_json(tables: Vec<Value>) -> Value {
        let mut value = declared_manifest_json();
        value["capabilities"]["data"]["tables"] = Value::Array(tables);
        value
    }

    /// `count` tables named `table_<i>`, each declaring `retention.maxRows`.
    fn caps_tables_with_max_rows(count: usize, max_rows: u64) -> Vec<Value> {
        (0..count)
            .map(|index| {
                caps_table_json(
                    &format!("table_{index}"),
                    Some(serde_json::json!({ "maxRows": max_rows })),
                )
            })
            .collect()
    }

    /// The three limits are the plan's values, and the two row limits are pinned
    /// against the runtime bounds they must not exceed. Deliberately TWO
    /// independent literals per pair: an alias could never fail this.
    #[test]
    fn declared_data_caps_are_the_plans_values() {
        assert_eq!(MAX_DECLARED_TABLES, 16);
        assert_eq!(MAX_DECLARED_ROWS_PER_TABLE, 10_000);
        assert_eq!(MAX_DECLARED_ROWS_PER_PACKAGE, 100_000);
        assert_eq!(
            MAX_DECLARED_ROWS_PER_TABLE,
            crate::infrastructure::application_data::lifecycle::DEFAULT_MAX_ROWS,
            "the per-table ceiling must be the bound every declared table receives at runtime"
        );
        assert_eq!(
            MAX_DECLARED_ROWS_PER_PACKAGE,
            crate::infrastructure::rtdb::store::RTDB_DEFAULT_MAX_ROWS as u64,
            "the per-package budget must not exceed the canonical store's own row cap"
        );
    }

    /// R-1.1 — exactly the cap installs and cap + 1 is refused, **built so the
    /// count is the only possible cause**: every table declares `maxRows: 100`,
    /// so the 17-table package's declared total is 1,700 — far under the row
    /// total. A count fixture built at the maximum per-table value would breach
    /// the total as well and would stay green with the count check deleted.
    #[test]
    fn a_package_at_the_table_cap_installs_and_one_more_is_refused() {
        let at_cap = caps_manifest_json(caps_tables_with_max_rows(MAX_DECLARED_TABLES, 100));
        assert!(
            parse_value(&at_cap).is_ok(),
            "exactly {MAX_DECLARED_TABLES} tables must install (the limit is inclusive)"
        );

        let expected_detail = "capabilities.data.tables declares 17 tables; an installed \
             application may declare at most 16 (the first table beyond the limit is \
             capabilities.data.tables[16] \"table_16\").";

        let over = caps_manifest_json(caps_tables_with_max_rows(MAX_DECLARED_TABLES + 1, 100));
        let error = parse_value(&over).expect_err("17 tables");
        assert_eq!(error.code, InstalledAppRefusalCode::ManifestInvalidField);
        assert_eq!(error.field.as_deref(), Some("capabilities.data.tables"));
        assert_eq!(error.detail, expected_detail);

        // The count runs BEFORE the row total, so a 17-table package whose
        // declared rows would also breach the total still sees the count message.
        let both = caps_manifest_json(caps_tables_with_max_rows(
            MAX_DECLARED_TABLES + 1,
            MAX_DECLARED_ROWS_PER_TABLE,
        ));
        let error = parse_value(&both).expect_err("both caps breached");
        assert_eq!(error.detail, expected_detail);
    }

    /// R-1.2 — exactly the ceiling installs and ceiling + 1 is refused. ONE
    /// table only, so the package total cannot fire.
    #[test]
    fn a_table_at_the_row_ceiling_installs_and_one_more_is_refused() {
        let at_cap = caps_manifest_json(vec![caps_table_json(
            "events",
            Some(serde_json::json!({ "maxRows": MAX_DECLARED_ROWS_PER_TABLE })),
        )]);
        assert!(
            parse_value(&at_cap).is_ok(),
            "exactly the ceiling must install (the limit is inclusive)"
        );

        let over = caps_manifest_json(vec![caps_table_json(
            "events",
            Some(serde_json::json!({ "maxRows": MAX_DECLARED_ROWS_PER_TABLE + 1 })),
        )]);
        let error = parse_value(&over).expect_err("one row over the ceiling");
        assert_eq!(error.code, InstalledAppRefusalCode::ManifestInvalidField);
        assert_eq!(
            error.field.as_deref(),
            Some("capabilities.data.tables[0].retention.maxRows")
        );
        assert_eq!(
            error.detail,
            "capabilities.data.tables[0] (\"events\") declares maxRows 10001; an installed \
             application may declare at most 10000 rows per table."
        );
    }

    /// R-3.1 — 10 tables × 10,000 = 100,000 installs; 11 × 10,000 = 110,000 is
    /// refused. Both are under the 16-table count, so the TOTAL is the only
    /// possible cause.
    #[test]
    fn a_package_at_the_row_total_installs_and_one_more_is_refused() {
        let at_cap = caps_manifest_json(caps_tables_with_max_rows(
            10,
            MAX_DECLARED_ROWS_PER_TABLE,
        ));
        assert!(
            parse_value(&at_cap).is_ok(),
            "exactly the total must install (the limit is inclusive)"
        );

        let over = caps_manifest_json(caps_tables_with_max_rows(
            11,
            MAX_DECLARED_ROWS_PER_TABLE,
        ));
        let error = parse_value(&over).expect_err("one table past the total");
        assert_eq!(error.code, InstalledAppRefusalCode::ManifestInvalidField);
        assert_eq!(error.field.as_deref(), Some("capabilities.data.tables"));
        assert_eq!(
            error.detail,
            "capabilities.data.tables declares a total of 110000 rows across 11 tables; an \
             installed application may declare at most 100000 rows in total (the running total \
             first exceeds the limit at capabilities.data.tables[10] \"table_10\")."
        );
    }

    /// R-3.2 — a PRESENT `retention` without an integer `maxRows` is refused in
    /// all three shapes (`"maxRows": null`, a `ttlDays`-only object, and `{}`),
    /// naming the exact path. Under `resolve_retention` each of them normalises
    /// the whole bound to idle, so the table would have no row bound at all.
    #[test]
    fn a_retention_object_without_an_integer_max_rows_is_refused() {
        for retention in [
            serde_json::json!({ "maxRows": null }),
            serde_json::json!({ "ttlDays": 30 }),
            serde_json::json!({}),
        ] {
            let value =
                caps_manifest_json(vec![caps_table_json("notes", Some(retention.clone()))]);
            let error = parse_value(&value).expect_err("a present retention must carry maxRows");
            assert_eq!(
                error.code,
                InstalledAppRefusalCode::ManifestInvalidField,
                "retention {retention} must be refused"
            );
            assert_eq!(
                error.field.as_deref(),
                Some("capabilities.data.tables[0].retention.maxRows")
            );
            assert_eq!(
                error.detail,
                "capabilities.data.tables[0] (\"notes\") declares a retention object without an \
                 integer maxRows; an installed application's tables must carry a row bound, so \
                 declare maxRows (at most 10000); \"maxRows\": null and a ttlDays-only retention \
                 are refused because either leaves the table with no row bound at all."
            );
        }
    }

    /// R-3.2's discriminator — a table that declares NO `retention` key at all
    /// still installs (it gets the per-table default). Without this control a
    /// rule that refused every package would pass the three refusals above.
    #[test]
    fn a_table_without_a_retention_key_installs_with_the_default_budget() {
        let value = caps_manifest_json(vec![caps_table_json("notes", None)]);
        let manifest = parse_value(&value).expect("no retention key is valid");
        let table = &manifest
            .capabilities
            .as_ref()
            .expect("declared")
            .data_tables()[0];
        assert!(table.retention.is_none());
        assert_eq!(declared_row_budget(table), MAX_DECLARED_ROWS_PER_TABLE);

        // The default arm also feeds the total: 10 defaulted tables are exactly
        // 100,000 (accepted) and 11 are refused, though no table declares a
        // `maxRows` at all.
        let defaulted = |count: usize| {
            caps_manifest_json(
                (0..count)
                    .map(|index| caps_table_json(&format!("table_{index}"), None))
                    .collect(),
            )
        };
        assert!(parse_value(&defaulted(10)).is_ok());
        let error = parse_value(&defaulted(11)).expect_err("defaults sum past the total");
        assert_eq!(error.code, InstalledAppRefusalCode::ManifestInvalidField);
        assert_eq!(error.field.as_deref(), Some("capabilities.data.tables"));
        assert!(
            error.detail.contains("a total of 110000 rows across 11 tables"),
            "the refusal names the total: {}",
            error.detail
        );
    }

    /// A declared `maxRows: 0` is a legal ceiling (the schema's `minimum: 0`), so
    /// it installs — the caps refuse only values ABOVE their limits.
    #[test]
    fn a_zero_row_retention_is_accepted() {
        let value = caps_manifest_json(vec![caps_table_json(
            "notes",
            Some(serde_json::json!({ "maxRows": 0 })),
        )]);
        let manifest = parse_value(&value).expect("zero is a legal ceiling");
        let table = &manifest
            .capabilities
            .as_ref()
            .expect("declared")
            .data_tables()[0];
        assert_eq!(declared_row_budget(table), 0);
    }

    // ── Rule 4-6: manifestVersion ──────────────────────────────────────────

    #[test]
    fn a_missing_manifest_version_is_manifest_invalid_field() {
        let mut value = valid_manifest_json();
        value.as_object_mut().expect("object").remove("manifestVersion");
        let error = parse_value(&value).expect_err("missing version");
        assert_eq!(error.code, InstalledAppRefusalCode::ManifestInvalidField);
        assert_eq!(error.field.as_deref(), Some("manifestVersion"));
    }

    #[test]
    fn a_string_manifest_version_is_manifest_invalid_field() {
        let mut value = valid_manifest_json();
        value["manifestVersion"] = serde_json::json!("1");
        assert_eq!(code_of(&value), InstalledAppRefusalCode::ManifestInvalidField);
    }

    #[test]
    fn a_fractional_manifest_version_is_manifest_invalid_field() {
        let mut value = valid_manifest_json();
        value["manifestVersion"] = serde_json::json!(1.5);
        assert_eq!(code_of(&value), InstalledAppRefusalCode::ManifestInvalidField);
    }

    #[test]
    fn a_manifest_version_beyond_the_accepted_set_is_unsupported() {
        // Spec #3504: the accepted set is `[1, 2, 3, 4]`, so version 5 — not
        // version 4 — is the unsupported one. Version 4 is the local-backend bump.
        let mut value = valid_manifest_json();
        value["manifestVersion"] = serde_json::json!(5);
        let error = parse_value(&value).expect_err("version 5");
        assert_eq!(error.code, InstalledAppRefusalCode::UnsupportedManifestVersion);
        assert_eq!(error.field.as_deref(), Some("manifestVersion"));
        assert!(error.detail.contains("manifestVersion 5"));
    }

    #[test]
    fn the_accepted_manifest_version_set_is_one_through_four() {
        assert_eq!(
            SUPPORTED_MANIFEST_VERSIONS,
            [1, 2, 3, 4],
            "the reader consults the accepted SET, newest last"
        );
        assert_eq!(
            CAPABILITY_MANIFEST_VERSION, 1,
            "capabilities.version stays 1: the capability contract is additive within a major"
        );
        assert_eq!(
            capability_keys_for(1),
            MANIFEST_CAPABILITIES_KEYS.to_vec(),
            "v1 defines exactly the shipped three capability keys"
        );
        let mut v2 = MANIFEST_CAPABILITIES_KEYS.to_vec();
        v2.push("orderActions");
        assert_eq!(
            capability_keys_for(2),
            v2,
            "v2 adds exactly one capability key: orderActions"
        );
        assert_eq!(
            capability_keys_for(3),
            v2,
            "v3 adds NO capability key — it extends the declaration ROW, not this object"
        );
        let mut v4 = v2.clone();
        v4.push("localBackend");
        assert_eq!(
            capability_keys_for(4),
            v4,
            "v4 adds exactly one capability key: localBackend"
        );
    }

    #[test]
    fn a_v3_row_carries_its_routing_key_and_a_v2_row_may_not() {
        // The v3 form: one row, routing to a real dispatch-table action.
        let mut routed = valid_order_row("notes.create");
        routed["hostAction"] = serde_json::json!("application_data_write");
        let mut value = v2_with_order_actions(serde_json::json!([routed.clone()]));
        value["manifestVersion"] = serde_json::json!(3);
        let manifest = parse_value(&value).expect("a v3 routed row installs");
        assert_eq!(manifest.manifest_version, 3);
        let rows = manifest
            .capabilities
            .as_ref()
            .expect("declared")
            .order_actions
            .as_ref()
            .expect("declared actions");
        assert_eq!(rows[0].host_action.as_deref(), Some("application_data_write"));

        // The canonical copy round-trips, and the v3 record carries the key.
        let encoded = serde_json::to_value(&manifest).expect("encode");
        assert_eq!(
            encoded["capabilities"]["orderActions"][0]["hostAction"],
            serde_json::json!("application_data_write")
        );
        let reparsed = parse_value(&encoded).expect("the canonical v3 copy re-parses");
        assert_eq!(reparsed, manifest);

        // The SAME row on a v2 manifest is an unknown field at the row key's path.
        let error = parse_value(&v2_with_order_actions(serde_json::json!([routed])))
            .expect_err("a v2 row may not carry the routing key");
        assert_eq!(error.code, InstalledAppRefusalCode::ManifestUnknownField);
        assert_eq!(
            error.field.as_deref(),
            Some("capabilities.orderActions[0].hostAction")
        );
        assert!(
            error.detail.contains("manifestVersion 2 "),
            "the detail names the DECLARED version: {}",
            error.detail
        );
    }

    #[test]
    fn a_v3_row_naming_an_undispatchable_host_action_is_an_invalid_field() {
        for host_action in ["", "installed_app_invoke", "notes.create"] {
            let mut row = valid_order_row("notes.create");
            row["hostAction"] = serde_json::json!(host_action);
            let mut value = v2_with_order_actions(serde_json::json!([row]));
            value["manifestVersion"] = serde_json::json!(3);
            let error = parse_value(&value).expect_err("an unroutable host action is refused");
            assert_eq!(error.code, InstalledAppRefusalCode::ManifestInvalidField);
            assert_eq!(
                error.field.as_deref(),
                Some("capabilities.orderActions[0].hostAction"),
                "{host_action:?} must be refused at the routing key's path"
            );
        }
    }

    #[test]
    fn a_v3_manifest_without_order_actions_still_parses() {
        let mut value = valid_manifest_json();
        value["manifestVersion"] = serde_json::json!(3);
        let manifest = parse_value(&value).expect("a v3 manifest is accepted");
        assert_eq!(manifest.manifest_version, 3);
        assert_eq!(manifest.capabilities, None);
    }

    #[test]
    fn a_version_two_manifest_without_order_actions_still_parses() {
        // D-9's forward direction: bumping the manifestVersion alone is legal.
        let mut value = valid_manifest_json();
        value["manifestVersion"] = serde_json::json!(2);
        let manifest = parse_value(&value).expect("a v2 manifest is accepted");
        assert_eq!(manifest.manifest_version, 2);
        assert_eq!(manifest.capabilities, None);
    }

    // ── id ─────────────────────────────────────────────────────────────────

    #[test]
    fn the_id_pattern_accepts_dashed_ids_and_refuses_dots() {
        for id in [
            "a",
            "a1",
            "qa3147-sample",
            "com-example-app-tool",
            "9lives",
            // A trailing dash IS legal under the pattern (`[a-z0-9][a-z0-9-]*`
            // allows it); kept here as the documented positive so nobody
            // "tightens" the rule into a behaviour change.
            "trailing-dash-",
        ] {
            assert!(is_valid_app_id(id), "{id} should be valid");
        }

        // A dot is REFUSED — the id becomes part of the window label
        // (`installed-<id>`) and Tauri's label charset excludes `.`. Round 1
        // admitted these and the guide's own `com.example.my-app` example then
        // installed but could never be opened; this is the reddening pin for
        // that narrowing.
        for dotted in [
            "com.example.app",
            "com.example-app.tool",
            "dev.example.tools",
            ".leading-dot",
            "trailing-dot.",
            "double..dot",
        ] {
            assert!(!is_valid_app_id(dotted), "{dotted:?} must NOT be a valid id");
        }
    }

    #[test]
    fn the_id_pattern_rejects_every_malformed_shape() {
        for id in [
            "",
            "-leading-dash",
            "Upper",
            "has space",
            "has_underscore",
            ".leading-dot",
            "trailing-dot.",
            "double..dot",
            "slash/inside",
            "colon:inside",
        ] {
            assert!(!is_valid_app_id(id), "{id:?} should be invalid");
        }
    }

    #[test]
    fn an_id_is_capped_at_96_characters() {
        let ok = "a".repeat(MAX_APP_ID_CHARS);
        assert!(is_valid_app_id(&ok), "exactly 96 chars is allowed");
        let too_long = "a".repeat(MAX_APP_ID_CHARS + 1);
        assert!(!is_valid_app_id(&too_long), "97 chars is refused");
        assert_eq!(MAX_APP_ID_CHARS, 96);
    }

    #[test]
    fn every_built_in_id_is_reserved() {
        for id in RESERVED_APP_IDS {
            assert!(is_reserved_app_id(id), "{id} must be reserved");
        }
        assert_eq!(RESERVED_APP_IDS.len(), 7);
        // The exact set the frontend pin asserts.
        assert_eq!(
            RESERVED_APP_IDS,
            [
                "wireframe",
                "terminal",
                "mission-monitor",
                "database-client",
                "theming",
                "settings",
                "dev-mode"
            ]
        );
    }

    #[test]
    fn a_reserved_id_is_refused_with_id_reserved() {
        for built_in in RESERVED_APP_IDS {
            let mut value = valid_manifest_json();
            value["id"] = serde_json::json!(built_in);
            let error = parse_value(&value).expect_err("reserved id");
            assert_eq!(
                error.code,
                InstalledAppRefusalCode::IdReserved,
                "{built_in} must be id_reserved"
            );
            assert_eq!(error.field.as_deref(), Some("id"));
        }
    }

    #[test]
    fn an_invalid_id_is_refused_with_id_invalid() {
        let mut value = valid_manifest_json();
        value["id"] = serde_json::json!("QA3147-Upper");
        let error = parse_value(&value).expect_err("bad id");
        assert_eq!(error.code, InstalledAppRefusalCode::IdInvalid);
        assert_eq!(error.field.as_deref(), Some("id"));

        // The narrowed charset: a dotted id is `id_invalid` — the product-side
        // redden control for ST-7 (a dotted id must be refused at parse, never
        // installed and then stranded at window-open time).
        value["id"] = serde_json::json!("com.example.notes");
        let error = parse_value(&value).expect_err("dotted id");
        assert_eq!(error.code, InstalledAppRefusalCode::IdInvalid);
        assert_eq!(error.field.as_deref(), Some("id"));
        assert!(
            error.detail.contains("^[a-z0-9][a-z0-9-]*$"),
            "the detail must name the narrowed pattern: {}",
            error.detail
        );
        assert!(
            !error.detail.contains("\\."),
            "the detail must no longer advertise a dot: {}",
            error.detail
        );
    }

    // ── displayName ────────────────────────────────────────────────────────

    #[test]
    fn display_name_is_bounded_to_1_through_64_characters() {
        let mut value = valid_manifest_json();
        value["displayName"] = serde_json::json!("x");
        assert!(parse_value(&value).is_ok(), "1 char is allowed");

        value["displayName"] = serde_json::json!("x".repeat(MAX_DISPLAY_NAME_CHARS));
        assert!(parse_value(&value).is_ok(), "64 chars is allowed");

        value["displayName"] = serde_json::json!("x".repeat(MAX_DISPLAY_NAME_CHARS + 1));
        let error = parse_value(&value).expect_err("65 chars");
        assert_eq!(error.code, InstalledAppRefusalCode::ManifestInvalidField);

        value["displayName"] = serde_json::json!("");
        assert!(parse_value(&value).is_err(), "empty is refused");
    }

    #[test]
    fn a_non_string_display_name_is_refused() {
        let mut value = valid_manifest_json();
        value["displayName"] = serde_json::json!(42);
        assert_eq!(code_of(&value), InstalledAppRefusalCode::ManifestInvalidField);
    }

    // ── version ────────────────────────────────────────────────────────────

    #[test]
    fn semver_versions_are_accepted_including_pre_release_and_build() {
        for version in ["0.0.1", "1.2.3", "1.0.0-alpha.1", "2.0.0-rc.1+build.5"] {
            let mut value = valid_manifest_json();
            value["version"] = serde_json::json!(version);
            assert!(parse_value(&value).is_ok(), "{version} must be accepted");
        }
    }

    #[test]
    fn a_non_semver_or_v_prefixed_version_is_version_invalid() {
        for version in ["1.0", "v1.0.0", "1", "1.0.0.0", "latest", ""] {
            let mut value = valid_manifest_json();
            value["version"] = serde_json::json!(version);
            let error = parse_value(&value).expect_err("bad version");
            assert_eq!(
                error.code,
                InstalledAppRefusalCode::VersionInvalid,
                "{version} must be version_invalid"
            );
            assert_eq!(error.field.as_deref(), Some("version"));
        }
    }

    // ── entry ──────────────────────────────────────────────────────────────

    #[test]
    fn entry_paths_accept_nested_relative_posix_paths() {
        assert!(validate_entry_path("index.html", ENTRY_DOCUMENT_EXTENSION).is_ok());
        assert!(validate_entry_path("ui/index.html", ENTRY_DOCUMENT_EXTENSION).is_ok());
        assert!(validate_entry_path("a/b/c/main.js", ENTRY_MODULE_EXTENSION).is_ok());
    }

    #[test]
    fn entry_paths_reject_absolute_parent_drive_unc_and_empty_segments() {
        let cases = [
            ("/index.html", "absolute"),
            ("../index.html", "parent"),
            ("ui/../../index.html", "parent"),
            ("C:/index.html", "drive"),
            ("ui\\index.html", "backslash"),
            ("ui//index.html", "empty segment"),
            ("", "empty"),
        ];
        for (path, label) in cases {
            assert!(
                validate_entry_path(path, ENTRY_DOCUMENT_EXTENSION).is_err(),
                "{label} path {path:?} must be refused"
            );
        }
    }

    #[test]
    fn entry_extensions_are_enforced() {
        assert!(validate_entry_path("index.htm", ENTRY_DOCUMENT_EXTENSION).is_err());
        assert!(validate_entry_path("index.html", ENTRY_MODULE_EXTENSION).is_err());
        assert!(validate_entry_path("main.js", ENTRY_DOCUMENT_EXTENSION).is_err());
    }

    #[test]
    fn a_bad_entry_document_is_entry_invalid() {
        let mut value = valid_manifest_json();
        value["entry"] = serde_json::json!({ "document": "../escape.html", "module": "main.js" });
        let error = parse_value(&value).expect_err("bad document");
        assert_eq!(error.code, InstalledAppRefusalCode::EntryInvalid);
        assert_eq!(error.field.as_deref(), Some("entry.document"));
    }

    #[test]
    fn a_bad_entry_module_is_entry_invalid() {
        let mut value = valid_manifest_json();
        value["entry"] = serde_json::json!({ "document": "index.html", "module": "main.mjs" });
        let error = parse_value(&value).expect_err("bad module");
        assert_eq!(error.code, InstalledAppRefusalCode::EntryInvalid);
        assert_eq!(error.field.as_deref(), Some("entry.module"));
    }

    #[test]
    fn a_missing_entry_is_manifest_invalid_field() {
        let mut value = valid_manifest_json();
        value.as_object_mut().expect("object").remove("entry");
        let error = parse_value(&value).expect_err("missing entry");
        assert_eq!(error.code, InstalledAppRefusalCode::ManifestInvalidField);
        assert_eq!(error.field.as_deref(), Some("entry"));
    }

    #[test]
    fn a_missing_engines_object_is_manifest_invalid_field() {
        let mut value = valid_manifest_json();
        value.as_object_mut().expect("object").remove("engines");
        let error = parse_value(&value).expect_err("missing engines");
        assert_eq!(error.code, InstalledAppRefusalCode::ManifestInvalidField);
        assert_eq!(error.field.as_deref(), Some("engines"));
    }

    // ── engines range: the TWO families stay distinct ──────────────────────

    #[test]
    fn a_star_or_empty_or_unparseable_range_is_engines_range_invalid() {
        for range in ["*", "", "   ", "not-a-range", ">=", "garbage &&&"] {
            let error = check_engines_range(range).expect_err("bad range");
            assert_eq!(
                error.code,
                InstalledAppRefusalCode::EnginesRangeInvalid,
                "{range:?} must be engines_range_invalid, NOT host_incompatible"
            );
            assert_eq!(error.field.as_deref(), Some("engines.fredo"));
        }
    }

    #[test]
    fn a_well_formed_range_excluding_the_host_is_host_incompatible() {
        let host = semver::Version::parse(HOST_FREDO_VERSION).expect("host version");
        let exclusive = format!(">={}.0.0", host.major + 1);
        let error = check_engines_range(&exclusive).expect_err("excludes host");
        assert_eq!(
            error.code,
            InstalledAppRefusalCode::HostIncompatible,
            "a well-formed range that excludes the host is host_incompatible"
        );
        assert_eq!(error.field.as_deref(), Some("engines.fredo"));
        assert!(error.detail.contains(&exclusive));
    }

    #[test]
    fn a_range_including_the_host_is_accepted() {
        let host = semver::Version::parse(HOST_FREDO_VERSION).expect("host version");
        for range in [
            ">=0.0.0".to_string(),
            format!("^{}.{}.{}", host.major, host.minor, host.patch),
            format!(">={}.0.0", host.major),
            format!("={}", host),
        ] {
            assert!(
                check_engines_range(&range).is_ok(),
                "{range} must include the running host"
            );
        }
    }

    #[test]
    fn the_two_range_families_never_collapse() {
        // A malformed range must NEVER report host_incompatible, and a valid
        // excluding range must NEVER report engines_range_invalid.
        assert_eq!(
            check_engines_range("*").expect_err("star").code,
            InstalledAppRefusalCode::EnginesRangeInvalid
        );
        assert_eq!(
            check_engines_range(">=999.0.0").expect_err("future").code,
            InstalledAppRefusalCode::HostIncompatible
        );
    }

    // ── description ────────────────────────────────────────────────────────

    #[test]
    fn description_is_capped_at_280_characters() {
        let mut value = valid_manifest_json();
        value["description"] = serde_json::json!("x".repeat(MAX_DESCRIPTION_CHARS));
        assert!(parse_value(&value).is_ok(), "280 chars is allowed");

        value["description"] = serde_json::json!("x".repeat(MAX_DESCRIPTION_CHARS + 1));
        let error = parse_value(&value).expect_err("281 chars");
        assert_eq!(error.code, InstalledAppRefusalCode::ManifestInvalidField);
        assert_eq!(error.field.as_deref(), Some("description"));
    }

    #[test]
    fn a_non_string_description_is_refused() {
        let mut value = valid_manifest_json();
        value["description"] = serde_json::json!({ "text": "nope" });
        assert_eq!(code_of(&value), InstalledAppRefusalCode::ManifestInvalidField);
    }

    // ── capabilities.orderActions (Spec #3291, D-9/D-10) ───────────────────

    /// A valid `manifestVersion: 2` manifest declaring `rows`.
    fn v2_with_order_actions(rows: Value) -> Value {
        let mut value = valid_manifest_json();
        value["manifestVersion"] = serde_json::json!(2);
        value["capabilities"] = serde_json::json!({ "version": 1, "orderActions": rows });
        value
    }

    fn valid_order_row(id: &str) -> Value {
        serde_json::json!({
            "id": id,
            "label": "Create note",
            "description": "Create a note with the given text.",
            "risk": "changing",
            "undoable": true,
            "args": [{ "name": "text", "type": "string", "required": true }]
        })
    }

    fn order_row_refusal(rows: Value) -> InstalledAppError {
        parse_value(&v2_with_order_actions(rows)).expect_err("expected a refusal")
    }

    #[test]
    fn a_v2_package_declares_its_order_actions_in_declaration_order() {
        let value = v2_with_order_actions(serde_json::json!([
            valid_order_row("notes.create"),
            {
                "id": "notes.purge",
                "label": "Purge all notes",
                "description": "Delete every note irreversibly.",
                "risk": "destructive",
                "undoable": false,
                "consequence": "Every note is deleted as soon as you confirm; this cannot be undone.",
                "args": []
            }
        ]));
        let manifest = parse_value(&value).expect("a valid v2 declaration installs");
        assert_eq!(manifest.manifest_version, 2);
        let capabilities = manifest.capabilities.as_ref().expect("declared");
        assert_eq!(
            capabilities.version, 1,
            "capabilities.version stays 1 on a v2 manifest"
        );
        let rows = capabilities.order_actions.as_ref().expect("declared actions");
        assert_eq!(
            rows.iter().map(|row| row.id.as_str()).collect::<Vec<_>>(),
            ["notes.create", "notes.purge"],
            "rows keep DECLARATION order"
        );

        // The canonical copy round-trips through serde unchanged.
        let encoded = serde_json::to_value(&manifest).expect("encode");
        let reparsed = parse_value(&encoded).expect("reparse");
        assert_eq!(reparsed, manifest);
        assert_eq!(
            encoded["capabilities"]["orderActions"][1]["consequence"],
            serde_json::json!(
                "Every note is deleted as soon as you confirm; this cannot be undone."
            )
        );
    }

    #[test]
    fn an_order_row_with_an_unknown_risk_is_refused_at_its_path() {
        let mut row = valid_order_row("notes.mystery");
        row["risk"] = serde_json::json!("unknown");
        let error = order_row_refusal(serde_json::json!([row]));
        assert_eq!(error.code, InstalledAppRefusalCode::ManifestInvalidField);
        assert_eq!(error.field.as_deref(), Some("capabilities.orderActions[0].risk"));
    }

    #[test]
    fn an_order_row_refusal_names_the_index_and_the_field() {
        let mut row = valid_order_row("notes.create");
        row["undoable"] = serde_json::json!(false);
        let error = order_row_refusal(serde_json::json!([valid_order_row("notes.list"), row]));
        assert_eq!(error.code, InstalledAppRefusalCode::ManifestInvalidField);
        assert_eq!(
            error.field.as_deref(),
            Some("capabilities.orderActions[1].consequence"),
            "an irreversible changing row without a consequence is refused at index 1"
        );
    }

    #[test]
    fn a_duplicate_order_action_id_is_refused_at_the_second_index() {
        let error = order_row_refusal(serde_json::json!([
            valid_order_row("notes.create"),
            valid_order_row("notes.create")
        ]));
        assert_eq!(error.code, InstalledAppRefusalCode::ManifestInvalidField);
        assert_eq!(error.field.as_deref(), Some("capabilities.orderActions[1].id"));
    }

    #[test]
    fn a_version_one_manifest_carrying_order_actions_names_the_declared_version() {
        // UIX-1 / QA-0: the category sentence is frozen and stays TRUE only
        // because the detail names the version the package DECLARED. Interpolating
        // the accepted set would assert `orderActions` is legal at v1.
        let mut value = valid_manifest_json();
        value["manifestVersion"] = serde_json::json!(1);
        value["capabilities"] =
            serde_json::json!({ "version": 1, "orderActions": [valid_order_row("notes.create")] });
        let error = parse_value(&value).expect_err("a v1 manifest cannot declare order actions");
        assert_eq!(error.code, InstalledAppRefusalCode::ManifestUnknownField);
        assert_eq!(error.field.as_deref(), Some("capabilities.orderActions"));
        assert!(
            error.detail.contains("manifestVersion 1 "),
            "the detail must name the DECLARED version: {}",
            error.detail
        );
        assert!(
            !error.detail.contains("[1, 2]") && !error.detail.contains("manifestVersion 1 or 2"),
            "the detail must never interpolate the accepted set: {}",
            error.detail
        );
    }

    #[test]
    fn a_version_one_manifest_without_order_actions_still_parses() {
        // D-9's regression direction: every already-installed package keeps
        // installing and re-reading.
        let mut value = valid_manifest_json();
        value["capabilities"] = serde_json::json!({ "version": 1 });
        let manifest = parse_value(&value).expect("a v1 package still installs");
        let capabilities = manifest.capabilities.expect("declared");
        assert_eq!(capabilities.order_actions, None);
    }

    #[test]
    fn an_empty_order_actions_array_is_a_legal_empty_declaration() {
        let manifest = parse_value(&v2_with_order_actions(serde_json::json!([])))
            .expect("an empty declared list is legal");
        let capabilities = manifest.capabilities.expect("declared");
        assert_eq!(
            capabilities.order_actions,
            Some(Vec::new()),
            "an empty declared list is zero declared actions, never an error"
        );
    }

    #[test]
    fn the_frozen_refusal_vocabulary_gains_no_code() {
        assert_eq!(
            InstalledAppRefusalCode::ALL.len(),
            22,
            "the order-action rules reuse manifest_invalid_field / manifest_unknown_field"
        );
    }

    // ── Precedence ─────────────────────────────────────────────────────────

    #[test]
    fn a_malformed_document_wins_over_an_unknown_key() {
        // Unparseable JSON cannot be scanned for keys at all.
        assert_eq!(
            parse_manifest(b"{\"bogus\": 1,").expect_err("bad json").code,
            InstalledAppRefusalCode::ManifestMalformed
        );
    }

    #[test]
    fn an_unknown_key_wins_over_a_bad_id() {
        let mut value = valid_manifest_json();
        value["id"] = serde_json::json!("BAD");
        value
            .as_object_mut()
            .expect("object")
            .insert("extra".into(), serde_json::json!(true));
        assert_eq!(
            code_of(&value),
            InstalledAppRefusalCode::ManifestUnknownField,
            "the closed-schema refusal is reported before field rules"
        );
    }

    #[test]
    fn an_unsupported_version_wins_over_a_bad_entry() {
        let mut value = valid_manifest_json();
        value["manifestVersion"] = serde_json::json!(99);
        value["entry"] = serde_json::json!({ "document": "../x.html", "module": "m.js" });
        assert_eq!(
            code_of(&value),
            InstalledAppRefusalCode::UnsupportedManifestVersion
        );
    }

    #[test]
    fn the_manifest_serializes_camel_case() {
        let manifest = parse_value(&valid_manifest_json()).expect("valid");
        let encoded = serde_json::to_value(&manifest).expect("encode");
        for key in ["manifestVersion", "id", "displayName", "version", "engines", "entry"] {
            assert!(encoded.get(key).is_some(), "{key} must be camelCase on the wire");
        }
        for snake in ["manifest_version", "display_name"] {
            assert!(
                encoded.get(snake).is_none(),
                "{snake} must never appear on the wire"
            );
        }
    }
}

/// The published manifest schema (Spec #3145, ST-2).
///
/// The schema an author reads is GENERATED FROM THE PARSER — every key set,
/// length cap, pattern, const and enum below is one of this module's constants
/// (or the capability vocabulary's, or the declaration model's), never a
/// retyped copy. `schema_matches_the_committed_artifact` is the drift gate
/// (G-480): it regenerates the text IN MEMORY and compares it to the committed
/// `packages/fredo-authoring/schema/fredo-app.schema.json`, so mutating a rule
/// here alone reddens, and mutating the committed file alone reddens.
///
/// The generator is deliberately NOT a lifecycle hook: `write_the_committed_schema`
/// is `#[ignore]`d and only runs when a human/agent asks for it
/// (`cargo test write_the_committed_schema -- --ignored`). Nothing regenerates
/// the artifact implicitly, or the gate would compare a fresh generation with
/// itself and could never fail.
#[cfg(test)]
mod schema_artifact {
    use super::order_actions::{
        INSTALLED_ORDER_ARGUMENT_TYPES, INSTALLED_ORDER_RISKS,
        MANIFEST_ORDER_ACTION_ARGUMENT_KEYS, MANIFEST_ORDER_ACTION_HOST_ACTION_KEY,
        MANIFEST_ORDER_ACTION_REQUIRED_KEYS,
    };
    use super::*;
    use crate::infrastructure::application_data::declaration::{ColumnOwner, DeclaredColumnType};
    use serde_json::{json, Value};
    use std::path::PathBuf;

    /// The committed artifact, relative to the crate root
    /// (`apps/tauri/src-tauri` → the repository root is three levels up).
    fn schema_path() -> PathBuf {
        PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("..")
            .join("..")
            .join("..")
            .join("packages")
            .join("fredo-authoring")
            .join("schema")
            .join("fredo-app.schema.json")
    }

    /// The declared column types, in their wire spelling (UPPERCASE).
    fn column_type_names() -> Vec<&'static str> {
        [
            DeclaredColumnType::Text,
            DeclaredColumnType::Integer,
            DeclaredColumnType::Real,
            DeclaredColumnType::Boolean,
            DeclaredColumnType::Json,
        ]
        .iter()
        .map(|column_type| column_type.as_str())
        .collect()
    }

    /// The declared column owners, exactly as their serde tag serializes them.
    fn column_owner_names() -> Vec<Value> {
        [ColumnOwner::Backend, ColumnOwner::Application]
            .iter()
            .map(|owner| serde_json::to_value(owner).expect("a column owner serializes"))
            .collect()
    }

    /// The declared HIGH-RISK capability ids, in the closed vocabulary's order.
    ///
    /// `high-risk.local-backend` is EXCLUDED (Spec #3504): its ONE declaration
    /// route is `capabilities.localBackend`, and `read_high_risk` refuses it in
    /// the `highRisk` array — so the schema's `highRisk` enum must not admit it.
    fn high_risk_ids() -> Vec<&'static str> {
        CapabilityId::ALL
            .iter()
            .filter(|id| id.is_high_risk() && **id != CapabilityId::HighRiskLocalBackend)
            .map(|id| id.as_str())
            .collect()
    }

    /// The host actions a row's `hostAction` may name, in the dispatch table's
    /// order — the parser's own vocabulary (`order_actions::DISPATCH_TABLE`), so
    /// the schema, the validator and the kit publish ONE set (G-494).
    fn dispatch_action_names() -> Vec<&'static str> {
        super::order_actions::dispatchable_host_actions()
    }

    /// The accepted versions that do NOT define the row's routing key — the
    /// `if` of the version-conditional rule, derived from the accepted set.
    fn versions_without_host_action() -> Vec<u32> {
        SUPPORTED_MANIFEST_VERSIONS
            .iter()
            .copied()
            .filter(|version| {
                *version < super::order_actions::MANIFEST_ORDER_ACTION_HOST_ACTION_MIN_VERSION
            })
            .collect()
    }

    /// Build the schema text from the parser's own constants. Pure and
    /// deterministic: serde_json's map is ordered, so the serialized text is a
    /// function of these constants alone.
    pub fn generate_manifest_schema() -> String {
        let schema = json!({
            "$schema": "https://json-schema.org/draft/2020-12/schema",
            "$id": "https://fredo.dev/schemas/fredo-app-1.json",
            "title": format!(
                "Fredo application manifest (manifestVersion {})",
                supported_manifest_versions_clause()
            ),
            "description": concat!(
                "The manifest a Fredo compatibility package carries at its archive root as ",
                "fredo-app.json. GENERATED from the Rust parser's own constants ",
                "(applications/installed_apps/manifest.rs, order_actions.rs and dispatch.rs) — never ",
                "edit it by hand. ",
                "`additionalProperties` is false at every object level: an unknown key is refused, ",
                "because a declaration this build does not read must never look accepted. ",
                "`manifestVersion: 2` adds exactly one capability key, `capabilities.orderActions` ",
                "(the declared order surface); a version-1 manifest carrying it is refused as an ",
                "unknown field, and every version-1 package keeps installing. ",
                "`manifestVersion: 3` adds exactly one ROW key inside that block, ",
                "`capabilities.orderActions[i].hostAction` — the host action the declared action ",
                "relays to; a version-2 row carrying it is refused as an unknown field, and a ",
                "version-3 row may omit it (the action is then app-local). ",
                "`manifestVersion: 4` adds exactly one capability key, `capabilities.localBackend` ",
                "— the package-relative entry of the application's local backend; a version-1 to ",
                "version-3 manifest carrying it is refused as an unknown field. ",
                "NOT EXPRESSIBLE in JSON Schema and performed by `fredo-app check` in code: (1) ",
                "whether engines.fredo's semver RANGE admits the running Fredo (the two failure ",
                "families are distinct: a malformed range is engines_range_invalid, a well-formed ",
                "range that excludes the host is host_incompatible); (2) the entry.* path rules ",
                "(relative POSIX, no '..', no absolute/drive/scheme form, the documented ",
                "extensions); (3) the declared table model (unique table and column names, a ",
                "primary key naming declared columns); ",
                "(4) entry_missing, which depends on the files actually packed; ",
                "(5) the declared-data row total — the sum of every table's declared row ",
                "budget (its retention.maxRows, or the per-table default for a table that ",
                "declares no retention object) — which JSON Schema cannot express; ",
                "(6) the per-table default row budget itself; ",
                "(7) the uniqueness of an action id within the package and of an argument name ",
                "within a row, and the blank/whitespace-only forms of those names. ",
                "`capabilities` is optional and its absence means ZERO ",
                "declared reach — never 'everything except a deny list'."
            ),
            "type": "object",
            "additionalProperties": false,
            "required": ["manifestVersion", "id", "displayName", "version", "engines", "entry"],
            "properties": {
                "manifestVersion": {
                    "type": "integer",
                    "enum": SUPPORTED_MANIFEST_VERSIONS,
                    "description": concat!(
                        "The manifest schemas this build reads, newest last. Version 2 adds ",
                        "exactly one capability key — capabilities.orderActions — and version 3 ",
                        "adds exactly one ROW key inside it, capabilities.orderActions[i].hostAction ",
                        "(the declared action's routing target; a version-2 row carrying it is an ",
                        "unknown field). Version 4 adds exactly one capability key, ",
                        "capabilities.localBackend (the application's local backend; a version-1 ",
                        "to version-3 manifest carrying it is an unknown field). All keep ",
                        "capabilities.version at 1 (the capability contract is additive within ",
                        "a major)."
                    )
                },
                "id": {
                    "type": "string",
                    "pattern": "^[a-z0-9][a-z0-9-]*$",
                    "maxLength": MAX_APP_ID_CHARS,
                    "not": { "enum": RESERVED_APP_IDS },
                    "description": concat!(
                        "Lowercase letters, digits and hyphens, starting with a letter or digit; ",
                        "no dots; at most 96 characters. The id becomes part of your window's ",
                        "label, so its charset is Tauri's label charset. The seven built-in ",
                        "application ids are refused (id_reserved)."
                    )
                },
                "displayName": {
                    "type": "string",
                    "minLength": 1,
                    "maxLength": MAX_DISPLAY_NAME_CHARS,
                    "description": "The displayed name of the application."
                },
                "version": {
                    "type": "string",
                    "pattern": "^(0|[1-9]\\d*)\\.(0|[1-9]\\d*)\\.(0|[1-9]\\d*)(-[0-9A-Za-z.-]+)?(\\+[0-9A-Za-z.-]+)?$",
                    "description": "SemVer 2.0.0, with no \"v\" prefix."
                },
                "engines": { "$ref": "#/$defs/engines" },
                "entry": { "$ref": "#/$defs/entry" },
                "description": {
                    "type": "string",
                    "maxLength": MAX_DESCRIPTION_CHARS,
                    "description": concat!(
                        "Optional. Omit the key when you have nothing to say — an unset optional ",
                        "is an absent key, never null."
                    )
                },
                "capabilities": { "$ref": "#/$defs/capabilities" }
            },
            // The VERSION-CONDITIONAL half of the routing key. JSON Schema cannot
            // compare a row against an ancestor's `manifestVersion`, so the rule is
            // published at the root as an if/then over the declared version: every
            // version that does NOT define `hostAction` forbids the key on every
            // declared row (the parser refuses it as an unknown field there).
            "allOf": [{
                "if": {
                    "properties": {
                        "manifestVersion": { "enum": versions_without_host_action() }
                    },
                    "required": ["manifestVersion"]
                },
                "then": {
                    "properties": {
                        "capabilities": {
                            "properties": {
                                "orderActions": {
                                    "items": { "not": { "required": [MANIFEST_ORDER_ACTION_HOST_ACTION_KEY] } }
                                }
                            }
                        }
                    },
                    "description": concat!(
                        "Before manifestVersion 3 a declaration row carries no routing key: the key ",
                        "is refused as an unknown field at ",
                        "capabilities.orderActions[i].hostAction."
                    )
                }
            }],
            "$defs": {
                "engines": {
                    "type": "object",
                    "additionalProperties": false,
                    "required": MANIFEST_ENGINES_KEYS,
                    "properties": {
                        "fredo": {
                            "type": "string",
                            "minLength": 1,
                            "description": concat!(
                                "A semver RANGE such as \">=0.1.0\" naming the Fredo versions the ",
                                "package accepts. \"*\" and an empty string are refused ",
                                "(engines_range_invalid); a well-formed range that excludes the ",
                                "running Fredo is host_incompatible."
                            )
                        }
                    }
                },
                "entry": {
                    "type": "object",
                    "additionalProperties": false,
                    "required": MANIFEST_ENTRY_KEYS,
                    "properties": {
                        "document": {
                            "type": "string",
                            "minLength": 1,
                            "description": concat!(
                                "Relative POSIX path to the package's HTML document (must end with ",
                                "'.html'); the host serves it with the bootstrap, the theme and the ",
                                "root element already injected."
                            )
                        },
                        "module": {
                            "type": "string",
                            "minLength": 1,
                            "description": concat!(
                                "Relative POSIX path to the package's ES module (must end with ",
                                "'.js') exporting mount(ctx). Import companions relatively — a bare ",
                                "specifier never resolves in an installed application's document."
                            )
                        }
                    }
                },
                "retention": {
                    "type": "object",
                    "additionalProperties": false,
                    "required": ["maxRows"],
                    "properties": {
                        "maxRows": {
                            "type": "integer",
                            "minimum": 0,
                            "maximum": MAX_DECLARED_ROWS_PER_TABLE
                        },
                        "ttlDays": { "type": "integer", "minimum": 0 }
                    },
                    "description": format!(
                        "A table's row bound. maxRows is REQUIRED when this object is present, \
                         because a declaration whose maxRows is absent or null leaves the table \
                         with no row bound at all (\"maxRows\": null and a ttlDays-only retention \
                         are both refused). At most {MAX_DECLARED_ROWS_PER_TABLE} (declaring \
                         exactly {MAX_DECLARED_ROWS_PER_TABLE} is allowed; {} is refused).",
                        MAX_DECLARED_ROWS_PER_TABLE + 1
                    )
                },
                "column": {
                    "type": "object",
                    "additionalProperties": false,
                    "required": ["name", "type", "owner"],
                    "properties": {
                        "name": { "type": "string", "minLength": 1 },
                        "type": { "enum": column_type_names() },
                        "nullable": { "type": "boolean" },
                        "owner": { "enum": column_owner_names() }
                    }
                },
                "table": {
                    "type": "object",
                    "additionalProperties": false,
                    "required": ["name", "primaryKey", "columns"],
                    "properties": {
                        "name": { "type": "string", "minLength": 1 },
                        "primaryKey": {
                            "type": "array",
                            "items": { "type": "string", "minLength": 1 },
                            "minItems": 1
                        },
                        "columns": {
                            "type": "array",
                            "items": { "$ref": "#/$defs/column" },
                            "minItems": 1
                        },
                        "retention": { "$ref": "#/$defs/retention" }
                    },
                    "description": concat!(
                        "One table the application declares for ITSELF. `source` is deliberately ",
                        "absent: a declared source projection would read Fredo's canonical tables ",
                        "(your own sessions and tool activity), which an installed application may ",
                        "never declare."
                    )
                },
                "capabilities": {
                    "type": "object",
                    "additionalProperties": false,
                    "required": ["version"],
                    "properties": {
                        "version": {
                            "type": "integer",
                            "const": CAPABILITY_MANIFEST_VERSION,
                            "description": concat!(
                                "The capability-contract major. It is versioned separately from ",
                                "manifestVersion and is additive within a major."
                            )
                        },
                        "data": {
                            "type": "object",
                            "additionalProperties": false,
                            "required": ["tables"],
                            "properties": {
                                "tables": {
                                    "type": "array",
                                    "items": { "$ref": "#/$defs/table" },
                                    "maxItems": MAX_DECLARED_TABLES,
                                    "description": format!(
                                        "The tables the application declares. Presence of \
                                         capabilities.data declares the data.tables capability; \
                                         declare an empty list when the application writes to no \
                                         table. At most {MAX_DECLARED_TABLES} tables (declaring \
                                         exactly {MAX_DECLARED_TABLES} is allowed; {} is \
                                         refused). The declared row budget — see \
                                         x-fredo-data-caps — may total at most \
                                         {MAX_DECLARED_ROWS_PER_PACKAGE} rows.",
                                        MAX_DECLARED_TABLES + 1
                                    )
                                }
                            }
                        },
                        "highRisk": {
                            "type": "array",
                            "items": { "enum": high_risk_ids() },
                            "uniqueItems": true,
                            "description": concat!(
                                "The consent-gated capability ids this package asks to use. Each ",
                                "one needs a per-application user consent before its first use."
                            )
                        },
                        "orderActions": {
                            "type": "array",
                            "items": { "$ref": "#/$defs/orderAction" },
                            "description": concat!(
                                "The order actions this package DECLARES — the reach an assistant ",
                                "may be offered, each with its risk attached. Legal at ",
                                "manifestVersion 2 and later: a version-1 manifest carrying this key ",
                                "is refused as an unknown field. An empty list and an absent key both ",
                                "mean the package declares no action; a declaration acts only through ",
                                "the host's act leg, never on its own."
                            )
                        },
                        "localBackend": {
                            "type": "object",
                            "additionalProperties": false,
                            "required": MANIFEST_CAPABILITY_LOCAL_BACKEND_KEYS,
                            "properties": {
                                "entry": {
                                    "type": "string",
                                    "minLength": 1,
                                    "description": concat!(
                                        "Relative POSIX path to the application's local backend ",
                                        "entry inside the package (must end with '.exe' on Windows; ",
                                        "no absolute/drive/UNC form, backslash, '..' or empty ",
                                        "segment, NUL, shell metacharacter or `__fredo` segment; ",
                                        "no script extension). Presence of capabilities.localBackend ",
                                        "declares the high-risk.local-backend capability — its ONE ",
                                        "declaration route: listing that id in capabilities.highRisk ",
                                        "is refused. Legal at manifestVersion 4 and later: an earlier ",
                                        "manifest carrying this key is refused as an unknown field."
                                    )
                                }
                            }
                        }
                    },
                    "description": concat!(
                        "The declared backend reach. ABSENT means zero reach — never ",
                        "\"everything except a deny list\". An installed application reaches nothing ",
                        "else: its declared local backend is host-started and adds no command of ",
                        "its own to declare."
                    )
                },
                "orderActionArgument": {
                    "type": "object",
                    "additionalProperties": false,
                    "required": MANIFEST_ORDER_ACTION_ARGUMENT_KEYS,
                    "properties": {
                        "name": {
                            "type": "string",
                            "minLength": 1,
                            "description": "Non-empty and unique within the action's argument list."
                        },
                        "type": {
                            "enum": INSTALLED_ORDER_ARGUMENT_TYPES,
                            "description": "The declared argument type."
                        },
                        "required": {
                            "type": "boolean",
                            "description": "Whether the model must supply the argument."
                        }
                    }
                },
                "orderAction": {
                    "type": "object",
                    "additionalProperties": false,
                    "required": MANIFEST_ORDER_ACTION_REQUIRED_KEYS,
                    "properties": {
                        "id": {
                            "type": "string",
                            "minLength": 1,
                            "description": "Stable action id, unique within the package (e.g. notes.create)."
                        },
                        "label": {
                            "type": "string",
                            "minLength": 1,
                            "description": "Human label used by the confirmation verb."
                        },
                        "description": {
                            "type": "string",
                            "minLength": 1,
                            "description": "Model-facing sentence — the only offer description for this action."
                        },
                        "risk": {
                            "enum": INSTALLED_ORDER_RISKS,
                            "description": concat!(
                                "The declared risk class. \"unknown\" is deliberately absent: it is ",
                                "the classifier's fail-closed verdict for a declaration that is ",
                                "absent or unreadable, never a value an application may declare."
                            )
                        },
                        "undoable": {
                            "type": "boolean",
                            "description": concat!(
                                "True iff the application's OWN mechanism can revert this action. ",
                                "A read action must declare false (there is nothing to revert)."
                            )
                        },
                        "consequence": {
                            "type": "string",
                            "minLength": 1,
                            "description": concat!(
                                "The sentence shown before an irreversible action runs. Required ",
                                "when undoable is false and risk is not read; forbidden on a read ",
                                "action (a vacuous warning is a lie). Omit the key when it is not ",
                                "required — an unset optional is an absent key, never null."
                            )
                        },
                        "args": {
                            "type": "array",
                            "items": { "$ref": "#/$defs/orderActionArgument" },
                            "description": "The declared arguments; an empty list when the action takes none."
                        },
                        "hostAction": {
                            "type": "string",
                            "enum": dispatch_action_names(),
                            "description": concat!(
                                "The declared action's ROUTING key (manifestVersion 3 and later): ",
                                "the host action a capability-bearing step relays to. Must name one ",
                                "of this list — the host's own dispatch table, never a name the ",
                                "package invents. A version-2 row carrying it is refused as an ",
                                "unknown field. Omit the key for an app-local action (the host ",
                                "dispatches a DOM event and the package's own code applies it); an ",
                                "unset optional is an absent key, never null."
                            )
                        }
                    },
                    "allOf": [
                        {
                            "if": {
                                "properties": { "risk": { "const": "read" } },
                                "required": ["risk"]
                            },
                            "then": {
                                "properties": { "undoable": { "const": false } },
                                "not": { "required": ["consequence"] }
                            }
                        },
                        {
                            "if": {
                                "properties": {
                                    "undoable": { "const": false },
                                    "risk": { "enum": ["changing", "destructive"] }
                                },
                                "required": ["undoable", "risk"]
                            },
                            "then": {
                                "required": ["consequence"],
                                "properties": { "consequence": { "minLength": 1 } }
                            }
                        }
                    ],
                    "description": concat!(
                        "One declared order action. The declarability rule: risk is one of the ",
                        "declarable classes; a read action is undoable: false and carries no ",
                        "consequence; an irreversible non-read action MUST carry a consequence. ",
                        "The field set mirrors the host's order action exactly — a row carries no ",
                        "routing key, because a declaration nothing reads would look accepted."
                    )
                }
            },
            "x-fredo-data-caps": {
                "maxTables": MAX_DECLARED_TABLES,
                "maxRowsPerTable": MAX_DECLARED_ROWS_PER_TABLE,
                "maxRowsPerPackage": MAX_DECLARED_ROWS_PER_PACKAGE,
                "limitsAreInclusive": true,
                "rowsPerTableDefault": MAX_DECLARED_ROWS_PER_TABLE,
                "notExpressibleInJsonSchema": [
                    "the per-package row total (a sum over the array, which JSON Schema cannot express)",
                    "the per-table default for a table that declares no retention object"
                ]
            },
            "x-fredo-entry-extensions": {
                "document": ENTRY_DOCUMENT_EXTENSION,
                "module": ENTRY_MODULE_EXTENSION
            },
            "x-fredo-refusal-codes": InstalledAppRefusalCode::ALL
                .iter()
                .map(|code| code.as_str())
                .collect::<Vec<_>>(),
            "x-fredo-generated-from": [
                "applications/installed_apps/manifest.rs (MANIFEST_* keys, MAX_* caps, entry extensions, SUPPORTED_MANIFEST_VERSIONS, capability_keys_for)",
                "applications/installed_apps/order_actions.rs (the order-action declaration keys, the declarable risk vocabulary and the argument-type vocabulary)",
                "applications/installed_apps/dispatch.rs (DISPATCH_TABLE — the host actions a row's hostAction may name)",
                "applications/installed_apps/mod.rs (SUPPORTED_MANIFEST_VERSION, CAPABILITY_MANIFEST_VERSION, InstalledAppRefusalCode::ALL)",
                "applications/installed_apps/authority.rs (CapabilityId::ALL and its high-risk subset)",
                "infrastructure/application_data/declaration.rs (DeclaredColumnType, ColumnOwner)"
            ]
        });
        let mut text = serde_json::to_string_pretty(&schema).expect("the schema serializes");
        text.push('\n');
        text
    }

    /// GENERATOR (opt-in only — never run implicitly, G-480).
    #[test]
    #[ignore = "generator: writes the committed schema artifact; run with cargo test write_the_committed_schema -- --ignored"]
    fn write_the_committed_schema() {
        let path = schema_path();
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)
                .unwrap_or_else(|error| panic!("cannot create {}: {error}", parent.display()));
        }
        std::fs::write(&path, generate_manifest_schema())
            .unwrap_or_else(|error| panic!("cannot write {}: {error}", path.display()));
        println!("WROTE {}", path.display());
    }

    /// THE DRIFT GATE: regenerate in memory and compare to the committed file.
    ///
    /// The comparison is over the LF-NORMALISED text (G-481): a Windows checkout
    /// materialises the committed file with CRLF while the generator always emits
    /// LF, and a content gate must not depend on the checkout's line ending.
    ///
    /// # One source, not two (ST-2)
    ///
    /// The committed artifact feeds the authoring kit's `check` **directly**: the
    /// kit reads `schema/fredo-app.schema.json` and builds its id rule from
    /// `top.id.pattern` — `packages/fredo-authoring/lib/validate.mjs:316`,
    /// `const idPattern = new RegExp(top.id.pattern);`. The kit therefore moves
    /// with the parser automatically; there is no second hand-written id rule to
    /// keep in step. This gate is what makes that safe: regenerate here and the
    /// kit's `check`, the guide's `id` rule and the parser's refusal are one
    /// artifact, or this test fails.
    #[test]
    fn schema_matches_the_committed_artifact() {
        let path = schema_path();
        let committed = std::fs::read_to_string(&path)
            .unwrap_or_else(|error| panic!("cannot read {}: {error}", path.display()))
            .replace("\r\n", "\n");
        let generated = generate_manifest_schema();
        assert_eq!(
            generated, committed,
            "the committed manifest schema drifted from the parser. If the parser's rules changed \
             intentionally, regenerate with: cargo test write_the_committed_schema -- --ignored"
        );
    }

    /// The artifact carries the parser's vocabulary (not a retyped copy).
    #[test]
    fn the_schema_carries_the_parser_vocabulary() {
        let schema: Value =
            serde_json::from_str(&generate_manifest_schema()).expect("the schema parses");
        let mut keys: Vec<&str> = schema["properties"]
            .as_object()
            .expect("properties")
            .keys()
            .map(String::as_str)
            .collect();
        let mut expected: Vec<&str> = MANIFEST_TOP_LEVEL_KEYS.to_vec();
        keys.sort_unstable();
        expected.sort_unstable();
        assert_eq!(keys, expected, "the schema's keys are MANIFEST_TOP_LEVEL_KEYS");

        assert_eq!(
            schema["properties"]["id"]["not"]["enum"],
            json!(RESERVED_APP_IDS),
            "the reserved ids are RESERVED_APP_IDS"
        );
        assert_eq!(
            schema["$defs"]["capabilities"]["properties"]["highRisk"]["items"]["enum"],
            json!(high_risk_ids()),
            "the high-risk ids come from CapabilityId"
        );
        assert_eq!(
            schema["x-fredo-refusal-codes"],
            json!(InstalledAppRefusalCode::ALL
                .iter()
                .map(|code| code.as_str())
                .collect::<Vec<_>>()),
            "the refusal vocabulary is the frozen 22"
        );
        assert_eq!(
            schema["$defs"]["table"]["additionalProperties"],
            json!(false),
            "additionalProperties is false at every object level"
        );
        assert_eq!(
            schema["$defs"]["column"]["additionalProperties"],
            json!(false),
            "the column object is closed too"
        );
        assert!(
            schema["$defs"]["table"]["properties"].get("source").is_none(),
            "a declared table may not carry `source` (the shared model's `source` is for canonical projections)"
        );
        assert_eq!(
            schema["$defs"]["entry"]["required"],
            json!(MANIFEST_ENTRY_KEYS),
            "entry requires exactly document + module"
        );
        assert_eq!(
            schema["x-fredo-entry-extensions"],
            json!({
                "document": ENTRY_DOCUMENT_EXTENSION,
                "module": ENTRY_MODULE_EXTENSION
            })
        );
    }

    /// F-2 (Spec #3291) — the generated artifact carries the order-action
    /// contract: `manifestVersion` is an ordered `enum`, `capabilities` gains
    /// `orderActions`, and the row publishes the declarability rule as `if/then`.
    #[test]
    fn the_schema_carries_the_order_action_contract() {
        let schema: Value =
            serde_json::from_str(&generate_manifest_schema()).expect("the schema parses");

        assert_eq!(
            schema["properties"]["manifestVersion"]["enum"],
            json!(SUPPORTED_MANIFEST_VERSIONS),
            "manifestVersion is the accepted SET, in order"
        );
        assert!(
            schema["properties"]["manifestVersion"].get("const").is_none(),
            "manifestVersion is an ordered enum, not a single const"
        );

        let order_actions = &schema["$defs"]["capabilities"]["properties"]["orderActions"];
        assert_eq!(order_actions["type"], json!("array"));
        assert_eq!(order_actions["items"]["$ref"], json!("#/$defs/orderAction"));

        let action = &schema["$defs"]["orderAction"];
        assert_eq!(action["additionalProperties"], json!(false));
        assert_eq!(
            action["required"],
            json!(MANIFEST_ORDER_ACTION_REQUIRED_KEYS),
            "consequence is conditionally required, so it is not a plain required key"
        );
        assert_eq!(
            action["properties"]["risk"]["enum"],
            json!(INSTALLED_ORDER_RISKS),
            "the risk enum is the DECLARABLE vocabulary"
        );
        assert!(
            !action["properties"]["risk"]["enum"]
                .as_array()
                .expect("array")
                .iter()
                .any(|value| value.as_str() == Some("unknown")),
            "the schema's risk enum must never admit the unknown verdict"
        );
        assert_eq!(
            action["properties"]["args"]["items"]["$ref"],
            json!("#/$defs/orderActionArgument")
        );

        // The ROUTING key (Spec #3433): the row publishes it, and its vocabulary is
        // the dispatcher's own table in order — never a retyped list.
        assert_eq!(
            action["properties"][MANIFEST_ORDER_ACTION_HOST_ACTION_KEY]["enum"],
            json!(dispatch_action_names()),
            "the hostAction enum is DISPATCH_TABLE, in order"
        );
        assert!(
            !action["required"]
                .as_array()
                .expect("array")
                .iter()
                .any(|key| key.as_str() == Some(MANIFEST_ORDER_ACTION_HOST_ACTION_KEY)),
            "the routing key is OPTIONAL: a row without it is the app-local step"
        );
        // ... and the schema publishes the VERSION-CONDITIONAL half: before v3 the
        // key is forbidden on every row (the parser refuses it as unknown there).
        let version_rules = schema["allOf"].as_array().expect("the version rule is published");
        assert_eq!(version_rules.len(), 1);
        assert_eq!(
            version_rules[0]["if"]["properties"]["manifestVersion"]["enum"],
            json!(versions_without_host_action()),
            "the versions that do NOT define the routing key"
        );
        assert_eq!(
            version_rules[0]["then"]["properties"]["capabilities"]["properties"]["orderActions"]
                ["items"]["not"]["required"],
            json!([MANIFEST_ORDER_ACTION_HOST_ACTION_KEY]),
            "a pre-v3 row may not carry the routing key"
        );

        assert_eq!(
            schema["$defs"]["orderActionArgument"]["additionalProperties"],
            json!(false)
        );
        assert_eq!(
            schema["$defs"]["orderActionArgument"]["required"],
            json!(MANIFEST_ORDER_ACTION_ARGUMENT_KEYS)
        );
        assert_eq!(
            schema["$defs"]["orderActionArgument"]["properties"]["type"]["enum"],
            json!(INSTALLED_ORDER_ARGUMENT_TYPES)
        );

        // The cross-field half of the rule is published as an if/then pair.
        let rules = action["allOf"]
            .as_array()
            .expect("the declarability rule is published");
        assert_eq!(rules.len(), 2);
        assert_eq!(
            rules[0]["if"]["properties"]["risk"]["const"],
            json!("read")
        );
        assert_eq!(
            rules[0]["then"]["properties"]["undoable"]["const"],
            json!(false)
        );
        assert_eq!(rules[0]["then"]["not"]["required"], json!(["consequence"]));
        assert_eq!(
            rules[1]["if"]["properties"]["undoable"]["const"],
            json!(false)
        );
        assert_eq!(
            rules[1]["then"]["required"],
            json!(["consequence"]),
            "an irreversible non-read row must carry a consequence"
        );
    }

    /// Spec #3504 — the generated schema carries the local-backend contract:
    /// `capabilities.localBackend` (closed to `entry`), manifestVersion 4 in the
    /// accepted set, and `high-risk.local-backend` ABSENT from the `highRisk`
    /// enum (its ONE declaration route is the object).
    #[test]
    fn the_schema_carries_the_local_backend_contract() {
        let schema: Value =
            serde_json::from_str(&generate_manifest_schema()).expect("the schema parses");

        assert_eq!(
            schema["properties"]["manifestVersion"]["enum"],
            json!([1, 2, 3, 4]),
            "manifestVersion is the accepted SET, in order"
        );

        let capabilities = &schema["$defs"]["capabilities"]["properties"];
        let local_backend = &capabilities["localBackend"];
        assert_eq!(local_backend["type"], json!("object"));
        assert_eq!(local_backend["additionalProperties"], json!(false));
        assert_eq!(
            local_backend["required"],
            json!(MANIFEST_CAPABILITY_LOCAL_BACKEND_KEYS),
            "the localBackend object requires exactly entry"
        );
        let keys: Vec<&str> = local_backend["properties"]
            .as_object()
            .expect("localBackend properties")
            .keys()
            .map(String::as_str)
            .collect();
        assert_eq!(
            keys,
            vec!["entry"],
            "the localBackend object is closed to entry"
        );

        assert_eq!(
            capabilities["highRisk"]["items"]["enum"],
            json!(high_risk_ids()),
            "the high-risk ids come from CapabilityId"
        );
        assert!(
            !high_risk_ids().contains(&CapabilityId::HighRiskLocalBackend.as_str()),
            "high-risk.local-backend is NOT in the highRisk enum: its ONE declaration route is \
             capabilities.localBackend"
        );
    }

    /// The declared-data caps are published as DATA in the generated artifact
    /// (R-2.3 / G-494): the kit reads `x-fredo-data-caps` instead of keeping a
    /// second hand-written copy of the constants, and the three JSON-Schema-
    /// expressible limits sit where a schema consumer expects them.
    #[test]
    fn the_schema_carries_the_caps_as_data() {
        let schema: Value =
            serde_json::from_str(&generate_manifest_schema()).expect("the schema parses");

        assert_eq!(
            schema["x-fredo-data-caps"],
            json!({
                "maxTables": MAX_DECLARED_TABLES,
                "maxRowsPerTable": MAX_DECLARED_ROWS_PER_TABLE,
                "maxRowsPerPackage": MAX_DECLARED_ROWS_PER_PACKAGE,
                "limitsAreInclusive": true,
                "rowsPerTableDefault": MAX_DECLARED_ROWS_PER_TABLE,
                "notExpressibleInJsonSchema": [
                    "the per-package row total (a sum over the array, which JSON Schema cannot express)",
                    "the per-table default for a table that declares no retention object"
                ]
            }),
            "the caps extension is generated from the parser's own constants"
        );

        assert_eq!(
            schema["$defs"]["capabilities"]["properties"]["data"]["properties"]["tables"]
                ["maxItems"],
            json!(MAX_DECLARED_TABLES),
            "tables.maxItems is MAX_DECLARED_TABLES (the inclusive ceiling)"
        );
        assert_eq!(
            schema["$defs"]["retention"]["required"],
            json!(["maxRows"]),
            "a present retention object must carry maxRows (R-3.2)"
        );
        assert_eq!(
            schema["$defs"]["retention"]["properties"]["maxRows"]["maximum"],
            json!(MAX_DECLARED_ROWS_PER_TABLE),
            "retention.maxRows.maximum is MAX_DECLARED_ROWS_PER_TABLE"
        );
        assert_eq!(
            schema["$defs"]["retention"]["properties"]["maxRows"]["minimum"],
            json!(0),
            "the floor is unchanged: a zero-row ceiling is legal"
        );
        assert_eq!(
            schema["$defs"]["table"]["additionalProperties"],
            json!(false),
            "the caps do not open the table object"
        );
        assert_eq!(
            schema["x-fredo-refusal-codes"]
                .as_array()
                .expect("the refusal vocabulary is an array")
                .len(),
            22,
            "the caps grow no refusal code"
        );
    }
}
