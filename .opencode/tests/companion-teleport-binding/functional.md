# companion-teleport-binding — functional

> Durable functional suite for **Spec #3293 slice 1** (AC-1 window identity, AC-3 recorded
> target binding, AC-4 turns grounded in the bound app). Seeded at triage from the plan's QA
> Plan (rows Q-1 … Q-23 → F-1 … F-23, same order). Later specs touching the companion binding,
> the window identity or the composer's precedence **extend** this file — never rewrite it.
>
> Read base for every literal: `origin/main` tip `b656a0494a1e8cec24abaddb5149fc6efd784b74`;
> structural rows are re-executed at the tested tip (G-550). Evidence class is the leading
> bracketed token. Every case names the world it must differ from (the control); a green
> without its control is recorded as *not yet shown to discriminate*, never as PASS.

## AC-1 — window identity

- [ ] **F-1 [live] Every window kind reports its own host label, and no two windows claim one destination.**
      Open `main` + Run CLI (`run-cli-terminal`) + `app-wireframe` + `app-mission-monitor`. In each
      window read the minted label (`tauri_webview_execute_js` →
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
      After F-5: (i) drag the avatar; (ii) open then close the composer; (iii) navigate the hosting
      window's route away and back, then reload that window. Re-read the host record in `main` and the
      hook after EACH step.
  - **Expected:** identical binding after every step, including after the reload (re-hydrated from the
    host through `companion_binding_get`).
  - **Control (FAIL):** a ref/state-backed binding reads `null` after (ii)/(iii); a destination-only
    value fails the `main` read.

- [ ] **F-7 [live] Only another successful teleport replaces the binding.**
      With the binding on `app-wireframe`: (a) let the idle auto-return bring Fredo to `main`
      (Settings → Companion idle timeout = 5 s); (b) open/close the composer, change presence,
      re-render; (c) Ctrl+right-click in `app-mission-monitor`; (d) restart the app.
  - **Expected:** (a)+(b) unchanged (`{wireframe, app-wireframe}`); (c) `{mission-monitor,
    app-mission-monitor}`; (d) `{binding: null}` after restart (never persisted — grep for a
    `SettingsStore`/`localStorage` binding key → zero).
  - **Control (FAIL):** a per-turn geometry re-derivation, a clear-on-auto-return, or a persisted
    binding (which would resurrect a dead one).

- [ ] **F-8 [live] A refused teleport is typed, observable, and leaves the previous binding intact.**
      With the binding on `app-wireframe` and Fredo in `main`: Ctrl+right-click in `main` on EMPTY
      space (no app frame at the landing point) → `targetNotAddressable`. Read the outcome, the
      notice channel, and the host record before/after.
  - **Expected:** `{kind:'refused', reason:'targetNotAddressable'}`; exactly ONE notice on the shipped
    notice channel (reply surface + the ONE polite region) carrying the LITERAL
    `teleportRefusalReply('targetNotAddressable')` sentence (`boundTargetCopy.ts`, ST-2) — byte-distinct
    from `boundInstanceGoneReply` and `boundTargetPartialReply`, naming NO raw window label; the host
    record byte-identical; the badge still `bound to Wireframe`.
  - **Control (FAIL #3 of three):** a refusal path that CLEARS the binding.
  - **Edge:** `unknownWindow` / `windowClosed` / `windowMinimized` / `teleportInFlight` have no gesture in
    slice 1 — drive them on the product's own command surface from `main`
    (`invoke('companion_binding_teleport', {targetLabel:'no-such-window', appId:'wireframe', anchorX:0, anchorY:0})`)
    and require `{kind:'refused', reason:'unknownWindow'}` with the record unchanged, each raising that
    reason's OWN `teleportRefusalReply(reason)` sentence (the closed switch makes a missing arm a
    compile error; the per-reason character pins are ST-2's).

- [ ] **F-9 [live] A lost target CLEARS the binding and raises ONE notice naming the lost target.**
      With the binding on `app-wireframe` and Fredo auto-returned to `main` (F-7a), close the
      `app-wireframe` window. Read the host record, the badge hook/text, the notice, then a further
      turn's receipt.
  - **Expected:** `{binding: null}`; hook ABSENT; badge removed in place (no animation, no error
    styling); ONE notice = the shipped `boundInstanceGoneReply(<displayName>)` naming NO raw label;
    the next turn grounds in no bound app.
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
      Rust pin: `companion_binding_get` → `{"binding": null}` (explicit null, not an absent key);
      `TeleportOutcome` for `bound` and EVERY refusal reason; `BindingLossReason`. TS pin: the real
      wire shape fed into the narrowing function, every branch asserted.
  - **Expected:** both pins green; closed refusal vocabulary, camelCase strings.
  - **Control (FAIL):** an absent-key serializer passes a shape-only check — the present-case pin
    reddens it.

## AC-4 — turns grounded in the bound app

- [ ] **F-12 [live] The bound turn grounds in the bound app and outranks geometry.**
      With the binding on `app-wireframe` and Fredo in `main`, DRAG Fredo over the Mission Monitor
      frame in `main`, then submit a turn with no mention. Read `data-companion-grounded-app` and the
      turn's `companion.injection` span (`span_name='companion.injection'`, attribute
      `structuredLegSource`).
  - **Expected:** the hook reads `wireframe` (not `mission-monitor`); the span carries
    `structuredLegSource='snapshot'`.
  - **Control (FAIL):** a build that keeps the geometry path reads `mission-monitor`.
  - **Edge:** both legs required — the hook is the receipt, the span is the leg.

- [ ] **F-13 [live] A→B changes the grounded app (anti-no-op).**
      Bind A (`app-wireframe`) → auto-return to `main` → submit turn 1 → bind B
      (`app-mission-monitor`) → auto-return → submit turn 2. Read the hook after each settle in `main`.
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
      Install and OPEN `qa3147-lazy-trace` (generator
      `.opencode/tests/installable-apps/fixtures/build-behaviour-fixtures.mjs`; id/displayName from
      `behaviour-fixtures.expected.json`). From `main` invoke
      `companion_binding_teleport {targetLabel:'installed-<id>', appId:'<id>', anchorX, anchorY}` and
      submit a turn in `main` with no mention. Read the receipt, the badge and the span.
  - **Expected:** `readCompanionAppRefs()` includes the installed registry; the host record and hook
    read `installed-<id>`; badge text `bound to <displayName>`, never the raw label; receipt = the
    installed id; span `structuredLegSource='snapshot'` (via `readInstalledAppSnapshot` → the gather's
    installed leg → the beacon).
  - **Control (FAIL):** a build that exempts installed apps reads `outline-projection` or a typed
    unavailable reason.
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

- [ ] **F-22 [structural] Three-place command lockstep + installed-tier ACL unchanged.**
      Run `every_registered_command_is_granted_to_the_built_in_windows`; census
      `runtime/command_manifest.rs`, `lib.rs` `generate_handler![]`, `permissions/app/default.toml`,
      `capabilities/installed-app-commands.json` at the tested tip.
  - **Expected:** the three binding commands appear in all three places and the guard is GREEN;
    `installed-app-commands.json` byte-identical; no binding command granted to installed windows.
  - **Control (FAIL):** a registered command without its grant reddens the guard BY NAME.

- [ ] **F-23 [structural] The durable suite carries no surviving claim about the retired subject.**
      Re-execute the two searches recorded in the plan's QA section (the retired SYMBOL and the retired
      VALUE's derivation form) over `.opencode/tests`, plus a planted-occurrence control.
  - **Expected:** ZERO hits asserting the two-value derivation as a LIVE property. The measured
    surviving set is exactly TWO hits, each dispositioned: F-1's pre-change control sentence (which
    names the defect world) and `app-intelligibility/regression.md` R-20's quoted superseded value
    inside the row that asserts its absence. The planted occurrence matches.
  - **Control (FAIL):** a suite still asserting byte-identity of the retired symbol; an APPENDED note
    beside the falsified sentence (a re-cut is a rewrite — G-555).
