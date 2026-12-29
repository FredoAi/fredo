<#
  Spec #3357 - R-1b: the byte size of one built artifact, from ONE named target dir.

  R-1b is a DELTA row: BEFORE (pre-change tree) vs AFTER (post-change tree) of
  `<target>/debug/fredo_lib.lib`. This probe supplies ONE side of that pair and says which
  directory it read, so the pair can never be built from two different dirs by accident.
  `fredo_lib.lib` exists in BOTH live target dirs, so the dir is a PARAMETER and is printed.

  Default target dir: the CONVERGED SHARED dir C:\Code\fredo\apps\tauri\src-tauri\target
  (since Spec #3548 the dir that plain `cargo` and `cargo-isolated.ps1`'s default BOTH
  resolve). The legacy out-of-tree dir C:\Code\fredo\.opencode\state\cargo-target is now
  the EXPLICIT escape hatch only - pass it with -TargetDir.

  Exit codes (argument contract; never a default):
    0 = the artifact was measured; prints SIZE_BYTES=<n>.
    2 = INSTRUMENT FAILURE - the target dir is missing, the artifact is missing, the file could
        not be read, or the size read non-positive. A zero-byte or absent artifact is NOT a
        small artifact, it is a failed instrument (G-469: two empty readings are equal).

  Usage:
    powershell -NoProfile -File .opencode/tests/cargo-dev-profile/scripts/probe-artifact-size.ps1
    powershell -NoProfile -File .opencode/tests/cargo-dev-profile/scripts/probe-artifact-size.ps1 -TargetDir C:\Code\fredo\.opencode\state\cargo-target
    powershell -NoProfile -File .opencode/tests/cargo-dev-profile/scripts/probe-artifact-size.ps1 -ProfileName release -Artifact fredo.exe

  ASCII only: PowerShell 5.1 decodes a BOM-less .ps1 through the local ANSI code page.
#>
[CmdletBinding()]
param(
  [string]$TargetDir = 'C:\Code\fredo\apps\tauri\src-tauri\target',
  # `-ProfileName`, not `-Profile`: `$PROFILE` is a PowerShell AUTOMATIC variable, and a
  # parameter of that name shadows it (the G-306 class - a local colliding with an automatic).
  [string]$ProfileName = 'debug',
  [string]$Artifact = 'fredo_lib.lib'
)

$ErrorActionPreference = 'Stop'

function Exit-InstrumentFailure {
  param([string]$Detail)
  Write-Output ("INSTRUMENT FAILURE: {0}" -f $Detail)
  Write-Output 'SIZE_BYTES=none'
  exit 2
}

Write-Output 'PROBE=artifact-size'
Write-Output ("TARGET_DIR={0}" -f $TargetDir)
Write-Output ("PROFILE={0}" -f $ProfileName)
Write-Output ("ARTIFACT={0}" -f $Artifact)

if (-not (Test-Path -LiteralPath $TargetDir)) {
  Exit-InstrumentFailure ("the target dir does not exist: {0}" -f $TargetDir)
}
$dirInfo = Get-Item -LiteralPath $TargetDir
if (-not $dirInfo.PSIsContainer) {
  Exit-InstrumentFailure ("the target dir is not a directory: {0}" -f $TargetDir)
}
Write-Output ("TARGET_DIR_RESOLVED={0}" -f $dirInfo.FullName)

$path = Join-Path $dirInfo.FullName $ProfileName
$path = Join-Path $path $Artifact
Write-Output ("SUBJECT={0}" -f $path)

if (-not (Test-Path -LiteralPath $path)) {
  Exit-InstrumentFailure ("the artifact is missing: {0} (the build that was supposed to produce it did not, or the wrong target dir/profile/name was named)" -f $path)
}

try {
  $item = Get-Item -LiteralPath $path
} catch {
  Exit-InstrumentFailure ("the artifact could not be read: {0} ({1})" -f $path, $_.Exception.Message)
}

$bytes = [int64]$item.Length
if ($bytes -le 0) {
  Exit-InstrumentFailure ("the artifact read {0} bytes - a non-positive size is a failed instrument, not a small artifact" -f $bytes)
}

Write-Output ("SIZE_BYTES={0}" -f $bytes)
Write-Output ("SIZE_MIB={0}" -f ([math]::Round(($bytes / 1MB), 2)))
Write-Output ("LAST_WRITE_UTC={0}" -f $item.LastWriteTimeUtc.ToString('o'))
Write-Output 'READING=ok'
exit 0
