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
> (`57fc9113`).

- [ ] **S-1: App window renders** — `tauri_webview_dom_snapshot(type="structure")` returns a non-empty
  `<body>`.

- [ ] **S-2: No console errors** — `tauri_read_logs(source="console", lines=50)` shows no `Error:`,
  no `Uncaught`, and no `Maximum update depth exceeded`.

- [ ] **S-3: The order surface is still wired** — with Wireframe open and a Terminal open, the census
  reads the shipped population: 2 registered apps (`wireframe`, `terminal`) and **6** declared actions
  (`[re-derived]` at `fac7cef`: 4 wireframe + `terminal.run_command` + `terminal.read_output`), no
  orphan in either direction. (Read the printed `[order coverage #3291] apps=… declared=…` line
  (`orderClassification.test.ts:402-409`) or `[order coverage] apps=… declared=…`
  (`terminalOrderSurface.test.ts:317-321`) that the mounted suites emit, or the suite case itself; a
  `declared` that is anything other than **6** is a FAIL — 5 is the stale pre-#3421 reading, 4 means
  the terminal is unmounted.)

- [ ] **S-4: Telemetry Settings accessible** — the settings surface opens (gear/nav) with its sections
  visible.

- [ ] **S-5: Screenshot captured** — `tauri_webview_screenshot(format="jpeg", quality=80,
  filePath=".opencode/tmp/3291/e2e/smoke.jpeg")` succeeds.

- [ ] **S-6: The slice's unit suites are green before any scored drive** —
  `pnpm --filter @fredo/ui test:run shared/order`, `pnpm --filter @fredo/ui test:run shared/app-agent`,
  `cargo test --manifest-path apps/tauri/src-tauri/Cargo.toml --lib --locked installed_apps` and
  `… --lib --locked capability_guard`, each through `run-exitcode.ps1`; quote every `EXITCODE=` line.

- [ ] **S-7: A v1 package still installs and opens** — install a `manifestVersion: 1` package from the
  Settings pane and open it from the launcher. (D-9's backwards-compatibility requirement: the bump is
  forward-only signalling.)
