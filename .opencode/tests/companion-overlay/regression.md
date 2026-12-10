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
- [ ] **R-2.** The installed tier is **byte-unchanged**: `capabilities/installed-app-commands.json`,
      `INSTALLED_APP_CSP` (`applications/installed_apps/scheme.rs:64`), `bootstrap.js`, and the four
      `INSTALLED_*` constants plus the `audit_capability_set` installed predicate. **FAIL if:** the
      installed tier gains a command, a capability, a `core:*` entry or a script directive.
- [ ] **R-3.** `is_known_window_label` and `app_id_for_label` (`applications/companion_binding/state.rs:257-261`,
      `:270-285`) stay byte-unchanged and still answer `false` / `None` for `companion-overlay`,
      with the non-vacuity close of F-22. **FAIL if:** the overlay label is added to either (it
      would become an addressable application id and teleport destination).
- [ ] **R-4.** `capabilities/default.json`, `capabilities/mcp-bridge-dev.json` and
      `permissions/app/default.toml` are unchanged and match no overlay label. **FAIL if:** any of
      them gains the label or the `allow-companion-overlay-ready` grant (F-6's live leg reddens in
      the same round).

## The shipped companion behaviour must not change

- [ ] **R-5.** The teleport choreography is unchanged: `companion-teleport` still carries exactly
      `{toWindow, x, y}` with NO new field and NO second event name; the shipped leave branch
      (`FredoCompanion.tsx:154-171`) is not modified; the arrival animation constants are not
      re-tuned. **FAIL if:** a field, an event name or a timing constant moves.
- [ ] **R-6.** The built-in in-window path behaves exactly as today (F-7 is the positive row): a
      teleport to `main` / `terminal` / `app-<id>` creates no overlay and re-addresses nothing.
      **FAIL if:** an `app-*` destination produces a `companion-overlay` window. Assert the
      BEHAVIOUR, never "the file is byte-identical" (G-585).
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
- [ ] **R-13.** `.opencode/tests/app-intelligibility/` — the read/ground path this feature consumes
      stays green, INCLUDING R-21. **R-21 is RE-CUT by this spec, and the re-cut is QA's own
      deliverable landed on the spec branch during implementation** (a rewrite that names the
      installed tier as the clause's subject, never an appended note — G-466/G-555). The re-cut must
      keep the row's real guarantee: the installed tier gains no command, no capability and no
      `core:*`, and `default.json`'s grant set is unchanged. **FAIL if:** the row still reads as a
      repo-wide "no new command, no new capability" after the spec lands, or a capsule other than
      QA claims the edit.
- [ ] **R-14.** `.opencode/tests/installable-apps/` — the install matrix and its frozen refusal codes
      stay unchanged (this spec adds no install refusal code and no installed-tier surface).

## Instrument discipline for this suite

- [ ] **R-15.** This suite's prose necessarily spells `companion-overlay` and `installed-<id>`; no
      product guard scans `.opencode/tests`, so the suite is not a guard hit today. **If a future
      token-ban guard is added over the test tree, enumerate this suite in its evidence allowlist**
      (G-431) rather than narrowing the guard silently — and if a guard already bans a token this
      suite must name, construct the token instead of writing it out.
