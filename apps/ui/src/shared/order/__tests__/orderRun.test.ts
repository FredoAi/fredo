/**
 * Spec #3433 ST-2 — the RUN as a typed datum: the CODE-HOSTED instrument for
 * `F-RM-1`..`F-RM-5` (`.opencode/tests/order-run-model/functional.md`).
 *
 * The durable rows name this file, so this file IS the row's instrument: every
 * test below drives the REAL exported functions of
 * `apps/ui/src/shared/order/orderRun.ts` — never a re-implementation of them —
 * and every one carries the mutation that must REDDEN it (G-476 / G-520). The
 * mutation is written as an executable leg wherever it can be expressed in one
 * pass (the mutant is computed beside the real reading and asserted to differ),
 * and as the named defect the assertion rejects elsewhere.
 *
 * | Row    | Property pinned                                              |
 * |--------|--------------------------------------------------------------|
 * | F-RM-1 | `runRiskOf` = MAX over the steps, `unknown` DOMINATES, `[]` is `unknown` |
 * | F-RM-2 | `runFingerprint` = the SHIPPED digest on the reserved `''` lane; DISJOINT from every single action's, and the lane is unreachable |
 * | F-RM-3 | `canRenderOrderRun` is TOTAL over four reasons with two declared bounds (8 steps / 192 painted chars) and the `second-payload` cause |
 * | F-RM-4 | `buildOrderRun` refuses structure-less input and carries ONE identity; `targetTier` is READ from the declaration site (incl. ST-2's `installed` branch); the record's two shapes never converge |
 * | F-RM-5 | the COMMITTED purity sweep's module population includes `orderRun.ts` (a zero-examination pass is not green) |
 *
 * Every reading is static/unit (`seam` for F-RM-1..4, `structural` for F-RM-5);
 * none is credited as a behavioural proof of a user-observable AC. The live
 * receipts are `order-run` F-RUN-11 and `installed-order` F-24.
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  ORDER_RUN_MAX_CODE_BYTES,
  ORDER_RUN_MAX_STEPS,
  ORDER_RUN_MAX_STEP_TEXT,
  buildOrderRun,
  canRenderOrderRun,
  renderOrderRunStepArgs,
  runFingerprint,
  runOrderIdentityArgs,
  runRiskOf,
  type OrderRun,
  type OrderRunEntry,
  type OrderRunRecord,
  type OrderRunRecordState,
  type OrderRunRenderability,
  type OrderRunStep,
} from '../orderRun';
import {
  classifyOrder,
  readOrderSurface,
  registerOrderSurface,
  resetOrderSurfacesForTests,
  type OrderRiskClass,
} from '../actionRisk';
import { canonicalOrderArgs, fingerprintOrder } from '../orderActions';
import type { OrderGateVerdict } from '../confirmGate';
import {
  registerWireframeOrderSurface,
  WIREFRAME_ORDER_SURFACE,
} from '../wireframeOrderSurface';
import { WIREFRAME_APP_ID } from '../../../applications/wireframe/model/document';
import { locateAppDescriptionSource } from '../../app-intelligibility/description';
import {
  getInstalledApps,
  replaceInstalledApp,
  resetInstalledAppsStoreForTests,
} from '../../installed-apps/store';
import type { InstalledAppEntry } from '../../installed-apps/types';

/* ------------------------------------------------------------------------- */
/* Fixtures and helpers                                                      */
/* ------------------------------------------------------------------------- */

/** vitest runs with cwd = `apps/ui` (the package root). */
const REPO_ROOT = resolve(process.cwd(), '..', '..');

function readRepoFile(relativePath: string): string {
  return readFileSync(resolve(REPO_ROOT, relativePath), 'utf8');
}

const APP_ID = WIREFRAME_APP_ID;
const APP_NAME = 'Wireframe';
const HOSTING_ID = 'main';
const SWEEP_PATH = '.opencode/tests/order-classification/sweep-order-module-purity.ps1';
const ORDER_RUN_MODULE = 'apps\\ui\\src\\shared\\order\\orderRun.ts';
const ORDER_CLASSIFICATION_MODULE = 'apps\\ui\\src\\shared\\order\\orderClassification.ts';
const ORDER_DECISION_MODULE = 'apps\\ui\\src\\shared\\order\\orderDecision.ts';

/** The severity ladder the row states, used ONLY by the mutant controls. */
const ORDER_RANK: Readonly<Record<OrderRiskClass, number>> = {
  read: 0,
  changing: 1,
  destructive: 2,
  unknown: 3,
};

/** One step of a run, with the plan's datum shape (`OrderRunStep`). */
function makeStep(overrides: Partial<OrderRunStep> = {}): OrderRunStep {
  return {
    index: 0,
    actionId: 'wireframe.element.fill',
    label: 'Fill element',
    risk: 'changing',
    undoable: true,
    consequence: null,
    args: {},
    hostAction: null,
    ...overrides,
  };
}

/** A step at a DECLARED risk (the declaration's value, never the model's). */
function stepOf(risk: OrderRiskClass, overrides: Partial<OrderRunStep> = {}): OrderRunStep {
  return makeStep({ risk, ...overrides });
}

/** Build the run the production path builds, or fail loudly (never a partial run). */
function buildRun(
  steps: readonly OrderRunStep[],
  appId: string = APP_ID,
  hostingId: string = HOSTING_ID,
): OrderRun {
  const run = buildOrderRun({ appId, appName: APP_NAME, hostingId, steps });
  if (run === null) {
    throw new Error(`fixture could not build a run for "${appId}" with ${steps.length} step(s)`);
  }
  return run;
}

/** Ask the real totality predicate about a run built from `steps`. */
function renderabilityOf(
  steps: readonly OrderRunStep[],
  appId: string = APP_ID,
): OrderRunRenderability {
  return canRenderOrderRun(buildRun(steps, appId));
}

/** A synthetic installed application, seeded into the real module-scoped store. */
const INSTALLED_ENTRY: InstalledAppEntry = {
  id: 'probe-installed-3433',
  displayName: 'Probe Installed',
  version: '1.0.0',
  enginesFredo: '^0.2.0',
  installedAt: '2026-01-01T00:00:00Z',
  windowLabel: 'installed-probe-installed-3433',
  description: 'A probe installed application (seeded by the run-model suite).',
  state: 'working',
  capabilities: { appId: 'probe-installed-3433', declared: [], highRisk: [], consented: [] },
  mode: 'released',
};

let disposeWireframeSurface: (() => void) | null = null;

beforeEach(() => {
  resetOrderSurfacesForTests();
  resetInstalledAppsStoreForTests();
  disposeWireframeSurface = registerWireframeOrderSurface();
});

afterEach(() => {
  disposeWireframeSurface?.();
  disposeWireframeSurface = null;
  resetOrderSurfacesForTests();
  resetInstalledAppsStoreForTests();
});

/* ------------------------------------------------------------------------- */
/* F-RM-1 — the maximum over the steps, `unknown` dominating                  */
/* ------------------------------------------------------------------------- */

describe('F-RM-1 — `runRiskOf` is the MAXIMUM (order-independent), `unknown` DOMINATES', () => {
  /** Every expected value the row states, both orders of every pair. */
  const READINGS: ReadonlyArray<readonly [string, readonly OrderRiskClass[], OrderRiskClass]> = [
    ['[read, changing]', ['read', 'changing'], 'changing'],
    ['[changing, read]', ['changing', 'read'], 'changing'],
    ['[changing, destructive]', ['changing', 'destructive'], 'destructive'],
    ['[destructive, changing]', ['destructive', 'changing'], 'destructive'],
    ['[destructive, read]', ['destructive', 'read'], 'destructive'],
    ['[read, destructive]', ['read', 'destructive'], 'destructive'],
    ['[read]', ['read'], 'read'],
    ['[destructive, unknown]', ['destructive', 'unknown'], 'unknown'],
    ['[unknown, destructive]', ['unknown', 'destructive'], 'unknown'],
    ['[] (an empty run is NOT confirmable)', [], 'unknown'],
  ];

  it("reads the row's exact value for every listed list", () => {
    for (const [name, risks, expected] of READINGS) {
      const steps = risks.map((risk) => stepOf(risk));
      expect(runRiskOf(steps), `${name} must read ${expected}`).toBe(expected);
    }
  });

  it('is order-INDEPENDENT: reversing any list leaves the maximum unchanged', () => {
    for (const [name, risks] of READINGS) {
      if (risks.length < 2) continue;
      const forward = runRiskOf(risks.map((risk) => stepOf(risk)));
      const reversed = runRiskOf([...risks].reverse().map((risk) => stepOf(risk)));
      expect(reversed, `${name} reversed`).toBe(forward);
    }
  });

  it('two identical risks and a single `unknown` keep their value', () => {
    expect(runRiskOf([stepOf('changing'), stepOf('changing')])).toBe('changing');
    expect(runRiskOf([stepOf('unknown')])).toBe('unknown');
  });

  it("a step whose action id resolves to NOTHING carries the classifier's `unknown` through", () => {
    // The production derivation of an unresolved step: `classifyOrder` fails
    // closed, and the run must not re-derive a safer answer than the verdict.
    const miss = classifyOrder('no-such-app-3433', 'no-such-action-3433');
    expect(miss.risk).toBe('unknown');
    const unresolved = stepOf(miss.risk, { actionId: 'no-such-action-3433' });
    expect(runRiskOf([stepOf('read'), unresolved])).toBe('unknown');
  });

  it('a risk OUTSIDE the closed vocabulary fails CLOSED (`unknown`, never `read`)', () => {
    const bogus = makeStep({ risk: 'benign' as unknown as OrderRiskClass });
    expect(runRiskOf([bogus])).toBe('unknown');
    // ...and it dominates a real destructive step beside it.
    expect(runRiskOf([stepOf('destructive'), bogus])).toBe('unknown');
  });

  it('is TOTAL over a non-array input (never throws, never reads `read`)', () => {
    expect(runRiskOf(null as unknown as readonly OrderRunStep[])).toBe('unknown');
    expect(runRiskOf(undefined as unknown as readonly OrderRunStep[])).toBe('unknown');
  });

  /**
   * The mutations the row NAMES, executed beside the real reading. Each mutant
   * MUST disagree with `runRiskOf` on the fixture that discriminates it — a row
   * whose defect produces the same reading would not be evidence (G-520).
   */
  it('the row is FAILABLE: the named mutants read DIFFERENTLY on their fixtures', () => {
    /** Mutation 1: the LAST step's risk (order-dependent). */
    const lastStepMutant = (steps: readonly OrderRunStep[]): OrderRiskClass =>
      steps.length === 0 ? 'read' : steps[steps.length - 1].risk;

    /** Mutation 2: `unknown` skipped as "not a real class". */
    const skipUnknownMutant = (steps: readonly OrderRunStep[]): OrderRiskClass => {
      let risk: OrderRiskClass = 'read';
      for (const step of steps) {
        if (step.risk === 'unknown') continue;
        if (ORDER_RANK[step.risk] > ORDER_RANK[risk]) risk = step.risk;
      }
      return risk;
    };

    /** Mutation 3: an empty list reads the safest class (`read`). */
    const emptyIsReadMutant = (steps: readonly OrderRunStep[]): OrderRiskClass =>
      steps.length === 0 ? 'read' : runRiskOf(steps);

    const destructiveThenRead = [stepOf('destructive'), stepOf('read')];
    expect(runRiskOf(destructiveThenRead), 'real reading').toBe('destructive');
    expect(lastStepMutant(destructiveThenRead), 'last-step mutant must be RED').toBe('read');

    const unknownThenDestructive = [stepOf('unknown'), stepOf('destructive')];
    expect(runRiskOf(unknownThenDestructive)).toBe('unknown');
    expect(skipUnknownMutant(unknownThenDestructive), 'skip-unknown mutant must be RED').toBe(
      'destructive',
    );

    expect(runRiskOf([])).toBe('unknown');
    expect(emptyIsReadMutant([]), 'empty-is-read mutant must be RED').toBe('read');
  });
});

/* ------------------------------------------------------------------------- */
/* F-RM-2 — one identity, on the reserved lane, DISJOINT from single actions  */
/* ------------------------------------------------------------------------- */

describe('F-RM-2 — `runFingerprint` is the SHIPPED digest over the ORDERED list, space-DISJOINT', () => {
  /** The row's encoding, RECOMPUTED here from the steps (never re-serialised from the module). */
  function independentlyEncodedSteps(steps: readonly OrderRunStep[]): string {
    return JSON.stringify(steps.map((step) => [step.actionId, canonicalOrderArgs(step.args)]));
  }

  const ONE = [makeStep({ actionId: 'wireframe.element.fill', args: { elementId: 'e1' } })];
  const TWO = [
    makeStep({ actionId: 'wireframe.selection.describe', risk: 'read', undoable: false }),
    makeStep({ actionId: 'wireframe.element.delete', risk: 'destructive', args: { elementId: 'e1' } }),
  ];
  const EIGHT = Array.from({ length: ORDER_RUN_MAX_STEPS }, (_unused, index) =>
    makeStep({ actionId: 'wireframe.element.fill', args: { elementId: `e${index}` } }),
  );

  it("(a) EXTENSION: 1, 2 and 8 steps all equal `fingerprintOrder(appId, '', <the list>)`", () => {
    for (const steps of [ONE, TWO, EIGHT]) {
      const encoded = independentlyEncodedSteps(steps);
      // BOTH sides recomputed: the expected digest is built from the steps and
      // the SHIPPED canonicaliser, never re-serialised from `runFingerprint`.
      const recomputed = fingerprintOrder(APP_ID, '', { steps: encoded });
      expect(runFingerprint(APP_ID, steps), `${steps.length} step(s)`).toBe(recomputed);
      // ...and the module's own encoder is that same expression.
      expect(runOrderIdentityArgs(steps)).toEqual({ steps: encoded });
    }
  });

  it("(a) the run datum carries the reserved lane as the gate datum's action id", () => {
    const run = buildRun(TWO);
    expect(run.gateInvocation.actionId).toBe('');
    expect(run.gateInvocation.fingerprint).toBe(runFingerprint(APP_ID, run.steps));
  });

  it("(b) DISJOINTNESS: no declared action's fingerprint equals a one-step run's", () => {
    const surface = readOrderSurface(APP_ID);
    expect(surface, 'the shipped Wireframe surface must be registered').not.toBeNull();
    // Non-vacuity: the population is the product's own declaration table, and it
    // must be exactly the shipped fourteen (Spec #3467; a zero population is a
    // FAILED DRIVE).
    expect(surface?.actions.length).toBe(WIREFRAME_ORDER_SURFACE.actions.length);
    expect(surface?.actions.length).toBe(14);

    const sharedArgs = { elementId: 'e-1', fill: 'accent', preset: 'desktop' };
    const singles = new Set<string>();
    const runs = new Set<string>();
    for (const action of surface?.actions ?? []) {
      const single = fingerprintOrder(APP_ID, action.id, sharedArgs);
      const run = runFingerprint(APP_ID, [makeStep({ actionId: action.id, args: sharedArgs })]);
      expect(run, `${action.id} must not share the run lane`).not.toBe(single);
      singles.add(single);
      runs.add(run);
    }
    // The inequality is not an artefact of collisions: both spaces are injective
    // over the fourteen members.
    expect(singles.size).toBe(14);
    expect(runs.size).toBe(14);
  });

  it('the reserved lane is UNREACHABLE: `assertDeclarable` refuses the blank action id', () => {
    // The ONE id a run may use is the ONE id registration refuses, so the two
    // spaces cannot overlap by construction (not by policy).
    expect(() =>
      registerOrderSurface('lane-probe-3433', {
        actions: [
          {
            id: '',
            label: 'Blank id',
            description: 'A declaration the registrar must refuse.',
            risk: 'read',
            undoable: false,
            args: [],
          },
        ],
      }),
    ).toThrow(/non-empty id/);
    expect(buildRun(ONE).gateInvocation.actionId).toBe('');
  });

  it('SUCCESSION is preserved and REPETITION does not collapse', () => {
    const first = makeStep({ actionId: 'wireframe.element.fill', args: { elementId: 'e1' } });
    const second = makeStep({
      actionId: 'wireframe.element.delete',
      risk: 'destructive',
      args: { elementId: 'e2' },
    });

    expect(runFingerprint(APP_ID, [first, second])).not.toBe(
      runFingerprint(APP_ID, [second, first]),
    );
    // Two identical steps stay TWO entries: the digest of [a, a] is not the digest of [a].
    expect(runFingerprint(APP_ID, [first, first])).not.toBe(runFingerprint(APP_ID, [first]));
  });

  it('argument key INSERTION ORDER cannot change the digest (`canonicalOrderArgs` sorts)', () => {
    const inOrder = makeStep({ args: { elementId: 'e1', fill: 'accent' } });
    const reordered = makeStep({ args: { fill: 'accent', elementId: 'e1' } });
    expect(runFingerprint(APP_ID, [inOrder])).toBe(runFingerprint(APP_ID, [reordered]));
  });

  it('the row is FAILABLE: a SET-shaped hash and a first-step lane both read differently', () => {
    const a = makeStep({ actionId: 'wireframe.element.fill', args: { elementId: 'e1' } });
    const b = makeStep({
      actionId: 'wireframe.element.delete',
      risk: 'destructive',
      args: { elementId: 'e2' },
    });

    // Mutation 1: the list hashed as a SET (`[a, b]` and `[b, a]` collide).
    const setShapedMutant = (steps: readonly OrderRunStep[]): string => {
      const sorted = [...steps].sort((left, right) =>
        `${left.actionId}|${canonicalOrderArgs(left.args)}`.localeCompare(
          `${right.actionId}|${canonicalOrderArgs(right.args)}`,
        ),
      );
      return runFingerprint(APP_ID, sorted);
    };
    expect(runFingerprint(APP_ID, [a, b]), 'real reading').not.toBe(runFingerprint(APP_ID, [b, a]));
    expect(setShapedMutant([a, b]), 'set-shaped mutant must be RED (collides)').toBe(
      setShapedMutant([b, a]),
    );

    // Mutation 2: the run lane is the FIRST step's action id — the digest that
    // a single-action grant's lane would occupy for that action.
    const firstStepLaneMutant = (steps: readonly OrderRunStep[]): string =>
      fingerprintOrder(APP_ID, steps[0]?.actionId ?? '', runOrderIdentityArgs(steps));
    expect(firstStepLaneMutant([a]), 'first-step-lane mutant must be RED').not.toBe(
      runFingerprint(APP_ID, [a]),
    );
  });
});

/* ------------------------------------------------------------------------- */
/* F-RM-3 — totality over four reasons and the two declared bounds            */
/* ------------------------------------------------------------------------- */

describe('F-RM-3 — `canRenderOrderRun` is TOTAL over four reasons and TWO declared bounds', () => {
  it("the declared bounds are the row's arithmetic (8 steps; 192 = 3 x 64 painted chars)", () => {
    expect(ORDER_RUN_MAX_STEPS).toBe(8);
    expect(ORDER_RUN_MAX_STEP_TEXT).toBe(3 * 64);
  });

  it('zero steps read `no-steps` (and `buildOrderRun` refuses to build one at all)', () => {
    // A run datum with no steps cannot be BUILT (F-RM-4), so this arm is reached
    // only by the predicate itself — the shape a migrated consumer could hand it.
    const built = buildRun([stepOf('read', { undoable: false })]);
    const emptyRun: OrderRun = { ...built, steps: [] };
    expect(canRenderOrderRun(emptyRun)).toEqual({ renderable: false, reason: 'no-steps' });
    expect(
      buildOrderRun({ appId: APP_ID, appName: APP_NAME, hostingId: HOSTING_ID, steps: [] }),
    ).toBeNull();
  });

  it('EXACTLY 8 steps render; 9 refused as `step-count` (the upper bound, both sides)', () => {
    const eight = Array.from({ length: 8 }, () => makeStep({ args: { elementId: 'e1' } }));
    expect(renderabilityOf(eight)).toEqual({ renderable: true });

    const nine = Array.from({ length: 9 }, () => makeStep({ args: { elementId: 'e1' } }));
    expect(renderabilityOf(nine)).toEqual({ renderable: false, reason: 'step-count' });
  });

  it("an unresolved step reads `unresolved-step` (derived from the classifier's `unknown`)", () => {
    const miss = classifyOrder('no-such-app-3433', 'no-such-action-3433');
    const unresolved = stepOf(miss.risk, { actionId: 'no-such-action-3433' });
    expect(renderabilityOf([unresolved])).toEqual({ renderable: false, reason: 'unresolved-step' });
  });

  it('PRECEDENCE: a structural limit wins over a resolution limit', () => {
    const unresolved = stepOf('unknown', { actionId: 'no-such-action-3433' });
    const nineWithOneUnresolved = [
      unresolved,
      ...Array.from({ length: 8 }, () => makeStep({ args: { elementId: 'e1' } })),
    ];
    expect(renderabilityOf(nineWithOneUnresolved)).toEqual({
      renderable: false,
      reason: 'step-count',
    });
  });

  it('EXACTLY 192 painted chars render; 193 refuse `unrenderable-args` / `over-budget`', () => {
    const atBudget = { text: 'x'.repeat(186) }; // 'text: ' (6) + 186 = 192
    // The character count is the PRODUCT's own rendering, not a re-derived one.
    expect(renderOrderRunStepArgs(atBudget)).toHaveLength(ORDER_RUN_MAX_STEP_TEXT);
    expect(renderabilityOf([stepOf('changing', { args: atBudget })])).toEqual({ renderable: true });

    const overBudget = { text: 'x'.repeat(187) }; // 193
    expect(renderOrderRunStepArgs(overBudget)).toHaveLength(ORDER_RUN_MAX_STEP_TEXT + 1);
    expect(renderabilityOf([stepOf('changing', { args: overBudget })])).toEqual({
      renderable: false,
      reason: 'unrenderable-args',
      cause: 'over-budget',
    });
  });

  it('a NON-payload argument is bounded too (the budget is over all rendered args)', () => {
    const atBudget = { payload: 'x'.repeat(183) }; // 'payload: ' (9) + 183 = 192
    expect(renderOrderRunStepArgs(atBudget)).toHaveLength(ORDER_RUN_MAX_STEP_TEXT);
    expect(renderabilityOf([stepOf('changing', { args: atBudget })])).toEqual({ renderable: true });

    const overBudget = { payload: 'x'.repeat(184) }; // 193
    expect(renderabilityOf([stepOf('changing', { args: overBudget })])).toEqual({
      renderable: false,
      reason: 'unrenderable-args',
      cause: 'over-budget',
    });
  });

  it('the budget counts PAINTED chars: three 64-char lines render at 192 despite two newlines', () => {
    const line = 'y'.repeat(57); // '<name5>: ' (7) + 57 = 64
    const threeLines = { alpha: line, bravo: line, delta: line };
    // The rendered disclosure is 194 characters ONLY because of the two line
    // breaks — which the bound deliberately does not count.
    expect(renderOrderRunStepArgs(threeLines)).toHaveLength(ORDER_RUN_MAX_STEP_TEXT + 2);
    expect(renderabilityOf([stepOf('changing', { args: threeLines })])).toEqual({ renderable: true });

    const oneCharMore = { alpha: 'y'.repeat(58), bravo: line, delta: line }; // 193 painted
    expect(renderabilityOf([stepOf('changing', { args: oneCharMore })])).toEqual({
      renderable: false,
      reason: 'unrenderable-args',
      cause: 'over-budget',
    });
  });

  it('ONE payload-bearing step renders; a SECOND refuses `second-payload`', () => {
    const onePayload = [
      stepOf('changing', { args: { text: 'hello' } }),
      stepOf('changing', { args: { elementId: 'e1' } }),
    ];
    expect(renderabilityOf(onePayload)).toEqual({ renderable: true });

    const twoPayloads = [
      stepOf('changing', { args: { text: 'hello' } }),
      stepOf('changing', { args: { text: 'world' } }),
    ];
    expect(renderabilityOf(twoPayloads)).toEqual({
      renderable: false,
      reason: 'unrenderable-args',
      cause: 'second-payload',
    });
  });

  it('PRECEDENCE: `over-budget` wins over `second-payload`', () => {
    const payloadThenOverBudget = [
      stepOf('changing', { args: { text: 'hello' } }),
      stepOf('changing', { args: { text: 'x'.repeat(187) } }),
    ];
    expect(renderabilityOf(payloadThenOverBudget)).toEqual({
      renderable: false,
      reason: 'unrenderable-args',
      cause: 'over-budget',
    });
  });

  it('an irreversible step carrying its declared `consequence` is still renderable', () => {
    const irreversible = stepOf('destructive', {
      undoable: false,
      consequence: 'The current unsaved wireframe is discarded and cannot be recovered with undo.',
    });
    expect(renderabilityOf([irreversible])).toEqual({ renderable: true });
  });

  it('the answer is a DISCRIMINATED union: exactly one reason, never a tuple', () => {
    const answers: readonly OrderRunRenderability[] = [
      renderabilityOf([stepOf('read', { undoable: false })]),
      renderabilityOf(Array.from({ length: 9 }, () => makeStep())),
      renderabilityOf([stepOf('unknown')]),
      renderabilityOf([stepOf('changing', { args: { text: 'x'.repeat(187) } })]),
      renderabilityOf([
        stepOf('changing', { args: { text: 'a' } }),
        stepOf('changing', { args: { text: 'b' } }),
      ]),
    ];
    for (const answer of answers) {
      if (answer.renderable) {
        expect(answer).toEqual({ renderable: true });
        continue;
      }
      expect(['no-steps', 'step-count', 'unresolved-step', 'unrenderable-args']).toContain(
        answer.reason,
      );
      if (answer.reason === 'unrenderable-args') {
        expect(['over-budget', 'second-payload']).toContain(answer.cause);
      }
    }
  });

  it("the payload-argument name the budget keys on is the shipped `'text'` mirror", () => {
    // The model may not import the React component, so the literal is RESTATED.
    // A mirror with no pin can drift silently, so both sides are read here.
    const confirmation = readRepoFile(
      'apps/ui/src/shared/components/companion/OrderConfirmation.tsx',
    );
    expect(confirmation).toContain("export const ORDER_PAYLOAD_ARG_NAME = 'text';");
    const model = readRepoFile('apps/ui/src/shared/order/orderRun.ts');
    expect(model).toContain("const ORDER_RUN_PAYLOAD_ARG_NAME = 'text';");
  });

  it('the row is FAILABLE: counting newlines and honouring a second payload read differently', () => {
    // Mutation 1: the budget counts the line breaks (the bound becomes 194).
    const line = 'y'.repeat(57);
    const threeLines = { alpha: line, bravo: line, delta: line };
    const newlineCountingMutant = renderOrderRunStepArgs(threeLines).length;
    expect(newlineCountingMutant, 'the mutant must exceed the bound').toBeGreaterThan(
      ORDER_RUN_MAX_STEP_TEXT,
    );
    expect(renderabilityOf([stepOf('changing', { args: threeLines })])).toEqual({ renderable: true });

    // Mutation 2: a SECOND payload is ignored (both steps carry `text`).
    const twoPayloads = [
      stepOf('changing', { args: { text: 'hello' } }),
      stepOf('changing', { args: { text: 'world' } }),
    ];
    const ignoreSecondPayloadMutant: OrderRunRenderability = { renderable: true };
    expect(renderabilityOf(twoPayloads), 'the mutant must be RED').not.toEqual(
      ignoreSecondPayloadMutant,
    );
  });
});

/* ------------------------------------------------------------------------- */
/* F-RM-4 — the datum: structural refusal, ONE identity, tier READ, record    */
/* ------------------------------------------------------------------------- */

describe('F-RM-4 — `buildOrderRun` refuses structure-less input and carries ONE identity', () => {
  it('a blank (or whitespace-only) app id is refused — an unaddressed run never reaches the gate', () => {
    const steps = [stepOf('read', { undoable: false })];
    expect(buildOrderRun({ appId: '', appName: APP_NAME, hostingId: HOSTING_ID, steps })).toBeNull();
    expect(
      buildOrderRun({ appId: '   ', appName: APP_NAME, hostingId: HOSTING_ID, steps }),
    ).toBeNull();
  });

  it('zero steps are refused (nothing to run is not an empty order)', () => {
    expect(
      buildOrderRun({ appId: APP_ID, appName: APP_NAME, hostingId: HOSTING_ID, steps: [] }),
    ).toBeNull();
  });

  it('the built run holds ONE identity in the gate datum, and indices are the authored order', () => {
    const run = buildRun([
      stepOf('read', { actionId: 'wireframe.selection.describe', undoable: false }),
      stepOf('destructive', { actionId: 'wireframe.element.delete', args: { elementId: 'e1' } }),
    ]);

    expect(run.fingerprint).toBe(run.gateInvocation.fingerprint);
    expect(run.gateInvocation.risk).toBe(runRiskOf(run.steps));
    expect(run.gateInvocation.risk).toBe('destructive');
    expect(run.gateInvocation.appId).toBe(run.appId);
    expect(run.gateInvocation.actionId).toBe('');
    expect(run.steps.map((step) => step.index)).toEqual([0, 1]);
    run.steps.forEach((step, index) => expect(step.index).toBe(index));
  });

  it('the app id is TRIMMED once (a second trimming rule would be a second identity)', () => {
    const steps = [makeStep({ args: { elementId: 'e1' } })];
    const padded = buildRun(steps, `  ${APP_ID}  `);
    const plain = buildRun(steps, APP_ID);
    expect(padded.appId).toBe(APP_ID);
    expect(padded.fingerprint).toBe(plain.fingerprint);
    expect(padded.fingerprint).toBe(runFingerprint(APP_ID, steps));
  });

  it('a blank `hostingId` is still BUILT (the caller refuses it downstream, not here)', () => {
    const run = buildRun([stepOf('read', { undoable: false })], APP_ID, '');
    expect(run.hostingId).toBe('');
    expect(run.steps).toHaveLength(1);
  });

  it('an all-app-local run (`hostAction: null`) is still BUILT', () => {
    const run = buildRun([stepOf('changing', { hostAction: null })]);
    expect(run.steps.every((step) => step.hostAction === null)).toBe(true);
  });

  it('`targetTier` is READ from the declaration site: seeded `installed` vs the built-in lane', () => {
    // Before the seed, nothing knows the id: the resolver's answer is the
    // BUILT-IN lane, never a guess about an id's shape.
    expect(getInstalledApps()).toHaveLength(0);
    expect(locateAppDescriptionSource(INSTALLED_ENTRY.id)).toBeNull();
    const beforeSeed = buildRun([stepOf('read', { undoable: false })], INSTALLED_ENTRY.id);
    expect(beforeSeed.targetTier).toBe('built-in');

    // Seed the REAL module-scoped store, then read the tier through the SAME
    // origin the receipt uses (`locateAppDescriptionSource`).
    replaceInstalledApp(INSTALLED_ENTRY);
    const source = locateAppDescriptionSource(INSTALLED_ENTRY.id);
    expect(source?.origin).toBe('installed');

    const installedRun = buildRun([stepOf('read', { undoable: false })], INSTALLED_ENTRY.id);
    expect(installedRun.appId).toBe(INSTALLED_ENTRY.id);
    expect(installedRun.targetTier).toBe('installed');
  });

  it("the gate datum carries the run's own undoability and consequence sentences", () => {
    const consequence =
      'The current unsaved wireframe is discarded and cannot be recovered with undo.';
    const irreversible = buildRun([
      stepOf('read', { undoable: false }),
      stepOf('destructive', { undoable: false, consequence }),
    ]);
    expect(irreversible.gateInvocation.undoable).toBe(false);
    expect(irreversible.gateInvocation.consequence).toBe(consequence);

    const allUndoable = buildRun([stepOf('changing', { undoable: true })]);
    expect(allUndoable.gateInvocation.undoable).toBe(true);
    expect(allUndoable.gateInvocation.consequence).toBeNull();
  });

  it('the row is FAILABLE: a first-step lane and an untrimmed id both read differently', () => {
    const steps = [stepOf('read', { undoable: false }), stepOf('changing')];
    const run = buildRun(steps);

    // Mutation 1: the gate datum's action id is the first step's.
    const firstStepLaneMutant = { ...run.gateInvocation, actionId: steps[0].actionId };
    expect(firstStepLaneMutant.actionId, 'the mutant must be RED').not.toBe(
      run.gateInvocation.actionId,
    );

    // Mutation 2: the app id is NOT trimmed (two identities for one app).
    const untrimmedMutant = runFingerprint(`  ${APP_ID}  `, steps);
    expect(untrimmedMutant, 'the mutant must be RED').not.toBe(run.fingerprint);
  });

  /* --------------------------------------------------------------------- */
  /* The RECORD's two shapes (cancel vs refused) never converge            */
  /* --------------------------------------------------------------------- */

  function refusedEntryFor(step: OrderRunStep, verdict: OrderGateVerdict): OrderRunEntry {
    return {
      index: step.index,
      actionId: step.actionId,
      label: step.label,
      risk: step.risk,
      gateDecision: verdict,
      outcome: 'refused',
      detail: 'declaration-changed',
    };
  }

  function recordOf(
    run: OrderRun,
    state: OrderRunRecordState,
    entries: readonly OrderRunEntry[],
    verdict: OrderGateVerdict,
  ): OrderRunRecord {
    return {
      runId: 'run-3433-1',
      fingerprint: run.fingerprint,
      appId: run.appId,
      hostingId: run.hostingId,
      targetTier: run.targetTier,
      gateDecision: verdict,
      state,
      entries,
    };
  }

  /** The row's rule for a CANCEL: `not-started` and ZERO entries. */
  function cancelViolations(record: OrderRunRecord): readonly string[] {
    const violations: string[] = [];
    if (record.state !== 'not-started') violations.push(`state is ${record.state}`);
    if (record.entries.length !== 0) violations.push(`${record.entries.length} entr(ies)`);
    return violations;
  }

  /** The row's rule for a REFUSED attempt: one `refused` entry PER step, ONE verdict. */
  function refusedViolations(
    record: OrderRunRecord,
    steps: readonly OrderRunStep[],
  ): readonly string[] {
    const violations: string[] = [];
    if (record.state === 'not-started') violations.push('state is not-started');
    if (record.entries.length !== steps.length) {
      violations.push(`${record.entries.length} entr(ies) for ${steps.length} step(s)`);
    }
    for (const [position, step] of steps.entries()) {
      const entry = record.entries[position];
      if (entry === undefined) {
        violations.push(`no entry for step ${step.index}`);
        continue;
      }
      if (entry.index !== step.index) {
        violations.push(`entry ${position} carries index ${entry.index}`);
      }
      if (entry.outcome !== 'refused') violations.push(`entry ${position} is ${entry.outcome}`);
      if (entry.gateDecision !== record.gateDecision) {
        violations.push(`entry ${position} carries its own verdict`);
      }
    }
    return violations;
  }

  it('a CANCEL is `not-started` with ZERO entries; a REFUSED attempt is one entry per step', () => {
    const run = buildRun([
      stepOf('read', { actionId: 'wireframe.selection.describe', undoable: false }),
      stepOf('changing', { actionId: 'wireframe.element.fill', args: { elementId: 'e1' } }),
    ]);
    const verdict: OrderGateVerdict = 'needs-confirmation';

    const canceled = recordOf(run, 'not-started', [], verdict);
    const refused = recordOf(
      run,
      'settled',
      run.steps.map((step) => refusedEntryFor(step, verdict)),
      verdict,
    );

    expect(cancelViolations(canceled)).toEqual([]);
    expect(refusedViolations(refused, run.steps)).toEqual([]);

    // The record's population identity is READ from the run datum (GAP-4), and
    // the two shapes must never converge.
    expect(canceled.appId).toBe(run.appId);
    expect(canceled.hostingId).toBe(run.hostingId);
    expect(canceled.targetTier).toBe(run.targetTier);
    expect(cancelViolations(refused).length).toBeGreaterThan(0);
    expect(refusedViolations(canceled, run.steps).length).toBeGreaterThan(0);
  });

  it('the record shape is FAILABLE: a cancel with an entry and a refused attempt missing one BOTH redden', () => {
    const run = buildRun([
      stepOf('changing', { actionId: 'wireframe.element.fill', args: { elementId: 'e1' } }),
      stepOf('destructive', { actionId: 'wireframe.element.delete', args: { elementId: 'e2' } }),
    ]);
    const verdict: OrderGateVerdict = 'refused-unknown';
    const refusedEntries = run.steps.map((step) => refusedEntryFor(step, verdict));

    // The corrupted inputs are synthetic BY CONSTRUCTION: no product path builds
    // a record yet (ST-3 owns the builder), so the validator's discrimination is
    // proven here and the TYPE is the contract the builder must satisfy.
    const cancelWithEntry = recordOf(run, 'not-started', [refusedEntries[0]], verdict);
    expect(cancelViolations(cancelWithEntry).length).toBeGreaterThan(0);

    const refusedMissingOne = recordOf(run, 'settled', refusedEntries.slice(0, 1), verdict);
    expect(refusedViolations(refusedMissingOne, run.steps).length).toBeGreaterThan(0);

    const refusedWithPerformedEntry = recordOf(
      run,
      'settled',
      refusedEntries.map((entry, position) =>
        position === 0 ? { ...entry, outcome: 'performed' as const } : entry,
      ),
      verdict,
    );
    expect(refusedViolations(refusedWithPerformedEntry, run.steps).length).toBeGreaterThan(0);
  });
});

/* ------------------------------------------------------------------------- */
/* F-RM-5 — the purity sweep's POPULATION is the instrument                   */
/* ------------------------------------------------------------------------- */

describe('F-RM-5 — the committed module-purity sweep examines `orderRun.ts`', () => {
  /** The sweep's committed module list, read from the script itself (the population). */
  function sweepModuleList(source: string): readonly string[] {
    const block = source.match(/\$modules\s*=\s*@\(([\s\S]*?)\r?\n\)/);
    if (block === null) throw new Error('the sweep has no committed $modules block');
    return [...block[1].matchAll(/'([^']+)'/g)].map((match) => match[1]);
  }

  it('examines THREE modules, `orderRun.ts` among them (a zero-examination pass is not green)', () => {
    const modules = sweepModuleList(readRepoFile(SWEEP_PATH));
    expect(modules).toHaveLength(3);
    expect(modules).toContain(ORDER_RUN_MODULE);
    // The extension is additive: the two previously examined modules stay (G-444).
    expect(modules).toContain(ORDER_CLASSIFICATION_MODULE);
    expect(modules).toContain(ORDER_DECISION_MODULE);
  });

  it('still scans the four forbidden patterns with its positive control intact', () => {
    const source = readRepoFile(SWEEP_PATH);
    expect(source).toContain("$patterns = @('react', 'react-dom', 'adapterBridge', '@tauri-apps')");
    expect(source).toContain('CompanionComposer.tsx');
    // The count the sweep prints is derived from the list, never hand-written.
    expect(source).toContain('SCAN: {0} module(s) read');
  });

  it('the row is FAILABLE: dropping `orderRun.ts` from the list reddens the population pin', () => {
    const source = readRepoFile(SWEEP_PATH);
    const withoutOrderRun = source.replace(`'${ORDER_RUN_MODULE}'`, '');
    // The mutation is applied to the TEXT and re-read through the SAME parser:
    // if the pin could not see the omission, it would pass on this mutant.
    expect(withoutOrderRun, 'the committed list must still carry the module').not.toBe(source);
    const mutantModules = sweepModuleList(withoutOrderRun);
    expect(mutantModules).toHaveLength(2);
    expect(mutantModules).not.toContain(ORDER_RUN_MODULE);
  });
});

/* ------------------------------------------------------------------------- */
/* Spec #3466 ST-2 — OrderRun.source, identity immutability and the bounds    */
/* ------------------------------------------------------------------------- */

describe('Spec #3466 ST-2 — `buildOrderRun` source default, identity immutability and bounds (R-3b / R-4c / Q-23 / Q-24)', () => {
  it('defaults `source` to "user" when absent, and preserves an explicit "user"/"agent"', () => {
    const steps = [stepOf('changing', { actionId: 'wireframe.element.fill' })];
    const absent = buildOrderRun({ appId: APP_ID, appName: APP_NAME, hostingId: HOSTING_ID, steps });
    const explicitUser = buildOrderRun({
      appId: APP_ID,
      appName: APP_NAME,
      hostingId: HOSTING_ID,
      steps,
      source: 'user',
    });
    const agent = buildOrderRun({
      appId: APP_ID,
      appName: APP_NAME,
      hostingId: HOSTING_ID,
      steps,
      source: 'agent',
    });
    expect(absent?.source).toBe('user');
    expect(explicitUser?.source).toBe('user');
    expect(agent?.source).toBe('agent');
  });

  it('source:"agent" does NOT change runFingerprint / gateInvocation.fingerprint / runOrderIdentityArgs', () => {
    const steps = [
      stepOf('read', { actionId: 'wireframe.selection.describe', undoable: false }),
      stepOf('changing', { actionId: 'wireframe.element.fill', args: { elementId: 'e1', fill: 'accent' } }),
    ];
    const userRun = buildRun(steps);
    const agentRun = buildOrderRun({
      appId: APP_ID,
      appName: APP_NAME,
      hostingId: HOSTING_ID,
      steps,
      source: 'agent',
    });
    if (agentRun === null) throw new Error('expected the agent run');

    expect(agentRun.fingerprint).toBe(userRun.fingerprint);
    expect(agentRun.gateInvocation.fingerprint).toBe(userRun.gateInvocation.fingerprint);
    expect(agentRun.gateInvocation.fingerprint).toBe(agentRun.fingerprint);
    expect(runFingerprint(APP_ID, steps)).toBe(agentRun.fingerprint);
    expect(runFingerprint(APP_ID, steps)).toBe(userRun.fingerprint);
    // The args lane carries ONLY the ordered steps — no source/observeOnly.
    const identityArgs = runOrderIdentityArgs(steps);
    expect(Object.keys(identityArgs)).toEqual(['steps']);
    expect(identityArgs.steps).not.toContain('agent');
    expect(identityArgs).not.toHaveProperty('source');
    expect(identityArgs).not.toHaveProperty('observeOnly');
    expect(userRun.gateInvocation.args).toEqual(identityArgs);
    expect(agentRun.gateInvocation.args).toEqual(identityArgs);
  });

  it('the order of steps still changes the identity (source is not the only discriminator)', () => {
    const a = stepOf('read', { actionId: 'wireframe.selection.describe', undoable: false });
    const b = stepOf('changing', { actionId: 'wireframe.element.fill', args: { elementId: 'e1' } });
    const forwards = buildRun([a, b], APP_ID);
    const backwards = buildRun([b, a], APP_ID);
    expect(forwards.fingerprint).not.toBe(backwards.fingerprint);
  });

  it('runRiskOf is the maximum: read+changing ⇒ changing; `unknown` dominates (unknown-dominant ⇒ unknown)', () => {
    const readStep = stepOf('read', { actionId: 'wireframe.selection.describe', undoable: false });
    const changingStep = stepOf('changing', { actionId: 'wireframe.element.fill' });
    expect(runRiskOf([readStep, changingStep])).toBe('changing');
    expect(runRiskOf([changingStep, readStep])).toBe('changing');

    const unknownStep = stepOf('unknown', { actionId: 'wireframe.nonexistent', undoable: false });
    expect(runRiskOf([readStep, unknownStep])).toBe('unknown');
    expect(runRiskOf([changingStep, unknownStep])).toBe('unknown');
    expect(runRiskOf([unknownStep, stepOf('destructive', { undoable: true })])).toBe('unknown');
  });

  it('ORDER_RUN_MAX_STEPS = 8 still bounds a run: nine steps are refused as `step-count`, never narrowed', () => {
    expect(ORDER_RUN_MAX_STEPS).toBe(8);
    const nineSteps = Array.from({ length: 9 }, (_, index) =>
      stepOf('changing', { actionId: 'wireframe.element.fill', args: { elementId: `e${index}` } }),
    );
    // buildOrderRun still BUILDS the authored list (it never narrows or drops steps).
    const run = buildRun(nineSteps);
    expect(run.steps).toHaveLength(9);
    const renderability = canRenderOrderRun(run);
    expect(renderability).toEqual({ renderable: false, reason: 'step-count' });
  });
});

/* ------------------------------------------------------------------------- */
/* Spec #3581 ST-5 — bounded `code` payload disclosure (F-CODE-3)             */
/* ------------------------------------------------------------------------- */

describe('Spec #3581 ST-5 — bounded code payload disclosure (F-CODE-3)', () => {
  /** One `changing` step carrying `args` (the QA-authored fixture shape). */
  function step(args: Readonly<Record<string, unknown>>): OrderRunStep {
    return stepOf('changing', { args: args as unknown as Readonly<Record<string, string>> });
  }

  it("declares the code bound as 16_384 UTF-8 bytes and the 'code' payload-argument name mirror", () => {
    expect(ORDER_RUN_MAX_CODE_BYTES).toBe(16_384);
    expect(ORDER_RUN_MAX_CODE_BYTES).toBe(16 * 1024);
    const model = readRepoFile('apps/ui/src/shared/order/orderRun.ts');
    expect(model).toMatch(/const ORDER_RUN_CODE_PAYLOAD_ARG_NAME\s*=\s*'code'/);
    const confirmation = readRepoFile(
      'apps/ui/src/shared/components/companion/OrderConfirmation.tsx',
    );
    expect(confirmation).toMatch(/export const ORDER_CODE_PAYLOAD_ARG_NAME\s*=\s*'code'/);
  });

  it('code is excluded from the rendered argument lines and from the 192-painted-char budget', () => {
    expect(renderOrderRunStepArgs({ code: 'x'.repeat(1000) })).toBe('');
    expect(renderOrderRunStepArgs({ name: 'blink', code: 'x'.repeat(1000) })).toBe('name: blink');
    expect(renderabilityOf([step({ code: 'x'.repeat(1000) })])).toEqual({ renderable: true });
    expect(renderabilityOf([step({ name: 'n'.repeat(186), code: 'x'.repeat(1000) })])).toEqual({
      renderable: true,
    });
    expect(renderabilityOf([step({ name: 'n'.repeat(187), code: 'x'.repeat(1000) })])).toEqual({
      renderable: false,
      reason: 'unrenderable-args',
      cause: 'over-budget',
    });
  });

  it('EXACTLY 16_384 UTF-8 bytes of code is admitted and 16_385 refuses as unrenderable-args / over-budget', () => {
    expect(renderabilityOf([step({ code: 'a'.repeat(16_384) })])).toEqual({ renderable: true });
    expect(renderabilityOf([step({ code: 'a'.repeat(16_385) })])).toEqual({
      renderable: false,
      reason: 'unrenderable-args',
      cause: 'over-budget',
    });
    expect(renderabilityOf([step({ code: 'é'.repeat(8192) })])).toEqual({ renderable: true });
    expect(renderabilityOf([step({ code: 'é'.repeat(8192) + 'a' })])).toEqual({
      renderable: false,
      reason: 'unrenderable-args',
      cause: 'over-budget',
    });
    expect(renderabilityOf([step({ code: '€'.repeat(5461) + 'a' })])).toEqual({ renderable: true });
  });

  it('a present non-string code refuses as unrenderable-args / over-budget', () => {
    for (const value of [42, null, undefined]) {
      expect(renderabilityOf([step({ code: value })])).toEqual({
        renderable: false,
        reason: 'unrenderable-args',
        cause: 'over-budget',
      });
    }
    expect(renderabilityOf([step({})])).toEqual({ renderable: true });
  });

  it('a payload-bearing step is one owning text OR code, and a SECOND payload-bearing step refuses second-payload', () => {
    expect(renderabilityOf([step({ text: 'hello' }), step({ code: 'world' })])).toEqual({
      renderable: false,
      reason: 'unrenderable-args',
      cause: 'second-payload',
    });
    expect(renderabilityOf([step({ code: 'world' }), step({ elementId: 'e1' })])).toEqual({
      renderable: true,
    });
    expect(renderabilityOf([step({ code: 'a' }), step({ code: 'b' })])).toEqual({
      renderable: false,
      reason: 'unrenderable-args',
      cause: 'second-payload',
    });
    expect(renderabilityOf([step({ text: 'hello', code: 'world' })])).toEqual({ renderable: true });
    expect(renderabilityOf([step({ text: 'hello' }), step({ elementId: 'e1' })])).toEqual({
      renderable: true,
    });
  });

  it('PRECEDENCE: over-budget wins over second-payload, including a code over-bound', () => {
    expect(renderabilityOf([step({ text: 'hello' }), step({ code: 'a'.repeat(16_385) })])).toEqual({
      renderable: false,
      reason: 'unrenderable-args',
      cause: 'over-budget',
    });
    expect(renderabilityOf([step({ code: 'a'.repeat(16_385) }), step({ code: 'b' })])).toEqual({
      renderable: false,
      reason: 'unrenderable-args',
      cause: 'over-budget',
    });
  });

  it('the text payload bound and behaviour are unchanged', () => {
    expect(renderOrderRunStepArgs({ text: 'x'.repeat(186) })).toHaveLength(192);
    expect(renderabilityOf([step({ text: 'x'.repeat(186) })])).toEqual({ renderable: true });
    expect(renderabilityOf([step({ text: 'x'.repeat(187) })])).toEqual({
      renderable: false,
      reason: 'unrenderable-args',
      cause: 'over-budget',
    });
    expect(renderOrderRunStepArgs({ text: 'hello' })).toBe('text: hello');
  });

  it('the row is FAILABLE: counting code in the 192 budget or counting characters instead of bytes both read differently', () => {
    // Real reading: a 1000-char code is renderable — `code` is excluded from the
    // 192-painted-char `name: value` budget.
    expect(renderabilityOf([step({ code: 'x'.repeat(1000) })])).toEqual({ renderable: true });
    // Mutation 1: a budget that included the code line would read `over-budget`.
    const codeInBudgetLine = `code: ${'x'.repeat(1000)}`;
    expect(codeInBudgetLine.length).toBeGreaterThan(ORDER_RUN_MAX_STEP_TEXT);
    expect(renderabilityOf([step({ code: 'x'.repeat(1000) })])).not.toEqual({
      renderable: false,
      reason: 'unrenderable-args',
      cause: 'over-budget',
    });

    // Real reading: 'é' x 8200 = 16 400 UTF-8 bytes (8 200 chars) -> over-budget.
    const multiByte = 'é'.repeat(8200);
    expect(multiByte.length).toBe(8_200);
    expect(new TextEncoder().encode(multiByte).length).toBe(16_400);
    expect(renderabilityOf([step({ code: multiByte })])).toEqual({
      renderable: false,
      reason: 'unrenderable-args',
      cause: 'over-budget',
    });
    // Mutation 2: a char-counting mutant (8 200 <= 16 384) would admit it.
    expect(multiByte.length <= ORDER_RUN_MAX_CODE_BYTES).toBe(true);
    expect(renderabilityOf([step({ code: multiByte })])).not.toEqual({ renderable: true });
  });
});
