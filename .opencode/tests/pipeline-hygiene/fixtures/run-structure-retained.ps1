# Thin, grant-safe runner for the #3307 UI-structure-retention check.
#
# WHY THIS FILE EXISTS: the TESTER holds NO grant for `powershell -File .opencode/scripts/*`.
# It DOES hold `powershell -File .opencode/tests/*` (opencode.json, tester block, line 437).
# This runner is therefore the tester's ONLY route to the committed check
# `.opencode/scripts/check-ui-structure-retained.ps1`, and it propagates the target script's
# exit code verbatim:
#   0 = clean / 1 = refused / 2 = the check could not run.
# It writes nothing to the repo; it prints the target's own output plus a final `EXIT: <n>` line
# so the reading is quotable without relying on $LASTEXITCODE.
#
# MODES
#   -SelfTest                run check-ui-structure-retained.ps1 -SelfTest
#   -Mode capture   ...      run the check in capture mode (DOM snapshot -> inventory JSON);
#                            -Out names the inventory file the check writes. Put -Out under
#                            .opencode/tmp/<issue>/ so the repo tree stays clean.
#   -Mode compare   ...      run the check in compare mode (baseline vs after inventory, or
#                            baseline vs a served DOM when -TestedCommit is given).
#
# The remaining parameters are forwarded to the target verbatim; see the target's C2 CLI:
#   -Dom -Surface -State -Commit -Method -Out   (capture)
#   -Before -After -Dom -Surface -State -TestedCommit -Allowlist   (compare)
#
# Usage (run from the repo root):
#   powershell -File .opencode/tests/pipeline-hygiene/fixtures/run-structure-retained.ps1 -SelfTest
#   powershell -File .opencode/tests/pipeline-hygiene/fixtures/run-structure-retained.ps1 -Mode compare -Before .opencode/tests/pipeline-hygiene/fixtures/baseline.json -After .opencode/tests/pipeline-hygiene/fixtures/after-lost-export.json
#
# NOTE: $ErrorActionPreference is deliberately NOT set to 'Stop'. Merging a native child's
# stderr into the output stream under 'Stop' throws NativeCommandError and would make the
# runner's reading about the runner instead of about the check (G-470).

param(
  [switch]$SelfTest,
  [string]$Mode,
  [string]$Dom,
  [string]$Before,
  [string]$After,
  [string]$Allowlist,
  [string]$Surface,
  [string]$State,
  [string]$Commit,
  [string]$TestedCommit,
  [string]$Method,
  [string]$Out
)

# This file lives at <repo>/.opencode/tests/pipeline-hygiene/fixtures/
$repo = Split-Path -Parent (Split-Path -Parent (Split-Path -Parent (Split-Path -Parent $PSScriptRoot)))
$target = Join-Path $repo '.opencode/scripts/check-ui-structure-retained.ps1'

if (-not (Test-Path -LiteralPath $target)) {
  Write-Output "ERROR: runner could not find $target (ST-1 not delivered); exit 2 = could not run"
  exit 2
}

if (-not $SelfTest -and -not $Mode) {
  Write-Output "ERROR: pass -SelfTest or -Mode capture|compare; exit 2 = could not run"
  exit 2
}

if ($Mode -and ($Mode -ne 'capture') -and ($Mode -ne 'compare')) {
  Write-Output "ERROR: -Mode must be capture or compare (got '$Mode'); exit 2 = could not run"
  exit 2
}

$call = @('-NoProfile', '-File', $target)
if ($SelfTest) { $call += '-SelfTest' }
if ($Mode)         { $call += @('-Mode', $Mode) }
if ($Dom)          { $call += @('-Dom', $Dom) }
if ($Before)       { $call += @('-Before', $Before) }
if ($After)        { $call += @('-After', $After) }
if ($Allowlist)    { $call += @('-Allowlist', $Allowlist) }
if ($Surface)      { $call += @('-Surface', $Surface) }
if ($State)        { $call += @('-State', $State) }
if ($Commit)       { $call += @('-Commit', $Commit) }
if ($TestedCommit) { $call += @('-TestedCommit', $TestedCommit) }
if ($Method)       { $call += @('-Method', $Method) }
if ($Out)          { $call += @('-Out', $Out) }

$out = & powershell @call 2>&1
$code = $LASTEXITCODE
$text = if ($out -is [array]) { $out -join "`n" } else { "$out" }

Write-Output $text
Write-Output "EXIT: $code"
exit $code
