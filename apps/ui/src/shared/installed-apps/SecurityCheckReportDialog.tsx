/**
 * SecurityCheckReportDialog — the brief companion security-check report
 * (Spec #3531, ST-5).
 *
 * One `role="dialog"` component presents the advisory report produced by
 * `installed_app_security_check` before the user decides whether to install a
 * third-party package. It renders for every result (`pass`, `not_pass`,
 * `could_not_complete`):
 *
 *   - the package identity (`displayName`, `version` — never `archivePath`);
 *   - the overall result as a real text word (`Pass` / `Not pass` /
 *     `Could not complete`), with an aria-hidden glyph and a 10% status band as
 *     reinforcement only (the word carries the result — AC2);
 *   - up to three findings, each with `finding` + `whyItMatters` verbatim, or
 *     the no-findings line for a `pass` with zero findings;
 *   - an honest could-not-complete block (never a pass, never a findings list);
 *   - the always-present small-model legend, immediately above the actions;
 *   - two actions — decline (`Don't install`) and install (`Install`) — both
 *     present and enabled for every result (advisory, never a gate — AC3/AC4).
 *
 * # Focus and dismissal contract
 *
 * Initial focus is the DECLINE control (a `requestAnimationFrame` mirrors the
 * `ThirdPartyWarningDialog` contract, and `initialFocusEl` names the same
 * target), so a bare Enter/Space activates decline, never install. `trapFocus`
 * cycles Tab / Shift+Tab between the two controls; default `restoreFocus`
 * returns focus to the activating control. Escape and backdrop dismiss route to
 * `onDecline` only when `!busy`; while `busy` both controls are disabled and
 * Escape/backdrop are ignored.
 *
 * # Presentation
 *
 * Theme tokens and `tint()` only — no hex, no rgba, no alpha-append onto a
 * `var()`. Motion is Chakra's Dialog presence only, neutralized by
 * `_motionReduce`. Pure presentation: this module imports no client/command
 * module and invokes no command.
 */

import React, { useEffect, useRef } from 'react';
import { Box, Button, Dialog, HStack, Icon, Text, VStack } from '@chakra-ui/react';
import type { IconType } from 'react-icons';
import { LuCircleCheck, LuCircleHelp, LuShieldAlert } from 'react-icons/lu';

import { tint } from '../utils/colorTint';
import type {
  InstalledAppSecurityReport,
  InstalledAppSecurityResult,
  InstalledAppSecurityUnavailableReason,
} from './types';

/** The dialog's title (also its accessible name, via `aria-labelledby`). */
export const SECURITY_REPORT_TITLE = 'Security check report';

/** The result words — each is a real text node (AC2/AC4). */
export const SECURITY_REPORT_RESULT_WORDS: Record<InstalledAppSecurityResult, string> = {
  pass: 'Pass',
  not_pass: 'Not pass',
  could_not_complete: 'Could not complete',
};

/** The always-present legend (small-model check, not a guarantee/audit, user decides). */
export const SECURITY_REPORT_LEGEND =
  'This is only a small-model security check, not a guarantee or a full audit. Whether to install is your decision.';

/** The not-checked line shown when the check could not complete. */
export const SECURITY_REPORT_COULD_NOT_COMPLETE_LINE =
  'The security check could not be completed, so this package was not checked.';

/** One plain-language line per closed unavailable reason. */
export const SECURITY_REPORT_REASON_COPY: Record<
  InstalledAppSecurityUnavailableReason,
  string
> = {
  companion_unavailable: 'The companion engine is not available on this computer.',
  companion_not_ready: 'The companion engine is not ready to run the check yet.',
  timed_out: 'The check took too long and timed out.',
  unusable_output: 'The check returned an answer that could not be used.',
};

/** Shown only for a `pass` with zero findings. */
export const SECURITY_REPORT_NO_FINDINGS_LINE = 'The check found nothing of concern.';

/** The install action's visible label (also its accessible name). */
export const SECURITY_REPORT_INSTALL_LABEL = 'Install';

/** The decline action's visible label (also its accessible name). */
export const SECURITY_REPORT_DECLINE_LABEL = "Don't install";

/** The pane strip's sentence after declining the report (rendered by ST-6). */
export const SECURITY_REPORT_DECLINED_SENTENCE =
  'Nothing was installed — you chose not to install this package.';

/** The heading element id — the `aria-labelledby` target (distinct from test ids). */
export const SECURITY_REPORT_TITLE_ID = 'security-report-heading';

/** The described body element id — the `aria-describedby` target. */
export const SECURITY_REPORT_DESCRIPTION_ID = 'security-report-description';

export interface SecurityCheckReportDialogProps {
  /** When false (or `report === null`) the component renders `null`. */
  open: boolean;
  /** Required while open; the parent clears it on close. */
  report: InstalledAppSecurityReport | null;
  /** True only while the chosen install command is in flight. */
  busy?: boolean;
  /** Explicit user install choice. */
  onInstall: () => void;
  /** Decline control, Escape and backdrop dismiss. */
  onDecline: () => void;
}

const RESULT_GLYPH: Record<InstalledAppSecurityResult, IconType> = {
  pass: LuCircleCheck,
  not_pass: LuShieldAlert,
  could_not_complete: LuCircleHelp,
};

function resultBand(result: InstalledAppSecurityResult): string {
  if (result === 'pass') return tint('var(--status-success)', 10);
  if (result === 'not_pass') return tint('var(--status-warning)', 10);
  return 'bg.subtle';
}

function resultGlyphColor(result: InstalledAppSecurityResult): string {
  if (result === 'pass') return 'var(--status-success)';
  if (result === 'not_pass') return 'var(--status-warning)';
  return 'fg.muted';
}

export const SecurityCheckReportDialog: React.FC<SecurityCheckReportDialogProps> = ({
  open,
  report,
  busy = false,
  onInstall,
  onDecline,
}) => {
  const declineRef = useRef<HTMLButtonElement | null>(null);

  // Deterministic focus contract: decline wins even after Ark's mount focus.
  useEffect(() => {
    if (!open) return;
    const frame = window.requestAnimationFrame(() => declineRef.current?.focus());
    return () => window.cancelAnimationFrame(frame);
  }, [open]);

  if (!open || report === null) return null;

  const result = report.result;
  const showFindings = result !== 'could_not_complete';
  const showCouldNotComplete = result === 'could_not_complete';
  const showNoFindings = result === 'pass' && report.findings.length === 0;

  return (
    <Dialog.Root
      open={open}
      role="dialog"
      ids={{ title: SECURITY_REPORT_TITLE_ID }}
      trapFocus
      closeOnInteractOutside
      initialFocusEl={() => declineRef.current}
      onOpenChange={(details) => {
        if (!details.open && !busy) onDecline();
      }}
    >
      <Dialog.Backdrop bg="overlay.scrim" />
      <Dialog.Positioner>
        <Dialog.Content
          data-testid="security-report-dialog"
          aria-modal="true"
          aria-labelledby={SECURITY_REPORT_TITLE_ID}
          aria-describedby={SECURITY_REPORT_DESCRIPTION_ID}
          bg="bg.surface"
          borderWidth="1px"
          borderStyle="solid"
          borderColor="border.default"
          borderRadius="md"
          p={4}
          maxW="lg"
          _motionReduce={{ transition: 'none', animation: 'none' }}
        >
          <Dialog.Header p={0}>
            <Dialog.Title
              as="h2"
              id={SECURITY_REPORT_TITLE_ID}
              data-testid="security-report-title"
              color="fg.default"
              fontSize="md"
              fontWeight="600"
            >
              {SECURITY_REPORT_TITLE}
            </Dialog.Title>
          </Dialog.Header>

          <Dialog.Body
            p={0}
            mt={3}
            id={SECURITY_REPORT_DESCRIPTION_ID}
            data-testid="security-report-description"
          >
            <VStack align="stretch" gap={3}>
              <Text data-testid="security-report-package" fontSize="sm" color="fg.default">
                {`${report.displayName} ${report.version}`}
              </Text>

              <Box
                borderRadius="md"
                borderWidth="1px"
                borderStyle="solid"
                borderColor="border.default"
                px={3}
                py={2.5}
                bg={resultBand(result)}
              >
                <HStack gap={2}>
                  <Icon
                    as={RESULT_GLYPH[result]}
                    boxSize="4"
                    color={resultGlyphColor(result)}
                    aria-hidden="true"
                    flexShrink={0}
                  />
                  <Text
                    data-testid="security-report-result"
                    data-result={result}
                    fontSize="md"
                    fontWeight="600"
                    color="fg.default"
                  >
                    {SECURITY_REPORT_RESULT_WORDS[result]}
                  </Text>
                </HStack>
              </Box>

              {showFindings && report.findings.length > 0 && (
                <VStack role="list" align="stretch" gap={2}>
                  {report.findings.map((item, index) => (
                    <Box
                      key={index}
                      role="listitem"
                      data-testid="security-report-finding"
                      data-index={index}
                    >
                      <Text
                        data-testid="security-report-finding-what"
                        fontSize="sm"
                        fontWeight="600"
                        color="fg.default"
                        lineHeight="short"
                      >
                        {item.finding}
                      </Text>
                      <Text
                        data-testid="security-report-finding-why"
                        fontSize="sm"
                        color="fg.muted"
                        lineHeight="short"
                      >
                        {item.whyItMatters}
                      </Text>
                    </Box>
                  ))}
                </VStack>
              )}

              {showNoFindings && (
                <Text
                  data-testid="security-report-findings-empty"
                  fontSize="sm"
                  color="fg.default"
                  lineHeight="short"
                >
                  {SECURITY_REPORT_NO_FINDINGS_LINE}
                </Text>
              )}

              {showCouldNotComplete && (
                <Box
                  data-testid="security-report-could-not-complete"
                  data-reason={report.reason}
                  bg="bg.subtle"
                  borderWidth="1px"
                  borderStyle="solid"
                  borderColor="border.default"
                  borderRadius="md"
                  px={3}
                  py={2.5}
                >
                  <Text fontSize="sm" color="fg.default" lineHeight="short">
                    {SECURITY_REPORT_COULD_NOT_COMPLETE_LINE}
                  </Text>
                  {report.reason !== undefined && (
                    <Text fontSize="sm" color="fg.muted" lineHeight="short">
                      {SECURITY_REPORT_REASON_COPY[report.reason]}
                    </Text>
                  )}
                </Box>
              )}

              <Text
                data-testid="security-report-legend"
                fontSize="xs"
                color="fg.muted"
                lineHeight="short"
              >
                {SECURITY_REPORT_LEGEND}
              </Text>
            </VStack>
          </Dialog.Body>

          <Dialog.Footer p={0} mt={4}>
            <HStack justify="flex-end" gap={2} w="100%">
              <Button
                ref={declineRef}
                type="button"
                data-testid="security-report-decline"
                variant="outline"
                size="sm"
                px={4}
                borderRadius="md"
                minH="44px"
                minW="44px"
                disabled={busy}
                onClick={onDecline}
              >
                {SECURITY_REPORT_DECLINE_LABEL}
              </Button>
              <Button
                type="button"
                data-testid="security-report-install"
                size="sm"
                px={4}
                borderRadius="md"
                minH="44px"
                minW="44px"
                bg="var(--accent-primary)"
                color="var(--accent-contrast)"
                _hover={{ opacity: 0.9 }}
                loading={busy}
                disabled={busy}
                onClick={onInstall}
              >
                {SECURITY_REPORT_INSTALL_LABEL}
              </Button>
            </HStack>
          </Dialog.Footer>
        </Dialog.Content>
      </Dialog.Positioner>
    </Dialog.Root>
  );
};
