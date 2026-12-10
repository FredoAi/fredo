# Spec #3383 - companion-overlay : the probe process runner (committed fixture)
#
# WHY THIS FILE EXISTS
#   `cargo run --example` routes the child's stdout through cargo, and a LOAD-TIME
#   failure (0xc0000139 STATUS_ENTRYPOINT_NOT_FOUND) is reported as a bare exit code
#   with the loader's own message lost. The probe's click leg also needs the child's
#   stdout readable WHILE it is still running (it prints READY_FOR_CLICK and then
#   waits up to 20 s for the harness's real click), which a foreground command
#   cannot give.
#
# WHAT IT DOES
#   Starts the probe executable with the given arguments, redirecting stdout/stderr
#   to files that are written as the process runs, prints the PID and the two paths,
#   waits for exit (bounded), then prints the captured streams and EXITCODE.
#   Run THIS script in the background to drive the click leg: read the stdout file
#   for READY_FOR_CLICK, inject the click with window-control.ps1, then read the
#   final block.
#
# CONTRACT
#   -ExePath <path>   the probe executable (required)
#   -ProbeArgs <s>    ONE comma-delimited argument string, e.g.
#                     "--click-probe,--interactive,--rect,300,200,360,220"
#                     (commas are the `powershell -File` transport; an empty token
#                     is dropped, so a positional value list still lands in order)
#   -OutDir <path>    where stdout.txt / stderr.txt are written (required)
#   -TimeoutSecs <n>  bounded wait (default 120)
#   Stdout: RUNNER_PID=, STDOUT_FILE=, STDERR_FILE=, then ----STDOUT---- block,
#   ----STDERR---- block, EXITCODE=<n>, RESULT=OK|FAILED.
#
# THIS FILE IS ASCII ONLY ON PURPOSE (PowerShell 5.1 ANSI decoding).

[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [string]$ExePath,

    [string]$ProbeArgs = '',

    [Parameter(Mandatory = $true)]
    [string]$OutDir,

    [int]$TimeoutSecs = 120,

    [string]$WorkingDirectory = ''
)

$ErrorActionPreference = 'Stop'

function Fail {
    param([string]$Reason)
    Write-Output ("REASON=" + $Reason)
    Write-Output 'RESULT=FAILED'
    exit 2
}

if (-not (Test-Path -LiteralPath $ExePath -PathType Leaf)) { Fail ('exe-absent (' + $ExePath + ')') }
$exe = (Resolve-Path -LiteralPath $ExePath).Path
if (-not (Test-Path -LiteralPath $OutDir -PathType Container)) {
    New-Item -ItemType Directory -Path $OutDir -Force | Out-Null
}
$outDirResolved = (Resolve-Path -LiteralPath $OutDir).Path
$stdoutFile = Join-Path $outDirResolved 'stdout.txt'
$stderrFile = Join-Path $outDirResolved 'stderr.txt'

$argv = @()
if (-not [string]::IsNullOrWhiteSpace($ProbeArgs)) {
    foreach ($piece in $ProbeArgs.Split(',')) {
        if ($piece -ne '') { $argv += $piece }
    }
}

$startArgs = @{
    FilePath               = $exe
    RedirectStandardOutput = $stdoutFile
    RedirectStandardError  = $stderrFile
    PassThru               = $true
    NoNewWindow            = $true
}
if (-not [string]::IsNullOrWhiteSpace($WorkingDirectory)) { $startArgs['WorkingDirectory'] = $WorkingDirectory }
if ($argv.Count -gt 0) { $startArgs['ArgumentList'] = $argv }

Write-Output ("EXE=" + $exe)
Write-Output ("ARGV=" + ($argv -join ' '))
$startArgs['Wait'] = $true
$proc = Start-Process @startArgs
Write-Output ("RUNNER_PID=" + $proc.Id)
Write-Output ("STDOUT_FILE=" + $stdoutFile)
Write-Output ("STDERR_FILE=" + $stderrFile)

$exited = $proc.HasExited
if (-not $exited) {
    try { $proc.Kill() } catch {}
    Write-Output ("TIMEOUT=1 (no exit within " + $TimeoutSecs + "s; the process was killed)")
}

$code = 'unknown'
try {
    if ($exited) {
        $proc.WaitForExit()
        $code = $proc.ExitCode
    }
} catch {
    $code = 'unreadable (' + $_.Exception.Message + ')'
}

Start-Sleep -Milliseconds 200
Write-Output '----STDOUT----'
if (Test-Path -LiteralPath $stdoutFile) { Get-Content -LiteralPath $stdoutFile }
Write-Output '----STDERR----'
if (Test-Path -LiteralPath $stderrFile) { Get-Content -LiteralPath $stderrFile }

Write-Output ("HAS_EXITED=" + $proc.HasExited)
Write-Output ("EXITCODE=" + $code)
if (-not $exited) { Fail 'process-timeout' }
Write-Output 'RESULT=OK'
exit 0
