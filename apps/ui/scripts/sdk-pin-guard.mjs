#!/usr/bin/env node
/**
 * SDK pin guard — the committed build gate for the `@ui-sdk/*` dependency (Spec #3289,
 * Landing A, ST-1). It enforces four properties and fails the build (exit 1) when any is
 * violated, naming the offending value:
 *
 *   R-10  Exactly ONE `@ui-sdk/*` version, declared in exactly ONE manifest, with no
 *         floating range (no `^`, `~`, `*`, `x`, or `>=`/`<` ranges). The version must
 *         equal the seam's `SDK_VERSION` (the version the interface was written against).
 *   R-11  The RESOLVED install (`node_modules/@ui-sdk/*\/package.json`) must equal that
 *         same version — a resolved version that differs fails the build.
 *   R-12  Import census: only the seam module may import `@ui-sdk/*`; every application
 *         source file under `apps/ui/src/applications/**` must import ZERO.
 *   R-13  A SECOND manifest declaring any `@ui-sdk/*` version (e.g. a vendored/nested
 *         package.json) fails — the pin is singular.
 *
 * The scan universe is derived from the repository's OWN definition of source: `git
 * ls-files -co --exclude-standard` (tracked files plus untracked-not-ignored). A build
 * output tree is never counted as source and an ignored path is never a manifest. If git
 * cannot be read the guard FAILS CLOSED rather than scanning a guessed set.
 */
import { readFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, resolve, basename, posix } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url)); // apps/ui/scripts
const uiDir = resolve(here, '..'); // apps/ui
const repoRoot = resolve(uiDir, '..', '..'); // repo root

const SEAM = 'apps/ui/src/shared/app-agent/index.ts';
const SCOPE = '@ui-sdk/';
const UI_MANIFEST = 'apps/ui/package.json';
const DEP_SECTIONS = [
  'dependencies',
  'devDependencies',
  'peerDependencies',
  'optionalDependencies',
];
const SRC_EXT = /\.(ts|tsx|js|jsx|mjs|cjs)$/;

const failures = [];
function fail(message) {
  failures.push(message);
}

/** The repo's own source universe: tracked + untracked-not-ignored, NUL-separated. */
function repoFiles() {
  try {
    const out = execFileSync(
      'git',
      ['ls-files', '-z', '-co', '--exclude-standard'],
      { cwd: repoRoot, maxBuffer: 64 * 1024 * 1024, encoding: 'utf8' },
    );
    return out.split('\0').filter(Boolean).map((p) => p.split('\\').join('/'));
  } catch (err) {
    throw new Error(
      `could not read the repository file list via git (fail closed): ${err.message}`,
    );
  }
}

/** The exact version the interface was written against, from the seam. */
function readPin() {
  const seamPath = resolve(repoRoot, SEAM);
  if (!existsSync(seamPath)) {
    throw new Error(`the seam module is missing: ${SEAM}`);
  }
  const src = readFileSync(seamPath, 'utf8');
  const m = /export const SDK_VERSION\s*=\s*'([^']+)'/.exec(src);
  if (!m) throw new Error(`SDK_VERSION not found in ${SEAM}`);
  return m[1];
}

/** A plain exact version, e.g. `0.1.0-beta.24` — anything else is a range/tag/path. */
function isExactVersion(spec) {
  return /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.+-]+)?$/.test(spec);
}

function main() {
  const pin = readPin();
  const files = repoFiles();

  // ---- R-10 / R-13: exactly one version, in exactly one manifest, no range ----
  const manifests = files.filter((p) => basename(p) === 'package.json');
  const declarations = []; // { manifest, pkg, spec }
  for (const manifest of manifests) {
    let json;
    try {
      json = JSON.parse(readFileSync(resolve(repoRoot, manifest), 'utf8'));
    } catch (err) {
      fail(`could not parse manifest ${manifest}: ${err.message}`);
      continue;
    }
    const pools = DEP_SECTIONS.map((s) => json[s]).filter(Boolean);
    if (json.pnpm && json.pnpm.overrides) pools.push(json.pnpm.overrides);
    for (const pool of pools) {
      for (const [name, spec] of Object.entries(pool)) {
        if (name.startsWith(SCOPE)) declarations.push({ manifest, pkg: name, spec });
      }
    }
  }

  const declaringManifests = [...new Set(declarations.map((d) => d.manifest))];
  const versions = [...new Set(declarations.map((d) => d.spec))];

  if (declarations.length === 0) {
    fail(`no ${SCOPE}* dependency is declared in any manifest`);
  }
  for (const d of declarations) {
    if (!isExactVersion(d.spec)) {
      fail(`${d.manifest}: ${d.pkg} uses a floating/non-exact spec "${d.spec}"`);
    }
  }
  if (declaringManifests.length !== 1) {
    fail(
      `${SCOPE}* version is declared in ${declaringManifests.length} manifests ` +
        `(expected exactly 1): ${declaringManifests.join(', ')}`,
    );
  } else if (declaringManifests[0] !== UI_MANIFEST) {
    fail(
      `the ${SCOPE}* pin is declared in ${declaringManifests[0]} (expected ${UI_MANIFEST})`,
    );
  }
  if (versions.length !== 1) {
    fail(
      `${SCOPE}* carries ${versions.length} distinct versions ` +
        `(expected exactly 1): ${versions.join(', ')}`,
    );
  } else if (versions[0] !== pin) {
    fail(
      `declared ${SCOPE}* version "${versions[0]}" != the interface version ` +
        `SDK_VERSION "${pin}"`,
    );
  }

  // ---- R-11: the RESOLVED install must match the pin ----
  for (const pkg of ['@ui-sdk/react', '@ui-sdk/core']) {
    const pkgPath = resolve(uiDir, 'node_modules', pkg, 'package.json');
    if (!existsSync(pkgPath)) {
      fail(`resolved ${pkg} is not installed (${pkgPath} missing)`);
      continue;
    }
    const resolved = JSON.parse(readFileSync(pkgPath, 'utf8')).version;
    if (resolved !== pin) {
      fail(`resolved ${pkg}@${resolved} != the interface version SDK_VERSION "${pin}"`);
    }
  }

  // ---- R-12: import census — only the seam imports @ui-sdk/* ----
  const sourceFiles = files.filter(
    (p) => p.startsWith('apps/ui/src/') && SRC_EXT.test(p),
  );
  const importers = [];
  for (const file of sourceFiles) {
    const text = readFileSync(resolve(repoRoot, file), 'utf8');
    if (text.includes(SCOPE)) importers.push(file);
  }
  const allowed = importers.filter((p) => p === SEAM);
  const offenders = importers.filter((p) => p !== SEAM);
  if (allowed.length !== 1) {
    fail(
      `the seam module ${SEAM} must be the ONE importer of ${SCOPE}* ` +
        `(found ${allowed.length} seam importer(s))`,
    );
  }
  for (const offender of offenders) {
    fail(`${offender} imports ${SCOPE}* directly (only the seam may)`);
  }
  const appOffenders = offenders.filter((p) =>
    p.startsWith('apps/ui/src/applications/'),
  );
  for (const offender of appOffenders) {
    fail(`application source ${offender} imports ${SCOPE}* directly (R-12)`);
  }

  // ---- Report (name the population the guard actually scanned, G-524) ----
  const ok = failures.length === 0;
  console.log(`sdk-pin-guard: SDK_VERSION(pin) = ${pin}`);
  console.log(
    `sdk-pin-guard: scanned ${manifests.length} manifest(s); ` +
      `${declarations.length} ${SCOPE}* declaration(s) in ` +
      `${declaringManifests.length} manifest(s) => version(s) ${JSON.stringify(versions)}`,
  );
  console.log(
    `sdk-pin-guard: scanned ${sourceFiles.length} source file(s) under apps/ui/src; ` +
      `${importers.length} importer(s) of ${SCOPE}* (seam: ${allowed.length}, ` +
      `other: ${offenders.length})`,
  );
  if (ok) {
    console.log(`sdk-pin-guard: OK — one exact ${SCOPE}* pin in ${UI_MANIFEST}`);
    process.exit(0);
  }
  for (const f of failures) console.error(`sdk-pin-guard: FAIL — ${f}`);
  process.exit(1);
}

main();
