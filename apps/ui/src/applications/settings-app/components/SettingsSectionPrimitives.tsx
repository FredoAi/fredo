/**
 * SettingsSectionPrimitives — the shared Settings section design language
 * (Spec #3471 ST-2; Names Block binding for siblings #3495–#3499).
 *
 * Seven primitives every Settings section composes:
 *  - `SettingsSectionHeader` — the content-mode `<h2>` (or the description-only
 *    line for shell-headed sections whose `<h2>` is owned by the shell);
 *  - `SettingsSectionGroup` — an `<h3>`-headed group with its 12 px body stack;
 *  - `SettingsSettingRow` — a horizontal label/control/reset row;
 *  - `SettingsControlField` — a vertical field (label above control);
 *  - `SettingsAdvancedDisclosure` — a single-level inline disclosure;
 *  - `SettingsResetButton` — a discoverable reset that never discards silently
 *    (icon or text trigger, optional acknowledgement gate);
 *  - `SettingsDestructiveConfirm` — the ONE destructive-confirmation
 *    `alertdialog` (initial focus Cancel, focus return to trigger, explicit
 *    acknowledgement for irreversible actions, inline verbatim error).
 *
 * Token-only paints: semantic tokens (`fg.*`, `bg.*`, `border.*`, `status.*`)
 * and the shared `tint()` helper; zero colour literals. This file is in
 * `AUDITED_FILES` (`SettingsSurface.theming.test.tsx`).
 *
 * Heading scale (composition bound ≤2 levels per file): `h2` (section title)
 * and `h3` (group title) only — a consumer renders the `h4` entries.
 */

import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  Box,
  Button,
  Checkbox,
  Collapsible,
  Dialog,
  Field,
  Heading,
  HStack,
  Icon,
  Portal,
  Text,
  VStack,
} from '@chakra-ui/react';
import { LuChevronDown, LuCircleAlert, LuRotateCcw, LuTriangleAlert } from 'react-icons/lu';
import { settingsAnchorAttributes, type SettingsAnchorProps } from '../settingsCatalog';

// ── SettingsSectionHeader ─────────────────────────────────────────────────────

export interface SettingsSectionHeaderProps {
  readonly title: string;
  readonly description?: string;
  readonly variant?: 'heading' | 'description-only';
  readonly titleTestId?: string;
  readonly descriptionTestId?: string;
}

/**
 * Section header. `variant="heading"` (default) renders the content-mode `<h2>`
 * that `SettingsSectionShell` treats as the section heading (no `id`, no
 * `tabIndex` — the shell owns focus). `variant="description-only"` renders only
 * the muted description under the shell-owned `<h2>`.
 */
export const SettingsSectionHeader: React.FC<SettingsSectionHeaderProps> = ({
  title,
  description,
  variant = 'heading',
  titleTestId = 'settings-section-title',
  descriptionTestId = 'settings-section-description',
}) => {
  if (variant === 'description-only') {
    if (description === undefined) return null;
    return (
      <Text data-testid={descriptionTestId} fontSize="sm" color="fg.muted" pb={4}>
        {description}
      </Text>
    );
  }

  return (
    <VStack align="stretch" gap={1} pb={4} minW={0}>
      <Heading as="h2" data-testid={titleTestId} size="md" fontFamily="heading" color="fg.default">
        {title}
      </Heading>
      {description !== undefined ? (
        <Text data-testid={descriptionTestId} fontSize="sm" color="fg.muted" mt={1}>
          {description}
        </Text>
      ) : null}
    </VStack>
  );
};

// ── SettingsSectionGroup ──────────────────────────────────────────────────────

export interface SettingsSectionGroupProps {
  readonly title: string;
  readonly description?: string;
  readonly children: React.ReactNode;
  readonly testId?: string;
  readonly headingTestId?: string;
  readonly descriptionTestId?: string;
}

/** An `<h3>`-headed group; wraps its children in one 12 px body stack. */
export const SettingsSectionGroup: React.FC<SettingsSectionGroupProps> = ({
  title,
  description,
  children,
  testId,
  headingTestId,
  descriptionTestId,
}) => (
  <Box data-testid={testId} minW={0} w="100%">
    <VStack align="stretch" gap={3} minW={0}>
      <Heading
        as="h3"
        data-testid={headingTestId}
        size="sm"
        fontFamily="heading"
        fontWeight={600}
        color="fg.default"
        m={0}
      >
        {title}
      </Heading>
      {description !== undefined ? (
        <Text data-testid={descriptionTestId} fontSize="sm" color="fg.muted" lineHeight="short">
          {description}
        </Text>
      ) : null}
      <VStack align="stretch" gap={3} minW={0}>
        {children}
      </VStack>
    </VStack>
  </Box>
);

// ── SettingsSettingRow ────────────────────────────────────────────────────────

export interface SettingsSettingRowProps extends SettingsAnchorProps {
  readonly label: React.ReactNode;
  readonly description?: React.ReactNode;
  readonly error?: string;
  readonly feedback?: string;
  readonly reset?: React.ReactNode;
  readonly testId?: string;
  readonly controlTestId?: string;
  readonly errorTestId?: string;
  readonly feedbackTestId?: string;
  readonly children: React.ReactNode;
}

/**
 * Horizontal setting row: label column left, control + optional reset right
 * (stacked under `md`). The root carries `settingsAnchorAttributes(anchorTestId)`
 * AFTER `data-testid={testId}` so a declared catalogue anchor id is the root's
 * `data-testid` and gives it `tabIndex={-1}`.
 */
export const SettingsSettingRow: React.FC<SettingsSettingRowProps> = ({
  anchorTestId,
  label,
  description,
  error,
  feedback,
  reset,
  testId,
  controlTestId,
  errorTestId = 'settings-setting-error',
  feedbackTestId = 'settings-setting-feedback',
  children,
}) => {
  const hasError = typeof error === 'string' && error.length > 0;
  const hasFeedback = typeof feedback === 'string' && feedback.length > 0;

  return (
    <Field.Root invalid={hasError} w="100%" minW={0}>
      <Box
        data-testid={testId}
        {...settingsAnchorAttributes(anchorTestId)}
        display="flex"
        flexWrap="wrap"
        alignItems="flex-start"
        justifyContent="space-between"
        columnGap={3}
        rowGap={1}
        py={3}
        minW={0}
        w="100%"
      >
        <VStack align="start" gap={1} flex="1 1 240px" minW={0}>
          <Field.Label fontSize="sm" fontWeight={500} color="fg.default" mb={0}>
            {label}
          </Field.Label>
          {description !== undefined ? (
            <Text fontSize="sm" color="fg.muted" lineHeight="short">
              {description}
            </Text>
          ) : null}
        </VStack>

        <Box
          data-testid={controlTestId}
          display="flex"
          alignItems="center"
          justifyContent="flex-end"
          gap={2}
          flexShrink={0}
          minW={0}
          flexBasis={{ base: '100%', md: 'auto' }}
        >
          {children}
          {reset}
        </Box>

        {hasError ? (
          <Field.ErrorText
            role="alert"
            data-testid={errorTestId}
            display="flex"
            alignItems="flex-start"
            gap={2}
            mt={1}
            flexBasis="100%"
            color="fg.default"
            fontWeight={400}
          >
            <Icon
              as={LuCircleAlert}
              boxSize="3.5"
              color="status.errorStrong"
              aria-hidden="true"
              flexShrink={0}
              mt="0.5"
            />
            <Text fontSize="sm" color="fg.default" lineHeight="short">
              {error}
            </Text>
          </Field.ErrorText>
        ) : hasFeedback ? (
          <Box role="status" data-testid={feedbackTestId} mt={1} flexBasis="100%">
            <Text fontSize="xs" color="fg.muted">
              {feedback}
            </Text>
          </Box>
        ) : null}
      </Box>
    </Field.Root>
  );
};

// ── SettingsControlField ──────────────────────────────────────────────────────

export interface SettingsControlFieldProps extends SettingsAnchorProps {
  readonly label: React.ReactNode;
  readonly description?: React.ReactNode;
  readonly error?: string;
  readonly feedback?: string;
  readonly required?: boolean;
  readonly testId?: string;
  readonly controlTestId?: string;
  readonly errorTestId?: string;
  readonly feedbackTestId?: string;
  readonly children: React.ReactNode;
}

/**
 * Vertical field: label (with an explicit `(required)` word), optional
 * description, control, then the error and feedback lines. Error takes its own
 * `role="alert"` line; feedback is a polite `role="status"` line.
 */
export const SettingsControlField: React.FC<SettingsControlFieldProps> = ({
  anchorTestId,
  label,
  description,
  error,
  feedback,
  required,
  testId,
  controlTestId,
  errorTestId = 'settings-setting-error',
  feedbackTestId = 'settings-setting-feedback',
  children,
}) => {
  const hasError = typeof error === 'string' && error.length > 0;
  const hasFeedback = typeof feedback === 'string' && feedback.length > 0;

  return (
    <Field.Root invalid={hasError} required={Boolean(required)} w="100%" minW={0}>
      <VStack
        data-testid={testId}
        {...settingsAnchorAttributes(anchorTestId)}
        align="stretch"
        gap={1}
        minW={0}
        w="100%"
      >
        <Field.Label fontSize="sm" fontWeight={500} color="fg.default" mb={0}>
          {label}
          {required ? (
            <Text as="span" fontSize="xs" fontWeight={400} color="fg.muted">
              {' '}
              (required)
            </Text>
          ) : null}
        </Field.Label>
        {description !== undefined ? (
          <Text fontSize="sm" color="fg.muted" lineHeight="short">
            {description}
          </Text>
        ) : null}

        <Box data-testid={controlTestId} w="100%" minW={0}>
          {children}
        </Box>

        {hasError ? (
          <Field.ErrorText
            role="alert"
            data-testid={errorTestId}
            display="flex"
            alignItems="flex-start"
            gap={2}
            mt={1}
            color="fg.default"
            fontWeight={400}
          >
            <Icon
              as={LuCircleAlert}
              boxSize="3.5"
              color="status.errorStrong"
              aria-hidden="true"
              flexShrink={0}
              mt="0.5"
            />
            <Text fontSize="sm" color="fg.default" lineHeight="short">
              {error}
            </Text>
          </Field.ErrorText>
        ) : null}

        {hasFeedback ? (
          <Box role="status" data-testid={feedbackTestId}>
            <Text fontSize="xs" color="fg.muted">
              {feedback}
            </Text>
          </Box>
        ) : null}
      </VStack>
    </Field.Root>
  );
};

// ── SettingsAdvancedDisclosure ────────────────────────────────────────────────

export interface SettingsAdvancedDisclosureProps {
  readonly label?: string;
  readonly description?: string;
  readonly defaultOpen?: boolean;
  readonly children: React.ReactNode;
  readonly testId?: string;
  readonly triggerTestId?: string;
  readonly contentTestId?: string;
}

/**
 * Single-level inline disclosure (Normal + Advanced only — never nest a second
 * disclosure inside its children). Collapsed by default; the trigger's
 * accessible name is its visible label, and `aria-expanded` / `aria-controls`
 * are owned by Chakra's Collapsible machine.
 */
export const SettingsAdvancedDisclosure: React.FC<SettingsAdvancedDisclosureProps> = ({
  label = 'Advanced',
  description,
  defaultOpen = false,
  children,
  testId = 'settings-advanced-disclosure',
  triggerTestId = 'settings-advanced-trigger',
  contentTestId = 'settings-advanced-content',
}) => {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <Collapsible.Root
      open={open}
      onOpenChange={(details) => setOpen(details.open)}
      unmountOnExit
    >
      <Box data-testid={testId} w="100%" minW={0}>
        <Collapsible.Trigger
          data-testid={triggerTestId}
          display="flex"
          w="100%"
          minH="32px"
          alignItems="center"
          justifyContent="space-between"
          gap={2}
          px={2}
          py={2}
          cursor="pointer"
          bg="transparent"
          color="fg.default"
          border="1px solid"
          borderColor="border.subtle"
          borderRadius="md"
          _hover={{ bg: 'bg.hover' }}
        >
          <Text as="span" fontSize="sm" fontWeight={600} color="fg.default">
            {label}
          </Text>
          <Icon
            as={LuChevronDown}
            boxSize="4"
            color="fg.muted"
            aria-hidden="true"
            transform={open ? 'rotate(180deg)' : 'rotate(0deg)'}
            transition="transform 150ms ease"
            _motionReduce={{ transition: 'none', animation: 'none' }}
          />
        </Collapsible.Trigger>

        {description !== undefined ? (
          <Text fontSize="xs" color="fg.muted" mt={1}>
            {description}
          </Text>
        ) : null}

        <Collapsible.Content
          data-testid={contentTestId}
          _motionReduce={{ transition: 'none', animation: 'none' }}
        >
          <Box
            minW={0}
            pl={4}
            pt={2}
            borderLeft="2px solid"
            borderColor="border.subtle"
          >
            <VStack align="stretch" gap={3} minW={0}>
              {children}
            </VStack>
          </Box>
        </Collapsible.Content>
      </Box>
    </Collapsible.Root>
  );
};

// ── SettingsResetButton ───────────────────────────────────────────────────────

/**
 * The accessible name (and visible label, for `variant="text"`) of a
 * section-level "reset to defaults" control.
 */
export const SETTINGS_SECTION_RESET_LABEL = 'Reset section to defaults';

export interface SettingsResetButtonProps {
  readonly label: string;
  readonly onReset: () => void | Promise<void>;
  readonly confirmLabel?: string;
  readonly confirmMessage?: string;
  readonly acknowledgeLabel?: string;
  readonly variant?: 'icon' | 'text';
  readonly testId?: string;
  readonly confirmDialogTestId?: string;
  readonly confirmCancelTestId?: string;
  readonly confirmTestId?: string;
  readonly confirmAckTestId?: string;
  readonly disabled?: boolean;
}

/**
 * Discoverable reset affordance. Without `confirmLabel` one activation calls
 * `onReset` exactly once. With `confirmLabel` activation opens a Chakra
 * `role="alertdialog"` confirmation whose initial focus is Cancel, whose
 * Confirm button calls `onReset` at most once (disabled until the optional
 * `acknowledgeLabel` checkbox is checked), and whose close returns focus to
 * the trigger (or the section `h2` when the trigger is disconnected). It never
 * discards a value silently and never shows a spinner.
 */
export const SettingsResetButton: React.FC<SettingsResetButtonProps> = ({
  label,
  onReset,
  confirmLabel,
  confirmMessage,
  acknowledgeLabel,
  variant = 'icon',
  testId = 'settings-reset-button',
  confirmDialogTestId = 'settings-reset-dialog',
  confirmCancelTestId = 'settings-reset-cancel',
  confirmTestId = 'settings-reset-confirm',
  confirmAckTestId = 'settings-reset-ack',
  disabled = false,
}) => {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [acked, setAcked] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const cancelRef = useRef<HTMLButtonElement | null>(null);
  const confirmedRef = useRef(false);
  const wasOpenRef = useRef(false);
  const titleId = useId();
  const hasConfirm = confirmLabel !== undefined && confirmLabel.length > 0;
  const hasAck = acknowledgeLabel !== undefined && acknowledgeLabel.length > 0;

  const handleTrigger = useCallback(() => {
    if (disabled) return;
    if (hasConfirm) {
      confirmedRef.current = false;
      setAcked(false);
      setDialogOpen(true);
    } else {
      void onReset();
    }
  }, [disabled, hasConfirm, onReset]);

  const closeDialog = useCallback(() => {
    setDialogOpen(false);
  }, []);

  const handleConfirm = useCallback(() => {
    if (confirmedRef.current) return;
    if (hasAck && !acked) return;
    confirmedRef.current = true;
    setDialogOpen(false);
    void onReset();
  }, [acked, hasAck, onReset]);

  useEffect(() => {
    if (dialogOpen) {
      wasOpenRef.current = true;
      const frame = window.requestAnimationFrame(() => cancelRef.current?.focus());
      return () => window.cancelAnimationFrame(frame);
    }
    if (wasOpenRef.current) {
      wasOpenRef.current = false;
      const trigger = triggerRef.current;
      const target = trigger?.isConnected ? trigger : document.querySelector<HTMLElement>('h2');
      target?.focus();
    }
    return undefined;
  }, [dialogOpen]);

  return (
    <>
      {variant === 'text' ? (
        <Button
          ref={triggerRef}
          type="button"
          variant="outline"
          size="xs"
          data-testid={testId}
          title={label}
          disabled={disabled}
          onClick={handleTrigger}
          minH="32px"
          borderRadius="md"
        >
          {label}
        </Button>
      ) : (
        <Button
          ref={triggerRef}
          type="button"
          variant="ghost"
          data-testid={testId}
          aria-label={label}
          title={label}
          disabled={disabled}
          onClick={handleTrigger}
          minW="24px"
          minH="24px"
          p={1}
          borderRadius="md"
          color="fg.muted"
          bg="transparent"
          cursor="pointer"
          _hover={{ bg: 'bg.hover', color: 'fg.default' }}
          _active={{ bg: 'bg.muted', color: 'fg.default' }}
          _disabled={{ color: 'fg.subtle', borderColor: 'border.subtle', cursor: 'not-allowed' }}
        >
          <Icon as={LuRotateCcw} boxSize="3.5" aria-hidden="true" />
        </Button>
      )}

      {hasConfirm ? (
        <Dialog.Root
          open={dialogOpen}
          onOpenChange={(details) => {
            if (!details.open) closeDialog();
          }}
          role="alertdialog"
          ids={{ title: titleId }}
          initialFocusEl={() => cancelRef.current}
          finalFocusEl={() => {
            const trigger = triggerRef.current;
            return trigger?.isConnected ? trigger : document.querySelector<HTMLElement>('h2');
          }}
        >
          <Portal>
            <Dialog.Backdrop bg="overlay.scrim" _motionReduce={{ transition: 'none', animation: 'none' }} />
            <Dialog.Positioner>
              <Dialog.Content
                data-testid={confirmDialogTestId}
                aria-labelledby={titleId}
                aria-modal="true"
                bg="bg.surface"
                border="1px solid"
                borderColor="border.default"
                borderRadius="md"
                p={4}
                maxW="100%"
                _motionReduce={{ transition: 'none', animation: 'none' }}
              >
                <Dialog.Header p={0}>
                  <Dialog.Title
                    as="div"
                    id={titleId}
                    color="fg.default"
                    fontSize="md"
                    fontWeight={600}
                  >
                    {label}
                  </Dialog.Title>
                </Dialog.Header>
                <Dialog.Body p={0} mt={3}>
                  <VStack align="stretch" gap={2}>
                    {confirmMessage !== undefined ? (
                      <Text fontSize="sm" color="fg.default" lineHeight="short">
                        {confirmMessage}
                      </Text>
                    ) : (
                      <Text fontSize="sm" color="fg.muted" lineHeight="short">
                        This restores the default value.
                      </Text>
                    )}
                    {hasAck ? (
                      <Checkbox.Root
                        checked={acked}
                        // Spec #3526 retry round 2 — 24 px target floor on the
                        // acknowledgement label row (context-only 20×20 Control).
                        minH="24px"
                        onCheckedChange={(details) => setAcked(Boolean(details.checked))}
                      >
                        <Checkbox.HiddenInput data-testid={confirmAckTestId} />
                        <Checkbox.Control />
                        <Checkbox.Label fontSize="sm">{acknowledgeLabel}</Checkbox.Label>
                      </Checkbox.Root>
                    ) : null}
                  </VStack>
                </Dialog.Body>
                <Dialog.Footer p={0} mt={4} gap={2}>
                  <HStack justify="flex-end" gap={2} w="100%">
                    <Button
                      ref={cancelRef}
                      type="button"
                      variant="outline"
                      data-testid={confirmCancelTestId}
                      minH="32px"
                      onClick={closeDialog}
                    >
                      Cancel
                    </Button>
                    <Button
                      type="button"
                      data-testid={confirmTestId}
                      minH="32px"
                      disabled={hasAck && !acked}
                      bg="status.errorTint"
                      color="fg.default"
                      borderWidth="1px"
                      borderStyle="solid"
                      borderColor="status.errorStrong"
                      _hover={{ bg: 'status.errorTint' }}
                      onClick={handleConfirm}
                    >
                      {confirmLabel}
                    </Button>
                  </HStack>
                </Dialog.Footer>
              </Dialog.Content>
            </Dialog.Positioner>
          </Portal>
        </Dialog.Root>
      ) : null}
    </>
  );
};

// ── SettingsDestructiveConfirm ────────────────────────────────────────────────

export interface SettingsDestructiveConfirmProps {
  readonly open: boolean;
  readonly title: string;
  readonly consequence: string;
  readonly acknowledgeLabel?: string;
  readonly confirmLabel: string;
  readonly cancelLabel?: string;
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
  readonly triggerRef: React.RefObject<HTMLElement | null>;
  readonly busy?: boolean;
  readonly error?: string;
  readonly testId?: string;
  readonly titleTestId?: string;
  readonly consequenceTestId?: string;
  readonly ackTestId?: string;
  readonly cancelTestId?: string;
  readonly confirmTestId?: string;
  readonly errorTestId?: string;
}

/**
 * The ONE destructive-confirmation primitive: a `role="alertdialog"` modal
 * whose initial focus is Cancel, whose confirm is gated on the optional
 * `acknowledgeLabel` checkbox (for irreversible actions) and invokes
 * `onConfirm` at most once, whose Cancel/Escape/dismiss calls `onCancel` and
 * performs nothing, and whose close returns focus to the opening trigger (or
 * the section `h2` when the trigger is disconnected). While `busy` both
 * buttons are disabled and dismissal is suppressed.
 */
export const SettingsDestructiveConfirm: React.FC<SettingsDestructiveConfirmProps> = ({
  open,
  title,
  consequence,
  acknowledgeLabel,
  confirmLabel,
  cancelLabel = 'Cancel',
  onConfirm,
  onCancel,
  triggerRef,
  busy = false,
  error,
  testId = 'settings-destructive-confirm',
  titleTestId = 'settings-destructive-title',
  consequenceTestId = 'settings-destructive-consequence',
  ackTestId = 'settings-destructive-ack',
  cancelTestId = 'settings-destructive-cancel',
  confirmTestId = 'settings-destructive-confirm-run',
  errorTestId = 'settings-destructive-error',
}) => {
  const [acked, setAcked] = useState(false);
  const cancelRef = useRef<HTMLButtonElement | null>(null);
  const confirmedRef = useRef(false);
  const wasOpenRef = useRef(false);
  const titleId = useId();
  const hasAck = acknowledgeLabel !== undefined && acknowledgeLabel.length > 0;
  const hasError = typeof error === 'string' && error.length > 0;

  useEffect(() => {
    if (open) {
      setAcked(false);
      confirmedRef.current = false;
    }
  }, [open]);

  useEffect(() => {
    if (open) {
      wasOpenRef.current = true;
      const frame = window.requestAnimationFrame(() => cancelRef.current?.focus());
      return () => window.cancelAnimationFrame(frame);
    }
    if (wasOpenRef.current) {
      wasOpenRef.current = false;
      const trigger = triggerRef.current;
      const target = trigger?.isConnected ? trigger : document.querySelector<HTMLElement>('h2');
      target?.focus();
    }
    return undefined;
  }, [open, triggerRef]);

  const handleCancel = useCallback(() => {
    if (busy) return;
    onCancel();
  }, [busy, onCancel]);

  const handleConfirm = useCallback(() => {
    if (confirmedRef.current || busy) return;
    if (hasAck && !acked) return;
    confirmedRef.current = true;
    onConfirm();
  }, [acked, busy, hasAck, onConfirm]);

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(details) => {
        if (!details.open) handleCancel();
      }}
      role="alertdialog"
      ids={{ title: titleId }}
      initialFocusEl={() => cancelRef.current}
      finalFocusEl={() => {
        const trigger = triggerRef.current;
        return trigger?.isConnected ? trigger : document.querySelector<HTMLElement>('h2');
      }}
    >
      <Portal>
        <Dialog.Backdrop bg="overlay.scrim" _motionReduce={{ transition: 'none', animation: 'none' }} />
        <Dialog.Positioner>
          <Dialog.Content
            data-testid={testId}
            aria-labelledby={titleId}
            aria-modal="true"
            bg="bg.surface"
            border="1px solid"
            borderColor="border.default"
            borderRadius="md"
            p={4}
            maxW="100%"
            _motionReduce={{ transition: 'none', animation: 'none' }}
          >
            <Dialog.Header p={0}>
              <HStack gap={2} align="center">
                <Icon
                  as={LuTriangleAlert}
                  boxSize="4"
                  color="status.errorStrong"
                  aria-hidden="true"
                  flexShrink={0}
                />
                <Dialog.Title
                  as="div"
                  id={titleId}
                  data-testid={titleTestId}
                  color="fg.default"
                  fontSize="md"
                  fontWeight={600}
                >
                  {title}
                </Dialog.Title>
              </HStack>
            </Dialog.Header>
            <Dialog.Body p={0} mt={3}>
              <VStack align="stretch" gap={3}>
                <Dialog.Description
                  data-testid={consequenceTestId}
                  fontSize="sm"
                  lineHeight="short"
                  color="fg.default"
                >
                  {consequence}
                </Dialog.Description>
                {hasAck ? (
                  <Checkbox.Root
                    checked={acked}
                    // Spec #3526 retry round 2 — 24 px target floor on the
                    // acknowledgement label row (context-only 20×20 Control).
                    minH="24px"
                    onCheckedChange={(details) => setAcked(Boolean(details.checked))}
                  >
                    <Checkbox.HiddenInput data-testid={ackTestId} />
                    <Checkbox.Control />
                    <Checkbox.Label fontSize="sm">{acknowledgeLabel}</Checkbox.Label>
                  </Checkbox.Root>
                ) : null}
                {hasError ? (
                  <HStack role="alert" data-testid={errorTestId} gap={2} align="flex-start">
                    <Icon
                      as={LuCircleAlert}
                      boxSize="3.5"
                      color="status.errorStrong"
                      aria-hidden="true"
                      flexShrink={0}
                      mt="0.5"
                    />
                    <Text fontSize="sm" color="fg.default" lineHeight="short">
                      {error}
                    </Text>
                  </HStack>
                ) : null}
              </VStack>
            </Dialog.Body>
            <Dialog.Footer p={0} mt={4} gap={2}>
              <HStack justify="flex-end" gap={2} w="100%">
                <Button
                  ref={cancelRef}
                  type="button"
                  variant="outline"
                  data-testid={cancelTestId}
                  minH="32px"
                  disabled={busy}
                  onClick={handleCancel}
                >
                  {cancelLabel}
                </Button>
                <Button
                  type="button"
                  data-testid={confirmTestId}
                  minH="32px"
                  disabled={busy || (hasAck && !acked)}
                  loading={busy}
                  bg="status.errorTint"
                  color="fg.default"
                  borderWidth="1px"
                  borderStyle="solid"
                  borderColor="status.errorStrong"
                  _hover={{ bg: 'status.errorTint' }}
                  onClick={handleConfirm}
                >
                  {confirmLabel}
                </Button>
              </HStack>
            </Dialog.Footer>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
};
