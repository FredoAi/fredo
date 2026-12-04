# Composition Gate — Smoke

> The standardized app-boot boilerplate (`tauri_webview_dom_snapshot` / `tauri_read_logs` /
> screenshot) does **not** apply: this feature is a developer-facing, static CI/tooling instrument
> with **no user-visible surface** (no DOM, no route, no telemetry). The "core path" this smoke
> confirms is the gate commands + the harness pin + the CI wiring. **Verification policy: static.**

- [x] **S-1 (gate command runs):** `pnpm --filter @fredo/ui composition:gate` executes and exits 0
      on the tested tip (advisory: findings print, build not failed). Expected: green; the suite
      `apps/ui/src/app/theme/composition/__tests__/` is discovered and run.
- [x] **S-2 (self-test prints the anchor):** `pnpm --filter @fredo/ui composition:selftest` exits 0
      and prints exactly `SELFTEST: PASS (9 controls)`. Expected: the anchor line is verbatim.
- [x] **S-3 (gate is inside the whole suite):** `pnpm --filter @fredo/ui test:run` includes and
      passes the composition suites (green). Expected: no exclusion, no skip.
- [x] **S-4 (harness pin + CI step present):** `powershell -File .opencode/scripts/test-scripts.ps1`
      green with the `ui-composition: -SelfTest passes all nine controls` pin; `.github/workflows/
      validate.yml` carries a step named `Composition gate (advisory)` running
      `pnpm --filter @fredo/ui composition:gate` in `ui-validate`.
- [x] **S-5 (build gate + read-only):** `pnpm --filter @fredo/ui build` exit 0; running the gate
      leaves the tree unchanged (no write under `apps/ui/src/app/theme/composition/**` or the scan
      roots).

## Round-2 evidence (PASS @ 8840256)

> Recorded by the Tester, round 2. Product subtree unchanged (`product-subtree-diff` → UNCHANGED).

| Case | Result | Evidence |
|---|---|---|
| S-1 | PASS | `pnpm --filter @fredo/ui composition:gate` → 4 files / 54 tests passed, exit 0 |
| S-2 | PASS | `pnpm --filter @fredo/ui composition:selftest` → `SELFTEST: PASS (9 controls)`, exit 0 |
| S-3 | PASS | `test:run` green with the composition suites included (round-1 receipt, same-tree identity) |
| S-4 | PASS | harness → `ui-composition: -SelfTest passes all nine controls` PASS (341/341); `validate.yml:125-126` step present |
| S-5 | PASS | build leg passed in PR #3343's first `ui-validate` run on the byte-identical product tree; running the gate leaves the tree unchanged (Q-5.3: `git status` unchanged across a gate run) |
