/**
 * ThirdPartyWarningDialog — the shared third-party insecurity gate (Spec #3463).
 *
 * One `role="alertdialog"` component stands between the user and every
 * third-party install or unacknowledged open. It renders from two hosts —
 * Settings → Installed applications (install context) and the Launcher's
 * Installed apps shelf (open context) — and is the ONLY place the six copy
 * constants live; the launcher imports the component and
 * `THIRD_PARTY_OPEN_DECLINED_SENTENCE` from this module.
 *
 * # One explicit acknowledgement, and decline/dismiss never acknowledges
 *
 * `onAcknowledge` runs ONLY from a pointer/keyboard activation of the explicit
 * acknowledge control. `onDecline` runs from the decline control, Escape, and
 * backdrop dismiss — the Chakra Dialog `onOpenChange` path (`details.open ===
 * false`). While `busy` is true both controls are disabled and Escape/backdrop
 * are ignored, so an in-flight command cannot be raced.
 *
 * # Focus contract
 *
 * Initial focus is the DECLINE control (a `requestAnimationFrame` mirrors the
 * deterministic `RemoveInstalledAppDialog` contract, and `initialFocusEl` names
 * the same target), so a bare Enter/Space after the dialog opens activates
 * decline, never acknowledge. `trapFocus` cycles Tab / Shift+Tab between the two
 * controls; default `restoreFocus` returns focus to the activating control.
 *
 * # Presentation
 *
 * Theme tokens and `tint()` only — no hex, no rgba, no alpha-append onto a
 * `var()`. The warning is carried by text plus the glyph's shape; the 10%
 * `--status-warning` band is reinforcement only. Both controls are Chakra
 * `Button` (recipe focus ring `accent.focusRing` → `var(--accent-strong)`) and
 * render at least 44 × 44 CSS px. Motion is Chakra's Dialog presence only,
 * neutralized by `_motionReduce`.
 */

import React, { useEffect, useRef } from 'react';
import { Box, Button, Dialog, HStack, Icon, Text } from '@chakra-ui/react';
import { LuShieldAlert } from 'react-icons/lu';

import { tint } from '../utils/colorTint';

/** The dialog's title (also its accessible name, via `aria-labelledby`). */
export const THIRD_PARTY_WARNING_TITLE = 'Third-party apps are insecure';

/** The warning sentence (the bare body in the install context). */
export const THIRD_PARTY_WARNING_BODY =
  'Third-party apps run code Fredo did not write or review. Installing or opening one is an insecure activity — check the app before you install or open it.';

/** The acknowledge control's visible label (also its accessible name). */
export const THIRD_PARTY_WARNING_ACKNOWLEDGE_LABEL = 'I understand, continue';

/** The decline control's visible label (also its accessible name). */
export const THIRD_PARTY_WARNING_DECLINE_LABEL = 'Cancel';

/** The settings decline strip's visible sentence (after a declined install). */
export const THIRD_PARTY_INSTALL_DECLINED_SENTENCE =
  'Nothing was installed — you declined the third-party app warning.';

/** The launcher decline strip's visible sentence (after a declined open / send-over). */
export const THIRD_PARTY_OPEN_DECLINED_SENTENCE =
  'The app was not opened — you declined the third-party app warning.';

/** The heading element id — the `aria-labelledby` target (distinct from test ids). */
export const THIRD_PARTY_WARNING_TITLE_ID = 'third-party-warning-heading';

/** The body element id — the `aria-describedby` target (distinct from test ids). */
export const THIRD_PARTY_WARNING_BODY_ID = 'third-party-warning-description';

/** Which host opened the gate. */
export type ThirdPartyWarningContext = 'install' | 'open';

/**
 * The ONE body-copy derivation shared by both hosts.
 *
 * `context === 'open'` with a non-blank `appName` composes
 * `appName + ' is a third-party app. ' + THIRD_PARTY_WARNING_BODY`; the install
 * context (or a blank/absent name, defensively) degrades to the bare body
 * constant — never the literal word `undefined`.
 */
export function thirdPartyWarningBody(
  context: ThirdPartyWarningContext,
  appName?: string,
): string {
  if (context === 'open' && typeof appName === 'string' && appName.trim() !== '') {
    return `${appName} is a third-party app. ${THIRD_PARTY_WARNING_BODY}`;
  }
  return THIRD_PARTY_WARNING_BODY;
}

export interface ThirdPartyWarningDialogProps {
  /** When false the component renders `null` (no DOM, no trap, no focusable node). */
  open: boolean;
  /** `'install'` is the pre-picker settings warning; `'open'` names the application. */
  context: ThirdPartyWarningContext;
  /** Present for context `'open'`; absent for the pre-picker install warning. */
  appName?: string;
  /** While true both controls are disabled and Escape/backdrop are ignored. */
  busy?: boolean;
  /** Explicit acknowledge control ONLY. */
  onAcknowledge: () => void;
  /** Decline AND dismiss (Escape / backdrop close) route here — never `onAcknowledge`. */
  onDecline: () => void;
}

export const ThirdPartyWarningDialog: React.FC<ThirdPartyWarningDialogProps> = ({
  open,
  context,
  appName,
  busy = false,
  onAcknowledge,
  onDecline,
}) => {
  const declineRef = useRef<HTMLButtonElement | null>(null);

  // Deterministic focus contract: decline wins even after Ark's mount focus.
  useEffect(() => {
    if (!open) return;
    const frame = window.requestAnimationFrame(() => declineRef.current?.focus());
    return () => window.cancelAnimationFrame(frame);
  }, [open]);

  if (!open) return null;

  return (
    <Dialog.Root
      open={open}
      role="alertdialog"
      ids={{ title: THIRD_PARTY_WARNING_TITLE_ID }}
      trapFocus
      // Ark defaults `closeOnInteractOutside` to false for `role="alertdialog"`;
      // the contract requires backdrop dismissal to route to `onDecline`, so it
      // is enabled explicitly (Escape is enabled by default).
      closeOnInteractOutside
      initialFocusEl={() => declineRef.current}
      onOpenChange={(details) => {
        if (!details.open && !busy) onDecline();
      }}
    >
      <Dialog.Backdrop bg="overlay.scrim" />
      <Dialog.Positioner>
        <Dialog.Content
          data-testid="third-party-warning-dialog"
          aria-modal="true"
          aria-labelledby={THIRD_PARTY_WARNING_TITLE_ID}
          aria-describedby={THIRD_PARTY_WARNING_BODY_ID}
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
              id={THIRD_PARTY_WARNING_TITLE_ID}
              data-testid="third-party-warning-title"
              color="fg.default"
              fontSize="md"
              fontWeight="600"
            >
              {THIRD_PARTY_WARNING_TITLE}
            </Dialog.Title>
          </Dialog.Header>

          <Dialog.Body p={0} mt={3}>
            <Box
              bg={tint('var(--status-warning)', 10)}
              borderWidth="1px"
              borderStyle="solid"
              borderColor="border.default"
              borderRadius="md"
              px={3}
              py={2.5}
            >
              <HStack align="flex-start" gap={2}>
                <Icon
                  as={LuShieldAlert}
                  boxSize="4"
                  color="var(--status-warning)"
                  aria-hidden="true"
                  flexShrink={0}
                  mt="0.5"
                />
                <Text
                  data-testid="third-party-warning-body"
                  id={THIRD_PARTY_WARNING_BODY_ID}
                  fontSize="sm"
                  color="fg.default"
                  lineHeight="short"
                >
                  {thirdPartyWarningBody(context, appName)}
                </Text>
              </HStack>
            </Box>
          </Dialog.Body>

          <Dialog.Footer p={0} mt={4}>
            <HStack justify="flex-end" gap={2} w="100%">
              <Button
                ref={declineRef}
                type="button"
                data-testid="third-party-warning-decline"
                variant="outline"
                size="sm"
                minH="44px"
                minW="44px"
                px={4}
                disabled={busy}
                onClick={onDecline}
              >
                {THIRD_PARTY_WARNING_DECLINE_LABEL}
              </Button>
              <Button
                type="button"
                data-testid="third-party-warning-acknowledge"
                size="sm"
                minH="44px"
                minW="44px"
                px={4}
                bg="var(--accent-primary)"
                color="var(--accent-contrast)"
                _hover={{ opacity: 0.9 }}
                loading={busy}
                disabled={busy}
                onClick={() => {
                  if (!busy) onAcknowledge();
                }}
              >
                {THIRD_PARTY_WARNING_ACKNOWLEDGE_LABEL}
              </Button>
            </HStack>
          </Dialog.Footer>
        </Dialog.Content>
      </Dialog.Positioner>
    </Dialog.Root>
  );
};
