<#
  Spec #3433 - F-26: the RETIRED census datum (Spec #3291's frozen scheduled-gap descriptor) is gone
  from product source, and survives in the durable suite ONLY inside the named evidence allowlist.

  Population (the SET is derived from the claims, not from a previous list):
    A) PRODUCT SOURCE   apps\ui\src/**  and  apps\tauri/**          -> expected 0 hit lines
    B) DURABLE SUITE    .opencode\tests/**                          -> allowed ONLY at $allowlist below

  Why two populations: the retirement row must QUOTE the retired token to prove its absence (G-430), and
  this sweep is itself apparatus that has to spell it (G-431), so a single "zero everywhere" predicate
  would contradict its own instrument. The allowlist is therefore ENUMERATED (path -> allowed hit
  LINES), and the sweep prints every hit line so a new occurrence is visible in the receipt rather than
  hidden behind a path.

  Exit codes:
    0 = product source clean, every durable hit inside the allowlist, and the planted-token control fired
    1 = a violation (a product-source hit, or a durable hit outside / above the allowance)
    2 = NOT RUN (a scanned root is missing or empty, or the control did not fire)

  ASCII only: PowerShell 5.1 decodes a BOM-less .ps1 through the local ANSI code page.
#>
[CmdletBinding()]
param(
  [string]$Root,
  [string]$PlantedToken
)

$ErrorActionPreference = 'Stop'

$tokens = @('INSTALLED_ORDER_UNSHIPPED', 'InstalledOrderUnshipped', 'act-leg-not-shipped')

$productRoots = @('apps\ui\src', 'apps\tauri')
$durableRoot = '.opencode\tests'
$extensions = @('.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.rs', '.md', '.ps1', '.json', '.toml', '.yml', '.yaml')
$excludedNames = @('node_modules', 'target', 'dist', 'build', 'gen', '.git')

# Allowance: repo-relative path (forward slashes) -> the number of HIT LINES it may carry.
# Re-read at the tested tip; a line count that grows is a violation (a new occurrence cannot hide).
$allowlist = @{
  '.opencode/tests/installed-order/functional.md'                    = 3
  '.opencode/tests/order-run/regression.md'                          = 1
  '.opencode/tests/installed-order/sweep-census-datum-retirement.ps1' = 1
}

function Get-RepoRoot {
  param([string]$Explicit)
  if ($Explicit -and $Explicit.Trim() -ne '') {
    return [System.IO.Path]::GetFullPath($Explicit)
  }
  return [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..\..'))
}

function Get-RelativePath {
  param([string]$Root, [string]$Full)
  $normalizedRoot = $Root.TrimEnd('\', '/')
  $rel = $Full.Substring($normalizedRoot.Length).TrimStart('\', '/')
  return ($rel -replace '\\', '/')
}

function Test-Tokens {
  param([string]$Text)
  $found = New-Object System.Collections.Generic.List[string]
  foreach ($token in $tokens) {
    $count = ([regex]::Matches($Text, [regex]::Escape($token))).Count
    if ($count -gt 0) { $found.Add(("{0} x{1}" -f $token, $count)) }
  }
  return $found.ToArray()
}

function Get-ScanFiles {
  param([string]$Base, [string[]]$Extensions, [string[]]$ExcludedNames, [ref]$Excluded)
  $files = New-Object System.Collections.Generic.List[string]
  if (-not (Test-Path -LiteralPath $Base)) { return $files.ToArray() }
  $stack = New-Object System.Collections.Generic.Stack[string]
  $stack.Push($Base)
  while ($stack.Count -gt 0) {
    $dir = $stack.Pop()
    foreach ($child in (Get-ChildItem -LiteralPath $dir -Directory)) {
      if ($ExcludedNames -contains $child.Name) { $Excluded.Value += 1; continue }
      $stack.Push($child.FullName)
    }
    foreach ($file in (Get-ChildItem -LiteralPath $dir -File)) {
      if ($Extensions -contains $file.Extension.ToLowerInvariant()) { $files.Add($file.FullName) }
      else { $Excluded.Value += 1 }
    }
  }
  return $files.ToArray()
}

$root = Get-RepoRoot $Root
Write-Output ("ROOT: {0}" -f $root)
Write-Output ("TOKEN SET (retired): {0}" -f ($tokens -join ', '))

$violations = 0

# ---- A) product source: expected ZERO.
$productExamined = 0
$productExcluded = 0
foreach ($rel in $productRoots) {
  $base = Join-Path $root $rel
  if (-not (Test-Path -LiteralPath $base)) {
    Write-Output ("NOT RUN: a product root is missing: {0} (FAILED DRIVE)" -f $rel)
    exit 2
  }
  $excluded = 0
  $files = Get-ScanFiles -Base $base -Extensions $extensions -ExcludedNames $excludedNames -Excluded ([ref]$excluded)
  $productExcluded += $excluded
  Write-Output ("PRODUCT ROOT: {0} -> {1} file(s) read, {2} excluded" -f $rel, $files.Count, $excluded)
  $productExamined += $files.Count
  foreach ($file in $files) {
    $text = [System.IO.File]::ReadAllText($file)
    $found = Test-Tokens $text
    if ($found.Count -gt 0) {
      $relPath = Get-RelativePath -Root $root -Full $file
      Write-Output ("HIT [product] {0} :: {1}" -f $relPath, ($found -join '; '))
      $violations += 1
    }
  }
}
if ($productExamined -eq 0) {
  Write-Output 'NOT RUN: the product population is empty (a zero-examination pass is not green)'
  exit 2
}
Write-Output ("PRODUCT SOURCE: {0} file(s) examined, {1} excluded, expected 0 hit line(s)" -f $productExamined, $productExcluded)

# ---- B) durable suite: allowed ONLY at the enumerated allowance.
$durableBase = Join-Path $root $durableRoot
if (-not (Test-Path -LiteralPath $durableBase)) {
  Write-Output ("NOT RUN: the durable-suite root is missing: {0} (FAILED DRIVE)" -f $durableRoot)
  exit 2
}
$durableExcluded = 0
$durableFiles = Get-ScanFiles -Base $durableBase -Extensions $extensions -ExcludedNames $excludedNames -Excluded ([ref]$durableExcluded)
Write-Output ("DURABLE ROOT: {0} -> {1} file(s) read, {2} excluded" -f $durableRoot, $durableFiles.Count, $durableExcluded)
if ($durableFiles.Count -eq 0) {
  Write-Output 'NOT RUN: the durable-suite population is empty (a zero-examination pass is not green)'
  exit 2
}

$durableHits = @{}
foreach ($file in $durableFiles) {
  $text = [System.IO.File]::ReadAllText($file)
  $found = Test-Tokens $text
  if ($found.Count -eq 0) { continue }
  $relPath = Get-RelativePath -Root $root -Full $file
  $lineCount = 0
  foreach ($line in ($text -split "`n")) {
    if ((Test-Tokens $line).Count -gt 0) { $lineCount += 1 }
  }
  $occurrences = 0
  foreach ($token in $tokens) { $occurrences += ([regex]::Matches($text, [regex]::Escape($token))).Count }
  $durableHits[$relPath] = $lineCount
  Write-Output ("HIT [durable] {0} :: {1} line(s), {2} occurrence(s) :: {3}" -f $relPath, $lineCount, $occurrences, ($found -join '; '))
  $allowed = 0
  if ($allowlist.ContainsKey($relPath)) { $allowed = $allowlist[$relPath] }
  if ($allowed -eq 0) {
    Write-Output ("  VIOLATION: {0} is NOT in the evidence allowlist" -f $relPath)
    $violations += 1
  }
  elseif ($lineCount -gt $allowed) {
    Write-Output ("  VIOLATION: {0} carries {1} hit line(s), allowance is {2}" -f $relPath, $lineCount, $allowed)
    $violations += 1
  }
  else {
    Write-Output ("  ALLOWED: {0} of {1} permitted hit line(s)" -f $lineCount, $allowed)
  }
}

Write-Output 'ALLOWLIST (enumerated, path -> permitted hit lines):'
foreach ($key in ($allowlist.Keys | Sort-Object)) {
  $seen = 0
  if ($durableHits.ContainsKey($key)) { $seen = $durableHits[$key] }
  Write-Output ("  {0} = {1} (seen {2})" -f $key, $allowlist[$key], $seen)
}

# ---- The control: the matcher must FIRE on the planted token and stay SILENT without it.
if (-not $PlantedToken -or $PlantedToken.Trim() -eq '') { $PlantedToken = $tokens[0] }
$controlText = ("a control line that smuggles {0} into durable prose" -f $PlantedToken)
$controlHits = (Test-Tokens $controlText).Count
$cleanText = 'a control line with no retired token in it at all'
$cleanHits = (Test-Tokens $cleanText).Count
Write-Output ("CONTROL: planted={0} -> {1} hit(s), expected > 0; clean -> {2} hit(s), expected 0" -f $PlantedToken, $controlHits, $cleanHits)
if ($controlHits -eq 0) {
  Write-Output 'NOT RUN: the planted-token control did not fire, so "no occurrence" is unproven (FAILED DRIVE)'
  exit 2
}
if ($cleanHits -ne 0) {
  Write-Output 'NOT RUN: the matcher fires on a clean line, so the token set is not specific (FAILED DRIVE)'
  exit 2
}

if ($violations -gt 0) {
  Write-Output ("RESULT: FAIL ({0} violation(s))" -f $violations)
  exit 1
}
Write-Output 'RESULT: PASS'
exit 0
