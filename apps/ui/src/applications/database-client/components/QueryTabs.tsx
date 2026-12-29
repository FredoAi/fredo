import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Box, Button, Flex, Text } from '@chakra-ui/react';
import { LuPlus, LuX } from 'react-icons/lu';
import { dbQueryExecute, normalizeDbError } from '../lib/api';
import {
  DBCLIENT_LAYOUT_LIMITS,
  DEFAULT_DB_CLIENT_LAYOUT,
  RESULTS_MIN,
} from '../lib/storage';
import { DestructiveConfirm } from './DestructiveConfirm';
import { ResizableSplitter, RESIZE_HIT_AREA, clampSplitSize } from './ResizableSplitter';
import { ResultsGrid } from './ResultsGrid';
import { SqlEditor, type DbCompletion, type SqlRunRequest } from './SqlEditor';
import type {
  DbConfirmationRequired,
  DbQueryError,
  DbResultSet,
  DbTableDataRequest,
  QueryMode,
  SchemaNode,
  TextRange,
} from '../lib/types';

/**
 * QueryTabs — the multi-tab query workspace (Spec #2950, ST-5).
 *
 * R-3.1: every tab holds independent SQL text and result state; the tab strip
 * scrolls horizontally on overflow and the tab LABEL is the ONE ellipsizing
 * child while the close control and dirty indicator are exempt (G-273/G-274).
 * R-3.2/R-3.6: the default Run sends `mode: 'single'` with the selection/caret
 * scope from `SqlEditor`; "Run all" sends `mode: 'all'`.
 * R-3.3/R-3.6: result sets (one per statement for "Run all") render in order via
 * `ResultsGrid`.
 * R-5.3 (UI): a `confirmationRequired` outcome opens `DestructiveConfirm`; the
 * statement hash is echoed back only after an explicit confirm, then the exact
 * same run is retried.
 * R-3.9: completions are derived from the loaded `db_schema_list` nodes (ST-3)
 * passed in by the shell.
 *
 * Spec #3556 ST-5 (plan R-2.2 / R-2.3): the opening trigger is captured
 * SYNCHRONOUSLY in `handleRun` — before `execute` — into `destructiveTriggerRef`
 * (`document.activeElement` when it is a connected `HTMLElement` other than
 * `body` — the `db-query-run` button on click, the `db-query-editor` textarea on
 * Ctrl+Enter — else `document.querySelector('[data-testid="db-query-run"]')`),
 * and passed to the migrated `DestructiveConfirm` so the shared primitive's
 * focus-return hand lands on the control that opened the dialog (never
 * `document.body`). The `openRequest.run` auto-execute path uses the same
 * fallback. `handleCancelConfirm` clears `confirmation` ONLY (Cancel, Escape and
 * outside dismiss all reach it and execute nothing); `handleConfirm` echoes the
 * exact `statementHash` and runs at most once.
 *
 * Spec #3556 ST-5 round 2 (Q-5 / RC3556-6): the CONFIRM close path needs a
 * second focus attempt. `handleConfirm` nulls `confirmation` and `execute` sets
 * `running: true` in ONE commit, so the trigger is `disabled` at the exact
 * commit where the shared primitive focuses `triggerRef.current` — that
 * `focus()` is a no-op and the dialog unmount leaves focus on `document.body`.
 * The Cancel / Escape / editor-trigger paths are untouched (their trigger is
 * focusable at the close commit, so the primitive's own attempt already lands).
 *
 * Spec #3556 ST-5 round 3 (Q-5 / RC3556-6, live-reading correction): the settle
 * commit is NOT the dialog-unmount commit. Ark's exit `Presence` keeps the
 * `[role="alertdialog"]` content mounted through the exit animation (~80-90 ms
 * live) while `running` already flipped to `false` (~37-44 ms); at that instant
 * `document.activeElement` is still the DIALOG's focused control, not `body`, so
 * a settle-commit restore is skipped and its pending flag was lost. The restore
 * is therefore DETACH-AWARE: `pendingConfirmFocusRef` is set in `handleConfirm`
 * (and cleared by the next `handleRun`), the effect keyed on the SAME primitive
 * deps installs a `MutationObserver` on `document.body` while the alertdialog is
 * still present and restores focus only once it detaches — bounded by a 2 s
 * timeout, with the observer/timeout torn down on effect cleanup/unmount. The
 * pending flag is cleared only on restore, on the no-steal branch (focus moved
 * by the user), on re-confirmation, on timeout, or when the trigger vanished /
 * is busy — never before the restore decision.
 *
 * GitHub writes and credential handling live elsewhere — this component only
 * consumes the frozen `dbQueryExecute` wrapper.
 */

interface QueryTab {
  id: string;
  title: string;
  sql: string;
  dirty: boolean;
  running: boolean;
  resultSets: DbResultSet[];
  error: DbQueryError | null;
  confirmation: DbConfirmationRequired | null;
  confirmedHashes: string[];
  pendingRun: { mode: QueryMode; selection: TextRange | null } | null;
}

function newTabId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `tab-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function newTab(index: number, sql = ''): QueryTab {
  return {
    id: newTabId(),
    title: `Query ${index}`,
    sql,
    dirty: false,
    running: false,
    resultSets: [],
    error: null,
    confirmation: null,
    confirmedHashes: [],
    pendingRun: null,
  };
}

export interface QueryTabsProps {
  /** The active connection id, or `null` when disconnected. */
  connectionId: string | null;
  /** Loaded schema nodes from ST-3's `db_schema_list` (R-3.9 completion source). */
  schemaNodes?: SchemaNode[];
  /** "Load more" page size — default 100 (PO decision 7). */
  pageSize?: number;
  /**
   * First-page row limit from the "Default row limit" preference (R-3.3, PO
   * decision 7) — default 100. Independent of the Load-more `pageSize`.
   */
  defaultRowLimit?: number;
  /**
   * Called when a query fails with a typed `connectionLost` (R-3.8) so the shell
   * can mark the connection disconnected.
   */
  onConnectionLost?: (connectionId: string) => void;
  /**
   * Load external SQL (history re-run / saved query open) into the active tab
   * when the nonce changes. Never auto-executes (R-4.2/R-4.3, ST-7 integration).
   */
  externalSql?: { sql: string; nonce: number } | null;
  /**
   * Open a NEW query tab (blank, or pre-filled with `sql`) when the nonce
   * changes and make it active; when `run && connectionId` execute it at once
   * with the whole-buffer scope (R-2a/R-2c, Spec #3050). This is deliberately
   * DISTINCT from `externalSql` (which loads the ACTIVE tab and never
   * auto-executes): `openRequest` always appends a fresh tab. `ST-D` produces
   * this request; `ST-C` consumes it.
   */
  openRequest?: DbTableDataRequest | null;
  /** Called after a query completes so the shell can append history (R-4.1). */
  onQueryComplete?: (entry: {
    sql: string;
    durationMs: number;
    rowCount: number;
    status: 'ok' | 'error';
  }) => void;
  /** Report the active tab's SQL upward (R-4.3 "save current query"). */
  onActiveSqlChange?: (sql: string) => void;
  /**
   * Spec #3121 (P7), ST-4 — report the active tab id and its active result-set id upward so
   * the surface's `ctx.selection` carries `query` (C-4: `tab.close` availability) and
   * `resultSet` (results verbs). Same additive seam shape as `onActiveSqlChange`.
   */
  onSelectionChange?: (tabId: string | null, resultSetId: string | null) => void;
  /**
   * Render an export affordance beside the results grid (R-4.4, ST-7
   * integration). Receives the first result set (or `null`) and the running flag.
   */
  renderExport?: (activeSet: DbResultSet | null, running: boolean) => React.ReactNode;
  /**
   * Committed editor-row height in px (Spec #3049, ST-3). Defaults to the
   * shipped 220 so a bare `<QueryTabs>` (existing callers/tests) is unchanged.
   */
  editorHeight?: number;
  /**
   * Persist a new editor-row height; fired once per drag-end / key step. The
   * shell's `useDbClientLayout().commit` clamps + stores it.
   */
  onEditorHeightChange?: (px: number) => void;
}

export const QueryTabs: React.FC<QueryTabsProps> = ({
  connectionId,
  schemaNodes = [],
  pageSize = 100,
  defaultRowLimit = 100,
  onConnectionLost,
  externalSql = null,
  openRequest = null,
  onQueryComplete,
  onActiveSqlChange,
  onSelectionChange,
  renderExport,
  editorHeight = DEFAULT_DB_CLIENT_LAYOUT.editorResultsHeight,
  onEditorHeightChange,
}) => {
  const [tabs, setTabs] = useState<QueryTab[]>(() => [newTab(1)]);
  const [activeId, setActiveId] = useState<string | null>(null);
  // Spec #3121 (P7), ST-4 — the active result set id reported by `ResultsGrid` (that grid owns
  // the result-set selector state; the tab row does not).
  const [activeResultSetId, setActiveResultSetId] = useState<string | null>(null);

  // ── Editor ↔ results split (Spec #3049, ST-3) ──────────────────────────────
  // The committed height is a prop (persisted by the shell); the in-flight drag
  // value is local and transient so the editor reflows live while a single
  // `onEditorHeightChange` on release remains the only persistence write.
  const [liveEditorHeight, setLiveEditorHeight] = useState<number | null>(null);
  const workspaceBodyRef = useRef<HTMLDivElement | null>(null);
  const [bodyHeight, setBodyHeight] = useState(0);

  // Spec #3556 ST-5 (R-2.2) — the control that opened the destructive
  // confirmation. Captured SYNCHRONOUSLY in `handleRun`, before `execute`, so
  // the shared primitive's focus-return hand lands on the real trigger.
  const destructiveTriggerRef = useRef<HTMLElement | null>(null);

  // Spec #3556 ST-5 round 2/3 (Q-5 / RC3556-6, R-2.2) — a confirmed statement
  // was in flight and the trigger was `disabled` at the close commit, so the
  // shared primitive's close-focus attempt (`SettingsSectionPrimitives.tsx:752-765`)
  // was a no-op on it (the same commit that nulls `confirmation` sets
  // `running: true`, and `SqlEditor` renders the Run button `loading={running}`).
  // The detach-aware effect below restores focus once the run re-enables the
  // trigger AND the exiting alertdialog has detached from the DOM.
  const pendingConfirmFocusRef = useRef(false);

  /**
   * Capture the opening trigger (R-2.2). `document.activeElement` wins when it
   * is a connected `HTMLElement` other than `body` — the `db-query-run` button
   * on a click, the `db-query-editor` textarea on Ctrl+Enter — else the Run
   * button is the fallback (never `document.body`).
   */
  const captureDestructiveTrigger = useCallback((): void => {
    const active = document.activeElement;
    destructiveTriggerRef.current =
      active instanceof HTMLElement && active !== document.body && active.isConnected
        ? active
        : document.querySelector<HTMLElement>('[data-testid="db-query-run"]');
  }, []);

  useEffect(() => {
    const el = workspaceBodyRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      setBodyHeight(entry.contentRect.height);
    });
    observer.observe(el);
    setBodyHeight(el.clientHeight);
    return () => observer.disconnect();
  }, []);

  // Tier-2 (container-aware) max: the editor can never grow so far that the
  // results region loses its floor. Applied to the RENDERED height on every
  // render (window shrink / restore included) — not just the drag handle — so a
  // vertical shrink with no divider touched still reflows. Static limits still
  // bound persistence; the clamped value is never written back. Unmeasured
  // container (jsdom / first paint) → static max → derived equals persisted.
  const editorHeightLimits = DBCLIENT_LAYOUT_LIMITS.editorResultsHeight;
  const effectiveEditorMax =
    bodyHeight > 0
      ? Math.max(
          Math.min(
            editorHeightLimits.max,
            bodyHeight - RESULTS_MIN - Number.parseInt(RESIZE_HIT_AREA, 10),
          ),
          editorHeightLimits.min,
        )
      : editorHeightLimits.max;

  const handleEditorHeightChange = useCallback(
    (px: number) => {
      setLiveEditorHeight(null);
      onEditorHeightChange?.(px);
    },
    [onEditorHeightChange],
  );

  const renderedEditorHeight =
    liveEditorHeight ?? clampSplitSize(editorHeight, editorHeightLimits.min, effectiveEditorMax);

  const activeTab = tabs.find((tab) => tab.id === activeId) ?? tabs[0] ?? null;
  const activeTabIdRef = useRef<string | null>(activeTab?.id ?? null);
  const onActiveSqlChangeRef = useRef(onActiveSqlChange);
  // Last consumed `openRequest.nonce` — guards the append+run effect against a
  // re-render replay (including StrictMode's double effect invocation).
  const openRequestNonceRef = useRef<number | null>(null);

  useEffect(() => {
    activeTabIdRef.current = activeTab?.id ?? null;
  }, [activeTab?.id]);

  useEffect(() => {
    onActiveSqlChangeRef.current = onActiveSqlChange;
  }, [onActiveSqlChange]);

  // Report the active tab's SQL for the "save current query" flow (R-4.3).
  useEffect(() => {
    onActiveSqlChangeRef.current?.(activeTab?.sql ?? '');
  }, [activeTab?.sql]);

  // Spec #3121 (P7), ST-4 — report the active tab + its active result set upward so the
  // surface's `ctx.selection` carries `query` and `resultSet` (§D.4 / C-4).
  const onSelectionChangeRef = useRef(onSelectionChange);
  useEffect(() => {
    onSelectionChangeRef.current = onSelectionChange;
  }, [onSelectionChange]);

  useEffect(() => {
    setActiveResultSetId(activeTab?.resultSets[0]?.resultSetId ?? null);
  }, [activeTab?.id]);

  useEffect(() => {
    onSelectionChangeRef.current?.(activeTab?.id ?? null, activeResultSetId);
  }, [activeTab?.id, activeResultSetId]);

  // Load external SQL into the active tab (no auto-execute — R-4.2/R-4.3).
  useEffect(() => {
    if (!externalSql) return;
    const id = activeTabIdRef.current;
    if (!id) return;
    setTabs((previous) =>
      previous.map((tab) =>
        tab.id === id ? { ...tab, sql: externalSql.sql, dirty: true } : tab,
      ),
    );
  }, [externalSql]);

  const updateTab = useCallback(
    (id: string, patch: Partial<QueryTab> | ((tab: QueryTab) => Partial<QueryTab>)) => {
      setTabs((previous) =>
        previous.map((tab) =>
          tab.id === id ? { ...tab, ...(typeof patch === 'function' ? patch(tab) : patch) } : tab,
        ),
      );
    },
    [],
  );

  const execute = useCallback(
    async (
      tabId: string,
      sql: string,
      mode: QueryMode,
      selection: TextRange | null,
      confirmedHashes: string[],
    ) => {
      if (!connectionId) return;
      updateTab(tabId, {
        running: true,
        error: null,
        confirmation: null,
        pendingRun: { mode, selection },
      });
      try {
        const outcome = await dbQueryExecute({
          connectionId,
          sql,
          mode,
          selection,
          confirmedStatementHashes: confirmedHashes,
          limit: defaultRowLimit,
        });
        if (outcome.confirmationRequired) {
          updateTab(tabId, { running: false, confirmation: outcome.confirmationRequired });
          return;
        }
        updateTab(tabId, {
          running: false,
          resultSets: outcome.resultSets,
          error: outcome.error,
          confirmation: null,
        });
        // R-3.8: a dropped connection notifies the shell so the session is
        // marked disconnected (the backend has already removed the dead pool).
        if (outcome.error?.kind === 'connectionLost') {
          onConnectionLost?.(connectionId);
        }
        // R-4.1: report the completed execution so the shell can append history.
        onQueryComplete?.({
          sql,
          durationMs: outcome.resultSets[0]?.durationMs ?? 0,
          rowCount: outcome.resultSets.reduce((sum, set) => sum + set.rows.length, 0),
          status: outcome.error ? 'error' : 'ok',
        });
      } catch (error) {
        updateTab(tabId, {
          running: false,
          error: { kind: 'other', message: normalizeDbError(error) },
        });
        onQueryComplete?.({ sql, durationMs: 0, rowCount: 0, status: 'error' });
      }
    },
    [connectionId, defaultRowLimit, updateTab, onQueryComplete, onConnectionLost],
  );

  // Open a NEW tab from the schema-explorer actions (R-2a/R-2c/R-3, Spec #3050)
  // when the request nonce changes. Always appends a fresh tab (never reuses the
  // active one) and activates it; only when `run` is set AND a connection is
  // live does it execute — with the whole-buffer scope (`mode: 'all'`,
  // `selection: null`, no pre-confirmed hashes). `connectionId === null` never
  // executes (R-4): the tab is still created (a blank "New query" needs no
  // session).
  useEffect(() => {
    if (!openRequest) return;
    if (openRequestNonceRef.current === openRequest.nonce) return;
    openRequestNonceRef.current = openRequest.nonce;
    const tab = newTab(tabs.length + 1, openRequest.sql);
    setTabs((previous) => [...previous, tab]);
    setActiveId(tab.id);
    if (openRequest.run && connectionId) {
      // R-2.2: the `openRequest.run` auto-execute path uses the same fallback
      // — the Run button of the freshly-activated tab, never `document.body`.
      destructiveTriggerRef.current = document.querySelector<HTMLElement>(
        '[data-testid="db-query-run"]',
      );
      void execute(tab.id, openRequest.sql, 'all', null, []);
    }
  }, [openRequest, connectionId, execute, tabs.length]);

  const handleRun = useCallback(
    (request: SqlRunRequest) => {
      if (!activeTab || activeTab.running || !connectionId) return;
      // Spec #3556 ST-5 round 3: a new user-initiated run supersedes any stale
      // pending focus restore from an earlier confirmed statement.
      pendingConfirmFocusRef.current = false;
      // Capture the trigger BEFORE execute — `execute` is async but the
      // activeElement is only the opening control synchronously.
      captureDestructiveTrigger();
      void execute(activeTab.id, activeTab.sql, request.mode, request.selection, activeTab.confirmedHashes);
    },
    [activeTab, captureDestructiveTrigger, connectionId, execute],
  );

  const handleChangeSql = useCallback(
    (value: string) => {
      if (!activeTab) return;
      updateTab(activeTab.id, { sql: value, dirty: true });
    },
    [activeTab, updateTab],
  );

  const handleResultSetUpdated = useCallback(
    (updated: DbResultSet) => {
      if (!activeTab) return;
      updateTab(activeTab.id, (tab) => ({
        resultSets: tab.resultSets.map((set) =>
          set.resultSetId === updated.resultSetId ? updated : set,
        ),
      }));
    },
    [activeTab, updateTab],
  );

  const handleLoadMoreError = useCallback(
    (message: string) => {
      if (!activeTab) return;
      updateTab(activeTab.id, { error: { kind: 'other', message } });
    },
    [activeTab, updateTab],
  );

  const handleConfirm = useCallback(() => {
    if (!activeTab?.confirmation || !activeTab.pendingRun) return;
    const { mode, selection } = activeTab.pendingRun;
    const hashes = [...activeTab.confirmedHashes, activeTab.confirmation.statementHash];
    // The confirmed run disables the trigger in the SAME commit that closes the
    // dialog, so focus must be restored once it settles (Q-5 / RC3556-6).
    pendingConfirmFocusRef.current = true;
    updateTab(activeTab.id, { confirmation: null, confirmedHashes: hashes });
    void execute(activeTab.id, activeTab.sql, mode, selection, hashes);
  }, [activeTab, execute, updateTab]);

  const handleCancelConfirm = useCallback(() => {
    if (!activeTab) return;
    updateTab(activeTab.id, { confirmation: null });
  }, [activeTab, updateTab]);

  // Spec #3556 ST-5 round 2/3 (Q-5 / RC3556-6, R-2.2) — the second (and only
  // working) focus-return attempt on the CONFIRM close path. Keyed on PRIMITIVE
  // values only (never an array `.length` or a fresh object — AGENTS.md #523):
  // `running` is false→true at the confirm commit and true→false when the run
  // settles (success, error, or a re-confirmation), and at that settle commit
  // the same render re-enables the trigger (`loading={running}` on
  // `db-query-run`, `disabled={disabled || running}` on `db-query-run-all`).
  //
  // Round 3 (live-reading correction): the settle commit is NOT the
  // dialog-unmount commit — the exit `Presence` keeps `[role="alertdialog"]`
  // mounted ~80-90 ms longer, and at the settle commit focus is still on the
  // DIALOG's control. So the restore waits for the alertdialog to detach
  // (MutationObserver on `document.body`, bounded by a 2 s timeout) and the
  // pending flag is never cleared before the restore decision.
  const hasConfirmation =
    activeTab?.confirmation !== null && activeTab?.confirmation !== undefined;
  useEffect(() => {
    if (!pendingConfirmFocusRef.current) return undefined;
    if (hasConfirmation) {
      // A re-confirmation re-opened the dialog; it owns focus (Cancel) — abandon the pending restore.
      pendingConfirmFocusRef.current = false;
      return undefined;
    }
    if (activeTab?.running) return undefined; // wait for the confirmed run to settle

    let cancelled = false;
    let observer: MutationObserver | null = null;
    let timeoutId: number | null = null;
    const stop = (): void => {
      observer?.disconnect();
      observer = null;
      if (timeoutId !== null) {
        window.clearTimeout(timeoutId);
        timeoutId = null;
      }
    };
    const tryRestore = (): void => {
      if (cancelled) return;
      const active = document.activeElement;
      // No-steal: restore only when focus was lost (body / no element / a removed node).
      const focusLost =
        active === document.body ||
        active === null ||
        !(active instanceof HTMLElement) ||
        !active.isConnected;
      if (!focusLost) {
        pendingConfirmFocusRef.current = false;
        stop();
        return;
      }
      const trigger = destructiveTriggerRef.current;
      if (
        trigger instanceof HTMLElement &&
        trigger.isConnected &&
        !(trigger as HTMLButtonElement).disabled
      ) {
        trigger.focus();
      }
      // Restored — or the trigger vanished (E-3556-4) / is busy again: clear the intent
      // once, never leave a stale pending flag behind.
      pendingConfirmFocusRef.current = false;
      stop();
    };
    const dialogPresent = (): boolean =>
      document.querySelector('[role="alertdialog"]') !== null;
    if (!dialogPresent()) {
      tryRestore();
      return () => stop();
    } // jsdom / already detached
    // Ark's exit Presence keeps the alertdialog mounted after `open` goes false (~80-90 ms
    // live) — wait for it to detach before restoring focus, bounded so a stuck dialog cannot
    // wait forever.
    const created = new MutationObserver(() => {
      if (cancelled || dialogPresent()) return;
      tryRestore();
    });
    observer = created;
    created.observe(document.body, { childList: true, subtree: true });
    timeoutId = window.setTimeout(() => {
      if (cancelled) return;
      pendingConfirmFocusRef.current = false;
      stop();
    }, 2000);
    return () => {
      cancelled = true;
      stop();
    };
  }, [activeTab?.running, hasConfirmation]);

  const addTab = useCallback(() => {
    const tab = newTab(tabs.length + 1);
    setTabs((previous) => [...previous, tab]);
    setActiveId(tab.id);
  }, [tabs.length]);

  const closeTab = useCallback(
    (id: string) => {
      if (tabs.length <= 1) return;
      const index = tabs.findIndex((tab) => tab.id === id);
      if (index < 0) return;
      const next = tabs.filter((tab) => tab.id !== id);
      if ((activeId ?? tabs[0].id) === id) {
        setActiveId(next[Math.min(index, next.length - 1)].id);
      }
      setTabs(next);
    },
    [tabs, activeId],
  );

  const completions = useMemo<DbCompletion[]>(
    () => schemaNodes.map((node) => ({ label: node.name, kind: node.kind })),
    [schemaNodes],
  );

  return (
    <Flex
      data-testid="db-query-workspace"
      direction="column"
      height="100%"
      minHeight={0}
      bg="bg.canvas"
    >
      <Flex
        data-testid="db-query-tabs"
        role="tablist"
        aria-label="Query tabs"
        align="center"
        gap={1}
        px={2}
        py={1}
        overflowX="auto"
        overflowY="hidden"
        flexShrink={0}
        bg="bg.subtle"
        borderBottomWidth="1px"
        borderColor="border.default"
      >
        {tabs.map((tab) => {
          const isActive = tab.id === activeTab?.id;
          return (
            <Flex
              key={tab.id}
              role="tab"
              aria-selected={isActive}
              data-testid="db-query-tab"
              data-tab-id={tab.id}
              align="center"
              gap={1}
              px={2}
              py="3px"
              flexShrink={0}
              cursor="pointer"
              borderBottomWidth="2px"
              borderColor={isActive ? 'accent.default' : 'transparent'}
              bg={isActive ? 'bg.surface' : undefined}
              _hover={{ bg: 'bg.hover' }}
              onClick={() => setActiveId(tab.id)}
            >
              <Text
                data-testid="db-query-tab-label"
                maxWidth="160px"
                minWidth={0}
                overflow="hidden"
                textOverflow="ellipsis"
                whiteSpace="nowrap"
                fontSize="xs"
                color={isActive ? 'fg.default' : 'fg.muted'}
                title={tab.title}
              >
                {tab.title}
              </Text>
              {tab.dirty ? (
                <Box
                  data-testid="db-query-tab-dirty"
                  flexShrink={0}
                  boxSize="6px"
                  borderRadius="full"
                  bg="accent.default"
                  title="Unsaved changes"
                />
              ) : null}
              <Box
                data-testid="db-query-tab-close"
                flexShrink={0}
                color="fg.muted"
                display="flex"
                alignItems="center"
                title="Close tab"
                onClick={(event) => {
                  event.stopPropagation();
                  closeTab(tab.id);
                }}
              >
                <LuX size={12} />
              </Box>
            </Flex>
          );
        })}
        <Button
          data-testid="db-query-tab-new"
          size="xs"
          variant="ghost"
          flexShrink={0}
          aria-label="New query tab"
          onClick={addTab}
        >
          <LuPlus size={12} />
        </Button>
      </Flex>

      <Box
        ref={workspaceBodyRef}
        flex="1"
        minHeight={0}
        display="flex"
        flexDirection="column"
        p={2}
        gap={2}
      >
        {activeTab ? (
          <>
            <Box flexShrink={0} height={`${renderedEditorHeight}px`} minHeight={0}>
              <SqlEditor
                value={activeTab.sql}
                onChange={handleChangeSql}
                onRun={handleRun}
                running={activeTab.running}
                disabled={!connectionId}
                error={activeTab.error}
                completions={completions}
              />
            </Box>
            <ResizableSplitter
              orientation="horizontal"
              direction="start"
              value={renderedEditorHeight}
              min={editorHeightLimits.min}
              max={effectiveEditorMax}
              onChange={handleEditorHeightChange}
              onDragChange={setLiveEditorHeight}
              ariaLabel="Resize editor and results"
              testId="db-resize-handle-editor-results"
            />
            <Flex flex="1" minHeight={0} direction="column" gap={1}>
              {renderExport ? (
                <Box data-testid="db-results-export" flexShrink={0} px={1}>
                  {renderExport(activeTab.resultSets[0] ?? null, activeTab.running)}
                </Box>
              ) : null}
              <Box flex="1" minHeight={0}>
                <ResultsGrid
                  connectionId={connectionId}
                  resultSets={activeTab.resultSets}
                  pageSize={pageSize}
                  running={activeTab.running}
                  onResultSetUpdated={handleResultSetUpdated}
                  onLoadMoreError={handleLoadMoreError}
                  onActiveResultSetChange={setActiveResultSetId}
                />
              </Box>
            </Flex>
          </>
        ) : null}
      </Box>

      <DestructiveConfirm
        confirmation={activeTab?.confirmation ?? null}
        onConfirm={handleConfirm}
        onCancel={handleCancelConfirm}
        triggerRef={destructiveTriggerRef}
      />
    </Flex>
  );
};
