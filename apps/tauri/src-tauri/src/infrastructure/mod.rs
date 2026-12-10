pub mod app_lifecycle;
pub mod app_open;
pub mod app_window;
pub mod cli;
pub mod comm;
pub mod companion;
pub mod companion_overlay;
pub mod env;
pub mod application_data;
pub mod ipc;
pub mod launch;
pub mod opencode_service;
pub mod opencode_version;
pub mod otlp;
pub mod rtdb;
pub mod single_instance;
pub mod storage;
pub mod telemetry;
pub mod tray;
pub mod voice;

// Removed: k8s, llm, store — these have moved to their respective application modules.
