#!/usr/bin/env pwsh
<#
.SYNOPSIS
  Reclaim stale intermediate Rust build state from the live cargo target dirs by
  FINGERPRINT INTERSECTION -- never by file age -- dry-run by default.

.DESCRIPTION
  A cargo target dir accumulates `deps/` artefacts for units whose fingerprint
  entry in `.fingerprint/` no longer exists. No build will ever read those files
  again, so they are pure dead weight on a checkout whose target dirs are shared
  by every git worktree of this repo (see the rationale in `.cargo/config.toml`).

  THE IDENTIFICATION RULE IS THE WHOLE POINT
  ------------------------------------------
  A `deps/` file is STALE iff its `<stem>-<16hex>` unit hash has NO matching
  `.fingerprint/<pkg>-<same hash>/` directory. The artefact hash and the
  fingerprint-directory hash are the SAME value. Measured real pairs:

      deps/telemetry_domain-50a29b0bd09f1e76.d
      deps/libtelemetry_domain-50a29b0bd09f1e76.rlib
        -> .fingerprint/telemetry-domain-50a29b0bd09f1e76/

  i.e. the crate name's underscores become hyphens in the fingerprint directory
  name, and cargo's `lib` prefix on an rlib/rmeta name is not part of the crate
  name. The HASH is the authoritative key: a file is spared whenever a
  fingerprint directory carries its hash, because sparing a stale file is safe
  and deleting a live one is not.

  File mtimes are NEVER read for classification. An age rule is the obvious
  wrong answer, and the `-SelfTest` model control proves the difference: with the
  orphan NEWER and the live artefact OLDER, an age rule proposes the LIVE
  artefact and spares the ORPHAN -- exactly the opposite of the correct answer.

  WHAT IS NEVER TOUCHED
  ---------------------
  `build/` (the llama-cpp-sys OUT_DIR / CMake tree, whose rebuild costs ~30 min),
  `.fingerprint/` (the oracle this rule reads), and every artefact directly under
  `<dir>/<profile>/` (fredo.exe, fredo_lib.lib, the ggml-*.dll payload, and the
  root-level hardlinks). Only `deps/` and `incremental/` are candidates.

  `incremental/` is cargo's incremental-compilation cache: never needed for
  correctness and always regenerable, so it is measured and reclaimable in full.
  Its CONTENTS are removed and the directory itself is left in place.

  SAFETY
  ------
  Dry run is the default and `-Apply` is the ONLY deletion mode. A file another
  process holds open is REPORTED and SKIPPED -- never forced, never a process
  kill. `-Apply` refuses (exit 2, nothing deleted) while a `cargo`/`rustc`
  process runs. If the live fingerprint set is EMPTY while stale candidates
  exist, the rule has stopped matching: refuse (exit 2) and delete nothing
  rather than treating every artefact as stale.

  The classification is deterministic and reads only names plus the fingerprint
  set, so two dry runs with no build between them report identical numbers.

.PARAMETER DryRun
  The default mode. Explicit form of the default; mutually exclusive with -Apply.

.PARAMETER Apply
  The ONLY deletion mode. Deletes the stale `deps/` artefacts and the
  `incremental/` cache contents. Refuses while a build is in progress.

.PARAMETER TargetDir
  One or more target dir ROOT paths (the directory that contains `debug/`).
  Default: the two live dirs resolved from the main checkout's
  `.cargo/config.toml` -- the shared `apps/tauri/src-tauri/target` dir (now
  also cargo-isolated.ps1's default) and the legacy explicit escape-hatch dir
  `.opencode/state/cargo-target`. `powershell -File` delivers an array argument
  as ONE string, so from a shell pass them comma-separated:
  `-TargetDir 'C:\a\target,C:\b\target'`.

.PARAMETER Profile
  The cargo profile subdirectory under each target dir. Default `debug`.

.PARAMETER ReceiptPath
  Optional path for the JSON receipt. Default: the receipt goes to stdout.

.PARAMETER SelfTest
  Fixture-driven controls over the instrument itself (see the tail of this file).
  Touches no live artefact except the read-only non-vacuity leg.

.NOTES
  Exit codes:
    0 = completed (dry run or apply)
    1 = apply completed with unexpected delete errors
    2 = REFUSED / NOT MEASURED, nothing deleted: live fingerprint set empty while
        candidates exist, a build in progress under -Apply, conflicting mode args,
        no target dir exists, or a -SelfTest control failed.

  Receipt schema: "fredo.build-output-gc/1".
  ASCII-only and PowerShell 5.1 compatible by contract (G-315).
#>
param(
  [switch]$DryRun,
  [switch]$Apply,
  [string[]]$TargetDir = @(),
  [string]$Profile = "debug",
  [string]$ReceiptPath = "",
  [switch]$SelfTest
)

$ErrorActionPreference = "Stop"

# `$PROFILE` is a PowerShell automatic variable; the contract names this parameter
# `-Profile`, so bind it once into a local and use only the local below.
$script:ProfileName = "debug"
if (-not [string]::IsNullOrWhiteSpace($Profile)) { $script:ProfileName = $Profile }

$script:Rule = "fingerprint-intersection"
$script:Schema = "fredo.build-output-gc/1"
$script:SelfTestBuildSeam = "FREDO_GC_SIMULATE_BUILD"

# ---------------------------------------------------------------------------
# Path resolution
# ---------------------------------------------------------------------------

function Get-RepoRoot {
  # `.opencode/scripts/<this file>` -> repo root.
  return (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
}

function Get-MainCheckoutRoot {
  <#
    The live target dirs belong to the MAIN checkout: `.cargo/config.toml` is
    gitignored and deliberately NOT carried by a worktree, so every worktree
    resolves it from the main checkout and lands on the same absolute target dir
    (`.cargo/config.toml` lines 21-33). A worktree root therefore has no
    `.cargo/config.toml` of its own; walk up until one is found.

    Deliberately no `git` child process: the caller's sandbox may not grant one,
    and the answer is a file existence test.
  #>
  param([string]$Start)
  $dir = [System.IO.Path]::GetFullPath($Start)
  for ($i = 0; $i -lt 8; $i++) {
    $cfg = [System.IO.Path]::Combine($dir, ".cargo")
    $cfg = [System.IO.Path]::Combine($cfg, "config.toml")
    if ([System.IO.File]::Exists($cfg)) { return $dir }
    $parent = [System.IO.Path]::GetDirectoryName($dir)
    if ([string]::IsNullOrEmpty($parent) -or $parent -eq $dir) { break }
    $dir = $parent
  }
  return [System.IO.Path]::GetFullPath($Start)
}

function ConvertFrom-ListArg {
  # `powershell -File` delivers a [string[]] argument as ONE string, so a
  # comma-separated form has to be normalised back into discrete values.
  param([string[]]$Raw)
  $out = @()
  foreach ($item in @($Raw)) {
    if ([string]::IsNullOrEmpty($item)) { continue }
    foreach ($piece in $item.Split(',')) {
      $t = $piece.Trim()
      if ($t -ne "") { $out += $t }
    }
  }
  return $out
}

function Resolve-LiveTargetDirs {
  <#
    The two live dirs, derived from the product's own declarations rather than a
    hand-picked list:
      shared   = `[build] target-dir` in the main checkout's .cargo/config.toml
                 (now also cargo-isolated.ps1's default)
      isolated = the legacy explicit -TargetDir escape-hatch dir, kept covered
                 because hosts still hold output there
                 (`.opencode/state/cargo-target`)
    A `.cargo/config.toml` that cannot be read falls back to Cargo's own default
    for this repo (`apps/tauri/src-tauri/target`).
  #>
  param([string]$RepoRoot)
  $main = Get-MainCheckoutRoot -Start $RepoRoot
  $sharedRel = "apps/tauri/src-tauri/target"
  $cfg = [System.IO.Path]::Combine($main, ".cargo")
  $cfg = [System.IO.Path]::Combine($cfg, "config.toml")
  if ([System.IO.File]::Exists($cfg)) {
    try {
      $text = [System.IO.File]::ReadAllText($cfg)
      $m = [regex]::Match($text, '(?m)^\s*target-dir\s*=\s*"(?<v>[^"]+)"')
      if ($m.Success) { $sharedRel = $m.Groups['v'].Value }
    } catch { }
  }
  $shared = ($sharedRel -replace '/', '\')
  if (-not [System.IO.Path]::IsPathRooted($shared)) {
    $shared = [System.IO.Path]::Combine($main, $shared)
  }
  $isolated = [System.IO.Path]::Combine($main, ".opencode")
  $isolated = [System.IO.Path]::Combine($isolated, "state")
  $isolated = [System.IO.Path]::Combine($isolated, "cargo-target")
  $out = @()
  foreach ($p in @($shared, $isolated)) {
    $full = [System.IO.Path]::GetFullPath($p).TrimEnd('\', '/')
    if ($out -notcontains $full) { $out += $full }
  }
  return $out
}

function Resolve-TargetDirList {
  param([string[]]$Requested, [string]$RepoRoot)
  $list = ConvertFrom-ListArg -Raw $Requested
  if ($list.Count -eq 0) { return (Resolve-LiveTargetDirs -RepoRoot $RepoRoot) }
  $out = @()
  foreach ($p in $list) {
    $full = [System.IO.Path]::GetFullPath($p).TrimEnd('\', '/')
    if ($out -notcontains $full) { $out += $full }
  }
  return $out
}

# ---------------------------------------------------------------------------
# Measurement
# ---------------------------------------------------------------------------

function Get-TreeBytes {
  param([string]$Path)
  $total = [int64]0
  if (-not [System.IO.Directory]::Exists($Path)) { return $total }
  $stack = New-Object System.Collections.Stack
  $stack.Push($Path)
  while ($stack.Count -gt 0) {
    $dir = [string]$stack.Pop()
    $entries = $null
    try { $entries = [System.IO.Directory]::GetFileSystemEntries($dir) } catch { continue }
    foreach ($e in $entries) {
      if ([System.IO.Directory]::Exists($e)) {
        $stack.Push($e)
      } else {
        try { $total += (New-Object System.IO.FileInfo($e)).Length } catch { }
      }
    }
  }
  return $total
}

function Get-FingerprintHashes {
  <#
    The live set: every `.fingerprint/<pkg>-<16hex>/` directory, keyed by hash.
    A hash-only key is deliberate and fail-safe: a 64-bit collision would SPARE a
    stale artefact, never delete a live one.
  #>
  param([string]$DebugDir)
  $set = @{}
  $fpDir = [System.IO.Path]::Combine($DebugDir, ".fingerprint")
  if (-not [System.IO.Directory]::Exists($fpDir)) { return $set }
  $entries = $null
  try { $entries = [System.IO.Directory]::GetDirectories($fpDir) } catch { return $set }
  foreach ($e in $entries) {
    $name = [System.IO.Path]::GetFileName($e)
    $m = [regex]::Match($name, '^(?<pkg>.+)-(?<hash>[0-9a-f]{16})$')
    if ($m.Success) { $set[$m.Groups['hash'].Value] = $m.Groups['pkg'].Value }
  }
  return $set
}

function Get-DepsUnits {
  <#
    Every `deps/` file that carries a `<stem>-<16hex>` unit hash. A file with no
    unit hash (e.g. `fredo_lib.d`) is UNCLASSIFIABLE and is never a candidate:
    this script only deletes what it can positively identify as orphaned.
  #>
  param([string]$DepsDir)
  $units = @()
  if (-not [System.IO.Directory]::Exists($DepsDir)) { return $units }
  $files = $null
  try { $files = [System.IO.Directory]::GetFiles($DepsDir) } catch { return $units }
  foreach ($f in $files) {
    $name = [System.IO.Path]::GetFileName($f)
    # Cargo emits multi-dot artefact names on MSVC (`<crate>-<hash>.dll.exp`,
    # `<crate>-<hash>.dll.lib`), so the suffix is everything after the hash dot --
    # an anchored single-dot extension silently left 1227 of 4244 deps files
    # unclassified in the shared dir (measured 2026-12-09).
    $m = [regex]::Match($name, '^(?<stem>.+)-(?<hash>[0-9a-f]{16})\..+$')
    if (-not $m.Success) { continue }
    $bytes = [int64]0
    try { $bytes = (New-Object System.IO.FileInfo($f)).Length } catch { }
    $units += [pscustomobject]@{
      Path  = $f
      Name  = $name
      Stem  = $m.Groups['stem'].Value
      Hash  = $m.Groups['hash'].Value
      Bytes = $bytes
    }
  }
  return $units
}

function Measure-Dir {
  param([string]$Dir, [string]$ProfileName)
  $debugDir = [System.IO.Path]::Combine($Dir, $ProfileName)
  $result = [pscustomobject]@{
    path             = $Dir
    profile          = $ProfileName
    exists           = [System.IO.Directory]::Exists($debugDir)
    candidates       = @()
    liveUnits        = 0
    incrementalPath  = [System.IO.Path]::Combine($debugDir, "incremental")
    incrementalBytes = [int64]0
  }
  if (-not $result.exists) { return $result }
  $live = Get-FingerprintHashes -DebugDir $debugDir
  foreach ($u in (Get-DepsUnits -DepsDir ([System.IO.Path]::Combine($debugDir, "deps")))) {
    if ($live.ContainsKey($u.Hash)) { $result.liveUnits++ } else { $result.candidates += $u }
  }
  $result.incrementalBytes = Get-TreeBytes -Path $result.incrementalPath
  return $result
}

function Test-FileInUse {
  <#
    A file is in use when an exclusive open fails. This asks for FileShare.None,
    which conflicts with ANY existing handle, so it is the conservative reading:
    an uncertain file is reported and spared.
  #>
  param([string]$Path)
  if (-not [System.IO.File]::Exists($Path)) { return $false }
  $stream = $null
  try {
    $stream = [System.IO.File]::Open(
      $Path,
      [System.IO.FileMode]::Open,
      [System.IO.FileAccess]::Read,
      [System.IO.FileShare]::None)
    return $false
  } catch {
    return $true
  } finally {
    if ($null -ne $stream) { $stream.Dispose() }
  }
}

function Test-BuildInProgress {
  <#
    `-Apply` must never delete build state underneath a live compiler. The
    `FREDO_GC_SIMULATE_BUILD` environment variable is a SELF-TEST SEAM only: it is
    what lets the self-test drive the real refusal route in a fixture world
    (G-315 -- a control that only exercises the predicate proves nothing about
    reachability).
  #>
  if (-not [string]::IsNullOrEmpty($env:FREDO_GC_SIMULATE_BUILD)) { return $true }
  foreach ($n in @("cargo", "rustc", "cargo-nextest")) {
    try {
      $p = Get-Process -Name $n -ErrorAction SilentlyContinue
      if ($null -ne $p) { return $true }
    } catch { }
  }
  return $false
}

# ---------------------------------------------------------------------------
# Apply
# ---------------------------------------------------------------------------

function Clear-IncrementalTree {
  param([string]$Path)
  $removed = 0
  $bytes = [int64]0
  $errors = 0
  if (-not [System.IO.Directory]::Exists($Path)) {
    return [pscustomobject]@{ Files = $removed; Bytes = $bytes; Errors = $errors }
  }
  $entries = $null
  try { $entries = [System.IO.Directory]::GetFileSystemEntries($Path) } catch { }
  foreach ($e in @($entries)) {
    if ($null -eq $e) { continue }
    if ([System.IO.Directory]::Exists($e)) {
      $treeBytes = Get-TreeBytes -Path $e
      $treeFiles = 0
      try { $treeFiles = ([System.IO.Directory]::GetFiles($e, "*", [System.IO.SearchOption]::AllDirectories)).Count } catch { }
      try {
        [System.IO.Directory]::Delete($e, $true)
        $removed += $treeFiles
        $bytes += $treeBytes
      } catch {
        $errors++
      }
    } else {
      $size = [int64]0
      try { $size = (New-Object System.IO.FileInfo($e)).Length } catch { }
      try {
        [System.IO.File]::Delete($e)
        $removed++
        $bytes += $size
      } catch {
        $errors++
      }
    }
  }
  return [pscustomobject]@{ Files = $removed; Bytes = $bytes; Errors = $errors }
}

# ---------------------------------------------------------------------------
# Core
# ---------------------------------------------------------------------------

function New-Refusal {
  param([string]$Message, [string]$Mode, [string[]]$Dirs, [string]$ProfileName, [string]$GeneratedAt, [object[]]$DirReceipts, [object]$Totals, [bool]$LiveSetNonEmpty)
  return [pscustomobject]@{
    ExitCode = 2
    Error    = $Message
    Receipt  = [ordered]@{
      schema         = $script:Schema
      mode           = $Mode
      generatedAt    = $GeneratedAt
      dirs           = @($DirReceipts)
      totals         = $Totals
      rule           = $script:Rule
      liveSetNonEmpty = $LiveSetNonEmpty
    }
    Lines    = @()
  }
}

function Invoke-Gc {
  <#
    The one entry path: the script body calls this, and `-SelfTest` calls this on
    fixtures, so the controls exercise the real route rather than a copy of it.
  #>
  param(
    [bool]$ApplyMode,
    [string[]]$Dirs,
    [string]$ProfileName,
    [bool]$SkipBuildCheck
  )
  $mode = "dry-run"
  if ($ApplyMode) { $mode = "apply" }
  $generatedAt = [System.DateTime]::UtcNow.ToString("yyyy-MM-ddTHH:mm:ssZ")

  $measurements = @()
  foreach ($d in $Dirs) { $measurements += (Measure-Dir -Dir $d -ProfileName $ProfileName) }

  $anyExists = $false
  foreach ($m in $measurements) { if ($m.exists) { $anyExists = $true } }

  $plans = @()
  $totalCandidates = 0
  $totalLiveUnits = 0
  $totalCandidatesBytes = [int64]0
  $totalIncrementalBytes = [int64]0
  foreach ($m in $measurements) {
    $skipped = New-Object System.Collections.ArrayList
    $candBytes = [int64]0
    $deletable = @()
    foreach ($c in $m.candidates) {
      $candBytes += $c.Bytes
      if (Test-FileInUse -Path $c.Path) {
        [void]$skipped.Add([ordered]@{ path = $c.Path; bytes = $c.Bytes })
      } else {
        $deletable += $c
      }
    }
    $plans += [pscustomobject]@{
      path             = $m.path
      profile          = $m.profile
      exists           = $m.exists
      candidates       = @($m.candidates)
      candidateBytes   = $candBytes
      incrementalPath  = $m.incrementalPath
      incrementalBytes = $m.incrementalBytes
      skippedInUse     = @($skipped)
      deletable        = $deletable
      liveUnits        = $m.liveUnits
      deletedFiles     = 0
      deletedBytes     = [int64]0
      deleteErrors     = 0
    }
    $totalCandidates += @($m.candidates).Count
    $totalLiveUnits += $m.liveUnits
    $totalCandidatesBytes += $candBytes
    $totalIncrementalBytes += $m.incrementalBytes
  }

  $liveSetNonEmpty = ($totalLiveUnits -gt 0)

  $emptyTotals = [ordered]@{
    candidates        = $totalCandidates
    reclaimableBytes  = [int64]($totalCandidatesBytes + $totalIncrementalBytes)
    deletedFiles      = 0
    deletedBytes      = [int64]0
    skippedInUseCount = 0
  }

  if (-not $anyExists) {
    $msg = "REFUSED: no target dir exists under profile '" + $ProfileName + "': " + ($Dirs -join ", ")
    return (New-Refusal -Message $msg -Mode $mode -Dirs $Dirs -ProfileName $ProfileName -GeneratedAt $generatedAt -DirReceipts @() -Totals $emptyTotals -LiveSetNonEmpty $false)
  }

  if (-not $liveSetNonEmpty -and $totalCandidates -gt 0) {
    $msg = "REFUSED: the live fingerprint set is EMPTY while " + $totalCandidates + " stale candidate(s) exist -- the rule has stopped matching, so deleting would be a guess"
    return (New-Refusal -Message $msg -Mode $mode -Dirs $Dirs -ProfileName $ProfileName -GeneratedAt $generatedAt -DirReceipts @() -Totals $emptyTotals -LiveSetNonEmpty $false)
  }

  if ($ApplyMode -and (-not $SkipBuildCheck) -and (Test-BuildInProgress)) {
    $msg = "REFUSED: a cargo/rustc build is in progress -- -Apply never deletes build state underneath a live compiler"
    return (New-Refusal -Message $msg -Mode $mode -Dirs $Dirs -ProfileName $ProfileName -GeneratedAt $generatedAt -DirReceipts @() -Totals $emptyTotals -LiveSetNonEmpty $liveSetNonEmpty)
  }

  $totalDeleteErrors = 0
  if ($ApplyMode) {
    foreach ($p in $plans) {
      foreach ($c in $p.deletable) {
        try {
          [System.IO.File]::Delete($c.Path)
          $p.deletedFiles++
          $p.deletedBytes += $c.Bytes
        } catch {
          $p.deleteErrors++
        }
      }
      $inc = Clear-IncrementalTree -Path $p.incrementalPath
      $p.deletedFiles += $inc.Files
      $p.deletedBytes += $inc.Bytes
      $p.deleteErrors += $inc.Errors
      $totalDeleteErrors += $p.deleteErrors
    }
  }

  $dirReceipts = @()
  $totalDeletedFiles = 0
  $totalDeletedBytes = [int64]0
  $totalSkipped = 0
  $totalReclaimable = [int64]0
  foreach ($p in $plans) {
    $reclaimable = [int64]($p.candidateBytes + $p.incrementalBytes)
    $totalReclaimable += $reclaimable
    $totalDeletedFiles += $p.deletedFiles
    $totalDeletedBytes += $p.deletedBytes
    $totalSkipped += @($p.skippedInUse).Count
    $dirReceipts += [ordered]@{
      path              = $p.path
      profile           = $p.profile
      candidates        = @($p.candidates).Count
      candidateBytes    = [int64]$p.candidateBytes
      incrementalBytes  = [int64]$p.incrementalBytes
      reclaimableBytes  = $reclaimable
      skippedInUse      = @($p.skippedInUse)
      skippedInUseCount = @($p.skippedInUse).Count
      deletedFiles      = $p.deletedFiles
      deletedBytes      = [int64]$p.deletedBytes
    }
  }

  $totals = [ordered]@{
    candidates        = $totalCandidates
    reclaimableBytes  = [int64]$totalReclaimable
    deletedFiles      = $totalDeletedFiles
    deletedBytes      = [int64]$totalDeletedBytes
    skippedInUseCount = $totalSkipped
  }

  $receipt = [ordered]@{
    schema          = $script:Schema
    mode            = $mode
    generatedAt     = $generatedAt
    dirs            = @($dirReceipts)
    totals          = $totals
    rule            = $script:Rule
    liveSetNonEmpty = $liveSetNonEmpty
  }

  $lines = @()
  $lines += ("MODE=" + $mode)
  foreach ($r in $dirReceipts) {
    $lines += ("DIR=" + $r.path + "|profile=" + $r.profile + "|candidates=" + $r.candidates +
      "|candidateBytes=" + $r.candidateBytes + "|incrementalBytes=" + $r.incrementalBytes +
      "|reclaimableBytes=" + $r.reclaimableBytes + "|skippedInUse=" + $r.skippedInUseCount +
      "|deletedFiles=" + $r.deletedFiles + "|deletedBytes=" + $r.deletedBytes)
  }
  $lines += ("TOTAL_CANDIDATES=" + $totals.candidates)
  $lines += ("TOTAL_RECLAIMABLE_BYTES=" + $totals.reclaimableBytes)
  $lines += ("TOTAL_DELETED_FILES=" + $totals.deletedFiles)
  $lines += ("TOTAL_DELETED_BYTES=" + $totals.deletedBytes)
  $lines += ("TOTAL_SKIPPED_IN_USE=" + $totals.skippedInUseCount)
  $lines += ("LIVE_SET_NON_EMPTY=" + $liveSetNonEmpty.ToString().ToLower())
  $lines += ("RULE=" + $script:Rule)

  $exit = 0
  $err = ""
  if ($ApplyMode -and $totalDeleteErrors -gt 0) {
    $exit = 1
    $err = "apply completed with " + $totalDeleteErrors + " unexpected delete error(s)"
  }

  return [pscustomobject]@{ ExitCode = $exit; Error = $err; Receipt = $receipt; Lines = $lines }
}

function New-ReceiptJson {
  param([object]$Receipt)
  return (ConvertTo-Json -InputObject $Receipt -Depth 8)
}

function Write-ReceiptFile {
  param([string]$Path, [string]$Json)
  $parent = [System.IO.Path]::GetDirectoryName([System.IO.Path]::GetFullPath($Path))
  if (-not [string]::IsNullOrEmpty($parent) -and -not [System.IO.Directory]::Exists($parent)) {
    [void][System.IO.Directory]::CreateDirectory($parent)
  }
  [System.IO.File]::WriteAllText($Path, $Json, (New-Object System.Text.UTF8Encoding($false)))
}

# ---------------------------------------------------------------------------
# Self-test -- fixture controls over the INSTRUMENT (not a statement about the tree)
# ---------------------------------------------------------------------------

function New-FixtureUnit {
  param(
    [string]$Dir,
    [string]$ProfileName,
    [string]$Stem,
    [string]$Hash,
    [bool]$Live,
    [int]$PadTo = 0,
    [object]$Stamp = $null
  )
  $debugDir = [System.IO.Path]::Combine($Dir, $ProfileName)
  $depsDir = [System.IO.Path]::Combine($debugDir, "deps")
  [void][System.IO.Directory]::CreateDirectory($depsDir)
  $path = [System.IO.Path]::Combine($depsDir, ($Stem + "-" + $Hash + ".d"))
  $content = "# spec 3357 gc fixture " + $Stem
  if ($PadTo -gt $content.Length) { $content = $content.PadRight($PadTo, 'x') }
  [System.IO.File]::WriteAllText($path, $content)
  if ($null -ne $Stamp) {
    try { [System.IO.File]::SetLastWriteTime($path, [datetime]$Stamp) } catch { }
  }
  if ($Live) {
    $fpName = ($Stem -replace '_', '-') + "-" + $Hash
    $fpDir = [System.IO.Path]::Combine($debugDir, ".fingerprint")
    [void][System.IO.Directory]::CreateDirectory([System.IO.Path]::Combine($fpDir, $fpName))
  }
  return $path
}

function New-FixtureRoot {
  $root = [System.IO.Path]::Combine([System.IO.Path]::GetTempPath(), ("fredo-gc-selftest-" + [Guid]::NewGuid().ToString("N")))
  [void][System.IO.Directory]::CreateDirectory($root)
  return $root
}

function Get-MtimeRuleVerdict {
  <#
    The DEFECT ORACLE, not the implementation: the naive "oldest file is stale"
    rule. The self-test asserts the fingerprint rule DISAGREES with it, which is
    what makes the inverted-mtime fixture discriminating (G-520).
  #>
  param([string[]]$Paths)
  $oldest = $null
  $oldestStamp = [datetime]::MaxValue
  foreach ($p in $Paths) {
    if (-not [System.IO.File]::Exists($p)) { continue }
    $stamp = [System.IO.File]::GetLastWriteTime($p)
    if ($stamp -lt $oldestStamp) { $oldestStamp = $stamp; $oldest = $p }
  }
  return $oldest
}

function Invoke-SelfTest {
  $failures = @()
  $lines = @()
  $profileName = $script:ProfileName
  $roots = @()
  # Resolved once, at the top: controls (e) and (h) drive the REAL entry path as a
  # child process, so the default mode and the argument contract are exercised
  # through the command line rather than through an in-process parameter.
  $psExe = [System.IO.Path]::Combine($env:SystemRoot, "System32\WindowsPowerShell\v1.0\powershell.exe")
  if (-not [System.IO.File]::Exists($psExe)) {
    Write-Output ("SELFTEST FAIL: powershell.exe not found at " + $psExe + " -- the entry-path controls cannot run")
    exit 2
  }

  try {
    # ---------------------------------------------------------------- (a) live pair
    $rootA = New-FixtureRoot
    $roots += $rootA
    $liveD = New-FixtureUnit -Dir $rootA -ProfileName $profileName -Stem "telemetry_domain" -Hash "50a29b0bd09f1e76" -Live $true -PadTo 64
    $liveR = New-FixtureUnit -Dir $rootA -ProfileName $profileName -Stem "libtelemetry_domain" -Hash "50a29b0bd09f1e76" -Live $false -PadTo 32
    $rA = Invoke-Gc -ApplyMode $false -Dirs @($rootA) -ProfileName $profileName -SkipBuildCheck $true
    $dA = @($rA.Receipt.dirs)[0]
    if ($null -eq $dA) {
      $failures += "(a) receipt has no dirs entry"
    } elseif ($dA.candidates -ne 0) {
      $failures += ("(a) a live pair was classified stale: candidates=" + $dA.candidates)
    } elseif (-not $rA.Receipt.liveSetNonEmpty) {
      $failures += "(a) liveSetNonEmpty is false for a fixture that has a live pair"
    } elseif ($rA.ExitCode -ne 0) {
      $failures += ("(a) exit=" + $rA.ExitCode + " on a live-pair-only fixture")
    } else {
      $lines += ("SELFTEST PASS: (a) live pair spared: candidates=0 liveSetNonEmpty=true (2 live units: .d + lib*.rlib share the hash)")
    }

    # ------------------------------------------------------------ (b) planted orphan
    $rootB = New-FixtureRoot
    $roots += $rootB
    [void](New-FixtureUnit -Dir $rootB -ProfileName $profileName -Stem "telemetry_domain" -Hash "50a29b0bd09f1e76" -Live $true -PadTo 64)
    $orphanB = New-FixtureUnit -Dir $rootB -ProfileName $profileName -Stem "orphan_crate" -Hash "deadbeefdeadbeef" -Live $false -PadTo 48
    $rB = Invoke-Gc -ApplyMode $false -Dirs @($rootB) -ProfileName $profileName -SkipBuildCheck $true
    $dB = @($rB.Receipt.dirs)[0]
    if ($null -eq $dB) {
      $failures += "(b) receipt has no dirs entry"
    } elseif ($dB.candidates -ne 1) {
      $failures += ("(b) expected exactly 1 candidate (the orphan), got " + $dB.candidates)
    } elseif (-not $rB.Receipt.liveSetNonEmpty) {
      $failures += "(b) liveSetNonEmpty is false"
    } elseif ($rB.ExitCode -ne 0) {
      $failures += ("(b) exit=" + $rB.ExitCode + " on a live+orphan fixture")
    } else {
      $lines += ("SELFTEST PASS: (b) planted orphan proposed: candidates=1 (orphan_crate-deadbeefdeadbeef.d) candidateBytes=" + $dB.candidateBytes + " liveSetNonEmpty=true")
    }

    # ------------------------------------------------- (c) INVERTED MTIMES (model control)
    $rootC = New-FixtureRoot
    $roots += $rootC
    $liveC = New-FixtureUnit -Dir $rootC -ProfileName $profileName -Stem "telemetry_domain" -Hash "50a29b0bd09f1e76" -Live $true -PadTo 64 -Stamp ([datetime]::new(2020, 1, 1, 0, 0, 0))
    $orphanC = New-FixtureUnit -Dir $rootC -ProfileName $profileName -Stem "orphan_crate" -Hash "deadbeefdeadbeef" -Live $false -PadTo 48 -Stamp ([datetime]::new(2026, 1, 1, 0, 0, 0))
    $rC = Invoke-Gc -ApplyMode $false -Dirs @($rootC) -ProfileName $profileName -SkipBuildCheck $true
    $dC = @($rC.Receipt.dirs)[0]
    $mtimeC = Get-MtimeRuleVerdict -Paths @($liveC, $orphanC)
    # IDENTITY, not only the count: the implementation's own classifier must name
    # the ORPHAN. A count of 1 is also produced by a rule that picked the wrong
    # file, and by a rule that picked both and deduplicated.
    $mC = Measure-Dir -Dir $rootC -ProfileName $profileName
    $pickedC = @($mC.candidates | ForEach-Object { $_.Path })
    if ($null -eq $dC) {
      $failures += "(c) receipt has no dirs entry"
    } elseif ($dC.candidates -ne 1) {
      $failures += ("(c) expected exactly 1 candidate, got " + $dC.candidates)
    } elseif ($pickedC.Count -ne 1 -or $pickedC[0] -ne $orphanC) {
      $failures += ("(c) the classifier picked [" + ($pickedC -join ";") + "], expected the ORPHAN " + $orphanC)
    } elseif ($mtimeC -eq $orphanC) {
      $failures += "(c) the fixture is not discriminating: the mtime oracle also picks the orphan"
    } elseif ($mtimeC -ne $liveC) {
      $failures += "(c) the mtime oracle did not pick the live artefact (fixture is not the inverted one)"
    } elseif ([System.IO.File]::GetLastWriteTime($orphanC) -le [System.IO.File]::GetLastWriteTime($liveC)) {
      $failures += "(c) the orphan is not NEWER than the live artefact -- the inversion is not in place"
    } else {
      $lines += ("SELFTEST PASS: (c) inverted mtimes: fingerprint rule proposes the ORPHAN (candidates=1), mtime rule proposes the LIVE artefact -- opposite answers, so an age rule would fail this control")
    }

    # --------------------------------------------------- (d) held-open stale file is SKIPPED
    $rootD = New-FixtureRoot
    $roots += $rootD
    # A live pair MUST be present, or the fail-closed empty-live-set rule refuses
    # the fixture before the in-use leg is reached (measured: the first draft of
    # this control read "receipt has no dirs entry" for exactly that reason).
    [void](New-FixtureUnit -Dir $rootD -ProfileName $profileName -Stem "telemetry_domain" -Hash "50a29b0bd09f1e76" -Live $true -PadTo 64)
    $gamma = New-FixtureUnit -Dir $rootD -ProfileName $profileName -Stem "gamma_crate" -Hash "1111222233334444" -Live $false -PadTo 40
    $delta = New-FixtureUnit -Dir $rootD -ProfileName $profileName -Stem "delta_crate" -Hash "5555666677778888" -Live $false -PadTo 24
    $hold = $null
    try {
      $hold = [System.IO.File]::Open($gamma, [System.IO.FileMode]::Open, [System.IO.FileAccess]::Read, [System.IO.FileShare]::Read)
      $rD = Invoke-Gc -ApplyMode $true -Dirs @($rootD) -ProfileName $profileName -SkipBuildCheck $true
      $dD = @($rD.Receipt.dirs)[0]
      if ($null -eq $dD) {
        $failures += "(d) receipt has no dirs entry"
      } elseif ($dD.skippedInUseCount -ne 1) {
        $failures += ("(d) expected 1 in-use skip, got " + $dD.skippedInUseCount)
      } elseif ($dD.deletedFiles -ne 1) {
        $failures += ("(d) expected 1 deleted file, got " + $dD.deletedFiles)
      } elseif (-not [System.IO.File]::Exists($gamma)) {
        $failures += "(d) the held-open file was deleted -- it must be skipped, never forced"
      } elseif ([System.IO.File]::Exists($delta)) {
        $failures += "(d) the free stale file was not deleted under -Apply"
      } elseif ($rD.ExitCode -ne 0) {
        $failures += ("(d) exit=" + $rD.ExitCode + " with no delete errors")
      } else {
        $skippedJson = New-ReceiptJson -Receipt $rD.Receipt
        $parsed = $skippedJson | ConvertFrom-Json
        if (@($parsed.dirs[0].skippedInUse).Count -ne 1) {
          $failures += "(d) the emitted JSON does not carry skippedInUse as a one-element array"
        } else {
          $lines += ("SELFTEST PASS: (d) held-open stale file reported+skipped, free stale file deleted: skippedInUse=1 deletedFiles=1 deletedBytes=" + $dD.deletedBytes)
        }
      }
    } finally {
      if ($null -ne $hold) { $hold.Dispose() }
    }

    # --------------------------------------------------- (e) dry run deletes NOTHING
    # The DEFAULT MODE is what this control must exercise, so it drives the real
    # entry path as a CHILD PROCESS with no mode flag at all. Calling Invoke-Gc
    # with an explicit `-ApplyMode $false` would assert the parameter and leave the
    # default untested -- measured: a mutant that flipped the entry path's default
    # to apply SURVIVED exactly that weaker form.
    $rootE = New-FixtureRoot
    $roots += $rootE
    $e1 = New-FixtureUnit -Dir $rootE -ProfileName $profileName -Stem "alpha_crate" -Hash "aaaabbbbccccdddd" -Live $false -PadTo 40
    $e2 = New-FixtureUnit -Dir $rootE -ProfileName $profileName -Stem "beta_crate" -Hash "eeeeffff00001111" -Live $true -PadTo 16
    $rE = Invoke-Gc -ApplyMode $false -Dirs @($rootE) -ProfileName $profileName -SkipBuildCheck $true
    $dE = @($rE.Receipt.dirs)[0]
    $eReceipt = [System.IO.Path]::Combine($rootE, "receipt.json")
    $eOut = & $psExe -NoProfile -ExecutionPolicy Bypass -File $PSCommandPath -TargetDir $rootE -ReceiptPath $eReceipt 2>&1
    $eCode = $LASTEXITCODE
    $eText = (@($eOut) -join " ")
    if ($null -eq $dE) {
      $failures += "(e) receipt has no dirs entry"
    } elseif ($dE.deletedFiles -ne 0 -or $rE.Receipt.totals.deletedFiles -ne 0) {
      $failures += ("(e) the default (dry) mode deleted " + $dE.deletedFiles + " file(s)")
    } elseif (-not [System.IO.File]::Exists($e1)) {
      $failures += "(e) the stale file is gone after a dry run"
    } elseif ($dE.candidates -ne 1) {
      $failures += ("(e) expected 1 candidate, got " + $dE.candidates)
    } elseif ($eCode -ne 0) {
      $failures += ("(e) the default entry path exited " + $eCode + ", expected 0")
    } elseif ($eText -notmatch "MODE=dry-run") {
      $failures += ("(e) the default entry path did not report dry-run: " + $eText)
    } elseif (-not [System.IO.File]::Exists($e1)) {
      $failures += "(e) the default entry path DELETED the stale file -- -Apply is not the only deletion mode"
    } elseif (-not [System.IO.File]::Exists($eReceipt)) {
      $failures += "(e) the default entry path wrote no receipt"
    } else {
      $parsedE = [System.IO.File]::ReadAllText($eReceipt) | ConvertFrom-Json
      if ($parsedE.mode -ne "dry-run") {
        $failures += ("(e) the receipt's mode is '" + $parsedE.mode + "', expected dry-run")
      } elseif ($parsedE.totals.deletedFiles -ne 0) {
        $failures += ("(e) the default-mode receipt reports " + $parsedE.totals.deletedFiles + " deleted file(s)")
      } else {
        $lines += ("SELFTEST PASS: (e) default mode (no flag) deleted nothing: child exit 0, MODE=dry-run, candidates=1 deletedFiles=0, the stale file is still present")
      }
    }

    # ----------------------------------- (f) NON-VACUITY: a REAL target dir must be live
    $repoRoot = Get-RepoRoot
    $realDirs = Resolve-LiveTargetDirs -RepoRoot $repoRoot
    $rF = Invoke-Gc -ApplyMode $false -Dirs $realDirs -ProfileName $profileName -SkipBuildCheck $true
    $liveDirs = @()
    $liveCount = 0
    $candCount = 0
    foreach ($d in @($rF.Receipt.dirs)) {
      if ($null -eq $d) { continue }
      $candCount += $d.candidates
      if ($d.candidates -ge 0 -and $rF.Receipt.liveSetNonEmpty) { $liveDirs += $d.path }
    }
    if (-not $rF.Receipt.liveSetNonEmpty) {
      $failures += ("(f) NOT MEASURED: no real target dir yields liveSetNonEmpty=true (dirs=" + ($realDirs -join ", ") + ") -- the rule is unproven on this host, refusing to delete anything")
    } elseif (@($rF.Receipt.dirs).Count -ne 2) {
      $failures += ("(f) the default resolves to " + @($rF.Receipt.dirs).Count + " dir(s), expected 2")
    } elseif ($rF.ExitCode -ne 0) {
      $failures += ("(f) exit=" + $rF.ExitCode + " on a read-only real-tree measurement")
    } else {
      $lines += ("SELFTEST PASS: (f) real target dirs measured read-only: liveSetNonEmpty=true, dirs=2, candidates=" + $candCount + ", reclaimableBytes=" + $rF.Receipt.totals.reclaimableBytes)
    }

    # ---------------------------------------- (g) -Apply refuses while a build is running
    $rootG = New-FixtureRoot
    $roots += $rootG
    # Same fail-closed requirement as (d): a live pair must exist or the refusal
    # under test is never reached.
    [void](New-FixtureUnit -Dir $rootG -ProfileName $profileName -Stem "telemetry_domain" -Hash "50a29b0bd09f1e76" -Live $true -PadTo 64)
    $g1 = New-FixtureUnit -Dir $rootG -ProfileName $profileName -Stem "build_crate" -Hash "2222333344445555" -Live $false -PadTo 40
    $env:FREDO_GC_SIMULATE_BUILD = "1"
    $rG = Invoke-Gc -ApplyMode $true -Dirs @($rootG) -ProfileName $profileName -SkipBuildCheck $false
    $rGdry = Invoke-Gc -ApplyMode $false -Dirs @($rootG) -ProfileName $profileName -SkipBuildCheck $false
    $env:FREDO_GC_SIMULATE_BUILD = ""
    if ($rG.ExitCode -ne 2) {
      $failures += ("(g) -Apply during a build exited " + $rG.ExitCode + ", expected 2")
    } elseif (-not [System.IO.File]::Exists($g1)) {
      $failures += "(g) -Apply deleted a file while a build was running"
    } elseif ($rGdry.ExitCode -ne 0) {
      $failures += ("(g) the refusal is not apply-only: a dry run during a build exited " + $rGdry.ExitCode)
    } else {
      $lines += ("SELFTEST PASS: (g) -Apply refused (exit 2, nothing deleted) while a build is in progress, and a dry run is still allowed (exit 0)")
    }

    # ------------------------ (i) fail-closed: an EMPTY live set with candidates refuses
    $rootI = New-FixtureRoot
    $roots += $rootI
    # No live fingerprint entry at all, and a stale candidate present: the rule has
    # stopped matching, so the ONLY safe answer is refuse + delete nothing.
    $i1 = New-FixtureUnit -Dir $rootI -ProfileName $profileName -Stem "orphan_only" -Hash "9999888877776666" -Live $false -PadTo 40
    $rI = Invoke-Gc -ApplyMode $true -Dirs @($rootI) -ProfileName $profileName -SkipBuildCheck $true
    if ($rI.ExitCode -ne 2) {
      $failures += ("(i) an empty live set with a stale candidate exited " + $rI.ExitCode + ", expected 2")
    } elseif (-not [System.IO.File]::Exists($i1)) {
      $failures += "(i) a file was deleted while the live fingerprint set was empty"
    } elseif (-not [string]::IsNullOrEmpty($rI.Error) -and $rI.Error -notmatch "live fingerprint set is EMPTY") {
      $failures += ("(i) refused for the wrong reason: " + $rI.Error)
    } else {
      $lines += ("SELFTEST PASS: (i) empty live set with candidates refused (exit 2, nothing deleted) instead of treating every artefact as stale")
    }

    # ---------------------------------- (h) argument contract: conflicting modes refused
    if (-not [System.IO.File]::Exists($psExe)) {
      $failures += "(h) powershell.exe not found; the argument-contract control could not run"
    } else {
      $childOut = & $psExe -NoProfile -ExecutionPolicy Bypass -File $PSCommandPath -DryRun -Apply 2>&1
      $childCode = $LASTEXITCODE
      if ($childCode -ne 2) {
        $failures += ("(h) conflicting -DryRun/-Apply exited " + $childCode + ", expected 2")
      } else {
        $lines += ("SELFTEST PASS: (h) conflicting -DryRun/-Apply refused with exit 2 through the real command line")
      }
    }
  } catch {
    $failures += ("SELFTEST could not complete: " + $_.Exception.Message)
  } finally {
    foreach ($r in $roots) {
      try { [System.IO.Directory]::Delete($r, $true) } catch { }
    }
  }

  foreach ($l in $lines) { Write-Output $l }
  if ($failures.Count -gt 0) {
    foreach ($f in $failures) { Write-Output ("SELFTEST FAIL: " + $f) }
    Write-Output "SELFTEST: FAIL (nothing was deleted from any live target dir)"
    exit 2
  }
  Write-Output ("SELFTEST: PASS (9 controls: live pair, planted orphan, inverted mtimes, in-use skip, dry-run, real-dir non-vacuity, apply refusal, empty-live-set fail-closed, argument contract)")
  exit 0
}

# ---------------------------------------------------------------------------
# Entry path
# ---------------------------------------------------------------------------

if ($SelfTest) { Invoke-SelfTest }

if ($DryRun -and $Apply) {
  Write-Output "ERROR: -DryRun and -Apply are mutually exclusive (dry run is the default; -Apply is the only deletion mode)."
  exit 2
}

$repoRoot = Get-RepoRoot
$dirs = Resolve-TargetDirList -Requested $TargetDir -RepoRoot $repoRoot

$result = Invoke-Gc -ApplyMode $Apply.IsPresent -Dirs $dirs -ProfileName $script:ProfileName -SkipBuildCheck $false

foreach ($l in $result.Lines) { Write-Output $l }
if (-not [string]::IsNullOrEmpty($result.Error)) { Write-Output ("ERROR: " + $result.Error) }

$json = New-ReceiptJson -Receipt $result.Receipt
if ([string]::IsNullOrWhiteSpace($ReceiptPath)) {
  Write-Output "RECEIPT_PATH=stdout"
  Write-Output $json
} else {
  $resolved = [System.IO.Path]::GetFullPath($ReceiptPath)
  Write-ReceiptFile -Path $resolved -Json $json
  Write-Output ("RECEIPT_PATH=" + $resolved)
}

exit $result.ExitCode
