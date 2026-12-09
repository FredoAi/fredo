<#
  Spec #3357 - R-5d: nothing in the pipeline MACHINE consults the disk guard, so no spec's
  ability to reach `done` / `canceled` depends on a disk reading.

  SCOPE IS THE PRODUCT SOURCE ONLY: `.opencode/scripts/pipeline/src/` (recursively, every
  regular file). The plan's own prose, the playbooks, and this suite all spell the tool's name,
  so scanning them would make the row red for the documentation that describes the tool. Only
  the machine's Rust source can make a transition depend on it.

  THE TOKENS ARE CONSTRUCTED AT RUN TIME from parts, so this probe's own source is not a hit
  against itself and so the literal can never drift into the file it searches (G-431).

  THE CROSS-CHECK IS THE NON-VACUITY LEG (G-469(d) / G-524): the SAME probe over the SAME roots
  searching a token that MUST exist there (the `prune` verb) has to find at least one hit. A
  zero-hit report from a scan that has never been shown to find anything is not evidence.

  Exit codes (argument contract; never a default):
    0 = the roots were scanned and every count printed. Hit counts are READINGS - the ROW decides
        what they mean (0 hits is the fix-world answer, above 0 the defect-world one).
    2 = INSTRUMENT FAILURE - the root is missing, zero files were examined, a file could not be
        read, or the cross-check token found nothing (the universe is misaimed, so the guard
        count says nothing).

  Usage:
    powershell -NoProfile -File .opencode/tests/disk-space-guard/scripts/probe-machine-refs.ps1

  ASCII only: PowerShell 5.1 decodes a BOM-less .ps1 through the local ANSI code page.
#>
[CmdletBinding()]
param(
  [string]$RepoRoot = '',
  [string[]]$Roots = @('.opencode/scripts/pipeline/src')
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
  Write-Output 'READING=none'
  exit 2
}

# `$repoRootPath` (never `$root`): PowerShell variables are CASE-INSENSITIVE, so a local named
# `$root` would overwrite the `$Roots` scan-root parameter and the scan would then walk one path
# derived from a directory name. This is the G-306 class (a local shadowing a parameter).
$repoRootPath = Resolve-RepoRoot $RepoRoot
Write-Output 'PROBE=machine-refs'
Write-Output ("REPO_ROOT={0}" -f $repoRootPath)

# The tokens, assembled from parts so this file never carries the literal it searches for.
# The Rust-idiomatic snake_case spelling is included beside the kebab one: a call site in the
# machine would most likely name the script as `disk_space_guard`, so scanning only the kebab
# spelling would miss the very shape the row exists to catch.
$tokens = @(
  ('disk-space' + '-guard'),
  ('disk_space' + '_guard'),
  ('FREDO_DISK_' + 'MIN_FREE_GB'),
  ('MinFree' + 'Gb')
)
$crossCheckToken = ('pr' + 'une')

Write-Output ("TOKENS={0}" -f ($tokens -join ','))
Write-Output ("CROSS_CHECK_TOKEN={0}" -f $crossCheckToken)

$files = New-Object System.Collections.Generic.List[object]
foreach ($r in $Roots) {
  $abs = $r
  if (-not [System.IO.Path]::IsPathRooted($abs)) {
    $abs = Join-Path $repoRootPath $abs
  }
  $abs = [System.IO.Path]::GetFullPath($abs)
  Write-Output ("ROOT={0}" -f $abs)
  if (-not (Test-Path -LiteralPath $abs)) {
    Exit-InstrumentFailure ("a scan root does not exist: {0} (a missing root is not a clean scan)" -f $abs)
  }
  $info = Get-Item -LiteralPath $abs
  if (-not $info.PSIsContainer) {
    Exit-InstrumentFailure ("a scan root is a FILE, not a directory: {0}" -f $abs)
  }
  try {
    $found = @(Get-ChildItem -LiteralPath $abs -Recurse -File -Force)
  } catch {
    Exit-InstrumentFailure ("a scan root could not be enumerated: {0} ({1})" -f $abs, $_.Exception.Message)
  }
  foreach ($f in $found) { $files.Add($f) }
}

Write-Output ("EXAMINED_FILES={0}" -f $files.Count)
if ($files.Count -eq 0) {
  Exit-InstrumentFailure 'the scan examined zero files; a zero-scan is a FAILED DRIVE, never a PASS'
}

# Read every file ONCE into memory, then count each token. A file that cannot be read is an
# instrument failure: silently skipping it would make the scan report a clean root it never saw.
$texts = New-Object System.Collections.Generic.List[object]
foreach ($f in $files) {
  try {
    $text = [System.IO.File]::ReadAllText($f.FullName)
  } catch {
    Exit-InstrumentFailure ("a scanned file could not be read: {0} ({1})" -f $f.FullName, $_.Exception.Message)
  }
  $rel = $f.FullName
  if ($rel.StartsWith($repoRootPath, [System.StringComparison]::OrdinalIgnoreCase)) {
    $rel = $rel.Substring($repoRootPath.Length).TrimStart('\', '/').Replace('\', '/')
  }
  $texts.Add([pscustomobject]@{ rel = $rel; text = $text })
}
Write-Output ("FILES_READ={0}" -f $texts.Count)

$hits = New-Object System.Collections.Generic.List[object]
foreach ($entry in $texts) {
  $lines = $entry.text -split "`r?`n"
  $lineNo = 0
  foreach ($line in $lines) {
    $lineNo += 1
    foreach ($t in $tokens) {
      if ($line.IndexOf($t, [System.StringComparison]::OrdinalIgnoreCase) -ge 0) {
        $hits.Add(("{0}:{1} [{2}] {3}" -f $entry.rel, $lineNo, $t, $line.Trim()))
        break
      }
    }
  }
}
Write-Output ("HIT_COUNT={0}" -f $hits.Count)
foreach ($h in $hits) { Write-Output ("HIT {0}" -f $h) }

# Cross-check: the same roots, same reader, a token that MUST be present.
$crossHits = New-Object System.Collections.Generic.List[object]
foreach ($entry in $texts) {
  $lines = $entry.text -split "`r?`n"
  $lineNo = 0
  foreach ($line in $lines) {
    $lineNo += 1
    if ($line.IndexOf($crossCheckToken, [System.StringComparison]::OrdinalIgnoreCase) -ge 0) {
      $crossHits.Add(("{0}:{1} {2}" -f $entry.rel, $lineNo, $line.Trim()))
    }
  }
}
Write-Output ("CROSS_CHECK_HITS={0}" -f $crossHits.Count)
foreach ($h in $crossHits) { Write-Output ("CROSS_CHECK_HIT {0}" -f $h) }

if ($crossHits.Count -eq 0) {
  Exit-InstrumentFailure ("the cross-check token '{0}' found NOTHING over {1} file(s) - the scan is misaimed, so its guard count of {2} says nothing" -f $crossCheckToken, $files.Count, $hits.Count)
}

Write-Output 'READING=ok'
exit 0
