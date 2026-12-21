# tscircuit-editor-app — Functional Test Cases

> Durable functional suite for **Spec #3505 (Slice A)** — *the self-hosted tscircuit editor app
> package opens as a third-party Fredo app, serves its shell offline from the package, and records
> its provenance and notices* (AC1–AC3; R-1.1 … R-3.2; ST-1..ST-3, 11 SP).
>
> Every case below is the executable form of the `## QA Expert` → `### QA Plan` table in the
> implementation plan (same `F-` ids, same order). The plan declares `> Verification policy: live`;
> this feature ships **no OTLP producer of its own**, so the live receipts are rendered-webview /
> window-list / host-log / native-UIA / native-capture readings — never a fabricated
> `telemetry_spans` leg. `tauri_webview_*` times out against a healthy `installed-*` window (the
> recorded child-window boundary): read the child with `window-a11y.ps1` and
> `overlay-evidence.ps1 -Action Capture`, and call the host commands from `main` via
> `tauri_webview_execute_js` (`window.__TAURI_INTERNALS__.invoke('<cmd>', <args>)`).
>
> **Row ownership (set-equality with the plan's sub-tasks):**
> - **ST-1** — the committed build script + patch set and the built bundle `third-party-apps/tscircuit-editor/editor/**` (`scripts/tscircuit-app/build-tscircuit-app.mjs`, `scripts/tscircuit-app/upstream.patch`, the ST-1 verification comment).
> - **ST-2** — the package contract: `third-party-apps/tscircuit-editor/fredo-app.json` (manifestVersion 4, NO `capabilities` key), `index.html`, `main.js` (shell + honest no-backend state).
> - **ST-3** — provenance and notices: `third-party-apps/tscircuit-editor/provenance.json`, `third-party-apps/tscircuit-editor/NOTICE`, `docs/THIRD_PARTY_NOTICES.md` §8.
>
> **Copy contract rows** (UI/UX `**Copy contract:**` block): `COPY-SHELL-1` / `COPY-SHELL-2` live on **F-4**; `COPY-NOTICES-1` / `COPY-NOTICES-2` live on **F-14**. The pinned design direction is `Honest Shell` (**F-18 PIN-SHELL-1**).
>
> The exact note copy is the UI/UX record's: heading `tscircuit Editor`; note
> `The tscircuit editor is not available in this window. This package declares no local backend, so the editor is not loaded here; the editor's files ship in the package and are served from it.`

## Environment / driver

| Item | Value |
|---|---|
| Env | `powershell -File .opencode/scripts/dev-env.ps1 -Action Up -Spec 3505 -EnvId <id> -EnvSlot <n> -RequireIsolation` (after `align-root`; never `-Action Restart`, G-328) |
| Env root | `.opencode/tmp/envs/<envId>` (repo-relative, `.opencode/*` — writable by the tester), data dir `<env-root>/data` |
| Driver | `tauri_driver_session start` with the env's MCP port as `appIdentifier` (a decimal string); `main` webview for DOM/JS reads |
| Host commands | `tauri_webview_execute_js` in `main` invoking `window.__TAURI_INTERNALS__.invoke('<cmd>', <args>)` (`installed_apps_addon_folder_set`, `installed_apps_list`, `installed_app_open`, `installed_app_close`) |
| Window list | `tauri_manage_window action="list"`; `window-a11y.ps1 -List` |
| Child window | `powershell -File .opencode/scripts/window-a11y.ps1 -TitleLike "tscircuit" -NamesOnly` (or without `-NamesOnly` for bounds) |
| Native capture | `powershell -File .opencode/tests/companion-overlay/fixtures/overlay-evidence.ps1 -Action Capture -WindowLabel installed-tscircuit-editor -OutPath .opencode/tmp/3505/e2e/<name>.png` |
| Host log | `<env-root>/logs/dev-env-stdout.log` (grep `installed-app serve` / `installed-app backend`, current boot only) |
| Ack store | `<env-root>/data/installed-apps-acknowledgements.json` (`{"version":1,"acknowledged":[...]}`) |
| Consent store | `<env-root>/data/installed-apps-consent.json` |
| Addon folder | the repo's own `third-party-apps/` folder (`<repo>/third-party-apps`) |
| Absence scan | `powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell -NoProfile -File .opencode/scripts/guard-universe.ps1 -Root third-party-apps/tscircuit-editor -Tokens .opencode/tmp/3505/tokens.txt"` |
| Rust gate pins | `powershell -File .opencode/scripts/cargo-isolated.ps1 -Verb test -ExtraArgs '--lib,--,--test-threads=1'` from `apps/tauri/src-tauri` (disclose the `cargo test` substitution for `nextest`, G-282) |
| UI suite (credits staleness gate) | `pnpm --filter @fredo/ui test:run` — green; quote the `creditsGenerator.test.ts` pass lines (`is byte-identical to a fresh generation`, `pins its header hash to the doc content`) and the exit code |
| Static reads | `Read` / `Grep` on the tested commit; `git diff origin/main HEAD -- <path>` for the no-change rows |

> **Pre-state for the live cases:** point the addon folder at the repo's `third-party-apps/` folder
> once (`installed_apps_addon_folder_set { folderPath: "<repo>/third-party-apps" }`), confirm
> `installed_apps_list` shows `tscircuit-editor`, then open it with
> `installed_app_open { appId: "tscircuit-editor", acknowledge: true }`. The addon folder is read in
> place (no install copy, no hash pin).
>
> **Tokens file for F-8** (write with `Set-Content .opencode/tmp/3505/tokens.txt` — one per line):
> `googletagmanager.com`, `client.crisp.chat`, `crisp.chat`, `fonts.googleapis.com`,
> `fonts.gstatic.com`, `jscdn.tscircuit.com`, `cdn.jsdelivr.net`, `unpkg.com`, `api.tscircuit.com`,
> `ingest.sentry.io`, `sentry.io`, `app.posthog.com`, `posthog.com`, `gtag(`, `posthog.init`,
> `Sentry.init`.

---

## AC-1 (R-1.1 … R-1.4) — the tscircuit editor package opens as a third-party Fredo app (shell, no backend)

- [ ] **F-1 (R-1.1, ST-2, ST-1) [live]** — the app is discovered from the repo addon folder, listed
  as third-party, and opens in its own window; the package document and module are served.
  Steps: on `main` execute_js `installed_apps_addon_folder_set { folderPath: "<repo>/third-party-apps" }`;
  `installed_apps_list`; read the `tscircuit-editor` entry; open the launcher and read the tile;
  open Settings → Third-party apps (`settings-nav-installed-apps` → `installed-apps-pane`); execute_js
  `installed_app_open { appId: "tscircuit-editor", acknowledge: true }`; `tauri_manage_window action="list"`;
  read the current-boot host log; `window-a11y.ps1 -List`.
  - EXPECTED: the folder is valid (zero `invalidFolders`); `installed_apps_list` returns id
    `tscircuit-editor`, displayName `tscircuit Editor`, origin `addon-folder`; the launcher tile
    carries the third-party source-class badge; Settings → Third-party apps lists it; the open
    resolves `"opened"`; `tauri_manage_window action="list"` shows label
    `installed-tscircuit-editor` titled `tscircuit Editor`; the host log carries `installed-app serve`
    lines for `http://fredoapp.localhost/tscircuit-editor/` and
    `http://fredoapp.localhost/tscircuit-editor/main.js`, both status 200 mode `released`; zero
    serve line for `fredo-app.json`; `window-a11y.ps1 -List` shows the `tscircuit Editor` window
    visible.
  - FAIL IF: the addon scan reports `tscircuit-editor` invalid or `entry_missing`; the list entry
    is absent or carries another id, displayName or origin; the open resolves
    `acknowledgement_required` despite `acknowledge: true`; no `installed-tscircuit-editor` window
    exists; or the current-boot host log has no 200 serve line for the entry document and `main.js`
    (the pre-change world: no `third-party-apps/` folder exists).

- [ ] **F-2 (R-1.2, ST-2) [live]** — the #3463 acknowledgement gate applies to the folder-sourced
  app: an unacknowledged open returns `acknowledgement_required` and builds no window;
  `acknowledge: true` records and opens.
  Steps: set `<env-root>/data/installed-apps-acknowledgements.json` to `{"version":1,"acknowledged":[]}`;
  from `main` execute_js `installed_app_open { appId: "tscircuit-editor" }` (no `acknowledge`);
  `tauri_manage_window action="list"`; host log; open the launcher tile and decline the
  `third-party-warning-dialog`; CONTROL: `installed_app_open { appId: "tscircuit-editor", acknowledge: true }`;
  read the store file; then `installed_app_close` + `installed_app_open` (no `acknowledge`).
  - EXPECTED: the unacknowledged open resolves `"acknowledgement_required"`; no
    `installed-tscircuit-editor` window; no current-boot serve line for the id; the store lists no
    `tscircuit-editor`; a declined launcher acknowledgement opens nothing; CONTROL: `acknowledge: true`
    resolves `"opened"`, builds the window, the store reads
    `{"version":1,"acknowledged":["tscircuit-editor"]}`, and the later open (no `acknowledge`)
    resolves `"opened"`.
  - FAIL IF: the unacknowledged open resolves `opened` or builds a window (the gate bypassed for an
    addon-folder app); `acknowledge: true` does not record the acknowledgement or does not open; or
    the declined launcher path opens a window.

- [ ] **F-3 (R-1.3, ST-2, ST-1) [live]** — the served document is the package's own shell
  (`index.html` + `main.js`); the built editor bundle ships as package content and is not loaded or
  mounted in this slice.
  Steps: with the app open (F-1): read the current-boot host log; read the native UIA tree
  (`window-a11y.ps1 -TitleLike "tscircuit" -NamesOnly`); native capture; read
  `third-party-apps/tscircuit-editor/index.html` and `main.js`; list
  `third-party-apps/tscircuit-editor/editor/`.
  - EXPECTED: the host log shows the entry document and `main.js` served 200 and **ZERO**
    `installed-app serve` line under `http://fredoapp.localhost/tscircuit-editor/editor/`; the UIA
    tree shows the framed shell's visible text (`Document Fredo → Document tscircuit Editor →` the
    shell's text nodes) and no circuit-editor UI; the capture shows the shell, not the editor;
    `editor/` exists and is non-empty with entry `editor/main.js`; `index.html` contains zero
    `<iframe>` elements and no `https://tscircuit.com` reference; `main.js` imports no `./editor/`
    path and no `@tscircuit/runframe` module.
  - FAIL IF: the host log carries any `installed-app serve` line under
    `/tscircuit-editor/editor/` (the bundle was imported or mounted); `editor/main.js` is absent (the
    bundle did not ship); `index.html` is an iframe of `https://tscircuit.com` or a page that only
    wraps `@tscircuit/runframe`; `main.js` imports the bundle or runframe; or the framed document
    renders no shell text.

- [ ] **F-4 (R-1.4, ST-2) [live] — `COPY-SHELL-1`, `COPY-SHELL-2`** — the shell renders the honest
  no-backend state in the framed document (the exact UI/UX note copy and heading), with no
  local-backend consent gate, no backend process and no backend note.
  Steps: with the app open (F-1): `window-a11y.ps1 -TitleLike "tscircuit" -NamesOnly`; native capture;
  with an empty consent store read `installed_app_open`'s outcome; Settings → Third-party apps DOM;
  read the current-boot host log for `installed-app backend`; list the package for a `backend` path;
  read `fredo-app.json` (F-5).
  - EXPECTED: the UIA tree carries the heading Text node `tscircuit Editor` and a Text node reading
    exactly `The tscircuit editor is not available in this window. This package declares no local
    backend, so the editor is not loaded here; the editor's files ship in the package and are
    served from it.`; the capture shows that heading and note, no editor UI, no preview/schematic/PCB,
    no working/running/ready/loaded claim and no `installed-app-backend-note` text; with an empty
    consent store the open resolves `"opened"` (no `consent_required`); Settings shows no
    `high-risk.local-backend` consent row or Allow control for `tscircuit-editor`; the host log
    carries zero `installed-app backend` line for `app_id=tscircuit-editor`; the package ships no
    `backend` path; the manifest declares no `capabilities` key (F-5) and the shipped `scheme.rs`
    writes no `backend` key for a non-declaring document.
  - FAIL IF: the heading or the note sentence is absent or differs from the pinned copy; the shell
    renders a working-editor, running, previewing or empty state; the backend-note text renders; the
    open is refused `consent_required`; a consent control renders for the app; or a backend log line
    or `backend` path exists.
  - NAMED LIMITATION: a JS read of `window.__FREDO_INSTALLED__.backend` inside the framed document is
    not reachable (the child-window JS channel is ACL-denied); the no-backend-key clause is bound
    structurally (the manifest has no `capabilities` key; the shipped non-declaring document shape).

- [ ] **F-5 (R-1.4, ST-2) [structural]** — the manifest declares zero reach (no `capabilities` key)
  and `main.js` is the shell mount adapter with the binding names block's hooks and no Slice B
  surface.
  Steps: Read `third-party-apps/tscircuit-editor/fredo-app.json`; Read `main.js`; quote the hooks.
  - EXPECTED: `fredo-app.json` parses with `manifestVersion: 4`, `id: tscircuit-editor`,
    `displayName: tscircuit Editor`, `engines.fredo: ">=0.2.0"` (admitting the running host `0.2.5`,
    `apps/tauri/src-tauri/Cargo.toml`), `entry.document: index.html`, `entry.module: main.js`, and
    **NO `capabilities` key** (no `capabilities.localBackend`, no backend entry); `main.js` creates
    the wrapper element carrying `data-testid="tscircuit-editor-shell"` and attribute
    `data-backend-state="none"`, and the note element carrying
    `data-testid="tscircuit-editor-no-backend"`; `main.js` creates no `#root`; reads only `ctx` and
    `window.__FREDO_INSTALLED__`; carries zero `window.__FREDO_TSCIRCUIT_RUNTIME__` token, zero
    `api-subset.json` and zero `designs.json` reference.
  - FAIL IF: `fredo-app.json` carries a `capabilities` key or a `localBackend` declaration; either
    `data-testid` or `data-backend-state="none"` is absent from `main.js`; `main.js` creates a
    `#root` or reads an undocumented surface; or a Slice B runtime-bridge / API-base / `designs.json`
    / `api-subset.json` token appears.

- [ ] **F-6 (R-1.3, R-2.1, ST-2) [structural]** — the entry document is CSP-clean and is served
  under the byte-identical baseline installed-tier policy.
  Steps: Read `third-party-apps/tscircuit-editor/index.html`; Read `scheme.rs` `INSTALLED_APP_CSP`;
  run the named `cargo test --lib --locked` pins (`the_csp_is_the_baseline_plus_one_exact_port`, the
  `INSTALLED_APP_CSP` constant pin); live corroboration: the F-1 serve lines.
  - EXPECTED: every `<script>` carries a `src` attribute and an empty body (zero inline script
    bodies); zero inline `on*=` handler attributes; zero `http://`, `https://` or protocol-relative
    references; zero external `<link>`; `INSTALLED_APP_CSP` is the 8-directive baseline
    (`default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:;
    font-src 'self' data:; connect-src ipc: http://ipc.localhost; base-uri 'none'; form-action
    'none'`); the named pins are green; the F-1 serve lines for the entry document and `main.js`
    carry status 200 and no `reason=` field.
  - FAIL IF: `index.html` carries an inline `<script>` body, an `on*` handler or an external `src` or
    `href` (the upstream `index.html` shape: inline gtag, Crisp and process-polyfill scripts);
    `INSTALLED_APP_CSP` differs by a byte (e.g. `'unsafe-eval'` or a port-bearing `connect-src`
    added); a named pin fails; or a serve line carries a refusal reason.

- [ ] **F-7 (R-2.1, ST-2) [structural]** — self-contained package: every asset the shell references
  is self-origin and served from the package; fonts are self-origin or system fallback.
  Steps: enumerate every `src`, `href`, `url()` and import specifier in `index.html` and `main.js`;
  read the F-1 serve lines.
  - EXPECTED: each reference resolves to a relative path inside the package; zero `http://`,
    `https://` or protocol-relative references; zero `fonts.googleapis.com` or `fonts.gstatic.com`;
    the live open's serve lines name only `http://fredoapp.localhost/tscircuit-editor/` paths; the
    entry document and `main.js` are served from the repo's own `third-party-apps/tscircuit-editor/`
    folder (the addon-folder route reads the folder in place).
  - FAIL IF: `index.html` or `main.js` references an external origin (the upstream Google Fonts link
    or a CDN URL); an asset resolves outside the package; a font is fetched from an external host;
    or a serve line names another origin.

- [ ] **F-8 (R-2.2, ST-1, ST-2) [structural]** — the shipped package carries no background
  analytics, telemetry or CDN reference; the patch set strips the upstream analytics, CDN and
  hosted-API default.
  Steps: run the absence scan (token file above):
  `powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell -NoProfile -File .opencode/scripts/guard-universe.ps1 -Root third-party-apps/tscircuit-editor -Tokens .opencode/tmp/3505/tokens.txt"`;
  quote `SCANNED:`, `EXCLUDED:`, `HITS:` and `EXITCODE=`; Read `scripts/tscircuit-app/upstream.patch`
  (quote the removal hunks).
  - EXPECTED: `HITS: 0` and `EXITCODE=0`; the scan root is the shipped package only (the suite and
    the patch inputs are outside the universe, so the suite's own spelling of the vocabulary is not
    a hit); `upstream.patch` carries the removal hunks naming sentry, posthog, crisp, gtag, jscdn
    and the hosted API base; the baseline `connect-src ipc: http://ipc.localhost` refuses every
    external origin (F-6).
  - FAIL IF: `HITS` is non-zero (the upstream defaults shipped unpatched: gtag and Crisp in
    `index.html`, Sentry and PostHog init in the bundle, CDN worker URLs, the `api.tscircuit.com`
    default); the scan reports no `SCANNED` count (a zero-hit scan without its counts is not a
    receipt); or `upstream.patch` carries no removal hunk for the analytics and CDN.

- [ ] **F-9 (R-2.3, ST-2, ST-1) [live]** — the shell omits the online-only tscircuit.com surfaces
  without blocking or breaking; the editor core's network endpoints are recorded for #3568.
  Steps: F-3 UIA tree and native capture; read the posted `## Developer ST-1 — verification`
  comment on the issue timeline.
  - EXPECTED: no community, publishing, search, ordering, AI-assistance or hosted-account surface
    and no login prompt in the child window; the shell renders fully (the F-4 note present) with no
    host failure panel in the child and the open resolved `"opened"`; the ST-1 comment records the
    `/api/...` endpoint set the editor core calls and the offline findings (CSP refusal of the
    circuit-evaluation path, `webWorkerUrl` + `disableCdnLoading`, WASM and `blob:` needs, any
    external origin) for #3568.
  - FAIL IF: the shell renders an online-only surface or an account prompt; the child shows the host
    failure panel or the open is refused; or the ST-1 record omits the endpoint set or the offline
    findings.

- [ ] **F-10 (R-2.4, ST-2, ST-1) [live]** — the app opens and shows the shell with the honest
  no-backend state with no network use; every resource the open fetches is self-origin.
  Steps: read the F-1 open's current-boot `installed-app serve` lines; read `index.html`/`main.js`
  for external references (F-7); read the baseline policy (F-6).
  - EXPECTED: every serve line for the open names only
    `http://fredoapp.localhost/tscircuit-editor/` paths (entry document, `main.js`, any shell asset)
    and no external origin; the entry document and `main.js` reference no external origin; the
    baseline child policy admits no external origin; the shell renders with the F-4 note.
  - FAIL IF: any serve line for the open names a non-`fredoapp.localhost/tscircuit-editor/` path;
    the entry document references an external origin; or the shell fails to render under the
    baseline policy.
  - NAMED LIMITATION: an OS-level network-disconnect lever is not in the tester's sandbox (G-414);
    the proof is the construction (self-origin serve lines, zero external references, the baseline
    policy pin), not a physical disconnect.

---

## AC-2 (R-3.1, R-3.2, NFR) — provenance and third-party notices; the slice boundary

- [ ] **F-11 (R-1.3, R-3.1, ST-1) [seam]** — the committed build script pins the upstream 40-hex
  commit, applies the patch set and builds the shipped bundle; the executed build is recorded.
  Steps: Read `scripts/tscircuit-app/build-tscircuit-app.mjs` (quote the pin and the repo URL);
  Read `scripts/tscircuit-app/upstream.patch`; read the posted `## Developer ST-1 — verification`
  comment; list `third-party-apps/tscircuit-editor/editor/`.
  - EXPECTED: the build script pins a 40-hex commit for `https://github.com/tscircuit/tscircuit.com`,
    checks it out, applies `upstream.patch` and runs the app build (`tsc -b` and `vite build`),
    copying the output into `third-party-apps/tscircuit-editor/editor/` with entry `editor/main.js`;
    the ST-1 comment records the EXECUTED build: exit status 0, toolchain versions, the checked-out
    commit equal to the pin, the produced `editor/**` list, the bundle measurement against the zip
    budgets, the live CSP probe reading and the installed dependency set;
    `third-party-apps/tscircuit-editor/editor/main.js` exists (the shipped bundle is the upstream
    application build, not a hand-authored wrapper).
  - FAIL IF: the build script carries no 40-hex pin or a placeholder; the ST-1 verification comment
    is absent or records a non-zero exit (a build that never ran is not evidence); the pinned commit
    differs from `provenance.json`, `NOTICE` or `THIRD_PARTY_NOTICES.md` §8; or `editor/main.js` is
    absent.

- [ ] **F-12 (R-3.1, ST-3, ST-1) [structural]** — `provenance.json` records the upstream repository,
  the 40-hex commit, the MIT license and the build inputs.
  Steps: Read `third-party-apps/tscircuit-editor/provenance.json`; compare the commit with the build
  script pin.
  - EXPECTED: JSON parses; `upstreamRepository` is `https://github.com/tscircuit/tscircuit.com`;
    `upstreamCommit` is a 40-hex lowercase SHA equal to the build script's pin; `upstreamLicense` is
    `MIT`; `buildScript` is `scripts/tscircuit-app/build-tscircuit-app.mjs`; `upstreamPatch` is
    `scripts/tscircuit-app/upstream.patch`; `packageNotices` is `NOTICE`.
  - FAIL IF: `upstreamCommit` is absent, a placeholder, shorter than 40 hex or a tag, or differs from
    the build script pin; the repository is not the tscircuit.com repo; or the license is not MIT.

- [ ] **F-13 (R-3.2, ST-3, ST-1) [structural]** — the package `NOTICE` records the MIT license and
  attribution for tscircuit.com and the bundled-dependency notices at the pinned revision.
  Steps: Read `third-party-apps/tscircuit-editor/NOTICE`; compare the revision with
  `provenance.json`; compare the dependency list against the installed dependency set recorded by
  the ST-1 build (the ST-1 verification comment).
  - EXPECTED: `NOTICE` contains the MIT permission and warranty text with the tscircuit.com
    attribution; names the pinned 40-hex revision (equal to `provenance.json`); lists the bundled
    third-party dependency notices (non-empty; each names a package with its license or
    attribution); every package the list names is a member of the installed dependency set recorded
    by the ST-1 build; no non-bundled package is named.
  - FAIL IF: `NOTICE` is absent or carries no MIT text or attribution; the revision is absent or
    differs from `provenance.json`; the bundled-dependency list is empty; or a named package is
    outside the installed dependency set.
  - NOTE: if the ST-1 verification comment does not record the installed dependency set, the
    consistency clause is `UNVERIFIED` with that named reason (never a PASS).

- [ ] **F-14 (R-3.2, ST-3) [structural] — `COPY-NOTICES-1`, `COPY-NOTICES-2`** —
  `docs/THIRD_PARTY_NOTICES.md` gains §8 "tscircuit.com editor application" recording the MIT
  attribution and the bundled-dependency notices at the pinned revision; §1–§7 are unchanged.
  Steps: Read `docs/THIRD_PARTY_NOTICES.md` at the tested commit; `git diff origin/main HEAD -- docs/THIRD_PARTY_NOTICES.md`;
  compare the revision with `provenance.json`.
  - EXPECTED: §8 headed `tscircuit.com editor application` names
    `https://github.com/tscircuit/tscircuit.com`, the pinned 40-hex revision (equal to
    `provenance.json`), the MIT license and attribution, and the bundled-dependency notices; every
    package the notices name is a member of the installed dependency set recorded by the ST-1 build
    (no non-bundled package); the revision is not omitted or contradicted anywhere in §8; the diff
    shows only the appended §8 (every §1–§7 entry byte-identical to the pre-change file).
  - FAIL IF: §8 is absent or headed otherwise; the revision is omitted or differs; the MIT
    attribution or the bundled-dependency notices are missing; a named package is outside the
    installed dependency set; or any §1–§7 entry was edited or removed.

- [ ] **F-15 (R-3.1, R-3.2, ST-1, ST-3) [structural]** — the 40-hex upstream revision is one value
  across the build script, `provenance.json`, `NOTICE`, `THIRD_PARTY_NOTICES.md` §8 and the ST-1
  record.
  Steps: extract the 40-hex commit from `scripts/tscircuit-app/build-tscircuit-app.mjs`,
  `third-party-apps/tscircuit-editor/provenance.json`, `third-party-apps/tscircuit-editor/NOTICE`,
  `docs/THIRD_PARTY_NOTICES.md` §8 and the posted `## Developer ST-1 — verification` comment.
  - EXPECTED: five identical 40-hex values, zero disagreements.
  - FAIL IF: any two differ, or any value is absent, short or a tag (for example `main`).

- [ ] **F-16 (NFR-1, ST-1, ST-2, ST-3) [structural]** — no host file changed, the regenerated
  credits artifact is the one allowed `apps/ui` diff, and no new command, capability or permission;
  the installed-tier guard pins stay green.
  Steps: `git diff origin/main HEAD --stat` over
  `apps/tauri/src-tauri/src/applications/installed_apps/`, `apps/tauri/src-tauri/capabilities/` and
  `apps/tauri/src-tauri/tauri.conf.json` (host paths — must be empty), and separately over `apps/ui/`
  (must name exactly `apps/ui/src/applications/settings-app/credits/credits.generated.ts`); Read the
  regenerated `credits.generated.ts` header line and its `CREDITS_SOURCE.docSha256`; run the named
  `cargo test --lib --locked` pins; run `pnpm --filter @fredo/ui test:run` (the credits staleness
  gate); Read `capabilities/installed-app-commands.json` and `tauri.conf.json` (`app.security.csp`,
  `app.security.devCsp`, `app.withGlobalTauri`).
  - EXPECTED: the host diff is empty (zero changed host files); the `apps/ui/` diff is **exactly**
    `apps/ui/src/applications/settings-app/credits/credits.generated.ts` (the regenerated credits
    artifact co-changed with `docs/THIRD_PARTY_NOTICES.md` §8 — no other `apps/ui` path changed);
    the artifact's header `sha256` value and `CREDITS_SOURCE.docSha256` are the same value and equal
    the current EOL-normalised `docs/THIRD_PARTY_NOTICES.md` SHA-256; `pnpm --filter @fredo/ui
    test:run` is green with the credits staleness gate passing (`is byte-identical to a fresh
    generation`, `pins its header hash to the doc content`); the named pins are green
    (`exactly_one_capability_reaches_the_installed_tier`,
    `every_other_capability_matches_no_installed_label`,
    `the_host_csp_frames_only_the_fredoapp_origin`,
    `the_local_backend_adds_no_command_no_capability_no_permission`,
    `the_csp_is_the_baseline_plus_one_exact_port`); `installed-app-commands.json` is still the
    ordered 8-entry named set; both CSPs still carry the one appended
    `frame-src http://fredoapp.localhost fredoapp:`; `app.withGlobalTauri` is `false`.
  - FAIL IF: any host file changed; any `apps/ui` path other than `credits.generated.ts` changed
    (e.g. a per-document CSP allowance, a capability entry, a settings/launcher edit); the artifact's
    header hash or `CREDITS_SOURCE.docSha256` does not match the current EOL-normalised
    `docs/THIRD_PARTY_NOTICES.md` SHA-256; the credits gate is red; a guard pin fails; or a new
    command or capability appears.

- [ ] **F-17 (NFR-2, ST-1) [seam]** — the built bundle is measured against the zip budgets (4,096
  entries, 256 MiB total, 64 MiB per file); the addon-folder route is the primary install route if a
  cap is exceeded.
  Steps: read the posted `## Developer ST-1 — verification` comment for the measurement; run the
  absence scan (F-8) for its `SCANNED:` count.
  - EXPECTED: the ST-1 comment records the measurement of
    `third-party-apps/tscircuit-editor/editor/**` against 4,096 entries, 256 MiB total and 64 MiB per
    file with the numbers; `SCANNED` equals the package file count (at most 4,096); the package is
    served by the addon-folder route in every live row (the folder-source path applies no archive
    budget).
  - FAIL IF: the ST-1 measurement is absent or exceeds a budget with no recorded route decision; or
    the `SCANNED` count exceeds 4,096.

---

## Design pin row (pinned UI/UX direction `Honest Shell`)

- [ ] **F-18 (R-1.4, ST-2) [pin] [live] — `PIN-SHELL-1`** — the rendered shell resolves the pinned
  design direction `Honest Shell`: the panel padding 16px and border-radius 8px, the heading
  18px/1.3/600 and the note 14px/1.5/400 with font-family inherited from the host document, no
  authored transition or animation, and the literal `data-backend-state="none"` on the wrapper.
  Steps: RENDERED leg — `window-a11y.ps1 -TitleLike "tscircuit"` (bounds mode, no `-NamesOnly`);
  quote the heading and note Text node bounds (and the panel node bounds where the control view
  exposes it) and the main window's `devicePixelRatio`; native capture (light and dark); STRUCTURAL
  leg — Read `third-party-apps/tscircuit-editor/main.js` and quote the inline style declarations.
  - EXPECTED: the heading Text node `tscircuit Editor` sits above the note Text node, both inside
    the panel node, with the horizontal inset of the text from the panel's outer edge measuring
    about 17 CSS px (16 px padding + 1 px border; expected-to-measure — quote the bounds); the
    capture shows a bordered panel with rounded corners, the heading and the note (vision read of
    appearance — the vision tier, not measurement); `main.js` sets the wrapper inline style
    `padding: 16px` and `border-radius: 8px`, the heading `font-size: 18px` / `line-height: 1.3` /
    `font-weight: 600`, the note `font-size: 14px` / `line-height: 1.5` / `font-weight: 400` with no
    `font-family` declaration, declares no `transition` or `animation`, and sets the literal
    attribute `data-backend-state="none"`.
  - FAIL IF: the wrapper's inline style does not declare `padding: 16px` or `border-radius: 8px`
    (the framework stock 0 px radius); the heading's inline style does not declare 18px / 1.3 / 600;
    the note's inline style does not declare 14px / 1.5 / 400; a `font-family` is set on either; a
    `transition` or `animation` is declared; the wrapper omits `data-backend-state="none"`; or the
    rendered UIA bounds show the text at the panel edge with zero inset or the heading and note out
    of reading order.
  - NAMED LIMITATION: a `getComputedStyle` read inside the framed `fredoapp` document is
    unreachable (the installed window's capability set excludes the bridge result channel and the
    frame is cross-origin from the host bundle) — a row claiming it is `UNVERIFIED` by the
    boundary, never a PASS.

- [ ] **F-19 (R-1.4, ST-2) [live] — `SHELL-TOKENS-1`** — the shell paints only from the published
  theme token names and follows the active theme at **open** in both presets; a **fresh reopen**
  after a preset switch takes the current theme.
  Steps: STRUCTURAL — Read `main.js` for the colour expressions. RENDERED — native captures of
  `installed-tscircuit-editor` at open in the light preset and at open in the dark preset (set the
  preset in `main` before opening; close + reopen between presets so each open serves the current
  theme); then with the app open, switch the preset in `main` (light → dark), close and reopen the
  app (`installed_app_close` + `installed_app_open`), and capture the reopened shell.
  - EXPECTED: `main.js` writes only `var(--body-bg)`, `var(--card-bg)`, `var(--border-strong)` and
    `var(--text-primary)` expressions; zero hex, rgb, rgba, hsl or named colour literals; zero
    `colorScheme` or `matchMedia` palette branch; zero paint from `ctx.theme`; the light-open and
    dark-open captures DIFFER (a light panel over the light body in light; a dark panel over the dark
    body in dark — vision read; the token names resolve at serve time); after the preset switch, the
    reopened shell takes the current theme (its capture matches the new preset, not the stale one);
    the heading and note stay legible in both presets.
  - FAIL IF: `main.js` contains a hand-written colour value, a `colorScheme`/media-query palette
    branch, or a paint from `ctx.theme`; the two preset captures show the same colours (the token
    names did not resolve); the shell shows a stale preset at open; or a reopen does not take the
    current theme.
  - NAMED LIMITATION (live theme change without reload — #3564): the #3502 framed model has no
    host→frame theme relay — `installed_apps_push_theme` evals
    `window.__FREDO_APPLY_THEME__(…)` into the top-level host-bundle webview (`InstalledAppHost.tsx`,
    which defines no `__FREDO_APPLY_THEME__` and has no listener/postMessage), the function is
    defined only inside the framed `fredoapp` document's bootstrap (`bootstrap.js`), and
    `docs/SECURITY.md:305` records "live theme push is a no-op" as the accepted interim degradation
    until **#3564** (the host→frame relay); #3502's own suite
    (`.opencode/tests/installed-apps-host/functional.md`) already reconciles this (the framed
    document keeps its served theme). A live switch therefore does NOT re-tint the open frame; a
    reopen does. The row no longer requires the open capture to change after a switch; a live switch
    is not an F-19 failure, and the gap is routed to #3564.

- [ ] **F-20 (R-1.4, ST-2) [live] — `SHELL-STATE-1`** — the shell renders under the baseline CSP
  with both hooks and `data-backend-state="none"`, zero interactive controls, no editor-bundle DOM,
  no `#root` and no host backend note.
  Steps: `window-a11y.ps1 -TitleLike "tscircuit" -NamesOnly`; native capture; Read `main.js`.
  - EXPECTED: the UIA tree shows the heading `tscircuit Editor` and the note as Text nodes, zero
    interactive controls (zero `Button`, `Edit`, `Hyperlink`, `CheckBox`, `ComboBox`, `RadioButton`
    or `ListItem` nodes in the child window), no circuit-editor UI, and no
    `installed-app-backend-note` text; `main.js` creates the wrapper with
    `data-testid="tscircuit-editor-shell"` and `data-backend-state="none"` and the note with
    `data-testid="tscircuit-editor-no-backend"`; creates no `#root`; creates no `button`, `input`,
    `select`, `textarea`, `a[href]` or `tabindex` element; sets no `role=status` and no
    `aria-live` on the note; duplicates none of the host-owned test ids `installed-app-loading`,
    `installed-app-failure`, `installed-app-failure-reason`, `installed-app-retry` or
    `installed-app-backend-note`.
  - FAIL IF: the UIA tree exposes an interactive control or an editor UI node; the backend-note text
    renders; a hook or `data-backend-state="none"` is absent; `main.js` creates a `#root` or an
    interactive element or a host-owned test id; or the note carries `role=status` or `aria-live`.
