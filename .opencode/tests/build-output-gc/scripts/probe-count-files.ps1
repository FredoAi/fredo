<#
  Spec #3357 - R-3b: the file count of a directory, for the dry-run before/after pair.

  R-3b's second observation is INDEPENDENT of the GC's own receipt: the GC claims
  `deletedFiles: 0`, while this probe enumerates the real directory before and after. A tool
  that deletes and mis-reports reads 0 in its receipt and a DROP in this count (G-520: the two
  readings must be able to disagree, or neither is evidence).

  Scope is PRINTED, never implied: the count is RECURSIVE (every file at any depth) and the
  top-level count is printed beside it, so a reader can see which number a row quoted.

  Exit codes (argument contract; never a default):
    0 = the directory was enumerated. FILE_COUNT=0 is a legitimate reading of an EMPTY
        directory and is printed with POPULATION=empty so a row can never read it as a pass
        (G-524: a zero population proves nothing).
    2 = INSTRUMENT FAILURE - the directory is missing, the path is a file, or enumeration threw.
        A missing directory is not an empty one.

  Usage:
    powershell -NoProfile -File .opencode/tests/build-output-gc/scripts/probe-count-files.ps1
    powershell -NoProfile -File .opencode/tests/build-output-gc/scripts/probe-count-files.ps1 -Dir C:\Code\fredo\.opencode\state\cargo-target\debug\deps

  ASCII only: PowerShell 5.1 decodes a BOM-less .ps1 through the local ANSI code page.
#>
[CmdletBinding()]
param(
  [string]$Dir = 'apps/tauri/src-tauri/target/debug/deps',
  [string]$RepoRoot = ''
)

$ErrorActionPreference = 'Stop'

function Resolve-RepoRoot {
  param([string]$Explicit)
  if ($Explicit -and $Explicit.Trim().Length -gt 0) {
    return [System.IO.Path]::GetFullPath($Explicit)
  }
  return [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..\..\..'))
}

function Exit-InstrumentFailure {
  param([string]$Detail)
  Write-Output ("INSTRUMENT FAILURE: {0}" -f $Detail)
  Write-Output 'FILE_COUNT=none'
  exit 2
}

$root = Resolve-RepoRoot $RepoRoot
$abs = $Dir
if (-not [System.IO.Path]::IsPathRooted($abs)) {
  $abs = Join-Path $root $abs
}
$abs = [System.IO.Path]::GetFullPath($abs)

Write-Output 'PROBE=count-files'
Write-Output ("REPO_ROOT={0}" -f $root)
Write-Output ("DIR={0}" -f $abs)
Write-Output 'COUNT_SCOPE=recursive (every file at any depth); TOP_LEVEL_FILES printed beside it'

if (-not (Test-Path -LiteralPath $abs)) {
  Exit-InstrumentFailure ("the directory does not exist: {0} (a missing directory is not an empty one)" -f $abs)
}
$info = Get-Item -LiteralPath $abs
if (-not $info.PSIsContainer) {
  Exit-InstrumentFailure ("the path is a FILE, not a directory: {0}" -f $abs)
}

try {
  $all = @(Get-ChildItem -LiteralPath $abs -Recurse -File -Force)
} catch {
  Exit-InstrumentFailure ("the directory could not be enumerated: {0} ({1})" -f $abs, $_.Exception.Message)
}
$top = @($all | Where-Object { $_.DirectoryName -eq $info.FullName })
$totalBytes = 0
foreach ($f in $all) { $totalBytes += [int64]$f.Length }

Write-Output ("FILE_COUNT={0}" -f $all.Count)
Write-Output ("TOP_LEVEL_FILES={0}" -f $top.Count)
Write-Output ("TOTAL_BYTES={0}" -f $totalBytes)
if ($all.Count -eq 0) {
  Write-Output 'POPULATION=empty'
} else {
  Write-Output 'POPULATION=non-empty'
}
Write-Output 'READING=ok'
exit 0
