#!/usr/bin/env pwsh
<#
.SYNOPSIS
  Run ONE cache-type ARM of the #3237 quantized-KV-cache spike through the shipped
  scoring harness, and write the run's report JSON plus the exact command line
  beside it.

.DESCRIPTION
  This is the spike's run instrument, not a product surface. It does exactly one
  thing:

    1. sets `FREDO_COMPANION_TEST_KV_CACHE=<arm>` (the test-only env lever the
       spike adds; inert when unset, so an arm-less run is the shipped f16 path);
    2. drives the shipped score path ONCE --
       `cargo run --release --bin fredo -- companion score ...`;
    3. writes the report JSON and a `command.txt` (the arm's env value, the exact
       argv, the run's exit code) into the arm's OWN evidence directory.

  WHY THE command.txt EXISTS. The report JSON carries NO cache-type field (it is a
  scoring report, not a cache report), so the arm's identity lives entirely
  OUTSIDE the artifact. The command line recorded beside the report is the only
  thing that ties a report to the arm that produced it: two arms whose recorded
  env values are identical are a MISLABEL, not a finding.

  DIRECTORIES (one arm each, never shared, never rewritten):
    authoring set -> .opencode/tests/companion/kv-cache/run/<arm>/
    verify set    -> .opencode/tests/companion/kv-cache/verify/<arm>/
  A run writes ONLY inside <set>/<arm>/. It never touches another arm's directory
  and never touches `.opencode/tests/companion/score-baseline.json` (the baseline
  is READ, never written, here: it is regenerated from the f16 arm's report by
  ST-3, deliberately, and never from a candidate arm).

  EXIT CODES (this script):
    0  a scored report was written (whatever the fixtures' own verdicts were --
       a candidate arm losing a fixture is a RESULT, not an instrument failure)
    1  the run produced no usable report (see the printed console.log)
    2  refused: a malformed invocation, or the arm directory already holds a
       report and -Force was not passed
    3  NAMED SKIP: the pinned model files are absent, so nothing ran and no
       number exists (never a PASS)
    n  the score run's own exit code, when it was not 0/1 (2 = usage/precondition,
       3 = the named skip above)
  The score run's own code is always recorded as `SCORE_EXITCODE=` in
  command.txt, so a 0/1 never has to be inferred.

  The score run is asserted through `.opencode/scripts/run-exitcode.ps1`: the
  agent sandbox cannot chain commands, and a GUI-subsystem binary's
  `$LASTEXITCODE` is not reachable from a plain call. `cargo run` is a console
  process that waits for its child and propagates its code, so the wrapper's
  trailer reads cargo's code -- which is the score run's code.

  ASCII ONLY (G-315): PowerShell 5.1 decodes a BOM-less .ps1 through the local
  ANSI code page, so a non-ASCII character inside a quoted string can unparse the
  whole script.

.PARAMETER Arm
  The cache-type arm: f16 | q8_0 | q4_0. Its value IS the lever's value.

.PARAMETER Set
  Which run set the report belongs to: `authoring` (the implementer's runs, the
  ones the committed record quotes) or `verify` (the tester's reproduction).
  Default: authoring.

.PARAMETER ModelsDir
  The pinned models directory. Omitted -> the product default resolves
  (`<home>/fredo-models`); passed -> `FREDO_COMPANION_MODELS_DIR`.

.PARAMETER TargetDir
  A cargo target directory. Omitted -> cargo's default. Passed -> exported as
  `CARGO_TARGET_DIR` so a warm engine cache is reused. Identical across arms, so
  it cannot discriminate them.

.PARAMETER Fixtures
  An optional scratch override file (`--fixtures`), the harness's own
  wrong-expectation seam. A control, never evidence.

.PARAMETER TimeoutSecs
  Upper bound on the score run, seconds. Default 7200 (a 128K-window run with the
  long-prompt fixture is minutes, not seconds, on the measured host).

.PARAMETER Force
  Overwrite an arm directory that already holds a report. Refused by default so a
  re-run can never silently replace evidence an earlier reading was taken from.

.EXAMPLE
  powershell -NoProfile -File .opencode/tests/companion/kv-cache/run-arms.ps1 -Arm f16

.EXAMPLE
  powershell -NoProfile -File .opencode/tests/companion/kv-cache/run-arms.ps1 -Arm q8_0 -Set verify
#>
param(
    [Parameter(Mandatory = $true)]
    [ValidateSet("f16", "q8_0", "q4_0")]
    [string]$Arm,

    [ValidateSet("authoring", "verify")]
    [string]$Set = "authoring",

    [string]$ModelsDir = "",
    [string]$TargetDir = "",
    [string]$Fixtures = "",
    [int]$TimeoutSecs = 7200,
    [switch]$Force
)

$ErrorActionPreference = "Stop"

function Write-Refusal {
    param([string]$Message, [int]$Code = 2)
    Write-Output ("REFUSED: " + $Message)
    exit $Code
}

# --- The layout -----------------------------------------------------------------

$repoRoot = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot "..\..\..\.."))
$evidenceRoot = Join-Path $repoRoot ".opencode\tests\companion\kv-cache"
# The AUTHORING set lands under `run/` (the directory the plan names and the
# record quotes); the tester's set lands under `verify/`.
$setDirName = "run"
if ($Set -eq "verify") { $setDirName = "verify" }
$setRoot = Join-Path $evidenceRoot $setDirName
$outDir = Join-Path $setRoot $Arm

$baselinePath = Join-Path $repoRoot ".opencode\tests\companion\score-baseline.json"
$exitCodeScript = Join-Path $repoRoot ".opencode\scripts\run-exitcode.ps1"

if (-not (Test-Path -LiteralPath $exitCodeScript -PathType Leaf)) {
    Write-Refusal ("the exit-code wrapper is missing: " + $exitCodeScript)
}
if (-not (Test-Path -LiteralPath $baselinePath -PathType Leaf)) {
    Write-Refusal ("the committed score baseline is missing: " + $baselinePath)
}
if ($Fixtures -ne "" -and -not (Test-Path -LiteralPath $Fixtures -PathType Leaf)) {
    Write-Refusal ("the scratch fixture override file does not exist: " + $Fixtures)
}
if ($Fixtures -ne "") {
    $Fixtures = [System.IO.Path]::GetFullPath((Join-Path (Get-Location).Path $Fixtures))
}

# An arm may only ever write into ITS OWN directory: assert the resolved path is
# under <evidence>/<set>/<arm> before anything is created.
$expectedLeaf = Join-Path (Join-Path $evidenceRoot $setDirName) $Arm
if ($outDir -ne $expectedLeaf) {
    Write-Refusal ("the arm directory resolved outside its own slot: " + $outDir)
}

$reportPath = Join-Path $outDir "report.json"
$commandPath = Join-Path $outDir "command.txt"
$consolePath = Join-Path $outDir "console.log"

if ((Test-Path -LiteralPath $reportPath) -and (-not $Force)) {
    Write-Refusal ("this arm already carries a report at " + $reportPath + " -- pass -Force to replace it, or inspect it")
}

if (-not (Test-Path -LiteralPath $outDir -PathType Container)) {
    New-Item -ItemType Directory -Path $outDir -Force | Out-Null
}

# --- The lever and the run ------------------------------------------------------

# The lever: the ONLY thing that differs between arms. Inert when unset, so the
# f16 arm is also a check that the unset path is the shipped one.
$env:FREDO_COMPANION_TEST_KV_CACHE = $Arm
if ($ModelsDir -ne "") { $env:FREDO_COMPANION_MODELS_DIR = $ModelsDir }
if ($TargetDir -ne "") { $env:CARGO_TARGET_DIR = $TargetDir }

$manifestRel = "apps/tauri/src-tauri/Cargo.toml"

# The score command is transported through `.opencode/scripts/run-exitcode.ps1
# -Command <string>`, which crosses a native `powershell.exe` command line: an
# embedded double quote cannot survive that hop, and a silent mangling of a path
# would read as a run failure. So the command is built from BARE paths and the
# paths are asserted space-free up front -- a refusal is honest, a mangled run is
# not.
foreach ($checked in @($reportPath, $baselinePath, $Fixtures)) {
    if (($checked -ne "") -and ($checked -match '[\s"]')) {
        Write-Refusal ("this path carries whitespace or a quote, which cannot be transported through the exit-code wrapper: " + $checked)
    }
}

$inner = 'cargo run --release --quiet --manifest-path ' + $manifestRel + ' --bin fredo -- companion score --report ' + $reportPath + ' --baseline ' + $baselinePath
if ($Fixtures -ne "") {
    $inner = $inner + ' --fixtures ' + $Fixtures
}

$testedCommit = "unknown"
try {
    $testedCommit = (& git -C $repoRoot rev-parse HEAD 2>$null)
    if ($null -eq $testedCommit) { $testedCommit = "unknown" }
    $testedCommit = ([string]$testedCommit).Trim()
} catch {
    $testedCommit = "unknown"
}

# Write the provenance block BEFORE the run: if the run dies hard, the reader can
# still see exactly what was asked for.
$modelsEcho = "(unset: product default <home>/fredo-models)"
if ($ModelsDir -ne "") { $modelsEcho = $ModelsDir }
$targetEcho = "(unset: cargo default)"
if ($TargetDir -ne "") { $targetEcho = $TargetDir }

$headerLines = @(
    "# One arm of the #3237 quantized-KV-cache measurement.",
    "# The report JSON carries NO cache-type field: the arm's identity is THIS file.",
    ("arm: " + $Arm),
    ("set: " + $Set),
    ("commit: " + $testedCommit),
    ("cwd: " + $repoRoot),
    "env:",
    ("  FREDO_COMPANION_TEST_KV_CACHE=" + $Arm),
    ("  FREDO_COMPANION_MODELS_DIR=" + $modelsEcho),
    ("  CARGO_TARGET_DIR=" + $targetEcho),
    "argv:",
    ("  " + $inner),
    ("report: " + $reportPath)
)
[System.IO.File]::WriteAllText($commandPath, (($headerLines -join "`r`n") + "`r`n"), (New-Object System.Text.ASCIIEncoding))

Write-Output ("ARM=" + $Arm)
Write-Output ("SET=" + $Set)
Write-Output ("OUT_DIR=" + $outDir)
Write-Output ("REPORT=" + $reportPath)
Write-Output ("COMMAND=" + $inner)

# --- Run it, with the exit code asserted through the wrapper --------------------

$transcript = @()
$wrapperExit = $null
try {
    $transcript = @(& powershell -NoProfile -File $exitCodeScript -Command $inner -TimeoutSecs $TimeoutSecs 2>&1)
    $wrapperExit = $LASTEXITCODE
} catch {
    $transcript = @("ERROR: the wrapper could not be launched: " + $_.Exception.Message)
}

$consoleText = ($transcript | ForEach-Object { [string]$_ }) -join "`r`n"
[System.IO.File]::WriteAllText($consolePath, ($consoleText + "`r`n"), (New-Object System.Text.UTF8Encoding($false)))
Write-Output $consoleText

$scoreExit = ""
foreach ($line in $transcript) {
    $text = ([string]$line).Trim()
    if ($text -match '^EXITCODE=([0-9]+)$') { $scoreExit = $Matches[1] }
}
if ($scoreExit -eq "") {
    if ($wrapperExit -ne $null) { $scoreExit = "wrapper-exit-" + $wrapperExit } else { $scoreExit = "unknown" }
}

# --- Read the report back -------------------------------------------------------

$reportTotal = ""
$reportPassed = ""
$reportFailed = ""
$reportStatus = ""
$reportDetail = ""

if (Test-Path -LiteralPath $reportPath -PathType Leaf) {
    try {
        $report = Get-Content -LiteralPath $reportPath -Raw | ConvertFrom-Json
        if ($null -ne $report.status) { $reportStatus = [string]$report.status }
        if ($null -ne $report.total) { $reportTotal = [string]$report.total }
        if ($null -ne $report.passed) { $reportPassed = [string]$report.passed }
        if ($null -ne $report.failed) { $reportFailed = [string]$report.failed }
        if ($null -ne $report.detail) { $reportDetail = [string]$report.detail }
    } catch {
        $reportStatus = "unparsable"
    }
}

$trailerLines = @(
    ("exitcode: " + $scoreExit),
    ("report_status: " + $(if ($reportStatus -ne "") { $reportStatus } else { "(no report)" })),
    ("total: " + $reportTotal),
    ("passed: " + $reportPassed),
    ("failed: " + $reportFailed),
    ("detail: " + $reportDetail)
)
$full = (($headerLines + $trailerLines) -join "`r`n") + "`r`n"
[System.IO.File]::WriteAllText($commandPath, $full, (New-Object System.Text.ASCIIEncoding))

Write-Output ("SCORE_EXITCODE=" + $scoreExit)
Write-Output ("REPORT_STATUS=" + $reportStatus)
Write-Output ("TOTAL=" + $reportTotal + " PASSED=" + $reportPassed + " FAILED=" + $reportFailed)

# --- The verdict of THIS script ------------------------------------------------

if (-not (Test-Path -LiteralPath $reportPath -PathType Leaf)) {
    Write-Output "RESULT: NO REPORT -- the run produced no usable evidence."
    exit 1
}
if ($reportStatus -eq "skipped") {
    Write-Output "RESULT: NAMED SKIP -- the pinned model files are absent, so nothing ran and no number exists."
    exit 3
}
if ($reportStatus -eq "unparsable") {
    Write-Output "RESULT: the report could not be parsed."
    exit 1
}
if (($scoreExit -ne "0") -and ($scoreExit -ne "1")) {
    Write-Output ("RESULT: the score run exited " + $scoreExit + " -- see console.log; the report is kept for diagnosis.")
    exit 2
}
Write-Output "RESULT: SCORED -- report and command line written for this arm."
exit 0
