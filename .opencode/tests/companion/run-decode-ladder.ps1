#!/usr/bin/env pwsh
<#
.SYNOPSIS
  Spec #3281 ST-7 - the committed decode ladder sweep (R0..R4, N repeats, hash-before-measure).

.DESCRIPTION
  Runs the CUMULATIVE ladder through the no-rebuild lever and writes the RAW reports the
  reducer consumes:

    R0-shipped        no lever set (speculative depth 2, mmap on, ubatch 2048, all layers)
    R1-plain          + decodePath = plain
    R2-mmap-off       + mmap = off
    R3-ubatch-512     + ubatch = 512
    R4-reduced-layers + gpuLayers = max(1, floor(modelLayers / 2))   [derived LIVE]

  So rung k = rung k-1 plus EXACTLY ONE lever, which is what makes "measured against the
  previous rung" literal (R-4.1).

  PRE-BAKE DEFAULTS - THE FROZEN RECORD'S MEANING (Spec #3281 ST-10, added after the bake):
  the recorded ladder was taken against the PRE-BAKE compiled defaults (no lever set meant
  speculative depth 2, mmap on). Post-bake the compiled default is plain + mmap off, so
  `R1-plain`'s `_DECODE_PATH=plain` is now a no-op and `R0-shipped` no longer names today's
  defaults. The record is FROZEN and this sweep is NOT re-run this round: in
  `engine-baseline.json`, `R0-shipped` keeps its PRE-BAKE meaning, and every rung's meaning
  is the one recorded with it. A future re-bake that re-runs the ladder must re-cut R0/R1's
  levers (R0 would have to REQUEST `_DECODE_PATH=speculative` + `_MMAP=on` to reproduce the
  pre-bake baseline). No behaviour, rung table, lever, or recorded value changes here.

  WHAT IT WRITES (all under `.opencode/tests/companion/engine-baseline/`, nothing else):
    <rung>/repeat-<n>.json              the verbatim `fredo companion score --report` output
    identity/<rung>-repeat-<n>.json     the measured model identity (path + bytes + sha256)
    ../measured-at.json                 commit, rung order, host, repeat count, fixture ids

  Its child-process transcripts go to `.opencode/tmp/3281/ladder/` (the plan's sanctioned
  scratch, needed because a detached child must be given EXPLICIT stdio files). Scratch is
  never evidence (G-415): the record and the raw reports above are.

  THE HASH GATE RUNS BEFORE ANY MEASUREMENT (R-3.1 / AC-3): the three pinned GGUFs are hashed
  and compared against the declaration in `infrastructure/companion/models.rs`; a mismatch
  REFUSES the rung by name (path + declared + measured) and no report is written for it. The
  engine does NOT re-hash at start (`paths::resolve_for_app` is SIZE-based), so this harness
  step is the only place AC-3's "refused rather than measured" exists.

  THE FIXTURE SET IS DERIVED, NEVER TYPED: the expected ids come from
  `score-baseline.json`, so today's seven and a reduced scratch baseline both work.

  THE APPLIED GATE REFUSES A DISHONEST RUN: every rung declares its levers, and each run's
  own `engineConfig` must report `applied: true` for every declared axis with `effective`
  equal to the declared value. `leverSource` must be exactly the declared variable set, so a
  run that silently measured a different configuration cannot become a rung.

  HONEST LIMITS (stated, not hidden):
    * A RELEASE `fredo.exe` is a windows-subsystem binary: Windows PowerShell 5.1 does not
      wait for such a child and leaves `$LASTEXITCODE` null. Every invocation therefore goes
      through the committed handle-whitelist spawn helper
      (`.opencode/scripts/detach-process.psm1`, G-450) with EXPLICIT stdio files.
    * `fredo companion probe` (the host reading) resolves `<home>/fredo-models` and IGNORES
      `FREDO_COMPANION_MODELS_DIR`; when the score-side models dir differs it is PRINTED.
    * The store endpoint is EXPLICIT-ONLY (`--pg-port` or `--manifest`). Without one the run
      prints "persistence skipped" and produces NO `companion.score` spans - so QA-33 has no
      receipt. That is printed loudly, never hidden.
    * This script only RECORDS raw runs. It computes no rate and decides nothing: every
      published number and the winner are the reducer's (`reduce-engine-baseline.ps1`).

  ASCII-ONLY source (G-315).

.PARAMETER FredoPath
  Override the `fredo` executable (default: resolved from PATH).

.PARAMETER ModelsDir
  Override the models dir (default: FREDO_COMPANION_MODELS_DIR when non-blank, else
  <home>/fredo-models). The resolved value is EXPORTED for every child run and printed.

.PARAMETER Root
  The committed test root that holds `score-baseline.json` and receives `engine-baseline/`
  (default: this script's directory).

.PARAMETER Repeats
  Repeats per rung (default 3, the plan's repeat count; 1..9).

.PARAMETER Rungs
  Optional comma-separated subset of rung ids to re-run (default: all five, in order). A
  subset keeps the CUMULATIVE semantics: running only `R3-ubatch-512` sets R1+R2+R3's levers.

.PARAMETER PgPort
  The embedded-PostgreSQL port passed to `fredo companion score --pg-port` (the store seam).

.PARAMETER Manifest
  The environment process-manifest path passed as `--manifest` (the store seam's other leg).

.PARAMETER TimeoutSecs
  Per-run bound on a `fredo companion score` child, seconds (default 3600).

.EXAMPLE
  powershell -File .opencode/tests/companion/run-decode-ladder.ps1 -PgPort 5433
#>
param(
  [string]$FredoPath = '',
  [string]$ModelsDir = '',
  [string]$Root = '',
  [int]$Repeats = 3,
  [string]$Rungs = '',
  [int]$PgPort = 0,
  [string]$Manifest = '',
  [int]$TimeoutSecs = 3600
)

$ErrorActionPreference = 'Continue'

$scriptDir = $PSScriptRoot
if ([string]::IsNullOrWhiteSpace($Root)) { $Root = $scriptDir }
$repoRoot = (Resolve-Path (Join-Path $scriptDir '..\..\..')).Path
$baselineRoot = Join-Path $Root 'engine-baseline'
$tmpRoot = Join-Path $repoRoot '.opencode\tmp\3281'

# The cumulative ladder, in the order it is measured. `Levers` is the rung's FULL lever set
# (rung k = rung k-1 plus one), which is why R3 declares R1's and R2's values too.
$rungOrder = @('R0-shipped', 'R1-plain', 'R2-mmap-off', 'R3-ubatch-512', 'R4-reduced-layers')

function Write-Info {
  param([string]$Text)
  Write-Output ('INFO ' + $Text)
}

function Refuse {
  param([string]$Message)
  Write-Output ('REFUSED: ' + $Message)
  exit 2
}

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

function Write-JsonFile {
  param($Record, [string]$Path)
  $json = ConvertTo-Json -InputObject $Record -Depth 12
  $json = $json -replace "`r`n", "`n"
  if (-not $json.EndsWith("`n")) { $json = $json + "`n" }
  $parent = Split-Path -Parent $Path
  if (-not (Test-Path -LiteralPath $parent)) { New-Item -ItemType Directory -Path $parent -Force | Out-Null }
  [System.IO.File]::WriteAllText($Path, $json, (New-Object System.Text.UTF8Encoding($false)))
}

function Resolve-Exe {
  param([string]$Name, [string]$Override)
  if (-not [string]::IsNullOrWhiteSpace($Override)) {
    if (-not (Test-Path -LiteralPath $Override -PathType Leaf)) {
      Refuse ('the supplied path does not exist: ' + $Override)
    }
    return (Resolve-Path -LiteralPath $Override).Path
  }
  $command = Get-Command $Name -ErrorAction SilentlyContinue
  if ($null -eq $command) { Refuse ('the `' + $Name + '` executable was not found on PATH') }
  return $command.Source
}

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
    [int]$BoundSeconds = 3600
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

function ConvertFrom-JsonText {
  param([string]$Text)
  if ([string]::IsNullOrWhiteSpace($Text)) { return $null }
  $parsed = $null
  try { $parsed = $Text.Trim() | ConvertFrom-Json } catch { $parsed = $null }
  if ($null -ne $parsed) { return $parsed }
  foreach ($line in ($Text -split "`r?`n")) {
    if ($line.Trim().StartsWith('{')) {
      try { $parsed = $line.Trim() | ConvertFrom-Json } catch { $parsed = $null }
      if ($null -ne $parsed) { return $parsed }
    }
  }
  return $null
}

function Clear-LeverNamespace {
  $cleared = @()
  foreach ($name in @(
    'FREDO_COMPANION_TEST_DECODE_PATH',
    'FREDO_COMPANION_TEST_DRAFT_DEPTH',
    'FREDO_COMPANION_TEST_MMAP',
    'FREDO_COMPANION_TEST_UBATCH',
    'FREDO_COMPANION_TEST_GPU_LAYERS')) {
    if ($null -ne [System.Environment]::GetEnvironmentVariable($name)) {
      Remove-Item ('Env:' + $name) -ErrorAction SilentlyContinue
      $cleared += $name
    }
  }
  foreach ($entry in @(Get-ChildItem Env:)) {
    if ($entry.Name -like 'FREDO_COMPANION_TEST_*') {
      Remove-Item ('Env:' + $entry.Name) -ErrorAction SilentlyContinue
      if ($cleared -notcontains $entry.Name) { $cleared += $entry.Name }
    }
  }
  return $cleared
}

function Set-LeverSet {
  param($Levers)
  [void](Clear-LeverNamespace)
  foreach ($name in @($Levers.Keys)) {
    # SetEnvironmentVariable, never `$env:X = ''`: Windows PowerShell 5.1 REMOVES a variable
    # assigned an empty string, and "present but blank" must stay distinguishable from unset.
    [System.Environment]::SetEnvironmentVariable([string]$name, [string]$Levers[$name], 'Process')
  }
}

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
  $files = @()
  $idMatches = [regex]::Matches($block, 'id:\s*"([^"]+)"')
  for ($index = 0; $index -lt $idMatches.Count; $index++) {
    $start = $idMatches[$index].Index
    if ($index + 1 -lt $idMatches.Count) { $end = $idMatches[$index + 1].Index } else { $end = $block.Length }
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

function Get-FixtureIds {
  param([string]$BaselinePath)
  if (-not (Test-Path -LiteralPath $BaselinePath -PathType Leaf)) {
    Refuse ('the committed fixture baseline is missing: ' + $BaselinePath)
  }
  $parsed = ConvertFrom-JsonText (Read-SharedText -Path $BaselinePath)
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

function Write-IdentityRecord {
  <#
    Has the three pinned GGUFs ONCE (a rung is one cluster of repeats over the SAME bytes)
    and record the reading into `identity/<rung>-repeat-<n>.json` for EVERY repeat, so the
    reducer's per-repeat identity-agreement rule has its input. A hash that differs from the
    declaration REFUSES by name BEFORE anything is measured.
  #>
  param(
    [string]$Rung,
    [int]$RepeatCount,
    $Manifest,
    [string]$Directory
  )
  $files = @()
  $refused = @()
  foreach ($file in @($Manifest.Files)) {
    $path = Join-Path (Join-Path $Directory $Manifest.Subdir) ($file.Path.Replace('/', '\'))
    if (-not (Test-Path -LiteralPath $path -PathType Leaf)) {
      $refused += ('REFUSED ' + $Rung + ' ' + $path + ' declared=' + $file.Sha256 + ' measured=absent')
      continue
    }
    $bytes = (Get-Item -LiteralPath $path).Length
    $measured = (Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($measured -ne $file.Sha256) {
      $refused += ('REFUSED ' + $Rung + ' ' + $path + ' declared=' + $file.Sha256 + ' measured=' + $measured)
    }
    $files += [ordered]@{
      id     = [string]$file.Id
      path   = $path
      bytes  = [int64]$bytes
      sha256 = $measured
      declaredSha256 = [string]$file.Sha256
      matchesDeclaration = ($measured -eq $file.Sha256)
    }
  }
  foreach ($line in $refused) { Write-Output $line }
  if ($refused.Count -gt 0) {
    Refuse ('the model identity does not match the declaration for rung ' + $Rung +
      ' (' + $refused.Count + ' file(s)); nothing was measured for it')
  }
  for ($repeat = 1; $repeat -le $RepeatCount; $repeat++) {
    $record = [ordered]@{
      rung            = $Rung
      repeat          = $repeat
      hashScope       = 'rung-start'
      subdir          = [string]$Manifest.Subdir
      revision        = [string]$Manifest.Revision
      modelsDir       = $Directory
      files           = $files
    }
    Write-JsonFile -Record $record -Path (Join-Path (Join-Path $baselineRoot 'identity') ($Rung + '-repeat-' + $repeat + '.json'))
  }
  foreach ($file in $files) {
    Write-Output ('IDENTITY ' + $Rung + ' file=' + $file.id + ' size=' + $file.bytes + ' sha256=' + $file.sha256)
  }
  return
}

# ---------------------------------------------------------------------------
# Preconditions
# ---------------------------------------------------------------------------
if ($Repeats -lt 1 -or $Repeats -gt 9) { Refuse ('-Repeats must be 1..9 (got ' + $Repeats + ')') }
if ($PgPort -ne 0 -and -not [string]::IsNullOrWhiteSpace($Manifest)) {
  Refuse '-PgPort and -Manifest are mutually exclusive (the score CLI declares them conflicting)'
}
if ($PgPort -ne 0 -and ($PgPort -lt 1 -or $PgPort -gt 65535)) { Refuse ('-PgPort out of range: ' + $PgPort) }

$fredo = Resolve-Exe -Name 'fredo' -Override $FredoPath
$git = Resolve-Exe -Name 'git' -Override ''

if (-not (Test-Path -LiteralPath $tmpRoot)) { New-Item -ItemType Directory -Path $tmpRoot -Force | Out-Null }
$ladderLogs = Join-Path $tmpRoot 'ladder'
if (-not (Test-Path -LiteralPath $ladderLogs)) { New-Item -ItemType Directory -Path $ladderLogs -Force | Out-Null }
if (-not (Test-Path -LiteralPath $baselineRoot)) { New-Item -ItemType Directory -Path $baselineRoot -Force | Out-Null }

$manifestPath = Join-Path $repoRoot 'apps\tauri\src-tauri\src\infrastructure\companion\models.rs'
$modelManifest = Read-ModelManifest -ModelsRsPath $manifestPath
if (-not [string]::IsNullOrWhiteSpace($modelManifest.Reason)) { Refuse $modelManifest.Reason }

if ([string]::IsNullOrWhiteSpace($ModelsDir)) {
  $ambient = $env:FREDO_COMPANION_MODELS_DIR
  if (-not [string]::IsNullOrWhiteSpace($ambient)) { $ModelsDir = $ambient } else { $ModelsDir = (Join-Path $env:USERPROFILE 'fredo-models') }
}
if ([string]::IsNullOrWhiteSpace($ModelsDir) -or -not (Test-Path -LiteralPath $ModelsDir -PathType Container)) {
  Refuse ('the models dir does not exist: ' + $ModelsDir)
}
$env:FREDO_COMPANION_MODELS_DIR = $ModelsDir

$baselinePath = Join-Path $Root 'score-baseline.json'
$fixtureIds = Get-FixtureIds -BaselinePath $baselinePath
$expectedFixtures = $fixtureIds.Count

Write-Output 'LADDER DECODE-BASELINE'
Write-Output ('INFO fredo=' + $fredo)
Write-Output ('INFO modelsDir=' + $ModelsDir)
Write-Output ('INFO manifest=' + $manifestPath + ' subdir=' + $modelManifest.Subdir + ' revision=' + $modelManifest.Revision)
Write-Output ('INFO fixtureSet=' + ($fixtureIds -join ',') + ' count=' + $expectedFixtures)
Write-Output ('INFO repeats=' + $Repeats + ' rungOrder=' + ($rungOrder -join ' > '))
Write-Output ('INFO reportRoot=' + $baselineRoot)
if ($PgPort -ne 0) {
  Write-Output ('INFO storeEndpoint=pg-port:' + $PgPort)
} elseif (-not [string]::IsNullOrWhiteSpace($Manifest)) {
  Write-Output ('INFO storeEndpoint=manifest:' + $Manifest)
} else {
  Write-Output ('WARNING noStoreEndpoint=true - score runs will print "persistence skipped" and produce NO ' +
    'companion.score spans, so the live runtime receipt (QA-33) will have no rows. Pass -PgPort or -Manifest.')
}

$cleared = Clear-LeverNamespace
if ($cleared.Count -eq 0) {
  Write-Output 'INFO cleared=none'
} else {
  foreach ($name in $cleared) { Write-Output ('INFO cleared=' + $name) }
}

$commitResult = Invoke-Captured -FilePath $git -Arguments @('rev-parse', 'HEAD') -StdOutPath (Join-Path $ladderLogs 'git-rev-parse.stdout.log') -StdErrPath (Join-Path $ladderLogs 'git-rev-parse.stderr.log') -BoundSeconds 120
if ($null -eq $commitResult.Exit -or [int]$commitResult.Exit -ne 0) {
  Refuse ('`git rev-parse HEAD` failed (' + (Format-Value $commitResult.Exit) + '): ' + $commitResult.StdErr)
}
$measuredTip = $commitResult.StdOut.Trim()
if ($measuredTip.Length -lt 7 -or $measuredTip.Length -gt 64) {
  Refuse ('`git rev-parse HEAD` returned an unusable commit: ' + (Format-Value $measuredTip))
}

# The HOST reading + the LIVE modelLayers the R4 rung must derive from (never typed).
$hostProbeOut = Join-Path $ladderLogs 'host-probe.stdout.log'
$hostProbe = Invoke-Captured -FilePath $fredo -Arguments @('companion', 'probe') -WorkingDirectory $repoRoot -StdOutPath $hostProbeOut -StdErrPath (Join-Path $ladderLogs 'host-probe.stderr.log') -BoundSeconds $TimeoutSecs
$hostReport = ConvertFrom-JsonText $hostProbe.StdOut
if ($null -eq $hostReport) {
  Refuse ('the host probe produced no JSON (exit ' + (Format-Value $hostProbe.Exit) + '): ' + $hostProbe.StdErr)
}
$hostConfig = Get-Field $hostReport 'engineConfig'
if ($null -eq $hostConfig) {
  Refuse ('the host probe carries no engineConfig - ST-4 must land before the ladder can read effective values')
}
$hostEffective = Get-Field $hostConfig 'effective'
$liveModelLayers = Get-Field $hostEffective 'modelLayers'
if ($null -eq $liveModelLayers -or [double]$liveModelLayers -le 0) {
  Refuse ('the host probe reports no positive modelLayers, so R4''s gpuLayers cannot be derived (never typed)')
}
$r4GpuLayers = [int][math]::Max(1, [math]::Floor([double]$liveModelLayers / 2.0))

$hostBackend = Get-Field $hostReport 'backend'
$hostBackendMode = Get-Field $hostReport 'backendMode'
$hostGpuLayers = Get-Field $hostReport 'gpuLayers'
$hostDeviceName = ''
$hostFreeBytes = $null
$hostTotalBytes = $null
foreach ($device in @(Get-Field $hostReport 'devices')) {
  if ($null -eq $device) { continue }
  if ([string](Get-Field $device 'deviceType') -ne 'cpu') {
    $hostDeviceName = [string](Get-Field $device 'name')
    $hostFreeBytes = [int64](Get-Field $device 'memoryFreeBytes')
    $hostTotalBytes = [int64](Get-Field $device 'memoryTotalBytes')
    break
  }
}
$processor = $null
try { $processor = (Get-CimInstance -ClassName Win32_Processor -ErrorAction Stop | Select-Object -First 1).Name } catch { $processor = $null }
$operatingSystem = [System.Environment]::OSVersion.VersionString

$hostBlock = [ordered]@{
  os                 = [string]$operatingSystem
  cpu                = [string]$processor
  gpu                = [string]$hostDeviceName
  backend            = [string]$hostBackend
  backendMode        = [string]$hostBackendMode
  projectedGpuLayers = $hostGpuLayers
  deviceFreeBytes    = $hostFreeBytes
  deviceTotalBytes   = $hostTotalBytes
  modelLayers        = [int64]$liveModelLayers
  probeModelsDir     = (Join-Path $env:USERPROFILE 'fredo-models')
}
Write-Output ('INFO host gpu=' + (Format-Value $hostDeviceName) + ' backend=' + (Format-Value $hostBackend) +
  ' deviceFreeBytes=' + (Format-Value $hostFreeBytes) + ' modelLayers=' + $liveModelLayers)
Write-Output ('INFO r4GpuLayers=' + $r4GpuLayers + ' derived=floor(' + $liveModelLayers + '/2)')

# ---------------------------------------------------------------------------
# The rung definitions (cumulative - rung k declares rung k-1's levers too)
# ---------------------------------------------------------------------------
$rungLevers = [ordered]@{
  'R0-shipped'        = [ordered]@{}
  'R1-plain'          = [ordered]@{ 'FREDO_COMPANION_TEST_DECODE_PATH' = 'plain' }
  'R2-mmap-off'       = [ordered]@{
    'FREDO_COMPANION_TEST_DECODE_PATH' = 'plain'
    'FREDO_COMPANION_TEST_MMAP'        = 'off'
  }
  'R3-ubatch-512'     = [ordered]@{
    'FREDO_COMPANION_TEST_DECODE_PATH' = 'plain'
    'FREDO_COMPANION_TEST_MMAP'        = 'off'
    'FREDO_COMPANION_TEST_UBATCH'      = '512'
  }
  'R4-reduced-layers' = [ordered]@{
    'FREDO_COMPANION_TEST_DECODE_PATH' = 'plain'
    'FREDO_COMPANION_TEST_MMAP'        = 'off'
    'FREDO_COMPANION_TEST_UBATCH'      = '512'
    'FREDO_COMPANION_TEST_GPU_LAYERS'  = [string]$r4GpuLayers
  }
}
# The DECLARED effective value per (rung, axis): what `engineConfig.effective` must say.
$rungExpectedEffective = [ordered]@{
  'R0-shipped'        = [ordered]@{}
  'R1-plain'          = [ordered]@{ 'decodePath' = 'plain' }
  'R2-mmap-off'       = [ordered]@{ 'decodePath' = 'plain'; 'mmap' = 'off' }
  'R3-ubatch-512'     = [ordered]@{ 'decodePath' = 'plain'; 'mmap' = 'off'; 'ubatch' = '512' }
  'R4-reduced-layers' = [ordered]@{ 'decodePath' = 'plain'; 'mmap' = 'off'; 'ubatch' = '512'; 'gpuLayers' = [string]$r4GpuLayers }
}

$selectedRungs = @()
if ([string]::IsNullOrWhiteSpace($Rungs)) {
  $selectedRungs = @($rungOrder)
} else {
  foreach ($token in @($Rungs -split ',')) {
    $name = $token.Trim()
    if ([string]::IsNullOrWhiteSpace($name)) { continue }
    if ($rungOrder -notcontains $name) {
      Refuse ('unknown rung id "' + $name + '"; the declared ladder is ' + ($rungOrder -join ', '))
    }
    $selectedRungs += $name
  }
  if ($selectedRungs.Count -eq 0) { Refuse '-Rungs carried no rung id' }
}

$measuredAtUtc = (Get-Date).ToUniversalTime().ToString('o')
$runCount = 0

foreach ($rung in $selectedRungs) {
  Write-Output ('RUNG-BEGIN ' + $rung + ' levers=' + ((@($rungLevers[$rung].Keys) | ForEach-Object { $_ + '=' + $rungLevers[$rung][$_] }) -join ','))

  # The hash gate runs BEFORE any measurement for this rung.
  Write-IdentityRecord -Rung $rung -RepeatCount $Repeats -Manifest $modelManifest -Directory $ModelsDir

  for ($repeat = 1; $repeat -le $Repeats; $repeat++) {
    Set-LeverSet -Levers $rungLevers[$rung]
    $reportPath = Join-Path (Join-Path $baselineRoot $rung) ('repeat-' + $repeat + '.json')
    $reportParent = Split-Path -Parent $reportPath
    if (-not (Test-Path -LiteralPath $reportParent)) { New-Item -ItemType Directory -Path $reportParent -Force | Out-Null }

    $arguments = @('companion', 'score', '--report', $reportPath)
    if ($PgPort -ne 0) { $arguments += @('--pg-port', [string]$PgPort) }
    if (-not [string]::IsNullOrWhiteSpace($Manifest)) { $arguments += @('--manifest', $Manifest) }

    $label = $rung + '-repeat-' + $repeat
    $run = Invoke-Captured -FilePath $fredo -Arguments $arguments -WorkingDirectory $repoRoot -StdOutPath (Join-Path $ladderLogs ($label + '.stdout.log')) -StdErrPath (Join-Path $ladderLogs ($label + '.stderr.log')) -BoundSeconds $TimeoutSecs
    if ($run.TimedOut) {
      Refuse ('run ' + $label + ' exceeded ' + $TimeoutSecs + 's and was killed; no report is trusted for it')
    }
    $report = ConvertFrom-JsonText $run.StdOut
    if ($null -eq $report -and (Test-Path -LiteralPath $reportPath -PathType Leaf)) {
      $report = ConvertFrom-JsonText (Read-SharedText -Path $reportPath)
    }
    if ($null -eq $report) {
      Refuse ('run ' + $label + ' produced no parsable report (exit ' + (Format-Value $run.Exit) + '): ' + $run.StdErr)
    }

    $status = [string](Get-Field $report 'status')
    if ($status -ne 'scored') {
      Refuse ('run ' + $label + ' carries status "' + $status + '" (a scored run is the only legitimate ladder shape): ' +
        [string](Get-Field $report 'detail'))
    }
    $total = Get-Field $report 'total'
    $fixtures = @(Get-Field $report 'fixtures')
    if ($null -eq $total -or [int]$total -ne $expectedFixtures -or $fixtures.Count -ne $expectedFixtures) {
      Refuse ('run ' + $label + ' scored ' + (Format-Value $total) + ' fixtures (' + $fixtures.Count +
        ' records) where the committed baseline declares ' + $expectedFixtures +
        ' - the fixture set is DERIVED from score-baseline.json, never re-counted')
    }
    $actualIds = @($fixtures | ForEach-Object { [string](Get-Field $_ 'fixtureId') })
    if (($actualIds -join '|') -ne ($fixtureIds -join '|')) {
      Refuse ('run ' + $label + ' carries fixture ids (' + ($actualIds -join ', ') +
        ') that are not the committed set (' + ($fixtureIds -join ', ') + ')')
    }

    # --- the applied gate: the run's own engineConfig must agree with the rung --------
    $config = Get-Field $report 'engineConfig'
    if ($null -eq $config) {
      Refuse ('run ' + $label + ' carries no engineConfig - the rung cannot be attributed to its levers')
    }
    $effective = Get-Field $config 'effective'
    $appliedSection = Get-Field $config 'applied'
    $sources = @()
    foreach ($value in @(Get-Field $config 'leverSource')) {
      if ($null -eq $value) { continue }
      if (-not [string]::IsNullOrWhiteSpace([string]$value)) { $sources += [string]$value }
    }
    $runModelLayers = Get-Field $effective 'modelLayers'
    if ($null -ne $runModelLayers -and [int64]$runModelLayers -ne [int64]$liveModelLayers) {
      Refuse ('run ' + $label + ' reports modelLayers ' + $runModelLayers + ' where the host probe read ' +
        $liveModelLayers + ' - the model is not the one R4 was derived from')
    }

    $declaredVars = @($rungLevers[$rung].Keys)
    # SET comparison (sorted): the engine's own emission order is not this script's to pin,
    # but the MEMBERSHIP is - a neighbour variable must never appear and none may be missing.
    $reportedSet = (@($sources) | Sort-Object) -join ','
    $declaredSet = (@($declaredVars) | Sort-Object) -join ','
    if ($reportedSet -ne $declaredSet) {
      Refuse ('run ' + $label + ' reports leverSource (' + ($sources -join ', ') +
        ') where the rung declares exactly (' + ($declaredVars -join ', ') + ')')
    }
    foreach ($axis in @($rungExpectedEffective[$rung].Keys)) {
      $expected = $rungExpectedEffective[$rung][$axis]
      $observed = Get-Field $effective $axis
      $appliedFlag = Get-Field $appliedSection $axis
      if (-not (Test-ScalarEqual $observed $expected)) {
        Refuse ('run ' + $label + ' reports effective.' + $axis + ' = ' + (Format-Value $observed) +
          ' where the rung declares ' + $expected)
      }
      if ($null -eq $appliedFlag -or -not [bool]$appliedFlag) {
        Refuse ('run ' + $label + ' reports applied.' + $axis + ' = ' + (Format-Value $appliedFlag) +
          ' where the rung declares the lever as applied')
      }
    }

    # --- the progress line (rates are the REDUCER's; this is operator feedback) --------
    $sumCompletion = 0.0
    $sumDecode = 0.0
    $sumTtft = 0.0
    $sumProposed = 0.0
    $sumAccepted = 0.0
    foreach ($fixture in $fixtures) {
      $sumCompletion += [double](Get-Field $fixture 'completionTokens')
      $sumDecode += [double](Get-Field $fixture 'decodeMicros')
      $sumTtft += [double](Get-Field $fixture 'ttftMicros')
      $sumProposed += [double](Get-Field $fixture 'mtpDraftsProposed')
      $sumAccepted += [double](Get-Field $fixture 'mtpDraftsAccepted')
    }
    $rate = 0.0
    if ($sumDecode -gt 0) { $rate = $sumCompletion / ($sumDecode / 1000000.0) }
    Write-Output ('RUN ' + $rung + ' repeat=' + $repeat +
      ' status=' + $status +
      ' total=' + $total +
      ' failed=' + (Format-Value (Get-Field $report 'failed')) +
      ' decodeTokPerSec=' + [math]::Round($rate, 3) +
      ' sumTtftMicros=' + $sumTtft +
      ' draftsProposed=' + $sumProposed +
      ' draftsAccepted=' + $sumAccepted +
      ' scoreExit=' + (Format-Value $run.Exit) +
      ' report=' + $reportPath)
    $runCount++
  }

  Write-Output ('RUNG-END ' + $rung + ' repeats=' + $Repeats)
}

[void](Clear-LeverNamespace)

# `measured-at.json` is the reducer's provenance input (commit + order + host + repeats).
$measuredAt = [ordered]@{
  measuredTip  = $measuredTip
  measuredAtUtc = $measuredAtUtc
  rungOrder    = @($selectedRungs)
  declaredRungOrder = @($rungOrder)
  repeatCount  = $Repeats
  fixtureIds   = @($fixtureIds)
  modelsDir    = $ModelsDir
  reportRoot   = $baselineRoot
  storeEndpoint = $(if ($PgPort -ne 0) { 'pg-port:' + $PgPort } elseif (-not [string]::IsNullOrWhiteSpace($Manifest)) { 'manifest:' + $Manifest } else { 'none' })
  r4GpuLayers  = $r4GpuLayers
  host         = $hostBlock
}
$measuredAtPath = Join-Path $Root 'measured-at.json'
Write-JsonFile -Record $measuredAt -Path $measuredAtPath

Write-Output ('LADDER COMPLETE rungs=' + $selectedRungs.Count + ' repeats=' + $Repeats + ' runs=' + $runCount)
Write-Output ('PROVENANCE ' + $measuredAtPath)
exit 0
