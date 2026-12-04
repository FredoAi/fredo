<#
.SYNOPSIS
  Planning-exit UI-surface gate (spec #3304): refuse a plan whose design decision was
  SKIPPED rather than RECORDED. Run before `transition planning -> implementation`.
  REACHABILITY: no grant of its own by design - it runs as a CHILD of the already-granted
  census `check-plan-drivability.ps1` (streams its lines, merges its exit code), by the
  harness -SelfTest pin, and by the committed QA runner `run-ui-surface-check.ps1`;
  `opencode.json` is unchanged. -Issue/-File select the plan, -WarnOnly exits 0, and
  -SelfTest runs the thirteen controls. Exit codes: 0 clean / 1 refused / 2 could not run.
#>
[CmdletBinding()]
param([int]$Issue = 0, [string]$File = "", [switch]$WarnOnly, [switch]$SelfTest)
$ErrorActionPreference = 'Stop'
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
function Get-Record {
  param([string]$Text, [string]$Marker)
  $out = New-Object System.Collections.Generic.List[string]
  foreach ($line in ($Text -split "`r?`n")) {
    if ($line.Trim().StartsWith($Marker) -and (Test-Value $line.Trim().Substring($Marker.Length).Trim())) { $out.Add($line.Trim().Substring($Marker.Length).Trim()) }
  }
  return $out
}
function Test-Shape {
  param([string]$Value, [string]$Kind)
  $parts = $Value -split '\|', 2
  if ($parts.Count -lt 2) { return $false }
  $head = $parts[0].Trim()
  $tail = $parts[1].Trim()
  if (-not (Test-Value $head)) { return $false }
  if ($Kind -eq 'direction') {
    if ($head.Length -lt 3 -or $tail -notmatch '^derived\s+from\s*:') { return $false }
    return (Test-Value ($tail -replace '^derived\s+from\s*:\s*', ''))
  }
  if ($tail -notmatch '^why\s*:') { return $false }
  return (Test-Value ($tail -replace '^why\s*:\s*', ''))
}
function Test-Choices {
  param([string]$Value)
  # ONE derived-choices line: three |-separated labelled segments with the EXACT labels
  # spacing/radius, typography, motion-or-state - each carrying a real (non-placeholder) value.
  $expected = @('spacing/radius', 'typography', 'motion-or-state')
  $seen = @{}
  foreach ($seg in ($Value -split '\|')) {
    $m = [regex]::Match($seg.Trim(), '^([a-z\-/]+)\s*:\s*(.*)$')
    if (-not $m.Success) { return $false }
    $label = $m.Groups[1].Value.ToLowerInvariant()
    if ($expected -notcontains $label) { return $false }
    if ($seen.ContainsKey($label)) { return $false }
    if (-not (Test-Value $m.Groups[2].Value.Trim())) { return $false }
    $seen[$label] = $true
  }
  foreach ($e in $expected) { if (-not $seen.ContainsKey($e)) { return $false } }
  return $true
}
function Get-CopyContractGap {
  param([string]$Text)
  $block = [regex]::Match($Text, '(?s)\*\*Copy contract:\*\*[ \t]*\r?\n((?:[ \t]*-[^\r\n]*\r?\n?)+)')
  if (-not $block.Success) { return "no '**Copy contract:**' block (needs one '- true: <claim> | row: <id>' and one '- false: <claim> | row: <id>' line)" }
  $trues = 0; $falses = 0
  foreach ($line in ($block.Groups[1].Value -split "`r?`n")) {
    $c = $line.Trim()
    if (-not $c) { continue }
    $m = [regex]::Match($c, '^-\s*(true|false)\s*:\s*(.*?)\s*\|\s*row\s*:\s*(.*)$'); $kind = $m.Groups[1].Value
    if (-not $m.Success) { return "a claim line must read '- true|false: <claim> | row: <id>'" }
    if (-not (Test-Value $m.Groups[2].Value)) { return "the '$kind' claim is empty or a placeholder" }
    if (-not (Test-Value $m.Groups[3].Value)) { return "the '$kind' claim carries an empty or placeholder row id" }
    if ($kind -eq 'true') { $trues++ } else { $falses++ }
  }
  if ($trues -lt 1) { return "no '- true: <claim> | row: <id>' line" }
  if ($falses -lt 1) { return "no '- false: <claim> | row: <id>' line" }
  return ""
}
function Test-PinRow {
  param([string]$Qa, [string]$Name)
  foreach ($line in ($Qa -split "`r?`n")) {
    $t = $line.Trim()
    if (-not $t.StartsWith('|') -or -not $t.Contains('[pin]') -or -not $t.ToLowerInvariant().Contains($Name.ToLowerInvariant())) { continue }
    $i = $t.IndexOf('fails if:', [System.StringComparison]::OrdinalIgnoreCase)
    if ($i -ge 0 -and (Test-Value $t.Substring($i + 9).Trim().TrimEnd('|').Trim())) { return $true }
  }
  return $false
}
function Test-Plan {
  param([string]$Text)
  $problems = New-Object System.Collections.Generic.List[string]
  $uix = Get-Section $Text 'UI/UX Expert'
  if ($null -eq $uix) { $problems.Add("no '## UI/UX Expert' section found"); return $problems }
  $flat = Strip-Examples $uix
  $body = @($flat -split "`r?`n" | Where-Object { $_.Trim() -and $_ -notmatch '^\s*#{1,6}\s' } | ForEach-Object { $_.Trim() })[0]
  if ($null -eq $body) { $problems.Add("UI/UX section has no content - write design assets, or 'N/A' plus a '**N/A reason:**' or a '**Design override:**' line"); return $problems }
  $toks = @(Get-Backticked (Strip-Examples (Get-Section $Text 'Software Architect')))
  $uiPaths = @($toks | Where-Object { $_ -match '^apps/ui/' -and $_ -notmatch ':[0-9]' -and $_ -notmatch '/(\*+)?$' } | Select-Object -Unique)
  $docPaths = @($toks | Where-Object { $_ -match '^docs/' -and $_ -match '\.md$' -and $_ -notmatch '^docs/agentic-pipeline/' -and $_ -notmatch ':[0-9]' -and ($_ -split '/')[-1] -notmatch '^\*' } | Select-Object -Unique)
  $reasons = @(Get-Record $flat '**N/A reason:**')
  $overrides = @(Get-Record $flat '**Design override:**' | Where-Object { Test-Shape $_ 'override' })
  $directions = @(Get-Record $flat '**Design direction:**')
  $names = @($directions | Where-Object { Test-Shape $_ 'direction' } | ForEach-Object { ($_ -split '\|', 2)[0].Trim() })
  $choices = @(Get-Record $flat '**Design choices:**')
  $validChoices = @($choices | Where-Object { Test-Choices $_ })
  if ($body -inotmatch '^N/?A\b') {
    if ($overrides.Count -gt 0) { $problems.Add("the section records a '**Design override:**' while its first content line is design assets ('$body') - one surface, one answer: delete the override or replace the assets with it") }
    if ($reasons.Count -gt 0) { $problems.Add("the section records a '**N/A reason:**' while its first content line is design assets ('$body') - one surface, one answer: drop the N/A reason") }
    if ($names.Count -gt 1) { foreach ($d in $directions) { $problems.Add("conflicting direction: '**Design direction:** $d' - a pinned spec records exactly ONE direction") } }
    elseif ($names.Count -eq 0) { $problems.Add("the section is pinned ('$body') but records no valid '**Design direction:** <name> | derived from: <artefact>' line - a pinned spec pins exactly one direction") }
    else {
      if (-not (Test-PinRow (Get-Section $Text 'QA Expert') $names[0])) { $problems.Add("the pinned direction '$($names[0])' has no qualifying QA row - add a '## QA Expert' row carrying '[pin]', the name '$($names[0])' and 'fails if: <the observation that turns it red>'") }
      if ($validChoices.Count -eq 0) { $problems.Add("the section is pinned ('$body') but records no valid '**Design choices:** spacing/radius: <value> | typography: <value> | motion-or-state: <value>' line - a pinned plan records exactly one derived-choices line") }
      elseif ($validChoices.Count -gt 1) { $problems.Add("a pinned plan records exactly ONE '**Design choices:**' line - got $($validChoices.Count)") }
    }
    return $problems
  }
  if ($uiPaths.Count -gt 0 -and $reasons.Count -eq 0 -and $overrides.Count -eq 0) { $problems.Add("the plan lists $($uiPaths -join ', ') under apps/ui/ but the UI/UX section is a bare N/A - record design assets, a '**N/A reason:**', or a '**Design override:** <path> | why: <why a user can never SEE its effect>'") }
  if ($reasons.Count -eq 0 -and $overrides.Count -eq 0) { $problems.Add("the UI/UX section is an N/A with no valid '**N/A reason:** <one sentence>' - every N/A must state why the work is non-visual") }
  if ($docPaths.Count -gt 0) { $gap = Get-CopyContractGap $flat; if ($gap) { $problems.Add("the plan lists $($docPaths -join ', ') (product documentation) but the N/A's '**Copy contract:**' block is incomplete: $gap") } }
  return $problems
}
function Check {
  param([int]$Number, [string]$Label, [string]$Plan, [bool]$Clean, [string[]]$Needle = @())
  $p = @(Test-Plan $Plan)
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
  param([string]$Sa, [string]$Uix, [string]$Case = 'the settings pane looks consistent', [string]$Expected = 'matches the theme', [string]$Edge = 'n/a')
  $b = [string][char]96
  return "## Software Architect`n`nFiles owned: $b$Sa$b`n`n## UI/UX Expert`n`n$Uix`n`n## QA Expert`n`n| REQ | Test case | Expected | Edge cases |`n|---|---|---|---|`n| AC3 | $Case | $Expected | $Edge |`n"
}
if ($SelfTest) {
  $script:stFail = 0
  $uiPath = 'apps/ui/src/applications/settings-app/components/SettingsSurface.tsx'
  $dir = '**Design direction:** Quiet Ledger | derived from: research/49-pipeline-ui-ux-changes.md section B'
  $choices = '**Design choices:** spacing/radius: 8px card radius, 4/8/12 spacing scale | typography: serif headings via fonts.heading | motion-or-state: 0.3s fade-in on mount'
  $dir2 = '**Design direction:** Reliquary Frame | derived from: research/49-pipeline-ui-ux-changes.md section H'
  $subject = 'A single settings surface with no new widget.'
  $assets = "### Design Assets`n`n"
  $fence = [string]([char]96) + [char]96 + [char]96
  $fx1 = New-Plan $uiPath "`n$assets$dir`n$choices" '[pin] Quiet Ledger rule under each settings header' 'the pane draws a 1px accent rule' 'fails if: the pane renders the default Chakra divider colour'
  $fx2 = New-Plan $uiPath "`nN/A"
  $fx3 = New-Plan $uiPath "`nN/A`n**Design override:** $uiPath | why: the only edit is a prop rename with no new rendered state."
  $fx4 = New-Plan $uiPath "`nN/A`n**Design override:** $uiPath"
  $fx5 = New-Plan $uiPath "`n$assets$dir`n**Design direction:** Amber Frame | derived from: research/49-pipeline-ui-ux-changes.md section G" '[pin] Quiet Ledger rule under each settings header' 'the pane draws a 1px accent rule' 'fails if: the pane renders the default Chakra divider colour'
  $fx6 = New-Plan $uiPath "`n$assets$subject"
  $fx6b = New-Plan $uiPath "`n$assets$fence`n$dir`n$fence`n`n$subject"
  $fx7 = New-Plan $uiPath "`n$assets$dir"
  $fx8 = New-Plan '.opencode/scripts/check-ui-surface-declared.ps1' "`nN/A"
  $fx9a = New-Plan 'docs/CLI_GUIDE.md' "`nN/A`n**N/A reason:** a wording correction in a help page with no new surface.`n**Copy contract:**`n- true: the guide names the flag | row: F-24"
  $fx9b = New-Plan 'docs/CLI_GUIDE.md' "`nN/A`n**N/A reason:** a wording correction in a help page with no new surface.`n**Copy contract:**`n- true: the guide names the flag | row: F-24`n- false: the flag is undocumented | row: F-25"
  $fx10 = New-Plan $uiPath "`n### Design Assets`n`n<!-- only a comment -->"
  $fx11 = New-Plan $uiPath "`n$assets**Design direction:** X | derived from: research/49-pipeline-ui-ux-changes.md section B"
  $fx12 = New-Plan $uiPath "`n$assets$dir2`n$choices" '[pin] Reliquary Frame rule under each settings header' 'the pane draws a 1px accent rule' 'fails if: the pane renders the default Chakra divider colour'
  $fx13 = New-Plan $uiPath "`n$assets$dir2" '[pin] Reliquary Frame rule under each settings header' 'the pane draws a 1px accent rule' 'fails if: the pane renders the default Chakra divider colour'
  Check 1 "pinned plan, one direction, [pin] row" $fx1 $true
  Check 2 "bare N/A over an apps/ui path names the path" $fx2 $false @($uiPath)
  Check 3 "a valid design override is honoured" $fx3 $true
  Check 4 "an override with no why: is no override" $fx4 $false @($uiPath)
  Check 5 "two directions print both lines" $fx5 $false @('Quiet Ledger', 'Amber Frame')
  $why6 = ""
  foreach ($p6 in @($fx6, $fx6b)) { $r = @(Test-Plan $p6); if ($r.Count -eq 0 -or -not (($r -join " ; ").Contains($subject))) { $why6 = "a zero-direction section must name the unpinned subject: $($r -join ' ; ')" } }
  if (-not $why6) { Write-Output "CONTROL 6 (zero directions, absent and fenced, name the subject) PASS" } else { Write-Output "CONTROL 6 (zero directions) FAIL: $why6"; $script:stFail++ }
  Check 7 "a pin with no qualifying [pin] row is refused" $fx7 $false @('Quiet Ledger')
  Check 8 "a non-UI N/A with no reason is refused" $fx8 $false @()
  $why9 = ""; $r = @(Test-Plan $fx9a); $t9 = $r -join " ; "
  if ($r.Count -eq 0 -or -not $t9.Contains("- false:")) { $why9 = "an incomplete copy contract must name the missing '- false:' half: $t9" }
  $r = @(Test-Plan $fx9b)
  if (-not $why9 -and $r.Count -ne 0) { $why9 = "a complete copy contract must be clean, got: $($r -join ' ; ')" }
  if (-not $why9) { Write-Output "CONTROL 9 (docs slice: incomplete contract refused, complete one clean) PASS" } else { Write-Output "CONTROL 9 (docs slice copy contract) FAIL: $why9"; $script:stFail++ }
  Check 10 "a heading + comment only section has no content" $fx10 $false @('UI/UX section has no content')
  Check 11 "a sub-3-character direction name is INVALID (zero directions)" $fx11 $false @('records no valid')
  Check 12 "a pinned plan WITH the derived choices line is CLEAN" $fx12 $true
  Check 13 "a pinned plan WITHOUT the derived choices line is REFUSED naming the marker" $fx13 $false @('**Design choices:**')
  if ($script:stFail -gt 0) { exit 1 } else { Write-Output "RESULT: CLEAN (13 controls)"; exit 0 }
}
try { $text = Get-PlanText -Issue $Issue -File $File } catch { Write-Output ("ERROR: " + $_.Exception.Message); exit 2 }
$problems = @(Test-Plan $text)
if ($problems.Count -eq 0) { Write-Output "RESULT: CLEAN"; exit 0 }
foreach ($p in $problems) { Write-Output ("PROBLEM: " + $p) }
if ($WarnOnly) { Write-Output "RESULT: WARN (omit -WarnOnly to fail the check)"; exit 0 }
Write-Output "RESULT: REFUSED"; exit 1
