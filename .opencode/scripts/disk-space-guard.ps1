#!/usr/bin/env pwsh
<#
.SYNOPSIS
  Report a volume's free space against a declared ceiling, with the numbers.

.DESCRIPTION
  A READ-ONLY guard that makes the disk ceiling VISIBLE AND LOUD before
  exhaustion, and is unable to trap a spec: it is never consulted by any
  pipeline state-machine transition or by close-issue. It measures free bytes
  on one volume, compares them with a declared threshold, names the target
  build-output directories with their measured bytes, and exits with a code
  that distinguishes three states:

    0 = AT OR ABOVE the threshold
    1 = BELOW the threshold
    2 = NOT MEASURED (the volume could not be measured, the threshold is not
        a usable integer, or a -SelfTest control failed)

  Exit 2 is a FAIL-LOUD arm: a failed measurement is never folded into a
  silent success, and no number is invented for it.

  The receipt always carries the NUMBERS, above and below the threshold alike:
  free bytes, the threshold in bytes and GB, where the threshold came from,
  and every target directory's bytes. A boolean is not a trend, so a passing
  run prints the same fields a failing run does.

  THRESHOLD RESOLUTION (precedence, highest first):
    1. an explicit -MinFreeGb        -> thresholdSource "explicit"
    2. the environment variable      -> thresholdSource "environment"
       FREDO_DISK_MIN_FREE_GB
    3. the built-in default, 15 GiB  -> thresholdSource "default"
  The receipt names the effective value AND its source, so a run can never be
  ambiguous about which lever was in force.

  READ-ONLY BY CONTRACT (NFR-6): this script creates, modifies and deletes
  nothing. It writes no file, opens no handle for writing, needs no elevated
  shell, loads no assembly and touches no network. Its only side effect is
  stdout, stderr and an exit code.

  ASCII-only source, PowerShell 5.1-compatible (G-315).

.PARAMETER MinFreeGb
  The free-space ceiling, in whole GiB. Default 15. An explicit value wins over
  FREDO_DISK_MIN_FREE_GB, which in turn wins over the default. Must be a
  non-negative integer.

.PARAMETER Volume
  The volume to measure. Accepts a drive letter ("C"), a drive root ("C:\") or
  any rooted path on the volume ("C:\Code\fredo"). Default: the volume holding
  the checkout this script lives in.

.PARAMETER TargetDir
  The build-output directories to measure and name, one or more. Relative paths
  resolve against the repo root (the checkout this script lives in). Default:
  the two live target dirs -- the shared "apps/tauri/src-tauri/target" dir (now
  also cargo-isolated.ps1's default) and the legacy explicit escape-hatch dir
  ".opencode/state/cargo-target".

.PARAMETER Json
  Emit the machine-readable receipt instead of the human report.

.PARAMETER SelfTest
  Run the guard's own fixture controls and exit: six controls proving the three
  verdicts are DISTINCT (exit 0 at -MinFreeGb 0, exit 1 at -MinFreeGb 999999
  with the same printed numbers, exit 2 on an unmeasurable volume) plus the
  three threshold sources (default, environment, explicit-wins). Exits 0 when
  every control passes, 2 when any control fails. -SelfTest is an instrument
  check: it measures the volume for real and spawns this same script as a
  child process, so the three verdicts are proven across a process boundary,
  never asserted in-process.

.EXAMPLE
  powershell -NoProfile -File .opencode/scripts/disk-space-guard.ps1

.EXAMPLE
  powershell -NoProfile -File .opencode/scripts/disk-space-guard.ps1 -MinFreeGb 999999 -Json
  # -> receipt with belowThreshold true; EXITCODE=1

.EXAMPLE
  powershell -NoProfile -File .opencode/scripts/disk-space-guard.ps1 -SelfTest
  # -> SELFTEST: PASS (6 controls)

.NOTES
  Exit codes: 0 = at or above threshold; 1 = below threshold; 2 = NOT MEASURED.
  Receipt (JSON):
    { "measured", "freeBytes", "thresholdBytes", "thresholdGb", "thresholdSource",
      "dirs": [ { "path", "bytes" } ], "largestDirs": [ { "path", "bytes" } ],
      "belowThreshold", "reason" }
  "reason" is null on a measured run and names the cause on a NOT MEASURED run.
  "freeBytes" and "belowThreshold" are null when the measurement failed: a
  failed measurement invents no number.
#>
param(
  [int]$MinFreeGb = 15,

  [string]$Volume = '',

  [string[]]$TargetDir = @(),

  [switch]$Json,

  [switch]$SelfTest
)

$ErrorActionPreference = 'Stop'

# ASCII-only source (G-315): this file must parse identically under PowerShell 5.1.

# ARGUMENT CONTRACT: an argument this script did not bind is REFUSED, never
# silently ignored -- a silently dropped argument is a green that names no
# measurement (the same rule check-ports-seam.ps1 applies to itself).
if ($args.Count -gt 0) {
  $offenders = ($args -join ' ')
  [Console]::Error.WriteLine('NOT MEASURED: unrecognised argument(s): ' + $offenders)
  exit 2
}

$BytesPerGb = [int64]1073741824
$DefaultThresholdGb = 15
$EnvVarName = 'FREDO_DISK_MIN_FREE_GB'
$Invariant = [System.Globalization.CultureInfo]::InvariantCulture

function Get-RepoRoot {
  # This script lives at <root>/.opencode/scripts/.
  return (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
}

function Resolve-Threshold {
  # The ONE place the effective threshold and its source are decided.
  param(
    [int]$BoundValue,
    [bool]$IsExplicit,
    [string]$EnvValue
  )
  $gb = $DefaultThresholdGb
  $source = 'default'

  if (-not [string]::IsNullOrWhiteSpace($EnvValue)) {
    $parsed = 0
    if (-not [int]::TryParse($EnvValue.Trim(), [ref]$parsed)) {
      throw ('environment variable ' + $EnvVarName + "='" + $EnvValue + "' is not an integer")
    }
    if ($parsed -lt 0) {
      throw ('environment variable ' + $EnvVarName + "='" + $EnvValue + "' is negative")
    }
    $gb = $parsed
    $source = 'environment'
  }

  if ($IsExplicit) {
    if ($BoundValue -lt 0) {
      throw ('-MinFreeGb ' + $BoundValue + ' is negative')
    }
    $gb = $BoundValue
    $source = 'explicit'
  }

  return [pscustomobject]@{ Gb = $gb; Source = $source }
}

function Resolve-VolumeLetter {
  param([string]$Requested)
  $value = $Requested.Trim()
  if ($value -match '^[A-Za-z]$') { return $value.ToUpper() }
  if ($value -match '^[A-Za-z]:') { return $value.Substring(0, 1).ToUpper() }
  if ([System.IO.Path]::IsPathRooted($value)) {
    $root = [System.IO.Path]::GetPathRoot($value)
    if ($root -match '^[A-Za-z]:') { return $root.Substring(0, 1).ToUpper() }
  }
  throw ("volume '" + $Requested + "' is not a drive letter or a rooted path on a drive")
}

function Get-FreeBytes {
  # Measures the volume's free bytes, or throws with a named reason. A missing
  # drive and a drive that reports no free figure are both NOT MEASURED: this
  # function never substitutes a number it did not read.
  param([string]$Requested)
  $letter = Resolve-VolumeLetter -Requested $Requested
  $drive = $null
  try {
    $drive = Get-PSDrive -Name $letter -ErrorAction Stop
  } catch {
    throw ("volume '" + $Requested + "' is not measurable: " + $_.Exception.Message)
  }
  if ($null -eq $drive -or $null -eq $drive.Free) {
    throw ("volume '" + $Requested + "' is not measurable: drive '" + $letter + ":' reports no free space")
  }
  return [int64]$drive.Free
}

function Measure-DirectoryBytes {
  # Sums file lengths under one directory. A directory that does not exist
  # measures 0 bytes (it holds nothing); an unreadable tree falls back to a
  # provider-level walk that skips unreadable entries rather than aborting the
  # whole report.
  param([string]$Path)
  if (-not (Test-Path -LiteralPath $Path -PathType Container)) { return [int64]0 }
  $total = [int64]0
  try {
    $files = [System.IO.Directory]::EnumerateFiles($Path, '*', [System.IO.SearchOption]::AllDirectories)
    foreach ($file in $files) {
      try { $total += ([System.IO.FileInfo]$file).Length } catch { }
    }
    return $total
  } catch {
    $sum = $null
    $items = @(Get-ChildItem -LiteralPath $Path -Recurse -Force -File -ErrorAction SilentlyContinue)
    $sum = ($items | Measure-Object -Property Length -Sum).Sum
    if ($null -eq $sum) { return [int64]0 }
    return [int64]$sum
  }
}

function Format-Gb {
  param([int64]$Bytes)
  return [string]::Format($Invariant, '{0:N2}', ($Bytes / 1073741824.0))
}

function Get-DefaultTargetDirs {
  return @('apps/tauri/src-tauri/target', '.opencode/state/cargo-target')
}

function Resolve-TargetDirs {
  # Resolves the declared directories to absolute paths, in declared order.
  # `powershell -File` transports a [string[]] as ONE comma-separated token, so
  # each declared entry is split on commas first: -TargetDir a,b and an ordinary
  # two-element array are the same request.
  param([string[]]$Declared, [string]$RepoRoot)
  $resolved = @()
  foreach ($entry in $Declared) {
    if ([string]::IsNullOrWhiteSpace($entry)) { continue }
    foreach ($piece in ($entry -split ',')) {
      if ([string]::IsNullOrWhiteSpace($piece)) { continue }
      $path = $piece.Trim()
      if (-not [System.IO.Path]::IsPathRooted($path)) { $path = Join-Path $RepoRoot $path }
      $path = [System.IO.Path]::GetFullPath($path).TrimEnd('\', '/')
      $resolved += $path
    }
  }
  return $resolved
}

function New-Receipt {
  param(
    [bool]$Measured,
    $FreeBytes,
    $ThresholdBytes,
    $ThresholdGb,
    $ThresholdSource,
    $DirEntries,
    $LargestDirs,
    $BelowThreshold,
    $Reason
  )
  return [ordered]@{
    measured        = $Measured
    freeBytes       = $FreeBytes
    thresholdBytes  = $ThresholdBytes
    thresholdGb     = $ThresholdGb
    thresholdSource = $ThresholdSource
    dirs            = @($DirEntries)
    largestDirs     = @($LargestDirs)
    belowThreshold  = $BelowThreshold
    reason          = $Reason
  }
}

function Write-NotMeasured {
  # Prints the NOT MEASURED report and sets the exit code. It returns no value:
  # a returned value would be captured by the caller and swallow the report.
  param($Receipt, [string]$Reason, [bool]$JsonMode)
  if ($JsonMode) {
    Write-Output ($Receipt | ConvertTo-Json -Depth 6)
  } else {
    Write-Output '=== Fredo disk-space guard (report only; READ-ONLY) ==='
    Write-Output 'Verdict:          NOT MEASURED'
    Write-Output ('Reason:           ' + $Reason)
    if ($null -ne $Receipt['thresholdGb']) {
      Write-Output ('Threshold:        ' + [string]$Receipt['thresholdGb'] + ' GB')
      Write-Output ('Threshold source: ' + [string]$Receipt['thresholdSource'])
    }
    Write-Output 'No free-space figure was invented: a failed measurement is not a pass.'
  }
  [Console]::Error.WriteLine('NOT MEASURED: ' + $Reason)
  $script:ExitCode = 2
}

function Write-Measured {
  # Prints the measured report and sets the exit code (0 at/above, 1 below).
  param($Receipt, [bool]$JsonMode)
  $freeBytes = [int64]$Receipt['freeBytes']
  $thresholdBytes = [int64]$Receipt['thresholdBytes']
  $below = [bool]$Receipt['belowThreshold']

  if ($JsonMode) {
    Write-Output ($Receipt | ConvertTo-Json -Depth 6)
  } else {
    Write-Output '=== Fredo disk-space guard (report only; READ-ONLY) ==='
    Write-Output ('Free bytes:       ' + [string]$freeBytes + ' (' + (Format-Gb -Bytes $freeBytes) + ' GB)')
    Write-Output ('Threshold bytes:  ' + [string]$thresholdBytes + ' (' + [string]$Receipt['thresholdGb'] + ' GB)')
    Write-Output ('Threshold source: ' + [string]$Receipt['thresholdSource'])
    if ($below) {
      Write-Output 'Verdict:          BELOW THRESHOLD'
      Write-Output ('WARNING: free ' + [string]$freeBytes + ' bytes (' + (Format-Gb -Bytes $freeBytes) + ' GB) is BELOW the ' + [string]$Receipt['thresholdGb'] + ' GB threshold (' + [string]$thresholdBytes + ' bytes)')
    } else {
      Write-Output 'Verdict:          AT OR ABOVE THRESHOLD'
    }
    $total = [int64]0
    foreach ($entry in $Receipt['dirs']) { $total += [int64]$entry.bytes }
    Write-Output ('Target dirs:      ' + @($Receipt['dirs']).Count + ' measured, ' + [string]$total + ' bytes (' + (Format-Gb -Bytes $total) + ' GB) in total')
    foreach ($entry in $Receipt['dirs']) {
      Write-Output ('  dir  ' + [string]$entry.path + '  ' + [string]$entry.bytes + ' bytes (' + (Format-Gb -Bytes ([int64]$entry.bytes)) + ' GB)')
    }
    $rank = 0
    foreach ($entry in $Receipt['largestDirs']) {
      $rank++
      Write-Output ('  largest #' + $rank + '  ' + [string]$entry.path + '  ' + [string]$entry.bytes + ' bytes (' + (Format-Gb -Bytes ([int64]$entry.bytes)) + ' GB)')
    }
  }

  if ($below) { $script:ExitCode = 1 } else { $script:ExitCode = 0 }
}

function Invoke-GuardChild {
  # Runs THIS script as a child process and returns its exit code and stdout.
  # A child process (not an in-process call) is what makes the exit codes
  # observable: `exit` inside a dot-sourced call would end the self-test too.
  param([string[]]$ChildArguments)
  $exe = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
  $argv = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $PSCommandPath) + $ChildArguments
  $out = & $exe @argv
  $code = $LASTEXITCODE
  if ($null -eq $code) { $code = -1 }
  return [pscustomobject]@{ ExitCode = [int]$code; Text = (($out | Out-String).Trim()) }
}

function ConvertFrom-ReceiptText {
  param([string]$Text)
  if ([string]::IsNullOrWhiteSpace($Text)) { return $null }
  try { return ($Text | ConvertFrom-Json) } catch { return $null }
}

function Get-DirsByteSignature {
  param($Receipt)
  if ($null -eq $Receipt) { return '' }
  $parts = @()
  foreach ($entry in $Receipt.dirs) { $parts += ([string]$entry.path + '=' + [string]$entry.bytes) }
  return ($parts -join ';')
}

function Invoke-SelfTest {
  # Prints its controls to stdout and sets $script:SelfTestExit. It returns NO
  # value on the pipeline: a returned value would be captured by the caller and
  # swallow every printed line.
  $script:ControlCount = 7
  $script:Failures = @()
  $script:SelfTestExit = 0

  Write-Output 'SELFTEST: disk-space-guard threshold controls (READ-ONLY; measures the real volume)'

  $scriptDir = $PSScriptRoot

  # An absent drive letter for the unmeasurable-volume control. Drive letters
  # are single characters, so at least one of the letters probed below is free
  # on any host; the control is skipped (and the self-test fails closed) if no
  # absent letter can be found, because an unmeasurable volume is the ONLY way
  # to reach the NOT MEASURED verdict.
  $absentLetter = $null
  foreach ($letter in @('Q', 'R', 'S', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z', 'B')) {
    $probe = Get-PSDrive -Name $letter -ErrorAction SilentlyContinue
    if ($null -eq $probe) { $absentLetter = $letter; break }
  }

  # ---- leg 1: exit 0 at -MinFreeGb 0 -------------------------------------
  $leg1 = Invoke-GuardChild -ChildArguments @('-MinFreeGb', '0', '-Json', '-TargetDir', $scriptDir)
  $r1 = ConvertFrom-ReceiptText -Text $leg1.Text
  $leg1Dirs = 0
  $leg1DirsBytes = [int64]0
  if ($null -ne $r1) {
    $leg1Dirs = @($r1.dirs).Count
    foreach ($entry in $r1.dirs) { $leg1DirsBytes += [int64]$entry.bytes }
  }
  $leg1Ok = ($leg1.ExitCode -eq 0) -and ($null -ne $r1) -and ($r1.measured -eq $true) -and
            ([int64]$r1.freeBytes -gt 0) -and ([int]$r1.thresholdGb -eq 0) -and
            ([string]$r1.thresholdSource -eq 'explicit') -and ($r1.belowThreshold -eq $false) -and
            ($leg1Dirs -ge 1)
  if (-not $leg1Ok) { $script:Failures += 'leg 1 (exit 0 at -MinFreeGb 0)' }
  Write-Output ('SELFTEST leg 1 exit 0 at -MinFreeGb 0: exit=' + $leg1.ExitCode + ' expected=0 freeBytes=' + [string]$r1.freeBytes + ' thresholdGb=' + [string]$r1.thresholdGb + ' thresholdSource=' + [string]$r1.thresholdSource + ' belowThreshold=' + [string]$r1.belowThreshold + ' dirs=' + $leg1Dirs + ' dirsBytes=' + $leg1DirsBytes + ' -> ' + $(if ($leg1Ok) { 'PASS' } else { 'FAIL' }))

  # ---- leg 2: exit 1 at -MinFreeGb 999999, same numbers ------------------
  $leg2 = Invoke-GuardChild -ChildArguments @('-MinFreeGb', '999999', '-Json', '-TargetDir', $scriptDir)
  $r2 = ConvertFrom-ReceiptText -Text $leg2.Text
  $leg2Dirs = 0
  $leg2DirsBytes = [int64]0
  $largest = 0
  if ($null -ne $r2) {
    $leg2Dirs = @($r2.dirs).Count
    $largest = @($r2.largestDirs).Count
    foreach ($entry in $r2.dirs) { $leg2DirsBytes += [int64]$entry.bytes }
  }
  $sameDirsNumbers = ((Get-DirsByteSignature -Receipt $r1) -eq (Get-DirsByteSignature -Receipt $r2))
  $leg2Ok = ($leg2.ExitCode -eq 1) -and ($null -ne $r2) -and ($r2.measured -eq $true) -and
            ([int64]$r2.freeBytes -gt 0) -and ([int]$r2.thresholdGb -eq 999999) -and
            ([string]$r2.thresholdSource -eq 'explicit') -and ($r2.belowThreshold -eq $true) -and
            ($largest -ge 1) -and $sameDirsNumbers
  if (-not $leg2Ok) { $script:Failures += 'leg 2 (exit 1 at -MinFreeGb 999999)' }
  Write-Output ('SELFTEST leg 2 exit 1 at -MinFreeGb 999999: exit=' + $leg2.ExitCode + ' expected=1 freeBytes=' + [string]$r2.freeBytes + ' thresholdGb=' + [string]$r2.thresholdGb + ' thresholdSource=' + [string]$r2.thresholdSource + ' belowThreshold=' + [string]$r2.belowThreshold + ' largestDirs=' + $largest + ' dirsBytes=' + $leg2DirsBytes + ' sameDirsNumbersAsLeg1=' + [string]$sameDirsNumbers + ' -> ' + $(if ($leg2Ok) { 'PASS' } else { 'FAIL' }))

  # ---- leg 3: exit 2 on an unmeasurable volume ---------------------------
  if ($null -eq $absentLetter) {
    $script:Failures += 'leg 3 (no absent drive letter available to prove NOT MEASURED)'
    Write-Output 'SELFTEST leg 3 exit 2 on an unmeasurable volume: SKIPPED (no absent drive letter) -> FAIL'
  } else {
    $leg3 = Invoke-GuardChild -ChildArguments @('-MinFreeGb', '0', '-Json', '-Volume', $absentLetter, '-TargetDir', $scriptDir)
    $r3 = ConvertFrom-ReceiptText -Text $leg3.Text
    $reasonText = ''
    $measured3 = $null
    if ($null -ne $r3) {
      $measured3 = $r3.measured
      $reasonText = [string]$r3.reason
    }
    $leg3Ok = ($leg3.ExitCode -eq 2) -and ($null -ne $r3) -and ($measured3 -eq $false) -and
              (-not [string]::IsNullOrWhiteSpace($reasonText)) -and ($null -eq $r3.freeBytes)
    if (-not $leg3Ok) { $script:Failures += 'leg 3 (exit 2 on an unmeasurable volume)' }
    Write-Output ('SELFTEST leg 3 exit 2 on an unmeasurable volume: exit=' + $leg3.ExitCode + ' expected=2 volume=' + $absentLetter + ' measured=' + [string]$measured3 + ' freeBytes=' + [string]$r3.freeBytes + ' reason=' + $reasonText + ' -> ' + $(if ($leg3Ok) { 'PASS' } else { 'FAIL' }))
  }

  # ---- legs 4-6: the three threshold sources -----------------------------
  $savedEnv = $env:FREDO_DISK_MIN_FREE_GB
  try {
    # leg 4: no explicit value, no environment value -> the built-in default.
    $env:FREDO_DISK_MIN_FREE_GB = ''
    $leg4 = Invoke-GuardChild -ChildArguments @('-Json', '-TargetDir', $scriptDir)
    $r4 = ConvertFrom-ReceiptText -Text $leg4.Text
    $leg4Ok = ($null -ne $r4) -and ([int]$r4.thresholdGb -eq 15) -and ([string]$r4.thresholdSource -eq 'default')
    if (-not $leg4Ok) { $script:Failures += 'leg 4 (default threshold source)' }
    Write-Output ('SELFTEST leg 4 default threshold source: exit=' + $leg4.ExitCode + ' thresholdGb=' + [string]$r4.thresholdGb + ' thresholdSource=' + [string]$r4.thresholdSource + ' expected=15/default -> ' + $(if ($leg4Ok) { 'PASS' } else { 'FAIL' }))

    # leg 5: the environment value overrides the default.
    $env:FREDO_DISK_MIN_FREE_GB = '7'
    $leg5 = Invoke-GuardChild -ChildArguments @('-Json', '-TargetDir', $scriptDir)
    $r5 = ConvertFrom-ReceiptText -Text $leg5.Text
    $leg5Ok = ($null -ne $r5) -and ([int]$r5.thresholdGb -eq 7) -and ([string]$r5.thresholdSource -eq 'environment')
    if (-not $leg5Ok) { $script:Failures += 'leg 5 (environment threshold source)' }
    Write-Output ('SELFTEST leg 5 environment threshold source: exit=' + $leg5.ExitCode + ' thresholdGb=' + [string]$r5.thresholdGb + ' thresholdSource=' + [string]$r5.thresholdSource + ' expected=7/environment -> ' + $(if ($leg5Ok) { 'PASS' } else { 'FAIL' }))

    # leg 6: an explicit value wins over the environment.
    $leg6 = Invoke-GuardChild -ChildArguments @('-MinFreeGb', '3', '-Json', '-TargetDir', $scriptDir)
    $r6 = ConvertFrom-ReceiptText -Text $leg6.Text
    $leg6Ok = ($null -ne $r6) -and ([int]$r6.thresholdGb -eq 3) -and ([string]$r6.thresholdSource -eq 'explicit')
    if (-not $leg6Ok) { $script:Failures += 'leg 6 (explicit wins over environment)' }
    Write-Output ('SELFTEST leg 6 explicit wins over environment: exit=' + $leg6.ExitCode + ' thresholdGb=' + [string]$r6.thresholdGb + ' thresholdSource=' + [string]$r6.thresholdSource + ' expected=3/explicit -> ' + $(if ($leg6Ok) { 'PASS' } else { 'FAIL' }))
  } finally {
    $env:FREDO_DISK_MIN_FREE_GB = $savedEnv
  }

  # ---- leg 7: an unrecognised argument is REFUSED, not ignored ------------
  $leg7 = Invoke-GuardChild -ChildArguments @('-NoSuchGuardFlag')
  $leg7Ok = ($leg7.ExitCode -eq 2)
  if (-not $leg7Ok) { $script:Failures += 'leg 7 (unrecognised argument refused)' }
  Write-Output ('SELFTEST leg 7 unrecognised argument refused: exit=' + $leg7.ExitCode + ' expected=2 -> ' + $(if ($leg7Ok) { 'PASS' } else { 'FAIL' }))

  if ($script:Failures.Count -eq 0) {
    Write-Output ('SELFTEST: PASS (all ' + $script:ControlCount + ' controls passed)')
    $script:SelfTestExit = 0
    return
  }
  Write-Output ('SELFTEST: FAIL (' + $script:Failures.Count + ' of ' + $script:ControlCount + ' controls failed: ' + ($script:Failures -join ', ') + ')')
  $script:SelfTestExit = 2
}

# ---------------------------------------------------------------------------
# Entry point
# ---------------------------------------------------------------------------

if ($SelfTest) {
  Invoke-SelfTest
  exit $script:SelfTestExit
}

$script:ExitCode = 2

try {
  $repoRoot = Get-RepoRoot

  # Threshold first: an unusable threshold is NOT MEASURED, never a default.
  $thresholdGb = $null
  $thresholdSource = $null
  $thresholdBytes = $null
  $notMeasuredReason = $null
  try {
    $threshold = Resolve-Threshold -BoundValue $MinFreeGb -IsExplicit ($PSBoundParameters.ContainsKey('MinFreeGb')) -EnvValue $env:FREDO_DISK_MIN_FREE_GB
    $thresholdGb = [int]$threshold.Gb
    $thresholdSource = [string]$threshold.Source
    $thresholdBytes = [int64]$thresholdGb * $BytesPerGb
  } catch {
    $notMeasuredReason = $_.Exception.Message
  }

  # The volume: an explicit value, else the volume holding this checkout.
  $freeBytes = $null
  if ($null -eq $notMeasuredReason) {
    $volumeValue = $Volume
    if ([string]::IsNullOrWhiteSpace($volumeValue)) {
      $volumeValue = [System.IO.Path]::GetPathRoot($repoRoot)
    }
    try {
      $freeBytes = Get-FreeBytes -Requested $volumeValue
    } catch {
      $notMeasuredReason = $_.Exception.Message
    }
  }

  if ($null -ne $notMeasuredReason) {
    $failed = New-Receipt -Measured $false -FreeBytes $null -ThresholdBytes $thresholdBytes `
      -ThresholdGb $thresholdGb -ThresholdSource $thresholdSource -DirEntries @() `
      -LargestDirs @() -BelowThreshold $null -Reason $notMeasuredReason
    Write-NotMeasured -Receipt $failed -Reason $notMeasuredReason -JsonMode ([bool]$Json)
  } else {
    # Target directories, in declared order.
    $declared = $TargetDir
    if (-not $PSBoundParameters.ContainsKey('TargetDir') -or $null -eq $declared -or @($declared).Count -eq 0) {
      $declared = Get-DefaultTargetDirs
    }
    $dirPaths = Resolve-TargetDirs -Declared $declared -RepoRoot $repoRoot

    $dirEntries = @()
    foreach ($path in $dirPaths) {
      $dirEntries += [pscustomobject]@{ path = $path; bytes = (Measure-DirectoryBytes -Path $path) }
    }

    # Largest first. All resolved dirs are ranked, so the list is never empty
    # when a target dir was declared: a dir measuring 0 bytes is still a named dir.
    $largestDirs = @()
    $sorted = @($dirEntries | Sort-Object -Property @{ Expression = { [int64]$_.bytes }; Descending = $true })
    foreach ($entry in $sorted) { $largestDirs += [pscustomobject]@{ path = $entry.path; bytes = $entry.bytes } }

    $belowThreshold = ([int64]$freeBytes -lt [int64]$thresholdBytes)

    $receipt = New-Receipt -Measured $true -FreeBytes ([int64]$freeBytes) -ThresholdBytes ([int64]$thresholdBytes) `
      -ThresholdGb $thresholdGb -ThresholdSource $thresholdSource -DirEntries $dirEntries `
      -LargestDirs $largestDirs -BelowThreshold $belowThreshold -Reason $null

    Write-Measured -Receipt $receipt -JsonMode ([bool]$Json)
  }
} catch {
  # An UNEXPECTED failure is NOT MEASURED (exit 2), never exit 1: exit 1 means
  # "below threshold", and an internal error must never be readable as a
  # verdict about the disk.
  $message = 'unexpected failure: ' + $_.Exception.Message
  $fallback = New-Receipt -Measured $false -FreeBytes $null -ThresholdBytes $null `
    -ThresholdGb $null -ThresholdSource $null -DirEntries @() -LargestDirs @() `
    -BelowThreshold $null -Reason $message
  Write-NotMeasured -Receipt $fallback -Reason $message -JsonMode ([bool]$Json)
}

exit $script:ExitCode
