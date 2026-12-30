# installable-apps — Regression Tests

The **must-not-change** baseline for Spec #3147. Installing applications introduces a new window
class and (in ST-1) flips Tauri's app-manifest ACL gate on, which is the single most dangerous
change in the spec: a mistake there denies commands to *every* existing window. Each case below is a
non-goal of #3147 and must read identically on the spec tip.

> **Cross-suite links — run these too when the named surface changes:**
>
> - `webview-security-boundary/regression.md` — R-1 (capability `windows` arrays), R-2 (the seven
>   `default.json` grants), R-3 (window open/close via `core:window:*`), R-9/R-10 (documents load,
>   no CSP refusals). Any change under `capabilities/` runs that suite.
> - `window-manager/regression` + `.opencode/tests/window-manager/functional.md` F-3/F-8 — built-in
>   window open/close lifecycle. `.opencode/tests/application-data/` for the declared/canonical
>   store rows. `.opencode/tests/terminal/` for the Terminal host label (`terminal`).
> - `settings/functional.md` — the Settings nav surface the new pane is added to.
> - `launcher/functional.md` — the launcher grid / open-apps row the new sibling section sits beside.
> - `theme-contract` + `theming` — the token→CSS-var contract the theme transport reads.
> - **`navigation-prose-retirement/regression.md`** — run it with the **#3145** rows too: its **PR-5**
>   is re-cut in place by #3145 (`functional.md` F-8.18) because it asserted "no `docs/`-level
>   authoring document exists", which the authoring documentation falsifies. That ONE row is expected
>   to change; no other row in it may.

_Evidence convention: quote the `file:line` text, the grep count, the unit-test name, or the exit
code. "No change" without a quoted artifact is not evidence._

## R-1 — The pre-spec capability files are unchanged, and no capability widens reach

- [ ] **R-1.1** — `apps/tauri/src-tauri/capabilities/default.json` still reads
  `"windows": ["main", "terminal", "doom", "app-*"]` and `"platforms": ["linux", "macOS", "windows"]`.
  - EXPECT: both arrays byte-equal to the pre-spec text; the seven permissions (`core:default`,
    `core:event:allow-listen`, `core:event:allow-emit`, `core:window:allow-start-dragging`,
    `core:window:allow-set-title`, `core:window:allow-create`, `core:window:allow-close`) unchanged,
    and `default.json` itself still grants **no per-command entry for a built-in** (this is scoped to
    this FILE: the app-command surface legitimately lives in `capabilities/app-commands.json`, which
    R-1.3 governs — its per-command grant to the built-in class is EXPECTED, never a FAIL here).
  - EDGE: **UPDATED BY #3146, RE-CUT BY #3502 (this clause used to read "a new entry for `installed-*`
    in `windows` is a FAIL").** `default.json` still carries NO `installed-*` entry — that remains a
    hard FAIL here. But the *reason* has moved: the installed tier's ONE capability lives in its own
    file (`capabilities/installed-app-commands.json`, `windows: ["installed-*"]`, re-cut by Spec #3502
    to the ordered 8-entry named companion-host permission set — `core:event:allow-listen`,
    `core:event:allow-unlisten`, `core:event:allow-emit`, `allow-companion-binding-get`,
    `allow-companion-binding-teleport`, `allow-installed-apps-list`, `allow-llm-chat-with-status`,
    `allow-installed-app-invoke` — with every `core:*` entry inside the 3-entry `core:event` allowlist),
    and `default.json` is where the installed namespace must NEVER appear, because it carries
    `core:default` and the full `core:window:*` set. An `installed-*` label appearing in
    `default.json` (or `mcp-bridge-dev.json`) hands the **privileged** command/core surface to an
    untrusted document — still a total FAIL of AC-2 and of R-1.1/R-1.2, and now with a sharper
    reason: it would be the SECOND matching capability file (F-2.5 expects exactly one).

- [ ] **R-1.2** — `capabilities/mcp-bridge-dev.json` still grants only `mcp-bridge:default` to
  `["main","terminal","doom","app-*"]`.
  - EXPECT: file byte-identical; the dev-only bridge capability surface unchanged.
  - EDGE: an `installed-*` entry here would hand the debug bridge to an untrusted document — the
    worst possible regression in this spec, and (since #3146) also the SECOND capability matching the
    installed namespace, which F-2.5 pins at exactly one.

- [ ] **R-1.3** — **the capability directory's reach is exactly one installed-tier capability, and
  nothing else** (INVERTED IN PLACE by #3146; RE-CUT IN PLACE by Spec #3502 — the row keeps its id
  and its *reach* property; the expected value moved from "zero capability files match `installed-*`"
  to "exactly one matches, granting exactly one permission" to "exactly one matches, granting the
  ordered 8-entry named companion-host permission set").
  - **INSTRUMENT — a parsed-JSON matcher over every file, never a raw token grep (G-430).** Enumerate
    `apps/tauri/src-tauri/capabilities/` with a **directory listing** (never a Glob — G-024/G-105) and
    put in the evidence **every filename present and every file's full `windows` array**. The file
    COUNT is **not** the assertion — it is enumerated at test time (four at the #3146 tip; a later
    legitimate addition must not fail this row); the reach property is the assertion. For each file,
    PARSE the JSON and glob-match the probe label against `windows` **and** `webviews`. A raw grep for
    `installed-` returns ≥1 hit on a correct tree by design (`installed-app-commands.json` names the
    namespace), so a token predicate would either redden wrongly or be widened until it proved
    nothing.
  - EXPECT (reach — the binding, hard-FAIL assertion): **exactly ONE** capability file has a
    `windows`/`webviews` entry that matches an `installed-<probe>` label; quote its filename and its
    full `windows` + `permissions` arrays; its `windows` is exactly `["installed-*"]`, it declares no
    `webviews` and no `remote`, and its `permissions` is exactly the ordered 8-entry named
    companion-host set — `core:event:allow-listen`, `core:event:allow-unlisten`,
    `core:event:allow-emit`, `allow-companion-binding-get`, `allow-companion-binding-teleport`,
    `allow-installed-apps-list`, `allow-llm-chat-with-status`, `allow-installed-app-invoke` — in that
    order, with every `core:*` entry inside the 3-entry `core:event` allowlist
    (`INSTALLED_CAPABILITY_CORE_PERMISSIONS`). **Every other** file's entries fail to match. Quote the
    matcher's result for EVERY file beside that file's `windows` array.
  - EXPECT (no widening — a separate, still strict assertion): every **other** capability's `windows`
    array is exactly `["main","terminal","doom","app-*"]` **or a strict subset of those four labels**
    (Spec #3563 retired the #3383 `companion-overlay` window class and its capability file, so the
    four-file set has no third-class label), and the same holds for any `webviews` array. No capability
    outside the installed tier targets a window/webview pattern outside those pre-existing sets. **A capability whose whole purpose is to grant the app-manifest
    `default` permission set (`permissions/app/default.toml`) to exactly those four pre-existing
    built-in patterns is EXPECTED and is NOT a violation** — that is `capabilities/app-commands.json`.
    A capability that ADDS a window pattern, or that grants anything beyond the ordered 8-entry named
    companion-host set to `installed-*`, IS a FAIL.
  - EXPECT (pre-spec files untouched — the SEPARATE assertion, not the enumeration): `default.json`
    and `mcp-bridge-dev.json` are each **byte-identical to their pre-spec text**. Quote
    `git diff --stat origin/main...HEAD` scoped to those two paths as **empty output** (R-1.1 / R-1.2
    pin their content in full, so an empty diff here is the corroborating artifact, not the proof).
  - EXPECT (every file's reach is READABLE from the file): each capability file MUST carry an
    explicit, non-empty `windows` array (or, if it targets webviews instead, a non-empty `webviews`
    array) — quote it. A capability whose window reach cannot be read off its own declaration cannot
    be shown to exclude anything, so record an absent or empty `windows`/`webviews` as a **FAIL of
    this row** and quote the whole file, rather than assuming the omitted key means "no windows".
  - NON-VACUITY CONTROLS (mandatory, same round — BOTH): (a) the SAME matcher applied to the sample
    label `app-terminal` **MATCHES** `app-*` (a matcher that reports "no match" for every label is
    matching nothing and cannot witness an absence or a cardinality); (b) `installed-app-terminal`
    matches `installed-*` and **does NOT** match `app-*` (the tier separation — #3146's new control).
  - EDGE: a capability that reaches an `installed-*` label through `webviews` instead of `windows` is
    the same reach and counts as the one match (record which key carried it). `permissions/app/
    default.toml` is a permission SET (referenced from a capability), not a capability — its presence
    is expected and does not widen any window. A capability naming a SPECIFIC installed id
    (`installed-qa3146-app-a`) instead of the `installed-*` family is a FAIL of "no per-application
    capability file" (R-8.3). The committed guard
    `.opencode/scripts/inspect-webview-config.ps1` must implement this positive form; quote its
    `CHECK` line and `Detail` **verbatim as shipped** (G-419), and quote `ExpectedCapabilities`, which
    must now include `installed-app-commands.json`.

## R-2 — Every built-in window keeps every command it has today (R-2.3)

> **The mechanism, named explicitly (it changed in ST-1 and this is the regression it can break).**
> ST-1 turns Tauri's IPC authority gate ON: `build.rs` now registers
> `tauri_build::AppManifest::commands(COMMAND_MANIFEST)`, so from that commit **a registered command
> reaches a window only if a capability grants it** — registration alone is no longer access. Three
> things must all hold, and each one alone is enough to silently deny every shipped window:
> **(1)** the command is listed in `COMMAND_MANIFEST` (`src/runtime/command_manifest.rs`) — an absent
> entry gets no autogenerated permission at all; **(2)** `permissions/app/default.toml` grants that
> command (`allow-<command>`); **(3)** `capabilities/app-commands.json` grants the app-manifest
> `default` permission set to the built-in window class `["main","terminal","doom","app-*"]` — the
> component the pre-ST-1 plan did not name, and without it the permission set is INERT (nothing
> references it, so nothing is granted). So a denial in R-2 is no longer only a "missing list entry":
> read all three — which one is missing is what R-2.1's EDGE asks you to report. `capabilities/
> default.json` and `mcp-bridge-dev.json` are unaffected in this respect (they grant `core:*` and the
> dev bridge, not the app-command surface).

- [ ] **R-2.1 — full command surface, from one window.** With only the `main` window open, invoke,
  via `tauri_ipc_execute_command` / `execute_js` `__TAURI_INTERNALS__.invoke`, the commands the
  shipped UI calls today: `get_control_setting`, `save_control_setting`, `get_setting`,
  `save_setting`, `stream_health`, `app_window_presentation`-backed `open_app_window`.
  - EXPECT: every call resolves (no `not allowed`/ACL error). Quote each result or its typed `Err`.
  - EDGE: an ACL denial on ANY of these is the ST-1 regression — report WHICH of the three links is
    broken: the command missing from `COMMAND_MANIFEST`, missing from `permissions/app/default.toml`,
    or `capabilities/app-commands.json` not granting `default` to the `main` label. Name the exact
    command and the exact missing link. A denial is never "the gate is just strict now".

- [ ] **R-2.2 — the `app-*` window class still works.** Open Database Client (or any registered grid
  app) from the launcher; it opens as `app-<id>` (or renders in-window per the persisted
  presentation default `same-window`).
  - EXPECT: the window renders its content; the webview is interactive; `core:window:allow-create` /
    `allow-close` still function; no capability-denied error in the console.
  - EDGE: with the persisted presentation set to `new-window`, the `app-<id>` label still matches
    `app-*` — verify with `tauri_manage_window action="list"`.

- [ ] **R-2.3 — bespoke hosts keep their fixed labels.** Terminal and Doom open as `terminal` /
  `doom` (not `app-terminal`), per `app_window_label` (`infrastructure/app_window.rs:78-84`).
  - EXPECT: window labels read exactly `terminal` / `doom`; both match a capability `windows` entry.
  - EDGE: this function must be **untouched** by this spec — ST-4's non-goal forbids editing
    `infrastructure/app_window.rs` or `open_app_window`.

- [ ] **R-2.4 — the Terminal command surface.** `open_terminal_window` + `spawn_terminal_session` +
  `list_terminal_sessions` still succeed from `main`/`terminal`.
  - EXPECT: a session appears in the list; PTY I/O still works; no ACL denial.
  - EDGE: a Terminal spawn failure is the highest-value ST-1 regression (its command list is long).
    Cross-run `.opencode/tests/terminal/`.

## R-3 — The pinned built-in registry is untouched

- [ ] **R-3.1** — `pnpm --filter @fredo/ui test:run src/applications/__tests__/retainedApplicationSet.test.ts`
  ⇒ exit `0`; all cases green.
  - EXPECT: the pinned map is exactly the **seven** built-in ids `wireframe, terminal,
    mission-monitor, database-client, theming (hidden), settings, dev-mode (hidden)` — the retired
    `setup` id is dropped by #3468; the test file **IS modified** by #3468 ST-3's seven-id re-cut
    (the prior "unmodified" claim is falsified).
  - EDGE: editing this test to accommodate installed apps (or for any reason other than the #3468
    seven-id re-cut) is a **plan defect** (ST-6 non-goal) — FAIL the row and report it, never
    accept "test updated".

- [ ] **R-3.2** — installed apps never enter the built-in registry.
  - EXPECT: grep `apps/ui/src/shared/installed-apps/` for `registerApplication(` ⇒ **0** matches;
    grep for `from '../../applications/` (a cross-import into the registry tree) ⇒ 0; and
    `getApplications()` (host `execute_js`) returns the same ids before and after installing an app.
  - EDGE: the installed-apps store lives under `shared/`, not `applications/`, because
    `allApplications.ts:3` eagerly globs `./*/index.ts` — a new `applications/installed-apps/`
    directory would be auto-imported into the host bundle. Verify the directory does not exist.

- [ ] **R-3.3 — the launcher grid is unchanged.** With installed apps present, the `| APPLICATIONS`
  grid renders exactly the showable built-in tiles (`SHOWABLE_FEATURES`), and the installed-apps
  section is a SEPARATE sibling (`[data-testid="launcher-installed-apps-section"]`).
  - EXPECT: grid tile count/ids unchanged from the pre-install state; installed apps appear only in
    their own section; `Home.tsx` is not edited to add applications (grep `Home.tsx` for
    `installed` ⇒ 0 matches outside the launcher render site).
  - EDGE: a tile-count change after installing an app is a FAIL of the registry-separation rule.

## R-4 — Settings surface behaviour unchanged

- [ ] **R-4.1** — the Settings sidebar still renders its static sections and the feature sections
  built from the registry: the **9** surviving static sections — Companion, Appearance, Telemetry,
  Apps, Background capture, Database, Layout, Third-party apps, Credits — with **no**
  `Fredo Setup` item (retired by #3468), plus the `Applications` group for `hasSettings` apps.
  - EXPECT: every pre-spec nav item still present with its existing `data-testid`
    (`settings-nav-apps`, `settings-nav-ingest`, `settings-nav-postgres`, `settings-nav-layout`)
    and each section still renders its content on click.
  - EDGE: a retired/renamed section is a FAIL — the installed-apps pane is an ADDITION, never a
    replacement. Do **not** target `ProfileSettingsModal.tsx` / `SettingsPanel.tsx` (retired by
    #2868 — they must not exist).

- [ ] **R-4.2 — the Appearance pane still owns the theme controls.** `select[aria-label="Theme
  presets"]` and the per-token colour inputs (`aria-label="Primary color"` …) still render and
  still change the host's CSS vars.
  - EXPECT: changing the preset still repaints the host shell; `--body-bg` on
    `document.documentElement` changes to the preset's value.
  - EDGE: a theme change that no longer reaches the host is a FAIL (the new capture must be
    additive, ST-5's non-goal forbids re-styling the host).

- [ ] **R-4.3** — the three UI/UX-added hooks render in exactly ONE surface each and add no host behaviour: `installed-apps-empty` (pane, when the registry is genuinely empty), `installed-apps-limitations` (pane footer, always visible), `launcher-installed-app-error` (launcher, only on a refused open).
  - EXPECT: each appears only in its named surface; none is a tab stop; none exists at all when its trigger state is absent (a zero-installed boot paints no installed-app surface — R-5.1's discriminator depends on it).
  - EDGE: a hook rendered by two components is a FAIL of the one-owner rule (G-266). Cross-run `.opencode/tests/settings/functional.md` and `.opencode/tests/launcher/functional.md`.

## R-5 — Windows and the window engine are untouched

- [ ] **R-5.1** — `infrastructure/app_window.rs` and `open_app_window` are unmodified by this spec
  (`git diff --stat origin/main...HEAD -- apps/tauri/src-tauri/src/infrastructure/app_window.rs`
  empty).
  - EXPECT: empty diff; `GENERIC_APP_WINDOW_LABEL_PREFIX = "app-"` still the built-in generic prefix.
  - EDGE: the installed-app builder is a SEPARATE path (the host-route `WebviewUrl::App(installed_app_host_route(…))`
    build in `applications/installed_apps/window.rs`, re-cut by Spec #3502 — the former
    `WebviewUrl::External` build is retired), never a branch inside this file.

- [ ] **R-5.2** — the built-in window lifecycle still behaves: open → focus/raise → minimize →
  restore → close for a feature app.
  - EXPECT: one window per feature id on repeated opens; close removes it; no `Maximum update depth
    exceeded` in the console after the cycle.
  - EDGE: cross-run `.opencode/tests/window-manager/functional.md` F-3/F-8 for the full matrix.

## R-6 — Config and packaging are unchanged

- [ ] **R-6.1** — `apps/tauri/src-tauri/tauri.conf.json` is re-cut by Spec #3502 ST-3 by exactly ONE
  appended directive and nothing else: `app.security.csp` and `app.security.devCsp` each carry
  `frame-src http://fredoapp.localhost fredoapp:` (`INSTALLED_HOST_FRAME_SRC` — no wildcard, no
  `'self'`, no second origin), every other directive of both policies byte-identical to the baseline,
  and `app.withGlobalTauri: false`, `bundle.externalBin: []` unchanged.
  - EXPECT: parse the JSON and quote both policies; the ONLY diff in the file is the appended
    `frame-src` directive on both policies; `cargo test --lib --locked` green for
    `the_host_csp_frames_only_the_fredoapp_origin` (the guard over both host CSPs, with its reddening
    controls).
  - EDGE: the installed document's own CSP is authored by the scheme handler (`INSTALLED_APP_CSP`,
    unchanged) — a wider global CSP edit (any directive beyond the one appended `frame-src`, a
    wildcard, `'self'`, a second origin) is a FAIL of N-1 (it also belongs to
    `webview-security-boundary` F-9).

- [ ] **R-6.2** — no new capability grant **per installed application**, and no new command per application. (INVERTED IN PLACE by #3146: the shipped `installed-` grep of 0 is now a parsed-JSON cardinality of exactly 1, and `installed_app_invoke` is the one legitimate addition.)
  - EXPECT: the installed-app command set is `installed_app_install`, `installed_apps_list`, `installed_app_open`, `installed_app_close`, `installed_apps_push_theme` **plus #3146's `installed_app_invoke`, `installed_app_consent_grant`, `installed_app_consent_revoke`** and nothing else — grep `lib.rs`'s `generate_handler!` for `installed_app` and quote the resulting name list. `installed_app_invoke` is the only new *app-dispatch* command; the two consent commands are **built-in-tier only** (an installed document cannot reach them — F-7.9/F-7.10).
  - EXPECT: installing an application adds **no command and no capability**. The assertion is a **parsed-JSON matcher** (never a raw `installed-` grep — the shipped `installed-app-commands.json` names the namespace by design, G-430): exactly ONE capability file matches an `installed-<probe>` label before installing and exactly ONE after, with the same filename, the same `windows` and the same `permissions`. Quote both readings.
  - EDGE: an app-specific command, or a capability file minted per installed id, is a FAIL of the "no new backend code per installed application" constraint. The installed-tier capability's `windows` MUST be the `installed-*` family, never a literal id. **#3146's dispatcher is IN scope now** — the old note that it was "out of scope / its absence is not a FAIL" is superseded: `installed_app_invoke` must exist, must be granted to the built-in set through `permissions/app/default.toml`, and must be ONE of the ordered 8-entry named companion-host permission set in `capabilities/installed-app-commands.json` (F-2.5, F-7.4) — re-cut by Spec #3502; the pre-widening "the ONLY permission" clause is superseded.

- [ ] **R-6.3 — build gate.** `pnpm --filter @fredo/ui build` ⇒ exit `0` (no TS errors);
  `cargo check --locked` in `apps/tauri/src-tauri` ⇒ exit `0`, zero `warning:` lines;
  `pnpm --filter @fredo/ui test:run` ⇒ exit `0`.
  - EXPECT: all three green; `permissions/autogenerated/` is gitignored (the build writes it into the
    source tree — a tracked generated tree is a hygiene FAIL).
  - EDGE: `run-exitcode.ps1 -Command "<cmd>"` for the `EXITCODE=` values; a Rust test leg needs the
    env `Down` (the running binary locks the target).

## R-7 — Prior-spec boundaries that must not be re-opened

- [ ] **R-7.1** — `webview-security-boundary` F-6/F-9/F-10 still read the same: no shell capability,
  the MCP bridge is dev-only, `shell:allow-open` absent, CSP + `withGlobalTauri: false`, zero
  `__TAURI__` in product source (#3077/#3078 baseline). Those are the PROPERTIES that must not
  regress, and each is a hard FAIL if it moves.
  - **WHAT #3147 + #3146 ADD, in one sentence (RE-CUT by Spec #3502).** Two capability files exist
    beyond the original pair — `capabilities/app-commands.json` (the app-manifest `default` permission
    set to the four pre-existing BUILT-IN window patterns only) and
    `capabilities/installed-app-commands.json` (the INSTALLED tier: `windows: ["installed-*"]`, no
    `webviews`, no `remote`, and since Spec #3502 the ordered 8-entry named companion-host permission
    set — `core:event:allow-listen`, `core:event:allow-unlisten`, `core:event:allow-emit`,
    `allow-companion-binding-get`, `allow-companion-binding-teleport`, `allow-installed-apps-list`,
    `allow-llm-chat-with-status`, `allow-installed-app-invoke` — with every `core:*` entry inside the
    3-entry `core:event` allowlist, and the framed third-party document sharing that set; the
    pre-widening "`permissions: ["allow-installed-app-invoke"]`, no `core:*`, nothing else" is
    superseded). Spec #3502 also appends exactly ONE directive to both host CSPs —
    `frame-src http://fredoapp.localhost fredoapp:` — and no other CSP change. Neither capability adds
    a privilege class the product already lacked: no shell, no bridge, no new command family for the
    built-in tier, no `core:*` outside the 3-entry event allowlist, no `webviews` reach. Neither
    reaches the other tier (R-1.3 / F-2.5 / F-2.6 assert the reach property in both directions).
    `__TAURI_INTERNALS__` remains the IPC handle — no global handle is added (the child's
    `__FREDO_INSTALLED__.invoke` is a host-authored function on the document, not `withGlobalTauri`).
  - **KNOWN COMPANION-SUITE DRIFT (report it; do not absorb it).** `webview-security-boundary` also
    carries literal file-COUNT clauses — F-1 ("exactly `default.json` + `mcp-bridge-dev.json`"), F-3
    ("the generated manifest lists exactly `default` + `mcp-bridge-dev`") and R-11 (`gen/schemas/
    capabilities.json` "contains exactly `default` + `mcp-bridge-dev`") — which are now FALSE because
    **two** capabilities legitimately exist beyond that pair (`app-commands.json` from #3147 and
    `installed-app-commands.json` from #3146). Those clauses are in a suite this spec is not editing,
    so when the cross-suite run shows them failing, record that as **companion-suite count drift in
    the verdict** and keep the PROPERTY checks (`capabilities.all.no-shell-exec`,
    `capabilities.bridge.identifier` / `capabilities.bridge.permissions`, the debug-assertions gate,
    CSP, `withGlobalTauri: false`, zero `__TAURI__`) as the gate. The drift is a suite-ownership item
    for the Orchestrator; the security properties are not negotiable and any of them moving IS a FAIL
    of this row.
  - EDGE: a `withGlobalTauri: true` change (however tempting for the child document) is a FAIL of
    this row — the child uses `__TAURI_INTERNALS__` via the served doc, not a global handle. ANY
    capability, beyond the one ST-1 adds, that widens a window class is a FAIL of R-1.3, and a
    shell/bridge grant added to the new capability is a FAIL here.

- [ ] **R-7.2** — Theme contract unchanged: every Chakra colour token still resolves to a `var(--…)`
  (`apps/ui/src/app/theme/system.ts`), and `SEMANTIC_TOKENS` (`app/theme/contract/tokens.ts`) is not
  re-enumerated on the frontend by the theme capture (ST-5 non-goal — the capture reads
  `getComputedStyle`).
  - EXPECT: grep the new capture module for `SEMANTIC_TOKENS` ⇒ 0 matches; the host's rendered shell
    is visually unchanged after the capture call site is added.
  - EDGE: a second enumeration that drifts from the token registry is a FAIL even if it renders.

## R-8 — The #3146 authority boundary must not regress the two tiers it sits between

> These rows are the "must not change" counterpart of `functional.md`'s AC-6 group. #3146 turns the
> shipped *"installed windows reach nothing"* invariant into *"installed windows reach exactly one
> command, granted from exactly one capability"* — a **tighter** statement that is easier to widen by
> accident. Each row below names the widening it would catch.
>
> **One exception to "must not change", stated up front: R-8.1.** The declared-table insert path (W-3)
> lands in the SHARED write body, so "the built-in tier is not reduced" cannot be asserted as "that file
> is byte-identical" any more — an empty-diff clause would fail a correct build. R-8.1 asserts the
> property instead: the diff is **confined** to the write path, every removed line is justified, the
> write contract is unchanged from `main` except for the intended insert, and both directions are
> failable. R-8.2…R-8.6 are unchanged "must not change" rows.

- [ ] **R-8.1 — the built-in tier is NOT reduced (re-cut: the shared write body gains the INSERT path
  and nothing else in it moves).**
  > **Why this row no longer asserts an "empty diff".** W-3 lands the declared-table insert path
  > *inside* `apps/tauri/src-tauri/src/infrastructure/application_data/commands.rs`: `write()` returns
  > `record_missing_error` when the named key is absent (`commands.rs:726-728` and `762-764`), so the
  > file MUST change for a write to a new key to create a row. An "empty diff" clause would therefore
  > fail a correct build — it asserted a shape the fix contradicts, not the property this row exists
  > for. The row now binds the diff's **shape** (confined, every removed line justified) plus the write
  > contract's **observable behaviour driven from `main`**, which is what "the built-in tier is not
  > reduced" actually means, and it binds BOTH directions (see EDGE).
  - **EXPECT A — the diff is CONFINED, not empty.** Quote `git diff --stat origin/main...HEAD --
    apps/tauri/src-tauri/src/infrastructure/application_data/commands.rs` and `git diff -U3
    origin/main...HEAD -- <same path>`, including **every** `@@` hunk header with the function its
    context line names. Every hunk must sit inside `write()`, a helper `write()` newly adds,
    `record_missing_error()`, or that file's `#[cfg(test)]` module. A hunk touching `read()`, `watch()`,
    `unwatch()`, `delete()`, `declare()`, `resolve_declaration()`, `guard_application_write()`,
    `key_map()`, `diff_fields()`, `normalize_row()`, `bump_and_notify()`, or the
    `ApplicationDataWriteResult` field list is a **FAIL — quote the hunk.**
  - **EXPECT B — every removed line is justified.** Enumerate each `-` line of that diff. A removed
    `#[test]`, `assert`, match arm or branch is a FAIL unless the same hunk replaces it with an
    equivalent-or-stronger assertion (quote both sides). A removed `fn` other than a signature change
    *inside* `write()` is a FAIL.
  - **EXPECT C — the write contract, driven from `main`, is unchanged EXCEPT for the insert.** Drive
    the built-in tier on a built-in declared table and quote every result: (a) existing key + a changed
    value ⇒ `updated === 1` and the next read shows the new value; (b) existing key + the IDENTICAL
    value ⇒ `updated === 0`, no version bump, no notification (the documented one-diff rule,
    `commands.rs:183-193`); (c) an EMPTY `set` ⇒ the named error `… carries an empty set` (guard
    unchanged); (d) a real change advances `_rowVersion` by exactly `1` and re-stamps `_updatedAt`
    (quote both, before/after); (e) a read still returns the ordinary `{version, rows, retention}`
    shape.
  - **EXPECT C′ — THE INTENDED CHANGE, stated as intended and quoted as the failability control.** A
    write naming a key that does **not** exist now **INSERTS**: record its `updated`, then a read with
    `where:[{field:"<pk>", eq:<the key>}]` returns **exactly one row**. On the pre-W-3 body this same
    call is **REJECTED** with `record […] does not exist in application '…' table '…'` — quote that
    detail from the pre-change comparison (or from a build where it still appears) and FAIL C′. This
    leg is why EXPECT A can no longer be "empty", and it is what proves the insert path landed.
    F-7.36 (`functional.md`) owns the same observable from the **installed** tier.
  - **EXPECT D — not vacuous, and the tier below stays reachable.** Every `R-2.x` built-in command
    still resolves from `main` (cross-run `R-2.1`…`R-2.4` above), **and** a built-in
    `application_data_read` on an installed app's **declared** table still succeeds and returns the
    ordinary `{version, rows, retention}` shape — and where the round produced an installed-tier write
    (F-7.36 / F-7.12 / P-1 in `functional.md`), that exact row comes back (tier 1 takes the id from the
    payload by design). Quote both; if no installed-tier write was made this round, say so instead of
    quoting an empty pair as equality (G-469).
  - **EDGE (both directions — an "empty or tiny diff" is no longer a pass).** A diff that rewrites
    `delete()` "for symmetry", adds a second result field, or relaxes an existing assertion is a FAIL
    even with every row above green — tier 1 is the surface every shipped application depends on. A
    write that reports `updated: 1` for an identical value is a FAIL of the one diff rule. **And an
    EMPTY `commands.rs` diff is a FAIL too**: the plan binds W-3 to that file, so no hunk here means the
    insert path did not land — report the deviation (and the file that carries it, if any) rather than
    scoring EXPECT A green; conversely C′ passing while A reads "empty" means the two readings describe
    different trees — record both and FAIL the row on the contradiction.

- [ ] **R-8.2 — two SEPARATE refusal vocabularies; neither grows into the other.** Read
  `src/applications/installed_apps/mod.rs` (`InstalledAppRefusalCode`) and its unit pin, plus the new
  authority vocabulary.
  - EXPECT: the installer vocabulary is **exactly 22** codes — quote the committed pin's assertion and
    its count; the authority vocabulary is a **separate six** (`action_not_declared`,
    `action_not_grantable`, `consent_required`, `scope_denied`, `caller_unknown`, `app_not_installed`);
    the two types are distinct (no authority code is smuggled into `InstalledAppRefusalCode`, and the
    frontend mirrors stay distinct: `INSTALL_REFUSAL_COPY` vs `CAPABILITY_REFUSAL_COPY`).
  - EDGE: a 23rd installer code added to carry an authority refusal is a **plan defect** — report it,
    never accept it as "the natural place". The consent commands legitimately reuse the FROZEN
    vocabulary (`manifest_invalid_field` with `field: "capability"`, `id_not_installed`) — that is
    reuse, not growth; F-7.21 asserts it.

- [ ] **R-8.3 — the child document's transport is unchanged.** `apps/tauri/src-tauri/tauri.conf.json`
  is unmodified (`app.security.csp`, `devCsp`, `withGlobalTauri: false`); the served child CSP string
  in `applications/installed_apps/scheme.rs` is byte-identical to its pre-#3146 value and still
  contains `connect-src ipc: http://ipc.localhost`.
  - EXPECT: quote the CSP string from `scheme.rs` and the `tauri.conf.json` keys; `git diff --stat` for
    `tauri.conf.json` empty. The shim adds ONE function to the host-authored bootstrap — it must not
    change the CSP, must not add `withGlobalTauri`, and must not introduce `__TAURI__`.
  - EDGE: a relaxed `connect-src` or a `withGlobalTauri: true` is a FAIL of this row AND of
    `webview-security-boundary` — the child's refusal must stay an ACL refusal, never a CSP refusal
    (F-2.2's EDGE depends on the transport staying reachable).

- [ ] **R-8.4 — no false refusals from the new manifest validator, and the absent key stays absent.**
  - EXPECT: all seven #3147 package fixtures from `build-package-fixtures.mjs` still produce the codes
    their committed expected-output manifest names — in particular the **valid** package still installs
    (a validator that now requires `capabilities`, or that rejects a package without it, is a total
    FAIL). The five #3147 behaviour fixtures from `build-behaviour-fixtures.mjs` still install. Quote
    each install's result.
  - EXPECT: a package with **no** `capabilities` key produces a normalized `<FREDO_DATA_DIR>/
    installed-apps/<id>/manifest.json` (and a `record.json`) where the key is **ABSENT** — not
    `"capabilities": null`, not `{}`. Quote the file. This is the on-disk half of the fail-safe NFR.
  - EDGE: `manifestVersion` is still `1`; the key is ADDITIVE and OPTIONAL. A bumped
    `manifestVersion`, or `capabilities` made mandatory, is a FAIL of the additive-only contract
    (a v1 package authored before #3146 must keep installing).

- [ ] **R-8.5 — the built-in application-data surface behaves exactly as before.** Cross-run
  `.opencode/tests/application-data/` (declared/canonical store rows) at the same tip.
  - EXPECT: that suite's declared-table rows (ensure/declare/read/write/delete/validate on a BUILT-IN
    application id) are green and **unmodified by this spec** (`git diff --stat origin/main...HEAD --
    .opencode/tests/application-data/` empty). Quote the run and the diff.
  - EDGE: editing that suite to accommodate the dispatcher is a **plan defect** — report it, never
    accept "suite updated". The dispatcher is a NEW surface in front of those bodies; it must not
    require them to change.

- [ ] **R-8.6 — consent never becomes a declaration.** Read the capability store's writes and the
  consent store.
  - EXPECT: `installed_app_consent_grant` cannot create a declaration (a grant for an undeclared
    capability is refused — F-7.21), the consent file lives at `<app_data_dir>/installed-apps-consent.
    json` **outside** the integrity-pinned `installed-apps/<id>/` tree (quote both paths and confirm
    the consent path is not inside an install directory), and it is versioned (`{"version":1,…}`) and
    written atomically (tmp + rename visible in the source, quoted).
  - EDGE: a consent record placed inside `<id>/` would be covered by the integrity manifest and could
    never be updated without a mismatch — a FAIL. A consent store with no version field is a FAIL of
    the additive-evolution contract.

## R-9 — The #3145 authoring kit must not become a second source of truth, and must not widen the install tier

> These rows are the "must not change" counterpart of `functional.md`'s **AC-8** group (#3145).
> The kit is a **projection** of three shipped things — the theme contract, the dispatch table and
> the manifest/capability validator. Each row below names the widening or the drift it would catch.
> **One exception to "must not change", stated up front: R-9.4.** `docs/ARCHITECTURE.md` MUST change
> (its installed-applications limitation table contradicts the shipped schema, `functional.md`
> F-8.16), so R-9.4 binds the diff's **shape** — confined and justified — never an empty diff.

- [ ] **R-9.1 — the theme is still ONE source, and the transport is untouched.**
  - EXPECT (the **exact** assertions — a subject is not a check): every `name → varName` pair **and**
    every derivation weight in `app/theme/contract/**` is **identical to `origin/main`**
    (`git diff origin/main...HEAD -- apps/ui/src/app/theme/contract/` shows **no** modified pair or
    weight — quote the diff; an added **named export** is the only permitted change); the contract's
    token **count grows by 0** (`SEMANTIC_TOKENS.length` before and after, quoted); `app/theme/
    system.ts`'s emitted Chakra config is unchanged; the kit's generator is a **consumer** of the
    contract — grep `packages/fredo-theme/` for a second hard-coded token list ⇒ **0**; and the
    transport files are byte-unchanged: `shared/installed-apps/themeCapture.ts` still reads the live
    DOM (no `SEMANTIC_TOKENS` import added), `installed_apps_push_theme` is still the one push
    command, `scheme.rs`'s `theme_style_block` still inlines `:root { … }`, `bootstrap.js`'s
    `__FREDO_APPLY_THEME__` is still the one apply path. Quote each and its `git diff --stat`.
  - EDGE: a kit that ships its own resolved **values** (not `var()` expressions) is a FAIL of NFR-5
    even if every parity row still passes — it would become a second colour source the moment the
    user changes an accent. A second token enumeration that drifts from the contract is the same
    FAIL. **A superset-only check is not enough on its own**: the published-var **coverage** inverse
    is `functional.md` F-8.24, and the two are bound together (a name the host never writes is the
    one lie a name-contract package can tell). Cross-run `theme-contract` and `theming`.

- [ ] **R-9.2 — the v1 manifest contract is additive-only, so a package authored before #3146 keeps
  installing.**
  - EXPECT: `SUPPORTED_MANIFEST_VERSION` and `CAPABILITY_MANIFEST_VERSION` are both still `1`
    (`mod.rs:97,108`); `MANIFEST_TOP_LEVEL_KEYS` is still the 8-key set with `capabilities` **8th**
    (`manifest.rs:91-100`); `capabilities` is still **optional** — all seven #3147 package fixtures
    (none of which declares capabilities) still produce the codes their committed manifest names,
    and in particular `qa3147-valid` still installs. A package with **no** `capabilities` key still
    normalizes to a `<id>/manifest.json` where the key is **ABSENT** (not `null`, not `{}`) — quote
    the file.
  - EDGE: a schema generation that makes `capabilities` **required**, or that bumps
    `manifestVersion`, is a FAIL of the additive contract (R-8.4 is the sibling assertion from the
    #3146 side). **The published schema must not be stricter than the parser**: a `check` that
    refuses a package the product installs is a FAIL of NFR-6's "one machine-readable schema".

- [ ] **R-9.3 — the kit adds no command, no capability and no window class.**
  - EXPECT: the installed-app command list in `lib.rs`'s `generate_handler!` is **unchanged** by this
    spec — quote the `installed_app`-prefixed name list before/after and show it equal (this spec
    adds **no** backend command; development mode's command belongs to #3241);
    `DISPATCH_TABLE` is still the eight ordered actions (`dispatch.rs:87-96`); the capability
    directory still has **exactly one** file matching an `installed-<probe>` label, with
    `windows: ["installed-*"]`, no `webviews`, no `remote`, and its `permissions` exactly the ordered
    8-entry named companion-host set re-cut by Spec #3502 (`core:event:allow-listen`,
    `core:event:allow-unlisten`, `core:event:allow-emit`, `allow-companion-binding-get`,
    `allow-companion-binding-teleport`, `allow-installed-apps-list`, `allow-llm-chat-with-status`,
    `allow-installed-app-invoke`; every `core:*` entry inside the 3-entry `core:event` allowlist) —
    the same parsed matcher F-2.5/R-1.3 use (never a raw `installed-` grep, G-430).
  - EDGE: a per-package capability file, a second capability matching `installed-*`, a permission
    outside the ordered named set, or a new label prefix minted by this spec is a FAIL. Quote the
    per-file matcher result beside each file's `windows` array.

- [ ] **R-9.4 — the docs edit is CONFINED and every hunk is justified (not "empty").**
  - EXPECT: quote `git diff --stat origin/main...HEAD -- docs/` and `git diff -U3` for each touched
    doc file. Every hunk must sit inside one of the rows this spec's ST-5 dispositioned: the
    installed-applications limitation table (`ARCHITECTURE.md` ≈`:1110-1125`), the FAQ's
    installed-applications answer, the `SECURITY.md` installed-application containment section, the
    `README.md` product-documents table, and the new `docs/authoring-applications.md`. A hunk
    touching any **other** doc section is a FAIL — quote it.
  - EXPECT (both directions): the confined hunks are **also** insufficient if they are merely
    deletions — `docs/ARCHITECTURE.md`'s stale "no `capabilities[]`" claim must be **replaced with
    the truth** (F-8.16(ii)), not removed. An empty `docs/` diff is a FAIL too: it means the
    corrected doc did not land.
  - EDGE: a "tidy-up" of a historical record (`references.md` G-records, release notes, archived
    docs) is a FAIL even when the new prose is better — those are append-only. Cross-run the
    `navigation-prose-retirement` suite: this spec re-cuts its PR-5 in place (`functional.md`
    F-8.18), so that one row is **expected** to change and no other row in it may.

_Evidence convention: quote the artifact. A build/unit gate quotes `EXITCODE=`; a static case quotes
the file:line and the assertion; a live case quotes the observed value._

---

## R-10 — the #3144 management surface must not widen the frozen boundary, hollow the pane, or move the launcher

- [ ] **R-10.1 — the frozen vocabularies do not grow.**
  Read `apps/tauri/src-tauri/src/applications/installed_apps/mod.rs` (`InstalledAppRefusalCode` + its
  `ALL`/`as_str` unit pin) and the authority vocabulary (`authority.rs`).
  - **EXPECT:** `InstalledAppRefusalCode` is still **exactly 22** — quote the committed pin's assertion
    **and** its count; the authority vocabulary is still the separate **six**; the two types stay
    distinct (no authority code smuggled into `InstalledAppRefusalCode`; the frontend mirrors stay
    distinct: `INSTALL_REFUSAL_COPY` vs `CAPABILITY_REFUSAL_COPY`). #3144 reuses `id_not_installed` and
    `io_error` and adds **nothing**.
  - **EDGE:** a 23rd installer code added to carry the disabled/removal outcome is a **plan defect**
    (R-8.2) — report it; never accept it. This row is the #3144-shaped restatement of R-8.2's property
    (R-8.2 itself is NOT re-cut).

- [ ] **R-10.2 — the open path's behaviour for an ENABLED application is unchanged.**
  Read `apps/tauri/src-tauri/src/applications/installed_apps/commands_window.rs` (`installed_app_open`)
  and `window.rs` (`resolve_open_target`).
  - **EXPECT:** the disabled check (`lifecycle::is_disabled`) is inserted **before** `resolve_open_target`
    and changes nothing else: an enabled app still runs `resolve_open_target` → `scheme::verify_install`
    → `open_installed_app_window` as before; the singleton window behaviour, the `fredoapp` origin, the
    declared-table materialisation and the close path (`close_installed_window`) are untouched. Quote the
    inserted clause and the unchanged lines around it.
  - **EXPECT (live):** with A1 enabled, `installed_app_open` resolves and the `installed-<id>` window
    renders `installed-app-root` exactly as `F-1.3`/`S-5` already assert.
  - **EDGE:** a gate placed AFTER materialisation (so a disabled app still writes/registers tables) is a
    FAIL of the "no side effect from a disabled open" clause.

- [ ] **R-10.3 — a disabled application keeps its registry directory, so re-install is still refused.**
  Read `apps/tauri/src-tauri/src/applications/installed_apps/store.rs` (the `already_installed` check)
  and drive an install of an already-installed (and now disabled) id.
  - **EXPECT:** `installed_app_install` of a disabled app's id is still refused `already_installed` (the
    `<id>/` directory remains in the registry; disabling does not remove it). Quote the code.
  - **EDGE:** a disable that renames or hides the directory so the install check no longer fires would
    let a second copy land — FAIL.

- [ ] **R-10.4 — the pane's retained structure is intact.**
  `Read` `apps/ui/src/applications/settings-app/components/InstalledAppsSettings.tsx`; grep the
  `__tests__` for the retained assertions.
  - **EXPECT:** the pane keeps `role="list"`/`listitem`, and ALL of: the loading state, the empty state
    (`installed-apps-empty`), the populated state, the refusal state, the success state, and the
    `list-load-failed` state; the **absent-key render rule** (an absent optional key renders nothing);
    the **v1 limitations block** (`installed-apps-limitations`); the **install action row** with the
    unsigned-package note; and the **"no Open control here"** rule (quote it — the pane is a registry
    view). No new token, no new colour, no animation.
  - **EXPECT (the grants heading/intro carry the ADJUDICATED values, not the superseded high-risk-only
    datum — Adjudication 10.3; heading hook RE-CUT by #3498 ST-2):** the section heading reads
    `CONSENT_SECTION_HEADING` = **"What each application can reach"** on the `SettingsSectionGroup`
    `h3` carrying the `installed-apps-consent-heading` `headingTestId` data-testid hook, and the
    intro reads `CONSENT_SECTION_INTRO` = **"Every application declares what it needs. It can only
    reach what it declared for itself. Anything that can change data or run programs is refused
    until you allow it, for that application only."** on the group's description. The constant
    **names** are RETAINED; the element id + `aria-labelledby` form is RETIRED by #3498 ST-2 (the
    shared group exposes no heading element id); `CONSENT_SCOPE_LINE` is **kept verbatim**
    ("Allowing or revoking here never removes an application or its data."). Quote the heading/intro
    text actually rendered. A surviving `'Extra permissions'` heading, or the old high-risk-only intro,
    is a FAIL — and so is a heading read from the wrong element (assert against the element carrying
    the `installed-apps-consent-heading` heading hook, never a retired `aria-labelledby` target).
  - **EXPECT (`data-consent-state` values are the ADJUDICATED three — Adjudication 10.2):** every
    `installed-apps-consent-row` carries `data-consent-state` ∈ {`allowed`,`not-allowed`,`none`}; an app
    declaring **no** high-risk capability reads **`none`** (never `allowed`). Quote each row's value.
  - **FAILABILITY:** the pane's existing component/unit tests redden on any of the above changing.

- [ ] **R-10.5 — the launcher's untouched parts.**
  Read `apps/ui/src/applications/home/components/launcher/LauncherInstalledAppsSection.tsx`.
  - **EXPECT:** the section is still a **sibling of the app grid** with no verb, no place and no stroke;
    it still renders **nothing** when its filtered list is empty; the absence rule and the "own window"
    line are unchanged. The ONLY change is `filterInstalledApps` dropping `state === 'disabled'`;
    a **`failing`** app is still listed and openable.
  - **FAILABILITY:** the launcher's own unit test (`LauncherInstalledAppsSection.test.tsx`) reddens if
    the section gains a control or a keyboard-navigation surface.

- [ ] **R-10.6 — the capability / manifest / config boundary is the #3502 re-cut boundary (re-cut in
  place by Spec #3502; the pre-widening single-permission and no-`frame-src` clauses are superseded).**
  `Read` `apps/tauri/src-tauri/capabilities/installed-app-commands.json`, `permissions/app/default.toml`,
  `src/runtime/command_manifest.rs`, `src/runtime/capability_guard.rs` and `tauri.conf.json`.
  - **EXPECT:** `installed-app-commands.json` is the ordered 8-entry named companion-host set re-cut by
    Spec #3502 (`core:event:allow-listen`, `core:event:allow-unlisten`, `core:event:allow-emit`,
    `allow-companion-binding-get`, `allow-companion-binding-teleport`, `allow-installed-apps-list`,
    `allow-llm-chat-with-status`, `allow-installed-app-invoke`) with every `core:*` entry inside the
    3-entry `core:event` allowlist and no new grant outside the named set; `command_manifest.rs`'s
    three guards are green (registered ⊆ manifest; every registered command granted; the installed
    tier's one capability); `tauri.conf.json`'s `app.security.csp` and `devCsp` carry exactly the one
    appended `frame-src http://fredoapp.localhost fredoapp:` directive (every other directive
    byte-identical) and `withGlobalTauri:false` is unchanged. Quote the JSON and run
    `cargo test --lib --locked command_manifest` (quote the test names).
  - **EDGE:** a per-application capability, a command added outside the three named ones, a permission
    outside the ordered named set, or a second/wider `frame-src` is a FAIL.

- [ ] **R-10.7 — build hygiene.**
  Run and quote exit codes with `run-exitcode.ps1`:
  - `pnpm --filter @fredo/ui build` ⇒ `EXITCODE=0` (no TypeScript errors);
  - `cargo check --locked` (from `apps/tauri/src-tauri`) ⇒ `EXITCODE=0` with **zero** `warning:` lines.
  - **EDGE:** a suppressed warning (`#[allow(...)]`) to reach zero is a FAIL of the engineering rules.

- [ ] **R-10.8 — the lifecycle state is NOT read at startup.**
  `Read` `apps/tauri/src-tauri/src/lib.rs`'s setup closure; grep it for
  `lifecycle|installed-apps-state|read_state|is_disabled`.
  - **EXPECT:** **zero** hits — nothing is added to the setup closure; the state file is read only per
    listing (`installed_apps_list`) and per `installed_app_open` (R-5.5 of #3147 holds). Quote the
    grep's zero line count together with the resolved path it scanned (a zero over the wrong file is
    not a pass).
  - **CONTROL:** the same grep over `commands_install.rs` / `commands_window.rs` MUST return hits — the
    absence above is real, not an instrument aimed at the wrong file (G-408/G-469).

- [ ] **R-10.9 — the superseded pin is re-cut, in BOTH directions (G-374).**
  - **EXPECT A (the old assertion is gone):** grep `functional.md` and
    `apps/ui/src/applications/settings-app/components/__tests__/InstalledAppsSettings.test.tsx` for
    `querySelectorAll('button').length === 0` — **zero** surviving occurrences (the three re-cuts in
    `RECUTS.md` applied). Quote the zero line count **and** the scanned paths.
  - **EXPECT B (the replacement is TRUE against the shipped component):** the entry row renders
    **exactly** its state's management controls (`installed-apps-disable`/`-enable` + `-remove`) and no
    other button; the consent `grant`/`revoke` controls are **outside** every entry row (assert their
    nearest `[data-testid="installed-apps-entry"]` ancestor is `null`). Quote the component's rendered
    control set.
  - **FAILABILITY:** a row weakened to "≥1 button" reddens EXPECT B's exactly-set clause; a surviving
    `length === 0` reddens EXPECT A.
  - **EDGE:** a test that deletes the pin outright (rather than re-cutting it) also fails this row —
    the guarantee (no grant/revoke control inside a row) must remain asserted.

- [ ] **R-10.10 — the install-time refusal copy never renders in the INVENTORY context (an ABSENCE
  assertion — it fails loudly on reinstatement).**
  Read the inventory surfaces — `InstalledAppsSettings.tsx`, the NEW
  `apps/ui/src/shared/installed-apps/failureReasons.ts` (Adjudication 10.4, add to ST-3's owner files),
  and `apps/ui/src/shared/installed-apps/refusals.ts` — and drive the failing inventory row live.
  - **EXPECT (absence, with the exact install-time text quoted):** neither of these two
    `INSTALL_REFUSAL_COPY` sentences is **rendered** in the inventory context:
    - `INSTALL_REFUSAL_COPY[io_error]` = **"Fredo couldn't finish that install."**
    - `INSTALL_REFUSAL_COPY[id_not_installed]` = **"That application isn't installed any more."**
    Neither may appear in `installed-apps-entry-failure` (for a damaged-but-installed app), in
    `installed-apps-action-refusal`, or anywhere else in the pane / the launcher.
  - **EXPECT (the positive control — a vacuous absence is not a pass, G-408/G-469):** the SAME round
    shows `installed-apps-entry-failure` rendering a **non-empty** sentence from
    `installedAppFailureReason(entry.failureCode)` for a `failing` row — so the absence of the two
    install-time sentences is a real reading, not a blank pane. Quote both the absent-string check
    (zero hits, with the scanned paths) and the present sentence.
  - **WHY (the honest-module property):** the two contexts assert **different claims** — an install/open
    refusal claims *"the package was refused"*; an inventory failure claims *"the installed
    application's record is unreadable"* — so this is **one source per claim**, not a second source of
    truth for one claim. The mapping is `code → copy` **per context**, so neither can silently borrow
    the other's text. A future "unification" of the two modules that reintroduces the install-time
    sentence for an installed application **fails at this row**, at that moment.
  - **FAILABILITY:** a unification that points the inventory row back at `INSTALL_REFUSAL_COPY`
    reddens this row (the two sentences render again).
  - **EDGE:** a `failing` row whose reason is the *install* sentence is exactly the defect; a row whose
    reason is a paraphrase is a **copy** finding to route to UI/UX, not a PASS by substitution.

---

## R-11 — the #3241 development mode must not widen reach, mark a normal install, or move the two tiers

> These rows are the "must not change" counterpart of `functional.md`'s **`## #3241`** group.
> Development mode is a **load** decision that adds **one** command granted to the **built-in** window
> class only; every property below is what it must not disturb. Two exceptions to "must not change",
> stated up front: **R-11.4** (`store.rs` gains the marker) and **R-11.6** (the two list components
> gain the badge) — those files MUST change, so those rows bind the diff's **shape** and the
> **released-arm byte-identity**, never an empty diff.

- [ ] **R-11.1 — the installed tier's grant is still exactly one capability, granting the ordered 8-entry
  named companion-host set (RE-CUT by Spec #3502; the pre-widening "one permission, no `core:*`" is
  superseded, never deleted).**
  Read `apps/tauri/src-tauri/capabilities/installed-app-commands.json` and run `F-2.5` / `F-2.6`'s
  **parsed-JSON matcher** (never a raw `installed-` grep, G-430).
  - **EXPECT:** the installed-tier capability is the #3502 re-cut boundary: `windows` exactly
    `["installed-*"]`, no `webviews`, no `remote`, `permissions` exactly the ordered 8-entry named
    companion-host set — `core:event:allow-listen`, `core:event:allow-unlisten`,
    `core:event:allow-emit`, `allow-companion-binding-get`, `allow-companion-binding-teleport`,
    `allow-installed-apps-list`, `allow-llm-chat-with-status`, `allow-installed-app-invoke` — in that
    order, every `core:*` entry inside the 3-entry `core:event` allowlist, the file bytes equal to
    `INSTALLED_CAPABILITY_FILE_LITERAL`, and still **exactly one** capability file matches an
    `installed-<probe>` label. **The new `allow-installed-app-install-development` grant must NOT
    appear in this file** — it belongs to the built-in set (`permissions/app/default.toml`). Its
    appearance here is a total FAIL of AC 3's second half and of `F-10.9`.
  - **FAILABILITY:** the pre-change tree carried the single `allow-installed-app-invoke` permission, so
    this row is failable in both directions — its falsifiability is the **mutation**: adding a
    permission outside the named set (e.g. the development grant) to this file must redden it, and a
    same-set reorder must redden the ordered assertion. State the reading and the matcher's per-file
    result (quote `F-2.5`'s controls, which prove the matcher still returns hits).
  - **EDGE:** a capability minted per installed id (`installed-qa3146-no-capabilities`) is a FAIL of
    R-8.3's family rule as well.

- [ ] **R-11.2 — the frozen vocabularies do not grow, and the dispatch table does not move.**
  Read `apps/tauri/src-tauri/src/applications/installed_apps/mod.rs` (`InstalledAppRefusalCode` + its
  `ALL`/`as_str` unit pin), `authority.rs`, and `dispatch.rs`'s `DISPATCH_TABLE`.
  - **EXPECT:** `InstalledAppRefusalCode` is still **exactly 22** (quote the committed pin's assertion
    **and** its count); the authority vocabulary is still the separate **six**; the two types stay
    distinct (`INSTALL_REFUSAL_COPY` vs `CAPABILITY_REFUSAL_COPY` stay distinct on the frontend);
    `DISPATCH_TABLE` is still the shipped **ordered exact set** (cite `F-7.3` — a membership check
    passes a same-set reorder). **#3241 adds ZERO codes and ZERO dispatch actions** — its refusals
    reuse `already_installed`, `io_error`, `id_invalid`, `id_is_installed_app`,
    `integrity_record_corrupt`.
  - **FAILABILITY:** a 23rd installer code (or a 7th authority code, or a new dispatch row) reddens
    this row **and** `R-8.2` / `R-10.1`. The **pre-change tree carries 22/6/the same table**, so both
    directions are failable — the mutation is the discriminator.
  - **EDGE:** a refusal code renamed or **reordered** reddens the pinned wire-string assertion even
    with the count intact. Quote the enum's serde attribute as shipped.

- [ ] **R-11.3 — `installed_app_install`'s signature and its exactly-two-command guard are untouched.**
  Read `apps/tauri/src-tauri/src/applications/installed_apps/commands_install.rs`, its test module, and
  `src/lib.rs`'s `generate_handler!`.
  - **EXPECT:** `installed_app_install` still takes `archivePath: Option<String>` and returns
    `InstalledAppResult<InstalledAppEntry>` (quote the signature); the shipped guard asserting the
    module owns **exactly two** commands still passes (quote its test name verbatim at the tested
    commit); **no new `#[tauri::command]` was added to that file** — the development command lives in
    its own module. Quote the `generate_handler!` region showing `installed_app_install` and
    `installed_app_install_development` as separate entries.
  - **FAILABILITY:** adding the mode as an argument on the SHIPPED command would change its signature
    and redden this row; putting the new command inside `commands_install.rs` reddens the
    two-command guard.
  - **EDGE:** `store::install_archive` must still be the public entry point and must delegate with
    `Released` (`F-10.11` pin 5) — a released install that diverged is a FAIL here too, because the
    shipped path is the one every existing row depends on.

- [ ] **R-11.4 — a RELEASED install is byte-identical: same record, same manifest, same served
  document, same title, and NO marker file (shape-of-diff row, never "empty diff").**
  - **EXPECT (on disk):** for a package installed through the ordinary path,
    `<FREDO_DATA_DIR>/installed-apps/<id>/` contains `manifest.json`, `record.json`, `files/` and
    **no** `development.json`; the `record.json` and `manifest.json` bytes are **identical** to the
    same package installed on the pre-change tree (hash both sides and quote the digests — an
    equality that must not be vacuous, G-469: **both digests must be non-empty and name the same
    subject**).
  - **EXPECT (served document):** the released install's served bytes are **unchanged** — quote the
    host's served `<style>`/document head from a native read and show the development band's markup is
    **absent** (`F-10.2`'s control is the live form; this is its on-disk/wire twin). A released
    document whose bytes differ by the band's CSS rule **is expected** (the rule is in `PANEL_CSS`,
    which every document carries) — the assertion is that **no band MARKUP** is emitted for a released
    build, not that the CSS string is identical. Say plainly which you compared.
  - **EXPECT (title):** `F-10.1`'s released control — title exactly the `displayName`, **byte-identical**:
    no `Development — ` prefix, no marker token (the constant is `DEVELOPMENT_TITLE_PREFIX`, so a
    released title that merely lacks a *suffix* is not enough — assert equality).
  - **FAILABILITY:** a marker written for a normal install reddens; a `record.json` that gained a
    `mode` field reddens (the record's shape is a frozen contract — the mode is deliberately **not** a
    record field); a released document that emits the band's markup reddens.
  - **EDGE:** the marker file's presence is what marks, so a `development.json` present with
    `{"development": false}` or any other content still reads **development** (`F-10.11` pin 1) —
    there is no "false" form. A revert of the slice leaves an ordinary install readable as released;
    a build installed *by* the slice reads released after a revert (quote whether you observed it).

- [ ] **R-11.5 — the authority path gains no mode input (the one change that would grant privilege).**
  Read `authority.rs`'s `read_authority_grants` and `dispatch.rs`'s `AuthorityInputs`.
  - **EXPECT:** `read_authority_grants` reads **exactly two** sources — the canonical `manifest.json`
    and the host-owned consent file — and never opens the development marker. Grep both files for
    `development.json`, `DEVELOPMENT_FILENAME`, `read_development_marker`, `InstalledAppMode` ⇒
    **zero hits**, with the resolved paths quoted beside the counts. `AuthorityInputs` carries no mode
    member (quote the struct). **CONTROL:** the same grep over `store.rs` MUST return hits — the zero
    above is aimed at the right file (G-408/G-469).
  - **FAILABILITY:** wiring `mode` into the approval path (e.g. "dev builds skip consent") reddens
    this row **and** `F-10.8` — the live row is the measurement, this is the structural reason.
  - **EDGE:** a refactor that renames `read_authority_grants` must re-point this row, not delete it —
    the property is "the function the dispatcher uses to learn reach reads no marker".

- [ ] **R-11.6 — the two list surfaces' retained structure is intact, and the released row's DOM grows
  by exactly the mode attribute.**
  Read `apps/ui/src/applications/settings-app/components/InstalledAppsSettings.tsx`,
  `apps/ui/src/applications/home/components/launcher/LauncherInstalledAppsSection.tsx` and the
  **shared badge** `apps/ui/src/shared/installed-apps/InstalledAppModeBadge.tsx`.
  - **EXPECT:** the state vocabulary is unchanged and separate — `data-app-state` ∈
    {`working`,`failing`,`disabled`} with its three words, and the mode is a **separate** attribute
    (`data-app-mode`) plus a separate node (never folded into `STATE_WORDS`). A released row's DOM
    differs from the pre-change row **only** by the added `data-app-mode="released"` and the absent
    `-mode` node; **RE-CUT BY Spec #3503 ST-3 (R-3.1) — the launcher entry's accessible name is no
    longer the bare `displayName`**: the composed name now carries the entry's SOURCE CLASS as well
    (`"<displayName>, third-party app"`, with the shipped development clause retained THIRD:
    `"<displayName>, third-party app, development build"`), because both tiles' `aria-label` masks
    their subtree so the painted class badge is otherwise never announced. The retired composer is
    `installedAppEntryAccessibleName`; the ONE composer is `appInventoryAccessibleName`
    (`apps/ui/src/shared/app-inventory/appInventory.ts`). Assert the NEW composed name — a row that
    passes by leaving the old bare-name assertion in place is a FAIL (the shipped
    `getByRole('button', { name: 'Alpha' })` pin is exactly the contract this item falsifies);
    the launcher section still renders **nothing** when its filtered list is empty; the suite's
    `R-10.4`/`R-10.5` assertions still hold. **Both surfaces render the marker through the ONE
    shared badge** — grep both components for a second inline marker implementation ⇒ 0 matches.
    **Nothing here asserts a development marking's presence or absence** — this is the released
    control, and a released app is never marked (`F-10.7`).
  - **FAILABILITY:** a mode word folded into `STATE_WORDS`, a second badge implementation that can
    drift, or a released row that renders a `-mode` node reddens this row. The **unit tests**
    (`InstalledAppsSettings.test.tsx`, `LauncherInstalledAppsSection.test.tsx`,
    `InstalledAppModeBadge.test.tsx`) redden on any of it — quote the run.
  - **EDGE:** the description slot (#3244's `installed-apps-entry-no-description`) is **byte-identical**
    — do not touch it, and do not let the badge displace it (the badge is a sibling). A row that
    passes by editing this file's retained assertions is a **plan defect** — report it.

---

## R-12 — the declared-data caps must not move any existing refusal, budget, or reach

- [ ] **R-12.1 — the four new cap checks did not change any pre-existing refusal** (extends **R-8.4**, which stays byte-unmodified).
  - **EXPECT:** run `build-package-fixtures.mjs` (seven packages) and `build-behaviour-fixtures.mjs` (five behaviour fixtures) on the tested tip and install **all twelve**; each produces the code its committed expected-output names, **in particular** `qa3147-valid` installing cleanly and `qa3147-bad-manifest` still producing `manifest_unknown_field` at `field: "sandbox"`. Quote every install result.
  - **EXPECT (the unit half — the precedence site):** `cargo test --lib --locked` green on the shipped manifest pins, quoting verbatim each name that asserts an existing refusal **at its own path**: `capabilities.version` (`manifest.rs:1300-1307`), `capabilities.highRisk[1]` (`:1311-1319`), `capabilities.highRisk[0]` for the non-string and the duplicate case (`:1331-1348`), `capabilities.data.tables[0].source` (`:1350-1365`), `capabilities.data.tables[0].engine` → `manifest_unknown_field` (`:1367-1377`), the unusable-table case (`:1379-1388`) and the missing-`tables` case (`:1390-1397`).
  - **EXPECT (the control that makes this a reading, not an empty equality):** a **cap-breach package** installed in the **same round** produces the caps refusal with `field: "capabilities.data.tables"` — proving the reader still reaches the cap block (a validator that returned early would leave the twelve pre-existing installs green **and** the cap fixture installing, which this control reddens).
  - **EDGE / FAIL:** if a developer reorders the checks, the caps refusal may **precede** a shape refusal — e.g. a package with both a duplicate `highRisk` id and 17 tables would report the count instead of the duplicate. That is a FAIL of this row **and** the fix belongs in ST-1 (the checks go last), never in a re-cut of R-8.4.

- [ ] **R-12.2 — the archive budgets are unchanged** (extends **R-8.3**'s spirit for the budget constants; the constants themselves are `mod.rs`).
  - **EXPECT:** `MAX_ARCHIVE_ENTRIES = 4_096` (`mod.rs:156`, pinned `:459`), the 256 MiB total-uncompressed budget and the 64 MiB per-file budget are byte-unchanged; quote the constants and the three at-cap / cap+1 unit pins in `archive.rs` (all three ⇒ `archive_too_large`). `#3240` adds **three new** caps beside `MAX_APP_ID_CHARS` (`manifest.rs:75`) and **must not touch** these three.
  - **EDGE / FAIL:** a fourth archive constant, or a changed value — the two budgets are different subjects (archive size vs declared rows) and must stay independent. Say which one moved if the diff shows one.

- [ ] **R-12.3 — no refusal code was added, and no capability/command was added to carry the caps** (extends **R-8.2** and **R-1.3**; neither is re-cut).
  - **EXPECT (vocabulary):** the four committed count pins green and quoted — `InstalledAppRefusalCode::ALL.len() == 22` (`mod.rs:359`) and the distinct-wire-string pin (`:378`); `refusals.test.ts` `toHaveLength(22)` ×2 (`:34`, `:89`), `Set(sentences).size === 22` (`:44`), exact key-set vs `INSTALL_REFUSAL_COPY` (`:47`); `docs/authoring-applications.md` §7 still **22** code rows; `x-fredo-refusal-codes` still the 22 strings (`manifest.rs:2087-2090`). **R-8.2 is NOT re-cut** — the reuse decision means no churn is owed.
  - **EXPECT (reach):** `capabilities/` enumerated by **directory listing** shows **exactly one** file matching `installed-*` — `installed-app-commands.json`, granting the ordered 8-entry named companion-host permission set re-cut by Spec #3502 (`core:event:allow-listen`, `core:event:allow-unlisten`, `core:event:allow-emit`, `allow-companion-binding-get`, `allow-companion-binding-teleport`, `allow-installed-apps-list`, `allow-llm-chat-with-status`, `allow-installed-app-invoke`; every `core:*` entry inside the 3-entry `core:event` allowlist; no `webviews`, no `remote`) — and **every other** capability's `windows` is `["main","terminal","doom","app-*"]` or a strict subset (Spec #3563 retired the #3383 `companion-overlay` third-class file, so the directory holds exactly four capability files) — R-1.3's property, quoted. `DISPATCH_TABLE` is still **8** actions in order (`dispatch.rs:87-96`).
  - **EDGE / FAIL:** a 23rd code, a new `capabilities/*.json`, or a new dispatch action ⇒ **FAIL and plan defect** — AC4's precondition is **recorded, not built**, and no capsule may implement a pin. **`field` is not asserted here as a set** — it is free-form by contract; do not add a closure over field values.

- [ ] **R-12.4 — the built-in path's retention behaviour is unchanged** (cross-runs `.opencode/tests/application-data/`, whose **R-6** is extended in place).
  - **EXPECT:** `lifecycle.rs`'s `resolve_retention`, `prune_declared_tables`, `prune_declared_table`, `DEFAULT_MAX_ROWS` (`:47`), `DEFAULT_RETENTION_DAYS` (`:49`) and both knobs (`:52`, `:54`) are **byte-unchanged** — quote the diff stat for `infrastructure/application_data/lifecycle.rs` (**expected EMPTY**: no #3240 file list contains it) and the four constants. Then run `.opencode/tests/application-data/regression.md` (its R-1…R-13) at the same tip and report green.
  - **EXPECT (the semantic half):** a **built-in** declaration with `retention: {"maxRows": null}` still resolves to an **idle** bound (`lifecycle.rs:119-124`) — the installed tier's new rule (R-3.2 refuses that shape) must **not** leak into the shared `resolve_retention`. Quote a built-in-path reading that shows the idle bound survives.
  - **EDGE / FAIL:** any hunk in `lifecycle.rs` is a FAIL of NFR-4 — the installed tier's rules are enforced in the **installed tier's reader**, not in the shared resolver. A non-empty diff here means the developer "closed the unbounded path" in the wrong layer, which would change every built-in application's behaviour.

- [ ] **R-12.5 — `store.rs` is untouched** (the merge-order invariant vs #3241, Architect §10).
  - **EXPECT:** `git diff --stat origin/main...HEAD -- apps/tauri/src-tauri/src/applications/installed_apps/store.rs` shows the file **unchanged by #3240's own commits** — i.e. every hunk present is attributable to #3241's landed refactor (state which), and **no hunk carries a declared-data cap check**. Grep the file for `MAX_DECLARED_` and for `tables.len()` in the install path ⇒ **zero** hits.
  - **EXPECT (why this matters, quoted rather than argued):** on the tested tree `install_archive` is a **one-line delegation** to `install_archive_with_mode` (`store.rs:732-737`), and the real body is `install_archive_with_mode` (`:750-837`). A cap check placed in the **wrapper** would compile and **never run on the real install path** — a silent no-op that every F-11 row would then catch, but which this row catches at the layer instead of the symptom.
  - **EDGE / FAIL:** a cap check in `store.rs` (any shape) ⇒ FAIL, name the hunk. A check in `install_archive_with_mode` is **also** a FAIL here (the plan's NFR-1 puts it in `manifest.rs`) **unless** the developer documents a deliberate move and it lands in the **shared body** — in which case report the deviation and require F-11.1…F-11.9 all green on it, never accept a plausible reading.

- [ ] **R-12.6 — the live refusal surface is unchanged** (the UI files belong to no capsule).
  - **EXPECT:** `apps/ui/src/shared/installed-apps/refusals.ts`, `types.ts`, `RefusalBlocks.tsx` and `apps/ui/src/applications/settings-app/components/InstalledAppsSettings.tsx` carry **no diff attributable to #3240** (state any hunk that belongs to #3144/#3241 and name the spec). The copy sentence `INSTALL_REFUSAL_COPY.manifest_invalid_field` is byte-identical to `main`'s — quote both. `INSTALL_REFUSAL_FAMILY` still maps the code to `package-rejected` and `REFUSAL_FAMILY_STYLE` to the `error` severity, so the four new refusals inherit family/severity with **zero** frontend change (quote the two map entries).
  - **EDGE / FAIL:** a diff in those four files is a **plan misread** to report — the caps arrive under a code whose family, style and sentence already ship. A changed sentence is a **copy change needing PO approval**, never a QA or developer decision (and it would redden F-11.10(b)).

---

## R-13 — the addon source changes nothing that already ships (#3503)

> **Spec #3503 EXTENDS this suite IN PLACE.** These rows are the "must not change" baseline for the
> addon-folder source and the one app inventory: the registry arm, the installed tier's reach, the
> frozen vocabularies and the two shipped trust surfaces. Row ids are **PROVISIONAL** (`R-13.1` … `R-13.9`),
> reserved after reading this file's tail (`R-12.6`) at `ba1f2180` (G-549). A row asserting a NON-CHANGE is
> carried by an **empty diff over the named sources plus a command control** (G-544).

- [ ] **R-13.1 — the installed tier's reach is still exactly one capability, granting the ordered
  8-entry named companion-host set** (extends the re-cut **R-1.3** and **R-12.3**; RE-CUT by Spec
  #3502 — the pre-widening "exactly one command, one permission, no `core:*`" is superseded, never
  deleted).
  - **EXPECT:** a directory listing of `apps/tauri/src-tauri/capabilities/` shows **exactly one** file whose
    `windows` matches `installed-*` — `installed-app-commands.json` with `windows: ["installed-*"]`, no
    `webviews`, no `remote`, and `permissions` exactly the ordered 8-entry named companion-host set
    (`core:event:allow-listen`, `core:event:allow-unlisten`, `core:event:allow-emit`,
    `allow-companion-binding-get`, `allow-companion-binding-teleport`, `allow-installed-apps-list`,
    `allow-llm-chat-with-status`, `allow-installed-app-invoke`; every `core:*` entry inside the 3-entry
    `core:event` allowlist); every other capability's `windows` is `["main","terminal","doom","app-*"]`
    or a strict subset (Spec #3563 retired the #3383 `companion-overlay` third-class file; the
    directory holds exactly four capability files). Quote the per-file matcher result beside each
    file's `windows` array.
  - **CONTROL:** the matcher applied to `app-terminal` matches `app-*`, and `installed-x` matches `installed-*`
    but NOT `app-*` — the two tiers stay separable.
  - **FAIL:** a NEW capability file, a permission outside the ordered named set, a `core:*` outside the
    3-entry event allowlist, or a pattern matching both families. The three addon commands are
    **built-in-class only** (registered in `lib.rs`, listed in `runtime/command_manifest.rs`, granted in
    `permissions/app/default.toml`, in NO other capability file).

- [ ] **R-13.2 — every command the spec adds is granted to the built-in class, and the installed tier's
  capability file carries the ordered 8-entry named companion-host set** (the command-list/grant chain;
  RE-CUT by Spec #3502 — the pre-widening "byte-identical to the pre-change single-permission file" is
  superseded, never deleted).
  - **EXPECT:** `cargo test --manifest-path apps/tauri/src-tauri/Cargo.toml --lib --locked` green on both
    `runtime::command_manifest::tests` guards — `every_registered_command_is_in_the_manifest` (SUPERSET
    direction) and `every_registered_command_is_granted_to_the_built_in_windows` (the grant + the four built-in
    labels). Quote each title VERBATIM (G-419). Then read `capabilities/installed-app-commands.json` and
    quote it: its `permissions` are exactly the ordered 8-entry named companion-host set (`core:event:allow-listen`,
    `core:event:allow-unlisten`, `core:event:allow-emit`, `allow-companion-binding-get`,
    `allow-companion-binding-teleport`, `allow-installed-apps-list`, `allow-llm-chat-with-status`,
    `allow-installed-app-invoke`; every `core:*` entry inside the 3-entry `core:event` allowlist), its
    bytes equal the re-cut `INSTALLED_CAPABILITY_FILE_LITERAL`, and **none of the addon commands'
    permissions appears in it** (they are granted in `permissions/app/default.toml` only).
  - **FAIL:** a registered-but-ungranted addon command, an addon-command permission inside the installed
    capability file, a permission outside the ordered named set, or a new permission set.

- [ ] **R-13.3 — the registry arm's verify-at-serve and its one-read-hash discipline are unchanged.**
  - **EXPECT:** `scheme.rs`'s registry path still reads a file ONCE and hashes THAT buffer before serving it (no
    read-twice / verify-then-open window, CWE-367) — quote the source lines; the whole-record verification before
    a window exists (`window.rs:38-45`) is unchanged; a hash mismatch on an INSTALLED package still renders
    `integrity_mismatch` on the LAUNCHER and creates no window. The addon arm reads no `record.json` — assert
    that from the source AND from a live addon open (F-13.8's tree).
  - **FAIL:** the addon arm weakening the registry arm's verify, or a registry mismatch that now creates a window.

- [ ] **R-13.4 — the listing contract stays ADDITIVE and its consumers are unchanged.**
  - **EXPECT:** `installed_apps_list` still returns `Vec<InstalledAppEntry>` and `InstalledAppEntry` gains only
    `origin` (always present); `apps/ui/src/shared/installed-apps/client.ts:185`, the module-scoped store,
    `companionTargetRefs.ts` and `orderClassification.ts` carry NO change attributable to this spec (quote the
    diff stat for each).
  - **FAIL:** a consumer edit needed to tolerate the new field, or `origin` absent on any listed entry.

- [ ] **R-13.5 — the settings section's identity and structure are unchanged.** Read `settingsCatalog.ts` and
  `InstalledAppsSettings.tsx`.
  - **EXPECT:** the section id is `installed-apps`, its nav testid `settings-nav-installed-apps`, its position in
    the Applications group and its default section unchanged; `installed-apps-pane` still renders the registry
    list with `installed-apps-entry` per app, `installed-apps-empty` for a genuinely empty registry,
    `installed-apps-limitations`, the install and development-install buttons and the #3463 gate order; the pane
    remains a registry VIEW — **no Open control is added**. Quote the label from `settingsCatalog.ts`.
  - **FAIL:** an id/testid move, an added Open control, or a third-party entry appearing without a class label.

- [ ] **R-13.6 — the frozen vocabularies do not grow, and the authority path does not move.**
  - **EXPECT:** `InstalledAppRefusalCode::ALL.len() == 22` (`mod.rs:277-300`, pins `:359`/`:378`); the copy map is
    still 22 rows; the six authority codes and `CapabilityId::ALL` (4) are unchanged; `DISPATCH_TABLE` is still
    **8** rows in order (`dispatch.rs:87-96`); `RESERVED_APP_IDS` is still **7** (`manifest.rs:103-111`); the
    installed tier still reaches exactly one capability, granting the ordered 8-entry named companion-host
    permission set (Spec #3502 re-cut). The addon folder's own condition is a STATE value, never
    a 23rd code.
  - **FAIL:** a new refusal code, a new dispatch action, an 8th reserved id, or a re-ordering. An addon refusal
    that needed a new code is a plan defect to report, not a vocabulary change.

- [ ] **R-13.7 — the two shipped trust surfaces still fire, unchanged, on installed packages.** Cross-run
  `.opencode/tests/installed-apps-disclosure/` (#3463) and `.opencode/tests/installed-apps-security-check/`
  (#3491) at the same tip.
  - **EXPECT:** both suites run green with their row ids and subjects unchanged; the #3463 disclosure text is
    EXTENDED (never replaced) and the acknowledgement store's fail-closed read is unchanged; the #3491 advisory
    check still runs at install time. Quote each suite's header and the run's row count.
  - **FAIL:** a re-cut that edits their assertions, a replaced disclosure sentence, or a suite skipped because
    "the surface moved".

- [ ] **R-13.8 — the launcher's untouched parts are untouched, and the third-party entries add no navigation.**
  - **EXPECT:** both list surfaces still render the state words as `data-app-state` ∈ {working, failing,
    disabled} and the mode attribute `data-app-mode` separately; the in-build grid's `aria-label="Applications"`
    is unchanged; the launcher section renders **nothing** when its filtered list is empty; third-party entries
    declare no new verb, place or stroke; `launcher-installed-apps-section` is retained.
  - **FAIL:** a mode/state word folded together, a new navigation surface for third-party entries, or an empty
    launcher section that now renders a placeholder.

- [ ] **R-13.9 — build hygiene.** `pnpm --filter @fredo/ui build` ⇒ `EXITCODE=0`; `cargo check --locked` (from
  `apps/tauri/src-tauri`) ⇒ `EXITCODE=0` with zero `warning:` lines. Use `run-exitcode.ps1`.
  - **FAIL:** an unbuilt warning, a TS error, or a suppressed warning (`#[allow(...)]`).

---

## AC-14 — #3498 regression: the Third-party apps pane on the shared section language

> **Spec #3498 EXTENDS this suite IN PLACE.** Row ids `R-14.1` … `R-14.2` are **PROVISIONAL**
> (G-549), reserved after reading this file's tail (`R-13.9`) at
> `c281de6b80f88be84a3e1caff99b143adf30a5d3`. The re-cut rows are R-10.4 (above); the functional
> rows are `F-14.1` … `F-14.10` in `functional.md`; the cross-suite rows are
> `.opencode/tests/settings/3498-applications-sections.md` (`S3498-1` … `S3498-12`, `S3498-R1`).

- [ ] **R-14.1 — the #3503 addon-folder contract is carried verbatim (hooks, copy, anchors, 44 px
      floors).** Read `apps/ui/src/applications/settings-app/components/InstalledAppsSettings.tsx`
      (`AddonFolderBlock`) and `apps/ui/src/applications/settings-app/settingsCatalog.ts:296-307`;
      then on the served tree read the block with the addon folder configured and unset.
  - **EXPECT:** every `settings-addon-folder-*` hook is present and named identically
    (`-block`, `-heading`, `-loading`, `-path`, `-choose`, `-clear`, `-state`, `-apps`,
    `-shadowed`, `-invalid`, `-conflict`, `-result`, `-refusal`); every `ADDON_FOLDER_*` constant
    and `addonFolder*` helper is retained verbatim; the block renders unconditionally; the
    `settings-addon-folder-choose` and `settings-addon-folder-clear` catalogue anchors resolve on
    the buttons; Choose/Change and Clear keep `minH="44px" minW="44px"`; the only #3498 additions
    are `borderRadius="md"` on those two buttons and the reduced-motion suppression on the loading
    skeleton (style-only; no hook, copy or behaviour change); the block's mount read
    (`refreshAddonFolder`) and the `refreshInstalledApps()` re-read after set/clear are unchanged.
  - **FAIL:** a hook renamed/dropped, an anchor moved off its button, a 44 px floor lost, the block
    made conditional, or a #3503 copy constant reworded.
  - **FAILABILITY:** the committed `InstalledAppsSettings.addonFolder.test.tsx` (ST-2) reddens on
    any of the above changing.

- [ ] **R-14.2 — the non-goals hold: no store/client/refusal/command/schema change; the #3463
      gate, consent path, launcher and shell are untouched.** Read the slice diff; read
      `apps/ui/src/shared/installed-apps/*`, `apps/ui/src/applications/settings-app/components/SettingsSurface.tsx`,
      `SettingsSectionPrimitives.tsx`, `SettingsSectionStates.tsx`, `SettingsSectionShell.tsx`;
      run `pnpm --filter @fredo/ui build` and `pnpm --filter @fredo/ui test:run` via
      `run-exitcode.ps1`.
  - **EXPECT:** `shared/installed-apps/` (client, store, refusals, `RefusalBlocks`,
    `ThirdPartyWarningDialog`, `InstalledAppModeBadge`, `useInstalledApps`) is byte-unchanged;
    the #3463 warning gate (`third-party-warning-dialog` / `-acknowledge` / `-decline`), the
    consent command path, the removal command (`removeInstalledApp`) and the parent's shipped rAF
    focus hand-off are unchanged; the shell/IA/search and the shared foundation are untouched;
    the `settingsCatalog.ts` `installed-apps` entry is byte-identical; zero Rust files touched;
    build exit 0; `test:run` green with executed counts quoted and zero red.
  - **FAIL:** a non-goal file changes, a command/schema/key changes, a retired file
    (`ProfileSettingsModal.tsx`, `SettingsPanel.tsx`, `SettingsSaveContext.tsx`) reappears, or any
    gate exits non-zero.
