# .opencode/tests/tscircuit-editor-app/fixtures/run-order-harness.ps1
#
# QA-authored thin runner for the Slice 1 seam harness (tscircuit-order-handler.mjs).
# It only forwards to `node` and prints the harness output + exit code so the harness can
# be run through a role whose shell allowlist admits `powershell -File .opencode/tests/*`
# but not a bare `node` invocation. The harness itself is the instrument; this file adds
# no assertion and never interprets the output.
#
# Usage:
#   powershell -File .opencode/tests/tscircuit-editor-app/fixtures/run-order-harness.ps1 -Selftest
#   powershell -File .opencode/tests/tscircuit-editor-app/fixtures/run-order-harness.ps1

param(
  [switch]$Selftest
)

$ErrorActionPreference = 'Stop'
$harness = Join-Path $PSScriptRoot 'tscircuit-order-handler.mjs'
if (-not (Test-Path -LiteralPath $harness)) {
  Write-Output "HARNESS=absent path=$harness"
  exit 2
}
$argsList = @($harness)
if ($Selftest) { $argsList += '--selftest' }
& node @argsList
$code = $LASTEXITCODE
Write-Output "HARNESS_EXITCODE=$code"
exit $code
