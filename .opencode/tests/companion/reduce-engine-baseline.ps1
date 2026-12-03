#!/usr/bin/env pwsh
<#
.SYNOPSIS
  Spec #3281 ST-9 - the deterministic reducer that WRITES engine-baseline.json.

.DESCRIPTION
  Reads the RAW artifacts committed by the runners, derives every rate FROM THE COUNTERS,
  executes the pre-written rule LR-1..LR-7 and writes the ONE machine-readable record:

      <Root>/engine-baseline/<rung>/repeat-<n>.json      the ladder's raw score reports
      <Root>/engine-baseline/<arm>/repeat-<n>.json       the reference arms' timings
      <Root>/engine-baseline/identity/<x>-repeat-<n>.json the measured model identity
      <Root>/engine-baseline/<arm>/BLOCKED.txt           an arm's exact refusal text
      <Root>/engine-baseline/<arm>/NOT-RUN.txt           an out-of-scope arm's reason
      <Root>/engine-baseline/confirmation/repeat-<n>.json the no-lever confirmation run
      <Root>/measured-at.json                            commit + order + host + repeats
      <Root>/arms-run.json                              the REFERENCE ARMS run's own identity
                                                        (commit, start, arms, tree, free bytes)
      <Root>/reference-launch.json                       the committed reference prompt/argv
      <Root>/reference-launch.bat                        the reconstructed reference launch

  RATES (never scraped from a log line, never typed):
      pooledDecodeTokPerSec = SUM(completionTokens) / (SUM(decodeMicros) / 1e6)
      pooledTtftMicros      = SUM(ttftMicros)                (see provenance.basis.ttft)
      acceptanceRate        = SUM(mtpDraftsAccepted) / SUM(mtpDraftsProposed)
      For A / A-prime the raw report already carries the reference runner's own numbers
      (ttftMicros = timings.prompt_ms * 1000, decodeTokPerSec = predicted_per_second).

  DETERMINISTIC: fixed rung order, fixed rounding (3 decimals), and NO timestamp minted at reduce
  time - only two RUN-PRODUCED pairs, copied from their run artifacts: `provenance.measuredAtUtc`
  (arms run, with `provenance.testedCommit`) and `provenance.ladderMeasuredAtUtc` (#3281 ladder,
  with `provenance.ladderTestedCommit`). Two runs over the same inputs are BYTE-IDENTICAL.

  CG-1 (Spec #3282): the CUDA-vs-Vulkan decision rule lives in THIS file as three committed
  constants and is echoed into `decision.cudaGate`. Its inputs are the two reference arms'
  OWN recorded data - the banner each arm captured and the numbers its repeats produced -
  never a declaration, never a stamped constant. `-RuleCommit`, the 40-hex sha of the commit
  that introduced the rule, is REQUIRED input: the record must show the rule predated the
  reading it judges. TTFT is recorded and never gates.

  REFUSALS (exit 2, naming the offender):
    * a missing repeat, a rung directory that is absent, or a directory that is not in the
      declared arm/rung set
    * a report whose fixture set is not `score-baseline.json`'s (the set is DERIVED from the
       file, so a reduced scratch baseline refuses today's seven-fixture reports)
    * a report whose `engineConfig` disagrees with its rung's declared levers, or an axis the
      rung declares that the run reports as not applied
    * per-repeat identity disagreement, or an identity that differs from
      `infrastructure/companion/models.rs`'s declaration
    * a zero denominator (decodeMicros / prefillMicros), a `ttftMicros` of 0 on a scored
      turn, or counters violating the decode loop's structural bounds
      (draftCalls <= completionTokens, accepted <= proposed, proposed <= calls * depth)
    * a missing `measured-at.json`, `reference-launch.json` or `reference-launch.bat`
    * a missing `arms-run.json`, a `testedCommit` that is not 40-hex, an empty `measuredAtUtc`,
      or a folded arm that is `measured` yet absent from its `arms[]` (the reference arms are
      attributed to the run that produced them, never to the ladder's stamp)
    * an absent or malformed `-RuleCommit` (the gate is always evaluated, so the rule's own
      commit is required input; the refusal names the parameter and writes NOTHING)

  HONEST LIMITS (stated, not hidden):
    * Arm B is the current in-process engine measured at rung `R0-shipped`'s configuration;
      its `repeats` are those runs (one measurement, not two) and it is labelled as such.
    * `buildDrift` needs a b10901 Vulkan sidecar RUNTIME, which no committed runner stages:
      unless `<Root>/engine-baseline/sidecar/` carries run reports it is recorded `blocked`
      with that exact reason and NO numbers.
    * The llama.cpp build tag bundled by `llama-cpp-sys-4` has no runtime getter; the CRATE
      version is derived live from `Cargo.lock`, the source tag is a documented constant.

.PARAMETER Root
  The committed test root (default: this script's directory).

.PARAMETER Baseline
  The fixture-set source (default `<Root>/score-baseline.json`). This is the documented
  override QA-32's reduced-baseline leg uses: the expected set follows the FILE.

.PARAMETER OutPath
  The record to write (default `<Root>/engine-baseline.json`).

.PARAMETER ModelsRs
  The manifest declaration (default `infrastructure/companion/models.rs`).

.PARAMETER CargoLock
  The lock file the bundled llama.cpp crate versions are derived from.

.PARAMETER RuleCommit
  The 40-character lowercase hex sha of the commit that introduced CG-1 (REQUIRED: the gate is
  evaluated on every run). It is echoed into `decision.cudaGate.ruleCommit` and into
  `provenance.extendedBy[]`, so a reader can prove the rule predated the reading. A blank or
  malformed value is REFUSED by name and the record is left untouched.

.EXAMPLE
  powershell -File .opencode/tests/companion/reduce-engine-baseline.ps1 -RuleCommit 5f2c8d3a9b1e4f60728c9d0a1b2c3d4e5f607182

.EXAMPLE
  powershell -File .opencode/tests/companion/reduce-engine-baseline.ps1 -RuleCommit <40-hex sha> -Baseline .opencode/tmp/3281/reduced-baseline.json
#>
param(
  [string]$Root = '',
  [string]$Baseline = '',
  [string]$OutPath = '',
  [string]$ModelsRs = '',
  [string]$CargoLock = '',
  [string]$RuleCommit = ''
)

$ErrorActionPreference = 'Continue'

$scriptDir = $PSScriptRoot
if ([string]::IsNullOrWhiteSpace($Root)) { $Root = $scriptDir }
$repoRoot = (Resolve-Path (Join-Path $scriptDir '..\..\..')).Path
$baselineRoot = Join-Path $Root 'engine-baseline'
$confirmationDir = Join-Path $baselineRoot 'confirmation'
if ([string]::IsNullOrWhiteSpace($Baseline)) { $Baseline = Join-Path $Root 'score-baseline.json' }
if ([string]::IsNullOrWhiteSpace($OutPath)) { $OutPath = Join-Path $Root 'engine-baseline.json' }
if ([string]::IsNullOrWhiteSpace($ModelsRs)) { $ModelsRs = Join-Path $repoRoot 'apps\tauri\src-tauri\src\infrastructure\companion\models.rs' }
if ([string]::IsNullOrWhiteSpace($CargoLock)) { $CargoLock = Join-Path $repoRoot 'apps\tauri\src-tauri\Cargo.lock' }

$rungOrder = @('R0-shipped', 'R1-plain', 'R2-mmap-off', 'R3-ubatch-512', 'R4-reduced-layers')
$armOrder = @('A', 'A-prime', 'A-e4b')
$declaredDirectories = @($rungOrder) + @($armOrder) + @('confirmation', 'identity', 'sidecar')

# The vendored llama.cpp source tag the pinned sys crate merges. There is no runtime getter
# (ST-2 records the source of truth actually used); the CRATE version below IS derived.
$llamaCppSourceTag = '0.8.0-dev'

# ---------------------------------------------------------------------------
# CG-1 (Spec #3282 ST-2) - the CUDA-vs-Vulkan decision rule, committed BEFORE the
# reading exists. These three constants are the ONE place the rule lives: the record
# echoes them verbatim, and `-RuleCommit` names the commit that introduced them, so a
# reader can prove the rule was pre-registered rather than fitted to the number it
# judges (G-548). Changing the threshold means changing this line, which moves the sha.
# ---------------------------------------------------------------------------
$cudaGateRule = 'CG-1'
$cudaGateThreshold = 1.10
$cudaGateRuleStatement = ('open iff both arms valid AND medianDecode(cuda)/medianDecode(vulkan) >= 1.10 ' +
  'AND cudaWorst > vulkanBest; else cancel; blocked iff either arm invalid')

function Emit {
  param([string]$Line)
  [Console]::Out.WriteLine($Line)
}

function Fail {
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
  if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) { Fail ('missing ' + $What + ': ' + $Path) }
  $raw = Read-SharedText -Path $Path
  if ([string]::IsNullOrWhiteSpace($raw)) { Fail ('empty ' + $What + ': ' + $Path) }
  $parsed = $null
  try { $parsed = $raw.Trim() | ConvertFrom-Json } catch { $parsed = $null }
  if ($null -eq $parsed) { Fail ('unparsable ' + $What + ': ' + $Path) }
  return $parsed
}

function Write-JsonFile {
  param($Record, [string]$Path)
  $json = ConvertTo-Json -InputObject $Record -Depth 16
  $json = $json -replace "`r`n", "`n"
  if (-not $json.EndsWith("`n")) { $json = $json + "`n" }
  $parent = Split-Path -Parent $Path
  if (-not (Test-Path -LiteralPath $parent)) { New-Item -ItemType Directory -Path $parent -Force | Out-Null }
  [System.IO.File]::WriteAllText($Path, $json, (New-Object System.Text.UTF8Encoding($false)))
}

function Get-Median {
  param([double[]]$Values)
  if ($null -eq $Values -or $Values.Count -eq 0) { return $null }
  $sorted = @($Values | Sort-Object)
  $count = $sorted.Count
  if ($count % 2 -eq 1) { return [double]$sorted[[int][math]::Floor($count / 2)] }
  return ([double]$sorted[($count / 2) - 1] + [double]$sorted[$count / 2]) / 2.0
}

function Get-Spread {
  param([double[]]$Values, [string]$Name)
  if ($null -eq $Values -or $Values.Count -eq 0) { return $null }
  $sorted = @($Values | Sort-Object)
  return [ordered]@{
    min    = Round3 $sorted[0]
    median = Round3 (Get-Median $Values)
    max    = Round3 $sorted[$sorted.Count - 1]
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

function Get-CrateVersion {
  param([string]$LockPath, [string]$CrateName)
  if (-not (Test-Path -LiteralPath $LockPath -PathType Leaf)) { return '' }
  $source = [System.IO.File]::ReadAllText($LockPath)
  $match = [regex]::Match($source, '(?s)\[\[package\]\]\s*\r?\nname = "' + [regex]::Escape($CrateName) + '"\s*\r?\nversion = "([^"]+)"')
  if (-not $match.Success) { return '' }
  return $match.Groups[1].Value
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

# A value read from EITHER a parsed-JSON object (PSCustomObject) or an ORDERED
# dictionary built in memory. `Get-Field` can only read the former: on Windows
# PowerShell 5.1 `PSObject.Properties` exposes an OrderedDictionary's CLR properties
# and never its keys (the round-3 instrument fix recorded at the arm section), so the
# gate's inputs are read through THIS helper and never through a dot-access chain.
function Get-DictValue {
  param($Dictionary, [string]$Name)
  if ($null -eq $Dictionary) { return $null }
  if ($Dictionary -is [System.Collections.IDictionary]) {
    if ($Dictionary.Contains($Name)) { return $Dictionary[$Name] }
    return $null
  }
  return (Get-Field $Dictionary $Name)
}

# The backend FAMILY a DECLARATION names: 'cuda-12.4' -> cuda, 'vulkan' -> vulkan.
# A declared build string carries its version, and a version is not a family.
function Get-DeclaredFamily {
  param([string]$Declared)
  $text = ([string]$Declared).Trim().ToLowerInvariant()
  if ([string]::IsNullOrWhiteSpace($text)) { return '' }
  $dash = $text.IndexOf('-')
  if ($dash -ge 0) { $text = $text.Substring(0, $dash) }
  return $text
}

# ---------------------------------------------------------------------------
# CG-1's commit (Spec #3282 ST-2). This reducer ALWAYS evaluates the gate, so the
# commit that introduced the rule is required input: without it the record could not
# show the rule predated the reading. The check runs BEFORE any input is read, and
# every write in this script happens at the end (`Write-JsonFile`), so a refusal can
# never leave a partial record behind.
# ---------------------------------------------------------------------------
if ($RuleCommit -notmatch '^[0-9a-f]{40}$') {
  Fail ('-RuleCommit must be the 40-character lowercase hex sha of the commit that introduced CG-1 ' +
    '(got "' + $RuleCommit + '"); the gate is evaluated by this reducer, so the rule''s own commit is required')
}

# ---------------------------------------------------------------------------
# Inputs
# ---------------------------------------------------------------------------
$manifest = Read-ModelManifest -ModelsRsPath $ModelsRs
if (-not [string]::IsNullOrWhiteSpace($manifest.Reason)) { Fail $manifest.Reason }

if (-not (Test-Path -LiteralPath $baselineRoot -PathType Container)) {
  Fail ('the raw report root does not exist (run run-decode-ladder.ps1 first): ' + $baselineRoot)
}

# The fixture set is DERIVED from the baseline file, never a typed count (QA-32).
$baselineRecord = Read-JsonFile -Path $Baseline -What 'fixture baseline'
$fixtureIds = @()
$fixtureSeeds = @()
foreach ($fixture in @(Get-Field $baselineRecord 'fixtures')) {
  if ($null -eq $fixture) { continue }
  $id = [string](Get-Field $fixture 'id')
  if ([string]::IsNullOrWhiteSpace($id)) { continue }
  $fixtureIds += $id
  $fixtureSeeds += [int](Get-Field $fixture 'seed')
}
if ($fixtureIds.Count -eq 0) { Fail ('the fixture baseline carries no fixture ids: ' + $Baseline) }
$fixtureCount = $fixtureIds.Count

$measuredAt = Read-JsonFile -Path (Join-Path $Root 'measured-at.json') -What 'measured-at provenance'
$measuredTip = [string](Get-Field $measuredAt 'measuredTip')
if ([string]::IsNullOrWhiteSpace($measuredTip)) { Fail 'measured-at.json carries no measuredTip' }
$measuredAtUtc = [string](Get-Field $measuredAt 'measuredAtUtc')
if ([string]::IsNullOrWhiteSpace($measuredAtUtc)) { Fail 'measured-at.json carries no measuredAtUtc' }
$repeatCount = [int](Get-Field $measuredAt 'repeatCount')
if ($repeatCount -lt 1) { Fail ('measured-at.json carries an unusable repeatCount: ' + $repeatCount) }
$measuredRounds = @(Get-Field $measuredAt 'rungOrder')
if ($measuredRounds.Count -eq 0) { Fail 'measured-at.json carries no rungOrder' }
foreach ($rung in $measuredRounds) {
  if ($rungOrder -notcontains [string]$rung) { Fail ('measured-at.json names an undeclared rung: ' + [string]$rung) }
}
foreach ($rung in $rungOrder) {
  if (-not (Test-Path -LiteralPath (Join-Path $baselineRoot $rung) -PathType Container)) {
    Fail ('the rung directory is missing, so the ladder is incomplete: ' + (Join-Path $baselineRoot $rung))
  }
}

# ---------------------------------------------------------------------------
# The REFERENCE ARMS' own provenance (Spec #3282 pre-test fix, ST-2b).
#
# `measured-at.json` is the LADDER's stamp (#3281): it names the commit the decode ladder ran
# at. The reference arms A / A-prime are RE-RUN later, at a different commit, and
# `run-reference-arms.ps1` writes that run's own identity to `arms-run.json` (a sibling of
# `measured-at.json`). The headline `provenance.testedCommit` is therefore the ARMS run's
# commit and the ladder's pair is kept beside it (`ladderTestedCommit` /
# `ladderMeasuredAtUtc`), so no stamp claims to cover both runs. Fail closed, and NEVER fall
# back to `measured-at.json`: a reader must not inherit an attribution the arms never had.
# ---------------------------------------------------------------------------
$armsRunPath = Join-Path $Root 'arms-run.json'
if (-not (Test-Path -LiteralPath $armsRunPath -PathType Leaf)) {
  Fail ('missing the reference arms run identity: ' + $armsRunPath +
    ' (run run-reference-arms.ps1 for arms A / A-prime: the arms are attributed to THAT run''s ' +
    'commit, never to the ladder''s measured-at.json stamp)')
}
$armsRun = Read-JsonFile -Path $armsRunPath -What 'reference arms run identity'
$armsRunTestedCommit = ([string](Get-Field $armsRun 'testedCommit')).ToLowerInvariant()
if ($armsRunTestedCommit -notmatch '^[0-9a-f]{40}$') {
  Fail ('arms-run.json carries no usable testedCommit (got "' + $armsRunTestedCommit +
    '"): ' + $armsRunPath)
}
$armsRunMeasuredAtUtc = [string](Get-Field $armsRun 'measuredAtUtc')
if ([string]::IsNullOrWhiteSpace($armsRunMeasuredAtUtc)) {
  Fail ('arms-run.json carries an empty measuredAtUtc ("' + $armsRunMeasuredAtUtc +
    '"): ' + $armsRunPath)
}
$armsRunArms = @()
foreach ($armsRunArm in @(Get-Field $armsRun 'arms')) {
  if ($null -eq $armsRunArm) { continue }
  $armsRunArmText = ([string]$armsRunArm).Trim()
  if ([string]::IsNullOrWhiteSpace($armsRunArmText)) { continue }
  $armsRunArms += $armsRunArmText
}

$referenceJsonPath = Join-Path $Root 'reference-launch.json'
$referenceLaunch = Read-JsonFile -Path $referenceJsonPath -What 'committed reference launch'
$referencePrompt = [string](Get-Field $referenceLaunch 'referencePromptText')
$referenceNPredict = Get-Field $referenceLaunch 'nPredict'
$referenceSeed = Get-Field $referenceLaunch 'seed'
if ([string]::IsNullOrWhiteSpace($referencePrompt)) { Fail ('reference-launch.json carries no referencePromptText: ' + $referenceJsonPath) }
if ($null -eq $referenceNPredict) { Fail ('reference-launch.json carries no nPredict: ' + $referenceJsonPath) }
if ($null -eq $referenceSeed) { Fail ('reference-launch.json carries no seed: ' + $referenceJsonPath) }

$batPath = Join-Path $Root 'reference-launch.bat'
if (-not (Test-Path -LiteralPath $batPath -PathType Leaf)) {
  Fail ('the reconstructed reference launch is missing: ' + $batPath)
}
$batSource = Read-SharedText -Path $batPath
$batFlags = @([regex]::Matches($batSource, '--[A-Za-z0-9-]+') | ForEach-Object { $_.Value })
$jsonFlags = @()
foreach ($argument in @(Get-Field $referenceLaunch 'args')) {
  $text = [string]$argument
  if ($text.StartsWith('--')) { $jsonFlags += $text }
}
$matchedFlags = 0
foreach ($flag in $batFlags) {
  if ($jsonFlags -contains $flag) { $matchedFlags++ }
}
$functionalDoc = Join-Path (Split-Path -Parent $Root) 'llama-setup\functional.md'
$functionalText = Read-SharedText -Path $functionalDoc
$referenceBatBlock = [ordered]@{
  path                  = $batPath
  transcribedFrom       = 'maintainer screenshot (the REM lines state that no text file exists)'
  remCarriesProvenance  = (($batSource -match '(?i)screenshot') -and ($batSource -match '(?i)no text file'))
  crossCheck            = [ordered]@{
    path           = $functionalDoc
    row            = 'F-33'
    rowPresent     = ($functionalText -match 'F-33')
    flagsMatched   = ('' + $matchedFlags + '/' + $batFlags.Count)
  }
}

# ---------------------------------------------------------------------------
# The declared directory set (an unexpected directory is a refusal, by name)
# ---------------------------------------------------------------------------
foreach ($directory in @(Get-ChildItem -LiteralPath $baselineRoot -Directory -ErrorAction SilentlyContinue)) {
  if ($declaredDirectories -notcontains $directory.Name) {
    Fail ('the report root carries an undeclared directory "' + $directory.Name + '"; the declared set is ' +
      ($declaredDirectories -join ', '))
  }
}

# ---------------------------------------------------------------------------
# The confirmation's OWN attribution (Spec #3281 round 3, ST-302 / 2b).
#
# The confirmation block is folded only when `confirmation/` exists, and from then
# on it must carry the provenance of the run that produced it - never the root
# `measured-at.json` stamp, which describes the LADDER. Fail closed: with the
# directory present and the artifact missing, empty, unparsable or incomplete, the
# record is REFUSED rather than mis-attributed. This gate runs BEFORE the arm-side
# backend gate so the first gap a reader must fix is the confirmation's own.
# ---------------------------------------------------------------------------
$confirmationIdentity = $null
if (Test-Path -LiteralPath $confirmationDir -PathType Container) {
  $confirmationIdentityPath = Join-Path (Join-Path $confirmationDir 'identity') 'binary.json'
  if (-not (Test-Path -LiteralPath $confirmationIdentityPath -PathType Leaf)) {
    Fail ('missing confirmation binary identity: ' + $confirmationIdentityPath +
      ' (run confirm-shipped-config.ps1 at the measured tip; the block is attributed to the run that produced it, never to the ladder stamp)')
  }
  $confirmationIdentity = Read-JsonFile -Path $confirmationIdentityPath -What 'confirmation binary identity'
  $confirmationIdentityCommit = [string](Get-Field $confirmationIdentity 'testedCommit')
  $confirmationIdentityAt = [string](Get-Field $confirmationIdentity 'measuredAtUtc')
  $confirmationIdentityBinary = Get-Field $confirmationIdentity 'binary'
  $confirmationIdentitySha = [string](Get-Field $confirmationIdentityBinary 'sha256')
  if ($confirmationIdentityCommit -notmatch '^[0-9a-f]{40}$') {
    Fail ('confirmation binary identity carries no usable testedCommit (got "' + $confirmationIdentityCommit +
      '"): ' + $confirmationIdentityPath)
  }
  if ([string]::IsNullOrWhiteSpace($confirmationIdentityAt)) {
    Fail ('confirmation binary identity carries no measuredAtUtc: ' + $confirmationIdentityPath)
  }
  if ($confirmationIdentitySha -notmatch '^[0-9a-f]{64}$') {
    Fail ('confirmation binary identity carries no usable binary.sha256 (got "' + $confirmationIdentitySha +
      '"): ' + $confirmationIdentityPath)
  }
}

# ---------------------------------------------------------------------------
# Identity (per repeat, per arm/rung) - the AC-3 "equal to the declaration" gate
# ---------------------------------------------------------------------------
function Read-Identity {
  param([string]$Name)
  $all = @()
  for ($repeat = 1; $repeat -le $repeatCount; $repeat++) {
    $path = Join-Path (Join-Path $baselineRoot 'identity') ($Name + '-repeat-' + $repeat + '.json')
    $record = Read-JsonFile -Path $path -What ('model identity for ' + $Name + ' repeat ' + $repeat)
    $files = @(Get-Field $record 'files')
    if ($files.Count -ne @($manifest.Files).Count) {
      Fail ('identity for ' + $Name + ' repeat ' + $repeat + ' carries ' + $files.Count +
        ' file entries where the declaration carries ' + @($manifest.Files).Count)
    }
    $signature = @()
    foreach ($file in $files) {
      $id = [string](Get-Field $file 'id')
      $sha = ([string](Get-Field $file 'sha256')).ToLowerInvariant()
      if ([string]::IsNullOrWhiteSpace($sha)) {
        Fail ('identity for ' + $Name + ' repeat ' + $repeat + ' carries no sha256 for ' + $id)
      }
      $declared = $null
      foreach ($manifestFile in @($manifest.Files)) {
        if ($manifestFile.Id -eq $id) { $declared = $manifestFile }
      }
      if ($null -eq $declared) {
        Fail ('identity for ' + $Name + ' repeat ' + $repeat + ' names an undeclared model file "' + $id + '"')
      }
      if ($declared.Sha256 -ne $sha) {
        Fail ('identity for ' + $Name + ' repeat ' + $repeat + ' file ' + $id +
          ' measures sha256 ' + $sha + ' where the declaration pins ' + $declared.Sha256 +
          '; the arm/rung is REFUSED rather than measured')
      }
      $signature += ($id + '=' + $sha)
    }
    $signatureText = ($signature -join '|')
    if ($all.Count -gt 0 -and $all[0] -ne $signatureText) {
      Fail ('per-repeat identity disagreement for ' + $Name + ': repeat ' + $repeat + ' records ' +
        $signatureText + ' against repeat 1 ' + $all[0])
    }
    $all += $signatureText
  }
  return $signatureText
}

$identityBySubject = @{}
foreach ($rung in $rungOrder) { [void](Read-Identity -Name $rung) }

# ---------------------------------------------------------------------------
# The ladder readings
# ---------------------------------------------------------------------------
$rungAxisLevers = [ordered]@{
  'R0-shipped'        = [ordered]@{}
  'R1-plain'          = [ordered]@{ 'decodePath' = 'plain' }
  'R2-mmap-off'       = [ordered]@{ 'decodePath' = 'plain'; 'mmap' = 'off' }
  'R3-ubatch-512'     = [ordered]@{ 'decodePath' = 'plain'; 'mmap' = 'off'; 'ubatch' = 512 }
  'R4-reduced-layers' = [ordered]@{ 'decodePath' = 'plain'; 'mmap' = 'off'; 'ubatch' = 512 }
}
$rungEnvLevers = [ordered]@{
  'R0-shipped'        = @()
  'R1-plain'          = @('FREDO_COMPANION_TEST_DECODE_PATH')
  'R2-mmap-off'       = @('FREDO_COMPANION_TEST_DECODE_PATH', 'FREDO_COMPANION_TEST_MMAP')
  'R3-ubatch-512'     = @('FREDO_COMPANION_TEST_DECODE_PATH', 'FREDO_COMPANION_TEST_MMAP', 'FREDO_COMPANION_TEST_UBATCH')
  'R4-reduced-layers' = @('FREDO_COMPANION_TEST_DECODE_PATH', 'FREDO_COMPANION_TEST_MMAP', 'FREDO_COMPANION_TEST_UBATCH', 'FREDO_COMPANION_TEST_GPU_LAYERS')
}

$rungReadings = [ordered]@{}
$modelLayersSeen = $null

function Read-Rung {
  param([string]$Rung)
  $levers = [ordered]@{}
  foreach ($key in @($rungAxisLevers[$Rung].Keys)) { $levers[$key] = $rungAxisLevers[$Rung][$key] }

  $repeats = @()
  $decodeValues = @()
  $ttftValues = @()
  $regressed = @()
  $allPassed = $true
  $minPassed = $fixtureCount
  $engineConfig = $null
  $sumAcceptedAll = 0.0
  $sumProposedAll = 0.0

  for ($repeat = 1; $repeat -le $repeatCount; $repeat++) {
    $reportPath = Join-Path (Join-Path $baselineRoot $Rung) ('repeat-' + $repeat + '.json')
    $report = Read-JsonFile -Path $reportPath -What ('report for rung ' + $Rung + ' repeat ' + $repeat)

    $status = [string](Get-Field $report 'status')
    if ($status -ne 'scored') {
      Fail ('rung ' + $Rung + ' repeat ' + $repeat + ' is not a scored run (status "' + $status + '"): ' +
        [string](Get-Field $report 'detail'))
    }
    $total = Get-Field $report 'total'
    $records = @(Get-Field $report 'fixtures')
    if ($null -eq $total -or [int]$total -ne $fixtureCount -or $records.Count -ne $fixtureCount) {
      Fail ('rung ' + $Rung + ' repeat ' + $repeat + ' scored ' + (Format-Value $total) + ' fixtures (' +
        $records.Count + ' records) where the baseline file declares ' + $fixtureCount +
        '; the fixture set follows score-baseline.json')
    }
    $recordIds = @($records | ForEach-Object { [string](Get-Field $_ 'fixtureId') })
    if (($recordIds -join '|') -ne ($fixtureIds -join '|')) {
      Fail ('rung ' + $Rung + ' repeat ' + $repeat + ' carries fixture ids (' + ($recordIds -join ', ') +
        ') that are not the committed set (' + ($fixtureIds -join ', ') + ')')
    }

    $config = Get-Field $report 'engineConfig'
    if ($null -eq $config) {
      Fail ('rung ' + $Rung + ' repeat ' + $repeat + ' carries no engineConfig, so it cannot be attributed to its levers')
    }
    if ($null -eq $engineConfig) { $engineConfig = $config }
    $effective = Get-Field $config 'effective'
    $appliedSection = Get-Field $config 'applied'

    $sources = @()
    foreach ($value in @(Get-Field $config 'leverSource')) {
      if ($null -eq $value) { continue }
      if (-not [string]::IsNullOrWhiteSpace([string]$value)) { $sources += [string]$value }
    }
    $declaredSet = (@($rungEnvLevers[$Rung]) | Sort-Object) -join ','
    $reportedSet = (@($sources) | Sort-Object) -join ','
    if ($declaredSet -ne $reportedSet) {
      Fail ('rung ' + $Rung + ' repeat ' + $repeat + ' reports leverSource (' + ($sources -join ', ') +
        ') where the rung declares exactly (' + (@($rungEnvLevers[$Rung]) -join ', ') + ')')
    }
    foreach ($axis in @($rungAxisLevers[$Rung].Keys)) {
      $expected = $rungAxisLevers[$Rung][$axis]
      $observed = Get-Field $effective $axis
      $appliedFlag = Get-Field $appliedSection $axis
      if ([string]$observed -ne [string]$expected) {
        Fail ('rung ' + $Rung + ' repeat ' + $repeat + ' reports effective.' + $axis + ' = ' +
          (Format-Value $observed) + ' where the rung declares ' + (Format-Value $expected))
      }
      if ($null -eq $appliedFlag -or -not [bool]$appliedFlag) {
        Fail ('rung ' + $Rung + ' repeat ' + $repeat + ' reports applied.' + $axis + ' = ' +
          (Format-Value $appliedFlag) + ' where the rung declares the lever as applied')
      }
    }

    # R4's gpuLayers is the RUNG's declared value, read back from the run itself: the reducer
    # never types it (the ladder derived it from the live modelLayers).
    $modelLayers = Get-Field $effective 'modelLayers'
    if ($null -eq $modelLayers -or [double]$modelLayers -le 0) {
      Fail ('rung ' + $Rung + ' repeat ' + $repeat + ' reports no positive modelLayers')
    }
    if ($null -eq $script:modelLayersSeen) { $script:modelLayersSeen = [int64]$modelLayers }
    elseif ([int64]$script:modelLayersSeen -ne [int64]$modelLayers) {
      Fail ('rung ' + $Rung + ' repeat ' + $repeat + ' reports modelLayers ' + $modelLayers +
        ' where the first rung read ' + $script:modelLayersSeen + '; the model is not one model')
    }
    if ($Rung -eq 'R4-reduced-layers') {
      $declaredLayers = Get-Field $effective 'gpuLayers'
      $levers['gpuLayers'] = [int64]$declaredLayers
      $layersApplied = Get-Field $appliedSection 'gpuLayers'
      if ($null -eq $layersApplied -or -not [bool]$layersApplied) {
        Fail ('rung ' + $Rung + ' repeat ' + $repeat + ' reports applied.gpuLayers = ' +
          (Format-Value $layersApplied) + ' where the rung declares the layer lever')
      }
    }

    $depthValue = Get-Field $effective 'draftDepth'
    $depth = 0
    if ($null -ne $depthValue) { $depth = [int64]$depthValue }

    $sumPrompt = 0.0
    $sumCompletion = 0.0
    $sumPrefill = 0.0
    $sumDecode = 0.0
    $sumTtft = 0.0
    $sumProposed = 0.0
    $sumAccepted = 0.0
    $sumCalls = 0.0
    $passed = 0

    foreach ($record in $records) {
      $fixtureId = [string](Get-Field $record 'fixtureId')
      $promptTokens = Get-Field $record 'promptTokens'
      $completionTokens = Get-Field $record 'completionTokens'
      $prefillMicros = Get-Field $record 'prefillMicros'
      $decodeMicros = Get-Field $record 'decodeMicros'
      $ttftMicros = Get-Field $record 'ttftMicros'
      $proposed = Get-Field $record 'mtpDraftsProposed'
      $accepted = Get-Field $record 'mtpDraftsAccepted'
      $calls = Get-Field $record 'mtpDraftCalls'
      foreach ($pair in @(
        @('promptTokens', $promptTokens), @('completionTokens', $completionTokens),
        @('prefillMicros', $prefillMicros), @('decodeMicros', $decodeMicros),
        @('ttftMicros', $ttftMicros), @('mtpDraftsProposed', $proposed),
        @('mtpDraftsAccepted', $accepted), @('mtpDraftCalls', $calls))) {
        if ($null -eq $pair[1]) {
          Fail ('rung ' + $Rung + ' repeat ' + $repeat + ' fixture ' + $fixtureId + ' carries no ' + $pair[0])
        }
      }
      if ([double]$decodeMicros -eq 0) {
        Fail ('zero denominator: rung ' + $Rung + ' repeat ' + $repeat + ' fixture ' + $fixtureId +
          ' has decodeMicros = 0, so no decode rate exists over it')
      }
      if ([double]$prefillMicros -eq 0) {
        Fail ('zero denominator: rung ' + $Rung + ' repeat ' + $repeat + ' fixture ' + $fixtureId +
          ' has prefillMicros = 0, so no prefill rate exists over it')
      }
      if ([double]$ttftMicros -le 0) {
        Fail ('rung ' + $Rung + ' repeat ' + $repeat + ' fixture ' + $fixtureId +
          ' records ttftMicros ' + $ttftMicros + '; a scored turn must carry the engine clock reading')
      }
      if ([double]$calls -gt [double]$completionTokens) {
        Fail ('counter corruption: rung ' + $Rung + ' repeat ' + $repeat + ' fixture ' + $fixtureId +
          ' records mtpDraftCalls ' + $calls + ' over completionTokens ' + $completionTokens)
      }
      if ([double]$accepted -gt [double]$proposed) {
        Fail ('counter corruption: rung ' + $Rung + ' repeat ' + $repeat + ' fixture ' + $fixtureId +
          ' records mtpDraftsAccepted ' + $accepted + ' over mtpDraftsProposed ' + $proposed)
      }
      if ([double]$proposed -gt ([double]$calls * [double]$depth)) {
        Fail ('counter corruption: rung ' + $Rung + ' repeat ' + $repeat + ' fixture ' + $fixtureId +
          ' records mtpDraftsProposed ' + $proposed + ' over ' + $calls + ' calls at depth ' + $depth)
      }
      if ([bool](Get-Field $record 'passed')) {
        $passed++
      } else {
        if ($regressed -notcontains $fixtureId) { $regressed += $fixtureId }
        $allPassed = $false
      }
      $sumPrompt += [double]$promptTokens
      $sumCompletion += [double]$completionTokens
      $sumPrefill += [double]$prefillMicros
      $sumDecode += [double]$decodeMicros
      $sumTtft += [double]$ttftMicros
      $sumProposed += [double]$proposed
      $sumAccepted += [double]$accepted
      $sumCalls += [double]$calls
    }

    if ($depth -eq 0 -and $sumProposed -gt 0) {
      Fail ('rung ' + $Rung + ' repeat ' + $repeat + ' reports a null draftDepth but ' + $sumProposed +
        ' proposed drafts; a plain run cannot draft')
    }
    if ($depth -gt 0 -and $sumProposed -eq 0) {
      Fail ('zero denominator: rung ' + $Rung + ' repeat ' + $repeat + ' is speculative (depth ' + $depth +
        ') but proposed no draft at all, so no acceptance rate exists over it')
    }

    $decodeRate = Round3 ($sumCompletion / ($sumDecode / 1000000.0))
    $prefillRate = Round3 ($sumPrompt / ($sumPrefill / 1000000.0))
    $acceptance = $null
    if ($sumProposed -gt 0) { $acceptance = Round3 ($sumAccepted / $sumProposed) }

    $decodeValues += [double]$decodeRate
    $ttftValues += [double]$sumTtft
    $sumAcceptedAll += $sumAccepted
    $sumProposedAll += $sumProposed
    if ($passed -lt $minPassed) { $minPassed = $passed }

    $repeats += [ordered]@{
      repeat                 = $repeat
      ttftMicros             = [int64]$sumTtft
      decodeTokPerSec        = $decodeRate
      prefillTokPerSec       = $prefillRate
      acceptanceRate         = $acceptance
      pooledPromptTokens     = [int64]$sumPrompt
      pooledCompletionTokens = [int64]$sumCompletion
      pooledPrefillMicros    = [int64]$sumPrefill
      pooledDecodeMicros     = [int64]$sumDecode
      pooledDraftsProposed   = [int64]$sumProposed
      pooledDraftsAccepted   = [int64]$sumAccepted
      pooledDraftCalls       = [int64]$sumCalls
      fixturesPassed         = $passed
      fixturesTotal          = $fixtureCount
    }
  }

  $eligible = $true
  $reason = $null
  if (-not $allPassed) {
    $eligible = $false
    $reason = ('LR-2: fixture(s) regressed in at least one repeat (' + ($regressed -join ', ') + ')')
  }

  return [ordered]@{
    id                 = $Rung
    levers             = $levers
    status             = 'measured'
    engineConfig       = $engineConfig
    repeats            = $repeats
    spread             = [ordered]@{
      ttftMicros      = (Get-Spread -Values $ttftValues -Name 'ttftMicros')
      decodeTokPerSec = (Get-Spread -Values $decodeValues -Name 'decodeTokPerSec')
    }
    decodeValues       = $decodeValues
    fixtureScore       = [ordered]@{ passed = $minPassed; total = $fixtureCount; regressed = @($regressed) }
    eligible           = $eligible
    ineligibilityReason = $reason
    acceptance         = $(if ($sumProposedAll -gt 0) { Round3 ($sumAcceptedAll / $sumProposedAll) } else { $null })
    pooledProposed     = $sumProposedAll
    pooledAccepted     = $sumAcceptedAll
  }
}

foreach ($rung in $rungOrder) {
  $rungReadings[$rung] = Read-Rung -Rung $rung
}

# R4's gpuLayers is derived from the LIVE modelLayers read-back, never typed (R-4.1).
if ($null -eq $modelLayersSeen) { Fail 'no rung reported modelLayers, so R4''s layer value cannot be checked' }
$expectedR4Layers = [int64][math]::Max(1, [math]::Floor([double]$modelLayersSeen / 2.0))
$observedR4Layers = [int64]$rungReadings['R4-reduced-layers'].levers['gpuLayers']
if ($observedR4Layers -ne $expectedR4Layers) {
  Fail ('R4-reduced-layers ran gpuLayers ' + $observedR4Layers + ' where max(1, floor(' + $modelLayersSeen +
    '/2)) = ' + $expectedR4Layers + '; the rung''s layer count is derived from the LIVE read-back, never typed')
}

# ---------------------------------------------------------------------------
# Deltas (both against the previous rung and against R0)
# ---------------------------------------------------------------------------
function Get-Delta {
  param($Current, $Other)
  if ($null -eq $Other) { return $null }
  $decodeDelta = Round3 ([double]$Current.spread.decodeTokPerSec.median - [double]$Other.spread.decodeTokPerSec.median)
  $percent = $null
  if ([double]$Other.spread.decodeTokPerSec.median -ne 0) {
    $percent = Round3 (((([double]$Current.spread.decodeTokPerSec.median - [double]$Other.spread.decodeTokPerSec.median) /
      [double]$Other.spread.decodeTokPerSec.median) * 100.0))
  }
  $ttftDelta = [int64]([double]$Current.spread.ttftMicros.median - [double]$Other.spread.ttftMicros.median)
  return [ordered]@{
    decodeTokPerSec = $decodeDelta
    percent         = $percent
    ttftMicros      = $ttftDelta
  }
}

$previous = $null
foreach ($rung in $rungOrder) {
  $reading = $rungReadings[$rung]
  $reading['deltaVsPrevious'] = (Get-Delta -Current $reading -Other $previous)
  $reading['deltaVsShipped'] = (Get-Delta -Current $reading -Other $rungReadings['R0-shipped'])
  $previous = $reading
}

# ---------------------------------------------------------------------------
# LR-1..LR-7 (the rule written BEFORE the first run)
# ---------------------------------------------------------------------------
$shipped = $rungReadings['R0-shipped']
$eligibleRungs = @()
foreach ($rung in $rungOrder) {
  if ([bool]$rungReadings[$rung].eligible) { $eligibleRungs += $rung }
}

$qualifying = @()
foreach ($rung in $eligibleRungs) {
  if ($rung -eq 'R0-shipped') { continue }
  # LR-7: a rung "beats" R0 only when min(its decode over N) > max(R0's decode over N).
  if ([double]$rungReadings[$rung].spread.decodeTokPerSec.min -gt [double]$shipped.spread.decodeTokPerSec.max) {
    $qualifying += $rung
  }
}

$winner = 'R0-shipped'
$winnerReason = ''
if ($qualifying.Count -eq 0) {
  # LR-6: no measurable improvement. The best candidate's numbers are REQUIRED (QA-15).
  $bestRung = $null
  $bestMedian = $null
  foreach ($rung in $rungOrder) {
    if ($rung -eq 'R0-shipped') { continue }
    if (-not [bool]$rungReadings[$rung].eligible) { continue }
    $median = [double]$rungReadings[$rung].spread.decodeTokPerSec.median
    if ($null -eq $bestMedian -or $median -gt $bestMedian) {
      $bestMedian = $median
      $bestRung = $rung
    }
  }
  if ($null -eq $bestRung) {
    $winnerReason = ('LR-6: no eligible rung exists to compare against R0-shipped, so R0-shipped ships. ' +
      'No measurable improvement was found; no candidate carried an eligible measurement.')
  } else {
    $shortfall = Round3 ([double]$shipped.spread.decodeTokPerSec.max - [double]$rungReadings[$bestRung].spread.decodeTokPerSec.min)
    $winnerReason = ('LR-6: no eligible rung beats R0-shipped by LR-7 (a rung beats only when its worst repeat ' +
      'strictly exceeds the baseline''s best). No measurable improvement was found: the best candidate was ' +
      $bestRung + ' at min ' + $rungReadings[$bestRung].spread.decodeTokPerSec.min + ' tok/s against ' +
      'R0-shipped''s max ' + $shipped.spread.decodeTokPerSec.max + ' tok/s (a ' + $shortfall +
      ' tok/s shortfall), so R0-shipped ships.')
  }
} else {
  # LR-3 (highest median pooled decode), then LR-5's deterministic tie-break.
  $winner = $qualifying[0]
  foreach ($rung in $qualifying) {
    $median = [double]$rungReadings[$rung].spread.decodeTokPerSec.median
    $bestMedian = [double]$rungReadings[$winner].spread.decodeTokPerSec.median
    if ($median -gt $bestMedian) {
      $winner = $rung
    } elseif ($median -eq $bestMedian) {
      $minCandidate = [double]$rungReadings[$rung].spread.decodeTokPerSec.min
      $minBest = [double]$rungReadings[$winner].spread.decodeTokPerSec.min
      if ($minCandidate -gt $minBest) {
        $winner = $rung
      } elseif ($minCandidate -eq $minBest) {
        # FEWER lever deviations from R0-shipped wins the tie, then R0-shipped.
        if (@($rungReadings[$rung].levers.Keys).Count -lt @($rungReadings[$winner].levers.Keys).Count) {
          $winner = $rung
        }
      }
    }
  }
  $winnerReason = ('LR-3 (highest median pooled decode among the eligible rungs that beat R0-shipped by LR-7) ' +
    'selects ' + $winner + ' at median ' + $rungReadings[$winner].spread.decodeTokPerSec.median +
    ' tok/s (' + $rungReadings[$winner].spread.decodeTokPerSec.min + ' / ' +
    $rungReadings[$winner].spread.decodeTokPerSec.max + ' min/max), beating R0-shipped''s max of ' +
    $shipped.spread.decodeTokPerSec.max + ' tok/s with its own worst repeat.')
}

# The economics of the SELECTED path (LR-4: TTFT is recorded, never gating).
$winnerReading = $rungReadings[$winner]
$winnerEffective = Get-Field $winnerReading.engineConfig 'effective'
$winnerDecodePath = [string](Get-Field $winnerEffective 'decodePath')
$winnerDraftDepth = Get-Field $winnerEffective 'draftDepth'
$expectedTokensPerStep = 1.0
$acceptanceRate = $null
$economicsReason = $null
if ($winnerDecodePath -eq 'plain') {
  $expectedTokensPerStep = 1.0
  $economicsReason = 'the selected path is plain (non-speculative): one token per decode step by construction, so no acceptance rate exists'
} else {
  $acceptanceRate = $winnerReading.acceptance
  if ($null -eq $acceptanceRate) {
    $economicsReason = 'the selected path is speculative but no draft was proposed, so no acceptance rate exists'
  } else {
    $expectedTokensPerStep = Round3 (1.0 + [double]$acceptanceRate + ([double]$acceptanceRate * [double]$acceptanceRate))
  }
}
$economics = [ordered]@{
  draftDepth           = $(if ($null -eq $winnerDraftDepth) { $null } else { [int64]$winnerDraftDepth })
  acceptanceRate       = $acceptanceRate
  expectedTokensPerStep = $expectedTokensPerStep
  alternative          = 'plain = 1.0 tokens per decode step'
  reason               = $economicsReason
}

# ---------------------------------------------------------------------------
# Arms A / A-prime / A-e4b, and B (= rung R0-shipped's own runs)
# ---------------------------------------------------------------------------
$modelId = ''
foreach ($file in @($manifest.Files)) {
  if ($file.Id -eq 'model') {
    $leaf = $file.Path
    $slash = $leaf.LastIndexOf('/')
    if ($slash -ge 0) { $leaf = $leaf.Substring($slash + 1) }
    $modelId = $leaf
    if ($modelId.ToLowerInvariant().EndsWith('.gguf')) {
      $modelId = $modelId.Substring(0, $modelId.Length - 5)
    }
  }
}

$modelDeclaration = ('every comparison arm runs the pinned E2B bytes declared in ' +
  'infrastructure/companion/models.rs (' + $manifest.Subdir + ' @ ' + $manifest.Revision +
  '). The remembered E4B reference figure is provenance only. Each arm''s EFFECTIVE backend is ' +
  'recorded in runtimes[].backendObserved and judged once in reconciliations[]; the A vs A-prime ' +
  'comparison is not asserted to be a backend-only comparison.')

$modelBlock = [ordered]@{
  subdir      = [string]$manifest.Subdir
  revision    = [string]$manifest.Revision
  modelId     = $modelId
  files       = @(foreach ($file in @($manifest.Files)) {
    [ordered]@{ id = $file.Id; path = $file.Path; bytes = $file.Bytes; sha256 = $file.Sha256 }
  })
  declaration = $modelDeclaration
}

$armEntries = @()
$blockedEntries = @()

foreach ($arm in $armOrder) {
  $armDir = Join-Path $baselineRoot $arm
  $blockedFile = Join-Path $armDir 'BLOCKED.txt'
  $notRunFile = Join-Path $armDir 'NOT-RUN.txt'
  $firstRepeat = Join-Path $armDir 'repeat-1.json'

  if (Test-Path -LiteralPath $firstRepeat -PathType Leaf) {
    $reason = ''
    if ($arm -eq 'A') { $reason = 'the reference flags on the pinned E2B bytes, CUDA b10689 (the remembered configuration)' }
    elseif ($arm -eq 'A-prime') { $reason = 'the same flags and the same E2B bytes on the Vulkan b10689 asset; the arm''s own observed backend is recorded in runtimes[].backendObserved' }
    else { $reason = 'the optional E4B arm' }
    [void](Read-Identity -Name $arm)
    $binaryPath = Join-Path (Join-Path $armDir 'identity') 'binary.json'
    $binary = $null
    if (Test-Path -LiteralPath $binaryPath -PathType Leaf) {
      $binary = Read-JsonFile -Path $binaryPath -What ('staged binary identity for arm ' + $arm)
    }
    $repeats = @()
    $ttftValues = @()
    $decodeValues = @()
    $entryFirst = $null
    for ($repeat = 1; $repeat -le $repeatCount; $repeat++) {
      $path = Join-Path $armDir ('repeat-' + $repeat + '.json')
      $entry = Read-JsonFile -Path $path -What ('report for arm ' + $arm + ' repeat ' + $repeat)
      if ($repeat -eq 1) { $entryFirst = $entry }
      $ttft = Get-Field $entry 'ttftMicros'
      $rate = Get-Field $entry 'decodeTokPerSec'
      if ($null -eq $ttft -or $null -eq $rate) {
        Fail ('arm ' + $arm + ' repeat ' + $repeat + ' carries no ttftMicros / decodeTokPerSec')
      }
      if ([double]$ttft -le 0 -or [double]$rate -le 0) {
        Fail ('arm ' + $arm + ' repeat ' + $repeat + ' carries a non-positive rate (' + $ttft + ' micros, ' +
          $rate + ' tok/s); a zero is a non-measurement')
      }
      $ttftValues += [double]$ttft
      $decodeValues += [double]$rate
      $repeats += [ordered]@{
        repeat          = $repeat
        ttftMicros      = [int64]$ttft
        decodeTokPerSec = Round3 $rate
        predictedN      = [int64](Get-Field $entry 'predictedN')
        promptN         = [int64](Get-Field $entry 'promptN')
      }
    }
    $armEntries += [ordered]@{
      id             = $arm
      label          = $reason
      status         = 'measured'
      modelId        = $modelId
      modelReason    = $modelDeclaration
      engineConfig   = $null
      runtimeConfig  = $(if (@($repeats).Count -gt 0) {
        [ordered]@{
          executable = 'llama-server'
          template   = 'raw referencePromptText (the reference runtime applies no chat template)'
          sampling   = [ordered]@{
            temperature  = 1.0
            topP         = 0.95
            topK         = 64
            nPredict     = [int64](Get-Field $entryFirst 'nPredict')
            seed         = [int64](Get-Field $entryFirst 'seed')
            cachePrompt  = $false
          }
        } } else { $null })
      binary         = $(if ($null -eq $binary) { $null } else {
        [ordered]@{ asset = [string](Get-Field $binary 'asset'); zipSha256 = [string](Get-Field $binary 'zipSha256');
                    zipBytes = [int64](Get-Field $binary 'zipBytes'); exeSha256 = [string](Get-Field $binary 'exeSha256');
                    exeBytes = [int64](Get-Field $binary 'exeBytes') } })
      repeats        = $repeats
      spread         = [ordered]@{
        ttftMicros      = (Get-Spread -Values $ttftValues -Name 'ttftMicros')
        decodeTokPerSec = (Get-Spread -Values $decodeValues -Name 'decodeTokPerSec')
      }
      source         = ('engine-baseline/' + $arm + '/repeat-1..' + $repeatCount + '.json')
    }
  } elseif (Test-Path -LiteralPath $blockedFile -PathType Leaf) {
    $text = (Read-SharedText -Path $blockedFile).Trim()
    if ([string]::IsNullOrWhiteSpace($text)) {
      Fail ('arm ' + $arm + ' carries an EMPTY BLOCKED record: ' + $blockedFile)
    }
    $armEntries += [ordered]@{
      id            = $arm
      status        = 'blocked'
      blockedReason = $text
    }
    $blockedEntries += [ordered]@{ subject = $arm; reason = $text }
  } elseif (Test-Path -LiteralPath $notRunFile -PathType Leaf) {
    $text = (Read-SharedText -Path $notRunFile).Trim()
    if ([string]::IsNullOrWhiteSpace($text)) {
      Fail ('arm ' + $arm + ' carries an EMPTY NOT-RUN record: ' + $notRunFile)
    }
    $armEntries += [ordered]@{
      id     = $arm
      status = 'not-run'
      reason = $text
    }
  } else {
    $reason = ('no reports and no BLOCKED / NOT-RUN record were staged for arm ' + $arm +
      ' (run-reference-arms.ps1 writes one of them); no number is claimed for it')
    $armEntries += [ordered]@{
      id            = $arm
      status        = 'not-run'
      reason        = $reason
      blockedReason = $reason
    }
    $blockedEntries += [ordered]@{ subject = $arm; reason = $reason }
  }
}

# ---------------------------------------------------------------------------
# The STALE-STAMP guard (Spec #3282 pre-test fix, ST-2b): a folded arm read as `measured`
# must be one the stamped run actually selected. `arms-run.json` is written by the run that
# produced `engine-baseline/<arm>/repeat-*.json`, so a measured arm absent from its `arms[]`
# was produced by a DIFFERENT run and folding it under this stamp would attribute it to a
# commit it never ran at. There is no fallback to `measured-at.json`.
# ---------------------------------------------------------------------------
foreach ($foldedArm in $armEntries) {
  $foldedStatus = [string](Get-DictValue $foldedArm 'status')
  if ($foldedStatus -ne 'measured') { continue }
  $foldedId = [string](Get-DictValue $foldedArm 'id')
  if ($armsRunArms -notcontains $foldedId) {
    Fail ('arm ' + $foldedId + ' is folded `measured` but is absent from arms-run.json''s arms[] [' +
      ($armsRunArms -join ', ') + ']: ' + $armsRunPath +
      '; its reports were produced by a run other than the stamped one, so the stamp would be false')
  }
}

# Arm B = the current in-process engine, measured at R0-shipped's configuration. The repeats
# ARE R0's runs: one measurement, labelled, never a second synthetic set.
$bRepeats = @()
$bTtft = @()
$bDecode = @()
foreach ($repeat in @($rungReadings['R0-shipped'].repeats)) {
  $bRepeats += [ordered]@{
    repeat          = [int]$repeat.repeat
    ttftMicros      = [int64]$repeat.ttftMicros
    decodeTokPerSec = $repeat.decodeTokPerSec
    fixturesPassed  = [int]$repeat.fixturesPassed
    fixturesTotal   = [int]$repeat.fixturesTotal
  }
  $bTtft += [double]$repeat.ttftMicros
  $bDecode += [double]$repeat.decodeTokPerSec
}
$bArm = [ordered]@{
  id           = 'B'
  label        = 'current in-process engine (the shipped configuration, measured as rung R0-shipped)'
  status       = 'measured'
  modelId      = $modelId
  modelReason  = $modelDeclaration
  engineConfig = $rungReadings['R0-shipped'].engineConfig
  repeats      = $bRepeats
  spread       = [ordered]@{
    ttftMicros      = (Get-Spread -Values $bTtft -Name 'ttftMicros')
    decodeTokPerSec = (Get-Spread -Values $bDecode -Name 'decodeTokPerSec')
  }
  source       = 'engine-baseline/R0-shipped/repeat-1..' + $repeatCount + '.json (the same runs)'
}
$orderedArms = @()
foreach ($arm in $armOrder) {
  foreach ($entry in $armEntries) {
    if ($entry.id -eq $arm) { $orderedArms += $entry }
  }
}
$orderedArms += $bArm

# ---------------------------------------------------------------------------
# Runtimes (A / A-prime / B) - the build ids the record pins
# ---------------------------------------------------------------------------
$sysVersion = Get-CrateVersion -LockPath $CargoLock -CrateName 'llama-cpp-sys-4'
if ([string]::IsNullOrWhiteSpace($sysVersion)) {
  Fail ('Cargo.lock carries no llama-cpp-sys-4 version, so arm B''s bundled build cannot be attributed: ' + $CargoLock)
}
$runtimeEntries = @()
$armBackendObservations = @{}
$armDeclaredBackends = @{}
$armAssetNames = @{}
foreach ($arm in @('A', 'A-prime')) {
  $binaryPath = Join-Path (Join-Path (Join-Path $baselineRoot $arm) 'identity') 'binary.json'
  $binaryBlock = $null
  $armTag = 'b10689'
  if (Test-Path -LiteralPath $binaryPath -PathType Leaf) {
    $binary = Read-JsonFile -Path $binaryPath -What ('staged binary identity for arm ' + $arm)
    $reportedTag = [string](Get-Field $binary 'tag')
    if (-not [string]::IsNullOrWhiteSpace($reportedTag)) { $armTag = $reportedTag }
    $armAssetNames[$arm] = [string](Get-Field $binary 'asset')
    # Spec #3282 ST-1: the arm's RUNTIME archive (the cudart tree the runner copies
    # beside the staged executable). Folded from the arm's own identity file, never
    # typed here; an arm with no runtime archive records `null` (A-prime stages none).
    $runtimeAsset = Get-Field $binary 'runtimeAsset'
    $runtimeBlock = $null
    if ($null -ne $runtimeAsset) {
      $runtimeName = [string](Get-Field $runtimeAsset 'name')
      $runtimeSha = ([string](Get-Field $runtimeAsset 'sha256')).ToLowerInvariant()
      $runtimeBytes = Get-Field $runtimeAsset 'bytes'
      if ([string]::IsNullOrWhiteSpace($runtimeName) -or $runtimeSha -notmatch '^[0-9a-f]{64}$' -or $null -eq $runtimeBytes) {
        Fail ('arm ' + $arm + ' identity carries an unusable runtimeAsset (need name + a 64-hex sha256 + bytes): ' + $binaryPath)
      }
      $runtimeBlock = [ordered]@{
        asset  = $runtimeName
        sha256 = $runtimeSha
        bytes  = [int64]$runtimeBytes
      }
    }
    $binaryBlock = [ordered]@{
      asset    = [string](Get-Field $binary 'asset')
      sha256   = [string](Get-Field $binary 'zipSha256')
      bytes    = [int64](Get-Field $binary 'zipBytes')
      exeSha256 = [string](Get-Field $binary 'exeSha256')
      exeBytes = [int64](Get-Field $binary 'exeBytes')
      runtime  = $runtimeBlock
    }
  }
  # ST-303 / 3b: the arm's OWN backend banner, captured by
  # capture-reference-backend.ps1. The declared backend is DERIVED there from the
  # asset name (its ONE derivation site); a measured arm with no capture REFUSES,
  # and only the committed artifact is read (never the staging logs).
  $backendArtifactPath = Join-Path (Join-Path (Join-Path $baselineRoot $arm) 'identity') 'backend.json'
  $backendObserved = $null
  $declaredBackend = ''
  if (Test-Path -LiteralPath $backendArtifactPath -PathType Leaf) {
    $banner = Read-JsonFile -Path $backendArtifactPath -What ('backend banner capture for arm ' + $arm)
    $declaredBackend = [string](Get-Field $banner 'declaredBackend')
    if ([string]::IsNullOrWhiteSpace($declaredBackend)) {
      Fail ('arm ' + $arm + ' backend capture carries no declaredBackend: ' + $backendArtifactPath)
    }
    $bannerObserved = [string](Get-Field $banner 'observed')
    if ([string]::IsNullOrWhiteSpace($bannerObserved)) {
      Fail ('arm ' + $arm + ' backend capture carries no observed backend: ' + $backendArtifactPath)
    }
    $backendObserved = [ordered]@{
      source                       = [string](Get-Field $banner 'source')
      observed                     = $bannerObserved
      verdict                      = [string](Get-Field $banner 'verdict')
      devices                      = @(Get-Field $banner 'devices')
      usingDevice                  = [string](Get-Field $banner 'usingDevice')
      bufferFamilies               = @(Get-Field $banner 'bufferFamilies')
      offloadClaims                = @(Get-Field $banner 'offloadClaims')
      clipBackend                  = [string](Get-Field $banner 'clipBackend')
      logPath                      = [string](Get-Field $banner 'logPath')
      logSha256                    = [string](Get-Field $banner 'logSha256')
      runtimeDependenciesBesideExe = (Get-Field $banner 'runtimeDependenciesBesideExe')
    }
  } elseif (Test-Path -LiteralPath (Join-Path (Join-Path $baselineRoot $arm) 'repeat-1.json') -PathType Leaf) {
    Fail ('arm ' + $arm + ' carries no backend capture: ' + $backendArtifactPath +
      ' (run capture-reference-backend.ps1 -Arms ' + $arm + ' and commit engine-baseline/' + $arm + '/identity/backend.json)')
  }
  $armBackendObservations[$arm] = $backendObserved
  $armDeclaredBackends[$arm] = $declaredBackend
  $runtimeEntries += [ordered]@{
    id              = $arm
    llamaCppBuild   = $armTag
    backend         = $(if ([string]::IsNullOrWhiteSpace($declaredBackend)) { $null } else { $declaredBackend })
    backendObserved = $backendObserved
    binary          = $binaryBlock
  }
}
$hostGpu = [string](Get-Field (Get-Field $measuredAt 'host') 'gpu')
$hostBackendMode = [string](Get-Field (Get-Field $measuredAt 'host') 'backendMode')
$bObservedFamily = Get-DeviceFamily $hostGpu
$runtimeEntries += [ordered]@{
  id            = 'B'
  llamaCppBuild = ('llama.cpp ' + $llamaCppSourceTag + ' (llama-cpp-sys-4 ' + $sysVersion + ')')
  backend       = 'vulkan'
  backendObserved = [ordered]@{
    source      = 'measured-at.json'
    devices     = @($hostGpu)
    backendMode = $hostBackendMode
    observed    = $(if ([string]::IsNullOrWhiteSpace($bObservedFamily)) { 'unknown' } else { $bObservedFamily })
  }
  binary        = $null
}

# ---------------------------------------------------------------------------
# Spec #3282 ST-2 - the arm comparison and CG-1, judged in ONE place (G-466).
#
# EVERY input below comes from the arms' OWN recorded data: the banner each arm
# captured (runtimes[].backendObserved) and the numbers its repeats produced
# (arms[].spread). Nothing is a declaration and nothing is stamped - `validity`,
# `observed`, `verdict` and both sentences are DERIVED - so a record whose verdict
# disagrees with its own inputs is impossible to produce here (F-309/F-310/F-311).
# ---------------------------------------------------------------------------
$aArmEntry = $null
$aPrimeArmEntry = $null
foreach ($entry in $orderedArms) {
  if ($entry.id -eq 'A') { $aArmEntry = $entry }
  if ($entry.id -eq 'A-prime') { $aPrimeArmEntry = $entry }
}

$aObserved = ''
$aPrimeObserved = ''
$aUsingDevice = ''
$aPrimeUsingDevice = ''
$aDeclared = ''
$aPrimeDeclared = ''
$aArmAsset = ''
$aPrimeArmAsset = ''
if ($armBackendObservations.ContainsKey('A') -and $null -ne $armBackendObservations['A']) {
  $aObserved = [string](Get-DictValue $armBackendObservations['A'] 'observed')
  $aUsingDevice = [string](Get-DictValue $armBackendObservations['A'] 'usingDevice')
}
if ($armBackendObservations.ContainsKey('A-prime') -and $null -ne $armBackendObservations['A-prime']) {
  $aPrimeObserved = [string](Get-DictValue $armBackendObservations['A-prime'] 'observed')
  $aPrimeUsingDevice = [string](Get-DictValue $armBackendObservations['A-prime'] 'usingDevice')
}
if ($armDeclaredBackends.ContainsKey('A')) { $aDeclared = [string]$armDeclaredBackends['A'] }
if ($armDeclaredBackends.ContainsKey('A-prime')) { $aPrimeDeclared = [string]$armDeclaredBackends['A-prime'] }
if ($armAssetNames.ContainsKey('A')) { $aArmAsset = [string]$armAssetNames['A'] }
if ($armAssetNames.ContainsKey('A-prime')) { $aPrimeArmAsset = [string]$armAssetNames['A-prime'] }

# The arm entries are IN-MEMORY `[ordered]@{}` dictionaries: read them through
# `Get-DictValue`, never a `PSObject.Properties` chain (PS 5.1 exposes only an
# OrderedDictionary's CLR properties there) and never a dot chain.
$aMedian = $null
$aWorst = $null
$aTtftMedian = $null
$aPrimeMedian = $null
$aPrimeBest = $null
$aPrimeTtftMedian = $null
if ($null -ne $aArmEntry) {
  $aSpread = Get-DictValue $aArmEntry 'spread'
  $aDecodeSpread = Get-DictValue $aSpread 'decodeTokPerSec'
  $aTtftSpread = Get-DictValue $aSpread 'ttftMicros'
  $aMedian = Get-DictValue $aDecodeSpread 'median'
  $aWorst = Get-DictValue $aDecodeSpread 'min'
  $aTtftMedian = Get-DictValue $aTtftSpread 'median'
}
if ($null -ne $aPrimeArmEntry) {
  $aPrimeSpread = Get-DictValue $aPrimeArmEntry 'spread'
  $aPrimeDecodeSpread = Get-DictValue $aPrimeSpread 'decodeTokPerSec'
  $aPrimeTtftSpread = Get-DictValue $aPrimeSpread 'ttftMicros'
  $aPrimeMedian = Get-DictValue $aPrimeDecodeSpread 'median'
  $aPrimeBest = Get-DictValue $aPrimeDecodeSpread 'max'
  $aPrimeTtftMedian = Get-DictValue $aPrimeTtftSpread 'median'
}

# Arm validity: the arm's OWN banner names its family and its device, and the arm
# recorded at least three repeats with a positive ttft AND decode. A CUDA arm that
# observed `cpu` with an empty `usingDevice` (#3281's exact defect) is INVALID - its
# numbers are never read into a comparison.
$cudaProblems = @()
$vulkanProblems = @()
$cudaPositives = 0
$vulkanPositives = 0
if ($null -ne $aArmEntry) {
  foreach ($repeat in @(Get-DictValue $aArmEntry 'repeats')) {
    if ($null -eq $repeat) { continue }
    $ttft = Get-DictValue $repeat 'ttftMicros'
    $rate = Get-DictValue $repeat 'decodeTokPerSec'
    if ($null -ne $ttft -and $null -ne $rate -and [double]$ttft -gt 0 -and [double]$rate -gt 0) { $cudaPositives++ }
  }
}
if ($null -ne $aPrimeArmEntry) {
  foreach ($repeat in @(Get-DictValue $aPrimeArmEntry 'repeats')) {
    if ($null -eq $repeat) { continue }
    $ttft = Get-DictValue $repeat 'ttftMicros'
    $rate = Get-DictValue $repeat 'decodeTokPerSec'
    if ($null -ne $ttft -and $null -ne $rate -and [double]$ttft -gt 0 -and [double]$rate -gt 0) { $vulkanPositives++ }
  }
}
if ($aObserved -ne 'cuda') {
  $cudaProblems += ('its own banner observed "' +
    $(if ([string]::IsNullOrWhiteSpace($aObserved)) { 'nothing' } else { $aObserved }) +
    '" where CG-1 needs "cuda"')
}
if (-not $aUsingDevice.StartsWith('CUDA0')) {
  $cudaProblems += ('its own banner reports usingDevice "' + $aUsingDevice + '" where CG-1 needs a device starting "CUDA0"')
}
if ($cudaPositives -lt 3) {
  $cudaProblems += ('it recorded ' + $cudaPositives + ' repeat(s) with a positive ttft and decode where CG-1 needs at least 3')
}
if ($aPrimeObserved -ne 'vulkan') {
  $vulkanProblems += ('its own banner observed "' +
    $(if ([string]::IsNullOrWhiteSpace($aPrimeObserved)) { 'nothing' } else { $aPrimeObserved }) +
    '" where CG-1 needs "vulkan"')
}
if (-not $aPrimeUsingDevice.StartsWith('Vulkan0')) {
  $vulkanProblems += ('its own banner reports usingDevice "' + $aPrimeUsingDevice + '" where CG-1 needs a device starting "Vulkan0"')
}
if ($vulkanPositives -lt 3) {
  $vulkanProblems += ('it recorded ' + $vulkanPositives + ' repeat(s) with a positive ttft and decode where CG-1 needs at least 3')
}
$cudaArmValid = ($cudaProblems.Count -eq 0)
$vulkanArmValid = ($vulkanProblems.Count -eq 0)
$armsValid = ($cudaArmValid -and $vulkanArmValid)

# The gate's numbers. `decodeRatio` is cuda/vulkan (the CG-1 direction); `ttftRatio`
# is vulkan/cuda and is RECORDED, never gating (LR-4's discipline, mirrored).
$decodeRatio = $null
if ($null -ne $aMedian -and $null -ne $aPrimeMedian -and [double]$aPrimeMedian -gt 0) {
  $decodeRatio = Round3 ([double]$aMedian / [double]$aPrimeMedian)
}
$spreadsCleared = $null
if ($null -ne $aWorst -and $null -ne $aPrimeBest) {
  $spreadsCleared = ([double]$aWorst -gt [double]$aPrimeBest)
}
$ttftRatio = $null
if ($null -ne $aTtftMedian -and $null -ne $aPrimeTtftMedian -and [double]$aTtftMedian -gt 0) {
  $ttftRatio = Round3 ([double]$aPrimeTtftMedian / [double]$aTtftMedian)
}

# The verdict: total, no third state. Blocked is checked FIRST, so an invalid arm can
# never contribute a number to a comparison.
$cudaGateVerdict = 'blocked'
if ($armsValid) {
  if ($null -ne $decodeRatio -and [double]$decodeRatio -ge $cudaGateThreshold -and $spreadsCleared -eq $true) {
    $cudaGateVerdict = 'open'
  } else {
    $cudaGateVerdict = 'cancel'
  }
}

$hostOsName = [string](Get-Field (Get-Field $measuredAt 'host') 'os')
$hostCpuName = ([string](Get-Field (Get-Field $measuredAt 'host') 'cpu')).Trim()
$hostEnvironment = ('the measured host (' + $hostOsName + ', ' + $hostCpuName + ')')
$aObservedText = $(if ([string]::IsNullOrWhiteSpace($aObserved)) { 'nothing' } else { $aObserved })
$aPrimeObservedText = $(if ([string]::IsNullOrWhiteSpace($aPrimeObserved)) { 'nothing' } else { $aPrimeObserved })
$armSides = ('A (' + (Format-Value $aArmAsset) + ') observed ' + $aObservedText + ' on "' + $aUsingDevice +
  '" at median ' + (Format-Value $aMedian) + ' tok/s against A-prime (' + (Format-Value $aPrimeArmAsset) +
  ') observed ' + $aPrimeObservedText + ' on "' + $aPrimeUsingDevice + '" at median ' +
  (Format-Value $aPrimeMedian) + ' tok/s, measured on ' + $hostEnvironment)
$externalArmClause = (' The CUDA arm is an EXTERNAL prebuilt reference runtime, obtained separately from Fredo: ' +
  'it is never an installer dependency and it is never linked into fredo.exe, and Vulkan remains the only GPU ' +
  'inference backend Fredo compiles and ships.')

if ($cudaGateVerdict -eq 'blocked') {
  $blockedParts = @()
  if (-not $cudaArmValid) { $blockedParts += ('arm A ' + ($cudaProblems -join '; ')) }
  if (-not $vulkanArmValid) { $blockedParts += ('arm A-prime ' + ($vulkanProblems -join '; ')) }
  $cudaGateStatement = ('CG-1 is BLOCKED: ' + ($blockedParts -join ' and ') +
    '. The comparison is therefore NOT made: every observed field is null, no decode and no TTFT number is ' +
    'claimed for the invalid arm, and the arm''s own tool text and DLL inventory are recorded in its blocked ' +
    'entry. The pack question stays open rather than settled.' + $externalArmClause)
} elseif ($cudaGateVerdict -eq 'cancel') {
  $cancelLegs = @()
  if ($null -eq $decodeRatio) {
    $cancelLegs += 'the median decode ratio could not be computed from the two medians'
  } elseif ([double]$decodeRatio -lt $cudaGateThreshold) {
    $cancelLegs += ('the median decode ratio ' + (Format-Value $decodeRatio) + 'x (CUDA/vulkan) is below the ' +
      $cudaGateThreshold + ' threshold')
  }
  if ($spreadsCleared -ne $true) {
    $cancelLegs += ('the CUDA arm''s worst repeat (' + (Format-Value $aWorst) +
      ') does not strictly exceed the Vulkan arm''s best (' + (Format-Value $aPrimeBest) +
      '), so the difference sits inside the worst-beats-best noise band')
  }
  $cudaGateStatement = ('CG-1 CANCELS the pack: both arms are valid (' + $armSides + '), but ' +
    ($cancelLegs -join ' and ') + '. The pack is cancelled and the issue closes with this record; TTFT is ' +
    'recorded and never gating.' + $externalArmClause)
} else {
  $cudaGateStatement = ('CG-1 OPENS the pack track: both arms are valid (' + $armSides +
    '), the median decode ratio ' + (Format-Value $decodeRatio) + 'x (CUDA/vulkan) is at or above the ' +
    $cudaGateThreshold + ' threshold, and the CUDA arm''s worst repeat (' + (Format-Value $aWorst) +
    ') strictly exceeds the Vulkan arm''s best (' + (Format-Value $aPrimeBest) +
    ') - so the comparison clears the worst-beats-best noise band. TTFT ratio ' + (Format-Value $ttftRatio) +
    'x is recorded and never gates.' + $externalArmClause)
}

# ---------------------------------------------------------------------------
# Contract D (Spec #3282 ST-2) - the arms' COMPARABILITY, judged once.
#
# The id was re-cut from its old "inversion" spelling to `cuda-vulkan-comparability`
# because #3281's sentence asserted a CUDA-vs-Vulkan answer from a CPU-vs-Vulkan pair;
# that sentence is FALSE once a real CUDA arm exists, so the id and the vocabulary move
# together. Statuses (total):
#   attributed-to-backend  both arms observed DIFFERENT families and neither
#                          contradicts its declaration - the comparison CG-1 needs
#   explained             they differ because at least one CONTRADICTS its own
#                          declaration (#3281's meaning: the variable that moved is
#                          not the one the asset pins)
#   bounded               either observation is unknown, or both agree: no backend
#                          difference is attributable
# ---------------------------------------------------------------------------
$bothFamiliesKnown = ($aObserved -ne '' -and $aObserved -ne 'unknown' -and
  $aPrimeObserved -ne '' -and $aPrimeObserved -ne 'unknown')
$aContradicts = ($aDeclared -ne '' -and $aObserved -ne '' -and $aObserved -ne 'unknown' -and
  $aObserved -ne (Get-DeclaredFamily $aDeclared))
$aPrimeContradicts = ($aPrimeDeclared -ne '' -and $aPrimeObserved -ne '' -and $aPrimeObserved -ne 'unknown' -and
  $aPrimeObserved -ne (Get-DeclaredFamily $aPrimeDeclared))
if ($bothFamiliesKnown -and $aObserved -ne $aPrimeObserved) {
  if ($aContradicts -or $aPrimeContradicts) {
    $comparabilityStatus = 'explained'
  } else {
    $comparabilityStatus = 'attributed-to-backend'
  }
} else {
  $comparabilityStatus = 'bounded'
}
if ($comparabilityStatus -eq 'attributed-to-backend') {
  $comparabilityStatement = ('A (' + (Format-Value $aArmAsset) + ') observed ' + $aObserved + ' and A-prime (' +
    (Format-Value $aPrimeArmAsset) + ') observed ' + $aPrimeObserved + ' on ' + $hostEnvironment +
    ': both arms ran on the backend family their asset pins, so the ' + (Format-Value $decodeRatio) +
    'x median decode difference (' + (Format-Value $aMedian) + ' vs ' + (Format-Value $aPrimeMedian) +
    ' tok/s, CUDA/vulkan) is an arm-level CUDA-vs-Vulkan reading of those two b10689 assets.' + $externalArmClause)
} elseif ($comparabilityStatus -eq 'explained') {
  $comparabilityStatement = ('A (' + (Format-Value $aArmAsset) + ') was declared ' +
    $(if ([string]::IsNullOrWhiteSpace($aDeclared)) { 'with no declared backend' } else { $aDeclared }) +
    ' and observed ' + $aObservedText + ', A-prime (' + (Format-Value $aPrimeArmAsset) + ') was declared ' +
    $(if ([string]::IsNullOrWhiteSpace($aPrimeDeclared)) { 'with no declared backend' } else { $aPrimeDeclared }) +
    ' and observed ' + $aPrimeObservedText + ': at least one arm CONTRADICTS its own declaration, so the ' +
    (Format-Value $decodeRatio) + 'x median decode difference (' + (Format-Value $aMedian) + ' vs ' +
    (Format-Value $aPrimeMedian) + ' tok/s) is a ' + $aObservedText + '-vs-' + $aPrimeObservedText +
    ' difference and NOT a CUDA-vs-Vulkan reading.')
} else {
  $comparabilityStatement = ('the two arms do not report two known, differing backends (A observed ' +
    $aObservedText + ', A-prime observed ' + $aPrimeObservedText + '), so the ' +
    (Format-Value $decodeRatio) + 'x median decode difference (' + (Format-Value $aMedian) + ' vs ' +
    (Format-Value $aPrimeMedian) + ' tok/s) is recorded as measured and is NOT attributable to a backend.')
}
$reconciliationEntries = @([ordered]@{
  id        = 'cuda-vulkan-comparability'
  status    = $comparabilityStatus
  statement = $comparabilityStatement
  arms      = [ordered]@{
    A         = [ordered]@{ declared = $(if ([string]::IsNullOrWhiteSpace($aDeclared)) { $null } else { $aDeclared }); observed = $(if ([string]::IsNullOrWhiteSpace($aObserved)) { $null } else { $aObserved }); decodeTokPerSec = $aMedian }
    'A-prime' = [ordered]@{ declared = $(if ([string]::IsNullOrWhiteSpace($aPrimeDeclared)) { $null } else { $aPrimeDeclared }); observed = $(if ([string]::IsNullOrWhiteSpace($aPrimeObserved)) { $null } else { $aPrimeObserved }); decodeTokPerSec = $aPrimeMedian }
  }
})

# The record block. When the verdict is `blocked`, EVERY observed field stays null
# (a blocked arm carries no number); a derived number is never written before the
# verdict that licenses it.
$cudaGateObserved = [ordered]@{
  cudaMedianDecodeTokPerSec   = $null
  vulkanMedianDecodeTokPerSec = $null
  decodeRatio                 = $null
  cudaWorstDecodeTokPerSec    = $null
  vulkanBestDecodeTokPerSec   = $null
  spreadsCleared              = $null
  ttftRatio                   = $null
}
if ($cudaGateVerdict -ne 'blocked') {
  $cudaGateObserved['cudaMedianDecodeTokPerSec'] = $aMedian
  $cudaGateObserved['vulkanMedianDecodeTokPerSec'] = $aPrimeMedian
  $cudaGateObserved['decodeRatio'] = $decodeRatio
  $cudaGateObserved['cudaWorstDecodeTokPerSec'] = $aWorst
  $cudaGateObserved['vulkanBestDecodeTokPerSec'] = $aPrimeBest
  $cudaGateObserved['spreadsCleared'] = $spreadsCleared
  $cudaGateObserved['ttftRatio'] = $ttftRatio
}
$cudaGate = [ordered]@{
  rule          = $cudaGateRule
  threshold     = $cudaGateThreshold
  ruleCommit    = $RuleCommit
  ruleStatement = $cudaGateRuleStatement
  validity      = [ordered]@{
    cudaArmObserved   = $(if ([string]::IsNullOrWhiteSpace($aObserved)) { $null } else { $aObserved })
    vulkanArmObserved = $(if ([string]::IsNullOrWhiteSpace($aPrimeObserved)) { $null } else { $aPrimeObserved })
    armsValid         = $armsValid
  }
  observed      = $cudaGateObserved
  verdict       = $cudaGateVerdict
  statement     = $cudaGateStatement
}

# ---------------------------------------------------------------------------
# buildDrift - a b10901 Vulkan sidecar runtime that nothing in this spec stages
# ---------------------------------------------------------------------------
$buildDriftReason = ('no b10901 Vulkan sidecar runtime is staged by any committed runner: the sidecar was retired ' +
  'by Spec #3148 and no script in this spec downloads b10901, so the b10689 -> b10901 build-drift comparison has ' +
  'no measured input. The build ids are recorded in runtimes[]; no number is claimed for the drift.')

# ---------------------------------------------------------------------------
# The confirmation run (folded only when it exists AND is lever-free)
# ---------------------------------------------------------------------------
$confirmationBlock = $null
if (Test-Path -LiteralPath $confirmationDir -PathType Container) {
  $confirmationRepeats = @()
  $confirmTtft = @()
  $confirmDecode = @()
  $confirmationEffectiveList = @()
  # The confirmation's OWN configuration, captured from the raw reports (F-c). The
  # winner rung's config carries the levers that DROVE that rung; the confirmation
  # ran lever-free, and the block must say so from its own data, not the winner's.
  $confirmationConfig = $null
  $winnerConfigEffective = Get-Field $winnerReading.engineConfig 'effective'
  for ($repeat = 1; $repeat -le $repeatCount; $repeat++) {
    $path = Join-Path $confirmationDir ('repeat-' + $repeat + '.json')
    $report = Read-JsonFile -Path $path -What ('confirmation report repeat ' + $repeat)
    $config = Get-Field $report 'engineConfig'
    if ($null -eq $config) { Fail ('confirmation repeat ' + $repeat + ' carries no engineConfig') }
    if ($repeat -eq 1) { $confirmationConfig = $config }
    $sources = @(Get-Field $config 'leverSource')
    $nonEmpty = @()
    foreach ($value in $sources) {
      if ($null -ne $value -and -not [string]::IsNullOrWhiteSpace([string]$value)) { $nonEmpty += [string]$value }
    }
    if ($nonEmpty.Count -gt 0) {
      Fail ('confirmation repeat ' + $repeat + ' reports a NON-EMPTY leverSource (' + ($nonEmpty -join ', ') +
        '); a levered run must never be folded into shippedDefault')
    }
    $effective = Get-Field $config 'effective'
    foreach ($axis in @('decodePath', 'draftDepth', 'mmap', 'ubatch', 'gpuLayers', 'modelLayers')) {
      $observed = Get-Field $effective $axis
      $expected = Get-Field $winnerConfigEffective $axis
      if ([string]$observed -ne [string]$expected) {
        Fail ('confirmation repeat ' + $repeat + ' reports effective.' + $axis + ' = ' + (Format-Value $observed) +
          ' where the recorded winner ' + $winner + ' ran ' + (Format-Value $expected) +
          '; identity, not proximity')
      }
    }
    $confirmationEffectiveList += $effective
    $records = @(Get-Field $report 'fixtures')
    if ($records.Count -ne $fixtureCount) {
      Fail ('confirmation repeat ' + $repeat + ' scored ' + $records.Count + ' fixtures where the baseline declares ' + $fixtureCount)
    }
    $sumTtft = 0.0
    $sumCompletion = 0.0
    $sumDecode = 0.0
    foreach ($record in $records) {
      $sumTtft += [double](Get-Field $record 'ttftMicros')
      $sumCompletion += [double](Get-Field $record 'completionTokens')
      $sumDecode += [double](Get-Field $record 'decodeMicros')
    }
    if ($sumDecode -eq 0) { Fail ('confirmation repeat ' + $repeat + ' carries a zero decodeMicros denominator') }
    $confirmTtft += $sumTtft
    $confirmDecode += (Round3 ($sumCompletion / ($sumDecode / 1000000.0)))
    $confirmationRepeats += [ordered]@{
      repeat          = $repeat
      ttftMicros      = [int64]$sumTtft
      decodeTokPerSec = (Round3 ($sumCompletion / ($sumDecode / 1000000.0)))
      leverSource     = @()
    }
  }
  # The block-level config must be the run's own and must agree with every repeat
  # (the exact QA-22 defect: a block that contradicts its own repeats).
  if ($null -eq $confirmationConfig) {
    Fail 'the confirmation reports yielded no engineConfig to fold into the block'
  }
  $blockSources = @(Get-Field $confirmationConfig 'leverSource')
  $blockNonEmpty = @()
  foreach ($value in $blockSources) {
    if ($null -ne $value -and -not [string]::IsNullOrWhiteSpace([string]$value)) { $blockNonEmpty += [string]$value }
  }
  if ($blockNonEmpty.Count -gt 0) {
    Fail ('the folded confirmation engineConfig carries a NON-EMPTY leverSource (' + ($blockNonEmpty -join ', ') +
      ') while every repeat reports []; the block would contradict its own repeats')
  }
  $blockEffective = Get-Field $confirmationConfig 'effective'
  for ($index = 0; $index -lt $confirmationEffectiveList.Count; $index++) {
    foreach ($axis in @('decodePath', 'draftDepth', 'mmap', 'ubatch', 'gpuLayers', 'modelLayers')) {
      $blockValue = [string](Get-Field $blockEffective $axis)
      $repeatValue = [string](Get-Field $confirmationEffectiveList[$index] $axis)
      if ($blockValue -ne $repeatValue) {
        Fail ('the folded confirmation engineConfig effective.' + $axis + ' = ' + (Format-Value $blockValue) +
          ' where repeat ' + ($index + 1) + ' reports ' + (Format-Value $repeatValue) +
          '; the block must be the run''s own configuration')
      }
    }
  }
  [void](Read-Identity -Name 'confirmation')
  $confirmationBinary = Get-Field $confirmationIdentity 'binary'
  $confirmationBlock = [ordered]@{
    status       = 'measured'
    basis        = 'no FREDO_COMPANION_TEST_* variable set; the shipped configuration only'
    provenance   = [ordered]@{
      testedCommit     = [string](Get-Field $confirmationIdentity 'testedCommit')
      measuredAtUtc    = [string](Get-Field $confirmationIdentity 'measuredAtUtc')
      workingTreeClean = [bool](Get-Field $confirmationIdentity 'workingTreeClean')
      binary           = [ordered]@{
        path   = [string](Get-Field $confirmationBinary 'path')
        bytes  = [int64](Get-Field $confirmationBinary 'bytes')
        sha256 = [string](Get-Field $confirmationBinary 'sha256')
      }
      source           = [string](Get-Field $confirmationIdentity 'source')
      modelsDir        = [string](Get-Field $confirmationIdentity 'modelsDir')
      repeatCount      = [int](Get-Field $confirmationIdentity 'repeatCount')
    }
    engineConfig = $confirmationConfig
    repeats      = $confirmationRepeats
    spread       = [ordered]@{
      ttftMicros      = (Get-Spread -Values $confirmTtft -Name 'ttftMicros')
      decodeTokPerSec = (Get-Spread -Values $confirmDecode -Name 'decodeTokPerSec')
    }
    vsShipped    = [ordered]@{
      decodeTokPerSec = (Round3 ([double](Get-Spread -Values $confirmDecode -Name 'x').median - [double]$shipped.spread.decodeTokPerSec.median))
      percent         = $(if ([double]$shipped.spread.decodeTokPerSec.median -ne 0) {
        Round3 ((([double](Get-Spread -Values $confirmDecode -Name 'x').median - [double]$shipped.spread.decodeTokPerSec.median) /
          [double]$shipped.spread.decodeTokPerSec.median) * 100.0) } else { $null })
      ttftMicros      = [int64]([double](Get-Spread -Values $confirmTtft -Name 'x').median - [double]$shipped.spread.ttftMicros.median)
      comparator      = [ordered]@{
        rung          = 'R0-shipped'
        testedCommit  = $measuredTip
        measuredAtUtc = $measuredAtUtc
        statement     = ('the confirmation run was measured at ' + [string](Get-Field $confirmationIdentity 'testedCommit') +
          ' where the R0-shipped baseline was measured at ' + $measuredTip +
          '; the headline therefore spans a build/session change, and the ladder''s isolated lever effect is the rung''s deltaVsPrevious.')
      }
    }
  }
}

# ---------------------------------------------------------------------------
# ST-302 / 2d: the winner caveat is DERIVED from the winner rung and its
# predecessor's spread, never a typed sentence (reconciliation 6).
# ---------------------------------------------------------------------------
$winnerIndex = [array]::IndexOf($rungOrder, $winner)
$winnerPreviousRung = $null
$winnerIncrement = $null
$winnerIncrementPercent = $null
$winnerInsideBand = $null
if ($winnerIndex -gt 0) {
  $winnerPreviousRung = $rungOrder[$winnerIndex - 1]
  $previousReading = $rungReadings[$winnerPreviousRung]
  $winnerMedian = [double]$winnerReading.spread.decodeTokPerSec.median
  $previousMedian = [double]$previousReading.spread.decodeTokPerSec.median
  $winnerIncrement = Round3 ($winnerMedian - $previousMedian)
  if ($previousMedian -ne 0) {
    $winnerIncrementPercent = Round3 ((($winnerMedian - $previousMedian) / $previousMedian) * 100.0)
  }
  $winnerInsideBand = ([double]$winnerReading.spread.decodeTokPerSec.min -le [double]$previousReading.spread.decodeTokPerSec.max)
}
if ($null -eq $winnerPreviousRung) {
  $winnerCaveatStatement = ('the winner is the baseline rung ' + $winner + ', so there is no previous rung to caveat.')
} else {
  $bandClause = 'sits inside the worst-beats-best noise band'
  $bandVerb = 'does not exceed'
  if (-not $winnerInsideBand) {
    $bandClause = 'clears the worst-beats-best noise band'
    $bandVerb = 'exceeds'
  }
  $winnerCaveatStatement = ('shipping ' + $winner + ' over ' + $winnerPreviousRung +
    ' is LR-3''s median outcome, not a separately established win: the median moved ' + $winnerIncrement +
    ' tok/s (' + $winnerIncrementPercent + '%) and the winner''s worst repeat (' +
    $winnerReading.spread.decodeTokPerSec.min + ') ' + $bandVerb + ' ' + $winnerPreviousRung +
    '''s best (' + $rungReadings[$winnerPreviousRung].spread.decodeTokPerSec.max + '), so the increment ' +
    $bandClause + '.')
}
$winnerCaveat = [ordered]@{
  previousRung               = $winnerPreviousRung
  incrementTokPerSec         = $winnerIncrement
  incrementPercent           = $winnerIncrementPercent
  insideWorstBeatsBestBand   = $winnerInsideBand
  statement                  = $winnerCaveatStatement
}

# ---------------------------------------------------------------------------
# The record
# ---------------------------------------------------------------------------
$ladderRungs = @()
foreach ($rung in $rungOrder) {
  $reading = $rungReadings[$rung]
  $ladderRungs += [ordered]@{
    id                  = $reading.id
    levers              = $reading.levers
    status              = $reading.status
    engineConfig        = $reading.engineConfig
    repeats             = $reading.repeats
    spread              = $reading.spread
    deltaVsPrevious     = $reading.deltaVsPrevious
    deltaVsShipped      = $reading.deltaVsShipped
    fixtureScore        = $reading.fixtureScore
    eligible            = $reading.eligible
    ineligibilityReason = $reading.ineligibilityReason
  }
}

# The HEADLINE provenance pair is the REFERENCE ARMS run's own identity (arms-run.json): the arms
# were re-run at a different commit, so inheriting the ladder's stamp here would be false (and
# would place the CG-1 rule after the reading it judges). The ladder's pair is kept beside it and
# each pair NAMES the block it covers, so neither claims to settle both runs. `$measuredTip` and
# `$measuredAtUtc` keep their LADDER meaning - the confirmation comparator at
# `decision.shippedDefault.confirmationRun.vsShipped.comparator` is a ladder-vs-confirmation
# comparison and is deliberately untouched.
$record = [ordered]@{
  schemaVersion = 2
  issue         = 3281
  provenance    = [ordered]@{
    testedCommit        = $armsRunTestedCommit
    measuredAtUtc       = $armsRunMeasuredAtUtc
    ladderTestedCommit  = $measuredTip
    ladderMeasuredAtUtc = $measuredAtUtc
    appliesTo           = ('testedCommit / measuredAtUtc cover the REFERENCE ARMS A / A-prime ' +
      '(arms[A], arms[A-prime], runtimes[A], runtimes[A-prime], decision.cudaGate) and come from ' +
      'arms-run.json; ladderTestedCommit / ladderMeasuredAtUtc cover the decode ladder rungs ' +
      'R0-shipped..R4-reduced-layers and arm B (ladder.rungs, arms[B], runtimes[B], ' +
      'decision.winner) and come from measured-at.json')
    host          = (Get-Field $measuredAt 'host')
    repeatCount   = $repeatCount
    basis         = [ordered]@{
      armPrompt       = 'the committed text-chat fixture turn (seed 101) for arm B / the in-process ladder'
      referencePrompt = [ordered]@{
        source = $referenceJsonPath
        path   = $referenceJsonPath
        text   = $referencePrompt
        nPredict = [int]$referenceNPredict
        seed     = [int]$referenceSeed
      }
      ttft    = ('B / ladder: SUM of per-fixture ttftMicros over the committed fixture set (the engine''s own ' +
        'clock, prompt preparation -> first released token), milliseconds = micros / 1000. ' +
        'A / A-prime: timings.prompt_ms * 1000 from the /completion response.')
      decode  = ('B / ladder: SUM(completionTokens) / (SUM(decodeMicros) / 1e6) - pooled SUMS, never a mean of ' +
        'ratios. A / A-prime: timings.predicted_per_second.')
      template = ('B renders the chat template over the fixture turn; A / A-prime receive the raw ' +
        'referencePromptText. The difference is a property of the runtimes and is recorded here, not hidden.')
    }
    # APPEND-ONLY attribution (Spec #3282 ST-2). The record is #3281's single artifact
    # - `issue` stays 3281 so the ladder is never misattributed - and every later
    # extension names itself here, with the commit that introduced its rule and the
    # field it added. This round adds exactly one entry.
    extendedBy    = @([ordered]@{
      issue       = 3282
      ruleCommit  = $RuleCommit
      addedFields = @('decision.cudaGate')
    })
  }
  referenceBat  = $referenceBatBlock
  runtimes      = @($runtimeEntries)
  reconciliations = @($reconciliationEntries)
  model         = $modelBlock
  arms          = @($orderedArms)
  ladder        = [ordered]@{
    order       = @($rungOrder)
    fixtureSet  = [ordered]@{
      source = $Baseline
      ids    = @($fixtureIds)
      seeds  = @($fixtureSeeds)
    }
    rungs       = @($ladderRungs)
  }
  buildDrift    = [ordered]@{
    from          = 'b10689'
    to            = 'b10901'
    toInProcess   = ('llama.cpp ' + $llamaCppSourceTag + ' (llama-cpp-sys-4 ' + $sysVersion + ')')
    status        = 'blocked'
    blockedReason = $buildDriftReason
  }
  decision      = [ordered]@{
    rule          = 'LR-1..LR-7'
    eligibleRungs = @($eligibleRungs)
    winner        = $winner
    winnerReason  = $winnerReason
    winnerCaveat  = $winnerCaveat
    economics     = $economics
    shippedDefault = [ordered]@{
      decodePath      = $winnerDecodePath
      draftDepth      = $(if ($null -eq $winnerDraftDepth) { $null } else { [int64]$winnerDraftDepth })
      winner          = $winner
      confirmationRun = $confirmationBlock
    }
    # The ONLY additive decision surface (Spec #3282 ST-2). Every #3281 decision field
    # above is byte-stable for the same inputs; this block never mutates the ladder
    # decision, it only judges the two reference arms.
    cudaGate      = $cudaGate
  }
  blocked       = @($blockedEntries)
}

Write-JsonFile -Record $record -Path $OutPath

Emit ('WINNER: ' + $winner + ' (' + $rungReadings[$winner].spread.decodeTokPerSec.median + ' tok/s, ' +
  $rungReadings[$winner].spread.decodeTokPerSec.min + '/' + $rungReadings[$winner].spread.decodeTokPerSec.max + ')')
Emit ('DECISION ' + $winnerReason)
Emit ('RUNGS ' + ((@($rungOrder) | ForEach-Object {
  $_ + '=' + $rungReadings[$_].spread.decodeTokPerSec.median + ' tok/s' }) -join ' '))
Emit ('ARMS ' + ((@($orderedArms) | ForEach-Object { $_.id + '=' + $_.status }) -join ' '))
Emit ('CUDA-GATE ' + $cudaGateVerdict + ' (rule ' + $cudaGateRule + ', threshold ' + $cudaGateThreshold +
  ', ratio ' + (Format-Value $decodeRatio) + ', armsValid ' + $armsValid + ')')
Emit ('RECORD ' + $OutPath)
exit 0
