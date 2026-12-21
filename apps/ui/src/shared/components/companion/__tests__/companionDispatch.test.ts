/**
 * Spec #2892 ST-3 — product-unit pins for the ONE pure dispatch contract.
 *
 * Deterministic, no React harness: `companionDispatch.ts` is pure, so every
 * guarantee REQ-5/REQ-6/REQ-7 relies on is asserted directly:
 *
 *   REQ-5 — accepted sends are FIFO; the bar's waiting copy/count derivation.
 *   REQ-6 — `resolveSendOutcome` is the ONE decision table (queue vs interrupt
 *           while generating; dispatch otherwise).
 *   REQ-7 — exactly-once: `dequeue()` removes synchronously and returns the
 *           exact item, so it can never be dispatched twice; `enqueue` always
 *           accepts (never throws / never returns `rejected`).
 *   REQ-12 — the bound copy + testid constants.
 *
 * The live legs (real rapid sends against a served app) are the tester's; these
 * pin the contract the entity/launcher consume.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  APP_MODE_CONTEXT_LABEL,
  APP_MODE_CONTEXT_OMITTED_MARKER,
  APP_MODE_HEADER,
  APP_MODE_PROMPT_LABEL,
  QUEUED_WAITING_COPY,
  QUEUED_WAITING_TESTID,
  buildCompanionTurnMessages,
  companionAppModeContent,
  companionCatalogueContent,
  companionGroundingContent,
  companionScreenContextContent,
  createCompanionSendQueue,
  fitScreenContextOutline,
  fitScreenContextStructuredLeg,
  queuedWaitingCopy,
  resolveSendOutcome,
  screenRegionContextLine,
} from '../companionDispatch';
import type { CompanionAskOptions } from '../companionDispatch';
import {
  ORDER_CATALOGUE_EMPTY_MARKER,
  ORDER_CATALOGUE_HEADER,
  ORDER_CATALOGUE_OTHER_WEBVIEW_MARKER,
  buildOrderCatalogue,
  buildOrderCatalogueContext,
  orderCatalogueToolDefinitions,
} from '../../../order/orderCatalogue';
import type { OrderCatalogue, OrderCatalogueEntry } from '../../../order/orderCatalogue';
import {
  ORDER_RISK_CLASSES,
  classifyOrder,
  registerOrderSurface,
  resetOrderSurfacesForTests,
} from '../../../order/actionRisk';
import { WIREFRAME_ORDER_SURFACE } from '../../../order/wireframeOrderSurface';
import {
  APP_MODE_CONTEXT_MAX_BYTES,
  APP_MODE_MAX_BYTES,
  APP_MODE_PROMPT_MAX_BYTES,
  listAppModeAppIds,
  readAppModeTurnData,
  registerAppMode,
  resetAppModeForTests,
} from '../../../app-agent/appMode';
import type {
  AppModeContext,
  AppModeContextEntry,
  AppModeContextProvider,
  AppModeDeclaration,
  AppModeTurnData,
} from '../../../app-agent/appMode';
import { COMPANION_CAPABILITY_LIMITS } from '../../../companion/grounding';
import type { CompanionGrounding } from '../../../companion/grounding';
import {
  SCREEN_OUTLINE_MAX_BYTES,
  serializeOutline,
  utf8ByteLength,
} from '../../../app-intelligibility/screenOutline';
import type { ScreenOutline } from '../../../app-intelligibility/screenOutline';
import {
  SCREEN_SNAPSHOT_MAX_BYTES,
  serializeStructuredLeg,
  type ScreenSnapshotPair,
  type StructuredLeg,
} from '../../../app-intelligibility/screenSnapshot';
import type { ScreenRegion } from '../../../app-intelligibility/regionSelection';
import type { AppDescription } from '../../../app-intelligibility/description';

const PERSONA = 'You are Fredo, a friendly, concise desktop assistant.';

/**
 * #3151 ST-2 — a minimal grounding payload used as the exact grounding stimulus.
 * Deliberately a literal (not a registry read) so the seam's assertion is about
 * the EXACT object the caller hands over, including JSON.stringify key order.
 */
function makeContext(overrides: Partial<CompanionGrounding> = {}): CompanionGrounding {
  return {
    version: 1,
    appId: 'wireframe',
    appName: 'Wireframe',
    selection: { count: 0, kinds: [], label: null, ids: [] },
    dirty: false,
    ...overrides,
  };
}

/**
 * Shared teardown for the two module-scoped registries the #3508 ST-2 pins seed
 * (G-565): every app-mode registration and every order surface is dropped before
 * and after each case, so no pin in the file inherits a fixture app or surface.
 */
beforeEach(() => {
  resetAppModeForTests();
  resetOrderSurfacesForTests();
});

afterEach(() => {
  resetAppModeForTests();
  resetOrderSurfacesForTests();
  vi.restoreAllMocks();
});

// ── createCompanionSendQueue — FIFO + exactly-once (REQ-5/REQ-7) ──────────────

describe('createCompanionSendQueue — FIFO append + exactly-once dequeue', () => {
  it('reports a 1-based position and a fresh id for every enqueue', () => {
    const queue = createCompanionSendQueue();

    const first = queue.enqueue('alpha');
    const second = queue.enqueue('beta');
    const third = queue.enqueue('gamma');

    expect(first.outcome).toBe('queued');
    expect(first.queuePosition).toBe(1);
    expect(second.queuePosition).toBe(2);
    expect(third.queuePosition).toBe(3);

    expect(typeof first.queueId).toBe('string');
    expect(first.queueId).not.toBe('');
    expect(second.queueId).not.toBe('');
    expect(third.queueId).not.toBe('');

    // The exactly-once witness is unique per enqueue.
    expect(new Set([first.queueId, second.queueId, third.queueId]).size).toBe(3);
  });

  it('dequeues in FIFO order and carries the enqueued text', () => {
    const queue = createCompanionSendQueue();
    const alpha = queue.enqueue('alpha');
    const beta = queue.enqueue('beta');
    const gamma = queue.enqueue('gamma');

    expect(queue.dequeue()).toEqual({ id: alpha.queueId, text: 'alpha' });
    expect(queue.dequeue()).toEqual({ id: beta.queueId, text: 'beta' });
    expect(queue.dequeue()).toEqual({ id: gamma.queueId, text: 'gamma' });
    expect(queue.dequeue()).toBeUndefined();
  });

  it('removes synchronously — an item is never returned twice (exactly-once)', () => {
    const queue = createCompanionSendQueue();
    queue.enqueue('only');

    const first = queue.dequeue();
    const second = queue.dequeue();

    expect(first?.text).toBe('only');
    expect(second).toBeUndefined();
    expect(queue.size()).toBe(0);
  });

  it('tracks size across enqueue and dequeue', () => {
    const queue = createCompanionSendQueue();
    expect(queue.size()).toBe(0);

    queue.enqueue('a');
    queue.enqueue('b');
    expect(queue.size()).toBe(2);

    queue.dequeue();
    expect(queue.size()).toBe(1);

    queue.dequeue();
    expect(queue.size()).toBe(0);

    // An empty dequeue is a no-op, never negative.
    expect(queue.dequeue()).toBeUndefined();
    expect(queue.size()).toBe(0);
  });

  it('enqueue never throws and always accepts (even empty / whitespace text)', () => {
    const queue = createCompanionSendQueue();
    const inputs = ['', '   ', 'a'.repeat(10_000), 'line\nbreak', 'emoji 🚀'];

    expect(() => {
      for (const text of inputs) {
        const result = queue.enqueue(text);
        expect(result.outcome).toBe('queued');
      }
    }).not.toThrow();

    expect(queue.size()).toBe(inputs.length);
    expect(queue.dequeue()?.text).toBe('');
  });

  it('drainAll returns the remaining items in FIFO order and empties the queue', () => {
    const queue = createCompanionSendQueue();
    const first = queue.enqueue('one');
    const second = queue.enqueue('two');
    const third = queue.enqueue('three');

    // Drop the oldest first, then drain what remains.
    expect(queue.dequeue()?.text).toBe('one');

    const drained = queue.drainAll();
    expect(drained).toEqual([
      { id: second.queueId, text: 'two' },
      { id: third.queueId, text: 'three' },
    ]);
    expect(first.queueId).not.toBe(second.queueId);

    expect(queue.size()).toBe(0);
    expect(queue.dequeue()).toBeUndefined();
    expect(queue.drainAll()).toEqual([]);
  });

  it('keeps instances independent (entity-scoped state, no module-level leak)', () => {
    const a = createCompanionSendQueue();
    const b = createCompanionSendQueue();

    a.enqueue('only-a');

    expect(a.size()).toBe(1);
    expect(b.size()).toBe(0);
    expect(b.dequeue()).toBeUndefined();
  });
});

// ── resolveSendOutcome — the ONE decision table (REQ-6) ───────────────────────

describe('resolveSendOutcome — disposition x generating truth table', () => {
  it('dispatches immediately when no generation is in flight (mode irrelevant)', () => {
    expect(resolveSendOutcome('queue', false)).toBe('dispatch');
    expect(resolveSendOutcome('interrupt', false)).toBe('dispatch');
  });

  it('queues while generating under the default `queue` disposition', () => {
    expect(resolveSendOutcome('queue', true)).toBe('queue');
  });

  it('interrupts while generating under the `interrupt` disposition', () => {
    expect(resolveSendOutcome('interrupt', true)).toBe('interrupt');
  });
});

// ── queuedWaitingCopy + bound constants (REQ-5/REQ-12) ────────────────────────

describe('queuedWaitingCopy — the bar waiting copy (REQ-5)', () => {
  it('returns the base sentence for a single queued send', () => {
    expect(queuedWaitingCopy(1)).toBe(QUEUED_WAITING_COPY);
    expect(QUEUED_WAITING_COPY).toBe('Queued — waiting for Fredo…');
  });

  it('returns the counted sentence for two or more queued sends', () => {
    expect(queuedWaitingCopy(2)).toBe('2 queued — waiting for Fredo…');
    expect(queuedWaitingCopy(5)).toBe('5 queued — waiting for Fredo…');
  });

  it('is defensive for non-positive counts (never rendered below 1)', () => {
    expect(queuedWaitingCopy(0)).toBe(QUEUED_WAITING_COPY);
    expect(queuedWaitingCopy(-3)).toBe(QUEUED_WAITING_COPY);
  });
});

describe('bound constants (REQ-12)', () => {
  it('exposes the bound testid the launcher renders', () => {
    expect(QUEUED_WAITING_TESTID).toBe('launcher-command-queued');
  });
});

// ── #3120 ST-3 — the companion grounding seam (R-2.2) ─────────────────────────

describe('#3120 ST-3 — companionGroundingContent', () => {
  it('returns null when no context is supplied (legacy turn)', () => {
    expect(companionGroundingContent()).toBeNull();
    expect(companionGroundingContent({})).toBeNull();
    expect(companionGroundingContent({ context: undefined })).toBeNull();
  });

  it('returns the exact JSON.stringify(context) for a supplied payload', () => {
    const context = makeContext();
    const grounding = companionGroundingContent({ context });

    expect(grounding).toBe(JSON.stringify(context));
    expect(JSON.parse(grounding as string)).toStrictEqual(context);
  });

  it('bounds the payload by maxContextBytes (multi-byte aware)', () => {
    // 5,000 astral code points = 20,000 UTF-8 bytes > 16,384 — even though the
    // JS string is only 10,000 UTF-16 units. The cap is measured in BYTES.
    const oversized = makeContext({ appId: '🚀'.repeat(5_000) });
    expect(companionGroundingContent({ context: oversized })).toBeNull();

    // A comfortably under-cap payload still grounds.
    const within = makeContext({ appId: 'x'.repeat(8_000) });
    const grounding = companionGroundingContent({ context: within });
    expect(grounding).toBe(JSON.stringify(within));
    expect(new TextEncoder().encode(grounding as string).length).toBeLessThanOrEqual(
      COMPANION_CAPABILITY_LIMITS.maxContextBytes,
    );
    expect(COMPANION_CAPABILITY_LIMITS.maxContextBytes).toBe(16384);
  });
});

describe('#3120 ST-3 — buildCompanionTurnMessages', () => {
  it('without a context returns the byte-identical legacy [persona, user] pair', () => {
    expect(buildCompanionTurnMessages('hello', PERSONA)).toStrictEqual([
      { role: 'system', content: PERSONA },
      { role: 'user', content: 'hello' },
    ]);
  });

  it('prepends exactly ONE grounding system message before persona + user', () => {
    const context = makeContext();
    const messages = buildCompanionTurnMessages('where am I?', PERSONA, { context });

    expect(messages).toStrictEqual([
      { role: 'system', content: JSON.stringify(context) },
      { role: 'system', content: PERSONA },
      { role: 'user', content: 'where am I?' },
    ]);
    // Exactly one grounding message — the persona is the shipped one.
    expect(messages.filter((m) => m.role === 'system')).toHaveLength(2);
    expect(messages.filter((m) => m.role === 'user')).toHaveLength(1);
    expect(messages.filter((m) => m.role === 'assistant')).toHaveLength(0);
  });

  it('adds no transcript/history: the turn length is exactly 2 or 3', () => {
    expect(buildCompanionTurnMessages('a', PERSONA)).toHaveLength(2);
    expect(buildCompanionTurnMessages('a', PERSONA, { context: makeContext() })).toHaveLength(3);
  });

  it('never injects an over-cap context (stays bounded, never truncated JSON)', () => {
    const oversized = makeContext({ appId: 'x'.repeat(20_000) });
    expect(buildCompanionTurnMessages('hello', PERSONA, { context: oversized })).toStrictEqual([
      { role: 'system', content: PERSONA },
      { role: 'user', content: 'hello' },
    ]);
  });

  it('keeps the audio turn clip-shaped: an empty user turn, never a fabricated transcript', () => {
    const context = makeContext();
    const messages = buildCompanionTurnMessages('', PERSONA, { context });

    expect(messages).toStrictEqual([
      { role: 'system', content: JSON.stringify(context) },
      { role: 'system', content: PERSONA },
      { role: 'user', content: '' },
    ]);
  });
});

describe('#3120 ST-3 — the FIFO carries the grounding context', () => {
  it('stores the context on the queued item and returns it on dequeue', () => {
    const queue = createCompanionSendQueue();
    const context = makeContext();

    const first = queue.enqueue('grounded', { context });
    const item = queue.dequeue();

    expect(item).toEqual({ id: first.queueId, text: 'grounded', context });
    // The same grounding reference is carried (no re-serialization on the way in).
    expect(item?.context).toBe(context);
  });

  it('omits the context key entirely for a legacy send (never an explicit undefined)', () => {
    const queue = createCompanionSendQueue();

    queue.enqueue('legacy');
    const item = queue.dequeue();

    expect(item).toBeDefined();
    expect('context' in (item as object)).toBe(false);
    expect(item).toEqual({ id: item?.id, text: 'legacy' });
  });

  it('drainAll preserves each queued item’s context', () => {
    const queue = createCompanionSendQueue();
    const context = makeContext({ appId: 'wireframe-map' });

    queue.enqueue('one');
    queue.enqueue('two', { context });

    const drained = queue.drainAll();

    expect(drained).toHaveLength(2);
    expect('context' in (drained[0] as object)).toBe(false);
    expect(drained[1].context).toBe(context);
  });
});

// ── Spec #3244 ST-4 — the injected pair's screen-context message ──────────────

describe('#3244 ST-4 — the screen pair becomes ONE bounded system message', () => {
  function outline(count: number): ScreenOutline {
    return {
      nodes: Array.from({ length: count }, (_unused, index) => ({
        role: 'button',
        name: `Control ${index}`,
        tag: 'button',
        bbox: [index, index * 2, 90, 24] as const,
      })),
      truncated: false,
    };
  }

  /** The projection arm — the leg this older block exercises end-to-end. */
  function projectionPair(count: number): ScreenSnapshotPair {
    return {
      screenshotPngBase64: 'iVBORw0KGgo=',
      structured: { leg: 'outline-projection', outline: outline(count) },
    };
  }

  const DESCRIPTION: AppDescription = {
    appId: 'qa3244-untaught',
    name: 'Sample Reader',
    description: 'A sample reader app Fredo was never taught about.',
  };

  it('with no pair supplied the legacy message list stays byte-identical', () => {
    // Even a description alone adds nothing: only a PAIR opens the screen message.
    expect(buildCompanionTurnMessages('hello', PERSONA)).toStrictEqual([
      { role: 'system', content: PERSONA },
      { role: 'user', content: 'hello' },
    ]);
    expect(
      buildCompanionTurnMessages('hello', PERSONA, { description: DESCRIPTION }),
    ).toStrictEqual([
      { role: 'system', content: PERSONA },
      { role: 'user', content: 'hello' },
    ]);
  });

  it('adds EXACTLY ONE system message for a supplied pair (the screenshot is not a message)', () => {
    const messages = buildCompanionTurnMessages('do the thing', PERSONA, {
      screen: projectionPair(3),
      description: DESCRIPTION,
    });

    expect(messages).toHaveLength(3);
    expect(messages.filter((m) => m.role === 'system')).toHaveLength(2);
    expect(messages.filter((m) => m.role === 'user')).toHaveLength(1);
    // The screen context is the ONE added message (dynamic context precedes the
    // persona, exactly as the grounding message does), and it carries the
    // description AND the projection leg (R-2b).
    const screen = messages[0];
    expect(screen?.role).toBe('system');
    expect(screen?.content).toContain('APP: Sample Reader (qa3244-untaught)');
    expect(screen?.content).toContain('DESCRIPTION: A sample reader app Fredo was never taught about.');
    expect(screen?.content).toContain('Control 0');
    expect(screen?.content).toContain('OUTLINE: ');
    expect(messages[1]).toEqual({ role: 'system', content: PERSONA });
    expect(messages[2]).toEqual({ role: 'user', content: 'do the thing' });
  });

  it('labels a SNAPSHOT leg as SNAPSHOT and carries its components', () => {
    // Spec #3290 — the leg's identity is visible in the message, so the model (and
    // a reader of the transcript) can tell a snapshot turn from a projection turn.
    const snapshotLeg: StructuredLeg = {
      leg: 'snapshot',
      snapshot: {
        appId: 'qa3244-untaught',
        components: [
          { ref: 'r-1', component: 'button', label: 'Control 0', value: 'v', actions: ['go'] },
        ],
      },
      truncated: false,
    };
    const messages = buildCompanionTurnMessages('do the thing', PERSONA, {
      screen: { screenshotPngBase64: 'AAAA', structured: snapshotLeg },
      description: DESCRIPTION,
    });
    const content = messages[0]?.content ?? '';
    expect(content).toContain('SNAPSHOT: ');
    expect(content).not.toContain('OUTLINE: ');
    expect(content).toContain('Control 0');
    // The message and the receipt read the SAME serialization.
    expect(content.endsWith(serializeStructuredLeg(snapshotLeg))).toBe(true);
  });

  it('still adds exactly ONE message when no description is supplied', () => {
    const messages = buildCompanionTurnMessages('hi', PERSONA, {
      screen: projectionPair(1),
    });
    expect(messages).toHaveLength(3);
    expect(messages[0]?.content).not.toContain('APP:');
    expect(messages[0]?.content).toContain('Control 0');
  });

  it('bounds the screen message by the PROJECTION leg’s own budget, trimming it', () => {
    const messages = buildCompanionTurnMessages('go', PERSONA, {
      screen: projectionPair(400),
      description: DESCRIPTION,
    });
    const content = messages[0]?.content ?? '';
    expect(utf8ByteLength(content)).toBeLessThanOrEqual(SCREEN_OUTLINE_MAX_BYTES);
    // Truncation is DECLARED on the leg, never a silent drop.
    expect(content).toContain('"truncated":true');
  });

  it('bounds the screen message by the SNAPSHOT leg’s own budget, trimming it', () => {
    // The two legs read DIFFERENT budget constants; this is the snapshot one, and
    // the control is that the message never exceeds it.
    const components = Array.from({ length: 200 }, (_unused, index) => ({
      ref: `c-${index}`,
      component: 'button',
      label: `Component ${index}`,
      value: '',
      actions: [] as string[],
    }));
    const messages = buildCompanionTurnMessages('go', PERSONA, {
      screen: {
        screenshotPngBase64: 'AAAA',
        structured: {
          leg: 'snapshot',
          snapshot: { appId: 'qa3244-untaught', components },
          truncated: false,
        },
      },
      description: DESCRIPTION,
    });
    const content = messages[0]?.content ?? '';
    expect(utf8ByteLength(content)).toBeLessThanOrEqual(SCREEN_SNAPSHOT_MAX_BYTES);
    expect(content).toContain('"truncated":true');
  });

  it('companionScreenContextContent is null without a pair and matches the built message', () => {
    expect(companionScreenContextContent()).toBeNull();
    expect(companionScreenContextContent({ description: DESCRIPTION })).toBeNull();

    const screen = projectionPair(2);
    const content = companionScreenContextContent({ screen, description: DESCRIPTION });
    const built = buildCompanionTurnMessages('go', PERSONA, { screen, description: DESCRIPTION });
    expect(content).toBe(built[0]?.content);
  });

  it('fitScreenContextOutline still guarantees the composed projection message fits', () => {
    // Spec #3290 keeps this exported fitter for the projection arm; the ONE entry
    // the composition uses is `fitScreenContextStructuredLeg`.
    const raw = outline(400);
    const fitted = fitScreenContextOutline(raw, DESCRIPTION);
    expect(fitted.truncated).toBe(true);
    expect(fitted.nodes.length).toBeLessThan(raw.nodes.length);

    const viaPair = fitScreenContextStructuredLeg(
      { leg: 'outline-projection', outline: raw },
      DESCRIPTION,
    );
    expect(viaPair.leg).toBe('outline-projection');
    if (viaPair.leg !== 'outline-projection') return;
    // The pair fitter delegates to the shipped outline fitter — ONE fitter per leg.
    expect(viaPair.outline).toEqual(fitted);
  });

  it('fitScreenContextStructuredLeg fits a SNAPSHOT leg under its own budget', () => {
    const components = Array.from({ length: 200 }, (_unused, index) => ({
      ref: `c-${index}`,
      component: 'button',
      label: `Component ${index}`,
      value: '',
      actions: [] as string[],
    }));
    const fitted = fitScreenContextStructuredLeg(
      {
        leg: 'snapshot',
        snapshot: { appId: 'qa3244-untaught', components },
        truncated: false,
      },
      DESCRIPTION,
    );
    expect(fitted.leg).toBe('snapshot');
    if (fitted.leg !== 'snapshot') return;
    expect(fitted.truncated).toBe(true);
    expect(fitted.snapshot.components.length).toBeLessThan(components.length);
    // The fitted leg fits the budget the label and header were charged from.
    const labelBytes = utf8ByteLength('SNAPSHOT: ');
    const headerBytes = utf8ByteLength(
      `APP: ${DESCRIPTION.name} (${DESCRIPTION.appId})\nDESCRIPTION: ${DESCRIPTION.description}\n`,
    );
    expect(utf8ByteLength(serializeStructuredLeg(fitted))).toBeLessThanOrEqual(
      SCREEN_SNAPSHOT_MAX_BYTES - headerBytes - labelBytes,
    );
  });
});

// ── Spec #3246 C2 — the region leg of the screen-context message ─────────────

describe('#3246 C2 — the REGION line and the byte-budget ordering (R-1.1)', () => {
  const DESCRIPTION: AppDescription = {
    appId: 'wireframe',
    name: 'Wireframe',
    description: 'Draw and edit a wireframe document.',
  };

  // A region over the top-left quarter of a 400 × 300 app frame.
  const REGION: ScreenRegion = { x: 0, y: 0, width: 120, height: 80 };

  function outline(count: number): ScreenOutline {
    return {
      nodes: Array.from({ length: count }, (_unused, index) => ({
        role: 'button',
        name: `Control ${index}`,
        tag: 'button',
        bbox: [index, index * 2, 40, 20] as const,
      })),
      truncated: false,
    };
  }

  const HEADER = `APP: ${DESCRIPTION.name} (${DESCRIPTION.appId})\nDESCRIPTION: ${DESCRIPTION.description}\n`;

  it('renders the region in ONE line, with the exact sentence and integers', () => {
    expect(screenRegionContextLine(REGION)).toBe(
      'REGION: 0,0,120,80 (CSS px, viewport-relative; the subject of this order)\n',
    );
    // Rounded for the model's benefit but never re-scaled — the line stays in the
    // space the user drew in (the physical conversion is the capture's job).
    expect(screenRegionContextLine({ x: 1.4, y: 2.6, width: 10.5, height: 20.4 })).toBe(
      'REGION: 1,3,11,20 (CSS px, viewport-relative; the subject of this order)\n',
    );
  });

  it('a region-scoped message carries exactly ONE REGION line, before the projection', () => {
    const content = companionScreenContextContent({
      screen: {
        screenshotPngBase64: 'AAAA',
        structured: { leg: 'outline-projection', outline: outline(2) },
        region: REGION,
        regionCaptureRect: { x: 0, y: 0, width: 120, height: 80 },
      },
      description: DESCRIPTION,
    });
    expect(content).not.toBeNull();
    expect(content?.match(/REGION:/g)).toHaveLength(1);
    expect(content?.startsWith(`${HEADER}REGION: 0,0,120,80`)).toBe(true);
    expect(content?.indexOf('REGION:')).toBeLessThan(content?.indexOf('OUTLINE:') ?? -1);
  });

  it('a projection pair with no region renders no REGION line', () => {
    const screen: ScreenSnapshotPair = {
      screenshotPngBase64: 'AAAA',
      structured: { leg: 'outline-projection', outline: outline(2) },
    };
    const withRegionArgAbsent = companionScreenContextContent({
      screen,
      description: DESCRIPTION,
    });
    expect(withRegionArgAbsent).not.toContain('REGION:');
    // The fitted projection is the shipped fit through the ONE pair fitter; the
    // message appends exactly the leg's label and its serialized body.
    const fitted = fitScreenContextStructuredLeg(screen.structured, DESCRIPTION);
    expect(fitted.leg).toBe('outline-projection');
    if (fitted.leg !== 'outline-projection') return;
    expect(withRegionArgAbsent).toBe(`${HEADER}OUTLINE: ${serializeOutline(fitted.outline)}`);
  });

  it('charges the REGION line BEFORE fitting (the line survives, the leg yields)', () => {
    // A projection sized to fit the WHOLE-APP budget with ~5 bytes to spare: it fits
    // without a region line and cannot fit once that line is charged. Charging the
    // line AFTER the fit (the defect world) would keep the node here.
    const oneNode = (name: string): ScreenOutline => ({
      nodes: [{ role: 'button', name, tag: 'button', bbox: [0, 0, 10, 10] }],
      truncated: false,
    });
    const probeBytes = utf8ByteLength(serializeOutline(oneNode('x')));
    const target = SCREEN_OUTLINE_MAX_BYTES - utf8ByteLength(HEADER) - 5;
    const name = 'x'.repeat(Math.max(1, target - probeBytes + 1));
    const boundary = oneNode(name);
    expect(utf8ByteLength(serializeOutline(boundary))).toBeLessThanOrEqual(
      SCREEN_OUTLINE_MAX_BYTES - utf8ByteLength(HEADER),
    );

    // The control: without a region the node fits.
    const wholeApp = fitScreenContextOutline(boundary, DESCRIPTION);
    expect(wholeApp.nodes).toHaveLength(1);
    expect(wholeApp.truncated).toBe(false);

    // With the region the same node does NOT fit — the line was charged first.
    const regionScoped = fitScreenContextOutline(boundary, DESCRIPTION, REGION);
    expect(regionScoped.nodes).toHaveLength(0);
    expect(regionScoped.truncated).toBe(true);

    // ... and the composed region message still carries its REGION line.
    const content = companionScreenContextContent({
      screen: {
        screenshotPngBase64: 'AAAA',
        structured: { leg: 'outline-projection', outline: boundary },
        region: REGION,
        regionCaptureRect: { x: 0, y: 0, width: 120, height: 80 },
      },
      description: DESCRIPTION,
    });
    expect(content).toContain('REGION: 0,0,120,80');
  });
});

describe('#3246 C2 — the queue carries the pair across the wait (R-1.6)', () => {
  const DESCRIPTION: AppDescription = {
    appId: 'wireframe',
    name: 'Wireframe',
    description: 'Draw and edit a wireframe document.',
  };

  const OUTLINE: ScreenOutline = {
    nodes: [{ role: 'button', name: 'Save', tag: 'button', bbox: [1, 2, 3, 4] }],
    truncated: false,
  };

  const REGION: ScreenRegion = { x: 10, y: 20, width: 120, height: 80 };

  it('carries the region-scoped pair and its description on the queued item', () => {
    const queue = createCompanionSendQueue();
    const screen: ScreenSnapshotPair = {
      screenshotPngBase64: 'AAAA',
      structured: { leg: 'outline-projection', outline: OUTLINE },
      region: REGION,
      regionCaptureRect: { x: 10, y: 20, width: 120, height: 80 },
    };

    const result = queue.enqueue('fill it green', { screen, description: DESCRIPTION });
    const item = queue.dequeue();

    // The subject rides the queue: a drained turn is still region-scoped.
    expect(item?.screen).toBe(screen);
    expect(item?.screen?.region).toEqual(REGION);
    expect(item?.description).toBe(DESCRIPTION);
    expect(item?.id).toBe(result.queueId);
  });

  it('carries a pair with NO region (a whole-app turn drains unchanged)', () => {
    const queue = createCompanionSendQueue();
    const screen: ScreenSnapshotPair = {
      screenshotPngBase64: 'AAAA',
      structured: { leg: 'outline-projection', outline: OUTLINE },
    };
    queue.enqueue('whole app please', { screen });
    const item = queue.dequeue();
    expect(item?.screen).toBe(screen);
    expect(Object.prototype.hasOwnProperty.call(item?.screen ?? {}, 'region')).toBe(false);
  });

  it('omits the screen / description keys for a send that carried neither (G-413)', () => {
    const queue = createCompanionSendQueue();
    queue.enqueue('legacy');
    const item = queue.dequeue();

    expect(item).toBeDefined();
    const carried = item as object;
    expect('screen' in carried).toBe(false);
    expect('description' in carried).toBe(false);
    expect(item).toEqual({ id: item?.id, text: 'legacy' });
  });

  it('carries the pair WITHOUT a description when that is all the send had', () => {
    const queue = createCompanionSendQueue();
    const screen: ScreenSnapshotPair = {
      screenshotPngBase64: 'AAAA',
      structured: { leg: 'outline-projection', outline: OUTLINE },
    };
    queue.enqueue('pair only', { screen });
    const item = queue.dequeue();
    expect(item?.screen).toBe(screen);
    expect('description' in (item as object)).toBe(false);
    expect('context' in (item as object)).toBe(false);
  });
});

// ── Spec #3466 ST-1 — catalogue-aware turn context + queue carry ──────────────

const CATALOGUE_ENTRY: OrderCatalogueEntry = {
  id: 'wireframe.element.fill',
  label: 'Fill element',
  description: 'Set the fill colour of one shape element.',
  risk: 'changing',
  undoable: true,
  consequence: null,
  args: [
    { name: 'elementId', type: 'string', required: true },
    { name: 'fill', type: 'string', required: true },
  ],
  parameters: {
    type: 'object',
    properties: { elementId: { type: 'string' }, fill: { type: 'string' } },
    required: ['elementId', 'fill'],
  },
};

const WIREFRAME_CATALOGUE: OrderCatalogue = {
  appId: 'wireframe',
  appName: 'Wireframe',
  scope: 'host',
  actions: [CATALOGUE_ENTRY],
};

const ZERO_ACTIONS_CATALOGUE: OrderCatalogue = {
  appId: 'mission-monitor',
  appName: 'Mission Monitor',
  scope: 'host',
  actions: [],
};

const OTHER_WEBVIEW_CATALOGUE: OrderCatalogue = {
  appId: 'fixture-installed',
  appName: 'Installed Fixture',
  scope: 'otherWebview',
  actions: [],
};

const CATALOGUE_RULE_LINE =
  'RULE: Select ONLY an action id listed above in the order skill. If no listed action can carry out the request, say plainly that Wireframe cannot do that and call the order skill for nothing.';

describe('#3466 ST-1 — companionCatalogueContent: null when absent, rendered text otherwise', () => {
  it('returns null whenever no catalogue is supplied', () => {
    expect(companionCatalogueContent()).toBeNull();
    expect(companionCatalogueContent({})).toBeNull();
    expect(companionCatalogueContent({ catalogue: undefined })).toBeNull();
  });

  it('returns buildOrderCatalogueContext(catalogue) when a catalogue is supplied', () => {
    const content = companionCatalogueContent({ catalogue: WIREFRAME_CATALOGUE });
    expect(content).toBe(buildOrderCatalogueContext(WIREFRAME_CATALOGUE));
    expect(content).toContain('APP ACTION CATALOGUE (Wireframe / wireframe):');
    expect(content).toContain('- wireframe.element.fill |');
    expect(content).toContain(CATALOGUE_RULE_LINE);
  });
});

describe('#3466 ST-1 — buildCompanionTurnMessages: exactly ONE catalogue message in order', () => {
  const SCREEN: ScreenSnapshotPair = {
    screenshotPngBase64: 'iVBORw0KGgo=',
    structured: {
      leg: 'outline-projection',
      outline: {
        nodes: [{ role: 'button', name: 'Save', tag: 'button', bbox: [1, 2, 3, 4] }],
        truncated: false,
      },
    },
  };
  const DESCRIPTION: AppDescription = {
    appId: 'wireframe',
    name: 'Wireframe',
    description: 'Draw and edit a wireframe document.',
  };

  it('adds exactly one catalogue system message before persona + user when alone', () => {
    const messages = buildCompanionTurnMessages('fill it', PERSONA, {
      catalogue: WIREFRAME_CATALOGUE,
    });

    expect(messages).toStrictEqual([
      { role: 'system', content: buildOrderCatalogueContext(WIREFRAME_CATALOGUE) },
      { role: 'system', content: PERSONA },
      { role: 'user', content: 'fill it' },
    ]);
    expect(messages.filter((m) => m.role === 'system')).toHaveLength(2);
    expect(messages.filter((m) => m.role === 'user')).toHaveLength(1);
    expect(messages.filter((m) => m.role === 'assistant')).toHaveLength(0);
    expect(messages[0]?.content).toContain('APP ACTION CATALOGUE (Wireframe / wireframe):');
    expect(messages[0]?.content).toContain(CATALOGUE_RULE_LINE);
  });

  it('orders [grounding, screen-context, catalogue, persona, user] when all are supplied', () => {
    const context = makeContext();
    const messages = buildCompanionTurnMessages('fill it', PERSONA, {
      context,
      screen: SCREEN,
      description: DESCRIPTION,
      catalogue: WIREFRAME_CATALOGUE,
    });

    expect(messages).toHaveLength(5);
    expect(messages.map((m) => m.role)).toEqual([
      'system',
      'system',
      'system',
      'system',
      'user',
    ]);
    expect(messages[0]).toStrictEqual({ role: 'system', content: JSON.stringify(context) });
    expect(messages[1]?.content).toContain('APP: Wireframe (wireframe)');
    expect(messages[2]).toStrictEqual({
      role: 'system',
      content: buildOrderCatalogueContext(WIREFRAME_CATALOGUE),
    });
    expect(messages[3]).toStrictEqual({ role: 'system', content: PERSONA });
    expect(messages[4]).toStrictEqual({ role: 'user', content: 'fill it' });

    // Exactly ONE catalogue message, AFTER screen context and BEFORE persona.
    const catalogueMessages = messages.filter(
      (m) => m.role === 'system' && m.content.startsWith(ORDER_CATALOGUE_HEADER),
    );
    expect(catalogueMessages).toHaveLength(1);
    const catalogueIndex = messages.findIndex((m) =>
      m.content.startsWith(ORDER_CATALOGUE_HEADER),
    );
    const screenIndex = messages.findIndex((m) => m.content.startsWith('APP: '));
    const personaIndex = messages.findIndex((m) => m.content === PERSONA);
    expect(screenIndex).toBeGreaterThanOrEqual(0);
    expect(catalogueIndex).toBeGreaterThan(screenIndex);
    expect(catalogueIndex).toBeLessThan(personaIndex);
  });

  it('orders [screen-context, catalogue, persona, user] with no grounding', () => {
    const messages = buildCompanionTurnMessages('fill it', PERSONA, {
      screen: SCREEN,
      description: DESCRIPTION,
      catalogue: WIREFRAME_CATALOGUE,
    });
    expect(messages).toHaveLength(4);
    expect(messages[0]?.content).toContain('APP: Wireframe (wireframe)');
    expect(messages[1]?.content).toContain('APP ACTION CATALOGUE');
    expect(messages[2]).toStrictEqual({ role: 'system', content: PERSONA });
    expect(messages[3]).toStrictEqual({ role: 'user', content: 'fill it' });
  });

  it('orders [grounding, catalogue, persona, user] with grounding and no screen', () => {
    const context = makeContext();
    const messages = buildCompanionTurnMessages('fill it', PERSONA, {
      context,
      catalogue: WIREFRAME_CATALOGUE,
    });
    expect(messages).toHaveLength(4);
    expect(messages[0]).toStrictEqual({ role: 'system', content: JSON.stringify(context) });
    expect(messages[1]).toStrictEqual({
      role: 'system',
      content: buildOrderCatalogueContext(WIREFRAME_CATALOGUE),
    });
    expect(messages[2]).toStrictEqual({ role: 'system', content: PERSONA });
    expect(messages[3]).toStrictEqual({ role: 'user', content: 'fill it' });
  });

  it('keeps the legacy list byte-identical when catalogue is absent or explicitly undefined', () => {
    expect(buildCompanionTurnMessages('hello', PERSONA, { catalogue: undefined })).toStrictEqual([
      { role: 'system', content: PERSONA },
      { role: 'user', content: 'hello' },
    ]);

    const context = makeContext();
    expect(
      buildCompanionTurnMessages('hello', PERSONA, { context, catalogue: undefined }),
    ).toStrictEqual([
      { role: 'system', content: JSON.stringify(context) },
      { role: 'system', content: PERSONA },
      { role: 'user', content: 'hello' },
    ]);

    // A screen-only turn with an absent catalogue is identical to the pre-change call.
    expect(
      buildCompanionTurnMessages('go', PERSONA, {
        screen: SCREEN,
        description: DESCRIPTION,
        catalogue: undefined,
      }),
    ).toStrictEqual(
      buildCompanionTurnMessages('go', PERSONA, { screen: SCREEN, description: DESCRIPTION }),
    );
  });

  it('carries the zero-actions and otherWebview markers through the message, never conflated', () => {
    const zero = buildCompanionTurnMessages('hi', PERSONA, {
      catalogue: ZERO_ACTIONS_CATALOGUE,
    });
    expect(zero[0]?.content).toContain(ORDER_CATALOGUE_EMPTY_MARKER);
    expect(zero[0]?.content).not.toContain(ORDER_CATALOGUE_OTHER_WEBVIEW_MARKER);

    const other = buildCompanionTurnMessages('hi', PERSONA, {
      catalogue: OTHER_WEBVIEW_CATALOGUE,
    });
    expect(other[0]?.content).toContain(ORDER_CATALOGUE_OTHER_WEBVIEW_MARKER);
    expect(other[0]?.content).toContain('cannot read');
    expect(other[0]?.content).toContain('must not claim');
    expect(other[0]?.content).not.toContain(ORDER_CATALOGUE_EMPTY_MARKER);
  });
});

describe('#3466 ST-1 — the queue carries the catalogue across the FIFO wait (Q-17)', () => {
  it('stores the catalogue on the queued item and returns it on dequeue', () => {
    const queue = createCompanionSendQueue();
    const result = queue.enqueue('fill it', { catalogue: WIREFRAME_CATALOGUE });
    const item = queue.dequeue();

    expect(item).toEqual({
      id: result.queueId,
      text: 'fill it',
      catalogue: WIREFRAME_CATALOGUE,
    });
    expect(item?.catalogue).toBe(WIREFRAME_CATALOGUE);
  });

  it('omits the catalogue key entirely when unset (never an explicit undefined)', () => {
    const queue = createCompanionSendQueue();
    queue.enqueue('legacy');
    const item = queue.dequeue();

    expect(item).toBeDefined();
    expect('catalogue' in (item as object)).toBe(false);
    expect(item).toEqual({ id: item?.id, text: 'legacy' });

    // Even an explicit `catalogue: undefined` option leaves the key absent.
    queue.enqueue('explicit undefined', { catalogue: undefined });
    const second = queue.dequeue();
    expect(second).toBeDefined();
    expect('catalogue' in (second as object)).toBe(false);
  });

  it('a drained turn equals the unqueued turn with the same catalogue', () => {
    const queue = createCompanionSendQueue();
    const context = makeContext();
    queue.enqueue('fill it', { context, catalogue: WIREFRAME_CATALOGUE });
    const drained = queue.dequeue();
    expect(drained).toBeDefined();

    const drainedTurn = buildCompanionTurnMessages(drained!.text, PERSONA, {
      context: drained!.context,
      catalogue: drained!.catalogue,
    });
    const unqueuedTurn = buildCompanionTurnMessages('fill it', PERSONA, {
      context,
      catalogue: WIREFRAME_CATALOGUE,
    });
    expect(drainedTurn).toStrictEqual(unqueuedTurn);
  });

  it('two queued sends keep their own catalogues; drainAll preserves the carry', () => {
    const queue = createCompanionSendQueue();
    const second: OrderCatalogue = {
      appId: 'terminal',
      appName: 'Terminal',
      scope: 'host',
      actions: [],
    };

    queue.enqueue('no catalogue');
    queue.enqueue('wireframe turn', { catalogue: WIREFRAME_CATALOGUE });
    queue.enqueue('terminal turn', { catalogue: second });

    const drained = queue.drainAll();
    expect(drained).toHaveLength(3);
    expect('catalogue' in (drained[0] as object)).toBe(false);
    expect(drained[1].catalogue).toBe(WIREFRAME_CATALOGUE);
    expect(drained[2].catalogue).toBe(second);
  });
});

// ── Spec #3508 ST-2 — the app-mode turn slot, message shape, bounds, queue carry ─

const APP_MODE_PROMPT = 'Control the Wireframe canvas.';

const APP_MODE_CONTEXT_JSON = JSON.stringify({
  version: 1,
  appId: 'wireframe',
  entries: [{ key: 'elementCount', value: '3' }],
});

/** An independent UTF-8 byte measure — never a module's own helper. */
function utf8Bytes(value: string): number {
  return new TextEncoder().encode(value).length;
}

/** The serialized envelope `appMode.ts` emits, rebuilt here to measure exact byte targets. */
function serializedEnvelope(appId: string, value: string): string {
  return JSON.stringify({
    version: 1,
    appId,
    entries: [{ key: 'state', value }],
  });
}

function appModeContextOf(appId: string, entries: readonly AppModeContextEntry[]): AppModeContext {
  return { version: 1, appId, entries };
}

function makeAppModeTurnData(overrides: Partial<AppModeTurnData> = {}): AppModeTurnData {
  return {
    appId: 'wireframe',
    appName: 'Wireframe',
    prompt: APP_MODE_PROMPT,
    context: APP_MODE_CONTEXT_JSON,
    contextOmitted: false,
    ...overrides,
  };
}

function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');
}

const APP_MODE_SCREEN: ScreenSnapshotPair = {
  screenshotPngBase64: 'iVBORw0KGgo=',
  structured: {
    leg: 'outline-projection',
    outline: {
      nodes: [{ role: 'button', name: 'Save', tag: 'button', bbox: [1, 2, 3, 4] }],
      truncated: false,
    },
  },
};

const APP_MODE_DESCRIPTION: AppDescription = {
  appId: 'wireframe',
  name: 'Wireframe',
  description: 'Draw and edit a wireframe document.',
};

const APP_MODE_CAP_APP = 'cap-app';

/** A value whose serialized envelope with `appMode.ts` is EXACTLY `targetBytes` UTF-8 bytes. */
function capValueForSerializedBytes(targetBytes: number): string {
  const filler = targetBytes - utf8Bytes(serializedEnvelope(APP_MODE_CAP_APP, ''));
  // One 2-byte character at the head so a UTF-16 `.length` cap would misread the
  // boundary (the byte length is one larger than the UTF-16 code-unit length).
  const value = 'é' + 'x'.repeat(filler - 2);
  expect(utf8Bytes(serializedEnvelope(APP_MODE_CAP_APP, value))).toBe(targetBytes);
  return value;
}

describe('#3508 ST-2 — the app-mode message constants (Binding Names Block)', () => {
  it('pins the header and label constants verbatim', () => {
    expect(APP_MODE_HEADER).toBe('APP MODE');
    expect(APP_MODE_PROMPT_LABEL).toBe('PROMPT:');
    expect(APP_MODE_CONTEXT_LABEL).toBe('CONTEXT:');
    expect(APP_MODE_CONTEXT_OMITTED_MARKER).toBe('CONTEXT OMITTED: over cap');
  });

  it('pins the app-mode caps the rendered message is bounded by (4096 / 8192 / 16384)', () => {
    expect(APP_MODE_PROMPT_MAX_BYTES).toBe(4096);
    expect(APP_MODE_CONTEXT_MAX_BYTES).toBe(8192);
    expect(APP_MODE_MAX_BYTES).toBe(16384);
  });
});

describe('#3508 ST-2 — Q-02: companionAppModeContent: null when absent, the bounded message when present', () => {
  it('returns null whenever appMode is undefined (never an empty string)', () => {
    expect(companionAppModeContent()).toBeNull();
    expect(companionAppModeContent({})).toBeNull();
    expect(companionAppModeContent({ appMode: undefined })).toBeNull();
    expect(companionAppModeContent({ context: makeContext() })).toBeNull();
  });

  it('renders the header, PROMPT label + prompt, CONTEXT label + context (\\n-joined)', () => {
    const appMode = makeAppModeTurnData();
    expect(companionAppModeContent({ appMode })).toBe(
      [
        'APP MODE (Wireframe / wireframe):',
        'PROMPT:',
        'Control the Wireframe canvas.',
        'CONTEXT:',
        APP_MODE_CONTEXT_JSON,
      ].join('\n'),
    );
  });

  it('omits the CONTEXT: block when context is null and contextOmitted is false (prompt-only)', () => {
    const content = companionAppModeContent({
      appMode: makeAppModeTurnData({ context: null, contextOmitted: false }),
    });
    expect(content).toBe('APP MODE (Wireframe / wireframe):\nPROMPT:\nControl the Wireframe canvas.');
    expect(content).not.toContain(APP_MODE_CONTEXT_LABEL);
    expect(content).not.toContain(APP_MODE_CONTEXT_OMITTED_MARKER);
  });

  it('renders the exact omission marker as the last line when contextOmitted is true (no context text)', () => {
    const content = companionAppModeContent({
      appMode: makeAppModeTurnData({ context: null, contextOmitted: true }),
    });
    expect(content).toBe(
      [
        'APP MODE (Wireframe / wireframe):',
        'PROMPT:',
        'Control the Wireframe canvas.',
        'CONTEXT OMITTED: over cap',
      ].join('\n'),
    );
    const lines = (content ?? '').split('\n');
    expect(lines[lines.length - 1]).toBe(APP_MODE_CONTEXT_OMITTED_MARKER);
    expect(content).not.toContain(APP_MODE_CONTEXT_LABEL);
  });
});

describe('#3508 ST-2 — Q-02 / Q-03: the turn slot [grounding?, screen-context?, catalogue?, persona, app-mode?, user]', () => {
  it('adds EXACTLY ONE additional system message after the persona and before the user message', () => {
    const appMode = makeAppModeTurnData();
    const messages = buildCompanionTurnMessages('what is on the canvas?', PERSONA, { appMode });

    expect(messages).toHaveLength(3);
    expect(messages).toStrictEqual([
      { role: 'system', content: PERSONA },
      { role: 'system', content: companionAppModeContent({ appMode }) },
      { role: 'user', content: 'what is on the canvas?' },
    ]);
    expect(messages.filter((m) => m.role === 'system')).toHaveLength(2);
    expect(messages.filter((m) => m.role === 'user')).toHaveLength(1);
    expect(messages.filter((m) => m.role === 'assistant')).toHaveLength(0);

    // The app-mode message opens with the header carrying the bound app name and id.
    const content = messages[1]?.content ?? '';
    expect(content.startsWith('APP MODE (Wireframe / wireframe):\n')).toBe(true);
    expect(content).toContain(`${APP_MODE_PROMPT_LABEL}\n${appMode.prompt}`);
    expect(content).toContain(`${APP_MODE_CONTEXT_LABEL}\n${appMode.context}`);
    // Exactly ONE app-mode message.
    expect(messages.filter((m) => m.content.startsWith(APP_MODE_HEADER))).toHaveLength(1);
  });

  it('orders [grounding, screen-context, catalogue, persona, app-mode, user] with every pre-existing slot unchanged', () => {
    const context = makeContext();
    const appMode = makeAppModeTurnData();
    const options: CompanionAskOptions = {
      context,
      screen: APP_MODE_SCREEN,
      description: APP_MODE_DESCRIPTION,
      catalogue: WIREFRAME_CATALOGUE,
    };
    const messages = buildCompanionTurnMessages('fill it', PERSONA, { ...options, appMode });
    const withoutAppMode = buildCompanionTurnMessages('fill it', PERSONA, options);

    expect(messages).toHaveLength(6);
    expect(messages.map((m) => m.role)).toEqual([
      'system',
      'system',
      'system',
      'system',
      'system',
      'user',
    ]);
    // The four pre-existing slots are byte-identical to the same turn without app mode.
    expect(messages.slice(0, 4)).toStrictEqual(withoutAppMode.slice(0, 4));
    expect(messages[0]).toStrictEqual({ role: 'system', content: JSON.stringify(context) });
    expect(messages[1]?.content).toContain('APP: Wireframe (wireframe)');
    expect(messages[2]).toStrictEqual({
      role: 'system',
      content: buildOrderCatalogueContext(WIREFRAME_CATALOGUE),
    });
    // The persona stays byte-identical and in its existing position.
    expect(messages[3]).toStrictEqual({ role: 'system', content: PERSONA });
    // The app-mode message is the ONE addition, AFTER the persona and BEFORE the user message.
    expect(messages[4]).toStrictEqual({ role: 'system', content: companionAppModeContent({ appMode }) });
    expect(messages[5]).toStrictEqual({ role: 'user', content: 'fill it' });

    const personaIndex = messages.findIndex((m) => m.content === PERSONA);
    const appModeIndex = messages.findIndex((m) => m.content.startsWith(APP_MODE_HEADER));
    const userIndex = messages.findIndex((m) => m.role === 'user');
    expect(personaIndex).toBeGreaterThanOrEqual(0);
    expect(appModeIndex).toBe(personaIndex + 1);
    expect(appModeIndex).toBeLessThan(userIndex);
  });

  it('Q-03: the persona message is byte-identical and is never replaced or edited by the app-mode prompt', () => {
    const appMode = makeAppModeTurnData();
    const withAppMode = buildCompanionTurnMessages('hello', PERSONA, { appMode });
    const legacy = buildCompanionTurnMessages('hello', PERSONA);

    expect(withAppMode[0]).toStrictEqual({ role: 'system', content: PERSONA });
    expect(withAppMode[0]).toStrictEqual(legacy[0]);
    expect(withAppMode.filter((m) => m.content === PERSONA)).toHaveLength(1);
    // The app-mode prompt lives in its OWN additional message, not inside the persona.
    expect(withAppMode[1]?.content).toContain(appMode.prompt);
    expect(withAppMode[1]?.content).not.toContain(PERSONA);
    expect(withAppMode[1]?.content).not.toBe(PERSONA);
  });

  it('Q-03 control: the legacy persona-only turn stays the byte-identical [persona, user] pair', () => {
    expect(buildCompanionTurnMessages('hello', PERSONA)).toStrictEqual([
      { role: 'system', content: PERSONA },
      { role: 'user', content: 'hello' },
    ]);
  });
});

describe('#3508 ST-2 — Q-08: the legacy message list is byte-identical when appMode is absent', () => {
  it('legacy pair, grounding-only, screen-only and grounding-plus-screen shapes are unchanged', () => {
    const context = makeContext();
    const contextJson = JSON.stringify(context);
    const screenContent = companionScreenContextContent({
      screen: APP_MODE_SCREEN,
      description: APP_MODE_DESCRIPTION,
    }) as string;
    expect(screenContent).not.toBeNull();

    const shapes: Array<{
      readonly label: string;
      readonly options: CompanionAskOptions;
      readonly expected: Array<{ role: string; content: string }>;
    }> = [
      {
        label: 'legacy pair',
        options: {},
        expected: [
          { role: 'system', content: PERSONA },
          { role: 'user', content: 'hello' },
        ],
      },
      {
        label: 'grounding-only',
        options: { context },
        expected: [
          { role: 'system', content: contextJson },
          { role: 'system', content: PERSONA },
          { role: 'user', content: 'hello' },
        ],
      },
      {
        label: 'screen-only',
        options: { screen: APP_MODE_SCREEN, description: APP_MODE_DESCRIPTION },
        expected: [
          { role: 'system', content: screenContent },
          { role: 'system', content: PERSONA },
          { role: 'user', content: 'hello' },
        ],
      },
      {
        label: 'grounding + screen',
        options: { context, screen: APP_MODE_SCREEN, description: APP_MODE_DESCRIPTION },
        expected: [
          { role: 'system', content: contextJson },
          { role: 'system', content: screenContent },
          { role: 'system', content: PERSONA },
          { role: 'user', content: 'hello' },
        ],
      },
    ];

    for (const { label, options, expected } of shapes) {
      const absent = buildCompanionTurnMessages('hello', PERSONA, options);
      expect(absent, label).toStrictEqual(expected);
      // An explicit `appMode: undefined` is the same as an absent key (never an empty message).
      expect(
        buildCompanionTurnMessages('hello', PERSONA, { ...options, appMode: undefined }),
        label,
      ).toStrictEqual(expected);
      expect(absent.some((m) => m.content.startsWith(APP_MODE_HEADER)), label).toBe(false);
    }
  });

  it('a queued send with no appMode stores no appMode key (never an explicit undefined)', () => {
    const queue = createCompanionSendQueue();
    queue.enqueue('legacy');
    const item = queue.dequeue();

    expect(item).toBeDefined();
    expect('appMode' in (item as object)).toBe(false);
    expect(item).toEqual({ id: item?.id, text: 'legacy' });

    queue.enqueue('explicit undefined', { appMode: undefined });
    const second = queue.dequeue();
    expect(second).toBeDefined();
    expect('appMode' in (second as object)).toBe(false);
  });
});

describe('#3508 ST-2 — Q-04 / Q-31: switching the bound app replaces app-mode data; no cross-binding leakage', () => {
  it('a turn built for B carries only B’s prompt and context (none of A’s), and the reverse', () => {
    registerAppMode('fixture-app-a', {
      prompt: 'Control fixture app A.',
      context: () => appModeContextOf('fixture-app-a', [{ key: 'state', value: 'A-state-value' }]),
    });
    registerAppMode('fixture-app-b', {
      prompt: 'Control fixture app B.',
      context: () => appModeContextOf('fixture-app-b', [{ key: 'state', value: 'B-state-value' }]),
    });
    expect([...listAppModeAppIds()].sort()).toEqual(['fixture-app-a', 'fixture-app-b']);

    const dataA = readAppModeTurnData('fixture-app-a');
    const dataB = readAppModeTurnData('fixture-app-b');
    expect(dataA?.prompt).toBe('Control fixture app A.');
    expect(dataA?.context).toContain('A-state-value');
    expect(dataB?.prompt).toBe('Control fixture app B.');
    expect(dataB?.context).toContain('B-state-value');

    const turnA = buildCompanionTurnMessages('hello', PERSONA, { appMode: dataA as AppModeTurnData });
    const turnB = buildCompanionTurnMessages('hello', PERSONA, { appMode: dataB as AppModeTurnData });
    const contentA = turnA.map((m) => m.content).join('\n');
    const contentB = turnB.map((m) => m.content).join('\n');

    expect(contentB).toContain('Control fixture app B.');
    expect(contentB).toContain('B-state-value');
    expect(contentB).not.toContain('Control fixture app A.');
    expect(contentB).not.toContain('A-state-value');
    expect(contentA).toContain('Control fixture app A.');
    expect(contentA).toContain('A-state-value');
    expect(contentA).not.toContain('Control fixture app B.');
    expect(contentA).not.toContain('B-state-value');

    // The catalogue message content is identical across all three (A, B, no app mode).
    const catalogue = WIREFRAME_CATALOGUE;
    const catA = companionCatalogueContent({ catalogue, appMode: dataA as AppModeTurnData });
    const catB = companionCatalogueContent({ catalogue, appMode: dataB as AppModeTurnData });
    const catNone = companionCatalogueContent({ catalogue });
    expect(catA).toBe(catNone);
    expect(catB).toBe(catNone);
  });

  it('a turn built with no appMode option carries neither app’s strings and no app-mode message', () => {
    registerAppMode('fixture-app-a', { prompt: 'Control fixture app A.' });
    registerAppMode('fixture-app-b', { prompt: 'Control fixture app B.' });

    const turn = buildCompanionTurnMessages('hello', PERSONA);
    expect(turn).toHaveLength(2);
    const content = turn.map((m) => m.content).join('\n');
    expect(content).not.toContain('Control fixture app A.');
    expect(content).not.toContain('Control fixture app B.');
    expect(content).not.toContain(APP_MODE_HEADER);
  });

  it('matches the exact app id — a registered prefix id is not returned for a longer id (app vs app-two)', () => {
    registerAppMode('app', {
      prompt: 'Control app.',
      context: () => appModeContextOf('app', [{ key: 'state', value: 'app-state-value' }]),
    });
    registerAppMode('app-two', {
      prompt: 'Control app two.',
      context: () => appModeContextOf('app-two', [{ key: 'state', value: 'two-state-value' }]),
    });

    const two = readAppModeTurnData('app-two');
    expect(two?.prompt).toBe('Control app two.');
    expect(two?.context).toContain('two-state-value');
    expect(two?.context).not.toContain('app-state-value');
    expect(two?.appId).toBe('app-two');

    const app = readAppModeTurnData('app');
    expect(app?.prompt).toBe('Control app.');
    expect(app?.context).toContain('app-state-value');
    expect(app?.context).not.toContain('two-state-value');

    const turnTwo = buildCompanionTurnMessages('hello', PERSONA, { appMode: two as AppModeTurnData });
    const turnTwoContent = turnTwo.map((m) => m.content).join('\n');
    expect(turnTwoContent).toContain('Control app two.');
    expect(turnTwoContent).toContain('two-state-value');
    expect(turnTwoContent).not.toContain('app-state-value');
    expect(turnTwoContent).toContain('APP MODE (app-two / app-two):');
  });
});

describe('#3508 ST-2 — Q-15: fresh read per turn; companionDispatch stays pure', () => {
  it('a changed provider value produces two different rendered contexts across two turns', () => {
    let calls = 0;
    const provider = vi.fn<AppModeContextProvider>(() => {
      calls += 1;
      return appModeContextOf('fresh-app', [{ key: 'state', value: `element-${calls}` }]);
    });
    registerAppMode('fresh-app', { prompt: 'Control the fresh app.', context: provider });

    const first = readAppModeTurnData('fresh-app');
    const second = readAppModeTurnData('fresh-app');

    // The provider is invoked on EVERY read — never cached.
    expect(provider).toHaveBeenCalledTimes(2);
    expect(first?.context).not.toBeNull();
    expect(second?.context).not.toBeNull();
    expect(first?.context).not.toBe(second?.context);

    const turnOne = companionAppModeContent({ appMode: first as AppModeTurnData });
    const turnTwo = companionAppModeContent({ appMode: second as AppModeTurnData });
    expect(turnOne).not.toBeNull();
    expect(turnTwo).not.toBeNull();
    expect(turnOne).toContain('element-1');
    expect(turnTwo).toContain('element-2');
    expect(turnOne).not.toBe(turnTwo);

    const builtOne = buildCompanionTurnMessages('hello', PERSONA, { appMode: first as AppModeTurnData });
    const builtTwo = buildCompanionTurnMessages('hello', PERSONA, { appMode: second as AppModeTurnData });
    expect(builtOne).not.toStrictEqual(builtTwo);
    expect(builtOne[1]?.content).toContain('element-1');
    expect(builtTwo[1]?.content).toContain('element-2');
  });

  it('companionDispatch.ts imports AppModeTurnData type-only and nothing as a value from appMode.ts', () => {
    const source = readFileSync(
      resolve(process.cwd(), 'src/shared/components/companion/companionDispatch.ts'),
      'utf8',
    );
    const code = stripComments(source);
    const imports = [
      ...code.matchAll(/import\s+(type\s+)?([\s\S]*?)\s+from\s+['"]([^'"]+)['"];?/g),
    ];
    const fromAppMode = imports.filter((match) => (match[3] ?? '').endsWith('appMode'));
    // Exactly ONE import from appMode.ts, and it is TYPE-only.
    expect(fromAppMode).toHaveLength(1);
    expect(fromAppMode[0]?.[3]).toBe('../../app-agent/appMode');
    expect(fromAppMode[0]?.[1]).toBe('type ');
    expect((fromAppMode[0]?.[2] ?? '').trim()).toBe('{ AppModeTurnData }');

    // The module NEVER reads the app-mode registry as a value.
    for (const registrySymbol of [
      'registerAppMode',
      'readAppModeTurnData',
      'listAppModeAppIds',
      'resetAppModeForTests',
      'AppModeRegistrationError',
    ]) {
      expect(code, `companionDispatch.ts must not reference ${registrySymbol}`).not.toContain(
        registrySymbol,
      );
    }
  });
});

describe('#3508 ST-2 — Q-19: the rendered message at the context cap (8192 accepted / 8193 → marker)', () => {
  it('an 8192-byte serialized context renders the full context under the CONTEXT: label (multi-byte control)', () => {
    expect(APP_MODE_CONTEXT_MAX_BYTES).toBe(8192);
    const value = capValueForSerializedBytes(APP_MODE_CONTEXT_MAX_BYTES);
    registerAppMode(APP_MODE_CAP_APP, {
      prompt: 'Control cap app.',
      context: () => appModeContextOf(APP_MODE_CAP_APP, [{ key: 'state', value }]),
    });

    const data = readAppModeTurnData(APP_MODE_CAP_APP);
    expect(data?.contextOmitted).toBe(false);
    expect(data?.context).toBe(serializedEnvelope(APP_MODE_CAP_APP, value));
    expect(utf8Bytes(data?.context ?? '')).toBe(8192);

    const content = companionAppModeContent({ appMode: data as AppModeTurnData });
    expect(content).not.toBeNull();
    expect(content).toContain(`${APP_MODE_CONTEXT_LABEL}\n`);
    expect(content?.endsWith(`\n${data?.context}`)).toBe(true);
    expect(content).not.toContain(APP_MODE_CONTEXT_OMITTED_MARKER);

    const messages = buildCompanionTurnMessages('hello', PERSONA, { appMode: data as AppModeTurnData });
    expect(messages[1]).toStrictEqual({ role: 'system', content: content as string });
  });

  it('8193 bytes yields context null + contextOmitted true; the last line is exactly the marker (no context text)', () => {
    const value = capValueForSerializedBytes(APP_MODE_CONTEXT_MAX_BYTES + 1);
    registerAppMode(APP_MODE_CAP_APP, {
      prompt: 'Control cap app.',
      context: () => appModeContextOf(APP_MODE_CAP_APP, [{ key: 'state', value }]),
    });

    const data = readAppModeTurnData(APP_MODE_CAP_APP);
    expect(data?.context).toBeNull();
    expect(data?.contextOmitted).toBe(true);

    const content = companionAppModeContent({ appMode: data as AppModeTurnData });
    expect(content).not.toBeNull();
    const lines = (content ?? '').split('\n');
    expect(lines[lines.length - 1]).toBe(APP_MODE_CONTEXT_OMITTED_MARKER);
    expect(lines).toStrictEqual([
      'APP MODE (cap-app / cap-app):',
      'PROMPT:',
      'Control cap app.',
      'CONTEXT OMITTED: over cap',
    ]);
    expect(content).not.toContain(APP_MODE_CONTEXT_LABEL);
    // None of the over-cap provider text reaches the message.
    expect(content).not.toContain('xxxx');
  });
});

describe('#3508 ST-2 — Q-20: the rendered app-mode message is bounded by APP_MODE_MAX_BYTES (16384)', () => {
  it('exposes APP_MODE_MAX_BYTES = 16384', () => {
    expect(APP_MODE_MAX_BYTES).toBe(16384);
  });

  it('a 4096-byte prompt plus an 8192-byte context renders at or under 16384 UTF-8 bytes', () => {
    const prompt = '€'.repeat(1365) + 'a';
    expect(utf8Bytes(prompt)).toBe(4096);
    const value = capValueForSerializedBytes(APP_MODE_CONTEXT_MAX_BYTES);
    registerAppMode(APP_MODE_CAP_APP, {
      prompt,
      context: () => appModeContextOf(APP_MODE_CAP_APP, [{ key: 'state', value }]),
    });

    const data = readAppModeTurnData(APP_MODE_CAP_APP);
    expect(data?.context).not.toBeNull();
    const content = companionAppModeContent({ appMode: data as AppModeTurnData });
    expect(content).not.toBeNull();
    expect(utf8Bytes(content ?? '')).toBeLessThanOrEqual(APP_MODE_MAX_BYTES);
    expect(content).toContain(prompt);
    expect(content).toContain(data?.context ?? '');
    expect(content).toContain(APP_MODE_CONTEXT_LABEL);
  });

  it('a 20000-byte provider context renders the prompt + the single marker line only, at or under 16384 bytes', () => {
    const prompt = 'Control cap app.';
    registerAppMode(APP_MODE_CAP_APP, {
      prompt,
      context: () => appModeContextOf(APP_MODE_CAP_APP, [{ key: 'state', value: 'x'.repeat(20000) }]),
    });

    const data = readAppModeTurnData(APP_MODE_CAP_APP);
    expect(data?.context).toBeNull();
    expect(data?.contextOmitted).toBe(true);

    const content = companionAppModeContent({ appMode: data as AppModeTurnData });
    expect(content).toBe(
      ['APP MODE (cap-app / cap-app):', 'PROMPT:', prompt, 'CONTEXT OMITTED: over cap'].join('\n'),
    );
    expect(utf8Bytes(content ?? '')).toBeLessThanOrEqual(APP_MODE_MAX_BYTES);
    expect(content?.match(/CONTEXT OMITTED: over cap/g)).toHaveLength(1);
    expect(content).not.toContain(APP_MODE_CONTEXT_LABEL);
    // None of the over-cap provider text reaches the message.
    expect(content).not.toContain('xxxxxxxxxx');
  });

  it('defensive: a message whose context would push it over 16384 bytes degrades to the marker form', () => {
    const appMode = makeAppModeTurnData({ context: 'c'.repeat(20000) });
    const content = companionAppModeContent({ appMode });

    expect(content).not.toBeNull();
    expect(utf8Bytes(content ?? '')).toBeLessThanOrEqual(APP_MODE_MAX_BYTES);
    expect(content?.endsWith(`\n${APP_MODE_CONTEXT_OMITTED_MARKER}`)).toBe(true);
    expect(content).not.toContain('cccccccccc');
  });
});

describe('#3508 ST-2 — Q-21: every degraded provider shape renders the prompt-only message (no CONTEXT: line)', () => {
  const PROMPT = 'Control the degraded app.';
  const degradedShapes: ReadonlyArray<readonly [string, AppModeDeclaration]> = [
    ['context key absent', { prompt: PROMPT }],
    ['provider returning null', { prompt: PROMPT, context: () => null }],
    [
      'provider returning { entries: [] }',
      { prompt: PROMPT, context: () => ({ entries: [] }) as unknown as AppModeContext },
    ],
    [
      'provider returning a malformed payload (version not 1)',
      {
        prompt: PROMPT,
        context: () =>
          ({ version: 2, appId: 'degraded-app', entries: [{ key: 'k', value: 'v' }] }) as unknown as AppModeContext,
      },
    ],
    [
      'provider returning a malformed payload (entries not an array)',
      {
        prompt: PROMPT,
        context: () =>
          ({ version: 1, appId: 'degraded-app', entries: 'not-an-array' }) as unknown as AppModeContext,
      },
    ],
    [
      'provider returning a malformed payload (non-string value)',
      {
        prompt: PROMPT,
        context: () =>
          ({ version: 1, appId: 'degraded-app', entries: [{ key: 'k', value: 5 }] }) as unknown as AppModeContext,
      },
    ],
    [
      'provider throwing',
      {
        prompt: PROMPT,
        context: () => {
          throw new Error('provider exploded');
        },
      },
    ],
  ];

  for (const [label, declaration] of degradedShapes) {
    it(`${label} → prompt-only message, one app-mode message, the turn is not blocked`, () => {
      registerAppMode('degraded-app', declaration);
      const data = readAppModeTurnData('degraded-app');
      expect(data, label).not.toBeNull();
      expect(data?.context).toBeNull();
      expect(data?.contextOmitted).toBe(false);

      const content = companionAppModeContent({ appMode: data as AppModeTurnData });
      expect(content).toBe(
        ['APP MODE (degraded-app / degraded-app):', 'PROMPT:', PROMPT].join('\n'),
      );
      expect(content).not.toContain(APP_MODE_CONTEXT_LABEL);
      expect(content).not.toContain(APP_MODE_CONTEXT_OMITTED_MARKER);

      const messages = buildCompanionTurnMessages('hello', PERSONA, {
        appMode: data as AppModeTurnData,
      });
      expect(messages).toHaveLength(3);
      expect(messages[0]).toStrictEqual({ role: 'system', content: PERSONA });
      expect(messages[1]).toStrictEqual({ role: 'system', content: content as string });
      expect(messages[2]).toStrictEqual({ role: 'user', content: 'hello' });
    });
  }
});

describe('#3508 ST-2 — Q-10: the FIFO carries the app-mode data across the wait', () => {
  it('stores appMode on the queued item and returns the same reference on dequeue', () => {
    const queue = createCompanionSendQueue();
    const appMode = makeAppModeTurnData();
    const result = queue.enqueue('bound turn', { appMode });
    const item = queue.dequeue();

    expect(item).toEqual({ id: result.queueId, text: 'bound turn', appMode });
    expect(item?.appMode).toBe(appMode);
    expect('appMode' in (item as object)).toBe(true);
  });

  it('a drained bound turn deep-equals an unqueued bound turn with the same appMode', () => {
    const queue = createCompanionSendQueue();
    const appMode = makeAppModeTurnData();
    const context = makeContext();
    queue.enqueue('bound turn', { context, appMode });
    const drained = queue.dequeue();
    expect(drained).toBeDefined();

    const drainedTurn = buildCompanionTurnMessages(drained!.text, PERSONA, {
      context: drained!.context,
      appMode: drained!.appMode,
    });
    const unqueuedTurn = buildCompanionTurnMessages('bound turn', PERSONA, { context, appMode });

    expect(drainedTurn).toStrictEqual(unqueuedTurn);
    expect(drainedTurn).toHaveLength(4);
    expect(drainedTurn[2]).toStrictEqual({
      role: 'system',
      content: companionAppModeContent({ appMode }),
    });
  });

  it('two queued sends keep their own appMode; drainAll preserves the carry', () => {
    const queue = createCompanionSendQueue();
    const firstAppMode = makeAppModeTurnData({ appId: 'app-a', appName: 'app-a', prompt: 'Control app A.' });
    const secondAppMode = makeAppModeTurnData({ appId: 'app-b', appName: 'app-b', prompt: 'Control app B.' });

    queue.enqueue('no app mode');
    queue.enqueue('first', { appMode: firstAppMode });
    queue.enqueue('second', { appMode: secondAppMode });

    const drained = queue.drainAll();
    expect(drained).toHaveLength(3);
    expect('appMode' in (drained[0] as object)).toBe(false);
    expect(drained[1].appMode).toBe(firstAppMode);
    expect(drained[2].appMode).toBe(secondAppMode);
  });
});

describe('#3508 ST-2 — Q-26 / Q-33 / Q-23: the app-mode template adds no action id, RULE line or risk token; the catalogue is unchanged', () => {
  beforeEach(() => {
    registerOrderSurface('wireframe', WIREFRAME_ORDER_SURFACE);
  });

  it('Q-33: the rendered app-mode message carries none of the 14 declared Wireframe ids, no RULE: line, no risk token', () => {
    registerAppMode('wireframe', { prompt: APP_MODE_PROMPT });
    const data = readAppModeTurnData('wireframe');
    expect(data).not.toBeNull();
    const content = companionAppModeContent({ appMode: data as AppModeTurnData });
    expect(content).not.toBeNull();

    const declaredIds = WIREFRAME_ORDER_SURFACE.actions.map((action) => action.id);
    expect(declaredIds).toHaveLength(14);
    for (const id of declaredIds) {
      expect(content, `app-mode message must not carry ${id}`).not.toContain(id);
    }
    expect(content).not.toContain('RULE:');
    expect(content).not.toContain('changing');
    expect(content).not.toContain('destructive');
    expect(content).not.toContain('read');
    expect(content).toBe(
      ['APP MODE (wireframe / wireframe):', 'PROMPT:', APP_MODE_PROMPT].join('\n'),
    );
    expect(utf8Bytes(content ?? '')).toBeLessThanOrEqual(APP_MODE_MAX_BYTES);
  });

  it('Q-33 / Q-26: the Wireframe catalogue message keeps its RULE: line once and its 14 action lines, with and without appMode', () => {
    registerAppMode('wireframe', { prompt: APP_MODE_PROMPT });
    const data = readAppModeTurnData('wireframe') as AppModeTurnData;
    const catalogue = buildOrderCatalogue('wireframe', 'Wireframe');
    expect(catalogue.scope).toBe('host');
    expect(catalogue.actions).toHaveLength(14);

    const withAppMode = companionCatalogueContent({ catalogue, appMode: data });
    const withoutAppMode = companionCatalogueContent({ catalogue });
    // The app-mode option NEVER alters the catalogue message.
    expect(withAppMode).toBe(withoutAppMode);
    expect(withAppMode).toBe(buildOrderCatalogueContext(catalogue));
    expect(withAppMode?.match(/^RULE: /gm)).toHaveLength(1);
    expect(withAppMode?.split('\n').filter((line) => line.startsWith('- '))).toHaveLength(14);
    for (const id of WIREFRAME_ORDER_SURFACE.actions.map((action) => action.id)) {
      expect(withAppMode).toContain(`- ${id} |`);
    }

    // The turn's catalogue slot is byte-identical with and without app mode.
    const turnWith = buildCompanionTurnMessages('hello', PERSONA, { catalogue, appMode: data });
    const turnWithout = buildCompanionTurnMessages('hello', PERSONA, { catalogue });
    expect(turnWith[0]).toStrictEqual(turnWithout[0]);
    expect(turnWith[0]?.content).toBe(withAppMode);
    // The app-mode message is the ONE addition, and it is a `system` message only.
    expect(turnWith).toHaveLength(4);
    expect(turnWith[2]).toStrictEqual({
      role: 'system',
      content: companionAppModeContent({ appMode: data }) as string,
    });
    expect(turnWith.filter((m) => m.content.startsWith(APP_MODE_HEADER)).map((m) => m.role)).toEqual([
      'system',
    ]);
  });

  it('Q-26: the app-mode message produces no tool definition or offer — the catalogue tool definitions come only from the declared surface', () => {
    registerAppMode('wireframe', { prompt: APP_MODE_PROMPT });
    const data = readAppModeTurnData('wireframe') as AppModeTurnData;
    const catalogue = buildOrderCatalogue('wireframe', 'Wireframe');
    const definitions = orderCatalogueToolDefinitions(catalogue);

    expect(definitions.map((definition) => definition.name)).toEqual(
      WIREFRAME_ORDER_SURFACE.actions.map((action) => action.id),
    );
    for (const definition of definitions) {
      // The offer schema is unchanged: name/label/description/parameters only.
      expect(Object.keys(definition).sort()).toEqual([
        'description',
        'label',
        'name',
        'parameters',
      ]);
    }
    // The app-mode content contributes no definition of its own.
    const appModeContent = companionAppModeContent({ appMode: data }) as string;
    expect(appModeContent).not.toContain('parameters');
    expect(appModeContent).not.toContain('"action"');
  });

  it('Q-23: a prompt naming an undeclared action crosses verbatim as data and mints no action — the id still classifies unknown', () => {
    const undeclaredPrompt = 'Run wireframe.element.explode now.';
    registerAppMode('wireframe-neg', { prompt: undeclaredPrompt });
    const data = readAppModeTurnData('wireframe-neg');
    expect(data).not.toBeNull();

    const messages = buildCompanionTurnMessages('do it', PERSONA, {
      appMode: data as AppModeTurnData,
    });
    const appModeMessage = messages.find((m) => m.content.startsWith(APP_MODE_HEADER));
    expect(appModeMessage?.role).toBe('system');
    expect(appModeMessage?.content).toContain(undeclaredPrompt);

    // Positive control: the registered surface classifies a DECLARED id.
    expect(classifyOrder('wireframe', 'wireframe.element.fill').risk).toBe('changing');
    // The undeclared id named by the prompt stays fail-closed `unknown`.
    expect(classifyOrder('wireframe', 'wireframe.element.explode')).toStrictEqual({
      risk: 'unknown',
      undoable: false,
      consequence: null,
    });
    // The prompt registered no action: the declared id set is unchanged.
    const catalogue = buildOrderCatalogue('wireframe', 'Wireframe');
    expect(catalogue.actions.map((action) => action.id)).toEqual(
      WIREFRAME_ORDER_SURFACE.actions.map((action) => action.id),
    );
    expect(catalogue.actions.some((action) => action.id === 'wireframe.element.explode')).toBe(false);
    // The closed risk vocabulary is unchanged.
    expect([...ORDER_RISK_CLASSES]).toEqual(['read', 'changing', 'destructive', 'unknown']);
  });
});

