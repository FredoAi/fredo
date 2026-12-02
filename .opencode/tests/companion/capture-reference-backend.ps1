#!/usr/bin/env pwsh
<#
.SYNOPSIS
  Spec #3281 round 3 ST-303 - capture each reference arm's OWN backend/device banner.

.DESCRIPTION
  The record used to DECLARE each arm's backend with a hand-typed literal. It now
  carries what the runtime itself printed, read from that runtime's own log.

  Per arm (serialized, one arm at a time):
    1. Resolve the arm's staged binary identity from
       `engine-baseline/<arm>/identity/binary.json` (REFUSE if absent: a banner is
       never attributed to a binary nobody named).
    2. Prefer the PERSISTED run log `<StagingDir>/<arm>/llama-server.stderr.log`
       (no model, no engine, no GPU). Only when it is absent, re-launch the staged
       `llama-server.exe` through the committed `detach-process.psm1` helper with
       the committed reference argv, poll its stderr until the banner predicate
       matches or `-BannerSecs` elapses, then stop it. A completion request is
       never sent. If neither the log nor the exe exists, REFUSE naming both
       paths - a banner is never synthesized.
    3. Extract the RAW lines BESIDE the derived values, so the artifact stays
       readable without the log: `devices`, `usingDevice`, `bufferFamilies`,
       `offloadClaims`, `backendMarkers`, `clipBackend`, `logPath`, `logBytes`,
       `logSha256`.
    4. Derive `observed` (the runtime's effective backend family), `declaredBackend`
       (from the asset name - the ONE derivation site for the whole record) and
       `verdict` (`matches-declaration` | `contradicts-declaration` | `ambiguous`).
    5. Record `runtimeDependenciesBesideExe` (where cudart*/cublas* DLLs actually
       sit). The causal sentence about a CPU fallback is written as
       `causeHypothesis` and is NEVER turned into a measured fact.

  An EMPTY banner read REFUSES (G-469): an empty read is never a passing read.

  ASCII-ONLY source (G-315).

.PARAMETER Arms
  Comma-separated arms (default A,A-prime).

.PARAMETER Root
  The committed test root (default: this script's directory).

.PARAMETER StagingDir
  The per-arm staging root holding `<arm>\llama-server.stderr.log` and the
  expanded runtime (default `<repo>\.opencode\tmp\3281\reference-arms`).

.PARAMETER ModelsDir
  Only the fresh-launch route needs the pinned model trio (default:
  FREDO_COMPANION_MODELS_DIR when non-blank, else <home>/fredo-models).

.PARAMETER BannerSecs
  Bound for the fresh-launch route's banner poll, seconds (default 120).

.PARAMETER Port
  Loopback port for the fresh-launch route (default 8099).

.EXAMPLE
  powershell -File .opencode/tests/companion/capture-reference-backend.ps1 -Arms A

.EXAMPLE
  powershell -File .opencode/tests/companion/capture-reference-backend.ps1 -Arms A-prime
#>
param(
  [string]$Arms = 'A,A-prime',
  [string]$Root = '',
  [string]$StagingDir = '',
  [string]$ModelsDir = '',
  [int]$BannerSecs = 120,
  [int]$Port = 8099
)

$ErrorActionPreference = 'Continue'

$scriptDir = $PSScriptRoot
if ([string]::IsNullOrWhiteSpace($Root)) { $Root = $scriptDir }
$repoRoot = (Resolve-Path (Join-Path $scriptDir '..\..\..')).Path
$baselineRoot = Join-Path $Root 'engine-baseline'
if ([string]::IsNullOrWhiteSpace($StagingDir)) { $StagingDir = Join-Path $repoRoot '.opencode\tmp\3281\reference-arms' }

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

# The backend FAMILY a runtime's own device name names: Vulkan0 -> vulkan,
# CUDA0 -> cuda, CPU / CPU_REPACK -> cpu. Digits are stripped (a device index is
# not a family), and every CPU-ish prefix collapses to `cpu`.
function Get-DeviceFamily {
  param([string]$Device)
  $name = ([string]$Device).Trim().ToLowerInvariant()
  if ([string]::IsNullOrWhiteSpace($name)) { return '' }
  $name = [regex]::Replace($name, '[0-9]+$', '')
  if ($name.StartsWith('cpu')) { return 'cpu' }
  return $name
}

# The ONE place a declared backend is derived from the staged asset name. The old
# record typed `cuda-13.3` while the asset it shipped was `...cuda-12.4...`.
function Get-DeclaredBackend {
  param([string]$Asset)
  $cuda = [regex]::Match($Asset, '-cuda-([0-9]+\.[0-9]+)')
  if ($cuda.Success) { return ('cuda-' + $cuda.Groups[1].Value) }
  if ($Asset -match '-vulkan') { return 'vulkan' }
  return ''
}

# The RAW device lines of the `device_info:` block (the header line then one
# `common_param:   - <DEVICE> : <detail>` line per device).
function Get-DeviceLines {
  param([string]$Text)
  $lines = @()
  $inBlock = $false
  foreach ($rawLine in ($Text -split "`r?`n")) {
    if (-not $inBlock) {
      if ($rawLine -match 'device_info:\s*$') { $inBlock = $true }
      continue
    }
    $match = [regex]::Match($rawLine, 'common_param:\s+-\s+([A-Za-z0-9_]+)\s*:\s*(.+)$')
    if ($match.Success) { $lines += $rawLine.Trim(); continue }
    break
  }
  return $lines
}

function Test-Banner {
  param([string]$Text)
  if ([string]::IsNullOrWhiteSpace($Text)) { return $false }
  if ($Text -match 'device_info:') {
    if (@(Get-DeviceLines $Text).Count -gt 0) { return $true }
  }
  return ([regex]::IsMatch($Text, 'llama_prepare_model_devices:\s*using device\s+([A-Za-z0-9_]+)'))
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
    if (-not $pathMatch.Success) {
      $result.Reason = ('the DEFAULT_MANIFEST entry "' + $idMatches[$index].Groups[1].Value +
        '" is missing its path: ' + $ModelsRsPath)
      return [pscustomobject]$result
    }
    $files += [pscustomobject]@{ Id = $idMatches[$index].Groups[1].Value; Path = $pathMatch.Groups[1].Value }
  }
  if ($files.Count -lt 3) {
    $result.Reason = 'the manifest declaration parsed ' + $files.Count + ' file entries (expected at least 3): ' + $ModelsRsPath
    return [pscustomobject]$result
  }
  $result.Files = $files
  return [pscustomobject]$result
}

function Get-ModelPaths {
  $resolvedModelsDir = $ModelsDir
  if ([string]::IsNullOrWhiteSpace($resolvedModelsDir)) {
    $ambient = $env:FREDO_COMPANION_MODELS_DIR
    if (-not [string]::IsNullOrWhiteSpace($ambient)) { $resolvedModelsDir = $ambient }
    else { $resolvedModelsDir = (Join-Path $env:USERPROFILE 'fredo-models') }
  }
  if (-not (Test-Path -LiteralPath $resolvedModelsDir -PathType Container)) {
    Refuse ('the models dir does not exist: ' + $resolvedModelsDir)
  }
  $manifestPath = Join-Path $repoRoot 'apps\tauri\src-tauri\src\infrastructure\companion\models.rs'
  $manifest = Read-ModelManifest -ModelsRsPath $manifestPath
  if (-not [string]::IsNullOrWhiteSpace($manifest.Reason)) { Refuse $manifest.Reason }
  $paths = @{}
  foreach ($file in @($manifest.Files)) {
    $paths[$file.Id] = Join-Path (Join-Path $resolvedModelsDir $manifest.Subdir) ($file.Path.Replace('/', '\'))
  }
  foreach ($required in @('model', 'vision', 'mtp')) {
    if (-not $paths.ContainsKey($required)) { Refuse ('the manifest declaration carries no "' + $required + '" file entry') }
    if (-not (Test-Path -LiteralPath $paths[$required] -PathType Leaf)) { Refuse ('the pinned model file is absent: ' + $paths[$required]) }
  }
  return $paths
}

function Get-StagedExe {
  param([string]$ArmStage)
  $direct = Join-Path (Join-Path $ArmStage 'expanded') 'llama-server.exe'
  if (Test-Path -LiteralPath $direct -PathType Leaf) { return $direct }
  foreach ($directory in @(Get-ChildItem -LiteralPath $ArmStage -Directory -Filter 'expanded*' -ErrorAction SilentlyContinue)) {
    $candidate = Join-Path $directory.FullName 'llama-server.exe'
    if (Test-Path -LiteralPath $candidate -PathType Leaf) { return $candidate }
  }
  return ''
}

# Where do the CUDA runtime DLLs actually sit? The exe's own directory plus every
# staged directory beside it. This is the cause READING, never a measured fact.
function Get-RuntimeDependencies {
  param([string]$ExePath, [string]$ArmStage)
  $searched = @()
  $besideExe = $false
  $candidates = @()
  $exeDirectory = ''
  if (-not [string]::IsNullOrWhiteSpace($ExePath)) {
    $exeDirectory = Split-Path -Parent $ExePath
    $candidates += $exeDirectory
  }
  if (Test-Path -LiteralPath $ArmStage -PathType Container) {
    foreach ($directory in @(Get-ChildItem -LiteralPath $ArmStage -Directory -ErrorAction SilentlyContinue)) {
      $candidates += $directory.FullName
    }
  }
  $seen = @()
  foreach ($candidate in $candidates) {
    if ([string]::IsNullOrWhiteSpace($candidate)) { continue }
    if ($seen -contains $candidate) { continue }
    $seen += $candidate
    $found = @(Get-ChildItem -LiteralPath $candidate -File -ErrorAction SilentlyContinue |
      Where-Object { $_.Name -like 'cudart*' -or $_.Name -like 'cublas*' })
    $searched += [ordered]@{ path = $candidate; cudaRuntimeDlls = ($found.Count -gt 0) }
    if ($candidate -eq $exeDirectory -and $found.Count -gt 0) { $besideExe = $true }
  }
  return [ordered]@{
    cudaRuntimeDllsBesideExe = $besideExe
    searched                 = $searched
  }
}

# The fresh-launch route: start the staged server just far enough to print its
# banner, then stop it. NEVER a completion request.
function Invoke-BannerLaunch {
  param([string]$Arm, [string]$ExePath, [string]$LogPath)
  $modulePath = Join-Path $repoRoot '.opencode\scripts\detach-process.psm1'
  if (-not (Test-Path -LiteralPath $modulePath -PathType Leaf)) {
    Refuse ('the committed spawn helper is missing: ' + $modulePath)
  }
  if (-not (Get-Module -Name 'detach-process')) {
    try { Import-Module $modulePath -ErrorAction Stop } catch {
      Refuse ('the committed spawn helper could not be imported: ' + $_.Exception.Message)
    }
  }
  $referenceJsonPath = Join-Path $Root 'reference-launch.json'
  $referenceLaunch = Read-JsonFile -Path $referenceJsonPath -What 'committed reference launch'
  $modelPaths = Get-ModelPaths
  $arguments = @()
  foreach ($argument in @(Get-Field $referenceLaunch 'args')) {
    $value = [string]$argument
    $value = $value.Replace('{model}', $modelPaths['model'])
    $value = $value.Replace('{mmproj}', $modelPaths['vision'])
    $value = $value.Replace('{mtp}', $modelPaths['mtp'])
    $arguments += $value
  }
  $arguments += @('--host', '127.0.0.1', '--port', [string]$Port)
  $logDir = Split-Path -Parent $LogPath
  if (-not (Test-Path -LiteralPath $logDir)) { [void](New-Item -ItemType Directory -Path $logDir -Force) }
  $stdoutPath = Join-Path $logDir 'backend-banner.stdout.log'
  $childPid = 0
  try {
    $childPid = Start-DetachedProcess -FilePath $ExePath -ArgumentString (Join-Arguments $arguments) -WorkingDirectory (Split-Path -Parent $ExePath) -StdOutPath $stdoutPath -StdErrPath $LogPath
  } catch {
    Refuse ('llama-server could not be launched for the banner: ' + $_.Exception.Message)
  }
  if ($null -eq $childPid -or [int]$childPid -le 0) {
    Refuse 'llama-server could not be launched for the banner: no process id was returned'
  }
  $matched = $false
  $deadline = (Get-Date).AddSeconds($BannerSecs)
  while ((Get-Date) -lt $deadline) {
    if ($null -eq (Get-Process -Id ([int]$childPid) -ErrorAction SilentlyContinue)) { break }
    if (Test-Banner (Read-SharedText -Path $LogPath)) { $matched = $true; break }
    Start-Sleep -Seconds 2
  }
  try { Stop-Process -Id ([int]$childPid) -Force -ErrorAction SilentlyContinue } catch {}
  try { Close-DetachedChild -ProcessId ([int]$childPid) } catch {}
  if (-not $matched) {
    Refuse ('the banner did not appear within ' + $BannerSecs + 's in ' + $LogPath +
      '; a banner is never synthesized')
  }
  Emit ('BACKEND-LAUNCH ' + $Arm + ' exe=' + $ExePath + ' pid=' + $childPid + ' stopped=true')
}

# ---------------------------------------------------------------------------
# Per arm, serialized
# ---------------------------------------------------------------------------
foreach ($armEntry in @($Arms -split ',')) {
  $arm = $armEntry.Trim()
  if ([string]::IsNullOrWhiteSpace($arm)) { continue }
  $armStage = Join-Path $StagingDir $arm
  $identityDir = Join-Path (Join-Path $baselineRoot $arm) 'identity'
  $binaryPath = Join-Path $identityDir 'binary.json'
  if (-not (Test-Path -LiteralPath $binaryPath -PathType Leaf)) {
    Refuse ('arm ' + $arm + ' carries no staged binary identity: ' + $binaryPath +
      '; a banner is never attributed to a binary nobody named')
  }
  $binary = Read-JsonFile -Path $binaryPath -What ('staged binary identity for arm ' + $arm)
  $declaredAsset = [string](Get-Field $binary 'asset')
  if ([string]::IsNullOrWhiteSpace($declaredAsset)) {
    Refuse ('arm ' + $arm + ' staged binary identity carries no asset: ' + $binaryPath)
  }
  $declaredBackend = Get-DeclaredBackend -Asset $declaredAsset
  if ([string]::IsNullOrWhiteSpace($declaredBackend)) { $declaredBackend = 'unknown' }

  $logPath = Join-Path $armStage 'llama-server.stderr.log'
  $exePath = [string](Get-Field $binary 'exePath')
  $source = 'persisted-run-log'
  if (-not (Test-Path -LiteralPath $logPath -PathType Leaf)) {
    $source = 'fresh-launch'
    if ([string]::IsNullOrWhiteSpace($exePath) -or -not (Test-Path -LiteralPath $exePath -PathType Leaf)) {
      $exePath = Get-StagedExe -ArmStage $armStage
    }
    if ([string]::IsNullOrWhiteSpace($exePath) -or -not (Test-Path -LiteralPath $exePath -PathType Leaf)) {
      Refuse ('arm ' + $arm + ' has neither a persisted run log (' + $logPath + ') nor a staged llama-server.exe (staged identity path: ' +
        [string](Get-Field $binary 'exePath') + '); a banner is never synthesized')
    }
    [void](Invoke-BannerLaunch -Arm $arm -ExePath $exePath -LogPath $logPath)
  }

  $logText = Read-SharedText -Path $logPath
  if ([string]::IsNullOrWhiteSpace($logText)) {
    Refuse ('the banner log is empty: ' + $logPath + '; an empty read is never a passing read')
  }

  $deviceLines = @(Get-DeviceLines $logText)
  $usingDevice = ''
  $usingMatch = [regex]::Match($logText, 'llama_prepare_model_devices:\s*using device\s+([A-Za-z0-9_]+)')
  if ($usingMatch.Success) { $usingDevice = $usingMatch.Groups[1].Value }
  $bufferFamilies = @()
  foreach ($match in [regex]::Matches($logText, '([A-Za-z0-9_]+)\s+model buffer size\s*=')) {
    $family = $match.Groups[1].Value
    if ($bufferFamilies -notcontains $family) { $bufferFamilies += $family }
  }
  $offloadClaims = @()
  foreach ($line in ($logText -split "`r?`n")) {
    if ($line -match 'offload') { $offloadClaims += $line.Trim() }
  }
  $clipBackend = ''
  $clipMatch = [regex]::Match($logText, 'CLIP using\s+([A-Za-z0-9_]+)\s+backend')
  if ($clipMatch.Success) { $clipBackend = $clipMatch.Groups[1].Value }
  $backendMarkers = [ordered]@{
    cuda   = [regex]::Matches($logText, 'cuda', 'IgnoreCase').Count
    vulkan = [regex]::Matches($logText, 'vulkan', 'IgnoreCase').Count
    opencl = [regex]::Matches($logText, 'opencl', 'IgnoreCase').Count
    metal  = [regex]::Matches($logText, 'metal', 'IgnoreCase').Count
  }

  if ($deviceLines.Count -eq 0 -and [string]::IsNullOrWhiteSpace($usingDevice)) {
    Refuse ('the banner read is empty for arm ' + $arm + ' (no device_info devices and no "using device" line): ' +
      $logPath + '; an empty read is never a passing read (G-469)')
  }

  $observed = 'unknown'
  if (-not [string]::IsNullOrWhiteSpace($usingDevice)) {
    $observed = Get-DeviceFamily $usingDevice
  } else {
    $nonCpu = @($bufferFamilies | Where-Object { (Get-DeviceFamily $_) -ne 'cpu' })
    if ($nonCpu.Count -eq 1) { $observed = Get-DeviceFamily $nonCpu[0] }
    elseif ($nonCpu.Count -eq 0 -and $bufferFamilies.Count -gt 0) { $observed = 'cpu' }
  }
  $declaredFamily = $declaredBackend
  if ($declaredBackend -like 'cuda-*') { $declaredFamily = 'cuda' }
  $verdict = 'ambiguous'
  if ($observed -ne 'unknown' -and -not [string]::IsNullOrWhiteSpace($declaredFamily) -and $declaredFamily -ne 'unknown') {
    if ($observed -eq $declaredFamily) { $verdict = 'matches-declaration' } else { $verdict = 'contradicts-declaration' }
  }

  $runtimeDependencies = Get-RuntimeDependencies -ExePath $exePath -ArmStage $armStage
  $causeHypothesis = $(if ([bool]$runtimeDependencies.cudaRuntimeDllsBesideExe) {
    'the CUDA runtime DLLs are present beside the server executable, so a CPU fallback is not explained by a missing side-by-side runtime (hypothesis only, never a measured fact)'
  } else {
    'no cudart*/cublas* DLL sits beside the server executable; a CUDA build that cannot load its side-by-side runtime would fall back to the CPU backend (recorded as a hypothesis, never a measured fact)'
  })

  $logBytes = (Get-Item -LiteralPath $logPath).Length
  $logSha = (Get-FileHash -LiteralPath $logPath -Algorithm SHA256).Hash.ToLowerInvariant()
  $capturedAtUtc = (Get-Date).ToUniversalTime().ToString('o')
  $record = [ordered]@{
    arm                          = $arm
    source                       = $source
    capturedAtUtc                = $capturedAtUtc
    exeSha256                    = [string](Get-Field $binary 'exeSha256')
    declaredAsset                = $declaredAsset
    declaredBackend              = $declaredBackend
    observed                     = $observed
    verdict                      = $verdict
    devices                      = $deviceLines
    usingDevice                  = $usingDevice
    bufferFamilies               = $bufferFamilies
    offloadClaims                = $offloadClaims
    backendMarkers               = $backendMarkers
    clipBackend                  = $clipBackend
    logPath                      = $logPath
    logBytes                     = [int64]$logBytes
    logSha256                    = $logSha
    runtimeDependenciesBesideExe = $runtimeDependencies
    causeHypothesis              = $causeHypothesis
  }
  Write-JsonFile -Record $record -Path (Join-Path $identityDir 'backend.json')
  Emit ('BACKEND-BANNER ' + $arm + ' source=' + $source + ' observed=' + $observed +
    ' declared=' + $declaredBackend + ' verdict=' + $verdict + ' devices=' + $deviceLines.Count +
    ' usingDevice=' + $(if ([string]::IsNullOrWhiteSpace($usingDevice)) { 'none' } else { $usingDevice }))
}

exit 0
