# Spec #3383 - companion-overlay : the OVERLAY EVIDENCE instrument (committed fixture)
#
# WHY THIS FILE EXISTS (the second-round standing instrument gap, G-180)
#   The companion overlay is a RUNTIME-CREATED Tauri webview (`companion-overlay`,
#   built by infrastructure/companion_overlay.rs). The Tester proved live, two rounds
#   running, that the MCP bridge's JS channel cannot reach it: every `execute_js`
#   against `companion-overlay` times out (Request timeout after 2000ms) even while
#   the window is visible, and an injected localStorage side-effect never runs. The
#   app's OWN bundle in the overlay DOES run (it reports companion_overlay_ready).
#   And a SHELL-PROCESS native capture (fixtures/capture-screen.ps1) steals focus, so
#   the overlay - which correctly hides when its target is not frontmost - is not
#   capturable. The consequence: F-5/F-27/F-28/F-29/F-30/F-33 and the DOM halves of
#   F-3/F-4/F-11/F-13/F-17/F-24/F-32 could not be witnessed. No row failed on
#   product evidence.
#
#   This instrument closes that gap with TWO levers, neither of which touches the
#   overlay's JS channel:
#
#   (1) NATIVE CAPTURE FROM THE APP PROCESS. The pinned plugin
#       (tauri-plugin-mcp-bridge 0.12.0, `capture_native_screenshot`) exposes a
#       WebSocket command on the bridge port. Its handler (websocket.rs ->
#       handle_capture_screenshot -> commands::capture_native_screenshot) resolves a
#       `windowLabel` to a `WebviewWindow` and calls the plugin's NATIVE viewport
#       capture (Windows: WebView2 CapturePreview). That path is NATIVE - no JS, no
#       eval - so it succeeds on a webview whose JS channel is wedged, and it never
#       touches the desktop foreground (unlike a shell screen capture). The MCP
#       `tauri_webview_screenshot` tool DOES call this same command, but only AFTER
#       its client-side `ensureReady()` gate runs `execute_js` (registerScript +
#       waitForResolveRefHelper) in the target window - which is exactly what times
#       out on the overlay. This script speaks the raw command directly, skipping
#       that gate. It is a capture of the OVERLAY'S OWN viewport, taken from the app
#       process.
#
#   (2) REAL OS INPUT (Win32 SendInput). A real left click at absolute screen
#       coordinates (to focus the overlay's composer) and real keyboard input (to
#       type a turn and press Enter). No window message, no injected JS, no
#       automation-pattern click: a genuine OS input event, the same kind a user
#       produces. The target-activation caveat is the SAME one window-control.ps1
#       documents (Windows foreground lock) - this instrument does not pretend to
#       solve activation; it drives input at a point the caller has already proven
#       receives it.
#
# WHAT IT MAY DO (and nothing else)
#   A CLOSED action set: Capture (native viewport capture of -WindowLabel), Click
#   (one SendInput left click), Type (SendInput Unicode text), Key (one SendInput
#   named key), Turn (click + wait + type + submit in ONE process - the PREFERRED
#   input route, because no new shell can re-steal the foreground mid-turn),
#   ProbeKey (send ONE known key and read back what the OS made of it), SelfTest
#   (hermetic). It sends exactly ONE fixed WebSocket command
#   (`capture_native_screenshot`) with typed arguments. It has NO free-form command,
#   NO script/expression parameter, NO eval, and NO write-and-execute seam: the
#   `windowLabel` is a window label (data), never code.
#
#   INPUT ACTIONS HIDE THIS PROCESS'S CONSOLE FIRST (GetConsoleWindow +
#   ShowWindow(SW_HIDE); -KeepConsole opts out, -DetachConsole also calls
#   FreeConsole) so the console cannot reclaim the OS foreground after the click
#   hands focus to the app. They then wait a bounded moment (-FocusWaitMs) for a
#   NON-CONSOLE foreground window (-ForegroundTitleMatch optionally narrows it) and
#   print FOREGROUND_AFTER_CLICK=<hwnd> title=[...]. A hidden console that STILL
#   cannot hand the foreground to the app is a NAMED gap, not a silent no-op: the
#   receipt reads FOREGROUND_AFTER_CLICK=none and the keys land where the OS put them.
#
#   TYPING MODE (-Mode Unicode|Vk, default Unicode): Unicode sends KEYEVENTF_UNICODE
#   per code unit; Vk sends plain virtual-key events for ASCII letters/digits/space
#   (Shift wraps uppercase), for the case where WebView2 does not deliver Unicode
#   keystrokes. The receipt prints TYPING_MODE= so the two runs are distinguishable.
#   Vk mode REFUSES a character it cannot represent (punctuation) rather than
#   silently dropping it.
#
#   INPUT STRUCTURE - the defect #3295 measured, and why -Action ProbeKey exists.
#   The native `INPUT` union starts at offset 8 on x64 (it holds a ULONG_PTR, so the
#   union's alignment is the pointer width) and at 4 on x86. A hardcoded union offset of
#   4 on x64 shifts every KEYBDINPUT/MOUSEINPUT field by -4, so the OS
#   reads `dwFlags` as `wVk`, `time` as `dwFlags` and a mouse click's flags as
#   `mouseData`: each key arrives as key:"Unidentified", code:"", keyCode = the low
#   word of dwFlags (2 = KEYUP, 4 = Unicode down, 6 = Unicode up), no focusin fires,
#   and NO text is typed - all while SendInput returns the full event count, because
#   sizeof(INPUT) still rounds to the native 40 (the struct's 8-byte alignment pads
#   the SHIFTED struct, so cbSize was never the tell). The offset is therefore
#   EMITTED for the running pointer size, every input action REFUSES a layout that
#   does not match the native ABI, and -SelfTest asserts the MARSHALLED offsets -
#   not the event plan, which is exactly what passed while the keys were anonymous.
#
#   -Action ProbeKey -Key Tab installs a low-level keyboard hook, sends the key and
#   prints the vkCode the OS assigned to it:
#   PROBE_READBACK_0=[kind=down vk=9 scan=0 flags=0x10] and
#   PROBE_READBACK_1=[kind=up vk=9 scan=0 flags=0x90]. It CONSUMES the injected
#   events it observes, so probing cannot type into the focused window. Measured on the
#   broken layout these read vk=0 (down) and vk=2 (the KEYUP's dwFlags read as wVk) and
#   the KEYUP itself arrives as a second "down", because dwFlags is shifted too.
#   PROBE_VERDICT=MATCH (exit 0) is delivery-of-CONTENT; PROBE_VERDICT=ANONYMOUS
#   (exit 2, REASON=readback-mismatch) is the failure itself, named. It reads back the
#   VIRTUAL-KEY channel (Key / Vk mode); Unicode-mode characters are expected as
#   VK_PACKET (wVk 0, scan = the code unit) and are not judged by this probe.
#
# EXIT CODES (distinct states, never coerced - G-315 / G-470)
#   0  OK: the capture was written and read back, or the input was delivered, or
#      -SelfTest passed every control.
#   1  USAGE: a parameter binder error (e.g. an -Action outside the closed set).
#   2  REFUSED: the instrument could not run - bad argument, bridge unreachable,
#      the command returned success=false, the data URL could not be decoded/written,
#      or -SelfTest reddened a control.
#   3  FAILED_DRIVE: SendInput inserted fewer events than the plan expected, or the
#      cursor could not be placed, so the input was not delivered.
#   An absence is a first-class READING (exit 2 with REASON=...), never a PASS.
#
# USAGE (the tester's allowlisted form - `powershell -File .opencode/tests/*`)
#   powershell -File .opencode/tests/companion-overlay/fixtures/overlay-evidence.ps1 `
#       -Action Capture -WindowLabel companion-overlay `
#       -OutPath .opencode/tmp/3383/e2e/overlay-composer.png
#   powershell -File .opencode/tests/companion-overlay/fixtures/overlay-evidence.ps1 `
#       -Action Click -X 640 -Y 520
#   powershell -File .opencode/tests/companion-overlay/fixtures/overlay-evidence.ps1 `
#       -Action Type -Text "hello from the overlay"
#   powershell -File .opencode/tests/companion-overlay/fixtures/overlay-evidence.ps1 `
#       -Action Key -Key Enter
#   powershell -File .opencode/tests/companion-overlay/fixtures/overlay-evidence.ps1 `
#       -Action ProbeKey -Key Tab
#   powershell -File .opencode/tests/companion-overlay/fixtures/overlay-evidence.ps1 `
#       -Action Turn -X 640 -Y 520 -Text "hello from the overlay"
#   powershell -File .opencode/tests/companion-overlay/fixtures/overlay-evidence.ps1 `
#       -Action Turn -X 640 -Y 520 -Text "hello from the overlay" -Mode Vk
#   powershell -File .opencode/tests/companion-overlay/fixtures/overlay-evidence.ps1 -SelfTest
#
#   -Port defaults to 9223; for an isolated env pass -Manifest <env-root>/manifest.json
#   (the script reads ports.mcp) or the explicit -Port.
#   -Mode Unicode|Vk selects the typing event family (default Unicode).
#   Input actions hide the console by default; -KeepConsole disables the hide (for a
#   debug run), -DetachConsole also FreeConsole, -ForegroundTitleMatch "Fredo" waits
#   for that title, and -FocusWaitMs bounds the wait (0 disables it).
#
# THIS FILE IS ASCII ONLY ON PURPOSE: PowerShell 5.1 decodes a BOM-less .ps1 through
# the local ANSI code page, and a non-ASCII character inside a quoted string can
# terminate the string and unparse the whole script. -SelfTest asserts this property.

[CmdletBinding()]
param(
    [ValidateSet('Capture', 'Click', 'Type', 'Key', 'Turn', 'ProbeKey', 'SelfTest')]
    [string]$Action = 'Capture',

    # The window to capture (a label, never code). Default is this spec's overlay.
    [string]$WindowLabel = 'companion-overlay',

    # Bridge endpoint. -Manifest (optional) overrides -Port from its ports.mcp.
    # (Named -BridgeHost, not -Host: $Host is a PowerShell automatic read-only variable.)
    [string]$BridgeHost = '127.0.0.1',
    [int]$Port = 9223,
    [string]$Manifest = '',

    # Capture options (Format validated by hand so a bad value is exit 2, not a binder crash).
    [string]$Format = 'png',
    [int]$Quality = 100,
    [int]$MaxWidth = 0,
    [string]$OutPath = '',
    [int]$TimeoutMs = 15000,

    # Input options (declared as strings so a missing/unparseable value is THIS script's
    # named refusal, never an opaque binder exit).
    [string]$X = '',
    [string]$Y = '',
    [string]$Text = '',
    [string]$Key = '',

    # Typing mode for Type/Turn: Unicode (KEYEVENTF_UNICODE, default) or Vk (plain
    # virtual-key events for ASCII letters/digits/space, Shift for uppercase). The
    # paired control distinguishes "wrong focused element" from "WebView2 does not
    # deliver Unicode keystrokes".
    [ValidateSet('Unicode', 'Vk')]
    [string]$Mode = 'Unicode',

    # Console / foreground control. Input actions (Click/Type/Key) HIDE this process's
    # console by default so it cannot reclaim the OS foreground after the click hands
    # focus to the app. -KeepConsole opts out; -DetachConsole also calls FreeConsole;
    # -ForegroundTitleMatch waits for a window whose title contains that substring.
    [switch]$KeepConsole,
    [switch]$DetachConsole,
    [string]$ForegroundTitleMatch = '',
    [int]$FocusWaitMs = 1500,

    [switch]$SelfTest
)

$ErrorActionPreference = 'Stop'

# The native INPUT union offset. The union holds a ULONG_PTR, so its alignment - and
# therefore its offset inside INPUT - is the POINTER WIDTH: 8 on x64, 4 on x86. It is
# emitted into the struct below instead of hardcoded, because a fixed 4 on x64 shifts
# every KEYBDINPUT/MOUSEINPUT field and the OS reads `dwFlags` as `wVk`: every key
# then arrives with anonymous content (#3295 measured key:"Unidentified", keyCode 2/4/6).
$inputUnionOffset = 4
if ([System.IntPtr]::Size -eq 8) { $inputUnionOffset = 8 }

$inputNativeDefinition = @'
[StructLayout(LayoutKind.Sequential)]
public struct POINT { public int X; public int Y; }
[StructLayout(LayoutKind.Sequential)]
public struct MOUSEINPUT { public int dx; public int dy; public uint mouseData; public uint dwFlags; public uint time; public System.IntPtr dwExtraInfo; }
[StructLayout(LayoutKind.Sequential)]
public struct KEYBDINPUT { public ushort wVk; public ushort wScan; public uint dwFlags; public uint time; public System.IntPtr dwExtraInfo; }
// __UNION_OFFSET__ is replaced at Add-Type time with the pointer-width rule above.
[StructLayout(LayoutKind.Explicit)]
public struct INPUT { [FieldOffset(0)] public uint type; [FieldOffset(__UNION_OFFSET__)] public MOUSEINPUT mi; [FieldOffset(__UNION_OFFSET__)] public KEYBDINPUT ki; }
[DllImport("user32.dll", SetLastError = true)] public static extern uint SendInput(uint n, INPUT[] inputs, int cbSize);
[DllImport("user32.dll", SetLastError = true)] public static extern bool SetCursorPos(int x, int y);
[DllImport("user32.dll")] public static extern bool GetCursorPos(out POINT p);
[DllImport("kernel32.dll")] public static extern System.IntPtr GetConsoleWindow();
[DllImport("user32.dll")] public static extern bool ShowWindow(System.IntPtr hWnd, int nCmdShow);
[DllImport("kernel32.dll", SetLastError = true)] public static extern bool FreeConsole();
[DllImport("user32.dll")] public static extern System.IntPtr GetForegroundWindow();
[DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowTextW(System.IntPtr hWnd, System.Text.StringBuilder s, int n);
[DllImport("user32.dll")] public static extern bool IsWindowVisible(System.IntPtr hWnd);

// ---- OS read-back probe (WH_KEYBOARD_LL) ----------------------------------
// The self-test proves the event PLAN; a low-level hook proves the OS's
// INTERPRETATION of it, which is the property #3295 found broken. It records the
// vkCode/scanCode/flags the OS assigned to INJECTED events and CONSUMES them, so a
// probe can never type into whatever window happens to be focused.
[StructLayout(LayoutKind.Sequential)]
public struct KBDLLHOOKSTRUCT { public uint vkCode; public uint scanCode; public uint flags; public uint time; public System.IntPtr dwExtraInfo; }
[StructLayout(LayoutKind.Sequential)]
public struct PROBEMSG { public System.IntPtr hwnd; public uint message; public System.IntPtr wParam; public System.IntPtr lParam; public uint time; public int ptX; public int ptY; public uint lPrivate; }

public static class KeyProbe {
    private const int WH_KEYBOARD_LL = 13;
    private const uint PM_REMOVE = 1;
    private const uint LLKHF_INJECTED = 0x10;
    private const uint WM_KEYUP = 0x0101;
    private const uint WM_SYSKEYUP = 0x0105;

    private delegate System.IntPtr LowLevelKeyboardProc(int nCode, System.IntPtr wParam, System.IntPtr lParam);

    [DllImport("user32.dll", SetLastError = true)]
    private static extern System.IntPtr SetWindowsHookExW(int idHook, LowLevelKeyboardProc lpfn, System.IntPtr hMod, uint dwThreadId);
    [DllImport("user32.dll", SetLastError = true)]
    private static extern bool UnhookWindowsHookEx(System.IntPtr hhk);
    [DllImport("user32.dll")]
    private static extern System.IntPtr CallNextHookEx(System.IntPtr hhk, int nCode, System.IntPtr wParam, System.IntPtr lParam);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern bool PeekMessageW(out PROBEMSG lpMsg, System.IntPtr hWnd, uint min, uint max, uint remove);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
    private static extern System.IntPtr GetModuleHandleW(string lpModuleName);

    private static readonly object gate = new object();
    private static readonly System.Collections.Generic.List<string> seen = new System.Collections.Generic.List<string>();
    private static System.IntPtr hook = System.IntPtr.Zero;
    private static LowLevelKeyboardProc proc;
    private static System.Threading.Thread pump;
    private static System.Threading.ManualResetEvent ready = new System.Threading.ManualResetEvent(false);
    private static volatile bool armed;
    private static int armError;

    // How many injected events the hook has recorded since Arm().
    public static int Count { get { lock (gate) { return seen.Count; } } }

    // Arm the hook. Returns 0 when the hook is installed, else the Win32 error.
    public static int Arm() {
        lock (gate) { seen.Clear(); }
        armError = -1;
        armed = true;
        ready = new System.Threading.ManualResetEvent(false);
        proc = new LowLevelKeyboardProc(OnKey);
        pump = new System.Threading.Thread(Pump);
        pump.IsBackground = true;
        pump.Start();
        if (!ready.WaitOne(2000)) { armed = false; return -1; }
        return armError;
    }

    // Disarm the hook and return the records ("kind=... vk=... scan=... flags=...").
    public static string[] Disarm() {
        armed = false;
        if (pump != null) { pump.Join(2000); }
        lock (gate) { return seen.ToArray(); }
    }

    private static void Pump() {
        hook = SetWindowsHookExW(WH_KEYBOARD_LL, proc, GetModuleHandleW(null), 0);
        if (hook == System.IntPtr.Zero) {
            armError = System.Runtime.InteropServices.Marshal.GetLastWin32Error();
            armed = false;
            ready.Set();
            return;
        }
        armError = 0;
        ready.Set();
        PROBEMSG msg;
        while (armed) {
            while (PeekMessageW(out msg, System.IntPtr.Zero, 0, 0, PM_REMOVE)) { }
            System.Threading.Thread.Sleep(5);
        }
        UnhookWindowsHookEx(hook);
        hook = System.IntPtr.Zero;
    }

    private static System.IntPtr OnKey(int nCode, System.IntPtr wParam, System.IntPtr lParam) {
        if (nCode >= 0) {
            KBDLLHOOKSTRUCT k = (KBDLLHOOKSTRUCT)System.Runtime.InteropServices.Marshal.PtrToStructure(lParam, typeof(KBDLLHOOKSTRUCT));
            if ((k.flags & LLKHF_INJECTED) != 0) {
                uint code = (uint)wParam.ToInt64();
                string kind = (code == WM_KEYUP || code == WM_SYSKEYUP) ? "up" : "down";
                lock (gate) {
                    seen.Add("kind=" + kind + " vk=" + k.vkCode + " scan=" + k.scanCode + " flags=0x" + k.flags.ToString("X"));
                }
                return (System.IntPtr)1;
            }
        }
        return CallNextHookEx(hook, nCode, wParam, lParam);
    }
}
'@

Add-Type -Namespace QaOverlay -Name Native -MemberDefinition ($inputNativeDefinition -replace '__UNION_OFFSET__', [string]$inputUnionOffset)

# INPUT.type / flags
$INPUT_MOUSE = [uint32]0
$INPUT_KEYBOARD = [uint32]1
$MOUSEEVENTF_LEFTDOWN = [uint32]0x0002
$MOUSEEVENTF_LEFTUP = [uint32]0x0004
$KEYEVENTF_KEYUP = [uint32]0x0002
$KEYEVENTF_UNICODE = [uint32]0x0004
$SW_HIDE = 0

# ---------------------------------------------------------------------------
# Receipt / refusal helpers
# ---------------------------------------------------------------------------

function Write-Refusal {
    param([string]$Code, [string]$State)
    Write-Output ("REASON=" + $Code)
    if (-not [string]::IsNullOrWhiteSpace($State)) { Write-Output ("STATE=" + $State) }
    Write-Output 'RESULT=REFUSED'
    exit 2
}

function Write-FailedDrive {
    param([string]$Code, [string]$State)
    Write-Output ("REASON=" + $Code)
    if (-not [string]::IsNullOrWhiteSpace($State)) { Write-Output ("STATE=" + $State) }
    Write-Output 'RESULT=FAILED_DRIVE'
    exit 3
}

# ---------------------------------------------------------------------------
# Pure helpers (also driven by -SelfTest)
# ---------------------------------------------------------------------------

# Decode a `data:image/(png|jpeg);base64,<payload>` URL to bytes.
# Returns $null for anything that is not exactly that shape (the non-vacuity close:
# a decoder that accepted everything would prove nothing).
function Decode-DataUrl {
    param([string]$DataUrl)
    if ([string]::IsNullOrWhiteSpace($DataUrl)) { return $null }
    if ($DataUrl -notmatch '^data:image/(png|jpeg);base64,(.+)$') { return $null }
    try { return , [Convert]::FromBase64String($Matches[2]) } catch { return $null }
}

# Validate a capture request; return '' when acceptable, else a refusal code.
function Test-CaptureRequest {
    param([string]$FormatValue, [int]$QualityValue, [int]$MaxWidthValue, [string]$OutPathValue)
    if ([string]::IsNullOrWhiteSpace($OutPathValue)) { return 'outpath-required (-OutPath names where the capture is written)' }
    if ($FormatValue -ne 'png' -and $FormatValue -ne 'jpeg') { return 'format-invalid (-Format must be png or jpeg)' }
    if ($QualityValue -lt 0 -or $QualityValue -gt 100) { return 'quality-invalid (-Quality must be 0..100)' }
    if ($MaxWidthValue -lt 0) { return 'maxwidth-invalid (-MaxWidth must be >= 0)' }
    return ''
}

# The native INPUT union offset for a pointer width: the union holds a ULONG_PTR, so
# its alignment is the pointer width (x64 -> 8, x86 -> 4). This is the ONE rule the
# struct is emitted from, and the rule the ABI check judges against.
function Get-ExpectedInputUnionOffset {
    param([int]$PointerBytes)
    if ($PointerBytes -eq 8) { return 8 }
    return 4
}

# Read the MARSHALLED layout straight from the compiled struct - the bytes SendInput
# hands the OS, not the source and not the event plan.
function Get-InputLayoutFacts {
    return @{
        PointerBytes = [int][System.IntPtr]::Size
        MouseOffset = [int][System.Runtime.InteropServices.Marshal]::OffsetOf([type][QaOverlay.Native+INPUT], 'mi')
        KeyboardOffset = [int][System.Runtime.InteropServices.Marshal]::OffsetOf([type][QaOverlay.Native+INPUT], 'ki')
        InputSize = [int][System.Runtime.InteropServices.Marshal]::SizeOf([type][QaOverlay.Native+INPUT])
        MouseSize = [int][System.Runtime.InteropServices.Marshal]::SizeOf([type][QaOverlay.Native+MOUSEINPUT])
        KeyboardFlagsOffset = [int][System.Runtime.InteropServices.Marshal]::OffsetOf([type][QaOverlay.Native+KEYBDINPUT], 'dwFlags')
    }
}

# Judge a layout against the native ABI; return '' when it matches, else a refusal code
# naming the mismatch. This is the check the fixture shipped WITHOUT, which is why its
# plan-only self-test passed while every injected key arrived anonymous (#3295).
function Test-InputLayout {
    param([hashtable]$Facts)
    if ($null -eq $Facts) { return 'input-layout-unreadable (the marshalled INPUT could not be inspected)' }
    $expected = Get-ExpectedInputUnionOffset -PointerBytes $Facts.PointerBytes
    if ($Facts.MouseOffset -ne $expected -or $Facts.KeyboardOffset -ne $expected) {
        return ('input-union-offset-mismatch (mi@' + $Facts.MouseOffset + ' ki@' + $Facts.KeyboardOffset + ', native ' + $expected + ' for ' + $Facts.PointerBytes + '-byte pointers: the OS would read KEYBDINPUT.dwFlags as wVk, so every key arrives anonymous)')
    }
    if ($Facts.KeyboardFlagsOffset -ne 4) {
        return ('keybdinput-dwflags-offset-mismatch (dwFlags@' + $Facts.KeyboardFlagsOffset + ', native 4)')
    }
    $expectedSize = $expected + $Facts.MouseSize
    if ($Facts.InputSize -ne $expectedSize) {
        return ('input-size-mismatch (' + $Facts.InputSize + ', native ' + $expectedSize + ' = union offset + sizeof(MOUSEINPUT))')
    }
    return ''
}

# Read the live marshalled layout and return '' when SendInput will read it correctly.
function Get-InputLayoutViolation {
    return (Test-InputLayout -Facts (Get-InputLayoutFacts))
}

# The pre-flight every input action runs before it sends: a struct that does not match
# the ABI must REFUSE, never deliver keys with anonymous content.
function Assert-InputLayout {
    $violation = Get-InputLayoutViolation
    if ($violation -ne '') {
        Write-Refusal $violation 'the marshalled INPUT does not match the native ABI, so every injected key would arrive with anonymous content (no event was sent)'
    }
}

# Map a key NAME (or a single printable character) to a Win32 virtual-key code.
# Returns $null for an unknown name - the caller refuses, it never guesses.
function Get-VirtualKey {
    param([string]$Name)
    if ([string]::IsNullOrWhiteSpace($Name)) { return $null }
    $n = $Name.Trim()
    $named = @{
        'Enter' = 0x0D; 'Return' = 0x0D; 'Tab' = 0x09; 'Escape' = 0x1B; 'Esc' = 0x1B
        'Backspace' = 0x08; 'Space' = 0x20; 'Delete' = 0x2E
        'Up' = 0x26; 'Down' = 0x28; 'Left' = 0x25; 'Right' = 0x27
        'Home' = 0x24; 'End' = 0x23; 'PageUp' = 0x21; 'PageDown' = 0x22
        'F1' = 0x70; 'F2' = 0x71; 'F3' = 0x72; 'F4' = 0x73; 'F5' = 0x74; 'F6' = 0x75
        'F7' = 0x76; 'F8' = 0x77; 'F9' = 0x78; 'F10' = 0x79; 'F11' = 0x7A; 'F12' = 0x7B
    }
    foreach ($k in $named.Keys) {
        if ([string]::Equals($k, $n, [System.StringComparison]::OrdinalIgnoreCase)) { return [int]$named[$k] }
    }
    if ($n.Length -eq 1) {
        $c = [char]::ToUpperInvariant($n[0])
        if (($c -ge [char]'A' -and $c -le [char]'Z') -or ($c -ge [char]'0' -and $c -le [char]'9')) {
            return [int]$c
        }
    }
    return $null
}

# Build a two-event left click INPUT array (down + up).
function Build-MouseClickInput {
    $miDown = New-Object QaOverlay.Native+MOUSEINPUT
    $miDown.dwFlags = $MOUSEEVENTF_LEFTDOWN
    $inDown = New-Object QaOverlay.Native+INPUT
    $inDown.type = $INPUT_MOUSE
    $inDown.mi = $miDown

    $miUp = New-Object QaOverlay.Native+MOUSEINPUT
    $miUp.dwFlags = $MOUSEEVENTF_LEFTUP
    $inUp = New-Object QaOverlay.Native+INPUT
    $inUp.type = $INPUT_MOUSE
    $inUp.mi = $miUp

    $inputs = [QaOverlay.Native+INPUT[]]::new(2)
    $inputs[0] = $inDown
    $inputs[1] = $inUp
    return , $inputs
}

# Build down+up Unicode key events for every UTF-16 code unit in -Text.
function Build-UnicodeTextInput {
    param([string]$TextValue)
    if ([string]::IsNullOrEmpty($TextValue)) { return , ([QaOverlay.Native+INPUT[]]::new(0)) }
    $inputs = [QaOverlay.Native+INPUT[]]::new($TextValue.Length * 2)
    $i = 0
    foreach ($ch in $TextValue.ToCharArray()) {
        $down = New-Object QaOverlay.Native+INPUT
        $down.type = $INPUT_KEYBOARD
        $kdown = New-Object QaOverlay.Native+KEYBDINPUT
        $kdown.wScan = [uint16][int]$ch
        $kdown.dwFlags = $KEYEVENTF_UNICODE
        $down.ki = $kdown

        $up = New-Object QaOverlay.Native+INPUT
        $up.type = $INPUT_KEYBOARD
        $kup = New-Object QaOverlay.Native+KEYBDINPUT
        $kup.wScan = [uint16][int]$ch
        $kup.dwFlags = $KEYEVENTF_UNICODE -bor $KEYEVENTF_KEYUP
        $up.ki = $kup

        $inputs[$i] = $down; $i++
        $inputs[$i] = $up; $i++
    }
    return , $inputs
}

# Build ONE keyboard INPUT (down or up) for a virtual-key code.
function New-KeyInput {
    param([int]$VirtualKey, [bool]$Up)
    $in = New-Object QaOverlay.Native+INPUT
    $in.type = $INPUT_KEYBOARD
    $k = New-Object QaOverlay.Native+KEYBDINPUT
    $k.wVk = [uint16]$VirtualKey
    if ($Up) { $k.dwFlags = $KEYEVENTF_KEYUP } else { $k.dwFlags = [uint32]0 }
    $in.ki = $k
    return $in
}

# Build a down+up key press for one virtual-key code.
function Build-KeyPressInput {
    param([int]$VirtualKey)
    $inputs = [QaOverlay.Native+INPUT[]]::new(2)
    $inputs[0] = New-KeyInput -VirtualKey $VirtualKey -Up $false
    $inputs[1] = New-KeyInput -VirtualKey $VirtualKey -Up $true
    return , $inputs
}

# Build VK events for ASCII letters/digits/space (Shift wraps uppercase). Returns
# $null when the text carries a character Vk mode cannot represent, so the caller
# REFUSES rather than silently dropping it.
function Build-VkTextInput {
    param([string]$TextValue)
    if ([string]::IsNullOrEmpty($TextValue)) { return , ([QaOverlay.Native+INPUT[]]::new(0)) }
    $events = New-Object System.Collections.ArrayList
    foreach ($ch in $TextValue.ToCharArray()) {
        $isUpper = ($ch -ge [char]'A' -and $ch -le [char]'Z')
        $isLower = ($ch -ge [char]'a' -and $ch -le [char]'z')
        $isDigit = ($ch -ge [char]'0' -and $ch -le [char]'9')
        $isSpace = ($ch -eq [char]' ')
        if (-not ($isUpper -or $isLower -or $isDigit -or $isSpace)) { return $null }
        $vk = 0
        if ($isLower) { $vk = [int][char]::ToUpperInvariant($ch) }
        elseif ($isUpper) { $vk = [int]$ch }
        elseif ($isDigit) { $vk = [int]$ch }
        else { $vk = 0x20 }
        if ($isUpper) {
            [void]$events.Add((New-KeyInput -VirtualKey 0x10 -Up $false))
            [void]$events.Add((New-KeyInput -VirtualKey $vk -Up $false))
            [void]$events.Add((New-KeyInput -VirtualKey $vk -Up $true))
            [void]$events.Add((New-KeyInput -VirtualKey 0x10 -Up $true))
        } else {
            [void]$events.Add((New-KeyInput -VirtualKey $vk -Up $false))
            [void]$events.Add((New-KeyInput -VirtualKey $vk -Up $true))
        }
    }
    $arr = [QaOverlay.Native+INPUT[]]::new($events.Count)
    for ($i = 0; $i -lt $events.Count; $i++) { $arr[$i] = $events[$i] }
    return , $arr
}

# ---------------------------------------------------------------------------
# Console / foreground helpers (also driven by -SelfTest)
# ---------------------------------------------------------------------------

# The hide DECISION, pure and testable: a zero handle means "this process has no
# console to hide", so it is SKIPPED (the script never hides a console it does not
# have). A non-zero handle is this process's console, so it is HIDDEN. The
# non-vacuity close is that both arms are exercised.
function Get-ConsoleHideDecision {
    param([long]$ConsoleHandle)
    if ($ConsoleHandle -eq 0) { return 'skip-no-console' }
    return 'hide'
}

# Hide THIS process's console window (and optionally detach from it). Reports what
# happened; the CALLER re-reads visibility (ShowWindow's return value is never the
# verdict). Returns @{ Hidden; Handle; Reason }.
function Hide-OwnConsole {
    param([switch]$DetachConsole)
    $h = [QaOverlay.Native]::GetConsoleWindow()
    $handleValue = $h.ToInt64()
    $decision = Get-ConsoleHideDecision -ConsoleHandle $handleValue
    if ($decision -eq 'skip-no-console') {
        return @{ Hidden = $false; Handle = 0; Reason = 'no-console' }
    }
    [void][QaOverlay.Native]::ShowWindow($h, $SW_HIDE)
    $reason = 'hidden'
    if ($DetachConsole) {
        $detached = [QaOverlay.Native]::FreeConsole()
        if ($detached) { $reason = 'hidden+detached' } else { $reason = 'hidden+detach-failed' }
    }
    return @{ Hidden = $true; Handle = $handleValue; Reason = $reason }
}

# Read a window's title (the foreground receipt names WHERE the keys went).
function Get-WindowTitle {
    param([System.IntPtr]$Handle)
    if ($Handle -eq [System.IntPtr]::Zero) { return '' }
    $sb = New-Object System.Text.StringBuilder 512
    [void][QaOverlay.Native]::GetWindowTextW($Handle, $sb, $sb.Capacity)
    return $sb.ToString()
}

# Bounded wait for a NON-CONSOLE foreground window (optionally matching a title).
# Returns the foreground handle, or IntPtr.Zero on timeout. This is the read the
# tester pairs with the app's `composer-focus` edge: hiding the console lets the
# window the click focused take the OS foreground, and this reports which one.
function Wait-Foreground {
    param([long]$ConsoleHandle, [string]$TitleMatch, [int]$TimeoutMs)
    if ($TimeoutMs -le 0) { return [System.IntPtr]::Zero }
    $deadline = [DateTime]::UtcNow.AddMilliseconds($TimeoutMs)
    while ([DateTime]::UtcNow -lt $deadline) {
        $fg = [QaOverlay.Native]::GetForegroundWindow()
        if ($fg -ne [System.IntPtr]::Zero -and $fg.ToInt64() -ne $ConsoleHandle) {
            if ([string]::IsNullOrWhiteSpace($TitleMatch)) { return $fg }
            $title = Get-WindowTitle -Handle $fg
            if ($title.IndexOf($TitleMatch, [System.StringComparison]::OrdinalIgnoreCase) -ge 0) { return $fg }
        }
        Start-Sleep -Milliseconds 50
    }
    return [System.IntPtr]::Zero
}

# ---------------------------------------------------------------------------
# Bridge (raw WebSocket command; ONE fixed command, typed args)
# ---------------------------------------------------------------------------

function Resolve-BridgePort {
    param([string]$ManifestPath, [int]$ExplicitPort)
    if (-not [string]::IsNullOrWhiteSpace($ManifestPath)) {
        if (-not (Test-Path -LiteralPath $ManifestPath -PathType Leaf)) {
            return @{ Ok = $false; Error = ('manifest-not-found: ' + $ManifestPath) }
        }
        try { $m = Get-Content -LiteralPath $ManifestPath -Raw | ConvertFrom-Json } catch {
            return @{ Ok = $false; Error = ('manifest-unreadable: ' + $_.Exception.Message) }
        }
        if ($null -eq $m.ports -or $null -eq $m.ports.mcp) {
            return @{ Ok = $false; Error = 'manifest-missing-ports.mcp' }
        }
        return @{ Ok = $true; Port = [int]$m.ports.mcp }
    }
    return @{ Ok = $true; Port = $ExplicitPort }
}

# Send ONE command over the plugin WebSocket and return the correlated response.
# Returns @{ Ok; Data; Error; WindowContext }. Reads past broadcast events (which
# carry no matching id) until the correlated response arrives or the bound expires.
function Invoke-BridgeCommand {
    param([string]$WsUrl, [string]$CommandName, [hashtable]$CommandArgs, [int]$Timeout)
    $id = 'req_' + [DateTime]::UtcNow.Ticks + '_' + (Get-Random -Minimum 100000 -Maximum 999999)
    $payload = @{ id = $id; command = $CommandName }
    if ($null -ne $CommandArgs) { $payload['args'] = $CommandArgs }
    $json = $payload | ConvertTo-Json -Compress -Depth 8

    $ws = New-Object System.Net.WebSockets.ClientWebSocket
    $cts = New-Object System.Threading.CancellationTokenSource
    try {
        $cts.CancelAfter($Timeout)
        try {
            $ws.ConnectAsync([Uri]$WsUrl, $cts.Token).GetAwaiter().GetResult()
        } catch {
            return @{ Ok = $false; Error = ('connect-failed: ' + $_.Exception.Message) }
        }

        $bytes = [System.Text.Encoding]::UTF8.GetBytes($json)
        $seg = [System.ArraySegment[byte]]::new($bytes)
        try {
            $ws.SendAsync($seg, [System.Net.WebSockets.WebSocketMessageType]::Text, $true, $cts.Token).GetAwaiter().GetResult() | Out-Null
        } catch {
            return @{ Ok = $false; Error = ('send-failed: ' + $_.Exception.Message) }
        }

        $deadline = [DateTime]::UtcNow.AddMilliseconds($Timeout)
        while ([DateTime]::UtcNow -lt $deadline) {
            $buffer = New-Object byte[] 65536
            $sb = New-Object System.Text.StringBuilder
            try {
                do {
                    $rseg = [System.ArraySegment[byte]]::new($buffer)
                    $res = $ws.ReceiveAsync($rseg, $cts.Token).GetAwaiter().GetResult()
                    if ($res.MessageType -eq [System.Net.WebSockets.WebSocketMessageType]::Close) {
                        return @{ Ok = $false; Error = 'connection-closed' }
                    }
                    [void]$sb.Append([System.Text.Encoding]::UTF8.GetString($buffer, 0, $res.Count))
                } while (-not $res.EndOfMessage)
            } catch {
                return @{ Ok = $false; Error = ('receive-failed: ' + $_.Exception.Message) }
            }
            $text = $sb.ToString()
            $msg = $null
            try { $msg = $text | ConvertFrom-Json } catch { continue }
            if ($null -ne $msg -and $msg.id -eq $id) {
                return @{ Ok = [bool]$msg.success; Data = $msg.data; Error = $msg.error; WindowContext = $msg.windowContext }
            }
            # else: a broadcast event (no matching id) - keep reading.
        }
        return @{ Ok = $false; Error = 'response-timeout' }
    } finally {
        try { $ws.Dispose() } catch { }
        try { $cts.Dispose() } catch { }
    }
}

# ---------------------------------------------------------------------------
# SelfTest (hermetic: no network, no real input)
# ---------------------------------------------------------------------------

function Invoke-SelfTest {
    $passed = 0
    $failed = 0

    # 1. Data-URL decode: a known payload decodes to exactly those bytes.
    $known = [byte[]](1, 2, 3, 254, 255)
    $url = 'data:image/png;base64,' + [Convert]::ToBase64String($known)
    $decoded = Decode-DataUrl $url
    if ($null -ne $decoded -and $decoded.Length -eq $known.Length -and $decoded[0] -eq 1 -and $decoded[4] -eq 255) {
        Write-Output 'CONTROL 1: PASS (data URL decodes to the exact bytes)'; $passed++
    } else { Write-Output 'CONTROL 1: FAIL (data URL did not decode to the exact bytes)'; $failed++ }

    # 2. NON-VACUITY: the decoder REJECTS a non-data URL and invalid base64.
    $rejects = $true
    if ($null -ne (Decode-DataUrl 'not-a-data-url')) { $rejects = $false }
    if ($null -ne (Decode-DataUrl 'data:image/png;base64,@@@notbase64@@@')) { $rejects = $false }
    if ($null -ne (Decode-DataUrl '')) { $rejects = $false }
    if ($rejects) {
        Write-Output 'CONTROL 2: PASS (decoder rejects non-data-url / bad base64 / empty - non-vacuous)'; $passed++
    } else { Write-Output 'CONTROL 2: FAIL (decoder accepted something that is not a valid data URL)'; $failed++ }

    # 3. REFUSAL: bad capture args are refused with a named code.
    $r1 = Test-CaptureRequest -FormatValue 'png' -QualityValue 100 -MaxWidthValue 0 -OutPathValue ''
    $r2 = Test-CaptureRequest -FormatValue 'bmp' -QualityValue 100 -MaxWidthValue 0 -OutPathValue 'x.png'
    $r3 = Test-CaptureRequest -FormatValue 'png' -QualityValue 999 -MaxWidthValue 0 -OutPathValue 'x.png'
    if ($r1 -match 'outpath' -and $r2 -match 'format' -and $r3 -match 'quality') {
        Write-Output 'CONTROL 3: PASS (blank outpath / bad format / bad quality are each refused)'; $passed++
    } else { Write-Output 'CONTROL 3: FAIL (a bad capture request was accepted)'; $failed++ }

    # 4. NON-VACUITY for control 3: a VALID request is accepted.
    $ok = Test-CaptureRequest -FormatValue 'jpeg' -QualityValue 80 -MaxWidthValue 0 -OutPathValue 'x.jpeg'
    if ($ok -eq '') {
        Write-Output 'CONTROL 4: PASS (a valid capture request is accepted)'; $passed++
    } else { Write-Output ('CONTROL 4: FAIL (a valid request was refused: ' + $ok + ')'); $failed++ }

    # 5. INPUT PLAN (both modes): Unicode 'AB' -> 4 events; Vk 'AB' -> 8 (Shift wraps
    #    each uppercase); Vk 'ab' -> 4; Vk 'a-b' -> $null (punctuation unsupported);
    #    Enter -> 2 events with VK 0x0D.
    $textInputs = Build-UnicodeTextInput -TextValue 'AB'
    $vkVUpper = Build-VkTextInput -TextValue 'AB'
    $vkVLower = Build-VkTextInput -TextValue 'ab'
    $vkVBad = Build-VkTextInput -TextValue 'a-b'
    $keyInputs = Build-KeyPressInput -VirtualKey (Get-VirtualKey 'Enter')
    if ($textInputs.Length -eq 4 -and $null -ne $vkVUpper -and $vkVUpper.Length -eq 8 -and $null -ne $vkVLower -and $vkVLower.Length -eq 4 -and $null -eq $vkVBad -and $keyInputs.Length -eq 2 -and $keyInputs[0].ki.wVk -eq 0x0D) {
        Write-Output 'CONTROL 5: PASS (Unicode AB=4, Vk AB=8, Vk ab=4, Vk punct refused, Enter=2 VK 0x0D)'; $passed++
    } else { Write-Output 'CONTROL 5: FAIL (the input plan is wrong in one mode)'; $failed++ }

    # 6. KEY MAP: named + single char resolve; an unknown name does NOT.
    $vkEnter = Get-VirtualKey 'Enter'
    $vkA = Get-VirtualKey 'A'
    $vkBad = Get-VirtualKey 'NotAKeyName'
    if ($vkEnter -eq 0x0D -and $vkA -eq 0x41 -and $null -eq $vkBad) {
        Write-Output 'CONTROL 6: PASS (Enter->0x0D, A->0x41, unknown->null)'; $passed++
    } else { Write-Output 'CONTROL 6: FAIL (the key map is wrong or guesses an unknown key)'; $failed++ }

    # 7. ASCII-ONLY: this file must contain no non-ASCII byte (PowerShell 5.1 hazard).
    $self = $PSCommandPath
    if ([string]::IsNullOrWhiteSpace($self)) { $self = $MyInvocation.MyCommand.Path }
    $allAscii = $true
    if (-not [string]::IsNullOrWhiteSpace($self) -and (Test-Path -LiteralPath $self -PathType Leaf)) {
        $raw = [System.IO.File]::ReadAllBytes($self)
        foreach ($b in $raw) { if ($b -gt 127) { $allAscii = $false; break } }
    } else { $allAscii = $false }
    if ($allAscii) {
        Write-Output 'CONTROL 7: PASS (file is ASCII-only)'; $passed++
    } else { Write-Output 'CONTROL 7: FAIL (file contains a non-ASCII byte or could not be read)'; $failed++ }

    # 8. CONSOLE-HIDE PATH - CALLED, not grepped. The P/Invoke must RESOLVE (a wrong
    #    DLL / unresolved entry point throws EntryPointNotFoundException here), the
    #    decision must skip a zero handle and hide a real one, and the REAL handle
    #    from GetConsoleWindow() must take the matching decision. A source-string
    #    check is NOT evidence the export resolves.
    $consoleResolved = $false
    $consoleError = ''
    $consoleDecisionOk = $false
    try {
        $consoleHwnd = [QaOverlay.Native]::GetConsoleWindow()
        $consoleResolved = $true
        $realDecision = Get-ConsoleHideDecision -ConsoleHandle $consoleHwnd.ToInt64()
        $expectedReal = if ($consoleHwnd.ToInt64() -eq 0) { 'skip-no-console' } else { 'hide' }
        $consoleDecisionOk = ($realDecision -eq $expectedReal)
    } catch {
        $consoleResolved = $false
        $consoleError = $_.Exception.Message
    }
    $skipZero = Get-ConsoleHideDecision -ConsoleHandle 0
    $hideReal = Get-ConsoleHideDecision -ConsoleHandle 123456
    if ($consoleResolved -and $consoleDecisionOk -and $skipZero -eq 'skip-no-console' -and $hideReal -eq 'hide') {
        Write-Output 'CONTROL 8: PASS (GetConsoleWindow resolves; zero handle skipped, real handle hidden)'; $passed++
    } else {
        $why = if (-not $consoleResolved) { 'GetConsoleWindow did not resolve: ' + $consoleError } else { 'the hide decision is wrong' }
        Write-Output ('CONTROL 8: FAIL (' + $why + ')'); $failed++
    }

    # 9. NATIVE INPUT ABI - the control that did NOT exist when this fixture shipped
    #    green and delivered anonymous keys (#3295). It reads the MARSHALLED struct, not
    #    the event plan: the union offset must equal the pointer-width rule (x64 -> 8,
    #    x86 -> 4), KEYBDINPUT.dwFlags must sit at 4, and sizeof(INPUT) must be the union
    #    offset + sizeof(MOUSEINPUT). NON-VACUITY: the exact failure that shipped
    #    (offset 4 on 64-bit), a shifted dwFlags and a short INPUT are each rejected, and
    #    the 32-bit layout is ACCEPTED (the rule is not "8 always").
    $abiFacts = Get-InputLayoutFacts
    $abiReal = Test-InputLayout -Facts $abiFacts
    # The SHIPPED #3295 struct on x64: union at 4, yet sizeof(INPUT) is STILL 40 because the
    # struct's 8-byte alignment pads the shifted layout - so cbSize never was the tell, and
    # only an OFFSET assertion catches it. The other arms are exact synthetic layouts.
    $abiShippedBug = Test-InputLayout -Facts @{
        PointerBytes = 8; MouseOffset = 4; KeyboardOffset = 4
        InputSize = 40; MouseSize = 32; KeyboardFlagsOffset = 4
    }
    $abiShiftedFlags = Test-InputLayout -Facts @{
        PointerBytes = 8; MouseOffset = 8; KeyboardOffset = 8
        InputSize = 40; MouseSize = 32; KeyboardFlagsOffset = 5
    }
    $abiShortSize = Test-InputLayout -Facts @{
        PointerBytes = 8; MouseOffset = 8; KeyboardOffset = 8
        InputSize = 36; MouseSize = 32; KeyboardFlagsOffset = 4
    }
    $abi32 = Test-InputLayout -Facts @{
        PointerBytes = 4; MouseOffset = 4; KeyboardOffset = 4
        InputSize = 28; MouseSize = 24; KeyboardFlagsOffset = 4
    }
    if ($abiReal -eq '' -and $abiShippedBug -ne '' -and $abiShiftedFlags -ne '' -and $abiShortSize -ne '' -and $abi32 -eq '') {
        Write-Output ('CONTROL 9: PASS (INPUT union at native offset ' + $abiFacts.MouseOffset + '/' + $abiFacts.KeyboardOffset + ' for ' + $abiFacts.PointerBytes + '-byte pointers, size ' + $abiFacts.InputSize + '; the shipped 4-on-x64 (size still 40), a shifted dwFlags and a short struct all rejected, the 32-bit layout accepted - non-vacuous)')
        $passed++
    } else {
        $abiWhy = 'real=[' + $abiReal + '] shippedBug=[' + $abiShippedBug + '] shiftedFlags=[' + $abiShiftedFlags + '] shortSize=[' + $abiShortSize + '] x86=[' + $abi32 + ']'
        Write-Output ('CONTROL 9: FAIL (' + $abiWhy + ')'); $failed++
    }

    if ($failed -eq 0) {
        Write-Output ('SELFTEST: PASS (' + $passed + ' controls passed)')
        exit 0
    }
    Write-Output ('SELFTEST: FAIL (' + $failed + ' control(s) reddened, ' + $passed + ' passed)')
    exit 2
}

if ($SelfTest -or $Action -eq 'SelfTest') {
    Invoke-SelfTest
}

# ---------------------------------------------------------------------------
# Action: Capture - native viewport capture of -WindowLabel from the app process
# ---------------------------------------------------------------------------

if ($Action -eq 'Capture') {
    $verdict = Test-CaptureRequest -FormatValue $Format -QualityValue $Quality -MaxWidthValue $MaxWidth -OutPathValue $OutPath
    if ($verdict -ne '') { Write-Refusal $verdict 'the capture request was refused before any bridge contact' }

    $portInfo = Resolve-BridgePort -ManifestPath $Manifest -ExplicitPort $Port
    if (-not $portInfo.Ok) { Write-Refusal $portInfo.Error 'the bridge port could not be resolved' }
    $resolvedPort = [int]$portInfo.Port
    $wsUrl = 'ws://' + $BridgeHost + ':' + $resolvedPort

    Write-Output 'ACTION=Capture'
    Write-Output ('WS_URL=' + $wsUrl)
    Write-Output ('WINDOW_LABEL=' + $WindowLabel)
    Write-Output ('FORMAT=' + $Format)
    Write-Output ('QUALITY=' + $Quality)

    $cmdArgs = @{ format = $Format; quality = $Quality; windowLabel = $WindowLabel }
    if ($MaxWidth -gt 0) { $cmdArgs['maxWidth'] = $MaxWidth }

    $result = Invoke-BridgeCommand -WsUrl $wsUrl -CommandName 'capture_native_screenshot' -CommandArgs $cmdArgs -Timeout $TimeoutMs
    if (-not $result.Ok) {
        Write-Refusal ('bridge-capture-failed: ' + $result.Error) 'the app process did not return a capture'
    }

    if ($null -ne $result.WindowContext -and -not [string]::IsNullOrWhiteSpace($result.WindowContext.windowLabel)) {
        Write-Output ('RESPONSE_WINDOW=' + $result.WindowContext.windowLabel)
    }

    $bytes = Decode-DataUrl ([string]$result.Data)
    if ($null -eq $bytes -or $bytes.Length -eq 0) {
        Write-Refusal 'invalid-data-url' 'the bridge response was not a decodable image data URL'
    }

    $parent = Split-Path -Parent $OutPath
    if (-not [string]::IsNullOrWhiteSpace($parent) -and -not (Test-Path -LiteralPath $parent -PathType Container)) {
        New-Item -ItemType Directory -Path $parent -Force | Out-Null
    }
    try { [System.IO.File]::WriteAllBytes($OutPath, $bytes) } catch {
        Write-Refusal ('write-failed: ' + $_.Exception.Message) 'the capture bytes could not be written'
    }
    $resolved = (Resolve-Path -LiteralPath $OutPath).Path

    Write-Output ('IMAGE_BYTES=' + $bytes.Length)
    Write-Output ('IMAGE_PATH=' + $resolved)
    Write-Output 'RESULT=OK'
    exit 0
}

# ---------------------------------------------------------------------------
# Action: Click - one real left click at absolute screen coordinates
# ---------------------------------------------------------------------------

if ($Action -eq 'Click') {
    if (-not ($PSBoundParameters.ContainsKey('X') -and $PSBoundParameters.ContainsKey('Y'))) {
        Write-Refusal 'click-coordinates-required' 'Click needs BOTH -X and -Y (absolute screen coordinates); there is no default point'
    }
    $parsedX = 0; $parsedY = 0
    if (-not [int]::TryParse($X.Trim(), [ref]$parsedX) -or -not [int]::TryParse($Y.Trim(), [ref]$parsedY)) {
        Write-Output ('GOT_X=[' + $X + '] GOT_Y=[' + $Y + ']')
        Write-Refusal 'click-coordinate-invalid' '-X and -Y must be integers (a bound 0 is legal; a blank or non-numeric value is not)'
    }

    # A struct the OS cannot read makes the click a move (no side effect, no focus).
    Assert-InputLayout

    # Hide THIS process's console FIRST so it cannot reclaim the foreground after the
    # click hands focus to the app. The read-back (CONSOLE_VISIBLE_AFTER) is the receipt.
    $consoleHandle = [int64]0
    if (-not $KeepConsole) {
        $hide = Hide-OwnConsole -DetachConsole:$DetachConsole
        $consoleHandle = [int64]$hide.Handle
        Write-Output ('CONSOLE_HIDDEN=' + $hide.Hidden + ' reason=' + $hide.Reason + ' handle=0x' + $consoleHandle.ToString('X'))
        if ($hide.Hidden) { Write-Output ('CONSOLE_VISIBLE_AFTER=' + [QaOverlay.Native]::IsWindowVisible([System.IntPtr]::new($consoleHandle))) }
    } else {
        Write-Output 'CONSOLE_HIDDEN=skipped (keep-console)'
    }

    $saved = New-Object QaOverlay.Native+POINT
    $haveSaved = [QaOverlay.Native]::GetCursorPos([ref]$saved)
    if ($haveSaved) { Write-Output ('CURSOR_SAVED=' + $saved.X + ',' + $saved.Y) } else { Write-Output 'CURSOR_SAVED=unreadable' }

    $placed = [QaOverlay.Native]::SetCursorPos($parsedX, $parsedY)
    $atPoint = New-Object QaOverlay.Native+POINT
    [void][QaOverlay.Native]::GetCursorPos([ref]$atPoint)
    Write-Output ('CURSOR_AT=' + $atPoint.X + ',' + $atPoint.Y)
    if ((-not $placed) -or $atPoint.X -ne $parsedX -or $atPoint.Y -ne $parsedY) {
        Write-Output ('WIN32_ERROR=' + [System.Runtime.InteropServices.Marshal]::GetLastWin32Error())
        if ($haveSaved) { [void][QaOverlay.Native]::SetCursorPos($saved.X, $saved.Y) }
        Write-FailedDrive 'cursor-not-placed' 'the cursor could not be placed at the requested point, so no click was delivered there'
    }

    $inputs = Build-MouseClickInput
    $cbSize = [System.Runtime.InteropServices.Marshal]::SizeOf([type][QaOverlay.Native+INPUT])
    $sent = [QaOverlay.Native]::SendInput([uint32]$inputs.Length, $inputs, $cbSize)
    Write-Output ('SENDINPUT_SENT=' + $sent + ' of ' + $inputs.Length + ' (cbSize=' + $cbSize + ')')

    if ($haveSaved) { [void][QaOverlay.Native]::SetCursorPos($saved.X, $saved.Y) }
    $restored = New-Object QaOverlay.Native+POINT
    [void][QaOverlay.Native]::GetCursorPos([ref]$restored)
    Write-Output ('CURSOR_RESTORED=' + $restored.X + ',' + $restored.Y)
    Write-Output ('CLICK_SENT=' + $parsedX + ',' + $parsedY)

    # After the click the app's composer-focus edge should own the foreground. Wait a
    # bounded moment for a NON-CONSOLE foreground window and report WHERE focus went.
    $fg = Wait-Foreground -ConsoleHandle $consoleHandle -TitleMatch $ForegroundTitleMatch -TimeoutMs $FocusWaitMs
    if ($fg -ne [System.IntPtr]::Zero) {
        Write-Output ('FOREGROUND_AFTER_CLICK=0x' + $fg.ToInt64().ToString('X') + ' title=[' + (Get-WindowTitle -Handle $fg) + ']')
    } else {
        Write-Output 'FOREGROUND_AFTER_CLICK=none'
    }

    if ($sent -ne $inputs.Length) {
        Write-Output ('WIN32_ERROR=' + [System.Runtime.InteropServices.Marshal]::GetLastWin32Error())
        Write-FailedDrive 'click-not-delivered' 'SendInput inserted fewer than the planned events (UIPI / a non-interactive desktop reads this way)'
    }
    Write-Output 'RESULT=OK'
    exit 0
}

# ---------------------------------------------------------------------------
# Action: Type - real Unicode keyboard input into the focused control
# ---------------------------------------------------------------------------

if ($Action -eq 'Type') {
    if ([string]::IsNullOrEmpty($Text)) {
        Write-Refusal 'text-required' 'Type needs -Text (the literal text to type into the focused control)'
    }

    Assert-InputLayout

    $consoleHandle = [int64]0
    if (-not $KeepConsole) {
        $hide = Hide-OwnConsole -DetachConsole:$DetachConsole
        $consoleHandle = [int64]$hide.Handle
        Write-Output ('CONSOLE_HIDDEN=' + $hide.Hidden + ' reason=' + $hide.Reason + ' handle=0x' + $consoleHandle.ToString('X'))
        if ($hide.Hidden) { Write-Output ('CONSOLE_VISIBLE_AFTER=' + [QaOverlay.Native]::IsWindowVisible([System.IntPtr]::new($consoleHandle))) }
    } else {
        Write-Output 'CONSOLE_HIDDEN=skipped (keep-console)'
    }

    # The click that opened the composer happened in a PRIOR invocation; this process's
    # console has just taken the foreground. Hiding it lets the app's composer-focus edge
    # own the foreground again. Wait a bounded moment and report WHERE the keys will go.
    $fg = Wait-Foreground -ConsoleHandle $consoleHandle -TitleMatch $ForegroundTitleMatch -TimeoutMs $FocusWaitMs
    if ($fg -ne [System.IntPtr]::Zero) {
        Write-Output ('FOREGROUND_AFTER_CLICK=0x' + $fg.ToInt64().ToString('X') + ' title=[' + (Get-WindowTitle -Handle $fg) + ']')
    } else {
        Write-Output 'FOREGROUND_AFTER_CLICK=none'
    }

    if ($Mode -eq 'Vk') {
        $inputs = Build-VkTextInput -TextValue $Text
        if ($null -eq $inputs) { Write-Refusal 'vk-mode-unsupported-char' 'Vk mode supports ASCII letters, digits and space only; use -Mode Unicode for punctuation' }
    } else {
        $inputs = Build-UnicodeTextInput -TextValue $Text
    }
    $cbSize = [System.Runtime.InteropServices.Marshal]::SizeOf([type][QaOverlay.Native+INPUT])
    $sent = [QaOverlay.Native]::SendInput([uint32]$inputs.Length, $inputs, $cbSize)

    Write-Output 'ACTION=Type'
    Write-Output ('TYPING_MODE=' + $Mode)
    Write-Output ('TEXT_LENGTH=' + $Text.Length)
    Write-Output ('TYPED_EVENTS=' + $sent)
    Write-Output ('EXPECTED_EVENTS=' + $inputs.Length)
    Write-Output ('EVENTS_SENT=' + $sent)
    if ($sent -ne $inputs.Length) {
        Write-Output ('WIN32_ERROR=' + [System.Runtime.InteropServices.Marshal]::GetLastWin32Error())
        Write-FailedDrive 'type-not-delivered' 'SendInput inserted fewer than the planned typing events'
    }
    Write-Output 'RESULT=OK'
    exit 0
}

# ---------------------------------------------------------------------------
# Action: Key - one real named key press
# ---------------------------------------------------------------------------

if ($Action -eq 'Key') {
    $vk = Get-VirtualKey $Key
    if ($null -eq $vk) {
        Write-Output ('GOT_KEY=[' + $Key + ']')
        Write-Refusal 'key-unknown' 'pass a named key (Enter, Tab, Escape, Backspace, Space, Up/Down/Left/Right, Home, End, PageUp/PageDown, Delete, F1..F12) or a single letter/digit'
    }

    Assert-InputLayout

    $consoleHandle = [int64]0
    if (-not $KeepConsole) {
        $hide = Hide-OwnConsole -DetachConsole:$DetachConsole
        $consoleHandle = [int64]$hide.Handle
        Write-Output ('CONSOLE_HIDDEN=' + $hide.Hidden + ' reason=' + $hide.Reason + ' handle=0x' + $consoleHandle.ToString('X'))
        if ($hide.Hidden) { Write-Output ('CONSOLE_VISIBLE_AFTER=' + [QaOverlay.Native]::IsWindowVisible([System.IntPtr]::new($consoleHandle))) }
    } else {
        Write-Output 'CONSOLE_HIDDEN=skipped (keep-console)'
    }

    $fg = Wait-Foreground -ConsoleHandle $consoleHandle -TitleMatch $ForegroundTitleMatch -TimeoutMs $FocusWaitMs
    if ($fg -ne [System.IntPtr]::Zero) {
        Write-Output ('FOREGROUND_AFTER_CLICK=0x' + $fg.ToInt64().ToString('X') + ' title=[' + (Get-WindowTitle -Handle $fg) + ']')
    } else {
        Write-Output 'FOREGROUND_AFTER_CLICK=none'
    }

    $inputs = Build-KeyPressInput -VirtualKey $vk
    $cbSize = [System.Runtime.InteropServices.Marshal]::SizeOf([type][QaOverlay.Native+INPUT])
    $sent = [QaOverlay.Native]::SendInput([uint32]$inputs.Length, $inputs, $cbSize)

    Write-Output 'ACTION=Key'
    Write-Output ('KEY=' + $Key)
    Write-Output ('VK=' + $vk)
    Write-Output ('KEY_EVENTS_SENT=' + $sent)
    Write-Output ('EXPECTED_EVENTS=' + $inputs.Length)
    Write-Output ('EVENTS_SENT=' + $sent)
    if ($sent -ne $inputs.Length) {
        Write-Output ('WIN32_ERROR=' + [System.Runtime.InteropServices.Marshal]::GetLastWin32Error())
        Write-FailedDrive 'key-not-delivered' 'SendInput inserted fewer than the planned key events'
    }
    Write-Output 'RESULT=OK'
    exit 0
}

# ---------------------------------------------------------------------------
# Action: ProbeKey - send ONE known key and READ BACK how the OS interpreted it
# ---------------------------------------------------------------------------
#
# The receipt from -Action Key proves SendInput inserted the planned events; it cannot
# prove the OS read them as a key. This action closes that gap with a low-level
# keyboard hook (WH_KEYBOARD_LL): it records the vkCode/scanCode/flags the OS assigned
# to the INJECTED events and consumes them, so a probe never types into the focused
# window. PROBE_VERDICT=MATCH is content-delivered; ANONYMOUS is the #3295 failure,
# named at the layer that produced it.

if ($Action -eq 'ProbeKey') {
    $vk = Get-VirtualKey $Key
    if ($null -eq $vk) {
        Write-Output ('GOT_KEY=[' + $Key + ']')
        Write-Refusal 'key-unknown' 'ProbeKey needs a named key (Enter, Tab, Escape, ...) or a single letter/digit'
    }

    Assert-InputLayout

    $armError = [QaOverlay.Native+KeyProbe]::Arm()
    if ($armError -ne 0) {
        Write-Refusal ('hook-unavailable (win32 ' + $armError + ')') 'the low-level keyboard hook could not be installed, so how the OS read the injected key was NOT observed'
    }

    $inputs = Build-KeyPressInput -VirtualKey $vk
    $cbSize = [System.Runtime.InteropServices.Marshal]::SizeOf([type][QaOverlay.Native+INPUT])
    $sent = [QaOverlay.Native]::SendInput([uint32]$inputs.Length, $inputs, $cbSize)
    if ($sent -ne $inputs.Length) {
        [void][QaOverlay.Native+KeyProbe]::Disarm()
        Write-Output ('WIN32_ERROR=' + [System.Runtime.InteropServices.Marshal]::GetLastWin32Error())
        Write-FailedDrive 'probe-not-sent' 'SendInput inserted fewer than the planned probe events, so no read-back was possible'
    }

    # Bounded wait for the hook to see both events (down + up).
    $deadline = [DateTime]::UtcNow.AddMilliseconds(2000)
    while ([DateTime]::UtcNow -lt $deadline -and [QaOverlay.Native+KeyProbe]::Count -lt 2) {
        Start-Sleep -Milliseconds 20
    }
    $readback = [QaOverlay.Native+KeyProbe]::Disarm()

    Write-Output 'ACTION=ProbeKey'
    Write-Output ('KEY=' + $Key)
    Write-Output ('EXPECTED_VK=' + $vk)
    Write-Output ('PROBE_EVENTS_SENT=' + $sent)
    Write-Output ('PROBE_EVENTS_SEEN=' + $readback.Length)
    for ($i = 0; $i -lt $readback.Length; $i++) { Write-Output ('PROBE_READBACK_' + $i + '=[' + $readback[$i] + ']') }

    $downOk = $false
    $upOk = $false
    foreach ($rec in $readback) {
        if ($rec -like ('kind=down vk=' + $vk + ' *')) { $downOk = $true }
        if ($rec -like ('kind=up vk=' + $vk + ' *')) { $upOk = $true }
    }
    # MATCH is the presence of the EXPECTED pair, not a total count: an unrelated injected
    # event from another tool must not turn a good read-back red.
    if ($downOk -and $upOk) {
        Write-Output 'PROBE_VERDICT=MATCH'
        Write-Output 'RESULT=OK'
        exit 0
    }

    Write-Output 'PROBE_VERDICT=ANONYMOUS'
    Write-Refusal 'readback-mismatch' ('the OS did not read the injected key as VK ' + $vk + ' (down=' + $downOk + ' up=' + $upOk + '); the events were delivered but their CONTENT was anonymous')
}

# ---------------------------------------------------------------------------
# Action: Turn - click the composer, wait for focus, type, submit (ONE process)
# ---------------------------------------------------------------------------
#
# This is the SINGLE-PROCESS input route: hiding the console once and doing the
# click + the keystrokes in the SAME process means no new shell can re-steal the
# foreground between opening the composer and typing into it.

if ($Action -eq 'Turn') {
    if (-not ($PSBoundParameters.ContainsKey('X') -and $PSBoundParameters.ContainsKey('Y'))) {
        Write-Refusal 'turn-coordinates-required' 'Turn needs BOTH -X and -Y (the composer point); there is no default point'
    }
    $parsedX = 0; $parsedY = 0
    if (-not [int]::TryParse($X.Trim(), [ref]$parsedX) -or -not [int]::TryParse($Y.Trim(), [ref]$parsedY)) {
        Write-Output ('GOT_X=[' + $X + '] GOT_Y=[' + $Y + ']')
        Write-Refusal 'turn-coordinate-invalid' '-X and -Y must be integers'
    }
    if ([string]::IsNullOrEmpty($Text)) {
        Write-Refusal 'text-required' 'Turn needs -Text (the literal text to type)'
    }
    $submitName = $Key
    if ([string]::IsNullOrWhiteSpace($submitName)) { $submitName = 'Enter' }
    $submitVk = Get-VirtualKey $submitName
    if ($null -eq $submitVk) {
        Write-Output ('GOT_KEY=[' + $Key + ']')
        Write-Refusal 'key-unknown' 'the submit key must be a named key or a single letter/digit'
    }

    Assert-InputLayout

    # Hide the console ONCE for the whole turn.
    $consoleHandle = [int64]0
    if (-not $KeepConsole) {
        $hide = Hide-OwnConsole -DetachConsole:$DetachConsole
        $consoleHandle = [int64]$hide.Handle
        Write-Output ('CONSOLE_HIDDEN=' + $hide.Hidden + ' reason=' + $hide.Reason + ' handle=0x' + $consoleHandle.ToString('X'))
        if ($hide.Hidden) { Write-Output ('CONSOLE_VISIBLE_AFTER=' + [QaOverlay.Native]::IsWindowVisible([System.IntPtr]::new($consoleHandle))) }
    } else {
        Write-Output 'CONSOLE_HIDDEN=skipped (keep-console)'
    }

    $cbSize = [System.Runtime.InteropServices.Marshal]::SizeOf([type][QaOverlay.Native+INPUT])

    # 1) Click the composer point (opens it / focuses its input).
    $saved = New-Object QaOverlay.Native+POINT
    $haveSaved = [QaOverlay.Native]::GetCursorPos([ref]$saved)
    if ($haveSaved) { Write-Output ('CURSOR_SAVED=' + $saved.X + ',' + $saved.Y) }
    $placed = [QaOverlay.Native]::SetCursorPos($parsedX, $parsedY)
    $atPoint = New-Object QaOverlay.Native+POINT
    [void][QaOverlay.Native]::GetCursorPos([ref]$atPoint)
    Write-Output ('CURSOR_AT=' + $atPoint.X + ',' + $atPoint.Y)
    if ((-not $placed) -or $atPoint.X -ne $parsedX -or $atPoint.Y -ne $parsedY) {
        Write-Output ('WIN32_ERROR=' + [System.Runtime.InteropServices.Marshal]::GetLastWin32Error())
        if ($haveSaved) { [void][QaOverlay.Native]::SetCursorPos($saved.X, $saved.Y) }
        Write-FailedDrive 'cursor-not-placed' 'the cursor could not be placed at the composer point'
    }
    $clickInputs = Build-MouseClickInput
    $clickSent = [QaOverlay.Native]::SendInput([uint32]$clickInputs.Length, $clickInputs, $cbSize)
    if ($haveSaved) { [void][QaOverlay.Native]::SetCursorPos($saved.X, $saved.Y) }
    Write-Output ('CLICK_SENT=' + $parsedX + ',' + $parsedY)
    Write-Output ('CLICK_EVENTS_SENT=' + $clickSent)
    if ($clickSent -ne $clickInputs.Length) {
        Write-Output ('WIN32_ERROR=' + [System.Runtime.InteropServices.Marshal]::GetLastWin32Error())
        Write-FailedDrive 'click-not-delivered' 'SendInput inserted fewer than the planned click events'
    }

    # 2) Wait a bounded moment for the app's composer-focus edge to take the foreground.
    $fg = Wait-Foreground -ConsoleHandle $consoleHandle -TitleMatch $ForegroundTitleMatch -TimeoutMs $FocusWaitMs
    if ($fg -ne [System.IntPtr]::Zero) {
        Write-Output ('FOREGROUND_AFTER_CLICK=0x' + $fg.ToInt64().ToString('X') + ' title=[' + (Get-WindowTitle -Handle $fg) + ']')
    } else {
        Write-Output 'FOREGROUND_AFTER_CLICK=none'
    }

    # 3) Type the turn, then submit - still in THIS process.
    if ($Mode -eq 'Vk') {
        $textInputs = Build-VkTextInput -TextValue $Text
        if ($null -eq $textInputs) { Write-Refusal 'vk-mode-unsupported-char' 'Vk mode supports ASCII letters, digits and space only; use -Mode Unicode for punctuation' }
    } else {
        $textInputs = Build-UnicodeTextInput -TextValue $Text
    }
    $typed = [QaOverlay.Native]::SendInput([uint32]$textInputs.Length, $textInputs, $cbSize)
    Write-Output ('TYPING_MODE=' + $Mode)
    Write-Output ('TEXT_LENGTH=' + $Text.Length)
    Write-Output ('TYPED_EVENTS=' + $typed)
    Write-Output ('EXPECTED_EVENTS=' + $textInputs.Length)
    if ($typed -ne $textInputs.Length) {
        Write-Output ('WIN32_ERROR=' + [System.Runtime.InteropServices.Marshal]::GetLastWin32Error())
        Write-FailedDrive 'type-not-delivered' 'SendInput inserted fewer than the planned typing events'
    }

    $keyInputs = Build-KeyPressInput -VirtualKey $submitVk
    $keySent = [QaOverlay.Native]::SendInput([uint32]$keyInputs.Length, $keyInputs, $cbSize)
    Write-Output ('KEY=' + $submitName)
    Write-Output ('VK=' + $submitVk)
    Write-Output ('KEY_EVENTS_SENT=' + $keySent)
    if ($keySent -ne $keyInputs.Length) {
        Write-Output ('WIN32_ERROR=' + [System.Runtime.InteropServices.Marshal]::GetLastWin32Error())
        Write-FailedDrive 'key-not-delivered' 'SendInput inserted fewer than the planned key events'
    }

    Write-Output 'RESULT=OK'
    exit 0
}

Write-Refusal 'action-unhandled' 'the action reached no handler (this should be unreachable)'
