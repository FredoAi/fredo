#!/usr/bin/env pwsh
<#
.SYNOPSIS
  Run a CI-parity cargo verb on the one shared cargo target directory (resolved
  through cargo's own config discovery), with an explicit -TargetDir escape
  hatch, so a Rust leg succeeds while the live dev instance is up.

.DESCRIPTION
  Plain `cargo` resolves its target directory through cargo's config discovery:
  cargo merges the `.cargo/config.toml` (else `.cargo/config`) of the current
  directory and every ancestor, and the nearest file that DEFINES
  `[build] target-dir` decides. This repo keeps `<repo>/.cargo/config.toml` with
  `[build] target-dir = "apps/tauri/src-tauri/target"` (gitignored), so a plain
  run from the main checkout AND from any worktree below it lands on the ONE
  absolute directory `C:\Code\fredo\apps\tauri\src-tauri\target`.

  This wrapper resolves its DEFAULT target directory the same way: from the
  resolved manifest's directory it walks up its ancestors and reads `[build]
  target-dir` from the nearest `.cargo/config.toml` (else `.cargo/config`) that
  DEFINES that key -- cargo merges ancestor config files, so a closer config
  without the key (this repo has a tracked `apps/tauri/src-tauri/.cargo/
  config.toml` carrying no target-dir) does not cancel an outer definition. A
  relative value is resolved against the parent directory of `.cargo` (cargo's
  config-relative rule); an absolute value passes through; with no defining
  config it falls back to `<manifest dir>/target`. A wrapper run and a plain run
  therefore share ONE directory, and cargo's own artifact lock spans both.

  The wrapper adds no behaviour to cargo, never mutates the tree, and never
  takes a free-form command string.

  WHAT THE RECEIPT SAYS
  ---------------------
  Every run prints `TARGET_DIR=` (the absolute directory), `TARGET_DIR_SOURCE=`
  (`config`, `fallback` or `argument`) and `TARGET_DIR_SHARED=` (`TRUE` only when
  the resolved directory IS the config-discovery shared default). A directory
  that is not the shared one -- an explicit `-TargetDir`, or a config resolving
  elsewhere -- is reported by name and never hidden behind a passing build; the
  build still proceeds. `-CheckTargetDir` cross-checks the wrapper's resolution
  against cargo's OWN resolved `target_directory` (`cargo metadata`).

  WHY THE ONE SHARED DIRECTORY
  ----------------------------
  `llama-cpp-sys-4`'s build.rs keys its expensive CMake/Vulkan cache on a hash of
  OUT_DIR (`%LOCALAPPDATA%\llcb\<hash>`; see the rationale in `.cargo/config.toml`).
  The engine build is Vulkan-only -- Vulkan is the only GPU backend, there is no
  CUDA/nvcc path -- so the cache holds the Vulkan compile. A target dir that
  changes per issue therefore hashes differently every time and re-pays the full
  engine build. ONE fixed absolute default hashes identically on every run and in
  every worktree, so the cache is paid once and reused across specs. A per-issue
  `-TargetDir .opencode/tmp/<N>/buildtgt` re-pays it every issue -- prefer the
  default.

  CONCURRENCY
  -----------
  The default is the shared cargo-config target directory. Two concurrent cargo
  runs on it -- plain, or via this wrapper -- serialise on cargo's own artifact
  lock ("Blocking waiting for file lock on artifact directory"): a WAIT, not a
  failure. Use `-TargetDir <absolute path outside the worktree>` for a genuinely
  parallel leg, or when a live dev instance holds the artefacts and the build
  hits `os error 32` (the file is in use).

.PARAMETER Verb
  The cargo subcommand. A closed set -- this wrapper is not a general command
  runner: check, clippy, test, nextest, build.

.PARAMETER ExtraArgs
  Extra cargo arguments. From a shell, pass them COMMA-SEPARATED in one argument
  (this is how `powershell -File` transports them -- the same reason the skill
  documents the comma form for `-EnvVar`); from a dot-sourced or programmatic
  caller an ordinary array also works:
  `-ExtraArgs '--,-D,warnings'` for clippy, `-ExtraArgs '--,--test-threads=1'`
  for test. `--target-dir`, `--manifest-path` and `--locked` are refused here:
  this wrapper owns those three, and a silent override would defeat its purpose.
  The build-reconfiguring flags (`--config`, `-Z`, `--runner`) are refused too --
  `--config` can point cargo at a caller-chosen runner program, which would make
  this a run-arbitrary-code seam. Selection args (`-p`, `--lib`, `--test`,
  `-E`/filters, `--`, `--nocapture`, `--test-threads`) pass through untouched.

.PARAMETER TargetDir
  Explicit escape hatch. Absolute, or relative to the repo root. When omitted the
  default is the shared cargo-config target directory resolved by cargo's own
  config discovery (`C:\Code\fredo\apps\tauri\src-tauri\target` on this checkout
  and in every worktree under it). An explicit value is selected UNCHANGED -- it
  is never rewritten or remapped -- and the receipt reports
  `TARGET_DIR_SOURCE=argument` with `TARGET_DIR_SHARED=FALSE` when it differs
  from the shared directory; the build still proceeds.

.PARAMETER ManifestPath
  Default `apps/tauri/src-tauri/Cargo.toml`. Passed explicitly so the wrapper is
  correct regardless of the caller's working directory.

.PARAMETER SelfTest
  Run the wrapper's own pin set (config-discovery default resolution, argv,
  owned-flag refusals and their controls, escape-hatch resolution) without
  spawning a build. Exit 0 on pass, 3 on failure.

.PARAMETER CheckTargetDir
  No build. Compare this wrapper's resolved directory against cargo's OWN
  resolved `target_directory` (`cargo metadata --format-version 1 --no-deps`
  executed with the CWD set to the manifest's directory), printing
  `TARGET_DIR_WRAPPER=`, `TARGET_DIR_CARGO=`, `TARGET_DIR_MISMATCH wrapper=<w>
  cargo=<c>` (mismatch only) and `TARGET_DIR_CHECK=<PASS|MISMATCH>`. Exit 0 on
  PASS, 4 on MISMATCH. With no `-TargetDir` the wrapper's DEFAULT is checked.

.EXAMPLE
  powershell -File .opencode/scripts/cargo-isolated.ps1 -Verb check

.EXAMPLE
  powershell -File .opencode/scripts/cargo-isolated.ps1 -Verb clippy -ExtraArgs '--,-D,warnings'
  # -> CARGO_VERB=clippy
  #    TARGET_DIR=C:\Code\fredo\apps\tauri\src-tauri\target
  #    TARGET_DIR_SOURCE=config
  #    TARGET_DIR_SHARED=TRUE
  #    EXITCODE=0

.EXAMPLE
  # Escape hatch: a genuinely parallel leg, or a live dev instance holds the
  # artefacts (os error 32). The path is used unchanged.
  powershell -File .opencode/scripts/cargo-isolated.ps1 -Verb check -TargetDir C:\Code\fredo\.opencode\state\cargo-target
  # -> TARGET_DIR=C:\Code\fredo\.opencode\state\cargo-target
  #    TARGET_DIR_SOURCE=argument
  #    TARGET_DIR_SHARED=FALSE

.EXAMPLE
  powershell -File .opencode/scripts/cargo-isolated.ps1 -CheckTargetDir
  # -> TARGET_DIR_WRAPPER=C:\Code\fredo\apps\tauri\src-tauri\target
  #    TARGET_DIR_CARGO=C:\Code\fredo\apps\tauri\src-tauri\target
  #    TARGET_DIR_CHECK=PASS

.NOTES
  Exit codes: 0 = -CheckTargetDir PASS, or the cargo verb's own exit code on a
  real run; 1 = cargo not on PATH / not launchable; 2 = refused by this wrapper
  (bad verb, owned-flag override, bad manifest); 3 = -SelfTest failure;
  4 = -CheckTargetDir MISMATCH (the wrapper's directory and cargo's resolved
  target_directory differ).
  Read-only with respect to the repo except for the target directory cargo writes.
#>
param(
  [ValidateSet("check", "clippy", "test", "nextest", "build")]
  [string]$Verb,

  [string[]]$ExtraArgs = @(),

  [string]$TargetDir = "",

  [string]$ManifestPath = "apps/tauri/src-tauri/Cargo.toml",

  [switch]$SelfTest,

  [switch]$CheckTargetDir
)

$ErrorActionPreference = "Stop"

# ASCII-only source (G-315): this file must parse identically under PowerShell 5.1.

function Get-RepoRoot {
  return (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
}

function ConvertTo-NormalizedDirPath {
  # Normalise so the printed receipt and cargo's own view agree, and so the
  # llama OUT_DIR hash is stable for the same logical directory.
  param([string]$Value)
  $full = [System.IO.Path]::GetFullPath($Value)
  return $full.TrimEnd('\', '/')
}

function Get-ConfigBuildTargetDir {
  # Minimal reader for `[build] target-dir` in a cargo config file. Reads ONLY
  # the [build] table: a double-quoted basic string has its escaped backslashes
  # unescaped, a single-quoted literal string is taken verbatim. Returns "" when
  # the table or the key is absent.
  param([string]$ConfigPath)
  $inBuild = $false
  $result = ""
  foreach ($line in @(Get-Content -LiteralPath $ConfigPath)) {
    $trimmed = $line.Trim()
    if ($trimmed -match '^\[(.+)\]\s*(#.*)?$') {
      $inBuild = ($Matches[1].Trim() -eq "build")
      continue
    }
    if (-not $inBuild) { continue }
    if ($trimmed -match '^target-dir\s*=\s*"((?:[^"\\]|\\.)*)"') {
      $result = $Matches[1] -replace '\\\\', '\'
      continue
    }
    if ($trimmed -match "^target-dir\s*=\s*'([^']*)'") {
      $result = $Matches[1]
      continue
    }
  }
  return $result
}

function Resolve-DefaultTargetDir {
  # Mirrors cargo's documented config-discovery rule for the DEFAULT target dir:
  # from the manifest's directory walk up the ancestors and read [build]
  # target-dir from the NEAREST .cargo/config.toml (else .cargo/config) that
  # DEFINES the key -- cargo merges ancestor config files, so a closer config
  # without the key does not cancel an outer definition. A relative value is
  # resolved against the parent directory of .cargo (cargo's config-relative
  # rule); an absolute value passes through. No defining config anywhere above
  # falls back to <manifest dir>/target (cargo's own workspace-root default).
  # Returns @{ Path = <absolute>; Source = <config|fallback> }.
  param([string]$ManifestDir)
  $start = [System.IO.Path]::GetFullPath($ManifestDir)
  $dir = $start
  while ($true) {
    $found = $null
    foreach ($name in @("config.toml", "config")) {
      $candidate = Join-Path (Join-Path $dir ".cargo") $name
      if (Test-Path -LiteralPath $candidate -PathType Leaf) { $found = $candidate; break }
    }
    if ($null -ne $found) {
      $value = Get-ConfigBuildTargetDir -ConfigPath $found
      if (-not [string]::IsNullOrWhiteSpace($value)) {
        $resolved = $value
        if (-not [System.IO.Path]::IsPathRooted($resolved)) {
          # cargo's config-relative rule: relative to the parent of .cargo.
          $resolved = Join-Path $dir $resolved
        }
        return @{ Path = (ConvertTo-NormalizedDirPath $resolved); Source = "config" }
      }
      # This config defines no [build] target-dir: keep climbing, because cargo
      # merges ancestor config files and a nearer file without the key leaves
      # an outer definition in effect.
    }
    $parent = Split-Path -Path $dir -Parent
    if ([string]::IsNullOrEmpty($parent) -or $parent -eq $dir) { break }
    $dir = $parent
  }
  return @{ Path = (ConvertTo-NormalizedDirPath (Join-Path $start "target")); Source = "fallback" }
}

function Resolve-TargetDir {
  # Returns @{ Path = <absolute>; Source = <config|fallback|argument> }.
  # An explicit -TargetDir wins over config discovery, is anchored at the repo
  # root when relative, and is NEVER rewritten or remapped onto anything else.
  param([string]$Requested, [string]$RepoRoot, [string]$ManifestDir)
  if (-not [string]::IsNullOrWhiteSpace($Requested)) {
    $value = $Requested
    if (-not [System.IO.Path]::IsPathRooted($value)) {
      $value = Join-Path $RepoRoot $value
    }
    return @{ Path = (ConvertTo-NormalizedDirPath $value); Source = "argument" }
  }
  return (Resolve-DefaultTargetDir -ManifestDir $ManifestDir)
}

function Test-SharedTargetDir {
  # TRUE iff the resolved directory IS the config-discovery shared default.
  param([string]$ResolvedPath, [string]$ManifestDir)
  $shared = (Resolve-DefaultTargetDir -ManifestDir $ManifestDir).Path
  return ($ResolvedPath -eq $shared)
}

function New-CargoArgList {
  # The ONE place the argument vector is built. Pure: no I/O, no execution --
  # which is what makes it directly testable.
  param(
    [string]$Verb,
    [string]$ManifestPath,
    [string]$TargetDir,
    [string[]]$ExtraArgs
  )
  $head = @($Verb)
  if ($Verb -eq "nextest") {
    # `cargo nextest run` is the CI runner; the verb the caller names is the
    # subcommand family, not the literal argv[1].
    $head = @("nextest", "run")
  }
  # NOT `$args`: that is a PowerShell automatic variable and shadowing it invites
  # a silent misbind.
  $built = @()
  $built += $head
  $built += @("--manifest-path", $ManifestPath)
  $built += @("--locked")
  $built += @("--target-dir", $TargetDir)
  if ($ExtraArgs) { $built += $ExtraArgs }
  return $built
}

function ConvertFrom-ExtraArgs {
  # `powershell -File` does not deliver an array: it hands the whole argument
  # through as ONE string, so `-ExtraArgs '--','-D','warnings'` arrives as
  # "--,-D,warnings" and would be passed to cargo as a single nonsense token.
  # (The same shape the skill documents for -EnvVar: "repeated flags are NOT
  # reliable under powershell -File".) Split on commas so the comma form works
  # from a shell AND an already-array caller still works unchanged.
  # A value that needs a literal comma is not expressible -- the one documented
  # tradeoff, and no cargo selection flag we support needs one.
  param([string[]]$Raw)
  $out = @()
  foreach ($item in @($Raw)) {
    if ([string]::IsNullOrEmpty($item)) { continue }
    foreach ($piece in $item.Split(',')) {
      if ($piece -ne "") { $out += $piece }
    }
  }
  return $out
}

function Test-OwnedFlagOverride {
  # Refuse caller-supplied flags this wrapper must not let through.
  #
  # Two classes, both matched on the flag TOKEN (so `--flag=x` is caught too):
  #   1. OWNED -- target-dir/manifest-path/locked are the wrapper's whole job; a
  #      caller override would silently defeat it.
  #   2. ESCAPE -- flags that reconfigure the BUILD itself rather than select
  #      what to build. `--config` can set `build.rustflags` or a
  #      `target.<triple>.runner`, which is a documented way to make cargo
  #      execute an arbitrary program; `-Z` admits unstable equivalents. This
  #      wrapper exists to run a build, never to run caller-supplied code.
  param([string[]]$ExtraArgs)
  $refused = @("--target-dir", "--manifest-path", "--locked", "--config", "--runner")
  $hits = @()
  foreach ($a in @($ExtraArgs)) {
    # `-Z` takes its value attached (`-Zunstable-options`) or detached (`-Z x`),
    # so match the prefix rather than an exact token plus '='.
    if ($a -eq "-Z" -or $a.StartsWith("-Z")) { $hits += $a; continue }
    foreach ($o in $refused) {
      if ($a -eq $o -or $a.StartsWith($o + "=")) { $hits += $a }
    }
  }
  return $hits
}

function Find-AncestorTargetDirConfig {
  # SELF-TEST ONLY expectation probe: locates the nearest ancestor cargo config
  # file that DEFINES [build] target-dir, walking up from a start directory so
  # the expectation for the real repo is DERIVED from the discovery rule (it
  # holds from the main checkout AND from a worktree below it). It answers
  # WHETHER a config defines the key, never what value it resolves to -- the
  # resolver under test is what resolves it.
  param([string]$StartDir)
  $dir = [System.IO.Path]::GetFullPath($StartDir)
  while ($true) {
    foreach ($name in @("config.toml", "config")) {
      $candidate = Join-Path (Join-Path $dir ".cargo") $name
      if (Test-Path -LiteralPath $candidate -PathType Leaf) {
        if (-not [string]::IsNullOrWhiteSpace((Get-ConfigBuildTargetDir -ConfigPath $candidate))) {
          return $candidate
        }
        break
      }
    }
    $parent = Split-Path -Path $dir -Parent
    if ([string]::IsNullOrEmpty($parent) -or $parent -eq $dir) { break }
    $dir = $parent
  }
  return $null
}

function Invoke-SelfTest {
  $failures = @()

  $repo = Get-RepoRoot
  $manifestDir = Join-Path $repo (Join-Path "apps" (Join-Path "tauri" "src-tauri"))

  # Config-discovery default pins, over controlled fixtures. The fixtures live
  # under the system temp dir, which no repo .cargo config sits above unless the
  # host carries its own $HOME/.cargo/config.toml (handled below).
  $fixtureRoot = Join-Path ([System.IO.Path]::GetTempPath()) ("fredo-cargo-isolated-selftest-" + [guid]::NewGuid().ToString("N"))
  New-Item -ItemType Directory -Path $fixtureRoot -Force | Out-Null
  try {
    # (a) a RELATIVE [build] target-dir resolves against the parent directory of
    # .cargo (cargo's config-relative rule), NOT against the manifest's own dir.
    $fxRel = Join-Path $fixtureRoot "fx-rel"
    $fxRelCargo = Join-Path $fxRel ".cargo"
    $fxRelManifestDir = Join-Path $fxRel "apps\tauri\src-tauri"
    New-Item -ItemType Directory -Path $fxRelCargo -Force | Out-Null
    New-Item -ItemType Directory -Path $fxRelManifestDir -Force | Out-Null
    Set-Content -LiteralPath (Join-Path $fxRelCargo "config.toml") -Value "[build]`ntarget-dir = `"apps/tauri/src-tauri/target`"" -Encoding ASCII
    $expectedRel = Join-Path $fxRel "apps\tauri\src-tauri\target"
    $gotRel = Resolve-DefaultTargetDir -ManifestDir $fxRelManifestDir
    if ($gotRel.Path -ne $expectedRel) {
      $failures += "fixture relative config: resolved '$($gotRel.Path)', expected '$expectedRel'"
    }
    if ($gotRel.Source -ne "config") {
      $failures += "fixture relative config: source '$($gotRel.Source)', expected 'config'"
    }

    # (a2) a WORKTREE below the config root (no .cargo of its own) climbs to the
    # config root's config and resolves the SAME shared absolute directory.
    $fxWt = Join-Path $fixtureRoot "fx-wt"
    $fxWtCargo = Join-Path $fxWt ".cargo"
    $fxWtManifestDir = Join-Path $fxWt ".worktrees\wt1\apps\tauri\src-tauri"
    New-Item -ItemType Directory -Path $fxWtCargo -Force | Out-Null
    New-Item -ItemType Directory -Path $fxWtManifestDir -Force | Out-Null
    Set-Content -LiteralPath (Join-Path $fxWtCargo "config.toml") -Value "[build]`ntarget-dir = `"apps/tauri/src-tauri/target`"" -Encoding ASCII
    $expectedWt = Join-Path $fxWt "apps\tauri\src-tauri\target"
    $gotWt = Resolve-DefaultTargetDir -ManifestDir $fxWtManifestDir
    if ($gotWt.Path -ne $expectedWt) {
      $failures += "fixture worktree climb: resolved '$($gotWt.Path)', expected '$expectedWt'"
    }
    if ($gotWt.Source -ne "config") {
      $failures += "fixture worktree climb: source '$($gotWt.Source)', expected 'config'"
    }

    # (b) an ABSOLUTE config value passes through unchanged.
    $fxAbs = Join-Path $fixtureRoot "fx-abs"
    $fxAbsCargo = Join-Path $fxAbs ".cargo"
    $fxAbsManifestDir = Join-Path $fxAbs "apps\tauri\src-tauri"
    $fxAbsTarget = Join-Path $fxAbs "elsewhere\tgt"
    New-Item -ItemType Directory -Path $fxAbsCargo -Force | Out-Null
    New-Item -ItemType Directory -Path $fxAbsManifestDir -Force | Out-Null
    Set-Content -LiteralPath (Join-Path $fxAbsCargo "config.toml") -Value ("[build]`ntarget-dir = '" + $fxAbsTarget + "'") -Encoding ASCII
    $gotAbs = Resolve-DefaultTargetDir -ManifestDir $fxAbsManifestDir
    if ($gotAbs.Path -ne $fxAbsTarget) {
      $failures += "fixture absolute config: resolved '$($gotAbs.Path)', expected '$fxAbsTarget'"
    }
    if ($gotAbs.Source -ne "config") {
      $failures += "fixture absolute config: source '$($gotAbs.Source)', expected 'config'"
    }

    # (a3) MERGED ANCESTOR CONFIGS (this repo's exact shape): a worktree carries
    # a nearer config that defines NO [build] target-dir while the repo root's
    # config defines it -- the outer definition stays in effect and resolves
    # against the OUTER config root, not against the worktree.
    $fxMerge = Join-Path $fixtureRoot "fx-merge"
    $fxMergeCargo = Join-Path $fxMerge ".cargo"
    $fxMergeManifestDir = Join-Path $fxMerge ".worktrees\wt2\apps\tauri\src-tauri"
    $fxMergeInnerCargo = Join-Path $fxMergeManifestDir ".cargo"
    New-Item -ItemType Directory -Path $fxMergeCargo -Force | Out-Null
    New-Item -ItemType Directory -Path $fxMergeInnerCargo -Force | Out-Null
    Set-Content -LiteralPath (Join-Path $fxMergeCargo "config.toml") -Value "[build]`ntarget-dir = `"apps/tauri/src-tauri/target`"" -Encoding ASCII
    Set-Content -LiteralPath (Join-Path $fxMergeInnerCargo "config.toml") -Value "[http]`ncheck-revoke = false`n`n[build]`n" -Encoding ASCII
    $expectedMerge = Join-Path $fxMerge "apps\tauri\src-tauri\target"
    $gotMerge = Resolve-DefaultTargetDir -ManifestDir $fxMergeManifestDir
    if ($gotMerge.Path -ne $expectedMerge) {
      $failures += "fixture merged ancestors: resolved '$($gotMerge.Path)', expected '$expectedMerge'"
    }
    if ($gotMerge.Source -ne "config") {
      $failures += "fixture merged ancestors: source '$($gotMerge.Source)', expected 'config'"
    }

    # (c) NO ancestor config DEFINES [build] target-dir -> fallback to
    # <manifest dir>/target (cargo's own workspace-root default). Asserted
    # whenever this host has no defining config above the temp dir; a host that
    # carries one (e.g. $HOME/.cargo/config.toml setting target-dir) makes the
    # fallback unreachable by cargo's own rule, and the leg says so.
    $fxNone = Join-Path $fixtureRoot "fx-none"
    $fxNoneManifestDir = Join-Path $fxNone "apps\tauri\src-tauri"
    New-Item -ItemType Directory -Path $fxNoneManifestDir -Force | Out-Null
    $definingAbove = Find-AncestorTargetDirConfig -StartDir $fxNoneManifestDir
    if ($null -eq $definingAbove) {
      $expectedNone = Join-Path $fxNoneManifestDir "target"
      $gotNone = Resolve-DefaultTargetDir -ManifestDir $fxNoneManifestDir
      if ($gotNone.Path -ne $expectedNone) {
        $failures += "fixture no-config fallback: resolved '$($gotNone.Path)', expected '$expectedNone'"
      }
      if ($gotNone.Source -ne "fallback") {
        $failures += "fixture no-config fallback: source '$($gotNone.Source)', expected 'fallback'"
      }
    } else {
      Write-Output ("SELFTEST NOTE: fallback leg not reachable on this host (an ancestor cargo config defines [build] target-dir at '" + $definingAbove + "').")
    }
  } finally {
    if (Test-Path -LiteralPath $fixtureRoot) {
      Remove-Item -LiteralPath $fixtureRoot -Recurse -Force
    }
  }

  # (d) the ACTUAL repo's default is the converged shared directory. The
  # expectation is DERIVED from the config-discovery rule (the root of the
  # nearest ancestor cargo config that DEFINES target-dir, found by an
  # ancestor walk from the manifest's directory), so the pin holds from the
  # main checkout AND from any worktree checked out below it.
  $realDefault = Resolve-DefaultTargetDir -ManifestDir $manifestDir
  $definingConfig = Find-AncestorTargetDirConfig -StartDir $manifestDir
  if ($null -ne $definingConfig) {
    $configRoot = Split-Path -Path (Split-Path -Path $definingConfig -Parent) -Parent
    $expectedReal = Join-Path $configRoot "apps\tauri\src-tauri\target"
  } else {
    $expectedReal = Join-Path $manifestDir "target"
  }
  if ($realDefault.Path -ne $expectedReal) {
    $failures += "repo default target dir is '$($realDefault.Path)', expected '$expectedReal'"
  }
  if (-not [System.IO.Path]::IsPathRooted($realDefault.Path)) {
    $failures += "repo default target dir is not absolute: '$($realDefault.Path)'"
  }
  # Stability is the property the engine cache depends on: two resolutions of the
  # same logical dir must be byte-identical.
  if ((Resolve-DefaultTargetDir -ManifestDir $manifestDir).Path -ne $realDefault.Path) {
    $failures += "target dir resolution is not stable across calls"
  }

  # (e) the escape hatch: an explicit -TargetDir resolves UNCHANGED, is labelled
  # 'argument', and is reported as NOT the shared default. CONTROL: the resolved
  # default IS reported as the shared default.
  $escape = Resolve-TargetDir -Requested "C:\somewhere\tgt" -RepoRoot $repo -ManifestDir $manifestDir
  if ($escape.Path -ne "C:\somewhere\tgt") {
    $failures += "escape hatch -TargetDir was remapped to '$($escape.Path)'"
  }
  if ($escape.Source -ne "argument") {
    $failures += "escape hatch -TargetDir source is '$($escape.Source)', expected 'argument'"
  }
  if (Test-SharedTargetDir -ResolvedPath $escape.Path -ManifestDir $manifestDir) {
    $failures += "escape hatch directory was reported as the shared default (TARGET_DIR_SHARED would read TRUE)"
  }
  if (-not (Test-SharedTargetDir -ResolvedPath $realDefault.Path -ManifestDir $manifestDir)) {
    $failures += "the default target dir was NOT reported as the shared default (TARGET_DIR_SHARED would read FALSE)"
  }
  $escapeTrailing = Resolve-TargetDir -Requested "C:\somewhere\tgt\" -RepoRoot $repo -ManifestDir $manifestDir
  if ($escapeTrailing.Path -ne "C:\somewhere\tgt") {
    $failures += "trailing separator was not trimmed: '$($escapeTrailing.Path)'"
  }
  # A relative -TargetDir is anchored at the repo root (unchanged behaviour) and
  # is still an argument, not silently remapped onto the shared default.
  $relativeEscape = Resolve-TargetDir -Requested ".opencode/state/cargo-target" -RepoRoot $repo -ManifestDir $manifestDir
  $expectedRelativeEscape = ConvertTo-NormalizedDirPath (Join-Path $repo ".opencode/state/cargo-target")
  if ($relativeEscape.Path -ne $expectedRelativeEscape) {
    $failures += "relative -TargetDir resolved '$($relativeEscape.Path)', expected '$expectedRelativeEscape'"
  }
  if ($relativeEscape.Source -ne "argument") {
    $failures += "relative -TargetDir source is '$($relativeEscape.Source)', expected 'argument'"
  }

  # Argument-vector construction, verb by verb.
  $cases = @(
    @{ Verb = "check";   Expected = @("check", "--manifest-path", "m.toml", "--locked", "--target-dir", "C:\t") },
    @{ Verb = "nextest"; Expected = @("nextest", "run", "--manifest-path", "m.toml", "--locked", "--target-dir", "C:\t") },
    @{ Verb = "clippy";  Expected = @("clippy", "--manifest-path", "m.toml", "--locked", "--target-dir", "C:\t", "--", "-D", "warnings") }
  )
  foreach ($c in $cases) {
    $extra = @()
    if ($c.Verb -eq "clippy") { $extra = @("--", "-D", "warnings") }
    $got = New-CargoArgList -Verb $c.Verb -ManifestPath "m.toml" -TargetDir "C:\t" -ExtraArgs $extra
    if (($got -join " ") -ne ($c.Expected -join " ")) {
      $failures += "argv for $($c.Verb) is '$($got -join ' ')', expected '$($c.Expected -join ' ')'"
    }
  }

  # A harness separator must stay LAST, or cargo passes it to clippy as a path.
  $argv = New-CargoArgList -Verb "clippy" -ManifestPath "m.toml" -TargetDir "C:\t" -ExtraArgs @("--", "-D", "warnings")
  if ($argv[-1] -ne "warnings") { $failures += "extra args are not appended after the owned flags" }

  # Owned-flag overrides are refused (both separated and '=' forms).
  foreach ($bad in @(@("--target-dir", "x"), @("--locked"), @("--manifest-path=x"))) {
    if ((Test-OwnedFlagOverride -ExtraArgs $bad).Count -eq 0) {
      $failures += "owned-flag override not refused: $($bad -join ' ')"
    }
  }
  # Build-reconfiguring (arbitrary-runner) flags are refused -- this is the seam
  # that would turn a build wrapper into a run-arbitrary-code primitive.
  foreach ($bad in @(@("--config"), @("--config=x.toml"), @("-Zunstable"), @("--runner", "x"))) {
    if ((Test-OwnedFlagOverride -ExtraArgs $bad).Count -eq 0) {
      $failures += "build-reconfiguring flag not refused: $($bad -join ' ')"
    }
  }
  # CONTROL: an ordinary extra arg is NOT refused, or the guard would refuse
  # every clippy run. Same for the selection args the QA suites actually use.
  foreach ($ok in @(@("--", "-D", "warnings"), @("--lib"), @("-p", "fredo"), @("--", "--test-threads=1"), @("-E", "test(foo)"))) {
    if ((Test-OwnedFlagOverride -ExtraArgs $ok).Count -ne 0) {
      $failures += "an ordinary extra arg was wrongly refused: $($ok -join ' ')"
    }
  }

  # The comma form `powershell -File` delivers must normalise to discrete tokens,
  # and a refused flag smuggled inside it must STILL be caught (the ordering the
  # entry path depends on).
  $comma = ConvertFrom-ExtraArgs -Raw @("--,-D,warnings")
  if (($comma -join "|") -ne "--|-D|warnings") {
    $failures += ("comma form did not normalise: " + ($comma -join "|"))
  }
  $smuggled = ConvertFrom-ExtraArgs -Raw @("--config,x.toml")
  if ((Test-OwnedFlagOverride -ExtraArgs $smuggled).Count -eq 0) {
    $failures += "a refused flag inside the comma form was not caught after normalisation"
  }
  # CONTROL: an already-array caller passes through unchanged.
  $arrayForm = ConvertFrom-ExtraArgs -Raw @("--", "-D", "warnings")
  if (($arrayForm -join "|") -ne "--|-D|warnings") {
    $failures += ("array form was mangled by normalisation: " + ($arrayForm -join "|"))
  }

  # Presence check only: the self-test must not spawn a real build (it would be
  # slow and would touch a target dir). Resolving the command proves PATH wiring;
  # the entry path's own run is what proves propagation.
  $cargo = Get-Command cargo -ErrorAction SilentlyContinue
  if ($null -eq $cargo) {
    Write-Output "SELFTEST NOTE: cargo is not on PATH -- resolution/argv logic still asserted."
  }

  if ($failures.Count -gt 0) {
    foreach ($f in $failures) { Write-Output ("SELFTEST FAIL: " + $f) }
    Write-Output "SELFTEST: FAIL"
    exit 3
  }
  Write-Output "SELFTEST: PASS (config-discovery default, escape hatch, argv, owned-flag refusals + control)"
  exit 0
}

if ($SelfTest) { Invoke-SelfTest }

$repoRoot = Get-RepoRoot

if (-not $CheckTargetDir) {
  if ([string]::IsNullOrWhiteSpace($Verb)) {
    Write-Output "ERROR: -Verb is required (check|clippy|test|nextest|build)."
    exit 2
  }
}

$resolvedManifest = $ManifestPath
if (-not [System.IO.Path]::IsPathRooted($resolvedManifest)) {
  $resolvedManifest = Join-Path $repoRoot $resolvedManifest
}
if (-not (Test-Path -LiteralPath $resolvedManifest -PathType Leaf)) {
  Write-Output ("ERROR: manifest not found: " + $resolvedManifest)
  exit 2
}
$manifestDir = Split-Path -Path $resolvedManifest -Parent

if ($CheckTargetDir) {
  # Divergence check: no build. The wrapper's resolved directory (the DEFAULT with
  # no -TargetDir) against cargo's OWN resolved target_directory.
  if ($null -eq (Get-Command cargo -ErrorAction SilentlyContinue)) {
    Write-Output "ERROR: cargo is not on PATH."
    exit 1
  }
  $wrapperResolved = Resolve-TargetDir -Requested $TargetDir -RepoRoot $repoRoot -ManifestDir $manifestDir
  $wrapperDir = $wrapperResolved.Path
  Write-Output ("TARGET_DIR_WRAPPER=" + $wrapperDir)

  # Cargo's own value, read the way a plain invocation from the manifest's
  # directory sees it: CWD set to the manifest's directory, so cargo's config
  # discovery (and any CARGO_TARGET_DIR override) decides.
  Push-Location -LiteralPath $manifestDir
  try {
    $metaLines = & cargo metadata --format-version 1 --no-deps --manifest-path $resolvedManifest
    $metaCode = $LASTEXITCODE
  } finally {
    Pop-Location
  }
  if ($null -eq $metaCode) { $metaCode = 0 }
  if ($metaCode -ne 0) {
    Write-Output ("ERROR: cargo metadata failed (exit " + $metaCode + ").")
    exit 1
  }
  $metaText = ($metaLines -join "`n")
  $metadata = $null
  try {
    $metadata = $metaText | ConvertFrom-Json
  } catch {
    $metadata = $null
  }
  if ($null -eq $metadata -or [string]::IsNullOrWhiteSpace([string]$metadata.target_directory)) {
    Write-Output "ERROR: cargo metadata did not report a target_directory."
    exit 1
  }
  $cargoDir = ConvertTo-NormalizedDirPath ([string]$metadata.target_directory)
  Write-Output ("TARGET_DIR_CARGO=" + $cargoDir)

  if ($wrapperDir -eq $cargoDir) {
    Write-Output "TARGET_DIR_CHECK=PASS"
    exit 0
  }
  Write-Output ("TARGET_DIR_MISMATCH wrapper=" + $wrapperDir + " cargo=" + $cargoDir)
  Write-Output "TARGET_DIR_CHECK=MISMATCH"
  exit 4
}

# Normalise the comma form `powershell -File` delivers as one string, THEN check
# for refused flags -- checking before normalisation would miss "--config,x".
$ExtraArgs = ConvertFrom-ExtraArgs -Raw $ExtraArgs

$overrides = Test-OwnedFlagOverride -ExtraArgs $ExtraArgs
if ($overrides.Count -gt 0) {
  Write-Output ("ERROR: -ExtraArgs may not set " + ($overrides -join ", ") + " -- this wrapper owns --target-dir/--manifest-path/--locked and refuses --config/-Z/--runner.")
  exit 2
}

$resolved = Resolve-TargetDir -Requested $TargetDir -RepoRoot $repoRoot -ManifestDir $manifestDir
$resolvedTarget = $resolved.Path
$sharedFlag = "FALSE"
if (Test-SharedTargetDir -ResolvedPath $resolvedTarget -ManifestDir $manifestDir) { $sharedFlag = "TRUE" }
$argv = New-CargoArgList -Verb $Verb -ManifestPath $resolvedManifest -TargetDir $resolvedTarget -ExtraArgs $ExtraArgs

Write-Output ("CARGO_VERB=" + $Verb)
Write-Output ("TARGET_DIR=" + $resolvedTarget)
Write-Output ("TARGET_DIR_SOURCE=" + $resolved.Source)
Write-Output ("TARGET_DIR_SHARED=" + $sharedFlag)
Write-Output ("CARGO_ARGV=cargo " + ($argv -join " "))

if ($null -eq (Get-Command cargo -ErrorAction SilentlyContinue)) {
  Write-Output "ERROR: cargo is not on PATH."
  Write-Output "EXITCODE=error"
  exit 1
}

# Call operator with a discrete array: no shell re-parsing, so no argument in
# ExtraArgs can be interpreted as a second command. cargo is a synchronous build
# tool (not a long-lived GUI child), so inheriting the console is correct here.
& cargo @argv
$code = $LASTEXITCODE
if ($null -eq $code) { $code = 0 }
Write-Output ("EXITCODE=" + $code)
exit $code
