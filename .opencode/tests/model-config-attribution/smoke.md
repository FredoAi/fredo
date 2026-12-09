# model-config-attribution - Smoke

Standard smoke checks adapted for a **non-UI** feature: this slice emits span attributes from the
OpenCode plugin and documents a read. There is no new surface to click, so smoke verifies the app
boots, the plugin's own suite is green (CI does NOT run it), the isolated env's OTLP receiver is
live, and the telemetry-query read works — i.e. that the functional legs can execute at all.

## App boot + pipeline sanity

- [ ] S-1: App window renders — `tauri_webview_dom_snapshot(type="structure")` returns a non-empty `<body>`
- [ ] S-2: No console errors — `tauri_read_logs(source="console", lines=50)` shows no `Error:`/`Uncaught`/`Maximum update depth exceeded`
- [ ] S-3: Plugin unit suite green — `pnpm --filter @fredo/fredo-opencode-plugin test` exits 0 (CI runs `bun build` only, so a green PR proves nothing here)
- [ ] S-4: Plugin typecheck green — `pnpm --filter @fredo/fredo-opencode-plugin typecheck` exits 0
- [ ] S-5: Isolated env is the one under test — `dev-env.ps1 -Action Status -EnvId spec<N>` reports `running` with the slot's ports, and the session's OTLP endpoint equals the manifest's `ports.otlpGrpc` (a stale User-level `OPENCODE_OTLP_ENDPOINT` shadows the env's — G-345)
- [ ] S-6: Store read works — a `telemetry-query.ps1 -Manifest .opencode/tmp/envs/spec<N>/manifest.json` SELECT over `telemetry_spans` returns rows (receiver + PostgreSQL up). `ports.pg` = `0` ⇒ re-resolve, never guess (G-307)
- [ ] S-7: A `fredo.llm` span is produced by a real turn — one Terminal turn yields a CLOSED `fredo.llm` row (`end_time_ns IS NOT NULL`) carrying the flat `agent` key. Record its value: it is the agent name the fixtures must declare
- [ ] S-8: Plugin installed from the spec tip — the plugin was rebuilt from the spec branch tip and re-installed through the app's native path (dev-environment G-047) before S-7 was read
- [ ] S-9: Screenshot captured — `tauri_webview_screenshot(format="jpeg", quality=80, filePath=".opencode/tmp/<issue>/e2e/smoke.jpeg")` succeeds

## Spec #3342 additions

- [ ] S-10: The seam is active — with `FREDO_MODEL_CONFIG_PATH` pointing at a fixture, the turn's
      version DIFFERS from the value the default resolution would digest (compare against the
      no-seam boot). An inert seam makes every functional leg a FAILED DRIVE, not a product FAIL.
- [ ] S-11: A new session is a new process — two consecutive legs carry DIFFERENT `session.id`
      values on their `fredo.llm` spans (a reused id means the plugin never re-initialised).
