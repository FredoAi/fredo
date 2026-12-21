# companion-overlay — regression

> The **must-not-change** baseline for Spec #3383. These are the plan's non-goals and preservation
> invariants (`R-2.3`, `R-2.5`, `R-2.6` and every capsule's Non-goals). A change to any of them is a
> FAIL even when every functional row is green. Cross-feature inversions stay in their own suites and
> are linked below.
>
> Read base: `origin/main` tip `3aafcce`. These rows assert a BEHAVIOUR or an EXACT SET, never a byte
> comparison standing in for behaviour (G-585) — where byte identity is the requirement (a capability
> file), the row says so and names the file.

## The ACL must not widen

- [ ] **R-1.** `BUILT_IN_WINDOW_PATTERNS` is **byte-unchanged** — still the four patterns
      (`runtime/capability_guard.rs:51`), and `capabilities/app-commands.json` still targets exactly
      those four with `permissions: ["default"]`. **FAIL if:** a fifth pattern appears (the
      `companion-overlay` literal in that array is the over-grant this design exists to prevent — it
      forces `app-commands.json` to target the overlay, which then matches `app-commands.json` +
      `default.json` + `mcp-bridge-dev.json` — the UNION).
- [ ] **R-2 (RE-CUT by Spec #3502 — the installed tier's boundary is the ordered 8-entry named
      companion-host set; the pre-widening single-command byte-unchanged clause is superseded, never
      deleted).** `capabilities/installed-app-commands.json` is the ONE capability matching `installed-*`
      (`windows: ["installed-*"]`, no `webviews`, no `remote`) and grants the ordered 8-entry named
      companion-host permission set — `core:event:allow-listen`, `core:event:allow-unlisten`,
      `core:event:allow-emit`, `allow-companion-binding-get`, `allow-companion-binding-teleport`,
      `allow-installed-apps-list`, `allow-llm-chat-with-status`, `allow-installed-app-invoke` — with every
      `core:*` entry inside the 3-entry `core:event` allowlist; the framed third-party document shares it
      and everything outside the named set stays ACL-refused. The overlay class's own boundary is
      untouched: `INSTALLED_APP_CSP` (`applications/installed_apps/scheme.rs`), `bootstrap.js`, the
      `INSTALLED_*` constants (`INSTALLED_APP_ORIGIN`, the window size constants and the Spec #3502
      `INSTALLED_APP_HOST_VIEW`) are unchanged, and the `audit_capability_set` installed predicate is the
      re-cut one (the ordered named set, not the pre-widening single command). **FAIL if:** a second
      capability matches `installed-*`, the permission list is not the exact ordered 8-entry set, a
      `core:*` outside the 3-entry event allowlist is accepted, the installed tier gains a `webviews`/
      `remote` entry or a new command, `INSTALLED_APP_CSP` changes, or `bootstrap.js` gains a script
      directive.
- [ ] **R-3.** `is_known_window_label` and `app_id_for_label` (`applications/companion_binding/state.rs:257-261`,
      `:270-285`) stay byte-unchanged and still answer `false` / `None` for `companion-overlay`,
      with the non-vacuity close of F-22. **FAIL if:** the overlay label is added to either (it
      would become an addressable application id and teleport destination).
- [ ] **R-4.** `capabilities/default.json`, `capabilities/mcp-bridge-dev.json` and
      `permissions/app/default.toml` are unchanged and match no overlay label. **FAIL if:** any of
      them gains the label or the `allow-companion-overlay-ready` grant (F-6's live leg reddens in
      the same round).

## The shipped companion behaviour must not change

- [ ] **R-5 (re-cut by #3465).** The teleport choreography SHAPE is unchanged: `companion-teleport`
      still carries exactly `{toWindow, x, y}` with NO new field and NO second event name; the shipped
      leave branch (`FredoCompanion.tsx:154-171`) is not modified; the arrival animation durations are
      re-derived by #3465 ST-2/ST-3 to `TELEPORT_OUT_MS`/`TELEPORT_IN_MS` = 800 ms (+50 ms settle
      preserved) — the constants ARE the spec's change. **FAIL if:** a field or an event name moves, a
      duration is still 400 ms, or the settle gap is gone.
- [ ] **R-6 (re-cut by #3465; RE-CUT by Spec #3502 — the `installed-*`→overlay re-address is retired).**
      The built-in in-window path behaves as today for ALLOWED destinations (F-7 is the positive row): a
      teleport to `terminal` / `app-<id>` creates no overlay and re-addresses nothing; `main` is NOT a
      destination at all — a `toWindow:'main'` event is INERT (no arrival, no overlay, no binding;
      companion-teleport-binding F-28/F-366). **Since Spec #3502 an arrival at `installed-<id>` mounts the
      companion in that `installed-<id>` HOST window (the destination window mounts it from the global
      `companion-teleport`) and creates NO `companion-overlay` window — no destination label creates an
      overlay window** (the overlay class stays shipped and untouched pending its retirement, #3563, and
      its own build/route/capability pins stay green).
      **FAIL if:** an `app-*`/`terminal`/`installed-<id>` destination produces a `companion-overlay`
      window, a `toWindow:'main'` emit moves Fredo / creates an overlay, or a companion mounts in a
      `companion-overlay` window after an `installed-<id>` arrival. Assert the BEHAVIOUR, never "the file
      is byte-identical" (G-585).
- [ ] **R-7.** The binding shape is unchanged — `CompanionBinding { appId, hostingId }` — and
      `shared/companion/companionBindingStore.ts` is CONSUMED, not re-declared: no second binding
      type, no second store, no persisted anchor. **FAIL if:** a second authority for the binding
      appears or the shape gains a field.
- [ ] **R-8.** `hosting_screen_rect` stays READ-ONLY and stays in `applications/screenshot/target.rs`:
      the module's own pins stay green (`cargo test --lib screenshot`, quote the exit line) — exactly
      two `#[tauri::command]`s, and none of `build_webview_window`, `.set_focus(`, `.set_position(`,
      `.set_size(`, `.close()`, `.destroy()`, `.show()`, `.hide(` in the module's product half
      (`target.rs:186-228`). **FAIL if:** any lifecycle token lands in that module, or a third
      command appears in it.
- [ ] **R-9.** The overlay's composer renders **no mic and no screen-scope control**: `stt_*`,
      `llm_chat_with_audio`, `capture_screen_region`, `llm_chat_with_image` are absent from the
      overlay capability AND from the overlay's rendered chrome. **FAIL if:** a voice or screen-read
      affordance appears on the overlay (it would be an ungranted control — a refusal at click time).
- [ ] **R-10.** No new Cargo dependency: `apps/tauri/src-tauri/Cargo.toml:76` keeps
      `tauri = { version = "2", ... }` and no crate is added. **FAIL if:** a dependency appears — a
      new native dependency re-triggers the llama reconfigure and is an ESCALATION, never a silent
      addition.

## Neighbouring suites (run, do not duplicate)

- [ ] **R-11.** `.opencode/tests/companion-teleport-binding/` — F-1…F-27 stay green, INCLUDING F-17
      (the installed half of the binding) and F-24 (the unbound submit path).
- [ ] **R-12.** `.opencode/tests/companion/` — the shipped teleport / presence / composer legs
      (F-6, F-9, F-10) stay green; exactly ONE visible companion across all windows.
- [ ] **R-13 (RE-CUT by Spec #3502).** `.opencode/tests/app-intelligibility/` — the read/ground path
      this feature consumes stays green, INCLUDING R-21. **R-21 was RE-CUT by this spec (the rewrite
      that names the installed tier as the clause's subject, never an appended note — G-466/G-555) and
      is RE-CUT AGAIN by Spec #3502 to the ordered 8-entry named companion-host boundary.** The row's
      real guarantee is kept: the installed tier's capability is the ordered 8-entry named companion-host
      permission set (`capabilities/installed-app-commands.json` — no command beyond that set, no
      permission outside it, no `core:*` outside the 3-entry `core:event` allowlist), and
      `default.json`'s grant set is unchanged. **FAIL if:** the row still reads as a repo-wide "no new
      command, no new capability" after the spec lands, or the re-cut is an appended note beside the
      superseded sentence.
- [ ] **R-14.** `.opencode/tests/installable-apps/` — the install matrix and its frozen refusal codes
      stay unchanged (this spec adds no install refusal code and no installed-tier surface).

## Instrument discipline for this suite

- [ ] **R-15.** This suite's prose necessarily spells `companion-overlay` and `installed-<id>`; no
      product guard scans `.opencode/tests`, so the suite is not a guard hit today. **If a future
      token-ban guard is added over the test tree, enumerate this suite in its evidence allowlist**
      (G-431) rather than narrowing the guard silently — and if a guard already bans a token this
      suite must name, construct the token instead of writing it out.

## The evidence instrument's frozen surface (#3389)

> Seeded by Spec #3389 (QA Expert), read base the planning tip `a29be334`; ids `R-16`…`R-21` are
> **PROVISIONAL** (re-read the tail at the tested tip, G-549). The instrument is
> `fixtures/overlay-evidence.ps1`, whose `Turn` action #3389 extends; these are the surfaces that
> must NOT move while it is extended. The functional side of the extension is `F-35`…`F-48`.

- [ ] **R-16.** The INSTRUMENT PINS in `test-scripts.ps1` stay green — the whole harness run
      (`powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell -NoProfile -File
      .opencode/scripts/test-scripts.ps1"`, `EXITCODE=0`, `Total:` = `Passed:`), and with it the three
      `overlay-evidence:` pins: `-SelfTest` PASS, the closed-action-set/seam pin, and the
      pointer-width/ABI pin. **FAIL if:** the `ValidateSet` line (`:138`, pinned BY EXACT STRING at
      `test-scripts.ps1:14279`) changes, a fourth seam is introduced
      (`Invoke-Expression`/`Invoke-Command`/`Start-Process`, or a `[string]$Script|$Expression|$Code|$Command`
      parameter), the fixed `capture_native_screenshot` command or the `execute_js` absence moves, or
      `Assert-InputLayout` drops below 5 call sites. **A new ACTION is a FAIL by construction** — the
      extension must ride the existing `Turn`, never add a member.
- [ ] **R-17.** `window-a11y.ps1` stays a FAITHFUL READER: no `ValuePattern`, `SetFocus`, `SendInput`,
      `SendKeys`, `SetValue`, `PostMessage`, `SetForegroundWindow` in it, and it still declares "not an
      automation client" (`test-scripts.ps1:14235-14253`). **FAIL if:** the receiving-side read is put
      there instead of in the fixture — the pin reddens by name, and the tree has then lost its one
      sanctioned read-only reader.
- [ ] **R-18.** The instrument's EXISTING receipts are unchanged: `-Action Capture` still writes an
      image and prints `IMAGE_BYTES=`/`IMAGE_PATH=`/`RESULT=OK`; `Click`/`Type`/`Key`/`ProbeKey` still
      print their shipped lines and exit 0 on a delivered drive; `-Action Click` still prints
      `EVENT`-level `RESULT=OK`. **FAIL if:** the extension changes a shipped key's NAME or meaning, or
      a shipped action's exit code — the suites and rounds that read those keys are outside this spec.
      Assert the BEHAVIOUR (a run still prints its block), never a byte comparison (G-585).
- [ ] **R-19.** `window-control.ps1` is NOT touched — a DIFFERENT instrument with its own
      `RESULT=FAILED_DRIVE` (`:246`, `:298`, `:473`) and its own action set
      (`List|Move|Resize|Minimize|Restore|Foreground|Click`). **FAIL if:** this spec edits that file,
      or a row expects the evidence instrument's `REASON=` codes from it (or the harness's exit-3
      meaning from the evidence instrument).
- [ ] **R-20.** The instrument's SELF-PROPERTIES stay: ASCII-only source (control 7 — a non-ASCII byte
      in a BOM-less `.ps1` unparses the whole file under PowerShell 5.1) and the native INPUT ABI rule
      (control 9 + the pointer-width `[FieldOffset(__UNION_OFFSET__)]` emission + the pre-flight on
      every input action). **FAIL if:** a smart quote / en-dash lands in the file, or a hardcoded
      `[FieldOffset(4)]` returns — the #3295 defect that delivered 44 anonymous keys while every
      count looked right.
- [ ] **R-21.** ZERO product change: `git diff --stat origin/main -- apps/` is EMPTY, and no Cargo
      manifest/lock moves (`apps/tauri/src-tauri/Cargo.toml`, `Cargo.lock`) — the UIA read uses the
      in-box .NET Framework `UIAutomationClient`/`UIAutomationTypes` assemblies, exactly as
      `window-a11y.ps1:216-221` already does. **FAIL if:** any `apps/**` path or Cargo file appears in
      the diff (the issue forbids a product change, and a new native dependency re-triggers the llama
      reconfigure) — plus the neighbouring suites (`companion-teleport-binding`, `companion`,
      `app-intelligibility` incl. its re-cut `R-21`, `installable-apps`) stay green: run them, do not
      duplicate their rows.

---

## #3465 extension — the overlay ACL, label vocabulary and neighbours survive the redesign

> **Spec #3465** re-derives the overlay geometry (80×80 avatar, 96×96 floor, 576×440 ceiling, stacked
> box/seat) and makes `main`/home a non-teleport-destination. Row ids **R-22…R-24 PROVISIONAL** at
> planning tip `4eaabe55` (G-549). R-1…R-21 stay in force with the R-5/R-6 re-cuts applied above.

- [ ] **R-22.** The overlay ACL and label vocabulary are unchanged by #3465:
  `capabilities/overlay-commands.json` keeps its ordered seven permissions, `companion-overlay` stays
  OUTSIDE `is_known_window_label` / `app_id_for_label` AND outside the teleport destination predicate
  (`is_teleport_destination_label` / `isTeleportDestinationLabel` return false for it — the new
  predicate does not widen the vocabulary), `capabilities/app-commands.json`, `default.json`,
  `mcp-bridge-dev.json` and `permissions/app/default.toml` are byte-unchanged. **FAIL if:** the ACL
  widens, the overlay becomes a teleport destination or an addressable app id, or a built-in
  capability matches the overlay label.
- [ ] **R-23.** This suite's #3465 re-cut landed: F-1/F-3/F-5/F-7/F-27/F-33 and R-5/R-6 are rewritten
  in place (G-555) and no LIVE row asserts the retired 80×100 avatar, 96×116 floor, 416×222 box,
  576×314 ceiling, 400 ms teleport or `main` as a destination (no surviving live hit outside the
  dispositioned historical/control quotes; F-52's search). **FAIL if:** a live row still asserts a
  retired literal or the re-cut is an appended note beside the falsified sentence.
- [ ] **R-24.** Neighbouring suites run (do not duplicate): `.opencode/tests/companion/` (F-365…F-396,
  the re-cut F-323…F-339 and F-6/F-9/F-10/F-166/F-167/F-168/F-175/F-176),
  `.opencode/tests/companion-teleport-binding/` (F-28…F-36 and the re-cut rows),
  `.opencode/tests/fredo-avatar/`, `.opencode/tests/avatar-motion/`, `.opencode/tests/launcher/`,
  `.opencode/tests/desktop-shell/`, `.opencode/tests/window-manager/` (the 80×100→80×80 / 400→800 rows
  mirrored by ST-2/ST-3). **FAIL if:** any of them regresses.
