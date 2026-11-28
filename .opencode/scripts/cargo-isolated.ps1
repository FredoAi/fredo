#!/usr/bin/env pwsh
<#
.SYNOPSIS
  Run a CI-parity cargo verb against an out-of-tree target directory, so a Rust
  leg succeeds while the live dev instance is up.

.DESCRIPTION
  The running `fredo.exe` keeps `target\debug\ggml-base.dll` mapped, so any cargo
  invocation that must rewrite that artefact fails with `os error 32` (the file is
  in use). Because the dev env launches from the shared target dir, that is the
  default dir a bare `cargo test`/`cargo build` (and, where it must touch the same
  artefacts, `cargo check`) reaches. The failure LOOKS like a broken build and
  reads as a product defect if the caller has not met it before; it is an
  artefact lock, not a compile or test failure.

  This wrapper points cargo at a target directory the running app does not hold.
  That is the whole job. It adds no behaviour to cargo, never mutates the tree,
  and never takes a free-form command string.

  WHY THE DEFAULT IS SHARED AND PERSISTENT
  ----------------------------------------
  `llama-cpp-sys-4`'s build.rs keys its expensive CMake/Vulkan cache on a hash of
  OUT_DIR (`%LOCALAPPDATA%\llcb\<hash>`; see the rationale in `.cargo/config.toml`).
  A target dir that changes per issue therefore hashes differently every time and
  re-pays the full engine build. The ONE fixed default below hashes identically on
  every run, so the cache is paid once and reused across specs. A per-issue
  `-TargetDir .opencode/tmp/<N>/buildtgt` re-pays it every issue -- prefer the
  default.

  CONCURRENCY
  -----------
  Two concurrent cargo runs on the same target dir serialise on cargo's own
  artifact lock ("Blocking waiting for file lock on artifact directory"). That is
  a WAIT, not a failure, and it is the deliberate cost of the cache reuse above
  (the shared-target serialisation finding, M10). Use `-TargetDir` for a genuinely
  parallel leg.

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
  Absolute, or relative to the repo root. Default:
  `<repo>/.opencode/state/cargo-target` (gitignored, and stable so the engine
  cache is reused).

.PARAMETER ManifestPath
  Default `apps/tauri/src-tauri/Cargo.toml`. Passed explicitly so the wrapper is
  correct regardless of the caller's working directory.

.EXAMPLE
  powershell -File .opencode/scripts/cargo-isolated.ps1 -Verb check

.EXAMPLE
  powershell -File .opencode/scripts/cargo-isolated.ps1 -Verb clippy -ExtraArgs '--,-D,warnings'
  # -> CARGO_VERB=clippy
  #    TARGET_DIR=C:\Code\fredo\.opencode\state\cargo-target
  #    EXITCODE=0

.NOTES
  Exit codes: the cargo verb's own code on a real run; 2 = refused by this
  wrapper (bad verb, owned-flag override, bad manifest); 1 = cargo could not be
  launched; 3 = -SelfTest failure.
  Read-only with respect to the repo except for the target directory cargo writes.
#>
param(
  [ValidateSet("check", "clippy", "test", "nextest", "build")]
  [string]$Verb,

  [string[]]$ExtraArgs = @(),

  [string]$TargetDir = "",

  [string]$ManifestPath = "apps/tauri/src-tauri/Cargo.toml",

  [switch]$SelfTest
)

$ErrorActionPreference = "Stop"

# ASCII-only source (G-315): this file must parse identically under PowerShell 5.1.

function Get-RepoRoot {
  return (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
}

function Resolve-TargetDir {
  param([string]$Requested, [string]$RepoRoot)
  $value = $Requested
  if ([string]::IsNullOrWhiteSpace($value)) {
    $value = ".opencode/state/cargo-target"
  }
  if (-not [System.IO.Path]::IsPathRooted($value)) {
    $value = Join-Path $RepoRoot $value
  }
  # Normalise so the printed receipt and cargo's own view agree, and so the
  # llama OUT_DIR hash is stable for the same logical directory.
  $full = [System.IO.Path]::GetFullPath($value)
  return $full.TrimEnd('\', '/')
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

function Invoke-SelfTest {
  $failures = @()

  $repo = Get-RepoRoot
  $default = Resolve-TargetDir -Requested "" -RepoRoot $repo
  $expectedDefault = Join-Path $repo (".opencode" + [System.IO.Path]::DirectorySeparatorChar + "state" + [System.IO.Path]::DirectorySeparatorChar + "cargo-target")
  if ($default -ne $expectedDefault) {
    $failures += "default target dir is '$default', expected '$expectedDefault'"
  }
  if (-not [System.IO.Path]::IsPathRooted($default)) {
    $failures += "default target dir is not absolute: '$default'"
  }
  # Stability is the property the engine cache depends on: two resolutions of the
  # same logical dir must be byte-identical.
  if ((Resolve-TargetDir -Requested ".opencode/state/cargo-target" -RepoRoot $repo) -ne $default) {
    $failures += "target dir resolution is not stable across calls"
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
  Write-Output "SELFTEST: PASS (resolution, argv, owned-flag refusals + control)"
  exit 0
}

if ($SelfTest) { Invoke-SelfTest }

if ([string]::IsNullOrWhiteSpace($Verb)) {
  Write-Output "ERROR: -Verb is required (check|clippy|test|nextest|build)."
  exit 2
}

$repoRoot = Get-RepoRoot
$resolvedManifest = $ManifestPath
if (-not [System.IO.Path]::IsPathRooted($resolvedManifest)) {
  $resolvedManifest = Join-Path $repoRoot $resolvedManifest
}
if (-not (Test-Path -LiteralPath $resolvedManifest -PathType Leaf)) {
  Write-Output ("ERROR: manifest not found: " + $resolvedManifest)
  exit 2
}

# Normalise the comma form `powershell -File` delivers as one string, THEN check
# for refused flags -- checking before normalisation would miss "--config,x".
$ExtraArgs = ConvertFrom-ExtraArgs -Raw $ExtraArgs

$overrides = Test-OwnedFlagOverride -ExtraArgs $ExtraArgs
if ($overrides.Count -gt 0) {
  Write-Output ("ERROR: -ExtraArgs may not set " + ($overrides -join ", ") + " -- this wrapper owns --target-dir/--manifest-path/--locked and refuses --config/-Z/--runner.")
  exit 2
}

$resolvedTarget = Resolve-TargetDir -Requested $TargetDir -RepoRoot $repoRoot
$argv = New-CargoArgList -Verb $Verb -ManifestPath $resolvedManifest -TargetDir $resolvedTarget -ExtraArgs $ExtraArgs

Write-Output ("CARGO_VERB=" + $Verb)
Write-Output ("TARGET_DIR=" + $resolvedTarget)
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
