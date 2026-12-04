# avatar-motion — Functional Tests (Spec #3283)

> **Verification policy: live.** The acceptance criteria of this domain are *temporal*: a poster
> flash is ~150 ms and settles to the same frame; a cut is one frame; a doubled animator is visible
> only while both run. Every row therefore samples a WINDOW, never a settled still. Two legs are
> genuinely static and are marked as such: the source-level absence of a CSS animation under the 3D
> path (F-AM-18, a grep of the product tree) and the DOM/class contract (F-AM-8/F-AM-9, the committed
> jsdom suites).
>
> **Every `file:line` below is pinned at `origin/main` `21efc75`** and was opened in this checkout.
>
> **The round's live receipt (disclosed, #3223 precedent).** The avatar/boot surface emits **no OTLP
> span** — a companion turn runs through the in-process engine, not the OTLP plugin — so the round
> carries (a) one genuine `telemetry_spans` query (non-zero count + a recent `max(ingested_at)`) that
> proves the **live pipeline** and is explicitly disclosed as *not* evidence for this feature, and
> (b) per-AC `tauri_webview_screenshot(...)` captures **paired with** a same-task
> `tauri_webview_execute_js` read of `window.__fredoAvatarMotionProbe`. A capture without its DOM/probe
> read is UNVERIFIED; a probe read without its capture is not a visual claim. A static-only PASS is a
> false PASS.
>
> **Instruments (defined once, used by every row).**
>
> **M-1 `window.__fredoAvatarMotionProbe` — the shipped motion probe** (ST-1,
> `apps/ui/src/shared/components/fredo-avatar/avatarMotionProbe.ts`). `read()` returns frozen copies of
> the retained samples, oldest first; `count()` the retained count; `clear()` drops them and keeps the
> probe installed. `AVATAR_MOTION_PROBE_CAPACITY = 600` ≈ 20 s at the shipped 30 fps cap
> (`three/avatarRenderer.ts:82`). Each sample carries the published nine fields:
> `t, clip, fromClip, clipWeight, fromWeight, totalWeight, posterVisibility, posterOpacity, render`.
> It is installed unconditionally in `createAvatarRenderer` (no dev-only guard) and reads only
> `HTMLElement.style` values + `data-*` attributes. **It attaches per avatar mount**, so a control that
> remounts the avatar also replaces the probe — re-read the global after any remount.
>
> **M-2 the sampler.** Every window row wraps its drive in the same in-page sampler: install nothing
> (the probe is already recording), call `window.__fredoAvatarMotionProbe.clear()`, fire the trigger,
> wait for the settle predicate, then `read()`. Per transition the population is **every recorded
> frame from the change to the settle** at the shipped 30 fps cap (one sample per `frame()` /
> `drawStillFrame()`). A read whose `count()` is 0 is a **FAILED DRIVE**, never a PASS.
>
> **M-3 the DOM read (one `execute_js` task per row, never split).** For the wrapper under test read
> `data-state`, `data-avatar-anim`, `getComputedStyle(el).animationName`, `getComputedStyle(el).transform`,
> `el.getAnimations().map(a => a.startTime)`; for the inner root read `data-avatar-render`,
> `data-avatar-clip`, `data-avatar-motion`, and `document.querySelectorAll('[data-avatar-poster-layer]')`
> count. **`transform` is the animator reading; parallax writes `style.translate`/`style.rotate`**
> (`useAvatarParallax.ts:59-62`), so it cannot contaminate a `transform` sample — keep the pointer still
> anyway and record that you did.
>
> **M-4 the three mount paths** (one shared shell, three wrappers): **L1** = launcher seat mascot with
> the companion **OFF** (`.fredo-avatar-idle`, `LauncherShell.tsx:1784`); **C-seat** = companion at the
> home seat (`.fredo-companion-avatar`, `CompanionEntity.tsx:2496`); **C-overlay** = companion floated
> (same wrapper class, `position: fixed`).
>
> **M-5 the transition population (the scripted sweep).** Eight driven state changes on C-seat, each
> with `clear()` → trigger → settle → `read()`. **Every step starts from an already-settled live
> surface:** poll until `data-avatar-render === "live"` **and** the poster layer's declared
> `visibility === 'hidden'` (i.e. the mount's own 150 ms handoff has finished — UI/UX truth table 2
> makes that handoff a legitimate poster presentation), and only **then** `clear()` and fire. Sampling
> the mount's handoff as if it were a state change is the cruel-direction inversion this precondition
> exists to prevent (F-AM-19 owns the mount case).
> `S1 greeting→talk` (the first-ever visible session — a fresh profile, or an OFF→ON while
> `Fredo_companion_welcome_seen` is absent; wait for the live+hidden precondition, then sample at
> t ≥ 1500 ms after `GREETING_BEAT_MS`),
> `S2 talk→thinking` (bar send, before the first token), `S3 thinking→joking` (first token),
> `S4 joking→happy` (completion settle), `S5 happy→idle` (`HAPPY_HOLD_MS = 5000` release),
> `S6 idle→<pool draw>` (12 s sustained rest draws ONE `FREDO_IDLE_POOL` member — #3286; `useFredoRestingCadence`),
> `S7 any→error` (bar send `open NotARealApp`), `S8 error→idle` (hold release).
> Plus `P1`/`P2` = the teleport pair legs (F-AM-14). A state whose recipe is unreachable in the round
> is a **NAMED BLOCKED-harness** for that leg — never a static PASS, and never dropped silently from
> the population count.
>
> **Tag legend:** `[NEW]` reddens on the pre-change tree (the control is named in the row);
> `[RETAINED]` / `[GUARD]` are green today and must stay green.

---

## F-AM-1 `[NEW]` (R1 / AC-1) — no sample across a live state change presents the poster (C-seat)

- [ ] F-AM-1: On C-seat with `data-avatar-render="live"` **and the mount's handoff already finished**
      (poster layer declared `hidden`), run the M-5 sweep (S1…S8) with M-2/M-3.
      **Population:** 8 transitions, every recorded frame of each; report per-transition `count()` and
      the total `N`. Assert on **every** sample whose `t` is at or after the change:
      `render === 'live'`, `posterVisibility === 'hidden'`, `posterOpacity === '0'`.
  **Expected:** `0` offending samples out of `N` (N ≥ 8 × 10 at the shipped 30 fps cap; a transition
      with `count() < 10` before its settle is a re-sample, not a pass). Also read M-3 once after each
      settle: `[data-avatar-poster-layer]` count is exactly 1 and its computed `visibility` is `hidden`.
      Evidence: capture `am-ac1-cseat-sweep` + the same-task probe JSON.
  - **Control that MUST redden (pre-change tree):** the wrapper is re-keyed (`key={animKey}`,
    `CompanionEntity.tsx:2483`, bumped at `:1015`), so the head of **every** transition's window reads
    `render === 'poster'`, `posterVisibility === 'visible'`, `posterOpacity === '1'` for ~4-5 frames
    (the 150 ms handoff, `AVATAR_POSTER_HANDOFF_MS`, `AvatarPoster.tsx:66`).
  - **Non-vacuity in the same run (a FAILED DRIVE if absent):** force one genuine mount — toggle the
    companion OFF→ON — and confirm the sampler DOES record `render === 'poster'` + `visible`/`1` for at
    least one sample. If the instrument cannot see a *presented* poster, the row's zero is meaningless:
    report BLOCKED-harness, never PASS.
  - **Defect read:** a poster ghost on each change is a burst of `visible`/`1` samples at the head of the
    window that **settles back to `hidden`/`0`** — which is why a settled screenshot cannot bear this
    row (the whole point of sampling the window).
  - **Edge:** a change fired while the handoff of a genuine mount is still running; two changes within
    one window (the second `clear()` must not straddle).

## F-AM-2 `[NEW]` (R1 / AC-1) — the same sweep on C-overlay and L1

- [ ] F-AM-2: Repeat F-AM-1's predicate on **C-overlay** (drag the companion off the seat, or teleport
      it away and use the overlay) and on **L1** (companion OFF, the decorative mascot).
      **Population:** 5 transitions on C-overlay (S1, S2, S3, S5, S7) + 4 on L1 (`idle`, `thinking`,
      `happy` and a `FREDO_IDLE_POOL` rest-beat draw are what the launcher selects — `LauncherShell.tsx:687-690`
      + the #3286 rest-variety cadence).
  **Expected:** `0` offending samples on both paths; on L1 the poster leg is a **[GUARD]**, not `[NEW]`
      — that surface has **no** `animKey` remount today, so its poster samples are already clean
      pre-change. Say so in the receipt instead of claiming it as discrimination: L1's discriminating
      half of this spec is the animator leg (F-AM-10), not this one.
  - **Control that MUST redden (C-overlay):** the identical pre-change remount as F-AM-1 — the overlay
    is the **same** wrapper code path (`CompanionEntity`), so its head-of-window samples read
    `poster`/`visible`/`1` too. This is the receipt that "the churn is entity-specific, not
    surface-specific".
  - **Edge:** the overlay is `position: fixed` at `displayPos` — sample only after it has settled at a
    position (a moving box makes a capture unreadable, not the predicate false).

## F-AM-3 `[NEW]` (R2 / AC-1) — genuine unavailability still presents the poster, and says `css`

- [ ] F-AM-3: Run the asset lever from `fredo-avatar/functional.md` **F-AV-2** (record the GLB SHA-256,
      move `apps/ui/public/avatar/fredo-character.glb` aside under `.opencode/tmp/3283/lever/`,
      cold-reload, read the surface for the whole mount, **restore** the file and re-verify the digest).
      Read M-3 on the wrapper as well as the root.
  **Expected:** for the whole mount `data-avatar-render="poster"`, `[data-avatar-canvas]` count 0,
      `data-avatar-clip` / `data-avatar-body-color` absent, **and the wrapper's
      `data-avatar-anim === 'css'` with a computed `animationName` equal to the state's authored value**
      (e.g. `fredo-idle-bob, fredo-idle-glow` on `idle`) — the poster path keeps its keyframe. After
      restore: digest matches, a reload returns the surface to `live` and `data-avatar-anim` reaches
      `'renderer'`.
  - **Control that MUST redden:** with the lever active, any sample where `data-avatar-anim` is
    `'renderer'` — a source computed from anything other than the applied `(render, motion)` pair would
    claim the mixer while no canvas exists.
  - **Edge:** restore is verified BEFORE any later live row runs (a stale lever poisons every
    subsequent row — paste the digest into the verdict); the `webglcontextlost` leg is the renderer-seam
    unit row (`useAvatarRenderer`), not this lever.

## F-AM-4 `[NEW]` (R2 / AC-1) — a live state change never moves the shell off `live`; a remount does

- **author: developer — `apps/ui/src/shared/components/fredo-avatar/__tests__/fredoAvatarShell.test.tsx`**
  (extend; the file exists and already owns the poster/live shell pins).
- [ ] F-AM-4: With the `fredoAvatarDoom.test.tsx:92-99` rig in place (stub
      `WebGL2RenderingContext`, stub `fetch`, `setAvatarRendererFactoryForTests`), render `FredoAvatar`,
      wait for `data-avatar-render === 'live'`, then re-render with a **changed `state`** and with a
      changed `streaming` prop; then unmount + remount.
  **Expected:** after both prop changes `data-avatar-render` is still `'live'` and the same canvas node
      is the same `HTMLCanvasElement` instance (`===`, captured before/after); the factory's create
      callback fired **once** for the mount; `setRender('poster')` was never reached (assert through the
      DOM, not a spy on React state). **Positive control in the SAME file:** after `unmount()` +
      `render()` the root reads `'poster'` before the asset resolves — a remount *is* a mount.
  - **Mutation that must redden it:** put a `key` on the shell (or otherwise re-create it) in the
    state-change path — the canvas instance changes and/or `data-avatar-render` dips to `'poster'`.
  - **Edge:** the change arrives in the same tick as `onReady`; a change while `reducedMotion` is
    stubbed true (the prop change must still not re-create the canvas).

## F-AM-5 `[NEW]` (R3 / AC-2) — the outgoing and incoming clips overlap (no cut)

- [ ] F-AM-5: Repeat the M-5 sweep (S1…S8) with M-2/M-3 on C-seat.
      **Population:** 8 transitions, every recorded frame; report per transition the number of
      **interior overlap samples** (`clipWeight > 0 && fromWeight > 0`) and the maximum overlap count.
  **Expected:** every transition reports **≥ 1 interior sample** with `clipWeight > 0 && fromWeight > 0`
      **and** that sample's `fromClip` equals the outgoing clip; `fromClip` is `''` again once the
      outgoing weight decays to 0. Reference budget: `CROSSFADE_SECONDS = 0.15` (`avatarRenderer.ts:79`)
      is 4.5 frame intervals at the 30 fps cap, so a settled fade yields ~4 interior samples; and
      0.15 s > `MAX_FRAME_DELTA_SECONDS = 0.1`, so a stalled frame cannot skip the overlap.
      **The boundary sample legitimately reads e.g. `0.22 / 0.78`** — do NOT require both weights > 0 in
      *every* sample (that reddens a correct build).
  - **Control that MUST redden (pre-change tree):** the remount disposes the mixer
    (`useAvatarRenderer.ts:269-278`), so a fresh mixer has no `previous` and `applyClip` applies the
    incoming at weight 1 with no `crossFadeFrom` (`avatarRenderer.ts:510-520`): every sample of every
    transition reads `fromClip === ''`, `fromWeight === 0`. Overlap count `0/8` → red.
  - **Second control (same evidence, no new drive):** `clipWeight` must reach ~1 and `totalWeight` return
    to ~1 after the fade — a permanently half-weighted clip is a different defect.
  - **Defect read:** the "cut" is `0` overlap samples. A too-short fade reads exactly one overlap sample
    at the boundary and `0` interior — count the interior only.

## F-AM-6 `[NEW]` (R4 / AC-2) — no neutral/rest frame between two live clips

- [ ] F-AM-6: On the same sweep's samples as F-AM-5, assert **every** sample from the change to the
      settle has `totalWeight > 0`, and that the first sample after the change already reports the
      **incoming** clip in `clip` (and the inner root's `data-avatar-clip` matches it).
  **Expected:** `0` samples with `totalWeight === 0`; `clip` equals the incoming clip from the first
      post-change sample onward (the capacity-600 ring at 30 fps makes a dropped frame visible as a
      gap in `t`, not as a zero).
  - **Control that MUST redden:** the pre-change tree reads `render === 'poster'` for the head of the
    window, with the clip absent from `data-avatar-clip` (`FredoAvatar.tsx:161`) and `clip === ''` in the
    probe — i.e. the window opens on **no mixer at all**. A hypothetical rest pose reads `totalWeight`
    of exactly `0`; the committed instrument pin (F-AM-7) writes a `totalWeight: 0` sample and asserts
    `read()` returns it, which is what proves this predicate can fail.
  - **Boundary that must NOT be read as neutral:** during the teleport's authored absent beat
    (`clip === 'teleport-out'`, `clipWeight > 0`) the *pose* is the clamped empty box
    (`avatarRenderer.ts:21-24`). "Nothing is drawn" there is authored geometry, not zero weight — a row
    that inverted this would fail a correct build (see F-AM-14 (iv)).
  - **Channel (G-538):** the zero-detection ability is plan-checkable through F-AM-7's committed pin;
    the live refutation ("no transition in this round produced a zero") **requires execution** — it
    lives in this row's probe numbers, not in any plan artifact.

## F-AM-7 `[NEW]` (R3 / R4 / R9 — the instrument) — the motion probe's contract

- **author: developer — `apps/ui/src/shared/components/fredo-avatar/__tests__/avatarMotionProbe.test.ts`** (new).
- [ ] F-AM-7: Assert the published contract of `avatarMotionProbe.ts`.
  **Expected (exact values — a different value is a fail, not a preference):**
      `AVATAR_MOTION_PROBE_GLOBAL_KEY === '__fredoAvatarMotionProbe'`; `window.__fredoAvatarMotionProbe`
      is the installed probe; `AVATAR_MOTION_PROBE_CAPACITY === 600` and `probe.capacity === 600`;
      `installAvatarMotionProbe()` called twice returns the **same object** (idempotent) and leaves
      `window.__fredoAvatarMotionProbe` unchanged; a sample's own field **set** deep-equals
      `{t, clip, fromClip, clipWeight, fromWeight, totalWeight, posterVisibility, posterOpacity, render}`;
      `read()` returns a **copy** — `read()[0].t = -1` does not change a later `read()` (and the entries
      are frozen / the array is not the live ring); after recording `601` samples `count() === 600` and
      `read()[0]` is the **2nd** written sample (oldest-first eviction, no reordering); a recorded
      `totalWeight: 0` sample is returned verbatim by `read()` (the non-vacuity pin F-AM-6 cites);
      `clear()` → `count() === 0` and a subsequent record is readable (the probe stays installed);
      `installAvatarMotionProbe()` with no DOM `window` neither throws nor creates a global.
      Record the executed test count.
  - **Mutation that must redden it:** capacity 599 or 601; `read()` returning the live ring (the
    post-mutation read shows `-1`); dropping the idempotence guard (a second install returns a new
    object); throwing on a DOM-less import.
  - **Edge:** recording before any install (must not throw and must not silently install a second
    probe — assert the observable you choose, and record it); a `NaN`/`Infinity` weight is passed
    through verbatim (the recorder is not a validator).
  - **Non-goal, asserted absently:** the module must import cleanly with no DOM (SSR/jsdom) — the same
    case covers it.

## F-AM-8 `[NEW]` (R5 / AC-3) — the wrapper carries the animation source, and it flips with the shell

- **author: developer — `apps/ui/src/shared/components/companion/__tests__/CompanionEntity.motionContinuity.test.tsx`** (new).
- [ ] F-AM-8: With the `fredoAvatarDoom.test.tsx:92-99` rig, render the entity and read the
      `.fredo-companion-avatar` wrapper's `data-avatar-anim` at three moments: before the renderer is
      live, after `data-avatar-render === 'live'`, and with reduced motion stubbed true.
  **Expected:** `'css'` before the first report (the mount starts on the poster); `'renderer'` once
      `data-avatar-render === 'live'` **and** `data-avatar-motion === 'play'`; `'css'` under reduced
      motion (`resolveAvatarMotion` → `'still'`, `avatarClips.ts:154` — so the source is `'css'` by
      construction) **and** for `talk` while not streaming (`avatarClips.ts:155` — the live-but-still
      surface, whose `[data-state='talk']` pulse is load-bearing, `companion.css:31-34`). The attribute
      is written by the **same JSX element** as `data-state` (`CompanionEntity.tsx:2482-2508`), so no
      read may ever see one without the other; assert both are present in the same `getAttribute` pair.
  - **Mutation that must redden it:** write the attribute unconditionally as `'renderer'`; omit it
    (initial-state leg); drive it from `status.render` alone (the reduced-motion / live-still legs).
  - **Edge:** Doom engaged (the armour keeps the same source, `'renderer'`); a teleport in flight (the
    source must not flip to `'css'` mid-pair — F-AM-14 (v)).
  - **Do NOT assert `animationName` here.** jsdom does not resolve the shipped stylesheets, so a
    computed-`animationName` assertion in this file is a false pin. The selector contract is F-AM-9 and
    the computed reading is F-AM-10 (live).

## F-AM-9 `[NEW]` (R5 / R6 / AC-3) — the source resolver's truth table and the CSS selector gate

- **author: developer — `apps/ui/src/shared/components/fredo-avatar/__tests__/avatarAnimationSource.test.ts`** (new).
- [ ] F-AM-9 **leg (a) — the resolver.** Assert `resolveAvatarAnimationSource` over the full 2×2:
      `('live','play') → 'renderer'`; `('live','still') → 'css'`; `('poster','play') → 'css'`;
      `('poster','still') → 'css'`; and `AVATAR_ANIMATION_SOURCE_ATTRIBUTE === 'data-avatar-anim'`.
  **Expected:** the four cells exactly as written; the type `AvatarAnimationSource` is exactly
      `'renderer' | 'css'` (a `@ts-expect-error` case for a third value compiles red).
  - **Mutation:** return `'renderer'` for `('live','still')` (reddens leg (a) and the live F-AM-10).

- [ ] F-AM-9 **leg (b) — the `companion.css` gate (source-level absence).** Read the shipped stylesheet
      text (`fs.readFileSync(new URL('../../companion/companion.css', import.meta.url), 'utf8')` — the
      test lives in `fredo-avatar/__tests__/`, so the relative path climbs two levels to
      `shared/components/`).
  **Expected:** the **nine** state animation rules each carry `[data-avatar-anim='css']` in their
      selector, keyed on exactly these state ids: `idle, talk, teleport-out, teleport-in, thinking,
      joking, happy, playful, error`; the three reduce-block animation rules carry the same qualifier;
      the **set** of `data-state='…'` values appearing anywhere in the file is exactly those nine (no new
      `[data-state='<emotion>']` rule — `fredo-avatar/regression.md` **R-AV-12** clause (c)); the
      `@keyframes` names `fredo-talk-pulse`, `fredo-teleport-out-motion`, `fredo-teleport-in-motion`,
      `fredo-thinking-ponder`, `fredo-joking-jiggle`, `fredo-happy-bounce`, `fredo-playful-wobble`,
      `fredo-error-shake`, `fredo-teleport-out-fade`, `fredo-teleport-in-fade` are all still declared
      (gate, do not delete); `.fredo-cursor`'s rule is untouched (it is the speech-bubble cursor, out of
      scope).
  - **Mutation that must redden it:** condition only eight of the nine; delete a keyframe; add a tenth
    `[data-state='…']` selector; leave `.fredo-avatar-idle`'s unconditional rule behind (leg (c)).
  - **Edge:** the reduce-block qualifier is **strictly redundant** (reduce ⇒ `still` ⇒ `css`) — assert it
    is present for consistency and do NOT assert that removing it changes behaviour.

- [ ] F-AM-9 **leg (c) — the `fredoAvatarIdle.css` gate (the third surface) moves to ST-3's own file**, so
      it can be green in the sub-task whose CSS it pins:
      **author: developer — `apps/ui/src/applications/home/components/launcher/__tests__/LauncherShell.mascotMotion.test.tsx`** (new, ST-3).
      Same text read over `new URL('../../../../../shared/components/fredo-avatar/fredoAvatarIdle.css', import.meta.url)`
      (five levels up from `__tests__` to `src/`; or the equivalent `?raw` import), plus the wrapper assertion.
  **Expected:** the unconditional `.fredo-avatar-idle` bob+glow rule **and** the three state rules
      (`thinking`, `happy`, `playful`) **and** the four selectors inside the reduce block all carry
      `[data-avatar-anim='css']`; the two `@keyframes` this file owns (`fredo-idle-bob`,
      `fredo-idle-glow`) are still declared with their shipped bodies. **And** with the companion OFF, the
      rendered `.fredo-avatar-idle` wrapper carries `data-avatar-anim` with value `"css"` before the
      avatar's first render status report, and `"renderer"` once the shell reports
      `render === 'live' && motion === 'play'` (supply the live path the way
      `fredo-avatar/__tests__/fredoAvatarDoom.test.tsx:92-99` does: a `WebGL2RenderingContext` stub, an
      asset `fetch` stub and `setAvatarRendererFactoryForTests`; `LauncherShell.tsx:1784` is the wrapper).
  - **Mutation:** condition the `thinking`/`happy`/`playful` rules but not the base `.fredo-avatar-idle`
    rule — the mascot double-animates exactly as today → red. Leave the attribute off the wrapper → red.
  - **Edge (RE-CUT #3286):** the launcher's product selection is `idle`/`thinking`/`happy` **plus any
    of the 16 `FREDO_IDLE_POOL` members on the 12 s rest beat** (`LauncherShell.tsx:687-690` + the
    rest-variety cadence) — do not manufacture the six activity-only states here; `.opencode/tests/avatar-motion/`
    F-AM-10 reads the live computed values on this path.

## F-AM-10 `[NEW]` (R5 / R6 / AC-3) — the computed animator reading on the running app

- [ ] F-AM-10: On each of the three mount paths (M-4), drive the nine keyframed states plus both
      teleports (M-5 recipes + the Ctrl+right-click pair) and read M-3 on the wrapper.
      **Population:** 3 paths × 11 readings; report every `(path, state, data-avatar-anim, animationName,
      getAnimations().length)` tuple, including the ones that read `css`.
  **Expected:** wherever `data-avatar-anim === 'renderer'` → computed `animationName === 'none'` **and**
      `getAnimations()` contains **no `CSSAnimation`** — including `teleport-out` and `teleport-in`.
      Wherever it is `'css'` → the shipped value: `idle` `fredo-idle-bob, fredo-idle-glow` 2.4 s;
      `talk` `fredo-talk-pulse` 0.9 s; `thinking` `fredo-thinking-ponder` 2.8 s; `joking`
      `fredo-joking-jiggle` 0.45 s; `happy` `fredo-happy-bounce` 0.6 s; `playful` `fredo-playful-wobble`
      1.8 s; `error` `fredo-error-shake` 360 ms `1 forwards`; `teleport-out`/`teleport-in`
      `fredo-teleport-out-motion`/`fredo-teleport-in-motion` 400 ms `1 forwards`.
  - **Control in the same read (both directions):** the `css` tuples are the negative control — a row
    that reports `none` everywhere cannot pass, because a `css` reading of `none` is exactly the
    "cleanup that deleted the poster path's motion" defect. The `renderer` reading of an authored name
    is the "layered, not removed" defect AC-3 forbids.
  - **Defect read:** today's tree reports the **authored** name on **both** readings (the keyframes are
    unconditional) — so pre-change this row is `11/11` wrong on the renderer side.
  - **Channel (G-538):** this one **requires execution**; the refutation lives in the read tuple, not in
    any plan artifact.
  - **Edge (RE-CUT #3286):** a rest-beat `FREDO_IDLE_POOL` draw landing mid-read (a FAILED DRIVE —
    re-read in the ≈10.67 s resting-idle window); the teleport read must be taken mid-window, not
    after the settle.

## F-AM-11 `[NEW]` (R5 / R6 / AC-3) — the wrapper moves only on the `css` path

- [ ] F-AM-11: With the pointer still (record it), rAF-sample `getComputedStyle(wrapper).transform` for
      ≥ 20 frames (≥ 2 s, one full 2.4 s idle cycle if you can) in each of: (i) `idle` under
      `data-avatar-anim="renderer"`; (ii) `idle` under `"css"` (poster path via the asset lever, or the
      L1 mascot on a poster host); (iii) `talk` **not** streaming on C-seat (live-but-still → `css`).
  **Expected:** (i) `transform` is `none` (or the identity matrix) at **every** sample — all
      whole-element motion is inside the canvas; (ii) `transform` **varies** across the cycle and
      returns (the shipped bob is provably retained); (iii) same as (ii) — the live-still talk pulse is
      load-bearing, so `none` here is a FAIL.
  - **Control that MUST redden:** the pre-change tree reads a varying `transform` in (i) — the doubled
    animator — while the canvas also animates (capture the same window; the visual receipt pairs the two).
  - **Edge:** a pointer move mid-sample writes `style.translate`/`style.rotate` (parallax,
    `useAvatarParallax.ts:59-62`) — it must not appear in `transform`; if it does, that is a finding,
    not a re-sample. Reduced motion suppresses both (F-AM-12).

## F-AM-12 `[NEW]` (R7 / AC-4) — reduced motion: a still frame in the live canvas, no mood keyframe

- [ ] F-AM-12 **leg (a) — the source under reduce (committed):** F-AM-9 leg (a)'s
      `('live','still') → 'css'` cell + leg (b)'s reduce-block assertions. No live flip exists
      (G-053: the driver cannot set `prefers-reduced-motion`), so this leg is the jsdom/static half and
      is declared as such.
- [ ] F-AM-12 **leg (b) — the still comes from the LIVE canvas, not the poster (retained):** with the
      jsdom stub (`matchMedia('(prefers-reduced-motion: reduce)') → {matches:true}`), render
      `FredoAvatar`: `data-avatar-motion === 'still'`, `data-avatar-render === 'live'`, the poster layer
      `visibility: hidden`, exactly **ONE** renderer draw and **zero** RAF ticks after it. The owning
      durable row is `fredo-avatar/functional.md` **F-AV-4** (jsdom, retained verbatim by this spec) and
      `apps/ui/src/shared/components/fredo-avatar/__tests__/useAvatarRenderer.reducedMotion.test.tsx`
      (committed).
- [ ] F-AM-12 **leg (c) — one still per resolved pose, and the ONLY time-based motion is the teleport
      fade:** leg (d) of F-AM-9 already pins the reduce block; here read the still's own weights once.
  **Expected:** `clipWeight === 1` and `totalWeight > 0` on the still path. **Do NOT assert
      `fromWeight === 0` or `totalWeight === 1`:** `drawStillFrame` calls `setEffectiveWeight(1)` →
      `stopFading()` on the **incoming** action only (`three/src/animation/AnimationAction.js:276-285`),
      so the outgoing action's `fadeOut` scheduled by `applyClip` (`avatarRenderer.ts:518-520`) survives
      and the predicted reading is `clipWeight === 1` **and `fromWeight === 1`** (a blend of two
      `t = 0` poses). **Record the observed pair in the receipt**; a row demanding a clean single pose
      would redden a correct build.
  - **Named out-of-scope observation (do not fix here, do not fail on it):** that two-pose blend on the
    still path is **pre-existing** shipped behaviour, explicitly outside this spec's non-goals; R7's
    letter is *a still frame per resolved pose, no mood keyframe animation*. If the blend becomes visible
    as a wrong pose, record it as a PO/asset finding with this row as the trace — never a source edit
    in this slice.
  - **Edge:** `talk` streaming AND not streaming under reduce; a one-shot must not loop
    (`clampWhenFinished`); the teleport degrades to the two 400 ms opacity fades and nothing else.

## F-AM-13 `[NEW]` (R8 / AC-4) — the poster's first paint does not fade in from empty

- [ ] F-AM-13: Arm an in-page rAF recorder on `[data-avatar-poster-layer]` **before** the poster mount
      (companion OFF→ON, or the asset lever), sampling per frame
      `{t, inlineOpacity: el.style.opacity, computedOpacity: getComputedStyle(el).opacity,
      visibility: getComputedStyle(el).visibility, bodyOpacity: getComputedStyle(body).opacity}` until
      the first `live` sample. Capture `am-ac4-poster-first-paint` on the first painted frame.
  **Expected:** the **first** recorded sample reads `visibility: 'visible'` and
      `computedOpacity: '1'`; there is **no** sample with a computed opacity strictly between `0` and `1`
      (no fade-in — "a fade from empty IS the blank seat the criterion forbids",
      `AvatarPoster.tsx:30-36`); the body fill (`[data-avatar-poster-body]`) may legitimately stay at
      `0` until its mask decodes (`AvatarPoster.tsx:122`) and flipping within the window is not a FAIL.
  - **Control that MUST redden:** a fade would show a first sample at `0` plus ≥1 fractional sample; and
    today's `transition: opacity …` is present **only** while handoff-phase (`AvatarPoster.tsx:105), so
    the poster-phase read must show `transition: 'none'` — record it, since a transition on the poster
    phase is the defect's mechanism.
  - **Edge:** the asset already cached (module scope) still paints instantly; a remount mid-handoff.

## F-AM-14 `[NEW]` (R9 / AC-4) — the teleport PAIR: the new explicit post-change assertion

- [ ] F-AM-14: **Same-window pair (C-seat and C-overlay), 3 runs each.** Before the gesture stamp the
      wrapper: `window.__qaPairNode = wrapper; wrapper.dataset.qaPairMark = '<nonce>'`. `clear()` the
      probe, Ctrl+right-click, wait for `data-state === 'idle'` (the entity timer,
      `ANIM_DURATION['teleport-in'] + 50`, `CompanionEntity.tsx:1134-1139`), then read the probe AND the
      live node.
  **Expected — all five, per run:**
      **(i) DOM identity stable:** the current `.fredo-companion-avatar` **is** `window.__qaPairNode`
      (`===`) and still carries the nonce; the inner `[data-avatar-render]` node is likewise the same
      instance and the `[data-avatar-canvas]` node is the same element (a remount loses all three).
      **(ii) No poster frame at either transition:** every sample of the pair reads
      `posterVisibility === 'hidden'`, `posterOpacity === '0'`, `render === 'live'`.
      **(iii) Weighted across the pair:** `totalWeight > 0` at **every** sample; `clip` reaches
      `'teleport-in'` and at least one sample of the arrival reads `fromClip === 'teleport-out'`.
      **(iv) The out-clip clamps on the empty box:** ≥ 1 sample reads `clip === 'teleport-out'` with
      `clipWeight > 0` **and** `fromWeight === 0` (the authored absent beat — the pose is the clamped
      empty box, `avatarRenderer.ts:21-24`), and the wrapper's `left`/`top` change **between the last
      out-clip sample and the first in-clip sample** (the reposition happens while nothing is drawn).
      **(v) The source does not flip mid-pair:** `data-avatar-anim === 'renderer'` at every read of the
      pair (sampled before the gesture, at the absent beat, and after arrival).
      Population: `2 paths × 3 runs = 6` pairs; report per run the sample count, the overlap count, the
      absent-beat sample count, and the `(left, top)` before/after.
  - **Control that MUST redden (pre-change tree):** three independent failures on the same run — (i) the
    wrapper node is **new** (`startTeleportIn` → `playAnim('teleport-in')` at `CompanionEntity.tsx:1132`
    bumps `animKey`), (ii) the destination mount presents the poster
    (`render === 'poster'` samples at the head of the arrival), (iii) the in clip is applied at weight 1
    with `fromClip === ''` (fresh mixer, no `crossFadeFrom`).
  - **Defect reads, named:** a replayed out clip = `clip` re-enters `'teleport-out'` after leaving it
    (forbidden — replaying a clamped dissolve loops it); a snap = `fromClip === ''` at the in apply; a
    "doubled" pair = a wrapper `transform` sample inside the pair window (F-AM-11's predicate) while the
    dissolve also runs; a permanent backdrop = any `visible` poster sample after the arrival settles.
  - **Edge:** a second Ctrl+right-click **during** the out window re-arms the entity timer
    (`startTeleportOut` calls `clearTimer`) but must **not** restart the clamped out clip — the absence
    simply lasts longer and the arrival still runs (UI/UX §4). A cross-window teleport is a **different**
    case: the destination is a mount, so the poster legitimately paints its first frame + the 150 ms
    handoff (F-AM-19) — do not fold it into this row.

## F-AM-15 `[NEW]` (R10 / AC-5) — one renderer survives an ordinary state change

- [ ] F-AM-15: Stamp the wrapper nonce and capture `window.__qaCanvas = document.querySelector('[data-avatar-canvas]')`,
      then drive `idle → talk → thinking → idle`; re-read both after each settle.
  **Expected:** the wrapper is the same node with the nonce intact; `window.__qaCanvas` **is** still the
      current canvas node (`===`) and `document.querySelectorAll('[data-avatar-canvas]').length === 1`
      at every step (a disposed renderer creates a new canvas and, briefly, two). `data-state` tracks the
      resolved state and `aria-label` equals `Fredo companion -- <state>` at every step.
  - **Control that MUST redden (pre-change):** a new canvas instance after the first change means a new
    renderer + mixer — the exact AC-5 defect, and it is what makes F-AM-5's overlap counts `0`.
  - **Edge:** a change while the handoff is running; a change with Doom engaged (the armour must not
    force a second canvas).

## F-AM-16 `[NEW]` (R11 — the adjudicated CONTINUE contract) — a same-value re-entry continues, never replays

- [ ] F-AM-16: Three re-entrant drives, each with the wrapper nonce stamped and the probe `clear()`ed
      immediately **after** the re-entry is fired: **(a)** a second joke click **during** a joke
      (the single-in-flight guard returns before any rendering call, `CompanionEntity.tsx:1214`);
      **(b)** `talk` after `talk` across two turns (send, settle, send again);
      **(c)** a replaced ambient message that keeps `greeting` (the mid-greeting replacement path,
      `FredoCompanion.newStates.test.tsx:373` precedent).
  **Expected — all four, per drive:**
      **(i)** the wrapper is the **same node** (`===`, nonce intact) and the canvas node is unchanged;
      **(ii)** `clip` is **unchanged** and `fromClip === ''` at **every** sample of the window after the
      re-entry — no transition was pushed (a push calls `reset()` + `crossFadeFrom`, which necessarily
      populates `fromClip`);
      **(iii)** `totalWeight` stays within ±0.1 of its pre-entry value at every sample (no reset to 0,
      no re-fade);
      **(iv)** on the `css` path, `wrapper.getAnimations()` returns the **same count** of `CSSAnimation`
      objects and each `startTime` is **unchanged** after the re-entry (a CSS restart creates a *new*
      animation object with a fresh `startTime`; this is the direct restart detector for the keyframe
      half).
      Population: 3 drives × 2 surfaces (C-seat, C-overlay) = 6; report per drive the sample count, the
      animation `startTime` pair, and (from the `data-state` read) the resolved state before/after.
  - **Why (ii)+(iii) are sufficient for the mixer half — stated so the row is not read as vacuous:** the
    published probe exposes no action-time field, so continuation is proven by the **absence of a push**
    (no `reset()`, no fade, unchanged clip) plus `mixer.update(delta)` running on one uninterrupted
    `requestAnimationFrame` (`avatarRenderer.ts:475-487`). Nothing else can move the action's time.
  - **Control that MUST redden (pre-change tree):** `playAnim` bumps `animKey` on a same-value write
    (`CompanionEntity.tsx:1013-1016`), so the wrapper node is **new** (i fails), the poster re-presents
    (ii fails via a `poster`/`visible` sample), and the CSS animation restarts with a fresh `startTime`
    (iv fails). Three of the four legs discriminate the defect without needing the mixer's clock.
  - **Boundary that must NOT be read as "nothing ever replays":** see F-AM-17. A re-entry that passes
    **through** a different state is an ordinary transition.
  - **Edge:** a re-entry that arrives while a teleport is in flight is **suppressed**, not continued
    (the teleport owns the state, `CompanionEntity.tsx:1021-1024`) — record it as suppressed; a re-entry
    under reduce (`still`) must not restart the keyframe either.

## F-AM-17 `[NEW]` (R11 boundary) — a re-entry that passes THROUGH a state is a real transition

- [ ] F-AM-17: Drive `happy → idle → happy` (two completed jokes, letting the first hold release), and
      an emotion that is re-declared after its hold released. Probe-window both changes.
  **Expected:** both are **ordinary transitions**: each records samples with `fromClip` equal to the
      outgoing clip and ≥ 1 interior sample with both weights > 0 (F-AM-5's predicate), `data-avatar-clip`
      changes twice, and the second `happy` begins at **frame 0** (the clip was re-applied after leaving
      the state — its first pose differs from the pose held immediately before the release; state the
      basis of your pose comparison, e.g. the phase-sheet sample or the computed canvas capture).
  - **Control that MUST redden:** an implementation that suppressed *every* re-application of a state id
    (the over-read of R11) records **no** transition here → red. This is the row that keeps
    "no replay" from being over-generalised.
  - **Edge (RE-CUT #3286):** the second joke while the first reply is still on screen (the in-flight
    guard, not this row); a rest-beat `FREDO_IDLE_POOL` draw landing between the two (a FAILED DRIVE —
    re-drive in the resting-idle window).

## F-AM-18 `[NEW]` — the source-level absence proof (static), with its allowlist

- [ ] F-AM-18: Grep the **product tree** (`apps/ui/src/**`, excluding `__tests__`, `__mocks__`,
      `*.test.*`) and the shipped stylesheets. Report the scanned file count, the excluded count and the
      tree you ran in (G-441).
  **Expected:**
      **(a)** `animKey` — **zero** hits; `setAnimKey` — **zero**; `key={animKey}` — **zero** (the
      remount is deleted, not commented out).
      **(b)** `data-avatar-anim` appears in exactly the two consumer wrappers plus the
      `avatarAnimationSource.ts` module and no third writer; it does **not** appear in
      `FredoAvatar.tsx` (the `[data-avatar-render]` root is the shell's probe surface — a motion-source
      attribute there would be a second authority for a fact the consumer owns, #2850).
      **(c)** `docs/ARCHITECTURE.md` no longer contains "whole-element motion stays on the consumer
      wrapper"; the `:1006` module map names `avatarAnimationSource.ts` and `avatarMotionProbe.ts`
      (ST-4's doc sync landed).
  - **Allowlist (G-431 — enumerate the instrument, or the suite scores a hit against itself):**
    `.opencode/tests/avatar-motion/**` (this file's F-AM-18 quotes every banned token),
    `.opencode/tests/fredo-avatar/**`, `.opencode/tests/companion/**`, `.opencode/tests/launcher/**`
    (the re-cut durable rows quote them), and `.opencode/tmp/3283/**` (the round's plan/verdict drafts).
    A hit outside the allowlist in a non-test product file is a FAIL; a hit **inside** the allowlist is
    compliance, not a finding.
  - **Non-vacuity control:** plant `const animKey = 1` in a scratch copy of a product file and confirm
    the scan REPORTS it (a scan that cannot find a planted token proves nothing).
  - **Edge:** a pointer sentence that merely NAMES `animKey` inside a product comment is a hit — the
    comment is retired by ST-2 and must go with the code (judge by whether the token is executable
    **or** explanatory; an explanatory survivor is a review nit, not a FAIL — record which you found).

## F-AM-19 `[NEW]` (R2 boundary — the row that stops a correct build being failed) — the poster IS
presented on a mount, including a cross-window arrival

- [ ] F-AM-19: Two drives: **(a)** open a new window / toggle the companion OFF→ON / (HMR if available);
      **(b)** a cross-window teleport arrival into a window that has not hosted Fredo.
  **Expected:** **(a)** the poster is presented for the first frame and the 150 ms handoff runs — this is
      a **mount**, `render` starts at `'poster'` (`useAvatarRenderer.ts:209`) — then `live`;
      **(b)** the destination overlay paints the poster on its first frame, the handoff runs, and
      `teleport-in` is applied at weight 1 with no previous action (`applyCurrentInputs`,
      `useAvatarRenderer.ts:227-234`) — **legitimate**: the destination is newly hosted
      (`FredoCompanion.tsx:123-134`). After the handoff ends, **no** sample may read
      `posterVisibility === 'visible'`.
  - **Control that MUST redden:** the same read after the handoff — a poster back under the live canvas
    is the permanent-backdrop defect (F-AV-18 (a) is the visual half); and any sample **during** a
    same-window state change that shows the poster (that is F-AM-1's defect, not this row's licence).
  - **Why this row exists:** AC-1 forbids the poster when a **state change causes** it, not when it
    appears. "The poster must never appear after the first paint" is unsatisfiable and would redden a
    correct build on every window open — do not write that as a criterion anywhere.
  - **Edge:** leaving a window from the home seat drops the seat synchronously with no out motion
    (`FredoCompanion.tsx:143-151`, unchanged); leaving from the away overlay plays the out clip live and
    then unmounts (the node is removed, not swapped — the poster is never presented there).
