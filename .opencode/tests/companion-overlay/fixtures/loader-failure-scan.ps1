# Spec #3383 - companion-overlay : loader-failure scanner (committed diagnostic fixture)
#
# WHY THIS FILE EXISTS
#   A process that dies at load with 0xc0000139 STATUS_ENTRYPOINT_NOT_FOUND reports a
#   bare exit code to the caller: the loader's own sentence ("The procedure entry
#   point <symbol> could not be located in the dynamic link library <module>") is not
#   written to the child's redirected stderr for a console child started by
#   Start-Process, so the one reading that names the missing symbol is otherwise
#   unreachable. Windows DOES record the fault in the Application event log, and this
#   script reads it. Read-only.
#
# CONTRACT
#   -ProcessName <name>  substring matched against the event message (default overlay_probe)
#   -MaxEvents <n>       how many recent Application-log records to scan (default 200)
#   -Minutes <n>         only records newer than this many minutes (default 60)
#   Stdout: SCANNED=<n>, one MATCH block per hit (time/provider/id/message), MATCHES=<n>,
#   then RESULT=OK (exit 0) or RESULT=FAILED (exit 2) when the log is unreadable.
#
# THIS FILE IS ASCII ONLY ON PURPOSE (PowerShell 5.1 ANSI decoding).

[CmdletBinding()]
param(
    [string]$ProcessName = 'overlay_probe',
    [int]$MaxEvents = 200,
    [int]$Minutes = 60
)

$ErrorActionPreference = 'Stop'

function Fail {
    param([string]$Reason)
    Write-Output ("REASON=" + $Reason)
    Write-Output 'RESULT=FAILED'
    exit 2
}

try {
    $since = (Get-Date).AddMinutes(-1 * $Minutes)
    $events = @(Get-WinEvent -FilterHashtable @{ LogName = 'Application'; StartTime = $since } -MaxEvents $MaxEvents -ErrorAction Stop)
}
catch {
    Fail ('event-log-unreadable (' + $_.Exception.Message + ')')
}

Write-Output ("SCANNED=" + $events.Count)
$matches = 0
foreach ($e in $events) {
    $message = ''
    try { $message = [string]$e.Message } catch { $message = '' }
    if ($message -and $message.IndexOf($ProcessName, [System.StringComparison]::OrdinalIgnoreCase) -ge 0) {
        $matches++
        Write-Output '----MATCH----'
        Write-Output ("TIME=" + $e.TimeCreated.ToString('o'))
        Write-Output ("PROVIDER=" + $e.ProviderName)
        Write-Output ("ID=" + $e.Id)
        Write-Output ("LEVEL=" + $e.LevelDisplayName)
        Write-Output ("MESSAGE=" + ($message -replace "`r`n", ' | '))
    }
}
Write-Output ("MATCHES=" + $matches)
Write-Output 'RESULT=OK'
exit 0
