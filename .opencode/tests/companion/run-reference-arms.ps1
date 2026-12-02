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

  WHAT IT WRITES (all under `.opencode/tests/companion/engine-baseline/`):
    identity/<arm>-repeat-<n>.json    the three pinned GGUFs' measured identity (per repeat)
    <arm>/identity/binary.json        the staged zip + llama-server.exe size/sha256
    <arm>/repeat-<n>.json             one run's timings (ttftMicros + decodeTokPerSec + raw)
    <arm>/BLOCKED.txt                 the tool's exact stdout/stderr on ANY staging/launch/fit
                                      failure (no numbers are written for a BLOCKED arm)
    A-e4b/NOT-RUN.txt                 the reason the optional E4B arm did not run

  THE DISK FLOOR REFUSES BEFORE ANY DOWNLOAD: `deviceFreeBytes` is printed and a value below
  `-MinFreeBytes` REFUSES (exit 2) naming the floor and the shortfall (QA-27).

  THE PORT IS EXPLICIT, NEVER SCANNED: `-Port` names one loopback port; an occupied port
  REFUSES by name (no retry loop, no scan).

  THE ARGV COMES FROM THE COMMITTED FILE: `reference-launch.json` carries `args` with
  `{model}` / `{mmproj}` / `{mtp}` placeholders, plus `referencePromptText`, `nPredict` and
  `seed`. Nothing about the prompt or the flags is typed here, so the record is not circular.

  HONEST LIMITS (stated, not hidden):
    * `gh release view` is NOT in the tester's sandbox allowlist, so the asset name is
      resolved by ATTEMPTING `gh release download --pattern <glob>` over an ordered candidate
      list and recording EVERY attempt's exact stdout/stderr. No match => BLOCKED with them.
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
  The declared disk floor for staging, bytes (default 3221225472 = 3 GiB). The actual free
  bytes are printed; below the floor the script refuses and stages nothing.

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
  [int64]$MinFreeBytes = 3221225472,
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

$armRuntime = @{
  'A'       = [ordered]@{ llamaCppBuild = $Tag; backend = 'cuda-13.3' }
  'A-prime' = [ordered]@{ llamaCppBuild = $Tag; backend = 'vulkan' }
}
# Ordered candidates: the first pattern that downloads anything wins; every attempt is
# recorded so a BLOCKED arm carries the tool's own text for each one.
$armPatterns = @{
  'A'       = @('*win-cuda-13*x64.zip', '*win-cuda*x64.zip', '*cuda*bin-win*.zip')
  'A-prime' = @('*win-vulkan*x64.zip', '*win-vulkan*.zip', '*vulkan*bin-win*.zip')
}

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
  if (-not $armPatterns.ContainsKey($name)) {
    Refuse ('unknown arm "' + $name + '"; the arms this script runs are A and A-prime (A-e4b is out of scope)')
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
Emit ('INFO reference=' + $referenceJsonPath + ' args=' + $referenceArgs.Count +
  ' nPredict=' + $nPredict + ' seed=' + $seed)
Emit ('INFO prompt=' + $referencePrompt)
Emit ('INFO modelsDir=' + $ModelsDir)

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
function Get-StagedServer {
  <#
    Resolve the arm's release asset by ATTEMPTING ordered patterns. Returns Ok / Exe / Zip /
    Asset / Transcript. Emits progress through Emit, never the pipeline.
  #>
  param([string]$Arm)
  $result = [ordered]@{ Ok = $false; Exe = ''; Zip = ''; Asset = ''; Transcript = '' }
  $armStage = Join-Path $StagingDir $Arm
  if (-not (Test-Path -LiteralPath $armStage)) { New-Item -ItemType Directory -Path $armStage -Force | Out-Null }
  $transcript = @()
  foreach ($pattern in @($armPatterns[$Arm])) {
    $slug = ($pattern -replace '[^A-Za-z0-9]', '_')
    $outPath = Join-Path $armStage ('gh-download-' + $slug + '.stdout.log')
    $errPath = Join-Path $armStage ('gh-download-' + $slug + '.stderr.log')
    # SCRIPT DEFECT REPAIR (Spec #3281 testing round 1): `--skip-existing` so a RE-RUN after a
    # partially-successful stage does not fail with "already exists" and report a FALSE block —
    # gh otherwise refuses to re-download an asset the previous attempt left on disk.
    $download = Invoke-Captured -FilePath $gh -Arguments @('release', 'download', $Tag, '--repo', $Repo, '--pattern', $pattern, '--dir', $armStage, '--skip-existing') -StdOutPath $outPath -StdErrPath $errPath -BoundSeconds 3600
    $exitText = Format-Value $download.Exit
    $transcript += ('gh release download ' + $Tag + ' --repo ' + $Repo + ' --pattern ' + $pattern +
      ' --dir ' + $armStage + ' -> exit ' + $exitText +
      ' | stdout: ' + $download.StdOut.Trim() +
      ' | stderr: ' + $download.StdErr.Trim())
    Emit ('STAGE ' + $Arm + ' pattern=' + $pattern + ' exit=' + $exitText)
    if ($null -eq $download.Exit -or [int]$download.Exit -ne 0) { continue }
    # SCRIPT DEFECT REPAIR (Spec #3281 testing round 1): ONE glob can match SEVERAL assets — the
    # b10689 windows set ships a CUDA *runtime* archive (`cudart-...zip`) beside the
    # llama-server archive. Taking the FIRST .zip expanded the runtime archive, found no
    # llama-server.exe and reported the arm BLOCKED even though the server archive had been
    # downloaded. Expand EVERY zip present and take the one that actually carries the server.
    $zips = @(Get-ChildItem -LiteralPath $armStage -Filter '*.zip' -File -ErrorAction SilentlyContinue | Sort-Object Name)
    if ($zips.Count -eq 0) {
      $transcript += ('no .zip appeared in ' + $armStage + ' after a zero exit for pattern ' + $pattern)
      continue
    }
    $server = $null
    $zip = $null
    foreach ($candidate in $zips) {
      $extractRoot = Join-Path $armStage ('expanded-' + [System.IO.Path]::GetFileNameWithoutExtension($candidate.Name))
      if (Test-Path -LiteralPath $extractRoot) {
        Remove-Item -LiteralPath $extractRoot -Recurse -Force -ErrorAction SilentlyContinue
      }
      try {
        Expand-Archive -LiteralPath $candidate.FullName -DestinationPath $extractRoot -Force -ErrorAction Stop
      } catch {
        $transcript += ('Expand-Archive failed for ' + $candidate.FullName + ': ' + $_.Exception.Message)
        continue
      }
      $found = Get-ChildItem -LiteralPath $extractRoot -Filter 'llama-server.exe' -File -Recurse -ErrorAction SilentlyContinue | Select-Object -First 1
      if ($null -ne $found) { $server = $found; $zip = $candidate; break }
      $transcript += ('no llama-server.exe was found under ' + $extractRoot + ' after expanding ' + $candidate.FullName)
    }
    if ($null -eq $server) { continue }
    $result.Ok = $true
    $result.Exe = $server.FullName
    $result.Zip = $zip.FullName
    $result.Asset = $zip.Name
    $binaryRecord = [ordered]@{
      arm         = $Arm
      tag         = $Tag
      repo        = $Repo
      asset       = $zip.Name
      zipPath     = $zip.FullName
      zipBytes    = [int64]$zip.Length
      zipSha256   = (Get-FileHash -LiteralPath $zip.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
      exePath     = $server.FullName
      exeBytes    = [int64]$server.Length
      exeSha256   = (Get-FileHash -LiteralPath $server.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
      extractRoot = $extractRoot
    }
    Write-JsonFile -Record $binaryRecord -Path (Join-Path (Join-Path $baselineRoot $Arm) 'identity\binary.json')
    Emit ('STAGED ' + $Arm + ' asset=' + $zip.Name + ' exe=' + $server.FullName +
      ' exeSha256=' + $binaryRecord.exeSha256)
    break
  }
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
  Emit ('ARM-BEGIN ' + $Arm + ' backend=' + $armRuntime[$Arm].backend + ' build=' + $armRuntime[$Arm].llamaCppBuild)

  Write-ModelIdentity -Arm $Arm

  $staged = Get-StagedServer -Arm $Arm
  if (-not $staged.Ok) {
    Write-Blocked -Arm $Arm -Text ('the ' + $Tag + ' release asset for arm ' + $Arm + ' could not be staged. ' +
      'Every attempt, verbatim:' + "`n" + $staged.Transcript)
    return
  }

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
      runtime         = ($armRuntime[$Arm].llamaCppBuild + ' ' + $armRuntime[$Arm].backend)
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
