/**
 * useSettingsWrite — shared per-control settings write controller (Spec #3487 ST-1).
 *
 * One immediate-apply state machine for Settings controls, built on the shipped
 * `SettingsWriteResult` (`./index.tsx`): a control starts a write through
 * `run(write, source)`; the controller exposes `idle | saving | saved | error`,
 * the verbatim error message, and the `source` of the control the settled
 * outcome belongs to. Only the LATEST attempt's outcome is ever applied
 * (stale-write guard); `run` never rejects.
 *
 * No React context/provider — each panel owns its controller instance(s).
 *
 * G-275 induction lever: `SETTINGS_WRITE_FAIL_GLOBAL` is a `window` global read
 * on every `run()`. A non-empty string short-circuits the writer and settles
 * `{ ok: false, error: <the string verbatim> }`; absent/empty (or a non-string)
 * runs the normal write. It is inert in production and touches no backend/IPC
 * surface.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { SettingsWriteResult } from './index';

export type SettingsWriteStatus = 'idle' | 'saving' | 'saved' | 'error';

export interface SettingsWriteController {
  readonly status: SettingsWriteStatus;
  /** Verbatim failure message iff status === 'error', else null. */
  readonly error: string | null;
  /** Caller-chosen id of the control the settled outcome belongs to (null when idle). */
  readonly source: string | null;
  /** Stale-write-guarded: sets 'saving', awaits write(), settles the LATEST attempt only. Never rejects. */
  run(write: () => Promise<SettingsWriteResult>, source?: string | null): Promise<SettingsWriteResult>;
  /** Maps 'saved' -> 'idle' only (never clears 'error' or an in-flight 'saving'). */
  clearSaved(): void;
}

/** Feedback literals (Names Block — `Saving…` carries U+2026). */
export const SETTINGS_SAVING_FEEDBACK = 'Saving…';
export const SETTINGS_SAVED_FEEDBACK = 'Saved';

/** Error-text builder: `Couldn't save this setting: <error verbatim>`. */
export function settingsWriteErrorText(error: string): string {
  return `Couldn't save this setting: ${error}`;
}

/** G-275 induction lever (test-only; inert when absent/empty; read per run()). */
export const SETTINGS_WRITE_FAIL_GLOBAL = '__fredoForceFailSettingWrite';

interface WriteState {
  readonly status: SettingsWriteStatus;
  readonly error: string | null;
  readonly source: string | null;
}

const INITIAL_STATE: WriteState = { status: 'idle', error: null, source: null };

/** Read the forced-failure lever per call. Only a non-empty string short-circuits. */
function readForcedFailure(): string | null {
  if (typeof window === 'undefined') return null;
  const raw = (window as unknown as Record<string, unknown>)[SETTINGS_WRITE_FAIL_GLOBAL];
  return typeof raw === 'string' && raw.length > 0 ? raw : null;
}

/** Same string/Error/String rule as `settingsService.set` (settings/index.tsx:94). */
function errorMessage(e: unknown): string {
  return typeof e === 'string' ? e : e instanceof Error ? e.message : String(e);
}

export function useSettingsWrite(): SettingsWriteController {
  const [state, setState] = useState<WriteState>(INITIAL_STATE);
  const attemptRef = useRef(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const run = useCallback(
    async (
      write: () => Promise<SettingsWriteResult>,
      source?: string | null,
    ): Promise<SettingsWriteResult> => {
      const attempt = ++attemptRef.current;
      const attributed = source ?? null;
      if (mountedRef.current) {
        setState({ status: 'saving', error: null, source: attributed });
      }

      let result: SettingsWriteResult;
      const forced = readForcedFailure();
      if (forced !== null) {
        result = { ok: false, error: forced };
      } else {
        try {
          result = await write();
        } catch (e) {
          result = { ok: false, error: errorMessage(e) };
        }
      }

      if (attempt === attemptRef.current && mountedRef.current) {
        if (result.ok) {
          setState({ status: 'saved', error: null, source: attributed });
        } else {
          setState({ status: 'error', error: result.error, source: attributed });
        }
      }
      return result;
    },
    [],
  );

  const clearSaved = useCallback(() => {
    setState((prev) => (prev.status === 'saved' ? INITIAL_STATE : prev));
  }, []);

  return useMemo<SettingsWriteController>(
    () => ({
      status: state.status,
      error: state.error,
      source: state.source,
      run,
      clearSaved,
    }),
    [state, run, clearSaved],
  );
}
