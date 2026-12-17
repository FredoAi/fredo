/**
 * Spec #3463 (ST-2) — the acknowledgement literal is ONE wire contract.
 *
 * The install commands take a literal acknowledgement token from the UI and the
 * host compares it against the Rust constant. Two hand-kept strings would drift
 * silently, so this committed cross-source pin reads BOTH sources from the tree
 * and asserts they are equal:
 *
 *   - Rust: `apps/tauri/src-tauri/src/applications/installed_apps/acknowledgement.rs`
 *     const `THIRD_PARTY_DISCLOSURE_ACKNOWLEDGEMENT`
 *   - TS:   `apps/ui/src/shared/installed-apps/types.ts`
 *     const `INSTALL_ACKNOWLEDGEMENT_TOKEN`
 *
 * The pin executes unconditionally: ST-1 landed `acknowledgement.rs` on the same
 * spec branch (commit `ef879e4`, const at `acknowledgement.rs:62`), so both
 * sources are read from the tree on every run — no skip path remains.
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import { INSTALL_ACKNOWLEDGEMENT_TOKEN } from '@/shared/installed-apps/types';

/** apps/ui is vitest's cwd (the repo convention for source-scan pins). */
const TS_TYPES_PATH = resolve(process.cwd(), 'src/shared/installed-apps/types.ts');
const RUST_ACKNOWLEDGEMENT_PATH = resolve(
  process.cwd(),
  '../tauri/src-tauri/src/applications/installed_apps/acknowledgement.rs',
);

const TS_CONST_PATTERN = /export\s+const\s+INSTALL_ACKNOWLEDGEMENT_TOKEN\s*=\s*'([^']+)'/;
const RUST_CONST_PATTERN =
  /const\s+THIRD_PARTY_DISCLOSURE_ACKNOWLEDGEMENT\s*:\s*&(?:'static\s+)?str\s*=\s*"([^"]+)"/;

describe('#3463 ST-2 — the acknowledgement token literal (F-5)', () => {
  it('types.ts declares INSTALL_ACKNOWLEDGEMENT_TOKEN = third-party-insecure-v1', () => {
    expect(INSTALL_ACKNOWLEDGEMENT_TOKEN).toBe('third-party-insecure-v1');

    const tsSource = readFileSync(TS_TYPES_PATH, 'utf8');
    const match = TS_CONST_PATTERN.exec(tsSource);
    expect(match, 'INSTALL_ACKNOWLEDGEMENT_TOKEN declaration in types.ts').not.toBeNull();
    expect(match![1]).toBe('third-party-insecure-v1');
  });

  it(
    'cross-source pin: acknowledgement.rs THIRD_PARTY_DISCLOSURE_ACKNOWLEDGEMENT equals types.ts INSTALL_ACKNOWLEDGEMENT_TOKEN',
    () => {
      const tsSource = readFileSync(TS_TYPES_PATH, 'utf8');
      const rustSource = readFileSync(RUST_ACKNOWLEDGEMENT_PATH, 'utf8');

      const tsMatch = TS_CONST_PATTERN.exec(tsSource);
      const rustMatch = RUST_CONST_PATTERN.exec(rustSource);

      expect(tsMatch, 'INSTALL_ACKNOWLEDGEMENT_TOKEN declaration in types.ts').not.toBeNull();
      expect(
        rustMatch,
        'THIRD_PARTY_DISCLOSURE_ACKNOWLEDGEMENT declaration in acknowledgement.rs',
      ).not.toBeNull();

      const tsLiteral = tsMatch![1];
      const rustLiteral = rustMatch![1];

      expect(tsLiteral).toBe('third-party-insecure-v1');
      expect(rustLiteral).toBe('third-party-insecure-v1');
      expect(rustLiteral).toBe(tsLiteral);
      expect(rustLiteral).toBe(INSTALL_ACKNOWLEDGEMENT_TOKEN);
    },
  );
});
