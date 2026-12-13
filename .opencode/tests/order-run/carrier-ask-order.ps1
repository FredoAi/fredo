<#
  Spec #3433 - the ordering pin for the installed run carrier (QA-R5-1).

  THE DEFECT THIS PINS (round 5). `runInstalledOrderSteps` armed its reply listener
  and emitted the ask on the NEXT statement. `adapterBridge.listen` returns a
  promise, so the handler was not registered until the microtask after the call,
  while `emit` was issued synchronously -- and the host answers a refusal in the
  SAME millisecond (`not-open`), so the answer was dropped and the 8 s client
  backstop named the run `step-timeout`. The fix arms the listener FIRST and asks
  inside its continuation. A future refactor can silently reintroduce the window,
  so this instrument pins both halves:

    ARM A (behaviour proof)      run the product-side ordering test through the
                                 allowlisted wrapper; require EXITCODE=0 AND a
                                 non-zero test population. A runner that selects
                                 NOTHING is NOT RUN (exit 2) -- a filtered run that
                                 matches no file reads exactly like a green one
                                 (G-435).

    ARM B (anti-deletion guard)  read apps/ui/src/shared/app-agent/index.ts,
                                 isolate runInstalledOrderSteps' body, and assert the
                                 ordinal of INSTALLED_SNAPSHOT_REPLY_EVENT (the
                                 listen) precedes INSTALLED_SNAPSHOT_REQUEST_EVENT
                                 (the emit).

    CONTROL (non-vacuity)        run ARM B's OWN predicate over a planted SWAP of the
                                 two anchors and require it to report the violation.
                                 A predicate that cannot redden is not a pin.

  ARM B'S LIMIT, STATED WHERE IT LIVES (G-511): a source scan proves the ORDER of two
  anchors inside one function. It does not prove a reply is consumed. ARM A is the
  behaviour proof; ARM B exists because ARM A vanishes with the test file. Neither
  arm substitutes for the other.

  EXIT CODES (the local sweep-*.ps1 convention):
    0 = PASS  (Arm A green with a non-zero population, Arm B green, control RED)
    1 = FAIL  (Arm A failed, or Arm B found the emit at or before the listen)
    2 = NOT RUN (no wrapper, an empty selection, an unreadable/unisolatable carrier,
                 or a control that stayed silent)

  ASCII only: PowerShell 5.1 decodes a BOM-less .ps1 through the local ANSI code page.
#>
[CmdletBinding()]
param(
  [string]$Root
)

$ErrorActionPreference = 'Stop'

$TEST_COMMAND = 'pnpm --filter @fredo/ui test:run installedRunOrdering'
$CARRIER_REL = 'apps\ui\src\shared\app-agent\index.ts'
$FUNCTION_RE = '^export\s+async\s+function\s+runInstalledOrderSteps\b'
$LISTEN_ANCHOR = 'INSTALLED_SNAPSHOT_REPLY_EVENT'
$EMIT_ANCHOR = 'INSTALLED_SNAPSHOT_REQUEST_EVENT'

function Get-RepoRoot {
  param([string]$Explicit)
  if ($Explicit -and $Explicit.Trim() -ne '') {
    return [System.IO.Path]::GetFullPath($Explicit)
  }
  return [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..\..'))
}

# Comment-stripped text, so a comment that NAMES a constant can neither satisfy nor
# break the ordering read. Only comments are removed (no string handling): the two
# anchors are identifiers that appear in code, and a comment is the only place a
# refactor could innocently restate them out of order.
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
      # A string literal is copied through so a `//` INSIDE it is never read as a
      # comment (a URL in a string would otherwise truncate the rest of the line).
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

# THE ONE PREDICATE, used by Arm B and by the planted-swap control.
function Get-CarrierOrder {
  param([string]$Body)
  $listen = $Body.IndexOf($LISTEN_ANCHOR, [System.StringComparison]::Ordinal)
  $emit = $Body.IndexOf($EMIT_ANCHOR, [System.StringComparison]::Ordinal)
  $ok = ($listen -ge 0) -and ($emit -ge 0) -and ($listen -lt $emit)
  return [pscustomobject]@{
    Listen = $listen
    Emit = $emit
    Ok = $ok
  }
}

# Isolate ONE top-level function's body: from its signature line to the next line that
# is exactly "}" at column 0 (this file's formatting). A body that cannot be isolated
# is NOT RUN, never a silent pass.
function Get-FunctionBody {
  param([string[]]$Lines, [string]$Pattern)
  $start = -1
  for ($index = 0; $index -lt $Lines.Count; $index += 1) {
    if ($Lines[$index] -match $Pattern) { $start = $index; break }
  }
  if ($start -lt 0) { return $null }
  $end = -1
  for ($index = $start + 1; $index -lt $Lines.Count; $index += 1) {
    if ($Lines[$index] -eq '}') { $end = $index; break }
  }
  if ($end -lt 0) { return $null }
  return ($Lines[$start..$end] -join "`n")
}

$root = Get-RepoRoot $Root
Write-Output ("ROOT: {0}" -f $root)

$violations = 0
$notRun = $null

# ---------------------------------------------------------------------------
# ARM A - the behaviour proof (executable).
# ---------------------------------------------------------------------------
$wrapper = Join-Path $root '.opencode\scripts\run-exitcode.ps1'
Write-Output ''
Write-Output 'ARM A - the product-side ordering test (behaviour proof)'
Write-Output ("  command: {0}" -f $TEST_COMMAND)

if (-not (Test-Path -LiteralPath $wrapper)) {
  Write-Output ("  NOT RUN: the wrapper is missing: {0}" -f $wrapper)
  $notRun = 'arm A (no wrapper)'
}
else {
  # The wrapper is spawned as a CHILD process: it exits with the inner command's code,
  # so an in-session invocation would terminate this instrument before its RESULT line.
  # `-NoProfile` is on THIS NESTED call only (a clean parse); it is never part of the
  # audited invocation the tester types.
  $hostExe = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
  $output = ''
  try {
    $output = (& $hostExe -NoProfile -ExecutionPolicy Bypass -File $wrapper -Command $TEST_COMMAND 2>&1 | Out-String)
  }
  catch {
    $output = 'LAUNCH ERROR: ' + $_.Exception.Message
  }
  Write-Output '  --- output ---'
  foreach ($line in ($output -split "`r?`n")) {
    if ($line.Trim() -ne '') { Write-Output ('  ' + $line) }
  }
  Write-Output '  --- /output ---'

  $exitCode = -1
  $exitMatch = [regex]::Match($output, 'EXITCODE=(\d+)')
  if ($exitMatch.Success) { $exitCode = [int]$exitMatch.Groups[1].Value }

  $testFiles = -1
  $filesMatch = [regex]::Match($output, 'Test Files\s+(\d+)')
  if ($filesMatch.Success) { $testFiles = [int]$filesMatch.Groups[1].Value }

  $tests = -1
  $testsMatch = [regex]::Match($output, 'Tests\s+(\d+)')
  if ($testsMatch.Success) { $tests = [int]$testsMatch.Groups[1].Value }

  $noFiles = $output.Contains('No test files found')

  Write-Output ("  readings: EXITCODE={0} testFiles={1} tests={2} noFiles={3}" -f $exitCode, $testFiles, $tests, $noFiles)

  if ($noFiles -or $testFiles -eq 0 -or $tests -eq 0) {
    Write-Output '  NOT RUN: the filter selected ZERO tests, so a green exit would prove nothing (G-435)'
    $notRun = 'arm A (empty selection)'
  }
  elseif ($testFiles -lt 0 -or $tests -lt 0) {
    Write-Output '  NOT RUN: the runner printed no population line, so the selection cannot be read'
    $notRun = 'arm A (unreadable population)'
  }
  elseif ($exitCode -eq 0) {
    Write-Output ("  PASS arm A: EXITCODE=0 over {0} test file(s) / {1} test(s)" -f $testFiles, $tests)
  }
  else {
    Write-Output ("  FAIL arm A: EXITCODE={0} over {1} test file(s) / {2} test(s)" -f $exitCode, $testFiles, $tests)
    $violations += 1
  }
}

# ---------------------------------------------------------------------------
# ARM B - the anti-deletion guard (source order).
# ---------------------------------------------------------------------------
Write-Output ''
Write-Output 'ARM B - the listen must precede the emit inside runInstalledOrderSteps'
Write-Output '  LIMIT (stated here, G-511): a source scan proves the ORDER of two anchors, not'
Write-Output '  that a reply is consumed. ARM A is the behaviour proof; ARM B is the guard that'
Write-Output '  survives ARM A''s test file.'

$carrierPath = Join-Path $root $CARRIER_REL
Write-Output ("  resolved: {0}" -f $carrierPath)

$armBReady = $false
if (-not (Test-Path -LiteralPath $carrierPath)) {
  Write-Output ("  NOT RUN: the carrier is missing: {0}" -f $CARRIER_REL)
  if ($null -eq $notRun) { $notRun = 'arm B (no carrier)' }
}
else {
  $lines = [System.IO.File]::ReadAllLines($carrierPath)
  $body = Get-FunctionBody -Lines $lines -Pattern $FUNCTION_RE
  if ($null -eq $body) {
    Write-Output '  NOT RUN: runInstalledOrderSteps could not be isolated (no signature, or no closing brace at column 0)'
    if ($null -eq $notRun) { $notRun = 'arm B (unisolatable body)' }
  }
  else {
    $code = Get-CodeOnly $body
    $order = Get-CarrierOrder -Body $code
    Write-Output ("  ordinals (comment-stripped body): listen={0} emit={1}" -f $order.Listen, $order.Emit)

    if ($order.Listen -lt 0 -or $order.Emit -lt 0) {
      Write-Output '  NOT RUN: an anchor is absent from the body, so the order cannot be read'
      if ($null -eq $notRun) { $notRun = 'arm B (anchor absent)' }
    }
    elseif ($order.Ok) {
      Write-Output '  PASS arm B: the listen anchor precedes the emit anchor'
      $armBReady = $true
    }
    else {
      Write-Output '  FAIL arm B: the emit anchor is at or before the listen anchor -- the ask can leave before the handler exists'
      $violations += 1
    }
  }
}

# ---------------------------------------------------------------------------
# THE CONTROL - the planted SWAP must redden the SAME predicate.
# ---------------------------------------------------------------------------
Write-Output ''
Write-Output 'CONTROL - a planted swap of the two anchors must be reported'
if (-not $armBReady) {
  Write-Output '  NOT RUN: the control needs a green Arm B to be meaningful'
}
else {
  $swapped = $EMIT_ANCHOR + "`n" + $LISTEN_ANCHOR
  $control = Get-CarrierOrder -Body $swapped
  Write-Output ("  control reading (swapped): listen={0} emit={1} ok={2}" -f $control.Listen, $control.Emit, $control.Ok)
  if ($control.Ok) {
    Write-Output '  NOT RUN: the planted swap did NOT redden the predicate, so the pin cannot bite'
    if ($null -eq $notRun) { $notRun = 'control (silent on a planted swap)' }
  }
  else {
    Write-Output '  PASS control: the planted swap was reported as a violation'
  }
}

# ---------------------------------------------------------------------------
# RESULT
# ---------------------------------------------------------------------------
Write-Output ''
if ($violations -gt 0) {
  Write-Output ("RESULT: FAIL ({0} violation(s))" -f $violations)
  exit 1
}
if ($null -ne $notRun) {
  Write-Output ("RESULT: NOT RUN ({0})" -f $notRun)
  exit 2
}
Write-Output 'RESULT: PASS (arm A green, arm B green, planted-swap control red)'
exit 0
