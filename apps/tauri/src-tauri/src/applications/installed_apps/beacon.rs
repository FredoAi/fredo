//! Spec #3244 ST-7 — the installed-webview snapshot uplink ("beacon").
//!
//! # The problem this module solves
//!
//! An installed application renders as the **framed third-party `fredoapp`
//! document** inside the `installed-<id>` window (a Fredo-bundle host route
//! framing that document at its `fredoapp` URL), which the main webview cannot
//! read. The companion still needs that app's component snapshot on every turn,
//! and the ONE host→frame script channel is `Webview::eval` (fire-and-forget —
//! `theme_push.rs`), landed in the host-bundle document, which has **no return
//! path**. A host-owned reply *command* is not added to the ordered eight-entry
//! named companion-host permission set the window holds
//! (`capabilities/installed-app-commands.json`, which the framed document
//! shares; everything outside that named set stays ACL-refused —
//! `runtime/capability_guard.rs`). Since Spec #3564 the eval lands in the host
//! bundle document and relays to the frame (`window.__FREDO_HOST_RELAY__`).
//!
//! The missing **child→host result channel is not a command** — it is the host's
//! **own `fredoapp` scheme handler**. The host `eval`s a reporter statement (built
//! exactly like [`super::theme_push::apply_theme_statement`]: data serialized
//! into a JS string position, never concatenated into source) into the target
//! `installed-<id>` window. Since Spec #3564 the statement calls the host relay
//! (`window.__FREDO_HOST_RELAY__`, owned by the host-bundle document), which
//! posts the envelope to the framed `fredoapp` document where the frame-side
//! listener (`relay.js`) dispatches it to the injected reporter
//! ([`AGENT_SEAM_SOURCE`]). The reporter projects the live DOM with the shared
//! projector and loads a **same-origin sub-resource**,
//! `new Image().src = "/__fredo/beacon?nonce=<n>&d=<base64(json)>"`; the handler
//! ([`super::scheme`], `Route::Beacon`) observes that request and decodes it.
//!
//! This mechanism was **approved by the human (Option A, 2026-11-26)** after a
//! four-option review — `"human selected Option A on 2026-11-26 after reviewing
//! the four-option table."` There is **no new command and no new capability**;
//! nothing under `capabilities/`, `permissions/`, or `runtime/capability_guard.rs`
//! changes.
//!
//! # The ingress is UNTRUSTED input (the human's second condition)
//!
//! A sandboxed document can push bytes at the host, so the ingress is defensive
//! at every step and **fails typed and loud**, never silently:
//!
//! | Bound | Constant | Behaviour on breach |
//! |---|---|---|
//! | Payload size | [`BEACON_MAX_BYTES`] | refused (`oversize`) — never buffered unbounded |
//! | Nonce gate | [`open_nonce_with_ttl`] / [`open_nonce_at`] / single-use | a missing/unknown/replayed nonce is dropped (`missing-nonce` / `unknown-nonce`) |
//! | Nonce TTL | [`BEACON_NONCE_TTL_MS`] / per-correlation | a stale nonce is dropped (`expired`) — each nonce's TTL is the window of the correlation that minted it |
//! | Correlation timeout (read leg) | [`BEACON_TIMEOUT_MS`] | [`request_agent_snapshot`] abandons the wait (`timeout`) and frees the buffer |
//! | Correlation timeout (act leg) | [`BEACON_RUN_TIMEOUT_MS`] | [`run_installed_order_steps`] abandons the wait (`timeout`) and frees the buffer — stays below the frontend's 8 s run backstop |
//! | Outstanding set | [`BEACON_NONCE_STORE_CAP`] | oldest-first eviction, so the store is bounded |
//!
//! Every attempt — accepted OR rejected — emits ONE [`BEACON_INGRESS_SPAN_NAME`]
//! span into `telemetry_spans` (the QA's ING-1 receipt; a `telemetry_logs` line
//! is NOT an accepted live receipt — M9).
//!
//! # Chunking seam (the human's first condition — the live gate)
//!
//! The two load-bearing platform assumptions (a same-origin sub-resource load is
//! delivered to the handler WITH the query intact; a ~11 KB URL is accepted) are
//! discharged **live** by the tester. If the platform needs chunking,
//! [`BEACON_CHUNK_MAX_BYTES`] is the declared per-load bound and
//! [`BeaconOutcome::ChunkIncomplete`] is the typed "a chunked beacon never
//! completed" outcome — so a length failure is a small change, not a redesign.
//!
//! # ONE payload kind: the agent snapshot (Spec #3345 ST-4; #3350 ST-6)
//!
//! The uplink carries exactly ONE body: the framed third-party `fredoapp`
//! document's **agent snapshot** (`{ appId, components: [{ref, component,
//! label, value, actions}] }`), the reach half of the #3289 contract for the
//! framed document, which is third-party code and carries none of Fredo's
//! bundle — the `installed-<id>` window that frames it loads Fredo's own bundle
//! at the host route.
//!
//! * [`ingest`] classifies a decoded body as an agent snapshot — the ONLY kind.
//!   Any other shape (including the retired `{ nodes, truncated }` outline body)
//!   is `malformed`.
//! * [`BeaconIngressSpan`] carries the `kind` discriminator (`"agent-snapshot"`)
//!   on an accepted read, so a receipt names the body it accepted.
//! * [`report_agent_statement`] / [`request_agent_snapshot`] are the reporter
//!   statement and the correlation seam; since Spec #3564 the statement calls the
//!   host relay (`window.__FREDO_HOST_RELAY__.reportAgent`), which posts the
//!   report envelope to the framed document where the frame-side listener
//!   (`relay.js`) dispatches it to [`REPORT_AGENT_FUNCTION`]. The injected
//!   reporter is [`AGENT_SEAM_SOURCE`] and it REUSES the shared projector
//!   ([`OUTLINE_PROJECTOR_SOURCE`]); both ship in the composed
//!   `__fredo/bootstrap.js` response (`scheme.rs`), not in the statement.
//!
//! **Spec #3350 ST-6 RETIRED the parallel outline read** — its frontend
//! request/reply event pair, its `{ nodes, truncated }` ingress body and its
//! outline payload kind are gone: two read transports for one question is the
//! accumulation the programme exists to remove. The shared DOM projector, its
//! caps and the lockstep pin are **RETAINED** (the agent seam consumes
//! [`PROJECTOR_GLOBAL`]), so the uplink's bounds, nonce store and route are
//! byte-identical to their pre-retirement shape.
//!
//! No new command and no new capability: the transport is still the host's own
//! `fredoapp` scheme handler, entered through the same `/__fredo/beacon` path.
//!
//! # The act carrier: one run, the SAME body kind, one added key (Spec #3433 ST-5)
//!
//! The read leg asks an installed document for its snapshot. The ACT leg asks it to
//! carry out an ordered list of steps, and needs the per-step OUTCOMES back — over
//! the one child→host channel a `default-src 'none'` document has. So the run rides
//! the SAME carrier, not a second one:
//!
//! * [`run_order_statement`] makes ONE guarded call to the host relay
//!   (`window.__FREDO_HOST_RELAY__.runOrder`), carrying the nonce and the
//!   **serialized step instructions**; the relay posts the run envelope to the
//!   framed document where the frame-side listener (`relay.js`) dispatches it to
//!   [`RUN_ORDER_FUNCTION`] (defined by [`AGENT_SEAM_SOURCE`], shipped in the
//!   composed `__fredo/bootstrap.js` response). Both values are placed at a JS
//!   **string position** through [`js_string_literal`] (the read leg's own rule),
//!   so a step label carrying a quote, a backslash, a newline or `</script>`
//!   round-trips byte-exactly and can never land in SOURCE.
//! * The seam hands each instruction to the application's OWN code on ONE bubbling
//!   [`ORDER_STEP_EVENT`] `CustomEvent` (`mode: "invoke"` → the app relays the
//!   declared host action; `mode: "local"` → the app applies it), then reports the
//!   outcomes through the SAME reporter with its `outcomes` argument.
//! * The report is therefore the ACCEPTED payload with the ONE added key
//!   [`BEACON_OUTCOMES_KEY`]. [`classify_payload`] is **unchanged** — `appId` +
//!   `components` are still required, so a body carrying `outcomes` but no
//!   `components` is still `malformed`, and there is no second payload kind.
//! * The route, the nonce store, [`BEACON_MAX_BYTES`] and
//!   [`BEACON_NONCE_STORE_CAP`] are reused verbatim; the nonce TTL follows the
//!   correlation that minted it (the act leg's window is [`BEACON_RUN_TIMEOUT_MS`],
//!   the read leg's [`BEACON_TIMEOUT_MS`]); the READ leg's reply is
//!   byte-identical (the run's two reply keys are absent on a read).
//! * The report projects at most [`RUN_REPORT_MAX_NODES`] components and the reply
//!   states that bound (`snapshotBound`), so a bounded observation is readable
//!   instead of claimed. Outcomes are NEVER truncated.
//! * An over-cap report is the TYPED [`BeaconFailure::Oversize`], not a silent drop:
//!   the ingress refusal is recorded against the live correlation so the waiting
//!   caller fails fast and typed instead of decaying into an indistinguishable
//!   `timeout`.
//! * The host resolves every step's `hostAction` / `mode` from the DECLARATION
//!   ([`read_installed_order_actions`], read per call), never from the payload.
//!
//! # The additive app-mode key (Spec #3572 ST-1)
//!
//! The SAME carrier carries an installed application's app-mode declaration — no
//! new command, capability, CSP directive, event pair or transport:
//!
//! * The reporter reads the app-exposed global `window.__FREDO_APP_MODE__` FRESH on
//!   every report (never cached), filters `hidden === true || secret === true`
//!   entries, caps the prompt at [`AGENT_APP_MODE_PROMPT_MAX_BYTES`] and the
//!   serialized context at [`AGENT_APP_MODE_CONTEXT_MAX_BYTES`] UTF-8 bytes, and
//!   adds the ONE key [`AGENT_MODE_KEY`] to the accepted payload. The reporter's
//!   literals are pinned in lockstep with these constants.
//! * The reporter's 16384-byte ingress guard ([`BEACON_MAX_BYTES`]) drops the
//!   `context` first and re-measures, then drops the whole `appMode` key, so the
//!   snapshot leg still lands within the cap.
//! * The host RE-VALIDATES the untrusted app value
//!   ([`read_installed_app_mode`]) and carries it on the reply's additive
//!   `appMode` key — the READ leg only; absent on a failed leg and on a run reply,
//!   and never `null` (G-413).
//! * [`agent_snapshot_value`] strips `appMode` (with `outcomes`) from the accepted
//!   payload so the reply's `snapshot` stays exactly `{ appId, components }` on
//!   BOTH legs. [`classify_payload`] is unchanged — `appId` + `components` are
//!   still required, and there is no second payload kind.

use std::collections::{BTreeMap, VecDeque};
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Listener, Manager};

use crate::infrastructure::storage::span_store::SpanStore;
use crate::infrastructure::telemetry::TelemetrySpan;

use super::manifest::order_actions::{read_installed_order_actions, InstalledOrderAction};
use super::scheme::{self, ServedResponse};
use super::theme_push::HOST_RELAY_GLOBAL;
use super::window;
use super::InstalledAppError;

/// The reserved host path the beacon is delivered to (a same-origin sub-resource
/// load; never an app file — `__fredo/` is host-owned).
pub const BEACON_PATH: &str = "/__fredo/beacon";

/// The reserved path SEGMENT the beacon lives under (mirrors
/// [`super::RESERVED_PATH_SEGMENT`]).
pub const BEACON_SEGMENT: &str = "__fredo";

/// The final path segment of the beacon route (`beacon`, as `bootstrap.js` is
/// `bootstrap.js`).
pub const BEACON_RELATIVE: &str = "beacon";

/// The decoded-payload size bound, in bytes. A payload over the bound is refused
/// (`oversize`) — the host never buffers an unbounded body (human condition 2).
pub const BEACON_MAX_BYTES: usize = 16 * 1024;

/// The READ leg's per-turn correlation timeout (eval → beacon), in milliseconds.
/// Also the DEFAULT nonce time-to-live: a nonce is valid ONLY inside the
/// correlation window that minted it.
pub const BEACON_TIMEOUT_MS: u64 = 2_000;

/// The ACT leg's per-correlation timeout (eval → run-report beacon), in
/// milliseconds. A cold editor preview rebuild legitimately outlasts the read
/// leg's 2 000 ms, so the run leg gets its OWN window — still BELOW the
/// frontend's `INSTALLED_ORDER_RUN_TIMEOUT_MS = 8000`
/// (`apps/ui/src/shared/app-agent/index.ts`), so the host always settles first
/// with a typed reason (`timeout` / `oversize`).
pub const BEACON_RUN_TIMEOUT_MS: u64 = 6_000;

/// The nonce's DEFAULT time-to-live — the read leg's window. A correlation minted
/// for a longer leg carries its own TTL ([`open_nonce_with_ttl`]), so a nonce that
/// arrives after its correlation abandoned the wait is `expired`, not silently
/// accepted.
pub const BEACON_NONCE_TTL_MS: u64 = BEACON_TIMEOUT_MS;

/// The cap on outstanding (issued, unconsumed) nonces. Oldest-first eviction keeps
/// the store bounded.
pub const BEACON_NONCE_STORE_CAP: usize = 64;

/// The per-load bound a CHUNKED beacon would use (the chunking seam — declared so
/// a live length failure is a small change, not a redesign).
pub const BEACON_CHUNK_MAX_BYTES: usize = 4 * 1024;

/// The node cap the reporter is told to enforce — the installed-tier mirror of
/// ST-4's `SCREEN_OUTLINE_MAX_NODES` (`screenOutline.ts`). Bound by the carrier
/// contract pin so the two projectors cannot drift.
pub const BEACON_MAX_NODES: usize = 120;

/// The `telemetry_spans` name the QA reads the ingress receipt back by (ING-1).
pub const BEACON_INGRESS_SPAN_NAME: &str = "installed.beacon.ingress";

/// The provider/transport labels on the ingress span (host-local, in-process).
const BEACON_PROVIDER: &str = "fredo";
const BEACON_TRANSPORT: &str = "in_process";

/// The frontend→host request event for an installed app's AGENT SNAPSHOT
/// (Spec #3345 ST-4). The ONLY installed-tier read channel: Spec #3350 ST-6
/// retired the parallel outline event pair, so this event carries the whole
/// installed read. It rides the already-granted event channel, so it adds no
/// command and no capability.
pub const AGENT_REQUEST_EVENT: &str = "fredo:installed-agent:request";
/// The host→frontend correlated reply event for an agent-snapshot request.
pub const AGENT_REPLY_EVENT: &str = "fredo:installed-agent:reply";

/// The agent-snapshot reporter function the frame-side relay dispatches to
/// (defined in [`AGENT_SEAM_SOURCE`], Spec #3345 ST-4; reached through the host
/// relay's `reportAgent` since Spec #3564 — the statement calls the relay, never
/// this global directly).
pub const REPORT_AGENT_FUNCTION: &str = "__FREDO_REPORT_AGENT__";

/// The RUN entry point the frame-side relay dispatches to (defined in
/// [`AGENT_SEAM_SOURCE`], Spec #3433 ST-5; reached through the host relay's
/// `runOrder` since Spec #3564). One host-authored function per leg, both shipped
/// from the ONE seam source.
pub const RUN_ORDER_FUNCTION: &str = "__FREDO_RUN_ORDER__";

/// The host relay's agent-snapshot method (Spec #3564) — `installedAppRelay.ts`'s
/// `HOST_RELAY_REPORT_AGENT` (the Binding Names Block value). The report statement
/// calls it exactly once, guarded by [`HOST_RELAY_GLOBAL`].
pub const HOST_RELAY_REPORT_AGENT: &str = "reportAgent";

/// The host relay's order-run method (Spec #3564) — `installedAppRelay.ts`'s
/// `HOST_RELAY_RUN_ORDER` (the Binding Names Block value). The run statement calls
/// it exactly once, guarded by [`HOST_RELAY_GLOBAL`].
pub const HOST_RELAY_RUN_ORDER: &str = "runOrder";

/// The ONE added key on the accepted beacon body: the per-step outcomes a RUN
/// report carries back (Spec #3433 ST-5). The body KIND is unchanged — `appId` +
/// `components` are still required by [`classify_payload`] — so this is a key on
/// the accepted payload, never a second payload kind.
pub const BEACON_OUTCOMES_KEY: &str = "outcomes";

/// The ONE additive key an app-mode declaration crosses on (Spec #3572 ST-1):
/// the beacon payload, the reply and the reporter (`AGENT_SEAM_SOURCE`) all name
/// it `appMode`. ABSENT when the app declares none — never `null` (G-413).
pub const AGENT_MODE_KEY: &str = "appMode";

/// The app-mode prompt cap, in UTF-8 bytes — the host-side mirror of
/// `APP_MODE_PROMPT_MAX_BYTES` in `AGENT_SEAM_SOURCE` and `appMode.ts` (4096).
/// A blank or over-cap prompt drops the whole `appMode` key.
pub const AGENT_APP_MODE_PROMPT_MAX_BYTES: usize = 4096;

/// The serialized app-mode context cap, in UTF-8 bytes — the host-side mirror
/// of `APP_MODE_CONTEXT_MAX_BYTES` in `AGENT_SEAM_SOURCE` and `appMode.ts`
/// (8192). An over-cap context is omitted (prompt-only), never truncated.
pub const AGENT_APP_MODE_CONTEXT_MAX_BYTES: usize = 8192;

/// The DOM event the run statement dispatches ONE of, per step, into the installed
/// document (Spec #3433 ST-5). The application's own code answers on it; the seam
/// hardcodes the same literal and a pin keeps the two in lockstep.
pub const ORDER_STEP_EVENT: &str = "fredo-order-step";

/// The component bound a RUN report projects to (Spec #3433 ST-5).
///
/// Derived, not guessed: the ingress cap is [`BEACON_MAX_BYTES`] (16 KiB) and a
/// projected component row is ~120–180 B, so 24 rows ≈ 4 KiB — leaving headroom for
/// the outcomes (≤ one per dispatched step, ~160 B each) and for long labels. The
/// projection is bounded HERE and the reply states the bound (`snapshotBound`), so
/// a bounded reading is legible; the outcomes are never truncated to it.
pub const RUN_REPORT_MAX_NODES: usize = 24;

/// The `mode` a step carries when the declaration names a routing target: the
/// application relays it through its own capability-scoped call route.
pub const STEP_MODE_INVOKE: &str = "invoke";

/// The `mode` a step carries when the declaration names NO routing target: the
/// application's own code applies it.
pub const STEP_MODE_LOCAL: &str = "local";

/// The attribution EVERY delivered step carries (`source: "agent"`, R-3a) — the app
/// can always tell a run's instruction from its own user interaction.
pub const STEP_SOURCE: &str = "agent";

/// The outcome statuses a run report may carry (Spec #3433 ST-5 / ST-2's record
/// vocabulary). A status outside this set is a typed failure naming the offender,
/// never a silently-admitted value.
pub const ORDER_STEP_OUTCOMES: [&str; 4] = ["performed", "unchanged", "failed", "refused"];

/// The projector global the composed `__fredo/bootstrap.js` response defines (the
/// installed-tier carrier; `outline_projector.js` — Spec #3564 moved it out of the
/// eval statement).
pub const PROJECTOR_GLOBAL: &str = "__FREDO_SIMPLIFY_DOM__";

/// The installed-tier projector source, embedded at compile time and shipped
/// inside the composed `__fredo/bootstrap.js` response
/// ([`super::scheme::served_bootstrap_script`]; Spec #3564 moved it out of the
/// eval statement). Host-authored, so its bytes are trusted by construction (like
/// [`super::scheme::BOOTSTRAP_SCRIPT`]).
pub const OUTLINE_PROJECTOR_SOURCE: &str = include_str!("outline_projector.js");

/// The installed-tier AGENT-SNAPSHOT reporter source (Spec #3345 ST-4),
/// embedded at compile time and shipped inside the composed
/// `__fredo/bootstrap.js` response beside the shared projector — exactly like
/// [`OUTLINE_PROJECTOR_SOURCE`] (Spec #3564). Host-authored, so its bytes are
/// trusted by construction.
pub const AGENT_SEAM_SOURCE: &str = include_str!("agent_seam.js");

/// A 1×1 transparent GIF — the tiny image the ingress answers a beacon with, so
/// the child's `new Image()` load completes instead of erroring.
const BEACON_GIF: &[u8] = &[
    0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x01, 0x00, 0x01, 0x00, 0x80, 0x00, 0x00, 0x00, 0x00, 0x00,
    0xFF, 0xFF, 0xFF, 0x21, 0xF9, 0x04, 0x01, 0x00, 0x00, 0x00, 0x00, 0x2C, 0x00, 0x00, 0x00, 0x00,
    0x01, 0x00, 0x01, 0x00, 0x00, 0x02, 0x02, 0x44, 0x01, 0x00, 0x3B,
];

/// The kind of body a beacon carried (Spec #3345 ST-4). There is exactly ONE
/// kind since Spec #3350 ST-6 retired the parallel outline read; the enum is
/// retained so the wire string and the ingress span's `kind` discriminator stay a
/// named, typed value rather than a bare literal.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum BeaconPayloadKind {
    /// `{ appId, components }` — the agent snapshot (Spec #3345 ST-4).
    AgentSnapshot,
}

impl BeaconPayloadKind {
    /// The wire string this kind is named by.
    pub fn as_str(self) -> &'static str {
        match self {
            BeaconPayloadKind::AgentSnapshot => "agent-snapshot",
        }
    }

    /// The `kind` discriminator the ingress span carries. An accepted read names
    /// its body, so a receipt is attributable without reading the payload.
    fn span_kind(self) -> Option<&'static str> {
        match self {
            BeaconPayloadKind::AgentSnapshot => Some(self.as_str()),
        }
    }
}

/// The ingestion outcome of one beacon request — the typed, non-silent result the
/// ingress span carries. `reason()` is the exact string the QA reads.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum BeaconOutcome {
    /// A valid, unexpired, single-use nonce carried a bounded, well-formed body.
    /// `nodes` is the agent snapshot's component count.
    Accepted {
        bytes: usize,
        nodes: usize,
        kind: BeaconPayloadKind,
    },
    /// The payload exceeded [`BEACON_MAX_BYTES`].
    Oversize { bytes: usize },
    /// No `nonce` query parameter was present.
    MissingNonce,
    /// The nonce was never issued, or has already been consumed (single-use).
    UnknownNonce,
    /// The nonce was past its TTL — the window of the correlation that minted it
    /// (default [`BEACON_NONCE_TTL_MS`]).
    Expired,
    /// The payload was absent, undecodable, or not a recognised shape.
    Malformed,
    /// A chunked beacon was seen but never completed (the chunking seam).
    ChunkIncomplete,
}

impl BeaconOutcome {
    /// The named reason the QA reads off the ingress span. `"accepted"` on success.
    pub fn reason(&self) -> &'static str {
        match self {
            BeaconOutcome::Accepted { .. } => "accepted",
            BeaconOutcome::Oversize { .. } => "oversize",
            BeaconOutcome::MissingNonce => "missing-nonce",
            BeaconOutcome::UnknownNonce => "unknown-nonce",
            BeaconOutcome::Expired => "expired",
            BeaconOutcome::Malformed => "malformed",
            BeaconOutcome::ChunkIncomplete => "chunk-incomplete",
        }
    }

    /// Was the payload accepted?
    pub fn accepted(&self) -> bool {
        matches!(self, BeaconOutcome::Accepted { .. })
    }
}

/// Why a turn's installed-app snapshot could not be correlated. Typed so the
/// caller surfaces a non-silent failure (R-2c/R-2d), never a blind turn.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum BeaconFailure {
    /// The application is not open — there is no document to ask.
    NotOpen,
    /// The reporter was `eval`ed but no beacon arrived inside the timeout.
    Timeout,
    /// The `eval` into the window failed (the document is closing/gone).
    EvalFailed(String),
    /// The application id was malformed or named a built-in.
    InvalidApp(String),
    /// A RUN report arrived OVER the ingress cap, so the ingress refused it
    /// (Spec #3433 ST-5). Typed instead of decaying into an indistinguishable
    /// [`BeaconFailure::Timeout`]: an oversize report must surface as a named run
    /// failure, never as an empty success.
    Oversize { bytes: usize },
    /// A RUN report was accepted but its shape contradicts the run the host
    /// dispatched — an outcome for an index it never sent, a disagreeing action id,
    /// a duplicate index, or a status outside [`ORDER_STEP_OUTCOMES`]. The payload
    /// NAMES the offender (Spec #3433 ST-5); nothing is silently dropped.
    InvalidReport(String),
}

impl BeaconFailure {
    /// The named reason the caller surfaces (and the ingress span records).
    pub fn reason(&self) -> &'static str {
        match self {
            BeaconFailure::NotOpen => "not-open",
            BeaconFailure::Timeout => "timeout",
            BeaconFailure::EvalFailed(_) => "eval-failed",
            BeaconFailure::InvalidApp(_) => "invalid-app",
            BeaconFailure::Oversize { .. } => "oversize",
            BeaconFailure::InvalidReport(_) => "invalid-report",
        }
    }

    /// The typed sentence naming WHAT was wrong, when the variant carries one — so
    /// a caller can surface "which step/entry" rather than only the token.
    pub fn detail(&self) -> Option<String> {
        match self {
            BeaconFailure::Oversize { bytes } => {
                Some(format!("the run report was {bytes} bytes, over the ingress cap"))
            }
            BeaconFailure::InvalidReport(payload) => Some(payload.clone()),
            _ => None,
        }
    }
}

// ---------------------------------------------------------------------------
// The nonce store (bounded, single-use, oldest-first)
// ---------------------------------------------------------------------------

struct NonceEntry {
    nonce: String,
    created: Instant,
    /// This nonce's own time-to-live — the correlation window of the leg that
    /// minted it ([`BEACON_NONCE_TTL_MS`] for the read leg,
    /// [`BEACON_RUN_TIMEOUT_MS`] for the act leg). Prune and ingestion compare
    /// against THIS, never against one global constant.
    ttl: Duration,
    /// The validated payload JSON, once a beacon delivered it.
    delivered: Option<String>,
    /// A typed ingress REFUSAL recorded against this correlation, so a waiting
    /// caller fails fast and typed instead of decaying into an indistinguishable
    /// timeout (Spec #3433 ST-5: an oversize run report is a named failure, never a
    /// silent drop). Without it, a report the ingress refuses would look exactly
    /// like an application that never answered.
    refused: Option<BeaconOutcome>,
    /// A nonce is single-use: once it has carried a beacon it can never again.
    consumed: bool,
}

fn store() -> &'static Mutex<VecDeque<NonceEntry>> {
    static STORE: OnceLock<Mutex<VecDeque<NonceEntry>>> = OnceLock::new();
    STORE.get_or_init(|| Mutex::new(VecDeque::new()))
}

/// Mint and register a fresh single-use nonce for the DEFAULT (read-leg)
/// correlation window ([`BEACON_NONCE_TTL_MS`]), with an explicit clock so
/// bounding/eviction is unit-pinned.
///
/// Expired entries are purged first, then the oldest entry is evicted while the
/// store is at its cap — so the outstanding set stays bounded
/// ([`BEACON_NONCE_STORE_CAP`], oldest-first).
pub fn open_nonce_at(now: Instant) -> String {
    open_nonce_with_ttl_at(now, Duration::from_millis(BEACON_NONCE_TTL_MS))
}

/// Mint a single-use nonce whose TTL IS the correlation window of the leg that
/// minted it ([`request_via_seam`] passes the leg's `timeout`).
pub fn open_nonce_with_ttl(ttl: Duration) -> String {
    open_nonce_with_ttl_at(Instant::now(), ttl)
}

/// Mint and register a fresh single-use nonce for one correlation window of
/// `ttl`, with an explicit clock so per-correlation TTL bounding is
/// unit-pinned. Expired entries are purged first, then the oldest entry is
/// evicted while the store is at its cap — so the outstanding set stays bounded
/// ([`BEACON_NONCE_STORE_CAP`], oldest-first).
pub fn open_nonce_with_ttl_at(now: Instant, ttl: Duration) -> String {
    let nonce = uuid::Uuid::new_v4().to_string();
    let mut guard = store().lock().expect("the beacon nonce store is never poisoned");
    // Each entry is judged against ITS OWN ttl: a 6 s act-leg nonce is not evicted
    // by a read-leg mint 2.5 s later.
    guard.retain(|entry| now.saturating_duration_since(entry.created) <= entry.ttl);
    while guard.len() >= BEACON_NONCE_STORE_CAP {
        guard.pop_front();
    }
    guard.push_back(NonceEntry {
        nonce: nonce.clone(),
        created: now,
        ttl,
        delivered: None,
        refused: None,
        consumed: false,
    });
    nonce
}

/// The current number of outstanding nonces (test/observability helper).
pub fn outstanding_nonces() -> usize {
    store().lock().expect("not poisoned").len()
}

/// Drop a nonce once the correlation window closes ([`request_agent_snapshot`] on
/// timeout), so an abandoned wait leaves no residue.
fn close_nonce(nonce: &str) {
    let mut guard = store().lock().expect("not poisoned");
    guard.retain(|entry| entry.nonce != nonce);
}

/// Take the delivered payload a beacon stored for `nonce`, once.
fn take_delivered(nonce: &str) -> Option<String> {
    let mut guard = store().lock().expect("not poisoned");
    let entry = guard.iter_mut().find(|entry| entry.nonce == nonce)?;
    entry.delivered.take()
}

/// Record a typed ingress refusal against a LIVE correlation, so the waiting caller
/// surfaces it rather than waiting out the timeout (Spec #3433 ST-5).
///
/// Only [`BeaconOutcome::Oversize`] is recorded: it is the one refusal that means
/// "the report you asked for was too large", and it is reached BEFORE the nonce half
/// of ingestion runs, so it would otherwise be invisible to the caller. An unknown
/// or consumed nonce is left untouched — no entry is created, so the store stays
/// bounded by [`BEACON_NONCE_STORE_CAP`] exactly as before.
fn record_refusal(nonce: &str, outcome: BeaconOutcome) {
    let mut guard = store().lock().expect("not poisoned");
    if let Some(entry) = guard.iter_mut().find(|entry| entry.nonce == nonce) {
        if !entry.consumed {
            entry.refused = Some(outcome);
        }
    }
}

/// Take the refusal recorded for `nonce`, once.
fn take_refusal(nonce: &str) -> Option<BeaconOutcome> {
    let mut guard = store().lock().expect("not poisoned");
    let entry = guard.iter_mut().find(|entry| entry.nonce == nonce)?;
    entry.refused.take()
}

/// Map a recorded ingress refusal onto the CALLER-FACING typed failure
/// (Spec #3433 ST-5).
///
/// [`request_via_seam`]'s poll loop calls this the moment a refusal appears, so an
/// over-cap report surfaces as [`BeaconFailure::Oversize`] AHEAD of the timeout
/// rather than decaying into it. Only [`BeaconOutcome::Oversize`] is ever recorded
/// (see [`record_refusal`]); the second arm is the total mapping, not a live path,
/// and it degrades to a named [`BeaconFailure::InvalidReport`] rather than to a
/// success.
fn refusal_failure(refusal: BeaconOutcome) -> BeaconFailure {
    match refusal {
        BeaconOutcome::Oversize { bytes } => BeaconFailure::Oversize { bytes },
        other => BeaconFailure::InvalidReport(format!(
            "the report was refused at the ingress: {}",
            other.reason()
        )),
    }
}

// ---------------------------------------------------------------------------
// Query parsing + ingestion (pure apart from the nonce store, so unit-testable)
// ---------------------------------------------------------------------------

/// Split a raw query string into decoded `(key, value)` pairs.
///
/// A pair without `=` is a key with an empty value; a malformed percent escape
/// yields `None` for that value (the caller treats it as malformed). Deliberately
/// minimal: the beacon's query has exactly two keys and no `+`-as-space rule
/// (the reporter uses `encodeURIComponent`, which encodes `+` as `%2B`).
fn parse_query(query: &str) -> Vec<(String, Option<String>)> {
    let mut pairs = Vec::new();
    for part in query.split('&') {
        if part.is_empty() {
            continue;
        }
        let (raw_key, raw_value) = match part.split_once('=') {
            Some((key, value)) => (key, Some(value)),
            None => (part, None),
        };
        let key = scheme::percent_decode(raw_key);
        let value = raw_value.and_then(scheme::percent_decode);
        if let Some(key) = key {
            pairs.push((key, value));
        }
    }
    pairs
}

/// The `nonce`/`d` pair a beacon query carries.
fn extract_beacon_params(query: &str) -> (Option<String>, Option<Option<String>>) {
    let mut nonce = None;
    let mut data = None;
    for (key, value) in parse_query(query) {
        match key.as_str() {
            "nonce" => nonce = value,
            "d" => data = Some(value),
            _ => {}
        }
    }
    (nonce, data)
}

/// Validate that a decoded payload is an agent snapshot (`{ appId, components }`).
///
/// `appId` must be a NON-EMPTY string (the snapshot is attributable to exactly one
/// installed application) and `components` an array (an empty array is a legal
/// "exposes none" answer, exactly as `AppSnapshot` allows). The component entries
/// themselves are not re-validated here: the payload is stored as opaque JSON and
/// re-parsed by the caller through its own typed read.
fn agent_snapshot_component_count(value: &serde_json::Value) -> Option<usize> {
    let object = value.as_object()?;
    let app_id = object.get("appId")?.as_str()?;
    if app_id.is_empty() {
        return None;
    }
    let components = object.get("components")?.as_array()?;
    Some(components.len())
}

/// Classify a decoded beacon payload. There is exactly ONE recognised shape — the
/// agent snapshot — since Spec #3350 ST-6 retired the outline body; any other
/// body (including a `{ nodes, truncated }` outline) is not a payload.
fn classify_payload(value: &serde_json::Value) -> Option<(BeaconPayloadKind, usize)> {
    let components = agent_snapshot_component_count(value)?;
    Some((BeaconPayloadKind::AgentSnapshot, components))
}

/// Ingest one beacon request: parse, size-bound, nonce-gate, decode, store.
///
/// Pure apart from the process-wide nonce store, so every outcome is unit-pinned.
/// The returned [`BeaconOutcome`] is exactly what the ingress span records.
pub fn ingest(query: Option<&str>, now: Instant) -> BeaconOutcome {
    let Some(query) = query else {
        return BeaconOutcome::MissingNonce;
    };
    let (nonce, data) = extract_beacon_params(query);
    let Some(nonce) = nonce else {
        return BeaconOutcome::MissingNonce;
    };
    // Base64 expands 3→4, so a payload within the cap is at most ~1.34×; a cap of
    // 2× bounds the raw query string BEFORE any decoding (no unbounded buffering).
    let Some(Some(raw)) = data else {
        return BeaconOutcome::Malformed;
    };
    if raw.len() > BEACON_MAX_BYTES * 2 {
        let outcome = BeaconOutcome::Oversize { bytes: raw.len() };
        record_refusal(&nonce, outcome.clone());
        return outcome;
    }

    // Decode the base64 payload the reporter put in the query.
    let decoded = match base64_decode(&raw) {
        Some(decoded) => decoded,
        None => return BeaconOutcome::Malformed,
    };
    if decoded.len() > BEACON_MAX_BYTES {
        let outcome = BeaconOutcome::Oversize {
            bytes: decoded.len(),
        };
        record_refusal(&nonce, outcome.clone());
        return outcome;
    }
    let text = match String::from_utf8(decoded) {
        Ok(text) => text,
        Err(_) => return BeaconOutcome::Malformed,
    };
    let value: serde_json::Value = match serde_json::from_str(&text) {
        Ok(value) => value,
        Err(_) => return BeaconOutcome::Malformed,
    };
    let Some((kind, count)) = classify_payload(&value) else {
        return BeaconOutcome::Malformed;
    };

    ingest_nonce(&nonce, text, count, kind, now)
}

/// The nonce half of ingestion: accept exactly once, inside the TTL.
fn ingest_nonce(
    nonce: &str,
    payload: String,
    count: usize,
    kind: BeaconPayloadKind,
    now: Instant,
) -> BeaconOutcome {
    let mut guard = store().lock().expect("not poisoned");
    let Some(entry) = guard.iter_mut().find(|entry| entry.nonce == nonce) else {
        return BeaconOutcome::UnknownNonce;
    };
    if entry.consumed {
        // Single-use: a replay is not a serve.
        return BeaconOutcome::UnknownNonce;
    }
    // The entry's OWN TTL — the window of the correlation that minted it.
    if now.saturating_duration_since(entry.created) > entry.ttl {
        return BeaconOutcome::Expired;
    }
    let bytes = payload.len();
    entry.delivered = Some(payload);
    entry.consumed = true;
    BeaconOutcome::Accepted {
        bytes,
        nodes: count,
        kind,
    }
}

/// Standard-alphabet base64 decode (`+`, `/`, `=`), tolerating absent padding.
fn base64_decode(value: &str) -> Option<Vec<u8>> {
    use base64::engine::general_purpose::{STANDARD, STANDARD_NO_PAD};
    use base64::Engine as _;
    STANDARD
        .decode(value)
        .or_else(|_| STANDARD_NO_PAD.decode(value.trim_end_matches('=')))
        .ok()
}

// ---------------------------------------------------------------------------
// The eval statement (built exactly like `theme_push`'s: data at a string position)
// ---------------------------------------------------------------------------

/// Build the AGENT-SNAPSHOT reporter statement (Spec #3345 ST-4; re-pointed at
/// the host relay by Spec #3564 ST-3) — the ONE reporter statement the host
/// `eval`s into one `installed-*` window.
///
/// The eval lands in the host-bundle document (`InstalledAppHost` route), which
/// owns `window.__FREDO_HOST_RELAY__`; the relay posts the report envelope to the
/// framed `fredoapp` document, where the frame-side listener (`relay.js`)
/// dispatches it to [`REPORT_AGENT_FUNCTION`] (defined by [`AGENT_SEAM_SOURCE`],
/// shipped in the composed `__fredo/bootstrap.js` response). The call is GUARDED
/// (`window.__FREDO_HOST_RELAY__ && ...`), so an absent relay is a no-op — the
/// leg settles as its existing typed `timeout`.
///
/// The nonce is **serialized into a JS string position** — never concatenated raw
/// into source — through [`js_string_literal`] (the ONE escaping rule), exactly as
/// [`super::theme_push::apply_theme_statement`] does; the hostile-nonce guarantee
/// lives in [`js_string_literal`], not re-implemented per statement.
pub fn report_agent_statement(nonce: &str) -> Result<String, InstalledAppError> {
    let literal = js_string_literal(nonce)?;
    Ok(format!(
        "window.{HOST_RELAY_GLOBAL} && window.{HOST_RELAY_GLOBAL}.{HOST_RELAY_REPORT_AGENT}({literal}, {BEACON_MAX_NODES})"
    ))
}

/// Render `value` as the BODY of a single-quoted JS string literal (quotes NOT
/// included) — the ONE escaping rule the reporter statement uses.
///
/// The value is first JSON-serialized (so the child's `JSON.parse` decodes it back
/// byte-exactly), then every `\` and `'` is escaped so the literal can never close
/// early and land the value in a SOURCE position. Data is placed at a string
/// position, never concatenated raw into source.
fn js_string_literal(value: &str) -> Result<String, InstalledAppError> {
    let json = serde_json::to_string(value).map_err(|error| {
        InstalledAppError::new(
            super::InstalledAppRefusalCode::IoError,
            format!("the beacon nonce could not be serialized: {error}"),
        )
    })?;
    let mut literal = String::with_capacity(json.len() + 2);
    literal.push('\'');
    for character in json.chars() {
        match character {
            '\\' => literal.push_str("\\\\"),
            '\'' => literal.push_str("\\'"),
            other => literal.push(other),
        }
    }
    literal.push('\'');
    Ok(literal)
}

// ---------------------------------------------------------------------------
// The run carrier (Spec #3433 ST-5): the step instructions IN, the per-step
// outcomes BACK — the SAME payload kind, the SAME route, ONE added key
// ---------------------------------------------------------------------------

/// One step the frontend asks the host to carry out — the manifest's OWN argument
/// shape (`{ actionId, args }`).
///
/// The request deliberately carries NO routing key and NO mode: `hostAction` and
/// `mode` are resolved from the application's DECLARATION, read per call, so a
/// package cannot route a step by naming a host action in the payload.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RequestedOrderStep {
    action_id: String,
    #[serde(default)]
    args: BTreeMap<String, String>,
}

/// One step of a run, as the installed document RECEIVES it (Spec #3433 ST-5).
///
/// Built host-side from the declaration (`mode`, `host_action`) and the request
/// (`run_id`, `index`, `action_id`, `args`). `source` is the attribution the app
/// receives (R-3a) — every instruction this carrier delivers says `agent`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InstalledOrderStepInstruction {
    /// The run's identity on this carrier: one request carries exactly ONE run
    /// (the gate runs once per run), so the carrier's per-call id IS that identity
    /// and the host mints no second one.
    pub run_id: String,
    /// 0-based position in the ORDERED list.
    pub index: usize,
    /// The declared action this step applies.
    pub action_id: String,
    /// [`STEP_MODE_INVOKE`] (the app relays the declared host action) or
    /// [`STEP_MODE_LOCAL`] (the app's own code applies it).
    pub mode: &'static str,
    /// The routing target, resolved from the DECLARATION — never from the payload.
    /// `null` is an app-local step (the declaration names no host action).
    pub host_action: Option<String>,
    /// [`STEP_SOURCE`] — the attribution the app receives (R-3a).
    pub source: &'static str,
    /// The declared arguments, as applied.
    pub args: BTreeMap<String, String>,
}

/// One step's outcome, as the application's own code reports it back
/// (Spec #3433 ST-5).
///
/// `detail` carries the installed tier's SHIPPED refusal code wire spelling
/// (`consent_required`, `action_not_declared`, …) when the TIER refused the step,
/// and is an ABSENT key otherwise (G-413) — never `null`. The wire shape is
/// camelCase (`actionId`), matching the instruction the app received.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InstalledOrderStepOutcome {
    pub index: usize,
    pub action_id: String,
    /// One of [`ORDER_STEP_OUTCOMES`].
    pub status: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub detail: Option<String>,
}

/// Build the RUN statement (Spec #3433 ST-5; re-pointed at the host relay by
/// Spec #3564 ST-3) — the ONE statement that carries an ordered step list into
/// one `installed-*` window.
///
/// The eval lands in the host-bundle document (`InstalledAppHost` route), which
/// owns `window.__FREDO_HOST_RELAY__`; the relay posts the run envelope to the
/// framed `fredoapp` document, where the frame-side listener (`relay.js`)
/// dispatches it to [`RUN_ORDER_FUNCTION`] (defined by [`AGENT_SEAM_SOURCE`],
/// shipped in the composed `__fredo/bootstrap.js` response). The call is GUARDED
/// (`window.__FREDO_HOST_RELAY__ && ...`), so an absent relay is a no-op — the leg
/// settles as its existing typed `timeout`. **Both** the nonce and the serialized
/// step list are placed at a JS **string position** through [`js_string_literal`]
/// — the read leg's own rule — so a step label or argument carrying `'`, `\`, a
/// newline or `</script>` round-trips byte-exactly and can never land in a SOURCE
/// position.
pub fn run_order_statement(
    nonce: &str,
    steps_json: &str,
    max_nodes: usize,
) -> Result<String, InstalledAppError> {
    let nonce_literal = js_string_literal(nonce)?;
    let steps_literal = js_string_literal(steps_json)?;
    Ok(format!(
        "window.{HOST_RELAY_GLOBAL} && window.{HOST_RELAY_GLOBAL}.{HOST_RELAY_RUN_ORDER}({nonce_literal}, {steps_literal}, {max_nodes})"
    ))
}

/// Resolve a request's ordered step list against the application's DECLARATION.
///
/// `mode` and `host_action` come from the manifest row — never from the request — so
/// the routing target is the declaration's datum (R-2h). A step naming an action the
/// package does not declare has NO route to resolve and is a typed failure naming
/// the step; the host never guesses one.
fn order_step_instructions(
    run_id: &str,
    steps: &[RequestedOrderStep],
    orders: &[InstalledOrderAction],
) -> Result<Vec<InstalledOrderStepInstruction>, BeaconFailure> {
    let mut instructions = Vec::with_capacity(steps.len());
    for (index, step) in steps.iter().enumerate() {
        let Some(row) = orders.iter().find(|row| row.id == step.action_id) else {
            return Err(BeaconFailure::InvalidReport(format!(
                "step {index} names \"{}\", which the application does not declare",
                step.action_id
            )));
        };
        instructions.push(InstalledOrderStepInstruction {
            run_id: run_id.to_string(),
            index,
            action_id: step.action_id.clone(),
            mode: if row.host_action.is_some() {
                STEP_MODE_INVOKE
            } else {
                STEP_MODE_LOCAL
            },
            host_action: row.host_action.clone(),
            source: STEP_SOURCE,
            args: step.args.clone(),
        });
    }
    Ok(instructions)
}

/// Read the per-step outcomes a RUN report carried back (Spec #3433 ST-5).
///
/// The report is the ACCEPTED payload with the ONE added key, so this is the only
/// place a run's results are parsed (the body itself stays the caller's snapshot).
/// Every entry is validated against the instructions the host itself dispatched: an
/// outcome for an index the run never had, a duplicate index, an `actionId` that
/// disagrees with the step at that index, or a status outside [`ORDER_STEP_OUTCOMES`]
/// is a TYPED failure NAMING the offender — never a silently dropped entry.
///
/// A report with no `outcomes` key reads as zero outcomes (the seam only adds the
/// key when it has a list); the entries are NEVER truncated, in either direction.
fn read_order_step_outcomes(
    payload: &serde_json::Value,
    instructions: &[InstalledOrderStepInstruction],
) -> Result<Vec<InstalledOrderStepOutcome>, BeaconFailure> {
    let Some(value) = payload.get(BEACON_OUTCOMES_KEY) else {
        return Ok(Vec::new());
    };
    let Some(entries) = value.as_array() else {
        return Err(BeaconFailure::InvalidReport(format!(
            "`{BEACON_OUTCOMES_KEY}` must be an array of step outcomes (found {value})"
        )));
    };
    let mut outcomes: Vec<InstalledOrderStepOutcome> = Vec::with_capacity(entries.len());
    for (position, entry) in entries.iter().enumerate() {
        let outcome: InstalledOrderStepOutcome =
            serde_json::from_value(entry.clone()).map_err(|error| {
                BeaconFailure::InvalidReport(format!(
                    "`{BEACON_OUTCOMES_KEY}`[{position}] is not a step outcome: {error}"
                ))
            })?;
        let Some(instruction) = instructions.get(outcome.index) else {
            return Err(BeaconFailure::InvalidReport(format!(
                "`{BEACON_OUTCOMES_KEY}`[{position}].index {} was never dispatched ({} step(s))",
                outcome.index,
                instructions.len()
            )));
        };
        if outcome.action_id != instruction.action_id {
            return Err(BeaconFailure::InvalidReport(format!(
                "`{BEACON_OUTCOMES_KEY}`[{position}].actionId \"{}\" is not step {}'s \"{}\"",
                outcome.action_id, outcome.index, instruction.action_id
            )));
        }
        if !ORDER_STEP_OUTCOMES.contains(&outcome.status.as_str()) {
            return Err(BeaconFailure::InvalidReport(format!(
                "`{BEACON_OUTCOMES_KEY}`[{position}].status \"{}\" is not one of {ORDER_STEP_OUTCOMES:?}",
                outcome.status
            )));
        }
        if outcomes.iter().any(|seen| seen.index == outcome.index) {
            return Err(BeaconFailure::InvalidReport(format!(
                "`{BEACON_OUTCOMES_KEY}`[{position}] repeats index {} (one outcome per attempted step)",
                outcome.index
            )));
        }
        outcomes.push(outcome);
    }
    Ok(outcomes)
}

// ---------------------------------------------------------------------------
// The ingress receipt (the QA's ING-1 span)
// ---------------------------------------------------------------------------

/// The facts one ingress attempt records. Derived from the attempt itself — never
/// hand-authored.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BeaconIngressSpan {
    /// The typed outcome reason (`accepted` / `oversize` / `unknown-nonce` /
    /// `expired` / `timeout` / `missing-nonce` / `malformed` / `chunk-incomplete`
    /// / `not-open`).
    ///
    /// `not-open` is the LIVENESS refusal (Fix Plan round 4, ST-R4-1): the window
    /// label resolved but the window was not on screen (or its visibility could not
    /// be read), so no nonce was minted and no wait was started. It is reachable
    /// ONLY from the correlation seam, never from a raw beacon request.
    pub reason: String,
    /// Was the beacon accepted?
    pub accepted: bool,
    /// The payload byte size seen at the ingress (`0` when no payload arrived).
    pub payload_bytes: i64,
    /// The nonce's age in milliseconds at ingestion (`-1` when unknown).
    pub nonce_age_ms: i64,
    /// The target application id, when the attempt knows it (the timeout/eval leg
    /// does; a raw ingress request does not).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub app_id: Option<String>,
    /// The payload-kind discriminator (Spec #3345 ST-4). `Some("agent-snapshot")`
    /// on an accepted read; `None` when no body was accepted (a refused attempt
    /// has no kind to name).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub kind: Option<String>,
}

fn now_ns() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_nanos() as i64
}

/// Build the `telemetry_spans` row for one ingress attempt. Pure, so the row shape
/// is pinnable without a store.
pub fn ingress_span_record(facts: &BeaconIngressSpan) -> TelemetrySpan {
    let start = now_ns();
    TelemetrySpan {
        trace_id: uuid::Uuid::new_v4().to_string(),
        span_id: uuid::Uuid::new_v4().to_string(),
        parent_span_id: None,
        span_name: BEACON_INGRESS_SPAN_NAME.to_string(),
        span_kind: "INTERNAL".to_string(),
        start_time_ns: start,
        end_time_ns: Some(start),
        status_code: if facts.accepted { "OK" } else { "ERROR" }.to_string(),
        status_message: if facts.accepted {
            None
        } else {
            Some(facts.reason.clone())
        },
        session_id: facts.app_id.clone().unwrap_or_default(),
        attributes_json: serde_json::to_string(facts).ok(),
        events_json: None,
        provider: Some(BEACON_PROVIDER.to_string()),
        transport: Some(BEACON_TRANSPORT.to_string()),
        event_type: Some(BEACON_INGRESS_SPAN_NAME.to_string()),
        ingested_at: chrono::Utc::now().to_rfc3339(),
    }
}

/// Record an ingress receipt into `telemetry_spans` (best-effort, off the IPC
/// thread). A missing store or a failed insert is logged, never fatal.
pub fn record_ingress(app: &AppHandle, facts: BeaconIngressSpan) {
    let Some(store) = app.try_state::<std::sync::Arc<SpanStore>>() else {
        tracing::warn!(
            target: scheme::TRACE_TARGET,
            reason = %facts.reason,
            "beacon ingress span not recorded: the span store is not managed"
        );
        return;
    };
    let record = ingress_span_record(&facts);
    let store = std::sync::Arc::clone(store.inner());
    tauri::async_runtime::spawn(async move {
        if let Err(error) = store.insert_spans(&[record]).await {
            tracing::warn!(
                target: scheme::TRACE_TARGET,
                error = %error,
                "the beacon ingress span could not be inserted"
            );
        }
    });
}

/// Map an outcome onto the ingress facts (the span shape).
pub fn outcome_facts(outcome: &BeaconOutcome, nonce_age_ms: i64) -> BeaconIngressSpan {
    let payload_bytes = match outcome {
        BeaconOutcome::Accepted { bytes, .. } => *bytes as i64,
        BeaconOutcome::Oversize { bytes } => *bytes as i64,
        _ => 0,
    };
    let kind = match outcome {
        BeaconOutcome::Accepted { kind, .. } => kind.span_kind().map(str::to_string),
        _ => None,
    };
    BeaconIngressSpan {
        reason: outcome.reason().to_string(),
        accepted: outcome.accepted(),
        payload_bytes,
        nonce_age_ms,
        app_id: None,
        kind,
    }
}

// ---------------------------------------------------------------------------
// The serve arm (called by the scheme handler)
// ---------------------------------------------------------------------------

/// Handle one `/__fredo/beacon` request: ingest, record the receipt, answer.
///
/// The response is a tiny opaque image so the child's `new Image()` load
/// completes; the interesting output is the stored snapshot + the ingress span.
pub fn serve_beacon(app: &AppHandle, query: Option<&str>) -> ServedResponse {
    let now = Instant::now();
    let nonce_age_ms = nonce_age(query, now);
    let outcome = ingest(query, now);
    record_ingress(app, outcome_facts(&outcome, nonce_age_ms));

    ServedResponse {
        status: 200,
        content_type: "image/gif",
        body: BEACON_GIF.to_vec(),
        reason: None,
    }
}

/// The age (ms) of the query's nonce, or `-1` when it was never issued.
fn nonce_age(query: Option<&str>, now: Instant) -> i64 {
    let Some(query) = query else {
        return -1;
    };
    let (nonce, _) = extract_beacon_params(query);
    let Some(nonce) = nonce else {
        return -1;
    };
    let guard = store().lock().expect("not poisoned");
    match guard.iter().find(|entry| entry.nonce == nonce) {
        Some(entry) => now.saturating_duration_since(entry.created).as_millis() as i64,
        None => -1,
    }
}

// ---------------------------------------------------------------------------
// The correlation seam (host → child eval, then wait for the beacon)
// ---------------------------------------------------------------------------

/// Ask one open installed application for its current AGENT SNAPSHOT via the
/// beacon (Spec #3345 ST-4; the ONLY installed read since Spec #3350 ST-6).
///
/// Mints a single-use nonce, `eval`s [`report_agent_statement`] into the
/// `installed-<id>` window, and waits up to the timeout for the same-origin
/// sub-resource load to reach the handler. On timeout it abandons the wait, frees
/// the buffer and records a `timeout` ingress receipt carrying
/// `kind = "agent-snapshot"`. Every failure is [`BeaconFailure`] — a typed,
/// non-silent result the caller surfaces (never a blind turn).
pub fn request_agent_snapshot(
    app: &AppHandle,
    app_id: &str,
    timeout: Duration,
) -> Result<serde_json::Value, BeaconFailure> {
    request_via_seam(app, app_id, timeout, report_agent_statement)
}

/// The liveness rule for one resolved window handle (Fix Plan round 4, ST-R4-1).
///
/// Only a READABLE `true` is live. `Some(false)` is a hidden / closing /
/// destroyed document, and `None` is an UNREADABLE state — the platform call
/// failed, which is not evidence of presence, so it fails closed. Splitting the
/// rule out of the call site makes all three states unit-pinnable; the call site
/// itself is pinned by source order in `tests`.
fn window_is_live(visible: Option<bool>) -> bool {
    matches!(visible, Some(true))
}

/// The ingress facts a `not-open` refusal records.
///
/// `nonce_age_ms` is **-1 (UNKNOWN, not 0)** because no nonce was ever minted —
/// this arm runs BEFORE [`open_nonce_with_ttl`]. `kind` is `None` because no body
/// was accepted, so there is no payload kind to name.
fn not_open_facts(id: &str) -> BeaconIngressSpan {
    BeaconIngressSpan {
        reason: BeaconFailure::NotOpen.reason().to_string(),
        accepted: false,
        payload_bytes: 0,
        nonce_age_ms: -1,
        app_id: Some(id.to_string()),
        kind: None,
    }
}

/// Record the `not-open` refusal as a typed ingress.
///
/// A suppression with no trace is unauditable (G-584): without this span the
/// "closed window is not open" branch leaves exactly the same evidence as an
/// application that never answered, which is the reading that hid this defect
/// for three rounds. It is the SAME span (`installed.beacon.ingress`) and the
/// same reason vocabulary — `not-open` is already [`BeaconFailure::reason`]'s
/// value; **no new span, no new reason spelling**.
fn record_not_open(app: &AppHandle, id: &str) {
    record_ingress(app, not_open_facts(id));
}

/// The ONE host→child/child→host correlation: resolve the window, mint a
/// single-use nonce, `eval` the caller's reporter statement, then wait for the
/// same-origin sub-resource load to deliver the stored payload. A timeout
/// abandons the wait, frees the nonce, and records a typed receipt naming the
/// one payload kind this seam carries.
///
/// **Liveness is resolved BEFORE the nonce is minted** (Fix Plan round 4,
/// ST-R4-1). A registry entry outlives its document: `close()` is a close
/// REQUEST, so a closing / destroyed / hidden window can still answer
/// `get_webview_window`. Waiting on one runs to `deadline` and settles
/// `timeout` — an answer that claims a wait that never had a chance, which is
/// the "claims more than it did" class this spec exists to prevent. The honest
/// answer for a window that is not on screen is [`BeaconFailure::NotOpen`], and
/// it is recorded as a typed ingress so the branch is PROVABLE.
fn request_via_seam(
    app: &AppHandle,
    app_id: &str,
    timeout: Duration,
    build_statement: impl FnOnce(&str) -> Result<String, InstalledAppError>,
) -> Result<serde_json::Value, BeaconFailure> {
    let id = window::normalize_app_id(app_id)
        .map_err(|error| BeaconFailure::InvalidApp(error.detail))?;
    let label = window::installed_app_window_label(&id);
    let Some(webview) = app.get_webview_window(&label) else {
        record_not_open(app, &id);
        return Err(BeaconFailure::NotOpen);
    };
    // A registry entry that is not on screen cannot be addressed by a governed
    // act: a hidden / closing / destroyed document is "not open", never a wait.
    // `is_visible()` is the platform's own visibility (a MINIMIZED window still
    // reads visible, so a minimized-but-open app keeps working); an unreadable
    // state is NOT "present" — it fails closed.
    if !window_is_live(webview.is_visible().ok()) {
        record_not_open(app, &id);
        return Err(BeaconFailure::NotOpen);
    }

    // Minted for THIS correlation's window, so its TTL is the leg's timeout.
    let nonce = open_nonce_with_ttl(timeout);
    let statement =
        build_statement(&nonce).map_err(|error| BeaconFailure::EvalFailed(error.detail))?;
    if let Err(error) = webview.eval(&statement) {
        close_nonce(&nonce);
        return Err(BeaconFailure::EvalFailed(error.to_string()));
    }

    let deadline = Instant::now() + timeout;
    loop {
        if let Some(payload) = take_delivered(&nonce) {
            close_nonce(&nonce);
            return serde_json::from_str(&payload).map_err(|_| BeaconFailure::Timeout);
        }
        // A typed ingress refusal (an over-cap report) is surfaced HERE, ahead of
        // the timeout, so an oversize run report is a named failure rather than an
        // indistinguishable "the app never answered" (Spec #3433 ST-5).
        if let Some(refusal) = take_refusal(&nonce) {
            close_nonce(&nonce);
            return Err(refusal_failure(refusal));
        }
        if Instant::now() >= deadline {
            close_nonce(&nonce);
            record_ingress(
                app,
                BeaconIngressSpan {
                    reason: "timeout".to_string(),
                    accepted: false,
                    payload_bytes: 0,
                    nonce_age_ms: timeout.as_millis() as i64,
                    app_id: Some(id.clone()),
                    kind: Some(BeaconPayloadKind::AgentSnapshot.as_str().to_string()),
                },
            );
            return Err(BeaconFailure::Timeout);
        }
        std::thread::sleep(Duration::from_millis(10));
    }
}

// ---------------------------------------------------------------------------
// The frontend event round-trip (no command: the event channel is already granted)
// ---------------------------------------------------------------------------

/// The request payload the frontend emits for an installed app's agent snapshot
/// (Spec #3345 ST-4).
///
/// `steps` is the ACT leg's addition (Spec #3433 ST-5): ABSENT is the shipped READ
/// leg (byte-identical on the wire — no key), PRESENT is a RUN of that ordered step
/// list on the same correlation. `serde(default)` keeps the read request parsing
/// exactly as it did before the field existed.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct AgentRequest {
    request_id: String,
    app_id: String,
    #[serde(default)]
    steps: Option<Vec<RequestedOrderStep>>,
}

/// What one leg of the request delivered — the reply's whole content.
///
/// The READ leg populates `snapshot` alone (`snapshot_bound: None`, no outcomes), so
/// its serialized reply is byte-identical to the shipped one: the run's two keys are
/// absent, never `null` and never `[]` (G-413).
/// One app-supplied app-mode declaration as it crosses the installed-agent
/// contract (Spec #3572 ST-1) — the host's RE-VALIDATED view of the app's
/// `window.__FREDO_APP_MODE__` declaration.
///
/// It is untrusted app data: the prompt is a non-blank string within
/// [`AGENT_APP_MODE_PROMPT_MAX_BYTES`] UTF-8 bytes and the optional context a
/// non-blank string within [`AGENT_APP_MODE_CONTEXT_MAX_BYTES`] UTF-8 bytes.
/// `context` is an ABSENT key when none (G-413) — never `null`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
struct InstalledAppMode {
    prompt: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    context: Option<String>,
}

/// Re-validate and extract the app-supplied `appMode` value from an accepted
/// beacon payload (Spec #3572 ST-1).
///
/// The payload is UNTRUSTED app data: only a non-blank string `prompt` within
/// [`AGENT_APP_MODE_PROMPT_MAX_BYTES`] UTF-8 bytes is accepted — anything else
/// drops the whole key. The optional `context` is carried only when it is a
/// non-blank string within [`AGENT_APP_MODE_CONTEXT_MAX_BYTES`] UTF-8 bytes; a
/// missing, empty, malformed or over-cap context degrades to prompt-only. Never
/// panics, never refuses the read: `None` is the absent key.
fn read_installed_app_mode(payload: &serde_json::Value) -> Option<InstalledAppMode> {
    let declared = payload.as_object()?.get(AGENT_MODE_KEY)?.as_object()?;
    let prompt = declared.get("prompt")?.as_str()?;
    if prompt.trim().is_empty() {
        return None;
    }
    if prompt.len() > AGENT_APP_MODE_PROMPT_MAX_BYTES {
        return None;
    }
    let context = declared
        .get("context")
        .and_then(|value| value.as_str())
        .filter(|value| !value.trim().is_empty())
        .filter(|value| value.len() <= AGENT_APP_MODE_CONTEXT_MAX_BYTES)
        .map(str::to_string);
    Some(InstalledAppMode {
        prompt: prompt.to_string(),
        context,
    })
}

struct AgentLeg {
    snapshot: Option<serde_json::Value>,
    /// The component bound the snapshot was projected to — present IFF the snapshot
    /// came from a RUN report ([`RUN_REPORT_MAX_NODES`]).
    snapshot_bound: Option<usize>,
    outcomes: Vec<InstalledOrderStepOutcome>,
    /// The re-validated app-mode declaration (Spec #3572 ST-1) — the READ leg
    /// only; the run leg carries `None`.
    app_mode: Option<InstalledAppMode>,
}

impl AgentLeg {
    /// A READ leg: the snapshot and, optionally, a re-validated app-mode
    /// declaration (Spec #3572 ST-1) — absent when the app declares none (never a
    /// `null` key).
    fn snapshot_with_app_mode(
        snapshot: serde_json::Value,
        app_mode: Option<InstalledAppMode>,
    ) -> Self {
        Self {
            snapshot: Some(snapshot),
            snapshot_bound: None,
            outcomes: Vec::new(),
            app_mode,
        }
    }
}

/// The correlated reply the host emits back for an agent-snapshot request.
///
/// `snapshot` is the `AppSnapshot`-shaped JSON (`{ appId, components }`) the
/// seam delivered — the SAME value [`request_agent_snapshot`] parsed off the
/// beacon, passed through unwrapped.
///
/// `orders` is the application's DECLARED order surface (Spec #3291), read by the
/// **host** from the package manifest — never from the document — so it is
/// present even on a reply whose snapshot leg failed (a closed window can still
/// declare). It is an ABSENT key when nothing is declared: an empty declared set,
/// whether the manifest omitted `capabilities.orderActions` or declared
/// `"orderActions": []`, serializes as no key at all — never `null`, never `[]`
/// (G-413).
///
/// `outcomes` and `snapshotBound` are the RUN leg's two keys (Spec #3433 ST-5).
/// Both are ABSENT on a read reply, and `snapshotBound` is present IFF the snapshot
/// came from a run report — so the bound the post-act observation was projected to
/// is READ rather than claimed.
///
/// `appMode` is the additive app-mode key (Spec #3572 ST-1): present only on a
/// read reply whose accepted payload carried a valid declaration; absent on a
/// failed leg, on a run reply, and when the app declares none (G-413).
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct AgentReply {
    request_id: String,
    ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    snapshot: Option<serde_json::Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    reason: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    orders: Option<Vec<InstalledOrderAction>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    outcomes: Option<Vec<InstalledOrderStepOutcome>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    snapshot_bound: Option<usize>,
    #[serde(skip_serializing_if = "Option::is_none")]
    app_mode: Option<InstalledAppMode>,
}

/// Build the correlated reply from the leg's outcome and the HOST-read declaration
/// set.
///
/// The absent-key rules live here, at the ONE place the reply is assembled: the
/// declaration list is resolved FIRST and an empty list — both producer shapes
/// (`None` and `Some(vec![])`) — becomes `None`, so the field is skipped rather than
/// serialized as `null` or `[]`; a failed leg carries no snapshot, no outcomes and no
/// bound; and an empty outcome list is skipped for the same reason.
///
/// A typed failure's NAMING detail is appended to the reason AFTER the token
/// (`invalid-report: outcomes[0].index 7 was never dispatched (3 step(s))`), so a
/// consumer can match the token by prefix while the record still names the offender.
fn agent_reply(
    request_id: &str,
    leg: Result<AgentLeg, BeaconFailure>,
    orders: Vec<InstalledOrderAction>,
) -> AgentReply {
    let orders = if orders.is_empty() { None } else { Some(orders) };
    match leg {
        Ok(leg) => AgentReply {
            request_id: request_id.to_string(),
            ok: true,
            snapshot: leg.snapshot,
            reason: None,
            orders,
            outcomes: if leg.outcomes.is_empty() {
                None
            } else {
                Some(leg.outcomes)
            },
            snapshot_bound: leg.snapshot_bound,
            app_mode: leg.app_mode,
        },
        Err(failure) => AgentReply {
            request_id: request_id.to_string(),
            ok: false,
            snapshot: None,
            reason: Some(match failure.detail() {
                Some(detail) => format!("{}: {detail}", failure.reason()),
                None => failure.reason().to_string(),
            }),
            orders,
            outcomes: None,
            snapshot_bound: None,
            app_mode: None,
        },
    }
}

/// Carry an ordered step list into one installed application (Spec #3433 ST-5).
///
/// The ONE act-leg carrier: it resolves each step's route from the DECLARATION,
/// `eval`s [`run_order_statement`] into the `installed-<id>` window, and waits on the
/// SAME `/__fredo/beacon` correlation the read leg uses. The report comes back as the
/// accepted payload with [`BEACON_OUTCOMES_KEY`], so the route, the nonce store, the
/// size bound and [`classify_payload`] are reused verbatim — the nonce TTL follows
/// THIS leg's own window (`timeout`), not the read leg's — one payload kind, one
/// channel, no new command and no new capability.
///
/// The snapshot the reply carries is the report with the non-snapshot keys REMOVED
/// (`outcomes` — and, Spec #3572 ST-1, `appMode`), so it stays exactly
/// `AppSnapshot`-shaped while the outcomes travel under their own key.
fn run_installed_order_steps(
    app: &AppHandle,
    run_id: &str,
    app_id: &str,
    steps: &[RequestedOrderStep],
    orders: &[InstalledOrderAction],
    timeout: Duration,
) -> Result<AgentLeg, BeaconFailure> {
    if steps.is_empty() {
        return Err(BeaconFailure::InvalidReport(
            "a run carries at least one step".to_string(),
        ));
    }
    let instructions = order_step_instructions(run_id, steps, orders)?;
    let steps_json = serde_json::to_string(&instructions).map_err(|error| {
        BeaconFailure::InvalidReport(format!("the step list could not be serialized: {error}"))
    })?;
    let payload = request_via_seam(app, app_id, timeout, |nonce| {
        run_order_statement(nonce, &steps_json, RUN_REPORT_MAX_NODES)
    })?;
    let outcomes = read_order_step_outcomes(&payload, &instructions)?;
    Ok(AgentLeg {
        snapshot: Some(agent_snapshot_value(payload)),
        snapshot_bound: Some(RUN_REPORT_MAX_NODES),
        outcomes,
        app_mode: None,
    })
}

/// The reply's SNAPSHOT half: the accepted payload with the two non-snapshot keys
/// removed — [`BEACON_OUTCOMES_KEY`] (Spec #3433 ST-5) and [`AGENT_MODE_KEY`]
/// (Spec #3572 ST-1) — so the reply's `snapshot` stays exactly `AppSnapshot`-shaped
/// (`{ appId, components }`) on BOTH legs: a consumer never sees a run-only or
/// app-mode key on the snapshot type.
fn agent_snapshot_value(mut payload: serde_json::Value) -> serde_json::Value {
    if let Some(object) = payload.as_object_mut() {
        object.remove(BEACON_OUTCOMES_KEY);
        object.remove(AGENT_MODE_KEY);
    }
    payload
}

/// Install the frontend's installed-tier request listener.
///
/// A companion turn that targets an installed application needs that app's agent
/// snapshot (Spec #3345 ST-4), and there is **no command** for it (the host's own
/// scheme handler is the transport). The frontend therefore emits a request event
/// — already granted to the built-in windows (`core:event:allow-emit`) — and this
/// listener answers with the correlated reply. Registering a listener performs no
/// installed-app work (no window is built, no install directory is read).
///
/// Spec #3350 ST-6 retired the parallel outline listener, so this installs the
/// agent listener ONLY: one read transport, one reply shape.
pub fn install_beacon_listener(app: &AppHandle) {
    install_agent_request_listener(app);
}

/// The agent-snapshot-request listener (Spec #3345 ST-4; the RUN branch is Spec
/// #3433 ST-5).
///
/// ONE event, ONE reply shape, ONE correlation — the request's `steps` key selects
/// the leg: ABSENT is the shipped read (byte-identical wire and reply), PRESENT is a
/// run of that ordered list. The declaration is read before either leg, so the run's
/// routing keys come from the manifest on EVERY call (no cached set survives).
fn install_agent_request_listener(app: &AppHandle) {
    let handle = app.clone();
    app.listen(AGENT_REQUEST_EVENT, move |event| {
        let Ok(request) = serde_json::from_str::<AgentRequest>(event.payload()) else {
            return;
        };
        let handle = handle.clone();
        tauri::async_runtime::spawn_blocking(move || {
            // The declaration is HOST-read from the canonical manifest, PER CALL,
            // before and independently of the snapshot leg (Spec #3291 D-12): a
            // closed window still declares, and no cached set survives the call.
            let orders = super::commands_install::app_data_dir(&handle)
                .map(|data_dir| read_installed_order_actions(&data_dir, &request.app_id))
                .unwrap_or_default();
            let leg = match request.steps.as_deref() {
                // The shipped READ leg, unchanged — plus the additive `appMode`
                // key (Spec #3572 ST-1): the accepted payload's declaration is
                // re-validated here and stripped from the snapshot value. Its
                // correlation window is the shipped 2 000 ms `BEACON_TIMEOUT_MS`.
                None => request_agent_snapshot(
                    &handle,
                    &request.app_id,
                    Duration::from_millis(BEACON_TIMEOUT_MS),
                )
                .map(|payload| {
                    let app_mode = read_installed_app_mode(&payload);
                    AgentLeg::snapshot_with_app_mode(agent_snapshot_value(payload), app_mode)
                }),
                // The ACT leg: one run, one correlation, the same uplink — and its
                // OWN correlation window (`BEACON_RUN_TIMEOUT_MS`, below the
                // frontend's 8 s run backstop), with the nonce TTL following it.
                Some(steps) => run_installed_order_steps(
                    &handle,
                    &request.request_id,
                    &request.app_id,
                    steps,
                    &orders,
                    Duration::from_millis(BEACON_RUN_TIMEOUT_MS),
                ),
            };
            let reply = agent_reply(&request.request_id, leg, orders);
            let _ = handle.emit(AGENT_REPLY_EVENT, reply);
        });
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The nonce store is PROCESS-GLOBAL (one store per app — the scheme handler
    /// has no other place to keep it), so the tests that exercise it must not
    /// interleave, and each must start from a known-empty store.
    fn locked_store() -> std::sync::MutexGuard<'static, ()> {
        static LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());
        let guard = LOCK
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        store().lock().expect("not poisoned").clear();
        guard
    }

    fn encode(payload: &str) -> String {
        use base64::engine::general_purpose::STANDARD;
        use base64::Engine as _;
        STANDARD.encode(payload.as_bytes())
    }

    /// An `AppSnapshot`-shaped agent payload, as `agent_seam.js` emits it — the
    /// ONLY payload kind the ingress accepts since Spec #3350 ST-6 retired the
    /// outline body.
    fn agent_snapshot_json(app_id: &str, components: usize) -> String {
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
        serde_json::to_string(&serde_json::json!({ "appId": app_id, "components": components }))
            .expect("serialize")
    }

    // ── 1. The route ────────────────────────────────────────────────────────

    #[test]
    fn the_beacon_path_is_the_reserved_host_path() {
        assert_eq!(BEACON_PATH, "/__fredo/beacon");
        assert_eq!(BEACON_SEGMENT, "__fredo");
        assert_eq!(BEACON_RELATIVE, "beacon");
        assert!(BEACON_PATH.starts_with('/'));
        assert!(BEACON_PATH.ends_with(BEACON_RELATIVE));
    }

    // ── 2. Nonce acceptance / rejection (single-use, bounded, TTL) ───────────

    #[test]
    fn a_valid_unexpired_nonce_accepts_exactly_once() {
        let _guard = locked_store();
        let now = Instant::now();
        let nonce = open_nonce_at(now);
        let body = agent_snapshot_json("qa3350-installed", 3);
        let query = format!("nonce={nonce}&d={}", encode(&body));

        let first = ingest(Some(&query), now);
        assert_eq!(
            first,
            BeaconOutcome::Accepted {
                bytes: body.len(),
                nodes: 3,
                kind: BeaconPayloadKind::AgentSnapshot,
            }
        );

        // Single-use: the SAME nonce never serves twice.
        let second = ingest(Some(&query), now);
        assert_eq!(second, BeaconOutcome::UnknownNonce);
        close_nonce(&nonce);
    }

    #[test]
    fn an_unknown_nonce_is_dropped() {
        let _guard = locked_store();
        let now = Instant::now();
        let query = format!(
            "nonce=nope-not-issued&d={}",
            encode(&agent_snapshot_json("qa3350-installed", 1))
        );
        assert_eq!(ingest(Some(&query), now), BeaconOutcome::UnknownNonce);
    }

    #[test]
    fn an_expired_nonce_is_dropped() {
        let _guard = locked_store();
        let issued = Instant::now();
        let nonce = open_nonce_at(issued);
        let later = issued + Duration::from_millis(BEACON_NONCE_TTL_MS + 1);
        let query = format!(
            "nonce={nonce}&d={}",
            encode(&agent_snapshot_json("qa3350-installed", 1))
        );
        assert_eq!(ingest(Some(&query), later), BeaconOutcome::Expired);
        close_nonce(&nonce);
    }

    /// The nonce TTL follows the correlation that minted it (Fix Plan round 2,
    /// ST-5): a nonce minted for the 6 s act window accepts a beacon at 2 500 ms —
    /// past the read leg's 2 000 ms TTL — and expires at 6 001 ms, while a
    /// read-leg nonce still expires at 2 001 ms. The prune at mint compares each
    /// entry against ITS OWN TTL. Reverting to one global TTL constant reddens
    /// the 2 500 ms acceptance (and the prune survival).
    #[test]
    fn a_nonce_ttl_follows_the_correlation_that_minted_it() {
        let _guard = locked_store();
        let issued = Instant::now();
        let body = agent_snapshot_json("qa3507-run", 1);

        // The ACT leg's nonce (6 s window): accepts at 2 500 ms, past the read
        // leg's 2 000 ms TTL.
        let act_nonce =
            open_nonce_with_ttl_at(issued, Duration::from_millis(BEACON_RUN_TIMEOUT_MS));
        let act_query = format!("nonce={act_nonce}&d={}", encode(&body));
        assert_eq!(
            ingest(Some(&act_query), issued + Duration::from_millis(2_500)),
            BeaconOutcome::Accepted {
                bytes: body.len(),
                nodes: 1,
                kind: BeaconPayloadKind::AgentSnapshot,
            },
            "a nonce minted for the 6 s act window must accept a beacon at 2 500 ms"
        );

        // ...and expires one millisecond past its own window.
        let late_nonce =
            open_nonce_with_ttl_at(issued, Duration::from_millis(BEACON_RUN_TIMEOUT_MS));
        let late_query = format!("nonce={late_nonce}&d={}", encode(&body));
        assert_eq!(
            ingest(
                Some(&late_query),
                issued + Duration::from_millis(BEACON_RUN_TIMEOUT_MS + 1)
            ),
            BeaconOutcome::Expired,
            "a 6 s act-leg nonce expires at 6 001 ms"
        );

        // The READ leg's nonce keeps the default 2 s TTL: still expires at 2 001 ms.
        let read_nonce = open_nonce_at(issued);
        let read_query = format!("nonce={read_nonce}&d={}", encode(&body));
        assert_eq!(
            ingest(
                Some(&read_query),
                issued + Duration::from_millis(BEACON_NONCE_TTL_MS + 1)
            ),
            BeaconOutcome::Expired,
            "the read-leg nonce still expires at 2 001 ms"
        );

        // The PRUNE at mint honours each entry's own TTL: minting a read-leg nonce
        // at 2 500 ms keeps the still-live 6 s entry (one default TTL would evict it).
        let survivor =
            open_nonce_with_ttl_at(issued, Duration::from_millis(BEACON_RUN_TIMEOUT_MS));
        let _ = open_nonce_at(issued + Duration::from_millis(2_500));
        let survivor_query = format!("nonce={survivor}&d={}", encode(&body));
        assert!(
            ingest(Some(&survivor_query), issued + Duration::from_millis(2_500)).accepted(),
            "the 6 s nonce survives a read-leg mint at 2 500 ms — prune reads each entry's own TTL"
        );

        close_nonce(&act_nonce);
        close_nonce(&late_nonce);
        close_nonce(&read_nonce);
        close_nonce(&survivor);
    }

    #[test]
    fn a_beacon_with_no_nonce_is_dropped() {
        let _guard = locked_store();
        let now = Instant::now();
        assert_eq!(ingest(None, now), BeaconOutcome::MissingNonce);
        let query = format!("d={}", encode(&agent_snapshot_json("qa3350-installed", 1)));
        assert_eq!(ingest(Some(&query), now), BeaconOutcome::MissingNonce);
    }

    #[test]
    fn an_oversize_payload_is_refused_never_buffered() {
        let _guard = locked_store();
        let now = Instant::now();
        let nonce = open_nonce_at(now);
        let huge = "A".repeat(BEACON_MAX_BYTES * 2 + 1);
        let query = format!("nonce={nonce}&d={huge}");
        match ingest(Some(&query), now) {
            BeaconOutcome::Oversize { bytes } => assert!(bytes > BEACON_MAX_BYTES),
            other => panic!("an oversize payload must be refused, got {other:?}"),
        }
        // The nonce was NOT consumed by the refused payload.
        let good = format!(
            "nonce={nonce}&d={}",
            encode(&agent_snapshot_json("qa3350-installed", 1))
        );
        assert!(ingest(Some(&good), now).accepted());
        close_nonce(&nonce);
    }

    #[test]
    fn the_store_evicts_oldest_first_and_stays_bounded() {
        let _guard = locked_store();
        let now = Instant::now();
        let mut all = Vec::new();
        for _ in 0..(BEACON_NONCE_STORE_CAP + 5) {
            all.push(open_nonce_at(now));
        }
        assert_eq!(outstanding_nonces(), BEACON_NONCE_STORE_CAP);
        // The five oldest are gone; the newest survive.
        for evicted in &all[..5] {
            let query = format!(
                "nonce={evicted}&d={}",
                encode(&agent_snapshot_json("qa3350-installed", 1))
            );
            assert_eq!(ingest(Some(&query), now), BeaconOutcome::UnknownNonce);
        }
        for survivor in &all[5..] {
            let query = format!(
                "nonce={survivor}&d={}",
                encode(&agent_snapshot_json("qa3350-installed", 1))
            );
            assert!(ingest(Some(&query), now).accepted(), "{survivor} must survive");
        }
    }

    // ── 3. Shape validation + query decoding ─────────────────────────────────

    #[test]
    fn a_malformed_payload_is_refused() {
        let _guard = locked_store();
        let now = Instant::now();
        let nonce = open_nonce_at(now);
        // The last two entries are well-formed JSON that is NOT an agent snapshot:
        // `[1,2,3]` is no object, and `{"nodes":[]}` is the RETIRED outline body
        // (Spec #3350 ST-6) — neither is a payload the ingress classifies.
        for bad in ["not-base64!!", &encode("not json"), &encode("[1,2,3]"), &encode("{\"nodes\":[]}")] {
            let query = format!("nonce={nonce}&d={}", bad.replace('+', "%2B").replace('/', "%2F"));
            let outcome = ingest(Some(&query), now);
            assert!(
                matches!(outcome, BeaconOutcome::Malformed | BeaconOutcome::Oversize { .. }),
                "{bad:?} must be refused, got {outcome:?}"
            );
        }
        close_nonce(&nonce);
    }

    #[test]
    fn a_percent_encoded_payload_round_trips() {
        let _guard = locked_store();
        let now = Instant::now();
        let nonce = open_nonce_at(now);
        let json = agent_snapshot_json("qa3350-installed", 2);
        // The reporter's `encodeURIComponent(base64)` form.
        let b64 = encode(&json);
        let encoded: String = b64
            .chars()
            .map(|c| match c {
                '+' => "%2B".to_string(),
                '/' => "%2F".to_string(),
                '=' => "%3D".to_string(),
                other => other.to_string(),
            })
            .collect();
        let query = format!("nonce={nonce}&d={encoded}");
        assert!(ingest(Some(&query), now).accepted(), "a url-encoded payload must arrive intact");
        close_nonce(&nonce);
    }

    // ── 4. The statement + the projector carrier ─────────────────────────────

    /// The RAW body of `report_agent_statement`'s nonce argument — the text
    /// BETWEEN the single quotes, exactly as the child's JS engine receives it (JS
    /// escapes still in it).
    ///
    /// This is the reader half the round-2 pin lacked: the contract is what the
    /// literal EVALUATES to, not how it is spelled.
    fn nonce_literal_raw_body(statement: &str) -> String {
        let call = format!("window.{HOST_RELAY_GLOBAL}.{HOST_RELAY_REPORT_AGENT}(");
        let open = statement.find(&call).expect("the host-relay reporter call") + call.len();
        assert_eq!(
            statement.as_bytes()[open],
            b'\'',
            "the nonce must sit in a single-quoted JS string literal"
        );
        let suffix = format!("', {BEACON_MAX_NODES})");
        assert!(
            statement.ends_with(&suffix),
            "the call must end exactly `{suffix}`: {statement}"
        );
        statement[open + 1..statement.len() - suffix.len()].to_string()
    }

    /// The JSON text the literal evaluates FROM: the raw body with the JS escapes
    /// removed (`\\` → `\`, `\'` → `'`) — the sibling's technique
    /// (`theme_push.rs`'s statement pins). Feeding this to `serde_json::from_str`
    /// is exactly what the child's `JSON.parse` does at runtime.
    fn nonce_literal_json_text(raw_body: &str) -> String {
        raw_body.replace("\\\\", "\\").replace("\\'", "'")
    }

    /// The host-relay statement surface's Binding Names Block values (Spec #3564):
    /// the global is ST-2's `theme_push.rs` constant imported here, the two method
    /// names are beacon.rs's constants, and both statements build their calls from
    /// them through the ONE escaping rule.
    #[test]
    fn the_host_relay_statement_constants_are_the_binding_names_block_values() {
        assert_eq!(HOST_RELAY_GLOBAL, "__FREDO_HOST_RELAY__");
        assert_eq!(HOST_RELAY_REPORT_AGENT, "reportAgent");
        assert_eq!(HOST_RELAY_RUN_ORDER, "runOrder");
        assert_eq!(REPORT_AGENT_FUNCTION, "__FREDO_REPORT_AGENT__");
        assert_eq!(RUN_ORDER_FUNCTION, "__FREDO_RUN_ORDER__");
        assert_eq!(BEACON_MAX_NODES, 120);
        assert_eq!(RUN_REPORT_MAX_NODES, 24);

        let source = include_str!("beacon.rs");
        let product = source
            .find("#[cfg(test)]")
            .map(|split| &source[..split])
            .unwrap_or(source);
        // The guarded call shapes are built from the constants — never a
        // hand-written relay method name in a statement format string.
        assert!(
            product.contains(
                "window.{HOST_RELAY_GLOBAL} && window.{HOST_RELAY_GLOBAL}.{HOST_RELAY_REPORT_AGENT}({literal}, {BEACON_MAX_NODES})"
            ),
            "the report statement is built from the host-relay constants"
        );
        assert!(
            product.contains(
                "window.{HOST_RELAY_GLOBAL} && window.{HOST_RELAY_GLOBAL}.{HOST_RELAY_RUN_ORDER}({nonce_literal}, {steps_literal}, {max_nodes})"
            ),
            "the run statement is built from the host-relay constants"
        );
        // The product never calls the frame's globals directly — the relay's
        // frame-side listener owns that dispatch (inverted pin, G-526).
        assert!(
            !product.contains("window.{REPORT_AGENT_FUNCTION}("),
            "the report statement must call the host relay, never the frame global"
        );
        assert!(
            !product.contains("window.{RUN_ORDER_FUNCTION}("),
            "the run statement must call the host relay, never the frame global"
        );
        // ONE escaping rule, shared by both statements.
        assert_eq!(
            product.matches("fn js_string_literal(").count(),
            1,
            "one escaping rule for both statements"
        );
        assert!(product.contains("js_string_literal(nonce)"));
        assert!(product.contains("js_string_literal(steps_json)"));
    }

    /// The nonce carrier's CONTRACT: the statement's literal, evaluated, is the
    /// nonce that was minted — and the child decodes it back to exactly that.
    ///
    /// **Mutations that must turn this red:**
    /// - deleting the child-side decode from `agent_seam.js`'s `decodeNonce`
    ///   reddens [`the_agent_seam_decodes_its_nonce_argument`] (the JS half);
    /// - making `report_agent_statement` emit the nonce bare (dropping the JSON
    ///   serialization) reddens the `json_text` assertion below (the Rust half).
    /// The round-2 pin asserted only that the literal *opened with* `'` — a shape a
    /// broken serialization also has — which is why the defect shipped green.
    #[test]
    fn the_report_agent_statement_literal_evaluates_back_to_the_minted_nonce() {
        let nonce = "abc-123";
        let statement = report_agent_statement(nonce).expect("statement");

        // The statement is ONLY the guarded host-relay call: the projector and the
        // agent seam ship in the composed `__fredo/bootstrap.js` response (Spec
        // #3564; the composed-body pin lives in `scheme.rs`), never in the
        // statement.
        assert!(
            !statement.contains(PROJECTOR_GLOBAL),
            "the statement must not ship the projector — the composed bootstrap does: {statement}"
        );
        assert!(
            !statement.contains("simplifyDom"),
            "the statement must not ship the projector source: {statement}"
        );
        // ...and the host-relay reporter is called once, with the node cap, in the
        // shipped shape.
        let call = format!("window.{HOST_RELAY_GLOBAL}.{HOST_RELAY_REPORT_AGENT}('");
        assert_eq!(
            statement.matches(&call).count(),
            1,
            "exactly ONE host-relay reporter call, never a second uplink path"
        );
        // The frame's reporter global is reached THROUGH the relay, never called
        // directly from the statement (inverted pin, G-526).
        let calls_frame_directly =
            |candidate: &str| candidate.contains(&format!("window.{REPORT_AGENT_FUNCTION}("));
        assert!(
            !calls_frame_directly(&statement),
            "the statement must reach the frame through the host relay: {statement}"
        );
        assert!(
            calls_frame_directly(&format!(
                "window.{REPORT_AGENT_FUNCTION}('{nonce}', {BEACON_MAX_NODES});"
            )),
            "the detector reports the superseded direct-call shape (non-vacuity)"
        );

        // THE CONTRACT: the literal's body IS the JSON-quoted nonce, so a reader
        // that JSON-decodes it (the seam's `JSON.parse`) gets the minted nonce
        // back. Shape alone (`starts with a quote`) is what blessed the defect.
        let raw = nonce_literal_raw_body(&statement);
        let json_text = nonce_literal_json_text(&raw);
        assert_eq!(
            serde_json::to_string(nonce).expect("json"),
            json_text,
            "the literal body must be the JSON text of the nonce"
        );
        let decoded: String = serde_json::from_str(&json_text).expect("the literal body is JSON");
        assert_eq!(decoded, nonce, "the literal must evaluate back to the minted nonce");
        // Non-vacuity: the JSON text really is QUOTED, so a carrier that forgot the
        // decode would present `"abc-123"` (with the quotes) — the shipped defect.
        assert!(json_text.starts_with('"') && json_text.ends_with('"'));
        assert_ne!(json_text, nonce, "a quoted carrier must differ from the bare nonce");
    }

    /// The CHILD-SIDE half of the carrier: the shipped `agent_seam.js` must DEFINE
    /// the reporter the statement calls **and decode its argument** in
    /// `decodeNonce`, before the nonce reaches the wire.
    ///
    /// This is a guard against SILENT RE-REMOVAL of the decode — **not** the truth
    /// proof. The truth proof is the round-trip pin above plus the live accepted
    /// uplink (an `installed.beacon.ingress` row with `reason=accepted`): cargo has
    /// no JS runtime, so no Rust assertion can evaluate the child's source.
    ///
    /// Spec #3350 ST-6 moved this pin off the retired `bootstrap.js` reporter and
    /// onto `AGENT_SEAM_SOURCE`'s `decodeNonce` — the surviving child-side decode.
    #[test]
    fn the_agent_seam_decodes_its_nonce_argument() {
        let source = AGENT_SEAM_SOURCE;
        let definition = format!("window.{REPORT_AGENT_FUNCTION} = function");
        assert!(
            source.contains(&definition),
            "agent_seam.js must define {definition}"
        );
        // `decodeNonce` is the ONE place the seam turns the host's JSON-text
        // argument back into the minted nonce.
        let decode_at = source
            .find("function decodeNonce(")
            .unwrap_or_else(|| panic!("agent_seam.js must define decodeNonce"));
        let parse_at = source[decode_at..]
            .find("JSON.parse(nonce)")
            .map(|offset| offset + decode_at)
            .unwrap_or_else(|| {
                panic!(
                    "decodeNonce must JSON.parse its argument (the host `eval`s JSON text, so a \
                     raw carrier presents a nonce the host never minted and every beacon is \
                     rejected `unknown-nonce`)"
                )
            });
        // ...and the reporter CALLS it (a definition nobody calls would satisfy a
        // presence check vacuously), before it puts the nonce on the wire.
        let call_at = source[decode_at..]
            .find("= decodeNonce(nonce)")
            .map(|offset| offset + decode_at)
            .unwrap_or_else(|| panic!("the reporter must call decodeNonce(nonce)"));
        let wire = "image.src";
        let wire_at = source
            .find(wire)
            .unwrap_or_else(|| panic!("the seam must issue the beacon load ({wire})"));
        assert!(
            decode_at < parse_at,
            "the JSON decode must live inside decodeNonce"
        );
        assert!(
            parse_at < call_at && call_at < wire_at,
            "the decode must precede the reporter's wire use (decode {parse_at}, call {call_at}, wire {wire_at})"
        );
        // ...and the bootstrap keeps its own theme entry point (the sibling
        // precedent this carrier shape was copied from) — a drift there would be a
        // second, silent carrier bug in a file this retirement does not touch.
        assert!(
            scheme::BOOTSTRAP_SCRIPT.contains("window.__FREDO_APPLY_THEME__"),
            "bootstrap.js must keep the theme push entry point"
        );
    }

    /// The CHILD-SIDE halves of the RUN carrier that shipped broken once (Fix Plan
    /// round 3, B-2): the step list is **double-encoded** and the run must hand the
    /// reporter the **raw wire nonce**.
    ///
    /// Both defects were silent — no dispatch, no beacon, the host simply timed out —
    /// so each is pinned in BOTH directions: the correct shape present exactly once,
    /// and the defect shape absent.
    ///
    /// This is a guard against SILENT RE-REMOVAL — **not** the truth proof. cargo has
    /// no JS runtime (`the_agent_seam_decodes_its_nonce_argument` says so too); the
    /// truth proof is the executable harness `.opencode/tests/order-run/seam-run-harness.mjs`
    /// (QA-R3-2), which drives this source in a VM and reddens on exactly these two
    /// shapes.
    #[test]
    fn the_agent_seam_decodes_the_step_list_twice_and_reports_the_raw_nonce() {
        let source = AGENT_SEAM_SOURCE;

        // ── B-2(1): the step list is decoded at most TWO passes ────────────────
        let steps_at = source
            .find("function decodeSteps(")
            .unwrap_or_else(|| panic!("agent_seam.js must define decodeSteps"));
        let steps_end = source[steps_at..]
            .find("\n  }\n")
            .map(|offset| offset + steps_at)
            .unwrap_or_else(|| panic!("decodeSteps must close its body"));
        let steps_body = &source[steps_at..steps_end];
        assert_eq!(
            steps_body.matches("pass < 2").count(),
            1,
            "decodeSteps must decode at most TWO passes (the host encodes the step list \
             twice: it is already JSON text when `js_string_literal` serializes it): {steps_body}"
        );
        assert_eq!(
            steps_body.matches("JSON.parse(value)").count(),
            1,
            "the decode must feed its OWN result forward (a single parse yields the array's \
             TEXT, so `steps.length === 0` returns silently): {steps_body}"
        );
        assert!(
            steps_body.contains("\"[object Array]\" ? value : []"),
            "the array test must apply to the DECODED value: {steps_body}"
        );
        // The defect shape: one parse written back over the parameter.
        assert_eq!(
            steps_body.matches("stepsJson = JSON.parse(stepsJson)").count(),
            0,
            "a ONE-pass decode is the shipped defect — it must not come back"
        );

        // ── B-2(2): the report carries the RAW wire nonce ──────────────────────
        assert_eq!(
            source.matches("var wireNonce = nonce;").count(),
            1,
            "the run must keep a distinct RAW-nonce binding"
        );
        assert_eq!(
            source.matches("nonce = decodeNonce(wireNonce);").count(),
            1,
            "the run must VALIDATE a decoded copy, leaving the wire value intact"
        );
        assert_eq!(
            source.matches("reporter(wireNonce,").count(),
            1,
            "the reporter must receive the RAW literal (it owns the ONE decode)"
        );
        // The defect shape: the decoded value handed back to the reporter, whose own
        // decode then fails on a UUID and returns before any beacon is sent.
        assert_eq!(
            source.matches("reporter(nonce,").count(),
            0,
            "an already-decoded nonce is the shipped defect — no beacon can be sent"
        );
    }

    /// The installed-tier carrier and the main-webview projector are the SAME
    /// algorithm: a drift in the caps, the name precedence, or the tag sets
    /// reddens this pin. Both sources are read at compile time.
    #[test]
    fn the_installed_carrier_and_the_main_webview_projector_agree() {
        let main_webview =
            include_str!(concat!(env!("CARGO_MANIFEST_DIR"), "/../../ui/src/shared/app-intelligibility/screenOutline.ts"));

        // The caps.
        assert!(main_webview.contains("SCREEN_OUTLINE_MAX_NODES = 120"));
        assert_eq!(BEACON_MAX_NODES, 120, "the installed carrier's node cap must match");
        assert!(main_webview.contains("SCREEN_OUTLINE_MAX_NAME_CHARS = 120"));
        assert!(OUTLINE_PROJECTOR_SOURCE.contains("MAX_NAME_CHARS = 120"));

        // The name precedence, in order.
        let precedence = ["aria-label", "alt", "title", "placeholder"];
        let main_positions: Vec<usize> = precedence
            .iter()
            .map(|key| main_webview.find(&format!("attribute('{key}')")).expect("main precedence"))
            .collect();
        assert!(main_positions.windows(2).all(|pair| pair[0] < pair[1]));
        let source_positions: Vec<usize> = precedence
            .iter()
            .map(|key| OUTLINE_PROJECTOR_SOURCE.find(key).unwrap_or_else(|| panic!("{key} in carrier")))
            .collect();
        assert!(source_positions.windows(2).all(|pair| pair[0] < pair[1]));

        // Both skip hidden subtrees and project interactive/named nodes only.
        for token in ["aria-hidden", "simplifyDom", "truncated"] {
            assert!(main_webview.contains(token), "main carrier lost {token}");
            assert!(OUTLINE_PROJECTOR_SOURCE.contains(token), "installed carrier lost {token}");
        }
    }

    // ── 5. The ingesr receipt ────────────────────────────────────────────────

    #[test]
    fn the_ingress_span_names_itself_and_carries_the_typed_reason() {
        let record = ingress_span_record(&BeaconIngressSpan {
            reason: "oversize".to_string(),
            accepted: false,
            payload_bytes: 40_000,
            nonce_age_ms: 5,
            app_id: Some("qa3244-untaught".to_string()),
            kind: None,
        });
        assert_eq!(record.span_name, BEACON_INGRESS_SPAN_NAME);
        assert_eq!(record.span_name, "installed.beacon.ingress");
        assert_eq!(record.status_code, "ERROR");
        assert_eq!(record.status_message.as_deref(), Some("oversize"));
        assert_eq!(record.session_id, "qa3244-untaught");
        let stored: serde_json::Value =
            serde_json::from_str(record.attributes_json.as_deref().expect("attrs")).expect("json");
        assert_eq!(stored["reason"], serde_json::json!("oversize"));
        assert_eq!(stored["accepted"], serde_json::json!(false));
        assert_eq!(stored["payloadBytes"], serde_json::json!(40_000));
    }

    #[test]
    fn an_accepted_ingress_records_ok_and_the_payload_size() {
        let facts = outcome_facts(
            &BeaconOutcome::Accepted {
                bytes: 8192,
                nodes: 42,
                kind: BeaconPayloadKind::AgentSnapshot,
            },
            3,
        );
        assert_eq!(facts.reason, "accepted");
        assert!(facts.accepted);
        assert_eq!(facts.payload_bytes, 8192);
        let record = ingress_span_record(&facts);
        assert_eq!(record.status_code, "OK");
        assert!(record.status_message.is_none());
    }

    #[test]
    fn every_outcome_maps_to_the_plans_reason_string() {
        assert_eq!(
            BeaconOutcome::Accepted {
                bytes: 0,
                nodes: 0,
                kind: BeaconPayloadKind::AgentSnapshot,
            }
            .reason(),
            "accepted"
        );
        assert_eq!(BeaconOutcome::Oversize { bytes: 1 }.reason(), "oversize");
        assert_eq!(BeaconOutcome::MissingNonce.reason(), "missing-nonce");
        assert_eq!(BeaconOutcome::UnknownNonce.reason(), "unknown-nonce");
        assert_eq!(BeaconOutcome::Expired.reason(), "expired");
        assert_eq!(BeaconOutcome::Malformed.reason(), "malformed");
        assert_eq!(BeaconOutcome::ChunkIncomplete.reason(), "chunk-incomplete");
        assert_eq!(BeaconFailure::Timeout.reason(), "timeout");
        assert_eq!(BeaconFailure::NotOpen.reason(), "not-open");
        // The run carrier's two typed failures (Spec #3433 ST-5) — a read leg's
        // vocabulary is untouched: these are reachable only from a run report.
        assert_eq!(
            BeaconFailure::Oversize { bytes: 1 }.reason(),
            "oversize"
        );
        assert_eq!(
            BeaconFailure::InvalidReport("x".to_string()).reason(),
            "invalid-report"
        );
    }

    // ── 6. The agent-snapshot read (Spec #3345 ST-4) ─────────────────────────

    /// The QA's installed-leg predicate: an accepted agent-snapshot ingress
    /// carries `kind = "agent-snapshot"` and `status_code = "OK"`.
    #[test]
    fn an_agent_snapshot_payload_is_accepted_and_names_its_kind() {
        let _guard = locked_store();
        let now = Instant::now();
        let nonce = open_nonce_at(now);
        let body = agent_snapshot_json("qa3345-installed", 2);
        let query = format!("nonce={nonce}&d={}", encode(&body));

        let outcome = ingest(Some(&query), now);
        assert_eq!(
            outcome,
            BeaconOutcome::Accepted {
                bytes: body.len(),
                nodes: 2,
                kind: BeaconPayloadKind::AgentSnapshot,
            }
        );

        let facts = outcome_facts(&outcome, 4);
        assert_eq!(facts.kind.as_deref(), Some("agent-snapshot"));
        let record = ingress_span_record(&facts);
        assert_eq!(record.span_name, BEACON_INGRESS_SPAN_NAME);
        assert_eq!(record.status_code, "OK");
        let stored: serde_json::Value =
            serde_json::from_str(record.attributes_json.as_deref().expect("attrs")).expect("json");
        assert_eq!(stored["kind"], serde_json::json!("agent-snapshot"));
        assert_eq!(stored["reason"], serde_json::json!("accepted"));
        assert_eq!(stored["accepted"], serde_json::json!(true));
        close_nonce(&nonce);
    }

    /// There is exactly ONE recognised payload shape (Spec #3350 ST-6 retired the
    /// outline body), and a body that is not an agent snapshot is refused.
    #[test]
    fn a_foreign_body_is_malformed() {
        let snapshot = serde_json::json!({ "appId": "x", "components": [] });
        assert!(agent_snapshot_component_count(&snapshot).is_some());
        assert_eq!(
            classify_payload(&snapshot),
            Some((BeaconPayloadKind::AgentSnapshot, 0))
        );

        // The RETIRED outline body is no longer a payload (the ingress classifies
        // one kind), and a body with neither shape is refused.
        let retired_outline = serde_json::json!({ "nodes": [], "truncated": false });
        assert!(agent_snapshot_component_count(&retired_outline).is_none());
        assert_eq!(classify_payload(&retired_outline), None);
        assert_eq!(classify_payload(&serde_json::json!([1, 2, 3])), None);
        assert_eq!(
            classify_payload(&serde_json::json!({ "components": [] })),
            None,
            "an agent snapshot with no appId must not classify"
        );
        assert_eq!(
            classify_payload(&serde_json::json!({ "appId": "", "components": [] })),
            None,
            "an agent snapshot with an EMPTY appId must not classify"
        );
        assert_eq!(
            classify_payload(&serde_json::json!({ "appId": "x", "components": {} })),
            None,
            "components must be an array"
        );
    }

    /// The agent statement is ONE guarded host-relay `reportAgent` call with the
    /// nonce literal and the node cap; it ships neither the projector nor the
    /// seam — both live in the composed `__fredo/bootstrap.js` response (Spec
    /// #3564; the composed-body pin is ST-1's in `scheme.rs`).
    #[test]
    fn the_report_agent_statement_calls_the_host_relay_once_with_the_literal_nonce() {
        let nonce = "abc-123";
        let statement = report_agent_statement(nonce).expect("statement");

        let guard = format!("window.{HOST_RELAY_GLOBAL} && ");
        let call = format!("window.{HOST_RELAY_GLOBAL}.{HOST_RELAY_REPORT_AGENT}('");
        let prefix = format!("{guard}window.{HOST_RELAY_GLOBAL}.{HOST_RELAY_REPORT_AGENT}(");
        assert!(
            statement.starts_with(&prefix),
            "the statement is the guarded host-relay reportAgent call: {statement}"
        );
        assert!(
            statement.ends_with(')'),
            "the call closes with its paren: {statement}"
        );

        // Exactly ONE host-relay reporter call, with the node cap. The token
        // includes the opening quote of the nonce literal, so a doc-comment mention
        // of the method name can never be mistaken for the call.
        assert_eq!(
            statement.matches(&call).count(),
            1,
            "exactly ONE host-relay reporter call, never a second uplink path"
        );
        // The guard and the call read the ONE relay global — an absent relay is a
        // no-op, never a TypeError.
        assert_eq!(
            statement
                .matches(&format!("window.{HOST_RELAY_GLOBAL}"))
                .count(),
            2,
            "the guard and the call read the one relay global: {statement}"
        );

        // The frame's reporter global is reached THROUGH the relay, never called
        // directly from the statement (inverted pin, G-526).
        let calls_frame_directly =
            |candidate: &str| candidate.contains(&format!("window.{REPORT_AGENT_FUNCTION}("));
        assert!(
            !calls_frame_directly(&statement),
            "the statement must reach the frame through the host relay: {statement}"
        );
        assert!(
            calls_frame_directly(&format!(
                "window.{REPORT_AGENT_FUNCTION}('{nonce}', {BEACON_MAX_NODES});"
            )),
            "the detector reports the superseded direct-call shape (non-vacuity)"
        );
        // The projector and the agent seam are NOT in the statement — the composed
        // bootstrap serves them (Spec #3564).
        assert!(
            !statement.contains(OUTLINE_PROJECTOR_SOURCE),
            "the statement must not carry the projector source"
        );
        assert!(
            !statement.contains(AGENT_SEAM_SOURCE),
            "the statement must not carry the agent seam source"
        );

        // The nonce carrier's contract, through the SHARED literal rule.
        let call_at = statement.find(&call).expect("call") + call.len();
        let suffix = format!("', {BEACON_MAX_NODES})");
        assert!(statement.ends_with(&suffix), "the call must end `{suffix}`: {statement}");
        let raw = &statement[call_at..statement.len() - suffix.len()];
        let json_text = nonce_literal_json_text(raw);
        let decoded: String = serde_json::from_str(&json_text).expect("literal body is JSON");
        assert_eq!(decoded, nonce, "the agent literal must evaluate back to the nonce");
    }

    /// The seam is host-authored, carries no framework/API transport, and takes
    /// the SAME `/__fredo/beacon` uplink the shared projector serves.
    #[test]
    fn the_agent_seam_reuses_the_projector_and_takes_the_beacon_uplink() {
        assert!(AGENT_SEAM_SOURCE.contains(PROJECTOR_GLOBAL));
        assert!(AGENT_SEAM_SOURCE.contains("/__fredo/beacon"));
        assert!(AGENT_SEAM_SOURCE.contains("new Image()"));
        assert!(AGENT_SEAM_SOURCE.contains("__fredo-config"), "the seam reads appId from the config block");
        // No alternate transports and no framework.
        assert!(!AGENT_SEAM_SOURCE.contains("@tauri-apps/api"));
        assert!(!AGENT_SEAM_SOURCE.contains("fetch("));
        assert!(!AGENT_SEAM_SOURCE.contains("XMLHttpRequest"));
        assert!(!AGENT_SEAM_SOURCE.contains("import("));
    }

    /// The argument-vector/escape contract is now SHARED: `js_string_literal`
    /// escapes a hostile value for BOTH statements (a drift here would silently
    /// break the agent carrier too).
    #[test]
    fn a_hostile_nonce_cannot_escape_the_agent_string_literal() {
        let nonce = "a'\\\u{2028}</script>\"b";
        let statement = report_agent_statement(nonce).expect("statement");
        let call = format!("window.{HOST_RELAY_GLOBAL}.{HOST_RELAY_REPORT_AGENT}('");
        let open = statement.find(&call).expect("call") + call.len();
        let suffix = format!("', {BEACON_MAX_NODES})");
        let raw = &statement[open..statement.len() - suffix.len()];
        let characters: Vec<char> = raw.chars().collect();
        for (index, character) in characters.iter().enumerate() {
            if *character != '\'' {
                continue;
            }
            assert!(
                index > 0 && characters[index - 1] == '\\',
                "an unescaped quote at char {index} could close the agent literal: {statement}"
            );
        }
        let decoded: String =
            serde_json::from_str(&nonce_literal_json_text(raw)).expect("still valid JSON");
        assert_eq!(decoded, nonce, "the hostile value round-trips byte-exactly");
    }

    // ── 7. The declared order surface on the reply (Spec #3291, ST-2) ───────

    const ORDER_APP_ID: &str = "qa3291-installed";

    /// One valid declaration row, in the manifest's own wire shape.
    fn order_row() -> serde_json::Value {
        serde_json::json!({
            "id": "notes.create",
            "label": "Create note",
            "description": "Create a note with the given text.",
            "risk": "changing",
            "undoable": true,
            "args": [{ "name": "text", "type": "string", "required": true }]
        })
    }

    /// A canonical `manifestVersion: 2` manifest; `order_actions` omits the key
    /// when `None` and writes the DECLARED ARRAY when `Some` (so the two
    /// producer shapes — absent and `[]` — are both expressible).
    fn v2_manifest(order_actions: Option<serde_json::Value>) -> serde_json::Value {
        let mut capabilities = serde_json::json!({ "version": 1 });
        if let Some(rows) = order_actions {
            capabilities["orderActions"] = rows;
        }
        serde_json::json!({
            "manifestVersion": 2,
            "id": ORDER_APP_ID,
            "displayName": "QA 3291",
            "version": "1.0.0",
            "engines": { "fredo": ">=0.1.0" },
            "entry": { "document": "index.html", "module": "main.js" },
            "capabilities": capabilities
        })
    }

    /// An install root holding `<id>/manifest.json` — the canonical copy the host
    /// re-reads per call. Returns the app-data dir (the tempdir keeps it alive).
    fn install_root_with(manifest: &serde_json::Value) -> tempfile::TempDir {
        let data_dir = tempfile::tempdir().expect("tempdir");
        let app_dir = data_dir.path().join("installed-apps").join(ORDER_APP_ID);
        std::fs::create_dir_all(&app_dir).expect("mkdir");
        std::fs::write(
            app_dir.join("manifest.json"),
            serde_json::to_vec_pretty(manifest).expect("serialize manifest"),
        )
        .expect("write manifest");
        data_dir
    }

    /// Rewrite the canonical manifest of an existing install root.
    fn rewrite_manifest(data_dir: &std::path::Path, manifest: &serde_json::Value) {
        let app_dir = data_dir.join("installed-apps").join(ORDER_APP_ID);
        std::fs::write(
            app_dir.join("manifest.json"),
            serde_json::to_vec_pretty(manifest).expect("serialize manifest"),
        )
        .expect("rewrite manifest");
    }

    /// A snapshot the seam would have delivered, for the success leg.
    fn delivered_snapshot() -> serde_json::Value {
        serde_json::json!({ "appId": ORDER_APP_ID, "components": [] })
    }

    /// F-4 (a)/(b)/(c): the absent-key rule, proven on the SERIALIZED payload —
    /// an absent declared list and a declared-empty list both serialize as NO
    /// `orders` key, and a present list serializes its exact record shape.
    #[test]
    fn the_orders_key_is_absent_when_nothing_is_declared() {
        // (a) the manifest omits `capabilities.orderActions`.
        let absent = install_root_with(&v2_manifest(None));
        let orders = read_installed_order_actions(absent.path(), ORDER_APP_ID);
        assert!(orders.is_empty(), "an absent key declares nothing");
        let wire = serde_json::to_string(&agent_reply(
            "req-a",
            Ok(AgentLeg::snapshot_with_app_mode(delivered_snapshot(), None)),
            orders,
        ))
            .expect("serialize");
        assert!(
            !wire.contains("\"orders\""),
            "an absent declaration set must serialize as NO orders key: {wire}"
        );

        // (b) the manifest DECLARES the empty list — `Some(vec![])` on the
        // producer side — and the wire shape is IDENTICAL.
        let declared_empty = install_root_with(&v2_manifest(Some(serde_json::json!([]))));
        let orders = read_installed_order_actions(declared_empty.path(), ORDER_APP_ID);
        assert!(orders.is_empty(), "a declared-empty list is zero actions");
        let wire = serde_json::to_string(&agent_reply(
            "req-b",
            Ok(AgentLeg::snapshot_with_app_mode(delivered_snapshot(), None)),
            orders,
        ))
            .expect("serialize");
        assert!(
            !wire.contains("\"orders\""),
            "a DECLARED EMPTY set must also serialize as NO orders key: {wire}"
        );
    }

    /// F-4 (c): a present declaration serializes exactly one record with the record
    /// key set (no routing field), camelCase, `consequence` omitted when unset.
    #[test]
    fn a_declared_order_surface_serializes_its_records() {
        let data_dir = install_root_with(&v2_manifest(Some(serde_json::json!([order_row()]))));
        let orders = read_installed_order_actions(data_dir.path(), ORDER_APP_ID);
        assert_eq!(orders.len(), 1, "one declared row is read");
        let wire = serde_json::to_string(&agent_reply(
            "req-c",
            Ok(AgentLeg::snapshot_with_app_mode(delivered_snapshot(), None)),
            orders,
        ))
            .expect("serialize");
        let reply: serde_json::Value = serde_json::from_str(&wire).expect("the reply parses");
        let records = reply["orders"].as_array().expect("orders is an array");
        assert_eq!(records.len(), 1);
        let record = records[0].as_object().expect("a record object");
        let mut keys: Vec<&str> = record.keys().map(String::as_str).collect();
        keys.sort_unstable();
        assert_eq!(keys, ["args", "description", "id", "label", "risk", "undoable"]);
        assert_eq!(
            record.get("capability"),
            None,
            "a declaration carries no routing field (D-10)"
        );
        assert_eq!(record["risk"], serde_json::json!("changing"));
    }

    /// F-4 (d): a reply whose snapshot leg FAILED still carries the declaration —
    /// the declaration is host-read from the manifest, not from the document.
    #[test]
    fn a_failed_snapshot_leg_still_carries_the_declaration() {
        let data_dir = install_root_with(&v2_manifest(Some(serde_json::json!([order_row()]))));
        let orders = read_installed_order_actions(data_dir.path(), ORDER_APP_ID);
        let reply = agent_reply("req-d", Err(BeaconFailure::NotOpen), orders);
        assert!(!reply.ok);
        assert!(reply.snapshot.is_none(), "a failed leg carries no snapshot");
        assert_eq!(reply.reason.as_deref(), Some("not-open"));
        assert_eq!(
            reply.orders.as_ref().map(Vec::len),
            Some(1),
            "a closed window can still declare"
        );
    }

    /// F-4 edge: the read has NO cache — a manifest rewritten on disk is observed
    /// on the next call.
    #[test]
    fn the_declaration_read_is_per_call() {
        let data_dir = install_root_with(&v2_manifest(None));
        assert!(
            read_installed_order_actions(data_dir.path(), ORDER_APP_ID).is_empty(),
            "nothing is declared yet"
        );

        rewrite_manifest(
            data_dir.path(),
            &v2_manifest(Some(serde_json::json!([order_row()]))),
        );
        assert_eq!(
            read_installed_order_actions(data_dir.path(), ORDER_APP_ID).len(),
            1,
            "the NEW declaration is read on the next call — no cached set survives"
        );
    }

    /// An unreadable install declares nothing: the reply falls back to the absent
    /// key rather than an optimistic or partial set.
    #[test]
    fn an_unreadable_manifest_declares_nothing_on_the_reply() {
        let data_dir = tempfile::tempdir().expect("tempdir");
        let orders = read_installed_order_actions(data_dir.path(), ORDER_APP_ID);
        assert!(orders.is_empty());
        let wire = serde_json::to_string(&agent_reply(
            "req-e",
            Ok(AgentLeg::snapshot_with_app_mode(delivered_snapshot(), None)),
            orders,
        ))
            .expect("serialize");
        assert!(!wire.contains("\"orders\""));
    }

    // ── 8. The run carrier (Spec #3433 ST-5) ────────────────────────────────

    /// `manifestVersion: 3` — the version the routing key is legal at (ST-1).
    fn v3_manifest(order_actions: serde_json::Value) -> serde_json::Value {
        let mut manifest = v2_manifest(Some(order_actions));
        manifest["manifestVersion"] = serde_json::json!(3);
        manifest
    }

    /// A declared row that names a host action (the capability-bearing shape).
    fn routed_order_row(id: &str) -> serde_json::Value {
        let mut row = order_row();
        row["id"] = serde_json::json!(id);
        row["hostAction"] = serde_json::json!("application_data_write");
        row
    }

    /// A declared row that names NO host action (the app-local shape).
    fn local_order_row(id: &str) -> serde_json::Value {
        let mut row = order_row();
        row["id"] = serde_json::json!(id);
        row["label"] = serde_json::json!("Focus the editor");
        row
    }

    /// One requested step — `{ actionId, args }`, and NO routing key anywhere.
    fn requested_step(action_id: &str) -> RequestedOrderStep {
        RequestedOrderStep {
            action_id: action_id.to_string(),
            args: BTreeMap::new(),
        }
    }

    /// Evaluate ONE `js_string_literal` body exactly as the child's JS engine does:
    /// drop the surrounding quotes, undo the two JS escapes, then `JSON.parse` the
    /// result. This is the reader that makes a round-trip claim checkable rather
    /// than spellable.
    fn eval_js_string_literal(literal: &str) -> String {
        let inner = literal
            .strip_prefix('\'')
            .and_then(|rest| rest.strip_suffix('\''))
            .expect("a single-quoted JS string literal");
        serde_json::from_str(&nonce_literal_json_text(inner)).expect("the body is JSON text")
    }

    /// F-18's bounds, read from the constants themselves: the run reuses the shipped
    /// ingress verbatim and adds ONE projection bound beside it.
    #[test]
    fn the_beacon_bounds_are_the_planned_values() {
        assert_eq!(BEACON_MAX_BYTES, 16 * 1024);
        assert_eq!(BEACON_MAX_BYTES, 16384);
        // The READ leg's shipped 2 000 ms contract — the nonce's default TTL too.
        assert_eq!(BEACON_NONCE_TTL_MS, 2_000);
        assert_eq!(BEACON_TIMEOUT_MS, 2_000);
        assert_eq!(BEACON_NONCE_TTL_MS, BEACON_TIMEOUT_MS);
        // The ACT leg's own correlation window: longer than the read leg (a cold
        // editor preview rebuild outlasts 2 s) and BELOW the frontend's run
        // backstop `INSTALLED_ORDER_RUN_TIMEOUT_MS = 8000`
        // (`apps/ui/src/shared/app-agent/index.ts`), so the host always settles
        // first with a typed reason.
        assert_eq!(BEACON_RUN_TIMEOUT_MS, 6_000);
        assert!(BEACON_RUN_TIMEOUT_MS < 8_000);
        assert!(BEACON_RUN_TIMEOUT_MS > BEACON_TIMEOUT_MS);
        assert_eq!(BEACON_NONCE_STORE_CAP, 64);
        assert_eq!(BEACON_MAX_NODES, 120);
        // The run leg's ONE addition, beside the shipped bounds.
        assert_eq!(RUN_REPORT_MAX_NODES, 24);
        assert_eq!(BEACON_OUTCOMES_KEY, "outcomes");
        assert_eq!(ORDER_STEP_EVENT, "fredo-order-step");
        assert_eq!(RUN_ORDER_FUNCTION, "__FREDO_RUN_ORDER__");
        assert_eq!(STEP_MODE_INVOKE, "invoke");
        assert_eq!(STEP_MODE_LOCAL, "local");
        assert_eq!(STEP_SOURCE, "agent");
        assert_eq!(
            ORDER_STEP_OUTCOMES,
            ["performed", "unchanged", "failed", "refused"]
        );
    }

    /// F-18 (first half; re-pointed at the host relay by Spec #3564 ST-3): the run
    /// statement is ONE guarded host-relay `runOrder` call carrying the nonce
    /// literal, the steps literal and the node bound; it ships neither the
    /// projector nor the seam (the composed `__fredo/bootstrap.js` response does —
    /// the composed-body pin is ST-1's in `scheme.rs`). BOTH payload arguments sit
    /// at a JS string position through the read leg's own literal rule.
    #[test]
    fn the_run_order_statement_calls_the_host_relay_once_with_both_literals() {
        let nonce = "run-nonce";
        let steps_json = "[{\"actionId\":\"notes.create\"}]";
        let statement =
            run_order_statement(nonce, steps_json, RUN_REPORT_MAX_NODES).expect("statement");

        let guard = format!("window.{HOST_RELAY_GLOBAL} && ");
        let call = format!("window.{HOST_RELAY_GLOBAL}.{HOST_RELAY_RUN_ORDER}(");
        let prefix = format!("{guard}{call}");
        assert!(
            statement.starts_with(&prefix),
            "the statement is the guarded host-relay runOrder call: {statement}"
        );
        assert!(
            statement.ends_with(')'),
            "the call closes with its paren: {statement}"
        );

        // Exactly ONE host-relay run call.
        assert_eq!(
            statement.matches(&call).count(),
            1,
            "exactly ONE host-relay run call, never a second uplink path"
        );
        // The guard and the call read the ONE relay global.
        assert_eq!(
            statement
                .matches(&format!("window.{HOST_RELAY_GLOBAL}"))
                .count(),
            2,
            "the guard and the call read the one relay global: {statement}"
        );

        // The frame's run global is reached THROUGH the relay, never called
        // directly from the statement (inverted pin, G-526).
        let calls_frame_directly =
            |candidate: &str| candidate.contains(&format!("window.{RUN_ORDER_FUNCTION}("));
        assert!(
            !calls_frame_directly(&statement),
            "the statement must reach the frame through the host relay: {statement}"
        );
        assert!(
            calls_frame_directly(&format!(
                "window.{RUN_ORDER_FUNCTION}('{nonce}', '{steps_json}', {RUN_REPORT_MAX_NODES});"
            )),
            "the detector reports the superseded direct-call shape (non-vacuity)"
        );
        // The projector and the agent seam are NOT in the statement.
        assert!(
            !statement.contains(OUTLINE_PROJECTOR_SOURCE),
            "the statement must not carry the projector source"
        );
        assert!(
            !statement.contains(AGENT_SEAM_SOURCE),
            "the statement must not carry the agent seam source"
        );

        // BOTH arguments are literals produced by the SAME escaping rule.
        let nonce_literal = js_string_literal(nonce).expect("nonce literal");
        let steps_literal = js_string_literal(steps_json).expect("steps literal");
        assert!(
            statement.contains(&nonce_literal),
            "the nonce is a string-position literal, never raw source"
        );
        assert!(
            statement.contains(&steps_literal),
            "the step list is a string-position literal, never raw source"
        );
        let tail = format!("{nonce_literal}, {steps_literal}, {RUN_REPORT_MAX_NODES})");
        assert!(
            statement.ends_with(&tail),
            "the call's argument order is (nonce, steps, maxNodes): {statement}"
        );
        // ...and each literal evaluates back to its exact value.
        assert_eq!(eval_js_string_literal(&nonce_literal), nonce);
        assert_eq!(eval_js_string_literal(&steps_literal), steps_json);
    }

    /// F-18 (hostile half): a step label/argument carrying a quote, a backslash, a
    /// newline and `</script>` round-trips INTACT. The forbidden shape is the value
    /// concatenated RAW into source — which this pin reddens, because a raw value is
    /// not the literal `js_string_literal` produces.
    #[test]
    fn a_hostile_step_list_cannot_escape_the_run_statement_literal() {
        let hostile = "notes.create', \\ , \n</script><script>alert(1)</script>\"";
        let steps = serde_json::json!([{
            "runId": "r'1", "index": 0, "actionId": "notes.create", "mode": "invoke",
            "hostAction": "application_data_write", "source": "agent",
            "args": { "text": hostile },
        }]);
        let steps_json = serde_json::to_string(&steps).expect("serialize");
        let statement =
            run_order_statement("n'once", &steps_json, RUN_REPORT_MAX_NODES).expect("statement");

        let steps_literal = js_string_literal(&steps_json).expect("steps literal");
        let nonce_literal = js_string_literal("n'once").expect("nonce literal");
        assert!(
            statement.contains(&steps_literal),
            "the hostile list sits at a STRING position: {statement}"
        );
        assert!(statement.contains(&nonce_literal));
        assert_eq!(
            statement
                .matches(&format!("window.{HOST_RELAY_GLOBAL}.{HOST_RELAY_RUN_ORDER}('"))
                .count(),
            1,
            "exactly ONE host-relay run call"
        );
        // The frame's run global is never called directly from the statement.
        assert!(
            !statement.contains(&format!("window.{RUN_ORDER_FUNCTION}(")),
            "the hostile statement still reaches the frame through the host relay"
        );
        assert!(statement.ends_with(&format!(", {RUN_REPORT_MAX_NODES})")));

        // The round trip is byte-exact, and the hostile text survives it.
        let decoded = eval_js_string_literal(&steps_literal);
        assert_eq!(decoded, steps_json);
        let parsed: serde_json::Value = serde_json::from_str(&decoded).expect("parses");
        assert_eq!(parsed[0]["args"]["text"], serde_json::json!(hostile));
        assert_eq!(eval_js_string_literal(&nonce_literal), "n'once");
        // Every quote inside the literal body is ESCAPED, so it can never close the
        // literal early and land the value in a source position.
        let body = steps_literal
            .strip_prefix('\'')
            .and_then(|rest| rest.strip_suffix('\''))
            .expect("literal");
        let characters: Vec<char> = body.chars().collect();
        for (index, character) in characters.iter().enumerate() {
            if *character != '\'' {
                continue;
            }
            assert!(
                index > 0 && characters[index - 1] == '\\',
                "an unescaped quote at char {index} could close the run literal"
            );
        }
    }

    /// F-18 (the body half): a body carrying `outcomes` is the SAME accepted kind —
    /// `components` is still required, so a body with `outcomes` and no `components`
    /// is `malformed` and `classify_payload` gains no second arm.
    #[test]
    fn an_outcomes_key_rides_the_one_accepted_payload_kind() {
        let _guard = locked_store();
        let now = Instant::now();
        let nonce = open_nonce_at(now);
        let body = serde_json::json!({
            "appId": "qa3433-notes",
            "components": [{ "ref": "a", "component": "button", "label": "A", "value": "", "actions": [] }],
            "outcomes": [{ "index": 0, "actionId": "notes.create", "status": "performed" }],
        });
        let text = serde_json::to_string(&body).expect("serialize");
        let query = format!("nonce={nonce}&d={}", encode(&text));
        assert_eq!(
            ingest(Some(&query), now),
            BeaconOutcome::Accepted {
                bytes: text.len(),
                nodes: 1,
                kind: BeaconPayloadKind::AgentSnapshot,
            },
            "the run report is accepted by the ONE payload kind — the outcomes key adds none"
        );

        // The key alone is NOT a payload: `components` is still required.
        let outcomes_only = serde_json::json!({
            "appId": "qa3433-notes",
            "outcomes": [{ "index": 0, "actionId": "notes.create", "status": "performed" }],
        });
        assert_eq!(
            classify_payload(&outcomes_only),
            None,
            "a body with `outcomes` but no `components` is not a payload — no second arm"
        );
        let nonce = open_nonce_at(now);
        let text = serde_json::to_string(&outcomes_only).expect("serialize");
        let query = format!("nonce={nonce}&d={}", encode(&text));
        assert_eq!(ingest(Some(&query), now), BeaconOutcome::Malformed);
    }

    /// F-18 (the projection half): the report projects to `RUN_REPORT_MAX_NODES` and
    /// the reply STATES the bound; the outcomes are never truncated to it.
    #[test]
    fn the_run_report_states_its_node_bound_and_never_truncates_outcomes() {
        let statement = run_order_statement("n", "[]", RUN_REPORT_MAX_NODES).expect("statement");
        assert!(
            statement.ends_with(&format!(", {RUN_REPORT_MAX_NODES})")),
            "the statement hands the host relay the node bound explicitly"
        );

        // More outcomes than the NODE bound: every entry survives the read.
        let instructions: Vec<InstalledOrderStepInstruction> = (0..(RUN_REPORT_MAX_NODES + 4))
            .map(|index| InstalledOrderStepInstruction {
                run_id: "r".to_string(),
                index,
                action_id: format!("notes.step{index}"),
                mode: STEP_MODE_LOCAL,
                host_action: None,
                source: STEP_SOURCE,
                args: BTreeMap::new(),
            })
            .collect();
        let entries: Vec<serde_json::Value> = instructions
            .iter()
            .map(|instruction| {
                serde_json::json!({
                    "index": instruction.index,
                    "actionId": instruction.action_id,
                    "status": "unchanged",
                })
            })
            .collect();
        let payload = serde_json::json!({
            "appId": "x",
            "components": [],
            BEACON_OUTCOMES_KEY: entries,
        });
        let outcomes = read_order_step_outcomes(&payload, &instructions).expect("read");
        assert_eq!(
            outcomes.len(),
            RUN_REPORT_MAX_NODES + 4,
            "every reported outcome survives — the node bound never truncates them"
        );

        // The reply carries the bound, and the snapshot stays AppSnapshot-shaped.
        let leg = AgentLeg {
            snapshot: Some(agent_snapshot_value(payload)),
            snapshot_bound: Some(RUN_REPORT_MAX_NODES),
            outcomes,
            app_mode: None,
        };
        let reply = agent_reply("req-run", Ok(leg), Vec::new());
        let wire = serde_json::to_string(&reply).expect("serialize");
        let value: serde_json::Value = serde_json::from_str(&wire).expect("parses");
        assert_eq!(value["snapshotBound"], serde_json::json!(24));
        assert_eq!(
            value[BEACON_OUTCOMES_KEY].as_array().map(Vec::len),
            Some(RUN_REPORT_MAX_NODES + 4),
            "the reply carries EVERY outcome"
        );
        assert!(
            value["snapshot"].get(BEACON_OUTCOMES_KEY).is_none(),
            "the snapshot stays AppSnapshot-shaped — the outcomes travel under their own key"
        );
    }

    /// F-18 (edge): an `outcomes` index the run never had is REFUSED and NAMED.
    #[test]
    fn an_outcome_for_an_index_the_run_never_had_is_refused_by_name() {
        let instructions = vec![InstalledOrderStepInstruction {
            run_id: "r".to_string(),
            index: 0,
            action_id: "notes.create".to_string(),
            mode: STEP_MODE_INVOKE,
            host_action: Some("application_data_write".to_string()),
            source: STEP_SOURCE,
            args: BTreeMap::new(),
        }];
        let payload = serde_json::json!({
            "appId": "x",
            "components": [],
            BEACON_OUTCOMES_KEY: [{ "index": 7, "actionId": "notes.create", "status": "performed" }],
        });
        let failure = read_order_step_outcomes(&payload, &instructions).expect_err("refused");
        assert_eq!(failure.reason(), "invalid-report");
        let detail = failure.detail().expect("named");
        assert!(
            detail.contains("index 7") && detail.contains("1 step(s)"),
            "the failure NAMES the offender and the population: {detail}"
        );

        // The reply's reason keeps the TOKEN first and the naming after it, so a
        // consumer can match the token by prefix while the record names the offender.
        let reply = agent_reply("req-bad", Err(failure), Vec::new());
        let reason = reply.reason.as_deref().expect("reason");
        assert!(reason.starts_with("invalid-report: "), "token first: {reason}");
        assert!(reason.contains("index 7"), "and the offender named: {reason}");
        assert!(reply.outcomes.is_none(), "a refused report is never a success");
    }

    /// A report whose entry CONTRADICTS the dispatched run is refused by name: a
    /// disagreeing action id, a repeated index, a status outside the record's
    /// vocabulary, and a non-array key.
    #[test]
    fn a_report_that_contradicts_the_run_is_refused_by_name() {
        let instructions: Vec<InstalledOrderStepInstruction> = ["notes.create", "notes.purge"]
            .iter()
            .enumerate()
            .map(|(index, id)| InstalledOrderStepInstruction {
                run_id: "r".to_string(),
                index,
                action_id: id.to_string(),
                mode: STEP_MODE_LOCAL,
                host_action: None,
                source: STEP_SOURCE,
                args: BTreeMap::new(),
            })
            .collect();

        let contradicting = [
            serde_json::json!([{ "index": 0, "actionId": "notes.purge", "status": "performed" }]),
            serde_json::json!([
                { "index": 0, "actionId": "notes.create", "status": "performed" },
                { "index": 0, "actionId": "notes.create", "status": "performed" }
            ]),
            serde_json::json!([{ "index": 1, "actionId": "notes.purge", "status": "succeeded" }]),
            serde_json::json!("not-an-array"),
        ];
        for outcomes in contradicting.iter() {
            let payload = serde_json::json!({
                "appId": "x",
                "components": [],
                BEACON_OUTCOMES_KEY: outcomes,
            });
            let failure = read_order_step_outcomes(&payload, &instructions).expect_err("refused");
            assert_eq!(
                failure.reason(),
                "invalid-report",
                "every contradiction is a typed refusal: {outcomes}"
            );
            assert!(
                failure.detail().expect("named").contains(BEACON_OUTCOMES_KEY),
                "the naming points at the key and the entry: {}",
                failure.detail().unwrap_or_default()
            );
        }

        // An ABSENT key is not a contradiction: a report without outcomes reads as
        // zero outcomes (the run produced none).
        let absent = serde_json::json!({ "appId": "x", "components": [] });
        assert_eq!(
            read_order_step_outcomes(&absent, &instructions).expect("empty"),
            Vec::new()
        );
    }

    /// F-19 (the wire half): a refusal crosses back as the SHIPPED code, and a
    /// performed step carries NO `detail` key at all (G-413).
    #[test]
    fn a_refused_step_carries_the_shipped_code_and_no_other_step_carries_detail() {
        let instructions: Vec<InstalledOrderStepInstruction> = (0..2)
            .map(|index| InstalledOrderStepInstruction {
                run_id: "r".to_string(),
                index,
                action_id: "notes.create".to_string(),
                mode: STEP_MODE_INVOKE,
                host_action: Some("application_data_write".to_string()),
                source: STEP_SOURCE,
                args: BTreeMap::new(),
            })
            .collect();
        let payload = serde_json::json!({
            "appId": "x",
            "components": [],
            BEACON_OUTCOMES_KEY: [
                { "index": 0, "actionId": "notes.create", "status": "performed" },
                { "index": 1, "actionId": "notes.create", "status": "refused", "detail": "consent_required" },
            ],
        });
        let outcomes = read_order_step_outcomes(&payload, &instructions).expect("read");
        let wire = serde_json::to_string(&outcomes).expect("serialize");
        let value: serde_json::Value = serde_json::from_str(&wire).expect("parses");
        assert_eq!(value[0]["status"], serde_json::json!("performed"));
        assert!(
            value[0].get("detail").is_none(),
            "a performed step carries NO detail key — never `null`"
        );
        assert_eq!(
            value[1]["detail"],
            serde_json::json!("consent_required"),
            "the tier's SHIPPED code crosses back verbatim"
        );
        assert_eq!(value[1]["actionId"], serde_json::json!("notes.create"));
        assert_eq!(value[1]["index"], serde_json::json!(1));
        // A `detail: null` from the app is normalised to an ABSENT key, not carried.
        let nulled = serde_json::json!({
            "appId": "x",
            "components": [],
            BEACON_OUTCOMES_KEY: [{ "index": 0, "actionId": "notes.create", "status": "failed", "detail": null }],
        });
        let outcomes = read_order_step_outcomes(&nulled, &instructions).expect("read");
        let wire = serde_json::to_string(&outcomes).expect("serialize");
        assert!(
            !wire.contains("null"),
            "a null detail is dropped, never re-emitted: {wire}"
        );
    }

    /// The instruction's ROUTE is the declaration's datum: the SAME request resolves
    /// `invoke` for a row naming a host action and `local` for one that names none,
    /// and an undeclared step is refused by name — the host never guesses a route.
    #[test]
    fn the_step_instructions_resolve_their_route_from_the_declaration() {
        let data_dir = install_root_with(&v3_manifest(serde_json::json!([
            routed_order_row("notes.create"),
            local_order_row("notes.focus"),
        ])));
        let orders = read_installed_order_actions(data_dir.path(), ORDER_APP_ID);
        assert_eq!(orders.len(), 2, "both v3 rows are read");

        let steps = [requested_step("notes.create"), requested_step("notes.focus")];
        let instructions = order_step_instructions("run-1", &steps, &orders).expect("resolved");
        assert_eq!(instructions.len(), 2);
        assert_eq!(instructions[0].index, 0);
        assert_eq!(instructions[0].run_id, "run-1");
        assert_eq!(
            instructions[0].source, STEP_SOURCE,
            "every delivered step is attributed to the agent (R-3a)"
        );
        assert_eq!(instructions[0].mode, STEP_MODE_INVOKE);
        assert_eq!(
            instructions[0].host_action.as_deref(),
            Some("application_data_write"),
            "the route is the DECLARATION's datum"
        );
        assert_eq!(instructions[1].mode, STEP_MODE_LOCAL);
        assert_eq!(
            instructions[1].host_action, None,
            "a row naming no host action is app-local"
        );
        assert_eq!(instructions[1].source, STEP_SOURCE);

        // The wire shape the app receives: camelCase, and `hostAction: null` for the
        // app-local step (the plan's `string | null` shape).
        let wire = serde_json::to_string(&instructions).expect("serialize");
        let value: serde_json::Value = serde_json::from_str(&wire).expect("parses");
        assert_eq!(value[0]["actionId"], serde_json::json!("notes.create"));
        assert_eq!(value[0]["hostAction"], serde_json::json!("application_data_write"));
        assert_eq!(value[1]["hostAction"], serde_json::Value::Null);
        assert_eq!(value[0]["source"], serde_json::json!("agent"));

        // The SAME request against a declaration that routes it differently resolves
        // differently — the request never supplies the route.
        let rewritten = install_root_with(&v3_manifest(serde_json::json!([
            local_order_row("notes.create"),
        ])));
        let orders = read_installed_order_actions(rewritten.path(), ORDER_APP_ID);
        let instructions = order_step_instructions("run-2", &[requested_step("notes.create")], &orders)
            .expect("resolved");
        assert_eq!(instructions[0].mode, STEP_MODE_LOCAL);
        assert_eq!(instructions[0].host_action, None);

        // An undeclared step has no route to resolve: a typed failure NAMING it.
        let failure =
            order_step_instructions("run-3", &[requested_step("notes.missing")], &orders)
                .expect_err("refused");
        assert!(
            failure.detail().expect("named").contains("notes.missing"),
            "the refusal names the undeclared action"
        );
    }

    /// The READ leg is untouched: `steps` absent parses as no run, and its serialized
    /// reply is BYTE-IDENTICAL to the shipped one (no `outcomes`, no `snapshotBound`).
    #[test]
    fn the_read_leg_request_and_reply_are_byte_identical() {
        let request: AgentRequest =
            serde_json::from_str("{\"requestId\":\"r\",\"appId\":\"qa3291-installed\"}")
                .expect("the shipped read request still parses");
        assert!(request.steps.is_none(), "an absent key is the READ leg");

        let wire = serde_json::to_string(&agent_reply(
            "req-1",
            Ok(AgentLeg::snapshot_with_app_mode(delivered_snapshot(), None)),
            Vec::new(),
        ))
        .expect("serialize");
        assert_eq!(
            wire,
            "{\"requestId\":\"req-1\",\"ok\":true,\"snapshot\":{\"appId\":\"qa3291-installed\",\"components\":[]}}",
            "the read reply is byte-identical to the shipped shape"
        );
        assert!(!wire.contains(BEACON_OUTCOMES_KEY));
        assert!(!wire.contains("snapshotBound"));
    }

    /// An over-cap report is the TYPED `Oversize` failure recorded against the LIVE
    /// correlation — never a silent drop that decays into an indistinguishable
    /// timeout — and the run request's ordered steps parse without a routing key.
    #[test]
    fn an_oversize_report_is_a_typed_failure_ahead_of_the_timeout() {
        let _guard = locked_store();
        let now = Instant::now();

        let request: AgentRequest = serde_json::from_str(
            "{\"requestId\":\"r\",\"appId\":\"qa3433-notes\",\"steps\":[{\"actionId\":\"notes.create\",\"args\":{\"title\":\"t\"}}]}",
        )
        .expect("the run request parses");
        let steps = request.steps.expect("a run");
        assert_eq!(steps.len(), 1);
        assert_eq!(steps[0].action_id, "notes.create");
        assert_eq!(steps[0].args["title"], "t");

        // The RAW half of the bound: a `d` over 2× the cap is refused before any
        // decoding, and the refusal reaches the waiting caller.
        let nonce = open_nonce_at(now);
        let raw = "x".repeat(BEACON_MAX_BYTES * 2 + 1);
        let query = format!("nonce={nonce}&d={raw}");
        assert_eq!(
            ingest(Some(&query), now),
            BeaconOutcome::Oversize { bytes: raw.len() },
            "the ingress still reports the shipped oversize outcome"
        );
        assert_eq!(
            take_refusal(&nonce),
            Some(BeaconOutcome::Oversize { bytes: raw.len() }),
            "the typed refusal is recorded against the live correlation"
        );
        assert_eq!(take_refusal(&nonce), None, "the refusal is taken exactly once");

        // The DECODED half: a body just over the cap trips the second arm.
        let nonce = open_nonce_at(now);
        let decoded_over = "a".repeat(BEACON_MAX_BYTES + 1);
        let query = format!("nonce={nonce}&d={}", encode(&decoded_over));
        assert_eq!(
            ingest(Some(&query), now),
            BeaconOutcome::Oversize {
                bytes: decoded_over.len()
            }
        );
        assert_eq!(
            take_refusal(&nonce),
            Some(BeaconOutcome::Oversize {
                bytes: decoded_over.len()
            })
        );

        // An unknown nonce records nothing: the store is never grown by a refusal.
        let before = outstanding_nonces();
        let body = agent_snapshot_json("qa3433-notes", 0);
        let query = format!("nonce=never-issued&d={}", encode(&body));
        assert_eq!(ingest(Some(&query), now), BeaconOutcome::UnknownNonce);
        assert_eq!(outstanding_nonces(), before, "no entry is created for an unknown nonce");

        // The MAPPING the poll loop applies: a recorded refusal becomes the caller's
        // typed failure — `Oversize` keeps its byte count, and any other refusal is
        // NAMED, never read as a success.
        assert_eq!(
            refusal_failure(BeaconOutcome::Oversize { bytes: 20_000 }),
            BeaconFailure::Oversize { bytes: 20_000 }
        );
        let other = refusal_failure(BeaconOutcome::Malformed);
        assert_eq!(other.reason(), "invalid-report");
        assert!(other.detail().expect("named").contains("malformed"));

        // The caller-facing failure is TYPED and named — never `timeout`.
        let failure = BeaconFailure::Oversize {
            bytes: BEACON_MAX_BYTES + 1,
        };
        assert_eq!(failure.reason(), "oversize");
        let reply = agent_reply("req-oversize", Err(failure), Vec::new());
        let reason = reply.reason.as_deref().expect("reason");
        assert!(reason.starts_with("oversize: "), "token first: {reason}");
        assert!(reason.contains("over the ingress cap"), "and named: {reason}");
        assert!(!reply.ok);
        assert!(
            reply.outcomes.is_none(),
            "an oversize report is never an empty success"
        );
        assert!(reply.snapshot.is_none());
        assert!(reply.snapshot_bound.is_none());
    }

    /// The seam ships the run entry point, the step event, both modes, the
    /// attribution and the ONE outcome callback — and still no second transport.
    #[test]
    fn the_agent_seam_defines_the_run_entry_point_and_the_outcomes_argument() {
        assert!(AGENT_SEAM_SOURCE.contains(&format!("window.{RUN_ORDER_FUNCTION} = function")));
        assert!(
            AGENT_SEAM_SOURCE.contains(&format!("\"{ORDER_STEP_EVENT}\"")),
            "the seam's DOM event literal is the host constant"
        );
        assert!(AGENT_SEAM_SOURCE.contains("new CustomEvent("));
        assert!(AGENT_SEAM_SOURCE.contains(STEP_MODE_INVOKE));
        assert!(AGENT_SEAM_SOURCE.contains(STEP_MODE_LOCAL));
        assert!(AGENT_SEAM_SOURCE.contains(&format!("source: \"{STEP_SOURCE}\"")));
        assert!(AGENT_SEAM_SOURCE.contains("respond: function"));
        // The ONE added key, and ONLY when there is a list (absent, never `[]`).
        assert!(AGENT_SEAM_SOURCE.contains("payload.outcomes = outcomes"));
        assert!(AGENT_SEAM_SOURCE.contains("[object Array]"));
        // The outcomes travel through the SAME reporter — one uplink, no second.
        assert!(
            AGENT_SEAM_SOURCE.contains("var reporter = window.__FREDO_REPORT_AGENT__"),
            "the run reports through the read leg's reporter, never a second uplink"
        );
        assert_eq!(
            AGENT_SEAM_SOURCE.matches("new Image()").count(),
            1,
            "ONE image-load uplink for both legs"
        );
        // Still no alternate transport and no framework.
        assert!(!AGENT_SEAM_SOURCE.contains("fetch("));
        assert!(!AGENT_SEAM_SOURCE.contains("XMLHttpRequest"));
        assert!(!AGENT_SEAM_SOURCE.contains("@tauri-apps/api"));
        assert!(!AGENT_SEAM_SOURCE.contains("import("));
    }

    // ── 9. Window liveness (Fix Plan round 4, ST-R4-1) ──────────────────────
    //
    // A registry entry outlives its document: `close()` is a close REQUEST, so a
    // closing / destroyed / hidden window still answers `get_webview_window`. The
    // seam must resolve LIVENESS before it mints a nonce, or it waits out the
    // deadline and settles `timeout` — an answer that claims a wait that never had
    // a chance.

    /// The rule, on all THREE states of the platform read. `None` is an
    /// unreadable visibility: not evidence of presence, so it fails closed.
    #[test]
    fn the_liveness_rule_is_fail_closed_on_all_three_states() {
        assert!(
            window_is_live(Some(true)),
            "a visible window is live — a gate that refused a healthy app would break \
             every installed read"
        );
        assert!(
            !window_is_live(Some(false)),
            "a hidden / closing / destroyed window is NOT open"
        );
        assert!(
            !window_is_live(None),
            "an UNREADABLE visibility fails closed — never read as present"
        );
    }

    /// The refusal is a TYPED ingress, because a suppression with no trace is
    /// unauditable (G-584) — and it is the SAME span, with no new name and no new
    /// reason spelling.
    ///
    /// `nonceAgeMs` is **-1, not 0**: no nonce was ever minted on this branch, so
    /// its age is UNKNOWN. `kind` is absent because no body was accepted.
    #[test]
    fn a_not_open_refusal_records_a_typed_ingress() {
        let facts = not_open_facts("qa3433-notes");
        assert_eq!(facts.reason, "not-open");
        assert_eq!(facts.reason, BeaconFailure::NotOpen.reason());
        assert!(!facts.accepted);
        assert_eq!(facts.payload_bytes, 0);
        assert_eq!(
            facts.nonce_age_ms, -1,
            "no nonce was minted — its age is UNKNOWN, never 0"
        );
        assert_eq!(facts.app_id.as_deref(), Some("qa3433-notes"));
        assert_eq!(facts.kind, None, "no body accepted, so no kind to name");

        // Through the ONE span builder: same NAME, ERROR status, reason carried.
        let record = ingress_span_record(&facts);
        assert_eq!(record.span_name, BEACON_INGRESS_SPAN_NAME);
        assert_eq!(record.span_name, "installed.beacon.ingress");
        assert_eq!(record.status_code, "ERROR");
        assert_eq!(record.status_message.as_deref(), Some("not-open"));
        assert_eq!(record.session_id, "qa3433-notes");
        let stored: serde_json::Value =
            serde_json::from_str(record.attributes_json.as_deref().expect("attrs")).expect("json");
        assert_eq!(stored["reason"], serde_json::json!("not-open"));
        assert_eq!(stored["accepted"], serde_json::json!(false));
        assert_eq!(stored["payloadBytes"], serde_json::json!(0));
        assert_eq!(stored["nonceAgeMs"], serde_json::json!(-1));
        assert!(
            stored.get("kind").is_none(),
            "the kind key is ABSENT on a refusal (G-413), never null: {stored}"
        );
    }

    /// The WIRING, by source order — a **silent-re-removal guard, not the truth
    /// proof**. cargo has no Tauri runtime (the same limit
    /// `the_agent_seam_decodes_its_nonce_argument` states), so the deciding
    /// receipt is the live `not-open` span the tester reads back; this pin only
    /// keeps the gate from being deleted or moved after the mint.
    ///
    /// It asserts the ORDER the fix exists for: registry lookup → `is_visible()` →
    /// `open_nonce_with_ttl()`, with BOTH `NotOpen` arms recording the refusal.
    #[test]
    fn the_correlation_reads_liveness_before_minting_a_nonce() {
        const SOURCE: &str = include_str!("beacon.rs");
        let start = SOURCE
            .find("fn request_via_seam(")
            .unwrap_or_else(|| panic!("beacon.rs must define request_via_seam"));
        let body_end = SOURCE[start..]
            .find("\n}\n")
            .map(|offset| offset + start)
            .unwrap_or_else(|| panic!("request_via_seam must close its body"));
        let body = &SOURCE[start..body_end];

        let registry_at = body
            .find("app.get_webview_window(&label)")
            .unwrap_or_else(|| panic!("the registry lookup must stay: {body}"));
        let visible_at = body
            .find("webview.is_visible()")
            .unwrap_or_else(|| {
                panic!(
                    "request_via_seam must READ window liveness — without it a closed \
                     window waits out the deadline and settles `timeout`: {body}"
                )
            });
        let liveness_at = body
            .find("window_is_live(")
            .unwrap_or_else(|| panic!("the visibility read must go through the pinned rule"));
        let nonce_at = body
            .find("open_nonce_with_ttl(")
            .unwrap_or_else(|| panic!("the nonce mint must stay: {body}"));

        assert!(
            registry_at < liveness_at,
            "liveness is resolved on the RESOLVED window (registry {registry_at}, rule \
             {liveness_at})"
        );
        assert!(
            liveness_at < visible_at && visible_at < nonce_at,
            "the platform read is the ARGUMENT of the pinned rule, and both precede the \
             mint (rule {liveness_at}, visible {visible_at}, nonce {nonce_at}) — minting \
             first leaves a dead correlation behind every refused window"
        );
        assert!(
            liveness_at < nonce_at,
            "the gate must be resolved BEFORE the nonce is minted (rule {liveness_at}, \
             nonce {nonce_at})"
        );
        assert_eq!(
            body.matches("record_not_open(app, &id)").count(),
            2,
            "BOTH not-open arms record the typed refusal (registry miss AND dead \
             window), so the branch that ran is provable: {body}"
        );
        assert_eq!(
            body.matches("return Err(BeaconFailure::NotOpen)").count(),
            2,
            "both arms settle `not-open`, never a wait: {body}"
        );
        assert_eq!(
            body.matches("record_not_open(app, &id)").count(),
            body.matches("return Err(BeaconFailure::NotOpen)").count(),
            "every NotOpen return is accompanied by its record — no untraced arm"
        );
    }

    /// The WIRING, by source order (a silent-re-removal guard — the same cargo
    /// limit `the_correlation_reads_liveness_before_minting_a_nonce` states): the
    /// listener's READ arm waits the shipped `BEACON_TIMEOUT_MS` (2 000 ms) and
    /// its ACT arm passes the act-leg `BEACON_RUN_TIMEOUT_MS` (6 000 ms), and
    /// `request_via_seam` mints the nonce with the leg's own `timeout` as TTL.
    /// Swapping the two windows reddens both arms (the read leg's 2 s bound is a
    /// pinned prior-suite contract).
    #[test]
    fn the_listener_waits_each_leg_with_its_own_correlation_window() {
        const SOURCE: &str = include_str!("beacon.rs");
        let listener = SOURCE
            .find("fn install_agent_request_listener(")
            .expect("the listener must stay");
        let body = &SOURCE[listener..];
        let read_at = body
            .find("None => request_agent_snapshot(")
            .expect("the read arm must stay");
        let run_at = body
            .find("Some(steps) => run_installed_order_steps(")
            .expect("the act arm must stay");
        let match_end = body[run_at..]
            .find("\n            };")
            .map(|offset| offset + run_at)
            .expect("the leg match must close");
        let act_comment_at = body
            .find("// The ACT leg:")
            .expect("the act arm's comment must stay");
        assert!(
            read_at < act_comment_at && act_comment_at < run_at,
            "the read arm precedes the act arm (read {read_at}, comment {act_comment_at}, act {run_at})"
        );

        // The READ arm is its own text up to the ACT arm's comment block (the
        // comment names the act-leg constant, so it belongs to the ACT arm).
        let read_arm = &body[read_at..act_comment_at];
        let run_arm = &body[act_comment_at..match_end];
        assert_eq!(
            read_arm
                .matches("Duration::from_millis(BEACON_TIMEOUT_MS)")
                .count(),
            1,
            "the READ arm waits the shipped 2 000 ms window: {read_arm}"
        );
        assert!(
            !read_arm.contains("BEACON_RUN_TIMEOUT_MS"),
            "the READ arm never waits the act-leg window: {read_arm}"
        );
        assert_eq!(
            run_arm
                .matches("Duration::from_millis(BEACON_RUN_TIMEOUT_MS)")
                .count(),
            1,
            "the ACT arm waits the act-leg window: {run_arm}"
        );
        assert!(
            !run_arm.contains("BEACON_TIMEOUT_MS"),
            "the ACT arm never waits the read-leg window: {run_arm}"
        );

        // The nonce TTL follows the correlation that minted it: request_via_seam
        // mints with the leg's own timeout as the ttl argument.
        let seam = SOURCE
            .find("fn request_via_seam(")
            .expect("request_via_seam must stay");
        let seam_end = SOURCE[seam..]
            .find("\n}\n")
            .map(|offset| offset + seam)
            .expect("request_via_seam must close its body");
        let seam_body = &SOURCE[seam..seam_end];
        assert!(
            seam_body.contains("open_nonce_with_ttl(timeout)"),
            "request_via_seam mints the nonce with its own leg's timeout as TTL: {seam_body}"
        );
    }

    // ── 10. The app-mode carrier (Spec #3572 ST-1) ───────────────────────────

    /// The host constants and the reporter's literals are ONE contract: every
    /// binding name the plan pins, in lockstep.
    #[test]
    fn the_app_mode_constants_and_the_reporter_literals_are_in_lockstep() {
        assert_eq!(AGENT_MODE_KEY, "appMode");
        assert_eq!(AGENT_APP_MODE_PROMPT_MAX_BYTES, 4096);
        assert_eq!(AGENT_APP_MODE_CONTEXT_MAX_BYTES, 8192);
        assert_eq!(BEACON_MAX_BYTES, 16384);

        let source = AGENT_SEAM_SOURCE;
        let literals = [
            "APP_MODE_GLOBAL = \"__FREDO_APP_MODE__\"".to_string(),
            "APP_MODE_VERSION = 1".to_string(),
            format!("APP_MODE_PROMPT_MAX_BYTES = {AGENT_APP_MODE_PROMPT_MAX_BYTES}"),
            format!("APP_MODE_CONTEXT_MAX_BYTES = {AGENT_APP_MODE_CONTEXT_MAX_BYTES}"),
            format!("BEACON_MAX_BYTES = {BEACON_MAX_BYTES}"),
            "function readAppMode(".to_string(),
            format!("payload.{} = appMode", AGENT_MODE_KEY),
        ];
        for literal in &literals {
            assert!(
                source.contains(literal),
                "agent_seam.js must carry `{literal}` — the binding-name lockstep"
            );
        }
        // The app-exposed global is the author contract (read through the
        // APP_MODE_GLOBAL binding), and the reader is actually CALLED.
        assert!(source.contains("window.__FREDO_APP_MODE__"));
        assert!(source.contains("var appMode = readAppMode();"));
        // The 16384 guard drops the context first, then the whole appMode key.
        let drop_context = source
            .find("delete payload.appMode.context")
            .expect("the guard must drop the context first");
        let drop_key = source
            .find("delete payload.appMode;")
            .expect("the guard must drop the whole appMode key");
        assert!(
            drop_context < drop_key,
            "the context is dropped before the whole appMode key (context {drop_context}, key {drop_key})"
        );
        // Non-vacuity: a drifted cap literal is not matched by the exact strings above.
        assert!(!source.contains("APP_MODE_PROMPT_MAX_BYTES = 4097"));
        assert!(!source.contains("APP_MODE_CONTEXT_MAX_BYTES = 8193"));
    }

    /// The absent-key rule (G-413) on the serialized reply: `app_mode: None` carries
    /// NO `appMode` key, and an absent/malformed app-supplied value drops the key —
    /// never `null`, never a read failure.
    #[test]
    fn the_app_mode_key_is_absent_when_the_app_declares_none_or_malformed() {
        let wire = serde_json::to_string(&agent_reply(
            "req-none",
            Ok(AgentLeg::snapshot_with_app_mode(delivered_snapshot(), None)),
            Vec::new(),
        ))
        .expect("serialize");
        let value: serde_json::Value = serde_json::from_str(&wire).expect("parses");
        assert!(
            value.get(AGENT_MODE_KEY).is_none(),
            "no appMode key when None: {wire}"
        );
        assert!(!wire.contains("\"appMode\":null"), "never a null key: {wire}");

        // The host extractor drops every malformed shape (never fails the read).
        let malformed = [
            serde_json::json!({ "appId": "x", "components": [] }),
            serde_json::json!({ "appId": "x", "components": [], "appMode": null }),
            serde_json::json!({ "appId": "x", "components": [], "appMode": "not-an-object" }),
            serde_json::json!({ "appId": "x", "components": [], "appMode": [] }),
            serde_json::json!({ "appId": "x", "components": [], "appMode": {} }),
            serde_json::json!({ "appId": "x", "components": [], "appMode": { "prompt": 5 } }),
            serde_json::json!({ "appId": "x", "components": [], "appMode": { "prompt": "   " } }),
            serde_json::json!({ "appId": "x", "components": [], "appMode": { "prompt": "" } }),
            serde_json::json!({ "appId": "x", "components": [], "appMode": { "context": "{}" } }),
            serde_json::json!([1, 2, 3]),
            serde_json::json!("text"),
        ];
        for payload in &malformed {
            assert_eq!(
                read_installed_app_mode(payload),
                None,
                "a malformed appMode must be omitted, never fail the read: {payload}"
            );
        }
    }

    /// The caps are UTF-8 bytes: a 4096-byte prompt (incl. a multi-byte character)
    /// is accepted verbatim; 4097 drops the whole key; an 8192-byte context is
    /// carried; 8193/empty/malformed context degrades to prompt-only (context
    /// ABSENT, never truncated).
    #[test]
    fn the_app_mode_prompt_and_context_caps_are_utf8_bytes() {
        let prompt_4096 = format!("{}é", "a".repeat(4094));
        assert_eq!(prompt_4096.len(), 4096);
        let accepted = read_installed_app_mode(&serde_json::json!({
            "appId": "x",
            "components": [],
            "appMode": { "prompt": prompt_4096, "context": "{\"version\":1}" }
        }))
        .expect("a 4096-byte prompt is accepted");
        assert_eq!(accepted.prompt, prompt_4096);
        assert_eq!(accepted.context.as_deref(), Some("{\"version\":1}"));

        let prompt_4097 = format!("{}é", "a".repeat(4095));
        assert_eq!(prompt_4097.len(), 4097);
        assert_eq!(
            read_installed_app_mode(&serde_json::json!({
                "appId": "x",
                "components": [],
                "appMode": { "prompt": prompt_4097 }
            })),
            None,
            "an over-cap prompt drops the whole appMode key"
        );

        let context_8192 = "c".repeat(AGENT_APP_MODE_CONTEXT_MAX_BYTES);
        let context_8193 = "c".repeat(AGENT_APP_MODE_CONTEXT_MAX_BYTES + 1);
        let at_cap = read_installed_app_mode(&serde_json::json!({
            "appId": "x",
            "components": [],
            "appMode": { "prompt": "p", "context": context_8192 }
        }))
        .expect("the prompt survives");
        assert_eq!(at_cap.context.as_deref(), Some(context_8192.as_str()));
        let over_cap = read_installed_app_mode(&serde_json::json!({
            "appId": "x",
            "components": [],
            "appMode": { "prompt": "p", "context": context_8193 }
        }))
        .expect("the prompt survives an over-cap context");
        assert_eq!(over_cap.prompt, "p");
        assert_eq!(
            over_cap.context, None,
            "an over-cap context is omitted, never truncated"
        );

        // Context boundary shapes degrade to prompt-only.
        for context in [
            serde_json::json!(null),
            serde_json::json!(5),
            serde_json::json!({ "not": "a string" }),
            serde_json::json!(""),
            serde_json::json!("   "),
        ] {
            let mode = read_installed_app_mode(&serde_json::json!({
                "appId": "x",
                "components": [],
                "appMode": { "prompt": "p", "context": context }
            }))
            .expect("the prompt survives");
            assert_eq!(mode.prompt, "p");
            assert_eq!(mode.context, None, "context {context} degrades to prompt-only");
        }
    }

    /// The reply wire: `appMode` camelCase, `prompt` + optional `context` (absent
    /// when none — never `null`), read leg only; the snapshot is exactly
    /// `{ appId, components }` on BOTH legs (appMode + outcomes stripped).
    #[test]
    fn the_app_mode_reply_wire_and_the_snapshot_value_are_exact() {
        let prompt_only = agent_reply(
            "req-prompt",
            Ok(AgentLeg::snapshot_with_app_mode(
                delivered_snapshot(),
                Some(InstalledAppMode {
                    prompt: "do the thing".to_string(),
                    context: None,
                }),
            )),
            Vec::new(),
        );
        let wire = serde_json::to_string(&prompt_only).expect("serialize");
        let value: serde_json::Value = serde_json::from_str(&wire).expect("parses");
        assert!(
            value.get("app_mode").is_none(),
            "the wire key is camelCase: {wire}"
        );
        let mode = value.get(AGENT_MODE_KEY).expect("appMode present");
        let keys: Vec<&str> = mode
            .as_object()
            .expect("object")
            .keys()
            .map(String::as_str)
            .collect();
        assert_eq!(keys, ["prompt"], "context is an ABSENT key when none");
        assert_eq!(mode["prompt"], serde_json::json!("do the thing"));
        assert!(!wire.contains("\"context\":null"), "never a null context: {wire}");

        let with_context = agent_reply(
            "req-context",
            Ok(AgentLeg::snapshot_with_app_mode(
                delivered_snapshot(),
                Some(InstalledAppMode {
                    prompt: "do the thing".to_string(),
                    context: Some("{\"version\":1}".to_string()),
                }),
            )),
            Vec::new(),
        );
        let wire = serde_json::to_string(&with_context).expect("serialize");
        let value: serde_json::Value = serde_json::from_str(&wire).expect("parses");
        let mode = value[AGENT_MODE_KEY].as_object().expect("object");
        let mut keys: Vec<&str> = mode.keys().map(String::as_str).collect();
        keys.sort_unstable();
        assert_eq!(keys, ["context", "prompt"]);
        assert_eq!(value[AGENT_MODE_KEY]["prompt"], serde_json::json!("do the thing"));
        assert_eq!(value[AGENT_MODE_KEY]["context"], serde_json::json!("{\"version\":1}"));

        // A failed leg carries no appMode key at all.
        let failed = serde_json::to_string(&agent_reply(
            "req-f",
            Err(BeaconFailure::NotOpen),
            Vec::new(),
        ))
        .expect("serialize");
        assert!(
            !failed.contains(AGENT_MODE_KEY),
            "a failed leg carries no appMode: {failed}"
        );

        // The snapshot value carries NEITHER appMode NOR outcomes (both legs use
        // the ONE strip helper).
        let payload = serde_json::json!({
            "appId": ORDER_APP_ID,
            "components": [{ "ref": "a", "component": "button", "label": "A", "value": "", "actions": [] }],
            BEACON_OUTCOMES_KEY: [{ "index": 0, "actionId": "notes.create", "status": "performed" }],
            AGENT_MODE_KEY: { "prompt": "p", "context": "{}" }
        });
        let snapshot = agent_snapshot_value(payload);
        let object = snapshot.as_object().expect("snapshot object");
        let mut keys: Vec<&str> = object.keys().map(String::as_str).collect();
        keys.sort_unstable();
        assert_eq!(
            keys,
            ["appId", "components"],
            "the snapshot is exactly {{appId, components}}: {snapshot}"
        );
        assert!(snapshot.get(AGENT_MODE_KEY).is_none());
        assert!(snapshot.get(BEACON_OUTCOMES_KEY).is_none());

        // A run reply (app_mode None) carries no appMode key either.
        let run_leg = AgentLeg {
            snapshot: Some(agent_snapshot_value(serde_json::json!({
                "appId": ORDER_APP_ID,
                "components": [],
                AGENT_MODE_KEY: { "prompt": "p" }
            }))),
            snapshot_bound: Some(RUN_REPORT_MAX_NODES),
            outcomes: Vec::new(),
            app_mode: None,
        };
        let run_wire = serde_json::to_string(&agent_reply("req-run", Ok(run_leg), Vec::new()))
            .expect("serialize");
        assert!(
            !run_wire.contains(AGENT_MODE_KEY),
            "a run reply carries no appMode: {run_wire}"
        );
    }

    /// `classify_payload` is unchanged: a body carrying `appMode` is accepted only
    /// with `appId` + `components`; the key alone is not a payload.
    #[test]
    fn an_app_mode_key_rides_the_one_accepted_payload_kind() {
        let _guard = locked_store();
        let now = Instant::now();
        let nonce = open_nonce_at(now);
        let body = serde_json::json!({
            "appId": "qa3572-app-mode",
            "components": [],
            AGENT_MODE_KEY: { "prompt": "control the app", "context": "{\"version\":1}" }
        });
        let text = serde_json::to_string(&body).expect("serialize");
        let query = format!("nonce={nonce}&d={}", encode(&text));
        assert_eq!(
            ingest(Some(&query), now),
            BeaconOutcome::Accepted {
                bytes: text.len(),
                nodes: 0,
                kind: BeaconPayloadKind::AgentSnapshot,
            }
        );
        assert!(classify_payload(&body).is_some());

        let app_mode_only = serde_json::json!({
            "appId": "qa3572-app-mode",
            AGENT_MODE_KEY: { "prompt": "control the app" }
        });
        assert_eq!(
            classify_payload(&app_mode_only),
            None,
            "components is still required — no second payload kind"
        );
        let nonce = open_nonce_at(now);
        let text = serde_json::to_string(&app_mode_only).expect("serialize");
        let query = format!("nonce={nonce}&d={}", encode(&text));
        assert_eq!(ingest(Some(&query), now), BeaconOutcome::Malformed);
    }

    /// The WIRING, by source order (a silent-re-removal guard): the read leg
    /// extracts the app-mode value BEFORE stripping it from the snapshot, and the
    /// run leg never carries one.
    #[test]
    fn the_read_leg_carries_app_mode_and_the_run_leg_never_does() {
        const SOURCE: &str = include_str!("beacon.rs");
        let listener = SOURCE
            .find("fn install_agent_request_listener(")
            .expect("the listener must stay");
        let body = &SOURCE[listener..];
        let extract_at = body
            .find("let app_mode = read_installed_app_mode(&payload);")
            .expect("the read leg must extract the app-mode value");
        let strip_at = body
            .find("AgentLeg::snapshot_with_app_mode(agent_snapshot_value(payload), app_mode)")
            .expect("the read leg must attach the extracted app-mode value");
        let run_branch_at = body
            .find("Some(steps) => run_installed_order_steps(")
            .expect("the run branch must stay");
        assert!(
            extract_at < strip_at && strip_at < run_branch_at,
            "the read leg extracts appMode before the snapshot strip (extract {extract_at}, \
             strip {strip_at}, run {run_branch_at})"
        );

        let run = SOURCE
            .find("fn run_installed_order_steps(")
            .expect("the run leg must stay");
        let run_end = SOURCE[run..]
            .find("\n}\n")
            .map(|offset| offset + run)
            .expect("run_installed_order_steps closes");
        let run_body = &SOURCE[run..run_end];
        assert!(
            run_body.contains("app_mode: None,"),
            "the run leg must never carry an app-mode declaration: {run_body}"
        );
        assert!(
            !run_body.contains("read_installed_app_mode("),
            "the run leg never reads the app-mode key: {run_body}"
        );
        // The snapshot helper replaced the run-only one — one helper for BOTH legs.
        assert!(SOURCE.contains("fn agent_snapshot_value("));
        assert!(
            !SOURCE.contains(&format!("fn {}( ", "run_report_snapshot")),
            "the run-only snapshot helper is retired — agent_snapshot_value is the ONE strip"
        );
    }
}
