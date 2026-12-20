/**
 * Settings → Third-party apps (Spec #3147, ST-6; UI/UX §3.1; Spec #3146
 * adds the consent section; Spec #3144 adds the lifecycle state and the three
 * management controls; **Spec #3503 ST-4** adds the addon-folder block and
 * re-cuts the class vocabulary — the section's `id: 'installed-apps'` and its
 * `settings-nav-installed-apps` hook are UNCHANGED).
 *
 * The settings half of the two entry points the acceptance criteria describe:
 * choose a package, point Fredo at an addon folder, read the named refusal, and
 * — since #3144 — see each listed application's state, turn it off or on, or
 * remove it. This pane is still a **registry view, not an open surface** —
 * third-party apps are opened from the launcher (§3.2), so there is exactly one
 * open path and therefore exactly one place that renders an open failure. A
 * REGISTRY row's controls are only **off / on / remove**; there is deliberately
 * no Open control here, and an `origin: 'addon-folder'` row paints none of them
 * (it has no install tree and no lifecycle record — it states its removal route
 * in words instead).
 *
 * # Anatomy, in DOM order (Spec #3498 ST-2 — the shared section design language,
 * carrying #3146's consent group, #3144's state + removal confirmation and
 * #3503's addon-folder block)
 *
 * 1. The shared `SettingsSectionHeader` (`variant="heading"`): the content-mode
 *    `<h2>Third-party apps</h2>` + the section description.
 * 2. The **add group** (`installed-apps-group-add`) — one shared
 *    `SettingsSettingRow` (`installed-apps-install-row`) whose control slot
 *    (`installed-apps-install-controls`) holds the two install controls; the
 *    unsigned-package note is the row description.
 * 3. The **addon-folder block** (`settings-addon-folder-block`, a shared
 *    `SettingsSectionGroup`) — the second way in: the path row, the
 *    Choose/Change + Clear controls, the plain condition report, the
 *    discovered-app / shadow / invalid / conflict rows, and the action-result
 *    strip. It is rendered UNCONDITIONALLY, so an unset, missing, unreadable or
 *    empty folder changes ONLY this block.
 * 4. The **pane-level verdict slot** (a direct pane child between the addon
 *    group and the installed group): install success (`role="status"` polite),
 *    an install refusal, a declined warning (`role="alert"`), a declined security
 *    report (`installed-apps-security-declined`, `role="alert"` — Spec #3531), or
 *    a refused management action (`installed-apps-action-refusal`, `role="alert"`).
 *    ONE member at a time; a failed LIST read is NOT mirrored here — it renders
 *    the shared `SettingsErrorState` inside the installed group.
 * 5. The **installed group** (`installed-apps-group-installed`): the shared
 *    `SettingsErrorState` (`installed-apps-list-error` + Retry), the shared
 *    `SettingsLoadingSkeleton` (`installed-apps-loading`), the shared
 *    `SettingsEmptyState` (`installed-apps-empty`, no `role="status"`), or the
 *    list (`role="list"`) with one `installed-apps-entry` per application —
 *    each a `role="listitem"` wrapper around a shared `SettingsSettingRow` —
 *    then the inventory legend (`installed-apps-state-legend`), rendered iff the
 *    list is non-empty. The list is NOT rendered when empty.
 * 6. The **grants group** (`installed-apps-consent-section`, a shared
 *    `SettingsSectionGroup` whose `headingTestId` is
 *    `installed-apps-consent-heading`) — one row per application, one line per
 *    **declared** capability, tagged `ordinary` / `high-risk`. Never inside an
 *    entry row: the management controls live in the row, the consent controls
 *    live here, and they never mix.
 * 7. The **v1 limitations block** (`installed-apps-limitations`) — a direct pane
 *    child, always visible, never dismissible, not focusable.
 * 8. The removal confirmation (`RemoveInstalledAppDialog`, a thin adapter over
 *    the shared `SettingsDestructiveConfirm` alertdialog), the #3463 warning
 *    gate and — Spec #3531 — the advisory security-check report dialog.
 *
 * The class badge (`AppSourceClassBadge`) is deliberately NOT painted on this
 * pane's rows: a single class is on screen here, and the section states it once,
 * in its heading — per-entry class words belong where the classes MIX (the
 * launcher's two bands).
 *
 * # States
 *
 * `loading` (three Skeleton rows), `empty`, `populated`, `refusal`, `success`,
 * `list-load-failed`, plus #3144's refused-management-action state and — inside
 * the addon block only — its own not-yet-settled / unset / ok / missing /
 * unreadable / empty conditions. A refusal never leaves a control disabled or
 * spinning (`finally` clears the in-flight flag whichever way the call went) —
 * R-3.5.
 *
 * # The third-party insecurity gate (#3463) and the advisory security check (#3531)
 *
 * Both install controls (`install` and `development`) open the shared
 * `ThirdPartyWarningDialog` FIRST; no native picker opens and no install command
 * is called until the user explicitly acknowledges. Acknowledge runs the
 * companion security check (`installed_app_security_check`, no `archivePath` —
 * the command opens the native picker once) and, on a report, opens the shared
 * `SecurityCheckReportDialog` (`pass` / `not_pass` / `could_not_complete`). Only
 * the user's install action in that dialog calls `installPackage` /
 * `installDevelopmentPackage` with the report's resolved `archivePath` (no second
 * picker); the result never blocks an install. A dismissed picker
 * (`{ kind: 'cancelled' }`) closes the flow silently; a rejected check shows the
 * existing `InstalledAppRefusal` and opens no report. Declining the report
 * installs nothing and renders the `installed-apps-security-declined` strip
 * (`SECURITY_REPORT_DECLINED_SENTENCE`); declining the warning keeps the
 * shipped `installed-apps-install-declined` strip byte-identical.
 *
 * # A state change is CONFIRMED, not optimistic (#3144, UI/UX §4; G-475)
 *
 * The state word is a claim about the HOST'S RECORD, so it flips only on the
 * command's returned entry — never before. The pressed control still
 * acknowledges synchronously (`loading` + disabled in the same frame), and every
 * OTHER control stays live.
 *
 * # The absent-key rule at the render boundary (G-413)
 *
 * `failureCode` arrives as an ABSENT KEY when unset and renders only when
 * present. `description` also arrives as an absent key, but its absence is now a
 * VISIBLE state (Spec #3244, AC-1): the description slot renders the typed muted
 * marker (`NO_DESCRIPTION_MARKER`) instead of nothing. Either way a
 * `null`/`undefined` never reaches the DOM. `capabilities` is the opposite
 * guarantee: ALWAYS present, read directly.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Box,
  Button,
  chakra,
  HStack,
  Icon,
  Skeleton,
  Spinner,
  Text,
  VStack,
} from '@chakra-ui/react';
import {
  LuCircleAlert,
  LuCircleCheck,
  LuFolderOpen,
  LuInfo,
  LuPackageOpen,
  LuPackagePlus,
  LuPowerOff,
  LuShieldAlert,
  LuShieldCheck,
  LuShieldOff,
} from 'react-icons/lu';

import { tint } from '../../../shared/utils/colorTint';
import { InstalledAppModeBadge } from '../../../shared/installed-apps/InstalledAppModeBadge';
import {
  ThirdPartyWarningDialog,
  THIRD_PARTY_INSTALL_DECLINED_SENTENCE,
} from '../../../shared/installed-apps/ThirdPartyWarningDialog';
import {
  SecurityCheckReportDialog,
  SECURITY_REPORT_DECLINED_SENTENCE,
} from '../../../shared/installed-apps/SecurityCheckReportDialog';
import {
  checkInstalledAppSecurity,
  clearAddonFolder,
  disableInstalledApp,
  enableInstalledApp,
  getAddonFolder,
  grantCapabilityConsent,
  installDevelopmentPackage,
  installPackage,
  installedAppErrorFrom,
  removeInstalledApp,
  revokeCapabilityConsent,
  setAddonFolder,
} from '../../../shared/installed-apps/client';
import {
  declaredCapabilityCopy,
  HIGH_RISK_CAPABILITY_IDS,
} from '../../../shared/installed-apps/capabilityRefusals';
import { installedAppFailureReason } from '../../../shared/installed-apps/failureReasons';
import { InstalledAppRefusal } from '../../../shared/installed-apps/RefusalBlocks';
import { folderRefusalCopy, refusalCopy } from '../../../shared/installed-apps/refusals';
import {
  forgetInstalledApp,
  recordAddonFolder,
  recordInstalledApp,
  refreshAddonFolder,
  refreshInstalledApps,
  replaceInstalledApp,
  setAddonFolderBusy,
  setAddonFolderError,
} from '../../../shared/installed-apps/store';
import { useAddonFolder, useInstalledAppsStatus } from '../../../shared/installed-apps/useInstalledApps';
import type {
  AddonFolderStatus,
  InstalledAppCapabilityStatus,
  InstalledAppEntry,
  InstalledAppError,
  InstalledAppLifecycleState,
  InstalledAppRefusalCode,
  InstalledAppSecurityReport,
} from '../../../shared/installed-apps/types';
import { RemoveInstalledAppDialog } from './RemoveInstalledAppDialog';
import {
  SettingsSectionGroup,
  SettingsSectionHeader,
  SettingsSettingRow,
} from './SettingsSectionPrimitives';
import {
  SettingsEmptyState,
  SettingsErrorState,
  SettingsLoadingSkeleton,
} from './SettingsSectionStates';

/** The install button's visible label — the accessible name, verbatim (three ASCII dots). */
export const INSTALL_BUTTON_LABEL = 'Install application package...';

/**
 * The development-load control's visible label — **also its accessible name**,
 * verbatim (three ASCII dots, mirroring `INSTALL_BUTTON_LABEL`'s convention).
 *
 * There is deliberately no `aria-label`: the visible label IS the name, so the two
 * cannot diverge, and the control is a TEXT button, never icon-only.
 */
export const INSTALL_DEVELOPMENT_BUTTON_LABEL = 'Load development build...';

/** The unsigned-package note (UI/UX §8(i)) — verbatim, always visible. */
export const UNSIGNED_PACKAGE_NOTE =
  "Fredo doesn't verify who built a package. Install only packages you trust.";

// ── Spec #3498 ST-2 — the shared section-language copy (Binding Names Block) ──

/** The section heading (the content-mode `<h2>`; the catalogue label is the same). */
export const THIRD_PARTY_SECTION_TITLE = 'Third-party apps';

/** The section description — names both add routes and the own-window behaviour. */
export const THIRD_PARTY_SECTION_DESCRIPTION =
  'Third-party apps you added yourself — a package you installed, or an app folder in your addon folder. Each opens in its own window, separate from Fredo.';

/** The add group's heading. */
export const THIRD_PARTY_GROUP_ADD_TITLE = 'Add a third-party app';

/** The add group's testid. */
export const THIRD_PARTY_GROUP_ADD_TEST_ID = 'installed-apps-group-add';

/** The installed group's heading. */
export const THIRD_PARTY_GROUP_INSTALLED_TITLE = 'Installed third-party apps';

/** The installed group's testid. */
export const THIRD_PARTY_GROUP_INSTALLED_TEST_ID = 'installed-apps-group-installed';

/** The install row's label (the two install controls live in its control slot). */
export const INSTALL_ROW_LABEL = 'Add from a package';

/** The install row's testid. */
export const INSTALL_ROW_TEST_ID = 'installed-apps-install-row';

/** The install row's control-slot testid (the two install Buttons). */
export const INSTALL_ROW_CONTROLS_TEST_ID = 'installed-apps-install-controls';

/** The list-load-failed state's message (SettingsErrorState). */
export const THIRD_PARTY_LIST_ERROR_MESSAGE = 'Third-party apps could not be listed.';

/** The list-load-failed state's next step — true because a failed read writes nothing. */
export const THIRD_PARTY_LIST_ERROR_NEXT_STEP =
  'Your installed apps are unchanged. Retry the list to try again.';

/** The list-load-failed Retry button's label. */
export const RETRY_BUTTON_LABEL = 'Retry';

/** The empty state's headline (UI/UX §5; Spec #3503 re-cut: the class + both routes in). */
export const EMPTY_HEADLINE = 'No third-party apps yet.';

/** The empty state's next-action line — the pane is never a dead end. */
export const EMPTY_NEXT_ACTION =
  'Install a package (a .zip file), or point Fredo at an addon folder, to add one.';

/** The v1 limitations heading (UI/UX §8(ii); Spec #3503 re-cut to the class). */
export const LIMITATIONS_HEADING = 'Not yet supported for third-party apps';

/** The v1 limitations sentence (UI/UX §8(ii)) — verbatim. */
export const LIMITATIONS_SENTENCE =
  "They open in their own window and can't be placed as in-window panels. They don't take part in Fredo's keyboard navigation, so they have no shortcuts of their own.";

/** The success strip's sentence — it names the destination, because this pane is not an open surface. */
export function installSuccessSentence(displayName: string): string {
  return `${displayName} is installed. Open it from the launcher, under Third-party apps.`;
}

/**
 * The development load's success sentence (Spec #3241; UI/UX §8).
 *
 * Deliberately NOT the shipped install sentence: `"{name} is installed."` omits the
 * one fact the user just chose (that the build is a DEVELOPMENT build). Two
 * sentences for two contexts, one source each — never an override chain (G-475).
 * A refusal keeps the shipped copy unchanged: `already_installed` and `io_error`
 * are true of a *load* too, and the existing install's mode is visible a few rows
 * down on this same pane.
 */
export function installDevelopmentSuccessSentence(displayName: string): string {
  return `${displayName} was loaded as a development build. Open it from the launcher, under Third-party apps.`;
}

// ── Spec #3503 — the addon-folder block's copy (UI/UX Surface 1) ────────────
//
// Every sentence below names the datum it reads, so a claim can be checked
// against its source (G-475). A folder CONDITION is a state — it never renders a
// refusal code and never reuses the #3463 amber band.

/** The block's own group heading (h3: the pane's h2 is the section heading). */
export const ADDON_FOLDER_HEADING = 'Addon folder';

/** The plain resting line when no folder is configured (the `path` key is absent). */
export const ADDON_FOLDER_UNSET_LINE = 'No addon folder is set.';

/** The resting help line — R-2.1's discovery rule, in the user's words. */
export const ADDON_FOLDER_UNSET_HELP =
  'Third-party apps can be read from a folder you choose. Every app folder directly inside it appears in the app list.';

/**
 * The count sentence — it reads `appCount` ONLY.
 *
 * An `ok` folder with ZERO valid apps must never read as a count, which is why
 * the zero case has its own sentence (a claim about the folder's CONTENT).
 */
export function addonFolderCountSentence(appCount: number): string {
  return appCount === 1 ? '1 app folder is readable here.' : `${appCount} app folders are readable here.`;
}

/** The zero sentence (`state: 'ok'` with no valid app folder). */
export const ADDON_FOLDER_ZERO_LINE = 'No app folder here is readable as a Fredo app.';

/** The `empty` condition — readable, but with no subfolder at all. */
export const ADDON_FOLDER_EMPTY_LINE =
  'This folder has no folders inside it. Put each app in its own folder directly inside it.';

/** The `missing` condition — nothing at the configured path now. */
export const ADDON_FOLDER_MISSING_LINE =
  'There is nothing at this path now. Apps Fredo ships with and apps you installed are still listed.';

/** The `unreadable` condition — a read failure; never "it is a file" (the probe cannot tell). */
export const ADDON_FOLDER_UNREADABLE_LINE =
  "Fredo can't read this folder. Check that Fredo is allowed to read it, or choose another folder.";

/** The choose control's label, `unset` (one DOM slot whose label swaps on state). */
export const ADDON_FOLDER_CHOOSE_LABEL = 'Choose folder...';

/** The choose control's label once a folder is set. */
export const ADDON_FOLDER_CHANGE_LABEL = 'Change folder...';

/** The clear control's label. */
export const ADDON_FOLDER_CLEAR_LABEL = 'Clear';

/** The result strip after a set/re-choose — it reads the RETURNED status's path. */
export function addonFolderSetSentence(path: string): string {
  return `Addon folder set to ${path}.`;
}

/**
 * The result strip after a clear.
 *
 * Deliberately NOT "Nothing is listed any more": installed packages stay (AC5) —
 * only the folder's apps are gone.
 */
export const ADDON_FOLDER_CLEARED_LINE = 'Addon folder cleared. Apps from a folder are no longer listed.';

/** One conflict row — it names the id, BOTH folders and the folder Fredo lists (R-3.3). */
export function addonFolderConflictSentence(
  id: string,
  folders: readonly string[],
  picked: string,
): string {
  return `Two folders declare the app id ${id}: ${folders.join(' and ')}. Fredo lists ${picked} — the folder name that comes first.`;
}

/** One shadow row — the frozen `already_installed` code, naming the folder (R-3.5). */
export function addonFolderShadowSentence(folder: string): string {
  return `The folder ${folder} declares an id an installed package already provides, so Fredo lists the installed one.`;
}

/**
 * The removal route for an `origin: 'addon-folder'` row (Spec #3503, §C/Item D).
 *
 * A folder app has no `<id>/` tree and no lifecycle record, so the row paints
 * NEITHER Turn off/Turn on NOR Remove — it states the route in words instead.
 */
export const ADDON_ROW_REMOVAL_GUIDANCE =
  'To remove this app, delete its folder from the addon folder.';

// ── The lifecycle state (Spec #3144, UI/UX §2.2) ────────────────────────────

/**
 * The visible WORD per state — the ONLY carrier of the state (the glyph shape
 * and tint reinforce it; nothing is carried by colour alone). These words are
 * the binding spelling (`data-app-state` vs word):
 *
 *   working  → "Working"      (a claim about Fredo's RECORD, never that it runs)
 *   failing  → "Failing"
 *   disabled → "Turned off"
 */
export const STATE_WORDS: Record<InstalledAppLifecycleState, string> = {
  working: 'Working',
  failing: 'Failing',
  disabled: 'Turned off',
};

/**
 * The inventory legend (Adjudication §8; the G-475 mitigation) — ONE muted line
 * framing the three words as Fredo's record, so `Working` is never read as a
 * liveness promise.
 */
export const STATE_LEGEND_LINE =
  'Working — Fredo has no record of a problem. Failing — Fredo couldn\u2019t start it. Turned off — you turned it off.';

/** The muted helper shown under a `disabled` row (only true while it is off). */
export const DISABLED_HELPER_LINE = "It can't be opened while it's turned off.";

/**
 * The typed muted marker rendered at the description slot when an installed
 * application declares NO description (Spec #3244, AC-1; UI/UX §1b).
 *
 * The absence is redefined from "render nothing" to this typed marker: an author
 * auditing their installs can see, without launching the app, WHY it is not
 * intelligible to Fredo. It is deliberately NOT an install-refusal sentence (no
 * new refusal code) and it carries the state as TEXT — never colour alone.
 */
export const NO_DESCRIPTION_MARKER =
  "No description — Fredo can't understand this app until it declares one.";

/** The turn-off control's accessible name (contains the visible label). */
export function turnOffLabel(displayName: string): string {
  return `Turn off ${displayName}`;
}

/** The turn-on control's accessible name (contains the visible label). */
export function turnOnLabel(displayName: string): string {
  return `Turn on ${displayName}`;
}

/** The remove control's accessible name (contains the visible label). */
export function removeLabel(displayName: string): string {
  return `Remove ${displayName}`;
}

/**
 * The management-action refusal copy (#3144) — the ONLY override of the shipped
 * install/open vocabulary in this pane.
 *
 * A refused disable/enable/remove reuses the frozen codes (`io_error`,
 * `id_not_installed`; R-8.2 — no 23rd code). But two of `INSTALL_REFUSAL_COPY`'s
 * sentences describe an INSTALL/OPEN refusal and would be FALSE in this context
 * (the copy-honesty ruling; R-10.10):
 *
 *   - `io_error` → "Fredo couldn't finish that install." — nothing was installed;
 *   - `id_not_installed` → "That application isn't installed any more."
 *
 * The override supplies honest sentences for exactly those two; every OTHER code
 * keeps the shipped sentence (so the ONE refusal vocabulary is unchanged, and
 * `refusals.ts` stays the install/open authority).
 */
export const MANAGEMENT_REFUSAL_COPY_OVERRIDES: Partial<
  Record<InstalledAppRefusalCode, string>
> = {
  io_error: "Fredo couldn't complete that change.",
  id_not_installed: 'That application is no longer in the installed list.',
};

/** The honest sentence for a refused management action (override, else shipped). */
export function managementRefusalCopy(code: InstalledAppRefusalCode): string {
  return MANAGEMENT_REFUSAL_COPY_OVERRIDES[code] ?? refusalCopy(code);
}

// ── The grants section's copy (Spec #3146 + #3144 adjudication) — verbatim ──

/**
 * The grants section's heading (Adjudication 10.3 — the shipped
 * `'Extra permissions'` is SUPERSEDED: a claim about the high-risk half only,
 * false once the section is widened to ALL declared capabilities). The constant
 * NAME and the element id are retained for import/hook stability.
 */
export const CONSENT_SECTION_HEADING = 'What each application can reach';

/** The grants section's intro (Adjudication 10.3) — a claim about all declarations. */
export const CONSENT_SECTION_INTRO =
  'Every application declares what it needs. It can only reach what it declared for itself. Anything that can change data or run programs is refused until you allow it, for that application only.';

/** The scope line — KEPT verbatim (Adjudication 10.3). */
export const CONSENT_SCOPE_LINE = 'Allowing or revoking here never removes an application or its data.';

/** The chip's state word when the pair is consented (the TEXT is the state). */
export const CONSENT_STATE_ALLOWED = 'Allowed';

/** The chip's state word when the pair is not consented — the default, and neutral. */
export const CONSENT_STATE_NOT_ALLOWED = 'Not allowed';

/** R-4.4's timing guarantee, and nothing else (it is NOT a claim the app is running). */
export const CONSENT_ENABLED_LINE =
  'The application can use this from its next request. No restart needed.';

/** R-4.3: the application's requests are refused until the user allows it. */
export const CONSENT_BLOCKED_LINE =
  "The application's requests for this are refused until you allow it.";

/** The grant control's visible label. */
export const ALLOW_BUTTON_TEXT = 'Allow';

/** The revoke control's visible label. */
export const REVOKE_BUTTON_TEXT = 'Revoke';

/**
 * The line shown for a declared capability id this build cannot name.
 *
 * Never a reason to omit the id: silently dropping a declared grant decision is
 * the worst reachable failure of this surface.
 */
export const UNKNOWN_CAPABILITY_LINE =
  "Fredo doesn't know what this permission allows, so it stays refused.";

/** The class tag on an ordinary declared line (TEXT, never colour alone). */
export const ORDINARY_CLASS_TAG = 'Ordinary access';

/** The class tag on a high-risk declared line (TEXT, never colour alone). */
export const HIGH_RISK_CLASS_TAG = 'Extra permission';

/** The line a row shows when the application declares NO capability (Adjudication 10.1). */
export const GRANTS_EMPTY_LINE = 'This application asked for no access.';

/** The allow control's accessible name: the application, the capability's consequence. */
export function allowConsentLabel(displayName: string, verb: string): string {
  return `Allow ${displayName} to ${verb}`;
}

/** The revoke control's accessible name (contains the visible label verbatim). */
export function revokeConsentLabel(displayName: string, verb: string): string {
  return `Revoke permission for ${displayName} to ${verb}`;
}

/**
 * One consent row's `data-consent-state` (Adjudication 10.2): the value the
 * widened section MUST report. The shipped `every()`-on-empty returned a
 * misleading `allowed` for an app with NO high-risk capability — that app is now
 * `none`.
 */
export function consentStateValue(
  status: InstalledAppCapabilityStatus,
): 'allowed' | 'not-allowed' | 'none' {
  if (status.highRisk.length === 0) return 'none';
  return status.highRisk.every((capability) => status.consented.includes(capability))
    ? 'allowed'
    : 'not-allowed';
}

/**
 * The in-flight key for one (application, capability) pair.
 *
 * Keyed by the PAIR — never by the consent state — so a toggle changes the same
 * DOM node's label in place and focus is never lost mid-interaction.
 */
function consentPairKey(appId: string, capability: string): string {
  return `${appId}\u0000${capability}`;
}

type Verdict =
  | { readonly kind: 'success'; readonly entry: InstalledAppEntry }
  | { readonly kind: 'refusal'; readonly error: InstalledAppError }
  | null;

/** Which install control opened the third-party warning gate (Spec #3463). */
type PendingInstallKind = 'install' | 'development';

/** The state chip — the ONE state node per row (glyph shape + tint reinforce the word). */
const StateChip: React.FC<{ state: InstalledAppLifecycleState }> = ({ state }) => {
  const config: Record<
    InstalledAppLifecycleState,
    { glyph: React.ElementType; bg: string; borderColor: string; iconColor: string }
  > = {
    working: {
      glyph: LuCircleCheck,
      bg: tint('var(--status-success)', 12),
      borderColor: 'border.subtle',
      iconColor: 'var(--status-success)',
    },
    failing: {
      glyph: LuCircleAlert,
      bg: tint('var(--status-error)', 10),
      borderColor: 'status.errorStrong',
      iconColor: 'status.errorStrong',
    },
    disabled: {
      glyph: LuPowerOff,
      bg: 'bg.subtle',
      borderColor: 'border.subtle',
      iconColor: 'fg.muted',
    },
  };
  const { glyph, bg, borderColor, iconColor } = config[state];
  return (
    <HStack
      data-testid="installed-apps-entry-state"
      mt={0.5}
      px={2}
      py={0.5}
      flexShrink={0}
      display="inline-flex"
      borderRadius="full"
      borderWidth="1px"
      borderColor={borderColor}
      bg={bg}
      gap={1}
    >
      <Icon as={glyph} boxSize="3.5" aria-hidden="true" color={iconColor} />
      <Text fontSize="xs" fontWeight={600} color="fg.default">
        {STATE_WORDS[state]}
      </Text>
    </HStack>
  );
};

interface InstalledAppRowProps {
  entry: InstalledAppEntry;
  /** The pane-wide management action is in flight for THIS app. */
  busy: boolean;
  onToggle: (entry: InstalledAppEntry) => void;
  onRemove: (entry: InstalledAppEntry, trigger: HTMLElement | null) => void;
  /** Registers the row's state-toggle control for post-removal focus hand-off. */
  registerToggle: (id: string, node: HTMLButtonElement | null) => void;
}

/**
 * One row: the `role="listitem"` wrapper (Spec #3498 ST-2 keeps the shipped
 * `installed-apps-entry` wrapper and its data attributes) around one shared
 * `SettingsSettingRow` body — identity, state, failure reason and the row's own
 * management controls. The description pieces are phrasing-only `chakra.span`
 * nodes so nothing block-level nests inside the primitive's `<Text>`.
 */
const InstalledAppRow: React.FC<InstalledAppRowProps> = ({
  entry,
  busy,
  onToggle,
  onRemove,
  registerToggle,
}) => {
  const isDisabled = entry.state === 'disabled';
  // Spec #3503 (§C/Item D): a folder-sourced app has no `<id>/` tree and no
  // lifecycle record, so Turn off/Turn on and Remove have no subject. The row
  // still carries `data-app-state`/`data-app-mode` (the shipped row shape); what
  // is origin-keyed is which controls and chips are PAINTED.
  const isAddonSourced = entry.origin === 'addon-folder';

  const label = (
    <HStack gap={2} align="center" minW={0}>
      <Icon as={LuPackageOpen} boxSize="18px" color="fg.muted" aria-hidden="true" flexShrink={0} />
      {/* The ONE ellipsizing child (the shipped AppRow convention — G-274). */}
      <Text as="span" fontWeight={600} color="fg.default" lineClamp={1} minW={0}>
        {entry.displayName}
      </Text>
      {/* A folder-sourced row paints NO lifecycle chip: there is no lifecycle
          record to report, and the state word would be a claim about a record
          that does not exist. */}
      {isAddonSourced ? null : <StateChip state={entry.state} />}
      {/* The mode marker (Spec #3241) — an ADJACENT SIBLING of the state chip,
          never a replacement for it and never inside it. A shipped assertion
          pins the `-state` hook's cardinality at exactly 1 per row, so the
          badge must not share its slot; the `-no-description` slot below stays
          byte-identical too. A folder-sourced row paints neither (Spec #3503). */}
      {isAddonSourced ? null : (
        <InstalledAppModeBadge mode={entry.mode} testId="installed-apps-entry-mode" size="row" />
      )}
    </HStack>
  );

  const description = (
    <>
      <chakra.span display="block" fontFamily="mono" fontSize="xs" color="fg.muted" lineClamp={1}>
        {entry.id} @ {entry.version}
        {entry.enginesFredo ? ` · Fredo ${entry.enginesFredo}` : ''}
      </chakra.span>
      {/* The description slot. A present, non-blank description renders as
          itself; an absent (or blank) one renders the typed muted marker —
          NEVER nothing (Spec #3244 AC-1 / UI/UX §1b), and never `undefined`
          or `null` in the DOM (G-413). */}
      {entry.description !== undefined && entry.description.trim() !== '' ? (
        <chakra.span display="block" fontSize="xs" color="fg.muted" lineClamp={2} mt={0.5}>
          {entry.description}
        </chakra.span>
      ) : (
        <chakra.span
          display="block"
          data-testid="installed-apps-entry-no-description"
          role="status"
          fontSize="xs"
          color="fg.muted"
          lineClamp={2}
          mt={0.5}
        >
          {NO_DESCRIPTION_MARKER}
        </chakra.span>
      )}
      {/* Present iff failing; the code is the machine witness, the sentence is
          the inventory's own copy (never an install-time claim — Adjudication 10.4). */}
      {entry.state === 'failing' ? (
        <chakra.span
          display="flex"
          data-testid="installed-apps-entry-failure"
          data-failure-code={entry.failureCode ?? ''}
          mt={1}
          gap={1.5}
          alignItems="flex-start"
        >
          <Icon
            as={LuCircleAlert}
            boxSize="3.5"
            color="status.errorStrong"
            aria-hidden="true"
            flexShrink={0}
            mt="0.5"
          />
          <Text as="span" fontSize="xs" color="fg.default">
            {installedAppFailureReason(entry.failureCode)}
          </Text>
        </chakra.span>
      ) : null}
      {isDisabled && !isAddonSourced ? (
        <chakra.span display="block" fontSize="xs" color="fg.muted" mt={0.5}>
          {DISABLED_HELPER_LINE}
        </chakra.span>
      ) : null}
      {/* A folder-sourced row states its removal ROUTE in words instead of
          offering controls with no subject (Spec #3503, §C/Item D). */}
      {isAddonSourced ? (
        <chakra.span
          display="block"
          data-testid="installed-apps-entry-addon-guidance"
          fontSize="xs"
          color="fg.muted"
          mt={0.5}
        >
          {ADDON_ROW_REMOVAL_GUIDANCE}
        </chakra.span>
      ) : null}
    </>
  );

  return (
    <Box
      role="listitem"
      data-testid="installed-apps-entry"
      data-app-id={entry.id}
      data-app-state={entry.state}
      // The mode is a SEPARATE fact from the lifecycle state (INV-4): always
      // present, never folded into `data-app-state` or `STATE_WORDS`.
      data-app-mode={entry.mode}
      borderBottom="1px solid"
      borderColor="border.subtle"
      minW={0}
    >
      <SettingsSettingRow label={label} description={description}>
        {isAddonSourced ? null : (
          <>
            {/* ONE control in ONE DOM slot — its testid and label swap on state, so a
                toggle never reflows the row and focus is never lost. Only THIS control
                acknowledges (loading + disabled); no other control is touched. */}
            <Button
              ref={(node) => registerToggle(entry.id, node)}
              size="sm"
              minH="32px"
              borderRadius="md"
              data-testid={isDisabled ? 'installed-apps-enable' : 'installed-apps-disable'}
              aria-label={isDisabled ? turnOnLabel(entry.displayName) : turnOffLabel(entry.displayName)}
              loading={busy}
              disabled={busy}
              onClick={() => onToggle(entry)}
            >
              {isDisabled ? 'Turn on' : 'Turn off'}
            </Button>
            <Button
              size="sm"
              minH="32px"
              borderRadius="md"
              data-testid="installed-apps-remove"
              aria-label={removeLabel(entry.displayName)}
              onClick={(event) => onRemove(entry, event.currentTarget)}
            >
              Remove
            </Button>
          </>
        )}
      </SettingsSettingRow>
    </Box>
  );
};

// ── Spec #3503 — the addon-folder block (UI/UX Surface 1) ────────────────────

/** The result strip's state: the outcome of a USER action, never a condition. */
type AddonActionNote =
  | { readonly kind: 'set'; readonly path: string }
  | { readonly kind: 'clear' }
  | null;

/**
 * The addon-folder block — the pane's second way in (Spec #3503, AC1/AC2).
 *
 * Rendered UNCONDITIONALLY between the install action row and the verdict slot:
 * an unset, missing, unreadable or empty folder changes only this block, so
 * "never hides in-build apps" and "never crashes the listing" are structural
 * rather than defensive. The block's own condition rows are NOT written into the
 * shipped verdict slot — a folder condition is not an `InstalledAppError`.
 *
 * # The first read claims NOTHING (G-475c)
 *
 * Until the first read settles (`status === null`, no refusal) the block renders
 * ONE `Skeleton` line where the path row goes and NO condition word and NO count
 * — a claim before the datum exists would be invented. The registry list and the
 * install controls are untouched by any of it.
 *
 * # Every sentence reads one datum
 *
 * The count sentence reads `appCount` only; the zero sentence reads `appCount ===
 * 0` AND `state === 'ok'`; each condition sentence reads its own `state`. A
 * folder CONDITION never renders a refusal code, and an invalid/shadow row always
 * renders the FOLDER-context sentence (`folderRefusalCopy`) while the frozen code
 * rides `data-refusal-code` unchanged.
 *
 * # Focus is never stranded
 *
 * After the picker returns (including a dismissed one) and after Clear — whose
 * control unmounts — focus is put back on the Choose/Change control with an
 * explicit `requestAnimationFrame`, so a keyboard user never lands on `<body>`.
 */
const AddonFolderBlock: React.FC = () => {
  const read = useAddonFolder();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<AddonActionNote>(null);
  const chooseRef = useRef<HTMLButtonElement | null>(null);

  // The block reads the folder when it mounts — a user action (opening the
  // pane), never startup work (R-5.5). A `[]` dependency: the store notifies on
  // its own, so a store update never re-runs this effect (#523).
  useEffect(() => {
    void refreshAddonFolder();
  }, []);

  const focusChoose = React.useCallback(() => {
    const frame = window.requestAnimationFrame(() => chooseRef.current?.focus());
    void frame;
  }, []);

  const status: AddonFolderStatus | null = read.status;
  const unsettled = status === null && read.error === null;

  const handleChoose = React.useCallback(async () => {
    if (busy) return;
    setNote(null);
    setAddonFolderError(null);
    setBusy(true);
    setAddonFolderBusy(true);
    try {
      // No `folderPath`: the host opens the native picker, and a DISMISSED picker
      // is a successful no-op returning the unchanged status.
      const next = await setAddonFolder();
      // The RETURNED status is the only authority for this block's state.
      recordAddonFolder(next);
      setNote(next.path !== undefined ? { kind: 'set', path: next.path } : null);
    } catch (rejection) {
      setAddonFolderError(installedAppErrorFrom(rejection));
    } finally {
      setBusy(false);
      setAddonFolderBusy(false);
      // A folder change changes the listing too: re-read it so the rows the user
      // manages describe the folder they just set.
      void refreshInstalledApps();
      focusChoose();
    }
  }, [busy, focusChoose]);

  const handleClear = React.useCallback(async () => {
    if (busy) return;
    setNote(null);
    setAddonFolderError(null);
    setBusy(true);
    setAddonFolderBusy(true);
    try {
      const next = await clearAddonFolder();
      recordAddonFolder(next);
      setNote({ kind: 'clear' });
    } catch (rejection) {
      setAddonFolderError(installedAppErrorFrom(rejection));
    } finally {
      setBusy(false);
      setAddonFolderBusy(false);
      void refreshInstalledApps();
      // Clear just unmounted its own control — hand focus back to Choose.
      focusChoose();
    }
  }, [busy, focusChoose]);

  const hasFolder = status !== null && status.path !== undefined;
  const conditionLine =
    status !== null && (status.state === 'missing' || status.state === 'unreadable' || status.state === 'empty')
      ? status.state === 'missing'
        ? ADDON_FOLDER_MISSING_LINE
        : status.state === 'unreadable'
          ? ADDON_FOLDER_UNREADABLE_LINE
          : ADDON_FOLDER_EMPTY_LINE
      : null;

  return (
    <SettingsSectionGroup
      title={ADDON_FOLDER_HEADING}
      testId="settings-addon-folder-block"
      headingTestId="settings-addon-folder-heading"
    >
      {/* 2 — the path row (or the not-yet-settled line). The path is a DATUM and
          is never clamped: a truncated path cannot be checked against the folder
          the user picked (G-274). */}
      {unsettled ? (
        <Box data-testid="settings-addon-folder-loading" mt={2}>
          <Skeleton height="14px" width="220px" _motionReduce={{ animation: 'none' }} />
        </Box>
      ) : (
        <Box data-testid="settings-addon-folder-path" mt={2}>
          {status !== null && status.path !== undefined ? (
            <>
              <Text fontFamily="mono" fontSize="xs" color="fg.default" wordBreak="break-all">
                {status.path}
              </Text>
              <Text fontSize="xs" color="fg.muted" mt={0.5}>
                {status.appCount > 0
                  ? addonFolderCountSentence(status.appCount)
                  : status.state === 'ok'
                    ? ADDON_FOLDER_ZERO_LINE
                    : ''}
              </Text>
            </>
          ) : (
            <>
              <Text fontSize="xs" color="fg.default">
                {ADDON_FOLDER_UNSET_LINE}
              </Text>
              <Text fontSize="xs" color="fg.muted" mt={0.5}>
                {ADDON_FOLDER_UNSET_HELP}
              </Text>
            </>
          )}
        </Box>
      )}

      {/* 3 — the controls. ONE Choose/Change slot whose label swaps on state (the
          shipped toggle idiom), then Clear only when there is something to clear.
          Both carry explicit 44px floors: the pane's shipped `size="sm"` Buttons
          do NOT declare one (A11Y-TARGET-SIZE). */}
      <HStack gap={2} align="center" mt={3}>
        <Button
          ref={chooseRef}
          type="button"
          size="sm"
          data-testid="settings-addon-folder-choose"
          minH="44px"
          minW="44px"
          px={4}
          borderRadius="md"
          loading={busy}
          disabled={busy}
          onClick={() => void handleChoose()}
          transition="background-color 0.15s ease, border-color 0.15s ease"
          _motionReduce={{ transition: 'none' }}
        >
          {hasFolder ? ADDON_FOLDER_CHANGE_LABEL : ADDON_FOLDER_CHOOSE_LABEL}
        </Button>
        {hasFolder ? (
          <Button
            type="button"
            size="sm"
            data-testid="settings-addon-folder-clear"
            minH="44px"
            minW="44px"
            px={4}
            borderRadius="md"
            loading={busy}
            disabled={busy}
            onClick={() => void handleClear()}
            transition="background-color 0.15s ease, border-color 0.15s ease"
            _motionReduce={{ transition: 'none' }}
          >
            {ADDON_FOLDER_CLEAR_LABEL}
          </Button>
        ) : null}
      </HStack>

      {/* 4 — the condition row: missing/unreadable/empty only. A plain state
          report — never a refusal code, never the #3463 amber band. */}
      {conditionLine !== null ? (
        <Text data-testid="settings-addon-folder-state" fontSize="xs" color="fg.default" mt={2}>
          {conditionLine}
        </Text>
      ) : null}

      {/* 5 + 6 — the folder's own list: the valid app folders first, then the
          shadowed ones, then the rows that name a failure. The valid siblings
          stay visible ABOVE the row that names a failure (R-2.2c). */}
      {status !== null && status.apps.length > 0 ? (
        <VStack role="list" align="stretch" gap={0} mt={2}>
          {status.apps.map((app) => (
            <HStack
              key={`valid:${app.folder}`}
              role="listitem"
              data-testid="settings-addon-folder-apps"
              data-app-id={app.id}
              data-folder={app.folder}
              py={2}
              gap={2}
              borderBottom="1px solid"
              borderColor="border.subtle"
            >
              <Text fontSize="sm" color="fg.default" lineClamp={1}>
                {app.displayName}
              </Text>
              <Text fontFamily="mono" fontSize="xs" color="fg.muted" lineClamp={1}>
                {app.id}
              </Text>
              <Text fontFamily="mono" fontSize="xs" color="fg.muted" lineClamp={1} ml="auto">
                {app.folder}
              </Text>
            </HStack>
          ))}
        </VStack>
      ) : null}

      {status !== null && status.shadowed.length > 0 ? (
        <VStack role="list" align="stretch" gap={0} mt={2}>
          {status.shadowed.map((row) => (
            <HStack
              key={`shadowed:${row.folder}`}
              role="listitem"
              data-testid="settings-addon-folder-shadowed"
              data-app-id={row.id}
              data-folder={row.folder}
              data-refusal-code={row.code}
              mt={1}
              gap={1.5}
              align="flex-start"
            >
              <Icon
                as={LuInfo}
                boxSize="3.5"
                color="fg.muted"
                aria-hidden="true"
                flexShrink={0}
                mt="0.5"
              />
              <Text fontSize="xs" color="fg.muted">
                {'"'}{row.id}{'"'} — {addonFolderShadowSentence(row.folder)}
              </Text>
            </HStack>
          ))}
        </VStack>
      ) : null}

      {status !== null && status.invalidFolders.length > 0 ? (
        <VStack role="list" align="stretch" gap={0} mt={2}>
          {status.invalidFolders.map((row) => (
            <HStack
              key={`invalid:${row.folder}`}
              role="listitem"
              data-testid="settings-addon-folder-invalid"
              data-folder={row.folder}
              data-refusal-code={row.code}
              mt={1}
              gap={1.5}
              align="flex-start"
            >
              <Icon
                as={LuCircleAlert}
                boxSize="3.5"
                color="status.errorStrong"
                aria-hidden="true"
                flexShrink={0}
                mt="0.5"
              />
              <Text fontSize="xs" color="fg.default">
                <chakra.span fontFamily="mono">{row.folder}</chakra.span>{' '}
                {folderRefusalCopy(row.code)}
              </Text>
            </HStack>
          ))}
        </VStack>
      ) : null}

      {status !== null && status.conflicts.length > 0 ? (
        <VStack role="list" align="stretch" gap={0} mt={2}>
          {status.conflicts.map((row) => (
            <HStack
              key={`conflict:${row.id}`}
              role="listitem"
              data-testid="settings-addon-folder-conflict"
              data-app-id={row.id}
              data-picked={row.picked}
              mt={1}
              gap={1.5}
              align="flex-start"
            >
              <Icon
                as={LuInfo}
                boxSize="3.5"
                color="fg.muted"
                aria-hidden="true"
                flexShrink={0}
                mt="0.5"
              />
              <Text fontSize="xs" color="fg.muted">
                {addonFolderConflictSentence(row.id, row.folders, row.picked)}
              </Text>
            </HStack>
          ))}
        </VStack>
      ) : null}

      {/* 7 — the result strip: the outcome of a USER action (set / re-choose /
          clear), politely announced. The condition rows report the CONDITION;
          this reports the ACTION — two claims, two sources. */}
      <Box role="status" aria-live="polite" mt={2}>
        {note !== null ? (
          <Text data-testid="settings-addon-folder-result" fontSize="xs" color="fg.default">
            {note.kind === 'set'
              ? addonFolderSetSentence(note.path)
              : ADDON_FOLDER_CLEARED_LINE}
          </Text>
        ) : null}
      </Box>

      {/* The block's OWN refusal (a refused set/clear) — never a condition word. */}
      {read.error !== null ? (
        <Box mt={2}>
          <InstalledAppRefusal
            code={read.error.code}
            detail={read.error.detail}
            testId="settings-addon-folder-refusal"
          />
        </Box>
      ) : null}
    </SettingsSectionGroup>
  );
};

export const InstalledAppsSettings: React.FC = () => {
  const status = useInstalledAppsStatus();
  const [installing, setInstalling] = useState(false);
  const [verdict, setVerdict] = useState<Verdict>(null);
  // Consent lives for this mount only: the next pane open re-reads the projection
  // from disk, which is the same authority (UI/UX §8).
  const [consentOverrides, setConsentOverrides] = useState<
    Readonly<Record<string, InstalledAppCapabilityStatus>>
  >({});
  const [consentInFlight, setConsentInFlight] = useState<ReadonlySet<string>>(() => new Set());
  const [consentError, setConsentError] = useState<InstalledAppError | null>(null);

  // #3144 management state.
  const [manageBusyId, setManageBusyId] = useState<string | null>(null);
  const [actionRefusal, setActionRefusal] = useState<InstalledAppError | null>(null);
  const [removalTarget, setRemovalTarget] = useState<InstalledAppEntry | null>(null);

  // #3463 — the third-party insecurity gate. Both install controls open the
  // warning dialog first; nothing is picked or invoked until explicit acknowledge.
  const [pendingInstall, setPendingInstall] = useState<PendingInstallKind | null>(null);
  const [installDeclined, setInstallDeclined] = useState(false);
  // Spec #3531 — the advisory companion security-check report. The dialog is
  // open iff `securityReport !== null`; `reportKind` remembers which install
  // control opened the flow so the user's install action calls that wrapper;
  // `securityDeclined` renders the report-decline strip (distinct from the
  // warning-decline strip — copy honesty, G-475).
  const [securityReport, setSecurityReport] = useState<InstalledAppSecurityReport | null>(null);
  const [reportKind, setReportKind] = useState<PendingInstallKind | null>(null);
  const [securityDeclined, setSecurityDeclined] = useState(false);
  // Spec #3463 FIX-2 (E-4): a SYNCHRONOUS re-entrancy latch for the install
  // flow. React state (`installing`) is not observable until the next render,
  // so two activations of the acknowledge control inside one task (a
  // double-click) would both read `installing === false` and start two pickers.
  // The ref is set before the first `await` and released in `finally`, on both
  // success and refusal/throw so a refused install leaves the controls live.
  // Spec #3531: it guards the CHECK step as well as the install step.
  const installInFlightRef = useRef(false);

  const installButtonRef = useRef<HTMLButtonElement | null>(null);
  const removalTriggerRef = useRef<HTMLElement | null>(null);
  const toggleRefs = useRef<Map<string, HTMLButtonElement | null>>(new Map());
  const registerToggle = useCallback((id: string, node: HTMLButtonElement | null) => {
    if (node) toggleRefs.current.set(id, node);
    else toggleRefs.current.delete(id);
  }, []);

  // The panel asks for the list when it mounts — nothing reads the registry at
  // startup (R-5.5). A plain `[]` dependency: the store notifies subscribers on
  // its own, so a store update never re-runs this effect (the #523 loop class).
  useEffect(() => {
    void refreshInstalledApps();
  }, []);

  const handleInstallRequest = useCallback(
    (kind: PendingInstallKind) => {
      if (installing || installInFlightRef.current) return;
      // Starting a flow clears both decline strips, any open report and the
      // previous verdict.
      setInstallDeclined(false);
      setSecurityDeclined(false);
      setSecurityReport(null);
      setReportKind(null);
      setVerdict(null);
      setPendingInstall(kind);
    },
    [installing],
  );

  /**
   * Run the shipped install command for one kind (Spec #3463: invoked only after
   * the warning dialog was explicitly acknowledged; Spec #3531: from the report
   * dialog's explicit install action, with the report's resolved `archivePath`
   * so no second picker opens). The synchronous latch lives here so EVERY caller
   * gets it, and it is set before any state update or await: a second activation
   * in the same task reads the ref and returns without starting a second
   * flow/picker.
   */
  const runInstall = useCallback(
    async (kind: PendingInstallKind, archivePath?: string) => {
      if (installInFlightRef.current) return;
      installInFlightRef.current = true;
      setInstalling(true);
      setVerdict(null);
      try {
        const entry =
          kind === 'development'
            ? await installDevelopmentPackage(archivePath)
            : await installPackage(archivePath);
        recordInstalledApp(entry);
        setVerdict({ kind: 'success', entry });
      } catch (rejection) {
        setVerdict({ kind: 'refusal', error: installedAppErrorFrom(rejection) });
      } finally {
        // R-3.5: a refusal is data on screen, never a wedged install surface.
        installInFlightRef.current = false;
        setInstalling(false);
      }
    },
    [],
  );

  /**
   * Spec #3531 — acknowledge runs the advisory companion security check FIRST
   * (no `archivePath`, so the command opens the native picker once), before any
   * install command. `cancelled` closes the flow silently; a rejection renders
   * the existing refusal and opens no report; a report opens the report dialog.
   */
  const handleWarningAcknowledge = useCallback(() => {
    const kind = pendingInstall;
    if (kind === null || installing || installInFlightRef.current) return;
    // Synchronous latch: guards the CHECK step (a double acknowledge starts one
    // check/picker, never two) and is released when the step settles.
    installInFlightRef.current = true;
    setPendingInstall(null);
    setInstallDeclined(false);
    setVerdict(null);
    setReportKind(kind);
    setInstalling(true);
    void (async () => {
      try {
        const outcome = await checkInstalledAppSecurity();
        if (outcome.kind === 'cancelled') {
          // R-1.4: a dismissed picker closes the flow silently — no report, no
          // decline strip, no install; the controls return live.
          setReportKind(null);
          return;
        }
        // R-1.2: the report opens the dialog; no install command runs yet.
        setSecurityReport(outcome.report);
      } catch (rejection) {
        // R-4.2: the check's frozen refusal renders in the existing refusal slot;
        // no report dialog, no install call.
        setReportKind(null);
        setVerdict({ kind: 'refusal', error: installedAppErrorFrom(rejection) });
      } finally {
        installInFlightRef.current = false;
        setInstalling(false);
      }
    })();
  }, [installing, pendingInstall]);

  const handleWarningDecline = useCallback(() => {
    if (pendingInstall === null || installInFlightRef.current) return;
    setPendingInstall(null);
    setInstalling(false);
    setInstallDeclined(true);
  }, [pendingInstall]);

  /**
   * Spec #3531 — the report dialog's explicit install choice. Runs the install
   * wrapper for the kind that opened the flow with the report's resolved
   * `archivePath` (no second picker), then closes the dialog when it settles.
   */
  const handleReportInstall = useCallback(async () => {
    const kind = reportKind;
    const report = securityReport;
    if (kind === null || report === null || installInFlightRef.current) return;
    await runInstall(kind, report.archivePath);
    setSecurityReport(null);
    setReportKind(null);
  }, [reportKind, securityReport, runInstall]);

  /** Spec #3531 — decline / Escape / backdrop on the report: no install, new strip. */
  const handleReportDecline = useCallback(() => {
    if (securityReport === null || installInFlightRef.current) return;
    setSecurityReport(null);
    setReportKind(null);
    setSecurityDeclined(true);
  }, [securityReport]);

  // ── #3144 — the three management actions ──────────────────────────────────

  const handleToggle = useCallback(
    async (entry: InstalledAppEntry) => {
      if (manageBusyId !== null) return;
      setActionRefusal(null);
      setManageBusyId(entry.id);
      try {
        const next =
          entry.state === 'disabled'
            ? await enableInstalledApp(entry.id)
            : await disableInstalledApp(entry.id);
        // The command's returned entry is the authority for the row's state.
        replaceInstalledApp(next);
      } catch (rejection) {
        // Nothing was painted optimistically, so there is nothing to roll back.
        setActionRefusal(installedAppErrorFrom(rejection));
      } finally {
        // A refusal is data on screen, never a wedged control.
        setManageBusyId(null);
      }
    },
    [manageBusyId],
  );

  const handleRemoveRequest = useCallback(
    (entry: InstalledAppEntry, trigger: HTMLElement | null) => {
      // Spec #3498 ST-3 — the clicked Remove control is the dialog's trigger:
      // Cancel/Escape returns focus to it (the shared primitive's finalFocusEl).
      removalTriggerRef.current = trigger;
      setActionRefusal(null);
      setRemovalTarget(entry);
    },
    [],
  );

  const handleRemoveCancel = useCallback(() => {
    if (manageBusyId !== null) return;
    setRemovalTarget(null);
  }, [manageBusyId]);

  const handleRemoveConfirm = useCallback(async () => {
    const target = removalTarget;
    if (target === null || manageBusyId !== null) return;
    // The focus hand-off target is resolved BEFORE the row leaves the list.
    const rows = status.entries;
    const index = rows.findIndex((candidate) => candidate.id === target.id);
    const nextId = index >= 0 && index + 1 < rows.length ? rows[index + 1].id : null;

    setManageBusyId(target.id);
    try {
      await removeInstalledApp(target.id);
      // Spec #3498 ST-2 (round 2) — the next row's toggle, else the install
      // control. Resolved while both are still connected, BEFORE the close.
      const focusTarget =
        (nextId ? toggleRefs.current.get(nextId) : null) ?? installButtonRef.current;
      // The shared destructive-confirm primitive reads `triggerRef.current`
      // lazily in BOTH close sites (its close effect and Ark's `finalFocusEl`).
      // The clicked Remove control unmounts with the removed row, so RE-POINT
      // the ref to the connected next control BEFORE closing the dialog: the
      // primitive's own close return then lands there (never the section `h2`
      // fallback), with no primitive edit and no new prop. Success path ONLY —
      // a refusal leaves the ref on the still-connected Remove trigger.
      if (focusTarget) removalTriggerRef.current = focusTarget;
      setRemovalTarget(null);
      forgetInstalledApp(target.id);
      // Idempotent safety net: re-focus the same target on the next frame.
      const frame = window.requestAnimationFrame(() => {
        focusTarget?.focus();
      });
      // Best-effort: cancel the frame if the pane unmounts first.
      void frame;
    } catch (rejection) {
      // The dialog closes on submit; the pane reports the refusal (one slot).
      // `removalTriggerRef` is NOT re-pointed here: focus returns to the
      // still-connected Remove control that opened the dialog.
      setRemovalTarget(null);
      setActionRefusal(installedAppErrorFrom(rejection));
    } finally {
      setManageBusyId(null);
    }
  }, [manageBusyId, removalTarget, status.entries]);

  // Spec #3498 ST-2 — the verdict slot carries ONLY verdict-driven outcomes: an
  // install refusal, an install success, a declined warning, or a refused
  // management action. A failed list read is NOT mirrored here (it renders the
  // shared SettingsErrorState in the installed group).
  const installRefusal: InstalledAppError | null =
    verdict?.kind === 'refusal' ? verdict.error : null;

  const showSkeletons = status.loading && !status.settled;
  const listError = !showSkeletons && status.error !== null;
  const showEmpty = !showSkeletons && status.error === null && status.entries.length === 0;
  const showList = !showSkeletons && status.entries.length > 0;

  // The grants section describes the SAME snapshot the list describes (Adjudication
  // 10.1: it renders when the list is settled and non-empty — EVERY entry gets a
  // row, a row whose app declares nothing renders `grants-empty`). Absent in
  // loading / empty / list-load-failed.
  const showConsent = !showSkeletons && status.entries.length > 0;

  // ONE verdict member at a time (R-3.4; Spec #3531 R-5.9): declined warning →
  // declined report → install refusal → install success → refused management
  // action. Each is a direct pane child.
  const verdictSlot =
    installDeclined ? (
      <Box
        data-testid="installed-apps-install-declined"
        role="alert"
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
          <Text fontSize="sm" color="fg.default" lineHeight="short">
            {THIRD_PARTY_INSTALL_DECLINED_SENTENCE}
          </Text>
        </HStack>
      </Box>
    ) : securityDeclined ? (
      <Box
        data-testid="installed-apps-security-declined"
        role="alert"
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
          <Text fontSize="sm" color="fg.default" lineHeight="short">
            {SECURITY_REPORT_DECLINED_SENTENCE}
          </Text>
        </HStack>
      </Box>
    ) : installRefusal !== null ? (
      <InstalledAppRefusal
        code={installRefusal.code}
        detail={installRefusal.detail}
        field={installRefusal.field}
      />
    ) : verdict?.kind === 'success' ? (
      <HStack
        data-testid="installed-apps-install-success"
        role="status"
        aria-live="polite"
        gap={2}
        px={3}
        py={2.5}
        bg={tint('var(--status-success)', 10)}
        borderWidth="1px"
        borderStyle="solid"
        borderColor="border.default"
        borderRadius="md"
      >
        <Icon as={LuCircleCheck} boxSize="4" color="var(--status-success)" aria-hidden="true" />
        <Text fontSize="sm" color="fg.default">
          {verdict.entry.mode === 'development'
            ? installDevelopmentSuccessSentence(verdict.entry.displayName)
            : installSuccessSentence(verdict.entry.displayName)}
        </Text>
      </HStack>
    ) : actionRefusal !== null ? (
      <InstalledAppRefusal
        code={actionRefusal.code}
        detail={actionRefusal.detail}
        field={actionRefusal.field}
        testId="installed-apps-action-refusal"
        reasonText={managementRefusalCopy(actionRefusal.code)}
      />
    ) : null;

  const consentStatusFor = useCallback(
    (entry: InstalledAppEntry): InstalledAppCapabilityStatus =>
      consentOverrides[entry.id] ?? entry.capabilities,
    [consentOverrides],
  );

  const handleConsent = useCallback(
    async (appId: string, capability: string, currentlyAllowed: boolean) => {
      const key = consentPairKey(appId, capability);
      if (consentInFlight.has(key)) return;

      // Synchronous acknowledgement: THIS control acknowledges, nothing else.
      setConsentInFlight((previous) => {
        const next = new Set(previous);
        next.add(key);
        return next;
      });
      setConsentError(null);
      try {
        const next = currentlyAllowed
          ? await revokeCapabilityConsent(appId, capability)
          : await grantCapabilityConsent(appId, capability);
        // The command's returned status is the authority for this row.
        setConsentOverrides((previous) => ({ ...previous, [appId]: next }));
      } catch (rejection) {
        // Nothing was painted optimistically, so there is nothing to roll back.
        setConsentError(installedAppErrorFrom(rejection));
      } finally {
        setConsentInFlight((previous) => {
          const next = new Set(previous);
          next.delete(key);
          return next;
        });
      }
    },
    [consentInFlight],
  );

  return (
    <VStack data-testid="installed-apps-pane" align="stretch" gap={6} minW={0} w="100%">
      {/* 1 — header + the trust-tier statement through the shared section header
          (content-mode h2; Spec #3498 ST-2). The label is always Third-party apps. */}
      <SettingsSectionHeader
        variant="heading"
        title={THIRD_PARTY_SECTION_TITLE}
        description={THIRD_PARTY_SECTION_DESCRIPTION}
      />

      {/* 2 — the add group: one shared row whose control slot holds the two
          install buttons (the catalogue anchors stay on the controls). */}
      <SettingsSectionGroup
        title={THIRD_PARTY_GROUP_ADD_TITLE}
        testId={THIRD_PARTY_GROUP_ADD_TEST_ID}
      >
        <SettingsSettingRow
          testId={INSTALL_ROW_TEST_ID}
          label={INSTALL_ROW_LABEL}
          description={UNSIGNED_PACKAGE_NOTE}
          controlTestId={INSTALL_ROW_CONTROLS_TEST_ID}
        >
          <HStack gap={2}>
            <Button
              ref={installButtonRef}
              data-testid="installed-apps-install-button"
              size="sm"
              minH="32px"
              borderRadius="md"
              loading={installing}
              disabled={installing}
              onClick={() => handleInstallRequest('install')}
              bg="accent.solid"
              color="fg.onAccent"
              _hover={{ opacity: 0.9 }}
            >
              <Icon as={LuPackagePlus} aria-hidden="true" boxSize="4" />
              {INSTALL_BUTTON_LABEL}
            </Button>
            {/* The shipped way to load a work-in-progress build (Spec #3241). A TEXT
                button whose visible label IS its accessible name — never icon-only.
                Neutral `outline` chrome: loading a development build is an ordinary
                author action, and amber chrome would pre-empt the marking by implying
                the action itself is risky (it has exactly a normal install's reach). */}
            <Button
              data-testid="installed-apps-install-development-button"
              size="sm"
              variant="outline"
              minH="32px"
              borderRadius="md"
              loading={installing}
              disabled={installing}
              onClick={() => handleInstallRequest('development')}
            >
              {INSTALL_DEVELOPMENT_BUTTON_LABEL}
            </Button>
          </HStack>
        </SettingsSettingRow>
      </SettingsSectionGroup>

      {/* 3 — the addon-folder block (Spec #3503, AC1/AC2). Rendered
          UNCONDITIONALLY: the two ways to add a third-party app read as one
          chunk, and a folder's condition changes ONLY this block — the pane's
          list, empty and consent regions are untouched by it. */}
      <AddonFolderBlock />

      {/* 4 — the verdict slot. ONE member at a time; a failed list read is NOT
          mirrored here. Direct pane child, outside every group. */}
      {verdictSlot}

      {/* 5 — the installed group: list error, loading / list (+ legend) / empty. */}
      <SettingsSectionGroup
        title={THIRD_PARTY_GROUP_INSTALLED_TITLE}
        testId={THIRD_PARTY_GROUP_INSTALLED_TEST_ID}
      >
        {/* A failed list read renders the shared SettingsErrorState above the
            list/empty region; the empty state never renders while the error
            stands, and a stale non-empty snapshot stays listed beside it. */}
        {listError ? (
          <SettingsErrorState
            testId="installed-apps-list-error"
            role="alert"
            dataAttributes={{ 'data-refusal-code': status.error!.code }}
            message={THIRD_PARTY_LIST_ERROR_MESSAGE}
            nextStep={THIRD_PARTY_LIST_ERROR_NEXT_STEP}
            detail={status.error!.detail}
            action={
              <Button
                data-testid="installed-apps-list-error-retry"
                type="button"
                size="sm"
                variant="outline"
                minH="32px"
                borderRadius="md"
                onClick={() => void refreshInstalledApps()}
              >
                {RETRY_BUTTON_LABEL}
              </Button>
            }
          />
        ) : null}

        {showSkeletons ? (
          <SettingsLoadingSkeleton
            rows={3}
            label="Loading third-party apps"
            testId="installed-apps-loading"
          />
        ) : showList ? (
          <>
            <VStack role="list" data-testid="installed-apps-list" align="stretch" gap={0}>
              {status.entries.map((entry) => (
                <InstalledAppRow
                  key={entry.id}
                  entry={entry}
                  busy={manageBusyId === entry.id}
                  onToggle={(target) => void handleToggle(target)}
                  onRemove={handleRemoveRequest}
                  registerToggle={registerToggle}
                />
              ))}
            </VStack>
            {/* The inventory legend — ONE muted line, iff the list is non-empty (Adjudication §8). */}
            <Text data-testid="installed-apps-state-legend" fontSize="xs" color="fg.muted">
              {STATE_LEGEND_LINE}
            </Text>
          </>
        ) : showEmpty ? (
          <SettingsEmptyState
            testId="installed-apps-empty"
            title={EMPTY_HEADLINE}
            description={EMPTY_NEXT_ACTION}
          />
        ) : null}
      </SettingsSectionGroup>

      {/* 6 — the grants section (Spec #3146, widened by #3144). Its OWN section:
          one row per application, one line per DECLARED capability. Never inside
          an entry row — the management controls live in the row, the consent
          controls live here. */}
      {showConsent ? (
        <SettingsSectionGroup
          testId="installed-apps-consent-section"
          title={CONSENT_SECTION_HEADING}
          description={CONSENT_SECTION_INTRO}
          headingTestId="installed-apps-consent-heading"
        >
          <Text fontSize="xs" color="fg.muted">
            {CONSENT_SCOPE_LINE}
          </Text>

          {/* S5 — a refused consent command. `role="alert"` because the user did
              not cause it; the shipped install-vocabulary sentence + mono field. */}
          {consentError ? (
            <InstalledAppRefusal
              code={consentError.code}
              detail={consentError.detail}
              field={consentError.field}
              testId="installed-apps-consent-refusal"
            />
          ) : null}

          <VStack role="list" align="stretch" gap={0}>
            {status.entries.map((entry) => {
              const entryStatus = consentStatusFor(entry);
              return (
                <Box
                  key={entry.id}
                  role="listitem"
                  data-testid="installed-apps-consent-row"
                  data-app-id={entry.id}
                  data-consent-state={consentStateValue(entryStatus)}
                  py={3}
                  borderBottom="1px solid"
                  borderColor="border.subtle"
                >
                  <Text fontSize="sm" fontWeight={600} color="fg.default" lineClamp={1}>
                    {entry.displayName}
                  </Text>
                  <Text fontFamily="mono" fontSize="xs" color="fg.muted" lineClamp={1}>
                    {entry.id}
                  </Text>

                  {entryStatus.declared.length === 0 ? (
                    <Text
                      data-testid="installed-apps-grants-empty"
                      fontSize="sm"
                      color="fg.default"
                      mt={2}
                    >
                      {GRANTS_EMPTY_LINE}
                    </Text>
                  ) : (
                    entryStatus.declared.map((capability) => {
                      // The backend's OWN classification is authoritative; the
                      // known-union check covers a crafted projection carrying an
                      // id this build's union does not know (F-7.29 S8) — it is
                      // still a high-risk line, just with no nameable copy.
                      const isHighRisk =
                        entryStatus.highRisk.includes(capability) ||
                        (HIGH_RISK_CAPABILITY_IDS as readonly string[]).includes(capability);
                      const copy = declaredCapabilityCopy(capability);
                      const allowed = entryStatus.consented.includes(capability);
                      const key = consentPairKey(entry.id, capability);
                      const busy = consentInFlight.has(key);
                      // Spec #3504 ST-6 — the status line prefers the capability's
                      // own note; a capability with no note renders the shipped
                      // shared line byte-identically. The source is a FACT, always
                      // present, so QA can tell the two apart (never an absence).
                      const capabilityNote = copy
                        ? allowed
                          ? copy.grantedNote
                          : copy.blockedNote
                        : undefined;
                      const statusSource =
                        capabilityNote !== undefined ? 'capability' : 'shared';
                      const statusLine =
                        capabilityNote ??
                        (allowed ? CONSENT_ENABLED_LINE : CONSENT_BLOCKED_LINE);
                      return (
                        <HStack
                          key={key}
                          mt={2}
                          gap={2}
                          align="flex-start"
                          data-capability={capability}
                          data-capability-class={isHighRisk ? 'high-risk' : 'ordinary'}
                        >
                          <Icon
                            as={isHighRisk ? (allowed ? LuShieldCheck : LuShieldOff) : LuCircleCheck}
                            boxSize="4"
                            aria-hidden="true"
                            color={
                              isHighRisk && allowed
                                ? 'var(--status-success)'
                                : isHighRisk
                                  ? 'fg.muted'
                                  : 'fg.muted'
                            }
                            mt="0.5"
                            flexShrink={0}
                          />
                          <Box minW={0} flex="1">
                            {/* The class TAG is TEXT — the AC-4 distinction is never colour alone. */}
                            <Text
                              fontSize="xs"
                              fontWeight={600}
                              color="fg.default"
                              textTransform="uppercase"
                              letterSpacing="0.04em"
                            >
                              {isHighRisk ? HIGH_RISK_CLASS_TAG : ORDINARY_CLASS_TAG}
                            </Text>
                            {/* An id this build cannot name is SHOWN, never filtered out. */}
                            <Text fontSize="sm" color="fg.default">
                              {copy ? copy.consequence : UNKNOWN_CAPABILITY_LINE}
                            </Text>
                            {/* The exact grant, in mono — the readback, never the label. */}
                            <Text fontFamily="mono" fontSize="xs" color="fg.muted" mt={0.5}>
                              {capability}
                            </Text>
                            {/* Only a high-risk grant carries a chip + control; an ordinary
                                declared capability is always held and is never shown as a grant. */}
                            {isHighRisk ? (
                              <>
                                <HStack
                                  mt={1}
                                  px={2}
                                  py={0.5}
                                  display="inline-flex"
                                  borderRadius="full"
                                  borderWidth="1px"
                                  borderColor="border.subtle"
                                  bg={allowed ? tint('var(--status-success)', 12) : 'transparent'}
                                >
                                  <Text fontSize="xs" fontWeight={600} color="fg.default">
                                    {allowed ? CONSENT_STATE_ALLOWED : CONSENT_STATE_NOT_ALLOWED}
                                  </Text>
                                </HStack>
                                <Text
                                  data-testid="installed-apps-consent-status"
                                  data-status-source={statusSource}
                                  fontSize="xs"
                                  color="fg.muted"
                                  mt={1}
                                  role="status"
                                  aria-live="polite"
                                >
                                  {statusLine}
                                </Text>
                              </>
                            ) : null}
                          </Box>
                          {/* One control per (application, capability) pair, in the SAME
                              DOM slot either way. High-risk + nameable only. */}
                          {isHighRisk && copy ? (
                            <Button
                              size="xs"
                              minH="24px"
                              minW="24px"
                              borderRadius="md"
                              alignSelf="flex-start"
                              flexShrink={0}
                              data-testid={
                                allowed
                                  ? 'installed-apps-consent-revoke'
                                  : 'installed-apps-consent-grant'
                              }
                              data-app-id={entry.id}
                              data-capability={capability}
                              aria-label={
                                allowed
                                  ? revokeConsentLabel(entry.displayName, copy.verb)
                                  : allowConsentLabel(entry.displayName, copy.verb)
                              }
                              loading={busy}
                              disabled={busy}
                              _motionReduce={{ transition: 'none', animation: 'none' }}
                              spinner={<Spinner size="inherit" borderWidth="0.125em" color="inherit" _motionReduce={{ transition: 'none', animation: 'none' }} />}
                              onClick={() => void handleConsent(entry.id, capability, allowed)}
                            >
                              {allowed ? REVOKE_BUTTON_TEXT : ALLOW_BUTTON_TEXT}
                            </Button>
                          ) : null}
                        </HStack>
                      );
                    })
                  )}
                </Box>
              );
            })}
          </VStack>
        </SettingsSectionGroup>
      ) : null}

      {/* 7 — the v1 limitations. Always visible, never dismissible, not focusable.
          Direct pane child; the shell owns padding. */}
      <Box
        data-testid="installed-apps-limitations"
        px={3}
        py={2.5}
        bg="bg.subtle"
        borderWidth="1px"
        borderStyle="solid"
        borderColor="border.subtle"
        borderRadius="md"
      >
        <Text fontSize="xs" fontWeight={600} color="fg.default">
          {LIMITATIONS_HEADING}
        </Text>
        <Text fontSize="xs" color="fg.muted" mt={1}>
          {LIMITATIONS_SENTENCE}
        </Text>
      </Box>

      {/* AC-3 — the removal confirmation. Rendered only while a target is set
          (`open={entry !== null}` inside the adapter); the clicked Remove control
          is the trigger whose focus is returned on Cancel/Escape. On a successful
          removal `handleRemoveConfirm` re-points that ref to the next row's
          toggle, else `installed-apps-install-button`, BEFORE closing, so the
          primitive's close return lands on a connected control (never the
          section `h2` fallback). */}
      <RemoveInstalledAppDialog
        entry={removalTarget}
        busy={manageBusyId !== null}
        onCancel={handleRemoveCancel}
        onConfirm={() => void handleRemoveConfirm()}
        triggerRef={removalTriggerRef}
      />

      {/* Spec #3463 — the third-party insecurity warning gate. Both install
          controls open it first; nothing is picked or invoked until acknowledged. */}
      <ThirdPartyWarningDialog
        open={pendingInstall !== null}
        context="install"
        busy={false}
        onAcknowledge={handleWarningAcknowledge}
        onDecline={handleWarningDecline}
      />

      {/* Spec #3531 — the advisory companion security-check report dialog. Open
          iff a report resolved from the check; `busy` is true only while the
          chosen install command is in flight (the check-in-flight busy state is
          on the two install controls above). */}
      <SecurityCheckReportDialog
        open={securityReport !== null}
        report={securityReport}
        busy={installing}
        onInstall={() => void handleReportInstall()}
        onDecline={handleReportDecline}
      />
    </VStack>
  );
};
