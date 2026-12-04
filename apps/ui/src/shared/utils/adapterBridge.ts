/**
 * adapterBridge — lets non-React code (e.g. FredoApplicationClass instances) call
 * Tauri commands without needing access to the React context.
 *
 * AppProvider registers the adapter's invoke fn on mount so it's always
 * available before any feature class calls it.
 */

import type {
  LlmChatWithStatusOptions,
  LlmMessage,
  LlmSkillCall,
} from '../../app/adapters/HostAdapter';

type InvokeFn = (command: string, args?: Record<string, unknown>) => Promise<unknown>;
type LlmChatFn = (
  messages: LlmMessage[],
  onToken: (token: string) => void,
  onDone: () => void,
  onError?: (message: string) => void,
) => Promise<void>;
type LlmChatWithImageFn = (
  messages: LlmMessage[],
  imageBase64: string,
  onToken: (token: string) => void,
  onDone: () => void,
) => Promise<void>;
// #2893 ST-7 — the skill-aware variant. Same token/done/error channel, plus the
// validated selection callback (raw tool-call JSON is never a token).
type LlmChatWithSkillsFn = (
  messages: LlmMessage[],
  onToken: (token: string) => void,
  onDone: () => void,
  onSkillCall: (call: LlmSkillCall) => void,
  onError?: (message: string) => void,
) => Promise<void>;
// #2897 ST-3 — the model-audio variant: the captured clip is attached to the last
// user message by the backend renderer; token/done/error channels are unchanged.
// #2903 ST-2 — the ADDITIVE trailing `onSkillCall` channel (AFTER `onError`) makes
// the audio transport skill-aware: a validated selection reaches the same reply
// router the typed path uses. Optional and trailing, so the #2897 call contract is
// preserved exactly when the caller omits it.
type LlmChatWithAudioFn = (
  messages: LlmMessage[],
  audioBase64: string,
  onToken: (token: string) => void,
  onDone: () => void,
  onError?: (message: string) => void,
  onSkillCall?: (call: LlmSkillCall) => void,
) => Promise<void>;
// #2918 ST-3 — the structured-status variant: same token/done/error/skill channels
// plus the ADDITIVE `onStatus` channel carrying the raw `llm-status` string emitted
// BEFORE `llm-done`. The `options` bag selects the shipped request shape.
type LlmChatWithStatusFn = (
  messages: LlmMessage[],
  options: LlmChatWithStatusOptions,
  onToken: (token: string) => void,
  onDone: () => void,
  onStatus: (status: string) => void,
  onSkillCall?: (call: LlmSkillCall) => void,
  onError?: (message: string) => void,
) => Promise<void>;

let _invoke: InvokeFn | undefined;
let _llmChat: LlmChatFn | undefined;
let _llmChatWithImage: LlmChatWithImageFn | undefined;
let _llmChatWithSkills: LlmChatWithSkillsFn | undefined;
let _llmChatWithAudio: LlmChatWithAudioFn | undefined;
let _llmChatWithStatus: LlmChatWithStatusFn | undefined;

type UnlistenFn = () => void;
type ListenFn = <T>(event: string, handler: (payload: T) => void) => Promise<UnlistenFn>;
type EmitFn = (event: string, payload?: unknown) => Promise<void>;

let _listen: ListenFn | undefined;
let _emit: EmitFn | undefined;

/**
 * #3345 ST-6 — the current window's Tauri LABEL reader. A single synchronous
 * accessor is enough because the label is available from the runtime-injected
 * `__TAURI_INTERNALS__.metadata` without an async round-trip (see `getWindowLabel`).
 */
type WindowLabelFn = () => string | null;

let _windowLabel: WindowLabelFn | undefined;

/** The runtime-injected Tauri metadata shape `@tauri-apps/api` itself reads. */
interface TauriInternalsMetadata {
  metadata?: {
    currentWebview?: { label?: string };
    currentWindow?: { label?: string };
  };
}

/**
 * Read the label Tauri injects into every one of its webviews
 * (`__TAURI_INTERNALS__.metadata.currentWebview.label` — the exact value
 * `@tauri-apps/api`'s `getCurrentWebviewWindow().label` returns). Returns `null`
 * outside Tauri (the dev server / vitest), where the runtime global is absent.
 */
function readInjectedWindowLabel(): string | null {
  if (typeof window === 'undefined') return null;
  const internals = (window as unknown as { __TAURI_INTERNALS__?: TauriInternalsMetadata })
    .__TAURI_INTERNALS__;
  const label =
    internals?.metadata?.currentWebview?.label ?? internals?.metadata?.currentWindow?.label;
  return typeof label === 'string' && label.length > 0 ? label : null;
}

export const adapterBridge = {
  setInvoke(fn: InvokeFn): void {
    _invoke = fn;
  },

  setLlmChat(fn: LlmChatFn): void {
    _llmChat = fn;
  },

  setLlmChatWithImage(fn: LlmChatWithImageFn): void {
    _llmChatWithImage = fn;
  },

  /** #2893 ST-7 — register the skill-aware streaming implementation. */
  setLlmChatWithSkills(fn: LlmChatWithSkillsFn | undefined): void {
    _llmChatWithSkills = fn;
  },

  /** #2897 ST-3 — register the model-audio streaming implementation. */
  setLlmChatWithAudio(fn: LlmChatWithAudioFn | undefined): void {
    _llmChatWithAudio = fn;
  },

  /** #2918 ST-3 — register the structured-status streaming implementation. */
  setLlmChatWithStatus(fn: LlmChatWithStatusFn | undefined): void {
    _llmChatWithStatus = fn;
  },

  setListen(fn: ListenFn): void {
    _listen = fn;
  },

  setEmit(fn: EmitFn | undefined): void {
    _emit = fn;
  },

  /**
   * #3345 ST-6 — register the current window's Tauri-label reader (the Tauri
   * adapter supplies it). Synchronous: the label is a runtime-injected global, not
   * an async command.
   */
  setWindowLabel(fn: WindowLabelFn | undefined): void {
    _windowLabel = fn;
  },

  /**
   * #3345 ST-6 — the current window's Tauri label, or `null` outside Tauri.
   *
   * The window label is the stable per-window hosting identity AC6 needs (and the
   * value #3293 will use as a teleport destination). A registered reader (the Tauri
   * adapter) takes precedence; otherwise the label is read DIRECTLY from Tauri's
   * runtime-injected metadata — the same dynamic route `emit`/`invoke` use, and
   * NEVER a static `@tauri-apps/api` import (which would break non-Tauri builds).
   */
  getWindowLabel(): string | null {
    if (_windowLabel) return _windowLabel();
    return readInjectedWindowLabel();
  },

  async invoke<T = unknown>(
    command: string,
    args?: Record<string, unknown>,
  ): Promise<T | undefined> {
    if (!_invoke) {
      // Fallback: if running inside Tauri, call the API directly (handles HMR resets)
      if (typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window) {
        const { invoke } = await import('@tauri-apps/api/core');
        return invoke<T>(command, args);
      }
      console.warn('[adapterBridge] invoke called before adapter registered (dev mode?)');
      return undefined;
    }
    return _invoke(command, args) as Promise<T>;
  },

  async listen<T = unknown>(
    event: string,
    handler: (payload: T) => void,
  ): Promise<UnlistenFn> {
    if (_listen) {
      return _listen<T>(event, handler);
    }
    // Fallback: direct Tauri import if inside Tauri
    if (typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window) {
      const { listen } = await import('@tauri-apps/api/event');
      return listen<T>(event, (e) => handler(e.payload));
    }
    console.warn('[adapterBridge] listen called outside Tauri environment');
    return () => {};
  },

  /**
   * Spec #3244 ST-7 — the host request channel for the installed-tier outline
   * uplink. There is NO command to fetch an installed app's screen outline (the
   * transport is the host's OWN `fredoapp` scheme handler), so the webview emits
   * a request event and the host's listener answers with a correlated reply. The
   * raw `__TAURI_INTERNALS__` emit is used (never a static `@tauri-apps/api`
   * import — `core:event:allow-emit` is already granted to the built-in windows).
   */
  async emit(event: string, payload?: unknown): Promise<void> {
    if (_emit) {
      return _emit(event, payload);
    }
    const internals = (
      window as unknown as {
        __TAURI_INTERNALS__?: { invoke?: (command: string, args?: unknown) => Promise<unknown> };
      }
    ).__TAURI_INTERNALS__;
    if (typeof window !== 'undefined' && internals && typeof internals.invoke === 'function') {
      await internals.invoke('plugin:event|emit', { event, payload });
      return;
    }
    console.warn('[adapterBridge] emit called outside Tauri environment');
  },

  async llmChat(
    messages: LlmMessage[],
    onToken: (token: string) => void,
    onDone: () => void,
    onError?: (message: string) => void,
  ): Promise<void> {
    if (!_llmChat) {
      console.warn('[adapterBridge] llmChat called before adapter registered');
      onDone();
      return;
    }
    // #2871 ST-1r — forward the optional error channel only when the caller
    // actually supplies it, so callers without one keep the exact 3-arg
    // invocation contract (the existing `adapterBridge` test pins it).
    if (onError) return _llmChat(messages, onToken, onDone, onError);
    return _llmChat(messages, onToken, onDone);
  },

  /**
   * #2893 ST-7 — the skill-aware streaming path. Mirrors `llmChat`'s forwarding
   * (the optional error channel is passed only when supplied) and adds the
   * `onSkillCall` selection channel. A missing implementation is a safe no-op that
   * still completes (`onDone`) — never a hang.
   */
  async llmChatWithSkills(
    messages: LlmMessage[],
    onToken: (token: string) => void,
    onDone: () => void,
    onSkillCall: (call: LlmSkillCall) => void,
    onError?: (message: string) => void,
  ): Promise<void> {
    if (!_llmChatWithSkills) {
      console.warn('[adapterBridge] llmChatWithSkills called before adapter registered');
      onDone();
      return;
    }
    if (onError) return _llmChatWithSkills(messages, onToken, onDone, onSkillCall, onError);
    return _llmChatWithSkills(messages, onToken, onDone, onSkillCall);
  },

  async llmChatWithImage(
    messages: LlmMessage[],
    imageBase64: string,
    onToken: (token: string) => void,
    onDone: () => void,
  ): Promise<void> {
    if (!_llmChatWithImage) {
      // Fallback: direct Tauri invoke if running inside Tauri
      if (typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window) {
        const { listen } = await import('@tauri-apps/api/event');
        const { invoke } = await import('@tauri-apps/api/core');
        let unToken: (() => void) | undefined;
        let unDone: (() => void) | undefined;
        unToken = await listen<string>('llm-token', (e) => onToken(e.payload));
        unDone = await listen<void>('llm-done', () => { unToken?.(); unDone?.(); onDone(); });
        await invoke('llm_chat_with_image', { messages, imageBase64 });
        return;
      }
      console.warn('[adapterBridge] llmChatWithImage called before adapter registered');
      onDone();
      return;
    }
    return _llmChatWithImage(messages, imageBase64, onToken, onDone);
  },

  /**
   * #2897 ST-3 (REQ-5) — the model-audio streaming path. Forwards the captured
   * clip + the standard token/done channels; the optional error channel is passed
   * only when supplied (same contract as `llmChat` / `llmChatWithSkills`). A
   * missing implementation is a safe no-op that still completes (`onDone`) —
   * never a hang.
   *
   * #2903 ST-2 — the ADDITIVE trailing `onSkillCall` channel (AFTER `onError`)
   * makes the audio path skill-aware. When the caller omits it, the EXACT shipped
   * #2897 call shapes (4-arg, and 5-arg with only `onError`) are preserved
   * byte-for-byte — the skill channel is passed only when it is actually supplied.
   */
  async llmChatWithAudio(
    messages: LlmMessage[],
    audioBase64: string,
    onToken: (token: string) => void,
    onDone: () => void,
    onError?: (message: string) => void,
    onSkillCall?: (call: LlmSkillCall) => void,
  ): Promise<void> {
    if (!_llmChatWithAudio) {
      console.warn('[adapterBridge] llmChatWithAudio called before adapter registered');
      onDone();
      return;
    }
    if (onSkillCall) {
      return _llmChatWithAudio(messages, audioBase64, onToken, onDone, onError, onSkillCall);
    }
    if (onError) return _llmChatWithAudio(messages, audioBase64, onToken, onDone, onError);
    return _llmChatWithAudio(messages, audioBase64, onToken, onDone);
  },

  /**
   * #2918 ST-3 — the structured-status streaming path. Mirrors `llmChatWithAudio`'s
   * forwarding (optional trailing channels passed only when supplied) and adds the
   * `onStatus` channel carrying the raw `llm-status` string. A missing
   * implementation is a safe no-op that still completes (`onDone`) — never a hang.
   */
  async llmChatWithStatus(
    messages: LlmMessage[],
    options: LlmChatWithStatusOptions,
    onToken: (token: string) => void,
    onDone: () => void,
    onStatus: (status: string) => void,
    onSkillCall?: (call: LlmSkillCall) => void,
    onError?: (message: string) => void,
  ): Promise<void> {
    if (!_llmChatWithStatus) {
      console.warn('[adapterBridge] llmChatWithStatus called before adapter registered');
      onDone();
      return;
    }
    if (onSkillCall) {
      return _llmChatWithStatus(messages, options, onToken, onDone, onStatus, onSkillCall, onError);
    }
    if (onError) {
      return _llmChatWithStatus(messages, options, onToken, onDone, onStatus, undefined, onError);
    }
    return _llmChatWithStatus(messages, options, onToken, onDone, onStatus);
  },
};

