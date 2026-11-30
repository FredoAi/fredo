<#
  Spec #3245 - F-C6: the order classification model is stated in ONE place and DERIVED, not transcribed.

  Prints its scanned-file count, the pattern set, the positive controls and each check's observed
  number. Check C's POPULATION is IMPLEMENTATION files only: any path containing '__tests__' and any
  '*.test.ts' / '*.test.tsx' file is excluded, and the receipt prints the examined and excluded
  counts, because a TEST assertion that spells the four class strings (#3243's vocabulary pin at
  __tests__/actionRisk.test.ts:47) is a test input, not a second RUNTIME array. Exit codes
  (argument contract - never a default):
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
Write-Output "PATTERN C: a line carrying all four class strings in one array literal, outside actionRisk.ts, in IMPLEMENTATION files (test files are not examined)"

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

# ---- Check C: no second RUNTIME array of the four class strings outside actionRisk.ts.
#      Scope = IMPLEMENTATION files. '__tests__' paths and '*.test.ts' / '*.test.tsx' files are
#      OUT of this check's population: a test assertion that spells the four class strings
#      (the #3243 vocabulary pin at shared/order/__tests__/actionRisk.test.ts:47) is a test
#      input, not a runtime array the product can read. The bound is PRINTED (examined and
#      excluded counts), never implied - a reader must be able to see what this check did not
#      look at. The scan is LINE-scoped: a four-class array split across several lines is not
#      detected here, which is another reason the receipt states its scope.
$arRel = 'apps\ui\src\shared\order\actionRisk.ts'
$arPath = Join-Path $root $arRel
if (-not (Test-Path -LiteralPath $arPath)) {
  Write-Output "NOT RUN: $arRel is missing (the vocabulary's owner does not exist)"
  exit 2
}
$excludedCount = 0
$implFiles = @()
foreach ($f in $files) {
  $rel = Get-RelPath $f.FullName
  if ($rel -like '*__tests__*' -or $f.Name -like '*.test.ts' -or $f.Name -like '*.test.tsx') {
    $excludedCount += 1
    continue
  }
  if ($rel -eq $arRel) { continue }
  $implFiles += $f
}
Write-Output ("CHECK C POPULATION: {0} implementation .ts/.tsx file(s) examined, {1} test file(s) excluded (__tests__ / *.test.ts / *.test.tsx), of {2} scanned; {3} is the owner and is skipped" -f `
  $implFiles.Count, $excludedCount, $files.Count, $arRel)
if ($implFiles.Count -eq 0) {
  Write-Output 'NOT RUN: Check C examined zero implementation files (a zero-scan is a FAILED DRIVE, never a PASS)'
  exit 2
}
$secondArrays = @()
foreach ($f in $implFiles) {
  $rel = Get-RelPath $f.FullName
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
  Write-Output ("CHECK C: 0 second runtime class arrays in {0} implementation file(s) outside {1} (test files are not examined) - PASS" -f `
    $implFiles.Count, $arRel)
} else {
  Write-Output ("CHECK C: {0} second runtime class array(s) in {1} implementation file(s) outside {2} (test files are not examined) - FAIL: {3}" -f `
    $secondArrays.Count, $implFiles.Count, $arRel, ($secondArrays -join ', '))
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
