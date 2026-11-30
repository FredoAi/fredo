<#
  Spec #3245 - F-C6: the order classification model is stated in ONE place and DERIVED, not transcribed.

  Prints its scanned-file count, the pattern set, the positive controls and each check's observed
  number. Exit codes (argument contract - never a default):
    0 = every check passed
    1 = a violation (the invariant does not hold)
    2 = NOT RUN (the scan could not be made - missing root, zero files, or a positive control failed);
        a zero-scan or a control-less run is a FAILED DRIVE, never a PASS.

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

$patternModel = 'export\s+const\s+ORDER_CLASSIFICATION_MODEL'
$wireframeIds = @(
  'wireframe.selection.describe',
  'wireframe.element.fill',
  'wireframe.element.delete',
  'wireframe.document.new'
)
$classLiteral = '[''"]read[''"]'

Write-Output "PATTERN A: $patternModel"
Write-Output ("PATTERN B: the four wireframe action ids, inside shared/order/orderClassification.ts")
Write-Output "PATTERN C: a line carrying all four class strings in one array literal, outside actionRisk.ts"

$fail = $false
$notRun = $false

# ---- Check A: exactly one production definition, in orderClassification.ts.
$defFiles = @()
$defTotal = 0
foreach ($f in $files) {
  $text = [System.IO.File]::ReadAllText($f.FullName)
  $hits = ([regex]::Matches($text, $patternModel)).Count
  if ($hits -gt 0) {
    $defFiles += ("{0} ({1})" -f (Get-RelPath $f.FullName), $hits)
    $defTotal += $hits
  }
}
$expectedDef = 'apps\ui\src\shared\order\orderClassification.ts'
$inExpected = @($defFiles | Where-Object { $_ -like ($expectedDef + '*') }).Count
if ($defTotal -eq 1 -and $inExpected -eq 1) {
  Write-Output "CHECK A: 1 definition, in $expectedDef - PASS"
} else {
  Write-Output ("CHECK A: {0} definition(s) in [{1}] - expected exactly 1 in {2} - FAIL" -f `
    $defTotal, ($defFiles -join '; '), $expectedDef)
  $fail = $true
}

# ---- Check B: no per-action risk is transcribed into the model file.
$ocRel = 'apps\ui\src\shared\order\orderClassification.ts'
$ocPath = Join-Path $root $ocRel
if (-not (Test-Path -LiteralPath $ocPath)) {
  Write-Output "NOT RUN: $ocRel is missing (the row's subject does not exist yet)"
  exit 2
}
$ocText = [System.IO.File]::ReadAllText($ocPath)
$idHits = 0
foreach ($id in $wireframeIds) {
  $count = ([regex]::Matches($ocText, [regex]::Escape($id))).Count
  $idHits += $count
  if ($count -gt 0) {
    Write-Output ("  found wireframe id '{0}' x{1} in {2}" -f $id, $count, $ocRel)
  }
}
if ($idHits -eq 0) {
  Write-Output "CHECK B: 0 wireframe action-id literals in $ocRel (the table is derived) - PASS"
} else {
  Write-Output ("CHECK B: {0} wireframe action-id literal(s) in {1} - FAIL (transcribed table)" -f $idHits, $ocRel)
  $fail = $true
}

# ---- Check C: no second runtime array of the four class strings outside actionRisk.ts.
$arRel = 'apps\ui\src\shared\order\actionRisk.ts'
$arPath = Join-Path $root $arRel
if (-not (Test-Path -LiteralPath $arPath)) {
  Write-Output "NOT RUN: $arRel is missing (the vocabulary's owner does not exist)"
  exit 2
}
$secondArrays = @()
foreach ($f in $files) {
  $rel = Get-RelPath $f.FullName
  if ($rel -eq $arRel) { continue }
  $text = [System.IO.File]::ReadAllText($f.FullName)
  $lines = $text -split "`r?`n"
  $lineNo = 0
  foreach ($line in $lines) {
    $lineNo += 1
    if ($line -notmatch $classLiteral) { continue }
    if ($line -notmatch '[''"]changing[''"]') { continue }
    if ($line -notmatch '[''"]destructive[''"]') { continue }
    if ($line -notmatch '[''"]unknown[''"]') { continue }
    if ($line -notmatch '\[') { continue }
    $secondArrays += ("{0}:{1}" -f $rel, $lineNo)
  }
}
if ($secondArrays.Count -eq 0) {
  Write-Output "CHECK C: 0 second class arrays outside $arRel - PASS"
} else {
  Write-Output ("CHECK C: {0} second class array(s) - FAIL: {1}" -f $secondArrays.Count, ($secondArrays -join ', '))
  $fail = $true
}

# ---- Positive controls: the instrument must see what it is looking for.
$arText = [System.IO.File]::ReadAllText($arPath)
$controlVocab = ([regex]::Matches($arText, 'ORDER_RISK_CLASSES')).Count
$wRel = 'apps\ui\src\shared\order\wireframeOrderSurface.ts'
$wPath = Join-Path $root $wRel
$controlIds = 0
if (Test-Path -LiteralPath $wPath) {
  $wText = [System.IO.File]::ReadAllText($wPath)
  foreach ($id in $wireframeIds) {
    $controlIds += ([regex]::Matches($wText, [regex]::Escape($id))).Count
  }
}
Write-Output "CONTROL 1: ORDER_RISK_CLASSES in $arRel = $controlVocab (expected > 0)"
Write-Output "CONTROL 2: the four action ids in $wRel = $controlIds (expected >= 4)"
if ($controlVocab -eq 0 -or $controlIds -lt 4) {
  Write-Output 'NOT RUN: a positive control did not fire, so the instrument cannot be trusted (FAILED DRIVE)'
  exit 2
}

if ($fail) {
  Write-Output 'RESULT: FAIL'
  exit 1
}
Write-Output 'RESULT: PASS'
exit 0
