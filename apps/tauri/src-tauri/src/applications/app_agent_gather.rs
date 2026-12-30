//! Spec #3345 ST-5 — the host-mediated cross-webview agent gather.
//!
//! # Why the host mediates
//!
//! An application's agent snapshot is registered per BUNDLE (`readAppSnapshot`,
//! `apps/ui/src/shared/app-agent/index.ts`): the `main` webview and every
//! `app-<appId>` window each run Fredo's own entry and hold their OWN module-scoped
//! app map; the `installed-<id>` window loads Fredo's own bundle at the host
//! route and frames the third-party `fredoapp` document, which carries its own
//! third-party code and none of Fredo's bundle. The
//! companion therefore cannot read "the app wherever it renders" from any single
//! webview. Only the HOST sees every webview, so only the host can enumerate the
//! set of hostings an application is EXPECTED to be readable in — which is what
//! makes an ABSENT (or silent) webview read as not-obtained rather than silently
//! missing (AC6's reddening control, G-520).
//!
//! # The transport (no new command, no new capability)
//!
//! The frontend emits a request on the ALREADY-granted event channel
//! (`capabilities/default.json`: `core:event:allow-emit` / `allow-listen` for
//! `main`/`terminal`/`doom`/`app-*`). This listener:
//!
//! 1. enumerates the EXPECTED hosting set from the sampled application ids
//!    ([`expected_hostings`]) — a built-in app is expected in the `main` webview
//!    AND in its own window ([`app_window_label`]); an installed app is expected in
//!    its `installed-<id>` window;
//! 2. pulls every bundle webview with the pull event (broadcast; each bundle's
//!    responder names its OWN hosting) and collects the correlated
//!    [`ResponderReply`]s;
//! 3. reads each installed hosting through ST-4's beacon seam
//!    ([`request_agent_snapshot`]);
//! 4. merges into ONE [`GatherReply`] and emits it back to the frontend.
//!
//! Nothing under `capabilities/`, `permissions/` or `runtime/capability_guard.rs`
//! changes: the request/reply ride the event channel, and the installed leg rides
//! the existing beacon route (ST-4).

use std::collections::{HashMap, HashSet};
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Listener};

use crate::applications::installed_apps::beacon::request_agent_snapshot;
use crate::applications::installed_apps::manifest::is_reserved_app_id;
use crate::applications::installed_apps::window::installed_app_window_label;
use crate::infrastructure::app_window::app_window_label;

/// The frontend→host gather request event (mirrors
/// `hosting.ts::HOSTING_GATHER_REQUEST_EVENT`).
pub const GATHER_REQUEST_EVENT: &str = "fredo:app-agent:gather:request";

/// The host→frontend merged reply event (mirrors
/// `hosting.ts::HOSTING_GATHER_REPLY_EVENT`).
pub const GATHER_REPLY_EVENT: &str = "fredo:app-agent:gather:reply";

/// The host→bundle-window pull event (mirrors
/// `hostingResponder.ts::HOSTING_GATHER_PULL_EVENT`).
pub const GATHER_PULL_EVENT: &str = "fredo:app-agent:gather:pull";

/// The bundle-window→host response event (mirrors
/// `hostingResponder.ts::HOSTING_GATHER_RESPOND_EVENT`).
pub const GATHER_RESPOND_EVENT: &str = "fredo:app-agent:gather:respond";

/// The bounded wait for the bundle webviews' responses, in milliseconds. A hosting
/// that does not answer inside the window reads not-obtained (never a hang).
pub const GATHER_TIMEOUT_MS: u64 = 2_000;

/// The cap on buffered responder replies, so a reply that arrives after its gather
/// closed cannot grow the store without bound (oldest-first eviction).
pub const GATHER_REPLY_STORE_CAP: usize = 256;

/// The main webview's label — the hosting a built-in application is expected in
/// besides its own window.
const MAIN_HOSTING_LABEL: &str = "main";

/// Which transport a hosting uses (and therefore which leg reads it).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum HostingKind {
    /// A bundle webview (`main` / `app-<appId>` / `terminal` / `doom`) that runs
    /// Fredo's own entry — read over the event channel.
    Bundle,
    /// The `installed-<id>` hosting window's framed third-party `fredoapp`
    /// document (the window itself loads Fredo's own bundle; the framed document
    /// carries none) — read through ST-4's beacon seam via the #3564 host→frame
    /// relay.
    Installed,
}

/// One hosting webview the gather expects to render a sampled application.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ExpectedHosting {
    /// The hosting webview's identity (its Tauri window label, ST-6).
    pub hosting_id: String,
    /// The sampled application expected to render here.
    pub app_id: String,
    /// The transport this hosting is read through.
    pub kind: HostingKind,
}

/// Enumerate the EXPECTED hosting set for the sampled applications (pure).
///
/// A reserved (built-in) id is expected in the `main` webview AND in its own window
/// ([`app_window_label`], e.g. `app-wireframe`); a non-reserved (installed) id is
/// expected in its `installed-<id>` window ([`installed_app_window_label`]). The set
/// is derived from the APPLICATION IDS alone — never from which webview answers — so
/// a hosting that is absent or silent is still reported (and reads not-obtained).
/// Duplicates (a repeated sampled id, or `main` for a `main`-labelled app) collapse.
pub fn expected_hostings(app_ids: &[String]) -> Vec<ExpectedHosting> {
    let mut seen: HashSet<(String, String)> = HashSet::new();
    let mut out: Vec<ExpectedHosting> = Vec::new();
    let mut push = |hosting_id: String, app_id: &str, kind: HostingKind, out: &mut Vec<ExpectedHosting>| {
        if seen.insert((hosting_id.clone(), app_id.to_string())) {
            out.push(ExpectedHosting {
                hosting_id,
                app_id: app_id.to_string(),
                kind,
            });
        }
    };
    for app_id in app_ids {
        if is_reserved_app_id(app_id) {
            push(MAIN_HOSTING_LABEL.to_string(), app_id, HostingKind::Bundle, &mut out);
            push(app_window_label(app_id), app_id, HostingKind::Bundle, &mut out);
        } else {
            push(
                installed_app_window_label(app_id),
                app_id,
                HostingKind::Installed,
                &mut out,
            );
        }
    }
    out
}

/// The request payload the frontend emits.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GatherRequest {
    pub request_id: String,
    pub app_ids: Vec<String>,
}

/// One hosting's snapshot in the merged reply. `snapshot` is the `AppSnapshot`-shaped
/// JSON (`{ appId, components }`) or `null` (the typed gap: this hosting cannot read
/// the app).
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HostingSnapshotWire {
    pub hosting_id: String,
    pub app_id: String,
    pub snapshot: Option<serde_json::Value>,
}

/// The merged reply the host emits back to the frontend.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GatherReply {
    pub request_id: String,
    pub snapshots: Vec<HostingSnapshotWire>,
}

/// The pull payload the host broadcasts to every bundle webview.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct PullRequest<'a> {
    request_id: &'a str,
    app_ids: &'a [String],
}

/// One bundle window's response to a pull.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ResponderReply {
    pub request_id: String,
    pub hosting_id: String,
    #[serde(default)]
    pub snapshots: Vec<ResponderSnapshot>,
}

/// One application's reading from a bundle window.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ResponderSnapshot {
    pub app_id: String,
    #[serde(default)]
    pub snapshot: Option<serde_json::Value>,
}

/// Assemble the merged reply from the expected set and the resolved readings (pure).
///
/// ONE row per expected hosting, in the expected set's order. A hosting with no
/// resolved reading reads `snapshot: null` — so an absent/silent hosting is reported
/// as not-obtained, never dropped.
pub fn assemble_reply(
    request_id: &str,
    expected: &[ExpectedHosting],
    resolved: &HashMap<(String, String), Option<serde_json::Value>>,
) -> GatherReply {
    let snapshots = expected
        .iter()
        .map(|hosting| HostingSnapshotWire {
            hosting_id: hosting.hosting_id.clone(),
            app_id: hosting.app_id.clone(),
            snapshot: resolved
                .get(&(hosting.hosting_id.clone(), hosting.app_id.clone()))
                .cloned()
                .flatten(),
        })
        .collect();
    GatherReply {
        request_id: request_id.to_string(),
        snapshots,
    }
}

// ---------------------------------------------------------------------------
// The responder-reply buffer (bounded; a late reply cannot grow it unbounded)
// ---------------------------------------------------------------------------

fn pending() -> &'static Mutex<Vec<(String, ResponderReply)>> {
    static STORE: OnceLock<Mutex<Vec<(String, ResponderReply)>>> = OnceLock::new();
    STORE.get_or_init(|| Mutex::new(Vec::new()))
}

/// Buffer one bundle reply (called by the responder listener).
fn push_responder_reply(reply: ResponderReply) {
    let key = reply.request_id.clone();
    let mut guard = pending().lock().expect("the gather reply store is never poisoned");
    while guard.len() >= GATHER_REPLY_STORE_CAP {
        guard.remove(0);
    }
    guard.push((key, reply));
}

/// Drain every buffered reply for `request_id`, leaving other gathers' replies.
fn drain_responder_replies(request_id: &str) -> Vec<ResponderReply> {
    let mut guard = pending().lock().expect("the gather reply store is never poisoned");
    let mut collected = Vec::new();
    let mut kept = Vec::with_capacity(guard.len());
    for (key, reply) in guard.drain(..) {
        if key == request_id {
            collected.push(reply);
        } else {
            kept.push((key, reply));
        }
    }
    *guard = kept;
    collected
}

// ---------------------------------------------------------------------------
// The gather (host side)
// ---------------------------------------------------------------------------

/// Run one gather: enumerate, pull the bundle webviews, read the installed
/// webviews, merge.
fn gather(app: &AppHandle, request: &GatherRequest) -> GatherReply {
    let expected = expected_hostings(&request.app_ids);
    let bundle_hostings: Vec<&ExpectedHosting> = expected
        .iter()
        .filter(|hosting| hosting.kind == HostingKind::Bundle)
        .collect();

    // Pull every bundle webview at once; each responder names its own hosting.
    let _ = app.emit(
        GATHER_PULL_EVENT,
        PullRequest {
            request_id: &request.request_id,
            app_ids: &request.app_ids,
        },
    );

    let mut resolved: HashMap<(String, String), Option<serde_json::Value>> = HashMap::new();
    let mut answered: HashSet<String> = HashSet::new();
    let deadline = Instant::now() + Duration::from_millis(GATHER_TIMEOUT_MS);
    loop {
        for reply in drain_responder_replies(&request.request_id) {
            for snapshot in reply.snapshots {
                resolved.insert((reply.hosting_id.clone(), snapshot.app_id), snapshot.snapshot);
            }
            answered.insert(reply.hosting_id);
        }
        let all_answered = bundle_hostings
            .iter()
            .all(|hosting| answered.contains(&hosting.hosting_id));
        if all_answered || Instant::now() >= deadline {
            break;
        }
        std::thread::sleep(Duration::from_millis(10));
    }

    // Installed legs: ST-4's beacon seam, one read per installed hosting.
    for hosting in &expected {
        if hosting.kind == HostingKind::Installed {
            let snapshot = request_agent_snapshot(
                app,
                &hosting.app_id,
                Duration::from_millis(GATHER_TIMEOUT_MS),
            )
            .ok();
            resolved.insert((hosting.hosting_id.clone(), hosting.app_id.clone()), snapshot);
        }
    }

    assemble_reply(&request.request_id, &expected, &resolved)
}

/// Register the gather listeners: the responder-reply buffer listener first, then
/// the request listener (so no pull is emitted before the replies can be collected).
///
/// Registering a listener performs no installed-app work: no window is built and no
/// install directory is read. The gather itself only runs when the frontend asks.
pub fn install_gather_listener(app: &AppHandle) {
    install_responder_listener(app);

    let handle = app.clone();
    app.listen(GATHER_REQUEST_EVENT, move |event| {
        let Ok(request) = serde_json::from_str::<GatherRequest>(event.payload()) else {
            return;
        };
        let handle = handle.clone();
        tauri::async_runtime::spawn_blocking(move || {
            let reply = gather(&handle, &request);
            let _ = handle.emit(GATHER_REPLY_EVENT, reply);
        });
    });
}

/// The bundle-window reply listener (buffers into the bounded store).
fn install_responder_listener(app: &AppHandle) {
    app.listen(GATHER_RESPOND_EVENT, move |event| {
        let Ok(reply) = serde_json::from_str::<ResponderReply>(event.payload()) else {
            return;
        };
        push_responder_reply(reply);
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ids(values: &[&str]) -> Vec<String> {
        values.iter().map(|value| value.to_string()).collect()
    }

    fn resolved(pairs: &[(&str, &str, Option<serde_json::Value>)]) -> HashMap<(String, String), Option<serde_json::Value>> {
        pairs
            .iter()
            .map(|(hosting, app, snapshot)| {
                ((hosting.to_string(), app.to_string()), snapshot.clone())
            })
            .collect()
    }

    fn app_snapshot_json(app_id: &str, components: usize) -> serde_json::Value {
        let components: Vec<serde_json::Value> = (0..components)
            .map(|index| {
                serde_json::json!({
                    "ref": format!("component-{index}"),
                    "component": "button",
                    "label": format!("component {index}"),
                    "value": "",
                    "actions": []
                })
            })
            .collect();
        serde_json::json!({ "appId": app_id, "components": components })
    }

    // ── 1. The expected hosting set (derived from the app ids) ───────────────

    #[test]
    fn a_built_in_is_expected_in_main_and_its_own_window() {
        let expected = expected_hostings(&ids(&["wireframe"]));
        assert_eq!(
            expected,
            vec![
                ExpectedHosting {
                    hosting_id: "main".to_string(),
                    app_id: "wireframe".to_string(),
                    kind: HostingKind::Bundle,
                },
                ExpectedHosting {
                    hosting_id: "app-wireframe".to_string(),
                    app_id: "wireframe".to_string(),
                    kind: HostingKind::Bundle,
                },
            ]
        );
        // The app-window hosting is DISTINCT from main (addressability, ST-6).
        assert_ne!(expected[0].hosting_id, expected[1].hosting_id);
    }

    #[test]
    fn an_installed_id_is_expected_only_in_its_installed_window() {
        let expected = expected_hostings(&ids(&["qa3244-untaught"]));
        assert_eq!(
            expected,
            vec![ExpectedHosting {
                hosting_id: "installed-qa3244-untaught".to_string(),
                app_id: "qa3244-untaught".to_string(),
                kind: HostingKind::Installed,
            }]
        );
    }

    #[test]
    fn the_expected_set_collapses_duplicate_ids() {
        let expected = expected_hostings(&ids(&["wireframe", "wireframe"]));
        assert_eq!(expected.len(), 2, "a repeated sampled id must not duplicate rows");
    }

    #[test]
    fn the_expected_set_covers_every_sampled_application() {
        let expected = expected_hostings(&ids(&["wireframe", "qa3244-untaught"]));
        let wireframe: Vec<&ExpectedHosting> =
            expected.iter().filter(|row| row.app_id == "wireframe").collect();
        let installed: Vec<&ExpectedHosting> = expected
            .iter()
            .filter(|row| row.app_id == "qa3244-untaught")
            .collect();
        assert_eq!(wireframe.len(), 2);
        assert_eq!(installed.len(), 1);
        assert_eq!(installed[0].kind, HostingKind::Installed);
    }

    // ── 2. Assemble: an absent/silent hosting reads not-obtained, not dropped ─

    #[test]
    fn an_unanswered_hosting_reads_a_null_snapshot_never_absent() {
        let expected = expected_hostings(&ids(&["wireframe"]));
        // Only `main` answered; `app-wireframe` is silent.
        let merged = assemble_reply(
            "req-1",
            &expected,
            &resolved(&[("main", "wireframe", Some(app_snapshot_json("wireframe", 2)))]),
        );
        assert_eq!(merged.snapshots.len(), 2, "every expected hosting gets a row");
        let app_window = merged
            .snapshots
            .iter()
            .find(|row| row.hosting_id == "app-wireframe")
            .expect("the silent app-window hosting is still reported");
        assert_eq!(app_window.snapshot, None, "a silent hosting reads not-obtained");
        let main = merged
            .snapshots
            .iter()
            .find(|row| row.hosting_id == "main")
            .expect("the answered hosting");
        assert!(main.snapshot.is_some());
    }

    #[test]
    fn a_fully_answered_gather_reports_every_reading() {
        let expected = expected_hostings(&ids(&["wireframe", "qa3244-untaught"]));
        let merged = assemble_reply(
            "req-2",
            &expected,
            &resolved(&[
                ("main", "wireframe", Some(app_snapshot_json("wireframe", 1))),
                (
                    "app-wireframe",
                    "wireframe",
                    Some(app_snapshot_json("wireframe", 1)),
                ),
                (
                    "installed-qa3244-untaught",
                    "qa3244-untaught",
                    Some(app_snapshot_json("qa3244-untaught", 3)),
                ),
            ]),
        );
        assert_eq!(merged.request_id, "req-2");
        assert_eq!(merged.snapshots.len(), 3);
        assert!(merged.snapshots.iter().all(|row| row.snapshot.is_some()));
    }

    // ── 3. The reply wire shape (camelCase) ──────────────────────────────────

    #[test]
    fn the_reply_serializes_camel_case_with_an_explicit_null_snapshot() {
        let expected = expected_hostings(&ids(&["qa3244-untaught"]));
        let merged = assemble_reply("req-3", &expected, &resolved(&[]));
        let json = serde_json::to_string(&merged).expect("serialize");
        assert!(json.contains("\"requestId\":\"req-3\""));
        assert!(json.contains("\"hostingId\":\"installed-qa3244-untaught\""));
        assert!(json.contains("\"appId\":\"qa3244-untaught\""));
        // The typed gap is an EXPLICIT null, never an absent key (the frontend reads it).
        assert!(json.contains("\"snapshot\":null"));
    }

    #[test]
    fn the_request_decodes_the_frontend_shape() {
        let request: GatherRequest =
            serde_json::from_str(r#"{"requestId":"r","appIds":["wireframe"]}"#).expect("decode");
        assert_eq!(request.request_id, "r");
        assert_eq!(request.app_ids, ids(&["wireframe"]));
    }

    // ── 4. The responder-reply buffer (bounded, keyed by request) ────────────

    #[test]
    fn the_reply_buffer_is_keyed_by_request_and_drained_once() {
        // Clear any residue from sibling tests in this process.
        pending().lock().expect("not poisoned").clear();

        let reply = ResponderReply {
            request_id: "req-A".to_string(),
            hosting_id: "main".to_string(),
            snapshots: vec![],
        };
        push_responder_reply(reply.clone());
        // A second, different gather's reply must not be drained by req-A.
        push_responder_reply(ResponderReply {
            request_id: "req-B".to_string(),
            hosting_id: "terminal".to_string(),
            snapshots: vec![],
        });

        let drained = drain_responder_replies("req-A");
        assert_eq!(drained.len(), 1);
        assert_eq!(drained[0].hosting_id, "main");
        // Single-use: a second drain of req-A is empty.
        assert!(drain_responder_replies("req-A").is_empty());
        // req-B is untouched.
        assert_eq!(drain_responder_replies("req-B").len(), 1);
    }

    #[test]
    fn the_reply_buffer_stays_bounded() {
        pending().lock().expect("not poisoned").clear();
        for index in 0..(GATHER_REPLY_STORE_CAP + 5) {
            push_responder_reply(ResponderReply {
                request_id: format!("req-{index}"),
                hosting_id: "main".to_string(),
                snapshots: vec![],
            });
        }
        assert_eq!(
            pending().lock().expect("not poisoned").len(),
            GATHER_REPLY_STORE_CAP
        );
        pending().lock().expect("not poisoned").clear();
    }
}
