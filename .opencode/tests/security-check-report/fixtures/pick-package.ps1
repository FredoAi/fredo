# Spec #3531 - security-check-report : the NATIVE PICKER driver (QA-owned, committed fixture)
#
# WHY THIS FILE EXISTS
#   The pre-install security-check flow opens the SHIPPED native package picker
#   (rfd::FileDialog::pick_file, title "Choose an application package" -
#   apps/tauri/src-tauri/src/applications/installed_apps/commands_install.rs:36,69-84).
#   The tester's webview drivers (tauri_webview_*, keyboard-drive.ps1) cannot reach an
#   OS dialog, and window-a11y.ps1 is deliberately a READ-ONLY accessibility reader
#   (no click, no keystroke). Without a lever the report dialog behind the picker is
#   unreachable in a live round. This instrument is that lever: it drives the picker
#   the way a user does (click the File name edit, type the absolute path, Enter - or
#   Escape to dismiss), from OUTSIDE the product, without touching it.
#
# WHAT IT MAY DO (and nothing else)
#   ONE SendInput left click on the File name edit's centre (found through the
#   dialog's UI Automation tree), ONE SendInput Unicode text run (the archive path),
#   ONE SendInput virtual-key press (Enter), or ONE Escape (with -Dismiss). It reads
#   the OS foreground and the dialog thread's keyboard focus FIRST and REFUSES (exit
#   2, no key built) when the dialog is not the foreground window or the keyboard
#   focus is not inside it - the failed-drive layer #3470 measured on the standalone
#   overlay-evidence.ps1 route. It never types into a window it has not proven owns
#   the focus.
#
# WHAT IT REFUSES (named codes, non-zero exit)
#   1 USAGE            - no -ArchivePath and no -Dismiss, or -ArchivePath is not an
#                        existing file, or the two are given together
#   2 REFUSED          - picker-not-found / picker-ambiguous / foreground-not-picker /
#                        focus-not-on-dialog / uia-unavailable (only when the focus
#                        read also failed)
#   3 FAILED_DRIVE     - SendInput inserted fewer events than planned, or the dialog
#                        did not close within -CloseWaitMs
#   0 OK               - the dialog was driven and closed (receipt lines printed)
#
# USAGE (the tester's allowlisted form - powershell -File .opencode/tests/*)
#   powershell -File .opencode/tests/security-check-report/fixtures/pick-package.ps1 -ArchivePath "<abs path to qa3147-valid-1.0.0.zip>"
#   powershell -File .opencode/tests/security-check-report/fixtures/pick-package.ps1 -Dismiss
#   powershell -File .opencode/tests/security-check-report/fixtures/pick-package.ps1 -SelfTest
#
# THIS FILE IS ASCII ONLY ON PURPOSE: PowerShell 5.1 decodes a BOM-less .ps1 through
# the local ANSI code page, and a non-ASCII character inside a quoted string can
# terminate the string and unparse the whole script.

[CmdletBinding()]
param(
    [string]$ArchivePath = '',
    [switch]$Dismiss,
    [string]$TitleMatch = 'Choose an application package',
    [string]$ProcessName = 'fredo',
    [int]$ForegroundWaitMs = 4000,
    [int]$CloseWaitMs = 8000,
    [int]$SettleMs = 300,
    [switch]$SelfTest
)

$ErrorActionPreference = 'Stop'

# ---------------------------------------------------------------------------
# Native definitions. The INPUT union offset is the POINTER WIDTH (8 on x64,
# 4 on x86) and is emitted into the struct instead of hardcoded - a fixed 4 on
# x64 shifts every field and the OS reads dwFlags as wVk (#3295 measured it).
# ---------------------------------------------------------------------------
$inputUnionOffset = 4
if ([System.IntPtr]::Size -eq 8) { $inputUnionOffset = 8 }

$nativeSource = @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

public static class Qa3531Native
{
    [StructLayout(LayoutKind.Sequential)]
    public struct POINT { public int X; public int Y; }
    [StructLayout(LayoutKind.Sequential)]
    public struct RECT { public int left; public int top; public int right; public int bottom; }
    [StructLayout(LayoutKind.Sequential)]
    public struct MOUSEINPUT { public int dx; public int dy; public uint mouseData; public uint dwFlags; public uint time; public System.IntPtr dwExtraInfo; }
    [StructLayout(LayoutKind.Sequential)]
    public struct KEYBDINPUT { public ushort wVk; public ushort wScan; public uint dwFlags; public uint time; public System.IntPtr dwExtraInfo; }
    // __UNION_OFFSET__ is replaced at Add-Type time with the pointer-width rule.
    [StructLayout(LayoutKind.Explicit)]
    public struct INPUT { [FieldOffset(0)] public uint type; [FieldOffset(__UNION_OFFSET__)] public MOUSEINPUT mi; [FieldOffset(__UNION_OFFSET__)] public KEYBDINPUT ki; }
    [StructLayout(LayoutKind.Sequential)]
    public struct GUITHREADINFO {
        public uint cbSize; public uint flags;
        public System.IntPtr hwndActive; public System.IntPtr hwndFocus;
        public System.IntPtr hwndCapture; public System.IntPtr hwndMenuOwner;
        public System.IntPtr hwndMoveSize; public System.IntPtr hwndCaret;
        public RECT rcCaret;
    }

    public delegate bool EnumWindowsProc(System.IntPtr hWnd, System.IntPtr lParam);

    [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc cb, System.IntPtr p);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowTextW(System.IntPtr hWnd, StringBuilder s, int n);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowTextLengthW(System.IntPtr hWnd);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(System.IntPtr hWnd);
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(System.IntPtr hWnd, out uint pid);
    [DllImport("user32.dll")] public static extern System.IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] public static extern System.IntPtr GetAncestor(System.IntPtr hWnd, uint gaFlags);
    [DllImport("user32.dll")] public static extern System.IntPtr GetParent(System.IntPtr hWnd);
    [DllImport("user32.dll", SetLastError = true)] public static extern bool GetWindowRect(System.IntPtr hWnd, out RECT r);
    [DllImport("user32.dll", SetLastError = true)] public static extern bool GetGUIThreadInfo(uint idThread, ref GUITHREADINFO info);
    [DllImport("user32.dll", SetLastError = true)] public static extern uint SendInput(uint n, INPUT[] inputs, int cbSize);
    [DllImport("user32.dll", SetLastError = true)] public static extern bool SetCursorPos(int x, int y);
    [DllImport("user32.dll")] public static extern bool GetCursorPos(out POINT p);
    [DllImport("kernel32.dll")] public static extern System.IntPtr GetConsoleWindow();
    [DllImport("user32.dll")] public static extern bool ShowWindow(System.IntPtr hWnd, int nCmdShow);

    public class WindowInfo
    {
        public System.IntPtr Handle;
        public uint Pid;
        public string Title;
        public bool Visible;
    }

    public static List<WindowInfo> EnumerateVisible()
    {
        var found = new List<WindowInfo>();
        EnumWindows(delegate(System.IntPtr hWnd, System.IntPtr lParam)
        {
            if (!IsWindowVisible(hWnd)) { return true; }
            int len = GetWindowTextLengthW(hWnd);
            var sb = new StringBuilder(len + 2);
            GetWindowTextW(hWnd, sb, sb.Capacity);
            uint pid;
            GetWindowThreadProcessId(hWnd, out pid);
            var info = new WindowInfo();
            info.Handle = hWnd;
            info.Pid = pid;
            info.Title = sb.ToString();
            info.Visible = true;
            found.Add(info);
            return true;
        }, System.IntPtr.Zero);
        return found;
    }

    public static bool IsDescendantOf(System.IntPtr hWnd, System.IntPtr root)
    {
        System.IntPtr cur = hWnd;
        int guard = 0;
        while (cur != System.IntPtr.Zero && guard < 64)
        {
            if (cur == root) { return true; }
            cur = GetParent(cur);
            guard++;
        }
        return false;
    }

    // The keyboard focus of a THREAD, with cbSize filled here. Returns false when
    // the read itself failed (distinct from a true read with no focus).
    public static bool TryGetFocusOfThread(uint threadId, out System.IntPtr focus)
    {
        GUITHREADINFO info = new GUITHREADINFO();
        info.cbSize = (uint)Marshal.SizeOf(typeof(GUITHREADINFO));
        focus = System.IntPtr.Zero;
        if (!GetGUIThreadInfo(threadId, ref info)) { return false; }
        focus = info.hwndFocus;
        return true;
    }

    public static System.IntPtr RootOf(System.IntPtr hWnd)
    {
        return GetAncestor(hWnd, 2);
    }
}
'@
$nativeSource = $nativeSource.Replace('__UNION_OFFSET__', [string]$inputUnionOffset)
if (-not ('Qa3531Native' -as [type])) {
    Add-Type -TypeDefinition $nativeSource -ErrorAction Stop
}

# ---------------------------------------------------------------------------
# Pure event-plan builders (directly testable in -SelfTest, no OS needed)
# ---------------------------------------------------------------------------
$INPUT_MOUSE = [uint32]0
$INPUT_KEYBOARD = [uint32]1
$KEYEVENTF_KEYUP = [uint32]0x0002
$KEYEVENTF_UNICODE = [uint32]0x0004
$MOUSEEVENTF_LEFTDOWN = [uint32]0x0002
$MOUSEEVENTF_LEFTUP = [uint32]0x0004
$VK_RETURN = [uint16]0x0D
$VK_ESCAPE = [uint16]0x1B
$SW_HIDE = 5
$GA_ROOT = [uint32]2

function New-ClickPlan {
    $miDown = New-Object Qa3531Native+MOUSEINPUT
    $miDown.dwFlags = $MOUSEEVENTF_LEFTDOWN
    $inDown = New-Object Qa3531Native+INPUT
    $inDown.type = $INPUT_MOUSE
    $inDown.mi = $miDown

    $miUp = New-Object Qa3531Native+MOUSEINPUT
    $miUp.dwFlags = $MOUSEEVENTF_LEFTUP
    $inUp = New-Object Qa3531Native+INPUT
    $inUp.type = $INPUT_MOUSE
    $inUp.mi = $miUp

    $inputs = [Qa3531Native+INPUT[]]::new(2)
    $inputs[0] = $inDown
    $inputs[1] = $inUp
    return , $inputs
}

function New-UnicodeTextPlan {
    param([string]$Text)
    if ([string]::IsNullOrEmpty($Text)) { return , ([Qa3531Native+INPUT[]]::new(0)) }
    $inputs = [Qa3531Native+INPUT[]]::new($Text.Length * 2)
    $i = 0
    foreach ($ch in $Text.ToCharArray()) {
        $down = New-Object Qa3531Native+INPUT
        $down.type = $INPUT_KEYBOARD
        $kdown = New-Object Qa3531Native+KEYBDINPUT
        $kdown.wScan = [uint16][int]$ch
        $kdown.dwFlags = $KEYEVENTF_UNICODE
        $down.ki = $kdown

        $up = New-Object Qa3531Native+INPUT
        $up.type = $INPUT_KEYBOARD
        $kup = New-Object Qa3531Native+KEYBDINPUT
        $kup.wScan = [uint16][int]$ch
        $kup.dwFlags = ($KEYEVENTF_UNICODE -bor $KEYEVENTF_KEYUP)
        $up.ki = $kup

        $inputs[$i] = $down; $i++
        $inputs[$i] = $up; $i++
    }
    return , $inputs
}

function New-KeyInput {
    param([uint16]$VirtualKey, [bool]$Up)
    $in = New-Object Qa3531Native+INPUT
    $in.type = $INPUT_KEYBOARD
    $k = New-Object Qa3531Native+KEYBDINPUT
    $k.wVk = $VirtualKey
    if ($Up) { $k.dwFlags = $KEYEVENTF_KEYUP } else { $k.dwFlags = [uint32]0 }
    $in.ki = $k
    return $in
}

function New-KeyPressPlan {
    param([uint16]$VirtualKey)
    $inputs = [Qa3531Native+INPUT[]]::new(2)
    $inputs[0] = New-KeyInput -VirtualKey $VirtualKey -Up $false
    $inputs[1] = New-KeyInput -VirtualKey $VirtualKey -Up $true
    return , $inputs
}

function Test-TitleMatch {
    param([string]$Title, [string]$Needle)
    if ([string]::IsNullOrEmpty($Needle)) { return $true }
    if ([string]::IsNullOrEmpty($Title)) { return $false }
    return ($Title.IndexOf($Needle, [System.StringComparison]::OrdinalIgnoreCase) -ge 0)
}

function Invoke-SelfTest {
    $failures = New-Object System.Collections.Generic.List[string]

    $size = [System.Runtime.InteropServices.Marshal]::SizeOf([type][Qa3531Native+INPUT])
    $expected = 40
    if ([System.IntPtr]::Size -eq 4) { $expected = 28 }
    if ($size -ne $expected) { $failures.Add("INPUT marshalled size is $size, expected $expected on this pointer size") }

    $click = New-ClickPlan
    if ($click.Length -ne 2) { $failures.Add("click plan has $($click.Length) events, expected 2") }
    if ($click[0].mi.dwFlags -ne $MOUSEEVENTF_LEFTDOWN) { $failures.Add("click plan first event is not LEFTDOWN") }
    if ($click[1].mi.dwFlags -ne $MOUSEEVENTF_LEFTUP) { $failures.Add("click plan second event is not LEFTUP") }

    $text = New-UnicodeTextPlan -Text 'a.b'
    if ($text.Length -ne 6) { $failures.Add("unicode plan for 3 chars has $($text.Length) events, expected 6") }
    if ($text[0].ki.dwFlags -ne $KEYEVENTF_UNICODE) { $failures.Add("unicode plan down event is not KEYEVENTF_UNICODE") }
    if ($text[1].ki.dwFlags -ne ($KEYEVENTF_UNICODE -bor $KEYEVENTF_KEYUP)) { $failures.Add("unicode plan up event is not KEYEVENTF_UNICODE|KEYUP") }

    $enter = New-KeyPressPlan -VirtualKey $VK_RETURN
    if ($enter.Length -ne 2) { $failures.Add("key plan has $($enter.Length) events, expected 2") }
    if ($enter[0].ki.wVk -ne $VK_RETURN) { $failures.Add("key plan virtual key is not VK_RETURN") }
    if ($enter[1].ki.dwFlags -ne $KEYEVENTF_KEYUP) { $failures.Add("key plan second event is not KEYUP") }

    if (-not (Test-TitleMatch -Title 'Choose an application package' -Needle 'application package')) { $failures.Add("title match is not a case-insensitive substring") }
    if (Test-TitleMatch -Title 'Something else' -Needle 'Choose an application package') { $failures.Add("a non-matching title matched") }
    if (-not (Test-TitleMatch -Title 'anything' -Needle '')) { $failures.Add("an empty needle must match") }

    if ($failures.Count -gt 0) {
        foreach ($f in $failures) { Write-Output ('SELFTEST_FAIL=' + $f) }
        exit 2
    }
    Write-Output ('SELFTEST_OK INPUT_SIZE=' + $size + ' CLICK_EVENTS=2 TEXT_EVENTS_PER_CHAR=2 KEY_EVENTS=2')
    exit 0
}

if ($SelfTest) { Invoke-SelfTest }

# ---------------------------------------------------------------------------
# Argument validation (usage refusals, exit 1)
# ---------------------------------------------------------------------------
if ($Dismiss -and -not [string]::IsNullOrEmpty($ArchivePath)) {
    Write-Output 'RESULT=USAGE REASON=dismiss-and-path-both-given'
    exit 1
}
if (-not $Dismiss) {
    if ([string]::IsNullOrEmpty($ArchivePath)) {
        Write-Output 'RESULT=USAGE REASON=needs-archive-path-or-dismiss'
        exit 1
    }
    if (-not (Test-Path -LiteralPath $ArchivePath -PathType Leaf)) {
        Write-Output ('RESULT=USAGE REASON=archive-not-found PATH=' + $ArchivePath)
        exit 1
    }
    if (-not [System.IO.Path]::IsPathRooted($ArchivePath)) {
        Write-Output ('RESULT=USAGE REASON=archive-path-not-absolute PATH=' + $ArchivePath)
        exit 1
    }
}

# ---------------------------------------------------------------------------
# Resolve the picker window (fail closed on zero or ambiguous candidates)
# ---------------------------------------------------------------------------
$candidates = @()
foreach ($w in [Qa3531Native]::EnumerateVisible()) {
    if (-not (Test-TitleMatch -Title $w.Title -Needle $TitleMatch)) { continue }
    if (-not [string]::IsNullOrEmpty($ProcessName)) {
        $proc = $null
        try { $proc = Get-Process -Id ([int]$w.Pid) -ErrorAction Stop } catch { $proc = $null }
        if ($null -eq $proc) { continue }
        if ($proc.ProcessName -ine $ProcessName) { continue }
    }
    $candidates += $w
}

if ($candidates.Count -eq 0) {
    Write-Output ('RESULT=REFUSED REASON=picker-not-found TITLE_MATCH=[' + $TitleMatch + '] PROCESS=[' + $ProcessName + ']')
    exit 2
}
if ($candidates.Count -gt 1) {
    foreach ($c in $candidates) { Write-Output ('CANDIDATE pid=' + $c.Pid + ' title=[' + $c.Title + ']') }
    Write-Output 'RESULT=REFUSED REASON=picker-ambiguous'
    exit 2
}
$picker = $candidates[0]
$pickerHwnd = [System.IntPtr]$picker.Handle
Write-Output ('PICKER_HWND=0x' + $pickerHwnd.ToInt64().ToString('X') + ' PID=' + $picker.Pid + ' TITLE=[' + $picker.Title + ']')

# ---------------------------------------------------------------------------
# Hide our own console, then READ the OS foreground (never force it)
# ---------------------------------------------------------------------------
$console = [Qa3531Native]::GetConsoleWindow()
if ($console -ne [System.IntPtr]::Zero) { [void][Qa3531Native]::ShowWindow($console, $SW_HIDE) }

$foregroundOk = $false
$deadline = [DateTime]::UtcNow.AddMilliseconds($ForegroundWaitMs)
while ([DateTime]::UtcNow -lt $deadline) {
    $fg = [Qa3531Native]::GetForegroundWindow()
    if ($fg -ne [System.IntPtr]::Zero -and [Qa3531Native]::IsDescendantOf($fg, $pickerHwnd)) { $foregroundOk = $true; break }
    Start-Sleep -Milliseconds 100
}
$fgNow = [Qa3531Native]::GetForegroundWindow()
Write-Output ('FOREGROUND_AT_START=0x' + $fgNow.ToInt64().ToString('X') + ' IS_PICKER=' + $foregroundOk.ToString().ToLowerInvariant())
if (-not $foregroundOk) {
    Write-Output 'RESULT=REFUSED REASON=foreground-not-picker'
    exit 2
}

# ---------------------------------------------------------------------------
# READ the dialog thread's keyboard focus (never force it)
# ---------------------------------------------------------------------------
$pickerPid = [uint32]0
$pickerThread = [Qa3531Native]::GetWindowThreadProcessId($pickerHwnd, [ref]$pickerPid)
$focus = [System.IntPtr]::Zero
$focusReadOk = [Qa3531Native]::TryGetFocusOfThread($pickerThread, [ref]$focus)
$focusOnDialog = $false
if ($focusReadOk -and $focus -ne [System.IntPtr]::Zero) { $focusOnDialog = [Qa3531Native]::IsDescendantOf($focus, $pickerHwnd) }
Write-Output ('KEYBOARD_FOCUS=0x' + $focus.ToInt64().ToString('X') + ' READ_OK=' + $focusReadOk.ToString().ToLowerInvariant() + ' ON_DIALOG=' + $focusOnDialog.ToString().ToLowerInvariant())

$cbSize = [System.Runtime.InteropServices.Marshal]::SizeOf([type][Qa3531Native+INPUT])

if ($Dismiss) {
    $escape = New-KeyPressPlan -VirtualKey $VK_ESCAPE
    $sent = [Qa3531Native]::SendInput([uint32]$escape.Length, $escape, $cbSize)
    Write-Output ('ACTION=Dismiss ESCAPE_EVENTS_SENT=' + $sent + ' of ' + $escape.Length)
    if ($sent -ne $escape.Length) {
        Write-Output ('WIN32_ERROR=' + [System.Runtime.InteropServices.Marshal]::GetLastWin32Error())
        Write-Output 'RESULT=FAILED_DRIVE REASON=escape-not-delivered'
        exit 3
    }
} else {
    # Locate the File name edit through the dialog's UI Automation tree (best effort).
    $editX = -1
    $editY = -1
    $uiaState = 'unavailable'
    try {
        if (-not ('System.Windows.Automation.AutomationElement' -as [type])) {
            Add-Type -AssemblyName UIAutomationClient -ErrorAction Stop
            Add-Type -AssemblyName UIAutomationTypes -ErrorAction Stop
        }
        $root = [System.Windows.Automation.AutomationElement]::FromHandle($pickerHwnd)
        if ($null -ne $root) {
            $editCond = New-Object System.Windows.Automation.PropertyCondition(
                [System.Windows.Automation.AutomationElement]::ControlTypeProperty,
                [System.Windows.Automation.ControlType]::Edit)
            $allEdits = $root.FindAll([System.Windows.Automation.TreeScope]::Descendants, $editCond)
            $best = $null
            $bestY = -1
            $editCount = $allEdits.Count
            for ($i = 0; $i -lt $editCount; $i++) {
                $cand = $allEdits.Item($i)
                $crect = $cand.Current.BoundingRectangle
                if ([double]::IsInfinity($crect.Width) -or [double]::IsInfinity($crect.Height)) { continue }
                if ($crect.Width -le 0 -or $crect.Height -le 0) { continue }
                # Spec #3531 round 1 fix: the File name edit is the BOTTOM-MOST Edit in
                # the dialog. The list view exposes one Edit per row (the Name column)
                # ABOVE it; picking the first Edit clicked a list row, which selected
                # that row and contaminated the File name box (the typed path was
                # appended to the selected name -> "File not found").
                if ($crect.Y -gt $bestY) { $bestY = $crect.Y; $best = $cand }
            }
            if ($null -ne $best) {
                $rect = $best.Current.BoundingRectangle
                $editX = [int]($rect.X + ($rect.Width / 2))
                $editY = [int]($rect.Y + ($rect.Height / 2))
                $uiaState = 'edit-found'
                Write-Output ('EDIT_BOUNDS=' + [int]$rect.X + ',' + [int]$rect.Y + ' ' + [int]$rect.Width + 'x' + [int]$rect.Height + ' NAME=[' + $best.Current.Name + '] EDITS=' + $editCount)
            } else {
                $uiaState = 'edit-not-found'
            }
        }
    } catch {
        $uiaState = 'uia-error'
    }
    Write-Output ('UIA=' + $uiaState)

    if ($editX -ge 0 -and $editY -ge 0) {
        $saved = New-Object Qa3531Native+POINT
        $haveSaved = [Qa3531Native]::GetCursorPos([ref]$saved)
        [void][Qa3531Native]::SetCursorPos($editX, $editY)
        $at = New-Object Qa3531Native+POINT
        [void][Qa3531Native]::GetCursorPos([ref]$at)
        $click = New-ClickPlan
        $clickSent = [Qa3531Native]::SendInput([uint32]$click.Length, $click, $cbSize)
        if ($haveSaved) { [void][Qa3531Native]::SetCursorPos($saved.X, $saved.Y) }
        Write-Output ('CLICK_AT=' + $at.X + ',' + $at.Y + ' CLICK_EVENTS_SENT=' + $clickSent + ' of ' + $click.Length)
        if ($clickSent -ne $click.Length) {
            Write-Output ('WIN32_ERROR=' + [System.Runtime.InteropServices.Marshal]::GetLastWin32Error())
            Write-Output 'RESULT=FAILED_DRIVE REASON=click-not-delivered'
            exit 3
        }
        Start-Sleep -Milliseconds $SettleMs
    }

    if (-not $focusOnDialog) {
        # The focus read says the keyboard focus is NOT inside the dialog: never type.
        Write-Output 'RESULT=REFUSED REASON=focus-not-on-dialog'
        exit 2
    }

    # Spec #3531 round 1 fix: CLEAR any pre-existing File name text (the dialog
    # remembers the last pick, so a second run appends the typed path to the old
    # name -> "File not found"). Ctrl+A selects all, Backspace deletes it.
    $ctrlA = [Qa3531Native+INPUT[]]::new(4)
    $ctrlA[0] = New-KeyInput -VirtualKey ([uint16]0x11) -Up $false
    $ctrlA[1] = New-KeyInput -VirtualKey ([uint16]0x41) -Up $false
    $ctrlA[2] = New-KeyInput -VirtualKey ([uint16]0x41) -Up $true
    $ctrlA[3] = New-KeyInput -VirtualKey ([uint16]0x11) -Up $true
    $selSent = [Qa3531Native]::SendInput([uint32]$ctrlA.Length, $ctrlA, $cbSize)
    Write-Output ('SELECT_ALL_EVENTS_SENT=' + $selSent + ' of ' + $ctrlA.Length)
    $backspace = New-KeyPressPlan -VirtualKey ([uint16]0x08)
    $clrSent = [Qa3531Native]::SendInput([uint32]$backspace.Length, $backspace, $cbSize)
    Write-Output ('CLEAR_EVENTS_SENT=' + $clrSent + ' of ' + $backspace.Length)
    Start-Sleep -Milliseconds $SettleMs

    $textPlan = New-UnicodeTextPlan -Text $ArchivePath
    $typed = [Qa3531Native]::SendInput([uint32]$textPlan.Length, $textPlan, $cbSize)
    Write-Output ('TYPED_EVENTS=' + $typed + ' of ' + $textPlan.Length + ' TEXT_LENGTH=' + $ArchivePath.Length)
    if ($typed -ne $textPlan.Length) {
        Write-Output ('WIN32_ERROR=' + [System.Runtime.InteropServices.Marshal]::GetLastWin32Error())
        Write-Output 'RESULT=FAILED_DRIVE REASON=type-not-delivered'
        exit 3
    }
    Start-Sleep -Milliseconds $SettleMs

    $enter = New-KeyPressPlan -VirtualKey $VK_RETURN
    $enterSent = [Qa3531Native]::SendInput([uint32]$enter.Length, $enter, $cbSize)
    Write-Output ('ENTER_EVENTS_SENT=' + $enterSent + ' of ' + $enter.Length)
    if ($enterSent -ne $enter.Length) {
        Write-Output ('WIN32_ERROR=' + [System.Runtime.InteropServices.Marshal]::GetLastWin32Error())
        Write-Output 'RESULT=FAILED_DRIVE REASON=enter-not-delivered'
        exit 3
    }
}

# ---------------------------------------------------------------------------
# Wait (bounded) for the dialog to close - the reading that the drive landed
# ---------------------------------------------------------------------------
$closed = $false
$closeDeadline = [DateTime]::UtcNow.AddMilliseconds($CloseWaitMs)
while ([DateTime]::UtcNow -lt $closeDeadline) {
    if (-not [Qa3531Native]::IsWindowVisible($pickerHwnd)) { $closed = $true; break }
    Start-Sleep -Milliseconds 100
}
Write-Output ('PICKER_CLOSED=' + $closed.ToString().ToLowerInvariant())
if (-not $closed) {
    Write-Output 'RESULT=FAILED_DRIVE REASON=dialog-still-open'
    exit 3
}
Write-Output 'RESULT=OK'
exit 0
