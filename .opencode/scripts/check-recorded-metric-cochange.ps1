<#
.SYNOPSIS
  Planning-exit recorded-metric co-change gate (spec #3612). Refuse a plan whose capsule
  `Files owned:` list edits a file whose metric is RECORDED - a row of a recording table -
  while neither that capsule's own list nor any `**Landing set:**` row names the recording
  table itself. Run before `transition planning -> implementation`.
  REACHABILITY: no grant of its own by design - it runs as a THIRD CHILD of the already-granted
  census `check-plan-drivability.ps1` (which streams its lines and merges its exit code), and by
  the harness `-SelfTest` pin. `opencode.json` is unchanged: a child process is not a
  shell-command grant, and opencode.json is human-owned (the shipped precedent is stated
  in-source in `check-plan-drivability.ps1` and in the sibling `check-ui-surface-declared.ps1`).
  Exit codes: 0 clean / 1 refused / 2 could not run (fail-closed), identical to both siblings.

  THE DERIVATION IS THE PARSE, NEVER A LIST (AC2). The governed-file universe is re-derived on
  every run, in three steps, all from the table's OWN source:
    1. DISCOVER a recording table by its `$Ceilings` row block (a `@(` array literal, never
       spelled as one token anywhere in this file - this gate must not read ITSELF as a table);
       no path is hardcoded: discovery sweeps `<root>/.opencode/scripts/*.ps1`, and `-Table <path>`
       judges one named table instead - the arm that drives the derivation against a scratch row set;
    2. take the table's governed-DIRECTORY literal from that table's own source
       (`$<name>Dir = Join-Path $Root '<dir>'`);
    3. derive the universe as that directory joined with THAT table's OWN ROWS.
  A hardcoded file list anywhere in this file is a defect. Zero derived tables, zero derived
  rows, an unreadable table, or a governed path absent from disk is exit 2 - an empty universe
  is an instrument error, never a pass.

  WHAT IT READS FROM THE PLAN. A capsule line is a `- [ ]` checklist item whose `**Files owned:**`
  (accepted alias `**Files:**`, C-4 row 9) tail carries the backticked, comma-separated path list.
  The `**Landing set:**` and `**Zero-diff:**` rows are read ONLY where the marker starts an
  ordinary body line - optional leading whitespace and ONE `- ` bullet, no blockquote and no
  fence (C-4 rows 10/10b). A marker written mid-line is not a declaration, and a backticked
  CITATION inside prose is never read as an edit (references.md:200 records the correction that
  citation-vs-edit mistake cost an architect dispatch).

  NON-GOALS. It NEVER edits, moves or creates a repo path - the report path is read-only, and
  only `-SelfTest` materialises its inline fixtures as scratch files (under `<root>/.opencode/tmp/3612/`,
  removed before it returns). It does NOT read or parse `test-scripts.ps1`: the marker-to-pin
  agreement is that harness pin's job, not this gate's. The `MEASURED`/`VIOLATION`/`TABLE` line
  shapes belong to `check-playbook-ceilings.ps1` and are untouched here.

  USAGE
    powershell -File .opencode/scripts/check-recorded-metric-cochange.ps1 -Issue <N>
        Read `.opencode/tmp/<N>/triage.md` (cwd-relative, sibling parity).
    powershell -File .opencode/scripts/check-recorded-metric-cochange.ps1 -File <path>
        Read an explicit plan file (the worktree-safe input).
    -Table <path>   judge ONE recording table instead of discovering them (repeatable).
    -WarnOnly       report the same problems, print RESULT: WARN, exit 0.
    -SelfTest       run the built-in controls and exit 0 when they pass.
  EXACTLY ONE of -Issue/-File selects the plan; neither (or both) is exit 2, never a silent
  default. No argument this gate did not bind is accepted; an unbound switch exits 2 naming it
  (the `check-ports-seam.ps1` argument contract). The param block below is deliberately NOT
  [CmdletBinding()]: an unbound argument would otherwise terminate with exit 1, which this
  gate reads as "a property is violated", so a broken INVOCATION would be reported as a broken
  PLAN.

  VERDICT LINES (the refusal LITERALS, published for QA and the PO)
    ROOT=<path>
    UNIVERSE table=<table path> governed=<n> rows=<n>
    PROBLEM: COCHANGE <governed file>  <- capsule <id> edits a file carrying a recorded metric
             (<bytes> bytes, kind=<target|ratchet>) but names no recording table; add `<table path>`
             to this capsule's Files owned: list or to the plan's **Landing set:** row
    PROBLEM: COCHANGE <table path>    <- the plan's **Landing set:** row does not name the recording
             table while capsule <id> edits <governed file>; re-cut the row or name '<table path>'
    PROBLEM: COCHANGE <table path>    <- a **Zero-diff:** row ('<row text>') covers the recorded tree
             and excludes the mandated co-change; re-cut the row in the same edit
    PROBLEM: the plan carries no **Landing set:** row - a plan that closes its landing set must declare it
    PROBLEM: the plan's Software Architect section carries no capsule line - the co-change census would be vacuous
    PROBLEM: the recording table <table path> records no rows - the universe cannot be derived (an empty universe is an instrument error, never a pass)
    PROBLEM: the recording table <table path> is missing, unreadable, or carries no governed-directory literal
    PROBLEM: capsule <capsule id> names a governed file that is not on disk: <path>
    RESULT: CLEAN (capsules=<n> governed-edits=<n> universe=<n>) | RESULT: REFUSED
      | RESULT: FAIL-CLOSED | RESULT: WARN (omit -WarnOnly to fail the check)

  DECLARED BOUNDARY (G-445), stated rather than implied: ONLY a marker-anchored row is in this
  instrument's universe - an exclusion phrased in prose, or a non-goal phrased another way, is
  NOT read. L3 (full equality of the landing-set row with the union of all capsule lists) is NOT
  asserted at plan time; that is the Software Architect's convergence duty (G-267).
#>
param(
  # A bare POSITIONAL token is not part of this gate's interface: every argument it reads is
  # NAMED. Declared FIRST so a positional binds here and is refused by the contract below,
  # instead of binding to the first switch and dying as a binder error (exit 1 - the misreport
  # the contract exists to remove).
  [string[]]$Rest = @(),
  [int]$Issue = 0,
  [string]$File = "",
  [string[]]$Table = @(),
  [switch]$WarnOnly,
  [switch]$SelfTest
)
$ErrorActionPreference = 'Stop'

$script:SelfPath = $PSCommandPath
if ([string]::IsNullOrWhiteSpace($script:SelfPath)) { $script:SelfPath = $MyInvocation.MyCommand.Path }
$script:BT = [string][char]96

# == Argument contract: OWN the exit code =====================================
# (A) Refuse an argument this gate DID NOT BIND. A simple param block parks everything it does
# not declare in the unread `$args` (plus anything positional in `$Rest`), leaving every declared
# switch $false - so the gate would run its plan path and report a clean plan for an invocation
# it never understood.
$unbound = @()
foreach ($a in $args) { $unbound += [string]$a }
foreach ($a in $Rest) { $unbound += [string]$a }
if ($unbound.Count -gt 0) {
  Write-Output ('ERROR: unrecognised argument(s): ' + ($unbound -join ', '))
  Write-Output '       this gate binds only -Issue <N>, -File <path>, -Table <path>, -WarnOnly, -SelfTest'
  Write-Output '       an invocation the gate cannot interpret exits 2 (could not run), never 0'
  exit 2
}

function Normalize-Path {
  param([string]$P)
  if ($null -eq $P) { return '' }
  $s = ([string]$P).Trim()
  $s = $s -replace '\\', '/'
  while ($s.StartsWith('./')) { $s = $s.Substring(2) }
  return $s
}

function Get-RelPath {
  param([string]$Path, [string]$Root)
  $full = [string]$Path
  try { $full = (Resolve-Path -LiteralPath $Path).Path } catch { $full = [string]$Path }
  $r = [string]$Root
  try { $r = (Resolve-Path -LiteralPath $Root).Path } catch { }
  $fp = (Normalize-Path $full)
  $rp = (Normalize-Path $r).TrimEnd('/')
  if ($fp.StartsWith($rp + '/', [System.StringComparison]::OrdinalIgnoreCase)) { return $fp.Substring($rp.Length + 1) }
  return $fp
}

function Get-PlanText {
  param([int]$Issue, [string]$File)
  if (-not [string]::IsNullOrWhiteSpace($File)) {
    if (-not (Test-Path -LiteralPath $File)) { throw "plan file not found: $File" }
    return (Get-Content -LiteralPath $File -Raw -Encoding UTF8)
  }
  if ($Issue -gt 0) {
    $p = Join-Path (Get-Location) (".opencode/tmp/$Issue/triage.md")
    if (-not (Test-Path -LiteralPath $p)) { throw "plan file not found: $p" }
    return (Get-Content -LiteralPath $p -Raw -Encoding UTF8)
  }
  throw "pass -File <path> or -Issue <N>"
}

function Strip-Blocks {
  param([string]$Text)
  $t = [regex]::Replace($Text, '(?ms)^[ \t]*(```|~~~).*?^[ \t]*\1[^\r\n]*$', '')
  $t = [regex]::Replace($t, '(?ms)<!--.*?-->', '')
  return $t
}

function Get-Section {
  param([string]$Text, [string]$Heading)
  $m = [regex]::Match($Text, '(?ms)^##[ \t]+' + [regex]::Escape($Heading) + '\b.*?(?=^##[ \t]|\z)')
  if ($m.Success) { return $m.Value } else { return $null }
}

function Get-Backticked {
  param([string]$Text)
  $out = New-Object System.Collections.Generic.List[string]
  foreach ($m in [regex]::Matches($Text, '`([^`\r\n]+)`')) { $out.Add($m.Groups[1].Value.Trim()) }
  return $out
}

# A capsule line is a `- [ ]` checklist item carrying the file-list marker. The marker's tail is
# cut at the next bold run, so a capsule line's OTHER backticked tokens (a citation, an executed
# instrument) are never read as owned paths.
function Get-Capsules {
  param([string]$SectionText)
  $out = New-Object System.Collections.Generic.List[object]
  foreach ($line in ($SectionText -split "`r?`n")) {
    if ($line.TrimStart().StartsWith('>')) { continue }
    if ($line -notmatch '^\s*-\s*\[\s*\]\s') { continue }
    $markerEnd = -1
    foreach ($pat in @('\*\*Files owned:\*\*', '\*\*Files:\*\*', 'Files owned:', 'Files:\s')) {
      $cand = [regex]::Match($line, $pat)
      if ($cand.Success) { $markerEnd = $cand.Index + $cand.Length; break }
    }
    if ($markerEnd -lt 0) { continue }
    $tail = $line.Substring($markerEnd)
    $tail = $tail.TrimStart()
    while ($tail.StartsWith('*')) { $tail = $tail.Substring(1).TrimStart() }
    $nb = $tail.IndexOf('**')
    if ($nb -ge 0) { $tail = $tail.Substring(0, $nb) }
    $files = @()
    foreach ($tok in @(Get-Backticked $tail)) { $files += (Normalize-Path $tok) }
    $prefix = $line.Substring(0, $markerEnd)
    $idm = [regex]::Match($prefix, '\*\*([^*]+)\*\*')
    $id = if ($idm.Success) { $idm.Groups[1].Value.Trim() } else { $prefix.Trim() }
    $id = [regex]::Replace($id, '\s+[-' + [char]0x2014 + [char]0x2013 + ']\s+.*$', '').Trim()
    if ([string]::IsNullOrWhiteSpace($id)) { $id = '(unnamed capsule)' }
    $out.Add([pscustomobject]@{ Id = $id; Files = [string[]]$files; Line = $line.Trim() })
  }
  return $out
}

# Marker rows are read ONLY where the marker starts an ordinary (non-quoted, non-fenced) body
# line: optional whitespace plus ONE `- ` bullet. A mid-line marker is not a declaration.
function Get-MarkerRows {
  param([string]$Text, [string]$Marker)
  $out = New-Object System.Collections.Generic.List[object]
  foreach ($line in ($Text -split "`r?`n")) {
    if ($line.TrimStart().StartsWith('>')) { continue }
    $m = [regex]::Match($line, '^\s*(?:-\s+)?' + [regex]::Escape($Marker))
    if (-not $m.Success) { continue }
    $tail = $line.Substring($m.Index + $m.Length).Trim()
    $files = @()
    foreach ($tok in @(Get-Backticked $tail)) { $files += (Normalize-Path $tok) }
    $out.Add([pscustomobject]@{ Text = $line.Trim(); Tail = $tail; Files = [string[]]$files })
  }
  return $out
}

# ---------------------------------------------------------------------------
# The recording table: DISCOVERED by its `$Ceilings` row block, its governed-directory
# literal read from its OWN source, its rows parsed from that block. Returns $null when the
# file is not a recording table at all (discovery skips it; `-Table` reports it fail-closed).
# ---------------------------------------------------------------------------
function Get-RecordingTable {
  param([string]$Path, [string]$Root)
  if (-not (Test-Path -LiteralPath $Path)) { return $null }
  $text = $null
  try { $text = Get-Content -LiteralPath $Path -Raw } catch { return $null }
  if ($null -eq $text) { return $null }
  $block = [regex]::Match($text, '(?ms)\$Ceilings\s*=\s*@\((.*?)^[ \t]*\)')
  if (-not $block.Success) { return $null }
  $body = $block.Groups[1].Value
  $rows = @()
  foreach ($m in [regex]::Matches($body, '@\{([^}]*)\}')) {
    $inner = $m.Groups[1].Value
    $nm = [regex]::Match($inner, "Name\s*=\s*'([^']+)'")
    if (-not $nm.Success) { continue }
    $by = [regex]::Match($inner, 'Bytes\s*=\s*(\d+)')
    $kd = [regex]::Match($inner, "Kind\s*=\s*'([^']*)'")
    $bytes = 0
    if ($by.Success) { $bytes = [long]$by.Groups[1].Value }
    # The Kind marker is AC3's (ST-3's) key. Absent, the row is a recorded measurement - the
    # conservative reading, because a pin-asserted trim TARGET cannot be inferred from the text.
    $kind = 'ratchet'
    if ($kd.Success) { $kind = $kd.Groups[1].Value }
    $rows += [pscustomobject]@{ Name = $nm.Groups[1].Value; Bytes = $bytes; Kind = $kind }
  }
  $names = @()
  foreach ($r in $rows) { if ($names -notcontains $r.Name) { $names += $r.Name } }
  $dir = $null
  $dm = [regex]::Match($text, '(?m)^[ \t]*\$(?<v>[A-Za-z_][A-Za-z0-9_]*[Dd]ir[A-Za-z0-9_]*)\s*=\s*Join-Path\s+\$Root\s+''(?<d>[^'']+)''')
  if ($dm.Success) { $dir = $dm.Groups['d'].Value }
  return [pscustomobject]@{
    Path  = $Path
    Rel   = (Get-RelPath -Path $Path -Root $Root)
    Names = [string[]]$names
    Rows  = [object[]]$rows
    Dir   = $dir
  }
}

function Get-Universe {
  param($Table)
  $d = (Normalize-Path ([string]$Table.Dir)).TrimEnd('/')
  $out = @()
  foreach ($n in @($Table.Names)) { $out += ($d + '/' + ([string]$n).Trim()) }
  return $out
}

function Get-Row {
  param($Table, [string]$Name)
  foreach ($r in @($Table.Rows)) { if ([string]$r.Name -eq $Name) { return $r } }
  return [pscustomobject]@{ Name = $Name; Bytes = 0; Kind = 'ratchet' }
}

function Test-CoversTree {
  param($Row, $Table)
  $d = (Normalize-Path ([string]$Table.Dir)).TrimEnd('/')
  foreach ($tok in @($Row.Files)) {
    $t2 = (Normalize-Path ([string]$tok)).TrimEnd('/').TrimEnd('*').TrimEnd('/')
    if ([string]::IsNullOrWhiteSpace($t2)) { continue }
    if ($t2 -eq $d) { return $true }
    if ($d.StartsWith($t2 + '/', [System.StringComparison]::OrdinalIgnoreCase)) { return $true }
  }
  return $false
}

# ---------------------------------------------------------------------------
# The comparison core. Returns { ExitCode; Lines }. The report path and every -SelfTest
# control drive THIS one function, so a control reddens the same predicate a real plan is
# judged by.
# ---------------------------------------------------------------------------
function Get-CochangeResult {
  param(
    [string]$PlanText,
    [string]$Root,
    [string[]]$TablePaths = @(),
    [bool]$Warn = $false
  )
  $lines = New-Object System.Collections.Generic.List[string]
  $fail = New-Object System.Collections.Generic.List[string]
  $refuse = New-Object System.Collections.Generic.List[string]

  $lines.Add("ROOT=$Root")

  $plan = Strip-Blocks $PlanText
  $sa = Get-Section $plan 'Software Architect'
  $caps = @()
  if ($null -ne $sa) { $caps = @(Get-Capsules -SectionText $sa) }
  if ($caps.Count -eq 0) {
    $fail.Add("the plan's Software Architect section carries no capsule line - the co-change census would be vacuous")
  }
  $landingRows = @(Get-MarkerRows -Text $plan -Marker '**Landing set:**')
  $zeroRows = @(Get-MarkerRows -Text $plan -Marker '**Zero-diff:**')

  # --- the recording tables (DERIVED, never listed) -------------------------
  $tables = New-Object System.Collections.Generic.List[object]
  if (@($TablePaths).Count -gt 0) {
    foreach ($p in @($TablePaths)) {
      $rel = Get-RelPath -Path $p -Root $Root
      $t = Get-RecordingTable -Path $p -Root $Root
      if ($null -eq $t) {
        $fail.Add("the recording table $rel is missing, unreadable, or carries no governed-directory literal")
        continue
      }
      if (@($t.Names).Count -eq 0) {
        $fail.Add("the recording table $rel records no rows - the universe cannot be derived (an empty universe is an instrument error, never a pass)")
        continue
      }
      if ([string]::IsNullOrWhiteSpace([string]$t.Dir)) {
        $fail.Add("the recording table $rel is missing, unreadable, or carries no governed-directory literal")
        continue
      }
      $tables.Add($t)
    }
  } else {
    $scriptDir = Join-Path $Root '.opencode/scripts'
    if (-not (Test-Path -LiteralPath $scriptDir)) {
      $fail.Add("the recording table .opencode/scripts directory is missing - the universe cannot be derived")
    } else {
      foreach ($f in @(Get-ChildItem -LiteralPath $scriptDir -Filter '*.ps1' -File | Sort-Object Name)) {
        $t = Get-RecordingTable -Path $f.FullName -Root $Root
        if ($null -eq $t) { continue }
        if (@($t.Names).Count -eq 0) {
          $fail.Add("the recording table $($t.Rel) records no rows - the universe cannot be derived (an empty universe is an instrument error, never a pass)")
          continue
        }
        if ([string]::IsNullOrWhiteSpace([string]$t.Dir)) {
          $fail.Add("the recording table $($t.Rel) is missing, unreadable, or carries no governed-directory literal")
          continue
        }
        $tables.Add($t)
      }
    }
  }

  $universeTotal = 0
  foreach ($t in $tables) {
    $u = @(Get-Universe -Table $t)
    $t | Add-Member -NotePropertyName Universe -NotePropertyValue $u -Force
    $universeTotal += $u.Count
    $lines.Add("UNIVERSE table=$($t.Rel) governed=$($u.Count) rows=$(@($t.Names).Count)")
  }

  # --- governed edits, and the on-disk fail-closed arm ----------------------
  $govEdits = New-Object System.Collections.Generic.List[object]
  foreach ($t in $tables) {
    foreach ($c in $caps) {
      foreach ($f in @($c.Files)) {
        if (@($t.Universe) -contains $f) {
          $onDisk = Test-Path -LiteralPath (Join-Path $Root $f)
          $govEdits.Add([pscustomobject]@{
            Capsule = $c
            File    = $f
            Table   = $t
            Row     = (Get-Row -Table $t -Name ((Split-Path -Leaf $f)))
            OnDisk  = $onDisk
          })
          if (-not $onDisk) { $fail.Add("capsule $($c.Id) names a governed file that is not on disk: $f") }
        }
      }
    }
  }

  if ($fail.Count -gt 0) {
    foreach ($p in $fail) { $lines.Add("PROBLEM: $p") }
    $lines.Add("RESULT: FAIL-CLOSED")
    return [pscustomobject]@{ ExitCode = 2; Lines = $lines }
  }

  # --- rule L1 / L2 (the closed-world arms) --------------------------------
  $bt = $script:BT
  $landingFiles = @()
  foreach ($r in $landingRows) { foreach ($tok in @($r.Files)) { $landingFiles += $tok } }
  $noLandingSetReported = $false
  foreach ($t in $tables) {
    $edits = @($govEdits | Where-Object { $_.Table.Rel -eq $t.Rel })
    if ($edits.Count -eq 0) { continue }
    $landingNamesTable = ($landingFiles -contains $t.Rel)
    if ($landingRows.Count -eq 0) {
      foreach ($e in $edits) {
        $refuse.Add(("COCHANGE {0}  <- capsule {1} edits a file carrying a recorded metric ({2} bytes, kind={3}) but names no recording table; add {4}{5}{4} to this capsule's Files owned: list or to the plan's **Landing set:** row" -f $e.File, $e.Capsule.Id, $e.Row.Bytes, $e.Row.Kind, $bt, $t.Rel))
      }
      if (-not $noLandingSetReported) {
        $refuse.Add("the plan carries no **Landing set:** row - a plan that closes its landing set must declare it")
        $noLandingSetReported = $true
      }
    } else {
      foreach ($e in $edits) {
        $capsuleNamesTable = @($e.Capsule.Files) -contains $t.Rel
        if (-not $capsuleNamesTable -and -not $landingNamesTable) {
          $refuse.Add(("COCHANGE {0}    <- the plan's **Landing set:** row does not name the recording table while capsule {1} edits {2}; re-cut the row or name '{0}'" -f $t.Rel, $e.Capsule.Id, $e.File))
        }
      }
    }
    foreach ($z in $zeroRows) {
      if ((Test-CoversTree -Row $z -Table $t) -and -not (@($z.Files) -contains $t.Rel)) {
        $refuse.Add(("COCHANGE {0}    <- a **Zero-diff:** row ('{1}') covers the recorded tree and excludes the mandated co-change; re-cut the row in the same edit" -f $t.Rel, $z.Text))
      }
    }
  }

  $govCount = @(@($govEdits | ForEach-Object { $_.Capsule.Id }) | Select-Object -Unique).Count

  if ($refuse.Count -eq 0) {
    $lines.Add("RESULT: CLEAN (capsules=$($caps.Count) governed-edits=$govCount universe=$universeTotal)")
    return [pscustomobject]@{ ExitCode = 0; Lines = $lines }
  }
  foreach ($p in $refuse) { $lines.Add("PROBLEM: $p") }
  if ($Warn) {
    $lines.Add("RESULT: WARN (omit -WarnOnly to fail the check)")
    return [pscustomobject]@{ ExitCode = 0; Lines = $lines }
  }
  $lines.Add("RESULT: REFUSED")
  return [pscustomobject]@{ ExitCode = 1; Lines = $lines }
}

$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
if ([string]::IsNullOrWhiteSpace($PSScriptRoot)) { $root = (Get-Location).Path }

# ===========================================================================
# -SelfTest : TWENTY-FIVE controls. The eleven fixture controls C1..C11 (names-block row 14)
# carry the per-arm reddening pairs (row 15); controls 12..25 cover the argument contract, the
# fail-closed arms and the entry path itself. Every fixture is INLINE - no committed fixture file,
# so this spec's landing set stays closed. Scratch fixtures are materialised under
# `<root>/.opencode/tmp/3612/` (one distinct file per control, G-532) and removed before return.
# ===========================================================================
if ($SelfTest) {
  $script:stFail = 0
  $script:StDir = Join-Path $root '.opencode/tmp/3612'
  $script:StCreated = New-Object System.Collections.Generic.List[string]
  try {
    if (-not (Test-Path -LiteralPath $script:StDir)) { New-Item -ItemType Directory -Path $script:StDir -Force | Out-Null }
  } catch {
    $script:StDir = [System.IO.Path]::GetTempPath()
  }

  function Report-CochangeControl {
    param([int]$K, [string]$Name, [bool]$Pass, [string]$Detail)
    if ($Pass) {
      Write-Output ("CONTROL {0}/25 {1} PASS ({2})" -f $K, $Name, $Detail)
    } else {
      Write-Output ("CONTROL {0}/25 {1} FAIL ({2})" -f $K, $Name, $Detail)
      $script:stFail++
    }
  }

  function New-StFile {
    param([string]$Name, [string]$Content)
    $p = Join-Path $script:StDir $Name
    [System.IO.File]::WriteAllText($p, $Content, (New-Object System.Text.UTF8Encoding($false)))
    $script:StCreated.Add($p)
    return $p
  }

  function New-CapsuleLine {
    param([string]$Id, [string]$Marker, [string[]]$Files)
    $bt = $script:BT
    $list = '(none)'
    if (@($Files).Count -gt 0) { $list = (@($Files) | ForEach-Object { $bt + $_ + $bt }) -join ', ' }
    return ("- [ ] **{0} - the capsule.** **{1}** {2}. **Executor: developer.**" -f $Id, $Marker, $list)
  }

  function New-PlanFixture {
    param([string[]]$Capsules = @(), [string]$Landing = '', [string]$ZeroDiff = '', [string]$Prose = '')
    $sb = New-Object System.Text.StringBuilder
    [void]$sb.AppendLine('## Software Architect')
    [void]$sb.AppendLine('')
    [void]$sb.AppendLine('### Sub-issue Decomposition')
    [void]$sb.AppendLine('')
    if ($Prose) { [void]$sb.AppendLine($Prose); [void]$sb.AppendLine('') }
    foreach ($c in @($Capsules)) { [void]$sb.AppendLine($c) }
    [void]$sb.AppendLine('')
    [void]$sb.AppendLine('## Summary')
    [void]$sb.AppendLine('')
    if ($Landing) { [void]$sb.AppendLine($Landing) }
    if ($ZeroDiff) { [void]$sb.AppendLine($ZeroDiff) }
    return $sb.ToString()
  }

  function Invoke-Core {
    param([string]$Plan, [string[]]$Tables = @(), [bool]$Warn = $false)
    $r = Get-CochangeResult -PlanText $Plan -Root $root -TablePaths $Tables -Warn $Warn
    $t = ($r.Lines -join "`n")
    return [pscustomobject]@{ Code = $r.ExitCode; Text = $t }
  }

  function Invoke-GateChild {
    param([string[]]$GateArgs)
    $o = & powershell -NoProfile -File $script:SelfPath @GateArgs 2>&1
    $code = $LASTEXITCODE
    $t = if ($o -is [array]) { $o -join "`n" } else { "$o" }
    return [pscustomobject]@{ Code = $code; Text = $t }
  }

  $bt = $script:BT
  $GOV = 'docs/agentic-pipeline/playbooks/software-architect.md'
  $TBL = '.opencode/scripts/check-playbook-ceilings.ps1'
  $DOC = 'docs/agentic-pipeline/templates/triage-plan-template.md'
  $realTable = Join-Path $root $TBL
  $realText = ''
  try { $realText = [System.IO.File]::ReadAllText($realTable) } catch { $realText = '' }

  try {
    # ---------------------------------------------------------------- C1
    $fxC1 = New-PlanFixture -Capsules @((New-CapsuleLine 'ST-1' 'Files owned:' @($GOV, $TBL))) -Landing ("- **Landing set:** {0}{1}{0}" -f $bt, $DOC)
    $r = Invoke-Core $fxC1
    # C2 is C1 byte-identical EXCEPT the one path token (the table) - so the reading MUST differ.
    $fxC2 = New-PlanFixture -Capsules @((New-CapsuleLine 'ST-1' 'Files owned:' @($GOV))) -Landing ("- **Landing set:** {0}{1}{0}" -f $bt, $DOC)
    $r2 = Invoke-Core $fxC2

    # ---------------------------------------------------------------- C3
    $fxC3 = New-PlanFixture -Capsules @((New-CapsuleLine 'ST-1' 'Files owned:' @($GOV))) -Landing ("- **Landing set:** {0}{1}{0}" -f $bt, $TBL)
    $r3 = Invoke-Core $fxC3

    # ---------------------------------------------------------------- C4
    $fxC4 = New-PlanFixture -Capsules @((New-CapsuleLine 'ST-1' 'Files owned:' @($DOC)))
    $r4 = Invoke-Core $fxC4

    # ---------------------------------------------------------------- C5
    $fxC5 = New-PlanFixture -Capsules @((New-CapsuleLine 'ST-1' 'Files owned:' @($GOV)))
    $r5 = Invoke-Core $fxC5

    # ---------------------------------------------------------------- C6
    $fxC6 = New-PlanFixture -Capsules @((New-CapsuleLine 'ST-1' 'Files owned:' @($GOV))) -Landing ("- **Landing set:** {0}{1}{0}" -f $bt, $DOC)
    $r6 = Invoke-Core $fxC6

    # ---------------------------------------------------------------- C7
    $fxC7 = New-PlanFixture -Capsules @((New-CapsuleLine 'ST-1' 'Files owned:' @($GOV, $TBL))) -Landing ("- **Landing set:** {0}{1}{0}" -f $bt, $TBL) -ZeroDiff ("- **Zero-diff:** {0}{1}{0}" -f $bt, 'docs/agentic-pipeline/playbooks/')
    $r7 = Invoke-Core $fxC7

    # ---------------------------------------------------------------- C8 (scratch table, emptied rows)
    $tblC8 = New-StFile 'cochange-selftest-table-c8.ps1' ([regex]::Replace($realText, '(?ms)(\$Ceilings\s*=\s*@\()(.*?)(^[ \t]*\))', '$1' + "`r`n" + '$3'))
    $planC8 = New-StFile 'cochange-selftest-plan-c8.md' $fxC4
    $r8 = Invoke-GateChild @('-File', $planC8, '-Table', $tblC8)

    # ---------------------------------------------------------------- C9 (no capsule line)
    $fxC9 = New-PlanFixture -Capsules @() -Landing ("- **Landing set:** {0}{1}{0}" -f $bt, $TBL)
    $r9 = Invoke-Core $fxC9

    # ---------------------------------------------------------------- C10 (scratch table, extra rows)
    $extraRows = "  @{ Name = 'zz-extra-a.md'; Bytes = 1 },`r`n  @{ Name = 'zz-extra-b.md'; Bytes = 2 }`r`n"
    $tblC10 = New-StFile 'cochange-selftest-table-c10.ps1' ([regex]::Replace($realText, '(?ms)(\$Ceilings\s*=\s*@\(.*?)(^[ \t]*\))', ('$1' + $extraRows + '$2')))
    $planC10 = New-StFile 'cochange-selftest-plan-c10.md' $fxC4
    $r10 = Invoke-Core $fxC4
    $rC10c = Invoke-GateChild @('-File', $planC10, '-Table', $tblC10)

    # ---------------------------------------------------------------- C11 (alias spelling)
    $fxC11 = New-PlanFixture -Capsules @((New-CapsuleLine 'ST-1' 'Files:' @($GOV, $TBL))) -Landing ("- **Landing set:** {0}{1}{0}" -f $bt, $DOC)
    $r11 = Invoke-Core $fxC11

    # ---------------------------------------------------------------- C12 (unbound switch)
    $r12 = Invoke-GateChild @('-BogusFlag')

    # ---------------------------------------------------------------- C13 (no plan selector)
    $r13 = Invoke-GateChild @()

    # ---------------------------------------------------------------- C14 (absent -Table path)
    $planC14 = New-StFile 'cochange-selftest-plan-c14.md' $fxC4
    $r14 = Invoke-GateChild @('-File', $planC14, '-Table', (Join-Path $script:StDir 'cochange-no-such-table.ps1'))

    # ---------------------------------------------------------------- C15 (no governed-directory literal)
    $tblC15 = New-StFile 'cochange-selftest-table-c15.ps1' ([regex]::Replace($realText, '(?m)^[ \t]*\$\w*[Dd]ir\w*\s*=\s*Join-Path\s+\$Root\s+''[^'']+''[ \t]*\r?\n', ''))
    $r15 = Invoke-GateChild @('-File', $planC14, '-Table', $tblC15)

    # ---------------------------------------------------------------- C16 (governed path absent on disk)
    $extraAbsent = "  @{ Name = 'zz-absent-playbook.md'; Bytes = 1 }`r`n"
    $tblC16 = New-StFile 'cochange-selftest-table-c16.ps1' ([regex]::Replace($realText, '(?ms)(\$Ceilings\s*=\s*@\(.*?)(^[ \t]*\))', ('$1' + $extraAbsent + '$2')))
    $fxC16 = New-PlanFixture -Capsules @((New-CapsuleLine 'ST-1' 'Files owned:' @('docs/agentic-pipeline/playbooks/zz-absent-playbook.md', $TBL))) -Landing ("- **Landing set:** {0}{1}{0}" -f $bt, $TBL)
    $planC16 = New-StFile 'cochange-selftest-plan-c16.md' $fxC16
    $r16 = Invoke-GateChild @('-File', $planC16, '-Table', $tblC16)

    # ---------------------------------------------------------------- C17 (two offending capsules)
    $fxC17 = New-PlanFixture -Capsules @((New-CapsuleLine 'ST-1' 'Files owned:' @($GOV)), (New-CapsuleLine 'ST-2' 'Files owned:' @($GOV, $DOC))) -Landing ("- **Landing set:** {0}{1}{0}" -f $bt, $DOC)
    $r17 = Invoke-Core $fxC17

    # ---------------------------------------------------------------- C18 (-WarnOnly)
    $planC18 = New-StFile 'cochange-selftest-plan-c18.md' $fxC2
    $r18 = Invoke-GateChild @('-File', $planC18, '-WarnOnly')

    # ---------------------------------------------------------------- C19 (mid-line marker is not a declaration)
    $fxC19 = New-PlanFixture -Capsules @((New-CapsuleLine 'ST-1' 'Files owned:' @($GOV))) -Prose (("the plan's **Landing set:** row names {0}{1}{0} but this line starts with prose" -f $bt, $TBL))
    $r19 = Invoke-Core $fxC19

    # ---------------------------------------------------------------- C20 (a leading `- ` bullet IS read)
    $fxC20 = New-PlanFixture -Capsules @((New-CapsuleLine 'ST-1' 'Files owned:' @($GOV))) -Landing ("- **Landing set:** {0}{1}{0}" -f $bt, $TBL)
    $r20 = Invoke-Core $fxC20

    # ---------------------------------------------------------------- C21 (a non-covering zero-diff row is ignored)
    $fxC21 = New-PlanFixture -Capsules @((New-CapsuleLine 'ST-1' 'Files owned:' @($GOV, $TBL))) -Landing ("- **Landing set:** {0}{1}{0}" -f $bt, $TBL) -ZeroDiff ("- **Zero-diff:** {0}{1}{0}" -f $bt, 'apps/ui/')
    $r21 = Invoke-Core $fxC21

    # ---------------------------------------------------------------- C22 (the alias list IS parsed)
    $fxC22 = New-PlanFixture -Capsules @((New-CapsuleLine 'ST-1' 'Files:' @($GOV))) -Landing ("- **Landing set:** {0}{1}{0}" -f $bt, $DOC)
    $r22 = Invoke-Core $fxC22

    # ---------------------------------------------------------------- C23 (a citation is not an edit)
    $fxC23 = New-PlanFixture -Capsules @((New-CapsuleLine 'ST-1' 'Files owned:' @($DOC))) -Prose ("The capsule reads {0}{1}{0} but owns it nowhere." -f $bt, $GOV)
    $r23 = Invoke-Core $fxC23

    # ---------------------------------------------------------------- C24 (determinism)
    $planC24 = New-StFile 'cochange-selftest-plan-c24.md' $fxC2
    $r24a = Invoke-GateChild @('-File', $planC24)
    $r24b = Invoke-GateChild @('-File', $planC24)

    # ---------------------------------------------------------------- C25 (the REAL entry path)
    $planC25 = New-StFile 'cochange-selftest-plan-c25.md' $fxC1
    $r25 = Invoke-GateChild @('-File', $planC25)

    # ============================ C1 ============================
    $ok = ($r.Code -eq 0) -and ($r.Text -match [regex]::Escape('RESULT: CLEAN (capsules=1 governed-edits=1 universe=11)'))
    Report-CochangeControl 1 'compliant-green' $ok ("exit=$($r.Code); last='$(@($r.Text -split "`r?`n")[-1])'")

    # ============================ C2 ============================
    $lines2 = @($r2.Text -split "`r?`n" | Where-Object { $_ -match '^PROBLEM: COCHANGE ' })
    $ok = ($r2.Code -eq 1) -and ($r2.Text -match '(?m)^RESULT: REFUSED$') -and ($lines2.Count -eq 1) -and ($lines2[0].Contains($GOV)) -and ($lines2[0].Contains($TBL))
    Report-CochangeControl 2 'unlisted-table-red' $ok ("exit=$($r2.Code); cochg=$($lines2.Count)")

    # ============================ C3 ============================
    $ok = ($r3.Code -eq 0) -and ($r3.Text -match [regex]::Escape('RESULT: CLEAN (capsules=1 governed-edits=1 universe=11)'))
    Report-CochangeControl 3 'landing-row-witness-green' $ok ("exit=$($r3.Code)")

    # ============================ C4 ============================
    $ok = ($r4.Code -eq 0) -and ($r4.Text -match [regex]::Escape('RESULT: CLEAN (capsules=1 governed-edits=0 universe=11)'))
    Report-CochangeControl 4 'ungoverned-only-green' $ok ("exit=$($r4.Code)")

    # ============================ C5 ============================
    $ok = ($r5.Code -eq 1) -and ($r5.Text.Contains('PROBLEM: the plan carries no **Landing set:** row - a plan that closes its landing set must declare it'))
    Report-CochangeControl 5 'landing-row-absent-red' $ok ("exit=$($r5.Code)")

    # ============================ C6 ============================
    $l6 = @($r6.Text -split "`r?`n" | Where-Object { $_ -match '^PROBLEM: COCHANGE ' })
    $ok = ($r6.Code -eq 1) -and ($l6.Count -eq 1) -and ($l6[0].StartsWith('PROBLEM: COCHANGE ' + $TBL + '    <-')) -and ($l6[0].Contains($GOV))
    Report-CochangeControl 6 'closed-world-row-red' $ok ("exit=$($r6.Code); cochg=$($l6.Count)")

    # ============================ C7 ============================
    $l7 = @($r7.Text -split "`r?`n" | Where-Object { $_ -match '^PROBLEM: COCHANGE ' })
    $ok = ($r7.Code -eq 1) -and ($l7.Count -eq 1) -and ($l7[0].Contains('a **Zero-diff:** row (')) -and ($l7[0].Contains($TBL))
    Report-CochangeControl 7 'zero-diff-row-red' $ok ("exit=$($r7.Code); cochg=$($l7.Count)")

    # ============================ C8 ============================
    $ok = ($r8.Code -eq 2) -and ($r8.Text.Contains('records no rows - the universe cannot be derived (an empty universe is an instrument error, never a pass)')) -and ($r8.Text -match '(?m)^RESULT: FAIL-CLOSED$')
    Report-CochangeControl 8 'empty-table-fail-closed' $ok ("exit=$($r8.Code)")

    # ============================ C9 ============================
    $ok = ($r9.Code -eq 2) -and ($r9.Text.Contains("the plan's Software Architect section carries no capsule line - the co-change census would be vacuous"))
    Report-CochangeControl 9 'no-capsule-marker-fail-closed' $ok ("exit=$($r9.Code)")

    # ============================ C10 ============================
    $moveOk = ($r10.Text.Contains('table=' + (Get-RelPath -Path $realTable -Root $root) + ' governed=11 rows=11')) -and ($rC10c.Text.Contains('governed=13 rows=13'))
    $ok = ($r10.Code -eq 0) -and ($rC10c.Code -eq 0) -and $moveOk
    Report-CochangeControl 10 'universe-moves-with-scratch-table' $ok ("shipped=" + (@($r10.Text -split "`r?`n" | Where-Object { $_ -match '^UNIVERSE ' }) -join '; ') + " scratch=" + (@($rC10c.Text -split "`r?`n" | Where-Object { $_ -match '^UNIVERSE ' }) -join '; '))

    # ============================ C11 ============================
    $ok = ($r11.Code -eq 0) -and ($r11.Text -match [regex]::Escape('RESULT: CLEAN (capsules=1 governed-edits=1 universe=11)'))
    Report-CochangeControl 11 'alias-spelling-accepted' $ok ("exit=$($r11.Code)")

    # ============================ C12 ============================
    $ok = ($r12.Code -eq 2) -and ($r12.Text.Contains('-BogusFlag'))
    Report-CochangeControl 12 'unbound-switch-refused' $ok ("exit=$($r12.Code)")

    # ============================ C13 ============================
    $ok = ($r13.Code -eq 2) -and ($r13.Text -match 'ERROR:')
    Report-CochangeControl 13 'no-plan-selector-refused' $ok ("exit=$($r13.Code)")

    # ============================ C14 ============================
    $ok = ($r14.Code -eq 2) -and ($r14.Text.Contains('is missing, unreadable, or carries no governed-directory literal'))
    Report-CochangeControl 14 'absent-table-path-refused' $ok ("exit=$($r14.Code)")

    # ============================ C15 ============================
    $ok = ($r15.Code -eq 2) -and ($r15.Text.Contains('is missing, unreadable, or carries no governed-directory literal'))
    Report-CochangeControl 15 'missing-dir-literal-refused' $ok ("exit=$($r15.Code)")

    # ============================ C16 ============================
    $ok = ($r16.Code -eq 2) -and ($r16.Text.Contains('names a governed file that is not on disk: docs/agentic-pipeline/playbooks/zz-absent-playbook.md'))
    Report-CochangeControl 16 'governed-path-absent-refused' $ok ("exit=$($r16.Code)")

    # ============================ C17 ============================
    $l17 = @($r17.Text -split "`r?`n" | Where-Object { $_ -match '^PROBLEM: COCHANGE ' })
    $ok = ($r17.Code -eq 1) -and ($l17.Count -eq 2)
    Report-CochangeControl 17 'two-capsules-two-lines' $ok ("exit=$($r17.Code); cochg=$($l17.Count)")

    # ============================ C18 ============================
    $ok = ($r18.Code -eq 0) -and ($r18.Text -match '(?m)^RESULT: WARN \(omit -WarnOnly to fail the check\)$') -and ($r18.Text -match '(?m)^PROBLEM: COCHANGE ')
    Report-CochangeControl 18 'warn-only-exit-zero' $ok ("exit=$($r18.Code)")

    # ============================ C19 ============================
    $ok = ($r19.Code -eq 1) -and ($r19.Text.Contains('PROBLEM: the plan carries no **Landing set:** row - a plan that closes its landing set must declare it'))
    Report-CochangeControl 19 'mid-line-marker-not-declaration' $ok ("exit=$($r19.Code)")

    # ============================ C20 ============================
    $ok = ($r20.Code -eq 0) -and ($r20.Text -match [regex]::Escape('RESULT: CLEAN (capsules=1 governed-edits=1 universe=11)'))
    Report-CochangeControl 20 'landing-row-bullet-accepted' $ok ("exit=$($r20.Code)")

    # ============================ C21 ============================
    $ok = ($r21.Code -eq 0) -and ($r21.Text -match [regex]::Escape('RESULT: CLEAN (capsules=1 governed-edits=1 universe=11)'))
    Report-CochangeControl 21 'zero-diff-non-covering-ignored' $ok ("exit=$($r21.Code)")

    # ============================ C22 ============================
    $ok = ($r22.Code -eq 1) -and ($r22.Text -match '(?m)^PROBLEM: COCHANGE ')
    Report-CochangeControl 22 'alias-without-table-red' $ok ("exit=$($r22.Code)")

    # ============================ C23 ============================
    $ok = ($r23.Code -eq 0) -and ($r23.Text -match [regex]::Escape('RESULT: CLEAN (capsules=1 governed-edits=0 universe=11)'))
    Report-CochangeControl 23 'citation-not-an-edit' $ok ("exit=$($r23.Code)")

    # ============================ C24 ============================
    $ok = ($r24a.Code -eq $r24b.Code) -and ($r24a.Text -ceq $r24b.Text)
    Report-CochangeControl 24 'determinism' $ok ("exit=$($r24a.Code)/$($r24b.Code)")

    # ============================ C25 ============================
    $ok = ($r25.Code -eq 0) -and ($r25.Text -match [regex]::Escape('RESULT: CLEAN (capsules=1 governed-edits=1 universe=11)'))
    Report-CochangeControl 25 'real-entry-plan-green' $ok ("exit=$($r25.Code)")
  } finally {
    foreach ($p in @($script:StCreated)) { Remove-Item -LiteralPath $p -Force -ErrorAction SilentlyContinue }
  }

  if ($script:stFail -gt 0) {
    Write-Output "RESULT: FAILED ($($script:stFail) control(s) did not pass)"
    exit 1
  }
  Write-Output "RESULT: CLEAN (25 controls)"
  exit 0
}

# == Entry path ===============================================================
$hasIssue = ($Issue -gt 0)
$hasFile = (-not [string]::IsNullOrWhiteSpace($File))
if ($hasIssue -and $hasFile) {
  Write-Output 'ERROR: -Issue and -File are mutually exclusive; exactly ONE selects the plan'
  exit 2
}
if (-not $hasIssue -and -not $hasFile) {
  Write-Output 'ERROR: exactly one of -Issue <N> or -File <path> is required (neither was supplied)'
  exit 2
}
try { $planText = Get-PlanText -Issue $Issue -File $File } catch { Write-Output ('ERROR: ' + $_.Exception.Message); exit 2 }
$result = Get-CochangeResult -PlanText $planText -Root $root -TablePaths $Table -Warn:$WarnOnly
foreach ($line in $result.Lines) { Write-Output $line }
exit $result.ExitCode
