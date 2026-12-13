<#
  Spec #3433 - the ordering pin for the installed-agent REQUEST/REPLY class (QA-R5-1, extended QA-R6-1).

  THE CLASS. A REQUEST emitted through `adapterBridge.emit` whose correlated REPLY is received by a
  listener registered through `adapterBridge.listen` -- a PROMISE -- with a `setTimeout` backstop that
  settles the caller when nothing arrives. `listen` registers in the microtask after the call, so an
  emit issued on the NEXT STATEMENT can outrun the registration: a reply faster than that microtask is
  dropped and only the backstop can settle. Round 5 fixed the run carrier; round 6 swept the class.

  THE POPULATION (M = 4), derived by the round-6 plan's executed search (S1 emit sites, S2 listener
  sites, S3 `requestId` correlation) and reproduced at run time by ARM C:

    row 1  index.ts        readInstalledAppSnapshot        INSTALLED_SNAPSHOT_REPLY_EVENT / _REQUEST_EVENT
    row 2  index.ts        runInstalledOrderSteps          INSTALLED_SNAPSHOT_REPLY_EVENT / _REQUEST_EVENT
    row 3  index.ts        readInstalledOrderDeclarations  INSTALLED_SNAPSHOT_REPLY_EVENT / _REQUEST_EVENT
    row 4  hosting.ts      gatherHostingSnapshots          HOSTING_GATHER_REPLY_EVENT / _REQUEST_EVENT

  Ruled N/A by the plan, and COUNTED by Arm C so the census is complete: `hostingResponder.ts`'s
  `installHostingResponder` installs ONE listener at mount and answers an inbound pull -- there is no
  ask, no correlation and no backstop, so no window exists.

  THE ARMS.
    ARM A  behaviour proof (executable). Runs the product-side ordering test through the wrapper and
           requires EXITCODE=0 over a NON-ZERO population. The runner colours a piped stdout (ANSI SGR),
           so the text is SGR-STRIPPED before the population regexes AND colour is neutralised in the
           child -- an unreadable population after that is NOT RUN, never green (G-435).
    ARM B  ordering guard. Per row, TWO clauses:
             (i)  the listen anchor's ordinal precedes the emit anchor's (a naive move-before), and
             (ii) the emit lies INSIDE the listen chain's `.then(...)` continuation.
           Clause (ii) is the one that discriminates the REAL defect: pre-fix the emit is also
           textually AFTER the listen -- it is simply not NESTED in the continuation -- so an
           ordinal-only predicate passes in both worlds. Both clauses are printed per row.
    ARM C  the growth guard (NEW). Enumerates `adapterBridge.emit(` sites across apps/ui/src at run
           time and requires the observed per-file census to equal the declared table: a new site is
           `enumeration grew`, a vanished one is `enumeration shrank`. A population that moves without
           this table moving must redden a durable row, not wait for a slow host.
    CONTROL  every row, two legs: a planted ordinal swap must redden clause (i), and an un-nested emit
           (the pre-fix shape) must redden clause (ii). A control that cannot fire is NOT RUN.

  LIMITS, STATED WHERE THEY LIVE (G-511): Arm B and Arm C are SOURCE readings. They prove the order and
  the nesting of two anchors inside one function, and that the population has not grown -- they do not
  prove a reply is consumed. ARM A is the behaviour proof; the guards exist because Arm A vanishes with
  the product test file. Neither substitutes for the other.

  EXIT CODES: 0 PASS / 1 FAIL / 2 NOT RUN.
  ASCII only: PowerShell 5.1 decodes a BOM-less .ps1 through the local ANSI code page.
#>
[CmdletBinding()]
param(
  [string]$Root
)

$ErrorActionPreference = 'Stop'

$TEST_COMMAND = 'pnpm --filter @fredo/ui test:run installedRunOrdering'

# THE POPULATION TABLE -- one row per member. This table and the census below are ONE artifact: a
# product change that adds an emit site reddens ARM C until this table grows with it.
$POPULATION = @(
  [pscustomobject]@{ Row = 1; File = 'apps\ui\src\shared\app-agent\index.ts';   Function = 'readInstalledAppSnapshot';       Listen = 'INSTALLED_SNAPSHOT_REPLY_EVENT'; Emit = 'INSTALLED_SNAPSHOT_REQUEST_EVENT' },
  [pscustomobject]@{ Row = 2; File = 'apps\ui\src\shared\app-agent\index.ts';   Function = 'runInstalledOrderSteps';         Listen = 'INSTALLED_SNAPSHOT_REPLY_EVENT'; Emit = 'INSTALLED_SNAPSHOT_REQUEST_EVENT' },
  [pscustomobject]@{ Row = 3; File = 'apps\ui\src\shared\app-agent\index.ts';   Function = 'readInstalledOrderDeclarations'; Listen = 'INSTALLED_SNAPSHOT_REPLY_EVENT'; Emit = 'INSTALLED_SNAPSHOT_REQUEST_EVENT' },
  [pscustomobject]@{ Row = 4; File = 'apps\ui\src\shared\app-agent\hosting.ts'; Function = 'gatherHostingSnapshots';         Listen = 'HOSTING_GATHER_REPLY_EVENT';     Emit = 'HOSTING_GATHER_REQUEST_EVENT' }
)

# The DECLARED census (repo-relative, forward slashes) -> emit sites. 4 members + 1 ruled N/A respondent.
$CENSUS = @(
  [pscustomobject]@{ File = 'apps/ui/src/shared/app-agent/index.ts';           Sites = 3; Note = 'rows 1-3' },
  [pscustomobject]@{ File = 'apps/ui/src/shared/app-agent/hosting.ts';         Sites = 1; Note = 'row 4' },
  [pscustomobject]@{ File = 'apps/ui/src/shared/app-agent/hostingResponder.ts'; Sites = 1; Note = 'ruled N/A: responder, no ask' }
)
$CENSUS_TOTAL = 5
$CENSUS_NOTE = 'population 4 + 1 ruled N/A'

$EMIT_MARKER = 'adapterBridge.emit('

function Get-RepoRoot {
  param([string]$Explicit)
  if ($Explicit -and $Explicit.Trim() -ne '') {
    return [System.IO.Path]::GetFullPath($Explicit)
  }
  return [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..\..'))
}

# Strip COMMENTS and blank STRING LITERALS, so a comment or a string that names an anchor can neither
# satisfy nor break a reading, and so brace matching below cannot be confused by a brace in a string.
function Get-CodeOnly {
  param([string]$Text)
  $out = New-Object System.Text.StringBuilder
  $state = 'code'
  $index = 0
  $length = $Text.Length
  while ($index -lt $length) {
    $ch = $Text[$index]
    $next = ''
    if ($index + 1 -lt $length) { $next = $Text[$index + 1] }
    if ($state -eq 'code') {
      if ($ch -eq '/' -and $next -eq '/') { $state = 'line'; $index += 2; continue }
      if ($ch -eq '/' -and $next -eq '*') { $state = 'block'; $index += 2; continue }
      if ($ch -eq "'" -or $ch -eq '"' -or $ch -eq [char]96) { $state = ('string:' + $ch); $index += 1; continue }
      [void]$out.Append($ch)
      $index += 1
      continue
    }
    if ($state -eq 'line') {
      if ($ch -eq "`n") { $state = 'code'; [void]$out.Append("`n") }
      $index += 1
      continue
    }
    if ($state -eq 'block') {
      if ($ch -eq '*' -and $next -eq '/') { $state = 'code'; $index += 2; continue }
      if ($ch -eq "`n") { [void]$out.Append("`n") }
      $index += 1
      continue
    }
    # inside a string literal: escapes honoured, contents BLANKED, close on the same quote
    $quote = $state.Substring(7)
    if ($ch -eq '\') { $index += 2; continue }
    if ([string]$ch -eq $quote) { $state = 'code' }
    $index += 1
  }
  return $out.ToString()
}

# Isolate ONE top-level function's body: from its signature line to the next line that is exactly "}"
# at column 0 (this file family's formatting). $null when it cannot be isolated.
function Get-FunctionBody {
  param([string[]]$Lines, [string]$FunctionName)
  $pattern = '^export\s+(async\s+)?function\s+' + [regex]::Escape($FunctionName) + '\b'
  $start = -1
  for ($index = 0; $index -lt $Lines.Count; $index += 1) {
    if ($Lines[$index] -match $pattern) { $start = $index; break }
  }
  if ($start -lt 0) { return $null }
  $end = -1
  for ($index = $start + 1; $index -lt $Lines.Count; $index += 1) {
    if ($Lines[$index] -eq '}') { $end = $index; break }
  }
  if ($end -lt 0) { return $null }
  return ($Lines[$start..$end] -join "`n")
}

# The listen chain's `.then(` continuation span [open, close] -- the block a registration continuation
# must own. $null when no `.then(` block follows the listen anchor.
function Get-ContinuationSpan {
  param([string]$Code, [int]$After)
  if ($After -lt 0) { return $null }
  $thenAt = $Code.IndexOf('.then(', $After, [System.StringComparison]::Ordinal)
  if ($thenAt -lt 0) { return $null }
  $open = $Code.IndexOf('{', $thenAt)
  if ($open -lt 0) { return $null }
  $depth = 0
  for ($index = $open; $index -lt $Code.Length; $index += 1) {
    $character = $Code[$index]
    if ($character -eq '{') { $depth += 1 }
    elseif ($character -eq '}') {
      $depth -= 1
      if ($depth -eq 0) { return @($open, $index) }
    }
  }
  return $null
}

# THE ONE ROW PREDICATE, used by Arm B and by both control legs.
function Get-RowReading {
  param([string]$Code, [string]$ListenAnchor, [string]$EmitAnchor)
  $listen = $Code.IndexOf($ListenAnchor, [System.StringComparison]::Ordinal)
  $emit = $Code.IndexOf($EmitAnchor, [System.StringComparison]::Ordinal)
  $ordinalOk = ($listen -ge 0) -and ($emit -ge 0) -and ($listen -lt $emit)
  $span = $null
  $nested = $false
  if ($ordinalOk) {
    $span = Get-ContinuationSpan -Code $Code -After $listen
    if ($null -ne $span) { $nested = ($emit -gt $span[0]) -and ($emit -lt $span[1]) }
  }
  return [pscustomobject]@{
    Listen = $listen
    Emit = $emit
    OrdinalOk = $ordinalOk
    Span = $span
    Nested = $nested
    Ok = ($ordinalOk -and $nested)
  }
}

# Recursive *.ts / *.tsx enumeration for Arm C, excluding tests and build trees.
function Get-CensusFiles {
  param([string]$Base, [ref]$Excluded)
  $files = New-Object System.Collections.Generic.List[string]
  if (-not (Test-Path -LiteralPath $Base)) { return $files.ToArray() }
  $stack = New-Object System.Collections.Generic.Stack[string]
  $stack.Push($Base)
  while ($stack.Count -gt 0) {
    $dir = $stack.Pop()
    foreach ($child in (Get-ChildItem -LiteralPath $dir -Directory)) {
      if ($child.Name -eq 'node_modules' -or $child.Name -eq 'dist' -or $child.Name -eq 'build' -or $child.Name -eq '__tests__') {
        $Excluded.Value += 1
        continue
      }
      $stack.Push($child.FullName)
    }
    foreach ($file in (Get-ChildItem -LiteralPath $dir -File)) {
      if ($file.Name -match '\.test\.' -or $file.Name -match '\.spec\.') { $Excluded.Value += 1; continue }
      if ($file.Extension -eq '.ts' -or $file.Extension -eq '.tsx') { $files.Add($file.FullName) }
      else { $Excluded.Value += 1 }
    }
  }
  return $files.ToArray()
}

$root = Get-RepoRoot $Root
Write-Output ("ROOT: {0}" -f $root)

$violations = 0
$notRun = $null

# ---------------------------------------------------------------------------
# ARM A - the behaviour proof (executable), SGR-aware.
# ---------------------------------------------------------------------------
$wrapper = Join-Path $root '.opencode\scripts\run-exitcode.ps1'
Write-Output ''
Write-Output 'ARM A - the product-side ordering test (behaviour proof)'
Write-Output ("  command: {0}" -f $TEST_COMMAND)

if (-not (Test-Path -LiteralPath $wrapper)) {
  Write-Output ("  NOT RUN: the wrapper is missing: {0}" -f $wrapper)
  $notRun = 'arm A (no wrapper)'
}
else {
  # The wrapper is spawned as a CHILD process: it exits with the inner command's code, so an
  # in-session invocation would terminate this instrument before its RESULT line.
  # COLOUR IS NEUTRALISED for the child (a runner colours a piped stdout, and SGR between a label and
  # its count is exactly what made round 5 read `NOT RUN (unreadable population)`), and the captured
  # text is SGR-stripped below as the belt.
  $hostExe = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
  $savedNoColor = $env:NO_COLOR
  $savedForceColor = $env:FORCE_COLOR
  $output = ''
  try {
    $env:NO_COLOR = '1'
    $env:FORCE_COLOR = '0'
    $output = (& $hostExe -NoProfile -ExecutionPolicy Bypass -File $wrapper -Command $TEST_COMMAND 2>&1 | Out-String)
  }
  catch {
    $output = 'LAUNCH ERROR: ' + $_.Exception.Message
  }
  finally {
    $env:NO_COLOR = $savedNoColor
    $env:FORCE_COLOR = $savedForceColor
  }

  # Strip ANSI SGR (ESC [ params letter). Built from [char]27 so this file stays pure ASCII and works
  # on PowerShell 5.1, where the `e escape does not exist.
  $sgr = [string][char]27 + '\[[0-9;]*[A-Za-z]'
  $plain = [regex]::Replace($output, $sgr, '')

  Write-Output '  --- output (SGR-stripped) ---'
  foreach ($line in ($plain -split "`r?`n")) {
    if ($line.Trim() -ne '') { Write-Output ('  ' + $line) }
  }
  Write-Output '  --- /output ---'

  # EXITCODE is read from the RAW text (the wrapper prints it ANSI-free), so a stripping regression
  # can never hide a non-zero exit behind a blank.
  $exitCode = -1
  $exitMatch = [regex]::Match($output, 'EXITCODE=(\d+)')
  if ($exitMatch.Success) { $exitCode = [int]$exitMatch.Groups[1].Value }

  $testFiles = -1
  $filesMatch = [regex]::Match($plain, 'Test Files\s+(\d+)')
  if ($filesMatch.Success) { $testFiles = [int]$filesMatch.Groups[1].Value }

  $tests = -1
  $testsMatch = [regex]::Match($plain, 'Tests\s+(\d+)')
  if ($testsMatch.Success) { $tests = [int]$testsMatch.Groups[1].Value }

  $noFiles = $plain.Contains('No test files found')

  Write-Output ("  readings (SGR-stripped): EXITCODE={0} testFiles={1} tests={2} noFiles={3}" -f $exitCode, $testFiles, $tests, $noFiles)

  if ($noFiles -or $testFiles -eq 0 -or $tests -eq 0) {
    Write-Output '  NOT RUN: the filter selected ZERO tests, so a green exit would prove nothing (G-435)'
    $notRun = 'arm A (empty selection)'
  }
  elseif ($testFiles -lt 0 -or $tests -lt 0) {
    Write-Output '  NOT RUN: the population is unreadable even after the SGR strip, so the selection cannot be proved'
    $notRun = 'arm A (unreadable population)'
  }
  elseif ($exitCode -eq 0) {
    Write-Output ("  PASS arm A: EXITCODE=0 over {0} test file(s) / {1} test(s)" -f $testFiles, $tests)
  }
  else {
    Write-Output ("  FAIL arm A: EXITCODE={0} over {1} test file(s) / {2} test(s)" -f $exitCode, $testFiles, $tests)
    $violations += 1
  }
}

# ---------------------------------------------------------------------------
# ARM B - the ordering guard, one row per population member.
# ---------------------------------------------------------------------------
Write-Output ''
Write-Output ("POPULATION: {0} row(s)" -f $POPULATION.Count)
Write-Output 'ARM B - per row: the listen precedes the emit, AND the emit is NESTED in the listen''s .then()'
Write-Output '  LIMIT (stated here, G-511): a source reading proves the ORDER and NESTING of two anchors in'
Write-Output '  one function, not that a reply is consumed. ARM A is the behaviour proof; ARM B is the guard'
Write-Output '  that survives ARM A''s product test.'

$rowCodes = @{}
$armBRowsOk = 0
foreach ($member in $POPULATION) {
  $path = Join-Path $root $member.File
  $label = ("row {0}: {1} ({2})" -f $member.Row, $member.Function, $member.File)
  if (-not (Test-Path -LiteralPath $path)) {
    Write-Output ("  NOT RUN {0}: the file is missing" -f $label)
    if ($null -eq $notRun) { $notRun = ("arm B (row {0}: no file)" -f $member.Row) }
    continue
  }
  $lines = [System.IO.File]::ReadAllLines($path)
  $body = Get-FunctionBody -Lines $lines -FunctionName $member.Function
  if ($null -eq $body) {
    Write-Output ("  NOT RUN {0}: the function could not be isolated" -f $label)
    if ($null -eq $notRun) { $notRun = ("arm B (row {0}: unisolatable)" -f $member.Row) }
    continue
  }
  $code = Get-CodeOnly $body
  $rowCodes[$member.Row] = @{ Member = $member; Code = $code }
  $reading = Get-RowReading -Code $code -ListenAnchor $member.Listen -EmitAnchor $member.Emit

  if ($reading.Listen -lt 0 -or $reading.Emit -lt 0) {
    Write-Output ("  NOT RUN {0}: an anchor is absent (listen={1} emit={2})" -f $label, $reading.Listen, $reading.Emit)
    if ($null -eq $notRun) { $notRun = ("arm B (row {0}: anchor absent)" -f $member.Row) }
    continue
  }

  $spanText = 'none'
  if ($null -ne $reading.Span) { $spanText = ("[{0},{1}]" -f $reading.Span[0], $reading.Span[1]) }
  if ($reading.Ok) {
    Write-Output ("  PASS {0}: listen={1} emit={2} then={3} (nested)" -f $label, $reading.Listen, $reading.Emit, $spanText)
    $armBRowsOk += 1
  }
  elseif (-not $reading.OrdinalOk) {
    Write-Output ("  FAIL {0}: the emit precedes the listen (listen={1} emit={2}) -- the ask can leave before the handler exists" -f $label, $reading.Listen, $reading.Emit)
    $violations += 1
  }
  else {
    Write-Output ("  FAIL {0}: the emit is OUTSIDE the listen's .then() continuation (listen={1} emit={2} then={3}) -- a reply faster than the registration is dropped" -f $label, $reading.Listen, $reading.Emit, $spanText)
    $violations += 1
  }
}
Write-Output ("  arm B rows green: {0}/{1}" -f $armBRowsOk, $POPULATION.Count)

# ---------------------------------------------------------------------------
# ARM C - the growth guard: the population must equal the declared census.
# ---------------------------------------------------------------------------
Write-Output ''
Write-Output 'ARM C - the census: every emit site in apps/ui/src must be declared in the table above'
Write-Output '  LIMIT (stated here, G-511): an enumeration is a guard on the POPULATION''s size, not a'
Write-Output '  behaviour proof. It exists so a new emit/listen pair cannot ship un-armed.'

$srcBase = Join-Path $root 'apps\ui\src'
$censusExcluded = 0
$observed = @{}
$scanned = 0
if (-not (Test-Path -LiteralPath $srcBase)) {
  Write-Output ("  NOT RUN: the source root is missing: {0}" -f $srcBase)
  if ($null -eq $notRun) { $notRun = 'arm C (no source root)' }
}
else {
  $files = Get-CensusFiles -Base $srcBase -Excluded ([ref]$censusExcluded)
  foreach ($file in $files) {
    $scanned += 1
    $text = Get-CodeOnly ([System.IO.File]::ReadAllText($file))
    $count = ([regex]::Matches($text, [regex]::Escape($EMIT_MARKER))).Count
    if ($count -eq 0) { continue }
    $rel = $file.Substring($root.TrimEnd('\','/').Length).TrimStart('\','/') -replace '\\', '/'
    $observed[$rel] = $count
  }
  if ($scanned -eq 0) {
    Write-Output '  NOT RUN: the enumeration read no files (a zero-examination pass is not green)'
    if ($null -eq $notRun) { $notRun = 'arm C (zero files read)' }
  }
  else {
    $observedSites = 0
    foreach ($key in $observed.Keys) { $observedSites += $observed[$key] }
    $censusViolations = 0
    Write-Output ("  scanned {0} file(s), {1} excluded" -f $scanned, $censusExcluded)
    Write-Output ("CENSUS: {0} emit site(s) in {1} file(s); {2}" -f $observedSites, $observed.Count, $CENSUS_NOTE)
    Write-Output ("  (the round-6 plan's prose says '2 files'; the DERIVED count is {0} -- the SITE count agrees at {1}, and the per-file table follows)" -f $observed.Count, $observedSites)
    foreach ($row in $CENSUS) {
      $seen = 0
      if ($observed.ContainsKey($row.File)) { $seen = $observed[$row.File] }
      Write-Output ("  declared {0} = {1} ({2}); observed {3}" -f $row.File, $row.Sites, $row.Note, $seen)
    }

    # GROWTH / SHRINKAGE, both directions (a one-way check would be a rubber stamp).
    foreach ($key in $observed.Keys) {
      $declared = $CENSUS | Where-Object { $_.File -eq $key }
      if ($null -eq $declared) {
        Write-Output ("  FAIL arm C: enumeration grew -- {0} is not in the population table" -f $key)
        $violations += 1
        $censusViolations += 1
      }
      elseif ($observed[$key] -gt $declared.Sites) {
        Write-Output ("  FAIL arm C: enumeration grew -- {0} carries {1} site(s), the table declares {2}" -f $key, $observed[$key], $declared.Sites)
        $violations += 1
        $censusViolations += 1
      }
      elseif ($observed[$key] -lt $declared.Sites) {
        Write-Output ("  FAIL arm C: enumeration shrank -- {0} carries {1} site(s), the table declares {2}" -f $key, $observed[$key], $declared.Sites)
        $violations += 1
        $censusViolations += 1
      }
    }
    foreach ($row in $CENSUS) {
      if (-not $observed.ContainsKey($row.File)) {
        Write-Output ("  FAIL arm C: enumeration shrank -- {0} is declared with {1} site(s) and has none" -f $row.File, $row.Sites)
        $violations += 1
        $censusViolations += 1
      }
    }
    if ($observedSites -ne $CENSUS_TOTAL) {
      Write-Output ("  FAIL arm C: the total is {0}, the table declares {1}" -f $observedSites, $CENSUS_TOTAL)
      $violations += 1
      $censusViolations += 1
    }
    if ($censusViolations -eq 0) {
      Write-Output '  PASS arm C: every emit site is declared, and every declared site exists'
    }
  }
}

# ---------------------------------------------------------------------------
# THE CONTROLS - per row, BOTH clauses must be able to redden.
# ---------------------------------------------------------------------------
Write-Output ''
Write-Output 'CONTROL - per row: a planted ordinal swap, and an un-nested emit, must BOTH be reported'

$ordinalReddened = 0
$nestedReddened = 0
foreach ($member in $POPULATION) {
  if (-not $rowCodes.ContainsKey($member.Row)) {
    Write-Output ("  NOT RUN row {0}: no body to control" -f $member.Row)
    if ($null -eq $notRun) { $notRun = ("control (row {0}: no body)" -f $member.Row) }
    continue
  }
  # Leg 1: the anchors swapped -> clause (i) must fail.
  $swapped = $member.Emit + "`n" + $member.Listen
  $swapReading = Get-RowReading -Code $swapped -ListenAnchor $member.Listen -EmitAnchor $member.Emit
  if ($swapReading.Ok -or $swapReading.OrdinalOk) {
    Write-Output ("  FAIL control row {0}: a planted swap did NOT redden the ordinal clause" -f $member.Row)
    $violations += 1
  }
  else {
    Write-Output ("  PASS control row {0}: the planted swap reddened the ordinal clause (listen={1} emit={2})" -f $member.Row, $swapReading.Listen, $swapReading.Emit)
    $ordinalReddened += 1
  }
  # Leg 2: an emit AFTER the listen but OUTSIDE its continuation -> clause (ii) must fail.
  # The anchors are synthetic names with no substring collision (a real `unlisten` would otherwise be
  # matched by a `listen` anchor and make the control red for the wrong reason).
  $unnested = 'armListen();chain().then((stop) => { armed = stop; });releaseEmit();'
  $unnestedReading = Get-RowReading -Code $unnested -ListenAnchor 'armListen' -EmitAnchor 'releaseEmit'
  if ($unnestedReading.Ok -or $unnestedReading.Nested) {
    Write-Output ("  FAIL control row {0}: an un-nested emit did NOT redden the containment clause" -f $member.Row)
    $violations += 1
  }
  else {
    Write-Output ("  PASS control row {0}: an un-nested emit reddened the containment clause (the pre-fix shape)" -f $member.Row)
    $nestedReddened += 1
  }
}
Write-Output ("CONTROL: {0}/{1} rows reddened on a planted swap" -f $ordinalReddened, $POPULATION.Count)
Write-Output ("CONTROL (containment): {0}/{1} rows reddened on an un-nested emit" -f $nestedReddened, $POPULATION.Count)

# ---------------------------------------------------------------------------
# RESULT
# ---------------------------------------------------------------------------
Write-Output ''
if ($violations -gt 0) {
  Write-Output ("RESULT: FAIL ({0} violation(s))" -f $violations)
  exit 1
}
if ($null -ne $notRun) {
  Write-Output ("RESULT: NOT RUN ({0})" -f $notRun)
  exit 2
}
Write-Output 'RESULT: PASS (arm A green, arm B 4/4, arm C census exact, controls 4/4 both legs)'
exit 0
