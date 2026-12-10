//! The companion's recorded target binding (Spec #3293 ST-2, AC-3).
//!
//! One authority (the host) records which application AND which window/instance a
//! companion turn is about; every webview mirrors it. Split in two:
//!
//!   * [`state`] — the wire models, the managed in-memory record, the pure
//!     label→application rule. No I/O, no Tauri calls.
//!   * [`commands`] — the three commands, the two broadcasts and the loss
//!     subscription (`CloseRequested`/`Destroyed` → `companion-binding:lost`).
//!
//! The binding is written by the SHIPPED `companion-teleport` path (Ctrl+right-click
//! in the destination window) and is NEVER persisted: a restart must not resurrect
//! a dead binding.

pub mod commands;
pub mod state;
