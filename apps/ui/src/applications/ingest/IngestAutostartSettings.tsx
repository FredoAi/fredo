/**
 * IngestAutostartSettings — Settings → Background capture (Spec #3193 ST-2;
 * reworked by Spec #3195 ST-2; originally #2992 ST-7; re-composed onto the
 * shared section design language by Spec #3497 ST-2).
 *
 * The section answers TWO separate questions, in two separate registers:
 *
 *   1. CAPTURE — is this process receiving agent activity right now? Capture runs
 *      while the Fredo PROCESS runs (including with no Fredo window open) and
 *      stops when Fredo is quit. The line is derived from the EXISTING
 *      `stream_health` command through the pane-local fetcher
 *      (`captureStatus.ts`) — never from the login-entry boolean, never from
 *      webview-local continuity.
 *   2. THE LOGIN ENTRY — should Fredo start when the operator signs in? The
 *      switch writes the per-user login entry (backend:
 *      `applications/settings/autostart.rs`) and reflects the EFFECTIVE registry
 *      state returned by `ingest_autostart_get`/`ingest_autostart_set`.
 *
 * The two subjects must never claim each other: a login-entry sentence may not
 * assert that capture is happening (it is false whenever the capture line above
 * reads "Not running"), and the capture line never speaks for the login item.
 * That separation IS the fix (#3195): the pre-change card rendered the
 * login-entry boolean in capture vocabulary (an On/Off "capture" line), so an
 * operator with capture working read a stopped claim.
 *
 * COMPOSITION (#3497 ST-2). This carrier imports NO backend/store-less surface of
 * its own any more — it is content only, composed from the landed #3471 shared
 * section language:
 *   - the hand-rolled `Card.Root` chrome and the duplicate
 *     `<h3>Background capture</h3>` are GONE: the shell owns the section `<h2>`,
 *     and `SettingsSectionHeader variant="description-only"` renders the one
 *     description line (`settings-ingest-section-description`);
 *   - two `SettingsSectionGroup`s (`ingest-group-capture` / `ingest-group-startup`)
 *     separated by a `Separator` whose `border-color` resolves `border.subtle`;
 *   - the toggle is a `SettingsSettingRow` (label + `TOGGLE_HELP` description +
 *     the `Switch.Root` control) carrying the retained
 *     `settings-ingest-autostart-toggle` (the catalogue anchor,
 *     `settingsCatalog.ts:243`) and `settings-ingest-autostart-help`;
 *   - the loading surface is the shared `SettingsLoadingSkeleton` bound by the NEW
 *     hook `settings-ingest-loading` (the bespoke
 *     `settings-ingest-autostart-toggle-skeleton` is RETIRED — capability kept);
 *   - the write failure renders on the row's own error line
 *     (`settings-ingest-autostart-error`) and reverts the optimistic toggle;
 *   - the platform-unavailable arm is the NEUTRAL `settings-ingest-unavailable`
 *     `SettingsEmptyState` (fg.muted + status.info semantics preserved) while the
 *     toggle row stays MOUNTED and disabled;
 *   - ONE `SettingsStatusRegion` (`settings-ingest-status`) is the section's
 *     single, visually-hidden polite/atomic live region — the hand-rolled visible
 *     `role="status"` wrapper is removed so there is never a second region (G-266).
 *
 * Aesthetic direction (UI/UX, binding, #3469 §1/§3): calm, single-question group
 * per register — one decision ("start with me at sign-in?"), one state line, no
 * plumbing. Capture is a Normal group, the login entry is a Normal group; there
 * is NO Advanced disclosure (both registers are Normal). The permanent scope
 * sentence keeps its two-register separation: it is read before the switch's
 * label, it never changes, and it sits OUTSIDE the announcement path.
 *
 * Platform availability and entry ownership come FROM THE BACKEND
 * (`IngestAutostartView.available`/`.owned`) — the renderer never sniffs the
 * platform (no `navigator`, no `platform()`), so a non-Windows host renders the
 * `unavailable` state from the truth rather than failing on a missing `reg.exe`.
 *
 * Timing is stated with every state (UI/UX wording rule 4): the
 * `settings-ingest-autostart-timing` line is PERMANENT ("the next time you sign
 * in"), and only the just-set sentences are component state (`justSet`), cleared
 * on unmount and on the next change — never persisted.
 *
 * Testids (the #3471/#3497 names blocks — consumed by the tester):
 *   settings-nav-ingest                      (sidebar nav button — SettingsSurface)
 *   settings-ingest-autostart-section        (section root)
 *   settings-ingest-section-description      (description-only header line)
 *   ingest-group-capture / -startup          (the two section groups)
 *   settings-ingest-autostart-toggle         (the SettingsSettingRow root = catalogue anchor; the `Switch.Root` carries the name)
 *   settings-ingest-loading                  (shared SettingsLoadingSkeleton — NEW hook)
 *   settings-ingest-status                   (the ONE shared SettingsStatusRegion)
 *   settings-ingest-unavailable              (neutral SettingsEmptyState)
 *   settings-ingest-autostart-error          (the row's write-failure error line)
 *   settings-ingest-autostart-help           (the switch's first described-by target)
 *   settings-ingest-capture-status           (the capture word line + state icon)
 *   settings-ingest-capture-detail           (the capture reason sentence; absent while running)
 *   settings-ingest-autostart-timing         (the takes-effect sentence; absent in the unavailable arm)
 * RETIRED by this change: `settings-ingest-autostart-toggle-skeleton` (replaced by
 * the shared skeleton) and — from #3195 — the former login-entry status line and
 * the older daemon-status row (the unit suite pins both ids absent).
 *
 * Accessibility (G-266): the switch is a real checkbox (`Switch.HiddenInput`) with
 * an accessible name and `aria-describedby` pointing at the help sentence (and the
 * timing line when it is rendered). The ONE section-local live region is the shared
 * `SettingsStatusRegion` (`role="status"` + `aria-live="polite"` + `aria-atomic="true"`,
 * softly announced); its message is empty until the first reads settle, so no state
 * word is announced before its own read resolves (G-475). The capture state hue rides
 * the DECORATIVE icon only (`aria-hidden`): the word carries the state, and
 * `fg.default` keeps the line at the section title's contrast in every state. The
 * error line is persistent and icon + colour + text; the unavailable state is NEUTRAL
 * (`fg.muted` + `status.info`), because unsupported is not a failure.
 *
 * A known limitation of the shared primitive: `SettingsStatusRegion` is consumed
 * VERBATIM and exposes only `message`/`tone`/`testId` — it does NOT carry
 * `aria-busy`. The busy state while a read/write is in flight is therefore carried
 * by the shared `SettingsLoadingSkeleton`'s shipped `role="status" aria-busy="true"`
 * while the loading surface renders. (The pre-redesign hand-rolled region's own
 * `aria-busy` is not reproducible through the shared primitive without editing it,
 * which this slice must not do — see the round's verification comment.)
 *
 * No text is truncated — every line wraps in full, the disabled-exempt state
 * lines included.
 */

import React, { useCallback, useEffect, useState } from 'react';
import { chakra, HStack, Icon, Separator, Skeleton, Switch, Text, VStack } from '@chakra-ui/react';
import { LuCircleCheck, LuInfo, LuTriangleAlert } from 'react-icons/lu';
import { STREAM_HEALTH_CHECK_INTERVAL_MS } from '../../shared/hooks/streamHealth';
import {
  SettingsResetButton,
  SettingsSectionGroup,
  SettingsSectionHeader,
  SettingsSettingRow,
} from '../settings-app/components/SettingsSectionPrimitives';
import {
  SettingsEmptyState,
  SettingsLoadingSkeleton,
  SettingsStatusRegion,
} from '../settings-app/components/SettingsSectionStates';
import {
  DEFAULT_INGEST_AUTOSTART_VIEW,
  getIngestAutostart,
  setIngestAutostart,
  type IngestAutostartView,
} from './ingestAutostartStore';
import {
  getCaptureStatus,
  sameCaptureStatus,
  type CaptureStatusView,
  type CaptureRunState,
} from './captureStatus';

// ── Copy (verbatim from the plan's UI/UX copy table) ──────────────────────────

const SECTION_TITLE = 'Background capture';
const SECTION_HELP = 'Capture agent activity even when no Fredo window is open.';
const CAPTURE_SCOPE =
  'Capture runs whenever Fredo is running — including when no Fredo window is open. It stops when you quit Fredo.';
const TOGGLE_LABEL = 'Start background capture when I sign in';
const TOGGLE_HELP =
  'Fredo starts without a window when you sign in and stays in the notification area until you quit it.';
const TOGGLE_A11Y_LABEL = 'Start background capture when I sign in';
/** The login-entry reset's accessible name (binding copy — R-1.4). */
const RESET_LABEL = 'Reset Start background capture when I sign in to default';

// CAPTURE zone — claims about capture liveness only.
const CAPTURE_RUNNING = 'Capture: Running';
const CAPTURE_NOT_RUNNING = 'Capture: Not running';
const CAPTURE_UNAVAILABLE = 'Capture: Status unavailable';
const CAPTURE_NOT_RUNNING_DETAIL = 'Capture is not receiving agent activity right now.';
const CAPTURE_UNAVAILABLE_DETAIL = 'Fredo could not report whether capture is running.';

/**
 * The typed-cause sentence. `code` (`addrInUse` / `bindFailed`) is deliberately
 * not rendered: both mean "could not start", and the port is the actionable
 * datum — the health LED's popover already carries the classification.
 */
function captureIngestDetail(receiver: 'grpc' | 'http', port: number): string {
  return `Capture is not receiving agent activity: the ${
    receiver === 'grpc' ? 'gRPC' : 'HTTP'
  } telemetry receiver on port ${port} could not start.`;
}

// TOGGLE / timing zone — claims about the LOGIN ENTRY only. No sentence here may
// assert that capture is (or is not) happening: the capture line above them can
// read "Not running" in a reachable state, so a capture claim would contradict it.
const DETAIL_ON = 'Fredo starts in the background the next time you sign in.';
const DETAIL_OFF = 'Fredo does not start when you sign in.';
const DETAIL_ON_JUST_SET = 'Takes effect the next time you sign in. Nothing else changes now.';
const DETAIL_OFF_JUST_SET =
  'The login item is removed. Nothing changes in this session until you quit Fredo.';
const DETAIL_UNAVAILABLE = 'The login item is available on Windows only for now.';
const APPLYING = 'Applying…';
const ERROR_PREFIX = 'Could not update background capture:';

const HELP_ID = 'settings-ingest-autostart-help';
const TIMING_ID = 'settings-ingest-autostart-timing';

// ── Capture state presentation (icon shape + hue; the WORD carries the state) ──

interface CapturePresentation {
  text: string;
  icon: typeof LuCircleCheck;
  /** Colour of the DECORATIVE icon only — the word line stays `fg.default`. */
  iconColor: string;
}

const CAPTURE_PRESENTATION: Record<CaptureRunState, CapturePresentation> = {
  running: { text: CAPTURE_RUNNING, icon: LuCircleCheck, iconColor: 'status.success' },
  notRunning: { text: CAPTURE_NOT_RUNNING, icon: LuTriangleAlert, iconColor: 'status.warning' },
  unknown: { text: CAPTURE_UNAVAILABLE, icon: LuInfo, iconColor: 'status.info' },
};

/** The reason sentence, or `null` while running (running needs no explanation). */
function captureDetail(status: CaptureStatusView): string | null {
  if (status.state === 'running') return null;
  if (status.state === 'unknown') return CAPTURE_UNAVAILABLE_DETAIL;
  const failure = status.ingestFailure;
  return failure
    ? captureIngestDetail(failure.receiver, failure.port)
    : CAPTURE_NOT_RUNNING_DETAIL;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

// ── Component ─────────────────────────────────────────────────────────────────

export const IngestAutostartSettings: React.FC = () => {
  const [view, setView] = useState<IngestAutostartView | null>(null);
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Just-set timing sentence — COMPONENT STATE ONLY: cleared on unmount and on
  // the next change. Persisting it would make the timing note a lie after the
  // next restart.
  const [justSet, setJustSet] = useState<'on' | 'off' | null>(null);
  // The capture read: `null` until the FIRST probe resolves (loading), then a
  // settled projection. Nothing is seeded from a context/cached value.
  const [captureStatus, setCaptureStatus] = useState<CaptureStatusView | null>(null);

  // On mount: reflect the EFFECTIVE login-entry state (backend read-back).
  useEffect(() => {
    let cancelled = false;
    (async () => {
      let next: IngestAutostartView;
      try {
        next = await getIngestAutostart();
      } catch {
        next = { ...DEFAULT_INGEST_AUTOSTART_VIEW };
      }
      if (!cancelled) setView(next);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Capture liveness: ONE bounded probe on mount and per interval, cleaned up on
  // unmount. A monotonic guard drops a superseded response; the setter is
  // VALUE-GUARDED on the rendered projection, so a steady poll is a no-op
  // `setState` (React bails out) and the live region is never re-announced.
  useEffect(() => {
    let cancelled = false;
    let seq = 0;
    const tick = async () => {
      const mine = (seq += 1);
      const next = await getCaptureStatus();
      if (cancelled || mine !== seq) return;
      setCaptureStatus((prev) => (prev && sameCaptureStatus(prev, next) ? prev : next));
    };
    void tick();
    const id = setInterval(() => {
      void tick();
    }, STREAM_HEALTH_CHECK_INTERVAL_MS);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, []);

  const handleToggle = useCallback(
    async (checked: boolean) => {
      const confirmed = view;
      if (!confirmed) return;
      setError(null);
      setJustSet(null);
      setApplying(true);
      // Optimistic flip (<100 ms, Doherty) — reverted on rejection. Enabling
      // always rewrites the entry with THIS binary's current form, so it is
      // optimistically ours; the backend read-back below is authoritative.
      setView({ ...confirmed, enabled: checked, owned: checked ? true : confirmed.owned });
      try {
        const next = await setIngestAutostart(checked);
        setView(next);
        setJustSet(next.enabled && next.owned ? 'on' : 'off');
      } catch (cause) {
        setView(confirmed);
        setError(messageOf(cause));
      } finally {
        setApplying(false);
      }
    },
    [view],
  );

  const loading = view === null;
  const available = view ? view.available : true;
  // "On" means THIS Fredo owns a login entry that starts it at sign-in. A value
  // that is present but points at a different executable is not ours: it must
  // never be displayed as a working On (that would claim Fredo starts at sign-in
  // while it silently does not). Enabling once rewrites it with the current form
  // — that is the recovery path, worded as an ordinary Off state.
  const effectiveOn = view ? view.enabled && view.owned : false;
  const unavailable = !loading && !available;
  const checked = !loading && !unavailable && effectiveOn;

  // The section's loading window: while the login-entry read OR the first capture
  // probe is unresolved the shared skeleton renders (never a guessed word, never
  // a blank pane — G-475/REQ-3.4).
  const sectionLoading = loading || captureStatus === null;

  const timingText = applying
    ? APPLYING
    : justSet === 'on'
      ? DETAIL_ON_JUST_SET
      : justSet === 'off'
        ? DETAIL_OFF_JUST_SET
        : effectiveOn
          ? DETAIL_ON
          : DETAIL_OFF;

  const capture = captureStatus ? CAPTURE_PRESENTATION[captureStatus.state] : null;
  const captureReason = captureStatus ? captureDetail(captureStatus) : null;

  const writeError = error === null ? null : `${ERROR_PREFIX} ${error}`;

  // The ONE polite announcement. EMPTY until the first reads settle — no state
  // word is announced before its own read resolves (G-475). It carries the
  // capture word + reason and the login-entry statement (the shipped prefix for a
  // failed write so REQ-2.5's "announce it in the section's SettingsStatusRegion"
  // holds); a steady poll rebuilds the identical string, so it never re-announces.
  const announcement = sectionLoading
    ? null
    : [
        capture ? capture.text : null,
        captureReason,
        writeError ?? (unavailable ? DETAIL_UNAVAILABLE : timingText),
      ]
        .filter((part): part is string => part !== null && part.length > 0)
        .join(' ');

  return (
    <VStack
      data-testid="settings-ingest-autostart-section"
      align="stretch"
      gap={6}
      minW={0}
      w="100%"
    >
      {/* The shell owns the `<h2>Background capture</h2>`; the description-only
          branch renders the line only (no title element, REQ-1.2). The scope
          sentence is re-homed inside the Capture group body (below). */}
      <SettingsSectionHeader
        variant="description-only"
        title={SECTION_TITLE}
        description={SECTION_HELP}
        descriptionTestId="settings-ingest-section-description"
      />

      {sectionLoading ? (
        <SettingsLoadingSkeleton
          rows={2}
          label="Loading background capture"
          testId="settings-ingest-loading"
        />
      ) : (
        <VStack align="stretch" gap={6} minW={0} w="100%">
          {/* ── Capture (liveness) ─────────────────────────────────────────── */}
          <SettingsSectionGroup title="Capture" testId="ingest-group-capture">
            <VStack
              data-testid="settings-ingest-capture-status"
              align="stretch"
              gap={1}
              minW={0}
            >
              {capture === null ? (
                // The section-level loading window already covers the unresolved
                // read; this is the belt-and-braces placeholder, NEVER a word.
                <Skeleton height="4" width="45%" />
              ) : (
                <HStack gap={1} align="flex-start">
                  <Icon
                    as={capture.icon}
                    boxSize="14px"
                    flexShrink={0}
                    mt="2px"
                    color={capture.iconColor}
                    aria-hidden="true"
                  />
                  <Text fontSize="sm" color="fg.default">
                    {capture.text}
                  </Text>
                </HStack>
              )}
            </VStack>

            {/* The permanent lifetime rule — read BEFORE the switch's label, and
                OUTSIDE the announcement path (it never changes, so it is never
                re-announced). */}
            <Text fontSize="sm" color="fg.muted">
              {CAPTURE_SCOPE}
            </Text>

            {captureReason === null ? null : (
              <Text data-testid="settings-ingest-capture-detail" fontSize="sm" color="fg.muted">
                {captureReason}
              </Text>
            )}
          </SettingsSectionGroup>

          {/* Group separation is the shared Separator on the border.subtle token. */}
          <Separator borderColor="border.subtle" />

          {/* ── Startup (the login entry) ──────────────────────────────────── */}
          <SettingsSectionGroup title="Startup" testId="ingest-group-startup">
            <SettingsSettingRow
              anchorTestId="settings-ingest-autostart-toggle"
              label={TOGGLE_LABEL}
              description={
                <chakra.span id={HELP_ID} data-testid={HELP_ID}>
                  {TOGGLE_HELP}
                </chakra.span>
              }
              error={writeError ?? undefined}
              errorTestId="settings-ingest-autostart-error"
              reset={
                <SettingsResetButton
                  variant="icon"
                  label={RESET_LABEL}
                  testId="settings-ingest-autostart-reset"
                  disabled={loading || unavailable || applying || !effectiveOn}
                  onReset={() => void handleToggle(false)}
                />
              }
            >
              <Switch.Root
                checked={checked}
                disabled={applying || unavailable}
                onCheckedChange={(details) => void handleToggle(details.checked)}
                colorPalette="accent"
                size="lg"
                minH="32px"
                minW="32px"
                label={TOGGLE_A11Y_LABEL}
                flexShrink={0}
              >
                <Switch.HiddenInput
                  aria-label={TOGGLE_A11Y_LABEL}
                  aria-describedby={unavailable ? HELP_ID : `${HELP_ID} ${TIMING_ID}`}
                />
                <Switch.Control minH="24px" minW="24px" />
              </Switch.Root>
            </SettingsSettingRow>

            {unavailable ? (
              // Unsupported is not a failure: the NEUTRAL empty block carries the
              // shipped sentence while the toggle row stays MOUNTED and disabled
              // (REQ-3.6). `settings-ingest-autostart-timing` is the one testid
              // absent in exactly this state.
              <SettingsEmptyState
                testId="settings-ingest-unavailable"
                title={DETAIL_UNAVAILABLE}
              />
            ) : (
              <Text data-testid={TIMING_ID} fontSize="sm" color="fg.muted">
                {timingText}
              </Text>
            )}
          </SettingsSectionGroup>
        </VStack>
      )}

      {/* ── ONE section-local live region (G-266) — the shared, visually-hidden
          polite/atomic announcer. Persistently mounted; empty until the first
          reads settle. ── */}
      <SettingsStatusRegion testId="settings-ingest-status" message={announcement} />
    </VStack>
  );
};
