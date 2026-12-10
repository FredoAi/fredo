# companion-teleport-binding — functional

> Durable functional suite for **Spec #3293 slice 1** (AC-1 window identity, AC-3 recorded
> target binding, AC-4 turns grounded in the bound app). Seeded at triage from the plan's QA
> Plan (rows Q-1 … Q-23 → F-1 … F-23, same order); **round 2 adds F-24 … F-27** (the unbound-path
> dispatch row, the `hosting_screen_rect` lockstep, the `screenReadFaultReply` fault family and the
> bounded-await controls). Later specs touching the companion binding, the window identity or the
> composer's precedence **extend** this file — never rewrite it.
>
> Read base for every literal: `origin/main` tip `b656a0494a1e8cec24abaddb5149fc6efd784b74`;
> re-derived at the **round-2** tree (`spec/3293` tip `3dfe3ce` — the bounded submit path +
> `hosting_screen_rect`) and again at the **round-3** tree (`spec/3293` tip `9b62c8b` — the
> teleport-timer ownership fix, the typed non-destructive rejection, the installed-registry
> refresh and the `boundHostingId` plumbing), and re-executed at the tested tip (G-550).
> Evidence class is the leading bracketed token. Every case names the world it must differ
> from (the control); a green without its control is recorded as *not yet shown to
> discriminate*, never as PASS.
>
> **Round-2 re-cuts (posted `## Fix Plan (round 2)` ITEM 3 / T-1 … T-8).** Movement is
> Ctrl+right-click ONLY — no drag handler exists. Q-12's setup reads geometry WITHOUT a gesture.
> The terminal's host label is `terminal` (never `run-cli-terminal`). `companion_binding_clear`
> is host-internal and must be ABSENT. The installed fixture is a GENERATED artefact. The
> restart leg needs a governed Down/Up. A PRE-SUBMIT refusal is read on the reply SURFACE (the
> polite region is gated on `announceGenerationRef`). Cargo legs use per-module filters, never a
> full-lib run.
>
> **Round-3 re-cuts (posted `## Fix Plan (round 3)` T-1 … T-5).** Three rows move and one does not.
> **F-17** now drives the SHIPPED install path plus the product's OWN per-webview store write
> (`refreshInstalledApps`) — the installed registry is a module-scoped PER-WEBVIEW snapshot, so a
> raw `installed_app_install` writes the host registry and no webview mirror, which is why the row
> as written could not pass in any window (T-1). F-17 also names its submitting window, states that
> an installed app's binding is written by the COMMAND surface (no gesture can originate in an
> installed document), and carries the cross-window leg as the product fix's live control (T-2).
> **F-12/F-17** read `boundHostingId` on the turn's span, bound and unbound (T-5). **F-7(a)** reads
> the configured idle timeout and the gate flags BEFORE it may call the auto-return broken, then
> waits configured + 15 s (T-4). **F-13 is deliberately unchanged** (T-3): its A→B receipt was
> blocked by the teleport latch (P-1), not by a missing lever, so the row simply runs.
>
> **Structural rows name their search instrument** — the ripgrep `grep` tool or `git grep` — and
> the row records that the instrument COMPLETED (its count/exit). A scratch PowerShell
> `Get-ChildItem -Recurse` scan is never a receipt: it walks `target/` (tens of GB) and can be
> abandoned silently, which reads as a false "no hits".

## AC-1 — window identity

- [ ] **F-1 [live] Every window kind reports its own host label, and no two windows claim one destination.**
      Open `main` + the Terminal window (`invoke('open_terminal_window')`; its host label is
      `terminal`, `applications/terminal/commands.rs:28`) + `app-wireframe` + `app-mission-monitor`. In
      each window read the minted label (`tauri_webview_execute_js` →
      `window.__TAURI_INTERNALS__.metadata.currentWebview.label`) and compare with
      `tauri_manage_window(action="list")`. Then emit `companion-teleport {toWindow:'<that label>', x, y}`
      from `main` (`tauri_ipc_emit_event`) and read WHICH window claims it.
  - **Expected:** four DISTINCT identities, each EQUAL to the host-minted label (two channels); the
    teleport emitted with a window's own label is claimed by THAT window only; every other window
    stays hidden and console-clean.
  - **Control (FAIL):** on the pre-change tree the membership is `toWindow === MY_WINDOW`, so
    `app-wireframe` derives `'main'` and claims a `toWindow:'main'` teleport — two claimants → RED.
    Reading the identity alone is NOT the discriminator (`readHostingWebviewId()` is already
    shipped and correct); the CLAIM is the failable leg.
  - **Producibility note:** the same-app two-window pair has no live instance — the host mints one
    singleton window per app (`app_window.rs:36,193`). Prove that pair on the resolver (F-2/F-3)
    and run the live leg over two DIFFERENT app windows. Disclosed disposition, not a blocker.
  - **Receipt:** per-window label reads + the window list + the claiming window's avatar presence.

- [ ] **F-2 [structural] The two-value derivation is ABSENT from `apps/ui/src`.**
      Source-scan pin over the whole `apps/ui/src` tree for the retired symbol, the token built from
      parts inside the pin (so the pin cannot match itself), plus a planted-occurrence control.
  - **Expected:** zero occurrences in product AND test source at the tested tip; the planted
    occurrence matches exactly once; the scan prints files examined and exclusions.
  - **Control (FAIL):** a planted occurrence that does NOT match is a FAILED INSTRUMENT; a scan
    that silently skips a directory reads zero and is a FAILED INSTRUMENT, not a PASS.
  - **Edge:** the defect model `myWindow = () => 'main'` in `windowIdentity.test.ts` STAYS — it is
    the model, not the retired symbol.

- [ ] **F-3 [live] + [structural] An app window never claims `main`, and a collapsed pair fails loudly.**
      Live: with Fredo in `main`, emit `companion-teleport {toWindow:'main', x, y}`; read presence in
      `main` and in `app-wireframe`. Structural: the `windowIdentity.test.ts` distinctness pin over the
      full vocabulary plus its forced-collapse control.
  - **Expected:** `main` claims it; `app-wireframe` does not; the pin is GREEN over the vocabulary and
    RED under the forced collapse, NAMING the collapsed identity.
  - **Control (FAIL):** the pre-change tree has `app-wireframe` claiming `toWindow:'main'`.
  - **Edge:** `labelFromSearch`'s `?view=` fallback is this round's CONTROL — byte-identical (G-514).

- [ ] **F-4 [live] The teleport choreography is byte-identical after the re-point.**
      Run the companion suite's F-6 (same-window out→hidden→in→idle), F-9 (Ctrl+right-click clamps on
      all four edges), F-10 (cross-window `main`↔terminal, one visible companion); read the console.
  - **Expected:** identical behaviour to their recorded PASS text; only the identity expression
    moves; console clean in both windows.
  - **Control (FAIL):** any timing/animation change, or a new field on `companion-teleport`.

## AC-3 — the recorded target binding

- [ ] **F-5 [live] The gesture writes a binding naming app AND window.**
      Ctrl+right-click inside `app-wireframe` → `requestTeleport` → `companion-teleport` → membership
      (`toWindow === readHostingWebviewId()`) → `companion_binding_teleport` → record →
      `companion-binding:changed` → `readCompanionBinding()`. Read TWO channels: the host record
      (`await window.__TAURI_INTERNALS__.invoke('companion_binding_get')` in `main`) and the DOM hook
      `data-companion-bound-hosting` in `app-wireframe`.
  - **Expected:** `{binding:{appId:'wireframe', hostingId:'app-wireframe'}}`; the hook carries
    `app-wireframe`; the badge reads `bound to Wireframe`.
  - **Control (FAIL):** an appId-only record leaves the hook ABSENT (D-3) and takes the partial refusal.
  - **Edge:** the raw `hostingId` must NEVER appear in visible text (`boundTargetCopy.ts:18-19`).

- [ ] **F-6 [live] The binding is readable outside the animation state and survives move / re-render / remount.**
      After F-5: (i) Ctrl+right-click at a DIFFERENT point inside `app-wireframe` — the shipped
      movement is Ctrl+right-click only (no drag handler exists, `FredoCompanion.tsx:269-297`), and the
      binding is re-recorded to the SAME app+window, so the value is IDENTICAL; (ii) open then close
      the composer; (iii) navigate the hosting window's route away and back, then reload that window.
      Re-read the host record in `main` and the hook after EACH step.
  - **Expected:** identical binding after every step, including after the reload (re-hydrated from the
    host through `companion_binding_get`).
  - **Control (FAIL):** a ref/state-backed binding reads `null` after (ii)/(iii); a destination-only
    value fails the `main` read.

- [ ] **F-7 [live] Only another successful teleport replaces the binding.**
      With the binding on `app-wireframe` and Fredo hosted there:
      **(a) the idle auto-return — MEASURED, never assumed (round-3 T-4 / plan P-6).** Take and
      RECORD three readings in the hosting window before any verdict on the auto-return:
      (i) **the configured timeout** — set Settings → Companion → idle timeout to `5` s, then READ IT
      BACK: `await window.__TAURI_INTERNALS__.invoke('get_setting', { key: 'Fredo_companion_idle_timeout' })`
      (`IDLE_TIMEOUT_SETTING_KEY`, `CompanionContext.tsx:36`; the value is user-configurable, clamped
      5…3600, and an unsaved key resolves to the 60 s default, `:37`). The number READ BACK — not a
      remembered 75 s — is what the wait below is derived from;
      (ii) **the gate flags, as their three observable proxies, in the SAME window** — `isHosting`:
      the away overlay is mounted in THIS window — `.fredo-companion-avatar` is present with
      `position: fixed` (`CompanionEntity.tsx:2838`), which is exactly `isAway && isInThisWindow`
      (`FredoCompanion.tsx:74`); `isInUse`: that wrapper's `data-state` reads `idle`, it carries no
      `data-streaming` mark and no Tic-Tac-Toe board is open (the entity's single writer is
      `setInUse(showTicTacToe || isStreaming || animState === 'talk' || replyProtected)`,
      `CompanionEntity.tsx:1080`); `isAutoReturning`: `data-state` is not a leave phase. The gate is
      `isVisible && isHosting && !isAutoHidden && !isAutoReturning && !isInUse`
      (`CompanionContext.tsx:643-647`). Record all three as read;
      (iii) **the literal idle step at the configured value + 15 s** — do NOT touch the window (no
      click, no key, no submit: every companion interaction re-arms the timer, `notifyInteraction`,
      `:496-503`), wait `configured + 15` seconds (20 s when (i) read back `5`), then read the avatar
      and the presence broadcast.
      **A broken auto-return may be declared ONLY from a COMPLETE reading** — all three gate proxies
      recorded AND a wait ≥ configured + 15 s. If the gate cannot be established, or the configured
      value could not be read back, record the readings and a **NAMED BLOCKER** for this leg: never a
      PASS and never a FAIL. The idle gate is teleport-agnostic (it reads no teleport state), so this
      leg is NOT folded into F-24 — F-24 reads the SUBMIT path, this row reads the timer.
      **(b)** open/close the composer, change presence, re-render; **(c)** Ctrl+right-click in
      `app-mission-monitor`; **(d)** restart with a GOVERNED Down/Up on the SAME data root
      (Orchestrator-authorised):
      `powershell -File .opencode/scripts/dev-env.ps1 -Action Down -EnvId <envId>` then
      `powershell -File .opencode/scripts/dev-env.ps1 -Action Up -Spec 3293 -EnvId <envId>`.
  - **Expected:** (a)+(b) unchanged (`{wireframe, app-wireframe}`) — and (a)'s evidence carries the
    three readings (the configured value, the three gate proxies, the wait actually elapsed);
    (c) `{mission-monitor, app-mission-monitor}`; (d) `{binding: null}` after the governed Down/Up
    (never persisted — a `grep` for a `SettingsStore`/`localStorage` binding key returning zero is
    CORROBORATION only, never a substitute for the restart reading).
  - **Named blocker (round-2 T-6):** if a governed Down/Up on the same data root is not authorised this
    round, record (d) as a NAMED BLOCKER — the structural no-persistence reading does not replace it.
  - **Control (FAIL):** a per-turn geometry re-derivation, a clear-on-auto-return, or a persisted
    binding (which would resurrect a dead one).

- [ ] **F-8 [live] A refused teleport is typed, observable, and leaves the previous binding intact.**
      With the binding on `app-wireframe` and Fredo in `main`: Ctrl+right-click in `main` on EMPTY
      space (no app frame at the landing point) → `targetNotAddressable`. Read the outcome, the reply
      SURFACE, and the host record before/after.
  - **Expected:** `{kind:'refused', reason:'targetNotAddressable'}`; the LITERAL
    `teleportRefusalReply('targetNotAddressable')` sentence (`boundTargetCopy.ts`, ST-2) on the reply
    SURFACE (`[data-testid="fredo-companion-surface"]`) — byte-distinct from `boundInstanceGoneReply`
    and `boundTargetPartialReply`, naming NO raw window label; the host record byte-identical; the
    badge still `bound to Wireframe`.
  - **Reading note (T-7):** read the reply SURFACE, not the polite region. The polite region is gated
    on `announceGenerationRef` (`CompanionEntity.tsx:2085-2086`), which only `ask()` sets
    (`:1815`) — so a PRE-SUBMIT refusal leaves the region empty BY DESIGN and it is not a reading for
    this row.
  - **Control (FAIL #3 of three):** a refusal path that CLEARS the binding.
  - **Edge:** `unknownWindow` / `windowClosed` / `windowMinimized` / `teleportInFlight` have no gesture in
    slice 1 — drive them on the product's own command surface from `main`
    (`invoke('companion_binding_teleport', {targetLabel:'no-such-window', appId:'wireframe', anchorX:0, anchorY:0})`)
    and require `{kind:'refused', reason:'unknownWindow'}` with the record unchanged, each raising that
    reason's OWN `teleportRefusalReply(reason)` sentence (the closed switch makes a missing arm a
    compile error; the per-reason character pins are ST-2's).

- [ ] **F-9 [live] A lost target CLEARS the binding and raises ONE notice naming the lost target.**
      With the binding on `app-wireframe` and Fredo back in `main` (the F-7(a) leg, or the
      binding-neutral `companion-teleport {toWindow:'main'}` lever F-12 documents when F-7(a) reads a
      broken auto-return — record which), close the `app-wireframe` window. Read the host record, the
      badge hook/text, the notice, then a further turn's receipt.
  - **Expected:** `{binding: null}`; hook ABSENT; badge removed in place (no animation, no error
    styling); ONE notice = the shipped `boundInstanceGoneReply(<displayName>)` naming NO raw label;
    the next turn grounds in no bound app. **If Fredo could not be returned to `main` by EITHER
    lever**, record F-9 as blocked on its precondition — never a PASS on a window-close read taken
    while Fredo was still hosted there.
  - **Control (FAIL #1 of three):** a build that KEEPS the dead binding.
  - **Control (FAIL #2 of three):** a build that silently re-binds to the FOCUSED window.

- [ ] **F-10 [seam] The per-webview mirror.**
      `companionBindingStore.test.ts` with an injected fixture: `hydrateCompanionBinding(next)` →
      `readCompanionBinding()`; `subscribeCompanionBinding(fn)` notifies per hydration;
      `hydrate(null)` clears; `resetCompanionBindingForTests()` empties. The fixture SUPPLIES what
      production supplies (the host event + the mount-time `companion_binding_get`).
  - **Expected:** all four green; the exported surface is exactly the four functions (no product write
    path); one notification per hydration.
  - **Control (FAIL):** a React-state-backed store (remount case) or a sampling store (subscription case).
  - **Edge:** a green here is never proof the event is wired — F-5/F-6 read the wire.

- [ ] **F-11 [structural] The serialized contract on BOTH sides.**
      Rust pin (run with the PER-MODULE filter `cargo test --lib companion_binding` — never a
      full-lib run; the base-red `llm_server::engine` pool makes a full run ~33 min): the pins at
      `applications/companion_binding/state.rs:546-632` — `companion_binding_get` → `{"binding":
      null}` (explicit null, not an absent key); `TeleportOutcome` for `bound` and EVERY refusal
      reason; `BindingLossReason`. Record the exit line. TS pin: the real wire shape fed into the
      narrowing function, every branch asserted (`pnpm --filter @fredo/ui exec vitest run
      src/shared/app-intelligibility/__tests__/companionBinding.test.ts`).
  - **Expected:** both pins green; closed refusal vocabulary, camelCase strings; the Rust filter's
    exit line is quoted.
  - **Control (FAIL):** an absent-key serializer passes a shape-only check — the present-case pin
    reddens it.

## AC-4 — turns grounded in the bound app

- [ ] **F-12 [live] The bound turn grounds in the bound app and outranks geometry.**
      Setup WITHOUT a gesture in `main` (round-2 T-2): Ctrl+right-click inside `app-wireframe` to bind
      `{wireframe, app-wireframe}` (F-5), then let the idle auto-return bring Fredo home to `main`
      (`FredoCompanion.tsx:244-261`). Do NOT teleport in `main` — a Ctrl+right-click over another
      frame there would REPLACE the binding with `{mission-monitor, main}`
      (`companion_binding/state.rs:226-245`, R-3.3) and destroy the state this row needs. Read the
      geometry default WITHOUT a gesture: the avatar's rendered rect centre plus every
      `[data-fredo-app-id]` frame in `main`, topmost containment (`resolveCompanionTargetApp`,
      `composerTarget.ts:83-101`). Then submit a turn with no mention and read
      `data-companion-grounded-app` and the turn's `companion.injection` span
      (`span_name='companion.injection'`, attribute `structuredLegSource`).
  - **Setup lever (round-3 T-4 fallout, disclosed):** the idle auto-return is the user-reachable way
    home, and F-7(a) is the row that MEASURES it. If F-7(a)'s complete reading establishes that the
    auto-return did not fire, place Fredo in `main` with the shipped, binding-neutral event instead —
    `tauri_ipc_emit_event` → `companion-teleport {toWindow:'main', x, y}` — which runs the same
    membership/arrival path but records NO binding (`recordTeleportBinding` is called only by the two
    gesture emitters, `CompanionEntity.tsx:1390` / `FredoCompanion.tsx:303`). Record which lever
    placed Fredo. This row's own subject is the TURN; the auto-return's verdict belongs to F-7(a)
    alone.
  - **Expected:** the hook reads `wireframe` (not the geometry default); the span carries
    `structuredLegSource='snapshot'` AND `boundHostingId='app-wireframe'` (the binding's own
    `hostingId`, round-3 T-5 / plan P-5 — read it with the same projection as the leg:
    `SELECT span_id, attributes_json FROM telemetry_spans WHERE span_name = 'companion.injection'
    ORDER BY start_time_ns DESC LIMIT 1` through the `telemetry-query` skill, then project
    `attributes_json -> structuredLegSource` and `attributes_json -> boundHostingId`).
  - **The unbound half of the two-sided contract (round-3 T-5):** take ONE further turn in a state where
    `companion_binding_get` reads `{binding: null}` — the F-24 state (a window that never held a
    binding) or the state right after F-9's loss — and read its span. `boundHostingId` must be
    PRESENT and equal to the empty string `""`: never the previously bound label, never an absent
    key (the field is emitted unconditionally, `injection.ts:359-362`, and the Rust pin asserts the
    present-empty wire value, `applications/llm_server/injection.rs:386`). **A bound reading without
    its empty reading is *not yet shown to discriminate*** — a build that hard-codes one value
    satisfies the bound half alone. The developer's two-sided unit pin (`injection.test.ts`) is
    corroboration, never a substitute for the wire reading.
  - **Control (FAIL):** a build that keeps the geometry path reads the geometry default. When the
    geometry default is NON-NULL it must be ≠ `wireframe` — that inequality is the discriminating
    reading; when it is `null` (no in-document frame under the avatar in `main`) the control is
    "a geometry-path build leaves the receipt ABSENT".
  - **Edge:** both legs required — the hook is the receipt, the span is the leg, and the span is read
    BOTH ways (bound → the binding's `hostingId`; unbound → `""`).

- [ ] **F-13 [live] A→B changes the grounded app (anti-no-op).**
      Bind A (Ctrl+right-click inside `app-wireframe`) → idle auto-return to `main` → submit turn 1 →
      bind B (Ctrl+right-click inside `app-mission-monitor`) → auto-return → submit turn 2. Read the
      hook after each settle in `main`.
  - **Expected:** turn 1 `wireframe`, turn 2 `mission-monitor` — the CHANGE, never the presence.
  - **Control (FAIL):** a build where the teleport animates but the turn target does not change reads
    `wireframe` twice.

- [ ] **F-14 [live] An explicit mention wins for THAT turn only.**
      With the binding on `app-wireframe` and Fredo in `main`: submit
      `how is Mission Monitor doing?`; read the receipt, the host record, the badge; then submit a
      no-mention turn.
  - **Expected:** mention turn `mission-monitor`; host record UNCHANGED; badge still `bound to
    Wireframe`; the next turn `wireframe` again.
  - **Control (FAIL):** a one-off mention that MUTATES the binding.

- [ ] **F-15 [live] The receipt lifecycle and the divergence announcement.**
      Read `data-companion-grounded-app` at send, mid-stream and after settle; read the single polite
      region's text for the settled turn.
  - **Expected:** ABSENT at send; the turn's own appId at settle; the divergence sentence fires ONLY
    when the settled receipt differs from the submit-time addressee (silent in the F-12/F-13 states).
  - **Control (FAIL):** a stale previous-turn appId during a new stream; a per-turn divergence
    sentence on every bound turn.

- [ ] **F-16 [live] The chip and the turn name the SAME app under the ONE precedence (UI/UX D-1).**
      In the F-12 state read the composer target chip's text AND the settled receipt's appId in the
      same turn; repeat with a PARTIAL binding and with NO binding.
  - **Expected:** whole binding → chip `for Wireframe` + receipt `wireframe`; no binding → both name
    the geometry app; partial → both take the same branch. The two cells agree in every branch.
  - **Control (FAIL):** two precedence functions → chip `for Mission Monitor` while the receipt reads
    `wireframe`.

- [ ] **F-17 [live] The installed half: an installed app is a valid bound target and the turn grounds in it.**
      The fixture is a GENERATED artefact (round-2 T-5) — run these steps IN ORDER, and a step that
      cannot run is a NAMED BLOCKER for that step. **The submitting window for the primary leg is
      `main`.**
      `installed-<id>` is NEVER a submitting window: its document is the external `fredoapp` origin
      with no host bundle (`installed_apps/window.rs:66-71`), so no gesture and no composer exists
      there.
      (1) generate — `node .opencode/tests/installable-apps/fixtures/build-behaviour-fixtures.mjs`
      (default out `.opencode/tmp/3147/fixtures/behaviour`, gitignored);
      (2) read the fixture's `id` and archive path from
      `.opencode/tests/installable-apps/fixtures/behaviour-fixtures.expected.json` (pick the
      `qa3147-lazy-trace` entry);
      (3) **install through the SHIPPED install path, from `main`** —
      `await invoke('installed_app_install', { archivePath })`. This is the SAME command the settings
      pane's install button calls (`installPackage()` → `installed_app_install`,
      `shared/installed-apps/client.ts:140-149`); the button itself passes NO path — it opens a NATIVE
      file picker (`client.ts:137-139`) — and a native picker has no tester verb, so the row invokes
      the pane's own command with the path the pane would have picked. **This writes the HOST
      registry only** (`<app_data_dir>/installed-apps/<id>/`);
      (4) **the product's own per-webview store write, in the submitting window** — open the Settings
      app in `main` (default `same-window` presentation, `isMultiWindow = false`,
      `SettingsFeature.tsx:26`, `appPresentationStore.ts:46,122-125`), then its `Fredo Setup` nav item
      (`SettingsSurface.tsx:173`), which mounts `InstalledAppsSettings` and runs
      `refreshInstalledApps()` (`InstalledAppsSettings.tsx:554`). Confirm the pane lists the app —
      `[data-testid="installed-apps-pane"]` plus `[data-testid="installed-apps-entry"][data-app-id="<id>"]`
      (`InstalledAppsSettings.tsx:411`) — that row IS the receipt that `main`'s mirror is populated —
      then close Settings.
      *If this env's persisted presentation opens Settings in a separate `app-settings` window, that
      pane's refresh lands in THAT webview and does not populate `main`: engage the launcher in `main`
      instead (`LauncherInstalledAppsSection.tsx:115` → `refreshInstalledApps()`), the other shipped
      per-webview refresh surface, and record which lever was used.*
      **Why the store write is part of the setup, not polish:** the installed registry is a
      MODULE-SCOPED, PER-WEBVIEW snapshot (`shared/installed-apps/store.ts:45`) and it is written by
      exactly two functions — `refreshInstalledApps()` (`store.ts:127-141`; callers
      `InstalledAppsSettings.tsx:554`, `LauncherInstalledAppsSection.tsx:115`, and the product fix's
      binding-hydration refresh `FredoCompanion.tsx:211/222`) and `recordInstalledApp()`
      (`store.ts:150-152`; callers `InstalledAppsSettings.tsx:565/589`). Step (3) writes the host
      registry and NO webview mirror, so without step (4) the submitting window's
      `getInstalledApps()` is still empty → `resolveAppDescription` → `locateAppDescriptionSource`
      returns null → `{kind:'noDescription'}` → the bound turn refuses `unknownApp`
      (`screenContext.ts:408-411`) and the badge/chip fall back to the RAW id. A green F-17 without
      step (4) is a green on a configuration no user can reach;
      (5) open — `await invoke('installed_app_open', { appId })` → the window `installed-<id>`
      (`installed_apps/window.rs:115-117`);
      (6) **bind from `main` through the COMMAND SURFACE** —
      `await invoke('companion_binding_teleport', { targetLabel:'installed-<id>', appId:'<id>',
      anchorX, anchorY })`. No gesture can originate inside an installed window, so this command IS
      the step-2b surface for an installed destination (the shipped `companion-teleport` listener never
      runs in that document). Expect `{kind:'bound', binding:{appId:'<id>',
      hostingId:'installed-<id>'}}`;
      (7) **turn** — in `main`, submit a turn with no mention and read the receipt, the badge and the
      span.
  - **Expected:** `readCompanionAppRefs()` includes the installed registry; the host record and hook
    read `installed-<id>`; badge text `bound to <displayName>`, never the raw label; receipt = the
    installed id; span `structuredLegSource='snapshot'` (via `readInstalledAppSnapshot` → the gather's
    installed leg → the beacon) **AND** `boundHostingId='installed-<id>'` (the binding's own
    `hostingId`, round-3 T-5 / P-5 — the same two-key projection as F-12, read through the
    `telemetry-query` skill).
  - **Control (FAIL):** a build that exempts installed apps reads `outline-projection` or a typed
    unavailable reason.
  - **The cross-window leg — the product fix's LIVE control (round-3 T-2 / plan P-4).** The binding
    mirror hydrates in EVERY bundle window (`FredoCompanion.tsx:192-258`), but the installed registry
    is per-webview, so a window that never installed anything must still resolve the bound app's
    display name. Procedure: open `app-wireframe` BEFORE step (6) and record
    `invoke('companion_binding_get')` → `{binding: null}` in it (this excludes the mount-seed path, so
    the hydration below can only have come from the event); then bind from `main` (step 6) — the
    `companion-binding:changed` event hydrates `app-wireframe`'s mirror and the product's refresh fires
    THERE (`FredoCompanion.tsx:222`); then move Fredo into `app-wireframe` WITHOUT a binding-writing
    gesture — emit the shipped event
    (`tauri_ipc_emit_event` → `companion-teleport {toWindow:'app-wireframe', x, y}`); the listener's
    membership path records NO binding (`recordTeleportBinding` is called only by the two gesture
    emitters, `CompanionEntity.tsx:1390` and `FredoCompanion.tsx:303`), so the binding stays
    `installed-<id>`. Submit the turn from `app-wireframe` and read the badge + the grounded receipt.
    **Expected:** badge `bound to <displayName>` (never the raw `installed-<id>`), receipt = the
    installed id. **Control (FAIL):** the pre-fix build — that window's store is empty, so the badge
    renders the raw id and the turn refuses `unknownApp` (`appNoDescriptionReply`,
    `CompanionEntity.tsx:2400`). A green primary leg alone is a green on the one window that did
    the setup; it does not show the product fix.
  - **Edge:** NO gesture originates inside the installed window (no host bundle there) — the command
    surface invoked from `main` IS the step-2b surface. No `tauri_webview_*` call against the
    installed window (R-32 preserved).

## Pinned design + a11y

- [ ] **F-18 [pin] PIN-BOUND-SCOPE — Bound-Scope Badge, on the rendered chip and receipt.**
      With a whole binding to Wireframe, read in the hosting window: the badge text, its computed
      style, its DOM hook, and the composer card's height with and without the badge.
  - **Expected:** `bound to Wireframe` (the new bound prefix, distinct from the chip's `for `);
    `bg=accent.tint`, `border=1px solid accent.border`, `color=fg.default`, radius 4px, font-size
    11px, line-height 24px, height 24px, max-width 45%, flex-shrink 0, no animation/transition;
    `data-companion-bound-hosting` present; order chip → badge → region control; card height
    UNCHANGED vs unbound.
  - **fails if:** the badge renders the target chip's neutral pair (`bg.subtle` + `fg.muted`) or any
    Chakra default radius/shadow/font stack, or the row grows a second line, or the card height
    changes when the badge appears.

- [ ] **F-19 [live] A11Y-FOCUS** — the badge takes NO tab stop and the shipped tab sequence is
      unchanged (region toggle → textarea → Send → Close → Undo) in BOTH theme presets; every
      focusable composer control still shows a visible focus ring in light AND dark.
  - **Fails if:** the badge enters the tab sequence, or a focusable control shows no ring in a preset.

- [ ] **F-20 [live] A11Y-REDUCED-MOTION** — with the `reduce` preference in force (loaded CSSOM +
      `matchMedia('(prefers-reduced-motion: reduce)').matches`), no `animation`/`transition` runs on
      the badge or the receipt surface; the run reads identically to the normal one.
  - **Fails if:** motion still runs under reduce AND the owning sub-task carries no unit pin.
  - **Edge:** the live preference FLIP is undrivable (no media-emulation lever) — judge the loaded CSSOM.

- [ ] **F-21 [live] A11Y-TARGET-SIZE** — the badge is NOT a hit target and must not be judged as one;
      every INTERACTIVE control in the row (region toggle, region clear, Send, Close, Undo) measures
      ≥ 24×24 CSS px.
  - **Fails if:** an interactive control measures < 24×24, or the badge is made actionable without the
    24 px control treatment.

## Contract + retirement

- [ ] **F-22 [structural] Three-place command lockstep (TWO binding commands) + `clear` ABSENT + installed-tier ACL unchanged.**
      Census `runtime/command_manifest.rs`, `lib.rs` `generate_handler![]`,
      `permissions/app/default.toml` and `capabilities/installed-app-commands.json` at the tested tip.
      The registered binding commands are exactly **`companion_binding_get`** and
      **`companion_binding_teleport`**. **`companion_binding_clear` must be ABSENT** from all three
      places — the clear is HOST-INTERNAL (`companion_binding/commands.rs:86-121`,
      `permissions/app/default.toml:151` "There is no `clear` grant").
  - **Expected:** `companion_binding_get` + `companion_binding_teleport` appear in all three places;
    `companion_binding_clear` appears in NONE of them; `installed-app-commands.json` byte-identical;
    no binding command granted to installed windows.
  - **Guard exit line (T-8):** run `cargo test --lib command_manifest` and record its exit line (this
    is the `every_registered_command_is_granted_to_the_built_in_windows` guard — per-module filter,
    never a full-lib run).
  - **Instrument:** the ripgrep `grep` tool or `git grep` over the named files — the row records the
    count and that the search COMPLETED (never a scratch PowerShell `Get-ChildItem -Recurse`).
  - **Control (FAIL):** a registered command without its grant reddens the guard BY NAME; a
    `companion_binding_clear` entry in any of the three places is a FAIL on its own.

- [ ] **F-23 [structural] The durable suite carries no surviving claim about the retired subject.**
      Re-execute the two searches recorded in the plan's QA section (the retired SYMBOL and the retired
      VALUE's derivation form) over `.opencode/tests`, plus a planted-occurrence control. **Instrument:**
      the ripgrep `grep` tool or `git grep` (never a scratch PowerShell `Get-ChildItem -Recurse`); the
      row records the exact command, its count and that it COMPLETED.
  - **Expected:** ZERO hits asserting the two-value derivation as a LIVE property. The measured
    surviving set is exactly TWO hits, each dispositioned: F-1's pre-change control sentence (which
    names the defect world) and `app-intelligibility/regression.md` R-20's quoted superseded value
    inside the row that asserts its absence. The planted occurrence matches. The set is re-executed
    at the tested tip (G-550) — a third hit is a suite defect, not a new PASS.
  - **Control (FAIL):** a suite still asserting byte-identity of the retired symbol; an APPENDED note
    beside the falsified sentence (a re-cut is a rewrite — G-555).

## Round-2 additions (bounded submit path + the bound screenshot leg)

- [ ] **F-24 [live] The UNBOUND submit path DISPATCHES and settles — the row the false "byte-identical" invariant should have carried.**
      In a window that renders an app IN-DOCUMENT (e.g. `app-wireframe`, whose document carries
      `[data-fredo-app-id="wireframe"]`) with NO binding (`companion_binding_get` →
      `{binding: null}`; `data-companion-bound-hosting` absent), open the composer, type a short
      prompt, and Send (`[data-testid="fredo-companion-composer-submit"]`). Read the console for
      `[companion] runGeneration called` (emitted at `CompanionEntity.tsx:1377` the moment `ask()` is
      reached) and wait for the reply surface (`[data-testid="fredo-companion-surface"]`) to settle.
  - **Expected:** the console shows `[companion] runGeneration called` and the turn SETTLES with a
    reply — the unbound path is not parked before `ask()`.
  - **Control (FAIL):** the round-1 world — the submit parks on the capture await, the input clears,
    the reply surface stays EMPTY, and no `runGeneration` line appears. **A build where the unbound
    path hangs before dispatch reddens this row.**
  - **Corroboration (never a substitute):** `CompanionEntity.submitResilience.test.tsx` → "control 1:
    a companion_binding_get that NEVER resolves cannot park the turn — it still dispatches".
  - **Evidence class:** `live` — the user action is the composer Send; the chain is
    `handleComposerSubmit` → `buildTurnScreenContext` → `captureTargetRegion` → `ask` →
    `runGeneration`.

- [ ] **F-25 [structural] `hosting_screen_rect` is registered in the three places, read-only, and the installed tier is unchanged.**
      Census `runtime/command_manifest.rs`, `lib.rs` `generate_handler![]`,
      `permissions/app/default.toml` for `hosting_screen_rect`; read
      `applications/screenshot/target.rs` for the read-only contract (a live-window read via
      `get_webview_window` → `inner_position` + `inner_size`; NO window build, focus or mutation);
      confirm `capabilities/installed-app-commands.json` is byte-identical. Run
      `cargo test --lib screenshot` and record its exit line (T-8).
  - **Expected:** `hosting_screen_rect` appears in all three places; the Rust read is read-only; the
    installed tier gains nothing; the module pin is GREEN with its exit line quoted.
  - **Control (FAIL):** a registered command without its grant reddens
    `every_registered_command_is_granted_to_the_built_in_windows` BY NAME.
  - **Instrument:** ripgrep `grep` / `git grep` over the named files — the row records the count and
    that the search COMPLETED.

- [ ] **F-26 [seam] A screen-read/capture FAULT on the submit path is ONE typed sentence — never a silent death.**
      Drive the shipped component control
      `CompanionEntity.submitResilience.test.tsx` → "control 4: a THROW in the screen-context path
      surfaces ONE typed sentence + a log, never silence"
      (`pnpm --filter @fredo/ui exec vitest run
      src/shared/components/companion/__tests__/CompanionEntity.submitResilience.test.tsx`).
      Production supplies the seam: `handleComposerSubmit`'s `.catch` (`CompanionEntity.tsx:2353`) →
      `surfaceReadFault` (`:2259-2264`).
  - **Expected:** exactly ONE sentence on the reply SURFACE (`[data-testid="fredo-companion-surface"]`)
    = the LITERAL `screenReadFaultReply(<app display name>)` (`boundTargetCopy.ts:141-143`):
    `I couldn't finish reading <App>'s screen, so I haven't sent that. Ask me again in a moment.`;
    a `console.error` carrying `[companion] screen-context turn failed before dispatch`;
    `data-companion-grounded-app` ABSENT.
  - **Control (FAIL):** the round-1 silent death — input cleared, reply surface EMPTY, no span.
  - **Edge:** the sentence is byte-DISTINCT from `boundInstanceGoneReply`,
    `boundTargetPartialReply`, `teleportRefusalReply` and the `beaconUnavailable` sentence
    ("I can't read … right now") — one fault, one sentence (G-505).
  - **Live leg is a NAMED BLOCKER:** the shipped command surface has no fault-injection lever (a
    capture/read rejection cannot be induced from the tester's verbs), so the executed leg is the
    component control; do not improvise a host fault.

- [ ] **F-27 [seam] The submit path SETTLES when a host seam never resolves or rejects — never a hang.**
      Run the bounded-await controls:
      `pnpm --filter @fredo/ui exec vitest run
      src/shared/app-intelligibility/__tests__/captureTarget.test.ts
      src/shared/components/companion/__tests__/CompanionEntity.submitResilience.test.tsx`
  - **Expected:** all green, each control named with its outcome —
    (a) "a capture seam that NEVER settles is bounded to null — the submit path cannot park";
    (b) "a capture seam that REJECTS settles as null with the fault logged — never a throw";
    (c) "a never-settling HOST geometry read is bounded too (installed + bound built-in)";
    (d) "control 1: a companion_binding_get that NEVER resolves cannot park the turn — it still dispatches";
    (e) "control 2: a capture seam that NEVER resolves settles with the typed sentence at the bound";
    (f) "control 3: a capture seam that REJECTS settles with the SAME typed sentence, no unhandled rejection".
  - **Control (FAIL):** a build that parks on an unbounded await (no fake-timer settle) reddens (a) or
    (e); a build that lets a rejection escape reddens (b)/(c)/(f). A green suite missing (a)/(e) is
    *not yet shown to discriminate* (G-520), never a PASS.
