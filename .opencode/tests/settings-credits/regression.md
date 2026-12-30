# settings-credits — Regression

> "Must not change" baseline for **Settings → Credits** (Spec #3206). A green functional run does
> not clear these: the Credits surface is additive to a security boundary, a build gate and a
> settings shell, and each of those can break while every Credits row stays green.
>
> **Overlapping prior suites (run them too, do not duplicate their rows):**
> `.opencode/tests/webview-security-boundary/` (external-link baseline + capability surface),
> `.opencode/tests/companion-embedded-engine/` (its notices row reads §1/§2 of the doc),
> `.opencode/tests/installable-apps/` (installed-app window isolation),
> `.opencode/tests/settings/` (the Settings shell chrome).

## R-1 — The pre-existing Settings sections are untouched

- [ ] **R-1.** Run the pre-existing shell/section suites:
      `pnpm --filter @fredo/ui test:run src/applications/settings-app` via `run-exitcode.ps1`.
  - **Expected:** `EXITCODE=0`; the named suites all run and pass —
    `SettingsSurface.installedApps`, `SettingsSurface.ingest`, `SettingsSurface.theming`,
    `SettingsSurface.zeroSections`, `SettingsSurface.companionGate`, `LayoutSettings`,
    `AppPresentationSettings`, `InstalledAppsSettings`, `SettingsFeature.contract`.
  - **Fails if:** a suite is renamed/deleted, an assertion is weakened, or
    `settings-nav-installed-apps` loses its "immediately before the Applications group" position
    (the installed-apps suite asserts that pair with `compareDocumentPosition`).
  - **Edge:** `SettingsSurface.zeroSections` stubs only four sections and does not mock the
    credits module — if importing the Credits component breaks that render (a module-scope
    side effect), it fails there. That is a real signal, not a flaky test.
- [ ] **R-2 (live).** Click each pre-existing static nav item (Companion, Appearance,
      Telemetry, Apps, Background capture, Database, Layout, Third-party apps, Credits —
      the `Fredo Setup` section was retired by #3468; the nav carries the 9 surviving static
      sections) once.
  - **Expected:** each renders its own pane; no pane is blank; `credits-settings` is absent
    unless Credits is active (the section switch is exclusive).
  - **Shell-chrome baseline (RE-CUT by #3487 — the save footer is RETIRED, not merely hidden):** the
    shell renders **no** save footer on ANY section, and no section registers a save function: the
    `SaveFooter` component, `SettingsSaveProvider`, `useSettingsSave`, `useSettingsSaveContext` and
    the `SettingsSaveContext` module are deleted (`SettingsSurface.tsx` mounts no provider and no
    footer — `.opencode/tests/settings-save/` F-13/F-14/F-15). **Corrected in this re-cut:** the
    earlier sentence claiming `useSettingsSave` "has **zero call sites** under `apps/ui/src`" was
    FALSE at tip `6ad9400` — the hook had two real call sites
    (`apps/ui/src/applications/terminal/components/TerminalSettings.tsx:55`,
    `apps/ui/src/applications/database-client/components/DatabaseClientSettings.tsx:79`); both were
    removed by #3487. No `data-testid*="save"` / `*="footer"` node exists, so a `*save*` / `*footer*`
    testid query reads 0 by construction, on every section, Credits included.
  - **What to assert instead (still able to fail):** on the same live visit, read on three
    sibling sections (`companion`, `apps`, `installed-apps`) **and** on `credits`:
    (a) the count of `[data-testid*="save"], [data-testid*="footer"]` nodes, and (b) the count of
    `button`s whose whitespace-normalised text is exactly `Save`. Before the zero is trusted, run
    the same two queries over a control node — append
    `<div data-testid="__probe-save-footer"><button>Save</button></div>` to the content region,
    require both counts to rise by exactly 1, remove it, re-count (G-430: a zero from a selector
    that cannot see such a node is a blind spot, not a reading).
  - **Expected:** both counts are 0 and EQUAL across the four sections, and none changes when
    Credits is opened and closed — the chrome is shell-owned, not pane-owned. **Fails if:** Credits
    (or a neighbour) starts rendering a save footer or a `Save` button, a save footer/save
    registration is resurrected, or one section's count differs from the others. Do not restore the
    old wording — it asserted a footer that this tree never renders (and its "zero call sites"
    claim was false at tip `6ad9400`). Full contract: `.opencode/tests/settings-save/` F-13.

## R-3 — The webview capability surface is unchanged (the opener must not widen it)

- [ ] **R-3.** `powershell -NoProfile -File .opencode/scripts/inspect-webview-config.ps1`.
  - **Expected (RE-CUT by Spec #3502; RE-CUT by Spec #3563):** every `CHECK <name> PASS` line, in
    particular `capabilities.expected-files` (the four auto-loaded capability files: `default.json`,
    `mcp-bridge-dev.json`, `app-commands.json`, **`installed-app-commands.json`** — the release set is
    four; Spec #3563 retired the third window class and its `overlay-commands.json` file), the re-cut
    installed-reach check (exactly ONE file matches an
    `installed-<probe>` label and it grants the ordered 8-entry named companion-host permission set —
    `core:event:allow-listen`, `core:event:allow-unlisten`, `core:event:allow-emit`,
    `allow-companion-binding-get`, `allow-companion-binding-teleport`, `allow-installed-apps-list`,
    `allow-llm-chat-with-status`, `allow-installed-app-invoke` — with every `core:*` entry inside the
    3-entry `core:event` allowlist; quote the `CHECK` line **verbatim as shipped at the tested commit**,
    G-419), `capabilities.all.no-shell-exec`, `app.withGlobalTauri=false`, and the CSP set
    (`script-src` without `'unsafe-inline'`, `style-src 'unsafe-inline'`, `connect-src` with `ipc:`,
    plus the Spec #3502 `frame-src http://fredoapp.localhost fredoapp:` on both host policies).
  - **Fails if:** a capability file is added **beyond the four named here** or edited in a way that
    changes a `windows`/`permissions` array beyond the Spec #3502 named-set re-cut, `shell:allow-open`
    reappears, the CSP is relaxed (e.g. `connect-src https:`, a wider `frame-src`), `withGlobalTauri`
    flips to true, or a SECOND capability matches `installed-*`.
  - **Edge (INVERTED BY #3146; RE-CUT BY SPEC #3502; RE-CUT by Spec #3563 — the old sentence said any
    `installed-*` label in `permissions/app/default.toml` + `capabilities/app-commands.json` removes
    installed-app isolation).**
    The tiers are separated by **cardinality and ordered exact-set**, not by absence:
    `permissions/app/default.toml` is a permission SET (no `windows` key), `capabilities/app-commands.json`
    targets only the four built-in labels, and `capabilities/installed-app-commands.json` targets only
    `installed-*` with the ordered 8-entry named companion-host permission set (every `core:*` entry
    inside the 3-entry `core:event` allowlist). There is no third window class — Spec #3563 retired the
    `companion-overlay` class with its capability file. What removes isolation now is the classes
    **overlapping**: an `installed-*` entry in `default.json`/`mcp-bridge-dev.json`/`app-commands.json`
    (which would hand `core:*` or a shell/bridge grant to an untrusted document), a permission outside
    the named set, a `core:*` outside the 3-entry event allowlist, or a second capability matching
    `installed-*`. All are FAILs. See R-5.
- [ ] **R-4.** Read `apps/tauri/src-tauri/src/lib.rs`'s `generate_handler![…]` and
      `apps/ui/src/applications/settings-app/credits/CreditsSettings.tsx`.
  - **Expected:** the only new webview→OS path is `open_external_link`; no product source calls
    `tauri_plugin_shell`'s open/spawn/execute, `window.open` is not used by the Credits module,
    and the Credits module imports no `@tauri-apps/api` statically (the bridge's dynamic import
    is the only route).
  - **Fails if:** a `Link href`-style navigation, `window.open`, or a shell call is introduced to
    make the link "work".

## R-5 — Installed applications match EXACTLY ONE capability (inverted in place by #3146; RE-CUT by Spec #3502)

- [ ] **R-5.** Enumerate every `apps/tauri/src-tauri/capabilities/*.json` with a **directory listing**
  and parse each file's `windows`/`webviews` arrays, glob-matching the probe label `installed-<probe>`.
  - **Expected:** **exactly ONE** file matches, and it is `installed-app-commands.json` with
    `windows: ["installed-*"]`, no `webviews`, no `remote`, and `permissions` exactly the ordered
    8-entry named companion-host set — `core:event:allow-listen`, `core:event:allow-unlisten`,
    `core:event:allow-emit`, `allow-companion-binding-get`, `allow-companion-binding-teleport`,
    `allow-installed-apps-list`, `allow-llm-chat-with-status`, `allow-installed-app-invoke` (every
    `core:*` entry inside the 3-entry `core:event` allowlist) — quote the file and both arrays.
    **Every other** file matches nothing (quote the per-file result). And `permissions/app/default.toml`
    is still a permission *set* (no `windows` key) — quote it.
  - **WHY NOT A GREP (G-430 — this row used to be "grep for `installed-` ⇒ 0").** The shipped
    installed-tier capability **names** the namespace by design, so a raw token count now returns ≥1 on
    a correct tree. The predicate is the PARSED matcher, and both the probe label and this assertion
    live outside `capabilities/`, so the instrument cannot count its own text.
  - **Why it can regress here:** this spec adds a *command* that launches an OS handler. The one way to
    hand that to an installed app is a capability label — which would be a SECOND matching capability
    and would silently widen the installed tier while every Credits row stayed green.
  - **NON-VACUITY CONTROL (mandatory):** the same matcher matches `app-terminal` against `app-*` and
    does **not** match `installed-app-terminal` against `app-*` — otherwise the "exactly one" reading
    is unanchored.

## R-6 — Build hygiene and CI parity

- [ ] **R-6.** `run-exitcode.ps1` each: `pnpm --filter @fredo/ui typecheck`,
      `pnpm --filter @fredo/ui build`, `pnpm --filter @fredo/ui test:run`,
      `cargo check --manifest-path apps/tauri/src-tauri/Cargo.toml --locked`.
  - **Expected:** every `EXITCODE=0`; zero TypeScript errors; zero Rust warnings; no
    `#[allow(...)]` added anywhere in the diff; the generated artifact is under ~150 KB
    (MIT 21 lines + Apache-2.0 202 lines + BSD text + prose — a runaway artifact means the
    generator is embedding something it should not).
  - **Expected (`Cargo.lock`):** the diff adds NO `[[package]]` block (no new crate is
    distributed) — but it MUST show `"open"` inside the `fredo` package's `dependencies` list
    (`Cargo.lock:1905`), because a transitive crate promoted to a direct dependency is recorded
    as a dependency edge even at the same resolved version. A `--locked` failure reading "the
    lock file needs to be updated" is a developer defect whose fix is committing the lock
    update — never dropping `--locked` here.
  - **Edge:** `pnpm --filter @fredo/ui build` runs `tsc` over `src`, which type-checks the
    generated module — a generator emitting text that cannot be parsed as TS fails here, not
    only in vitest.

## R-7 — The doc change is additive (no existing notice row is rewritten)

- [ ] **R-7.** Read `docs/THIRD_PARTY_NOTICES.md` and confirm the pre-existing rows are
      byte-identical (ST-1 adds only): §1 whole table including
      `| Pinned upstream revision | 785322d17f (b12032+1), from https://github.com/ggml-org/llama.cpp |`;
      §3 including `| Version | 0.6.7 …` and the full BSD 3-Clause body; §4's
      `| Size | 4,196,020 bytes |` and its `Redistribution note` / `References`; §5 and §6
      unchanged in substance (no new component promoted out of them).
  - **Expected:** only these changes exist: §2 gains a `Distribution form` column; §4 gains
    `License` / `Upstream` / `Distribution form` rows; §7.1 gains a `Distribution form` row.
  - **Fails if:** a §5/§6 entry is folded into the include set (R-4.3), an existing licence
    identifier is reworded, or the BSD body is truncated/moved out of the doc (its text is the
    artifact's body for `neurodoom`, so a truncation silently truncates the in-app licence —
    F-4-style equality only covers MIT/Apache, so this row is the guard for §3's body).
  - **Edge:** the file's footer (`*Authored by Developer - Spec #3023 (ST-8); amended by Spec
    #3141 (ST-6); …*`) gains this spec's amendment — an untracked amendment is a doc-hygiene
    FAIL, not a content FAIL.
- [ ] **R-8.** `run-exitcode.ps1 -Command "powershell -NoProfile -File .opencode/scripts/check-navigation-prose-retired.ps1"`.
  - **Expected:** `EXITCODE=0` and the printed `Scanned files:` count includes
    `docs/THIRD_PARTY_NOTICES.md` (it is inside a scanned root; the script lists the doc as an
    allowlisted prefix). The commit that adds this suite must also be scanned clean — the new
    `.opencode/tests/settings-credits/*.md` files are inside a scanned root.
  - **Edge:** a hit in one of the NEW suite files is a suite defect to fix here, not a product
    finding.

## R-9 — The other external-link baseline is still the baseline

- [ ] **R-9.** Re-run `.opencode/tests/webview-security-boundary/functional.md` **F-7** (live):
      `window.open('https://example.com','_blank')` from the webview.
  - **Expected:** returns `null`; no new Tauri window; no browser opens from it. **Unchanged by
    this spec** — the opener command is a separate, explicit path; no `on_new_window` handler and
    no opener plugin were added.
  - **Fails if:** the new work "fixes" `window.open` (that would be a behaviour change no AC
    asked for and would re-open the pre-existing inert-anchor surface).
  - **Edge:** five pre-existing `window.open(url,'_blank')` sites stay untouched — a migration
    of any of them is out of this spec's scope.
- [ ] **R-10.** Re-run `.opencode/tests/companion-embedded-engine/functional.md` **F-21** (the
      notices row: `llama.cpp` + `llama-cpp-4` dual `MIT OR Apache-2.0`, Vulkan's terms named).
  - **Expected:** still PASS on the spec tip — ST-1 is additive and removes nothing.
  - **Fails if:** the §2 column addition drops the `License / terms` column (which is what F-21
    reads) or renames a component.

## R-11 — No second content authority

- [ ] **R-11.** Grep `apps/ui/src/applications/settings-app/credits/` for a second copy of any
      notice string: any of the six component names, the five licence identifiers, or an
      `https://` URL literal outside `credits.generated.ts` / its `__tests__`.
  - **Expected:** every one of those literals lives in the generated artifact only (the tests may
    re-assert them); `CreditsSettings.tsx` and `externalLink.ts` carry no notice content and no
    URL.
  - **Why:** a hand-copied string is exactly what AC-4 forbids — it survives a doc edit and makes
    the gate's equality true while the shipped pane is stale.

_Evidence convention: quote the exit code, the file:line or the count; "unchanged" without a
quoted artifact is not evidence._

---

### #3471 — Credits redesign regression baseline

> Rows R-12 .. R-16. **Row ids PROVISIONAL (G-549):** reserved from the tail read at the spec tip
> `482422fcf` (R-11 was the last row read then; re-read before promoting). The #3471 redesign
> moves Credits' chrome onto the shared primitives; these rows are the "must not change" baseline
> for the move.

- [x] **R-12 (every pre-existing Credits capability retained):** Visit About › Credits in the
      running built app and read the DOM against the base set re-read at triage tip `482422fcf`
      from `CreditsSettings.tsx` + `credits.generated.ts`.
  - **Expected:** all six entries, the Fredo licence block, the design-reference card, the DOOM
    trademark notice and the canonical-source footer render; nine licence-body triggers expand
    independently with full `<pre>` bodies; six upstream link `Button`s invoke
    `open_external_link` (never `<a href>`; zero `[href]` / `[target]` nodes in the pane); the one
    inline refusal block still renders `credits-link-error` / `role="alert"` /
    `data-refusal-code`; success shows no feedback and no `role="status"` node; the `<dl>`
    field pairs carry the `credits-field-<id>-<fieldSlug>` testids and exact artifact values.
  - **Fails if:** an entry, licence body, trigger, link, trademark, footer or testid is dropped,
    hidden without a path, or loses capability; a link becomes an anchor; or a refusal/feedback
    behaviour changes.
- [x] **R-13 (token-only audit covers the new modules and Credits):** Read `AUDITED_FILES` in
      `SettingsSurface.theming.test.tsx` and run it via `run-exitcode.ps1`.
  - **Expected:** `AUDITED_FILES` includes
    `src/applications/settings-app/components/SettingsSectionPrimitives.tsx`,
    `src/applications/settings-app/components/SettingsSectionStates.tsx` and
    `src/applications/settings-app/credits/CreditsSettings.tsx`; `EXITCODE=0`; zero colour
    literals (hex, rgb/rgba, hsl/hsla, `var(--x)NN` alpha-append) in every audited file; the
    Credits module still uses the shared `tint()` helper and theme tokens only.
  - **Fails if:** a new module is absent from `AUDITED_FILES`, the suite exits non-zero, or a
    literal paint is present in an audited file while the suite stays green.
- [x] **R-14 (no second content authority and no hand-copied notice literals):** Grep
      `apps/ui/src/applications/settings-app/credits/` for notice literals and `https://` URLs
      outside `credits.generated.ts` and `__tests__`.
  - **Expected:** every notice string and URL lives in `credits.generated.ts` only;
    `CreditsSettings.tsx` and `externalLink.ts` carry no notice content and no URL literal;
    `credits.generated.ts` and `docs/THIRD_PARTY_NOTICES.md` are unchanged by this slice.
  - **Fails if:** a hand-copied notice value/URL appears in the redesigned component, or the
    generated artifact/doc is edited.
- [x] **R-15 (existing suites updated only for the new design, nothing weakened):** Run
      `pnpm --filter @fredo/ui test:run src/applications/settings-app` and inspect the diff of the
      Credits suites.
  - **Expected:** `CreditsSettings.test.tsx` and `SettingsSurface.credits.test.tsx` stay green
    with their content/retention assertions preserved (heading tree, doc order, `<dl>` equality,
    heading testids moved only where the shared `SettingsSectionHeader` now owns the `h2`);
    `SettingsSurface.theming.test.tsx` and `SettingsSectionShell.test.tsx` stay green; no
    assertion is deleted or weakened for convenience.
  - **Fails if:** a retention/content assertion is dropped or weakened, the suites are renamed/
    deleted, or `pnpm --filter @fredo/ui test:run` exits non-zero.
- [x] **R-16 (shell, docs and human-owned files untouched by the Credits move):** Read the slice
      diff file list.
  - **Expected:** `SettingsSurface.tsx`, `SettingsSidebar.tsx`, `SettingsSectionShell.tsx`,
    `SettingsSaveContext.tsx`, `SettingsFeature.tsx` and `ThemingFeature.tsx` absent from the
    diff; `AGENTS.md` and `opencode.json` absent; no product doc under `docs/` changed (docs
    truthfulness is sibling #3499); no Rust file changed.
  - **Fails if:** any named shell file, doc or human-owned file appears in the diff, or the
    Credits redesign edits the shell instead of the shared primitives.

### #3471 testing round 1 — result

> Env `spec3471` (slot 33, served commit `0efb2de96`). All R-12..R-16 PASS (live + structural; the focus-ring finding is recorded under F-29 / A11Y-FOCUS).

- **R-12 PASS (live).** Live DOM: six entries, Fredo licence block (statement + MIT/Apache triggers), design-reference card, DOOM trademark notice always visible, canonical-source footer; nine licence triggers expand independently with full `<pre>` bodies (MIT 1063 / Apache 11357 chars); six upstream links are `BUTTON`s, zero `[href]`/`[target]`; refusal contract pinned by the unit seam (F-20); success shows no feedback/`role="status"`; `<dl>` field pairs carry `credits-field-<id>-<fieldSlug>` + exact artifact values.
- **R-13 PASS (structural).** `AUDITED_FILES` includes `SettingsSectionPrimitives.tsx`, `SettingsSectionStates.tsx`, `credits/CreditsSettings.tsx`; `SettingsSurface.theming.test.tsx` 17 tests passed `EXITCODE=0`; zero colour literals.
- **R-14 PASS (structural).** Source read: `CreditsSettings.tsx` carries no notice value/URL literal (only the pre-existing `isAddressValue` `'https://'` scheme check at `:168`, unchanged from base); `externalLink.ts` has no URL; `credits.generated.ts` unchanged by the diff; no `docs/THIRD_PARTY_NOTICES.md` change.
- **R-15 PASS (structural).** `pnpm --filter @fredo/ui test:run src/applications/settings-app src/applications/settings` → 23 files / 355 tests passed `EXITCODE=0`; `CreditsSettings.test.tsx` diff is +209/-1 (one line replaced with a stronger pending-state assertion); `SettingsSurface.credits.test.tsx` +53; `settingsCatalog.test.ts` +48/-1 (import split only); no assertion deleted or weakened.
- **R-16 PASS (structural).** `git diff --name-only origin/main HEAD` = 12 files, all under `apps/ui/src/applications/{settings-app,settings}`; `SettingsSurface.tsx`, `SettingsSidebar.tsx`, `SettingsSectionShell.tsx`, `SettingsSaveContext.tsx`, `SettingsFeature.tsx`, `ThemingFeature.tsx`, `AGENTS.md`, `opencode.json`, `docs/**`, Rust files all absent.
