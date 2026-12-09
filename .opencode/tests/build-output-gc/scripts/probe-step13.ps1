<#
  Spec #3357 - R-4c: the orchestrator's cleanup step (step 13) invokes BOTH tools.

  The row's receipt is the playbook TEXT, not a run: `Select-String` is not a Tester shell
  pattern, so the search lives here in a committed probe.

  NON-VACUITY IS THE POINT. A search that finds nothing is indistinguishable from a search aimed
  at the wrong file, so this probe first asserts the ANCHOR `13. **Cleanup` exists in the file.
  A missing anchor is an INSTRUMENT FAILURE (the probe is misaimed), never a PASS and never a
  product FAIL. Only after the anchor is found does a zero hit count become a statement about
  the subject.

  The two invocation tokens are ASSEMBLED at run time from parts ('build-output' + '-gc.ps1'),
  so this probe's own source is not a hit against itself (G-431) and so the file can be edited
  without the probe's token set drifting.

  The non-blocker sentence and the apply-flag check are scoped to the STEP-13 REGION (the anchor
  line through the line before step 14), not the whole playbook: a phrase like "never a blocker"
  elsewhere in a 400-line file must not satisfy a row about step 13.

  Exit codes (argument contract; never a default):
    0 = the anchor was found and the hit counts were printed. This is a READING: 0 hits is a
        legitimate (defect-world) answer and the ROW decides what it means.
    2 = INSTRUMENT FAILURE - the playbook is missing/unreadable, the anchor `13. **Cleanup` was
        not found, the examined line count is 0, or the anchor's own line count is 0.

  Usage:
    powershell -NoProfile -File .opencode/tests/build-output-gc/scripts/probe-step13.ps1

  ASCII only: PowerShell 5.1 decodes a BOM-less .ps1 through the local ANSI code page.
#>
[CmdletBinding()]
param(
  [string]$Playbook = 'docs/agentic-pipeline/playbooks/orchestrator.md',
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
  Write-Output 'READING=none'
  exit 2
}

$root = Resolve-RepoRoot $RepoRoot
$abs = $Playbook
if (-not [System.IO.Path]::IsPathRooted($abs)) {
  $abs = Join-Path $root $abs
}
$abs = [System.IO.Path]::GetFullPath($abs)

Write-Output 'PROBE=step13'
Write-Output ("REPO_ROOT={0}" -f $root)
Write-Output ("PLAYBOOK={0}" -f $abs)

if (-not (Test-Path -LiteralPath $abs)) {
  Exit-InstrumentFailure ("the playbook is missing: {0}" -f $abs)
}
try {
  $lines = [System.IO.File]::ReadAllLines($abs)
} catch {
  Exit-InstrumentFailure ("the playbook could not be read: {0} ({1})" -f $abs, $_.Exception.Message)
}
Write-Output ("EXAMINED_LINES={0}" -f $lines.Count)
if ($lines.Count -eq 0) {
  Exit-InstrumentFailure 'the playbook read as zero lines'
}

# The anchor. Assembled so this probe's source does not carry the literal it searches for.
$anchor = '13. **' + 'Cleanup'
$anchorRe = [regex]::Escape($anchor)
$anchorLines = @()
$lineNo = 0
foreach ($line in $lines) {
  $lineNo += 1
  if ($line -cmatch $anchorRe) { $anchorLines += $lineNo }
}
Write-Output ("ANCHOR_TOKEN={0}" -f $anchor)
Write-Output ("ANCHOR_HITS={0}" -f $anchorLines.Count)
if ($anchorLines.Count -eq 0) {
  Exit-InstrumentFailure ("the anchor '{0}' was NOT found in {1} - the probe is misaimed, so its hit counts say nothing" -f $anchor, $abs)
}
Write-Output ("ANCHOR_LINES={0}" -f ($anchorLines -join ','))

$gcToken = 'build-output' + '-gc.ps1'
$guardToken = 'disk-space' + '-guard.ps1'
Write-Output ("TOKEN_GC={0}" -f $gcToken)
Write-Output ("TOKEN_GUARD={0}" -f $guardToken)

function Get-Hits {
  param($Lines, [string]$Token)
  $out = @()
  $n = 0
  foreach ($l in $Lines) {
    $n += 1
    if ($l.IndexOf($Token, [System.StringComparison]::OrdinalIgnoreCase) -ge 0) {
      $out += ("{0}: {1}" -f $n, $l.Trim())
    }
  }
  return $out
}

$gcHits = @(Get-Hits -Lines $lines -Token $gcToken)
$guardHits = @(Get-Hits -Lines $lines -Token $guardToken)

Write-Output ("GC_HITS={0}" -f $gcHits.Count)
foreach ($h in $gcHits) { Write-Output ("GC_HIT {0}" -f $h) }
Write-Output ("GUARD_HITS={0}" -f $guardHits.Count)
foreach ($h in $guardHits) { Write-Output ("GUARD_HIT {0}" -f $h) }

# The step-13 REGION: from the anchor line to the next line that opens a new numbered step. The
# non-blocker sentence and the apply-flag check are scoped HERE, because a phrase like "never a
# blocker" elsewhere in a 400-line playbook would otherwise satisfy a row about step 13.
$regionStart = $anchorLines[0]
# Half-open 0-based end index: the line that opens step 14, or one past the file's last line.
$regionEnd = $lines.Count
for ($k = $regionStart; $k -lt $lines.Count; $k++) {
  if ($lines[$k] -match '^\s*14\.\s') { $regionEnd = $k; break }
}
$region = @()
for ($k = ($regionStart - 1); $k -lt $regionEnd; $k++) { $region += $lines[$k] }
Write-Output ("STEP13_REGION_LINES={0}" -f $region.Count)

# The guard line must carry NO apply flag; report any line that names the guard AND an apply flag.
$guardApply = @()
$n = $regionStart - 1
foreach ($l in $region) {
  $n += 1
  if ($l.IndexOf($guardToken, [System.StringComparison]::OrdinalIgnoreCase) -ge 0) {
    if ($l -match '-Apply') { $guardApply += ("{0}: {1}" -f $n, $l.Trim()) }
  }
}
Write-Output ("GUARD_WITH_APPLY={0}" -f $guardApply.Count)
foreach ($h in $guardApply) { Write-Output ("GUARD_APPLY_HIT {0}" -f $h) }

# The never-a-blocker sentence: the guard's exit code is recorded, never enforced.
$blockerTerms = @('never a blocker', 'not a blocker', 'never blocks', 'never gates', 'never withholds')
$blockerHits = @()
$n = $regionStart - 1
foreach ($l in $region) {
  $n += 1
  foreach ($t in $blockerTerms) {
    if ($l.IndexOf($t, [System.StringComparison]::OrdinalIgnoreCase) -ge 0) {
      $blockerHits += ("{0} [{1}]: {2}" -f $n, $t, $l.Trim())
      break
    }
  }
}
Write-Output ("NON_BLOCKER_HITS={0}" -f $blockerHits.Count)
foreach ($h in $blockerHits) { Write-Output ("NON_BLOCKER_HIT {0}" -f $h) }

Write-Output 'READING=ok'
exit 0
