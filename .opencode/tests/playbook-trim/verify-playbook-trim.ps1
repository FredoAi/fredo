<#
.SYNOPSIS
  playbook-trim suite runner (Spec #3415, verification policy: static).

  Drives the FIVE durable readings the #3415 QA Plan needs from ONE granted entry
  point, so the tester never has to hold a grant for .opencode/scripts/*:

    C1  the ceiling checker is green on the judged tree
    C2  the three trimmed playbooks are at or below 40,000 bytes AND their recorded
        rows read the 40,000 literal (the AC, not a derived number)
    C3  the five ratchet rows record their MEASURED size (delta = 0, no-growth)
    C4  the parent's three trim-target rows (#3406) are unchanged and still met
    C5  $MeasuredAt is a full 40-hex sha and is NOT the pre-#3415 stamp
        (the empty-diff receipt itself is row Q1.5: this runner cannot execute git,
        so it prints the exact command instead of faking the reading)
    C6  the 160-character duplication predicate in DELTA mode reads new=0, exit 0
    C7  a planted NEW region in a scratch copy reddens it and NAMES the second file
    C8  a baseline-RETAINED region does NOT redden it (retention is not a failure)
    C9  the eleven ## References route bullets name references-query on their LAST
        line and are <= 130 chars, with the retired bare bullet caught as a control
    C10 references.md carries EXACTLY ONE dated note stating both historical store
        addresses, placed where no ### G- record body can swallow it
    C11 the address predicate DISCRIMINATES: it sees a planted token for BOTH cited
        addresses and prints the two address readings, which F-9 GRADES - the
        "historical" claim is REQ-2d's IN-TREE TOKEN PREDICATE (the rule MOVED, it was
        not deleted), not a cross-commit read. A token that re-collides onto one of the
        ordinals means re-cut the row, not FAIL a correct landing.

  Every check prints its own reading. A check that cannot run PRINTS the reason and
  exits 2 (fail-closed): an abandoned scan must never read as a clean bill.

  NOTHING IS WRITTEN under docs/, research/ or .opencode/scripts/. The only scratch
  this script creates lives under $env:TEMP and is removed in a finally block.

.PARAMETER Root
  The checkout to judge. Default: the checkout CONTAINING this script (three levels
  above $PSScriptRoot), so it judges the same tree in the repo root and in a
  .worktrees/<N> checkout.

.PARAMETER Baseline
  The committed duplication baseline. Default:
  <Root>/research/spikes/3406-playbook-trim/baseline.txt

.EXAMPLE
  powershell -File .opencode/tests/playbook-trim/verify-playbook-trim.ps1
  (run from the repo root; this is the form the tester's allowlist covers -
   `powershell -File .opencode/tests/*`. The -NoProfile form is NOT granted.)

.EXITCODES
  0 = every check passed
  1 = at least one check failed (the FAILED line names it)
  2 = fail-closed: a required input is missing or unreadable (the runner could not judge)
#>
[CmdletBinding()]
param(
  [string]$Root = "",
  [string]$Baseline = ""
)
$ErrorActionPreference = 'Stop'

# ---------------------------------------------------------------------------
# Check accounting. Every control goes through Report so a dropped control is a
# non-zero exit, never a smaller number nobody compares.
# ---------------------------------------------------------------------------
$script:checks = 0
$script:fails = 0
$script:total = 11

function Report {
  param([int]$K, [string]$Name, [bool]$Pass, [string]$Detail)
  if ($Pass) {
    Write-Output ("CHECK {0}/{1} {2} PASS ({3})" -f $K, $script:total, $Name, $Detail)
  } else {
    Write-Output ("CHECK {0}/{1} {2} FAIL ({3})" -f $K, $script:total, $Name, $Detail)
    $script:fails++
  }
  $script:checks++
}

function Fail {
  param([string]$Reason)
  Write-Output "RESULT: FAIL-CLOSED ($Reason)"
  exit 2
}

# ---------------------------------------------------------------------------
# Resolve the tree under judgement and the committed instruments.
# ---------------------------------------------------------------------------
if ([string]::IsNullOrWhiteSpace($Root)) {
  $Root = Split-Path -Parent (Split-Path -Parent (Split-Path -Parent $PSScriptRoot))
}
if (-not (Test-Path -LiteralPath $Root)) { Fail "root not found: $Root" }
$Root = (Resolve-Path -LiteralPath $Root).Path

$Playbooks = Join-Path $Root 'docs/agentic-pipeline/playbooks'
$RefDir    = Join-Path $Root 'docs/agentic-pipeline/reference'
$Store     = Join-Path $Playbooks 'references.md'
$Ceil      = Join-Path $Root '.opencode/scripts/check-playbook-ceilings.ps1'
$Dup       = Join-Path $Root '.opencode/scripts/check-playbook-duplication.ps1'
if ([string]::IsNullOrWhiteSpace($Baseline)) {
  $Baseline = Join-Path $Root 'research/spikes/3406-playbook-trim/baseline.txt'
}

Write-Output "ROOT=$Root"
foreach ($p in @($Playbooks, $RefDir, $Store, $Ceil, $Dup, $Baseline)) {
  if (-not (Test-Path -LiteralPath $p)) { Fail "required input missing: $p" }
}
$Baseline = (Resolve-Path -LiteralPath $Baseline).Path
Write-Output "BASELINE=$Baseline"

# The three playbooks THIS spec trims, and the five ratchet rows the plan records
# at their measured size. Both lists are read off the recorded ceiling table the
# plan lands (base: the #3415 landing); they are names, never derived numbers.
$Trimmed   = @('orchestrator.md', 'tester.md', 'qa-expert.md')
$Ratchet   = @('curator.md', 'machinist.md', 'product-owner.md', 'toolsmith.md', 'ui-ux-expert.md')
$ParentTargets = @(
  @{ Name = 'software-architect.md'; Target = 40000 },
  @{ Name = 'developer.md';          Target = 30000 },
  @{ Name = 'auditor.md';            Target = 40000 }
)
$Pre3415Stamp = '4004fd1e2e938a39da12304bbb0457254cb5a109'

# The eleven governed playbooks (references.md is the store, excluded by name).
$Governed = @(Get-ChildItem -LiteralPath $Playbooks -Filter '*.md' -File |
  Where-Object { $_.Name -ne 'references.md' } | Sort-Object -Property Name)

function Invoke-Checked {
  param([string]$Script, [string[]]$Extra = @())
  $argList = @('-NoProfile', '-File', $Script) + $Extra
  $out = & powershell @argList 2>&1
  $code = $LASTEXITCODE
  $str = if ($out -is [array]) { $out -join "`n" } else { "$out" }
  return [pscustomobject]@{ Code = $code; Text = $str }
}

# ---------------------------------------------------------------------------
# C1 - the ceiling checker is green on the judged tree.
# ---------------------------------------------------------------------------
$ceilRun = Invoke-Checked -Script $Ceil -Extra @('-Root', $Root)
$tableOk = ($ceilRun.Text -match 'TABLE measuredAt=[0-9a-f]{40} entries=11 ondisk=11 compared=11')
$greenOk = ($ceilRun.Code -eq 0) -and ($ceilRun.Text -match 'RESULT: WITHIN CEILINGS')
Report -K 1 -Name 'ceiling-checker-green' -Pass ($tableOk -and $greenOk) `
  -Detail ("exit=$($ceilRun.Code) closed-world=$tableOk")

# ---------------------------------------------------------------------------
# Parse the checker's own MEASURED rows once - C2/C3/C4 all read this one reading.
# ---------------------------------------------------------------------------
$measured = @{}
foreach ($m in [regex]::Matches($ceilRun.Text, '(?m)^MEASURED ([a-z0-9-]+\.md) bytes=(\d+) ceiling=(\d+) delta=(-?\d+)\s*$')) {
  $measured[$m.Groups[1].Value] = @{
    Bytes   = [long]$m.Groups[2].Value
    Ceiling = [long]$m.Groups[3].Value
    Delta   = [long]$m.Groups[4].Value
  }
}

# C2 - three trimmed playbooks: measured <= 40000 AND the recorded row IS 40000.
$c2 = @()
foreach ($n in $Trimmed) {
  if (-not $measured.ContainsKey($n)) { $c2 += "${n}: no MEASURED row"; continue }
  $r = $measured[$n]
  if ($r.Ceiling -ne 40000) { $c2 += "${n}: recorded ceiling $($r.Ceiling), expected the 40000 literal" }
  if ($r.Bytes -gt 40000) { $c2 += "${n}: measured $($r.Bytes) is over 40000" }
}
$c2Detail = if ($c2.Count -eq 0) {
  ($Trimmed | ForEach-Object { "$_=$($measured[$_].Bytes)/$($measured[$_].Ceiling)" }) -join ' '
} else { $c2 -join '; ' }
Report -K 2 -Name 'three-trims-at-ceiling' -Pass ($c2.Count -eq 0) -Detail $c2Detail

# C3 - the five ratchet rows record their MEASURED size (delta = 0).
$c3 = @()
foreach ($n in $Ratchet) {
  if (-not $measured.ContainsKey($n)) { $c3 += "${n}: no MEASURED row"; continue }
  if ($measured[$n].Delta -ne 0) { $c3 += "${n}: delta=$($measured[$n].Delta), expected 0 (no-growth ratchet)" }
}
$c3Detail = if ($c3.Count -eq 0) { "5 ratchets at delta=0" } else { $c3 -join '; ' }
Report -K 3 -Name 'ratchets-at-measured-size' -Pass ($c3.Count -eq 0) -Detail $c3Detail

# C4 - the parent's three trim targets are unchanged and still met.
$c4 = @()
foreach ($e in $ParentTargets) {
  if (-not $measured.ContainsKey($e.Name)) { $c4 += "$($e.Name): no MEASURED row"; continue }
  if ($measured[$e.Name].Ceiling -ne $e.Target) { $c4 += "$($e.Name): recorded $($measured[$e.Name].Ceiling), expected the #3406 target $($e.Target)" }
  if ($measured[$e.Name].Bytes -gt $e.Target) { $c4 += "$($e.Name): measured $($measured[$e.Name].Bytes) over its target $($e.Target)" }
}
$c4Detail = if ($c4.Count -eq 0) { "3 parent targets unchanged and met" } else { $c4 -join '; ' }
Report -K 4 -Name 'parent-targets-kept' -Pass ($c4.Count -eq 0) -Detail $c4Detail

# ---------------------------------------------------------------------------
# C5 - the stamp. This runner cannot execute git (the tester's git diff is a ROW),
# so it asserts the FORM here and prints the receipt command for Q1.5.
# ---------------------------------------------------------------------------
$ceilSrc = [System.IO.File]::ReadAllText($Ceil)
$stampMatches = [regex]::Matches($ceilSrc, '\$MeasuredAt\s*=\s*''([0-9a-fA-F]*)''')
$stamp = ''
if ($stampMatches.Count -eq 1) { $stamp = $stampMatches[0].Groups[1].Value }
$stampHex = ($stamp -match '^[0-9a-f]{40}$')
$stampMoved = ($stamp -ne $Pre3415Stamp)
Report -K 5 -Name 'stamp-form-and-moved' -Pass ($stampMatches.Count -eq 1 -and $stampHex -and $stampMoved) `
  -Detail ("declarations=$($stampMatches.Count) stamp=$stamp fortyHex=$stampHex moved=$stampMoved")
if ($stampHex) {
  Write-Output ("RECEIPT Q1.5a (tester holds 'git diff*'): git diff --stat {0} HEAD -- docs/agentic-pipeline/playbooks" -f $stamp)
  Write-Output ("RECEIPT Q1.5b (command control, must be NON-empty): git diff --stat {0} HEAD -- .opencode/scripts/check-playbook-ceilings.ps1" -f $stamp)
  Write-Output ("RECEIPT Q1.5c (stamp predates the re-cut): git show {0}:.opencode/scripts/check-playbook-ceilings.ps1" -f $stamp)
}

# ---------------------------------------------------------------------------
# C6 - DELTA mode on the judged tree: new=0, exit 0.
# ---------------------------------------------------------------------------
$dupReal = Invoke-Checked -Script $Dup -Extra @('-Root', $Root, '-Baseline', $Baseline)
$realNewZero = ($dupReal.Text -match '(?m)^hits=\d+ new=0\s*$')
$realClean = ($dupReal.Text -match '(?m)^RESULT: CLEAN \(files=\d+ windows=\d+ new=0\)\s*$')
$realNoNewRegion = ($dupReal.Text -notmatch '(?m)^NEWREGION ')
$realPop = ($dupReal.Text -match '(?m)^POPULATION files=\d+ chars=\d+ windows=\d+ excluded=references\.md\s*$')
Report -K 6 -Name 'duplication-delta-new-zero' `
  -Pass ($dupReal.Code -eq 0 -and $realNewZero -and $realClean -and $realNoNewRegion -and $realPop) `
  -Detail ("exit=$($dupReal.Code) new=0=$realNewZero clean=$realClean noNewRegion=$realNoNewRegion population=$realPop")

# ---------------------------------------------------------------------------
# A scratch universe for C7/C8: two governed playbooks + the store + one reference
# file, each carrying DIFFERENT text, so the only possible region is the plant.
# ---------------------------------------------------------------------------
function New-DupScratch {
  $root = Join-Path $env:TEMP ("fredo-trim-dup-" + [Guid]::NewGuid().ToString('N'))
  $pd = Join-Path $root 'docs/agentic-pipeline/playbooks'
  $rd = Join-Path $root 'docs/agentic-pipeline/reference'
  New-Item -ItemType Directory -Path $pd -Force | Out-Null
  New-Item -ItemType Directory -Path $rd -Force | Out-Null
  Set-Content -LiteralPath (Join-Path $pd 'references.md') `
    -Value ((('store record unit ') * 20) -join '') -Encoding ASCII
  Set-Content -LiteralPath (Join-Path $pd 'qa-expert.md') `
    -Value ((('qaexpert body unit ') * 20) -join '') -Encoding ASCII
  Set-Content -LiteralPath (Join-Path $pd 'tester.md') `
    -Value ((('tester body unit ') * 20) -join '') -Encoding ASCII
  Set-Content -LiteralPath (Join-Path $rd 'qa-expert-guidance.md') `
    -Value ((('guidance body unit ') * 20) -join '') -Encoding ASCII
  return $root
}

# ---------------------------------------------------------------------------
# C7 - a planted NEW region reddens the predicate and NAMES the second file.
# ---------------------------------------------------------------------------
$c7Scratch = ''
try {
  $c7Scratch = New-DupScratch
  $pd = Join-Path $c7Scratch 'docs/agentic-pipeline/playbooks'
  $rd = Join-Path $c7Scratch 'docs/agentic-pipeline/reference'
  # An APERIODIC 200-character block: a repeated unit would alias with itself and
  # produce many windows, so the counter-derived stream keeps the region count at 1.
  $tokens = @()
  for ($i = 1; $i -le 60; $i++) { $tokens += ('w' + (($i * 37) % 997)) }
  $block = ($tokens -join ' ')
  if ($block.Length -gt 200) { $block = $block.Substring(0, 200) }
  [System.IO.File]::AppendAllText((Join-Path $pd 'qa-expert.md'), "`n" + $block + "`n")
  [System.IO.File]::AppendAllText((Join-Path $rd 'qa-expert-guidance.md'), "`n" + $block + "`n")
  $c7Run = Invoke-Checked -Script $Dup -Extra @('-Root', $c7Scratch, '-Baseline', $Baseline)
  $c7New = ($c7Run.Text -match '(?m)^hits=1 new=1\s*$')
  $c7NamesA = ($c7Run.Text -match 'NEWREGION [^\n]*playbooks/qa-expert\.md:\d+')
  $c7NamesB = ($c7Run.Text -match 'NEWREGION [^\n]*reference/qa-expert-guidance\.md:\d+')
  Report -K 7 -Name 'planted-new-region-reddens' `
    -Pass ($c7Run.Code -eq 1 -and $c7New -and $c7NamesA -and $c7NamesB) `
    -Detail ("exit=$($c7Run.Code) new=1=$c7New namesPlaybook=$c7NamesA namesReference=$c7NamesB")
} catch {
  Report -K 7 -Name 'planted-new-region-reddens' -Pass $false -Detail ("error: $($_.Exception.Message)")
} finally {
  if ($c7Scratch -ne '' -and (Test-Path -LiteralPath $c7Scratch)) {
    Remove-Item -LiteralPath $c7Scratch -Recurse -Force -ErrorAction SilentlyContinue
  }
}

# ---------------------------------------------------------------------------
# C8 - a baseline-RETAINED region does NOT redden (retention is not a failure).
# The window is taken from the committed baseline itself, so the control cannot be
# satisfied by a region the baseline does not carry.
# ---------------------------------------------------------------------------
$c8Scratch = ''
try {
  $c8Scratch = New-DupScratch
  $pd = Join-Path $c8Scratch 'docs/agentic-pipeline/playbooks'
  $window = ''
  foreach ($line in @(Get-Content -LiteralPath $Baseline -TotalCount 40)) {
    $parts = $line -split "`t"
    if ($parts.Count -lt 3) { continue }
    $candidate = $parts[2].Trim()
    if ($candidate.Length -ge 160) { $window = $candidate; break }
  }
  if ($window -eq '') { throw 'no usable 160-character window in the first 40 baseline lines' }
  [System.IO.File]::AppendAllText((Join-Path $pd 'qa-expert.md'), "`n" + $window + "`n")
  [System.IO.File]::AppendAllText((Join-Path $pd 'tester.md'), "`n" + $window + "`n")
  $c8Run = Invoke-Checked -Script $Dup -Extra @('-Root', $c8Scratch, '-Baseline', $Baseline)
  $c8Retained = ($c8Run.Text -match '(?m)^hits=1 new=0\s*$')
  Report -K 8 -Name 'retained-region-does-not-redden' `
    -Pass ($c8Run.Code -eq 0 -and $c8Retained) `
    -Detail ("exit=$($c8Run.Code) hits=1 new=0=$c8Retained windowChars=$($window.Length)")
} catch {
  Report -K 8 -Name 'retained-region-does-not-redden' -Pass $false -Detail ("error: $($_.Exception.Message)")
} finally {
  if ($c8Scratch -ne '' -and (Test-Path -LiteralPath $c8Scratch)) {
    Remove-Item -LiteralPath $c8Scratch -Recurse -Force -ErrorAction SilentlyContinue
  }
}

# ---------------------------------------------------------------------------
# C9 - the eleven ## References route bullets, and the retired form as a control.
# ---------------------------------------------------------------------------
function Get-RouteDefects {
  param([string]$Label, [string[]]$Lines)
  $defects = @()
  $at = -1
  for ($i = 0; $i -lt $Lines.Length; $i++) {
    if ($Lines[$i] -match '^## References') { $at = $i; break }
  }
  if ($at -lt 0) { return @("${Label}: no ## References section") }
  $last = ''
  for ($i = $at + 1; $i -lt $Lines.Length; $i++) {
    if ($Lines[$i] -match '^## ') { break }
    if ($Lines[$i].Trim() -ne '') { $last = $Lines[$i].Trim() }
  }
  if ($last -eq '') { $defects += "${Label}: the ## References section carries no bullet" }
  if ($last -notmatch 'references-query') { $defects += "${Label}: the LAST line names no references-query route ('$last')" }
  if ($last -notmatch 'references\.md') { $defects += "${Label}: the LAST line is not the store bullet ('$last')" }
  if ($last.Length -gt 130) { $defects += "${Label}: the LAST line is $($last.Length) chars, over the 130 bound" }
  return $defects
}

$c9 = @()
$c9Lengths = @()
$c9Count = 0
foreach ($f in $Governed) {
  $lines = [System.IO.File]::ReadAllLines($f.FullName)
  $c9Count++
  foreach ($d in @(Get-RouteDefects -Label $f.Name -Lines $lines)) { $c9 += $d }
  $at = -1
  for ($i = 0; $i -lt $lines.Length; $i++) { if ($lines[$i] -match '^## References') { $at = $i; break } }
  if ($at -ge 0) {
    $last = ''
    for ($i = $at + 1; $i -lt $lines.Length; $i++) {
      if ($lines[$i] -match '^## ') { break }
      if ($lines[$i].Trim() -ne '') { $last = $lines[$i].Trim() }
    }
    $c9Lengths += "$($f.Name)=$($last.Length)"
  }
}
if ($c9Count -ne 11) { $c9 += "the governed set is $c9Count playbooks, expected 11" }
# CONTROL: the retired bare bullet must redden the SAME predicate (in memory only).
$retired = @('## References', '- docs/agentic-pipeline/principles.md', '- references.md', '')
$c9Control = @(Get-RouteDefects -Label 'control:retired' -Lines $retired)
if ($c9Control.Count -lt 1) { $c9 += 'the retired bare-read bullet was NOT caught - the predicate cannot discriminate' }
$c9Detail = if ($c9.Count -eq 0) { "11/11 route bullets ok [$($c9Lengths -join ', ')]; retired form caught" } else { $c9 -join '; ' }
Report -K 9 -Name 'references-route-bullets' -Pass ($c9.Count -eq 0) -Detail $c9Detail

# ---------------------------------------------------------------------------
# C10 - exactly ONE dated note carrying both historical store addresses, placed
# where no ### G- record body can swallow it.
# ---------------------------------------------------------------------------
$storeLines = [System.IO.File]::ReadAllLines($Store)

# The note's unit is ONE blank-line-delimited paragraph (a blockquote run) - the
# boundary a reader and a machine can both see. A heading or the store's `---`
# separator terminates a block too, so a note can never be read as continuous with
# the record that follows it.
$blocks = @()
$bi = 0
while ($bi -lt $storeLines.Length) {
  $t = $storeLines[$bi].Trim()
  if ($t -eq '' -or $t -match '^-{3,}$' -or $storeLines[$bi] -match '^#') { $bi++; continue }
  $start = $bi
  $buf = [System.Collections.Generic.List[string]]::new()
  while ($bi -lt $storeLines.Length) {
    $t2 = $storeLines[$bi].Trim()
    if ($t2 -eq '' -or $t2 -match '^-{3,}$' -or $storeLines[$bi] -match '^#') { break }
    $buf.Add($storeLines[$bi])
    $bi++
  }
  $blocks += [pscustomobject]@{ Start = $start; End = ($bi - 1); Text = ($buf -join "`n") }
}

$noteBlocks = @($blocks | Where-Object {
  $_.Text -match 'references\.md:217' -and
  $_.Text -match 'references\.md:229' -and
  $_.Text -match 'playbooks/qa-expert\.md:192' -and
  $_.Text -match 'playbooks/orchestrator\.md:241'
})
$kfmIdx = -1
$firstRecIdx = -1
for ($i = 0; $i -lt $storeLines.Length; $i++) {
  if ($kfmIdx -lt 0 -and $storeLines[$i] -match '^## Known Failure Modes') { $kfmIdx = $i }
  if ($firstRecIdx -lt 0 -and $storeLines[$i] -match '^### G-\d{3}:') { $firstRecIdx = $i }
}
$recCount = ([regex]::Matches(($storeLines -join "`n"), '(?m)^### G-\d{3}:')).Count
$c10 = @()
if ($noteBlocks.Count -ne 1) {
  $c10 += "note paragraphs carrying all four addresses=$($noteBlocks.Count) (expected exactly 1)"
}
if ($noteBlocks.Count -ge 1) {
  $nb = $noteBlocks[0]
  if ($nb.Text -notmatch '20\d\d-\d\d-\d\d') { $c10 += 'the note paragraph carries no date (the note must be dated)' }
  if ($kfmIdx -lt 0) { $c10 += 'no ## Known Failure Modes heading' }
  elseif ($nb.Start -le $kfmIdx) { $c10 += "the note starts at line $($nb.Start + 1), before ## Known Failure Modes (line $($kfmIdx + 1))" }
  if ($firstRecIdx -lt 0) { $c10 += 'no ### G-NNN record in the store (population empty)' }
  elseif ($nb.End -ge $firstRecIdx) { $c10 += "the note ends at line $($nb.End + 1), at or after the first ### G- record (line $($firstRecIdx + 1)) - a record body would swallow it" }
}
if ($recCount -lt 1) { $c10 += 'the store carries no ### G-NNN record (population empty)' }
$c10Detail = if ($c10.Count -eq 0) {
  "one dated note paragraph at lines $($noteBlocks[0].Start + 1)-$($noteBlocks[0].End + 1); KFM heading line $($kfmIdx + 1); first ### G- record line $($firstRecIdx + 1); records=$recCount"
} else { $c10 -join '; ' }
Report -K 10 -Name 'ledger-note-single-and-placed' -Pass ($c10.Count -eq 0) -Detail $c10Detail

# ---------------------------------------------------------------------------
# C11 - the ADDRESS PREDICATE discriminates, and prints the two readings F-9 GRADES.
# The "both addresses are historical" claim is REQ-2d's IN-TREE TOKEN PREDICATE:
# the cited ordinal no longer carries the rule's token, and the token is still
# present SOMEWHERE in the same file - the rule MOVED, it was not deleted. The two
# `carries` readings below are therefore GRADED by F-9 (`carries=False` at both
# cited addresses), not printed as inert fact.
# What THIS check asserts: the same predicate SEES a planted token on a mutated
# in-memory copy, so the two printed readings are proved not blind.
# Calibration, not a landing test: the row is calibrated to THIS trim tree. If a
# later edit re-collides the token onto one of the ordinals, the ROW must be re-cut
# and the recalibration disclosed - a red here is then a signal that the row no
# longer discriminates on that tree, not that a correct landing failed.
# ---------------------------------------------------------------------------
function Test-AddressCarriesToken {
  param([string[]]$Lines, [int]$At, [string]$Token)
  if ($At -lt 1) { return $false }
  if ($At -gt $Lines.Length) { return $false }
  return ($Lines[$At - 1] -match [regex]::Escape($Token))
}

$c11 = @()
$addresses = @(
  @{ File = 'qa-expert.md';    At = 192; Token = 'A11Y-TARGET-SIZE' },
  @{ File = 'orchestrator.md'; At = 241; Token = '--admin' }
)
foreach ($a in $addresses) {
  $path = Join-Path $Playbooks $a.File
  if (-not (Test-Path -LiteralPath $path)) { $c11 += "$($a.File): file missing - the predicate could not be run"; continue }
  $lines = [System.IO.File]::ReadAllLines($path)
  $carries = Test-AddressCarriesToken -Lines $lines -At $a.At -Token $a.Token
  # CONTROL: the same predicate must SEE the token when the line really carries it.
  $mut = [System.Collections.Generic.List[string]]::new()
  foreach ($l in $lines) { $mut.Add($l) }
  while ($mut.Count -lt $a.At) { $mut.Add('padding line') }
  $mut[$a.At - 1] = $a.Token + ' planted control'
  $control = Test-AddressCarriesToken -Lines $mut.ToArray() -At $a.At -Token $a.Token
  if (-not $control) { $c11 += "$($a.File):$($a.At): the predicate did NOT see a planted token - it cannot discriminate" }
  $reading = if ($a.At -le $lines.Length) { $lines[$a.At - 1] } else { '<past EOF>' }
  if ($reading.Length -gt 80) { $reading = $reading.Substring(0, 80) + '...' }
  Write-Output ("ADDRESS {0}:{1} lines={2} carries={3} reading='{4}'" -f $a.File, $a.At, $lines.Length, $carries, $reading)
}
$c11Detail = if ($c11.Count -eq 0) {
  "predicate saw a planted token at BOTH addresses; the two address readings are GRADED by F-9 as REQ-2d's in-tree token predicate - a token re-colliding onto an ordinal means re-cut the row, not FAIL a correct landing"
} else { $c11 -join '; ' }
Report -K 11 -Name 'address-predicate-discriminates' -Pass ($c11.Count -eq 0) -Detail $c11Detail

# ---------------------------------------------------------------------------
Write-Output ("CHECKS: ran=$($script:checks) of $($script:total)")
if ($script:fails -gt 0) {
  Write-Output "RESULT: FAILED ($($script:fails) check(s) did not pass)"
  exit 1
}
if ($script:checks -ne $script:total) {
  Write-Output "RESULT: FAILED (only $($script:checks) of $($script:total) checks ran)"
  exit 1
}
Write-Output "RESULT: CLEAN ($($script:total) checks)"
exit 0
