<#
.SYNOPSIS
  Per-playbook byte-ceiling check (Spec #3364, guard slice).

  Records one byte ceiling per governed role playbook in
  docs/agentic-pipeline/playbooks (the 11 role playbooks; references.md is
  excluded by name as the curated store) and reddens when any playbook grows past
  its recorded ceiling. The ceilings are LITERALS: they are never derived from the
  tree at check time (a derived ceiling would read the grown file and pass - the
  exact vacuity this guard exists to prevent).

.PARAMETER Root
  The checkout to measure. Default: the checkout CONTAINING this script (two levels
  above $PSScriptRoot), so it measures the same in the repo root and in a
  .worktrees/<N> checkout. Playbooks are read at <Root>/docs/agentic-pipeline/playbooks.

.PARAMETER SelfTest
  Run the 25 built-in controls and exit 0 when they pass.

.EXITCODES
  0 = every playbook within its ceiling (or -SelfTest clean)
  1 = one or more playbooks past their ceiling (or a failed control)
  2 = fail-closed: an unreadable/missing file, an empty or unstamped table, a
      recorded-vs-on-disk mismatch in EITHER direction, or a missing references.md
      (a stale exclusion). The instrument could not judge.
#>
[CmdletBinding()]
param(
  [string]$Root = "",
  [switch]$SelfTest
)
$ErrorActionPreference = 'Stop'

# ---------------------------------------------------------------------------
# CEILINGS - the governed set (measured byte lengths; NOT derived at run time)
# Measured at:  4004fd1e2e938a39da12304bbb0457254cb5a109
# Measured with: powershell -File .opencode/scripts/run-exitcode.ps1 -Command `
#   "(Get-ChildItem -LiteralPath docs/agentic-pipeline/playbooks -Filter *.md).ForEach({ $_.Name + '=' + $_.Length })"
# Multi-row re-cut (#3406 ST-6): the trim landing moved ELEVEN rows in one commit, so all
# eleven are re-cut together and the deltas are named:
#   software-architect.md  118929 -> 40000  (-78929; measured 39711, the trim target is the ceiling)
#   developer.md            78794 -> 30000  (-48794; measured 27570)
#   auditor.md              47135 -> 40000  ( -7135; measured 28513)
# Multi-row re-cut (#3415 ST-4, the successor of the stamp above): the three remaining trims
# landed on spec/3415 and are re-cut here in one commit, each delta named:
#   orchestrator.md        194038 -> 40000 (-154066; measured 39972)
#   tester.md              138063 -> 40000  (-98063; measured 30839)
#   qa-expert.md           136271 -> 40000  (-96271; measured 39739)
#   (the three rows the #3406 landing wrote as "route bullet only (trim is #3415)" - +68 each,
#    measured 194038 / 138063 / 136271 at that stamp - are the rows replaced by the three above)
#   curator.md              23303 ->  23274 (-29)   route bullet + list compaction
#   machinist.md            36351 ->  36387 (+36)   route bullet, moved to the section's last line
#   toolsmith.md            16526 ->  16562 (+36)   route bullet, moved to the section's last line
#   ui-ux-expert.md         24081 ->  24149 (+68)   route bullet only
#   product-owner.md        14962 ->  15030 (+68)   route bullet only
# The five RATCHET rows were re-verified at this re-cut against the served tree and every one
# measures its recorded value exactly (curator 23274, machinist 36387, toolsmith 16562,
# ui-ux-expert 24149, product-owner 15030) - so there is no ratchet drift to disclose.
# Single-row re-cut (#3590 ST-4, the successor of the stamp above): the phase-state contract
# rewrite of product-owner.md (G-398 doc co-land for AC2/AC5/R-5.3) moved the product-owner
# RATCHET row past its recorded value, so it is re-cut here to its re-measured size. (The same
# capsule's orchestrator.md growth was handled by a TRIM of that playbook - it is a #3415 trim
# TARGET, so its ceiling is unchanged; the six lowered targets are untouched.)
#   product-owner.md       15030 -> 15376  (+346; measured 15376 - phase-state contract rewrite)
# Single-row re-cut (#3591 ST-10, the successor of the stamp above): the AC4 taxonomy rewrite of
# product-owner.md (the ST-10 re-cut of the seven AC4 doc surfaces) moved the product-owner
# RATCHET row past its recorded value, so it is re-cut here to its re-measured size.
#   product-owner.md       15376 -> 16238  (+862; measured 16238 - taxonomy re-cut)
# Single-row re-cut (#3600 ST-6, the successor of the stamp above): the Project-field taxonomy
# section added to product-owner.md (AC5/R-5.1) moved the product-owner RATCHET row past its
# recorded value, so it is re-cut here to its re-measured size.
#   product-owner.md       16238 -> 17119  (+881; measured 17119 - project-field taxonomy)
# Single-row re-cut (#3595 ST-2, the successor of the stamp above): the split-policy re-cut on this
# playbook's step 1b and "The mid-pipeline size split" (the ONE split rule: separate issues only for
# independently shippable value streams; a coherent over-cap feature is ONE issue with sub-tasks on
# one spec branch under a recorded scope override) moved the product-owner RATCHET row past its
# recorded value, so it is re-cut here to its re-measured size.
#   product-owner.md       17119 -> 17702  (+583; measured 17702 - split-policy re-cut)
# Cross-row value REFRESH (#3595 ST-2, the same landing, disclosed): curator.md's RATCHET row had
# already gone STALE before this landing - an earlier maintenance sync (#3535, 1fc3f9b9) shrank the
# playbook and left its row at 23274 (the base tree fails the playbook-trim suite's ratchet check
# with delta=-117 at the tip this landing descends from). The row is refreshed to the size the tree
# actually carries, so the table's own contract - the five ratchets record their measured size,
# delta=0 at this stamp - holds again. No row was added or removed, so the 25 derived controls are
# unchanged.
#   curator.md             23274 -> 23157  (-117; measured 23157 - inherited-row refresh)
# Single-row re-cut (#3596 ST-6, the successor of the stamp above): the batched family-pass dispatch
# guidance added to curator.md (ST-4) moved its RATCHET row past its recorded value, so it is re-cut
# here to its re-measured size. The SAME round's orchestrator.md growth was handled by a TRIM of that
# playbook (it is a #3415 trim TARGET, so its ceiling is unchanged; the six lowered targets are
# untouched).
#   curator.md             23157 -> 24102  (+945; measured 24102 - batched family-pass dispatch guidance)
# Row-kind marker + pointer sentence (#3612 ST-3, the successor of the stamp above): every row gained
# a `Kind` marker (the THIRD key, after Bytes) - six Kind='target', five Kind='ratchet' - read by the
# checker (validation + remedy routing) and by a human choosing the remedy. The software-architect.md
# TRIM TARGET row is UNCHANGED (Bytes stays 40000): the pointer sentence added to that playbook moved
# only its MEASURED size, disclosed below. No row was added or removed, so the eleven rows stand, the
# five ratchets still measure their recorded value (delta=0) here, and the derived control count
# re-cuts 21 -> 25 (four new controls: kind-target-remedy, kind-ratchet-remedy, kind-absent-fail-closed,
# kind-unknown-fail-closed).
#   $MeasuredAt            5dfdfac9 -> 8a2edb24  (this landing's BASE - the last commit whose measured
#                          files were byte-identical to the table that preceded this landing; the
#                          re-cut and the playbook edit are ONE commit, so the stamp names that
#                          immediate predecessor, never itself)
#   software-architect.md  39298 -> 39522  (+224; measured 39522 - the G-675 pointer sentence; TARGET unchanged)
# Re-cut pair (#3541 ST-4, the successor of the stamp above): the spike-profile sections added to
# ui-ux-expert.md and product-owner.md (ST-4) moved both RATCHET rows past their recorded values, so
# both are re-cut here to their re-measured sizes in the SAME landing as the playbook edits. The
# three TARGET rows the same round edited (orchestrator.md, software-architect.md, qa-expert.md)
# were TRIMS inside their ceilings - their ceilings are unchanged.
#   $MeasuredAt            8a2edb24 -> 3f205da0  (the carrying commit's immediate predecessor)
#   ui-ux-expert.md        24149 -> 24706  (+557; measured 24706 - spike record authoring)
#   product-owner.md       17702 -> 18485  (+783; measured 18485 - spike creation + follow-up contract)
# THE STAMP MOVED IN THE SAME COMMIT AS THE PLAYBOOK EDIT (G-675: the check reads the table and the
# tree together). ONE rule governs the `$MeasuredAt` stamp (Spec #3613): the stamp names the last
# commit whose measured files were byte-identical to the table that PRECEDED the landing (the
# carrying commit's immediate predecessor); the carrying commit is its successor; the empty-diff
# receipt holds only when the landing touches no measured file. For an unsplittable same-commit
# co-change the predecessor relation is the receipt, not an empty diff.
# Each row carries a MACHINE-READABLE KIND marker: the `Kind` key, the THIRD key of every row
# (after Name and Bytes), one of { target, ratchet } - so a reader never has to infer the kind
# from this comment. The SIX trimmed rows record Kind='target' (their TARGET is the AC), so a
# regrowth inside the target still reddens nothing below it but any growth past it does; the five
# ratchets record Kind='ratchet' (their measured size), so delta=0 at this stamp and any
# unrecorded edit reddens. The checker prints `KINDS target=6 ratchet=5`, routes the per-violation
# REMEDY line FROM the marker, and is FAIL-CLOSED (exit 2) when a row's Kind is absent, empty or
# outside { target, ratchet }.
# Re-cut: change the rows the landing moved plus the MeasuredAt stamp, in a diff that names each
# delta. The trim commit is the stamp and the re-cut is its successor (the ONE rule above).
# ---------------------------------------------------------------------------
$MeasuredAt = '3f205da0fce1ab22c9ef290f176e7a305a07fe2f'
$Ceilings = @(
  @{ Name = 'auditor.md';            Bytes = 40000; Kind = 'target' },
  @{ Name = 'curator.md';            Bytes = 24102; Kind = 'ratchet' },
  @{ Name = 'developer.md';          Bytes = 30000; Kind = 'target' },
  @{ Name = 'machinist.md';          Bytes = 36387; Kind = 'ratchet' },
  @{ Name = 'orchestrator.md';       Bytes = 40000; Kind = 'target' },
  @{ Name = 'product-owner.md';      Bytes = 18485; Kind = 'ratchet' },
  @{ Name = 'qa-expert.md';          Bytes = 40000; Kind = 'target' },
  @{ Name = 'software-architect.md'; Bytes = 40000; Kind = 'target' },
  @{ Name = 'tester.md';             Bytes = 40000; Kind = 'target' },
  @{ Name = 'toolsmith.md';          Bytes = 16562; Kind = 'ratchet' },
  @{ Name = 'ui-ux-expert.md';       Bytes = 24706; Kind = 'ratchet' }
)
$Excluded = @('references.md')   # the curated STORE: grows each curation pass

# ---------------------------------------------------------------------------
# Comparison core. Returns an object { ExitCode; Lines; Violations; Compared }.
# The report path and every -SelfTest control drive THIS one function, so a
# control reddens the same predicate the real tree is judged by.
# ---------------------------------------------------------------------------
function Get-CeilingResult {
  param(
    [string]$Root,
    [object[]]$Ceilings,
    [string]$MeasuredAt,
    [string[]]$Excluded = @('references.md')
  )
  $lines = New-Object System.Collections.Generic.List[string]
  $lines.Add("ROOT=$Root")

  $playbookDir = Join-Path $Root 'docs/agentic-pipeline/playbooks'
  $problems = New-Object System.Collections.Generic.List[string]

  $entries = @($Ceilings)
  if ($entries.Count -eq 0) {
    $problems.Add("the ceiling table is empty (an empty table is an instrument error, never a finding)")
  }
  if ([string]::IsNullOrWhiteSpace($MeasuredAt)) {
    $problems.Add("the ceiling table is unstamped (empty MeasuredAt; an un-stamped table is not a record)")
  }
  # Row-KIND validation (AC3): the marker is REQUIRED and its vocabulary is closed. A row whose
  # Kind is absent, empty or outside { target, ratchet } cannot be remedy-routed, so the checker is
  # FAIL-CLOSED - never a pass and never the wrong (opposite) remedy. The counts are DERIVED from
  # the rows, never hand-written, and reported on the KINDS line.
  $kindTargets = 0
  $kindRatchets = 0
  foreach ($entry in $entries) {
    $kindStr = if ($null -eq $entry.Kind) { '' } else { [string]$entry.Kind }
    if ($kindStr -eq 'target') { $kindTargets++ }
    elseif ($kindStr -eq 'ratchet') { $kindRatchets++ }
    else { $problems.Add("row $([string]$entry.Name) carries Kind '$kindStr' (allowed: target, ratchet)") }
  }
  if (-not (Test-Path -LiteralPath $playbookDir)) {
    $problems.Add("playbook directory not found: $playbookDir")
  }

  $onDisk = New-Object System.Collections.Generic.List[string]
  if (Test-Path -LiteralPath $playbookDir) {
    foreach ($f in @(Get-ChildItem -LiteralPath $playbookDir -Filter '*.md' -File)) {
      $onDisk.Add($f.Name)
    }
    if ($onDisk.Count -eq 0) {
      $problems.Add("no playbook files found in: $playbookDir")
    }
  }

  # references.md must be present so the exclusion cannot go silently dead.
  foreach ($ex in @($Excluded)) {
    if (-not (Test-Path -LiteralPath (Join-Path $playbookDir $ex))) {
      $problems.Add("excluded file is absent from disk: $ex (the exclusion cannot go silently dead)")
    }
  }

  $recordedNames = @($entries | ForEach-Object { [string]$_.Name })
  $governedOnDisk = @($onDisk | Where-Object { @($Excluded) -notcontains $_ })

  # mismatch direction 1: an on-disk governed playbook with no recorded row.
  foreach ($name in $governedOnDisk) {
    if ($recordedNames -notcontains $name) {
      $problems.Add("on-disk playbook has no recorded ceiling: $name (present on disk, unrecorded)")
    }
  }
  # mismatch direction 2: a recorded row whose playbook is absent from disk.
  foreach ($name in $recordedNames) {
    if (-not (Test-Path -LiteralPath (Join-Path $playbookDir $name))) {
      $problems.Add("recorded playbook is absent from disk: $name (recorded, missing)")
    }
  }

  $compared = 0
  $measuredRows = New-Object System.Collections.Generic.List[string]
  $violationRows = New-Object System.Collections.Generic.List[string]

  if ($problems.Count -eq 0) {
    foreach ($entry in $entries) {
      $name = [string]$entry.Name
      $ceiling = [long]$entry.Bytes
      $path = Join-Path $playbookDir $name
      try {
        $len = [long]([System.IO.FileInfo]$path).Length
      } catch {
        $problems.Add("could not read playbook: $name ($($_.Exception.Message))")
        continue
      }
      $compared++
      $delta = $len - $ceiling
      if ($len -gt $ceiling) {
        $violationRows.Add("VIOLATION $name bytes=$len ceiling=$ceiling delta=+$delta")
        $rowKind = if ($null -eq $entry.Kind) { '' } else { [string]$entry.Kind }
        if ($rowKind -eq 'ratchet') {
          $violationRows.Add("REMEDY $name kind=ratchet re-cut-to=$len :: the row records a measurement; re-cut the ROW to the measured size and move `$MeasuredAt in the same landing")
        } else {
          $violationRows.Add("REMEDY $name kind=target trim-to=$ceiling :: the row is a PIN-ASSERTED literal; raising it is refused - trim the FILE")
        }
      } else {
        $measuredRows.Add("MEASURED $name bytes=$len ceiling=$ceiling delta=$delta")
      }
    }
  }

  # ondisk counts the GOVERNED playbooks present (the *.md files MINUS the named
  # exclusion), so a clean tree reads ondisk == entries. An extra unrecorded *.md
  # raises it above entries (direction 1); a recorded-but-absent playbook leaves it
  # below entries (direction 2). references.md is never counted, and its ABSENCE is a
  # positive-presence fail-closed problem above - the exclusion is not a subtraction.
  $tableLine = "TABLE measuredAt=$MeasuredAt entries=$($entries.Count) ondisk=$($governedOnDisk.Count) compared=$compared excluded=$(@($Excluded) -join ',')"
  $lines.Add($tableLine)
  $lines.Add("KINDS target=$kindTargets ratchet=$kindRatchets")

  if ($problems.Count -gt 0) {
    foreach ($p in $problems) { $lines.Add("PROBLEM: $p") }
    $lines.Add("RESULT: FAIL-CLOSED ($($problems.Count) problem(s))")
    return [pscustomobject]@{ ExitCode = 2; Lines = $lines; Violations = 0; Compared = $compared }
  }

  $lines.Add("MEASURED n=$compared")
  foreach ($row in $measuredRows) { $lines.Add($row) }
  foreach ($row in $violationRows) { $lines.Add($row) }

  if ($violationRows.Count -gt 0) {
    $lines.Add("RESULT: GROWN (violations=$($violationRows.Count))")
    return [pscustomobject]@{ ExitCode = 1; Lines = $lines; Violations = $violationRows.Count; Compared = $compared }
  }
  $lines.Add("RESULT: WITHIN CEILINGS (n=$compared)")
  return [pscustomobject]@{ ExitCode = 0; Lines = $lines; Violations = 0; Compared = $compared }
}

# ---------------------------------------------------------------------------
# Scratch-tree helpers for -SelfTest. Each control works on throwaway copies
# under the temp directory; the shipped tree is only ever READ or COPIED.
# ---------------------------------------------------------------------------
function New-FileOfBytes {
  param([string]$Path, [long]$Length)
  $bytes = New-Object 'byte[]' ([int]$Length)
  [System.IO.File]::WriteAllBytes($Path, $bytes)
}

function New-ScratchTree {
  param([string]$SourcePlaybookDir)
  $root = Join-Path ([System.IO.Path]::GetTempPath()) ("fredo-ceil-" + [Guid]::NewGuid().ToString('N'))
  $dir = Join-Path $root 'docs/agentic-pipeline/playbooks'
  New-Item -ItemType Directory -Path $dir -Force | Out-Null
  foreach ($entry in @($script:Ceilings)) {
    Copy-Item -LiteralPath (Join-Path $SourcePlaybookDir ([string]$entry.Name)) -Destination (Join-Path $dir ([string]$entry.Name)) -Force
  }
  Set-Content -LiteralPath (Join-Path $dir 'references.md') -Value 'stub' -Encoding ASCII
  return $root
}

$realRoot = if ($Root) { (Resolve-Path -LiteralPath $Root).Path } else { Split-Path -Parent (Split-Path -Parent $PSScriptRoot) }

if ($SelfTest) {
  $realPlaybookDir = Join-Path $realRoot 'docs/agentic-pipeline/playbooks'
  $script:fail = 0

  function Report-Control {
    param([int]$K, [string]$Name, [bool]$Pass, [string]$Detail)
    if ($Pass) {
      Write-Output ("CONTROL {0}/25 {1} PASS ({2})" -f $K, $Name, $Detail)
    } else {
      Write-Output ("CONTROL {0}/25 {1} FAIL ({2})" -f $K, $Name, $Detail)
      $script:fail++
    }
  }

  # C1 - pristine scratch tree (copies at their measured size) passes.
  try {
    $tree = New-ScratchTree -SourcePlaybookDir $realPlaybookDir
    try {
      $r = Get-CeilingResult -Root $tree -Ceilings $script:Ceilings -MeasuredAt $script:MeasuredAt -Excluded $script:Excluded
      $text = $r.Lines -join "`n"
      # ondisk=11: the pristine scratch tree holds 11 GOVERNED files (references.md is excluded).
      $ok = ($r.ExitCode -eq 0) -and ($r.Violations -eq 0) -and ($text -match 'TABLE measuredAt=[0-9a-f]{40} entries=11 ondisk=11 compared=11 excluded=references\.md') -and ($text -match 'RESULT: WITHIN CEILINGS')
      Report-Control -K 1 -Name 'pristine-tree' -Pass $ok -Detail ("exit=$($r.ExitCode) violations=$($r.Violations)")
    } finally { Remove-Item -LiteralPath $tree -Recurse -Force -ErrorAction SilentlyContinue }
  } catch { Report-Control -K 1 -Name 'pristine-tree' -Pass $false -Detail ("error: $($_.Exception.Message)") }

  # C2..C12 - one growth control per recorded playbook, DERIVED from the table.
  $k = 2
  foreach ($entry in @($script:Ceilings)) {
    $name = [string]$entry.Name
    $ceiling = [long]$entry.Bytes
    try {
      $tree = New-ScratchTree -SourcePlaybookDir $realPlaybookDir
      try {
        $target = Join-Path (Join-Path $tree 'docs/agentic-pipeline/playbooks') $name
        New-FileOfBytes -Path $target -Length ($ceiling + 1)
        $r = Get-CeilingResult -Root $tree -Ceilings $script:Ceilings -MeasuredAt $script:MeasuredAt -Excluded $script:Excluded
        $text = $r.Lines -join "`n"
        $violLines = @($r.Lines | Where-Object { $_ -match '^VIOLATION ' })
        $expect = "VIOLATION $name bytes=$($ceiling + 1) ceiling=$ceiling delta=+1"
        $ok = ($r.ExitCode -eq 1) -and ($violLines.Count -eq 1) -and ($text -match [regex]::Escape($expect))
        Report-Control -K $k -Name ("grow-" + $name) -Pass $ok -Detail ("exit=$($r.ExitCode) viol=$($violLines.Count)")
      } finally { Remove-Item -LiteralPath $tree -Recurse -Force -ErrorAction SilentlyContinue }
    } catch { Report-Control -K $k -Name ("grow-" + $name) -Pass $false -Detail ("error: $($_.Exception.Message)") }
    $k++
  }

  # C13 - a scratch file at EXACTLY its ceiling passes (the bound is "past", not "at").
  try {
    $tree = New-ScratchTree -SourcePlaybookDir $realPlaybookDir
    try {
      $first = @($script:Ceilings)[0]
      $target = Join-Path (Join-Path $tree 'docs/agentic-pipeline/playbooks') ([string]$first.Name)
      New-FileOfBytes -Path $target -Length ([long]$first.Bytes)
      $r = Get-CeilingResult -Root $tree -Ceilings $script:Ceilings -MeasuredAt $script:MeasuredAt -Excluded $script:Excluded
      $ok = ($r.ExitCode -eq 0) -and ($r.Violations -eq 0)
      Report-Control -K 13 -Name 'exact-ceiling' -Pass $ok -Detail ("exit=$($r.ExitCode) violations=$($r.Violations)")
    } finally { Remove-Item -LiteralPath $tree -Recurse -Force -ErrorAction SilentlyContinue }
  } catch { Report-Control -K 13 -Name 'exact-ceiling' -Pass $false -Detail ("error: $($_.Exception.Message)") }

  # C14 - a scratch file 1 KB BELOW its ceiling passes (the trim arm; #3406's trims survive).
  try {
    $tree = New-ScratchTree -SourcePlaybookDir $realPlaybookDir
    try {
      $first = @($script:Ceilings)[0]
      $target = Join-Path (Join-Path $tree 'docs/agentic-pipeline/playbooks') ([string]$first.Name)
      New-FileOfBytes -Path $target -Length ([long]$first.Bytes - 1024)
      $r = Get-CeilingResult -Root $tree -Ceilings $script:Ceilings -MeasuredAt $script:MeasuredAt -Excluded $script:Excluded
      $ok = ($r.ExitCode -eq 0) -and ($r.Violations -eq 0)
      Report-Control -K 14 -Name 'under-ceiling' -Pass $ok -Detail ("exit=$($r.ExitCode) violations=$($r.Violations)")
    } finally { Remove-Item -LiteralPath $tree -Recurse -Force -ErrorAction SilentlyContinue }
  } catch { Report-Control -K 14 -Name 'under-ceiling' -Pass $false -Detail ("error: $($_.Exception.Message)") }

  # C15 - an extra *.md on disk with no row -> exit 2, naming it (closed class direction 1).
  try {
    $tree = New-ScratchTree -SourcePlaybookDir $realPlaybookDir
    try {
      $dir = Join-Path $tree 'docs/agentic-pipeline/playbooks'
      Set-Content -LiteralPath (Join-Path $dir 'zz-unrecorded-playbook.md') -Value 'x' -Encoding ASCII
      $r = Get-CeilingResult -Root $tree -Ceilings $script:Ceilings -MeasuredAt $script:MeasuredAt -Excluded $script:Excluded
      $text = $r.Lines -join "`n"
      # ondisk=12 vs entries=11: the extra unrecorded *.md raises the governed on-disk count.
      $ok = ($r.ExitCode -eq 2) -and ($text -match 'zz-unrecorded-playbook\.md') -and ($text -match 'entries=11 ondisk=12') -and ($text -match 'RESULT: FAIL-CLOSED')
      Report-Control -K 15 -Name 'extra-file' -Pass $ok -Detail ("exit=$($r.ExitCode)")
    } finally { Remove-Item -LiteralPath $tree -Recurse -Force -ErrorAction SilentlyContinue }
  } catch { Report-Control -K 15 -Name 'extra-file' -Pass $false -Detail ("error: $($_.Exception.Message)") }

  # C16 - a recorded playbook removed -> exit 2, naming it (closed class direction 2).
  try {
    $tree = New-ScratchTree -SourcePlaybookDir $realPlaybookDir
    try {
      $first = @($script:Ceilings)[0]
      $removed = [string]$first.Name
      $dir = Join-Path $tree 'docs/agentic-pipeline/playbooks'
      Remove-Item -LiteralPath (Join-Path $dir $removed) -Force
      $r = Get-CeilingResult -Root $tree -Ceilings $script:Ceilings -MeasuredAt $script:MeasuredAt -Excluded $script:Excluded
      $text = $r.Lines -join "`n"
      # ondisk=10 vs entries=11: the removed recorded playbook leaves ondisk below entries.
      $ok = ($r.ExitCode -eq 2) -and ($text -match [regex]::Escape($removed)) -and ($text -match 'entries=11 ondisk=10') -and ($text -match 'RESULT: FAIL-CLOSED')
      Report-Control -K 16 -Name 'removed-member' -Pass $ok -Detail ("exit=$($r.ExitCode)")
    } finally { Remove-Item -LiteralPath $tree -Recurse -Force -ErrorAction SilentlyContinue }
  } catch { Report-Control -K 16 -Name 'removed-member' -Pass $false -Detail ("error: $($_.Exception.Message)") }

  # C17 - an empty table -> exit 2 (instrument error, never a finding).
  try {
    $tree = New-ScratchTree -SourcePlaybookDir $realPlaybookDir
    try {
      $r = Get-CeilingResult -Root $tree -Ceilings @() -MeasuredAt $script:MeasuredAt -Excluded $script:Excluded
      $ok = ($r.ExitCode -eq 2)
      Report-Control -K 17 -Name 'empty-table' -Pass $ok -Detail ("exit=$($r.ExitCode)")
    } finally { Remove-Item -LiteralPath $tree -Recurse -Force -ErrorAction SilentlyContinue }
  } catch { Report-Control -K 17 -Name 'empty-table' -Pass $false -Detail ("error: $($_.Exception.Message)") }

  # C18 - an empty MeasuredAt -> exit 2 (an un-stamped table is not a record).
  try {
    $tree = New-ScratchTree -SourcePlaybookDir $realPlaybookDir
    try {
      $r = Get-CeilingResult -Root $tree -Ceilings $script:Ceilings -MeasuredAt '' -Excluded $script:Excluded
      $ok = ($r.ExitCode -eq 2)
      Report-Control -K 18 -Name 'empty-stamp' -Pass $ok -Detail ("exit=$($r.ExitCode)")
    } finally { Remove-Item -LiteralPath $tree -Recurse -Force -ErrorAction SilentlyContinue }
  } catch { Report-Control -K 18 -Name 'empty-stamp' -Pass $false -Detail ("error: $($_.Exception.Message)") }

  # C19 - references.md absent -> exit 2 (the exclusion cannot go silently dead).
  try {
    $tree = New-ScratchTree -SourcePlaybookDir $realPlaybookDir
    try {
      $dir = Join-Path $tree 'docs/agentic-pipeline/playbooks'
      Remove-Item -LiteralPath (Join-Path $dir 'references.md') -Force
      $r = Get-CeilingResult -Root $tree -Ceilings $script:Ceilings -MeasuredAt $script:MeasuredAt -Excluded $script:Excluded
      $text = $r.Lines -join "`n"
      # references.md is EXCLUDED (never counted), so governed ondisk stays 11; its absence is still fail-closed.
      $ok = ($r.ExitCode -eq 2) -and ($text -match 'references\.md') -and ($text -match 'entries=11 ondisk=11') -and ($text -match 'RESULT: FAIL-CLOSED')
      Report-Control -K 19 -Name 'exclusion-absent' -Pass $ok -Detail ("exit=$($r.ExitCode)")
    } finally { Remove-Item -LiteralPath $tree -Recurse -Force -ErrorAction SilentlyContinue }
  } catch { Report-Control -K 19 -Name 'exclusion-absent' -Pass $false -Detail ("error: $($_.Exception.Message)") }

  # C20 - REAL entry path: the shipped checker against a grown tree -> exit 1.
  try {
    $tree = New-ScratchTree -SourcePlaybookDir $realPlaybookDir
    try {
      $first = @($script:Ceilings)[0]
      $target = Join-Path (Join-Path $tree 'docs/agentic-pipeline/playbooks') ([string]$first.Name)
      New-FileOfBytes -Path $target -Length ([long]$first.Bytes + 1)
      $child = & powershell -NoProfile -File $PSCommandPath -Root $tree 2>&1
      $code = $LASTEXITCODE
      $childStr = if ($child -is [array]) { $child -join "`n" } else { "$child" }
      $ok = ($code -eq 1) -and ($childStr -match 'RESULT: GROWN')
      Report-Control -K 20 -Name 'real-entry-grown' -Pass $ok -Detail ("exit=$code")
    } finally { Remove-Item -LiteralPath $tree -Recurse -Force -ErrorAction SilentlyContinue }
  } catch { Report-Control -K 20 -Name 'real-entry-grown' -Pass $false -Detail ("error: $($_.Exception.Message)") }

  # C21 - REAL entry path: a scratch COPY with one row removed, run on the real tree -> exit 2.
  $copy = Join-Path ([System.IO.Path]::GetTempPath()) ("fredo-ceil-check-" + [Guid]::NewGuid().ToString('N') + ".ps1")
  try {
    Copy-Item -LiteralPath $PSCommandPath -Destination $copy -Force
    $content = [System.IO.File]::ReadAllText($copy)
    $first = @($script:Ceilings)[0]
    $removed = [string]$first.Name
    $srcLines = $content -split "`r?`n"
    $kept = @($srcLines | Where-Object { $_ -notmatch ("Name\s*=\s*'" + [regex]::Escape($removed) + "'") })
    [System.IO.File]::WriteAllText($copy, ($kept -join "`r`n"))
    $child = & powershell -NoProfile -File $copy -Root $realRoot 2>&1
    $code = $LASTEXITCODE
    $childStr = if ($child -is [array]) { $child -join "`n" } else { "$child" }
    $ok = ($code -eq 2) -and ($childStr -match [regex]::Escape($removed)) -and ($childStr -match 'FAIL-CLOSED')
    Report-Control -K 21 -Name 'row-removed' -Pass $ok -Detail ("exit=$code")
  } catch {
    Report-Control -K 21 -Name 'row-removed' -Pass $false -Detail ("error: $($_.Exception.Message)")
  } finally {
    Remove-Item -LiteralPath $copy -Force -ErrorAction SilentlyContinue
  }

  # C22 - a grown TARGET row routes the TRIM remedy (AC3: the remedy is chosen FROM the marker).
  try {
    $tree = New-ScratchTree -SourcePlaybookDir $realPlaybookDir
    try {
      $targetRow = @($script:Ceilings | Where-Object { $_.Kind -eq 'target' })[0]
      $name = [string]$targetRow.Name
      $ceiling = [long]$targetRow.Bytes
      $target = Join-Path (Join-Path $tree 'docs/agentic-pipeline/playbooks') $name
      New-FileOfBytes -Path $target -Length ($ceiling + 1)
      $r = Get-CeilingResult -Root $tree -Ceilings $script:Ceilings -MeasuredAt $script:MeasuredAt -Excluded $script:Excluded
      $text = $r.Lines -join "`n"
      $expect = "REMEDY $name kind=target trim-to=$ceiling :: the row is a PIN-ASSERTED literal; raising it is refused - trim the FILE"
      $ok = ($r.ExitCode -eq 1) -and ($text -match [regex]::Escape($expect))
      Report-Control -K 22 -Name 'kind-target-remedy' -Pass $ok -Detail ("exit=$($r.ExitCode)")
    } finally { Remove-Item -LiteralPath $tree -Recurse -Force -ErrorAction SilentlyContinue }
  } catch { Report-Control -K 22 -Name 'kind-target-remedy' -Pass $false -Detail ("error: $($_.Exception.Message)") }

  # C23 - a grown RATCHET row routes the RE-CUT remedy (the marker picks the remedy, not the prose).
  try {
    $tree = New-ScratchTree -SourcePlaybookDir $realPlaybookDir
    try {
      $ratchetRow = @($script:Ceilings | Where-Object { $_.Kind -eq 'ratchet' })[0]
      $name = [string]$ratchetRow.Name
      $ceiling = [long]$ratchetRow.Bytes
      $target = Join-Path (Join-Path $tree 'docs/agentic-pipeline/playbooks') $name
      New-FileOfBytes -Path $target -Length ($ceiling + 1)
      $r = Get-CeilingResult -Root $tree -Ceilings $script:Ceilings -MeasuredAt $script:MeasuredAt -Excluded $script:Excluded
      $text = $r.Lines -join "`n"
      $expect = "REMEDY $name kind=ratchet re-cut-to=$($ceiling + 1) :: the row records a measurement; re-cut the ROW to the measured size and move `$MeasuredAt in the same landing"
      $ok = ($r.ExitCode -eq 1) -and ($text -match [regex]::Escape($expect))
      Report-Control -K 23 -Name 'kind-ratchet-remedy' -Pass $ok -Detail ("exit=$($r.ExitCode)")
    } finally { Remove-Item -LiteralPath $tree -Recurse -Force -ErrorAction SilentlyContinue }
  } catch { Report-Control -K 23 -Name 'kind-ratchet-remedy' -Pass $false -Detail ("error: $($_.Exception.Message)") }

  # C24 - a row with NO Kind key -> exit 2 naming it (the marker is REQUIRED; absent is not a default).
  try {
    $tree = New-ScratchTree -SourcePlaybookDir $realPlaybookDir
    try {
      $first = [string]@($script:Ceilings)[0].Name
      $rows = @()
      $i = 0
      foreach ($e in @($script:Ceilings)) {
        if ($i -eq 0) { $rows += @{ Name = [string]$e.Name; Bytes = [long]$e.Bytes } }
        else { $rows += @{ Name = [string]$e.Name; Bytes = [long]$e.Bytes; Kind = [string]$e.Kind } }
        $i++
      }
      $r = Get-CeilingResult -Root $tree -Ceilings $rows -MeasuredAt $script:MeasuredAt -Excluded $script:Excluded
      $text = $r.Lines -join "`n"
      $expect = "PROBLEM: row $first carries Kind '' (allowed: target, ratchet)"
      $ok = ($r.ExitCode -eq 2) -and ($text -match [regex]::Escape($expect))
      Report-Control -K 24 -Name 'kind-absent-fail-closed' -Pass $ok -Detail ("exit=$($r.ExitCode)")
    } finally { Remove-Item -LiteralPath $tree -Recurse -Force -ErrorAction SilentlyContinue }
  } catch { Report-Control -K 24 -Name 'kind-absent-fail-closed' -Pass $false -Detail ("error: $($_.Exception.Message)") }

  # C25 - a row with Kind outside { target, ratchet } -> exit 2 naming it (the vocabulary is closed).
  try {
    $tree = New-ScratchTree -SourcePlaybookDir $realPlaybookDir
    try {
      $first = [string]@($script:Ceilings)[0].Name
      $rows = @()
      $i = 0
      foreach ($e in @($script:Ceilings)) {
        $k = if ($i -eq 0) { 'bogus' } else { [string]$e.Kind }
        $rows += @{ Name = [string]$e.Name; Bytes = [long]$e.Bytes; Kind = $k }
        $i++
      }
      $r = Get-CeilingResult -Root $tree -Ceilings $rows -MeasuredAt $script:MeasuredAt -Excluded $script:Excluded
      $text = $r.Lines -join "`n"
      $expect = "PROBLEM: row $first carries Kind 'bogus' (allowed: target, ratchet)"
      $ok = ($r.ExitCode -eq 2) -and ($text -match [regex]::Escape($expect))
      Report-Control -K 25 -Name 'kind-unknown-fail-closed' -Pass $ok -Detail ("exit=$($r.ExitCode)")
    } finally { Remove-Item -LiteralPath $tree -Recurse -Force -ErrorAction SilentlyContinue }
  } catch { Report-Control -K 25 -Name 'kind-unknown-fail-closed' -Pass $false -Detail ("error: $($_.Exception.Message)") }

  if ($script:fail -gt 0) {
    Write-Output "RESULT: FAILED ($($script:fail) control(s) did not pass)"
    exit 1
  }
  Write-Output "RESULT: CLEAN (25 controls)"
  exit 0
}

$result = Get-CeilingResult -Root $realRoot -Ceilings $Ceilings -MeasuredAt $MeasuredAt -Excluded $Excluded
foreach ($line in $result.Lines) { Write-Output $line }
exit $result.ExitCode
