/**
 * Spec #3350 ST-7 — the instance-scoped binding consumer seam.
 *
 * # What this owns
 *
 * A companion turn's target is the RECORDED binding read as a WHOLE — the app id
 * AND the window/instance it renders in — never an app id alone. A binding is
 * `CompanionBinding { appId, hostingId }`; `hostingId` is the stable per-window
 * identity `readHostingWebviewId()` reports (`window-system/windowIdentity.ts`),
 * so a turn can be addressed to ONE hosting of an app rather than "the app".
 *
 * Two faults follow from reading the binding as a whole, and both are TYPED:
 *
 *   - a PARTIAL key (no non-empty `hostingId`) is refused as
 *     `BoundTargetRefusal { kind: 'partialBinding' }` BEFORE any read, so a turn
 *     can never be silently widened back to an app-scoped read; and
 *   - a VANISHED instance (the bound hosting can no longer read the app) is
 *     refused as `BoundTargetRefusal { kind: 'boundInstanceGone' }`. The reader is
 *     asked for EXACTLY the bound hosting, so a sibling hosting of the same app
 *     is not expressible and can never be returned in its place.
 *
 * The observable reason literals (`boundTargetPartial`, `boundInstanceGone`) live
 * on `ScreenContextUnavailableReason` in `screenContext.ts`; this module's `kind`
 * is INTERNAL and never user-visible. The composition maps `partialBinding` →
 * `boundTargetPartial` and passes `boundInstanceGone` through unchanged.
 *
 * # This is a CONSUMER, not a producer (#3293)
 *
 * There is no binding substrate at this round: a binding is INJECTED (a fixture
 * in tests, #3293's producer in production). This module neither creates, moves
 * nor re-derives one, and it caches nothing — every turn re-gathers.
 *
 * # `PRODUCTION_BOUND_READER` is `gatherHostingSnapshots`' first PRODUCT caller
 *
 * The host-authority multi-window gather (`app-agent/hosting.ts`) is the only
 * seam that can answer "which hosting of this app can read it", because a single
 * bundle's local registry only sees its OWN webview. `PRODUCTION_BOUND_READER`
 * reads the bound hosting out of that gather and returns `null` for every other
 * row — the sibling-is-not-a-substitute rule expressed as a `find` on the exact
 * `hostingId`. Its USER-REACHABLE initiator (the composer calling
 * `buildBoundTurnScreenContext` when a binding exists) is #3293's binding
 * producer, NOT this slice; the census in
 * `app-agent/__tests__/hostingInitiator.test.ts` is a STRUCTURAL count of this
 * product reference and proves nothing about reachability.
 */
import type { AppSnapshot } from '../app-agent';
import { gatherHostingSnapshots } from '../app-agent/hosting';
import type { HostingWebviewId } from '../window-system/windowIdentity';

/**
 * A companion turn's recorded target: the app AND the window/instance it renders
 * in, read as a whole.
 */
export interface CompanionBinding {
  /** The application the turn is about. */
  readonly appId: string;
  /** The hosting webview the turn is addressed to (the Tauri window label). */
  readonly hostingId: HostingWebviewId;
}

/**
 * Why a bound target could not be read. INTERNAL — the composition maps these
 * onto the observable `ScreenContextUnavailableReason` members.
 */
export type BoundTargetRefusal =
  /** The address is incomplete: the app id is known, the hosting is not. */
  | { readonly kind: 'partialBinding'; readonly appId: string }
  /** The bound hosting can no longer read the app — the instance is gone. */
  | { readonly kind: 'boundInstanceGone'; readonly binding: CompanionBinding };

/**
 * The seam that answers "what can THIS hosting read of THIS app".
 *
 * `null` means THIS hosting cannot read the app (absent, silent, or gone) — it is
 * never a sibling's value, because the reader is handed the whole binding and
 * answers for exactly that hosting.
 */
export interface BoundHostingReader {
  read(binding: CompanionBinding): Promise<AppSnapshot | null>;
}

/**
 * The production reader: the host-authority gather, narrowed to the bound row.
 *
 * A sibling hosting of the same `appId` can never be returned — the row is
 * selected by `hostingId` equality, and a missing bound row resolves to `null`
 * (the typed "gone"), not to any other row.
 */
export const PRODUCTION_BOUND_READER: BoundHostingReader = {
  async read(binding) {
    const rows = await gatherHostingSnapshots([binding.appId]);
    return rows.find((row) => row.hostingId === binding.hostingId)?.snapshot ?? null;
  },
};

/**
 * Whether a binding carries a WHOLE address — a non-empty `appId` AND a
 * non-empty `hostingId`. A blank hosting is the partial key the seam refuses.
 */
export function isWholeBinding(
  binding: Partial<CompanionBinding>,
): binding is CompanionBinding {
  return (
    typeof binding.appId === 'string' &&
    binding.appId.trim() !== '' &&
    typeof binding.hostingId === 'string' &&
    binding.hostingId.trim() !== ''
  );
}

/**
 * Read the bound hosting's snapshot, or the typed refusal.
 *
 * The whole-key guard runs FIRST: a partial binding returns `partialBinding`
 * without touching the reader, so no read — and therefore no capture downstream —
 * can happen against an address that does not name a window. A whole binding is
 * handed to the reader VERBATIM, so the reader answers for exactly that hosting;
 * a `null` from it is the vanished instance, never a sibling substitution.
 */
export async function readBoundHostingSnapshot(
  binding: CompanionBinding,
  reader: BoundHostingReader = PRODUCTION_BOUND_READER,
): Promise<{ kind: 'snapshot'; snapshot: AppSnapshot } | BoundTargetRefusal> {
  // Widen to the guard's parameter type: the guard's TRUE branch narrows to
  // `CompanionBinding`, so testing an already-`CompanionBinding` value would make
  // the FALSE branch `never` and hide the partial-key fields.
  const candidate: Partial<CompanionBinding> = binding;
  if (!isWholeBinding(candidate)) {
    const appId = typeof candidate.appId === 'string' ? candidate.appId : '';
    return { kind: 'partialBinding', appId };
  }

  const snapshot = await reader.read(binding);
  if (snapshot === null) {
    return { kind: 'boundInstanceGone', binding };
  }
  return { kind: 'snapshot', snapshot };
}
