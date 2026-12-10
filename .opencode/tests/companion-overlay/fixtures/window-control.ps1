# Spec #3383 - companion-overlay : the WINDOW-CONTROL harness (QA-owned, committed fixture)
#
# WHY THIS FILE EXISTS
#   The overlay suite must observe the TARGET window MOVING, RESIZING, MINIMIZING/RESTORING and
#   GAINING/LOSING the OS foreground. Nothing in the shipped product does any of that: a search for
#   set_position / set_size / .minimize( / .maximize( over apps/tauri/src-tauri/src returns only
#   applications/screenshot/target.rs's banned-token assertion list, the automation bridge exposes no
#   move/resize action, and input injection is unavailable. This harness is the ONE instrument that
#   produces those state changes, from OUTSIDE the product, without touching it.
#
# WHAT IT MAY DO (and nothing else)
#   One discrete SetWindowPos (move OR resize), one ShowWindow (minimize OR restore), one
#   SetForegroundWindow (the sanctioned G-482 substitution), and - for the OS hit-testing probe -
#   ONE real left-click (cursor save -> SetCursorPos -> SendInput down+up -> cursor restore).
#   It never types, never sends a window message, never injects code into any document, and never
#   touches a process.
#
# WHAT IT REFUSES (and why that matters)
#   For every WINDOW-addressed action it resolves its subject by PROCESS plus TITLE/CLASS match and
#   REFUSES - with a named code and a non-zero exit - when the subject is absent, ambiguous, or
#   unselected. It prints EVERY candidate it considered, so a probe aimed at the wrong window is
#   visible instead of silently "working" (G-472: derive the subject's identity, refuse when it is
#   missing or ambiguous, never fall back to a plausible-but-different window;
#   Get-Process.MainWindowHandle is NOT the instrument - it reports the first visible titled window
#   of the PID and can be the debug console).
#   -Action Click is COORDINATE-addressed instead: the point itself selects the window, so a
#   -TitleMatch/-ClassMatch given with Click is reported as ignored rather than silently honoured.
#   Click REQUIRES both -X and -Y to be BOUND (a bound 0 is legal; an absent one is refused) and
#   refuses a point outside the virtual screen, because no window can receive it.
#
# EXIT CODES (distinct states, never coerced - G-315 / G-470)
#   0  performed, and the read-back shows the change (or -Action List completed)
#   2  REFUSED: could not resolve a subject or an argument (bad selector / process absent / no
#      match / ambiguous / Click without bound coordinates / Click out of bounds)
#   3  FAILED DRIVE: the call was made and the read-back shows NO change (for Click: the cursor
#      could not be placed, or SendInput inserted fewer than two events, so no click was delivered)
#   An absence is a first-class READING (exit 2 with REASON=...), never an error and never a PASS.
#
# USAGE (the tester's allowlisted form)
#   powershell -File .opencode/tests/companion-overlay/fixtures/window-control.ps1 -Action List
#   powershell -File .opencode/tests/companion-overlay/fixtures/window-control.ps1 -Action Move `
#       -TitleMatch "My App" -X 420 -Y 260
#   powershell -File .opencode/tests/companion-overlay/fixtures/window-control.ps1 -Action Resize `
#       -TitleMatch "My App" -Width 900 -Height 640
#   powershell -File .opencode/tests/companion-overlay/fixtures/window-control.ps1 -Action Minimize -TitleMatch "My App"
#   powershell -File .opencode/tests/companion-overlay/fixtures/window-control.ps1 -Action Restore  -TitleMatch "My App"
#   powershell -File .opencode/tests/companion-overlay/fixtures/window-control.ps1 -Action Foreground -TitleMatch "My App"
#   powershell -File .opencode/tests/companion-overlay/fixtures/window-control.ps1 -Action Click -X 640 -Y 380
#   Add -DryRun to print the resolved block and the planned call WITHOUT acting.
#
# THIS FILE IS ASCII ONLY ON PURPOSE: PowerShell 5.1 decodes a BOM-less .ps1 through the local ANSI
# code page, and a non-ASCII character inside a quoted string can terminate the string and unparse
# the whole script.

[CmdletBinding()]
param(
    [ValidateSet('List', 'Move', 'Resize', 'Minimize', 'Restore', 'Foreground', 'Click')]
    [string]$Action = 'List',

    [string]$ProcessName = 'fredo',
    [int]$ProcessId = 0,

    [string]$TitleMatch = '',
    [string]$ClassMatch = '',

    # Declared as STRINGS on purpose: the script parses them itself so a missing or unparseable
    # coordinate is THIS script's named refusal (exit 2), never a binder crash with an opaque exit.
    [string]$X = '',
    [string]$Y = '',
    [string]$Width = '',
    [string]$Height = '',

    [switch]$DryRun
)

$ErrorActionPreference = 'Stop'

Add-Type -Namespace Qa3383 -Name Native -MemberDefinition @'
[StructLayout(LayoutKind.Sequential)]
public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }
[StructLayout(LayoutKind.Sequential)]
public struct POINT { public int X; public int Y; }
[StructLayout(LayoutKind.Sequential)]
public struct MOUSEINPUT { public int dx; public int dy; public uint mouseData; public uint dwFlags; public uint time; public System.IntPtr dwExtraInfo; }
[StructLayout(LayoutKind.Sequential)]
public struct INPUT { public uint type; public MOUSEINPUT mi; }
public delegate bool EnumProc(System.IntPtr hWnd, System.IntPtr lParam);
[DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, System.IntPtr p);
[DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(System.IntPtr h, out uint pid);
[DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowTextW(System.IntPtr h, System.Text.StringBuilder s, int n);
[DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetClassNameW(System.IntPtr h, System.Text.StringBuilder s, int n);
[DllImport("user32.dll")] public static extern bool IsWindowVisible(System.IntPtr h);
[DllImport("user32.dll")] public static extern bool IsIconic(System.IntPtr h);
[DllImport("user32.dll")] public static extern bool GetWindowRect(System.IntPtr h, out RECT r);
[DllImport("user32.dll")] public static extern bool SetWindowPos(System.IntPtr h, System.IntPtr after, int x, int y, int cx, int cy, uint flags);
[DllImport("user32.dll")] public static extern bool ShowWindow(System.IntPtr h, int cmd);
[DllImport("user32.dll")] public static extern bool SetForegroundWindow(System.IntPtr h);
[DllImport("user32.dll")] public static extern System.IntPtr GetForegroundWindow();
[DllImport("user32.dll")] public static extern uint GetCurrentThreadId();
[DllImport("user32.dll")] public static extern bool AttachThreadInput(uint a, uint b, bool attach);
[DllImport("user32.dll", SetLastError = true)] public static extern bool SetCursorPos(int x, int y);
[DllImport("user32.dll")] public static extern bool GetCursorPos(out POINT p);
[DllImport("user32.dll", SetLastError = true)] public static extern uint SendInput(uint n, INPUT[] inputs, int cbSize);
[DllImport("user32.dll")] public static extern System.IntPtr WindowFromPoint(POINT p);
[DllImport("user32.dll")] public static extern System.IntPtr GetAncestor(System.IntPtr h, uint flags);
[DllImport("user32.dll")] public static extern int GetSystemMetrics(int index);
'@

# SetWindowPos flags
$SWP_NOSIZE = [uint32]0x0001
$SWP_NOMOVE = [uint32]0x0002
$SWP_NOZORDER = [uint32]0x0004
$SWP_NOACTIVATE = [uint32]0x0010

# ShowWindow commands
$SW_MINIMIZE = 6
$SW_RESTORE = 9

# SendInput / mouse flags
$INPUT_MOUSE = [uint32]0
$MOUSEEVENTF_LEFTDOWN = [uint32]0x0002
$MOUSEEVENTF_LEFTUP = [uint32]0x0004

# GetSystemMetrics indices (virtual screen)
$SM_XVIRTUALSCREEN = 76
$SM_YVIRTUALSCREEN = 77
$SM_CXVIRTUALSCREEN = 78
$SM_CYVIRTUALSCREEN = 79

$script:targetPid = 0
$script:candidates = New-Object System.Collections.ArrayList

function Write-Refusal {
    param([string]$Code, [string]$State)
    Write-Output ("REASON=" + $Code)
    Write-Output ("STATE=" + $State)
    Write-Output "RESULT=REFUSED"
    exit 2
}

function Write-Rect {
    param([string]$Label, $Rect)
    Write-Output ($Label + "_RECT=" + $Rect.Left + "," + $Rect.Top + "," + ($Rect.Right - $Rect.Left) + "," + ($Rect.Bottom - $Rect.Top))
}

function Get-Rect {
    param([System.IntPtr]$Handle)
    $r = New-Object Qa3383.Native+RECT
    [void][Qa3383.Native]::GetWindowRect($Handle, [ref]$r)
    return $r
}

function ConvertTo-IntOrNull {
    param([string]$Text)
    if ([string]::IsNullOrWhiteSpace($Text)) { return $null }
    $parsed = 0
    if ([int]::TryParse($Text.Trim(), [ref]$parsed)) { return $parsed }
    return $null
}

function Get-Candidates {
    $script:candidates.Clear()
    $callback = [Qa3383.Native+EnumProc] {
        param([System.IntPtr]$handle, [System.IntPtr]$lparam)
        $ownerPid = [uint32]0
        [void][Qa3383.Native]::GetWindowThreadProcessId($handle, [ref]$ownerPid)
        if ($script:targetPid -ne 0 -and [int]$ownerPid -ne $script:targetPid) { return $true }
        if (-not [Qa3383.Native]::IsWindowVisible($handle)) { return $true }
        $text = New-Object System.Text.StringBuilder 512
        [void][Qa3383.Native]::GetWindowTextW($handle, $text, $text.Capacity)
        $title = $text.ToString()
        if ([string]::IsNullOrWhiteSpace($title)) { return $true }
        $cls = New-Object System.Text.StringBuilder 256
        [void][Qa3383.Native]::GetClassNameW($handle, $cls, $cls.Capacity)
        $r = Get-Rect -Handle $handle
        [void]$script:candidates.Add([pscustomobject]@{
            Handle = [int64]$handle
            Pid    = [int]$ownerPid
            Title  = $title
            Class  = $cls.ToString()
            Left   = $r.Left
            Top    = $r.Top
            Width  = $r.Right - $r.Left
            Height = $r.Bottom - $r.Top
            Iconic = [bool][Qa3383.Native]::IsIconic($handle)
        })
        return $true
    }
    [void][Qa3383.Native]::EnumWindows($callback, [System.IntPtr]::Zero)
    return , $script:candidates
}

# ---- 0. -Action Click : coordinate-addressed, so NO window resolution ---------
#
# The click's subject is the POINT, not a selector: this is the one action that proves OS
# hit-testing (which window actually receives a click at a coordinate), so requiring a title
# match here would be a different question. It refuses rather than defaulting, and it restores
# the cursor on every path - a probe must not leave the machine's pointer moved.

if ($Action -eq 'Click') {
    if (-not ($PSBoundParameters.ContainsKey('X') -and $PSBoundParameters.ContainsKey('Y'))) {
        Write-Refusal 'click-coordinates-required' 'Click needs BOTH -X and -Y (absolute screen coordinates); there is no default point'
    }
    $clickX = ConvertTo-IntOrNull $X
    $clickY = ConvertTo-IntOrNull $Y
    if ($null -eq $clickX -or $null -eq $clickY) {
        Write-Output ("GOT_X=[" + $X + "] GOT_Y=[" + $Y + "]")
        Write-Refusal 'click-coordinate-invalid' '-X and -Y must be integers (a bound 0 is legal; a blank or non-numeric value is not)'
    }
    if (-not [string]::IsNullOrWhiteSpace($TitleMatch) -or -not [string]::IsNullOrWhiteSpace($ClassMatch)) {
        Write-Output 'SELECTOR=ignored (Click is coordinate-addressed: the point selects the window)'
    }

    $vx = [Qa3383.Native]::GetSystemMetrics($SM_XVIRTUALSCREEN)
    $vy = [Qa3383.Native]::GetSystemMetrics($SM_YVIRTUALSCREEN)
    $vw = [Qa3383.Native]::GetSystemMetrics($SM_CXVIRTUALSCREEN)
    $vh = [Qa3383.Native]::GetSystemMetrics($SM_CYVIRTUALSCREEN)
    Write-Output ("VIRTUAL_SCREEN=" + $vx + "," + $vy + "," + $vw + "," + $vh)
    if ($vw -le 0 -or $vh -le 0) {
        Write-Refusal 'virtual-screen-unreadable' 'GetSystemMetrics reported no virtual screen, so no point can be validated'
    }
    if ($clickX -lt $vx -or $clickY -lt $vy -or $clickX -ge ($vx + $vw) -or $clickY -ge ($vy + $vh)) {
        Write-Output ("GOT_X=" + $clickX + " GOT_Y=" + $clickY)
        Write-Refusal 'click-out-of-bounds' 'the point lies outside the virtual screen, so no window can receive it'
    }

    $saved = New-Object Qa3383.Native+POINT
    $haveSaved = [Qa3383.Native]::GetCursorPos([ref]$saved)
    if ($haveSaved) { Write-Output ("CURSOR_SAVED=" + $saved.X + "," + $saved.Y) }
    else { Write-Output 'CURSOR_SAVED=unreadable' }

    if ($DryRun) {
        Write-Output ("WOULD_CLICK=" + $clickX + "," + $clickY)
        Write-Output 'DRY_RUN=1 (nothing was changed)'
        Write-Output 'RESULT=OK'
        exit 0
    }

    $placed = [Qa3383.Native]::SetCursorPos($clickX, $clickY)
    $atPoint = New-Object Qa3383.Native+POINT
    [void][Qa3383.Native]::GetCursorPos([ref]$atPoint)
    Write-Output ("CURSOR_AT=" + $atPoint.X + "," + $atPoint.Y)
    if ((-not $placed) -or $atPoint.X -ne $clickX -or $atPoint.Y -ne $clickY) {
        Write-Output ("WIN32_ERROR=" + [System.Runtime.InteropServices.Marshal]::GetLastWin32Error())
        if ($haveSaved) { [void][Qa3383.Native]::SetCursorPos($saved.X, $saved.Y) }
        Write-Output 'RESULT=FAILED_DRIVE'
        Write-Output 'NOTE=the cursor could not be placed at the requested point, so no click was delivered there (a locked or non-interactive desktop reads this way)'
        exit 3
    }

    # Read-only: WHICH window owns that point (the hit-test the probe is about).
    $point = New-Object Qa3383.Native+POINT
    $point.X = $clickX
    $point.Y = $clickY
    $child = [Qa3383.Native]::WindowFromPoint($point)
    $root = [System.IntPtr]::Zero
    if ($child -ne [System.IntPtr]::Zero) { $root = [Qa3383.Native]::GetAncestor($child, [uint32]2) }
    if ($root -ne [System.IntPtr]::Zero) {
        $hitTitle = New-Object System.Text.StringBuilder 512
        [void][Qa3383.Native]::GetWindowTextW($root, $hitTitle, $hitTitle.Capacity)
        $hitClass = New-Object System.Text.StringBuilder 256
        [void][Qa3383.Native]::GetClassNameW($root, $hitClass, $hitClass.Capacity)
        Write-Output ("WINDOW_UNDER_CURSOR=0x" + ([int64]$root).ToString('X') + " title=[" + $hitTitle.ToString() + "] class=[" + $hitClass.ToString() + "]")
    }
    else {
        Write-Output 'WINDOW_UNDER_CURSOR=none'
    }

    # One left-button down + up. SendInput's RETURN VALUE is the delivery reading: it reports how
    # many events the system inserted, so 0 or 1 is a failed drive, never a PASS.
    $miDown = New-Object Qa3383.Native+MOUSEINPUT
    $miDown.dwFlags = $MOUSEEVENTF_LEFTDOWN
    $inDown = New-Object Qa3383.Native+INPUT
    $inDown.type = $INPUT_MOUSE
    $inDown.mi = $miDown

    $miUp = New-Object Qa3383.Native+MOUSEINPUT
    $miUp.dwFlags = $MOUSEEVENTF_LEFTUP
    $inUp = New-Object Qa3383.Native+INPUT
    $inUp.type = $INPUT_MOUSE
    $inUp.mi = $miUp

    $inputs = [Qa3383.Native+INPUT[]]::new(2)
    $inputs[0] = $inDown
    $inputs[1] = $inUp
    $cbSize = [System.Runtime.InteropServices.Marshal]::SizeOf([type][Qa3383.Native+INPUT])
    $sent = [Qa3383.Native]::SendInput([uint32]2, $inputs, $cbSize)
    Write-Output ("SENDINPUT_SENT=" + $sent + " of 2 (cbSize=" + $cbSize + ")")

    if ($haveSaved) { [void][Qa3383.Native]::SetCursorPos($saved.X, $saved.Y) }
    $restored = New-Object Qa3383.Native+POINT
    [void][Qa3383.Native]::GetCursorPos([ref]$restored)
    Write-Output ("CURSOR_RESTORED=" + $restored.X + "," + $restored.Y)
    Write-Output ("CLICK_SENT=" + $clickX + "," + $clickY)

    if ($sent -ne 2) {
        Write-Output ("WIN32_ERROR=" + [System.Runtime.InteropServices.Marshal]::GetLastWin32Error())
        Write-Output 'RESULT=FAILED_DRIVE'
        Write-Output 'NOTE=SendInput inserted fewer than two events, so the click was not delivered (UIPI / a non-interactive desktop reads this way)'
        exit 3
    }

    Write-Output 'RESULT=OK'
    exit 0
}

# ---- 1. Resolve the process -------------------------------------------------

if ($ProcessId -gt 0) {
    $script:targetPid = $ProcessId
    Write-Output ("PROCESS_SOURCE=ProcessId")
}
else {
    $procs = @(Get-Process -Name $ProcessName -ErrorAction SilentlyContinue)
    if ($procs.Count -eq 0) {
        Write-Output ("PROCESS_NAME=" + $ProcessName)
        Write-Refusal 'process-absent' 'no process with that name is running (absence is a reading, not an error)'
    }
    if ($procs.Count -gt 1) {
        foreach ($p in $procs) { Write-Output ("PROCESS_CANDIDATE=" + $p.Id + " " + $p.ProcessName) }
        Write-Refusal 'process-ambiguous' 'more than one process carries that name; pass -ProcessId to name the subject'
    }
    $script:targetPid = $procs[0].Id
    Write-Output ("PROCESS_SOURCE=ProcessName")
}
Write-Output ("PROCESS_PID=" + $script:targetPid)

# ---- 2. Enumerate, then select ---------------------------------------------

$all = Get-Candidates
Write-Output ("CANDIDATES=" + $all.Count)
foreach ($c in $all) {
    Write-Output ("CANDIDATE pid=" + $c.Pid + " hwnd=0x" + $c.Handle.ToString('X') + " title=[" + $c.Title + "] class=[" + $c.Class + "] rect=" + $c.Left + "," + $c.Top + "," + $c.Width + "," + $c.Height + " iconic=" + $c.Iconic)
}

if ([string]::IsNullOrWhiteSpace($TitleMatch) -and [string]::IsNullOrWhiteSpace($ClassMatch)) {
    if ($Action -eq 'List') {
        Write-Output "RESULT=OK"
        Write-Output "NOTE=no selector given; List mode reports every visible titled window of the process"
        exit 0
    }
    Write-Refusal 'selector-required' 'pass -TitleMatch and/or -ClassMatch to name the subject window'
}

$selected = @($all | Where-Object {
        $okTitle = [string]::IsNullOrWhiteSpace($TitleMatch) -or ($_.Title.IndexOf($TitleMatch, [System.StringComparison]::OrdinalIgnoreCase) -ge 0)
        $okClass = [string]::IsNullOrWhiteSpace($ClassMatch) -or ($_.Class.IndexOf($ClassMatch, [System.StringComparison]::OrdinalIgnoreCase) -ge 0)
        $okTitle -and $okClass
    })

if ($selected.Count -eq 0) {
    Write-Refusal 'no-match' 'no visible titled window of the process matches the selector'
}
if ($selected.Count -gt 1) {
    foreach ($s in $selected) { Write-Output ("MATCH_CANDIDATE hwnd=0x" + $s.Handle.ToString('X') + " title=[" + $s.Title + "]") }
    Write-Refusal 'ambiguous-match' 'the selector matches more than one window; narrow -TitleMatch or -ClassMatch'
}

$target = $selected[0]
$handle = [System.IntPtr]$target.Handle
Write-Output ("TARGET_HWND=0x" + $target.Handle.ToString('X'))
Write-Output ("TARGET_TITLE=" + $target.Title)
Write-Output ("TARGET_CLASS=" + $target.Class)
$before = Get-Rect -Handle $handle
Write-Rect -Label 'BEFORE' -Rect $before
Write-Output ("BEFORE_ICONIC=" + [Qa3383.Native]::IsIconic($handle))

if ($Action -eq 'List') {
    Write-Output "RESULT=OK"
    exit 0
}

# ---- 3. Act ----------------------------------------------------------------

$call = ''
switch ($Action) {
    'Move' {
        if (-not ($PSBoundParameters.ContainsKey('X') -and $PSBoundParameters.ContainsKey('Y'))) {
            Write-Refusal 'bad-input' 'Move needs BOTH -X and -Y'
        }
        $moveX = ConvertTo-IntOrNull $X
        $moveY = ConvertTo-IntOrNull $Y
        if ($null -eq $moveX -or $null -eq $moveY) {
            Write-Output ("GOT_X=[" + $X + "] GOT_Y=[" + $Y + "]")
            Write-Refusal 'bad-input' '-X and -Y must be integers'
        }
        if ($PSBoundParameters.ContainsKey('Width') -or $PSBoundParameters.ContainsKey('Height')) {
            Write-Refusal 'bad-input' 'Move takes -X and -Y only; use -Action Resize for a size change'
        }
        $flags = $SWP_NOSIZE -bor $SWP_NOZORDER -bor $SWP_NOACTIVATE
        $call = "SetWindowPos(hwnd,0," + $moveX + "," + $moveY + ",0,0,0x" + $flags.ToString('X') + ")"
        if ($DryRun) { break }
        [void][Qa3383.Native]::SetWindowPos($handle, [System.IntPtr]::Zero, $moveX, $moveY, 0, 0, $flags)
    }
    'Resize' {
        $sizeW = ConvertTo-IntOrNull $Width
        $sizeH = ConvertTo-IntOrNull $Height
        if ($null -eq $sizeW -or $null -eq $sizeH -or $sizeW -le 0 -or $sizeH -le 0) {
            Write-Output ("GOT_WIDTH=[" + $Width + "] GOT_HEIGHT=[" + $Height + "]")
            Write-Refusal 'bad-input' 'Resize needs a positive integer -Width and -Height'
        }
        $flags = $SWP_NOMOVE -bor $SWP_NOZORDER -bor $SWP_NOACTIVATE
        $call = "SetWindowPos(hwnd,0,0,0," + $sizeW + "," + $sizeH + ",0x" + $flags.ToString('X') + ")"
        if ($DryRun) { break }
        [void][Qa3383.Native]::SetWindowPos($handle, [System.IntPtr]::Zero, 0, 0, $sizeW, $sizeH, $flags)
    }
    'Minimize' {
        $call = 'ShowWindow(hwnd,SW_MINIMIZE)'
        if ($DryRun) { break }
        [void][Qa3383.Native]::ShowWindow($handle, $SW_MINIMIZE)
    }
    'Restore' {
        $call = 'ShowWindow(hwnd,SW_RESTORE)'
        if ($DryRun) { break }
        [void][Qa3383.Native]::ShowWindow($handle, $SW_RESTORE)
    }
    'Foreground' {
        $call = 'SetForegroundWindow(hwnd)'
        if ($DryRun) { break }
        [void][Qa3383.Native]::SetForegroundWindow($handle)
        Start-Sleep -Milliseconds 250
        if ([Qa3383.Native]::GetForegroundWindow() -ne $handle) {
            # Attempt 2 - the documented fallback: attach this thread's input to the foreground
            # window's thread, then foreground the subject, then detach.
            $fg = [Qa3383.Native]::GetForegroundWindow()
            $fgPid = [uint32]0
            $fgThread = [uint32]0
            if ($fg -ne [System.IntPtr]::Zero) {
                $fgThread = [Qa3383.Native]::GetWindowThreadProcessId($fg, [ref]$fgPid)
            }
            $self = [Qa3383.Native]::GetCurrentThreadId()
            $attached = $false
            if ($fgThread -ne 0 -and $fgThread -ne $self) {
                $attached = [Qa3383.Native]::AttachThreadInput($self, $fgThread, $true)
                Write-Output ("ATTACH_ATTEMPT=1 attached=" + $attached)
            }
            [void][Qa3383.Native]::SetForegroundWindow($handle)
            if ($attached) { [void][Qa3383.Native]::AttachThreadInput($self, $fgThread, $false) }
            Start-Sleep -Milliseconds 250
        }
    }
}

Write-Output ("CALL=" + $call)

if ($DryRun) {
    Write-Output 'DRY_RUN=1 (nothing was changed)'
    Write-Output 'RESULT=OK'
    exit 0
}

# ---- 4. Read back (the call's return value is never the verdict) ------------

Start-Sleep -Milliseconds 400
$after = Get-Rect -Handle $handle
Write-Rect -Label 'AFTER' -Rect $after
Write-Output ("AFTER_ICONIC=" + [Qa3383.Native]::IsIconic($handle))

$changed = $false
switch ($Action) {
    'Move' { $changed = ($after.Left -ne $before.Left) -or ($after.Top -ne $before.Top) }
    'Resize' { $changed = (($after.Right - $after.Left) -ne ($before.Right - $before.Left)) -or (($after.Bottom - $after.Top) -ne ($before.Bottom - $before.Top)) }
    'Minimize' { $changed = [bool][Qa3383.Native]::IsIconic($handle) }
    'Restore' { $changed = -not [bool][Qa3383.Native]::IsIconic($handle) }
    'Foreground' { $changed = ([Qa3383.Native]::GetForegroundWindow() -eq $handle) }
}

if ($Action -eq 'Foreground') {
    Write-Output ("FOREGROUND_IS_TARGET=" + ([Qa3383.Native]::GetForegroundWindow() -eq $handle))
}

if (-not $changed) {
    Write-Output 'RESULT=FAILED_DRIVE'
    Write-Output 'NOTE=the call was issued and the read-back shows no change; record this as a failed drive, never as a product PASS'
    exit 3
}

Write-Output 'RESULT=OK'
exit 0
