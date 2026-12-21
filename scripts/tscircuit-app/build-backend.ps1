#!/usr/bin/env pwsh
<#
.SYNOPSIS
  Build the tscircuit Editor local backend (Spec #3568, ST-1) and stage the
  committed binary into the app package.

.DESCRIPTION
  One build, one staging copy, one measurement:

    1. `cargo build --release --locked` for the std-only crate
       `scripts/tscircuit-app/backend` into an EXPLICIT target directory
       (`-TargetDir`; default `.opencode/state/tscircuit-backend-target`, which
       is gitignored). The resolved directory is printed as `TARGET_DIR=`.
    2. Copy `release/tscircuit-backend.exe` to the package entry
       `third-party-apps/tscircuit-editor/backend/tscircuit-backend.exe`
       (create `backend/` when missing) and verify the copy byte count.
    3. Measure the package directory against the zip-install budgets the plan
       names (4,096 entries / 256 MiB total / 64 MiB per file) and print the
       numbers (`PACKAGE_ENTRIES=`, `PACKAGE_TOTAL_BYTES=`,
       `PACKAGE_MAX_FILE_BYTES=`, `PACKAGE_MAX_FILE=`, `ZIP_BUDGET_WITHIN=`).

  Nothing else is written: no tree mutation beyond the package entry and the
  target directory, no network, no third-party dependency (the crate has no
  `[dependencies]` table - QA row F-41).

.PARAMETER TargetDir
  The cargo target directory. Relative values resolve against the repo root.
  Default: `.opencode/state/tscircuit-backend-target`.

.PARAMETER CrateDir
  The backend crate root. Default: `scripts/tscircuit-app/backend`.

.PARAMETER OutExe
  The package entry binary path. Default:
  `third-party-apps/tscircuit-editor/backend/tscircuit-backend.exe`.

.PARAMETER PackageDir
  The package directory measured against the zip budgets. Default:
  `third-party-apps/tscircuit-editor`.

.PARAMETER SelfTest
  Verify the toolchain (`cargo --version`) and print `SELFTEST=pass` without
  building anything.

.EXAMPLE
  powershell -File scripts/tscircuit-app/build-backend.ps1
  # -> TARGET_DIR=C:\Code\fredo\.opencode\state\tscircuit-backend-target
  #    CARGO_EXITCODE=0
  #    BUILT_EXE=... bytes=... sha256=...
  #    OUT_EXE=C:\Code\fredo\third-party-apps\tscircuit-editor\backend\tscircuit-backend.exe
  #    EXE_BYTES=... EXE_SHA256=...
  #    PACKAGE_ENTRIES=... PACKAGE_TOTAL_BYTES=... PACKAGE_MAX_FILE_BYTES=...
  #    ZIP_BUDGET_WITHIN=true
  #    RESULT=OK

.NOTES
  ASCII-only source (G-315): this file must parse identically under PowerShell 5.1.
  Exit codes: 0 ok; the cargo verb's own code on a failed build; 1 = staging or
  measurement failure; 2 = refused (bad argument or missing input).
#>
[CmdletBinding()]
param(
  [string]$TargetDir = "",
  [string]$CrateDir = "",
  [string]$OutExe = "",
  [string]$PackageDir = "",
  [switch]$SelfTest
)

$ErrorActionPreference = 'Stop'

$ZipBudgetEntries = 4096
$ZipBudgetTotalBytes = 256MB
$ZipBudgetMaxFileBytes = 64MB

function Get-RepoRoot {
  return (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
}

function Resolve-RepoPath {
  param([string]$Requested, [string]$DefaultRelative, [string]$RepoRoot)
  $value = $Requested
  if ([string]::IsNullOrWhiteSpace($value)) {
    $value = $DefaultRelative
  }
  if (-not [System.IO.Path]::IsPathRooted($value)) {
    $value = Join-Path $RepoRoot $value
  }
  $full = [System.IO.Path]::GetFullPath($value)
  return $full.TrimEnd('\', '/')
}

function Get-Sha256 {
  param([string]$Path)
  $sha = [System.Security.Cryptography.SHA256]::Create()
  try {
    $stream = [System.IO.File]::OpenRead($Path)
    try {
      $hash = $sha.ComputeHash($stream)
    } finally {
      $stream.Dispose()
    }
    return ([System.BitConverter]::ToString($hash) -replace '-', '').ToLowerInvariant()
  } finally {
    $sha.Dispose()
  }
}

$repoRoot = Get-RepoRoot
$cratePath = Resolve-RepoPath -Requested $CrateDir -DefaultRelative 'scripts/tscircuit-app/backend' -RepoRoot $repoRoot
$targetPath = Resolve-RepoPath -Requested $TargetDir -DefaultRelative '.opencode/state/tscircuit-backend-target' -RepoRoot $repoRoot
$outExePath = Resolve-RepoPath -Requested $OutExe -DefaultRelative 'third-party-apps/tscircuit-editor/backend/tscircuit-backend.exe' -RepoRoot $repoRoot
$packagePath = Resolve-RepoPath -Requested $PackageDir -DefaultRelative 'third-party-apps/tscircuit-editor' -RepoRoot $repoRoot

if (-not (Test-Path -LiteralPath $cratePath -PathType Container)) {
  Write-Output ('RESULT=FAILED crate-missing crate=' + $cratePath)
  exit 2
}
$manifestPath = Join-Path $cratePath 'Cargo.toml'
if (-not (Test-Path -LiteralPath $manifestPath -PathType Leaf)) {
  Write-Output ('RESULT=FAILED manifest-missing manifest=' + $manifestPath)
  exit 2
}

if ($SelfTest) {
  try {
    $version = (& cargo --version 2>&1 | Out-String).Trim()
    if ($LASTEXITCODE -ne 0) {
      Write-Output ('SELFTEST=fail detail=cargo-version-exit-' + $LASTEXITCODE)
      exit 1
    }
    Write-Output ('CARGO_VERSION=' + $version)
    Write-Output ('SELFTEST=pass repo_root=' + $repoRoot)
    exit 0
  } catch {
    Write-Output ('SELFTEST=fail detail=' + $_.Exception.Message)
    exit 1
  }
}

Write-Output ('REPO_ROOT=' + $repoRoot)
Write-Output ('CRATE_DIR=' + $cratePath)
Write-Output ('TARGET_DIR=' + $targetPath)
Write-Output ('OUT_EXE=' + $outExePath)
Write-Output ('PACKAGE_DIR=' + $packagePath)

$cargoArgs = @(
  'build',
  '--release',
  '--locked',
  '--manifest-path', $manifestPath,
  '--target-dir', $targetPath
)

$cargoExit = 0
try {
  & cargo @cargoArgs
  $cargoExit = $LASTEXITCODE
} catch {
  Write-Output ('CARGO_EXITCODE=missing')
  Write-Output ('RESULT=FAILED cargo-launch detail=' + $_.Exception.Message)
  exit 1
}
Write-Output ('CARGO_EXITCODE=' + $cargoExit)
if ($cargoExit -ne 0) {
  Write-Output ('RESULT=FAILED cargo-exit-' + $cargoExit)
  exit $cargoExit
}

$builtExe = Join-Path (Join-Path $targetPath 'release') 'tscircuit-backend.exe'
if (-not (Test-Path -LiteralPath $builtExe -PathType Leaf)) {
  Write-Output ('RESULT=FAILED built-exe-missing path=' + $builtExe)
  exit 1
}
$builtBytes = (Get-Item -LiteralPath $builtExe).Length
if ($builtBytes -le 0) {
  Write-Output ('RESULT=FAILED built-exe-empty path=' + $builtExe)
  exit 1
}
$builtSha = Get-Sha256 -Path $builtExe
Write-Output ('BUILT_EXE=' + $builtExe + ' bytes=' + $builtBytes + ' sha256=' + $builtSha)

$outDir = Split-Path -Parent $outExePath
if (-not (Test-Path -LiteralPath $outDir -PathType Container)) {
  New-Item -ItemType Directory -Path $outDir -Force | Out-Null
}
Copy-Item -LiteralPath $builtExe -Destination $outExePath -Force
if (-not (Test-Path -LiteralPath $outExePath -PathType Leaf)) {
  Write-Output ('RESULT=FAILED copy-missing path=' + $outExePath)
  exit 1
}
$outBytes = (Get-Item -LiteralPath $outExePath).Length
$outSha = Get-Sha256 -Path $outExePath
if (($outBytes -ne $builtBytes) -or ($outSha -ne $builtSha)) {
  Write-Output ('RESULT=FAILED copy-mismatch expected_bytes=' + $builtBytes + ' actual_bytes=' + $outBytes + ' expected_sha256=' + $builtSha + ' actual_sha256=' + $outSha)
  exit 1
}
Write-Output ('EXE_BYTES=' + $outBytes)
Write-Output ('EXE_SHA256=' + $outSha)

# Measure the package directory (entries / total bytes / largest file).
$entryCount = 0
$totalBytes = [int64]0
$maxFileBytes = [int64]0
$maxFilePath = 'none'
if (Test-Path -LiteralPath $packagePath -PathType Container) {
  $files = [System.IO.Directory]::EnumerateFiles($packagePath, '*', [System.IO.SearchOption]::AllDirectories)
  foreach ($file in $files) {
    $length = (Get-Item -LiteralPath $file).Length
    $entryCount = $entryCount + 1
    $totalBytes = $totalBytes + $length
    if ($length -gt $maxFileBytes) {
      $maxFileBytes = $length
      $maxFilePath = $file
    }
  }
} else {
  Write-Output ('RESULT=FAILED package-dir-missing path=' + $packagePath)
  exit 1
}

$within = ($entryCount -le $ZipBudgetEntries) -and ($totalBytes -le $ZipBudgetTotalBytes) -and ($maxFileBytes -le $ZipBudgetMaxFileBytes)
Write-Output ('PACKAGE_ENTRIES=' + $entryCount)
Write-Output ('PACKAGE_TOTAL_BYTES=' + $totalBytes)
Write-Output ('PACKAGE_MAX_FILE_BYTES=' + $maxFileBytes)
Write-Output ('PACKAGE_MAX_FILE=' + $maxFilePath)
Write-Output ('ZIP_BUDGET_ENTRIES=' + $ZipBudgetEntries)
Write-Output ('ZIP_BUDGET_TOTAL_BYTES=' + $ZipBudgetTotalBytes)
Write-Output ('ZIP_BUDGET_MAX_FILE_BYTES=' + $ZipBudgetMaxFileBytes)
if ($within) {
  Write-Output 'ZIP_BUDGET_WITHIN=true'
} else {
  Write-Output 'ZIP_BUDGET_WITHIN=false'
}
Write-Output 'RESULT=OK'
exit 0
