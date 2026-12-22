/**
 * Spec #3466 ST-1 — the catalogue projection of an application's DECLARED order
 * surface, its model-facing tool definitions and the bounded model-context text.
 *
 * The companion turn carries this catalogue as ONE additional `system` message
 * so the model selects declared action ids and fills arguments without guessing,
 * and so the honest empty / not-visible cases are explicit in the same message
 * (AC2 deterministic half, AC5 deterministic half).
 *
 * ## Purity
 *
 * This module is pure: no React, no DOM, no IPC, no module state of its own. It
 * reads ONLY the in-memory order-surface and application-description registries
 * (synchronous, O(actions)), and its rendered text is bounded by
 * `ORDER_CATALOGUE_MAX_BYTES` UTF-8 bytes.
 *
 * `companionDispatch.ts` receives the built `OrderCatalogue` object as an ask
 * option; it never reads the registry as a value.
 */

import { classifyOrderAction, readOrderSurface } from './actionRisk';
import type { OrderRiskClass } from './actionRisk';
import { locateAppDescriptionSource } from '../app-intelligibility/description';
import type { FredoOrderActionArgument } from './orderActions';
import type { OrderSurfaceScope } from '../app-intelligibility/injection';

/** Hard upper bound on the rendered catalogue text, in UTF-8 bytes. */
export const ORDER_CATALOGUE_MAX_BYTES = 8192;

/** The catalogue message's header token (followed by ` (<appName> / <appId>):`). */
export const ORDER_CATALOGUE_HEADER = 'APP ACTION CATALOGUE';

/** The zero-actions host marker — NEVER rendered for an other-webview app. */
export const ORDER_CATALOGUE_EMPTY_MARKER = 'DECLARED ACTIONS: none';

/** The installed-origin marker — the declarations live in another webview. */
export const ORDER_CATALOGUE_OTHER_WEBVIEW_MARKER =
  'DECLARED ACTIONS: not visible from this webview';

/** The truncation marker's prefix (followed by ` <shown> of <total> actions shown`). */
export const ORDER_CATALOGUE_TRUNCATED_PREFIX = 'CATALOGUE TRUNCATED:';

/**
 * The JSON-schema-shaped parameter block derived from an action's declared
 * arguments: one property per arg (its declared type) and `required` naming
 * only the args declared required.
 */
export interface AgentOrderActionParameters {
  readonly type: 'object';
  readonly properties: Readonly<
    Record<string, { readonly type: 'string' | 'number' | 'boolean' }>
  >;
  readonly required: readonly string[];
}

/** One declared action as the model and the bridge see it. */
export interface OrderCatalogueEntry {
  readonly id: string;
  readonly label: string;
  readonly description: string;
  /** The declaration's classification (`classifyOrderAction`), never model data. */
  readonly risk: OrderRiskClass;
  readonly undoable: boolean;
  readonly consequence: string | null;
  /** Declaration order, verbatim. */
  readonly args: readonly FredoOrderActionArgument[];
  /** Derived from `args` (one property per arg, required names only required args). */
  readonly parameters: AgentOrderActionParameters;
}

/** One model-facing tool definition: the action id is its `name`. */
export interface AgentOrderToolDefinition {
  readonly name: string;
  readonly label: string;
  readonly description: string;
  readonly parameters: AgentOrderActionParameters;
}

/**
 * The catalogue of a bound application: its identity, the registry-derived
 * scope (`host` = this webview holds the app's declared surface, or the app is
 * not an installed-origin one; `otherWebview` = an installed-origin app whose
 * declarations are NOT registered in this webview) and its declared actions in
 * declaration order (empty when it declares none).
 */
export interface OrderCatalogue {
  readonly appId: string;
  readonly appName: string;
  readonly scope: OrderSurfaceScope;
  readonly actions: readonly OrderCatalogueEntry[];
}

/** Derive `{ type:'object', properties, required }` from the declared args. */
function deriveParameters(args: readonly FredoOrderActionArgument[]): AgentOrderActionParameters {
  const properties: Record<string, { readonly type: 'string' | 'number' | 'boolean' }> = {};
  const required: string[] = [];
  for (const argument of args) {
    properties[argument.name] = { type: argument.type };
    if (argument.required) required.push(argument.name);
  }
  return { type: 'object', properties, required };
}

/**
 * The ONE scope predicate for the target app (Spec #3572 ST-4 — R-3a/R-3b): can
 * THIS webview see the app's declared order surface?
 *
 * Registry presence first — a registered surface (including an installed app's
 * declaration registered in its own host window) is visible HERE, so the scope
 * is `host` and the catalogue renders its declared actions. Origin is only the
 * UNREGISTERED fallback: an installed-origin app holding no registered surface
 * reads `otherWebview` (its declarations live in another webview — honest "not
 * visible from here"), while a built-in or unknown app holding no registered
 * surface reads `host` (its zero actions are a real "declares none" reading, not
 * an invisibility one). The fallback is required (D-3): a registry-presence-only
 * rule would flip every built-in app that declares no order surface into
 * `otherWebview` and conflate the two honesty markers.
 *
 * The catalogue (`buildOrderCatalogue`) and the injection receipt
 * (`buildCompanionInjectionFacts`) both call THIS predicate, so the receipt's
 * `orderSurfaceScope` agrees with the catalogue for the same registry state.
 */
export function orderSurfaceScopeFor(appId: string): OrderSurfaceScope {
  if (readOrderSurface(appId) !== null) return 'host';
  return locateAppDescriptionSource(appId)?.origin === 'installed' ? 'otherWebview' : 'host';
}

/**
 * Build the catalogue for `appId`. Reads the declared surface from the
 * in-memory registry and derives the scope through the shared
 * `orderSurfaceScopeFor` predicate (registry presence first, origin only as the
 * unregistered fallback):
 *
 *   - a registered surface (built-in OR installed-origin) → `scope: 'host'` with
 *     one entry per declared action, in declaration order, classified by
 *     `classifyOrderAction`;
 *   - an installed-origin app with NO registered surface → `scope: 'otherWebview'`
 *     with `actions: []` (the declarations are never borrowed from another
 *     webview's table);
 *   - any other unregistered app (built-in or unknown id) → `scope: 'host'` with
 *     `actions: []` (`DECLARED ACTIONS: none`).
 */
export function buildOrderCatalogue(appId: string, appName: string): OrderCatalogue {
  const surface = readOrderSurface(appId);
  const scope: OrderSurfaceScope = orderSurfaceScopeFor(appId);
  const actions: OrderCatalogueEntry[] =
    surface === null
      ? []
      : surface.actions.map((action) => {
          const classification = classifyOrderAction(action);
          return {
            id: action.id,
            label: action.label,
            description: action.description,
            risk: classification.risk,
            undoable: classification.undoable,
            consequence: classification.consequence,
            args: [...action.args],
            parameters: deriveParameters(action.args),
          };
        });
  return { appId, appName, scope, actions };
}

/**
 * One model-facing tool definition per declared action, in declaration order,
 * carrying the derived parameter schema. `name === entry.id`.
 */
export function orderCatalogueToolDefinitions(
  catalogue: OrderCatalogue,
): readonly AgentOrderToolDefinition[] {
  return catalogue.actions.map((entry) => ({
    name: entry.id,
    label: entry.label,
    description: entry.description,
    parameters: entry.parameters,
  }));
}

/** The rendered header line: `APP ACTION CATALOGUE (<appName> / <appId>):`. */
function catalogueHeaderLine(catalogue: OrderCatalogue): string {
  return `${ORDER_CATALOGUE_HEADER} (${catalogue.appName} / ${catalogue.appId}):`;
}

/** The rendered `args=` field: `name:type(required|optional), ...` or `none`. */
function formatArgsField(args: readonly FredoOrderActionArgument[]): string {
  if (args.length === 0) return 'none';
  return args
    .map((argument) => `${argument.name}:${argument.type}(${argument.required ? 'required' : 'optional'})`)
    .join(', ');
}

/** The rendered action line, in the exact contract field order. */
function formatActionLine(entry: OrderCatalogueEntry): string {
  return (
    `- ${entry.id} | label=${entry.label} | risk=${entry.risk} | ` +
    `undoable=${entry.undoable ? 'true' : 'false'} | ` +
    `consequence=${entry.consequence === null ? 'none' : entry.consequence} | ` +
    `args=${formatArgsField(entry.args)} | description=${entry.description}`
  );
}

/** The closing binding RULE line, with the app's own name substituted. */
function ruleLine(catalogue: OrderCatalogue): string {
  return (
    `RULE: Select ONLY an action id listed above in the order skill. ` +
    `If no listed action can carry out the request, say plainly that ${catalogue.appName} ` +
    `cannot do that and call the order skill for nothing.`
  );
}

/** The explicit truncation marker naming the true shown/total counts. */
function truncationMarker(shown: number, total: number): string {
  return `${ORDER_CATALOGUE_TRUNCATED_PREFIX} ${shown} of ${total} actions shown`;
}

/**
 * Render the catalogue message text for one bound application (R-2a, R-2f,
 * R-5a, R-5c). Deterministic, declaration-ordered, bounded by
 * `ORDER_CATALOGUE_MAX_BYTES` UTF-8 bytes:
 *
 *   - otherWebview → `DECLARED ACTIONS: not visible from this webview` plus the
 *     honesty helper (never the zero-actions marker);
 *   - zero-actions host → `DECLARED ACTIONS: none` plus the plain statement;
 *   - otherwise one line per action in declaration order + the closing RULE.
 *
 * When the full action list would exceed the bound, whole action lines are
 * dropped from the tail while the header stays, and an explicit truncation
 * marker with the true counts is appended (the header + marker + RULE always
 * stay within the bound — the catalogue is never silently omitted or clipped).
 */
export function buildOrderCatalogueContext(catalogue: OrderCatalogue): string {
  const header = catalogueHeaderLine(catalogue);

  if (catalogue.scope === 'otherWebview') {
    return [
      header,
      ORDER_CATALOGUE_OTHER_WEBVIEW_MARKER,
      "The companion cannot read this app's declared actions from this webview and must not claim the app cannot do something.",
    ].join('\n');
  }

  if (catalogue.actions.length === 0) {
    return [
      header,
      ORDER_CATALOGUE_EMPTY_MARKER,
      `${catalogue.appName} declares no actions; say plainly it cannot do that and call the order skill for nothing.`,
    ].join('\n');
  }

  const actionLines = catalogue.actions.map(formatActionLine);
  const rule = ruleLine(catalogue);
  const total = actionLines.length;

  const full = [header, ...actionLines, rule].join('\n');
  if (utf8ByteLengthOf(full) <= ORDER_CATALOGUE_MAX_BYTES) return full;

  // Drop whole action lines from the tail in declaration order until the
  // header + shown lines + marker + RULE fit the bound. The marker names the
  // TRUE counts so the omission is explicit, never silent.
  for (let shown = total - 1; shown >= 0; shown -= 1) {
    const candidate = [
      header,
      ...actionLines.slice(0, shown),
      truncationMarker(shown, total),
      rule,
    ].join('\n');
    if (utf8ByteLengthOf(candidate) <= ORDER_CATALOGUE_MAX_BYTES) return candidate;
  }
  // Defensive floor (header + marker + RULE): only reachable for a pathologically
  // long app identity; the header and marker are still preserved.
  return [header, truncationMarker(0, total), rule].join('\n');
}

/**
 * UTF-8 byte length of `text`. Uses `TextEncoder` (a standard, dependency-free
 * runtime primitive — no DOM access) so multi-byte characters are measured in
 * BYTES, never UTF-16 units.
 */
function utf8ByteLengthOf(text: string): number {
  return new TextEncoder().encode(text).length;
}
