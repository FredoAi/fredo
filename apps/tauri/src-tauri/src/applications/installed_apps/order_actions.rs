//! The installed order-action declaration (`capabilities.orderActions`).
//!
//! # What this module owns
//!
//! The **declaration contract** of an installed application's order surface
//! (Spec #3291, slice 1 — "declaration & reach; NOTHING ACTS"):
//!
//! * [`InstalledOrderAction`] — the row an author declares, mirroring the
//!   frontend's `FredoOrderAction` (`apps/ui/src/shared/order/orderActions.ts`)
//!   EXACTLY, and carrying **no routing field** (D-10): a `capability` /
//!   `hostAction` key would be "accepted consent" for something no leg reads,
//!   the exact failure this module's own unknown-key rule forbids. The act leg's
//!   routing is #3433's to add under its own capability-major change.
//! * [`read_order_actions`] — the ONE declarability rule, with FOUR readers over
//!   ONE generated artifact (G-494): this validator, the generated authoring
//!   schema, the authoring kit and the frontend registrar. The vocabulary arrays
//!   below are the source of truth the generator publishes; the kit and the
//!   registrar read what it publishes.
//! * [`read_installed_order_actions`] — the host-side read, **per call, no
//!   cache**, mirroring [`super::authority::read_authority_grants`]'s discipline:
//!   an unreadable or absent canonical manifest declares **nothing** (zero
//!   reach), never a partial or optimistic set.
//!
//! # Version gate
//!
//! `capabilities.orderActions` is legal **only** at `manifestVersion: 2`. The
//! legality is enforced by the version-dependent capability key set
//! ([`super::manifest::capability_keys_for`]), so a v1 package carrying the key
//! is refused with the EXISTING [`InstalledAppRefusalCode::ManifestUnknownField`]
//! code at the exact path `capabilities.orderActions` — no new refusal code is
//! added (the set stays frozen at 22).
//!
//! # The ONE declarability rule
//!
//! * `risk` ∈ `read | changing | destructive` — `unknown` is the classifier's
//!   fail-closed VERDICT, never a declarable value;
//! * a `read` row MUST declare `undoable: false` and MUST NOT carry a
//!   consequence (a vacuous warning is a lie);
//! * a row with `undoable: false` and `risk !== 'read'` MUST carry a non-empty
//!   consequence (an un-warnable irreversible action cannot ship);
//! * action ids are unique within the package;
//! * every argument carries a non-empty, unique `name`, a `type` ∈
//!   `string | number | boolean`, and a boolean `required`.
//!
//! An invalid row is refused with [`InstalledAppRefusalCode::ManifestInvalidField`]
//! naming the exact field path (`capabilities.orderActions[i].<field>`); an
//! unknown key inside a row or an argument is
//! [`InstalledAppRefusalCode::ManifestUnknownField`] at that same exact path.

use std::path::Path;

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

use super::{InstalledAppError, InstalledAppRefusalCode, InstalledAppResult};

/// The capability key that declares an order surface (`manifestVersion: 2` only).
pub const MANIFEST_ORDER_ACTIONS_KEY: &str = "orderActions";

/// The dotted path every declaration row is refused at.
pub const CAPABILITIES_ORDER_ACTIONS: &str = "capabilities.orderActions";

/// Every key one `capabilities.orderActions[i]` object defines. Closed: an
/// unknown key is refused at its exact path, because a declaration this build
/// does not read must never look accepted.
pub const MANIFEST_ORDER_ACTION_KEYS: [&str; 7] = [
    "id",
    "label",
    "description",
    "risk",
    "undoable",
    "consequence",
    "args",
];

/// The keys one declaration row MUST carry. `consequence` is deliberately
/// absent: the declarability rule makes it required for an irreversible
/// non-`read` row and forbidden for a `read` row, so it can never be a plain
/// `required` entry.
pub const MANIFEST_ORDER_ACTION_REQUIRED_KEYS: [&str; 6] =
    ["id", "label", "description", "risk", "undoable", "args"];

/// Every key one `capabilities.orderActions[i].args[j]` object defines.
pub const MANIFEST_ORDER_ACTION_ARGUMENT_KEYS: [&str; 3] = ["name", "type", "required"];

/// The DECLARABLE risk classes, in the vocabulary's order.
///
/// Narrower than the frontend's `ORDER_RISK_CLASSES` on purpose: that closed
/// array's fourth member (`unknown`) is the classifier's fail-closed verdict for
/// a declaration that is absent or unreadable — declaring it would ship an
/// unclassified action that *looks* classified.
pub const INSTALLED_ORDER_RISKS: [&str; 3] = ["read", "changing", "destructive"];

/// The declared argument types, in the order the vocabulary publishes them.
pub const INSTALLED_ORDER_ARGUMENT_TYPES: [&str; 3] = ["string", "number", "boolean"];

/// One declaration row's risk class. Never `unknown` — see
/// [`INSTALLED_ORDER_RISKS`].
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum InstalledOrderRisk {
    /// Mutates nothing.
    Read,
    /// Mutates, and the application's own mechanism can revert it.
    Changing,
    /// Mutates irreversibly — the row MUST carry a consequence.
    Destructive,
}

/// One declared argument. `args` are model-supplied strings at the dispatch
/// seam; the declaration names them and their type.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct InstalledOrderActionArgument {
    /// Non-empty, unique within the row.
    pub name: String,
    /// The declared wire type.
    #[serde(rename = "type")]
    pub argument_type: InstalledOrderArgumentType,
    /// Whether the model must supply the argument.
    pub required: bool,
}

/// One declared argument's type.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum InstalledOrderArgumentType {
    /// A string.
    String,
    /// A number.
    Number,
    /// A boolean.
    Boolean,
}

/// One action an installed application declares.
///
/// The field set mirrors the frontend's `FredoOrderAction` EXACTLY (D-10) —
/// `id, label, description, risk, undoable, consequence?, args` — and carries no
/// routing field. The type is ALSO written into the canonical
/// `<id>/manifest.json`, so its wire names are the manifest's own (`camelCase`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct InstalledOrderAction {
    /// Stable id, unique within the package (e.g. `notes.create`).
    pub id: String,
    /// Human label used by the confirmation verb.
    pub label: String,
    /// Model-facing sentence — the only offer description for this action.
    pub description: String,
    /// The declarable risk class.
    pub risk: InstalledOrderRisk,
    /// True iff the application's OWN mechanism can revert this action.
    pub undoable: bool,
    /// The sentence shown before an irreversible action runs. Present iff the
    /// declarability rule requires it; an unset optional is an ABSENT key.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub consequence: Option<String>,
    /// The declared arguments (empty when the action takes none).
    pub args: Vec<InstalledOrderActionArgument>,
}



// ---------------------------------------------------------------------------
// The ONE declarability rule
// ---------------------------------------------------------------------------

/// Read and validate `capabilities.orderActions`.
///
/// `None` — an absent key, or an explicit `null` (treated as absent, like
/// `capabilities` and `highRisk`) — declares zero actions. `Some(vec![])` is the
/// declared-empty form; both mean "declares nothing" and both are legal.
///
/// The caller ([`super::manifest::read_capabilities`]) has already refused the
/// key itself on a v1 manifest through the version-dependent capability key set,
/// so this reader only ever sees a key the declared version defines.
pub fn read_order_actions(
    capabilities: &Map<String, Value>,
) -> InstalledAppResult<Option<Vec<InstalledOrderAction>>> {
    let Some(value) = capabilities.get(MANIFEST_ORDER_ACTIONS_KEY) else {
        return Ok(None);
    };
    if value.is_null() {
        return Ok(None);
    }

    let Value::Array(rows) = value else {
        return Err(row_refusal(
            CAPABILITIES_ORDER_ACTIONS,
            format!("{CAPABILITIES_ORDER_ACTIONS} must be an array of action declarations (found {value})"),
        ));
    };

    let mut actions: Vec<InstalledOrderAction> = Vec::with_capacity(rows.len());
    let mut seen: Vec<String> = Vec::new();
    for (index, row) in rows.iter().enumerate() {
        let action = read_order_action(index, row)?;
        if seen.contains(&action.id) {
            return Err(row_refusal(
                &format!("{CAPABILITIES_ORDER_ACTIONS}[{index}].id"),
                format!("\"{}\" is declared more than once", action.id),
            ));
        }
        seen.push(action.id.clone());
        actions.push(action);
    }

    Ok(Some(actions))
}

/// One declaration row: shape, then the declarability rule, naming the exact
/// path of the first failure.
fn read_order_action(index: usize, row: &Value) -> InstalledAppResult<InstalledOrderAction> {
    let path = format!("{CAPABILITIES_ORDER_ACTIONS}[{index}]");

    let Value::Object(object) = row else {
        return Err(row_refusal(
            &path,
            format!("{path} must be an action declaration object (found {row})"),
        ));
    };
    reject_unknown_keys(object, &MANIFEST_ORDER_ACTION_KEYS, &path)?;

    let id = read_string(object, "id", &format!("{path}.id"))?;
    if id.trim().is_empty() {
        return Err(row_refusal(
            &format!("{path}.id"),
            format!("{path}.id must be a non-empty action id"),
        ));
    }
    if id != id.trim() {
        return Err(row_refusal(
            &format!("{path}.id"),
            format!("{path}.id \"{id}\" has surrounding whitespace"),
        ));
    }

    let label = read_string(object, "label", &format!("{path}.label"))?;
    if label.trim().is_empty() {
        return Err(row_refusal(
            &format!("{path}.label"),
            format!("{path}.label is required: an order action needs a human label"),
        ));
    }

    let description = read_string(object, "description", &format!("{path}.description"))?;
    if description.trim().is_empty() {
        return Err(row_refusal(
            &format!("{path}.description"),
            format!("{path}.description is required: the model-facing sentence is the only offer description"),
        ));
    }

    let risk_path = format!("{path}.risk");
    let risk_text = read_string(object, "risk", &risk_path)?;
    let risk = match risk_text.as_str() {
        "read" => InstalledOrderRisk::Read,
        "changing" => InstalledOrderRisk::Changing,
        "destructive" => InstalledOrderRisk::Destructive,
        other => {
            return Err(row_refusal(
                &risk_path,
                format!(
                    "{risk_path} \"{other}\" is not declarable; the declarable risks are \
                     {INSTALLED_ORDER_RISKS:?} (\"unknown\" is the classifier's fail-closed \
                     verdict, never a value an application may declare)"
                ),
            ))
        }
    };

    let undoable_path = format!("{path}.undoable");
    let undoable = match object.get("undoable") {
        Some(Value::Bool(value)) => *value,
        Some(other) => {
            return Err(row_refusal(
                &undoable_path,
                format!("{undoable_path} must be a boolean (found {other})"),
            ))
        }
        None => {
            return Err(row_refusal(
                &undoable_path,
                format!("{undoable_path} is required"),
            ))
        }
    };

    let consequence_path = format!("{path}.consequence");
    let consequence = match object.get("consequence") {
        None | Some(Value::Null) => None,
        Some(Value::String(text)) => Some(text.clone()),
        Some(other) => {
            return Err(row_refusal(
                &consequence_path,
                format!("{consequence_path} must be a string when present (found {other})"),
            ))
        }
    };
    let consequence_is_blank = match consequence.as_deref() {
        None => true,
        Some(text) => text.trim().is_empty(),
    };

    if risk == InstalledOrderRisk::Read {
        // A read mutates nothing: it cannot be undone (there is nothing to
        // revert) and it cannot carry a consequence (a vacuous warning is a lie).
        if undoable {
            return Err(row_refusal(
                &undoable_path,
                format!("{path}: a read action must declare undoable: false"),
            ));
        }
        if !consequence_is_blank {
            return Err(row_refusal(
                &consequence_path,
                format!("{path}: a read action cannot declare a consequence"),
            ));
        }
    } else if !undoable && consequence_is_blank {
        return Err(row_refusal(
            &consequence_path,
            format!(
                "{path}: an irreversible action MUST declare a non-empty consequence \
                 (an un-warnable irreversible action cannot ship)"
            ),
        ));
    }

    let args_path = format!("{path}.args");
    let args = match object.get("args") {
        Some(Value::Array(entries)) => read_order_action_arguments(entries, &args_path)?,
        Some(other) => {
            return Err(row_refusal(
                &args_path,
                format!("{args_path} must be an array of argument declarations (found {other})"),
            ))
        }
        None => {
            return Err(row_refusal(
                &args_path,
                format!("{args_path} is required; declare an empty array when the action takes no arguments"),
            ))
        }
    };

    Ok(InstalledOrderAction {
        id,
        label,
        description,
        risk,
        undoable,
        consequence,
        args,
    })
}

/// One row's `args`: every argument named, uniquely, with a declared type and a
/// boolean `required`.
fn read_order_action_arguments(
    entries: &[Value],
    args_path: &str,
) -> InstalledAppResult<Vec<InstalledOrderActionArgument>> {
    let mut arguments: Vec<InstalledOrderActionArgument> = Vec::with_capacity(entries.len());

    for (index, entry) in entries.iter().enumerate() {
        let path = format!("{args_path}[{index}]");
        let Value::Object(object) = entry else {
            return Err(row_refusal(
                &path,
                format!("{path} must be an argument declaration object (found {entry})"),
            ));
        };
        reject_unknown_keys(object, &MANIFEST_ORDER_ACTION_ARGUMENT_KEYS, &path)?;

        let name_path = format!("{path}.name");
        let name = read_string(object, "name", &name_path)?;
        if name.trim().is_empty() {
            return Err(row_refusal(
                &name_path,
                format!("{path}: every declared argument needs a non-empty name"),
            ));
        }
        if arguments.iter().any(|argument| argument.name == name) {
            return Err(row_refusal(
                &name_path,
                format!("{path}: the argument \"{name}\" is declared twice"),
            ));
        }

        let type_path = format!("{path}.type");
        let type_text = read_string(object, "type", &type_path)?;
        let argument_type = match type_text.as_str() {
            "string" => InstalledOrderArgumentType::String,
            "number" => InstalledOrderArgumentType::Number,
            "boolean" => InstalledOrderArgumentType::Boolean,
            other => {
                return Err(row_refusal(
                    &type_path,
                    format!(
                        "{path}: the argument \"{name}\" has the unknown type \"{other}\"; \
                         the declared types are {INSTALLED_ORDER_ARGUMENT_TYPES:?}"
                    ),
                ))
            }
        };

        let required_path = format!("{path}.required");
        let required = match object.get("required") {
            Some(Value::Bool(value)) => *value,
            Some(other) => {
                return Err(row_refusal(
                    &required_path,
                    format!("{required_path} must be a boolean (found {other})"),
                ))
            }
            None => {
                return Err(row_refusal(
                    &required_path,
                    format!("{path}: the argument \"{name}\" must declare required"),
                ))
            }
        };

        arguments.push(InstalledOrderActionArgument {
            name,
            argument_type,
            required,
        });
    }

    Ok(arguments)
}

/// Refuse any key in `object` that `allowed` does not define, naming the exact
/// path (`<owner>.<key>`).
fn reject_unknown_keys(
    object: &Map<String, Value>,
    allowed: &[&str],
    owner_path: &str,
) -> InstalledAppResult<()> {
    for key in object.keys() {
        if !allowed.contains(&key.as_str()) {
            return Err(InstalledAppError::field(
                InstalledAppRefusalCode::ManifestUnknownField,
                format!("{owner_path}.{key}"),
                format!(
                    "{owner_path} carries the unknown field \"{key}\"; it defines exactly {allowed:?}"
                ),
            ));
        }
    }
    Ok(())
}

/// Read a required string field, naming `path` on failure.
fn read_string(object: &Map<String, Value>, key: &str, path: &str) -> InstalledAppResult<String> {
    match object.get(key) {
        Some(Value::String(text)) => Ok(text.clone()),
        Some(other) => Err(row_refusal(
            path,
            format!("{path} must be a string (found {other})"),
        )),
        None => Err(row_refusal(path, format!("{path} is required"))),
    }
}

/// A [`InstalledAppRefusalCode::ManifestInvalidField`] refusal at `path`.
fn row_refusal(path: &str, detail: impl Into<String>) -> InstalledAppError {
    InstalledAppError::field(InstalledAppRefusalCode::ManifestInvalidField, path, detail)
}

// ---------------------------------------------------------------------------
// The host-side read (per call, no cache)
// ---------------------------------------------------------------------------

/// Read an installed application's declared order actions from its canonical
/// manifest, **from disk, per call**.
///
/// Same discipline as [`super::authority::read_authority_grants`]: the canonical
/// `<app_data_dir>/installed-apps/<id>/manifest.json` is re-read on every call
/// through [`super::store::read_manifest_file`], which re-runs the whole parser —
/// so a declaration changed on disk is observed on the next call and nothing
/// survives a previous one.
///
/// # Fail-closed
///
/// A malformed id, a missing install directory, an unreadable canonical manifest
/// or a package that declares no `capabilities` key all declare **zero** actions
/// — never a partial or optimistic set. A reply therefore never carries a
/// declaration the package did not make.
pub fn read_installed_order_actions(app_data_dir: &Path, app_id: &str) -> Vec<InstalledOrderAction> {
    let Ok(id) = super::super::window::normalize_app_id(app_id) else {
        return Vec::new();
    };
    let app_dir = super::super::store::app_dir(
        &super::super::store::install_root(app_data_dir),
        &id,
    );
    let Ok(manifest) = super::super::store::read_manifest_file(&app_dir) else {
        return Vec::new();
    };
    let Some(capabilities) = manifest.capabilities.as_ref() else {
        return Vec::new();
    };
    capabilities.order_actions.clone().unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    /// The canonical capabilities object a v2 manifest carries.
    fn capabilities_with(row: Value) -> Map<String, Value> {
        capabilities_with_rows(json!([row]))
    }

    fn capabilities_with_rows(rows: Value) -> Map<String, Value> {
        let capabilities = json!({ "version": 1, "orderActions": rows });
        capabilities.as_object().expect("object").clone()
    }

    fn valid_row(id: &str) -> Value {
        json!({
            "id": id,
            "label": "Create note",
            "description": "Create a note with the given text.",
            "risk": "changing",
            "undoable": true,
            "args": [{ "name": "text", "type": "string", "required": true }]
        })
    }

    fn refusal(capabilities: &Map<String, Value>) -> InstalledAppError {
        read_order_actions(capabilities).expect_err("expected a refusal")
    }

    #[test]
    fn the_vocabularies_are_the_plans_closed_arrays() {
        assert_eq!(INSTALLED_ORDER_RISKS, ["read", "changing", "destructive"]);
        assert!(
            !INSTALLED_ORDER_RISKS.contains(&"unknown"),
            "unknown is a verdict, never a declarable risk"
        );
        assert_eq!(INSTALLED_ORDER_ARGUMENT_TYPES, ["string", "number", "boolean"]);
        assert_eq!(MANIFEST_ORDER_ACTION_KEYS.len(), 7);
        assert_eq!(MANIFEST_ORDER_ACTION_REQUIRED_KEYS.len(), 6);
        assert!(!MANIFEST_ORDER_ACTION_REQUIRED_KEYS.contains(&"consequence"));
    }

    #[test]
    fn an_absent_key_declares_nothing_and_an_explicit_null_is_inert() {
        let mut capabilities = json!({ "version": 1 });
        assert_eq!(
            read_order_actions(capabilities.as_object().expect("object")).expect("absent"),
            None
        );
        capabilities["orderActions"] = Value::Null;
        assert_eq!(
            read_order_actions(capabilities.as_object().expect("object")).expect("null"),
            None
        );
    }

    #[test]
    fn an_empty_declared_list_reads_as_zero_actions() {
        let capabilities = capabilities_with_rows(json!([]));
        let declared = read_order_actions(&capabilities).expect("empty list").expect("declared");
        assert!(declared.is_empty());
    }

    #[test]
    fn rows_are_kept_in_declaration_order() {
        let capabilities = capabilities_with_rows(json!([
            valid_row("notes.first"),
            valid_row("notes.second")
        ]));
        let declared = read_order_actions(&capabilities).expect("two rows").expect("declared");
        assert_eq!(
            declared.iter().map(|row| row.id.as_str()).collect::<Vec<_>>(),
            ["notes.first", "notes.second"]
        );
    }

    #[test]
    fn a_read_row_must_not_be_undoable() {
        let error = refusal(&capabilities_with(json!({
            "id": "notes.list",
            "label": "List notes",
            "description": "Read every note.",
            "risk": "read",
            "undoable": true,
            "args": []
        })));
        assert_eq!(error.code, InstalledAppRefusalCode::ManifestInvalidField);
        assert_eq!(
            error.field.as_deref(),
            Some("capabilities.orderActions[0].undoable")
        );
    }

    #[test]
    fn a_read_row_must_not_carry_a_consequence() {
        let error = refusal(&capabilities_with(json!({
            "id": "notes.list",
            "label": "List notes",
            "description": "Read every note.",
            "risk": "read",
            "undoable": false,
            "consequence": "Nothing is changed.",
            "args": []
        })));
        assert_eq!(error.code, InstalledAppRefusalCode::ManifestInvalidField);
        assert_eq!(
            error.field.as_deref(),
            Some("capabilities.orderActions[0].consequence")
        );
    }

    #[test]
    fn an_irreversible_non_read_row_needs_a_consequence() {
        let error = refusal(&capabilities_with(json!({
            "id": "notes.purge",
            "label": "Purge",
            "description": "Delete every note.",
            "risk": "destructive",
            "undoable": false,
            "args": []
        })));
        assert_eq!(error.code, InstalledAppRefusalCode::ManifestInvalidField);
        assert_eq!(
            error.field.as_deref(),
            Some("capabilities.orderActions[0].consequence")
        );
    }

    #[test]
    fn an_unknown_risk_is_refused_at_its_path() {
        let error = refusal(&capabilities_with(json!({
            "id": "notes.mystery",
            "label": "Mystery",
            "description": "Unknown reach.",
            "risk": "unknown",
            "undoable": true,
            "args": []
        })));
        assert_eq!(error.code, InstalledAppRefusalCode::ManifestInvalidField);
        assert_eq!(error.field.as_deref(), Some("capabilities.orderActions[0].risk"));
        assert!(error.detail.contains("not declarable"));
    }

    #[test]
    fn a_duplicate_action_id_is_refused_at_the_second_index() {
        let error = refusal(&capabilities_with_rows(json!([
            valid_row("notes.create"),
            valid_row("notes.create")
        ])));
        assert_eq!(error.code, InstalledAppRefusalCode::ManifestInvalidField);
        assert_eq!(error.field.as_deref(), Some("capabilities.orderActions[1].id"));
        assert!(error.detail.contains("more than once"));
    }

    #[test]
    fn an_unknown_argument_type_is_refused_at_its_path() {
        let error = refusal(&capabilities_with(json!({
            "id": "notes.schedule",
            "label": "Schedule",
            "description": "Schedule a note.",
            "risk": "changing",
            "undoable": true,
            "args": [{ "name": "when", "type": "date", "required": true }]
        })));
        assert_eq!(error.code, InstalledAppRefusalCode::ManifestInvalidField);
        assert_eq!(
            error.field.as_deref(),
            Some("capabilities.orderActions[0].args[0].type")
        );
    }

    #[test]
    fn a_blank_argument_name_is_refused_at_its_path() {
        let error = refusal(&capabilities_with(json!({
            "id": "notes.create",
            "label": "Create note",
            "description": "Create a note.",
            "risk": "changing",
            "undoable": true,
            "args": [{ "name": "  ", "type": "string", "required": true }]
        })));
        assert_eq!(error.code, InstalledAppRefusalCode::ManifestInvalidField);
        assert_eq!(
            error.field.as_deref(),
            Some("capabilities.orderActions[0].args[0].name")
        );
    }

    #[test]
    fn a_duplicate_argument_name_is_refused_at_its_path() {
        let error = refusal(&capabilities_with(json!({
            "id": "notes.create",
            "label": "Create note",
            "description": "Create a note.",
            "risk": "changing",
            "undoable": true,
            "args": [
                { "name": "text", "type": "string", "required": true },
                { "name": "text", "type": "number", "required": false }
            ]
        })));
        assert_eq!(error.code, InstalledAppRefusalCode::ManifestInvalidField);
        assert_eq!(
            error.field.as_deref(),
            Some("capabilities.orderActions[0].args[1].name")
        );
    }

    #[test]
    fn an_unknown_key_inside_a_row_is_refused_at_its_path() {
        let error = refusal(&capabilities_with(json!({
            "id": "notes.create",
            "label": "Create note",
            "description": "Create a note.",
            "risk": "changing",
            "undoable": true,
            "capability": "data.tables",
            "args": []
        })));
        assert_eq!(error.code, InstalledAppRefusalCode::ManifestUnknownField);
        assert_eq!(
            error.field.as_deref(),
            Some("capabilities.orderActions[0].capability")
        );
    }

    #[test]
    fn a_valid_row_serializes_the_exact_record_shape() {
        let capabilities = capabilities_with(valid_row("notes.create"));
        let declared = read_order_actions(&capabilities).expect("valid").expect("declared");
        let encoded = serde_json::to_value(&declared[0]).expect("serialize");
        let mut keys: Vec<&str> = encoded
            .as_object()
            .expect("object")
            .keys()
            .map(String::as_str)
            .collect();
        keys.sort_unstable();
        assert_eq!(keys, ["args", "description", "id", "label", "risk", "undoable"]);
        assert!(
            !encoded.as_object().expect("object").contains_key("consequence"),
            "an unset consequence is an ABSENT key, never null"
        );
        assert_eq!(encoded["risk"], json!("changing"));
        assert_eq!(encoded["args"][0]["type"], json!("string"));
    }

    #[test]
    fn an_irreversible_row_serializes_its_consequence() {
        let capabilities = capabilities_with(json!({
            "id": "notes.purge",
            "label": "Purge",
            "description": "Delete every note.",
            "risk": "destructive",
            "undoable": false,
            "consequence": "Every note is deleted as soon as you confirm; this cannot be undone.",
            "args": []
        }));
        let declared = read_order_actions(&capabilities).expect("valid").expect("declared");
        let encoded = serde_json::to_value(&declared[0]).expect("serialize");
        assert_eq!(
            encoded["consequence"],
            json!("Every note is deleted as soon as you confirm; this cannot be undone.")
        );
        assert_eq!(encoded["args"], json!([]));
    }

    #[test]
    fn an_unreadable_install_declares_nothing() {
        let dir = tempfile::tempdir().expect("tempdir");
        assert!(
            read_installed_order_actions(dir.path(), "qa3291-absent").is_empty(),
            "a missing install declares zero actions"
        );
        // A malformed id never escapes the install root.
        assert!(read_installed_order_actions(dir.path(), "../../etc").is_empty());
        // A reserved (built-in) id is not an installed application.
        assert!(read_installed_order_actions(dir.path(), "terminal").is_empty());
    }
}
