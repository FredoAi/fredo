/**
 * SettingsSectionStates — the shared Settings section state components
 * (Spec #3471 ST-2; Names Block binding for siblings #3495–#3499).
 *
 * Four components:
 *  - `SettingsLoadingSkeleton` — row-shaped loading skeleton (no Spinner);
 *  - `SettingsEmptyState` — a left-aligned inset empty block;
 *  - `SettingsErrorState` — the shared tinted error block/inline treatment;
 *  - `SettingsStatusRegion` — a persistently mounted, visually hidden live
 *    region for polite/assertive outcome announcements.
 *
 * Token-only paints: semantic tokens and the shared `tint()` helper; zero
 * colour literals. This file is in `AUDITED_FILES`
 * (`SettingsSurface.theming.test.tsx`). Every animated node honours
 * `prefers-reduced-motion` through Chakra's `_motionReduce`.
 */

import React from 'react';
import { Box, HStack, Icon, Skeleton, Text, VStack } from '@chakra-ui/react';
import { LuCircleAlert } from 'react-icons/lu';
import { tint } from '../../../shared/utils/colorTint';

// ── SettingsLoadingSkeleton ───────────────────────────────────────────────────

export interface SettingsLoadingSkeletonProps {
  readonly rows?: number;
  readonly label?: string;
  readonly testId?: string;
}

/**
 * Loading state: `rows` setting-row-shaped skeleton bars inside one
 * `role="status" aria-busy="true"` region. The pulse is opacity only and every
 * bar turns static under reduced motion (`_motionReduce` animation none).
 */
export const SettingsLoadingSkeleton: React.FC<SettingsLoadingSkeletonProps> = ({
  rows = 3,
  label = 'Loading settings',
  testId = 'settings-loading-skeleton',
}) => {
  const count = Number.isFinite(rows) ? Math.max(0, Math.floor(rows)) : 0;

  return (
    <VStack
      data-testid={testId}
      role="status"
      aria-busy="true"
      aria-label={label}
      align="stretch"
      gap={3}
      minW={0}
      w="100%"
    >
      {Array.from({ length: count }, (_, index) => (
        <HStack
          key={index}
          align="center"
          justify="space-between"
          gap={3}
          py={3}
          aria-hidden="true"
        >
          <VStack align="start" gap={1} flex="1" minW={0}>
            <Skeleton height="3.5" width="40%" _motionReduce={{ animation: 'none' }} />
            <Skeleton height="3" width="65%" _motionReduce={{ animation: 'none' }} />
          </VStack>
          <Skeleton
            height="8"
            width="120px"
            borderRadius="md"
            _motionReduce={{ animation: 'none' }}
          />
        </HStack>
      ))}
    </VStack>
  );
};

// ── SettingsEmptyState ────────────────────────────────────────────────────────

export interface SettingsEmptyStateProps {
  readonly title: string;
  readonly description?: string;
  readonly action?: React.ReactNode;
  readonly testId?: string;
}

/**
 * Empty state: a left-aligned inset block (not a centred hero). The title is a
 * `Text`, never a heading element, so the `h2 → h3 → h4` tree is undisturbed.
 */
export const SettingsEmptyState: React.FC<SettingsEmptyStateProps> = ({
  title,
  description,
  action,
  testId = 'settings-empty-state',
}) => (
  <Box
    data-testid={testId}
    bg="bg.subtle"
    border="1px solid"
    borderColor="border.subtle"
    borderRadius="md"
    p={4}
    minW={0}
    w="100%"
  >
    <VStack align="stretch" gap={2} minW={0}>
      <Text fontSize="sm" fontWeight={600} color="fg.default">
        {title}
      </Text>
      {description !== undefined ? (
        <Text fontSize="sm" color="fg.muted" lineHeight="short">
          {description}
        </Text>
      ) : null}
      {action !== undefined && action !== null ? <Box mt={2}>{action}</Box> : null}
    </VStack>
  </Box>
);

// ── SettingsErrorState ────────────────────────────────────────────────────────

export interface SettingsErrorStateProps {
  readonly message: string;
  readonly nextStep?: string;
  readonly detail?: string;
  readonly tone?: 'inline' | 'block';
  readonly role?: 'alert' | 'status';
  readonly testId?: string;
  readonly dataAttributes?: Readonly<Record<string, string>>;
  readonly action?: React.ReactNode;
}

/**
 * The shared error treatment: tinted `tint('var(--status-error)', 10)`
 * background, `status.errorStrong` 1 px border + `LuCircleAlert` icon,
 * `fg.default` message, `fg.muted` mono detail. `dataAttributes` is spread on
 * the root (Credits injects `data-refusal-code` on `credits-link-error`).
 */
export const SettingsErrorState: React.FC<SettingsErrorStateProps> = ({
  message,
  nextStep,
  detail,
  tone = 'block',
  role = 'alert',
  testId = 'settings-error-state',
  dataAttributes,
  action,
}) => (
  <Box
    data-testid={testId}
    role={role}
    aria-live={role === 'alert' ? 'assertive' : 'polite'}
    bg={tint('var(--status-error)', 10)}
    borderWidth="1px"
    borderStyle="solid"
    borderColor="status.errorStrong"
    borderRadius="md"
    px={tone === 'inline' ? 3 : 4}
    py={tone === 'inline' ? 2 : 4}
    minW={0}
    {...dataAttributes}
  >
    <HStack align="flex-start" gap={2} minW={0}>
      <Icon
        as={LuCircleAlert}
        boxSize="4"
        color="status.errorStrong"
        aria-hidden="true"
        flexShrink={0}
        mt="0.5"
      />
      <Box minW={0} flex="1">
        <Text
          fontSize="sm"
          color="fg.default"
          lineHeight="short"
          fontWeight={tone === 'block' ? 500 : 400}
        >
          {message}
        </Text>
        {nextStep !== undefined ? (
          <Text fontSize="sm" color="fg.default" mt={1} lineHeight="short">
            {nextStep}
          </Text>
        ) : null}
        {detail !== undefined ? (
          <Text
            fontSize="xs"
            color="fg.muted"
            fontFamily="mono"
            mt={1}
            wordBreak="break-word"
          >
            {detail}
          </Text>
        ) : null}
        {action !== undefined && action !== null ? <Box mt={3}>{action}</Box> : null}
      </Box>
    </HStack>
  </Box>
);

// ── SettingsStatusRegion ──────────────────────────────────────────────────────

export interface SettingsStatusRegionProps {
  readonly message: string | null;
  readonly tone?: 'status' | 'alert';
  readonly testId?: string;
}

/**
 * Visually hidden, persistently mounted live region. `tone="status"` (default)
 * is polite (`role="status"` + `aria-live="polite"`); `tone="alert"` is
 * assertive (`role="alert"` + `aria-live="assertive"`). Never `display: none`
 * or `visibility: hidden` — both silence the live region.
 */
export const SettingsStatusRegion: React.FC<SettingsStatusRegionProps> = ({
  message,
  tone = 'status',
  testId = 'settings-status-region',
}) => (
  <Box
    data-testid={testId}
    role={tone === 'alert' ? 'alert' : 'status'}
    aria-live={tone === 'alert' ? 'assertive' : 'polite'}
    aria-atomic="true"
    position="absolute"
    width="1px"
    height="1px"
    m="-1px"
    overflow="hidden"
    clip="rect(0, 0, 0, 0)"
    whiteSpace="nowrap"
    borderWidth={0}
  >
    {message ?? ''}
  </Box>
);
