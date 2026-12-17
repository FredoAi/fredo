# Spec #3470 ST-7 - trusted native keyboard input into a WebView2 webview
#
# WHY THIS FILE EXISTS (the measured keyboard-evidence gap)
#   `tauri_webview_keyboard` synthesizes UNTRUSTED DOM key events (isTrusted=false):
#   Enter/Space deliver keydown/keyup with defaultPrevented:false but trigger NO native
#   button default action, and Tab does not move focus. The committed OS SendInput
#   instrument (`overlay-evidence.ps1`) is the companion-overlay route: its standalone
#   `-Action Key` has NO target-window selector and reads NO keyboard focus - it waits
#   only for a non-console foreground window and then injects keys into whatever holds
#   the OS input focus. On #3470 round 2 it reported FOREGROUND_AFTER_CLICK=<hwnd>
#   title=[Fredo [spec3470]] (the MAIN Fredo window) and events sent, while the main
#   Settings webview recorded ZERO DOM keydowns. That receipt proves only which window
#   was FOREGROUND; it never proved which WebView2 child HWND held the per-thread
#   keyboard focus (GetGUIThreadInfo.hwndFocus), and the overlay Turn route proves that
#   focus premise is load-bearing. The failed-drive layer is therefore LOCALISED as the
#   unverified keyboard-focus premise of the standalone SendInput action, not SendInput
#   itself.
#
#   This instrument routes trusted input through the WebView2 DevTools protocol instead
#   (`Input.dispatchKeyEvent` keyDown/rawKeyDown/keyUp with the proper key/code/virtual
#   key codes, and `Input.insertText` for text), over the committed shared client
#   `.opencode/scripts/fredo-cdp.psm1`. Chromium itself runs the native default action
#   (Enter/Space button activation) and native focus traversal (Tab/Shift+Tab), there is
#   no OS foreground or focus race, and no click coordinate is needed.
#
# PREREQUISITE - the DevTools port must be enabled at APP LAUNCH
#   The app's WebView2 reads the environment variable
#   `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=<port>` when the app
#   process starts (default port 9334; `-CdpPort` overrides). An app already running
#   without it answers nothing on the port and this tool REFUSES (exit 2,
#   REASON=cdp-unreachable) naming the exact prerequisite. Restart the isolated env with
#   the variable through the sanctioned dev-env lever (Down then Up, re-specifying the
#   slot - G-328):
#
#     powershell -File .opencode/scripts/dev-env.ps1 -Action Down -Spec <N> -EnvId <id>
#     powershell -File .opencode/scripts/dev-env.ps1 -Action Up -Spec <N> -EnvId <id> -EnvSlot <n> -RequireIsolation -EnvVar "WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9334"
#
# WHAT IT MAY DO (and nothing else)
#   A CLOSED action set: Press (one or a comma-separated sequence of keys from the
#   CLOSED key map: Enter, Space, Tab, ShiftTab, Escape, ArrowUp, ArrowDown, ArrowLeft,
#   ArrowRight, Home, End, PageUp, PageDown, Backspace, Delete), Type (one literal -Text
#   inserted into the focused editable), SelfTest (hermetic). It sends ONLY DevTools
#   Input commands and reads ONLY the target list. It has NO script/expression/eval
#   parameter, NO caller-supplied JavaScript, NO click, NO OS focus mutation, and NO
#   write-and-execute seam. `-TargetTitle` is a title substring (data), never code.
#
# EXIT CODES (distinct states, never coerced)
#   0  OK: every planned key event was dispatched / the text was inserted /
#      -SelfTest passed every control.
#   1  USAGE: the request was refused before any DevTools contact (empty key spec,
#      unknown key token, sequence over 32 keys, empty / oversize / control-char text,
#      bad port, timeout or settle bound).
#   2  REFUSED: the instrument could not run - no DevTools endpoint answered
#      (REASON=cdp-unreachable), no non-blank page target (target-not-found), several
#      targets matched (target-ambiguous), the websocket connect failed (connect-failed),
#      the shared client could not be loaded (cdp-module-missing), or -SelfTest failed.
#   3  FAILED_DRIVE: the DevTools command answered with an error (key-dispatch-failed /
#      text-insert-failed), so the planned input was NOT delivered.
#
# RESULT CONTRACT
#   Press/Type print ONE key=value line on stdout (values with whitespace are bracketed,
#   CR/LF/TAB neutralised at the emitting site so an observed value can never forge a
#   second line):
#     OK=true ACTION=Press KEYS=Enter EVENTS_SENT=2 EVENTS_EXPECTED=2 CDP_PORT=9334
#     TARGET_TITLE=[Fredo [spec3470]] TARGET_URL=[http://localhost:16000/]
#     (bracketed as one token in practice; shown here wrapped for width only)
#   Refusals / usage / failed drives carry:
#     OK=false RESULT=REFUSED|USAGE|FAILED_DRIVE ACTION=... REASON=... STATE=[...]
#   and, on a refusal, PREREQUISITE=WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=<port>.
#
# USAGE (the tester's allowlisted form - `powershell -File .opencode/tests/*`)
#   powershell -File .opencode/tests/settings/keyboard-drive.ps1 -Action Press -Key Enter
#   powershell -File .opencode/tests/settings/keyboard-drive.ps1 -Action Press -Key Space
#   powershell -File .opencode/tests/settings/keyboard-drive.ps1 -Action Press -Key Tab
#   powershell -File .opencode/tests/settings/keyboard-drive.ps1 -Action Press -Key "Tab,Tab,ShiftTab"
#   powershell -File .opencode/tests/settings/keyboard-drive.ps1 -Action Press -Key Escape
#   powershell -File .opencode/tests/settings/keyboard-drive.ps1 -Action Press -Key ArrowDown
#   powershell -File .opencode/tests/settings/keyboard-drive.ps1 -Action Type -Text "zzzz-nothing"
#   powershell -File .opencode/tests/settings/keyboard-drive.ps1 -SelfTest
#
# THIS FILE IS ASCII ONLY ON PURPOSE: PowerShell 5.1 decodes a BOM-less .ps1 through
# the local ANSI code page, and a non-ASCII character inside a quoted string can
# terminate the string and unparse the whole script. -SelfTest asserts this property.

[CmdletBinding()]
param(
    [ValidateSet('Press', 'Type', 'SelfTest')]
    [string]$Action = 'Press',

    # DevTools port the app was launched with via WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS.
    [int]$CdpPort = 9334,

    # Substring filter on the DevTools target title (case-insensitive). Empty accepts
    # the single candidate; zero or multiple candidates REFUSE (never guess).
    [string]$TargetTitle = '',

    # Closed key map token, or a comma-separated sequence of them (Press only). There is
    # no implicit default key: an omitted -Key is a usage refusal (fail-closed).
    [string]$Key = '',

    # Literal text inserted into the focused editable (Type only; max 256 chars, no CR/LF/TAB).
    [string]$Text = '',

    # Bounded waits (validated in Test-KeyRequestArgs).
    [int]$TimeoutMs = 5000,
    [int]$SettleMs = 40,

    [switch]$SelfTest
)

$ErrorActionPreference = 'Stop'

$script:MaxTextLength = 256
$script:MaxSequenceKeys = 32

# ---------------------------------------------------------------------------
# Pure helpers (driven hermetically by -SelfTest)
# ---------------------------------------------------------------------------

function ConvertTo-SafeValue {
    # Sanitise any value that enters the single-line receipt: CR/LF/TAB become one
    # space, and square brackets are neutralised so a value can never break or forge
    # the bracketed token. Pure, also driven by -SelfTest.
    param([string]$Value)
    if ([string]::IsNullOrEmpty($Value)) { return '' }
    $clean = ($Value -replace "[`t`r`n]", ' ')
    $clean = $clean -replace '\[', '('
    $clean = $clean -replace '\]', ')'
    return $clean
}

function Format-KeyValueLine {
    # Render an ordered dictionary as ONE key=value line. Values containing whitespace
    # are bracketed; empty values render as KEY=. Pure: the selftest asserts the
    # one-line property and that a value carrying a newline cannot forge line two.
    param([System.Collections.IDictionary]$Fields)
    $parts = New-Object System.Collections.ArrayList
    # Enumerate the dictionary entries directly (never $Fields.Keys / $Fields[$k] member
    # access): a field named KEYS shadows the .Keys property through PowerShell member
    # access, so $Fields.Keys read the entry value instead of the key collection.
    foreach ($entry in $Fields.GetEnumerator()) {
        $k = $entry.Key
        $raw = ''
        if ($null -ne $entry.Value) { $raw = [string]$entry.Value }
        $raw = ConvertTo-SafeValue -Value $raw
        if ($raw -match '\s') { $raw = '[' + $raw + ']' }
        [void]$parts.Add(([string]$k + '=' + $raw))
    }
    return ($parts.ToArray() -join ' ')
}

function New-RefusalLine {
    # The ONE refusal / usage / failed-drive line shape. On REFUSED it carries the exact
    # launch prerequisite so the caller never has to guess why the port is silent.
    param(
        [string]$ActionResult,
        [string]$Reason,
        [string]$State,
        [int]$Port,
        [string]$ResultKind = 'REFUSED'
    )
    $fields = [ordered]@{
        OK = 'false'
        RESULT = $ResultKind
        ACTION = $ActionResult
        REASON = $Reason
        CDP_PORT = [string]$Port
        STATE = $State
    }
    if ($ResultKind -eq 'REFUSED') {
        $fields['PREREQUISITE'] = ('WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=' + $Port)
    }
    return (Format-KeyValueLine -Fields $fields)
}

function Get-KeyDescriptor {
    # The CLOSED key map: every accepted token and its CDP key description. Unknown or
    # blank tokens return $null - the caller REFUSES, it never guesses. Hashtable
    # lookups are case-insensitive in PowerShell.
    param([string]$Name)
    if ([string]::IsNullOrWhiteSpace($Name)) { return $null }
    $n = $Name.Trim()
    $table = @{
        'Enter'      = @{ Name = 'Enter';      Key = 'Enter';      Code = 'Enter';      Vk = 13; Text = "`r"; Modifiers = 0; ShiftWrap = $false }
        'Space'      = @{ Name = 'Space';      Key = ' ';          Code = 'Space';      Vk = 32; Text = ' ';  Modifiers = 0; ShiftWrap = $false }
        'Tab'        = @{ Name = 'Tab';        Key = 'Tab';        Code = 'Tab';        Vk = 9;  Text = '';   Modifiers = 0; ShiftWrap = $false }
        'ShiftTab'   = @{ Name = 'ShiftTab';   Key = 'Tab';        Code = 'Tab';        Vk = 9;  Text = '';   Modifiers = 8; ShiftWrap = $true }
        'Escape'     = @{ Name = 'Escape';     Key = 'Escape';     Code = 'Escape';     Vk = 27; Text = '';   Modifiers = 0; ShiftWrap = $false }
        'ArrowDown'  = @{ Name = 'ArrowDown';  Key = 'ArrowDown';  Code = 'ArrowDown';  Vk = 40; Text = '';   Modifiers = 0; ShiftWrap = $false }
        'ArrowUp'    = @{ Name = 'ArrowUp';    Key = 'ArrowUp';    Code = 'ArrowUp';    Vk = 38; Text = '';   Modifiers = 0; ShiftWrap = $false }
        'ArrowLeft'  = @{ Name = 'ArrowLeft';  Key = 'ArrowLeft';  Code = 'ArrowLeft';  Vk = 37; Text = '';   Modifiers = 0; ShiftWrap = $false }
        'ArrowRight' = @{ Name = 'ArrowRight'; Key = 'ArrowRight'; Code = 'ArrowRight'; Vk = 39; Text = '';   Modifiers = 0; ShiftWrap = $false }
        'Home'       = @{ Name = 'Home';       Key = 'Home';       Code = 'Home';       Vk = 36; Text = '';   Modifiers = 0; ShiftWrap = $false }
        'End'        = @{ Name = 'End';        Key = 'End';        Code = 'End';        Vk = 35; Text = '';   Modifiers = 0; ShiftWrap = $false }
        'PageUp'     = @{ Name = 'PageUp';     Key = 'PageUp';     Code = 'PageUp';     Vk = 33; Text = '';   Modifiers = 0; ShiftWrap = $false }
        'PageDown'   = @{ Name = 'PageDown';   Key = 'PageDown';   Code = 'PageDown';   Vk = 34; Text = '';   Modifiers = 0; ShiftWrap = $false }
        'Backspace'  = @{ Name = 'Backspace';  Key = 'Backspace';  Code = 'Backspace';  Vk = 8;  Text = '';   Modifiers = 0; ShiftWrap = $false }
        'Delete'     = @{ Name = 'Delete';     Key = 'Delete';     Code = 'Delete';     Vk = 46; Text = '';   Modifiers = 0; ShiftWrap = $false }
    }
    if ($table.ContainsKey($n)) { return $table[$n] }
    return $null
}

function Resolve-KeySequence {
    # Parse a comma-separated key spec against the closed map. Returns
    # @{ Ok; Error; Detail; Keys (descriptors); Names (canonical tokens) }.
    param([string]$Spec)
    if ([string]::IsNullOrWhiteSpace($Spec)) {
        return @{ Ok = $false; Error = 'usage-key-empty'; Detail = 'pass one closed key token, or comma-separated tokens'; Descriptors = @(); TokenNames = @() }
    }
    $tokens = @($Spec -split ',')
    if ($tokens.Count -gt $script:MaxSequenceKeys) {
        return @{ Ok = $false; Error = 'usage-key-sequence-too-long'; Detail = ('max ' + $script:MaxSequenceKeys + ' keys per sequence'); Descriptors = @(); TokenNames = @() }
    }
    $parsed = New-Object System.Collections.ArrayList
    $names = New-Object System.Collections.ArrayList
    foreach ($t in $tokens) {
        $name = $t.Trim()
        if ($name -eq '') {
            return @{ Ok = $false; Error = 'usage-key-empty-token'; Detail = 'an empty token in the comma-separated key sequence'; Descriptors = @(); TokenNames = @() }
        }
        $d = Get-KeyDescriptor -Name $name
        if ($null -eq $d) {
            return @{ Ok = $false; Error = 'usage-key-unknown'; Detail = ('unknown key token [' + $name + ']'); Descriptors = @(); TokenNames = @() }
        }
        [void]$parsed.Add($d)
        [void]$names.Add([string]$d.Name)
    }
    return @{ Ok = $true; Error = ''; Detail = ''; Descriptors = @($parsed.ToArray()); TokenNames = @($names.ToArray()) }
}

function New-CdpKeyEvent {
    # One CDP Input.dispatchKeyEvent parameter object for a descriptor (down or up).
    # Text-bearing keys send type=keyDown with text/unmodifiedText (so the editing
    # pipeline and native default actions see a real keystroke); keys without text send
    # type=rawKeyDown (keydown without a char event), mirroring Chromium's own
    # keyboard.press behaviour. Pure, driven by -SelfTest.
    param($Descriptor, [bool]$Up)
    $mods = [int]$Descriptor.Modifiers
    $evt = [ordered]@{
        key = [string]$Descriptor.Key
        code = [string]$Descriptor.Code
        windowsVirtualKeyCode = [int]$Descriptor.Vk
        nativeVirtualKeyCode = [int]$Descriptor.Vk
        modifiers = $mods
    }
    if ($Up) {
        $evt['type'] = 'keyUp'
    } else {
        $evt['autoRepeat'] = $false
        $textValue = [string]$Descriptor.Text
        if ($textValue -ne '') {
            $evt['type'] = 'keyDown'
            $evt['text'] = $textValue
            $evt['unmodifiedText'] = $textValue
        } else {
            $evt['type'] = 'rawKeyDown'
        }
    }
    return $evt
}

function Build-KeyEventPlan {
    # The ordered CDP events for one key token: down then up (2 events), or - for
    # ShiftTab - a ShiftLeft down, Tab down, Tab up, ShiftLeft up around modifiers=8
    # (4 events). Pure, driven by -SelfTest.
    param($Descriptor)
    $events = New-Object System.Collections.ArrayList
    if ([bool]$Descriptor.ShiftWrap) {
        $shiftDown = [ordered]@{
            type = 'rawKeyDown'
            key = 'Shift'
            code = 'ShiftLeft'
            windowsVirtualKeyCode = 16
            nativeVirtualKeyCode = 16
            modifiers = 8
            autoRepeat = $false
        }
        [void]$events.Add($shiftDown)
        [void]$events.Add((New-CdpKeyEvent -Descriptor $Descriptor -Up $false))
        [void]$events.Add((New-CdpKeyEvent -Descriptor $Descriptor -Up $true))
        $shiftUp = [ordered]@{
            type = 'keyUp'
            key = 'Shift'
            code = 'ShiftLeft'
            windowsVirtualKeyCode = 16
            nativeVirtualKeyCode = 16
            modifiers = 0
        }
        [void]$events.Add($shiftUp)
    } else {
        [void]$events.Add((New-CdpKeyEvent -Descriptor $Descriptor -Up $false))
        [void]$events.Add((New-CdpKeyEvent -Descriptor $Descriptor -Up $true))
    }
    return $events.ToArray()
}

function Test-KeyRequestArgs {
    # THE argument validator, pure: returns '' when the whole request is valid, else a
    # usage reason code. Every refusal happens before any DevTools contact.
    param(
        [string]$ActionValue,
        [string]$KeySpec,
        [string]$TextValue,
        [int]$PortValue,
        [int]$TimeoutValue,
        [int]$SettleValue
    )
    if ($ActionValue -ne 'Press' -and $ActionValue -ne 'Type') { return 'usage-action-invalid' }
    if ($PortValue -lt 1 -or $PortValue -gt 65535) { return 'usage-port-invalid' }
    if ($TimeoutValue -lt 100 -or $TimeoutValue -gt 60000) { return 'usage-timeout-invalid' }
    if ($SettleValue -lt 0 -or $SettleValue -gt 1000) { return 'usage-settle-invalid' }
    if ($ActionValue -eq 'Press') {
        $resolved = Resolve-KeySequence -Spec $KeySpec
        if (-not $resolved.Ok) { return $resolved.Error }
    }
    if ($ActionValue -eq 'Type') {
        if ([string]::IsNullOrEmpty($TextValue)) { return 'usage-text-empty' }
        if ($TextValue.Length -gt $script:MaxTextLength) { return 'usage-text-too-long' }
        if ($TextValue -match "[`r`n`t]") { return 'usage-text-control-char' }
    }
    return ''
}

function Get-TargetField {
    # Read one field from a DevTools target object (PSCustomObject from ConvertFrom-Json
    # or a hashtable in the hermetic self-test). Missing fields read as ''.
    param($Target, [string]$Name)
    if ($null -eq $Target) { return '' }
    if ($Target -is [System.Collections.IDictionary]) {
        if ($Target.Contains($Name)) { return [string]$Target[$Name] }
        return ''
    }
    $prop = $Target.PSObject.Properties[$Name]
    if ($null -eq $prop) { return '' }
    return [string]$prop.Value
}

function Select-KeyTargets {
    # Pure target selection: keep non-blank page/webview targets only (about:blank is a
    # booting webview and never a valid keyboard target; devtools:// and non-page types
    # are excluded) and, when TitleFilter is non-empty, keep titles containing it
    # (case-insensitive). Returns the matching list; the caller refuses on 0 or >1.
    param($Targets, [string]$TitleFilter)
    $result = New-Object System.Collections.ArrayList
    if ($null -eq $Targets) { return @() }
    foreach ($t in @($Targets)) {
        if ($null -eq $t) { continue }
        $type = (Get-TargetField -Target $t -Name 'type').ToLowerInvariant()
        if ($type -ne 'page' -and $type -ne 'webview') { continue }
        $url = Get-TargetField -Target $t -Name 'url'
        if ([string]::IsNullOrWhiteSpace($url)) { continue }
        if ($url.StartsWith('devtools://')) { continue }
        if ($url -eq 'about:blank') { continue }
        $ws = Get-TargetField -Target $t -Name 'webSocketDebuggerUrl'
        if ([string]::IsNullOrWhiteSpace($ws)) { continue }
        $title = Get-TargetField -Target $t -Name 'title'
        if (-not [string]::IsNullOrWhiteSpace($TitleFilter)) {
            if ($title.IndexOf($TitleFilter, [System.StringComparison]::OrdinalIgnoreCase) -lt 0) { continue }
        }
        [void]$result.Add($t)
    }
    return $result.ToArray()
}

# ---------------------------------------------------------------------------
# Live helpers (not called by -SelfTest)
# ---------------------------------------------------------------------------

function Connect-KeyCdpSession {
    # Bounded connect to the selected DevTools page target. Returns
    # @{ Ok; Reason; State; Session; Target }. Every failure is a named refusal and
    # sends no input.
    param([int]$Port, [int]$TimeoutValue, [string]$TitleFilter)
    $targetList = @()
    try {
        $targetList = @(Get-CdpTargets -Port $Port -TimeoutMs ([Math]::Min($TimeoutValue, 3000)))
    } catch {
        return @{
            Ok = $false
            Reason = 'cdp-unreachable'
            State = ('no WebView2 DevTools endpoint answered on 127.0.0.1:' + $Port + ' - ' + $_.Exception.Message)
            Session = $null
            Target = $null
        }
    }
    $selected = @(Select-KeyTargets -Targets $targetList -TitleFilter $TitleFilter)
    if ($selected.Count -eq 0) {
        $stateText = 'no non-blank page/webview target'
        if (-not [string]::IsNullOrWhiteSpace($TitleFilter)) {
            $stateText = $stateText + ' with title containing [' + $TitleFilter + ']'
        }
        $stateText = $stateText + ' among ' + $targetList.Count + ' DevTools target(s)'
        if ($targetList.Count -gt 0) {
            $titles = New-Object System.Collections.ArrayList
            foreach ($t in $targetList) {
                $tt = ConvertTo-SafeValue -Value (Get-TargetField -Target $t -Name 'title')
                if ($tt -ne '') { [void]$titles.Add($tt) }
            }
            if ($titles.Count -gt 0) { $stateText = $stateText + '; observed titles: ' + ($titles.ToArray() -join ' | ') }
        }
        return @{ Ok = $false; Reason = 'target-not-found'; State = $stateText; Session = $null; Target = $null }
    }
    if ($selected.Count -gt 1) {
        return @{
            Ok = $false
            Reason = 'target-ambiguous'
            State = ($selected.Count.ToString() + ' page targets matched; pass -TargetTitle <substring> to select exactly one')
            Session = $null
            Target = $null
        }
    }

    $target = $selected[0]
    $wsUrl = Get-TargetField -Target $target -Name 'webSocketDebuggerUrl'
    $socket = New-Object System.Net.WebSockets.ClientWebSocket
    $cts = New-Object System.Threading.CancellationTokenSource
    try {
        $cts.CancelAfter($TimeoutValue)
        $connectTask = $socket.ConnectAsync([Uri]$wsUrl, $cts.Token)
        $completed = $connectTask.Wait($TimeoutValue)
        if (-not $completed) {
            try { $socket.Abort() } catch { }
            return @{ Ok = $false; Reason = 'connect-failed'; State = 'the DevTools websocket connect timed out'; Session = $null; Target = $null }
        }
    } catch {
        try { $socket.Abort() } catch { }
        return @{ Ok = $false; Reason = 'connect-failed'; State = ('the DevTools websocket connect failed: ' + $_.Exception.Message); Session = $null; Target = $null }
    } finally {
        try { $cts.Dispose() } catch { }
    }

    $session = [pscustomobject]@{
        Socket = $socket
        NextId = 0
        Events = (New-Object System.Collections.ArrayList)
        Endpoint = ('http://127.0.0.1:' + $Port)
        WebSocketDebuggerUrl = $wsUrl
        Target = $target
        Targets = $targetList.Count
        Closed = $false
        PendingReceiveTask = $null
        PendingReceiveBuffer = $null
        PendingReceiveStream = $null
    }
    return @{ Ok = $true; Reason = ''; State = ''; Session = $session; Target = $target }
}

function Send-KeySequence {
    # Dispatch the CDP event plan for every descriptor, bounded per command. Returns
    # @{ Ok; Reason; State; Sent; Expected }. Stops on the first command error and
    # reports how many of the planned events were accepted.
    param($Session, [object[]]$Descriptors, [int]$TimeoutValue, [int]$SettleValue)
    $sent = 0
    $expected = 0
    foreach ($d in $Descriptors) {
        $plan = @(Build-KeyEventPlan -Descriptor $d)
        foreach ($evt in $plan) {
            $expected++
            $response = Send-CdpCommand -Session $Session -Method 'Input.dispatchKeyEvent' -Params $evt -TimeoutMs $TimeoutValue
            if (-not $response.Ok) {
                return @{
                    Ok = $false
                    Reason = 'key-dispatch-failed'
                    State = ('Input.dispatchKeyEvent failed: ' + [string]$response.Error)
                    Sent = $sent
                    Expected = $expected
                }
            }
            $sent++
        }
        if ($SettleValue -gt 0) { Start-Sleep -Milliseconds $SettleValue }
    }
    return @{ Ok = $true; Reason = ''; State = ''; Sent = $sent; Expected = $expected }
}

# ---------------------------------------------------------------------------
# Hermetic self-test
# ---------------------------------------------------------------------------

function Invoke-SelfTest {
    $script:selfPassed = 0
    $script:selfFailed = 0

    function Add-SelfControl {
        param([int]$Number, [bool]$Ok, [string]$Detail)
        if ($Ok) {
            Write-Output ('CONTROL ' + $Number + ': PASS (' + $Detail + ')')
            $script:selfPassed++
        } else {
            Write-Output ('CONTROL ' + $Number + ': FAIL (' + $Detail + ')')
            $script:selfFailed++
        }
    }

    # 1. KEY MAP: the closed set maps to the expected key/code/virtual-key/text, and an
    #    unknown token is refused (non-vacuous: '$null' for a bad name, descriptors for
    #    good names).
    $enter = Get-KeyDescriptor -Name 'Enter'
    $space = Get-KeyDescriptor -Name 'Space'
    $tab = Get-KeyDescriptor -Name 'Tab'
    $shiftTab = Get-KeyDescriptor -Name 'ShiftTab'
    $esc = Get-KeyDescriptor -Name 'Escape'
    $arrowDown = Get-KeyDescriptor -Name 'ArrowDown'
    $badKey = Get-KeyDescriptor -Name 'F13'
    $mapOk = $true
    if ($null -eq $enter -or $enter.Vk -ne 13 -or $enter.Key -ne 'Enter' -or $enter.Code -ne 'Enter' -or $enter.Text -ne "`r") { $mapOk = $false }
    if ($null -eq $space -or $space.Vk -ne 32 -or $space.Key -ne ' ' -or $space.Code -ne 'Space' -or $space.Text -ne ' ') { $mapOk = $false }
    if ($null -eq $tab -or $tab.Vk -ne 9 -or $tab.Code -ne 'Tab' -or $tab.Text -ne '') { $mapOk = $false }
    if ($null -eq $shiftTab -or $shiftTab.Vk -ne 9 -or $shiftTab.Modifiers -ne 8 -or $shiftTab.ShiftWrap -ne $true) { $mapOk = $false }
    if ($null -eq $esc -or $esc.Vk -ne 27) { $mapOk = $false }
    if ($null -eq $arrowDown -or $arrowDown.Vk -ne 40) { $mapOk = $false }
    if ($null -ne $badKey) { $mapOk = $false }
    if ($null -ne (Get-KeyDescriptor -Name '')) { $mapOk = $false }
    Add-SelfControl -Number 1 -Ok $mapOk -Detail 'Enter=13/text CR, Space=32/space, Tab=9, ShiftTab=9+modifiers 8, Escape=27, ArrowDown=40; blank and unknown tokens return null'

    # 2. SEQUENCE PARSER: a valid sequence parses in order, while empty / unknown /
    #    empty-token / over-limit sequences are refused with a named usage code.
    $seq = Resolve-KeySequence -Spec 'Tab,Tab,ShiftTab'
    $seqOk = ($seq.Ok -eq $true) -and ($seq.Descriptors.Count -eq 3) -and ($seq.TokenNames.Count -eq 3) -and ($seq.TokenNames[0] -eq 'Tab') -and ($seq.TokenNames[2] -eq 'ShiftTab') -and ($seq.Descriptors[2].ShiftWrap -eq $true)
    $emptySeq = Resolve-KeySequence -Spec ''
    $badSeq = Resolve-KeySequence -Spec 'Enter,Bogus'
    $emptyTokenSeq = Resolve-KeySequence -Spec 'Enter,,Tab'
    $longTokens = New-Object System.Collections.ArrayList
    for ($i = 0; $i -lt 33; $i++) { [void]$longTokens.Add('Tab') }
    $longSeq = Resolve-KeySequence -Spec ($longTokens.ToArray() -join ',')
    $seqRefusalsOk = (-not $emptySeq.Ok) -and ($emptySeq.Error -eq 'usage-key-empty') -and (-not $badSeq.Ok) -and ($badSeq.Error -eq 'usage-key-unknown') -and (-not $emptyTokenSeq.Ok) -and ($emptyTokenSeq.Error -eq 'usage-key-empty-token') -and (-not $longSeq.Ok) -and ($longSeq.Error -eq 'usage-key-sequence-too-long')
    Add-SelfControl -Number 2 -Ok ($seqOk -and $seqRefusalsOk) -Detail 'Tab,Tab,ShiftTab -> 3 descriptors in order; blank, unknown, empty-token and 33-key sequences refused by code'

    # 3. CDP EVENT WIRE SHAPE (the input ABI): each descriptor emits keyDown/rawKeyDown
    #    plus keyUp with key/code/windowsVirtualKeyCode/nativeVirtualKeyCode, text only
    #    on text-bearing keys, and ShiftTab emits the 4-event Shift-wrapped plan.
    $enterPlan = @(Build-KeyEventPlan -Descriptor $enter)
    $tabPlan = @(Build-KeyEventPlan -Descriptor $tab)
    $spacePlan = @(Build-KeyEventPlan -Descriptor $space)
    $shiftPlan = @(Build-KeyEventPlan -Descriptor $shiftTab)
    $wireOk = $true
    if ($enterPlan.Count -ne 2) { $wireOk = $false }
    if ($wireOk) {
        $dEnter = $enterPlan[0]
        $uEnter = $enterPlan[1]
        if ($dEnter['type'] -ne 'keyDown' -or $dEnter['key'] -ne 'Enter' -or $dEnter['code'] -ne 'Enter') { $wireOk = $false }
        if ($dEnter['windowsVirtualKeyCode'] -ne 13 -or $dEnter['nativeVirtualKeyCode'] -ne 13 -or $dEnter['text'] -ne "`r" -or $dEnter['unmodifiedText'] -ne "`r") { $wireOk = $false }
        if ($uEnter['type'] -ne 'keyUp' -or $uEnter['windowsVirtualKeyCode'] -ne 13) { $wireOk = $false }
    }
    if ($tabPlan.Count -ne 2 -or $tabPlan[0]['type'] -ne 'rawKeyDown' -or $tabPlan[0]['key'] -ne 'Tab' -or $tabPlan[0]['code'] -ne 'Tab' -or $tabPlan[0]['windowsVirtualKeyCode'] -ne 9 -or $tabPlan[0].Contains('text')) { $wireOk = $false }
    if ($spacePlan.Count -ne 2 -or $spacePlan[0]['type'] -ne 'keyDown' -or $spacePlan[0]['key'] -ne ' ' -or $spacePlan[0]['code'] -ne 'Space' -or $spacePlan[0]['text'] -ne ' ' -or $spacePlan[0]['windowsVirtualKeyCode'] -ne 32) { $wireOk = $false }
    if ($shiftPlan.Count -ne 4) {
        $wireOk = $false
    } else {
        if ($shiftPlan[0]['code'] -ne 'ShiftLeft' -or $shiftPlan[0]['windowsVirtualKeyCode'] -ne 16 -or $shiftPlan[0]['modifiers'] -ne 8 -or $shiftPlan[0]['type'] -ne 'rawKeyDown') { $wireOk = $false }
        if ($shiftPlan[1]['key'] -ne 'Tab' -or $shiftPlan[1]['modifiers'] -ne 8 -or $shiftPlan[1]['type'] -ne 'rawKeyDown') { $wireOk = $false }
        if ($shiftPlan[2]['type'] -ne 'keyUp' -or $shiftPlan[2]['modifiers'] -ne 8) { $wireOk = $false }
        if ($shiftPlan[3]['code'] -ne 'ShiftLeft' -or $shiftPlan[3]['type'] -ne 'keyUp' -or $shiftPlan[3]['modifiers'] -ne 0) { $wireOk = $false }
    }
    $wireJson = ($enterPlan[0] | ConvertTo-Json -Compress -Depth 4)
    if ($wireJson -notmatch '"windowsVirtualKeyCode":13' -or $wireJson -notmatch '"type":"keyDown"' -or $wireJson -notmatch '"code":"Enter"') { $wireOk = $false }
    Add-SelfControl -Number 3 -Ok $wireOk -Detail 'Enter keyDown(text)/keyUp vk 13; Tab rawKeyDown vk 9 no text; Space keyDown text vk 32; ShiftTab 4 events (ShiftLeft 16 mods 8, Tab mods 8, keyUp mods 8, Shift keyUp mods 0); JSON wire names present'

    # 4. TARGET SELECTION: non-blank page/webview targets only, title filter is
    #    case-insensitive substring, and non-matching filters select nothing.
    $targets = @(
        @{ type = 'page'; title = 'Fredo [spec3470]'; url = 'http://localhost:16000/'; webSocketDebuggerUrl = 'ws://127.0.0.1:9334/devtools/page/1' },
        @{ type = 'service_worker'; title = 'sw'; url = 'http://localhost:16000/sw.js'; webSocketDebuggerUrl = 'ws://127.0.0.1:9334/devtools/page/2' },
        @{ type = 'page'; title = 'about'; url = 'about:blank'; webSocketDebuggerUrl = 'ws://127.0.0.1:9334/devtools/page/3' },
        @{ type = 'page'; title = 'DevTools'; url = 'devtools://devtools/bundled/inspector.html'; webSocketDebuggerUrl = 'ws://127.0.0.1:9334/devtools/page/4' },
        @{ type = 'page'; title = 'Companion overlay'; url = 'http://localhost:16000/overlay'; webSocketDebuggerUrl = 'ws://127.0.0.1:9334/devtools/page/5' }
    )
    $allCandidates = @(Select-KeyTargets -Targets $targets -TitleFilter '')
    $oneByTitle = @(Select-KeyTargets -Targets $targets -TitleFilter 'SPEC3470')
    $companionOnly = @(Select-KeyTargets -Targets $targets -TitleFilter 'companion')
    $noneByTitle = @(Select-KeyTargets -Targets $targets -TitleFilter 'zzz-no-such-target')
    $selectOk = ($allCandidates.Count -eq 2) -and ($oneByTitle.Count -eq 1) -and ((Get-TargetField -Target $oneByTitle[0] -Name 'title') -eq 'Fredo [spec3470]') -and ($companionOnly.Count -eq 1) -and ($noneByTitle.Count -eq 0)
    Add-SelfControl -Number 4 -Ok $selectOk -Detail 'excludes service_worker, devtools:// and about:blank; empty filter -> 2 targets; spec3470/companion case-insensitive -> 1 each; non-match -> 0'

    # 5. RESULT / REFUSAL FORMAT: one line, fields in order, bracketing of whitespace
    #    values, and a value carrying a newline cannot forge a second line (the raw
    #    value WOULD split, the formatted line does not - non-vacuous).
    $successLine = Format-KeyValueLine -Fields ([ordered]@{
        OK = 'true'
        ACTION = 'Press'
        KEYS = 'Tab,Tab,ShiftTab'
        EVENTS_SENT = '6'
        EVENTS_EXPECTED = '6'
        CDP_PORT = '9334'
        TARGET_TITLE = 'Fredo [spec3470]'
        TARGET_URL = 'http://localhost:16000/'
    })
    $refusalLine = New-RefusalLine -ActionResult 'Press' -Reason 'cdp-unreachable' -State 'no endpoint on 127.0.0.1:9334' -Port 9334 -ResultKind 'REFUSED'
    $dirtyLine = Format-KeyValueLine -Fields ([ordered]@{ OK = 'false'; STATE = ('bad' + "`n" + 'OK=true') })
    $rawDirty = 'STATE=' + 'bad' + "`n" + 'OK=true'
    $formatOk = ($successLine -notmatch "[`r`n]") -and ($successLine -match '^OK=true ACTION=Press ') -and ($successLine -match 'TARGET_TITLE=\[Fredo \(spec3470\)\]') -and ($successLine -match 'EVENTS_SENT=6') -and ($refusalLine -notmatch "[`r`n]") -and ($refusalLine -match 'OK=false RESULT=REFUSED') -and ($refusalLine -match 'REASON=cdp-unreachable') -and ($refusalLine -match 'PREREQUISITE=WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9334') -and ($dirtyLine -notmatch "[`r`n]") -and (($rawDirty -split "`n").Count -eq 2)
    Add-SelfControl -Number 5 -Ok $formatOk -Detail 'success and refusal lines are one line each with ordered keys and bracketed title; a newline-bearing value is neutralised while the raw value would forge 2 lines (non-vacuous)'

    # 6. ARGUMENT GUARDS: a valid request is accepted; each bad arm is refused by code.
    $text257 = ('a' * 257)
    $validPress = Test-KeyRequestArgs -ActionValue 'Press' -KeySpec 'Enter' -TextValue '' -PortValue 9334 -TimeoutValue 5000 -SettleValue 40
    $validType = Test-KeyRequestArgs -ActionValue 'Type' -KeySpec '' -TextValue 'zzzz-nothing' -PortValue 9334 -TimeoutValue 5000 -SettleValue 40
    $badAction = Test-KeyRequestArgs -ActionValue 'Bogus' -KeySpec 'Enter' -TextValue '' -PortValue 9334 -TimeoutValue 5000 -SettleValue 40
    $badPort = Test-KeyRequestArgs -ActionValue 'Press' -KeySpec 'Enter' -TextValue '' -PortValue 0 -TimeoutValue 5000 -SettleValue 40
    $badTimeout = Test-KeyRequestArgs -ActionValue 'Press' -KeySpec 'Enter' -TextValue '' -PortValue 9334 -TimeoutValue 10 -SettleValue 40
    $badSettle = Test-KeyRequestArgs -ActionValue 'Press' -KeySpec 'Enter' -TextValue '' -PortValue 9334 -TimeoutValue 5000 -SettleValue 5000
    $badTextEmpty = Test-KeyRequestArgs -ActionValue 'Type' -KeySpec '' -TextValue '' -PortValue 9334 -TimeoutValue 5000 -SettleValue 40
    $badTextLong = Test-KeyRequestArgs -ActionValue 'Type' -KeySpec '' -TextValue $text257 -PortValue 9334 -TimeoutValue 5000 -SettleValue 40
    $badTextCtrl = Test-KeyRequestArgs -ActionValue 'Type' -KeySpec '' -TextValue ("a`nb") -PortValue 9334 -TimeoutValue 5000 -SettleValue 40
    $badKeySpec = Test-KeyRequestArgs -ActionValue 'Press' -KeySpec 'Bogus' -TextValue '' -PortValue 9334 -TimeoutValue 5000 -SettleValue 40
    $guardsOk = ($validPress -eq '') -and ($validType -eq '') -and ($badAction -eq 'usage-action-invalid') -and ($badPort -eq 'usage-port-invalid') -and ($badTimeout -eq 'usage-timeout-invalid') -and ($badSettle -eq 'usage-settle-invalid') -and ($badTextEmpty -eq 'usage-text-empty') -and ($badTextLong -eq 'usage-text-too-long') -and ($badTextCtrl -eq 'usage-text-control-char') -and ($badKeySpec -eq 'usage-key-unknown')
    Add-SelfControl -Number 6 -Ok $guardsOk -Detail 'valid Press/Type accepted; action, port, timeout, settle, empty/oversize/control-char text and unknown-key requests refused by named usage code'

    # 7. CONTRACT / NO CODE SEAM: the source declares the closed action set, names the
    #    DevTools input method and the launch env-var prerequisite, imports the shared
    #    CDP client, and carries no expression/command-invocation seam. Tokens are built
    #    from parts so this control cannot count its own fixture; a planted seam fires
    #    and a decoy getter does not (non-vacuous).
    $sourceText = ''
    if (-not [string]::IsNullOrWhiteSpace($script:SelfPath) -and (Test-Path -LiteralPath $script:SelfPath -PathType Leaf)) {
        $sourceText = [System.IO.File]::ReadAllText($script:SelfPath)
    }
    $seam1 = 'Invoke' + '-Expression'
    $seam2 = 'Invoke' + '-Command'
    $seam3 = 'Start' + '-Process'
    $seam4 = 'Script' + 'Block'
    $seam5 = 'i' + 'ex' + ' '
    $seamPattern = '(?m)(' + [regex]::Escape($seam1) + '|' + [regex]::Escape($seam2) + '|' + [regex]::Escape($seam3) + '|' + [regex]::Escape($seam4) + '|' + [regex]::Escape($seam5) + ')'
    $seamHits = 0
    if ($sourceText.Length -gt 0) { $seamHits = [regex]::Matches($sourceText, $seamPattern).Count }
    $planted = ('x ' + $seam1 + ' $code; ' + $seam3 + ' x')
    $plantedHits = [regex]::Matches($planted, $seamPattern).Count
    $decoy = 'Get-Command Send-CdpCommand'
    $decoyHits = [regex]::Matches($decoy, $seamPattern).Count
    $moduleExportOk = $false
    try {
        $cmd = Get-Command Send-CdpCommand -ErrorAction Stop
        if ($null -ne $cmd) { $moduleExportOk = $true }
    } catch { $moduleExportOk = $false }
    $contractOk = ($sourceText.Length -gt 0) -and ($seamHits -eq 0) -and ($plantedHits -ge 2) -and ($decoyHits -eq 0)
    $contractOk = $contractOk -and ($sourceText -match [regex]::Escape("ValidateSet('Press', 'Type', 'SelfTest')"))
    $contractOk = $contractOk -and ($sourceText -match [regex]::Escape('Input.dispatchKeyEvent'))
    $contractOk = $contractOk -and ($sourceText -match [regex]::Escape('WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS'))
    $contractOk = $contractOk -and ($sourceText -match [regex]::Escape('fredo-cdp.psm1'))
    $contractOk = $contractOk -and ($sourceText -match [regex]::Escape('function Get-KeyDescriptor'))
    $contractOk = $contractOk -and ($script:ModuleLoaded -eq $true) -and $moduleExportOk
    Add-SelfControl -Number 7 -Ok $contractOk -Detail 'closed ValidateSet + closed key map + Input.dispatchKeyEvent + launch env-var prerequisite + shared CDP module loaded/exporting; 0 expression/command seams (planted fires >=2, decoy 0)'

    # 8. ASCII-ONLY: this file must contain no non-ASCII byte (PowerShell 5.1 hazard).
    $allAscii = $false
    if (-not [string]::IsNullOrWhiteSpace($script:SelfPath) -and (Test-Path -LiteralPath $script:SelfPath -PathType Leaf)) {
        $allAscii = $true
        $rawBytes = [System.IO.File]::ReadAllBytes($script:SelfPath)
        foreach ($b in $rawBytes) { if ($b -gt 127) { $allAscii = $false; break } }
    }
    Add-SelfControl -Number 8 -Ok $allAscii -Detail 'file is ASCII-only'

    if ($script:selfFailed -eq 0) {
        Write-Output ('SELFTEST: PASS (' + $script:selfPassed + ' controls passed)')
        exit 0
    }
    Write-Output ('SELFTEST: FAIL (' + $script:selfFailed + ' control(s) reddened, ' + $script:selfPassed + ' passed)')
    exit 2
}

# ---------------------------------------------------------------------------
# Initialise shared client + SelfTest dispatch
# ---------------------------------------------------------------------------

$script:SelfPath = $PSCommandPath
if ([string]::IsNullOrWhiteSpace($script:SelfPath)) { $script:SelfPath = $MyInvocation.MyCommand.Path }

# .opencode/tests/settings/keyboard-drive.ps1 -> .opencode/scripts/fredo-cdp.psm1
$script:ModulePath = Join-Path (Split-Path -Parent (Split-Path -Parent $PSScriptRoot)) 'scripts\fredo-cdp.psm1'
$script:ModuleLoaded = $false
if (Test-Path -LiteralPath $script:ModulePath -PathType Leaf) {
    try {
        Import-Module $script:ModulePath -Force -ErrorAction Stop
        $script:ModuleLoaded = $true
    } catch {
        $script:ModuleLoaded = $false
    }
}

if ($SelfTest -or $Action -eq 'SelfTest') {
    Invoke-SelfTest
}

# ---------------------------------------------------------------------------
# Argument validation (USAGE refusals happen before any DevTools contact)
# ---------------------------------------------------------------------------

$usageError = Test-KeyRequestArgs -ActionValue $Action -KeySpec $Key -TextValue $Text -PortValue $CdpPort -TimeoutValue $TimeoutMs -SettleValue $SettleMs
if ($usageError -ne '') {
    Write-Output (New-RefusalLine -ActionResult $Action -Reason $usageError -State 'the request was refused before any DevTools contact; allowed keys: Enter, Space, Tab, ShiftTab, Escape, ArrowUp, ArrowDown, ArrowLeft, ArrowRight, Home, End, PageUp, PageDown, Backspace, Delete' -Port $CdpPort -ResultKind 'USAGE')
    exit 1
}

if (-not $script:ModuleLoaded) {
    Write-Output (New-RefusalLine -ActionResult $Action -Reason 'cdp-module-missing' -State ('the shared DevTools client could not be loaded from ' + $script:ModulePath) -Port $CdpPort -ResultKind 'REFUSED')
    exit 2
}

# ---------------------------------------------------------------------------
# Connect and drive
# ---------------------------------------------------------------------------

$conn = Connect-KeyCdpSession -Port $CdpPort -TimeoutValue $TimeoutMs -TitleFilter $TargetTitle
if (-not $conn.Ok) {
    Write-Output (New-RefusalLine -ActionResult $Action -Reason $conn.Reason -State $conn.State -Port $CdpPort -ResultKind 'REFUSED')
    exit 2
}

$session = $conn.Session
$target = $conn.Target
$targetTitleValue = Get-TargetField -Target $target -Name 'title'
$targetUrlValue = Get-TargetField -Target $target -Name 'url'
$resultExit = 0
$resultLine = ''

try {
    if ($Action -eq 'Press') {
        $resolved = Resolve-KeySequence -Spec $Key
        $dispatch = Send-KeySequence -Session $session -Descriptors @($resolved.Descriptors) -TimeoutValue $TimeoutMs -SettleValue $SettleMs
        if (-not $dispatch.Ok) {
            $fields = [ordered]@{
                OK = 'false'
                RESULT = 'FAILED_DRIVE'
                ACTION = 'Press'
                REASON = $dispatch.Reason
                STATE = $dispatch.State
                CDP_PORT = [string]$CdpPort
                EVENTS_SENT = [string]$dispatch.Sent
                EVENTS_EXPECTED = [string]$dispatch.Expected
                TARGET_TITLE = $targetTitleValue
                TARGET_URL = $targetUrlValue
            }
            $resultLine = Format-KeyValueLine -Fields $fields
            $resultExit = 3
        } else {
            $fields = [ordered]@{
                OK = 'true'
                ACTION = 'Press'
                KEYS = ($resolved.TokenNames -join ',')
                EVENTS_SENT = [string]$dispatch.Sent
                EVENTS_EXPECTED = [string]$dispatch.Expected
                CDP_PORT = [string]$CdpPort
                TARGET_TITLE = $targetTitleValue
                TARGET_URL = $targetUrlValue
            }
            $resultLine = Format-KeyValueLine -Fields $fields
            $resultExit = 0
        }
    } elseif ($Action -eq 'Type') {
        $inserted = Send-CdpInsertText -Session $session -Text $Text
        if (-not $inserted) {
            $fields = [ordered]@{
                OK = 'false'
                RESULT = 'FAILED_DRIVE'
                ACTION = 'Type'
                REASON = 'text-insert-failed'
                STATE = 'Input.insertText returned no success response'
                CDP_PORT = [string]$CdpPort
                TARGET_TITLE = $targetTitleValue
                TARGET_URL = $targetUrlValue
            }
            $resultLine = Format-KeyValueLine -Fields $fields
            $resultExit = 3
        } else {
            $fields = [ordered]@{
                OK = 'true'
                ACTION = 'Type'
                TEXT_LENGTH = [string]$Text.Length
                CDP_PORT = [string]$CdpPort
                TARGET_TITLE = $targetTitleValue
                TARGET_URL = $targetUrlValue
            }
            $resultLine = Format-KeyValueLine -Fields $fields
            $resultExit = 0
        }
    }
} finally {
    try { Close-FredoCdp -Session $session } catch { }
}

Write-Output $resultLine
exit $resultExit
