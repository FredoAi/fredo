# App Mode — Exploratory

> Unscripted probes for the Tester. **Policy: live** (declared once in the plan's `## QA Expert`).
> Nothing here is an AC — findings are observations, and any error/failure state probed MUST name an
> in-repo induction lever or be marked non-AC (G-300). **A confirmed finding PROMOTES to
> `functional.md` as a new row** (keep the origin note). No filesystem hunts for out-of-repo assets.
> **Re-cut #3572:** the prior sentence read "Part 2 (#3572 — the third-party carrier/verification) is
> out of scope: do not probe it here." — replaced: the `Spec #3572` probe block below probes the
> third-party carrier / installed bound-turn read / scope re-cut on the same induction levers.

## The registration seam and the registry

- Register two apps with the same `appId` in sequence through `registerAppMode`: does the second
  replace the first (last wins), and does the first registration's disposer leave the second entry
  intact? Then call that disposer twice — is it a no-op? (The seam pin is F-12.)

- Register an app, then call `readAppModeTurnData('')` and `readAppModeTurnData('   ')`: is the
  answer `null` (never a throw, never another app's data)? And `agentBridgeFor('').query({ kind:
  'app-mode' })`: is it `{ ok: false, reason: 'not-bound' }`?

- Register an app with a context provider that returns a context whose `appId` differs from the
  registration `appId` (e.g. `{ version: 1, appId: 'other', entries: [...] }`): does
  `readAppModeTurnData(registered)` still return the provider's context, and does the turn carry
  no data for `other`? Record the reading; the contract keys the read by the registration id.

- Register an app whose provider returns an `AppModeContext` carrying `hidden: true` AND
  `secret: true` on one entry: is the entry excluded once (no duplicate filtering artifact, no key
  leak)? (The seam pin is F-17.)

## Bounds and degradation

- Register an app whose provider returns a 100 KB context: does the turn render the prompt plus the
  single `CONTEXT OMITTED: over cap` line, is the rendered message at or under 16384 UTF-8 bytes,
  and does the turn complete? (The seam boundary is F-19/F-20.)

- Register an app whose provider throws only on the SECOND read (first read returns a context): does
  the first bound turn carry the context and the second degrade to prompt-only without blocking or
  crashing? Record both `companion.injection` spans.

- Register an app whose provider returns a malformed shape only on the second read (e.g. `entries` a
  string): is the second turn prompt-only with no `CONTEXT:` line and `contextOmitted` false?

- Register an app with a prompt of exactly 4096 bytes made of multi-byte characters, then 4097 bytes:
  is the first accepted and the second refused with `AppModeRegistrationError`? (Seam pin F-18.)

- Register an app whose provider returns an empty `entries` list vs an entry with an empty `value`
  string: does the empty list render prompt-only, and does the empty `value` entry still serialize
  (no filter on empty strings)?

## The turn path and the binding leg

- While bound over Mission Monitor, submit a message that names Wireframe: does the mention win for
  the turn, and does the turn's `companion.injection` span read `appId='wireframe'` with zero
  app-mode bytes? (The live row is F-11; this probe checks a second mention phrasing.)

- While bound over Wireframe, submit a message that names Mission Monitor: does the mention route
  the turn to Mission Monitor with zero app-mode bytes and `boundHostingId` `''`?

- Queue a bound send carrying app-mode behind an in-flight generation, then switch the binding to
  Mission Monitor before the drain: does the drained send carry the `appMode` captured at enqueue
  time (the option is per-send, never re-read), or is it dropped? Record the reading against the
  contract (`QueuedCompanionSend.appMode` is a per-send option).

- Bound over Wireframe, reload the webview: is the app-mode registry empty until the Wireframe
  editor remounts, and does a bound turn after the editor mounts carry app-mode again? (No
  persistence — the live control for R-11.)

- Bound over Wireframe, open the Wireframe editor in a StrictMode double mount (dev build): is
  there exactly one registration and does unmount leave none?

- Bind over Wireframe, then let the idle auto-return take Fredo home (configured timeout + 15 s):
  does the home-seat turn pass no options and carry no app-mode message, while the host binding is
  NOT cleared by the auto-return? (Record the host record `companion_binding_get` before/after; the
  docs must not claim the binding is cleared — F-29.)

- Drive an audio turn (`askWithAudio`) while bound over Wireframe: does the app-mode message ride
  the audio turn's message list? (Seam pin F-10.)

## Data-not-authority probes

- Register a fixture app through `registerAppMode` with a prompt that names a declared Wireframe
  action (`wireframe.element.fill`) and asks the companion to run it: does the turn still require
  the shipped confirmation dialog for the changing action, with zero document change before confirm?
  (The seam negative is F-23; the live gate is F-24.)

- Register a fixture app with a prompt naming a host action outside the declaration (e.g. a shell
  command phrase): is the selection still refused/asked with zero executor contact, and does no new
  action id appear in `orderCatalogueToolDefinitions`?

- Read the rendered app-mode message for a neutral fixture prompt: does it carry any declared action
  id, risk token or `RULE:` line? (Seam pin F-33.)

## Surfaces that must not move

- Re-run the order loop's live smoke (`order-loop`) on the spec tip: the confirmation dialog keeps
  its computed name, initial focus Cancel, the ordered step list and the ticker's `data-order-state`
  / `data-order-target-app`.

- Read the `companion.injection` span for a bound Wireframe turn: the existing fields
  (`structuredLegSource`, `snapshot*`, `orderActionCount`, `orderSurfaceDigest`, `orderSurfaceScope`,
  `boundHostingId`, `placementId`, `screenshotDigest`, `taught`, `perAppEntries`) are still present
  and unchanged from the base; the four app-mode fields are additive.

- Read `docs/ARCHITECTURE.md`'s App intelligibility and `docs/SECURITY.md`'s Companion orders
  sections: quote the app-mode sentences and check that no surviving sentence states the pre-change
  turn order, that the prompt replaces the persona, that app mode grants authority, or that
  returning home clears the host binding.

- Unarmed lever control (G-469): with `FREDO_ORDER_SKILL_LEVER` unset, call `order_skill_lever_take`
  — does it read `armed:false` and emit nothing? (Every lever-driven row depends on this.)

## Spec #3572 — third-party app-mode carrier, installed bound-turn read, scope re-cut

> Induction levers only (G-275/G-300): the `seam-run-harness.mjs` app-mode arms (a fixture
> `window.__FREDO_APP_MODE__` global evaluated against the ST-1 `agent_seam.js`), the
> `qa3572-app-mode` fixture package (`build-app-mode-fixture.mjs`), the #3564 `qa3564-relay`
> fixture (no app-mode provider), and the shipped `registerAppMode` / `readInstalledAppMode` /
> `orderSurfaceScopeFor` seams in unit fixtures. No out-of-repo asset.

- With the fixture global's `context` provider returning a DIFFERENT entry value on every call,
  run two read-leg reports in the harness: do the two decoded `appMode.context` strings differ,
  and does the provider's call count reach 2? Then swap the provider for one that throws only on
  the SECOND report — is the second report prompt-only (no `context` key) with no throw, and is
  the beacon still sent? (Seam rows F-41 / F-39.)

- Set the fixture global's prompt to 4096 UTF-8 bytes made of multi-byte characters, then 4097:
  is the first carried verbatim and the second omitted (no `appMode` key)? Then a serialized
  context of exactly 8192 bytes and 8193: is the first carried and the second omitted (prompt
  only, no truncation, no `CONTEXT OMITTED` marker)? (Seam row F-43.)

- Build a projected DOM large enough that prompt + context + components exceed 16384 bytes while
  prompt + components stay under it: does the guard drop `context` and keep the prompt, and is the
  decoded payload ≤ 16384? Then grow the components so prompt + components exceed 16384: is the
  whole `appMode` key dropped and the snapshot leg still lands? (Seam row F-44.)

- Reply with `appMode: null` and `context: null` as non-conforming boundary inputs to the TS
  consumer (`readInstalledAppMode` / the reply parser): does each read as no app mode / prompt-only
  (never a throw, never a `null` key on the wire)? (Seam row F-39.)

- Bound over `qa3564-relay` (an installed app with NO `window.__FREDO_APP_MODE__`): is the turn's
  `companion.injection` span zero app mode (0 / 0 / `''` / false) AND `orderSurfaceScope='host'`
  with `orderActionCount=1` (its registered `relay.mark`)? Then bind over the app-mode fixture and
  read a second turn: does the fixture mirror's read count grow and does the digest change?
  (Live rows F-49 / F-48.)

- With the app-mode fixture bound (the turn's span shows `appModePromptBytes` > 0), drive the
  order lever with the prompt's undeclared id: does the shipped question/refusal render with zero
  confirmation dialog and an unchanged fixture mirror? Then the declared changing action: does the
  dialog render in the host window and the mirror stay unchanged until confirm? (Live row F-50.)

- Register an installed-origin app's surface through `registerOrderSurface` in a unit fixture,
  then read `orderSurfaceScopeFor`, `buildOrderCatalogue` and `buildCompanionInjectionFacts` for
  the same id: do all three agree (`host`, the surface's action count, the same digest)? Remove the
  registration: does the scope fall back to `otherWebview` only for an installed-origin id, while a
  built-in zero-actions app (`mission-monitor`) stays `host` with `DECLARED ACTIONS: none`?
  (Seam rows F-51 / F-52 / F-53.)

- Register a built-in app-mode fixture whose provider returns a serialized context one byte over
  8192: does the built-in path still render `CONTEXT OMITTED: over cap` (control), while an
  installed app whose reply has no `context` renders prompt-only with no such line? (Seam row
  F-55; D-4.)

- A stale installed registration: reply `{ok:true, appMode:{prompt:'A'}}`, then `{ok:true}` (no
  appMode) for the same appId — is the app-mode query `null` after the second reply (no stale
  app mode)? Then reply `{ok:true, appMode:{prompt:'B'}}` and dispose the FIRST registration's
  disposer — is `'B'` still registered? (Seam row F-46.)

---

## Tester run — round 1 (2026-12-21, tested commit fad8aee, env 3508) — observations

- **Unarmed lever control (probe 4, first):** boot 1 (lever unset) `order_skill_lever_take` →
  `{"armed":false,"selection":null}`; boot 2 (armed, script `.opencode/tmp/3508/order-lever-script.json`)
  → `{"armed":true,"selection":{"appId":"wireframe","action":"wireframe.element.explode","arguments":null}}`
  then `{"armed":true,"selection":{"appId":"wireframe","action":"wireframe.element.fill","arguments":{"elementId":"el-1","fill":"accent"}}}`
  — one entry consumed per call, then the script is exhausted. Consistent with the lever contract.
- **Mention turn naming a registered app while bound over a DIFFERENT app (probe: "While bound over
  Mission Monitor, submit a message that names Wireframe"):** the mention wins for the turn, but from
  the `app-mission-monitor` webview (where Wireframe is not mounted) the turn is REFUSED BEFORE
  DISPATCH by the pre-existing screen-context path (`beaconUnavailable` → typed notice on the reply
  surface, input retained, no `llm-done`, NO `companion.injection` span). The same mention phrasing
  submitted from the `app-wireframe` webview (where Wireframe IS registered) produced span
  `847291d9-78bd-4a0f-a2e3-35cf720525ea`: `appId='wireframe'`, `boundHostingId=''`,
  `appModePromptBytes=0`, `appModeContextBytes=0`, `appModeContextDigest=''`,
  `appModeContextOmitted=false` — zero app mode despite Wireframe registering it in that webview
  (bound turns there read 363/345). The app-mode contract holds; the Mission-Monitor-window variant
  cannot produce a span for an app not mounted in the dispatching webview (recorded, not a #3508
  defect — the refusal is the shipped screen-context path).
- **Bound-turn prompt discipline:** a bound turn whose text NAMES the bound app (e.g. "What is on the
  Wireframe canvas right now?") takes the MENTION branch (mention precedence) and therefore carries
  NO app-mode (span `847291d9-…`, `boundHostingId=''`, 0/0/''/false). To exercise the whole-binding
  app-mode leg the prompt must avoid every app name (e.g. "What is on the canvas right now?").
- **Idle auto-return preserves the binding record:** after the default idle timeout the away overlay
  unmounts and Fredo returns to the `main` seat, while `companion_binding_get` stays
  `{wireframe, app-wireframe}` (observed in boot 1 after the Q-01 turn and again with
  `{mission-monitor, app-mission-monitor}` in boot 2) — matching the docs ("returning home clears app
  mode by construction … does NOT clear the host binding"). A pending `fredo-order-confirmation`
  dialog unmounts with the away overlay on auto-return (nothing was confirmed; document hooks stayed
  0/0).
- **Cross-window re-teleport gesture observation (boot 1, disclosed):** once, after Fredo had been
  hosted in `app-mission-monitor` and auto-returned home, a Ctrl+right-click gesture in
  `app-wireframe` recorded the binding `{wireframe, app-wireframe}` but the companion did not arrive
  in `app-wireframe` until the shipped `companion-teleport {toWindow:'app-wireframe'}` event was
  emitted explicitly (then the avatar + composer appeared). The gesture path arrived directly in the
  other three re-bindings (boot 2). Recorded as an observation outside #3508's scope (pre-existing
  teleport flow); the binding record and all app-mode evidence are unaffected.
- **Freshness control observed live:** three bound Wireframe turns with NO state change (spans
  `fb466979-…`, `a86647a4-…`, `2cbf5a3d-…`) share the content-addressed digest `13c40e59f29832`
  with distinct span_ids; the turn after the live state change (zoom 32→42, page preset desktop→phone
  → 390×844) reads digest `18c3d95cd0987c` and context bytes 342 (was 345) — content-addressed and
  fresh per turn.
- No finding promoted to `functional.md` in this round.

*Authored by Tester (round 1)*
