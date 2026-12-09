<#
  Spec #3357 - R-3b / R-4a / R-4b / R-D1: read a build-output-GC receipt JSON and print its
  NAMED fields.

  The receipt is produced by
    powershell -NoProfile -File .opencode/scripts/build-output-gc.ps1 -ReceiptPath <path>
  and its schema is `fredo.build-output-gc/1`. This probe reads the FILE (it does not run the
  GC) and prints every field the QA rows assert, so a row's reading is a named value rather
  than a whole-document eyeball.

  Two contracts this probe holds:
    * It never invents a field. A key the receipt does not carry prints as
      `MISSING=<name>` and the probe exits 2 - an absent field is an INSTRUMENT / SCHEMA
      failure, not a zero.
    * It reports `mode` VERBATIM. The shipped tool emits `dry-run` / `apply`; the plan text
      writes `dryRun`, which is not what the artifact says. A reader must see the emitted
      spelling, so the row can judge the tool instead of the plan's prose (G-419).

  Exit codes (argument contract; never a default):
    0 = the receipt was read and every named field printed.
    2 = INSTRUMENT FAILURE - no -Path, the file is missing/unreadable, the JSON does not parse,
        the schema is not `fredo.build-output-gc/1`, `dirs` is empty, or a named field is
        absent. A probe that cannot read its subject says nothing about the subject
        (G-315 / G-566).

  Usage:
    powershell -NoProfile -File .opencode/tests/build-output-gc/scripts/probe-receipt.ps1 -Path .opencode/tmp/3357/gc-dryrun.json

  ASCII only: PowerShell 5.1 decodes a BOM-less .ps1 through the local ANSI code page.
#>
[CmdletBinding()]
param(
  [string]$Path = ''
)

$ErrorActionPreference = 'Stop'

function Exit-InstrumentFailure {
  param([string]$Detail)
  Write-Output ("INSTRUMENT FAILURE: {0}" -f $Detail)
  Write-Output 'READING=none'
  exit 2
}

Write-Output 'PROBE=gc-receipt'

if (-not $Path -or $Path.Trim().Length -eq 0) {
  Exit-InstrumentFailure 'no -Path was given; this probe reads a receipt FILE and never runs the GC'
}
if (-not (Test-Path -LiteralPath $Path)) {
  Exit-InstrumentFailure ("the receipt file is missing: {0} (run the GC with -ReceiptPath first)" -f $Path)
}

try {
  $raw = [System.IO.File]::ReadAllText($Path)
} catch {
  Exit-InstrumentFailure ("the receipt could not be read: {0} ({1})" -f $Path, $_.Exception.Message)
}
if ($raw.Trim().Length -eq 0) {
  Exit-InstrumentFailure ("the receipt is empty: {0}" -f $Path)
}

try {
  $r = $raw | ConvertFrom-Json
} catch {
  Exit-InstrumentFailure ("the receipt is not valid JSON: {0} ({1})" -f $Path, $_.Exception.Message)
}

Write-Output ("RECEIPT_PATH={0}" -f ([System.IO.Path]::GetFullPath($Path)))
Write-Output ("RECEIPT_BYTES={0}" -f $raw.Length)

function Format-Val {
  # Booleans are printed lowercase so a receipt line can be compared with the JSON text the tool
  # emitted (`true`/`false`), never PowerShell's `True`/`False` which reads as a different value
  # to anyone diffing the two.
  param($Value)
  if ($Value -is [bool]) {
    if ($Value) { return 'true' }
    return 'false'
  }
  if ($null -eq $Value) { return 'null' }
  return [string]$Value
}

# Top-level fields. Each name is checked for PRESENCE on the parsed object, because a JSON
# `null` and an absent key must not read alike.
$topNames = @('schema', 'mode', 'generatedAt', 'rule', 'liveSetNonEmpty')
$missing = @()
foreach ($n in $topNames) {
  $p = $r.PSObject.Properties[$n]
  if ($null -eq $p) {
    $missing += $n
    continue
  }
  Write-Output ("FIELD {0}={1}" -f $n, (Format-Val $p.Value))
}

$schema = $r.PSObject.Properties['schema']
if ($null -ne $schema -and [string]$schema.Value -ne 'fredo.build-output-gc/1') {
  Exit-InstrumentFailure ("the receipt schema is '{0}', expected 'fredo.build-output-gc/1'" -f $schema.Value)
}

$dirs = @()
if ($null -ne $r.PSObject.Properties['dirs']) { $dirs = @($r.dirs) }
Write-Output ("DIR_COUNT={0}" -f $dirs.Count)
if ($dirs.Count -eq 0) {
  Exit-InstrumentFailure 'the receipt carries zero dirs; a dual-dir enumeration row cannot be read from it'
}

$i = -1
foreach ($d in $dirs) {
  $i += 1
  foreach ($n in @('path', 'profile', 'candidates', 'reclaimableBytes', 'skippedInUseCount', 'deletedFiles', 'deletedBytes')) {
    $p = $d.PSObject.Properties[$n]
    if ($null -eq $p) {
      $missing += ('dirs[{0}].{1}' -f $i, $n)
      continue
    }
    Write-Output ("DIR {0} {1}={2}" -f $i, $n, (Format-Val $p.Value))
  }
  $si = @()
  if ($null -ne $d.PSObject.Properties['skippedInUse']) { $si = @($d.skippedInUse) }
  Write-Output ("DIR {0} skippedInUseEntries={1}" -f $i, $si.Count)
  $j = -1
  foreach ($s in $si) {
    $j += 1
    Write-Output ("DIR {0} skippedInUse[{1}] path={2} bytes={3}" -f $i, $j, $s.path, (Format-Val $s.bytes))
  }
}

$totals = $r.PSObject.Properties['totals']
if ($null -eq $totals) {
  $missing += 'totals'
} else {
  foreach ($n in @('candidates', 'reclaimableBytes', 'deletedFiles', 'deletedBytes', 'skippedInUseCount')) {
    $p = $totals.Value.PSObject.Properties[$n]
    if ($null -eq $p) {
      $missing += ('totals.{0}' -f $n)
      continue
    }
    Write-Output ("TOTAL {0}={1}" -f $n, (Format-Val $p.Value))
  }
}

if ($missing.Count -gt 0) {
  Write-Output ("MISSING={0}" -f ($missing -join ','))
  Exit-InstrumentFailure ("{0} named field(s) are absent from the receipt: {1}" -f $missing.Count, ($missing -join ', '))
}

Write-Output 'READING=ok'
exit 0
