#!/usr/bin/env node
/**
 * app-agent-conformance.mjs — the #3289 Landing A conformance-check harness.
 *
 * WHERE THE CHECK LIVES
 * ---------------------
 * The check itself (the report shape, the declared exemption set, the registry
 * enumeration, and the per-app/per-status judgement) lives in the PRODUCT at
 * `apps/ui/src/shared/app-agent/conformance.ts`, reached through the ONE seam
 * (`apps/ui/src/shared/app-agent/index.ts`). Its committed GATE — the "build/test
 * failure" an unreadable application cannot pass — is the vitest suite
 * `apps/ui/src/shared/app-agent/__tests__/conformance.test.ts`, which runs in the UI
 * test job (and is picked up by `pnpm --filter @fredo/ui test:run`).
 *
 * WHAT THIS HARNESS DOES
 * ----------------------
 * It is the suite's driver, and it runs the SAME two legs the plan's Deployment Notes
 * bind the check to, on the checked-out tree:
 *
 *   1. the dependency guard  `apps/ui/scripts/sdk-pin-guard.mjs`
 *      (R-10/R-11/R-12/R-13 — the ONE exact pin, the resolved-version match, the
 *      direct-import census, and the pin's singularity); and
 *   2. the conformance gate  `apps/ui/src/shared/app-agent/__tests__/conformance.test.ts`
 *      (R-1…R-7 + R-14 — the measured denominator, per-app/per-status report, the
 *      declared exemption set, and every reddening control, including the live
 *      registry read).
 *
 * It exits 0 only when BOTH pass. Node built-ins only; it shells out to the repo's own
 * `node` + `vitest`, so it needs no toolchain of its own.
 *
 * Usage (from the repo root — the docs run it with `bun`, `node` works too):
 *   node .opencode/tests/app-intelligibility/scripts/app-agent-conformance.mjs
 */
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
/** `scripts/` -> `app-intelligibility/` -> `tests/` -> `.opencode/` -> repo root. */
const REPO_ROOT = path.resolve(HERE, '..', '..', '..', '..');

/** Run one leg, inheriting stdio, and return its exit status (2 = could not run). */
function run(label, command, args) {
  console.log(`\n=== ${label} ===`);
  const result = spawnSync(command, args, {
    cwd: REPO_ROOT,
    stdio: 'inherit',
    shell: true,
  });
  if (result.error) {
    console.error(`${label}: could not run (${result.error.message})`);
    return 2;
  }
  return result.status ?? 2;
}

const guard = run('R-10…R-13 — sdk-pin-guard', 'node', [
  path.join('apps', 'ui', 'scripts', 'sdk-pin-guard.mjs'),
]);

const conformance = run('R-1…R-7, R-14 — conformance gate', 'pnpm', [
  '--filter',
  '@fredo/ui',
  'exec',
  'vitest',
  'run',
  'src/shared/app-agent/__tests__/conformance.test.ts',
]);

const passed = guard === 0 && conformance === 0;
console.log(`\nAPP-AGENT CONFORMANCE: ${passed ? 'PASS' : 'FAIL'} (guard=${guard}, conformance=${conformance})`);
process.exit(passed ? 0 : 1);
