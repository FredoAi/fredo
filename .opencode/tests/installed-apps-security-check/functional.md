# installed-apps-security-check — Functional Test Cases

> Durable functional suite for the **backend advisory companion package security check** (Spec
> **#3491**, retained backend slice — ST-1 shared one-shot seam + shared archive preflight, ST-2
> `security_check` contract module, ST-3 `installed_app_security_check` command + registration/ACL
> triad).
>
> **Out of this suite:** the user-visible disclosure flow (report dialog, legend, result rendering,
> the Settings-pane check→report→decision flow on both install paths) moved verbatim to **child
> #3531** and is NOT tested here. No `apps/ui/**` file is in this slice, so **no row here is a
> rendered-UI row and no perceptual a11y row exists in this suite**.
>
> Every case is the executable form of the `## QA Expert` → `### QA Plan` table (`F-n` mirrors
> `QA-n`). The plan declares ONE verification-policy line; these cases are executed under it. This
> feature ships **no OTLP producer of its own** — there is no `telemetry_spans` leg to hunt for,
> and the live receipts are IPC payloads from `main` (`tauri_webview_execute_js`), the
> `get_llama_server_status` payload, `tauri_manage_window action="list"`, and filesystem listings.
>
> **Row ownership (set-equality with the plan's sub-tasks):**
> - **ST-1** — `infrastructure/companion/one_shot.rs` (`CompanionOneShot` / `CompanionOneShotRequest` /
>   `CompanionOneShotError` / `CompanionOneShotState`), its re-export in
>   `infrastructure/companion/mod.rs`, `EngineCompanionOneShot` in `llm_server/engine/stream.rs`
>   (incl. the test-only reply seam `SECURITY_CHECK_TEST_REPLY_ENV`), and
>   `store.rs::validate_archive_for_install` / `ValidatedInstallSource` (shared preflight).
> - **ST-2** — `applications/installed_apps/security_check.rs` (constants, `InstalledAppSecurityResult`,
>   `InstalledAppSecurityUnavailableReason`, `InstalledAppSecurityFinding`, `InstalledAppSecurityReport`,
>   `InstalledAppSecurityCheckOutcome`, `SECURITY_CHECK_SYSTEM_PROMPT`, reply JSON schema, digest
>   builder, strict reply parser, sanitizer, orchestration mapping, inline module unit tests).
> - **ST-3** — `applications/installed_apps/commands_security.rs` (`installed_app_security_check`),
>   `installed_apps/mod.rs` module rows, `lib.rs` `generate_handler![]` + `CompanionOneShotState`
>   management, `COMMAND_MANIFEST` entry, `permissions/app/default.toml` grant.

## Environment / driver

| Item | Value |
|---|---|
| Env | `powershell -File .opencode/scripts/dev-env.ps1 -Action Up -Spec 3491 -EnvId <id> -EnvSlot <n> -RequireIsolation` — **after `align-root`** (repo root on `spec/3491`). Never `-Action Restart` (G-328). ONE env lease for the whole round; every leg is a **sequential boot** of the same env differing only by `-EnvVar` (G-544). |
| Env root | `.opencode/tmp/envs/<envId>` (repo-relative, `.opencode/*` — writable by the tester); app data dir `<env-root>/data` |
| Driver | `tauri_driver_session start` with the env's MCP port as `appIdentifier` (a decimal string); `main` webview for every `execute_js` call |
| Command invoke | `tauri_webview_execute_js` in `main`: `window.__TAURI_INTERNALS__.invoke('installed_app_security_check', { archivePath: '<absolute path>' }).then(r => JSON.stringify(r)).catch(e => JSON.stringify({ error: e }))` — the catch form is REQUIRED so a rejection is readable instead of an exception |
| Companion reply seam (ST-1) | `-EnvVar "FREDO_COMPANION_SECURITY_CHECK_TEST_REPLY=<one-line JSON>"` — read per call by `EngineCompanionOneShot`; **inert when unset or blank** (the engine path runs); when set non-empty it returns the literal value as the reply instead of calling the engine. Pass the whole `KEY=<json>` as ONE PowerShell single-quoted argument. A different reply needs a new boot (`-Action Down`, then `-Action Up ... -EnvVar ...`) |
| Engine status read | `window.__TAURI_INTERNALS__.invoke('get_llama_server_status')` in `main` — read BEFORE and AFTER the check on the no-seam legs |
| Window list | `tauri_manage_window action="list"` (no `installed-*` label must appear) |
| Install root | `<env-root>/data/installed-apps/` (directory listing before/after) |
| Fixture packages | `node .opencode/tests/installable-apps/fixtures/build-package-fixtures.mjs` — run once before the cases. Its committed expected-output manifest `.opencode/tests/installable-apps/fixtures/package-fixtures.expected.json` names the valid package (**`qa3147-valid`**, `qa3147-valid-1.0.0.zip`, displayName `QA3147 Valid`, version `1.0.0`) and the no-manifest / bad-manifest / zip-slip packages with their expected refusal codes. **Quote every fixture id, filename and expected code from that manifest at the tested commit — never from this file.** |
| Rust unit/gate suites | `cargo test --lib --locked` from `apps/tauri/src-tauri`, wrapped by `.opencode/scripts/run-exitcode.ps1` for the exit code (disclose a `cargo test` substitution for `nextest`, G-282); `cargo check --locked` must print zero `warning:` lines |

> **Do NOT invoke `installed_app_security_check` without an explicit `archivePath` in a live leg.**
> An absent/blank path opens the native OS package picker (`rfd`), which is a modal dialog no
> automated round can drive or dismiss (G-414). The picker-dismissed ⇒ `cancelled` branch is
> verified at F-2 (structural + committed pin), never by opening the dialog.
>
> **Pre-state:** `<env-root>/data/installed-apps/` starts empty on a fresh env. For the
> already-installed leg (F-12) install `qa3147-valid` first with
> `installed_app_install { archivePath, acknowledgement: "third-party-insecure-v1" }`.

---

## AC-1 (REQ-1, REQ-2, REQ-8) — the contract returns a validated, sanitized advisory report for a picked package

- [ ] **F-1 (REQ-1, AC1) [live] — report identity, keys, result vocabulary, finding shape and caps.**
  - **ST owner:** ST-3 (command) + ST-2 (types).
  - **DRIVE:** boot with the seam set to `{"result":"pass","findings":[]}`; from `main` invoke
    `installed_app_security_check { archivePath: "<abs path to qa3147-valid-1.0.0.zip>" }` and keep
    the raw JSON string.
  - **EXPECTED:** the invoke **resolves** (no `error` key); the value has `kind: "report"` and a
    `report` object whose keys are **exactly** `archivePath`, `appId`, `displayName`, `version`,
    `result`, `findings` (no `reason` key — it is absent unless the result is
    `could_not_complete`). `appId` / `displayName` / `version` equal the fixture manifest's
    committed values (`qa3147-valid` / `QA3147 Valid` / `1.0.0`), `archivePath` equals the path
    passed in, `result` is one of `pass` / `not_pass` / `could_not_complete`, `findings` is an
    array of **0–3** objects each with exactly `finding` + `whyItMatters`, both strings, both
    non-empty, each **≤ 240** chars.
  - **FAIL IF:** any key is missing or extra (including a `reason` key on a `pass` report), `result`
    holds any other string, `findings` has more than 3 entries, a finding lacks either key or
    exceeds 240 chars, or the invoke rejects.
  - **EDGE:** read the fixture's id/displayName/version from `package-fixtures.expected.json` at
    the tested commit — a fixture drift is an artifact defect, not a PASS. `archivePath` blank
    ⇒ picker (never driven live, F-2).

- [ ] **F-2 (REQ-8, REQ-1, AC1) [structural] — a dismissed picker returns `{"kind":"cancelled"}` and installs nothing.**
  - **ST owner:** ST-3 (the command's picker→cancel mapping) + ST-2 (`InstalledAppSecurityCheckOutcome` wire shape).
  - **TREE:** spec tip source; no live leg exists for the native dialog (G-414).
  - **DRIVE:** read `apps/tauri/src-tauri/src/applications/installed_apps/commands_security.rs`:
    the command resolves `archive_path` with the shipped shared rule (absent or blank/whitespace
    opens `commands_install::pick_archive()` — the ONE picker, title `Choose an application
    package`, `zip` filter), and a dismissed picker (`Ok(None)`) maps to
    `Ok(InstalledAppSecurityCheckOutcome::Cancelled)` with **no** `validate_archive_for_install`,
    no companion call and no write. Quote the branch. Then run `cargo test --lib --locked` and
    quote ST-2's `security_check.rs` serde pin that `InstalledAppSecurityCheckOutcome::Cancelled`
    serializes to exactly `{"kind":"cancelled"}` (and `Report { report }` to
    `{"kind":"report","report":{…}}`).
  - **EXPECTED:** absent/blank path ⇒ picker; dismissed ⇒ the literal wire value
    `{"kind":"cancelled"}`; nothing installed; no report. Controlled by the shipped
    `commands_install::tests::a_missing_archive_path_and_no_pick_is_an_io_error` (the shared
    resolver's no-pick behaviour is unchanged) and
    `commands_install::tests::a_blank_archive_path_falls_back_to_the_picked_file` (blank is not a
    file name).
  - **FAIL IF:** the command treats a blank `archivePath` as a path (returns `io_error` such as
    `no package exists at` instead of opening the picker), returns `Report`/`Err` on a dismissed
    picker, opens its own second dialog with another title/filter, or the outcome serializes with
    another shape. **Do NOT open the native picker live.**

- [ ] **F-3 (REQ-3, AC2) [live] — a well-formed `pass` reply reports `pass` with 0–3 findings.**
  - **ST owner:** ST-1 (seam) + ST-2 (parse/map) + ST-3 (command).
  - **DRIVE (leg A):** boot with the seam set to `{"result":"pass","findings":[]}` → invoke with
    the valid archive path. **DRIVE (leg B):** reboot with
    `{"result":"pass","findings":[{"finding":"Reads only the files it ships","whyItMatters":"It stays inside its own package."}]}`
    → invoke again.
  - **EXPECTED:** leg A — `report.result == "pass"`, `findings == []`, **no `reason` key**. Leg B
    — `report.result == "pass"`, exactly 1 finding with both fields equal to the sanitized reply
    text (non-empty, readable), no `reason` key.
  - **FAIL IF:** a well-formed pass reply yields `not_pass` or `could_not_complete`, a finding
    appears that the reply did not carry, or `reason` is present. The defect world (pass/not_pass
    inverted, or `could_not_complete` always) reddens this row.
  - **EDGE:** the seam substitutes for the engine call, so F-3 runs on a fresh boot with **no
    healthy engine required**. If the invoke returns `could_not_complete` / `companion_not_ready`
    while the seam env is set non-empty and the reply is well-formed, the seam did not substitute
    for the engine call — **FAIL** (report as a defect against ST-1's binding seam), do not
    re-run until it looks green. Three findings are allowed; four are QA-5/F-5's arm.

- [ ] **F-4 (REQ-3, AC2) [live] — a well-formed `not_pass` reply reports `not_pass` with at least one readable finding.**
  - **ST owner:** ST-1 (seam) + ST-2 (parse/map) + ST-3 (command).
  - **DRIVE:** boot with the seam set to
    `{"result":"not_pass","findings":[{"finding":"Opens a network connection to a remote host","whyItMatters":"It could send your data off this computer."}]}`
    → invoke with the valid archive path.
  - **EXPECTED:** `report.result == "not_pass"`, `findings` has ≥ 1 entry, the entry's `finding` and
    `whyItMatters` are the plain-language sentences (no JSON braces, no `{"result"` substring), no
    `reason` key.
  - **FAIL IF:** the result is `pass` or `could_not_complete` for a well-formed `not_pass` reply,
    or `findings` is empty. **Control (same round, same suite):** a `not_pass` reply with an empty
    `findings` array is F-5's arm — it must be `could_not_complete` / `unusable_output`, never
    `not_pass`.

- [ ] **F-5 (REQ-5, AC3) [live] — unusable companion output is `could_not_complete` / `unusable_output`, never `pass`.**
  - **ST owner:** ST-2 (strict parser + orchestration) + ST-1 (seam) + ST-3 (command).
  - **DRIVE:** one sequential boot per reply (Down then Up with the seam env):
    (a) malformed JSON — `{not json`;
    (b) wrong result value — `{"result":"maybe","findings":[]}`;
    (c) an unknown extra key — `{"result":"pass","findings":[],"note":"RAW-REPLY-MARKER-3491"}`;
    (d) `not_pass` with no valid finding — `{"result":"not_pass","findings":[]}`;
    (e) a finding missing `whyItMatters` — `{"result":"pass","findings":[{"finding":"x"}]}`;
    (f) a finding with an extra key — `{"result":"pass","findings":[{"finding":"a","whyItMatters":"b","extra":1}]}`.
  - **EXPECTED:** every leg returns a report with `result == "could_not_complete"`, a **present**
    `reason` key equal to `"unusable_output"`, and `findings == []`; never `pass`/`not_pass`; for
    (c) the report JSON contains no `RAW-REPLY-MARKER-3491` substring.
  - **FAIL IF:** any leg yields `pass`, a reason other than `unusable_output`, non-empty findings,
    a missing `reason` key, or the raw-reply marker leaks into the report.
  - **EDGE:** the **empty / whitespace-only reply** cannot be induced through the seam (a blank env
    value is inert by contract), so it is pinned by ST-2's `security_check.rs` module tests —
    quote that test name and its assertion; do not fake it with a whitespace env value. A
    multi-line pretty-printed but VALID reply is not an unusable output: if you want to probe it,
    record the outcome as an exploratory observation (E-6), not as a FAIL of this row.

- [ ] **F-6 (REQ-5, AC3) [live] — an unavailable / not-ready companion is honestly `could_not_complete` and the check NEVER starts the engine.**
  - **ST owner:** ST-1 (`EngineCompanionOneShot`: refuse `NotReady` on `healthy == false` without
    starting the engine; busy → `NotReady`; missing handle/paths → `Unavailable`) + ST-3 (state
    absent ⇒ `companion_unavailable`).
  - **DRIVE:** fresh boot, **no seam env**. From `main`: (1) read `get_llama_server_status` and
    record `{running, healthy, starting}`; (2) invoke `installed_app_security_check` with the
    valid archive path; (3) immediately read `get_llama_server_status` again; (4) invoke a second
    time.
  - **EXPECTED:** before: `running:false, healthy:false` (a fresh env never starts the engine);
    both invokes resolve to a report with `result == "could_not_complete"`, `findings == []`, a
    present `reason` key whose value is in `{companion_not_ready, companion_unavailable}` (record
    which — the per-cause pin is F-7; the cause mapping observed here must match the firing code
    path: missing model files/handle ⇒ `companion_unavailable`, resolvable but not-started/busy
    engine ⇒ `companion_not_ready`); after: `get_llama_server_status` still reads `healthy:false`,
    `running:false`, `starting:false`; no `installed-*` window; the install root is unchanged.
  - **FAIL IF:** the result is `pass` or `not_pass`; findings are non-empty; `reason` is absent, is
    `timed_out`, or is `unusable_output` on this arm; the post-call status reads `healthy:true`,
    `running:true` or `starting:true` (a lazy start — the check must never start an unhealthy
    engine). **Tree:** fresh isolated env boot; **executor:** tester (status payload + invoke).
  - **EDGE:** the model directory is never read/copied by the tester — the status surface is the
    only observation. If the env's engine already happens to be healthy before the first read
    (record the payload), that is NOT this leg's state: reboot clean and record the reading, or
    treat the leg as blocked by a non-fresh env (report it).

- [ ] **F-7 (REQ-5, AC3) [seam] — closed-reason mapping per cause, the timeout bound and the token cap.**
  - **ST owner:** ST-2 (orchestration mapping + constants) + ST-1 (adapter mapping, bounded await).
  - **TREE:** spec tip source; `cargo test --lib --locked` from `apps/tauri/src-tauri`.
  - **DRIVE:** quote the committed `security_check.rs` module tests that map
    `CompanionOneShotError::Unavailable` → `could_not_complete` / `companion_unavailable`,
    `NotReady` → `companion_not_ready`, `TimedOut` → `timed_out`, `Unusable` → `unusable_output`,
    and every parse failure (empty/blank/malformed/wrong result value/no valid finding) →
    `unusable_output` with `findings: []`. Quote the constants assertions:
    `SECURITY_CHECK_MAX_TOKENS == 320`, `SECURITY_CHECK_MAX_FINDINGS == 3`,
    `SECURITY_CHECK_MAX_FINDING_CHARS == 240`,
    `SECURITY_CHECK_SCHEMA_NAME == "fredo_package_security_report"`,
    `SECURITY_CHECK_TIMEOUT == Duration::from_secs(60)`. Read
    `apps/tauri/src-tauri/src/applications/llm_server/engine/stream.rs`: the one-shot await is
    bounded by `SECURITY_CHECK_TIMEOUT`, `Busy` maps to `NotReady`, other engine errors and a
    dropped channel map to `Unavailable`, and `current_status().healthy == false` refuses before
    any start. Read the request construction: `max_tokens` = `SECURITY_CHECK_MAX_TOKENS` and
    `json_schema = Some((SECURITY_CHECK_SCHEMA_NAME, <schema>))`.
  - **EXPECTED:** every mapping test green; the constants equal the binding names; the adapter
    references `SECURITY_CHECK_TIMEOUT` on the await and contains no engine-start call on the
    check path.
  - **FAIL IF:** a cause maps to `pass`, two causes collapse to one reason, the adapter's await is
    unbounded (`SECURITY_CHECK_TIMEOUT` unused in `stream.rs`), a constant differs, or the
    request is built with a token cap other than 320 / no schema.
  - **NAMED LIMITATION (G-440, pre-authorized):** a live >60 s companion turn is **not induced**
    for the `timed_out` arm — the seam returns immediately and no slow-reply lever exists. The
    `timed_out` mapping is proven by ST-2's module pin plus the adapter's bounded-await read;
    record it as a seam-class leg, never as a live PASS and never as a FAIL.

- [ ] **F-8 (REQ-2, AC1) [live] — sanitization: capped, control-stripped, secret-redacted, never the raw reply or the prompt.**
  - **ST owner:** ST-2 (sanitizer + prompts) + ST-3 (report assembly).
  - **DRIVE:** boot with the seam set to a `not_pass` reply whose single finding is
    `{"result":"not_pass","findings":[{"finding":"<a 300-char sentence containing a newline, a tab, a NUL (\\u0000) and the literal API_KEY=sk-live-QA3491SECRET>","whyItMatters":"<a 260-char sentence containing a control character>"}]}`
    (one line on the env var; the escapes are JSON escapes). Invoke with the valid archive path and
    keep the report JSON. Then Read `SECURITY_CHECK_SYSTEM_PROMPT` from the committed
    `security_check.rs` and check the report JSON against it.
  - **EXPECTED:** each `finding` / `whyItMatters` string is **≤ 240** chars; no `\u0000`, `\t` or
    `\n` remains in either string (normalized to spaces or stripped); the literal
    `sk-live-QA3491SECRET` does **NOT** appear anywhere in the report JSON; the report JSON
    contains none of the report keys beyond the 7 (`prompt`, `systemPrompt`, `rawReply` absent),
    and no 40-char run of `SECURITY_CHECK_SYSTEM_PROMPT` appears in it; the raw reply string is
    not echoed verbatim (`{"result":"not_pass"` is not a substring of the report JSON). Result
    `not_pass` with ≥ 1 finding.
  - **FAIL IF:** the secret token appears, a field exceeds 240 chars, a control character
    survives, the report carries the prompt/raw reply, or `result` is `pass`. If the sanitizer
    legitimately reduces the finding to empty text, an honest `could_not_complete` /
    `unusable_output` with `findings == []` is acceptable — **record which** (a secret or raw
    text in EITHER reading is still a FAIL).

- [ ] **F-9 (REQ-2, AC1) [structural] — the package is read as data only (no execution, no writes, no network) and `installed_apps` imports no `llm_server` symbol.**
  - **ST owner:** ST-1 (`one_shot.rs`, `EngineCompanionOneShot`) + ST-2 (`security_check.rs` digest) + ST-3 (`commands_security.rs`).
  - **TREE:** spec tip source + the live corroboration below.
  - **DRIVE (structural):** grep the three created/edited non-test product files —
    `infrastructure/companion/one_shot.rs`, `applications/installed_apps/security_check.rs`,
    `applications/installed_apps/commands_security.rs` — for `Command::new`, `std::process`,
    `std::fs::write`, `File::create`, `TcpStream`, `reqwest`, `ureq`, `http://`, `https://`
    (product code only: exclude `#[cfg(test)]` and comments). Expect **0** hits for each token.
    The archive is read only through the shipped readers (`archive::open_archive`,
    `archive::read_entry_bytes`, the index) and the manifest through `manifest::parse_manifest`
    (`serde_json` only) — quote the calls. Then grep `applications/installed_apps/*.rs` for
    `applications::llm_server` / `llm_server::` — expect **0** hits; `EngineCompanionOneShot`
    appears only in `llm_server/engine/stream.rs` and `lib.rs`.
  - **DRIVE (live corroboration):** after any check leg (F-1, F-3, F-4, F-6), list
    `<env-root>/data/installed-apps/` and `<env-root>/data/` before and after the invoke: nothing
    new appears and nothing under an existing `<id>/` changes; `tauri_manage_window action="list"`
    shows no `installed-*` window.
  - **EXPECTED:** zero hits on every banned token in the three files; zero `llm_server` import in
    `installed_apps`; the live before/after listings identical.
  - **FAIL IF:** any banned token appears in product code, a file appears/changes under
    `<FREDO_DATA_DIR>` because of a check, a window opens, or an `installed_apps` module imports
    `llm_server`.

- [ ] **F-10 (REQ-4, AC2) [structural] — the frozen 22-code refusal vocabulary is unchanged and the advisory result is outside it.**
  - **ST owner:** ST-2 (keeps `InstalledAppSecurityResult` separate) — no edit to `mod.rs`'s enum.
  - **DRIVE:** `cargo test --lib --locked`; quote
    `applications::installed_apps::tests::all_codes_are_exactly_the_frozen_set` and
    `applications::installed_apps::manifest::tests::the_frozen_refusal_vocabulary_gains_no_code`
    with their assertions. Enumerate `InstalledAppRefusalCode::ALL` from
    `apps/tauri/src-tauri/src/applications/installed_apps/mod.rs` and the TS mirror
    `INSTALLED_APP_REFUSAL_CODES` in `apps/ui/src/shared/installed-apps/types.ts`: each has
    **exactly 22** entries; the sorted wire-string lists match each other; none of `pass`,
    `not_pass`, `could_not_complete` is a member of either list; `InstalledAppSecurityResult` is
    not mentioned in the `InstalledAppRefusalCode` enum, `InstalledAppError`, or `ALL`.
  - **EXPECTED:** 22 and 22, same wire strings, three advisory words absent from both,
    `InstalledAppSecurityResult` independent.
  - **FAIL IF:** either count differs from 22, a wire string changed or a new one appeared, or the
    advisory vocabulary enters `InstalledAppRefusalCode` / `InstalledAppError`.

- [ ] **F-11 (REQ-4, REQ-3, AC2) [live] — a `not_pass` result is never an install refusal and never blocks an install.**
  - **ST owner:** ST-2 (result type) + ST-3 (command).
  - **DRIVE:** boot with the seam set to a well-formed `not_pass` reply; invoke the check with the
    valid archive path; confirm `report.result == "not_pass"` and that the invoke **resolved**;
    confirm `<env-root>/data/installed-apps/` has no `qa3147-valid/` (the check installed
    nothing); then from `main` invoke
    `installed_app_install { archivePath: "<abs>", acknowledgement: "third-party-insecure-v1" }`.
  - **EXPECTED:** the check resolves (not rejects) and installs nothing; the explicit install
    **succeeds** and returns the `InstalledAppEntry` for `qa3147-valid`; an `<id>/` directory
    appears only after that install call.
  - **FAIL IF:** the check rejects with an `InstalledAppRefusalCode`, installs the id itself, or a
    later install is refused/blocked because of the `not_pass` result. The defect world (a stored
    `not_pass` flag gating install) reddens this row at the install call.

- [ ] **F-12 (REQ-6, AC4) [live] — existing refusals are unchanged and come FIRST (shared preflight with the install path).**
  - **ST owner:** ST-1 (`validate_archive_for_install` / `ValidatedInstallSource`) + ST-3
    (`commands_security.rs` calls it before the companion).
  - **TREE:** fresh boot, **NO seam env** (so a wrong-order implementation that consulted the
    companion before validating would return a `could_not_complete` report instead of the
    refusal — that difference is this row's discriminator).
  - **DRIVE:** for each package below, invoke `installed_app_security_check { archivePath }` and
    catch the rejection `{ code, detail }`; then invoke
    `installed_app_security_check`'s own install control
    `installed_app_install { archivePath, acknowledgement: "third-party-insecure-v1" }` on the
    SAME path and catch its rejection; compare `code` and `detail` strings:
    (a) **no-manifest** package → `no_manifest`;
    (b) **bad-manifest** package → the code named in `package-fixtures.expected.json` (quote it:
    one of `manifest_malformed` / `manifest_unknown_field` / `manifest_invalid_field` /
    `unsupported_manifest_version`);
    (c) **zip-slip** package → `unsafe_path`;
    (d) **already-installed** — install `qa3147-valid` first, then check it → `already_installed`.
  - **EXPECTED:** `code` and `detail` are **identical** between the check and the install command
    for each leg; the check returns **no report** (it rejects); for (a)–(c) the install root
    listing is unchanged after the check and no `<id>/` exists; for (d) the existing install is
    byte-untouched (its `record.json` digest unchanged) and still lists.
  - **FAIL IF:** any code or detail differs from the install command's; the check resolves a
    report (e.g. `could_not_complete` because the companion was consulted first); or a refusal
    wrote anything.
  - **EDGE:** an explicit non-existent path is the shipped `io_error` (not a new code); a
    non-zip file is `not_a_zip`. Read `package-fixtures.expected.json` for the actual fixture
    filenames — do not assume which bad-manifest code the fixture drives.

- [ ] **F-13 (REQ-6, AC4) [seam] — one shared validation preflight, no second implementation.**
  - **ST owner:** ST-1 (`store.rs`: `validate_archive_for_install`, `ValidatedInstallSource`;
    `install_archive_with_mode` delegates its steps 1–4) + ST-3 (calls the same helper).
  - **DRIVE:** Read `apps/tauri/src-tauri/src/applications/installed_apps/store.rs`: quote
    `pub(crate) struct ValidatedInstallSource` and
    `pub(crate) fn validate_archive_for_install(app_data_dir, archive_path)`, the call from
    `install_archive_with_mode` (which then proceeds to staging/rename only), and the call from
    `commands_security.rs`. Confirm no manifest parse / entry-file check / already-installed check
    exists a second time in `commands_security.rs` or `security_check.rs`. Run
    `cargo test --lib --locked` and quote the still-green existing refusal tests:
    `a_package_without_a_manifest_is_no_manifest_and_installs_nothing`,
    `an_unparseable_manifest_is_manifest_malformed_and_installs_nothing`,
    `an_unknown_manifest_key_is_manifest_unknown_field`,
    `an_unsupported_manifest_version_is_unsupported_and_installs_nothing`,
    `a_zip_slip_entry_is_unsafe_path_and_installs_nothing`,
    `a_second_install_of_the_same_id_is_already_installed_and_preserves_the_first` (same names,
    same assertions as the spec base).
  - **EXPECTED:** one preflight function; both consumers call it; the listed tests pass unchanged.
  - **FAIL IF:** the install path no longer calls `validate_archive_for_install`, a duplicated
    validation step exists in `security_check.rs`/`commands_security.rs`, or a listed test fails
    or was renamed/relaxed.

- [ ] **F-14 (REQ-7, AC5) [structural] — the registration / ACL triad is in lockstep and the installed tier is untouched.**
  - **ST owner:** ST-3.
  - **DRIVE:** at the spec tip read and quote:
    1. `apps/tauri/src-tauri/src/runtime/command_manifest.rs` — `COMMAND_MANIFEST` contains
       `"installed_app_security_check"` **exactly once**;
    2. `apps/tauri/src-tauri/src/lib.rs` — `generate_handler![]` lists
       `installed_app_security_check` **exactly once**;
    3. `apps/tauri/src-tauri/permissions/app/default.toml` — contains
       `"allow-installed-app-security-check"` **exactly once**;
    4. `capabilities/app-commands.json` — `windows: ["main","terminal","doom","app-*"]`,
       `permissions: ["default"]` (unchanged);
    5. `capabilities/installed-app-commands.json` — the Spec #3502 re-cut ordered 8-entry named
       companion-host set: `windows: ["installed-*"]`, no `webviews`, no `remote`, `permissions`
       exactly `core:event:allow-listen`, `core:event:allow-unlisten`, `core:event:allow-emit`,
       `allow-companion-binding-get`, `allow-companion-binding-teleport`, `allow-installed-apps-list`,
       `allow-llm-chat-with-status`, `allow-installed-app-invoke` (every `core:*` entry inside the
       3-entry `core:event` allowlist), and **no** capability file matching an `installed-*` label
       grants `allow-installed-app-security-check`.
    Then `cargo test --lib --locked` and quote the passing guards
    `runtime::command_manifest::tests::every_registered_command_is_in_the_manifest` and
    `runtime::command_manifest::tests::every_registered_command_is_granted_to_the_built_in_windows`
    (the latter also pins the built-in grant chain), plus the installed-tier guards
    `runtime::capability_guard::exactly_one_capability_reaches_the_installed_tier` and
    `runtime::capability_guard::every_other_capability_matches_no_installed_label`.
  - **EXPECTED:** triad entries present exactly once each; all four named tests green; the
    installed-tier capability file unchanged.
  - **FAIL IF:** any triad entry is missing or duplicated, a named test fails, the installed-tier
    capability gains a permission, or any capability matching `installed-*` names the new grant.

- [ ] **F-15 (REQ-7, AC5) [live] — the built-in webview can reach the command (the grant works).**
  - **ST owner:** ST-3.
  - **DRIVE:** from `main`, invoke `installed_app_security_check` with the valid archive path (any
    companion state; with the seam set to a well-formed reply the result is a report — F-3).
  - **EXPECTED:** the invoke **resolves** to `{kind:"report", ...}` (or, with no seam, to a
    `could_not_complete` report per F-6). It must NOT reject with an ACL / "not allowed" /
    "command not found" error.
  - **FAIL IF:** the invoke rejects with an ACL/not-allowed error (the defect world: the command
    is registered but `allow-installed-app-security-check` is absent from
    `permissions/app/default.toml` or the command is absent from `generate_handler![]`).
  - **EDGE:** the installed-tier exclusion is NOT driven live — a child `installed-*` webview is
    not reachable by `tauri_webview_*` in this build and cannot be a row's ground; it is proven
    by F-14's capability census.

- [ ] **F-16 (REQ-7, AC5) [structural] — the existing install commands keep their exact command sets and behaviour.**
  - **ST owner:** ST-3 (must not touch them) — no edit to `commands_install.rs` /
    `commands_development.rs`.
  - **DRIVE:** `cargo test --lib --locked` and quote
    `applications::installed_apps::commands_install::tests::the_module_owns_exactly_the_two_install_commands`
    (exactly 2 `#[tauri::command]` fns: `installed_app_install`, `installed_apps_list`; arg shape
    `archive_path: Option<String>` + `acknowledgement: InstallAcknowledgement`) and the
    equivalent single-command guard in `commands_development.rs` (quote its test name from the
    committed source at the tested commit). Also quote
    `store::tests::install_archive_is_the_released_delegation`. Live control: F-11's install call
    resolves with the `InstalledAppEntry`.
  - **EXPECTED:** both command modules keep their exact command counts and arg shapes; the listed
    tests green; an install with the token still succeeds.
  - **FAIL IF:** a third command appears in `commands_install.rs`, `commands_development.rs` gains
    a second, the `acknowledgement` argument shape changes, or a named test fails/was renamed.

- [ ] **F-17 (REQ-7, AC5) [live + structural] — the check installs nothing, stores nothing and imposes no new package-author obligation.**
  - **ST owner:** ST-2 (`security_check.rs` — pure contract) + ST-3 (command installs/writes nothing).
  - **DRIVE (live):** on a fresh env, snapshot `<env-root>/data/` (recursive file listing + sizes)
    and `<env-root>/data/installed-apps/`; run F-1/F-3/F-4/F-6 check invokes; snapshot again;
    invoke `installed_apps_list`; `tauri_manage_window action="list"`; read
    `<env-root>/data/installed-apps-acknowledgements.json` if present.
  - **EXPECTED:** listings identical; no `installed-*` window; `installed_apps_list` returns the
    same array as before (empty on a fresh env); the acknowledgement store is unchanged/absent.
  - **DRIVE (structural):** read `apps/tauri/src-tauri/src/applications/installed_apps/manifest.rs`
    at the tested commit: no new manifest field, no `security` key/constant was added by this
    slice (grep `manifest.rs` for `security` = 0 hits outside unrelated comments); the pin
    `applications::installed_apps::manifest::tests::the_schema_carries_the_parser_vocabulary`
    still passes.
  - **FAIL IF:** a file or `<id>/` appears under `<FREDO_DATA_DIR>` from a check, a window opens,
    the listing changes, or a manifest key/schema entry was added for the security check.

- [ ] **F-18 (REQ-7, AC5) [live + structural] — no startup work: the state holder is managed, the engine is not started and no archive is read at boot.**
  - **ST owner:** ST-3 (`lib.rs` setup manages `CompanionOneShotState` with `EngineCompanionOneShot`).
  - **DRIVE (structural):** read `apps/tauri/src-tauri/src/lib.rs` setup: `CompanionOneShotState`
    is constructed, given `Arc<EngineCompanionOneShot>` and `app.manage(...)`d — and nothing in
    the setup closure calls `one_shot_text`, `installed_app_security_check` or any archive reader.
    Quote the setup lines.
  - **DRIVE (live):** on a fresh boot, before any user action, read `get_llama_server_status`
    (`running:false, healthy:false`) and list `installed_apps_list` (no work performed).
  - **EXPECTED:** the holder is managed only; a fresh boot reads an idle engine; no archive is read
    at startup.
  - **FAIL IF:** the setup performs a companion turn, starts the engine, or reads the install
    root/any archive; a fresh boot reads `running:true`/`healthy:true` with no user action.

- [ ] **F-19 (REQ-1, AC1) [seam] — serialized wire contract of the published types and the bound constants.**
  - **ST owner:** ST-2 (types + constants) + ST-1 (`SECURITY_CHECK_TEST_REPLY_ENV`).
  - **DRIVE:** `cargo test --lib --locked` and quote the `security_check.rs` serde tests asserting:
    `InstalledAppSecurityResult` ⇒ `"pass"`, `"not_pass"`, `"could_not_complete"`;
    `InstalledAppSecurityUnavailableReason` ⇒ `"companion_unavailable"`, `"companion_not_ready"`,
    `"timed_out"`, `"unusable_output"`; `InstalledAppSecurityFinding` keys exactly `finding`,
    `whyItMatters`; `InstalledAppSecurityReport` keys `archivePath`, `appId`, `displayName`,
    `version`, `result`, `findings` and a **`reason` key ABSENT when `None`** (never `null`);
    `InstalledAppSecurityCheckOutcome::Cancelled` ⇒ `{"kind":"cancelled"}` and
    `Report { report }` ⇒ `{"kind":"report","report":{…}}`. Quote the constant assertions for
    `SECURITY_CHECK_MAX_TOKENS` (320), `SECURITY_CHECK_MAX_FINDINGS` (3),
    `SECURITY_CHECK_MAX_FINDING_CHARS` (240), `SECURITY_CHECK_SCHEMA_NAME`
    (`fredo_package_security_report`), `SECURITY_CHECK_TIMEOUT` (`Duration::from_secs(60)`), and
    in `one_shot.rs` / `stream.rs` the seam constant
    `SECURITY_CHECK_TEST_REPLY_ENV == "FREDO_COMPANION_SECURITY_CHECK_TEST_REPLY"`.
  - **EXPECTED:** every wire string/key exactly as above; every constant equal to the binding
    names.
  - **FAIL IF:** a wire string differs, `reason` serializes as `null`, the outcome tag shape
    differs, or a constant differs. (The consuming side of the wire is read in F-1/F-3/F-4/F-6.)

- [ ] **F-20 (REQ-2, AC1) [seam] — digest bounds, reply schema shape and the prompt constant.**
  - **ST owner:** ST-2 (`security_check.rs` digest builder, schema, `SECURITY_CHECK_SYSTEM_PROMPT`).
  - **DRIVE:** `cargo test --lib --locked` and quote the `security_check.rs` tests asserting: the
    manifest summary is ≤ `SECURITY_CHECK_MAX_MANIFEST_CHARS` (4096); the inventory is ≤
    `SECURITY_CHECK_MAX_INVENTORY_ENTRIES` (64); text excerpts read at most
    `SECURITY_CHECK_MAX_FILES` (12) entries, ≤ `SECURITY_CHECK_MAX_BYTES_PER_FILE` (2048) each
    and ≤ `SECURITY_CHECK_MAX_TOTAL_EXCERPT_BYTES` (16 384) in total; binary entries are never
    decoded as text excerpts; the reply JSON schema has `required: ["result","findings"]`,
    `result.enum == ["pass","not_pass"]`, `findings.maxItems == 3`,
    `additionalProperties: false` on the root and on each finding, `finding`/`whyItMatters`
    `maxLength: 240`; `SECURITY_CHECK_SYSTEM_PROMPT` is non-empty and never a report field. Read
    the request construction site: `max_tokens: SECURITY_CHECK_MAX_TOKENS` and
    `json_schema: Some((SECURITY_CHECK_SCHEMA_NAME, <schema>))`.
  - **EXPECTED:** all bounds asserted and green; the schema shape as stated; the request carries
    both the token cap and the named schema.
  - **FAIL IF:** a bound is exceeded by the digest builder tests, a binary entry is decoded, the
    schema shape differs, the request omits the schema or uses another token cap, or
    `SECURITY_CHECK_SYSTEM_PROMPT` appears in any report value.

---

## Coverage map (plan row → this file)

| Plan row | REQ / AC | ST named | Durable case |
|---|---|---|---|
| QA-1 | REQ-1 / AC1 | ST-3, ST-2 | F-1 |
| QA-2 | REQ-8 / AC1 | ST-3, ST-2 | F-2 |
| QA-3 | REQ-3 / AC2 | ST-1, ST-2, ST-3 | F-3 |
| QA-4 | REQ-3 / AC2 | ST-1, ST-2, ST-3 | F-4 |
| QA-5 | REQ-5 / AC3 | ST-2, ST-1, ST-3 | F-5 |
| QA-6 | REQ-5 / AC3 | ST-1, ST-3 | F-6 |
| QA-7 | REQ-5 / AC3 | ST-2, ST-1 | F-7 |
| QA-8 | REQ-2 / AC1 | ST-2, ST-3 | F-8 |
| QA-9 | REQ-2 / AC1 | ST-1, ST-2, ST-3 | F-9 |
| QA-10 | REQ-4 / AC2 | ST-2 | F-10 |
| QA-11 | REQ-4, REQ-3 / AC2 | ST-2, ST-3 | F-11 |
| QA-12 | REQ-6 / AC4 | ST-1, ST-3 | F-12 |
| QA-13 | REQ-6 / AC4 | ST-1, ST-3 | F-13 |
| QA-14 | REQ-7 / AC5 | ST-3 | F-14 |
| QA-15 | REQ-7 / AC5 | ST-3 | F-15 |
| QA-16 | REQ-7 / AC5 | ST-3 | F-16 |
| QA-17 | REQ-7 / AC5 | ST-2, ST-3 | F-17 |
| QA-18 | REQ-7 / AC5 | ST-3 | F-18 |
| QA-19 | REQ-1 / AC1 | ST-2, ST-1 | F-19 |
| QA-20 | REQ-2 / AC1 | ST-2 | F-20 |

**Named limitations (pre-authorized, never a FAIL and never a PASS):**
- The native package picker is a modal OS dialog no automated round can drive or dismiss
  (G-414): F-2 is structural + committed pin; never invoke the command with an absent/blank
  `archivePath` live.
- A live >60 s companion turn is not inducible (the seam returns immediately): the `timed_out`
  arm is F-7's module pin + bounded-await read.
- A blank/empty companion reply cannot be induced through the seam (a blank env value is inert):
  the empty-reply arm is ST-2's module pin (F-5).
- The installed-tier exclusion is not live-driven (child `installed-*` webviews are unreachable
  by `tauri_webview_*` in this build): F-14's capability census is the instrument.
