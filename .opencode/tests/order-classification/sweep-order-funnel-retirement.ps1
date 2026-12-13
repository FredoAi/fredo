<#
  Spec #3433 - F-RUN-9: the RETIRED turn funnel is gone from product source.

  The run replaced the funnel in the SAME change that landed it, so no second gate
  can survive it. Seven symbols were retired IN PLACE:

      beginOrderTurn  endOrderTurn  readOrderTurn  resetOrderTurnForTests
      admitToTurn     recordTurnStep  OrderTurnState

  `dispatchOrderSelection` is NOT retired (it survives as the single-selection
  wrapper) and is deliberately NOT in the pattern set.

  Population (two, because the durable suite legitimately NAMES what it retires):

    A) PRODUCT SOURCE   apps\ui\src\**  and  apps\tauri\**   -> expected 0 hit lines
       TEXT MODE: comments and string text are STRIPPED before matching, so a
       comment that mentions a retired name, or a test title that quotes one, cannot
       redden a correct tree.

    B) DURABLE SUITE    .opencode\tests\**   -> REPORTED, never a violation
       A durable row must name the retired symbols to prove their absence (G-430),
       and the re-cut rows name them in their own history. The sweep prints every
       mention so a reader can see them, and the row's OWN claim is about product
       source only (see F-RUN-9 in .opencode/tests/order-run/functional.md).

  Exit codes:
    0 = product source clean, and the planted-token control fired
    1 = a violation (a product-source hit)
    2 = NOT RUN (a scanned root is missing or empty, or the control did not fire)

  ASCII only: PowerShell 5.1 decodes a BOM-less .ps1 through the local ANSI code page.
#>
[CmdletBinding()]
param(
  [string]$Root,
  [string]$PlantedToken
)

$ErrorActionPreference = 'Stop'

$symbols = @('beginOrderTurn', 'endOrderTurn', 'readOrderTurn', 'resetOrderTurnForTests', 'admitToTurn', 'recordTurnStep', 'OrderTurnState')

$productRoots = @('apps\ui\src', 'apps\tauri')
$durableRoot = '.opencode\tests'
$extensions = @('.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.rs')
$excludedNames = @('node_modules', 'target', 'dist', 'build', 'gen', '.git')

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

# TEXT MODE: strip // line comments, /* block comments */ and the text of
# '...' / "..." / `...` literals (escapes honoured). A tiny character state machine
# -- not a parser -- so it is auditable and cannot silently keep a comment.
function Get-CodeOnly {
  param([string]$Text)
  $out = New-Object System.Text.StringBuilder
  $state = 'code'
  $index = 0
  $length = $Text.Length
  while ($index -lt $length) {
    $ch = $Text[$index]
    $next = ''
    if ($index + 1 -lt $length) { $next = $Text[$index + 1] }

    if ($state -eq 'code') {
      if ($ch -eq '/' -and $next -eq '/') { $state = 'line'; $index += 2; continue }
      if ($ch -eq '/' -and $next -eq '*') { $state = 'block'; $index += 2; continue }
      if ($ch -eq "'" -or $ch -eq '"' -or $ch -eq [char]96) { $state = ('string:' + $ch); $index += 1; continue }
      [void]$out.Append($ch)
      $index += 1
      continue
    }
    if ($state -eq 'line') {
      if ($ch -eq "`n") { $state = 'code'; [void]$out.Append("`n") }
      $index += 1
      continue
    }
    if ($state -eq 'block') {
      if ($ch -eq '*' -and $next -eq '/') { $state = 'code'; $index += 2; continue }
      if ($ch -eq "`n") { [void]$out.Append("`n") }
      $index += 1
      continue
    }
    # inside a string literal: honour the escape, close on the same quote
    $quote = $state.Substring(7)
    if ($ch -eq '\') { $index += 2; continue }
    if ([string]$ch -eq $quote) { $state = 'code' }
    $index += 1
  }
  return $out.ToString()
}

function Get-SymbolHits {
  param([string]$Code)
  $found = New-Object System.Collections.Generic.List[string]
  foreach ($symbol in $symbols) {
    $pattern = '\b' + [regex]::Escape($symbol) + '\b'
    $count = ([regex]::Matches($Code, $pattern)).Count
    if ($count -gt 0) { $found.Add(("{0} x{1}" -f $symbol, $count)) }
  }
  return $found.ToArray()
}

$root = Get-RepoRoot $Root
Write-Output ("ROOT: {0}" -f $root)
Write-Output ("RETIRED SYMBOL SET: {0}" -f ($symbols -join ', '))
Write-Output 'TEXT MODE: comments and string literals stripped before matching'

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
    $code = Get-CodeOnly ([System.IO.File]::ReadAllText($file))
    $found = Get-SymbolHits $code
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

# ---- B) durable suite: reported, never a violation (see the header's reason).
$durableBase = Join-Path $root $durableRoot
if (Test-Path -LiteralPath $durableBase) {
  $durableExcluded = 0
  $durableFiles = Get-ScanFiles -Base $durableBase -Extensions @('.md', '.ps1', '.mjs', '.ts') -ExcludedNames $excludedNames -Excluded ([ref]$durableExcluded)
  $mentions = 0
  foreach ($file in $durableFiles) {
    $lines = [System.IO.File]::ReadAllText($file) -split "`n"
    for ($line = 0; $line -lt $lines.Count; $line += 1) {
      foreach ($symbol in $symbols) {
        if ($lines[$line] -match ('\b' + [regex]::Escape($symbol) + '\b')) {
          $relPath = Get-RelativePath -Root $root -Full $file
          Write-Output ("DURABLE MENTION (reported, not a violation) {0}:{1} :: {2}" -f $relPath, ($line + 1), $symbol)
          $mentions += 1
          break
        }
      }
    }
  }
  Write-Output ("DURABLE SUITE: {0} mention(s) reported across {1} file(s) read, {2} excluded" -f $mentions, $durableFiles.Count, $durableExcluded)
}
else {
  Write-Output ("DURABLE SUITE: root missing ({0}); durable mentions not reported" -f $durableRoot)
}

# ---- The control: the matcher must FIRE on the planted symbol, and the TEXT MODE
# must keep a comment/string mention SILENT (otherwise "0 hits" is unproven).
if (-not $PlantedToken -or $PlantedToken.Trim() -eq '') { $PlantedToken = $symbols[0] }
$controlCode = ("function probe() { var x = {0}(); return x; }" -f $PlantedToken)
$controlHits = (Get-SymbolHits $controlCode).Count
$commentControl = Get-CodeOnly ("// beginOrderTurn was retired`nvar kept = 1;")
$commentHits = (Get-SymbolHits $commentControl).Count
$stringControl = Get-CodeOnly ('var title = "beginOrderTurn was retired";')
$stringHits = (Get-SymbolHits $stringControl).Count
Write-Output ("CONTROL: planted={0} -> {1} hit(s), expected > 0; comment -> {2} hit(s), expected 0; string -> {3} hit(s), expected 0" -f $PlantedToken, $controlHits, $commentHits, $stringHits)
if ($controlHits -eq 0) {
  Write-Output 'NOT RUN: the planted-symbol control did not fire, so "no occurrence" is unproven (FAILED DRIVE)'
  exit 2
}
if ($commentHits -ne 0) {
  Write-Output 'NOT RUN: a COMMENT mention survived the text mode, so a comment could redden a correct tree (FAILED DRIVE)'
  exit 2
}
if ($stringHits -ne 0) {
  Write-Output 'NOT RUN: a STRING mention survived the text mode, so a test title could redden a correct tree (FAILED DRIVE)'
  exit 2
}

if ($violations -gt 0) {
  Write-Output ("RESULT: FAIL ({0} product-source violation(s))" -f $violations)
  exit 1
}
Write-Output 'RESULT: PASS'
exit 0
