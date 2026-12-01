#!/usr/bin/env pwsh
<#
.SYNOPSIS
  Spec #3235 ST-3 -- reduce the committed MTP A/B arm reports into the decision record.

.DESCRIPTION
  Reads `.opencode/tests/companion/mtp-ab/arm-<arm>/repeat-<n>.json` (the
  `fredo companion score --report` output, verbatim), the per-repeat drafter
  identity recorded beside it (`.../identity/<arm>-repeat-<n>.json`, a measured
  size + SHA-256 of the file that was on disk) and the probe reports
  (`.../memory/<drafter>-repeat-<n>.json`), derives every rate FROM THE COUNTERS,
  applies DR-1..DR-7 (the plan's rule, written before the run) and writes
  `.opencode/tests/companion/mtp-ab-decision.json`.

  It never edits a raw report and writes nothing outside
  `.opencode/tests/companion/`.

  DETERMINISTIC: no timestamps, a fixed arm order and fixed rounding, so two
  runs over the same committed reports produce BYTE-IDENTICAL output (the
  reproducibility receipt F-199/F-215 asks for). Every rate is published rounded
  to three decimals and DR-2/DR-3 COMPARE those published values, so a reader
  recomputing from the record reaches the same decision as the generator.

  Derived fields (never scraped from a log line, never typed):
    acceptanceRate   = mtpDraftsAccepted / mtpDraftsProposed
    prefillTokPerSec = promptTokens / (prefillMicros / 1000000)
    decodeTokPerSec  = completionTokens / (decodeMicros / 1000000)
    pooledXxx        = SUM over the six fixtures (sums, never a mean of ratios)

  REFUSALS (exit 2, naming the offender):
    - the arm set is not exactly the five expected arms
    - a missing repeat (an arm with fewer than three reports)
    - an unexpected report shape (a scored run carries total 6 and six fixture
      records; an engine-start refusal is total 0 with the typed detail)
    - an acceptance / prefill / decode rate over a ZERO denominator (G-469)
    - per-arm repeats that disagree about the loaded drafter's size or sha256,
      or that declare a draft depth the arm does not name
    - a fixture whose counters violate the decode loop's structural bounds
      (a counter-corruption guard for the cumulative-snapshot read)

  RULE (DR-1..DR-7, the plan's pre-written rule):
    DR-1 eligibility: six fixtures passed in all three repeats, no engine-start
         refusal, non-zero denominators (ref-nonspec's acceptance is null).
    DR-2 acceptance: pooled acceptance at the median repeat >= the baseline's.
    DR-3 throughput: min(pooled decode over its 3 repeats) STRICTLY exceeds
         max(pooled decode over d2-q4's 3 repeats) -- worst beats best.
    DR-4 no winner: ship d2-q4 (the status quo) with every arm's numbers.
    DR-5 tie-break: higher min pooled decode; within 1% prefer the smaller
         device-free delta; still tied -> the status quo.
    DR-6 prefill is recorded, never gating.
    DR-7 ref-nonspec is reported (the speculative gain), never a candidate.

  NOT CARRIED BY THE REPORT: engine-start wall time (`--report` has no such
  field), so it is absent from the record rather than invented.

.PARAMETER AbRoot
  Override the report root (default: `<script dir>/mtp-ab`).

.EXAMPLE
  powershell -NoProfile -File .opencode/tests/companion/mtp-ab.ps1
#>
param(
  [string]$AbRoot = ""
)

$ErrorActionPreference = 'Stop'

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
if ([string]::IsNullOrWhiteSpace($AbRoot)) { $AbRoot = Join-Path $scriptDir 'mtp-ab' }
$decisionPath = Join-Path $scriptDir 'mtp-ab-decision.json'

function Fail {
  param([string]$Message)
  Write-Output ('REFUSED: ' + $Message)
  exit 2
}

function Round3 {
  param($Value)
  if ($null -eq $Value) { return $null }
  return [math]::Round([double]$Value, 3)
}

function Get-Counter {
  param($Record, [string]$Name)
  if ($null -eq $Record) { return $null }
  $value = $Record.PSObject.Properties[$Name]
  if ($null -eq $value) { return $null }
  if ($null -eq $value.Value) { return $null }
  return [double]$value.Value
}

function Read-JsonFile {
  param([string]$Path, [string]$What)
  if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) {
    Fail ('missing ' + $What + ': ' + $Path)
  }
  $raw = Get-Content -LiteralPath $Path -Raw
  if ([string]::IsNullOrWhiteSpace($raw)) { Fail ('empty ' + $What + ': ' + $Path) }
  return ConvertFrom-Json $raw
}

function Get-Median3 {
  param([double]$A, [double]$B, [double]$C)
  $sorted = @($A, $B, $C) | Sort-Object
  return [double]$sorted[1]
}

# The five arms, in the order the matrix was run. Everything below iterates this
# fixed list, so the output's ordering never depends on the filesystem.
$expectedArms = @('d2-q4', 'd2-q8', 'd4-q4', 'd4-q8', 'ref-nonspec')
$armDepth = @{ 'd2-q4' = 2; 'd2-q8' = 2; 'd4-q4' = 4; 'd4-q8' = 4; 'ref-nonspec' = 2 }
$armDrafterTag = @{ 'd2-q4' = 'q4_0'; 'd2-q8' = 'q8_0'; 'd4-q4' = 'q4_0'; 'd4-q8' = 'q8_0'; 'ref-nonspec' = 'q4_0' }
$armDrafterName = @{ 'd2-q4' = 'Q4_0'; 'd2-q8' = 'Q8_0'; 'd4-q4' = 'Q4_0'; 'd4-q8' = 'Q8_0'; 'ref-nonspec' = 'Q4_0' }
$repeatCount = 3

if (-not (Test-Path -LiteralPath $AbRoot -PathType Container)) {
  Fail ('the report root does not exist: ' + $AbRoot)
}

# --- provenance (the measured tip + revision, recorded by ST-2, never typed here)
$provenance = Read-JsonFile (Join-Path $AbRoot 'measured-at.json') 'provenance record'
if ([string]::IsNullOrWhiteSpace([string]$provenance.measuredTip)) {
  Fail 'the provenance record carries no measuredTip'
}
if ([string]::IsNullOrWhiteSpace([string]$provenance.modelRevision)) {
  Fail 'the provenance record carries no modelRevision'
}
$measuredTip = [string]$provenance.measuredTip
$modelRevision = [string]$provenance.modelRevision
$sequencedAfter = [int]$provenance.sequencedAfter

# --- arm-set check (an arm count other than five is a refusal)
$foundArms = @()
foreach ($dir in (Get-ChildItem -LiteralPath $AbRoot -Directory)) {
  if ($dir.Name -like 'arm-*') { $foundArms += $dir.Name.Substring(4) }
}
$missingArms = @($expectedArms | Where-Object { $foundArms -notcontains $_ })
$extraArms = @($foundArms | Where-Object { $expectedArms -notcontains $_ })
if ($missingArms.Count -gt 0 -or $extraArms.Count -gt 0) {
  Fail ('arm set is not the five expected arms: expected ' + $expectedArms.Count + ' (' + ($expectedArms -join ', ') +
    '); found ' + $foundArms.Count + ' (' + ($foundArms -join ', ') +
    '); missing (' + ($missingArms -join ', ') + '); unexpected (' + ($extraArms -join ', ') + ')')
}

# --- read every arm -----------------------------------------------------------
$armRecords = @{}
foreach ($arm in $expectedArms) {
  $depth = [int]$armDepth[$arm]
  $identityPath1 = Join-Path (Join-Path $AbRoot 'identity') ($arm + '-repeat-1.json')
  $firstIdentity = Read-JsonFile $identityPath1 ('drafter identity for arm ' + $arm + ' repeat 1')

  $repeats = @()
  $fixtureIds = $null
  $allPassed = $true
  $startRefused = $false
  $startDetail = $null

  for ($repeat = 1; $repeat -le $repeatCount; $repeat++) {
    $reportPath = Join-Path (Join-Path $AbRoot ('arm-' + $arm)) ('repeat-' + $repeat + '.json')
    $report = Read-JsonFile $reportPath ('report for arm ' + $arm + ' repeat ' + $repeat)

    # Identity: the drafter file actually on disk for THIS repeat.
    $identityPath = Join-Path (Join-Path $AbRoot 'identity') ($arm + '-repeat-' + $repeat + '.json')
    $identity = Read-JsonFile $identityPath ('drafter identity for arm ' + $arm + ' repeat ' + $repeat)
    foreach ($field in @('drafterBytes', 'drafterSha256', 'drafterPath', 'draftDepth')) {
      if ($null -eq $identity.PSObject.Properties[$field]) {
        Fail ('drafter identity for arm ' + $arm + ' repeat ' + $repeat + ' carries no ' + $field)
      }
    }
    if ([int64]$identity.drafterBytes -ne [int64]$firstIdentity.drafterBytes -or
        [string]$identity.drafterSha256 -ne [string]$firstIdentity.drafterSha256 -or
        [string]$identity.drafterPath -ne [string]$firstIdentity.drafterPath) {
      Fail ('per-arm repeats disagree about the loaded drafter: arm ' + $arm + ' repeat ' + $repeat +
        ' records ' + [string]$identity.drafterPath + ' / ' + [int64]$identity.drafterBytes + ' B / ' +
        [string]$identity.drafterSha256 + ' against repeat 1 ' + [string]$firstIdentity.drafterPath + ' / ' +
        [int64]$firstIdentity.drafterBytes + ' B / ' + [string]$firstIdentity.drafterSha256)
    }
    if ([int]$identity.draftDepth -ne $depth) {
      Fail ('arm ' + $arm + ' repeat ' + $repeat + ' declares draftDepth ' + [int]$identity.draftDepth +
        ' but the arm name requires ' + $depth + ' (a contaminated tree invalidates the cell)')
    }

    # Report shape: a scored run, or the typed engine-start refusal.
    $detail = [string]$report.detail
    $isStartRefusal = $false
    if ($null -ne $report.PSObject.Properties['total'] -and [int]$report.total -eq 0) {
      if ($detail.StartsWith('the companion engine did not start:')) { $isStartRefusal = $true }
    }

    if ($isStartRefusal) {
      $startRefused = $true
      $startDetail = $detail
      $repeats += [ordered]@{
        repeat                 = $repeat
        engineStartRefused     = $true
        detail                 = $detail
        pooledDecodeTokPerSec  = $null
        pooledPrefillTokPerSec = $null
        pooledAcceptance       = $null
        fixtures               = @()
      }
      continue
    }

    if ([string]$report.status -ne 'scored') {
      Fail ('unexpected report shape: arm ' + $arm + ' repeat ' + $repeat + ' carries status "' +
        [string]$report.status + '" (a scored run or a typed engine-start refusal are the only legitimate shapes)')
    }
    if ($null -eq $report.PSObject.Properties['total'] -or [int]$report.total -ne 6) {
      Fail ('unexpected report shape: arm ' + $arm + ' repeat ' + $repeat + ' carries total ' +
        [string]$report.total + ' (expected 6 fixtures)')
    }
    $fixtures = @($report.fixtures)
    if ($fixtures.Count -ne 6) {
      Fail ('unexpected report shape: arm ' + $arm + ' repeat ' + $repeat + ' carries ' + $fixtures.Count +
        ' fixture records (expected 6)')
    }

    $ids = @($fixtures | ForEach-Object { [string]$_.fixtureId })
    if ($null -eq $fixtureIds) {
      $fixtureIds = $ids
    } elseif ((($ids -join '|') -ne ($fixtureIds -join '|'))) {
      Fail ('fixture set differs between repeats: arm ' + $arm + ' repeat ' + $repeat + ' carries (' +
        ($ids -join ', ') + ') against (' + ($fixtureIds -join ', ') + ')')
    }

    $fixtureRows = @()
    $sumProposed = 0.0
    $sumAccepted = 0.0
    $sumPrompt = 0.0
    $sumCompletion = 0.0
    $sumPrefill = 0.0
    $sumDecode = 0.0

    foreach ($fixture in $fixtures) {
      $fixtureId = [string]$fixture.fixtureId
      $proposed = Get-Counter $fixture 'mtpDraftsProposed'
      $accepted = Get-Counter $fixture 'mtpDraftsAccepted'
      $calls = Get-Counter $fixture 'mtpDraftCalls'
      $prompt = Get-Counter $fixture 'promptTokens'
      $completion = Get-Counter $fixture 'completionTokens'
      $prefill = Get-Counter $fixture 'prefillMicros'
      $decode = Get-Counter $fixture 'decodeMicros'

      foreach ($pair in @(@('mtpDraftsProposed', $proposed), @('mtpDraftsAccepted', $accepted),
                          @('mtpDraftCalls', $calls), @('promptTokens', $prompt),
                          @('completionTokens', $completion), @('prefillMicros', $prefill),
                          @('decodeMicros', $decode))) {
        if ($null -eq $pair[1]) {
          Fail ('arm ' + $arm + ' repeat ' + $repeat + ' fixture ' + $fixtureId + ' carries no ' + $pair[0])
        }
      }

      if (-not [bool]$fixture.passed) { $allPassed = $false }

      # --- zero denominators are REFUSALS, never rates (G-469) ---------------
      $acceptanceRate = $null
      if ($proposed -eq 0) {
        if ($arm -ne 'ref-nonspec') {
          Fail ('zero denominator: arm ' + $arm + ' repeat ' + $repeat + ' fixture ' + $fixtureId +
            ' has mtpDraftsProposed = 0, so no acceptance rate exists over it')
        }
      } else {
        $acceptanceRate = $accepted / $proposed
      }
      if ($prefill -eq 0) {
        Fail ('zero denominator: arm ' + $arm + ' repeat ' + $repeat + ' fixture ' + $fixtureId +
          ' has prefillMicros = 0, so no prefill rate exists over it')
      }
      if ($decode -eq 0) {
        Fail ('zero denominator: arm ' + $arm + ' repeat ' + $repeat + ' fixture ' + $fixtureId +
          ' has decodeMicros = 0, so no decode rate exists over it')
      }

      # --- counter-corruption guard -----------------------------------------
      # The counters are the delta of a process-cumulative snapshot
      # (runner.rs::mtp_snapshot). A read that catches the not-yet-republished
      # snapshot yields the (0,0,0) sentinel; a read that catches it only at the
      # before-point inflates the delta. Both break the decode loop's own bounds.
      if ($calls -gt $completion) {
        Fail ('counter corruption: arm ' + $arm + ' repeat ' + $repeat + ' fixture ' + $fixtureId +
          ' records mtpDraftCalls ' + $calls + ' over completionTokens ' + $completion +
          ' (one draft call per generated step at most)')
      }
      if ($accepted -gt $proposed) {
        Fail ('counter corruption: arm ' + $arm + ' repeat ' + $repeat + ' fixture ' + $fixtureId +
          ' records mtpDraftsAccepted ' + $accepted + ' over mtpDraftsProposed ' + $proposed)
      }
      if ($proposed -gt ($calls * $depth)) {
        Fail ('counter corruption: arm ' + $arm + ' repeat ' + $repeat + ' fixture ' + $fixtureId +
          ' records mtpDraftsProposed ' + $proposed + ' over ' + $calls + ' calls at depth ' + $depth)
      }

      $prefillTokPerSec = $prompt / ($prefill / 1000000.0)
      $decodeTokPerSec = $completion / ($decode / 1000000.0)

      $fixtureRows += [ordered]@{
        fixtureId        = $fixtureId
        passed           = [bool]$fixture.passed
        seed             = [int]$fixture.seed
        promptTokens     = [int64]$prompt
        completionTokens = [int64]$completion
        prefillMicros    = [int64]$prefill
        decodeMicros     = [int64]$decode
        draftsProposed   = [int64]$proposed
        draftsAccepted   = [int64]$accepted
        draftCalls       = [int64]$calls
        acceptanceRate   = Round3 $acceptanceRate
        prefillTokPerSec = Round3 $prefillTokPerSec
        decodeTokPerSec  = Round3 $decodeTokPerSec
      }

      $sumProposed += $proposed
      $sumAccepted += $accepted
      $sumPrompt += $prompt
      $sumCompletion += $completion
      $sumPrefill += $prefill
      $sumDecode += $decode
    }

    $pooledAcceptance = $null
    if ($sumProposed -gt 0) { $pooledAcceptance = $sumAccepted / $sumProposed }

    $repeats += [ordered]@{
      repeat                 = $repeat
      pooledDecodeTokPerSec  = Round3 ($sumCompletion / ($sumDecode / 1000000.0))
      pooledPrefillTokPerSec = Round3 ($sumPrompt / ($sumPrefill / 1000000.0))
      pooledAcceptance       = Round3 $pooledAcceptance
      pooledDraftsProposed   = [int64]$sumProposed
      pooledDraftsAccepted   = [int64]$sumAccepted
      fixtures               = $fixtureRows
    }
  }

  # --- device-free memory for this arm's drafter (L-MEM-A, with the G-469 refusal)
  $probeTag = [string]$armDrafterTag[$arm]
  $probeDeviceName = $null
  $probeBackend = $null
  $probeBackendMode = $null
  $probeGpuLayers = $null
  $freeReadings = @()
  $freeReasons = @()
  for ($repeat = 1; $repeat -le $repeatCount; $repeat++) {
    $probePath = Join-Path (Join-Path $AbRoot 'memory') ($probeTag + '-repeat-' + $repeat + '.json')
    $probe = Read-JsonFile $probePath ('probe report ' + $probeTag + ' repeat ' + $repeat)
    $reason = $null
    $free = $null
    $total = $null
    if (-not [bool]$probe.success) {
      $reason = 'the probe did not succeed'
    } elseif ([string]$probe.backend -eq 'cpu') {
      $reason = 'the resolved backend was CPU (a CPU reading is not comparable with the GPU arms)'
    } else {
      $subject = $null
      foreach ($device in @($probe.devices)) {
        if ([string]$device.deviceType -ne 'cpu') { $subject = $device; break }
      }
      if ($null -eq $subject) {
        $reason = 'the probe reported no non-CPU device'
      } elseif ([double]$subject.memoryFreeBytes -le 0) {
        $reason = 'the subject device reported memoryFreeBytes = 0 (an empty reading, never a zero delta)'
      } else {
        $free = [double]$subject.memoryFreeBytes
        $total = [double]$subject.memoryTotalBytes
        $probeDeviceName = [string]$subject.name
        $probeBackend = [string]$probe.backend
        $probeBackendMode = [string]$probe.backendMode
        $probeGpuLayers = [string]$probe.gpuLayers
      }
    }
    if ($null -ne $reason) { $freeReasons += ('repeat ' + $repeat + ': ' + $reason) }
    $freeReadings += $free
  }

  $deviceFree = $null
  $deviceTotal = $null
  $deviceFreeReason = $null
  if ($freeReasons.Count -gt 0 -or @($freeReadings | Where-Object { $null -eq $_ }).Count -gt 0) {
    $deviceFreeReason = ($freeReasons -join '; ')
    if ([string]::IsNullOrWhiteSpace($deviceFreeReason)) {
      $deviceFreeReason = 'a probe reading was unavailable'
    }
  } else {
    $deviceFree = Get-Median3 $freeReadings[0] $freeReadings[1] $freeReadings[2]
    $deviceTotal = $total
  }

  # --- eligibility (DR-1) ---------------------------------------------------
  $ineligibleReason = $null
  if ($startRefused) {
    $ineligibleReason = 'engine start refused (DR-1b): ' + $startDetail
  } elseif (-not $allPassed) {
    $ineligibleReason = 'a fixture did not pass in every repeat (DR-1a)'
  }

  $decodeValues = @($repeats | ForEach-Object { $_.pooledDecodeTokPerSec })
  $prefillValues = @($repeats | ForEach-Object { $_.pooledPrefillTokPerSec })
  $acceptanceValues = @($repeats | ForEach-Object { $_.pooledAcceptance })

  $rangeDecode = $null
  $rangePrefill = $null
  if ($decodeValues.Count -eq $repeatCount -and @($decodeValues | Where-Object { $null -eq $_ }).Count -eq 0) {
    $sortedDecode = @($decodeValues | Sort-Object)
    $rangeDecode = [ordered]@{ min = Round3 $sortedDecode[0]; median = Round3 $sortedDecode[1]; max = Round3 $sortedDecode[2] }
    $sortedPrefill = @($prefillValues | Sort-Object)
    $rangePrefill = [ordered]@{ min = Round3 $sortedPrefill[0]; median = Round3 $sortedPrefill[1]; max = Round3 $sortedPrefill[2] }
  }

  # The median repeat is the repeat whose pooled decode is the middle of the
  # three. DR-2 compares acceptance AT that repeat, never a best-case pick.
  $medianRepeatIndex = $null
  if ($null -ne $rangeDecode) {
    $sortedDecode = @($decodeValues | Sort-Object)
    $medianValue = [double]$sortedDecode[1]
    for ($index = 0; $index -lt $repeatCount; $index++) {
      if ([double]$decodeValues[$index] -eq $medianValue) { $medianRepeatIndex = $index; break }
    }
  }

  $armRecords[$arm] = [ordered]@{
    Arm                = $arm
    Depth              = $depth
    Drafter            = [string]$armDrafterName[$arm]
    DrafterPath        = [string]$firstIdentity.drafterPath
    DrafterBytes       = [int64]$firstIdentity.drafterBytes
    DrafterSha256      = [string]$firstIdentity.drafterSha256
    Repeats            = $repeats
    DecodeValues       = $decodeValues
    AcceptanceValues   = $acceptanceValues
    MedianRepeatIndex  = $medianRepeatIndex
    RangeDecode        = $rangeDecode
    RangePrefill       = $rangePrefill
    DeviceFree         = $deviceFree
    DeviceTotal        = $deviceTotal
    DeviceFreeReason   = $deviceFreeReason
    ProbeDeviceName    = $probeDeviceName
    ProbeBackend       = $probeBackend
    ProbeBackendMode   = $probeBackendMode
    ProbeGpuLayers     = $probeGpuLayers
    AllFixturesPassed  = $allPassed
    StartRefused       = $startRefused
    Eligible           = ($null -eq $ineligibleReason)
    IneligibleReason   = $ineligibleReason
  }
}

# --- the rule (DR-2..DR-7) ----------------------------------------------------
$baseline = $armRecords['d2-q4']
if ($null -eq $baseline.RangeDecode) {
  Fail 'the baseline arm d2-q4 carries no usable decode range (its repeats are not all scored)'
}
$baselineMaxDecode = [double]$baseline.RangeDecode.max
$baselineAcceptance = $null
if ($null -ne $baseline.MedianRepeatIndex) {
  $baselineAcceptance = $baseline.AcceptanceValues[$baseline.MedianRepeatIndex]
}
if ($null -eq $baselineAcceptance) {
  Fail 'the baseline arm d2-q4 carries no pooled acceptance at its median repeat'
}

$candidates = @('d2-q8', 'd4-q4', 'd4-q8')   # DR-7: ref-nonspec is never a candidate
$candidateOutcomes = @()
$winners = @()
foreach ($arm in $candidates) {
  $record = $armRecords[$arm]
  $outcome = [ordered]@{
    arm               = $arm
    eligible          = $record.Eligible
    minDecodeTokPerSec = $null
    acceptanceAtMedianRepeat = $null
    beatsBaselineMax  = $false
    acceptancePasses  = $false
    wins              = $false
    reason            = ''
  }
  if (-not $record.Eligible) {
    $outcome.reason = 'ineligible (' + [string]$record.IneligibleReason + ')'
    $candidateOutcomes += $outcome
    continue
  }
  $outcome.minDecodeTokPerSec = $record.RangeDecode.min
  $outcome.acceptanceAtMedianRepeat = $record.AcceptanceValues[$record.MedianRepeatIndex]
  $outcome.beatsBaselineMax = ([double]$record.RangeDecode.min -gt $baselineMaxDecode)
  $outcome.acceptancePasses = ([double]$outcome.acceptanceAtMedianRepeat -ge [double]$baselineAcceptance)
  $outcome.wins = ($outcome.beatsBaselineMax -and $outcome.acceptancePasses)
  if ($outcome.wins) {
    $winners += $arm
    $outcome.reason = 'wins DR-3 and DR-2'
  } else {
    $clauses = @()
    if (-not $outcome.beatsBaselineMax) {
      $clauses += ('DR-3 fails: its worst repeat (' + $record.RangeDecode.min + ' tok/s) does not strictly exceed the baseline''s best (' + $baselineMaxDecode + ' tok/s)')
    }
    if (-not $outcome.acceptancePasses) {
      $clauses += ('DR-2 fails: acceptance at its median repeat (' + $outcome.acceptanceAtMedianRepeat + ') is below the baseline''s (' + $baselineAcceptance + ')')
    }
    $outcome.reason = ($clauses -join '; ')
  }
  $candidateOutcomes += $outcome
}

$q4Free = $armRecords['d2-q4'].DeviceFree
$q8Free = $armRecords['d2-q8'].DeviceFree
$deviceFreeDelta = $null
if ($null -ne $q4Free -and $null -ne $q8Free) { $deviceFreeDelta = [double]$q8Free - [double]$q4Free }

$shippedArm = 'd2-q4'
$rule = 'DR-4'
$why = ''

if ($winners.Count -eq 0) {
  $closestArm = $null
  $closestMin = $null
  $reasons = @()
  foreach ($outcome in $candidateOutcomes) {
    $reasons += ($outcome.arm + ' -- ' + $outcome.reason)
    if (-not $outcome.eligible) { continue }
    if ($null -eq $outcome.minDecodeTokPerSec) { continue }
    if ($null -eq $closestMin -or [double]$outcome.minDecodeTokPerSec -gt $closestMin) {
      $closestMin = [double]$outcome.minDecodeTokPerSec
      $closestArm = $outcome.arm
    }
  }
  $closestClause = 'no candidate was eligible (DR-1).'
  if ($null -ne $closestArm) {
    $shortfall = [math]::Round($baselineMaxDecode - $closestMin, 3)
    $closestClause = ('The closest on decode was ' + $closestArm + ' at min ' + (Round3 $closestMin) +
      ' tok/s against d2-q4''s max ' + (Round3 $baselineMaxDecode) + ' tok/s (' + $shortfall + ' tok/s short).')
  }
  $why = ('no candidate satisfied DR-3 (its worst repeat strictly above the baseline''s best) together with DR-2 ' +
    '(acceptance at the median repeat not below the baseline''s). Per candidate: ' + ($reasons -join '; ') + '. ' +
    $closestClause + ' The status quo d2-q4 ships with every arm''s numbers recorded (DR-4).')
} elseif ($winners.Count -eq 1) {
  $shippedArm = $winners[0]
  $rule = 'DR-3'
  $record = $armRecords[$shippedArm]
  $why = ($shippedArm + ' wins: its worst repeat''s pooled decode (' + $record.RangeDecode.min +
    ' tok/s) strictly exceeds d2-q4''s best repeat (' + (Round3 $baselineMaxDecode) + ' tok/s), and its pooled acceptance at its median repeat (' +
    $record.AcceptanceValues[$record.MedianRepeatIndex] + ') is not below the baseline''s (' +
    (Round3 $baselineAcceptance) + ') (DR-2 + DR-3).')
} else {
  $rule = 'DR-5'
  $best = $null
  foreach ($arm in $winners) {
    if ($null -eq $best -or [double]$armRecords[$arm].RangeDecode.min -gt [double]$armRecords[$best].RangeDecode.min) {
      $best = $arm
    }
  }
  $tied = @($winners | Where-Object {
    ([double]$armRecords[$_].RangeDecode.min -ge ([double]$armRecords[$best].RangeDecode.min * 0.99))
  })
  $shippedArm = $best
  if ($tied.Count -gt 1) {
    $chosen = $null
    foreach ($arm in $tied) {
      $delta = $null
      if ($null -ne $q4Free -and $null -ne $armRecords[$arm].DeviceFree) {
        $delta = [double]$armRecords[$arm].DeviceFree - [double]$q4Free
      }
      if ($null -ne $delta -and ($null -eq $chosen -or $delta -lt $chosen.Delta)) {
        $chosen = [ordered]@{ Arm = $arm; Delta = $delta }
      }
    }
    if ($null -ne $chosen) { $shippedArm = $chosen.Arm } else { $shippedArm = 'd2-q4' }
  }
  $why = ('DR-5 tie-break over ' + ($winners -join ' and ') + ': the higher min pooled decode selects ' +
    $shippedArm + ' (min ' + $armRecords[$shippedArm].RangeDecode.min + ' tok/s).')
}

$decisionRecord = $armRecords[$shippedArm]
$diskDelta = [int64]0
if ([int64]$decisionRecord.DrafterBytes -ne [int64]$baseline.DrafterBytes) {
  $diskDelta = [int64]$decisionRecord.DrafterBytes - [int64]$baseline.DrafterBytes
}

$reference = $armRecords['ref-nonspec']
$speculativeGain = $null
if ($null -ne $reference.RangeDecode -and $null -ne $baseline.MedianRepeatIndex) {
  $speculativeGain = Round3 ([double]$baseline.DecodeValues[$baseline.MedianRepeatIndex] -
    [double]$reference.DecodeValues[$reference.MedianRepeatIndex])
}

$deviceFreeDeltaBytes = $null
if ($null -ne $deviceFreeDelta) { $deviceFreeDeltaBytes = [int64]$deviceFreeDelta }

$hostGpuLayers = $null
if (-not [string]::IsNullOrWhiteSpace([string]$baseline.ProbeGpuLayers)) {
  $hostGpuLayers = [int64]$baseline.ProbeGpuLayers
}

# --- assemble the decision record (the plan's DECISION-RECORD shape) ----------
$armsJson = @()
foreach ($arm in $expectedArms) {
  $record = $armRecords[$arm]
  $mtpSpecPath = [string]$record.DrafterPath
  $deviceFreeBytes = $null
  if ($null -ne $record.DeviceFree) { $deviceFreeBytes = [int64]$record.DeviceFree }
  $deviceTotalBytes = $null
  if ($null -ne $record.DeviceTotal) { $deviceTotalBytes = [int64]$record.DeviceTotal }
  $armsJson += [ordered]@{
    arm          = $arm
    draftDepth   = [int]$record.Depth
    drafter      = [string]$record.Drafter
    measuredSha256 = [string]$record.DrafterSha256
    drafterBytes   = [int64]$record.DrafterBytes
    mtpSpec      = [ordered]@{
      id            = 'mtp'
      path          = $mtpSpecPath
      url           = ('https://huggingface.co/unsloth/gemma-4-E2B-it-qat-GGUF/resolve/' + $modelRevision + '/' + $mtpSpecPath)
      expectedBytes = [int64]$record.DrafterBytes
      sha256        = [string]$record.DrafterSha256
    }
    repeats      = @($record.Repeats)
    range        = [ordered]@{
      decodeTokPerSec  = $record.RangeDecode
      prefillTokPerSec = $record.RangePrefill
    }
    deviceFreeBytes        = $deviceFreeBytes
    deviceTotalBytes       = $deviceTotalBytes
    deviceFreeUnavailableReason = $record.DeviceFreeReason
    fixturesPassedInAllRepeats  = [bool]$record.AllFixturesPassed
    percentileBasis        = 'pooled over the six fixtures, then min/median/max over the three repeats'
    eligible               = [bool]$record.Eligible
    ineligibleReason       = $record.IneligibleReason
  }
}

$record = [ordered]@{
  version          = 1
  issue            = 3235
  measuredAtCommit = $measuredTip
  sequencedAfter   = $sequencedAfter
  host             = [ordered]@{
    backend     = [string]$baseline.ProbeBackend
    backendMode = [string]$baseline.ProbeBackendMode
    deviceName  = [string]$baseline.ProbeDeviceName
    gpuLayers   = $hostGpuLayers
  }
  repeatCount      = $repeatCount
  rules            = [ordered]@{
    dr    = 'DR-1..DR-7'
    noise = 'min(candidate pooled decode over 3 repeats) > max(d2-q4 pooled decode over 3 repeats)'
  }
  arms             = $armsJson
  candidates       = @($candidateOutcomes)
  decision         = [ordered]@{
    shippedArm                  = $shippedArm
    rule                        = $rule
    why                         = $why
    diskDeltaBytes              = [int64]$diskDelta
    deviceFreeDeltaBytes        = $deviceFreeDeltaBytes
    speculativeGainTokPerSec    = $speculativeGain
    baselineMaxPooledDecodeTokPerSec     = Round3 $baselineMaxDecode
    baselineAcceptanceAtMedianRepeat     = Round3 $baselineAcceptance
  }
  limitations      = @(
    'L-MEM-B: the engine-start memory leg observes device-free memory at post-load only; it does not observe host RAM, the process working set, or peak allocation.',
    'The per-fixture MTP counters are the delta of a process-cumulative snapshot (runner.rs::mtp_snapshot); a read that catches the not-yet-republished snapshot yields the (0,0,0) sentinel, and any repeat carrying it was re-taken before it was published here. This reducer refuses a speculative arm''s zero denominator and any fixture that breaks the decode loop''s structural bounds (draftCalls <= completionTokens, accepted <= proposed, proposed <= calls * draftDepth).',
    'The device-free reading is the Vulkan heap-budget figure at post-load: the observed Q4_0 and Q8_0 readings were byte-identical on this host, so a 38600704 B larger drafter produced a 0 B device-free delta at that granularity -- published as the measured 0, never as a null.',
    'The score report carries no engine-start wall time, so engineStartMs is absent from this record rather than synthesised.'
  )
}

$json = ConvertTo-Json -InputObject $record -Depth 12
$json = $json -replace "`r`n", "`n"
if (-not $json.EndsWith("`n")) { $json = $json + "`n" }
[System.IO.File]::WriteAllText($decisionPath, $json, (New-Object System.Text.UTF8Encoding($false)))

# --- the human summary --------------------------------------------------------
foreach ($arm in $expectedArms) {
  $record = $armRecords[$arm]
  if ($null -ne $record.RangeDecode) {
    Write-Output ('ARM ' + $arm.PadRight(12) + ' decode tok/s min/median/max = ' +
      $record.RangeDecode.min + ' / ' + $record.RangeDecode.median + ' / ' + $record.RangeDecode.max +
      ' ; acceptance ' + ($record.AcceptanceValues -join ' / ') + ' ; eligible = ' + $record.Eligible)
  } else {
    Write-Output ('ARM ' + $arm.PadRight(12) + ' no scored repeats ; eligible = ' + $record.Eligible)
  }
}
Write-Output ('DECISION shippedArm=' + $shippedArm + ' rule=' + $rule)
Write-Output ('WHY ' + $why)
Write-Output ('RECORD ' + $decisionPath)
exit 0
