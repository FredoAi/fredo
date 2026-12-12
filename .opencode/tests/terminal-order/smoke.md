# Terminal Order — Smoke

> Standard boot + core-path sanity for the terminal order surface (#3295 slice A). Run first; a red
> case here means the round cannot judge the functional cases at all.
>
> Commands read as the Tester's sandbox admits them: `tauri_*` MCP tools, `pnpm*`, `cargo test*`,
> `git diff/log/show/fetch/worktree`, `Get-FileHash`, `powershell -File .opencode/scripts/*`.

- [ ] **S-1: App window renders.** `tauri_webview_dom_snapshot(type="structure")` returns a non-empty
  `<body>` with children. A booting webview (blank, timeouts) is a boot wait, not a failure.
- [ ] **S-2: No console errors.** `tauri_read_logs(source="console", lines=50)` shows no `Error:`,
  `Uncaught`, or `Maximum update depth exceeded`.
- [ ] **S-3: The terminal is reachable and has a session.** Open Terminal from the launcher/dock; its
  frame renders; `list_terminal_sessions` (via `__TAURI__.core.invoke`) returns at least one live
  session; the session shows a prompt.
- [ ] **S-4: The companion is placed and bound over the terminal.** The composer chip
  `[data-testid="fredo-companion-composer-target"]` names Terminal and the binding resolves (the
  teleport recorded `{terminal, main}`). If the chip names another app, the binding drive (L-1) has
  not run and no order row is drivable.
- [ ] **S-5: The order channel is live.** With the lever armed, `order_skill_lever_take` returns
  `armed:true` and a selection; with it UNARMED the same call returns `armed:false` and nothing
  dispatches. (Both readings in one round — the unarmed one is the control.)
- [ ] **S-6: The gate still opens a dialog for a destructive action.** Deliver
  `{action:'terminal.run_command', arguments:{text:'echo SMOKE'}}`: the dialog
  `[data-testid="fredo-order-confirmation"]` appears, the ticker reads `needs-confirmation`, and the
  pty received NOTHING (compare `get_pty_buffer` length before/after).
- [ ] **S-7: The durable table exists and is queryable.** `application_store_query
  {applicationId:'terminal', tableName:'order_runs'}` returns (an empty list is fine on a fresh DB);
  the physical table `feature_terminal_order_runs` is readable from the SQL Studio surface.
- [ ] **S-8: Screenshot captured.** `tauri_webview_screenshot(format="jpeg", quality=80,
  filePath=".opencode/tmp/<issue>/e2e/smoke.jpeg")` succeeds; attach it to the posted `## Tests Runs`.
- [ ] **S-9: The build gate is green before the drive.** `pnpm --filter @fredo/ui build` exits 0 on the
  served tip (one build at a time). A red build means no behavioural row may be credited.
