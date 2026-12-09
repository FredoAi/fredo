<#
  Spec #3357 - R-1a: the [profile.*] tables of the Tauri workspace manifest, read as TABLES.

  This is a TABLE READING, not a grep hit. It walks the manifest line by line, records every
  table header it sees, and prints each [profile.*] table with the key/value entries that belong
  to it. The `[package]` table is the POSITIVE CONTROL: a parse that cannot find `[package]` in a
  manifest that certainly has one is a broken instrument, and its report on [profile.*] means
  nothing either way.

  The control for the delta row is the OTHER revision's blob: point -Rev at origin/main and the
  same probe must report tables=0 (the pre-change tree carries no profile table at all). A probe
  that always prints 1 is caught by that pair.

  Exit codes (argument contract; never a default):
    0 = the subject was READ and every table was printed. This is a READING, not a verdict:
        tables=0 is a legitimate answer about a tree that has no profile table.
    2 = INSTRUMENT FAILURE - the subject could not be read, git could not produce the blob, the
        file parsed to zero tables, or the [package] control did not fire. A probe that cannot
        read its subject is NOT a statement about the subject (G-315 / G-566).

  Usage:
    powershell -NoProfile -File .opencode/tests/cargo-dev-profile/scripts/probe-profile-block.ps1
    powershell -NoProfile -File .opencode/tests/cargo-dev-profile/scripts/probe-profile-block.ps1 -Rev origin/main

  ASCII only: PowerShell 5.1 decodes a BOM-less .ps1 through the local ANSI code page.
#>
[CmdletBinding()]
param(
  [string]$Path = '',
  [string]$Rev = '',
  [string]$RepoRoot = ''
)

$ErrorActionPreference = 'Stop'

function Resolve-RepoRoot {
  param([string]$Explicit)
  if ($Explicit -and $Explicit.Trim().Length -gt 0) {
    return [System.IO.Path]::GetFullPath($Explicit)
  }
  return [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..\..\..'))
}

function Exit-InstrumentFailure {
  param([string]$Detail)
  Write-Output ("INSTRUMENT FAILURE: {0}" -f $Detail)
  Write-Output 'READING=none'
  exit 2
}

$root = Resolve-RepoRoot $RepoRoot
$rel = 'apps/tauri/src-tauri/Cargo.toml'
$label = $rel

# -Path and -Rev are MUTUALLY EXCLUSIVE: -Rev reads a committed blob of the manifest, -Path reads
# an alternate file on disk (a mutant copy). Accepting both would make one of them silently win.
if ($Path -and $Path.Trim().Length -gt 0 -and $Rev -and $Rev.Trim().Length -gt 0) {
  Write-Output 'INSTRUMENT FAILURE: -Path and -Rev are mutually exclusive; name the subject ONCE'
  Write-Output 'READING=none'
  exit 2
}

if ($Path -and $Path.Trim().Length -gt 0) {
  $abs = $Path
  if (-not [System.IO.Path]::IsPathRooted($abs)) {
    $abs = Join-Path $root $abs
  }
  $abs = [System.IO.Path]::GetFullPath($abs)
  $label = $abs
  if ($abs.StartsWith($root, [System.StringComparison]::OrdinalIgnoreCase)) {
    $label = $abs.Substring($root.Length).TrimStart('\', '/').Replace('\', '/')
    $rel = $label
  }
}

Write-Output 'PROBE=profile-block'
Write-Output ("REPO_ROOT={0}" -f $root)
Write-Output ("SUBJECT={0}" -f $label)

$source = 'file'
if ($Rev -and $Rev.Trim().Length -gt 0) {
  $source = 'git:' + $Rev
  $spec = ('{0}:{1}' -f $Rev, $rel)
  # `2>$null` (not `2>&1`) so git's stderr never becomes a PowerShell ErrorRecord: under
  # $ErrorActionPreference = 'Stop' an ErrorRecord from a native command can terminate, which
  # would report a missing blob as an invocation fault. The exit code is the reading.
  $prevEap = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try {
    $raw = & git -C $root show $spec 2>$null
    $gitExit = $LASTEXITCODE
  } catch {
    $ErrorActionPreference = $prevEap
    Exit-InstrumentFailure ("git could not be invoked for {0}: {1}" -f $spec, $_.Exception.Message)
  }
  $ErrorActionPreference = $prevEap
  if ($gitExit -ne 0) {
    Exit-InstrumentFailure ("git show {0} exited {1} - the revision or the path does not resolve at that revision" -f $spec, $gitExit)
  }
  $lines = @($raw | ForEach-Object { [string]$_ })
} else {
  $abs = $label
  if (-not [System.IO.Path]::IsPathRooted($abs)) {
    $abs = Join-Path $root $abs
  }
  if (-not (Test-Path -LiteralPath $abs)) {
    Exit-InstrumentFailure ("the manifest is missing: {0}" -f $abs)
  }
  try {
    $lines = [System.IO.File]::ReadAllLines($abs)
  } catch {
    Exit-InstrumentFailure ("the manifest could not be read: {0} ({1})" -f $abs, $_.Exception.Message)
  }
}

Write-Output ("SUBJECT_SOURCE={0}" -f $source)
Write-Output ("EXAMINED_LINES={0}" -f $lines.Count)
if ($lines.Count -eq 0) {
  Exit-InstrumentFailure 'the subject read as zero lines'
}

# A table header is `[name]` or `[[name]]`; an entry line is `key = value` at any indent.
$headerRe = '^\s*\[\[?([^\[\]]+)\]\]?\s*$'
$entryRe = '^\s*([A-Za-z0-9_.\-]+)\s*=\s*(.*)$'

$tables = New-Object System.Collections.Generic.List[object]
$current = $null
$lineNo = 0
foreach ($line in $lines) {
  $lineNo += 1
  $hm = [regex]::Match($line, $headerRe)
  if ($hm.Success) {
    $kind = 'table'
    if ($line -match '^\s*\[\[') { $kind = 'array-of-tables' }
    # A PSCustomObject (not an OrderedDictionary): a dictionary exposes .Keys/.Count as .NET
    # members, so a field named `keys` or `count` would be SHADOWED by them and the entry list
    # would silently read as the table names. Object properties cannot be shadowed that way.
    $current = [pscustomobject]@{
      name    = $hm.Groups[1].Value.Trim()
      kind    = $kind
      line    = $lineNo
      entries = New-Object System.Collections.Generic.List[object]
    }
    $tables.Add($current)
    continue
  }
  if ($null -eq $current) { continue }
  $em = [regex]::Match($line, $entryRe)
  if ($em.Success) {
    $current.entries.Add([pscustomobject]@{ name = $em.Groups[1].Value; value = $em.Groups[2].Value.Trim() })
  }
}

Write-Output ("TABLES_ALL={0}" -f $tables.Count)
foreach ($t in $tables) {
  Write-Output ("TABLE name={0} kind={1} entries={2} line={3}" -f $t.name, $t.kind, $t.entries.Count, $t.line)
}

# POSITIVE CONTROL: the manifest certainly has a [package] table.
$pkg = @($tables | Where-Object { $_.name -eq 'package' })
if ($tables.Count -eq 0) {
  Exit-InstrumentFailure 'the subject parsed to zero tables'
}
if ($pkg.Count -eq 0) {
  Exit-InstrumentFailure ("the [package] control did not fire over {0} parsed table(s); the parser is not reading this manifest" -f $tables.Count)
}

# The profile tables, with their entries.
$profiles = @($tables | Where-Object { $_.name -like 'profile.*' })
foreach ($p in $profiles) {
  foreach ($e in $p.entries) {
    Write-Output ("ENTRY table={0} name={1} value={2}" -f $p.name, $e.name, $e.value)
  }
  Write-Output ("PROFILE_ENTRIES table={0} names={1}" -f $p.name, (($p.entries | ForEach-Object { $_.name }) -join ','))
}

Write-Output ("tables={0}" -f $profiles.Count)

$dev = @($profiles | Where-Object { $_.name -eq 'profile.dev' })
$release = @($profiles | Where-Object { $_.name -eq 'profile.release' })
if ($dev.Count -gt 0) {
  Write-Output 'PROFILE_DEV=present'
} else {
  Write-Output 'PROFILE_DEV=absent'
}
Write-Output ("PROFILE_RELEASE={0}" -f $release.Count)
Write-Output 'READING=ok'
exit 0
