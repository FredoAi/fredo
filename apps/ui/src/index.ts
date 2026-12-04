// ── Providers & hooks ────────────────────────────────────────────────────────
export { AppProvider, useExtension } from './app/providers/AppProvider';
export type { Step } from './app/providers/AppProvider';

export { ThemeProvider, useTheme, ThemeContext } from './app/providers/ThemeProvider';
export type { ThemeContextType } from './app/providers/ThemeProvider';

// ── Settings service ──────────────────────────────────────────────────────────
export { settingsService, serializeValue } from './applications/settings';

export { StreamProvider, useStream } from './shared/contexts/StreamContext';

export { CompanionProvider, useCompanion } from './shared/contexts/CompanionContext';
export type { CompanionState, CompanionPosition } from './shared/contexts/CompanionContext';
export { FredoCompanion } from './shared/components/companion';

// ── Adapters ─────────────────────────────────────────────────────────────────
export type { HostAdapter, LlmMessage } from './app/adapters/HostAdapter';
export { DevAdapter } from './app/adapters/DevAdapter';
export { TauriAdapter } from './app/adapters/TauriAdapter';
export { adapterBridge } from './shared/utils/adapterBridge';

// ── Theme types ───────────────────────────────────────────────────────────────
export type { ThemeMode, Theme } from './app/types/theme';
export { themes } from './app/types/theme';

// ── Shared UI components ──────────────────────────────────────────────────────
export { Provider } from './shared/components/ui/provider';
export { Toaster } from './shared/components/ui/toaster';

// ── Shared FREDO avatar (canonical mascot, Spec #2850; 3D cut-over #3210;
//    per-seat geometry #3284) ─────────────────────────────────────────────────
export { FredoAvatar } from './shared/components/fredo-avatar';
export type { FredoAvatarProps, FredoAvatarState } from './shared/components/fredo-avatar';
export {
  FREDO_AVATAR_ASPECT_PORTRAIT,
  FREDO_AVATAR_ASPECT_SQUARE,
  aspectHeight,
  AVATAR_SEAT,
  AVATAR_HOME_SEAT,
  AVATAR_OVERLAY,
  AVATAR_SM,
  AVATAR_MD,
  AVATAR_SIZE,
  AVATAR_SIZE_ASPECT,
  AVATAR_SEAT_CSS,
  AVATAR_HOME_SEAT_CSS,
  AVATAR_SM_CSS,
  avatarSeatCss,
  avatarSeatForSurface,
} from './shared/components/fredo-avatar';
export type {
  FredoAvatarAspect,
  FredoAvatarBox,
  FredoAvatarSeat,
  FredoAvatarSeatConfig,
  FredoAvatarSize,
} from './shared/components/fredo-avatar';

// ── Shared window system (own kernel, Spec #2807 ST-1) ───────────────────────
export { WindowSystemProvider } from './shared/window-system/WindowSystemProvider';
export { WindowManager } from './shared/window-system/WindowManager';
export { PlatformChordHost } from './shared/window-system/PlatformChordHost';
export { useWindowActions } from './shared/window-system/useWindowActions';
export { useWindows } from './shared/window-system/useWindows';
export {
  registerWindowCloseCallback,
  unregisterWindowCloseCallback,
} from './shared/window-system/windowStore';
export type { WindowSystemProviderProps } from './shared/window-system/WindowSystemProvider';
export type {
  OpenWindowParams,
  WindowEntry,
  WindowActions,
} from './shared/window-system/windowTypes';

// ── App shell components ──────────────────────────────────────────────────────
export { Router } from './app/routes/Router';

// ── App-agent seam (Spec #3289 Landing A) ─────────────────────────────────────
// Re-published for the SERVED entry (`apps/tauri/src/main.tsx`), which consumes
// only this barrel and must not reach into `shared/**` by relative path.
export { registerAppAgents } from './shared/app-agent/register';
// Spec #3345 Landing B (ST-5) — the cross-webview hosting responder the SERVED
// entry installs, so every bundle window answers the host's gather pull.
export { installHostingResponder } from './shared/app-agent/hostingResponder';

// ── Session utilities (used by BrowserShell in browser-extension) ─────────────
export {
  getConversationUrl,
  getStoredSession,
  storeSession,
  removeSession,
  cleanupExpiredSessions,
  isValidConversationUrl,
  extractConversationId,
} from './shared/utils/session';

// ── Other shared utilities ────────────────────────────────────────────────────
export { hasPAT, storePAT, getOrg, storeOrg, getProject, storeProject } from './shared/utils/patStorage';
export { sendFeatureResponse } from './shared/utils/featureResponseApi';
export type { GenericFeatureResponse } from './shared/utils/featureResponseApi';

// ── Constants ─────────────────────────────────────────────────────────────────
export { API_BASE_URL, STEP_STATUSES } from './shared/constants';

// ── Feature classes ───────────────────────────────────────────────────────────
export { FredoApplicationClass } from './shared/classes/FredoApplicationClass';
export type { GridItemConfig } from './shared/classes/types';
