import React from 'react';
import ReactDOM from 'react-dom/client';
import './style.css';
import './assets/fonts/fira-mono.css';
import { ReactFlowProvider } from 'reactflow';
import { Provider } from './shared/components/ui/provider';
import { Toaster } from './shared/components/ui/toaster';
import { StreamProvider } from './shared/contexts/StreamContext';
import { AppProvider } from './app/providers/AppProvider';
import { ThemeProvider } from './app/providers/ThemeProvider';
import { CompanionProvider } from './shared/contexts/CompanionContext';
import { FredoCompanion } from './shared/components/companion';
import { Router } from './app/routes/Router';
// Spec #3151 ST-4 — the ONE platform-chord host: installs the three surviving chords'
// keydown listener (primary+space / primary+tab / primary+shift+tab) for this webview.
// Mounted here so BOTH webviews (main and `?view=terminal`) run exactly one listener.
import { PlatformChordHost } from './shared/window-system/PlatformChordHost';
import { DevAdapter } from './app/adapters/DevAdapter';
import { TauriAdapter } from './app/adapters/TauriAdapter';
import { adapterBridge } from './shared/utils/adapterBridge';
// Spec #3289 Landing A — the ONE production call site of the app-agent seam. Its
// module imports the `allApplications` barrel first, so every application is
// registered before its agent-readable surface is registered here.
import { registerAppAgents } from './shared/app-agent/register';
// Spec #3345 Landing B (ST-5) — the cross-webview hosting responder. Installed
// here so this bundle window (main, or an `app-<appId>` window — both run this
// entry) answers the host's gather pull with its own identity + snapshots.
import { installHostingResponder } from './shared/app-agent/hostingResponder';
// Spec #3383 ST-4 — the ONE overlay identity predicate. The companion overlay is a
// transparent always-on-top surface over a third-party window: it must carry NO
// toaster chrome (a toast would paint over the app it is drawn over).
import { isCompanionOverlayWindow } from './shared/window-system/windowIdentity';

// Use TauriAdapter when running inside the Tauri webview, DevAdapter otherwise
const isTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
const adapter = isTauri ? new TauriAdapter() : new DevAdapter();

// Register synchronously BEFORE React renders so adapterBridge is always ready
adapterBridge.setInvoke(adapter.invoke.bind(adapter));
adapterBridge.setLlmChat(adapter.llmChat.bind(adapter));
adapterBridge.setLlmChatWithImage(adapter.llmChatWithImage.bind(adapter));
// #2893 ST-7 — the skill-aware path is optional on HostAdapter; in-repo adapters
// (TauriAdapter/DevAdapter) implement it, so this is always registered in practice.
adapterBridge.setLlmChatWithSkills(adapter.llmChatWithSkills?.bind(adapter));
// #2897 ST-3 (REQ-5) — the model-audio path is optional on HostAdapter; in-repo
// adapters implement it, so this is always registered in practice.
adapterBridge.setLlmChatWithAudio(adapter.llmChatWithAudio?.bind(adapter));
// #2918 ST-3 — the structured-status path is optional on HostAdapter; in-repo
// adapters (TauriAdapter/DevAdapter) implement it, so this is always registered
// in practice.
adapterBridge.setLlmChatWithStatus(adapter.llmChatWithStatus?.bind(adapter));

// Spec #3289 Landing A — register every application's agent-readable surface with the
// ONE seam. Runs synchronously BEFORE React renders, so the conformance check always
// finds every registered application's source.
registerAppAgents();

// Spec #3345 Landing B (ST-5) — this bundle window's cross-webview hosting responder.
// Exactly ONE call site per entry: this window answers the host's gather pull with
// its own hosting identity + per-app snapshots, over the already-granted event channel.
installHostingResponder();

// Spec #3383 ST-4 — the companion overlay window mounts NO toaster. Every other
// window keeps it byte-identically. Resolved once at module load (the identity is
// stable for the life of the webview).
const isOverlayWindow = isCompanionOverlayWindow();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <Provider>
      <ThemeProvider>
        <StreamProvider>
          <AppProvider adapter={adapter}>
            <CompanionProvider>
              <ReactFlowProvider>
                <PlatformChordHost>
                  <Router />
                  {isOverlayWindow ? null : <Toaster />}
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
