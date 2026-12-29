# families-fixture.ps1 -- the committed fixture driver for the `families` read (Spec #3614 AC1).
#
# ONE committed driver replaces the per-round ad-hoc probe the durable suite
# (.opencode/tests/pipeline-health-measures/functional.md F-29..F-41) used to need. It plants
# BOTH roots the family token join reads:
#
#   * the RECORD root -- <store>/state/issues/<id>.jsonl under a throwaway FREDO_MOCK_STORE
#     store (app/metrics.rs:238-249 state_dir honours FREDO_MOCK_STORE);
#   * the DISPATCH root -- <root>/.opencode/tmp/936001/dispatch-orchestrator.json and
#     936002/dispatch-qa-expert.json (app/dispatch.rs:200-202 dispatch_dir is
#     project_root()-anchored and is NOT redirected by FREDO_MOCK_STORE);
#
# plus an export file <store>/families-export.json (the same three rows as the committed
# families-export-matched.json). It invokes the shipped read with CWD at the repo/worktree root,
# prints the output plus EXITCODE=<n>, and sweeps the store and both dispatch dirs in `finally`.
#
# Namespace rule: every family fixture id/session is the SHIPPED builder's 936xxx allocation
# (New-MockHealthFamilyStore, .opencode/scripts/test-scripts.ps1:5806-5841). `-Action SelfTest`
# compares the driver's constants and the committed export fixtures' matched session ids against
# that builder and REFUSES a drift (exit 1, printing DRIFT: <detail>) -- a drift is never absorbed.
#
# ASCII-only by construction: PowerShell 5.1 decodes a BOM-less .ps1 through the local code page,
# so no quoted string may carry a non-ASCII character.
param(
  [string]$Action = "Run",
  [string]$World = "base",
  [string]$Issue = "",
  [switch]$All,
  [switch]$Json,
  [string]$TokenExport = "",
  [string]$StoreDir = ""
)

# The 936xxx base-world allocation (the shipped builder's). The harness drift pin reads these
# two declarations by name; keep the array shape and the quoted literals.
$script:FamIds = @("936001", "936002")
$script:FamSessions = @("ses_fam_936001", "ses_fam_936002")
$script:FamOutside = "ses_other_spec"
$script:FamMatchedExportRel = ".opencode/tests/pipeline-health-measures/fixtures/families-export-matched.json"

function Get-FamRepoRoot {
  # Walk up from the driver's own directory first (the shipped path AND a scratch copy under
  # .opencode/tmp/* both resolve here), then fall back to `git rev-parse --show-toplevel`.
  $cursor = $PSScriptRoot
  while (-not [string]::IsNullOrEmpty($cursor)) {
    if (Test-Path -LiteralPath (Join-Path $cursor ".opencode\scripts\pipeline-state.rs") -PathType Leaf) {
      return (Resolve-Path -LiteralPath $cursor).Path
    }
    $parent = Split-Path -Parent $cursor
    if ([string]::IsNullOrEmpty($parent) -or $parent -eq $cursor) { break }
    $cursor = $parent
  }
  try {
    $top = & git rev-parse --show-toplevel 2>$null
    if ($LASTEXITCODE -eq 0 -and -not [string]::IsNullOrEmpty($top)) {
      $t = ([string]$top).Trim()
      if (Test-Path -LiteralPath (Join-Path $t ".opencode\scripts\pipeline-state.rs") -PathType Leaf) { return $t }
    }
  } catch { }
  return $null
}

function Get-FamTs {
  param([int]$Hours)
  $t = [datetime]::new(2026, 1, 1, 0, 0, 0, [System.DateTimeKind]::Utc).AddHours($Hours)
  return $t.ToString("yyyy'-'MM'-'dd'T'HH':'mm':'ss", [System.Globalization.CultureInfo]::InvariantCulture) + "+00:00"
}

function New-FamEvent {
  # Same record shape as the harness helper New-MockHealthEvent
  # (test-scripts.ps1:3943-3975): ordered keys, entity.issueId, attributes, message.
  param(
    [string]$Ts,
    [string]$EventId,
    [string]$EventName,
    [string]$IssueId,
    [string]$Phase = "backlog",
    [string]$Outcome = "success",
    [string]$Actor = "orchestrator",
    [hashtable]$Attributes = @{},
    [string]$Message = $EventName
  )
  $entity = if ([string]::IsNullOrEmpty($IssueId)) { @{} } else { @{ issueId = $IssueId } }
  return ([ordered]@{
    ts         = $Ts
    event_id   = $EventId
    event_name = $EventName
    actor      = $Actor
    phase      = $Phase
    outcome    = $Outcome
    entity     = $entity
    attributes = $Attributes
    message    = $Message
  } | ConvertTo-Json -Compress -Depth 5)
}

function Write-FamLog {
  param([string]$Store, [string]$IssueNum, [string[]]$Events)
  $dir = Join-Path $Store "state\issues"
  New-Item -ItemType Directory -Path $dir -Force | Out-Null
  [System.IO.File]::WriteAllText((Join-Path $dir "$IssueNum.jsonl"), (($Events -join "`n") + "`n"), [System.Text.UTF8Encoding]::new($false))
}

function ConvertFrom-FamJsonRows {
  # Parse a JSON text into a flat row array. foreach ENUMERATES a top-level JSON array (a
  # PowerShell pipeline would hand ConvertFrom-Json's single array object through unwrapped).
  param([string]$Raw)
  $parsed = $Raw | ConvertFrom-Json
  $rows = @()
  foreach ($item in $parsed) {
    $rows += $item
  }
  return $rows
}

function Get-FamExportJson {
  $rows = @(
    ('{"session_id":"' + $script:FamSessions[0] + '","input_tokens":800,"output_tokens":300,"reasoning_tokens":60,"cost_usd":0.80}'),
    ('{"session_id":"' + $script:FamSessions[1] + '","input_tokens":400,"output_tokens":100,"reasoning_tokens":40,"cost_usd":0.40}'),
    ('{"session_id":"' + $script:FamOutside + '","input_tokens":7777,"output_tokens":7777,"reasoning_tokens":7777,"cost_usd":7.77}')
  )
  return ("[" + ($rows -join ",") + "]")
}

function Write-FamExport {
  param([string]$Store)
  $path = Join-Path $Store "families-export.json"
  [System.IO.File]::WriteAllText($path, (Get-FamExportJson), [System.Text.UTF8Encoding]::new($false))
  return $path
}

function Write-FamRecordWorld {
  param([string]$Store, [string]$World)
  New-Item -ItemType Directory -Path (Join-Path $Store "state\issues") -Force | Out-Null
  $id0 = $script:FamIds[0]
  $id1 = $script:FamIds[1]
  if ($World -eq "base") {
    # 936001 is the lineage root; 936002 revises it -- ONE two-slice family.
    Write-FamLog $Store $id0 @(
      (New-FamEvent -Ts (Get-FamTs 0) -EventId ("fam-" + $id0 + "-c") -EventName "create-issue" -IssueId $id0 -Actor "product-owner" -Attributes @{ revises = "none" }),
      (New-FamEvent -Ts (Get-FamTs 0) -EventId ("fam-" + $id0 + "-p") -EventName "phase.started" -IssueId $id0 -Phase "planning"),
      (New-FamEvent -Ts (Get-FamTs 4) -EventId ("fam-" + $id0 + "-a") -EventName "audit.verdict" -IssueId $id0 -Phase "audit" -Outcome "passed" -Actor "auditor" -Attributes @{ storyPoints = "3" })
    )
    Write-FamLog $Store $id1 @(
      (New-FamEvent -Ts (Get-FamTs 1) -EventId ("fam-" + $id1 + "-c") -EventName "create-issue" -IssueId $id1 -Actor "product-owner" -Attributes @{ revises = $id0 }),
      (New-FamEvent -Ts (Get-FamTs 1) -EventId ("fam-" + $id1 + "-p") -EventName "phase.started" -IssueId $id1 -Phase "planning"),
      (New-FamEvent -Ts (Get-FamTs 5) -EventId ("fam-" + $id1 + "-a") -EventName "audit.verdict" -IssueId $id1 -Phase "audit" -Outcome "passed" -Actor "auditor" -Attributes @{ storyPoints = "2" })
    )
  } elseif ($World -eq "extended") {
    # Record-only worlds (NO dispatch dirs). F-36 P/Q/R/S + dangling; F-34 chain; F-35 label pair.
    Write-FamLog $Store "936301" @((New-FamEvent -Ts (Get-FamTs 0) -EventId "fam-936301-c" -EventName "create-issue" -IssueId "936301" -Actor "product-owner" -Attributes @{ revises = "none"; featureLabels = "zulu,alfa" }))
    Write-FamLog $Store "936302" @((New-FamEvent -Ts (Get-FamTs 0) -EventId "fam-936302-c" -EventName "create-issue" -IssueId "936302" -Actor "product-owner" -Attributes @{ revises = "none"; featureLabels = "alfa,zulu" }))
    Write-FamLog $Store "936303" @((New-FamEvent -Ts (Get-FamTs 0) -EventId "fam-936303-c" -EventName "create-issue" -IssueId "936303" -Actor "product-owner" -Attributes @{ revises = "936301" }))
    Write-FamLog $Store "936310" @((New-FamEvent -Ts (Get-FamTs 0) -EventId "fam-936310-c" -EventName "create-issue" -IssueId "936310" -Actor "product-owner" -Attributes @{ revises = "none" }))
    Write-FamLog $Store "936311" @((New-FamEvent -Ts (Get-FamTs 0) -EventId "fam-936311-c" -EventName "create-issue" -IssueId "936311" -Actor "product-owner" -Attributes @{ revises = "936310" }))
    Write-FamLog $Store "936320" @((New-FamEvent -Ts (Get-FamTs 0) -EventId "fam-936320-c" -EventName "create-issue" -IssueId "936320" -Actor "product-owner" -Attributes @{ revises = "none"; featureLabels = "solo" }))
    Write-FamLog $Store "936330" @((New-FamEvent -Ts (Get-FamTs 0) -EventId "fam-936330-c" -EventName "create-issue" -IssueId "936330" -Actor "product-owner" -Attributes @{ revises = "none" }))
    Write-FamLog $Store "936340" @((New-FamEvent -Ts (Get-FamTs 0) -EventId "fam-936340-c" -EventName "create-issue" -IssueId "936340" -Actor "product-owner" -Attributes @{ revises = "936399" }))
    Write-FamLog $Store "936401" @((New-FamEvent -Ts (Get-FamTs 0) -EventId "fam-936401-c" -EventName "create-issue" -IssueId "936401" -Actor "product-owner" -Attributes @{ revises = "none" }))
    Write-FamLog $Store "936402" @((New-FamEvent -Ts (Get-FamTs 0) -EventId "fam-936402-c" -EventName "create-issue" -IssueId "936402" -Actor "product-owner" -Attributes @{ revises = "936401" }))
    Write-FamLog $Store "936403" @((New-FamEvent -Ts (Get-FamTs 0) -EventId "fam-936403-c" -EventName "create-issue" -IssueId "936403" -Actor "product-owner" -Attributes @{ revises = "936402" }))
    Write-FamLog $Store "936411" @((New-FamEvent -Ts (Get-FamTs 0) -EventId "fam-936411-c" -EventName "create-issue" -IssueId "936411" -Actor "product-owner" -Attributes @{ revises = "none"; featureLabels = "fam-alfa" }))
    Write-FamLog $Store "936412" @((New-FamEvent -Ts (Get-FamTs 0) -EventId "fam-936412-c" -EventName "create-issue" -IssueId "936412" -Actor "product-owner" -Attributes @{ revises = "none"; featureLabels = "fam-alfa" }))
  } elseif ($World -eq "one") {
    Write-FamLog $Store "936421" @((New-FamEvent -Ts (Get-FamTs 0) -EventId "fam-936421-c" -EventName "create-issue" -IssueId "936421" -Actor "product-owner" -Attributes @{ revises = "none" }))
  }
}

function Get-FamExistingDispatchDirs {
  param([string]$Root, [string]$World)
  $existing = @()
  if ($World -eq "base") {
    foreach ($id in $script:FamIds) {
      $dir = Join-Path $Root (".opencode\tmp\" + $id)
      if (Test-Path -LiteralPath $dir) { $existing += $dir }
    }
  }
  return $existing
}

function Plant-FamWorld {
  param([string]$Root, [string]$Store, [string]$World)
  $dispatchDirs = @()
  Write-FamRecordWorld -Store $Store -World $World
  $export = Write-FamExport -Store $Store
  if ($World -eq "base") {
    $roles = @("orchestrator", "qa-expert")
    for ($i = 0; $i -lt $script:FamIds.Count; $i++) {
      $id = $script:FamIds[$i]
      $dir = Join-Path $Root (".opencode\tmp\" + $id)
      New-Item -ItemType Directory -Path $dir -Force | Out-Null
      $rec = '{"role":"' + $roles[$i] + '","target":"fixture","branch":"spec/3614","phase":"implementation","round":1,"recordedAt":"2026-01-01T00:00:00+00:00","session":"' + $script:FamSessions[$i] + '"}'
      [System.IO.File]::WriteAllText((Join-Path $dir ("dispatch-" + $roles[$i] + ".json")), $rec, [System.Text.UTF8Encoding]::new($false))
      $dispatchDirs += $dir
    }
  }
  return [pscustomobject]@{ Store = $Store; Export = $export; DispatchDirs = $dispatchDirs }
}

function Remove-FamPlanted {
  param([string]$Root, [string]$Store, [string]$World)
  $dirs = @()
  if ($World -eq "base") {
    foreach ($id in $script:FamIds) { $dirs += (Join-Path $Root (".opencode\tmp\" + $id)) }
  }
  foreach ($d in $dirs) {
    if (Test-Path -LiteralPath $d) { Remove-Item -LiteralPath $d -Recurse -Force -ErrorAction SilentlyContinue }
  }
  if (-not [string]::IsNullOrEmpty($Store) -and (Test-Path -LiteralPath $Store)) {
    Remove-Item -LiteralPath $Store -Recurse -Force -ErrorAction SilentlyContinue
  }
}

function Invoke-FamRead {
  param([string]$Root, [string]$Store, [string[]]$MachineArgs)
  $prevStore = $env:FREDO_MOCK_STORE
  $prevEncoding = [Console]::OutputEncoding
  try {
    $env:FREDO_MOCK_STORE = $Store
    [Console]::OutputEncoding = [System.Text.Encoding]::UTF8
    Push-Location -LiteralPath $Root
    try {
      $out = & rust-script .opencode/scripts/pipeline-state.rs @MachineArgs 2>&1
      $code = $LASTEXITCODE
      $lines = @()
      if ($null -ne $out) { $lines = @($out) }
      return @{ Output = $lines; Code = [int]$code }
    } finally {
      Pop-Location
    }
  } catch {
    return @{ Output = @(("ERROR: " + $_.Exception.Message)); Code = 2 }
  } finally {
    [Console]::OutputEncoding = $prevEncoding
    $env:FREDO_MOCK_STORE = $prevStore
  }
}

function Add-FamSetCompare {
  param(
    [System.Collections.Generic.List[string]]$Messages,
    [string[]]$Left,
    [string[]]$Right,
    [string]$LeftLabel,
    [string]$RightLabel
  )
  $l = @($Left | Sort-Object -Unique)
  $r = @($Right | Sort-Object -Unique)
  $onlyL = @($l | Where-Object { $r -notcontains $_ })
  $onlyR = @($r | Where-Object { $l -notcontains $_ })
  if ($onlyL.Count -gt 0 -or $onlyR.Count -gt 0) {
    $Messages.Add($LeftLabel + " [" + ($l -join ",") + "] disagree with " + $RightLabel + " [" + ($r -join ",") + "] (only in " + $LeftLabel + ": " + ($onlyL -join ",") + "; only in " + $RightLabel + ": " + ($onlyR -join ",") + ")")
  }
}

function Compare-FamRows {
  param([object[]]$A, [object[]]$B)
  if ($A.Count -ne $B.Count) { return ("row count " + $A.Count + " vs " + $B.Count) }
  foreach ($ra in $A) {
    $sid = [string]$ra.session_id
    $rb = @($B | Where-Object { [string]$_.session_id -eq $sid })
    if ($rb.Count -ne 1) { return ("session '" + $sid + "' appears " + $rb.Count + " time(s) in the committed fixture") }
    $rb0 = $rb[0]
    foreach ($k in @("input_tokens", "output_tokens", "reasoning_tokens")) {
      if ([string]$ra.$k -ne [string]$rb0.$k) { return ("session '" + $sid + "' " + $k + ": driver " + $ra.$k + " vs fixture " + $rb0.$k) }
    }
    if ([math]::Abs([double]$ra.cost_usd - [double]$rb0.cost_usd) -gt 0.0000001) {
      return ("session '" + $sid + "' cost_usd: driver " + $ra.cost_usd + " vs fixture " + $rb0.cost_usd)
    }
  }
  return $null
}

function Get-FamDrift {
  param([string]$Root)
  $messages = [System.Collections.Generic.List[string]]::new()
  $missing = [System.Collections.Generic.List[string]]::new()
  $testScripts = Join-Path $Root ".opencode\scripts\test-scripts.ps1"
  if (-not (Test-Path -LiteralPath $testScripts -PathType Leaf)) { $missing.Add($testScripts) }
  $fixturesDir = Join-Path $Root ".opencode\tests\pipeline-health-measures\fixtures"
  $matchedPath = Join-Path $fixturesDir "families-export-matched.json"
  $unreadablePath = Join-Path $fixturesDir "families-export-unreadable-row.json"
  $objectPath = Join-Path $fixturesDir "families-export-object.json"
  foreach ($p in @($matchedPath, $unreadablePath, $objectPath)) {
    if (-not (Test-Path -LiteralPath $p -PathType Leaf)) { $missing.Add($p) }
  }
  if ($missing.Count -gt 0) {
    return [pscustomobject]@{ Messages = @(); Missing = $missing.ToArray() }
  }

  # The AUTHORITY: the shipped builder New-MockHealthFamilyStore (test-scripts.ps1:5806-5841).
  $src = [System.IO.File]::ReadAllText($testScripts, [System.Text.Encoding]::UTF8)
  $bm = [regex]::Match($src, '(?s)function\s+New-MockHealthFamilyStore\s*\{.*?\n\}')
  if (-not $bm.Success) {
    $missing.Add("New-MockHealthFamilyStore in " + $testScripts)
    return [pscustomobject]@{ Messages = @(); Missing = $missing.ToArray() }
  }
  $body = $bm.Value
  $builderIds = @([regex]::Matches($body, 'Add-MockHealthLog\s+\$store\s+"(\d+)"') | ForEach-Object { $_.Groups[1].Value } | Sort-Object -Unique)
  $builderDispatchIds = @([regex]::Matches($body, '\bid\s*=\s*"(\d+)"') | ForEach-Object { $_.Groups[1].Value } | Sort-Object -Unique)
  $builderSessions = @([regex]::Matches($body, 'session\s*=\s*"(ses_[^"]+)"') | ForEach-Object { $_.Groups[1].Value } | Sort-Object -Unique)
  if ($builderIds.Count -eq 0 -or $builderSessions.Count -eq 0) {
    $missing.Add("ids/sessions parsed from New-MockHealthFamilyStore in " + $testScripts)
    return [pscustomobject]@{ Messages = @(); Missing = $missing.ToArray() }
  }

  $driverIds = @($script:FamIds | Sort-Object -Unique)
  $driverSessions = @($script:FamSessions | Sort-Object -Unique)
  Add-FamSetCompare $messages $builderIds $driverIds "the shipped builder ids" "the driver constants"
  Add-FamSetCompare $messages $builderIds $builderDispatchIds "the shipped builder Add-MockHealthLog ids" "the shipped builder dispatch-table ids"
  Add-FamSetCompare $messages $builderSessions $driverSessions "the shipped builder sessions" "the driver constants"

  # The committed export fixtures.
  try {
    $matchedRaw = [System.IO.File]::ReadAllText($matchedPath, [System.Text.Encoding]::UTF8)
    $unreadableRaw = [System.IO.File]::ReadAllText($unreadablePath, [System.Text.Encoding]::UTF8)
    $objectRaw = [System.IO.File]::ReadAllText($objectPath, [System.Text.Encoding]::UTF8)
    $matchedRows = ConvertFrom-FamJsonRows $matchedRaw
    $unreadableRows = ConvertFrom-FamJsonRows $unreadableRaw
    $objectRoot = $objectRaw | ConvertFrom-Json
  } catch {
    $messages.Add("a committed export fixture could not be parsed: " + $_.Exception.Message)
    return [pscustomobject]@{ Messages = $messages.ToArray(); Missing = @() }
  }
  $matchedSessions = @($matchedRows | ForEach-Object { [string]$_.session_id } | Where-Object { $_ -ne "" } | Sort-Object -Unique)
  $expectedMatched = @((@($script:FamSessions) + @($script:FamOutside)) | Sort-Object -Unique)
  Add-FamSetCompare $messages $expectedMatched $matchedSessions "the driver's expected matched-export sessions" "the committed families-export-matched.json session ids"

  $plantedRows = ConvertFrom-FamJsonRows (Get-FamExportJson)
  $rowDiff = Compare-FamRows $plantedRows $matchedRows
  if ($null -ne $rowDiff) {
    $messages.Add("the driver's planted export rows disagree with the committed families-export-matched.json: " + $rowDiff)
  }

  $unreadableSessions = @($unreadableRows | ForEach-Object { [string]$_.session_id } | Where-Object { $_ -ne "" } | Sort-Object -Unique)
  if ($unreadableSessions.Count -ne 1 -or ($driverSessions -notcontains $unreadableSessions[0])) {
    $messages.Add("the committed families-export-unreadable-row.json matched session id [" + ($unreadableSessions -join ",") + "] is not one of the driver's base sessions [" + ($driverSessions -join ",") + "]")
  }
  $objectSessions = @()
  foreach ($orow in $objectRoot.rows) { $osid = [string]$orow.session_id; if ($osid -ne "") { $objectSessions += $osid } }
  $objectSessions = @($objectSessions | Sort-Object -Unique)
  if ($objectSessions.Count -ne 1 -or ($driverSessions -notcontains $objectSessions[0])) {
    $messages.Add("the committed families-export-object.json session id [" + ($objectSessions -join ",") + "] is not one of the driver's base sessions [" + ($driverSessions -join ",") + "]")
  }

  return [pscustomobject]@{ Messages = $messages.ToArray(); Missing = @() }
}

function Get-FamReadingFailures {
  param([string]$JsonText)
  $fails = [System.Collections.Generic.List[string]]::new()
  $j = $null
  try { $j = $JsonText | ConvertFrom-Json } catch {
    $fails.Add("the families --json output is not valid JSON: " + $_.Exception.Message)
    return $fails.ToArray()
  }
  $rows = @()
  foreach ($fr in $j.families) { $rows += $fr }
  if ($rows.Count -ne 1) { $fails.Add("expected 1 family row, got " + $rows.Count); return $fails.ToArray() }
  $row = $rows[0]
  $expFamily = "revises:#" + $script:FamIds[0]
  if ([string]$row.family -ne $expFamily) { $fails.Add("family must be '" + $expFamily + "', got '" + $row.family + "'") }
  $expMembers = ($script:FamIds -join ",")
  if ((@($row.members | ForEach-Object { [string]$_ }) -join ",") -ne $expMembers) {
    $fails.Add("members must be [" + $expMembers + "], got [" + (@($row.members) -join ",") + "]")
  }
  if ([int]$row.slices -ne 2) { $fails.Add("slices must be 2, got '" + $row.slices + "'") }
  if ([int]$row.story_points_total -ne 5) { $fails.Add("story_points_total must be 5, got '" + $row.story_points_total + "'") }
  $t = $row.tokens
  if ([string]$t.state -ne "present") { $fails.Add("tokens.state must be 'present', got '" + $t.state + "'") }
  if ($null -eq $t.input_tokens -or [int]$t.input_tokens -ne 1200) { $fails.Add("tokens.input_tokens must be 1200, got '" + $t.input_tokens + "'") }
  if ($null -eq $t.output_tokens -or [int]$t.output_tokens -ne 400) { $fails.Add("tokens.output_tokens must be 400, got '" + $t.output_tokens + "'") }
  if ($null -eq $t.reasoning_tokens -or [int]$t.reasoning_tokens -ne 100) { $fails.Add("tokens.reasoning_tokens must be 100, got '" + $t.reasoning_tokens + "'") }
  if ($null -eq $t.cost_usd -or [math]::Abs([double]$t.cost_usd - 1.20) -gt 0.0001) { $fails.Add("tokens.cost_usd must be 1.20, got '" + $t.cost_usd + "'") }
  if ([int]$t.sessions_matched -ne 2) { $fails.Add("tokens.sessions_matched must be 2, got '" + $t.sessions_matched + "'") }
  if ([int]$t.rows_contributed -ne 2) { $fails.Add("tokens.rows_contributed must be 2, got '" + $t.rows_contributed + "'") }
  if ($null -eq $t.per_story_point -or [math]::Abs([double]$t.per_story_point - 340.0) -gt 0.0001) { $fails.Add("tokens.per_story_point must be 340.0, got '" + $t.per_story_point + "'") }
  if ([int]$j.population.token_export_rows -ne 3) { $fails.Add("population.token_export_rows must be 3, got '" + $j.population.token_export_rows + "'") }
  if ([int]$j.population.token_export_matched -ne 2) { $fails.Add("population.token_export_matched must be 2, got '" + $j.population.token_export_matched + "'") }
  return $fails.ToArray()
}

function Test-FamDeps {
  param([string]$Root)
  $shim = Join-Path $Root ".opencode\scripts\pipeline-state.rs"
  if (-not (Test-Path -LiteralPath $shim -PathType Leaf)) { Write-Host ("ERROR: missing dependency: " + $shim); return $false }
  if (-not (Get-Command rust-script -ErrorAction SilentlyContinue)) { Write-Host "ERROR: missing dependency: rust-script is not on PATH"; return $false }
  return $true
}

function Invoke-FamSelfTest {
  $root = Get-FamRepoRoot
  if (-not $root) { Write-Host "ERROR: cannot resolve the repo/worktree root (walked up from the driver and tried git rev-parse --show-toplevel)"; return 2 }
  if (-not (Test-FamDeps -Root $root)) { return 2 }

  $drift = Get-FamDrift -Root $root
  if ($drift.Missing.Count -gt 0) {
    foreach ($m in @($drift.Missing)) { Write-Host ("ERROR: missing dependency: " + $m) }
    return 2
  }
  if ($drift.Messages.Count -gt 0) {
    foreach ($m in @($drift.Messages)) { Write-Host ("DRIFT: " + $m) }
    return 1
  }

  $existing = @(Get-FamExistingDispatchDirs -Root $root -World "base")
  if ($existing.Count -gt 0) {
    foreach ($p in $existing) { Write-Host ("ERROR: dispatch dir already exists: " + $p + " (refusing to clobber)") }
    return 2
  }

  $store = Join-Path $env:TEMP ("fredo-families-selftest-" + [Guid]::NewGuid().ToString("N"))
  New-Item -ItemType Directory -Path $store -Force | Out-Null
  $runCode = 2
  $runText = ""
  try {
    $null = Plant-FamWorld -Root $root -Store $store -World "base"
    $machineArgs = @("--action", "families", "--json", "--token-export", $script:FamMatchedExportRel)
    $run = Invoke-FamRead -Root $root -Store $store -MachineArgs $machineArgs
    $runCode = [int]$run.Code
    $runText = (@($run.Output) | ForEach-Object { "$_" }) -join "`n"
  } finally {
    Remove-FamPlanted -Root $root -Store $store -World "base"
  }

  if ($runCode -ne 0) {
    Write-Host ("SELFTEST: FAIL -- the families read exited " + $runCode)
    Write-Host $runText
    return 2
  }
  $failures = @(Get-FamReadingFailures -JsonText $runText)
  if ($failures.Count -gt 0) {
    foreach ($f in $failures) { Write-Host ("SELFTEST: FAIL -- " + $f) }
    return 2
  }

  $leftover = @()
  foreach ($id in $script:FamIds) {
    $d = Join-Path $root (".opencode\tmp\" + $id)
    if (Test-Path -LiteralPath $d) { $leftover += $d }
  }
  if (Test-Path -LiteralPath $store) { $leftover += $store }
  if ($leftover.Count -gt 0) {
    foreach ($l in $leftover) { Write-Host ("SELFTEST: FAIL -- cleanup left " + $l) }
    return 2
  }

  Write-Host "SELFTEST: PASS"
  Write-Host ("  reading: family=revises:#" + $script:FamIds[0] + " members=[" + ($script:FamIds -join ",") + "] slices=2 story_points_total=5 tokens.state=present input=1200 output=400 reasoning=100 cost=1.20 sessions_matched=2 rows_contributed=2 per_story_point=340.0; both roots swept")
  return 0
}

function Invoke-FamRun {
  $root = Get-FamRepoRoot
  if (-not $root) { Write-Host "ERROR: cannot resolve the repo/worktree root"; return 2 }
  if (-not (Test-FamDeps -Root $root)) { return 2 }
  $existing = @(Get-FamExistingDispatchDirs -Root $root -World $World)
  if ($existing.Count -gt 0) {
    foreach ($p in $existing) { Write-Host ("ERROR: dispatch dir already exists: " + $p + " (refusing to clobber)") }
    return 2
  }
  $store = $StoreDir
  if ([string]::IsNullOrEmpty($store)) {
    $store = Join-Path $env:TEMP ("fredo-families-" + $World + "-" + [Guid]::NewGuid().ToString("N"))
  }
  New-Item -ItemType Directory -Path $store -Force | Out-Null
  $machineCode = 2
  try {
    $planted = Plant-FamWorld -Root $root -Store $store -World $World
    $machineArgs = @("--action", "families")
    if (-not [string]::IsNullOrEmpty($Issue)) { $machineArgs += @("--issue", $Issue) }
    if ($All) { $machineArgs += "--all" }
    if ($Json) { $machineArgs += "--json" }
    if (-not [string]::IsNullOrEmpty($TokenExport)) {
      $machineArgs += @("--token-export", $TokenExport)
    } else {
      $machineArgs += @("--token-export", $planted.Export)
    }
    $run = Invoke-FamRead -Root $root -Store $store -MachineArgs $machineArgs
    foreach ($line in @($run.Output)) { Write-Host ([string]$line) }
    Write-Host ("EXITCODE=" + $run.Code)
    $machineCode = [int]$run.Code
  } finally {
    Remove-FamPlanted -Root $root -Store ([string]$store) -World $World
  }
  return $machineCode
}

function Invoke-FamUp {
  $root = Get-FamRepoRoot
  if (-not $root) { Write-Host "ERROR: cannot resolve the repo/worktree root"; return 2 }
  $existing = @(Get-FamExistingDispatchDirs -Root $root -World $World)
  if ($existing.Count -gt 0) {
    foreach ($p in $existing) { Write-Host ("ERROR: dispatch dir already exists: " + $p + " (refusing to clobber)") }
    return 2
  }
  $store = $StoreDir
  if ([string]::IsNullOrEmpty($store)) {
    $store = Join-Path $env:TEMP ("fredo-families-" + $World + "-" + [Guid]::NewGuid().ToString("N"))
  }
  New-Item -ItemType Directory -Path $store -Force | Out-Null
  try {
    $planted = Plant-FamWorld -Root $root -Store $store -World $World
  } catch {
    Remove-FamPlanted -Root $root -Store $store -World $World
    throw
  }
  Write-Host ("STORE=" + $planted.Store)
  Write-Host ("EXPORT=" + $planted.Export)
  Write-Host ("DISPATCH_DIRS=" + (@($planted.DispatchDirs) -join ";"))
  Write-Host ("FREDO_MOCK_STORE=" + $planted.Store)
  return 0
}

function Invoke-FamDown {
  $root = Get-FamRepoRoot
  if (-not $root) { Write-Host "ERROR: cannot resolve the repo/worktree root"; return 2 }
  $removed = @()
  if (-not [string]::IsNullOrEmpty($StoreDir) -and (Test-Path -LiteralPath $StoreDir)) {
    Remove-Item -LiteralPath $StoreDir -Recurse -Force -ErrorAction SilentlyContinue
    $removed += $StoreDir
  }
  foreach ($id in $script:FamIds) {
    $d = Join-Path $root (".opencode\tmp\" + $id)
    if (Test-Path -LiteralPath $d) {
      Remove-Item -LiteralPath $d -Recurse -Force -ErrorAction SilentlyContinue
      $removed += $d
    }
  }
  Write-Host ("SWEPT=" + ($removed -join ";"))
  return 0
}

$exitCode = 2
try {
  if (@("Run", "Up", "Down", "SelfTest") -notcontains $Action) {
    Write-Host ("ERROR: -Action must be one of Run|Up|Down|SelfTest (got '" + $Action + "')")
    exit 2
  }
  if (@("base", "extended", "one") -notcontains $World) {
    Write-Host ("ERROR: -World must be one of base|extended|one (got '" + $World + "')")
    exit 2
  }
  if ($Action -eq "SelfTest") {
    $exitCode = Invoke-FamSelfTest
  } elseif ($Action -eq "Up") {
    $exitCode = Invoke-FamUp
  } elseif ($Action -eq "Down") {
    $exitCode = Invoke-FamDown
  } else {
    $exitCode = Invoke-FamRun
  }
} catch {
  Write-Host ("ERROR: " + $_.Exception.Message)
  $exitCode = 2
}
exit $exitCode
