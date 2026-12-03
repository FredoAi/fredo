<#
.SYNOPSIS
  Planning-exit a11y-row gate (spec #3306): when a plan declares motion or interactive
  chrome (a `**Motion/chrome:** present` line) OR its file list names any `apps/ui/`
  path, require the `## QA Expert` section to carry a data row for each of the three
  perceptual a11y rows (`A11Y-FOCUS`, `A11Y-REDUCED-MOTION`, `A11Y-TARGET-SIZE`). A
  `**Motion/chrome:** none | reason: <non-empty>` declaration RECORDS the omission, so
  the rows are not required (AC3). Run before `transition planning -> implementation`.

  REACHABILITY: no grant of its own by design - it runs as a CHILD of the already-granted
  census `check-plan-drivability.ps1` (streams its lines, merges its exit code) and by the
  harness `-SelfTest` pin; `opencode.json` is unchanged (the same contract the UI child
  records, `check-ui-surface-declared.ps1:5-9`).

  -Issue/-File select the plan, -WarnOnly exits 0 (advisory), and -SelfTest runs the
  built-in controls. It is READ-ONLY (writes nothing) and ASCII-only source (the harness's
  ASCII-in-a-quoted-region guard).

  Exit codes (the house 0/1/2 convention):
    0  CLEAN    rows present under a positive declaration; OR a recorded omission; OR no trigger
    1  REFUSED  rows missing under a positive declaration; a marker absent under a ui trigger;
                a malformed marker
    2  ERROR    the plan file is missing / unreadable
#>
[CmdletBinding()]
param([int]$Issue = 0, [string]$File = "", [switch]$WarnOnly, [switch]$SelfTest)
$ErrorActionPreference = 'Stop'

# The three canonical row ids (frozen literals). Defined ONCE in
# docs/agentic-pipeline/playbooks/qa-expert.md, "### Perceptual a11y rows (single-sourced)";
# a plan REFERS to them, it never restates the row text (AC4).
$A11yRowIds = @('A11Y-FOCUS', 'A11Y-REDUCED-MOTION', 'A11Y-TARGET-SIZE')

function Get-PlanText {
  param([int]$Issue, [string]$File)
  if ($File) { if (Test-Path -LiteralPath $File) { return (Get-Content -LiteralPath $File -Raw) }; throw "plan file not found: $File" }
  if ($Issue -gt 0) { $p = ".opencode/tmp/$Issue/triage.md"; if (Test-Path -LiteralPath $p) { return (Get-Content -LiteralPath $p -Raw) }; throw "plan file not found: $p" }
  throw "pass -File <path> or -Issue <N>"
}

function Get-Section {
  param([string]$Text, [string]$Heading)
  $m = [regex]::Match($Text, '(?ms)^##[ \t]+' + [regex]::Escape($Heading) + '\b.*?(?=^##[ \t]|\z)')
  if ($m.Success) { return $m.Value } else { return $null }
}

function Strip-Examples {
  param([string]$Text)
  return [regex]::Replace([regex]::Replace($Text, '(?ms)^[ \t]*(```|~~~).*?^[ \t]*\1[^\r\n]*$', ''), '(?ms)<!--.*?-->', '')
}

function Strip-Quotes {
  param([string]$Text)
  # A blockquote line ('> ...') is prose, never a QA data row: the id must be a LEADING
  # token of a TABLE cell, never text quoted in a policy note or a fenced example.
  return [regex]::Replace($Text, '(?m)^[ \t]*>.*$', '')
}

function Get-Backticked {
  param([string]$Text)
  $out = New-Object System.Collections.Generic.List[string]
  foreach ($m in [regex]::Matches($Text, '`([^`\r\n]+)`')) { $out.Add($m.Groups[1].Value.Trim()) }
  return $out
}

function Test-Value {
  param([string]$Value)
  if ([string]::IsNullOrWhiteSpace($Value)) { return $false }
  $t = $Value.Trim()
  if ($t -match '^<.*>$' -or $t -imatch '\bTBD\b|\bTODO\b') { return $false } else { return $true }
}

function Get-Marker {
  param([string]$Text)
  # The marker is an ordinary UNINDENTED line beginning '**Motion/chrome:**', read by the
  # SAME line-prefix idiom the UI-surface gate uses (after stripping fences + HTML comments).
  $flat = Strip-Examples $Text
  foreach ($line in ($flat -split "`r?`n")) {
    $t = $line.Trim()
    if ($t.StartsWith('**Motion/chrome:**')) { return $t.Substring('**Motion/chrome:**'.Length).Trim() }
  }
  return $null
}

function Classify-Marker {
  # The caller distinguishes 'absent' (no marker line) from an EMPTY value before calling
  # this, because a typed [string] parameter coerces $null to '' and would erase the
  # difference. An empty value here is malformed, never absent.
  param([string]$Value)
  if ($Value -imatch '^present\b') { return 'present' }
  if ($Value -imatch '^none\b') {
    $m = [regex]::Match($Value, '(?i)reason\s*:\s*(.+)$')
    if ($m.Success -and (Test-Value $m.Groups[1].Value)) { return 'none' }
    return 'malformed'
  }
  return 'malformed'
}

function Get-QaRowIds {
  param([string]$Qa)
  # The id is the LEADING token of the Test-case cell (the SECOND cell of a QA data row).
  # A fenced block or a quote that merely QUOTES the ids is not a data row and never counts.
  $found = New-Object System.Collections.Generic.List[string]
  $flat = Strip-Quotes (Strip-Examples $Qa)
  foreach ($line in ($flat -split "`r?`n")) {
    $t = $line.Trim()
    if (-not $t.StartsWith('|')) { continue }
    $cells = @($t.Trim().Trim('|') -split '\|' | ForEach-Object { $_.Trim() })
    if ($cells.Count -lt 2) { continue }
    if ($cells[0] -match '^:?-{2,}:?$') { continue }                 # separator row
    if ($cells[0] -imatch '^(req|case|id|ac|test)\b') { continue }   # header row
    $m = [regex]::Match($cells[1], '^(A11Y-FOCUS|A11Y-REDUCED-MOTION|A11Y-TARGET-SIZE)\b')
    if ($m.Success) { $found.Add($m.Groups[1].Value) }
  }
  return $found.ToArray()
}

function Test-A11yPlan {
  param([string]$Text)
  $problems = New-Object System.Collections.Generic.List[string]
  $uix = Get-Section $Text 'UI/UX Expert'
  if ($null -eq $uix) { $problems.Add("no '## UI/UX Expert' section found"); return $problems }
  $toks = @(Get-Backticked (Strip-Examples (Get-Section $Text 'Software Architect')))
  $uiPaths = @($toks | Where-Object { $_ -match '^apps/ui/' -and $_ -notmatch ':[0-9]' -and $_ -notmatch '/(\*+)?$' } | Select-Object -Unique)
  $uiTrigger = ($uiPaths.Count -gt 0)
  $marker = Get-Marker $uix
  if ($null -eq $marker) {
    # No declaration. A ui trigger means the design decision was SKIPPED -> refuse.
    if ($uiTrigger) {
      $problems.Add("the plan lists $($uiPaths -join ', ') under apps/ui/ but the UI/UX section carries no '**Motion/chrome:**' line - declare '**Motion/chrome:** present | <the animated/interactive surface(s)>' or '**Motion/chrome:** none | reason: <why>'")
    }
    return $problems
  }
  $kind = Classify-Marker $marker
  if ($kind -eq 'malformed') {
    $problems.Add("the UI/UX '**Motion/chrome:**' line is malformed ('$marker') - it must begin 'present | <surface(s)>' or 'none | reason: <a non-empty reason>'")
    return $problems
  }
  if ($kind -eq 'none') { return $problems }  # omission RECORDED; the rows are not required (AC3)
  # kind -eq 'present': the three rows are required.
  $ids = @(Get-QaRowIds (Get-Section $Text 'QA Expert'))
  foreach ($id in $A11yRowIds) {
    if ($ids -notcontains $id) {
      $problems.Add("the UI/UX section declares motion/interactive chrome but the '## QA Expert' section has no data row whose Test-case cell LEADS with '$id' - add a row for it (definition: docs/agentic-pipeline/playbooks/qa-expert.md)")
    }
  }
  return $problems
}

function Check {
  param([int]$Number, [string]$Label, [string]$Plan, [bool]$Clean, [string[]]$Needle = @())
  $p = @(Test-A11yPlan $Plan)
  $text = $p -join " ; "
  $why = ""
  if ($Clean -and $p.Count -ne 0) { $why = "expected zero problems, got: $text" }
  if (-not $Clean -and $p.Count -eq 0) { $why = "expected a refusal, got no problem" }
  if (-not $why -and -not $Clean) { foreach ($n in $Needle) { if (-not $text.Contains($n)) { $why = "the refusal does not mention '$n': $text"; break } } }
  if (-not $why) { Write-Output "CONTROL $Number ($Label) PASS"; return }
  Write-Output "CONTROL $Number ($Label) FAIL: $why"
  $script:stFail++
}

function New-Plan {
  param([string]$Sa, [string]$Uix, [string]$Qa = "")
  $b = [string][char]96
  if (-not $Qa) { $Qa = "| REQ | Test case | Expected | Edge cases |`n|---|---|---|---|`n| R-X | a tile opens the application | the application opens | none |" }
  return "## Software Architect`n`nFiles owned: $b$Sa$b`n`n## UI/UX Expert`n`n$Uix`n`n## QA Expert`n`n$Qa`n"
}

if ($SelfTest) {
  $script:stFail = 0
  $uiPath = 'apps/ui/src/applications/home/components/launcher/LauncherShell.tsx'
  $reason = "N/A`n**N/A reason:** a copy-only tile-label correction with no new surface."
  $present = "**Motion/chrome:** present | the launcher tiles animate in on open."
  $none = "**Motion/chrome:** none | reason: the surface has neither motion nor interactive chrome."
  $noneEmpty = "**Motion/chrome:** none | reason:"
  $rows =
    "| REQ | Test case | Expected | Edge cases |`n" +
    "|---|---|---|---|`n" +
    "| R-1 | A11Y-FOCUS: focus ring visible under keyboard focus | rendered state: both theme presets | fails if: no ring in both presets |`n" +
    "| R-2 | A11Y-REDUCED-MOTION: animation suppressed under the reduce preference | rendered state: reduce (loaded-CSSOM read) | fails if: no suppression rule |`n" +
    "| R-3 | A11Y-TARGET-SIZE: interactive targets at or above 24x24 CSS px | rendered state: theme-independent | fails if: an interactive control measures 20x20 |"
  $partial =
    "| REQ | Test case | Expected | Edge cases |`n" +
    "|---|---|---|---|`n" +
    "| R-1 | A11Y-FOCUS: focus ring visible under keyboard focus | rendered state: both theme presets | fails if: no ring in both presets |`n" +
    "| R-X | a tile opens the application | the application opens | none |"

  $fxPresentRows = New-Plan $uiPath "`n$reason`n$present" $rows
  $fxMutant = New-Plan $uiPath "`n$reason`n$present"
  $fxPartial = New-Plan $uiPath "`n$reason`n$present" $partial
  $fxNone = New-Plan $uiPath "`n$reason`n$none"
  $fxNoneEmpty = New-Plan $uiPath "`n$reason`n$noneEmpty"
  $fxNoSurface = New-Plan '.opencode/scripts/check-a11y-rows-declared.ps1' "`n$reason"
  $fxNoUiPresent = New-Plan '.opencode/scripts/whatever.ps1' "`n$reason`n$present"
  $fxNoUiPresentRows = New-Plan '.opencode/scripts/whatever.ps1' "`n$reason`n$present" $rows

  Check 1 "present marker + all three rows -> clean" $fxPresentRows $true
  Check 2 "MUTANT: surface present, rows omitted -> refused, names all three ids" $fxMutant $false @('A11Y-FOCUS', 'A11Y-REDUCED-MOTION', 'A11Y-TARGET-SIZE')
  Check 3 "present marker + two rows omitted -> refused, names exactly the two missing" $fxPartial $false @('A11Y-REDUCED-MOTION', 'A11Y-TARGET-SIZE')
  Check 4 "none | reason: -> clean (omission RECORDED, no rows required)" $fxNone $true
  Check 5 "none with an EMPTY reason -> refused (malformed)" $fxNoneEmpty $false @('malformed')
  Check 6 "NON-VACUITY: no apps/ui path + no marker -> clean WITHOUT rows" $fxNoSurface $true
  Check 7 "ui path + marker ABSENT -> refused (declaration skipped)" (New-Plan $uiPath "`n$reason") $false @('Motion/chrome')
  Check 8 "marker present without a ui path -> rows required (the marker is a trigger)" $fxNoUiPresent $false @('A11Y-FOCUS', 'A11Y-REDUCED-MOTION', 'A11Y-TARGET-SIZE')
  Check 9 "marker present without a ui path + all rows -> clean" $fxNoUiPresentRows $true

  # The file-path control: a non-existent -File is exit 2 (could not run), never 0/1.
  $why10 = ""
  try { [void](Get-PlanText -Issue 0 -File ".opencode/scripts/__no_such_a11y_plan__.md"); $why10 = "a non-existent -File must throw (so the caller exits 2)" }
  catch { if ($_.Exception.Message -notmatch 'plan file not found') { $why10 = "the file-not-found error must name 'plan file not found': $($_.Exception.Message)" } }
  if (-not $why10) { Write-Output "CONTROL 10 (a non-existent -File reads as exit 2) PASS" } else { Write-Output "CONTROL 10 (file-not-found) FAIL: $why10"; $script:stFail++ }

  if ($script:stFail -gt 0) { exit 1 } else { Write-Output "RESULT: CLEAN (10 controls)"; exit 0 }
}

try { $text = Get-PlanText -Issue $Issue -File $File } catch { Write-Output ("ERROR: " + $_.Exception.Message); exit 2 }
$problems = @(Test-A11yPlan $text)
if ($problems.Count -eq 0) { Write-Output "RESULT: CLEAN"; exit 0 }
foreach ($p in $problems) { Write-Output ("PROBLEM: " + $p) }
if ($WarnOnly) { Write-Output "RESULT: WARN (omit -WarnOnly to fail the check)"; exit 0 }
Write-Output "RESULT: REFUSED"; exit 1
