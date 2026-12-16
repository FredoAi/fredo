/**
 * Spec #3466 ST-2 — the hidden/secret snapshot filter (R-1c / Q-04).
 *
 * | Pin | Property |
 * |---|---|
 * | hidden/secret excluded | a declared entry carrying `hidden: true` or `secret: true` (or both) is absent — with its label/value — from `readAppSnapshot`, the bridge `snapshot()` and `query({ kind: 'components' })` |
 * | unflagged byte-identity | an unflagged entry serializes to EXACTLY `{ref, component, label, value, actions}` with `hidden`/`secret` keys ABSENT (JSON string equality with the pre-change projection) |
 * | null gap | an app source absent still answers `snapshot() === null` (the typed gap is preserved) |
 *
 * Mutation discriminator: drop the `hidden === true` filter, or emit `hidden: false`
 * on unflagged entries ⇒ the exclusion/byte-equality assertions redden.
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { agentBridgeFor } from '../agentBridge';
import {
  readAppSnapshot,
  registerAppAgent,
  type AgentComponent,
  type AgentSurfaceComponent,
} from '../index';

const APP_ID = 'snapshot-filter-fixture';

/** The declared entries: one hidden, one secret, one both, two unflagged. */
const HIDDEN: AgentSurfaceComponent = {
  ref: 'hidden-ref-1',
  component: 'input',
  label: 'Secret token',
  value: 'hunter2',
  actions: ['reveal'],
  hidden: true,
};

const SECRET: AgentSurfaceComponent = {
  ref: 'secret-ref-1',
  component: 'input',
  label: 'API key',
  value: 'sk-live-do-not-read',
  actions: [],
  secret: true,
};

const BOTH: AgentSurfaceComponent = {
  ref: 'both-ref-1',
  component: 'text',
  label: 'Both flagged',
  value: 'hidden-and-secret',
  actions: [],
  hidden: true,
  secret: true,
};

const UNFLAGGED: AgentSurfaceComponent = {
  ref: 'u',
  component: 'button',
  label: 'Save',
  value: 'ok',
  actions: ['save'],
};

const UNFLAGGED_EMPTY: AgentSurfaceComponent = {
  ref: 'u2',
  component: 'application',
  label: 'Status',
  value: '',
  actions: [],
};

const EXPECTED_UNFLAGGED_JSON =
  '{"ref":"u","component":"button","label":"Save","value":"ok","actions":["save"]}';

beforeEach(() => {
  registerAppAgent(APP_ID, {
    components: () => [HIDDEN, SECRET, BOTH, UNFLAGGED, UNFLAGGED_EMPTY],
  });
});

afterEach(() => {
  // The app-agent source registry has no test reset; the fixture app id is
  // unique to this file so no later pin reads it. (Source entries are per-id
  // and last-write-wins.)
});

describe('hidden/secret exclusion (R-1c / Q-04)', () => {
  it('excludes every hidden/secret entry (and its label/value) from readAppSnapshot', () => {
    const snapshot = readAppSnapshot(APP_ID);
    expect(snapshot).not.toBeNull();
    if (snapshot === null) throw new Error('expected a snapshot');
    expect(snapshot.components.map((component) => component.ref)).toEqual(['u', 'u2']);

    const serialized = JSON.stringify(snapshot);
    for (const excluded of [HIDDEN, SECRET, BOTH]) {
      expect(serialized).not.toContain(excluded.ref);
      expect(serialized).not.toContain(excluded.label);
      expect(serialized).not.toContain(excluded.value);
    }
  });

  it('excludes hidden/secret entries from bridge snapshot() and query({kind:"components"})', () => {
    const bridge = agentBridgeFor(APP_ID);

    const snapshot = bridge.snapshot();
    expect(snapshot).not.toBeNull();
    if (snapshot === null) throw new Error('expected a snapshot');
    expect(snapshot.components.map((component) => component.ref)).toEqual(['u', 'u2']);
    expect(JSON.stringify(snapshot)).not.toContain('Secret token');
    expect(JSON.stringify(snapshot)).not.toContain('hunter2');
    expect(JSON.stringify(snapshot)).not.toContain('sk-live-do-not-read');

    const queryResult = bridge.query({ kind: 'components' });
    expect(queryResult.ok).toBe(true);
    if (!queryResult.ok || queryResult.kind !== 'components') {
      throw new Error('expected components');
    }
    expect(queryResult.components.map((component) => component.ref)).toEqual(['u', 'u2']);
    expect(queryResult.components).toEqual(snapshot.components);
    const serialized = JSON.stringify(queryResult.components);
    for (const excluded of [HIDDEN, SECRET, BOTH]) {
      expect(serialized).not.toContain(excluded.ref);
      expect(serialized).not.toContain(excluded.label);
      expect(serialized).not.toContain(excluded.value);
    }
  });

  it('an entry without the flag serializes BYTE-IDENTICALLY to the pre-change projection (keys absent)', () => {
    const snapshot = readAppSnapshot(APP_ID);
    if (snapshot === null) throw new Error('expected a snapshot');
    const unflagged = snapshot.components.find((component) => component.ref === 'u');
    expect(unflagged).toBeDefined();
    if (unflagged === undefined) throw new Error('expected the unflagged entry');

    // Exact key set and order: ref, component, label, value, actions — nothing else.
    expect(Object.keys(unflagged)).toEqual(['ref', 'component', 'label', 'value', 'actions']);
    expect(JSON.stringify(unflagged)).toBe(EXPECTED_UNFLAGGED_JSON);
    expect(Object.prototype.hasOwnProperty.call(unflagged, 'hidden')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(unflagged, 'secret')).toBe(false);

    // The unflagged entry with empty actions keeps its exact shape too.
    const emptyActions = snapshot.components.find((component) => component.ref === 'u2');
    expect(JSON.stringify(emptyActions)).toBe(
      '{"ref":"u2","component":"application","label":"Status","value":"","actions":[]}',
    );
    // The bridge projection is the same projection (not a second one).
    expect(JSON.stringify(agentBridgeFor(APP_ID).query({ kind: 'components' }))).toContain(
      EXPECTED_UNFLAGGED_JSON,
    );
  });

  it('preserves the null gap for an app with no source', () => {
    const bridge = agentBridgeFor('snapshot-filter-unregistered');
    expect(bridge.snapshot()).toBeNull();
    expect(bridge.query({ kind: 'components' })).toEqual({
      ok: true,
      kind: 'components',
      components: [],
    });
  });

  it('mutation control: emitting hidden:false on an unflagged entry reads differently', () => {
    const snapshot = readAppSnapshot(APP_ID);
    if (snapshot === null) throw new Error('expected a snapshot');
    const unflagged: AgentComponent | undefined = snapshot.components.find(
      (component) => component.ref === 'u',
    );
    if (unflagged === undefined) throw new Error('expected the unflagged entry');
    const mutant = { ...unflagged, hidden: false };
    // The byte-identity pin fails on the mutant, so the pin discriminates.
    expect(JSON.stringify(mutant)).not.toBe(EXPECTED_UNFLAGGED_JSON);
  });
});
