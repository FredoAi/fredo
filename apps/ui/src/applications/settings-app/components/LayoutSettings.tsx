/**
 * LayoutSettings — Settings → Layout (Spec #2980 ST-2; Spec #3496 ST-3;
 * EARS L1.1–L1.9, X1.1, X2.1, X2.3, X4.1, X4.2).
 *
 * The ONE discoverable place to configure the zone model. Wired into the LIVE
 * shell (`SettingsSurface`) as a STATIC platform section (the Hotkeys
 * precedent) — NOT through feature `hasSettings` discovery. Every control is
 * IMMEDIATE WRITE-THROUGH to the ST-1 module-scoped store (`useZoneLayout()` +
 * the store actions): there is no Save footer and no second config store. The
 * store's own debounced persistence carries the value to `Fredo_layout_zones`.
 *
 * #3496 ST-3 composes this section onto the #3471 shared design language
 * (`SettingsSectionPrimitives` / `SettingsSectionStates`, consumed VERBATIM —
 * never edited): a `description-only` section header (the shell owns the single
 * `<h2>Layout</h2>`, so the retired duplicate `<h3>Layout</h3>` is gone), two
 * `<h3>` groups (`Layout management`, `Layouts`), ONE `Advanced` disclosure
 * holding `Zone gap` + `Activation chord` with per-setting resets, the shared
 * `SettingsStatusRegion`, the ONE shared `SettingsDestructiveConfirm`, and
 * explicit loading / empty / error states derived from the section's own
 * `hydrateZoneLayout()` promise.
 *
 * Retention (X4.1): every shipped testid is preserved on the SAME element class.
 * The four catalogue anchors (`layout-enabled-toggle`, `layout-active-select`,
 * `layout-gap-input`, `layout-chord-select`) ride the CONTROL itself — the
 * hidden `<input>` / `<select>` / `<input>` — so the shell's
 * `querySelector('[data-testid="<anchor>"]').focus()` still lands on a focusable
 * control. The editor (`ZoneLayoutEditor`, ST-3/#2980, ST-4/#3496) opens IN
 * PLACE inside `layout-editor-host`, so the settings sidebar stays reachable and
 * no focus is trapped. The "Active" state is never colour-only (a text pill +
 * `aria-current`).
 *
 * Chord labels are a LOCAL presentational map (no new shared hook/export): the
 * `primary` token is resolved through `platformModifier.ts`'s
 * `resolvePrimaryModifier()`, and each option's accessible name is spelled out
 * ("Control plus Alt"). Presentation is token-first — semantic tokens + CSS
 * vars + the shared `tint()` helper; no hex/rgba literal and never an
 * alpha-append onto a `var()`.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Box,
  Button,
  chakra,
  HStack,
  Icon,
  Input,
  Switch,
  Text,
  VStack,
} from '@chakra-ui/react';
import { LuLayoutGrid, LuPencil, LuPlus, LuTrash2 } from 'react-icons/lu';

import { tint } from '../../../shared/utils/colorTint';
import { selectRecipeWith } from '../../../shared/utils/selectStyles';
import { resolvePrimaryModifier } from '../../../shared/window-system/platformModifier';
import {
  DEFAULT_ZONE_CHORD,
  DEFAULT_ZONE_GAP,
  MAX_ZONE_GAP,
  MIN_ZONE_GAP,
  ZONE_ACTIVATION_CHORDS,
  type ZoneActivationChord,
  type ZoneLayout,
} from '../../../shared/window-system/zoneLayout';
import {
  deleteZoneLayout,
  getZoneLayoutHydrationFailure,
  getZoneLayoutSnapshot,
  hydrateZoneLayout,
  setActiveZoneLayout,
  setZoneChord,
  setZoneGap,
  setZoneLayoutEnabled,
  useZoneLayout,
} from '../../../shared/window-system/zoneLayoutStore';

import {
  SettingsAdvancedDisclosure,
  SettingsControlField,
  SettingsDestructiveConfirm,
  SettingsResetButton,
  SettingsSectionGroup,
  SettingsSectionHeader,
  SettingsSettingRow,
} from './SettingsSectionPrimitives';
import {
  SettingsEmptyState,
  SettingsErrorState,
  SettingsLoadingSkeleton,
  SettingsStatusRegion,
} from './SettingsSectionStates';
import { ZoneLayoutEditor } from './ZoneLayoutEditor';

/** The static Settings sidebar id for the Layout section. */
export const LAYOUT_NAV_ID = 'layout';

/** The select chrome — the ONE shared token recipe (`selectStyles.ts`), never NativeSelect. */
const selectStyles = selectRecipeWith({
  width: 'auto',
  minW: '160px',
  p: 2,
});

/** The section description (the shell owns the `<h2>`; this replaces the duplicate `<h3>Layout</h3>`). */
const SECTION_DESCRIPTION =
  'Arrange windows into zones by dragging them with an activation chord.';

/** The `Layout management` group copy. */
const MANAGEMENT_GROUP_COPY =
  'Turn zone layouts on to park windows side by side; the active layout decides the zones.';

/** The `Layouts` group copy. */
const LIST_GROUP_COPY = 'Each layout is a set of zones you can assign windows to.';

/**
 * The `Advanced` disclosure copy. The two controls behind it fine-tune the
 * behaviour most setups never change; the defaults suit them.
 */
const ADVANCED_DESCRIPTION =
  'Zone gap and activation chord fine-tune zone dragging; the defaults suit most setups.';

/** The visible label + spelled accessible name for one activation chord. */
interface ChordPresentation {
  readonly label: string;
  readonly spelled: string;
}

/**
 * The local presentational chord map — built from the ONE platform rule
 * (`resolvePrimaryModifier` in `shared/window-system/platformModifier`), so
 * "primary" reads as Ctrl on win32/linux and ⌘ on darwin with no second
 * implementation. Iterated in the canonical
 * `ZONE_ACTIVATION_CHORDS` order by the render.
 */
function buildChordPresentation(): Record<ZoneActivationChord, ChordPresentation> {
  const isMeta = resolvePrimaryModifier() === 'meta';
  const primaryLabel = isMeta ? '⌘' : 'Ctrl';
  const primarySpelled = isMeta ? 'Command' : 'Control';
  return {
    alt: { label: 'Alt', spelled: 'Alt' },
    primary: { label: primaryLabel, spelled: primarySpelled },
    'primary+alt': {
      label: `${primaryLabel}+Alt`,
      spelled: `${primarySpelled} plus Alt`,
    },
    'primary+shift': {
      label: `${primaryLabel}+Shift`,
      spelled: `${primarySpelled} plus Shift`,
    },
    'alt+shift': { label: 'Alt+Shift', spelled: 'Alt plus Shift' },
  };
}

/** The visible chord label for the given value (used by the reset's accessible name). */
function chordLabel(
  chord: ZoneActivationChord,
  presentation: Record<ZoneActivationChord, ChordPresentation>,
): string {
  return presentation[chord].label;
}

interface EditorState {
  readonly layout: ZoneLayout | null;
  readonly untitledIndex: number;
}

/** The section's own hydration state (L1.5–L1.7) derived from `hydrateZoneLayout()`. */
type LayoutHydration = 'loading' | 'ready' | 'error';

export const LayoutSettings: React.FC = () => {
  // Stable `useSyncExternalStore` snapshot — re-renders only on a real mutation.
  const layout = useZoneLayout();

  const [status, setStatus] = useState<string | null>(null);
  /** Non-null while the gap field holds an uncommitted draft; null = show store. */
  const [gapDraft, setGapDraft] = useState<string | null>(null);
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [pendingDelete, setPendingDelete] = useState<ZoneLayout | null>(null);
  const [hydration, setHydration] = useState<LayoutHydration>('loading');
  const [hydrationError, setHydrationError] = useState<string | null>(null);
  /**
   * Visible per-control acknowledgement (L1.3 / design §8): the outcome word at
   * the owning control, so no essential outcome lives only in the visually
   * hidden live region. The shared region carries the full sentence.
   */
  const [gapFeedback, setGapFeedback] = useState<string | null>(null);
  const [chordFeedback, setChordFeedback] = useState<string | null>(null);
  /** Focus-return target for the shared destructive confirm (L1.4). */
  const deleteTriggerRef = useRef<HTMLElement | null>(null);

  const chordPresentation = useMemo(buildChordPresentation, []);

  // ── Hydration → explicit loading / ready / error states (L1.6 / L1.7) ────────

  useEffect(() => {
    let active = true;
    setHydration('loading');
    setHydrationError(null);
    hydrateZoneLayout().then(
      () => {
        if (!active) return;
        // L1.7 (Spec #3496 ST3-3/ST3-4) — the store records a FAILED host read
        // and still resolves (never-rejects contract), so the failure is observed
        // here and drives the EXISTING error arm: never a silent fall-through to
        // defaults shown as if they were persisted (AC3).
        const failure = getZoneLayoutHydrationFailure();
        if (failure !== null) {
          setHydrationError(failure);
          setHydration('error');
          return;
        }
        setHydration('ready');
      },
      (error: unknown) => {
        // Belt: the store's hydration cannot reject today, but a rejection must
        // still surface rather than silently settling ready.
        if (!active) return;
        setHydrationError(error instanceof Error ? error.message : String(error));
        setHydration('error');
      },
    );
    return () => {
      active = false;
    };
  }, []);

  const applyStatus = useCallback((message: string | null) => {
    setStatus(message);
  }, []);

  // ── Write-through handlers ──────────────────────────────────────────────────

  const handleEnabled = useCallback(
    (checked: boolean) => {
      setZoneLayoutEnabled(checked);
      applyStatus(checked ? 'Layout management enabled.' : 'Layout management disabled.');
    },
    [applyStatus],
  );

  const handleActive = useCallback(
    (value: string) => {
      const id = value === '' ? null : value;
      setActiveZoneLayout(id);
      const name =
        id === null
          ? null
          : (getZoneLayoutSnapshot().layouts.find((entry) => entry.id === id)?.name ?? null);
      applyStatus(name ? `Active layout: ${name}.` : 'No active layout.');
    },
    [applyStatus],
  );

  const handleGapChange = useCallback((event: React.ChangeEvent<HTMLInputElement>) => {
    const raw = event.target.value;
    setGapDraft(raw);
    setGapFeedback(null);
    const parsed = Number.parseInt(raw, 10);
    if (Number.isFinite(parsed)) setZoneGap(parsed);
  }, []);

  const handleGapBlur = useCallback(() => {
    if (gapDraft === null) return;
    const parsed = Number.parseInt(gapDraft, 10);
    const next = Number.isFinite(parsed) ? parsed : getZoneLayoutSnapshot().gap;
    setZoneGap(next);
    setGapDraft(null);
    setGapFeedback('Saved');
    applyStatus(`Zone gap: ${getZoneLayoutSnapshot().gap} px.`);
  }, [gapDraft, applyStatus]);

  const handleChord = useCallback(
    (value: string) => {
      setZoneChord(value as ZoneActivationChord);
      const presentation = chordPresentation[value as ZoneActivationChord];
      setChordFeedback('Saved');
      applyStatus(presentation ? `Activation chord: ${presentation.label}.` : null);
    },
    [chordPresentation, applyStatus],
  );

  /** L1.8 — the reset writes the shipped default through the shipped setter (gap/chord ONLY). */
  const resetGap = useCallback(() => {
    setZoneGap(DEFAULT_ZONE_GAP);
    setGapDraft(null);
    setGapFeedback('Saved');
    applyStatus(`Zone gap: ${DEFAULT_ZONE_GAP} px.`);
  }, [applyStatus]);

  const resetChord = useCallback(() => {
    setZoneChord(DEFAULT_ZONE_CHORD);
    setChordFeedback('Saved');
    applyStatus(`Activation chord: ${chordLabel(DEFAULT_ZONE_CHORD, chordPresentation)}.`);
  }, [chordPresentation, applyStatus]);

  const handleAssign = useCallback(
    (target: ZoneLayout) => {
      setActiveZoneLayout(target.id);
      applyStatus(`Active layout: ${target.name}.`);
    },
    [applyStatus],
  );

  const openNew = useCallback(() => {
    setEditor({ layout: null, untitledIndex: getZoneLayoutSnapshot().layouts.length + 1 });
    applyStatus(null);
  }, [applyStatus]);

  const openEdit = useCallback(
    (target: ZoneLayout) => {
      setEditor({ layout: target, untitledIndex: 1 });
      applyStatus(null);
    },
    [applyStatus],
  );

  const closeEditor = useCallback(
    (saved: ZoneLayout | null) => {
      setEditor(null);
      if (saved) applyStatus(`Saved layout ${saved.name}.`);
    },
    [applyStatus],
  );

  const confirmDelete = useCallback(() => {
    const target = pendingDelete;
    setPendingDelete(null);
    if (!target) return;
    deleteZoneLayout(target.id);
    applyStatus(`Deleted layout ${target.name}.`);
  }, [pendingDelete, applyStatus]);

  // ── Render ──────────────────────────────────────────────────────────────────

  const gapValue = gapDraft ?? String(layout.gap);
  const controlsDisabled = !layout.enabled;
  const hasLayouts = layout.layouts.length > 0;

  /**
   * The New-layout action. It is rendered by EXACTLY ONE owner at a time: the
   * `Layouts` group when the list is non-empty, else the empty state's `action`
   * (L1.5) — two live instances would duplicate the retained `layout-new-button`
   * testid.
   */
  const newLayoutButton = (
    <Button
      data-testid="layout-new-button"
      size="sm"
      variant="outline"
      minH="32px"
      onClick={openNew}
    >
      <LuPlus />
      New layout
    </Button>
  );

  return (
    <Box data-testid="layout-settings" p={5}>
      {/* The shell owns the `<h2>Layout</h2>`; `title` is required by the prop
          contract but the `description-only` branch renders the line only. */}
      <SettingsSectionHeader
        variant="description-only"
        title="Layout"
        description={SECTION_DESCRIPTION}
        descriptionTestId="layout-section-description"
      />

      {hydration === 'loading' ? (
        <SettingsLoadingSkeleton
          rows={3}
          label="Loading layouts"
          testId="layout-settings-loading"
        />
      ) : hydration === 'error' ? (
        <SettingsErrorState
          message="Layouts could not be loaded."
          nextStep="Your layouts are unchanged; reload Settings to try again."
          detail={hydrationError ?? undefined}
          testId="layout-settings-load-error"
        />
      ) : (
        <VStack align="stretch" gap={6}>
          {/* ── Layout management ── */}
          <SettingsSectionGroup
            title="Layout management"
            description={MANAGEMENT_GROUP_COPY}
            testId="layout-management-group"
          >
            <SettingsSettingRow
              label="Enable layout management"
              description="Turn on zone layouts and chord-drag snapping."
            >
              <Switch.Root
                checked={layout.enabled}
                onCheckedChange={(details) => handleEnabled(details.checked)}
                // X2.3 — the `lg` size variant is the token-stepped mechanism that
                // meets the 24×24 target floor: `--switch-height: sizes.6` =
                // 1.5rem = 24px (the `md` default is `sizes.5` = 1.25rem = 20px,
                // which the round-1 live census measured at 40×20).
                size="lg"
                flexShrink={0}
              >
                <Switch.HiddenInput
                  data-testid="layout-enabled-toggle"
                  aria-label="Enable layout management"
                />
                <Switch.Control />
              </Switch.Root>
            </SettingsSettingRow>

            <SettingsSettingRow label="Active layout">
              <chakra.select
                {...selectStyles}
                data-testid="layout-active-select"
                aria-label="Active layout"
                value={layout.activeLayoutId ?? ''}
                disabled={controlsDisabled || !hasLayouts}
                onChange={(event) => handleActive(event.target.value)}
              >
                <option value="">None</option>
                {layout.layouts.map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    {entry.name}
                  </option>
                ))}
              </chakra.select>
              {!hasLayouts ? (
                <Text fontSize="xs" color="fg.muted" whiteSpace="nowrap">
                  Define a layout first
                </Text>
              ) : null}
            </SettingsSettingRow>
          </SettingsSectionGroup>

          {/* ── Advanced (Zone gap + Activation chord, each with its reset) ── */}
          <SettingsAdvancedDisclosure
            label="Advanced"
            description={ADVANCED_DESCRIPTION}
            testId="layout-advanced"
            triggerTestId="layout-advanced-trigger"
            contentTestId="layout-advanced-content"
          >
            <SettingsControlField
              label="Zone gap"
              description={`The space between zones, in pixels (${MIN_ZONE_GAP}–${MAX_ZONE_GAP} px).`}
              feedback={gapFeedback ?? undefined}
              feedbackTestId="layout-gap-feedback"
            >
              <HStack gap={2}>
                <Input
                  data-testid="layout-gap-input"
                  aria-label="Zone gap"
                  type="number"
                  inputMode="numeric"
                  min={MIN_ZONE_GAP}
                  max={MAX_ZONE_GAP}
                  step={1}
                  size="sm"
                  maxW="160px"
                  value={gapValue}
                  disabled={controlsDisabled}
                  onChange={handleGapChange}
                  onBlur={handleGapBlur}
                />
                <SettingsResetButton
                  label={`Reset Zone gap to ${DEFAULT_ZONE_GAP} px`}
                  testId="layout-gap-reset"
                  disabled={layout.gap === DEFAULT_ZONE_GAP}
                  onReset={resetGap}
                />
              </HStack>
            </SettingsControlField>

            <SettingsControlField
              label="Activation chord"
              description="The key you hold while dragging a window to give it a zone."
              feedback={chordFeedback ?? undefined}
              feedbackTestId="layout-chord-feedback"
            >
              <HStack gap={2}>
                <chakra.select
                  {...selectStyles}
                  data-testid="layout-chord-select"
                  aria-label="Activation chord"
                  value={layout.chord}
                  disabled={controlsDisabled}
                  onChange={(event) => handleChord(event.target.value)}
                >
                  {ZONE_ACTIVATION_CHORDS.map((value) => {
                    const presentation = chordPresentation[value];
                    return (
                      <option key={value} value={value} aria-label={presentation.spelled}>
                        {presentation.label}
                      </option>
                    );
                  })}
                </chakra.select>
                <SettingsResetButton
                  label={`Reset Activation chord to ${chordLabel(DEFAULT_ZONE_CHORD, chordPresentation)}`}
                  testId="layout-chord-reset"
                  disabled={layout.chord === DEFAULT_ZONE_CHORD}
                  onReset={resetChord}
                />
              </HStack>
            </SettingsControlField>
          </SettingsAdvancedDisclosure>

          {/* ── Layouts ── */}
          <SettingsSectionGroup
            title="Layouts"
            description={LIST_GROUP_COPY}
            testId="layout-list-group"
          >
            {!hasLayouts ? (
              <SettingsEmptyState
                title="No layouts yet"
                description="Create a layout to arrange windows into zones."
                action={newLayoutButton}
                testId="layout-list-empty"
              />
            ) : (
              <>
                <HStack justify="flex-end" w="100%">
                  {newLayoutButton}
                </HStack>
                <VStack align="stretch" gap={2} w="100%">
                  {layout.layouts.map((entry) => {
                    const isActive = layout.activeLayoutId === entry.id;
                    const zeroZones = entry.zones.length === 0;
                    return (
                      <HStack
                        key={entry.id}
                        data-testid={`layout-list-item-${entry.id}`}
                        aria-current={isActive ? 'true' : undefined}
                        gap={3}
                        px={3}
                        py={2}
                        borderWidth="1px"
                        borderColor={isActive ? 'accent.default' : 'border.default'}
                        borderLeftWidth="3px"
                        borderLeftColor={isActive ? 'var(--accent-strong)' : 'transparent'}
                        borderRadius="md"
                        bg={isActive ? tint('var(--accent-primary)', 8) : 'bg.surface'}
                      >
                        <Icon as={LuLayoutGrid} boxSize="14px" color="fg.muted" flexShrink={0} />
                        <Text fontSize="sm" color="fg.default" flex={1} minW={0} truncate>
                          {entry.name}
                        </Text>
                        <Text fontSize="xs" color="fg.muted" whiteSpace="nowrap">
                          {entry.zones.length} zones · {entry.template}
                        </Text>
                        {isActive ? (
                          <chakra.span
                            data-testid={`layout-active-pill-${entry.id}`}
                            fontSize="xs"
                            bg="accent.default"
                            color="fg.onAccent"
                            px={2}
                            py={0.5}
                            borderRadius="full"
                            whiteSpace="nowrap"
                          >
                            Active
                          </chakra.span>
                        ) : null}
                        <Button
                          data-testid={`layout-assign-${entry.id}`}
                          size="sm"
                          variant={isActive ? 'ghost' : 'outline'}
                          disabled={zeroZones}
                          aria-disabled={isActive || zeroZones}
                          minH="32px"
                          onClick={() => handleAssign(entry)}
                        >
                          Use
                        </Button>
                        <Button
                          data-testid={`layout-edit-${entry.id}`}
                          size="sm"
                          variant="ghost"
                          aria-label={`Edit ${entry.name}`}
                          minW="32px"
                          minH="32px"
                          onClick={() => openEdit(entry)}
                        >
                          <LuPencil />
                        </Button>
                        <Button
                          data-testid={`layout-delete-${entry.id}`}
                          size="sm"
                          variant="ghost"
                          aria-label={`Delete ${entry.name}`}
                          minW="32px"
                          minH="32px"
                          onClick={(event) => {
                            deleteTriggerRef.current = event.currentTarget;
                            setPendingDelete(entry);
                          }}
                        >
                          <LuTrash2 />
                        </Button>
                      </HStack>
                    );
                  })}
                </VStack>
              </>
            )}

            {/* ── In-place editor (never a modal; no focus trap) ── */}
            {editor ? (
              <Box data-testid="layout-editor-host" w="100%">
                <ZoneLayoutEditor
                  layout={editor.layout}
                  untitledIndex={editor.untitledIndex}
                  onClose={closeEditor}
                />
              </Box>
            ) : null}
          </SettingsSectionGroup>
        </VStack>
      )}

      {/* ── Shared, persistently-mounted live region (L1.3) ── */}
      <SettingsStatusRegion testId="layout-save-status" message={status} />

      {/* ── The ONE shared destructive confirmation (L1.4) ── */}
      <SettingsDestructiveConfirm
        open={pendingDelete !== null}
        title={`Delete ${pendingDelete?.name ?? ''}`}
        consequence="Windows assigned to it return to free float."
        confirmLabel="Delete"
        onConfirm={confirmDelete}
        onCancel={() => setPendingDelete(null)}
        triggerRef={deleteTriggerRef}
        testId="layout-delete-dialog"
        confirmTestId="layout-delete-confirm"
        cancelTestId="layout-delete-cancel"
      />
    </Box>
  );
};
