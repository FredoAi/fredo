# Wireframe — Regression

> "Must not change" baseline for the **Wireframe** domain, first seeded at Spec #3070
> (Slice 1). Run on every testing phase that touches the hotkey element model, the launcher
> app registry, the Companion skill registry, the theme contract, or the settings shell.
>
> **Verification policy: live.** Each row carries a live webview receipt + an uploaded capture
> (document state, not telemetry — no `telemetry_spans` receipt is expected for this feature).
> A static-only PASS fails closed.

## Must NOT change

- [ ] **R-1 (control identity correctness — the highest-risk regression).** No control is
      published twice for one concern. **Expected:** the strip's eight testid constants
      (`components/wireframeControlIds.ts`) each render the row set they name exactly once per
      concern — 12 `wireframe-arrange-item` rows behind `wireframe-arrange`, 4
      `wireframe-file-item` rows behind `wireframe-file-menu`, 5 `wireframe-view-item` buttons
      under `wireframe-view-controls`, plus `wireframe-undo` / `wireframe-redo` — with no
      duplicated accessible name inside one popup and no console throw on mount
      (`wireframePointerControls.test.tsx` is the committed pin). Cross-ref
      `.opencode/tests/navigation-retirement/functional.md` Q-19.
- [x] **R-2 (unfocused windows stay inert).** With Wireframe closed, every other application's
      pointer surface is unchanged and text-entry suppression still passes characters through
      verbatim. Cross-ref `.opencode/tests/terminal/`.
- [ ] **R-3 (pointer strip contract).** The 23 strip controls are `Tab`-reachable chrome: each
      renders label + icon with no key chip and no `(hotkey)` suffix, the two history controls
      disable on an empty stack, and the three platform chords
      (`shared/window-system/platformChords.ts`) are the ONLY keyboard surface — a chord suppresses
      itself inside a terminal, modal or text-entry control
      (`shared/window-system/chordSuppression.ts`, precedence `terminal > modal > text-entry >
      none`) and never reaches an application command. Cross-ref
      `.opencode/tests/navigation-retirement/functional.md` Q-19.
- [ ] **R-4 (launcher grid).** The launcher shows the `Wireframe` tile via the eager glob
      (`allApplications.ts:5`) with NO `Home.tsx`/registry edit; the tile set equals
      `SHOWABLE_FEATURES` names + Wireframe; `dedupeByApplicationId` first-wins still holds;
      query filter, arrow-key nav (clamp, no wrap), Enter/Space open and every other tile's
      `aria-label` are unchanged.
      Cross-ref `.opencode/tests/launcher/` R-33/R-36/R-7 and `.opencode/tests/app-icon/`.
- [ ] **R-5 (Companion skills).** `open_app`, `close_app`, `doom_mode` behave identically, and that
      is the WHOLE offer: the ZERO-argument `companion_skill_registry()` (`status.rs:691-693`) returns
      exactly those three static skills in that order, pinned by
      `the_turn_offer_is_exactly_the_three_static_skills` (`status.rs:1462`) and byte-compared by
      `tests/companion_offer_static_only.rs:147`. There is no wireframe skill and no
      `with_app_control_doom_and_wireframe` / `... doom_mode, wireframe` order; one listener per
      skill; the 35 catalog ids run through the pointer strip and the app's own listener.
      Cross-ref `.opencode/tests/companion/` R-50..R-52 and `.opencode/tests/doom-mode/`.
- [ ] **R-6 (theme contract).** No hardcoded hex/`rgba(`/`hsla(` and no `var(--x)NN`
      alpha-append enters the new files; `allowlist.ts` gains no entry; Konva colours resolve
      from theme CSS vars at paint time and re-resolve on preset/accent change.
      Cross-ref `.opencode/tests/theming/` R-7 and `.opencode/tests/theme-contract/`.
- [ ] **R-7 (settings shell).** `SettingsSurface.tsx` carries no Wireframe edit; `hasSettings=false`
      for Wireframe so no settings nav item/section appears; the surviving sibling static sections
      (Companion, Appearance, Telemetry, Apps, Background capture, Database, Layout, Installed
      applications, Credits — `Fredo Setup` retired by #3468) are functionally unchanged.
      Cross-ref `.opencode/tests/settings/` R-11/R-12 and `.opencode/tests/companion/` R-31/R-32.
- [ ] **R-8 (persistence medium).** The document is a FILE — no `application_store_*` row, no
      settings KV, no RTDB row is written for canvas/document state. A DB-row assertion for
      AC4 is invalid; the only writes are the per-command file seams
      (`FREDO_WIREFRAME_SAVE_PATH` / `_OPEN_PATH` / `_EXPORT_PATH`, falling back to the shared
      `FREDO_WIREFRAME_FILE_PATH`), each of which writes only its own artefact — the export
      must never land on the document path. `FREDO_WIREFRAME_CANCEL=1` and
      `FREDO_WIREFRAME_FAIL_FILE=1` write NOTHING.
      Cross-ref `.opencode/tests/postgres-only-persistence/`.
- [ ] **R-9 (startup bundle).** `allApplications.ts` is an eager glob, so the entry chunk must
      not grow by the canvas library: `konva`/`react-konva` stays behind `React.lazy` and is
      emitted in its own chunk; the app opens fine when that chunk loads.
- [ ] **R-10 (console / loops).** No `Maximum update depth exceeded`, `Uncaught` or `Error:`
      across app open/close, selection churn, 50 drags, theme switches and repeated undo/redo
      (AGENTS.md #523 — no effect keyed on an array `.length` or a fresh object).
- [ ] **R-11 (build + CI parity).** `pnpm --filter @fredo/ui build` exit 0 zero TS errors;
      `pnpm --filter @fredo/ui test:run` green; `pnpm --filter @fredo/tauri build:webview`
      exit 0 (served host); `cargo check --manifest-path apps/tauri/src-tauri/Cargo.toml
      --locked`, `cargo clippy --manifest-path apps/tauri/src-tauri/Cargo.toml --locked --
      -D warnings`, `cargo nextest run --manifest-path apps/tauri/src-tauri/Cargo.toml
      --locked` green; no assertion weakened/disabled (G-125).
- [ ] **R-12 (no new platform surface).** No new Tauri capability/plugin, no `global-shortcut`
      registration, no OS-wide hotkey, no new persisted settings key; `Cargo.lock` changes
      only if a Rust dependency is genuinely added (`rfd` is already vendored).

## Overlapping prior-feature suites (run alongside)

- `.opencode/tests/navigation-retirement/` — the retirement programme's own suite: the pointer
  reachability, the three chords + `Tab` hand-off, and the app-local bounded history.
- `.opencode/tests/companion/` — the companion offer → `llm-skill-call` → honest reply,
  and the existing `open_app`/`close_app` rows.
- `.opencode/tests/launcher/` — the app grid, tile set, keyboard nav, open lifecycle.
- `.opencode/tests/settings/` — the settings shell and its section contract.
- `.opencode/tests/theming/` + `.opencode/tests/theme-contract/` — token → CSS var → theme.
- `.opencode/tests/doom-mode/` — the `doom_mode` skill that shares the registry.

## Round 1 result — 2026-10-21

- **R-1 (duplicate guard) UNVERIFIED (historical #3070)** — the then-shipped wireframe element
  keys never mounted (the app crashed at canvas mount), so the collision surface could not be
  observed live. The unit pin (`featureHotkeyKeys.test.ts`) was green. (P5/P8 replaced this with
  the declaration rule V-07.)
- **R-2 (retained bare-key dispatch) UNVERIFIED (historical #3070)** — no driver pass that
  round; the wireframe keys were absent so a bare-key pass-through could not be contrasted.
- **R-3 (bar contract) UNVERIFIED** — same cause (editor never mounts).
- **R-4 (launcher grid) PASS (partial)** — the launcher renders `gridcell Wireframe` →
  `button Wireframe` through the eager glob with no `Home.tsx` edit; the grid set is intact.
  Keyboard-nav/aria rows of `.opencode/tests/launcher/` were not re-run.
- **R-5 (Companion skills) UNVERIFIED** — the `open_app` skill resolves `Wireframe` and opens
  the window (live receipt: `window.__TAURI__.event.emit('llm-skill-call', …)` → the app
  window opened), but the round trip cannot complete because the editor crashes.
- **R-6 (theme contract) PASS (static)** — zero `#rrggbb` / `rgb(` / `rgba(` / `hsl(` literals
  and zero `var(--x)NN` alpha-append in `apps/ui/src/applications/wireframe/**`;
  `allowlist.ts` contains no wireframe entry; `canvasPalette.test.ts` + `rawColorScan.test.ts`
  green.
- **R-7 (settings shell) PASS (static)** — `SettingsSurface.tsx` untouched; the app declares
  `hasSettings=false`; no wireframe nav item in the settings surface.
- **R-8 (persistence medium) PASS (static)** — the document is a user FILE; no
  `application_store_*` call and no RTDB row in the wireframe sources.
- **R-9 (startup bundle) PASS (build receipt)** — `konva`/`react-konva` land in
  `assets/WireframeCanvasImpl-BMlK6N31.js` (307.43 kB), separate from the entry
  `assets/index-BPAunTLj.js` (2,903.09 kB). The "opens fine when that chunk loads" half is
  FAILED by the mount crash.
- **R-10 (console) FAIL** — the open raises `Uncaught InvalidStateError` (see
  `functional.md` → Round 1 result).
- **R-11 (build + CI parity) PASS with the nextest substitution disclosed** — build ✓,
  test:run ✓ (3051), contrast:gate ✓, cargo check ✓, cargo clippy ✓ (all zero warnings).
- **R-12 (no new platform surface) PASS (static)** — no new capability/plugin, no
  `global-shortcut` registration; `Cargo.lock` unchanged (canvas deps are UI-side only).

## Round 2 result — 2026-10-21

- **R-1 (duplicate guard) PASS (historical #3070, round 2)** — no duplicate-marker or
  duplicate-error surface appeared with Wireframe focused, unfocused or in the standalone
  `app-wireframe` window; 22 mounted legacy keys; no console duplicate throw.
- **R-2 (retained bare-key dispatch) PASS (historical #3070, round 2)** — with Wireframe
  unfocused its legacy element keys were absent (count 22→0) so a bare key could not reach it;
  the toolbar controls stayed visible/clickable. (P5 deleted the toolbar.)
- **R-3 (bar contract) PASS (historical #3070, round 2)** — 22 legacy bar rows; rows
  disappeared on unfocus; the bar never took focus.
- **R-4 (launcher grid) PASS** — the Wireframe tile renders/opens through the eager glob with
  no `Home.tsx` edit; `Enter`/tile activation open the editor.
- **R-5 (Companion skills) PASS** — `open_app` opened Wireframe three ways, `close_app_window`
  returned `true` for the standalone window, one reply per request; all 25 wireframe ids are
  invocable through the one `llm-skill-call` path (F-43/F-44a–c). `doom_mode` not re-run.
- **R-6 (theme contract) PASS** — zero colour literals / alpha-append in the new sources
  (including the boundary + placeholder); no `allowlist.ts` entry; palette re-resolved on the
  theme switch (accent + page pixels changed).
- **R-7 (settings shell) PASS** — `SettingsSurface.tsx` untouched; no Wireframe section.
- **R-8 (persistence medium) PASS** — the only writes are the three file seams; no DB/settings/
  RTDB write; CANCEL wrote nothing; FAIL_FILE wrote nothing.
- **R-9 (startup bundle) PASS** — `WireframeCanvasImpl-wT5Qv7JC.js` (307.81 kB) is its own
  chunk; the lazy chunk loaded and painted in every host.
- **R-10 (console / loops) PASS** — no `Maximum update depth exceeded`/`Uncaught`/`Error:`
  after drags, resizes, 30 zooms, a theme switch and Companion traffic.
- **R-11 (build + CI parity) PASS (with disclosed omissions)** — build ✓ (2832 modules),
  test:run ✓ (3056), contrast:gate ✓ (46), cargo check ✓ zero warnings; clippy/nextest/
  build:webview not re-run this round (round 1 green; no Rust change in the fix commit).
- **R-12 (no new platform surface) PASS (static)** — unchanged from round 1.

## Round 3 result — 2026-10-21 (env `wf3070-r3`, served `c045877`)

- **R-1 (duplicate guard) PASS (historical #3070, round 3)** — no duplicate marker/error with
  the focused standalone `app-wireframe` host (22 mounted legacy keys) and the unfocused main
  host (0); no console duplicate throw.
- **R-2 (retained bare-key dispatch) PASS (historical #3070, round 3)** — the unfocused main
  host carried 0 legacy element keys and a bare key produced no editor action; the focused
  standalone host carried all 22 and every key fired.
- **R-3 (bar contract) PASS (historical #3070, round 3)** — 22 legacy bar rows while focused,
  count 22; the bar never took focus. The unfocused reading was 0 rows.
- **R-4 (launcher grid) PASS** — the Wireframe tile opens the editor through the eager glob in
  both presentations (`same-window` tile and `app-wireframe` own window).
- **R-5 (Companion skills) PARTIAL** — `wireframe.add.card` invoked through the real
  `llm-skill-call` channel in BOTH presentations (own window: exactly one card; main-window
  contrast leg: +1 card), and the `wireframe` skill is now genuinely offered on the live
  transport (F-47 completes). `open_app`/`close_app`/`doom_mode` were not re-driven this round.
- **R-6 (theme contract) PASS (live)** — dark → `light-default` repainted the canvas
  (page pixel 45,45,45 → 247,248,250 = `--card-bg` `#f7f8fa`); zero colour literals /
  alpha-append in the new sources (round-2 static scan unchanged; the round-3 diff adds only a
  transparent hit surface).
- **R-7 (settings shell) PASS** — the app has no settings section; Settings → Apps gained the
  per-app presentation control (existing shell, no wireframe-specific nav).
- **R-8 (persistence medium) PASS** — the only writes were the three file seams
  (`doc-a.wireframe.json`, `page-export`); no DB/settings/RTDB write from the editor.
- **R-9 (startup bundle) PASS (round 2 build receipt)** — the lazy chunk is unchanged this round
  (no canvas import was added); the canvas painted in both hosts.
- **R-10 (console / loops) PASS** — `tauri_read_logs(source="console", level="error")` returned
  no rows after the full drive (drags, pans, 30 zoom steps, property edits, theme switch,
  Companion traffic).
- **R-11 (build + CI parity) NOT RE-RUN by the tester this round** — disclosed: the round-3
  commits are the developer's; build/test/clippy evidence for `c045877` is the developer's gate
  output, not a tester receipt. Tester-side static checks (source scan, i18n/copy strings,
  catalog ids) were re-read, not re-run.
- **R-12 (no new platform surface) PASS (static)** — no capability/plugin/dependency change in
  the round-3 diff; the pan surface is a Konva node, not a DOM hook.
- **NEW regression pin (E-16):** an element drag must NOT move the view — see
  `functional.md` E-16 (**PASSED in round 4**).
- **NEW regression pin (E-21):** an export must be viewport-invariant — see `functional.md`
  F-33 / `exploratory.md` E-21 (**PASSED in round 4**: byte-identical at 100 % / 400 % / 10 %).

## Round 4 result — 2026-10-21 (env `wf3070-r4`, served `7d03f3c`)

- **R-1 (duplicate guard) PASS (historical #3070, round 4)** — no duplicate marker/error in
  the focused editor (22 mounted legacy keys); no console duplicate throw.
- **R-2 (retained bare-key dispatch) PASS (historical #3070, round 4)** — a synthetic
  `KeyboardEvent` did not reach the legacy engine; the driver's real key events did, and with a
  panel input focused the legacy engine suppressed them (text-entry) while the character landed
  in the field.
- **R-3 (bar contract) PASS (historical #3070, round 4)** — 22 legacy bar rows, count 22, 22
  toolbar key attributes, identical key list.
- **R-4 (launcher grid) PASS** — the app opened from the launcher (`Wireframe` + Enter), from
  `open_app` skill emits in three separate envs, and from the Companion Gherkin.
- **R-5 (Companion skills) PASS (live, partial coverage)** — `wireframe.add.section` /
  `.add.text` / `.add.card` performed through the real `llm-skill-call` path via the Gherkin
  draft; the four file ids performed through the same channel (F-44c). `open_app` re-driven;
  `close_app`/`doom_mode` carried from round 3.
- **R-6 (theme contract) PASS (static, round-4 diff)** — the round-4 commit adds no colour: the
  capture view is a paint override and the page-node capture introduces no token. Round-3 live
  theme receipt stands (`useCanvasPalette` untouched).
- **R-7 (settings shell) PASS** — the app has no settings section; Settings → Companion was used
  (shipped surface) to turn the Companion on.
- **R-8 (persistence medium) PASS (live)** — the only writes were the file seams
  (`doc-a.wireframe.json`, `page-export`); the three denied/optional launches wrote **nothing**
  (Test-Path false for every cancelled/failed seam).
- **R-9 (startup bundle) PASS (round-4 build receipt)** — `WireframeCanvasImpl-CjRUbVOx.js`
  (308.18 kB) is its own chunk beside the 2,914.16 kB entry; `flushSync` comes from the entry's
  existing react-dom, so no chunk change was introduced.
- **R-10 (console / loops) PASS** — `tauri_read_logs(source="console", level="error")` returned
  no rows after the full round-4 drive, and **no `flushSync` warning** appeared during the
  export matrix.
- **R-11 (build + CI parity) PASS (tester-run)** — typecheck ✓ · build 2832 modules ✓ ·
  test:run 239 files / 3077 tests ✓ · contrast:gate 46/46 ✓ · build:webview 2834 modules ✓ ·
  `cargo check --locked` zero warnings ✓ · `cargo clippy --locked -- -D warnings` zero
  warnings ✓ · `cargo test --locked` 1451 lib tests + integration suites ✓.
- **R-12 (no new platform surface) PASS (static)** — no capability/plugin/dependency/manifest
  change in `481a590`; the capture view is a store field, not a DOM hook, and is explicitly
  excluded from `data-wireframe-*`, undo and the saved JSON (round-4 pins).

## Spec #3081 — added regression pin

- [x] **R-13 (colour-literal pin — extends R-6).** No raw-colour literal may enter
      **Round 1 (2026-10-26) — PASS.** `contrast:gate` 46/46 (no wireframe hit); named-colour
      source scan → zero hits; no wireframe entry in `allowlist.ts`/`rawColorBaseline.ts`; the
      Discard button (`components/WireframeNewDocumentDialog.tsx`) carries
      `color="status.onSolids"`.
      `apps/ui/src/applications/wireframe/**` — **including NAMED colours** (`white`/`black`).
      The shipped `rawColorScan.ts` matches only hex / `rgb(`/`hsl(` / `var(--x)NN`, so the
      named-colour clause needs the wireframe-scoped check the fix must add (see F-58).
      **Expected:** `pnpm --filter @fredo/ui contrast:gate` reports zero wireframe hits AND the
      named-colour scan reports zero; the Discard button
      (`components/WireframeNewDocumentDialog.tsx`) carries `status.onSolids`, not `white`; no
      wireframe entry appears in `allowlist.ts` /
      `rawColorBaseline.ts` (a new baseline entry for wireframe = FAIL).
      **Edge:** the pin must fail if a `color="white"`/`bg="black"` literal is reintroduced
      (verify with a scratch edit, then revert); `tint()`/`color-mix(...)` is not a literal.
      Cross-ref `.opencode/tests/contrast-gate/` F-5 (anti-widening) and
      `.opencode/tests/theme-contract/`.

## Spec #3071 — Layout Intelligence: re-baseline + new regression pins

> Runs on the #3071 testing phase. **Verification policy: live** (DOM hooks + uploaded capture;
> document state — no `telemetry_spans` receipt expected). **Re-baseline, never delete (G-125):**
> this slice added 10 controls to the then-shipped toolbar; the strip now carries the same
> capabilities (see `functional.md` §`Spec #3119 (P5) / #3151`).

- [ ] **R-14 (Slice-1 capability re-baseline).** The 22 then-shipped actions stayed reachable;
      the toolbar and its key chips are DELETED (#3119 P5) and the whole keyboard model is deleted
      (#3151). **Expected (current):** every one of the 23 pointer-reachable strip controls exists and
      is pointer-activatable (`wireframePointerControls.test.tsx` green); `[data-testid=
      "wireframe-toolbar"]` is absent; no control carries a key chip or `(hotkey)` suffix; the
      three platform chords remain the only keyboard surface. Cross-ref
      `.opencode/tests/navigation-retirement/functional.md` Q-19.
- [ ] **R-15 (document shape unchanged for Slice-1 files).** `WIREFRAME_SCHEMA_VERSION` stays
      `1`; a Slice-1 document with NO `groups` key parses to `groups: []`; a Slice-1 file still
      opens with every element's geometry/type/properties intact; `serializeWireframeDocument`
      still round-trips the whole document. **Expected:** the F-50/F-51/F-52 rejection rows
      (bad JSON / foreign app tag / bad `schemaVersion`) keep their exact messages and no page
      change. The new **R-3.3** reconciliation (`reconcileDocumentGroups`) is a parse-time
      extension of the same path: dangling `memberIds` are dropped, a group emptied by the drop
      is removed, first-group-wins on a duplicate membership, and a malformed group rejects with
      `WireframeDocumentError` (nothing changes). Cross-ref `functional.md`
      F-31/F-32/F-50/F-51/F-52/F-83.
- [ ] **R-16 (one-undo + dirty semantics preserved).** Every document mutation (group, ungroup,
      group-lock, align, distribute, reorder, group drag/resize, delete-group — incl. the
      movable-only operand set of **R-2.8**) commits exactly ONE undo snapshot; `UNDO_DEPTH` stays 100; editor-only state (selection set, snap flag,
      guides, pan) never pushes a snapshot and never flips `dirty`. **Expected:** the Slice-1
      undo/redo rows (F-24/F-25) still pass; a groups-only change (group-lock, and a re-group
      that removes an emptied group — **R-1.9**) is NOT a silent no-op (the `documentsEqual`
      trap); and the **R-2.9** true-no-op clause holds — an already-aligned / already-even /
      end-clamped reorder is value-equal ⇒ NOTHING commits (no snapshot, no `-dirty`, returns
      `false`). Cross-ref `functional.md` F-24/F-25/F-67/F-79/F-82.
- [ ] **R-17 (colour + capture hygiene extended to guides).** No raw-colour literal and no
      `var(--x)NN` alpha-append enters the new arrangement code or the guide layer; guides and
      selection chrome carry `CAPTURE_HIDDEN_NAME` so they never appear in an exported PNG.
      **Expected:** the R-6/R-13 scans stay zero; `contrast:gate` green; an export taken after a
      guide-bearing drag is byte-identical to one with no guide ever painted.
      Cross-ref `functional.md` F-33/F-78.
- [ ] **R-18 (no new platform surface / no telemetry).** No new Tauri capability/plugin, no
      `global-shortcut` registration, no new persisted settings key, no RTDB row and no span is
      added by this slice (the document stays a user FILE; `snapToGrid` is editor state, not
      persisted). **Expected:** `Cargo.lock` unchanged; the only writes remain the three file
      seams. Cross-ref `regression.md` R-8/R-12.

## Spec #3087 — no on-control hotkey chip: regression pins

> The chip is deleted for good: no control in the Wireframe editor renders a key badge, and since
> #3119 P5 (engine removed #3151) there is no bar to render one in either. These pins protect
> everything the deletion could accidentally touch. **Verification policy: live** (DOM receipt +
> uploaded capture; document state — no `telemetry_spans` receipt expected).

- [ ] **R-19 (chip removal — shipped state).**
      **Expected (current):** the deleted on-control chip has no successor; no control on
      `wireframe-control-strip` renders a key hint and no accessible name carries a `(hotkey)`
      suffix; every retained control's accessible name is unchanged (the `WIREFRAME_ACTIONS` title
      verbatim, `wireframePointerControls.test.tsx` pins the set); Tab order is unchanged and
      `Tab`/`Shift+Tab` cross the window boundary (`shared/window-system/traversal.ts`);
      `[data-testid="wireframe-toolbar"]` is absent.
       **Edge:** focused AND unfocused; open every menu (no hint appears in any popup); no
       weakened assertion (G-125). Cross-ref `functional.md` F-84…F-90 and
       `.opencode/tests/navigation-retirement/functional.md` Q-19.

## Spec #3119 (P5) — Wireframe pilot: regression pins

> Runs on the #3119 testing phase. The toolbar, the command surface and the hotkey carrier were
> deleted there, and #3151 deleted the declared surface they were re-pointed onto; the shipped
> surface is the 23-control pointer strip. **Verification policy: live** for the rendered rows;
> **static** only for the prove-a-negative source/diff rows (an absence cannot be witnessed by
> the surface claimed absent, G-408). No `telemetry_spans` receipt is expected.
> Env + driver: `-Spec 3119 -EnvId wf3119-a -EnvSlot 1 -RequireIsolation`, MCP port `"16001"`.

- [x] **R-20 (strip/keyboard re-baseline — supersedes R-1/R-2/R-3/R-14/R-19 counts).**
      **Expected (shipped):** with Wireframe focused, `[data-testid="wireframe-toolbar"]` and
      every `wireframe-action-*` node are ABSENT (0 nodes) while `wireframe-control-strip`
      renders exactly its 23 controls, and focusing Wireframe changes no other window's surface.
      `wireframe-root` carries no element-key descendant. **Non-vacuity control:** focus Mission
      Monitor → its own pointer surface is present. Cross-ref `functional.md` F-37/F-38/F-40
      amendments, `.opencode/tests/navigation-retirement/functional.md` Q-19.

- [x] **R-21 (capability parity replaces the removed controls).** The retired toolbar's
      capabilities are still reachable — through the strip's 21 rows + the two history controls
      (plus the insert menu and the property panel for creation and property edits), pinned by
      `wireframePointerControls.test.tsx` and `WIREFRAME_ACTIONS` (35 catalog ids).
      **Expected:** every one of the 23 controls performs its capability at least once; Undo/Redo
      are the two dedicated history controls, not key bindings.
      Cross-ref `functional.md` F-37, F-63/F-67/F-71/F-76 amendments.

- [x] **R-22 (file seams + document shape unchanged).** Save As / Open / Export PNG behave
      identically through their `runWireframeAction` entry points.
      **Expected:** the per-command seams, precedence, cancel/fail copy, 2× PNG dimensions,
      page-space invariance, `schemaVersion:1`, `app:"fredo.wireframe"`, the three bad-document
      rejections and dangling-group reconciliation are byte-identical to the pre-change build.
      Cross-ref `functional.md` F-31/F-32/F-33/F-35/F-50/F-51/F-52/F-83.

- [x] **R-23 (one undo step per mutation, editor state excluded).** Every document mutation
      commits exactly ONE undo step through the app-local bounded history
      (`store/wireframeHistory.ts`); selection/snap/guides/pan/zoom commit none and never flip
      `-dirty`.
      **Expected:** `functional.md` F-10/F-11/F-24/F-25/E-15/E-16 and the #3071 one-undo clauses
      still pass; a value-equal no-op commits nothing; one `wireframe-undo` click reverts exactly
      one entry.

- [x] **R-24 (New-discard dialog survives the toolbar deletion).** The File menu's `New` row on a
      dirty document opens `wireframe-new-document-dialog`; Cancel keeps document + dirty;
      Discard empties the document; a clean document shows no dialog; the Discard label colour
      still equals the resolved `--status-on-solids` with ratio ≥ 4.5 and is never white.
      **Expected:** `functional.md` F-57/F-57a green. Owner:
      `components/WireframeNewDocumentDialog.tsx`.

- [x] **R-25 (canvas behaviour unchanged).** Guides, transformer pinning, the pan hit surface,
      export page-space invariance, the `#523` no-render-loop rule and the lazy canvas chunk are
      unchanged; the canvas does NOT subscribe to the history container.
      **Expected:** `functional.md` F-27/F-33/F-56/F-73/F-78 green; a 50-append history probe
      does not re-render the canvas.

- [x] **R-26 (no new dependency or platform surface — static).**
      `apps/ui/package.json` + the `apps/ui` lockfile importer unchanged key-for-key; no new
      Tauri capability/plugin; no `global-shortcut`; no persisted settings key; `Cargo.lock`
      unchanged.

- [ ] **R-27 (no wireframe skill — an emit is inert, never a silent removal).** With Wireframe
      closed, emit `llm-skill-call {skill:"wireframe", arguments:{action:"wireframe.add.card"}}`.
      **Expected:** nothing happens — the offer is the three static skills
      (`open_app`, `close_app`, `doom_mode`) and every shipped listener ignores a skill it does not
      declare, so no window opens, no element appears, no reply is claimed, no timeout and no crash
      occurs; the app still opens from the launcher and its 35 ids run through the pointer strip.
      **Edge:** an unknown id; an emit while the app is open (still inert, nothing changes).

---

## Round 1 results — 2026-10-30 (spec/3119 @ `5e49d43`, tester)

Rows re-baselined by this spec are recorded here; the untouched rows continue to be pinned by
the same committed product tests, which are all green (full `test:run`: 294 files / 3881 tests;
scoped wireframe: 30 files / 407 tests). **#3151 later deleted the declared surface these rows
were re-baselined onto** — the dispositions below are the PASS record from that round, kept as
history (G-125), and the strip-based wording in each row is the current expectation.

| Row | Result | Evidence |
|---|---|---|
| R-20 | PASS | Re-baselined as this spec requires: with Wireframe focused no keyboard surface is present (0 nodes) and no element-key channel carries a Wireframe row; Mission Monitor still renders its own pointer control (non-vacuity). *(Current expectation: the 23-control pointer strip — see R-20 above.)* |
| R-21 | PASS | `wireframePointerControls.test.tsx` pins the 23-control row set — every capability reachable by pointer, the accessible names the `WIREFRAME_ACTIONS` titles. *(#3151's re-point; the round's 33-row manifest is the historical form.)* |
| R-22 | PASS | Live: Save As → seam file `schemaVersion:1`/`app:"fredo.wireframe"`; Open → document restored (`count 1`, `dirty=false`, status `Saved`); Export PNG → page PNG at the export seam. `CANCEL=1` → no banner, path/dirty/document unchanged, seam file byte-unchanged; `FAIL_FILE=1` → `wireframe-file-error` with the document intact. The three bad-document rejections are byte-pinned by `wireframeFileActions.test.ts` (20/20). |
| R-23 | PASS | Live: each mutation (`Rectangle`, text/icon/section/image inserts, `Bring forward`, fill, page update, move, resize) = exactly one history entry; pan / snap / selection = editor state, not undoable, `-dirty` unchanged. One `wireframe-undo` click reverts one entry. |
| R-24 | PASS | The File menu's `New` row on a dirty document opened `wireframe-new-document-dialog` with copy `Discard unsaved changes? / Starting a new wireframe discards the current unsaved document.` and `-cancel` / `-discard`; focus landed on Cancel; Cancel left the document (count 6) and `dirty=true` intact. Owner component: `components/WireframeNewDocumentDialog.tsx`. |
| R-25 | PASS | Guides hooks intact; one commit per gesture; console clean (#523); canvas lazy chunk present in `dist`; the canvas reads a derived view and never the history container (50 appends do not re-render). |
| R-26 | PASS | `git diff --stat origin/main HEAD -- apps/ui/package.json pnpm-lock.yaml apps/tauri/src-tauri/Cargo.lock` → empty. |
| R-27 | PASS (unit re-baseline only; P6 pre-authorized) | `shared/companion/__tests__/manifest.test.ts` green — the retired 39-command surface is asserted **not** republished; `WireframeFeature` declares no legacy command-surface opt-in (diff). The live `llm-skill-call` emit leg was **not** driven this round — out of scope by plan Q-1 (P6), recorded as pre-authorized. *(Historical record, G-125 — the PASS stands for that round. Its cited file `shared/companion/__tests__/manifest.test.ts` no longer exists: it was deleted in #3159 with the command-surface model, and the surviving Rust pin is `apps/tauri/src-tauri/tests/companion_offer_static_only.rs:147`. Current expectation: R-27 above.)* |
