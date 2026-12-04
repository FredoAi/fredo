import type {
  HostAdapter,
  LlmChatWithStatusOptions,
  LlmMessage,
  LlmSkillCall,
} from './HostAdapter';

/**
 * TauriAdapter — HostAdapter implementation for the Tauri desktop app.
 *
 * Bridges the Tauri IPC event system to the AppProvider message interface.
 * The Rust backend emits "fredo-stream-event" via app_handle.emit(), which
 * this adapter receives and forwards to the StreamContext.
 *
 * Uses a dynamic import of @tauri-apps/api/event so this module can be
 * imported in any build context without breaking non-Tauri environments.
 */
export class TauriAdapter implements HostAdapter {
  onMessage(handler: (msg: any) => void): () => void {
    // Hold the Tauri unlisten function once the async import resolves
    let unlisten: (() => void) | undefined;
    let cancelled = false;

    import('@tauri-apps/api/event')
      .then(({ listen }) =>
        listen<unknown>('fredo-stream-event', (event) => {
          handler(event.payload);
        }),
      )
      .then((fn) => {
        if (cancelled) {
          // Unsubscribed before we finished setting up — clean up immediately
          fn();
        } else {
          unlisten = fn;
        }
      })
      .catch((err) => {
        console.error('[TauriAdapter] Failed to subscribe to fredo-stream-event:', err);
      });

    return () => {
      cancelled = true;
      unlisten?.();
    };
  }

  async invoke(command: string, args?: Record<string, unknown>): Promise<unknown> {
    const { invoke } = await import('@tauri-apps/api/core');
    return invoke(command, args);
  }

  /**
   * #3345 ST-6 — the current window's Tauri LABEL, the stable per-window hosting
   * identity AC6 needs (and the value #3293 will use as a teleport destination).
   *
   * Read from the runtime-injected `__TAURI_INTERNALS__.metadata` that Tauri installs
   * — the exact value `@tauri-apps/api`'s `getCurrentWebviewWindow().label` returns —
   * via the SAME dynamic route `onMessage`/`invoke` use. NEVER a static
   * `@tauri-apps/api` import (which would break every non-Tauri build), and read
   * SYNCHRONOUSLY so the identity contract (`readHostingWebviewId`) stays synchronous.
   * Returns `null` outside Tauri (the dev server / vitest).
   */
  getWindowLabel(): string | null {
    if (typeof window === 'undefined') return null;
    const internals = (
      window as unknown as {
        __TAURI_INTERNALS__?: {
          metadata?: {
            currentWebview?: { label?: string };
            currentWindow?: { label?: string };
          };
        };
      }
    ).__TAURI_INTERNALS__;
    const label =
      internals?.metadata?.currentWebview?.label ?? internals?.metadata?.currentWindow?.label;
    return typeof label === 'string' && label.length > 0 ? label : null;
  }

  async llmChat(
    messages: LlmMessage[],
    onToken: (token: string) => void,
    onDone: () => void,
    onError?: (message: string) => void,
  ): Promise<void> {
    const { listen } = await import('@tauri-apps/api/event');
    const { invoke } = await import('@tauri-apps/api/core');

    // Set up listeners before invoking so no tokens are missed
    let unlistenToken: (() => void) | undefined;
    let unlistenDone: (() => void) | undefined;
    let unlistenError: (() => void) | undefined;
    let settled = false;

    // Complete exactly once. A server failure emits `llm-error` followed by
    // `llm-done`, so this guard prevents a double `onDone`.
    const finish = () => {
      if (settled) return;
      settled = true;
      unlistenToken?.();
      unlistenDone?.();
      unlistenError?.();
      onDone();
    };

    unlistenToken = await listen<string>('llm-token', (event) => {
      onToken(event.payload);
    });

    // Additive server-error channel: route ONE raw failure line through the typed
    // `onError` channel when the caller provides it, then complete — never hang.
    // Callers without `onError` keep the legacy behavior (the line arrives via
    // `onToken`).
    unlistenError = await listen<string>('llm-error', (event) => {
      if (onError) onError(event.payload);
      else onToken(event.payload);
      finish();
    });

    unlistenDone = await listen<void>('llm-done', () => {
      finish();
    });

    try {
      await invoke('llm_chat', { messages });
    } catch (err) {
      const msg = String(err);
      if (msg.includes('still loading')) {
        unlistenToken?.();
        unlistenDone?.();
        unlistenError?.();
        console.warn('[TauriAdapter] model still loading, retrying in 3s...');
        onToken('⏳ Loading model...');
        setTimeout(() => this.llmChat(messages, onToken, onDone, onError), 3000);
      } else {
        console.error('[TauriAdapter] llm_chat error:', err);
        onError?.(msg);
        finish();
      }
    }
  }

  /**
   * #2893 ST-7 — the skill-aware streaming path. Same listener lifecycle, single
   * `finish()` guard and "still loading" retry as `llmChat`, plus the additive
   * `llm-skill-call` listener registered BEFORE the invoke so a fast selection is
   * never missed. `onSkillCall` receives the validated `{ skill, arguments }`;
   * tool-call JSON is never routed to `onToken` (backend guarantees it).
   */
  async llmChatWithSkills(
    messages: LlmMessage[],
    onToken: (token: string) => void,
    onDone: () => void,
    onSkillCall: (call: LlmSkillCall) => void,
    onError?: (message: string) => void,
  ): Promise<void> {
    const { listen } = await import('@tauri-apps/api/event');
    const { invoke } = await import('@tauri-apps/api/core');

    let unlistenToken: (() => void) | undefined;
    let unlistenDone: (() => void) | undefined;
    let unlistenError: (() => void) | undefined;
    let unlistenSkill: (() => void) | undefined;
    let settled = false;

    // Complete exactly once (see `llmChat`): a server failure emits `llm-error`
    // followed by `llm-done`, so a double `onDone` is impossible.
    const finish = () => {
      if (settled) return;
      settled = true;
      unlistenToken?.();
      unlistenDone?.();
      unlistenError?.();
      unlistenSkill?.();
      onDone();
    };

    unlistenToken = await listen<string>('llm-token', (event) => {
      onToken(event.payload);
    });

    // Additive server-error channel: route ONE raw failure line through the typed
    // `onError` channel when the caller provides it, then complete — never hang.
    // Callers without `onError` keep the legacy behavior (the line arrives via
    // `onToken`).
    unlistenError = await listen<string>('llm-error', (event) => {
      if (onError) onError(event.payload);
      else onToken(event.payload);
      finish();
    });

    // The validated selection channel — never a token.
    unlistenSkill = await listen<LlmSkillCall>('llm-skill-call', (event) => {
      onSkillCall(event.payload);
    });

    unlistenDone = await listen<void>('llm-done', () => {
      finish();
    });

    try {
      await invoke('llm_chat_with_skills', { messages });
    } catch (err) {
      const msg = String(err);
      if (msg.includes('still loading')) {
        unlistenToken?.();
        unlistenDone?.();
        unlistenError?.();
        unlistenSkill?.();
        console.warn('[TauriAdapter] model still loading, retrying in 3s...');
        onToken('⏳ Loading model...');
        setTimeout(() => this.llmChatWithSkills(messages, onToken, onDone, onSkillCall, onError), 3000);
      } else {
        console.error('[TauriAdapter] llm_chat_with_skills error:', err);
        onError?.(msg);
        finish();
      }
    }
  }

  async llmChatWithImage(
    messages: LlmMessage[],
    imageBase64: string,
    onToken: (token: string) => void,
    onDone: () => void,
  ): Promise<void> {
    const { listen } = await import('@tauri-apps/api/event');
    const { invoke } = await import('@tauri-apps/api/core');

    let unlistenToken: (() => void) | undefined;
    let unlistenDone: (() => void) | undefined;
    let unlistenError: (() => void) | undefined;
    let settled = false;

    // Complete exactly once (see llmChat).
    const finish = () => {
      if (settled) return;
      settled = true;
      unlistenToken?.();
      unlistenDone?.();
      unlistenError?.();
      onDone();
    };

    unlistenToken = await listen<string>('llm-token', (event) => {
      onToken(event.payload);
    });

    // Additive server-error channel: one readable line, then complete.
    unlistenError = await listen<string>('llm-error', (event) => {
      onToken(event.payload);
      finish();
    });

    unlistenDone = await listen<void>('llm-done', () => {
      finish();
    });

    try {
      await invoke('llm_chat_with_image', { messages, imageBase64 });
    } catch (err) {
      console.error('[TauriAdapter] llm_chat_with_image error:', err);
      finish();
    }
  }

  /**
   * #2897 ST-3 (REQ-5) — the model-audio streaming path. Same listener lifecycle
   * and single `finish()` guard as `llmChatWithImage`; the clip is attached to the
   * last user message by the backend renderer (no transcript text is sent). The
   * additive `llm-error` channel is routed to `onError` when the caller supplies
   * it, else the readable line arrives via `onToken` (the #2871 contract).
   *
   * #2903 ST-2 — the ADDITIVE trailing `onSkillCall` channel (AFTER `onError`)
   * makes the audio turn skill-aware. The `llm-skill-call` listener is registered
   * BEFORE the invoke (mirroring `llmChatWithSkills`) so a fast validated
   * selection is never missed; raw tool-call JSON is never routed to `onToken`.
   * The listener is bound only when the caller supplies the optional channel, so a
   * 4-arg/5-arg caller sees the exact #2897 behavior.
   */
  async llmChatWithAudio(
    messages: LlmMessage[],
    audioBase64: string,
    onToken: (token: string) => void,
    onDone: () => void,
    onError?: (message: string) => void,
    onSkillCall?: (call: LlmSkillCall) => void,
  ): Promise<void> {
    const { listen } = await import('@tauri-apps/api/event');
    const { invoke } = await import('@tauri-apps/api/core');

    let unlistenToken: (() => void) | undefined;
    let unlistenDone: (() => void) | undefined;
    let unlistenError: (() => void) | undefined;
    let unlistenSkill: (() => void) | undefined;
    let settled = false;

    // Complete exactly once (see llmChat): a server failure emits `llm-error`
    // followed by `llm-done`, so a double `onDone` is impossible.
    const finish = () => {
      if (settled) return;
      settled = true;
      unlistenToken?.();
      unlistenDone?.();
      unlistenError?.();
      unlistenSkill?.();
      onDone();
    };

    unlistenToken = await listen<string>('llm-token', (event) => {
      onToken(event.payload);
    });

    // Additive server-error channel: route ONE raw failure line through the typed
    // `onError` channel when the caller provides it, then complete — never hang.
    // Callers without `onError` keep the legacy behavior (the line arrives via
    // `onToken`).
    unlistenError = await listen<string>('llm-error', (event) => {
      if (onError) onError(event.payload);
      else onToken(event.payload);
      finish();
    });

    // #2903 ST-2 — the validated selection channel (registered BEFORE the invoke,
    // exactly as `llmChatWithSkills` does). Never a token.
    if (onSkillCall) {
      unlistenSkill = await listen<LlmSkillCall>('llm-skill-call', (event) => {
        onSkillCall(event.payload);
      });
    }

    unlistenDone = await listen<void>('llm-done', () => {
      finish();
    });

    try {
      await invoke('llm_chat_with_audio', { messages, audioBase64 });
    } catch (err) {
      console.error('[TauriAdapter] llm_chat_with_audio error:', err);
      onError?.(String(err));
      finish();
    }
  }

  /**
   * #2918 ST-3 — the structured-status streaming path. Same listener lifecycle and
   * single `finish()` guard as `llmChatWithSkills` / `llmChatWithAudio`, plus the
   * ADDITIVE `llm-status` listener registered BEFORE the invoke (the backend emits
   * it BEFORE `llm-done`) so a fast parsed status is never missed. The listener is
   * bound only when the caller supplies `onSkillCall`, mirroring the audio path.
   * The adapter forwards only what the backend emits — it never synthesizes a
   * status, so the plain/capability-fallback path calls no `onStatus` (R-7).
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
    const { listen } = await import('@tauri-apps/api/event');
    const { invoke } = await import('@tauri-apps/api/core');

    let unlistenToken: (() => void) | undefined;
    let unlistenDone: (() => void) | undefined;
    let unlistenError: (() => void) | undefined;
    let unlistenStatus: (() => void) | undefined;
    let unlistenSkill: (() => void) | undefined;
    let settled = false;

    // Complete exactly once (see `llmChat`): a server failure emits `llm-error`
    // followed by `llm-done`, so a double `onDone` is impossible.
    const finish = () => {
      if (settled) return;
      settled = true;
      unlistenToken?.();
      unlistenDone?.();
      unlistenError?.();
      unlistenStatus?.();
      unlistenSkill?.();
      onDone();
    };

    unlistenToken = await listen<string>('llm-token', (event) => {
      onToken(event.payload);
    });

    // Additive server-error channel: route ONE raw failure line through the typed
    // `onError` channel when the caller provides it, then complete — never hang.
    // Callers without `onError` keep the legacy behavior (the line arrives via
    // `onToken`).
    unlistenError = await listen<string>('llm-error', (event) => {
      if (onError) onError(event.payload);
      else onToken(event.payload);
      finish();
    });

    // The parsed model status (raw string) — emitted by the backend BEFORE
    // `llm-done`. Registered before the invoke so it is never missed.
    unlistenStatus = await listen<string>('llm-status', (event) => {
      onStatus(event.payload);
    });

    // The validated selection channel (registered BEFORE the invoke, exactly as
    // `llmChatWithSkills` / `llmChatWithAudio` do). Never a token.
    if (onSkillCall) {
      unlistenSkill = await listen<LlmSkillCall>('llm-skill-call', (event) => {
        onSkillCall(event.payload);
      });
    }

    unlistenDone = await listen<void>('llm-done', () => {
      finish();
    });

    try {
      // Spec #3244 ST-4 — `imageBase64` (the injected pair's screenshot leg) and
      // `injection` (the turn's live receipt) ride the SAME command. Both are
      // ABSENT KEYS when unset (G-413): a value that is `undefined` is not
      // serialized, so the Rust side sees exactly the keys the caller supplied.
      // `audioBase64` and `imageBase64` are mutually exclusive — one attachment.
      const args: Record<string, unknown> = {
        messages,
        offerSkills: options.offerSkills,
      };
      if (options.audioBase64 !== undefined) args.audioBase64 = options.audioBase64;
      if (options.imageBase64 !== undefined) args.imageBase64 = options.imageBase64;
      if (options.injection !== undefined) args.injection = options.injection;
      await invoke('llm_chat_with_status', args);
    } catch (err) {
      const msg = String(err);
      if (msg.includes('still loading')) {
        unlistenToken?.();
        unlistenDone?.();
        unlistenError?.();
        unlistenStatus?.();
        unlistenSkill?.();
        console.warn('[TauriAdapter] model still loading, retrying in 3s...');
        onToken('⏳ Loading model...');
        setTimeout(
          () =>
            this.llmChatWithStatus(
              messages,
              options,
              onToken,
              onDone,
              onStatus,
              onSkillCall,
              onError,
            ),
          3000,
        );
      } else {
        console.error('[TauriAdapter] llm_chat_with_status error:', err);
        onError?.(msg);
        finish();
      }
    }
  }
}
