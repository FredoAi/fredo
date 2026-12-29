<#
  Spec #3548 (cargo-target) F-5 / F-6 - the AC2 concurrency driver.

  WHAT IT PROVES
    Two cargo builds that go through the ONE converged target directory
    (C:\Code\fredo\apps\tauri\src-tauri\target) serialise on cargo's own artifact
    lock: one through .opencode/scripts/cargo-isolated.ps1 -Verb check and one
    plain `cargo check --locked` from apps/tauri/src-tauri. Each subject build
    must print cargo's own waiting line ("Blocking waiting for file lock ...")
    and then succeed. No two compiles run against the shared directory at once.

  HOW THE WAIT IS MADE DETERMINISTIC (the mechanism, G-528)
    A warm or cold workspace check is too fast to race reliably, so the driver
    first takes cargo's artifact lock on the SHARED directory with the tiny
    fixture crate fixtures/hold, whose build script sleeps -HoldSeconds. The
    crate is COPIED into .opencode/tmp/cargo-target-hold/<run>/ before building
    (so cargo's Cargo.lock and artifacts never land in this tracked suite) and
    its build script RE-RUNS on every driver run through
    cargo:rerun-if-env-changed on a fresh nonce - a warm target directory cannot
    silently skip the hold.

    While the hold runs, the plain build is started first and the wrapper build
    second, so the wrapper queues behind the plain one. A build that resolves to
    a DIFFERENT directory compiles in parallel and prints NO waiting line - that
    is the defect reading (AC2's parallel compile).

  -Control (F-6 - the non-vacuity control)
    Also starts a third cargo child aimed at a DIFFERENT target dir during the
    same hold. It must print NO waiting line (CONTROL_LOCK_WAIT=0). A detector
    that always reports a wait is caught by this leg.

  EXIT CODES (argument contract; never a default)
    0 = the reading is DECISIVE; the VERDICT= line says what was read.
    2 = INSTRUMENT FAILURE (cargo missing, CARGO_TARGET_DIR already set in the
        caller's environment, the hold marker never appeared, the hold crate
        did not build, or a child did not finish inside -TimeoutSeconds).
        A 2 is NOT a subject result: record the row UNVERIFIED and quote the
        printed reason.

  ASCII only: PowerShell 5.1 decodes a BOM-less .ps1 through the local code page.
#>
[CmdletBinding()]
param(
  [int]$HoldSeconds = 25,
  [switch]$Control,
  [int]$TimeoutSeconds = 1800,
  [int]$GapMs = 2000,
  [string]$RepoRoot = ''
)

$ErrorActionPreference = 'Stop'

function Get-Root {
  if ($RepoRoot -and $RepoRoot.Trim().Length -gt 0) { return [System.IO.Path]::GetFullPath($RepoRoot) }
  return [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..\..\..'))
}

function Stop-Instrument {
  param([string]$Detail)
  Write-Output ("INSTRUMENT FAILURE: {0}" -f $Detail)
  Write-Output 'VERDICT=UNVERIFIED'
  exit 2
}

function Start-Child {
  param([string]$FileName, [string[]]$ArgList, [string]$WorkDir)
  $psi = New-Object System.Diagnostics.ProcessStartInfo
  $psi.FileName = $FileName
  $psi.Arguments = (($ArgList | ForEach-Object { if ($_ -match '\s') { '"' + $_ + '"' } else { $_ } }) -join ' ')
  $psi.WorkingDirectory = $WorkDir
  $psi.UseShellExecute = $false
  $psi.RedirectStandardOutput = $true
  $psi.RedirectStandardError = $true
  $psi.CreateNoWindow = $true
  $p = [System.Diagnostics.Process]::Start($psi)
  $outTask = $p.StandardOutput.ReadToEndAsync()
  $errTask = $p.StandardError.ReadToEndAsync()
  return @{ Process = $p; OutTask = $outTask; ErrTask = $errTask }
}

function Complete-Child {
  param($Child, [int]$TimeoutMs, [string]$Label)
  if (-not $Child.Process.WaitForExit($TimeoutMs)) {
    try { $Child.Process.Kill() } catch { }
    Stop-Instrument ("the {0} child did not finish inside {1}s" -f $Label, $TimeoutSeconds)
  }
  $Child.Process.WaitForExit()
  $stdout = ''
  $stderr = ''
  try { $stdout = $Child.OutTask.Result } catch { $stdout = '' }
  try { $stderr = $Child.ErrTask.Result } catch { $stderr = '' }
  return @{ Exit = $Child.Process.ExitCode; Text = ($stdout + "`n" + $stderr) }
}

function Get-Lines {
  param([string]$Text)
  return @($Text -split "`r?`n")
}

function Get-WaitLines {
  param([string]$Text)
  return @((Get-Lines $Text) | Where-Object { $_ -match 'Blocking waiting for file lock' })
}

$root = Get-Root
$runId = ([guid]::NewGuid().ToString('N')).Substring(0, 10)
$shared = Join-Path $root 'apps\tauri\src-tauri\target'
$manifest = Join-Path $root 'apps\tauri\src-tauri\Cargo.toml'
$wrapper = Join-Path $root '.opencode\scripts\cargo-isolated.ps1'
$holdSrc = Join-Path $PSScriptRoot 'hold'
$tmpBase = Join-Path $root '.opencode\tmp\cargo-target-hold'
$holdWork = Join-Path $tmpBase $runId
$controlTarget = Join-Path $tmpBase ($runId + '-control-target')
$marker = Join-Path $tmpBase ($runId + '.started')

Write-Output 'DRIVER=two-builds'
Write-Output ("REPO_ROOT={0}" -f $root)
Write-Output ("EXPECTED_SHARED={0}" -f $shared)
Write-Output ("HOLD_SECONDS={0}" -f $HoldSeconds)
Write-Output ("MODE={0}" -f $(if ($Control) { 'control' } else { 'subject' }))

if ($null -eq (Get-Command cargo -ErrorAction SilentlyContinue)) { Stop-Instrument 'cargo is not on PATH' }
if ($env:CARGO_TARGET_DIR) {
  Stop-Instrument ("CARGO_TARGET_DIR is set in this shell ({0}); the driver measures the CONFIG-resolved shared dir - clear the variable and re-run" -f $env:CARGO_TARGET_DIR)
}
foreach ($p in @($manifest, $wrapper, (Join-Path $holdSrc 'Cargo.toml'))) {
  if (-not (Test-Path -LiteralPath $p)) { Stop-Instrument ("required file is missing: {0}" -f $p) }
}
New-Item -ItemType Directory -Force -Path $tmpBase | Out-Null
Copy-Item -LiteralPath $holdSrc -Destination $holdWork -Recurse -Force
$holdManifest = Join-Path $holdWork 'Cargo.toml'
if (-not (Test-Path -LiteralPath $holdManifest)) { Stop-Instrument ("the hold crate copy did not land: {0}" -f $holdManifest) }
Write-Output ("HOLD_MANIFEST={0}" -f $holdManifest)

$savedSeconds = $env:FREDO_HOLD_SECONDS
$savedMarker = $env:FREDO_HOLD_MARKER
$savedNonce = $env:FREDO_HOLD_NONCE
$children = @{}
try {
  $env:FREDO_HOLD_SECONDS = "$HoldSeconds"
  $env:FREDO_HOLD_MARKER = $marker
  $env:FREDO_HOLD_NONCE = $runId
  if (Test-Path -LiteralPath $marker) { Remove-Item -LiteralPath $marker -Force }

  # 1. Take cargo's artifact lock on the SHARED directory (the hold).
  $children['hold'] = Start-Child -FileName 'cargo' -ArgList @('check', '--manifest-path', $holdManifest, '--target-dir', $shared) -WorkDir $root

  # 2. Wait until the hold's build script has started (the lock is held from there).
  $deadline = (Get-Date).AddSeconds(120)
  $seen = $false
  while ((Get-Date) -lt $deadline) {
    if (Test-Path -LiteralPath $marker) { $seen = $true; break }
    if ($children['hold'].Process.HasExited) { break }
    Start-Sleep -Milliseconds 250
  }
  Write-Output ("HOLD_MARKER_SEEN={0}" -f $(if ($seen) { 'yes' } else { 'no' }))
  if (-not $seen) {
    $h = Complete-Child -Child $children['hold'] -TimeoutMs 60000 -Label 'hold'
    Write-Output ("HOLD_EXIT={0}" -f $h.Exit)
    Write-Output ("HOLD_OUT_TAIL={0}" -f ((Get-Lines $h.Text | Where-Object { $_.Trim().Length -gt 0 } | Select-Object -Last 3) -join ' | '))
    Stop-Instrument 'the hold crate never started its build script (no marker) - the artifact lock was never taken'
  }

  # 3. The two subject builds: plain first, the wrapper second.
  $children['plain'] = Start-Child -FileName 'cargo' -ArgList @('check', '--locked') -WorkDir (Join-Path $root 'apps\tauri\src-tauri')
  Start-Sleep -Milliseconds $GapMs
  $children['wrapper'] = Start-Child -FileName 'powershell' -ArgList @('-File', $wrapper, '-Verb', 'check') -WorkDir $root

  # 4. -Control: a cargo child aimed at a DIFFERENT target dir during the same hold.
  if ($Control) {
    $env:FREDO_HOLD_SECONDS = '0'
    $env:FREDO_HOLD_MARKER = ''
    $children['control'] = Start-Child -FileName 'cargo' -ArgList @('check', '--manifest-path', $holdManifest, '--target-dir', $controlTarget) -WorkDir $root
    $env:FREDO_HOLD_SECONDS = "$HoldSeconds"
    $env:FREDO_HOLD_MARKER = $marker
  }

  $hold = Complete-Child -Child $children['hold'] -TimeoutMs ($TimeoutSeconds * 1000) -Label 'hold'
  Write-Output ("HOLD_EXIT={0}" -f $hold.Exit)
  $plain = Complete-Child -Child $children['plain'] -TimeoutMs ($TimeoutSeconds * 1000) -Label 'plain'
  $wr = Complete-Child -Child $children['wrapper'] -TimeoutMs ($TimeoutSeconds * 1000) -Label 'wrapper'

  $plainWaitLines = @(Get-WaitLines $plain.Text)
  $wrapperWaitLines = @(Get-WaitLines $wr.Text)

  $wrapperDir = ''
  $wrapperSource = ''
  $wrapperShared = ''
  foreach ($ln in (Get-Lines $wr.Text)) {
    $t = $ln.Trim()
    if ($t.StartsWith('TARGET_DIR=')) { $wrapperDir = $t.Substring('TARGET_DIR='.Length) }
    elseif ($t.StartsWith('TARGET_DIR_SOURCE=')) { $wrapperSource = $t.Substring('TARGET_DIR_SOURCE='.Length) }
    elseif ($t.StartsWith('TARGET_DIR_SHARED=')) { $wrapperShared = $t.Substring('TARGET_DIR_SHARED='.Length) }
  }

  Write-Output ("PLAIN_EXIT={0}" -f $plain.Exit)
  Write-Output ("PLAIN_LOCK_WAIT={0}" -f $plainWaitLines.Count)
  Write-Output ("PLAIN_WAIT_LINE={0}" -f $(if ($plainWaitLines.Count -gt 0) { $plainWaitLines[0].Trim() } else { 'none' }))
  Write-Output ("WRAPPER_EXIT={0}" -f $wr.Exit)
  Write-Output ("WRAPPER_LOCK_WAIT={0}" -f $wrapperWaitLines.Count)
  Write-Output ("WRAPPER_WAIT_LINE={0}" -f $(if ($wrapperWaitLines.Count -gt 0) { $wrapperWaitLines[0].Trim() } else { 'none' }))
  Write-Output ("WRAPPER_TARGET_DIR={0}" -f $wrapperDir)
  Write-Output ("WRAPPER_TARGET_DIR_SOURCE={0}" -f $wrapperSource)
  Write-Output ("WRAPPER_TARGET_DIR_SHARED={0}" -f $wrapperShared)

  $sharedOk = ($wrapperDir -eq $shared)
  $serialised = ($seen -and ($plain.Exit -eq 0) -and ($wr.Exit -eq 0) -and ($plainWaitLines.Count -ge 1) -and ($wrapperWaitLines.Count -ge 1) -and $sharedOk -and ($wrapperSource -eq 'config') -and ($wrapperShared -eq 'TRUE'))
  if ($serialised) { Write-Output 'VERDICT=SERIALISED' } else { Write-Output 'VERDICT=NOT_SERIALISED' }

  if ($Control) {
    $ctl = Complete-Child -Child $children['control'] -TimeoutMs ($TimeoutSeconds * 1000) -Label 'control'
    $ctlWaitLines = @(Get-WaitLines $ctl.Text)
    Write-Output ("CONTROL_EXIT={0}" -f $ctl.Exit)
    Write-Output ("CONTROL_LOCK_WAIT={0}" -f $ctlWaitLines.Count)
    Write-Output ("CONTROL_TARGET_DIR={0}" -f $controlTarget)
    Write-Output ("CONTROL_WAIT_LINE={0}" -f $(if ($ctlWaitLines.Count -gt 0) { $ctlWaitLines[0].Trim() } else { 'none' }))
    if (($ctl.Exit -eq 0) -and ($ctlWaitLines.Count -eq 0)) { Write-Output 'VERDICT_CONTROL=CONTROL_OK' } else { Write-Output 'VERDICT_CONTROL=CONTROL_NOT_DISCRIMINATING' }
  }

  Write-Output 'READING=decisive'
  exit 0
}
finally {
  if ($null -eq $savedSeconds) { Remove-Item Env:\FREDO_HOLD_SECONDS -ErrorAction SilentlyContinue } else { $env:FREDO_HOLD_SECONDS = $savedSeconds }
  if ($null -eq $savedMarker) { Remove-Item Env:\FREDO_HOLD_MARKER -ErrorAction SilentlyContinue } else { $env:FREDO_HOLD_MARKER = $savedMarker }
  if ($null -eq $savedNonce) { Remove-Item Env:\FREDO_HOLD_NONCE -ErrorAction SilentlyContinue } else { $env:FREDO_HOLD_NONCE = $savedNonce }
  if (Test-Path -LiteralPath $marker) { Remove-Item -LiteralPath $marker -Force -ErrorAction SilentlyContinue }
}
