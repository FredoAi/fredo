# Grant-safe proof that the committed harness pin for the composition gate (#3305, AC3 / R-3)
# REDDENS when the detector module is ABSENT.
#
# WHY THIS FILE EXISTS: the TESTER holds no `apps/ui/**` edit grant, so it cannot delete the real
# detector `apps/ui/src/app/theme/composition/scanComposition.ts` to watch the harness pin redden.
# This runner instead READS the committed pin OUT of `.opencode/scripts/test-scripts.ps1` and
# executes the pin's OWN `Test-Path` guard expression with an ABSENT detector - the mutation
# control (G-476/G-520). It writes nothing into the repo.
#
# SCHEDULED AGAINST THE POST-ST-5 STATE (G-531): the pin does not exist until ST-5 lands; before
# then this runner prints REFUTED. It becomes meaningful once the `ui-composition` Test-Script is
# in `.opencode/scripts/test-scripts.ps1`. It is grant-safe for the TESTER, which holds
# `powershell -File .opencode/tests/*` (opencode.json, tester block, line 437).
#
#   exit 0 = the pin's guard is present AND reddens on an absent detector (and does NOT fire on
#            the present one) -> the property HOLDS
#   exit 1 = the guard is absent/ambiguous, missing on the tip, or did not discriminate -> REFUTED
#   exit 2 = the harness file could not be read -> could not run
#
# NOTE: $ErrorActionPreference is deliberately NOT 'Stop' around Invoke-Expression, because the
# guard's own `throw` is the reading we want; the try/catch around it is the frame.
param(
  [string]$Harness = ".opencode/scripts/test-scripts.ps1",
  [string]$Issue = "3305"
)

if (-not (Test-Path -LiteralPath $Harness)) {
  Write-Output "ERROR: harness not found: $Harness (exit 2 = could not run)"
  exit 2
}

$lines = [System.IO.File]::ReadAllLines($Harness)

# The pin's detector assignment, taken from the COMMITTED source (never restated here as if
# it were the pin's own).
$assign = @($lines | Where-Object { $_ -match '^\s*\$detector\s*=\s*"apps/ui/src/app/theme/composition/scanComposition\.ts"' })
if ($assign.Count -ne 1) { Write-Output "REFUTED: the ui-composition pin's detector assignment is absent or ambiguous (count=$($assign.Count))"; exit 1 }

# The real detector path, extracted from the pin's own assignment.
$real = [regex]::Match($assign[0], '"(apps/ui/src/app/theme/composition/scanComposition\.ts)"').Groups[1].Value
if (-not (Test-Path -LiteralPath $real)) { Write-Output "REFUTED: the detector is MISSING on the tip ($real)"; exit 1 }

# Locate the pin's Test-Path guard line, then BRACE-MATCH from it to its matching closing brace so
# the COMPLETE `if (...) { throw ... }` statement is what we execute. Executing only the `if (...) {`
# line would be an INCOMPLETE statement - a parse error the try/catch below would misread as "the
# guard fired for a PRESENT detector" (G-476/G-520). The brace-match reads STRUCTURE, not the
# message text, so it is independent of the guard/path/message wording.
$guardIdx = -1
$guardCount = 0
for ($i = 0; $i -lt $lines.Length; $i++) {
  if ($lines[$i] -match 'if \(-not \(Test-Path -LiteralPath \$detector\)\)') {
    if ($guardCount -eq 0) { $guardIdx = $i }
    $guardCount++
  }
}
if ($guardCount -ne 1) { Write-Output "REFUTED: the ui-composition pin's Test-Path guard is absent or ambiguous (count=$guardCount)"; exit 1 }

$block = New-Object System.Collections.Generic.List[string]
$depth = 0
$opened = $false
for ($i = $guardIdx; $i -lt $lines.Length; $i++) {
  $line = $lines[$i]
  $block.Add($line)
  $inStr = $false
  foreach ($ch in $line.ToCharArray()) {
    if ($ch -eq '"') { $inStr = -not $inStr; continue }
    if ($inStr) { continue }
    if ($ch -eq '{') { $depth++; $opened = $true }
    elseif ($ch -eq '}') { $depth-- }
  }
  if ($opened -and $depth -le 0) { break }
}
if (-not $opened) { Write-Output "REFUTED: the pin's guard line carries no opening brace - cannot brace-match a complete statement"; exit 1 }

$guardExpr = ($block -join "`n").Trim()
$scratchAbsent = ".opencode/tmp/$Issue/__absent__/scanComposition.ts"
if (Test-Path -LiteralPath $scratchAbsent) { Remove-Item -LiteralPath $scratchAbsent -Force }

# LEG 1 (non-vacuity): the guard must NOT fire for the PRESENT detector (else the pin reddens on a
# healthy tree).
$detector = $real
$firedPresent = $false
try { Invoke-Expression $guardExpr } catch { $firedPresent = $true }
if ($firedPresent) {
  Write-Output "REFUTED: the guard fired for a PRESENT detector ($real) - the pin would redden on a working tree"
  exit 1
}

# LEG 2 (mutation control): the guard MUST fire for an ABSENT detector, naming the path.
$detector = $scratchAbsent
$msg = ""
try { Invoke-Expression $guardExpr } catch { $msg = $_.Exception.Message }
if ([string]::IsNullOrWhiteSpace($msg)) {
  Write-Output "REFUTED: the guard did NOT redden for an ABSENT detector ($scratchAbsent)"
  exit 1
}
if ($msg -notlike "*$scratchAbsent*") {
  Write-Output "REFUTED: the guard reddened but did not NAME the absent path: $msg"
  exit 1
}

Write-Output "GUARD: committed pin's Test-Path predicate executed"
Write-Output "PRESENT: $real -> no throw"
Write-Output "ABSENT:  $scratchAbsent -> throw naming the path"
Write-Output "RESULT: CLEAN (composition pin guard reddens on absence)"
exit 0
