/**
 * Spec #3293 ST-2 — the per-webview MIRROR of the host-owned companion binding
 * (AC-3's read side, R-3.1/R-3.2).
 *
 * What is asserted, and why each half is non-vacuous:
 *
 *   1. `hydrateCompanionBinding(next)` then `readCompanionBinding()` returns it —
 *      the mount-seed / broadcast adoption path;
 *   2. `subscribeCompanionBinding(fn)` notifies on EACH real hydration, and the
 *      unsubscribe stops it — so a consumer re-renders on the host's event and never
 *      on its own read;
 *   3. `hydrateCompanionBinding(null)` clears and notifies (the loss path's mirror
 *      clear) — an explicit `null` is a VALUE, not an absent key;
 *   4. `resetCompanionBindingForTests()` empties the mirror;
 *   5. the exported surface is EXACTLY the four documented functions — there is NO
 *      product write path in this module (a submit, a badge or an announcement can
 *      never clear or re-derive the binding).
 *
 * The fixture SUPPLIES what production must supply (G-525): the host's
 * `companion-binding:changed` event and the mount-time `companion_binding_get`
 * hydration. A green here is never proof the wire is connected — the live rows
 * read the host record.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

import * as store from '../companionBindingStore';
import {
  hydrateCompanionBinding,
  readCompanionBinding,
  resetCompanionBindingForTests,
  subscribeCompanionBinding,
} from '../companionBindingStore';

const WIREFRAME = Object.freeze({ appId: 'wireframe', hostingId: 'app-wireframe' });
const MONITOR = Object.freeze({ appId: 'mission-monitor', hostingId: 'app-mission-monitor' });

afterEach(() => {
  resetCompanionBindingForTests();
});

describe('#3293 ST-2 — companionBindingStore (the per-webview mirror)', () => {
  it('starts with no binding (nothing is claimed before hydration)', () => {
    expect(readCompanionBinding()).toBeNull();
  });

  it('hydrate then read returns the binding, with its whole address', () => {
    hydrateCompanionBinding(WIREFRAME);
    const binding = readCompanionBinding();
    expect(binding).toEqual({ appId: 'wireframe', hostingId: 'app-wireframe' });
    // The address is read as a WHOLE: the window/instance travels with the app id.
    expect(binding?.hostingId).toBe('app-wireframe');
  });

  it('notifies each subscriber once per real hydration', () => {
    const listener = vi.fn();
    const unsubscribe = subscribeCompanionBinding(listener);

    hydrateCompanionBinding(WIREFRAME);
    expect(listener).toHaveBeenCalledTimes(1);

    hydrateCompanionBinding(MONITOR);
    expect(listener).toHaveBeenCalledTimes(2);

    // A repeated IDENTICAL hydration is a no-op (no flap).
    hydrateCompanionBinding(MONITOR);
    expect(listener).toHaveBeenCalledTimes(2);

    unsubscribe();
    hydrateCompanionBinding(WIREFRAME);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('hydrate(null) clears the mirror and notifies', () => {
    const listener = vi.fn();
    subscribeCompanionBinding(listener);
    hydrateCompanionBinding(WIREFRAME);
    expect(readCompanionBinding()).not.toBeNull();

    hydrateCompanionBinding(null);
    expect(readCompanionBinding()).toBeNull();
    expect(listener).toHaveBeenCalledTimes(2);

    // Clearing an already-empty mirror notifies nobody.
    hydrateCompanionBinding(null);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('fails CLOSED on a malformed binding (never a half address)', () => {
    hydrateCompanionBinding({ appId: 'wireframe' } as never);
    expect(readCompanionBinding()).toBeNull();

    hydrateCompanionBinding({ appId: 'wireframe', hostingId: 7 } as never);
    expect(readCompanionBinding()).toBeNull();
  });

  it('resetCompanionBindingForTests empties the mirror', () => {
    hydrateCompanionBinding(WIREFRAME);
    resetCompanionBindingForTests();
    expect(readCompanionBinding()).toBeNull();
  });

  it('the exported surface is exactly the four read/hydration functions (no write path)', () => {
    expect(Object.keys(store).sort()).toEqual([
      'COMPANION_BINDING_CHANGED_EVENT',
      'COMPANION_BINDING_LOST_EVENT',
      'hydrateCompanionBinding',
      'readCompanionBinding',
      'resetCompanionBindingForTests',
      'subscribeCompanionBinding',
    ]);
    // The two event names are the host contract's literals, byte-for-byte.
    expect(store.COMPANION_BINDING_CHANGED_EVENT).toBe('companion-binding:changed');
    expect(store.COMPANION_BINDING_LOST_EVENT).toBe('companion-binding:lost');
    // No setter/clear/write export exists: the only writer is `hydrate*`, and it is
    // named for the host event it adopts.
    expect(Object.keys(store).some((key) => /^(set|clear|write|bind|teleport)/.test(key))).toBe(false);
  });
});
