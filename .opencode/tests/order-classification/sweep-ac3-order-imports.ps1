<#
  Spec #3245 - F-C14: the open/close/toggle paths carry no order-classification import.

  Scans FOUR named files and prints each resolved path, so a renamed or moved file is visible rather
  than silently absent. Exit codes:
    0 = every named file exists and carries 0 matches, and the positive control fired
    1 = a violation (a match, or a named file that no longer exists)
    2 = NOT RUN (missing root, zero files, or a positive control that did not fire)

  ASCII only: PowerShell 5.1 decodes a BOM-less .ps1 through the local ANSI code page.
#>
[CmdletBinding()]
param(
  [string]$Root
)

$ErrorActionPreference = 'Stop'

function Get-RepoRoot {
  param([string]$Explicit)
  if ($Explicit -and $Explicit.Trim() -ne '') {
    return [System.IO.Path]::GetFullPath($Explicit)
  }
  return [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..\..'))
}

$root = Get-RepoRoot $Root

$targets = @(
  'apps\ui\src\applications\home\hooks\useAppOpenRequests.ts',
  'apps\ui\src\shared\doom-mode\useDoomModeSkill.ts',
  'apps\ui\src\shared\doom-mode\useDoomMode.ts',
  'apps\ui\src\shared\components\companion\skillBridge.ts'
)
$patterns = @(
  'shared/order',
  'classifyOrder',
  'ORDER_RISK_CLASSES',
  'registerOrderSurface',
  'resolveOrderDecision'
)
$controlRel = 'apps\ui\src\shared\order\index.ts'
$controlTokens = @('ORDER_RISK_CLASSES', 'classifyOrder', 'registerOrderSurface')

Write-Output ("PATTERN SET: {0}" -f ($patterns -join ', '))
Write-Output ("TARGETS: {0} named files" -f $targets.Count)

$fail = $false
$scanned = 0
$totalHits = 0

foreach ($rel in $targets) {
  $full = Join-Path $root $rel
  if (-not (Test-Path -LiteralPath $full)) {
    Write-Output ("MISSING: {0} - the subject is gone, so this row's absence reading is not evidence - FAIL" -f $rel)
    $fail = $true
    continue
  }
  $scanned += 1
  Write-Output ("RESOLVED: {0}" -f $full)
  $text = [System.IO.File]::ReadAllText($full)
  $lines = $text -split "`n"
  $lineNo = 0
  $fileHits = 0
  foreach ($line in $lines) {
    $lineNo += 1
    $clean = $line.TrimEnd("`r")
    foreach ($pattern in $patterns) {
      if ($clean.IndexOf($pattern, [System.StringComparison]::Ordinal) -ge 0) {
        Write-Output ("  HIT {0}:{1} [{2}] {3}" -f $rel, $lineNo, $pattern, $clean.Trim())
        $fileHits += 1
      }
    }
  }
  Write-Output ("  {0}: {1} match(es) - {2}" -f $rel, $fileHits, $(if ($fileHits -eq 0) { 'PASS' } else { 'FAIL' }))
  $totalHits += $fileHits
}

Write-Output ("SCAN: {0} of {1} named files read; {2} match(es) in total (expected 0)" -f $scanned, $targets.Count, $totalHits)
if ($totalHits -gt 0) { $fail = $true }

# ---- Positive control: the same pattern set must find the tokens in the order barrel.
$controlPath = Join-Path $root $controlRel
if (-not (Test-Path -LiteralPath $controlPath)) {
  Write-Output "NOT RUN: the positive-control file is missing: $controlRel (FAILED DRIVE)"
  exit 2
}
$controlText = [System.IO.File]::ReadAllText($controlPath)
$controlMissing = @()
foreach ($token in $controlTokens) {
  $count = ([regex]::Matches($controlText, [regex]::Escape($token))).Count
  Write-Output ("CONTROL: '{0}' in {1} = {2} (expected > 0)" -f $token, $controlRel, $count)
  if ($count -eq 0) { $controlMissing += $token }
}
if ($controlMissing.Count -gt 0) {
  Write-Output ("NOT RUN: the positive control did not fire for [{0}], so a zero read is unproven (FAILED DRIVE)" -f ($controlMissing -join ', '))
  exit 2
}

if ($fail) {
  Write-Output 'RESULT: FAIL'
  exit 1
}
Write-Output 'RESULT: PASS'
exit 0
