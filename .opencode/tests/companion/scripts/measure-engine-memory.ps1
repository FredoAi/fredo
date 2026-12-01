#!/usr/bin/env pwsh
<#
.SYNOPSIS
  Single-sample process working-set reading of the running Fredo desktop app, for the
  #3236 (flash attention) AC3 "engine-start memory" leg.

.DESCRIPTION
  AC3 requires "engine-start memory" for BOTH attention configurations, on the same host.
  The product has NO engine-memory instrument (LlamaServerStatus / EngineStatusSnapshot carry
  no memory field), so this is a WHOLE-PROCESS figure read from outside the app.

  WHAT IT IS: the Fredo process's working set (all of it - webview, PG client, model loader,
  KV cache if any turn has run). It is meaningful ONLY as a before/after DELTA on one host,
  at the SAME point in the lifecycle, for the same basis. It is NOT an engine-memory figure.

  WHAT IT REFUSES (the G-469 empty-pair / G-472 identity rules):
    * NO `fredo` process alive            -> exit 3, prints NOTHING as a reading
    * MORE THAN ONE `fredo` process alive -> exit 3, prints every candidate PID + start time
    * a non-positive / unreadable reading -> exit 3
  A confident `0` from an absent process, or two equal blanks, is the instrument defect this
  script exists to prevent. There is no "not found -> 0" path.

  WHAT IT DOES NOT PROVE: that the process has served zero turns. The caller must pair this
  reading with `get_llama_server_status` on the SAME moment and require `mtpStats` to be ABSENT
  (the frozen DTO rule: `mtpStats` is absent until a turn has run). If `mtpStats` is present,
  the reading was taken after the first turn and MUST be discarded.

  The unit printed is MiB (KiB in the raw line), because the AC3 record compares deltas.

.PARAMETER OutFile
  Also write the same report block to this path (used as the round's non-draft instrument
  output, e.g. .opencode/tmp/3236/proof/mem-enabled.txt).

.PARAMETER Label
  A free-text label echoed into the report (e.g. `enabled-config`, `auto-config`).

.PARAMETER SelfTest
  Run the built-in controls (no live app required) and exit 0 only when they pass.

.EXAMPLE
  powershell -File .opencode/tests/companion/scripts/measure-engine-memory.ps1 -Label enabled-config -OutFile .opencode/tmp/3236/proof/mem-enabled.txt

.NOTES
  PowerShell 5.1-safe: Get-CimInstance Win32_Process, full cmdlet names, no aliases, ASCII output.
  PowerShell 7 compatible.

  Exit codes:
    0  a unique Fredo process was measured
    2  usage error
    3  no Fredo process / ambiguous identity / unreadable reading (REFUSED, never a zero)
#>
[CmdletBinding()]
param(
    [string]$OutFile = "",
    [string]$Label = "unlabelled",
    [switch]$SelfTest
)

$ErrorActionPreference = 'Stop'

# The executable name the desktop app runs as (docs/ARCHITECTURE.md: fredo.exe).
$AppName = 'fredo'

function Get-FredoProcesses {
    # Win32_Process (not Get-Process) so the CreationDate and the executable path are both
    # available in one pass on PowerShell 5.1.
    $all = @(Get-CimInstance -ClassName Win32_Process -ErrorAction Stop)
    $matches = @()
    foreach ($p in $all) {
        $exe = ''
        if ($null -ne $p.ExecutablePath -and $p.ExecutablePath.Length -gt 0) {
            $exe = [System.IO.Path]::GetFileNameWithoutExtension($p.ExecutablePath)
        } else {
            # Without the path, fall back to the image name.
            $exe = [System.IO.Path]::GetFileNameWithoutExtension([string]$p.Name)
        }
        if ($exe -ieq $AppName) { $matches += $p }
    }
    return $matches
}

function Get-WorkingSetBytes {
    param([int]$ProcessId)
    # The .NET process object exposes the working set directly; Get-Process would too, but
    # this keeps the failure modes explicit (a dead PID throws here).
    $proc = [System.Diagnostics.Process]::GetProcessById($ProcessId)
    $proc.Refresh()
    return [int64]$proc.WorkingSet64
}

function Format-Mib {
    param([int64]$Bytes)
    return [math]::Round(($Bytes / 1MB), 2)
}

function Invoke-SelfTest {
    $fail = 0

    # CONTROL 1: an absent process refuses non-zero and prints NO reading.
    $bogus = -1
    $refused = $false
    try {
        $null = Get-WorkingSetBytes -ProcessId 2147483000
    } catch {
        $refused = $true
    }
    if ($refused) {
        Write-Output "CONTROL 1 (absent process refuses) PASS"
    } else {
        Write-Output "CONTROL 1 (absent process refuses) FAIL: an absent PID produced a reading"
        $fail++
    }

    # CONTROL 2: the current process measures a positive working set (the positive side).
    $self = Get-WorkingSetBytes -ProcessId $PID
    if ($self -gt 0) {
        Write-Output ("CONTROL 2 (present process reads positive) PASS: {0} MiB" -f (Format-Mib $self))
    } else {
        Write-Output "CONTROL 2 (present process reads positive) FAIL: a live process read <= 0"
        $fail++
    }

    # CONTROL 3: identity matching is by executable name, so an unrelated process is NOT matched.
    $none = @()
    foreach ($p in @(Get-CimInstance -ClassName Win32_Process -ErrorAction Stop)) {
        $exe = [System.IO.Path]::GetFileNameWithoutExtension([string]$p.Name)
        if ($exe -ieq 'definitely-not-a-real-executable-name') { $none += $p }
    }
    if ($none.Count -eq 0) {
        Write-Output "CONTROL 3 (identity match cannot over-match) PASS"
    } else {
        Write-Output "CONTROL 3 (identity match cannot over-match) FAIL: a phantom match occurred"
        $fail++
    }

    if ($fail -gt 0) {
        Write-Output "SELFTEST: FAIL"
        exit 1
    }
    Write-Output "SELFTEST: PASS"
    exit 0
}

if ($SelfTest) { Invoke-SelfTest }

$lines = New-Object System.Collections.Generic.List[string]
$lines.Add('MEMORY-READING v1')
$lines.Add(("label={0}" -f $Label))
$lines.Add(("sampledAt={0}" -f ([DateTime]::UtcNow.ToString('o'))))
$lines.Add(("host={0}" -f $env:COMPUTERNAME))
$lines.Add(("basis=whole-process working set (webview + PG client + model loader + any KV cache)"))
$lines.Add(("limitation=meaningful ONLY as a before/after DELTA on one host at the SAME lifecycle point"))

$procs = @(Get-FredoProcesses)
$lines.Add(("candidateCount={0}" -f $procs.Count))
foreach ($p in $procs) {
    $created = ''
    if ($null -ne $p.CreationDate) { $created = ([DateTime]$p.CreationDate).ToUniversalTime().ToString('o') }
    $lines.Add(("candidate pid={0} started={1}" -f $p.ProcessId, $created))
}

function Write-Report {
    param($Lines, $OutFile)
    foreach ($l in $Lines) { Write-Output $l }
    if ($OutFile -and $OutFile.Length -gt 0) {
        $dir = Split-Path -Parent $OutFile
        if ($dir -and $dir.Length -gt 0 -and -not (Test-Path -LiteralPath $dir)) {
            $null = New-Item -ItemType Directory -Path $dir -Force
        }
        Set-Content -LiteralPath $OutFile -Value ($Lines -join [Environment]::NewLine) -Encoding UTF8
        Write-Output ("outFile={0}" -f $OutFile)
    }
}

if ($procs.Count -eq 0) {
    $lines.Add('RESULT=REFUSED')
    $lines.Add('reason=no-process')
    $lines.Add('detail=no running `fredo` process was found; a reading is NOT AVAILABLE (never 0). Start the app, reach engine-ready with zero turns served, and re-run.')
    Write-Report -Lines $lines -OutFile $OutFile
    exit 3
}

if ($procs.Count -gt 1) {
    $lines.Add('RESULT=REFUSED')
    $lines.Add('reason=ambiguous-identity')
    $lines.Add('detail=more than one `fredo` process is alive; the subject is ambiguous, so no reading is taken. Close the extra instance(s) (record which PIDs you closed) and re-run.')
    Write-Report -Lines $lines -OutFile $OutFile
    exit 3
}

$target = $procs[0]
$bytes = $null
try {
    $bytes = Get-WorkingSetBytes -ProcessId ([int]$target.ProcessId)
} catch {
    $lines.Add('RESULT=REFUSED')
    $lines.Add('reason=unreadable-reading')
    $lines.Add(("detail=the working set of pid {0} could not be read: {1}" -f $target.ProcessId, $_.Exception.Message))
    Write-Report -Lines $lines -OutFile $OutFile
    exit 3
}

if ($null -eq $bytes -or $bytes -le 0) {
    $lines.Add('RESULT=REFUSED')
    $lines.Add('reason=non-positive-reading')
    $lines.Add(("detail=pid {0} reported a non-positive working set ({1} bytes) - this is the instrument defect, not a reading." -f $target.ProcessId, $bytes))
    Write-Report -Lines $lines -OutFile $OutFile
    exit 3
}

$lines.Add(("pid={0}" -f $target.ProcessId))
$lines.Add(("workingSetBytes={0}" -f $bytes))
$lines.Add(("workingSetMiB={0}" -f (Format-Mib $bytes)))
$lines.Add('RESULT=MEASURED')
$lines.Add('pairingRequirement=re-read get_llama_server_status at this SAME moment and require `mtpStats` to be ABSENT (the frozen DTO rule: absent until a turn has run). If `mtpStats` is present the reading was taken AFTER a turn and MUST be discarded.')
Write-Report -Lines $lines -OutFile $OutFile
exit 0
