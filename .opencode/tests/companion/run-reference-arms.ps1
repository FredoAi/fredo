#!/usr/bin/env pwsh
<#
.SYNOPSIS
  Spec #3281 ST-8 - stage and run the external reference arms (A = CUDA b10689,
  A-prime = Vulkan b10689) with a typed BLOCKED branch.

.DESCRIPTION
  A and A-prime need a llama.cpp prebuilt runtime that exists NOWHERE in this repo or its
  history. This script stages it through the allowlisted route, launches `llama-server` with
  the argv the committed `reference-launch.json` carries, POSTs the committed
  `referencePromptText`, and records either the measurement or the tool's EXACT refusal text.
  **A number with no run behind it is never written** - an absent asset or an unreachable
  release is a legitimate BLOCKED outcome, never a synthesized number.

  THE ASSETS ARE PINNED BY EXACT NAME, NEVER BY PATTERN (Spec #3282 ST-1): the committed
  `reference-assets.json` names each arm's `server` asset (and, where the arm needs one, its
  `runtime` asset) with its byte count and sha256. This script downloads exactly those names,
  and verifies EVERY staged zip's byte count AND sha256 BEFORE anything is launched; a
  mismatch makes the arm BLOCKED with `declared=<pin sha256>` and `measured=<actual sha256>`
  and the tool's own text, and nothing is launched. A pattern cannot do this: #3281 resolved
  arm A by pattern, staged a tree the record called `cuda-12.4`, and the arm still ran on the
  CPU because the CUDA runtime DLLs were never placed beside `llama-server.exe`.

  WHAT IT WRITES (all under `.opencode/tests/companion/engine-baseline/`):
    identity/<arm>-repeat-<n>.json    the three pinned GGUFs' measured identity (per repeat)
    <arm>/identity/binary.json        the staged zip + llama-server.exe size/sha256, plus the
                                      verified `runtimeAsset` and the invented-by-measurement
                                      `runtimeDllsBesideExe[]` inventory for a runtime-bearing arm
    <arm>/repeat-<n>.json             one run's timings (ttftMicros + decodeTokPerSec + raw)
    <arm>/BLOCKED.txt                 the tool's exact stdout/stderr on ANY staging/launch/fit
                                      failure (no numbers are written for a BLOCKED arm)
    A-e4b/NOT-RUN.txt                 the reason the optional E4B arm did not run

  THE RUN WRITES ITS OWN IDENTITY, ONCE, BEFORE ANY ARM IS STAGED (Spec #3282 pre-test fix):
  `<Root>/arms-run.json` is a SIBLING of `measured-at.json` (never a member of
  `engine-baseline/`) and carries `{schemaVersion, tag, repo, testedCommit, measuredAtUtc, arms,
  workingTreeClean, deviceFreeBytes}`. `testedCommit` is `git -C <repoRoot> rev-parse HEAD`
  (trimmed, lowercased); a value that is not 40-hex REFUSES here, before an arm is staged, so no
  record can be attributed to a commit this run was not on. The reducer folds THIS stamp for the
  reference arms and keeps `measured-at.json`'s ladder stamp for the ladder - a re-run's arms are
  never attributed to the #3281 ladder commit.

  THE DISK FLOOR REFUSES BEFORE ANY DOWNLOAD: `deviceFreeBytes` is printed and a value below
  `-MinFreeBytes` REFUSES (exit 2) naming the floor and the shortfall (QA-27). The default
  floor is 6 GiB because an arm with a runtime archive stages BOTH zips (~642 MB compressed
  for arm A: a 250 MB server archive plus a 391 MB runtime archive) and expands them to
  ~1.3 GB BESIDE the 3.66 GB pinned model trio - a smaller floor would let the download start
  and then fail on a full volume.

  THE PORT IS EXPLICIT, NEVER SCANNED: `-Port` names one loopback port; an occupied port
  REFUSES by name (no retry loop, no scan).

  THE ARGV COMES FROM THE COMMITTED FILE: `reference-launch.json` carries `args` with
  `{model}` / `{mmproj}` / `{mtp}` placeholders, plus `referencePromptText`, `nPredict` and
  `seed`. Nothing about the prompt or the flags is typed here, so the record is not circular.

  HONEST LIMITS (stated, not hidden):
    * `gh release view` is NOT in the tester's sandbox allowlist, so each asset is fetched by
      ATTEMPTING `gh release download --pattern <exact name>` for the name the pin table
      carries, and recording EVERY attempt's exact stdout/stderr. An absent asset or a
      rejected download form => BLOCKED with that transcript, never an improvisation.
    * `llama-server` is a long-lived child: it is launched through the committed
      handle-whitelist spawn helper (`.opencode/scripts/detach-process.psm1`, G-450) with
      EXPLICIT stdio files - never `Start-Process -RedirectStandardOutput`, which inherits the
      caller's handles and hangs it.
    * `cache_prompt` is forced FALSE on every repeat so each run re-evaluates the prompt and
      `timings.prompt_ms` stays a TTFT rather than a cache hit.
    * The E4B arm (`A-e4b`) is OUT OF SCOPE and is recorded `not-run` with its reason; the
      remembered E4B screenshot figure is provenance only and never becomes a number here.

  STREAM DISCIPLINE: every progress line is written with `Emit` (Console.Out), never through
  the pipeline, because this script's helper functions RETURN objects - a `Write-Output`
  inside one would be folded into the caller's value instead of reaching stdout.

  ASCII-ONLY source (G-315).

.PARAMETER Tag
  The llama.cpp release tag to stage (default b10689).

.PARAMETER Repo
  The release repository (default ggml-org/llama.cpp).

.PARAMETER Port
  The explicit loopback port `llama-server` binds (default 8081). Refused when occupied.

.PARAMETER MinFreeBytes
  The declared disk floor for staging, bytes (default 6442450944 = 6 GiB: the server archive
  plus a runtime archive, ~642 MB compressed / ~1.3 GB expanded, beside the 3.66 GB model
  trio). The actual free bytes are printed; below the floor the script refuses and stages
  nothing.

.PARAMETER StagingDir
  Where the release zip is downloaded and expanded (default
  `.opencode/tmp/3281/reference-arms`). Nothing from here is ever committed.

.PARAMETER Root
  The committed test root that holds `reference-launch.json` and receives `engine-baseline/`
  (default: this script's directory).

.PARAMETER ModelsDir
  The models dir holding the pinned trio (default: FREDO_COMPANION_MODELS_DIR when non-blank,
  else <home>/fredo-models).

.PARAMETER Repeats
  Repeats per arm (default 3, 1..9).

.PARAMETER Arms
  Comma-separated arms to run (default `A,A-prime`).

.PARAMETER ReadySecs
  Bound on the server's readiness window, seconds (default 300).

.PARAMETER Clean
  Remove the expanded staging tree for each arm once its runs finish (the zips are kept).

.EXAMPLE
  powershell -File .opencode/tests/companion/run-reference-arms.ps1

.EXAMPLE
  powershell -File .opencode/tests/companion/run-reference-arms.ps1 -MinFreeBytes 999999999999
#>
param(
  [string]$Tag = 'b10689',
  [string]$Repo = 'ggml-org/llama.cpp',
  [int]$Port = 8081,
  [int64]$MinFreeBytes = 6442450944,
  [string]$StagingDir = '',
  [string]$Root = '',
  [string]$ModelsDir = '',
  [int]$Repeats = 3,
  [string]$Arms = 'A,A-prime',
  [int]$ReadySecs = 300,
  [switch]$Clean
)

$ErrorActionPreference = 'Continue'

$scriptDir = $PSScriptRoot
if ([string]::IsNullOrWhiteSpace($Root)) { $Root = $scriptDir }
$repoRoot = (Resolve-Path (Join-Path $scriptDir '..\..\..')).Path
$baselineRoot = Join-Path $Root 'engine-baseline'
$identityRoot = Join-Path $baselineRoot 'identity'
if ([string]::IsNullOrWhiteSpace($StagingDir)) { $StagingDir = Join-Path $repoRoot '.opencode\tmp\3281\reference-arms' }

$script:ArmOutcome = 'blocked'

# ---------------------------------------------------------------------------
# Stream discipline: ONE emitter, never the pipeline (see the header).
# ---------------------------------------------------------------------------
function Emit {
  param([string]$Line)
  [Console]::Out.WriteLine($Line)
}

function Refuse {
  param([string]$Message)
  Emit ('REFUSED: ' + $Message)
  exit 2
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

function Write-JsonFile {
  param($Record, [string]$Path)
  $parent = Split-Path -Parent $Path
  if (-not (Test-Path -LiteralPath $parent)) { New-Item -ItemType Directory -Path $parent -Force | Out-Null }
  $json = ConvertTo-Json -InputObject $Record -Depth 12
  $json = $json -replace "`r`n", "`n"
  if (-not $json.EndsWith("`n")) { $json = $json + "`n" }
  [System.IO.File]::WriteAllText($Path, $json, (New-Object System.Text.UTF8Encoding($false)))
}

function Write-TextFile {
  param([string]$Path, [string]$Text)
  $parent = Split-Path -Parent $Path
  if (-not (Test-Path -LiteralPath $parent)) { New-Item -ItemType Directory -Path $parent -Force | Out-Null }
  [System.IO.File]::WriteAllText($Path, $Text + "`n", (New-Object System.Text.UTF8Encoding($false)))
}

function ConvertFrom-JsonText {
  param([string]$Text)
  if ([string]::IsNullOrWhiteSpace($Text)) { return $null }
  $parsed = $null
  try { $parsed = $Text.Trim() | ConvertFrom-Json } catch { $parsed = $null }
  return $parsed
}

function Test-TcpPortOpen {
  param([int]$TargetPort, [int]$TimeoutMs = 600)
  $client = New-Object System.Net.Sockets.TcpClient
  try {
    $async = $client.BeginConnect('127.0.0.1', $TargetPort, $null, $null)
    if (-not $async.AsyncWaitHandle.WaitOne($TimeoutMs)) { return $false }
    $client.EndConnect($async)
    return $true
  } catch {
    return $false
  } finally {
    try { $client.Close() } catch {}
  }
}

function Resolve-Exe {
  param([string]$Name)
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
# The committed asset pins (Spec #3282 ST-1). Every asset this script stages is named
# EXACTLY here - there is no pattern, no candidate list, no per-arm backend literal. The
# `runtime` a repeat records is derived from the staged ASSET NAME (see Get-AssetBackend),
# which is the same rule `capture-reference-backend.ps1` derives the record's backend with.
# ---------------------------------------------------------------------------
$assetsPath = Join-Path $Root 'reference-assets.json'
if (-not (Test-Path -LiteralPath $assetsPath -PathType Leaf)) {
  Refuse ('the committed asset pins are missing: ' + $assetsPath)
}
$assetTable = ConvertFrom-JsonText (Read-SharedText -Path $assetsPath)
if ($null -eq $assetTable) { Refuse ('the committed asset pins could not be parsed: ' + $assetsPath) }
if ([int](Get-Field $assetTable 'schemaVersion') -ne 1) {
  Refuse ('the committed asset pins carry schemaVersion ' + (Format-Value (Get-Field $assetTable 'schemaVersion')) +
    '; this script reads 1: ' + $assetsPath)
}
$pinTag = [string](Get-Field $assetTable 'tag')
$pinRepo = [string](Get-Field $assetTable 'repo')
if ([string]::IsNullOrWhiteSpace($pinTag) -or [string]::IsNullOrWhiteSpace($pinRepo)) {
  Refuse ('the committed asset pins carry no tag/repo: ' + $assetsPath)
}
# arm -> its pinned assets, in the order the file lists them (server first, then runtime).
$armAssets = @{}
foreach ($entry in @(Get-Field $assetTable 'assets')) {
  $pinArm = [string](Get-Field $entry 'arm')
  $pinRole = [string](Get-Field $entry 'role')
  $pinName = [string](Get-Field $entry 'name')
  $pinBytes = Get-Field $entry 'bytes'
  $pinSha = ([string](Get-Field $entry 'sha256')).ToLowerInvariant()
  if ([string]::IsNullOrWhiteSpace($pinArm) -or [string]::IsNullOrWhiteSpace($pinName)) {
    Refuse ('an asset pin in ' + $assetsPath + ' carries no arm/name')
  }
  if ($pinRole -ne 'server' -and $pinRole -ne 'runtime') {
    Refuse ('asset pin ' + $pinName + ' carries role "' + $pinRole + '"; role is server or runtime')
  }
  if ($null -eq $pinBytes -or [int64]$pinBytes -le 0) {
    Refuse ('asset pin ' + $pinName + ' carries no positive byte count')
  }
  if ($pinSha -notmatch '^[0-9a-f]{64}$') {
    Refuse ('asset pin ' + $pinName + ' carries no 64-hex sha256 (got "' + $pinSha + '")')
  }
  if (-not $armAssets.ContainsKey($pinArm)) { $armAssets[$pinArm] = @() }
  $armAssets[$pinArm] += [pscustomobject]@{
    Arm    = $pinArm
    Role   = $pinRole
    Name   = $pinName
    Bytes  = [int64]$pinBytes
    Sha256 = $pinSha
  }
}
if ($armAssets.Count -eq 0) { Refuse ('the committed asset pins carry no assets: ' + $assetsPath) }
foreach ($pinnedArm in @($armAssets.Keys)) {
  $serverCount = @($armAssets[$pinnedArm] | Where-Object { $_.Role -eq 'server' }).Count
  $runtimeCount = @($armAssets[$pinnedArm] | Where-Object { $_.Role -eq 'runtime' }).Count
  if ($serverCount -ne 1) {
    Refuse ('arm ' + $pinnedArm + ' carries ' + $serverCount + ' pinned server asset(s); exactly 1 is required: ' + $assetsPath)
  }
  if ($runtimeCount -gt 1) {
    Refuse ('arm ' + $pinnedArm + ' carries ' + $runtimeCount + ' pinned runtime assets; at most 1 is supported: ' + $assetsPath)
  }
}

# ---------------------------------------------------------------------------
# Preconditions (every one prints the value it judged)
# ---------------------------------------------------------------------------
if ($Repeats -lt 1 -or $Repeats -gt 9) { Refuse ('-Repeats must be 1..9 (got ' + $Repeats + ')') }
if ($Port -lt 1 -or $Port -gt 65535) { Refuse ('-Port out of range: ' + $Port) }
if ($MinFreeBytes -le 0) { Refuse ('-MinFreeBytes must be positive (got ' + $MinFreeBytes + ')') }
if ($ReadySecs -lt 10 -or $ReadySecs -gt 3600) { Refuse ('-ReadySecs must be 10..3600 (got ' + $ReadySecs + ')') }

$selectedArms = @()
foreach ($token in @($Arms -split ',')) {
  $name = $token.Trim()
  if ([string]::IsNullOrWhiteSpace($name)) { continue }
  if (-not $armAssets.ContainsKey($name)) {
    Refuse ('unknown arm "' + $name + '"; the arms ' + $assetsPath + ' pins are ' + (@($armAssets.Keys) -join ', ') +
      ' (A-e4b is out of scope)')
  }
  $selectedArms += $name
}
if ($selectedArms.Count -eq 0) { Refuse '-Arms carried no arm id' }

$gh = Resolve-Exe -Name 'gh'

if (-not (Test-Path -LiteralPath $StagingDir)) { New-Item -ItemType Directory -Path $StagingDir -Force | Out-Null }
if (-not (Test-Path -LiteralPath $baselineRoot)) { New-Item -ItemType Directory -Path $baselineRoot -Force | Out-Null }
if (-not (Test-Path -LiteralPath $identityRoot)) { New-Item -ItemType Directory -Path $identityRoot -Force | Out-Null }

$referenceJsonPath = Join-Path $Root 'reference-launch.json'
if (-not (Test-Path -LiteralPath $referenceJsonPath -PathType Leaf)) {
  Refuse ('the committed reference launch is missing (ST-1 owns it): ' + $referenceJsonPath)
}
$referenceLaunch = ConvertFrom-JsonText (Read-SharedText -Path $referenceJsonPath)
if ($null -eq $referenceLaunch) { Refuse ('the committed reference launch could not be parsed: ' + $referenceJsonPath) }
$referenceArgs = @(Get-Field $referenceLaunch 'args')
$referencePrompt = [string](Get-Field $referenceLaunch 'referencePromptText')
$nPredict = Get-Field $referenceLaunch 'nPredict'
$seed = Get-Field $referenceLaunch 'seed'
if ($referenceArgs.Count -eq 0) { Refuse ('the committed reference launch carries no ordered `args`: ' + $referenceJsonPath) }
if ([string]::IsNullOrWhiteSpace($referencePrompt)) { Refuse ('the committed reference launch carries no `referencePromptText`: ' + $referenceJsonPath) }
if ($null -eq $nPredict) { Refuse ('the committed reference launch carries no `nPredict`: ' + $referenceJsonPath) }
if ($null -eq $seed) { Refuse ('the committed reference launch carries no `seed`: ' + $referenceJsonPath) }
foreach ($argument in $referenceArgs) {
  if ([string]$argument -eq '--port' -or [string]$argument -eq '--host') {
    Refuse ('the committed reference launch already pins ' + [string]$argument +
      '; the endpoint belongs to this script (-Port ' + $Port + ') and must not be declared twice')
  }
}

$manifestPath = Join-Path $repoRoot 'apps\tauri\src-tauri\src\infrastructure\companion\models.rs'
$manifest = Read-ModelManifest -ModelsRsPath $manifestPath
if (-not [string]::IsNullOrWhiteSpace($manifest.Reason)) { Refuse $manifest.Reason }

if ([string]::IsNullOrWhiteSpace($ModelsDir)) {
  $ambient = $env:FREDO_COMPANION_MODELS_DIR
  if (-not [string]::IsNullOrWhiteSpace($ambient)) { $ModelsDir = $ambient } else { $ModelsDir = (Join-Path $env:USERPROFILE 'fredo-models') }
}
if (-not (Test-Path -LiteralPath $ModelsDir -PathType Container)) { Refuse ('the models dir does not exist: ' + $ModelsDir) }

$modelPaths = @{}
foreach ($file in @($manifest.Files)) {
  $resolved = Join-Path (Join-Path $ModelsDir $manifest.Subdir) ($file.Path.Replace('/', '\'))
  if (-not (Test-Path -LiteralPath $resolved -PathType Leaf)) {
    Refuse ('the pinned model file is absent: ' + $resolved)
  }
  $modelPaths[$file.Id] = $resolved
}
if (-not $modelPaths.ContainsKey('model') -or -not $modelPaths.ContainsKey('vision') -or -not $modelPaths.ContainsKey('mtp')) {
  Refuse 'the manifest declaration does not carry the model / vision / mtp trio'
}

# --- the disk floor (printed, judged, refused by name) -------------------------
$stagingRooted = [System.IO.Path]::GetPathRoot((Resolve-Path -LiteralPath $StagingDir).Path)
$drive = New-Object System.IO.DriveInfo($stagingRooted)
$deviceFreeBytes = [int64]$drive.AvailableFreeSpace
Emit ('deviceFreeBytes=' + $deviceFreeBytes)
Emit ('INFO stagingDir=' + $StagingDir + ' minFreeBytes=' + $MinFreeBytes)
if ($deviceFreeBytes -lt $MinFreeBytes) {
  Refuse ('the staging disk floor is not met: need ' + $MinFreeBytes + ' bytes, have ' + $deviceFreeBytes +
    ' (shortfall ' + ($MinFreeBytes - $deviceFreeBytes) + '). Nothing was downloaded.')
}

# --- the explicit port (no scanning) ------------------------------------------
if (Test-TcpPortOpen -TargetPort $Port) {
  Refuse ('port ' + $Port + ' is already listening on 127.0.0.1; pick another -Port (never a scan, never a retry loop)')
}
Emit ('INFO port=' + $Port + ' state=free')

Emit 'REFERENCE-ARMS BEGIN'
Emit ('INFO repo=' + $Repo + ' tag=' + $Tag)
if ($Tag -ne $pinTag -or $Repo -ne $pinRepo) {
  Emit ('INFO pin-table tag=' + $pinTag + ' repo=' + $pinRepo +
    ' differs from the requested -Tag/-Repo; the pinned names are still the only assets staged')
}
Emit ('INFO reference=' + $referenceJsonPath + ' args=' + $referenceArgs.Count +
  ' nPredict=' + $nPredict + ' seed=' + $seed)
Emit ('INFO prompt=' + $referencePrompt)
Emit ('INFO modelsDir=' + $ModelsDir)

# ---------------------------------------------------------------------------
# The run's OWN identity (Spec #3282 pre-test fix, ST-2b) - captured ONCE, here, after the
# preconditions and BEFORE the first arm is staged or launched. The reference arms are RE-RUN
# long after #3281's ladder, so the ladder's `measured-at.json` stamp cannot attribute them:
# this run names the commit it is ON (`git rev-parse HEAD`, trimmed + lowercased), the moment
# it started, the arms it selected, the tree state at that moment and the disk it measured
# into. A commit that is not 40-hex REFUSES here - nothing is staged, no arm runs, no number
# is written - because a measurement is attributed to a commit it ran, never to one it nearly
# ran. The stamp is written at `$Root`, a sibling of `measured-at.json`, never under
# `engine-baseline/` (which the reducer reads as the declared report tree).
# ---------------------------------------------------------------------------
$git = Resolve-Exe -Name 'git'
$provenanceDir = Join-Path $StagingDir 'provenance'
if (-not (Test-Path -LiteralPath $provenanceDir)) { New-Item -ItemType Directory -Path $provenanceDir -Force | Out-Null }
$measuredAtUtc = (Get-Date).ToUniversalTime().ToString('o')

$commitStdout = Join-Path $provenanceDir 'rev-parse.stdout.log'
$commitStderr = Join-Path $provenanceDir 'rev-parse.stderr.log'
$commitRun = Invoke-Captured -FilePath $git -Arguments @('-C', $repoRoot, 'rev-parse', 'HEAD') -WorkingDirectory $repoRoot -StdOutPath $commitStdout -StdErrPath $commitStderr -BoundSeconds 120
if (-not $commitRun.Launched -or $commitRun.TimedOut -or $null -eq $commitRun.Exit -or [int]$commitRun.Exit -ne 0) {
  Refuse ('git rev-parse HEAD could not be read (launched=' + $commitRun.Launched + ' timedOut=' + $commitRun.TimedOut +
    ' exit ' + (Format-Value $commitRun.Exit) + '): ' + $commitRun.StdErr.Trim() +
    '. The run identity is captured before an arm is staged, and a commit is never guessed.')
}
$testedCommit = $commitRun.StdOut.Trim().ToLowerInvariant()
if ($testedCommit -notmatch '^[0-9a-f]{40}$') {
  Refuse ('git rev-parse HEAD returned a value that is not a full 40-hex commit: "' + $testedCommit +
    '". Nothing was staged and no arm ran: the arms are attributed to a commit this run is ON.')
}

$statusStdout = Join-Path $provenanceDir 'status.stdout.log'
$statusStderr = Join-Path $provenanceDir 'status.stderr.log'
$statusRun = Invoke-Captured -FilePath $git -Arguments @('-C', $repoRoot, 'status', '--porcelain') -WorkingDirectory $repoRoot -StdOutPath $statusStdout -StdErrPath $statusStderr -BoundSeconds 120
if (-not $statusRun.Launched -or $statusRun.TimedOut -or $null -eq $statusRun.Exit -or [int]$statusRun.Exit -ne 0) {
  Refuse ('git status --porcelain could not be read (launched=' + $statusRun.Launched + ' timedOut=' + $statusRun.TimedOut +
    ' exit ' + (Format-Value $statusRun.Exit) + '): ' + $statusRun.StdErr.Trim() +
    '. The tree state is part of the run identity, so an unreadable tree is never recorded as clean.')
}
$workingTreeClean = [string]::IsNullOrWhiteSpace($statusRun.StdOut)
$cleanText = 'false'
if ($workingTreeClean) { $cleanText = 'true' }

$armsRunPath = Join-Path $Root 'arms-run.json'
Write-JsonFile -Record ([ordered]@{
  schemaVersion    = 1
  tag              = $Tag
  repo             = $Repo
  testedCommit     = $testedCommit
  measuredAtUtc    = $measuredAtUtc
  arms             = @($selectedArms)
  workingTreeClean = $workingTreeClean
  deviceFreeBytes  = [int64]$deviceFreeBytes
}) -Path $armsRunPath
Emit ('ARMS-RUN-IDENTITY testedCommit=' + $testedCommit + ' measuredAtUtc=' + $measuredAtUtc +
  ' clean=' + $cleanText)
Emit ('ARMS-RUN-RECORD ' + $armsRunPath + ' arms=' + ($selectedArms -join ','))

# ---------------------------------------------------------------------------
# The model identity gate (the same harness half of AC-3 the ladder uses)
# ---------------------------------------------------------------------------
function Write-ModelIdentity {
  param([string]$Arm)
  $files = @()
  $refused = @()
  foreach ($file in @($manifest.Files)) {
    $path = $modelPaths[$file.Id]
    $bytes = (Get-Item -LiteralPath $path).Length
    $measured = (Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($measured -ne $file.Sha256) {
      $refused += ('REFUSED ' + $Arm + ' ' + $path + ' declared=' + $file.Sha256 + ' measured=' + $measured)
    }
    $files += [ordered]@{
      id                 = [string]$file.Id
      path               = $path
      bytes              = [int64]$bytes
      sha256             = $measured
      declaredSha256     = [string]$file.Sha256
      matchesDeclaration = ($measured -eq $file.Sha256)
    }
  }
  foreach ($line in $refused) { Emit $line }
  if ($refused.Count -gt 0) {
    Refuse ('the model identity does not match the declaration for arm ' + $Arm + '; nothing was measured for it')
  }
  for ($repeat = 1; $repeat -le $Repeats; $repeat++) {
    Write-JsonFile -Record ([ordered]@{
      arm       = $Arm
      repeat    = $repeat
      hashScope = 'arm-start'
      subdir    = [string]$manifest.Subdir
      revision  = [string]$manifest.Revision
      modelsDir = $ModelsDir
      files     = $files
    }) -Path (Join-Path $identityRoot ($Arm + '-repeat-' + $repeat + '.json'))
  }
  foreach ($file in $files) {
    Emit ('IDENTITY ' + $Arm + ' file=' + $file.id + ' size=' + $file.bytes + ' sha256=' + $file.sha256)
  }
  return
}

# ---------------------------------------------------------------------------
# Staging
# ---------------------------------------------------------------------------
# The backend family a staged ASSET NAME encodes. This is the same rule
# `capture-reference-backend.ps1` derives the record's backend with (its ONE derivation
# site): a `-cuda-<major>.<minor>` token names the CUDA toolkit line, a `-vulkan` token names
# Vulkan, anything else names nothing. No arm's backend is ever typed here - a name that
# encodes none is a BLOCKED arm, not a guess.
function Get-AssetBackend {
  param([string]$Asset)
  if ([string]::IsNullOrWhiteSpace($Asset)) { return '' }
  $cuda = [regex]::Match($Asset, '-cuda-([0-9]+\.[0-9]+)')
  if ($cuda.Success) { return ('cuda-' + $cuda.Groups[1].Value) }
  if ($Asset -match '-vulkan') { return 'vulkan' }
  return ''
}

function Get-StagedServer {
  <#
    Stage the arm's pinned assets by EXACT name, verify every staged zip's byte count AND
    sha256 BEFORE anything is launched, then expand the server archive, copy every runtime
    `*.dll` beside `llama-server.exe`, and record the verified inventory.
    Returns Ok / Exe / Zip / Asset / Backend / RuntimeAsset / Transcript / Reason.
    Emits progress through Emit, never the pipeline.
  #>
  param([string]$Arm)
  $result = [ordered]@{
    Ok           = $false
    Exe          = ''
    Zip          = ''
    Asset        = ''
    Backend      = ''
    RuntimeAsset = ''
    Transcript   = ''
    Reason       = ''
  }
  $armStage = Join-Path $StagingDir $Arm
  if (-not (Test-Path -LiteralPath $armStage)) { New-Item -ItemType Directory -Path $armStage -Force | Out-Null }
  $transcript = @()

  # --- 1) download every pinned asset for this arm, by its EXACT name -------------
  $staged = @()
  foreach ($pin in @($armAssets[$Arm])) {
    $outPath = Join-Path $armStage ('gh-download-' + $pin.Role + '.stdout.log')
    $errPath = Join-Path $armStage ('gh-download-' + $pin.Role + '.stderr.log')
    $arguments = @('release', 'download', $Tag, '--repo', $Repo, '--pattern', $pin.Name, '--dir', $armStage, '--skip-existing')
    $download = Invoke-Captured -FilePath $gh -Arguments $arguments -StdOutPath $outPath -StdErrPath $errPath -BoundSeconds 3600
    $exitText = Format-Value $download.Exit
    $transcript += ('gh release download ' + $Tag + ' --repo ' + $Repo + ' --pattern ' + $pin.Name +
      ' --dir ' + $armStage + ' -> exit ' + $exitText +
      ' | stdout: ' + $download.StdOut.Trim() +
      ' | stderr: ' + $download.StdErr.Trim())
    Emit ('STAGE ' + $Arm + ' role=' + $pin.Role + ' asset=' + $pin.Name + ' exit=' + $exitText)
    $stagedPath = Join-Path $armStage $pin.Name
    if (-not (Test-Path -LiteralPath $stagedPath -PathType Leaf)) {
      $result.Reason = ('the pinned ' + $pin.Role + ' asset ' + $pin.Name + ' is not present in ' + $armStage +
        ' after its download attempt')
      $result.Transcript = ($transcript -join "`n")
      return [pscustomobject]$result
    }
    $staged += [pscustomobject]@{ Pin = $pin; Path = $stagedPath }
  }

  # --- 2) verify EVERY staged zip (bytes AND sha256) BEFORE anything is launched ---
  $verified = @()
  foreach ($item in $staged) {
    $actualBytes = [int64](Get-Item -LiteralPath $item.Path).Length
    $actualSha = (Get-FileHash -LiteralPath $item.Path -Algorithm SHA256).Hash.ToLowerInvariant()
    $pinOk = (($actualBytes -eq $item.Pin.Bytes) -and ($actualSha -eq $item.Pin.Sha256))
    Emit ('VERIFY ' + $Arm + ' role=' + $item.Pin.Role + ' asset=' + $item.Pin.Name +
      ' bytes=' + $actualBytes + ' declaredBytes=' + $item.Pin.Bytes +
      ' sha256=' + $actualSha + ' declaredSha256=' + $item.Pin.Sha256 +
      ' matches=' + (Format-Value $pinOk))
    if (-not $pinOk) {
      $result.Reason = ('the staged ' + $item.Pin.Role + ' asset ' + $item.Pin.Name +
        ' does not match its committed pin, so nothing was launched. declared=' + $item.Pin.Sha256 +
        ' measured=' + $actualSha + ' | declaredBytes=' + $item.Pin.Bytes + ' measuredBytes=' + $actualBytes)
      $transcript += ('STAGED ASSET MISMATCH ' + $item.Path + ': declared=' + $item.Pin.Sha256 +
        ' measured=' + $actualSha + ' declaredBytes=' + $item.Pin.Bytes + ' measuredBytes=' + $actualBytes)
      $result.Transcript = ($transcript -join "`n")
      return [pscustomobject]$result
    }
    $verified += [pscustomobject]@{ Pin = $item.Pin; Path = $item.Path; Bytes = $actualBytes; Sha256 = $actualSha }
  }

  # --- 3) expand the server archive and take the llama-server.exe it carries ------
  $serverItem = @($verified | Where-Object { $_.Pin.Role -eq 'server' })[0]
  $extractRoot = Join-Path $armStage ('expanded-' + [System.IO.Path]::GetFileNameWithoutExtension($serverItem.Pin.Name))
  if (Test-Path -LiteralPath $extractRoot) {
    Remove-Item -LiteralPath $extractRoot -Recurse -Force -ErrorAction SilentlyContinue
  }
  try {
    Expand-Archive -LiteralPath $serverItem.Path -DestinationPath $extractRoot -Force -ErrorAction Stop
  } catch {
    $result.Reason = ('Expand-Archive failed for the verified server archive ' + $serverItem.Path + ': ' + $_.Exception.Message)
    $result.Transcript = ($transcript -join "`n")
    return [pscustomobject]$result
  }
  $server = Get-ChildItem -LiteralPath $extractRoot -Filter 'llama-server.exe' -File -Recurse -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($null -eq $server) {
    $result.Reason = ('the verified server archive expanded to no llama-server.exe under ' + $extractRoot)
    $result.Transcript = ($transcript -join "`n")
    return [pscustomobject]$result
  }

  # --- 4) the backend family comes from the staged ASSET NAME (never a typed literal) ---
  $backend = Get-AssetBackend -Asset $serverItem.Pin.Name
  if ([string]::IsNullOrWhiteSpace($backend)) {
    $result.Reason = ('the staged server asset name "' + $serverItem.Pin.Name +
      '" encodes no backend family (no -cuda-<major>.<minor> or -vulkan token), so the run ' +
      'could not be attributed; nothing was launched')
    $result.Transcript = ($transcript -join "`n")
    return [pscustomobject]$result
  }

  # --- 5) copy EVERY runtime *.dll BESIDE the exe (the loader's implicit search root) ---
  $runtimeItems = @($verified | Where-Object { $_.Pin.Role -eq 'runtime' })
  $runtimeDlls = @()
  $runtimeAssetRecord = $null
  if ($runtimeItems.Count -gt 0) {
    $runtimeItem = $runtimeItems[0]
    $runtimeExtract = Join-Path $armStage ('expanded-' + [System.IO.Path]::GetFileNameWithoutExtension($runtimeItem.Pin.Name))
    if (Test-Path -LiteralPath $runtimeExtract) {
      Remove-Item -LiteralPath $runtimeExtract -Recurse -Force -ErrorAction SilentlyContinue
    }
    try {
      Expand-Archive -LiteralPath $runtimeItem.Path -DestinationPath $runtimeExtract -Force -ErrorAction Stop
    } catch {
      $result.Reason = ('Expand-Archive failed for the verified runtime archive ' + $runtimeItem.Path + ': ' + $_.Exception.Message)
      $result.Transcript = ($transcript -join "`n")
      return [pscustomobject]$result
    }
    $dlls = @(Get-ChildItem -LiteralPath $runtimeExtract -Filter '*.dll' -File -Recurse -ErrorAction SilentlyContinue)
    if ($dlls.Count -eq 0) {
      $result.Reason = ('the verified runtime archive expanded to no *.dll under ' + $runtimeExtract +
        '; a runtime that places nothing beside the exe cannot back the arm')
      $result.Transcript = ($transcript -join "`n")
      return [pscustomobject]$result
    }
    $exeDir = Split-Path -Parent $server.FullName
    $copied = @{}
    foreach ($dll in $dlls) {
      $key = $dll.Name.ToLowerInvariant()
      if ($copied.ContainsKey($key)) { continue }
      $target = Join-Path $exeDir $dll.Name
      try {
        Copy-Item -LiteralPath $dll.FullName -Destination $target -Force -ErrorAction Stop
      } catch {
        $result.Reason = ('copying the runtime DLL ' + $dll.Name + ' beside the exe failed: ' + $_.Exception.Message)
        $result.Transcript = ($transcript -join "`n")
        return [pscustomobject]$result
      }
      $copied[$key] = $true
      $dllBytes = [int64](Get-Item -LiteralPath $target).Length
      $dllSha = (Get-FileHash -LiteralPath $target -Algorithm SHA256).Hash.ToLowerInvariant()
      $runtimeDlls += [ordered]@{
        name   = [string]$dll.Name
        bytes  = $dllBytes
        sha256 = $dllSha
      }
      Emit ('RUNTIME-DLL ' + $Arm + ' name=' + $dll.Name + ' beside=' + $exeDir + ' bytes=' + $dllBytes + ' sha256=' + $dllSha)
    }
    $runtimeAssetRecord = [ordered]@{
      name   = [string]$runtimeItem.Pin.Name
      bytes  = [int64]$runtimeItem.Bytes
      sha256 = [string]$runtimeItem.Sha256
    }
  }

  # --- 6) the record: the staged zip, the exe, the runtime asset and the copied inventory ---
  $binaryRecord = [ordered]@{
    arm         = $Arm
    tag         = $Tag
    repo        = $Repo
    asset       = $serverItem.Pin.Name
    zipPath     = $serverItem.Path
    zipBytes    = [int64]$serverItem.Bytes
    zipSha256   = [string]$serverItem.Sha256
    exePath     = $server.FullName
    exeBytes    = [int64]$server.Length
    exeSha256   = (Get-FileHash -LiteralPath $server.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
    extractRoot = $extractRoot
  }
  if ($null -ne $runtimeAssetRecord) {
    $binaryRecord['runtimeAsset'] = $runtimeAssetRecord
    $binaryRecord['runtimeDllsBesideExe'] = $runtimeDlls
  }
  Write-JsonFile -Record $binaryRecord -Path (Join-Path (Join-Path $baselineRoot $Arm) 'identity\binary.json')
  Emit ('STAGED ' + $Arm + ' asset=' + $serverItem.Pin.Name + ' backend=' + $backend +
    ' runtimeAsset=' + (Format-Value $runtimeAssetRecord.name) +
    ' runtimeDlls=' + $runtimeDlls.Count +
    ' exe=' + $server.FullName + ' exeSha256=' + $binaryRecord.exeSha256)

  $result.Ok = $true
  $result.Exe = $server.FullName
  $result.Zip = $serverItem.Path
  $result.Asset = $serverItem.Pin.Name
  $result.Backend = $backend
  if ($null -ne $runtimeAssetRecord) { $result.RuntimeAsset = [string]$runtimeAssetRecord.name }
  $result.Transcript = ($transcript -join "`n")
  return [pscustomobject]$result
}

function Write-Blocked {
  param([string]$Arm, [string]$Text)
  Emit ('ARM ' + $Arm + ' BLOCKED')
  Emit ('BLOCKED-TEXT ' + $Arm + ' ' + $Text)
  $blockedPath = Join-Path (Join-Path $baselineRoot $Arm) 'BLOCKED.txt'
  Write-TextFile -Path $blockedPath -Text $Text
  Emit ('BLOCKED-RECORD ' + $blockedPath)
  $script:ArmOutcome = 'blocked'
}

function Stop-Server {
  param([int]$ServerPid)
  try { Stop-Process -Id $ServerPid -Force -ErrorAction SilentlyContinue } catch {}
  try { Close-DetachedChild -ProcessId $ServerPid } catch {}
  $deadline = (Get-Date).AddSeconds(30)
  while ((Get-Date) -lt $deadline) {
    if ($null -eq (Get-Process -Id $ServerPid -ErrorAction SilentlyContinue)) { return $true }
    Start-Sleep -Milliseconds 250
  }
  return ($null -eq (Get-Process -Id $ServerPid -ErrorAction SilentlyContinue))
}

# ---------------------------------------------------------------------------
# The arm run
# ---------------------------------------------------------------------------
function Invoke-ReferenceArm {
  param([string]$Arm)
  $script:ArmOutcome = 'blocked'
  Emit ('ARM-BEGIN ' + $Arm + ' build=' + $Tag)

  Write-ModelIdentity -Arm $Arm

  $staged = Get-StagedServer -Arm $Arm
  if (-not $staged.Ok) {
    Write-Blocked -Arm $Arm -Text ('the pinned assets for arm ' + $Arm + ' could not be staged/verified: ' +
      $staged.Reason + "`n" + $staged.Transcript)
    return
  }
  # The arm's runtime is the staged asset's own identity - the tag plus the backend family the
  # ASSET NAME encodes (Get-AssetBackend). No per-arm backend is typed anywhere.
  $armRuntimeText = ($Tag + ' ' + $staged.Backend)

  # The argv: the committed reference flags with the pinned E2B trio substituted, plus the
  # one explicit loopback endpoint this script owns.
  $serverArguments = @()
  foreach ($argument in $referenceArgs) {
    $value = [string]$argument
    $value = $value.Replace('{model}', $modelPaths['model'])
    $value = $value.Replace('{mmproj}', $modelPaths['vision'])
    $value = $value.Replace('{mtp}', $modelPaths['mtp'])
    $serverArguments += $value
  }
  $serverArguments += @('--host', '127.0.0.1', '--port', [string]$Port)
  Emit ('ARGV ' + $Arm + ' ' + (Join-Arguments $serverArguments))

  $armLogDir = Join-Path $StagingDir $Arm
  $serverOut = Join-Path $armLogDir 'llama-server.stdout.log'
  $serverErr = Join-Path $armLogDir 'llama-server.stderr.log'
  $serverPid = 0
  try {
    $serverPid = Start-DetachedProcess -FilePath $staged.Exe -ArgumentString (Join-Arguments $serverArguments) -WorkingDirectory (Split-Path -Parent $staged.Exe) -StdOutPath $serverOut -StdErrPath $serverErr
  } catch {
    Write-Blocked -Arm $Arm -Text ('llama-server could not be launched: ' + $_.Exception.Message)
    return
  }
  if ($null -eq $serverPid -or [int]$serverPid -le 0) {
    Write-Blocked -Arm $Arm -Text 'llama-server could not be launched: no process id was returned'
    return
  }
  Emit ('SERVER ' + $Arm + ' pid=' + $serverPid + ' port=' + $Port + ' stdout=' + $serverOut + ' stderr=' + $serverErr)

  $baseUri = 'http://127.0.0.1:' + $Port
  $ready = $false
  $exited = $false
  $readyDeadline = (Get-Date).AddSeconds($ReadySecs)
  while ((Get-Date) -lt $readyDeadline) {
    if ($null -eq (Get-Process -Id ([int]$serverPid) -ErrorAction SilentlyContinue)) { $exited = $true; break }
    try {
      $health = Invoke-RestMethod -Uri ($baseUri + '/health') -Method Get -TimeoutSec 10
      if ($null -ne $health) { $ready = $true; break }
    } catch {
      # 503 while loading is the expected transient; the server's own transcript is what a
      # BLOCKED record carries if it never becomes ready.
    }
    Start-Sleep -Seconds 5
  }
  if (-not $ready) {
    $serverText = Read-SharedText -Path $serverErr
    $serverStdout = Read-SharedText -Path $serverOut
    [void](Stop-Server -ServerPid ([int]$serverPid))
    $state = 'still running, killed at the bound'
    if ($exited) { $state = 'the process exited' }
    Write-Blocked -Arm $Arm -Text ('llama-server did not become ready on ' + $baseUri + ' within ' + $ReadySecs +
      's (' + $state + '). stderr: ' + $serverText.Trim() + ' | stdout: ' + $serverStdout.Trim())
    return
  }
  Emit ('READY ' + $Arm + ' uri=' + $baseUri)

  $body = (([ordered]@{
    prompt       = $referencePrompt
    n_predict    = [int]$nPredict
    seed         = [int]$seed
    temperature  = 1.0
    top_p        = 0.95
    top_k        = 64
    stream       = $false
    cache_prompt = $false
  }) | ConvertTo-Json -Depth 4)

  for ($repeat = 1; $repeat -le $Repeats; $repeat++) {
    $response = $null
    try {
      $response = Invoke-RestMethod -Uri ($baseUri + '/completion') -Method Post -ContentType 'application/json' -Body $body -TimeoutSec 900
    } catch {
      $serverText = Read-SharedText -Path $serverErr
      $message = $_.Exception.Message
      $responseBody = ''
      try {
        if ($null -ne $_.ErrorDetails -and -not [string]::IsNullOrWhiteSpace($_.ErrorDetails.Message)) {
          $responseBody = $_.ErrorDetails.Message
        }
      } catch { $responseBody = '' }
      [void](Stop-Server -ServerPid ([int]$serverPid))
      Write-Blocked -Arm $Arm -Text ('the /completion request for repeat ' + $repeat + ' failed: ' + $message +
        ' | response: ' + $responseBody + ' | server stderr: ' + $serverText.Trim())
      return
    }

    $timings = Get-Field $response 'timings'
    if ($null -eq $timings) {
      $raw = ''
      try { $raw = ($response | ConvertTo-Json -Depth 4 -Compress) } catch { $raw = '' }
      [void](Stop-Server -ServerPid ([int]$serverPid))
      Write-Blocked -Arm $Arm -Text ('the /completion response for repeat ' + $repeat +
        ' carries no `timings` object, so no rate exists over it. response: ' + $raw)
      return
    }

    $promptMs = [double](Get-Field $timings 'prompt_ms')
    $predictedPerSecond = [double](Get-Field $timings 'predicted_per_second')
    $predictedN = [int64](Get-Field $timings 'predicted_n')
    $promptN = [int64](Get-Field $timings 'prompt_n')
    if ($predictedN -le 0) {
      [void](Stop-Server -ServerPid ([int]$serverPid))
      Write-Blocked -Arm $Arm -Text ('repeat ' + $repeat + ' generated 0 tokens (predicted_n = ' + $predictedN +
        '); there is no decode rate over a zero denominator')
      return
    }
    $ttftMicros = [int64][math]::Round($promptMs * 1000.0)
    $decodeRate = [math]::Round($predictedPerSecond, 3)
    $record = [ordered]@{
      arm             = $Arm
      repeat          = $repeat
      runtime         = $armRuntimeText
      basis           = 'ttftMicros = timings.prompt_ms * 1000; decodeTokPerSec = timings.predicted_per_second'
      ttftMicros      = $ttftMicros
      decodeTokPerSec = $decodeRate
      promptMs        = $promptMs
      predictedN      = $predictedN
      promptN         = $promptN
      nPredict        = [int]$nPredict
      seed            = [int]$seed
      temperature     = 1.0
      topP            = 0.95
      topK            = 64
      cachePrompt     = $false
      timings         = [ordered]@{
        promptMs           = $promptMs
        promptN            = $promptN
        predictedN         = $predictedN
        predictedPerSecond = $predictedPerSecond
      }
    }
    Write-JsonFile -Record $record -Path (Join-Path (Join-Path $baselineRoot $Arm) ('repeat-' + $repeat + '.json'))
    Emit ('ARM-RUN ' + $Arm + ' repeat=' + $repeat +
      ' ttftMicros=' + $ttftMicros +
      ' decodeTokPerSec=' + $decodeRate +
      ' predictedN=' + $predictedN +
      ' promptN=' + $promptN)
  }

  $stopped = Stop-Server -ServerPid ([int]$serverPid)
  Emit ('SERVER-STOPPED ' + $Arm + ' pid=' + $serverPid + ' gone=' + (Format-Value $stopped))

  if ($Clean) {
    $expanded = Join-Path (Join-Path $StagingDir $Arm) 'expanded'
    if (Test-Path -LiteralPath $expanded) {
      Remove-Item -LiteralPath $expanded -Recurse -Force -ErrorAction SilentlyContinue
      Emit ('CLEANED ' + $Arm + ' ' + $expanded)
    }
  }

  # SCRIPT DEFECT REPAIR (Spec #3281 testing round 1): a MEASURED re-run must not leave a
  # PRIOR attempt's block on the record. The reducer reads `<arm>/BLOCKED.txt`'s PRESENCE as
  # the arm's blocked verdict, so a stale one (from an earlier, defective staging attempt)
  # would make a measured arm read as blocked. Clear it and say so.
  $staleBlock = Join-Path (Join-Path $baselineRoot $Arm) 'BLOCKED.txt'
  if (Test-Path -LiteralPath $staleBlock) {
    Remove-Item -LiteralPath $staleBlock -Force -ErrorAction SilentlyContinue
    Emit ('CLEARED-STALE-BLOCK ' + $Arm + ' ' + $staleBlock)
  }

  $script:ArmOutcome = 'measured'
}

$measuredCount = 0
$blockedCount = 0
foreach ($arm in $selectedArms) {
  Invoke-ReferenceArm -Arm $arm
  if ($script:ArmOutcome -eq 'measured') { $measuredCount++ } else { $blockedCount++ }
}

# The optional E4B arm never runs: it is recorded with its reason so the reducer can state
# `not-run` without inventing one.
$e4bReason = ('A-e4b is out of scope for this spec: the E4B GGUF and its MTP drafter are not staged ' +
  'under the pinned E2B models dir, and the remembered E4B screenshot figure (TTFT 2.83 s, 8.97 s / 703 ' +
  'tokens) is provenance only. Normalization (decided at intake) runs every comparison arm on the pinned ' +
  'E2B bytes.')
$e4bPath = Join-Path (Join-Path $baselineRoot 'A-e4b') 'NOT-RUN.txt'
Write-TextFile -Path $e4bPath -Text $e4bReason
Emit ('ARM A-e4b not-run reason=' + $e4bReason)
Emit ('NOT-RUN-RECORD ' + $e4bPath)

Emit ('SUMMARY arms=' + $selectedArms.Count + ' measured=' + $measuredCount + ' blocked=' + $blockedCount)
exit 0
