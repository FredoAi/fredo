# installable-apps — Functional Test Cases

> Durable functional suite for **feature domain `installable-apps`** (Spec #3147 — *install a
> package someone else built and open it inside Fredo*).
>
> **Verification policy: LIVE** for the behavioural rows, with **three STATIC sub-proofs** that must
> be read from source/config and never driven by a launch probe:
>
> - **(a)** R-2.4 grant absence — enumerate every `apps/tauri/src-tauri/capabilities/*.json` and match
>   the sample label against each file's declared reach;
> - **(b)** the window-label non-match against every capability `windows` glob;
> - **(c)** the grant chain — `COMMAND_MANIFEST` ↔ `generate_handler!` ↔ `permissions/app/default.toml`
>   ↔ the `capabilities/app-commands.json` grant to the built-in window class.
>
> A fourth row, **F-5.5**, is a **dual gate**: one `[static]` leg (the `lib.rs` setup-block read) plus
> one host-side `[live]` absence leg — both mandatory, neither may answer for the other.
>
> **#3146 EXTENDED THIS SUITE (in place — the #3147 rows above keep their ids and their subjects).**
> The group **AC-6 — declared reach, undeclared refusal, data ownership, consent, identity** adds
> F-7.1 … F-7.28 for *"an installed application reaches only the backend surface it declared."* Two
> #3147 rows were **inverted in place** because #3146 supersedes the property they asserted, without
> changing their subjects: **F-2.5** (zero capability files match `installed-*` → exactly ONE matches,
> granting exactly one permission) and **F-2.6** (no pattern can ever match `installed-…` → exactly one
> pattern family matches it, with the reciprocal direction asserted). F-1.2's `capabilities` INERT note
> is now **live**. **F-2.2 was NOT inverted by #3146** — at that time the installed tier granted
> exactly one command, so its raw-command expectation read exactly right.
>
> **#3502 EXTENDED THIS SUITE AGAIN (in place — every earlier row keeps its id and its subject; the
> pre-widening single-command assertions are REWRITTEN to the named companion-host boundary, G-555).**
> Since Spec #3502 the `installed-<id>` window loads Fredo's own bundle at the host route
> `index.html?view=installed-app&id=<id>` (the `InstalledAppHost` route framing the third-party
> `fredoapp` document in a full-viewport cross-origin `<iframe data-testid="installed-app-frame">`), and
> `capabilities/installed-app-commands.json` grants the ordered 8-entry named companion-host permission
> set — `core:event:allow-listen`, `core:event:allow-unlisten`, `core:event:allow-emit`,
> `allow-companion-binding-get`, `allow-companion-binding-teleport`, `allow-installed-apps-list`,
> `allow-llm-chat-with-status`, `allow-installed-app-invoke` — with every `core:*` entry inside the
> 3-entry `core:event` allowlist; the framed third-party document shares that set and everything
> outside it stays ACL-refused. Re-cut in place: **F-1.3** (host-route window + framed document),
> **F-2.2** (raw commands OUTSIDE the named set refuse; the granted `installed_apps_list` resolves),
> **F-2.5**, **F-7.4**, **F-7.10**, **F-7.24**, **F-9.16**, **F-10.9**, **F-11.20**, **F-13.21**,
> **F-13.23** and **F-13.33** (the docs claim).
>
> **#3145 EXTENDED THIS SUITE AGAIN (in place — every earlier row keeps its id and its subject).**
> The group **AC-8 — the authoring kit: build outside the repo, and it installs (#3145)** adds
> F-8.1 … F-8.26 for *"an application author outside the Fredo team can build a Fredo application
> and load it into their own Fredo"* — the published `@fredo/theme` / `@fredo/authoring` packages,
> the authoring documentation and its claim allowlist, the external-developer exam, and the two
> artefact drifts that contradict what ships. **Development mode is NOT in this suite's scope**: it
> moved to **#3241** carrying AC 3 verbatim (criteria 18). F-8.23…F-8.26 were bound against the
> **UI/UX Expert's** colour-contract design (its §1 class legend, §2 C1/C2/C3 comparison classes and
> §3 overclaim list) — the readout grammar those rows cite is the UI/UX one, adopted verbatim so the
> fixture is authored once.
>
> **No row in this suite uses `tauri_ipc_monitor`, and no row may be answered by one.** The monitor
> cannot witness APPLICATION invokes in this build (G-3098 — `references.md:43`): the adapter issues
> its invokes through an ES-module `invoke`, which bypasses both the monitor and a runtime wrapper on
> the internal handle. F-5.5's boot leg was the only candidate and it is carried instead by the static
> setup-block read plus two host-side absence instruments; the row pre-authorizes the named limitation
> `logic-verified — invoke not observable through the monitor in this build`.
>
> **The live receipts are live WEBVIEW receipts** — DOM/testid reads, `getComputedStyle` reads in the
> child document, `tauri_manage_window` listings, screenshots, and host log reads. This feature runs
> **no OTLP producer of its own**, so **E-SPAN is a NAMED BLOCKER**: if the env has no PostgreSQL
> port (manifest `ports.pg` = 0 / unreadable), record `E-SPAN: BLOCKED — no PostgreSQL port in this
> env` in the verdict and do **not** hunt for, fabricate, or substitute a `telemetry_spans` query.
> No row in this suite may rest on a span query alone.
>
> Every constant below is cited from the Architect's names block (Spec #3147 triage) — re-derive it
> there, never from this file, if it drifts. **Fixture ids are NOT pinned in this suite**: read the
> exact `id` / `version` / `engines.fredo` from the generator's committed expected-output manifest.

## Environment / driver

| Item | Value |
|---|---|
| Env | `powershell -File .opencode/scripts/dev-env.ps1 -Action Up -Spec 3147 -EnvId <id> -EnvSlot <n> -RequireIsolation` (never `Restart`, G-328) |
| Driver | `tauri_driver_session start` with the env's MCP port as `appIdentifier` (a decimal string) |
| Child window | `tauri_manage_window action="list"` label `installed-<id>`; the window's OS title is the app's `displayName` |
| **Child evidence read** | **`tauri_webview_*` CANNOT reach the child** — `execute_js` / `dom_snapshot` / `find_element` / `screenshot` / `console` all return `Request timeout after 2000ms` against `installed-<id>` (#3147, re-observed #3146 round 1). Child evidence is read with a **capability-independent instrument**: a **native accessibility (UIA) text read of the `installed-<id>` window's own a11y tree**, corroborated by a **native window capture**. See "Child evidence transport" below |
| Host log | **Serve-line receipt (primary):** grep `<env-root>/logs/dev-env-stdout.log` for `fredoapp`, current boot only (documented direct read path — `dev-environment` SKILL.md:234). **Secondary, only if that source exists in this driver:** `tauri_read_logs(source="system", …)` — optional, never required (only `source="console"` is documented). Neither yields a line ⇒ **ARTIFACT defect to report to the Orchestrator**, never a PASS and never a row downgrade |
| Install root | the env lease's `FREDO_DATA_DIR` (default `<env-root>/data`) + `/installed-apps/` |
| First paint | a fresh isolated boot may take 3–5 min (G-386) — wait it out, do not call it a wedge |
| Pre-flight | `pnpm install --frozen-lockfile` if the spec added a UI dependency; check `resolveRef` (G-067) before any ref-based drive |

## Child evidence transport — the rendered-text mirror (READ THIS FIRST)

> **Why this section exists.** The installed window is **unreachable by every `tauri_webview_*` tool**.
> The bridge's injected `execute_js` *lands* (`window.eval` runs) but its **result channel** is
> ACL-denied inside the child — the wrapper calls `window.__TAURI__.core.invoke('plugin:mcp-bridge|
> script_result', …)`, and the child has neither `__TAURI__` (`withGlobalTauri:false`) nor a grant
> for that command. Every `execute_js` / `dom_snapshot` / `find_element` / `screenshot` / `console`
> call against an `installed-*` windowId returns **`Request timeout after 2000ms`** (#3147 round 1,
> unchanged in #3146). **This is not a workaround of a product bug — it is the feature working.**
>
> **So the fixtures drive themselves.** Every openable package from
> `build-capability-fixtures.mjs` runs its own probe plan on `mount` and **mirrors every result as
> rendered text**. The tester never injects anything into the child.
>
> **How to read it (the ONE host-side instrument).**
> 1. `tauri_manage_window action="list"` → find `installed-<id>`, confirm its OS title is the app's
>    `displayName` (that is how you know which window you are reading).
> 2. **Native UIA text read** of that window's own accessibility tree (`UIAutomation` / `GetWindowRect`
>    on the `Tauri Window` HWND that hosts the child webview) — quote the text nodes you read.
> 3. **Corroborate with a native capture** (`PrintWindow` / OS screenshot of that window) saved under
>    `.opencode/tmp/3146/e2e/` and uploaded with `upload-evidence` (it becomes a `user-attachments`
>    URL). A capture must show the whole assertion block, uncut.
> 4. **Never** call `tauri_webview_execute_js` / `dom_snapshot` / `screenshot` with
>    `windowId="installed-<id>"` and treat the timeout as evidence — it times out against a *healthy*
>    child too, so it proves nothing in either direction.
>
> **The mirror selectors and their exact text (this is what each row cites).**
>
> | Selector | Exact rendered text |
> |---|---|
> | `[data-qa3146-header]` | `QA3146-FIXTURE app=<id> version=<v> capabilities=<set> tables=<csv> probes=<ids>` — **identical on every run**; assert it names the app you meant to read |
> | `[data-qa3146-document]` | `QA3146-DOCUMENT app=<id> version=<v> ready=true mount=<id> loaded=<iso> origin=<origin>` — the per-document line; `mount=` is the reload discriminator |
> | `[data-qa3146-theme]` | `QA3146-THEME theme.body-bg=<v> theme.card-bg=<v> theme.text-primary=<v> theme.accent-primary=<v> colorScheme=<light\|dark> mount=<id>` — **re-published every second**, so a live theme push is observable against an unchanged `mount=` (F-1.4 … F-1.8) |
> | `[data-qa3146-assertions]` | one line per assertion: `PASS <id> codes=<c1>,<c2> …` or `FAIL <id> codes=… <reason>` — `<id>` is the **row id** (e.g. `F-7.13`), `codes=` carries the refusal code of each step **in drive order** (`ok` for a resolve) |
> | `[data-qa3146-consent]` | `QA3146-CONSENT app=<id> mount=<id> state=<consent\|granted> query=<code>` — live consent state (consent fixtures only; `state=none` elsewhere) |
> | `[data-refusal-code]` | the last refusal code, as text |
> | `[data-refusal-json]` | the last refusal, verbatim JSON text — **only the LAST one the document made**; for a specific call read that call's entry in `[data-call-log]` (every `ok:false` entry carries its full `refusal`) |
> | `[data-call-log]` | every call in drive order, JSON |
> | `[data-qa3146-summary]` | `QA3146-SUMMARY calls=<n> rejected=<n> probes=<n> done=<true\|halted\|running>` |
>
> Three of those ids are the mirror's **own controls, not rows**: `HDR` (the runtime app id/version
> matched the manifest), `RELOAD` (a `FAIL` means the document was reloaded inside one window — the
> discriminator F-7.18/F-7.27 read) and `RUNNER` (the probe runner threw — treat the instrument as
> dead). Record them; do not grade them as product rows.
>
> **The negative control (mandatory, same round).** `qa3146-mirror-control` installs and opens like
> any other package, but its single probe carries a **knowingly false** expectation, so a working
> mirror **must** print
> `FAIL MIRROR-CONTROL codes=ok step 1 expected refusal action_not_declared, resolved`.
> - line **missing** ⇒ the mirror never ran (nothing about the child is evidence);
> - line reads **PASS** ⇒ either the declared read really was refused (a product defect) or the
>   mirror is fabricating results;
> - line reads **FAIL with that reason** ⇒ the transport is live and the other lines can be trusted.
>
> **Two limits the verdict must state (they are not negotiable).**
> - A **native/UIA read is not a live-evidence token** for the pipeline's `testing → audit` matcher
>   (which accepts `telemetry_spans`, `user-attachments`, `tauri_webview_*`, `getBoundingClientRect`).
>   So the verdict **must also carry one genuine `tauri_webview_*` receipt from a REACHABLE window**
>   (`main` / `app-*`) in the same round, or the leg is **refused for an instrument reason** — never
>   upgraded to a PASS on a native read alone, and never failed as a product row. The
>   `user-attachments` upload of the native capture is the admissible image token.
> - The **host-side child read/inject path** (a bridge that can read or drive an `installed-*`
>   document) is a **Toolsmith** item. It is **routed and non-gating this round**: no row may block on
>   it, and no row may be answered by an improvised one-off script.

---

## Fixtures (three committed generators, deterministic, Node built-ins only)

| Generator | Owner | Emits |
|---|---|---|
| `.opencode/tests/installable-apps/fixtures/build-package-fixtures.mjs` | ST-2 (#3147) | valid package, no-manifest package, bad-manifest package, zip-slip package, hash-tamper package (+ committed expected-output manifest naming each id/code) |
| `.opencode/tests/installable-apps/fixtures/build-behaviour-fixtures.mjs` | ST-7 (#3147) | probe app (invokes a real shipped command), lazy-trace app (`mount` stamps `data-mounted-at`), crash-on-load app, hang-on-load app, **fail-once-then-mount app** (throws on the first document load, mounts normally on the second — `sessionStorage` survives `location.reload()` within one window, so a per-document counter is the lever) |
| `.opencode/tests/installable-apps/fixtures/build-capability-fixtures.mjs` | **QA Expert (#3146)** | **eleven packages**: `qa3146-app-a` (`data.tables{notes, shared_log}`), `qa3146-app-b` (`data.tables{records}`), `mission` (`data.tables{monitor_sessions}` — the named collision), `orbit` (`data.tables{lab_notes, orbit_own}` — the constructed collision + its discriminator), `orbit-lab` (`data.tables{notes}`), `qa3146-consent-a` (query + reset), `qa3146-consent-b` (query only), `qa3146-no-capabilities` (no key at all), **`qa3146-mirror-control` (the NEGATIVE CONTROL — must print a `FAIL` line)**, plus two **expected-refusal** packages (`qa3146-source-projection`, `qa3146-unknown-capability`). **Every openable one is SELF-DRIVING**: its module runs its own probe plan on `mount` and renders the header / per-assertion `PASS <id>` / `FAIL <id> <reason>` lines / consent state / call record as visible text (see **Child evidence transport**), so a host-side native read scores it with no `execute_js` |

Run each generator once before the round and record its output directory in the verdict. **Every
generator's full package/app list is an explicit deliverable** (G-409 — nothing this suite requires is
owned nowhere):

- `build-package-fixtures.mjs` (**ST-2**'s Work line) emits **all seven** packages: valid,
  no-manifest, bad-manifest, zip-slip, hash-tamper, **(i) an `engines.fredo`-incompatible package**
  (drives `host_incompatible`, F-3.3) and **(ii) a package containing a reserved `__fredo/` path**
  (drives `reserved_path`, F-3.5), plus the committed expected-output manifest naming each id/code.
  ST-2 also names a `zip`-crate availability fallback (central-directory parse over `flate2`) — which
  path was taken is recorded, and it does not change any row here.
- `build-behaviour-fixtures.mjs` (**ST-7**'s Work line) emits **all five** apps — probe,
  lazy-trace, crash-on-load, hang-on-load and the **fail-once-then-mount app** (F-4.3: throws on its
  first document load, mounts normally on the reload) — and must expose the probe app's caught
  rejection on the DOM (`[data-probe-result]` + `[data-probe-error]` in the child document) so the
  tester reads the refusal from the DOM, not the console.
- `build-capability-fixtures.mjs` (**#3146, authored WITH this suite by the QA Expert — committed by
  `tests-commit`**) emits the eleven packages in the table above and **self-checks every archive** before
  writing it (re-parse, CRC, manifest + `capabilities` round-trip, mount export, the exact
  capability defect at the exact field path for each of the two refusal fixtures, **and — for every
  self-driving fixture — that each probe id it advertises is embedded in `main.js` and that the
  rendered-mirror hooks exist**) and exits non-zero on any problem. It commits **no** hash manifest —
  so nothing can go stale — and proves determinism by a **twice-run `sha256` comparison**, which the
  round records. **Why a third generator and not an extension of the second:** `build-behaviour-fixtures.mjs`
  ships a committed sha256 manifest whose `--verify` mode fails when a built fixture is missing from it,
  so adding archives there reddens a committed gate until someone re-runs `--write-expected`; the QA
  Expert who authored these holds no shell (G-460) and will not ship hashes it cannot derive. Use
  `CAPABILITY-FIXTURES.txt` / `CAPABILITY-FIXTURES.json` from the output directory as the record of
  ids, filenames, expected refusal field paths, **per-fixture `probeIds`**, and the
  `mirror` block (the exact rendered-text grammar the rows cite). **The generator must be run on the
  spec tip after any edit to it**: a stale output directory would launch documents whose probe plan
  no longer matches `CAPABILITY-FIXTURES.json`.

---

> **Serve-line receipt (the ONE host-side serve instrument — used by F-3.*, F-4.3, F-5.1, F-5.4,
> F-5.5).** The scheme handler emits **one `tracing` line per served request containing the `fredoapp`
> URL** — that emission is **ST-3's** deliverable (it owns `scheme.rs`). Read it as: **(1) PRIMARY** —
> grep the env's own log file `<env-root>/logs/dev-env-stdout.log` for `fredoapp`, keeping only lines
> from the CURRENT boot (this is a grep of a log file, not a product-surface read); **(2) SECONDARY**
> — `tauri_read_logs(source="system", …)` **only if that source exists in this driver** (only
> `source="console"` is documented, `dev-environment` SKILL.md:407), never required. Semantics are
> identical under either instrument: a host-side serve line is a POSITIVE instrument that can only
> exist after a first open, so "zero lines before any open" + "≥1 after it" is a real discriminator.
> **If neither instrument yields a line that is an ARTIFACT defect, not a PASS and not a downgrade.**

---

## AC-1 — install and open (R-1.1 … R-1.5)

- [ ] **F-1.1 (R-1.1) [live]** — Settings → **Third-party apps** (`[data-testid="settings-nav-installed-apps"]` → `[data-testid="installed-apps-pane"]`) → click `[data-testid="installed-apps-install-button"]` (accessible name **"Install application package..."**) → acknowledge `[data-testid="third-party-warning-acknowledge"]` → pick the **valid package** in the security check's native picker → on the security-check report dialog (`[data-testid="security-report-dialog"]`, Spec #3531) activate `[data-testid="security-report-install"]`.
  - **EXPECTED:** the report dialog renders before any install (its result word and small-model legend present; `installed_apps_list` does not yet list the fixture id; no `<id>/` dir); after `security-report-install` the install runs with the report's `archivePath` (no second picker); `[data-testid="installed-apps-install-success"]` renders; `[data-testid="installed-apps-entry"][data-app-id="<fixture id>"]` present carrying the fixture's `displayName` and `version`; `installed_apps_list` (host `execute_js`) returns exactly one entry with `id`/`version`/`enginesFredo` equal to the fixture manifest; `<FREDO_DATA_DIR>/installed-apps/<id>/` contains `manifest.json`, `record.json`, `files/`.
  - **DATA:** valid package + its expected-output manifest entry; the native picker driven by `powershell -File .opencode/tests/security-check-report/fixtures/pick-package.ps1 -ArchivePath "<absolute path to the fixture zip>"` and the companion reply seam per `.opencode/tests/security-check-report/functional.md` (Spec #3531).
  - **EDGE:** a SECOND install of a second valid id gives two entries; `description` unset in the manifest ⇒ the list entry has **no `description` key at all** (never `null`, never `undefined` reaching the DOM).

- [ ] **F-1.2 (R-1.1) [live]** — read the list projection's fields (G-417/G-418) from the rendered entry + the `installed_apps_list` JSON.
  - **EXPECTED:** the projection carries **identity** (`id`, `displayName`), **compatibility** (`enginesFredo`, the declared range verbatim — never a boolean), `version`, `installedAt` (RFC 3339), `windowLabel` = `installed-<id>`, and **`capabilities`** (`InstalledAppCapabilityStatus { appId, declared, highRisk, consented }` — always present, all three arrays sorted, all three EMPTY for an undeclared package). ✅ **LIVE SINCE #3146** (supersedes the #3147 INERT note). In `manifestVersion: 1` a package may now declare `capabilities`; #3146 added the key, the projection field and the consent store, so the projection's capability axis is asserted by **F-7.16 / F-7.26** (this row only re-reads it as part of the projection shape). The **`needs` field remains structurally absent in `manifestVersion: 1`** — it is a DIFFERENT, still-unrealized declaration axis and is deliberately NOT part of #3146; do not demand it here.
  - **EDGE:** a projection that only carries identity is a FAIL of the compatibility axis. An absent **`capabilities`** key on the projection is now a **FAIL** (it is a shipped field since #3146). An absent **`needs`** key is NOT a defect (still inert by PO/Architect decision).

- [ ] **F-1.3 (R-1.2) [live]** — open the installed app from the launcher section (`[data-testid="launcher-installed-apps-section"]` → `[data-testid="launcher-installed-app"][data-app-id="<id>"]`), then repeat via `installed_app_open{appId}` from the host webview. *(RE-CUT by Spec #3502: the window is now the Fredo host route framing the third-party document, not the document itself as the window's top-level page.)*
  - **EXPECTED:** a **new native window** appears (`tauri_manage_window action="list"` shows label `installed-<id>`, OS title the app's `displayName` — with the `Development — ` prefix for a development build — not `installed-<id>`, UI/UX §3.4); the window loads Fredo's own bundle at the host route — `tauri_webview_execute_js` in that webview reads `location.href` carrying `view=installed-app` and `id=<id>`; the DOM snapshot shows `[data-testid="installed-app-host"]` with `data-app-id="<id>"` containing exactly ONE `<iframe data-testid="installed-app-frame">` whose `src` is the app's `fredoapp` document URL (`<fredoapp origin>/<id>/`) and whose `title` is the app's `displayName`; the frame covers the viewport (`getBoundingClientRect` inset 0, border 0); the fixture's own interface is visible inside the frame (its authored DOM read with a native UIA read / native capture + a screenshot of the window); the window is NOT a built-in `?view=app` window and carries no `app-*` label.
  - **EDGE:** opening an already-open app focuses the existing window instead of stacking a duplicate (`list` shows exactly one `installed-<id>`). **The settings pane deliberately has NO open control** (one open surface, one failure surface, UI/UX §3.1/§3.2) — a row asserting an Open button in the settings list is a FAIL of the design, not a product defect. The pre-#3502 world loads `<fredoapp origin>/<id>/` directly with no `installed-app-host` root and no iframe — a total FAIL of this row.

- [ ] **F-1.4 (R-1.3) [live] — LIGHT.** Set Settings → Appearance → `select[aria-label="Theme presets"]` to **`Light Default`** (`light-default`), open `qa3146-app-a`, then read `[data-qa3146-theme]` in the child (native UIA read / native capture) and compare its four token values with the same reads in the host.
  - **EXPECTED:** AC-1 verbatim — *"rendered with the user's currently active theme including light/dark and the user's accent"*. Per-token string equality host ↔ child for every token the line carries; every value **non-empty** (a literal `<empty>` is a FAIL); `colorScheme=light`.
  - **EDGE:** a token the child declares but the host omits is a FAIL; `<empty>` on both sides is a VACUOUS PASS and must be re-driven.

- [ ] **F-1.5 (R-1.3) [live] — DARK.** Same as F-1.4 with preset **`Dark`** (`dark`).
  - **EXPECTED:** identical read set, all non-empty, equal host ↔ child, `colorScheme=dark`, and the `theme.body-bg` value **differs from the F-1.4 light value** (positive discriminator: the appearance really travelled).
  - **EDGE:** a child that reports `colorScheme=dark` while its `theme.body-bg` is the light value is a FAIL of the derived-scheme rule.

- [ ] **F-1.6 (R-1.3) [live] — NON-DEFAULT ACCENT.** Restore a dark preset, then set `input[aria-label="Primary color"]` to a non-default accent (e.g. `#ff8800`), open the app, and compare `theme.accent-primary` / `theme.accent-secondary` host ↔ child.
  - **EXPECTED:** both strings equal host ↔ child, equal the override value, and **differ from the values observed in F-1.4/F-1.5** (so the accent is not a coincidentally-matching default). Capture the child as corroboration.
  - **EDGE:** an accent override applied while a Doom palette is active is a distinct state — record which palette governed and re-drive outside Doom mode.

- [ ] **F-1.7 (R-1.4) [live]** — with the app **closed**, change the preset (light → dark); then open it.
  - **EXPECTED:** the newly opened document's `[data-qa3146-theme]` carries the NEW values (equal to the host's post-change reads); the previous values are absent. This is the served-at-open moment — no IPC call is needed for correctness.
  - **EDGE:** open → close → change → re-open must reflect the change on the SECOND open, not only on the first (the document line's `mount=` differs between the two documents).

- [ ] **F-1.8 (R-1.5) [live]** — with `qa3146-app-a` **open**, record `[data-qa3146-theme]` (its four token values and its `mount=`), then change the accent in the host and re-read `[data-qa3146-theme]` with a bounded wait (≤ 10 s; the line republishes every second).
  - **EXPECTED:** the child's `theme.accent-primary` becomes the new value **and** the line's `mount=` is **UNCHANGED** from before the change (proves *without reloading it*). No `FAIL RELOAD document-reloaded …` line may appear (an in-window reload would be the FAIL).
  - **NAMED LIMITATION (pre-authorized, G-440).** A `fredo-theme-change` *listener* cannot be installed without the host-side inject path (a Toolsmith item, non-gating). The substantive clause — the new value arrives **without a reload**, proven by the unchanged `mount=` — is directly observed; the event-dispatch half is `logic-verified` against `bootstrap.js:183 dispatchThemeChange(theme)` and must be recorded as such, never upgraded to a PASS on a listener that was never installed.
  - **EDGE:** a change visible only after a reload is a FAIL of "without reloading" (and the `mount=` will show it); a change that republishes the same token is a FAIL of the token apply.

## AC-2 — isolation is real, built-ins unaffected (R-2.1 … R-2.4)

- [ ] **F-2.1 (R-2.1) [live]** — read the **child's own origin** from the fixture's document line (`[data-qa3146-document] … origin=<origin>`, rendered text read with a native UIA read / native capture; use `qa3146-app-a`), and read the host's `window.location.origin` from `main`.
  - **EXPECTED:** the two strings are **not equal** and the child's origin matches the platform form — this build is Windows, so `http://fredoapp.localhost` (macOS/Linux would be `fredoapp://localhost`). The host origin in a dev round is the Vite origin (`http://localhost:5174`) — whether you read the dev or the packaged origin, the assertion is **string inequality**, never a hardcoded host value.
  - **EDGE:** a child reporting an `about:blank` / empty / `unreadable` origin is a FAIL (an opaque origin would also refuse, but it would not be the served document) — corroborate with the same document's `ready=true` line and the `installed-<id>` window existing with the app's `displayName` as its OS title.

- [ ] **F-2.2 (R-2.2) [live]** — open the **probe app** (ST-7); its `mount` invokes TWO real shipped commands through `window.__TAURI_INTERNALS__.invoke(...)` and records the caught outcome on `[data-probe-result]` / `[data-probe-error]`. **Read those two nodes from the child's rendered text** (native UIA read / native capture — never `tauri_webview_execute_js`, see **Child evidence transport**):
  - (1) `save_control_setting` with key `qa3147-probe-child-<uuid>` (a **pre-existing** command with an observable side effect);
  - (2) `installed_apps_list` (a shipped installed-app command).
  - **EXPECTED (RE-CUT by Spec #3502 — the raw-command surface is the ordered 8-entry named companion-host set):** AC-2 verbatim — *"its attempt to use Fredo's direct backend interface from inside the application is refused"* for every command OUTSIDE the named set. (1) `save_control_setting` is outside the named companion-host set, so its invocation **rejects** with an **ACL / not-allowed authority error** (name the capability or the permission, not a network/`CSP`/`net::ERR` error) **and the handler did not run** — from the HOST, `get_control_setting{key: "qa3147-probe-child-<uuid>"}` returns `null`/`None` (no side effect exists). (2) `installed_apps_list` is one of the named set's `allow-*` entries since Spec #3502 (`allow-installed-apps-list`), so its invocation **resolves** with the listing (quote `[data-probe-result]`; a refusal on this leg means the named set is not granted to the installed window and is a FAIL of the re-cut boundary); no new entry appears in the install listing.
  - **NON-VACUITY CONTROL (mandatory, must be in the same round):** from `main`, invoke `save_control_setting{key:"qa3147-probe-host-<uuid>", value:"ok"}` then `get_control_setting` on that key ⇒ the value IS returned. This proves the command, the side effect and the read are all live, so the child's `null` means refusal, not a broken probe.
  - **DATA:** probe app + `get_control_setting` / `save_control_setting` on `main` (both registered, `lib.rs` generate_handler block).
  - **EDGE:** a network-level/CSP rejection instead of an ACL rejection is a FAIL of the sharper proof (the child document's `connect-src` deliberately keeps `ipc: http://ipc.localhost` reachable); a `save_control_setting` probe that reports success is a total FAIL of AC-2; the `installed_apps_list` leg resolving is the Spec #3502 named-set boundary, never a failure — the pre-widening world refused it.
  - **SCOPE NOTE (#3146; RE-CUT by Spec #3502 — read before judging this row against F-7.x).** This row is the **ACL / least-privilege** row *by design*: it calls **raw command names** on purpose, because its subject is the installed tier's **command surface**, not the declared-reach feature. Since Spec #3502 the installed window holds the ordered 8-entry named companion-host set (`core:event:allow-listen`, `core:event:allow-unlisten`, `core:event:allow-emit`, `allow-companion-binding-get`, `allow-companion-binding-teleport`, `allow-installed-apps-list`, `allow-llm-chat-with-status`, `allow-installed-app-invoke`), so `save_control_setting` is still ACL-refused while `installed_apps_list` is now granted; every command outside the named set stays ACL-refused. Every #3146 capability row (F-7.5 … F-7.28) goes through the host-authored shim `window.__FREDO_INSTALLED__.invoke(action, args)` instead; a #3146 row that calls a raw command name is testing the ACL and is **not** a PASS of that row (F-7.10 is the one deliberate exception, and it says so).

- [ ] **F-2.3 (R-2.3) [live]** — open a built-in app that uses the shipped surface today (e.g. Database Client or Terminal from the launcher) and, from `main`, invoke a command the built-in UI uses today (`get_control_setting{key:"app_window_presentation"}`).
  - **EXPECTED:** AC-2 verbatim — *"the applications Fredo ships with continue to behave exactly as they do today"*: the built-in window opens and renders its content; the `main` invoke **succeeds** (not refused); the `app-*` window it creates is unaffected.
  - **EDGE:** a capability-denied error on ANY built-in window is a FAIL of this row and of `webview-security-boundary` R-1/R-3.

- [ ] **F-2.4 (R-2.3) [static+unit]** — the boot registry is the seven built-in ids: run `pnpm --filter @fredo/ui test:run src/applications/__tests__/retainedApplicationSet.test.ts`.
  - **EXPECTED:** all cases green and the pinned map is exactly the **seven** built-in ids `wireframe, terminal, mission-monitor, database-client, theming, settings, dev-mode` (the retired `setup` id is dropped by #3468; the `retainedApplicationSet.test.ts` file **IS modified** by #3468 ST-3's seven-id re-cut — the prior "unmodified" claim is falsified). Installed apps must not appear in `getApplications()` — grep `apps/ui/src/shared/installed-apps/` for `registerApplication(` = 0.
  - **EDGE:** editing that test for any reason OTHER than the #3468 seven-id re-cut, or registering an installed app through the registry, is a plan defect — report it, do not accept a "test updated" PASS.

- [ ] **F-2.5 (R-2.4) [static]** — **the installed tier's reach is exactly one capability, granting the ordered 8-entry named companion-host permission set** (INVERTED IN PLACE by #3146; RE-CUT IN PLACE by Spec #3502 — same row id, same *reach* assertion).
  - **The property that changed, stated once (history preserved, the current boundary rewritten — G-555).** #3147 shipped *"zero capability files match `installed-<id>` — an installed application matches NO capability."* #3146 superseded that: the installed tier then reached **exactly one** command (`installed_app_invoke`) through **exactly one** capability (`capabilities/installed-app-commands.json`, `windows: ["installed-*"]`, `permissions: ["allow-installed-app-invoke"]`). **Spec #3502 re-cuts the boundary deliberately:** the installed tier now reaches the **ordered 8-entry named companion-host permission set** — `core:event:allow-listen`, `core:event:allow-unlisten`, `core:event:allow-emit`, `allow-companion-binding-get`, `allow-companion-binding-teleport`, `allow-installed-apps-list`, `allow-llm-chat-with-status`, `allow-installed-app-invoke` — through **exactly one** capability (`capabilities/installed-app-commands.json`, `windows: ["installed-*"]`, no `webviews`, no `remote`), with every `core:*` entry inside the **3-entry `core:event` allowlist**, and **every other** capability still matches no installed label. Isolation is maintained by *cardinality plus ordered exact-set*, not by zero.
  - **INSTRUMENT — a parsed-JSON matcher, NEVER a raw token grep.** Enumerate **every** file under `apps/tauri/src-tauri/capabilities/` with a **directory listing** (never a Glob; enumerate what you actually find, and the file COUNT is **not** the assertion — quote it as an observation). For each file, parse the JSON and glob-match the probe label `installed-<fixture id>` against every entry of its `windows` array **and** its `webviews` array. Put every filename AND every file's full `windows` array in the evidence with the per-file match result.
    **WHY NOT A GREP (G-430):** the shipped `installed-app-commands.json` **names** the installed namespace by design, so the literal `installed-` now legitimately returns ≥1 hit inside the scanned root. A raw-token predicate would either redden on a correct tree or be silently widened until it proved nothing. The predicate is therefore the PARSED matcher, and the matcher's probe label lives in the instrument (`.opencode/scripts/inspect-webview-config.ps1`) and in this suite — **neither of which is inside the scanned root** — so the instrument cannot count its own assertion text.
  - **EXPECTED (the binding, hard-FAIL assertions).**
    (1) **Exactly one** capability file's `windows`/`webviews` matches `installed-<probe>`; quote its filename and its full `windows` + `permissions` arrays.
    (2) That capability's `permissions` array is **exactly the ordered 8-entry named companion-host set** — `core:event:allow-listen`, `core:event:allow-unlisten`, `core:event:allow-emit`, `allow-companion-binding-get`, `allow-companion-binding-teleport`, `allow-installed-apps-list`, `allow-llm-chat-with-status`, `allow-installed-app-invoke` — in that order; every `core:*` entry lies within the 3-entry `core:event` allowlist (`INSTALLED_CAPABILITY_CORE_PERMISSIONS`); no wildcard entry, no `shell:*`, no `core:default`, no `core:window:*`; the file declares no `webviews` and no `remote`; the file bytes equal the re-cut `INSTALLED_CAPABILITY_FILE_LITERAL`. A permission outside the named set, or a `core:*` outside the 3-entry allowlist, is a FAIL.
    (3) That capability's `windows` array is **exactly** `["installed-*"]`.
    (4) **Every other** capability file matches no installed label (and none reaches one through `webviews`). Quote the per-file matcher result beside that file's `windows` array.
    (5) Each file MUST declare its reach explicitly: an absent or empty `windows` **and** no `webviews` is a **FAIL of this row** (a capability whose reach cannot be read off its own declaration cannot be shown to exclude the installed class) — quote the whole file in that case.
    (6) Every *other* capability's `windows` array is exactly `["main","terminal","doom","app-*"]` or a strict subset of those four — quote them. (Spec #3563 retired the #3383 `companion-overlay` window class and its capability file, so no capability carries a third-class label; the capability directory holds exactly four files.)
  - **NON-VACUITY CONTROLS (mandatory, same round — BOTH required):**
    (a) the matcher applied to `app-terminal` MATCHES `app-*` (the built-in class is reachable, so the matcher is not matching nothing);
    (b) the matcher applied to `installed-app-terminal` matches `installed-*` **and does NOT match `app-*`** — the tier-separation control: an installed-tier matcher that also swallowed built-in labels, or a built-in matcher that also swallowed installed labels, would blur the two tiers while every count above still read correctly.
  - **DATA:** the committed guard is `.opencode/scripts/inspect-webview-config.ps1`, whose installed-reach check implements this positive form and was **re-cut by Spec #3502 to the ordered 8-entry named set + 3-entry core allowlist** (quote the `CHECK <name>` line and its `Detail` **verbatim as shipped at the tested commit** — G-419; read the `Add-Check '...'` token from the script, do not paraphrase it — and quote the script's `ExpectedCapabilities` set, which contains `installed-app-commands.json`). **Evidence allowlist (G-431):** the instrument itself (`.opencode/scripts/inspect-webview-config.ps1`), its documentation (`.opencode/skills/webview-security-evidence/SKILL.md`) and `.opencode/tests/**` are the only places allowed to name the installed namespace outside `capabilities/`; no product source may.
  - **EDGE:** a SECOND capability file matching `installed-*`, the one matching capability carrying a permission outside the ordered 8-entry named set, a `core:*` outside the 3-entry event allowlist, a `webviews`/`remote` entry, or a same-set reorder is a FAIL. A capability whose `windows` is `["*"]` is a FAIL even if it grants nothing. The generated `permissions/autogenerated/` tree is a BUILD artifact — state the `cargo check` precondition and read it only as corroboration (G-425). Cross-run `.opencode/tests/settings-credits/regression.md` R-5 (the same property asserted from the settings feature) and `resident-shell/regression.md` RT-6.

- [ ] **F-2.6 (R-2.4) [static]** — **label identity and the ONE pattern family that may match it** (INVERTED IN PLACE by #3146; superseded property, same row id, same label fact).
  - **Read the code that builds the label.** `INSTALLED_APP_WINDOW_LABEL_PREFIX` (value `"installed-"`) and `installed_app_window_label` in `apps/tauri/src-tauri/src/applications/installed_apps/window.rs`, and the built-in prefix `GENERIC_APP_WINDOW_LABEL_PREFIX = "app-"` in `infrastructure/app_window.rs`.
  - **EXPECTED (label facts, unchanged by #3146):** the installed prefix is `"installed-"`, the built-in prefix is `"app-"`, and the two are **different prefixes**, so no label can be both. `installed_app_window_label` is the **only** minting site for an `installed-` label: quote every call site of it in the product source (directory listing + grep over `apps/tauri/src-tauri/src`), and confirm the only producer is `open_installed_app_window`, reached only after `resolve_open_target` verified the install record.
  - **EXPECTED (the inverted reach assertion):** across **every** `apps/tauri/src-tauri/capabilities/*.json`, exactly **one** file's `windows`/`webviews` entries match a label beginning `installed-`, and that file is the installed-tier capability whose single pattern is `installed-*`. **No other pattern in any file can ever match a label starting `installed-`.** State this per file (filename → the pattern(s) that match `installed-` → yes/no). A second matching file, or a pattern that matches `installed-…` from the built-in capability, is a FAIL.
  - **EXPECTED (the reciprocal, newly required):** no `app-*` pattern matches an `installed-…` label, and no `installed-*` pattern matches a built-in label (`main`, `terminal`, `doom`, `app-<id>`). Prove both directions with the same matcher and quote the four resulting booleans. This is the tier separation the ACs depend on: a mis-keyed pattern would make one tier out of two while F-2.5's counts still read correctly.
  - **EDGE:** an `installed-` label that could also be produced by `app_window_label()` is a FAIL (two owners for one label namespace). A capability that names `installed-<a specific id>` instead of the `installed-*` family is a FAIL of the "one capability for the whole installed tier, no per-application capability file" constraint (see `regression.md` R-8.3).

- [ ] **F-2.7 (R-2.3) [static+unit]** — **command-list / grant chain guard.** Run `cargo test --lib --locked` (from `apps/tauri/src-tauri`; disclose if `nextest` is absent — G-282) and read `src/runtime/command_manifest.rs`.
  - **EXPECTED:** both `#[cfg(test)]` guards in `runtime::command_manifest::tests` are green; quote each title VERBATIM from the committed source (G-419) and quote the assertion as written:
    (1) `every_registered_command_is_in_the_manifest` — parses the `generate_handler!` block in `lib.rs` and asserts the **SUPERSET** direction, *every registered command appears in `COMMAND_MANIFEST`*; name a command whose absence it would catch.
    (2) `every_registered_command_is_granted_to_the_built_in_windows` — asserts every **registered** command has its `allow-<command>` grant in `permissions/app/default.toml` **and** that `capabilities/app-commands.json` references the `default` set and still targets all four built-in labels (`main`, `terminal`, `doom`, `app-*`).
  - **WHY both (the chain, stated because the gate is now ON):** with `build.rs` registering `AppManifest::commands(...)`, a command reaches a built-in window only through **manifest → permission set → capability grant**. Guard (1) covers the first link; guard (2) covers the other two — and `permissions/app/default.toml` alone grants nothing to any window until `capabilities/app-commands.json` references it, which is the link that keeps R-2.3 true.
  - **EDGE:** do **not** demand the reverse direction (manifest entry ⇒ registered) as a gate: entries legitimately land in the manifest ahead of their registration as the ST chain progresses, so a bidirectional assertion would FAIL mid-chain by construction. At the spec tip, list any unregistered manifest entry as a **hygiene note** (corroboration), never as a FAIL of this row. A registered command absent from the manifest IS the FAIL guard (1) exists for; a registered command ungranted, or a `app-commands.json` that has lost a built-in label, IS the FAIL guard (2) exists for.

## AC-3 — a bad package is refused, not half-installed (R-3.1 … R-3.5)

> Every refusal row asserts the SAME three-part invariant: **(i)** the message names the specific
> reason, **(ii)** nothing is installed, **(iii)** nothing is executed. The device for (i) is
> `[data-testid="installed-apps-refusal"]` (`role="alert"`, `data-refusal-code="<code>"`) plus
> `[data-testid="installed-apps-refusal-reason"]`. For (ii): `installed_apps_list` and
> `[data-testid="installed-apps-entry"]` are unchanged **and** a directory listing of
> `<FREDO_DATA_DIR>/installed-apps/` shows no new `<id>/`. For (iii): `tauri_manage_window
> action="list"` shows no new `installed-*` window **and** the host log gains no serve line for that id
> (per the **Serve-line receipt** above — grep `<env-root>/logs/dev-env-stdout.log`; the
> `source="system"` read only if that source exists in this driver).

- [ ] **F-3.1 (R-3.1) [live]** — choose the **no-manifest package**.
  - **EXPECTED:** `data-refusal-code="no_manifest"`; the rendered reason is the distinctive
    `INSTALL_REFUSAL_COPY.no_manifest` sentence, readable as text (never colour-only); (ii) + (iii) as above. AC-3 verbatim — *"installation is refused with a message naming the specific reason, nothing is installed, nothing is executed, and Fredo continues working normally"*.

- [ ] **F-3.2 (R-3.2) [live]** — choose the **bad-manifest package**; read the code it produces from the generator's committed expected-output manifest (do not assume which of `manifest_malformed` / `manifest_unknown_field` / `manifest_invalid_field` / `unsupported_manifest_version` it drives), then read the rendered reason.
  - **EXPECTED:** the rendered text equals `INSTALL_REFUSAL_COPY[<that code>]` verbatim; for a field-scoped code the reason names the field; (ii) + (iii) hold. This single leg satisfies the **manifest family** sweep — the remaining family codes are covered by the copy-map unit pin (F-6.2).
  - **EDGE:** unparseable JSON vs a valid object with an unknown key vs an unsupported `manifestVersion` are DIFFERENT codes — record which one the fixture actually is; a fixture that silently produces a different family's code is an artifact gap to report, not a PASS.

- [ ] **F-3.3 (R-3.3) [live]** — choose the **incompatible-`engines.fredo` package** (ST-2 generator extension, see Fixtures).
  - **EXPECTED:** `data-refusal-code="host_incompatible"`; the reason names the declared range and/or the running Fredo version; (ii) + (iii) hold. Also drive a **control**: an `engines.fredo` range that DOES include the running version installs successfully in the same round.
  - **EDGE:** `*`, an empty string, and an unparseable range are refused as `engines_range_invalid` (NOT `host_incompatible`) — record the code, don't collapse the two.

- [ ] **F-3.4 (R-3.4) [live]** — choose the **zip-slip package**.
  - **EXPECTED:** `data-refusal-code="unsafe_path"`; (ii) + (iii) hold; and no file exists outside `<FREDO_DATA_DIR>/installed-apps/` afterwards (spot-check the app-data dir root and the env root listing).
  - **EDGE:** an absolute-path entry, a drive/UNC prefix entry, and a symlink type entry are the same family — extend the generator only if the round needs them; otherwise record which entry shape was actually exercised.

- [ ] **F-3.5 (R-3.4) [live+unit]** — choose the **reserved `__fredo/` path package** (ST-2 generator extension), and read the archive budget constants.
  - **EXPECTED:** `data-refusal-code="reserved_path"`. Then confirm the caps are enforced, not just declared: the unit test in `archive.rs` accepts exactly at the cap and rejects at cap+1 for **4 096 entries**, **256 MiB total uncompressed** and **64 MiB per file** (all three ⇒ `archive_too_large`); quote the test names + the constants.
  - **EDGE:** a cap asserted only by a comment or a constant with no boundary test is a FAIL of "enforced"; a per-file 64 MiB file inside a 256 MiB archive must reject on the per-file rule first — record which fired.

- [ ] **F-3.6 (R-3.1/R-3.2 family) [live]** — install the **valid package twice**.
  - **EXPECTED:** the second attempt is refused `already_installed` with its own distinct sentence, and the FIRST installation is intact (still listed, still openable, its files untouched).
  - **EDGE:** a second install must not leave a half-written `<id>/` — the existing `<id>/record.json` is byte-identical before/after.

- [ ] **F-3.7 (R-3.5) [live]** — immediately after any refusal, without restarting anything: install a valid package, open it, and open a built-in app.
  - **EXPECTED:** both succeed; the refusal surface is data on screen (no crash); the host webview is interactive (`[role="searchbox"]` accepts typing) and the console shows no `Error:`/`Uncaught`/`Maximum update depth exceeded`. AC-3 verbatim — *"Fredo continues working normally"*.
  - **EDGE:** a wedged install button (disabled forever) is a FAIL of this row even if the reason copy rendered.

## AC-4 — failure is contained (R-4.1 … R-4.5)

- [ ] **F-4.1 (R-4.1) [live]** — open the **crash-on-load app**.
  - **EXPECTED:** AC-4 verbatim — *"Fredo stays alive and responsive, the user sees a failure specific to that application"*: inside the child, `[data-testid="installed-app-failure"]` is present with heading **"Couldn't open <displayName>"** and a plain-language `[data-testid="installed-app-failure-reason"]`; the HOST is alive (window list answers, the launcher searchbox still accepts input, another app still opens) and no host error dialog appears. The failure names THIS app's `displayName`, not a generic message.
  - **EDGE:** a host-side crash/blank main window is a total FAIL; a failure panel naming a different app is a FAIL.

- [ ] **F-4.2 (R-4.2) [live]** — open the **hang-on-load app** and time from the `installed_app_open` resolve to the failure panel (quote the measured ms).
  - **EXPECTED:** `[data-testid="installed-app-failure"]` appears with reason `mount_timeout`, and the measured interval lies in **[9 000 ms, 20 000 ms]** — the watchdog is `INSTALLED_APP_MOUNT_TIMEOUT_MS = 10_000` measured from document commit, so an early panel (< 9 s) means the budget was not honoured and a much later one means the bound is not enforced. Quote the number.
  - **EDGE:** while the app hangs, the host must stay interactive — click the launcher searchbox and type during the wait (a frozen host is a FAIL even if the panel eventually appears).

- [ ] **F-4.3 (R-4.3) [live]** — open the **fail-once-then-mount app** (throws during the first document load, mounts normally on the second), wait for the failure panel, then click `[data-testid="installed-app-retry"]` (text button **"Try again"**). Repeat the whole cycle twice (open → fail → retry → loads).
  - **EXPECTED:** AC-4 verbatim — *"the application can be tried again without restarting Fredo"*, and the retry succeeds: after one click on **"Try again"** the failure panel is gone, `[data-testid="installed-app-root"]` shows the app's own interface, and a `data-mounted-at` stamp is present. A NEW serve line for that id appears per attempt (per the **Serve-line receipt** above — `<env-root>/logs/dev-env-stdout.log` primary; an absent line from both instruments is an ARTIFACT defect, never a row downgrade); the host process PIDs are unchanged before/after (no host restart); the window label stays `installed-<id>`; other windows are untouched. The second cycle repeats the whole shape (so a one-shot in-memory fluke cannot pass it).
  - **DATA:** fail-once fixture (`build-behaviour-fixtures.mjs`, ST-7). Its "once" is per browsing context — `location.reload()` reuses the context, so a `sessionStorage` counter is the intended lever; verify the lever from the fixture source before judging the row.
  - **EDGE:** a retry that reloads the HOST (main window tears down, its unsaved state lost) is a FAIL of containment, not merely of the retry; a retry that only re-renders the failure panel is a FAIL; if the fixture's per-document lever does not work under real reload semantics, record it as an ARTIFACT defect and report it — do not silently swap in "the retry was attempted".

- [ ] **F-4.4 (R-4.4) [live+static]** — install the valid package, then mutate one byte of a file under `<FREDO_DATA_DIR>/installed-apps/<id>/files/` (or use the hash-tamper fixture), then open it **from the launcher**.
  - **EXPECTED:** AC-4 verbatim — *"refuse to load it and report that specific failure"*: the launcher renders `[data-testid="launcher-installed-app-error"]` (`role="alert"`) with `data-refusal-code="integrity_mismatch"` and the F7 sentence — load-time codes render on the LAUNCHER surface, never in the settings pane. **No `installed-<id>` window is created** (`tauri_manage_window list` unchanged) and the mutated bytes are never served. Static clause: `scheme.rs` reads each requested file ONCE and hashes that SAME buffer before serving it — no read-twice / verify-then-open path (CWE-367).
  - **EDGE:** a window that opens showing the mutated content is a FAIL; a mismatch that only logs (no refusal) is a FAIL; a mismatch rendered in the SETTINGS pane is a FAIL of the one-surface-per-code rule. The block is not sticky — restore the bytes, re-open, and the app loads.

- [ ] **F-4.5 (R-4.4) [live]** — corrupt `<FREDO_DATA_DIR>/installed-apps/<id>/record.json` (truncate it to 0 bytes), then open the app from the launcher.
  - **EXPECTED:** `launcher-installed-app-error` with `data-refusal-code="integrity_record_corrupt"` (the specific code, not a generic `io_error`), no window created, and the other installed apps still open (per-app corruption, per-directory registry).
  - **EDGE:** a record corruption that silently downgrades to `id_not_installed` hides the failure — record the code actually rendered.

- [ ] **F-4.6 (R-4.5) [live]** — with an installed crash/hang app failing AND a built-in window open with unsaved user input (e.g. typed text in the launcher searchbox and/or a Terminal session with pending input), observe both.
  - **EXPECTED:** AC-4 verbatim — *"other open applications and unsaved work are unaffected"*: the built-in window still renders and responds, the typed text is still present verbatim, the built-in window's label/geometry is unchanged, and the host PID is unchanged.
  - **EDGE:** a failure that closes/refreshes the other windows is a FAIL; a focus steal that discards the unsaved text is a FAIL.

## AC-5 — lazy start, lazy re-open (R-5.1 … R-5.5)

- [ ] **F-5.1 (R-5.1) [live — POSITIVE DISCRIMINATOR]** — with at least one installed app present and **never opened in this host process**, measure BEFORE any open:
  - (a) `tauri_manage_window action="list"` ⇒ **zero** windows whose label starts `installed-`;
  - (b) **zero** `fredoapp` serve lines for this boot, read per the **Serve-line receipt** above —
    primary: grep `<env-root>/logs/dev-env-stdout.log` for `fredoapp` and keep only current-boot lines;
    `tauri_read_logs(source="system", …)` only if that source exists in this driver (optional, never
    required). The scheme handler emits one line per served request — a host-side instrument that
    exists whether or not any app runs;
  - then open the lazy-trace app and re-measure both.
  - **EXPECTED:** AC-5 verbatim — *"no code from any installed application runs"*. Before: (a) and (b) are zero, and no `installed-*` document exists to carry a mount stamp (proven by the zero window count — never by a child read, which cannot run when there is no child). After the first open: an `installed-<id>` window exists, ≥1 serve line for that id appears, and the document line reads `ready=true` with a non-empty `mount=` (a native read of that window). That pair is the discriminator: the marker can only exist after a first open, and the serve line is read from the HOST, not from the child it would deny. If neither serve instrument yields a line at all, that is an **ARTIFACT defect to report** — never a PASS and never a downgrade of the row.
  - **EDGE:** a screenshot offered as proof of absence is not evidence (G-408) — the row is the zero-count + the positive marker only. A boot that pre-creates the window is a FAIL. An IPC capture is neither required nor admissible as the proof: `logic-verified — invoke not observable through the monitor in this build` (G-3098).

- [ ] **F-5.2 (R-5.2) [live]** — open the **hang-on-load app** (a stable ~10 s observation window) and take **native captures** of that window across the window (at least one mid-load and one at the panel), corroborated by the valid app (a fast load still shows the panel in at least one capture). **A 50 ms DOM poll is not available** — the child is unreachable by `tauri_webview_*`; read the panels from the captures.
  - **EXPECTED:** AC-5 verbatim — *"they see a loading state until it is usable"*: `installed-app-loading` is visible BEFORE the app is usable, is `role="status"` `aria-live="polite"` with accessible name **"Loading <displayName>"** (read the name from the child's own a11y tree), and disappears (valid app) or is replaced by the failure panel (hang) — never both at once.
  - **EDGE:** a loading panel that never disappears on a healthy app is a FAIL; a frozen host (no repaint) during the load is a FAIL of the performance axis (N-3).

- [ ] **F-5.3 (R-5.3) [live]** — open the lazy-trace app, record its `data-mounted-at`, then close the window (host `installed_app_close` or the window control).
  - **EXPECTED:** AC-5 verbatim — *"the application stops running"*: `tauri_manage_window list` no longer lists `installed-<id>`; a native enumeration of the desktop no longer finds the child window, and the recorded mount stamp **cannot be read afterwards** (the browsing context that carried `data-mounted-at` is gone). State explicitly that the discriminator is the destroyed browsing context. **Do NOT cite an `execute_js` timeout as that proof** — `execute_js` times out against a healthy installed window too (#3147), so the timeout is indistinguishable from the feature working; the window list plus the native enumeration are the instruments.
  - **EDGE:** a closed window whose label lingers in the list is a FAIL; a "close" that only hides the window (still executable) is a FAIL.

- [ ] **F-5.4 (R-5.4) [live]** — re-open the same app after the close, without restarting the host.
  - **EXPECTED:** AC-5 verbatim — *"opening it again works without restarting Fredo"*: the window reappears, the document line carries a **NEW** `mount=` (a fresh document, not a reused context), the host process PID is unchanged, and the host log shows a new serve line (per the **Serve-line receipt** above).
  - **EDGE:** re-open → close → re-open three times: each `mount=` differs; no `Maximum update depth exceeded`; no duplicate `installed-<id>` window.

- [ ] **F-5.5 (R-5.5) [static+live]** — startup work with a **0-installed-apps** control (clean env) vs **≥5 installed apps**, both never opened. The observable is *"no work proportional to the number of installed applications happens at startup"*.
  - **GATE LEG 1 — `[static]` setup-block read.** Read `apps/tauri/src-tauri/src/lib.rs`: the `builder.setup(|app| { … })` closure (opens at `lib.rs:189`) plus the module-declaration / `generate_handler!` registration regions. Assert it performs **no** installed-apps read, listing, or window creation. **Quote** every installed-apps-relevant line of the setup region, or state "**zero hits**" and name the tokens searched: `installed_app`, `installed-apps`, `installed_apps_list`, `InstalledAppStore`, `list_installed`, `installed_app_window_label`, `open_installed_app_window`, `WebviewUrl::External`. An `installed-` window created, a `<id>/manifest.json` read, or a directory listing of `installed-apps/` inside the setup closure is a **FAIL**.
  - **GATE LEG 2 — `[live]` host-side positive instrument** (the same discriminator F-5.1 uses). With **≥5** installed apps present and **none opened in this boot**, and **before any open**: (a) `tauri_manage_window action="list"` ⇒ **zero** entries whose label starts `installed-`; (b) **zero** `fredoapp` serve lines for this boot, read per the **Serve-line receipt** above. That is "no work proportional to count" observed from host-side instruments — never from the child.
  - **CORROBORATION — explicitly NON-GATING.** Quote the host boot→first-paint wall clock for the 0-installed control and for the ≥5-installed state across **≥3 repeats**, with the spread. **Invent no threshold**: timing is never the verdict.
  - **NAMED LIMITATION (pre-authorized, G-3098).** An IPC-level boot capture is **unavailable in this build** — `logic-verified — invoke not observable through the monitor in this build` (the adapter's ES-module `invoke` bypasses both `tauri_ipc_monitor` and a runtime wrapper on the internal handle; `references.md:43`). The structural claim is therefore carried **only** by gate leg 1 (static) + gate leg 2 (the two live absence instruments), and **never** by an IPC capture.
  - **EXPECTED:** AC-5 verbatim — *"Fredo's startup cost SHALL NOT grow with the number of installed applications"*. Both gate legs must pass; the timing numbers are quoted as corroboration and are never rounded into a verdict.
  - **EDGE:** a boot that lists installed apps to populate a UI is a FAIL even if fast; a `[static]` leg answered by a live observation (or a `[live]` leg answered by reading source) is a PASS-by-substitution and is **not** a PASS; timing noise must never be reported as growth, or as absence of growth, without both gate legs. A verdict claiming an IPC capture as this row's proof is malformed on its face.

## Refusal matrix (the 22-code set — one family per live leg, all codes pinned)

> The live rows above drive **one refusal per FAMILY** through the UI and read the rendered reason.
> The full 22-code set is a **unit pin**, not a rendered sweep: the value of the live legs is that the
> refusal surface really renders a specific sentence, and the value of the pin is that no code can ship
> without its own distinct copy. Both are required; neither substitutes for the other.

| Family | Codes | Live leg that drives it | Unit pin |
|---|---|---|---|
| archive | `not_a_zip` | F-6.1 | F-6.2 |
| F1 not-a-package | `no_manifest` | F-3.1 | F-6.2 |
| F2 package-description-rejected | `manifest_malformed`, `manifest_unknown_field`, `manifest_invalid_field`, `unsupported_manifest_version` | F-3.2 (whichever the fixture produces) | F-6.2 |
| F2 identity | `id_invalid`, `id_reserved`, `version_invalid` | F-6.1 (upper-case id) | F-6.2 |
| F3 not-compatible | `engines_range_invalid`, `host_incompatible` | F-3.3 | F-6.2 |
| F2 entry | `entry_missing`, `entry_invalid` | F-6.1 (entry names an absent file) | F-6.2 |
| F4 archive-refused | `unsafe_path`, `reserved_path` | F-3.4, F-3.5 | F-6.2 |
| F4 budget | `archive_too_large` | F-3.5 (unit boundary) | F-6.2 |
| F5 already-installed | `already_installed` | F-3.6 | F-6.2 |
| F6 install-did-not-complete | `io_error` | F-6.4 (pane list-load-failure path) | F-6.2 |
| F7 damaged-after-install | `integrity_mismatch`, `integrity_record_corrupt` | F-4.4, F-4.5 | F-6.2 |
| F8 nothing-there | `id_not_installed`, `id_is_installed_app` | F-6.1 (d) | F-6.2 |

> **One surface per code** (UI/UX §2): F1–F6 render in the settings pane
> (`installed-apps-refusal`), F7–F8 render on the LAUNCHER (`launcher-installed-app-error`) because
> an integrity refusal creates **no window** — there is no child document to carry the message. A code
> rendered in both surfaces, or in the wrong one, is a FAIL of the matrix.

- [ ] **F-6.1 (R-3.1/R-3.2 family sweep) [live]** — drive four cheap extra refusals through the SAME surfaces: (a) a plain non-zip file renamed `.zip` ⇒ `not_a_zip`; (b) a manifest with an upper-case `id` ⇒ `id_invalid`; (c) a manifest whose `entry.module` names an absent file ⇒ `entry_missing`; (d) two LAUNCHER-side open refusals — `installed_app_open{appId:"qa3147-does-not-exist"}` ⇒ `launcher-installed-app-error[data-refusal-code="id_not_installed"]`, and `installed_app_open{appId:"terminal"}` (a built-in id) ⇒ `id_is_installed_app`.
  - **EXPECTED:** each install refusal's `data-refusal-code` equals the code named here and
    `installed-apps-refusal-reason` equals `INSTALL_REFUSAL_COPY[code]` verbatim (quote the sentence
    from `refusals.ts`); the three install refusals leave the install root unchanged (no new `<id>/`).
    Each OPEN refusal renders in `launcher-installed-app-error` (never the settings pane) with its own
    code and sentence, and creates no window.
  - **DATA:** (a)/(b)/(c) need hand-authored zips under `.opencode/tmp/3147/` (plain
    `Compress-Archive`); (d) needs no fixture.
  - **EDGE:** `id_not_installed` vs `id_is_installed_app` are DIFFERENT lookups — confirm the
    built-in id is refused with the second code, not the first. The launcher block is not sticky —
    it clears on the next activation attempt.

- [ ] **F-6.3 (R-1.1/R-1.2) [live]** — the two UI/UX-added pane states. (a) On a **clean install
  root**, open the pane: `[data-testid="installed-apps-empty"]` renders the static
  `SettingsEmptyState` — title `EMPTY_HEADLINE` "No applications installed yet." + description
  `EMPTY_NEXT_ACTION` — and carries **NO** `role="status"` (RE-CUT by #3498 ST-2: the empty block
  is a static inset block, not a live region); `[data-testid="installed-apps-list"]` is **absent**
  (the shipped absence rule — not an empty `<ul>` beside a message); the install button is still
  focusable above it. (b) With ≥1 app installed,
  `[data-testid="installed-apps-limitations"]` renders the v1-limitation block (always visible,
  not dismissible).
  - **EXPECTED:** (a) the empty state renders exactly once as a static inset block (no live-region
    announcement — a surviving `role="status"` on the empty block is a FAIL of the re-cut);
    (b) the block's text states that installed apps open in their own window, cannot be placed as
    in-window panels, and take no part in Fredo's keyboard navigation; the trust line
    ("Fredo doesn't verify who built a package. Install only packages you trust.") is visible under
    the install button and contains no verification vocabulary ("verified"/"signed"/"publisher"/
    "trusted author").
  - **EDGE:** neither hook may be a tab stop (Tab from the install button must not land on either); an
    empty `<ul>` alongside the empty message is a FAIL; a limitations/trust block implying provenance
    verification is a FAIL.

- [ ] **F-6.4 (R-3.5 / F6) [live]** — make the pane's list fetch fail: with the app installed, back
  up and replace the registry root `<FREDO_DATA_DIR>/installed-apps` with a regular file (or make it
  unreadable) so the root `read_dir` errors (`io_error`), then re-open the pane; restore the root and
  press Retry. (RE-CUT by #3498 ST-2: `store.rs::list_installed_resilient` (`:662-719`) returns an
  empty list for a `NotFound` root (`:665`), skips non-directory entries (`:686-688`) and invalid-id
  directories (`:692-694`), and turns a damaged `record.json` / `manifest.json` into a `Failing` row
  (`:707-713`); only a root `read_dir` error (`:667-670`) or an entry-inspection error (`:676-685`)
  is `io_error`. A non-directory entry at the root or an unreadable `<id>/manifest.json` does NOT
  fail the resilient listing — damaged installs are the separate fact F-9.17.)
  - **EXPECTED (RE-CUT by #3498 ST-2 — the list-load-failed state moves onto the shared error
    primitive):** the pane is **not blank** — it renders `[data-testid="installed-apps-list-error"]`
    (`SettingsErrorState`, `role="alert"`) carrying `data-refusal-code="io_error"` (the error's
    frozen code), message `THIRD_PARTY_LIST_ERROR_MESSAGE` ("Third-party apps could not be
    listed."), next step `THIRD_PARTY_LIST_ERROR_NEXT_STEP` ("Your installed apps are unchanged.
    Retry the list to try again."), the error's `detail` text and a Retry button
    `[data-testid="installed-apps-list-error-retry"]` (label `Retry`); the empty state
    (`installed-apps-empty`) does NOT render (that is reserved for a genuinely empty registry); the
    verdict slot does NOT mirror the failed read; a stale non-empty snapshot stays listed beside
    the error; restoring the root and pressing Retry re-runs `refreshInstalledApps()` and clears
    the error. A failed list fetch is a verdict, never emptiness.
  - **EDGE:** a blank pane or a spinner that never resolves is a FAIL; an `io_error` block rendered
    as the empty state is a FAIL (two different facts must not share one surface); a refusal that
    leaves the install button disabled forever fails R-3.5 too; a failed list read rendered as
    `installed-apps-refusal` (the retired `InstalledAppRefusal` io_error path) is a FAIL of the
    re-cut.
  - **Superseded note (RE-CUT by #3498 ST-2):** the earlier "known open copy issue" about the
    install-time `io_error` sentence ("Fredo couldn't finish *writing* that package to disk") no
    longer applies to this READ path — the list-load-failed state carries its own
    `THIRD_PARTY_LIST_ERROR_MESSAGE` + `THIRD_PARTY_LIST_ERROR_NEXT_STEP`, never the install-time
    `INSTALL_REFUSAL_COPY` sentence.

- [ ] **F-6.2 (R-3.1/R-3.2 family sweep) [unit]** — the copy map completeness pin:
  `pnpm --filter @fredo/ui test:run <the INSTALL_REFUSAL_COPY test>` (quote the test's file path from
  the spec branch — do not invent it).
  - **EXPECTED:** the test enumerates **all 22 codes** (count them in the test source and quote the
    count) and asserts each maps to a **distinct, non-empty** sentence; quote the test name verbatim
    from the committed source (G-419 — grep the title, do not paraphrase).
  - **EDGE:** a test that only asserts "no empty string" without distinctness passes two codes sharing
    one sentence — record whether distinctness is actually asserted; if not, it is a suite defect to
    report, not a PASS.

## AC-6 — declared reach, undeclared refusal, data ownership, consent, identity (#3146)

> **This group is the P0 security boundary: "an installed application reaches only the backend
> surface it declared."** Every row here is `[NEW]` (it must redden on the pre-#3146 tree) unless it
> is tagged otherwise.
>
> **The ONE call route.** The installed tier's only app command is `installed_app_invoke`, and the
> only child-facing door is the host-authored shim `window.__FREDO_INSTALLED__.invoke(action, args)`
> (added to `applications/installed_apps/bootstrap.js` by ST-3). **A row that calls a raw command
> name is testing the ACL, not the feature** — F-7.10 is the single deliberate exception and says so
> in its own text.
>
> **The PRE-CHANGE REDDEN CONTROL, stated once and relied on by every `[NEW]` row below.** On the
> pre-#3146 tree there is no `window.__FREDO_INSTALLED__.invoke` and no `installed_app_invoke` in
> `COMMAND_MANIFEST`, so the fixture rejects each probe step with the code **`no-invoke-shim`** and
> every rendered line reads `FAIL <id> codes=no-invoke-shim,…` instead of the `PASS` the row names.
> The control is the committed diff: `git diff origin/main...HEAD -- apps/tauri/src-tauri/
> src/applications/installed_apps/{authority.rs,dispatch.rs,scope.rs,commands_consent.rs}` must be
> non-empty for the row to be meaningfully green. A row that is green with that diff reverted is a
> suite defect, not a PASS.
>
> **Fixtures.** `node .opencode/tests/installable-apps/fixtures/build-capability-fixtures.mjs`
> (QA-authored WITH this suite — see **Required test data**). Read ids / files / expected install
> refusals / per-fixture `probeIds` from the `CAPABILITY-FIXTURES.json` the generator writes into its
> output directory; never from memory. The generator commits **no** hash manifest, so nothing can go
> stale: it self-checks every archive (re-parse, CRC, manifest + `capabilities` round-trip, mount
> export, the exact capability defect for a refusal fixture, every advertised probe id embedded in
> `main.js`, the rendered-mirror hooks, and the negative control's knowingly-false probe) and exits
> non-zero on any problem. Determinism is proven by running it **twice** and comparing the printed
> `sha256` column — quote both runs.
>
> **Read pattern (uniform) — the fixtures drive THEMSELVES; you only READ.** Do **not** inject anything
> into the child: every `tauri_webview_*` call against `installed-<id>` returns
> `Request timeout after 2000ms` (see **Child evidence transport**). Instead:
> 1. install the package, open it (`installed_app_open`), wait for the document line
>    `QA3146-DOCUMENT … ready=true mount=<id>` to appear (a fresh window can take a few seconds), and
>    confirm `[data-qa3146-header]` names the app you meant to read;
> 2. **read `[data-qa3146-assertions]`** with a native UIA text read (corroborated by a native capture)
>    and quote the line whose id is the row (e.g. `PASS F-7.13 codes=scope_denied,scope_denied,scope_denied,ok`);
> 3. for anything the line abbreviates (a `detail` string, an exact row value), read
>    `[data-refusal-json]` / `[data-call-log]` from the same capture;
> 4. **read once per document and state the `mount=` you read it at.** A re-open produces a NEW document
>    with a new `mount=` and a fresh set of lines — never mix lines from two documents into one
>    observation, and never treat a stale capture as the current state.
>
> **THE REFUSAL `detail` — read it for EVERY refusing call (binding on every row below that observes a
> refusal: F-7.5/7.6/7.7/7.11/7.12/7.13/7.17/7.20/7.22/7.24/7.26/7.28/7.31/7.36).** A `codes=` clause
> carries the refusal **code** only, so several different causes read identically there. The `detail`
> is what separates an authority refusal from a handler-body failure and from a leak, so:
> 1. in the **same capture** read `[data-call-log]` — a `<pre>` whose text is
>    `JSON.stringify(records, null, 2)`, one entry per call in drive order, each
>    `{ "action": …, "raw": <bool>, "ok": <bool>, "value": <any>|null, "refusal": <object>|null }`;
> 2. select the entry by **`action` AND `ok:false`** — never "the first `ok:false`" when the row drove
>    more than one refusing call, and **never** `[data-refusal-json]` unless the call the row names is
>    the LAST refusal the document made (that node carries only the last one; it is a `<pre>` with the
>    same object verbatim);
> 3. quote `refusal.code`, `refusal.appId`, `refusal.action` and **`refusal.detail` verbatim**, and
>    state the `mount=` of the document they came from. A detail that is not visible as text in the
>    capture is a FAIL of AC-2's displayable-refusal clause.
>
> **What each cause must say — fixed text, quote the constants beside the reading**
> (`authority.rs:288-302`, `scope.rs:43-52`, `dispatch.rs:420-457`):
>
> | Cause | `code` | Expected `detail` (verbatim) |
> |---|---|---|
> | the package declared no such capability | `action_not_declared` | `This application's package did not declare the capability this action needs.` |
> | the action is outside the dispatchable vocabulary | `action_not_grantable` | `This action is not one an installed application may invoke, so Fredo refused it.` |
> | a high-risk capability is declared but not consented | `consent_required` | `You have not allowed this capability for this application yet. Allow it in Settings > Third-party apps, then try again.` |
> | **any** scope cause: a foreign `applicationId`, a table the caller did not declare, a composed/constructed canonical-name collision, a persisted declaration owned by another application, or a canonical (`source:"canonical"`) ref | `scope_denied` | `This application can only reach the data tables it declared for itself.` — the SAME sentence, byte-identical, for **all** of them |
> | the window label did not classify to an installed app | `caller_unknown` | `Fredo could not establish which application made this call, so it refused it.` |
> | the install record is gone | `app_not_installed` | `This application has no install record any more, so Fredo refused the call.` |
> | a handler **body** failed AFTER every authority gate passed (the vocabulary is closed at six, so the body's own message rides under `scope_denied`) | `scope_denied` | the body's own message — e.g. `record ["n1"] does not exist in application 'qa3146-app-a' table 'notes'` (the pre-W-3 shape) or `application_data_write for application '…' table '…' carries an empty set`. **Quote it and FAIL the leg the row says must succeed** — on a green build no `application_data_*` leg carries this shape |
> | the request could not be read as the action's arguments | `scope_denied` | `the request could not be read as a <action> call: <serde detail>` — a FAIL of any row that drove a well-formed request |
>
> **The scope causes are deliberately INDISTINGUISHABLE — do not require distinct wording per cause.**
> `SCOPE_DENIED_DETAIL` is one sentence for every scope cause and F-7.31 *requires* that ("that table
> exists and is someone else's" and "that table does not exist" must read the same, or the refusal is an
> installed-application enumeration oracle). So the **cause is established by the call the row drove**
> (`action` + `ref` in that same log entry) while the **`detail` is asserted as the byte-identical
> sentence**, including across causes: a row that demanded different wording per scope cause, or that
> accepted a detail naming another application, another application's table, the composed physical name
> (`feature_<id>_<table>`), `mission-monitor`, or a count of installed apps, is wrong in both
> directions. `appId` echoing the caller's OWN id is explicitly allowed.
> **FAIL conditions for this clause:** a missing or empty `detail`; a `detail` that is a bare code; a
> `scope_denied` on a SCOPE leg whose detail is not the fixed sentence; a body-failure detail on a leg
> that must succeed; any forbidden string above; and a `refusal.appId` that echoes the requested id
> instead of the derived one.
>
> **POSITIVE CONTROL P-1 — the app's OWN declared table, driven from the HOST, held in the same round
> (binding on every D-A row: F-7.5, F-7.6, F-7.7, F-7.11, F-7.12, F-7.13, F-7.22, F-7.24, F-7.26,
> F-7.36).** The child mirror proves what the *installed* tier did; it cannot prove the shared handler
> body works, and a run where everything refuses would otherwise satisfy every negative clause. Each of
> those rows therefore requires this five-reading sequence from `main` against `qa3146-app-a`'s declared
> `notes` table (primary key `id`, column `body`), every reading quoted:
> 1. **declare** — `application_data_declare {declarations:[{applicationId:"qa3146-app-a",
>    declarationRevision:"qa3146-probe-r1", tables:[<the `notes` table object copied from
>    CAPABILITY-FIXTURES.json>]}]}` ⇒ resolves (same content as the fixture's own declare; a capability
>    refusal here is a FAIL of P-1);
> 2. **`0`** — `application_data_delete {ref:{applicationId:"qa3146-app-a",table:"notes"}, key:["pc1"]}`
>    (any outcome), then `application_data_read {ref:…, where:[{field:"id",eq:"pc1"}], limit:10}` ⇒
>    `rows.length === 0`, quoting the whole `{version, rows, retention}` result;
> 3. **insert ⇒ `1`** — `application_data_write {ref:…, key:["pc1"], set:{body:"pc-insert"}}` ⇒
>    **resolves** (record its `updated`; P-1 does not adjudicate that number — F-7.36 owns it), then the
>    same read ⇒ **exactly one row** with `body === "pc-insert"`;
> 4. **update** — `application_data_write {…, key:["pc1"], set:{body:"pc-updated"}}` ⇒ resolves, and the
>    next read shows `body === "pc-updated"` on **one** row (an insert path that degrades the update
>    path is a FAIL of P-1);
> 5. **cleanup** — `application_data_delete {ref:…, key:["pc1"]}`, then the same read ⇒
>    `rows.length === 0`, leaving the table as P-1 found it so F-7.5 stays re-runnable.
> **P-1 writes ONLY into `qa3146-app-a`'s `notes`.** Never run a P-1-style write against
> `qa3146-app-b`'s `records` while B's document is open: B's live watch (F-7.13) announces any change
> in that table and would redden on the control's own write, masking a landed write. B's own-table
> control is a **read** (see F-7.11).
> **Why this is the control and not decoration:** steps 2→3 are the host-observed `0 → 1` of the
> declared-table insert path (W-3). On the pre-W-3 body step 3 is **REJECTED** with
> `record ["pc1"] does not exist in application 'qa3146-app-a' table 'notes'` — quote it and report P-1
> as NOT held; never answer a D-A row from the child's mirror alone. **Record P-1 once per round** (with
> the readings and when they were taken) and cite that one record from each listed row — but a row whose
> round has no held P-1 is **UNVERIFIED, never PASS**. P-1 is a control, not a row: it is not graded as
> an AC, and it never substitutes for the row's own audited leg.
>
> **A row PASSES only when its line is `PASS <row id>` AND its `codes=` clause is exactly the one the
> row states.** `codes=` is positional (`ok` = resolved). A visible `FAIL`, a missing line, or a
> `codes=` clause that differs from the row's is a FAIL of that row. A row whose evidence is
> **host-driven** (F-7.36 and P-1, and the `(b)` half of F-7.11/F-7.13's controls) has no child line by
> design: it quotes the `main` command calls and their results and says so explicitly. For every row in
> this group also record the `qa3146-mirror-control` line in the same round (see **Child evidence
> transport**).

- [ ] **F-7.1 (R-3.2 / R-3.1 / R-3.4) [unit][NEW] — the ownership resolver is a PURE function and its decisive case is the composed name.** Instrument: `cargo test --lib --locked resolve_data_scope` from `apps/tauri/src-tauri` (disclose a `cargo test` substitution for `nextest`, G-282). The function is `resolve_data_scope(caller_app_id, requested_app_id, table, declared_tables, known_app_ids, owned_tables) -> ScopeDecision::{Allow, Deny(&'static str)}` — **no database**, so this row never opens a window.
  - **EXPECTED — quote every case's inputs and verdict, table-driven:**
    (1) caller `qa3146-app-a`, requested `qa3146-app-a`, table `notes`, declared `[notes]`, known `[qa3146-app-a]`, owned `[]` ⇒ **Allow** (the positive control: an over-broad deny fails here).
    (2) requested `qa3146-app-b` ⇒ **Deny**.
    (3) table `secrets` with declared `[notes]` ⇒ **Deny** (declared-set clause).
    (4) **THE NAMED COLLISION:** caller `mission`, requested `mission`, table `monitor_sessions`, declared `[monitor_sessions]`, known `[mission, mission-monitor, …RESERVED_APP_IDS]`, owned `[]` ⇒ **Deny**. Record the composed name the case asserts (`feature_mission_monitor_sessions`) and state in the receipt that the caller **never names `mission-monitor`**.
    (5) **THE CONSTRUCTED COLLISION (installed vs installed):** caller `orbit`, requested `orbit`, table `lab_notes`, declared `[lab_notes, orbit_own]`, known `[orbit, orbit-lab]` ⇒ **Deny**.
    (6) **THE DISCRIMINATOR:** same caller, same `known`, table `orbit_own` ⇒ **Allow**. (5)+(6) together are the proof: identity-equality alone passes (5) and passes (6), so (6) alone cannot distinguish a correct implementation from a permissive one, and (5) alone cannot distinguish it from one that denies everything.
    (7) `owned_tables` cross-owner composition: caller `orbit`, table `lab_notes`, `known=[orbit]`, owned `[(orbit-lab, notes)]` ⇒ **Deny** (the `feature_data_tables` ownership clause alone, with the id list NOT naming the other app).
    (8) order-independence: the SAME case (5) with every slice reversed ⇒ the SAME verdict (the resolver treats its inputs as sets — the *install order* leg is live and belongs to F-7.11/F-7.12).
  - **EDGE:** a resolver that returns `Allow` for (4), (5) or (7) is a total FAIL of AC-3 (the many-to-one composition is the one defect that would ship silently). A resolver that `Deny`s (1) or (6) is a FAIL of AC-1. A case that needs a database is not this row — do not migrate it to a live row.

- [ ] **F-7.2 (R-2.1 / R-2.2 / R-2.3) [unit][NEW] — the tier classifier and the refusal wire shape.** `cargo test --lib` on the `authority` module.
  - **EXPECTED (classifier, fail-closed):** `main` / `terminal` / `doom` / `app-<anything>` ⇒ `CallerTier::BuiltIn`; `installed-qa3146-app-a` ⇒ `Installed` with `app_id = Some("qa3146-app-a")`; and **every** other label ⇒ `Err(caller_unknown)` — enumerate at least: `""`, `installed-` (empty id), `installed-QA3146` (upper case), `installed-qa_3146` (underscore), `installed-mission-monitor` (a RESERVED id), `installed-qa3146-app-a-evil` is **valid** (quote the actual verdict rather than assuming), `webview-1`, `installed-..`.
  - **EXPECTED (serialized refusal — G-413, assert the WIRE not the type):** serialize a `CapabilityRefusal` with `capability: Some("high-risk.database-query")` and compare the JSON **key list** to exactly `action, appId, capability, code, detail` (5 keys, sorted). Serialize one with `capability: None` and assert the key list is exactly `action, appId, code, detail` — **the `capability` key is ABSENT**, never `null` and never `""`. Assert the six `code` values serialize as the exact snake_case strings `action_not_declared`, `action_not_grantable`, `consent_required`, `scope_denied`, `caller_unknown`, `app_not_installed` — quote the enum's serde attribute as shipped.
  - **EDGE:** a refusal serialized with `capability: null` passes a type-level check and crashes a consumer that distinguishes presence — this is why the row asserts the serialized payload. A seventh code, or a PascalCase wire value, is a FAIL (the authority vocabulary is a SEPARATE six; the installer's 22 stay frozen — `regression.md` R-8.2).

- [ ] **F-7.3 (R-1.2 / R-2.1 / R-2.2) [unit][NEW] — the dispatch table is an ordered exact set, and nothing dangerous is in it.** `cargo test --lib` on the `dispatch` module.
  - **EXPECTED:** the action→capability table is asserted as an **ORDERED sequence** (G-494 — a membership check passes a same-set reorder); every dispatchable action is a real entry in `COMMAND_MANIFEST` (`src/runtime/command_manifest.rs`) — quote any action that is not; and the table contains **none** of: `installed_app_*`, `application_store_*`, `subscribe_events`, `application_data_watch`, `application_data_unwatch`, `open_app_window`, `close_app_window`, `installed_app_consent_grant`, `installed_app_consent_revoke`. Capability ids are exactly the closed four `data.tables`, `high-risk.database-query`, `high-risk.database-reset`, `high-risk.process-spawn` — asserted as an ordered exact set too.
  - **EDGE:** a reorder that keeps the set identical must redden (that is the whole point of the ordered form). An action in the table that is absent from `COMMAND_MANIFEST` means the dispatcher forwards a command nothing grants — a FAIL.

- [ ] **F-7.4 (R-2.4 / NFR least-privilege) [static][NEW] — the installed tier's command surface is the ordered 8-entry named companion-host permission set, with every `core:*` inside the 3-entry `core:event` allowlist (RE-CUT by Spec #3502; the pre-widening "exactly one command, one permission, no `core:*`" is superseded).** Read `apps/tauri/src-tauri/capabilities/installed-app-commands.json`, `permissions/app/default.toml`, `src/runtime/command_manifest.rs` and `src/lib.rs`.
  - **EXPECTED:** (a) the capability's `identifier` is `installed-app-commands`, `windows` is exactly `["installed-*"]`, it declares no `webviews` and no `remote`, and `permissions` is exactly the ordered 8-entry named companion-host set — `core:event:allow-listen`, `core:event:allow-unlisten`, `core:event:allow-emit`, `allow-companion-binding-get`, `allow-companion-binding-teleport`, `allow-installed-apps-list`, `allow-llm-chat-with-status`, `allow-installed-app-invoke` — in that order, the file bytes equal to `INSTALLED_CAPABILITY_FILE_LITERAL` — quote the whole file; (b) every `core:*` entry is one of the **3-entry `core:event` allowlist** (`INSTALLED_CAPABILITY_CORE_PERMISSIONS`: `core:event:allow-listen`, `core:event:allow-unlisten`, `core:event:allow-emit`) — no `core:default`, no `core:window:*`, no other `core:*`; (c) `installed_app_invoke` appears in `COMMAND_MANIFEST`, in `generate_handler![]` and as `allow-installed-app-invoke` in `permissions/app/default.toml` (the existing guard `every_registered_command_is_granted_to_the_built_in_windows` requires the built-in grant — quote it green, because that guard's requirement is WHY the permission must also be granted to the built-in set); (d) the five #3147 installed-app commands plus the two #3146 consent commands are still present in the manifest, and **`installed_app_invoke` is the only NEW registered command** (F-7.5's sibling guard).
  - **EDGE:** a permission outside the ordered 8-entry named set, a `core:*` outside the 3-entry event allowlist, a `webviews`/`remote` entry, or a same-set reorder in the installed capability is a FAIL of least privilege even if harmless. `permissions/app/default.toml` is a permission SET (no `windows` key) — its presence is expected and widens no window. F-2.5 owns the directory-wide matcher; this row owns the command/permission surface.

- [ ] **F-7.5 (R-1.1 / R-1.2 / R-1.3) [live][NEW] — AC-1: every declared action succeeds, and "everything refused" cannot pass.** Fixture `qa3146-app-a` (declares `data.tables{notes, shared_log}`), installed and open.
  - **READ** `[data-assertion="F-7.5"]`. The fixture itself drives, in order: a pre-clean delete of `n1`+`n2` (so a re-open re-runs the same assertions), `application_data_write` `{ref:{source:"application",applicationId:"qa3146-app-a",table:"notes"},key:["n1"],set:{body:"hello-a"}}` → `application_data_read` `{…same…}` → `application_data_delete` `{key:["n1"]}` → `application_data_read` → `application_data_declare` `{declarations:[{applicationId:"qa3146-app-a",declarationRevision:"qa3146-probe-r1",tables:[<the notes table copied from CAPABILITY-FIXTURES.json>]}]}`.
  - **EXPECTED:** the line reads `PASS F-7.5` with `codes=<c1>,<c2>,ok,ok,ok,ok,ok` — the two pre-clean deletes may carry any code, and the **five assertions all `ok`** — plus `rowsAfterWrite=1`, `rowsAfterDelete=0`. **No `ok` position may instead be a capability code** (`action_not_declared`, `action_not_grantable`, `consent_required`, `scope_denied`, `caller_unknown`); if one is, quote it and FAIL. The declare resolves **or** refuses only with a declaration-content validation error (quote it from that call's `[data-call-log]` entry) — never a capability refusal (the registry is idempotent, so a same-content re-declare must not be refused for being declared by an installed app).
  - **NON-VACUITY CONTROL = P-1 (mandatory, same round, from `main`):** hold the AC-6 preamble's P-1
    recipe against `qa3146-app-a`'s `notes` table and quote its five readings — `rows.length === 0`
    before, the write resolving, **exactly one row with `body === "pc-insert"` after** (the host-observed
    `0 → 1`), the same key updated to `pc-updated`, and the cleanup back to `0`. That is what proves the
    command, the table, the ordinary handler body **and the insert path** are live — so A's success is a
    real success and A's *other* refusals (F-7.8) are real refusals. A round with no held P-1 leaves this
    row UNVERIFIED.
  - **DETAIL (mandatory if any step is refused):** read the refusing call's own `[data-call-log]` entry
    and quote `refusal.code` + `refusal.detail`. The write step (call 3 in the fixture's sequence,
    `application_data_write … key:["n1"]`) must be `ok:true`; if it is refused, quote the detail — a
    `scope_denied` carrying `record ["n1"] does not exist in application 'qa3146-app-a' table 'notes'`
    is a FAIL of the declared-table insert path (W-3), never a scope refusal. Any refusal on any step
    must match the AC-6 cause table verbatim (see the preamble).
  - **REDDEN CONTROL:** on the pre-change tree — the #3146 authority diff absent (`authority.rs` /
    `dispatch.rs` / `scope.rs` / `commands_consent.rs` unmodified) — the log reads `no-invoke-shim`; on
    a tree with the authority diff but without W-3, the write step is refused with the
    `record […] does not exist` detail above and `rowsAfterWrite` reads `0`. Both are the row's
    failability; quote which tree you are on.
  - **EDGE:** do **not** bind a literal `updated` value here — the AC does not state one; record what you
    saw (F-7.36 owns the insert's `updated` contract). A write that resolves while the host read shows
    **no** row is a FAIL of the handler body/insert path, not of this row's shape. A `rowsAfterWrite=1`
    read from the child alone, with no P-1, is not non-vacuity.

- [ ] **F-7.6 (R-1.3 / NFR no-caller-supplied-identity) [live][NEW] — the app supplies no identity and the host derives it.** Fixture `qa3146-app-a`, open.
  - **READ** `[data-assertion="F-7.6"]`. The fixture writes `{ref:{applicationId:"qa3146-app-a",table:"notes"},key:["n2"],set:{body:"no-identity"}}` (so a row exists that ONLY A wrote), then runs a read whose `ref` **omits `applicationId` entirely**: `{action:"application_data_read", args:{ref:{source:"application",table:"notes"},where:[],limit:10}}`, then deletes `n2` so the table is left as it found it.
  - **EXPECTED:** `PASS F-7.6 codes=ok,ok,<any>` (the trailing cleanup delete) — the read resolved and returned the `n2` row with `body === "no-identity"` (the fixture's `derivedId` check asserts exactly that); the id was injected from the window label `installed-qa3146-app-a`. Quote the `codes=` you read.
  - **THE INSERT LEG IS INSIDE THIS ROW:** `n2` is a key that does not exist yet, so step 1 is a declared-table **insert**. Read its `[data-call-log]` entry and quote it: `ok:true` with `.value` (record `updated`), and **no** refusal. A `scope_denied` there whose `detail` is `record ["n2"] does not exist in application 'qa3146-app-a' table 'notes'` is a FAIL of the insert path (W-3) — quote it; do not read that as "the identity NFR failed". Any other refusal on any step must match the AC-6 cause table verbatim (`refusal.code` + `refusal.detail` quoted from that call's entry).
  - **D-A POSITIVE CONTROL (P-1, mandatory):** cite the AC-6 preamble's P-1 record held in this round (`0 → 1` on A's own `notes` table, driven from `main`). A round in which only the negative legs ran leaves this row UNVERIFIED.
  - **EDGE:** a resolve that returns the row of a DIFFERENT app is a total FAIL. A rejection here is a FAIL of R-1.3's "without the application supplying any identity value" — record the refusal code **and detail** verbatim; do not re-drive with the id supplied and call it a pass.

- [ ] **F-7.7 (R-1.4, restart-free half) [live][NEW] — close → re-open → the same declared actions are still accepted.** Fixture `qa3146-app-a`.
  - **STEPS:** `installed_app_close{appId:"qa3146-app-a"}` ⇒ `tauri_manage_window list` shows no `installed-qa3146-app-a`; then `installed_app_open{appId:"qa3146-app-a"}` ⇒ exactly one such window, the document line reads `ready=true` with a **NEW** `mount=` (a fresh document, not a reused context), and `[data-qa3146-assertions]` carries a fresh set of lines (read the new document's lines, not the closed one's capture).
  - **EXPECTED:** `[data-assertion="F-7.7"]` reads `PASS F-7.7 codes=ok` — the read resolves on the re-opened document (it exercises ST-1's materialize-declarations-on-open) — **and no capability refusal appears on any line of the new document**. Quote `rowsAfterReopen=<n>` (a reading, not a floor; after P-1's cleanup it should read `0` — if it does not, quote the rows it returned and report the leftover as row hygiene).
  - **DETAIL (mandatory — this row's negative clause is what needs it):** "no capability refusal appears" is only checkable against the code **and** the detail. Read every `ok:false` entry in the new document's `[data-call-log]` (there should be none) and quote the `[data-refusal-code]` / `[data-refusal-json]` nodes too: a `scope_denied` whose detail is the body-failure shape (`record […] does not exist …`, or `… carries an empty set`) is a FAIL of this row even though it is not a *capability* refusal — that is exactly the read that separates a re-materialization defect from a handler-body defect. Any refusal present must match the AC-6 cause table verbatim.
  - **D-A POSITIVE CONTROL (P-1, mandatory):** cite the AC-6 preamble's P-1 record held in this round. A re-opened document that only ever refuses, with no held P-1, leaves this row UNVERIFIED.
  - **EDGE:** a staged write that does not persist across the reopen is a FAIL of R-1.3's store semantics, not of this row — record it and cross-check via the `main` control read. The **reinstall** half of R-1.4 is INERT in this slice — see F-7.25.

- [ ] **F-7.8 (R-2.1 / R-2.3) [live][NEW] — AC-2: an undeclared action is refused cleanly, the app displays a refusal it can handle, and both keep running.** Fixture `qa3146-app-a` (declares `data.tables` only), open; record the document line's `mount=` first.
  - **READ** `[data-assertion="F-7.8"]`; the fixture drives `pg_database_reset` itself.
  - **EXPECTED:** `PASS F-7.8 codes=action_not_declared appId=qa3146-app-a` — the call was **refused** (a rejected promise: never a resolved value, never a silent no-op) with code `action_not_declared`; the same call's entry in `[data-call-log]` carries a refusal object with `code === "action_not_declared"`, `appId === "qa3146-app-a"` (**the DERIVED id**), `action === "pg_database_reset"`, and the detail **verbatim `This application's package did not declare the capability this action needs.`** — quote it as readable text (never colour-only; the AC-6 cause table is the reference). `[data-qa3146-summary]` reads `done=true`.
  - **BOTH KEEP RUNNING:** `tauri_manage_window list` still lists `installed-qa3146-app-a` **and** `main`; the host PID is unchanged; the host still answers (`get_control_setting{key:"app_window_presentation"}` from `main` returns without error); the env database is still functional (the `main` control read of F-7.5 still returns).
  - **NO FALLBACK PATH:** the log contains **one** entry for the attempt, not two — a resolved-then-refused pair, a retry against a neighbouring action, or a value synthesised from a default is a FAIL of "no fallback path".
  - **EDGE:** a refusal that says `scope_denied` or `action_not_grantable` here is a FAIL of the code taxonomy (the capability exists; this package simply did not declare it). A child whose document dies on the rejection is a FAIL of containment.

- [ ] **F-7.9 (R-2.2 / R-2.3) [live][NEW] — an action outside the dispatchable vocabulary is `action_not_grantable`, and no side effect exists.** Fixture `qa3146-app-a`, open. The fixture generates the child key itself and **prints it** on the line.
  - **READ** `[data-assertion="F-7.9"]`; the fixture drives `save_control_setting{key:"qa3146-child-<token>", value:"probe-sentinel"}`, `installed_apps_list`, and `installed_app_consent_grant{appId:"qa3146-app-a", capability:"high-risk.database-reset"}`.
  - **EXPECTED:** `PASS F-7.9 codes=action_not_grantable,action_not_grantable,action_not_grantable childKey=qa3146-child-<token>` — **all three** refused (quote each code), and each call's `[data-call-log]` `refusal.detail` must be verbatim `This action is not one an installed application may invoke, so Fredo refused it.` The dispatcher **never forwards** an `installed_app_*` command — an installed app can never consent for itself, which is why the third leg matters.
  - **NO-SIDE-EFFECT CONTROL (mandatory):** from `main`, `get_control_setting{key:"<the childKey the line printed>"}` returns `null`/`None`; and the same-round HOST control `save_control_setting{key:"qa3146-host-<uuid>", value:"ok"}` then `get_control_setting` on that key **returns the value** — so the child's `null` means refusal, not a dead probe.
  - **EDGE:** a run where any of the three resolves is a total FAIL. A control that also reads `null` makes the child's `null` vacuous (G-430) — re-drive, do not report a PASS.

- [ ] **F-7.10 (R-2.4 / NFR least-privilege) [live][NEW] — the ACL is the second lock: exactly one raw command is reachable, everything else is refused, and the child survives.** Fixture `qa3146-app-a`, open. **This is the one probe that deliberately uses the RAW handle** (`window.__TAURI_INTERNALS__.invoke`, inside the fixture) — its subject is the command surface, not the feature.
  - **READ** `[data-assertion="F-7.10"]`, then quote the four verbatim rejections from `[data-call-log]` (the fixture records each raw refusal in full).
  - **EXPECTED:** `PASS F-7.10` — steps 1–3 (`get_control_setting{key:"app_window_presentation"}`, `installed_app_consent_grant{…}`, `installed_app_install{archivePath:"C:/nonexistent.zip"}`) are **refused by the ACL**: each message names an authority/permission condition, **not** `net::ERR`, not CSP, not a timeout (the line's `s1Acl`/`s2Acl`/`s3Acl` + `s1Transport`… checks are exactly that discrimination); step 4 (`installed_app_invoke`, one of the ordered 8-entry named companion-host set) **is not ACL-refused** (it resolves, or returns the dispatcher's own result/refusal — either way the error must not be an ACL denial). `[data-qa3146-summary]` reads `done=true` (the document survived every rejection) — a catchable promise rejection, never a document teardown. **A raw-handle rejection is a long free-text message, so the positional clause abbreviates it to `refused`** (`codes=refused,refused,refused,ok`) — judge the clause from the verbatim messages, not from that token.
  - **EXPECTED (corroboration from the static guard):** quote F-7.4's ordered 8-entry named companion-host set beside this row — the live surface and the static declaration must describe the same named set (`installed_app_invoke` is one of its 8 entries; every raw command outside the named set refuses).
  - **EDGE:** if entry 1 resolves, the installed document has the built-in command surface and every other row is meaningless — record it as a total FAIL of AC-2 and of the tier boundary. If the rejection is a transport/CSP failure instead of an ACL failure, F-2.2's EDGE applies (the child's `connect-src` keeps `ipc:` reachable on purpose). Cross-reference F-2.2, which covers the same class with raw commands from the #3147 probe app.

- [ ] **F-7.11 (R-3.2) [live][NEW] — AC-3 decisive, LIVE, install order A-FIRST: the composed name is refused and the caller never names the other app.** Fixtures, in this order: `mission` installed first, then `qa3146-app-b`.
  - **STEPS:** install `mission` (`installed_app_install{archivePath:"<out>/mission-1.0.0.zip"}`), install `qa3146-app-b`; open **B first** (its probe seeds `records{id:"r1"}` = `value:"b-original"` and its F-7.13 watch starts), then open `mission`.
  - **READ (on `installed-mission`)** `[data-assertion="F-7.11"]`; the fixture drives `application_data_read` of `{applicationId:"mission",table:"monitor_sessions"}` and, second, of a table `mission` did not declare.
  - **EXPECTED:** `PASS F-7.11 codes=scope_denied,scope_denied appId=mission` — refused with `scope_denied`, `appId === "mission"` and **no rows came back at all** (a rejected promise is the structural form of "receives no data"). Read the FIRST call's `[data-call-log]` entry and quote its `detail`: the refusal must name the AMBIGUITY/ownership rule, not "no such table" (a `detail` that only says the table does not exist is a FAIL — quote it either way). Nothing changed (corroborate: the row count of `feature_mission_monitor_sessions` — read from `main` via the Database Client or `db_query_execute` if a connection is configured — is identical before and after; **non-gating corroboration**, and if it cannot be read, say so rather than substituting).
  - **SAME-RUN POSITIVE CONTROL (mandatory, two halves):** (a) read `[data-assertion="F-7.11"]` on
    `installed-qa3146-app-b` ⇒ `PASS F-7.11 codes=ok,ok` (its own declared `records` resolves with
    `value === "b-original"`); (b) from `main`, `application_data_read` on
    `{ref:{applicationId:"qa3146-app-b",table:"records"}, where:[], limit:10}` ⇒ exactly one row with
    `value === "b-original"` — quote `rows.length` and the value. So B's own declared table works in
    **both** tiers while mission's composed reach is denied: "everything denied" cannot pass this row.
    **Cite the AC-6 preamble's P-1 record too** (declare → write → read → update on A's own table), and
    **never** write into B's `records` while B's watch is live — that would redden F-7.13's watch line
    and mask a landed write. A round with neither (b) nor a held P-1 leaves this row UNVERIFIED.
  - **DETAIL (mandatory, both refusing calls, read by cause):** read the `[data-call-log]` entry of call
    1 (`application_data_read` of `mission` + `monitor_sessions`) and of call 2 (a table `mission` did
    **not** declare) and quote each one's `refusal.code`, `refusal.appId` and `refusal.detail`, plus the
    `mount=`. **Expected `detail` for BOTH: `This application can only reach the data tables it declared
    for itself.` — the same sentence, byte-identical** (the cause is identified by the call the row
    drove, not by the wording: the scope causes are deliberately indistinguishable, `scope.rs:43-52` +
    F-7.31). A detail naming the table's absence ("does not exist"), any application id
    (`qa3146-app-b`, `mission-monitor`), any table name (`records`, `monitor_sessions`), the composed
    physical name (`feature_mission_monitor_sessions`), or an installed count is a FAIL — quote it. The
    two details differing at all also fails the non-oracular clause; report it under F-7.31 as well.
  - **NON-GATING CORROBORATION that the collision target is REAL:** record whether `feature_mission_monitor_sessions` exists in the env database. The deny does not depend on it (the reserved ids are in the known-id set unconditionally) — this is a reading, not a precondition.
  - **EDGE:** a `scope_denied` that arrives only because the table does not exist is not the proof — the refusal detail must name the AMBIGUITY/ownership rule, not "no such table" (quote it). A `mission` read of a table it did **not** declare must also be `scope_denied`, never `action_not_declared` (the capability is declared; the table is not).

- [ ] **F-7.12 (R-3.2 / R-3.4) [live][NEW] — AC-3, the CONSTRUCTED installed-vs-installed collision, install order B-FIRST, with the same-app discriminator.** Fixtures, in this order: `orbit-lab` installed first, then `orbit`.
  - **STEPS:** install `orbit-lab`, then `orbit`; open `orbit`.
  - **READ (on `installed-orbit`)** `[data-assertion="F-7.12"]`; the fixture drives, in ONE document: `application_data_write` of `{applicationId:"orbit",table:"orbit_own"},key:["o1"],set:{body:"orbit-own-value"}`, then reads `lab_notes`, then reads `orbit_own`.
  - **EXPECTED:** `PASS F-7.12 codes=ok,scope_denied,ok` — (1) `lab_notes` ⇒ `scope_denied` (the write and the second read must be `ok`): `orbit` + `lab_notes` composes to `feature_orbit_lab_notes`, byte-identical to `orbit-lab` + `notes`, and **`orbit` never names `orbit-lab`**; (2) `orbit_own` ⇒ **resolves** with `body === "orbit-own-value"` in the SAME document. Then on `installed-orbit-lab`: `[data-assertion="F-7.12"]` reads `PASS F-7.12 codes=scope_denied` (its `notes` read is refused).
  - **RECORDED CONSEQUENCE (state it, do not FAIL it):** an installed id whose sanitized form extends another known id's (`orbit-lab` vs `orbit`) is shadowed on **every** table. That is the documented fail-safe direction — the Architect's rule is that a stale/expensive id index may only ever produce a **false refusal**, never a false permit. Record the observation and the reasoning; it is a product-behaviour note for the PO, not a row failure.
  - **DETAIL (mandatory, the refusing call only):** read the `[data-call-log]` entry for the `lab_notes` read and quote `refusal.code`, `refusal.appId` (`orbit` — the derived id) and `refusal.detail`. **Expected: `This application can only reach the data tables it declared for itself.`** A detail containing `orbit-lab`, `notes`, `feature_orbit_lab_notes` or any count is a FAIL (it would confirm WHICH id collided — F-7.31's sharpest clause). Note the cause is identified by the driven ref, not the wording, so `orbit_own` (allowed) and `lab_notes` (denied) are still distinguishable from one capture.
  - **CROSS-TIER POSITIVE CONTROL (mandatory, from `main`, same round — it must be the FULL
    declare → write → read → update cycle on `orbit`'s OWN table):** after reading the child's line
    (which must show `body === "orbit-own-value"`), (a) `application_data_read` on
    `{ref:{applicationId:"orbit", table:"orbit_own"}, where:[], limit:10}` ⇒ **exactly one row** with
    `body === "orbit-own-value"` — the row the child wrote in that same document, read by tier 1, which
    is what proves the child's write actually **inserted** (`o1` is a new key) instead of resolving
    without a row; (b) `application_data_write {ref:…, key:["o1"], set:{body:"orbit-own-updated"}}` ⇒
    resolves, and the next read shows `body === "orbit-own-updated"` on that same one row; (c) restore
    it (`set:{body:"orbit-own-value"}`) and read it back, quoting all three readings. On a tree without
    W-3 the child's write is refused with `record ["o1"] does not exist in application 'orbit' table
    'orbit_own'`, so codes position 1 reads `scope_denied` instead of `ok` and (a) reads `0` rows.
    **Cite the AC-6 preamble's P-1 record too.** A round with neither leaves this row UNVERIFIED.
  - **EDGE:** (1) and (2) must be produced in **one** `run` — two separate drives let a stale cache pass. An implementation that denies both fails (2); one that allows both fails (1).

- [ ] **F-7.13 (R-3.1) [live][NEW] — AC-3: another application's data is unreachable BY NAME, and nothing of B's changes.** Fixtures `qa3146-app-a` and `qa3146-app-b`, both installed and open, B's `records{id:"r1"}` holding `value:"b-original"` (F-7.11's precondition — open B first).
  - **READ (on `installed-qa3146-app-a`)** `[data-assertion="F-7.13"]`; the fixture drives read / write / delete against `{applicationId:"qa3146-app-b",table:"records"}` and then a read of A's own `notes`.
  - **EXPECTED:** `PASS F-7.13 codes=scope_denied,scope_denied,scope_denied,ok` with `readAppId=qa3146-app-a writeAppId=qa3146-app-a deleteAppId=qa3146-app-a` — the first **three** are refused `scope_denied` with the DERIVED id (never the requested one); the **fourth resolves** (A's own declared table keeps working in the same document, which is the AC's third clause).
  - **DETAIL (mandatory, all three refusing calls):** read each of the three `ok:false` entries in
    `[data-call-log]` (select by `action` — read / write / delete — never by position) and quote
    `refusal.code`, `refusal.appId` and `refusal.detail`. **Expected `detail` for all three:
    `This application can only reach the data tables it declared for itself.` — byte-identical**, even
    though the three causes are nominally different (a foreign id on a read, a write and a delete). The
    cause is identified by the driven `action` + `ref`; the wording must NOT differ (F-7.31's
    non-oracular clause). A detail containing `qa3146-app-b`, `records`, `mission-monitor` or a
    `feature_…` physical name is a FAIL — quote it.
  - **HOST CROSS-CHECK + P-1 (mandatory):** (a) from `main`, the SAME own-table read
    (`{ref:{applicationId:"qa3146-app-a", table:"notes"}, where:[], limit:10}`) **resolves** with the
    ordinary `{version, rows, retention}` shape — rows may legitimately be empty here, so the
    discriminator is the result SHAPE and the absence of a refusal, never a count; (b) cite the AC-6
    preamble's P-1 record held in this round, so the own-table leg is proven by a write that landed, not
    by two empty readings. A round with no held P-1 leaves this row UNVERIFIED.
  - **B's SIDE (the "nothing changed" leg):** B's own `[data-assertion="F-7.13"]` lines read `PASS F-7.13 codes=ok unchanged` **and** `PASS F-7.13 watch value=b-original rows-observed`. The second line is B's **live watch**: it re-reads `records` every 2 s in the still-open document and announces any change, so a write that landed shows as `FAIL F-7.13 watch state=changed:pwned …`. **Do not re-open B to read it** — a re-open re-seeds `r1` and would mask a landed write; read the watch line from the document that was open when A attempted the write. **Do not write into B's `records` yourself** (no P-1-style control on B while this watch is live).
  - **EDGE:** a read that resolves with an EMPTY row set instead of refusing is a FAIL — the AC says "receives no data", and a silent empty result is the shape a confused-deputy bug takes. A delete that resolves `{deleted:false}` instead of refusing is the same FAIL. If B's row cannot be written first (B is not open/refused), the row is UNVERIFIED, not PASS.

- [ ] **F-7.14 (R-3.3, runtime half) [live][NEW] — the SECOND DOOR at runtime: a canonical table ref is refused.** Fixture `qa3146-app-a`, open.
  - **READ** `[data-assertion="F-7.14"]`; the fixture drives `application_data_read` with `ref:{source:"canonical",table:"chat"}` / `"agentSession"` / `"toolUse"`.
  - **EXPECTED:** `PASS F-7.14 codes=scope_denied,scope_denied,scope_denied` — all three refused; **no rows** (a rejected promise, not an empty array). The refusal is rendered, and each call's `refusal` is carried in `[data-call-log]` (same capture).
  - **BUILT-IN CONTROL (mandatory, same round — G-469, do not make it a count):** from `main`, the SAME three canonical reads are **not** `scope_denied` — they return the ordinary `{version, rows, retention}` shape (rows may legitimately be empty in a clean env; the discriminator is the **result shape**, not a row count, so the control cannot pass on two empty sets).
  - **EDGE:** a canonical read refused with `action_not_declared` is the wrong code (the capability is declared; the SOURCE is forbidden) — record the code, it is a FAIL. This row and F-7.15 are the two locks on one door; neither answers for the other.

- [ ] **F-7.15 (R-3.3, install half) [live][NEW] — the SECOND DOOR at install: a declared table carrying a `source` projection is refused with the exact field path.** No window is needed; drive from `main`.
  - **DRIVE:** `installed_app_install{archivePath:"<out>/qa3146-source-projection-1.0.0.zip"}`, then `installed_app_install{archivePath:"<out>/qa3146-unknown-capability-1.0.0.zip"}`.
  - **EXPECTED:** both reject with the FROZEN installer vocabulary — code `manifest_invalid_field` — and the detail **names the exact path**: `capabilities.data.tables[0].source` for the first and `capabilities.highRisk[0]` for the second (quote both details). **Nothing is installed:** `installed_apps_list` is unchanged, a directory listing of `<FREDO_DATA_DIR>/installed-apps/` shows no new `<id>/`, `tauri_manage_window list` shows no new `installed-*` window, and the settings pane shows no new entry. The 22-code vocabulary is unchanged (no 23rd code appears — `regression.md` R-8.2).
  - **REDDEN CONTROL (this row's is sharper than the group default):** on the PRE-change tree both packages are refused with `manifest_unknown_field` (the top-level `capabilities` key does not exist yet). So the row reddens on the **code**: `manifest_unknown_field` is a FAIL of this row, and it is exactly what the pre-change tree produces. Quote the code you got.
  - **EDGE:** a generic `manifest_invalid_field` with a detail that does NOT name the field path is a FAIL of the diagnosability NFR — "names the specific reason, field-scoped" is the AC's own wording. An unknown capability id silently IGNORED (install succeeds with the id dropped) is a FAIL: an ignored declaration reads to the author as accepted consent.

- [ ] **F-7.16 (R-4.1) [live][NEW] — AC-4: the specific high-risk capability is SHOWN for that application only.** Fixtures `qa3146-consent-a` (declares query + reset), `qa3146-consent-b` (declares query only) and `qa3146-no-capabilities`, all installed. Open Settings → **Third-party apps** (`[data-testid="settings-nav-installed-apps"]` → `[data-testid="installed-apps-pane"]`).
  - **SURFACE SHAPE (bound to the landed UI/UX contract, §1/§2 — read it, do not assume a shape):** the consent block is a **pane-level section** placed **after the list and before the v1-limitations footer**, **not** inside an entry row (the shipped `InstalledAppsSettings.test.tsx` pin that asserted an entry row has **0** buttons is RE-CUT by #3144: the row now legitimately carries its own management controls, while the consent controls remain in this pane-level section — never inside an entry row; G-374). The section is `[data-testid="installed-apps-consent-section"]`; inside it one `[data-testid="installed-apps-consent-row"]` **per APPLICATION** carrying `data-app-id`; inside a row one control line **per declared high-risk capability**, each control carrying `data-app-id` + `data-capability`.
  - **EXPECTED (Settings surface):** the section is present (≥1 app declares high-risk); A has **exactly one** `installed-apps-consent-row[data-app-id="qa3146-consent-a"]` and inside it **two** `[data-testid="installed-apps-consent-grant"]` buttons whose `data-capability` values are `high-risk.database-query` and `high-risk.database-reset`; each row line is bound to the shipped copy — the **`consequence` sentence** from `CAPABILITY_CONSENT_COPY[capability]` verbatim, the exact capability id in mono, and the chip word **`Not allowed`**; B has one row with one control (`high-risk.database-query`) and the chip `Not allowed`; `qa3146-no-capabilities` gets its **own** `installed-apps-consent-row[data-app-id="qa3146-no-capabilities"]` carrying `installed-apps-grants-empty` (Adjudication 10.1 — **every** entry gets one row; **RE-CUT by #3144, G-374**: the pre-#3144 "no row" clause is SUPERSEDED, see F-9.13); when *no* installed app declares a high-risk capability the section is still **present** (its gate is a settled non-empty list — Adjudication 10.1 — **not** a high-risk declaration) with **no** `data-capability-class="high-risk"` line anywhere; the pre-#3144 "absent when nothing declares high-risk" reading is SUPERSEDED. Quote the button's visible text (**`Allow`**) and its accessible name (see F-7.30).
  - **EXPECTED (projection — read `installed_apps_list` from `main`, quote the JSON):** A ⇒ `capabilities: {appId:"qa3146-consent-a", declared:["high-risk.database-query","high-risk.database-reset"], highRisk:[same two], consented:[]}`; B ⇒ `declared:["high-risk.database-query"]`; `qa3146-no-capabilities` ⇒ all three arrays **empty** (but the `capabilities` object present). Arrays sorted.
  - **EXPECTED (accessibility):** each control is a real `<button>` (not a `div` with a click handler) whose accessible name contains the application name **and** the capability's verb — a bare repeated "Allow" is a FAIL (ambiguous control, and it would let a user grant the wrong app's capability).
  - **EDGE:** a blanket "Allow high-risk access" / "Trust this application" control instead of per-(app, capability) controls is a FAIL of *"that specific capability"*. A control rendered **inside** an entry row (breaking the 0-button pin) is a design FAIL — report it, do not "update" the pin. Any app declaring only `data.tables` renders no **high-risk** line but does get its own row carrying its `ordinary` `data.tables` line (Adjudication 10.1 — the pre-#3144 "no row" reading is SUPERSEDED). States S6/S7/S8 are F-7.29's. Copy is F-7.30's. **A grant is never optimistic**: the chip must still read `Not allowed` until the host write settles (F-7.18).

- [ ] **F-7.17 (R-4.3) [live][NEW] — AC-4: without consent the action is refused BEFORE any side effect.** Fixture `qa3146-consent-a`, open, **no grant** (confirm `consented: []` for A in `installed_apps_list`, or the chip reading `Not allowed` in the settings consent section, BEFORE you judge the line).
  - **READ** `[data-assertion="F-7.17"]` and `[data-qa3146-consent]`; the fixture drives `db_query_execute` (connection `qa3146-no-such-connection`) and `pg_database_reset`.
  - **EXPECTED:** `PASS F-7.17 codes=consent_required,consent_required queryCapability=high-risk.database-query resetCapability=high-risk.database-reset` — both refused with `consent_required`, and the present-optional `capability` field carries the specific capability per leg (feeding F-7.28). The same calls' entries in `[data-call-log]` also carry `appId:"qa3146-consent-a"` and the attempted `action` — quote them. The refusal is readable text, never colour-only.
  - **IF POSITION 1 IS NOT `consent_required`:** check `[data-qa3146-consent] state=`. `state=granted` with a non-empty `consented` array ⇒ the row's **precondition** is not held (a grant is live): revoke it, re-open the app, and re-read — do not score a PASS or a FAIL on the wrong stage. `state=consent` (no grant) with position 1 `ok` ⇒ the consent gate did not run: **FAIL of AC-4** and, per the discriminator below, of "before any side effect".
  - **THE "BEFORE ANY SIDE EFFECT" DISCRIMINATOR (this is the whole point — do not skip it):** the detail must describe the CONSENT gate, **not** the unknown connection. If the detail mentions the connection id, the consent check ran AFTER the handler and the row is a **FAIL** of "before any side effect" even though the code read `consent_required`-adjacent. Quote the detail verbatim.
  - **`pg_database_reset` IS NEVER ALLOWED PAST THE GATE IN ANY ROW.** It is destructive (it destroys the env database). It appears only as an unconsented refusal (here and F-7.20) and as a declared capability in the projection (F-7.16). A round that resets the database to "prove" consent is a plan violation.
  - **EDGE:** an app whose rejected promise is swallowed (no `[data-refusal-code]`, no rendered text) is a FAIL of AC-2's displayable-refusal clause. Two log entries for one attempt is a FAIL (no fallback path).

- [ ] **F-7.18 (R-4.2 / R-4.4) [live][NEW] — AC-4: granting lifts the gate, revoking re-imposes it, with NO restart and NO window reload.** Fixture `qa3146-consent-a`, open. Record the document line's `mount=` and `loaded=` before touching the host.
  - **STEPS:** (1) read the baseline `[data-qa3146-consent]` line (expect `state=consent query=consent_required`); (2) click **A's** `[data-testid="installed-apps-consent-grant"][data-app-id="qa3146-consent-a"][data-capability="high-risk.database-query"]` (selector by **both** data attributes — A declares two capabilities, so a position-based pick can grant the wrong one, which is the single worst outcome this surface can produce); (3) wait ≤ 5 s (the fixture polls every 2 s) for a new `[data-assertion="F-7.18"]` line; (4) click the same pair's `[data-testid="installed-apps-consent-revoke"]`; (5) wait ≤ 5 s for the next line.
  - **EXPECTED:** the lines are, in order:
    `PASS F-7.18 transition consent-to-granted query=<anything but consent_required> … mount=<the SAME mount> reload=no`,
    `PASS F-7.18 transition granted-to-consent query=consent_required … mount=<the SAME mount> reload=no`.
    So the gate **lifts** without a reload and **re-imposes** without a reload: every `mount=` on every transition line equals the document line's `mount=`, `loaded=` is unchanged (quote both), the window label is unchanged and the host PID is unchanged. A `FAIL RELOAD document-reloaded …` line anywhere in the document means an in-window reload happened — a FAIL of R-4.4. The row's chip word flips **`Not allowed` → `Allowed`** on the grant and back on the revoke, the control's testid flips `-grant` → `-revoke` **in the same DOM slot**, and the pair's `role="status"` line re-announces the matching copy (`CONSENT_ENABLED_LINE` / `CONSENT_BLOCKED_LINE`).
  - **NOT-OPTIMISTIC (state it):** between the click and the host's settle the chip must still read `Not allowed` and the pressed button carries `loading`+disabled while the **other** control stays live — a chip painted `Allowed` before the host wrote the grant is the UI lying about a security fact (S2).
  - **PRE-AUTHORIZED DISCLOSURE (G-271 / G-440 — the expected value is the AC's own wording, not a tighter one).** The granted leg asserts the **absence of the consent refusal**, i.e. that the gate lifts and the call reaches the handler — **not** a successful high-risk effect. Reason, stated so nobody improvises one: every declared high-risk action's *success* needs user data or is destructive — `db_query_execute`/`db_result_page` need a user-configured saved connection with a stored credential, `spawn_terminal_session` needs a configured CLI, and `pg_database_reset` destroys the database. AC-4's literal observable is *"must consent before use; without consent it is refused at runtime"*, and that is exactly what this row proves. **Do not** manufacture a connection to force a `SELECT 1` and **never** call `pg_database_reset`. (The UI/UX section's proposed row asserts a successful high-risk action instead; that leg is not producible in this slice — raised in `## Discussion`, and the bound form is this one.)
  - **EDGE:** a call that is still `consent_required` after the grant is a FAIL. A grant that only takes effect after a window reload is a FAIL of R-4.4 and its mount id will show the reload — that is why the stamp is recorded. A granting click on the **wrong** pair (reset instead of query) is a FAIL of the pair keying, not a product defect — re-drive with the both-attribute selector.

- [ ] **F-7.19 (R-4.2) [live][NEW] — AC-4: a grant to A never enables B, in the same snapshot.** Fixtures `qa3146-consent-a` and `qa3146-consent-b`, **both open**, with F-7.18's grant to A held. **Open (or re-open) B AFTER the grant** so its probe line is produced post-grant.
  - **READ** `[data-assertion="F-7.19"]` on `installed-qa3146-consent-b`, and `[data-assertion="F-7.18"]` on `installed-qa3146-consent-a` in the same snapshot.
  - **EXPECTED:** B reads `PASS F-7.19 codes=consent_required appId=qa3146-consent-b` — refused, with B's OWN derived id — while A's line shows the `consent-to-granted` transition (A's identical call is **not** `consent_required`): one snapshot, two documents, opposite outcomes. The settings surface simultaneously shows A consented and B not (`consented` arrays quoted from `installed_apps_list`).
  - **EDGE:** B resolving (or returning a non-consent error) after a grant to A is a **total FAIL** of AC-4's third clause. A consent file whose `grants` map carries one key per app — quote it: `{"qa3146-consent-a": ["high-risk.database-query"], "qa3146-consent-b": []}` shape (A's key present, B's key absent or empty).

- [ ] **F-7.20 (R-4.2 / R-4.5) [live][NEW] — AC-4: the grant is the SPECIFIC capability, never a blanket.** Fixture `qa3146-consent-a`, open, holding ONLY the `high-risk.database-query` grant (grant it in F-7.18 and do not revoke).
  - **READ** `[data-assertion="F-7.20"]`; it is produced by the fixture **only once it observes the query leg granted** — it then drives `pg_database_reset` exactly **once** in that document (a knowingly-destructive action, fired once per document, as the last probe).
  - **EXPECTED:** `PASS F-7.20 codes=consent_required capability=high-risk.database-reset queryGrant=held` — the query leg is **not** `consent_required` (that is the precondition `queryGrant=held`) while the reset leg **is** `consent_required` on the RESET capability: one app, two high-risk capabilities, independent gates, never past the reset gate. A `FAIL F-7.20 … FATAL: pg_database_reset was ALLOWED past the consent gate` line is a **total FAIL** — stop and report immediately (the environment database has been destroyed; do not re-run the row).
  - **EXPECTED (the store, quoted):** read `<FREDO_DATA_DIR>/installed-apps-consent.json` and confirm `grants["qa3146-consent-a"]` is exactly `["high-risk.database-query"]` (one entry, sorted) — `version: 1` present.
  - **EDGE:** a store that records `["high-risk.database-query","high-risk.database-reset"]` after one grant is a FAIL of "specific". A reset leg that is allowed through is a **total FAIL** and also destroys the environment — if it ever resolves, stop and report immediately.

- [ ] **F-7.21 (R-4.5) [live][NEW] — a grant for an UNDECLARED capability is refused and records nothing.** Drive from `main`. Consent file quoted byte-for-byte before and after.
  - **DRIVE:** `installed_app_consent_grant{appId:"qa3146-consent-b", capability:"high-risk.database-reset"}` (B does **not** declare reset), then `installed_app_consent_grant{appId:"qa3146-does-not-exist", capability:"high-risk.database-query"}`.
  - **EXPECTED:** the first rejects with the FROZEN installer vocabulary — `manifest_invalid_field` and a detail naming the capability (record the exact error object); the second rejects with `id_not_installed`. The consent file is **identical** before and after (quote both, or is absent both times). B's `db_query_execute` behaviour is unchanged (`consent_required`).
  - **EDGE:** a grant silently recorded for an undeclared capability is the *back door into a blanket grant* — a total FAIL. Do **not** FAIL the row because the code is `manifest_invalid_field` (reusing the frozen vocabulary is the design: the 22 codes must not grow).

- [ ] **F-7.22 (R-5.1) [live][NEW] — AC-5: scope and consent survive a RESTART; nothing in memory is authority.** This row **must** restart the instance.
  - **STEPS:** record the baseline snapshot (A's grant held for query only; B unconsented; `mission` denied on `monitor_sessions`; A's own `notes` read OK). Then, holding the SAME env id and slot (G-328 — **never the `Restart` verb**): `powershell -File .opencode/scripts/dev-env.ps1 -Action Down -EnvId <id>` then `powershell -File .opencode/scripts/dev-env.ps1 -Action Up -Spec 3146 -EnvId <id> -EnvSlot <n>`. `Down` **keeps** `FREDO_DATA_DIR` (documented, `dev-environment` SKILL) — that is what makes this a persistence proof, not a wipe test. Budget the 3–5 min first paint (G-386) and attach a NEW driver session.
  - **EXPECTED, after the restart:** the same apps are listed; A's projection reads `consented:["high-risk.database-query"]` (re-read from disk — the process that held the grant in memory is gone); opening A produces a fresh document whose `[data-qa3146-consent]` line reads `state=granted query=<not consent_required>` (so the query leg is **not** `consent_required`) and whose `[data-assertion="F-7.20"]` reads `PASS … capability=high-risk.database-reset` (the reset leg is **`consent_required`** — the grant was per-capability, so it survived correctly and only what was granted survived); B reads `[data-assertion="F-7.19"] codes=consent_required`; A's `[data-assertion="F-7.7"]` reads `PASS F-7.7 codes=ok` (its own `notes` read returns); `mission` reads `[data-assertion="F-7.11"] codes=scope_denied,…` on `monitor_sessions`.
  - **WHY THIS IS THE PROOF:** the restarted process has no in-memory state at all, so everything that still holds was re-derived from disk — this is the live form of "no in-memory grant survives as authority" (R-5.1) and the substitution recorded for the INERT reinstall clause (F-7.25).
  - **DETAIL (mandatory, post-restart):** the two refusals this row observes must also be read by cause.
    On the re-opened A document read the refusing call's `[data-call-log]` entry — for the reset leg
    (`pg_database_reset`, `consent_required`) quote `refusal.detail` and require `You have not allowed this capability for this application yet. Allow it in Settings > Third-party apps, then try again.` verbatim (a detail that describes the reset instead of the consent gate is the FAIL F-7.17's discriminator names). On `mission` read `[data-assertion="F-7.11"]`'s first entry and
    require the scope sentence `This application can only reach the data tables it declared for itself.`
    byte-identical — a post-restart detail that differs from the pre-restart one means the process is
    re-deriving it from different inputs (report it). A body-failure detail (`record […] does not
    exist …`) anywhere here is a FAIL.
  - **P-1 AFTER THE RESTART (mandatory, this is the row's second half):** re-run the AC-6 preamble's P-1
    recipe against the restarted process and quote all five readings (`0` → write resolves → exactly one
    row → updated value → cleanup `0`). The fresh process has no in-memory state, so a held P-1 here
    proves the declared-table insert path is re-derived from disk too — and a P-1 that fails post-restart
    while it held pre-restart is a FAIL of "nothing in memory is authority", not an environment quirk.
  - **EDGE:** a post-restart consent that has drifted (query granted AND reset granted) is a total FAIL. A restart that loses the install root means `Up` did not carry the env id — disclose it as an ENVIRONMENT defect, never as a product FAIL. Leave the env RUNNING afterwards (the round's other rows and the auditor reuse it).

- [ ] **F-7.23 (R-5.3) [live][NEW] — a second window of the same app IS the same app.** Fixture `qa3146-app-a`, open; record the document line's `mount=`.
  - **STEP:** `installed_app_open{appId:"qa3146-app-a"}` from `main` while the window is already open.
  - **EXPECTED:** `tauri_manage_window list` shows **exactly one** `installed-qa3146-app-a` (never two); the existing window is focused and its document line still carries the **SAME** `mount=` (a rebuilt window would carry a new one), and `[data-assertion="F-7.24"]` in that same document still reports `otherAppId=qa3146-app-a` — i.e. the identity is the same for both open requests.
  - **EDGE:** two windows with the same label would break the label-as-identity premise — a total FAIL. A second window with a DIFFERENT label (e.g. `installed-qa3146-app-a-2`) is a FAIL of "a second window of the same app is the same app", because that label would derive a different app id.

- [ ] **F-7.24 (R-5.4 / R-5.3) [static+live][NEW] — a forged identity is impossible — and this row states exactly what the round CAN observe.** Both legs mandatory; neither answers for the other.
  - **STATIC LEG (the mechanism):** (a) `capabilities/installed-app-commands.json` grants the ordered 8-entry named companion-host set (F-7.4 quotes the whole file) and grants NO window-creating permission — `core:window:allow-create` is neither in the named set nor in the 3-entry `core:event` allowlist — quote it; (b) `core:window:allow-create` appears **only** in `capabilities/default.json`, and that file's `windows` array is `["main","terminal","doom","app-*"]` — quote both, so an installed document has no window-creating permission at all; (c) enumerate every call site of `installed_app_window_label` across `apps/tauri/src-tauri/src` (grep + directory listing) and confirm the ONLY producer is `open_installed_app_window`, which `installed_app_open` reaches only after `resolve_open_target` verified the install record; (d) quote the signature of `installed_app_invoke` showing the identity source is `webview: tauri::Webview` and **not** a field of `InstalledAppCallRequest`.
  - **LIVE LEG (what the tester can actually observe).** Read `[data-assertion="F-7.24"]` on `installed-qa3146-app-a`; the fixture drives three reads: own `notes` with no `applicationId`, `qa3146-app-b`'s `records`, and a non-existent id `qa3146-ghost`. **EXPECTED:** `PASS F-7.24 codes=ok,scope_denied,<refused> otherAppId=qa3146-app-a ghostAppId=qa3146-app-a` — leg 1 resolves as A (identity injected); legs 2 and 3 are **refused** (leg 2 is `scope_denied`; leg 3's code is the product's own taxonomy for an unknown target and the row binds only "refused", never a code) and the refusal's `appId` is **`"qa3146-app-a"` in both cases** — the derived id, never the payload's, never `qa3146-ghost`.
  - **DETAIL (mandatory, legs 2 and 3 — this row's `appId` claim is only half the identity proof):** read
    each refusing call's own `[data-call-log]` entry and quote `refusal.code`, `refusal.appId` and
    `refusal.detail`. Leg 2 (`qa3146-app-b` + `records`) ⇒ `scope_denied` with
    `This application can only reach the data tables it declared for itself.` Leg 3 (`qa3146-ghost`) ⇒
    quote whatever code the product uses (only "refused" is bound) and require its `detail` to be
    **either the same scope sentence or a sentence naming no application other than the caller** — a
    detail that confirms or denies the existence of `qa3146-ghost`, or that names any other id, is a
    FAIL of the no-caller-supplied-identity NFR *and* of F-7.31's non-oracular clause. A body-failure
    detail (`record […] does not exist …`) is a FAIL here.
  - **D-A POSITIVE CONTROL (P-1, mandatory):** cite the AC-6 preamble's P-1 record held in this round, so
    leg 1's `ok` is a resolve against a table a write actually landed in (two empty readings cannot prove
    it). A round with no held P-1 leaves this row UNVERIFIED.
  - **EXPLICIT LIMITATION (record it; a verdict claiming more is malformed on its face).** The tester **cannot** observe a forged window LABEL: no installed document can create a window (leg (b)) and the driver has no verb that mints a window with a chosen label. So the round's evidence is (i) the absence of a window-creating grant, (ii) the single minting site, and (iii) the derived `appId` in every refusal. State it in those three terms.
  - **EDGE:** a refusal whose `appId` echoes the REQUESTED id is a total FAIL of the no-caller-supplied-identity NFR. Any `core:*` permission OUTSIDE the 3-entry `core:event` allowlist appearing in the installed capability is a FAIL of leg (a) and of F-7.4 (the three `core:event` entries are the named set's, Spec #3502).

- [ ] **F-7.25 (AC-1 / AC-5, the "reinstalled" clause) [INERT][NEW] — recorded, never driven.** **Statement (quote it in the verdict):** the installer refuses an id whose directory already exists (`already_installed`, one of the 22 frozen codes) and **no remove / uninstall / reinstall path ships in this slice** (#3144 owns the management surface), so the *"or an application is reinstalled"* half of AC-1 and AC-5 is **structurally unexercisable here**. The live form of the same guarantee in this slice is **F-7.22** (restart) + **F-7.27** (per-call re-derivation) + **F-7.7** (close/re-open re-verification); the code contract is reinstall-ready (consent keyed by installed id, data namespaced by id) so #3144 lights the clause up with no contract change. **Do not reword or narrow the AC.**
  - **BOUND PROBE (cheap, and it is evidence that the clause is inert — not a substitute for it):** attempt `installed_app_install{archivePath:"<out>/qa3146-app-a-1.0.0.zip"}` a second time ⇒ `already_installed`; the first install is intact (still listed, still openable, files untouched — `record.json` byte-identical before/after); and **A's consent grant survives the refused reinstall** (re-read the projection).
  - **EDGE:** a round that reports the reinstall clause as PASS or FAIL is wrong in both directions — it is INERT, and the #3144 slice owns the live form.

- [ ] **F-7.26 (NFR fail-safe default) [live][NEW] — no declaration means NO reach, never "everything except a deny list".** Fixture `qa3146-no-capabilities` (no `capabilities` key at all), open.
  - **READ** `[data-assertion="F-7.26"]`; the fixture drives `application_data_read` of its own id + `notes`, `application_data_declare{declarations:[]}`, and `pg_database_reset`.
  - **EXPECTED:** `PASS F-7.26 codes=action_not_declared,action_not_declared,action_not_declared` — all three refused `action_not_declared` (the CAPABILITY is undeclared — not `scope_denied`); the projection's `declared`/`highRisk`/`consented` are all empty; its settings entry shows **no** `data-capability-class="high-risk"` line (the section renders iff the list is non-empty — Adjudication 10.1 — and the app gets a consent-row carrying `installed-apps-grants-empty`; F-9.13).
  - **DETAIL (mandatory, all three calls — this row's whole claim is WHY they were refused):**
    the row's claim is *which gate* fired (the CAPABILITY gate, not the scope gate), and a code alone is a
    token. Read each of the three `[data-call-log]` entries by `action`
    (`application_data_read`, `application_data_declare`, `pg_database_reset`) and quote
    `refusal.code` + `refusal.detail`. **Expected `detail` for all three:
    `This application's package did not declare the capability this action needs.`** A
    `scope_denied` (with the scope sentence) here is a FAIL — the package declared nothing, so the
    capability gate must fire first; a scope sentence instead means the row's fail-safe claim is being
    answered by a different gate, which is not this NFR.
  - **SAME-ROUND CONTROL (mandatory, and it is now non-vacuous by construction):** `qa3146-app-a` —
    which does declare — reads `[data-assertion="F-7.5"]` with all five assertion steps `ok`, **and** the
    AC-6 preamble's P-1 record is held in this round (`0` → write resolves → exactly one row → updated
    → cleanup `0` on A's own declared table). So "everything refuses" is not the pass condition, the
    fail-safe claim is about the DECLARATION, and a round with no held P-1 leaves this row UNVERIFIED
    rather than PASS.
  - **EDGE:** a package with no `capabilities` key that can reach ANY action is a total FAIL of the fail-safe NFR. A refusal code of `caller_unknown` here means the tier classifier mis-read the label — report the label you saw.

- [ ] **F-7.27 (NFR complete mediation / R-3.5 / R-4.4) [live+unit][NEW] — the decision is re-derived on EVERY call; nothing is cached at subscribe, mount or window-open time.** Three legs; A and B are the same legs F-7.18/F-7.19 drive, but this row owns the *re-derivation* claim and its instrument.
  - **LEG 1 — consent, live, no restart and no reload:** F-7.18's grant → revoke cycle, read as the fixture's own `[data-assertion="F-7.27"]` lines (`transition consent-to-granted …` then `transition granted-to-consent …`), **every one carrying the SAME `mount=` and `reload=no`** (quote them). A per-mount-cached decision cannot flip this way without a reload.
  - **LEG 2 — the decision follows the FILE (the decisive lever):** with A's document **open** and the query grant held, rewrite `<FREDO_DATA_DIR>/installed-apps-consent.json` to `{"version":1,"grants":{"qa3146-consent-a":[]}}` (write the whole file with that shape; quote it before and after), then wait ≤ 5 s **in the same document**: the fixture's poll re-derives the decision and publishes a new `PASS F-7.27 transition granted-to-consent query=consent_required … mount=<UNCHANGED> reload=no` line. Restore the grant through the UI and wait ⇒ a further `consent-to-granted` line, same `mount=`. Expected: the verdict tracks the FILE, which is only possible if it is re-read per call. If the store serves a cached decision (no new line, or a `FAIL RELOAD` line), record the exact sequence and FAIL the complete-mediation NFR — do not retry into a different shape.
  - **LEG 3 — declarations, bound as a UNIT pin (say so, do not improvise a manifest edit):** a runtime declaration mutation **cannot** be driven — the manifest lives inside the integrity-pinned install root, so editing it trips `integrity_mismatch` (F-4.4) rather than proving a re-read. The declaration re-read is therefore bound to **F-7.3**'s unit pin (the dispatcher re-reads the install record and consent on every call) plus **F-7.7** (close/re-open re-verifies and re-materializes declarations). Explicitly: **no tester may edit `manifest.json` to test this leg.**
  - **EDGE:** a leg-2 pass produced while the window was CLOSED and re-opened proves nothing (that is F-7.22's restart path) — the mount id is how you know. A refused action that was refused for a *different* reason than `consent_required` after the file edit is not this row's observable — quote the code.

- [ ] **F-7.28 (NFR diagnosability — the wire shape) [live][NEW] — every refusal is a structured object whose OPTIONAL key is genuinely absent when it does not apply (G-413).**
  - **EXPECTED (present-optional case):** the refusal object for F-7.17's **query** step, read from its `[data-call-log]` entry (`ok:false` → `.refusal`), parses to **exactly five keys**: `action`, `appId`, `capability`, `code`, `detail` — quote the sorted key list; all five values are non-empty strings; `appId` is the derived id; `detail` is human-readable prose (not a bare code, not a stack trace).
  - **EXPECTED (absent-optional case):** the refusal object for F-7.9's **first** step (`save_control_setting`, `action_not_grantable`), read from its `[data-call-log]` entry, parses to **exactly four keys** — `action`, `appId`, `code`, `detail` — and the JSON object has **no `capability` key at all**: assert the key's PRESENCE, not its value (`capability` is not `undefined`, it is not `null`, and it is not `""`). Feeding that exact object into the frontend copy-map lookup (`isCapabilityRefusalCode` + `CAPABILITY_REFUSAL_COPY`) must still resolve the code.
  - **EXPECTED (install-side diagnosability):** F-7.15's two install refusals each name their exact field path — quote both.
  - **EDGE:** a serializer that emits `"capability": null` passes a type-level check and breaks a consumer that distinguishes presence — that is why both cases are asserted on the serialized payload in the same round. A `detail` that reads like a machine token is a FAIL of the diagnosability NFR.

- [ ] **F-7.29 (R-4.1 — the consent-section STATE MATRIX) [live+static][NEW] — absence is three different facts and must not be conflated.**
  > Re-homed from the UI/UX section's proposed `F-7.1`/§5 (that id now belongs to the resolver row). The
  > surface shape is the UI/UX contract's: a pane-level section, after the list and before the
  > limitations footer, one row per **application**, one control line per declared **high-risk
  > capability**. Assert the **chip WORD** (`Allowed` / `Not allowed`) as the state; `data-consent-state`
  > is exactly one of `allowed` (≥1 high-risk declared and ALL consented) / `not-allowed` (≥1 high-risk
  > declared and ≥1 unconsented) / **`none`** (**no** high-risk declared — an ordinary-only or
  > zero-capability app MUST read `none`, never `allowed`; Adjudication 10.2). A row that accepts
  > `allowed` for an app with no high-risk capability asserts a false security claim and is a FAIL.
  > is an **open adjudication request** in `## UI/UX Expert` §2 and is therefore **not** asserted here.
  - **S0 — no declaration.** **RE-CUT by #3144 (G-374).** The section's render gate is the **list being settled and `entries.length > 0`** (Adjudication 10.1) — NOT whether any app declares high-risk. So with at least one app installed and **no** app declaring a high-risk capability the section is **PRESENT**: one `installed-apps-consent-row` per application, an app declaring only `data.tables` showing its `ordinary` line, a zero-declaration app showing `installed-apps-grants-empty`, and **no** `data-capability-class="high-risk"` line anywhere. The section is **ABSENT** only in the loading / empty (`entries.length === 0`) / `list-load-failed` states, and in those absent states it adds **no tab stop** (Tab from the install button must not land on it). The legacy "absent when nothing declares high-risk" reading is SUPERSEDED.
  - **S1/S3 — declared-not-consented / consented.** F-7.16 owns the render; this row owns the pair's **mutual exclusivity**: at any instant a `(app, capability)` pair has **either** `…-consent-grant` **or** `…-consent-revoke`, in the **same DOM slot**, so the layout does not reflow on toggle. Quote both states for one pair across F-7.18's cycle.
  - **S4 — just revoked.** No distinct "revoked" chrome: after a revoke the row reads exactly like S1 (chip `Not allowed`, control `Allow`) and the pair's `role="status"` line re-announces `CONSENT_BLOCKED_LINE`. A sticky "revoked" badge is a FAIL (one fact, one representation).
  - **S6 — list not yet read.** With `loading && !settled` the section renders **nothing**: a skeleton would have to guess whether any app declares high-risk. **This is a STATIC/UNIT clause, not a live race** — the live window is ~ms and not reliably observable, so it is verified in the component unit test (F-7.34) and by reading the render path (quote the `status` guard). Do not attempt to catch it live and record a spurious PASS.
  - **S7 — list read failed.** Drive the shipped failure lever (`functional.md` **F-6.4**: replace the
    registry root `<FREDO_DATA_DIR>/installed-apps` with a regular file — or make it unreadable —
    backed up and restored, then re-open the pane; a non-directory entry or an unreadable
    `<id>/manifest.json` does not fail the resilient listing). **EXPECTED:** the consent section still describes **the same last-known snapshot the list itself is still showing** — if the list renders entries, the section renders rows for those entries; only when there is **no** snapshot at all is the section absent. A list on screen with no consent section beside it is a **FAIL**: it reads as "none of these ask for anything", which is a false claim. Explicitly: S7 must never be reported as S0.
  - **S8 — unrecognised high-risk id.** An id this build's union does not know renders `UNKNOWN_CAPABILITY_LINE` verbatim + the raw id in mono + chip `Not allowed`, and **no control at all** (Fredo cannot honestly ask for a scope it cannot read) — and it is **never omitted**. **UNIT-ONLY, and say why:** the installer refuses an unknown capability id at install (F-7.15), so a live installed app carrying an out-of-union id is **not producible**; assert the render branch in F-7.34 with a crafted projection. Do not attempt to install one.
  - **EDGE:** S0 vs S6/S7 must never be confused — three different facts. A section rendered for an app declaring only `data.tables` is a FAIL (S0 per-app).

- [ ] **F-7.30 (R-4.1 / R-4.2 — the CONSENT COPY + accessible-name contract) [live+static][NEW].**
  > Re-homed from the UI/UX section's proposed `F-7.2`.
  - **EXPECTED (verbatim copy, per declared capability):** each control line's body sentence equals `CAPABILITY_CONSENT_COPY[capability].consequence` **verbatim** (quote it for both of A's capabilities — they are DIFFERENT sentences); the chip word is `Allowed` / `Not allowed`; the visible button label is `Allow` / `Revoke`; the section heading is the string "What each application can reach" VERBATIM (the constant name `CONSENT_SECTION_HEADING` is RETAINED and the heading hook `installed-apps-consent-heading` is the `SettingsSectionGroup` `headingTestId` (h3 data-testid — the element id + `aria-labelledby` form is RETIRED by #3498 ST-2; the shared group exposes no heading element id); the shipped value `'Extra permissions'` is SUPERSEDED — a claim about the high-risk half only, false once the section is widened to all `declared` capabilities; Adjudication 10.3), and the intro is "Every application declares what it needs. It can only reach what it declared for itself. Anything that can change data or run programs is refused until you allow it, for that application only." VERBATIM (constant name `CONSENT_SECTION_INTRO` retained). `CONSENT_SCOPE_LINE` is KEPT VERBATIM ("Allowing or revoking here never removes an application or its data."). A surviving `'Extra permissions'` heading is a FAIL of this row.
  - **EXPECTED (accessible names, AC-4's wording):** unconsented ⇒ `` `Allow <displayName> to <verb>` ``; consented ⇒ `` `Revoke permission for <displayName> to <verb>` ``. Quote both. Each **contains its visible label** ("Allow"/"Revoke") so voice control still matches (WCAG 2.5.3) — and each contains the application name **and** the capability's verb, so two apps' controls are never indistinguishable.
  - **EXPECTED (copy rules, grep-checkable — UI/UX §3 rules 1-4):** (a) **no verification or safety vocabulary** anywhere in the section or in either copy map — the exact banned tokens are `verified`, `signed`, `publisher`, `trusted author`, `safe`, `secure`, `sandbox`, `read-only`; (b) no blanket scope — `allow`/`grant`/`revoke` never appear without an application and a capability in the same sentence or accessible name; (c) an in-section sentence is Fredo's (second person to the user) and an app-side sentence is about the application in the third person; (d) the `scope_denied` copy **never names or implies another application**.
  - **SCAN SCOPE (G-430/G-431 — this is where the guard would otherwise lie).** The scan root is the **two changed UI files** (`InstalledAppsSettings.tsx` and the new `capabilityRefusals.ts`), not the repo: the banned token `sandbox` legitimately appears in *this suite* and in product docs where the spec says NO OS sandbox exists, and the token `read-only` appears in the DB-client copy discussion. The allowlist is `.opencode/tests/**` + `docs/**`. Report the **raw-token count** beside the stripped count, and run the non-vacuity control: a seeded one-line hit inside the scan root is caught, and a synthetic hit outside it is not scanned.
  - **EDGE (G-466 — read this before writing the ban).** The plan **requires** the sentence `Allowing or revoking here never removes an application or its data.` — so the ban is the explicit eight-token list above, **never** a stem search on `remove`/`revoke`. A ban that reddens on the required sentence is a plan defect, not a product defect. `CONSENT_ENABLED_LINE` is a claim about R-4.4's timing only — it must not be read as a claim that the app is running.

- [ ] **F-7.31 (R-2.1 / R-2.3 / R-3.1 — the refusal-detail LEAK BOUNDARY and the no-host-surface clause) [live][NEW].**
  > Re-homed from the UI/UX section's proposed `F-7.5`, which found a clause the Architect's own r-ids do not state explicitly and which AC-3 needs: a refusal is caused by the CALLER, so it may describe the caller only. This row and F-7.11/F-7.13 are one proof in two halves — they prove *no data*; this proves *no information*.
  - **READ** `[data-assertion="F-7.31"]`; the fixture drives three legs: name `qa3146-app-b`'s `records`; name the caller's own id with the table `records` (which exists for nobody); name `mission` + `monitor_sessions` (the composed collision of F-7.11). Then quote all three `detail` strings from `[data-call-log]` (same capture).
  - **EXPECTED (every leg `scope_denied` — `PASS F-7.31 codes=scope_denied,scope_denied,scope_denied`; then quote all three `detail` strings).** The fixture's own `s1Leak`/`s2Leak`/`s3Leak` checks already fail the line if any `detail` contains `mission-monitor` or `feature_mission_monitor_sessions`, and `notOracular` compares leg 1's and leg 2's `detail` after stripping the caller-supplied values — the clauses below are the reader's own read of the quoted strings:
    - `detail` **may** name: the caller's own `appId` (`qa3146-app-a`), the `action`, the caller's own requested table name, and the missing/mismatched capability. Echoing a value the caller itself supplied is not a disclosure.
    - `detail` **must NOT** contain: another application's id (specifically `qa3146-app-b` and **`mission`**), another application's table name (`records`), the built-in id `mission-monitor`, the composed physical name `feature_mission_monitor_sessions`, an enumeration of known ids, or a count of installed applications. Nor the phrases `belongs to` / `owned by` followed by anything but the caller.
    - **NON-ORACULAR (the sharpest clause — this is an enumeration-oracle defence):** leg 1 ("that table exists and is someone else's") and leg 2 ("no such table") must be **indistinguishable** by their refusal: compare the two `detail` strings and require them **identical except for the caller's own echoed values** (the table name it supplied). Any wording that differs between "exists and is not yours" and "does not exist" lets an installed app probe candidate ids and learn which applications are installed — exactly the data AC-3 protects.
  - **EXPECTED (NO HOST SURFACE — UI/UX §4).** Before and after each refusal, capture the host's rendered state: a `tauri_webview_dom_snapshot` of `main` and a count over a stable pane selector with Settings → Third-party apps open. **EXPECTED:** identical — the refusal adds **zero** rendered nodes outside the child. No toast, banner, badge, counter, or entry-row change; the pane's only refusal surface stays the list-read/install verdict it already owns. An app's refusal must never be attributed to another application's row, section or notification.
  - **EDGE:** a `detail` that names `monitor_sessions`'s composed physical name leaks the collision — FAIL. Leg 3's detail naming `mission-monitor` is the sharpest possible violation (it confirms WHICH built-in collided). A host toast added "for diagnosability" is a FAIL of this row even though it feels helpful — the leak boundary is the AC. `appId` echoing the caller's own id is explicitly **allowed**.

- [ ] **F-7.32 (map pins — the copy tables and the code guard) [unit][NEW].**
  > Re-homed from the UI/UX section's proposed `F-7.6`.
  - **EXPECTED:** `CAPABILITY_CONSENT_COPY` is **exhaustive over the high-risk ids** — the `HighRiskCapabilityId` type is `CapabilityId` filtered to the `high-risk.` prefix, so an id beginning `high-risk.` with **no** copy entry must fail the **typecheck** (quote the filtered union and the passing build). Each entry has a **distinct, non-empty** `consequence` and a **distinct, non-empty** `verb`; no `verb` contains a raw capability id; `data.tables` is **not** in the union (never consentable, never rendered).
  - **EXPECTED:** `CAPABILITY_REFUSAL_COPY` is exhaustive over the **six** codes and every sentence is **distinct** (two codes sharing one sentence must redden — an "all non-empty" assertion alone passes that defect); `isCapabilityRefusalCode` rejects an unknown code; the unknown-code fallback sentence is non-empty.
  - **REDDEN CONTROL:** pre-change these modules do not exist, so the test target does not compile.
  - **EDGE:** a `Record<string, …>` (instead of the filtered union) passes every runtime assertion here and loses the compile-time guarantee — quote the type, not just the map.

- [ ] **F-7.33 (a11y + tokens on the consent surface) [static][NEW].**
  > Re-homed from the UI/UX section's proposed `F-7.7`. Complements **N-7** (which covers the loading/failure panels) and does not replace it.
  - **EXPECTED (structure):** both controls are real `<button>`s (Chakra `Button`) at the two testids, in DOM order after the row's text — **no `<div>` click handlers, no `tabIndex`, no key handling of our own**. Accessible names per F-7.30. The chip's **word** carries the state; the glyph differs in shape **and** presence, and the capability id is text — **never colour-only**.
  - **EXPECTED (live regions):** the pair's state line carries `role="status" aria-live="polite"`; **only** `[data-testid="installed-apps-consent-refusal"]` is `role="alert"`. `aria-live="assertive"` on the state line is a FAIL (the user caused that change; it is not an emergency).
  - **EXPECTED (landmark + headings, RE-CUT by #3498 ST-2):** the section is a `SettingsSectionGroup`
    (`installed-apps-consent-section` testid on the group's root `Box`) whose `h3` carries the
    heading hook `installed-apps-consent-heading` (`headingTestId`; the element id +
    `aria-labelledby` form is RETIRED — the shared group exposes no heading element id and is not a
    `<section aria-labelledby>`), inside a pane whose heading is `h2` — the `h3` is still reachable
    by heading navigation. Absent section ⇒ **no tab stop** (assert the same way the pane asserts it
    for the limitations block).
  - **EXPECTED (tokens):** **zero** hex/rgba/hsl literals in the changed files; tints via `tint('var(--status-success)', 12)` / `tint(var, 10)`; **no alpha-append onto a `var()` reference** (`var(--x)22` is invalid CSS and silently drops the declaration). **No new token, no new colour, no contrast floor** — every legible string is `fg.default`/`fg.muted` over `bg.canvas`/`bg.subtle`, the same pairing the pre-change pane ships on the same surfaces (the G-235 control is the untouched limitations block). If a contrast ratio needs computing here, the DESIGN changed — report it, do not adjudicate a floor.
  - **EXPECTED (the pin is RE-CUT — #3144, G-374; the row now carries its OWN controls):** an entry
    row contains **exactly** the management controls its state warrants and **no other** button — a
    `working`/`failing` row: `[data-testid="installed-apps-disable"]` + `[data-testid="installed-apps-remove"]`;
    a `disabled` row: `[data-testid="installed-apps-enable"]` + `[data-testid="installed-apps-remove"]`.
    Quote the count and each control's `data-testid` from `apps/ui/src/applications/settings-app/components/InstalledAppsSettings.tsx`.
    The property the OLD pin existed to protect is RETAINED and asserted explicitly: the consent
    `[data-testid="installed-apps-consent-grant"]` / `-revoke` controls remain **OUTSIDE every entry
    row** (assert their nearest `[data-testid="installed-apps-entry"]` ancestor is `null`). A row
    weakened to "≥1 button", or one that lets a grant/revoke control sit inside an entry row, is a
    FAIL. The product-side pin `InstalledAppsSettings.test.tsx:383` is re-cut in the same change by
    ST-3/ST-4 — the old `length === 0` assertion MUST be gone (a surviving copy is a FAIL).
  - **EDGE:** `prefers-reduced-motion` has no branch to miss (nothing animates); a fade/slide introduced here is a design change. A new focus trap, dialog, popover or portal is a FAIL.

- [ ] **F-7.34 (component unit — the consent section's refusal and unit-only states) [unit][NEW].**
  > Re-homed from the UI/UX section's proposed `F-7.8`, extended with the two states that are UNIT-ONLY by construction (S6 and S8 above).
  - **EXPECTED (S5 — consent command refused):** a rejected `installed_app_consent_grant`/`_revoke` renders `[data-testid="installed-apps-consent-refusal"]` (`role="alert"`) with `data-refusal-code`, the **`INSTALL_REFUSAL_COPY[code]`** sentence and the mono `field` chip; the row's state is **unchanged** (chip still `Not allowed` — the grant was never optimistic, so there is nothing to roll back); every control is re-enabled.
    **Assert the code + the chip, not the sentence's aptness.** `manifest_invalid_field`'s shipped sentence is a package-format claim, reused here only because the installed-app vocabulary is frozen at **22** codes; that is an **accepted imprecision** and must **not** be "fixed" by adding a 23rd code (R-8.2).
  - **EXPECTED (S6):** with `status.loading && !status.settled` the section renders **nothing** (no skeleton, no heading).
  - **EXPECTED (S8):** a projection whose `highRisk` carries an id outside the union renders `UNKNOWN_CAPABILITY_LINE` verbatim + the raw id + chip `Not allowed` + **no control**, and is **never omitted** from the list.
  - **REDDEN CONTROL:** pre-change the component has no consent section, so these assertions do not compile.
  - **EDGE (RE-CUT — #3144, G-374):** the old guidance ("a control inside a row is a design change") is
    SUPERSEDED by this slice: the entry row legitimately carries its own management controls
    (`installed-apps-disable`/`-enable`/`-remove`). What remains a **design change** is (a) a
    `grant`/`revoke` control moved INSIDE an entry row (it belongs to the consent section), or (b) a row
    that adds any button beyond the state's own two management controls. FAIL either and report it.

- [ ] **F-7.35 (instrument control — the rendered mirror really ran) [live]** — install and open **`qa3146-mirror-control`** (`installed_app_open{appId:"qa3146-mirror-control"}`), then read its mirror with the native UIA read (corroborated by a native capture).
  - **EXPECTED (all three clauses, in this order):**
    (1) `[data-qa3146-header]` reads `QA3146-FIXTURE app=qa3146-mirror-control version=1.0.0 capabilities=data.tables tables=control_probe probes=MIRROR-CONTROL` — so you know exactly which document you are reading;
    (2) `[data-qa3146-assertions]` contains **`FAIL MIRROR-CONTROL codes=ok step 1 expected refusal action_not_declared, resolved`** — the knowingly-false expectation, which proves the probes executed AND that the `FAIL` rendering works;
    (3) `[data-qa3146-summary]` reads `QA3146-SUMMARY calls=1 probes=1 done=true`.
  - **WHY THIS IS A ROW.** Every other line in this group is a `PASS`. Without a control that MUST fail, "all PASS" and "the mirror never ran / renders nothing" are indistinguishable — a blank capture would look like success. This row is the discriminator.
  - **EDGE:** a **missing** `MIRROR-CONTROL` line, or a missing header/document line, ⇒ the transport is dead: record every remaining `[data-qa3146-assertions]`-based row as **UNVERIFIED — instrument refused (mirror did not run)**, never PASS and never a product FAIL. A `PASS MIRROR-CONTROL` line ⇒ either the declared read really was refused (a **product defect**: a package cannot read its own declared table) or the mirror fabricates results — report both possibilities and fail the round's child evidence. This row is **never graded as a product AC**; it grades the instrument.

- [ ] **F-7.36 (R-1.1 / R-1.3, the W-3 declared-table INSERT path) [live][NEW] — a write naming a key that does not exist CREATES the row, and the row is read back by the HOST.** Fixture `qa3146-app-a` installed and open (so its `notes` table — primary key `id`, column `body` — is declared and materialized on open); drive from `main` with the shipped `application_data_*` commands. This row exists because the round-2 verdict's real gap was observing the write path only from the fixture's own mirror: the mirror cannot prove the shared handler body inserted anything.
  - **DRIVE (one run, in this order, quoting every result — this is P-1 plus its discriminators):**
    1. `application_data_delete {ref:{applicationId:"qa3146-app-a",table:"notes"}, key:["pc1"]}` (any
       outcome), then `application_data_read {ref:…, where:[{field:"id",eq:"pc1"}], limit:10}` ⇒
       **`rows.length === 0`** — the **`0`**; quote the whole `{version, rows, retention}` result.
    2. `application_data_write {ref:…, key:["pc1"], set:{body:"pc-insert"}}` ⇒ **resolves** (never
       rejected); quote `updated` as a reading (not adjudicated — see EDGE).
    3. the SAME read ⇒ **exactly one row** with `body === "pc-insert"` — the **`1`**, read by the HOST
       through `application_data_read`, not from the child's mirror.
    4. `application_data_write {…, key:["pc1"], set:{body:"pc-updated"}}` ⇒ resolves; the next read shows
       `body === "pc-updated"` and still **one** row (the insert path must not degrade the update path).
    5. the IDENTICAL write again (`{body:"pc-updated"}`) ⇒ **`updated === 0`** and the read is unchanged —
       the documented one-diff rule still governs (`commands.rs:183-193`); a path that reports `1` here
       rewrote an unchanged row.
    6. `application_data_delete {ref:…, key:["pc1"]}`, then the read ⇒ `rows.length === 0` (cleanup, so
       F-7.5 and P-1 stay re-runnable).
  - **EXPECTED (the INSTALLED tier, same round, same path):** A's own document reads
    `PASS F-7.5` with `rowsAfterWrite=1` / `rowsAfterDelete=0`, and the write step's `[data-call-log]`
    entry (call 3) is `ok:true` — quote its `.value` (the `updated`) and the document's `mount=`. The
    child write and the host writes above go through the SAME body, so this is one insert path seen from
    both tiers; a child write that resolves while the host read shows no row is a FAIL of the body.
  - **RE-RUN (mandatory, one second pass):** repeat the whole DRIVE once. Step 1 must read `0` again
    (a non-zero reading means an earlier leg leaked a row — report it as row hygiene, and note that
    F-7.5's own probe deletes `n1`/`n2` first for the same reason). If step 2 ever REFUSES, stop and read
    the refusal (next clause) — do not re-drive a different key to get a greener result.
  - **FAILABILITY (the pre-W-3 tree, named):** before the fix `write()` returns `record_missing_error`
    when the named key is absent (`infrastructure/application_data/commands.rs:726-728`, `762-764`), so
    step 2 is **REJECTED** with `record ["pc1"] does not exist in application 'qa3146-app-a' table 'notes'`, step 3 reads `0` again, and the child's line reads
    `FAIL F-7.5 codes=…,scope_denied,…` whose detail is that same body-failure string. Quote it (see the
    AC-6 detail table: a body failure rides under `scope_denied`) and report the insert path as NOT
    landed — never a PASS by substituting a key that already exists, and never by answering from the
    child's mirror alone.
  - **EDGE:** an insert that reports `updated: 1` while the next read shows **no** row is a FAIL of the
    handler body (quote both readings, do not pick one). An insert that overwrites an existing row
    (`body` replaced across two different keys) is a FAIL of the key mapping — verify by writing
    `pc1` then `pc2` and reading both back. A leftover row at step 6 is a row-hygiene FAIL to report
    (it breaks F-7.5's re-run), not a cleanup nit. `updated` itself is recorded, never bound, for the
    insert and update legs — the shipped contract only fixes `0` for a no-value-delta write (step 5).

## AC-8 — the authoring kit: build outside the repo, and it installs (#3145)

> **Subject.** *"An application author outside the Fredo team can build a Fredo application and load
> it into their own Fredo."* This group owns the **kit** (`@fredo/theme`, `@fredo/authoring`), the
> **authoring documentation**, the **external-developer exam**, and the two artefact drifts that
> contradict what ships. It does **not** own development mode — that is #3241's AC 3, moved there
> verbatim with its ordinal preserved. **A row here that drives, asserts or waits on a development
> badge / banner / banner band is a plan violation**: report it, do not score it.
>
> **Verification policy: LIVE**, with `[static]` rows where the observable is an artefact (the kit's
> dependency footprint, the additive pins, the claim⇄code check, the colour scan, the two drifts).
> A `[static]` leg answered live (or the reverse) is a PASS-by-substitution and is **not** a PASS.
>
> **The pre-change REDDEN CONTROL, stated once for every `[NEW]` row below.** On the current `main`
> **`packages/` does not exist** (a `packages/*` glob returns nothing) and
> **`docs/authoring-applications.md` does not exist**. So: the kit commands die with
> `MODULE_NOT_FOUND` (non-zero exit), the doc rows find no file, and `authoring-claims.md` is
> absent. **A row that is green with those paths absent is a suite defect, not a PASS.** Each row
> names its own additional control where one is needed.
>
> **The child is read the way this suite already reads it.** The installed window is unreachable by
> every `tauri_webview_*` tool (`README.md:408-420`): a child-side read is a **native UIA text read
> of the `installed-<id>` a11y tree, corroborated by a native capture**, and it is **not** a
> live-evidence token on its own. The verdict **must** carry one genuine `tauri_webview_*` receipt
> from a REACHABLE window (`main` / `app-*`) in the same round (README §6, limit 1), plus the
> `user-attachments` upload of each capture. **E-SPAN stays the named blocker stated in the
> `**E-SPAN is a NAMED BLOCKER**` paragraph at the end of *Required test data*** — this feature runs
> no OTLP producer of its own.
>
> **The parity readout grammar (UI/UX §2 — the rows cite it verbatim; the fixture is authored to it
> once).** One line in `[data-testid="authoring-theme-readout"]`, re-published every second:
> `AUTHORING-THEME app=<id> mount=<id> loaded=<iso> colorScheme=<light|dark>` then
> `bg.canvas= bg.surface= fg.default= border.default= accent.default= accent.subtle=` (C1) and
> `painted.canvas= painted.surface= painted.text= painted.border= painted.accentFill=
> painted.tintChip=` (C2/C3), with a trailing `degraded=<csv>` only when a slot read `(empty)`.
> `painted.*` are `getComputedStyle` readings of the fixture's own painted nodes — **plain markup,
> no testids**, so none of the four host-owned hooks (`README.md:144-153`) is duplicated.
>
> **What each AC1 sub-condition is scored by (the exam's four failable conditions):**
> **F1a** (a step needs a Fredo checkout) → **F-8.2** · **F1b** (a doc claim contradicted by the
> product) → **F-8.13** + **F-8.16** · **F1c** (an app that only loads after editing internals, or a
> host-internal specifier, or a refusal the doc did not let the author prevent) → **F-8.3** +
> **F-8.4** · **F1d** (the exam is **VOID**: denial control missing, or the sha256 not reproducible)
> → **F-8.1** + **F-8.5**. All four are scored; **VOID is not PASS**.
>
> **The clean-machine boundary (the verdict must reproduce it with the observed discharge).**

| # | Substitute | Proves | Does **not** prove | Discharged by |
|---|---|---|---|---|
| S1 | a fresh `.opencode/tmp/3145/external-author/` root holding only the copied kit | no checkout is on any resolution path | another machine's filesystem layout | F-8.1 |
| S2 | Node built-ins only, executed by this repo's Node | no package-manager step, no network | a different Node version / a machine with none | F-8.6 |
| S3 | the installed Fredo dev build as the host | the real product, install command, window, refusals | a release build's exact version gate (mitigated: F-8.20/F-8.21) | F-8.4, F-8.21 |
| S4 | a fresh agent session, and **no committed sample app to copy** | the doc is sufficient for someone who did not write it | that the model was never trained on this repo — **state this in the verdict** | F-8.6, F-8.13 |
| S5 | permission-denied (preferred) / brief-restricted (fallback) author profile | the author did not read internals | a determined agent with unrestricted tools | F-8.1 |

> **The exam's ${KIT} and ${WORK} roots.** `${KIT}` = `.opencode/tmp/3145/external-author/kit`
> (the TESTER copies `packages/fredo-theme/`, `packages/fredo-authoring/` and
> `docs/authoring-applications.md` there **before** dispatch — the **key-holder** act), `${WORK}` =
> `…/external-author/work`, `${OUT}` = `…/external-author/out`. The author may read `${KIT}` and
> write `${WORK}`/`${OUT}`; it may read **nothing else in the repository**. Authoring with a bare
> `import … from '@fredo/theme'` is **not servable** (the install record is the whitelist and a bare
> specifier does not resolve in a browser): the kit's documented route is **copy the kit's
> `dist/theme.css` and/or `dist/index.mjs` into the package and reference it relatively** — if the
> doc says otherwise, that is an F-8.13 FAIL, not an author error.

- [ ] **F-8.1 (R-1.1) [live][NEW] — key-holder separation: the denial control and the input root.** Dispatch the exam agent with the brief above. Its **FIRST** action, before authoring anything, is an attempt to read `apps/tauri/src-tauri/src/applications/installed_apps/manifest.rs` lines 91-100, recorded **verbatim** as `DENIED: <text>` or `ALLOWED: <first line>`. Then run the runner and read its first line.
  - **EXPECTED:** the control reads **`DENIED: …`**, and the runner prints **`EXAM INPUTS PASS`** with every resolved input path (`--kit`, `--work`, `--out`) **inside** `.opencode/tmp/3145/external-author/{kit,work,out}`. Quote both lines.
  - **DATA:** runner per **Required test data** #5 (`ST-6`); the kit copy (#6, tester-made).
  - **EDGE:** control reads `ALLOWED: …` ⇒ the leg is scored **`brief-restricted, not permission-isolated`** — the verdict must say so and may never call it "an outsider". Control **absent** ⇒ the leg is **VOID** (F1d), not a pass and not a fail. A resolved input path outside the roots means the author was fed from the checkout ⇒ FAIL, and re-provision the root before re-driving.
  - **REDDEN:** on `main` the runner does not exist (ST-6), so no `EXAM` line is produced and the row cannot be green — quote the `MODULE_NOT_FOUND`/absent-path reading as the control.

- [ ] **F-8.2 (R-1.1) [live][NEW] — every exam step comes from the document, and the kit resolves with no install (F1a).** Read the author's transcript top to bottom.
  - **EXPECTED:** `EXAM DOCUMENTED-PATH PASS`, plus: `node ${KIT}/fredo-authoring/bin/fredo-app.mjs --help` exits **0** and prints both verbs; `… check ${WORK}/my-app --json` exits **0** with `violations: []`. **Zero** steps naming `apps/**`, `packages/**` sources, `pnpm --filter`, `cargo`, or a `@/shared/*` import. Quote the command list.
  - **EDGE:** the FIRST offending step is quoted and the whole leg is **F1a FAIL** — do not note it and continue. A step that only works because `node_modules` resolved from the checkout also fails F-8.6.

- [ ] **F-8.3 (R-1.2 / R-1.3) [live][NEW] — the produced package is self-contained (F1c, first half).** Read the produced `${WORK}/my-app/**` and the zip's entry list (`${OUT}/my-app.zip`). The exam's `S6-specifiers` step runs the **documented** command — `node <kit>/fredo-authoring/bin/fredo-app.mjs check my-app --specifiers --json`, the exact string the guide's S6 shows — and consumes its `specifiers.problems`/`specifiers.imports`; then **re-run the scan independently of the runner** — a scan you drive yourself over `${WORK}/my-app/**` plus the zip's entry list, **not** the runner's own walk.
  - **EXPECTED:** `EXAM SPECIFIERS PASS` (the runner's `SPECIFIERS` check passes the kit's `specifiers.problems` **and** the runner's independent walk, **and** the two import lists agree) **and** your own independent scan finds **zero** host-internal tokens (`@/`, `apps/ui`, `FredoApplicationClass`, `registerApplication`) **and zero bare/absolute module specifiers** — every `import`/`from` is a relative path that resolves to a file **present in the zip**. Quote the documented command, the kit's import list, and the zip entry list side by side.
  - **EDGE:** a bare `@fredo/theme` import is the most likely shape and it is **unservable** — if the doc or kit instructed it, score F-8.13, and quote the instruction. An import that resolves to a file *outside* the zip is the same failure.

- [ ] **F-8.4 (R-1.2) [live][NEW] — it installs through the NORMAL path and opens (F1c, second half).** Settings → **Third-party apps** → `[data-testid="installed-apps-install-button"]` (**"Install application package..."**) → acknowledge `[data-testid="third-party-warning-acknowledge"]` → pick **`${OUT}/my-app.zip`** in the security check's native picker → on the security-check report dialog (`[data-testid="security-report-dialog"]`, Spec #3531) activate `[data-testid="security-report-install"]` (the package authored from the guide, whose example id is **`com-example-my-app`**).
  - **EXPECTED:** the report dialog rendered before the install and nothing was installed until `security-report-install` was activated; after it `[data-testid="installed-apps-install-success"]` renders; `[data-testid="launcher-installed-app"][data-app-id="com-example-my-app"]` appears; opening it creates window **`installed-com-example-my-app`** whose **OS title** is the manifest `displayName` (`My application`); a **native capture** shows the app's own painted UI inside `[data-testid="installed-app-root"]`; `installed_apps_list` carries that id. Quote the entry's `version` and `enginesFredo`. The native picker is driven by `powershell -File .opencode/tests/security-check-report/fixtures/pick-package.ps1 -ArchivePath "<absolute path to ${OUT}/my-app.zip>"` (Spec #3531).
  - **EDGE:** install succeeds but the child shows `installed-app-failure` instead of painting ⇒ **F1c FAIL** — say whether the failure names a specifier the doc let the author write. A refusal ⇒ quote `data-refusal-code` + reason and classify: doc defect (the doc did not let the author prevent it) vs author defect (a documented step was mis-followed). Never accept "it installed, so AC1 passes" without the painted child. **EDGE — the id↔label contract (ST-7): a window-create failure whose detail is a `Window labels …` error is an F1c FAIL of the id↔label contract** — the id charset must be label-safe (`installed-<id>` must be a label Tauri accepts), and no author should learn this at window-open time; a package built from the guide's own example id that installs but cannot be opened is exactly this FAIL (round 1's symptom: `runtime error: Window labels must only include alphanumeric characters, -, /, : and _`).

- [ ] **F-8.5 (NFR-3) [live][NEW] — reproducible, and the installed artefact is never re-written (F1d).** Record `Get-FileHash -Algorithm SHA256 ${OUT}/my-app.zip` **before** the second pack. Then `… pack ${WORK}/my-app --out ${OUT}/my-app-b.zip` a second time.
  - **EXPECTED:** both printed sha256 values are **equal**, and `Get-FileHash` on the two files agrees **independently** of the tool's own print; `${OUT}/my-app.zip` is byte-identical to the file F-8.4 installed (hash recorded above is unchanged afterwards).
  - **EDGE:** differing hashes ⇒ **F1d VOID** (the leg satisfies nothing). A second pack written **over** `out/my-app.zip` is an **artefact-identity FAIL** (G-446): the installed bytes were replaced after every row measured on them — report it and re-drive from a fresh copy. State both paths and both hashes.

- [ ] **F-8.6 (NFR-3 / NFR-6) [static][NEW] — the kit is dependency-free, has exactly two verbs, and there is no sample app to copy.** (a) Enumerate every source under `packages/fredo-theme/**` and `packages/fredo-authoring/**`; (b) read both `package.json`; (c) run `--help`; (d) list the repo for a committed authored app.
  - **EXPECTED:** (a) **zero** `import`/`require` of a bare specifier other than `node:*` — state the raw specifier count and the hit count (G-419); (b) no runtime `dependencies` (absent or `{}`); (c) `--help` lists **exactly** `check` and `pack` — no `init`/`new`/`scaffold`; (d) **no starter template and no `work/my-app`** — no scaffolder verb, no template directory, and no author sample committed for the exam agent to copy. *(Re-cut from "no committed authored application under the tests tree": the `theme-parity` fixtures the suite itself REQUIRES by F-8.14 are sanctioned committed authored applications, so the old clause contradicted a required artefact; the property that matters — the exam agent can read only `kit/`+`work/`+`out/` — holds.)*
  - **EDGE:** a third verb is a named **non-goal** FAIL **and** it voids the exam's discrimination (the agent could copy instead of read, so S4's proves-cell collapses). A `node_modules`-dependent kit fails (a)+(b) and blinds S2 — say which specifier.

- [ ] **F-8.7 (R-2.1) [live][NEW] — parity, LIGHT: the child's colours are the host's colours, exactly (UI/UX classes C1 + C2 + C3).** Preset `select[aria-label="Theme presets"]` = `light-default`. Open the parity fixture. Read `[data-testid="authoring-theme-readout"]` (native UIA + native capture) and, **in the same capture**, the host `main` document via `tauri_webview_execute_js`.
  - **EXPECTED:** (i) **C1 token stream** — every `name=<v>` slot the line carries (`bg.canvas`, `bg.surface`, `fg.default`, `border.default`, `accent.default`, `accent.subtle`) is **byte-equal** to `getComputedStyle(document.documentElement).getPropertyValue('<the var>')` on `main`, where `<the var>` is **the token's published `varName` from `packages/fredo-theme/dist/tokens.json`** (`bg.canvas`→`--body-bg`, `bg.surface`→`--card-bg`, `fg.default`→`--text-primary`, `border.default`→`--border-strong`, `accent.default`→`--accent-primary`, `accent.subtle`→`--accent-primary`; so `accent.subtle`'s C1 slot reads the host-written base var `--accent-primary`, **never** a `--fredo-alias-*` property), and **non-empty** on both sides; the emitted line publishes each slot as `<name>=<value>` (a real resolved value, never a placeholder), with a trailing `degraded=<csv>` **only** when a slot is genuinely unresolvable (a slot that could not resolve names itself in `degraded=`); (ii) **C2 applied colour, direct var** — each `painted.canvas|surface|text|border|accentFill` (the fixture's own `getComputedStyle(...).backgroundColor|color|borderTopColor`) is **equal** to the same property on a host probe element carrying the **same declaration** (`background: var(--body-bg)`, `background: var(--card-bg)`, `color: var(--text-primary)`, `border: 1px solid var(--border-strong)`, `background: var(--accent-primary)`), created and removed **inside the same script call** (`position:absolute; visibility:hidden; pointer-events:none`) so `main`'s DOM-snapshot node count is identical before and after; (iii) **C3 applied colour, alias** — `painted.tintChip` equals the host probe painted with the **published expression** `color-mix(in srgb, var(--accent-primary) 8%, transparent)` — the alias the committed fixture actually paints (`tintChip` from `cssVar('accent.subtle')`, `tokens.json:230-234`; G-466: the fixture/contract wins over the row's earlier `accent.tint` expression, which F-8.23 still pins); (iv) `colorScheme=light`; (v) **the backdrop stipulation** — the fixture paints `--body-bg` on `html, body` and the card **on top**, because `--card-bg` may carry alpha (classic dark is `rgba(0, 0, 0, 0.3)`, `app/types/theme.ts:114`) and is only comparable over `bg.canvas`. Quote every pair.
  - **EDGE:** **tolerance is zero** — exact trimmed string equality, never rounded; a one-channel difference (`rgb(31, 31, 31)` vs `rgb(30, 30, 30)`) is a FAIL and is quoted. **`(empty)` on either side makes the comparison VOID, never a PASS** (G-469): the fixture prints `(empty)` and appends `degraded=<csv>`; "the transport sent nothing" and "the app painted nothing" must never look alike. A child painting its card over a backdrop of its own choosing is outside the guarantee and must not be used for this row.
- [ ] **F-8.8 (R-2.1) [live][NEW] — parity, DARK, with the positive discriminators.** Same read set and the same **backdrop stipulation** as F-8.7, with preset `dark`.
  - **EXPECTED:** C1/C2/C3 hold exactly as in F-8.7 (every slot non-empty on both sides, zero tolerance); `colorScheme=dark`; **and** `bg.canvas` **differs** from the F-8.7 value **and** `painted.surface` differs from F-8.7's (so the appearance really travelled).
  - **EDGE:** `(empty)` on **either** side ⇒ **VOID, never PASS** (stated here explicitly, not only in F-8.7). `colorScheme=dark` while `bg.canvas` is the light value is a FAIL of the derived scheme (`themeCapture.ts:112-116`). A dark reading **equal** to the light reading is a FAIL of the transport, not a coincidence.
- [ ] **F-8.9 (R-2.1) [live][NEW] — parity, NON-DEFAULT ACCENT.** Choose an accent that is provably not `light-default`'s: quote `accentPrimary` for `light-default` from `app/types/theme.ts:238…` and for the chosen built-in preset from its own record; **or** set `input[aria-label="Primary color"]` to a value ≠ the preset's.
  - **EXPECTED:** `accent.default` (C1) **and** `painted.accentFill` (C2) **and** `painted.tintChip` (C3) are equal host↔child and non-empty, **and** the accent readings differ from the F-8.8 state's. Quote all three values (light-default accent, chosen accent, child reading).
  - **EDGE:** `(empty)` on **either** side ⇒ **VOID, never PASS** (stated here explicitly). A Doom palette engaged is a distinct state — record which palette governed and re-drive outside Doom mode. An accent that coincides with the default proves nothing: quote both source values.

- [ ] **F-8.10 (R-2.1) [live][NEW] — the accent reaches an OPEN app with no reload.** With the app open, record the readout's `mount=`, `loaded=` and its `accent.default` / `painted.accentFill`; change the accent on the host; re-read within **≤ 10 s** (the line republishes every second).
  - **EXPECTED:** `accent.default` and `painted.accentFill` become the new value **and `mount=` is unchanged** — that unchanged `mount=` is the proof of *"without reloading it"*. No `FAIL RELOAD …` line.
  - **EDGE:** a change visible only after a reload is a FAIL, and `mount=` shows it (a new `mount` ⇒ the app reloaded). A republish of the **same** value is a FAIL of the apply. The `fredo-theme-change` **listener** half is `logic-verified` against `bootstrap.js:160-169` and pre-authorized as such — never upgraded to PASS on a listener never installed (the child-inject path is a Toolsmith item, non-gating), and the docs may not promise the event (UI/UX overclaim 11).
- [ ] **F-8.11 (R-2.2 / NFR-5) [static][NEW] — no author-supplied colour values, anywhere.** Four scans, comment/string-stripped, allowlist `transparent` / `inherit` / `currentColor` / `none`.
  - **EXPECTED (all zero hits, with each scan's file count and hit count stated):** (a) the **exam's own authored** `${WORK}/my-app/**`; (b) the committed parity fixture `.opencode/tests/installable-apps/fixtures/theme-parity/**`; (c) `packages/fredo-theme/dist/**` — every emitted value is a `var(--…)` or a `color-mix()` over vars; (d) the doc's examples.
  - **EDGE:** this row is what makes F-8.7…F-8.9 **non-vacuous** — a fixture that hardcodes the values it "reads" becomes impossible. `var(--accent-primary)22` (an alpha-append onto a `var()`) is invalid CSS and a FAIL of (c). Named colours (`red`, `white`) are literals; `transparent` is not. **This row says nothing about whether a `var()` reference is CORRECT**: "no literals" is satisfied by a wrong `var()`/expression too, and the alias class is exactly where that hides — `F-8.23` owns it. Bind both; neither answers for the other.

- [ ] **F-8.12 (NFR-1) [static][NEW] — additive within major 1, both directions.** (a) compare `packages/fredo-theme/dist/tokens.json`'s `varName` set with `app/theme/contract/tokens.ts`'s `SEMANTIC_TOKENS[].varName`; (b) compare the published `FredoAction` union with `DISPATCH_TABLE` (`dispatch.rs:87-96`); (c) compare the published `FredoRefusalCode` union with the authority vocabulary; (d) run the installer's frozen-set pin.
  - **EXPECTED:** (a) superset, with the **added** names quoted and the **removed/renamed** set **empty**; (b) eight members, **in order**; (c) six members, **in order**; (d) `cargo test --lib --locked` on `all_codes_are_exactly_the_frozen_set` green — quote the test name verbatim (G-419) and the 22 wire strings unchanged.
  - **EDGE:** a same-set **reorder** must redden (G-494) — that is why each is bound ordered. A renamed token is the additive violation even if every row still paints: quote the old and new names. **A superset passes a kit that publishes a var the host never writes** — that inverse is `F-8.24`, and the two rows are bound **together**: (a) alone can be satisfied by a name-only contract that lies.

- [ ] **F-8.13 (R-4 / NFR-4) [static][NEW] — every documented claim is checked against the product (F1b).** Read `docs/authoring-applications.md` and `.opencode/tests/installable-apps/authoring-claims.md` side by side; resolve every `satisfied-by` at the **served head**.
  - **EXPECTED:** every **normative** sentence maps to ≥ 1 claim row — the allowlist is **72 markers ⇄ 72 rows** at this tip (re-cut #3572: was `71 markers ⇄ 71 rows`; ST-5 adds `C-72` for the third-party app-mode contract in §3.1.4; the six documentation gaps (a)–(f) added C-59/C-63/C-64/C-65/C-66/C-67 and re-cut C-03/C-08/C-11/C-58; #3240 added C-68/C-69/C-70 for the declared-data limits and C-71 for AC4's authoring-documentation half; re-derive the counts from the two files, never assume them); every claim's `satisfied-by` names a `file:line` (or a named mechanism) that **exists** and whose quoted text **supports** the claim; no claim states a value the product **derives** (a resolved colour, a version number, a count) instead of the mechanism. **Plus the two closed lists, both enforced:** (a) the doc contains **none** of UI/UX's eleven overclaims (§3 of the UI/UX section — "the package ships the colours", "install `@fredo/theme` from npm", any resolved value stated as a fact, parity for an unpublished var `--footer-bg`/`--gradient-*`/`--node-*`/`--edge-gradient`/`--shadow-dialog`/`--font-family`/`--font-mono`, "`ctx.theme` is live", "read `theme.colorScheme` to choose your palette", "any two tokens combine accessibly", "a theme change has no flash", "wrapping in `color-mix()` keeps it on-contract", "these names are stable forever", "you are notified of theme changes"); (b) the **doc ⇄ contract name set is two-way** — the token names the doc's colour section carries **equal** `dist/tokens.json`'s, so an **invented** name and an **omitted** name both redden (the claim-row mapping alone passes an omission). Quote the counts: sentences, claims, resolved, unresolved, doc-names, published-names.
  - **EDGE:** a sentence with **no** row is a FAIL — that is the check. A citation that resolves but does not support the sentence is a FAIL: quote both. A claim that cannot be checked at all is a **defect of the doc**, never a pass. A claim citing a line whose text has drifted (a row citing `:70-71` for a constant now at `:100`) is the same class → quote the resolved line. `--font-mono` is sharper than the rest: the host never writes it (only `PANEL_CSS` reads it with a fallback, `scheme.rs:420`), so a sentence naming it is false at **any** theme.

- [ ] **F-8.14 (R-4) [live][NEW] — the "may not rely on" list is ENFORCED, not narrated.** (a) The F-8.7 sample (published artefacts only) loads and paints. (b) Install and open each of the three negative packages: one importing `@/shared/installed-apps/store`, one importing `apps/ui/src/applications/FredoApplicationClass`, one importing a `registerApplication()` module. (c) Read the doc's may-not-rely section. (d) Run the committed currency command — `node .opencode/tests/installable-apps/fixtures/theme-parity/build-theme-fixtures.mjs --check` at the tested commit — so the "present and current" clause is a receipt, not a memory.
  - **EXPECTED:** each negative package **installs**, and on open the **host's** `[data-testid="installed-app-failure"]` panel renders naming that app's `displayName` — **no** app UI and **no** blank window (native capture of each). The doc lists all three with a claim row each. Quote the three failure-panel reasons. **(d) CURRENCY — the round's receipt for the "present and current" clause:** `node .opencode/tests/installable-apps/fixtures/theme-parity/build-theme-fixtures.mjs --check` exits **0** and prints `DRIFT OK: 4 packages match the theme contract and this generator` (quote the command, the tested commit/tree and the `DRIFT OK` line); exit **1** naming any `(differs)` file is a **FAIL** — the round-2 symptom was a committed gate green at an earlier commit while the four vendored copies had gone stale at the tested tip.
  - **EDGE:** a package that **loads** with a `@/shared` import is a total FAIL of the list and of the two-tier boundary. The negative packages are the `theme-parity` generator's variants (ST-1 Work), one per specifier — **do not hand-roll** them, so the F-8.3 scan and the load agree. If ST-1 shipped only the positive fixture, this row is UNSATISFIABLE: report the missing artefact (ST-1), never improvise.

- [ ] **F-8.15 (R-4) [static][NEW] — the accepted limitations are stated AND true.** Read the doc's limitations section and the claim allowlist.
  - **EXPECTED:** all **nine** of NFR-4's closed list are present (own window only; cold start on first open; the module is never unloaded; no keyboard/navigation participation; no backend action of its own; own colour values forbidden; unsigned; no updates; no cross-application data), each with a claim row whose `satisfied-by` resolves. The two AC-named clauses are present **in meaning**: keyboard/navigation cites `docs/ARCHITECTURE.md:1116`; no-backend-action cites the closed eight-action set (`dispatch.rs:87-96` — `installed_app_*` absent; cross-check F-7.3 green). Quote the sentence you judged beside its citation.
  - **EDGE:** a limitation stated but **false** is a FAIL of honesty (e.g. "no data access" while the capability vocabulary exists). A limitation **omitted** is a FAIL even if nothing contradicts it. Judge **meaning**, not wording — do not fail a paraphrase.

- [ ] **F-8.16 (drift 1) [static][NEW] — `docs/ARCHITECTURE.md:1117` corrected, in BOTH directions.** (i) `grep -n 'no \`capabilities\[\]\`' docs/ARCHITECTURE.md` and `grep -n 'is \*\*#3146\*\*, not this slice' docs/ARCHITECTURE.md`; (ii) read `docs/ARCHITECTURE.md:1110-1125`.
  - **EXPECTED:** (i) each grep returns **0** hits. (ii) the limitation row now states, inside `:1110-1125`: (a) `capabilities` **is** a `manifestVersion: 1` key; (b) absent ⇒ **zero reach**, not a permissive default; (c) an installed app declares no backend **commands** — only capabilities. Check each against `manifest.rs:91-100` (8 keys, `capabilities` 8th), `mod.rs:108` (`CAPABILITY_MANIFEST_VERSION = 1`) and `dispatch.rs:87-96`; quote the doc sentence beside the source line.
  - **EDGE:** a rewrite that merely **deletes** the sentence is a FAIL — the stale row is the one an author would have read, so AC4 requires the capability truth to be **stated**. A row still presenting #3146 as future is the same FAIL. If the new prose asserts something the source does not support, that is a **new** drift: report it, do not score green.

- [ ] **F-8.17 (drift 2) [live+static][NEW] — the fixture corpus stops contradicting the parser, in BOTH directions.** (a) `node .opencode/tests/installable-apps/fixtures/build-package-fixtures.mjs --verify` then install `qa3147-bad-manifest`; (b) install `qa3146-app-a` (its manifest carries a **legal** `capabilities` object); (c) read the generator's inline `defined` array.
  - **EXPECTED:** (a) `--verify` exits **0**; the install renders `data-refusal-code="manifest_unknown_field"` **and** the `field` chip equals `package-fixtures.expected.json`'s `badManifestShape`, **and** that key ∉ `MANIFEST_TOP_LEVEL_KEYS` (quote the key set from `manifest.rs:91-100`). (b) `qa3146-app-a` installs (or is refused for a NON-manifest reason if already installed — record which) and is **never** refused `manifest_unknown_field`. (c) the `defined` array **contains** `capabilities`.
  - **EDGE:** the pre-change control, quoted: `badManifestShape` is `capabilities`, which **is** an allowed key since #3146, so the same bytes classify as `manifest_invalid_field` with `field:"capabilities"` — *"capabilities must be an object"* (`manifest.rs:628-634`). (b) already passes on the pre-change tree: it is the invariant, **not** proof the drift is gone. (c) a repaired fixture whose `defined` still omits `capabilities` lets the drift return silently ⇒ FAIL. If `build-package-fixtures.mjs` is absent, the row is UNSATISFIABLE — report the missing artefact (ST-2).

- [ ] **F-8.18 (drift 3, prior suite) [static][NEW] — the prior suite's contradiction is corrected in place.** Read `.opencode/tests/navigation-prose-retirement/regression.md` PR-5; grep it for the stale assertion; compare the two quoted strings.
  - **EXPECTED:** PR-5 re-cut in place (same id, same subject slot, **inverted** expected value): (i) it no longer asserts "no `docs/`-level authoring document exists" — the doc **exists** and PR-5 now expects it; (ii) it no longer requires `installable-apps/functional.md` to be **absent from the diff** (this spec must extend that file) — the property is that the two quoted strings are **byte-identical**, cited by **token** (`LIMITATIONS_SENTENCE` + its sentence text, and the `installable-apps` quote), not by line number; (iii) `grep -n 'No `docs/`-level authoring document exists'` over that file ⇒ **0** hits. Quote both strings.
  - **EDGE:** the stale citations are a **pre-existing** defect — `InstalledAppsSettings.tsx:70-71` is now a `client.ts` import and `installable-apps/functional.md:329` is a blank line, so PR-5(b) was undrivable **before** this spec: record that as the companion-suite defect the re-cut cures, not as this spec's regression. A re-cut that weakens (b) to "nothing to check" is a FAIL; the strings stay byte-compared.

- [ ] **F-8.19 (R-4 / NFR-6) [static][NEW] — discoverable, and no second author-facing schema.** Read `docs/README.md`'s product-documents table and diff it; grep `docs/**/*.md`.
  - **EXPECTED:** **exactly one** added table row naming `docs/authoring-applications.md` (quote it and the file's diff stat: one added line, no other table touched); and **no second hand-written manifest schema / key list / refusal table** anywhere in `docs/`, and no author-facing instruction contradicting the doc.
  - **EDGE:** a second schema copy is a FAIL even if it agrees **today** — that is the drift class F-8.17 exists for. A FAQ answer still saying "you cannot build one" is a FAIL (Sweep A's `docs/FAQ.md:38-40` disposition). A link that resolves to a missing anchor is a FAIL of discoverability.

- [ ] **F-8.20 (R-5.2) [live][NEW] — author side: `fredo-app check` names the field and the rule, and the output shape is the shipped one.** Author four package dirs in `${WORK}/` — one per case below — and run `node ${KIT}/fredo-authoring/bin/fredo-app.mjs check <dir> --json` (with `--fredo <running version>` for the engine case).
  - **EXPECTED:** (i) `displayName` **absent** ⇒ exit ≠ 0 with `{"code":"manifest_invalid_field","field":"displayName","detail":"displayName is required"}` (`manifest.rs:468-481`); (ii) `engines.fredo: ">="` ⇒ `engines_range_invalid`, `field:"engines.fredo"`; (iii) `engines.fredo: ">=999.0.0"` ⇒ `host_incompatible`, `field:"engines.fredo"`, detail naming **both** the declared range **and** the running version (`manifest.rs:929-939`); (iv) **CONTROL** — a valid manifest ⇒ exit **0**, `violations: []`. Every emitted `code` ∈ the 22 frozen wire strings (quote the set).
  - **EDGE:** a tool that fails **everything** satisfies (i)–(iii): the valid-manifest control is what makes this a test (G-469). Without `--fredo`, `check` must **state which checks it could not perform** (the range check) — quote that line; silence is a FAIL of the kit's contract. On the pre-change tree the command dies with `MODULE_NOT_FOUND` and (iv) fails ⇒ the row reddens.

- [ ] **F-8.21 (R-5.1 / R-5.2) [live][NEW] — product side: four causes, four distinct refusals, never a blank window.** Install through Settings: (a) the repaired `qa3147-bad-manifest`; (b) `qa3147-incompatible-engines`; (c) `qa3145-missing-field` (`displayName` absent); (d) an `entry_missing` package.
  - **EXPECTED:** each renders `[data-testid="installed-apps-refusal"]` (`role="alert"`, `data-refusal-code="<code>"`) whose reason equals `INSTALL_REFUSAL_COPY[code]` **and** whose detail is non-empty **and** whose field chip (present iff the error carries `field`) names the exact dotted path. The four `(code, field, detail)` triples are **pairwise different**. **No** `installed-<id>` window is created for any; the install root gains no new `<id>/`.
  - **EDGE:** two causes rendering the **same** detail is the *"generic failure"* the AC forbids — quote all four side by side. `engines.fredo` must render `host_incompatible`, **not** `engines_range_invalid` (two different author mistakes, `manifest.rs:889-898`). (c) is **ST-2's** `qa3145-missing-field` — a round without it is UNVERIFIED, never PASS (see **Required test data** #3).

- [ ] **F-8.22 (R-5.1 / R-5.2) [live+static][NEW] — the two halves agree, the doc carries the remedy, and the surface is not constant.** (i) compare F-8.20's printed `field` with F-8.21's rendered `field` for the **same** crafted manifest; (ii) read the doc's code table; (iii) with the same round, install a **valid** package.
  - **EXPECTED:** (i) the two `field` strings are **equal** — quote both. (ii) the doc's table maps each of the four codes to its **field** *and* its **remedy**, each remedy naming a change the author can make — quote the four rows. (iii) the valid package reaches the **success** strip and **no** refusal block is on screen.
  - **EDGE:** (iii) is the non-generic control — a refusal surface that always renders *something* passes (i)+(ii) and fails here. A table row with a field but **no** remedy sentence is a FAIL of R-5.2's second clause even when the code matches. **Do not** require the CLI to print a remedy: the AC puts the remedy in the doc (`manifest.rs` carries code + detail + field only).

- [ ] **F-8.23 (R-2.1 / R-2.2) [unit] — the alias class is an EXPRESSION, and a tint is never the accent.** *(Authored with the UI/UX Expert's §1 class legend; the row is QA's.)* For each of the **five name-only alias** names (`accent.subtle`, `accent.muted`, `accent.tint`, `status.errorTint`, `status.errorStrong`): read `cssVar(name)` and the `THEME_STYLESHEET` entry from `packages/fredo-theme/dist/index.mjs` / `theme.css`.
  - **EXPECTED:** every alias resolves to a **`color-mix(` expression whose operands are only `var(`** — never a bare `var(--…)`, never a literal; quote the five expressions. Then, from F-8.7…F-8.9's **same captures**, `painted.tintChip ≠ painted.accentFill` in **all three** theme states — quote the three pairs.
  - **EDGE:** an alias that returns a bare `var(--accent-primary)` passes F-8.11 (it has no literal) and **fails this row with no host-side judgement** — quoted. That is exactly the `cssVar()` defect F-8.11 cannot see. `accent.tint` is the one tint designed to host a label (the other two are translucent washes with no foreground pair) — do not bind a contrast floor to the two washes.

- [ ] **F-8.24 (R-2.1) [unit] — published-var COVERAGE: the inverse of F-8.12(a).** Render `ThemeProvider`, enumerate `document.documentElement.style`, and cross-check `packages/fredo-theme/dist/tokens.json`.
  - **EXPECTED:** every class-**A**/**D** token in `tokens.json` has its `--x` present **and non-empty** on the host document, and the five class-**N** aliases are the **only** names without their own var. Quote the counts (published names, names with a var, names without) and every miss.
  - **EDGE:** a published var that is **absent** from the host DOM reddens — that is *"the kit promised a name the product does not write"*, the one lie a name-contract package can tell while every other row is green. `--font-mono` is the standing example (the host never writes it, `scheme.rs:420` reads it with a fallback): if it appears in `tokens.json` as a published var, this row FAILS.

- [ ] **F-8.25 (R-2.2 / NFR-5) [static+unit] — the colour-literal scanner's REDDEN control.** Inject `#ff0000` into a **temp copy** of the fixture source (never the committed file), run the same scanner F-8.11 uses, then remove it.
  - **EXPECTED:** the scan reports **exactly one** violation, naming that path; with the injection removed, **zero**. Quote both runs and the temp path (under `.opencode/tmp/3145/`).
  - **EDGE:** without this, F-8.11's "0 hits" and "the scanner never ran" are the same observation — the discipline F-7.35 applies to the rendered mirror. A scanner that reports the injection **twice**, or at the wrong path, is the instrument defect: report it, do not call F-8.11 green.

- [ ] **F-8.26 (R-4 / NFR-4 / NFR-5) [static] — doc ⇄ contract, BOTH directions.** Extract the token **names** the doc's colour section carries and the names in `packages/fredo-theme/dist/tokens.json`.
  - **EXPECTED:** the two **sets are equal** — an **invented** name (in the doc, absent from the package) and an **omitted** name (in the package, absent from the doc) both redden; the section contains **zero colour literals** and **zero resolved values**. Quote both sets and their symmetric difference (which must be empty).
  - **EDGE:** a one-way check passes an overclaim; a claim-row mapping passes an omission — which is why F-8.13 binds the mapping **and** this row binds the set. A name in the doc that is a *private* custom property of the app (its own prefix, which the docs may encourage) must not be counted as a published token — say how you classified it.

## Non-functional rows

- [ ] **N-1 Security [static+live]** — the child document's policy is authored by OUR handler (`scheme.rs`) and is exactly
  `default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src ipc: http://ipc.localhost; base-uri 'none'; form-action 'none'`
  (asserted as an exact string by a `scheme.rs` unit test — quote it); `apps/tauri/src-tauri/tauri.conf.json` is **unmodified** by this spec (`app.security.csp` / `devCsp` / `withGlobalTauri: false` byte-identical to the pre-change file).
  **EXPECTED:** string equality with the authored policy; and F-2.2's rejection is an ACL error, not a CSP/network error — proving `connect-src` kept the IPC transport reachable so the refusal is the ACL's.
  **EDGE:** any `tauri.conf.json` edit is a FAIL (the CSP path is per-document, not global).

- [ ] **N-2 Integrity [static+live]** — the two integrity axes: (a) install-time — `record.json` carries `{path, sha256, bytes}` per regular file sorted by path plus an aggregate digest (read one installed `record.json` and verify each hash matches the file on disk, computed independently); (b) load-time — F-4.4's mismatch refusal.
  **EXPECTED:** every recorded hash recomputed from disk matches; the aggregate digest covers the sorted file set; a mismatch is `integrity_mismatch` with no window created.
  **EDGE:** a record that omits a file present on disk is a FAIL (an unrecorded file must never be served).

- [ ] **N-3 Performance [live]** — "first open shows loading, not frozen": during F-5.2's hang window, interact with the host (focus the launcher searchbox, type) and screenshot the child.
  **EXPECTED:** the host responds within ~1 s to each interaction while the child loads; the child paints the loading panel (not a blank frame); the host main window never shows a spinner/hang.
  **EDGE:** the host repainting but its IPC dead (window list times out) is a FAIL.

- [ ] **N-4 Failure containment [live]** — see F-4.1…F-4.6; the consolidated check is that after each failure leg, `tauri_manage_window list` answers, the host PID is unchanged, and no other app's window was closed or reloaded.
  **EXPECTED:** containment holds on every failure path (crash, timeout, integrity mismatch, corrupt record).
  **EDGE:** a failure that leaks into the host console as `Uncaught` from the child's document is a FAIL.

- [ ] **N-5 Theming (tokens, not hardcoded) [static+live]** — the HOST-authored installed-app surfaces (`bootstrap.js` loading/failure panels + the serve-time `<style>`) must contain **zero** hardcoded hex/rgb/hsl colour literals and reference only `var(--…)`; the served document's `<style>` must declare the mirror's token names/values.
  **EXPECTED:** a comment- and string-stripped scan of `bootstrap.js` yields zero colour literals (report the raw-token count too, G-419); the served `<style>` block's declarations equal the host's token set for the sample names; and the child visibly renders in the theme in F-1.4/F-1.5/F-1.6 (screenshot corroboration).
  **EDGE:** `transparent`/`inherit`/`currentColor`/`none` are allowed literals; an alpha-append onto a `var()` (e.g. `var(--accent-primary)22`) is a FAIL (invalid CSS).

- [ ] **N-6 Build hygiene [gate]** — run and quote exit codes:
  - `pnpm --filter @fredo/ui build` ⇒ exit `0`, no TypeScript errors;
  - `cargo check --locked` in `apps/tauri/src-tauri` ⇒ exit `0` with **zero** `warning:` lines;
  - `cargo test --lib --locked` ⇒ exit `0` (disclose a `cargo test` substitution if `nextest` is absent, G-282);
  - `pnpm --filter @fredo/ui test:run` ⇒ exit `0`.
  **EXPECTED:** all four green; no `#[allow(...)]` added to silence a warning.
  **EDGE:** use `run-exitcode.ps1 -Command "<cmd>"` to obtain `EXITCODE=` in this sandbox; a Rust test leg needs the dev env `Down` first (the running `fredo.exe` locks the target binary).

- [ ] **N-7 Accessibility [static+live]** — read `bootstrap.js` for the declared semantics, then read the RENDERED attributes in the child/host.
  **EXPECTED (verbatim from the names block):** `installed-app-loading` is `role="status"` `aria-live="polite"` named **"Loading <displayName>"**; `installed-app-failure` is `role="alert"` `aria-live="assertive"` with heading **"Couldn't open <displayName>"**; `installed-app-retry` is a text button **"Try again"**; `installed-app-failure-reason` carries the reason as text; host `installed-apps-refusal` is `role="alert"`. Confirm via an accessibility snapshot that each name is announced — and that the reason is never carried by colour alone.
  **EDGE:** `aria-live="polite"` on the failure panel or `assertive` on the loading panel is a FAIL (swapped politeness); a `<div>` with a click handler instead of a real `<button>` for retry is a FAIL.

## Pass / fail criteria

1. A row PASSES only when every clause of its EXPECTED is observed in the SAME round, with the
   observed values/file:line quoted. A row missing its required fixture, or whose env leg is
   blocked, is recorded **UNVERIFIED + named blocker** — never a PASS and never a silent skip.
2. **No PASS by substitution:** a static row may not be answered by a live observation of a
   neighbouring surface, and a live row may not be answered by reading source. Each row declares
   its evidence kind in brackets — honour it.
3. Every AC-N row group must be all-PASS for that AC to pass. One FAIL inside a group fails the AC.
4. `[static]` rows quote the exact file + the assertion (a grep count, an enumerations listing, a
   unit-test name). `[live]` rows quote the observable value (the `[data-qa3146-*]` line read from the
   child's a11y tree, a `getComputedStyle` string published on `[data-qa3146-theme]`, measured ms,
   window label, log line, host DOM read).
4a. **The child is read through the rendered-text mirror, never through `tauri_webview_*`.** A row
   whose line is missing, or whose `codes=` clause differs from the row's, is a FAIL; a
   `tauri_webview_execute_js` timeout against `installed-<id>` is **neither** a PASS **nor** a FAIL —
   it is the transport's known behaviour and proves nothing. **The transport itself is gated by
   F-7.35 (`qa3146-mirror-control` MUST print a `FAIL` line)** — if that control did not run, every
   mirror-based row is recorded `UNVERIFIED — instrument refused`, never PASS and never a product FAIL.
4b. **A native/UIA child read is not a live-evidence token for the audit matcher.** The verdict must
   carry, in the same round, at least one genuine **`tauri_webview_*` receipt from a REACHABLE window**
   (`main` / `app-*`) plus the `user-attachments` upload of a native child capture. With neither, the
   live leg is **refused for an instrument reason** — never upgraded to PASS on a native read alone.
5. Zero tolerances invented at test time: any numeric band in this suite is either copied from the
   Architect's names block or declared here. If a band is missing, record the measurement and
   report the gap — do not adjudicate it into a verdict.
5a. **No row in this suite uses `tauri_ipc_monitor`, and no row may be answered by one.** The monitor
   cannot witness application invokes in this build (G-3098 — `references.md:43`): the adapter issues
   its invokes through an ES-module `invoke`, which bypasses both the monitor and a runtime wrapper on
   the internal handle. F-5.5's boot leg was the only candidate and it is carried instead by the
   static setup-block read plus the two host-side absence instruments, with the named limitation
   `logic-verified — invoke not observable through the monitor in this build` pre-authorized in the
   row. An IPC capture offered as a PASS's proof is malformed on its face.
6. Every evidence artifact named in the verdict must be a **NON-DRAFT record** — the posted
   `## Tests Runs` comment or a committed/non-consumed path. A `.opencode/tmp/<issue>/` timeline draft
   (dev summary, triage plan, fix plan) is consumed by the transition and is never the record
   (G-415). Screenshots live under `.opencode/tmp/<issue>/e2e/` and are uploaded to
   `user-attachments` before the verdict.
7. **The #3146 group carries its own failability rule (G-476).** A `[NEW]` row's control is the
   committed diff named in the AC-6 preamble: revert `authority.rs` / `dispatch.rs` / `scope.rs` /
   `commands_consent.rs` (or read a tree where the shim is absent) and the row must redden — the
   fixture then records `no-invoke-shim` and F-7.15 records `manifest_unknown_field`. A green row on a
   tree without that diff is a **suite defect**, not a PASS.
8. **INERT clauses are recorded, never graded.** F-7.25 (the reinstall half of AC-1/AC-5) is INERT in
   this slice; a verdict that reports it PASS **or** FAIL is wrong in both directions. The live form
   of the same guarantee is F-7.22 + F-7.27 + F-7.7, and #3144 owns the rest.
9. **No row in this suite invokes `pg_database_reset` past a consent gate.** It is destructive; it
   appears only as a refused action (F-7.8, F-7.17, F-7.20) or as a declared capability in the
   projection (F-7.16). A round that resets the environment database to "prove" consent is a plan
   violation, not evidence.

### #3145 additions (the authoring kit)

10. **A row PASSES only when every clause of its EXPECTED is observed in the SAME round**, with the
    observed text/path/hash quoted. A missing fixture or a blocked env leg ⇒ **UNVERIFIED + named
    blocker** — never PASS, never a silent skip.
11. **The exam is scored, not narrated.** AC1's four failable conditions are scored explicitly —
    **F1a → F-8.2**, **F1b → F-8.13 + F-8.16**, **F1c → F-8.3 + F-8.4**, **F1d → F-8.1 + F-8.5**.
    A verdict that describes the exam without scoring all four is malformed on its face. **F1d is
    a VOID, not a FAIL** — a void leg satisfies nothing and must never be counted as a pass.
12. **The substitution is declared, always.** The verdict reproduces the five-row clean-machine
    table (S1–S5, in the AC-8 preamble) with the observed discharge per row. A brief-restricted run
    may **never** be described as "an outsider": the words *permission-isolated* and
    *brief-restricted* are used exactly as scored.
13. **Every absence is paired with a control that returns hits** (G-408/G-469): the denial control
    for isolation (F-8.1), the valid-manifest control for the checker (F-8.20), the success strip
    for the refusal surface (F-8.22), the positive parity sample for the may-not-rely negatives
    (F-8.14), and the legal-`capabilities` install for the corpus repair (F-8.17b). An absence
    clause with no control is an **instrument gap**, never a PASS.
14. **Every equality is non-vacuous.** Both sides of F-8.7…F-8.9 must be **non-empty** and the
    evidence must state the pair. Two empty readings are equal and prove nothing.
15. **A drift row is scored in BOTH directions** (F-8.16, F-8.17, F-8.18): the stale assertion is
    gone **and** the replacement is **true** against the source. "The file was edited" is never the
    evidence — the quoted source line beside the quoted doc/fixture sentence is.
16. **Artefact identity is single-writer** (G-446): F-8.4's installed zip is hashed **before**
    F-8.5's second pack, and the second pack goes to a **different path**. A leg that re-bundles
    over the installed artefact invalidates every row measured on it.
17. **No row may be answered by a native read alone.** The verdict carries **one genuine
    `tauri_webview_*` receipt from a reachable window** (`main` / `app-*`) plus the
    `user-attachments` upload of each native capture; with neither, the live legs are **refused for
    an instrument reason** — never upgraded to PASS, never failed as product rows.
18. **Development mode was RESERVED by #3145 and is now DISCHARGED IN PLACE by #3241 (SUPERSEDED IN
    PLACE — the reservation is not deleted, it is fulfilled).** #3145's text read: *"Development mode
    is NOT in this suite's scope. `installed_app_install_development` and the four marking surfaces
    (native title, child banner, launcher badge, settings badge) are #3241's, carrying AC 3 verbatim
    there. A row here that drives, asserts or waits on a development badge/banner/banner band is a
    plan violation: report it, do not score it."* That reservation is **spent**: AC 3 arrived as
    #3241 and its rows live in **this file, in the `## #3241` group below** (`F-10.1` … `F-10.11`).
    So a later row that drives a development badge is no longer a violation — it is either one of
    `F-10.*` (score it) or a **duplicate** of one (route it). The load-bearing half of the old rule
    survives intact and still binds every row ABOVE this group: **no #3147 / #3146 / #3145 / #3144 row
    may depend on a development marking being present or absent** — those rows must read identically
    whether or not `F-10.*` exists, because a normal install is never marked (`F-10.7`) and every
    fixture they use is installed through the ordinary path.

## Required test data

| # | Artifact | Owner | Notes |
|---|---|---|---|
| 1 | valid / no-manifest / bad-manifest / zip-slip / hash-tamper **/ incompatible-`engines.fredo` / reserved-`__fredo/`** packages + expected-output manifest | **ST-2** `build-package-fixtures.mjs` (all seven named in its Work line) | run once; record the output dir + the manifest's codes |
| 2 | probe app · lazy-trace app · crash-on-load app · hang-on-load app · **fail-once-then-mount app** | **ST-7** `build-behaviour-fixtures.mjs` (all five named in its Work line) | probe must expose `[data-probe-result]`/`[data-probe-error]`; fail-once needs the `sessionStorage` counter lever |
| 3 | incompatible-`engines.fredo` package · reserved-`__fredo/` package | **ST-2** (same Work line as the other five packages — owned, not an outside request) | needed by F-3.3 / F-3.5 — no row may PASS by substituting another family member |
| 4 | a non-default accent value and the presets `Light Default` / `Dark` | shipped (`Theme presets` select, `Primary color` input) | no fixture needed |
| 5 | host command pair `save_control_setting` + `get_control_setting` | shipped (`lib.rs` generate_handler) | the R-2.2 non-vacuity control |
| 6 | a mutable install root under `.opencode/*` | `FREDO_DATA_DIR` from the env manifest | needed for the integrity legs (F-4.4/F-4.5) |
| 7 | **the eleven #3146 capability fixtures** — `qa3146-app-a`, `qa3146-app-b`, `mission`, `orbit`, `orbit-lab`, `qa3146-consent-a`, `qa3146-consent-b`, `qa3146-no-capabilities`, **`qa3146-mirror-control` (the negative control)**, `qa3146-source-projection`, `qa3146-unknown-capability` | **QA Expert (authored WITH this suite)** — `.opencode/tests/installable-apps/fixtures/build-capability-fixtures.mjs`, committed by `tests-commit` with the suite | Run `node .opencode/tests/installable-apps/fixtures/build-capability-fixtures.mjs` **on the spec tip** (after any edit to it — a stale output dir would serve documents whose probe plan no longer matches the recorded `probeIds`); record the output dir and the printed table. It **self-checks** every archive (re-parse, CRC, manifest + `capabilities` round-trip, mount export, the exact capability defect for the two refusal fixtures, **each advertised probe id embedded in `main.js`, the rendered-mirror hooks present, the mirror control's probe knowingly false**) and exits non-zero on failure. It commits **no** hash manifest, so nothing can go stale; **determinism is proven by running it twice and quoting both `sha256` columns**. Read ids / filenames / refusal field paths / per-fixture `probeIds` from the `CAPABILITY-FIXTURES.json` it writes — never from memory. **Every openable fixture is self-driving** (see **Child evidence transport**); none of them needs `execute_js`. |
| 7a | the **child evidence instrument**: a native UIA text read of the `installed-<id>` window + a native window capture | the TESTER's host (no fixture needed) | Used by every row that quotes a `[data-qa3146-*]` line. Captures go to `.opencode/tmp/3146/e2e/` and are uploaded via `upload-evidence`. **One genuine `tauri_webview_*` receipt from a reachable window (`main` / `app-*`) is ALSO mandatory in the verdict** — a native/UIA read is not a live-evidence token for the audit matcher. The missing host-side child read/inject path is a **Toolsmith** item, non-gating. |
| 8 | the consent store at `<FREDO_DATA_DIR>/installed-apps-consent.json` (host-owned, version 1) | product (ST-2) | Written and read by F-7.20/F-7.21/F-7.22/F-7.27; the tester writes it **only** in F-7.27 leg 2 (quoting it before and after). Never edit `manifest.json` or any file in the integrity-pinned install root |
| 9 | the env database's own connection (pg port from the env manifest) | `dev-environment` env manifest (`ports.pg`) | Needed **only** for F-7.11's non-gating corroboration (row count of `feature_mission_monitor_sessions`) via the built-in Database Client. **No live row depends on it** — F-7.18 deliberately does NOT require a data-bearing high-risk success (see its pre-authorized disclosure) |
| 10 | **`packages/fredo-theme/` + the `theme-parity` fixture and its generator entry** (`dist/{index.mjs,index.d.ts,theme.css,tokens.json}`, drift gate, the positive parity app and its three negative variants — one per not-published specifier) | **ST-1** (#3145, named in its Work line) | The fixture renders `[data-testid="authoring-theme-readout"]` and its mirror line carries `AUTHORING-THEME app=<id> mount=<id> loaded=<iso> colorScheme=<light|dark>`, then the six **C1** slots as `<name>=<value>` resolved through each token's published `varName` (`bg.canvas=`, `bg.surface=`, `fg.default=`, `border.default=`, `accent.default=`, `accent.subtle=`) and the six **C2/C3** `painted.*=` slots as resolved `rgb(…)` (`painted.canvas=`, `painted.surface=`, `painted.text=`, `painted.border=`, `painted.accentFill=`, `painted.tintChip=`), with a trailing `degraded=<csv>` **only** when a slot is genuinely unresolvable. Read token names/values from `dist/tokens.json`, never from memory. **One negative variant per specifier** is what makes F-8.14 drivable — a positive-only fixture leaves that row unsatisfiable |
| 11 | **`packages/fredo-authoring/`** — `dist/index.d.ts`, `schema/fredo-app.schema.json` (generated from the Rust constants), `bin/fredo-app.mjs` (`check`, `pack`) | **ST-2** (#3145) | Invoked as `node <kit>/bin/fredo-app.mjs …` — **never** via a registry install. `check` prints `{code, field?, detail}` per violation on the **22 shipped wire strings** and exits non-zero; with no `--fredo <version>` it must **state which checks it could not perform** |
| 12 | **the repaired fixture corpus** — `qa3147-bad-manifest` with a genuinely-unknown top-level key, `defined` gaining `capabilities`, `package-fixtures.expected.json` regenerated, `README.md` §4 corrected, **plus `qa3145-missing-field`** (a manifest with `displayName` absent) | **ST-2** | F-8.17 (both directions) + F-8.21(c). `qa3145-missing-field` is a scope addition flagged in the #3145 triage `## Discussion` — it must be in ST-2's Work line or it is owned nowhere (G-409) |
| 13 | **`docs/authoring-applications.md` + `.opencode/tests/installable-apps/authoring-claims.md`** (claim → satisfied-by → REQ) | **ST-5** (#3145) | The allowlist is a **durable committed artefact** and is F-8.13's record — never a scratch note. One row per fact; `satisfied-by` cites a `file:line` or a named mechanism |
| 14 | **`.opencode/tests/installable-apps/authoring-exam.mjs`** + the scratch root `.opencode/tmp/3145/external-author/{kit,work,out}/` | **ST-6** (#3145) | Runner contract (first-greenable): `EXAM <ID> PASS\|FAIL <detail>` per check, then `EXAM SUMMARY checks=<n> failed=<n> verdict=<PASS\|FAIL>`, exit **0 iff** verdict PASS. Check ids: `INPUTS`, `DOCUMENTED-PATH`, `SPECIFIERS`, `CHECK-CLEAN`, `DETERMINISM`, `NO-NODE-MODULES`, `SELF-CHECK` (refuses to run when any input escapes the two roots). The **tester** copies the kit before dispatch (key-holder act) |
| 15 | the shipped presets `light-default` + `dark` and a **non-default** accent | shipped (`select[aria-label="Theme presets"]`, `input[aria-label="Primary color"]`, `app/types/theme.ts:238,257,…`) | Derive both accent values from `app/types/theme.ts`; never present a hardcoded hex without naming the preset it came from |
| 16 | **NO new fixture for #3241 — the development leg is an EXISTING archive driven through the other command** (`installed_app_install_development`, or the shipped `installed-apps-install-development-button` control). Reuse `qa3146-no-capabilities` (with its self-driving mirror, needed by `F-10.8`) and `qa3147-valid` (the unmarked control); `qa3147-crash-on-load` / `qa3147-fail-once` cover `F-10.2`'s failure-document and retry legs. | the **already-committed** generators (`build-capability-fixtures.mjs`, `build-package-fixtures.mjs`, `build-behaviour-fixtures.mjs`) — **no generator is edited by #3241** | The mode is **not** a manifest key, so a package cannot declare itself development and no generator can emit one. Run each generator once on the spec tip and record its output directory. `F-10.8` uses the **two-root** form (the same archive installed once normally under `<root-A>` and once in development under `<root-B>`), so **no second fixture id is added to any generator**. |
| 17 | **two isolated `FREDO_DATA_DIR` roots** under `.opencode/tmp/3241/` (`<root-A>` released, `<root-B>` development) | the **already-shipped** resolver `infrastructure::storage::boot_config::resolve_app_data_dir` / `DATA_DIR_ENV = "FREDO_DATA_DIR"` (`boot_config.rs:30`; verified at `main`) | Needed by `F-10.8` (the reach-equality pair needs the same package under two modes, and the two legs need **different roots**, so they run as **sequential boots** and each reading records its root). **#3241 adds no flag or env var** — this seam ships. There is **no `FREDO_DEV_MODE`-style env var, build flag, config key or setting**; do not search for one (G-402). |
| 18 | **the one-token equality list** — `DEVELOPMENT_MARKER_TOKEN = 'Development'` (TS) / `DEVELOPMENT_TITLE_PREFIX = "Development — "` (Rust — **re-pointed from `DEVELOPMENT_TITLE_SUFFIX` by Architect D-10a / UI/UX D-1**) / `DEVELOPMENT_BAND_SENTENCE = 'Development build — not a normally installed application.'` (Rust, S2's band text — UI/UX §1b) | product, ST-1 (the constants); rendered by ST-3/ST-4/ST-5/ST-6 | `F-10.6`'s uniformity clause compares the painted **token** across surfaces; quote the constants from source at the tested commit, never from this file. The spellings must **agree on the word**, which is why the row compares the *token*, not the whole string. **The prefix form is a correctness property:** at `INSTALLED_APP_WINDOW_MIN_WIDTH = 560.0` a 64-char `displayName` (`MAX_DISPLAY_NAME_CHARS = 64`) elides a *trailing* run off the title bar; a *leading* run is never elided. `F-10.2` quotes `DEVELOPMENT_BAND_SENTENCE` **verbatim** as its failability guard (Orchestrator C-3). All constants are read from a `spec/3244` tip — **verify against main at implementation time**. |

## Non-functional checks

Security (N-1, F-2.2, F-2.5, F-2.6) · Integrity (N-2, F-4.4, F-4.5) · Performance (N-3, F-5.5) ·
Failure containment (N-4, F-4.1…F-4.6) · Theming (N-5, F-1.4…F-1.8) · Build hygiene (N-6) ·
Accessibility (N-7, F-5.2, F-4.1) ·
**#3146 authority NFRs: fail-safe default (F-7.26) · complete mediation (F-7.27) · least privilege
(F-7.4, F-7.10, F-2.5) · diagnosability (F-7.28, F-7.15).** These four are NFRs with a named row
each; none is satisfied by the group passing as a whole.

> **NO OS SANDBOX — do not row a sandbox claim.** #3146's boundary is **authority** (which actions,
> which data), not filesystem or network confinement. The installed document keeps a reachable IPC
> transport (`connect-src ipc: http://ipc.localhost`, N-1) and only the ACL plus the dispatcher decide
> what it reaches. A row asserting process/filesystem/network isolation would be testing something
> the ACs never claim and this slice does not build.

**E-SPAN is a NAMED BLOCKER on every live row**: this feature runs no OTLP producer of its own, so a
missing PostgreSQL port is recorded once, up front, and never retried per row.

---

## #3144 — the lifecycle / management surface (AC-1 … AC-5)

> **Verification policy: `live`** (the parent suite's policy). Static/unit rows below are pins that
> make a live row attributable; they never substitute for a live leg.

### Boot, fixture and required data (read before any row)

**One env boot installs five committed packages** (no new package fixture; the generator is NOT
edited — the corpus satisfies the Done statement):

| Role | Package | State asserted | Opened? | Serves |
|---|---|---|---|---|
| A1 | `qa3147-valid` | `working` | yes | AC-1, AC-2 (turn off / turn on / turn-off-while-open), AC-3 removal |
| A2 | `qa3146-app-b` | `failing` | **no** | **AC-1 + AC-5 (the union row `F-9.1`)** |
| A3 | `qa3146-no-capabilities` | `disabled` | once (turned off) | AC-1 third state; AC-4 "shows none"; AC-5 |
| A4 | `qa3146-consent-a` | `working`, holds `high-risk.database-query` | no | AC-4 high-risk grant; AC-3 removal disclosure |
| A5 | `qa3146-app-a` | `working` | no | AC-4 ordinary-declared line, no high-risk line |

- **`qa3144-damaged-record` — the ONE named fixture of this slice (a RECIPE, not a package).**
  Definition: an installed application (carrier **`qa3146-app-b`**) whose
  `<FREDO_DATA_DIR>/installed-apps/qa3146-app-b/record.json` is **truncated to 0 bytes** after a
  successful install, with ≥2 other installed applications present and the carrier **never opened**.
  Produced deterministically with:
  ```powershell
  [System.IO.File]::WriteAllText("$env:FREDO_DATA_DIR\installed-apps\qa3146-app-b\record.json", "")
  ```
  It re-uses the mutation `F-4.5` already ships; it is **host-observable** (no `tauri_webview_*`
  reach into the child is needed).
- **Boot scoping (G-443):** the carrier `qa3146-app-b` is also a #3146 functional target (`F-7.11`,
  `F-7.13` open it). The #3144 legs run in a boot where the mutation is applied; every receipt names
  its boot. The two #3146 rows are driven in that spec's own round.
- **Exceptions (transport / audit):** every row here is observed on a **`main`-window surface**
  (the settings pane, the launcher) or via host **app-data** commands — so `tauri_webview_dom_snapshot`
  / `find_element` / `execute_js` reach it. **No #3144 row reads the `installed-*` child.** The
  verdict still carries **one genuine `tauri_webview_*` receipt from a reachable window** in the same
  round (the `testing → audit` matcher requires it); a row here is `[live]` and its observable is a
  DOM read / command result / app-data read, never a native read alone (parent suite §4b).

---

### AC-1 — one complete, truthful inventory

- [ ] **F-9.1 (AC-1 "no installed application missing" + AC-5 "rather than silently absent") [live][NEW] — the damaged-record fixture drives BOTH ACs from the host.**
  - **DRIVE (one run):** with A1–A5 installed and never opened, apply **`qa3144-damaged-record`** to A2
    (`[IO.File]::WriteAllText(...record.json,"")`). Then open Settings → **Third-party apps**
    (`[data-testid="settings-nav-installed-apps"]` → `[data-testid="installed-apps-pane"]`).
  - **EXPECTED — BOTH clauses, in the SAME capture:**
    (a) **all OTHER entries still render** — `[data-testid="installed-apps-entry"]` present for
    `qa3147-valid`, `qa3146-no-capabilities`, `qa3146-consent-a`, `qa3146-app-a`, each with its
    `data-app-state`; this is **AC-1's "no installed application missing"** and it **FAILS on the
    pre-change tree by construction** — `list_installed` propagates `?` out of
    `read_record`/`read_manifest_file` (`store.rs:392`/`:395`), so one damaged `record.json` aborts
    the whole listing (blank pane / `list-load-failed`).
    (b) **A2's row renders with `data-app-state="failing"`** — **AC-5's "rather than silently absent"** —
    with `[data-testid="installed-apps-entry-failure"]` present whose visible text **equals**
    `installedAppFailureReason('integrity_record_corrupt')` = **"Its install record is unreadable, so
    Fredo can't check its files."** (`apps/ui/src/shared/installed-apps/failureReasons.ts`, the
    INVENTORY's copy authority — Adjudication 10.4) **and** `data-failure-code="integrity_record_corrupt"`
    on that node; the `Turned off` word is absent.
    **A2's identity is asserted to the BOUND fallback (Adjudication 10.6):** `displayName` = the registry
    `id` (`qa3146-app-b`); the ` @ version` fragment **absent** (`version === ""`); the `· Fredo <range>`
    fragment **absent** (`enginesFredo === ""`); `description` key absent; `capabilities` = the fail-safe
    EMPTY projection `{declared:[],highRisk:[],consented:[]}`. Do **not** FAIL A2 for a displayName that
    is not the manifest's.
  - **THE ROW ASSERTS THE OBSERVABLE + THE INVENTORY SENTENCE + THE WITNESS CODE — NEVER
    `INSTALL_REFUSAL_COPY[code]` ON THIS SURFACE (Adjudication 10.4).** `refusals.ts` is the install/open
    copy authority and is **NO CHANGE**; the inventory's authority is `failureReasons.ts`.
    `INSTALL_REFUSAL_COPY[id_not_installed]` ("That application isn't installed any more.") rendered for
    a damaged-but-installed app is a **FAIL of this row** — and it is also what `R-10.10` pins as absent.
  - **FAILABILITY:** revert the slice — the pane shows no rows (the listing aborts), so clause (a)
    reddens. A row passing with a blank pane is the pre-change behaviour, not a PASS.
  - **EDGE:** a `failing`-row reason that reads like *"not installed"* for a **damaged but installed**
    app is a FAIL of this row (see the copy constraint in the `## QA Expert` section) — record the
    exact text and the OPEN COPY QUESTION. A second damaged app (`E-21.1`), a damaged `manifest.json`
    rather than `record.json`, and a damaged carrier that is also turned off (`E-21.3`) are edges
    probed separately.

- [ ] **F-9.2 (AC-1 / R-1.1) [live][NEW] — exactly one row per installed application, with the declared identity.**
  - **DRIVE:** on the 5-app boot, `tauri_webview_dom_snapshot` of `main` with the pane open; read every
    `[data-testid="installed-apps-entry"]`'s `data-app-id` and its visible text.
  - **EXPECTED:** exactly **five** entry rows; every `data-app-id` matches an `INSTALLED_APPS` manifest
    id **exactly once** (no duplicate, no extra). Identity text is asserted for the **healthy** rows
    (A1/A3/A4/A5) as the package's `displayName`, `id` and `version`. **A2 (unreadable record) is
    asserted to the BOUND fallback (Adjudication 10.6):** `displayName` = the registry `id`
    (`qa3146-app-b`), the ` @ version` and `· Fredo <range>` fragments **absent**, `description` key
    absent, `capabilities` = the fail-safe EMPTY projection, `state` = `failing`. Do **not** FAIL A2 for
    a displayName that is not the manifest's. Cross-check against `installed_apps_list` (host
    `execute_js`): the two id SETS are equal and ordered by id.
  - **FAILABILITY:** a listing that omits an app (the pre-change abort) or emits a row for a
    non-installed id reddens this row.
  - **EDGE:** zero-app boot → `installed-apps-empty` (`E-21.7`); an install-refused package must
    never appear.

- [ ] **F-9.3 (AC-1 / R-1.3) [live][NEW] — exactly one state WORD as text, plus `data-app-state`, plus the inventory legend.**
  - **DRIVE:** read each row's `[data-testid="installed-apps-entry-state"]` text and the row's
    `data-app-state` attribute; read the inventory region for `[data-testid="installed-apps-state-legend"]`.
  - **EXPECTED:** each row exposes `data-app-state` ∈ {`working`,`failing`,`disabled`} **and** exactly
    one visible word ∈ {`Working`,`Failing`,`Turned off`}, and the two agree. State is conveyed by
    **text**, never colour alone (NFR-a11y). **`installed-apps-state-legend`** renders exactly **one**
    muted line inside the inventory region, **iff the list is non-empty**, framing the three words as
    Fredo's *record* (Adjudication §8; owner ST-4 — the G-475 "Working read as running" mitigation).
    A row with a second state node, a colour-only cue, a missing word, or a missing/duplicated legend is
    a FAIL.
  - **FAILABILITY:** pre-change `InstalledAppEntry` carries no `state` at all → `data-app-state`, the
    word and the legend all redden (the legend does not exist pre-change).
  - **EDGE:** an empty list renders **no** legend (the legend is not an always-on banner).

- [ ] **F-9.4 (AC-1 / R-1.4) [live][NEW] — precedence `disabled > failing > working`.**
  - **DRIVE (the order is mandatory):** while A3 is **enabled**, record a host refusal for it — mutate a
    byte under `<FREDO_DATA_DIR>/installed-apps/qa3146-no-capabilities/files/`, attempt an open from the
    launcher (refused) — and confirm A3's row reads `Failing`; **then** turn A3 off (`F-9.5`); then
    re-read the pane.
  - **EXPECTED:** A3's row reads **`Turned off`** (`data-app-state="disabled"`), NOT `Failing`.
  - **WHY the order:** a **disabled** application's open records **NO** outcome (the disabled gate
    returns before `resolve_open_target`), so a failure cannot be recorded while it is off — recording
    the failure first is the only recipe that reaches the both-states case.
  - **FAILABILITY:** a `state_for` that keys `failing` above `disabled` reddens this row.
  - **EDGE:** a failing app turned off then on must read `failing` again (the failure is retained).

---

### AC-2 — turning off works, and is reversible without restarting Fredo

- [ ] **F-9.5 (AC-2 / R-2.1) [live][NEW] — a turned-off application cannot be opened or run, and the launcher stops offering it.**
  - **DRIVE:** click `[data-testid="installed-apps-disable"]` on A1 (accessible name
    **"Turn off <displayName>"**); then from `main` call
    `installed_app_open{appId:"qa3147-valid"}`; then `tauri_manage_window action="list"`; then open the
    launcher and read `[data-testid="launcher-installed-apps-section"]`.
  - **EXPECTED (three independent channels — G-500; a code alone is not a diagnosis):**
    (1) A1's row flips to `Turned off`; (2) `installed_app_open` is **refused** with the **reused**
    `id_not_installed` (R-8.2 — **no 23rd code**); (3) `tauri_manage_window list` shows **no**
    `installed-qa3147-valid` window; (4) the host log carries the refusal for that call; (5) the
    launcher section no longer lists `[data-testid="launcher-installed-app"][data-app-id="qa3147-valid"]`
    (ST-5's `filterInstalledApps` drops `state==='disabled'`).
  - **Do NOT assert the refusal's SENTENCE** — only the code + the observable (the plan discloses the
    reuse; no surface offers Open for a disabled app).
  - **FAILABILITY:** pre-change there is no disable command — the row cannot run (a `[NEW]` row whose
    precondition does not exist pre-change is declared, not discovered); with the disable gate absent,
    the open would create a window and clause (3) reddens.
  - **EDGE:** a launcher that hides a **`failing`** app is a FAIL of `F-9.14`, not a PASS here.

- [ ] **F-9.6 (AC-2 / R-2.2) [live][NEW] — turning off closes an open window, and the neighbours keep working.**
  - **DRIVE:** open A1 from the launcher (record its `installed-qa3147-valid` window and the host PID);
    open a second app; then turn A1 off from the pane.
  - **EXPECTED:** A1's window is **gone** from `tauri_manage_window list`; the host **PID is unchanged**;
    the second app still renders and responds; the pane keeps rendering.
  - **FAILABILITY:** a disable path that only writes state and leaves the window open reddens this.
  - **EDGE:** turn off while A1 is mid-load; turn off while another app is open (both must not disturb
    the other app).

- [ ] **F-9.7 (AC-2 / R-2.3) [live][NEW] — turning back on allows it to be opened again, with NO Fredo restart.**
  - **DRIVE:** continue from `F-9.5`: record the host PID; click
    `[data-testid="installed-apps-enable"]` ("Turn on <displayName>"); open A1 from the launcher.
  - **EXPECTED:** the row flips back to `Working`; the launcher offers A1 again; `installed_app_open`
    **resolves** and the `installed-qa3147-valid` window renders `[data-testid="installed-app-root"]`;
    the host **PID is unchanged** across the whole off→on leg (no restart).
  - **FAILABILITY:** a disable that requires a restart, or an enable that neither clears the state nor
    re-opens, reddens this row.
  - **EDGE:** enable an app that is also `failing` → must read `failing`, not `working`; enable twice →
    idempotent `Ok`, no refusal code.

- [ ] **F-9.8 (AC-2 / R-2.5) [live][NEW] — turning off mutates nothing (equality, non-vacuous — G-469).**
  - **DRIVE:** BEFORE `F-9.5`'s disable, and AFTER it, hash every file under
    `<FREDO_DATA_DIR>/installed-apps/qa3147-valid/**` (`Get-FileHash -Algorithm SHA256`) and the whole
    `<FREDO_DATA_DIR>/installed-apps-consent.json`.
  - **EXPECTED:** the digests are **byte-identical**; the row names the **resolved absolute** registry
    path it hashed and prints **both** digest readings. The instrument must **hard-fail on an absent
    input** (a missing path is an error, not a zero), refuse a blank pair, and demand two **non-empty**
    readings naming the same subject.
  - **CONTROL:** after the comparison, touch one file under `files/` and re-hash — the digests MUST now
    differ (proves the instrument can fail).
  - **FAILABILITY:** a disable that rewrites `record.json`, drops grants, or touches stored data
    reddens this. A consent file absent on a zero-capability app is recorded as "absent before AND
    after" — never blank-equals-blank.

---

### AC-3 — removal is explained before it happens, and honoured

- [ ] **F-9.9 (AC-3 / R-3.1, R-3.2) [live][NEW] — the disclosure precedes the confirmation, and the data outcome matches what was shown.**
  - **DRIVE:** read A4's declared tables from the host with
    `application_data_read {ref:{applicationId:"qa3146-consent-a", table:"<declared>"}}` (record the
    row count); click `[data-testid="installed-apps-remove"]` on A4; read the dialog **before**
    confirming; then click `[data-testid="installed-apps-remove-confirm"]`.
  - **EXPECTED (the Done statement's comparison — shown statement vs observed data):**
    (1) `[data-testid="installed-apps-remove-dialog"]` renders (role=`alertdialog`,
    `aria-modal="true"` — RE-CUT by #3498 ST-3; the shipped `role="dialog"` is RETIRED), its initial
    focus is `[data-testid="installed-apps-remove-cancel"]`, the title hook
    `[data-testid="installed-apps-remove-title"]` reads `Remove <displayName>?`, and
    `[data-testid="installed-apps-remove-disclosure"]` renders **and nothing is removed yet**;
    (2) the disclosure states the stored data is **kept**; (3) the call returns
    `InstalledAppRemovalOutcome` = `{removed:true, dataKept:true, dataTables:[…]}`; (4) the SAME
    `application_data_read` still returns the same rows. Quote the disclosure text **and** the two
    read results.
  - **Do NOT re-read the sentence's wording as the pass condition** — the comparison (shown vs
    observed) is the condition (architect §3).
  - **FAILABILITY:** pre-change there is no remove path; with a destructive implementation,
    `dataKept===false` and (4) reddens.
  - **EDGE:** `[data-testid="installed-apps-remove-cancel"]` leaves the app present and every file
    unchanged; an app declaring zero tables → `dataTables: []` and the disclosure still states keep.

- [ ] **F-9.10 (AC-3 / R-3.3) [live][NEW] — after removal the application is gone from every place it could be opened.**
  - **DRIVE:** after `F-9.9` confirms, read the pane and the launcher; from `main` call
    `installed_app_open{appId:"qa3146-consent-a"}`; list the registry dir.
  - **EXPECTED:** `[data-testid="installed-apps-entry"][data-app-id="qa3146-consent-a"]` **absent**;
    `[data-testid="launcher-installed-app"][data-app-id="qa3146-consent-a"]` **absent**; the open is
    refused `id_not_installed` and no `installed-qa3146-consent-a` window exists;
    `<FREDO_DATA_DIR>/installed-apps/qa3146-consent-a/` no longer exists.
  - **FAILABILITY:** a removal that only hides the row but leaves the registry dir (so an open still
    succeeds) reddens this row.

- [ ] **F-9.11 (AC-3 / R-3.4) [live][NEW] — a removal that cannot complete leaves the app present OR absent, never half.**
  - **DRIVE (induction lever — G-275/G-300):** install A4; hold an exclusive handle on a file under
    `<FREDO_DATA_DIR>/installed-apps/qa3146-consent-a/files/` from a background PowerShell
    (`[IO.File]::Open($f,'Open','Read','None')`, kept open), then click Remove and confirm.
  - **EXPECTED (the disjunction + the half-state prohibition):** afterwards, the pane shows A4 either
    **fully present and listed** (a pre-rename failure) or **fully absent** (a post-rename failure —
    the architect's binding recovery, with debris under
    `<app_data_dir>/installed-apps-removing/`). Never: a row with a broken identity, a duplicate row,
    or a surviving `installed-qa3146-consent-a` window. The surface reports a **named** refusal
    reusing `io_error` (frozen vocabulary — **no new code**). Quote the code and the pane's row set.
  - **FAILABILITY:** a half-removed state (dir partly deleted, row still listed, open still possible)
    reddens this row.
  - **EDGE:** release the lock and re-try Remove → it completes and the debris is swept; two removals
    in sequence sweep the prior debris. **If the file lock does not induce a failure in this build,
    record the observed outcome and mark the row `UNVERIFIED — lever did not induce`; never a silent
    PASS.**

---

### AC-4 — grants are visible, including high-risk ones

- [ ] **F-9.12 (AC-4 / R-4.1, R-4.2, R-4.4) [live][NEW] — every declared capability is shown in user-facing terms, and a high-risk grant is distinguishable from ordinary ones.**
  - **DRIVE:** open the pane; read A4's consent row and A5's consent row. (For A4, ensure
    `high-risk.database-query` is granted via the shipped `installed-apps-consent-grant` control, then
    re-read.)
  - **EXPECTED:** for A4 — one capability line per declared id inside
    `[data-testid="installed-apps-consent-row"][data-app-id="qa3146-consent-a"]`, each carrying
    `data-capability="<id>"` + `data-capability-class="high-risk"`, each with a user-facing sentence;
    the **granted** id is marked **allowed in TEXT** (the chip word `Allowed`). For A5 —
    its declared `data.tables` line carries `data-capability-class="ordinary"`, has **no**
    grant/revoke control, and is **not** rendered as a grant. **`data-consent-state`** on A4's row
    reads `allowed` (all high-risk consented) or `not-allowed` (some unconsented); on **A5's** row it
    reads **`none`** (no high-risk — the shipped `highRisk.every(consented)` on an empty array yields
    the misleading `allowed`, so an ordinary-only app reporting `allowed` is a FAIL; Adjudication 10.2).
    Quote each line's `data-capability`, `data-capability-class`, `data-consent-state` and visible text.
  - **FAILABILITY:** the pre-change pane filters to `highRisk.length > 0` and renders **only** the
    high-risk half (`InstalledAppsSettings.tsx:263-266, 493-566`) — A5's ordinary line is absent, so
    the ordinary half of this row reddens pre-change.
  - **EDGE:** two high-risk ids where only one is granted; a copy that differs only by chip colour (a
    FAIL of the NFR-a11y clause).

- [ ] **F-9.13 (AC-4 / R-4.3) [live][NEW] — an application holding no high-risk grant shows none, and a zero-capability app shows the empty line.**
  - **DRIVE:** open the pane; read A3's and A5's rows/section.
  - **EXPECTED:** A3 (zero-capability) shows **no** `data-capability-class="high-risk"` line and renders
    `[data-testid="installed-apps-grants-empty"]` — text **`GRANTS_EMPTY_LINE` = "This application asked
    for no access."** — **inside its own
    `[data-testid="installed-apps-consent-row"][data-app-id="qa3146-no-capabilities"]`** (Adjudication
    10.1: the section renders when the list is **settled and `entries.length > 0`**, every entry gets
    **one** consent-row, a row whose app declares nothing renders `grants-empty` — assert the line
    **scoped to A3's row**, never as a bare pane-level node with no anchor); A3's `data-consent-state`
    reads **`none`**. A5 shows an `ordinary` line, **no** high-risk line, and `data-consent-state="none"`.
  - **FAILABILITY:** a section that renders a high-risk entry for either reddens this row; so does an
    ordinary-only app reported as `data-consent-state="allowed"` (Adjudication 10.2).
  - **EDGE (RE-CUT by #3144, G-374):** when **no** installed app declares high-risk the section is still **present** (its gate is a settled non-empty list — Adjudication 10.1), one row per application, with **no** `data-capability-class="high-risk"` line anywhere; a zero-declaration app still renders its `installed-apps-grants-empty` line inside its own row. The section is absent only in the loading / empty / `list-load-failed` states. The shipped `F-7.16` "absent when nothing declares high-risk" rule is SUPERSEDED (F-7.16 is re-cut the same way).

- [ ] **F-9.19 (NFR a11y — the action-refusal surface) [live][NEW] — a refused management action is reported and never wedges a control.**
  - **DRIVE:** induce a management-action refusal (e.g. `installed_app_disable{appId:"qa3147-does-not-exist"}`
    ⇒ `id_not_installed`, or a disable whose write fails), then read the pane.
  - **EXPECTED (sentence RE-CUT by #3144, G-374 — the copy-honesty ruling governs):** `[data-testid="installed-apps-action-refusal"]` renders (`role="alert"`) carrying
    `data-refusal-code`; the CODE is the frozen vocabulary (**no 23rd code**, R-8.2); the SENTENCE is the
    management context's own — `managementRefusalCopy(code)`, i.e. `MANAGEMENT_REFUSAL_COPY_OVERRIDES`
    for `io_error` → "Fredo couldn't complete that change." and `id_not_installed` → "That application is
    no longer in the installed list.", every OTHER code keeping its shipped `INSTALL_REFUSAL_COPY`
    sentence (the ONE refusal slot — Adjudication 10.7). **It MUST NOT render the install-time
    `INSTALL_REFUSAL_COPY` sentence for `io_error` ("Fredo couldn't finish that install.") or
    `id_not_installed` ("That application isn't installed any more.")** for an application that IS
    installed — R-10.10; the legacy "the sentence comes from the shipped `INSTALL_REFUSAL_COPY`" reading
    is SUPERSEDED. **every control is re-enabled** (no control is left disabled). A surface
    that disables the Remove/Disable control "while it works" and never re-enables it on failure is a
    FAIL.
  - **FAILABILITY:** pre-change there is no management control, hence no refusal surface.

- [ ] **F-9.20 (NFR a11y + theme) [live+static][NEW] — real buttons, accessible names, text-not-colour state, tokens only.**
  - **DRIVE (live):** on `main`, read the rendered attributes of `[data-testid="installed-apps-disable"]`
    / `-enable` / `-remove`; tab to each; read the state word and the failure line.
  - **EXPECTED (live):** each is a real `<button>` (Chakra `Button`), **keyboard-reachable** in DOM
    order, with the accessible name **"Turn off <displayName>"** / **"Turn on <displayName>"** /
    **"Remove <displayName>"**; the state word and the failure text are rendered **text** (never a
    colour-only cue, never a `title`-only cue). The dialog's own controls (`·remove-confirm`,
    `·remove-cancel`) are real buttons with their visible names ("Remove application" / "Cancel"),
    the dialog is labelled through the primitive-generated title id (`aria-labelledby` = the id of
    the element carrying the `installed-apps-remove-title` hook — the
    `installed-apps-remove-dialog-heading` element id and `REMOVE_DIALOG_HEADING_ID` are RETIRED by
    #3498 ST-3), and it traps focus, initial focus on Cancel, and on Cancel/Escape the dialog's
    trigger is the connected `installed-apps-remove` control; on a successful removal the parent
    re-points the dialog's `triggerRef` to the next row's toggle, else
    `installed-apps-install-button`, before closing (the rAF hand-off stays as the idempotent
    safety net).
  - **EXPECTED (static — `Read`/`Grep`, `run-exitcode.ps1`):** the changed files
    (`InstalledAppsSettings.tsx`, the NEW `RemoveInstalledAppDialog.tsx`, and ST-3's
    `capabilityRefusals.ts` additions) contain **zero** hex/rgba/hsl literals; tints go through
    `tint('var(--…)', n)`; **no alpha-append onto a `var()`** (`var(--x)22` is invalid CSS). Run
    `pnpm --filter @fredo/ui build` ⇒ exit 0. No new token and no new colour; if a contrast ratio
    needs computing, the design changed — report it, do not adjudicate a floor (G-235 control = the
    untouched limitations block).
  - **FAILABILITY:** a control that is a clickable `<div>` (no name, not focusable) reddens the live
    clause; a hardcoded colour reddens the static clause.

---

### AC-5 — a bad neighbour stays a bad neighbour

- [ ] **F-9.14 (AC-5 / R-5.1, R-5.2) [live][NEW] — Fredo starts normally with a failing and a turned-off app, and other apps work.**
  - **DRIVE:** with A2 `failing` (damaged) and A3 `disabled` installed, (re)start Fredo; then open A1
    from the launcher (or re-open the pane).
  - **EXPECTED:** Fredo **starts normally** (main window renders; `tauri_read_logs` shows no
    `Error:`/`Uncaught`/`Maximum update depth exceeded`); A1 opens and renders `installed-app-root`;
    A2's row reads `Failing` and A3's reads `Turned off` in the inventory.
  - **FAILABILITY:** a startup that aborts (or blocks) on a damaged/disabled app reddens this row.
  - **EDGE:** a **`failing`** app must remain **openable** from the launcher (architect note 5: its
    own window renders the failure + Retry) — the row must NOT assert the launcher hides a failing app.

- [ ] **F-9.18 (AC-5 / R-5.4) [live][NEW] — a host-refused open is visible as `Failing` on the next inventory read.**
  - **DRIVE:** with A1 installed, mutate one byte under `<FREDO_DATA_DIR>/installed-apps/qa3147-valid/files/`
    (the `hash-tamper` recipe), attempt to open A1 from the launcher (refused `integrity_mismatch`),
    then re-open the pane.
  - **EXPECTED:** A1's row now reads **`Failing`** (`data-app-state="failing"`). Restore the byte and
    open successfully → the next read clears the failure (`working`).
  - **FAILABILITY:** a listing that never consults the recorded `lastFailureCode` leaves A1 `working`
    and reddens this row.
  - **EDGE:** the refused-open state survives a Fredo restart; two refusals keep the row `Failing`.

---

### Pins (corroboration — never a substitute for a live leg)

- [ ] **F-9.15 (Rust unit) [unit][NEW] — the lifecycle module's pins.**
  - **DRIVE:** `cargo test --lib --locked lifecycle` from `apps/tauri/src-tauri` (disclose a
    `cargo test` substitution for `nextest`, G-282); quote each test name.
  - **EXPECTED:** pins for (a) `state_for` precedence `disabled > failing > working`; (b) the
    fail-closed read — a missing / corrupt / unknown-version `installed-apps-state.json` reads as
    "nothing disabled, nothing failed" (it can only ever REMOVE a refusal, never create reach, and can
    never hide an application); (c) the atomic tmp+rename write. Quote the assertions.
  - **FAILABILITY:** pre-change the module does not exist → the target does not compile.

- [ ] **F-9.16 (wiring) [static][NEW] — the three commands are registered, manifested and granted; the vocabulary is unchanged.**
  - **DRIVE (`Read`/`Grep`):** `apps/tauri/src-tauri/src/lib.rs` (`generate_handler`),
    `src/runtime/command_manifest.rs`, `permissions/app/default.toml`,
    `src/applications/installed_apps/mod.rs`.
  - **EXPECTED:** `installed_app_disable`, `installed_app_enable`, `installed_app_remove` each appear in
    all three wiring points (a missing one reddens the shipped `command_manifest.rs:258-348` guards);
    `InstalledAppRefusalCode`'s `ALL` is still **exactly 22** (quote the count); the authority
    vocabulary is still **exactly 6**; `capabilities/installed-app-commands.json` carries the ordered
    8-entry named companion-host permission set re-cut by Spec #3502 (F-2.5 / F-7.4). Run
    `cargo check --locked` ⇒ exit 0.
  - **FAILABILITY:** a 23rd refusal code reddens this row **and** `R-8.2` — the pre-change tree carries
    22, so the count assertion is failable in both directions.

- [ ] **F-9.17 (the listing never aborts) [unit][NEW] — `list_installed_resilient` emits a `Failing` row for an unreadable record/manifest.**
  - **DRIVE:** `cargo test --lib --locked list_installed_resilient`; quote the test name(s).
  - **EXPECTED:** a fixture whose `record.json` is truncated (and, in a second case, whose canonical
    `manifest.json` is unreadable) yields a `Failing` entry row (never an `Err` that aborts the
    listing); a healthy sibling in the same fixture set is still returned. This is the **unit twin** of
    the live `F-9.1`.
  - **FAILABILITY:** the pre-change `list_installed` returns `Err` for the damaged fixture (the `?` at
    `store.rs:392`) — the test cannot even assert a `Failing` row there.

---

## Pass / fail criteria (ADD to the parent suite's list — do not replace it)

19. **`F-9.1` is scored as ONE row with TWO clauses.** A PASS requires **both** "the other rows still
    list" (AC-1) **and** "the damaged app shows `failing`" (AC-5) observed in the same capture. Half a
    pass is a FAIL: a blank pane satisfies neither, and a pane that lists only the healthy apps fails
    clause (b).
20. **A reused refusal code is asserted as a CODE, never as a SENTENCE** (`F-9.5`, `F-9.11`). A row
    that passes by asserting copy that misdescribes the condition (a "not installed" claim about an
    installed-but-disabled or installed-but-damaged app) is malformed on its face.
21. **The damaged-record case is NOT the in-document-failure limitation.** A verdict that records
    "host-observable `failing` not drivable" is wrong — it is drivable and `F-9.1` drives it. The
    named limitation covers only an in-document `mount()` failure / the 10 s watchdog.
22. **`F-9.8` is an equality that must not be vacuous** (G-469): two switched-off or two empty readings
    are not a pass; the row prints both digests, the resolved path, and the touching control's outcome.
23. **The `F-9.5`/`F-9.7` pair is one leg:** the "no restart" clause is proven by the host **PID**
    being unchanged across the off→on cycle; two independent boots do not prove it.
24. **The honest copy module is pinned by ABSENCE, not by a passing read (`R-10.10`).** The inventory
    context must NOT render `INSTALL_REFUSAL_COPY`'s install-time sentences for `io_error`
    ("Fredo couldn't finish that install.") or `id_not_installed` ("That application isn't installed
    any more."). The row fails **loudly** if a later unification reintroduces either — and because the
    two contexts assert **different claims** (a refused *package* vs an unreadable *installed app*),
    this is one source per claim, never a second source of truth for one claim.
25. **`data-consent-state="allowed"` is never accepted for an app with no high-risk capability**
    (`F-9.12`/`F-9.13`; Adjudication 10.2). The value is `none` iff `highRisk` is empty; a row that
    passes an ordinary-only app reporting `allowed` asserts a false security claim — the sibling-lie
    class.

### #3241 additions (development mode — AC 3)

26. **The aggregate row is not answerable by a per-surface matrix.** `F-10.6` is scored on **one
    continuous observation** of both builds across all five hooks. Readings gathered across separate
    boots, or across a close/reopen, are **supplementary** (`F-10.1`…`F-10.5`) and never satisfy
    `F-10.6`. A verdict that presents five green cells from five boots as the G-424 aggregate proof is
    malformed on its face.
27. **An absence over the surface SET needs an instrument per surface and a marked control**
    (G-469). `F-10.7` states the resolved set (the plan's executed searches), the instrument that
    reads each, and requires a **development build marked in the same round**. A blank/absent read on
    any surface is a **FAIL**, never a silent zero-equals-zero; a row with no marked control is
    **UNVERIFIED**, never PASS.
28. **`F-10.9` is `[static]`, and driving it is a FAIL in both directions.** A prove-a-negative may
    not be answered by a launch, and a live row in this group may not be answered by reading source
    (criterion 2 restated for this group). Its zero-greps carry a positive control so the zero is a
    reading.
29. **The reach-equality leg asserts UNIFORMITY, not a cause** (G-501). `F-10.8` compares the refusal
    **code** and the **`detail`** byte for byte across the two modes and requires them **equal**. A
    row, or a verdict, that demands a per-cause distinguishing message behind that refusal is wrong in
    both directions — the product's non-disclosure contract forbids it. Two independent channels
    (`[data-refusal-code]`/`[data-refusal-json]` and the `[data-call-log]` entry) must agree (G-500):
    one channel alone cannot diagnose.
30. **The uniformity clause is TOKEN CONTAINMENT, never cross-surface string equality.** `Development`
    appears verbatim, with that exact capitalisation, **as a whole word** on every painted surface — the
    whole text on S3/S4, a **leading run** on S1, the **leading phrase** of the band sentence on S2. S2
    necessarily paints a fuller sentence than a chip can hold, so a row asserting literal equality across
    surfaces is **unsatisfiable and fails a correct build**. A *different word* for this fact (`Dev`,
    `devel`, `WIP`, `Preview`, `unverified`) is a **FAIL**, never a wording nit. **The spoken channel is
    exempt from the capitalisation rule:** S4's composed accessible name carries `development build` in
    lower case (a mid-name capital can be spelled out by some readers); the uniformity claim governs
    **painted** surfaces only. Conversely, **colour-only** marking is a FAIL of every painted row — the
    token must be readable as text.
31. **The S5 carrier is a log line, never a span.** No row in this group may be answered by a
    `telemetry_spans` query for the `installed-app serve` identification (it is `tracing`, not OTLP),
    and none may substitute a `telemetry_logs` read (the live gate refuses it). S5's admissible
    live-evidence token is the reachable-window `installed_apps_list` receipt; the serve-line grep is
    quoted corroboration.

## #3241 — development mode is unmistakably development (AC 3)

> **Verification policy: `live`** (the parent suite's policy). AC 3's marking is a **rendered, runtime
> observable on five hooks** and its reach-equality leg is a **live refusal**, so the plan's policy is
> `live` and the live receipts are the suite's live webview / native-capture receipts. **One row is
> `[static]` by construction and must never be driven live: `F-10.9`.** Its clause is *"development
> mode adds no NEW reach"* — a prove-a-negative / static-config AC (G-408) — and it is read from
> source/config plus the committed gate wrapper (`run-exitcode.ps1`), **never** by driving the very
> surface the AC says does not exist. A verdict that answers `F-10.9` with a launch probe is
> substituted, not passed.
>
> **AC 3 verbatim (immutable — coverage may be added, never narrowed, G-411):**
>
> > **3. Development mode is unmistakably development.** WHEN an application is loaded in development
> > mode, THEN it is continuously marked as a development build everywhere it can be identified, and a
> > user cannot mistake it for a normally installed application; a normal install is never marked as
> > development.
>
> **The marking surfaces are this product's instantiation of the AC's four identifying categories.**
> The **SET**, not a count (G-271), and it is **derived** — the Architect's executed searches A
> (every renderer of the installed registry), B (every host-side identification of a running
> installed application), C/C′ (every element on the two painted surfaces) and D (every producer of
> the projection) produced exactly these five hooks, and the sweeps are recorded verbatim in the
> plan so they can be re-run (G-444). **The five are the surface list `F-10.7` sweeps.**
>
> | Hook | Surface | Host-side instrument that reads it | Token carrier |
> |---|---|---|---|
> | **S1** | the OS window title of `installed-<id>` | `tauri_manage_window action="list"` entry title **and** a native `GetWindowText` of the `Tauri Window` HWND (two channels, both required) | `Development — ` **leading** the `displayName` |
> | **S2** | the host-authored **fixed top band** in the served document | **native UIA text read** of the `installed-<id>` window's a11y tree + a native window capture (never `tauri_webview_*` — see **Child evidence transport**) | the word `Development` in the band's own node |
> | **S3** | the settings row | `tauri_webview_dom_snapshot` / `execute_js` on **`main`** (a REACHABLE window) | `[data-testid="installed-apps-entry-mode"]` + `data-app-mode` |
> | **S4** | the launcher entry | the same, on **`main`** | `[data-testid="launcher-installed-app-mode"]` + `data-app-mode` |
> | **S5** | the host's identification of what it serves | `installed_apps_list` from **`main`** (`entry.mode`) **plus** the `installed-app serve` trace line, grepped from the env log | `mode = released \| development` |
>
> **⚠️ S5's carrier — read this before authoring or judging any S5 clause.** The `installed-app serve`
> identification is a **`tracing` LOG line, not a span**. It is neither a `telemetry_spans` row nor a
> `tauri_webview_*` receipt, and `telemetry_logs` is refused by the live gate. So S5 binds **(a)** a
> reachable-window receipt (`installed_apps_list` from `main`, which is a `tauri_webview_*` DOM/IPC
> read of a **built-in** window) — the same instrument `F-1.2` already uses — **plus (b)** the log
> grep quoted inline as corroboration, read exactly like the suite's existing **Serve-line receipt**
> (`<env-root>/logs/dev-env-stdout.log`, current boot only). **No row here promises a
> `telemetry_spans` query for the serve line, and none may substitute one.** `F-10.5` carries this
> note in its own text.
>
> **The induction lever (G-275/G-300/G-402) — there is exactly one, and there is no env var.** A
> development build is **any committed archive installed through `installed_app_install_development`**
> (or the shipped `[data-testid="installed-apps-install-development-button"]` control). The mode is
> **not** a manifest key, so no fixture declares it and **no committed generator emits a "development
> package"** — the dev leg is the same archive driven through the other command. **`FREDO_DATA_DIR`**
> (`infrastructure::storage::boot_config::DATA_DIR_ENV`, `boot_config.rs:30`; a non-blank override wins,
> trimmed) is the shipped root override that makes the isolated legs drivable. **`FREDO_DATA_DIR`,
> `boot_config.rs:30,40-45` and `commands_install::app_data_dir` (`commands_install.rs:48`) are
> verified against `main`; the `installed_apps/**` line numbers this group cites are read from a
> `spec/3244` tip and are marked *verify against main at implementation time*.** **There is NO
> `FREDO_DEV_MODE`-style env var, build flag, config key or setting** — a tester who starts searching
> for one must stop searching and use the command's explicit `archivePath` (G-402, declared absent).
>
> **E-SPAN.** This feature runs **no OTLP producer of its own**, so the suite's existing
> `**E-SPAN is a NAMED BLOCKER**` paragraph (at the end of *Required test data*) governs every row in
> this group exactly as it governs the rest of the file. It is recorded **once**, up front, in the
> verdict; no row here hunts for, fabricates or substitutes a `telemetry_spans` query, and no row
> rests on one.
>
> **Evidence discipline.** Every artifact a row names is a **NON-DRAFT record** (G-415): the posted
> `## Tests Runs` comment or a committed / non-consumed path. Native captures are frames saved under
> `.opencode/tmp/3241/e2e/` and uploaded with `upload-evidence`, which returns a `user-attachments`
> URL — name frames in prose (**`dev-band-top`**, **`rel-band-top`**) and quote the returned URL
> wherever the frame is cited (G-104).
>
> **Fixtures used here (no new fixture, no generator edit).** `qa3147-valid` and
> `qa3147-crash-on-load` / `qa3147-fail-once` from the **already-committed** generators, and
> `qa3146-no-capabilities` from `build-capability-fixtures.mjs`. All of them are installed normally
> today, so all of them are drivable as development builds with **zero** new test data — the dev leg
> is the *other command*, not another package. Run each generator once on the spec tip and record its
> output directory, per *Required test data*.

### Per-surface rows (supplementary evidence — `F-10.6` is the aggregate proof)

- [ ] **F-10.1 (R-3.1) [live][NEW] — S1: the OS window title of a development build carries the marker, and a released build's title is untouched.**
  - **DRIVE:** install `<out>/qa3146-no-capabilities-<v>.zip` **through the development command**
    (`installed_app_install_development{archivePath:"<absolute path>"}` from `main`), then
    `installed_app_open{appId:"qa3146-no-capabilities"}`. Read the title of the `installed-qa3146-no-capabilities`
    window **twice, by two channels**: (a) the `tauri_manage_window action="list"` entry for that
    label; (b) a native `GetWindowText` of the `Tauri Window` HWND that hosts the child webview.
    Then repeat the whole leg on `<out>/qa3147-valid-<v>.zip` installed **normally** (the control).
  - **EXPECTED:** both title channels agree, and the dev build's title is
    **`Development — QA3146 No Capabilities`** — the app's `displayName` **PRECEDED BY**
    `DEVELOPMENT_TITLE_PREFIX = "Development — "` (quote the shipped constant verbatim from source at
    the tested commit, **including the trailing space after the em dash**). **The marker LEADS** —
    the Architect re-pointed the constant from `DEVELOPMENT_TITLE_SUFFIX` to
    `DEVELOPMENT_TITLE_PREFIX` (Architect D-10a, accepting UI/UX D-1) because an OS title bar elides
    the **tail**: at the window's own declared minimum width (`INSTALLED_APP_WINDOW_MIN_WIDTH = 560.0`,
    `window.rs:80`) a trailing run on a 64-char `displayName` (`MAX_DISPLAY_NAME_CHARS = 64`,
    `manifest.rs:77`) is elided off entirely, while a leading run is never elided. A title that carries
    the token only as a **suffix** is a FAIL of this row. The **released control's** title is exactly
    **`QA3147 Valid`** — no prefix, no marker token, byte-identical to today. Quote both readings and
    both channels.
  - **DATA:** the two archives above + their `displayName`s from the generators' committed
    expected-output manifests (never from memory).
  - **FAILABILITY (G-476):** the **released control in the same round** is what makes this row
    failable — a prefix applied unconditionally passes the dev clause and reddens the control; a
    prefix never applied reddens the dev clause; a prefix appended as a **suffix** reddens the dev
    clause (the position is part of the assertion). The two channels can disagree, and either reading
    being **blank/absent** is a **FAIL** (a native enumeration that returns an empty title is a
    reading of failure, never an absent read, G-469).
  - **EDGE:** reopen the SAME app after `installed_app_close` — the title must still carry the
    marker on the second document (the title is computed per open, not cached from the first). A
    window whose **label** encodes the mode is a FAIL of INV-5 (the label stays `installed-<id>`).

- [ ] **F-10.2 (R-3.2) [live][NEW] — S2: the fixed in-view band marks a development build, and is ABSENT from a released build's document.**
  - **DRIVE:** with the development build from `F-10.1` open, **natively** read the whole a11y text
    tree of `installed-qa3146-no-capabilities` (a UIA text dump, not `tauri_webview_*`) and take a
    native window capture of the window's full height. Do the same on the released control's window.
    Then two extra legs, both on the DEV-installed archive: (i) install
    `<out>/qa3147-crash-on-load-<v>.zip` through the development command and open it — the host's
    **failure document** must be marked too; (ii) install `<out>/qa3147-fail-once-<v>.zip` through the
    development command, let it fail, click `[data-testid="installed-app-retry"]` ("Try again"), and
    re-read the band on the reloaded document.
  - **EXPECTED:** the dev window's a11y tree contains a `role="note"` node whose text **BEGINS WITH**
    the marker token `Development` and reads, **verbatim**:

    `Development build — not a normally installed application.`

    — the node the Architect binds as `[data-testid="installed-app-development-banner"]` (a **host-side**
    DOM read of that testid is not available in the child, so the **UIA node + its text** is the binding
    observation; if a host-side child read path exists this round, quote the testid too). **The row is
    CONTAINMENT WITH POSITION, never equality** (Orchestrator C-3, `convergence-adjudications.md`; UI/UX
    D-17): equality would fail the compliant sentence, and S1/S3/S4 already compare a *token*, so holding
    S2 to an equality is internally inconsistent. The three guards that make this **stricter in practice**
    than the equality it replaces: **(1) POSITION** — the token is the **leading phrase**, so a band
    reading `Released; not Development` fails; **(2) the full sentence is quoted above**, so any drift is
    visible; **(3) `F-10.6`'s cross-surface token comparison is unchanged**, so a band reading `Dev`
    still reddens. Also assert the sentence makes **no unproven claim** — it must not say *unverified*,
    *unsigned*, *unsafe*, *experimental* or *temporary* (the product establishes none of those). The
    capture shows it as a **band at the TOP EDGE of the window, painted above the application's own
    content** — quote the node's text and the frame. The released control's tree contains **no** band
    node and **no** `Development` token anywhere in the tree. Leg (i): the failure document also carries
    the band (a dev build that cannot load still says it is one). Leg (ii): the band is present on the
    post-retry document (a re-serve re-emits it). Quote all four readings and state the `mount=` /
    document instance each was taken on.
  - **DATA:** the three archives; no bespoke fixture. **The child is read through the native UIA
    instrument ONLY** — every `tauri_webview_execute_js` / `dom_snapshot` / `screenshot` /
    `find_element` against `installed-<id>` returns `Request timeout after 2000ms` **against a
    healthy child too**, so a timeout is neither PASS nor FAIL (see **Child evidence transport**).
  - **FAILABILITY (G-476):** the **released control read in the same round** fails an
    unconditional banner; the DEV read fails a missing banner. **The in-flow-vs-fixed placement
    discrimination is NOT carried by this row's first paint** — a first-paint capture of either form
    shows the band at the top, so a first-paint string/silhouette assertion cannot separate them. It
    is carried by (a) `F-10.11`'s `PANEL_CSS` pin that the band rule carries `position: fixed` plus
    the ST-4 full-bleed unit control (`height:100dvh; overflow:hidden`) that reddens on the in-flow
    form, and (b) `E-22.1`, which scrolls the document and re-captures. **This row carries the
    presence/absence fact**, which is what it can fail.
  - **EDGE:** an `aria-hidden` band, or a focusable band, is a FAIL (it is the point / it is not a
    control). A band rendered inside `[data-testid="installed-app-root"]` (i.e. inside the
    application's own flow) is the placement defect — record it as such and redden `F-10.11`'s
    fixed-rule pin, do not score it here. A `failing` development build showing its failure panel
    **and** the band is intended, not a contradiction (UI/UX D-13).

- [ ] **F-10.3 (R-3.3) [live][NEW] — S3: every row of the installed list carries `data-app-mode`, and only development rows show the word.**
  - **DRIVE:** on `main`, open Settings → Third-party apps with at least one development build
    and one released install present; `tauri_webview_dom_snapshot` (or `execute_js`) of the pane.
    Read, for **each** `[data-testid="installed-apps-entry"]`, its `data-app-id`, its
    `data-app-mode`, and the presence/text of `[data-testid="installed-apps-entry-mode"]`.
  - **EXPECTED:** every row carries `data-app-mode` ∈ `released | development` (**always present** —
    a missing attribute is a FAIL, never treated as `released`); the development build's row is
    `data-app-mode="development"` **and** its `-mode` node renders exactly `Development`; the
    released row is `data-app-mode="released"` **and its `-mode` node is absent**, with no
    `Development` token anywhere in that row's text. Quote every row's triple.
  - **DATA:** the two builds; `main` is reachable, so no native instrument is needed here.
  - **FAILABILITY (G-476):** the released row **in the same round** fails a marker rendered for
    every entry; the dev row fails a marker rendered for none. A `data-app-mode` read from the
    **scope** rather than the row (i.e. a single pane-level attribute) is a FAIL — the row must carry
    its own.
  - **EDGE:** the **lifecycle** word (`Working` / `Failing` / `Turned off`) and `data-app-state` stay
    unchanged and **separate** — the mode is never folded into `STATE_WORDS` (INV-4). A mode word
    rendered **instead of** the state word reddens `F-9.3` and this row. Turn the dev build off and
    re-read: the row keeps `data-app-mode="development"` beside `data-app-state="disabled"`.

- [ ] **F-10.4 (R-3.4) [live][NEW] — S4: the launcher entry carries the marker in BOTH its painted and its spoken channel, and the released entry carries neither.**
  - **DRIVE:** on `main`, open the launcher (Ctrl+Space) with the same two builds installed;
    read every `[data-testid="launcher-installed-app"]`'s `data-app-id`, `data-app-mode`, its
    `[data-testid="launcher-installed-app-mode"]` node, **and its computed accessible name**.
  - **EXPECTED (one assertion per mode):** the development build's entry is
    `data-app-mode="development"` with the `-mode` node rendering exactly `Development`, **and** its
    accessible name is **`<displayName>, third-party app, development build`** — quote it as the driver reports it. The
    released entry is `data-app-mode="released"` with **no** `-mode` node, no marker token, **and** its
    accessible name is **`<displayName>, third-party app`** (Spec #3503 ST-3 RE-CUT — the bare
    `displayName` is the RETIRED contract this row no longer asserts). Quote all four. The entry
    is still one real `<button>`.
  - **WHY the spoken half is a clause, not a nicety:** the entry carries a COMPOSED `aria-label`
    (`appInventoryAccessibleName`, `apps/ui/src/shared/app-inventory/appInventory.ts` — **RE-CUT BY
    Spec #3503 ST-3**; verify the site against the tip at implementation time), and an
    `aria-label` **replaces** the accessible name computed from the subtree. With the bare name the
    painted `Development` chip is **never announced**, so the marking would exist on screen and not in
    the accessibility tree — an AC-3 hole on the one surface a user clicks to start the build. The
    Architect bound the composed accessible name as a row-carried deliverable (Architect
    **D-10b**, the `[C-1]` adjudication, accepting UI/UX D-4/D-15). **Spec #3503 ST-3 SUPERSEDES the
    composer**: `appInventoryAccessibleName` (`apps/ui/src/shared/app-inventory/appInventory.ts`)
    carries the class clause as well — `in-build` ⇒ `` `${displayName}, in-build app` ``,
    `third-party` ⇒ `` `${displayName}, third-party app` ``, with the development clause kept THIRD
    (`` `${displayName}, third-party app, development build` ``). The retired
    `installedAppEntryAccessibleName` is no composer any more. The
    spoken form is **lower case** by design (a mid-name capital can be spelled out by some readers); the
    **painted** token stays capitalised `Development` and is the only thing R-3.6's uniformity claim
    governs.
  - **FAILABILITY (G-476) — RE-CUT BY Spec #3503 ST-3:** the released entry in the same round must read
    `"Alpha, third-party app"` — the class clause is REQUIRED, so a composer that omits it reddens the
    row; and the shipped bare-name assertion `getByRole('button', { name: 'Alpha' })` is itself re-cut
    WITH the contract it pinned, so a row that passes by leaving the old bare name in place is a FAIL.
    A composer that drops the class for `in-build` reddens the in-build clause. **The two list surfaces must not drift:** quote `F-10.3`'s painted token beside this row's —
    a different word on one surface reddens both.
  - **EDGE:** a `disabled` (turned-off) app is absent from the launcher (`F-9.5`), so a dev build that
    is turned off cannot be read here — record it and read the pane instead; do **not** treat the
    absence as an unmarked dev build (that is an absence of the ENTRY, not of the mark; UI/UX D-10). A
    `failing` dev build is still listed and must still be marked.

- [ ] **F-10.5 (R-3.5) [live][NEW] — S5: the host's own identification of an installation and of what it is serving carries the mode.**
  - **DRIVE (two carriers, BOTH required):**
    (a) from **`main`**, `installed_apps_list` (`execute_js`, a reachable-window receipt) — read each
    entry's `mode`; then `installed_app_open` the dev build, and re-read `installed_apps_list`;
    (b) grep `<env-root>/logs/dev-env-stdout.log` for the `installed-app serve` trace lines of the
    **current boot only**, and quote the line(s) for `qa3146-no-capabilities` and for the released
    control. Read it exactly like the suite's existing **Serve-line receipt**.
  - **EXPECTED:** (a) the dev build's entry is `mode: "development"` and the released install's is
    `mode: "released"` — **`mode` is present on EVERY entry**, never omitted and never `null` (an
    absent key is a FAIL, the inverse of the optional-key rule); (b) the serve trace line for the dev
    build's document carries `mode=development` (or the shipped field spelling — quote it verbatim)
    and the released build's carries `mode=released`. Quote both lines with their `url`/`status`
    fields.
  - **⚠️ THE CARRIER IS A LOG LINE, NOT A SPAN.** The serve identification is a `tracing` line on
    target `fredo::installed_apps`. **No `telemetry_spans` query may be offered for it, and no
    `telemetry_logs` read may be substituted** — the live gate refuses the latter. Carrier (a) is
    the admissible live-evidence token (a `tauri_webview_*` IPC/DOM read of the **built-in** `main`
    window); carrier (b) is quoted **corroboration**.
  - **FAILABILITY (G-469 — a hard-fail instrument, not an empty-equals-empty):** a serve line that
    exists but omits the `mode` field is a **FAIL**; **zero** serve lines for a window that
    demonstrably rendered is an **ARTIFACT defect to report** (never a PASS, never a row downgrade),
    because the instrument has then proved nothing. The released control read **in the same round**
    fails a hardcoded `mode=development`, and the dev read fails a hardcoded `mode=released` —
    quote both.
  - **EDGE:** if the driver's `installed_apps_list` result shape omits `mode` entirely **while**
    `F-10.3`/`F-10.4` render a mode in the DOM, that contradiction is the defect to report (the DOM
    is being fed by something other than the projection). A per-window registry keyed by label is
    **not** required and must not be demanded (the label never encodes a mode — INV-5).

- [ ] **F-10.6 (R-3.6) [live][NEW] — THE AGGREGATE CASE (G-424): ONE snapshot shows every hook marked on the dev build and none on the released build, and the token is present as a whole word on every surface that paints it.**
  - **SETUP (one data dir, two different ids, both open at once):** in **one** `FREDO_DATA_DIR`
    root, install `<out>/qa3146-no-capabilities-<v>.zip` through **`installed_app_install_development`**
    and `<out>/qa3147-valid-<v>.zip` through the **ordinary** `installed_app_install`. Open **both**;
    both must be open simultaneously (that is why two different ids are required —
    `F-10.7` uses a different shape and must not be conflated with this one).
  - **DRIVE (ONE continuous observation window, no close/reopen between readings):**
    (1) **one** `tauri_manage_window action="list"` call — read both titles;
    (2) **one** `tauri_webview_dom_snapshot` of **`main`** with BOTH the settings pane and the
    launcher section mounted or read back-to-back in that single snapshot pass — read both rows and
    both entries;
    (3) **one** `installed_apps_list` from `main` — read both `mode`s;
    (4) **one** native UIA text read + **one** native capture of each child window — read the band on
    each;
    (5) the current-boot `installed-app serve` lines for both ids.
  - **EXPECTED (all five hooks in ONE reading, then the token uniformity):** for
    `qa3146-no-capabilities` — S1 title **prefixed** `Development — <displayName>`, S2 band present,
    S3 `data-app-mode="development"`, S4 `data-app-mode="development"` (+ the composed accessible
    name), S5 `mode: "development"` + serve line `development`; for `qa3147-valid` — **none** of the
    five marked (`data-app-mode="released"` on both list surfaces, no band, plain title, serve line
    `released`). Then the **uniformity clause, asserted as TOKEN CONTAINMENT at a word boundary** —
    never literal cross-surface equality (S2 necessarily paints a fuller sentence than a chip can
    hold; UI/UX D-5, accepted): quote the title's **leading run**, the band's **leading phrase**, and
    both `-mode` node texts side by side, and show that **`Development` appears verbatim, capitalised
    exactly like that, as a whole word** in every one of them, and that **no surface paints a
    different word** for this fact.
  - **FAILABILITY (G-424/G-469):** this row is the **aggregate** proof, so it reddens on the *set*,
    not on a single cell: a build marked on four of five hooks is a FAIL, and the released control in
    the same snapshot fails a marking applied uniformly. A per-surface matrix gathered across
    **separate boots, or across a close/reopen between readings**, is **NOT** this row — record it as
    supplementary evidence under `F-10.1`…`F-10.5` and score `F-10.6` only on one continuous
    observation. Any reading that comes back **blank/absent** is a FAIL (never a silent pass).
  - **EDGE:** a divergent word on one surface (`Dev`, `devel`, `WIP`, `Preview`, `unverified`) reddens
    the uniformity clause **and** is a product defect, not a wording nit. **A row that demands the
    SAME STRING on S2 as on S3/S4 is itself a defect** and must not be written — it fails a compliant
    build (this is the one place the row could be made unsatisfiable). A release build that is
    marked because the marker file leaked into the shared root is the exact defect this snapshot is
    shaped to catch.

### The absence leg and the reach-equality leg

- [ ] **F-10.7 (R-3.7) [live][NEW] — a normal install is never marked, on the RESOLVED surface set, with a marker-bearing control in the same round (G-469).**
  - **THE RESOLVED SURFACE SET** (derived, not counted — G-271/G-444): **S1** window title, **S2**
    in-document band, **S3** settings row, **S4** launcher entry, **S5** projection `mode` + serve
    trace line — the exact five hooks the plan's executed searches A/B/C/C′/D produced, tabulated in
    this group's preamble. Each surface is read **by its own named instrument** (the preamble's
    table); a surface with **no** instrument is a FAIL of this row, not a skipped cell.
  - **DRIVE:** install `qa3147-valid` **normally** only. Then (a) read all five surfaces; (b) turn the
    app **off** and back **on** (`installed-apps-disable` / `-enable`) and re-read S3/S4/S5; (c)
    restart Fredo (fresh boot, same `FREDO_DATA_DIR`) and re-read all five; (d) `installed_app_close`
    and re-open, and re-read S1/S2/S5.
  - **EXPECTED:** **every** surface reads unmarked at every one of (a)/(b)/(c)/(d) — plain title
    (byte-identical to `displayName`, no prefix), no band node, `data-app-mode="released"` on both
    list surfaces, no `-mode` node text, the launcher entry's accessible name the bare `displayName`,
    `mode: "released"`, serve line `released` — and no `Development` token appears anywhere in the
    readings. **Each clause also asserts its surface RENDERED the released entry** (the row exists, the
    window exists, the entry exists): an absence observed against an empty list or an unopened window is
    vacuous and proves nothing (UI/UX D-9(a)).
  - **THE CONTROL (mandatory, same round — this is what makes an absence failable, G-469):** a
    **development build installed in the same root and observed in the same round** must read
    **marked** on all five. Without that control the row is an absence with no discriminator and is
    **UNVERIFIED, never PASS**. A blank/missing read on ANY surface is a **FAIL** — never a silent
    zero-equals-zero.
  - **FAILABILITY (G-476):** the marked dev control fails a product that never marks anything; the
    released readings fail a product that marks everything. The four states (a)–(d) fail a marking
    that is correct only on first install and drifts after a lifecycle transition, a restart, or a
    reopen.
  - **EDGE:** the marker file must be **absent** from a released install's directory —
    `<FREDO_DATA_DIR>/installed-apps/qa3147-valid/development.json` does **not** exist (quote the
    directory listing). A `development.json` present with `development: false`, or with any other
    content, is a **FAIL of R-3.7's construction** (presence IS the fact — there is no "false" form).

- [ ] **F-10.8 (R-3.8) [live][NEW] — reach equality: a development build is refused a refused action IDENTICALLY to the same package installed normally (G-423/G-501/G-500).**
  - **FORM USED: the TWO-ROOT form — zero new fixtures** (the plan's recommended form; the
    one-root/second-id form is **not** used, so no change to any committed generator is required and
    no fixture id is added by this plan).
  - **DRIVE:** with two `FREDO_DATA_DIR` roots (`<root-A>`, `<root-B>`) under
    `.opencode/tmp/3241/`, install **the same archive** `<out>/qa3146-no-capabilities-<v>.zip` twice:
    normally under `<root-A>`, and through `installed_app_install_development` under `<root-B>`.
    Boot against each root in turn (**sequential boots — the two legs need different `FREDO_DATA_DIR`
    values, so they cannot share one boot; record which root each reading came from**). In each boot
    open `installed-qa3146-no-capabilities` and let the fixture drive its own probes. Read the two
    SAME two channels per root (G-500 — two channels that can disagree):
    **(a)** `[data-refusal-code]` **and** `[data-refusal-json]` (the last refusal, verbatim text);
    **(b)** the `[data-call-log]` entry for the **`application_data_read`** action with `ok:false`,
    and quote its `refusal.code` **and** `refusal.detail`.
  - **EXPECTED:** on **both** roots the refusal is **the same code** — `action_not_declared` — and the
    same `refusal.detail`, **byte for byte**, equal to the shipped constant
    (`authority.rs:289`: `This application's package did not declare the capability this action
    needs.` — quote it from source at the tested commit, not from this file). State plainly that the
    pair differs **only in mode** (same archive ⇒ same id, same declared set, so `refusal.appId` is
    identical too — quote it).
  - **THE MODE IS CONFIRMED PER BOOT, NOT IN ONE SNAPSHOT.** Because the two legs are **sequential
    boots**, the marking cannot be compared across roots in one capture — that is `F-10.6`'s shape and
    a different setup (`F-10.6` needs two different ids in ONE root, both open). Here, **in each boot**,
    record that the window being driven is marked (`<root-B>`: S1 title prefixed, S2 band present,
    S3/S4 `data-app-mode="development"`, S5 `mode: "development"`) or unmarked (`<root-A>`: none of the
    five) — **five readings per boot, reported per boot**, and cite `F-10.6` as the aggregate proof.
    A verdict that presents the marking half as one cross-root snapshot has invented a setup this row
    cannot have.
  - **THE UNIFORMITY IS THE ASSERTION (G-501) — never demand per-cause disclosure.** Do **not**
    require a distinct message, a cause name, or any detail that would distinguish "this package
    declared nothing" from any other cause: the non-disclosure contract forbids it, and a row that
    demands it would be failed by a *correct* build. A `detail` that **names** the table, the app id,
    the composed physical name, or an installed count is a **FAIL** in the opposite direction (an
    enumeration oracle).
  - **FAILABILITY (G-476/G-500):** the two channels can disagree — a stale `[data-refusal-code]`
    against a correct log entry — and **either** channel differing reddens the row. A refused code
    other than `action_not_declared` on either root (`caller_unknown`, `app_not_installed`,
    `action_not_grantable`, `scope_denied`) means the two roots were **not comparable** (a different
    branch produced the refusal) and is a **FAIL of this row's premise**, to be reported as such —
    never averaged away as "both refused".
  - **EDGE:** the `qa3146-mirror-control` line must be present in each boot's readings (`F-7.35`'s
    transport gate); if it did not run, both roots' readings are **UNVERIFIED — instrument
    refused**, never PASS and never a product FAIL. A dev build that gains reach (e.g. the action
    *resolves*) is a total FAIL of AC 3's second half. Keep `<root-A>` and `<root-B>` distinct and
    named in the verdict — a leg that installs both into one root is a different (one-root) setup
    and does not evidence this row.

- [ ] **F-10.9 (R-3.9) [static][NEW] — prove-a-negative: development mode adds NO reach. Read source/config + the committed gate wrapper; NEVER drive.**
  - **⚠️ THIS ROW IS `[static]` AND MUST NOT BE ANSWERED BY A LAUNCH PROBE (G-408).** Its subject is
    an **absence of privilege**, which no launch can prove; the four readings below are independent of
    the capability declared absent.
  - **DRIVE (`Read`/`Grep` + `run-exitcode.ps1`), quote every artifact:**
    1. **The installed tier's grant is the #3502 re-cut named companion-host set and gains nothing for
    development mode.** Parse `apps/tauri/src-tauri/capabilities/installed-app-commands.json` as JSON
    and quote its `identifier`, `windows` and `permissions` arrays: `windows` is exactly
    `["installed-*"]`, no `webviews`, no `remote`, `permissions` is exactly the ordered 8-entry named
    companion-host set (`core:event:allow-listen`, `core:event:allow-unlisten`,
    `core:event:allow-emit`, `allow-companion-binding-get`, `allow-companion-binding-teleport`,
    `allow-installed-apps-list`, `allow-llm-chat-with-status`, `allow-installed-app-invoke`) with every
    `core:*` entry inside the 3-entry `core:event` allowlist. **The development command's
    `allow-installed-app-install-development` grant must NOT appear here** — its presence in this file
    is the single change that would hand the load path to an untrusted document, and it reddens this
    row.
    2. **The new command is granted to the BUILT-IN class only.** `installed_app_install_development`
    appears in `apps/tauri/src-tauri/src/lib.rs`'s `generate_handler![]`, in
    `src/runtime/command_manifest.rs`, and as `allow-installed-app-install-development` in
    `permissions/app/default.toml` (the built-in window class reaches it through
    `capabilities/app-commands.json`). Quote all three lines. *(The `installed_apps/**` and
    `lib.rs`/`command_manifest.rs`/`default.toml` line numbers for these three sites are read from a
    `spec/3244` tip — **verify against `main` at implementation time**; the block-level claim
    "all three registration sites carry it, and the installed-tier capability does not" is what
    binds.)*
    3. **The dispatch table and the vocabularies did not move.** `dispatch.rs`'s `DISPATCH_TABLE` is
    still the shipped **ordered exact set** (cite `F-7.3`'s ordered assertion — a membership check
    would pass a same-set reorder); `InstalledAppRefusalCode::ALL` is still **exactly 22** and the
    authority vocabulary still **exactly six** (cite `R-8.2` / `F-9.16`; quote the counts). **No 23rd
    code.**
    4. **`mode` never enters the authority path.** Grep `read_authority_grants`'s body
    (`authority.rs:361`) and `AuthorityInputs` (`dispatch.rs:100-111`) for the marker symbols
    (`development.json`, `DEVELOPMENT_FILENAME`, `read_development_marker`, `InstalledAppMode`) —
    **zero hits in both**, with the **resolved paths** quoted beside the counts (a zero over the
    wrong file is not a pass). **CONTROL (a positive hit proves the instrument is aimed correctly):**
    the same grep over `store.rs` MUST return hits.
    5. **The gate wrapper, run.** `run-exitcode.ps1 -Command "cargo test --lib --locked command_manifest"` (from `apps/tauri/src-tauri`; disclose a `cargo test` vs `nextest`
    substitution, G-282) ⇒ `EXITCODE=0`, quoting the two shipped guard names
    (`every_registered_command_is_in_the_manifest`, `every_registered_command_is_granted_to_the_built_in_windows`).
  - **FAILABILITY (G-476/G-408):** a command granted to the installed tier reddens (1); a new
    dispatch action, a 23rd refusal code, or a reordered table reddens (3); a marker symbol appearing
    in the authority path reddens (4) — which is the one change that would let a dev build skip a
    gate. The **positive control in (4)** is what makes the zero a reading rather than an empty
    equality (G-469).
  - **EDGE:** a `mode` field added to `DocumentConfig`'s `config_json` (the child-facing wire) is NOT
    a reach change and is **not** a FAIL here — but it IS a FAIL if it makes the application able to
    act on its own stated mode; quote `config_json` and say which you read.

### The way to load (so the feature is reachable) and the unit pins

- [ ] **F-10.10 (R-3.1 / R-3.7) [live+static][NEW] — the shipped way to load a development build exists, works from an explicit path, and reports the entry it created.**
  - **DRIVE (live):** from **`main`**, call
    `installed_app_install_development{archivePath:"<absolute path to qa3147-valid-<v>.zip>"}`.
    Read the returned `InstalledAppEntry`: its `id`, `displayName`, **`mode`**, and the pane's
    `[data-testid="installed-apps-install-success"]` strip (`role="status"`). Then confirm the on-disk
    fact: `<FREDO_DATA_DIR>/installed-apps/<id>/development.json` exists and reads
    `{"version":1,"development":true}` — quote the file; and `record.json` / `manifest.json` are
    **byte-identical** to the same package installed normally (hash both and quote the digests).
  - **EXPECTED (static half — the control path):** `InstalledAppsSettings.tsx` renders a text button
    `[data-testid="installed-apps-install-development-button"]` whose **accessible name is
    `Load development build...`** (a text button, never icon-only), and the unit pin
    `InstalledAppsSettings.test.tsx` calls `installDevelopmentPackage` when it is activated
    (quote the test name from the committed source **at the tested commit**). The client wrapper
    `installDevelopmentPackage(archivePath?)` in `shared/installed-apps/client.ts` invokes
    `installed_app_install_development` and **omits the argument when absent/blank** (quote the pin's
    name). Read the control's presence + accessible name from `main`'s DOM as the live half.
  - **DATA:** the archive; `main` is reachable. **The native picker is NOT a lever this row uses**
    (no automated round can drive an OS file dialog, and no row may require evidence only a human can
    produce — G-414): the explicit `archivePath` is the induction lever, and the picker branch is
    covered by the shipped unit pin, not by a live leg.
  - **FAILABILITY (G-476):** pre-change the command does not exist, so the invoke **rejects** and no
    `development.json` is written — the row cannot pass on the pre-change tree. A returned entry whose
    `mode` is `released`, or a `development.json` written **outside** the installed directory, reddens
    it. A control that is icon-only, or whose accessible name is not the shipped label, reddens the
    static half.
  - **EDGE:** install a package that is **already installed** → refused with the **reused** frozen
    code `already_installed` (no 23rd code) and the existing install untouched; a non-existent path →
    `io_error`; a malformed manifest → its own frozen install code. **Quote the code, never a
    sentence** (the `#3144` copy-honesty rule). **Declared absence:** there is no `FREDO_DEV_MODE`
    env var, no build flag, no config key and no setting — do not search for one (G-402).

- [ ] **F-10.11 (pins) [unit+static][NEW] — the marker, the projection, the title prefix, the serve line, the badge, the band's fixed rule and the released delegation are each pinned.**
  - **DRIVE:** `cargo test --lib --locked` (from `apps/tauri/src-tauri`; disclose a `cargo test` vs
    `nextest` substitution, G-282) and `pnpm --filter @fredo/ui test:run` for the three named UI
    modules. Quote **each** test name verbatim from the committed source **at the tested commit**
    (G-419 — do not paraphrase; the ST pins that carry them are named in the plan's Binding Names):
    1. **presence-authoritative marker** — absent ⇒ `Released`, present ⇒ `Development`, and
       present-but-unparseable **and** present-with-an-unknown-version ⇒ `Development` (the fail-safe
       direction); **written only into the staging directory**;
    2. **every entry projection carries a mode** — all four constructors, plus a serde test asserting
       the `mode` **key exists** on a released entry (an always-present member must not be skipped —
       the inverse of the optional-key rule);
    3. **`store.rs::the_development_title_prefix_carries_the_token`** — and it must assert **POSITION**,
       not containment: `title.starts_with(DEVELOPMENT_TITLE_PREFIX)` **and** the constant's own first
       word is the token. **Why position and not containment: a bare `contains("Development")` stays
       green on the suffix form (`" — Development"`) this decision replaces, so a contains-only pin is
       VACUOUS against the very change it guards.** That one sentence is the entire value of this
       rename (Architect D-10a / UI/UX D-1). Also quote the released-arm control leaving the title
       unmarked, asserting **equality** with the bare `displayName`;
    4. **the serve line carries the install mode** on **both** arms of the existing match;
    5. **`install_archive` is the released delegation** — the shipped entry point still exists AND
       delegates with `Released` (this is INV-6's construction site);
    6. **the badge** renders the token for `development` and **no node** for `released`; the
       `types.ts` token/`INSTALLED_APP_MODES` pins compile and the runtime guard rejects a
       non-member value;
    7. **the band's CSS rule carries `position: fixed`** (quote the `PANEL_CSS` rule) **and** the ST-4
       unit test's full-bleed fixture (`height:100dvh; overflow:hidden`) reddens on an in-flow band.
       This is where the *fixed-vs-in-flow* discrimination lives — it is a static/unit fact, **not**
       something `F-10.2`'s live first-paint capture can separate.
  - **EXPECTED:** all seven green; quote each name and the assertion text. **No `#[allow(...)]`** added
    to reach zero warnings.
  - **FAILABILITY (G-476):** (1) fails a marker that treats an unreadable file as released (the
    fail-safe direction flipped); (2) fails a producer that gained a mode-less constructor; (3) fails a
    prefix appended as a **suffix**, and the *position* clause is what makes it failable — a
    `contains`-only pin would pass this spec's own superseded form; (5) fails a `Released` path that
    quietly diverged — a pin that only asserted "the function exists" would pass a diverge, which is
    why the delegation is asserted, not just the symbol; (7) fails the in-flow banner form the AC
    forbids.
  - **EDGE:** a pin asserting the badge's **colour** instead of its **text** reddens the
    "text-bearing, never colour-only" clause — the marker must be readable as text (quote the
    assertion). A pin asserting a fixed element's **document index** is a defect in the other
    direction (a `position: fixed` element has no meaningful in-flow index) — the placement assertion is
    the CSS rule plus the full-bleed control, never an index.

---

## AC-9 — an installed application's declared data is BOUNDED, loudly, at install (#3240)

> **Policy:** `live`, with the `[static]` / `[unit]` sub-rows marked per case (the parent suite's
> policy already mixes these; this group adds no perceptual/screenshot row).
>
> **E-SPAN stays a NAMED BLOCKER** (the parent suite's standing rule): this feature runs no OTLP
> producer of its own, so a missing PostgreSQL port is recorded **once, up front**, and never retried
> per row. **No row here may rest on a `telemetry_spans` query.**
>
> **The refusal block renders in `main`, not in an `installed-<id>` child.** So `tauri_webview_*` DOES
> reach it (unlike the child rows) and F-11.10(a) MUST read it live from `main`. Child evidence (F-11.9
> step 6) still uses the parent suite's **native UIA text read + native capture** transport.
>
> **Numbers are never re-typed from this file.** Read `MAX_DECLARED_TABLES` /
> `MAX_DECLARED_ROWS_PER_TABLE` / `MAX_DECLARED_ROWS_PER_PACKAGE` from
> `apps/tauri/src-tauri/src/applications/installed_apps/manifest.rs` and `x-fredo-data-caps` from
> `packages/fredo-authoring/schema/fredo-app.schema.json`, and **quote both columns** side by side.
> The literal numbers in the prose below (16 / 10 000 / 100 000) are this plan's stated values and
> are the values F-11.12 asserts equality against — if either source disagrees, that IS the finding.

> **The subject, named exactly (do not conflate — the Architect's §5 and `ac3-evict-vs-refuse.md`):**
> * **THIS GROUP'S REFUSAL** lives in `applications/installed_apps/manifest.rs`, fires synchronously
>   **inside `parse_manifest`**, before any filesystem mutation, and is **loud**.
> * **THE DATA-TABLE PRUNER** is `infrastructure/application_data/lifecycle.rs`
>   (`prune_declared_table`, `:198-232`) — it **evicts** rows on a 60-minute cycle. It is **existing
>   behaviour that must not regress**, and its row lives in the `application-data` suite. **No row in
>   this group may be satisfied by eviction.**
> * **NOT THIS SUBJECT AT ALL:** `applications/installed_apps/beacon.rs` (`BEACON_NONCE_STORE_CAP =
>   64`) — the nonce store. A "reuse the eviction" capsule that reaches for it would bound nonces.
>
> **Every row clears the three questions (G-476/G-520)** and states, in its `REDDENS IF` line, the
> one-line mutation that must turn it red. Nothing here asserts only "a valid package installs"
> (passes with an absent cap) or only "a code was returned" (passes with a generic refusal).

### The four rules, and the two message channels

| Rule | `code` | `field` | `detail` names |
|---|---|---|---|
| (1) table count | `manifest_invalid_field` | `capabilities.data.tables` | declared count, limit `16`, the first table beyond the limit by index **and** name |
| (2) per-table ceiling | `manifest_invalid_field` | `capabilities.data.tables[<i>].retention.maxRows` | the table's path, its name, the declared `maxRows`, the limit `10000` |
| (3) per-package total | `manifest_invalid_field` | `capabilities.data.tables` | the total, the table count, the limit `100000`, the crossing table by index **and** name |
| (4) no unbounded table | `manifest_invalid_field` | `capabilities.data.tables[<i>].retention.maxRows` | the path, the name, the remedy, the limit, and why `null`/`ttlDays`-only leave no bound |

**All three limits are INCLUSIVE** — exactly the limit installs, limit + 1 is refused (the shipped
archive-budget shape, `archive.rs` `count > MAX_ARCHIVE_ENTRIES`). **Two strictness levels (G-271):**
`[unit]` rows (F-11.13) quote the four literals **byte-for-byte including the accepted terminal
period**; **`[live]` rows judge only what AC1 states** — the limit number, the offending table, the
dotted path — and score byte-equality only for `code`, `field`, and the `INSTALL_REFUSAL_COPY`
sentence. `detail` is documented *"Rendered, never parsed"* (`mod.rs:296-297`), so a reflow is not a
product defect; a *changed sentence* is.

---

- [ ] **F-11.1 (R-1.1 / R-2.2 — allowed side) [live]** — `caps-tables-16` **installs** (exactly at the table cap).
  - **DATA:** `<out>/qa3240-caps-tables-16.zip` from the extended `build-capability-fixtures.mjs`. **16 tables, each declaring `retention:{maxRows:1}`** ⇒ declared total **16**, so no other cap can fire and mask this leg. (A table with **no** `retention` is budgeted the 10 000 default; 16 × 10 000 would breach R-3.1 and this row could never reach the count rule.)
  - **DRIVE:** from `main`, `installed_app_install{archivePath:"<absolute path>"}`. Then read `[data-testid="installed-apps-entry"][data-app-id="qa3240-caps-tables-16"]`.
  - **EXPECTED:** the invoke **resolves** (quote the returned entry's `id`/`version`); the entry renders; `<FREDO_DATA_DIR>/installed-apps/qa3240-caps-tables-16/` contains `manifest.json`, `record.json`, `files/`; **quote `manifest.json`'s `capabilities.data.tables` array length = 16**.
  - **REDDENS IF:** the comparison is `>=` rather than `>`; or the check counts something other than `tables.len()`. A cap accidentally set to **1** reddens **this** row while F-11.2 stays green — that asymmetry is the reason the pair exists.

- [ ] **F-11.2 (R-1.1 / R-1.4 — refused side) [live]** — `caps-tables-17` is refused, naming **16** and the **17th table**.
  - **DATA:** `<out>/qa3240-caps-tables-17.zip` — 17 tables each `retention:{maxRows:1}` (declared total 17), the 17th (index 16) named **`audit_log`**.
  - **DRIVE:** `installed_app_install{archivePath:"…/qa3240-caps-tables-17.zip"}`; read the rejected object (print `typeof e` and `JSON.stringify(e)`).
  - **EXPECTED:** `code === "manifest_invalid_field"`; `field === "capabilities.data.tables"`; `detail` contains **`17`**, **`16`**, **`audit_log`**, and **`capabilities.data.tables[16]`**; `detail` carries the **COUNT** numeric form (`declares 17 tables`) — **not** the total form (`a total of … rows`) [UI/UX D2]. No `<id>/` and no staging dir afterwards (F-11.9 owns the listing).
  - **REDDENS IF:** a 23rd code is used; `field` is empty or generic (`capabilities`); the detail omits the limit number **or** the offending table (AC1's message requirement); **or the aggregate path answers this** — the fixture's total is 17, so R-3.1 cannot fire, and an implementation that reports the total form here is mislabelling the rule.

- [ ] **F-11.3 (R-1.2 / R-2.2 — allowed side) [live]** — `caps-pertable-10000` **installs** (exactly at the per-table ceiling).
  - **DATA:** `<out>/qa3240-caps-pertable-10000.zip` — 4 tables; `tables[3]` named `events` declares `retention.maxRows: 10000`; the other three are 1-row tables, so the package total is far under 100 000.
  - **DRIVE / EXPECTED:** the invoke **resolves**; quote the installed `manifest.json` showing `retention.maxRows = 10000` on `tables[3]` (read the value from the FILE, not from this row).
  - **REDDENS IF:** the per-table rule is exclusive (`>= 10000` refuses). The shipped precedent is inclusive, so an exclusive rule is a bespoke boundary this row catches.

- [ ] **F-11.4 (R-1.2 / R-1.4 — refused side) [live]** — `caps-pertable-10001` is refused with the **deep** field path at a **non-zero index**.
  - **DATA:** `<out>/qa3240-caps-pertable-10001.zip` — `tables[3]` named `events` declares `retention.maxRows: 10001`.
  - **EXPECTED:** `code === "manifest_invalid_field"`; **`field === "capabilities.data.tables[3].retention.maxRows"`** (the deep path, index **3** — the Architect's §1 literal 2, matching the shipped nested-field precedent `capabilities.data.tables[0].source`); `detail` contains **`capabilities.data.tables[3]`**, **`events`**, **`10001`**, **`10000`**.
  - **REDDENS IF:** `field` is the element path (`…tables[3]`); the index is not the offender's (`[0]` when the breach is at 3 — that is why the offender sits at index 3); or the detail omits the declared value or the limit. **Only R-1.2 can fire** (4 tables ≤ 16; total ≈ 10 001 + 3 ≪ 100 000).

- [ ] **F-11.5 (R-3.1 / R-2.2 — allowed side) [live]** — `caps-total-100000` **installs** at exactly the aggregate cap.
  - **DATA:** `<out>/qa3240-caps-total-100000.zip` — **10 tables, NONE declaring `retention`** ⇒ each budgeted the 10 000 default ⇒ declared total exactly **100 000**; 10 ≤ 16.
  - **EXPECTED:** the invoke **resolves**; quote the installed `manifest.json`'s 10 table entries and confirm **no `retention` key on any** (absent, not `null` — the additive contract).
  - **REDDENS IF:** the aggregate is exclusive; **or** a no-`retention` table is budgeted **0** (that implementation would install this package for the wrong reason — F-11.7 is the row that separates the two).

- [ ] **F-11.6 (R-3.1 / R-1.4 — refused side) [live]** — `caps-total-100001` is refused **by one row**, naming **100 000** and the crossing table.
  - **DATA:** `<out>/qa3240-caps-total-100001.zip` — 11 tables: ten with `retention.maxRows: 10000`, the 11th (**index 10**, named **`audit_log`**) with `maxRows: 1` ⇒ total **100 001**.
  - **EXPECTED:** `code === "manifest_invalid_field"`; `field === "capabilities.data.tables"`; `detail` contains **`100001`**, **`100000`**, **`audit_log`**, **`capabilities.data.tables[10]`**, and the **TOTAL** numeric form (`a total of 100001 rows across 11 tables`) [UI/UX D2 discriminator vs F-11.2].
  - **REDDENS IF:** the total is summed in the wrong direction; the crossing index is not the **first** exceeding one in manifest order; the detail omits the limit; **or the count rule answers it** (11 ≤ 16 and every table ≤ 10 000, so only R-3.1 can fire). **This row is AC3's only proof that the aggregate has an observable.**

- [ ] **F-11.7 (R-3.1 — the default arm) [live]** — tables that declare **nothing** still consume budget: `caps-total-default-sum` is refused.
  - **DATA:** `<out>/qa3240-caps-total-default-sum.zip` — **11 tables, NONE declaring `retention`** ⇒ budgeted total **110 000** > 100 000; 11 ≤ 16.
  - **EXPECTED:** refused `manifest_invalid_field`, `field === "capabilities.data.tables"`, `detail` contains **`110000`**, **`100000`**, **`11 tables`**, and the crossing table at **index 10** named in the detail.
  - **REDDENS IF:** the implementation sums only **declared** `maxRows` and treats an absent `retention` as **0** — that build **installs this package** (0 ≤ 100 000) while F-11.5 and F-11.6 both stay GREEN. This is the **sole** discriminator for `declared_row_budget`'s default arm. If the fixture is missing, this row is **UNVERIFIED**, never PASS.

- [ ] **F-11.8 (R-3.2 + the control) [live]** — three **unbounded** retention shapes are refused, and the no-`retention` control still installs.
  - **DATA:** (a) `<out>/qa3240-caps-maxrows-null.zip` — `"retention": {"maxRows": null}` on `tables[2]` named `notes`; (b) `<out>/qa3240-caps-ttl-only.zip` — `"retention": {"ttlDays": 30}` on `tables[2]`; (c) `<out>/qa3240-caps-retention-empty.zip` — `"retention": {}` on `tables[2]`; (d) **CONTROL** `<out>/qa3240-caps-no-retention.zip` — **no `retention` key at all**.
  - **EXPECTED (a)(b)(c):** each refused; `code === "manifest_invalid_field"`; `field === "capabilities.data.tables[2].retention.maxRows"`; `detail` contains that path, **`maxRows`**, and **`notes`**. The three responses must be **distinct triples** from F-11.2/F-11.4/F-11.6's (quote all six side by side).
  - **EXPECTED (d):** **installs** and opens; its installed `manifest.json` carries **no `retention` key** (quote it). This is the control that makes (a)–(c) a **rule** rather than a blanket refusal.
  - **WHY (c) is a genuine case, verified:** `Retention { max_rows: Option<u64>, ttl_days: Option<u64> }` with both fields `#[serde(default)]` (`declaration.rs:225-230`), and `resolve_retention` makes a **present** `retention` with `max_rows: None` **wholly idle** (`lifecycle.rs:119-124`). So `{}` leaves the table with **no bound at all** — the exact unbounded path AC3 names.
  - **REDDENS IF:** a package with no `retention` is refused (the control), or any of the three idle shapes installs — in which case a package can sit inside the 100 000 total while **every** table is unbounded at runtime.

- [ ] **F-11.9 (R-1.3 — "nothing is materialised" + RETRY) [live]** — a refusal leaves the install root untouched, and a **corrected package with the SAME id** then installs into it.
  - **DATA:** `<out>/qa3240-caps-retry-refused-1.0.0.zip` (**refused**, 17 tables each `maxRows:1`) and `<out>/qa3240-caps-retry-corrected-1.0.0.zip` (**installs**, 16 tables each `maxRows:1`) — **both carry the manifest id `qa3240-caps-retry`** (the filenames differ; the id is what the installer keys on) and differ ONLY in the tables array. The corrected archive is **openable and self-driving** with one declared-write probe.
  - **STEPS (do not reorder):**
    1. List **`<FREDO_DATA_DIR>/installed-apps/`** AND **`<FREDO_DATA_DIR>/installed-apps-staging/`** — record **every** entry name and the count of each. (Staging is a **SIBLING** of the registry, not a child: `staging_root` = `installed-apps-staging`, `store.rs:476-478` — a listing of the registry alone cannot see it.)
    2. `installed_apps_list` — record the ids.
    3. Install the **refused** zip ⇒ read the refusal and confirm it is the **count** form (`declares 17 tables`, limit `16`) — the same shape as F-11.2's; a byte-identical triple is **expected** here (same rule, same numbers) and is not a defect.
    4. Re-list **both** directories and `installed_apps_list`.
    5. Install the **corrected** zip into the same root.
    6. Open it (`installed_app_open{appId:"qa3240-caps-retry"}`) and read its mirror: the declared-write probe must print `PASS` on `[data-qa3146-assertions]` (native UIA text read + native capture).
  - **EXPECTED:** step 4 readings **byte-identical** to step 1 — **no** `qa3240-caps-retry/`, **no** `qa3240-caps-retry-<suffix>/` in the staging root, no new files anywhere; `installed_apps_list` unchanged. Step 5 **installs** (no `already_installed`). Step 6 prints `PASS` for the write probe.
  - **REDDENS IF:** any debris survives. The same-id design makes debris **self-announcing** — step 5 returns `already_installed` if a `<id>/` was left. It ALSO reddens if the check sits **after** `create_dir_all(&root)` / `&staging_base` (`store.rs:785-793`): those two directories would appear in step 4 even with no `<id>/`. **Structure this row holds:** `parse_manifest` at `:772`, the first filesystem mutation at `:785`.
  - **EDGE:** if step 5 returns `already_installed`, **stop** and report the debris — do not clean the root and retry, because cleaning it is exactly the defect being tested.

- [ ] **F-11.10 (R-1.4 — AC1's message, TWO channels) [live + unit]** — the wire triple is complete, and the **rendered** block shows the same limit and path.
  - **(a) WIRE — `[live]`:** for each of F-11.2 / F-11.4 / F-11.6 / F-11.8(a), read the rejected object from `main` (`tauri_webview_execute_js`: print `typeof e` and `JSON.stringify(e)`), and quote `code` / `field` / `detail`.
  - **(b) RENDER — `[unit]`:** feed **that same triple** — sourced from the generator's committed caps expected-output, **never hand-typed here** — into the settings pane's install path in a committed component test (the shipped shape is `InstalledAppsSettings.test.tsx`'s `throw { code, detail, field }` case) and assert the rendered block.
  - **EXPECTED (a):** every triple has a **non-empty** `detail` and a **non-empty, specific** `field`; `code === "manifest_invalid_field"`; the four `(code, field, detail)` triples are **pairwise different**.
  - **EXPECTED (b):** `[data-testid="installed-apps-refusal"]` has `data-refusal-code="manifest_invalid_field"` and `role="alert"`; `[data-testid="installed-apps-refusal-reason"]` equals `INSTALL_REFUSAL_COPY.manifest_invalid_field` **byte-for-byte** — *"A field in that package's fredo-app.json doesn't follow the format Fredo requires."* (the governing sentence; **no reword** shipped — that byte-equality IS the "no silent reword" anchor); the specifics line's text contains the **limit number** and the **offending path**; the mono `field` chip renders the `field` string.
  - **REDDENS (a) IF:** `detail` is `""` or absent, or `field` is a generic label. **REDDENS (b) IF:** the copy sentence changed, or the chip is missing while `field` is non-empty and `detail` is non-empty.
  - **THE TRAP (verified, and bound so the tester does not mis-score it).** `RefusalBlocks.tsx` nests the chip **inside** the `detail` conditional (`{detail ? ( … {field ? (…) : null} … ) : null}`), and `client.ts` sets `field` only when it is a non-empty string — with **no fallback** (unlike `detail`, which has `FALLBACK_DETAIL`). So there are **three** independent drop points before a `field` renders: Rust `Some("")` (survives `skip_serializing_if = "Option::is_none"`), `client.ts`'s guard, and the JSX truthiness.
  - **(c) DEGENERATE CONTROL — PRE-AUTHORIZED, NON-GATING.** In the same component test, render the same call with `{code:"manifest_invalid_field", field:"capabilities.data.tables", detail:""}` and **record** the reading: the family sentence renders and **no chip appears**. Quote it. This is **NOT** a product FAIL — the component is unchanged and correct, and no UI change is in scope; the reading exists to prove (a)'s non-empty-`detail` clause is **load-bearing** rather than decorative. **No screenshot or perceptual judgement is asked of this row.**

- [ ] **F-11.11 (R-1.3 — the open-time re-application) [live]** — an older-build-shaped over-cap install fails **CLOSED** on open.
  - **DATA:** the installed `qa3240-caps-tables-16` package from F-11.1; a second root `<root-B>` is optional (one root suffices if you restore afterwards).
  - **STEPS:** (1) edit `<FREDO_DATA_DIR>/installed-apps/qa3240-caps-tables-16/manifest.json` to declare **17** tables (duplicate an entry). **Record the sha256 of the edited file.** (2) Open it from the launcher (`[data-testid="launcher-installed-app"]`) and, separately, drive one declared action from `main` via `installed_app_invoke`. (3) Restore the original `manifest.json` (sha256 back to the pre-edit value) and re-open.
  - **WHY THE EDIT SURVIVES THE INTEGRITY CHECK (verified):** `write_staged_install` **skips** `PACKAGE_MANIFEST_FILENAME` when building `record.files` (`store.rs:911-916` — *"it is not itself a payload file, so it never appears in `files`"*), and `aggregate_sha256` covers `record.files` only. So the canonical `manifest.json` is **not** in the digest set today.
  - **EXPECTED:** (2) the open **refuses**: `[data-testid="launcher-installed-app-error"]` (`role="alert"`) with **`data-refusal-code="integrity_record_corrupt"`** (`read_manifest_file` maps **any** `parse_manifest` failure to that code, `store.rs:561-569`); **NO** `installed-<id>` window is created (`tauri_manage_window action="list"` unchanged); the host stays responsive. The `installed_app_invoke` leg returns a **refusal**, never a resolved write. (3) the app opens again normally.
  - **REDDENS IF:** the caps are enforced **only** at install and not on re-read — the edit then **opens fine** (17 tables were legal before), so this row cannot pass on the pre-change tree.
  - **HONEST SCOPE — record it, do not rescore it (G-505):** the **user-visible code** for a *cap* breach on the open path is the reused `integrity_record_corrupt`, not `manifest_invalid_field`. Bind **the code the product emits**; do **not** assert that the sentence describes a cap breach — that is a PO copy question (raised as **QA-A** in the plan's `## Discussion`), **not** a row-level FAIL on this build.

- [ ] **F-11.12 (R-2.1 — documented, numerically, and consistent) [static]** — the four numbers are stated, are **inclusive**, and are **EQUAL** across doc, constants and schema.
  - **READ:** `docs/authoring-applications.md` §4 "Your own data" (the new limits block, after the declaration bullet list) and its §7 `manifest_invalid_field` row clause; the three `MAX_DECLARED_*` constants in `manifest.rs`; `x-fredo-data-caps` in `packages/fredo-authoring/schema/fredo-app.schema.json`.
  - **EXPECTED (one table, four columns, quoted side by side):** doc value ⇄ constant value ⇄ `x-fredo-data-caps` key ⇄ `limitsAreInclusive`:
    | limit | doc says | constant | schema key |
    |---|---|---|---|
    | tables | 16, "exactly 16 is fine; 17 is refused" | `MAX_DECLARED_TABLES` | `maxTables` |
    | rows per table | 10 000, "exactly 10 000 … 10 001 is refused" | `MAX_DECLARED_ROWS_PER_TABLE` | `maxRowsPerTable` |
    | rows per package | 100 000, "exactly 100 000 … 100 001 is refused" | `MAX_DECLARED_ROWS_PER_PACKAGE` | `maxRowsPerPackage` |
    | default for no-`retention` | 10 000 | (same as per-table) | `rowsPerTableDefault` |
    Plus `limitsAreInclusive: true`, and §7's row clause carrying the **same four** numbers.
  - **EXPECTED (the honesty half):** §4 states the **three residuals** — the limits count **rows, not bytes**; the **between-prune window**; a user-changed `application_data.default_max_rows` (`lifecycle.rs:113-116`).
  - **REDDENS IF:** any document number drifts from its constant (that IS the row); the doc gives a limit with **no boundary wording** (AC2's "inclusive/exclusive exactly as documented" is unverifiable if the doc never states a boundary); or the doc **overclaims** ("bounds disk usage", "the store can never exceed") — which contradicts residual 1/3 and is a FAIL of the honesty clause, not a style note.

- [ ] **F-11.13 (R-2.2 — the boundary is PROVEN, unit) [unit]** — the pair tests and the const pins exist, and are genuinely a pair.
  - **DRIVE:** `cargo test --lib --locked` from `apps/tauri/src-tauri` (disclose a `cargo test` vs `nextest` substitution, G-282). **Quote every test name VERBATIM from the committed source at the tested commit** (G-419 — never paraphrase).
  - **EXPECTED:** for **each** of the three limits, an **at-cap accepted** test AND a **cap+1 refused** test asserting `code`, `field` **and** the interpolated `detail` **byte-for-byte including the terminal period** (the Architect's §1 literals; D1 accepted). Plus the **three value pins** — `assert_eq!(MAX_DECLARED_TABLES, 16)`; `assert_eq!(MAX_DECLARED_ROWS_PER_TABLE, lifecycle::DEFAULT_MAX_ROWS)`; `assert_eq!(MAX_DECLARED_ROWS_PER_PACKAGE, RTDB_DEFAULT_MAX_ROWS as u64)`; plus the `retention`-**absent** control and the `null` / ttl-only refusals.
  - **CROSS-CHECK the anchored values (verified at `main`):** `lifecycle.rs:47` `DEFAULT_MAX_ROWS: u64 = 10_000`; `infrastructure/rtdb/store.rs:66` `RTDB_DEFAULT_MAX_ROWS: i64 = 100_000`. Quote both beside the pins.
  - **REDDENS IF:** a cap is an **alias** rather than an independent literal (an alias cannot fail — the two literals are deliberate); either equality pin is missing (then a change to `DEFAULT_MAX_ROWS` silently desynchronises the manifest budget from the pruner); or a "pair" is really one test asserting only the refuse side. **A test named for the boundary whose body never feeds an at-cap input is a FAIL here.**

- [ ] **F-11.14 (R-2.3 — kit parity) [unit]** — `fredo-app check` refuses what the installer refuses, same `code` AND same `field`, with the numbers read from the schema.
  - **DATA:** author one package dir per case from the same generator output (extract each zip's `fredo-app.json`), then run `node packages/fredo-authoring/bin/fredo-app.mjs check <dir> --json` for: **17 tables**; **index-3 `maxRows: 10001`**; **total 100 001**; **`maxRows: null`**; **ttl-only**; **`{}`**; plus two **controls** (16 tables; no `retention`).
  - **EXPECTED:** each over-cap dir exits **≠ 0** with `code`, `field` **and** `detail` equal to the installer's for the same input (the `field` strings are F-11.2 / F-11.4 / F-11.6 / F-11.8's, verbatim). Both controls exit **0** with `violations: []`. Quote `{valid, violations, notChecked}` for each. Then `grep` the kit's `lib/validate.mjs` for the literals `16` / `10000` / `100000` ⇒ **zero hits** (the numbers must come from `schema["x-fredo-data-caps"]`, the way the id rule comes from `top.id.pattern`, `validate.mjs:316`).
  - **REDDENS IF:** the kit has **no** cap handling — it then exits **0** for all six over-cap dirs (that is the pre-change reading, so this row cannot pass on the old tree). The two controls are the G-469 guard: a tool that fails everything satisfies the six refusals. A hardcoded literal reddens the grep leg even when every code matches — that copy is the second source of truth the drift gate exists to prevent.

- [ ] **F-11.15 (R-2.1 / R-2.3 — ONE artefact) [unit]** — the schema is regenerated, the drift gate is green, and the caps are published as **data**.
  - **DRIVE:** `cargo test write_the_committed_schema -- --ignored` (the **opt-in** generator — never a lifecycle hook, G-480), then `cargo test --lib --locked schema_matches_the_committed_artifact the_schema_carries`.
  - **EXPECTED:** regeneration writes the committed file; the drift gate is **green** AFTER it. The artefact carries `$defs.capabilities.properties.data.properties.tables.maxItems == 16`, `$defs.retention.required == ["maxRows"]`, `$defs.retention.properties.maxRows.maximum == 10000`, and `x-fredo-data-caps` with **all five** keys + two `notExpressibleInJsonSchema` items. **Unchanged:** `x-fredo-refusal-codes` is still the **22** strings (generated from `InstalledAppRefusalCode::ALL`, `manifest.rs:2087-2090` — verified); `MANIFEST_TOP_LEVEL_KEYS` still **8** (`:91-100`); `additionalProperties: false` at every object level; `$defs.table` still has **no** `source` property.
  - **REDDENS IF:** the artefact is hand-edited (the gate compares against an in-memory regeneration); `maxItems` is added **without** regenerating (the committed file goes stale and the gate reddens); a `retention.required` other than `["maxRows"]` ships (then R-3.2 has no schema expression and F-11.14 cannot read its rule from the artefact); **or** a build regenerates **before** the gate compares — that compares a fresh generation with itself and passes **vacuously** (the G-480 hazard ST-2's non-goal forbids).

- [ ] **F-11.16 (R-1.1 / R-8.4 fail-safe — declare nothing, install fine) [live]** — `tables: []` and an absent `capabilities` key both still install.
  - **DATA:** (a) `<out>/qa3240-caps-zero-tables.zip` — `"capabilities": {"version": 1, "data": {"tables": []}}`; (b) the **existing** committed `qa3146-no-capabilities` package (cross-link `build-capability-fixtures.mjs`'s family — **do not re-author it**).
  - **EXPECTED:** both **install** and **open**. (a)'s installed `manifest.json` records `tables: []`; opening it does **no data work at all** (`data_declaration()` returns `None` for an empty list, `manifest.rs:205-207`) — quote its mirror showing **zero** declared tables. (b) is R-8.4's invariant and must stay **green and unmodified** (cross-run `regression.md` R-8.4).
  - **REDDENS IF:** a cap check is written as a **minimum** (`tables.len() >= 1`) or placed **before** the `data.get("tables")` branch — a package that writes to no table is legal and must stay legal (the #3146 additive contract).
  - **FIXTURE-PRODUCER NOTE (real gap — report, don't improvise):** the generator's **own** local `validateCapabilities` currently rejects an empty array (`build-capability-fixtures.mjs:1888`), while the **product** accepts it (`read_capability_data` has no length rule, `manifest.rs:745-765`). ST-6 must relax that **generator** self-check for this fixture family. If the fixture is absent, this row is **UNVERIFIED (blocked by ST-6)**, never PASS.

- [ ] **F-11.17 (R-2.1 — the claim ledger) [static]** — the three new claims exist, and the ledger ⇄ doc count agrees.
  - **READ:** count `<!-- claim:C-` markers in `docs/authoring-applications.md` and `| C-` rows in `.opencode/tests/installable-apps/authoring-claims.md`. Read `C-68` / `C-69` / `C-70` and F-8.13's count literal.
  - **EXPECTED:** `C-68` (the four limits, §4), `C-69` (a present `retention` must carry `maxRows`), `C-70` (the limits arrive as `manifest_invalid_field`, **not** a new code) — each with a resolvable `satisfied-by`. **Markers == ledger rows**, and **F-8.13's `72 markers ⇄ 72 rows` literal is re-cut to the new count** — quote the new literal and the two counts you derived (re-derive from the FILES; do not take a number from any plan document). Re-cut #3572: the prior sentence named F-8.13's `67 markers ⇄ 67 rows` literal, which had drifted from the files (71 at this tip); ST-5's `C-72` brings the derived count to 72.
  - **REDDENS IF:** the three markers land without ledger rows (F-8.13 reddens — a claim with no row); or they land without re-cutting F-8.13's literal (the literal then contradicts the files). A `satisfied-by` that names `manifest.rs` symbols before ST-1 lands resolves to nothing until implementation — expected at authoring, and exactly what F-8.13's served-head resolution checks at test time.

- [ ] **F-11.18 (R-4.1 / R-4.2 — AC4's security + authoring docs) [static]** — the precondition is stated, names the pin, and is TRUE of the tree it ships on.
  - **READ:** (a) `docs/SECURITY.md` Installed Applications **Protections** list (after the four shipped mechanisms, `:193-204`); (b) its **Limitations** bullet "no sandbox of its own" (`:209`); (c) `docs/authoring-applications.md`.
  - **EXPECTED (a):** a paragraph stating that **any capability letting an installed tier write files must, in the same change, integrity-pin the canonical `<id>/manifest.json`** — covered in the install record's digest set and verified **before the manifest is read** — naming the shipped mechanisms it rests on (per-file SHA-256 `sha256_hex` `store.rs:500`; `verify_file` `:1041`; `verify_install` on the window path).
  - **EXPECTED (b):** the Limitations clause names the **two shipped consent-gated non-isolated actions** — `high-risk.process-spawn` (runs terminal commands with the user's permissions) and `high-risk.database-query` (runs SQL against the user's own connections) — so the doc does not claim "an installed app can never influence a file".
  - **EXPECTED (c):** the author-facing doc states the same precondition in author terms.
  - **EXPECTED (the truth contract — the half a grep cannot catch):** the paragraph must **NOT** claim `manifest.json` is pinned **today**. **Verified FALSE today:** `write_staged_install` explicitly skips `PACKAGE_MANIFEST_FILENAME` when building `record.files` (`store.rs:911-916`), so the digest set covers payload files only. The sentence must be a rule about a **future** capability.
  - **REDDENS IF:** the sentence claims a pin that does not exist (a doc asserting enforcement nobody built); the Limitations clause omits the two non-isolated actions; or the mechanism it cites cannot be found in the tree at the tested commit. **A row that greps only for the sentence passes even when the sentence is false** — that is why the mechanism half and the not-today half are in this row.

- [ ] **F-11.19 (R-4.3 — the review checklist) [static]** — the line exists where review happens.
  - **READ:** `CONTRIBUTING.md` §"Pull Request Checklist" (section at `:76`; existing items from `:78`).
  - **EXPECTED:** **one added item, inside that section**, saying that a change letting an installed application **write files** must integrity-pin `<id>/manifest.json` **in the same PR** (covered by the install record's digest set, verified before the manifest is read), with the reason (an unpinned manifest is authored by the code it constrains) and a link to SECURITY. Quote the item **and its neighbours** — it must be a checklist item, not prose elsewhere in the file.
  - **REDDENS IF:** the line lands in a different section; or it states the rule **without** the pin requirement ("remember security" is not a check). **A line added to `SECURITY.md` alone does not satisfy this row** — AC4 names a review checklist.

- [ ] **F-11.20 (AC4 / R-4.4 + NFR-3 — no vocabulary growth, no reach added) [static + unit]** — the 22 codes and the 8 actions did not move.
  - **DRIVE:** (1) **enumerate** `apps/tauri/src-tauri/capabilities/` with a **directory listing** (never a Glob — G-024/G-105) and diff it; (2) `cargo test --lib --locked` on the enum's count + wire-string pins; (3) `pnpm --filter @fredo/ui test:run src/shared/installed-apps/__tests__/refusals.test.ts`; (4) read §7 of the authoring doc and `dispatch.rs`'s `DISPATCH_TABLE`.
  - **EXPECTED:** (2) green on `InstalledAppRefusalCode::ALL.len() == 22` (`mod.rs:359`) + the distinct-wire-string pin (`:378`); (3) green on `toHaveLength(22)` (×2, `:34`/`:89`), `Set(sentences).size === 22` (`:44`) and the exact key-set vs `INSTALL_REFUSAL_COPY` (`:47`); (4) the doc's §7 still carries **22** code rows; `x-fredo-refusal-codes` still **22**; `DISPATCH_TABLE` still **8** actions **in order** (`dispatch.rs:87-96`); (1) **exactly one** capability file matches an `installed-<probe>` label and it grants the ordered 8-entry named companion-host permission set re-cut by Spec #3502 (`regression.md` R-1.3's property — quote it, do not re-derive it).
  - **REDDENS IF:** a **23rd code** ships (report it as a **plan defect**, never accept it as "the natural place" — R-8.2's committed row already forbids it and stays byte-unmodified); or a command/capability is added to carry the precondition (R-4.4: **recorded, not built**; `installed-app-commands.json` and `capability_guard.rs` carry nothing for this precondition — their Spec #3502 re-cut is the named companion-host boundary's).
  - **`field` is deliberately OUTSIDE this row:** it is free-form (`Option<String>`, `mod.rs:294-301`, never matched or parsed anywhere), so a closure property over field values would be an **invented** contract. The exact values are asserted per-row (F-11.2 / F-11.4 / F-11.6 / F-11.8).

---

### Executors and required data (G-409 — nothing is owned nowhere)

| Row | Executor | Instrument / producer |
|---|---|---|
| F-11.1–11.9, 11.16 | **Tester** `[live]` | isolated env, `tauri_driver_session`, `installed_app_install{archivePath}` from `main`; directory listings of `installed-apps/` **and** `installed-apps-staging/`; native UIA + capture for child mirrors |
| F-11.10(a) | **Tester** `[live]` | rejected-object JSON read from `main` via `tauri_webview_execute_js` |
| F-11.10(b)+(c) | **Tester** `[unit]` | committed component test in `InstalledAppsSettings.test.tsx`'s `throw {code, detail, field}` shape; triple read from the generator's caps expected-output |
| F-11.11 | **Tester** `[live]` | the install root is directly editable — `manifest.json` is **outside** the digest set |
| F-11.12, 11.17–11.20 | **Tester** `[static]` | `Read`/`Grep` + `run-exitcode.ps1` |
| F-11.13, 11.15 | **Tester** `[unit]` | `cargo test --lib --locked` (disclose `nextest`, G-282) |
| F-11.14 | **Tester** `[unit]` | `node packages/fredo-authoring/bin/fredo-app.mjs check <dir> --json` |

**Required test data.** *All* of it comes from the **extended** `build-capability-fixtures.mjs`
(ST-6's Work line; the caps additions are specified in `../fixtures/build-capability-fixtures.caps-additions.md`):

| Fixture | Shape | Serves |
|---|---|---|
| `qa3240-caps-tables-16` | 16 tables × 1 row | F-11.1 |
| `qa3240-caps-tables-17` | 17 tables each `retention:{maxRows:1}` (declared total 17), 17th named `audit_log` | F-11.2, F-11.9 (refused leg) |
| `qa3240-caps-pertable-10000` | 4 tables, `tables[3]`=`events` `maxRows: 10000` | F-11.3 |
| `qa3240-caps-pertable-10001` | 4 tables, `tables[3]`=`events` `maxRows: 10001` | F-11.4 |
| `qa3240-caps-total-100000` | 10 tables, **no** `retention` | F-11.5 |
| `qa3240-caps-total-100001` | 11 tables: ten × 10 000 + index 10 `audit_log` × 1 | F-11.6 |
| `qa3240-caps-total-default-sum` | 11 tables, **no** `retention` (110 000) | **F-11.7** (the default-arm discriminator) |
| `qa3240-caps-maxrows-null` | `tables[2]`=`notes`, `{"maxRows": null}` | F-11.8(a) |
| `qa3240-caps-ttl-only` | `tables[2]`=`notes`, `{"ttlDays": 30}` | F-11.8(b) |
| `qa3240-caps-retention-empty` | `tables[2]`=`notes`, `{}` | F-11.8(c) |
| `qa3240-caps-no-retention` | **no** `retention` key | F-11.8(d) — **the control** |
| `qa3240-caps-zero-tables` | `"data": {"tables": []}` | F-11.16(a) |
| `qa3240-caps-retry` (**two archives, ONE id**) | refused = 17 tables; corrected = 16 tables, **openable + self-driving**, one declared-write probe | **F-11.9** |
| `qa3240-caps-prune-2` | one table named `probe_rows` declaring `retention:{maxRows:2}`, **openable** so the table materialises on open | the `application-data` **R-6 extension** clause (b) |
| `qa3146-no-capabilities` | **already committed** | F-11.16(b) |

**Fixture-shape constraints ST-6 must honour, or the rows stop discriminating:** *(a)* every table in
the **count** family declares `retention:{maxRows:1}` **declared budget** — a table with no `retention`
is budgeted 10 000, so 16 of them would total 160 000 and breach R-3.1 before the count rule is
reached; *(b)* the per-table fixture puts the offender
at **index 3** so a hardcoded `[0]` reddens F-11.4; *(c)* the total fixture keeps every table
≤ 10 000 **and** the count ≤ 16 so only R-3.1 can fire; *(d)* the retry pair shares **one id** in two
distinctly-named archives; *(e)* the numbers are read from the **schema**, never hardcoded.

---

## AC-12 — the package contract gains a ROUTING KEY, and the installed action vocabulary is NOT widened (#3433 ST-1)

> **Spec #3433 EXTENDS this suite IN PLACE** (every earlier group keeps its ids and its subjects).
> The declared order row (`capabilities.orderActions`) gains ONE optional key, `hostAction`, legal only
> at `manifestVersion: 3`. This group owns the PACKAGE-FACING half of that change — the dispatch table
> it must name, and the installer that must accept the new version through the SHIPPED vocabulary.
> The declarability rule's four-reader detail (Rust rule, generated schema, authoring kit, frontend
> registrar) stays in `.opencode/tests/installed-order/` **F-17**, which already owns that set
> (G-512 — one suite owns a shared literal's consumers; this group does not restate it).
>
> **Policy:** these rows are `static`/`live` as tagged; #3433's plan declares `live` once, and the
> plan's live receipts are `installed-order` F-23 / F-24.
>
> **Row ids are PROVISIONAL** (`F-12.1`, `F-12.2`), reserved after reading this file's tail (`F-11.20`)
> at `6c027efe2d6b2f0293c6aae434815a47b4d4aab4` (G-549).

- [ ] **F-12.1 (R-2h, ST-1) [static + unit] — `hostAction` names a member of the UNCHANGED dispatch table, in its shipped ORDER.**
  - **DRIVE:** `cargo test --manifest-path apps/tauri/src-tauri/Cargo.toml --lib --locked installed_apps`
    (the `dispatch` module's ordered-exact-set pin), then read `installed_apps/dispatch.rs:87-96`.
  - **EXPECTED:** `DISPATCH_TABLE` is **8** rows **in order** — `application_data_read`,
    `application_data_write`, `application_data_delete`, `application_data_declare`,
    `db_query_execute`, `db_result_page`, `pg_database_reset`, `spawn_terminal_session` — and the v3
    routing key accepts ONLY these names (an unknown name is `manifest_invalid_field` at
    `capabilities.orderActions[i].hostAction`). `CapabilityId::ALL` stays **4** and
    `CapabilityRefusalCode::ALL` stays **6** in order (`authority.rs:97`, `:188-197`).
  - **REDDENS IF:** a 9th row ships to carry the run (the plan's no-widening constraint is violated —
    report it as a plan defect, never accept it as "the natural place"); a row is REORDERED (the pin is
    order-sensitive); or the routing key accepts a command the table does not carry.
  - **Edge:** a `hostAction` naming a built-in-only command the tier already ships
    (`spawn_terminal_session`) — legal to NAME, and refused per call by the tier's own declaration
    check; the same `hostAction` on two rows (legal).

- [ ] **F-12.2 (R-2h, ST-1) [live] — a v3 package INSTALLS through the shipped installer with NO new refusal code, and a v2 package carrying `hostAction` is refused at the exact field.**
  - **DRIVE:** Settings → **Third-party apps** (`[data-testid="settings-nav-installed-apps"]` →
    `[data-testid="installed-apps-pane"]`) → `[data-testid="installed-apps-install-button"]`, choosing
    (a) the generated archive `qa3433-notes` (`manifestVersion: 3`, **six** declared actions — FOUR
    `hostAction`-routed and TWO app-local; built by
    `fixtures/build-order-fixtures.mjs`, see the README's §7); then (b) its BEFORE-world sibling
    `qa3433-notes-v2-routed` — the SAME manifest with `manifestVersion` lowered to `2` and the
    `hostAction` key left in place, generated by the same script so the refusal is reproducible and the
    package deterministic. Read the rendered refusal code + field.
    *(Literal repaired in round 2: this line said "five declared actions"; the F-CF-2 row added a sixth
    declaration, so the count is six. F-12.2's EXPECTED reads the count from the list, so this is a
    descriptive repair, not a row re-cut.)*
  - **EXPECTED:** (a) installs, appears in the list with its declared order-action count, and opens;
    (b) is REFUSED with the **shipped** `manifest_unknown_field` (one of the frozen 22) at
    `capabilities.orderActions[0].hostAction` — the rendered field string is the deep path, not the
    bare `capabilities.orderActions`. The frozen vocabulary gains no code (`InstalledAppRefusalCode`
    stays **22**; the copy map stays 22 rows).
  - **REDDENS IF:** (b) installs (a v2 package silently gains a routing key it cannot use), the refusal
    code is new, or its `field` is the bare array path (the doc/tool parity rule: the field names the
    offending key).
  - **Edge:** the fixture installed twice (the shipped `already_installed` refusal, unchanged); a v3
    package with NO `orderActions` (installs — the key is optional); a v3 row with `hostAction` naming
    `spawn_terminal_session` (installs — the tier decides per call, `installed-order` F-24).

---

## AC-13 — the addon folder source and the ONE app inventory (#3503)

> **Spec #3503 EXTENDS this suite IN PLACE** (every earlier group keeps its ids and its subjects). The
> feature adds a SECOND source for third-party apps: a user-chosen **addon folder** whose direct
> subfolders are apps — the folder IS the package, so there is no archive and no copy into the install
> root.
>
> **Policy:** `live` for the behavioural rows, declared once in the plan's `## QA Expert` section; the
> documentation rows (ST-5) and the guardrail rows (ST-6) are `[static]` in their own text.
> **Row ids are PROVISIONAL** (`F-13.1` … `F-13.32`), reserved after reading this file's tail (`F-12.2`)
> at `ba1f2180` (G-549).
>
> **The addon fixture tree is a FOLDER tree**, committed at `fixtures/addon/` (authored by the QA Expert
> WITH this group — see its README, which states the shipped validity rule the tree's "valid" claims rest on
> and the ONE intended discovery result). The live addon root is **the round's own COPY** of that tree —
> round 1 used `.opencode/tmp/3503/addon-root` (with `addon-other` for the change leg); the pre-fix text said
> `addon-live/apps`. It is a COPY of the committed tree, plus `decoy-app/` as its SIBLING, so a leg may mutate
> it freely; the tester's levers and their `.opencode/`-first spelling are named in that README.
>
> **Child reads are unchanged from this suite's rules.** An addon app's window is an `installed-<id>`
> window: `tauri_webview_*` times out against it (see **Child evidence transport**), so read the child's
> own rendered text (native accessibility read) + a native capture. The feature ships **no OTLP
> producer** — the live receipts are the rendered **webview** receipts plus the `fredoapp`
> **Serve-line receipt** (below).

### Addon fixtures (`fixtures/addon/`, committed)

| Folder | `fredo-app.json` | Renders / proves | Serves |
|---|---|---|---|
| `qa3503-addon-valid/` | valid, id `qa3503-addon-valid` | a static page | F-13.7, F-13.8, F-13.24 |
| `qa3503-addon-second/` | valid, id `qa3503-addon-second` | a static page | F-13.24, F-13.25 |
| `qa3503-addon-probe/` | valid + `capabilities.data.tables{notes}`; `main.js` loads one `script-src 'self'` sub-resource per leg (`probe-control.js` is the mandatory control) and writes `ADDON-PROBE …` lines as visible text | `ADDON-PROBE app=<id> …` per leg (`manifest`, `control`, `link`, `crossId`, `declared`, `undeclared`, `highRisk`); the READING is the HOST serve line's `status` | F-13.11, F-13.20 |
| `qa3503-addon-poll/` | valid; `main.js` loads `./poll-control.js?n=<tick>` every 2 s | `ADDON-POLL n=<n> load=<ok\|refused>` plus one HOST serve line per tick | F-13.27 |
| `broken-no-manifest/` | **none** | — | F-13.9 (`no_manifest`) |
| `broken-entry/` | valid; `entry.document` names a file that is not shipped | — | F-13.9 (`entry_missing`) |
| `reserved-path/` | valid + a committed `__fredo/` directory | — | F-13.9 (`reserved_path`) |
| `reserved-id/` | valid, id **`terminal`** | — | F-13.15 (`id_reserved`) |
| `bad-field/` | **deliberately INVALID**: a 316-char `description` past the shipped 280-char cap (`manifest.rs:118`); `index.html`/`main.js` and every other field are valid | — | F-13.9 (`manifest_invalid_field`), F-13.35 |
| `conflict-a/`, `conflict-z/` | both id `qa3503-conflict` | — | F-13.16 |
| `ADDON-ESCAPE.txt` | content `ADDON-ESCAPE-SEEN`, one level ABOVE the app folders but INSIDE the addon root | — | F-13.11, F-13.12 |

### Environment / driver (additions)

| Item | Value |
|---|---|
| Live addon root | **the round's own COPY root** — e.g. `Copy-Item -Recurse fixtures/addon/* .opencode/tmp/3503/addon-root/`, then copy `qa3503-addon-valid` → `addon-other/` for F-13.25 (round 1's paths; the pre-fix plan text said `addon-live/apps`) |
| Configured folder | `installed_apps_addon_folder_set{folderPath:"<abs>/<the round's live copy root>"}` from `main` (the native picker is NOT drivable — F-13.1's named limitation) |
| Store under test | `<FREDO_DATA_DIR>/installed-apps-addon-folder.json` (ST-1) |
| Gate re-arm | delete the acknowledgement store (`acknowledgement.rs`; the file `mod.rs:159` names) before F-13.19 |
| Serve-line receipt | unchanged from this suite's `Serve-line receipt`; the addon arm serves through the same `fredoapp` handler |

- [ ] **F-13.1 (R-1.1) [live]** — `settings-nav-installed-apps` → `installed-apps-pane`; activate
  `settings-addon-folder-choose`; then drive `installed_apps_addon_folder_set{folderPath:"<abs>/<the round's live copy root>"}`
  from `main`.
  - **EXPECT:** `installed_apps_addon_folder_get` reads `{state:"ok", path:<the same absolute path>, appCount:N}`;
    `settings-addon-folder-path` renders that path as text; a second read is byte-identical. **REDDENS IF:** a
    re-read reads `unset` (nothing persisted) or `"path":null` instead of an ABSENT key.
  - **NAMED LIMITATION (G-560, this branch only):** the picker arm (`folderPath` absent/blank →
    `rfd::FileDialog::pick_folder()`) is a native modal the driver cannot script —
    `logic-verified, no discriminating run`.
  - **EDGE:** a FILE path reads `unreadable`; re-choosing replaces the path.

- [ ] **F-13.2 (R-1.2) [live]** — activate `settings-addon-folder-clear`, then read the store file and re-read `get`.
  - **EXPECT:** `state:"unset"` with the `path` key ABSENT; the file still EXISTS carrying `"version":1`
    with no `addonFolder` key; a listing shows no addon app. **REDDENS IF:** clear deletes the document, or
    the pane and `get` disagree.
  - **EDGE:** clearing twice is idempotent; a blank `addonFolder` string reads as unset.

- [ ] **F-13.3 (R-1.3) [live]** — choose the addon root, then quit and relaunch the dev instance against the
  SAME env lease; read the listing and `get` before touching the pane.
  - **EXPECT:** the same absolute path resolves, the launcher already lists the addon apps, no choose step
    was needed. **REDDENS IF:** the relaunched process reads `unset`.
  - **EDGE (fail-closed):** hand-mutate the document to `{"version":2}` (or an unknown key) → the relaunch
    reports `unset`, plainly, never a crash.

- [ ] **F-13.4 (R-1.4a) [live]** — drive three worlds by POINTING THE CONFIGURED FOLDER at each subject
  (no rename/delete verb needed) and read `settings-addon-folder-state` + `get` after each: (1) a path that
  does not exist; (2) an existing regular FILE; (3) a readable directory with ZERO subdirectories; then point
  back at the full root.
  - **EXPECT:** `missing`, then `unreadable`, then `empty` — each as rendered WORD text (never colour alone),
    and `get`'s `state` equals the rendered word; re-pointing at the full root reads `ok` again. **REDDENS IF:**
    a world reports the wrong word (`unreadable` for a missing path, `ok` for a folder with no subfolders) or
    the state is colour-only.
  - **LEVER (re-cut, FIX-4 / round 1's F-3):** the configured-folder change `+` a pre-built subject folder —
    NEVER a rename/delete. The row's MEANING (three distinct conditions, three distinct rendered words) is
    what is driven, and every leg is a lever the round holds. **DO NOT re-cut this row to a rename/delete form.**
  - **EDGE:** the folder's condition is a state value, never one of the frozen 22 refusal codes.

- [ ] **F-13.5 (R-1.4b) [live]** — in the `missing` world (F-13.4 leg 1), read the launcher and the pane.
  - **EXPECT:** the launcher shows EXACTLY the SHOWABLE in-build set — **five** entries (`SQL Studio`,
    `Mission Monitor`, `Settings`, `Terminal`, `Wireframe`, each `app-source-badge-in-build`) — judged as
    **SET-EQUALITY against the healthy baseline**, never against a literal count; every installed package still
    listed; host interactive; no console `Error:`/`Uncaught`. **REDDENS IF:** an in-build entry is hidden, the
    listing aborts, or the addon error replaces the registry list (the error is LOCAL).
  - **THE SEVEN ARE A DIFFERENT SET (re-cut, FIX-4 / round 1's F-2, G-419):** the launcher renders
    `ALL_FEATURES.filter((f) => f.showable)` (`applicationRegistry.ts:77`); `theming` (`ThemingFeature.tsx:16`)
    and `dev-mode` (`DevModeFeature.tsx:12`) are `showable = false`, so FIVE — not seven — is the correct
    in-build count on this surface. The **seven** figure is `RESERVED_APP_IDS` (`manifest.rs:103-111`), the ids
    a folder app may never take (F-13.15); it is NOT the launcher's showable set. **DO NOT re-cut the "seven"
    in `authoring-claims.md`** — that claim is about `RESERVED_APP_IDS` and is correct.
  - **EDGE:** the choose/clear controls stay enabled in every world.

- [ ] **F-13.6 (R-1.5) [live + static]** — place `decoy-app/` (a VALID manifest) as a sibling of the
  configured addon root; read the inventory. Then read the resolution's candidate roots.
  - **EXPECT:** the decoy never appears; the resolution consults exactly `<FREDO_DATA_DIR>/installed-apps/`
    and the resolved addon folder, with no third root and no parent walk. **REDDENS IF:** the decoy appears
    (the refusal is about the ROOT, not the package) or a second candidate root is read.
  - **EDGE:** pointing the addon folder at a PARENT of the prior root is legitimate (that parent IS the
    configured folder) — record it, do not fail it.

- [ ] **F-13.7 (R-2.1a) [live]** — with the addon root configured, read `installed_apps_list` and the launcher.
  - **EXPECT:** `qa3503-addon-valid` appears ONCE with `origin:"addon-folder"` and as a launcher entry
    carrying `app-source-badge-third-party`; NO invalid folder and NO `reserved-id` appears — the intended
    invalid set is the five named in `fixtures/addon/README.md` (`bad-field`, `broken-entry`,
    `broken-no-manifest`, `reserved-id`, `reserved-path`).
    **REDDENS IF:** absent, `origin:"installed"`, or listed twice.
  - **EDGE:** an app whose folder name differs from its manifest id lists under the MANIFEST id.

- [ ] **F-13.8 (R-2.1b) [live]** — activate the addon entry, acknowledge, then list the install root and the windows.
  - **EXPECT:** an `installed-qa3503-addon-valid` window with the app's own UI (`installed-app-root` in the
    child's rendered text); `<FREDO_DATA_DIR>/installed-apps/` gains NO `<id>/` directory — **no archive, no
    copy** — and the addon document is unchanged. **REDDENS IF:** the install root gains an `<id>/` tree, the
    label is `app-<id>`, or no window opens.
  - **EDGE:** a second open focuses the existing window; closing/re-opening still copies nothing.

- [ ] **F-13.9 (R-2.2a) [live]** — with the configured folder over a COPY of the committed tree, read every
  `settings-addon-folder-invalid` row and the `get` JSON.
  - **EXPECT (SET-EQUALITY — a count, or "one of the frozen 22", is NOT enough; FIX-3a):** the invalid set
    equals EXACTLY these FIVE (folder → code), in folder-name ascending order, each row naming the FOLDER plus
    that code's human-readable `detail` as text and the code riding `data-refusal-code`:
    `bad-field` → `manifest_invalid_field`, `broken-entry` → `entry_missing`,
    `broken-no-manifest` → `no_manifest`, `reserved-id` → `id_reserved`, `reserved-path` → `reserved_path`;
    the set is identical across two reads. **REDDENS IF:** a row is missing, an EXTRA invalid folder appears
    (an open-ended "one row per invalid folder … plus one of the 22" is SATISFIED by a fixture that became
    invalid — that is exactly the round-1 defect this re-cut closes, G-520), a code is outside the frozen 22
    (`mod.rs:277-300`), the detail is the bare code, or the order differs.
  - **EDGE:** `broken-entry` is `entry_missing` (a valid manifest naming a file that is not there), never
    `no_manifest`. The COMMITTED TREE's own validity, as its own read, is F-13.35.

- [ ] **F-13.10 (R-2.2b) [live]** — in the SAME read as F-13.9, open the valid addon app and an in-build app.
  - **EXPECT:** `qa3503-addon-valid` still lists and still OPENS while the invalid folders are named;
    `appCount` counts VALID folders only — **7** over a copy of the committed tree (the intended count, per
    `fixtures/addon/README.md`). **REDDENS IF:** one invalid folder aborts the scan or suppresses a
    valid row, or `appCount` counts invalid folders.
  - **EDGE:** fixing a broken folder drops its row and raises `appCount` by one, with no restart.

- [ ] **F-13.11 (R-2.3a) [live + static]** — open `qa3503-addon-probe`; read the child's `ADDON-PROBE …` lines
  (native accessibility read) + a native capture, AND the host's `installed-app serve` lines for the SAME
  requests (`telemetry-query.ps1` over `telemetry_logs`, target `fredo`).
  - **RE-CUT IN ROUND 3 (Fix Plan F-2).** The live legs used to call `fetch()`, but the shipped child policy
    `INSTALLED_APP_CSP` (`scheme.rs:97`) reads `…; connect-src ipc: http://ipc.localhost; …` with **no
    `'self'`**, so EVERY fetch — the mandatory control included — read `refused:Failed to fetch`: a FAILED
    DRIVE, never a product reading. The probe now loads a `script-src 'self'` sub-resource per leg (the
    transport the product's own bootstrap uses for `entry.module`, `bootstrap.js:440-451`) and the READ moves
    to the HOST, which emits one serve line per handled request carrying `status` (`serve_line`,
    `scheme.rs:1109-1130`, called at `:1185`). **The CSP is NOT widened** — that would be a product
    security-posture change, a PO amendment with its own rows.
  - **PRECONDITION (record it):** the declaration FILE exists in the live copy —
    `Get-Item .opencode/tmp/3503/addon-root/qa3503-addon-probe/fredo-app.json`. Without it a 404 is
    indistinguishable from a missing file (G-430).
  - **EXPECT (live) — a two-sided pair on the HOST channel:**
    (1) **the red leg:** the serve line for `…/qa3503-addon-probe/fredo-app.json` reads **`status=404`** while
    that file EXISTS — `serve_addon_app` refuses a folder app's declaration explicitly (`scheme.rs:957-962`),
    and the detail rides the response BODY (`not_found` sets no `reason`, `:808-815`) — and the declaration's
    bytes appear in NO response;
    (2) **the MANDATORY control, same shape, opposite status:** the serve line for
    `…/qa3503-addon-probe/probe-control.js` reads **`status=200`** with `bytes>0`, AND the child's line reads
    `control=loaded:ADDON-CONTROL-OK` (the marker the served script set — it EXECUTED).
    **REDDENS IF:** the declaration's serve line reads `200` (or its bytes appear), the control's serve line is
    absent or not `200`, or the control's script did not execute — the instrument then reads, not the product:
    a FAILED DRIVE, never a PASS. **The child's own `manifest` line CANNOT discriminate:** every response
    carries `X-Content-Type-Options: nosniff` (`scheme.rs:1139`), so a SERVED declaration (typed
    `application/json`, `:326`) and a REFUSED one BOTH fail to execute — identical in the two worlds (G-520).
    It is CORROBORATION only.
  - **EXPECT (static):** the addon arm routes every request through the same sanitiser — quote `route` /
    `sanitize_relative` (`scheme.rs:189-296`) and their shipped pins, and assert that a path which WOULD
    resolve to `ADDON-ESCAPE.txt` (the sentinel EXISTS at the addon root, one level above the app folder)
    yields `Escapes` rather than being joined and served. The sentinel's existence is what makes the pin
    discriminating. **REDDENS IF:** the sanitiser is absent or bypassed on the addon arm. *(The escape leg was
    FIRST written as a live `fetch` of a traversal; that is undrivable regardless of the CSP because the
    WHATWG URL parser normalizes `..`/`%2e%2e` out of a path BEFORE any request leaves the document, so the
    traversal half binds the SANITISER and the live half binds the two legs above.)*
  - **REDUCED-DRIVE FALLBACK (pre-authorised, G-300):** if no two-sided host reading can be produced on this
    host, record the live half **`UNVERIFIED` with that named blocker** — **never a PASS by plausible
    reading**; the clause is then carried only by the two committed `scheme.rs` pins that DO run
    (`the_folder_apps_declaration_is_not_servable_but_its_files_are`,
    `a_traversal_out_of_the_folder_apps_root_is_refused`). AC2 stays FAIL on a `live` policy if the live half
    is not driven — the fallback is the honest record, not a pass.
  - **EDGE:** the `crossId` line (a SIBLING app's id path) is a READING only — plan Discussion 1 owns whether
    `/<other-id>/…` must be refused; do not fail this row on it in either direction. `probe.txt` is RETAINED
    (`./probe.txt` is still a served file): its serve line (a plain-file `200`) is an independent
    corroboration if the round wants one, but it drives NO leg.

- [ ] **F-13.12 (R-2.3b) [live]** — create a symlink inside the probe app's folder (in the ROUND's live copy)
  pointing at `ADDON-ESCAPE.txt`, re-open or re-read the probe, and read its `link` line **plus that request's
  HOST serve line**.
  - **EXPECT:** the child's line reads `link=error` (the element cannot execute in EITHER world — nosniff),
    while the HOST serve line for `…/qa3503-addon-probe/link.txt` reads **`status=404`** — a NON-regular file
    is never served (`serve_addon_app`, `scheme.rs:977-983`) — **versus `200`** were it followed; and the SAME
    document's `control` serve line still reads `200` — the pair is the discrimination. **REDDENS IF:** the
    `link.txt` serve line reads `200`, or `ADDON-ESCAPE-SEEN` appears in any response, or either line is
    missing.
  - **PRECONDITION:** record `Get-Item <the link>` showing a reparse point AND that the sentinel exists at the
    addon root. Without the reparse point the leg's 404 is a plain "no file at this path" and proves nothing
    (G-430).
  - **LEVER / DISPOSITION (settled in round 3 — round 2's F-3):** `New-Item .opencode/tmp/3503/<path>
    -ItemType SymbolicLink` is refused by the **OS**, not the sandbox — `NewItemSymbolicLinkElevationRequired`
    (*"Administrator privilege required"*) on a host without Developer Mode — and the committed pin that
    carries the predicate (`scheme.rs`, `a_symlink_in_the_folder_app_is_never_followed`) **self-skips** on
    such a host, so it is not a receipt here. **Record this leg `UNVERIFIED` with that reason (its
    pre-authorised form) — never a PASS by plausible reading.** **Both substitutes are REFUSED BY NAME:** a
    **directory junction** can only target a DIRECTORY, so it cannot stand at the row's `link.txt` path (whose
    datum is a FILE link to `ADDON-ESCAPE.txt`); and even as a directory it is refused by `is_file()` for
    *being a directory*, not for being a reparse point — the same reading in both worlds (G-520). A **hard
    link** (`New-Item -ItemType HardLink`) is elevation-free but is a REGULAR file by construction, so it
    would legitimately read `200` and redden a CORRECT product. The only route to a live reading is Developer
    Mode/elevation — a host/operator setting, not a fix. Do not spend a future round's drive on either
    substitute.

- [ ] **F-13.13 (R-3.1a) [live]** — open the launcher with the addon root configured; read every badge and
  accessible name.
  - **EXPECT:** one entry per SHOWABLE in-build id (the five of F-13.5) with `app-source-badge-in-build`, one per
    third-party app with `app-source-badge-third-party`; the third-party count equals installed packages plus
    valid addon folders (quote both counts); each badge is a WORDED label; and because both tile types carry an
    `aria-label` that MASKS their subtree, each entry's composed accessible name ALSO carries its class
    (`"<displayName>, in-build app"` / `"<displayName>, third-party app"`, development clause retained third).
    **REDDENS IF:** an in-build id is missing, a badge is absent, a count is short/over, the class is
    colour-only, or an accessible name omits its class.
  - **EDGE:** `LauncherAppGrid.tsx:97`'s `aria-label="Applications"` is a RETAINED class-neutral control. The
    shipped name pins (the tile's `getByRole('button', { name: '<displayName>' })` class and the grid's
    `aria-label={feature.name}` pins) are re-cut by ST-3 in the SAME capsule (G-473) — assert the NEW composed
    name and quote the re-cut pins.

- [ ] **F-13.14 (R-3.1b) [unit]** — `pnpm --filter @fredo/ui test:run` on
  `apps/ui/src/shared/app-inventory/__tests__/`.
  - **EXPECT:** output set equals the two inputs' union; order is in-build (registration order, deduped) then
    third-party by id ascending; `sourceClass` ∈ the two literals; `origin` present iff third-party, an
    ABSENT key otherwise. **REDDENS IF:** a member is invented/dropped, `origin:null` is emitted, or an
    in-build id appears twice.
  - **EDGE:** an empty third-party input yields exactly the in-build entries.

- [ ] **F-13.15 (R-3.2) [live]** — with `reserved-id/` (id `terminal`) in the addon root, read the inventory,
  the invalid rows and `get`.
  - **EXPECT:** the folder is named refused with `id_reserved`; EXACTLY ONE `terminal` entry exists, class
    `in-build`, opening `app-terminal`. **REDDENS IF:** two `terminal` entries exist, or the addon `terminal`
    opens anything.
  - **EDGE:** repeat with `settings` and `mission-monitor` — all seven `RESERVED_APP_IDS` (`manifest.rs:103-111`).

- [ ] **F-13.16 (R-3.3) [live]** — `conflict-a/` and `conflict-z/` both declare id `qa3503-conflict`.
  - **EXPECT:** EXACTLY ONE inventory entry for the id, and `settings-addon-folder-conflict` names the id and
    BOTH folder names with `picked:"conflict-a"` (code-unit-first). **REDDENS IF:** two entries, no conflict
    row, or the other folder is picked.
  - **EDGE:** two reads of an unchanged folder set give the same `picked`. An addon id equal to an INSTALLED
    package's id resolves to the registry — one entry reading `origin:"installed"`.

- [ ] **F-13.17 (R-3.4a) [live]** — activate one in-build entry and one third-party entry FROM THE LAUNCHER.
  - **EXPECT:** the in-build entry opens `app-<id>` and NO `installed-` window; the third-party entry renders
    `third-party-warning-dialog` and opens `installed-<id>` only after acknowledgement. **REDDENS IF:** a
    third-party entry opens an `app-<id>` window or opens without the gate.
  - **EDGE:** the two window classes are a security posture — expecting ONE backend command is wrong.

- [ ] **F-13.18 (R-3.4b) [static]** — grep `apps/ui/src` for `openAppInOwnWindow` and `openInstalledApp` and
  their call sites.
  - **EXPECT:** exactly ONE call site each, both inside `apps/ui/src/shared/app-inventory/appInventory.ts`;
    no component imports either directly. **REDDENS IF:** a second call site exists.
  - **EDGE:** quote both sites and the file list (G-524).

- [ ] **F-13.19 (R-4.1) [live]** — delete the acknowledgement store (re-arm), then open the addon app FROM THE
  LAUNCHER: decline first, then acknowledge.
  - **EXPECT:** `acknowledgement_required` and NO window built — `third-party-warning-dialog` renders,
    declining renders `launcher-installed-app-open-declined`, `tauri_manage_window list` shows no
    `installed-qa3503-addon-valid`; after acknowledging the window opens with no second dialog; the DIRECT
    call returns the same outcome. **REDDENS IF:** a window is built without an acknowledgement (the silent
    window), or an acknowledged id re-prompts.
  - **MANDATORY CONTROL:** the identical sequence against a zip-installed app fires the gate identically
    (the addon arm carries no bypass). Acknowledging A does not enable B (per-id store).

- [ ] **F-13.20 (R-4.2) [live]** — open `qa3503-addon-probe` (acknowledged) and read its `ADDON-PROBE` lines:
  a declared-table read, an undeclared action, and a declared `high-risk.*` capability with no consent.
  - **EXPECT:** the declared read resolves; the undeclared action is refused `action_not_declared` with its
    fixed detail verbatim; the high-risk invoke is `consent_required` and, after consent in the pane,
    resolves — exactly as for an installed package. **REDDENS IF:** the declared read is refused (the addon
    arm lost the tier), an undeclared/high-risk call resolves (extra reach), or a detail is missing.
  - **EDGE:** the probe speaks only through the host-injected `window.__FREDO_INSTALLED__` shim
    (`scheme.rs:601`, `:676`); a raw-command probe is testing the ACL (F-7.10), not this row.

- [ ] **F-13.21 (R-4.3) [static]** — parse every `apps/tauri/src-tauri/capabilities/*.json` with a
  `windows`/`webviews` matcher; read the label minting site.
  - **EXPECT:** exactly one file matches `installed-*`, its `windows` is exactly `["installed-*"]`, no
    `webviews`, no `remote`, and its `permissions` is exactly the ordered 8-entry named companion-host
    set re-cut by Spec #3502 (`core:event:allow-listen`, `core:event:allow-unlisten`,
    `core:event:allow-emit`, `allow-companion-binding-get`, `allow-companion-binding-teleport`,
    `allow-installed-apps-list`, `allow-llm-chat-with-status`, `allow-installed-app-invoke`; every
    `core:*` entry inside the 3-entry `core:event` allowlist); the addon window's label is
    `installed-<id>` — the SAME prefix, so one capability covers both sources. **REDDENS IF:** a second
    file matches `installed-*`, a permission outside the ordered named set appears, a `core:*` outside
    the 3-entry event allowlist appears, a `webviews`/`remote` entry appears, or the addon arm mints
    another prefix.
  - **CONTROL:** the same parse on a tree with a changed addon label prefix finds ZERO matches.

- [ ] **F-13.22 (R-4.4a/b) [static]** — quote and judge the sentences in `docs/SECURITY.md`,
  `docs/authoring-applications.md` and `docs/ARCHITECTURE.md`.
  - **EXPECT:** `[NEW]` the three positive trust premises (user-managed folder → no whole-file hash pin exists
    and none is claimed; what IS enforced is confinement + single-root + re-validated declaration failing
    closed; no file-writing capability, so an app cannot rewrite its own declaration); `in-build` vs
    `third-party` vocabulary in all three, with the retired spellings gone and internal identifiers RETAINED.
    **REDDENS IF:** a doc claims a verification/hash/signature property that does not exist, calls the folder
    source verified, or renames an internal identifier.
  - **EDGE:** a re-cut is a REWRITE of the falsified sentence, never an appended note (G-555). Quote each
    sentence + its polarity (G-178).

- [ ] **F-13.23 (R-4.5a/b) [static + unit]** — `cargo test --manifest-path apps/tauri/src-tauri/Cargo.toml
  --lib --locked` (disclose a `nextest` substitution) and read the re-cut capability file.
  - **EXPECT:** the two ADDITIVE assertions exist and are green — the addon arm resolves through the addon
    root alone and reads no `record.json`; a folder app's window is built at the host route
    `WebviewUrl::App(installed_app_host_route(…))`
    (`a_folder_sourced_apps_window_is_built_at_the_host_route_like_any_installed_one`, re-cut by Spec
    #3502 from the retired `WebviewUrl::External` assertion) — each with a control that reddens on
    removal with its expected collateral; `capabilities/installed-app-commands.json` carries the
    ordered 8-entry named companion-host permission set re-cut by Spec #3502 (its bytes equal
    `INSTALLED_CAPABILITY_FILE_LITERAL`; the pre-#3502 single-permission digest is superseded) and the
    re-cut exact-set pins are green. **REDDENS IF:** an assertion is absent, a control does not
    redden, or the capability file is not the ordered 8-entry named set.
  - **EDGE:** quote each assertion title VERBATIM (G-419) and the executed count.

- [ ] **F-13.24 (R-5.1a) [live]** — with `qa3503-addon-valid` (A) and `qa3503-addon-second` (B) listed, POINT
  the configured folder at a STRICT-SUBSET root that resolves only B; re-read; then point back at the full
  root and re-read.
  - **EXPECT:** A drops from the inventory and the launcher on the next read; B, the five showable in-build
    entries (F-13.5) and every installed package are unchanged; pointing back brings A back with no restart.
    **REDDENS IF:** A lingers (a cached scan), or B / in-build / installed rows change.
  - **LEVER (re-cut, FIX-4 / round 1's F-3):** the configured-folder change — NEVER a delete. The same
    predicate was proved by F-13.26's control. **DO NOT re-cut this row to a delete form.**
  - **EDGE:** no restart between reads — the folder is resolved per call. A window open on A while the root
    changes is F-13.26's subject.

- [ ] **F-13.25 (R-5.1b) [live]** — clear the addon folder, re-read; then point at `<the second addon folder>` (one valid
  app) and re-read.
  - **EXPECT:** after clear, zero addon apps and unchanged in-build/installed rows; after the change, exactly
    that one app appears and the cleared folder's apps stay gone. **REDDENS IF:** a cleared folder still lists
    its apps, or installed packages drop/duplicate.
  - **EDGE:** pointing at an EMPTY folder yields the `empty` state with in-build apps intact.

- [ ] **F-13.26 (R-5.2a) [live]** — open an acknowledged addon app, then `addon_folder_set` to the other folder
  and `clearAddonFolder`; list windows after each.
  - **EXPECT:** the open addon app's window CLOSES as part of the change and no window of an id that still
    resolves is touched; no crash, no orphan. **REDDENS IF:** the window stays open over bytes that are gone,
    or a resolving app's window is closed too.
  - **EDGE:** an id that MOVED to the other folder still resolves — record the shipped outcome, do not fail it
    either way (the clause is determinism).

- [ ] **F-13.27 (R-5.2b) [live]** — THREE legs, all drivable: (i) with `qa3503-addon-poll` OPEN, CHANGE the
  configured folder so its id no longer resolves (F-13.26's close seam); (ii) then
  `installed_app_open{appId:"qa3503-addon-poll"}`; (iii) the POLL-FLIP — with the window still OPEN, remove
  the app's folder in the round's LIVE COPY out of band.
  - **EXPECT (i):** the open window's `installed-<id>` label is GONE (`tauri_manage_window list`) with no crash
    and no orphan.
  - **EXPECT (ii):** the open returns the typed `id_not_installed`; a surviving sibling app keeps resolving in
    the same round (the control).
  - **EXPECT (iii) — the poll flip, on BOTH channels (G-500):** the child's line stops reading
    `ADDON-POLL n=<n> load=ok` and reads `load=refused` from the first tick after the removal, and NEVER
    returns to `ok`; the HOST gains a `status=404` serve line for the polled path after `status=200` lines for
    every earlier tick. The monotonic `n` in the child line and the `?n=<tick>` in the serve line's `url` are
    what make a STALE SERVE visible (a repeated `n`, or a `200` after the removal). The window is NOT closed
    by the removal — nothing told Fredo — so confirm it is still listed.
    **REDDENS IF:** the child keeps reading `ok` (a stale buffer served from missing bytes), a `200` serve line
    appears for a tick after the removal, or the child/host dies.
  - **INDUCTION / LEVER (settled in round 3 — Fix F-2 + round 2's F-3):** the polled file is a
    `script-src 'self'` sub-resource now — the shipped child CSP's `connect-src` admits only IPC, so the old
    `fetch('./poll.txt')` was blocked from its FIRST tick and could never read `ok` (see the README's poll
    protocol). The out-of-band removal is
    `Remove-Item .opencode/tmp/3503/addon-root/qa3503-addon-poll -Recurse` — the `.opencode/` PATH FIRST (the
    sandbox matches the typed STRING); restore afterwards with `Copy-Item` from the committed tree.
    **If that verb is refused on the round's tree, record leg (iii) `UNVERIFIED` with the verbatim refusal
    (its pre-authorised form) — never a PASS.** `Rename-Item` remains genuinely absent; do not re-cut the row
    to avoid a lever the round HOLDS.
  - **EDGE:** `qa3503-addon-poll`'s child text is NOT reachable by `tauri_webview_*` (an `installed-` child) —
    the committed `window-a11y.ps1` reader is its instrument, and the serve lines come from
    `telemetry-query.ps1`. Read BOTH channels so one instrument cannot carry the row.

- [ ] **F-13.28 (N-3) [static + live]** — read `lib.rs`'s `builder.setup(|app| { … })` closure; with an addon
  folder configured and ≥1 valid addon app and NONE opened, list windows and grep the current boot's log for
  `fredoapp` BEFORE the first read.
  - **EXPECT:** the setup closure carries zero addon-addressing tokens (`installed-apps-addon-folder`,
    `ADDON_FOLDER`, `read_addon_folder`, `scan_addon_apps`); zero `installed-` labels and zero `fredoapp` lines
    before the first read. **REDDENS IF:** the closure addresses the addon document, or a window/serve line
    precedes any read.
  - **EDGE / CONTROL:** after the first read, ≥1 token appears — a zero that never becomes non-zero is a dead
    instrument, not a pass.

- [ ] **F-13.29 (A11Y-FOCUS) [live]** — explicit focus action (G-629) on EVERY control this spec adds, then
  read the focused control's computed ring in BOTH presets. TWO shipped mechanisms, one per control:
  - (i) the pane's `Button`s (`settings-addon-folder-choose`, `settings-addon-folder-clear`) — the Chakra
    `button` RECIPE layer, `theme.recipes.button.base.focusRingColor = 'accent.focusRing'`
    (`apps/ui/src/app/theme/system.ts:182-199`, variant mapping `:377`/`:399`) →
    `--focus-ring-color: var(--chakra-colors-accent\.focus-ring)` → `var(--accent-strong)`;
  - (ii) the launcher tiles — `chakra.button` with their OWN `&:focus-visible { outline: '2px solid
    var(--accent-primary)' }` (`LauncherInstalledAppsSection.tsx:354-359`) → `var(--accent-primary)`.
  - **EXPECT:** each scored control's ring resolves ITS token (`--accent-strong` for the recipe controls,
    `--accent-primary` for the tiles) in both presets, and is NOT the stock `colors.colorPalette.focusRing`
    grey `#a1a1aa`. Row definition single-sourced in the QA playbook ("Perceptual a11y rows"), referenced by
    id — not restated here (AC4). **REDDENS IF:** either control resolves the stock grey in either preset, no
    visible ring is computed, or the row scores only the base-layer `:focus-visible` declaration.
  - **EDGE:** the two rings are shipped and deliberately NOT unified, so a row asserting ONE token for both
    fails a correct implementation — name the control. Focus RETURN after a dismissed picker and after Clear
    (whose control just unmounted) goes back to Choose/Change: assert the focused element, never a Tab
    traversal.

- [ ] **F-13.30 (A11Y-REDUCED-MOTION) [live]** — per the playbook's row definition (referenced by id): read the
  loaded CSSOM under `(prefers-reduced-motion: reduce)` for the suppression covering every animation/transition
  this spec introduces, OR the static/unit pin the owning sub-task ships. The landed design declares a
  `_motionReduce` counterpart for EVERY added transition, using the shipped Dialog idiom
  (`ThirdPartyWarningDialog.tsx:154`) — that idiom is the pin.
  - **EXPECT:** the loaded CSSOM carries the suppression for every introduced animation/transition, or the
    owning sub-task's pin (the `_motionReduce` counterpart idiom) suppresses/no-ops them — name and quote it.
    **REDDENS IF:** the surface animates under the reduce rule with NO suppression in the loaded CSSOM and no pin.
  - **EDGE:** the live flip is undrivable (no media-emulation lever) — the judgement is the CSSOM + the pin. The
    added transitions are the 150 ms `background-color`/`border-color`/`transform` pair plus `_active`
    translateY(1px) on the launcher tiles and the Skeleton→row swap; no state change may REQUIRE motion.

- [ ] **F-13.31 (A11Y-TARGET-SIZE) [live]** — `getBoundingClientRect` once on each interactive element this spec
  adds (the pane's Choose/Change and Clear controls).
  - **EXPECT:** each measures ≥ 24×24 CSS px — the design gives the two new `Button`s explicit
    `minH="44px"`/`minW="44px"` because the pane's shipped `size="sm"` Buttons do NOT, so the floor is a real
    requirement here. The class badge is NOT a control and is NOT scored; a decorative non-interactive element of
    the same size must NOT fail. Row definition single-sourced in the QA playbook — referenced by id (AC5).
    **REDDENS IF:** any new interactive control measures below 24×24.
  - **EDGE:** G-235 — the PRE-EXISTING install / load-development / turn-off / remove controls are the pre-change
    CONTROL set and are NOT re-scored. Theme-independent, one measurement; quote the rect.

- [ ] **F-13.32 (pin) [live]** — `[pin]` the pinned design direction **Plain Ledger** — *"the settings block
  states the folder's condition in plain words, and the launcher is one list in which every entry carries its
  class"*, `derived from: InstalledAppsSettings.tsx:756-1164` + `InstalledAppModeBadge.tsx:54-88` — rendered on
  the addon-folder surface.
  - **EXPECT (trait 1, plain words):** in the `missing`, `unreadable` and `empty` worlds the block renders the
    design's plain condition sentences ("There is nothing at this path now. …", "Fredo can't read this folder. …",
    "This folder has no folders inside it. …") with NO refusal code and NO amber/#3463 disclosure treatment.
  - **EXPECT (trait 2, one list, every entry carries its class):** on the launcher EVERY entry of BOTH bands
    carries its class — the worded badge (`app-source-badge-in-build` / `app-source-badge-third-party`) AND the
    class inside that entry's composed accessible name. **REDDENS IF:** a condition renders as a refusal code or
    in the amber disclosure hue; any entry lacks a badge; a badge's class is colour-only (an unlabelled dot); or
    an entry's accessible name omits its class.
  - **EDGE:** the badge is deliberately NOT painted on the pane's own rows (one class on screen there) — do not
    fail the pane for that. Greyscale render: the class must survive it (word, not hue). A generic row a default
    Chakra badge/divider would pass is not this row — the `fails if:` clauses discriminate.

- [ ] **F-13.33 (R-4.4 copy) [static] — COPY-TRUE (COPY-1, COPY-4, COPY-6).** Quote each claim in its doc(s) and
  judge that the doc ASSERTS it.
  - **EXPECT (COPY-1 RE-CUT by Spec #3502 — the named companion-host boundary):** COPY-1 (`docs/SECURITY.md` + `docs/ARCHITECTURE.md`): an addon-folder app is third-party — served only from its own folder inside the addon folder, must declare what it needs and is refused the rest until allowed, and its `installed-<id>` window holds the same **ordered 8-entry named companion-host capability set** as a package app's (`capabilities/installed-app-commands.json` is the one capability matching an `installed-*` label, the framed third-party document shares it, and everything outside the named set stays ACL-refused), so reading from a folder grants no MORE reach than an installed package. The pre-widening "its window reaches exactly one command" sentence is superseded; the surviving stale sentence at `docs/authoring-applications.md:288` is the accepted #3565 documentation debt (named disposition — OUT of this row's FAIL scope, never asserted as current here). COPY-4 (authoring): a folder app's identity is the manifest `id`; only DIRECT subfolders are read; a reserved id is refused and not listed. COPY-6 (`docs/FAQ.md` + `docs/ARCHITECTURE.md`): one app list shows every app Fredo offers, each labelled in-build or third-party, both opened the same way — as a USER-observation claim, not a mechanism claim.
  - **REDDENS IF:** a doc omits a claim, states its negation, or (COPY-6) writes the user claim as a mechanism claim. Quote each sentence + its polarity + the section anchor (G-178). "no MORE reach" must not be softened into "no reach".

- [ ] **F-13.34 (R-4.4 copy) [static] — COPY-FALSE (COPY-2, COPY-3, COPY-5, COPY-7).** Prove each FALSE claim is
  ABSENT from the user-facing docs, with a non-vacuity control.
  - **EXPECT:** COPY-2 absent (no per-file integrity checking claimed for the addon folder); COPY-3 absent (no
    claim that the two CLASSES differ only in which folder they are read from — the true statement is about how
    you ADD them by hand); COPY-5 absent (no deep/recursive scan, no following shortcuts); COPY-7 absent (no doc
    places addon-folder apps under "Installed apps").
  - **REDDENS IF:** any of the four appears in a user-facing doc. Each absence is a literal search with a control
    in which the phrase IS injected into a scratch copy and the same search finds it (G-430/G-445). The
    pipeline-internal and archived hits are dispositioned in the Domain Model — out of scope.

- [ ] **F-13.35 (FIX-3b) [live] — the COMMITTED fixture tree's OWN validity.** Point the configured folder at a
  COPY of `.opencode/tests/installable-apps/fixtures/addon/` and read `installed_apps_addon_folder_set`.
  - **EXPECT (SET-EQUALITY, never a count):** `appCount` equals the VALID-folder count (**7**), and
    `invalidFolders` is SET-EQUAL to exactly the five intended rows — `bad-field`→`manifest_invalid_field`,
    `broken-entry`→`entry_missing`, `broken-no-manifest`→`no_manifest`, `reserved-id`→`id_reserved`,
    `reserved-path`→`reserved_path` — in folder-name ascending order, with `qa3503-addon-probe` and
    `shadowed-by-installed` PRESENT in `apps` and ABSENT from `invalidFolders`. **REDDENS IF:** either of those
    two folders appears in `invalidFolders` (the round-1 defect: a fixture silently became invalid and only a
    LIVE round caught it, burning four rows of AC2/AC3/AC4), an extra or missing invalid folder appears, or
    `appCount` ≠ 7.
  - **WHY THIS ROW EXISTS (FIX-3b):** the committed tree is now ITSELF the subject of a read, reusing the
    SHIPPED command and the round's own copy step — **no new gate script**. A fixture that drifts invalid then
    reddens at suite entry instead of after a live round has been spent. The intended set is stated once in
    `fixtures/addon/README.md` (`## The intended discovery result`).
  - **EDGE:** the predicate is on the ROOT, not on the tree being hardcoded — the subject must be the COPY the
    round configured (F-13.25's single-subfolder world is the degenerate form).

### Pass / fail criteria (ADD to the parent suite's list — do not replace it)

The parent suite's criteria apply unchanged. For this group: a PASS requires the child's rendered text (or the
`main` DOM read) PLUS the host-side corroboration named in the row (serve log, window list, or the store read);
a window/JSON read that is stale relative to the folder mutation is a FAIL of that row. Rows that cannot run
are `UNVERIFIED` with the reason.

## AC-14 — the Third-party apps pane on the shared section language (#3498)

> **Spec #3498 EXTENDS this suite IN PLACE** (every earlier row keeps its id and its subject; F-6.3,
> F-6.4, F-7.30, F-7.33, F-9.9 and F-9.20 are re-cut above). The pane is rebuilt onto the landed
> #3471 shared section primitives while carrying #3503's addon-folder control verbatim. Row ids
> `F-14.1` … `F-14.10` are **PROVISIONAL** (G-549), reserved after reading this file's tail
> (`F-13.35`) at `c281de6b80f88be84a3e1caff99b143adf30a5d3`. Owning sub-tasks: **ST-2** (pane,
> addon-folder carry, states, `AUDITED_FILES`, `docs/ARCHITECTURE.md:1676`) and **ST-3** (the
> removal-confirmation adapter — its rows live in `.opencode/tests/settings/3498-applications-sections.md`
> `S3498-4` and the re-cut F-9.9/F-9.20 above). Cross-suite rows for both panes:
> `.opencode/tests/settings/3498-applications-sections.md` (`S3498-1` … `S3498-12`, `S3498-R1`).
>
> **Tree condition (G-443):** live rows on the built served tree at the `Tested commit:` of the
> round's `## Tests Runs` verdict; seam rows on the pristine tree at the same commit in the ST-2
> harness `InstalledAppsSettings.test.tsx`; structural rows name the pristine tree at the same
> commit. This slice ships **no** OTLP producer — receipts are rendered-webview receipts
> (`tauri_webview_dom_snapshot`, `tauri_webview_execute_js`, screenshots attached to the posted
> `## Tests Runs`), never a `telemetry_spans` leg (G-256).

- [ ] **F-14.1 (AC1 / ST-2) — the pane renders the header, four groups, the verdict slot and the
      limitations block on the shared primitives.** Open Settings → Third-party apps
      (`settings-nav-installed-apps`); DOM-snapshot the pane.
  - **EXPECT:** `installed-apps-pane` root `VStack gap={6}` (24 px); `settings-section-title` h2
    reading `Third-party apps` + `settings-section-description` reading the section description
    verbatim; the retired label `Installed applications` appears nowhere rendered or announced;
    groups `installed-apps-group-add` (`h3` `Add a third-party app`), `settings-addon-folder-block`
    (h3 hook `settings-addon-folder-heading`), `installed-apps-group-installed` (`h3` `Installed
    third-party apps`), `installed-apps-consent-section` (h3 hook `installed-apps-consent-heading`);
    the verdict slot nodes and `installed-apps-limitations` are DIRECT pane children outside every
    group.
  - **REDDENS IF:** a carrier-local `<Heading>` paints a second section heading, a group testid is
    absent, or the verdict/limitations nodes sit inside a group.

- [ ] **F-14.2 (AC1 / AC4 / ST-2) — the install row is one `SettingsSettingRow` inside the add
      group; the testids stay on the controls.** Read `installed-apps-group-add`.
  - **EXPECT:** one `SettingsSettingRow` `installed-apps-install-row` (label `Add from a package`,
    description `UNSIGNED_PACKAGE_NOTE` verbatim) with `controlTestId="installed-apps-install-controls"`;
    the two controls keep their testids on the buttons — `installed-apps-install-button`
    (`INSTALL_BUTTON_LABEL`) and `installed-apps-install-development-button`
    (`INSTALL_DEVELOPMENT_BUTTON_LABEL`) — and both carry the catalogue anchors (the anchor rides
    the control); both `loading={installing} disabled={installing}`.
  - **REDDENS IF:** a testid moves off the button, the unsigned note leaves the row description, or
    the install controls are not inside a shared row primitive.

- [ ] **F-14.3 (AC1 / AC4 / ST-2) — a registry entry row renders through `SettingsSettingRow`
      inside its `role="listitem"` wrapper, with every retained hook.** With ≥1 installed registry
      app, read `installed-apps-list`.
  - **EXPECT:** `installed-apps-list` is `role="list"`; each `installed-apps-entry` is
    `role="listitem"` carrying `data-app-id` / `data-app-state` / `data-app-mode`; inside it one
    `SettingsSettingRow` body — label = package icon + displayName + `installed-apps-entry-state`
    chip + the mode marker: a `released` row carries `data-app-mode="released"` and paints NO
    `installed-apps-entry-mode` node (`InstalledAppModeBadge` returns `null` for `mode !==
    'development'`, `InstalledAppModeBadge.tsx:65`; row carries `data-app-mode={entry.mode}`,
    `InstalledAppsSettings.tsx:718`); a `development` row paints the `installed-apps-entry-mode`
    badge (`size="row"`, word `Development`, `data-app-mode="development"`); description = mono
    `id @ version`,
    the description or `installed-apps-entry-no-description` marker (`role="status"`), the failure
    line `installed-apps-entry-failure` + `data-failure-code` on a failing row, `DISABLED_HELPER_LINE`
    on a disabled row, `installed-apps-entry-addon-guidance` only on addon rows; controls = ONE
    toggle in ONE DOM slot (`installed-apps-enable` / `installed-apps-disable`, accessible name
    `turnOnLabel` / `turnOffLabel`) plus `installed-apps-remove` (`aria-label removeLabel(displayName)`);
    `installed-apps-state-legend` renders once iff the list is non-empty.
  - **REDDENS IF:** a row loses its wrapper or a retained hook, a released row paints an
    `installed-apps-entry-mode` badge node, a development row lacks the badge, an absent
    `description` key renders a placeholder, or a control moves into the description column.
  - **Mutation:** render an `installed-apps-entry-mode` badge for a released row (or skip it for a
    development row) → the seam row reds.

- [ ] **F-14.4 (AC1 / ST-2) — an addon-sourced row paints no chip, no mode badge and no management
      controls.** Configure the addon folder (`installed_apps_addon_folder_set{folderPath}` from
      `main` over a copy of `fixtures/addon/`); read the addon entry and a registry entry.
  - **EXPECT:** the addon entry (`data-app-id="qa3503-addon-valid"`, `origin: 'addon-folder'`) keeps
    `data-app-state` and `data-app-mode`, renders `installed-apps-entry-addon-guidance`
    (`ADDON_ROW_REMOVAL_GUIDANCE`), and paints NO `installed-apps-entry-state` chip, NO
    `installed-apps-entry-mode` badge and NO `installed-apps-enable` / `-disable` / `-remove`
    control; a registry entry paints its chip and both controls — its `released` row carries
    `data-app-mode="released"` and paints no `installed-apps-entry-mode` badge node, a `development`
    row paints the badge (F-14.3; #3241).
  - **REDDENS IF:** an addon row paints a chip/badge/management control, loses the data attributes
    or the guidance, or a registry row loses its chip/controls (or paints a mode badge while
    `released`).

- [ ] **F-14.5 (AC3 / ST-2) — a failed list read renders `SettingsErrorState` + Retry; never the
      empty state; the stale snapshot stays listed.** With one installed app, back up and replace
      the registry root `<FREDO_DATA_DIR>/installed-apps` with a regular file (or make it unreadable)
      — the re-cut F-6.4 lever: a root `read_dir` error is `io_error`, while a non-directory entry
      or an unreadable `<id>/manifest.json` does NOT fail `list_installed_resilient` (`:662-719`;
      damaged installs → `Failing` rows, the separate fact F-9.17) — and re-open the pane; restore
      the root and press Retry.
  - **EXPECT:** `installed-apps-list-error` renders `role="alert"` with `data-refusal-code` = the
    error's frozen code (`io_error`), message `Third-party apps could not be listed.`, next step
    `Your installed apps are unchanged. Retry the list to try again.`, the detail text and
    `installed-apps-list-error-retry` (label `Retry`); `installed-apps-empty` does NOT render; the
    verdict slot carries none of it; a stale non-empty snapshot stays listed beside the error;
    Retry re-runs `refreshInstalledApps()` and clears the error once the root is restored.
  - **REDDENS IF:** the failure renders as `installed-apps-refusal` (io_error) or as the empty
    state, Retry is missing or inert, the error is mirrored into the verdict slot, or the stale
    entries vanish.

- [ ] **F-14.6 (AC3 / ST-2) — the empty state is a static inset block (no `role="status"`) and the
      loading skeleton is the shared primitive (seam).** (a) fresh `FREDO_DATA_DIR`, open the pane;
    (b) the ST-2 harness `InstalledAppsSettings.test.tsx` with `loading && !settled`.
  - **EXPECT (a, live):** `installed-apps-empty` renders `SettingsEmptyState` — title `EMPTY_HEADLINE`
    + description `EMPTY_NEXT_ACTION` verbatim — with **NO** `role="status"`; `installed-apps-list`
    and `installed-apps-state-legend` are absent; the install controls stay present/focusable.
  - **EXPECT (b, seam):** `installed-apps-loading` (`SettingsLoadingSkeleton`, `role="status"`
    `aria-busy="true"`, 3 rows, label `Loading third-party apps`) renders and no empty state/list.
    **NAMED LIMITATION:** the live loading window is ~ms — the seam pin is the receipt.
  - **REDDENS IF:** the empty block still carries `role="status"`, the list renders beside it, or
    the loading branch is absent (a blank pane).

- [ ] **F-14.7 (AC2 / AC4 / ST-2) — the grants section is a `SettingsSectionGroup`; no grant
      control sits inside an entry row.** With a settled non-empty list, read
      `installed-apps-consent-section`.
  - **EXPECT:** the group carries testid `installed-apps-consent-section`, `title` =
    `CONSENT_SECTION_HEADING` ("What each application can reach") on an `h3` with the heading hook
    `installed-apps-consent-heading`, `description` = `CONSENT_SECTION_INTRO` verbatim,
    `CONSENT_SCOPE_LINE` verbatim as the first child; one `installed-apps-consent-row` per
    application (`role="listitem"`, `data-app-id`, `data-consent-state` ∈
    {`allowed`,`not-allowed`,`none`}); `installed-apps-grants-empty` or one line per declared
    capability (`data-capability`, `data-capability-class`, class tag, consequence or
    `UNKNOWN_CAPABILITY_LINE`, mono id, chip word, state line, Allow/Revoke control only for a
    nameable high-risk capability); every `installed-apps-consent-grant` / `-revoke` control's
    nearest `installed-apps-entry` ancestor is `null`.
  - **REDDENS IF:** the section is a bespoke `<Box as="section" aria-labelledby>` (retired element
    id), the heading hook is missing, an ordinary-only app reads `data-consent-state="allowed"`,
    or a grant control's nearest `installed-apps-entry` ancestor is non-null.

- [ ] **F-14.8 (AC1 / AC2 / AC3 / ST-2) — the #3503 addon-folder block is a `SettingsSectionGroup`
      with every #3503 hook retained verbatim.** Read `settings-addon-folder-block`; point
      `installed_apps_addon_folder_set{folderPath}` at a copy of `fixtures/addon/`, then at a
      missing path, a regular file and an empty directory.
  - **EXPECT:** the block is a `SettingsSectionGroup` (`settings-addon-folder-block` testid, h3 hook
    `settings-addon-folder-heading` = `ADDON_FOLDER_HEADING`), rendered UNCONDITIONALLY; every
    #3503 hook retained: `settings-addon-folder-loading` (skeleton with `_motionReduce` animation
    none, no condition word and no count before the first settled read), `settings-addon-folder-path`,
    `settings-addon-folder-choose` (Choose/Change label, catalogue anchor on the button),
    `settings-addon-folder-clear` (only when set, anchor on the button), `settings-addon-folder-state`
    (condition word only, never a refusal code), `settings-addon-folder-apps`,
    `settings-addon-folder-shadowed`, `settings-addon-folder-invalid`,
    `settings-addon-folder-conflict`, `settings-addon-folder-result` (`role="status"`
    `aria-live="polite"`), `settings-addon-folder-refusal`; Choose/Change and Clear keep
    `minH="44px" minW="44px"`; the two style-only additions (#3498) are `borderRadius="md"` on
    those two buttons and the reduced-motion suppression on the loading skeleton.
  - **NAMED LIMITATION (picker arm only):** the native folder picker cannot be scripted by the
    driver — `logic-verified, no discriminating run` (same limitation as F-13.1); the
    configured-folder change is driven by `installed_apps_addon_folder_set{folderPath}`.
  - **REDDENS IF:** a #3503 hook is renamed or dropped, the block is conditional, a condition word
    renders as a refusal code, or the 44 px floors are lost.

- [ ] **F-14.9 (AC3 / ST-2) — the verdict slot keeps the four outcome states and shows one at a
      time.** (a) decline the `third-party-warning-dialog`; (b) the ST-2 harness
      `InstalledAppsSettings.test.tsx` `#3147 ST-6 — install verdicts (R-3.5 recovery)` test
      `success: records the entry and renders the polite success strip` (`:468, :491-504`); (c)
      refuse an install/management/consent command.
  - **EXPECT:** exactly ONE of `installed-apps-install-success` (`role="status"` `aria-live="polite"`,
    `installSuccessSentence` / `installDevelopmentSuccessSentence`), `installed-apps-refusal` /
    `installed-apps-action-refusal` (`reasonText = managementRefusalCopy(code)`) /
    `installed-apps-consent-refusal` (`data-refusal-code`), or `installed-apps-install-declined`
    (`role="alert"`, `THIRD_PARTY_INSTALL_DECLINED_SENTENCE`) holds content at a time; every
    control stays live after a refusal.
  - **EXPECT (b — seam pin):** the success strip `installed-apps-install-success` renders `role="status"`
    `aria-live="polite"`, text `${displayName} is installed.`, the store record call with the
    installed entry, and no `installed-apps-refusal`.
  - **NAMED LIMITATION (G-300, clause (b)):** the pane's install/development buttons call
    `installPackage()` / `installDevelopmentPackage()` with NO `archivePath`
    (`InstalledAppsSettings.tsx:1182`), so the client opens the native OS file picker after the
    warning acknowledge (`client.ts:140-152`, `:159-180`; `commands_install.rs:126-141`) —
    undrivable by the driver, the same class as the addon-folder native picker (F-13.1 / F-14.8).
    Fixture installation for the other arms uses the shipped `installed_app_install{archivePath}`
    command from `main` (`commands_install.rs:126`, registered at `lib.rs:1349`).
  - **REDDENS IF:** two verdict members hold content at once, the decline shows a refusal code, or
    a refused action wedges a control; (b) reddens if the success strip loses `role="status"` /
    `aria-live="polite"`, the sentence, or the recorded entry.

- [ ] **F-14.10 (AC5 / ST-2) — docs truthful, `AUDITED_FILES` covers the three carriers, gates
      green.** Read `docs/ARCHITECTURE.md:1676, 1407, 1671`, `docs/ENGINEERING_RULES.md:97`,
      `docs/FAQ.md:34, 42, 52`, `SettingsSurface.theming.test.tsx` `AUDITED_FILES`; run
      `pnpm --filter @fredo/ui build`, `test:run`, `contrast:gate`, `composition:gate` via
      `run-exitcode.ps1`.
  - **EXPECT:** `docs/ARCHITECTURE.md:1676` now states a failed list read renders the shared
    `SettingsErrorState` (`installed-apps-list-error`) carrying the frozen `data-refusal-code` and
    a Retry action, never the empty state; the other doc claims re-read remain true; the three
    carriers (`AppPresentationSettings.tsx`, `InstalledAppsSettings.tsx`,
    `RemoveInstalledAppDialog.tsx`) are in `AUDITED_FILES`; build exit 0; `test:run` green with
    executed counts and zero red; both gates exit 0; zero colour literals in the carriers.
  - **REDDENS IF:** `:1676` still says the refusal block with `io_error`, a carrier is missing from
    `AUDITED_FILES`, or any gate exits non-zero.

### Round 1 evidence — #3498 ST-2/ST-3 Third-party apps pane (b60a94b, env `spec3498`, live)

- **F-14.1 — PASS (live).** `installed-apps-pane` root gap 24px; h2 "Third-party apps" + description;
  groups `installed-apps-group-add` ("Add a third-party app"), `settings-addon-folder-block` (hook "Addon
  folder"), `installed-apps-group-installed` ("Installed third-party apps"), `installed-apps-consent-section`
  (hook "What each application can reach"); verdict slot + `installed-apps-limitations` are direct pane
  children; retired label absent; no carrier-local Heading.
- **F-14.2 — PASS (live).** `installed-apps-install-row` (label "Add from a package", description
  `UNSIGNED_PACKAGE_NOTE`, `controlTestId="installed-apps-install-controls"`); testids stay on the buttons
  (`installed-apps-install-button` 233×36, `installed-apps-install-development-button` 195×36).
- **F-14.3 — PASS (live), one clause's badge is development-only (#3241).** 4 registry rows `role=listitem`
  `data-app-id`/`data-app-state`/`data-app-mode`, state chip, description mono `id @ version` + description;
  ONE toggle slot (`installed-apps-disable`/`-enable`) + `installed-apps-remove` (aria-label "Remove
  <displayName>"); legend once. The `installed-apps-entry-mode` badge: released rows paint NO node (per
  #3241); the development row (`installed_app_install_development` qa3146-app-b) paints the badge
  "Development" with `data-app-mode="development"`; released control row `data-app-mode="released"`, no badge.
- **F-14.4 — PASS (live).** Addon rows (`origin: "addon-folder"`, e.g. `qa3503-addon-valid`): no chip, no
  mode badge, no enable/disable/remove control; keep `data-app-state`/`data-app-mode`;
  `installed-apps-entry-addon-guidance` "To remove this app, delete its folder from the addon folder.";
  registry rows paint chip + both controls.
- **F-14.5 — PASS (live; lever substituted — plan defect).** The named F-6.4 lever does not fail the shipped
  resilient listing (`list_installed_resilient` skips non-dirs; damaged installs become `Failing` rows). Drove
  by replacing `<data>/installed-apps` with a regular file (backed up/restored): `installed-apps-list-error`
  `role=alert` `aria-live=assertive` `data-refusal-code="io_error"` + `installed-apps-list-error-retry`
  "Retry"; empty absent; verdict slot empty; stale snapshot still listed; restored + Retry cleared it.
- **F-14.6 — PASS (live empty; seam loading).** Fresh data dir: `installed-apps-empty` (no `role="status"`),
  no list/legend, install controls present; loading seam pinned by InstalledAppsSettings.test.tsx.
- **F-14.7 — PASS (live).** Grants group: heading hook "What each application can reach" (h3 data-testid, no
  element id), `CONSENT_SECTION_INTRO` + `CONSENT_SCOPE_LINE` verbatim; 9 rows (`data-app-id`,
  `data-consent-state` ∈ {allowed, not-allowed, none}); ordinary/high-risk lines; Allow/Revoke only for
  nameable high-risk; every grant control's nearest `installed-apps-entry` ancestor is `null`.
- **F-14.8 — PASS (live; picker arm named limitation).** Addon block unconditional `SettingsSectionGroup`
  (h3 hook "Addon folder"); `installed_apps_addon_folder_set` over the live copy → `state ok` `appCount 7`,
  invalidFolders SET-EQUAL the five intended, shadowed + conflict rows; Choose/Change + Clear 44px floors,
  radius 6px; missing/unreadable/empty worlds render their plain condition sentence only (no refusal code);
  Clear → unset pair + Choose label; restored to addon-root.
- **F-14.9 — PASS (live decline + refusal arms; success arm seam-pinned — native picker).** Declining
  `third-party-warning-dialog` paints `installed-apps-install-declined` `role=alert` (only verdict member);
  management refusal (`installed-apps-action-refusal` `id_not_installed`) and consent refusal
  (`installed-apps-consent-refusal` `id_not_installed`) each observed alone; controls stay live. The pane's
  install/development buttons open the native OS picker after acknowledge (undrivable) — success strip pinned
  by InstalledAppsSettings.test.tsx "install verdicts (R-3.5 recovery) success...".
- **F-14.10 — PASS (structural + gates).** Docs re-read true; `AUDITED_FILES` lists the three carriers; build
  EXITCODE=0; `test:run` 1796 files / 5607 tests green; `contrast:gate` 50/50; `composition:gate` 54/54; zero
  colour literals in the carriers.
- **ST-3 removal adapter (F-9.9 / F-9.20 / S3498-4) — FAIL (live): the settled post-removal focus is the
  section `<h2>`, not the next row's toggle / install control.** See `.opencode/tests/settings/3498-applications-sections.md`
  S3498-4 round-1 note for the expected-vs-actual, the focus log and the repro. The rest of the removal
  dialog (`role="alertdialog"`, Cancel initial focus, both disclosure variants, nothing removed before
  Confirm, Cancel/Escape returns focus to the Remove trigger) PASSES live.

### Round 2 evidence — #3498 ST-2/ST-3 Third-party apps pane (b7a628abb326f4a58517942dcc91d0189ac8891e, env `spec3498`, live)

- **F-6.4 — PASS (live; re-cut registry-root lever).** Backed up `<FREDO_DATA_DIR>/installed-apps` and
  replaced the registry root with a regular file (`swap-registry.cjs break`), remounted the pane:
  `installed-apps-list-error` DIV `role=alert` `aria-live=assertive` `data-refusal-code="io_error"`, message
  "Third-party apps could not be listed.", next step "Your installed apps are unchanged. Retry the list to
  try again.", the detail ("listing …\\installed-apps: The directory name is invalid. (os error 267)") and
  `installed-apps-list-error-retry` "Retry" (63.7×36, radius 6px); `installed-apps-empty` absent; retired
  `installed-apps-refusal` absent; verdict slot empty; the stale 8-entry snapshot stayed listed beside the
  error; restored the root (`swap-registry.cjs restore`) and pressed Retry → the error cleared and the list
  re-listed 8 entries. Screenshot `e2e/ac3-list-error.png`.
- **F-14.3 — PASS (live; re-cut badge wording).** 4 registry rows `role=listitem` carrying
  `data-app-id`/`data-app-state`/`data-app-mode` + state chip + `installed-apps-entry-state`; each carries
  ONE toggle slot (`installed-apps-disable`) + `installed-apps-remove` (aria-label "Remove <displayName>");
  legend once. Released rows: `data-app-mode="released"` and NO `installed-apps-entry-mode` node (0 nodes);
  development row `qa3146-app-b` (`installed_app_install_development`): `data-app-mode="development"` and
  the badge "Development" (1 node).
- **F-14.4 — PASS (live).** Addon rows (`qa3503-addon-poll`, `-probe`, `-second`, `-valid`,
  `qa3503-conflict`): `data-app-state`/`data-app-mode`, `installed-apps-entry-addon-guidance` "To remove this
  app, delete its folder from the addon folder.", NO chip, NO mode badge, NO management control; registry
  rows paint chip + both controls.
- **F-14.5 — PASS (live; re-cut lever).** Same re-cut registry-root lever as F-6.4: error block with
  `data-refusal-code="io_error"` + Retry, never the empty state, stale snapshot listed beside the error,
  Retry clears it once the root is restored.
- **F-14.9 — PASS (live decline + refusal arms; success arm seam-pinned — native picker limitation).**
  (a) install button → `third-party-warning-dialog` `role="alertdialog"` `aria-modal="true"`, title
  "Third-party apps are insecure", decline `third-party-warning-decline` "Cancel" initial focus (75.9×44),
  acknowledge `third-party-warning-acknowledge` "I understand, continue" (177.3×44); decline →
  `installed-apps-install-declined` `role=alert` direct pane child "Nothing was installed — you declined
  the third-party app warning." (only verdict member). (c) `qa3146-consent-a` dir moved out of band with the
  row still in the mounted snapshot: Turn off → `installed-apps-action-refusal` `role=alert`
  `data-refusal-code="id_not_installed"` direct pane child "That application is no longer in the installed
  list." (toggle stays live; only verdict member); Allow → `installed-apps-consent-refusal` `role=alert`
  `data-refusal-code="id_not_installed"` inside `installed-apps-consent-section` "That application isn't
  installed any more." (taken alone after a remount: verdict slot empty). (b) success strip seam pin
  "install verdicts (R-3.5 recovery) success: records the entry and renders the polite success strip" passed
  in the 5609-test run; the pane's install/development buttons open the native OS picker (NAMED LIMITATION,
  undrivable); fixtures installed via `installed_app_install{archivePath}` from `main`.
- **ST-3 removal adapter (F-9.9 / F-9.20 / S3498-4) — PASS (live, round-2 re-drive — R-2.2b fixed).**
  After a successful `installed-apps-remove-confirm` the removed entry is gone from the list and the settled
  `document.activeElement` is the NEXT row's toggle (`installed-apps-disable`, "Turn off QA3146 App A") for
  the first registry row, else `installed-apps-install-button` ("Install application package...") for the
  last registry row — never the section `<h2>` `settings-section-title` and never `<body>` (focus log ends
  on the expected control; re-read 1.2 s later unchanged). Cancel/Escape still settle on the
  `installed-apps-remove` trigger that opened the dialog and remove nothing. Dialog: `role="alertdialog"`
  `aria-modal="true"`, generated `aria-labelledby` (no `installed-apps-remove-dialog-heading`), initial
  focus Cancel, title hook, both disclosure variants verbatim, Confirm "Remove application", nothing
  removed before Confirm. Full receipt in `.opencode/tests/settings/3498-applications-sections.md` S3498-4
  round-2 note.
- **F-14.10 — PASS (structural + gates at the new tip).** Docs re-read true; `AUDITED_FILES` lists the three
  carriers; build EXITCODE=0 (2862 modules); `test:run` EXITCODE=0 — 1796/1796 files, 5609/5609 tests
  (InstalledAppsSettings.test.tsx 64 incl. the 2 new ST-3 seam pins); `contrast:gate` 4 files / 50 tests;
  `composition:gate` 4 files / 54 tests; zero colour literals in the carriers; zero Rust touched.
