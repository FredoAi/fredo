# Fredo — Frequently Asked Questions

## General

### What is Fredo?

Fredo is a desktop platform for working with AI coding agents. It packages a Rust backend (Tauri v2) and a reactive React 19 UI into a single desktop app. Agents send telemetry to local OTLP receivers, which persist every raw span/metric/log on receipt and then classify each one onto canonical rows. Those rows stream to the UI in real time as row deliveries, and declarative frontend applications subscribe to them via `useEventRows` — no polling. Fredo also includes local OTLP receivers (gRPC :4317, HTTP :4318) and a companion that runs its own inference engine inside the app.

### Is this a commercial product?

No. Fredo is a personal project the maintainer uses to learn and experiment with AI. There is no SLA, no dedicated support, and the internals/APIs can change without notice. It is openly licensed and contributions are welcome, but expectations are modest.

### Who is Fredo for?

Developers and AI practitioners who want a single desktop app that surfaces real-time agent activity — chat, tool calls, and nested subagent delegation — while AI agents are running work in the background. It is built to be tinkered with, not to be a supported enterprise product.

### How does Fredo relate to AI agents?

Agents integrate through two paths:

1. **OpenCode OTLP plugin** — the `fredo-opencode-plugin` exports OTLP metrics, logs, and traces directly to the gRPC receiver (`127.0.0.1:4317`) using the OpenTelemetry SDK. It is a native OpenCode **V2** plugin (`Plugin.define({ id: "fredo", setup })` + `ctx.event.subscribe`; no V1 shim), and capture is on by default.
2. **OTLP receivers** — native gRPC/HTTP collectors that ingest OpenTelemetry spans from OpenCode and compatible tools.

Raw telemetry is persisted on receipt and then classified by the **RTDB ingest classifier** into canonical rows (`chat_rows` / `tool_use_rows` / `agent_session_rows`) that stream to the frontend as row deliveries. The `fredo` CLI can also inject CLI events through the same classifier path.

### Can I use Fredo entirely with the keyboard?

Not quite — the keyboard surface is deliberately small (Spec #3153), and the interaction surface for directing Fredo is the **companion**. The **pointer** is the ordinary way to work inside an application; the **companion** is where you direct Fredo conversationally — open an app, close an app, or switch on Doom Mode. The keyboard itself carries only three global chords: `Ctrl+Space` (or `Cmd+Space` on macOS) toggles the launcher, and `Ctrl+Tab` / `Ctrl+Shift+Tab` (or `Cmd+Tab` / `Cmd+Shift+Tab` on macOS) move focus between windows. Plain `Tab` / `Shift+Tab` hands focus across a window boundary, so focus is never trapped in one window. A focused terminal receives every keystroke by focus, chord-shaped ones included; clicking or focusing anywhere else hands the keyboard back to Fredo. There is no keyboard-navigation model to learn — no per-application key surface, and a bare key never fires an application command. The Settings search field (Spec #3470) is ordinary in-surface text entry, not a new shortcut: it adds no chord and no bare-key command, and while the field has focus the three platform chords are suppressed like in any other text field. Two hold-Space gestures exist and neither is a chord: holding Space in the launcher's focused, empty search bar dictates (Spec #2882), and holding Space in the companion's focused, empty instruction box does the same for an order (Spec #3243). Both are ordinary behaviour of those two fields — the key is only ever read by the focused field, and neither gesture is reachable as a global shortcut.

That last part is a statement about the *model*, not about the UI: standard widget behaviour still works exactly as you would expect. Ordinary `Tab` order inside an application, the arrow keys inside a focused radio group, and the launcher grid's roving selection all keep responding. `>` is ordinary search text in the launcher's own query field.

### How is Settings organised?

Settings is a grouped, searchable app (Spec #3470). Its sidebar lists **five task groups** — **General** (Appearance, Layout), **Companion** (Companion), **Agent & data** (Telemetry, Background capture, Database), **Applications** (Apps, Third-party apps, then application-provided settings under the **Application settings** sub-list), and **About** (Credits) — holding the **nine static sections**, each with its own label and content. A **Settings-local search field** sits at the top of the sidebar: typing filters the sections and their setting labels, and choosing a result opens the owning section (scrolling to and focusing the matching setting's control where one is addressable, otherwise the section heading — a setting that lives inside an **Advanced** group opens its section with that group collapsed, so expand **Advanced** to reach the control). A query that matches nothing shows an inline no-results message with a **Clear search** button, and `Escape` clears the query while keeping focus in the field. The search is scoped to Settings and adds no global shortcut or keyboard chord. Applications that declare `hasSettings` + `renderSettings()` keep their settings page, now listed under Applications' **Application settings** sub-list.

### Can I see several apps at once instead of one full-bleed window at a time?

Yes — Fredo's main window is a customizable dockable/tileable workspace (Spec #2949). Open the launcher (`Ctrl+Space`) and choose **Arrange** on its **Open apps** row (or use the workspace toolbar once a pane exists) to place your open apps side by side as panes instead of one full-bleed window at a time. Drag a pane's move grip to another region (edge, corner, or centre) and drag the shared divider between two adjacent panes to resize them. Save the current arrangement as a named layout and restore it later; the last arrangement is restored automatically when you restart Fredo, reopening the apps it references in their saved slots. Closing or minimizing one pane leaves the others usable, and a saved layout that references an app you no longer have shows an empty slot rather than failing. Panes follow your theme and accent (nothing is hardcoded), and today's single-window / full-bleed behaviour still works exactly as before — maximizing a pane covers the arrangement, and restoring brings it back. Since Spec #2954 the open-apps surface lives in the launcher itself: when the launcher is engaged it shows an **Open apps** row above the app grid, so you can switch to or close an open window without leaving the launcher, and the always-on desktop dock (with its Settings → Appearance position control) is gone.

### Can I install an app someone else built?

Yes (Spec #3147, first slice; Spec #3503 adds a second way in). Open **Settings → Third-party apps** and either choose a package (a `.zip` with a `fredo-app.json` manifest at its root) — Fredo validates it (manifest schema, a fixed id/version/`engines.fredo` rule set, archive path safety, and size caps), hashes every file and installs it only if the whole thing is valid. Before a package installs, Fredo shows the third-party insecurity warning (which you acknowledge) and then runs a brief advisory companion security check on the package, showing its result as a text word (`Pass` or `Not pass`, or `Could not complete` when the check could not run), plain-language findings and a legend stating this is only a small-model security check and the install decision is yours; the report never blocks an install — you choose whether to install. You can instead **point Fredo at an addon folder** (Spec #3503), where every app folder directly inside it is listed as a third-party app with no archive and no install step (a folder-sourced app has no package, so none is checked). A third-party app then appears on the launcher's **Third-party apps** shelf; choosing it opens it in its own window, and choosing it again brings that one window to the front.

A third-party app is deliberately kept at arm's length: its code runs as a document at the `fredoapp` origin, framed cross-origin in an `installed-<id>` window that loads Fredo's own bundle at a host route. That window holds the ordered eight-entry named companion-host permission set — `core:event:allow-listen`, `core:event:allow-unlisten`, `core:event:allow-emit`, `allow-companion-binding-get`, `allow-companion-binding-teleport`, `allow-installed-apps-list`, `allow-llm-chat-with-status` and `allow-installed-app-invoke` — and the framed document shares it; everything outside that named set stays ACL-refused, including every other core permission and every window-control permission. The app declares **capabilities**, never commands, and an absent `capabilities` key means zero reach — the dispatch route decides each call against the app's declaration and the consent you gave. Opening a third-party app is gated by the insecurity warning and the acknowledgement you record (Spec #3463). A **package's** files are pinned by SHA-256 at install and re-verified every time they are loaded, so tampering after install is detected rather than trusted; a **folder-sourced app has no such pin — and none is claimed** — its bytes are your own, and the guarantees that do apply to it (confinement to its own folder, single-root resolution, a declaration re-read every time) are stated in [SECURITY.md](SECURITY.md#installed-applications-spec-3147). **Packages are unsigned in this slice** — nothing proves who built a package, so only install ones whose source you trust. See [SECURITY.md](SECURITY.md#installed-applications-spec-3147) for the full boundary.

### Are Fredo's own apps and the apps I add shown in one list?

Yes (Spec #3503). The launcher shows **every app Fredo offers in one list** — the apps Fredo ships with, and the third-party apps you added (a package you installed, or an app folder in your addon folder). Every entry is labelled with its class — **In-build** or **Third-party** — and you open either kind the same way: by choosing it. Behind the surface the two are not the same thing: an in-build app runs Fredo's own code with Fredo's own reach, while a third-party app runs as a document at its own `fredoapp` origin, framed in an `installed-<id>` window that holds the ordered eight-entry named companion-host permission set the framed document shares — and everything outside that named set stays ACL-refused. [SECURITY.md](SECURITY.md#installed-applications-spec-3147) states that boundary.

### Can I turn off or remove an application I installed, and see what it was granted?

Yes (Spec #3144). **Settings → Third-party apps** lists every application you have installed, each with the identity it declares and its actual state — **Working**, **Failing** or **Turned off** — and, for each, every capability it holds, with any high-risk grant you consented to shown apart from the ordinary ones (an application holding no high-risk grant shows none). From the same list you can **turn an application off** — it can then no longer be opened or run, and turning it back on needs no restart — or **remove it**: removal tells you *beforehand* whether that application's stored data will be removed or kept, and then does exactly what it told you (in this slice, **your stored data is kept**). An application that is **failing** stays visible in the list and is named as failing rather than silently disappearing, and a failing or turned-off application does not affect Fredo's startup or your other applications. One accepted limitation carries over from the install slice: a turned-off application is **stopped, not unloaded**, so turning it back on restores your ability to open it — it does not promise a fresh in-memory state.

### Can I build an app of my own and load it into my Fredo?

Yes. The authoring kit — a generated theme package, a generated authoring surface with `check` and `pack`, and the authoring guide — lets you build an application **outside** this repository and install the resulting package through the same path any user takes. Start with [Building a Fredo application](authoring-applications.md): it states what you may rely on (the package format, the mount contract, the action surface, the colour names), what you may not (Fredo's internal modules), what each capability grants, how to declare your own data, and the accepted limitations of a third-party app — including that it cannot join Fredo's keyboard navigation and cannot add backend actions of its own.

### Can the companion work in an app Fredo was never taught — including one I installed myself?

Yes (Spec #3244). Every app **declares a plain description of itself**, and on each companion turn Fredo automatically receives that description **plus a fresh look at the app's current screen** — a screenshot and a simplified map of what is on it. Nothing has to be taught per app: a Fredo app you installed from someone else is carried by exactly the same path as an in-build one. An app that declares **no** description is a visible, specific message rather than a silent no-op — Fredo tells you it cannot work in that app yet instead of doing nothing.

Two things are worth knowing:
- **The screen read is bounded and local.** Fredo keeps only a capped, text-only outline of the screen (120 elements / 8 KB) alongside the screenshot, and the whole pair is produced **on your machine, in-process — it never goes over the network**.
- **A capture takes whatever is in front.** Fredo cannot raise a particular app's window, so if you have several app windows overlapping, the look Fredo gets can be of whichever is on top at that spot. Keep the app you are talking about in front. (To name a *part* of the app instead of the whole app, see the region question below.)

### Can Fredo carry something out in an app — including one I installed myself?

Yes (Spec #3433), and only through the same confirmation gate that has always guarded orders. When an app **declares an action** — an in-build app or a third-party one you installed yourself — Fredo can carry it out in that app, in the window it is running in. Before anything changes, the confirmation shows **exactly what will run**: the action, the app **and the window** it will land in, the arguments as they will be applied, and the declared consequence sentence for anything irreversible; a multi-step order is confirmed **once, as a whole**, with its full step list visible, and its risk is the **highest** of its steps. Nothing is ever remembered as "always allow" — each order is confirmed at the moment it runs — and nothing runs on a guess: an action the app has not declared is refused rather than approximated, a refusal is always shown with its reason, and a cancelled order changes nothing. For an installed app the host's own rules still apply on top: the app must have declared the capability, a high-risk capability needs your consent **at that call** (revoking it refuses the next call), and the refusal carries the same code the installed tier always used. An app that declares no action cannot be acted on at all. Carrying something out adds **no new command, capability or permission** — it uses the one channel the app already had.

The first third-party app to declare its own action surface and an **app-bound mode** is the self-hosted tscircuit editor (Specs #3507 and #3581): when the companion is bound to the editor it also receives the editor's own app-mode instructions and a fresh summary of the live design (its name, files, main-file code and preview status, and the saved designs), and it declares seven actions — the two reads **Read the design** and **Run preview** (which run with no confirmation prompt and change no design or saved file), the four editing actions **Create design**, **Edit circuit code**, **Save design** and **Load design**, and the export action **Export fabrication files**. Creating or editing circuit code is confirmed first: the full code is shown verbatim in the confirmation's bounded payload disclosure (up to 16 384 bytes of UTF-8; a larger code argument refuses the run before the confirmation, with nothing done), and those two changes are undoable through the editor's own undo. **Save** and **Load** are not undoable and carry their consequences (**Load** replaces the design currently open, so unsaved changes are lost); saving and loading write only through the editor's local backend under its consent, and the editing flow works offline. **Export fabrication files** is declared with risk `changing` and `undoable: false`, shows its consequence before it runs (`Writes files locally through the editor's local backend; not removed by undo; local only, no hosted ordering.`), and writes local fabrication files only through the editor's local backend — the contained `POST /api/exports/write` route with the Gerber/BOM/pick-and-place converters behind the bridge v3 `exportManufacture` method (Spec #3584) — under the editor's existing #3504 local-backend consent, offline, with no hosted ordering and no external network request. Asking for anything the editor has not declared is refused plainly and nothing runs. The editor stays behind its third-party warning and its local-backend consent.

### Can I point at just one part of the screen instead of the whole app?

Not through the teleported composer today (Spec #3465). The away composer is the clean input surface — only the text input, Send, Close and the order ticker while an order is in flight; it renders no `for <app>` target chip, no `bound to <app>` badge, no `Point at an area` region toggle and no context/claim row. The region capture contract itself is unchanged where it exists (the rectangle is clamped to the placed app's own window frame, the capture is refused with a plain sentence when that app is not in front in Fredo's window rather than guessing at what is underneath, and it is still a *top-most* screen read — an always-on-top overlay drawn over Fredo can still contribute pixels, so the label would name the area's app, not the pixels' provenance), but the away-composer control and its subject row were removed with the redesign, leaving no entry point that points at an area.

### Can I choose whether an app opens in the main window or in its own window?

Yes — Spec #2955 adds a per-app window choice. Open **Settings → Apps** and, for each app, pick **Main window** (the default — the app opens inside the main Fredo window as one of Fredo's in-window apps) or **Own window** (the app opens in its own separate OS window). The choice is remembered per app and survives a restart. Separate windows are per-app singletons: opening an app whose separate window is already open brings that window to the front rather than creating a second. Apps that open several independent views at once stay in the main window, since a single separate window cannot represent several instances. Wherever you open the app — the launcher grid, the Open apps row, the companion's `open_app` skill, or `fredo open-app` — the same choice is honoured.

---

## Development

### How do I start developing?

```bash
# Rust + Tauri hot reload
pnpm dev:tauri

# UI only (faster, no Rust rebuild)
pnpm --filter @fredo/ui dev
```

See `docs/SETUP.md` for full prerequisites.

### What are the prerequisites?

- Rust toolchain (1.75+) with `rustup`
- Node.js 20+ and pnpm 8+
- Tauri CLI v2 (`cargo install tauri-cli`)
- Windows: WebView2 (bundled with Windows 10+)
- macOS: Xcode Command Line Tools

### How do I add a new UI application?

1. Create `apps/ui/src/applications/<name>/`
2. Add `<Name>Feature.tsx` extending `FredoApplicationClass` — set `id`, `name`, `icon`, `showable`, and `render()`
3. Add `index.ts` that calls `registerApplication(new <Name>Feature())`
4. The application is auto-discovered by `allApplications.ts` via `import.meta.glob` — no manual import needed

The application appears in the navigation grid if `showable = true`. To consume live agent activity, subscribe to the RTDB row store with `useEventRows(eventType, args, options)` inside `render()` — see the docs below.

### How do I add a new Rust application?

1. Create `src-tauri/src/applications/<name>/` with `mod.rs`, `commands.rs`, and any `models.rs` / `service.rs` / `state.rs` needed
2. Implement `DesktopCapable` (and/or `CliCapable`) in `mod.rs`
3. Register the application's Tauri state and command handlers in `lib.rs` → `AppRuntime`
4. Re-export the module in `applications/mod.rs`

### How do I test the event flow end-to-end in dev mode?

Use the `fredo emit` CLI command to inject synthetic events through the real pipeline (IPC socket → InternalAdapter → RTDB ingest classifier → row deliveries):

```bash
fredo emit --event-type chat --state init --provider open_code --session-id e2e-test --correlation-id e2e-1 --file ./payload.json
```

Events flow through the same pipeline as real events and surface in the UI as row deliveries. For full recipes (payload shapes, event types, transports), see `.opencode/skills/fredo-cli-events/SKILL.md`.

> ⚠️ **CLI arg casing**: state must be lowercase (`init`, not `Init`) and provider is **snake_case** (`open_code`, `claude_code`, `copilot_cli`, `internal` — underscores, not hyphens). An unknown value is rejected by the parser.

### Why does the UI not have a REST API client?

By design. The UI is reactive — it subscribes to row deliveries via `useEventRows` and reacts, it never polls. When a user action needs to invoke a backend operation (e.g. clicking "Start Diagram"), it calls `adapterBridge.invoke(command, args)`, which goes through the `HostAdapter` to the Rust backend as a Tauri IPC command.

---

## OTLP

### How do I configure my agent to send OTLP to Fredo?

**OpenCode:**

Capture is **on by default** — no variable is required. The plugin sends to `http://localhost:4317` (gRPC) unless the endpoint is overridden, and `FREDO_TELEMETRY=0` (also `false` / `off`) opts out.

Fredo supports **OpenCode 2**. Setup detects the installed version: on 1.x it names the version it found and directs you to the bare `opencode upgrade` (then re-run `fredo setup --check`) instead of reporting success, and installs nothing. On 2.x `fredo setup --install-plugin` installs the plugin into the global plugins directory (`~/.config/opencode/plugins/`), so it is installed once for the user, not per repository. OpenCode loads the installed global plugin itself, so setup never restarts OpenCode's background service and never ends a turn that is running.

```bash
# Windows — optional: point at a non-default receiver
setx OPENCODE_OTLP_ENDPOINT "http://127.0.0.1:4317"
setx OPENCODE_OTLP_PROTOCOL "grpc"

# Unix — optional endpoint override
export OPENCODE_OTLP_ENDPOINT=http://127.0.0.1:4317
export OPENCODE_OTLP_PROTOCOL=grpc

# Opt out (Windows: setx FREDO_TELEMETRY "0")
FREDO_TELEMETRY=0
```

`OPENCODE_ENABLE_TELEMETRY=0`/`false` also disables capture; its absence no longer disables anything. The plugin option `enabled: false` in `opencode.json(c)` takes precedence over both environment variables. Or let `fredo setup --install-plugin` install the plugin for you — it sets no OTLP variable, because the plugin is the capture point.

Fredo Terminal launches OpenCode against its shared background service by default; `--standalone` (a private server) is used only in an isolated environment (`FREDO_REQUIRE_ENV_ISOLATION`, or a non-default `OPENCODE_OTLP_ENDPOINT`), never on the default path.

**GitHub Copilot CLI** (capture is opt-in on the CLI side; Fredo installs nothing):

```bash
# Windows (PowerShell)
$env:COPILOT_OTEL_ENABLED = "true"
$env:OTEL_EXPORTER_OTLP_ENDPOINT = "http://127.0.0.1:4318"   # OTLP/HTTP only — the CLI has no gRPC
$env:OTEL_SERVICE_NAME = "copilot-cli"                       # maps to provider = copilot_cli
$env:OTEL_INSTRUMENTATION_GENAI_CAPTURE_MESSAGE_CONTENT = "true"   # optional; default off
```

Copilot's content capture is **off by default** — the rows are then structural (provider, session, model, per-call tokens, tool name/outcome/duration) with `userMessage`/`agentReply`/tool arguments/result absent; that absence is the documented, non-silent degradation, not a broken extractor. Fredo never handles Copilot credentials (do not set `OTEL_EXPORTER_OTLP_HEADERS`). Note: the CLI's own `help monitoring` text claims a plaintext `http://` endpoint disables export — **false for v1.0.88** (verified empirically). Full detail: `docs/telemetry-reference.md` §4.

OTLP spans are received by the OTLP receivers (`infrastructure/otlp/`), persisted raw on receipt, and classified into canonical rows by the RTDB ingest classifier (`crates/telemetry-domain/src/classifier/`) — the row pipeline is the only delivery path.

### What OTLP data does Fredo ingest?

- **Spans**: Persisted raw on receipt (`telemetry_spans`) AND classified into rows for the Mission Monitor — zero dropped.
- **Metrics** (external OTLP): Persisted on receipt to `telemetry_metrics` on both the gRPC and HTTP legs.
- **Logs** (external OTLP): Persisted on receipt to `telemetry_logs` on both the gRPC and HTTP legs.

Fredo also collects its own internal metrics and structured logs from the Rust backend via the `tracing` crate ecosystem. All `info!`, `warn!`, `error!`, `debug!`, and `trace!` macros in the Rust backend are captured by a `LogBridgeLayer` and persisted to the `telemetry_logs` table. Internal metrics (span count, events received, active sessions, span duration) are collected by `MetricCollector` and persisted to `telemetry_metrics`. Log level and enable/disable are configurable in Settings → Telemetry.

### Why are my chat spans not showing up individually?

`chat` child spans are cached and their content is attached to the parent `invoke_agent` row. This prevents the graph from being flooded with individual chat events. The full chat content is visible in the Mission Monitor's chat node / detail panel for the parent.

### Can I capture telemetry while the desktop app is closed?

Yes — capture runs while Fredo's **process** runs, with or without a window. Fredo is one resident process that owns the embedded PostgreSQL cluster and the OTLP receivers, so **closing the main window destroys the webview, not the process**, and capture continues. The word that decides the answer is *process*: a stopped process captures nothing (see [What stops capture?](#what-stops-capture)). The **notification area** icon offers exactly two verbs — **`Open`** shows a hidden or rebuilds a destroyed main window, **`Quit`** ends the process. For a machine that is signed out or freshly started, Settings → **Background capture** installs a per-user login entry that starts the resident app at sign-in with **no window** (`"<current_exe>" --background`), so capture resumes whenever you sign in; an entry left by an earlier version is rewritten in place, and an entry the product does not own is never modified. Full mechanism: [ARCHITECTURE.md → The resident shell](ARCHITECTURE.md#the-resident-shell).

### What stops capture?

Capture runs exactly as long as Fredo's process runs — capture *is* the process. It ends when you **quit** Fredo (the notification-area **`Quit`** item, which also runs the bounded teardown), when the process **crashes**, when it is **force-killed**, and on a **reboot before you sign in**, because the login entry is a per-user value and nothing starts before sign-in. None of these is a defect: they are the accepted boundary of a resident desktop process. The next start resumes capture, and the cluster a hard kill left behind is reclaimed by that start's sweep.

---

## LLM

### What models does Fredo support?

- **Gemma 4 E2B** (`gemma-4-e2b`) — full vision support via mmproj projector
- **MiniCPM-V 4.6** (`minicpm-v-4-6`) — text-only (vision projector unsupported in current llama.cpp version)

### How do I switch models?

The companion runs the model set configured in the Companion setup (`<models_dir>/gemma-4-e2b-it-qat/`); there is no separate in-app model selector.

### Where do I put model files?

For the **Companion**, you usually don't place them manually: the setup wizard's **Model files** step downloads the three required files (model + vision projector + MTP speculative draft) in-app with per-file progress, skip-present, and SHA-256 verification, landing them under `<models_dir>/gemma-4-e2b-it-qat/` (the models directory is configurable via the `models_dir` setting; default `~/fredo-models`). Correctly-sized files dropped there manually are detected by **Re-check**.

To place files manually, drop the correctly-sized GGUFs under `<models_dir>/gemma-4-e2b-it-qat/` — e.g. `~/fredo-models/gemma-4-e2b-it-qat/gemma-4-E2B-it-qat-UD-Q4_K_XL.gguf`.

### Does Fredo run llama.cpp as a subprocess?

No. Companion inference runs **inside the Fredo process**: the `llama.cpp` runtime ships as native DLLs **beside `fredo.exe` in the install directory** (bundled in the installer), so there is no separate server program to install, launch, or supervise — and no child process, port, or local HTTP endpoint. Fredo loads the model into its own engine (on one dedicated thread), streams tokens straight to the conversation, and releases the model when the engine stops. This is why the Companion setup asks only for the model files.

### Why doesn't Fredo ship a CUDA backend?

Because **Vulkan covers NVIDIA, AMD and Intel from one code path**, and CUDA's build cost is an order of magnitude larger (`ggml-cuda` is 71 `.cu` translation units through `nvcc`, against 3 C++ sources plus shader compiles for Vulkan). The open question was whether that decision **costs NVIDIA users speed**, and it has been measured: two external, prebuilt `llama.cpp` reference builds of the same release were run on identical model bytes, and on the RTX 3060 test host the CUDA build decoded at **133.6 tok/s** against **83.8 tok/s** on Vulkan (**1.59×**, measured in one session — absolute figures are not comparable across sessions). The gate therefore opened, and the follow-on track is an **optional, on-demand, hash-pinned** CUDA runtime pack — but that track is **blocked**: it needs a prebuilt CUDA ggml module built from the exact `llama.cpp` revision Fredo's engine links (`llama-cpp-sys-4`), no such prebuilt artifact exists, and compiling CUDA is not done. So the installer stays Vulkan-only, no CUDA runtime is downloaded, linked or bundled, and the full measurement with its provenance is committed under `.opencode/tests/companion/` (`engine-baseline.json`, `arms-run.json`).

### Does Fredo support voice input?

Yes — an **opt-in, on-device** voice-input capability (**Settings → Companion → Voice input**; default off). There is **no separate voice model to download or set up**: enabling voice and choosing an input device is all the setup it needs, and the audio you capture is understood by the companion model itself. It has exactly **one speech path**, and **no audio or transcript ever leaves your machine** — the recording is encoded by the companion engine inside Fredo and never sent anywhere. To dictate, focus the launcher's search bar while it is **empty** and **hold Space** (#2882); listening continues only while Space is held, and releasing finishes the utterance, releases the microphone, and hands the recording to the companion model — **no transcript is shown** — whose reply appears in the normal conversation surface. A quick tap of Space is an ordinary space character, and so is any Space typed into a bar that already contains text; with voice input disabled, holding Space captures nothing, surfaces no error, and an ordinary space lands. The bar's cue (the `Listening` chip and placeholder, announced as text) appears only when capture is live and indicates the capture for its whole duration, with the processing state shown while the model interprets the recording. Model audio needs a model that can interpret audio: if the installed model does not support audio, or the companion engine is not running, Fredo tells you instead of sending anything. A recording is capped at about 30 seconds, with a visible stop at the limit that keeps the entire recording. Cancel (Escape or the bar's cancel control) discards the utterance and sends nothing, and a dictated turn is sent exactly once. Separately, **Ctrl+Space** brings the launcher command bar to the front and focuses its search field — nothing else: it never starts or stops listening, and it never closes the bar.

The instruction box beside Fredo carries the same hold-Space gesture, scoped to that field (Spec #3243): while its field is focused and **empty** and voice input is enabled, holding Space listens exactly as it does in the launcher bar, and a short tap is still one ordinary space. This is field behaviour, not a key binding — see [the keyboard section](#can-i-use-fredo-entirely-with-the-keyboard). Escape, the box's close control, and moving focus out of the box each cancel it, writing nothing.

### Can I choose how my speech is handled?

There is exactly **one speech path** — **model audio** — so there is nothing to choose about how your speech is understood. **Settings → Companion → Voice input** holds the enable switch, the input-device selection, and the model-audio capability row. A captured utterance is handed to the companion model as that turn's input — **no transcript is shown**; Fredo answers the audio itself and the reply appears in the normal conversation surface. It is local-only: audio is captured only while you hold Space, the microphone is released on release, and the clip is encoded in-process by the companion engine — it never goes over the network. Model audio needs a model that can interpret audio: if the installed model does not support it, or the companion engine is not running, Fredo tells you instead of sending anything. A recording is capped at about 30 seconds, with a visible stop at the limit that keeps the entire recording. Model audio can also **control apps** by voice (since #2903): say "open settings" and the Settings window opens, say "close settings" and it closes — the same apps and the same behaviour as typing the request. Fredo's reply always reflects what really happened: if the app cannot be found, nothing opens or closes and Fredo tells you so instead of claiming success.

**Replies can be spoken back** (Spec #3243). When an order Fredo carried out in a placed app settles, the sentence you see is also read aloud through your system's own speech voice — the same words, not a paraphrase. It is local: the platform's built-in speech synthesis runs on your machine and nothing is sent anywhere. If your system has no usable voice installed, Fredo does not pretend: the sentence stays on screen as text (and is read by your screen reader if you use one), and nothing claims to have been spoken. While Doom Mode is active, spoken replies are suppressed entirely, along with the voice input pipeline. The welcome greeting, jokes and the game stay visual-only — they are never spoken.

### What happens if Fredo isn't sure which action I mean?

He asks instead of guessing (Spec #3245). When you give an order in an app Fredo is placed in and the action cannot be matched to one the app declares, he replies with a question naming that app's own actions — at most three, then "(and N more)" — and **carries nothing out**: no action runs, nothing is confirmed, and nothing is granted behind your back. The question also stays on the order status line under the composer while it is open, so you can answer by naming one of the actions in the same box; that answer is the next order, classified from scratch. When there is nothing to offer — no app in front of Fredo, or an app that declares no actions at all — he says plainly that he cannot carry out that order rather than asking a question with no possible answer. An order he cannot classify is never run on a guess, so the ask is the safe branch, not an extra step you have to learn.

### Can Fredo type into my terminal?

Yes — but only into a terminal session you have pointed him at, and only behind a confirmation that shows the exact bytes (Spec #3295). Point him at the terminal with the ordinary teleport (the terminal is normally open inside the main window), and when he proposes a command the confirmation dialog shows the **text that will be typed**, character for character, plus the Enter byte he will send and the session it goes to. Nothing is typed until you confirm, and if the text changes by even one character the confirmation you gave no longer applies — so what runs is always what you were shown.

Two honest limits. **He never guesses which terminal:** with no binding, with a binding to a different app, with a terminal moved to its own separate window, or with no live session open, he refuses and says why — and types nothing anywhere. And **the record outlives the window:** every command he ran — and every refusal — is recorded with the text and the session, and stays readable after you close the terminal. Running commands this way adds no new permission to Fredo; it uses the terminal access the app already has, and it is gated by the same confirmation model as every other order.

### Can Fredo read what my terminal is doing?

Yes — a **bounded** read of the session you have pointed him at, and he is explicit about how much of it he was given (Spec #3421). The read returns at most the **last 1024 bytes** of that session's recent output (the terminal itself keeps up to 256 KiB, so a busy session is almost always clipped), names the session it came from, and says so in the first sentence you see: `Read the last 1024 of 7901 bytes of session <id> - the beginning was clipped.` When nothing was clipped the sentence is simply `Read 267 bytes of session <id>.`, and a session with no output yet reads `Read 0 bytes of session <id> - there is no output in it yet.` — a finding, never an empty answer. The recent bytes come with the terminal's colour and control codes stripped, so what you get is readable text.

There is no confirmation, because reading changes nothing: a read is granted without asking, types nothing, and leaves **no** entry in the command record (only the command half is recorded). The same refusal rules as typing apply: with no binding, with no session open, with the terminal moved to its own window, or with a session that has since gone, he says `Nothing was read - …` and reads nothing at all — he never falls back to whichever terminal is focused, and he never honours a session named in the request over the one you pointed him at.

One limit worth knowing: the text reaches **his reply**, not his next turn — so he can tell you what your agents printed, but he cannot act on it in the same breath (the order channel is one-way, terminal). If you want him to do something about it, ask again in a new turn.

### Does dictation put text in the bar?

No — dictation is model audio only, so there is no dictated transcript and no text is written into the bar. When you hold Space and release, the recording is handed to the companion model as that turn's input (encoded in-process by the companion engine) and Fredo's reply appears in the normal conversation surface. Dictation is the only voice capability: no wake word, no always-on listening, no voice commands, and nothing listens while you are not dictating. The earlier on-device transcription engine, and its sentence-casing of dictated text, was removed in #2914. Reading a reply aloud is the only audio Fredo ever **emits**, and it is a companion reply only — never dictation, never a greeting.

---

## Architecture

### What is the Communication Layer?

The `comm` module (`infrastructure/comm/`) holds the single IPC emitter and the adapter trait. Since the RTDB row pipeline became the only delivery path it is deliberately small — the canonical `FredoEvent` wire vocabulary moved to the domain crate (`apps/tauri/src-tauri/crates/telemetry-domain/src/event.rs`, Spec #3201), and `comm/mod.rs` carries no `event::` re-export:

- **`FredoEvent`** (domain crate) — the CLI wire format (`fredo emit`) and classifier input: id, eventType, state, provider, transport, sessionId, correlationId, toolName, payload, error, metadata, timestamp. Serialized as camelCase. It is the CLI wire format and classifier input — it never crosses IPC to the webview.
- **`EventBus`** — the single emitter for the `"fredo-stream-event"` Tauri IPC channel: RTDB `RowDeliveryBatch` envelopes via `emit_row_delivery_batch`, application-data `ApplicationDeliveryBatch` envelopes (`{"applicationBatch": …}`) via `emit_application_delivery_batch`, and the stream-health liveness heartbeat (`{"streamHealth": …}`) via `emit_stream_health` (Spec #3064).
- **`CommAdapter`** trait — implemented by `InternalAdapter` (the `fredo emit` enrichment).

Raw `FredoEvent` never crosses IPC; the channel carries only projected envelope families (`RowDelivery`/`RowDeliveryBatch`, `ApplicationDeliveryBatch`, `StreamHealthEnvelope`).

### What is the RTDB row pipeline?

The production event pipeline (`infrastructure/rtdb/`, with the classification rules in the `telemetry-domain` crate at `apps/tauri/src-tauri/crates/telemetry-domain/`):

- **`classifier/`** (domain crate) — the IngestClassifier maps every OTLP span / CLI event onto canonical row upserts unconditionally (this is what makes replay work). Owns the correlation maps and the parent-child relationship registry.
- **`attrs.rs`** (domain crate) — the single shared implementation of the GenAI-attribute extract helpers used by both the live classifier and the canonical backfill.
- **`store.rs` / `cache.rs`** — rows (`chat_rows` / `tool_use_rows` / `agent_session_rows`) on the embedded PostgreSQL cluster (the shipped default since Spec #2979) behind an LRU cache + write-behind queue.
- **`flush.rs`** — coalescing windows, batch chunking, and per-query replay-complete settle markers.
- **`query/`** — the GraphQL-inspired typed query language, e.g. `chat(sessionId = "s1") { userMessage }`.

### What is the application-owned data layer?

An application-owned, durable data layer ON TOP of the canonical rows (`infrastructure/application_data/`). An application declares the structure it owns plus a source mapping (a field projection over a canonical table, or a closed `sessionRollup` aggregate); the backend materializes the declared tables idempotently on every launch and owns their writes, so the data is correct while the application's UI is closed. Declared tables live on the same active engine as `feature_<sanitized featureId>_<table>` (the embedded PostgreSQL cluster), isolated per `applicationId`, and survive restarts.

Applications then **read on demand** (`application_data_read` — rows plus the scope version and the resolved retention bound) and **watch at table / record / field granularity** (`application_data_watch` with optional field narrowing and an optional atomic initial snapshot; `application_data_unwatch` per watch). Notifications ride the `"fredo-stream-event"` channel as `ApplicationDeliveryBatch` (`{"applicationBatch": …}`) carrying the changed fields and their CURRENT values at a version; a removal is a distinct `remove` with no value. Writes go through `application_data_write` (application-owned columns only; an unchanged value is a silent no-op) and deletions through `application_data_delete` (tombstoned — never resurrected). Retention is declared per table and evicts oldest-first with a removal per evicted row. Materialization is schema-aware: a foreign same-named table is quarantined, never dropped, and a column removal/retype is refused with a hard named error.

### What is the Event Flow?

```
Agent (OTLP) → OTLP receivers (raw persist on receipt) → IngestClassifier → RowUpserts
             → Rtdb (merge → durable seq → subscriptions) → FlushLoop → EventBus
             → Tauri IPC "fredo-stream-event" (RowDeliveryBatch) → TauriAdapter
             → AppProvider → StreamContext row store → useEventRows(eventType, args) → applications

fredo emit → named pipe → CliCommand::EmitEvent → InternalAdapter → classifier → same rows
```

### What is `FredoApplicationClass`?

The TypeScript abstract base class every grid-based UI application extends. It declares the application's `id`, `name`, `icon`, `showable` flag, and `render()` method. Applications read live agent activity by subscribing to the RTDB row store with `useEventRows(eventType, args, options)`. Optional properties: `isMultiWindow`, `hasSettings`/`renderSettings()`, `gridConfig`, lifecycle hooks `onMount()`/`onUnmount()`.

### What is `applicationRegistry`?

A global `Map<string, FredoApplicationClass>` populated at app startup via side-effect imports in `allApplications.ts`. It mirrors Rust's `AppRuntime` — the explicit list of everything the app knows about.

### What is `StreamContext`?

StreamContext carries the real three-state stream-health status — `healthy` / `degraded` (IPC alive, telemetry ingest silent past the bounded window) / `down` (IPC unavailable), produced by a backend ingest-pipeline liveness heartbeat and exposed via `useStreamHealth()` (Spec #3064; not a mount constant) — plus the module-scoped RTDB row store. It is the single source of truth for application data. Row deliveries are applied with these semantics:

- **`insert`** — full-row set with spread-merge so init-time fields survive
- **`update`** — `{ ...row, ...patch }` with seq-guarded stale-patch drops
- **`remove`** — delete key (only ever retention eviction)

The row store is module-scoped, so it survives application mount/unmount cycles. Applications never poll the backend — they derive display state off the row-store `epoch`. Raw `FredoEvent` never crosses IPC to the frontend.

### What is `useEventRows`?

The typed row-subscription hook: `useEventRows(eventType, args, options)` subscribes one typed RTDB query (`'Chat' | 'ToolUse' | 'AgentSession'` root, typed-column args). It returns:

- **`rows`** — the typed partition map
- **`epoch`** — a monotonic counter that advances only on real mutations
- **`ready`** — resolves on the backend's per-query replay-complete settle marker, never on subscribe resolution alone
- **`error`**

`options.replay: true` restores the persisted snapshot as full-row inserts before live patches flow.

### What is the `HostAdapter`?

An interface that abstracts the transport between the UI and its host environment. `TauriAdapter` uses `@tauri-apps/api`; `DevAdapter` uses an in-memory emitter. No application code ever imports `@tauri-apps/api` directly — only `TauriAdapter.ts` is allowed to.

### What does `correlationId` do?

It ties related rows together within a session (e.g. an `Init` event that started a tool call to its `Response`). Application ownership of a task dispatch derives from the correlationId's session prefix.

### What is the FredoCompanion?

An animated sprite on the Home panel with an LLM-powered personality. Single-click for a joke, double-click to play Tic-Tac-Toe, Ctrl+right-click to teleport to another application window (never the home window — home is not a teleport destination). Uses the in-process companion engine for all interactions. Fredo expresses distinct moods on both the companion and the launcher mascot: `thinking` while an LLM response is pending, `joking` while a joke streams, `happy` after a joke or a Tic-Tac-Toe outcome, and `playful` at rest (a bounded beat that always returns to idle; reduced motion is respected). Since #2917 (and, for the body, #2922) he also reads as a solid figure — his interior is filled from the active theme instead of see-through, so no surface shows through his head, torso, arms, legs or feet — and shows four more states: `listening` while you dictate, `working` while he runs a skill, `error` when a reply or a skill fails, and `greeting` for a short welcome wave. Since #2918 his mood for a reply is chosen by the model itself: each reply carries a status that picks one of those expressions (`happy` by default), so his reaction matches what he actually said — held briefly at the end of the reply, then back to idle.

The launcher's desktop mascot and the companion are **the same Fredo**, with one home: the **desktop centre seat**. Turning the companion ON does not move him — it activates his AI/companion role **in place** on the centre slot, and turning it off returns that same seat to the decorative mascot. **Ctrl+right-click teleport is the only relocation mechanism, and it targets only another application window** — a request naming the home window/seat is refused, so Fredo stays home; while Fredo is away (teleported into an application window, or hosted in the terminal window) the centre seat shows an **empty-seat placeholder of the same 160×160 (1:1) home-seat size**, so the launcher and command bar never shift. Returning home is never a teleport: the idle auto-return below and a bound window closing both bring him back to the home seat. Since **#3293** a teleport also **binds your next turns to the app you sent him to** and his replies are grounded in that app's own screen (its component snapshot + a fresh screenshot), not in whatever happens to be under him; the teleported composer itself renders only the text input, Send, Close and the conditional order ticker — no target chip, no bound badge, no region toggle and no context row — and the binding is replaced by the next teleport, cleared (with a notice naming the app) when the bound window closes, and an explicit app mention in a turn overrides it for that turn only. After an idle period with no interaction (default 60 s, configurable in **Settings → Companion**) Fredo auto-returns to the seat. Any interaction resets the timer, and an open Tic-Tac-Toe, an active joke stream, or a reply you are reading (the pointer over it or keyboard focus inside it, #2883) keeps him out while in use; auto-return never turns off your "Show Fredo Companion" preference. A new profile starts with the companion **on**; on the first-ever visible session he shows a short welcome bubble once (~4 s, `At your service. How can I help?`) above the seat, and later launches with the preference still on do not re-present it (turning the companion off keeps it off across restarts and upgrades). Whatever he is saying — the welcome, a joke, or a reply — the message surface **never covers Fredo**: at the home seat it is placed **above him or beside him** (never over him), and while he is away the response bubble sits **above** the 80×80 (1:1) avatar with the clean teleported composer **below** it (never over the avatar), with a fixed **14 px** gap, and that gap holds as the message grows, for every message kind.

### How do I talk to Fredo from the launcher?

Turn the companion ON, then type in the launcher command bar. The bar is **multiline** (#2883): a long query wraps onto more lines instead of running out of sight — it grows to five lines, then scrolls internally — and the Enter hint and the collapse control always stay clear of your text. **Shift+Enter** starts a new line while `Enter` keeps the action the hint names. The hint in the bar always states which of its two actions Enter will take. If the query names an app — case-insensitively, either as a prefix of that app's displayed name (`set` → **Settings**, `Mission Mon` → **Mission Monitor**) or as a whole word inside it (`Miss`, `monitor` → **Mission Monitor**) — Enter opens that app, whatever the companion is doing (present, away, off, or replying); when several apps match, the top-ranked result opens. Any other query is sent to Fredo and the reply streams into the surface near his seat (above it by default, beside it when the window is short). That surface **grows with the answer** — up to the width of the bar and the room available in the window, never covering the command bar — and **scrolls** when the answer is longer than that, so every part of it can be read. It also **never covers Fredo himself** (#2886): the card is anchored to his measured avatar footprint with a fixed **14 px** gap on the side facing him, so the gap stays the same from a one-line answer to a full scrolling reply; at the seat it is placed above him or to one of his sides (never over him), while in the away overlay the response bubble sits above the avatar and the clean teleported composer sits below it (never over the avatar) — the away composer renders only the text input, Send, Close and the conditional order ticker, with no `for <app>` target chip, no `bound to <app>` badge, no `Point at an area` region toggle and no context/claim text, it never covers the app tiles — which stay visible and clickable while you read — and when the window is genuinely too small to fit both a usable card and that gap it **shrinks and scrolls** rather than growing over him. Enter never matches a fragment of a sentence: `Missing all the time` is sent to Fredo although it contains `Miss`. A **spoken** request is always Fredo's — it is sent to Fredo as audio, not typed into the bar. Each message is independent — there is no chat history. A reply stays while you are reading it: it does not disappear while the pointer is over it or keyboard focus is inside it — even if its dismiss countdown had already started — and it closes only after you leave it (a short two-second grace). If you scroll back into a reply that is still arriving, your place stays put; a **Newest** control appears to jump back to the latest text. While Fredo is replying, the bar shows `Fredo is replying…` and its input is read-only until the reply finishes. If the model isn't ready or errors, you get a short readable message instead of a raw error. When the companion is off (or away), the bar is the app filter/launcher it always was, and Enter still opens the app a typed query names; text that names no app has nowhere to go and stays in the bar.

**Composing while Fredo is replying (#2892).** The bar never locks while a reply is on screen: you can click in, place the caret, and type even while Fredo is still generating, and the `Fredo is replying…` status is truthful — it clears the moment the reply finishes, even if you are keeping its bubble open with the pointer. Hovering the bubble changes only how long it stays open. If you hit Enter while Fredo is still replying, your message is never silently lost: by default it is **queued** — shown as `Queued — waiting for Fredo…` — and Fredo answers it automatically (in order, exactly once) as soon as the current reply finishes; switch **Settings → Companion → Sending while Fredo is replying** to `Interrupt and send now` to supersede the in-flight reply instead. **Settings → Companion** also exposes how long a finished reply stays on screen after your pointer leaves it (default 2 s).

### Can I ask Fredo to open an app for me?

Yes. Type or dictate a request that names a Fredo app — for example `open Mission Monitor` — and send it to Fredo: he recognises it as an app-open request, opens that app's window for you, and replies that he did (e.g. `Opening Mission Monitor`). If he can't find the app he says so (`I couldn't find "Narnia"`) and opens nothing; if the name is ambiguous he asks which one you meant, again opening nothing. Only a recognised app-open request acts — every other message is normal chat, so a joke or a question never opens anything. There is no confirmation prompt for opening a single Fredo app. The same capability is available from a terminal as `fredo open-app <identity>` (see the [CLI Guide](CLI_GUIDE.md#fredo-open-app)).

### How do I get the companion ready to use?

Open **Settings → Companion**. If the companion is not fully set up, the panel shows a guided setup wizard (instead of the normal companion controls). Because the installer delivers the inference runtime with the app (the `engine-payload/` DLLs beside `fredo.exe`), there is **nothing for the user to install extra**: the **Model files** step is the only prerequisite, and it lists the three required files individually, downloads them in-app with per-file progress (skipping files already present), resumes an interrupted transfer, and names exactly which file(s) are missing. The second row, **Companion engine**, starts the built-in engine and confirms it is ready. Once the model files are present and the engine is running, the normal companion controls appear. See the [Setup Guide](SETUP.md#companion-setup).

### How fast is the companion, and why is it still slower than a standalone `llama.cpp`?

Since Spec #3281 the companion ships the configuration its own committed benchmark measured fastest on a representative GPU: a **plain** (non-speculative) decode path with weight mapping **off**. Three no-lever repeats measured a median **3.89 tok/s** decode and **9.85 s** to the first token, against the previous speculative default's 3.35 tok/s and 27.7 s — about **+16 %** decode and **−17.9 s** to first token. That improvement comes from the decode path and weight mapping, not from a hidden setting.

**What the remaining gap is measured against.** A standalone `llama.cpp` build (`llama-server`) running the **same model bytes at the same 131,072-token window on the same machine** reaches about 48.4 tok/s, against ~3.9 tok/s for the companion's in-process engine — a measured ratio of about **12.5×**, and that is the honest measured figure. The comparison is scoped to that standalone build on that hardware; it is not a claim about the companion against other desktop apps, and each comparison arm is committed in the repo with its own observed backend so the numbers can be re-read rather than taken on trust.

**It is a named open item under active work, not a permanent limitation.** The gap is per-token overhead in the in-process path — not the decode path, which the bake above already took — and it is tracked as a follow-up item for a future release. This release does not claim to have closed it.

### How does the Tic-Tac-Toe AI work?

The companion takes a screenshot of the board via `capture_screen_region`, sends it to the LLM with a vision prompt ("reply with single digit 0-8"), and parses the first digit from the response as a **preferred** cell. Every companion O move is validated against the authoritative live board (`useGameState` owns occupancy, turn and winner): an occupied, out-of-range or malformed cell, or a capture/model failure, falls back to a legal empty cell (the first empty cell in index order), so the companion always makes a legal O and the turn returns to you.

---

## Builds & Distribution

### How do I build a production installer?

```bash
pnpm build:tauri
```

Local development builds produce installers for the host OS. The Windows NSIS `.exe` installer is the artifact that carries the companion engine: `bundle.resources` ships the `engine-payload/` DLL set beside `fredo.exe` in the install directory, and the release pipeline runs `.opencode/scripts/verify-installer-payload.ps1` on the produced installer before any draft release exists — that gate requires the 8 core payload modules present **and** import-scans every payload DLL present (load-time and delay-load imports) for a forbidden `libssl*`/`libcrypto*` or an unresolved dependency. It then runs the **live release-artifact gate** (`.opencode/scripts/gate-release-artifact.ps1`) on that same installer — extraction without elevation, launch survival, a styled UI with zero CSP violations, first-run DB readiness on a fresh and a pre-dirtied profile, one companion turn answered through the app, a closed MCP bridge, and the evidence set — followed by three fail-closed negative-control legs (MissingDll / Csp / Database), each of which must fail the gate with its own named error. **Officially released installers are Windows-only**: the gated `release/stable` pipeline (see [release-process.md](release-process.md)) builds the Windows NSIS `.exe` installer and publishes it to a **draft** GitHub Release only after both gates pass, which the maintainer must review and publish. See `docs/SETUP.md` for the artifact locations.

To verify an installer yourself, point the gate at the produced `.exe`:

```bash
powershell -NoProfile -File .opencode/scripts/verify-installer-payload.ps1 -Installer <path-to-the-setup.exe>
```

The gate extracts the installer, prints one `PAYLOAD_PRESENT=<name>` line per core payload DLL, then import-scans every payload DLL present in the extracted tree (load-time **and** delay-load imports) and prints `ARTIFACT_PAYLOAD_SCANNED=<n> of=<n>` followed by `IMPORT_SCAN=PASS dlls=<n>` (`IMPORT_SCAN=FAIL dlls=<n>` otherwise); `RESULT=PASS` appears only when both halves pass. A missing core DLL fails it (exit 1), and so does a forbidden import (`ERROR=PAYLOAD_FORBIDDEN_IMPORT_IN_ARTIFACT …`) or one the payload cannot satisfy (`ERROR=PAYLOAD_IMPORT_UNRESOLVED_IN_ARTIFACT …`). An absent optional tool module is printed as `PAYLOAD_ABSENT_OPTIONAL=<name>` and is **not** a failure — only the 8 core names must be present. A debug artifact, a missing installer or an unavailable extractor is refused (exit 2).

### How is the `fredo` CLI installed?

The Windows NSIS installer (`nsis/installer-hooks.nsh`) adds the `fredo` binary directory to the system `PATH`. The release pipeline ships the Windows installer to a draft GitHub Release.

### What does `fredo` do when no desktop app is running?

CLI mode prints a connection-refused error and exits with code `2`. The IPC socket exists while the Fredo **process** runs — a window is not required, so a login (`--background`) instance serves CLI commands with no window on screen. With no process running, there is no socket to reach.
