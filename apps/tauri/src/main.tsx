// The served Tauri entry MUST load the same global stylesheets as the UI dev
// entry (`apps/ui/src/main.tsx`). This entry is what `vite build` bundles into
// `apps/tauri/dist` and what the installer ships, so omitting them is not a dev
// nicety: the release artifact renders with browser-default fonts, no layout
// reset and no theme tokens.
import '../../ui/src/style.css';
import '../../ui/src/assets/fonts/fira-mono.css';

import React from 'react';
import { createRoot } from 'react-dom/client';
import { ReactFlowProvider } from 'reactflow';
import {
  AppProvider,
  Router,
  StreamProvider,
  ThemeProvider,
  Provider,
  PlatformChordHost,
  Toaster,
  TauriAdapter,
  CompanionProvider,
  FredoCompanion,
  adapterBridge,
  registerAppAgents,
  installHostingResponder,
} from '@fredo/ui';

const adapter = new TauriAdapter();

// Register adapter with the bridge BEFORE React renders so FredoCompanion
// can call adapterBridge.llmChat() as soon as it mounts.
adapterBridge.setInvoke(adapter.invoke!.bind(adapter));
adapterBridge.setLlmChat(adapter.llmChat.bind(adapter));
adapterBridge.setLlmChatWithImage(adapter.llmChatWithImage.bind(adapter));
// #2893 ST-7 rework — the skill-aware path must be registered in the SERVED
// Tauri entry (this file), not only in the standalone UI dev entry. `adapter`
// is the concrete TauriAdapter, which implements the method.
adapterBridge.setLlmChatWithSkills(adapter.llmChatWithSkills.bind(adapter));
// #2897 ST-3 (REQ-5) — the model-audio path must also be registered in the
// SERVED Tauri entry (this file), not only in the standalone UI dev entry.
// `adapter` is the concrete TauriAdapter, which implements the method.
adapterBridge.setLlmChatWithAudio(adapter.llmChatWithAudio.bind(adapter));
// #2918 ST-3 — the structured-status path must also be registered in the SERVED
// Tauri entry (this file), not only in the standalone UI dev entry. `adapter` is
// the concrete TauriAdapter, which implements the method.
adapterBridge.setLlmChatWithStatus(adapter.llmChatWithStatus.bind(adapter));

// Spec #3289 Landing A — register every application's agent-readable surface with the
// ONE seam in the SERVED entry, mirroring `apps/ui/src/main.tsx`. Synchronous, before
// React renders, so the conformance check always finds every registered app's source.
registerAppAgents();

// Spec #3345 Landing B (ST-5) — this bundle window's cross-webview hosting responder,
// mirroring `apps/ui/src/main.tsx`. Exactly ONE call site per entry: the SERVED main
// window (and every `app-<appId>` window, which also runs this entry) answers the
// host's gather pull over the already-granted event channel.
installHostingResponder();

const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('[Fredo] Root element #root not found');

createRoot(rootElement).render(
  <React.StrictMode>
    <Provider>
      <ThemeProvider>
        <StreamProvider>
          <AppProvider adapter={adapter}>
            <CompanionProvider>
              <ReactFlowProvider>
                <PlatformChordHost>
                  <Router />
                  <Toaster />
                </PlatformChordHost>
              </ReactFlowProvider>
              <FredoCompanion />
            </CompanionProvider>
          </AppProvider>
        </StreamProvider>
      </ThemeProvider>
    </Provider>
  </React.StrictMode>,
);
