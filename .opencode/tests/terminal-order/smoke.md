# Terminal Order — Smoke

> Standard boot + core-path sanity for the terminal order surface (#3295 slice A, the write; #3421
> slice B, the read). Run first; a red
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
- [ ] **S-4: The companion is placed and bound over the terminal, and the bound-target resolver reads
  it `present`.** Teleport the avatar onto the terminal's frame in `main` (L-1), then read the
  shape-invariant facts. **Expected:** (a) **placement** — `readPlacement()` returns
  `appId === 'terminal'` (minted with the product's own `placeFredo('terminal','Terminal')`, the
  function the composer calls, `shared/placement/placementStore.ts:97`; the composer is not reachable
  in-window, so disclose the substitution); (b) **binding** — `companion_binding_teleport` returned
  `{kind:'bound', binding:{appId:'terminal', hostingId:'main'}}`, i.e. the HOST recorded the real
  binding; (c) **resolver** — `readBoundTerminalSession()` returns `state === 'present'` with
  `sessionId` equal to the live id `list_terminal_sessions` reports, and `readTerminalSelection('main')`
  carries that same id.
  **The composer chip is NOT this row's receipt in-window:** `CompanionComposer` mounts only when
  `surface === 'overlay' && composerOpen` (`CompanionEntity.tsx:2786`), and the platform default is the
  in-window **seat** — so `[data-testid="fredo-companion-composer-target"]` has **no mount** there.
  That is a pre-existing product shape (#3120/#3151), not a slice defect: record
  **"chip: no mount (seat)"** as a SHAPE FACT and never as a FAIL, and assert the chip only in a shape
  where the composer does mount.
  **FAIL if:** the teleport returns a refusal or a binding other than
  `{appId:'terminal', hostingId:'main'}`; the resolver reads anything but `present`; the resolver's
  `sessionId` differs from the live id `list_terminal_sessions` reports; the placement is absent or
  names another app; or — **where the composer mounts** — the chip names an app other than Terminal.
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
- [ ] **S-10: The read path is live (#3421).** With the companion bound (`present`) to a terminal
  session whose retained buffer is non-empty: arm the lever, dispatch
  `{skill:'order', arguments:{action:'terminal.read_output', arguments:{}}}`, and read three things —
  (a) the reply is an output sentence naming the session and a byte count (`Read … bytes of session …`),
  never `I can't carry out that order in Terminal yet.` and never `I lost track of the run …`;
  (b) `[data-testid="fredo-order-confirmation"]` NEVER appears (a read never prompts); (c) the flight
  settles `done` on the ticker. Then repeat with the lever UNARMED as the control (`armed:false`,
  nothing dispatched). A red here means the read is unreachable and no `F-` read case can be judged.
