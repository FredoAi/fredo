<#
  Spec #3245 - F-C19: the order modules are PURE (no React, no DOM adapter, no IPC).
  Spec #3433 - F-RM-5 / NFR-1: the module list is the sweep's POPULATION, and a module the
  list omits is never examined. `orderRun.ts` (ST-2's run datum) is a member, so a
  zero-examination pass can never read as clean (G-524 / G-586).

  Exit codes:
    0 = every listed module exists, carries 0 forbidden imports, and the control fired
    1 = a violation (a forbidden import)
    2 = NOT RUN (a module is missing, or the control did not fire)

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

$modules = @(
  'apps\ui\src\shared\order\orderClassification.ts',
  'apps\ui\src\shared\order\orderDecision.ts',
  'apps\ui\src\shared\order\orderRun.ts'
)
$patterns = @('react', 'react-dom', 'adapterBridge', '@tauri-apps')
$controlRel = 'apps\ui\src\shared\components\companion\CompanionComposer.tsx'

Write-Output ("PATTERN SET (forbidden): {0}" -f ($patterns -join ', '))

$fail = $false
$totalHits = 0

foreach ($rel in $modules) {
  $full = Join-Path $root $rel
  if (-not (Test-Path -LiteralPath $full)) {
    Write-Output "NOT RUN: the module is missing, so purity cannot be read: $rel (row not runnable yet)"
    exit 2
  }
  Write-Output ("RESOLVED: {0}" -f $full)
  $text = [System.IO.File]::ReadAllText($full)
  $importLines = @($text -split "`n" | Where-Object { $_ -match '^\s*import\b' })
  Write-Output ("  {0}: {1} import line(s) read" -f $rel, $importLines.Count)
  $fileHits = 0
  foreach ($importLine in $importLines) {
    foreach ($pattern in $patterns) {
      if ($importLine.IndexOf($pattern, [System.StringComparison]::Ordinal) -ge 0) {
        Write-Output ("  HIT [{0}] {1}" -f $pattern, $importLine.Trim())
        $fileHits += 1
      }
    }
  }
  Write-Output ("  {0}: {1} forbidden import(s) - {2}" -f $rel, $fileHits, $(if ($fileHits -eq 0) { 'PASS' } else { 'FAIL' }))
  $totalHits += $fileHits
}

Write-Output ("SCAN: {0} module(s) read; {1} forbidden import(s) in total (expected 0)" -f $modules.Count, $totalHits)
if ($totalHits -gt 0) { $fail = $true }

# ---- Positive control: the same pattern set must fire on a component that DOES import React.
$controlPath = Join-Path $root $controlRel
if (-not (Test-Path -LiteralPath $controlPath)) {
  Write-Output "NOT RUN: the positive-control file is missing: $controlRel (FAILED DRIVE)"
  exit 2
}
$controlText = [System.IO.File]::ReadAllText($controlPath)
$controlHits = ([regex]::Matches($controlText, "from\s+'react'")).Count
Write-Output ("CONTROL: a react import in {0} = {1} (expected > 0)" -f $controlRel, $controlHits)
if ($controlHits -eq 0) {
  Write-Output 'NOT RUN: the positive control did not fire, so "no react import" is unproven (FAILED DRIVE)'
  exit 2
}

if ($fail) {
  Write-Output 'RESULT: FAIL'
  exit 1
}
Write-Output 'RESULT: PASS'
exit 0
