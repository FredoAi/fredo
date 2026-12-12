/**
 * Spec #3295 ST-1 — the bound-target resolver (AC4's seam).
 *
 * The dispatcher needs ONE typed answer to *"which terminal session is Fredo
 * bound to"*, and it must be derivable without ever looking at focus, at "the
 * only session", or at a model-supplied id. `readBoundTerminalSession()` is that
 * answer: the intersection of
 *
 *   1. the binding the HOST recorded (#3293 — `{appId, hostingId}`, read through
 *      the per-webview mirror `shared/companion/companionBindingStore.ts`),
 *   2. THIS webview's own identity (`readHostingWebviewId()`, the Tauri label),
 *   3. what the terminal surface PUBLISHED for that hosting — the session it is
 *      showing right now ([`publishTerminalSelection`], called by
 *      `TerminalWindow`'s own mount).
 *
 * ## The four states are the SHIPPED absence vocabulary, reused
 *
 * `present` / `unestablished` / `unreachable` / `absent` (the same four states
 * the pipeline's own KPI reader ships for an absence reading: *never
 * established* · *exists, cannot be read* · *reachable, nothing there* ·
 * *measured*). This module adds no fifth state and no "unknown": every refusal
 * is one of the three absence members, and `sessionId` is `''` for EVERY
 * non-present state — never `null`, never a fabricated id.
 *
 * ## The resolution is an ORDERED pure function, and the order is load-bearing
 *
 * [`resolveBoundTerminalTarget`] takes the binding, this webview's identity and a
 * registry READER as arguments, and consults them in a fixed order:
 *
 *   1  no binding, or a PARTIAL one (blank `appId` / blank `hostingId`) → `unestablished`
 *   2  a whole binding to another application                        → `unestablished`
 *   3  a whole terminal binding naming ANOTHER hosting               → `unreachable`
 *   4  no registry entry for this hosting (nothing mounted here)      → `unestablished`
 *   5  an entry whose `sessionId` is BLANK — `null` or `''` (nothing  → `absent`
 *      live to address)
 *   6  otherwise                                                      → `present`
 *
 * Steps 1–2 return BEFORE the registry is consulted. That is not an
 * optimisation: a malformed or foreign binding must not be able to *reach* the
 * registry at all, or a later refactor could quietly widen a partial binding back
 * onto some session. The driven leg in
 * `__tests__/boundSession.test.ts` feeds a reader that COUNTS its calls and
 * requires 0 for those two steps.
 *
 * The C2 correction is step 4 vs step 5: a whole binding that names THIS webview
 * while no terminal surface is mounted here never established an address, so it
 * reads `unestablished` — `absent` is reserved for a terminal that IS here and
 * has no session to address, and `unreachable` for an address that exists and
 * points at another window.
 *
 * ## Non-goals (binding)
 *
 * Does NOT read or write the binding (`hydrateCompanionBinding` is the HOST
 * event / mount hydration's, never this module's). Does NOT call
 * `list_terminal_sessions` and does NOT fall back to "the only session". Does NOT
 * widen a partial binding. Does NOT touch `shared/companion/grounding.ts` — the
 * terminal's existing grounding publish is left byte-identical. Adds no command,
 * no permission, no capability and no telemetry span.
 *
 * Pure module state + one pure resolver: no React, no I/O.
 */

import type { CompanionBinding } from '../../shared/app-intelligibility/companionBinding';
import { readCompanionBinding } from '../../shared/companion/companionBindingStore';
import {
  readHostingWebviewId,
  type HostingWebviewId,
} from '../../shared/window-system/windowIdentity';
import { TERMINAL_APP_ID } from './presentation';

/* ------------------------------------------------------------------------- */
/* The vocabulary                                                             */
/* ------------------------------------------------------------------------- */

/**
 * The closed target vocabulary, in the shipped order. ONE runtime array; the
 * union below is DERIVED from it, so a fifth state cannot be added without
 * reaching every consumer of the union at once.
 */
export const TERMINAL_TARGET_STATES = [
  'present',
  'unestablished',
  'unreachable',
  'absent',
] as const;

/** Why (or whether) a terminal session could be resolved — see the module header. */
export type TerminalTargetState = (typeof TERMINAL_TARGET_STATES)[number];

/**
 * The ONE typed answer the write path is aimed by.
 *
 * `sessionId` is `''` for EVERY non-present state (the invariant the tests pin),
 * so a caller that skips the `state` check cannot type into a placeholder.
 */
export interface BoundTerminalTarget {
  readonly state: TerminalTargetState;
  /** `''` for every non-`present` state — never `null`, never a fabricated id. */
  readonly sessionId: string;
  /**
   * The binding's hosting the read was made against. `''` when there is no whole
   * binding, and `''` when the whole binding names another APPLICATION (nothing
   * of ours was read). A binding that names the terminal carries its hosting
   * verbatim, including on the `unreachable`/`absent` states.
   */
  readonly hostingId: string;
}

/* ------------------------------------------------------------------------- */
/* The registry — what only the terminal knows: the session it is showing      */
/* ------------------------------------------------------------------------- */

/** One hosting's published selection. `sessionId: null` means "no session". */
export interface TerminalSelectionEntry {
  readonly hostingId: string;
  /**
   * `null` — or a BLANK string — means "no session to address". Only a non-blank
   * id is `present`: a `present` state may never carry `''`, or a caller that
   * trusts `state` alone would aim a write at an empty id.
   */
  readonly sessionId: string | null;
}

/**
 * How the resolver reads the registry. A READER (not a `Map` lookup inline) so
 * the ordering claim — a malformed binding never touches the registry — is
 * observable as a call count rather than asserted by reading the source.
 */
export type TerminalSelectionReader = (hostingId: HostingWebviewId) =>
  TerminalSelectionEntry | null;

/** Module-scoped: the selection each hosting published (one entry per hosting). */
const selections = new Map<string, TerminalSelectionEntry>();

function hostingKey(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/**
 * Publish the session THIS terminal surface is showing for `hostingId`.
 *
 * Called by `TerminalWindow`'s effect (on the LIVE selection's CHANGE, never per
 * render) with `readHostingWebviewId()` and the reconciled id
 * (`sessions.find(s => s.id === selectedId && s.status === 'running')?.id ?? null`).
 * The publisher is the reconciler because this module's resolver is forbidden to
 * call `list_terminal_sessions`: an id that is merely *selected* (a persisted
 * record, a closed session, a client-only `pending-` row) is published as `null`.
 * Module-scoped rather than component state because the resolver runs in a
 * DIFFERENT React tree (the companion's) and must survive the terminal's re-renders.
 *
 * The returned disposer is IDEMPOTENT and STALE-SAFE: a later publish for the
 * same hosting replaces the entry, and the older disposer must not remove the
 * newer entry (the same shape as `registerOrderSurface` / `publishPlacement`).
 */
export function publishTerminalSelection(
  hostingId: string,
  sessionId: string | null,
): () => void {
  const key = hostingKey(hostingId);
  // An unaddressable hosting publishes nothing: a blank key would make every
  // later blank lookup resolve, which is exactly the widening this module
  // refuses.
  if (key === '') return () => {};

  const entry: TerminalSelectionEntry = Object.freeze({
    hostingId: key,
    sessionId: sessionId === null ? null : String(sessionId),
  });
  selections.set(key, entry);

  let disposed = false;
  return () => {
    if (disposed) return;
    disposed = true;
    if (selections.get(key) === entry) selections.delete(key);
  };
}

/** What `hostingId` published, or `null` when nothing is mounted there. */
export function readTerminalSelection(hostingId: string): TerminalSelectionEntry | null {
  const key = hostingKey(hostingId);
  if (key === '') return null;
  return selections.get(key) ?? null;
}

/** Test-only: drop every published selection. Never call from app code. */
export function resetTerminalSelectionsForTests(): void {
  selections.clear();
}

/* ------------------------------------------------------------------------- */
/* The resolver                                                               */
/* ------------------------------------------------------------------------- */

function target(
  state: TerminalTargetState,
  sessionId: string,
  hostingId: string,
): BoundTerminalTarget {
  return { state, sessionId, hostingId };
}

/** `unestablished` with an explicit (possibly empty) hosting. */
function unestablished(hostingId = ''): BoundTerminalTarget {
  return target('unestablished', '', hostingId);
}

/**
 * The six ordered steps, as ONE pure function over its three inputs.
 *
 * Pure by construction: it reads no module state, so a fixture can drive every
 * branch — including the two states a live round cannot easily reach (a foreign
 * binding, a malformed one) — and the registry read count is the reader's.
 */
export function resolveBoundTerminalTarget(
  binding: CompanionBinding | null,
  thisHostingId: HostingWebviewId,
  readSelection: TerminalSelectionReader,
): BoundTerminalTarget {
  // ── Step 1: no binding, or a PARTIAL one. Refused BEFORE any registry read. ──
  if (binding === null || typeof binding !== 'object') return unestablished();
  const appId = hostingKey(binding.appId);
  const bindingHosting = hostingKey(binding.hostingId);
  if (appId === '' || bindingHosting === '') return unestablished();

  // ── Step 2: a whole binding to an application that is not the terminal. ──────
  // NOTE: the binding's app decides, never the ACTION's app — a resolver keyed on
  // the action would type into a live session while Fredo is bound elsewhere.
  if (appId !== TERMINAL_APP_ID) return unestablished();

  // ── Step 3: the terminal EXISTS but renders in another webview. ─────────────
  const here = hostingKey(thisHostingId);
  if (bindingHosting !== here) return target('unreachable', '', bindingHosting);

  // ── Step 4: no terminal surface mounted in THIS webview (C2). ───────────────
  const entry = readSelection(here);
  if (entry === null || typeof entry !== 'object') return unestablished(bindingHosting);

  // ── Step 5: mounted here, with no LIVE session to address. ──────────────────
  // `null` is the publisher's "no session" value, and a BLANK id is the same
  // reading: a `present` state may never carry `''`. Two states produce a blank
  // id and both must fail closed HERE, before a confirmation is offered:
  //   • the publisher reconciled a dead selection to `null` (the normal path), and
  //   • a registry entry that went STALE between publish and resolve (the belt:
  //     the resolver cannot check liveness — its non-goals forbid
  //     `list_terminal_sessions` — so it must not report `present` for an entry
  //     that carries no id). Round 1 read `present` here and attempted a write at
  //     a dead writer; `__tests__/boundSession.test.ts` forces that stuck state.
  if (entry.sessionId === null) return target('absent', '', bindingHosting);

  // A non-string is not an id either; treat it exactly like a blank one.
  const sessionId = typeof entry.sessionId === 'string' ? entry.sessionId : '';
  if (sessionId.trim() === '') return target('absent', '', bindingHosting);

  // ── Step 6: a session to address. ──────────────────────────────────────────
  return target('present', sessionId, bindingHosting);
}

/**
 * The production read: the binding in force ∩ THIS webview ∩ the registry.
 *
 * The binding is read from the shipped per-webview MIRROR and is never written
 * here — the host owns it. The identity is the Tauri label. The registry is this
 * module's own.
 */
export function readBoundTerminalSession(): BoundTerminalTarget {
  return resolveBoundTerminalTarget(
    readCompanionBinding(),
    readHostingWebviewId(),
    readTerminalSelection,
  );
}
