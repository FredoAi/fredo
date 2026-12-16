# installed-order — Smoke

> **Spec #3291 (slice 1).** Boot-and-core-path sanity for the slice's regression surface. This slice
> paints nothing and adds no control, so the smoke set is the standard boilerplate adapted plus the
> one feature-specific check: the census still reports the shipped population and the app still boots
> past the new manifest validation. These rows are NOT the AC evidence (the plan's policy is `static`);
> they catch a boot-level break the committed instruments cannot see.
>
> **First-green precondition (G-406):** `pnpm --filter @fredo/ui typecheck` and
> `cargo test --manifest-path apps/tauri/src-tauri/Cargo.toml --lib --locked installed_apps` are green
> before any row below is scored. A red precondition is the finding; a smoke PASS over a red
> precondition is not a reading.
>
> **Value refresh (pre-testing, spec #3291):** S-3's pinned population was re-derived at
> `fac7cef523ce989fb37630468375675d52466280` — **6** declared actions (wireframe 4 +
> `terminal.run_command` + `terminal.read_output`), not 5: `terminal.read_output` (#3421) is in this
> branch's base (`origin/main` `462ae65`) and was absent from the planning-time served tree
> (`57fc9113`). **Re-cut by #3467:** the population is now **16** (Wireframe 14 + terminal 2) — see S-3.
>
> **Execution status — round 1 at `a74b50b05c848aa5f57430761fdac2600fb7196e` (policy `static`):**
> S-3 and S-6 are settled from the committed instrument runs (receipts inline below). S-1, S-2, S-4,
> S-5 and S-7 need a running webview and are **out of this round's policy** (`static`) — they are
> **not scored** and no AC depends on them; they stay `- [ ]` for a future `live` round rather than
> being ticked by inference.

- [ ] **S-1: App window renders** — `tauri_webview_dom_snapshot(type="structure")` returns a non-empty
  `<body>`. **Not scored — `static` policy** (no running webview in this round); not AC evidence.

- [ ] **S-2: No console errors** — `tauri_read_logs(source="console", lines=50)` shows no `Error:`,
  no `Uncaught`, and no `Maximum update depth exceeded`. **Not scored — `static` policy**; not AC
  evidence.

- [x] **S-3: The order surface is still wired** — with Wireframe open and a Terminal open, the census
  reads the shipped population: 2 registered apps (`wireframe`, `terminal`) and **16** declared actions
  (**re-cut by #3467**: 14 wireframe + `terminal.run_command` 1 + `terminal.read_output` 1; the
  pre-#3467 reading was 6 = 4 wireframe + 2 terminal), no orphan in either direction. (Read the printed
  `[order coverage #3291] apps=… declared=…` line (`orderClassification.test.ts:402-409`) or
  `[order coverage] apps=… declared=…` (`terminalOrderSurface.test.ts:317-321`) that the mounted
  suites emit, or the suite case itself; a `declared` that is anything other than **16** is a FAIL —
  6 is the stale pre-#3467 reading, 14 means the terminal is unmounted.)
  **Receipt (round 1, `a74b50b`, pre-#3467 6-action population) — historical:** C1 printed
  `[order coverage] apps=wireframe,terminal declared=6 classified=6 unclassified=0 orphans=0
  terminalCensusKeys=terminal.run_command,terminal.read_output` and
  `[order coverage #3291] apps=wireframe,terminal declared=6 … exempt=doom:0,launcher:0` →
  **6 / 0 orphans**. Both runs `EXITCODE=0`.

- [ ] **S-4: Telemetry Settings accessible** — the settings surface opens (gear/nav) with its sections
  visible. **Not scored — `static` policy**; not AC evidence.

- [ ] **S-5: Screenshot captured** — `tauri_webview_screenshot(format="jpeg", quality=80,
  filePath=".opencode/tmp/3291/e2e/smoke.jpeg")` succeeds. **Not scored — `static` policy**; not AC
  evidence.

- [x] **S-6: The slice's unit suites are green before any scored drive** —
  `pnpm --filter @fredo/ui test:run shared/order`, `pnpm --filter @fredo/ui test:run shared/app-agent`,
  `cargo test --manifest-path apps/tauri/src-tauri/Cargo.toml --lib --locked installed_apps` and
  `… --lib --locked capability_guard`, each through `run-exitcode.ps1`; quote every `EXITCODE=` line.
  **Receipt (round 1, `a74b50b`):** `EXITCODE=0` on all four — 384 tests (17 files), 37 tests (4
  files), 341 cargo tests (0 failed / 1 ignored) and 15 cargo tests (0 failed). Green precondition met.

- [ ] **S-7: A v1 package still installs and opens** — install a `manifestVersion: 1` package from the
  Settings pane and open it from the launcher. (D-9's backwards-compatibility requirement: the bump is
  forward-only signalling.) **Not scored — `static` policy** (install/launch is a live drive). The
  machine-checkable half is settled statically by F-1(k)/R-O5: a v1 manifest without `orderActions`
  parses `Ok` (`manifest::tests::a_version_one_manifest_without_order_actions_still_parses`), the kit
  agrees, and `SUPPORTED_MANIFEST_VERSIONS` is **`[1, 2, 3]`** (`manifest.rs:80`, `[u32; 3]`) — **re-cut
  by Spec #3433 ST-1** (this row previously read `[1, 2]`): `manifestVersion: 3` is LEGAL and is the only
  version at which a row may carry the routing key `hostAction`
  (`MANIFEST_ORDER_ACTION_HOST_ACTION_MIN_VERSION = 3`); a v3 package without `orderActions` is still
  `Ok`, and a **v2** row carrying `hostAction` is refused as an unknown field at
  `capabilities.orderActions[i].hostAction` — the shipped codes, none added.

