/**
 * Spec #3243 ST-5 — the order confirmation. **The only surface that can run a
 * change**, and the sole non-test caller of `confirmOrder`.
 *
 * ## The root's accessible name comes from `aria-labelledby`, NEVER `aria-label`
 *
 * `aria-label` on a `role="dialog"` node REPLACES the name computed from its
 * subtree. The dialog's whole point is to expose, in one place, the verb
 * (`Fill element`), the target app, the undoability statement and — for an
 * irreversible action — the declared consequence and a warning. Putting an
 * `aria-label` on the root would make ALL of that invisible to a screen-reader
 * user while still passing a naive "does the root have its name?" check: the
 * #3241 C-1 defect (painted but unannounced) in a new medium.
 *
 * So the title's text IS `Confirm this order`, the root is named by
 * `aria-labelledby`-pointing at it, and the COMPUTED name is byte-identical to
 * the published contract. The QA row reads the computed name, which is what
 * makes an `aria-label` implementation fail the real check.
 *
 * ## The confirm control is the AC-7 user event
 *
 * `onConfirm` is wired by ST-8 to `confirmOrder(invocation)`. There is
 * deliberately NO keyboard shortcut, NO Enter-to-confirm, NO timer and NO
 * auto-focus on Confirm — a second confirm path would be a second entry into
 * `confirmOrder`, which is exactly what AC-7's structural chain forbids.
 *
 * ## Spec #3295 ST-5 — `Byte-Faithful Disclosure` (extended by Spec #3581 ST-5)
 *
 * When (and ONLY when) the action's DECLARATION names a payload argument — the
 * shipped `text`, or the `code` kind added by Spec #3581 ST-5 — the body gains
 * ONE bordered group between the verb row and the warning:
 *
 *   - the verbatim payload (`white-space: pre-wrap`, the ONLY scroll region,
 *     `max-height: 132px`) with every non-printable byte substituted in place as
 *     `\xNN`, so a trailing CR is legible rather than invisible;
 *   - for the `text` kind ONLY: the named submit row (`data-order-submit="0d"`),
 *     because the terminal executor appends `\r` after the payload, and the
 *     attribution line carrying `data-order-session`;
 *   - the byte summary row (size, line count, control bytes) for either kind.
 *
 * The payload KIND is declaration-driven (`declaredPayloadArgName`): `'text'`
 * when the declaration names `text` (text precedence), else `'code'` when it
 * names `code`, else `null` (no group). The `code` kind labels the group
 * `The circuit code that will be applied`, keeps the code verbatim in the SAME
 * ONE scroll region (never clipped), and renders NO submit row and NO session
 * attribution — a circuit code edit appends no `0x0D` and is not typed into a
 * terminal session.
 *
 * Three renderings, all total: **present** (a non-empty string), **empty**
 * (`''` ⇒ `(empty)` and the loud line — for `text`, an empty payload is ADMITTED
 * and writes exactly one byte `0x0D`; for `code`, the handler rejects empty code
 * after confirmation), and **missing** (absent/non-string ⇒ `(missing)`, and NO
 * submit row, because that claim would be false).
 *
 * A payload-less action renders **exactly as it does today** — the group, the
 * widening, the extra focus stop and the block are all conditional on the
 * declaration. That is the control that proves the group is conditional.
 *
 * ## Spec #3433 ST-4 — the RUN's step list (design direction `Consent Ledger`)
 *
 * A decision is made about a **RUN** — the turn's ORDERED list of orders carried
 * out as one confirmation. The run travels with the decision
 * (`OrderConfirmationRequest.run`), and this surface renders what the user is
 * approving, from that ONE datum (no second store, no new prop, no edit to the
 * caller):
 *
 *   - **The bound target** (`ORDER_RUN_TARGET_TESTID`): the app ID *and* the
 *     window/instance the steps address, in the same words for a built-in app and
 *     for an installed app in its own window. The tier is legible from those two
 *     values and from nothing else — no badge, no colour, no second layout.
 *   - **The ordered step list** (`ORDER_RUN_STEP_LIST_TESTID`, one
 *     `ORDER_RUN_STEP_TESTID` per step, `data-order-step-index` /
 *     `data-order-step-risk`, both READ-ONLY): ordinal + label, the declaration's
 *     risk **as a WORD first** (icon second, colour third), the action id in mono,
 *     the arguments AS APPLIED, and — for an irreversible non-`read` step — the
 *     declared `consequence` sentence.
 *
 * ## The block reuses the shipped group and adds no second approval surface
 *
 * The block is ADDED inside the shipped `Dialog.Body` and reuses the payload
 * group's OWN numbers (4px radius, `p="2"`, `gap="6px"`, the 13/12/11px ramp), so
 * the dialog gains **no** new portal, **no** new z-index and **no** second scroll
 * region (the payload group stays the dialog's ONE scroll region). It adds no
 * interactive node (no tab stop, no ring, no target to hit), no animation and no
 * transition, and it neither imports `confirmGate` nor any grant vocabulary —
 * this surface still cannot mint.
 *
 * ## Refusal is TOTAL, never a subset (R-2g)
 *
 * `canRenderOrderRun` is the ONE predicate over the declared bounds. A run it
 * refuses — no steps, more than `ORDER_RUN_MAX_STEPS`, an unresolved step (which
 * classifies `unknown`), arguments over `ORDER_RUN_MAX_STEP_TEXT`, or a SECOND
 * payload-bearing step — renders NOTHING confirmable here: never a clipped row,
 * never a `title`-only fallback, never the renderable subset. The caller refuses
 * the run and says why; this component simply paints no decision it cannot show
 * exactly.
 *
 * ## Non-goals (BINDING)
 *
 *  - It adds NO `aria-live` region. The ONE polite region in the product stays
 *    `CompanionEntity`'s; a dialog is announced by focus entering a `dialog`,
 *    which is a different mechanism carrying a different fact (the dialog's
 *    name, not the order's outcome).
 *  - It adds NO second submit/dispatch route: it calls `onConfirm`/`onCancel`.
 *    The payload block is a `div` with `tabindex="0"`, no click handler and no
 *    key handler — Enter on it does nothing.
 *  - It neither imports `confirmGate` nor any grant vocabulary: the surface
 *    cannot mint. Its one new import is `readOrderAction` (a registry READ).
 *  - A `read` NEVER renders it (the gate returns `granted`); this component
 *    renders only when asked to.
 */

import React, { useEffect, useId, useRef } from 'react';
import { Box, chakra, Dialog, HStack, Icon, Portal, Text } from '@chakra-ui/react';
import { LuTriangleAlert } from 'react-icons/lu';

import type { OrderInvocation } from '../../order/orderActions';
import { readOrderAction } from '../../order/actionRisk';
import { readOrderConfirmationRequest } from '../../order/orderFlight';
import {
  canRenderOrderRun,
  renderOrderRunStepArgs,
  type OrderRun,
  type OrderRunStep,
} from '../../order/orderRun';
import {
  ORDER_IRREVERSIBLE_NOTICE,
  ORDER_UNDOABLE_NOTICE,
  orderIrreversibleWarning,
  orderRunLabel,
} from '../../order/orderReply';

// ── Bound DOM hooks (the published names block — consumed verbatim) ──────────

export const ORDER_CONFIRMATION_TESTID = 'fredo-order-confirmation';
export const ORDER_CONFIRMATION_VERB_TESTID = 'fredo-order-confirmation-verb';
export const ORDER_CONFIRMATION_CONSEQUENCE_TESTID = 'fredo-order-confirmation-consequence';
export const ORDER_CONFIRMATION_CONFIRM_TESTID = 'fredo-order-confirmation-confirm';
export const ORDER_CONFIRMATION_CANCEL_TESTID = 'fredo-order-confirmation-cancel';

// ── Spec #3433 ST-4 — the RUN block's published hooks ────────────────────────

/** The step list's node (`<ol>`) — one child per step, in the run's ORDER. */
export const ORDER_RUN_STEP_LIST_TESTID = 'fredo-order-confirmation-steps';
/** One step's node (`<li>`) — static text, never a control. */
export const ORDER_RUN_STEP_TESTID = 'fredo-order-confirmation-step';
/** The bound target: the app id AND the window/instance, as one line of text. */
export const ORDER_RUN_TARGET_TESTID = 'fredo-order-confirmation-target';
/** The word a step carries when its app cannot revert it. */
export const ORDER_RUN_NOT_UNDOABLE_WORD = 'cannot be undone';
/** The word a step carries when its app can revert it. */
export const ORDER_RUN_UNDOABLE_WORD = 'undoable';
/** What the window/instance clause reads when the run addressed no window. */
export const ORDER_RUN_UNKNOWN_WINDOW_WORD = '(unknown)';

/** The root's accessible name — produced by `aria-labelledby`, not `aria-label`. */
export const ORDER_CONFIRMATION_TITLE = 'Confirm this order';
/** The cancel control's name (and visible text). */
export const ORDER_CONFIRMATION_CANCEL_LABEL = 'Cancel';

/** `Run <label>` — the confirm control's accessible name AND its visible text. */
export function orderConfirmationConfirmLabel(label: string): string {
  return `Run ${label}`;
}

// ── Spec #3295 ST-5 — the payload disclosure's published literals ────────────

/** The declared argument name that turns this dialog into a payload disclosure. */
export const ORDER_PAYLOAD_ARG_NAME = 'text';
/** The declared argument name for the CODE payload kind (Spec #3581 ST-5). */
export const ORDER_CODE_PAYLOAD_ARG_NAME = 'code';
/** The declared argument name the attribution line names (the bound session, C7). */
export const ORDER_SESSION_ARG_NAME = 'sessionId';

/**
 * `0x0D` as the DOM-visible submit token.
 *
 * A module CONSTANT rather than an import of the terminal application's surface
 * module: `shared → application` is an inversion, and this component must stay
 * usable by any payload-bearing declaration. The suite pins the two sides equal
 * (`parseInt(ORDER_SUBMIT_SEQUENCE_HEX, 16) === TERMINAL_SUBMIT_SEQUENCE.charCodeAt(0)`),
 * the same mirror-and-equal pattern the buffer-cap mirror uses.
 */
export const ORDER_SUBMIT_SEQUENCE_HEX = '0d';

/** The group's own label — the block is TEXT, not a description of it. */
export const ORDER_PAYLOAD_LABEL = 'The text that will be typed';
/** The empty-payload glyph (an ADMITTED payload: Enter only). */
export const ORDER_PAYLOAD_EMPTY_GLYPH = '(empty)';
/** The missing-payload glyph (no payload existed to render). */
export const ORDER_PAYLOAD_MISSING_GLYPH = '(missing)';
/** The empty payload's loud line: exactly ONE byte `0x0D` is sent. */
export const ORDER_PAYLOAD_EMPTY_LINE =
  'Nothing is typed first - Enter goes to whatever is already at the prompt.';
/** The missing payload's line: nothing can be typed at all. */
export const ORDER_PAYLOAD_MISSING_LINE = 'The text did not arrive - nothing can be typed.';

/** The code group's own label (Spec #3581 ST-5). */
export const ORDER_CODE_PAYLOAD_LABEL = 'The circuit code that will be applied';
/** The empty code's loud line: nothing will be applied. */
export const ORDER_CODE_PAYLOAD_EMPTY_LINE = 'The circuit code is empty - nothing will be applied.';
/** The missing code's line: there is nothing to apply. */
export const ORDER_CODE_PAYLOAD_MISSING_LINE =
  'The circuit code did not arrive - there is nothing to apply.';

const UTF8_ENCODER = new TextEncoder();

function escapeByte(byte: number): string {
  return `\\x${byte.toString(16).padStart(2, '0')}`;
}

/**
 * A code point the block must SUBSTITUTE rather than paint.
 *
 * LF is preserved (the payload's own line structure) and TAB is preserved (a real
 * tab, `tab-size: 4`), so neither is a "control character" here. Every C0 control,
 * DEL and the C1 range is substituted IN PLACE by the `\xNN` escape of each of its
 * UTF-8 bytes — a literal CR in a `pre-wrap` text node is a segment break the HTML
 * input stream normalises away, which is exactly how a dialog would show
 * `npm test` while the executor's write submitted the line.
 */
function isSubstitutedControl(codePoint: number): boolean {
  if (codePoint === 0x0a || codePoint === 0x09) return false;
  return (
    (codePoint >= 0x00 && codePoint <= 0x1f) ||
    codePoint === 0x7f ||
    (codePoint >= 0x80 && codePoint <= 0x9f)
  );
}

/**
 * The block's textContent — the payload's bytes made legible.
 *
 * DERIVED from `args.text`, never re-typed or normalised: one value, two
 * renderings, so a hand-typed or normalised block is a mismatch a row can
 * compute.
 */
export function renderPayloadGlyphs(text: string): string {
  let rendered = '';
  for (const character of text) {
    const codePoint = character.codePointAt(0) ?? 0;
    if (!isSubstitutedControl(codePoint)) {
      rendered += character;
      continue;
    }
    for (const byte of UTF8_ENCODER.encode(character)) rendered += escapeByte(byte);
  }
  return rendered;
}

/**
 * The byte summary row's exact grammar (Spec #3295 UI/UX §4):
 *
 *   `<bytes> bytes - <n> line|lines - <tail>`
 *   tail := no control characters | control characters: <up to 3 escapes>
 *   then, when present: ` - leading space x<n>` / ` - trailing space x<n>` /
 *   ` - trailing tab x<n>`
 *
 * `<bytes>` is the UTF-8 length (what the pty receives), and each escape's
 * `at byte <index>` is its 0-based offset in that same byte stream. The line
 * count exists so a WRAP (at ~64 mono cells) is distinguishable from a real line
 * break — a reader who sees two visual lines under `1 line` knows the second
 * wrapped.
 */
export function describePayloadBytes(text: string): string {
  const bytes = UTF8_ENCODER.encode(text);
  const lines = text.split('\n').length;
  const segments = [`${bytes.length} bytes - ${lines} ${lines === 1 ? 'line' : 'lines'}`];

  interface ControlEscape {
    readonly escape: string;
    count: number;
    readonly first: number;
  }

  const escapes = new Map<string, ControlEscape>();
  let byteIndex = 0;
  for (const character of text) {
    const codePoint = character.codePointAt(0) ?? 0;
    if (isSubstitutedControl(codePoint)) {
      const escape = Array.from(UTF8_ENCODER.encode(character), escapeByte).join('');
      const existing = escapes.get(escape);
      if (existing === undefined) {
        escapes.set(escape, { escape, count: 1, first: byteIndex });
      } else {
        existing.count += 1;
      }
    }
    byteIndex += UTF8_ENCODER.encode(character).length;
  }

  const ordered = [...escapes.values()].sort((left, right) => left.first - right.first);
  if (ordered.length === 0) {
    segments.push('no control characters');
  } else {
    const named = ordered
      .slice(0, 3)
      .map((entry) => `${entry.escape} x${entry.count} at byte ${entry.first}`);
    const remaining = ordered.length - named.length;
    segments.push(
      `control characters: ${named.join(', ')}${remaining > 0 ? ` and ${remaining} more` : ''}`,
    );
  }

  const leadingSpaces = /^ +/.exec(text)?.[0].length ?? 0;
  const trailingSpaces = / +$/.exec(text)?.[0].length ?? 0;
  const trailingTabs = /\t+$/.exec(text)?.[0].length ?? 0;
  if (leadingSpaces > 0) segments.push(`leading space x${leadingSpaces}`);
  if (trailingSpaces > 0) segments.push(`trailing space x${trailingSpaces}`);
  if (trailingTabs > 0) segments.push(`trailing tab x${trailingTabs}`);

  return segments.join(' - ');
}

/** The attribution sentence when the bound session id is known. */
export function orderSessionAttribution(id: string): string {
  const value = typeof id === 'string' ? id.trim() : '';
  if (value === '') return 'Typed into the session you have open now.';
  return `Typed into the session you have open now - ${value.slice(0, 8)}.`;
}

export interface OrderConfirmationProps {
  /** The invocation awaiting the user's decision. `null` renders nothing. */
  readonly invocation: OrderInvocation | null;
  /** The application's display name (the dialog repeats it: the chip is behind the scrim). */
  readonly appName: string;
  /** The action's declared label — the verb. */
  readonly label: string;
  /**
   * The user confirmed. ST-8 wires this to `confirmOrder(invocation)`; the
   * dialog closes into `running` ONLY when that returned `true`.
   */
  readonly onConfirm: () => void;
  /** The user cancelled (the control, or Escape) — execute nothing. */
  readonly onCancel: () => void;
}

/**
 * The confirmation. A normal Chakra `Dialog.Root`, Cancel-focused first, with
 * an irreversible VARIANT distinguished on text first, icon second and fill
 * third (never colour alone).
 */
export function OrderConfirmation(props: OrderConfirmationProps): React.ReactElement | null {
  const { invocation, appName, label, onConfirm, onCancel } = props;
  const titleId = useId();
  const consequenceId = useId();
  const cancelRef = useRef<HTMLButtonElement | null>(null);

  // Deterministic focus contract for a SAVE decision: Cancel wins, even after
  // Ark's mount focus. A safety dialog must never open with focus on the
  // destructive choice.
  useEffect(() => {
    if (invocation === null) return;
    const frame = window.requestAnimationFrame(() => cancelRef.current?.focus());
    return () => window.cancelAnimationFrame(frame);
  }, [invocation]);

  if (invocation === null) return null;

  // ── Spec #3433 ST-4 — the RUN this decision is about ────────────────────────
  //
  // Read from the SAME hand-off the invocation came from (`OrderConfirmationRequest.run`),
  // so no second store can describe a different list than the one being approved, and the
  // props stay exactly the shipped five (`CompanionEntity.tsx` is untouched). The identity
  // check is what makes a stale/leftover request inert: only the run published WITH this
  // very invocation is painted.
  const request = readOrderConfirmationRequest();
  const run: OrderRun | null =
    request !== null && request.invocation === invocation && request.run != null
      ? request.run
      : null;
  // REFUSAL IS TOTAL (R-2g): a run this surface cannot show EXACTLY — no steps, over the
  // step bound, an unresolved step (which classifies `unknown`, R-2f), arguments over the
  // text bound, or a second payload-bearing step — is never clipped, never narrowed to a
  // subset and never `title`-only. It renders nothing confirmable at all; the caller
  // refuses it with the named sentence and dispatches nothing.
  if (run !== null && !canRenderOrderRun(run).renderable) return null;

  const runSteps: readonly OrderRunStep[] | null = run === null ? null : run.steps;
  const stepCount = runSteps === null ? 0 : runSteps.length;

  // The DECLARATION that decides the shipped payload group. For a run the subject is the
  // run's payload-bearing STEP (the model refuses a SECOND one), so a one-step payload
  // run renders the shipped group exactly as the single action did — and the group stays
  // the dialog's ONE scroll region in every state. The payload KIND is declaration-driven
  // with `text` precedence (Spec #3581 ST-5): `text`, else `code`, else none.
  function declaredPayloadArgName(appId: string, actionId: string): 'text' | 'code' | null {
    const declaration = readOrderAction(appId, actionId);
    if (declaration === null) return null;
    if (declaration.args.some((argument) => argument.name === ORDER_PAYLOAD_ARG_NAME)) {
      return 'text';
    }
    if (declaration.args.some((argument) => argument.name === ORDER_CODE_PAYLOAD_ARG_NAME)) {
      return 'code';
    }
    return null;
  }

  const payloadStep: OrderRunStep | null =
    runSteps === null
      ? null
      : (runSteps.find(
          (step) => declaredPayloadArgName(run?.appId ?? '', step.actionId) !== null,
        ) ?? null);
  const payloadKind: 'text' | 'code' | null =
    run === null
      ? declaredPayloadArgName(invocation.appId, invocation.actionId)
      : payloadStep === null
        ? null
        : declaredPayloadArgName(run.appId, payloadStep.actionId);
  const payloadDeclared = payloadKind !== null;
  const subjectArgs: Readonly<Record<string, string>> =
    run === null ? invocation.args : (payloadStep?.args ?? {});
  const payloadArgName =
    payloadKind === 'code' ? ORDER_CODE_PAYLOAD_ARG_NAME : ORDER_PAYLOAD_ARG_NAME;

  const rawPayload: unknown = payloadDeclared
    ? (subjectArgs[payloadArgName] as unknown)
    : undefined;
  // Present = a string; missing = absent or not a string. `''` is a STRING and is
  // therefore the ADMITTED empty payload (C4), not a missing one.
  const payload = typeof rawPayload === 'string' ? rawPayload : null;
  const payloadMissing = payloadDeclared && payload === null;
  const payloadEmpty = payload === '';
  const payloadBytes = payload === null ? 0 : UTF8_ENCODER.encode(payload).length;

  const rawSession: unknown =
    payloadKind === 'text' ? (subjectArgs[ORDER_SESSION_ARG_NAME] as unknown) : undefined;
  const sessionId = typeof rawSession === 'string' ? rawSession : '';

  const payloadLabel = payloadKind === 'code' ? ORDER_CODE_PAYLOAD_LABEL : ORDER_PAYLOAD_LABEL;
  const payloadMissingLine =
    payloadKind === 'code' ? ORDER_CODE_PAYLOAD_MISSING_LINE : ORDER_PAYLOAD_MISSING_LINE;
  const payloadEmptyLine =
    payloadKind === 'code' ? ORDER_CODE_PAYLOAD_EMPTY_LINE : ORDER_PAYLOAD_EMPTY_LINE;

  const blockText = payloadMissing
    ? ORDER_PAYLOAD_MISSING_GLYPH
    : payloadEmpty
      ? ORDER_PAYLOAD_EMPTY_GLYPH
      : renderPayloadGlyphs(payload ?? '');

  // ── The variant discriminator ───────────────────────────────────────────────
  //
  // A one-step run IS the shipped single action, so its flag is the datum the gate
  // carried (byte-identical body). A multi-step run's variant is the LIST'S MAXIMUM: the
  // shipped consequence rule per step (`!undoable && risk !== 'read'`), so a mixed run is
  // irreversible when ANY step is — never "undoable" because the last one was.
  const irreversibleSteps =
    runSteps === null
      ? []
      : runSteps.filter((step) => step.undoable !== true && step.risk !== 'read');
  const irreversible =
    run !== null && stepCount >= 2 ? irreversibleSteps.length > 0 : !invocation.undoable;
  const consequence = invocation.consequence;
  const confirmLabel = orderConfirmationConfirmLabel(label);

  return (
    <Dialog.Root
      role="dialog"
      open
      ids={{ title: titleId }}
      // A stray click must neither kill an order nor be confusable with
      // confirming it: the scrim does nothing.
      closeOnInteractOutside={false}
      // Escape CANCELS (the fail-closed direction) — ST-8's onCancel path.
      closeOnEscape
      restoreFocus={false}
      trapFocus
      initialFocusEl={() => cancelRef.current}
      onOpenChange={(details) => {
        if (!details.open) onCancel();
      }}
    >
      <Portal>
        <Dialog.Backdrop bg="overlay.scrim" _motionReduce={{ animation: 'none !important' }} />
        <Dialog.Positioner zIndex="modal">
          <Dialog.Content
            data-testid={ORDER_CONFIRMATION_TESTID}
            // The variant discriminator a row can read without parsing prose.
            data-order-undoable={irreversible ? 'false' : 'true'}
            // aria-modal EXPLICITLY: chord suppression keys on
            // `[role="dialog"][aria-modal="true"]`, not on the role alone, so
            // focus inside an undecided confirmation cannot be stolen.
            aria-modal="true"
            // NAMED FROM THE SUBTREE. An `aria-label` here would erase the verb,
            // the consequence and the warning from a screen-reader user.
            aria-labelledby={titleId}
            aria-describedby={irreversible ? consequenceId : undefined}
            bg="bg.surface"
            borderWidth="1px"
            borderColor="border.default"
            borderRadius="md"
            boxShadow="shadow.dialog"
            // The dialog widens ONLY when the payload group renders, so a
            // payload-less action's dialog is byte-identical to the shipped one.
            maxW={payloadDeclared ? 'lg' : 'md'}
            // The design pins NO motion, but the motion is not ours: the `dialog`
            // recipe animates this slot (`_open` -> scale-in/fade-in), from
            // `.css-X:is([open], [data-open], [data-state=open])` (0,2,0) inside
            // `@layer recipes`. A bare reduce block is `.css-X` (0,1,0) unlayered,
            // so it wins only while props stay outside every layer — the opposite
            // of `disableLayers`, which every UI test renders under. So the
            // preference outranks a normal declaration outright, as `companion.css`
            // already does for the streaming cursor.
            _motionReduce={{ animation: 'none !important' }}
          >
            <Dialog.Header>
              <HStack gap="2" align="center">
                {irreversible ? (
                  <Icon as={LuTriangleAlert} boxSize="16px" color="status.error" aria-hidden="true" />
                ) : null}
                <Dialog.Title id={titleId} color="fg.default" fontSize="md" fontWeight="600">
                  {ORDER_CONFIRMATION_TITLE}
                </Dialog.Title>
              </HStack>
            </Dialog.Header>

            <Dialog.Body>
              <HStack align="baseline" gap="1" wrap="wrap">
                <Text
                  data-testid={ORDER_CONFIRMATION_VERB_TESTID}
                  color="fg.default"
                  fontSize="sm"
                  fontWeight="600"
                >
                  {label}
                </Text>
                <Text color="fg.muted" fontSize="sm">
                  in {appName}
                </Text>
              </HStack>

              {/*
                ── Spec #3433 ST-4 — the RUN block (design direction `Consent Ledger`) ──
                The bound target, then the ORDERED step list, in ONE block that reuses the
                shipped payload group's own numbers (4px radius, p="2", gap="6px", the
                13/12/11px ramp). ADDED inside this shipped Dialog.Body: no new portal, no
                new z-index, no second scroll region, and no interactive node — every row is
                static text, so the footer stays the dialog's only tab stops.
              */}
              {runSteps !== null ? (
                <Box
                  mt="2"
                  p="2"
                  bg="bg.canvas"
                  borderWidth="1px"
                  borderColor="border.subtle"
                  borderRadius="4px"
                  display="flex"
                  flexDirection="column"
                  gap="6px"
                  data-contrast-pair="canvas|default|fg-default"
                >
                  {/* THE BOUND TARGET — the app ID and the window/instance, one line of
                      TEXT (no new DOM hook). The same words for both tiers: the tier is
                      legible from these two values and from nothing else. */}
                  <Text
                    data-testid={ORDER_RUN_TARGET_TESTID}
                    fontSize="11px"
                    lineHeight="1.4"
                    color="fg.muted"
                    data-contrast-pair="canvas|default|fg-muted"
                  >
                    {'Target '}
                    <chakra.span fontFamily="mono" fontSize="12px" color="fg.default">
                      {run?.appId ?? ''}
                    </chakra.span>
                    {' - window '}
                    <chakra.span fontFamily="mono" fontSize="11px" color="fg.muted">
                      {(run?.hostingId ?? '').trim() === ''
                        ? ORDER_RUN_UNKNOWN_WINDOW_WORD
                        : (run?.hostingId ?? '').trim()}
                    </chakra.span>
                  </Text>

                  {/* THE ORDERED STEP LIST — an `ol` with no `tabIndex`: it is a static
                      list, not a tab stop, and it paints no ring. Announced with its
                      length, and each row states its own risk as a WORD first. */}
                  <chakra.ol
                    data-testid={ORDER_RUN_STEP_LIST_TESTID}
                    aria-label={orderRunLabel(stepCount, runSteps[0]?.label)}
                    listStyleType="none"
                    margin="0"
                    padding="0"
                    display="flex"
                    flexDirection="column"
                  >
                    {runSteps.map((step, position) => {
                      const consequenceLine =
                        step.undoable !== true && step.risk !== 'read'
                          ? typeof step.consequence === 'string' && step.consequence.trim() !== ''
                            ? step.consequence
                            : null
                          : null;
                      const argText = renderOrderRunStepArgs(step.args ?? {});
                      // The byte-faithful disclosure for the payload argument — the SAME
                      // rendering the shipped group uses, and NEVER a scroll region: this
                      // block grows and wraps (GAP-6), the payload group stays the dialog's
                      // ONE scroll region.
                      const payloadText =
                        payloadKind !== null &&
                        payloadStep !== null &&
                        payloadStep.index === step.index
                          ? typeof (step.args ?? {})[payloadArgName] === 'string'
                            ? ((step.args ?? {})[payloadArgName] as string)
                            : null
                          : null;
                      return (
                        <chakra.li
                          key={`${step.index}:${step.actionId}`}
                          data-testid={ORDER_RUN_STEP_TESTID}
                          data-order-step-index={step.index}
                          data-order-step-risk={step.risk}
                          mt={position === 0 ? '0' : '6px'}
                          pt={position === 0 ? '0' : '6px'}
                          borderTopWidth={position === 0 ? '0' : '1px'}
                          borderColor="border.subtle"
                          display="flex"
                          flexDirection="column"
                          gap="2px"
                        >
                          <HStack align="baseline" gap="2" wrap="wrap">
                            <Text color="fg.default" fontSize="13px" fontWeight="600">
                              {`${step.index + 1}. ${step.label}`}
                            </Text>
                            <Text
                              fontSize="11px"
                              lineHeight="1.4"
                              color="fg.muted"
                              data-contrast-pair="canvas|default|fg-muted"
                            >
                              {`${step.risk} - ${
                                step.undoable === true
                                  ? ORDER_RUN_UNDOABLE_WORD
                                  : ORDER_RUN_NOT_UNDOABLE_WORD
                              }`}
                            </Text>
                          </HStack>

                          <Text fontFamily="mono" fontSize="12px" lineHeight="1.6" color="fg.default">
                            {step.actionId}
                          </Text>

                          {argText !== '' ? (
                            <Text
                              fontFamily="mono"
                              fontSize="12px"
                              lineHeight="1.6"
                              color="fg.default"
                              whiteSpace="pre-wrap"
                              overflowWrap="anywhere"
                            >
                              {argText}
                            </Text>
                          ) : null}

                          {payloadText !== null ? (
                            <chakra.div
                              fontFamily="mono"
                              fontSize="12px"
                              lineHeight="1.6"
                              color="fg.default"
                              whiteSpace="pre-wrap"
                              overflowWrap="anywhere"
                              data-order-payload={JSON.stringify(payloadText)}
                              data-order-payload-bytes={UTF8_ENCODER.encode(payloadText).length}
                              data-contrast-pair="canvas|default|fg-default"
                            >
                              {renderPayloadGlyphs(payloadText)}
                            </chakra.div>
                          ) : null}

                          {payloadText !== null ? (
                            <Text
                              fontFamily="mono"
                              fontSize="11px"
                              lineHeight="1.4"
                              color="fg.muted"
                              data-contrast-pair="canvas|default|fg-muted"
                            >
                              {describePayloadBytes(payloadText)}
                            </Text>
                          ) : null}

                          {payloadText !== null && payloadKind === 'text' ? (
                            <Text fontFamily="mono" fontSize="12px" color="fg.default">
                              {`Then Enter - \\x${ORDER_SUBMIT_SEQUENCE_HEX}, 1 byte.`}
                            </Text>
                          ) : null}

                          {consequenceLine !== null ? (
                            <Text
                              fontSize="12px"
                              lineHeight="1.4"
                              color={step.risk === 'destructive' ? 'status.error' : 'fg.muted'}
                            >
                              {consequenceLine}
                            </Text>
                          ) : null}
                        </chakra.li>
                      );
                    })}
                  </chakra.ol>
                </Box>
              ) : null}

              {payloadDeclared ? (
                <Box
                  mt="2"
                  p="2"
                  bg="bg.canvas"
                  borderWidth="1px"
                  borderColor="border.subtle"
                  borderRadius="4px"
                  display="flex"
                  flexDirection="column"
                  gap="6px"
                >
                  <Text color="fg.muted" fontSize="11px" lineHeight="1.4">
                    {payloadLabel}
                  </Text>

                  {/*
                    The verbatim block: the ONLY scroll region in the dialog, so
                    the warning and the footer never leave the view. A `div` with
                    `tabindex="0"` and NO click/key handler — a div has no
                    activation behaviour, so Enter here confirms nothing.
                  */}
                  <chakra.div
                    role="group"
                    aria-label={payloadLabel}
                    tabIndex={0}
                    data-order-payload={payload === null ? undefined : JSON.stringify(payload)}
                    data-order-payload-bytes={payload === null ? undefined : payloadBytes}
                    data-contrast-pair="canvas|default|fg-default"
                    fontFamily="mono"
                    fontSize="12px"
                    lineHeight="1.6"
                    color="fg.default"
                    whiteSpace="pre-wrap"
                    overflowWrap="anywhere"
                    tabSize={4}
                    maxHeight="132px"
                    overflowY="auto"
                    overflowX="hidden"
                    overscrollBehavior="contain"
                    _focusVisible={{
                      outline: '2px solid',
                      outlineColor: 'accent.focusRing',
                      outlineOffset: '2px',
                    }}
                  >
                    {blockText}
                  </chakra.div>

                  {payloadMissing ? (
                    <Text fontSize="12px" fontWeight="600" color="fg.default">
                      {payloadMissingLine}
                    </Text>
                  ) : null}

                  {payloadEmpty ? (
                    <Text fontSize="12px" fontWeight="600" color="fg.default">
                      {payloadEmptyLine}
                    </Text>
                  ) : null}

                  {payloadKind === 'text' && payload !== null ? (
                    <Box
                      borderTopWidth="1px"
                      borderColor="border.subtle"
                      pt="6px"
                      fontFamily="mono"
                      fontSize="12px"
                      color="fg.default"
                      data-order-submit={ORDER_SUBMIT_SEQUENCE_HEX}
                    >
                      {`Then Enter - \\x${ORDER_SUBMIT_SEQUENCE_HEX}, 1 byte.`}
                    </Box>
                  ) : null}

                  {payload !== null ? (
                    <Text
                      fontFamily="mono"
                      fontSize="11px"
                      lineHeight="1.4"
                      color="fg.muted"
                      lineClamp={2}
                      data-contrast-pair="canvas|default|fg-muted"
                    >
                      {describePayloadBytes(payload)}
                    </Text>
                  ) : null}
                </Box>
              ) : null}

              {payloadKind === 'text' ? (
                <Text
                  mt="3"
                  color="fg.muted"
                  fontSize="13px"
                  data-order-session={sessionId}
                >
                  {sessionId === '' ? (
                    orderSessionAttribution('')
                  ) : (
                    <>
                      {'Typed into the session you have open now - '}
                      <chakra.span fontFamily="mono" fontSize="11px" title={sessionId}>
                        {sessionId.slice(0, 8)}
                      </chakra.span>
                      .
                    </>
                  )}
                </Text>
              ) : null}

              {irreversible ? (
                <Box
                  id={consequenceId}
                  data-testid={ORDER_CONFIRMATION_CONSEQUENCE_TESTID}
                  mt={payloadDeclared ? '4' : '2'}
                >
                  {/* The warning is SEPARATE exposed text, never inside a button —
                      so no control's `aria-label` can hide it. */}
                  <Text color="status.error" fontSize="sm" fontWeight="600">
                    {orderIrreversibleWarning(appName, label, consequence ?? '')}
                  </Text>
                  <Text color="fg.muted" fontSize="sm">
                    {ORDER_IRREVERSIBLE_NOTICE}
                  </Text>
                </Box>
              ) : run !== null && stepCount >= 2 ? (
                <Box
                  id={consequenceId}
                  data-testid={ORDER_CONFIRMATION_CONSEQUENCE_TESTID}
                  mt={payloadDeclared ? '4' : '2'}
                >
                  {/*
                    A MIXED (all-undoable) run states NOTHING here. The shipped undoable
                    notice would over-claim a mixed run, so it renders only for a one-step
                    run — where the shipped body is byte-identical and this arm is never
                    reached. The irreversible branch above is the group statement for a run
                    carrying any irreversible step: its warning carries EVERY such step's
                    declared consequence, which is what `aria-describedby` announces.
                  */}
                </Box>
              ) : (
                <Box
                  data-testid={ORDER_CONFIRMATION_CONSEQUENCE_TESTID}
                  mt={payloadDeclared ? '4' : '2'}
                >
                  {/* Bound to the DECLARED `undoable` datum — not a promise about
                      what the registry will hold. */}
                  <Text color="fg.muted" fontSize="sm">
                    {ORDER_UNDOABLE_NOTICE}
                  </Text>
                </Box>
              )}
            </Dialog.Body>

            <Dialog.Footer gap="2">
              <chakra.button
                type="button"
                ref={cancelRef}
                data-testid={ORDER_CONFIRMATION_CANCEL_TESTID}
                onClick={onCancel}
                px="3"
                height="28px"
                borderRadius="sm"
                fontSize="13px"
                color="fg.muted"
                bg="transparent"
                border="1px solid"
                borderColor="border.default"
                cursor="pointer"
                _hover={{ bg: 'bg.hover', color: 'fg.default' }}
                _focusVisible={{
                  outline: '2px solid',
                  outlineColor: 'accent.focusRing',
                  outlineOffset: '2px',
                }}
              >
                {ORDER_CONFIRMATION_CANCEL_LABEL}
              </chakra.button>

              {/*
                The confirm control: visible text EQUALS its accessible name (no
                icon, no badge, no aria-label) — an aria-label here would erase the
                only thing that names the action.

                THE AC-7 USER EVENT: `onConfirm` is the sole entry into
                `confirmOrder`. No keyboard shortcut, no Enter-to-confirm, no timer.
              */}
              <chakra.button
                type="button"
                data-testid={ORDER_CONFIRMATION_CONFIRM_TESTID}
                data-contrast-pair={
                  irreversible ? 'status-solid|default|label' : 'control-solid|default|label'
                }
                onClick={onConfirm}
                px="3"
                height="28px"
                borderRadius="sm"
                fontSize="13px"
                fontWeight="600"
                bg={irreversible ? 'status.errorTint' : 'accent.solid'}
                color={irreversible ? 'fg.default' : 'accent.contrast'}
                cursor="pointer"
                _hover={{ bg: irreversible ? 'status.errorTint' : 'accent.strong' }}
                _focusVisible={{
                  outline: '2px solid',
                  outlineColor: 'accent.focusRing',
                  outlineOffset: '2px',
                }}
              >
                {confirmLabel}
              </chakra.button>
            </Dialog.Footer>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}
