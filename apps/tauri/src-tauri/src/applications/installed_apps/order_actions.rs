//! The installed order-action declaration (`capabilities.orderActions`).
//!
//! # What this module owns
//!
//! The **declaration contract** of an installed application's order surface
//! (Spec #3291, slice 1 — "declaration & reach; NOTHING ACTS"):
//!
//! * [`InstalledOrderAction`] — the row an author declares: the field set the
//!   frontend's `FredoOrderAction` (`apps/ui/src/shared/order/orderActions.ts`)
//!   carries, PLUS the **routing key** `hostAction` that Spec #3433 (the act leg)
//!   adds at `manifestVersion: 3`. The routing target is the DECLARATION's datum,
//!   never the model's — a capability-bearing step relays to the host action the
//!   package named, and only a [`DISPATCH_TABLE`] row is dispatchable at all.
//!   #3291's D-10 deliberately left the key out of v2 ("a routing field no leg
//!   reads would look accepted consent"); this slice is the leg that reads it, so
//!   the key lands behind its own version bump (`3`) and v2 keeps its exact seven.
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
//! `capabilities.orderActions` is legal **only** at `manifestVersion >= 2`, and a
//! row's `hostAction` only at `manifestVersion >= 3`. Legality is enforced by the
//! version-dependent CAPABILITY key set ([`super::capability_keys_for`]) and the
//! version-dependent ROW key set ([`order_action_keys_for`]), so a v1 package
//! carrying the capability key — or a v2 package carrying a row's routing key —
//! is refused with the EXISTING [`InstalledAppRefusalCode::ManifestUnknownField`]
//! code at the exact path (`capabilities.orderActions`,
//! `capabilities.orderActions[i].hostAction`): no new refusal code is added (the
//! set stays frozen at 22).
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
//!   `string | number | boolean`, and a boolean `required`;
//! * `hostAction`, when present, MUST name a [`DISPATCH_TABLE`] action — an empty
//!   or unknown routing target is refused (an unroutable declaration is the
//!   "accepted consent" this module exists to prevent). The key is OPTIONAL: a row
//!   without it is an **app-local step** the package's own code applies.
//!
//! An invalid row is refused with [`InstalledAppRefusalCode::ManifestInvalidField`]
//! naming the exact field path (`capabilities.orderActions[i].<field>`); an
//! unknown key inside a row or an argument is
//! [`InstalledAppRefusalCode::ManifestUnknownField`] at that same exact path.

use std::path::Path;

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

use super::super::dispatch::DISPATCH_TABLE;
use super::{InstalledAppError, InstalledAppRefusalCode, InstalledAppResult};

/// The capability key that declares an order surface (`manifestVersion: 2` and
/// later).
pub const MANIFEST_ORDER_ACTIONS_KEY: &str = "orderActions";

/// The dotted path every declaration row is refused at.
pub const CAPABILITIES_ORDER_ACTIONS: &str = "capabilities.orderActions";

/// Every key one `capabilities.orderActions[i]` object defines at
/// `manifestVersion: 2` — the SHIPPED set #3291 closed. Closed: an unknown key is
/// refused at its exact path, because a declaration this build does not read must
/// never look accepted.
///
/// `manifestVersion: 3` extends it by exactly ONE key
/// ([`MANIFEST_ORDER_ACTION_HOST_ACTION_KEY`]) — see [`order_action_keys_for`].
pub const MANIFEST_ORDER_ACTION_KEYS: [&str; 7] = [
    "id",
    "label",
    "description",
    "risk",
    "undoable",
    "consequence",
    "args",
];

/// The row's **routing key** (`manifestVersion: 3` and later, Spec #3433): the
/// host action a capability-bearing step relays to.
///
/// It is the DECLARATION's datum — the host resolves the routing target from the
/// manifest, never from a model-supplied payload — and it must name a
/// [`DISPATCH_TABLE`] row to be dispatchable at all.
pub const MANIFEST_ORDER_ACTION_HOST_ACTION_KEY: &str = "hostAction";

/// The first `manifestVersion` that defines
/// [`MANIFEST_ORDER_ACTION_HOST_ACTION_KEY`].
pub const MANIFEST_ORDER_ACTION_HOST_ACTION_MIN_VERSION: u32 = 3;

/// The keys one `capabilities.orderActions[i]` object defines for a given
/// `manifestVersion`.
///
/// v2 defines the shipped seven; v3 adds `hostAction`. Same discipline as
/// [`super::capability_keys_for`]: the set is CLOSED per version, so the key is
/// refused with [`InstalledAppRefusalCode::ManifestUnknownField`] at its exact
/// path on every version that does not define it — the shipped code, none added.
pub fn order_action_keys_for(manifest_version: u32) -> Vec<&'static str> {
    let mut keys = MANIFEST_ORDER_ACTION_KEYS.to_vec();
    if manifest_version >= MANIFEST_ORDER_ACTION_HOST_ACTION_MIN_VERSION {
        keys.push(MANIFEST_ORDER_ACTION_HOST_ACTION_KEY);
    }
    keys
}

/// The host actions a row's `hostAction` may name, in [`DISPATCH_TABLE`]'s order.
///
/// Derived from the dispatcher's own table so the validator, the generated
/// authoring schema and the kit publish ONE vocabulary (G-494) — a name this
/// build cannot dispatch is refused at install rather than at the first act.
pub fn dispatchable_host_actions() -> Vec<&'static str> {
    DISPATCH_TABLE.iter().map(|(action, _)| *action).collect()
}

/// The keys one declaration row MUST carry. `consequence` is deliberately
/// absent: the declarability rule makes it required for an irreversible
/// non-`read` row and forbidden for a `read` row, so it can never be a plain
/// `required` entry. `hostAction` is absent for the same reason in the other
/// direction: it is OPTIONAL, and a row without it is an app-local step.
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
/// The field set is the frontend's `FredoOrderAction` EXACTLY
/// (`id, label, description, risk, undoable, consequence?, args`) at
/// `manifestVersion: 2`, extended at `manifestVersion: 3` by the optional routing
/// key `hostAction` (Spec #3433). The type is ALSO written into the canonical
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
    /// The routing key (`manifestVersion: 3` only): the [`DISPATCH_TABLE`] action
    /// a capability-bearing step relays to. `None` — the key is absent — is an
    /// **app-local** step the package's own code applies. An unset optional is an
    /// ABSENT key, never `null` (G-413).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub host_action: Option<String>,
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
/// The caller ([`super::read_capabilities`]) has already refused the key itself on
/// a v1 manifest through the version-dependent capability key set, so this reader
/// only ever sees a key the declared version defines. `manifest_version` is the
/// version the PACKAGE declared (never the accepted set): it selects the ROW key
/// set, so a v2 row carrying `hostAction` is refused as an unknown field.
pub fn read_order_actions(
    capabilities: &Map<String, Value>,
    manifest_version: u32,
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
        let action = read_order_action(index, row, manifest_version)?;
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
fn read_order_action(
    index: usize,
    row: &Value,
    manifest_version: u32,
) -> InstalledAppResult<InstalledOrderAction> {
    let path = format!("{CAPABILITIES_ORDER_ACTIONS}[{index}]");

    let Value::Object(object) = row else {
        return Err(row_refusal(
            &path,
            format!("{path} must be an action declaration object (found {row})"),
        ));
    };
    reject_unknown_keys(
        object,
        &order_action_keys_for(manifest_version),
        &path,
        manifest_version,
    )?;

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
        Some(Value::Array(entries)) => {
            read_order_action_arguments(entries, &args_path, manifest_version)?
        }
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

    // The routing key is decided LAST so EVERY #3291 refusal keeps its exact
    // precedence: a package that was refused before this slice is refused at the
    // same path and with the same code (the shipped rule moved for nobody).
    let host_action = read_host_action(object, &path, manifest_version)?;

    Ok(InstalledOrderAction {
        id,
        label,
        description,
        risk,
        undoable,
        consequence,
        args,
        host_action,
    })
}

/// One row's optional `hostAction` — the routing key, defined at
/// [`MANIFEST_ORDER_ACTION_HOST_ACTION_MIN_VERSION`] and later.
///
/// Absent (or an explicit `null`, treated as absent like `consequence`) is the
/// **app-local** step: the host dispatches the host-named DOM event and the
/// package's own code applies it. A present value must be a NON-EMPTY name of a
/// [`DISPATCH_TABLE`] action — an empty or unknown routing target would be a
/// declaration the act leg can never honour, i.e. "accepted consent" for nothing.
///
/// On a version that does not define the key the caller has already refused it as
/// an unknown field, so this reader returns `None` there rather than re-reading it.
fn read_host_action(
    object: &Map<String, Value>,
    path: &str,
    manifest_version: u32,
) -> InstalledAppResult<Option<String>> {
    if manifest_version < MANIFEST_ORDER_ACTION_HOST_ACTION_MIN_VERSION {
        return Ok(None);
    }

    let host_action_path = format!("{path}.{MANIFEST_ORDER_ACTION_HOST_ACTION_KEY}");
    let host_action = match object.get(MANIFEST_ORDER_ACTION_HOST_ACTION_KEY) {
        None | Some(Value::Null) => return Ok(None),
        Some(Value::String(text)) => text.clone(),
        Some(other) => {
            return Err(row_refusal(
                &host_action_path,
                format!("{host_action_path} must be a string when present (found {other})"),
            ))
        }
    };

    if host_action.trim().is_empty() {
        return Err(row_refusal(
            &host_action_path,
            format!(
                "{host_action_path} must name a host action; an empty routing target is not a \
                 routing target"
            ),
        ));
    }

    let dispatchable = dispatchable_host_actions();
    if !dispatchable.contains(&host_action.as_str()) {
        return Err(row_refusal(
            &host_action_path,
            format!(
                "{host_action_path} \"{host_action}\" is not an action this host can dispatch; the \
                 dispatchable actions are {dispatchable:?}"
            ),
        ));
    }

    Ok(Some(host_action))
}

/// One row's `args`: every argument named, uniquely, with a declared type and a
/// boolean `required`.
fn read_order_action_arguments(
    entries: &[Value],
    args_path: &str,
    manifest_version: u32,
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
        reject_unknown_keys(
            object,
            &MANIFEST_ORDER_ACTION_ARGUMENT_KEYS,
            &path,
            manifest_version,
        )?;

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
///
/// `declared_version` is the version the PACKAGE declared — never the accepted
/// set — so the detail names the version that did not recognise the key, exactly
/// as the capability-level scan does (`manifest.rs::reject_unknown_keys`).
fn reject_unknown_keys(
    object: &Map<String, Value>,
    allowed: &[&str],
    owner_path: &str,
    declared_version: u32,
) -> InstalledAppResult<()> {
    for key in object.keys() {
        if !allowed.contains(&key.as_str()) {
            return Err(InstalledAppError::field(
                InstalledAppRefusalCode::ManifestUnknownField,
                format!("{owner_path}.{key}"),
                format!(
                    "{owner_path} carries the unknown field \"{key}\"; manifestVersion \
                     {declared_version} defines exactly {allowed:?}"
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

/// Read an installed application's declared order actions from its published
/// declaration, **from disk, per call**.
///
/// Same discipline as [`super::super::authority::read_authority_grants`]: the
/// declaration is resolved on every call through the ONE published-app
/// resolution ([`super::super::addon_source::read_published_declaration`]) — a
/// registry package's canonical
/// `<app_data_dir>/installed-apps/<id>/manifest.json` or a folder-sourced app's
/// own `<folder>/fredo-app.json`, with the registry winning for a shared id (the
/// SAME precedence the listing, open, serve and authority paths apply). Both
/// readers re-run the whole parser, so a declaration changed on disk is observed
/// on the next call and nothing survives a previous one.
///
/// The folder declaration's RECORDED declaration pin (Spec #3504, R-2.5) is
/// verified on its one buffer before the declaration is parsed, so a pinned
/// declaration that changed since its grant never reaches this read.
///
/// # Fail-closed
///
/// A malformed or reserved id (the first gate,
/// [`super::super::window::normalize_app_id`]), an id no published source
/// provides, an unreadable canonical manifest, a folder declaration refused by
/// its recorded pin, a malformed declaration or a package that declares no
/// `capabilities` key all declare **zero** actions — never a partial or
/// optimistic set. A reply therefore never carries a declaration the package did
/// not make.
pub fn read_installed_order_actions(app_data_dir: &Path, app_id: &str) -> Vec<InstalledOrderAction> {
    let Ok(id) = super::super::window::normalize_app_id(app_id) else {
        return Vec::new();
    };
    let Ok(manifest) =
        super::super::addon_source::read_published_declaration(app_data_dir, &id)
    else {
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
    use crate::installed_apps::{addon_folder, local_backend, store, PACKAGE_MANIFEST_FILENAME};
    use serde_json::json;
    use std::path::PathBuf;

    /// The `manifestVersion` every #3291 row pin was authored at.
    const V2: u32 = 2;
    /// The version that defines the routing key.
    const V3: u32 = 3;

    /// The canonical capabilities object a manifest carries.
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

    /// The shipped v2 row plus its routing key.
    fn routed_row(id: &str, host_action: Value) -> Value {
        let mut row = valid_row(id);
        row["hostAction"] = host_action;
        row
    }

    fn refusal(capabilities: &Map<String, Value>) -> InstalledAppError {
        read_order_actions(capabilities, V2).expect_err("expected a refusal")
    }

    fn refusal_at(capabilities: &Map<String, Value>, version: u32) -> InstalledAppError {
        read_order_actions(capabilities, version).expect_err("expected a refusal")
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
        assert!(
            !MANIFEST_ORDER_ACTION_REQUIRED_KEYS.contains(&MANIFEST_ORDER_ACTION_HOST_ACTION_KEY),
            "the routing key is OPTIONAL: a row without it is the app-local step"
        );
    }

    /// The row key set is VERSION-DEPENDENT and derived from ONE shipped array —
    /// v2 keeps its exact seven (#3291's regression set), v3 adds exactly one.
    #[test]
    fn the_row_key_sets_are_version_dependent() {
        assert_eq!(
            order_action_keys_for(V2),
            MANIFEST_ORDER_ACTION_KEYS.to_vec(),
            "v2 defines exactly the shipped seven row keys"
        );
        let mut v3 = MANIFEST_ORDER_ACTION_KEYS.to_vec();
        v3.push(MANIFEST_ORDER_ACTION_HOST_ACTION_KEY);
        assert_eq!(
            order_action_keys_for(V3),
            v3,
            "v3 adds exactly one row key: hostAction"
        );
        assert_eq!(order_action_keys_for(V3).len(), 8);
        assert_eq!(MANIFEST_ORDER_ACTION_HOST_ACTION_KEY, "hostAction");
        assert_eq!(MANIFEST_ORDER_ACTION_HOST_ACTION_MIN_VERSION, 3);
    }

    /// The routing vocabulary is the DISPATCHER's table, in its order — one
    /// source, so the validator, the generated schema and the kit cannot drift.
    #[test]
    fn the_dispatchable_host_actions_are_the_dispatch_table_in_order() {
        let actions = dispatchable_host_actions();
        assert_eq!(
            actions,
            DISPATCH_TABLE
                .iter()
                .map(|(action, _)| *action)
                .collect::<Vec<_>>()
        );
        assert_eq!(actions.len(), 8, "the shipped table is eight rows");
        assert_eq!(actions[0], "application_data_read");
        assert_eq!(actions[7], "spawn_terminal_session");
    }

    #[test]
    fn an_absent_key_declares_nothing_and_an_explicit_null_is_inert() {
        let mut capabilities = json!({ "version": 1 });
        assert_eq!(
            read_order_actions(capabilities.as_object().expect("object"), V3).expect("absent"),
            None
        );
        capabilities["orderActions"] = Value::Null;
        assert_eq!(
            read_order_actions(capabilities.as_object().expect("object"), V3).expect("null"),
            None
        );
    }

    #[test]
    fn an_empty_declared_list_reads_as_zero_actions() {
        let capabilities = capabilities_with_rows(json!([]));
        let declared = read_order_actions(&capabilities, V2)
            .expect("empty list")
            .expect("declared");
        assert!(declared.is_empty());
    }

    #[test]
    fn rows_are_kept_in_declaration_order() {
        let capabilities = capabilities_with_rows(json!([
            valid_row("notes.first"),
            valid_row("notes.second")
        ]));
        let declared = read_order_actions(&capabilities, V2)
            .expect("two rows")
            .expect("declared");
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
        let declared = read_order_actions(&capabilities, V2)
            .expect("valid")
            .expect("declared");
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
        assert!(
            !encoded
                .as_object()
                .expect("object")
                .contains_key(MANIFEST_ORDER_ACTION_HOST_ACTION_KEY),
            "an app-local row (no hostAction) serializes NO hostAction key, never null"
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
        let declared = read_order_actions(&capabilities, V2)
            .expect("valid")
            .expect("declared");
        let encoded = serde_json::to_value(&declared[0]).expect("serialize");
        assert_eq!(
            encoded["consequence"],
            json!("Every note is deleted as soon as you confirm; this cannot be undone.")
        );
        assert_eq!(encoded["args"], json!([]));
    }

    // ── The routing key (Spec #3433, ST-1) ────────────────────────────────

    /// F-17(a)/(d) — a v3 row CARRIES its routing key, and the serialized record
    /// carries it (present) or omits it entirely (absent) — G-413.
    #[test]
    fn a_v3_row_carries_its_routing_key_onto_the_record() {
        let capabilities = capabilities_with(routed_row("notes.create", json!("application_data_write")));
        let declared = read_order_actions(&capabilities, V3)
            .expect("a v3 routed row installs")
            .expect("declared");
        assert_eq!(
            declared[0].host_action.as_deref(),
            Some("application_data_write")
        );

        let encoded = serde_json::to_value(&declared[0]).expect("serialize");
        assert_eq!(
            encoded[MANIFEST_ORDER_ACTION_HOST_ACTION_KEY],
            json!("application_data_write"),
            "the PRESENT key serializes in the manifest's own camelCase spelling"
        );

        // The app-local form: a v3 row WITHOUT the key is legal, and the record
        // carries no key at all — absent, never null (G-413 / F-17(d)).
        let app_local = capabilities_with(valid_row("notes.focus"));
        let declared = read_order_actions(&app_local, V3)
            .expect("a v3 row without a routing key is the app-local step")
            .expect("declared");
        assert_eq!(declared[0].host_action, None);
        let encoded = serde_json::to_value(&declared[0]).expect("serialize");
        assert!(
            !encoded
                .as_object()
                .expect("object")
                .contains_key(MANIFEST_ORDER_ACTION_HOST_ACTION_KEY),
            "a performed app-local row must not carry a null hostAction key"
        );
    }

    /// F-17(a) — a v2 package carrying the routing key is the SHIPPED
    /// `ManifestUnknownField` at the exact path. This is the mutation the QA row
    /// names: if v2's key set gains `hostAction`, this pin reddens.
    #[test]
    fn a_v2_row_carrying_the_routing_key_is_an_unknown_field_at_its_path() {
        let capabilities =
            capabilities_with(routed_row("notes.create", json!("application_data_write")));
        let error = refusal_at(&capabilities, V2);
        assert_eq!(error.code, InstalledAppRefusalCode::ManifestUnknownField);
        assert_eq!(
            error.field.as_deref(),
            Some("capabilities.orderActions[0].hostAction"),
            "the refusal names the ROW key path, not the capability path"
        );
        assert!(
            error.detail.contains("manifestVersion 2 "),
            "the detail names the DECLARED version: {}",
            error.detail
        );
    }

    /// F-17(a) — an unknown routing target is the shipped `ManifestInvalidField`
    /// at the row key's path, and a blank one is refused too (an empty routing
    /// target is not a routing target).
    #[test]
    fn a_routing_key_outside_the_dispatch_table_is_refused_at_its_path() {
        for host_action in [
            json!("application_data_read_all"),
            json!("installed_app_invoke"),
            json!(""),
            json!("   "),
            json!(" application_data_read"),
        ] {
            let capabilities = capabilities_with(routed_row("notes.create", host_action.clone()));
            let error = refusal_at(&capabilities, V3);
            assert_eq!(
                error.code,
                InstalledAppRefusalCode::ManifestInvalidField,
                "{host_action:?} must be an invalid field, not an unknown key"
            );
            assert_eq!(
                error.field.as_deref(),
                Some("capabilities.orderActions[0].hostAction"),
                "{host_action:?} must be refused at the routing key's path"
            );
        }

        // A NON-STRING routing target is refused at the same path.
        let capabilities = capabilities_with(routed_row("notes.create", json!({ "action": "x" })));
        let error = refusal_at(&capabilities, V3);
        assert_eq!(error.code, InstalledAppRefusalCode::ManifestInvalidField);
        assert_eq!(
            error.field.as_deref(),
            Some("capabilities.orderActions[0].hostAction")
        );
    }

    /// The routing key is the DECLARATION's datum per row: two rows may name the
    /// same host action (F-17's edge case), and naming a legal-but-not-an-order
    /// action (`application_data_declare`) is accepted — the table decides.
    #[test]
    fn two_rows_may_share_a_routing_key() {
        let capabilities = capabilities_with_rows(json!([
            routed_row("notes.create", json!("application_data_write")),
            routed_row("notes.declare", json!("application_data_declare"))
        ]));
        let declared = read_order_actions(&capabilities, V3)
            .expect("a shared routing key is legal")
            .expect("declared");
        assert_eq!(
            declared
                .iter()
                .map(|row| row.host_action.as_deref().expect("routed"))
                .collect::<Vec<_>>(),
            ["application_data_write", "application_data_declare"]
        );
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

    // ── The published-declaration read (Spec #3507, ST-4) ────────────────────

    /// The addon-folder app id the ST-4 fixtures declare.
    const ADDON_APP_ID: &str = "qa3507-orders";

    /// A `manifestVersion: 2` declaration carrying `rows` as its
    /// `capabilities.orderActions` array (the shipped v2 shape).
    fn orders_manifest(id: &str, rows: Value) -> String {
        json!({
            "manifestVersion": V2,
            "id": id,
            "displayName": "QA 3507 orders",
            "version": "1.0.0",
            "engines": { "fredo": ">=0.1.0" },
            "entry": { "document": "index.html", "module": "main.js" },
            "capabilities": { "version": 1, "orderActions": rows }
        })
        .to_string()
    }

    /// A declarable v2 READ row (`undoable: false`, no consequence, no args).
    fn read_row(id: &str) -> Value {
        json!({
            "id": id,
            "label": "Read notes",
            "description": "Read every note.",
            "risk": "read",
            "undoable": false,
            "args": []
        })
    }

    /// Write a folder-sourced app (`<data>/addon-apps/<folder>/fredo-app.json`
    /// plus its two entry files) and configure that root as the addon folder.
    /// Returns the app folder.
    fn write_addon_order_app(data: &Path, folder: &str, declaration: &str) -> PathBuf {
        let root = data.join("addon-apps");
        let dir = root.join(folder);
        std::fs::create_dir_all(&dir).expect("create app dir");
        std::fs::write(dir.join(PACKAGE_MANIFEST_FILENAME), declaration)
            .expect("write declaration");
        std::fs::write(dir.join("index.html"), b"<!doctype html>").expect("index");
        std::fs::write(dir.join("main.js"), b"export function mount() {}").expect("main");
        addon_folder::write_addon_folder(data, Some(&root)).expect("set folder");
        dir
    }

    /// Write a registry package (`<data>/installed-apps/<id>/manifest.json`).
    /// Returns the package directory.
    fn write_registry_order_app(data: &Path, id: &str, declaration: &str) -> PathBuf {
        let dir = store::app_dir(&store::install_root(data), id);
        std::fs::create_dir_all(&dir).expect("create registry dir");
        std::fs::write(dir.join("manifest.json"), declaration).expect("write manifest");
        dir
    }

    /// ST-4 (a) / F-43 reply clause, F-44, S-18 — the addon-folder declaration
    /// feeds the host read: the two declared read rows arrive in declaration
    /// order. Reddens if the read reverts to the registry canonical manifest
    /// only, because this route has no registry copy at all.
    #[test]
    fn an_addon_folder_declaration_feeds_the_host_read() {
        let data = tempfile::tempdir().expect("tempdir");
        let declaration = orders_manifest(
            ADDON_APP_ID,
            json!([read_row("notes.list"), read_row("notes.snapshot")]),
        );
        write_addon_order_app(data.path(), "orders-app", &declaration);

        let actions = read_installed_order_actions(data.path(), ADDON_APP_ID);
        assert_eq!(
            actions.iter().map(|row| row.id.as_str()).collect::<Vec<_>>(),
            ["notes.list", "notes.snapshot"],
            "the addon declaration's two read rows arrive in declaration order"
        );
        assert!(
            !store::app_dir(&store::install_root(data.path()), ADDON_APP_ID).is_dir(),
            "the addon-folder route has NO registry copy — the read resolved the folder source"
        );
    }

    /// ST-4 (b) / R-3.5 — for a shared id the registry's declaration wins; the
    /// control (the same addon folder, no registry directory) returns the addon
    /// rows.
    #[test]
    fn the_registry_declaration_wins_over_the_addon_folder() {
        let data = tempfile::tempdir().expect("tempdir");
        write_addon_order_app(
            data.path(),
            "orders-app",
            &orders_manifest(ADDON_APP_ID, json!([read_row("addon.read")])),
        );

        // CONTROL: no registry directory → the addon rows are read.
        let control = read_installed_order_actions(data.path(), ADDON_APP_ID);
        assert_eq!(
            control.iter().map(|row| row.id.as_str()).collect::<Vec<_>>(),
            ["addon.read"],
            "without a registry copy the addon declaration is the read"
        );

        // The SAME id also has a registry package: the registry wins.
        write_registry_order_app(
            data.path(),
            ADDON_APP_ID,
            &orders_manifest(
                ADDON_APP_ID,
                json!([read_row("registry.read"), read_row("registry.second")]),
            ),
        );
        let actions = read_installed_order_actions(data.path(), ADDON_APP_ID);
        assert_eq!(
            actions.iter().map(|row| row.id.as_str()).collect::<Vec<_>>(),
            ["registry.read", "registry.second"],
            "the registry's rows win for a shared id (R-3.5)"
        );
    }

    /// ST-4 (c) / R-2.5 (folder half) — an addon declaration that changed under
    /// its recorded declaration pin fails closed to zero actions. Controls: the
    /// untouched pinned declaration reads; dropping the pin lets the changed
    /// bytes read again.
    #[test]
    fn a_pinned_addon_declaration_that_changed_fails_closed() {
        let data = tempfile::tempdir().expect("tempdir");
        let original = orders_manifest(ADDON_APP_ID, json!([read_row("notes.list")]));
        let dir = write_addon_order_app(data.path(), "orders-app", &original);

        // CONTROL: no pin recorded — the addon declaration reads.
        assert_eq!(
            read_installed_order_actions(data.path(), ADDON_APP_ID).len(),
            1,
            "an unpinned addon declaration reads"
        );

        let declaration_path = dir.join(PACKAGE_MANIFEST_FILENAME);
        let recorded = std::fs::read(&declaration_path).expect("read declaration");
        local_backend::record_folder_declaration_pin(
            data.path(),
            ADDON_APP_ID,
            &store::sha256_hex(&recorded),
        )
        .expect("record pin");

        // The UNCHANGED pinned declaration still reads.
        assert_eq!(
            read_installed_order_actions(data.path(), ADDON_APP_ID).len(),
            1,
            "the untouched declaration reads under its pin"
        );

        // One changed byte — still a valid declaration — under the pin is
        // `integrity_mismatch`: fail-closed to zero actions.
        let mutated = original.replace("notes.list", "notes.mutated");
        assert_ne!(mutated, original);
        std::fs::write(&declaration_path, &mutated).expect("write mutated declaration");
        assert!(
            read_installed_order_actions(data.path(), ADDON_APP_ID).is_empty(),
            "a pinned declaration that changed declares zero actions"
        );

        // CONTROL: dropping the pin (what a consent revoke does) reads the
        // changed bytes again.
        local_backend::drop_folder_declaration_pin(data.path(), ADDON_APP_ID).expect("drop pin");
        let actions = read_installed_order_actions(data.path(), ADDON_APP_ID);
        assert_eq!(
            actions.iter().map(|row| row.id.as_str()).collect::<Vec<_>>(),
            ["notes.mutated"],
            "without a recorded pin the changed declaration reads again"
        );
    }

    /// ST-4 (d) / F-4 edge — the addon read has NO cache: a declaration
    /// rewritten on disk with no pin is observed on the next call.
    #[test]
    fn the_addon_declaration_read_is_per_call() {
        let data = tempfile::tempdir().expect("tempdir");
        let dir = write_addon_order_app(
            data.path(),
            "orders-app",
            &orders_manifest(ADDON_APP_ID, json!([read_row("notes.list")])),
        );
        assert_eq!(
            read_installed_order_actions(data.path(), ADDON_APP_ID).len(),
            1,
            "one row is declared yet"
        );

        std::fs::write(
            dir.join(PACKAGE_MANIFEST_FILENAME),
            orders_manifest(
                ADDON_APP_ID,
                json!([read_row("notes.list"), read_row("notes.snapshot")]),
            ),
        )
        .expect("rewrite declaration");
        let actions = read_installed_order_actions(data.path(), ADDON_APP_ID);
        assert_eq!(
            actions.iter().map(|row| row.id.as_str()).collect::<Vec<_>>(),
            ["notes.list", "notes.snapshot"],
            "the NEW addon declaration is read on the next call — no cached set survives"
        );
    }

    /// ST-4 (e) — an absent or malformed addon declaration, or a malformed id,
    /// declares zero actions — never a partial or optimistic set.
    #[test]
    fn an_absent_or_malformed_addon_declaration_declares_nothing() {
        let data = tempfile::tempdir().expect("tempdir");

        // An EMPTY addon folder holds no app.
        let root = data.path().join("addon-apps");
        std::fs::create_dir_all(&root).expect("root");
        addon_folder::write_addon_folder(data.path(), Some(&root)).expect("set folder");
        assert!(read_installed_order_actions(data.path(), ADDON_APP_ID).is_empty());

        // A folder missing its `fredo-app.json` never resolves.
        let no_manifest = root.join("no-manifest");
        std::fs::create_dir_all(&no_manifest).expect("dir");
        std::fs::write(no_manifest.join("index.html"), b"<!doctype html>").expect("index");
        std::fs::write(no_manifest.join("main.js"), b"export function mount() {}").expect("main");
        assert!(
            read_installed_order_actions(data.path(), "qa3507-no-manifest").is_empty(),
            "a folder without a declaration declares nothing"
        );

        // A malformed declaration is refused by the shipped parser — zero actions.
        write_addon_order_app(data.path(), "broken", "{ not json");
        assert!(
            read_installed_order_actions(data.path(), ADDON_APP_ID).is_empty(),
            "a malformed addon declaration declares nothing"
        );

        // Malformed and reserved ids never reach either root.
        assert!(read_installed_order_actions(data.path(), "../../etc").is_empty());
        assert!(read_installed_order_actions(data.path(), "").is_empty());
        assert!(read_installed_order_actions(data.path(), "terminal").is_empty());
    }
}
