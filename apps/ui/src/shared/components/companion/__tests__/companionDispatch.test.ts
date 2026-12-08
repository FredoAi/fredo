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
import { describe, it, expect } from 'vitest';

import {
  QUEUED_WAITING_COPY,
  QUEUED_WAITING_TESTID,
  buildCompanionTurnMessages,
  companionGroundingContent,
  companionScreenContextContent,
  createCompanionSendQueue,
  fitScreenContextOutline,
  fitScreenContextStructuredLeg,
  queuedWaitingCopy,
  resolveSendOutcome,
  screenRegionContextLine,
} from '../companionDispatch';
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
