// Build script for the self-hosted tscircuit editor application package
// (Spec #3505 ST-1). It pins github.com/tscircuit/tscircuit.com at a 40-hex
// commit, checks that commit out in a build work dir, applies
// scripts/tscircuit-app/upstream.patch, runs the editor application build
// (`tsc -b` + `vite build`; the site-only generate-images / generate-sitemap /
// build:fake-api steps are not run), and copies the built bundle into
// third-party-apps/tscircuit-editor/editor/ with the fixed entry
// editor/main.js.
//
// Build-time network is required (git fetch of the pinned commit and
// `npm install`). The committed output is the built bundle only: the runtime
// package makes no external requests (the patch set neutralises the upstream
// analytics, CDN and hosted-API defaults).
//
// Usage: node scripts/tscircuit-app/build-tscircuit-app.mjs [--work-dir <path>]
//
// Toolchain: Node >= 20 (tested on Node 22), npm. The upstream repository's
// scripts are Bun-shaped, but this script drives the same app build through
// the Node/npm toolchain (npm install + node_modules/.bin tsc + vite).
//
// The script is idempotent: an existing build work dir is reset to the pinned
// commit (keeping node_modules), the patch set is re-applied, the build re-runs
// and the output directory is replaced.

import { spawnSync } from "node:child_process"
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

// The pinned upstream revision (40-hex lowercase SHA).
export const UPSTREAM_REPOSITORY = "https://github.com/tscircuit/tscircuit.com"
export const UPSTREAM_COMMIT = "95769bbb4c13abfa9eab68f0b088ca11d571aa67"
export const UPSTREAM_LICENSE = "MIT"

// Zip install budgets enforced by the installed-app archive path
// (apps/tauri/src-tauri/src/applications/installed_apps/mod.rs).
export const ZIP_BUDGETS = {
  entries: 4096,
  totalBytes: 256 * 1024 * 1024,
  fileBytes: 64 * 1024 * 1024,
}

// The absence vocabulary F-8 scans over the shipped package. The build fails
// if any of these appears in the emitted editor bundle.
export const ABSENCE_TOKENS = [
  "googletagmanager.com",
  "client.crisp.chat",
  "crisp.chat",
  "fonts.googleapis.com",
  "fonts.gstatic.com",
  "jscdn.tscircuit.com",
  "cdn.jsdelivr.net",
  "unpkg.com",
  "api.tscircuit.com",
  "ingest.sentry.io",
  "sentry.io",
  "app.posthog.com",
  "posthog.com",
  "gtag(",
  "posthog.init",
  "Sentry.init",
]

const scriptDir = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(scriptDir, "..", "..")
const patchPath = path.join(scriptDir, "upstream.patch")
const outputDir = path.join(repoRoot, "third-party-apps", "tscircuit-editor", "editor")

function fail(message) {
  console.error(`build-tscircuit-app: FAILED: ${message}`)
  process.exit(1)
}

function parseArgs(argv) {
  let workDir = path.join(repoRoot, ".opencode", "tmp", "tscircuit-app-build", "upstream")
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === "--work-dir") {
      const value = argv[++i]
      if (!value) fail("--work-dir requires a path")
      workDir = path.resolve(value)
    } else if (arg === "--help" || arg === "-h") {
      console.log("Usage: node scripts/tscircuit-app/build-tscircuit-app.mjs [--work-dir <path>]")
      process.exit(0)
    } else {
      fail(`unknown argument: ${arg}`)
    }
  }
  return { workDir }
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { stdio: "inherit", ...options })
  if (result.error) {
    fail(`${command} ${args.join(" ")} could not start: ${result.error.message}`)
  }
  if (result.status !== 0) {
    fail(`${command} ${args.join(" ")} exited with status ${result.status}`)
  }
  return result
}

function capture(command, args, options = {}) {
  const result = spawnSync(command, args, { encoding: "utf8", ...options })
  if (result.error) {
    fail(`${command} ${args.join(" ")} could not start: ${result.error.message}`)
  }
  if (result.status !== 0) {
    fail(`${command} ${args.join(" ")} exited with status ${result.status}: ${result.stderr || result.stdout}`)
  }
  return result.stdout
}

function normalizeRepoUrl(url) {
  return url.replace(/\.git$/, "").replace(/\/$/, "")
}

function checkoutPinnedCommit(workDir) {
  const gitDir = path.join(workDir, ".git")
  if (!fs.existsSync(gitDir)) {
    if (fs.existsSync(workDir) && fs.readdirSync(workDir).length > 0) {
      fail(`${workDir} exists but is not a git checkout`)
    }
    fs.mkdirSync(workDir, { recursive: true })
    run("git", ["init", "--quiet"], { cwd: workDir })
    run("git", ["remote", "add", "origin", UPSTREAM_REPOSITORY], { cwd: workDir })
    run("git", ["fetch", "--quiet", "--depth", "1", "origin", UPSTREAM_COMMIT], { cwd: workDir })
    run("git", ["checkout", "--quiet", "--detach", "FETCH_HEAD"], { cwd: workDir })
  } else {
    const origin = capture("git", ["remote", "get-url", "origin"], { cwd: workDir }).trim()
    if (normalizeRepoUrl(origin) !== normalizeRepoUrl(UPSTREAM_REPOSITORY)) {
      fail(`${workDir} origin is ${origin}, expected ${UPSTREAM_REPOSITORY}`)
    }
    const hasCommit = spawnSync("git", ["cat-file", "-e", `${UPSTREAM_COMMIT}^{commit}`], {
      cwd: workDir,
    })
    if (hasCommit.status !== 0) {
      run("git", ["fetch", "--quiet", "--depth", "1", "origin", UPSTREAM_COMMIT], { cwd: workDir })
    }
  }

  // Reset the tree to the pinned commit (node_modules and the npm lockfile are
  // kept so an incremental rebuild does not reinstall everything).
  run("git", ["reset", "--hard", "--quiet", UPSTREAM_COMMIT], { cwd: workDir })
  run("git", ["clean", "-fdq", "-e", "node_modules", "-e", "package-lock.json"], { cwd: workDir })

  const head = capture("git", ["rev-parse", "HEAD"], { cwd: workDir }).trim()
  if (head !== UPSTREAM_COMMIT) {
    fail(`checked-out commit ${head} does not equal the pin ${UPSTREAM_COMMIT}`)
  }
  return head
}

function applyUpstreamPatch(workDir) {
  if (!fs.existsSync(patchPath)) fail(`missing patch set: ${patchPath}`)
  const check = spawnSync("git", ["apply", "--check", patchPath], {
    cwd: workDir,
    encoding: "utf8",
  })
  if (check.status !== 0) {
    fail(`upstream.patch does not apply to ${UPSTREAM_COMMIT}: ${check.stderr || check.stdout}`)
  }
  run("git", ["apply", "--whitespace=nowarn", patchPath], { cwd: workDir })
}

function installDependencies(workDir) {
  const npmArgs = ["install", "--no-audit", "--no-fund", "--legacy-peer-deps", "--ignore-scripts"]
  if (process.platform === "win32") {
    const comspec = process.env.ComSpec || "cmd.exe"
    run(comspec, ["/d", "/s", "/c", `npm ${npmArgs.join(" ")}`], { cwd: workDir })
  } else {
    run("npm", npmArgs, { cwd: workDir })
  }
}

function buildApp(workDir) {
  const tscBin = path.join(workDir, "node_modules", "typescript", "bin", "tsc")
  const viteBin = path.join(workDir, "node_modules", "vite", "bin", "vite.js")
  if (!fs.existsSync(tscBin)) fail(`typescript is not installed (${tscBin})`)
  if (!fs.existsSync(viteBin)) fail(`vite is not installed (${viteBin})`)

  // `tsc -b` is the upstream typecheck build step (noEmit in tsconfig.json).
  run(process.execPath, [tscBin, "-b", "--pretty", "false"], { cwd: workDir })

  // The whole application bundle needs more than Node's default 4 GiB heap.
  const heapFlag = "--max-old-space-size=12288"
  const nodeOptions = process.env.NODE_OPTIONS
    ? `${process.env.NODE_OPTIONS} ${heapFlag}`
    : heapFlag
  run(process.execPath, [viteBin, "build"], {
    cwd: workDir,
    env: { ...process.env, NODE_OPTIONS: nodeOptions },
  })
}

function copyBundle(workDir) {
  const distDir = path.join(workDir, "dist")
  if (!fs.existsSync(path.join(distDir, "main.js"))) {
    fail(`vite build did not emit ${path.join(distDir, "main.js")}`)
  }
  fs.rmSync(outputDir, { recursive: true, force: true })
  fs.mkdirSync(outputDir, { recursive: true })
  fs.cpSync(distDir, outputDir, { recursive: true, force: true })
  if (!fs.existsSync(path.join(outputDir, "main.js"))) {
    fail(`copied bundle is missing ${path.join(outputDir, "main.js")}`)
  }
}

function walkFiles(dir) {
  const out = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) out.push(...walkFiles(full))
    else if (entry.isFile()) out.push(full)
  }
  return out
}

function measureAndScan() {
  const files = walkFiles(outputDir).sort()
  let totalBytes = 0
  let largest = { file: "", bytes: 0 }
  const tokenHits = new Map()

  for (const file of files) {
    const stat = fs.statSync(file)
    totalBytes += stat.size
    if (stat.size > largest.bytes) largest = { file, bytes: stat.size }
    if (!/\.(js|css|html|json|txt|svg)$/i.test(file)) continue
    const text = fs.readFileSync(file, "utf8")
    for (const token of ABSENCE_TOKENS) {
      if (text.includes(token)) {
        const rel = path.relative(outputDir, file)
        if (!tokenHits.has(token)) tokenHits.set(token, [])
        tokenHits.get(token).push(rel)
      }
    }
  }

  const relativeLargest = path.relative(outputDir, largest.file)
  const summary = {
    upstreamRepository: UPSTREAM_REPOSITORY,
    upstreamCommit: UPSTREAM_COMMIT,
    upstreamLicense: UPSTREAM_LICENSE,
    outputDir: path.relative(repoRoot, outputDir).split(path.sep).join("/"),
    entry: "editor/main.js",
    entries: files.length,
    totalBytes,
    largestFile: { path: relativeLargest.split(path.sep).join("/"), bytes: largest.bytes },
    budgets: ZIP_BUDGETS,
    withinBudgets:
      files.length <= ZIP_BUDGETS.entries &&
      totalBytes <= ZIP_BUDGETS.totalBytes &&
      largest.bytes <= ZIP_BUDGETS.fileBytes,
    absenceTokens: ABSENCE_TOKENS,
    absenceTokenHits: Object.fromEntries(tokenHits),
  }
  console.log("build-tscircuit-app: summary " + JSON.stringify(summary, null, 2))

  if (tokenHits.size > 0) {
    fail(
      "the emitted bundle references external analytics/CDN/hosted-API tokens: " +
        JSON.stringify(Object.fromEntries(tokenHits)),
    )
  }
  if (!summary.withinBudgets) {
    console.warn(
      "build-tscircuit-app: WARNING: the bundle exceeds a zip-install budget; the addon-folder install route applies no archive budget",
    )
  }
  return summary
}

const { workDir } = parseArgs(process.argv.slice(2))
console.log(`build-tscircuit-app: upstream ${UPSTREAM_REPOSITORY} @ ${UPSTREAM_COMMIT}`)
console.log(`build-tscircuit-app: work dir ${workDir}`)

const commit = checkoutPinnedCommit(workDir)
console.log(`build-tscircuit-app: checked out ${commit}`)
applyUpstreamPatch(workDir)
console.log("build-tscircuit-app: applied scripts/tscircuit-app/upstream.patch")
installDependencies(workDir)
console.log("build-tscircuit-app: installed dependencies")
buildApp(workDir)
console.log("build-tscircuit-app: built tsc -b + vite build")
copyBundle(workDir)
console.log(`build-tscircuit-app: copied bundle to ${outputDir}`)
measureAndScan()
console.log("build-tscircuit-app: PASSED")
