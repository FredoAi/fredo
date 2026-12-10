# Spec #3383 - companion-overlay : the NATIVE screen-capture harness (committed fixture)
#
# WHY THIS FILE EXISTS
#   The ST-1 probe gate asks for a screenshot reading of the overlay window: is there a
#   flash of an unpainted/white frame after show(), does a set_position while visible
#   flash, and where does the avatar land. No agent tool in this sandbox captures the
#   NATIVE desktop (tauri_webview_screenshot reaches a Tauri webview through the MCP
#   bridge, which the probe example does not host), so the capture is a committed
#   script the Tester runs through its allowlisted `powershell -File .opencode/tests/*`.
#
# WHAT IT DOES (and nothing else)
#   Copies a rectangle of the virtual screen into a PNG, ONCE per iteration, with a
#   monotonic timestamp per frame. -Count / -IntervalMs make a BURST so a short-lived
#   frame (the show() flash window) can be sampled without a video pipeline.
#   Read-only with respect to the machine: it captures pixels and writes PNGs under
#   -OutDir. It never clicks, never types, never moves a window, never injects code.
#
# DPI
#   PowerShell is not DPI-aware by default, so CopyFromScreen would address a
#   virtualised coordinate space and every rect handed in from a Win32/physical read
#   would land in the wrong place. The script calls SetProcessDPIAware() before the
#   first capture, so -X/-Y/-Width/-Height are PHYSICAL pixels, the same space
#   GetWindowRect / inner_position report.
#
# CONTRACT
#   -X -Y -Width -Height   the region, PHYSICAL px. Omit Width/Height (or pass 0) for
#                          the whole virtual screen.
#   -OutDir                REQUIRED. Created when absent.
#   -Prefix                file stem (default `cap`).
#   -Count                 frames (default 1).
#   -IntervalMs            wait between frames (default 0).
#   Stdout lines: CAPTURE_DIR=, FRAME i=<n> at_ms=<n> path=<abs>, then RESULT=OK (exit 0)
#   or REASON=... / RESULT=FAILED (exit 2). A capture that cannot be written is a
#   FAILED INSTRUMENT, never a silent pass.
#
# THIS FILE IS ASCII ONLY ON PURPOSE: PowerShell 5.1 decodes a BOM-less .ps1 through the
# local ANSI code page, and a non-ASCII character inside a quoted string can terminate
# the string and unparse the whole script.

[CmdletBinding()]
param(
    [int]$X = 0,
    [int]$Y = 0,
    [int]$Width = 0,
    [int]$Height = 0,
    [string]$OutDir = '',
    [string]$Prefix = 'cap',
    [int]$Count = 1,
    [int]$IntervalMs = 0
)

$ErrorActionPreference = 'Stop'

function Fail {
    param([string]$Reason)
    Write-Output ("REASON=" + $Reason)
    Write-Output 'RESULT=FAILED'
    exit 2
}

if ([string]::IsNullOrWhiteSpace($OutDir)) { Fail 'outdir-required (-OutDir names where the PNGs go)' }
if ($Count -lt 1) { Fail 'count-invalid (-Count must be >= 1)' }
if ($IntervalMs -lt 0) { Fail 'interval-invalid (-IntervalMs must be >= 0)' }

Add-Type -AssemblyName System.Drawing
Add-Type -Namespace Qa3383Capture -Name Native -MemberDefinition @'
[DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
[DllImport("user32.dll")] public static extern int GetSystemMetrics(int index);
'@

# Physical-pixel coordinate space for this process.
[void][Qa3383Capture.Native]::SetProcessDPIAware()

$SM_XVIRTUALSCREEN = 76
$SM_YVIRTUALSCREEN = 77
$SM_CXVIRTUALSCREEN = 78
$SM_CYVIRTUALSCREEN = 79

$vx = [Qa3383Capture.Native]::GetSystemMetrics($SM_XVIRTUALSCREEN)
$vy = [Qa3383Capture.Native]::GetSystemMetrics($SM_YVIRTUALSCREEN)
$vw = [Qa3383Capture.Native]::GetSystemMetrics($SM_CXVIRTUALSCREEN)
$vh = [Qa3383Capture.Native]::GetSystemMetrics($SM_CYVIRTUALSCREEN)
Write-Output ("VIRTUAL_SCREEN=" + $vx + "," + $vy + "," + $vw + "," + $vh)

if ($vw -le 0 -or $vh -le 0) { Fail 'virtual-screen-unreadable' }

if ($Width -le 0 -or $Height -le 0) {
    $X = $vx
    $Y = $vy
    $Width = $vw
    $Height = $vh
    Write-Output 'REGION=virtual-screen'
}
else {
    Write-Output ("REGION=" + $X + "," + $Y + "," + $Width + "," + $Height)
}

if (-not (Test-Path -LiteralPath $OutDir -PathType Container)) {
    New-Item -ItemType Directory -Path $OutDir -Force | Out-Null
}
$resolvedOut = (Resolve-Path -LiteralPath $OutDir).Path
Write-Output ("CAPTURE_DIR=" + $resolvedOut)

$clock = [System.Diagnostics.Stopwatch]::StartNew()
$failures = 0

for ($i = 0; $i -lt $Count; $i++) {
    $atMs = $clock.ElapsedMilliseconds
    $path = Join-Path $resolvedOut ("{0}-{1:000}-{2}.png" -f $Prefix, $i, $atMs)
    try {
        $bitmap = New-Object System.Drawing.Bitmap $Width, $Height
        $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
        try {
            $graphics.CopyFromScreen($X, $Y, 0, 0, (New-Object System.Drawing.Size $Width, $Height))
        }
        finally {
            $graphics.Dispose()
        }
        try {
            $bitmap.Save($path, [System.Drawing.Imaging.ImageFormat]::Png)
        }
        finally {
            $bitmap.Dispose()
        }
        Write-Output ("FRAME i=" + $i + " at_ms=" + $atMs + " path=" + $path)
    }
    catch {
        $failures++
        Write-Output ("FRAME_FAILED i=" + $i + " at_ms=" + $atMs + " error=" + $_.Exception.Message)
    }
    if ($i -lt ($Count - 1) -and $IntervalMs -gt 0) {
        Start-Sleep -Milliseconds $IntervalMs
    }
}

if ($failures -gt 0) { Fail ('capture-failed (' + $failures + ' frame(s) could not be written)') }
Write-Output 'RESULT=OK'
exit 0
