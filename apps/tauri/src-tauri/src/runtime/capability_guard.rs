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
//! #3147 shipped *"an installed window matches NO capability"*. #3146 supersedes
//! that invariant — supersedes, never deletes — with a tighter one:
//!
//! > An installed window matches **exactly one** capability, which grants
//! > **exactly one** command, with **no** `core:*` permission; every other
//! > capability still matches no installed label.
//!
//! The second clause is what makes "exactly one command" true at the ACL: with
//! `build.rs` registering the app manifest, a command reaches a window only
//! through a capability that names a permission granting it, so a command absent
//! from the installed capability cannot be invoked by an installed document. A
//! second capability matching `installed-*` — or a second permission in the one
//! that does — is a widening, and these guards redden on it.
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

use crate::infrastructure::companion_overlay::OVERLAY_WINDOW_LABEL;

use super::command_manifest::COMMAND_MANIFEST;

/// The probe label: a valid installed window label. The instrument lives in the
/// test target, never inside the scanned root, so it cannot count its own text.
const INSTALLED_PROBE: &str = "installed-qa3146-app-a";

/// The ONE capability that may reach the installed tier.
const INSTALLED_CAPABILITY_FILE: &str = "installed-app-commands.json";
const INSTALLED_CAPABILITY_IDENTIFIER: &str = "installed-app-commands";
const INSTALLED_CAPABILITY_PERMISSION: &str = "allow-installed-app-invoke";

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

            let permissions: Vec<&str> = installed
                .get("permissions")
                .and_then(Value::as_array)
                .map(|values| values.iter().filter_map(Value::as_str).collect())
                .unwrap_or_default();
            if permissions != vec![INSTALLED_CAPABILITY_PERMISSION] {
                violations.push(format!(
                    "{INSTALLED_CAPABILITY_FILE}: exactly one permission \
                     ({INSTALLED_CAPABILITY_PERMISSION}) may reach the installed tier, \
                     found {permissions:?}"
                ));
            }
            for permission in &permissions {
                if permission.starts_with("core:") {
                    violations.push(format!(
                        "{INSTALLED_CAPABILITY_FILE}: the installed tier carries the core:* permission \
                         {permission}"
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

/// F-2.5 / F-2.6 (inverted) / F-7.4 — exactly ONE capability reaches the installed
/// tier, it grants exactly one command, and it carries no `core:*`.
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
    assert_eq!(
        permissions,
        vec![INSTALLED_CAPABILITY_PERMISSION],
        "exactly one permission, exactly the dispatcher's"
    );
    assert!(
        permissions.iter().all(|permission| !permission.starts_with("core:")),
        "the installed tier carries NO core:* permission (no window creation, no event listen, no drag)"
    );

    // The one permission is the autogenerated grant for the one command, and that
    // command is registered, listed and granted.
    assert_eq!(
        INSTALLED_CAPABILITY_PERMISSION,
        "allow-installed-app-invoke",
        "the permission naming rule is `allow-<command with - for _>`"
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
    let built_in_grants = include_str!("../../permissions/app/default.toml");
    assert!(
        built_in_grants.contains("\"allow-installed-app-invoke\""),
        "the shipped guard requires every REGISTERED command to be granted in \
         permissions/app/default.toml; losing the grant denies the command everywhere"
    );

    // ... and NOTHING else. A second permission with that shape would be a second
    // command reachable from an installed window.
    let granted_commands: Vec<&str> = permissions
        .iter()
        .map(|permission| {
            permission
                .strip_prefix("allow-")
                .expect("every grant is an allow-<command>")
        })
        .collect();
    assert_eq!(
        granted_commands,
        vec!["installed-app-invoke"],
        "an installed window reaches exactly one command"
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

/// Spec #3350 ST-8 — the ACL no-widening check WITH its reddening control.
///
/// A guard merely green on the shipped tree is not evidence (G-520), so each
/// widening is applied to a fixture copy of the committed set and must produce
/// its NAMED violation. The mutations are the three shapes REQ-8 names: a second
/// permission, a `*` window pattern, and a `core:*` grant.
#[test]
fn the_acl_audit_passes_the_shipped_set_and_reddens_on_each_widening() {
    let real = capability_files();
    assert_eq!(
        audit_capability_set(&real),
        Vec::<String>::new(),
        "the shipped capability set is exactly the committed shape"
    );

    // (a) A SECOND permission reaches the installed tier — `core:default` is the
    // shape a Tauri permission set would widen with first.
    let second_permission = mutated_installed_capability_set(&real, |capability| {
        capability["permissions"]
            .as_array_mut()
            .expect("permissions is an array")
            .push(Value::from("core:default"));
    });
    let violations = audit_capability_set(&second_permission);
    assert!(
        violations
            .iter()
            .any(|violation| violation.contains("exactly one permission")),
        "a second permission must be a named violation, got {violations:?}"
    );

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

    // (c) A `core:*` grant on the installed capability.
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
            .any(|violation| violation.contains("core:* permission")),
        "a core:* grant must be a named violation, got {violations:?}"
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

/// C9 — the shipped three installed-tier widenings, re-proven UNCHANGED against
/// the extended audit (a second permission, a `*` window, a `core:*` grant).
#[test]
fn control_c9_the_installed_tier_widenings_still_redden_g_o8() {
    let real = capability_files();

    let second_permission = mutated_installed_capability_set(&real, |capability| {
        capability["permissions"]
            .as_array_mut()
            .expect("permissions is an array")
            .push(Value::from("allow-companion-binding-get"));
    });
    let violations = audit_capability_set(&second_permission);
    assert!(
        has_violation(&violations, "exactly one permission"),
        "a second installed permission must redden G-O8, got {violations:?}"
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
        has_violation(&violations, "core:* permission"),
        "a core:* installed grant must redden G-O8, got {violations:?}"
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
// are ADDITIVE: the shipped #3146/#3383 pins above are untouched, and
// `capabilities/installed-app-commands.json` is never edited by this capsule
// (it stays BYTE-IDENTICAL; a diff on it is a defect in its own right).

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

/// The installed-window build audit (R-4.5(ii)): one NAMED violation per
/// departure from "a folder-sourced app's window is built at `WebviewUrl::External`
/// like any installed one".
///
/// The property is the ONE-BUILDER invariant: the installed tier mints its
/// windows in exactly ONE place, and that place is built at an EXTERNAL URL
/// (`window.rs`'s `WebviewUrl::External`, the origin-separation guard at
/// `window.rs:7-19`). A folder-sourced app therefore cannot arrive on a second,
/// internal-URL path without reddening this — which is what makes "like any
/// installed one" a mechanical claim rather than a promise.
fn audit_installed_window_build(sources: &[(String, String)]) -> Vec<String> {
    let mut violations = Vec::new();
    let mut builder_sites = 0usize;
    let mut external_urls = 0usize;
    for (name, source) in sources {
        builder_sites += source.matches("WebviewWindowBuilder::new(").count();
        external_urls += source.matches("WebviewUrl::External(").count();
        if source.contains("WebviewUrl::App(") {
            violations.push(format!(
                "{name}: builds a window at WebviewUrl::App — the HOST-origin variant, off limits \
                 for the installed tier (it would defeat the origin separation AC-2 preserves)"
            ));
        }
    }
    if builder_sites != 1 {
        violations.push(format!(
            "exactly ONE installed window-build site is allowed (WebviewWindowBuilder::new), found \
             {builder_sites}"
        ));
    }
    if external_urls != 1 {
        violations.push(format!(
            "the ONE installed window-build site must be built at WebviewUrl::External, found \
             {external_urls}"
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

/// R-4.5(ii) / ST-6 — a folder-sourced app's window is built at
/// `WebviewUrl::External` like any installed one.
///
/// The control is the mutation row: an internal-URL (host-origin) window build
/// reddens the named assertion.
#[test]
fn a_folder_sourced_apps_window_is_built_at_an_external_url_like_any_installed_one() {
    let real = installed_apps_product_sources();
    assert!(
        real.iter().any(|(name, source)| name == "window.rs"
            && source.contains("WebviewWindowBuilder::new(")),
        "the installed-apps product source (window.rs) is unreadable"
    );

    assert_eq!(
        audit_installed_window_build(&real),
        Vec::<String>::new(),
        "every installed window (folder-sourced included) is built at WebviewUrl::External"
    );

    // CONTROL: a window built at the HOST-origin (internal) URL reddens. The
    // mutation is applied to a fixture COPY — the shipped source is never touched
    // (G-447).
    let internal_url: Vec<(String, String)> = real
        .iter()
        .map(|(name, source)| {
            if name == "window.rs" {
                (
                    name.clone(),
                    source.replace("WebviewUrl::External(", "WebviewUrl::App("),
                )
            } else {
                (name.clone(), source.clone())
            }
        })
        .collect();
    let violations = audit_installed_window_build(&internal_url);
    assert!(
        violations.iter().any(|violation| violation
            .contains("WebviewUrl::App")
            || violation.contains("must be built at WebviewUrl::External")),
        "an internal-URL window build must redden, got {violations:?}"
    );

    // The shipped source is untouched by the control (G-447).
    assert_eq!(audit_installed_window_build(&real), Vec::<String>::new());
}
