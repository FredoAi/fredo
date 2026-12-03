#!/usr/bin/env pwsh
<#
.SYNOPSIS
  Spec #3281 ST-11 - the no-lever confirmation run of the shipped configuration.

.DESCRIPTION
  The claim AC-6 makes must be a rate measured on the configuration a USER actually runs. So
  this script measures the shipped configuration with NO `FREDO_COMPANION_TEST_*` variable set,
  proves it is the configuration the record selected, and folds the numbers into
  `decision.shippedDefault.confirmationRun` BY RE-RUNNING THE REDUCER (the record stays
  generated - no hand-written number ever enters it).

  WHAT IT DOES
    1. Verifies the whole `FREDO_COMPANION_TEST_*` namespace is ABSENT and PRINTS what it
       checked. Any ambient variable is a REFUSAL naming it, and NOTHING is written (a levered
       run must never be folded into the shipped default - QA-22's control leg).
    2. Reads the committed record's `decision.winner` and that rung's `engineConfig.effective`.
    3. Runs `fredo companion score --report engine-baseline/confirmation/repeat-<n>.json` N
       times, hashing the three pinned GGUFs into
       `engine-baseline/identity/confirmation-repeat-<n>.json`.
    4. Asserts every repeat reports `leverSource: []` and an `engineConfig.effective` IDENTICAL
       (identity, not proximity) to the recorded winner's configuration.
    5. Re-runs `reduce-engine-baseline.ps1` as a CHILD PROCESS (an in-process `exit` would
       terminate this script too), forwarding `-RuleCommit` when it is supplied, and prints its
       `WINNER:` line.
    6. Prints TTFT and decode tok/s with the observed spread against `R0-shipped`.

  HONEST LIMITS (stated, not hidden):
    * A RELEASE `fredo.exe` is a windows-subsystem binary and Windows PowerShell 5.1 does not
      wait for such a child; every invocation therefore goes through the committed
      handle-whitelist spawn helper (`.opencode/scripts/detach-process.psm1`, G-450) with
      EXPLICIT stdio files.
    * The store endpoint is EXPLICIT-ONLY (`--pg-port` / `--manifest`): without one the run
      prints "persistence skipped" and produces NO `companion.score` spans.
    * The reducer decides the winner. This script only proves the confirmation run is
      lever-free and folds it in; it never computes a published rate.

  ASCII-ONLY source (G-315).

.PARAMETER FredoPath
  Override the `fredo` executable (default: resolved from PATH).

.PARAMETER ModelsDir
  Override the models dir (default: FREDO_COMPANION_MODELS_DIR when non-blank, else
  <home>/fredo-models).

.PARAMETER Root
  The committed test root that holds `score-baseline.json`, `measured-at.json` and
  `engine-baseline.json` (default: this script's directory).

.PARAMETER Repeats
  Repeats of the confirmation run (default 3, 1..9).

.PARAMETER PgPort
  The embedded-PostgreSQL port passed to `fredo companion score --pg-port`.

.PARAMETER Manifest
  The environment process-manifest path passed as `--manifest`.

.PARAMETER TimeoutSecs
  Per-run bound on a `fredo companion score` child, seconds (default 3600).

.PARAMETER RuleCommit
  The 40-character lowercase hex sha of the commit that introduced CG-1 (Spec #3282), forwarded to
  the reducer re-run in step 5. `reduce-engine-baseline.ps1` REFUSES to evaluate the CUDA gate
  without it, so the fold cannot complete unless this script is given the value; it is never
  defaulted here and a missing value is reported by the reducer's own `REFUSED:` line, not by this
  script.

.EXAMPLE
  powershell -File .opencode/tests/companion/confirm-shipped-config.ps1 -PgPort 5433 -RuleCommit <40-hex sha>

.EXAMPLE
  # The control leg: an ambient lever must be REFUSED and write nothing.
  powershell -Command "$env:FREDO_COMPANION_TEST_UBATCH='1024'; powershell -File .opencode/tests/companion/confirm-shipped-config.ps1 -RuleCommit <40-hex sha>"
#>
param(
  [string]$FredoPath = '',
  [string]$ModelsDir = '',
  [string]$Root = '',
  [int]$Repeats = 3,
  [int]$PgPort = 0,
  [string]$Manifest = '',
  [int]$TimeoutSecs = 3600,
  [string]$RuleCommit = ''
)

$ErrorActionPreference = 'Continue'

$scriptDir = $PSScriptRoot
if ([string]::IsNullOrWhiteSpace($Root)) { $Root = $scriptDir }
$repoRoot = (Resolve-Path (Join-Path $scriptDir '..\..\..')).Path
$baselineRoot = Join-Path $Root 'engine-baseline'
$identityRoot = Join-Path $baselineRoot 'identity'
$confirmationDir = Join-Path $baselineRoot 'confirmation'
$recordPath = Join-Path $Root 'engine-baseline.json'

$leverNames = @(
  'FREDO_COMPANION_TEST_DECODE_PATH',
  'FREDO_COMPANION_TEST_DRAFT_DEPTH',
  'FREDO_COMPANION_TEST_MMAP',
  'FREDO_COMPANION_TEST_UBATCH',
  'FREDO_COMPANION_TEST_GPU_LAYERS'
)
$configAxes = @('decodePath', 'draftDepth', 'mmap', 'ubatch', 'gpuLayers', 'modelLayers')

function Emit {
  param([string]$Line)
  [Console]::Out.WriteLine($Line)
}

function Refuse {
  param([string]$Message)
  Emit ('REFUSED: ' + $Message)
  exit 2
}

function Round3 {
  param($Value)
  if ($null -eq $Value) { return $null }
  return [math]::Round([double]$Value, 3)
}

function Get-Field {
  param($Record, [string]$Name)
  if ($null -eq $Record) { return $null }
  $property = $Record.PSObject.Properties[$Name]
  if ($null -eq $property) { return $null }
  return $property.Value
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

function Read-JsonFile {
  param([string]$Path, [string]$What)
  if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) { Refuse ('missing ' + $What + ': ' + $Path) }
  $raw = Read-SharedText -Path $Path
  if ([string]::IsNullOrWhiteSpace($raw)) { Refuse ('empty ' + $What + ': ' + $Path) }
  $parsed = $null
  try { $parsed = $raw.Trim() | ConvertFrom-Json } catch { $parsed = $null }
  if ($null -eq $parsed) { Refuse ('unparsable ' + $What + ': ' + $Path) }
  return $parsed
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
      Refuse ('the supplied -FredoPath does not exist: ' + $Override)
    }
    return (Resolve-Path -LiteralPath $Override).Path
  }
  $command = Get-Command $Name -ErrorAction SilentlyContinue
  if ($null -eq $command) { Refuse ('the `' + $Name + '` executable was not found on PATH (pass -FredoPath <exe>)') }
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
  return $parsed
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

# ---------------------------------------------------------------------------
# The confirmation's OWN provenance (Spec #3281 round 3, ST-302 / 2a).
#
# The round-1 record stamp describes the LADDER run; it must never be inherited by
# the confirmation block, which was measured at a different commit at a different
# time by a different binary. So the run writes its own attribution, produced BY
# the run (G-511): the commit it is on, the moment it started, and the sha256 of
# the executable that produced the rate. A measurement is attributed to a commit it
# ran, never to a commit it nearly ran - hence the fail-closed cleanliness check.
# ---------------------------------------------------------------------------
function Write-ConfirmationIdentity {
  param(
    [string]$FredoExe,
    [string]$ModelsPath,
    [int]$RepeatCount,
    [string]$LogDir
  )
  $identityDir = Join-Path $confirmationDir 'identity'
  if (-not (Test-Path -LiteralPath $identityDir)) {
    [void](New-Item -ItemType Directory -Path $identityDir -Force)
  }
  if (-not (Test-Path -LiteralPath $LogDir)) {
    [void](New-Item -ItemType Directory -Path $LogDir -Force)
  }

  $git = Resolve-Exe -Name 'git'
  $commitLog = Join-Path $LogDir 'provenance-commit.stdout.log'
  $commitErr = Join-Path $LogDir 'provenance-commit.stderr.log'
  $commitRun = Invoke-Captured -FilePath $git -Arguments @('-C', $repoRoot, 'rev-parse', 'HEAD') -WorkingDirectory $repoRoot -StdOutPath $commitLog -StdErrPath $commitErr -BoundSeconds 120
  if (-not $commitRun.Launched -or $commitRun.TimedOut) {
    Refuse ('the commit probe could not run (launched=' + $commitRun.Launched + ' timedOut=' + $commitRun.TimedOut +
      '): ' + $commitRun.StdErr.Trim() + '. A commit is never guessed.')
  }
  if ($null -eq $commitRun.Exit -or [int]$commitRun.Exit -ne 0) {
    Refuse ('git rev-parse HEAD failed (exit ' + (Format-Value $commitRun.Exit) + '): ' + $commitRun.StdErr.Trim() +
      '. A commit is never guessed.')
  }
  $testedCommit = $commitRun.StdOut.Trim()
  if ($testedCommit -notmatch '^[0-9a-f]{40}$') {
    Refuse ('git rev-parse HEAD returned a value that is not a full 40-hex commit: "' + $testedCommit + '". A commit is never guessed.')
  }

  $statusLog = Join-Path $LogDir 'provenance-status.stdout.log'
  $statusErr = Join-Path $LogDir 'provenance-status.stderr.log'
  $statusRun = Invoke-Captured -FilePath $git -Arguments @('-C', $repoRoot, 'status', '--porcelain') -WorkingDirectory $repoRoot -StdOutPath $statusLog -StdErrPath $statusErr -BoundSeconds 120
  if (-not $statusRun.Launched -or $statusRun.TimedOut -or $null -eq $statusRun.Exit -or [int]$statusRun.Exit -ne 0) {
    Refuse ('git status --porcelain could not be read (exit ' + (Format-Value $statusRun.Exit) + '): ' +
      $statusRun.StdErr.Trim() + '. The tree state is part of the attribution.')
  }
  # The run's OWN outputs legitimately dirty the tree on a re-run; everything else
  # must be clean or the rate would be attributed to a commit it did not run.
  $dirtyExclusions = @('engine-baseline.json', 'engine-baseline/confirmation/', 'engine-baseline/identity/confirmation-')
  $dirty = @()
  foreach ($line in ($statusRun.StdOut -split "`r?`n")) {
    $trimmed = $line.Trim()
    if ($trimmed.Length -lt 4) { continue }
    $path = $trimmed.Substring(3).Trim().Trim('"')
    if ($path -match ' -> ') {
      $path = ($path -split ' -> ')[-1].Trim().Trim('"')
    }
    $path = $path.Replace('\', '/')
    $excluded = $false
    foreach ($exclusion in $dirtyExclusions) {
      if ($path -eq $exclusion -or $path.StartsWith($exclusion)) { $excluded = $true; break }
    }
    if (-not $excluded) { $dirty += $trimmed }
  }
  if ($dirty.Count -gt 0) {
    Refuse ('the working tree is dirty outside the declared run outputs (' + ($dirty -join '; ') +
      '); a measurement is attributed to a commit it ran, never to a commit it nearly ran. Nothing was measured.')
  }

  $measuredAtUtc = (Get-Date).ToUniversalTime().ToString('o')
  $binaryBytes = (Get-Item -LiteralPath $FredoExe).Length
  $binarySha = (Get-FileHash -LiteralPath $FredoExe -Algorithm SHA256).Hash.ToLowerInvariant()
  $record = [ordered]@{
    source            = 'confirm-shipped-config.ps1'
    testedCommit      = $testedCommit
    measuredAtUtc     = $measuredAtUtc
    workingTreeClean  = ($dirty.Count -eq 0)
    binary            = [ordered]@{
      path   = $FredoExe
      bytes  = [int64]$binaryBytes
      sha256 = $binarySha
    }
    repeatCount       = $RepeatCount
    modelsDir         = $ModelsPath
    leverNamespace    = 'absent'
    commitProbe       = 'git rev-parse HEAD'
    dirtyExclusions   = $dirtyExclusions
  }
  $identityPath = Join-Path $identityDir 'binary.json'
  Write-JsonFile -Record $record -Path $identityPath
  Emit ('CONFIRMATION-PROVENANCE commit=' + $testedCommit + ' at=' + $measuredAtUtc +
    ' binarySha256=' + $binarySha + ' clean=True')
  return $record
}

# ---------------------------------------------------------------------------
# 1. THE NAMESPACE CHECK RUNS FIRST, BEFORE ANYTHING IS CREATED OR WRITTEN.
# ---------------------------------------------------------------------------
Emit 'CONFIRMATION no-lever run'
$ambient = @()
foreach ($name in $leverNames) {
  if ($null -ne [System.Environment]::GetEnvironmentVariable($name)) {
    $ambient += ($name + '=' + [System.Environment]::GetEnvironmentVariable($name))
  }
}
foreach ($entry in @(Get-ChildItem Env:)) {
  if ($entry.Name -like 'FREDO_COMPANION_TEST_*') {
    if (-not ($ambient | Where-Object { $_ -like ($entry.Name + '=*') })) {
      $ambient += ($entry.Name + '=' + $entry.Value)
    }
  }
}
foreach ($name in $leverNames) {
  Emit ('NAMESPACE-CHECK ' + $name + ' state=' + $(if ($null -eq [System.Environment]::GetEnvironmentVariable($name)) { 'unset' } else { 'SET' }))
}
if ($ambient.Count -gt 0) {
  Refuse ('an ambient FREDO_COMPANION_TEST_* variable is set (' + ($ambient -join ', ') +
    '). A levered run can never be folded into shippedDefault, so NOTHING was measured and NOTHING was written. ' +
    'Remove the variable and run again.')
}
Emit 'NAMESPACE-CLEAR variables=5 (the documented lever namespace) others=none'

if ($Repeats -lt 1 -or $Repeats -gt 9) { Refuse ('-Repeats must be 1..9 (got ' + $Repeats + ')') }
if ($PgPort -ne 0 -and -not [string]::IsNullOrWhiteSpace($Manifest)) {
  Refuse '-PgPort and -Manifest are mutually exclusive (the score CLI declares them conflicting)'
}

# ---------------------------------------------------------------------------
# 2. The recorded winner (this script proves the shipped run matches it)
# ---------------------------------------------------------------------------
if (-not (Test-Path -LiteralPath $recordPath -PathType Leaf)) {
  Refuse ('the committed record is missing, so there is no winner to confirm against: ' + $recordPath +
    ' (run the ladder, then the reducer)')
}
$record = Read-JsonFile -Path $recordPath -What 'committed engine-baseline record'
$decision = Get-Field $record 'decision'
$winner = [string](Get-Field $decision 'winner')
if ([string]::IsNullOrWhiteSpace($winner)) { Refuse ('the record carries no decision.winner: ' + $recordPath) }
$winnerReading = $null
foreach ($rung in @(Get-Field (Get-Field $record 'ladder') 'rungs')) {
  if ([string](Get-Field $rung 'id') -eq $winner) { $winnerReading = $rung }
}
if ($null -eq $winnerReading) { Refuse ('the record names winner "' + $winner + '" but carries no such rung') }
$winnerConfig = Get-Field $winnerReading 'engineConfig'
$winnerEffective = Get-Field $winnerConfig 'effective'
if ($null -eq $winnerEffective) { Refuse ('the winner rung ' + $winner + ' carries no engineConfig.effective') }
Emit ('WINNER-UNDER-CONFIRMATION ' + $winner)
$winnerSummary = @()
foreach ($axis in $configAxes) {
  $winnerSummary += ($axis + '=' + (Format-Value (Get-Field $winnerEffective $axis)))
}
Emit ('WINNER-EFFECTIVE ' + ($winnerSummary -join ' '))

$fredo = Resolve-Exe -Name 'fredo' -Override $FredoPath
if ([string]::IsNullOrWhiteSpace($ModelsDir)) {
  $modelsAmbient = $env:FREDO_COMPANION_MODELS_DIR
  if (-not [string]::IsNullOrWhiteSpace($modelsAmbient)) { $ModelsDir = $modelsAmbient } else { $ModelsDir = (Join-Path $env:USERPROFILE 'fredo-models') }
}
if (-not (Test-Path -LiteralPath $ModelsDir -PathType Container)) { Refuse ('the models dir does not exist: ' + $ModelsDir) }
$env:FREDO_COMPANION_MODELS_DIR = $ModelsDir

$manifestPath = Join-Path $repoRoot 'apps\tauri\src-tauri\src\infrastructure\companion\models.rs'
$modelManifest = Read-ModelManifest -ModelsRsPath $manifestPath
if (-not [string]::IsNullOrWhiteSpace($modelManifest.Reason)) { Refuse $modelManifest.Reason }

$baselinePath = Join-Path $Root 'score-baseline.json'
$baselineRecord = Read-JsonFile -Path $baselinePath -What 'fixture baseline'
$fixtureCount = @(Get-Field $baselineRecord 'fixtures').Count
if ($fixtureCount -eq 0) { Refuse ('the fixture baseline carries no fixtures: ' + $baselinePath) }

Emit ('INFO fredo=' + $fredo)
Emit ('INFO modelsDir=' + $ModelsDir)
Emit ('INFO fixtureCount=' + $fixtureCount + ' repeats=' + $Repeats)
if ($PgPort -ne 0) {
  Emit ('INFO storeEndpoint=pg-port:' + $PgPort)
} elseif (-not [string]::IsNullOrWhiteSpace($Manifest)) {
  Emit ('INFO storeEndpoint=manifest:' + $Manifest)
} else {
  Emit ('WARNING noStoreEndpoint=true - score runs will print "persistence skipped" and produce NO ' +
    'companion.score spans. Pass -PgPort or -Manifest for the live runtime receipt.')
}

# ---------------------------------------------------------------------------
# 3. The measured model identity for THIS run (the reducer checks it too)
# ---------------------------------------------------------------------------
[void](New-Item -ItemType Directory -Path $confirmationDir -Force -ErrorAction SilentlyContinue)
[void](New-Item -ItemType Directory -Path $identityRoot -Force -ErrorAction SilentlyContinue)
$identityFiles = @()
foreach ($file in @($modelManifest.Files)) {
  $path = Join-Path (Join-Path $ModelsDir $modelManifest.Subdir) ($file.Path.Replace('/', '\'))
  if (-not (Test-Path -LiteralPath $path -PathType Leaf)) { Refuse ('the pinned model file is absent: ' + $path) }
  $bytes = (Get-Item -LiteralPath $path).Length
  $measured = (Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash.ToLowerInvariant()
  if ($measured -ne $file.Sha256) {
    Emit ('REFUSED confirmation ' + $path + ' declared=' + $file.Sha256 + ' measured=' + $measured)
    Refuse ('the model identity does not match the declaration; nothing was measured')
  }
  $identityFiles += [ordered]@{
    id                 = [string]$file.Id
    path               = $path
    bytes              = [int64]$bytes
    sha256             = $measured
    declaredSha256     = [string]$file.Sha256
    matchesDeclaration = $true
  }
  Emit ('IDENTITY confirmation file=' + $file.Id + ' size=' + $bytes + ' sha256=' + $measured)
}
for ($repeat = 1; $repeat -le $Repeats; $repeat++) {
  Write-JsonFile -Record ([ordered]@{
    arm       = 'confirmation'
    repeat    = $repeat
    hashScope = 'confirmation-start'
    subdir    = [string]$modelManifest.Subdir
    revision  = [string]$modelManifest.Revision
    modelsDir = $ModelsDir
    files     = $identityFiles
  }) -Path (Join-Path $identityRoot ('confirmation-repeat-' + $repeat + '.json'))
}

# ---------------------------------------------------------------------------
# 4. The repeats
# ---------------------------------------------------------------------------
$logs = Join-Path $repoRoot '.opencode\tmp\3281\confirmation'
[void](New-Item -ItemType Directory -Path $logs -Force -ErrorAction SilentlyContinue)

# The confirmation's OWN attribution, captured before the first repeat runs.
[void](Write-ConfirmationIdentity -FredoExe $fredo -ModelsPath $ModelsDir -RepeatCount $Repeats -LogDir $logs)

for ($repeat = 1; $repeat -le $Repeats; $repeat++) {
  $reportPath = Join-Path $confirmationDir ('repeat-' + $repeat + '.json')
  $arguments = @('companion', 'score', '--report', $reportPath)
  if ($PgPort -ne 0) { $arguments += @('--pg-port', [string]$PgPort) }
  if (-not [string]::IsNullOrWhiteSpace($Manifest)) { $arguments += @('--manifest', $Manifest) }
  $label = 'confirmation-repeat-' + $repeat
  $run = Invoke-Captured -FilePath $fredo -Arguments $arguments -WorkingDirectory $repoRoot -StdOutPath (Join-Path $logs ($label + '.stdout.log')) -StdErrPath (Join-Path $logs ($label + '.stderr.log')) -BoundSeconds $TimeoutSecs
  if ($run.TimedOut) { Refuse ('confirmation repeat ' + $repeat + ' exceeded ' + $TimeoutSecs + 's and was killed') }
  $report = ConvertFrom-JsonText $run.StdOut
  if ($null -eq $report -and (Test-Path -LiteralPath $reportPath -PathType Leaf)) {
    $report = ConvertFrom-JsonText (Read-SharedText -Path $reportPath)
  }
  if ($null -eq $report) {
    Refuse ('confirmation repeat ' + $repeat + ' produced no parsable report (exit ' +
      (Format-Value $run.Exit) + '): ' + $run.StdErr)
  }

  $status = [string](Get-Field $report 'status')
  $total = Get-Field $report 'total'
  $records = @(Get-Field $report 'fixtures')
  if ($status -ne 'scored') {
    Refuse ('confirmation repeat ' + $repeat + ' is not a scored run (status "' + $status + '"): ' +
      [string](Get-Field $report 'detail'))
  }
  if ($null -eq $total -or [int]$total -ne $fixtureCount -or $records.Count -ne $fixtureCount) {
    Refuse ('confirmation repeat ' + $repeat + ' scored ' + (Format-Value $total) + ' fixtures (' +
      $records.Count + ' records) where the baseline declares ' + $fixtureCount)
  }

  $config = Get-Field $report 'engineConfig'
  if ($null -eq $config) {
    Refuse ('confirmation repeat ' + $repeat + ' carries no engineConfig - the shipped configuration cannot be proven')
  }
  $levered = @()
  foreach ($value in @(Get-Field $config 'leverSource')) {
    if ($null -ne $value -and -not [string]::IsNullOrWhiteSpace([string]$value)) { $levered += [string]$value }
  }
  if ($levered.Count -gt 0) {
    Refuse ('confirmation repeat ' + $repeat + ' reports a NON-EMPTY leverSource (' + ($levered -join ', ') +
      '); a levered run is never folded into shippedDefault. Nothing was folded.')
  }
  $effective = Get-Field $config 'effective'
  $mismatch = @()
  foreach ($axis in $configAxes) {
    $observed = Get-Field $effective $axis
    $expected = Get-Field $winnerEffective $axis
    if ([string]$observed -ne [string]$expected) {
      $mismatch += ($axis + '=' + (Format-Value $observed) + ' (recorded winner ' + (Format-Value $expected) + ')')
    }
  }
  if ($mismatch.Count -gt 0) {
    Refuse ('confirmation repeat ' + $repeat + ' does not run the recorded winner''s configuration: ' +
      ($mismatch -join '; ') + '. Identity, not proximity - nothing was folded.')
  }

  $sumTtft = 0.0
  $sumCompletion = 0.0
  $sumDecode = 0.0
  $failed = Get-Field $report 'failed'
  foreach ($fixture in $records) {
    $sumTtft += [double](Get-Field $fixture 'ttftMicros')
    $sumCompletion += [double](Get-Field $fixture 'completionTokens')
    $sumDecode += [double](Get-Field $fixture 'decodeMicros')
  }
  $rate = 0.0
  if ($sumDecode -gt 0) { $rate = Round3 ($sumCompletion / ($sumDecode / 1000000.0)) }
  Emit ('CONFIRMATION-RUN repeat=' + $repeat +
    ' leverSource=[] effectiveMatchesWinner=true' +
    ' sumTtftMicros=' + $sumTtft +
    ' decodeTokPerSec=' + $rate +
    ' failed=' + (Format-Value $failed) +
    ' scoreExit=' + (Format-Value $run.Exit))
}

# ---------------------------------------------------------------------------
# 5. Re-run the reducer as a CHILD (the record stays GENERATED)
# ---------------------------------------------------------------------------
$reducer = Join-Path $scriptDir 'reduce-engine-baseline.ps1'
if (-not (Test-Path -LiteralPath $reducer -PathType Leaf)) { Refuse ('the committed reducer is missing: ' + $reducer) }
# CG-1 (Spec #3282): the reducer REFUSES to evaluate the gate without -RuleCommit, so the commit
# is FORWARDED when this script is given one. It is never defaulted and never re-refused here -
# the reducer's own `REFUSED:` line stays the one surface for a missing commit.
$reducerArgs = @('-NoProfile', '-File', $reducer, '-Root', $Root)
if (-not [string]::IsNullOrWhiteSpace($RuleCommit)) {
  $reducerArgs += @('-RuleCommit', $RuleCommit)
}
$reducerRun = Invoke-Captured -FilePath (Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe') -Arguments $reducerArgs -StdOutPath (Join-Path $logs 'reducer.stdout.log') -StdErrPath (Join-Path $logs 'reducer.stderr.log') -BoundSeconds 600
if ($null -eq $reducerRun.Exit -or [int]$reducerRun.Exit -ne 0) {
  Emit ('REDUCER-OUTPUT ' + $reducerRun.StdOut.Trim())
  Refuse ('the reducer refused the folded record (exit ' + (Format-Value $reducerRun.Exit) + '): ' +
    $reducerRun.StdErr.Trim())
}
foreach ($line in ($reducerRun.StdOut -split "`r?`n")) {
  if ($line.StartsWith('WINNER:') -or $line.StartsWith('RECORD ')) { Emit ('REDUCER ' + $line) }
}

# ---------------------------------------------------------------------------
# 6. The claim: TTFT + decode tok/s with the spread, against R0-shipped
# ---------------------------------------------------------------------------
$regenerated = Read-JsonFile -Path $recordPath -What 'regenerated engine-baseline record'
$confirmation = Get-Field (Get-Field (Get-Field $regenerated 'decision') 'shippedDefault') 'confirmationRun'
if ($null -eq $confirmation) {
  Refuse ('the regenerated record carries no decision.shippedDefault.confirmationRun; the fold did not land')
}
$spread = Get-Field $confirmation 'spread'
$decodeSpread = Get-Field $spread 'decodeTokPerSec'
$ttftSpread = Get-Field $spread 'ttftMicros'
$vsShipped = Get-Field $confirmation 'vsShipped'
Emit ('CLAIM ttftMicros=' + (Format-Value (Get-Field $ttftSpread 'min')) + '/' +
  (Format-Value (Get-Field $ttftSpread 'median')) + '/' + (Format-Value (Get-Field $ttftSpread 'max')) +
  ' (' + (Format-Value ([math]::Round([double](Get-Field $ttftSpread 'median') / 1000.0, 1))) + ' ms median)')
Emit ('CLAIM decodeTokPerSec=' + (Format-Value (Get-Field $decodeSpread 'min')) + '/' +
  (Format-Value (Get-Field $decodeSpread 'median')) + '/' + (Format-Value (Get-Field $decodeSpread 'max')))
Emit ('CLAIM vsShipped decodeTokPerSec=' + (Format-Value (Get-Field $vsShipped 'decodeTokPerSec')) +
  ' percent=' + (Format-Value (Get-Field $vsShipped 'percent')) +
  ' ttftMicros=' + (Format-Value (Get-Field $vsShipped 'ttftMicros')) +
  ' repeatCount=' + (Format-Value (Get-Field $confirmation 'repeats').Count))
Emit ('CONFIRMATION-COMPLETE record=' + $recordPath)
exit 0
