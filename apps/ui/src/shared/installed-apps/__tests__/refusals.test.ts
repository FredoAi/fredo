/**
 * Spec #3147 ST-6 — the refusal copy map is complete and every sentence is
 * distinct.
 *
 * The contract (Architect §API Contracts, UI/UX §1): `INSTALL_REFUSAL_COPY` keys
 * on exactly the frozen 22 codes, every code maps to a NON-EMPTY sentence, and
 * no two codes share a sentence (a shared sentence would let two different
 * failures read as the same fact).
 *
 * The set is enumerated from the SHIPPED source — `INSTALLED_APP_REFUSAL_CODES`
 * — and the count is asserted to be 22, so the test fails the day the enum and
 * the map disagree in either direction (`Record<…, string>` catches a missing
 * key at compile time; this catches a stray/duplicated one at runtime).
 */

import { describe, expect, it } from 'vitest';

import {
  FOLDER_REFUSAL_COPY_OVERRIDES,
  INSTALL_REFUSAL_COPY,
  INSTALL_REFUSAL_FAMILY,
  REFUSAL_FAMILY_STYLE,
  folderRefusalCopy,
  refusalCopy,
  refusalSeverity,
  refusalStyle,
} from '@/shared/installed-apps/refusals';
import {
  INSTALLED_APP_REFUSAL_CODES,
  isInstalledAppRefusalCode,
} from '@/shared/installed-apps/types';

describe('#3147 ST-6 — INSTALL_REFUSAL_COPY completeness', () => {
  it('maps all 22 frozen codes to a distinct non-empty sentence', () => {
    // Count first: the test itself enumerates the codes and asserts 22.
    expect(INSTALLED_APP_REFUSAL_CODES).toHaveLength(22);

    const sentences = INSTALLED_APP_REFUSAL_CODES.map((code) => {
      const sentence = INSTALL_REFUSAL_COPY[code];
      expect(typeof sentence, `${code} must map to a string`).toBe('string');
      expect(sentence.trim().length, `${code} must be non-empty`).toBeGreaterThan(0);
      return sentence;
    });

    // Distinctness — one sentence per code, never a shared verdict.
    expect(new Set(sentences).size).toBe(22);

    // And the map carries exactly those keys — no extra, no missing.
    expect(Object.keys(INSTALL_REFUSAL_COPY).sort()).toEqual(
      [...INSTALLED_APP_REFUSAL_CODES].sort(),
    );
  });

  it('names every frozen code in the union that the guard accepts', () => {
    for (const code of INSTALLED_APP_REFUSAL_CODES) {
      expect(isInstalledAppRefusalCode(code), code).toBe(true);
      expect(refusalCopy(code)).toBe(INSTALL_REFUSAL_COPY[code]);
    }
    expect(isInstalledAppRefusalCode('not_a_real_code')).toBe(false);
    expect(isInstalledAppRefusalCode(undefined)).toBe(false);
    expect(isInstalledAppRefusalCode(42)).toBe(false);
  });

  it('gives every code a family and that family a treatment', () => {
    for (const code of INSTALLED_APP_REFUSAL_CODES) {
      const family = INSTALL_REFUSAL_FAMILY[code];
      expect(family, code).toBeDefined();
      const style = REFUSAL_FAMILY_STYLE[family];
      expect(style, `${code}/${family}`).toBeDefined();
      expect(refusalStyle(code)).toBe(style);
      expect(refusalSeverity(code)).toBe(style.severity);
    }
  });

  it('places the 20 install-time codes and the 2 load-time codes in their families', () => {
    // F7 + F8 are the load-time families (rendered by the launcher, never the pane).
    const loadTime = INSTALLED_APP_REFUSAL_CODES.filter((code) =>
      ['damaged-after-install', 'nothing-to-open'].includes(INSTALL_REFUSAL_FAMILY[code]),
    );
    expect(loadTime.sort()).toEqual(
      ['id_is_installed_app', 'id_not_installed', 'integrity_mismatch', 'integrity_record_corrupt'].sort(),
    );
  });

  it('keeps io_error read-vs-write neutral (the one permitted wording change)', () => {
    // Risk #9: the same code serves the install write path and the listing read
    // path, so the sentence must not claim it was writing. A 23rd code is forbidden.
    const sentence = INSTALL_REFUSAL_COPY.io_error.toLowerCase();
    expect(sentence).not.toContain('writing');
    expect(sentence).not.toContain('to disk');
    expect(INSTALLED_APP_REFUSAL_CODES).toHaveLength(22);
  });
});

/**
 * Spec #3503 ST-4 — the FOLDER-context overrides (R-2.4 / R-2.4a).
 *
 * The key set is the Architect's §API Contracts H REACHABLE set: the 16
 * discovery-reachable codes + the OPEN path's `id_not_installed` = 17. Six codes
 * are unreachable for a folder source (no archive is picked, no package
 * integrity record, and a reserved id is refused as `id_reserved`), so they carry
 * NO folder sentence and fall through to the shipped one.
 */
const FOLDER_REACHABLE_CODES = [
  'no_manifest',
  'manifest_malformed',
  'manifest_unknown_field',
  'manifest_invalid_field',
  'unsupported_manifest_version',
  'id_invalid',
  'id_reserved',
  'version_invalid',
  'engines_range_invalid',
  'host_incompatible',
  'entry_missing',
  'entry_invalid',
  'reserved_path',
  'unsafe_path',
  'io_error',
  'already_installed',
  'id_not_installed',
] as const;

/** The codes a folder source can never emit (no archive, no record, no built-in id). */
const FOLDER_UNREACHABLE_CODES = [
  'not_a_zip',
  'archive_too_large',
  'integrity_mismatch',
  'integrity_record_corrupt',
  'id_is_installed_app',
] as const;

describe('#3503 ST-4 — FOLDER_REFUSAL_COPY_OVERRIDES (R-2.4)', () => {
  it('carries EXACTLY the 17 reachable codes — no more, no fewer', () => {
    expect(Object.keys(FOLDER_REFUSAL_COPY_OVERRIDES).sort()).toEqual(
      [...FOLDER_REACHABLE_CODES].sort(),
    );
    expect(FOLDER_REACHABLE_CODES).toHaveLength(17);
    // Every key is a frozen code (the vocabulary is reused, never extended).
    for (const code of FOLDER_REACHABLE_CODES) {
      expect(isInstalledAppRefusalCode(code), code).toBe(true);
    }
    // And the frozen set is untouched: no 23rd code.
    expect(INSTALLED_APP_REFUSAL_CODES).toHaveLength(22);
  });

  it('rewrites every reachable sentence — a folder is not a package or an archive', () => {
    // R-2.4a's discriminator: for EVERY reachable code the rendered sentence must
    // DIFFER from the shipped package/archive sentence. A row that merely checked
    // "a sentence rendered" would read identically whether the override landed.
    for (const code of FOLDER_REACHABLE_CODES) {
      const shipped = INSTALL_REFUSAL_COPY[code];
      const folder = FOLDER_REFUSAL_COPY_OVERRIDES[code];
      expect(typeof folder, code).toBe('string');
      expect(folder!.trim().length, code).toBeGreaterThan(0);
      expect(folder, `${code} must be rewritten for the folder context`).not.toBe(shipped);
      // And no sentence may speak of a package, an archive or a zip.
      expect(folder, `${code}`).not.toMatch(/package|archive|\.zip/i);
    }
  });

  it('leaves the UNREACHABLE codes with no folder sentence (they fall through)', () => {
    for (const code of FOLDER_UNREACHABLE_CODES) {
      expect(FOLDER_REFUSAL_COPY_OVERRIDES[code], code).toBeUndefined();
      expect(folderRefusalCopy(code)).toBe(INSTALL_REFUSAL_COPY[code]);
    }
  });

  it('falls back to the shipped sentence for a code with no override (the ?? arm)', () => {
    // The ONE override-else-shipped rule, driven on both arms.
    expect(folderRefusalCopy('no_manifest')).toBe(FOLDER_REFUSAL_COPY_OVERRIDES.no_manifest);
    expect(folderRefusalCopy('id_is_installed_app')).toBe(INSTALL_REFUSAL_COPY.id_is_installed_app);
    // Control: the shipped sentence is NOT the folder one for an overridden code —
    // a harness that returned the shipped copy would fail here.
    expect(folderRefusalCopy('no_manifest')).not.toBe(INSTALL_REFUSAL_COPY.no_manifest);
  });

  it('names the frozen `already_installed` code and the open path\'s `id_not_installed`', () => {
    // Both are required by the plan's §H corrections (C1 / C2).
    expect(folderRefusalCopy('already_installed')).toContain('already installed');
    expect(folderRefusalCopy('id_not_installed')).toContain("not in the addon folder any more");
    // And `id_not_installed`'s folder sentence is NOT the install-tier one.
    expect(folderRefusalCopy('id_not_installed')).not.toBe(
      INSTALL_REFUSAL_COPY.id_not_installed,
    );
  });

  it('every folder sentence is distinct from every other (one verdict per code)', () => {
    const sentences = FOLDER_REACHABLE_CODES.map((code) => folderRefusalCopy(code));
    expect(new Set(sentences).size).toBe(17);
  });
});
