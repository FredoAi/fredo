/**
 * BackgroundSettings — Settings → Appearance "Desktop Background" group
 * (Spec #2899 ST-4).
 *
 * A labeled thumbnail gallery (`role="radiogroup"`): every tile renders the
 * descriptor's OWN registry `css` at thumbnail scale, so the thumbnail IS the
 * result and cannot lie — the chooser and the shell backdrop consume ONE recipe
 * (NFR-6 analogue). Selection is IMMEDIATE-APPLY: the control writes straight
 * through the module-scoped `selectBackground` store and registers NO
 * `useSettingsSave` fn, so the Appearance pane keeps no Save footer — the same
 * pattern as the Theme Preset selector and `DockPositionSettings`
 * (`DockPositionSettings.tsx:15-16`).
 *
 * Spec #2915 ST-4 adds the engine-backed Life tile (a STATIC SVG "founder frame"
 * thumbnail — the automaton never runs in the chooser) and the always-visible
 * CC BY-SA 3.0 licence notice under the grid.
 *
 * Keyboard (standard radiogroup): roving tabindex — the selected tile is
 * `tabIndex={0}`, all others `-1`, so Tab enters/leaves the group as one stop.
 * Arrow Left/Right move by one, Arrow Up/Down by one grid row (columns are
 * measured from the rendered layout), Home/End jump to the ends — each moves
 * focus AND selects. Tiles are real `<button>` elements, so Space/Enter
 * activation is native.
 *
 * Import discipline (Architect-binding, mirrors `DockPositionSettings.tsx:18-24`):
 * this component is HOME-owned and imports the sibling registry/store, the
 * shared `tint()`-based recipes, Chakra primitives, AND the shared Settings
 * section design language (`SettingsSectionPrimitives`, Spec #3471). It must NOT
 * import from the theming feature (the Appearance pane's colour group is
 * literally called "Backgrounds"; this group is deliberately "Desktop
 * Background" to avoid the collision — `ThemingSettings.tsx`).
 *
 * Spec #3496 ST-1: the local uppercase micro-label is retired in favour of
 * `SettingsSectionGroup` (`<h3>Desktop Background</h3>`) + the shell-headed
 * section description line (`SettingsSectionHeader variant="description-only"`,
 * `appearance-section-description`), so Appearance reads `h2 → description →
 * h3` on the shared language with exactly one section-description line.
 *
 * Spec #3556 ST-4 (plan R-1.3 / R-1.4 / R-3.4):
 *   - ONE `SettingsStatusRegion` (`desktop-background-status`) mounted from
 *     first paint inside the group, after the defaults row, reporting the REAL
 *     `SettingsWriteResult` — `Saving…` in flight, `Saved` on success,
 *     `Couldn't save this setting: <error>` with `tone="alert"` on failure.
 *   - the section reset row (`desktop-background-reset`, the LAST row of the
 *     group, after the licence notice and the motion-status line) restores
 *     `DEFAULT_BACKGROUND_ID` ('none') through `selectBackground`, disabled
 *     while the selection already IS the default.
 *   - every tile selection and the reset route through ONE `useSettingsWrite`
 *     controller (`source` attributes the line to the initiating control); a
 *     default reset is never a destructive action (no `confirmLabel`, no
 *     `acknowledgeLabel`).
 */

import React, { useCallback, useEffect, useRef } from 'react';
import { Box, Text } from '@chakra-ui/react';
import { LuCheck } from 'react-icons/lu';
import {
  SettingsResetButton,
  SettingsSectionGroup,
  SettingsSectionHeader,
  SettingsSettingRow,
} from '../../../settings-app/components/SettingsSectionPrimitives';
import { SettingsStatusRegion } from '../../../settings-app/components/SettingsSectionStates';
import {
  SETTINGS_SAVED_FEEDBACK,
  SETTINGS_SAVING_FEEDBACK,
  settingsWriteErrorText,
  useSettingsWrite,
} from '../../../settings/useSettingsWrite';
import type { SettingsWriteResult } from '../../../settings';
import {
  BACKGROUND_DESCRIPTORS,
  LIFE_BACKGROUND,
  NONE_BACKGROUND,
  getBackgroundDescriptor,
  type BackgroundId,
} from './backgroundRegistry';
import {
  DEFAULT_BACKGROUND_ID,
  hydrateBackground,
  selectBackground,
  useBackgroundId,
} from './backgroundStore';
import { layerBoxStyle, useBackgroundMotion } from './backgroundMotion';
import { LIFE_ATTRIBUTION } from './life/lifeConstants';
import { LifeThumbnail } from './life/LifeThumbnail';

/**
 * Chooser order: the shipped `None` first (the default), then the six procedural
 * recipes, then the engine-backed Life surface (Spec #2915 ST-4). Life is
 * appended HERE rather than into `BACKGROUND_DESCRIPTORS` so the six-recipe (≥1
 * layer / descriptor) registry pins stay byte-identical.
 */
const BACKGROUND_OPTIONS = [NONE_BACKGROUND, ...BACKGROUND_DESCRIPTORS, LIFE_BACKGROUND] as const;

/** The always-visible licence notice — also the Life tile's `aria-describedby` target. */
const LIFE_ATTRIBUTION_ID = 'desktop-background-life-attribution';

/** The Life tile's accessible description (its NAME stays `Life`). */
const LIFE_DESCRIPTION = "Living Conway's Game of Life";

/** The section reset row's label (visible + accessible name of the trigger). */
const BACKGROUND_RESET_LABEL = 'Reset Desktop Background to None';

/** The defaults row's copy (Copy appendix, verbatim). */
const BACKGROUND_RESET_ROW_LABEL = 'Desktop Background defaults';
const BACKGROUND_RESET_ROW_DESCRIPTION = 'Restore the desktop background to its default (None).';

/** Names Block: the two controls that issue a background write (line attribution). */
type BackgroundWriteSource = 'backgroundSelect' | 'backgroundReset';

/**
 * Number of rendered grid columns, measured from the live layout (the grid is
 * `repeat(auto-fill, minmax(108px, 1fr))`, so the column count is responsive).
 * Tiles sharing the first tile's `offsetTop` are the first row.
 */
function countColumns(tiles: Array<HTMLElement | null>): number {
  const present = tiles.filter((tile): tile is HTMLElement => tile !== null);
  const firstTop = present[0]?.offsetTop;
  let columns = 0;
  for (const tile of present) {
    if (tile.offsetTop === firstTop) columns += 1;
    else break;
  }
  return Math.max(1, columns);
}

export const BackgroundSettings: React.FC = () => {
  const backgroundId = useBackgroundId();
  const motion = useBackgroundMotion();
  const tileRefs = useRef<Array<HTMLElement | null>>([]);
  // ONE controller for the whole section: every tile write and the section
  // reset settle into the same status region (R-3.4).
  const { status, error, source, run } = useSettingsWrite();

  // Restore the persisted selection at first consumer mount. Idempotent (runs
  // once module-wide) and dirty-guarded — a late hydration read can never
  // overwrite an in-flight user selection (mirrors `DockPositionSettings:80-82`).
  useEffect(() => {
    void hydrateBackground();
  }, []);

  /**
   * Run ONE background write through the shared controller. `run` never
   * rejects; the write itself moves the module store synchronously inside
   * `selectBackground`, so the selected tile still repaints on the same tick.
   */
  const runBackground = useCallback(
    (write: () => Promise<SettingsWriteResult>, writeSource: BackgroundWriteSource): void => {
      void run(write, writeSource);
    },
    [run],
  );

  const select = useCallback(
    (id: BackgroundId): void => {
      runBackground(() => selectBackground(id), 'backgroundSelect');
    },
    [runBackground],
  );

  const handleReset = useCallback((): void => {
    runBackground(() => selectBackground(DEFAULT_BACKGROUND_ID), 'backgroundReset');
  }, [runBackground]);

  const moveFocusAndSelect = useCallback(
    (index: number): void => {
      const clamped = Math.max(0, Math.min(BACKGROUND_OPTIONS.length - 1, index));
      tileRefs.current[clamped]?.focus();
      select(BACKGROUND_OPTIONS[clamped].id);
    },
    [select],
  );

  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLElement>, index: number): void => {
      switch (event.key) {
        case 'ArrowRight':
          event.preventDefault();
          moveFocusAndSelect(index + 1);
          break;
        case 'ArrowLeft':
          event.preventDefault();
          moveFocusAndSelect(index - 1);
          break;
        case 'ArrowDown':
          event.preventDefault();
          moveFocusAndSelect(index + countColumns(tileRefs.current));
          break;
        case 'ArrowUp':
          event.preventDefault();
          moveFocusAndSelect(index - countColumns(tileRefs.current));
          break;
        case 'Home':
          event.preventDefault();
          moveFocusAndSelect(0);
          break;
        case 'End':
          event.preventDefault();
          moveFocusAndSelect(BACKGROUND_OPTIONS.length - 1);
          break;
        default:
          break;
      }
    },
    [moveFocusAndSelect],
  );

  // Settled-outcome copy on the ONE section status region (R-3.4): `Saving…`
  // in flight, `Saved` on success, `Couldn't save this setting: <error>`
  // verbatim with `tone="alert"` on failure. A later success clears the prior
  // error because the controller replaces the whole state on every settle.
  const regionMessage =
    status === 'error' && error !== null
      ? settingsWriteErrorText(error)
      : status === 'saving'
        ? SETTINGS_SAVING_FEEDBACK
        : status === 'saved'
          ? SETTINGS_SAVED_FEEDBACK
          : null;
  const regionTone = status === 'error' ? 'alert' : 'status';

  // The reset row's own feedback / error slot (attributed to the reset write —
  // a faster tile write in flight must not paint this row's line).
  const resetFeedback =
    source === 'backgroundReset' && status === 'saving'
      ? SETTINGS_SAVING_FEEDBACK
      : source === 'backgroundReset' && status === 'saved'
        ? SETTINGS_SAVED_FEEDBACK
        : undefined;
  const resetError =
    source === 'backgroundReset' && status === 'error' && error !== null
      ? settingsWriteErrorText(error)
      : undefined;
  const resetDisabled = backgroundId === DEFAULT_BACKGROUND_ID;

  return (
    <Box p={6}>
      {/* Appearance is a shell-headed section (`heading: 'shell'`), so the shell
          owns the `<h2>Appearance</h2>` and this is the ONE description line for
          the section (Spec #3496 ST-1). `ThemingSettings` renders after this as
          the `theming.appearance` in-section contribution and adds NO second
          description. */}
      <SettingsSectionHeader
        variant="description-only"
        title="Appearance"
        description="Choose the desktop background, then restyle Fredo's colours and fonts."
        descriptionTestId="appearance-section-description"
      />
      <SettingsSectionGroup
        title="Desktop Background"
        description="Renders behind your windows and never blocks clicks."
      >
        <Box
          role="radiogroup"
          aria-label="Desktop Background"
          data-testid="desktop-background-chooser"
          display="grid"
          gridTemplateColumns="repeat(auto-fill, minmax(108px, 1fr))"
          gap="10px"
        >
          {BACKGROUND_OPTIONS.map((option, index) => {
            const selected = option.id === backgroundId;
            const isLife = option.id === 'life';
            return (
              <Box
                key={option.id}
                as="button"
                role="radio"
                aria-checked={selected}
                aria-label={option.label}
                aria-description={isLife ? LIFE_DESCRIPTION : undefined}
                aria-describedby={isLife ? LIFE_ATTRIBUTION_ID : undefined}
                data-testid={`desktop-background-option-${option.id}`}
                data-selected={selected ? 'true' : 'false'}
                tabIndex={selected ? 0 : -1}
                ref={(node: HTMLElement | null) => {
                  tileRefs.current[index] = node;
                }}
                onClick={() => select(option.id)}
                onKeyDown={(event) => handleKeyDown(event, index)}
                position="relative"
                p={0}
                w="100%"
                borderRadius="md"
                overflow="hidden"
                bg="var(--card-bg)"
                border="1px solid"
                borderColor={selected ? 'var(--accent-strong)' : 'var(--border-color)'}
                boxShadow={selected ? '0 0 0 1px var(--accent-strong)' : 'none'}
                cursor="pointer"
                transition="border-color 120ms, box-shadow 120ms"
                _motionReduce={{ transition: 'none', animation: 'none' }}
                _hover={{ borderColor: 'var(--accent-primary)', bg: 'var(--hover-bg)' }}
                _focusVisible={{ outline: '2px solid var(--accent-strong)', outlineOffset: '2px' }}
              >
                {/* Live preview — the tile IS the result: the descriptor's own
                    ground + layers at 16/10 scale, rendered STATICALLY (no
                    animation on the thumbnail — ST-2), decorative + non-interactive.
                    The engine-backed Life kind paints its static SVG "founder frame"
                    here instead: the automaton NEVER runs in the chooser. */}
                <Box
                  aria-hidden="true"
                  pointerEvents="none"
                  position="relative"
                  w="100%"
                  overflow="hidden"
                  borderBottom="1px solid"
                  borderColor="var(--border-color)"
                  css={{ aspectRatio: '16 / 10', ...getBackgroundDescriptor(option.id).css }}
                >
                  {isLife && <LifeThumbnail />}
                  {getBackgroundDescriptor(option.id).layers.map((layer) => (
                    <Box
                      key={layer.id}
                      data-background-layer={layer.id}
                      position="absolute"
                      pointerEvents="none"
                      css={{ ...layer.css, ...layerBoxStyle(layer) }}
                    />
                  ))}
                </Box>
                <Text
                  data-testid={option.id === 'none' ? 'desktop-background-none' : undefined}
                  fontSize="xs"
                  color={selected ? 'var(--text-primary)' : 'var(--text-secondary)'}
                  textAlign="center"
                  py={1}
                  lineHeight="short"
                >
                  {option.label}
                </Text>
                {selected && (
                  <Box
                    position="absolute"
                    top="6px"
                    right="6px"
                    boxSize="14px"
                    borderRadius="full"
                    bg="var(--accent-primary)"
                    display="flex"
                    alignItems="center"
                    justifyContent="center"
                    pointerEvents="none"
                    aria-hidden="true"
                  >
                    <LuCheck size={10} color="var(--accent-contrast)" />
                  </Box>
                )}
              </Box>
            );
          })}
        </Box>
        {/* CC BY-SA 3.0 licence notice for the curated Life Lexicon pattern set
            (Spec #2915). ALWAYS rendered — it accompanies the shipped patterns,
            independent of the current selection — and it stays OUTSIDE the inert
            backdrop so it is legible and AT-reachable. The Life tile references it
            through `aria-describedby`. */}
        <Text
          id={LIFE_ATTRIBUTION_ID}
          data-testid={LIFE_ATTRIBUTION_ID}
          fontSize="xs"
          color="var(--text-secondary)"
          mt={3}
          lineHeight="short"
        >
          {LIFE_ATTRIBUTION}
        </Text>
        {/* Display-only motion status (UI/UX §5): not a control, not focusable.
            The OS reduced-motion preference is the only motion off switch. */}
        <Text
          data-testid="desktop-background-motion-status"
          data-motion={motion}
          fontSize="xs"
          color="var(--text-secondary)"
          mt={1}
          lineHeight="short"
        >
          {motion === 'animated' ? 'Motion: on' : 'Motion: off (system reduced motion)'}
        </Text>
        {/* Spec #3556 ST-4 (R-1.3): the section reset row — the LAST row of the
            group, after the licence notice and the motion-status line. The
            background is a single-setting section, so this ONE reset row is both
            its per-control and its section-level reset. Never a destructive
            action: no `confirmLabel`, no `acknowledgeLabel`. */}
        <SettingsSettingRow
          label={BACKGROUND_RESET_ROW_LABEL}
          description={BACKGROUND_RESET_ROW_DESCRIPTION}
          feedback={resetFeedback}
          error={resetError}
          feedbackTestId="desktop-background-reset-feedback"
          errorTestId="desktop-background-reset-error"
        >
          <SettingsResetButton
            variant="text"
            label={BACKGROUND_RESET_LABEL}
            testId="desktop-background-reset"
            disabled={resetDisabled}
            onReset={handleReset}
          />
        </SettingsSettingRow>
        {/* Spec #3556 ST-4 (R-3.4): the ONE section status region — mounted from
            first paint (empty before any write), never unmounted. */}
        <SettingsStatusRegion
          testId="desktop-background-status"
          message={regionMessage}
          tone={regionTone}
        />
      </SettingsSectionGroup>
    </Box>
  );
};
