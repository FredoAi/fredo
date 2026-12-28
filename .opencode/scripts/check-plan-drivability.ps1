<#
.SYNOPSIS
  Plan-time drivability census (audit A3 / P6).

  Reads the `## QA Expert` section of a converged triage plan and flags QA rows
  that cannot be driven as written: obvious placeholders, an empty evidence cell,
  or no QA table at all. Run before `transition planning -> implementation`.

  It composes THREE child gates, so the planning exit has ONE entry point and ONE
  merged verdict: the UI-surface gate (`check-ui-surface-declared.ps1`), the a11y-row
  gate (`check-a11y-rows-declared.ps1`) and the recorded-metric co-change gate
  (`check-recorded-metric-cochange.ps1`). A child process is not a shell-command
  grant, so `opencode.json` is unchanged.

.PARAMETER Issue
  Read `.opencode/tmp/<Issue>/triage.md`.

.PARAMETER File
  Read an explicit plan file.

.PARAMETER WarnOnly
  Report problems but exit 0 (advisory mode).

.PARAMETER SelfTest
  Run the built-in controls and exit 0 when they pass.
#>
[CmdletBinding()]
param(
  [int]$Issue = 0,
  [string]$File = "",
  [switch]$WarnOnly,
  [switch]$SelfTest
)
$ErrorActionPreference = 'Stop'

function Get-PlanText {
  param([int]$Issue, [string]$File)
  if ($File) {
    if (-not (Test-Path -LiteralPath $File)) { throw "plan file not found: $File" }
    return (Get-Content -LiteralPath $File -Raw)
  }
  if ($Issue -gt 0) {
    $p = Join-Path (Get-Location) (".opencode/tmp/$Issue/triage.md")
    if (-not (Test-Path -LiteralPath $p)) { throw "plan file not found: $p" }
    return (Get-Content -LiteralPath $p -Raw)
  }
  throw "pass -File <path> or -Issue <N>"
}

function Get-QaSection {
  param([string]$Text)
  $lines = $Text -split "`r?`n"
  $start = -1
  for ($i = 0; $i -lt $lines.Count; $i++) {
    if ($lines[$i] -match '^##\s+QA Expert\b') { $start = $i; break }
  }
  if ($start -lt 0) { return $null }
  $out = New-Object System.Collections.Generic.List[string]
  for ($i = $start + 1; $i -lt $lines.Count; $i++) {
    if ($lines[$i] -match '^##\s+') { break }
    $out.Add($lines[$i])
  }
  return ($out -join "`n")
}

function Test-QaSection {
  param([string]$Qa)
  $problems = New-Object System.Collections.Generic.List[string]
  if ([string]::IsNullOrWhiteSpace($Qa)) {
    $problems.Add("no '## QA Expert' section found")
    return $problems
  }
  if ($Qa -match '<executor>|<evidence>|<how>|\bTBD\b|\bTODO\b|upload-pending') {
    $problems.Add("QA section carries an undrivable placeholder (<executor>/<evidence>/<how>/TBD/TODO/upload-pending)")
  }
  $rows = @($Qa -split "`r?`n" | Where-Object { $_ -match '^\s*\|' })
  $dataRows = 0
  foreach ($r in $rows) {
    $cells = @($r.Trim().Trim('|') -split '\|' | ForEach-Object { $_.Trim() })
    if ($cells.Count -lt 3) { continue }
    if (($cells -join '').Trim().Length -eq 0) { continue }
    if (($cells[0] -match '^:?-{2,}:?$') -or ($cells[0] -match '^(case|id|ac)\b')) { continue }
    $dataRows++
    if ($cells[-1].Trim().Length -eq 0) { $problems.Add("QA row has an empty evidence cell: $($r.Trim())") }
  }
  if ($dataRows -eq 0) { $problems.Add("QA section has no table rows") }
  return $problems
}

# ---------------------------------------------------------------------------
# Planning-order + number-marker predicates (Spec #3404).
#
# The plan's SHAPE is declared in exactly ONE place: the planning template. These
# predicates assert it on two artifacts, with DIFFERENT tolerances on purpose:
#
#   - the TEMPLATE arm always runs (a scaffold, so a PLACEHOLDER token is accepted
#     and a digit run is NOT required) and it resolves the template from
#     $PSScriptRoot, so it measures identically in the repo root and a .worktrees/
#     checkout;
#   - the PLAN arm runs ONLY over a document carrying the FULL plan skeleton, and
#     the test is PRESENCE (a superset), NEVER an exact count: the posted
#     `## Triage Plan` body begins with a title heading and the A2A file ends with
#     `## Discussion`, so both real artifacts carry MORE than the seven sections
#     and an exact-count test would judge neither of them. A document carrying a
#     SUBSET (a QA fixture, a fragment draft, a fix-plan extract) is not judged.
#
# BOTH marker arms read ORDINARY BODY LINES only - one shared line-class filter:
# a line whose trimmed text starts with '>' (a blockquote) is ignored, and so is
# any line inside a triple-backtick fence. The template's explanatory blockquote
# quotes the size marker and the seed copies it into EVERY A2A file, so without
# the filter the plan arm would refuse a correct plan and the template arm would
# pass on prose alone. DECLARED BOUNDARY: an INDENTED code block is not detected
# and is out of scope for this filter.
# ---------------------------------------------------------------------------

function Get-NormalizedKey {
  param([string]$Text)
  if ([string]::IsNullOrEmpty($Text)) { return "" }
  return ($Text.ToLowerInvariant() -replace '[^a-z0-9]', '')
}

function Get-HeadingLine {
  param([string]$Line)
  if ([string]::IsNullOrEmpty($Line)) { return $null }
  $t = $Line.Trim()
  if ($t -match '^###\s+(.+)$') { return [pscustomobject]@{ Level = 3; Name = $Matches[1].Trim() } }
  if ($t -match '^##\s+(.+)$') { return [pscustomobject]@{ Level = 2; Name = $Matches[1].Trim() } }
  return $null
}

# THE line-class filter: the only place a blockquote / fenced line is classified.
function Get-OrdinaryLines {
  param([string]$Text)
  $out = New-Object System.Collections.Generic.List[string]
  if ([string]::IsNullOrEmpty($Text)) { return $out }
  $inFence = $false
  foreach ($line in ($Text -split "`r?`n")) {
    $t = $line.Trim()
    if ($t.StartsWith('```')) { $inFence = -not $inFence; continue }
    if ($inFence) { continue }
    if ($t.StartsWith('>')) { continue }
    $out.Add($line)
  }
  return $out
}

function Get-SectionBounds {
  param([string[]]$Lines, [string]$Key)
  if ($null -eq $Lines -or $Lines.Count -eq 0) { return $null }
  $keyNorm = Get-NormalizedKey $Key
  for ($i = 0; $i -lt $Lines.Count; $i++) {
    $h = Get-HeadingLine $Lines[$i]
    if ($null -eq $h) { continue }
    if ($h.Level -ne 2) { continue }
    if ((Get-NormalizedKey $h.Name).StartsWith($keyNorm)) {
      $end = $Lines.Count
      for ($j = $i + 1; $j -lt $Lines.Count; $j++) {
        $h2 = Get-HeadingLine $Lines[$j]
        if ($null -ne $h2 -and $h2.Level -eq 2) { $end = $j; break }
      }
      return [pscustomobject]@{ Start = $i; End = $end }
    }
  }
  return $null
}

# A marker line: the marker spelling AND a `story point` tail on the SAME line.
function Test-MarkerLine {
  param([string]$Line, [string]$Marker)
  if ([string]::IsNullOrEmpty($Line)) { return $false }
  if ($Line.IndexOf($Marker, [System.StringComparison]::Ordinal) -lt 0) { return $false }
  return ($Line.ToLowerInvariant().IndexOf('story point') -ge 0)
}

function Get-MarkerRemainder {
  param([string]$Line, [string]$Marker)
  if ([string]::IsNullOrEmpty($Line)) { return "" }
  $idx = $Line.IndexOf($Marker, [System.StringComparison]::Ordinal)
  if ($idx -lt 0) { return "" }
  return $Line.Substring($idx + $Marker.Length)
}

# An unfilled scaffold token, e.g. `<N>` / `<M>`. A plan must never still carry one.
function Get-PlaceholderToken {
  param([string]$Text)
  if ([string]::IsNullOrEmpty($Text)) { return "" }
  $m = [regex]::Match($Text, '<[^<>]*>')
  if ($m.Success) { return $m.Value }
  return ""
}

function Get-TemplatePath {
  return (Join-Path (Split-Path -Parent (Split-Path -Parent $PSScriptRoot)) 'docs/agentic-pipeline/templates/triage-plan-template.md')
}

# TEMPLATE arm. Tri-state: clean / refused / error (could not judge).
function Test-TemplateOrder {
  param([string]$Text)
  $problems = New-Object System.Collections.Generic.List[string]
  if ([string]::IsNullOrWhiteSpace($Text)) {
    return [pscustomobject]@{ State = 'error'; Problems = $problems }
  }
  $lines = @(Get-OrdinaryLines $Text)

  $sa = Get-SectionBounds -Lines $lines -Key 'softwarearchitect'
  if ($null -eq $sa) {
    $problems.Add("the template's Software Architect section does not open with the triage step (found: no '## Software Architect' heading)")
  } else {
    $firstName = ''
    $firstIdx = -1
    for ($i = $sa.Start + 1; $i -lt $sa.End; $i++) {
      $h = Get-HeadingLine $lines[$i]
      if ($null -ne $h -and $h.Level -eq 3) { $firstName = $h.Name; $firstIdx = $i; break }
    }
    if ($firstIdx -lt 0) {
      $problems.Add("the template's Software Architect section does not open with the triage step (found: no '###' subsection)")
    } elseif (-not ((Get-NormalizedKey $firstName).StartsWith('triagecensus'))) {
      $problems.Add("the template's Software Architect section does not open with the triage step (found: $firstName)")
    }
    $hasTriage = $false
    for ($i = $sa.Start + 1; $i -lt $sa.End; $i++) {
      if (Test-MarkerLine -Line $lines[$i] -Marker '**Triage total:**') { $hasTriage = $true; break }
    }
    if (-not $hasTriage) {
      $problems.Add('the template carries no triage marker (expected: - **Triage total:** <N> story points)')
    }
  }

  $hasSize = $false
  $sp = Get-SectionBounds -Lines $lines -Key 'staffingplan'
  if ($null -ne $sp) {
    for ($i = $sp.Start + 1; $i -lt $sp.End; $i++) {
      if (Test-MarkerLine -Line $lines[$i] -Marker '**Effort:**') { $hasSize = $true; break }
    }
  }
  if (-not $hasSize) {
    $problems.Add("the template's Staffing Plan carries no size marker (expected: - **Effort:** <M> story points)")
  }

  if ($problems.Count -eq 0) { return [pscustomobject]@{ State = 'clean'; Problems = $problems } }
  return [pscustomobject]@{ State = 'refused'; Problems = $problems }
}

# PLAN arm (full-skeleton documents only - the scoping contract). Returns a list of
# problems; an EMPTY list means either clean OR not judged (a subset document).
function Test-PlanOrder {
  param([string]$Text)
  $problems = New-Object System.Collections.Generic.List[string]
  if ([string]::IsNullOrWhiteSpace($Text)) { return $problems }
  $lines = @(Get-OrdinaryLines $Text)

  # Scoping: every required `##` heading must be PRESENT (a superset passes).
  foreach ($key in @('summary', 'softwarearchitect', 'uiux', 'qa', 'staffing', 'deployment', 'risks')) {
    if ($null -eq (Get-SectionBounds -Lines $lines -Key $key)) { return $problems }
  }

  $sa = Get-SectionBounds -Lines $lines -Key 'softwarearchitect'
  $subs = New-Object System.Collections.Generic.List[object]
  for ($i = $sa.Start + 1; $i -lt $sa.End; $i++) {
    $h = Get-HeadingLine $lines[$i]
    if ($null -eq $h -or $h.Level -ne 3) { continue }
    $end = $sa.End
    for ($j = $i + 1; $j -lt $sa.End; $j++) {
      $h2 = Get-HeadingLine $lines[$j]
      if ($null -ne $h2 -and $h2.Level -eq 3) { $end = $j; break }
    }
    $subs.Add([pscustomobject]@{ Index = $i; End = $end; Name = $h.Name; Key = (Get-NormalizedKey $h.Name) })
  }

  # ORDER - heading identity, never position in text: the census is the FIRST
  # subsection, and the five declared keys keep a strictly increasing order.
  # (One `PROBLEM:` family per contract, naming the heading that is out of place.)
  $orderReported = $false
  if ($subs.Count -eq 0) {
    $problems.Add("the plan's Software Architect section puts no subsection before the triage step")
    $orderReported = $true
  } elseif (-not $subs[0].Key.StartsWith('triagecensus')) {
    $problems.Add("the plan's Software Architect section puts $($subs[0].Name) before the triage step")
    $orderReported = $true
  }
  if (-not $orderReported) {
    $orderKeys = @('triagecensus', 'domainmodel', 'requirements', 'apicontracts', 'subissuedecomposition')
    $prevIdx = -1
    foreach ($k in $orderKeys) {
      foreach ($s in $subs) {
        if (-not $s.Key.StartsWith($k)) { continue }
        if ($prevIdx -ge 0 -and $s.Index -lt $prevIdx) {
          $problems.Add("the plan's Software Architect section puts $($s.Name) before the triage step")
          $orderReported = $true
        }
        $prevIdx = $s.Index
        break
      }
      if ($orderReported) { break }
    }
  }

  # TRIAGE MARKER - scoped to the FIRST `###` subsection, digit run required.
  if ($subs.Count -gt 0) {
    $first = $subs[0]
    $triLine = ''
    for ($i = $first.Index + 1; $i -lt $first.End; $i++) {
      if (Test-MarkerLine -Line $lines[$i] -Marker '**Triage total:**') { $triLine = $lines[$i]; break }
    }
    if ([string]::IsNullOrEmpty($triLine)) {
      $problems.Add("the plan's first Software Architect subsection carries no triage marker")
    } else {
      $rest = Get-MarkerRemainder -Line $triLine -Marker '**Triage total:**'
      $ph = Get-PlaceholderToken -Text $rest
      if (-not [string]::IsNullOrEmpty($ph)) {
        $problems.Add("the plan's triage marker is still a placeholder (found: $ph) - the plan has not been sized")
      } elseif (-not [regex]::IsMatch($rest, '[0-9]')) {
        $problems.Add("the plan's triage marker is still a placeholder (found: no digit run) - the plan has not been sized")
      }
    }
  }

  # SIZE MARKER - the canonical size line in `## Staffing Plan` (marker + digit run
  # + `story point`), on an ORDINARY body line.
  $sizeOk = $false
  $sizePlaceholder = ''
  $sp = Get-SectionBounds -Lines $lines -Key 'staffingplan'
  if ($null -ne $sp) {
    for ($i = $sp.Start + 1; $i -lt $sp.End; $i++) {
      $line = $lines[$i]
      if ($line.IndexOf('**Effort:**', [System.StringComparison]::Ordinal) -lt 0) { continue }
      $rest = Get-MarkerRemainder -Line $line -Marker '**Effort:**'
      $ph = Get-PlaceholderToken -Text $rest
      if (-not [string]::IsNullOrEmpty($ph)) {
        if ([string]::IsNullOrEmpty($sizePlaceholder)) { $sizePlaceholder = $ph }
        continue
      }
      $digits = ''
      if ($rest -match '^\s*([0-9]+)') { $digits = $Matches[1] }
      if ([string]::IsNullOrEmpty($digits)) { continue }
      $after = $rest.Substring($rest.IndexOf($digits) + $digits.Length).TrimStart().ToLowerInvariant()
      if ($after.StartsWith('story point')) { $sizeOk = $true; break }
    }
  }
  if (-not $sizeOk) {
    if (-not [string]::IsNullOrEmpty($sizePlaceholder)) {
      $problems.Add("the plan's size marker is still a placeholder (found: $sizePlaceholder) - the plan has not been sized")
    } else {
      $problems.Add("the plan's Staffing Plan carries no canonical size line (size marker + digit run + story point, on an ordinary body line)")
    }
  }

  return $problems
}

if ($SelfTest) {
  $fail = 0
  $good = "## QA Expert`n| Case | Step | Evidence |`n|---|---|---|`n| A | click | telemetry_spans rows=1 |`n"
  $bad  = "## QA Expert`n| Case | Step | Evidence |`n|---|---|---|`n| A | click | <evidence> |`n"
  $p1 = Test-QaSection (Get-QaSection $good)
  if ($p1.Count -eq 0) { Write-Output "CONTROL 1 (good plan) PASS" } else { Write-Output "CONTROL 1 (good plan) FAIL: $($p1 -join '; ')"; $fail++ }
  $p2 = Test-QaSection (Get-QaSection $bad)
  if ($p2.Count -gt 0) { Write-Output "CONTROL 2 (placeholder plan) PASS" } else { Write-Output "CONTROL 2 (placeholder plan) FAIL: expected a refusal"; $fail++ }
  $p3 = Test-QaSection (Get-QaSection "## Summary`nno qa`n")
  if ($p3.Count -gt 0) { Write-Output "CONTROL 3 (missing QA) PASS" } else { Write-Output "CONTROL 3 (missing QA) FAIL: expected a refusal"; $fail++ }

  # --- Spec #3404: the planning-order / number-marker controls (C-4..C-13) -----
  # Every control drives the SAME predicates the real tree is judged by - there is
  # no parallel implementation in the test. The template-arm fixtures are MUTATIONS
  # OF THE SHIPPED TEMPLATE (the shipped tree is only ever READ), and the plan-arm
  # fixtures are an inline FULL-SKELETON plan in the shape both real artifacts carry.
  function Report-PlanControl {
    param([int]$Id, [string]$Name, [bool]$Pass, [string]$Detail)
    if ($Pass) {
      Write-Output "CONTROL $Id ($Name) PASS"
    } else {
      Write-Output "CONTROL $Id ($Name) FAIL: $Detail"
      $script:fail++
    }
  }

  function Get-Slice {
    param([string[]]$Lines, [int]$From, [int]$To)
    $out = New-Object System.Collections.Generic.List[string]
    if ($null -eq $Lines) { return $out }
    if ($From -lt 0) { $From = 0 }
    if ($To -gt $Lines.Count - 1) { $To = $Lines.Count - 1 }
    for ($i = $From; $i -le $To; $i++) { $out.Add($Lines[$i]) }
    return $out
  }

  function Get-SubsectionStarts {
    param([string[]]$Lines, [string]$Key)
    $starts = New-Object System.Collections.Generic.List[int]
    $sec = Get-SectionBounds -Lines $Lines -Key $Key
    if ($null -eq $sec) { return $starts }
    for ($i = $sec.Start + 1; $i -lt $sec.End; $i++) {
      $h = Get-HeadingLine $Lines[$i]
      if ($null -ne $h -and $h.Level -eq 3) { $starts.Add($i) }
    }
    return $starts
  }

  $templatePath = Get-TemplatePath
  $tplText = ''
  if (Test-Path -LiteralPath $templatePath) {
    try { $tplText = Get-Content -LiteralPath $templatePath -Raw } catch { $tplText = '' }
  }
  $tplLines = @($tplText -split "`r?`n")
  $tplStarts = @(Get-SubsectionStarts -Lines $tplLines -Key 'softwarearchitect')
  $tplReadable = (-not [string]::IsNullOrWhiteSpace($tplText)) -and ($tplStarts.Count -ge 3)

  # C-4 - the shipped template passes (green half).
  $r4 = Test-TemplateOrder -Text $tplText
  Report-PlanControl -Id 4 -Name 'shipped-template' -Pass ($r4.State -eq 'clean') -Detail ("state=$($r4.State) problems=$(@($r4.Problems).Count) path=$templatePath")

  # C-5 - the PRE-CHANGE order (the census subsection removed: Domain Model first).
  $preChange = ''
  if ($tplReadable) {
    $preChange = ((@(Get-Slice $tplLines 0 ($tplStarts[0] - 1)) + @(Get-Slice $tplLines $tplStarts[1] ($tplLines.Count - 1))) -join "`n")
  }
  $r5 = Test-TemplateOrder -Text $preChange
  Report-PlanControl -Id 5 -Name 'pre-change-order' -Pass ($tplReadable -and ($r5.State -eq 'refused') -and (($r5.Problems -join '; ') -match 'does not open with the triage step')) -Detail ("state=$($r5.State) problems=$(@($r5.Problems) -join '; ')")

  # C-6 - the census moved to SECOND, after Domain Model. The input still CONTAINS
  # the census heading, so only an IDENTITY-matching predicate can refuse it.
  $moved = ''
  if ($tplReadable) {
    $moved = ((@(Get-Slice $tplLines 0 ($tplStarts[0] - 1)) + @(Get-Slice $tplLines $tplStarts[1] ($tplStarts[2] - 1)) + @(Get-Slice $tplLines $tplStarts[0] ($tplStarts[1] - 1)) + @(Get-Slice $tplLines $tplStarts[2] ($tplLines.Count - 1))) -join "`n")
  }
  $r6 = Test-TemplateOrder -Text $moved
  Report-PlanControl -Id 6 -Name 'census-second' -Pass ($tplReadable -and ($moved -match 'Triage Census') -and ($r6.State -eq 'refused') -and (($r6.Problems -join '; ') -match 'does not open with the triage step')) -Detail ("state=$($r6.State) problems=$(@($r6.Problems) -join '; ')")

  # C-7 - the triage marker deleted from the census subsection.
  $noTriageMarker = ''
  if ($tplReadable) {
    $kept = New-Object System.Collections.Generic.List[string]
    $dropped = $false
    for ($i = 0; $i -lt $tplLines.Count; $i++) {
      if ((-not $dropped) -and ($i -gt $tplStarts[0]) -and ($i -lt $tplStarts[1]) -and (Test-MarkerLine -Line $tplLines[$i] -Marker '**Triage total:**')) { $dropped = $true; continue }
      $kept.Add($tplLines[$i])
    }
    $noTriageMarker = ($kept -join "`n")
  }
  $r7 = Test-TemplateOrder -Text $noTriageMarker
  Report-PlanControl -Id 7 -Name 'template-triage-marker-deleted' -Pass ($tplReadable -and $dropped -and ($r7.State -eq 'refused') -and (($r7.Problems -join '; ') -match 'carries no triage marker')) -Detail ("state=$($r7.State) problems=$(@($r7.Problems) -join '; ')")

  # C-8 - every size-marker line removed from the template's Staffing Plan. No digit
  # is required on this arm (a scaffold), which is why the marker itself is the test.
  $noSizeMarker = ''
  if ($tplReadable) {
    $spT = Get-SectionBounds -Lines $tplLines -Key 'staffingplan'
    $kept = New-Object System.Collections.Generic.List[string]
    for ($i = 0; $i -lt $tplLines.Count; $i++) {
      $inSp = ($null -ne $spT) -and ($i -gt $spT.Start) -and ($i -lt $spT.End)
      if ($inSp -and ($tplLines[$i].IndexOf('**Effort:**', [System.StringComparison]::Ordinal) -ge 0)) { continue }
      $kept.Add($tplLines[$i])
    }
    $noSizeMarker = ($kept -join "`n")
  }
  $r8 = Test-TemplateOrder -Text $noSizeMarker
  Report-PlanControl -Id 8 -Name 'template-size-marker-deleted' -Pass ($tplReadable -and ($r8.State -eq 'refused') -and (($r8.Problems -join '; ') -match 'Staffing Plan carries no size marker')) -Detail ("state=$($r8.State) problems=$(@($r8.Problems) -join '; ')")

  # An inline FULL-SKELETON plan: the seven required `##` sections plus the
  # `## Triage Plan` title heading - the shape BOTH real artifacts carry.
  $planLines = @(
    '## Triage Plan',
    '',
    '## Software Architect',
    '',
    '### Triage Census (the cheap band - written FIRST, before any modelling)',
    '',
    '- **Triage total:** 9 story points (mechanical surface count - NOT the recorded spec size)',
    '',
    'This census is written before any modelling subsection.',
    '',
    '| Surface | Kind | Points |',
    '|---|---|---|',
    '| one fixture file | edit | 1 |',
    '',
    'Cap check: 9 is at or under the cap, so no split is recorded.',
    '',
    '### Domain Model (file:line)',
    '',
    'Fixture text.',
    '',
    '### Requirements',
    '',
    'Fixture requirements.',
    '',
    '### API Contracts & Data Models',
    '',
    'Fixture contract text.',
    '',
    '### Sub-issue Decomposition + Effort Estimates',
    '',
    '- [ ] ST-1: fixture sub-task.',
    '',
    '## UI/UX Expert',
    '',
    '### Design Assets (or the reasoned N/A / override)',
    '',
    'N/A',
    '**N/A reason:** the fixture exercises predicates and touches no user-visible surface.',
    '',
    '## QA Expert',
    '',
    '### QA Plan',
    '',
    '| REQ | Test case | Expected | Edge cases |',
    '|-----|-----------|----------|------------|',
    '| R-1 | fixture row | drivable | none |',
    '',
    '## Summary',
    '',
    'Fixture summary.',
    '',
    '## Staffing Plan',
    '',
    '- **Effort:** 3 story points (fixture total - the recorded size)',
    '',
    '## Deployment Notes',
    '',
    'Fixture deployment notes.',
    '',
    '## Risks & Mitigations',
    '',
    'Fixture risks.'
  )

  # C-9 - a FULL skeleton whose triage step sits AFTER Domain Model: REFUSED.
  $planStarts = @(Get-SubsectionStarts -Lines $planLines -Key 'softwarearchitect')
  $planMoved = ''
  if ($planStarts.Count -ge 3) {
    $planMoved = ((@(Get-Slice $planLines 0 ($planStarts[0] - 1)) + @(Get-Slice $planLines $planStarts[1] ($planStarts[2] - 1)) + @(Get-Slice $planLines $planStarts[0] ($planStarts[1] - 1)) + @(Get-Slice $planLines $planStarts[2] ($planLines.Count - 1))) -join "`n")
  }
  $p9 = @(Test-PlanOrder -Text $planMoved)
  Report-PlanControl -Id 9 -Name 'plan-census-after-domain-model' -Pass (($planStarts.Count -ge 3) -and ($p9.Count -gt 0) -and (($p9 -join '; ') -match 'puts Domain Model')) -Detail ("problems=$($p9 -join '; ')")

  # C-10 - a 3-section FRAGMENT: not judged at all (the scoping contract). A skip
  # that also skipped the full skeleton would be inertness, and C-9/C-11/C-12 redden.
  $fragment = "## Software Architect`n`n### Domain Model (file:line)`n`nFragment text.`n`n## QA Expert`n`n| REQ | Test case | Expected | Edge cases |`n|---|---|---|---|`n| R-1 | fixture row | drivable | none |`n`n## Summary`n`nFragment summary.`n"
  $p10 = @(Test-PlanOrder -Text $fragment)
  Report-PlanControl -Id 10 -Name 'fragment-not-judged' -Pass ($p10.Count -eq 0) -Detail ("problems=$($p10 -join '; ')")

  # C-11 - a FULL skeleton with the triage marker ABSENT from the first `###`
  # subsection AND the size marker still a placeholder: REFUSED naming BOTH. Both
  # readings share one predicate arm (the digit-run requirement), so they are one
  # control.
  $kept = New-Object System.Collections.Generic.List[string]
  $droppedTriage = $false
  $sizePlaceholdered = $false
  foreach ($ln in $planLines) {
    if ((-not $droppedTriage) -and (Test-MarkerLine -Line $ln -Marker '**Triage total:**')) { $droppedTriage = $true; continue }
    if ((-not $sizePlaceholdered) -and ($ln.IndexOf('**Effort:**', [System.StringComparison]::Ordinal) -ge 0)) { $kept.Add('- **Effort:** <M> story points (spec total - the recorded size)'); $sizePlaceholdered = $true; continue }
    $kept.Add($ln)
  }
  $p11 = @(Test-PlanOrder -Text ($kept -join "`n"))
  $p11text = ($p11 -join '; ')
  Report-PlanControl -Id 11 -Name 'plan-unsized-both-markers' -Pass ($droppedTriage -and $sizePlaceholdered -and ($p11.Count -ge 2) -and ($p11text -match 'carries no triage marker') -and ($p11text -match 'size marker is still a placeholder')) -Detail ("problems=$p11text")

  # C-12 - a FULL skeleton whose ONLY size line is the copied explanatory
  # BLOCKQUOTE: REFUSED. This is the real-world material - the template's own
  # blockquote is copied into every A2A file - so the filter's plan-side direction
  # is pinned here.
  $kept = New-Object System.Collections.Generic.List[string]
  $quoted = $false
  foreach ($ln in $planLines) {
    if ((-not $quoted) -and ($ln.IndexOf('**Effort:**', [System.StringComparison]::Ordinal) -ge 0)) { $kept.Add('> - **Effort:** 3 story points (the marker example the template explains - a QUOTED copy, not a plan line)'); $quoted = $true; continue }
    $kept.Add($ln)
  }
  $p12 = @(Test-PlanOrder -Text ($kept -join "`n"))
  Report-PlanControl -Id 12 -Name 'plan-blockquote-size-only' -Pass ($quoted -and ($p12.Count -gt 0) -and (($p12 -join '; ') -match 'carries no canonical size line')) -Detail ("problems=$($p12 -join '; ')")

  # C-13 - the TEMPLATE arm's prose resistance: the real scaffold line removed,
  # leaving only its explanatory blockquote. REFUSED - prose cannot satisfy it.
  $proseOnly = ''
  $proseStillThere = $false
  if ($tplReadable) {
    $spT = Get-SectionBounds -Lines $tplLines -Key 'staffingplan'
    $kept = New-Object System.Collections.Generic.List[string]
    for ($i = 0; $i -lt $tplLines.Count; $i++) {
      $inSp = ($null -ne $spT) -and ($i -gt $spT.Start) -and ($i -lt $spT.End)
      $hasMarker = $tplLines[$i].IndexOf('**Effort:**', [System.StringComparison]::Ordinal) -ge 0
      $isQuote = $tplLines[$i].TrimStart().StartsWith('>')
      if ($inSp -and $hasMarker -and (-not $isQuote)) { continue }
      if ($inSp -and $hasMarker -and $isQuote) { $proseStillThere = $true }
      $kept.Add($tplLines[$i])
    }
    $proseOnly = ($kept -join "`n")
  }
  $r13 = Test-TemplateOrder -Text $proseOnly
  Report-PlanControl -Id 13 -Name 'template-blockquote-prose-only' -Pass ($tplReadable -and $proseStillThere -and ($r13.State -eq 'refused') -and (($r13.Problems -join '; ') -match 'Staffing Plan carries no size marker')) -Detail ("state=$($r13.State) problems=$(@($r13.Problems) -join '; ')")

  if ($fail -gt 0) { exit 1 }
  Write-Output "RESULT: CLEAN (13 controls)"
  exit 0
}

$text = Get-PlanText -Issue $Issue -File $File
$qa = Get-QaSection $text
$problems = @(Test-QaSection $qa)

# Spec #3404: the TEMPLATE arm runs ALWAYS and is taken BEFORE the two composed
# child gates, so a missing/unreadable template can never be swallowed by a child's
# exit code. It is a tri-state: clean / refused / could-not-judge (exit 2).
$templatePath = Get-TemplatePath
$templateText = $null
if (Test-Path -LiteralPath $templatePath) {
  try { $templateText = Get-Content -LiteralPath $templatePath -Raw } catch { $templateText = $null }
}
$templateResult = Test-TemplateOrder -Text $templateText
if ($templateResult.State -eq 'error') {
  Write-Output "PROBLEM: the planning template is missing or unreadable ($templatePath) - the planning exit cannot judge the plan's shape"
  if ($WarnOnly) { Write-Output "RESULT: WARN (omit -WarnOnly to fail the check)"; exit 0 }
  Write-Output "RESULT: ERROR (template unreadable: $templatePath)"
  exit 2
}
foreach ($p in @($templateResult.Problems)) { $problems += $p }

# Spec #3404: the PLAN arm judges a supplied FULL-SKELETON plan (presence, never an
# exact count) and contributes nothing for a fragment.
foreach ($p in @(Test-PlanOrder -Text $text)) { $problems += $p }

# REQ-10 (spec #3304): the UI-surface gate runs as a CHILD of this census, so the
# planning exit has ONE entry point and ONE merged verdict. No new permission grant:
# a child process is not a shell-command grant, and opencode.json is human-owned.
$uiScript = Join-Path $PSScriptRoot "check-ui-surface-declared.ps1"
if (-not (Test-Path -LiteralPath $uiScript)) {
  Write-Output "PROBLEM: the UI-surface gate is missing ($uiScript) - the planning exit cannot judge the design record"
  if ($WarnOnly) { Write-Output "RESULT: WARN (omit -WarnOnly to fail the check)"; exit 0 }
  Write-Output "RESULT: NOT DRIVABLE"; exit 2
}
$uiArgs = @()
if ($WarnOnly) { $uiArgs += '-WarnOnly' }
if ($File) { $uiArgs += @('-File', $File) } elseif ($Issue -gt 0) { $uiArgs += @('-Issue', [string]$Issue) }
$uiOut = & powershell -NoProfile -File $uiScript @uiArgs 2>&1
$uiCode = $LASTEXITCODE
foreach ($line in @($uiOut)) { Write-Output ([string]$line) }
if ($uiCode -eq 2) {
  # "could not run" must NEVER read as a refusal (1) or as clean (0) - exit 2 propagates.
  if ($WarnOnly) { Write-Output "RESULT: WARN (the UI-surface gate could not run; omit -WarnOnly to fail the check)"; exit 0 }
  Write-Output "RESULT: ERROR (the UI-surface gate could not run)"
  exit 2
}
if ($uiCode -ne 0) {
  $problems += "the UI-surface gate refused (see the UI-surface PROBLEM lines above)"
}

# ST-5 (spec #3306): the a11y-row gate runs as a SECOND child of this census, mirroring the
# UI-surface block above - ONE entry point, ONE merged verdict. No new permission grant: a
# child process is not a shell-command grant, and opencode.json is human-owned.
$a11yScript = Join-Path $PSScriptRoot "check-a11y-rows-declared.ps1"
if (-not (Test-Path -LiteralPath $a11yScript)) {
  Write-Output "PROBLEM: the a11y-row gate is missing ($a11yScript) - the planning exit cannot judge the motion/chrome declaration"
  if ($WarnOnly) { Write-Output "RESULT: WARN (omit -WarnOnly to fail the check)"; exit 0 }
  Write-Output "RESULT: NOT DRIVABLE"; exit 2
}
$a11yArgs = @()
if ($WarnOnly) { $a11yArgs += '-WarnOnly' }
if ($File) { $a11yArgs += @('-File', $File) } elseif ($Issue -gt 0) { $a11yArgs += @('-Issue', [string]$Issue) }
$a11yOut = & powershell -NoProfile -File $a11yScript @a11yArgs 2>&1
$a11yCode = $LASTEXITCODE
foreach ($line in @($a11yOut)) { Write-Output ([string]$line) }
if ($a11yCode -eq 2) {
  # "could not run" must NEVER read as a refusal (1) or as clean (0) - exit 2 propagates.
  if ($WarnOnly) { Write-Output "RESULT: WARN (the a11y-row gate could not run; omit -WarnOnly to fail the check)"; exit 0 }
  Write-Output "RESULT: ERROR (the a11y-row gate could not run)"
  exit 2
}
if ($a11yCode -ne 0) {
  $problems += "the a11y-row gate refused (see the a11y-row PROBLEM lines above)"
}

# ST-5 (spec #3612): the recorded-metric co-change gate runs as a THIRD child of this census,
# mirroring the a11y-row block above - ONE entry point, ONE merged verdict. No new permission
# grant: a child process is not a shell-command grant, and opencode.json is human-owned.
$cochangeScript = Join-Path $PSScriptRoot "check-recorded-metric-cochange.ps1"
if (-not (Test-Path -LiteralPath $cochangeScript)) {
  Write-Output "PROBLEM: the recorded-metric co-change gate is missing ($cochangeScript) - the planning exit cannot judge the recorded-metric co-change"
  if ($WarnOnly) { Write-Output "RESULT: WARN (omit -WarnOnly to fail the check)"; exit 0 }
  Write-Output "RESULT: NOT DRIVABLE"; exit 2
}
$cochangeArgs = @()
if ($WarnOnly) { $cochangeArgs += '-WarnOnly' }
if ($File) { $cochangeArgs += @('-File', $File) } elseif ($Issue -gt 0) { $cochangeArgs += @('-Issue', [string]$Issue) }
$cochangeOut = & powershell -NoProfile -File $cochangeScript @cochangeArgs 2>&1
$cochangeCode = $LASTEXITCODE
foreach ($line in @($cochangeOut)) { Write-Output ([string]$line) }
if ($cochangeCode -eq 2) {
  # "could not run" must NEVER read as a refusal (1) or as clean (0) - exit 2 propagates.
  if ($WarnOnly) { Write-Output "RESULT: WARN (the recorded-metric co-change gate could not run; omit -WarnOnly to fail the check)"; exit 0 }
  Write-Output "RESULT: ERROR (the recorded-metric co-change gate could not run)"
  exit 2
}
if ($cochangeCode -ne 0) {
  $problems += "the recorded-metric co-change gate refused (see the recorded-metric co-change PROBLEM lines above)"
}

if ($problems.Count -eq 0) {
  Write-Output "RESULT: DRIVABLE (no undrivable QA rows)"
  exit 0
}
foreach ($p in $problems) { Write-Output "PROBLEM: $p" }
if ($WarnOnly) {
  Write-Output "RESULT: WARN (omit -WarnOnly to fail the check)"
  exit 0
}
Write-Output "RESULT: NOT DRIVABLE"
exit 1
