<#
  Spec #3245 - F-C20 (the sweep half): the ask's sentence has ONE copy source and reuses the shipped
  join rule. The ASCII/whitespace and join-output assertions are UNIT assertions in orderReply.test.ts
  (no file sweep can read a rendered string); this script covers the static half.

  Exit codes:
    0 = exactly one definition, in orderReply.ts, the join rule is imported, no second join exists
    1 = a violation (a second definition, a second join, or the import missing)
    2 = NOT RUN (a file is missing, the scan is empty, or the control did not fire)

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
$ui = Join-Path $root 'apps\ui\src'
if (-not (Test-Path -LiteralPath $ui)) {
  Write-Output "NOT RUN: the UI source root is missing: $ui"
  exit 2
}

function Get-RelPath {
  param([string]$Full)
  if ($Full.StartsWith($root, [System.StringComparison]::OrdinalIgnoreCase)) {
    return $Full.Substring($root.Length).TrimStart('\', '/')
  }
  return $Full
}

$files = @(Get-ChildItem -LiteralPath $ui -Recurse -File |
  Where-Object { $_.Extension -eq '.ts' -or $_.Extension -eq '.tsx' })
Write-Output ("SCAN: {0} .ts/.tsx files under {1}" -f $files.Count, $ui)
if ($files.Count -eq 0) {
  Write-Output 'NOT RUN: the scan found no files (a zero-scan is a FAILED DRIVE, never a PASS)'
  exit 2
}

$definitionPattern = 'export\s+function\s+orderAskWhichActionReply'
$expectedRel = 'apps\ui\src\shared\order\orderReply.ts'
$expectedPath = Join-Path $root $expectedRel
if (-not (Test-Path -LiteralPath $expectedPath)) {
  Write-Output "NOT RUN: the copy source is missing: $expectedRel"
  exit 2
}

$fail = $false

# ---- Check A: exactly one definition, in the ONE copy source.
$defs = @()
$defTotal = 0
foreach ($f in $files) {
  $text = [System.IO.File]::ReadAllText($f.FullName)
  $hits = ([regex]::Matches($text, $definitionPattern)).Count
  if ($hits -gt 0) {
    $defs += ("{0} ({1})" -f (Get-RelPath $f.FullName), $hits)
    $defTotal += $hits
  }
}
$inExpected = @($defs | Where-Object { $_ -like 'apps\ui\src\shared\order\orderReply.ts*' }).Count
Write-Output ("PATTERN A (definition): {0}" -f $definitionPattern)
if ($defTotal -eq 1 -and $inExpected -eq 1) {
  Write-Output "CHECK A: 1 definition, in $expectedRel - PASS"
} else {
  Write-Output ("CHECK A: {0} definition(s) in [{1}] - expected exactly 1 in {2} - FAIL" -f `
    $defTotal, ($defs -join '; '), $expectedRel)
  Write-Output '  a component-local constant for the question is a SECOND copy source and this is the check that sees it'
  $fail = $true
}

# ---- Check B: the join rule is imported, never re-implemented.
$replyText = [System.IO.File]::ReadAllText($expectedPath)
$joinImport = ([regex]::Matches($replyText, 'joinCandidateNames')).Count
Write-Output ("PATTERN B1 (join import): joinCandidateNames in {0} = {1} (expected > 0)" -f $expectedRel, $joinImport)
if ($joinImport -eq 0) {
  Write-Output 'CHECK B1: the shipped join rule is NOT referenced in the copy source - FAIL'
  $fail = $true
} else {
  Write-Output 'CHECK B1: PASS'
}

$decisionRel = 'apps\ui\src\shared\order\orderDecision.ts'
$second = @()
foreach ($rel in @($expectedRel, $decisionRel)) {
  $full = Join-Path $root $rel
  if (-not (Test-Path -LiteralPath $full)) {
    Write-Output "  (skip: $rel does not exist)"
    continue
  }
  $text = [System.IO.File]::ReadAllText($full)
  $lines = $text -split "`n"
  $lineNo = 0
  foreach ($line in $lines) {
    $lineNo += 1
    $clean = $line.TrimEnd("`r")
    if ($clean -match "\.join\(\s*['`"]") {
      $second += ("{0}:{1}" -f $rel, $lineNo)
      Write-Output ("  HIT {0}:{1} {2}" -f $rel, $lineNo, $clean.Trim())
    }
  }
}
Write-Output ("PATTERN B2 (second join): a literal .join(...) separator in {0} or {1}" -f $expectedRel, $decisionRel)
if ($second.Count -eq 0) {
  Write-Output 'CHECK B2: 0 hand-rolled joins - PASS'
} else {
  Write-Output ("CHECK B2: {0} hand-rolled join(s) - FAIL (the shipped join rule must be reused)" -f $second.Count)
  $fail = $true
}

# ---- Positive control: the join rule's own owner is visible to this instrument.
$controlRel = 'apps\ui\src\shared\components\companion\appOpenReply.ts'
$controlPath = Join-Path $root $controlRel
if (-not (Test-Path -LiteralPath $controlPath)) {
  Write-Output "NOT RUN: the join rule's owner is missing: $controlRel (FAILED DRIVE)"
  exit 2
}
$controlText = [System.IO.File]::ReadAllText($controlPath)
$controlHits = ([regex]::Matches($controlText, 'export\s+function\s+joinCandidateNames')).Count
Write-Output ("CONTROL: 'export function joinCandidateNames' in {0} = {1} (expected 1)" -f $controlRel, $controlHits)
if ($controlHits -ne 1) {
  Write-Output 'NOT RUN: the positive control did not fire, so the join assertions are unproven (FAILED DRIVE)'
  exit 2
}

if ($fail) {
  Write-Output 'RESULT: FAIL'
  exit 1
}
Write-Output 'RESULT: PASS'
exit 0
