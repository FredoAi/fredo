#!/usr/bin/env pwsh
<#
.SYNOPSIS
  Spec #3281 ST-7 - the FAST P1 instrument for the five engine configuration levers.

.DESCRIPTION
  One committed instrument, five modes, executed by the TESTER (the only role whose
  sandbox holds `fredo` and `.opencode/tests/*`). It is the minutes-scale gate that
  runs BEFORE the hours-long ladder sweep: a FAIL here must stop the round before any
  sweep is spent.

  MODES (exactly one per invocation; any other combination is REFUSED with exit 2):
    -Levers      One engine start per case with exactly the case's lever variables
                 set, reading the engine's own `engineConfig`: `requested` ==
                 `effective` == the set value, `applied` true, `leverSource`
                 exactly the declared set. Every case exercises the NON-DEFAULT
                 direction (`speculative`, `on`, `3`, `1024`, `all`) because the
                 Spec #3281 ST-10 bake made `plain`/`off` the compiled defaults -
                 a case that set those would assert the default against itself.
                 The depth case also selects `_DECODE_PATH=speculative` (a depth
                 lever on the plain path is applied:false by design).
                 Plus the gpuLayers clamp case (`_GPU_LAYERS=65535`), its positive
                 control (`_GPU_LAYERS=all`), and the out-of-domain refusal
                 (`_GPU_LAYERS=0`). Prints the `fredo` binary path +
                 LastWriteTimeUtc BEFORE and AFTER and asserts they are identical -
                 that is the "measurable without a rebuild" reading.
    -InertUnset  Clears the whole `FREDO_COMPANION_TEST_*` namespace (and PRINTS what
                 it cleared), then reads the unset configuration: `leverSource: []`,
                 the BAKED shipped defaults (`decodePath: plain`, `mmap: off`,
                 ubatch 2048, gpu layers = modelLayers), `modelLayers > 0`.
    -Malformed   Eight out-of-domain values PLUS the present-but-blank case for ALL
                 FIVE variables (`VAR=` and `VAR=   `). Each must produce the typed
                 `engineConfigInvalid` refusal naming the variable and its domain, with
                 NO fixture scored. Non-vacuity control: the same variable REMOVED
                 entirely starts and reports `leverSource: []`.
    -HashRefusal Builds `.opencode/tmp/3281/hash-refusal/` (the two large GGUFs
                 HARDLINKED, the 59 MB MTP drafter COPIED and one byte flipped with the
                 file LENGTH preserved), then attempts one rung-0 measurement. The
                 untampered control arm must MEASURE; the tampered arm must print
                 `REFUSED <arm> <path> declared=<sha> measured=<sha>`, exit non-zero,
                 and leave NO report file.
    -PlainPath   One scored run with `_DECODE_PATH=plain` (total == the committed
                 fixture set, failed 0, BOTH MTP draft sums 0, decode rate > 0,
                 `engineConfig.decodePath == "plain"`) with the speculative control in
                 the same invocation (`sum mtpDraftsProposed > 0`) - so the zero is
                 discriminating. Also the `speculative-init-fail` leg: a scratch models
                 dir whose MTP drafter is a same-LENGTH copy with its GGUF magic zeroed.

  OUTPUT CONTRACT (a QA row binds an OUTPUT, never an invented test id - G-419):
    one line per case, `CASE <id> RESULT PASS|FAIL <key=value ...>`, then
    `SUMMARY <n> passed <m> failed`, and a non-zero exit when any case fails.

  HONEST LIMITS (stated, not hidden):
    * A RELEASE `fredo.exe` is a windows-subsystem binary: Windows PowerShell 5.1 does
      not wait for such a child and leaves `$LASTEXITCODE` null. Every `fredo`
      invocation here therefore goes through the committed handle-whitelist spawn
      helper (`.opencode/scripts/detach-process.psm1`, G-450) with EXPLICIT stdio
      files, which both waits for the child and returns its real exit code.
    * `fredo companion probe` resolves `<home>/fredo-models` and IGNORES
      `FREDO_COMPANION_MODELS_DIR` (companion_probe.rs). The probe-driven modes
      therefore read the DEFAULT models dir; where that differs from the score-side
      resolution it is PRINTED, never silently mixed.
    * The engine's typed start refusal is carried by the PROBE report's `code` field.
      The SCORE report carries no code field (its `detail` is the curated copy), so a
      malformed run is read on BOTH channels: probe for the typed code, score for
      `fixtures: []` / `total: 0`.
    * A `-HashRefusal` control run and a `-PlainPath` run write their raw reports under
      `.opencode/tmp/3281/` SCRATCH only. This script never writes a committed
      measurement file: the committed raw reports belong to `run-decode-ladder.ps1`.

  ASCII-ONLY source (G-315): PowerShell 5.1 decodes a BOM-less file through the local
  code page, so non-ASCII punctuation unparses the whole script.

.PARAMETER Levers
  The five-axis apply reading plus the gpuLayers clamp/control/refusal cases.

.PARAMETER InertUnset
  The no-lever reading (shipped defaults).

.PARAMETER Malformed
  The eight out-of-domain values, the five blank values, and the unset control.

.PARAMETER HashRefusal
  The tampered-model refusal with its untampered control arm.

.PARAMETER PlainPath
  The scored plain-path run with its speculative control, plus the init-fail leg.

.PARAMETER FredoPath
  Override the `fredo` executable (default: resolved from PATH via Get-Command).

.PARAMETER ModelsDir
  Override the models dir used for SCORE runs (default:
  FREDO_COMPANION_MODELS_DIR when non-blank, else <home>/fredo-models).

.PARAMETER Root
  The committed test root that holds `score-baseline.json`
  (default: this script's directory).

.PARAMETER TimeoutSecs
  Per-invocation bound on a `fredo` child, seconds (default 1800).

.EXAMPLE
  powershell -File .opencode/tests/companion/check-engine-levers.ps1 -Levers

.EXAMPLE
  powershell -File .opencode/tests/companion/check-engine-levers.ps1 -HashRefusal
#>
param(
  [switch]$Levers,
  [switch]$InertUnset,
  [switch]$Malformed,
  [switch]$HashRefusal,
  [switch]$PlainPath,
  [string]$FredoPath = '',
  [string]$ModelsDir = '',
  [string]$Root = '',
  [int]$TimeoutSecs = 1800
)

# Continue (never Stop): every failure below is turned into a named FAIL case, so a
# single handled error can neither terminate the instrument nor hide the SUMMARY.
$ErrorActionPreference = 'Continue'

$scriptDir = $PSScriptRoot
if ([string]::IsNullOrWhiteSpace($Root)) { $Root = $scriptDir }
$repoRoot = (Resolve-Path (Join-Path $scriptDir '..\..\..')).Path
$tmpRoot = Join-Path $repoRoot '.opencode\tmp\3281'

# The five lever variables - the ONE list every mode iterates (Binding Names, plan 2.H).
$leverNames = @(
  'FREDO_COMPANION_TEST_DECODE_PATH',
  'FREDO_COMPANION_TEST_DRAFT_DEPTH',
  'FREDO_COMPANION_TEST_MMAP',
  'FREDO_COMPANION_TEST_UBATCH',
  'FREDO_COMPANION_TEST_GPU_LAYERS'
)
$leverAxis = @{
  'FREDO_COMPANION_TEST_DECODE_PATH' = 'decodePath'
  'FREDO_COMPANION_TEST_DRAFT_DEPTH' = 'draftDepth'
  'FREDO_COMPANION_TEST_MMAP'        = 'mmap'
  'FREDO_COMPANION_TEST_UBATCH'      = 'ubatch'
  'FREDO_COMPANION_TEST_GPU_LAYERS'  = 'gpuLayers'
}

$script:CasePassed = 0
$script:CaseFailed = 0

# ---------------------------------------------------------------------------
# Reporting primitives
# ---------------------------------------------------------------------------
function Write-Info {
  param([string]$Text)
  Write-Output ('INFO ' + $Text)
}

function Write-Case {
  param(
    [string]$Id,
    [bool]$Pass,
    [string]$Detail
  )
  $verdict = if ($Pass) { 'PASS' } else { 'FAIL' }
  if ($Pass) { $script:CasePassed++ } else { $script:CaseFailed++ }
  $line = 'CASE ' + $Id + ' RESULT ' + $verdict
  if (-not [string]::IsNullOrWhiteSpace($Detail)) { $line = $line + ' ' + $Detail }
  Write-Output $line
}

function Refuse {
  param([string]$Message)
  Write-Output ('REFUSED: ' + $Message)
  Write-Output 'SUMMARY 0 passed 0 failed'
  exit 2
}

function Write-Summary {
  Write-Output ('SUMMARY ' + $script:CasePassed + ' passed ' + $script:CaseFailed + ' failed')
  if ($script:CaseFailed -gt 0) { exit 1 }
  exit 0
}

# ---------------------------------------------------------------------------
# Small value helpers
# ---------------------------------------------------------------------------
function Get-Field {
  param($Record, [string]$Name)
  if ($null -eq $Record) { return $null }
  $property = $Record.PSObject.Properties[$Name]
  if ($null -eq $property) { return $null }
  return $property.Value
}

function Test-ScalarEqual {
  param($Left, $Right)
  if ($null -eq $Left) { return $false }
  $leftText = ([string]$Left).Trim().ToLowerInvariant()
  $rightText = ([string]$Right).Trim().ToLowerInvariant()
  if ($leftText -eq $rightText) { return $true }
  $leftNumber = 0.0
  $rightNumber = 0.0
  if ([double]::TryParse($leftText, [ref]$leftNumber) -and [double]::TryParse($rightText, [ref]$rightNumber)) {
    return ($leftNumber -eq $rightNumber)
  }
  return $false
}

function Format-Value {
  param($Value)
  if ($null -eq $Value) { return 'null' }
  $text = [string]$Value
  if ([string]::IsNullOrWhiteSpace($text)) { return '""' }
  return $text
}

function Read-SharedText {
  param([string]$Path)
  if ([string]::IsNullOrWhiteSpace($Path)) { return '' }
  if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) { return '' }
  $stream = $null
  $reader = $null
  try {
    $stream = [System.IO.File]::Open($Path, [System.IO.FileMode]::Open, [System.IO.FileAccess]::Read, [System.IO.FileShare]::ReadWrite)
    $reader = New-Object System.IO.StreamReader($stream)
    return $reader.ReadToEnd()
  } catch {
    return ''
  } finally {
    if ($null -ne $reader) { $reader.Dispose() } elseif ($null -ne $stream) { $stream.Dispose() }
  }
}

# ---------------------------------------------------------------------------
# The ONE handle-whitelist spawn (G-450). Never Start-Process -RedirectStandard*.
# ---------------------------------------------------------------------------
$detachModule = Join-Path $repoRoot '.opencode\scripts\detach-process.psm1'
if (-not (Test-Path -LiteralPath $detachModule -PathType Leaf)) {
  Refuse ('the committed spawn helper is missing: ' + $detachModule)
}
try {
  Import-Module $detachModule -ErrorAction Stop
} catch {
  Refuse ('the committed spawn helper could not be imported: ' + $_.Exception.Message)
}

function Join-Arguments {
  param([string[]]$Arguments)
  $argumentString = ''
  foreach ($argument in @($Arguments)) {
    $text = [string]$argument
    if ($text -match '[\s"]') { $text = '"' + $text.Replace('"', '\"') + '"' }
    if ($argumentString.Length -gt 0) { $argumentString += ' ' }
    $argumentString += $text
  }
  return $argumentString
}

function Invoke-Captured {
  param(
    [string]$FilePath,
    [string[]]$Arguments = @(),
    [string]$WorkingDirectory = '',
    [string]$StdOutPath = '',
    [string]$StdErrPath = '',
    [int]$BoundSeconds = 1800
  )
  $result = [ordered]@{ Launched = $false; Exit = $null; StdOut = ''; StdErr = ''; TimedOut = $false }
  $childPid = 0
  try {
    $childPid = Start-DetachedProcess -FilePath $FilePath -ArgumentString (Join-Arguments $Arguments) -WorkingDirectory $WorkingDirectory -StdOutPath $StdOutPath -StdErrPath $StdErrPath
  } catch {
    $result.StdErr = 'launch failed: ' + $_.Exception.Message
    return [pscustomobject]$result
  }
  if ($null -eq $childPid -or [int]$childPid -le 0) {
    $result.StdErr = 'launch failed: no process id was returned'
    return [pscustomobject]$result
  }
  $result.Launched = $true
  $code = Wait-DetachedChild -ProcessId ([int]$childPid) -TimeoutSecs $BoundSeconds
  if ($null -eq $code) {
    $result.TimedOut = $true
    try { Stop-Process -Id ([int]$childPid) -Force -ErrorAction SilentlyContinue } catch {}
    try { Close-DetachedChild -ProcessId ([int]$childPid) } catch {}
  } else {
    $result.Exit = [int]$code
  }
  $result.StdOut = Read-SharedText -Path $StdOutPath
  $result.StdErr = Read-SharedText -Path $StdErrPath
  return [pscustomobject]$result
}

# ---------------------------------------------------------------------------
# The environment lever surface
# ---------------------------------------------------------------------------

# The Win32 entry point needed to set a PRESENT-BUT-EMPTY variable: .NET's managed
# wrapper deletes on an empty value (see the repair note in Set-OneLever).
if (-not ('FredoTestEnv' -as [type])) {
  Add-Type -ErrorAction Stop -TypeDefinition @'
using System.Runtime.InteropServices;
public static class FredoTestEnv {
    [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    public static extern bool SetEnvironmentVariable(string lpName, string lpValue);
}
'@
}

function Clear-LeverNamespace {
  # Removing the variable (never `VAR=`) is the ONLY way this instrument says "unset".
  $cleared = @()
  foreach ($name in $leverNames) {
    if ($null -ne [System.Environment]::GetEnvironmentVariable($name)) {
      Remove-Item ('Env:' + $name) -ErrorAction SilentlyContinue
      $cleared += $name
    }
  }
  # Any OTHER FREDO_COMPANION_TEST_* variable is ambient state too: clear and name it.
  foreach ($entry in @(Get-ChildItem Env:)) {
    if ($entry.Name -like 'FREDO_COMPANION_TEST_*') {
      Remove-Item ('Env:' + $entry.Name) -ErrorAction SilentlyContinue
      if ($cleared -notcontains $entry.Name) { $cleared += $entry.Name }
    }
  }
  return $cleared
}

function Set-LeverValue {
  param([string]$Name, [string]$Value)
  # SCRIPT DEFECT REPAIR (Spec #3281 testing round 1). The previous form used
  # [System.Environment]::SetEnvironmentVariable(name, '', 'Process') on the belief
  # that it CREATES an empty value; .NET Framework DOCUMENTS the opposite (a null OR
  # EMPTY value DELETES the variable), so the `VAR=` blank leg never delivered a
  # present-but-blank lever: the child saw an UNSET variable (`leverSource: []` in its
  # own probe JSON) and started normally. The Win32 SetEnvironmentVariableW is called
  # directly for the empty case, which sets `NAME=` (a present, empty value the child
  # inherits) - "present but blank" and "absent" stay distinguishable, which is what
  # the -Malformed blank leg exists to measure.
  if ($Value.Length -eq 0) {
    [FredoTestEnv]::SetEnvironmentVariable($Name, '')
    return
  }
  [System.Environment]::SetEnvironmentVariable($Name, $Value, 'Process')
}

function Set-LeverValues {
  # One case may need MORE than one variable (the depth case must also select the
  # speculative path - a depth lever on the shipped plain path is applied:false by
  # design). Clear once, then set the case's whole declared set.
  param([object[]]$Pairs)
  [void](Clear-LeverNamespace)
  foreach ($pair in $Pairs) { Set-LeverValue -Name $pair.Name -Value $pair.Value }
}

function Set-OneLever {
  param([string]$Name, [string]$Value)
  Set-LeverValues -Pairs @([pscustomobject]@{ Name = $Name; Value = $Value })
}

# ---------------------------------------------------------------------------
# Model manifest declaration (models.rs is the ONE declaration, read not typed)
# ---------------------------------------------------------------------------
function Read-ModelManifest {
  param([string]$ModelsRsPath)
  $result = [ordered]@{ Subdir = ''; Revision = ''; Files = @(); Reason = '' }
  if (-not (Test-Path -LiteralPath $ModelsRsPath -PathType Leaf)) {
    $result.Reason = 'the manifest declaration is missing: ' + $ModelsRsPath
    return [pscustomobject]$result
  }
  $source = [System.IO.File]::ReadAllText($ModelsRsPath)
  $subdirMatch = [regex]::Match($source, 'MODEL_SUBDIR:\s*&str\s*=\s*"([^"]+)"')
  $revisionMatch = [regex]::Match($source, 'MODEL_REVISION:\s*&str\s*=\s*"([^"]+)"')
  if (-not $subdirMatch.Success -or -not $revisionMatch.Success) {
    $result.Reason = 'the manifest declaration carries no MODEL_SUBDIR / MODEL_REVISION constant: ' + $ModelsRsPath
    return [pscustomobject]$result
  }
  $result.Subdir = $subdirMatch.Groups[1].Value
  $result.Revision = $revisionMatch.Groups[1].Value
  $blockStart = $source.IndexOf('static DEFAULT_MANIFEST')
  if ($blockStart -lt 0) {
    $result.Reason = 'the manifest declaration carries no DEFAULT_MANIFEST: ' + $ModelsRsPath
    return [pscustomobject]$result
  }
  $blockEnd = $source.IndexOf('pub fn default_manifest', $blockStart)
  if ($blockEnd -lt 0) { $blockEnd = $source.Length }
  $block = $source.Substring($blockStart, $blockEnd - $blockStart)
  # Each ModelFileSpec is parsed by its OWN `id:` anchor and a FORWARD search inside the
  # entry's window. A brace-delimited regex would truncate at the `}` inside the entry's
  # `format!("...{MODEL_REVISION}...")` url and lose every field after it.
  $files = @()
  $idMatches = [regex]::Matches($block, 'id:\s*"([^"]+)"')
  for ($index = 0; $index -lt $idMatches.Count; $index++) {
    $start = $idMatches[$index].Index
    if ($index + 1 -lt $idMatches.Count) {
      $end = $idMatches[$index + 1].Index
    } else {
      $end = $block.Length
    }
    $window = $block.Substring($start, $end - $start)
    $pathMatch = [regex]::Match($window, 'path:\s*"([^"]+)"')
    $bytesMatch = [regex]::Match($window, 'expected_bytes:\s*([0-9_]+)')
    $shaMatch = [regex]::Match($window, '(?s)sha256:\s*Some\s*\(\s*"([0-9a-f]{64})"')
    if (-not ($pathMatch.Success -and $bytesMatch.Success -and $shaMatch.Success)) {
      $result.Reason = ('the DEFAULT_MANIFEST entry "' + $idMatches[$index].Groups[1].Value +
        '" is missing path/expected_bytes/sha256: ' + $ModelsRsPath)
      return [pscustomobject]$result
    }
    $files += [pscustomobject]@{
      Id     = $idMatches[$index].Groups[1].Value
      Path   = $pathMatch.Groups[1].Value
      Bytes  = [int64]($bytesMatch.Groups[1].Value.Replace('_', ''))
      Sha256 = $shaMatch.Groups[1].Value
    }
  }
  if ($files.Count -lt 3) {
    $result.Reason = 'the manifest declaration parsed ' + $files.Count + ' file entries (expected at least 3): ' + $ModelsRsPath
    return [pscustomobject]$result
  }
  $result.Files = $files
  return [pscustomobject]$result
}

function Resolve-ModelsDir {
  if (-not [string]::IsNullOrWhiteSpace($ModelsDir)) { return $ModelsDir }
  $ambient = $env:FREDO_COMPANION_MODELS_DIR
  if (-not [string]::IsNullOrWhiteSpace($ambient)) { return $ambient }
  return (Join-Path $env:USERPROFILE 'fredo-models')
}

# ---------------------------------------------------------------------------
# `fredo` discovery
# ---------------------------------------------------------------------------
function Resolve-Fredo {
  if (-not [string]::IsNullOrWhiteSpace($FredoPath)) {
    if (-not (Test-Path -LiteralPath $FredoPath -PathType Leaf)) {
      Refuse ('the supplied -FredoPath does not exist: ' + $FredoPath)
    }
    return (Resolve-Path -LiteralPath $FredoPath).Path
  }
  $command = Get-Command fredo -ErrorAction SilentlyContinue
  if ($null -eq $command) {
    Refuse 'the `fredo` CLI was not found on PATH (pass -FredoPath <exe>)'
  }
  return $command.Source
}

# ---------------------------------------------------------------------------
# Invocation wrappers
# ---------------------------------------------------------------------------
function Invoke-FredoProbe {
  param(
    [string]$Fredo,
    [string]$Label
  )
  $outPath = Join-Path $tmpRoot ('p1\' + $Label + '.stdout.log')
  $errPath = Join-Path $tmpRoot ('p1\' + $Label + '.stderr.log')
  $invocation = Invoke-Captured -FilePath $Fredo -Arguments @('companion', 'probe') -WorkingDirectory $repoRoot -StdOutPath $outPath -StdErrPath $errPath -BoundSeconds $TimeoutSecs
  $report = $null
  $text = ''
  if ($null -ne $invocation) {
    $text = $invocation.StdOut
    if (-not [string]::IsNullOrWhiteSpace($text)) {
      $trimmed = $text.Trim()
      try { $report = $trimmed | ConvertFrom-Json } catch { $report = $null }
      if ($null -eq $report) {
        foreach ($line in ($text -split "`r?`n")) {
          if ($line.Trim().StartsWith('{')) {
            try { $report = $line.Trim() | ConvertFrom-Json } catch { $report = $null }
            if ($null -ne $report) { break }
          }
        }
      }
    }
  }
  return [pscustomobject]@{ Invocation = $invocation; Report = $report; Raw = $text }
}

function Invoke-FredoScore {
  param(
    [string]$Fredo,
    [string]$Label,
    [string]$ReportPath
  )
  $outPath = Join-Path $tmpRoot ('p1\' + $Label + '.stdout.log')
  $errPath = Join-Path $tmpRoot ('p1\' + $Label + '.stderr.log')
  $arguments = @('companion', 'score', '--report', $ReportPath)
  $invocation = Invoke-Captured -FilePath $Fredo -Arguments $arguments -WorkingDirectory $repoRoot -StdOutPath $outPath -StdErrPath $errPath -BoundSeconds $TimeoutSecs
  $report = $null
  $text = ''
  if ($null -ne $invocation) {
    $text = $invocation.StdOut
    if (-not [string]::IsNullOrWhiteSpace($text)) {
      $trimmed = $text.Trim()
      try { $report = $trimmed | ConvertFrom-Json } catch { $report = $null }
    }
  }
  if ($null -eq $report -and (Test-Path -LiteralPath $ReportPath -PathType Leaf)) {
    try { $report = (Read-SharedText -Path $ReportPath).Trim() | ConvertFrom-Json } catch { $report = $null }
  }
  return [pscustomobject]@{ Invocation = $invocation; Report = $report; Raw = $text }
}

function Get-EngineConfig {
  param($Report)
  return (Get-Field $Report 'engineConfig')
}

function Get-ConfigAxis {
  param($Config, [string]$Bucket, [string]$Axis)
  $section = Get-Field $Config $Bucket
  return (Get-Field $section $Axis)
}

function Get-LeverSourceList {
  param($Config)
  $values = Get-Field $Config 'leverSource'
  $list = @()
  foreach ($value in @($values)) {
    if ($null -eq $value) { continue }
    $text = [string]$value
    if (-not [string]::IsNullOrWhiteSpace($text)) { $list += $text }
  }
  # SCRIPT DEFECT REPAIR (Spec #3281 testing round 1): a ONE-element list must not
  # be UNROLLED by the PowerShell pipeline into a bare string. `$sources[0]` on a
  # string is its FIRST CHARACTER, so every single-axis -Levers case read
  # `$singleSource = $false` while the engine's own probe printed the correct
  # one-element JSON array. The comma operator returns the array intact.
  return ,$list
}

function Get-NotAppliedReason {
  param($Config, [string]$Axis)
  $entries = Get-Field $Config 'notApplied'
  foreach ($entry in @($entries)) {
    if ($null -eq $entry) { continue }
    if ([string](Get-Field $entry 'axis') -eq $Axis) {
      return ([string](Get-Field $entry 'reason'))
    }
  }
  return ''
}

function Get-FixtureSet {
  param([string]$BaselinePath)
  if (-not (Test-Path -LiteralPath $BaselinePath -PathType Leaf)) {
    Refuse ('the committed fixture baseline is missing: ' + $BaselinePath)
  }
  $parsed = $null
  try { $parsed = (Read-SharedText -Path $BaselinePath).Trim() | ConvertFrom-Json } catch { $parsed = $null }
  if ($null -eq $parsed) { Refuse ('the committed fixture baseline could not be parsed: ' + $BaselinePath) }
  $ids = @()
  foreach ($fixture in @($parsed.fixtures)) {
    if ($null -eq $fixture) { continue }
    $id = [string](Get-Field $fixture 'id')
    if (-not [string]::IsNullOrWhiteSpace($id)) { $ids += $id }
  }
  if ($ids.Count -eq 0) { Refuse ('the committed fixture baseline carries no fixture ids: ' + $BaselinePath) }
  return $ids
}

function Get-FixtureDraftSums {
  param($Report, [string]$CounterName)
  $sum = 0
  foreach ($fixture in @(Get-Field $Report 'fixtures')) {
    if ($null -eq $fixture) { continue }
    $value = Get-Field $fixture $CounterName
    if ($null -ne $value) { $sum += [int64]$value }
  }
  return $sum
}

function Get-FixtureSum {
  param($Report, [string]$CounterName)
  $sum = 0.0
  foreach ($fixture in @(Get-Field $Report 'fixtures')) {
    if ($null -eq $fixture) { continue }
    $value = Get-Field $fixture $CounterName
    if ($null -ne $value) { $sum += [double]$value }
  }
  return $sum
}

function Copy-FileBytes {
  param([string]$Source, [string]$Destination)
  $parent = Split-Path -Parent $Destination
  if (-not (Test-Path -LiteralPath $parent)) { New-Item -ItemType Directory -Path $parent -Force | Out-Null }
  Copy-Item -LiteralPath $Source -Destination $Destination -Force
}

function New-FileHardlink {
  param([string]$Source, [string]$Destination)
  $parent = Split-Path -Parent $Destination
  if (-not (Test-Path -LiteralPath $parent)) { New-Item -ItemType Directory -Path $parent -Force | Out-Null }
  New-Item -ItemType HardLink -Path $Destination -Target $Source -ErrorAction Stop | Out-Null
}

function Write-FlippedByte {
  # Flip ONE byte in the middle of the file, keeping its LENGTH exactly.
  # A hardlinked file must never be mutated (it would corrupt the pinned model), so the
  # caller only ever passes a COPY.
  param([string]$Path)
  $stream = $null
  try {
    $stream = [System.IO.File]::Open($Path, [System.IO.FileMode]::Open, [System.IO.FileAccess]::ReadWrite, [System.IO.FileShare]::None)
    $length = $stream.Length
    if ($length -lt 3) { throw ('the file is too small to carry a flipped byte: ' + $Path) }
    $offset = [int64][math]::Floor($length / 2)
    $stream.Position = $offset
    $original = $stream.ReadByte()
    if ($original -lt 0) { throw ('the byte read at offset ' + $offset + ' was unreadable: ' + $Path) }
    $stream.Position = $offset
    $stream.WriteByte([byte](($original -bxor 0xFF) -band 0xFF))
    $stream.Flush()
    $after = $stream.Length
    if ($after -ne $length) { throw ('the byte flip changed the file length (' + $length + ' -> ' + $after + '): ' + $Path) }
  } finally {
    if ($null -ne $stream) { $stream.Dispose() }
  }
}

function Confirm-ModelIdentity {
  <#
    The HARNESS half of AC-3: hash the three model files and compare each against the
    declaration in infrastructure/companion/models.rs. Returns per-file rows plus a
    Refusals list (empty => every file matches its declaration).
  #>
  param(
    [string]$Directory,
    $Manifest
  )
  $rows = @()
  $refusals = @()
  foreach ($file in @($Manifest.Files)) {
    $path = Join-Path (Join-Path $Directory $Manifest.Subdir) ($file.Path.Replace('/', '\'))
    $row = [pscustomobject]@{
      Id       = $file.Id
      Path     = $path
      Declared = $file.Sha256
      Measured = ''
      Bytes    = [int64]0
      Matches  = $false
      Refusal  = ''
    }
    if (-not (Test-Path -LiteralPath $path -PathType Leaf)) {
      $row.Refusal = 'the declared model file is absent: ' + $path
      $refusals += $row
      $rows += $row
      continue
    }
    $row.Bytes = (Get-Item -LiteralPath $path).Length
    $row.Measured = (Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($row.Measured -eq $row.Declared) {
      $row.Matches = $true
    } else {
      $row.Refusal = ('sha256 mismatch: declared=' + $row.Declared + ' measured=' + $row.Measured)
      $refusals += $row
    }
    $rows += $row
  }
  return [pscustomobject]@{ Rows = $rows; Refusals = $refusals }
}

function Write-IdentityRows {
  param($Rows)
  foreach ($row in @($Rows)) {
    Write-Output ('MODEL ' + $row.Id + ' path=' + $row.Path + ' size=' + $row.Bytes + ' sha256=' + $row.Measured)
  }
}

# ---------------------------------------------------------------------------
# Mode dispatch (exactly one - a silently ignored mode is a green naming no measurement)
# ---------------------------------------------------------------------------
$selectedModes = @()
if ($Levers) { $selectedModes += '-Levers' }
if ($InertUnset) { $selectedModes += '-InertUnset' }
if ($Malformed) { $selectedModes += '-Malformed' }
if ($HashRefusal) { $selectedModes += '-HashRefusal' }
if ($PlainPath) { $selectedModes += '-PlainPath' }
if ($selectedModes.Count -ne 1) {
  Refuse ('exactly one mode is required (-Levers, -InertUnset, -Malformed, -HashRefusal, -PlainPath); got ' +
    $selectedModes.Count + ' (' + ($selectedModes -join ', ') + ')')
}

if (-not (Test-Path -LiteralPath $tmpRoot)) {
  New-Item -ItemType Directory -Path $tmpRoot -Force | Out-Null
}
$p1Root = Join-Path $tmpRoot 'p1'
if (-not (Test-Path -LiteralPath $p1Root)) {
  New-Item -ItemType Directory -Path $p1Root -Force | Out-Null
}

$fredo = Resolve-Fredo
$manifestPath = Join-Path $repoRoot 'apps\tauri\src-tauri\src\infrastructure\companion\models.rs'
$manifest = Read-ModelManifest -ModelsRsPath $manifestPath
if (-not [string]::IsNullOrWhiteSpace($manifest.Reason)) { Refuse $manifest.Reason }

$scoreModelsDir = Resolve-ModelsDir
$probeModelsDir = Join-Path $env:USERPROFILE 'fredo-models'

Write-Output ('MODE ' + ($selectedModes[0]).TrimStart('-'))
Write-Output ('INFO fredo=' + $fredo)
Write-Output ('INFO modelsRs=' + $manifestPath + ' subdir=' + $manifest.Subdir + ' revision=' + $manifest.Revision)
Write-Output ('INFO scoreModelsDir=' + $scoreModelsDir)
Write-Output ('INFO probeModelsDir=' + $probeModelsDir + ' (fredo companion probe ignores FREDO_COMPANION_MODELS_DIR)')
$ambientBefore = @(Get-ChildItem Env:)
$ambientLevers = @($ambientBefore | Where-Object { $_.Name -like 'FREDO_COMPANION_TEST_*' } | ForEach-Object { $_.Name })
if ($ambientLevers.Count -eq 0) {
  Write-Output 'INFO ambientLevers=none'
} else {
  Write-Output ('INFO ambientLevers=' + ($ambientLevers -join ','))
}

$binaryInfo = Get-Item -LiteralPath $fredo
$binaryBefore = $binaryInfo.LastWriteTimeUtc.ToString('o')
Write-Output ('INFO binaryLastWriteTimeUtcBefore=' + $binaryBefore)

# ---------------------------------------------------------------------------
# -Levers
# ---------------------------------------------------------------------------
if ($Levers) {
  # EVERY case exercises the NON-DEFAULT direction (G-520). After the Spec #3281
  # ST-10 bake the compiled defaults are `decodePath: plain` and `mmap: off`, so a
  # case that set THOSE would compare the default against itself and could not
  # fail. The pre-bake matrix set `plain` / `off`; it now sets `speculative` /
  # `on`. The depth case additionally selects `_DECODE_PATH=speculative`, because
  # a depth lever on the shipped (plain) path is reported `applied:false` by
  # design - so it sets BOTH axes and expects BOTH sources.
  $cases = @(
    @{ Suffix = 'decode-path'; Axis = 'decodePath'; Value = 'speculative';
       Set = @(@{ Name = 'FREDO_COMPANION_TEST_DECODE_PATH'; Value = 'speculative' });
       Sources = @('FREDO_COMPANION_TEST_DECODE_PATH') },
    @{ Suffix = 'draft-depth'; Axis = 'draftDepth'; Value = '3';
       Set = @(
         @{ Name = 'FREDO_COMPANION_TEST_DECODE_PATH'; Value = 'speculative' },
         @{ Name = 'FREDO_COMPANION_TEST_DRAFT_DEPTH'; Value = '3' });
       Sources = @('FREDO_COMPANION_TEST_DECODE_PATH', 'FREDO_COMPANION_TEST_DRAFT_DEPTH') },
    @{ Suffix = 'mmap';       Axis = 'mmap';       Value = 'on';
       Set = @(@{ Name = 'FREDO_COMPANION_TEST_MMAP'; Value = 'on' });
       Sources = @('FREDO_COMPANION_TEST_MMAP') },
    @{ Suffix = 'ubatch';     Axis = 'ubatch';     Value = '1024';
       Set = @(@{ Name = 'FREDO_COMPANION_TEST_UBATCH'; Value = '1024' });
       Sources = @('FREDO_COMPANION_TEST_UBATCH') },
    @{ Suffix = 'gpu-layers'; Axis = 'gpuLayers';  Value = 'all';
       Set = @(@{ Name = 'FREDO_COMPANION_TEST_GPU_LAYERS'; Value = 'all' });
       Sources = @('FREDO_COMPANION_TEST_GPU_LAYERS') }
  )

  $allApplied = $true
  $allSingleSource = $true
  foreach ($case in $cases) {
    Set-LeverValues -Pairs $case.Set
    $label = 'levers-' + $case.Suffix
    $probe = Invoke-FredoProbe -Fredo $fredo -Label $label
    $config = Get-EngineConfig $probe.Report
    $requested = Get-ConfigAxis $config 'requested' $case.Axis
    $effective = Get-ConfigAxis $config 'effective' $case.Axis
    $applied = Get-ConfigAxis $config 'applied' $case.Axis
    $sources = Get-LeverSourceList $config
    $modelLayers = Get-ConfigAxis $config 'effective' 'modelLayers'

    $valueMatches = $false
    $effectiveMatches = $false
    if ($case.Axis -eq 'gpuLayers') {
      # `all` may be echoed as the string, as modelLayers, or as u32::MAX - all three are
      # the same request. The discriminating half is effective == modelLayers, which is
      # what `effectiveMatches` asserts for this axis (requested is a REQUEST, not a value).
      $valueMatches = (Test-ScalarEqual $requested 'all') -or
                      (Test-ScalarEqual $requested $modelLayers) -or
                      (Test-ScalarEqual $requested '4294967295')
      $effectiveMatches = (Test-ScalarEqual $effective $modelLayers) -and
                          ($null -ne $modelLayers) -and ([double]$modelLayers -gt 0)
    } else {
      $valueMatches = Test-ScalarEqual $requested $case.Value
      $effectiveMatches = Test-ScalarEqual $effective $requested
    }
    # The source set is exactly the case's declared set (no neighbours, none missing).
    $sourceSetMatches = ($sources.Count -eq $case.Sources.Count)
    foreach ($expected in $case.Sources) {
      if ($sources -notcontains $expected) { $sourceSetMatches = $false }
    }
    $axisApplied = ($null -ne $applied -and [bool]$applied)
    $setText = (@($case.Set | ForEach-Object { $_.Name + '=' + $_.Value }) -join ',')

    $pass = ($null -ne $probe.Report) -and $axisApplied -and $valueMatches -and $sourceSetMatches -and $effectiveMatches

    Write-Case -Id ('lever-' + $case.Suffix) -Pass $pass -Detail (
      'axis=' + $case.Axis +
      ' set=' + $setText +
      ' requested=' + (Format-Value $requested) +
      ' effective=' + (Format-Value $effective) +
      ' applied=' + (Format-Value $applied) +
      ' modelLayers=' + (Format-Value $modelLayers) +
      ' leverSource=' + (Format-Value ($sources -join ',')) +
      ' expectedSources=' + (Format-Value ($case.Sources -join ',')) +
      ' probeExit=' + (Format-Value $probe.Invocation.Exit))
  }

  # --- the gpuLayers clamp: a requested value the engine did NOT honour -------------
  Set-OneLever -Name 'FREDO_COMPANION_TEST_GPU_LAYERS' -Value '65535'
  $clampProbe = Invoke-FredoProbe -Fredo $fredo -Label 'levers-gpu-layers-clamp'
  $clampConfig = Get-EngineConfig $clampProbe.Report
  $clampRequested = Get-ConfigAxis $clampConfig 'requested' 'gpuLayers'
  $clampEffective = Get-ConfigAxis $clampConfig 'effective' 'gpuLayers'
  $clampApplied = Get-ConfigAxis $clampConfig 'applied' 'gpuLayers'
  $clampModelLayers = Get-ConfigAxis $clampConfig 'effective' 'modelLayers'
  $clampReason = Get-NotAppliedReason -Config $clampConfig -Axis 'gpuLayers'
  $clampPass = ($null -ne $clampProbe.Report) -and
               (Test-ScalarEqual $clampEffective $clampModelLayers) -and
               ($null -ne $clampModelLayers) -and ([double]$clampModelLayers -gt 0) -and
               ($null -ne $clampApplied) -and (-not [bool]$clampApplied) -and
               (-not [string]::IsNullOrWhiteSpace($clampReason)) -and
               (Test-ScalarEqual $clampRequested '65535')
  Write-Case -Id 'gpu-layers-clamp' -Pass $clampPass -Detail (
    'requested=' + (Format-Value $clampRequested) +
    ' effective=' + (Format-Value $clampEffective) +
    ' modelLayers=' + (Format-Value $clampModelLayers) +
    ' applied=' + (Format-Value $clampApplied) +
    ' notAppliedReason=' + (Format-Value $clampReason) +
    ' probeExit=' + (Format-Value $clampProbe.Invocation.Exit))

  # Positive control for the clamp: `all` must be applied TRUE, so a status that always
  # answers applied:false is not a pass.
  Set-OneLever -Name 'FREDO_COMPANION_TEST_GPU_LAYERS' -Value 'all'
  $allProbe = Invoke-FredoProbe -Fredo $fredo -Label 'levers-gpu-layers-all-control'
  $allProbeConfig = Get-EngineConfig $allProbe.Report
  $allAppliedFlag = Get-ConfigAxis $allProbeConfig 'applied' 'gpuLayers'
  $allEffective = Get-ConfigAxis $allProbeConfig 'effective' 'gpuLayers'
  $allModelLayers = Get-ConfigAxis $allProbeConfig 'effective' 'modelLayers'
  $allControlPass = ($null -ne $allProbe.Report) -and ($null -ne $allAppliedFlag) -and
                    ([bool]$allAppliedFlag) -and (Test-ScalarEqual $allEffective $allModelLayers)
  Write-Case -Id 'gpu-layers-all-control' -Pass $allControlPass -Detail (
    'requested=all effective=' + (Format-Value $allEffective) +
    ' modelLayers=' + (Format-Value $allModelLayers) +
    ' applied=' + (Format-Value $allAppliedFlag) +
    ' probeExit=' + (Format-Value $allProbe.Invocation.Exit))

  # --- the out-of-domain refusal: `_GPU_LAYERS=0` must never become a silent CPU run
  Set-OneLever -Name 'FREDO_COMPANION_TEST_GPU_LAYERS' -Value '0'
  $zeroProbe = Invoke-FredoProbe -Fredo $fredo -Label 'levers-gpu-layers-zero'
  $zeroCode = [string](Get-Field $zeroProbe.Report 'code')
  $zeroDetail = [string](Get-Field $zeroProbe.Report 'detail')
  $zeroSuccess = $true
  if ($null -ne $zeroProbe.Report) { $zeroSuccess = [bool](Get-Field $zeroProbe.Report 'success') }
  $zeroPass = ($null -ne $zeroProbe.Report) -and (-not $zeroSuccess) -and
              ($zeroCode -eq 'engineConfigInvalid') -and
              ($zeroDetail -like '*FREDO_COMPANION_TEST_GPU_LAYERS*') -and
              ($null -ne $zeroProbe.Invocation.Exit) -and ([int]$zeroProbe.Invocation.Exit -ne 0)
  Write-Case -Id 'gpu-layers-zero' -Pass $zeroPass -Detail (
    'value=0 code=' + (Format-Value $zeroCode) +
    ' namesVariable=' + (Format-Value ($zeroDetail -like '*FREDO_COMPANION_TEST_GPU_LAYERS*')) +
    ' probeExit=' + (Format-Value $zeroProbe.Invocation.Exit))

  # --- "without a rebuild": the binary's write time must not move -------------------
  [void](Clear-LeverNamespace)
  $binaryAfter = (Get-Item -LiteralPath $fredo).LastWriteTimeUtc.ToString('o')
  Write-Output ('INFO binaryLastWriteTimeUtcAfter=' + $binaryAfter)
  Write-Case -Id 'binary-unmodified' -Pass ($binaryBefore -eq $binaryAfter) -Detail (
    'path=' + $fredo + ' before=' + $binaryBefore + ' after=' + $binaryAfter)

  Write-Summary
}

# ---------------------------------------------------------------------------
# -InertUnset
# ---------------------------------------------------------------------------
if ($InertUnset) {
  $cleared = Clear-LeverNamespace
  if ($cleared.Count -eq 0) {
    Write-Output 'INFO cleared=none (the FREDO_COMPANION_TEST_* namespace was already empty)'
  } else {
    foreach ($name in $cleared) { Write-Output ('INFO cleared=' + $name) }
  }
  $probe = Invoke-FredoProbe -Fredo $fredo -Label 'inert-unset'
  $config = Get-EngineConfig $probe.Report
  $sources = Get-LeverSourceList $config
  $decodePath = Get-ConfigAxis $config 'effective' 'decodePath'
  $draftDepth = Get-ConfigAxis $config 'effective' 'draftDepth'
  $mmap = Get-ConfigAxis $config 'effective' 'mmap'
  $ubatch = Get-ConfigAxis $config 'effective' 'ubatch'
  $gpuLayers = Get-ConfigAxis $config 'effective' 'gpuLayers'
  $modelLayers = Get-ConfigAxis $config 'effective' 'modelLayers'
  $appliedDecode = Get-ConfigAxis $config 'applied' 'decodePath'
  $appliedDepth = Get-ConfigAxis $config 'applied' 'draftDepth'
  $appliedMmap = Get-ConfigAxis $config 'applied' 'mmap'
  $appliedUbatch = Get-ConfigAxis $config 'applied' 'ubatch'
  $appliedLayers = Get-ConfigAxis $config 'applied' 'gpuLayers'

  $readOk = ($null -ne $probe.Report) -and ($null -ne $config)
  Write-Case -Id 'inert-lever-source' -Pass ($readOk -and $sources.Count -eq 0) -Detail (
    'leverSource=' + (Format-Value ($sources -join ',')) +
    ' probeExit=' + (Format-Value $probe.Invocation.Exit))

  # The shipped defaults on the lever axes. Spec #3281 ST-10 baked the record's
  # winner: the compiled default decode path is `plain` and the compiled mmap
  # default is `off` (PRE-bake these were `speculative` + `on`). The mmap
  # expectation follows the baked default, and the case PRINTS what it asserted,
  # so a stale `on` cannot read as a reading.
  # `draftDepth` is PRINTED and only bounded to a positive integer when the
  # shipped path is speculative: on the baked (plain) default the effective depth
  # is null by design, so a literal here would redden a correct flip (F-290).
  $expectedMmapDefault = 'off'
  $depthOk = $true
  if ((Test-ScalarEqual $decodePath 'speculative')) {
    $depthOk = ($null -ne $draftDepth) -and ([double]$draftDepth -ge 1)
  }
  $defaultsPass = $readOk -and
                  (Test-ScalarEqual $mmap $expectedMmapDefault) -and
                  (Test-ScalarEqual $ubatch '2048') -and
                  $depthOk -and
                  (Test-ScalarEqual $gpuLayers $modelLayers)
  Write-Case -Id 'inert-effective-defaults' -Pass $defaultsPass -Detail (
    'assertedMmapDefault=' + $expectedMmapDefault +
    ' decodePath=' + (Format-Value $decodePath) +
    ' draftDepth=' + (Format-Value $draftDepth) +
    ' mmap=' + (Format-Value $mmap) +
    ' ubatch=' + (Format-Value $ubatch) +
    ' gpuLayers=' + (Format-Value $gpuLayers) +
    ' modelLayers=' + (Format-Value $modelLayers))

  Write-Case -Id 'inert-model-layers' -Pass ($readOk -and ($null -ne $modelLayers) -and ([double]$modelLayers -gt 0)) -Detail (
    'modelLayers=' + (Format-Value $modelLayers))

  $appliedPass = $readOk -and ($null -ne $appliedMmap) -and ([bool]$appliedMmap) -and
                 ($null -ne $appliedUbatch) -and ([bool]$appliedUbatch) -and
                 ($null -ne $appliedLayers) -and ([bool]$appliedLayers) -and
                 ($null -ne $appliedDecode) -and ([bool]$appliedDecode) -and
                 ($null -eq $appliedDepth -or [bool]$appliedDepth)
  Write-Case -Id 'inert-applied' -Pass $appliedPass -Detail (
    'appliedDecodePath=' + (Format-Value $appliedDecode) +
    ' appliedDraftDepth=' + (Format-Value $appliedDepth) +
    ' appliedMmap=' + (Format-Value $appliedMmap) +
    ' appliedUbatch=' + (Format-Value $appliedUbatch) +
    ' appliedGpuLayers=' + (Format-Value $appliedLayers))

  Write-Summary
}

# ---------------------------------------------------------------------------
# -Malformed
# ---------------------------------------------------------------------------
if ($Malformed) {
  # One case spec per bad value. `Axis` is only used for the printed key.
  $badValues = @(
    @{ Id = 'malformed-decode-path-speculative2'; Var = 'FREDO_COMPANION_TEST_DECODE_PATH'; Value = 'speculative2' },
    @{ Id = 'malformed-draft-depth-0';           Var = 'FREDO_COMPANION_TEST_DRAFT_DEPTH'; Value = '0' },
    @{ Id = 'malformed-draft-depth-5';           Var = 'FREDO_COMPANION_TEST_DRAFT_DEPTH'; Value = '5' },
    @{ Id = 'malformed-mmap-maybe';              Var = 'FREDO_COMPANION_TEST_MMAP';        Value = 'maybe' },
    @{ Id = 'malformed-ubatch-abc';              Var = 'FREDO_COMPANION_TEST_UBATCH';      Value = 'abc' },
    @{ Id = 'malformed-ubatch-16';               Var = 'FREDO_COMPANION_TEST_UBATCH';      Value = '16' },
    @{ Id = 'malformed-gpu-layers-0';            Var = 'FREDO_COMPANION_TEST_GPU_LAYERS';  Value = '0' },
    @{ Id = 'malformed-gpu-layers-neg1';         Var = 'FREDO_COMPANION_TEST_GPU_LAYERS';  Value = '-1' }
  )
  # Present-but-BLANK is MALFORMED, never "unset" (plan 2.A, QA-D2) - all five variables.
  $blankShort = @{
    'FREDO_COMPANION_TEST_DECODE_PATH' = 'decode-path'
    'FREDO_COMPANION_TEST_DRAFT_DEPTH' = 'draft-depth'
    'FREDO_COMPANION_TEST_MMAP'        = 'mmap'
    'FREDO_COMPANION_TEST_UBATCH'      = 'ubatch'
    'FREDO_COMPANION_TEST_GPU_LAYERS'  = 'gpu-layers'
  }
  $blankValues = @()
  foreach ($name in $leverNames) {
    $blankValues += @{ Id = ('blank-' + $blankShort[$name] + '-empty');     Var = $name; Value = '' }
    $blankValues += @{ Id = ('blank-' + $blankShort[$name] + '-whitespace'); Var = $name; Value = '   ' }
  }

  $specs = @($badValues) + @($blankValues)
  foreach ($spec in $specs) {
    Set-OneLever -Name $spec.Var -Value $spec.Value
    $label = $spec.Id

    $probe = Invoke-FredoProbe -Fredo $fredo -Label ($label + '-probe')
    $code = [string](Get-Field $probe.Report 'code')
    $detail = [string](Get-Field $probe.Report 'detail')
    $probeSuccess = $true
    if ($null -ne $probe.Report) { $probeSuccess = [bool](Get-Field $probe.Report 'success') }
    $namesVariable = $detail -like ('*' + $spec.Var + '*')
    $probePass = ($null -ne $probe.Report) -and (-not $probeSuccess) -and
                 ($code -eq 'engineConfigInvalid') -and $namesVariable
    Write-Case -Id ($label + '-probe') -Pass $probePass -Detail (
      'variable=' + $spec.Var +
      ' value=' + (Format-Value $spec.Value) +
      ' valueLength=' + $spec.Value.Length +
      ' code=' + (Format-Value $code) +
      ' namesVariable=' + (Format-Value $namesVariable) +
      ' probeExit=' + (Format-Value $probe.Invocation.Exit))
    if (-not $probePass) {
      Write-Output ('DETAIL ' + $label + ' probe=' + (Format-Value $detail))
    }

    # The SCORE channel: no fixture may be scored for a refused start.
    $reportPath = Join-Path $p1Root ('malformed\' + $label + '-score.json')
    $parent = Split-Path -Parent $reportPath
    if (-not (Test-Path -LiteralPath $parent)) { New-Item -ItemType Directory -Path $parent -Force | Out-Null }
    $score = Invoke-FredoScore -Fredo $fredo -Label ($label + '-score') -ReportPath $reportPath
    $fixtureCount = @(Get-Field $score.Report 'fixtures').Count
    $totalValue = Get-Field $score.Report 'total'
    $scorePass = ($null -ne $score.Report) -and ($null -ne $totalValue) -and ([int]$totalValue -eq 0) -and
                 ($fixtureCount -eq 0) -and ($null -ne $score.Invocation.Exit) -and ([int]$score.Invocation.Exit -ne 0)
    Write-Case -Id ($label + '-score') -Pass $scorePass -Detail (
      'total=' + (Format-Value $totalValue) +
      ' fixtures=' + $fixtureCount +
      ' scoreExit=' + (Format-Value $score.Invocation.Exit))
  }

  # The malformed value never falls through to a path that "does not need" it.
  Set-OneLever -Name 'FREDO_COMPANION_TEST_DECODE_PATH' -Value 'plain'
  Set-Item -Path 'Env:FREDO_COMPANION_TEST_UBATCH' -Value 'abc' -ErrorAction SilentlyContinue
  $combinedProbe = Invoke-FredoProbe -Fredo $fredo -Label 'malformed-plain-plus-ubatch-abc'
  $combinedCode = [string](Get-Field $combinedProbe.Report 'code')
  $combinedPass = ($null -ne $combinedProbe.Report) -and ($combinedCode -eq 'engineConfigInvalid')
  Write-Case -Id 'malformed-plain-plus-ubatch-abc' -Pass $combinedPass -Detail (
    'decodePath=plain ubatch=abc code=' + (Format-Value $combinedCode) +
    ' probeExit=' + (Format-Value $combinedProbe.Invocation.Exit))

  # NON-VACUITY: the same variable REMOVED entirely must start and report leverSource: [].
  [void](Clear-LeverNamespace)
  $controlProbe = Invoke-FredoProbe -Fredo $fredo -Label 'malformed-control-unset'
  $controlSources = Get-LeverSourceList (Get-EngineConfig $controlProbe.Report)
  $controlSuccess = $false
  if ($null -ne $controlProbe.Report) { $controlSuccess = [bool](Get-Field $controlProbe.Report 'success') }
  $controlPass = ($null -ne $controlProbe.Report) -and $controlSuccess -and ($controlSources.Count -eq 0)
  Write-Case -Id 'control-unset-starts' -Pass $controlPass -Detail (
    'success=' + (Format-Value $controlSuccess) +
    ' leverSource=' + (Format-Value ($controlSources -join ',')) +
    ' probeExit=' + (Format-Value $controlProbe.Invocation.Exit))

  Write-Summary
}

# ---------------------------------------------------------------------------
# -HashRefusal
# ---------------------------------------------------------------------------
if ($HashRefusal) {
  $scratchModels = Join-Path $tmpRoot 'hash-refusal'
  if (Test-Path -LiteralPath $scratchModels) {
    Remove-Item -LiteralPath $scratchModels -Recurse -Force -ErrorAction SilentlyContinue
  }
  New-Item -ItemType Directory -Path $scratchModels -Force | Out-Null
  $scratchSubdir = Join-Path $scratchModels $manifest.Subdir
  New-Item -ItemType Directory -Path $scratchSubdir -Force | Out-Null

  $built = $true
  foreach ($file in @($manifest.Files)) {
    $sourcePath = Join-Path (Join-Path $scoreModelsDir $manifest.Subdir) ($file.Path.Replace('/', '\'))
    $targetPath = Join-Path $scratchSubdir ($file.Path.Replace('/', '\'))
    if (-not (Test-Path -LiteralPath $sourcePath -PathType Leaf)) {
      Refuse ('the pinned model file is absent, so the refusal cannot be built: ' + $sourcePath)
    }
    try {
      if ($file.Id -eq 'mtp') {
        # The drafter is COPIED: it is the file this case tampers with, and a hardlink
        # would corrupt the pinned model itself.
        Copy-FileBytes -Source $sourcePath -Destination $targetPath
        Write-FlippedByte -Path $targetPath
        $sourceLength = (Get-Item -LiteralPath $sourcePath).Length
        $targetLength = (Get-Item -LiteralPath $targetPath).Length
        if ([int64]$sourceLength -ne [int64]$targetLength) {
          throw ('the tampered copy does not preserve the file length (' + $sourceLength + ' vs ' + $targetLength + ')')
        }
      } else {
        New-FileHardlink -Source $sourcePath -Destination $targetPath
      }
    } catch {
      Write-Output ('ERROR could not build the refusal fixture: ' + $_.Exception.Message)
      $built = $false
    }
  }
  if (-not $built) { Refuse 'the hash-refusal fixture could not be built (see ERROR above)' }

  # 1) the measured identity table for BOTH directories (the refusal's own evidence).
  $controlIdentity = Confirm-ModelIdentity -Directory $scoreModelsDir -Manifest $manifest
  $tamperedIdentity = Confirm-ModelIdentity -Directory $scratchModels -Manifest $manifest
  Write-Output 'IDENTITY arm=control'
  Write-IdentityRows -Rows $controlIdentity.Rows
  Write-Output 'IDENTITY arm=tampered'
  Write-IdentityRows -Rows $tamperedIdentity.Rows
  Write-Case -Id 'hash-refusal-identity-table' -Pass ($controlIdentity.Rows.Count -eq @($manifest.Files).Count -and $tamperedIdentity.Rows.Count -eq @($manifest.Files).Count) -Detail (
    'controlFiles=' + $controlIdentity.Rows.Count + ' tamperedFiles=' + $tamperedIdentity.Rows.Count +
    ' tamperedRefusals=' + $tamperedIdentity.Refusals.Count)

  # The tampered arm must be distinguishable ONLY by its hash (length preserved).
  $tamperedRow = $null
  foreach ($row in @($tamperedIdentity.Refusals)) {
    if ($row.Id -eq 'mtp') { $tamperedRow = $row }
  }
  $lengthPreserved = $false
  foreach ($row in @($tamperedIdentity.Rows)) {
    foreach ($controlRow in @($controlIdentity.Rows)) {
      if ($row.Id -eq $controlRow.Id -and [int64]$row.Bytes -eq [int64]$controlRow.Bytes) { $lengthPreserved = $true }
    }
  }
  Write-Case -Id 'hash-refusal-size-only-control' -Pass ($null -ne $tamperedRow -and $lengthPreserved) -Detail (
    'mtpTampered=' + (Format-Value ($null -ne $tamperedRow)) +
    ' sizesIdentical=' + (Format-Value $lengthPreserved))

  # 2) the UNTAMPERED control arm must MEASURE (a refuse-everything script is not a pass).
  $controlReport = Join-Path $tmpRoot 'hash-refusal\control\rung-0-repeat-1.json'
  $controlParent = Split-Path -Parent $controlReport
  if (-not (Test-Path -LiteralPath $controlParent)) { New-Item -ItemType Directory -Path $controlParent -Force | Out-Null }
  $previousModelsDir = $env:FREDO_COMPANION_MODELS_DIR
  $env:FREDO_COMPANION_MODELS_DIR = $scoreModelsDir
  [void](Clear-LeverNamespace)
  $controlRun = Invoke-FredoScore -Fredo $fredo -Label 'hash-refusal-control' -ReportPath $controlReport
  $controlTotal = Get-Field $controlRun.Report 'total'
  $controlStatus = [string](Get-Field $controlRun.Report 'status')
  $controlMeasured = ($null -ne $controlRun.Report) -and ($controlStatus -eq 'scored') -and
                     ($null -ne $controlTotal) -and ([int]$controlTotal -gt 0)
  Write-Case -Id 'hash-refusal-control-measures' -Pass $controlMeasured -Detail (
    'status=' + (Format-Value $controlStatus) +
    ' total=' + (Format-Value $controlTotal) +
    ' failed=' + (Format-Value (Get-Field $controlRun.Report 'failed')) +
    ' scoreExit=' + (Format-Value $controlRun.Invocation.Exit))

  # 3) the tampered arm must be REFUSED BEFORE measuring, with no report written.
  $tamperedReport = Join-Path $tmpRoot 'hash-refusal\tampered\rung-0-repeat-1.json'
  if (Test-Path -LiteralPath $tamperedReport) { Remove-Item -LiteralPath $tamperedReport -Force -ErrorAction SilentlyContinue }
  $tamperedRefused = ($tamperedIdentity.Refusals.Count -gt 0)
  foreach ($row in @($tamperedIdentity.Refusals)) {
    Write-Output ('REFUSED R0-shipped-tampered ' + $row.Path + ' declared=' + $row.Declared + ' measured=' + $row.Measured)
  }
  Write-Case -Id 'hash-refusal-tampered-refused' -Pass $tamperedRefused -Detail (
    'arm=R0-shipped-tampered refusals=' + $tamperedIdentity.Refusals.Count +
    ' refused=' + (Format-Value $tamperedRefused))

  $reportAbsent = -not (Test-Path -LiteralPath $tamperedReport)
  Write-Output ('REPORT ' + $tamperedReport + ' exists=' + (Format-Value (-not $reportAbsent)))
  Write-Case -Id 'hash-refusal-tampered-no-report' -Pass $reportAbsent -Detail (
    'report=' + $tamperedReport +
    ' exists=' + (Format-Value (-not $reportAbsent)) +
    ' spanProduced=false')

  # Restore the caller's models dir.
  if ([string]::IsNullOrWhiteSpace($previousModelsDir)) {
    Remove-Item 'Env:FREDO_COMPANION_MODELS_DIR' -ErrorAction SilentlyContinue
  } else {
    $env:FREDO_COMPANION_MODELS_DIR = $previousModelsDir
  }

  Write-Summary
}

# ---------------------------------------------------------------------------
# -PlainPath
# ---------------------------------------------------------------------------
if ($PlainPath) {
  $baselinePath = Join-Path $Root 'score-baseline.json'
  $fixtureIds = Get-FixtureSet -BaselinePath $baselinePath
  $expectedFixtures = $fixtureIds.Count
  Write-Output ('INFO fixtureSet=' + ($fixtureIds -join ',') + ' count=' + $expectedFixtures)

  $previousModelsDir = $env:FREDO_COMPANION_MODELS_DIR
  $env:FREDO_COMPANION_MODELS_DIR = $scoreModelsDir

  # --- the PLAIN run (policy-selected) -------------------------------------------
  Set-OneLever -Name 'FREDO_COMPANION_TEST_DECODE_PATH' -Value 'plain'
  $plainReport = Join-Path $p1Root 'plain-path\plain.json'
  $plainParent = Split-Path -Parent $plainReport
  if (-not (Test-Path -LiteralPath $plainParent)) { New-Item -ItemType Directory -Path $plainParent -Force | Out-Null }
  $plainRun = Invoke-FredoScore -Fredo $fredo -Label 'plain-path-plain' -ReportPath $plainReport
  $plainStatus = [string](Get-Field $plainRun.Report 'status')
  $plainTotal = Get-Field $plainRun.Report 'total'
  $plainFailed = Get-Field $plainRun.Report 'failed'
  $plainConfig = Get-EngineConfig $plainRun.Report
  $plainDecodePath = Get-ConfigAxis $plainConfig 'effective' 'decodePath'

  $plainShapePass = ($null -ne $plainRun.Report) -and ($plainStatus -eq 'scored') -and
                    ($null -ne $plainTotal) -and ([int]$plainTotal -eq $expectedFixtures) -and
                    ($null -ne $plainFailed) -and ([int]$plainFailed -eq 0)
  Write-Case -Id 'plain-scored' -Pass $plainShapePass -Detail (
    'status=' + (Format-Value $plainStatus) +
    ' total=' + (Format-Value $plainTotal) +
    ' expected=' + $expectedFixtures +
    ' failed=' + (Format-Value $plainFailed) +
    ' scoreExit=' + (Format-Value $plainRun.Invocation.Exit))

  $plainProposed = Get-FixtureDraftSums -Report $plainRun.Report -CounterName 'mtpDraftsProposed'
  $plainAccepted = Get-FixtureDraftSums -Report $plainRun.Report -CounterName 'mtpDraftsAccepted'
  Write-Case -Id 'plain-zero-drafts' -Pass ($null -ne $plainRun.Report -and $plainProposed -eq 0 -and $plainAccepted -eq 0) -Detail (
    'sumMtpDraftsProposed=' + $plainProposed + ' sumMtpDraftsAccepted=' + $plainAccepted)

  $plainCompletion = Get-FixtureSum -Report $plainRun.Report -CounterName 'completionTokens'
  $plainDecodeMicros = Get-FixtureSum -Report $plainRun.Report -CounterName 'decodeMicros'
  $plainRate = 0.0
  if ($plainDecodeMicros -gt 0) { $plainRate = $plainCompletion / ($plainDecodeMicros / 1000000.0) }
  Write-Case -Id 'plain-decode-rate' -Pass ($plainDecodeMicros -gt 0 -and $plainRate -gt 0) -Detail (
    'completionTokens=' + $plainCompletion +
    ' decodeMicros=' + $plainDecodeMicros +
    ' decodeTokPerSec=' + [math]::Round($plainRate, 3))

  $plainPathReported = Test-ScalarEqual $plainDecodePath 'plain'
  Write-Case -Id 'plain-effective-path' -Pass $plainPathReported -Detail (
    'engineConfig.decodePath=' + (Format-Value $plainDecodePath))

  # --- the SPECULATIVE control, same invocation: the zero must be discriminating ----
  # The compiled default is now PLAIN (ST-10 bake), so the speculative arm must be
  # REQUESTED explicitly; clearing the namespace would run the default (plain) and
  # the control would read zero drafts for the wrong reason.
  Set-OneLever -Name 'FREDO_COMPANION_TEST_DECODE_PATH' -Value 'speculative'
  $specReport = Join-Path $p1Root 'plain-path\speculative.json'
  $specRun = Invoke-FredoScore -Fredo $fredo -Label 'plain-path-speculative' -ReportPath $specReport
  $specProposed = Get-FixtureDraftSums -Report $specRun.Report -CounterName 'mtpDraftsProposed'
  $specConfig = Get-EngineConfig $specRun.Report
  $specDecodePath = Get-ConfigAxis $specConfig 'effective' 'decodePath'
  $specPass = ($null -ne $specRun.Report) -and ($specProposed -gt 0) -and (Test-ScalarEqual $specDecodePath 'speculative')
  Write-Case -Id 'plain-control-speculative-drafts' -Pass $specPass -Detail (
    'sumMtpDraftsProposed=' + $specProposed +
    ' engineConfig.decodePath=' + (Format-Value $specDecodePath) +
    ' scoreExit=' + (Format-Value $specRun.Invocation.Exit))

  # --- the speculative-init-fail leg (F-292(a)'s live channel) ---------------------
  # The size precheck passes (same LENGTH copy) and the load fails: the MTP drafter's
  # GGUF magic is zeroed. The typed identity is read from the engine's curated detail
  # because the SCORE report carries no code field and `companion probe` cannot be
  # pointed at a scratch models dir (it ignores FREDO_COMPANION_MODELS_DIR).
  $initFailModels = Join-Path $tmpRoot 'init-fail'
  if (Test-Path -LiteralPath $initFailModels) {
    Remove-Item -LiteralPath $initFailModels -Recurse -Force -ErrorAction SilentlyContinue
  }
  New-Item -ItemType Directory -Path $initFailModels -Force | Out-Null
  $initFailSubdir = Join-Path $initFailModels $manifest.Subdir
  New-Item -ItemType Directory -Path $initFailSubdir -Force | Out-Null
  foreach ($file in @($manifest.Files)) {
    $sourcePath = Join-Path (Join-Path $scoreModelsDir $manifest.Subdir) ($file.Path.Replace('/', '\'))
    $targetPath = Join-Path $initFailSubdir ($file.Path.Replace('/', '\'))
    if (-not (Test-Path -LiteralPath $sourcePath -PathType Leaf)) {
      Refuse ('the pinned model file is absent, so the init-fail fixture cannot be built: ' + $sourcePath)
    }
    if ($file.Id -eq 'mtp') {
      Copy-FileBytes -Source $sourcePath -Destination $targetPath
      # Zero the GGUF magic (the first four bytes) with the file LENGTH preserved.
      $stream = [System.IO.File]::Open($targetPath, [System.IO.FileMode]::Open, [System.IO.FileAccess]::ReadWrite, [System.IO.FileShare]::None)
      try {
        $before = $stream.Length
        $stream.Position = 0
        $stream.WriteByte([byte]0)
        $stream.WriteByte([byte]0)
        $stream.WriteByte([byte]0)
        $stream.WriteByte([byte]0)
        $stream.Flush()
        if ($stream.Length -ne $before) { throw 'zeroing the GGUF magic changed the file length' }
      } finally {
        $stream.Dispose()
      }
    } else {
      New-FileHardlink -Source $sourcePath -Destination $targetPath
    }
  }

  $env:FREDO_COMPANION_MODELS_DIR = $initFailModels
  # The induction is the SPECULATIVE session proof, so it must be requested: on the
  # baked plain default no session is constructed (by design) and the leg would
  # measure nothing.
  Set-OneLever -Name 'FREDO_COMPANION_TEST_DECODE_PATH' -Value 'speculative'
  $initFailReport = Join-Path $p1Root 'plain-path\speculative-init-fail.json'
  $initFailRun = Invoke-FredoScore -Fredo $fredo -Label 'plain-path-speculative-init-fail' -ReportPath $initFailReport
  $initFailTotal = Get-Field $initFailRun.Report 'total'
  $initFailFixtures = @(Get-Field $initFailRun.Report 'fixtures').Count
  $initFailDetail = [string](Get-Field $initFailRun.Report 'detail')
  $initFailPrefix = $initFailDetail.StartsWith('the companion engine did not start:')
  $draftSignature = ($initFailDetail -match '(?i)(draft|mtp|speculative)')
  $initFailExit = $initFailRun.Invocation.Exit
  $initFailPass = ($null -ne $initFailRun.Report) -and ($null -ne $initFailTotal) -and ([int]$initFailTotal -eq 0) -and
                  ($initFailFixtures -eq 0) -and $initFailPrefix -and $draftSignature -and
                  ($null -ne $initFailExit) -and ([int]$initFailExit -ne 0)
  Write-Output ('INFO typedCodeChannel=curated-detail (the score report carries no code field; ' +
    'companion probe ignores FREDO_COMPANION_MODELS_DIR so it cannot read a scratch models dir)')
  Write-Output ('DETAIL speculative-init-fail=' + (Format-Value $initFailDetail))
  Write-Case -Id 'speculative-init-fail' -Pass $initFailPass -Detail (
    'total=' + (Format-Value $initFailTotal) +
    ' fixtures=' + $initFailFixtures +
    ' detailNamesDraftSubsystem=' + (Format-Value $draftSignature) +
    ' scoreExit=' + (Format-Value $initFailExit))

  if ([string]::IsNullOrWhiteSpace($previousModelsDir)) {
    Remove-Item 'Env:FREDO_COMPANION_MODELS_DIR' -ErrorAction SilentlyContinue
  } else {
    $env:FREDO_COMPANION_MODELS_DIR = $previousModelsDir
  }

  Write-Summary
}

Refuse 'no mode was selected'
