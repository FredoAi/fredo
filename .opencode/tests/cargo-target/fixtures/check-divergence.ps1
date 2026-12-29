<#
  Spec #3548 (cargo-target) F-9 - AC5: a divergence between the wrapper's
  resolved target directory and cargo's OWN resolved target_directory is
  REPORTED BY NAME and exits 4 - never a silent PASS.

  TWO LEGS, ONE SCRIPT
    DIVERGENCE leg - cargo's own environment seam CARGO_TARGET_DIR is set to a
      DISTINCT absolute path for the child call only, so the wrapper's default
      (from the .cargo config walk) and cargo's target_directory disagree. The
      wrapper's -CheckTargetDir must exit 4 and print TARGET_DIR_WRAPPER=,
      TARGET_DIR_CARGO=, TARGET_DIR_MISMATCH wrapper=<w> cargo=<c> and
      TARGET_DIR_CHECK=MISMATCH.
    CONTROL leg - the same check with no override: it must exit 0 and print
      TARGET_DIR_CHECK=PASS. Without it a wrapper that always exits 4 would look
      like a pass on the divergence leg alone.

  WHY A SCRIPT AND NOT AN INLINE SHELL ASSIGNMENT
    The variable must be set for the child call and RESTORED afterwards; the
    tester's sandbox refuses the `;` spelling that an inline assign-then-run
    would need, and a leaked CARGO_TARGET_DIR would poison every later row in
    the round. The restore is in a `finally` and its result is PRINTED
    (ENV_RESTORED=yes|no).

  EXIT CODES: 0 = decisive reading printed (the VERDICT= lines say what was
  read); 2 = INSTRUMENT FAILURE (cargo or the wrapper is missing, or the child
  could not be started).
  ASCII only: PowerShell 5.1 decodes a BOM-less .ps1 through the local code page.
#>
[CmdletBinding()]
param(
  [string]$RepoRoot = '',
  [string]$DistinctTargetDir = ''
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

$root = Get-Root
$wrapper = Join-Path $root '.opencode\scripts\cargo-isolated.ps1'
$divergent = $DistinctTargetDir
if (-not $divergent -or $divergent.Trim().Length -eq 0) {
  $divergent = Join-Path $root '.opencode\tmp\cargo-target-divergence'
}
$divergent = [System.IO.Path]::GetFullPath($divergent)

Write-Output 'DRIVER=check-divergence'
Write-Output ("REPO_ROOT={0}" -f $root)
Write-Output ("WRAPPER={0}" -f $wrapper)
Write-Output ("DIVERGENT_TARGET_DIR={0}" -f $divergent)

if ($null -eq (Get-Command cargo -ErrorAction SilentlyContinue)) { Stop-Instrument 'cargo is not on PATH' }
if (-not (Test-Path -LiteralPath $wrapper)) { Stop-Instrument ("the wrapper is missing: {0}" -f $wrapper) }
New-Item -ItemType Directory -Force -Path $divergent | Out-Null

$saved = $env:CARGO_TARGET_DIR
$lines1 = @()
$code1 = -1

# --- DIVERGENCE leg: CARGO_TARGET_DIR points somewhere else for the child only ---
try {
  $env:CARGO_TARGET_DIR = $divergent
  $raw = & powershell -File $wrapper -CheckTargetDir 2>&1
  $code1 = $LASTEXITCODE
  $lines1 = @($raw | ForEach-Object { "$_" })
}
finally {
  if ($null -eq $saved) { Remove-Item Env:\CARGO_TARGET_DIR -ErrorAction SilentlyContinue } else { $env:CARGO_TARGET_DIR = $saved }
}

$restored = 'no'
if ($null -eq $saved) {
  if (-not $env:CARGO_TARGET_DIR) { $restored = 'yes' }
}
else {
  if ($env:CARGO_TARGET_DIR -eq $saved) { $restored = 'yes' }
}

Write-Output 'DIVERGENCE_LEG=env-CARGO_TARGET_DIR'
foreach ($l in $lines1) { Write-Output ("DIVERGENCE_OUT: {0}" -f $l) }
Write-Output ("DIVERGENCE_EXIT={0}" -f $code1)
Write-Output ("ENV_RESTORED={0}" -f $restored)

# --- CONTROL leg: the same check with no override ---
$raw2 = & powershell -File $wrapper -CheckTargetDir 2>&1
$code2 = $LASTEXITCODE
$lines2 = @($raw2 | ForEach-Object { "$_" })
Write-Output 'CONTROL_LEG=no-env-override'
foreach ($l in $lines2) { Write-Output ("CONTROL_OUT: {0}" -f $l) }
Write-Output ("CONTROL_EXIT={0}" -f $code2)

$joined1 = ($lines1 -join "`n")
$joined2 = ($lines2 -join "`n")

$hasWrapperDir = ($joined1 -match 'TARGET_DIR_WRAPPER=')
$hasCargoDir = ($joined1 -match 'TARGET_DIR_CARGO=')
$hasMismatchLine = ($joined1 -match 'TARGET_DIR_MISMATCH wrapper=')
$hasCheckMismatch = ($joined1 -match 'TARGET_DIR_CHECK=MISMATCH')
$named = (($code1 -eq 4) -and $hasWrapperDir -and $hasCargoDir -and $hasMismatchLine -and $hasCheckMismatch -and ($restored -eq 'yes'))
if ($named) { Write-Output 'VERDICT=MISMATCH_NAMED' } else { Write-Output 'VERDICT=NOT_NAMED' }

$controlOk = (($code2 -eq 0) -and ($joined2 -match 'TARGET_DIR_CHECK=PASS'))
if ($controlOk) { Write-Output 'VERDICT_CONTROL=PASS' } else { Write-Output 'VERDICT_CONTROL=NOT_PASS' }

Write-Output 'READING=decisive'
exit 0
