<#
.SYNOPSIS
  UI-structure-retention check (Spec #3307). Reports, for a declared UI redesign,
  every link / field / handler / heading the pre-change surface offered that the
  post-change surface NO LONGER offers -- by recorded kind and identity, never a
  summary. READ-ONLY: it writes ONLY the inventory file it is asked to (-Out) and
  never edits product code. ASCII-only source.

.DESCRIPTION
  A capture records a surface's structural inventory (C3) from a served DOM
  snapshot; a compare reads that committed baseline and the post-change surface
  and fails naming each member that disappeared. Exit codes (house 0/1/2):
    0  CLEAN    capture succeeded, or compare found no lost/changed member
    1  REFUSED  a LOST/CHANGED member, a missing/malformed baseline or allowlist,
                or a provenance violation (a redesign cannot pass by deleting or
                reconstructing its baseline)
    2  ERROR    the check could not run (a missing/unreadable required input, an
                unreadable DOM snapshot, a bad argument combination)

  Output: one line per member -- `RETAINED: <kind> <key>`,
  `CHANGED: <kind> "<old>" -> "<new>"` (BOTH names), `LOST: <kind> <key> (<detail>)`,
  `UNASSERTABLE: <kind> <reason>` -- plus `PROBLEM:` lines for a malformed baseline
  or allowlist or a provenance refusal, then `RESULT: CLEAN|REFUSED`.
  A CHANGED member is REFUSED (exit 1) UNLESS an allowlist entry names its surviving
  `key` with a reason and an authorising authority.

.PARAMETER Mode
  capture  -- DOM snapshot -> inventory JSON (pre-change; COMMIT the -Out file first)
  compare  -- baseline vs the post-change surface (an on-disk -After inventory, or an
              inline after-inventory derived from -Dom, with -TestedCommit provenance)

.PARAMETER Dom
  The served DOM snapshot (HTML text). Required for capture; an alternative to
  -After in compare (the after-inventory is derived inline).

.PARAMETER Surface
  The surface slug (e.g. settings-app/appearance). Required for capture.

.PARAMETER State
  The captured render state id (default: default).

.PARAMETER Commit
  The 40-hex commit the capture was served at (recorded in capturedFrom.commit).

.PARAMETER Method
  The capture method (default: tauri_webview_dom_snapshot).

.PARAMETER Out
  capture: the inventory JSON file to write (the ONLY thing this script writes).

.PARAMETER Before
  compare: the committed baseline inventory JSON (C5 convention below).

.PARAMETER After
  compare: the post-change inventory JSON.

.PARAMETER TestedCommit
  compare: the post-change commit. When given, the C6 provenance rule runs against
  the baseline (ancestry, a non-empty introducing commit, product-subtree unchanged
  before the baseline and changed after it).

.PARAMETER Allowlist
  compare: the allowlist JSON (C4) -- removals[] of {key, reason, authority}. A
  baseline key present here is exempt from LOST and from CHANGED, but only with a
  non-empty key, reason and authority.

.PARAMETER SelfTest
  Run the built-in controls and exit 0 when they all pass.

.NOTES
  Committed baseline path convention (C5):
  .opencode/tests/ui-structure/<surface-slug>/baseline.json + allowlist.json.
  REACHABILITY: no shell grant of its own by design -- it is reached by the harness
  `-SelfTest` pin, by the committed QA runner
  `.opencode/tests/pipeline-hygiene/fixtures/run-structure-retained.ps1`, and by the
  CI `docs-validate -SelfTest` step; opencode.json is unchanged.
#>
[CmdletBinding()]
param(
  [string]$Mode = "",
  [string]$Dom = "",
  [string]$Surface = "",
  [string]$State = "default",
  [string]$Commit = "",
  [string]$Method = "",
  [string]$Out = "",
  [string]$Before = "",
  [string]$After = "",
  [string]$TestedCommit = "",
  [string]$Allowlist = "",
  [switch]$SelfTest
)

$ErrorActionPreference = 'Stop'
# A native command whose NON-ZERO exit is an EXPECTED, handled outcome (git diff
# --quiet, git merge-base --is-ancestor) must have its status READ, never thrown:
# keep native non-zero exits from becoming terminating errors under PS7's optional
# preference. The variable is inert on Windows PowerShell 5.1.
$PSNativeCommandUseErrorActionPreference = $false

# The product subtree (C6), identical to product-subtree-diff.ps1's default set.
$script:ProductPaths = @("apps", "package.json", "pnpm-lock.yaml", "apps/tauri/src-tauri/Cargo.toml", "Cargo.lock")

function Get-IsoNow {
  return ([DateTime]::UtcNow.ToString('yyyy-MM-ddTHH:mm:ssZ'))
}
function Get-TempRoot {
  # Cross-platform temp root. $env:TEMP is a WINDOWS-ONLY variable: on ubuntu/pwsh it
  # is $null, and `Join-Path $env:TEMP <child>` then throws "Cannot bind argument to
  # parameter 'Path' because it is null" -- the self-test's controls 9/10 failed on CI
  # for exactly that. [System.IO.Path]::GetTempPath() is the contract on every host.
  $t = [System.IO.Path]::GetTempPath()
  if (-not [string]::IsNullOrWhiteSpace($t)) { return $t }
  foreach ($v in @($env:TEMP, $env:TMPDIR, $env:TMP)) { if (-not [string]::IsNullOrWhiteSpace($v)) { return $v } }
  return '.'
}

# --- JSON emission -----------------------------------------------------------------
# A small deterministic serializer. The schema is fixed and PowerShell 5.1's
# ConvertTo-Json collapses a single-element array, so we emit the bytes ourselves.
function ConvertTo-JsonString {
  param([string]$s)
  if ($null -eq $s) { return '""' }
  $sb = New-Object System.Text.StringBuilder
  [void]$sb.Append('"')
  foreach ($ch in $s.ToCharArray()) {
    $code = [int]$ch
    if ($code -eq 34) { [void]$sb.Append('\"') }
    elseif ($code -eq 92) { [void]$sb.Append('\\') }
    elseif ($code -eq 10) { [void]$sb.Append('\n') }
    elseif ($code -eq 13) { [void]$sb.Append('\r') }
    elseif ($code -eq 9) { [void]$sb.Append('\t') }
    elseif ($code -lt 32) { [void]$sb.Append('\u' + $code.ToString('x4')) }
    else { [void]$sb.Append($ch) }
  }
  [void]$sb.Append('"')
  return $sb.ToString()
}
function ConvertTo-JsonValue {
  param($Value)
  if ($null -eq $Value) { return 'null' }
  if ($Value -is [bool]) { if ($Value) { return 'true' } else { return 'false' } }
  if ($Value -is [int] -or $Value -is [long] -or $Value -is [double] -or $Value -is [decimal]) { return [string]$Value }
  if ($Value -is [string]) { return (ConvertTo-JsonString $Value) }
  if ($Value -is [System.Collections.IDictionary]) {
    $parts = New-Object System.Collections.ArrayList
    foreach ($k in $Value.Keys) { [void]$parts.Add((ConvertTo-JsonString ([string]$k)) + ':' + (ConvertTo-JsonValue $Value[$k])) }
    return '{' + ($parts -join ',') + '}'
  }
  if ($Value -is [System.Collections.IEnumerable]) {
    $parts = New-Object System.Collections.ArrayList
    foreach ($it in $Value) { [void]$parts.Add((ConvertTo-JsonValue $it)) }
    return '[' + ($parts -join ',') + ']'
  }
  return (ConvertTo-JsonString ([string]$Value))
}

# --- DOM parsing -------------------------------------------------------------------
# A tolerant scanner: enough to read a served markup tree's member elements and
# their attributes, without a browser DOM library (unavailable cross-platform).
function Get-Attrs {
  param([string]$TagInner)
  $attrs = @{}
  if ([string]::IsNullOrWhiteSpace($TagInner)) { return $attrs }
  $re = [regex]@'
([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*("([^"]*)"|'([^']*)'|([^\s"'=<>]+))
'@
  foreach ($m in $re.Matches($TagInner)) {
    $nm = $m.Groups[1].Value.ToLowerInvariant()
    $val = if ($m.Groups[3].Success) { $m.Groups[3].Value } elseif ($m.Groups[4].Success) { $m.Groups[4].Value } else { $m.Groups[5].Value }
    if (-not $attrs.ContainsKey($nm)) { $attrs[$nm] = $val }
  }
  return $attrs
}
function Normalize-Text {
  param([string]$s)
  if ([string]::IsNullOrEmpty($s)) { return '' }
  $t = [regex]::Replace($s, '(?s)<[^>]*>', ' ')
  $t = $t.Replace('&amp;', '&').Replace('&lt;', '<').Replace('&gt;', '>').Replace('&quot;', '"').Replace('&#39;', "'").Replace('&apos;', "'").Replace('&nbsp;', ' ')
  $t = [regex]::Replace($t, '\s+', ' ')
  return $t.Trim()
}
function Get-MemberKind {
  param([string]$Tag, $Attrs)
  if ($Tag -match '^h[1-6]$') { return 'heading' }
  if ($Tag -eq 'input' -or $Tag -eq 'select' -or $Tag -eq 'textarea') {
    $t = if ($Attrs.ContainsKey('type')) { $Attrs['type'].ToLowerInvariant() } else { '' }
    if ($Tag -eq 'input' -and $t -eq 'hidden') { return $null }
    if ($Tag -eq 'input' -and ($t -eq 'submit' -or $t -eq 'button' -or $t -eq 'reset' -or $t -eq 'image')) { return 'handler' }
    return 'field'
  }
  if ($Tag -eq 'button') { return 'handler' }
  if ($Tag -eq 'a' -and $Attrs.ContainsKey('href')) { return 'link' }
  if ($Attrs.ContainsKey('data-action')) { return 'handler' }
  if ($Attrs.ContainsKey('role') -and $Attrs['role'].ToLowerInvariant() -eq 'button') { return 'handler' }
  return $null
}
function Get-ControlKind {
  param([string]$Tag, $Attrs)
  if ($Tag -eq 'select') { return 'select' }
  if ($Tag -eq 'textarea') { return 'textarea' }
  $t = if ($Attrs.ContainsKey('type')) { $Attrs['type'].ToLowerInvariant() } else { '' }
  if (-not $t -or $t -eq 'text') { return 'text' }
  return $t
}
function Get-FieldRole {
  param([string]$ck)
  if ($ck -eq 'search') { return 'searchbox' }
  if ($ck -eq 'select') { return 'combobox' }
  return 'textbox'
}
function Get-AccessibleName {
  param($Attrs, [string]$InnerText)
  if ($Attrs.ContainsKey('aria-label') -and -not [string]::IsNullOrWhiteSpace($Attrs['aria-label'])) { return $Attrs['aria-label'].Trim() }
  if (-not [string]::IsNullOrWhiteSpace($InnerText)) { return $InnerText.Trim() }
  if ($Attrs.ContainsKey('placeholder') -and -not [string]::IsNullOrWhiteSpace($Attrs['placeholder'])) { return $Attrs['placeholder'].Trim() }
  return ''
}
function Get-HookKey {
  param($Attrs)
  if ($Attrs.ContainsKey('data-testid') -and -not [string]::IsNullOrWhiteSpace($Attrs['data-testid'])) { return ('data-testid=' + $Attrs['data-testid']) }
  $fredo = @($Attrs.Keys | Where-Object { $_ -match '^data-fredo-' } | Sort-Object)
  foreach ($k in $fredo) { if (-not [string]::IsNullOrWhiteSpace($Attrs[$k])) { return ($k + '=' + $Attrs[$k]) } }
  if ($Attrs.ContainsKey('id') -and -not [string]::IsNullOrWhiteSpace($Attrs['id'])) { return ('id=' + $Attrs['id']) }
  return $null
}
# Returns @{ member = ... } or @{ unassertable = ... } (never both), or $null for a
# non-member element. Identity (C3): `data-testid`/`data-fredo-*`/`id` when present,
# else `<role>|<kind-discriminant>`; neither => unassertable, never assumed retained.
function New-MemberOrUnassertable {
  param([string]$Tag, $Attrs, [string]$InnerText)
  $kind = Get-MemberKind $Tag $Attrs
  if (-not $kind) { return $null }
  $name = Get-AccessibleName $Attrs $InnerText
  $hook = Get-HookKey $Attrs
  $key = $null
  $data = $null
  $action = ''
  if ($kind -eq 'link') {
    $href = if ($Attrs.ContainsKey('href')) { $Attrs['href'] } else { '' }
    $data = [ordered]@{ destination = $href; label = $name }
    if ($hook) { $key = $hook } else { $key = "link|$href" }
  } elseif ($kind -eq 'field') {
    $ck = Get-ControlKind $Tag $Attrs
    $data = [ordered]@{ controlKind = $ck; label = $name }
    if ($hook) { $key = $hook } else { $key = ((Get-FieldRole $ck) + '|' + $ck) }
  } elseif ($kind -eq 'heading') {
    $lvl = [int]($Tag.Substring(1))
    $data = [ordered]@{ level = $lvl; text = $name }
    if ($hook) { $key = $hook } else { $key = "heading|$lvl" }
  } elseif ($kind -eq 'handler') {
    if ($Attrs.ContainsKey('data-action')) { $action = $Attrs['data-action'] } elseif ($Attrs.ContainsKey('aria-controls')) { $action = $Attrs['aria-controls'] }
    $data = [ordered]@{ action = $action }
    if ($hook) { $key = $hook } else { $key = "button|$action" }
  }
  if (-not $hook) {
    $disc = $false
    if ($kind -eq 'link' -and $Attrs.ContainsKey('href') -and $Attrs['href']) { $disc = $true }
    if ($kind -eq 'heading') { $disc = $true }
    if ($kind -eq 'field') { $disc = $true }
    if ($kind -eq 'handler' -and $action) { $disc = $true }
    if (-not $disc) {
      return @{ unassertable = [ordered]@{ kind = $kind; reason = 'no hook and no name-independent discriminant'; evidence = '' } }
    }
  }
  $cond = if ($Attrs.ContainsKey('data-fredo-condition')) { $Attrs['data-fredo-condition'] } else { $null }
  return @{ member = [ordered]@{ kind = $kind; key = $key; name = $name; data = $data; condition = $cond } }
}
function Add-ElementMembers {
  param([string]$Tag, $Attrs, [string]$InnerText, $Members, $Unassertable)
  $r = New-MemberOrUnassertable -Tag $Tag -Attrs $Attrs -InnerText $InnerText
  if ($null -eq $r) { return }
  if ($r.ContainsKey('member')) { [void]$Members.Add($r.member) } else { [void]$Unassertable.Add($r.unassertable) }
}
function ConvertFrom-Dom {
  param([string]$Html, [string]$Surface, [string]$State, [string]$Commit, [string]$Method, [string]$CapturedAt)
  $members = New-Object System.Collections.ArrayList
  $unassertable = New-Object System.Collections.ArrayList
  if ([string]::IsNullOrWhiteSpace($State)) { $State = 'default' }
  # Strip comments and script/style CONTENT before scanning: a served snapshot's
  # comment or script may contain a tag-like string (the hookless fixture's comment
  # literally quotes `<button class="x">Run</button>`), which is not a live member.
  $Html = [regex]::Replace($Html, '(?s)<!--.*?-->', ' ')
  $Html = [regex]::Replace($Html, '(?s)<script\b[^>]*>.*?</script>', ' ')
  $Html = [regex]::Replace($Html, '(?s)<style\b[^>]*>.*?</style>', ' ')
  $voids = @('input', 'br', 'hr', 'img', 'meta', 'link', 'source', 'area', 'base', 'col', 'embed', 'param', 'track', 'wbr')
  $tagRe = [regex]@'
(?s)<\s*(/?)\s*([a-zA-Z][a-zA-Z0-9-]*)((?:[^>"']|"[^"]*"|'[^']*')*?)\s*(/?)>
'@
  $frames = New-Object System.Collections.ArrayList
  foreach ($m in $tagRe.Matches($Html)) {
    $isClose = ($m.Groups[1].Value -eq '/')
    $tag = $m.Groups[2].Value.ToLowerInvariant()
    $attrs = Get-Attrs $m.Groups[3].Value
    $selfClose = ($m.Groups[4].Value -eq '/') -or ($voids -contains $tag)
    if ($isClose) {
      while ($frames.Count -gt 0) {
        $f = $frames[$frames.Count - 1]
        $frames.RemoveAt($frames.Count - 1)
        $inner = if ($m.Index -gt $f.TextStart) { $Html.Substring($f.TextStart, $m.Index - $f.TextStart) } else { '' }
        Add-ElementMembers -Tag $f.Tag -Attrs $f.Attrs -InnerText (Normalize-Text $inner) -Members $members -Unassertable $unassertable
        if ($f.Tag -eq $tag) { break }
      }
    } elseif ($selfClose) {
      Add-ElementMembers -Tag $tag -Attrs $attrs -InnerText '' -Members $members -Unassertable $unassertable
    } else {
      [void]$frames.Add([pscustomobject]@{ Tag = $tag; Attrs = $attrs; TextStart = ($m.Index + $m.Length) })
    }
  }
  $stateObj = [ordered]@{ id = $State; unassertable = @($unassertable.ToArray()); members = @($members.ToArray()) }
  return [ordered]@{ schemaVersion = 1; surface = $Surface; capturedFrom = [ordered]@{ commit = $Commit; method = $Method; capturedAt = $CapturedAt }; states = @($stateObj) }
}

# --- inventory / allowlist loading -------------------------------------------------
function Read-Inventory {
  param([string]$Path)
  if (-not (Test-Path -LiteralPath $Path)) { throw "inventory not found: $Path" }
  $raw = Get-Content -LiteralPath $Path -Raw
  if ([string]::IsNullOrWhiteSpace($raw)) { throw "inventory is empty: $Path" }
  try { return ($raw | ConvertFrom-Json) } catch { throw "inventory is not valid JSON: $Path" }
}

# --- provenance (C6) ---------------------------------------------------------------
# Applied at compare when -TestedCommit is given. C = the baseline's capturedFrom
# commit, A = the commit that introduced the baseline file, T = the tested commit.
function Test-Provenance {
  param([string]$BaselinePath, [string]$CapturedCommit, [string]$TestedCommit)
  $ErrorActionPreference = 'Continue'
  if ([string]::IsNullOrWhiteSpace($CapturedCommit)) { return @{ Ok = $false; Reason = 'baseline has no capturedFrom.commit' } }
  if ([string]::IsNullOrWhiteSpace($TestedCommit)) { return @{ Ok = $false; Reason = 'no tested commit given' } }
  & git merge-base --is-ancestor $CapturedCommit $TestedCommit 2>$null
  if ($LASTEXITCODE -ne 0) { return @{ Ok = $false; Reason = "capturedFrom.commit $CapturedCommit is not an ancestor of $TestedCommit" } }
  $aOut = & git log -1 --diff-filter=A --format=%H -- $BaselinePath 2>$null
  $A = if ($aOut -is [array]) { ($aOut | Select-Object -First 1) } else { [string]$aOut }
  $A = ([string]$A).Trim()
  if ([string]::IsNullOrWhiteSpace($A)) { return @{ Ok = $false; Reason = "baseline $BaselinePath has no introducing commit (uncommitted or absent)" } }
  $pp = $script:ProductPaths
  & git diff --quiet $CapturedCommit $A -- $pp 2>$null
  if ($LASTEXITCODE -ne 0) { return @{ Ok = $false; Reason = "the product subtree changed between the captured commit and the baseline's introducing commit (baseline reconstructed after the redesign)" } }
  & git diff --quiet $A $TestedCommit -- $pp 2>$null
  if ($LASTEXITCODE -eq 0) { return @{ Ok = $false; Reason = "the product subtree is unchanged between the baseline's introducing commit and the tested commit (no redesign landed)" } }
  return @{ Ok = $true; Reason = '' }
}

# --- compare -----------------------------------------------------------------------
function Normalize-Name {
  param([string]$s)
  if ($null -eq $s) { return '' }
  return ([regex]::Replace($s.Trim(), '\s+', ' '))
}
function Get-Detail {
  param($m)
  if ($null -eq $m.data) { return '' }
  if ($m.kind -eq 'link') { return ("destination " + $m.data.destination) }
  if ($m.kind -eq 'field') { return ("controlKind " + $m.data.controlKind) }
  if ($m.kind -eq 'heading') { return ("level " + $m.data.level) }
  if ($m.kind -eq 'handler') { return ("action " + $m.data.action) }
  return ''
}
function Invoke-Compare {
  param($Before, $After, $Allowlist)
  $lines = New-Object System.Collections.ArrayList
  $problems = New-Object System.Collections.ArrayList
  $refused = $false
  $exempt = @{}
  if ($null -ne $Allowlist) {
    foreach ($rem in @($Allowlist.removals)) {
      $k = [string]$rem.key
      $reason = [string]$rem.reason
      $authority = [string]$rem.authority
      if ([string]::IsNullOrWhiteSpace($k) -or [string]::IsNullOrWhiteSpace($reason) -or [string]::IsNullOrWhiteSpace($authority)) {
        [void]$problems.Add("MALFORMED allowlist entry: key/reason/authority must all be non-empty (key='$k')")
        $refused = $true
        continue
      }
      $exempt[$k] = $true
    }
  }
  $afterStates = @{}
  $afterIds = @{}
  foreach ($s in @($After.states)) { $afterStates[[string]$s.id] = $s; $afterIds[[string]$s.id] = $true }
  foreach ($bs in @($Before.states)) {
    $as = if ($afterStates.ContainsKey([string]$bs.id)) { $afterStates[[string]$bs.id] } else { $null }
    $afterMembers = @{}
    if ($null -ne $as) { foreach ($am in @($as.members)) { $afterMembers[[string]$am.key] = $am } }
    foreach ($bm in @($bs.members)) {
      $cond = [string]$bm.condition
      if (-not [string]::IsNullOrWhiteSpace($cond) -and -not $afterIds.ContainsKey($cond)) { continue }
      $key = [string]$bm.key
      $name = [string]$bm.name
      if ($afterMembers.ContainsKey($key)) {
        $aname = [string]$afterMembers[$key].name
        if ((Normalize-Name $aname) -eq (Normalize-Name $name)) {
          [void]$lines.Add("RETAINED: $($bm.kind) $key")
        } elseif (-not $exempt.ContainsKey($key)) {
          [void]$lines.Add("CHANGED: $($bm.kind) `"$name`" -> `"$aname`"")
          $refused = $true
        }
      } elseif (-not $exempt.ContainsKey($key)) {
        $detail = Get-Detail $bm
        $suffix = if ($detail) { " ($detail)" } else { "" }
        [void]$lines.Add("LOST: $($bm.kind) $key$suffix")
        $refused = $true
      }
    }
  }
  foreach ($s in @($After.states)) { foreach ($u in @($s.unassertable)) { [void]$lines.Add("UNASSERTABLE: $($u.kind) $($u.reason)") } }
  return @{ Lines = $lines; Problems = $problems; Refused = $refused }
}

# --- modes -------------------------------------------------------------------------
function Invoke-CaptureMode {
  param($StateName, $DomPath, $SurfaceId, $CommitId, $MethodName, $OutPath)
  if ([string]::IsNullOrWhiteSpace($DomPath)) { Write-Output 'ERROR: -Mode capture requires -Dom <snapshot.html>'; $script:modeExit = 2; return }
  if (-not (Test-Path -LiteralPath $DomPath)) { Write-Output ("ERROR: DOM snapshot not found: " + $DomPath); $script:modeExit = 2; return }
  if ([string]::IsNullOrWhiteSpace($SurfaceId)) { Write-Output 'ERROR: -Mode capture requires -Surface <surface-id>'; $script:modeExit = 2; return }
  if ([string]::IsNullOrWhiteSpace($OutPath)) { Write-Output 'ERROR: -Mode capture requires -Out <inventory.json>'; $script:modeExit = 2; return }
  $html = Get-Content -LiteralPath $DomPath -Raw
  if ([string]::IsNullOrWhiteSpace($html)) { Write-Output ("ERROR: DOM snapshot is empty: " + $DomPath); $script:modeExit = 2; return }
  $method = if ([string]::IsNullOrWhiteSpace($MethodName)) { 'tauri_webview_dom_snapshot' } else { $MethodName }
  $inv = ConvertFrom-Dom -Html $html -Surface $SurfaceId -State $StateName -Commit $CommitId -Method $method -CapturedAt (Get-IsoNow)
  $json = ConvertTo-JsonValue $inv
  try {
    $outDir = Split-Path -Parent $OutPath
    if ($outDir -and -not (Test-Path -LiteralPath $outDir)) { New-Item -ItemType Directory -Force -Path $outDir | Out-Null }
    [System.IO.File]::WriteAllText($OutPath, $json, (New-Object System.Text.UTF8Encoding($false)))
  } catch {
    Write-Output ("ERROR: could not write inventory: " + $_.Exception.Message)
    $script:modeExit = 2
    return
  }
  $n = @($inv.states[0].members).Count
  $u = @($inv.states[0].unassertable).Count
  Write-Output ("CAPTURED: $SurfaceId state=$StateName members=$n unassertable=$u")
  Write-Output 'RESULT: CLEAN'
  $script:modeExit = 0
}
function Invoke-CompareMode {
  param($BeforePath, $AfterPath, $DomPath, $SurfaceId, $StateName, $TestedCommitId, $AllowlistPath)
  if ([string]::IsNullOrWhiteSpace($BeforePath)) { Write-Output 'ERROR: -Mode compare requires -Before <baseline.json>'; $script:modeExit = 2; return }
  $problems = New-Object System.Collections.ArrayList
  if (-not (Test-Path -LiteralPath $BeforePath)) {
    Write-Output ("PROBLEM: baseline absent: " + $BeforePath)
    Write-Output 'RESULT: REFUSED'
    $script:modeExit = 1
    return
  }
  try { $before = Read-Inventory -Path $BeforePath } catch { Write-Output ("PROBLEM: " + $_.Exception.Message); Write-Output 'RESULT: REFUSED'; $script:modeExit = 1; return }
  if ($null -eq $before.capturedFrom -or [string]::IsNullOrWhiteSpace([string]$before.capturedFrom.commit)) {
    [void]$problems.Add("baseline $BeforePath has no capturedFrom block (C3) - a redesign cannot pass by deleting its inventory")
  }
  if (-not [string]::IsNullOrWhiteSpace($AfterPath)) {
    if (-not (Test-Path -LiteralPath $AfterPath)) { Write-Output ("ERROR: after inventory not found: " + $AfterPath); $script:modeExit = 2; return }
    try { $after = Read-Inventory -Path $AfterPath } catch { Write-Output ("ERROR: " + $_.Exception.Message); $script:modeExit = 2; return }
  } elseif (-not [string]::IsNullOrWhiteSpace($DomPath)) {
    if (-not (Test-Path -LiteralPath $DomPath)) { Write-Output ("ERROR: DOM snapshot not found: " + $DomPath); $script:modeExit = 2; return }
    $html = Get-Content -LiteralPath $DomPath -Raw
    $after = ConvertFrom-Dom -Html $html -Surface $SurfaceId -State $StateName -Commit $TestedCommitId -Method 'tauri_webview_dom_snapshot' -CapturedAt (Get-IsoNow)
  } else {
    Write-Output 'ERROR: -Mode compare requires -After <inventory.json> or -Dom <snapshot.html>'
    $script:modeExit = 2
    return
  }
  $allow = $null
  if (-not [string]::IsNullOrWhiteSpace($AllowlistPath)) {
    if (-not (Test-Path -LiteralPath $AllowlistPath)) { [void]$problems.Add("allowlist absent: $AllowlistPath") }
    else { try { $allow = Read-Inventory -Path $AllowlistPath } catch { [void]$problems.Add("allowlist malformed: $AllowlistPath") } }
  }
  if (-not [string]::IsNullOrWhiteSpace($TestedCommitId)) {
    $p = Test-Provenance -BaselinePath $BeforePath -CapturedCommit ([string]$before.capturedFrom.commit) -TestedCommit $TestedCommitId
    if (-not $p.Ok) { [void]$problems.Add("provenance: " + $p.Reason) }
  }
  $res = Invoke-Compare -Before $before -After $after -Allowlist $allow
  foreach ($l in $res.Lines) { Write-Output $l }
  foreach ($p in $res.Problems) { Write-Output ("PROBLEM: " + $p) }
  foreach ($p in $problems) { Write-Output ("PROBLEM: " + $p) }
  if ($res.Refused -or $problems.Count -gt 0) { Write-Output 'RESULT: REFUSED'; $script:modeExit = 1; return }
  Write-Output 'RESULT: CLEAN'
  $script:modeExit = 0
}

# --- self-test ---------------------------------------------------------------------
function Check {
  param([int]$Number, [string]$Label, [bool]$Ok, [string]$Why = "")
  if ($Ok) { Write-Output "CONTROL $Number ($Label) PASS"; return }
  Write-Output "CONTROL $Number ($Label) FAIL: $Why"
  $script:stFail++
}
function ST {
  param([string]$Id, $Members, $Unassertable = @())
  return [ordered]@{ id = $Id; unassertable = @($Unassertable); members = @($Members) }
}
function INV {
  param([string]$CapturedCommit, $States)
  return [ordered]@{ schemaVersion = 1; surface = 'settings-app/appearance'; capturedFrom = [ordered]@{ commit = $CapturedCommit; method = 'tauri_webview_dom_snapshot'; capturedAt = '2026-12-03T10:00:00Z' }; states = $States }
}
function MEM {
  param([string]$Kind, [string]$Key, [string]$Name, $Data, $Condition = $null)
  return [ordered]@{ kind = $Kind; key = $Key; name = $Name; data = $Data; condition = $Condition }
}
function Test-ProvenanceControl {
  param([string]$Label)
  $ErrorActionPreference = 'Continue'
  $dir = Join-Path (Get-TempRoot) ("fredo-uistruct-" + [Guid]::NewGuid().ToString('N'))
  New-Item -ItemType Directory -Force -Path $dir | Out-Null
  Push-Location $dir
  try {
    & git init -q 2>&1 | Out-Null
    & git config user.email "harness@local" 2>&1 | Out-Null
    & git config user.name "harness" 2>&1 | Out-Null
    & git config core.autocrlf false 2>&1 | Out-Null
    & git config commit.gpgsign false 2>&1 | Out-Null
    New-Item -ItemType Directory -Force -Path (Join-Path $dir "apps") | Out-Null
    Set-Content -LiteralPath (Join-Path $dir "apps/p.txt") -Value "v1" -Encoding ascii
    & git add -A 2>&1 | Out-Null
    & git commit -q -m "c1" 2>&1 | Out-Null
    $c1 = ([string]((& git rev-parse HEAD 2>$null))).Trim()
    # c2: a CORRECT baseline (introduced BEFORE any product change; captured at c1)
    Set-Content -LiteralPath (Join-Path $dir "baseline-good.json") -Value ("{`"capturedFrom`":{`"commit`":`"$c1`"}}") -Encoding ascii
    & git add -A 2>&1 | Out-Null
    & git commit -q -m "c2" 2>&1 | Out-Null
    # c3: the redesign (a product change on the baseline-good path)
    Set-Content -LiteralPath (Join-Path $dir "apps/p.txt") -Value "v2" -Encoding ascii
    & git add -A 2>&1 | Out-Null
    & git commit -q -m "c3" 2>&1 | Out-Null
    # c4: a RECONSTRUCTED baseline (introduced AFTER the product change)
    Set-Content -LiteralPath (Join-Path $dir "baseline-bad.json") -Value ("{`"capturedFrom`":{`"commit`":`"$c1`"}}") -Encoding ascii
    & git add -A 2>&1 | Out-Null
    & git commit -q -m "c4" 2>&1 | Out-Null
    $tip = ([string]((& git rev-parse HEAD 2>$null))).Trim()
    $good = Test-Provenance -BaselinePath "baseline-good.json" -CapturedCommit $c1 -TestedCommit $tip
    $bad = Test-Provenance -BaselinePath "baseline-bad.json" -CapturedCommit $c1 -TestedCommit $tip
    if (-not $good.Ok) { return ("a correctly-ordered baseline must PASS provenance, got: " + $good.Reason) }
    if ($bad.Ok) { return "a baseline reconstructed after the product change must be REFUSED" }
    return ""
  } finally {
    Pop-Location
    Remove-Item -LiteralPath $dir -Recurse -Force -ErrorAction SilentlyContinue
    $global:LASTEXITCODE = 0
  }
}

if ($SelfTest) {
  $script:stFail = 0
  $linkData = [ordered]@{ destination = '/api/export'; label = 'Export' }
  $fieldData = [ordered]@{ controlKind = 'search'; label = 'Search' }
  $headData = [ordered]@{ level = 2; text = 'Appearance' }
  $hData = [ordered]@{ action = 'save' }
  $baseline = INV '1111111111111111111111111111111111111111' @((ST 'default' @(
    (MEM 'link' 'data-testid=export-link' 'Export' $linkData),
    (MEM 'field' 'data-testid=search-field' 'Search' $fieldData),
    (MEM 'heading' 'data-testid=appearance-heading' 'Appearance' $headData),
    (MEM 'handler' 'data-testid=save-btn' 'Save' $hData 'dirty')
  )))
  $afterLost = INV '2222222222222222222222222222222222222222' @((ST 'default' @(
    (MEM 'field' 'data-testid=search-field' 'Search' $fieldData),
    (MEM 'heading' 'data-testid=appearance-heading' 'Appearance' $headData),
    (MEM 'handler' 'data-testid=save-btn' 'Save' $hData 'dirty')
  )))
  $afterRenamed = INV '3333333333333333333333333333333333333333' @((ST 'default' @(
    (MEM 'link' 'data-testid=export-link' 'Download' $linkData),
    (MEM 'field' 'data-testid=search-field' 'Search' $fieldData),
    (MEM 'heading' 'data-testid=appearance-heading' 'Appearance' $headData),
    (MEM 'handler' 'data-testid=save-btn' 'Save' $hData 'dirty')
  )))
  $afterOutside = INV '4444444444444444444444444444444444444444' @((ST 'default' @(
    (MEM 'link' 'data-testid=export-link' 'Export' $linkData),
    (MEM 'field' 'data-testid=search-field' 'Search' $fieldData),
    (MEM 'heading' 'data-testid=appearance-heading' 'Appearance' $headData)
  )))
  $afterInside = INV '5555555555555555555555555555555555555555' @(
    (ST 'default' @(
      (MEM 'link' 'data-testid=export-link' 'Export' $linkData),
      (MEM 'field' 'data-testid=search-field' 'Search' $fieldData),
      (MEM 'heading' 'data-testid=appearance-heading' 'Appearance' $headData)
    )),
    (ST 'dirty' @())
  )

  $r1 = Invoke-Compare $baseline $afterLost $null
  $t1 = ($r1.Lines -join "`n")
  Check 1 "a planted removal reddens, naming kind + identity + detail" ($r1.Refused -and $t1.Contains('LOST: link data-testid=export-link') -and $t1.Contains('/api/export')) "expected a LOST line for the dropped link with its destination: $t1"

  $r2 = Invoke-Compare $baseline $baseline $null
  Check 2 "a pristine pair passes (all retained)" ((-not $r2.Refused) -and (($r2.Lines -join "`n").Contains('RETAINED: link data-testid=export-link'))) "a pristine pair must be clean and retained"

  $r3 = Invoke-Compare $baseline $afterRenamed $null
  $t3 = ($r3.Lines -join "`n")
  Check 3 "a rename reports CHANGED with BOTH names, never RETAINED" ($r3.Refused -and $t3.Contains('CHANGED: link "Export" -> "Download"') -and (-not $t3.Contains('RETAINED: link data-testid=export-link'))) "expected CHANGED with both names and no RETAINED: $t3"

  $r4 = Invoke-Compare $baseline $afterOutside $null
  Check 4 "a conditional member absent OUTSIDE its condition passes" ((-not $r4.Refused) -and (-not (($r4.Lines -join "`n").Contains('LOST: handler data-testid=save-btn')))) "a member whose condition the after-capture does not cover must not be required"

  $r5 = Invoke-Compare $baseline $afterInside $null
  Check 5 "a conditional member absent INSIDE its condition fails" ($r5.Refused -and (($r5.Lines -join "`n").Contains('LOST: handler data-testid=save-btn'))) "a member whose condition the after-capture covers is required"

  $dom = '<main data-testid="pane"><!-- <button class="y">Ghost</button> --><h3>Title</h3><a href="/x">Go</a><button class="x">Run</button><a data-testid="go" href="/y">Y</a></main>'
  $inv6 = ConvertFrom-Dom -Html $dom -Surface 's' -State 'default' -Commit 'c' -Method 'm' -CapturedAt 't'
  $m6 = @($inv6.states[0].members)
  $u6 = @($inv6.states[0].unassertable)
  $hasHook = $false; $hasDisc = $false; $hasHead = $false
  foreach ($x in $m6) {
    if ($x.key -eq 'data-testid=go') { $hasHook = $true }
    if ($x.key -eq 'link|/x') { $hasDisc = $true }
    if ($x.key -eq 'heading|3') { $hasHead = $true }
  }
  $uHandler = 0
  foreach ($x in $u6) { if ($x.kind -eq 'handler') { $uHandler++ } }
  # The comment quotes a <button>; if comments are not stripped it becomes a second
  # unassertable handler (the exact defect this control caught) and members/unassertable
  # counts move, so the control asserts the COUNTS, not just presence.
  Check 6 "identity-less member is UNASSERTABLE; hook-first/discriminant keys assert; comment markup is not a member" ($hasHook -and $hasDisc -and $hasHead -and ($uHandler -eq 1) -and ($m6.Count -eq 3)) "hook=$hasHook disc=$hasDisc head=$hasHead unassertableHandlers=$uHandler members=$($m6.Count)"

  $alOk = [ordered]@{ schemaVersion = 1; surface = 'settings-app/appearance'; removals = @(([ordered]@{ key = 'data-testid=export-link'; reason = 'superseded by the Download menu'; authority = 'AC2 (#3312)' })) }
  $r7 = Invoke-Compare $baseline $afterLost $alOk
  Check 7 "an allowlist entry with reason+authority passes (exempts the removal)" ((-not $r7.Refused) -and (-not (($r7.Lines -join "`n").Contains('LOST: link data-testid=export-link')))) "an argued removal must pass: $($r7.Lines -join ' | ')"

  $alBad = [ordered]@{ schemaVersion = 1; surface = 'settings-app/appearance'; removals = @(([ordered]@{ key = 'data-testid=export-link'; reason = 'superseded' })) }
  $r8 = Invoke-Compare $baseline $afterLost $alBad
  Check 8 "an allowlist entry missing authority is refused (malformed, does not exempt)" ($r8.Refused -and (($r8.Lines -join "`n").Contains('LOST: link data-testid=export-link')) -and ((($r8.Problems -join "`n")).ToLower().Contains('malformed'))) "a malformed entry must refuse and not exempt"

  # Control 9: drive the REAL entry path -- a compare with an ABSENT baseline must
  # refuse (exit 1), never read as a clean run.
  $ctl9Dir = Join-Path (Get-TempRoot) ("fredo-uistruct-ctl9-" + [Guid]::NewGuid().ToString('N'))
  New-Item -ItemType Directory -Force -Path $ctl9Dir | Out-Null
  $why9 = ""
  $savedEap = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try {
    $afterPath = Join-Path $ctl9Dir 'after.json'
    [System.IO.File]::WriteAllText($afterPath, (ConvertTo-JsonValue $baseline), (New-Object System.Text.UTF8Encoding($false)))
    $missing = Join-Path $ctl9Dir 'absent-baseline.json'
    $hostExe = Join-Path $PSHOME 'powershell.exe'
    if ($PSVersionTable.PSEdition -eq 'Core') {
      $hostExe = Join-Path $PSHOME 'pwsh.exe'
      if (-not (Test-Path -LiteralPath $hostExe)) { $hostExe = Join-Path $PSHOME 'pwsh' }
    }
    $o = & $hostExe -NoProfile -File $PSCommandPath -Mode compare -Before $missing -After $afterPath 2>&1
    $code = $LASTEXITCODE
    $txt = if ($o -is [array]) { $o -join "`n" } else { "$o" }
    if ($code -ne 1) { $why9 = "an absent baseline must exit 1 (refused); got exit $($code): $txt" }
    elseif ($txt -notmatch 'RESULT: REFUSED') { $why9 = "an absent baseline must report RESULT: REFUSED: $txt" }
  } finally {
    $ErrorActionPreference = $savedEap
    Remove-Item -LiteralPath $ctl9Dir -Recurse -Force -ErrorAction SilentlyContinue
  }
  Check 9 "an absent baseline is REFUSED, never a clean run (real entry path)" ($why9 -eq "") $why9

  $why10 = Test-ProvenanceControl "reconstructed baseline"
  Check 10 "a reconstructed-after-change baseline is refused; a correctly-ordered one passes" ($why10 -eq "") $why10

  if ($script:stFail -gt 0) { exit 1 } else { Write-Output "RESULT: CLEAN (10 controls)"; exit 0 }
}

try {
  $script:modeExit = 2
  if ($Mode -eq 'capture') { Invoke-CaptureMode -StateName $State -DomPath $Dom -SurfaceId $Surface -CommitId $Commit -MethodName $Method -OutPath $Out }
  elseif ($Mode -eq 'compare') { Invoke-CompareMode -BeforePath $Before -AfterPath $After -DomPath $Dom -SurfaceId $Surface -StateName $State -TestedCommitId $TestedCommit -AllowlistPath $Allowlist }
  else { Write-Output 'ERROR: pass -Mode capture|compare or -SelfTest'; $script:modeExit = 2 }
  exit $script:modeExit
} catch {
  Write-Output ("ERROR: " + $_.Exception.Message)
  exit 2
}
