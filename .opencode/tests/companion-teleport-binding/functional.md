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
>
> **#3465 re-cut (authored at planning tip `4eaabe55`; QA Plan rows Q-1…Q-9, Q-27).** Spec #3465
> changes three observables this suite reads:
> 1. **`main` is not a teleport destination.** A `companion-teleport {toWindow:'main', x, y}`
>    event is INERT (every window's listener early-returns before teleport/markAway/presence) and
>    the host command `companion_binding_teleport {targetLabel:'main', …}` returns
>    `{kind:'refused', reason:'homeDestination'}` (binding byte-identical). The old
>    "return Fredo to `main` by `companion-teleport {toWindow:'main'}`" setup lever used by
>    **F-12** / **F-175** is therefore RETIRED: rows that need Fredo home drive the user-reachable
>    **idle auto-return** path (F-7(a) measures it: configured timeout + 15 s idle) or start from a
>    state where Fredo is home. The old gesture leg "Ctrl+right-click on empty space in `main` ⇒
>    `targetNotAddressable`" (**F-8**) is INERT too — the `targetNotAddressable` arm is re-pointed to
>    the command surface.
> 2. **The teleported composer has no context row.** The target chip, the `bound to` badge and the
>    region toggle/badge/clear — and the badge's `data-companion-bound-hosting` DOM hook — are
>    REMOVED from the composer (Q-6…Q-9). The binding's observables are the HOST record
>    (`companion_binding_get`) plus the production `companion-binding:changed` broadcast and the
>    turn's grounded receipt (`data-companion-grounded-app` / `companion.injection` span
>    `boundHostingId`); no row may require a badge text or the retired hook.
> 3. **The overlay avatar is 80×80 at 1:1** (`AVATAR_SEAT.overlay`, `FREDO_AVATAR_ASPECT_SQUARE`),
>    and `TELEPORT_OUT_MS`/`TELEPORT_IN_MS` = 800 ms (+50 ms settle preserved).
> The contracts below are REWRITTEN (G-555 — a re-cut is a rewrite, never an annotation beside a
> sentence a reader follows); historical PASS text is kept as the record of its round.

## AC-1 — window identity

- [ ] **F-1 [live] Every window kind reports its own host label, and no two windows claim one destination.**
      Open `main` + the Terminal window (`invoke('open_terminal_window')`; its host label is
      `terminal`, `applications/terminal/commands.rs:28`) + `app-wireframe` + `app-mission-monitor`. In
      each window read the minted label (`tauri_webview_execute_js` →
      `window.__TAURI_INTERNALS__.metadata.currentWebview.label`) and compare with
      `tauri_manage_window(action="list")`. Then emit `companion-teleport {toWindow:'<that label>', x, y}`
      from `main` (`tauri_ipc_emit_event`) and read WHICH window claims it. Do this for the three
      ALLOWED application-window labels (`terminal`, `app-wireframe`, `app-mission-monitor`) AND for
      `main` (#3465 — home is not a destination).
  - **Expected:** four DISTINCT identities, each EQUAL to the host-minted label (two channels); the
    teleport emitted with an ALLOWED application-window label is claimed by THAT window only; every
    other window stays hidden and console-clean; the `toWindow:'main'` emit is claimed by NO window
    (the home-inert leg, F-28 — Fredo stays at the home seat, no away mount).
  - **Control (FAIL):** on the pre-change tree the membership is `toWindow === MY_WINDOW`, so
    `app-wireframe` derives `'main'` and claims a `toWindow:'main'` teleport — two claimants → RED;
    and pre-#3465 `main` itself claims a `toWindow:'main'` emit. Reading the identity alone is NOT
    the discriminator (`readHostingWebviewId()` is already shipped and correct); the CLAIM is the
    failable leg. Non-vacuity: at least one ALLOWED-window claim must be observed — if no emit is
    claimed the listener is globally dead and the home-inert reading means nothing.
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

- [ ] **F-3 [live] + [structural] Home is claimable by NO window (#3465 inversion), and a collapsed identity fails loudly.**
      Live: with Fredo at home in `main`, emit `companion-teleport {toWindow:'main', x, y}`; read
      presence / the home seat rect in `main` AND the DOM presence in `app-wireframe`, plus the
      pre-installed `companion-teleport` listener arrays. Structural: the `windowIdentity.test.ts`
      distinctness pin over the full vocabulary plus its forced-collapse control, and ST-1's
      `isTeleportDestinationLabel` mirror pin.
  - **Expected:** NEITHER window claims the `toWindow:'main'` emit — `main`'s seat rect is unchanged
    (Fredo stays home, no teleport-out, no away/overlay state), `app-wireframe` stays empty, no
    presence change; the pin is GREEN over the vocabulary and RED under the forced collapse, NAMING
    the collapsed identity; the destination predicate pin reads `false` for `main`,
    `companion-overlay`, `''` and `true` for `terminal` / `doom` / `app-<id>` / `installed-<id>`.
  - **Control (FAIL):** the pre-change tree has `main` claiming `toWindow:'main'` (and pre-#3293
    `app-wireframe` claiming it). Non-vacuity close: an emit to an ALLOWED label (F-30) IS claimed.
  - **Edge:** `labelFromSearch`'s `?view=` fallback is the CONTROL — byte-identical (G-514).

- [ ] **F-4 [live] The teleport choreography SHAPE is preserved after the re-point (#3465 re-cut).**
      Run the companion suite's F-6 (same-window out→hidden→in→idle — durations are re-derived from
      400 to 800 ms by #3465; the SEQUENCE and the +50 ms settle are the invariant), F-9 (an
      ALLOWED-window teleport clamps on all four edges; the `main` gesture is inert), F-10
      (cross-window teleport between allowed windows, one visible companion); read the console.
  - **Expected:** the sequence/gate/settle SHAPE and the single-companion invariant match their
    recorded PASS text; the only movements are the identity expression (#3293) and the duration
    constants (#3465); console clean in both windows.
  - **Control (FAIL):** a new field on `companion-teleport`, a changed state sequence/settle gap, or
    two visible companions. (The pre-#3465 "any timing/animation change" clause is retired: the
    durations ARE the change this spec ships.)

## AC-3 — the recorded target binding

- [ ] **F-5 [live] The gesture writes a binding naming app AND window.**
      Ctrl+right-click inside `app-wireframe` (an ALLOWED destination — its own host label) →
      `requestTeleport` → `companion-teleport` → membership (`toWindow === this window's label`) →
      `companion_binding_teleport` → record → `companion-binding:changed` → the per-webview mirror.
      Read TWO channels: the host record
      (`await window.__TAURI_INTERNALS__.invoke('companion_binding_get')` in `main`) and a
      PRE-INSTALLED `__TAURI__.event.listen('companion-binding:changed', …)` array in `app-wireframe`
      (installed BEFORE the gesture; record the installed count). The badge's
      `data-companion-bound-hosting` hook and the `bound to <app>` text are RETIRED by #3465 — do not
      look for them (the composer is clean, Q-6/Q-9).
  - **Expected:** `{binding:{appId:'wireframe', hostingId:'app-wireframe'}}` in `main`; the
    `companion-binding:changed` payload heard in `app-wireframe` carries the same `{appId, hostingId}`
    with `reason:'teleported'`; the composer renders no target/bound text.
  - **Control (FAIL):** an appId-only record leaves `hostingId` absent from the host record and takes
    the partial refusal; a build whose mirror never hydrates records no broadcast entry.
  - **Edge:** the raw `hostingId` must NEVER appear in visible text (`boundTargetCopy.ts:18-19`) — on
    this tree the composer renders none at all (Q-9).

- [ ] **F-6 [live] The binding is readable outside the animation state and survives move / re-render / remount.**
      After F-5: (i) Ctrl+right-click at a DIFFERENT point inside `app-wireframe` — the shipped
      movement is Ctrl+right-click only (no drag handler exists, `FredoCompanion.tsx:269-297`), and the
      binding is re-recorded to the SAME app+window, so the value is IDENTICAL; (ii) open then close
      the composer; (iii) navigate the hosting window's route away and back, then reload that window.
      Re-read the host record in `main` after EACH step (and the pre-installed
      `companion-binding:changed` listener / the turn's grounded receipt after the reload — the
      retired badge hook does not exist; #3465).
  - **Expected:** identical binding after every step, including after the reload (re-hydrated from the
    host through `companion_binding_get`); the composer renders no target/bound text (Q-6/Q-9).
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

- [ ] **F-8 [live] + [seam] A refused teleport is typed and leaves the previous binding intact; the home destination is its own reason (#3465 re-cut).**
      With the binding on `app-wireframe` and Fredo back in `main` (the F-7(a) idle auto-return path —
      the old `companion-teleport {toWindow:'main'}` lever is RETIRED by #3465, F-28), read the host
      record. Drive the refusals on the product's own COMMAND surface from `main`
      (`invoke('companion_binding_teleport', {targetLabel:<label>, appId:<appId>, anchorX:0, anchorY:0})`):
      (a) `targetLabel:'main'` → `{kind:'refused', reason:'homeDestination'}` (ST-1, the wire value);
      (b) `targetLabel:'no-such-window'` → `unknownWindow`; (c) a known window kind with no live window
      (e.g. `terminal` when the terminal is closed) → `windowClosed`; (d) the `windowMinimized` arm
      if a live minimized target can be driven — record the minimized fact, otherwise record it
      UNVERIFIED-by-method, never PASS; (e) `targetNotAddressable` via a LIVE non-destination window
      label with an empty `appId` — a known non-destination label such as `app-` (`is_known_window_label`
      true, `app_id_for_label` `None`; the same `TargetNotAddressable` arm — RE-CUT by Spec #3563: the
      retired `companion-overlay` window no longer exists to be a live fixture) — record the exact
      label/state used. (The old
      "Ctrl+right-click on empty space in `main` ⇒ `targetNotAddressable`" leg is INERT now: home is
      not a teleport destination; do not use it.) `homeDestination` must win over every other arm
      when the label is `main`.
      Re-read the host record after EACH call.
  - **Expected:** each call returns `{kind:'refused', reason:<expected>}`; `homeDestination` is the
    LITERAL wire value on BOTH sides (Rust outcome-serialization pin + TS `TeleportRefusalReason`
    member); the host record is byte-identical before/after every refusal (the previous
    `{wireframe, app-wireframe}` binding survives); each reason's OWN
    `teleportRefusalReply(reason)` sentence is pinned in the CLOSED switch (`companionBinding.test.ts`
    — one distinct sentence per reason, byte-distinct from every neighbour and from
    `boundInstanceGoneReply` / `boundTargetPartialReply` / `screenReadFaultReply` /
    `beaconUnavailable`, naming NO raw window label); the `homeDestination` sentence says only that
    Fredo teleports to other apps / cannot teleport home and that the previous binding is unchanged.
  - **Reading note (T-7, re-cut by #3465):** the composer's bound badge and its hook are RETIRED, so
    the "badge still `bound to Wireframe`" clause is deleted. The gesture's reply-SURFACE notice is
    still reachable for the shipped `teleportInFlight` sentence (a submit during an in-flight
    teleport: `CompanionEntity.tsx:1933`, pinned in `CompanionEntity.submitResilience.test.tsx`); a
    `homeDestination` refusal from a GESTURE cannot occur because the emitter is inert before any
    record call (F-28) — read it on the command surface and its sentence in the closed-switch pin,
    never from a gesture.
  - **Control (FAIL #3 of three):** a refusal path that CLEARS the binding; a `targetLabel:'main'`
    call that binds (pre-change: `{hostingId:'main'}`) or returns a different reason.

- [ ] **F-9 [live] A lost target CLEARS the binding and raises ONE notice naming the lost target.**
      With the binding on `app-wireframe` and Fredo back in `main` (the F-7(a) idle auto-return path
      — the old `companion-teleport {toWindow:'main'}` lever is RETIRED by #3465; record the
      configured idle value and the wait), close the `app-wireframe` window. Read the host record,
      the notice, then a further turn's receipt.
  - **Expected:** `{binding: null}`; the composer renders no badge/bound text (retired, #3465) and no
    raw label; ONE notice = the shipped `boundInstanceGoneReply(<displayName>)` naming NO raw label;
    the next turn grounds in no bound app. **If Fredo could not be returned to `main` by the
    auto-return**, record F-9 as blocked on its precondition — never a PASS on a window-close read
    taken while Fredo was still hosted there.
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
  - **Setup lever (#3465 re-cut):** the idle auto-return is the ONLY user-reachable way home, and
    F-7(a) is the row that MEASURES it. The former binding-neutral
    `companion-teleport {toWindow:'main', x, y}` lever is RETIRED — `main` is not a teleport
    destination, so that event is INERT (F-28 / Q-2) and cannot place Fredo home. If F-7(a)'s
    complete reading establishes that the auto-return did not fire, record F-12 BLOCKED on its
    precondition (never drive a home teleport). Record the configured idle value and the wait
    actually elapsed. This row's own subject is the TURN; the auto-return's verdict belongs to
    F-7(a) alone.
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
  - **Expected:** mention turn `mission-monitor`; host record UNCHANGED
    (`{appId:'wireframe', hostingId:'app-wireframe'}`); the composer renders no target/bound text
    (the chip/badge are retired by #3465 — Q-6/Q-9); the next turn `wireframe` again.
  - **Control (FAIL):** a one-off mention that MUTATES the binding.

- [ ] **F-15 [live] The receipt lifecycle and the divergence announcement.**
      Read `data-companion-grounded-app` at send, mid-stream and after settle; read the single polite
      region's text for the settled turn.
  - **Expected:** ABSENT at send; the turn's own appId at settle; the divergence sentence fires ONLY
    when the settled receipt differs from the submit-time addressee (silent in the F-12/F-13 states).
  - **Control (FAIL):** a stale previous-turn appId during a new stream; a per-turn divergence
    sentence on every bound turn.

- [ ] **F-16 [live] The turn names the SAME app under the ONE precedence; the teleported composer renders no chip (#3465 re-cut).**
      In the F-12 state submit a no-mention turn and read the settled receipt's appId
      (`data-companion-grounded-app`) and the turn's `companion.injection` span; read the composer's
      rendered text for any target/claim. Repeat with a PARTIAL binding and with NO binding.
  - **Expected:** whole binding → receipt `wireframe`; no binding → the geometry app; partial → the
    same branch `resolveComposerAddressee` selects; in EVERY branch the composer renders NO target
    chip and no `for <App>`/`bound to <App>` text (the chip and badge are retired by #3465 —
    Q-6/Q-9). The former chip-vs-receipt pair is re-cut to the receipt + the composer's absence
    because the chip element no longer exists.
  - **Control (FAIL):** two precedence functions → the receipt reads `mission-monitor` while the
    resolved addressee names `wireframe`; a resurrected chip/bound text in the composer reddens the
    absence clause.

- [ ] **F-17 [live] The installed half: an installed app is a valid bound target and the turn grounds in it.**
      The fixture is a GENERATED artefact (round-2 T-5) — run these steps IN ORDER, and a step that
      cannot run is a NAMED BLOCKER for that step. **The submitting window for the primary leg is
      `main`.**
      `installed-<id>` is NEVER a submitting window: its document is the external `fredoapp` origin
      with no host bundle (`installed_apps/window.rs:66-71`), so no gesture and no composer exists
      there.
      (1) generate — `pnpm exec node .opencode/tests/installable-apps/fixtures/build-behaviour-fixtures.mjs` (or the committed wrapper `powershell -File .opencode/tests/installable-apps/fixtures/build-behaviour-fixtures.ps1`)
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
      `SettingsFeature.tsx:26`, `appPresentationStore.ts:46,122-125`), then its `Third-party
      apps` nav item (`settings-nav-installed-apps` — the former `Fredo Setup` nav item is
      retired by #3468), which mounts `InstalledAppsSettings` and runs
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
  - **Expected:** `readCompanionAppRefs()` includes the installed registry; the host record reads
    `{appId:'<id>', hostingId:'installed-<id>'}`; the composer renders NO badge (retired by #3465)
    and the raw `installed-<id>` label never appears in visible text (the display-name resolution is
    observed on the loss notice — `boundInstanceGoneReply(<displayName>)`, F-9); receipt = the
    installed id; span `structuredLegSource='snapshot'` (via `readInstalledAppSnapshot` → the
    gather's installed leg → the beacon) **AND** `boundHostingId='installed-<id>'` (the binding's own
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
    `installed-<id>`. Submit the turn from `app-wireframe` and read the grounded receipt and the
    composer's rendered text (no badge exists — retired by #3465; the raw label must not appear).
    **Expected:** receipt = the installed id and the span's `boundHostingId='installed-<id>'`; the
    composer renders no badge and no raw `installed-<id>` text; the display-name datum is read on
    the loss notice (`boundInstanceGoneReply(<displayName>)`, F-9). **Control (FAIL):** the pre-fix
    build — that window's installed store is empty, so the turn refuses `unknownApp`
    (`appNoDescriptionReply`, `CompanionEntity.tsx:2400`). A green primary leg alone is a green on
    the one window that did the setup; it does not show the product fix.
  - **Edge:** NO gesture originates inside the installed window (no host bundle there) — the command
    surface invoked from `main` IS the step-2b surface. No `tauri_webview_*` call against the
    installed window (R-32 preserved).

## Pinned design + a11y

- [ ] **F-18 [pin] RETIRED by Spec #3465 — the Bound-Scope Badge is removed from the teleported composer.**
      The teleported composer now renders only the text input, Send, Close and the conditional order
      ticker; the `bound to <app>` badge, the `for <app>` chip, the region toggle/badge/clear and the
      `data-companion-bound-hosting` hook do not exist (Q-6…Q-9). The pinned design direction is
      **Calm Column**: the `[pin]` row that judges the rendered teleported companion against it is
      **F-35** in this suite's `#3465 extension` block (and the companion suite's own pin row).
  - **Expected:** no row in this suite requires a badge text, computed style, hook or card-height
    delta; the rendering of the clean composer is judged by F-34/F-35.
  - **fails if:** any verdict credits a bound-badge pin, or the composer renders the retired badge
    or its hook.

- [ ] **F-19 [live] A11Y-FOCUS (#3465 re-cut)** — the removed context-row controls leave the tab
      order entirely: the composer's focus order is **textarea → Send → Close → [Undo]** in BOTH
      theme presets; every focusable composer control still shows a visible focus ring in light AND
      dark; no removed control (chip, badge, region toggle/clear) is a tab stop.
  - **Fails if:** the order includes a removed control or differs from textarea → Send → Close →
    [Undo], or a focusable control shows no ring in a preset.

- [ ] **F-20 [live] A11Y-REDUCED-MOTION (#3465 re-cut)** — with the `reduce` preference in force
      (loaded CSSOM + `matchMedia('(prefers-reduced-motion: reduce)').matches`), no `animation`/
      `transition` runs on the clean composer or the receipt surface; the run reads identically to
      the normal one (the retired badge does not exist). The teleport motion's reduce rule is the
      companion suite's `A11Y-REDUCED-MOTION` row.
  - **Fails if:** motion still runs under reduce AND the owning sub-task carries no unit pin.
  - **Edge:** the live preference FLIP is undrivable (no media-emulation lever) — judge the loaded CSSOM.

- [ ] **F-21 [live] A11Y-TARGET-SIZE (#3465 re-cut)** — the removed controls (target chip, bound
      badge, region toggle/clear) do not exist; every remaining INTERACTIVE control (textarea, Send,
      Close, Undo) measures ≥ 24×24 CSS px, and the decorative avatar/icon elements are not scored.
  - **Fails if:** a remaining interactive control measures < 24×24; a decorative element of the same
    size is scored (it MUST NOT fail).

## Contract + retirement

- [ ] **F-22 [structural] (RE-CUT by Spec #3502) Three-place command lockstep (TWO binding commands) + `clear` ABSENT + installed-tier ACL is the re-cut named companion-host set.**
      Census `runtime/command_manifest.rs`, `lib.rs` `generate_handler![]`,
      `permissions/app/default.toml` and `capabilities/installed-app-commands.json` at the tested tip.
      The registered binding commands are exactly **`companion_binding_get`** and
      **`companion_binding_teleport`**. **`companion_binding_clear` must be ABSENT** from all three
      places — the clear is HOST-INTERNAL (`companion_binding/commands.rs:86-121`,
      `permissions/app/default.toml:151` "There is no `clear` grant").
  - **Expected:** `companion_binding_get` + `companion_binding_teleport` appear in all three places;
    `companion_binding_clear` appears in NONE of them; `installed-app-commands.json` is the Spec #3502
    re-cut ordered 8-entry named companion-host set (`core:event:allow-listen`,
    `core:event:allow-unlisten`, `core:event:allow-emit`, `allow-companion-binding-get`,
    `allow-companion-binding-teleport`, `allow-installed-apps-list`, `allow-llm-chat-with-status`,
    `allow-installed-app-invoke`; every `core:*` entry inside the 3-entry `core:event` allowlist; no
    `companion_binding_clear`). The two binding commands ARE granted to the installed host window
    through that named set (the pre-widening "no binding command granted to installed windows" is
    superseded), and no binding command outside the named set is granted.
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
      `{binding: null}`), open the composer (the clean composer renders no bound badge — the
      `data-companion-bound-hosting` hook is retired by #3465; assert instead that no target/bound/
      region control is rendered), type a short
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

- [ ] **F-25 [structural] (RE-CUT by Spec #3502) `hosting_screen_rect` is registered in the three places, read-only, and the installed tier's capability is the re-cut named companion-host set (which does NOT include it).**
      Census `runtime/command_manifest.rs`, `lib.rs` `generate_handler![]`,
      `permissions/app/default.toml` for `hosting_screen_rect`; read
      `applications/screenshot/target.rs` for the read-only contract (a live-window read via
      `get_webview_window` → `inner_position` + `inner_size`; NO window build, focus or mutation);
      read `capabilities/installed-app-commands.json` and confirm it is the Spec #3502 ordered 8-entry
      named companion-host set and does NOT contain `hosting_screen_rect`. Run
      `cargo test --lib screenshot` and record its exit line (T-8).
  - **Expected:** `hosting_screen_rect` appears in all three places; the Rust read is read-only; the
    installed tier gains nothing for this command — `hosting_screen_rect` is outside the ordered
    8-entry named companion-host set (`capabilities/installed-app-commands.json`), so it stays
    ACL-refused in an `installed-<id>` window; the module pin is GREEN with its exit line quoted.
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

---

## #3465 extension — apps-only teleport destination + the clean away composer

> **Spec #3465** (revises #3285): teleport targets only applications windows — `main`/home is never a
> destination — and the teleported composer is a clean input surface (no target chip, bound badge or
> region toggle; the badge's hook is retired). Row ids **F-28…F-36** are **PROVISIONAL** — read at the
> planning tip `4eaabe55`; re-read the tail at the tested tip (G-549). The plan's QA Plan rows are
> Q-1…Q-9, Q-27; the pinned design direction is **Calm Column** (`## UI/UX Expert`).
>
> **Forcing recipes (all shipped — no new lever invented):** home gesture = Ctrl+right-click
> (`mousedown` button=2 ctrlKey=1) in `main` over an app frame AND over empty desktop space; allowed
> destination = open `app-wireframe` (or `terminal`) and Ctrl+right-click inside THAT window (its own
> label is the destination); home event = `tauri_ipc_emit_event` → `companion-teleport
> {toWindow:'main', x, y}`; home command = `invoke('companion_binding_teleport', {targetLabel:'main',
> appId:'wireframe', anchorX:120, anchorY:80})`; return home = the idle auto-return (Settings →
> Companion idle timeout `5`, read back via `get_setting {key:'Fredo_companion_idle_timeout'}`, touch
> nothing, wait configured + 15 s) and bound-window close. Listeners must be installed BEFORE a drive
> (record the installed count): a listener installed after the drive sees nothing and reads as a
> false pass.

- [ ] **F-28 [live] Home is not a teleport destination — the gesture AND a `toWindow:'main'` event are inert.**
      With Fredo at home in `main` (companion ON, home seat), pre-install
      `__TAURI__.event.listen('companion-teleport', …)` arrays in `main` and `app-wireframe`; read
      `invoke('companion_binding_get')`, the `.fredo-companion-avatar` seat rect + `[data-state]` in
      `main`, and `tauri_manage_window action="list"`. Drive (a) Ctrl+right-click in `main` over an
      in-document `[data-fredo-app-id="wireframe"]` frame point, (b) Ctrl+right-click in `main` on
      empty desktop space, (c) `tauri_ipc_emit_event` → `companion-teleport {toWindow:'main', x:120,
      y:80}`; wait ≥ 1200 ms after each; re-read every channel.
  - **Expected:** zero `companion-teleport` events emitted by either gesture (arrays stay empty); the
    `{toWindow:'main'}` event is claimed by NO window — `main`'s avatar rect and `data-state` are
    unchanged (no teleport-out/in, no away mount), `app-wireframe` stays empty, no
    `companion-overlay` window appears; `companion_binding_get` byte-identical; console error-level
    empty. NON-VACUITY close: the SAME Ctrl+right-click inside an open `app-wireframe` DOES teleport
    (F-30).
  - **FAIL if:** a `companion-teleport` with `toWindow:'main'` is emitted or claimed (pre-change
    `requestTeleport` emits it from `main` and `main` claims it), Fredo leaves the seat, an overlay
    mounts, or a binding records `hostingId:'main'`. A listener installed after the drive is a FAILED
    INSTRUMENT, not a PASS.
  - **Edge:** the host-fallback gesture with no entity mounted; the composer-bridge self-teleport in
    `main` (ST-3 guards the same predicate — record it is inert if drivable); a gesture over an app
    frame vs empty space.

- [ ] **F-29 [seam] The host refusal is typed `homeDestination`, is independent of window facts, and leaves the previous binding byte-identical.**
      From `main`, invoke `companion_binding_teleport {targetLabel:'main', appId:'wireframe',
      anchorX:120, anchorY:80}` first with no binding and then with a prior binding
      `{appId:'wireframe', hostingId:'app-wireframe'}`; record the outcome and
      `companion_binding_get` before/after. Run the ST-1 pins:
      `powershell -File .opencode/scripts/cargo-isolated.ps1 -Verb test -ExtraArgs '--lib,companion_binding'`
      and `pnpm --filter @fredo/ui exec vitest run
      src/shared/window-system/__tests__/windowIdentity.test.ts
      src/shared/companion/__tests__/companionBindingStore.test.ts
      src/shared/app-intelligibility/__tests__/companionBinding.test.ts`.
  - **Expected:** `{kind:'refused', reason:'homeDestination'}` (the LITERAL wire value) in both
    states; the host record byte-identical before/after; the ST-1 pins green with non-zero executed
    counts: `is_teleport_destination_label`/`isTeleportDestinationLabel` agree on the exact predicate
    (`terminal`, `doom`, `app-<id>` with non-empty id, `installed-<id>` with non-empty id → true;
    `main`, `companion-overlay`, `''`, anything else → false), `TeleportRefusalReason` carries
    `homeDestination` on both sides, `teleportRefusalReply('homeDestination')` is a distinct
    closed-switch sentence (byte-distinct from every neighbour, names no raw window label, says
    Fredo teleports only to other apps / cannot teleport home and that the previous binding is
    unchanged).
  - **FAIL if:** `{targetLabel:'main'}` binds (pre-change: records `{hostingId:'main'}`) or returns
    any other reason (`targetNotAddressable`/`unknownWindow`); a `main`-labelled report is
    byte-identical to any neighbour sentence; the record changes on refusal.
  - **Edge:** `homeDestination` wins over the closed/minimized/unknown arms whenever the label is
    `main`.

- [ ] **F-30 [live] Allowed application-window destinations still teleport and record the binding.**
      From a home state: open `app-wireframe` (built-in app window) and Ctrl+right-click inside it;
      read its `.fredo-companion-avatar` arrival, the host record (`companion_binding_get`), a
      pre-installed `companion-binding:changed` listener, and `tauri_manage_window action="list"`.
      Then repeat with `terminal` (its own label) and, on the installed path, `installed-<id>` via
      the command surface (`F-17`).
  - **Expected:** Fredo arrives in the addressed window; the binding records the destination's
    `appId`/`hostingId` (`{wireframe, app-wireframe}`, `{terminal, terminal}` — the allowed
    destinations are the non-vacuity control for F-28); no `companion-overlay` window for `app-*` or
    `terminal`; console clean.
  - **FAIL if:** an allowed destination is refused/inert (predicate over-broad), the binding is not
    recorded, or the companion renders in the wrong window.

- [ ] **F-31 [live] Return-home paths still restore Fredo to his seat — never through teleport (regression).**
      (a) Idle auto-return: bind to `app-wireframe` (F-30), set Settings → Companion idle timeout to
      `5`, READ IT BACK (`get_setting {key:'Fredo_companion_idle_timeout'}`), touch nothing, wait
      `configured + 15` s; read the home seat in `main`, the away surface in `app-wireframe`, the
      host record, and the presence broadcast (a pre-installed `companion-presence` listener).
      (b) Bound-window close: re-bind to `app-wireframe`, close that window (shipped window close;
      installed target: `installed_app_close{appId}`); read `main`'s seat, the away surface absence,
      the host record and the loss notice.
  - **Expected:** (a) Fredo is home at the `main` seat and no away surface/overlay remains; the
    host record is UNCHANGED (`{wireframe, app-wireframe}` — auto-return never clears the binding);
    (b) Fredo is home at the `main` seat with no leftover overlay, `{binding:null}` and ONE shipped
    `boundInstanceGoneReply(<displayName>)` notice naming no raw label. Neither path emits a
    `companion-teleport` addressed to home (the return is presence/auto-return, not a teleport).
  - **FAIL if:** either return path no longer restores Fredo to his seat, a ghost companion/overlay
    remains, auto-return clears the binding, or a home-addressed `companion-teleport` is required to
    return him (the old `toWindow:'main'` lever must stay inert).

- [ ] **F-32 [structural] The destination predicate is ONE rule with TWO mirrors, and the decision precedence is pinned including the reachable `TargetNotAddressable` arm.**
      Read `applications/companion_binding/state.rs` (`is_teleport_destination_label`,
      `is_known_window_label`, `app_id_for_label`, `decide_teleport`) and
      `windowIdentity.ts` (`isTeleportDestinationLabel`) at the tested commit; run the ST-1 pins
      named in F-29 and quote the exit line/executed counts.
  - **Expected:** the predicate is exactly `terminal | doom | app-<non-empty> | installed-<non-empty>`;
    `decide_teleport` precedence = blank → `UnknownWindow`; `main` → `HomeDestination` (independent
    of window facts); `!exists` → `WindowClosed` for a known label else `UnknownWindow`; minimized →
    `WindowMinimized`; empty resolved app id → `TargetNotAddressable`; else `Bound`. `TargetNotAddressable`
    is still REACHABLE and pinned through a live non-destination label — the RE-CUT fixture is a
    known non-destination label such as `app-` (`is_known_window_label("app-")` true,
    `app_id_for_label("app-")` `None` — Spec #3563 retired the `companion-overlay` window the prior
    fixture used) — never through `main` (which returns `HomeDestination`). The two absence pins are
    RETAINED byte-identical: `is_known_window_label`/`app_id_for_label` keep `companion-overlay`
    OUTSIDE the vocabulary, and the teleport-destination vocabulary test keeps the label in its
    non-destination list (G-444/G-469 — a retired label must stay un-addressable).
  - **Mutation leg (round-2 re-cut — Developer-executed, Tester reads the receipt):** the Tester holds no
    product-source edit grant (`opencode.json` tester `edit` deny on `*`), so the mutation accepting `main`
    on either mirror belongs to the Developer in the owning ST's verification and is recorded in
    `dev-verify-<ST>.md` (posted as `## Developer <ST-id> — verification`). Read that receipt and require the
    NAMED failing pin's message quoted VERBATIM (not a count), a byte-identical restore, and — for the Rust
    leg — the rebuilt-artifact proof with an up-to-date second build as its control. A missing receipt, or
    one quoting only a count, is UNVERIFIED (named gap), never a PASS.
  - **FAIL if:** one side accepts `main`; precedence lets `main` fall through; the
    `TargetNotAddressable` row is pinned only via `main` (now unreachable), a pin asserts the
    old `main` landing-app resolution, or the restore is not byte-identical/proven rebuilt.

- [ ] **F-33 [structural] This suite's #3465 re-cut landed — no surviving LIVE claim of a retired subject or of `main` as a destination.**
      Re-run the searches over `.opencode/tests/companion-teleport-binding` for: the retired composer
      controls/hooks (`companion-composer-target`, `companion-composer-bound`, `companion-composer-region`,
      `data-companion-bound-hosting`), `bound to ` as a LIVE badge claim, `toWindow:'main'` as a
      setup/return lever, and 400 ms as the live teleport duration. Use the ripgrep `grep` tool or
      `git grep` (record the command, count and that it COMPLETED; a planted occurrence control).
  - **Expected:** every surviving hit has a named disposition — either the historical PASS record of
    an earlier round kept as history, a control sentence naming the defect world, or a #3465
    re-cut block quoting the retired text — and NO row asserts a retired subject as LIVE. The
    re-cut rows are rewritten in place (F-1/F-3/F-4/F-5/F-6/F-8/F-9/F-12/F-14/F-16/F-17/F-18…F-21/F-24
    + the smoke/regression/exploratory re-cuts landed in this same pass); a hit outside those
    dispositions is a suite defect, not a PASS (G-550: re-executed at the tested tip).
  - **FAIL if:** a suite row still requires a badge/chip/region control or a home teleport as a LIVE
    instruction; or the re-cut is an appended note beside the falsified sentence (G-555).

- [ ] **F-34 [live] The teleported composer is the clean input surface — removed controls ABSENT with a positive non-vacuity control.**
      In `app-wireframe` after Ctrl+right-click (away surface, DOM readable), open the composer and
      read the composer root `[data-testid="fredo-companion-composer"]`: its `querySelectorAll('[data-testid]')`
      set, its attributes, and its visible text; repeat in the `installed-<id>` host window (the #3502
      destination) reading the composer root the same way (Spec #3563 retired the overlay-window leg
      and its `regionControl=` report).
  - **Expected:** NONE of `fredo-companion-composer-target`, `-bound`, `-region`, `-region-badge`,
    `-region-clear` is present; no `data-region-scope`/`data-region-rect` on the root; no
    `for <App>`/`bound to <App>`/`No app in front of Fredo`/`Point at an area` text; the retained
    controls are POSITIVELY present in the same render — `…-input` (textarea), `…-submit` (Send),
    `…-dismiss` (Close), and the order ticker row while an order is in flight (drive the shipped
    `llm-skill-call {skill:'order', …}` booking THEN its `llm-done {}` turn boundary — the F-371 round-2
    re-cut; a bare selection stays buffered and opens no flight); the composer card's resting
    `data-composer-box` is `400x64` (with ticker `400x92`) — the context row leaves the height.
  - **FAIL if:** any removed testid, copy or `data-region-*` attribute is present in the teleported
    composer; the retained nodes are absent (a FAILED INSTRUMENT — an empty-world pass); the resting
    card is still 92 px (the retired subject-row term) or the ticker stops rendering when an order
    is in flight.

- [ ] **F-35 [pin] Calm Column — the rendered teleported companion matches the pinned direction.**
      Read the `## UI/UX Expert` `**Design direction:**` line (**Calm Column**) and its
      `**Design choices:**` line; observe the RENDERED teleported companion in `app-wireframe` (DOM +
      computed styles + screenshots, light AND dark): the away composer card with a reply above and
      the composer below the avatar, and in-flight teleport frames.
  - **Expected:** **Calm Column** on the rendered surface: one vertical stack — the response bubble
    ABOVE the avatar (base 240×120 / game card 208×268; bottom edge at `avatar.top − 22`;
    `data-reply-placement="above"`), the avatar 80×80 1:1, and the clean composer card BELOW it
    (`data-composer-placement="below"`, `data-composer-clearance >= 14`), 400×64 resting / 400×92
    with ticker; the card renders `bg.surface`, `borderRadius` `md` (6 px), `boxShadow` resolving to
    the `dialog` shadow token (`var(--shadow-dialog)`), 4 px inner pad + 4 px row gap, a 13 px/18 px
    body textarea (inheriting `fonts.body`) and an 11 px/16 px muted ticker, 28×28 Send/Close with
    `sm` radius, and NO heading band/context row in the card or its height; the teleport in-flight
    frames show the slower 800 ms out/in motion. Both themes resolve the same tokens.
  - **`fails if:`** a stock Chakra card/control default satisfies the reading — the mutation that
    must redden it is a default Chakra radius/shadow/font stack on the card or a context-row band in
    the card height; also fails if the retired Command Deck 3-band card, a side/above composer
    placement, or a 80×100 avatar passes the reading.
  - **Edge:** light + dark; reply absent/present; game-card reply; ticker present/absent.

- [ ] **F-36 [structural] The retired composer exports and hooks are ABSENT from product and code-test source (allowlist named).**
      Run the ripgrep `grep` tool or `git grep` over `apps/ui/src` at the tested commit for the
      retired exports (derived from `CompanionComposer.tsx`'s export list at the fix tip):
      `COMPANION_COMPOSER_TARGET_TESTID`, `COMPANION_COMPOSER_TARGET_PREFIX`,
      `COMPANION_COMPOSER_NO_TARGET_COPY`, `COMPANION_COMPOSER_BOUND_TESTID`,
      `COMPANION_COMPOSER_BOUND_PREFIX`, `COMPANION_BOUND_HOSTING_ATTR`,
      `COMPANION_COMPOSER_REGION_TESTID`, `COMPANION_COMPOSER_REGION_LABEL`,
      `COMPANION_COMPOSER_REGION_BADGE_TESTID`, `COMPANION_COMPOSER_REGION_CLEAR_TESTID`,
      `REGION_SCOPE_ATTR`, `REGION_RECT_ATTR`, `regionRectHookValue`, `addresseeChip`; and for the
      raw retired testid strings. Record files examined, exclusions, hit count and a
      planted-occurrence control (the scan must COMPLETE — exit recorded).
  - **Expected:** ZERO hits for every retired export in `apps/ui/src` (product AND the re-cut code
    tests); the raw retired testid strings appear ONLY in the durable QA suites and the plan (Spec
    #3563 deleted `overlaySurfaceReport.ts` with the overlay class, so its three absence-probe
    selectors are gone and NO product source may carry the raw testid strings); the planted
    occurrence matches exactly once.
  - **FAIL if:** a retired export or raw testid survives outside the named allowlist; or the scan
    did not complete (an abandoned scan and a complete zero-hit scan print the same nothing).
