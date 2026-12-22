/**
 * Spec #3243 ST-5 — the confirmation surface's pins.
 *
 * The load-bearing assertion is the ROOT'S **COMPUTED** ACCESSIBLE NAME
 * (ADJ-12). It is read through the accessibility tree, never through the
 * presence of an `aria-label` attribute, because an `aria-label` on the root
 * would produce the same name while ERASING the verb, the target, the
 * undoability statement and the irreversible warning from a screen-reader user.
 * A pin written as "the root has `aria-label`" would force that defect.
 *
 * The supporting pins state the rest of the surface's contract: the testid set,
 * both control names, the `data-order-undoable` discriminator, Cancel-first
 * focus, no scrim confirmation, and NO `aria-live` region (the ONE polite
 * region in the product stays the companion entity's).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { renderWithChakra } from '@/shared/test-utils/renderWithChakra';

import {
  ORDER_CODE_PAYLOAD_ARG_NAME,
  ORDER_CODE_PAYLOAD_EMPTY_LINE,
  ORDER_CODE_PAYLOAD_LABEL,
  ORDER_CODE_PAYLOAD_MISSING_LINE,
  ORDER_CONFIRMATION_CANCEL_LABEL,
  ORDER_CONFIRMATION_CANCEL_TESTID,
  ORDER_CONFIRMATION_CONFIRM_TESTID,
  ORDER_CONFIRMATION_CONSEQUENCE_TESTID,
  ORDER_CONFIRMATION_TESTID,
  ORDER_CONFIRMATION_TITLE,
  ORDER_CONFIRMATION_VERB_TESTID,
  ORDER_PAYLOAD_EMPTY_GLYPH,
  ORDER_PAYLOAD_EMPTY_LINE,
  ORDER_PAYLOAD_LABEL,
  ORDER_PAYLOAD_MISSING_GLYPH,
  ORDER_PAYLOAD_MISSING_LINE,
  ORDER_RUN_STEP_TESTID,
  ORDER_SUBMIT_SEQUENCE_HEX,
  OrderConfirmation,
  describePayloadBytes,
  orderConfirmationConfirmLabel,
  renderPayloadGlyphs,
} from '../OrderConfirmation';
import type { OrderInvocation } from '../../../order/orderActions';
import { buildOrderInvocation } from '../../../order/orderActions';
import {
  registerOrderSurface,
  resetOrderSurfacesForTests,
  type FredoOrderSurface,
} from '../../../order/actionRisk';
import {
  clearOrderConfirmationRequest,
  requestOrderConfirmation,
} from '../../../order/orderFlight';
import { buildOrderRun, type OrderRunStep } from '../../../order/orderRun';
import {
  TERMINAL_ORDER_SURFACE,
  TERMINAL_RUN_COMMAND_ACTION,
  TERMINAL_SUBMIT_SEQUENCE,
} from '../../../order/terminalOrderSurface';
import { TERMINAL_APP_ID as TERMINAL_RUN_APP_ID } from '../../../../applications/terminal/presentation';

const APP = 'Wireframe';
const LABEL = 'Fill element';

function invocation(overrides: Partial<OrderInvocation> = {}): OrderInvocation {
  return {
    appId: 'wireframe',
    actionId: 'wireframe.element.fill',
    args: {},
    risk: 'changing',
    undoable: true,
    consequence: null,
    fingerprint: 'fp-test',
    ...overrides,
  };
}

const IRREVERSIBLE: OrderInvocation = invocation({
  actionId: 'wireframe.document.new',
  risk: 'destructive',
  undoable: false,
  consequence: 'The current unsaved wireframe is discarded.',
  fingerprint: 'fp-new',
});

function renderConfirmation(
  target: OrderInvocation | null = invocation(),
  handlers: { onConfirm?: () => void; onCancel?: () => void } = {},
) {
  return renderWithChakra(
    <OrderConfirmation
      invocation={target}
      appName={APP}
      label={LABEL}
      onConfirm={handlers.onConfirm ?? (() => {})}
      onCancel={handlers.onCancel ?? (() => {})}
    />,
  );
}

afterEach(() => {
  cleanup();
});

describe('OrderConfirmation — nothing to confirm renders nothing', () => {
  it('renders nothing for a null invocation', () => {
    renderConfirmation(null);
    expect(screen.queryByTestId(ORDER_CONFIRMATION_TESTID)).toBeNull();
  });
});

describe('OrderConfirmation — the published testid set and the dialog role', () => {
  it('renders the root as a modal dialog with every published testid present', async () => {
    renderConfirmation();
    const root = await screen.findByTestId(ORDER_CONFIRMATION_TESTID);
    expect(root).toHaveAttribute('role', 'dialog');
    expect(root).toHaveAttribute('aria-modal', 'true');
    expect(screen.getByTestId(ORDER_CONFIRMATION_VERB_TESTID)).toBeInTheDocument();
    expect(screen.getByTestId(ORDER_CONFIRMATION_CONSEQUENCE_TESTID)).toBeInTheDocument();
    expect(screen.getByTestId(ORDER_CONFIRMATION_CONFIRM_TESTID)).toBeInTheDocument();
    expect(screen.getByTestId(ORDER_CONFIRMATION_CANCEL_TESTID)).toBeInTheDocument();
  });
});

describe('OrderConfirmation — the root is named from its SUBTREE (ADJ-12)', () => {
  it('the COMPUTED accessible name is exactly `Confirm this order`', async () => {
    renderConfirmation();
    const root = await screen.findByTestId(ORDER_CONFIRMATION_TESTID);
    // The computed name — this is what the QA row reads, and what an
    // `aria-label` implementation would still pass while hiding the subtree.
    expect(root).toHaveAccessibleName(ORDER_CONFIRMATION_TITLE);
  });

  it('the name comes from aria-labelledby and the root carries NO aria-label', async () => {
    renderConfirmation();
    const root = await screen.findByTestId(ORDER_CONFIRMATION_TESTID);
    const labelId = root.getAttribute('aria-labelledby');
    expect(labelId).toBeTruthy();
    // The referenced node's text IS the contract string.
    const title = labelId === null ? null : document.getElementById(labelId);
    expect(title?.textContent).toBe(ORDER_CONFIRMATION_TITLE);
    // The defect this forbids: an aria-label on the root.
    expect(root).not.toHaveAttribute('aria-label');
  });

  it('the name is DERIVED from the labelled element, not carried by a literal', async () => {
    // The trap this pin exists to escape: with `aria-label` on the root the
    // COMPUTED NAME is the same string, so a naive `toHaveAccessibleName` check
    // cannot tell the correct implementation from the defect. The discriminating
    // fact is DERIVATION — detach the `aria-labelledby` target and a derived name
    // disappears, while a literal `aria-label` survives.
    renderConfirmation();
    const root = await screen.findByTestId(ORDER_CONFIRMATION_TESTID);
    const labelId = root.getAttribute('aria-labelledby');
    expect(labelId).toBeTruthy();
    const title = labelId === null ? null : document.getElementById(labelId);
    expect(title).not.toBeNull();
    // Remove the name source from the tree.
    title?.remove();
    // A DERIVED name is now empty; an `aria-label` would still answer.
    expect(root).not.toHaveAccessibleName(ORDER_CONFIRMATION_TITLE);
  });

  it('the subtree stays EXPOSED — the verb and the app are inside the named root', async () => {
    // With an `aria-label` on the root, these would still be in the DOM but the
    // root's own accessible name would replace them for a screen-reader user.
    renderConfirmation();
    const root = await screen.findByTestId(ORDER_CONFIRMATION_TESTID);
    expect(root).toContainElement(screen.getByTestId(ORDER_CONFIRMATION_VERB_TESTID));
    expect(screen.getByTestId(ORDER_CONFIRMATION_VERB_TESTID)).toHaveTextContent(LABEL);
    expect(root).toHaveTextContent(`in ${APP}`);
  });
});

describe('OrderConfirmation — both control names stand alone', () => {
  it("the confirm control's name is `Run <label>` and its visible text equals it", async () => {
    renderConfirmation();
    const confirm = await screen.findByTestId(ORDER_CONFIRMATION_CONFIRM_TESTID);
    expect(confirm).toHaveAccessibleName(orderConfirmationConfirmLabel(LABEL));
    expect(confirm).toHaveAccessibleName('Run Fill element');
    expect(confirm.textContent).toBe('Run Fill element');
    // No aria-label: the text IS the name (an aria-label would erase it).
    expect(confirm).not.toHaveAttribute('aria-label');
  });

  it('the cancel control is named `Cancel`', async () => {
    renderConfirmation();
    const cancel = await screen.findByTestId(ORDER_CONFIRMATION_CANCEL_TESTID);
    expect(cancel).toHaveAccessibleName(ORDER_CONFIRMATION_CANCEL_LABEL);
    expect(ORDER_CONFIRMATION_CANCEL_LABEL).toBe('Cancel');
  });
});

describe('OrderConfirmation — the undoable / irreversible variants (AC-8)', () => {
  it('an UNDOABLE action carries data-order-undoable="true" and states undoability', async () => {
    renderConfirmation();
    const root = await screen.findByTestId(ORDER_CONFIRMATION_TESTID);
    expect(root).toHaveAttribute('data-order-undoable', 'true');
    expect(screen.getByTestId(ORDER_CONFIRMATION_CONSEQUENCE_TESTID)).toHaveTextContent(
      'You can undo this afterwards.',
    );
  });

  it('an IRREVERSIBLE action carries data-order-undoable="false" and renders the warning', async () => {
    renderConfirmation(IRREVERSIBLE);
    const root = await screen.findByTestId(ORDER_CONFIRMATION_TESTID);
    expect(root).toHaveAttribute('data-order-undoable', 'false');
    const consequence = screen.getByTestId(ORDER_CONFIRMATION_CONSEQUENCE_TESTID);
    // The warning names the action, the app AND the declared consequence.
    expect(consequence).toHaveTextContent('This cannot be undone');
    expect(consequence).toHaveTextContent(LABEL);
    expect(consequence).toHaveTextContent(APP);
    expect(consequence).toHaveTextContent('The current unsaved wireframe is discarded.');
  });

  it('the warning is SEPARATE exposed text — never inside a control', async () => {
    renderConfirmation(IRREVERSIBLE);
    const confirm = await screen.findByTestId(ORDER_CONFIRMATION_CONFIRM_TESTID);
    const cancel = screen.getByTestId(ORDER_CONFIRMATION_CANCEL_TESTID);
    const consequence = screen.getByTestId(ORDER_CONFIRMATION_CONSEQUENCE_TESTID);
    // So no control's `aria-label` can hide it.
    expect(confirm).not.toContainElement(consequence);
    expect(cancel).not.toContainElement(consequence);
  });

  it('the two variants are distinguishable WITHOUT colour (text + attribute + an alert icon)', async () => {
    const { unmount } = renderConfirmation();
    const undoableText =
      screen.getByTestId(ORDER_CONFIRMATION_CONSEQUENCE_TESTID).textContent ?? '';
    const undoableRoot = screen.getByTestId(ORDER_CONFIRMATION_TESTID);
    expect(undoableRoot).toHaveAttribute('data-order-undoable', 'true');
    unmount();

    renderConfirmation(IRREVERSIBLE);
    const irreversibleText =
      screen.getByTestId(ORDER_CONFIRMATION_CONSEQUENCE_TESTID).textContent ?? '';
    const irreversibleRoot = screen.getByTestId(ORDER_CONFIRMATION_TESTID);
    expect(irreversibleRoot).toHaveAttribute('data-order-undoable', 'false');
    // A theme-blind reading still separates them.
    expect(irreversibleText).not.toBe(undoableText);
    expect(irreversibleText).toContain('cannot be undone');
  });
});

describe('OrderConfirmation — the safety interaction contract (AC-7)', () => {
  it('initial focus lands on CANCEL, never on Confirm', async () => {
    renderConfirmation();
    await waitFor(() => expect(screen.getByTestId(ORDER_CONFIRMATION_CANCEL_TESTID)).toHaveFocus());
    expect(screen.getByTestId(ORDER_CONFIRMATION_CONFIRM_TESTID)).not.toHaveFocus();
  });

  it('the confirm click is the ONLY exit that confirms, exactly once', async () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    renderConfirmation(invocation(), { onConfirm, onCancel });
    fireEvent.click(await screen.findByTestId(ORDER_CONFIRMATION_CONFIRM_TESTID));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('the cancel control calls onCancel and NEVER onConfirm', async () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    renderConfirmation(invocation(), { onConfirm, onCancel });
    fireEvent.click(await screen.findByTestId(ORDER_CONFIRMATION_CANCEL_TESTID));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('no auto-confirm: opening the dialog confirms nothing', async () => {
    const onConfirm = vi.fn();
    renderConfirmation(invocation(), { onConfirm });
    await screen.findByTestId(ORDER_CONFIRMATION_TESTID);
    // A safety dialog must never open already-answered.
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('the confirm control carries NO keyboard shortcut binding (no second confirm path)', async () => {
    renderConfirmation();
    const confirm = await screen.findByTestId(ORDER_CONFIRMATION_CONFIRM_TESTID);
    // No accessKey, no key handler on the control itself.
    expect(confirm).not.toHaveAttribute('accesskey');
    expect(confirm.getAttribute('aria-keyshortcuts')).toBeNull();
  });
});

describe('OrderConfirmation — it adds NO second announcement channel', () => {
  it('declares no aria-live region anywhere in the subtree', async () => {
    // Spec #3295 R2-A — the dialog is portalled OUT of the render container to
    // `document.body` so it escapes the desktop's transformed stacking context.
    // These DOM-scoped assertions therefore read from render's `baseElement`
    // (the document body, which HOLDS the portal), never the now-empty render
    // container. The queried elements and every assertion are unchanged.
    const { baseElement: container } = renderConfirmation(IRREVERSIBLE);
    await screen.findByTestId(ORDER_CONFIRMATION_TESTID);
    // The ONE polite region in the product stays the companion entity's; this
    // dialog is announced by focus entering a `dialog`, a different mechanism.
    expect(container.querySelectorAll('[aria-live]')).toHaveLength(0);
    expect(container.querySelectorAll('[role="status"]')).toHaveLength(0);
  });
});

/* ------------------------------------------------------------------------- */
/* Spec #3295 ST-5 — Byte-Faithful Disclosure                                 */
/* ------------------------------------------------------------------------- */

describe('OrderConfirmation — the payload disclosure (Spec #3295 ST-5)', () => {
  const SESSION = 'a1b2c3d4-0000-4000-8000-000000000000';
  let disposeSurface: (() => void) | null = null;

  beforeEach(() => {
    // The REAL Terminal declaration, registered as an app surface would: the
    // group's presence is decided by the DECLARATION, so the dialog can only be
    // driven by registering one.
    disposeSurface = registerOrderSurface(TERMINAL_RUN_APP_ID, TERMINAL_ORDER_SURFACE);
  });

  afterEach(() => {
    disposeSurface?.();
    disposeSurface = null;
    resetOrderSurfacesForTests();
  });

  function terminalInvocation(text?: string): OrderInvocation {
    const args: Record<string, string> = { sessionId: SESSION };
    if (text !== undefined) args.text = text;
    const invocation = buildOrderInvocation(
      TERMINAL_RUN_APP_ID,
      TERMINAL_RUN_COMMAND_ACTION.id,
      args,
    );
    if (invocation === null) throw new Error('the fixture invocation could not be built');
    return invocation;
  }

  function renderTerminal(
    target: OrderInvocation,
    handlers: { onConfirm?: () => void; onCancel?: () => void } = {},
  ) {
    return renderWithChakra(
      <OrderConfirmation
        invocation={target}
        appName="Terminal"
        label="Command text"
        onConfirm={handlers.onConfirm ?? (() => {})}
        onCancel={handlers.onCancel ?? (() => {})}
      />,
    );
  }

  it('a PRESENT payload renders the bytes verbatim, the submit row and the summary', async () => {
    const text = 'echo FREDO-W3295-AC2';
    const invocation = terminalInvocation(text);
    const { baseElement: container } = renderTerminal(invocation);
    await screen.findByTestId(ORDER_CONFIRMATION_TESTID);

    const block = container.querySelector<HTMLElement>('[data-order-payload]');
    expect(block).not.toBeNull();
    // The row's equality subject: the attribute IS the invocation's args.text.
    expect(block?.getAttribute('data-order-payload')).toBe(JSON.stringify(text));
    expect(JSON.parse(block?.getAttribute('data-order-payload') ?? 'null')).toBe(text);
    expect(block?.getAttribute('data-order-payload-bytes')).toBe(
      String(new TextEncoder().encode(text).length),
    );
    // The block is DERIVED from the same value.
    expect(block?.textContent).toBe(renderPayloadGlyphs(text));
    // The block is its own focus stop and carries the group's label.
    expect(block).toHaveAttribute('tabindex', '0');
    expect(block?.getAttribute('aria-label')).toBe(ORDER_PAYLOAD_LABEL);

    const submit = container.querySelector<HTMLElement>('[data-order-submit]');
    expect(submit?.getAttribute('data-order-submit')).toBe(ORDER_SUBMIT_SEQUENCE_HEX);
    // The row NAMES the escape, so the appended byte is legible.
    expect(submit?.textContent).toContain(`\\x${ORDER_SUBMIT_SEQUENCE_HEX}`);
    expect(submit?.textContent).toContain('1 byte');

    expect(container.textContent).toContain(describePayloadBytes(text));

    const attribution = container.querySelector<HTMLElement>('[data-order-session]');
    // C7: the exact value, so a row can tell "blank" from "not published".
    expect(attribution?.getAttribute('data-order-session')).toBe(SESSION);
    // The visible sentence names the short form (a 36-char id at 13px is noise).
    expect(attribution?.textContent).toContain(SESSION.slice(0, 8));
    expect(attribution?.textContent).not.toContain(SESSION);
  });

  it('the submit token is the SAME byte the executor appends (ordered equality)', () => {
    expect(ORDER_SUBMIT_SEQUENCE_HEX).toBe('0d');
    expect(TERMINAL_SUBMIT_SEQUENCE).toHaveLength(1);
    expect(parseInt(ORDER_SUBMIT_SEQUENCE_HEX, 16)).toBe(TERMINAL_SUBMIT_SEQUENCE.charCodeAt(0));
  });

  it('a control byte is substituted IN PLACE and named by the summary', async () => {
    const text = 'echo hi\r';
    const { baseElement: container } = renderTerminal(terminalInvocation(text));
    await screen.findByTestId(ORDER_CONFIRMATION_TESTID);

    const block = container.querySelector<HTMLElement>('[data-order-payload]');
    // The CR is visible as an escape — never dropped (which would read as a
    // payload that submits nothing).
    expect(block?.textContent).toBe('echo hi\\x0d');
    expect(container.textContent).toContain('control characters: \\x0d x1 at byte 7');
    expect(container.textContent).toContain('8 bytes - 1 line');
  });

  it('a multi-line payload counts real line breaks', async () => {
    const text = 'echo one\necho two';
    const { baseElement: container } = renderTerminal(terminalInvocation(text));
    await screen.findByTestId(ORDER_CONFIRMATION_TESTID);
    expect(container.textContent).toContain('2 lines');
    expect(describePayloadBytes(text)).toBe(
      `${new TextEncoder().encode(text).length} bytes - 2 lines - no control characters`,
    );
  });

  it('an EMPTY payload is disclosed as Enter-only and is still ADMITTED', async () => {
    const { baseElement: container } = renderTerminal(terminalInvocation(''));
    await screen.findByTestId(ORDER_CONFIRMATION_TESTID);

    const block = container.querySelector<HTMLElement>('[data-order-payload]');
    expect(block?.textContent).toBe(ORDER_PAYLOAD_EMPTY_GLYPH);
    // The byte count is the ADMITTED empty string's: zero payload bytes...
    expect(block?.getAttribute('data-order-payload-bytes')).toBe('0');
    // ...and the loud line states exactly what IS sent.
    expect(container.textContent).toContain(ORDER_PAYLOAD_EMPTY_LINE);
    // The submit row stays: Enter is the ONE byte this run writes.
    expect(container.querySelector('[data-order-submit]')).not.toBeNull();
  });

  it('a MISSING payload shows (missing) and NO submit row (the claim would be false)', async () => {
    const { baseElement: container } = renderTerminal(terminalInvocation());
    await screen.findByTestId(ORDER_CONFIRMATION_TESTID);

    const block = container.querySelector<HTMLElement>('[role="group"]');
    expect(block?.textContent).toBe(ORDER_PAYLOAD_MISSING_GLYPH);
    expect(container.textContent).toContain(ORDER_PAYLOAD_MISSING_LINE);
    // Nothing will be typed, so "Then Enter" must not be claimed.
    expect(container.querySelector('[data-order-submit]')).toBeNull();
    // The exact-value hooks are absent rather than fabricated.
    expect(block?.getAttribute('data-order-payload')).toBeNull();
    expect(block?.getAttribute('data-order-payload-bytes')).toBeNull();
  });

  it('a BLANK session id is present-and-empty, never omitted', async () => {
    const invocation = buildOrderInvocation(TERMINAL_RUN_APP_ID, TERMINAL_RUN_COMMAND_ACTION.id, {
      sessionId: '',
      text: 'echo hi',
    });
    const { baseElement: container } = renderTerminal(invocation as OrderInvocation);
    await screen.findByTestId(ORDER_CONFIRMATION_TESTID);

    const attribution = container.querySelector<HTMLElement>('[data-order-session]');
    expect(attribution).not.toBeNull();
    expect(attribution?.getAttribute('data-order-session')).toBe('');
    expect(attribution?.textContent).toBe('Typed into the session you have open now.');
  });

  it('a payload-less action renders EXACTLY as today (the conditional control)', async () => {
    // The shipped Wireframe invocation declares no payload arg, so the group,
    // the widening, the extra focus stop and the attribution are all absent.
    const { baseElement: container } = renderConfirmation();
    await screen.findByTestId(ORDER_CONFIRMATION_TESTID);
    expect(container.querySelector('[data-order-payload]')).toBeNull();
    expect(container.querySelector('[data-order-submit]')).toBeNull();
    expect(container.querySelector('[data-order-session]')).toBeNull();
    expect(container.querySelectorAll('[role="group"]')).toHaveLength(0);
    // The shipped rendering survives byte-for-byte in its own terms.
    expect(screen.getByTestId(ORDER_CONFIRMATION_CONSEQUENCE_TESTID)).toHaveTextContent(
      'You can undo this afterwards.',
    );
    expect(screen.getByTestId(ORDER_CONFIRMATION_CONFIRM_TESTID)).toHaveTextContent(
      'Run Fill element',
    );
  });

  it('the block is NO second confirm route: Enter and click on it confirm nothing', async () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    const { baseElement: container } = renderTerminal(terminalInvocation('echo hi'), { onConfirm, onCancel });
    await screen.findByTestId(ORDER_CONFIRMATION_TESTID);

    const block = container.querySelector<HTMLElement>('[role="group"]');
    expect(block).not.toBeNull();
    fireEvent.keyDown(block as HTMLElement, { key: 'Enter' });
    fireEvent.keyUp(block as HTMLElement, { key: 'Enter' });
    fireEvent.click(block as HTMLElement);
    expect(onConfirm).not.toHaveBeenCalled();
    expect(onCancel).not.toHaveBeenCalled();

    // The ONE exit is still the confirm control.
    fireEvent.click(screen.getByTestId(ORDER_CONFIRMATION_CONFIRM_TESTID));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('the payload dialog adds NO aria-live region (the one polite region stays the entity’s)', async () => {
    const { baseElement: container } = renderTerminal(terminalInvocation('echo hi'));
    await screen.findByTestId(ORDER_CONFIRMATION_TESTID);
    expect(container.querySelectorAll('[aria-live]')).toHaveLength(0);
    expect(container.querySelectorAll('[role="status"]')).toHaveLength(0);
  });
});

/* ------------------------------------------------------------------------- */
/* Spec #3295 R2-A — the dialog escapes the window stacking context (F-6)      */
/* ------------------------------------------------------------------------- */

describe('OrderConfirmation — it escapes the window stacking context (Spec #3295 R2-A / F-6)', () => {
  it('ports the dialog to document.body, OUTSIDE the transformed desktop container', async () => {
    // The desktop container (Home.tsx:282) sets `transform: translateZ(0)`, which
    // creates a STACKING CONTEXT. A dialog left inside it is painted beneath a
    // maximised window frame — the F-6 defect. This pin proves the dialog is
    // portalled OUT: render it inside a transformed container and assert the
    // content is no longer a descendant of that container (nor of the render
    // root), but a child of `document.body` through the Positioner.
    renderWithChakra(
      <div data-testid="transformed-desktop" style={{ transform: 'translateZ(0)' }}>
        <OrderConfirmation
          invocation={invocation()}
          appName={APP}
          label={LABEL}
          onConfirm={() => {}}
          onCancel={() => {}}
        />
      </div>,
    );
    const root = await screen.findByTestId(ORDER_CONFIRMATION_TESTID);
    const desktop = screen.getByTestId('transformed-desktop');

    // NOT a descendant of the transformed (stacking-context) container.
    expect(desktop.contains(root)).toBe(false);
    // Mounted under document.body: <Dialog.Content> < <Dialog.Positioner> < body.
    expect(document.body.contains(root)).toBe(true);
    expect(root.parentElement?.parentElement).toBe(document.body);
  });
});

/* ------------------------------------------------------------------------- */
/* Spec #3295 R4-A — the pinned design is NO motion under reduced motion (F-40) */
/* ------------------------------------------------------------------------- */

/** vitest runs with cwd = apps/ui (the package root) — the family's source-read idiom. */
function readConfirmationSource(): string {
  return readFileSync(
    resolve(process.cwd(), 'src/shared/components/companion/OrderConfirmation.tsx'),
    'utf8',
  );
}

/** The one declaration the design pin rests on, anchored on the element that owns it. */
const REDUCE_FRAGMENT = "_motionReduce={{ animation: 'none !important' }}";

/**
 * `Dialog.Content`'s OWN opening tag — the bound the pin is anchored to.
 *
 * Delimited by the tag itself (its first `>` on a line of its own) rather than a
 * character window: fixed windows either go stale when a comment grows or silently
 * widen until they cover a neighbouring element. A file-wide `toContain` would be
 * satisfied by any future edit to any other subject in this module.
 */
function contentOpeningTag(text: string): string {
  return /<Dialog\.Content\b[\s\S]*?\n\s*>/.exec(text)?.[0] ?? '';
}

describe('OrderConfirmation — NO motion under reduced motion (Spec #3295 R4-A / F-40)', () => {
  it('the DIALOG CONTENT slot carries an important reduce condition, and no weaker form satisfies it', () => {
    // The subject is the CONTENT SLOT, not this file: F-40 measured
    // `animationName: "scale-in, fade-in"` / `animationDuration: "0.2s"` on it and
    // `matchedReduceRules: []`. That motion is NOT declared here — it is Chakra's
    // `dialog` recipe (`_open` → `scale-in, fade-in`), so a "no motion" design pin
    // has to be asserted AGAINST the recipe, never assumed from the absence of
    // motion props. This pin owns the property the row reads.
    const source = readConfirmationSource();

    // One content slot: the tag capture below is unambiguous.
    expect(source.match(/<Dialog\.Content\b/g)).toHaveLength(1);

    const tag = contentOpeningTag(source);
    // NON-VACUITY: the capture is really the content element's opening tag, so a
    // failed capture cannot make the assertions below pass on an empty string.
    expect(tag).toContain('data-testid={ORDER_CONFIRMATION_TESTID}');

    // THE PIN — the condition is ON `Dialog.Content`, with the `important`
    // qualifier that makes it win from the declaration alone.
    expect(tag).toContain(REDUCE_FRAGMENT);

    // One declaration on the tag, two in the file (the Content slot and the
    // Backdrop slot): no second copy can satisfy the anchored match, and no
    // second declaration can shadow this one.
    expect(tag.split('_motionReduce')).toHaveLength(2);
    expect(source.split(REDUCE_FRAGMENT)).toHaveLength(3);

    // MUTATION CONTROL A — the DEFECT (round 3's measured world: no reduce
    // condition at all). Removing the fragment from the content tag must defeat
    // the pin (scoped to the tag: the backdrop slot carries the same fragment).
    const contentTag = contentOpeningTag(source);
    const defectWorld = source.replace(contentTag, contentTag.replace(REDUCE_FRAGMENT, ''));
    expect(contentOpeningTag(defectWorld)).not.toContain(REDUCE_FRAGMENT);

    // MUTATION CONTROL B — the measured-INERT shape. The recipe's `_open` rule is
    // `.css-X:is([open], [data-open], [data-state=open])` (specificity 0,2,0) inside
    // `@layer recipes`; a bare `animation: 'none'` is `.css-X` (0,1,0) unlayered, so
    // it survives only while Chakra emits props unlayered (`disableLayers` — the
    // shape every UI test renders under — inverts it). Dropping the qualifier must
    // defeat the pin, or the pin is not testing precedence at all.
    const inertWorld = source.replace(
      contentTag,
      contentTag.replace(REDUCE_FRAGMENT, "_motionReduce={{ animation: 'none' }}"),
    );
    expect(contentOpeningTag(inertWorld)).not.toContain(REDUCE_FRAGMENT);
  });
});

/* ------------------------------------------------------------------------- */
/* Spec #3581 ST-5 — the code payload disclosure                             */
/* ------------------------------------------------------------------------- */

const CODE_PROBE_APP = 'code-probe';

/**
 * The synthetic surface the code payload cases are driven by: two `code`-arg
 * actions (`probe.code.edit` required `code`, `probe.design.create` optional
 * `name` + optional `code`) plus one action declaring BOTH `text` and `code`
 * (the text-precedence probe).
 */
const CODE_PROBE_SURFACE: FredoOrderSurface = {
  actions: [
    {
      id: 'probe.code.edit',
      label: 'Edit circuit code',
      description: 'Replace the circuit code of the current design.',
      risk: 'changing',
      undoable: true,
      args: [{ name: 'code', type: 'string', required: true }],
    },
    {
      id: 'probe.design.create',
      label: 'Create design',
      description: 'Create a new design, optionally with a name and starting circuit code.',
      risk: 'changing',
      undoable: true,
      args: [
        { name: 'name', type: 'string', required: false },
        { name: 'code', type: 'string', required: false },
      ],
    },
    {
      id: 'probe.both.payloads',
      label: 'Both payloads',
      description: 'A probe action declaring both the text and the code argument.',
      risk: 'changing',
      undoable: true,
      args: [
        { name: 'text', type: 'string', required: false },
        { name: 'code', type: 'string', required: false },
      ],
    },
  ],
};

describe('OrderConfirmation — the code payload disclosure (Spec #3581 ST-5)', () => {
  let disposeCodeProbe: (() => void) | null = null;

  beforeEach(() => {
    disposeCodeProbe = registerOrderSurface(CODE_PROBE_APP, CODE_PROBE_SURFACE);
  });

  afterEach(() => {
    clearOrderConfirmationRequest();
    disposeCodeProbe?.();
    disposeCodeProbe = null;
    resetOrderSurfacesForTests();
  });

  function codeInvocation(actionId: string, args: Record<string, string>): OrderInvocation {
    const built = buildOrderInvocation(CODE_PROBE_APP, actionId, args);
    if (built === null) throw new Error('the code-probe invocation could not be built');
    return built;
  }

  function renderCode(
    target: OrderInvocation,
    handlers: { onConfirm?: () => void; onCancel?: () => void } = {},
  ) {
    return renderWithChakra(
      <OrderConfirmation
        invocation={target}
        appName="tscircuit Editor"
        label="Edit circuit code"
        onConfirm={handlers.onConfirm ?? (() => {})}
        onCancel={handlers.onCancel ?? (() => {})}
      />,
    );
  }

  const REALISTIC_CODE = [
    'export default () => (',
    '  <board width="10mm" height="10mm">',
    '    <resistor name="R1" resistance="1k" />',
    '  </board>',
    ')',
    `// ${'filler '.repeat(30)}`,
  ].join('\n');

  it('renders the code payload group: label, verbatim block, byte summary, and NO submit row and NO session line', async () => {
    expect(REALISTIC_CODE.length).toBeGreaterThan(192);
    const { baseElement: container } = renderCode(
      codeInvocation('probe.code.edit', { code: REALISTIC_CODE }),
    );
    await screen.findByTestId(ORDER_CONFIRMATION_TESTID);

    const block = container.querySelector<HTMLElement>('[data-order-payload]');
    expect(block).not.toBeNull();
    expect(block?.getAttribute('data-order-payload')).toBe(JSON.stringify(REALISTIC_CODE));
    expect(block?.getAttribute('data-order-payload-bytes')).toBe(
      String(new TextEncoder().encode(REALISTIC_CODE).length),
    );
    expect(block?.textContent).toBe(renderPayloadGlyphs(REALISTIC_CODE));
    expect(block).toHaveAttribute('tabindex', '0');
    expect(block).toHaveAttribute('role', 'group');
    expect(block?.getAttribute('aria-label')).toBe(ORDER_CODE_PAYLOAD_LABEL);
    expect(container.textContent).toContain(ORDER_CODE_PAYLOAD_LABEL);
    expect(container.textContent).toContain(describePayloadBytes(REALISTIC_CODE));
    expect(container.querySelector('[data-order-submit]')).toBeNull();
    expect(container.querySelector('[data-order-session]')).toBeNull();
    expect(container.textContent).not.toContain('Then Enter');
    expect(container.querySelectorAll('[aria-live]')).toHaveLength(0);
    expect(container.querySelectorAll('[role="status"]')).toHaveLength(0);
  });

  it('the FULL code text is in the DOM and the payload group is the only scroll region', async () => {
    const endSentinel = '// END-SENTINEL-3581';
    const code = `${REALISTIC_CODE}\n${endSentinel}`;
    expect(code.length).toBeGreaterThan(192);
    const { baseElement: container } = renderCode(codeInvocation('probe.code.edit', { code }));
    await screen.findByTestId(ORDER_CONFIRMATION_TESTID);

    const block = container.querySelector<HTMLElement>('[role="group"]');
    expect(block?.textContent).toBe(renderPayloadGlyphs(code));
    expect(block?.textContent).toContain(endSentinel);
    expect(block?.textContent?.endsWith(endSentinel)).toBe(true);
    expect(block?.textContent).not.toContain('…');
    expect(container.querySelectorAll('[role="group"]')).toHaveLength(1);
  });

  it('an EMPTY code renders (empty), the code empty line, zero payload bytes and no submit row or session line', async () => {
    const { baseElement: container } = renderCode(codeInvocation('probe.code.edit', { code: '' }));
    await screen.findByTestId(ORDER_CONFIRMATION_TESTID);

    const block = container.querySelector<HTMLElement>('[data-order-payload]');
    expect(block?.textContent).toBe(ORDER_PAYLOAD_EMPTY_GLYPH);
    expect(block?.getAttribute('data-order-payload')).toBe(JSON.stringify(''));
    expect(block?.getAttribute('data-order-payload-bytes')).toBe('0');
    expect(container.textContent).toContain(ORDER_CODE_PAYLOAD_EMPTY_LINE);
    expect(container.textContent).toContain(describePayloadBytes(''));
    expect(container.textContent).not.toContain(ORDER_PAYLOAD_EMPTY_LINE);
    expect(container.querySelector('[data-order-submit]')).toBeNull();
    expect(container.querySelector('[data-order-session]')).toBeNull();
  });

  it('a MISSING code renders (missing), the code missing line and NO payload hooks, and stays confirmable', async () => {
    const onConfirm = vi.fn();
    const { baseElement: container } = renderCode(
      codeInvocation('probe.design.create', { name: 'Blink' }),
      { onConfirm },
    );
    await screen.findByTestId(ORDER_CONFIRMATION_TESTID);

    const block = container.querySelector<HTMLElement>('[role="group"]');
    expect(block?.textContent).toBe(ORDER_PAYLOAD_MISSING_GLYPH);
    expect(block?.getAttribute('data-order-payload')).toBeNull();
    expect(block?.getAttribute('data-order-payload-bytes')).toBeNull();
    expect(container.textContent).toContain(ORDER_CODE_PAYLOAD_MISSING_LINE);
    expect(container.textContent).not.toContain('bytes - ');
    expect(container.querySelector('[data-order-submit]')).toBeNull();
    expect(container.querySelector('[data-order-session]')).toBeNull();

    fireEvent.click(screen.getByTestId(ORDER_CONFIRMATION_CONFIRM_TESTID));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('the payload kind is declaration-driven: a declaration naming BOTH text and code renders the TEXT branch (text precedence) and a payload-less action renders no group', async () => {
    const both = renderCode(
      codeInvocation('probe.both.payloads', { text: 'hi', code: 'x' }),
    );
    await screen.findByTestId(ORDER_CONFIRMATION_TESTID);
    const bothContainer = both.baseElement;
    expect(bothContainer.textContent).toContain(ORDER_PAYLOAD_LABEL);
    expect(bothContainer.querySelector('[data-order-submit]')).not.toBeNull();
    expect(bothContainer.querySelector('[data-order-session]')).not.toBeNull();
    expect(bothContainer.textContent).not.toContain(ORDER_CODE_PAYLOAD_LABEL);
    both.unmount();

    const { baseElement: payloadless } = renderConfirmation();
    await screen.findByTestId(ORDER_CONFIRMATION_TESTID);
    expect(payloadless.querySelector('[data-order-payload]')).toBeNull();
    expect(payloadless.querySelectorAll('[role="group"]')).toHaveLength(0);
  });

  it('a run whose single payload-bearing step owns code renders the code group and no step-row Then Enter claim', async () => {
    const code = REALISTIC_CODE;
    const step: OrderRunStep = {
      index: 0,
      actionId: 'probe.code.edit',
      label: 'Edit circuit code',
      risk: 'changing',
      undoable: true,
      consequence: null,
      args: { code },
      hostAction: null,
    };
    const run = buildOrderRun({
      appId: CODE_PROBE_APP,
      appName: 'tscircuit Editor',
      hostingId: 'main',
      steps: [step],
    });
    if (run === null) throw new Error('the code-probe run could not be built');
    requestOrderConfirmation({
      invocation: run.gateInvocation,
      label: 'Edit circuit code',
      appName: 'tscircuit Editor',
      run,
    });

    const { baseElement: container } = renderWithChakra(
      <OrderConfirmation
        invocation={run.gateInvocation}
        appName="tscircuit Editor"
        label="Edit circuit code"
        onConfirm={() => {}}
        onCancel={() => {}}
      />,
    );
    await screen.findByTestId(ORDER_CONFIRMATION_TESTID);

    const group = container.querySelector<HTMLElement>('[role="group"]');
    expect(group?.getAttribute('aria-label')).toBe(ORDER_CODE_PAYLOAD_LABEL);
    expect(group?.textContent).toBe(renderPayloadGlyphs(code));
    expect(container.querySelectorAll(`[data-testid="${ORDER_RUN_STEP_TESTID}"]`)).toHaveLength(1);
    const stepRowPayload = container.querySelector<HTMLElement>(
      `[data-testid="${ORDER_RUN_STEP_TESTID}"] [data-order-payload]`,
    );
    expect(stepRowPayload?.getAttribute('data-order-payload')).toBe(JSON.stringify(code));
    expect(stepRowPayload?.textContent).toBe(renderPayloadGlyphs(code));
    expect(container.querySelector('[data-order-submit]')).toBeNull();
    expect(container.querySelector('[data-order-session]')).toBeNull();
    expect(container.textContent).not.toContain('Then Enter');
    clearOrderConfirmationRequest();
  });

  it('the DIALOG BACKDROP slot carries the same important reduce condition as the content slot (mirror pin with planted-defect control)', () => {
    const source = readConfirmationSource();
    const backdropOpeningTag = (text: string) =>
      /<Dialog\.Backdrop\b[\s\S]*?\/>/.exec(text)?.[0] ?? '';
    const backdropTag = backdropOpeningTag(source);

    // NON-VACUITY: the capture is really the backdrop element's opening tag.
    expect(backdropTag).toContain('bg="overlay.scrim"');
    expect(backdropTag).toContain(REDUCE_FRAGMENT);
    expect(source.match(/<Dialog\.Backdrop\b/g)).toHaveLength(1);
    expect(backdropTag.split('_motionReduce')).toHaveLength(2);
    expect(source.split(REDUCE_FRAGMENT)).toHaveLength(3);

    // MUTATION CONTROL A — the backdrop loses its reduce condition.
    const removed = source.replace(
      backdropTag,
      backdropTag.replace(REDUCE_FRAGMENT, ''),
    );
    expect(backdropOpeningTag(removed)).not.toContain(REDUCE_FRAGMENT);

    // MUTATION CONTROL B — the backdrop condition is weakened (no `!important`).
    const weakened = source.replace(
      backdropTag,
      backdropTag.replace(REDUCE_FRAGMENT, "_motionReduce={{ animation: 'none' }}"),
    );
    expect(backdropOpeningTag(weakened)).not.toContain(REDUCE_FRAGMENT);
  });
});
