//! Spec #3146 — the committed static guards over the installed tier's authority
//! surface.
//!
//! # Why this module is `#[cfg(test)]`
//!
//! It asserts properties of COMMITTED STATIC ARTEFACTS (`capabilities/*.json`,
//! `permissions/app/default.toml`, the manifest list and the `generate_handler!`
//! registration), so it belongs in the test target: `cargo test --lib` is the gate
//! that runs it, and it must not compile a line of runtime code.
//!
//! # The property, stated once
//!
//! #3147 shipped *"an installed window matches NO capability"*. #3146 superseded
//! that invariant — supersedes, never deletes — with a tighter one; **Spec #3502
//! ST-3 re-cuts the installed tier's boundary again** (the `installed-<id>`
//! window is now Fredo's own bundle at the host route, framing the third-party
//! `fredoapp` document):
//!
//! > An installed window matches **exactly one** capability, which grants
//! > **exactly the ordered eight-entry named companion-host permission set**
//! > (`INSTALLED_CAPABILITY_PERMISSIONS`) — three `core:event` entries plus five
//! > named `allow-*` command grants — with **no** `core:*` outside the named
//! > three-entry event allowlist; every other capability still matches no
//! > installed label.
//!
//! The second clause is what makes the boundary true at the ACL: with
//! `build.rs` registering the app manifest, a command reaches a window only
//! through a capability that names a permission granting it, so a command absent
//! from the installed capability cannot be invoked by an installed document. A
//! second capability matching `installed-*` — or a permission outside the named
//! set in the one that does — is a widening, and these guards redden on it.
//!
//! The framed third-party document shares the window's named companion-host
//! capability set, including `core:event:allow-emit`; everything outside the
//! named set stays ACL-refused (accepted boundary, Spec #3502 Finding 2).
//!
//! # Instrument discipline
//!
//! The matcher PARSES the capability JSON and glob-matches the probe label against
//! each file's `windows` / `webviews` arrays. It is deliberately NOT a token grep:
//! `installed-app-commands.json` names the installed namespace by design, so a
//! literal `installed-` search now legitimately hits on a correct tree (G-430).
//!
//! # Spec #3383 — the companion overlay's THIRD window class
//!
//! The overlay (`companion-overlay`) is neither a built-in pattern nor an
//! installed surface: it is a third, separately-asserted class with its own
//! capability file (`overlay-commands.json`). Appending it to
//! `BUILT_IN_WINDOW_PATTERNS` would make `app-commands.json` target it (handing
//! it the whole built-in surface, `default.json`'s `core:*` set and the dev
//! bridge) — the widening AC-2 forbids, and one that passes every functional
//! test because a more-permissive window still works. G-O1…G-O8 assert the third
//! class, and C1…C11 are the controls SEEN to redden on each widening.

use std::fs;
use std::path::{Path, PathBuf};

use serde_json::Value;

use crate::applications::installed_apps::authority::CapabilityId;
use crate::applications::installed_apps::dispatch::{DISPATCH_TABLE, HOST_ONLY_CAPABILITIES};
use crate::applications::installed_apps::local_backend::{
    DECLARATION_PINS_FILENAME, DECLARATION_PINS_VERSION,
};
use crate::applications::installed_apps::scheme::{
    audit_installed_csp_with_port, installed_app_csp_for, INSTALLED_APP_CSP,
};
use crate::applications::installed_apps::store::{self, InstalledAppRecord};
use crate::applications::installed_apps::{InstalledAppRefusalCode, INSTALLED_RECORD_FILENAME};
use crate::infrastructure::companion_overlay::OVERLAY_WINDOW_LABEL;

use super::command_manifest::COMMAND_MANIFEST;

/// The probe label: a valid installed window label. The instrument lives in the
/// test target, never inside the scanned root, so it cannot count its own text.
const INSTALLED_PROBE: &str = "installed-qa3146-app-a";

/// The ONE capability that may reach the installed tier.
const INSTALLED_CAPABILITY_FILE: &str = "installed-app-commands.json";
const INSTALLED_CAPABILITY_IDENTIFIER: &str = "installed-app-commands";
/// The installed tier's ONE dispatcher grant — the LAST entry of the ordered
/// named companion-host set below. Kept by name for the dispatcher assertions
/// and the overlay-class control C7 (`allow-installed-app-invoke`).
const INSTALLED_CAPABILITY_PERMISSION: &str = "allow-installed-app-invoke";

/// The ordered EIGHT-entry named companion-host permission set — the installed
/// tier's ENTIRE authority surface (Spec #3502, ST-3; R-3.1).
///
/// AUTHORITATIVE (G-590): `INSTALLED_CAPABILITY_CORE_PERMISSIONS` is derived
/// from this array, and the guard compares the shipped capability's permission
/// list against it as a SEQUENCE — a same-set reorder is a failure (G-494).
/// Each entry names its production caller in the `installed-<id>` host window
/// (G-593):
///
/// - `core:event:allow-listen` / `core:event:allow-unlisten` — the companion's
///   `companion-teleport`, `companion-presence`, `companion-binding:changed` /
///   `:lost` and `llm-skill-call` subscriptions, and their paired cleanups;
/// - `core:event:allow-emit` — `companion-presence` (the destination window)
///   and `companion-teleport` (the Ctrl+right-click gesture);
/// - `allow-companion-binding-get` — the companion mount seed
///   (`companion_binding_get`);
/// - `allow-companion-binding-teleport` — `companion_binding_teleport`;
/// - `allow-installed-apps-list` — `installed_apps_list` (the companion's
///   installed-apps refresh and the host route's display-name resolution);
/// - `allow-llm-chat-with-status` — the companion turn
///   (`llm_chat_with_status`);
/// - `allow-installed-app-invoke` — the framed document's one declared-action
///   route (`installed_app_invoke`).
///
/// Deliberately ABSENT (no production caller, G-593): `allow-llm-chat-with-skills`,
/// `allow-llm-chat`, `allow-companion-overlay-ready`, STT and order-action grants.
pub const INSTALLED_CAPABILITY_PERMISSIONS: [&str; 8] = [
    "core:event:allow-listen",
    "core:event:allow-unlisten",
    "core:event:allow-emit",
    "allow-companion-binding-get",
    "allow-companion-binding-teleport",
    "allow-installed-apps-list",
    "allow-llm-chat-with-status",
    "allow-installed-app-invoke",
];

/// The three `core:event` entries of the named set — the ONLY `core:*`
/// permissions the installed tier may carry (Spec #3502, ST-3; R-3.1).
///
/// DERIVED from the authoritative array above (G-590): its three leading
/// `core:event` entries, in the same order. The guard asserts that this
/// allowlist is exactly every `core:*` entry of the authoritative array.
pub const INSTALLED_CAPABILITY_CORE_PERMISSIONS: [&str; 3] = [
    INSTALLED_CAPABILITY_PERMISSIONS[0],
    INSTALLED_CAPABILITY_PERMISSIONS[1],
    INSTALLED_CAPABILITY_PERMISSIONS[2],
];

/// The shipped bytes of `capabilities/installed-app-commands.json` — the
/// installed tier's ENTIRE authority surface, pinned verbatim (Spec #3502,
/// ST-3; re-cut from the #3504 literal, which pinned the single-command file).
///
/// The file is now the ordered eight-entry named companion-host set. A
/// whole-file byte pin never spells a value another capsule changed (G-621) —
/// this literal is re-cut in the same change that edits the file.
pub const INSTALLED_CAPABILITY_FILE_LITERAL: &str = r#"{
  "$schema": "https://schema.tauri.app/config/2/capability.json",
  "identifier": "installed-app-commands",
  "description": "Spec #3502: the installed tier's named companion-host authority surface. The installed-<id> window loads Fredo's own bundle at the host route (index.html?view=installed-app&id=<id>) and frames the third-party app's own fredoapp document in a full-viewport cross-origin iframe; this capability targets exactly the installed window-label family (installed-*) and grants exactly the ordered eight-entry named companion-host permission set: the three core:event entries (allow-listen, allow-unlisten, allow-emit) plus allow-companion-binding-get, allow-companion-binding-teleport, allow-installed-apps-list, allow-llm-chat-with-status and allow-installed-app-invoke, each justified by a production caller in the companion host path. The framed third-party document shares the window's named companion-host capability set, including core:event:allow-emit; every command outside that named set, and every core:* outside the three named event entries, stays ACL-refused. Every other capability still matches no installed label. This file supersedes (does not delete) the #3146 single-command isolation: the boundary is now cardinality plus the ordered named set, and runtime::capability_guard pins all of it.",
  "platforms": ["linux", "macOS", "windows"],
  "windows": ["installed-*"],
  "permissions": [
    "core:event:allow-listen",
    "core:event:allow-unlisten",
    "core:event:allow-emit",
    "allow-companion-binding-get",
    "allow-companion-binding-teleport",
    "allow-installed-apps-list",
    "allow-llm-chat-with-status",
    "allow-installed-app-invoke"
  ]
}
"#;

/// The ONE `frame-src` directive both host CSPs (`app.security.csp` and
/// `app.security.devCsp`) carry (Spec #3502, ST-3; R-3.4): the host bundle may
/// frame ONLY the `fredoapp` origin — the Windows host-source and the
/// custom-scheme source. No wildcard, no `'self'`, no second origin.
pub const INSTALLED_HOST_FRAME_SRC: &str = "frame-src http://fredoapp.localhost fredoapp:";

/// The five capability files the shipped tree carries (Spec #3504, R-4.1):
/// the local backend adds no capability file.
const SHIPPED_CAPABILITY_FILES: [&str; 5] = [
    "app-commands.json",
    "default.json",
    "installed-app-commands.json",
    "mcp-bridge-dev.json",
    "overlay-commands.json",
];

/// The five capability ids, in the plan's documented order (Spec #3504, R-4.1).
const EXPECTED_CAPABILITY_IDS: [&str; 5] = [
    "data.tables",
    "high-risk.database-query",
    "high-risk.database-reset",
    "high-risk.process-spawn",
    "high-risk.local-backend",
];

/// The host-only capability set — the ordered exact set of ONE member (R-4.1):
/// `high-risk.local-backend` is declared and consent-gated, but the host
/// initiates the work and the installed tier gains no dispatch row.
const EXPECTED_HOST_ONLY: [CapabilityId; 1] = [CapabilityId::HighRiskLocalBackend];

/// The ONE spawn-call form the local backend may use.
const COMMAND_NEW_CALL: &str = "std::process::Command::new(";

/// Shell / interpreter program literals that must never appear in a spawn
/// position (R-2.1: direct launch, no shell, no interpreter).
const FORBIDDEN_SPAWN_LITERALS: [&str; 6] = ["cmd", "cmd.exe", "powershell", "pwsh", "sh", "bash"];

/// The four built-in window patterns every other capability must stay inside.
const BUILT_IN_WINDOW_PATTERNS: [&str; 4] = ["main", "terminal", "doom", "app-*"];

/// One label per built-in pattern, for the "spans both classes" check (G-O5).
const BUILT_IN_PROBES: [&str; 4] = ["main", "terminal", "doom", "app-qa3383"];

// ── Spec #3383 ST-2 — the companion overlay's THIRD window class ─────────────
//
// The overlay is neither a built-in pattern (which would hand it the union of
// `permissions/app/default.toml`, `capabilities/default.json`'s `core:*` set and
// the dev bridge — the widening AC-2 forbids) nor an `installed-*` surface. It
// is a THIRD, separately-asserted class with its own capability file.

/// The overlay's window pattern — imported from the module that BUILDS the
/// window, so the constant the window carries and the constant this audit
/// asserts are one value (G-494).
const OVERLAY_WINDOW_PATTERN: &str = OVERLAY_WINDOW_LABEL;
/// The probe label for the overlay class (the same literal: one label, one class).
const OVERLAY_PROBE: &str = OVERLAY_WINDOW_PATTERN;
/// The ONE capability that may reach the overlay class.
const OVERLAY_CAPABILITY_FILE: &str = "overlay-commands.json";
const OVERLAY_CAPABILITY_IDENTIFIER: &str = "overlay-commands";
/// The overlay's ENTIRE authority surface, in order (G-O3 compares it as a
/// SEQUENCE — a same-set reorder is a failure, G-494).
///
/// `allow-llm-chat` is deliberately ABSENT: no production caller reaches it, so
/// granting it would be unused surface. The two `core:event` entries are the
/// shipped teleport/binding transport — the webview itself must call
/// `plugin:event|listen`, and the host cannot receive on its behalf.
const OVERLAY_CAPABILITY_PERMISSIONS: [&str; 7] = [
    "core:event:allow-listen",
    "core:event:allow-unlisten",
    "allow-companion-binding-get",
    "allow-installed-apps-list",
    "allow-llm-chat-with-skills",
    "allow-llm-chat-with-status",
    "allow-companion-overlay-ready",
];

fn capabilities_dir() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("capabilities")
}

/// Every capability file, parsed, sorted by file name (a directory listing — the
/// file COUNT is an observation, never the assertion).
fn capability_files() -> Vec<(String, Value)> {
    let dir = capabilities_dir();
    let entries = fs::read_dir(&dir)
        .unwrap_or_else(|error| panic!("capabilities dir {} is unreadable: {error}", dir.display()));
    let mut files: Vec<PathBuf> = entries
        .flatten()
        .map(|entry| entry.path())
        .filter(|path| path.extension().and_then(|ext| ext.to_str()) == Some("json"))
        .collect();
    files.sort();
    files
        .into_iter()
        .map(|path| {
            let name = path
                .file_name()
                .and_then(|name| name.to_str())
                .expect("a utf-8 file name")
                .to_string();
            let text = fs::read_to_string(&path)
                .unwrap_or_else(|error| panic!("{} is unreadable: {error}", path.display()));
            let parsed: Value = serde_json::from_str(&text)
                .unwrap_or_else(|error| panic!("{name} is not valid JSON: {error}"));
            (name, parsed)
        })
        .collect()
}

fn window_patterns(capability: &Value) -> Vec<String> {
    let mut patterns = Vec::new();
    for key in ["windows", "webviews"] {
        if let Some(values) = capability.get(key).and_then(Value::as_array) {
            for value in values {
                if let Some(pattern) = value.as_str() {
                    patterns.push(pattern.to_string());
                }
            }
        }
    }
    patterns
}

/// Tauri's capability window matcher, minimally: `*` matches any run of
/// characters (including none), everything else is literal. Sufficient for every
/// pattern this repo ships and for the probes below; a pattern this matcher
/// cannot express would be a capability authoring change, not a silent skip.
fn pattern_matches(pattern: &str, label: &str) -> bool {
    let parts: Vec<&str> = pattern.split('*').collect();
    if parts.len() == 1 {
        return pattern == label;
    }

    let first = parts[0];
    let Some(mut rest) = label.strip_prefix(first) else {
        return false;
    };

    let last_index = parts.len() - 1;
    for (index, part) in parts.iter().enumerate().skip(1) {
        if index == last_index {
            return rest.ends_with(part);
        }
        match rest.find(part) {
            Some(position) => rest = &rest[position + part.len()..],
            None => return false,
        }
    }
    true
}

fn matches_any(capability: &Value, label: &str) -> bool {
    window_patterns(capability).iter().any(|pattern| pattern_matches(pattern, label))
}

fn matching_files(label: &str) -> Vec<String> {
    capability_files()
        .into_iter()
        .filter(|(_, capability)| matches_any(capability, label))
        .map(|(name, _)| name)
        .collect()
}

// ---------------------------------------------------------------------------
// Spec #3350 ST-8 — the pure no-widening audit and its reddening control
// ---------------------------------------------------------------------------

/// The ACL no-widening audit: one NAMED violation per widening of the installed
/// tier's authority surface, empty when the set is exactly the committed shape.
///
/// # Why this is a separate, PURE predicate
///
/// The property below is the same one the committed tests assert on the real
/// tree, but a guard that is only ever green on the shipped tree is not
/// evidence: it has never been shown to bite (G-520). Taking the parsed file set
/// as an argument lets the control apply each widening to a **fixture copy** and
/// assert the violation it produces, without ever writing the shipped file
/// (G-447). `capability_files()` is the real tree's feeder.
///
/// Violations are named by the property they break, not by index, so a control
/// can assert the exact one it caused and a real regression reads as prose.
fn audit_capability_set(files: &[(String, Value)]) -> Vec<String> {
    let mut violations = Vec::new();

    // ── G-O8 (the shipped #3146 assertions) — the installed tier is UNCHANGED.
    //
    // F-2.5 / F-2.6 (inverted) / F-7.4 — exactly ONE capability reaches the
    // installed tier.
    let matching: Vec<String> = files
        .iter()
        .filter(|(_, capability)| matches_any(capability, INSTALLED_PROBE))
        .map(|(name, _)| name.clone())
        .collect();
    if matching != vec![INSTALLED_CAPABILITY_FILE.to_string()] {
        violations.push(format!(
            "installed-tier reach: exactly one capability may match an installed label, found {matching:?}"
        ));
    }

    // ... and it is the one file, with the pinned shape.
    match files
        .iter()
        .find(|(name, _)| name.as_str() == INSTALLED_CAPABILITY_FILE)
    {
        None => violations.push(format!("missing capability file: {INSTALLED_CAPABILITY_FILE}")),
        Some((_, installed)) => {
            if installed.get("identifier").and_then(Value::as_str)
                != Some(INSTALLED_CAPABILITY_IDENTIFIER)
            {
                violations.push(format!(
                    "{INSTALLED_CAPABILITY_FILE}: identifier must be {INSTALLED_CAPABILITY_IDENTIFIER}"
                ));
            }

            let windows: Vec<&str> = installed
                .get("windows")
                .and_then(Value::as_array)
                .map(|values| values.iter().filter_map(Value::as_str).collect())
                .unwrap_or_default();
            if windows != vec!["installed-*"] {
                violations.push(format!(
                    "{INSTALLED_CAPABILITY_FILE}: the installed tier is the installed-* family, \
                     never a wider reach; found windows {windows:?}"
                ));
            }

            if installed.get("webviews").is_some() {
                violations.push(format!(
                    "{INSTALLED_CAPABILITY_FILE}: a webviews entry is a second reach surface"
                ));
            }

            if installed.get("remote").is_some() {
                violations.push(format!(
                    "{INSTALLED_CAPABILITY_FILE}: a remote entry is a second reach surface"
                ));
            }

            let permissions: Vec<&str> = installed
                .get("permissions")
                .and_then(Value::as_array)
                .map(|values| values.iter().filter_map(Value::as_str).collect())
                .unwrap_or_default();
            // Spec #3502 ST-3 (R-3.1) — REPLACEMENT for the single-permission
            // exact-set clause: the ordered named companion-host permission set.
            if permissions != INSTALLED_CAPABILITY_PERMISSIONS.to_vec() {
                violations.push(format!(
                    "{INSTALLED_CAPABILITY_FILE}: permissions must be exactly the named \
                     companion-host permission set {INSTALLED_CAPABILITY_PERMISSIONS:?}, \
                     found {permissions:?}"
                ));
            }
            // REPLACEMENT for the "no core:*" clause: a core:* entry is allowed
            // ONLY within the named companion-host event allowlist.
            for permission in &permissions {
                if permission.starts_with("core:")
                    && !INSTALLED_CAPABILITY_CORE_PERMISSIONS.contains(permission)
                {
                    violations.push(format!(
                        "{INSTALLED_CAPABILITY_FILE}: the installed tier carries {permission} — \
                         a core:* outside the named companion-host event allowlist \
                         {INSTALLED_CAPABILITY_CORE_PERMISSIONS:?}"
                    ));
                }
            }
        }
    }

    // ── G-O1 — exactly ONE capability matches the overlay class.
    let overlay_matching: Vec<String> = files
        .iter()
        .filter(|(_, capability)| matches_any(capability, OVERLAY_PROBE))
        .map(|(name, _)| name.clone())
        .collect();
    if overlay_matching != vec![OVERLAY_CAPABILITY_FILE.to_string()] {
        violations.push(format!(
            "overlay-class reach: exactly one capability may match {OVERLAY_PROBE}, \
             found {overlay_matching:?}"
        ));
    }

    // ── G-O2 / G-O3 — the overlay capability's exact shape and ORDERED permissions.
    match files
        .iter()
        .find(|(name, _)| name.as_str() == OVERLAY_CAPABILITY_FILE)
    {
        None => violations.push(format!("missing capability file: {OVERLAY_CAPABILITY_FILE}")),
        Some((_, overlay)) => {
            if overlay.get("identifier").and_then(Value::as_str)
                != Some(OVERLAY_CAPABILITY_IDENTIFIER)
            {
                violations.push(format!(
                    "{OVERLAY_CAPABILITY_FILE}: identifier must be {OVERLAY_CAPABILITY_IDENTIFIER}"
                ));
            }

            let windows: Vec<&str> = overlay
                .get("windows")
                .and_then(Value::as_array)
                .map(|values| values.iter().filter_map(Value::as_str).collect())
                .unwrap_or_default();
            if windows != vec![OVERLAY_WINDOW_PATTERN] {
                violations.push(format!(
                    "{OVERLAY_CAPABILITY_FILE}: windows must be exactly \
                     [\"{OVERLAY_WINDOW_PATTERN}\"], found {windows:?}"
                ));
            }
            if overlay.get("webviews").is_some() {
                violations.push(format!(
                    "{OVERLAY_CAPABILITY_FILE}: a webviews entry is a second reach surface"
                ));
            }

            let permissions: Vec<&str> = overlay
                .get("permissions")
                .and_then(Value::as_array)
                .map(|values| values.iter().filter_map(Value::as_str).collect())
                .unwrap_or_default();
            if permissions != OVERLAY_CAPABILITY_PERMISSIONS.to_vec() {
                violations.push(format!(
                    "{OVERLAY_CAPABILITY_FILE}: permissions must be exactly the SEVEN ordered \
                     entries {OVERLAY_CAPABILITY_PERMISSIONS:?}, found {permissions:?}"
                ));
            }
        }
    }

    // ── G-O4 — no OTHER capability matches the overlay class.
    for (name, capability) in files {
        if name.as_str() == OVERLAY_CAPABILITY_FILE {
            continue;
        }
        if matches_any(capability, OVERLAY_PROBE) {
            violations.push(format!(
                "{name}: matches the overlay class {OVERLAY_PROBE}; only \
                 {OVERLAY_CAPABILITY_FILE} may reach it"
            ));
        }
    }

    // ── G-O5 — no capability spans BOTH classes (the widening that passes every
    // functional test: a more-permissive window still works).
    for (name, capability) in files {
        let matches_built_in = BUILT_IN_PROBES
            .iter()
            .any(|label| matches_any(capability, label));
        if matches_built_in && matches_any(capability, OVERLAY_PROBE) {
            violations.push(format!(
                "{name}: spans both the built-in and the overlay class — the overlay must \
                 receive neither the built-in surface nor the dev bridge"
            ));
        }
    }

    // ── G-O6 — every non-installed file stays inside the built-in class OR the
    // overlay class; and no file other than the installed capability reaches the
    // installed tier (F-2.5 (4)/(6), the shipped rule).
    let mut allowed_patterns: Vec<&str> = BUILT_IN_WINDOW_PATTERNS.to_vec();
    allowed_patterns.push(OVERLAY_WINDOW_PATTERN);
    for (name, capability) in files {
        if name.as_str() == INSTALLED_CAPABILITY_FILE {
            continue;
        }
        if matches_any(capability, INSTALLED_PROBE) {
            violations.push(format!(
                "{name}: matches {INSTALLED_PROBE}; only {INSTALLED_CAPABILITY_FILE} may reach the \
                 installed tier"
            ));
        }
        if matches_any(capability, "installed-") {
            violations.push(format!("{name}: matches the bare installed prefix"));
        }

        let patterns = window_patterns(capability);
        if patterns.is_empty() {
            violations.push(format!(
                "{name}: declares no windows and no webviews, so its reach cannot be read off its \
                 own declaration"
            ));
        }
        for pattern in &patterns {
            if !allowed_patterns.contains(&pattern.as_str()) {
                violations.push(format!(
                    "{name}: declares the window pattern {pattern:?}, which is outside the \
                     built-in class and the overlay class"
                ));
            }
        }
    }

    // ── G-O7 — the built-in class is unchanged.
    match files
        .iter()
        .find(|(name, _)| name.as_str() == "app-commands.json")
    {
        None => violations.push("missing capability file: app-commands.json".to_string()),
        Some((_, built_in)) => {
            if window_patterns(built_in) != BUILT_IN_WINDOW_PATTERNS.to_vec() {
                violations.push(
                    "app-commands.json: windows must be exactly the four built-in labels"
                        .to_string(),
                );
            }
            let permissions: Vec<&str> = built_in
                .get("permissions")
                .and_then(Value::as_array)
                .map(|values| values.iter().filter_map(Value::as_str).collect())
                .unwrap_or_default();
            if permissions != vec!["default"] {
                violations.push(
                    "app-commands.json: permissions must be exactly [\"default\"]".to_string(),
                );
            }
        }
    }

    violations
}

/// Apply `mutate` to a COPY of the installed-tier capability inside `files`.
///
/// The control never touches the shipped file: it mutates parsed JSON it owns
/// (G-447), which is exactly why the audit takes the set as an argument.
fn mutated_installed_capability_set(
    files: &[(String, Value)],
    mutate: impl FnOnce(&mut Value),
) -> Vec<(String, Value)> {
    let mut copy = files.to_vec();
    let index = copy
        .iter()
        .position(|(name, _)| name.as_str() == INSTALLED_CAPABILITY_FILE)
        .expect("the installed-tier capability file exists");
    mutate(&mut copy[index].1);
    copy
}

#[test]
fn the_matcher_is_not_vacuous_in_either_direction() {
    // The built-in class is reachable through `app-*` ...
    assert!(pattern_matches("app-*", "app-terminal"));
    // ... and an installed label is NOT, and vice versa. Both directions matter:
    // a matcher that swallowed both families would blur the two tiers while every
    // count below still read correctly.
    assert!(!pattern_matches("app-*", INSTALLED_PROBE));
    assert!(pattern_matches("installed-*", INSTALLED_PROBE));
    assert!(!pattern_matches("installed-*", "app-terminal"));
    assert!(!pattern_matches("installed-*", "main"));
    assert!(pattern_matches("main", "main"));
    assert!(!pattern_matches("main", "installed-main"));
    assert!(pattern_matches("*", "anything"));
    assert!(!pattern_matches("app-*", "app"));
    assert!(pattern_matches("app-*", "app-"));
}

/// R-3.1 / F-24 — exactly ONE capability reaches the installed tier, and it
/// grants exactly the ordered named companion-host permission set, with
/// `core:*` ONLY within the named `core:event` allowlist.
///
/// Spec #3502 ST-3 re-cut (REPLACEMENT assertions, never silent deletions):
/// the single-permission exact-set pin is replaced by the ordered 8-entry
/// named-set pin; the "no `core:*`" clause is replaced by the "`core:*` only
/// within the named 3-entry event allowlist" clause; the byte literal is
/// re-cut to the shipped file.
#[test]
fn exactly_one_capability_reaches_the_installed_tier() {
    let matching = matching_files(INSTALLED_PROBE);
    assert_eq!(
        matching,
        vec![INSTALLED_CAPABILITY_FILE.to_string()],
        "exactly one capability file may match an installed label; matching files: {matching:?}"
    );

    let files = capability_files();
    let (_, installed) = files
        .iter()
        .find(|(name, _)| name.as_str() == INSTALLED_CAPABILITY_FILE)
        .expect("the installed-tier capability file exists");

    assert_eq!(
        installed.get("identifier").and_then(Value::as_str),
        Some(INSTALLED_CAPABILITY_IDENTIFIER)
    );
    let windows: Vec<&str> = installed
        .get("windows")
        .and_then(Value::as_array)
        .expect("the installed capability declares its `windows` reach explicitly")
        .iter()
        .map(|window| window.as_str().expect("every window entry is a string"))
        .collect();
    assert_eq!(
        windows,
        vec!["installed-*"],
        "the installed tier is the `installed-*` family, never a per-application label"
    );
    assert!(
        installed.get("webviews").is_none(),
        "the installed capability scopes by window LABEL only — a `webviews` entry would be a second reach surface"
    );
    assert!(
        installed.get("remote").is_none(),
        "the installed capability declares no `remote` reach — the companion host reaches no remote origin"
    );

    let permissions: Vec<&str> = installed
        .get("permissions")
        .and_then(Value::as_array)
        .expect("permissions is an array")
        .iter()
        .map(|permission| {
            permission
                .as_str()
                .expect("every permission entry is a string")
        })
        .collect();
    // R-3.1 — REPLACEMENT for the single-permission exact-set pin: the ordered
    // named companion-host permission set, compared as a SEQUENCE (G-494).
    assert_eq!(
        permissions,
        INSTALLED_CAPABILITY_PERMISSIONS.to_vec(),
        "the installed tier grants exactly the ordered eight-entry named companion-host \
         permission set"
    );
    assert_eq!(
        INSTALLED_CAPABILITY_PERMISSIONS.len(),
        8,
        "the authoritative named set is the eight entries the plan names"
    );

    // R-3.1 — REPLACEMENT for the "no core:*" clause: every `core:*` entry lies
    // within the named three-entry `core:event` allowlist, and the allowlist is
    // exactly the `core:*` entries of the authoritative array (G-590).
    for permission in &permissions {
        if permission.starts_with("core:") {
            assert!(
                INSTALLED_CAPABILITY_CORE_PERMISSIONS.contains(permission),
                "{permission} is a core:* outside the named companion-host event allowlist \
                 {INSTALLED_CAPABILITY_CORE_PERMISSIONS:?}"
            );
        }
    }
    let core_entries: Vec<&str> = INSTALLED_CAPABILITY_PERMISSIONS
        .iter()
        .copied()
        .filter(|permission| permission.starts_with("core:"))
        .collect();
    assert_eq!(
        core_entries,
        INSTALLED_CAPABILITY_CORE_PERMISSIONS.to_vec(),
        "the core allowlist is DERIVED from the authoritative named set: its three leading \
         core:event entries, in order"
    );
    assert!(
        permissions.iter().any(|permission| *permission == "core:event:allow-emit"),
        "core:event:allow-emit is a named entry of the companion-host set — the presence/teleport transport"
    );

    // The dispatcher's grant is a named entry of the set, and its command is
    // registered, listed and granted.
    assert_eq!(
        INSTALLED_CAPABILITY_PERMISSION,
        "allow-installed-app-invoke",
        "the permission naming rule is `allow-<command with - for _>`"
    );
    assert!(
        permissions.contains(&INSTALLED_CAPABILITY_PERMISSION),
        "the named set carries the dispatcher's one grant (allow-installed-app-invoke)"
    );
    assert!(
        COMMAND_MANIFEST.contains(&"installed_app_invoke"),
        "the dispatcher must be a COMMAND_MANIFEST entry"
    );
    let lib = include_str!("../lib.rs");
    assert!(
        lib.contains("installed_app_invoke"),
        "the dispatcher must be registered in lib.rs's generate_handler![]"
    );

    // Every named `allow-*` grant is granted in permissions/app/default.toml —
    // losing a grant denies that command everywhere.
    let built_in_grants = include_str!("../../permissions/app/default.toml");
    let named_allow_grants: Vec<&str> = permissions
        .iter()
        .copied()
        .filter(|permission| permission.starts_with("allow-"))
        .collect();
    assert_eq!(
        named_allow_grants,
        vec![
            "allow-companion-binding-get",
            "allow-companion-binding-teleport",
            "allow-installed-apps-list",
            "allow-llm-chat-with-status",
            "allow-installed-app-invoke",
        ],
        "the non-core permissions are exactly the named companion-host command grants, in order"
    );
    for permission in &named_allow_grants {
        let quoted = format!("\"{permission}\"");
        assert!(
            built_in_grants.contains(&quoted),
            "{permission} must be granted in permissions/app/default.toml: a named grant without \
             its shipped grant denies the command everywhere"
        );
    }
    for permission in &permissions {
        assert!(
            permission.starts_with("core:") || permission.starts_with("allow-"),
            "{permission} is neither a core:* entry nor an allow-* command grant — a permission \
             outside the two named shapes is a widening"
        );
    }

    // Spec #3502 ST-3 — the file is BYTE-IDENTICAL to the re-cut shipped literal
    // (the replacement for the #3504 byte pin; the file is edited by this slice,
    // so the literal is re-cut in the same change).
    let path = capabilities_dir().join(INSTALLED_CAPABILITY_FILE);
    let bytes = fs::read(&path)
        .unwrap_or_else(|error| panic!("{} is unreadable: {error}", path.display()));
    assert_eq!(
        bytes,
        INSTALLED_CAPABILITY_FILE_LITERAL.as_bytes(),
        "{INSTALLED_CAPABILITY_FILE} must be byte-identical to the re-cut shipped literal \
         (Spec #3502: the ordered eight-entry named companion-host permission set)"
    );
}

/// F-2.5 (4)/(6) — every OTHER capability matches no installed label, and stays
/// inside the built-in window class OR the overlay class (Spec #3383 G-O6).
///
/// The overlay pattern is allowed here as a PATTERN; that only ONE file may use
/// it, and that no file may span both classes, is pinned by G-O1/G-O4/G-O5 in
/// `audit_capability_set` — a pattern allowlist alone could not tell the two
/// apart.
#[test]
fn every_other_capability_matches_no_installed_label() {
    let mut allowed_patterns: Vec<&str> = BUILT_IN_WINDOW_PATTERNS.to_vec();
    allowed_patterns.push(OVERLAY_WINDOW_PATTERN);
    for (name, capability) in capability_files() {
        if name == INSTALLED_CAPABILITY_FILE {
            continue;
        }
        assert!(
            !matches_any(&capability, INSTALLED_PROBE),
            "{name} matches {INSTALLED_PROBE}; only {INSTALLED_CAPABILITY_FILE} may reach the installed tier"
        );
        assert!(
            !matches_any(&capability, "installed-"),
            "{name} matches the bare installed prefix"
        );

        let patterns = window_patterns(&capability);
        assert!(
            !patterns.is_empty(),
            "{name} declares no windows and no webviews, so its reach cannot be read off its own declaration"
        );
        for pattern in &patterns {
            assert!(
                allowed_patterns.contains(&pattern.as_str()),
                "{name} declares the window pattern {pattern:?}, which is outside the built-in \
                 class and the overlay class"
            );
        }
    }
}

/// The built-in class keeps its full surface: `app-commands.json` still targets
/// all four built-in labels and still references the app-manifest default set.
#[test]
fn the_built_in_capability_still_targets_the_whole_built_in_class() {
    let files = capability_files();
    let (_, built_in) = files
        .iter()
        .find(|(name, _)| name.as_str() == "app-commands.json")
        .expect("capabilities/app-commands.json exists");

    assert_eq!(window_patterns(built_in), BUILT_IN_WINDOW_PATTERNS.to_vec());
    let permissions: Vec<&str> = built_in
        .get("permissions")
        .and_then(Value::as_array)
        .expect("permissions is an array")
        .iter()
        .filter_map(Value::as_str)
        .collect();
    assert_eq!(
        permissions,
        vec!["default"],
        "the built-in class reaches the app-manifest default permission set"
    );
    assert!(
        !permissions.iter().any(|permission| permission.starts_with("allow-")),
        "the built-in grant stays the SET reference, not a per-command list — the set is what keeps tier 1 unreduced"
    );
}

/// R-3.2 / F-26 — the ACL no-widening check WITH its reddening controls.
///
/// A guard merely green on the shipped tree is not evidence (G-520), so each
/// widening is applied to a fixture copy of the committed set and must produce
/// its NAMED violation. The controls are the four shapes R-3.2 names: an
/// undeclared `allow-*` grant (two shapes), a `*` window pattern, a `core:*`
/// outside the named companion-host event allowlist, and a second capability
/// matching `installed-*`.
#[test]
fn the_acl_audit_passes_the_shipped_set_and_reddens_on_each_widening() {
    let real = capability_files();
    assert_eq!(
        audit_capability_set(&real),
        Vec::<String>::new(),
        "the shipped capability set is exactly the committed shape"
    );

    // (a) An UNDECLARED `allow-*` grant reaches the installed tier — two shapes:
    // a lifecycle command grant and an STT grant. Neither is a member of the
    // named companion-host set, so each must be the NAMED violation.
    for undeclared in ["allow-installed-app-remove", "allow-stt-start"] {
        let widened = mutated_installed_capability_set(&real, |capability| {
            capability["permissions"]
                .as_array_mut()
                .expect("permissions is an array")
                .push(Value::from(undeclared));
        });
        let violations = audit_capability_set(&widened);
        assert!(
            violations
                .iter()
                .any(|violation| violation.contains("the named companion-host permission set")),
            "an undeclared {undeclared} grant must redden the named companion-host permission \
             set, got {violations:?}"
        );
    }

    // (b) A `*` window pattern widens the installed tier to EVERY window.
    let wildcard_window = mutated_installed_capability_set(&real, |capability| {
        capability["windows"] = Value::from(vec!["*"]);
    });
    let violations = audit_capability_set(&wildcard_window);
    assert!(
        violations
            .iter()
            .any(|violation| violation.contains("installed-* family")),
        "a `*` window pattern must be a named violation, got {violations:?}"
    );

    // (c) A `core:*` OUTSIDE the named companion-host event allowlist.
    let core_grant = mutated_installed_capability_set(&real, |capability| {
        capability["permissions"]
            .as_array_mut()
            .expect("permissions is an array")
            .push(Value::from("core:window:allow-create"));
    });
    let violations = audit_capability_set(&core_grant);
    assert!(
        violations
            .iter()
            .any(|violation| violation
                .contains("core:* outside the named companion-host event allowlist")),
        "a core:* outside the named event allowlist must be the named violation, got {violations:?}"
    );

    // (d) A SECOND capability matching `installed-*`.
    let installed = real
        .iter()
        .find(|(name, _)| name.as_str() == INSTALLED_CAPABILITY_FILE)
        .expect("the installed-tier capability exists")
        .1
        .clone();
    let mut second_capability = real.clone();
    second_capability.push(("installed-app-commands-copy.json".to_string(), installed));
    let violations = audit_capability_set(&second_capability);
    assert!(
        violations
            .iter()
            .any(|violation| violation.contains("exactly one capability may match an installed label")),
        "a second capability matching installed-* must be a named violation, got {violations:?}"
    );

    // The shipped set is untouched by the controls and still green in the same
    // run (the restore control, G-447).
    assert_eq!(
        audit_capability_set(&real),
        Vec::<String>::new(),
        "the shipped capability set is untouched by the controls and still green"
    );
}

// ── Spec #3383 ST-2 — G-O1…G-O8 on the real tree, and the controls C1…C11 ────

/// Apply `mutate` to a COPY of ANY capability file inside `files` (the shipped
/// file is never touched — G-447).
fn mutated_capability_set(
    files: &[(String, Value)],
    file: &str,
    mutate: impl FnOnce(&mut Value),
) -> Vec<(String, Value)> {
    let mut copy = files.to_vec();
    let index = copy
        .iter()
        .position(|(name, _)| name.as_str() == file)
        .unwrap_or_else(|| panic!("the capability file {file} exists"));
    mutate(&mut copy[index].1);
    copy
}

fn permissions_of(capability: &Value) -> Vec<&str> {
    capability
        .get("permissions")
        .and_then(Value::as_array)
        .map(|values| values.iter().filter_map(Value::as_str).collect())
        .unwrap_or_default()
}

fn has_violation(violations: &[String], needle: &str) -> bool {
    violations.iter().any(|violation| violation.contains(needle))
}

/// G-O1…G-O8 on the REAL tree: the overlay is exactly ONE capability, matching
/// exactly the one overlay label, holding exactly the SEVEN ordered permissions,
/// with the built-in and installed classes byte-unchanged. This is C10's
/// non-vacuity close as well: the shipped set produces ZERO violations.
#[test]
fn the_overlay_class_is_exactly_the_committed_third_class() {
    let real = capability_files();
    assert_eq!(
        audit_capability_set(&real),
        Vec::<String>::new(),
        "the shipped capability set is exactly the committed shape (G-O1…G-O8)"
    );

    // G-O1 — exactly one capability matches the overlay label, and it is the file.
    assert_eq!(
        matching_files(OVERLAY_PROBE),
        vec![OVERLAY_CAPABILITY_FILE.to_string()],
        "exactly one capability may reach the overlay class"
    );

    let (_, overlay) = real
        .iter()
        .find(|(name, _)| name.as_str() == OVERLAY_CAPABILITY_FILE)
        .expect("capabilities/overlay-commands.json exists");

    // G-O2 — the exact ordered window list, and no second reach surface.
    assert_eq!(
        overlay.get("identifier").and_then(Value::as_str),
        Some(OVERLAY_CAPABILITY_IDENTIFIER)
    );
    assert_eq!(
        window_patterns(overlay),
        vec![OVERLAY_WINDOW_PATTERN.to_string()],
        "the overlay capability targets exactly the overlay window class"
    );
    assert!(
        overlay.get("webviews").is_none(),
        "the overlay capability scopes by window LABEL only"
    );

    // G-O3 — the SEVEN permissions, compared as a SEQUENCE (G-494).
    assert_eq!(permissions_of(overlay), OVERLAY_CAPABILITY_PERMISSIONS.to_vec());
    assert_eq!(OVERLAY_CAPABILITY_PERMISSIONS.len(), 7);
    assert!(
        !permissions_of(overlay).contains(&"allow-llm-chat"),
        "allow-llm-chat is deliberately absent: no production caller reaches it"
    );
    assert!(
        !permissions_of(overlay)
            .iter()
            .any(|permission| *permission == "core:default"
                || permission.starts_with("core:window:")
                || *permission == "core:event:allow-emit"),
        "the overlay holds no core:* beyond the two event-channel entries"
    );

    // G-O7 — the built-in class is unchanged.
    let (_, built_in) = real
        .iter()
        .find(|(name, _)| name.as_str() == "app-commands.json")
        .expect("capabilities/app-commands.json exists");
    assert_eq!(window_patterns(built_in), BUILT_IN_WINDOW_PATTERNS.to_vec());
    assert_eq!(permissions_of(built_in), vec!["default"]);
}

/// C1 — a SECOND capability file matching the overlay label.
#[test]
fn control_c1_a_second_overlay_capability_reddens_g_o1() {
    let real = capability_files();
    let overlay = real
        .iter()
        .find(|(name, _)| name.as_str() == OVERLAY_CAPABILITY_FILE)
        .expect("the overlay capability exists")
        .1
        .clone();
    let mut copy = real.clone();
    copy.push(("overlay-commands-copy.json".to_string(), overlay));

    let violations = audit_capability_set(&copy);
    assert!(
        has_violation(
            &violations,
            "overlay-class reach: exactly one capability may match"
        ),
        "a second overlay capability must be a named G-O1 violation, got {violations:?}"
    );
}

/// C2 — `app-commands.json` gains the overlay label. THE control that matters
/// most: this is the shape that hands the overlay the union of the built-in
/// surface and the dev bridge, and it passes every functional test.
#[test]
fn control_c2_app_commands_gaining_the_overlay_label_reddens_g_o4_and_g_o5() {
    let real = capability_files();
    let mutated = mutated_capability_set(&real, "app-commands.json", |capability| {
        capability["windows"]
            .as_array_mut()
            .expect("windows is an array")
            .push(Value::from(OVERLAY_WINDOW_PATTERN));
    });

    let violations = audit_capability_set(&mutated);
    assert!(
        has_violation(&violations, "matches the overlay class"),
        "G-O4 must redden when a built-in capability reaches the overlay, got {violations:?}"
    );
    assert!(
        has_violation(
            &violations,
            "spans both the built-in and the overlay class"
        ),
        "G-O5 must redden when a built-in capability reaches the overlay, got {violations:?}"
    );
}

/// C3 — `default.json` (or `mcp-bridge-dev.json`) gains the overlay label.
#[test]
fn control_c3_default_json_gaining_the_overlay_label_reddens_g_o4_and_g_o5() {
    let real = capability_files();
    let mutated = mutated_capability_set(&real, "default.json", |capability| {
        capability["windows"]
            .as_array_mut()
            .expect("windows is an array")
            .push(Value::from(OVERLAY_WINDOW_PATTERN));
    });

    let violations = audit_capability_set(&mutated);
    assert!(
        has_violation(&violations, "matches the overlay class"),
        "G-O4 must redden, got {violations:?}"
    );
    assert!(
        has_violation(
            &violations,
            "spans both the built-in and the overlay class"
        ),
        "G-O5 must redden, got {violations:?}"
    );
}

/// C4 — the overlay capability declares `windows: ["*"]`.
#[test]
fn control_c4_a_wildcard_overlay_window_reddens_g_o2() {
    let real = capability_files();
    let mutated = mutated_capability_set(&real, OVERLAY_CAPABILITY_FILE, |capability| {
        capability["windows"] = Value::from(vec!["*"]);
    });

    let violations = audit_capability_set(&mutated);
    assert!(
        has_violation(&violations, "windows must be exactly"),
        "G-O2 must redden on a `*` window, got {violations:?}"
    );
    assert!(
        has_violation(
            &violations,
            "spans both the built-in and the overlay class"
        ),
        "a `*` window also spans both classes (G-O5), got {violations:?}"
    );
}

/// C5 — the overlay capability gains `core:default`.
#[test]
fn control_c5_core_default_on_the_overlay_reddens_g_o3() {
    let real = capability_files();
    let mutated = mutated_capability_set(&real, OVERLAY_CAPABILITY_FILE, |capability| {
        capability["permissions"]
            .as_array_mut()
            .expect("permissions is an array")
            .push(Value::from("core:default"));
    });

    let violations = audit_capability_set(&mutated);
    assert!(
        has_violation(&violations, "permissions must be exactly the SEVEN ordered"),
        "G-O3 must redden on an eighth permission, got {violations:?}"
    );
}

/// C6 — the overlay capability gains `core:window:allow-create`.
#[test]
fn control_c6_core_window_on_the_overlay_reddens_g_o3() {
    let real = capability_files();
    let mutated = mutated_capability_set(&real, OVERLAY_CAPABILITY_FILE, |capability| {
        capability["permissions"]
            .as_array_mut()
            .expect("permissions is an array")
            .push(Value::from("core:window:allow-create"));
    });

    let violations = audit_capability_set(&mutated);
    assert!(
        has_violation(&violations, "permissions must be exactly the SEVEN ordered"),
        "G-O3 must redden on a core:window grant, got {violations:?}"
    );
}

/// C7 — the overlay capability gains `allow-installed-app-invoke`.
#[test]
fn control_c7_installed_invoke_on_the_overlay_reddens_g_o3() {
    let real = capability_files();
    let mutated = mutated_capability_set(&real, OVERLAY_CAPABILITY_FILE, |capability| {
        capability["permissions"]
            .as_array_mut()
            .expect("permissions is an array")
            .push(Value::from(INSTALLED_CAPABILITY_PERMISSION));
    });

    let violations = audit_capability_set(&mutated);
    assert!(
        has_violation(&violations, "permissions must be exactly the SEVEN ordered"),
        "G-O3 must redden on the installed tier's grant, got {violations:?}"
    );
}

/// C8 — a capability declares a pattern outside both classes.
#[test]
fn control_c8_an_out_of_class_window_pattern_reddens_g_o6() {
    let real = capability_files();
    let mutated = mutated_capability_set(&real, "mcp-bridge-dev.json", |capability| {
        capability["windows"]
            .as_array_mut()
            .expect("windows is an array")
            .push(Value::from("other-*"));
    });

    let violations = audit_capability_set(&mutated);
    assert!(
        has_violation(
            &violations,
            "outside the built-in class and the overlay class"
        ),
        "G-O6 must redden on an out-of-class pattern, got {violations:?}"
    );
}

/// C9 — the shipped installed-tier widenings, re-proven against the re-cut
/// audit (Spec #3502 ST-3: against the named companion-host set, an undeclared
/// `allow-*` grant, a `*` window and a `core:*` outside the named event
/// allowlist each still redden G-O8).
#[test]
fn control_c9_the_installed_tier_widenings_still_redden_g_o8() {
    let real = capability_files();

    let undeclared_grant = mutated_installed_capability_set(&real, |capability| {
        capability["permissions"]
            .as_array_mut()
            .expect("permissions is an array")
            .push(Value::from("allow-installed-app-remove"));
    });
    let violations = audit_capability_set(&undeclared_grant);
    assert!(
        has_violation(&violations, "the named companion-host permission set"),
        "an undeclared allow-* grant must redden G-O8, got {violations:?}"
    );

    let wildcard = mutated_installed_capability_set(&real, |capability| {
        capability["windows"] = Value::from(vec!["*"]);
    });
    let violations = audit_capability_set(&wildcard);
    assert!(
        has_violation(&violations, "installed-* family"),
        "a `*` installed window must redden G-O8, got {violations:?}"
    );

    let core_grant = mutated_installed_capability_set(&real, |capability| {
        capability["permissions"]
            .as_array_mut()
            .expect("permissions is an array")
            .push(Value::from("core:window:allow-create"));
    });
    let violations = audit_capability_set(&core_grant);
    assert!(
        has_violation(
            &violations,
            "core:* outside the named companion-host event allowlist"
        ),
        "a core:* outside the named event allowlist must redden G-O8, got {violations:?}"
    );
}

// ---------------------------------------------------------------------------
// Spec #3503 ST-6 — the FOLDER-SOURCE boundary assertions (AC4 / R-4.5)
// ---------------------------------------------------------------------------
//
// The installed tier gained a SECOND source: an app folder read straight from a
// user-chosen addon folder (no archive, no copy, no `record.json`). AC4 requires
// the guardrails to assert that this second source travels the SAME authority
// path as a zip install — the boundary is single, not doubled. These assertions
// are ADDITIVE: the folder-source assertions below are unchanged. (Spec #3502
// ST-3 re-cut `capabilities/installed-app-commands.json` to the ordered
// eight-entry named companion-host permission set, so the file is no longer the
// #3146 single-command shape and its byte pin is re-cut above; the folder-source
// assertions themselves are untouched.)

/// The addon-root vocabulary the folder source resolves through — the tokens the
/// plan's §B/§D name for the addon arm (`addon_folder.rs`'s config, `addon_source.rs`'s
/// discovery + resolution). A module that resolves the addon root carries at
/// least one of these.
const ADDON_ROOT_TOKENS: [&str; 6] = [
    "addon_folder",
    "ADDON_FOLDER",
    "read_addon_folder",
    "scan_addon_apps",
    "addon_root",
    "AddonFolder",
];

/// A module file name that belongs to the FOLDER source (the addon arm): any
/// `addon*.rs` — `addon_folder.rs` (the persisted config) and `addon_source.rs`
/// (the discovery + resolution half) are the plan's two, whichever lands first.
fn is_addon_source_module(name: &str) -> bool {
    name.starts_with("addon")
}

/// The installed-apps module directory — the ONE place an installed application
/// is listed, resolved, served and opened.
fn installed_apps_dir() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("src/applications/installed_apps")
}

/// The PRODUCT source of every `.rs` module in the installed-apps directory, by
/// file name, with the `#[cfg(test)]` half stripped (the tests are not product
/// code).
///
/// Read at RUNTIME, deliberately: a compile-time `include_str!` of a module a
/// sibling capsule is still landing would make the guard fail to BUILD, so the
/// assertion is armed over whatever .rs files the tree currently carries.
fn installed_apps_product_sources() -> Vec<(String, String)> {
    let dir = installed_apps_dir();
    let entries = fs::read_dir(&dir).unwrap_or_else(|error| {
        panic!(
            "installed-apps dir {} is unreadable: {error}",
            dir.display()
        )
    });
    let mut files: Vec<PathBuf> = entries
        .flatten()
        .map(|entry| entry.path())
        .filter(|path| path.extension().and_then(|ext| ext.to_str()) == Some("rs"))
        .collect();
    files.sort();
    files
        .into_iter()
        .map(|path| {
            let name = path
                .file_name()
                .and_then(|name| name.to_str())
                .expect("a utf-8 file name")
                .to_string();
            let text = fs::read_to_string(&path)
                .unwrap_or_else(|error| panic!("{} is unreadable: {error}", path.display()));
            let product = text
                .find("#[cfg(test)]")
                .map(|split| &text[..split])
                .unwrap_or(text.as_str())
                .to_string();
            (name, product)
        })
        .collect()
}

/// Does this product source READ an install record (`record.json`)?
///
/// The two real read shapes only (`store::read_record` / `scheme::verify_install`),
/// never the file-name constant a module may merely declare.
fn reads_an_install_record(source: &str) -> bool {
    source.contains("read_record(") || source.contains("verify_install(")
}

/// Does this product source resolve the REGISTRY root (`<data_dir>/installed-apps`)?
fn resolves_the_registry_root(source: &str) -> bool {
    source.contains("install_root(") || source.contains("app_dir(")
}

/// Does this product source resolve the ADDON root?
fn resolves_the_addon_root(source: &str) -> bool {
    ADDON_ROOT_TOKENS.iter().any(|token| source.contains(token))
}

/// The folder-source boundary audit (R-4.5(i)): one NAMED violation per
/// departure from "the addon arm resolves through the addon root ALONE and reads
/// no `record.json`".
///
/// # Why this is a separate, PURE predicate
///
/// The property is the same one the committed tests assert on the real tree, but
/// a guard merely green on the shipped tree is not evidence (G-520): taking the
/// parsed source set as an argument lets the controls apply each departure to a
/// **synthetic copy** and assert the violation it produces, without ever writing
/// a shipped file (G-447). `installed_apps_product_sources()` is the real
/// tree's feeder.
///
/// Two properties, both stated POSITIVELY so a control can assert the exact one
/// it broke:
///
/// 1. **The record read is REGISTRY-BOUND** — a folder-sourced app has no
///    `record.json`, so wherever the product source reads one, that module must
///    be resolving the registry root.
/// 2. **The addon module is registry-AGNOSTIC** — no `addon*` module reads a
///    record, and the module that carries the folder source resolves it through
///    the addon root.
fn audit_folder_source_boundary(sources: &[(String, String)]) -> Vec<String> {
    let mut violations = Vec::new();

    for (name, source) in sources {
        if reads_an_install_record(source) && !resolves_the_registry_root(source) {
            violations.push(format!(
                "{name}: reads an install record (`record.json`) without resolving the registry \
                 root — a folder-sourced app has no record, so this is an addon arm reaching a \
                 record it must never read"
            ));
        }
    }

    for (name, source) in sources {
        if !is_addon_source_module(name) {
            continue;
        }
        if reads_an_install_record(source) {
            violations.push(format!(
                "{name}: the addon arm reads a `record.json`; a folder-sourced app's bytes are \
                 read straight from the addon root and are never recorded"
            ));
        }
        if !resolves_the_addon_root(source) {
            violations.push(format!(
                "{name}: the addon arm does not resolve the addon root; a folder-sourced app must \
                 resolve through the addon root ALONE"
            ));
        }
    }

    violations
}

/// The installed-window build audit (Spec #3502 ST-3 re-cut of R-4.5(ii)): the
/// installed tier mints its window in exactly ONE place, and that place is the
/// Fredo-bundle HOST ROUTE — `WebviewUrl::App(installed_app_host_route(..))`
/// (R-3.1).
///
/// The property is the ONE-BUILDER invariant: the installed tier builds its
/// window in exactly ONE `WebviewWindowBuilder::new(` site, that site is the
/// host route (`WebviewUrl::App(installed_app_host_route(..))`), no installed
/// source builds a window at `WebviewUrl::External`, and the route helper's
/// format literal `index.html?view={INSTALLED_APP_HOST_VIEW}&id=` is present.
/// A folder-sourced app therefore arrives on the SAME host-route build as any
/// installed one — which is what makes "like any installed one" a mechanical
/// claim rather than a promise.
///
/// Spec #3502 ST-3 REPLACEMENT: the pre-change pin required the one site to be
/// `WebviewUrl::External`; the host-route pin replaces it (the inverted control
/// in the test reddens when the build is reverted to `WebviewUrl::External`).
fn audit_installed_window_build(sources: &[(String, String)]) -> Vec<String> {
    let mut violations = Vec::new();
    let mut builder_sites = 0usize;
    let mut external_urls = 0usize;
    let mut app_urls = 0usize;
    let mut host_route_urls = 0usize;
    let mut route_literals = 0usize;
    for (name, source) in sources {
        builder_sites += source.matches("WebviewWindowBuilder::new(").count();
        external_urls += source.matches("WebviewUrl::External(").count();
        app_urls += source.matches("WebviewUrl::App(").count();
        host_route_urls += source.matches("WebviewUrl::App(installed_app_host_route(").count();
        if source.contains("index.html?view={INSTALLED_APP_HOST_VIEW}&id=") {
            route_literals += 1;
        }
        // Every `WebviewUrl::App(` build must carry the host-route helper as its
        // argument — a bare literal or another helper is a second route.
        let mut rest = source.as_str();
        while let Some(index) = rest.find("WebviewUrl::App(") {
            let after = &rest[index + "WebviewUrl::App(".len()..];
            if !after.starts_with("installed_app_host_route(") {
                violations.push(format!(
                    "{name}: builds a window at WebviewUrl::App with an argument that is not the \
                     host route installed_app_host_route(..) — the installed window is the ONE \
                     host-route build (R-3.1)"
                ));
            }
            rest = after;
        }
    }
    if builder_sites != 1 {
        violations.push(format!(
            "exactly ONE installed window-build site is allowed (WebviewWindowBuilder::new), found \
             {builder_sites}"
        ));
    }
    if external_urls != 0 {
        violations.push(format!(
            "the installed tier must build NO WebviewUrl::External window, found {external_urls}"
        ));
    }
    if app_urls != 1 {
        violations.push(format!(
            "the ONE installed window-build site must be built at \
             WebviewUrl::App(installed_app_host_route(..)), found {app_urls} WebviewUrl::App( sites"
        ));
    }
    if host_route_urls != 1 {
        violations.push(format!(
            "the ONE WebviewUrl::App( build must carry installed_app_host_route(..), found \
             {host_route_urls}"
        ));
    }
    if route_literals != 1 {
        violations.push(format!(
            "the host route helper's format literal `index.html?view={{INSTALLED_APP_HOST_VIEW}}&id=` \
             must be present exactly once, found {route_literals}"
        ));
    }
    violations
}

/// R-4.5(i) / ST-6 — the addon arm resolves through the addon root ALONE and
/// reads no `record.json`.
///
/// The control is the mutation row: an addon module that READS A RECORD reddens
/// the named assertion, and so does an addon module that resolves no addon root.
///
/// CONFIRMED (Spec #3503 wave-C, tip `7b55506`): ST-1/ST-2 landed the addon seam
/// (`addon_folder.rs`, `addon_source.rs`), so the addon clause below is asserted
/// over the LANDED modules — not merely armed.
#[test]
fn the_addon_arm_resolves_through_the_addon_root_alone_and_reads_no_record() {
    let real = installed_apps_product_sources();

    // Non-vacuity: the instrument can SEE a record read — the shipped open
    // resolution reads one. A guard whose feeder never produced a record read
    // could not tell "the addon arm reads none" from "nothing is read at all"
    // (G-430).
    assert!(
        real.iter()
            .any(|(name, source)| name == "window.rs" && reads_an_install_record(source)),
        "the open resolution must read an install record, or the instrument is dead"
    );

    // The addon arm's OWN modules are in the feeder, so the addon clause is
    // asserted over the LANDED seam rather than skipped (G-435/G-520): ST-1/ST-2
    // landed `addon_folder.rs` and `addon_source.rs`, the two modules the plan's
    // API Contracts B/D name. Without this, deleting them would leave the addon
    // clause vacuously green — the exact reading this guard exists to refuse.
    for module in ["addon_folder.rs", "addon_source.rs"] {
        assert!(
            real.iter().any(|(name, _)| name == module),
            "the addon arm's module {module} must be in the feeder, or the addon clause is vacuous"
        );
    }

    assert_eq!(
        audit_folder_source_boundary(&real),
        Vec::<String>::new(),
        "the shipped folder-source boundary is exactly the committed shape"
    );

    // CONTROL (a): a synthetic addon module that READS A RECORD reddens.
    let mut record_reading_addon = real.clone();
    record_reading_addon.push((
        "addon_source.rs".to_string(),
        "fn scan_addon_apps(dir: &Path) { let _ = store::read_record(dir); }".to_string(),
    ));
    let violations = audit_folder_source_boundary(&record_reading_addon);
    assert!(
        violations
            .iter()
            .any(|violation| violation.contains("the addon arm reads a `record.json`")),
        "an addon module reading a record must redden, got {violations:?}"
    );

    // CONTROL (b): an addon module that resolves NO addon root reddens.
    let mut rootless_addon = real.clone();
    rootless_addon.push((
        "addon_folder.rs".to_string(),
        "pub fn read(registry: &Path) { let _ = registry; }".to_string(),
    ));
    let violations = audit_folder_source_boundary(&rootless_addon);
    assert!(
        violations
            .iter()
            .any(|violation| violation.contains("does not resolve the addon root")),
        "an addon module that resolves no addon root must redden, got {violations:?}"
    );

    // CONTROL (c): a record read OUTSIDE the registry resolution reddens the
    // registry-bound clause.
    let mut stray_record_read = real.clone();
    stray_record_read.push((
        "stray.rs".to_string(),
        "fn peek(dir: &Path) { let _ = store::read_record(dir); }".to_string(),
    ));
    let violations = audit_folder_source_boundary(&stray_record_read);
    assert!(
        violations
            .iter()
            .any(|violation| violation.contains("without resolving the registry root")),
        "a record read outside the registry resolution must redden, got {violations:?}"
    );

    // The shipped source was never touched by the controls (G-447).
    assert_eq!(
        audit_folder_source_boundary(&real),
        Vec::<String>::new()
    );
}

/// R-4.5(ii) / Spec #3502 ST-3 — a folder-sourced app's window is built at the
/// Fredo-bundle HOST ROUTE like any installed one (the REPLACEMENT assertion for
/// the removed `WebviewUrl::External` window-build pin).
///
/// The control is the INVERTED mutation row: replacing the host-route build with
/// `WebviewUrl::External(` reddens the named assertion (the pre-change world),
/// and an internal `WebviewUrl::App(` argument that is not the host-route helper
/// reddens too.
#[test]
fn a_folder_sourced_apps_window_is_built_at_the_host_route_like_any_installed_one() {
    let real = installed_apps_product_sources();
    assert!(
        real.iter().any(|(name, source)| name == "window.rs"
            && source.contains("WebviewWindowBuilder::new(")),
        "the installed-apps product source (window.rs) is unreadable"
    );
    assert!(
        real.iter().any(|(name, source)| name == "window.rs"
            && source.contains("WebviewUrl::App(installed_app_host_route(")),
        "the installed-apps product source must carry the ONE host-route build \
         (WebviewUrl::App(installed_app_host_route(..)))"
    );

    assert_eq!(
        audit_installed_window_build(&real),
        Vec::<String>::new(),
        "every installed window (folder-sourced included) is built at the host route \
         WebviewUrl::App(installed_app_host_route(..))"
    );

    // CONTROL (a) — the INVERTED mutation: the build reverted to
    // `WebviewUrl::External(` reddens. The mutation is applied to a fixture COPY
    // — the shipped source is never touched (G-447).
    let external_url: Vec<(String, String)> = real
        .iter()
        .map(|(name, source)| {
            if name == "window.rs" {
                (
                    name.clone(),
                    source.replace(
                        "WebviewUrl::App(installed_app_host_route(",
                        "WebviewUrl::External(",
                    ),
                )
            } else {
                (name.clone(), source.clone())
            }
        })
        .collect();
    let violations = audit_installed_window_build(&external_url);
    assert!(
        violations
            .iter()
            .any(|violation| violation.contains("must build NO WebviewUrl::External")),
        "a reverted WebviewUrl::External( window build must redden, got {violations:?}"
    );
    assert!(
        violations
            .iter()
            .any(|violation| violation.contains("must be built at WebviewUrl::App")),
        "a reverted build leaves zero host-route WebviewUrl::App( sites, got {violations:?}"
    );

    // CONTROL (b) — a `WebviewUrl::App(` whose argument is NOT the host-route
    // helper reddens the argument check (a second route, not the ONE host route).
    let other_app_url: Vec<(String, String)> = real
        .iter()
        .map(|(name, source)| {
            if name == "window.rs" {
                (
                    name.clone(),
                    source.replace(
                        "WebviewUrl::App(installed_app_host_route(",
                        "WebviewUrl::App(installed_app_document_url(",
                    ),
                )
            } else {
                (name.clone(), source.clone())
            }
        })
        .collect();
    let violations = audit_installed_window_build(&other_app_url);
    assert!(
        violations
            .iter()
            .any(|violation| violation.contains("argument that is not the host route")),
        "a WebviewUrl::App( build carrying another argument must redden, got {violations:?}"
    );

    // The shipped source is untouched by the controls (G-447).
    assert_eq!(audit_installed_window_build(&real), Vec::<String>::new());
}

// ---------------------------------------------------------------------------
// Spec #3504 ST-6 — the local backend's boundary guardrails (R-4.1, R-4.2)
// ---------------------------------------------------------------------------
//
// The installed tier gained a HOST-INITIATED capability (`high-risk.local-backend`):
// a third-party app's declared local backend runs host-side, with the user's own
// OS privileges. These guards assert the boundary the feature promises — the
// local backend adds no command, no capability and no permission; the spawn is
// direct and path-free; the per-document CSP is the baseline plus ONE exact
// port; the capability vocabulary is the five ids with exactly one host-only id;
// and the manifest pin is recorded and verified. Every guard is green on the
// shipped tree AND paired with a reddening control (G-520), and each absence pin
// is a positive assertion over the shipped input so it can fail on absence
// (G-469).

/// R-4.1 absence pins: the local backend adds NO command, NO capability file and
/// NO permission grant.
///
/// Pure over the three inputs so each control mutates a COPY of the shipped data
/// and never edits a shipped file (G-447).
fn audit_local_backend_absence(
    manifest: &[&str],
    capability_file_names: &[String],
    app_permissions: &str,
) -> Vec<String> {
    let mut violations = Vec::new();

    for command in manifest {
        if command.contains("local_backend") || command.starts_with("installed_app_backend_") {
            violations.push(format!(
                "COMMAND_MANIFEST gained the local-backend command {command}: the local backend \
                 is host-internal and adds no command, no permission and no capability (R-4.1)"
            ));
        }
    }

    let mut found: Vec<&str> = capability_file_names.iter().map(String::as_str).collect();
    found.sort_unstable();
    let mut expected = SHIPPED_CAPABILITY_FILES.to_vec();
    expected.sort_unstable();
    if found != expected {
        violations.push(format!(
            "capabilities/ must hold exactly the five shipped files {expected:?}, found {found:?}"
        ));
    }

    if app_permissions.contains("allow-installed-app-backend") {
        violations.push(
            "permissions/app/default.toml gained an allow-installed-app-backend* grant: the \
             local backend adds no command and no grant (R-4.1)"
                .to_string(),
        );
    }

    violations
}

/// Extract the argument text of every `std::process::Command::new(<arg>)` call
/// in `source`, by balanced-parenthesis scan. Returns `(arguments, balanced)`;
/// an unbalanced call is a violation, never a silent skip (G-468).
fn command_new_arguments(source: &str) -> (Vec<String>, bool) {
    let mut arguments = Vec::new();
    let mut balanced = true;
    let mut rest = source;
    while let Some(index) = rest.find(COMMAND_NEW_CALL) {
        let after = &rest[index + COMMAND_NEW_CALL.len()..];
        let mut depth = 1usize;
        let mut end = None;
        for (offset, character) in after.char_indices() {
            match character {
                '(' => depth += 1,
                ')' => {
                    depth -= 1;
                    if depth == 0 {
                        end = Some(offset);
                        break;
                    }
                }
                _ => {}
            }
        }
        let Some(end) = end else {
            balanced = false;
            arguments.push(after.trim().to_string());
            break;
        };
        arguments.push(after[..end].trim().to_string());
        rest = &after[end + 1..];
    }
    (arguments, balanced)
}

/// R-2.1 — the local backend's spawn is DIRECT and PATH-FREE.
///
/// Exactly two `std::process::Command::new(` calls: the launch's program is the
/// resolved-entry expression (`entry_absolute`, never a string literal and never
/// a bare name) and the stop call is the literal `"taskkill"`; no shell or
/// interpreter literal appears in a spawn position; no `/c` or `/C` shell flag.
fn audit_local_backend_spawn(source: &str) -> Vec<String> {
    let mut violations = Vec::new();
    let (arguments, balanced) = command_new_arguments(source);
    if !balanced {
        violations.push(
            "a std::process::Command::new( call is unbalanced: its program expression cannot be \
             read"
                .to_string(),
        );
    }
    if arguments.len() != 2 {
        violations.push(format!(
            "exactly two std::process::Command::new( calls are allowed in local_backend.rs (the \
             launch and the stop), found {}",
            arguments.len()
        ));
    }

    let mut launches = 0usize;
    let mut stops = 0usize;
    for argument in &arguments {
        if argument == "\"taskkill\"" {
            stops += 1;
            continue;
        }
        if argument.starts_with('"') {
            violations.push(format!(
                "a spawn call's program is a string literal ({argument}): only the stop's \
                 \"taskkill\" may be a literal — the launch is the resolved-entry expression \
                 (never a literal, never a bare name)"
            ));
            continue;
        }
        if argument.is_empty() {
            violations.push("a spawn call carries no program expression".to_string());
            continue;
        }
        launches += 1;
    }
    if launches != 1 {
        violations.push(format!(
            "exactly one launch call on the resolved-entry expression is required \
             (non-vacuity), found {launches}"
        ));
    }
    if stops != 1 {
        violations.push(format!(
            "the stop call must be the literal \"taskkill\" (Windows tree kill), found {stops}"
        ));
    }

    for argument in &arguments {
        let program = argument.trim_matches('"');
        if FORBIDDEN_SPAWN_LITERALS
            .iter()
            .any(|forbidden| program.eq_ignore_ascii_case(forbidden))
        {
            violations.push(format!(
                "a spawn position names the shell/interpreter {argument}: the launch is direct, \
                 with no shell, no command string and no PATH lookup (R-2.1)"
            ));
        }
    }

    for flag in [".arg(\"/c\")", ".arg(\"/C\")", "\"/c\"", "\"/C\""] {
        if source.contains(flag) {
            violations.push(format!(
                "the local backend spawn carries the shell flag {flag}: there is no shell (R-2.1)"
            ));
        }
    }

    violations
}

/// R-4.1 — the capability vocabulary is the FIVE ordered ids, and the host-only
/// set is the ordered one-member set.
///
/// Pure over the three collections so the controls can feed a synthetic sixth
/// id and a synthetic second host-only arm without touching the closed enum.
fn audit_capability_id_set(
    ids: &[CapabilityId],
    dispatched: &[CapabilityId],
    host_only: &[CapabilityId],
) -> Vec<String> {
    let mut violations = Vec::new();

    let names: Vec<&str> = ids.iter().map(|id| id.as_str()).collect();
    if names != EXPECTED_CAPABILITY_IDS.to_vec() {
        violations.push(format!(
            "CapabilityId::ALL must be exactly the five ordered ids \
             {EXPECTED_CAPABILITY_IDS:?}, found {names:?}"
        ));
    }

    if host_only != EXPECTED_HOST_ONLY.as_slice() {
        violations.push(format!(
            "HOST_ONLY_CAPABILITIES must be exactly the ordered one-member set \
             [HighRiskLocalBackend], found {host_only:?}"
        ));
    }

    for capability in ids {
        let is_dispatched = dispatched.contains(capability);
        let is_host_only = host_only.contains(capability);
        if is_dispatched == is_host_only {
            violations.push(format!(
                "{capability:?} must be either dispatched by a DISPATCH_TABLE row or host-only \
                 (dispatched={is_dispatched}, host_only={is_host_only})"
            ));
        }
    }

    for capability in host_only {
        if !ids.contains(capability) {
            violations.push(format!(
                "{capability:?} is host-only but is not a member of CapabilityId::ALL"
            ));
        }
    }

    violations
}

/// R-4.1 — the local backend adds NO command, NO capability file and NO grant.
#[test]
fn the_local_backend_adds_no_command_no_capability_no_permission() {
    let manifest: Vec<&str> = COMMAND_MANIFEST.to_vec();
    let capability_names: Vec<String> = capability_files()
        .into_iter()
        .map(|(name, _)| name)
        .collect();
    let permissions = include_str!("../../permissions/app/default.toml");

    // Non-vacuity: the feeder can SEE the shipped command, capability file and
    // grant, so an absence pin is a real reading rather than an empty scan
    // (G-430/G-469).
    assert!(
        manifest.contains(&"installed_app_invoke"),
        "the manifest feeder must contain the installed tier's one command"
    );
    assert!(
        capability_names
            .iter()
            .any(|name| name == INSTALLED_CAPABILITY_FILE),
        "the capability-file feeder must contain {INSTALLED_CAPABILITY_FILE}"
    );
    assert!(
        permissions.contains("\"allow-installed-app-invoke\""),
        "the permissions feeder must contain the installed tier's one grant"
    );

    assert_eq!(
        audit_local_backend_absence(&manifest, &capability_names, permissions),
        Vec::<String>::new(),
        "the local backend adds no command, no capability file and no permission grant"
    );

    // CONTROL (a): adding a fake command to a COPY of the manifest reddens.
    let mut widened_manifest = manifest.clone();
    widened_manifest.push("installed_app_backend_start");
    let violations = audit_local_backend_absence(&widened_manifest, &capability_names, permissions);
    assert!(
        violations
            .iter()
            .any(|violation| violation.contains("COMMAND_MANIFEST gained the local-backend command")),
        "a local-backend manifest command must redden, got {violations:?}"
    );

    // CONTROL (b): a sixth capability file reddens.
    let mut widened_files = capability_names.clone();
    widened_files.push("installed-app-backend-commands.json".to_string());
    let violations = audit_local_backend_absence(&manifest, &widened_files, permissions);
    assert!(
        violations
            .iter()
            .any(|violation| violation.contains("exactly the five shipped files")),
        "a sixth capability file must redden, got {violations:?}"
    );

    // CONTROL (c): an `allow-installed-app-backend*` grant reddens.
    let widened_grants = format!("{permissions}\n\"allow-installed-app-backend-start\",\n");
    let violations = audit_local_backend_absence(&manifest, &capability_names, &widened_grants);
    assert!(
        violations
            .iter()
            .any(|violation| violation.contains("allow-installed-app-backend")),
        "a local-backend permission grant must redden, got {violations:?}"
    );

    // The shipped inputs are untouched by the controls (G-447).
    assert_eq!(
        audit_local_backend_absence(&manifest, &capability_names, permissions),
        Vec::<String>::new()
    );
}

/// R-2.1 — the local backend's spawn is DIRECT and PATH-FREE.
#[test]
fn the_local_backend_spawn_is_direct_and_path_free() {
    let real = installed_apps_product_sources();
    let source = real
        .iter()
        .find(|(name, _)| name == "local_backend.rs")
        .map(|(_, source)| source.as_str())
        .expect("the local backend module (local_backend.rs) is in the product-source feeder");

    // Non-vacuity: the feeder sees BOTH spawn calls in the product half (the
    // `#[cfg(test)]` half is stripped).
    let (arguments, balanced) = command_new_arguments(source);
    assert!(balanced, "every Command::new( call in the product source is balanced");
    assert_eq!(
        arguments,
        vec!["entry_absolute".to_string(), "\"taskkill\"".to_string()],
        "the launch is the resolved-entry expression and the stop is the literal taskkill"
    );

    assert_eq!(
        audit_local_backend_spawn(source),
        Vec::<String>::new(),
        "the local backend spawn is direct and path-free"
    );

    // CONTROL (a): a spawn on `"cmd.exe"` reddens.
    let cmd_source = "fn launch() { let _ = std::process::Command::new(\"cmd.exe\"); let _ = std::process::Command::new(\"taskkill\"); }";
    let violations = audit_local_backend_spawn(cmd_source);
    assert!(
        violations
            .iter()
            .any(|violation| violation.contains("shell/interpreter")),
        "a Command::new(\"cmd.exe\") spawn must redden, got {violations:?}"
    );

    // CONTROL (b): a launch on a literal reddens.
    let literal_launch = "fn launch() { let _ = std::process::Command::new(\"server.exe\"); let _ = std::process::Command::new(\"taskkill\"); }";
    let violations = audit_local_backend_spawn(literal_launch);
    assert!(
        violations
            .iter()
            .any(|violation| violation.contains("program is a string literal")),
        "a launch on a string literal must redden, got {violations:?}"
    );
    assert!(
        violations
            .iter()
            .any(|violation| violation.contains("exactly one launch call")),
        "a launch on a literal leaves zero launch calls (non-vacuity), got {violations:?}"
    );

    // CONTROL (c): removing the launch call reddens (non-vacuity).
    let stop_only = "fn stop() { let _ = std::process::Command::new(\"taskkill\"); }";
    let violations = audit_local_backend_spawn(stop_only);
    assert!(
        violations
            .iter()
            .any(|violation| violation.contains("exactly two std::process::Command::new( calls")),
        "removing the launch call must redden, got {violations:?}"
    );
    assert!(
        violations
            .iter()
            .any(|violation| violation.contains("exactly one launch call")),
        "removing the launch call leaves zero launches, got {violations:?}"
    );

    // CONTROL (d): a `/c` shell flag reddens.
    let shell_flag = "fn launch() { let _ = std::process::Command::new(entry_absolute).arg(\"/c\"); let _ = std::process::Command::new(\"taskkill\"); }";
    let violations = audit_local_backend_spawn(shell_flag);
    assert!(
        violations
            .iter()
            .any(|violation| violation.contains("shell flag")),
        "a shell flag must redden, got {violations:?}"
    );

    // The shipped source is untouched by the controls (G-447).
    assert_eq!(audit_local_backend_spawn(source), Vec::<String>::new());
}

/// R-2.4 / R-4.3 — the per-document CSP is the baseline plus the PROVEN
/// `'unsafe-eval'` allowance in `script-src` and ONE exact port (Spec #3568
/// ST-4 branch A; the `'wasm-unsafe-eval'` arm is not enabled).
#[test]
fn the_csp_is_the_baseline_plus_one_exact_port() {
    // None is byte-identical to the baseline.
    assert_eq!(installed_app_csp_for(None), INSTALLED_APP_CSP);
    assert_eq!(
        installed_app_csp_for(None).as_bytes(),
        INSTALLED_APP_CSP.as_bytes(),
        "a non-declaring document's policy is the baseline byte-for-byte"
    );
    assert!(
        !INSTALLED_APP_CSP.contains("'unsafe-eval'"),
        "the baseline keeps script-src 'self': the allowance is port-bearing only"
    );

    let port: u16 = 54321;
    let expected = INSTALLED_APP_CSP
        .replace("script-src 'self'", "script-src 'self' 'unsafe-eval'")
        .replace(
            "connect-src ipc: http://ipc.localhost",
            "connect-src ipc: http://ipc.localhost http://127.0.0.1:54321",
        );
    assert_ne!(expected, INSTALLED_APP_CSP, "the port policy must differ from the baseline");
    let port_policy = installed_app_csp_for(Some(port));
    assert_eq!(
        port_policy, expected,
        "the port policy is the baseline with ONLY the proven 'unsafe-eval' allowance in \
         script-src and the exact http://127.0.0.1:54321 in connect-src"
    );
    assert_eq!(
        port_policy.split("; ").count(),
        8,
        "the port policy is still exactly eight directives"
    );
    assert_eq!(
        audit_installed_csp_with_port(&port_policy, port),
        Vec::<String>::new(),
        "the exact-port policy passes the audit"
    );
    assert!(!port_policy.contains(":*"), "never a wildcard port");
    assert!(
        !port_policy.contains("'wasm-unsafe-eval'"),
        "the 'wasm-unsafe-eval' arm is not enabled: reading (ii) did not prove it"
    );

    // CONTROL (a): a wildcard port reddens.
    let wildcard = port_policy.replace("127.0.0.1:54321", "127.0.0.1:*");
    let violations = audit_installed_csp_with_port(&wildcard, port);
    assert!(
        violations
            .iter()
            .any(|violation| violation.contains("wildcard port")),
        "a wildcard port must redden, got {violations:?}"
    );

    // CONTROL (b): a second origin reddens.
    let second_origin = port_policy.replace(
        "http://127.0.0.1:54321",
        "http://127.0.0.1:54321 https://second-origin.example",
    );
    let violations = audit_installed_csp_with_port(&second_origin, port);
    assert!(
        violations
            .iter()
            .any(|violation| violation.contains("second origin")),
        "a second origin must redden, got {violations:?}"
    );

    // CONTROL (c): a widened default-src reddens.
    let widened_default = port_policy.replace("default-src 'none'", "default-src *");
    let violations = audit_installed_csp_with_port(&widened_default, port);
    assert!(
        violations
            .iter()
            .any(|violation| violation.contains("default-src must be 'none'")),
        "a widened default-src must redden, got {violations:?}"
    );

    // CONTROL (d): a missing port reddens (the baseline has no loopback origin).
    let violations = audit_installed_csp_with_port(INSTALLED_APP_CSP, port);
    assert!(
        violations
            .iter()
            .any(|violation| violation.contains("missing the exact loopback origin")),
        "a policy without the exact port must redden, got {violations:?}"
    );
    let wrong_port = installed_app_csp_for(Some(port + 1));
    assert!(
        !audit_installed_csp_with_port(&wrong_port, port).is_empty(),
        "a policy naming a different port must redden"
    );

    // CONTROL (e): 'unsafe-eval' in a directive OTHER than script-src reddens
    // with the named violation.
    let eval_in_connect = port_policy.replace(
        "http://127.0.0.1:54321",
        "http://127.0.0.1:54321 'unsafe-eval'",
    );
    assert_ne!(eval_in_connect, port_policy, "the mutation must land");
    let violations = audit_installed_csp_with_port(&eval_in_connect, port);
    assert!(
        violations
            .iter()
            .any(|violation| violation == "the CSP carries 'unsafe-eval' outside script-src"),
        "'unsafe-eval' outside script-src must redden, got {violations:?}"
    );

    // CONTROL (f): an inline-script escape in the port policy's script-src
    // reddens with the named violation.
    let inline_script = port_policy.replace(
        "script-src 'self' 'unsafe-eval'",
        "script-src 'self' 'unsafe-eval' 'unsafe-inline'",
    );
    assert_ne!(inline_script, port_policy, "the mutation must land");
    let violations = audit_installed_csp_with_port(&inline_script, port);
    assert!(
        violations.iter().any(|violation| violation.contains(
            "script-src must be 'self' with only the allowance 'unsafe-eval'"
        )),
        "an inline-script escape must redden, got {violations:?}"
    );

    // CONTROL (g): 'wasm-unsafe-eval' in the port policy reddens — the arm is
    // not enabled (reading (ii) did not prove it).
    let wasm_arm = port_policy.replace(
        "script-src 'self' 'unsafe-eval'",
        "script-src 'self' 'unsafe-eval' 'wasm-unsafe-eval'",
    );
    assert_ne!(wasm_arm, port_policy, "the mutation must land");
    let violations = audit_installed_csp_with_port(&wasm_arm, port);
    assert!(
        violations.iter().any(|violation| violation.contains(
            "script-src must be 'self' with only the allowance 'unsafe-eval'"
        )),
        "'wasm-unsafe-eval' without its proven arm must redden, got {violations:?}"
    );
}

// ── Spec #3502 ST-3 — the host CSP `frame-src` audit and its controls ────────

/// The production host CSP's baseline directives, in order, WITHOUT `frame-src`
/// — the production `app.security.csp` policy is this sequence plus the ONE
/// appended `INSTALLED_HOST_FRAME_SRC` (R-3.4).
const HOST_CSP_BASELINE_PRODUCTION: [&str; 6] = [
    "default-src 'self'",
    "script-src 'self' blob: 'wasm-unsafe-eval'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "connect-src 'self' ipc: http://ipc.localhost",
    "worker-src blob:",
];

/// The dev host CSP's baseline directives, in order, WITHOUT `frame-src` — the
/// dev `app.security.devCsp` policy is this sequence plus the ONE appended
/// `INSTALLED_HOST_FRAME_SRC`. `script-src` is the ONE directive the two host
/// policies differ on (`'unsafe-inline'` for Vite HMR).
const HOST_CSP_BASELINE_DEV: [&str; 6] = [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' blob: 'wasm-unsafe-eval'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "connect-src 'self' ipc: http://ipc.localhost",
    "worker-src blob:",
];

fn split_csp_directives(csp: &str) -> Vec<&str> {
    csp.split(';')
        .map(str::trim)
        .filter(|directive| !directive.is_empty())
        .collect()
}

fn is_frame_src_directive(directive: &str) -> bool {
    directive
        .split_whitespace()
        .next()
        .map(|name| name.eq_ignore_ascii_case("frame-src"))
        .unwrap_or(false)
}

/// R-3.4 / F-28 — the host CSP `frame-src` audit: one NAMED violation per
/// departure from "the policy is the baseline with exactly ONE
/// `frame-src http://fredoapp.localhost fredoapp:` appended", empty when the
/// policy carries exactly that.
///
/// # Why this is a separate, PURE predicate
///
/// The property is the same one the committed test asserts on the real
/// `tauri.conf.json`, but a guard merely green on the shipped tree is not
/// evidence (G-520): taking the policy string as an argument lets the controls
/// apply each widening to a mutated fixture and assert the violation it
/// produces, without ever writing the shipped file (G-447).
pub fn audit_host_frame_src(csp: &str) -> Vec<String> {
    let mut violations = Vec::new();
    let directives = split_csp_directives(csp);

    let frame_directives: Vec<&str> = directives
        .iter()
        .copied()
        .filter(|directive| is_frame_src_directive(directive))
        .collect();

    if frame_directives.is_empty() {
        violations.push(format!(
            "the host CSP is missing its frame-src directive: exactly one \
             `{INSTALLED_HOST_FRAME_SRC}` is required (R-3.4)"
        ));
    } else if frame_directives.len() > 1 {
        violations.push(format!(
            "the host CSP carries {} frame-src directives; exactly ONE \
             `{INSTALLED_HOST_FRAME_SRC}` is allowed (R-3.4)",
            frame_directives.len()
        ));
    }

    for directive in &frame_directives {
        if *directive == INSTALLED_HOST_FRAME_SRC {
            continue;
        }
        let sources: Vec<&str> = directive.split_whitespace().skip(1).collect();
        if sources.iter().any(|source| source.contains('*')) {
            violations.push(format!(
                "the host CSP's frame-src carries a wildcard source (`{directive}`): the host may \
                 frame ONLY the fredoapp origin (R-3.4)"
            ));
        } else if sources.iter().any(|source| *source == "'self'") {
            violations.push(format!(
                "the host CSP's frame-src carries 'self' (`{directive}`): the host may frame ONLY \
                 the fredoapp origin (R-3.4)"
            ));
        } else if sources.len() != 2 {
            violations.push(format!(
                "the host CSP's frame-src names a second origin (`{directive}`): the host may \
                 frame ONLY the fredoapp origin (R-3.4)"
            ));
        } else {
            violations.push(format!(
                "the host CSP's frame-src must be exactly `{INSTALLED_HOST_FRAME_SRC}`, found \
                 `{directive}` (R-3.4)"
            ));
        }
    }

    // The rest of the policy stays the baseline: the baseline sequence plus the
    // ONE appended `frame-src` (production or dev form).
    let mut expected_production = HOST_CSP_BASELINE_PRODUCTION.to_vec();
    expected_production.push(INSTALLED_HOST_FRAME_SRC);
    let mut expected_dev = HOST_CSP_BASELINE_DEV.to_vec();
    expected_dev.push(INSTALLED_HOST_FRAME_SRC);
    if directives != expected_production && directives != expected_dev {
        violations.push(format!(
            "the host CSP must be the baseline policy with ONLY `{INSTALLED_HOST_FRAME_SRC}` \
             appended; every other directive stays unchanged (R-3.4), found {directives:?}"
        ));
    }

    violations
}

/// The baseline production policy with `frame_src` appended — the fixture
/// builder the `audit_host_frame_src` controls mutate (G-447: never the shipped
/// policy).
fn host_csp_with_frame_src(frame_src: &str) -> String {
    format!("{}; {frame_src}", HOST_CSP_BASELINE_PRODUCTION.join("; "))
}

/// R-3.4 / F-28 — both host CSPs frame ONLY the `fredoapp` origin, and the
/// installed document's own baseline policy is unchanged.
#[test]
fn the_host_csp_frames_only_the_fredoapp_origin() {
    let conf: Value = serde_json::from_str(include_str!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/tauri.conf.json"
    )))
    .expect("tauri.conf.json is valid JSON");

    let csp = conf["app"]["security"]["csp"]
        .as_str()
        .expect("app.security.csp is a string");
    let dev_csp = conf["app"]["security"]["devCsp"]
        .as_str()
        .expect("app.security.devCsp is a string");

    // Both host policies carry exactly the named directive, once each.
    assert_eq!(
        split_csp_directives(csp)
            .into_iter()
            .filter(|directive| is_frame_src_directive(directive))
            .collect::<Vec<_>>(),
        vec![INSTALLED_HOST_FRAME_SRC],
        "app.security.csp carries exactly one frame-src: {INSTALLED_HOST_FRAME_SRC}"
    );
    assert_eq!(
        split_csp_directives(dev_csp)
            .into_iter()
            .filter(|directive| is_frame_src_directive(directive))
            .collect::<Vec<_>>(),
        vec![INSTALLED_HOST_FRAME_SRC],
        "app.security.devCsp carries exactly one frame-src: {INSTALLED_HOST_FRAME_SRC}"
    );

    assert_eq!(
        audit_host_frame_src(csp),
        Vec::<String>::new(),
        "the shipped app.security.csp is the baseline with ONLY the host frame-src appended"
    );
    assert_eq!(
        audit_host_frame_src(dev_csp),
        Vec::<String>::new(),
        "the shipped app.security.devCsp is the baseline with ONLY the host frame-src appended"
    );

    // The installed document's OWN policy is untouched: no frame-src and no
    // frame-ancestors (its absence is what permits the framing).
    assert!(
        !INSTALLED_APP_CSP.contains("frame-src"),
        "the installed document's baseline CSP gains no frame-src"
    );
    assert!(
        !INSTALLED_APP_CSP.contains("frame-ancestors"),
        "the installed document's baseline CSP gains no frame-ancestors"
    );

    // CONTROL (non-vacuity): the control builder's valid policy is clean, so the
    // reddening controls below isolate the mutation they apply.
    let valid = host_csp_with_frame_src(INSTALLED_HOST_FRAME_SRC);
    assert_eq!(
        audit_host_frame_src(&valid),
        Vec::<String>::new(),
        "the baseline with the exact frame-src passes"
    );

    // CONTROL (a): a wildcard frame source.
    let wildcard = host_csp_with_frame_src("frame-src *");
    let violations = audit_host_frame_src(&wildcard);
    assert!(
        violations
            .iter()
            .any(|violation| violation.contains("wildcard")),
        "`frame-src *` must redden, got {violations:?}"
    );

    // CONTROL (b): `'self'`.
    let self_source = host_csp_with_frame_src("frame-src 'self'");
    let violations = audit_host_frame_src(&self_source);
    assert!(
        violations
            .iter()
            .any(|violation| violation.contains("'self'")),
        "`frame-src 'self'` must redden, got {violations:?}"
    );

    // CONTROL (c): a second origin.
    let second_origin = host_csp_with_frame_src(
        "frame-src http://fredoapp.localhost fredoapp: https://evil.example",
    );
    let violations = audit_host_frame_src(&second_origin);
    assert!(
        violations
            .iter()
            .any(|violation| violation.contains("second origin")),
        "a second frame origin must redden, got {violations:?}"
    );

    // CONTROL (d): a wildcard host.
    let wildcard_host = host_csp_with_frame_src("frame-src http://*.localhost fredoapp:");
    let violations = audit_host_frame_src(&wildcard_host);
    assert!(
        violations
            .iter()
            .any(|violation| violation.contains("wildcard")),
        "a wildcard frame host must redden, got {violations:?}"
    );

    // CONTROL (e): a missing frame-src.
    let missing = HOST_CSP_BASELINE_PRODUCTION.join("; ");
    let violations = audit_host_frame_src(&missing);
    assert!(
        violations
            .iter()
            .any(|violation| violation.contains("missing its frame-src")),
        "a missing frame-src must redden, got {violations:?}"
    );

    // The shipped policies are untouched by the controls and still green.
    assert_eq!(
        audit_host_frame_src(csp),
        Vec::<String>::new(),
        "the shipped policy is untouched by the controls and still green"
    );
    assert_eq!(
        audit_host_frame_src(dev_csp),
        Vec::<String>::new(),
        "the shipped dev policy is untouched by the controls and still green"
    );
}

/// R-4.1 — the capability vocabulary is the five ordered ids and the host-only
/// set is the ordered one-member set.
#[test]
fn the_capability_id_set_is_the_five_and_the_host_only_set_is_one() {
    let dispatched: Vec<CapabilityId> = DISPATCH_TABLE
        .iter()
        .map(|(_, capability)| *capability)
        .collect();

    assert_eq!(
        CapabilityId::ALL,
        [
            CapabilityId::DataTables,
            CapabilityId::HighRiskDatabaseQuery,
            CapabilityId::HighRiskDatabaseReset,
            CapabilityId::HighRiskProcessSpawn,
            CapabilityId::HighRiskLocalBackend,
        ],
        "the capability id set is the ordered five"
    );
    assert_eq!(
        CapabilityId::ALL.map(|id| id.as_str()),
        EXPECTED_CAPABILITY_IDS,
        "the ordered wire ids are the plan's five"
    );
    assert!(
        CapabilityId::HighRiskLocalBackend.is_high_risk(),
        "the local backend needs a per-application consent"
    );
    assert_eq!(
        HOST_ONLY_CAPABILITIES,
        EXPECTED_HOST_ONLY,
        "the host-only set is the ordered one-member set"
    );
    assert_eq!(
        audit_capability_id_set(&CapabilityId::ALL, &dispatched, &HOST_ONLY_CAPABILITIES),
        Vec::<String>::new(),
        "every capability id is either dispatched or host-only"
    );

    // CONTROL (a): a synthetic SIXTH id reddens the ordered exact set.
    let mut six = CapabilityId::ALL.to_vec();
    six.push(CapabilityId::DataTables);
    let violations = audit_capability_id_set(&six, &dispatched, &HOST_ONLY_CAPABILITIES);
    assert!(
        violations
            .iter()
            .any(|violation| violation.contains("five ordered ids")),
        "a synthetic sixth id must redden, got {violations:?}"
    );

    // CONTROL (b): a synthetic SECOND host-only arm reddens.
    let second_host_only = [
        CapabilityId::HighRiskLocalBackend,
        CapabilityId::HighRiskProcessSpawn,
    ];
    let violations = audit_capability_id_set(&CapabilityId::ALL, &dispatched, &second_host_only);
    assert!(
        violations
            .iter()
            .any(|violation| violation.contains("HOST_ONLY_CAPABILITIES must be exactly")),
        "a second host-only arm must redden, got {violations:?}"
    );
    assert!(
        violations
            .iter()
            .any(|violation| violation.contains("either dispatched by a DISPATCH_TABLE row or host-only")),
        "a dispatched capability listed host-only must redden, got {violations:?}"
    );
}

/// R-2.5 — the manifest pin is recorded and verified, and the folder pin store
/// constants are the plan's values.
#[test]
fn the_manifest_pin_is_recorded_and_verified() {
    // The record type CARRIES `manifest_sha256` (compile-time field access) and
    // a `None` pin serializes as an ABSENT key, never null (G-413).
    let legacy_record = InstalledAppRecord {
        id: "qa3504-guard-legacy".to_string(),
        version: "1.0.0".to_string(),
        manifest_version: 4,
        engines_fredo: ">=0.0.0".to_string(),
        entry_document: "index.html".to_string(),
        entry_module: "main.js".to_string(),
        installed_at: "2026-01-01T00:00:00Z".to_string(),
        aggregate_sha256: "00".to_string(),
        manifest_sha256: None,
        files: Vec::new(),
        description: None,
        display_name: None,
    };
    assert!(legacy_record.manifest_sha256.is_none());
    let wire = serde_json::to_value(&legacy_record).expect("serialize the legacy record");
    assert!(
        !wire
            .as_object()
            .expect("the record serializes as an object")
            .contains_key("manifestSha256"),
        "an absent pin is an absent key, never null: {wire}"
    );

    // `store::verify_manifest_pin` exists and REFUSES an absent pin.
    let dir = std::env::temp_dir().join(format!(
        "fredo-capability-guard-manifest-pin-{}",
        std::process::id()
    ));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).expect("create the temp app dir");
    fs::write(
        dir.join(INSTALLED_RECORD_FILENAME),
        serde_json::to_vec(&legacy_record).expect("serialize the legacy record"),
    )
    .expect("write the legacy record");

    let error = store::verify_manifest_pin(&dir)
        .expect_err("a record with no manifestSha256 pin must be refused");
    assert_eq!(
        error.code,
        InstalledAppRefusalCode::IntegrityRecordCorrupt,
        "an absent pin is refused as an unpinned manifest, got {error:?}"
    );
    assert!(
        error.detail.contains("manifestSha256") && error.detail.contains("not pinned"),
        "the refusal names the absent pin: {}",
        error.detail
    );
    let _ = fs::remove_dir_all(&dir);

    // The folder declaration-pin store constants are the plan's values.
    assert_eq!(
        DECLARATION_PINS_FILENAME,
        "installed-apps-declaration-pins.json"
    );
    assert_eq!(DECLARATION_PINS_VERSION, 1);
}
