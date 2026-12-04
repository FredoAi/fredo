# Thin, grant-safe runner for the #3304 design-record gate.
#
# WHY THIS FILE EXISTS: the TESTER holds NO grant for `powershell -File .opencode/scripts/*`.
# It DOES hold `powershell -File .opencode/tests/*` (opencode.json, tester block). This runner
# is therefore the tester's ONLY route to BOTH halves of the gate, and it propagates the
# target script's exit code verbatim:
#   0 = clean / 1 = refused / 2 = the check could not run.
# It writes nothing, to the repo or anywhere else, and it prints the target's own output plus a
# final `EXIT: <n>` line so the reading is quotable without relying on $LASTEXITCODE.
#
# MODES
#   -Fixture <plan.md>   run check-ui-surface-declared.ps1 (the UI-surface gate) on that plan
#   -SelfTest            run check-ui-surface-declared.ps1 -SelfTest (the gate's own controls;
#                        the count is read from the run's RESULT line, never a literal)
#   -Census              run check-plan-drivability.ps1 (the ALREADY-GRANTED census, which now
#                        invokes the UI-surface gate as a CHILD and merges the exit code -- REQ-10)
#   -Issue <N>           pass an issue number instead of a fixture file
#   -WarnOnly            forward -WarnOnly to the target
#
# Usage (run from the repo root):
#   powershell -File .opencode/tests/pipeline-hygiene/fixtures/run-ui-surface-check.ps1 -Fixture .opencode/tests/pipeline-hygiene/fixtures/ac1-bare-na.md
#   powershell -File .opencode/tests/pipeline-hygiene/fixtures/run-ui-surface-check.ps1 -SelfTest
#   powershell -File .opencode/tests/pipeline-hygiene/fixtures/run-ui-surface-check.ps1 -Census -Fixture .opencode/tests/pipeline-hygiene/fixtures/ac1-bare-na.md
#
# NOTE: $ErrorActionPreference is deliberately NOT set to 'Stop'. Merging a native child's
# stderr into the output stream under 'Stop' throws NativeCommandError and would make the
# runner's reading about the runner instead of about the check (G-470).

param(
  [string]$Fixture,
  [string]$Issue,
  [switch]$WarnOnly,
  [switch]$SelfTest,
  [switch]$Census
)

# This file lives at <repo>/.opencode/tests/pipeline-hygiene/fixtures/
$repo = Split-Path -Parent (Split-Path -Parent (Split-Path -Parent (Split-Path -Parent $PSScriptRoot)))
$uiScript    = Join-Path $repo '.opencode/scripts/check-ui-surface-declared.ps1'
$censusScript = Join-Path $repo '.opencode/scripts/check-plan-drivability.ps1'

$target = if ($Census) { $censusScript } else { $uiScript }

if (-not (Test-Path -LiteralPath $target)) {
  Write-Output "ERROR: runner could not find $target (ST-1 not delivered); exit 2 = could not run"
  exit 2
}

if (-not $SelfTest -and -not $Issue -and -not $Fixture) {
  Write-Output "ERROR: pass -Fixture <plan.md>, -Issue <N>, or -SelfTest; exit 2 = could not run"
  exit 2
}

$call = @('-NoProfile', '-File', $target)
if ($SelfTest) { $call += '-SelfTest' }
if ($Issue)    { $call += @('-Issue', $Issue) }
if ($Fixture)  { $call += @('-File', $Fixture) }
if ($WarnOnly) { $call += '-WarnOnly' }

$out = & powershell @call 2>&1
$code = $LASTEXITCODE
$text = if ($out -is [array]) { $out -join "`n" } else { "$out" }

Write-Output $text
Write-Output "EXIT: $code"
exit $code
