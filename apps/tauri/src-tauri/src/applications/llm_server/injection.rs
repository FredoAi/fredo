//! Spec #3244 ST-4 — the per-turn injection record (the live receipt).
//!
//! Reshaped by Spec #3290 ST-2: the four `simplifiedHtml*` fields retire and the
//! receipt states which LEG produced the structured input (`structured_leg_source`,
//! plus its component count / bytes / digest / truncation) and whether the
//! whole-app turn fell back (`fell_back_for_app_id` — the removal gate).
//!
//! Extended by Spec #3508 ST-4: four REQUIRED camelCase fields mirror the
//! webview's app-mode receipt (`app_mode_prompt_bytes`, `app_mode_context_bytes`,
//! `app_mode_context_digest`, `app_mode_context_omitted`) so a live telemetry
//! query reads app-mode presence, sizes, freshness digest and omission. No
//! `serde(default)` on any of them — a payload omitting one is rejected.
//!
//! # Why this module exists
//!
//! AC-2 / AC-3 / AC-4 are runtime observables, and `telemetry_logs` is NOT an
//! accepted live receipt (known gate gap M9). The webview therefore reports the
//! turn's injection facts on the SAME structured-status turn it already sends
//! ([`super::status::llm_chat_with_status`]), and this module persists them into
//! `telemetry_spans` as `span_name = "companion.injection"`.
//!
//! The QA reads that span set back (`SELECT … FROM telemetry_spans WHERE
//! span_name = 'companion.injection'`) to assert the description reached the turn,
//! the pair's size, and freshness between turns.
//!
//! # Derived, never hand-authored (R-4b)
//!
//! The facts are computed by the RUN that produced the pair (the webview's
//! injection builder) and arrive here as data. This module adds no default and
//! invents no number — a missing leg arrives as its real zero.
//!
//! # Freshness (R-3a / AC-3)
//!
//! Every call mints a FRESH `span_id`, so two turns are always distinguishable
//! even when their byte counts coincide; the digests carry the content.

use std::sync::Arc;

use chrono::Utc;
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};

use crate::infrastructure::storage::span_store::SpanStore;
use crate::infrastructure::telemetry::TelemetrySpan;

/// The span name the QA reads the per-turn receipt back by.
pub const INJECTION_SPAN_NAME: &str = "companion.injection";

/// The provider label on the injection span (Fredo's own turn, not a CLI agent).
pub const INJECTION_PROVIDER: &str = "fredo";

/// The transport label on the injection span (in-process, no network hop).
pub const INJECTION_TRANSPORT: &str = "in_process";

/// The turn's screen-read scope (Spec #3246 C2; R-2.3). CLOSED — exactly the two
/// members the webview's `REGION_SCOPES` declares, rendered lowercase on the wire
/// (`"app"` / `"region"`).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum RegionScope {
    App,
    Region,
}

/// The rectangle a region-scoped capture was cropped to, in PHYSICAL pixels (the
/// capture's own unit, Spec #3246 C2; R-2.3).
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InjectionRegionRect {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

/// Can the HOST webview see the target's declared order surface (Spec #3246 C2;
/// R-2.4)? CLOSED — `"host"` / `"otherWebview"`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum OrderSurfaceScope {
    Host,
    OtherWebview,
}

/// Which leg produced a turn's structured input (Spec #3290 ST-2; REQ-3). CLOSED —
/// exactly the two members the webview's `STRUCTURED_LEG_SOURCES` declares,
/// rendered `kebab-case` on the wire (`"snapshot"` / `"outline-projection"`).
///
/// It is what makes `snapshot_component_count: 0` READABLE: without it, a `0` could
/// mean "a snapshot with no components" or "this leg carries no snapshot at all" —
/// two different readings the receipt must never collapse.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum StructuredLegSource {
    Snapshot,
    OutlineProjection,
}

/// The turn's injection facts, as the webview reports them.
///
/// `camelCase` on the wire (the webview's `CompanionInjectionFacts`), stored
/// verbatim in the span's `attributes_json` so a reader sees exactly what the
/// turn carried.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CompanionInjectionSpan {
    /// The target application the turn was aimed at.
    pub app_id: String,
    /// Did the description+pair path resolve the target per-app? (AC-5 witness.)
    pub taught: bool,
    /// How many per-app enablement entries the path consulted.
    pub per_app_entries: i64,
    /// UTF-8 bytes of the injected description.
    pub description_bytes: i64,
    /// UTF-8 bytes of the injected screenshot (its base64 payload).
    pub screenshot_bytes: i64,
    /// Which leg produced this turn's structured input (Spec #3290 ST-2; REQ-3).
    ///
    /// REQUIRED (no `serde(default)`): the Closed set is the discriminator that
    /// makes `snapshot_component_count: 0` mean "a snapshot with no components"
    /// rather than "this leg carries no snapshot" — a defaulted value would make
    /// those two readings indistinguishable (G-511).
    pub structured_leg_source: StructuredLegSource,
    /// The POST-fit component count of the snapshot leg (Spec #3290 ST-2) — `0` iff
    /// this leg is not a snapshot, which is why it is only readable beside
    /// `structured_leg_source`. REQUIRED (no `serde(default)`).
    pub snapshot_component_count: i64,
    /// UTF-8 bytes of the serialized snapshot leg (Spec #3290 ST-2) — `0` iff this
    /// leg is not a snapshot. REQUIRED (no `serde(default)`).
    pub snapshot_bytes: i64,
    /// A content digest of the same bytes (Spec #3290 ST-2) — `''` iff this leg is
    /// not a snapshot. REQUIRED (no `serde(default)`).
    pub snapshot_digest: String,
    /// Did the snapshot bound bite this leg (Spec #3290 ST-2) — the leg's own
    /// truncation flag, carried so a trimmed turn is readable from the span.
    ///
    /// REQUIRED (no `serde(default)`): a silently defaulted `false` would make a
    /// shortened list read as "nothing was trimmed" — a plausible-but-wrong number,
    /// exactly what G-511 forbids.
    pub snapshot_truncated: bool,
    /// A content digest of the screenshot (freshness witness).
    pub screenshot_digest: String,
    /// The app whose legacy projection this WHOLE-APP turn fell back to (Spec #3290
    /// ST-2/ST-3; REQ-4). `''` means "did not fall back" — a real value, never an
    /// absent key and never `null`.
    ///
    /// REQUIRED (no `serde(default)`): this field IS the removal gate, and a
    /// defaulted `''` would let a real fallback read as none — a count of zero while
    /// the legacy leg was still in service (G-511).
    pub fell_back_for_app_id: String,
    /// The bound hosting identity this turn addressed (Spec #3290 ST-2). Lands here
    /// at `''`; only the follow-up binding seam ever populates it, so the two-sided
    /// wire contract changes ONCE. REQUIRED (no `serde(default)`).
    pub bound_hosting_id: String,
    /// The placement identity this turn belongs to (Spec #3243 ST-3; R-4a) — `''`
    /// when Fredo is not placed.
    ///
    /// REQUIRED (no `serde(default)`): a defaulted `''` would make a REAL
    /// placement read as unplaced, which is exactly the plausible-but-wrong value
    /// this field exists to prevent (G-511).
    pub placement_id: String,
    /// How many actions the target application DECLARES for orders (Spec #3243
    /// ST-3; R-1a) — `0` when it declares none. REQUIRED (no `serde(default)`).
    pub order_action_count: i64,
    /// A content digest of the declared order-surface table (Spec #3243 ST-3) —
    /// the empty-table digest when the app declares none. REQUIRED (no
    /// `serde(default)`).
    pub order_surface_digest: String,
    /// The turn's screen-read scope (Spec #3246 C2; R-2.3) — `app` for a whole-app
    /// turn, `region` when the pair was scoped to an indicated rectangle.
    ///
    /// REQUIRED (no `serde(default)`): the two scopes are the receipt's
    /// discriminator between a region turn and its typed equivalent, so a defaulted
    /// `app` would make a region turn silently indistinguishable from a whole-app
    /// one — the plausible-but-wrong value this field exists to prevent (G-511).
    pub region_scope: RegionScope,
    /// The PHYSICAL rectangle the capture was cropped to (Spec #3246 C2; R-2.3).
    ///
    /// ABSENT KEY for a whole-app turn (G-413) — never `null`, never a fabricated
    /// `0` rectangle: the key's presence IS the region payload.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub region_rect: Option<InjectionRegionRect>,
    /// Can the HOST webview see this app's declared order surface (Spec #3246 C2;
    /// R-2.4)?
    ///
    /// REQUIRED (no `serde(default)`): beside `order_action_count` it turns a `0`
    /// into a readable "not visible from the host webview" instead of a false
    /// "declares no actions" (FINDING #3245-1).
    pub order_surface_scope: OrderSurfaceScope,
    /// Spec #3508 ST-3/ST-4 — UTF-8 bytes of the app-mode control prompt that
    /// crossed this turn's app-mode system message; `0` when the turn carried no
    /// app mode.
    ///
    /// REQUIRED (no `serde(default)`): a defaulted `0` would make an app-mode-
    /// bearing turn read as one with no app mode — the plausible-but-wrong value
    /// G-511 forbids.
    pub app_mode_prompt_bytes: i64,
    /// Spec #3508 ST-3/ST-4 — UTF-8 bytes of the serialized app-mode context that
    /// crossed; `0` when none or when the over-cap omission marker crossed.
    /// REQUIRED (no `serde(default)`).
    pub app_mode_context_bytes: i64,
    /// Spec #3508 ST-3/ST-4 — content digest of the same context bytes; `''` when
    /// none or omitted (the freshness witness across turns). REQUIRED (no
    /// `serde(default)`).
    pub app_mode_context_digest: String,
    /// Spec #3508 ST-3/ST-4 — true iff the over-cap omission marker crossed (the
    /// turn's `contextOmitted` flag). REQUIRED (no `serde(default)`): a defaulted
    /// `false` would make an omitted turn read as a context-bearing one (G-511).
    pub app_mode_context_omitted: bool,
    /// The screenshot's ENCODED visual-token count (Spec #3244, ST-6; AC-4) — the
    /// engine's `MediaPlan::image_tokens` for the turn's image leg.
    ///
    /// It is NOT an input the webview knows: the projector computes it while
    /// ENCODING the screenshot, so it is filled in AFTER the turn
    /// ([`CompanionInjectionSpan::completed`]) and is absent when the engine
    /// never ran (a failed start). This is the number the AC-4 screen-read
    /// measurement records — the amount of screen Fredo can act on.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub image_tokens: Option<i64>,
}

impl CompanionInjectionSpan {
    /// Complete the receipt with the engine's encoded image-token readout (or
    /// `None` when the engine never produced one). Consuming, so the facts are
    /// recorded exactly once with the value the run observed.
    pub fn completed(mut self, image_tokens: Option<i64>) -> Self {
        self.image_tokens = image_tokens;
        self
    }
}

fn now_ns() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_nanos() as i64
}

/// Build the `telemetry_spans` row for one turn's injection facts.
///
/// Pure, so the row shape is pinnable without a store. A fresh `trace_id` and
/// `span_id` per call is what makes every turn its own record.
pub fn injection_span_record(facts: &CompanionInjectionSpan) -> TelemetrySpan {
    let start = now_ns();
    TelemetrySpan {
        trace_id: uuid::Uuid::new_v4().to_string(),
        span_id: uuid::Uuid::new_v4().to_string(),
        parent_span_id: None,
        span_name: INJECTION_SPAN_NAME.to_string(),
        span_kind: "INTERNAL".to_string(),
        start_time_ns: start,
        end_time_ns: Some(start),
        status_code: "OK".to_string(),
        status_message: None,
        session_id: facts.app_id.clone(),
        attributes_json: serde_json::to_string(facts).ok(),
        events_json: None,
        provider: Some(INJECTION_PROVIDER.to_string()),
        transport: Some(INJECTION_TRANSPORT.to_string()),
        event_type: Some(INJECTION_SPAN_NAME.to_string()),
        ingested_at: Utc::now().to_rfc3339(),
    }
}

/// Record one turn's injection facts into `telemetry_spans` (best-effort).
///
/// A missing span store or a failed insert is logged and swallowed: the receipt
/// is observability, and a telemetry write must never fail the turn. The record
/// itself is built BEFORE any I/O, so the facts are the caller's own.
pub async fn record_injection_span(app: &AppHandle, facts: &CompanionInjectionSpan) {
    let Some(store) = app.try_state::<Arc<SpanStore>>() else {
        tracing::warn!(
            target: "fredo::llm_server",
            "injection span not recorded: the span store is not managed"
        );
        return;
    };
    let record = injection_span_record(facts);
    if let Err(error) = store.inner().insert_spans(&[record]).await {
        tracing::warn!(
            target: "fredo::llm_server",
            error = %error,
            "the injection span could not be inserted"
        );
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample() -> CompanionInjectionSpan {
        CompanionInjectionSpan {
            app_id: "qa3244-untaught".to_string(),
            taught: false,
            per_app_entries: 0,
            description_bytes: 42,
            screenshot_bytes: 2048,
            structured_leg_source: StructuredLegSource::Snapshot,
            snapshot_component_count: 9,
            snapshot_bytes: 512,
            snapshot_digest: "1122334455667788".to_string(),
            snapshot_truncated: true,
            screenshot_digest: "0a1b2c3d4e5f6071".to_string(),
            fell_back_for_app_id: String::new(),
            bound_hosting_id: String::new(),
            placement_id: "9c9a2f4e-7b21-4c6a-9e2d-1f0b3d5c7a11".to_string(),
            order_action_count: 4,
            order_surface_digest: "aabbccddeeff0011".to_string(),
            region_scope: RegionScope::Region,
            region_rect: Some(InjectionRegionRect {
                x: 120.0,
                y: 80.0,
                width: 640.0,
                height: 360.0,
            }),
            order_surface_scope: OrderSurfaceScope::Host,
            app_mode_prompt_bytes: 128,
            app_mode_context_bytes: 512,
            app_mode_context_digest: "ccddeeff00112233".to_string(),
            app_mode_context_omitted: false,
            image_tokens: Some(1120),
        }
    }

    /// The webview's own payload: every input fact the webview sends, including
    /// the order-loop receipt fields, the region/scope fields, the seven #3290
    /// structured-leg fields and the four #3508 app-mode receipt fields — and NO
    /// `imageTokens` key (the engine fills that one AFTER the turn).
    fn webview_payload() -> serde_json::Value {
        serde_json::json!({
            "appId": "qa3244-untaught",
            "taught": false,
            "perAppEntries": 0,
            "descriptionBytes": 42,
            "screenshotBytes": 2048,
            "structuredLegSource": "snapshot",
            "snapshotComponentCount": 9,
            "snapshotBytes": 512,
            "snapshotDigest": "1122334455667788",
            "snapshotTruncated": false,
            "fellBackForAppId": "",
            "boundHostingId": "",
            "screenshotDigest": "0a1b2c3d4e5f6071",
            "placementId": "9c9a2f4e-7b21-4c6a-9e2d-1f0b3d5c7a11",
            "orderActionCount": 4,
            "orderSurfaceDigest": "aabbccddeeff0011",
            "regionScope": "region",
            "regionRect": { "x": 120.0, "y": 80.0, "width": 640.0, "height": 360.0 },
            "orderSurfaceScope": "host",
            "appModePromptBytes": 128,
            "appModeContextBytes": 512,
            "appModeContextDigest": "ccddeeff00112233",
            "appModeContextOmitted": false,
        })
    }

    /// The record names itself the way the QA reads it back and carries the
    /// caller's facts verbatim — no default, no invented number (R-4b).
    #[test]
    fn the_record_carries_the_facts_and_the_readable_span_name() {
        let record = injection_span_record(&sample());
        assert_eq!(record.span_name, INJECTION_SPAN_NAME);
        assert_eq!(record.span_name, "companion.injection");
        assert_eq!(record.session_id, "qa3244-untaught");
        assert_eq!(record.provider.as_deref(), Some(INJECTION_PROVIDER));
        assert_eq!(record.transport.as_deref(), Some(INJECTION_TRANSPORT));
        assert_eq!(record.event_type.as_deref(), Some(INJECTION_SPAN_NAME));
        assert_eq!(record.status_code, "OK");
        assert!(record.end_time_ns.is_some(), "a completed record has an end");
        assert!(!record.ingested_at.is_empty());

        // The facts round-trip through the stored attributes (camelCase wire).
        let stored = record.attributes_json.expect("attributes are stored");
        let parsed: CompanionInjectionSpan =
            serde_json::from_str(&stored).expect("the stored attributes are the facts");
        assert_eq!(parsed, sample());
    }

    /// The witness fields are the CAMEL-CASE keys the QA plan names, so a reader
    /// queries exactly `taught` / `perAppEntries` — plus the three order-loop
    /// receipt fields (Spec #3243 ST-3) and the seven #3290 structured-leg fields,
    /// which must be PRESENT on every record.
    #[test]
    fn the_attributes_use_the_camel_case_witness_keys() {
        let stored = serde_json::to_value(sample()).expect("serialize");
        let object = stored.as_object().expect("object");
        for key in [
            "appId",
            "taught",
            "perAppEntries",
            "descriptionBytes",
            "screenshotBytes",
            "structuredLegSource",
            "snapshotComponentCount",
            "snapshotBytes",
            "snapshotDigest",
            "snapshotTruncated",
            "fellBackForAppId",
            "boundHostingId",
            "screenshotDigest",
            "placementId",
            "orderActionCount",
            "orderSurfaceDigest",
            "regionScope",
            "regionRect",
            "orderSurfaceScope",
            "appModePromptBytes",
            "appModeContextBytes",
            "appModeContextDigest",
            "appModeContextOmitted",
            "imageTokens",
        ] {
            assert!(object.contains_key(key), "the facts must carry `{key}`: {stored}");
        }
        assert_eq!(object["appModePromptBytes"], serde_json::json!(128));
        assert_eq!(object["appModeContextBytes"], serde_json::json!(512));
        assert_eq!(object["appModeContextDigest"], serde_json::json!("ccddeeff00112233"));
        assert_eq!(object["appModeContextOmitted"], serde_json::json!(false));
        assert_eq!(object["taught"], serde_json::json!(false));
        assert_eq!(object["perAppEntries"], serde_json::json!(0));
        assert_eq!(object["structuredLegSource"], serde_json::json!("snapshot"));
        assert_eq!(object["snapshotComponentCount"], serde_json::json!(9));
        assert_eq!(object["snapshotBytes"], serde_json::json!(512));
        assert_eq!(object["snapshotTruncated"], serde_json::json!(true));
        // `''` is a REAL value (did not fall back), present on the wire.
        assert_eq!(object["fellBackForAppId"], serde_json::json!(""));
        assert_eq!(object["boundHostingId"], serde_json::json!(""));
        assert_eq!(
            object["placementId"],
            serde_json::json!("9c9a2f4e-7b21-4c6a-9e2d-1f0b3d5c7a11")
        );
        assert_eq!(object["orderActionCount"], serde_json::json!(4));
        assert_eq!(object["orderSurfaceDigest"], serde_json::json!("aabbccddeeff0011"));
        assert_eq!(object["regionScope"], serde_json::json!("region"));
        assert_eq!(object["orderSurfaceScope"], serde_json::json!("host"));
        assert_eq!(
            object["regionRect"],
            serde_json::json!({ "x": 120.0, "y": 80.0, "width": 640.0, "height": 360.0 })
        );
        assert_eq!(object["imageTokens"], serde_json::json!(1120));
    }

    /// The real wire shape the WEBVIEW sends deserializes into the record with
    /// the three order-loop values carried verbatim (G-413: feed the wire, not
    /// the authoring type).
    #[test]
    fn the_webview_wire_shape_carries_the_order_loop_receipt_values() {
        let facts: CompanionInjectionSpan =
            serde_json::from_value(webview_payload()).expect("the webview payload deserializes");
        assert_eq!(
            facts.placement_id,
            "9c9a2f4e-7b21-4c6a-9e2d-1f0b3d5c7a11"
        );
        assert_eq!(facts.order_action_count, 4);
        assert_eq!(facts.order_surface_digest, "aabbccddeeff0011");

        // An UNPLACED turn is a real value, not an absent key: `''` / `0` / the
        // empty-table digest still serialize as present fields.
        let unplaced = CompanionInjectionSpan {
            placement_id: String::new(),
            order_action_count: 0,
            order_surface_digest: "empty".to_string(),
            ..facts
        };
        let stored = serde_json::to_value(&unplaced).expect("serialize");
        assert_eq!(stored["placementId"], serde_json::json!(""));
        assert_eq!(stored["orderActionCount"], serde_json::json!(0));
        assert_eq!(stored["orderSurfaceDigest"], serde_json::json!("empty"));
    }

    /// Spec #3243 ST-3 — each of the three new fields is REQUIRED on the wire (no
    /// `serde(default)`). A payload omitting `placementId` would otherwise make a
    /// REAL placement read as unplaced — the plausible-but-wrong value G-511
    /// forbids — so the payload is REFUSED, never defaulted.
    #[test]
    fn the_order_loop_receipt_fields_are_required_and_never_defaulted() {
        for missing in ["placementId", "orderActionCount", "orderSurfaceDigest"] {
            let mut payload = webview_payload();
            payload
                .as_object_mut()
                .expect("object payload")
                .remove(missing);
            assert!(
                serde_json::from_value::<CompanionInjectionSpan>(payload).is_err(),
                "a payload with no `{missing}` must be refused, never defaulted"
            );
        }
    }

    /// Spec #3246 C2 (R-2.3 / R-2.4) — `regionScope` and `orderSurfaceScope` are
    /// REQUIRED on the wire (no `serde(default)`). A payload omitting either is
    /// REFUSED: a defaulted `app` would make a region turn indistinguishable from
    /// its typed equivalent, and a defaulted `host` would report a host-visible
    /// surface for an app whose declarations this webview cannot see (G-511).
    #[test]
    fn the_region_and_scope_receipt_fields_are_required_and_never_defaulted() {
        for missing in ["regionScope", "orderSurfaceScope"] {
            let mut payload = webview_payload();
            payload
                .as_object_mut()
                .expect("object payload")
                .remove(missing);
            assert!(
                serde_json::from_value::<CompanionInjectionSpan>(payload).is_err(),
                "a payload with no `{missing}` must be refused, never defaulted"
            );
        }

        // CONTROL (G-520): `regionRect` is NOT required — dropping it is the
        // whole-app turn, and it is accepted (never fabricated into a 0 rect).
        let mut without_rect = webview_payload();
        without_rect
            .as_object_mut()
            .expect("object payload")
            .remove("regionRect");
        let facts: CompanionInjectionSpan =
            serde_json::from_value(without_rect).expect("a whole-app payload is accepted");
        assert_eq!(facts.region_rect, None);
    }

    /// Spec #3246 C2 (R-2.3) — the closed vocabularies render exactly as the TS
    /// union declares them: `app` / `region` and `host` / `otherWebview`, plus
    /// #3290's `snapshot` / `outline-projection` (kebab-case on the wire).
    #[test]
    fn the_region_and_surface_scopes_use_their_closed_wire_vocabulary() {
        assert_eq!(serde_json::to_value(RegionScope::App).unwrap(), serde_json::json!("app"));
        assert_eq!(
            serde_json::to_value(RegionScope::Region).unwrap(),
            serde_json::json!("region")
        );
        assert_eq!(
            serde_json::to_value(OrderSurfaceScope::Host).unwrap(),
            serde_json::json!("host")
        );
        assert_eq!(
            serde_json::to_value(OrderSurfaceScope::OtherWebview).unwrap(),
            serde_json::json!("otherWebview")
        );
        // Spec #3290 ST-2 — the leg vocabulary, on BOTH sides (the TS
        // `STRUCTURED_LEG_SOURCES` declares exactly these two spellings).
        assert_eq!(
            serde_json::to_value(StructuredLegSource::Snapshot).unwrap(),
            serde_json::json!("snapshot")
        );
        assert_eq!(
            serde_json::to_value(StructuredLegSource::OutlineProjection).unwrap(),
            serde_json::json!("outline-projection")
        );
    }

    /// Spec #3246 C2 (R-2.3, G-413) — `regionRect` is an ABSENT KEY for a
    /// whole-app turn and a PRESENT object for a region turn. Never `null`, never
    /// a fabricated zero rectangle; the receipt's `regionScope` moves with it.
    #[test]
    fn the_region_rect_is_an_absent_key_for_a_whole_app_turn() {
        let whole_app = CompanionInjectionSpan {
            region_scope: RegionScope::App,
            region_rect: None,
            order_surface_scope: OrderSurfaceScope::OtherWebview,
            ..sample()
        };
        let stored = serde_json::to_value(&whole_app).expect("serialize");
        assert!(stored.get("regionRect").is_none(), "no regionRect key: {stored}");
        assert_eq!(stored["regionScope"], serde_json::json!("app"));
        // An installed app's count is a "not visible from here" reading — the
        // scope is present and true at the same time as the count.
        assert_eq!(stored["orderSurfaceScope"], serde_json::json!("otherWebview"));

        // The region turn round-trips its PHYSICAL rectangle verbatim.
        let region = serde_json::to_value(sample()).expect("serialize");
        assert_eq!(
            region["regionRect"],
            serde_json::json!({ "x": 120.0, "y": 80.0, "width": 640.0, "height": 360.0 })
        );
        assert_eq!(region["regionScope"], serde_json::json!("region"));
    }

    /// Spec #3244 ST-6 (AC-4): `imageTokens` is NOT a webview input — the engine
    /// adds it AFTER the turn. A webview payload that omits it deserializes to
    /// `None`, and `completed` fills it from the run; when the engine never ran
    /// the key is ABSENT (G-413), never a fabricated `0`.
    #[test]
    fn the_image_token_readout_is_filled_from_the_run_never_the_webview() {
        // The webview's own payload: every input fact, no imageTokens key.
        let mut facts: CompanionInjectionSpan =
            serde_json::from_value(webview_payload()).expect("the webview payload deserializes");
        assert_eq!(facts.image_tokens, None, "the webview carries no image tokens");

        // The engine's readout fills it (the AC-4 number).
        facts = facts.completed(Some(1120));
        assert_eq!(facts.image_tokens, Some(1120));
        let stored = serde_json::to_value(&facts).expect("serialize");
        assert_eq!(stored["imageTokens"], serde_json::json!(1120));

        // An engine that never ran leaves the key ABSENT — never an invented 0.
        let absent = sample().completed(None);
        let stored = serde_json::to_value(&absent).expect("serialize");
        assert!(
            stored.get("imageTokens").is_none(),
            "an unmeasured turn must not carry an imageTokens key: {stored}"
        );
    }

    /// Spec #3290 ST-2 (G-511): every field of the reshaped structured-leg block is
    /// a REQUIRED wire field — no `serde(default)`. A webview payload omitting any
    /// of them is REFUSED, so a trimmed leg can never be recorded as "not
    /// truncated", a fallback can never read as none, and a leg can never lose its
    /// identity — each a plausible-but-wrong reading G-511 forbids.
    #[test]
    fn the_structured_leg_receipt_fields_are_required_and_never_defaulted() {
        for missing in [
            "structuredLegSource",
            "snapshotComponentCount",
            "snapshotBytes",
            "snapshotDigest",
            "snapshotTruncated",
            "fellBackForAppId",
            "boundHostingId",
        ] {
            let mut payload = webview_payload();
            payload
                .as_object_mut()
                .expect("object payload")
                .remove(missing);
            assert!(
                serde_json::from_value::<CompanionInjectionSpan>(payload).is_err(),
                "a payload with no `{missing}` must be refused, never defaulted"
            );
        }

        // The truncation flag is carried verbatim in both polarities (a real derived
        // value, never a constant).
        for truncated in [false, true] {
            let facts = CompanionInjectionSpan {
                snapshot_truncated: truncated,
                ..sample()
            };
            let stored = serde_json::to_value(&facts).expect("serialize");
            assert_eq!(stored["snapshotTruncated"], serde_json::json!(truncated));
        }

        // CONTROL (G-520): the fallback marker is a REQUIRED STRING that may be
        // `''` — the real "did not fall back" value — and a non-empty app id rides
        // the same key. Neither is an absent key and neither is `null`.
        for marker in ["", "wireframe"] {
            let facts = CompanionInjectionSpan {
                fell_back_for_app_id: marker.to_string(),
                ..sample()
            };
            let stored = serde_json::to_value(&facts).expect("serialize");
            assert_eq!(stored["fellBackForAppId"], serde_json::json!(marker));
        }
    }

    /// Spec #3508 ST-4 (Q-35) — the four app-mode receipt fields are REQUIRED on
    /// the wire under their camelCase keys (no `serde(default)`): a payload omitting
    /// any one is REFUSED, so an app-mode-bearing turn can never be recorded as one
    /// with no app mode (G-511). The CONTROL payload carrying all four deserializes.
    #[test]
    fn the_app_mode_receipt_fields_are_required_and_never_defaulted() {
        // CONTROL (G-520): the full webview payload carrying all four deserializes
        // and round-trips every value verbatim.
        let control: CompanionInjectionSpan =
            serde_json::from_value(webview_payload()).expect("the control payload deserializes");
        assert_eq!(control.app_mode_prompt_bytes, 128);
        assert_eq!(control.app_mode_context_bytes, 512);
        assert_eq!(control.app_mode_context_digest, "ccddeeff00112233");
        assert!(!control.app_mode_context_omitted);

        // Each field omitted → REFUSED (no `serde(default)` on any of the four).
        for missing in [
            "appModePromptBytes",
            "appModeContextBytes",
            "appModeContextDigest",
            "appModeContextOmitted",
        ] {
            let mut payload = webview_payload();
            payload
                .as_object_mut()
                .expect("object payload")
                .remove(missing);
            assert!(
                serde_json::from_value::<CompanionInjectionSpan>(payload).is_err(),
                "a payload with no `{missing}` must be refused, never defaulted"
            );
        }
    }

    /// Spec #3508 ST-4 (Q-35) — the four app-mode values round-trip VERBATIM in
    /// both boolean polarities, zero and non-zero numbers, and empty and non-empty
    /// digests; the stored attributes carry the camelCase keys (never snake_case).
    #[test]
    fn the_app_mode_receipt_values_round_trip_verbatim_under_camel_case_keys() {
        for (prompt_bytes, context_bytes, digest, omitted) in [
            (0_i64, 0_i64, "", false),
            (128_i64, 512_i64, "ccddeeff00112233", true),
            (0_i64, 8192_i64, "", true),
            (4096_i64, 0_i64, "0011223344556677", false),
        ] {
            let facts = CompanionInjectionSpan {
                app_mode_prompt_bytes: prompt_bytes,
                app_mode_context_bytes: context_bytes,
                app_mode_context_digest: digest.to_string(),
                app_mode_context_omitted: omitted,
                ..sample()
            };
            let stored = serde_json::to_value(&facts).expect("serialize");
            assert_eq!(stored["appModePromptBytes"], serde_json::json!(prompt_bytes));
            assert_eq!(stored["appModeContextBytes"], serde_json::json!(context_bytes));
            assert_eq!(stored["appModeContextDigest"], serde_json::json!(digest));
            assert_eq!(stored["appModeContextOmitted"], serde_json::json!(omitted));
            // The camelCase key names are the wire contract; the snake_case field
            // names must never leak into the stored attributes.
            for snake in [
                "app_mode_prompt_bytes",
                "app_mode_context_bytes",
                "app_mode_context_digest",
                "app_mode_context_omitted",
            ] {
                assert!(
                    stored.get(snake).is_none(),
                    "snake_case `{snake}` must not appear: {stored}"
                );
            }
            let parsed: CompanionInjectionSpan =
                serde_json::from_value(stored).expect("the stored attributes round-trip");
            assert_eq!(parsed.app_mode_prompt_bytes, prompt_bytes);
            assert_eq!(parsed.app_mode_context_bytes, context_bytes);
            assert_eq!(parsed.app_mode_context_digest, digest);
            assert_eq!(parsed.app_mode_context_omitted, omitted);
        }
    }

    /// Spec #3290 ST-2 — the leg value both QUALIFIES and is required beside the
    /// snapshot block: a `0` count on an `outline-projection` turn means "this leg
    /// carries no snapshot", never "the app exposes none".
    #[test]
    fn the_leg_value_qualifies_the_snapshot_block() {
        let projection = CompanionInjectionSpan {
            structured_leg_source: StructuredLegSource::OutlineProjection,
            snapshot_component_count: 0,
            snapshot_bytes: 0,
            snapshot_digest: String::new(),
            snapshot_truncated: false,
            fell_back_for_app_id: "qa3244-untaught".to_string(),
            ..sample()
        };
        let stored = serde_json::to_value(&projection).expect("serialize");
        assert_eq!(stored["structuredLegSource"], serde_json::json!("outline-projection"));
        assert_eq!(stored["snapshotComponentCount"], serde_json::json!(0));
        assert_eq!(stored["snapshotBytes"], serde_json::json!(0));
        assert_eq!(stored["snapshotDigest"], serde_json::json!(""));
        // The removal gate's population names the app.
        assert_eq!(stored["fellBackForAppId"], serde_json::json!("qa3244-untaught"));
    }

    /// Freshness (AC-3): two records of the SAME facts still differ by identity —
    /// a distinct `span_id` (and trace) per call, so two turns are never merged by
    /// `telemetry_spans`' primary key.
    #[test]
    fn every_record_gets_its_own_span_identity() {
        let facts = sample();
        let first = injection_span_record(&facts);
        let second = injection_span_record(&facts);
        assert_ne!(
            first.span_id, second.span_id,
            "each turn must be its own row (AC-3)"
        );
        assert_ne!(first.trace_id, second.trace_id);
    }
}
