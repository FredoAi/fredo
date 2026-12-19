/**
 * ZoneLayoutStore tests (Spec #2980 ST-1).
 *
 * Pins the module-scoped store mechanics every later capsule consumes: stable
 * snapshot ref + `useSyncExternalStore` notify, configuration actions
 * (enable/active/save/delete/gap/chord), the zero-zone reject (R-2.4), the
 * assignment + transient drag actions (R-3.1/R-3.2/R-3.4), debounced +
 * gesture-suppressed persistence (R-1.2), once-only dirty-guarded hydration with
 * a tolerant v1 parse that keeps unknown windowIds and drops zero-zone layouts
 * (R-4.1/R-4.4) plus the legacy-key purge, and the boot reopen (R-4.2).
 *
 * `settingsService` is mocked at the same seam as the sibling store tests so the
 * suite stays host-agnostic and deterministic.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

import {
  assignWindowToZone,
  beginZoneDrag,
  cancelZoneDrag,
  clearWindowZone,
  deleteZoneLayout,
  endZoneDrag,
  getZoneLayoutHydrationFailure,
  getZoneLayoutSnapshot,
  getZoneLayoutWriteState,
  hydrateZoneLayout,
  reopenZonedWindows,
  resetZoneLayoutDefaults,
  resetZoneLayoutStoreForTests,
  saveZoneLayout,
  setActiveZoneLayout,
  setZoneChord,
  setZoneGap,
  setZoneLayoutEnabled,
  setZoneLayoutWorkspace,
  subscribeZoneLayout,
  subscribeZoneLayoutWriteState,
  updateZoneDragPointer,
  useZoneLayout,
  useZoneLayoutWriteState,
} from '../zoneLayoutStore';
import { SETTINGS_WRITE_FAIL_GLOBAL } from '../../../applications/settings/useSettingsWrite';
import {
  getWindowSnapshot,
  openWindow,
  resetWindowStoreForTests,
} from '../windowStore';
import {
  buildTemplateZones,
  LEGACY_WORKSPACE_LAYOUT_KEY,
  ZONE_LAYOUT_KEY,
  type ZoneLayout,
} from '../zoneLayout';

vi.mock('../../../applications/settings', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../applications/settings')>();
  return {
    ...actual,
    settingsService: {
      get: vi.fn(),
      set: vi.fn().mockResolvedValue(undefined),
      remove: vi.fn().mockResolvedValue(undefined),
    },
  };
});

import { settingsService } from '../../../applications/settings';

const getMock = settingsService.get as unknown as ReturnType<typeof vi.fn>;
const setMock = settingsService.set as unknown as ReturnType<typeof vi.fn>;
const removeMock = settingsService.remove as unknown as ReturnType<typeof vi.fn>;

/** The raw string the mocked `settingsService.get` deserializes. */
let raw: string | null = null;

/**
 * When non-null, the mocked `settingsService.get` reports a host read failure
 * through its 4th (channel) argument and returns the default — the #3496 ST3-3
 * failure seam.
 */
let readFailure: string | null = null;

function columnsLayout(id = 'l1'): ZoneLayout {
  return { id, name: 'Work', template: 'columns', zones: buildTemplateZones('columns') };
}

function seedActiveLayout(): ZoneLayout {
  setZoneLayoutEnabled(true);
  const layout = saveZoneLayout(columnsLayout());
  setActiveZoneLayout(layout.id);
  return layout;
}

function openFeature(id: string): void {
  openWindow({
    id,
    title: id.toUpperCase(),
    icon: null,
    component: null,
    canClose: true,
    canMaximize: true,
    canMinimize: true,
  });
}

function persistedPayload(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    version: 1,
    enabled: true,
    activeLayoutId: 'l1',
    layouts: [columnsLayout()],
    gap: 8,
    chord: 'alt',
    assignments: [],
    ...overrides,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  resetWindowStoreForTests();
  resetZoneLayoutStoreForTests();
  setZoneLayoutWorkspace({ left: 0, top: 0, width: 1000, height: 800 });
  raw = null;
  readFailure = null;
  delete (window as unknown as Record<string, unknown>)[SETTINGS_WRITE_FAIL_GLOBAL];
  getMock.mockImplementation(
    async (
      _key: string,
      def: unknown,
      deserialize?: (value: string) => unknown,
      onHostReadFailure?: (detail: string) => void,
    ) => {
      if (readFailure !== null) {
        onHostReadFailure?.(readFailure);
        return def;
      }
      if (raw === null) return def;
      return deserialize ? deserialize(raw) : raw;
    },
  );
  setMock.mockResolvedValue({ ok: true });
  removeMock.mockResolvedValue(undefined);
});

afterEach(() => {
  resetWindowStoreForTests();
  resetZoneLayoutStoreForTests();
  delete (window as unknown as Record<string, unknown>)[SETTINGS_WRITE_FAIL_GLOBAL];
  vi.useRealTimers();
});

describe('zoneLayoutStore — snapshot', () => {
  it('starts on the clean default and keeps a stable reference until a mutation', () => {
    const snap = getZoneLayoutSnapshot();
    expect(snap).toEqual({
      enabled: false,
      activeLayoutId: null,
      layouts: [],
      gap: 8,
      chord: 'alt',
      assignments: [],
      dragActive: false,
      dragWindowId: null,
      hoveredZoneId: null,
    });
    expect(getZoneLayoutSnapshot()).toBe(snap);
  });

  it('notifies subscribers once per mutation and stops after unsubscribe', () => {
    const listener = vi.fn();
    const unsubscribe = subscribeZoneLayout(listener);
    const before = getZoneLayoutSnapshot();
    setZoneLayoutEnabled(true);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(getZoneLayoutSnapshot()).not.toBe(before);
    unsubscribe();
    setZoneLayoutEnabled(false);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('re-renders useZoneLayout() consumers on a real mutation', () => {
    const { result } = renderHook(() => useZoneLayout());
    expect(result.current.enabled).toBe(false);
    act(() => {
      setZoneLayoutEnabled(true);
    });
    expect(result.current.enabled).toBe(true);
  });
});

describe('zoneLayoutStore — save / active / delete (R-2.2/R-2.3/R-2.4/R-2.5)', () => {
  it('upserts by id and keeps layout names unique', () => {
    saveZoneLayout(columnsLayout('a'));
    const second = saveZoneLayout({ ...columnsLayout('b'), name: 'Work' });
    expect(second.name).toBe('Work (2)');

    const updated = saveZoneLayout({
      id: 'a',
      name: 'Work',
      template: 'grid',
      zones: buildTemplateZones('grid'),
    });
    expect(updated.name).toBe('Work');
    const layouts = getZoneLayoutSnapshot().layouts;
    expect(layouts.map((layout) => layout.id)).toEqual(['a', 'b']);
    expect(layouts.find((layout) => layout.id === 'a')?.zones).toHaveLength(4);
  });

  it('refuses to assign a zero-zone layout and ignores an unknown id (R-2.4)', () => {
    saveZoneLayout({ id: 'empty', name: 'Empty', template: 'custom', zones: [] });
    expect(() => setActiveZoneLayout('empty')).not.toThrow();
    expect(getZoneLayoutSnapshot().activeLayoutId).toBeNull();

    expect(() => setActiveZoneLayout('missing')).not.toThrow();
    expect(getZoneLayoutSnapshot().activeLayoutId).toBeNull();
  });

  it('assigns a valid layout, then clears the active pointer when a zero-zone edit lands (R-2.5)', () => {
    seedActiveLayout();
    expect(getZoneLayoutSnapshot().activeLayoutId).toBe('l1');

    saveZoneLayout({ id: 'l1', name: 'Work', template: 'custom', zones: [] });
    expect(getZoneLayoutSnapshot().activeLayoutId).toBeNull();
  });

  it('deletes a layout, clearing the active pointer and dependent assignments', () => {
    seedActiveLayout();
    assignWindowToZone('terminal', 'zone-0');

    deleteZoneLayout('l1');

    const snap = getZoneLayoutSnapshot();
    expect(snap.layouts).toEqual([]);
    expect(snap.activeLayoutId).toBeNull();
    expect(snap.assignments).toEqual([]);
    // Unknown id is a no-op.
    expect(() => deleteZoneLayout('nope')).not.toThrow();
  });
});

describe('zoneLayoutStore — assignments (R-3.2)', () => {
  it('assigns, replaces and clears a window assignment', () => {
    seedActiveLayout();

    assignWindowToZone('terminal', 'zone-0');
    expect(getZoneLayoutSnapshot().assignments).toEqual([
      { windowId: 'terminal', layoutId: 'l1', zoneId: 'zone-0' },
    ]);

    assignWindowToZone('terminal', 'zone-1');
    expect(getZoneLayoutSnapshot().assignments).toEqual([
      { windowId: 'terminal', layoutId: 'l1', zoneId: 'zone-1' },
    ]);

    assignWindowToZone('terminal', 'no-such-zone');
    expect(getZoneLayoutSnapshot().assignments).toHaveLength(1);

    clearWindowZone('terminal');
    expect(getZoneLayoutSnapshot().assignments).toEqual([]);
    // No-op when there is nothing to clear.
    expect(() => clearWindowZone('terminal')).not.toThrow();
  });

  it('ignores an assignment when no layout is active', () => {
    assignWindowToZone('terminal', 'zone-0');
    expect(getZoneLayoutSnapshot().assignments).toEqual([]);
  });
});

describe('zoneLayoutStore — gap / chord (AC1)', () => {
  it('clamps the gap', () => {
    setZoneGap(100);
    expect(getZoneLayoutSnapshot().gap).toBe(32);
    setZoneGap(-4);
    expect(getZoneLayoutSnapshot().gap).toBe(0);
    setZoneGap(16);
    expect(getZoneLayoutSnapshot().gap).toBe(16);
  });

  it('accepts a known chord and ignores an unknown one', () => {
    setZoneChord('primary+alt');
    expect(getZoneLayoutSnapshot().chord).toBe('primary+alt');
    setZoneChord('bogus' as never);
    expect(getZoneLayoutSnapshot().chord).toBe('primary+alt');
  });
});

describe('zoneLayoutStore — drag gesture (R-3.1/R-3.2/R-3.4)', () => {
  it('tracks the hovered zone and commits the assignment on release', () => {
    seedActiveLayout();

    beginZoneDrag('terminal');
    expect(getZoneLayoutSnapshot().dragActive).toBe(true);
    expect(getZoneLayoutSnapshot().dragWindowId).toBe('terminal');

    updateZoneDragPointer(250, 400);
    expect(getZoneLayoutSnapshot().hoveredZoneId).toBe('zone-0');
    updateZoneDragPointer(750, 400);
    expect(getZoneLayoutSnapshot().hoveredZoneId).toBe('zone-1');

    endZoneDrag(true);
    expect(getZoneLayoutSnapshot().dragActive).toBe(false);
    expect(getZoneLayoutSnapshot().dragWindowId).toBeNull();
    expect(getZoneLayoutSnapshot().hoveredZoneId).toBeNull();
    expect(getZoneLayoutSnapshot().assignments).toEqual([
      { windowId: 'terminal', layoutId: 'l1', zoneId: 'zone-1' },
    ]);
  });

  it('un-maximizes the target on a successful commit (R-3.2)', () => {
    seedActiveLayout();
    openFeature('terminal'); // isMaximized omitted ⇒ full-bleed default
    expect(getWindowSnapshot().find((w) => w.id === 'terminal')?.isMaximized).toBe(true);

    beginZoneDrag('terminal');
    updateZoneDragPointer(250, 400);
    endZoneDrag(true);

    expect(getZoneLayoutSnapshot().assignments).toEqual([
      { windowId: 'terminal', layoutId: 'l1', zoneId: 'zone-0' },
    ]);
    expect(getWindowSnapshot().find((w) => w.id === 'terminal')?.isMaximized).toBe(false);
  });

  it('does not un-maximize on a gap release or a cancel (R-3.4)', () => {
    seedActiveLayout();
    openFeature('terminal');

    // Gap release: a commit is requested but no zone is under the pointer.
    beginZoneDrag('terminal');
    updateZoneDragPointer(500, 400);
    expect(getZoneLayoutSnapshot().hoveredZoneId).toBeNull();
    endZoneDrag(true);
    expect(getWindowSnapshot().find((w) => w.id === 'terminal')?.isMaximized).toBe(true);

    // Cancel: a hovered zone is discarded without committing.
    beginZoneDrag('terminal');
    updateZoneDragPointer(250, 400);
    endZoneDrag(false);
    expect(getWindowSnapshot().find((w) => w.id === 'terminal')?.isMaximized).toBe(true);
    expect(getZoneLayoutSnapshot().assignments).toEqual([]);
  });

  it('leaves the assignment unchanged when released over a gap', () => {
    seedActiveLayout();

    beginZoneDrag('terminal');
    updateZoneDragPointer(500, 400);
    expect(getZoneLayoutSnapshot().hoveredZoneId).toBeNull();

    endZoneDrag(true);
    expect(getZoneLayoutSnapshot().assignments).toEqual([]);
  });

  it('cancels a drag without assigning (Escape, R-3.4)', () => {
    seedActiveLayout();

    beginZoneDrag('terminal');
    updateZoneDragPointer(250, 400);
    cancelZoneDrag();

    expect(getZoneLayoutSnapshot().dragActive).toBe(false);
    expect(getZoneLayoutSnapshot().hoveredZoneId).toBeNull();
    expect(getZoneLayoutSnapshot().assignments).toEqual([]);
  });

  it('reports no hovered zone while layout management is disabled (R-3.3)', () => {
    saveZoneLayout(columnsLayout());
    setActiveZoneLayout('l1');
    // enabled stays false.
    beginZoneDrag('terminal');
    updateZoneDragPointer(250, 400);
    expect(getZoneLayoutSnapshot().hoveredZoneId).toBeNull();
  });
});

describe('zoneLayoutStore — persistence (R-1.2)', () => {
  it('writes once after the debounce with the versioned payload', async () => {
    vi.useFakeTimers();
    setZoneLayoutEnabled(true);
    expect(setMock).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(149);
    expect(setMock).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    expect(setMock).toHaveBeenCalledTimes(1);
    const [key, value] = setMock.mock.calls[0];
    expect(key).toBe(ZONE_LAYOUT_KEY);
    expect(JSON.parse(value as string)).toEqual({
      version: 1,
      enabled: true,
      activeLayoutId: null,
      layouts: [],
      gap: 8,
      chord: 'alt',
      assignments: [],
    });
  });

  it('never persists mid-drag and flushes the pending config on drag end', async () => {
    vi.useFakeTimers();
    setZoneLayoutEnabled(true); // schedules a write...
    beginZoneDrag('terminal'); // ...which entering the gesture cancels (R17)

    await vi.advanceTimersByTimeAsync(1000);
    expect(setMock).not.toHaveBeenCalled();

    endZoneDrag(false);
    await vi.advanceTimersByTimeAsync(150);
    expect(setMock).toHaveBeenCalledTimes(1);
    expect(JSON.parse(setMock.mock.calls[0][1] as string).enabled).toBe(true);
  });

  it('is best-effort — a rejected write never throws and keeps the config', async () => {
    vi.useFakeTimers();
    setMock.mockRejectedValue(new Error('disk full'));
    setZoneLayoutEnabled(true);
    await vi.advanceTimersByTimeAsync(200);
    expect(setMock).toHaveBeenCalledTimes(1);
    expect(getZoneLayoutSnapshot().enabled).toBe(true);
  });

  it('is best-effort — a synchronous write throw never reaches the caller', async () => {
    vi.useFakeTimers();
    setMock.mockImplementation(() => {
      throw new Error('sync boom');
    });
    setZoneLayoutEnabled(true);
    await vi.advanceTimersByTimeAsync(200);
    expect(setMock).toHaveBeenCalledTimes(1);
    expect(getZoneLayoutSnapshot().enabled).toBe(true);
    // The synchronous throw settles the observed state as an error, never escapes.
    expect(getZoneLayoutWriteState()).toEqual({
      status: 'error',
      result: { ok: false, error: 'sync boom' },
    });
  });
});

describe('zoneLayoutStore — observed write state (AC3 / R-3.1)', () => {
  it('reads idle with a null result at rest', () => {
    expect(getZoneLayoutWriteState()).toEqual({ status: 'idle', result: null });
  });

  it('moves to saving when a write is scheduled, then saved { ok: true } after the debounced write resolves', async () => {
    vi.useFakeTimers();
    setZoneLayoutEnabled(true);
    expect(getZoneLayoutWriteState()).toEqual({ status: 'saving', result: null });
    expect(setMock).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(149);
    expect(getZoneLayoutWriteState().status).toBe('saving');
    await vi.advanceTimersByTimeAsync(1);
    expect(setMock).toHaveBeenCalledTimes(1);
    expect(getZoneLayoutWriteState()).toEqual({ status: 'saved', result: { ok: true } });
  });

  it('settles error with the { ok: false, error } result verbatim', async () => {
    vi.useFakeTimers();
    setMock.mockResolvedValue({ ok: false, error: 'disk full' });
    setZoneLayoutEnabled(true);
    await vi.advanceTimersByTimeAsync(150);
    expect(getZoneLayoutWriteState()).toEqual({
      status: 'error',
      result: { ok: false, error: 'disk full' },
    });
  });

  it('honours the SETTINGS_WRITE_FAIL_GLOBAL lever per write and recovers after it clears', async () => {
    vi.useFakeTimers();
    const w = window as unknown as Record<string, unknown>;
    w[SETTINGS_WRITE_FAIL_GLOBAL] = 'disk full';
    setZoneLayoutEnabled(true);
    await vi.advanceTimersByTimeAsync(150);
    expect(setMock).not.toHaveBeenCalled();
    expect(getZoneLayoutWriteState()).toEqual({
      status: 'error',
      result: { ok: false, error: 'disk full' },
    });

    delete w[SETTINGS_WRITE_FAIL_GLOBAL];
    setZoneLayoutEnabled(false);
    expect(getZoneLayoutWriteState()).toEqual({ status: 'saving', result: null });
    await vi.advanceTimersByTimeAsync(150);
    expect(setMock).toHaveBeenCalledTimes(1);
    expect(getZoneLayoutWriteState()).toEqual({ status: 'saved', result: { ok: true } });
  });

  it('ignores an empty-string lever (inert — the normal write runs)', async () => {
    vi.useFakeTimers();
    (window as unknown as Record<string, unknown>)[SETTINGS_WRITE_FAIL_GLOBAL] = '';
    setZoneLayoutEnabled(true);
    await vi.advanceTimersByTimeAsync(150);
    expect(setMock).toHaveBeenCalledTimes(1);
    expect(getZoneLayoutWriteState()).toEqual({ status: 'saved', result: { ok: true } });
  });

  it('settles only the latest scheduled write — a stale in-flight result is ignored', async () => {
    vi.useFakeTimers();
    let resolveFirst: ((value: unknown) => void) | null = null;
    setMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveFirst = resolve;
        }),
    );
    setZoneLayoutEnabled(true);
    await vi.advanceTimersByTimeAsync(150);
    expect(setMock).toHaveBeenCalledTimes(1);
    expect(getZoneLayoutWriteState().status).toBe('saving');

    // A newer mutation schedules a second write (attempt 2) while attempt 1 is in flight.
    setZoneLayoutEnabled(false);
    expect(getZoneLayoutWriteState()).toEqual({ status: 'saving', result: null });
    resolveFirst?.({ ok: false, error: 'stale failure' });
    await Promise.resolve();
    await Promise.resolve();
    // The stale failure must NOT settle the newer attempt.
    expect(getZoneLayoutWriteState()).toEqual({ status: 'saving', result: null });

    await vi.advanceTimersByTimeAsync(150);
    expect(getZoneLayoutWriteState()).toEqual({ status: 'saved', result: { ok: true } });
  });

  it('does not move to saving for a drag-suppressed persistence; scheduling on drag end does', async () => {
    vi.useFakeTimers();
    beginZoneDrag('terminal');
    setZoneLayoutEnabled(true);
    expect(getZoneLayoutWriteState()).toEqual({ status: 'idle', result: null });
    await vi.advanceTimersByTimeAsync(1000);
    expect(setMock).not.toHaveBeenCalled();

    endZoneDrag(false);
    expect(getZoneLayoutWriteState()).toEqual({ status: 'saving', result: null });
    await vi.advanceTimersByTimeAsync(150);
    expect(setMock).toHaveBeenCalledTimes(1);
    expect(getZoneLayoutWriteState()).toEqual({ status: 'saved', result: { ok: true } });
  });

  it('notifies write-state subscribers and the useZoneLayoutWriteState hook', () => {
    const seen: string[] = [];
    const unsubscribe = subscribeZoneLayoutWriteState(() =>
      seen.push(getZoneLayoutWriteState().status),
    );
    const { result } = renderHook(() => useZoneLayoutWriteState());
    expect(result.current).toEqual({ status: 'idle', result: null });
    act(() => {
      setZoneLayoutEnabled(true);
    });
    expect(result.current).toEqual({ status: 'saving', result: null });
    unsubscribe();
    expect(seen).toEqual(['saving']);
  });

  it('resetZoneLayoutDefaults commits all four defaults in ONE write and preserves layouts/assignments', async () => {
    vi.useFakeTimers();
    const layout = seedActiveLayout();
    assignWindowToZone('terminal', layout.zones[0].id);
    setZoneGap(20);
    setZoneChord('primary');
    await vi.advanceTimersByTimeAsync(150);
    setMock.mockClear();

    resetZoneLayoutDefaults();
    expect(getZoneLayoutSnapshot()).toMatchObject({
      enabled: false,
      activeLayoutId: null,
      gap: 8,
      chord: 'alt',
    });
    expect(getZoneLayoutSnapshot().layouts.map((entry) => entry.id)).toEqual(['l1']);
    expect(getZoneLayoutSnapshot().assignments).toEqual([
      { windowId: 'terminal', layoutId: 'l1', zoneId: layout.zones[0].id },
    ]);
    await vi.advanceTimersByTimeAsync(150);
    expect(setMock).toHaveBeenCalledTimes(1);
    const [key, value] = setMock.mock.calls[0];
    expect(key).toBe(ZONE_LAYOUT_KEY);
    expect(JSON.parse(value as string)).toMatchObject({
      enabled: false,
      activeLayoutId: null,
      gap: 8,
      chord: 'alt',
    });
  });

  it('resetZoneLayoutDefaults is a no-op at the defaults — no write, no status change', async () => {
    vi.useFakeTimers();
    resetZoneLayoutDefaults();
    expect(getZoneLayoutWriteState()).toEqual({ status: 'idle', result: null });
    await vi.advanceTimersByTimeAsync(300);
    expect(setMock).not.toHaveBeenCalled();
    expect(getZoneLayoutSnapshot()).toMatchObject({
      enabled: false,
      activeLayoutId: null,
      gap: 8,
      chord: 'alt',
    });
  });
});

describe('zoneLayoutStore — hydration (R-4.1/R-4.4)', () => {
  it('re-applies the persisted document exactly once and purges the legacy key', async () => {
    raw = persistedPayload({
      gap: 16,
      chord: 'primary+alt',
      assignments: [{ windowId: 'terminal', layoutId: 'l1', zoneId: 'zone-0' }],
    });

    await hydrateZoneLayout();
    const snap = getZoneLayoutSnapshot();
    expect(snap.enabled).toBe(true);
    expect(snap.activeLayoutId).toBe('l1');
    expect(snap.gap).toBe(16);
    expect(snap.chord).toBe('primary+alt');
    expect(snap.layouts.map((layout) => layout.id)).toEqual(['l1']);
    expect(snap.assignments).toEqual([
      { windowId: 'terminal', layoutId: 'l1', zoneId: 'zone-0' },
    ]);
    expect(removeMock).toHaveBeenCalledWith(LEGACY_WORKSPACE_LAYOUT_KEY);

    await hydrateZoneLayout();
    expect(getMock).toHaveBeenCalledTimes(1); // once-only across consumers
  });

  it('keeps an assignment to an unknown/closed window (degraded render, R-4.4)', async () => {
    raw = persistedPayload({
      assignments: [{ windowId: 'ghost-app', layoutId: 'l1', zoneId: 'zone-0' }],
    });

    await hydrateZoneLayout();
    expect(getZoneLayoutSnapshot().assignments).toEqual([
      { windowId: 'ghost-app', layoutId: 'l1', zoneId: 'zone-0' },
    ]);
  });

  it('drops a zero-zone layout and never leaves the active pointer on it', async () => {
    raw = persistedPayload({
      activeLayoutId: 'empty',
      layouts: [
        { id: 'empty', name: 'Empty', template: 'custom', zones: [] },
        columnsLayout('good'),
      ],
    });

    await hydrateZoneLayout();
    expect(getZoneLayoutSnapshot().layouts.map((layout) => layout.id)).toEqual(['good']);
    expect(getZoneLayoutSnapshot().activeLayoutId).toBeNull();
  });

  it('degrades an unknown schema version to the clean default (R-4.4)', async () => {
    raw = persistedPayload({ version: 2, enabled: true });

    await hydrateZoneLayout();
    expect(getZoneLayoutSnapshot()).toMatchObject({
      enabled: false,
      activeLayoutId: null,
      layouts: [],
      gap: 8,
      chord: 'alt',
      assignments: [],
    });
  });

  it('degrades a corrupt payload to the clean default without throwing', async () => {
    raw = '{ not valid json';

    await expect(hydrateZoneLayout()).resolves.toBeUndefined();
    expect(getZoneLayoutSnapshot().layouts).toEqual([]);
    expect(getZoneLayoutSnapshot().activeLayoutId).toBeNull();
  });

  it('never clobbers an in-flight user write with a late hydration (dirty guard)', async () => {
    raw = persistedPayload({ gap: 30 });

    const hydration = hydrateZoneLayout();
    setZoneGap(20); // user acts first → store is dirty
    await hydration;

    const snap = getZoneLayoutSnapshot();
    expect(snap.gap).toBe(20);
    expect(snap.enabled).toBe(false);
    expect(snap.layouts).toEqual([]);
  });

  it('never writes back while hydrating', async () => {
    vi.useFakeTimers();
    raw = persistedPayload();

    await hydrateZoneLayout();
    await vi.advanceTimersByTimeAsync(500);
    expect(setMock).not.toHaveBeenCalled();
  });
});

describe('zoneLayoutStore — hydration read failure (L1.7 seam, Spec #3496 ST3-3)', () => {
  it('records the failure through the read channel, still resolves, and stays on the clean default', async () => {
    readFailure = 'layout read failed';

    await expect(hydrateZoneLayout()).resolves.toBeUndefined();
    expect(getZoneLayoutHydrationFailure()).toBe('layout read failed');
    // Never a silent half-apply: a failed read leaves the clean default.
    expect(getZoneLayoutSnapshot()).toMatchObject({
      enabled: false,
      activeLayoutId: null,
      layouts: [],
    });
  });

  it('leaves a FAILED attempt retryable while a SUCCESSFUL one keeps the once-only guard', async () => {
    // FAILED attempt → retryable: the second call actually re-reads (getMock 2x).
    readFailure = 'layout read failed';
    await hydrateZoneLayout();
    expect(getMock).toHaveBeenCalledTimes(1);
    expect(getZoneLayoutHydrationFailure()).toBe('layout read failed');

    readFailure = null;
    raw = persistedPayload({ gap: 16 });
    await hydrateZoneLayout();
    expect(getMock).toHaveBeenCalledTimes(2);
    // The successful retry clears the recorded failure and applies the document.
    expect(getZoneLayoutHydrationFailure()).toBeNull();
    expect(getZoneLayoutSnapshot().gap).toBe(16);

    // SUCCESSFUL attempt → the once-only guard is restored (no third read).
    await hydrateZoneLayout();
    expect(getMock).toHaveBeenCalledTimes(2);
  });

  it('treats a rejected read as a failure: records it, resolves, and stays retryable', async () => {
    getMock.mockRejectedValueOnce(new Error('host boom'));

    await expect(hydrateZoneLayout()).resolves.toBeUndefined();
    expect(getZoneLayoutHydrationFailure()).toBe('host boom');

    raw = persistedPayload({ gap: 12 });
    await hydrateZoneLayout();
    expect(getZoneLayoutHydrationFailure()).toBeNull();
    expect(getZoneLayoutSnapshot().gap).toBe(12);
  });

  it('keeps the corrupt/unknown-payload degrade a clean DEFAULT with NO recorded failure', async () => {
    raw = '{ not valid json';

    await hydrateZoneLayout();
    expect(getZoneLayoutHydrationFailure()).toBeNull();
    expect(getZoneLayoutSnapshot().layouts).toEqual([]);

    raw = persistedPayload({ version: 2 });
    await hydrateZoneLayout();
    // The SUCCESSFUL first attempt kept the once-only guard, so this did not re-read.
    expect(getZoneLayoutHydrationFailure()).toBeNull();
  });

  it('never lets a failed retry clobber a user write (dirty guard stays authoritative)', async () => {
    readFailure = 'layout read failed';
    raw = persistedPayload({ gap: 30 });

    const hydration = hydrateZoneLayout();
    setZoneGap(20); // user acts first → store is dirty
    await hydration;

    // The failed read left the user's own value untouched.
    expect(getZoneLayoutSnapshot().gap).toBe(20);
    expect(getZoneLayoutHydrationFailure()).toBe('layout read failed');
  });

  it('clear the record at the START of each attempt — a fresh attempt reports null until it fails', async () => {
    readFailure = 'first failure';
    await hydrateZoneLayout();
    expect(getZoneLayoutHydrationFailure()).toBe('first failure');

    // A retry that fails AGAIN with a different detail records the NEW detail.
    readFailure = 'second failure';
    await hydrateZoneLayout();
    expect(getZoneLayoutHydrationFailure()).toBe('second failure');
  });
});

describe('zoneLayoutStore — reopenZonedWindows (R-4.2)', () => {
  const features = [{ id: 'terminal' }, { id: 'mission-monitor' }];

  it('reopens the active layout assignments un-maximized', () => {
    seedActiveLayout();
    assignWindowToZone('terminal', 'zone-0');
    assignWindowToZone('mission-monitor', 'zone-1');

    const open = vi.fn();
    const update = vi.fn();
    reopenZonedWindows({ features, open, update });

    expect(open.mock.calls.map((call) => call[0])).toEqual(['terminal', 'mission-monitor']);
    expect(update.mock.calls).toEqual([
      ['terminal', { isMaximized: false }],
      ['mission-monitor', { isMaximized: false }],
    ]);
  });

  it('skips a window that is already open and one with no registered feature', () => {
    seedActiveLayout();
    assignWindowToZone('ghost-app', 'zone-0');
    assignWindowToZone('terminal', 'zone-0');
    assignWindowToZone('mission-monitor', 'zone-1');
    openFeature('terminal');

    const open = vi.fn();
    const update = vi.fn();
    reopenZonedWindows({ features, open, update });

    expect(open.mock.calls.map((call) => call[0])).toEqual(['mission-monitor']);
    expect(getWindowSnapshot().map((win) => win.id)).toEqual(['terminal']);
  });

  it('only reopens assignments of the ACTIVE layout', () => {
    setZoneLayoutEnabled(true);
    saveZoneLayout(columnsLayout('l1'));
    saveZoneLayout(columnsLayout('l2'));
    setActiveZoneLayout('l1');
    assignWindowToZone('a', 'zone-0');
    setActiveZoneLayout('l2');
    assignWindowToZone('b', 'zone-0');
    setActiveZoneLayout('l1');

    const open = vi.fn();
    const update = vi.fn();
    reopenZonedWindows({ features: [{ id: 'a' }, { id: 'b' }], open, update });

    expect(open.mock.calls.map((call) => call[0])).toEqual(['a']);
  });

  it('does nothing while layout management is disabled', () => {
    saveZoneLayout(columnsLayout());
    setActiveZoneLayout('l1');
    assignWindowToZone('terminal', 'zone-0');

    const open = vi.fn();
    const update = vi.fn();
    reopenZonedWindows({ features, open, update });

    expect(open).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });
});
