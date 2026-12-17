/**
 * FredoApplicationClass - Base class for grid-based features
 * 
 * All features that render in the Home grid should extend this class.
 * Enforces a consistent pattern for event processing, rendering, and configuration.
 * 
 * Features that extend this class:
 * - Diagram (Infrastructure Diagram)
 * - Mission Monitor (real-time agent activity graph)
 *
 * Features that DO NOT extend this class:
 * - StreamStatus (fixed position status indicator)
 * - Dashboard (fallback when grid is empty)
 * - Settings (modal/panel components)
 *
 * ## Live data
 *
 * Features read live agent activity through the RTDB row store —
 * `useEventRows(eventType, args, options)` subscribes typed rows
 * (`ChatRow`/`ToolUseRow`/`AgentSessionRow`) with replay + live patches.
 * The v1 per-feature contract-delivery machinery was deleted in Spec #2788
 * P5.1.
 * 
 * ## Sending Responses to MCP
 * 
 * Features can send user responses back to the AI agent via the generic response system:
 * 
 * ```typescript
 * import { sendFeatureResponse } from '../utils/featureResponseApi';
 * import { useExtension } from '../app/providers/ExtensionProvider';
 * 
 * const MyFeature = () => {
 *   const { connectionId } = useExtension();
 *   
 *   const handleAction = async () => {
 *     await sendFeatureResponse(connectionId, 'my-feature', {
 *       action: 'confirmed',
 *       data: { /* feature-specific payload *\/ }
 *     });
 *   };
 * };
 * ```
 * 
 * The AI agent receives all responses for the session via the `uiResponses` array.
 */

import type { ReactElement } from 'react';
import type { IconType } from 'react-icons';
import type { GridItemConfig } from './types';
import type { AgentSurfaceComponent } from '../app-agent';

/** The five top-level Settings groups, in catalogue order (`settingsCatalog.ts`). */
export type SettingsGroupId = 'general' | 'companion' | 'agent-data' | 'applications' | 'about';

/** Where an application's settings contribution renders inside Settings. */
export type SettingsContributionPlacement = 'section' | 'in-section';

/** The one save model the Settings shell offers: each control applies immediately. */
export type SettingsContributionSaveSemantics = 'immediate';

/**
 * The declarative settings contribution contract an application declares on
 * `FredoApplicationClass.settingsContribution` (Spec #3489).
 *
 * An application's declaration is discovered from the built-in application
 * registry and resolved by `resolveSettingsContributions`
 * (`applications/settings-app/settingsContributions.ts`):
 *
 * - **Fields:** `id` (stable, `<appId>.<slug>` where `slug` is lowercase
 *   kebab-case — `[a-z0-9]+(-[a-z0-9]+)*`), `title` (non-blank nav label +
 *   section heading), `group` (one of the five `SettingsGroupId` groups),
 *   `placement` (`'section'` adds a nav row in its declared `group`;
 *   `'in-section'` renders inside the section named by `targetSectionId`, never
 *   as a nav row), `targetSectionId` (required iff `placement === 'in-section'`;
 *   must be one of the nine static section ids), `order` (finite number,
 *   ascending within the group), optional `keywords` (extra search synonyms,
 *   matched alongside `title`), `saveSemantics` (must be `'immediate'` — the
 *   shell offers no save registration or footer), and `render()` (returns the
 *   panel content; it is invoked through a per-contribution error boundary).
 * - **Validation:** first failing check refuses the descriptor with a
 *   `SettingsContributionRefusal` naming the app and offending descriptor, in
 *   this order: `reservedId` (an `id` equal to a static section id — checked
 *   BEFORE the id-shape rule), `invalidId`, `unknownGroup`, `invalidPlacement`,
 *   `missingTargetSection` / `unknownTargetSection`, `nonFiniteOrder`,
 *   `missingTitle`, `invalidSaveSemantics`, `missingRender`, then `duplicateId`.
 *   A refused descriptor is never rendered and never crashes the shell; each
 *   unique refusal message is reported once (`console.error`), and every
 *   accepted contribution and static section keeps rendering.
 * - **Collision:** duplicate ids are first-registered-wins (the accepted
 *   descriptor is kept; every later one is refused with `duplicateId` naming
 *   the first-registered application).
 * - **Ordering:** accepted contributions are sorted deterministically by
 *   `group` (catalogue group order: general → companion → agent-data →
 *   applications → about), then `order` ascending, then `title` and `id` in
 *   code-unit order (no locale compare) — stable across reloads.
 * - **Safe rendering:** each contribution renders inside an error boundary; a
 *   throwing `render()` replaces only that contribution with the local
 *   error card ("This app's settings could not be displayed.") while the
 *   shell, sidebar, search and every other contribution remain usable.
 * - **Legacy adapter:** `hasSettings` + `renderSettings()` stay on the class
 *   as a retained legacy path for un-migrated apps. When an application
 *   declares no `settingsContribution` and `hasSettings === true` with a
 *   `renderSettings` function, the shell adapts it into a contribution with
 *   `id: '<appId>.settings'`, `title: app.name`, `group: 'applications'`,
 *   `placement: 'section'`, `order: 100`, no keywords, `legacy: true`. The
 *   declarative `settingsContribution` takes precedence when present: the
 *   legacy fields are ignored for discovery, and an invalid declarative
 *   descriptor is refused — never silently replaced by the legacy adapter.
 *   `hasSettings: true` without a `renderSettings` function contributes no
 *   row (and is not a refusal).
 */
export interface SettingsContribution {
  /** Stable `<appId>.<slug>` id (`slug` lowercase kebab-case). */
  readonly id: string;
  /** Non-blank nav label and shell heading text. */
  readonly title: string;
  /** One of the five top-level Settings groups. */
  readonly group: SettingsGroupId;
  /** `'section'` adds a nav row; `'in-section'` renders inside `targetSectionId`. */
  readonly placement: SettingsContributionPlacement;
  /** Required iff `placement === 'in-section'`; must be a static section id. */
  readonly targetSectionId?: string;
  /** Finite number; ascending within the group (ties by title then id). */
  readonly order: number;
  /** Optional extra search synonyms, matched alongside `title`. */
  readonly keywords?: readonly string[];
  /** Must declare compatibility with the one immediate-apply save model. */
  readonly saveSemantics: SettingsContributionSaveSemantics;
  /** Required — rendered inside the Settings shell's contribution boundary. */
  render(): ReactElement;
}

export abstract class FredoApplicationClass<TProps = {}> {
  // === REQUIRED IMPLEMENTATIONS ===

  /**
   * Stable kebab-case identifier used as the window key.
   * Must be unique across all singleton features.
   */
  abstract readonly id: string;

  /**
   * Display name shown in the grid (when minimized)
   */
  abstract readonly name: string;

  /**
   * Plain-language description of what this application does.
   *
   * REQUIRED — never optional (Spec #3244, AC-1). The description is how Fredo
   * understands the application: the companion resolves it as the app's
   * `AppDescription` (`shared/app-intelligibility`), and an app that declares no
   * description is a **typed failure** (`noDescription`), never a silent gap.
   *
   * Because this is an abstract member (not an optional one), a feature class
   * that omits it fails `tsc` in `pnpm --filter @fredo/ui build` — the build IS
   * the enforcement, and an optional member would be exactly the silent gap
   * AC-1 bans.
   */
  abstract readonly description: string;

  /**
   * Icon shown in the grid (when minimized)
   */
  abstract readonly icon: IconType;

  /**
   * Render the feature component
   * @param props - Optional props to pass to the component
   */
  abstract render(props?: TProps): ReactElement;

  /**
   * The application's agent-readable components (Spec #3289, Landing A — the
   * app-author snapshot surface).
   *
   * REQUIRED — never optional. This is the ONE surface the conformance check reads,
   * through the ONE seam (`shared/app-agent`). Because it is an abstract member (not
   * an optional one), a feature class that omits it fails `tsc` in
   * `pnpm --filter @fredo/ui build` — the build IS the enforcement, and an optional
   * member would be exactly the silent gap AC1 bans ("universal or it is not a
   * mandate"). An application that genuinely exposes no snapshot returns `[]`, which
   * the check FAILS and NAMES (unless it is a declared exempt surface — the check's
   * `EXEMPT_SURFACES`). There is NO per-application enablement table: this is the
   * application's OWN declaration, exactly as `description` is.
   *
   * The components are declared in the bridge's `AgentComponent` shape
   * (`AgentSurfaceComponent`); the seam re-shapes each into Fredo's committed
   * `AgentComponent`. `agentSurfaceComponent()` below is the ordinary app-level entry
   * an application that has no finer-grained components returns.
   */
  abstract agentComponents(): readonly AgentSurfaceComponent[];

  /**
   * The ordinary single app-level agent component: identity (`ref` = id), kind
   * `"application"`, the app's display `name` as the accessible label (a non-empty
   * label makes it a NAMED component the check counts), and the app's `description`
   * as its value. Applications with finer-grained components override
   * `agentComponents()` instead of calling this.
   */
  protected agentSurfaceComponent(): AgentSurfaceComponent {
    return {
      ref: this.id,
      component: 'application',
      label: this.name,
      value: this.description,
      actions: [],
    };
  }
  
  // === DEFAULTS (can override) ===
  
  /**
   * Grid configuration
   * Default: closable and maximizable
   */
  readonly gridConfig: GridItemConfig = {
    closable: true,
    maximizable: true,
  };

  /**
   * Whether this feature should be shown in the app directory / launcher.
   * Showable features are discoverable by the user from the UI.
   * Default: false (hidden from app directory)
   */
  readonly showable: boolean = true;

  /**
   * Whether this feature supports multiple simultaneous instances (factory mode).
   * - false (default, singleton): only one instance exists; incoming events update it.
   * - true (factory): each triggering event spawns a new independent instance.
   */
  readonly isMultiWindow: boolean = false;

  /**
   * Declarative settings contribution (Spec #3489) — the preferred way for an
   * application to contribute settings to the Settings shell. See
   * `SettingsContribution` above for the fields, validation, collision,
   * ordering, error-boundary and legacy-adapter rules.
   *
   * When present, this descriptor is the app's only discovery declaration: the
   * retained legacy `hasSettings` / `renderSettings()` fields are ignored for
   * discovery, and an invalid descriptor is refused (never silently replaced by
   * the legacy adapter).
   */
  readonly settingsContribution?: SettingsContribution;

  /**
   * LEGACY (retained, adapter path): whether this feature has a settings panel.
   * When true and `renderSettings()` is implemented — and no
   * `settingsContribution` is declared — the shell adapts the app into a
   * contribution (`id: '<appId>.settings'`, `title: app.name`,
   * `group: 'applications'`, `placement: 'section'`, `order: 100`, no
   * keywords). A `hasSettings: true` with no `renderSettings` function yields
   * no row (not a refusal).
   * Default: false
   */
  readonly hasSettings: boolean = false;

  /**
   * LEGACY (retained, adapter path): render the feature's settings panel.
   * Used only when `hasSettings` is true and no `settingsContribution` is
   * declared; new contributors should declare `settingsContribution` instead.
   *
   * A discovered settings panel applies each control immediately (with its own
   * inline saved/saving/error feedback); the shell offers no save registration
   * and no shared save action.
   */
  renderSettings?(): ReactElement;

  // === INTERNAL CALLBACKS (managed by Home.tsx) ===
  
  /**
   * Callback to request a re-render when internal state changes
   * Registered by Home.tsx when feature is added to grid
   */
  protected forceRerender?: () => void;
  
  /**
   * Callback to close this feature from the grid
   * Registered by Home.tsx when feature is added to grid
   */
  protected onCloseRequested?: () => void;

  /**
   * Callback to request opening this feature's window.
   * Registered by Home.tsx. Call `this.openSelf()` from row-driven one-shot
   * effects (e.g. a feature's auto-navigation).
   * No-op if the feature is already open (callback is only called once).
   */
  private _requestOpen: (() => void) | null = null;
  
  /**
   * Register re-render callback (called by Home.tsx)
   */
  public registerRerenderCallback(callback: () => void) {
    this.forceRerender = callback;
  }
  
  /**
   * Register close callback (called by Home.tsx)
   */
  public registerCloseCallback(callback: () => void) {
    this.onCloseRequested = callback;
  }

  /**
   * Register self-open callback (called by Home.tsx).
   * The callback is a one-shot — once the feature opens, the callback
   * becomes a no-op to prevent duplicate window opens.
   */
  public registerOpenCallback(callback: () => void) {
    let fired = false;
    this._requestOpen = () => {
      if (!fired) {
        fired = true;
        callback();
      }
    };
  }

  /**
   * Request this feature's window to be opened.
   * Safe to call multiple times — only opens the window once.
   */
  protected openSelf(): void {
    this._requestOpen?.();
  }
  
  // === LIFECYCLE HOOKS (optional, implement as needed) ===
  
  /**
   * Called when feature is added to the grid
   * Use for initialization, API calls, etc.
   */
  onMount?(): void | Promise<void>;
  
  /**
   * Called when feature is removed from the grid
   * Use for cleanup, closing connections, etc.
   */
  onUnmount?(): void | Promise<void>;
}
