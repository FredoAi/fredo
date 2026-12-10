pub mod db_client;
pub mod doom;
// Spec #3345 ST-5 — the host-mediated cross-webview agent gather (the reach half
// of the #3289 contract, across every webview an app renders in).
pub mod app_agent_gather;
// Spec #3293 ST-2 — the companion's recorded target binding: the ONE host-owned
// in-memory record (app + window/instance) a successful teleport writes and the
// next turn grounds in. Never persisted.
pub mod companion_binding;
// Spec #3147 ST-2 — the installed-application package trust boundary: zip
// ingest, manifest validation, hash pinning and the on-disk store. ST-3/ST-4/ST-5
// append to this module (scheme handler, window lifecycle, theme push).
pub mod installed_apps;
pub mod llm_server;
pub mod pg_supervisor;
pub mod screenshot;
pub mod settings;
pub mod setup;
pub mod telemetry;
pub mod terminal;
pub mod wireframe;
