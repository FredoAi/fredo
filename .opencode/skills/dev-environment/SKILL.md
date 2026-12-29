---
name: dev-environment
description: Dev instance lifecycle management and E2E testing methodology. Loaded by the Orchestrator and QA.
---

# Dev Environment — Lifecycle & E2E Testing

## Lifecycle

Single script: `.opencode/scripts/dev-env.ps1`

No state files. Ports (5174 Vite, 9223 MCP Bridge) are the source of truth. Dual-stack probing (IPv4 + IPv6).

| Action | Command | Description |
|--------|---------|-------------|
| Up | `powershell -File .opencode/scripts/dev-env.ps1 -Action Up` | Ensure dev instance is running AND ready. Auto-starts if not running. Polls ports until responsive. |
| Down | `powershell -File .opencode/scripts/dev-env.ps1 -Action Down` | Stop dev instance and keep the env's data (intra-run recovery). Legacy mode finds the process by port and kills its tree; env mode stops ONLY that env's manifest PIDs, image-guarded — including a frontend-only server recorded by `WebviewOnly`. |
| WebviewOnly | `powershell -File .opencode/scripts/dev-env.ps1 -Action WebviewOnly -Spec <N> [-EnvId <id>]` | **Post-quit frontend-only serving.** Starts ONLY the env's recorded Vite dev server (the app, PostgreSQL, MCP and OTLP stay down) and prints a real HTTP readiness line. `-Stop` tears down only what it recorded. See [Frontend-only serving](#frontend-only-serving-for-post-quit-legs-webviewonly). |
| Clean | `powershell -File .opencode/scripts/dev-env.ps1 -Action Clean -EnvId <id>` | **Run-complete teardown (isolated env).** Stop the env, then remove ONLY its manifest/app-data/PostgreSQL dir/cache/logs and release its lease — nothing left behind. See [Cleanup](#cleanup). |
| Status | `powershell -File .opencode/scripts/dev-env.ps1 -Action Status` | Read-only: `running` / `degraded` / `starting` / `stopped`. The state is PROVEN by two real probes, never by a bound port alone: the app probe (the app process is alive AND `Get-HttpStatus` answers on the Vite port) and the store probe (the literal query `SELECT 1` through `.opencode/skills/telemetry-query/telemetry-query.ps1`, bounded by `$script:StatusProbeTimeoutSecs = 5`). Evaluated in order: neither port bound -> `stopped`; exactly one port bound -> `starting`; both ports bound with EITHER probe `not-answered` -> `degraded` (never `running`); both ports bound with BOTH probes `answered` -> `running`. A probe line follows the state line in BOTH arms (env-aware and legacy), two leading spaces, closed probe vocabulary `answered` / `not-answered`: `  probes: app=answered store=answered` (values are `app=TOKEN store=TOKEN`). Exit 0 in every state. |
| Restart | `powershell -File .opencode/scripts/dev-env.ps1 -Action Restart -Spec <N>` | Down then Up. **`-Spec` (or a repo root already on `spec/<N>`) is resolved BEFORE anything is stopped** — a missing `-Spec` now exits with a clear error and leaves the running instance up, instead of killing it and then failing the Up leg's range guard. **The Restart verb does NOT persist `-EnvSlot`** (G-328): for a per-issue ISOLATED env it silently falls back to the legacy ports (5174/9223) while keeping the env-scoped PG dir. To recover/restart an isolated env, run an explicit `-Action Down -EnvId <id>` followed by `-Action Up -Spec <N> -EnvId <id> -EnvSlot <n>`; name that isolated form in any tester brief so the round never enters the legacy shared path. |
| Logs | `powershell -File .opencode/scripts/dev-env.ps1 -Action Logs` | Tail process stdout/stderr. |

> **Closing the main window does NOT stop the dev instance.** Fredo is a resident process: closing the `main` window destroys the webview while the process — the embedded PostgreSQL cluster, the OTLP receivers and capture — stays resident and keeps running. The sanctioned stop is the notification-area **`Quit`** item or `dev-env.ps1 -Action Down`; a second `Up` or a second launch hands off to the running instance instead of starting a second stack. `-Action Clean` is the run-complete teardown: it stops the env, then removes its manifest/app-data/PostgreSQL dir/cache/logs and releases its lease.

Optional parameters: `-VitePort 5174`, `-McpPort 9223`, `-TimeoutSecs 120`, `-Lines 50`, `-At <commit-ish>` (baseline-leg serving, Up only — see the baseline rule below).

> **`-EnvVar` (Up only) — the sanctioned way to drive an ENV-GATED app seam.** Pass ONE comma-delimited array argument: `-EnvVar "A=1","B=2","C=3"` (values must not contain a comma). **Repeated `-EnvVar` flags are NOT reliable under `powershell -File`** — they fail with `ParameterAlreadyBound` (re-observed #3070 rounds 2–4); the comma form injected all three seams. The variables reach the launched dev instance (and every opencode session it spawns). Agents cannot set a process env var for the app any other way: every script invocation is a fresh shell and shell chaining/metacharacters are sandbox-denied, so an env-gated seam is otherwise undrivable and the row becomes a permanent named blocker. Example (the STT deterministic capture feed): `powershell -File .opencode/scripts/dev-env.ps1 -Action Up -Spec <N> -EnvVar "FREDO_STT_FEED_WAV=C:\Code\fredo\.opencode\tests\voice-dictation\fixtures\dictation-phrase-16k-mono.wav"`. **Do NOT use the `-EnvVars @{ NAME = "value" }` hashtable form from a `powershell -File` invocation** — the outer shell passes the literal to the script as a STRING and it fails with `Cannot convert the ... Hashtable value`; `-EnvVars` remains available only to dot-sourced callers. Inject a var ONLY from an in-repo value (never a path outside the repo — G-172), and always pair an env-gated leg with an unset-env control run so the observation is non-vacuous. **Verify each injected seam is ACTIVE before trusting its rows** — a per-command path seam that did not bind looks exactly like a product no-op (a save that writes nowhere).

## Isolated Environments (Spec #2944)

One machine can run several fully isolated Fredo environments concurrently, one per issue/spec.

- **Instance selector:** `dev-env.ps1 -EnvId <id>` (default derived from `-Spec <N>` → `spec<N>`).
- **Port block:** `-EnvSlot <n>` (slot 0 = legacy 5174/9223/4317/4318; slot n≥1 = base `16000 + 10*(n-1)`, then Vite=P+0, MCP=P+1, OTLP/gRPC=P+2, OTLP/HTTP=P+3). Explicit `-VitePort`/`-McpPort` overrides are recorded in the manifest; a collision fails closed (never scans to another port). **No companion `llama` port exists** (Spec #3141): companion inference runs in-process, so there is no listener to isolate — only the companion DIRECTORY (`FREDO_LLAMA_SERVER_COMPANION_DIR`) is per-env.
- **Serving checkout:** `-ServingCheckout <path>` launches a per-issue checkout (`.serve/<issue>`); default = repo root (byte-identical legacy behavior).
- **State root:** `FREDO_ENV_ROOT` (default `<repo>/.opencode/tmp/envs/<envId>`); the app-data dir is `FREDO_DATA_DIR` (default `<env-root>/data`) and the embedded PostgreSQL cluster's data dir is `<env-root>/postgres`.
- **Manifest:** `<env-root>/manifest.json` (`FREDO_ENV_MANIFEST` overrides) records `ports` (vite/mcp/otlpGrpc/otlpHttp/pg — **no `llama`**), `dbPath`, `pipe`, `appIdentity`, and the launched `processes[].pid`. `Down`/`Clean` kill ONLY those PIDs.
- **Identity / routing:** `FREDO_ENV_ID` is injected into the app and every OpenCode session it spawns; the CLI pipe is `FREDO_CLI_PIPE` (`\\.\pipe\fredo-ipc-<envId>`); the MCP `appIdentifier` for an environment is its MCP port as a decimal string (e.g. `"16001"`). Read an environment's rows from ITS OWN store, never the legacy `%APPDATA%\com.fredo.app` path.
- **Read lever is PostgreSQL-only (G-284, closed by Spec #3005).** Read an environment's rows through the `telemetry-query` skill (`-Manifest <env-root>/manifest.json`, or `-PgPort <ports.pg>`) — the managed `psql` against the env's embedded PostgreSQL cluster (database **`fredo`** — `-d postgres` fails `database "postgres" does not exist` and reads like an auth failure; the user stays `postgres`). The cluster's ephemeral port is the manifest's `ports.pg`; when it reads `0` the wrapper repairs it from `<env-root>/postgres/postmaster.pid` **line 4** (line 1 = postmaster PID, line 8 = `ready`) — a live round does not hand-read that file (G-307). The password resolves param → `$env:PGPASSWORD` → `FREDO_PG_PASSWORD_FILE` → **the OS keychain** (service `fredo.postgres`, account `loopback:password`) → the documented fallback, all inside the committed `.opencode/scripts/pg-credential.psm1` — **never hand-roll `CredRead`/P-Invoke credential code** (G-375). State the port and the `PG_PASSWORD_SOURCE=` channel the evidence came from; if the app pool holds every connection and `psql` is refused (`too many clients`), use the named app-pool fallback (`telemetry_get_stats`) and DISCLOSE the substitution.

### Continuous isolation invariant checker (Spec #2944 ST-7)

Single read-only script: `.opencode/scripts/verify-env-isolation.ps1`. While two or more environments are live it proves — **read-only** (never kills, never binds, never starts/stops) — that each env's data root is distinct, no port is recorded by two envs, and each live env's recorded endpoint is bound only by a PID recorded in that env's own manifest (never a sibling's, never a foreign owner). It owns the *continuous* invariant (R-1.3/R-2.3) as its own line; `dev-env.ps1 -Action Status` also invokes it read-only (`-Summary`) and prints an `isolation` assertion line.

| Command | Description |
|---------|-------------|
| `powershell -File .opencode/scripts/verify-env-isolation.ps1 -Spec 2944,2945` | Check the named issues' default manifests (`<repo>/.opencode/tmp/envs/spec<N>/manifest.json`). |
| `powershell -File .opencode/scripts/verify-env-isolation.ps1 -EnvRoot .opencode/tmp/envs/spec2944 -EnvRoot .opencode/tmp/envs/spec2945` | Check explicit env roots (each resolves to `<root>/manifest.json`). |
| `powershell -File .opencode/scripts/verify-env-isolation.ps1 -ManifestPath <manifest.json> [...]` | Check explicit manifest paths. |
| `powershell -File .opencode/scripts/verify-env-isolation.ps1 -Scan` | Discover every `<repo>/.opencode/tmp/envs/*/manifest.json`; inactive (not-live) envs are reported and excluded from the cross-env pair checks. `-Scan` is also the default when no manifest/root/spec is given. |
| `powershell -File .opencode/scripts/verify-env-isolation.ps1 -Summary` | Print a single result line (used by `dev-env.ps1 -Action Status`). |

Notes:
- **Exit code:** `0` = OK (or trivially OK for a single/zero env); `1` = at least one isolation violation (shared data root, duplicate port, duplicate env id, cross-env PID, or a live env's endpoint bound by an unrecorded/foreign owner). Every recorded endpoint is a required one (four: Vite/MCP/OTLP gRPC/OTLP HTTP) — the retired companion `llama` optional endpoint is gone with the out-of-process runtime (Spec #3141).
- **Shared-root violation (Spec #3066 ST-3):** an ACTIVE env whose data root equals or is nested under the shared `%APPDATA%\com.fredo.app` cluster dir is a violation (`... is the SHARED cluster dir ...`, exit `1`) — the checker now surfaces a round that landed on the shared cluster. The shared identity is overridable via `FREDO_SHARED_APPDATA_DIR` (test seam).
- `-TimeoutSecs <n>` bounds each native query (default 5 s, G-263) — no unbounded wait.
- Read-only: safe to run repeatedly while envs are live; it never alters `Status` semantics.

### Round isolation (Spec #3066)

Every dev/test/pipeline round MUST run against its own isolated env slot — never the legacy shared path.

- **Mandated round form:** `powershell -File .opencode/scripts/dev-env.ps1 -Action Up -Spec <N> -EnvId <id> -EnvSlot <n> -RequireIsolation`. `-RequireIsolation` (or the env flag `FREDO_REQUIRE_ENV_ISOLATION`) arms the guard; env mode arms it regardless of the marker.
- **The legacy shared path is FORBIDDEN for rounds.** A round that resolves to the shared `%APPDATA%\com.fredo.app` PostgreSQL cluster dir fails closed with `ISOLATION REFUSED (shared-dir)` and exits `3` BEFORE PostgreSQL starts; the credential sentinel seams (`FREDO_PG_PASSWORD_FILE` / `FREDO_PG_KEYCHAIN_DISABLED`) are refused there too (`ISOLATION REFUSED (sentinel-seam)`), so `initdb` can never re-password the shared cluster. The human's manual legacy run WITHOUT the marker is intentionally left unchanged.
- **`Restart` is forbidden for isolated envs** (it drops `-EnvSlot`, G-328) — recover with an explicit `powershell -File .opencode/scripts/dev-env.ps1 -Action Down -EnvId <id>` then `... -Action Up -Spec <N> -EnvId <id> -EnvSlot <n>`.

#### Governed env restart (a row whose subject IS a fresh boot)

Some rows cannot be answered without a genuinely fresh boot on the **same data root** — a marker re-derived from disk rather than from memory, a package proving it survived a restart, a projection rebuilt at cold start (#3241's `F-10.7(c)`). The procedure is **`Down` then `Up`, never `Restart`**, and it is authorised by the Orchestrator rather than improvised by the tester (a wrong form drops the env slot — G-328).

1. **Capture the "before" evidence first.** A restart destroys in-memory state; the round must already hold whatever it compares against. Record the pre-restart process set + the artefact stamps you expect to survive (e.g. each `record.json`'s `installedAt`).
2. **Take the env down for its OWN id** (never a bare `-Action Down`, which in legacy mode hunts by port):
   ```
   powershell -File .opencode/scripts/dev-env.ps1 -Action Down -Spec <N> -EnvId <id>
   ```
   Read the lease first — `.opencode/state/env-leases/<N>.json` (`envId`) — because the id is not always `spec<N>`; custom ids like `wf3087-a` occur.
3. **Bring the SAME env back up, naming the slot again** (`-EnvSlot` is what `Restart` drops):
   ```
   powershell -File .opencode/scripts/dev-env.ps1 -Action Up -Spec <N> -EnvId <id> -EnvSlot <n> -RequireIsolation -TimeoutSecs 420
   ```
   A cold boot can take 3–5 minutes to first paint; the default readiness budget has previously expired mid-boot on a healthy app. Read a timeout as a **BUDGET** finding and raise `-TimeoutSecs` — do not conclude the environment is broken.
4. **Prove the restart actually happened, from three independent readings — not from the command's exit code:**
   - **PIDs changed:** the manifest's `processes[].pid` and the lease's recorded pid are a NEW set;
   - **the log was REPLACED, not appended:** its first line is timestamped after the restart, and it contains **zero** lines from the pre-restart capture window (an appended log makes an old receipt look current);
   - **the data SURVIVED:** the expected directories/artefacts are intact and their stamps **predate** the restart (a stamp after it means a reinstall, not a survival — and survival is usually the row's actual subject).
5. **Then run the row.** A row answered from a boot you did not verify is a PASS-by-assertion (G-520).

A restart also creates an attribution obligation: evidence captured before it belongs to the pre-restart commit. Re-serve and re-stamp, or confirm the delta cannot alter runtime behaviour, before resting a verdict on a pre-restart capture.
- **Audit trace:** every isolation/refusal is appended to `.opencode/state/env-isolation.jsonl` (one JSON object per line, `decision` in {`refused`,`isolated`}). `dev-env.ps1 -Action Status` surfaces the read-only isolation check, and `verify-env-isolation.ps1` flags an active env whose data root IS the shared cluster dir.

### Frontend-only serving for post-quit legs (`WebviewOnly`)

Some test legs need the precondition **"the app is quit (so its OTLP ports are free) but a webview still loads"** — the post-quit port-conflict and post-quit settings legs (#3194/#3195/#3206). The product's own `quit_app` tears down the dev launcher tree **and Vite**, so after a legitimate quit nothing serves on the env's Vite port, the probe correctly refuses `NO_FRONTEND_SERVING`, and an agent must not improvise `pnpm ... dev:webview` by hand (G-110). Use this verb instead:

```
powershell -File .opencode/scripts/dev-env.ps1 -Action WebviewOnly -Spec <N> [-EnvId <id>]
```

- **What it starts:** ONLY the env's Vite dev server, on the Vite port **recorded in the env manifest** (`ports.vite`), with the env's variable block derived the same way `Up` derives it (`FREDO_ENV_ID`, per-env data/PG/pipe/webview profile, MCP + OTLP ports, `OPENCODE_*`). It records the server in the manifest under the distinct roles `vite-only` (the node listener) and `vite-only-launcher` (the launcher tree), so the env-scoped `Down`/`Clean` reap it and nothing else.
- **What it does NOT start:** the app, the embedded PostgreSQL cluster, the MCP bridge or the OTLP receivers. It never touches the machine-global services or another env.
- **Readiness:** prints `WEBVIEW-ONLY SERVING port=<p> pid=<pid>` followed by `READY (… http=<code> …)` — a real HTTP status from `http://localhost:<p>/`, not just a bound socket. Probe the same URL to prove the precondition instead of assuming it.
- **Cold-start budget:** the port binds within a few seconds, but the FIRST root response on a cold Vite cache can take ~60–90 s while dependencies are optimized. The verb logs `Vite port :<p> bound; waiting for an HTTP response...` and keeps polling; pass `-TimeoutSecs 180` on a cold cache (a warm cache answers in seconds).
- **Idempotent:** a second call while the server is healthy prints `WEBVIEW-ONLY ALREADY SERVING port=<p> pid=<pid>` and exits 0. It never starts a second server.
- **Stop:** `powershell -File .opencode/scripts/dev-env.ps1 -Action WebviewOnly -Stop -Spec <N> [-EnvId <id>]` stops only the roles this verb recorded (env-scoped, image-guarded, bounded graceful → hard-kill) and reports `Vite port <p> closed.` `-Action Down` / `-Action Clean` already cover the same roles.
- **Env id:** `-Spec <N>` alone resolves the default env id `spec<N>` and manifest `<repo>/.opencode/tmp/envs/spec<N>/manifest.json`. For a custom env id, pass the env's actual `-EnvId` (read it from `.opencode/state/env-leases/<N>.json`) or `-Manifest <path>`.

| Failure mode | Behaviour |
|---|---|
| No manifest for the env | `WEBVIEW-ONLY REFUSED: … has no manifest at <path>`, exit 1. Start the env once with `-Action Up` (or pass the actual `-EnvId`/`-Manifest`). |
| Manifest records no Vite port (`ports.vite` 0/absent) | `WEBVIEW-ONLY REFUSED: … records no Vite port`, exit 1. |
| Manifest belongs to a different env | Refuses (never another env's server), exit 1. |
| The env's app is still running (manifest `app` role alive, image-guarded) | `WEBVIEW-ONLY REFUSED: … app (PID …) is still RUNNING`, exit 1 — quit the app first; this verb is the post-quit window only. |
| Recorded Vite port already bound by a foreign owner | `WEBVIEW-ONLY REFUSED: … already bound by PID …`, exit 1 — fail-closed: no port scan/fallback, no foreign-owner kill. |
| Serving checkout has no `node_modules` | Refuses with the `pnpm install --frozen-lockfile` hint, exit 1. |
| Vite never answers within `-TimeoutSecs` (default 120) | Exit 1, the launched tree is reaped, and the log paths (`<env-root>/logs/webview-only-*.log`) are printed. |

**Self-test (live):** `powershell -File .opencode/scripts/test-scripts.ps1 -SelfTestWebviewOnly` starts the verb against a throwaway manifest/port, asserts a real HTTP 200 with the app's `index.html` shell, asserts the idempotent second call, stops it, asserts the port closed and the manifest roles removed. It is opt-in — the default harness run stays offline.

### Error-path induction levers (Spec #2944 ST-14, G-275)

Test-only levers for the error-path ACs live in `.opencode/tests/multi-env-isolation/error-path-levers.ps1` (inert by default; writes only under `.opencode/tmp/2944/`). Run them through the allowlisted `run-exitcode.ps1 -Command` wrapper:

| Command | Induces |
|---------|---------|
| `... -Lever NoImageKill` | Static pin: `dev-env.ps1` contains no global image-name kill (`/IM`) and its teardown is image-guarded (AC3). |
| `... -Lever DecoyManifest -Stage Run` | A decoy manifest recording a long-running `Start-Sleep` PID under role `app`; Down must refuse the foreign-image PID and leave it alive (AC3). |
| `... -Lever PortCollision` | A bound recorded port + an `Up` to that port; `Up` must exit non-zero with the fail-closed collision message and must not scan (AC4). |
| `... -Lever ForgedEvidence -RunAudit` | A tampered `evidence.json` via `FREDO_EVIDENCE_FILE`; the audit must reject it (AC5). |

## Fresh-slate reset (embedded PostgreSQL)

The store is the embedded PostgreSQL cluster. There is no separate DB-reset script. The
fresh-slate reset depends on the instance kind:

| Instance | Fresh-slate reset |
|----------|-------------------|
| Legacy single-env (no `-EnvId`) | `powershell -File .opencode/scripts/dev-env.ps1 -Action Down`, then `powershell -File .opencode/scripts/dev-env.ps1 -Action Up -Spec <N>` **carrying a fresh `FREDO_DATA_DIR`** (point it at a new, empty dir). |
| Isolated env (`-EnvId <id>`) | `powershell -File .opencode/scripts/dev-env.ps1 -Action Clean -EnvId <id>`, then `powershell -File .opencode/scripts/dev-env.ps1 -Action Up -Spec <N> -EnvId <id> -EnvSlot <n>`. `Clean` stops the env (manifest-scoped, image-guarded) and removes ONLY its manifest, app-data dir (`FREDO_DATA_DIR`), PostgreSQL data dir (`<env-root>/postgres`), cache, and logs — never a sibling env. |

Notes:
- **Legacy single-env:** `-Action Clean` is env-mode only, so a fresh slate is `-Action Down` then an `-Action Up` carrying a fresh `FREDO_DATA_DIR` (emptied or newly created) — the schema is recreated on first boot.
- The managed cluster MUST be stopped before its data dir is removed (`Down`/`Clean` do the manifest-scoped stop first; a sibling env is never touched).
- The tester **cannot** `Remove-Item` the live store directly — the sandbox allowlist only permits `.opencode/*` paths. Use the env-scoped `Clean` action or the `Down` → fresh-`FREDO_DATA_DIR` `Up`; never a raw path removal (G-009).
- `Clean` (and a fresh `FREDO_DATA_DIR`) wipes `feature_mission-monitor_*` tables AND `telemetry_spans`/`telemetry_metrics`/`telemetry_logs` — everything. Use it when a spec AC requires "fresh DBs" (e.g. Mission Monitor e2e).
- Reset the store BEFORE `dev-env.ps1 -Action Up` for the next test session.

## Evidence upload (attach route)

Test screenshots travel WITH the verdict: the `## Tests Runs` draft references each image by a
relative markdown path under the draft's own directory and the state machine posts it through
the ordinary `gh` CLI credential with `gh issue comment <n> --body-file <staged body>
--attach <rel>#<alt>`. `gh` rewrites each relative reference in place to a
`https://github.com/user-attachments/...` URL. There is no separate upload step, no browser
session and no pre-flight: the `gh` token that posts the comment is the same credential that
carries the image, so a repo you can comment on is a repo you can attach to.

- Save screenshots under `.opencode/tmp/<issue>/e2e/` and reference them from the draft as
  `![<alt>](e2e/<name>.png)` — a relative path WITH a directory component whose file exists
  under the draft's directory. The post copies the body and every accepted image into a
  throwaway `.opencode/tmp/<issue>/post-<uuid>/` tree, runs `gh` there, and deletes the stage
  afterwards; nothing is committed to the repo and the source draft is never written to.
- An `https://` reference (a `user-attachments` URL from an earlier post) is accepted as-is and
  adds no attach.
- A bare filename (`ac1.png`), an absolute path, a scratch path (`.opencode/...`, a drive/UNC
  path, a `..` segment), a prose image token (`Screenshot: ac1.jpeg`) or a reference whose file
  is missing is REFUSED as `unviewable evidence` — the draft is kept on disk and must be fixed
  before the verdict posts.
- **The fallback route is `upload-evidence`** (`gh image`, fallback-ONLY while the attach route
  beds in): it uploads one screenshot and prints a URL to paste into an AC row. Prefer the
  attach route — it needs no extension and no operator-side setup.
- If the attach itself fails (the `gh` token lacks push access, or a referenced file is
  missing), it is a named blocker on the EVIDENCE CHANNEL: record it ONCE, carry the row on a
  live `tauri_webview_*` DOM/structure/screenshot receipt (and the app's own read-only store
  read), which is **gate-legal live evidence on its own** (G-108 / #2824), and do not retry — a
  retry cannot change the reading and costs a round (G-180).
- **Keep the two evidence classes on SEPARATE lines.** The `testing` gate's live-evidence check is **line-scoped** and `telemetry_spans` takes precedence on a line, so a `telemetry_spans` query/result and a `tauri_webview_*` driver receipt must not share one line — otherwise the webview receipt is shadowed by the span mention (or vice versa). One claim per line.

## Bounded telemetry polling (CONFIRM gates)

Single script: `.opencode/scripts/wait-telemetry.ps1` (allowed for the tester).

Runs a read-only query against the live embedded PostgreSQL store in a bounded polling loop (Start-Sleep INSIDE the script — safe for sandboxes that ban direct sleep) until the query returns at least one row or the attempt budget is spent. Prints each attempt's row count. Use it for CONFIRM-COMPLETE telemetry gates (e.g. `telemetry_spans` fixture-session / task-edge queries) instead of many manual query roundtrips.

| Command | Description |
|---------|-------------|
| `powershell -File .opencode/scripts/wait-telemetry.ps1 -Query "SELECT ... " -PgPort <ports.pg> -Attempts 20 -IntervalSec 15` | Poll the env's PostgreSQL cluster at `-PgPort` every 15 s, up to 20 attempts. Exit 0 as soon as ≥1 row (a bare `0` aggregate result counts as zero rows), 1 on timeout, 2 on query-rejected / psql-not-found / port-unresolved errors, 3 on psql failure. |
| `powershell -File .opencode/scripts/wait-telemetry.ps1 -Query "SELECT ... " -Manifest "<env-root>/manifest.json" -Attempts 10 -IntervalSec 5` | Poll an isolated env's own cluster, resolving `ports.pg` from its manifest; a stale `ports.pg: 0` is repaired from that env's `postgres/postmaster.pid` line 4 (G-307), so no second argument is needed. |
| `powershell -File .opencode/scripts/wait-telemetry.ps1 -SelfTest` | Run the shared credential/port resolver's hermetic self-test (precedence, keychain rung, pid-file rung, no secret printed). No psql, no cluster. |

Notes:
- Read-only guardrail: only SELECT / WITH accepted (same DDL/DML rejection as `telemetry-query.ps1`); the connection sets `default_transaction_read_only=on`, so the `telemetry_spans` READ-ONLY invariant holds and the running app is never written to.
- The password is resolved by the ONE committed resolver `.opencode/scripts/pg-credential.psm1`, identical to `telemetry-query.ps1`: param → `$env:PGPASSWORD` → `FREDO_PG_PASSWORD_FILE` → **the OS keychain** (service `fredo.postgres`, account `loopback:password`) → the documented fallback. It is never printed; the resolved CHANNEL is echoed as `PG_PASSWORD_SOURCE=<...>` so a receipt can name it, and a `fallback` reading is a named caveat (a cluster with its own generated password rejects it). Never hand-roll `CredRead`/P-Invoke credential code — that is G-375's six recurrences.
- On timeout the condition was NEVER met — treat the leg as not converged (BLOCKED-environment or genuine stall per the governing fix plan); never record a mid-flight partial result as evidence.

## Native CLI exit codes (sandboxed)

Single script: `.opencode/scripts/run-exitcode.ps1` (allowlisted for the tester).

The bash sandbox forbids command chaining (`;`, `&&`, `|`) and multi-statement lines, so a native command's `$LASTEXITCODE` — only reachable in a FOLLOW-UP statement — cannot be read directly from the shell (an AC asserting a CLI exit code is otherwise a permanent named blocker). Use this wrapper to run the command and print its exit code:

| Command | Description |
|---------|-------------|
| `powershell -File .opencode/scripts/run-exitcode.ps1 -Command "fredo open-terminal --cli bogus"` | Runs the command, prints its output plus a machine-readable `EXITCODE=<n>` line, and exits with that code. |

Notes:
- Pass the WHOLE command as the single `-Command` string; the inner sequence runs INSIDE the script file, so the caller's no-chaining rule does not apply.
- Use it for `fredo open-terminal` exit-code rows (`opened`/`started`=0, `invalid-*`=1, app-not-running=2). The numeric mapping is also statically pinned by `cargo test` (`exit_code_for_response`), so a wrapper failure never re-FAILs a round on its own.
- **GUI-subsystem children ARE waited for (#3237).** Windows PowerShell 5.1 does not wait for a GUI-subsystem child and leaves `$LASTEXITCODE` null — a RELEASE `fredo.exe` is built `windows_subsystem = "windows"`, so a bare `fredo companion probe` used to return immediately and the wrapper captured 0 bytes while printing `EXITCODE=0`. The wrapper now pipes the inner command through `Out-String`, which drains the child's stdout to EOF: the child is waited for, its stdout is captured, and its real exit code reaches `EXITCODE=`.
- **An empty capture is NAMED, never folded into a green (#3237, G-469).** When the child produces no stdout, the wrapper prints `STDOUT_EMPTY: no stdout bytes were captured …` instead of nothing. An empty capture is therefore visible and can never satisfy an output assertion by accident — a "it parses as ONE JSON object" check that passes on the empty string is a vacuous PASS. The marker does NOT change the exit code (a genuinely silent command still exits with its own code), so it is safe for callers that only assert `EXITCODE=`.
- **Quoting caveat (G-342):** the inner command runs with PowerShell expression
  semantics, so a **double-quoted SQL identifier** (`SELECT "sessionId" …`) is mis-parsed
  (`NamedParameterNotFound`/`PositionalParameterNotFound`). Keep SQL inside a helper that
  receives the query as a parameter (a scratch `pg-query.ps1 -Query`), or use single quotes /
  `SELECT *` when the wrapper is unavoidable.

## Process hygiene (orphaned opencode/node cleanup)

Single script: `.opencode/scripts/process-hygiene.ps1` (allowed for the tester).

Prior rounds' kill paths (Terminal close, `dev-env.ps1 -Action Down`) kill only the direct child; on Windows opencode resolves to a `.cmd`/`.bat` shim whose cmd.exe → node.exe descendants survive, hold locks in the fixture workdir, and block a fresh `opencode run` before its first byte (observed #2762 rounds 1-4: Run CLI stuck at "Starting OpenCode…" with zero PTY bytes). Run `-List` once after every `Up`, before launching a Terminal session.

| Command | Description |
|---------|-------------|
| `powershell -File .opencode/scripts/process-hygiene.ps1 -List` | Read-only inventory: opencode/node/fredo processes (PID, PPID, creation time, CommandLine) + the PIDs owning 9223/4317/4318/5174, with orphan flags. |
| `powershell -File .opencode/scripts/process-hygiene.ps1 -KillOrphans` | OPT-IN single-pass cleanup of orphaned opencode/node processes. Prints every kill decision (PID + why) and a summary line (orphans found / killed / failures / skipped). |
| `powershell -File .opencode/scripts/dev-env.ps1 -Action Hygiene [-Kill] [-Spec <N>]` | Passthrough when direct execution of `process-hygiene.ps1` is denied by the shell: resolves the sibling copy next to `dev-env.ps1` first, then the served worktree copy `.serve/<N>/.opencode/scripts/process-hygiene.ps1` (with `-Spec`), and runs it as a child powershell (`-Kill` → `-KillOrphans`, default → `-List`). Prints which copy was invoked and its exit code; "not found" exits 1 — distinguishable from "no orphans" (exit 0). |

Notes:
- Kill scope is deliberately narrow: only opencode/node processes in a DEAD tree (an ancestral parent PID is no longer alive) or whose CommandLine references `.serve\2762`. The script NEVER kills its own shell ancestry or any descendant of it, anything with a live `fredo.exe` ancestor (the current run's children, e.g. the active Terminal session PTY), or `fredo.exe` itself.
- Orphan flags in `-List` are advisory; nothing is killed without the explicit `-KillOrphans` pass.
- A CONFIRM-STARTED gate usage: after `open_terminal_window` + `spawn_terminal_session`, `-List` must show a NEW opencode/node process carrying the fixture workdir in its CommandLine, parented under the CURRENT fredo PID, AND that session's PTY buffer (`get_pty_buffer{sessionId}`) non-empty — only then submit the fixture prompt.
- A mismatch between the PID owning :9223 and the current run's `fredo.exe` (process start time after `Up`) means an orphaned instance owns the port — full `Down`, verify :9223 is free via `-List`, then `Up` again.

> **Which branch runs?** The dev instance builds whatever is checked out. Both the **Tester** and the **Developer** run against the **spec integration branch** — before `Up`, checkout `spec/<N>` (`git fetch origin spec/<N> && git checkout spec/<N>`) and pull the latest state. The Developer works in a worktree detached at `spec/<N>`'s tip; the Tester tests the accumulated feature on it. Never test against `main` mid-spec; the feature isn't there yet.

> **Baseline legs (research-first specs) — NEVER hand-roll a dev-server spawn.** A Before/baseline measurement in a research-first perf spec (Spec #498 pattern, e.g. #2835) runs against the **pre-fix `spec/<N>` state** — the branch state BEFORE the fix work pushed (that state IS the same buggy code as `main`). The rule: **a baseline leg runs through `dev-env.ps1 -Action Up -Spec <N>`; you NEVER check out `main` for a baseline and NEVER hand-roll a detached spawn** (no ad-hoc `.mjs`/`.ps1`/`.js` scratch script that starts `pnpm dev:tauri` — `.opencode/tmp/<issue>/` is for DATA, not for re-inventing infrastructure). When the fix commits already sit on the branch and a pre-fix measurement is still required, serve the pre-fix ancestor commit through the sanctioned tool: `dev-env.ps1 -Action Up -Spec <N> -At <pre-fix-sha>` — the tool materializes ONLY the pre-fix product code (`apps/`) into the current `spec/<N>` serving tree and cold-starts it (tooling/`opencode.json` stay at the tip, so the sandbox and tool surface are unchanged); it is fail-closed (root must be on `spec/<N>`; the commit must be reachable from the `origin/spec/<N>` tip — main and foreign commits are refused). After the baseline leg, the next standard `Up` (no `-At`) restores the tip product code for the AFTER legs. **If a genuine cross-branch measurement (code NOT reachable from the spec branch tip) is ever required, that is a TOOLING REQUEST to the Orchestrator (a new script/param), not an ad-hoc agent script** — report the exact gap (command + why denied + what the provisioned tool lacks) and block/escalate instead of writing a scratch runner that re-implements a sanctioned tool's internals (G-110).

> **Screenshot analysis is vision-native — no image-decoding scripts.** Every agent role is vision-capable: read a screenshot directly (the Read tool) to judge what it shows. Do NOT hand-roll PNG decode/measure/composite scripts (`*.mjs`/`*.js`/`*.ps1` under `.opencode/tmp/<issue>/`) — the image-analysis scratch scripts seen in early specs are obsolete. For exact pixel geometry, use measured rendered values (DOM `getBoundingClientRect`/`offsetWidth`), not pixel sampling (G-154).

> **Worktree prerequisites (Tester + Developer).** A `git worktree` is a full checkout but has **no `node_modules`** — run `pnpm install` in it before `dev-env Up`, or `tauri dev` fails with "node_modules missing". Also ensure `spec/<N>` is synced with `main`'s pipeline config (`git fetch origin main && git merge origin/main` + push) before dispatching the tester — the tester's sandbox permissions come from the working tree's `opencode.json`, and a stale spec branch silently re-blocks it.
>
> **Served-checkout dependencies after a dependency change.** The repo-root checkout's `node_modules` is NOT refreshed by a branch switch. When the spec adds a UI dependency (manifest + lockfile), run `pnpm install --frozen-lockfile` at the workspace root BEFORE the live round — otherwise the first open fails with a Vite "Failed to resolve import" overlay that reads as a product crash (#3070 round 2 lost a cycle to this). The tester owns this pre-flight; the SI should name it in the dispatch brief.
>
> **No window-focus lever on bridge plugin 0.12.** `tauri_manage_window action="focus"` requires plugin 0.13 and `window.setFocus()` is capability-denied, so once the main window loses OS focus a hotkey/reply leg cannot be re-focused. Use a host that receives focus on open — the app's OWN window (`app-<id>`) — for focused-host legs, and disclose the substitution.
>
> **Sanctioned Rust test runner — verify, then fall back and DISCLOSE (G-282).** CI's Rust gate runs `cargo nextest run --locked` (`.github/workflows/validate.yml`). Verify the runner before a Rust leg: `cargo nextest --version`. If `cargo-nextest` is ABSENT in this environment (it is, as of #3080), run the equivalent `cargo test --locked` — or `cargo test --lib --locked` for the library leg — and **DISCLOSE the substitution against the CI command in the verdict**; never claim a `nextest` run. CI remains the authority for nextest; the local substitute is a runner swap, not a weaker gate. Do NOT `cargo install` host tools ad-hoc.
>
> **`cargo test --locked` while the env is up — use the committed wrapper, and reach for its `-TargetDir` escape hatch when the live app holds the artefacts.** The running `fredo.exe` keeps `target\debug\ggml-base.dll` mapped, so a cargo leg that must rewrite that artefact dies with **`os error 32` (the file is in use)** — an artefact lock, not a build error, and one that reads as a product defect to anyone meeting it first.
>
> The wrapper's **default** target dir is the SHARED directory plain `cargo` resolves — `apps/tauri/src-tauri/target`, from the repo-root `.cargo/config.toml` `[build] target-dir` (a git worktree's default walks up to the same config and resolves the same absolute path). That is the ONE directory every build converges on, so cargo's own artifact lock spans a plain run and a wrapper run and the `llama-cpp-sys-4` engine build cache is paid once. Run the Rust leg through the committed wrapper:
>
> ```
> powershell -File .opencode/scripts/cargo-isolated.ps1 -Verb check
> powershell -File .opencode/scripts/cargo-isolated.ps1 -Verb clippy -ExtraArgs '--,-D,warnings'
> powershell -File .opencode/scripts/cargo-isolated.ps1 -Verb nextest
> powershell -File .opencode/scripts/cargo-isolated.ps1 -Verb test -ExtraArgs '--lib,--,--test-threads=1'
> ```
>
> `-ExtraArgs` is **comma-separated in one argument** (`powershell -File` transports it as a single string — the same trap the `-EnvVar` note below describes), so `'--,-D,warnings'` is the clippy form.
> **While a live dev instance holds the artefacts and the leg hits `os error 32`**, pass an EXPLICIT ABSOLUTE **`-TargetDir <absolute path outside the worktree>`** — the escape hatch selecting a directory the running app does not hold. The documented escape-hatch path is **`.opencode/state/cargo-target`** (`-TargetDir C:\Code\fredo\.opencode\state\cargo-target`); it is now explicit-only and stays one of the two roots the GC and disk guards cover. Do **not** invent `-TargetDir .opencode/tmp/<N>/buildtgt` per issue: a per-issue dir re-pays the ~30 min `llama-cpp-sys-4` engine build cache on every round (keyed on a hash of `OUT_DIR`; see `.cargo/config.toml`). Use `-TargetDir` only for a genuinely parallel leg or that live-instance lock; two concurrent runs on the shared dir serialise on cargo's artifact lock (`Blocking waiting for file lock on artifact directory`) — that is a wait, not a failure.
>
> The receipt names the tree the leg ran in: `CARGO_VERB=` / `TARGET_DIR=` / `TARGET_DIR_SOURCE=<config|fallback|argument>` / `TARGET_DIR_SHARED=<TRUE|FALSE>` / `CARGO_ARGV=` / `EXITCODE=<cargo's own code>`. `TARGET_DIR_SHARED=FALSE` names a non-shared `-TargetDir` rather than hiding it (the build still proceeds). **`-CheckTargetDir` runs no build**: it compares the wrapper's resolved default against cargo's OWN resolved `target_directory` and prints `TARGET_DIR_WRAPPER=` / `TARGET_DIR_CARGO=` / `TARGET_DIR_CHECK=<PASS|MISMATCH>` — exit **`0`** on agreement, **`4`** on a mismatch (printing `TARGET_DIR_MISMATCH wrapper=<w> cargo=<c>` naming both dirs). Run `powershell -File .opencode/scripts/cargo-isolated.ps1 -CheckTargetDir` to prove the two resolution paths agree.
>
> The wrapper is not a command runner: `-Verb` is a closed set (`check`/`clippy`/`test`/`nextest`/`build`) and `--config`/`-Z`/`--runner` are refused. **Do not write a scratch `run-cargo-*.ps1` under `.opencode/tmp/<issue>/`** (G-110) — if the wrapper lacks what a row needs, report the exact gap.

> **Fredo plugin prerequisite (live opencode runs).** Live opencode sessions are launched through Fredo's Terminal feature, which requires the Fredo OpenCode plugin at `~\.config\opencode\plugins\fredo.js`. **The tester must NOT install it by copying files outside the repo** (the tester sandbox only allows `Copy-Item * .opencode/*`). Install the plugin through the app's native path: the `install_plugin` Tauri command via the MCP bridge (`features/setup/commands.rs` writes `~/.config/opencode/plugins/fredo.js`). Build it first with `bun build src/index.ts --outdir dist --target bun` in `apps/opencode-plugin`. Verify with `Test-Path ~\.config\opencode\plugins\fredo.js` (allowed). Without the plugin, live opencode sessions emit no telemetry and the tester cannot verify spans/events. The tester never invokes the `opencode` binary from a shell — Terminal launches opencode itself. **`Test-Path` proves presence, NOT currency** (G-047): a plugin fix merged to the spec branch is invisible to live runs until the plugin is REBUILT from the spec branch tip and re-installed through the native path — the installed file can silently lag the branch (observed #2745 rounds 2-6: installed file lacked the R-3 fix symbol, so live runs produced NULL child attrs / zero telemetry despite a clean environment). After a plugin-source change, rebuild from the branch tip, re-install via `install_plugin`, and verify the installed file carries the fix's defining symbol before the live run.

> **Terminal-vs-shell: a live telemetry turn is driven through Fredo's Terminal, and the env-mode default DROPS spans (G-345 / G-452).** A live-policy round's `telemetry_spans` receipt must come from a turn driven **through Fredo's Terminal feature** (`spawn_terminal_session{cli:"opencode"}` → `write_pty_input` → `get_pty_buffer`) — **never** a shell `opencode`. The reason is a product-code precedence, not a convention: the Terminal launch path's `child_env()` pins the OTLP endpoint **only on the ISOLATION path** (`apps/tauri/src-tauri/src/applications/terminal/commands.rs`), and `isolation_required()` (`infrastructure/env.rs`) decides that path from the flag first, then by comparing the ambient `OPENCODE_OTLP_ENDPOINT` against the instance's OWN `ingest_grpc_port`. Env mode **injects its own endpoint** into the app (`OPENCODE_OTLP_ENDPOINT=http://localhost:<own port>`), so the ambient equals the own port → `isolation_required()` reads **FALSE** → the Terminal child launches **without `--standalone`**, connects to the machine-global shared `opencode serve --service`, and that long-lived service's plugin emits to its own stale endpoint — so the turn's spans are **silently DROPPED** and `telemetry_spans` stays empty while the log table fills (the observed `0 spans / many logs` split).
>
> **The working recipe — force the isolation lever on the `Up`:** `-EnvVar "FREDO_REQUIRE_ENV_ISOLATION=1"` (or `dev-env.ps1 -RequireIsolation`). `FREDO_REQUIRE_ENV_ISOLATION` is a product constant read by `isolation_required` (`infrastructure/env.rs:237`); with it set, the Terminal child gets `--standalone` **and** `child_env()` pins `OPENCODE_OTLP_ENDPOINT=:<own grpc port>`, `OPENCODE_ENABLE_TELEMETRY=1`, `OPENCODE_OTLP_PROTOCOL=grpc` — the env's OWN receiver. Verify the child's command line carries `--standalone` before trusting a span count. Receiver+store correctness is proven independently (the committed `inject-otlp-fixture` gRPC export to `ports.otlpGrpc` → `grpc-status 0` + a persisted row) — that is a diagnostic, not AC evidence. Before a live round, compare the endpoint the session actually uses against the env's `ports.otlpGrpc` (from the manifest); if they differ, do NOT burn the round. The durable fix (env mode authoritative over the default path) is an SI follow-up, not a tester's job.

> **Child-window evidence — use the committed a11y reader, not a scratch probe.** `tauri_webview_*` cannot reach an `installed-*` / `app-*` child window (`Request timeout after 2000ms` against a healthy child — that is the boundary working, not a wedge). The sanctioned child instrument is a **native accessibility read**, committed once as:
>
> ```
> powershell -File .opencode/scripts/window-a11y.ps1 -List
> powershell -File .opencode/scripts/window-a11y.ps1 -TitleLike "QA3146" -NamesOnly
> powershell -File .opencode/scripts/window-a11y.ps1 -ProcessId 25580 -MaxNodes 800
> ```
>
> Output is TAB-separated per node — `depth<TAB>controlType<TAB>name<TAB>bounds<TAB>offscreen` — framed by `WINDOWS=<n>`, `MATCHED=<n>`, `NODES=<n> TRUNCATED=<n>`. `-NamesOnly` drops the bounds field. It is **read-only**: no click, no keystroke, no focus change, no scroll, and the harness pins the absence of every input-driving API in the file. Do **not** write a `probe-uia*.ps1` / `probe-band-*.ps1` / `capture-*.ps1` under `.opencode/tmp/<issue>/` (G-110) — that read is what this script is.
>
> Two things to get right when reading its output:
> - **`-TitleLike` is a SUBSTRING match.** `-TitleLike "Dev"` matches a window titled `Development`, and that is the match, not evidence of a second vocabulary. When a claim is about a whole word, a capitalisation or a **position** (`the marker LEADS`), assert it on the exact node name in the caller — never on the filter having matched.
> - **`MATCHED=0` is an observation, not an error** (the window is absent — e.g. a launcher section that hides a disabled app). `TRUNCATED=1` means the depth/node budget stopped the walk; raise `-MaxNodes`/`-MaxDepth` before concluding a node is missing.
>
> The **title bar** is the one carrier an app cannot tamper with; read it through `-List` (which uses `GetWindowTextW`, so UTF-8 titles are not mangled) rather than through the DOM.

> **G-084 — NEVER Grep the installed plugin path.** Do NOT use the Grep tool (or any interactive search tool) against `~\.config\opencode\plugins\fredo.js` — the `~` home-dir path is not usable by the Grep tool in this sandbox on Windows; the call stalls and the agent waits indefinitely (observed #2770 rounds 3-4: two tester rounds lost). Verify currency with these sandbox-safe PowerShell methods instead:
> 1. **Hash comparison (proves byte-equality → currency):** `Get-FileHash ~\.config\opencode\plugins\fredo.js` vs `Get-FileHash apps\opencode-plugin\dist\index.js`. Equal SHA256 hashes prove the installed plugin is byte-identical to the built bundle — no further symbol check is needed.
> 2. **`Select-String -LiteralPath` with BUNDLE-FORM anchors:** if hashes differ, check the fix's symbol via `Select-String -LiteralPath "$env:USERPROFILE\.config\opencode\plugins\fredo.js" -Pattern '<anchor>'`. Anchors MUST be in **bundle form** — bundling may flatten source expressions (e.g. source `pending.startMs <= time.created` → bundle `startMs <= createdAt`), so derive the anchor from the built `apps/opencode-plugin/dist/index.js` (grep THAT file, not the source), never from `src/*.ts`.

### Runtime-created webviews (the companion overlay) — evidence without the JS channel

A webview the app creates at RUNTIME (e.g. the companion overlay, `companion-overlay`, built by
`infrastructure/companion_overlay.rs`) is **not reachable through the MCP JS channel**. This is a
boundary fact, not a wedge (measured live across two rounds of #3383):

- `tauri_webview_execute_js` / `dom_snapshot` / `read_logs(source="console")` against the overlay
  **time out** (`Request timeout after 2000ms`) even while the window reads `visible:true`, and an
  injected script never runs (a `localStorage` side-effect written from the overlay is absent when
  read from `main`, same origin). The app's OWN bundle in the overlay DOES run (it reports
  `companion_overlay_ready`, the host logs `surface reported`).
- **Why `tauri_webview_screenshot(windowId="companion-overlay")` fails too:** the tool calls the
  native command, but only AFTER its client-side `ensureReady()` gate runs `execute_js`
  (`registerScript` + `waitForResolveRefHelper`) in the target window — which is exactly what times
  out. The native capture path itself is fine; the client gate is the blocker.

**The committed evidence instrument.** `.opencode/tests/companion-overlay/fixtures/overlay-evidence.ps1`
speaks the bridge WebSocket directly and sends ONE fixed command, `capture_native_screenshot`
(`{format, quality, maxWidth, windowLabel}`), whose handler resolves `windowLabel` to a
`WebviewWindow` and calls the plugin's **native** viewport capture (Windows: WebView2
`CapturePreview`) — no JS, no `eval`. It therefore captures a webview whose JS channel is wedged, and
it never touches the desktop foreground (a shell screen capture does, so the overlay correctly hides).
It also carries real Win32 `SendInput` (click + keyboard) so a turn can be driven, and it is committed
under `.opencode/tests/` so the Tester's existing `powershell -File .opencode/tests/*` allow covers it
(no new grant).

```
# Native capture of the overlay's OWN viewport, from the app process (no focus steal)
powershell -File .opencode/tests/companion-overlay/fixtures/overlay-evidence.ps1 `
    -Action Capture -WindowLabel companion-overlay -OutPath .opencode/tmp/<issue>/e2e/overlay-composer.png

# Drive a turn in ONE process (PREFERRED: no new shell can re-steal the foreground
# between the click and the keystrokes) - click composer, wait, locate the child HWND,
# READ the keyboard focus of its input queue (never force it), REFUSE unless that focus
# is inside the target webview, type, READ THE RECEIVING SIDE, then submit:
powershell -File .opencode/tests/companion-overlay/fixtures/overlay-evidence.ps1 `
    -Action Turn -X 640 -Y 520 -Text "a1b2c3"

# THE NON-VACUITY CONTROL ARM: the SAME command plus -WithholdDelivery withholds ONLY
# the typing events (the click, the foreground wait and the focus READ still run - the
# route never forces the focus), so the turn MUST report
# RESULT=FAILED_DRIVE / REASON=delivered-text-not-observed and
# exit 3. A PASS here is a defect of the instrument, never evidence of delivery.
powershell -File .opencode/tests/companion-overlay/fixtures/overlay-evidence.ps1 `
    -Action Turn -X 640 -Y 520 -Text "a1b2c3" -WithholdDelivery

# THE FAIL-CLOSED LEVER: -FocusWaitMs 0 makes Wait-Foreground return `none` before it
# reads, so the receipt shows FOREGROUND_AFTER_CLICK=none and the delivery gate REFUSES
# (REASON=foreground-not-target, exit 2) before any typing event exists. It is the
# induction lever for the refusal row, and it proves the gate is reachable, not decorative:
powershell -File .opencode/tests/companion-overlay/fixtures/overlay-evidence.ps1 `
    -Action Turn -X 640 -Y 520 -Text "a1b2c3" -FocusWaitMs 0

# Paired typing-mode control: if Unicode keystrokes do not reach the textarea but the
# composer holds focus, re-run with -Mode Vk (plain virtual-key events). This separates
# "wrong focused element" from "WebView2 drops Unicode". Vk mode REFUSES punctuation,
# so the nonce stays ALNUM (letters/digits) - a hyphenated nonce turns this leg into an
# exit-2 usage refusal instead of a delivery reading.
powershell -File .opencode/tests/companion-overlay/fixtures/overlay-evidence.ps1 `
    -Action Turn -X 640 -Y 520 -Text "a1b2c3" -Mode Vk

# Let a late-populating composer catch up: -ReadbackTimeoutMs (default 2000) bounds the
# receiving-side read. It must stay inside the overlay's ~60 s auto-hide, as must
# -FocusWaitMs (default 1500).
powershell -File .opencode/tests/companion-overlay/fixtures/overlay-evidence.ps1 `
    -Action Turn -X 640 -Y 520 -Text "a1b2c3" -ReadbackTimeoutMs 3000

# The same steps as separate invocations (each hides its own console; use only if
# you need to inspect an intermediate state):
powershell -File .opencode/tests/companion-overlay/fixtures/overlay-evidence.ps1 -Action Click -X 640 -Y 520
powershell -File .opencode/tests/companion-overlay/fixtures/overlay-evidence.ps1 -Action Type -Text "hello from the overlay"
powershell -File .opencode/tests/companion-overlay/fixtures/overlay-evidence.ps1 -Action Key -Key Enter

# OS READ-BACK: send one known key and print the vkCode the OS assigned to it (the
# check that distinguishes "the events were delivered" from "the keys had CONTENT").
powershell -File .opencode/tests/companion-overlay/fixtures/overlay-evidence.ps1 -Action ProbeKey -Key Tab

# Hermetic self-test (format / refusal / input plan BOTH modes / console-hide / native INPUT
# ABI / ASCII)
powershell -File .opencode/tests/companion-overlay/fixtures/overlay-evidence.ps1 -SelfTest
```

> **The INPUT struct is emitted from the POINTER WIDTH, and the ABI is asserted (#3295).**
> The native `INPUT` union holds a `ULONG_PTR`, so it starts at offset **8 on x64** and 4 on
> x86. For two rounds this fixture hardcoded 4, which shifted every `KEYBDINPUT`/
> `MOUSEINPUT` field and made the OS read `dwFlags` as `wVk`: `-Action Key -Key Tab`
> returned a clean `RESULT=OK`/`EVENTS_SENT=2` receipt while the app got
> `key:"Unidentified"`, `code:""`, `keyCode:2`, no `focusin` and no `activeElement` move
> (Unicode-mode typing read 4/6 the same way), and NOTHING was typed. `sizeof(INPUT)` still
> rounds to the native 40 because the struct's 8-byte alignment pads the shifted layout, so
> `cbSize` and the event count were never the tell. Two consequences for reading a receipt:
> - `-SelfTest` control 9 asserts the **marshalled offsets and size** (not the event plan),
>   so a layout regression reddens the instrument instead of silently delivering anonymous
>   keys; every input action also refuses a non-native layout before sending.
> - `EVENTS_SENT=<n>` alone is **not** delivery of content. `-Action ProbeKey -Key Tab`
>   prints `PROBE_READBACK_<n>=[kind=down vk=9 scan=… flags=0x10]` and
>   `PROBE_VERDICT=MATCH` (exit 0) from a low-level keyboard hook that records the injected
>   events and consumes them (so probing never types into the focused window). `ANONYMOUS`
>   (exit 2, `REASON=readback-mismatch`) is the failure itself. It reads the virtual-key
>   channel; Unicode-mode characters are expected as `VK_PACKET` (`wVk 0`).

- **Port:** `-Port` defaults to `9223`; for an isolated env pass `-Manifest <env-root>/manifest.json`
  (the script reads `ports.mcp`) or the explicit `-Port`.
- **Typing mode:** `-Mode Unicode` (default, `KEYEVENTF_UNICODE`) or `-Mode Vk` (plain virtual-key
  events for ASCII letters/digits/space, Shift wraps uppercase; punctuation is REFUSED in Vk mode).
  The receipt prints `TYPING_MODE=` so the two runs are distinguishable.
- **Receipt block (`Capture`):** `KEY=value` lines — `ACTION=`, `WS_URL=`, `WINDOW_LABEL=`,
  `RESPONSE_WINDOW=`, `IMAGE_BYTES=`, `IMAGE_PATH=`, then `RESULT=OK`. A refusal prints `REASON=` /
  `RESULT=REFUSED` (plus `STATE=` when the refusal names one). **The typed turn's receipt is a different,
  larger block — its full key set is the table below.**
- **Exit codes:** `0` OK; `1` usage/binder error; `2` refused (bad arg / bridge unreachable /
  `success=false` / undecodable data URL / self-test reddened); `3` failed drive — SendInput inserted
  fewer events than planned, the cursor could not be placed, **or the input was sent but the delivered
  text was not observed in the receiving side** (the exit-3 section below names all of it).
- **Focus / console:** the CAPTURE does not steal focus. The OS INPUT deliberately activates the
  overlay when you click it — that is the interactivity, and the overlay's own focus is excluded from
  the covering test. **Every invocation is a new shell, and its console takes the OS foreground**, so
  `Click`/`Type`/`Key` HIDE this process's console first (`GetConsoleWindow` + `ShowWindow(SW_HIDE)`)
  and then wait a bounded moment (`-FocusWaitMs`, default 1500) for a NON-CONSOLE foreground window
  before sending. The receipt shows `CONSOLE_HIDDEN=…`, `CONSOLE_VISIBLE_AFTER=…`,
  `FOREGROUND_AFTER_CLICK=<hwnd> title=[…]` (or `FOREGROUND_AFTER_CLICK=none`) and `TYPED_EVENTS=<n>`
  — pair the foreground line with the app's `composer-focus` edge to confirm the keys went to the
  overlay, not the console. `-KeepConsole` disables the hide (debugging), `-DetachConsole` also calls
  `FreeConsole`, `-ForegroundTitleMatch "Fredo"` narrows the wait. **A hidden console that still does
  not hand the foreground to the app is a NAMED gap**: the receipt reads `FOREGROUND_AFTER_CLICK=none`
  and the turn does not land — report that, do not treat `EVENTS_SENT` alone as success. The
  target-activation foreground lock is unchanged (see `window-control.ps1`).

#### The typed-turn receipt (`-Action Turn`) — the route proves its own premise

`Turn` is the PREFERRED input route: ONE process hides the console once, clicks the composer point,
waits for the foreground, locates the child HWND, **READS** the keyboard focus of that child's owning
input queue (it never moves it), **fails closed before building the typing plan** unless the focus is
inside the target webview, types, **reads the delivered text back from the receiving side**, and only
then presses submit. Its receipt is the key set below, in the order the happy path emits it (values
that carry text are sanitised of CR/LF/tab at the emitting site, so an observed newline can never
forge a second `KEY=value` line):

| # | Key | Reading |
|---|---|---|
| 1 | `ACTION=Turn` | first line of the block |
| 2 | `CONSOLE_HIDDEN=<true\|false> reason=… handle=0x…` (or `skipped (keep-console)`) | the console hide, once for the whole turn |
| 3 | `CONSOLE_VISIBLE_AFTER=<true\|false>` | re-read of the hidden console (only when it was hidden) |
| 4 | `CURSOR_SAVED=<x>,<y>` | the cursor before the click (line ABSENT when unreadable) |
| 5 | `CURSOR_AT=<x>,<y>` | the point the cursor actually reached |
| 6 | `CLICK_SENT=<x>,<y>` | the click that opened/focused the composer |
| 7 | `CLICK_EVENTS_SENT=<n>` | how many of the click's 2 events the OS took |
| 8 | `FOREGROUND_AFTER_CLICK=0x<hex> title=[…]` or `none` | which NON-CONSOLE window took the foreground. `none` is what the delivery gate REFUSES on (`REASON=foreground-not-target`), so it is never silently "the keys landed somewhere" |
| 9 | `TOP_HWND=0x<hex>` or `none` | the overlay's top-level window — `GetAncestor(WindowFromPoint(X,Y), GA_ROOT)` |
| 10 | `CHILD_HWND=0x<hex>` or `none` | the child HWND the route TARGETED (`none` when the point is not over a child) |
| 11 | `CHILD_HWND_CLASS=<class>` or `none` | **DATA, never an expectation** (see below) |
| 12 | `FOCUS_THREAD_ID=<n>` | **DATA** — the DECIMAL thread id that owns the focus target (`GetWindowThreadProcessId`'s RETURN value), i.e. the input queue every focus read below was taken on |
| 13 | `FOCUS_OWNER_PID=<n>` | **DATA** — that thread's process id (the same call's `out` parameter). The pair is what makes "read on the product's own queue" a reading, not a claim |
| 14 | `KEYBOARD_FOCUS_BEFORE=0x<hex>` or `none` or `unreadable` | the `hwndFocus` of the **owning thread of the focus target** (the child when the point resolves to one, else the top-level), read via `GetGUIThreadInfo` immediately after the foreground wait. Three states: `0x…` = the read ran and a window has focus; `none` = the read ran and no window of that thread has focus; `unreadable` = the read ITSELF failed (distinct from `none`) |
| 15 | `FOCUS_ATTACH=skipped` | the documented LITERAL: this route attempts **no focus force**, so there is no input-queue attach to report (`false`/`none` would read as a step that ran and failed) |
| 16 | `SETFOCUS_RESULT=skipped` | the same literal for the same reason: no focus-setter call is made, so there is no previously-focused handle to report |
| 17 | `FOCUS_SET=skipped` | the same literal. It is **no longer a verdict**: "did the step take" cannot be read from a step the route does not take |
| 18 | `KEYBOARD_FOCUS_AFTER=0x<hex>` or `none` or `unreadable` | the **GATING read**: the same queue read taken by the bounded, read-only wait (`-FocusWaitMs`; no input, no focus mutation), in the same three states |
| 19 | `FOCUS_TREE_ROOT=0x<hex>` or `none` | `GetAncestor(<the focused HWND>, GA_ROOT)` — the root of the **focused** window's own tree, so another window's widget shows up as a root that is not `TOP_HWND`. `none` when the read is `none` or `unreadable` |
| 20 | `KEYBOARD_FOCUS_IS_CHILD=true\|false` | the **RAW identity**, meaning unchanged: does the focused HWND equal `CHILD_HWND`. On this build it is `false` in the ordinary case — the queue focus is the child's PARENT (see the tree test below) |
| 21 | `KEYBOARD_FOCUS_ON_TARGET=true\|false` | the **TREE STATE** the delivery gate judges: `true` only when the focused HWND is the child or an ancestor of it **strictly below `TOP_HWND`**, with `FOCUS_TREE_ROOT` equal to `TOP_HWND`. `off-target` and `unreadable` both print `false`, and the gate's `REASON=` names which |
| 22 | `TYPING_MODE=Unicode\|Vk` | which event family was used |
| 23 | `TEXT_LENGTH=<n>` | the `-Text` length |
| 24 | `TYPED_EVENTS=<n>` | events the OS took (`0` on the control arm) |
| 25 | `EXPECTED_EVENTS=<n>` | events this arm is **CONTRACTED** to emit: `0` on the control arm, the plan length otherwise (so `TYPED_EVENTS == EXPECTED_EVENTS` holds on BOTH arms) |
| 26 | `EXPECTED_TEXT=<sanitised -Text>` | what the receiving-side read must find |
| 27 | `RECEIVING_ELEMENT=Instruction for Fredo` or `absent` | the FIRST descendant `Edit` whose UIA `Name` is the product's own aria-label |
| 28 | `RECEIVING_VALUE_SOURCE=UIA.ValuePattern\|UIA.LegacyIAccessible\|absent` | which GETTER produced the value |
| 29 | `DELIVERED_TEXT=<sanitised observed value>` | what the receiving side actually holds |
| 30 | `DELIVERED_TEXT_LENGTH=<n>` | its length (`0` when nothing was read) |
| 31 | `DELIVERY_MATCH=true\|false` | the judge: byte-equal (`-ceq`) AND both sides non-empty |
| 32 | `WITHHOLD_DELIVERY=true\|false` | which arm this run was |
| 33 | `KEY=<submit key>` / `VK=<code>` / `KEY_EVENTS_SENT=<n>` | the submit — printed **ONLY** when the read observed the delivery |
| 34 | `RESULT=OK` / `RESULT=REFUSED` / `RESULT=FAILED_DRIVE` | the verdict line |
| 35 | `REASON=<code>` | on a refusal / failed drive |
| 36 | `STATE=<sentence>` | a refusal / failed drive that names one |
| 37 | `WIN32_ERROR=<n>` | on a failed cursor placement or send |
| 38 | `GOT_X=[…] GOT_Y=[…]` / `GOT_KEY=[…]` | echo of the offending value on an exit-2 USAGE refusal |

> **Three groups of those keys are READINGS, not expectations — and one of them is the whole point.**
> - **`CHILD_HWND_CLASS` is DATA.** The class the composer point resolves to is recorded verbatim and
>   never judged against a literal: `Chrome_WidgetWin_0`, `Chrome_RenderWidgetHostHWND`, an inner host
>   and `none` are all legal readings. A row that expects one spelling asserts the WebView2 build, not
>   the route.
> - **`FOCUS_THREAD_ID` and `FOCUS_OWNER_PID` are DATA too** — they are never judged, they are what makes
>   "the read was taken on the product's own queue" a reading instead of a claim.
>   **`FOCUS_ATTACH` / `SETFOCUS_RESULT` / `FOCUS_SET` are the literal `skipped`**, and that literal is the
>   contract: this route makes **no focus-mutating call at all**, so printing `false`/`none` would read as
>   a step that ran and failed. They are kept as keys so an older receipt and a newer one can be compared
>   field by field; none of the three is a verdict any more.
> - **`KEYBOARD_FOCUS_IS_CHILD` is the RAW IDENTITY** — did the queue's `hwndFocus` equal `CHILD_HWND` — and
>   **`KEYBOARD_FOCUS_ON_TARGET` is the PREMISE**. The old route *assumed* the keystrokes landed on the
>   focused child and then **forced** the queue to make that true; forcing it is what #3389 round 2
>   measured as destructive (it landed on a **sibling webview's** widget in 4 runs of 5 and the typed text
>   never arrived). So the premise is now a **tree test**, evaluated on a read and never on a write:
>   - ON-TARGET means the focused HWND is the pointed-at child **or an ancestor of it strictly below
>     `TOP_HWND`** (the child and the top-level are both excluded from the ancestry set), **and**
>     `FOCUS_TREE_ROOT` equals `TOP_HWND`. The **ancestry** half rejects a sibling widget inside the same
>     window; the **root** half rejects another window's widget; and **excluding the bare top-level**
>     keeps the #3383 round-8 world (`44 events sent, field empty`) RED instead of passing it.
>   - On this build the queue's focus after a normal click is the child's **immediate parent**
>     (`Chrome_WidgetWin_1`, `KEYBOARD_FOCUS_BEFORE`), **not** the `Chrome_RenderWidgetHostHWND` the point
>     resolves to: Chromium routes keys arriving at that parent into the render host and the DOM, which is
>     exactly why the delivery works with no force. `KEYBOARD_FOCUS_IS_CHILD=false` is therefore the
>     ORDINARY reading and is not a failure — `KEYBOARD_FOCUS_ON_TARGET` is the line to judge.
>   - The read is taken on the **owning thread of the focus target** — focus belongs to the input queue
>     that owns the HWND under the point — never an arbitrary thread. `KEYBOARD_FOCUS_BEFORE`/
>     `KEYBOARD_FOCUS_AFTER` have THREE states, and `unreadable` (the `GetGUIThreadInfo` read itself
>     failed) is NOT `none` (the read ran and no window of that thread had focus). Both non-on-target
>     states are fail-closed: the delivery gate refuses instead of typing.
>
> **Exit 2 — the `Turn` delivery gate (three codes).** Before the typing plan is built, `Turn` refuses
> when the foreground is not the target's (`REASON=foreground-not-target`: `FOREGROUND_AFTER_CLICK=none`,
> or a foreground whose `GA_ROOT` is not `TOP_HWND`), when the focus read itself failed
> (`REASON=focus-unreadable`) or when the focus is not inside the target webview
> (`REASON=focus-not-on-target`, with `KEYBOARD_FOCUS_AFTER`, `CHILD_HWND`, `TOP_HWND` and
> `FOCUS_TREE_ROOT` in its `STATE=`). A refused `Turn` receipt therefore carries **no**
> `TYPED_EVENTS=` / `EXPECTED_TEXT=` / `WITHHOLD_DELIVERY=` / `DELIVERED_TEXT=` / `KEY_EVENTS_SENT=` line:
> it is impossible to type into another window, and exit 2 can never be confused with exit 3's
> "delivered but not observed". `-FocusWaitMs 0` drives this deterministically (see the invocation
> block above). The gate is a `Turn` route property: standalone `Click` / `Type` / `Key` keep typing into
> whatever holds focus, which is what the two-process discriminating control depends on.

#### `-WithholdDelivery` — the control arm must redden

The SAME command plus `-WithholdDelivery` withholds ONLY the typing events: no typing `SendInput` is
issued at all (`TYPED_EVENTS=0`, `EXPECTED_EVENTS=0`), while the click, the foreground wait and the
**focus read** still run (the route never forces the focus, on either arm). Nothing can have been
delivered, so the turn's receipt must read:

```
WITHHOLD_DELIVERY=true
DELIVERED_TEXT=
DELIVERED_TEXT_LENGTH=0
DELIVERY_MATCH=false
REASON=delivered-text-not-observed
RESULT=FAILED_DRIVE
```

and exit `3`. **A control-arm run that ends `RESULT=OK` is a defect of the instrument, never evidence
of delivery** — the instrument's own hermetic self-test control 10 (the judge is false for a
one-byte difference, a case difference, an empty expected and an empty observed) is what keeps
`DELIVERY_MATCH` from being vacuously true. The same control also drives the two decisions the arm
depends on: the arm's expected-event arithmetic (`Get-ExpectedTypingEvents` is `0` with
`-WithholdDelivery` and the plan length without it, so the guard cannot exit before the receipt) and
the failure-reason precedence (the arm's code first, then `receiving-element-absent`, then
`receiving-value-unreadable`, then a plain mismatch). It is refused by name on any action other than
`Turn` (`REASON=withhold-delivery-turn-only`), so it can never be silently ignored. **The delivery gate
runs on this arm too** (it precedes the typing plan), so an arm run whose focus is not on target refuses
with exit 2 and never reaches the exit-3 receipt above — that is the gate working, not the arm failing.

Control 10 additionally carries the **focus-on-target** arm group (child / ancestor → `on-target`;
sibling, another window's widget, the bare top-level, and a failed read → not `on-target`/`unreadable`)
and a **source-absence** arm: the self-test reads its own source and asserts the `Turn` path makes **no**
input-queue-attach and **no** focus-setter call — the token is assembled from parts so the control cannot
count its own fixture, a planted call of each name must make the scan fire and a decoy getter must not.
That is the durable half of read-not-force: the destructive mutation cannot come back without reddening
the instrument. The control count stays **11**.

#### Exit 3 — the meaning is EXTENDED, never renumbered

The exit-code SET stays `{0, 1, 2, 3}`. Exit `3` (`FAILED_DRIVE`) now covers TWO worlds:

- **the input was not DELIVERED** — `REASON=cursor-not-placed`, `click-not-delivered`,
  `type-not-delivered`, `key-not-delivered` (SendInput inserted fewer events than planned, or the
  cursor could not be placed);
- **the input was sent but not OBSERVED in the receiving side** — the receiving-side read is what makes
  "delivered" a reading instead of a claim, and it distinguishes its three failures by `REASON=`:
  - `delivered-text-not-observed` — the read happened and did not find the expected text (this is also
    the `-WithholdDelivery` control arm's code);
  - `receiving-element-absent` — the composer is not open: no `Edit` node named `Instruction for Fredo`
    in the overlay's accessibility tree;
  - `receiving-value-unreadable` — the tree is reachable but the control exposes no value pattern.

**A failed read never presses the submit key**, so a receipt carrying any of those three observation
reasons has NO `KEY=` / `VK=` / `KEY_EVENTS_SENT=` line: the route reads the turn before firing it, and
never fires on input it could not see. An absence is a first-class reading (`REASON=…` with exit 2 or
3), never a `PASS`.

#### Why the product's DOM report cannot be this read

The overlay's own report is not a candidate channel for the typed value, and that is a property of the
report rather than a preference:

- `apps/ui/src/shared/components/companion/FredoCompanion.tsx:249-259` — the report is a rAF-coalesced
  invoke whose dedupe key is `` `${width}x${height}|${present}|${composerOpen}` ``. Typing changes NONE
  of those three inputs, so a typed value produces **no fresh report at all**.
- `apps/ui/src/applications/companion-overlay/overlaySurfaceReport.ts:94-119` — the payload
  (`OverlayRenderedFacts`) carries the reply surface's text LENGTH (`replyTextLength`, `:108`) and the
  focused element's stable name (`activeElement`, `:118`), and **no field carries the composer input's
  VALUE**.

Making the report carry the value would need BOTH a new payload field and a per-keystroke dedupe key —
a product behaviour change this instrument must not require. So the **value** is read from the
product's own rendered document: its UI Automation projection, in the SAME process as the typing, via
`ValuePattern.Value` (else `LegacyIAccessiblePattern.Value`) — a GETTER only, never `SetValue`. The
focused element's **identity** is already readable from the product's report (`activeElement=` on the
host's `rendered=` line, `infrastructure/companion_overlay.rs:237-249`), which is why the route reads
its value from the tree and its identity from the report.

> **NEVER `await` a window-creating command inside `execute_js`.** A command that CREATES a window
> (`open_installed_app_window`, `companion_overlay_show`, `open_app_window`, ...) does its work on the
> native side while the calling webview's JS thread is still inside your awaited promise. The bridge's
> `execute_js` timeout (2 s / 7 s) then fires and the driver reports a TIMEOUT, so a perfectly healthy
> product freeze reads as a driver failure — it cost #3383 a round. Invoke a window-creating command
> from the agent tool (`ipc_execute_command` / the native command) and then POLL for the window
> (`tauri_manage_window action="list"` or `hosting_screen_rect`) instead of awaiting it in `execute_js`.

### Trusted keyboard input into WebView2 (`keyboard-drive.ps1`)

**When to use it.** Any live row that needs **native** keyboard semantics in a webview:
Enter/Space button activation (native default action), Tab / Shift+Tab focus traversal, Escape,
ArrowDown (no-roving check), or keyboard-only text entry (e.g. the Settings keyboard rows Q-5 /
Q-18). `tauri_webview_keyboard` synthesizes **untrusted** DOM key events (`isTrusted=false`): it
delivers `keydown`/`keyup` with `defaultPrevented:false` but runs NO native button default action
(no click on Enter/Space) and NO Tab traversal — it cannot prove the keyboard-only clauses.

**Why not OS SendInput (the localised failed-drive layer, G-527).** The committed Win32 SendInput
route (`overlay-evidence.ps1`) is the companion-overlay instrument. Its standalone `-Action Key`
has no target-window selector and reads NO keyboard focus: it waits only for a non-console
foreground window and then injects keys into whatever holds the OS input focus. On #3470 it
reported `FOREGROUND_AFTER_CLICK=<hwnd> title=[Fredo [spec3470]]` and events sent, yet the main
Settings webview recorded ZERO DOM keydowns: foreground named the MAIN window, but nothing proved
the target WebView2 child HWND held the per-thread keyboard focus (the premise the overlay
`-Action Turn` route reads and gates on). The failed-drive layer is therefore that unverified
focus premise, not SendInput itself.

**The committed instrument.** `.opencode/tests/settings/keyboard-drive.ps1` drives the target
webview's **WebView2 DevTools** input pipeline (`Input.dispatchKeyEvent` keyDown/rawKeyDown/keyUp
with the real `key`/`code`/virtual-key codes, `Input.insertText` for `-Action Type`) over the
shared `.opencode/scripts/fredo-cdp.psm1` client. Chromium runs the native default action and
focus traversal, there is no OS foreground/focus race, no click coordinate, and no JS/eval seam.
It is covered by the Tester's existing `powershell -File .opencode/tests/*` allow (no new grant).

**Prerequisite — the DevTools port must be enabled at app launch.** The app's WebView2 reads
`WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=<port>` from its process
environment at start (default port `9334`; `-CdpPort` overrides it; never one of the app's own
ports). An app already running without it answers nothing on the port and the tool REFUSES
(`REASON=cdp-unreachable`, exit 2) naming the prerequisite. Restart the isolated env with the
variable through the sanctioned dev-env lever (Down then Up, re-specifying the slot — G-328):

```
powershell -File .opencode/scripts/dev-env.ps1 -Action Down -Spec <N> -EnvId <id>
powershell -File .opencode/scripts/dev-env.ps1 -Action Up -Spec <N> -EnvId <id> -EnvSlot <n> -RequireIsolation -EnvVar "WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9334"
```

**Closed key set:** `Enter`, `Space`, `Tab`, `ShiftTab`, `Escape`, `ArrowUp`, `ArrowDown`,
`ArrowLeft`, `ArrowRight`, `Home`, `End`, `PageUp`, `PageDown`, `Backspace`, `Delete` — one token
or a comma-separated sequence (max 32). Unknown/blank tokens are a USAGE refusal (exit 1).

```
# One trusted key press (each is a single invocation; focus state is read by the tester's DOM read)
powershell -File .opencode/tests/settings/keyboard-drive.ps1 -Action Press -Key Enter
powershell -File .opencode/tests/settings/keyboard-drive.ps1 -Action Press -Key Space
powershell -File .opencode/tests/settings/keyboard-drive.ps1 -Action Press -Key Tab
powershell -File .opencode/tests/settings/keyboard-drive.ps1 -Action Press -Key ShiftTab
powershell -File .opencode/tests/settings/keyboard-drive.ps1 -Action Press -Key Escape
powershell -File .opencode/tests/settings/keyboard-drive.ps1 -Action Press -Key ArrowDown

# Sequence in one bounded process (Tab x2 then Shift+Tab; max 32 keys, -SettleMs between keys)
powershell -File .opencode/tests/settings/keyboard-drive.ps1 -Action Press -Key "Tab,Tab,ShiftTab"

# Text entry into the focused editable (Input.insertText; literal -Text, max 256 chars, no CR/LF/TAB)
powershell -File .opencode/tests/settings/keyboard-drive.ps1 -Action Type -Text "zzzz-nothing"

# Select the DevTools page target by title (case-insensitive substring) when several are open
powershell -File .opencode/tests/settings/keyboard-drive.ps1 -Action Press -Key Tab -CdpPort 9334 -TargetTitle "spec3470"

# Hermetic self-test (key plan, sequences, CDP wire shape, target selection, format, guards, no seam, ASCII)
powershell -File .opencode/tests/settings/keyboard-drive.ps1 -SelfTest
```

- **Target selection is fail-closed:** non-blank `page`/`webview` targets only (`about:blank`,
  `devtools://` and service workers are excluded); with zero or multiple matches the tool REFUSES
  (`target-not-found` / `target-ambiguous`) instead of guessing. The result echoes `TARGET_TITLE`
  and `TARGET_URL` so the receipt names the page driven.
- **Result contract:** ONE `key=value` line on stdout —
  `OK=true ACTION=Press KEYS=Enter EVENTS_SENT=2 EVENTS_EXPECTED=2 CDP_PORT=9334 TARGET_TITLE=[...] TARGET_URL=[...]`.
  Refusals / usage / failed drives read `OK=false RESULT=REFUSED|USAGE|FAILED_DRIVE ACTION=... REASON=... STATE=[...]`
  (plus `PREREQUISITE=WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=<port>` on a
  REFUSED line).
- **Exit codes:** `0` OK; `1` USAGE (`usage-key-empty`, `usage-key-unknown`, `usage-key-empty-token`,
  `usage-key-sequence-too-long`, `usage-text-empty`, `usage-text-too-long`,
  `usage-text-control-char`, `usage-port-invalid`, `usage-timeout-invalid`,
  `usage-settle-invalid`); `2` REFUSED (`cdp-unreachable`, `target-not-found`,
  `target-ambiguous`, `connect-failed`, `cdp-module-missing`, or `-SelfTest` failure); `3`
  FAILED_DRIVE (`key-dispatch-failed`, `text-insert-failed` — the DevTools command answered with
  an error, so the input was not delivered).
- **Bounds:** `-TimeoutMs` 100..60000 (default 5000), `-SettleMs` 0..1000 between sequence keys
  (default 40), `-Text` max 256 characters.
- **Failure modes / remedies:** `cdp-unreachable` → the app was launched without
  `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS`; restart the env with the `-EnvVar` above.
  `target-not-found` → a blank/booting webview (`about:blank` is excluded — wait for first paint)
  or a wrong `-TargetTitle`. `target-ambiguous` → pass a narrower `-TargetTitle` (e.g. the env
  title substring). `key-dispatch-failed` → the DevTools target closed or the command errored;
  re-read the DOM and retry. The instrument never mutates OS focus and never falls back to
  synthetic trusted=false events — a missing precondition is a REFUSAL, never a silent no-op.

### Typical agent workflow

```
# Start (or confirm running)
powershell -File .opencode/scripts/dev-env.ps1 -Action Up

# Connect MCP bridge
tauri_driver_session start

# ... run tests ...

# If webview freezes
powershell -File .opencode/scripts/dev-env.ps1 -Action Restart
tauri_driver_session start

# Check logs if something's wrong
powershell -File .opencode/scripts/dev-env.ps1 -Action Logs

# Intra-run reuse: leave the dev instance RUNNING for the next round's agent
# (rework/audit reuses the boot) — stop only YOUR driver session, do NOT Down it.
tauri_driver_session stop

# Run complete (the `cleanup` phase — success OR canceled): STOP + CLEAN the
# isolated env so completed specs do not accumulate envs/watchers holding ports
# (G-401). Resolve the env id from the lease, then Clean (see Cleanup below):
#   .opencode/state/env-leases/<N>.json  ->  envId
#   powershell -File .opencode/scripts/dev-env.ps1 -Action Clean -EnvId <id> -Spec <N>
```

## Connecting to the App

After `Up` reports ready:

```
tauri_driver_session start
```

Default window is "main". Use `tauri_manage_window(action="list")` to verify windows.

> **Terminal multi-session.** Terminal is a separate native window (label `terminal`) rendering a Ghostty canvas. PTY I/O is **session-scoped**: read a session's buffer with `get_pty_buffer{sessionId}`, write input with `write_pty_input{sessionId,data}`, resize with `resize_pty{sessionId,rows,cols}`, and close one session with `close_terminal_session{sessionId}`. Enumerate the live sessions (each carrying its `sessionId` + status) with `list_terminal_sessions`. `open_terminal_window` opens the window only — a session is created by `spawn_terminal_session{cli,workDir}` (or the in-window "Add session" flow), so any checklist that needs a live session must spawn one explicitly. Session events are `terminal-output{sessionId,data}` / `terminal-exited{sessionId}`.

## Diagnostics

### Process logs (startup, Vite, Cargo build)

```
powershell -File .opencode/scripts/dev-env.ps1 -Action Logs
```

> **`-Action Logs` can print a STALE log** from a prior run (#3070 round 3). When its timestamps do not match the current boot, read the env's own log directly: `<env-root>/logs/dev-env-stdout.log`.

### Blank webview that is still BOOTING (not a wedge) — G-386 class

A fresh isolated boot can take **3–5 minutes** before first paint: `tauri_manage_window action="list"` reports the window URL as `about:blank`, a DOM snapshot shows a root element with no children, and every `tauri_webview_execute_js` returns `Request timeout after 2000ms`. This is a BOOTING webview, not a dead one — `Down`/`Up`, `Clean`, driver-session restarts and `msedgewebview2` kills do NOT shorten it; **waiting it out does**, after which every webview tool works (#3070 round 4 spent five boot cycles learning this). Budget the wait and disclose it as an environment caveat; only after the app has painted is a timeout a genuine wedge (see G-046 below).

### MCP bridge wedge — the "everything live is dead" signature (G-046)

When ALL live-AC evidence fails at once (Mission Monitor won't mount, Terminal stalls at "Starting OpenCode…", `install_plugin` times out) while static checks pass and the frontend console is clean, check the logs for the wedged MCP bridge:

```
[ MCP ][ WS_SERVER ][ERROR] WebSocket connection error: Handshake not finished
```

A wedged WS server blocks every MCP-command path (including `install_plugin` and Terminal) and survives a store reset or `-Action Restart`. Recovery is a **full Down → Up** (`dev-env.ps1 -Action Down` kills the process tree holding :9223/:5174, then `-Action Up`); verify the clean handshake log line (`[MCP][WS_SERVER][INFO] WebSocket server listening on: 127.0.0.1:9223`) before re-dispatching the tester. Never loop a round back to implementation on this signature alone — it is an environment wedge, not a spec defect (observed #2745 rounds 2-4). **Blank-window variant (`about:blank`) + orphaned OS sockets (observed #2977):** after repeated dev-env cycles the main window can stick at `about:blank` with the MCP bridge unresponsive, and a dead PID can hold OS-level LISTENING sockets on :9223/:4318 that `Down`/`process-hygiene` cannot reclaim. A subsequent `-Action Up -Spec <N>` recovers it — `Up` clears the WebView2 caches (`EBWebView/Default/{Cache,Code Cache,GPUCache}`) and kills the stale instance before launching. When :9223 stays bound the bridge auto-scans to the next free port (e.g. :9228/:9229); the driver must attach to the scanned port. The orphaned :4318 socket can leave the OTLP HTTP receiver unbound (`os error 10048`) while gRPC :4317 works — disclose it, do not report it as a product defect.

**Recurring-wedge completion strategy (G-338).** When the wedge RECURS across a round and blocks the rows driven LAST (observed #3007: the error/transient stub-lever rows stayed UNVERIFIED while the early heavy legs passed), do NOT re-issue the identical brief. Change the evidence STRATEGY: bring up a fresh clean env slot, clear process orphans (`dev-env.ps1 -Action Hygiene -Spec <N> -Kill`), run the G-067 driver `stop`/`start` ladder between native-window interactions, and drive the fragile error/transient rows FIRST — before the heavy open/autoplay/close legs. The reordered resume is how the outstanding rows get completed.

### MCP driver-session staleness — the `resolveRef is not a function` signature (G-067)

Distinct from the G-046 wedge: the app is HEALTHY, but every **ref-based** tool (`webview_find_element`, `webview_interact`, `webview_get_pointed_element`) fails with `window.__MCP__.resolveRef is not a function` or `Cannot read properties of undefined (reading 'resolveRef')`, while `webview_execute_js` and `webview_screenshot` still work.

Root cause: the MCP server injects the `window.__MCP__` helper namespace into the webview **once per driver session, at session init**. A Vite HMR reload or app restart wipes the namespace and it is **never re-injected** on the surviving/reconnecting session. Observed #2758 rounds 6-16.

**Preflight before ANY ref-based driving** (cheap one-liner):

```
tauri_webview_execute_js: (() => JSON.stringify({ mcp: !!window.__MCP__, ref: !!(window.__MCP__ && typeof window.__MCP__.resolveRef === 'function') }))
```

Remediation ladder when `ref` is false:
1. **Stop + start the driver session** (`driver_session` stop → start) — a fresh session re-injects the namespace. This fixes it in seconds if the app itself is settled (verified 2026-08-26).
2. If the app was JUST started, wait for it to finish loading first (a blank/white webview means Vite is still bootstrapping — injecting into it gets wiped by the pending reload), then do step 1.
3. Still failing after a fresh session → escalate to the full Down → Up (G-046 path above), wait for full render, then a fresh driver session again.

Never loop implementation rounds on this signature — it is tooling state, not a product defect.

**Settings → Telemetry wedge (G-145, observed #2868):** navigating to the Settings Telemetry section can wedge the bridge — `execute_js`/`read_logs` time out with no product error in the console, matching the pre-existing full-viewport Telemetry capture quirk (#2864 E-3). Recover with a driver-session stop/start (the G-067 ladder), re-verify the section rendered, and do not report the timeout as a product defect.

### Structured telemetry (error spans, traces, metrics)

For runtime errors, traces, and performance data from the Rust tracing subsystem, use the **telemetry-query** skill:

```
powershell -File .opencode/skills/telemetry-query/telemetry-query.ps1 -Query "SELECT ... FROM telemetry_logs WHERE level = 'ERROR'" -Format md
```

The telemetry-query skill has recipes for recent errors, latency percentiles, session traces, and more. Use it when process logs don't show enough detail. For an isolated env, pass `-Manifest <env-root>/manifest.json` (or `-PgPort <ports.pg>`); the PostgreSQL read lever (G-284/G-307) is documented in that skill.

## E2E Testing

### Prerequisites

- `dev-env.ps1 -Action Up` confirmed ready
- `tauri_driver_session start` connected
- Spec comment with EARS requirements and acceptance criteria

### Extracting Acceptance Criteria

Read the backlog issue: `gh issue view <backlog_N>`

Find the spec comment posted by the Architect. Extract the `## Acceptance Criteria` section. Each criterion is labeled (e.g., AC-R1, AC-R2). Only test ACs that are **user-observable** — UI visibility, interaction flows, error displays, state transitions. Skip ACs that are purely code-level.

### AC Testing Flow — DOM + Visual, Both Required

Every AC test must perform **both** DOM verification and visual (screenshot) verification. Either one can fail an AC.

```
1. tauri_webview_screenshot(filePath=".opencode/tmp/<issue>/e2e/baseline.jpeg")
   → Capture baseline before any interaction

2. tauri_webview_interact(action="click", selector="...", strategy="text")
   → Perform the AC's interaction

3. tauri_webview_screenshot(filePath=".opencode/tmp/<issue>/e2e/after-<action-slug>.jpeg")
   → Capture visual result

4. tauri_webview_dom_snapshot(type="accessibility")
   → Verify DOM semantics (text, roles, state)

5. **VISUAL VERIFICATION (MANDATORY):** Inspect the screenshot to confirm the expected visual element is actually rendered.
   - Does the screenshot show the expected node, text, toggle state, error message, or UI element?
   - If the AC says "graph renders nodes" but the screenshot shows an empty canvas → FAIL
   - If the AC says "toggle shows ON" but the screenshot shows OFF → FAIL
   - NEVER mark visual ACs as PARTIAL — either the expected visual state is visible (PASS) or it isn't (FAIL)

6. PASS only if ALL three gateways pass: DOM correct, no console errors, AND screenshot shows expected visual state
```

### Screenshot Conventions

**Directory:** `.opencode/tmp/<issue>/e2e/` (all scratch for an issue nests in its `.opencode/tmp/<issue>/` folder)

**Naming:**
```
baseline.jpeg                       # Before any interactions
after-<action-slug>.jpeg            # After each AC test action
final.jpeg                          # Final state after all ACs tested
```

**The element under test MUST be completely shown.** Before capturing an AC screenshot, ensure the element/region the AC describes is **fully in view and uncut**: scroll/zoom/pan (or `tauri_webview_interact`/resize the window) so the whole element — e.g. the entire session token bar, the full node card, the complete panel — fits inside the viewport with no clipping. A screenshot that cuts off the element (partial bar, half a node, a panel edge) does not prove the AC — capture the whole thing. Verify via the DOM (`getBoundingClientRect` within viewport bounds, or a structure snapshot) that the element is fully visible before shooting, and prefer a `maxWidth` on the screenshot call that keeps the whole viewport rather than a crop.

**Measure layout width, not zoom-scaled rects (G-040).** When a test asserts rendered WIDTH/GEOMETRY, measure the LAYOUT width (element `offsetWidth`, or the component/library store width), never `getBoundingClientRect().width` — the rect is transform-scaled whenever the viewport is zoomed (ReactFlow graph canvases are almost always non-identity). A measured width near `expected × zoom` (e.g. 320.7 ≈ 480 × 0.668) is the signature of a zoom-scaled rect, not a width defect.

**A stage/acquire script's exit 0 does not prove the runtime is READY from the named install dir (G-323).** When a plan names a fixture/scratch install directory for an external runtime, the stage script's exit 0 proves only that the artifact was written. Verify the runtime's own readiness probe from that directory; if the staged copy does not become ready (e.g. a `readyTimeout` with an empty engine log), drive the real runtime from the default install directory, DISCLOSE the substitution, and never present a stub.

Create the directory before testing:
```powershell
$dir = ".opencode/tmp/<issue>/e2e"
if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir -Force }
```

### What DOM catches vs what screenshots catch

| DOM snapshot | Screenshot |
|-------------|-----------|
| Text content correctness | Visual layout (positioning, spacing, overflow) |
| Element existence/absence | Theme/styling (colors, dark mode) |
| Accessibility labels | Error rendering (toast messages, red borders) |
| Interactive state (enabled/disabled) | Loading/skeleton states |
| Element hierarchy | Responsive behavior |

### DOM Test Patterns

**Pattern 1: Element Visibility (text, label, heading)**

```
tauri_webview_dom_snapshot(type="accessibility")
→ Scan for role + name combination
tauri_webview_screenshot(filePath="...<issue>/e2e/after-<element>.jpeg")
→ Confirm visual presence
```

**Pattern 2: Interactive Flow (click → result)**

```
tauri_webview_screenshot(filePath="...<issue>/e2e/before-<action>.jpeg")
tauri_webview_interact(action="click", selector="<button text>", strategy="text")
tauri_webview_screenshot(filePath="...<issue>/e2e/after-<action>.jpeg")
tauri_webview_dom_snapshot(type="accessibility")
→ Verify both DOM change and visual change
```

**Pattern 3: Form Input**

```
tauri_webview_keyboard(action="type", selector="<input label>", strategy="text", text="<value>")
tauri_webview_screenshot(filePath="...<issue>/e2e/after-<input>.jpeg")
tauri_webview_dom_snapshot(type="accessibility")
→ Check validation message visible in both DOM and screenshot
```

**Pattern 4: State Verification (JS)**

```
tauri_webview_execute_js(script="(() => { return localStorage.getItem('key'); })()")
tauri_webview_screenshot(filePath="...<issue>/e2e/after-<state-change>.jpeg")
→ JS confirms data persistence, screenshot confirms visual state
```

**Pattern 5: IPC / Backend Events**

```
tauri_ipc_monitor(action="start")
tauri_webview_interact(action="click", ...)
tauri_ipc_get_captured()
tauri_webview_screenshot(filePath="...<issue>/e2e/after-<ipc-action>.jpeg")
→ Verify IPC call was made and visual result is correct
```

**Pattern 6: Error Detection (logs + visual)**

```
tauri_read_logs(source="console", lines=20)
tauri_webview_screenshot(filePath="...<issue>/e2e/after-<error-trigger>.jpeg")
→ Logs show error, screenshot shows error UI (toast, inline error, red state)
```

**Pattern 7: Visual Regression**

When an AC involves visual correctness (layout, theme, responsive behavior):

```
tauri_webview_screenshot(filePath="...<issue>/e2e/after-<visual-check>.jpeg")
→ Inspect screenshot for: correct colors, proper spacing, no overflow, no clipping
→ DOM may show correct structure while rendering is broken — screenshot catches this
```

**Pattern 8: Regression Smoke Test (No User-Observable ACs)**

When a spec has zero user-observable ACs (performance audits, internal refactors, cleanup, infrastructure changes), run this smoke test to verify the app's core features still work. The Orchestrator dispatches in "regression" mode.

**Checklist:**

| # | Check | Tool | PASS if |
|---|-------|------|---------|
| 1 | App window renders | `tauri_webview_dom_snapshot(type="structure")` | Non-empty DOM structure, `<body>` has children |
| 2 | No console errors | `tauri_read_logs(source="console", lines=50)` BEFORE and AFTER interactions | No `Error:` or `Uncaught` or `Maximum update depth exceeded` entries at any point. Check console TWICE: once on initial render, then again after all AC tests or event injection. Bug #523: "Maximum update depth exceeded" appeared only after ECE event injection, not on initial render — console check at Step 2 alone would miss it. |
| 3 | Mission Monitor accessible | Click "Mission Monitor" in toolbar, `tauri_webview_dom_snapshot(type="accessibility")` | Panel renders, sidebar/workspace elements present |
| 4 | Telemetry Settings accessible | Click gear icon or navigate to settings, `tauri_webview_dom_snapshot(type="accessibility")` | Settings dialog renders, sections visible |
| 5 | Screenshot captured | `tauri_webview_screenshot(format="jpeg", quality=80, filePath=".opencode/tmp/<issue>/e2e/regression.jpeg")` | Screenshot saved successfully |
| 6* | Agent/Session nodes render (MANDATORY for ECE/mission-monitor specs) | Inject mock events via `fredo emit`, then `tauri_webview_dom_snapshot(type="structure")` inside Mission Monitor panel | Agent node visible in graph. If spec involves subagents, Subagent node visible and composited under parent. Graph is NOT empty. |
| 7* | Console errors after event injection (for ECE/mission-monitor specs) | `tauri_read_logs(source="console", lines=100)` AFTER completing all event injection + UI interactions | No `Error:`, `Uncaught`, or `Maximum update depth exceeded` entries. Bug #523: 11+ re-render errors appeared only after ECE delivery processing — invisible at initial app shell render. |

\* Steps 6-7 apply when the spec touches ECE, Mission Monitor graph rendering, session compositing, or event delivery infrastructure. The Orchestrator should include these in the dispatch instructions for such specs.

**Pattern 9: React pointer-handler interactions (drag/resize with pointer capture)**

`tauri_webview_interact(action="swipe"/"drag")` dispatches browser-level events that React's `onPointerDown`/`onPointerMove` handlers (especially with `setPointerCapture`) do NOT receive — the interaction silently no-ops. To drive such UI (e.g. a drag-to-resize panel handle), dispatch programmatic PointerEvents via `tauri_webview_execute_js`:

```
tauri_webview_execute_js(script="(() => { const h = document.querySelector('[aria-label=\"Resize detail panel\"]'); const r = h.getBoundingClientRect(); const p = (x, y) => new PointerEvent('pointerdown', {bubbles: true, clientX: x, clientY: y, pointerId: 1, isPrimary: true}); h.dispatchEvent(p(r.x + 1, r.y + 10)); /* then pointermove(s), then pointerup */ })()")
```

Note: the component under test may call `setPointerCapture`, which jsdom and some webview drivers drop — guard the handler accordingly. Verify state via `tauri_webview_dom_snapshot` (e.g. `aria-valuenow` on the handle) rather than assuming the drag took effect (G-021).

**Report format:**
```
## E2E Regression Test — Backlog #N

| # | Check | Result | Evidence |
|---|-------|--------|----------|
| 1 | App window renders | PASS | DOM snapshot has body with children |
| 2 | No console errors | PASS | 0 errors in 50 console lines |
| 3 | Mission Monitor accessible | PASS | Panel in accessibility tree |
| 4 | Telemetry Settings accessible | PASS | Settings dialog in accessibility tree |
| 5 | Screenshot | PASS | ![regression](cdn-url) |

**Summary:** 5/5 passed — no regressions detected.
```

If any check fails, report it as a regression bug to the Orchestrator. Do NOT retry or diagnose — the Orchestrator dispatches a Developer for the fix.

**MCP Bridge IPC Limitation:** `tauri_ipc_execute_command` only supports a subset of Tauri commands. Feature-specific backend commands may return "Unsupported Tauri command". Do NOT treat this as FAIL — instead, verify backend state through the webview using `tauri_webview_execute_js(script="(() => { return __TAURI__.core.invoke('command_name', { ... }); })()")`.

### Pass/Fail Reporting Format

```
### E2E Results — Backlog #N

| AC | Description | Result | Evidence |
|----|-------------|--------|----------|
| AC-R1 | Settings panel renders | PASS | DOM: "Settings" heading found. Screenshot: `.opencode/tmp/<issue>/e2e/after-settings.jpeg` |
| AC-R2 | Dark mode toggle persists | FAIL | DOM: toggle state correct. Screenshot: colors unchanged (`.opencode/tmp/<issue>/e2e/after-toggle.jpeg`) |

**Summary:** 4/5 passed, 1 failed (AC-R2)

### Failed AC Details

**AC-R2: Dark mode toggle persists**
- Expected: Dark theme colors visible after toggle
- Actual: Screenshot shows light theme despite DOM toggle state = checked
- Screenshot: `.opencode/tmp/<issue>/e2e/after-toggle.jpeg`
- Likely cause: CSS variables not updating on toggle
```

### E2E Retry Policy

| Attempt | Action |
|---------|--------|
| First run | Run all ACs. Pass → set E2E, done. Fail → dispatch Developer fix. |
| Retry (1st) | Developer fixes, re-merge, re-run **only failed ACs**. Pass → set E2E. Still fail → bug. |
| Bug | Post bug comment with full DOM + screenshot evidence. Add `bug` label. Set status Reviewing. |

Do NOT retry more than once for e2e. A second failure signals a capsule design flaw.

### Webview Freeze Recovery

If the webview freezes or Tauri MCP tools hang during testing:

```
1. powershell -File .opencode/scripts/dev-env.ps1 -Action Restart
2. tauri_driver_session start
3. Re-run ONLY the ACs that failed due to freeze/hang
```

Retry up to 3 times. After 3 restart cycles, report "E2E BLOCKED: webview unresponsive after 3 restart attempts".

**NEVER substitute telemetry DB evidence, code inspection, or mock event data for visual DOM verification.** The e2e test exists to validate user-observable behavior. If the webview cannot be reached, the test is incomplete.

### Cleanup

Always stop your driver session when a testing round ends:

```
tauri_driver_session stop
```

**Intra-run reuse (between rounds) — leave the env RUNNING.** A rework round's tester, the
Auditor, and the next round's agent reuse the SAME isolated env and skip the 3–5 min boot
(G-386). Within a run, do NOT `Down`/`Clean` the dev instance — stop only your driver session
and leave the app up for the next agent. (The human's post-run review is **async** and is
**not** a reason to keep the env: it is read from the record, not from a live app.)

**Run complete (the `cleanup` phase — success OR canceled) — STOP + CLEAN the isolated env.**
When the run is over, tear the env down. A completed spec must not leave its isolated env (or
its watchers) running: the accumulation holds ports and is the **G-401** collision class
(stale envs/watchers starving the next round's `Up`). The env id is recorded in the run's
lease — `.opencode/state/env-leases/<N>.json` (`envId`) — and is **not** always `spec<N>`
(custom ids like `wf3087-a` occur):

```
# 1. read the lease for this issue and take its envId:
#    .opencode/state/env-leases/<N>.json  ->  { "issue": N, "envId": "<id>", "pid": ..., ... }
# 2. stop + remove ONLY that env (manifest / app-data / PostgreSQL dir / cache / logs)
#    and release its lease:
powershell -File .opencode/scripts/dev-env.ps1 -Action Clean -EnvId <id> -Spec <N>
```

`Clean` is the run-complete verb — the spec is finished, so nothing is left behind. `Down`
keeps the data and is for intra-run recovery only. Passing `-Spec <N>` also releases the
lease when the env's manifest is already gone. If the lease is absent (the env was never
isolated, or it was already torn down), there is nothing to clean — the command is a safe
no-op.
