/**
 * Spec #3244 ST-4 — the per-turn injection record (the live receipt).
 * Extended by Spec #3243 ST-3 with the order loop's three per-turn facts.
 * Extended by Spec #3246 C2 with the region scope + the order-surface scope.
 * Reshaped by Spec #3290 ST-2: the four `simplifiedHtml*` fields retire and the
 * receipt states which LEG produced the structured input, its size/digest/
 * truncation, and whether the whole-app turn fell back (the removal gate).
 *
 * # Why this module exists
 *
 * AC-2 / AC-3 / AC-4 are runtime observables, and `telemetry_logs` is NOT an
 * accepted live receipt (known gate gap M9). So the plan emits a **per-turn
 * injection span** carrying the turn's injection facts — and this module is the
 * ONE place those facts are derived from the turn's own inputs (never
 * hand-authored, R-4b).
 *
 * The facts ride the existing structured-status turn as an optional argument
 * (`LlmChatWithStatusOptions.injection` → the Rust `llm_chat_with_status`), which
 * persists them into `telemetry_spans` as `span_name = "companion.injection"`.
 * The QA reads that span set back to assert the description reached the turn, the
 * pair's size, and freshness between turns.
 *
 * # The negative witness (AC-5 / R-5b)
 *
 * `taught` and `perAppEntries` are read from the description+pair path's own
 * per-app enablement declaration — [`PAIR_PATH_PER_APP_SOURCES`] — which is EMPTY
 * by design: the path resolves EVERY app from `resolveAppDescription` + the host
 * capture seam and consults no per-app table. Scoped claim: this is the
 * description+pair path only, NOT a claim that Fredo has no per-app code for any
 * app (`mission-monitor` carries a per-app GROUNDING registrar —
 * `MissionMonitorPanel.tsx:881` — which is selection metadata, not enablement).
 *
 * # The order-loop facts (Spec #3243 ST-3; AC-4 / R-4a)
 *
 * Three REQUIRED fields turn AC-4 from an invariant you can only read in the
 * source into a run-derived receipt:
 *
 *   - `placementId` — the placement identity this turn belongs to (`''` when
 *     Fredo is not placed, which is the ungrounded composer's published
 *     contract). Read from the module-scoped placement store at build time, so
 *     every turn carries the identity it actually ran under and two placements
 *     can never share one — with no per-call-site wiring to forget;
 *   - `orderActionCount` / `orderSurfaceDigest` — how many actions the target app
 *     DECLARES and a content digest of that table (`0` / the empty-table digest
 *     when it declares none).
 *
 * All three are REQUIRED on the wire with no `serde(default)` on the Rust side: a
 * defaulted `''` would make a real placement read as unplaced, which is exactly
 * the plausible-but-wrong number the receipt exists to prevent (G-511).
 *
 * # The region scope, and the order-surface scope (Spec #3246 C2)
 *
 * Three more fields make the receipt honest about WHAT it read and HOW MUCH of it
 * the host could see:
 *
 *   - `regionScope` (`'app' | 'region'`, REQUIRED) — the turn's screen-read scope
 *     (R-2.3). Derived from the presence of the physical `regionRect` (one source,
 *     so the scope and the rectangle can never disagree), never from a call-site
 *     flag that could be stale;
 *   - `regionRect` (physical px) — ABSENT KEY iff the turn is whole-app (G-413),
 *     never `null` and never `0`;
 *   - `orderSurfaceScope` (`'host' | 'otherWebview'`, REQUIRED) — can the HOST
 *     webview see this app's declared order surface (R-2.4)? A `0` count on an
 *     `otherWebview` app means "not visible from the host", never "declares
 *     none" (FINDING #3245-1).
 *
 * The declared surface is read HERE, inside the builder (`readOrderSurface`), for
 * the same reason `placementId` is: a call site that had to remember to pass it
 * forgot, and the production receipt carried `orderActionCount: 0` for an app
 * that declares four actions. Spec #3572 ST-4: the scope is derived from REGISTRY
 * PRESENCE through the shared `orderSurfaceScopeFor` predicate — origin only as
 * the unregistered fallback — never inferred from the count it qualifies, and
 * never from origin alone (a registered installed surface reads `host` with its
 * declared count; an unregistered installed-origin app reads `otherWebview`).
 *
 * Pure by construction: no React, no DOM, no IPC, no side effects. The only state
 * it reads is the run's own module-scoped state — the placement store and the
 * declared order-surface registry.
 *
 * # The app-mode receipt facts (Spec #3508 ST-3)
 *
 * Four REQUIRED fields prove what the bound turn's app-mode option actually
 * carried (G-511) — derived from the turn's OWN `appMode` option, never from a
 * registry read:
 *
 *   - `appModePromptBytes` — UTF-8 bytes of the control prompt that crossed; `0`
 *     when the turn carried no app mode;
 *   - `appModeContextBytes` — UTF-8 bytes of the serialized context that crossed;
 *     `0` when none or omitted;
 *   - `appModeContextDigest` — `contentDigest` of the same context bytes; `''`
 *     when none or omitted;
 *   - `appModeContextOmitted` — true iff the over-cap omission marker crossed.
 *
 * REQUIRED on the wire with no `serde(default)` on the Rust side: a defaulted
 * `0` would make an app-mode-bearing turn read as one with no app mode.
 */

import { readPlacement } from '../placement/placementStore';
import { readOrderSurface } from '../order/actionRisk';
import { orderSurfaceScopeFor } from '../order/orderCatalogue';
import type { AppModeTurnData } from '../app-agent/appMode';
import type { RegionScope } from './regionSelection';
import { contentDigest, utf8ByteLength } from './screenOutline';
import {
  serializeStructuredLeg,
  structuredLegDigest,
  structuredLegSource,
  type StructuredLeg,
  type StructuredLegSource,
} from './screenSnapshot';

/**
 * Can the HOST webview see the target's declared order surface? CLOSED, exactly
 * two members (R-2.4).
 */
export const ORDER_SURFACE_SCOPES = ['host', 'otherWebview'] as const;

/** One member of {@link ORDER_SURFACE_SCOPES}. */
export type OrderSurfaceScope = (typeof ORDER_SURFACE_SCOPES)[number];

/**
 * A rectangle in PHYSICAL pixels — the capture's own unit, and therefore the
 * receipt's. (The CSS-px region the user drew is `ScreenRegion`; the conversion
 * happens ONCE, at the capture seam.)
 */
export interface InjectionRegionRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/**
 * The declared order surface of the app a turn is aimed at, as the receipt needs
 * it (`0` actions / the empty digest when the app declares none).
 *
 * Structurally typed on purpose: the order surface's own declaration
 * (`shared/order/orderActions.ts`) is assignable to this, so the digest covers
 * exactly the three identity fields the receipt names (`id`, `risk`, `undoable`)
 * and is unaffected by a declaration gaining unrelated fields.
 */
export interface OrderSurfaceFactSource {
  readonly actions: readonly {
    readonly id: string;
    readonly risk: string;
    readonly undoable: boolean;
  }[];
}

/**
 * The `orderSurfaceDigest` value for an app that declares NO order surface.
 *
 * A constant derived from the canonical empty table (never a hand-typed hex
 * string), so the "declares none" reading is recomputable from this module.
 */
export const EMPTY_ORDER_SURFACE_DIGEST: string = contentDigest(
  canonicalOrderSurface({ actions: [] }),
);

/**
 * The canonical serialization of a declared order surface: one `[id, risk,
 * undoable]` triple per action, in declaration (offer) order.
 *
 * Declaration order is part of the surface's identity — it is the order the
 * model is offered — so it is preserved here rather than sorted.
 */
function canonicalOrderSurface(surface: OrderSurfaceFactSource): string {
  return JSON.stringify(surface.actions.map((action) => [action.id, action.risk, action.undoable]));
}

/**
 * The injection facts of ONE companion turn — the payload the Rust
 * `llm_chat_with_status` persists as the `companion.injection` span.
 */
export interface CompanionInjectionFacts {
  readonly appId: string;
  /** Did the description+pair path resolve the target per-app? */
  readonly taught: boolean;
  /** How many per-app enablement entries the path consulted. */
  readonly perAppEntries: number;
  readonly descriptionBytes: number;
  readonly screenshotBytes: number;
  /**
   * Which leg produced this turn's structured input (Spec #3290 ST-2; REQ-3).
   * CLOSED, two members. REQUIRED on the wire, never defaulted: it is what makes
   * `snapshotComponentCount: 0` readable as "a snapshot with no components"
   * instead of "this leg carries no snapshot at all" (G-511).
   */
  readonly structuredLegSource: StructuredLegSource;
  /**
   * The POST-fit component count of the snapshot leg (Spec #3290 ST-2) — `0` iff
   * this leg is not a snapshot, which is why it is only readable beside
   * `structuredLegSource`.
   */
  readonly snapshotComponentCount: number;
  /** UTF-8 bytes of the serialized snapshot leg — `0` iff not a snapshot leg. */
  readonly snapshotBytes: number;
  /** Content digest of the same bytes — `''` iff not a snapshot leg. */
  readonly snapshotDigest: string;
  /**
   * Did the snapshot bound bite this leg (Spec #3290 ST-2) — the leg's own
   * truncation flag, carried so a trimmed turn is readable from the span. A
   * shortened list with `false` here is the defect this field exists to catch.
   * REQUIRED on the wire, never defaulted.
   */
  readonly snapshotTruncated: boolean;
  readonly screenshotDigest: string;
  /**
   * The placement identity this turn belongs to (Spec #3243 ST-3; R-4a) — `''`
   * when Fredo is not placed. REQUIRED on the wire, never defaulted.
   */
  readonly placementId: string;
  /**
   * How many actions the target app DECLARES for orders (Spec #3243 ST-3; R-1a)
   * — `0` when it declares none. REQUIRED on the wire, never defaulted.
   */
  readonly orderActionCount: number;
  /**
   * A content digest of the declared order-surface table (Spec #3243 ST-3) — the
   * empty-table digest when the app declares none. REQUIRED on the wire, never
   * defaulted.
   */
  readonly orderSurfaceDigest: string;
  /**
   * The turn's screen-read scope (Spec #3246 C2; R-2.3) — `'app'` for a whole-app
   * turn, `'region'` when the pair was scoped to an indicated rectangle.
   * REQUIRED on the wire, never defaulted.
   */
  readonly regionScope: RegionScope;
  /**
   * The PHYSICAL rectangle the capture was cropped to (Spec #3246 C2; R-2.3).
   * ABSENT KEY for a whole-app turn (G-413) — never `null`, never `0`.
   */
  readonly regionRect?: InjectionRegionRect;
  /**
   * Can the HOST webview see this app's declared order surface (Spec #3246 C2;
   * R-2.4)? REQUIRED on the wire, never defaulted: beside `orderActionCount`, it
   * is what makes a `0` readable as "not visible from here" instead of "declares
   * none" (FINDING #3245-1).
   */
  readonly orderSurfaceScope: OrderSurfaceScope;
  /**
   * The app whose legacy projection this WHOLE-APP turn fell back to (Spec #3290
   * ST-2/ST-3; REQ-4). REQUIRED on the wire, never defaulted: `''` means "did not
   * fall back" — a real value, never an absent key and never `null`.
   *
   * This field IS the removal gate. A fallback served silently would leave `''`
   * where an app id belongs, so the census would count zero while the legacy leg
   * was still in service — the false zero the field exists to prevent (G-511).
   * A REGION turn also reads `''`: its projection is its own reading subject, not a
   * fallback, and counting it would make the gate unreachable.
   */
  readonly fellBackForAppId: string;
  /**
   * The bound hosting identity this turn addressed (Spec #3290 ST-2). Lands here at
   * `''` so the two-sided wire changes ONCE; only #3350's binding seam ever
   * populates it. REQUIRED, never an absent key.
   */
  readonly boundHostingId: string;
  /**
   * Spec #3508 ST-3 — UTF-8 bytes of the app-mode control prompt that crossed
   * this turn's app-mode system message; `0` when the turn carried no app mode.
   * REQUIRED on the wire, never defaulted.
   */
  readonly appModePromptBytes: number;
  /**
   * Spec #3508 ST-3 — UTF-8 bytes of the serialized app-mode context that
   * crossed; `0` when none or when the over-cap omission marker crossed instead.
   * REQUIRED on the wire, never defaulted.
   */
  readonly appModeContextBytes: number;
  /**
   * Spec #3508 ST-3 — `contentDigest` of the same context bytes; `''` when none
   * or omitted. The freshness witness: a changed provider value yields a new
   * digest across turns. REQUIRED on the wire, never defaulted.
   */
  readonly appModeContextDigest: string;
  /**
   * Spec #3508 ST-3 — true iff the over-cap omission marker crossed (the turn's
   * `contextOmitted` flag). REQUIRED on the wire, never defaulted: a defaulted
   * `false` would make an omitted turn read as a context-bearing one (G-511).
   */
  readonly appModeContextOmitted: boolean;
}


/**
 * The description+pair path's per-app enablement sources.
 *
 * EMPTY by design. The path resolves a target app — built-in OR installed —
 * from `resolveAppDescription` (ST-1) plus the host capture seam (ST-3), and
 * consults no per-app table. This declaration is the ONE enumeration of the
 * path's per-app enablement, so a source added here would flip the witness and
 * the QA source-sweep (R-5b) would redden.
 */
export const PAIR_PATH_PER_APP_SOURCES: readonly string[] = Object.freeze([]);

/** The witness: does the description+pair path resolve the target per-app? */
export function pairPathTaught(): boolean {
  return PAIR_PATH_PER_APP_SOURCES.length > 0;
}

/** The witness: how many per-app entries the path consulted. */
export function pairPathPerAppEntries(): number {
  return PAIR_PATH_PER_APP_SOURCES.length;
}

/** The turn inputs the facts are derived from. */
export interface CompanionInjectionInput {
  readonly appId: string;
  /** The resolved description injected into the turn, when one was. */
  readonly description?: string;
  /** The turn's structured input — exactly ONE leg (Spec #3290 ST-1). */
  readonly structured: StructuredLeg;
  readonly screenshotPngBase64: string;
  /**
   * The PHYSICAL rectangle the capture was cropped to, when the turn was scoped
   * to a region (Spec #3246 C2; R-2.3). ABSENT ⇔ the turn is whole-app, which is
   * what makes `regionScope: 'app'` TRUE rather than assumed.
   */
  readonly regionRect?: InjectionRegionRect;
  /**
   * Spec #3293 ST-3 round 3 (P-5) — the hosting identity the turn was BOUND to,
   * when it grounded on a whole binding. Slice 1 IS the producer #3350's seam
   * declared: a bound turn names the hosting that was read; an unbound / mention /
   * geometry turn lands `''` (ABSENT ⇔ no binding, and `''` is the wire's real
   * "not bound" value — never a `null`).
   */
  readonly boundHostingId?: string;
  /**
   * Spec #3508 ST-3 — the app-mode data the turn carried, from the turn's OWN
   * ask option (never a registry read). ABSENT when the turn carried no app
   * mode (an unbound / mention / geometry / home turn, or a bound turn over an
   * app that registered none), which lands the four app-mode facts at their
   * real zero values (`0` / `0` / `''` / `false`).
   */
  readonly appMode?: AppModeTurnData;
}

/**
 * Derive the injection facts from the turn's OWN inputs (R-4b: the numbers come
 * from the run, never a constant). Byte counts are UTF-8 bytes of exactly what
 * crossed into the turn; digests are content fingerprints of the same values.
 *
 * Two facts are resolved HERE, from the run's own state, so no call site can
 * forget them (FINDING #3245-1):
 *
 *   - the placement identity (`readPlacement`, AC-4's receipt) — the placement
 *     the turn actually ran under rather than a value passed in stale; and
 *   - the declared order surface (`readOrderSurface`), with `orderSurfaceScope`
 *     derived through the shared `orderSurfaceScopeFor` predicate — registry
 *     presence first, origin only as the unregistered fallback — so the receipt
 *     agrees with the catalogue: a registered installed surface reads `host`
 *     with its declared count/digest; an unregistered installed-origin app reads
 *     `otherWebview` (its `0` is a "not visible from here" reading, never a
 *     "declares none" one); a built-in or unknown app with no registration reads
 *     `host` with `0` / the empty-table digest.
 *
 * Spec #3290 ST-2 — the four `simplifiedHtml*` fields are gone. The leg's identity,
 * size, digest and truncation are derived from the ONE serialization the message
 * carries (`serializeStructuredLeg`), and the `snapshot*` block reads `0` / `0` /
 * `''` / `false` exactly when the leg is NOT a snapshot — which is why
 * `structuredLegSource` is REQUIRED beside it.
 */
export function buildCompanionInjectionFacts(
  input: CompanionInjectionInput,
): CompanionInjectionFacts {
  const leg = input.structured;
  const legJson = serializeStructuredLeg(leg);
  const placement = readPlacement();

  // R-2.4 — Spec #3572 ST-4: the scope derives from REGISTRY PRESENCE through the
  // ONE shared predicate (origin only as the unregistered fallback), so the
  // receipt agrees with `buildOrderCatalogue` for the same registry state and is
  // never inferred from the count it qualifies.
  const orderSurfaceScope: OrderSurfaceScope = orderSurfaceScopeFor(input.appId);
  const orderSurface =
    orderSurfaceScope === 'host' ? readOrderSurface(input.appId) : null;
  const regionRect = input.regionRect;

  // Spec #3508 ST-3 — the four app-mode facts derive from the turn's OWN
  // `appMode` option (never a registry read): the prompt bytes and the context
  // bytes/digest of exactly what crossed, and whether the over-cap omission
  // marker crossed instead of any context text.
  const appMode = input.appMode;
  const appModeContext = appMode === undefined ? null : appMode.context;
  const appModeContextOmitted = appMode !== undefined && appMode.contextOmitted === true;
  const appModeContextCrossed = appModeContext !== null && !appModeContextOmitted;

  return {
    appId: input.appId,
    taught: pairPathTaught(),
    perAppEntries: pairPathPerAppEntries(),
    descriptionBytes: utf8ByteLength(input.description ?? ''),
    screenshotBytes: utf8ByteLength(input.screenshotPngBase64),
    structuredLegSource: structuredLegSource(leg),
    // The snapshot block reads its REAL zeroes when the leg is a projection: a `0`
    // is meaningful only beside the leg value (the same construction that makes
    // `orderActionCount: 0` readable beside `orderSurfaceScope`).
    snapshotComponentCount: leg.leg === 'snapshot' ? leg.snapshot.components.length : 0,
    snapshotBytes: leg.leg === 'snapshot' ? utf8ByteLength(legJson) : 0,
    snapshotDigest: leg.leg === 'snapshot' ? structuredLegDigest(leg) : '',
    snapshotTruncated: leg.leg === 'snapshot' ? leg.truncated : false,
    screenshotDigest: contentDigest(input.screenshotPngBase64),
    placementId: placement === null ? '' : placement.placementId,
    orderActionCount: orderSurface === null ? 0 : orderSurface.actions.length,
    orderSurfaceDigest:
      orderSurface === null
        ? EMPTY_ORDER_SURFACE_DIGEST
        : contentDigest(canonicalOrderSurface(orderSurface)),
    // R-2.3 — the scope DERIVES from the rectangle's presence (one source), so a
    // `'region'` scope without its rect, or an `'app'` scope with one, is
    // unrepresentable.
    regionScope: regionRect === undefined ? 'app' : 'region',
    ...(regionRect === undefined ? {} : { regionRect }),
    orderSurfaceScope,
    // REQ-4 — the removal-gate witness, DERIVED from the turn's own leg and its
    // own scope, so no call site can forget it: a WHOLE-APP turn whose leg is the
    // legacy projection fell back (and names its app); a REGION turn takes the
    // projection as its own reading subject and did NOT fall back; a snapshot turn
    // did not fall back either. `''` is the real "did not fall back" value.
    fellBackForAppId:
      leg.leg === 'outline-projection' && regionRect === undefined ? input.appId : '',
    // Spec #3293 ST-3 round 3 (P-5) — the bound turn names the hosting it read;
    // an unbound / mention / geometry turn lands `''` (the wire's real "not bound"
    // value). #3350's seam declared this field; slice 1 IS its producer.
    boundHostingId: input.boundHostingId ?? '',
    // Spec #3508 ST-3 — the app-mode receipt: `0` / `0` / `''` / `false` are the
    // real "no app mode" values, derived from the turn's own option.
    appModePromptBytes: appMode === undefined ? 0 : utf8ByteLength(appMode.prompt),
    appModeContextBytes:
      appModeContextCrossed && appModeContext !== null ? utf8ByteLength(appModeContext) : 0,
    appModeContextDigest:
      appModeContextCrossed && appModeContext !== null ? contentDigest(appModeContext) : '',
    appModeContextOmitted,
  };
}
