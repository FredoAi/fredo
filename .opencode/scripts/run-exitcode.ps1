#!/usr/bin/env pwsh
<#
.SYNOPSIS
  Run a native command and print its exit code, for sandboxes that cannot chain.

.DESCRIPTION
  The tester (and other agents) run under a deny-by-default bash sandbox that
  forbids command chaining (`;`, `&&`, `|`) and multi-statement lines. A native
  command's `$LASTEXITCODE` is only reachable in a FOLLOW-UP statement, so an AC
  that asserts a CLI exit code cannot be verified live from the shell.

  This script closes that gap: it runs the passed command and prints both the
  command output and a machine-readable `EXITCODE=<n>` line, then exits with the
  command's own code so the caller can assert it.

  It adds no behaviour to the command itself: the command's output is captured
  (piped through `Out-String` so a GUI-subsystem child is waited for) and its exit
  code is propagated. An empty stdout capture is NAMED (`STDOUT_EMPTY:`) rather
  than silently omitted.

  NO END-OF-FILE DEPENDENCE (Spec #3181 round 3, guardrail G-450). The command is
  written VERBATIM (no re-quoting across the transport, G-447) to a temp .ps1 with
  an appended `exit $LASTEXITCODE` line and run as a DETACHED child whose
  stdout/stderr are redirected to two temp FILES. The direct child is awaited with
  a bounded Wait-DetachedChild, so a grandchild that holds the child's output pipe
  can never block this wrapper: a COMPLETED child always yields both its captured
  text and its `EXITCODE=` line, and a runaway child is bounded by -TimeoutSecs.

  GUI-SUBSYSTEM CHILDREN ARE WAITED FOR (#3237). Windows PowerShell 5.1 does not
  wait for a GUI-subsystem child and leaves `$LASTEXITCODE` null -- a RELEASE
  `fredo.exe` is built `windows_subsystem = "windows"`, so a bare
  `fredo companion probe` statement used to return immediately, this wrapper read
  (and deleted) the stdout file before the child wrote, and the caller saw a silent
  0-byte capture with `EXITCODE=0`. The inner command's output is now piped through
  `Out-String`, which drains the child's stdout to EOF: the child is WAITED for and
  its real exit code reaches `EXITCODE=`.

  AN EMPTY CAPTURE IS NAMED (#3237, G-469). When the child produces no stdout
  bytes, the wrapper prints a `STDOUT_EMPTY:` warning line instead of nothing. An
  empty capture is therefore visible and can never be read as a passing output
  check; it does NOT change the exit code (a genuinely silent command still exits
  with its own code).

.PARAMETER Command
  The command line to execute (e.g. `fredo open-terminal --cli bogus`). Written
  verbatim into a temp .ps1, so the caller's sandbox chaining rules do not apply
  to the inner sequence.

.PARAMETER TimeoutSecs
  Upper bound on the child run, seconds. Default 1800 (the worst release-gate run:
  630 s fresh + 210 s dirty + payload; negatives run separately). On expiry the
  output captured so far is printed, then `TIMEOUT=<secs>` and
  `EXITCODE=timeout`, and the wrapper exits 1.

.EXAMPLE
  powershell -File .opencode/scripts/run-exitcode.ps1 -Command "fredo open-terminal --cli bogus"
  # -> {"outcome":"invalid-cli",...}
  #    EXITCODE=1

.EXAMPLE
  powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell -NoProfile -File .opencode/scripts/gate-release-artifact.ps1 -SelfTest"
  # -> ... SELFTEST: PASS
  #    EXITCODE=0
#>
param(
    [Parameter(Mandatory = $true)]
    [string]$Command,
    [int]$TimeoutSecs = 1800
)

$ErrorActionPreference = 'Continue'

# The ONE handle-whitelist spawn (G-450).
Import-Module (Join-Path $PSScriptRoot 'detach-process.psm1') -ErrorAction Stop

$tempRoot = [System.IO.Path]::GetTempPath()
$stamp = [Guid]::NewGuid().ToString('N')
$scriptPath = Join-Path $tempRoot ('fredo-run-exitcode-' + $stamp + '.ps1')
$stdoutPath = Join-Path $tempRoot ('fredo-run-exitcode-' + $stamp + '.stdout.log')
$stderrPath = Join-Path $tempRoot ('fredo-run-exitcode-' + $stamp + '.stderr.log')

# Verbatim transport (G-447): append the exit propagation line without rewriting
# the caller's command string. UTF-8 WITH BOM so PowerShell 5.1 decodes non-ASCII
# content correctly (G-315).
#
# GUI-SUBSYSTEM CHILD CAPTURE (#3237): Windows PowerShell 5.1 does NOT wait for a
# GUI-subsystem child (a RELEASE `fredo.exe` is built `windows_subsystem = "windows"`)
# and leaves `$LASTEXITCODE` null. A bare `fredo companion probe` statement therefore
# returns immediately, the trailer exits 0, and this wrapper reads (and deletes) the
# stdout file BEFORE the child writes -- a silent 0-byte capture reported as
# `EXITCODE=0`. Piping the command's output into Out-String forces PowerShell to drain
# the child's stdout stream to EOF, which WAITS for the child and populates
# `$LASTEXITCODE` with its real code. The pipe is appended to the caller's LAST
# statement (never re-quoted, G-447); a trailing `;` is dropped so the pipe stays
# syntactically valid.
$cmdText = $Command.TrimEnd()
while ($cmdText.EndsWith(';')) { $cmdText = $cmdText.Substring(0, $cmdText.Length - 1).TrimEnd() }
$trailer = "`r`nif (`$null -ne `$LASTEXITCODE) { exit `$LASTEXITCODE } else { exit 0 }`r`n"
[System.IO.File]::WriteAllText($scriptPath, ($cmdText + ' | Out-String' + $trailer), (New-Object System.Text.UTF8Encoding($true)))

$hostExe = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$argString = '-NoProfile -ExecutionPolicy Bypass -File "' + $scriptPath + '"'

$watch = [System.Diagnostics.Stopwatch]::StartNew()
$childPid = 0
try {
    # cwd is inherited from this wrapper (= the caller's cwd), so relative paths in
    # the command resolve exactly as they did in-process.
    $childPid = Start-DetachedProcess -FilePath $hostExe -ArgumentString $argString -StdOutPath $stdoutPath -StdErrPath $stderrPath
} catch {
    Write-Output ('ERROR: child launch failed: ' + $_.Exception.Message)
    Write-Output 'EXITCODE=error'
    exit 1
}

$code = Wait-DetachedChild -ProcessId $childPid -TimeoutSecs $TimeoutSecs
$watch.Stop()

$stdoutText = ''
$stderrText = ''
# Read with FILE_SHARE_READ|WRITE: the spawn helper opens the child's stdout/stderr
# with a WRITE handle that a grandchild may still hold (the very inheritance this
# wrapper guards against); File.ReadAllText's default FileShare.Read would throw a
# sharing violation and lose a completed child's transcript.
function Read-SharedText {
    param([string]$Path)
    if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) { return '' }
    $stream = $null
    $reader = $null
    try {
        $stream = [System.IO.File]::Open($Path, [System.IO.FileMode]::Open, [System.IO.FileAccess]::Read, [System.IO.FileShare]::ReadWrite)
        $reader = New-Object System.IO.StreamReader($stream)
        return $reader.ReadToEnd()
    } catch {
        return ''
    } finally {
        if ($null -ne $reader) { $reader.Dispose() } elseif ($null -ne $stream) { $stream.Dispose() }
    }
}
$stdoutText = Read-SharedText -Path $stdoutPath
$stderrText = Read-SharedText -Path $stderrPath

# ALWAYS surface the captured transcript, completed or bounded-out.
# An EMPTY stdout is NAMED, never silently folded into a green (#3237, G-469): a
# caller that asserts on output must SEE that nothing was captured, so an empty
# string can never satisfy an output check by accident.
if ([string]::IsNullOrWhiteSpace($stdoutText)) {
    Write-Output 'STDOUT_EMPTY: no stdout bytes were captured from the child (this is NOT a pass -- an empty capture cannot satisfy an output assertion)'
} else {
    Write-Output $stdoutText
}
if (-not [string]::IsNullOrEmpty($stderrText)) { Write-Output $stderrText }

if ($null -eq $code) {
    if ($watch.Elapsed.TotalSeconds -ge [Math]::Max(1, ($TimeoutSecs - 1))) {
        if ($childPid -gt 0) { try { Stop-Process -Id $childPid -Force -ErrorAction SilentlyContinue } catch {} }
        Write-Output ('TIMEOUT=' + $TimeoutSecs)
        Write-Output 'EXITCODE=timeout'
        exit 1
    }
    Write-Output 'EXITCODE=error'
    exit 1
}

$code = [int]$code
Write-Output ('EXITCODE=' + $code)
try { Remove-Item -LiteralPath $scriptPath, $stdoutPath, $stderrPath -Force -ErrorAction SilentlyContinue } catch {}
exit $code
