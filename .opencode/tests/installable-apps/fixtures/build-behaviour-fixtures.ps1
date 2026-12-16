# Spec #3465 - QA recipe wrapper : run the committed behaviour-fixture generator from the
# Tester's allowlisted `powershell -File .opencode/tests/*` form.
#
# The generator itself is `.opencode/tests/installable-apps/fixtures/build-behaviour-fixtures.mjs`
# (Node built-ins only, deterministic archives, writes under -out default
# `.opencode/tmp/3147/fixtures/behaviour`). This wrapper forwards EVERY argument unchanged
# and propagates the generator's exit code; it adds no behaviour of its own.
#
# USAGE
#   powershell -File .opencode/tests/installable-apps/fixtures/build-behaviour-fixtures.ps1
#   powershell -File .opencode/tests/installable-apps/fixtures/build-behaviour-fixtures.ps1 --verify
#   powershell -File .opencode/tests/installable-apps/fixtures/build-behaviour-fixtures.ps1 --help
#
# EXIT CODES: 0 = generator exit 0; the generator's own non-zero code is propagated
# (RESULT=FAILED_DRIVE); 2 = REFUSED (generator file missing or node unavailable).
#
# THIS FILE IS ASCII ONLY ON PURPOSE: PowerShell 5.1 decodes a BOM-less .ps1 through the
# local ANSI code page, and a non-ASCII character inside a quoted string can terminate the
# string and unparse the whole script.

$ErrorActionPreference = 'Stop'

$generator = Join-Path $PSScriptRoot 'build-behaviour-fixtures.mjs'
if (-not (Test-Path -LiteralPath $generator -PathType Leaf)) {
    Write-Output 'REASON=generator-missing'
    Write-Output ('STATE=expected the committed generator at ' + $generator)
    Write-Output 'RESULT=REFUSED'
    exit 2
}
Write-Output ('GENERATOR=' + $generator)

$nodeCmd = Get-Command node -ErrorAction SilentlyContinue
if ($null -eq $nodeCmd) {
    Write-Output 'REASON=node-missing'
    Write-Output 'STATE=no node executable on PATH (the generator uses Node built-ins only)'
    Write-Output 'RESULT=REFUSED'
    exit 2
}
$nodeExe = [string]$nodeCmd.Source
Write-Output ('NODE=' + $nodeExe)

$forward = @()
foreach ($a in $args) { $forward += [string]$a }
if ($forward.Count -eq 0) {
    & $nodeExe $generator
} else {
    & $nodeExe $generator @forward
}
$code = $LASTEXITCODE
Write-Output ('NODE_EXIT=' + $code)
if ($code -ne 0) {
    Write-Output 'RESULT=FAILED_DRIVE'
    exit $code
}
Write-Output 'RESULT=OK'
exit 0
