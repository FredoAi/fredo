<#
  Spec #3548 (cargo-target) F-3 - cargo's OWN resolved target_directory.

  AC1 compares TWO PRODUCERS: the wrapper's printed TARGET_DIR= line and cargo's
  own resolved target directory. This probe reads the SECOND producer through
  cargo's own resolver (`cargo metadata --format-version 1 --no-deps`, run with
  the working directory at the manifest's directory - the plain invocation's
  position), NOT by re-deriving the wrapper's arithmetic. A second reading
  serialised from the first would pass in both the defect and the fixed world.

  It sets nothing and changes nothing: if CARGO_TARGET_DIR is already set in the
  caller's environment the reading would measure the override, not the config,
  so the probe refuses (exit 2) rather than report a number that means something
  else.

  EXIT CODES: 0 = the reading was printed (CARGO_TARGET_DIRECTORY=<abs>);
  2 = INSTRUMENT FAILURE (cargo missing, CARGO_TARGET_DIR set, cargo metadata
  non-zero, or an empty target_directory).
  ASCII only: PowerShell 5.1 decodes a BOM-less .ps1 through the local code page.
#>
[CmdletBinding()]
param(
  [string]$RepoRoot = '',
  [string]$ManifestPath = ''
)

$ErrorActionPreference = 'Stop'

function Get-Root {
  if ($RepoRoot -and $RepoRoot.Trim().Length -gt 0) { return [System.IO.Path]::GetFullPath($RepoRoot) }
  return [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..\..\..'))
}

function Stop-Instrument {
  param([string]$Detail)
  Write-Output ("INSTRUMENT FAILURE: {0}" -f $Detail)
  Write-Output 'CARGO_TARGET_DIRECTORY=none'
  exit 2
}

$root = Get-Root
$manifest = $ManifestPath
if (-not $manifest -or $manifest.Trim().Length -eq 0) {
  $manifest = Join-Path $root 'apps\tauri\src-tauri\Cargo.toml'
}
if (-not [System.IO.Path]::IsPathRooted($manifest)) { $manifest = Join-Path $root $manifest }
$manifest = [System.IO.Path]::GetFullPath($manifest)
$manifestDir = Split-Path -Path $manifest -Parent

Write-Output 'PROBE=cargo-target-dir'
Write-Output ("REPO_ROOT={0}" -f $root)
Write-Output ("MANIFEST={0}" -f $manifest)
Write-Output ("MANIFEST_DIR={0}" -f $manifestDir)

if ($null -eq (Get-Command cargo -ErrorAction SilentlyContinue)) { Stop-Instrument 'cargo is not on PATH' }
if (-not (Test-Path -LiteralPath $manifest)) { Stop-Instrument ("the manifest is missing: {0}" -f $manifest) }
if ($env:CARGO_TARGET_DIR) {
  Stop-Instrument ("CARGO_TARGET_DIR is set in this shell ({0}) - the reading would measure the override, not the config" -f $env:CARGO_TARGET_DIR)
}

$raw = @()
$code = -1
Push-Location -LiteralPath $manifestDir
try {
  $raw = & cargo metadata --format-version 1 --no-deps --manifest-path $manifest 2>&1
  $code = $LASTEXITCODE
}
finally {
  Pop-Location
}

Write-Output ("CARGO_METADATA_EXIT={0}" -f $code)
$allLines = @($raw | ForEach-Object { "$_" })
$text = $allLines -join "`n"
if ($code -ne 0) {
  Stop-Instrument ("cargo metadata exited {0}: {1}" -f $code, $text)
}

# The JSON is one line; pick it so an unrelated stderr line cannot corrupt the parse.
$jsonLines = @($allLines | Where-Object { $_.TrimStart().StartsWith('{') })
$jsonText = $text
if ($jsonLines.Count -gt 0) { $jsonText = ($jsonLines -join "`n") }

$obj = $null
try { $obj = $jsonText | ConvertFrom-Json } catch { Stop-Instrument ("cargo metadata output did not parse as JSON: {0}" -f $_.Exception.Message) }
if ($null -eq $obj -or -not $obj.target_directory) { Stop-Instrument 'cargo metadata reported no target_directory' }

$td = [System.IO.Path]::GetFullPath([string]$obj.target_directory).TrimEnd([char[]]@('\', '/'))
Write-Output ("CARGO_TARGET_DIRECTORY={0}" -f $td)
Write-Output 'READING=ok'
exit 0
