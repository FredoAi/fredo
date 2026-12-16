# Spec #3465 - companion motion : the RENDERED-OVER-TIME frame-diff instrument (committed fixture)
#
# WHY THIS FILE EXISTS (QA Plan Q-11 / Q-12; G-216 / G-509 / G-571 / G-188)
#   The AC-3 perceived-motion claim needs a RENDERED-over-time metric: full-viewport
#   native frames captured at ~100 ms across a full allowed-teleport out+in cycle and
#   a pairwise full-frame pixel diff (G-216). The Tester's `tauri_webview_screenshot`
#   is an agent tool call whose per-turn cadence (~seconds) exceeds the teleport
#   one-shot window, so frames cannot be sampled across agent turns.
#
#   This instrument runs the WHOLE cycle in ONE process. It speaks the same raw
#   bridge-WebSocket command the overlay suite ships
#   (`companion-overlay/fixtures/overlay-evidence.ps1`): the pinned plugin's fixed
#   `capture_native_screenshot` command, which resolves a `windowLabel` to the
#   webview and calls the NATIVE viewport capture from the app process. It has NO
#   free-form command, NO eval and NO JS gate. Between captures it drives ONE real
#   OS Ctrl+right-click gesture (Win32 SendInput) inside the resolved target window
#   -> the shipped user gesture for an allowed teleport; a hosted Fredo in that
#   window plays the full out -> in -> idle cycle (the same-window allowed teleport).
#
# WHAT IT MAY DO (and nothing else)
#   Closed action set: Capture (drive one allowed-teleport gesture inside the target
#   window and capture native frames at ~100 ms from t=-200 ms to t=+2200 ms around
#   the gesture; write PNGs + a timestamped receipt; compute the pairwise full-frame
#   diff count), SelfTest (hermetic controls, no network, no real input).
#   Input: ONE SendInput Ctrl+right-click at the point (defaults to the centre of
#   the resolved target window), cursor saved and restored, PLUS ONE post-settle
#   SendInput Escape key (VK_ESCAPE down/up) to the focused composer field after the
#   cycle end, which closes the auto-opened composer through the shipped field-scoped
#   handler (the declared composer-closed capture state). It never types text, never
#   moves/resizes a window and never injects code into any document.
#
# DERIVED CONSTANTS (mirrored rule, G-509 - never copied literals)
#   TELEPORT_OUT_MS / TELEPORT_IN_MS are PARSED from the product source
#   `apps/ui/src/shared/components/fredo-avatar/avatarClips.ts`; the +50 ms settle
#   gap from `apps/ui/src/shared/components/companion/CompanionEntity.tsx`; the
#   away 80x80 / home 160x160 avatar boxes from
#   `apps/ui/src/shared/components/fredo-avatar/fredoAvatarSizes.ts` (AVATAR_SEAT
#   through the declared 1:1 FREDO_AVATAR_ASPECT_SQUARE) and
#   `apps/ui/src/shared/components/fredo-avatar/fredoAvatarIdle.css` (the wrapper
#   idle envelope: largest translateY magnitude in `fredo-idle-bob` + largest
#   drop-shadow blur in `fredo-idle-glow` = 2 + 6 = 8 px today). The perceptual
#   floor is DERIVED: ceil(1% of the measured box area) -> 64 px away (80x80) /
#   256 px home (160x160), NEVER raised. T_CYCLE_COVER_MS = out + settle + in +
#   settle + 500 ms sampling margin. A missing/unparseable product constant is
#   REFUSED (exit 2), never silently defaulted.
#   BAND ARITHMETIC (rework round 3, ST-5-R2): the product cycle ends at
#   `CycleEndMs = InLegEndMs + SettleGapMs` (1700 ms for the shipped 800 ms
#   teleport: out 0..800, settle 50, in 850..1650, settle 50 -> 1700). A pair is
#   `pre` ONLY when BOTH endpoints are wholly before the gesture (`ToT <
#   OutLegStartMs`; a pair straddling the gesture is `other`). A pair is `settled`
#   ONLY when BOTH endpoints are at/after `CycleEndMs` AND the pair is in the
#   declared composer-closed state (both endpoints at/after the recorded
#   `BOX_CLOSE_AT_MS`). Pairs spanning the box-open (`CycleEndMs`) or box-close
#   transitions are `other`, never `settled`. Mid-band pairs stay midpoint-based
#   offsets 500..700 ms of the out and in legs.
#   REST-CONTROL RULE (rework round 4, ST-5-R3, G-509 - mirrored from the product):
#   the `pre` and `settled` negative-control bands gate on the DECLARED AVATAR
#   FOOTPRINT. A rest pair is OK iff its full-frame diff_px < FLOOR_PX OR its
#   changed-pixel bounding box (bbox_w x bbox_h) is confined to ONE declared
#   avatar footprint window: bbox_w <= BoxW + 2*IDLE_ENVELOPE_PX AND bbox_h <=
#   BoxH + 2*IDLE_ENVELOPE_PX (away today 80 + 2*8 = 96 x 96; home 176 x 176).
#   IDLE_ENVELOPE_PX is parsed fail-closed from `fredoAvatarIdle.css` (`fredo-idle-bob`
#   translateY 2 px + `fredo-idle-glow` drop-shadow blur 6 px today); a missing or
#   unparseable keyframe REFUSES the run (`idle-envelope-not-found`, exit 2) and
#   is never defaulted. AUTHORITY: the shipped settled presentation loops the
#   authored idle clip inside the avatar box (`AVATAR_CLIPS.idle = {loop:true,
#   durationSeconds:1.333}`, avatarClips.ts:73; the mixer plays it continuously,
#   avatarRenderer.ts:567-591; the wrapper CSS keyframes are gated off on the
#   renderer path, companion.css:10-12 `[data-avatar-anim='css']`; the non-renderer
#   poster path's wrapper bob/glow is the same declared 8 px envelope,
#   fredoAvatarIdle.css:19-21), so whole-frame pixel stillness inside the avatar
#   box is not a property the product has. WHAT THIS CONTROL PROVES / DOES NOT
#   PROVE: it proves that in the declared rest bands no motion >= the floor occurs
#   OUTSIDE one declared avatar footprint window - a composer rest beat (400x64),
#   a reply bubble, a window artifact or capture noise >= 64 px still reddens; it
#   does NOT assert pixel stillness inside the avatar box, because the shipped
#   settled state is an authored looping idle clip. The state settle
#   (`teleport-in` -> `idle` at ANIM_DURATION['teleport-in'] + 50) stays owned by
#   the separate `data-state` sampler leg (F-375), never inferred from the frame
#   diff. The floor (64 px away / 256 px home) and the mid-band gates (full-frame
#   diff >= FLOOR_PX) are UNCHANGED - the footprint allowance applies to the `pre`
#   and `settled` rest-control bands ONLY.
#   KNOWN CAPTURE STATE: the same-window teleport auto-opens and focuses the
#   composer at `ANIM_DURATION['teleport-in'] + 50` after arrival (CompanionEntity
#   settle-open -> openComposer, CompanionComposer focuses the field). After the
#   cycle end the instrument sends exactly ONE OS Escape key (SendInput, no typing,
#   no eval) to the focused field, which closes the box through the shipped
#   field-scoped handler (`CompanionComposer.tsx` handleKeyDown Escape -> dismiss),
#   waits `EscapeSettleMs`, and records `CAPTURE_STATE=composer-closed`, the
#   derived `BOX_OPEN_AT_MS` and the measured `BOX_CLOSE_AT_MS`. If that Escape
#   cannot be sent to the target window (not foreground / short SendInput) the run
#   is FAILED_DRIVE (exit 3), never a PASS on an undeclared state.
#   Sampling constants (plan-named): FRAME_INTERVAL_MS=100, PAIR_GAP_MS=100,
#   per-channel pixel threshold T=8, PRE_ROLL_MS=200, mid-band offsets 500..700 ms
#   of the out and in legs, timer tolerance 150 ms, composer Escape scheduled
#   `EscapeAfterMs = CycleEndMs + 100`, `EscapeSettleMs = 80`.
#
# FALSIFIABILITY (G-509)
#   -SelfTest runs the SAME evaluator over known-answer synthetic frame sets: a
#   correctly-timed 800 ms set PASSES, and a motionless set, a pre-change 400 ms
#   world, a stalled-out set, an out-800/in-400 set, a pre-gesture-motion set, a
#   settled-motion set, a sparse (uncovered band) set and a dimension-changed set
#   each FAIL naming their clause. Two further controls pin the round-3 band
#   re-cut: a synthetic pair straddling the gesture (midpoint before 0, motion >=
#   floor) is classed `other` and leaves `CONTROL_PRE=ok` while `pre-motion` still
#   reddens pre-gesture-control-violated; a synthetic pair straddling `CycleEndMs`
#   with motion is classed `other` and leaves `CONTROL_SETTLED=ok` while
#   `settled-motion` (motion after `CycleEndMs`) still reddens
#   settled-control-violated. Control 16 pins the idle-envelope derivation and its
#   fail-closed refusal. Controls 17/18 pin the round-4 declared-footprint
#   rest-control rule: a synthetic rest beat CONFINED inside the declared
#   footprint window (diff >= floor, bbox inside the window) reads
#   `CONTROL_PRE=ok` / `CONTROL_SETTLED=ok` (positive), and the SAME beat with a
#   footprint smaller than its changed-pixel bbox reddens
#   `pre-gesture-control-violated` / `settled-control-violated` (negative
#   falsifiability). The live run carries its own negative controls: every
#   wholly-pre pair and every wholly-settled composer-closed pair after
#   `CycleEndMs` must read diff < floor OR be confined to one declared avatar
#   footprint window (`confined=yes`). The 64 px floor is never raised.
#
# EXIT CODES (distinct states, never coerced - G-315 / G-470)
#   0  OK: frames captured, receipt written, metric PASS.
#   2  REFUSED: the instrument could not run - bad argument, product constant
#      unreadable, bridge unreachable, target window unresolved/ambiguous, point
#      not on target, capture failed, receipt unwritable, or -SelfTest reddened a
#      control. No metric reading is claimed.
#   3  FAILED_DRIVE: the gesture was sent and a later frame capture failed, the
#      post-settle composer-close Escape could not be sent (target not foreground
#      or short SendInput), or the receipt could not be written - the run is
#      incomplete, not a metric reading.
#   4  METRIC_FAIL: the frames were captured and the receipt written, and the
#      rendered-over-time metric did NOT meet the criterion. REASON=<code> lines
#      name every failing clause. This is a PRODUCT reading, distinct from a refusal.
#
# USAGE (the tester's allowlisted form - `powershell -File .opencode/tests/*`)
#   powershell -File .opencode/tests/companion/fixtures/motion-evidence.ps1 `
#       -Action Capture -WindowLabel app-wireframe -TitleMatch "<title>" `
#       -OutDir .opencode/tmp/3465/e2e
#   ... -X 640 -Y 420        (optional absolute screen point inside the target window;
#                             default = the resolved target window's centre)
#   ... -Box away|home       (which declared avatar box the floor is derived from)
#   ... -Manifest <env-root>/manifest.json  (reads ports.mcp; else -Port, default 9223)
#   ... -SelfTest
#
# THIS FILE IS ASCII ONLY ON PURPOSE: PowerShell 5.1 decodes a BOM-less .ps1 through
# the local ANSI code page, and a non-ASCII character inside a quoted string can
# terminate the string and unparse the whole script. -SelfTest asserts this property.

[CmdletBinding()]
param(
    [string]$Action = 'Capture',

    # The webview window label to capture natively (a label, never code).
    [string]$WindowLabel = 'app-wireframe',

    # Bridge endpoint. -Manifest (optional) overrides -Port from its ports.mcp.
    # (Named -BridgeHost, not -Host: $Host is a PowerShell automatic read-only variable.)
    [string]$BridgeHost = '127.0.0.1',
    [int]$Port = 9223,
    [string]$Manifest = '',

    # Output. Frames + the timestamped receipt are written under -OutDir.
    [string]$OutDir = '.opencode/tmp/3465/e2e',
    [string]$Tag = 'motion',

    # Target window selector (process + title/class match; resolved and REFUSED when
    # absent or ambiguous, G-472). The default point is the centre of its rect.
    [string]$TitleMatch = '',
    [string]$ClassMatch = '',
    [string]$ProcessName = 'fredo',
    [int]$ProcessId = 0,

    # Optional absolute screen gesture point. Both blank = the target centre.
    # Declared as strings so an incomplete/unparseable pair is a NAMED refusal.
    [string]$X = '',
    [string]$Y = '',

    # Which declared avatar box the perceptual floor is derived from.
    [string]$Box = 'away',

    # Product tree root (default: resolved from this script's committed location).
    [string]$RepoRoot = '',

    [int]$TimeoutMs = 15000,
    [int]$PostHideWaitMs = 250,
    [switch]$KeepConsole,
    [switch]$SelfTest
)

$ErrorActionPreference = 'Stop'

# ---------------------------------------------------------------------------
# Pure C# helpers (no System.Drawing reference here; byte[] pixel diff only)
# ---------------------------------------------------------------------------

$script:diffDefinition = @'
// Count pixels where any of B, G, R differs by MORE than threshold between two
// packed BGRA frames of identical dimensions. Alpha is ignored. Strictly greater:
// a delta equal to T is below the per-channel threshold.
public static int DiffCount(byte[] a, byte[] b, int width, int height, int threshold) {
    int pixels = width * height;
    int count = 0;
    for (int i = 0; i < pixels; i++) {
        int idx = i * 4;
        int db = System.Math.Abs((int)a[idx] - (int)b[idx]);
        int dg = System.Math.Abs((int)a[idx + 1] - (int)b[idx + 1]);
        int dr = System.Math.Abs((int)a[idx + 2] - (int)b[idx + 2]);
        int m = db;
        if (dg > m) { m = dg; }
        if (dr > m) { m = dr; }
        if (m > threshold) { count++; }
    }
    return count;
}

// Changed-pixel bounding box for the same delta rule (strictly greater than
// threshold). Returns { count, minX, minY, bboxW, bboxH }; all zeros when no
// pixel changed. The count equals DiffCount for the same pair.
public static int[] DiffBBox(byte[] a, byte[] b, int width, int height, int threshold) {
    int count = 0;
    int minX = width;
    int minY = height;
    int maxX = -1;
    int maxY = -1;
    for (int y = 0; y < height; y++) {
        for (int x = 0; x < width; x++) {
            int idx = (y * width + x) * 4;
            int db = System.Math.Abs((int)a[idx] - (int)b[idx]);
            int dg = System.Math.Abs((int)a[idx + 1] - (int)b[idx + 1]);
            int dr = System.Math.Abs((int)a[idx + 2] - (int)b[idx + 2]);
            int m = db;
            if (dg > m) { m = dg; }
            if (dr > m) { m = dr; }
            if (m > threshold) {
                count++;
                if (x < minX) { minX = x; }
                if (y < minY) { minY = y; }
                if (x > maxX) { maxX = x; }
                if (y > maxY) { maxY = y; }
            }
        }
    }
    if (count == 0) { return new int[] { 0, 0, 0, 0, 0 }; }
    return new int[] { count, minX, minY, (maxX - minX + 1), (maxY - minY + 1) };
}

// Pack a LockBits stride buffer into width*height*4 packed BGRA rows. The absolute
// stride is used so a bottom-up or top-down orientation is handled identically for
// both frames (a consistent orientation does not affect a frame-to-frame diff).
public static byte[] Pack(byte[] raw, int width, int height, int stride) {
    int rowBytes = width * 4;
    int absStride = stride < 0 ? -stride : stride;
    byte[] packed = new byte[width * height * 4];
    for (int y = 0; y < height; y++) {
        System.Buffer.BlockCopy(raw, y * absStride, packed, y * rowBytes, rowBytes);
    }
    return packed;
}

public static byte[] NewSolidFrame(int width, int height, byte r, byte g, byte b) {
    int pixels = width * height;
    byte[] d = new byte[pixels * 4];
    for (int i = 0; i < pixels; i++) {
        int idx = i * 4;
        d[idx] = b;
        d[idx + 1] = g;
        d[idx + 2] = r;
        d[idx + 3] = 255;
    }
    return d;
}

public static byte[] WithBlock(byte[] source, int width, int height, int x, int y, int bw, int bh, byte r, byte g, byte b) {
    byte[] d = (byte[])source.Clone();
    for (int yy = y; yy < y + bh; yy++) {
        if (yy < 0 || yy >= height) { continue; }
        for (int xx = x; xx < x + bw; xx++) {
            if (xx < 0 || xx >= width) { continue; }
            int idx = (yy * width + xx) * 4;
            d[idx] = b;
            d[idx + 1] = g;
            d[idx + 2] = r;
            d[idx + 3] = 255;
        }
    }
    return d;
}
'@

Add-Type -Namespace QaMotion -Name Diff -MemberDefinition $script:diffDefinition

$inputUnionOffset = 4
if ([System.IntPtr]::Size -eq 8) { $inputUnionOffset = 8 }

$script:winDefinition = @'
[StructLayout(LayoutKind.Sequential)]
public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }
[StructLayout(LayoutKind.Sequential)]
public struct POINT { public int X; public int Y; }
[StructLayout(LayoutKind.Sequential)]
public struct MOUSEINPUT { public int dx; public int dy; public uint mouseData; public uint dwFlags; public uint time; public System.IntPtr dwExtraInfo; }
[StructLayout(LayoutKind.Sequential)]
public struct KEYBDINPUT { public ushort wVk; public ushort wScan; public uint dwFlags; public uint time; public System.IntPtr dwExtraInfo; }
// __UNION_OFFSET__ is replaced at Add-Type time with the pointer-width rule.
[StructLayout(LayoutKind.Explicit)]
public struct INPUT { [FieldOffset(0)] public uint type; [FieldOffset(__UNION_OFFSET__)] public MOUSEINPUT mi; [FieldOffset(__UNION_OFFSET__)] public KEYBDINPUT ki; }
public delegate bool EnumProc(System.IntPtr hWnd, System.IntPtr lParam);
[DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, System.IntPtr p);
[DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(System.IntPtr h, out uint pid);
[DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowTextW(System.IntPtr h, System.Text.StringBuilder s, int n);
[DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetClassNameW(System.IntPtr h, System.Text.StringBuilder s, int n);
[DllImport("user32.dll")] public static extern bool IsWindowVisible(System.IntPtr h);
[DllImport("user32.dll")] public static extern bool IsIconic(System.IntPtr h);
[DllImport("user32.dll")] public static extern bool GetWindowRect(System.IntPtr h, out RECT r);
[DllImport("user32.dll")] public static extern System.IntPtr WindowFromPoint(POINT p);
[DllImport("user32.dll")] public static extern System.IntPtr GetAncestor(System.IntPtr h, uint flags);
[DllImport("user32.dll", SetLastError = true)] public static extern bool SetCursorPos(int x, int y);
[DllImport("user32.dll")] public static extern bool GetCursorPos(out POINT p);
[DllImport("user32.dll", SetLastError = true)] public static extern uint SendInput(uint n, INPUT[] inputs, int cbSize);
[DllImport("user32.dll")] public static extern bool SetForegroundWindow(System.IntPtr h);
[DllImport("user32.dll")] public static extern System.IntPtr GetForegroundWindow();
[DllImport("kernel32.dll")] public static extern System.IntPtr GetConsoleWindow();
[DllImport("user32.dll")] public static extern bool ShowWindow(System.IntPtr hWnd, int nCmdShow);

public static System.IntPtr WindowFromPointXY(int x, int y) {
    POINT p = new POINT();
    p.X = x;
    p.Y = y;
    return WindowFromPoint(p);
}
'@

Add-Type -Namespace QaMotion -Name Win -MemberDefinition ($script:winDefinition -replace '__UNION_OFFSET__', [string]$inputUnionOffset)

$script:drawingAvailable = $false
try {
    Add-Type -AssemblyName System.Drawing -ErrorAction Stop
    $script:drawingAvailable = $true
} catch {
    $script:drawingAvailable = $false
}

# ---------------------------------------------------------------------------
# Receipt / refusal helpers
# ---------------------------------------------------------------------------

function ConvertTo-ReceiptValue {
    param([string]$Value)
    if ([string]::IsNullOrEmpty($Value)) { return '' }
    return ($Value -replace "[`t`r`n]", ' ')
}

function Format-Flag {
    param([bool]$Value)
    if ($Value) { return 'true' }
    return 'false'
}

function Write-Refusal {
    param([string]$Code, [string]$State)
    Write-Output ('REASON=' + $Code)
    if (-not [string]::IsNullOrWhiteSpace($State)) { Write-Output ('STATE=' + (ConvertTo-ReceiptValue $State)) }
    Write-Output 'RESULT=REFUSED'
    exit 2
}

function Write-FailedDrive {
    param([string]$Code, [string]$State)
    Write-Output ('REASON=' + $Code)
    if (-not [string]::IsNullOrWhiteSpace($State)) { Write-Output ('STATE=' + (ConvertTo-ReceiptValue $State)) }
    Write-Output 'RESULT=FAILED_DRIVE'
    exit 3
}

function Format-Number1 {
    param([double]$Value)
    return $Value.ToString('0.0', [System.Globalization.CultureInfo]::InvariantCulture)
}

# A fold REFUSES an unresolved input by name (G-552 / G-511): a null or blank field
# is never formatted into the receipt as a plausible zero.
function Assert-ResolvedValue {
    param([string]$Name, $Value)
    if ($null -eq $Value) { throw ('unresolved-field: ' + $Name) }
    if (($Value -is [string]) -and [string]::IsNullOrWhiteSpace($Value)) { throw ('unresolved-field: ' + $Name) }
    return $Value
}

function Add-ReceiptField {
    param([System.Collections.ArrayList]$Lines, [string]$Name, $Value)
    $resolved = Assert-ResolvedValue -Name $Name -Value $Value
    $text = ''
    if ($resolved -is [bool]) { $text = Format-Flag -Value $resolved }
    else { $text = [string]$resolved }
    [void]$Lines.Add($Name + '=' + (ConvertTo-ReceiptValue $text))
}

# ---------------------------------------------------------------------------
# Product-constant derivation (parsed from the served tree; never copied literals)
# ---------------------------------------------------------------------------

function Get-TeleportTimingFromText {
    param([string]$Text)
    $result = @{ Ok = $false; OutMs = 0; InMs = 0; Error = '' }
    if ([string]::IsNullOrWhiteSpace($Text)) { $result.Error = 'avatar-clips-text-unreadable'; return $result }
    $mo = [regex]::Match($Text, 'export\s+const\s+TELEPORT_OUT_MS\s*=\s*(\d+)\s*;')
    $mi = [regex]::Match($Text, 'export\s+const\s+TELEPORT_IN_MS\s*=\s*(\d+)\s*;')
    if ((-not $mo.Success) -or (-not $mi.Success)) { $result.Error = 'teleport-ms-constants-not-found'; return $result }
    $outMs = 0
    $inMs = 0
    if ((-not [int]::TryParse($mo.Groups[1].Value, [ref]$outMs)) -or (-not [int]::TryParse($mi.Groups[1].Value, [ref]$inMs))) {
        $result.Error = 'teleport-ms-not-integer'
        return $result
    }
    if (($outMs -le 0) -or ($inMs -le 0)) { $result.Error = 'teleport-ms-non-positive'; return $result }
    $result.Ok = $true
    $result.OutMs = $outMs
    $result.InMs = $inMs
    return $result
}

function Get-AvatarBoxesFromText {
    param([string]$Text)
    $result = @{ Ok = $false; AwayWidth = 0; AwayHeight = 0; HomeWidth = 0; HomeHeight = 0; Error = '' }
    if ([string]::IsNullOrWhiteSpace($Text)) { $result.Error = 'avatar-sizes-text-unreadable'; return $result }
    $seatIdx = $Text.IndexOf('AVATAR_SEAT')
    if ($seatIdx -lt 0) { $result.Error = 'avatar-seat-not-found'; return $result }
    $seatRegion = $Text.Substring($seatIdx)
    $mSq = [regex]::Match($Text, 'FREDO_AVATAR_ASPECT_SQUARE[\s\S]{0,120}?width:\s*(\d+),\s*height:\s*(\d+)')
    if (-not $mSq.Success) { $result.Error = 'square-aspect-not-found'; return $result }
    $sqW = 0
    $sqH = 0
    if ((-not [int]::TryParse($mSq.Groups[1].Value, [ref]$sqW)) -or (-not [int]::TryParse($mSq.Groups[2].Value, [ref]$sqH))) {
        $result.Error = 'square-aspect-not-integer'
        return $result
    }
    if (($sqW -le 0) -or ($sqH -le 0)) { $result.Error = 'square-aspect-non-positive'; return $result }
    $mHome = [regex]::Match($seatRegion, 'home:\s*\{[^}]*?width:\s*(\d+)')
    $mAway = [regex]::Match($seatRegion, 'overlay:\s*\{[^}]*?width:\s*(\d+)')
    if ((-not $mHome.Success) -or (-not $mAway.Success)) { $result.Error = 'avatar-seat-widths-not-found'; return $result }
    $homeW = 0
    $awayW = 0
    if ((-not [int]::TryParse($mHome.Groups[1].Value, [ref]$homeW)) -or (-not [int]::TryParse($mAway.Groups[1].Value, [ref]$awayW))) {
        $result.Error = 'avatar-seat-widths-not-integer'
        return $result
    }
    if (($homeW -le 0) -or ($awayW -le 0)) { $result.Error = 'avatar-seat-widths-non-positive'; return $result }
    $result.Ok = $true
    $result.HomeWidth = $homeW
    $result.HomeHeight = [int][Math]::Round(($homeW * $sqH) / [double]$sqW)
    $result.AwayWidth = $awayW
    $result.AwayHeight = [int][Math]::Round(($awayW * $sqH) / [double]$sqW)
    return $result
}

# Balanced `{ ... }` block starting at the given open-brace index ('' when the
# braces do not balance).
function Get-CssBraceBlock {
    param([string]$Text, [int]$OpenIndex)
    if (($OpenIndex -lt 0) -or ($OpenIndex -ge $Text.Length)) { return '' }
    $depth = 0
    for ($i = $OpenIndex; $i -lt $Text.Length; $i++) {
        $ch = $Text[$i]
        if ($ch -eq '{') { $depth++ }
        elseif ($ch -eq '}') {
            $depth--
            if ($depth -eq 0) { return $Text.Substring($OpenIndex, ($i - $OpenIndex + 1)) }
        }
    }
    return ''
}

# Parse the wrapper idle envelope from `fredoAvatarIdle.css`: largest translateY
# magnitude in the `fredo-idle-bob` keyframes + largest drop-shadow blur in the
# `fredo-idle-glow` keyframes. FAIL-CLOSED: a missing file text, missing keyframe
# or unparseable number is refused by name (never defaulted).
function Get-IdleEnvelopeFromText {
    param([string]$Text)
    $result = @{ Ok = $false; EnvelopePx = 0; BobPx = 0; GlowPx = 0; Error = '' }
    if ([string]::IsNullOrWhiteSpace($Text)) { $result.Error = 'idle-css-text-unreadable'; return $result }
    $mBob = [regex]::Match($Text, '@keyframes\s+fredo-idle-bob\b')
    $mGlow = [regex]::Match($Text, '@keyframes\s+fredo-idle-glow\b')
    if ((-not $mBob.Success) -or (-not $mGlow.Success)) { $result.Error = 'idle-envelope-not-found'; return $result }
    $bobOpen = $Text.IndexOf('{', $mBob.Index + $mBob.Length)
    $glowOpen = $Text.IndexOf('{', $mGlow.Index + $mGlow.Length)
    if (($bobOpen -lt 0) -or ($glowOpen -lt 0)) { $result.Error = 'idle-envelope-not-found'; return $result }
    $bobBlock = Get-CssBraceBlock -Text $Text -OpenIndex $bobOpen
    $glowBlock = Get-CssBraceBlock -Text $Text -OpenIndex $glowOpen
    if (([string]::IsNullOrEmpty($bobBlock)) -or ([string]::IsNullOrEmpty($glowBlock))) { $result.Error = 'idle-envelope-not-found'; return $result }
    $bobMatches = [regex]::Matches($bobBlock, 'translateY\(\s*(-?\d+(?:\.\d+)?)\s*(?:px)?\s*\)')
    $glowMatches = [regex]::Matches($glowBlock, 'drop-shadow\(\s*-?\d+(?:\.\d+)?\s*(?:px)?\s+-?\d+(?:\.\d+)?\s*(?:px)?\s+(-?\d+(?:\.\d+)?)\s*(?:px)?')
    if (($bobMatches.Count -eq 0) -or ($glowMatches.Count -eq 0)) { $result.Error = 'idle-envelope-not-found'; return $result }
    $bobPx = 0.0
    foreach ($m in $bobMatches) {
        $v = 0.0
        if (-not [double]::TryParse($m.Groups[1].Value, [System.Globalization.NumberStyles]::Float, [System.Globalization.CultureInfo]::InvariantCulture, [ref]$v)) {
            $result.Error = 'idle-envelope-unparseable'
            return $result
        }
        if ([Math]::Abs($v) -gt $bobPx) { $bobPx = [Math]::Abs($v) }
    }
    $glowPx = 0.0
    foreach ($m in $glowMatches) {
        $v = 0.0
        if (-not [double]::TryParse($m.Groups[1].Value, [System.Globalization.NumberStyles]::Float, [System.Globalization.CultureInfo]::InvariantCulture, [ref]$v)) {
            $result.Error = 'idle-envelope-unparseable'
            return $result
        }
        if ([Math]::Abs($v) -gt $glowPx) { $glowPx = [Math]::Abs($v) }
    }
    $bobInt = [int][Math]::Round($bobPx)
    $glowInt = [int][Math]::Round($glowPx)
    if (($bobInt -lt 0) -or ($glowInt -lt 0)) { $result.Error = 'idle-envelope-not-positive'; return $result }
    $result.Ok = $true
    $result.BobPx = $bobInt
    $result.GlowPx = $glowInt
    $result.EnvelopePx = $bobInt + $glowInt
    return $result
}

function Get-SettleGapFromText {
    param([string]$Text)
    $result = @{ Ok = $false; SettleGapMs = 0; Error = '' }
    if ([string]::IsNullOrWhiteSpace($Text)) { $result.Error = 'companion-entity-text-unreadable'; return $result }
    $matches = [regex]::Matches($Text, "ANIM_DURATION\['teleport-(?:out|in)'\]\s*\+\s*(\d+)")
    if ($matches.Count -eq 0) { $result.Error = 'settle-gap-not-found'; return $result }
    $value = -1
    foreach ($m in $matches) {
        $parsed = 0
        if (-not [int]::TryParse($m.Groups[1].Value, [ref]$parsed)) { $result.Error = 'settle-gap-not-integer'; return $result }
        if ($value -lt 0) { $value = $parsed }
        elseif ($value -ne $parsed) { $result.Error = 'settle-gap-inconsistent'; return $result }
    }
    if ($value -lt 0) { $result.Error = 'settle-gap-not-positive'; return $result }
    $result.Ok = $true
    $result.SettleGapMs = $value
    return $result
}

function Resolve-RepoRoot {
    param([string]$ExplicitPath)
    if (-not [string]::IsNullOrWhiteSpace($ExplicitPath)) { return [System.IO.Path]::GetFullPath($ExplicitPath) }
    $base = $PSScriptRoot
    if ([string]::IsNullOrWhiteSpace($base)) { $base = Split-Path -Parent $MyInvocation.MyCommand.Path }
    return [System.IO.Path]::GetFullPath((Join-Path $base '..\..\..\..'))
}

function Get-ProductMotionContract {
    param([string]$Root)
    $result = @{
        Ok = $false; Error = ''
        OutMs = 0; InMs = 0; SettleGapMs = 0
        AwayWidth = 0; AwayHeight = 0; HomeWidth = 0; HomeHeight = 0
        FloorAwayPx = 0; FloorHomePx = 0
        IdleEnvelopePx = 0
        RestAwayWidth = 0; RestAwayHeight = 0; RestHomeWidth = 0; RestHomeHeight = 0
        ClipsPath = ''; SizesPath = ''; CompanionEntityPath = ''; IdleCssPath = ''
    }
    $clipsPath = Join-Path $Root 'apps\ui\src\shared\components\fredo-avatar\avatarClips.ts'
    $sizesPath = Join-Path $Root 'apps\ui\src\shared\components\fredo-avatar\fredoAvatarSizes.ts'
    $entityPath = Join-Path $Root 'apps\ui\src\shared\components\companion\CompanionEntity.tsx'
    $idleCssPath = Join-Path $Root 'apps\ui\src\shared\components\fredo-avatar\fredoAvatarIdle.css'
    $result.ClipsPath = $clipsPath
    $result.SizesPath = $sizesPath
    $result.CompanionEntityPath = $entityPath
    $result.IdleCssPath = $idleCssPath
    foreach ($p in @($clipsPath, $sizesPath, $entityPath, $idleCssPath)) {
        if (-not (Test-Path -LiteralPath $p -PathType Leaf)) { $result.Error = ('product-constants-source-missing: ' + $p); return $result }
    }
    $clipsText = [System.IO.File]::ReadAllText($clipsPath)
    $sizesText = [System.IO.File]::ReadAllText($sizesPath)
    $entityText = [System.IO.File]::ReadAllText($entityPath)
    $idleCssText = [System.IO.File]::ReadAllText($idleCssPath)
    $timing = Get-TeleportTimingFromText -Text $clipsText
    if (-not $timing.Ok) { $result.Error = $timing.Error; return $result }
    $boxes = Get-AvatarBoxesFromText -Text $sizesText
    if (-not $boxes.Ok) { $result.Error = $boxes.Error; return $result }
    $settle = Get-SettleGapFromText -Text $entityText
    if (-not $settle.Ok) { $result.Error = $settle.Error; return $result }
    $envelope = Get-IdleEnvelopeFromText -Text $idleCssText
    if (-not $envelope.Ok) { $result.Error = $envelope.Error; return $result }
    $result.OutMs = $timing.OutMs
    $result.InMs = $timing.InMs
    $result.SettleGapMs = $settle.SettleGapMs
    $result.AwayWidth = $boxes.AwayWidth
    $result.AwayHeight = $boxes.AwayHeight
    $result.HomeWidth = $boxes.HomeWidth
    $result.HomeHeight = $boxes.HomeHeight
    $result.IdleEnvelopePx = [int]$envelope.EnvelopePx
    # Floor DERIVED: ceil(1% of the measured box area), integer-safe division by 100.
    $result.FloorAwayPx = [int][Math]::Ceiling(([double]($result.AwayWidth * $result.AwayHeight)) / 100.0)
    $result.FloorHomePx = [int][Math]::Ceiling(([double]($result.HomeWidth * $result.HomeHeight)) / 100.0)
    # Rest-control footprint window DERIVED from the declared box + 2x envelope.
    $result.RestAwayWidth = [int]$result.AwayWidth + (2 * [int]$result.IdleEnvelopePx)
    $result.RestAwayHeight = [int]$result.AwayHeight + (2 * [int]$result.IdleEnvelopePx)
    $result.RestHomeWidth = [int]$result.HomeWidth + (2 * [int]$result.IdleEnvelopePx)
    $result.RestHomeHeight = [int]$result.HomeHeight + (2 * [int]$result.IdleEnvelopePx)
    $result.Ok = $true
    return $result
}

function Get-MotionPlan {
    param([hashtable]$Contract)
    $plan = @{
        OutMs = [int]$Contract.OutMs
        InMs = [int]$Contract.InMs
        SettleGapMs = [int]$Contract.SettleGapMs
        FrameIntervalMs = 100
        PairGapMs = 100
        PixelThreshold = 8
        PreRollMs = 200
        CycleMarginMs = 500
        MidBandStartMs = 500
        MidBandEndMs = 700
        TimerToleranceMs = 150
        ComposerEscapeDelayMs = 100
        EscapeSettleMs = 80
    }
    $plan.CycleCoverMs = $plan.OutMs + $plan.SettleGapMs + $plan.InMs + $plan.SettleGapMs + $plan.CycleMarginMs
    $plan.OutLegStartMs = 0
    $plan.OutLegEndMs = $plan.OutMs
    $plan.InLegStartMs = $plan.OutMs + $plan.SettleGapMs
    $plan.InLegEndMs = $plan.InLegStartMs + $plan.InMs
    # The product cycle ends at the in leg end PLUS the trailing settle gap
    # (1700 ms for the shipped 800 ms teleport). The settled control band starts
    # here, never at the bare InLegEndMs.
    $plan.CycleEndMs = $plan.InLegEndMs + $plan.SettleGapMs
    $plan.SettledFromMs = $plan.CycleEndMs
    # One post-settle Escape closes the auto-opened composer after the cycle end.
    $plan.EscapeAfterMs = $plan.CycleEndMs + $plan.ComposerEscapeDelayMs
    $plan.MinOutSpanMs = $plan.OutMs - $plan.TimerToleranceMs
    $plan.MinInSpanMs = $plan.InMs - $plan.TimerToleranceMs
    return $plan
}

# ---------------------------------------------------------------------------
# PNG helpers (System.Drawing; the file's own decode/encode path is self-tested)
# ---------------------------------------------------------------------------

function ConvertFrom-PngBytes {
    param([byte[]]$Bytes)
    if (-not $script:drawingAvailable) { return @{ Ok = $false; Width = 0; Height = 0; Data = $null; Error = 'system-drawing-unavailable' } }
    if (($null -eq $Bytes) -or ($Bytes.Length -eq 0)) { return @{ Ok = $false; Width = 0; Height = 0; Data = $null; Error = 'empty-bytes' } }
    $ms = New-Object System.IO.MemoryStream
    $bmp = $null
    try {
        $ms.Write($Bytes, 0, $Bytes.Length)
        $ms.Position = 0
        $bmp = New-Object System.Drawing.Bitmap($ms)
        $w = [int]$bmp.Width
        $h = [int]$bmp.Height
        if (($w -le 0) -or ($h -le 0)) { return @{ Ok = $false; Width = 0; Height = 0; Data = $null; Error = 'png-zero-dimensions' } }
        $rect = New-Object System.Drawing.Rectangle(0, 0, $w, $h)
        $lock = $bmp.LockBits($rect, [System.Drawing.Imaging.ImageLockMode]::ReadOnly, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
        try {
            $stride = [int]$lock.Stride
            $absStride = [Math]::Abs($stride)
            $raw = New-Object byte[] ($absStride * $h)
            [System.Runtime.InteropServices.Marshal]::Copy($lock.Scan0, $raw, 0, $raw.Length)
            $packed = [QaMotion.Diff]::Pack($raw, $w, $h, $stride)
        } finally {
            $bmp.UnlockBits($lock)
        }
        return @{ Ok = $true; Width = $w; Height = $h; Data = $packed; Error = '' }
    } catch {
        return @{ Ok = $false; Width = 0; Height = 0; Data = $null; Error = ('png-decode-failed: ' + $_.Exception.Message) }
    } finally {
        if ($null -ne $bmp) { try { $bmp.Dispose() } catch { } }
        try { $ms.Dispose() } catch { }
    }
}

function ConvertTo-PngBytes {
    param([byte[]]$Data, [int]$Width, [int]$Height)
    if (-not $script:drawingAvailable) { return @{ Ok = $false; Bytes = $null; Error = 'system-drawing-unavailable' } }
    if (($null -eq $Data) -or ($Data.Length -ne ($Width * $Height * 4))) { return @{ Ok = $false; Bytes = $null; Error = 'frame-data-size-mismatch' } }
    $bmp = $null
    try {
        $bmp = New-Object System.Drawing.Bitmap($Width, $Height, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
        $rect = New-Object System.Drawing.Rectangle(0, 0, $Width, $Height)
        $lock = $bmp.LockBits($rect, [System.Drawing.Imaging.ImageLockMode]::WriteOnly, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
        try {
            $stride = [int]$lock.Stride
            $absStride = [Math]::Abs($stride)
            $rowBytes = $Width * 4
            $raw = New-Object byte[] ($absStride * $Height)
            for ($y = 0; $y -lt $Height; $y++) {
                [System.Buffer]::BlockCopy($Data, $y * $rowBytes, $raw, $y * $absStride, $rowBytes)
            }
            [System.Runtime.InteropServices.Marshal]::Copy($raw, 0, $lock.Scan0, $raw.Length)
        } finally {
            $bmp.UnlockBits($lock)
        }
        $ms = New-Object System.IO.MemoryStream
        try {
            $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
            $bytes = $ms.ToArray()
            return @{ Ok = $true; Bytes = $bytes; Error = '' }
        } finally {
            try { $ms.Dispose() } catch { }
        }
    } catch {
        return @{ Ok = $false; Bytes = $null; Error = ('png-encode-failed: ' + $_.Exception.Message) }
    } finally {
        if ($null -ne $bmp) { try { $bmp.Dispose() } catch { } }
    }
}

# ---------------------------------------------------------------------------
# The evaluator (pure: frames + plan + floor in; reasons + pairs + stats out)
# ---------------------------------------------------------------------------

function Invoke-MotionEvaluate {
    param(
        [hashtable]$Plan,
        [int]$FloorPx,
        [object[]]$Frames,
        # Measured post-settle composer-close instant (ms relative to the gesture).
        # < 0 means no composer-closed state was declared (synthetic controls): the
        # settled band then requires only both endpoints at/after CycleEndMs.
        [double]$BoxCloseAtMs = -1.0,
        # Declared avatar footprint window (box + 2*IDLE_ENVELOPE_PX) used by the
        # rest-control rule (pre/settled bands only). 0 = not declared -> no pair
        # with changed pixels is confined (fail-closed).
        [int]$RestFootprintW = 0,
        [int]$RestFootprintH = 0
    )
    $reasons = New-Object System.Collections.ArrayList
    $pairs = New-Object System.Collections.ArrayList
    $frameArr = @($Frames)
    if ($frameArr.Count -lt 4) { [void]$reasons.Add('frames-insufficient') }

    $cycleEnd = [double]$Plan.CycleEndMs
    $boxOpen = $cycleEnd
    $boxClose = $BoxCloseAtMs
    $composerClosedDeclared = ($boxClose -ge 0.0)
    $dimChanged = $false
    for ($i = 0; $i -lt ($frameArr.Count - 1); $i++) {
        $a = $frameArr[$i]
        $b = $frameArr[$i + 1]
        $fromT = [double]$a.T
        $toT = [double]$b.T
        $gap = $toT - $fromT
        $mid = ($fromT + $toT) / 2.0
        $spanBoxOpen = (($fromT -lt $boxOpen) -and ($toT -ge $boxOpen))
        $spanBoxClose = $false
        if ($composerClosedDeclared) { $spanBoxClose = (($fromT -lt $boxClose) -and ($toT -ge $boxClose)) }
        $band = 'other'
        if ($toT -lt [double]$Plan.OutLegStartMs) {
            # `pre` ONLY when BOTH endpoints are wholly before the gesture: a pair
            # straddling the gesture (ToT >= OutLegStartMs) is never the pre control.
            $band = 'pre'
        }
        elseif ($spanBoxOpen -or $spanBoxClose) {
            # A pair spanning the box-open (CycleEndMs) or box-close state change
            # straddles a known transition and is never settled/pre.
            $band = 'other'
        }
        elseif (($mid -ge ([double]$Plan.OutLegStartMs + $Plan.MidBandStartMs)) -and ($mid -le ([double]$Plan.OutLegStartMs + $Plan.MidBandEndMs))) { $band = 'out-mid' }
        elseif (($mid -ge ([double]$Plan.InLegStartMs + $Plan.MidBandStartMs)) -and ($mid -le ([double]$Plan.InLegStartMs + $Plan.MidBandEndMs))) { $band = 'in-mid' }
        elseif (($fromT -ge $cycleEnd) -and ((-not $composerClosedDeclared) -or ($fromT -ge $boxClose))) {
            # `settled` ONLY when BOTH endpoints are at/after CycleEndMs AND the
            # pair is wholly in the declared composer-closed state (both endpoints
            # at/after the recorded BOX_CLOSE_AT_MS when one was declared).
            $band = 'settled'
        }
        $diffPx = -1
        $bboxW = 0
        $bboxH = 0
        $confined = $false
        if (([int]$a.Width -ne [int]$b.Width) -or ([int]$a.Height -ne [int]$b.Height)) {
            $dimChanged = $true
        } else {
            $extent = [QaMotion.Diff]::DiffBBox([byte[]]$a.Data, [byte[]]$b.Data, [int]$a.Width, [int]$a.Height, [int]$Plan.PixelThreshold)
            $diffPx = [int]$extent[0]
            $bboxW = [int]$extent[3]
            $bboxH = [int]$extent[4]
            # Confined = the changed-pixel bounding box fits inside ONE declared
            # avatar footprint window (diff < floor is always OK independently).
            $confined = ($bboxW -le $RestFootprintW) -and ($bboxH -le $RestFootprintH)
        }
        [void]$pairs.Add(@{
            Index = $pairs.Count + 1
            FromIndex = [int]$a.Index
            ToIndex = [int]$b.Index
            FromT = $fromT
            ToT = $toT
            MidpointMs = $mid
            GapMs = $gap
            Band = $band
            DiffPx = $diffPx
            BBoxW = $bboxW
            BBoxH = $bboxH
            Confined = $confined
        })
    }
    if ($dimChanged) { [void]$reasons.Add('frame-dimensions-changed') }

    $pre = @($pairs | Where-Object { $_.Band -eq 'pre' })
    $outMid = @($pairs | Where-Object { $_.Band -eq 'out-mid' })
    $inMid = @($pairs | Where-Object { $_.Band -eq 'in-mid' })
    $settled = @($pairs | Where-Object { $_.Band -eq 'settled' })

    $preControl = 'missing'
    $preMax = 0
    $preMaxBBoxW = 0
    $preMaxBBoxH = 0
    if ($pre.Count -eq 0) {
        [void]$reasons.Add('pre-gesture-control-missing')
    } else {
        $preMax = [int]$pre[0].DiffPx
        $violated = $false
        foreach ($p in $pre) {
            if ([int]$p.DiffPx -gt $preMax) { $preMax = [int]$p.DiffPx }
            if ([int]$p.BBoxW -gt $preMaxBBoxW) { $preMaxBBoxW = [int]$p.BBoxW }
            if ([int]$p.BBoxH -gt $preMaxBBoxH) { $preMaxBBoxH = [int]$p.BBoxH }
            # Rest-control rule: OK iff diff < floor OR confined to the declared
            # avatar footprint window (bbox within the window).
            if (([int]$p.DiffPx -ge $FloorPx) -and (-not [bool]$p.Confined)) { $violated = $true }
        }
        if ($violated) { $preControl = 'violated'; [void]$reasons.Add('pre-gesture-control-violated') } else { $preControl = 'ok' }
    }

    $outMidMin = 0
    if ($outMid.Count -eq 0) {
        [void]$reasons.Add('out-mid-band-uncovered')
    } else {
        $outMidMin = [int]$outMid[0].DiffPx
        $below = $false
        foreach ($p in $outMid) {
            if ([int]$p.DiffPx -lt $outMidMin) { $outMidMin = [int]$p.DiffPx }
            if ([int]$p.DiffPx -lt $FloorPx) { $below = $true }
        }
        if ($below) { [void]$reasons.Add('out-mid-band-below-floor') }
    }

    $inMidMin = 0
    if ($inMid.Count -eq 0) {
        [void]$reasons.Add('in-mid-band-uncovered')
    } else {
        $inMidMin = [int]$inMid[0].DiffPx
        $below = $false
        foreach ($p in $inMid) {
            if ([int]$p.DiffPx -lt $inMidMin) { $inMidMin = [int]$p.DiffPx }
            if ([int]$p.DiffPx -lt $FloorPx) { $below = $true }
        }
        if ($below) { [void]$reasons.Add('in-mid-band-below-floor') }
    }

    $settledControl = 'missing'
    $settledMax = 0
    $settledMaxBBoxW = 0
    $settledMaxBBoxH = 0
    if ($settled.Count -eq 0) {
        [void]$reasons.Add('settled-control-missing')
    } else {
        $settledMax = [int]$settled[0].DiffPx
        $violated = $false
        foreach ($p in $settled) {
            if ([int]$p.DiffPx -gt $settledMax) { $settledMax = [int]$p.DiffPx }
            if ([int]$p.BBoxW -gt $settledMaxBBoxW) { $settledMaxBBoxW = [int]$p.BBoxW }
            if ([int]$p.BBoxH -gt $settledMaxBBoxH) { $settledMaxBBoxH = [int]$p.BBoxH }
            # Rest-control rule: OK iff diff < floor OR confined to the declared
            # avatar footprint window (bbox within the window).
            if (([int]$p.DiffPx -ge $FloorPx) -and (-not [bool]$p.Confined)) { $violated = $true }
        }
        if ($violated) { $settledControl = 'violated'; [void]$reasons.Add('settled-control-violated') } else { $settledControl = 'ok' }
    }

    # Achieved cadence (consecutive frame timestamp gaps).
    $gaps = New-Object System.Collections.ArrayList
    for ($i = 0; $i -lt ($frameArr.Count - 1); $i++) {
        [void]$gaps.Add([double]$frameArr[$i + 1].T - [double]$frameArr[$i].T)
    }
    $cadence = @{ Samples = $gaps.Count; MinMs = 0.0; MaxMs = 0.0; MeanMs = 0.0; MedianMs = 0.0 }
    if ($gaps.Count -gt 0) {
        $minG = [double]$gaps[0]
        $maxG = [double]$gaps[0]
        $sumG = 0.0
        foreach ($g in $gaps) {
            if ([double]$g -lt $minG) { $minG = [double]$g }
            if ([double]$g -gt $maxG) { $maxG = [double]$g }
            $sumG += [double]$g
        }
        $cadence.MinMs = $minG
        $cadence.MaxMs = $maxG
        $cadence.MeanMs = $sumG / [double]$gaps.Count
        $sorted = @($gaps | Sort-Object)
        $midIdx = [int][Math]::Floor($sorted.Count / 2)
        if (($sorted.Count % 2) -eq 0) { $cadence.MedianMs = ([double]$sorted[$midIdx - 1] + [double]$sorted[$midIdx]) / 2.0 }
        else { $cadence.MedianMs = [double]$sorted[$midIdx] }
    }

    return @{
        Ok = ($reasons.Count -eq 0)
        Reasons = $reasons.ToArray()
        Pairs = $pairs.ToArray()
        Cadence = $cadence
        PreCount = $pre.Count
        PreMaxDiffPx = $preMax
        PreMaxBBoxW = $preMaxBBoxW
        PreMaxBBoxH = $preMaxBBoxH
        PreControl = $preControl
        OutMidCount = $outMid.Count
        OutMidMinDiffPx = $outMidMin
        InMidCount = $inMid.Count
        InMidMinDiffPx = $inMidMin
        SettledCount = $settled.Count
        SettledMaxDiffPx = $settledMax
        SettledMaxBBoxW = $settledMaxBBoxW
        SettledMaxBBoxH = $settledMaxBBoxH
        SettledControl = $settledControl
        RestFootprintW = $RestFootprintW
        RestFootprintH = $RestFootprintH
        DimsChanged = $dimChanged
    }
}

# ---------------------------------------------------------------------------
# Receipt formatter (refuses an unresolved field by name; the same fold is
# self-tested on a resolved run and on a nulled run)
# ---------------------------------------------------------------------------

function Format-MotionReceiptLines {
    param([hashtable]$Run)
    $lines = New-Object System.Collections.ArrayList
    $c = $Run.Contract
    $p = $Run.Plan
    $e = $Run.Evaluation
    $cad = $e.Cadence

    Add-ReceiptField -Lines $lines -Name 'ACTION' -Value $Run.Action
    Add-ReceiptField -Lines $lines -Name 'WINDOW_LABEL' -Value $Run.WindowLabel
    Add-ReceiptField -Lines $lines -Name 'WINDOW_SELECTOR' -Value $Run.WindowSelector
    Add-ReceiptField -Lines $lines -Name 'TARGET_PID' -Value $Run.TargetPid
    Add-ReceiptField -Lines $lines -Name 'TARGET_TITLE' -Value $Run.TargetTitle
    Add-ReceiptField -Lines $lines -Name 'TARGET_CLASS' -Value $Run.TargetClass
    Add-ReceiptField -Lines $lines -Name 'TARGET_RECT' -Value $Run.TargetRect
    Add-ReceiptField -Lines $lines -Name 'GESTURE_POINT' -Value $Run.GesturePoint
    Add-ReceiptField -Lines $lines -Name 'GESTURE_SENT' -Value $Run.GestureSent
    Add-ReceiptField -Lines $lines -Name 'GESTURE_SENT_EVENTS' -Value $Run.GestureSentEvents
    Add-ReceiptField -Lines $lines -Name 'FOREGROUND_IS_TARGET' -Value $Run.ForegroundIsTarget
    Add-ReceiptField -Lines $lines -Name 'CURSOR_RESTORED' -Value $Run.CursorRestored
    Add-ReceiptField -Lines $lines -Name 'CONSOLE_HIDDEN' -Value $Run.ConsoleHidden
    Add-ReceiptField -Lines $lines -Name 'PRODUCT_CONSTANTS_SOURCE' -Value $Run.ConstantsSource
    Add-ReceiptField -Lines $lines -Name 'TELEPORT_OUT_MS' -Value $c.OutMs
    Add-ReceiptField -Lines $lines -Name 'TELEPORT_IN_MS' -Value $c.InMs
    Add-ReceiptField -Lines $lines -Name 'SETTLE_GAP_MS' -Value $c.SettleGapMs
    Add-ReceiptField -Lines $lines -Name 'AVATAR_AWAY_BOX' -Value (([string]$c.AwayWidth) + 'x' + ([string]$c.AwayHeight))
    Add-ReceiptField -Lines $lines -Name 'AVATAR_HOME_BOX' -Value (([string]$c.HomeWidth) + 'x' + ([string]$c.HomeHeight))
    Add-ReceiptField -Lines $lines -Name 'BOX' -Value $Run.Box
    Add-ReceiptField -Lines $lines -Name 'BOX_W' -Value $Run.BoxW
    Add-ReceiptField -Lines $lines -Name 'BOX_H' -Value $Run.BoxH
    Add-ReceiptField -Lines $lines -Name 'FLOOR_PX' -Value $Run.FloorPx
    Add-ReceiptField -Lines $lines -Name 'FLOOR_RULE' -Value 'ceil(1% of the measured box area)'
    Add-ReceiptField -Lines $lines -Name 'IDLE_ENVELOPE_PX' -Value $c.IdleEnvelopePx
    Add-ReceiptField -Lines $lines -Name 'REST_FOOTPRINT_PX' -Value (([string]$Run.RestFootprintW) + 'x' + ([string]$Run.RestFootprintH))
    Add-ReceiptField -Lines $lines -Name 'REST_CONTROL_RULE' -Value 'confined-to-declared-avatar-footprint'
    Add-ReceiptField -Lines $lines -Name 'FRAME_INTERVAL_MS' -Value $p.FrameIntervalMs
    Add-ReceiptField -Lines $lines -Name 'PAIR_GAP_MS' -Value $p.PairGapMs
    Add-ReceiptField -Lines $lines -Name 'PIXEL_THRESHOLD_T' -Value $p.PixelThreshold
    Add-ReceiptField -Lines $lines -Name 'PRE_ROLL_MS' -Value $p.PreRollMs
    Add-ReceiptField -Lines $lines -Name 'CYCLE_COVER_MS' -Value $p.CycleCoverMs
    Add-ReceiptField -Lines $lines -Name 'CYCLE_END_MS' -Value $p.CycleEndMs
    Add-ReceiptField -Lines $lines -Name 'SETTLED_FROM_MS' -Value $p.SettledFromMs
    Add-ReceiptField -Lines $lines -Name 'ESCAPE_AFTER_MS' -Value $p.EscapeAfterMs
    Add-ReceiptField -Lines $lines -Name 'ESCAPE_SETTLE_MS' -Value $p.EscapeSettleMs
    Add-ReceiptField -Lines $lines -Name 'OUT_LEG_WINDOW_MS' -Value (([string]$p.OutLegStartMs) + '..' + ([string]$p.OutLegEndMs))
    Add-ReceiptField -Lines $lines -Name 'IN_LEG_WINDOW_MS' -Value (([string]$p.InLegStartMs) + '..' + ([string]$p.InLegEndMs))
    Add-ReceiptField -Lines $lines -Name 'MID_BAND_OFFSET_MS' -Value (([string]$p.MidBandStartMs) + '..' + ([string]$p.MidBandEndMs))
    Add-ReceiptField -Lines $lines -Name 'TIMER_TOLERANCE_MS' -Value $p.TimerToleranceMs
    Add-ReceiptField -Lines $lines -Name 'CAPTURE_STATE' -Value $Run.CaptureState
    Add-ReceiptField -Lines $lines -Name 'ESCAPE_SENT' -Value $Run.EscapeSent
    Add-ReceiptField -Lines $lines -Name 'ESCAPE_SENT_EVENTS' -Value $Run.EscapeSentEvents
    Add-ReceiptField -Lines $lines -Name 'ESCAPE_FOREGROUND_IS_TARGET' -Value $Run.EscapeForegroundIsTarget
    Add-ReceiptField -Lines $lines -Name 'BOX_OPEN_AT_MS' -Value $Run.BoxOpenAtMs
    Add-ReceiptField -Lines $lines -Name 'BOX_CLOSE_AT_MS' -Value $Run.BoxCloseAtMs
    Add-ReceiptField -Lines $lines -Name 'WS_URL' -Value $Run.WsUrl
    Add-ReceiptField -Lines $lines -Name 'OUT_DIR' -Value $Run.OutDir
    Add-ReceiptField -Lines $lines -Name 'RECEIPT_PATH' -Value $Run.ReceiptPath
    Add-ReceiptField -Lines $lines -Name 'FRAME_COUNT' -Value @($Run.Frames).Count

    $frameArr = @($Run.Frames)
    for ($i = 0; $i -lt $frameArr.Count; $i++) {
        $fr = $frameArr[$i]
        $idx = [string]([int]$fr.Index).ToString('00')
        $tText = Format-Number1 -Value ([double]$fr.T)
        $reqText = Format-Number1 -Value ([double]$fr.RequestMs)
        $recText = Format-Number1 -Value ([double]$fr.ReceivedMs)
        $path = Assert-ResolvedValue -Name ('FRAME_' + $idx + '_PATH') -Value $fr.Path
        $bytesValue = $fr.Bytes
        if ($bytesValue -is [byte[]]) { $bytesValue = [int]$bytesValue.Length }
        $bytes = Assert-ResolvedValue -Name ('FRAME_' + $idx + '_BYTES') -Value $bytesValue
        $w = Assert-ResolvedValue -Name ('FRAME_' + $idx + '_WIDTH') -Value $fr.Width
        $h = Assert-ResolvedValue -Name ('FRAME_' + $idx + '_HEIGHT') -Value $fr.Height
        [void]$lines.Add('FRAME idx=' + $idx + ' path=' + $path + ' t_ms=' + $tText + ' request_ms=' + $reqText + ' received_ms=' + $recText + ' bytes=' + ([string]$bytes) + ' width=' + ([string]$w) + ' height=' + ([string]$h))
    }

    $pairArr = @($e.Pairs)
    for ($i = 0; $i -lt $pairArr.Count; $i++) {
        $pr = $pairArr[$i]
        $idx = [string]([int]$pr.Index).ToString('00')
        $from = [string]([int]$pr.FromIndex).ToString('00')
        $to = [string]([int]$pr.ToIndex).ToString('00')
        $confinedText = 'no'
        if ([bool]$pr.Confined) { $confinedText = 'yes' }
        [void]$lines.Add('PAIR idx=' + $idx + ' from=' + $from + ' to=' + $to + ' from_t_ms=' + (Format-Number1 -Value ([double]$pr.FromT)) + ' to_t_ms=' + (Format-Number1 -Value ([double]$pr.ToT)) + ' midpoint_ms=' + (Format-Number1 -Value ([double]$pr.MidpointMs)) + ' gap_ms=' + (Format-Number1 -Value ([double]$pr.GapMs)) + ' band=' + ([string]$pr.Band) + ' diff_px=' + ([string]([int]$pr.DiffPx)) + ' bbox_w=' + ([string]([int]$pr.BBoxW)) + ' bbox_h=' + ([string]([int]$pr.BBoxH)) + ' confined=' + $confinedText)
    }

    Add-ReceiptField -Lines $lines -Name 'ACHIEVED_CADENCE_MS' -Value ('min=' + (Format-Number1 -Value ([double]$cad.MinMs)) + ' median=' + (Format-Number1 -Value ([double]$cad.MedianMs)) + ' max=' + (Format-Number1 -Value ([double]$cad.MaxMs)) + ' mean=' + (Format-Number1 -Value ([double]$cad.MeanMs)) + ' samples=' + ([string]([int]$cad.Samples)))
    Add-ReceiptField -Lines $lines -Name 'PRE_PAIR_COUNT' -Value ([int]$e.PreCount)
    Add-ReceiptField -Lines $lines -Name 'PRE_MAX_DIFF_PX' -Value ([int]$e.PreMaxDiffPx)
    Add-ReceiptField -Lines $lines -Name 'PRE_MAX_BBOX_PX' -Value (([string]([int]$e.PreMaxBBoxW)) + 'x' + ([string]([int]$e.PreMaxBBoxH)))
    Add-ReceiptField -Lines $lines -Name 'CONTROL_PRE' -Value $e.PreControl
    Add-ReceiptField -Lines $lines -Name 'OUT_MID_PAIR_COUNT' -Value ([int]$e.OutMidCount)
    Add-ReceiptField -Lines $lines -Name 'OUT_MID_MIN_DIFF_PX' -Value ([int]$e.OutMidMinDiffPx)
    Add-ReceiptField -Lines $lines -Name 'IN_MID_PAIR_COUNT' -Value ([int]$e.InMidCount)
    Add-ReceiptField -Lines $lines -Name 'IN_MID_MIN_DIFF_PX' -Value ([int]$e.InMidMinDiffPx)
    Add-ReceiptField -Lines $lines -Name 'SETTLED_PAIR_COUNT' -Value ([int]$e.SettledCount)
    Add-ReceiptField -Lines $lines -Name 'SETTLED_MAX_DIFF_PX' -Value ([int]$e.SettledMaxDiffPx)
    Add-ReceiptField -Lines $lines -Name 'SETTLED_MAX_BBOX_PX' -Value (([string]([int]$e.SettledMaxBBoxW)) + 'x' + ([string]([int]$e.SettledMaxBBoxH)))
    Add-ReceiptField -Lines $lines -Name 'CONTROL_SETTLED' -Value $e.SettledControl
    foreach ($reason in @($e.Reasons)) {
        [void]$lines.Add('REASON=' + ([string]$reason))
    }
    Add-ReceiptField -Lines $lines -Name 'VERDICT' -Value $Run.Verdict
    Add-ReceiptField -Lines $lines -Name 'RESULT' -Value $Run.Result
    return $lines.ToArray()
}

# ---------------------------------------------------------------------------
# Bridge (raw WebSocket command; ONE fixed command, typed args - the
# overlay-evidence pattern)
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
                return @{ Ok = [bool]$msg.success; Data = $msg.data; Error = $msg.error }
            }
        }
        return @{ Ok = $false; Error = 'response-timeout' }
    } finally {
        try { $ws.Dispose() } catch { }
        try { $cts.Dispose() } catch { }
    }
}

function Decode-DataUrl {
    param([string]$DataUrl)
    if ([string]::IsNullOrWhiteSpace($DataUrl)) { return $null }
    if ($DataUrl -notmatch '^data:image/(png|jpeg);base64,(.+)$') { return $null }
    try { return , [Convert]::FromBase64String($Matches[2]) } catch { return $null }
}

function Get-NativeFrame {
    param([string]$WsUrl, [string]$Label, [int]$CommandTimeoutMs)
    $cmdArgs = @{ format = 'png'; quality = 100; windowLabel = $Label }
    $res = Invoke-BridgeCommand -WsUrl $WsUrl -CommandName 'capture_native_screenshot' -CommandArgs $cmdArgs -Timeout $CommandTimeoutMs
    if (-not $res.Ok) { return @{ Ok = $false; Error = [string]$res.Error; Bytes = $null; Decoded = $null } }
    $bytes = Decode-DataUrl ([string]$res.Data)
    if ($null -eq $bytes -or $bytes.Length -eq 0) { return @{ Ok = $false; Error = 'invalid-data-url'; Bytes = $null; Decoded = $null } }
    $decoded = ConvertFrom-PngBytes -Bytes $bytes
    if (-not $decoded.Ok) { return @{ Ok = $false; Error = $decoded.Error; Bytes = $bytes; Decoded = $null } }
    return @{ Ok = $true; Error = ''; Bytes = $bytes; Decoded = $decoded }
}

# ---------------------------------------------------------------------------
# Target-window resolution + one native Ctrl+right-click gesture
# ---------------------------------------------------------------------------

$script:winTargetPid = 0
$script:winCandidates = $null

function Resolve-TargetWindow {
    param([string]$ProcessNameValue, [int]$ProcessIdValue, [string]$TitleMatchValue, [string]$ClassMatchValue)
    $result = @{
        Ok = $false; Error = ''; State = ''
        Handle = [System.IntPtr]::Zero; Pid = 0; Title = ''; Class = ''
        Left = 0; Top = 0; Width = 0; Height = 0; Minimized = $false
        Candidates = @()
    }
    $targetPid = 0
    if ($ProcessIdValue -gt 0) { $targetPid = $ProcessIdValue }
    else {
        $procs = @(Get-Process -Name $ProcessNameValue -ErrorAction SilentlyContinue)
        if ($procs.Count -eq 0) { $result.Error = 'process-absent'; $result.State = ('no process named ' + $ProcessNameValue + ' is running'); return $result }
        if ($procs.Count -gt 1) { $result.Error = 'process-ambiguous'; $result.State = 'more than one process carries that name; pass -ProcessId to name the subject'; return $result }
        $targetPid = $procs[0].Id
    }
    $script:winTargetPid = [int]$targetPid
    $script:winCandidates = New-Object System.Collections.ArrayList
    $callback = [QaMotion.Win+EnumProc] {
        param([System.IntPtr]$handle, [System.IntPtr]$lparam)
        $ownerPid = [uint32]0
        [void][QaMotion.Win]::GetWindowThreadProcessId($handle, [ref]$ownerPid)
        if ([int]$ownerPid -ne [int]$script:winTargetPid) { return $true }
        if (-not [QaMotion.Win]::IsWindowVisible($handle)) { return $true }
        $text = New-Object System.Text.StringBuilder 512
        [void][QaMotion.Win]::GetWindowTextW($handle, $text, $text.Capacity)
        $title = $text.ToString()
        if ([string]::IsNullOrWhiteSpace($title)) { return $true }
        $cls = New-Object System.Text.StringBuilder 256
        [void][QaMotion.Win]::GetClassNameW($handle, $cls, $cls.Capacity)
        $r = New-Object QaMotion.Win+RECT
        [void][QaMotion.Win]::GetWindowRect($handle, [ref]$r)
        [void]$script:winCandidates.Add([pscustomobject]@{
            Handle = $handle
            Pid = [int]$ownerPid
            Title = $title
            Class = $cls.ToString()
            Left = [int]$r.Left
            Top = [int]$r.Top
            Width = [int]($r.Right - $r.Left)
            Height = [int]($r.Bottom - $r.Top)
            Minimized = [bool][QaMotion.Win]::IsIconic($handle)
        })
        return $true
    }
    [void][QaMotion.Win]::EnumWindows($callback, [System.IntPtr]::Zero)
    $all = @($script:winCandidates.ToArray())
    $result.Candidates = $all
    $matched = @($all | Where-Object {
        $okT = [string]::IsNullOrWhiteSpace($TitleMatchValue) -or ($_.Title.IndexOf($TitleMatchValue, [System.StringComparison]::OrdinalIgnoreCase) -ge 0)
        $okC = [string]::IsNullOrWhiteSpace($ClassMatchValue) -or ($_.Class.IndexOf($ClassMatchValue, [System.StringComparison]::OrdinalIgnoreCase) -ge 0)
        $okT -and $okC
    })
    if ($matched.Count -eq 0) { $result.Error = 'window-not-found'; $result.State = 'no visible titled window of the process matches the selector'; return $result }
    if ($matched.Count -gt 1) { $result.Error = 'window-ambiguous'; $result.State = 'the selector matches more than one window; narrow -TitleMatch or -ClassMatch'; return $result }
    $t = $matched[0]
    $result.Ok = $true
    $result.Handle = [System.IntPtr]$t.Handle
    $result.Pid = [int]$t.Pid
    $result.Title = [string]$t.Title
    $result.Class = [string]$t.Class
    $result.Left = [int]$t.Left
    $result.Top = [int]$t.Top
    $result.Width = [int]$t.Width
    $result.Height = [int]$t.Height
    $result.Minimized = [bool]$t.Minimized
    return $result
}

function Test-PointOnTarget {
    param([int]$ScreenX, [int]$ScreenY, [System.IntPtr]$TargetHandle)
    $child = [QaMotion.Win]::WindowFromPointXY($ScreenX, $ScreenY)
    $root = [System.IntPtr]::Zero
    if ($child -ne [System.IntPtr]::Zero) { $root = [QaMotion.Win]::GetAncestor($child, [uint32]2) }
    return @{ OnTarget = ($root -ne [System.IntPtr]::Zero -and $root -eq $TargetHandle); Root = $root; Child = $child }
}

function New-KeyInputFor {
    param([int]$VirtualKey, [bool]$Up)
    $in = New-Object QaMotion.Win+INPUT
    $in.type = [uint32]1
    $k = New-Object QaMotion.Win+KEYBDINPUT
    $k.wVk = [uint16]$VirtualKey
    if ($Up) { $k.dwFlags = [uint32]0x0002 } else { $k.dwFlags = [uint32]0 }
    $in.ki = $k
    return $in
}

function New-MouseButtonInput {
    param([uint32]$Flags)
    $mi = New-Object QaMotion.Win+MOUSEINPUT
    $mi.dwFlags = $Flags
    $in = New-Object QaMotion.Win+INPUT
    $in.type = [uint32]0
    $in.mi = $mi
    return $in
}

function New-GestureInputs {
    $VK_CONTROL = 0x11
    $MOUSEEVENTF_RIGHTDOWN = [uint32]0x0008
    $MOUSEEVENTF_RIGHTUP = [uint32]0x0010
    $inputs = [QaMotion.Win+INPUT[]]::new(4)
    $inputs[0] = New-KeyInputFor -VirtualKey $VK_CONTROL -Up $false
    $inputs[1] = New-MouseButtonInput -Flags $MOUSEEVENTF_RIGHTDOWN
    $inputs[2] = New-MouseButtonInput -Flags $MOUSEEVENTF_RIGHTUP
    $inputs[3] = New-KeyInputFor -VirtualKey $VK_CONTROL -Up $true
    return , $inputs
}

function Invoke-AllowedTeleportGesture {
    param([int]$ScreenX, [int]$ScreenY, [System.IntPtr]$TargetHandle)
    $result = @{ Ok = $false; Error = ''; Sent = 0; CursorRestored = $false; ForegroundIsTarget = $false; Root = [System.IntPtr]::Zero }
    [void][QaMotion.Win]::SetForegroundWindow($TargetHandle)
    Start-Sleep -Milliseconds 120
    $result.ForegroundIsTarget = ([QaMotion.Win]::GetForegroundWindow() -eq $TargetHandle)
    $hit = Test-PointOnTarget -ScreenX $ScreenX -ScreenY $ScreenY -TargetHandle $TargetHandle
    if (-not $hit.OnTarget) { $result.Error = 'point-not-on-target'; $result.Root = $hit.Root; return $result }
    $saved = New-Object QaMotion.Win+POINT
    $haveSaved = [QaMotion.Win]::GetCursorPos([ref]$saved)
    $placed = [QaMotion.Win]::SetCursorPos($ScreenX, $ScreenY)
    $at = New-Object QaMotion.Win+POINT
    [void][QaMotion.Win]::GetCursorPos([ref]$at)
    if ((-not $placed) -or ($at.X -ne $ScreenX) -or ($at.Y -ne $ScreenY)) {
        if ($haveSaved) { [void][QaMotion.Win]::SetCursorPos($saved.X, $saved.Y) }
        $result.Error = 'cursor-not-placed'
        return $result
    }
    $inputs = New-GestureInputs
    $cbSize = [System.Runtime.InteropServices.Marshal]::SizeOf([type][QaMotion.Win+INPUT])
    $sent = [QaMotion.Win]::SendInput([uint32]$inputs.Length, $inputs, $cbSize)
    $result.Sent = [int]$sent
    if ($haveSaved) { [void][QaMotion.Win]::SetCursorPos($saved.X, $saved.Y) }
    $restored = New-Object QaMotion.Win+POINT
    [void][QaMotion.Win]::GetCursorPos([ref]$restored)
    if ($haveSaved) { $result.CursorRestored = (($restored.X -eq $saved.X) -and ($restored.Y -eq $saved.Y)) } else { $result.CursorRestored = $true }
    if ($sent -ne $inputs.Length) { $result.Error = 'sendinput-incomplete'; return $result }
    $result.Ok = $true
    return $result
}

function New-EscapeInputs {
    $VK_ESCAPE = 0x1B
    $inputs = [QaMotion.Win+INPUT[]]::new(2)
    $inputs[0] = New-KeyInputFor -VirtualKey $VK_ESCAPE -Up $false
    $inputs[1] = New-KeyInputFor -VirtualKey $VK_ESCAPE -Up $true
    return , $inputs
}

# One post-settle Escape key to the target window's focused field: the shipped
# field-scoped handler (CompanionComposer.tsx handleKeyDown Escape -> dismiss)
# closes the auto-opened composer. No typing, no eval, no window move. Refuses
# (never sends blindly) when the target window is not the foreground window.
function Invoke-ComposerCloseEscape {
    param([System.IntPtr]$TargetHandle)
    $result = @{ Ok = $false; Error = ''; Sent = 0; ForegroundIsTarget = $false }
    $fg = ([QaMotion.Win]::GetForegroundWindow() -eq $TargetHandle)
    if (-not $fg) {
        [void][QaMotion.Win]::SetForegroundWindow($TargetHandle)
        Start-Sleep -Milliseconds 80
        $fg = ([QaMotion.Win]::GetForegroundWindow() -eq $TargetHandle)
    }
    $result.ForegroundIsTarget = $fg
    if (-not $fg) { $result.Error = 'escape-foreground-not-target'; return $result }
    $inputs = New-EscapeInputs
    $cbSize = [System.Runtime.InteropServices.Marshal]::SizeOf([type][QaMotion.Win+INPUT])
    $sent = [QaMotion.Win]::SendInput([uint32]$inputs.Length, $inputs, $cbSize)
    $result.Sent = [int]$sent
    if ($sent -ne $inputs.Length) { $result.Error = 'escape-sendinput-incomplete'; return $result }
    if (-not $fg) { $result.Error = 'escape-foreground-lost'; return $result }
    $result.Ok = $true
    return $result
}

# ---------------------------------------------------------------------------
# Pure argument validation (self-tested)
# ---------------------------------------------------------------------------

function Get-CaptureArgumentError {
    param(
        [string]$WindowLabelValue,
        [string]$TagValue,
        [string]$OutDirValue,
        [string]$BoxValue,
        [string]$TitleMatchValue,
        [string]$ClassMatchValue,
        [string]$XValue,
        [string]$YValue
    )
    if ([string]::IsNullOrWhiteSpace($WindowLabelValue)) { return 'windowlabel-required' }
    if ([string]::IsNullOrWhiteSpace($OutDirValue)) { return 'outdir-required' }
    if ([string]::IsNullOrWhiteSpace($TagValue) -or ($TagValue -notmatch '^[A-Za-z0-9._-]+$')) { return 'tag-invalid' }
    $b = $BoxValue.Trim().ToLowerInvariant()
    if (($b -ne 'away') -and ($b -ne 'home')) { return 'box-invalid' }
    if ([string]::IsNullOrWhiteSpace($TitleMatchValue) -and [string]::IsNullOrWhiteSpace($ClassMatchValue)) { return 'selector-required' }
    $haveX = -not [string]::IsNullOrWhiteSpace($XValue)
    $haveY = -not [string]::IsNullOrWhiteSpace($YValue)
    if ($haveX -ne $haveY) { return 'coordinates-incomplete' }
    if ($haveX) {
        $tmp = 0
        if (-not [int]::TryParse($XValue.Trim(), [ref]$tmp)) { return 'coordinates-invalid' }
        if (-not [int]::TryParse($YValue.Trim(), [ref]$tmp)) { return 'coordinates-invalid' }
    }
    return ''
}

# ---------------------------------------------------------------------------
# Synthetic frame sets (known-answer inputs for -SelfTest; the SAME evaluator)
# ---------------------------------------------------------------------------

function Get-SyntheticPhase {
    param([double]$T, [string]$Mode, [hashtable]$Plan)
    $outDur = [double]$Plan.OutMs
    $inStart = [double]$Plan.InLegStartMs
    $inDur = [double]$Plan.InMs
    $preMotion = $false
    $postMotion = $false
    if ($Mode -eq 'motionless') { $outDur = 0.0; $inDur = 0.0 }
    elseif ($Mode -eq 'wrong400') { $outDur = 400.0; $inStart = 450.0; $inDur = 400.0 }
    elseif ($Mode -eq 'stalled-out') { $outDur = 450.0 }
    elseif ($Mode -eq 'out800-in400') { $inDur = 400.0 }
    elseif ($Mode -eq 'pre-motion') { $preMotion = $true }
    elseif ($Mode -eq 'settled-motion') { $postMotion = $true }
    elseif ($Mode -eq 'cycle-end-jump') { }

    $phase = 0.0
    if ($preMotion -and $T -lt 0.0) {
        $phase += [Math]::Floor(($T + [double]$Plan.PreRollMs) / [double]$Plan.FrameIntervalMs)
    }
    if ($T -ge 0.0 -and $outDur -gt 0.0) {
        $phase += [Math]::Floor([Math]::Min($T, $outDur) / [double]$Plan.FrameIntervalMs)
    }
    if ($T -ge $inStart -and $inDur -gt 0.0) {
        $phase += [Math]::Floor([Math]::Min($T - $inStart, $inDur) / [double]$Plan.FrameIntervalMs)
    }
    # settled-motion moves ONLY at/after CycleEndMs (InLegEndMs + SettleGapMs), the
    # same boundary the evaluator's settled band uses.
    if ($postMotion -and $T -gt [double]$Plan.CycleEndMs) {
        $phase += [Math]::Floor(($T - [double]$Plan.CycleEndMs) / [double]$Plan.FrameIntervalMs)
    }
    # cycle-end-jump is the one-step state change at CycleEndMs (the composer
    # open): frames before the boundary are static, frames at/after it step once
    # and then stay static (so no settled pair moves; only the straddling pair does).
    if (($Mode -eq 'cycle-end-jump') -and ($T -ge [double]$Plan.CycleEndMs)) {
        $phase += 1
    }
    return [int]$phase
}

function New-SyntheticMotionFrames {
    param([hashtable]$Plan, [string]$Mode = 'correct800', [int]$Width = 64, [int]$Height = 64, [double[]]$FrameTimes = $null)
    $timeList = New-Object System.Collections.ArrayList
    if ($null -ne $FrameTimes -and $FrameTimes.Length -gt 0) {
        foreach ($t in $FrameTimes) { [void]$timeList.Add([double]$t) }
    }
    elseif ($Mode -eq 'sparse') {
        [void]$timeList.Add(-200.0)
        [void]$timeList.Add(-100.0)
        [void]$timeList.Add(0.0)
        [void]$timeList.Add(500.0)
        [void]$timeList.Add(1000.0)
        [void]$timeList.Add(1500.0)
        [void]$timeList.Add(2000.0)
        [void]$timeList.Add(2500.0)
    } else {
        for ($t = -$Plan.PreRollMs; $t -lt 0; $t += $Plan.FrameIntervalMs) { [void]$timeList.Add([double]$t) }
        [void]$timeList.Add(0.0)
        for ($off = $Plan.FrameIntervalMs; $off -le $Plan.CycleCoverMs; $off += $Plan.FrameIntervalMs) { [void]$timeList.Add([double]$off) }
    }
    $frames = New-Object System.Collections.ArrayList
    $base = [QaMotion.Diff]::NewSolidFrame($Width, $Height, [byte]16, [byte]16, [byte]16)
    $idx = 0
    foreach ($t in $timeList) {
        $idx++
        $phase = 0
        if ($Mode -ne 'sparse') { $phase = Get-SyntheticPhase -T ([double]$t) -Mode $Mode -Plan $Plan }
        else { $phase = Get-SyntheticPhase -T ([double]$t) -Mode 'correct800' -Plan $Plan }
        $px = 4 + (($phase % 20) * 2)
        $py = 4 + (($phase % 20) * 1)
        $data = [QaMotion.Diff]::WithBlock($base, $Width, $Height, $px, $py, 10, 10, [byte]220, [byte]140, [byte]40)
        [void]$frames.Add(@{
            Index = $idx
            T = [double]$t
            RequestMs = [double]$t
            ReceivedMs = [double]$t
            Width = $Width
            Height = $Height
            Data = $data
            Bytes = ($Width * $Height * 4)
            Path = ('synthetic://frame-' + $idx)
        })
    }
    return $frames.ToArray()
}

# ---------------------------------------------------------------------------
# SelfTest (hermetic: no network, no real input, no disk writes)
# ---------------------------------------------------------------------------

$script:stPassed = 0
$script:stFailed = 0

function Add-ControlResult {
    param([int]$Number, [bool]$Ok, [string]$PassText, [string]$FailText)
    if ($Ok) { Write-Output ('CONTROL ' + $Number + ': PASS (' + $PassText + ')'); $script:stPassed++ }
    else { Write-Output ('CONTROL ' + $Number + ': FAIL (' + $FailText + ')'); $script:stFailed++ }
}

function Test-HasReason {
    param([object[]]$Reasons, [string]$Code)
    foreach ($r in @($Reasons)) { if ([string]$r -eq $Code) { return $true } }
    return $false
}

function Invoke-SelfTest {
    $script:stPassed = 0
    $script:stFailed = 0

    # 1. PRODUCT-CONSTANT DERIVATION on the real tree: the teleport timing, settle gap
    #    and avatar boxes parse from the product source and the floor is DERIVED from
    #    the measured box (ceil(1% of area): away 80x80 -> 64; home 160x160 -> 256).
    $root = Resolve-RepoRoot -ExplicitPath $RepoPathOverride
    $contract = Get-ProductMotionContract -Root $root
    $contractOk = $contract.Ok -and ($contract.OutMs -gt 0) -and ($contract.InMs -gt 0) -and ($contract.SettleGapMs -ge 0) -and
        ($contract.AwayWidth -gt 0) -and ($contract.AwayHeight -gt 0) -and ($contract.HomeWidth -gt 0) -and ($contract.HomeHeight -gt 0) -and
        ($contract.FloorAwayPx -eq [int][Math]::Ceiling(([double]($contract.AwayWidth * $contract.AwayHeight)) / 100.0)) -and
        ($contract.FloorHomePx -eq [int][Math]::Ceiling(([double]($contract.HomeWidth * $contract.HomeHeight)) / 100.0)) -and
        ($contract.AwayWidth -eq $contract.AwayHeight) -and
        ($contract.IdleEnvelopePx -ge 0) -and
        ($contract.RestAwayWidth -eq ($contract.AwayWidth + (2 * $contract.IdleEnvelopePx))) -and
        ($contract.RestAwayHeight -eq ($contract.AwayHeight + (2 * $contract.IdleEnvelopePx))) -and
        ($contract.RestHomeWidth -eq ($contract.HomeWidth + (2 * $contract.IdleEnvelopePx))) -and
        ($contract.RestHomeHeight -eq ($contract.HomeHeight + (2 * $contract.IdleEnvelopePx))) -and
        ($contract.IdleCssPath.EndsWith('fredoAvatarIdle.css'))
    if ($contractOk) {
        $planReal = Get-MotionPlan -Contract $contract
        $planRealOk = ($planReal.CycleCoverMs -eq ($contract.OutMs + $contract.SettleGapMs + $contract.InMs + $contract.SettleGapMs + $planReal.CycleMarginMs)) -and
            ($planReal.InLegStartMs -eq ($contract.OutMs + $contract.SettleGapMs)) -and
            ($planReal.InLegEndMs -eq ($planReal.InLegStartMs + $contract.InMs)) -and
            ($planReal.CycleEndMs -eq ($planReal.InLegEndMs + $contract.SettleGapMs)) -and
            ($planReal.SettledFromMs -eq $planReal.CycleEndMs) -and
            ($planReal.EscapeAfterMs -eq ($planReal.CycleEndMs + $planReal.ComposerEscapeDelayMs)) -and
            ($planReal.EscapeAfterMs -lt $planReal.CycleCoverMs)
        if ($planRealOk) {
            Add-ControlResult -Number 1 -Ok $true -PassText ('derived from the product tree: out=' + $contract.OutMs + ' in=' + $contract.InMs + ' settle=' + $contract.SettleGapMs + ' away=' + $contract.AwayWidth + 'x' + $contract.AwayHeight + ' home=' + $contract.HomeWidth + 'x' + $contract.HomeHeight + ' floor_away=' + $contract.FloorAwayPx + ' floor_home=' + $contract.FloorHomePx + ' idle_envelope=' + $contract.IdleEnvelopePx + ' rest_away=' + $contract.RestAwayWidth + 'x' + $contract.RestAwayHeight + ' rest_home=' + $contract.RestHomeWidth + 'x' + $contract.RestHomeHeight + ' cycle_cover=' + $planReal.CycleCoverMs + ' cycle_end=' + $planReal.CycleEndMs + ' settled_from=' + $planReal.SettledFromMs + ' escape_after=' + $planReal.EscapeAfterMs) -FailText 'real contract parsed but the plan arithmetic did not derive'
        } else {
            Add-ControlResult -Number 1 -Ok $false -FailText ('the plan arithmetic did not derive from the parsed contract: cycle=' + $planReal.CycleCoverMs + ' inStart=' + $planReal.InLegStartMs + ' inEnd=' + $planReal.InLegEndMs + ' cycleEnd=' + $planReal.CycleEndMs + ' settledFrom=' + $planReal.SettledFromMs + ' escapeAfter=' + $planReal.EscapeAfterMs + ' cover=' + $planReal.CycleCoverMs) -PassText ''
        }
    } else {
        Add-ControlResult -Number 1 -Ok $false -FailText ('the real product motion contract did not resolve: ok=' + $contract.Ok + ' error=' + $contract.Error + ' out=' + $contract.OutMs + ' in=' + $contract.InMs + ' settle=' + $contract.SettleGapMs + ' away=' + $contract.AwayWidth + 'x' + $contract.AwayHeight + ' home=' + $contract.HomeWidth + 'x' + $contract.HomeHeight + ' floorAway=' + $contract.FloorAwayPx + ' floorHome=' + $contract.FloorHomePx + ' idleEnvelope=' + $contract.IdleEnvelopePx + ' restAway=' + $contract.RestAwayWidth + 'x' + $contract.RestAwayHeight + ' restHome=' + $contract.RestHomeWidth + 'x' + $contract.RestHomeHeight) -PassText ''
    }

    # 2. DERIVATION IS NOT HARDCODED + FAIL-CLOSED: synthetic text with other values
    #    derives those values, and a text missing the assignment is refused.
    $synTiming = Get-TeleportTimingFromText -Text "export const TELEPORT_OUT_MS = 1010;`nexport const TELEPORT_IN_MS = 990;"
    $badTiming = Get-TeleportTimingFromText -Text 'export const SOMETHING_ELSE = 5;'
    $synBoxes = Get-AvatarBoxesFromText -Text ("export const FREDO_AVATAR_ASPECT_SQUARE: A = { width: 1, height: 1 };`nexport const AVATAR_SEAT: R = {`n  home: { width: 200, height: 200 },`n  overlay: { width: 96, height: 96 },`n};")
    $badBoxes = Get-AvatarBoxesFromText -Text 'no seat here'
    $synSettle = Get-SettleGapFromText -Text "const x = ANIM_DURATION['teleport-in'] + 40; const y = ANIM_DURATION['teleport-out'] + 40;"
    $badSettle = Get-SettleGapFromText -Text "const x = ANIM_DURATION['teleport-in'] + 50; const y = ANIM_DURATION['teleport-out'] + 60;"
    $synIdle = Get-IdleEnvelopeFromText -Text "@keyframes fredo-idle-bob { 0% { transform: translateY(-3px); } } @keyframes fredo-idle-glow { 0% { filter: drop-shadow(0 0 7px color-mix(in srgb, var(--accent-primary) 22%, transparent)); } }"
    $badIdle = Get-IdleEnvelopeFromText -Text "@keyframes unrelated { 0% { transform: translateY(-4px); } }"
    $deriveOk = ($synTiming.Ok -and $synTiming.OutMs -eq 1010 -and $synTiming.InMs -eq 990) -and
        ($badTiming.Ok -eq $false) -and
        ($synBoxes.Ok -and $synBoxes.HomeWidth -eq 200 -and $synBoxes.AwayWidth -eq 96 -and $synBoxes.AwayHeight -eq 96) -and
        ($badBoxes.Ok -eq $false) -and
        ($synSettle.Ok -and $synSettle.SettleGapMs -eq 40) -and
        ($badSettle.Ok -eq $false) -and
        ($synIdle.Ok -and $synIdle.BobPx -eq 3 -and $synIdle.GlowPx -eq 7 -and $synIdle.EnvelopePx -eq 10) -and
        ($badIdle.Ok -eq $false)
    Add-ControlResult -Number 2 -Ok $deriveOk -PassText 'synthetic text derives 1010/990, 200/96 boxes, settle 40, idle envelope 3+7=10; missing or inconsistent text is refused - non-vacuous (not hardcoded)' -FailText ('synthetic-derivation control red: timing=[' + $synTiming.Ok + ' ' + $synTiming.OutMs + '/' + $synTiming.InMs + '] badTiming=[' + $badTiming.Ok + '] boxes=[' + $synBoxes.Ok + ' ' + $synBoxes.HomeWidth + '/' + $synBoxes.AwayWidth + 'x' + $synBoxes.AwayHeight + '] badBoxes=[' + $badBoxes.Ok + '] settle=[' + $synSettle.Ok + ' ' + $synSettle.SettleGapMs + '] badSettle=[' + $badSettle.Ok + '] idle=[' + $synIdle.Ok + ' ' + $synIdle.BobPx + '+' + $synIdle.GlowPx + '=' + $synIdle.EnvelopePx + '] badIdle=[' + $badIdle.Ok + ']')

    # 3. PLAN ARITHMETIC on a synthetic contract (not the 800 literals): cycle cover
    #    1000+40+600+40+500=2180, in-leg 1040..1640, cycle end 1680 (1640 + 40
    #    settle), Escape scheduled at 1680 + 100 = 1780, settle 80 ms, floors 25
    #    (50x50) / 16 (40x40).
    $synContract = @{ OutMs = 1000; InMs = 600; SettleGapMs = 40; AwayWidth = 50; AwayHeight = 50; HomeWidth = 40; HomeHeight = 40; FloorAwayPx = 25; FloorHomePx = 16; IdleEnvelopePx = 8 }
    $synPlan = Get-MotionPlan -Contract $synContract
    $planChecks = ($synPlan.CycleCoverMs -eq 2180) -and ($synPlan.InLegStartMs -eq 1040) -and ($synPlan.InLegEndMs -eq 1640) -and
        ($synPlan.CycleEndMs -eq 1680) -and ($synPlan.SettledFromMs -eq 1680) -and
        ($synPlan.ComposerEscapeDelayMs -eq 100) -and ($synPlan.EscapeAfterMs -eq 1780) -and ($synPlan.EscapeSettleMs -eq 80) -and
        ($synPlan.MinOutSpanMs -eq 850) -and ($synPlan.MinInSpanMs -eq 450) -and
        ($synPlan.MidBandStartMs -eq 500) -and ($synPlan.MidBandEndMs -eq 700) -and
        ($synPlan.PixelThreshold -eq 8) -and ($synPlan.FrameIntervalMs -eq 100) -and ($synPlan.PairGapMs -eq 100)
    Add-ControlResult -Number 3 -Ok $planChecks -PassText 'synthetic plan: cycle 2180, in 1040..1640, cycleEnd/settledFrom 1680, escapeAfter 1780 (settle 80), spans 850/450, bands 500..700, T=8, cadence 100' -FailText ('plan arithmetic: cycle=' + $synPlan.CycleCoverMs + ' inStart=' + $synPlan.InLegStartMs + ' inEnd=' + $synPlan.InLegEndMs + ' cycleEnd=' + $synPlan.CycleEndMs + ' settledFrom=' + $synPlan.SettledFromMs + ' escapeAfter=' + $synPlan.EscapeAfterMs + ' escapeSettle=' + $synPlan.EscapeSettleMs + ' minOut=' + $synPlan.MinOutSpanMs + ' minIn=' + $synPlan.MinInSpanMs)

    # 4. FRAME DIFF KNOWN ANSWERS: identical -> 0; a 4x4 block delta 17 -> 16 changed
    #    pixels; a delta EQUAL to T=8 -> 0; a delta of 9 -> 16. Non-vacuous.
    $baseFrame = [QaMotion.Diff]::NewSolidFrame(16, 16, [byte]100, [byte]100, [byte]100)
    $sameFrame = [QaMotion.Diff]::NewSolidFrame(16, 16, [byte]100, [byte]100, [byte]100)
    $bigFrame = [QaMotion.Diff]::WithBlock($baseFrame, 16, 16, 2, 2, 4, 4, [byte]117, [byte]100, [byte]100)
    $eqTFrame = [QaMotion.Diff]::WithBlock($baseFrame, 16, 16, 2, 2, 4, 4, [byte]108, [byte]100, [byte]100)
    $gtTFrame = [QaMotion.Diff]::WithBlock($baseFrame, 16, 16, 2, 2, 4, 4, [byte]109, [byte]100, [byte]100)
    $dSame = [QaMotion.Diff]::DiffCount($baseFrame, $sameFrame, 16, 16, 8)
    $dBig = [QaMotion.Diff]::DiffCount($baseFrame, $bigFrame, 16, 16, 8)
    $dEq = [QaMotion.Diff]::DiffCount($baseFrame, $eqTFrame, 16, 16, 8)
    $dGt = [QaMotion.Diff]::DiffCount($baseFrame, $gtTFrame, 16, 16, 8)
    $extSame = [QaMotion.Diff]::DiffBBox($baseFrame, $sameFrame, 16, 16, 8)
    $extBig = [QaMotion.Diff]::DiffBBox($baseFrame, $bigFrame, 16, 16, 8)
    $extGt = [QaMotion.Diff]::DiffBBox($baseFrame, $gtTFrame, 16, 16, 8)
    $diffOk = ($dSame -eq 0) -and ($dBig -eq 16) -and ($dEq -eq 0) -and ($dGt -eq 16) -and
        ([int]$extSame[0] -eq 0) -and ([int]$extSame[3] -eq 0) -and ([int]$extSame[4] -eq 0) -and
        ([int]$extBig[0] -eq $dBig) -and ([int]$extBig[3] -eq 4) -and ([int]$extBig[4] -eq 4) -and
        ([int]$extGt[0] -eq $dGt) -and ([int]$extGt[3] -eq 4) -and ([int]$extGt[4] -eq 4)
    Add-ControlResult -Number 4 -Ok $diffOk -PassText 'diff: identical=0 (bbox 0x0); 4x4 block delta 17 -> 16 (bbox 4x4); delta == T (8) -> 0; delta 9 -> 16; bbox count equals DiffCount - non-vacuous' -FailText ('diff known answers: same=' + $dSame + ' big=' + $dBig + ' eqT=' + $dEq + ' gtT=' + $dGt + ' extSame=' + ([int]$extSame[0]) + '/' + ([int]$extSame[3]) + 'x' + ([int]$extSame[4]) + ' extBig=' + ([int]$extBig[0]) + '/' + ([int]$extBig[3]) + 'x' + ([int]$extBig[4]) + ' extGt=' + ([int]$extGt[0]) + '/' + ([int]$extGt[3]) + 'x' + ([int]$extGt[4]))

    # 5. PNG ROUND TRIP through the instrument's own encode/decode path: the decoded
    #    frame pair yields the SAME known diff; corrupt bytes are refused.
    $encA = ConvertTo-PngBytes -Data $baseFrame -Width 16 -Height 16
    $encB = ConvertTo-PngBytes -Data $bigFrame -Width 16 -Height 16
    $decA = $null
    $decB = $null
    $badDecode = @{ Ok = $true; Error = '' }
    if ($encA.Ok -and $encB.Ok) {
        $decA = ConvertFrom-PngBytes -Bytes $encA.Bytes
        $decB = ConvertFrom-PngBytes -Bytes $encB.Bytes
        $corrupt = [byte[]]($encA.Bytes.Clone())
        $corrupt[0] = 0
        $corrupt[1] = 0
        $badDecode = ConvertFrom-PngBytes -Bytes $corrupt
    }
    $pngOk = $false
    $pngWhy = ''
    if ($encA.Ok -and $encB.Ok -and ($null -ne $decA) -and ($null -ne $decB) -and $decA.Ok -and $decB.Ok) {
        $pngDiff = [QaMotion.Diff]::DiffCount([byte[]]$decA.Data, [byte[]]$decB.Data, [int]$decA.Width, [int]$decA.Height, 8)
        $pngOk = ($decA.Width -eq 16) -and ($decA.Height -eq 16) -and ($decB.Width -eq 16) -and ($pngDiff -eq 16) -and ($badDecode.Ok -eq $false)
        $pngWhy = 'diff=' + $pngDiff + ' dims=' + $decA.Width + 'x' + $decA.Height + ' corruptRefused=' + (-not $badDecode.Ok)
    } else {
        $pngWhy = 'encodeOk=' + $encA.Ok + '/' + $encB.Ok + ' encErr=' + $encA.Error + ' decOk=' + $(if ($null -ne $decA) { $decA.Ok } else { 'null' })
    }
    Add-ControlResult -Number 5 -Ok $pngOk -PassText ('PNG round trip: encode/decode 16x16, decoded diff=16, corrupt bytes refused (' + $pngWhy + ') - non-vacuous') -FailText ('PNG round trip red: ' + $pngWhy)

    # 6. EVALUATOR PASS on the correctly-timed 800 ms synthetic set (same evaluator as
    #    the live frames), with the synthetic floor 16 (a moved 10x10 block changes 32 px)
    #    and the synthetic rest footprint 10x10 (a moving block shift has bbox 12x11,
    #    so rest-band motion is never falsely confined; static rest pairs read 0 px).
    $synFloor = 16
    $synFootW = 10
    $synFootH = 10
    $correctFrames = New-SyntheticMotionFrames -Plan $synPlan -Mode 'correct800'
    $evalCorrect = Invoke-MotionEvaluate -Plan $synPlan -FloorPx $synFloor -Frames $correctFrames -RestFootprintW $synFootW -RestFootprintH $synFootH
    $passOk = $evalCorrect.Ok -and ($evalCorrect.PreControl -eq 'ok') -and ($evalCorrect.SettledControl -eq 'ok') -and
        ($evalCorrect.OutMidCount -gt 0) -and ($evalCorrect.InMidCount -gt 0) -and ($evalCorrect.OutMidMinDiffPx -ge $synFloor) -and ($evalCorrect.InMidMinDiffPx -ge $synFloor) -and
        ($evalCorrect.PreCount -gt 0) -and ($evalCorrect.SettledCount -gt 0)
    Add-ControlResult -Number 6 -Ok $passOk -PassText ('correct 800 ms set PASSES: pre=' + $evalCorrect.PreCount + ' outMid=' + $evalCorrect.OutMidCount + '(min ' + $evalCorrect.OutMidMinDiffPx + ') inMid=' + $evalCorrect.InMidCount + '(min ' + $evalCorrect.InMidMinDiffPx + ') settled=' + $evalCorrect.SettledCount) -FailText ('correct set did not pass: reasons=' + (@($evalCorrect.Reasons) -join ',') + ' pre=' + $evalCorrect.PreCount + ' outMid=' + $evalCorrect.OutMidCount + ' inMid=' + $evalCorrect.InMidCount + ' settled=' + $evalCorrect.SettledCount)

    # 7. EVALUATOR FAIL on a MOTIONLESS set (identical frames) - both legs below floor.
    $motionlessFrames = New-SyntheticMotionFrames -Plan $synPlan -Mode 'motionless'
    $evalMotionless = Invoke-MotionEvaluate -Plan $synPlan -FloorPx $synFloor -Frames $motionlessFrames -RestFootprintW $synFootW -RestFootprintH $synFootH
    $motionlessOk = (-not $evalMotionless.Ok) -and (Test-HasReason -Reasons $evalMotionless.Reasons -Code 'out-mid-band-below-floor') -and (Test-HasReason -Reasons $evalMotionless.Reasons -Code 'in-mid-band-below-floor')
    Add-ControlResult -Number 7 -Ok $motionlessOk -PassText 'motionless set FAILS naming out-mid-band-below-floor + in-mid-band-below-floor - non-vacuous' -FailText ('motionless set did not redden as expected: ok=' + $evalMotionless.Ok + ' reasons=' + (@($evalMotionless.Reasons) -join ','))

    # 8. EVALUATOR FAIL on the PRE-CHANGE 400 ms WORLD (out 400 + gap 50 + in 400): the
    #    in-leg 500..700 band is settled -> in-mid-band-below-floor. The same frames
    #    except timing PASS in control 6, so the timing is the discriminator.
    $wrong400Frames = New-SyntheticMotionFrames -Plan $synPlan -Mode 'wrong400'
    $evalWrong400 = Invoke-MotionEvaluate -Plan $synPlan -FloorPx $synFloor -Frames $wrong400Frames -RestFootprintW $synFootW -RestFootprintH $synFootH
    $wrong400Ok = (-not $evalWrong400.Ok) -and (Test-HasReason -Reasons $evalWrong400.Reasons -Code 'in-mid-band-below-floor')
    Add-ControlResult -Number 8 -Ok $wrong400Ok -PassText ('400 ms world FAILS (reasons: ' + (@($evalWrong400.Reasons) -join ',') + ') - the timing discriminates against control 6') -FailText ('400 ms world did not redden: ok=' + $evalWrong400.Ok + ' reasons=' + (@($evalWrong400.Reasons) -join ','))

    # 9. PER-LEG INDEPENDENCE: stalled-out (out ends 450, in correct) reddens the OUT
    #    band only; out800-in400 reddens the IN band only.
    $stalledFrames = New-SyntheticMotionFrames -Plan $synPlan -Mode 'stalled-out'
    $evalStalled = Invoke-MotionEvaluate -Plan $synPlan -FloorPx $synFloor -Frames $stalledFrames -RestFootprintW $synFootW -RestFootprintH $synFootH
    $in400Frames = New-SyntheticMotionFrames -Plan $synPlan -Mode 'out800-in400'
    $evalIn400 = Invoke-MotionEvaluate -Plan $synPlan -FloorPx $synFloor -Frames $in400Frames -RestFootprintW $synFootW -RestFootprintH $synFootH
    $perLegOk = (-not $evalStalled.Ok) -and (Test-HasReason -Reasons $evalStalled.Reasons -Code 'out-mid-band-below-floor') -and (-not (Test-HasReason -Reasons $evalStalled.Reasons -Code 'in-mid-band-below-floor')) -and
        (-not $evalIn400.Ok) -and (Test-HasReason -Reasons $evalIn400.Reasons -Code 'in-mid-band-below-floor') -and (-not (Test-HasReason -Reasons $evalIn400.Reasons -Code 'out-mid-band-below-floor'))
    Add-ControlResult -Number 9 -Ok $perLegOk -PassText 'per-leg gates independent: stalled-out reddens out band only; out800-in400 reddens in band only' -FailText ('per-leg independence red: stalled=[' + (@($evalStalled.Reasons) -join ',') + '] in400=[' + (@($evalIn400.Reasons) -join ',') + ']')

    # 10. THE LIVE NEGATIVE CONTROLS can FAIL: pre-gesture motion reddens
    #     pre-gesture-control-violated (bands still pass); settled motion (moving
    #     at/after the CycleEndMs boundary) reddens settled-control-violated; a
    #     sparse (uncovered) cadence names the uncovered bands; a dimension-changed
    #     frame names frame-dimensions-changed.
    $preMotionFrames = New-SyntheticMotionFrames -Plan $synPlan -Mode 'pre-motion'
    $evalPreMotion = Invoke-MotionEvaluate -Plan $synPlan -FloorPx $synFloor -Frames $preMotionFrames -RestFootprintW $synFootW -RestFootprintH $synFootH
    $settledMotionFrames = New-SyntheticMotionFrames -Plan $synPlan -Mode 'settled-motion'
    $evalSettledMotion = Invoke-MotionEvaluate -Plan $synPlan -FloorPx $synFloor -Frames $settledMotionFrames -RestFootprintW $synFootW -RestFootprintH $synFootH
    $sparseFrames = New-SyntheticMotionFrames -Plan $synPlan -Mode 'sparse'
    $evalSparse = Invoke-MotionEvaluate -Plan $synPlan -FloorPx $synFloor -Frames $sparseFrames -RestFootprintW $synFootW -RestFootprintH $synFootH
    $dimFrames = New-SyntheticMotionFrames -Plan $synPlan -Mode 'correct800'
    $dimFrames[5].Width = [int]$dimFrames[5].Width + 1
    $evalDim = Invoke-MotionEvaluate -Plan $synPlan -FloorPx $synFloor -Frames $dimFrames -RestFootprintW $synFootW -RestFootprintH $synFootH
    $controlsOk = (-not $evalPreMotion.Ok) -and (Test-HasReason -Reasons $evalPreMotion.Reasons -Code 'pre-gesture-control-violated') -and (-not (Test-HasReason -Reasons $evalPreMotion.Reasons -Code 'out-mid-band-below-floor')) -and
        (-not $evalSettledMotion.Ok) -and (Test-HasReason -Reasons $evalSettledMotion.Reasons -Code 'settled-control-violated') -and (-not (Test-HasReason -Reasons $evalSettledMotion.Reasons -Code 'in-mid-band-below-floor')) -and
        (-not $evalSparse.Ok) -and (Test-HasReason -Reasons $evalSparse.Reasons -Code 'out-mid-band-uncovered') -and (Test-HasReason -Reasons $evalSparse.Reasons -Code 'in-mid-band-uncovered') -and
        (-not $evalDim.Ok) -and (Test-HasReason -Reasons $evalDim.Reasons -Code 'frame-dimensions-changed')
    Add-ControlResult -Number 10 -Ok $controlsOk -PassText ('falsifiability controls: pre-motion -> pre-gesture-control-violated; settled-motion (at/after CycleEndMs 1680) -> settled-control-violated; sparse -> out/in band uncovered; dims -> frame-dimensions-changed') -FailText ('control red why: pre=[' + (@($evalPreMotion.Reasons) -join ',') + '] settled=[' + (@($evalSettledMotion.Reasons) -join ',') + '] sparse=[' + (@($evalSparse.Reasons) -join ',') + '] dim=[' + (@($evalDim.Reasons) -join ',') + ']')

    # 11. RECEIPT COMPLETENESS + UNRESOLVED-FOLD REFUSAL: the formatter emits every
    #     required key with a non-empty value for a resolved run, emits one FRAME
    #     line per frame and one PAIR line per pair, and REFUSES a null field by name.
    $receiptOk = $false
    $receiptWhy = ''
    try {
        $synRun = @{
            Action = 'Capture'; WindowLabel = 'app-wireframe'; WindowSelector = 'title=[synthetic] class=[]';
            TargetPid = 1; TargetTitle = 'synthetic'; TargetClass = 'Synthetic';
            TargetRect = '0,0,900,600'; GesturePoint = '450,300';
            GestureSent = $true; GestureSentEvents = 4; ForegroundIsTarget = $true; CursorRestored = $true;
            ConsoleHidden = 'hidden'
            CaptureState = 'composer-closed'; EscapeSent = $true; EscapeSentEvents = 2; EscapeForegroundIsTarget = $true
            BoxOpenAtMs = [double]$synPlan.CycleEndMs; BoxCloseAtMs = ([double]$synPlan.EscapeAfterMs + 80.0)
            ConstantsSource = ($contract.ClipsPath + '; ' + $contract.SizesPath + '; ' + $contract.CompanionEntityPath + '; ' + $contract.IdleCssPath)
            Contract = $synContract; Plan = $synPlan; Box = 'away'; BoxW = 50; BoxH = 50; FloorPx = $synFloor
            RestFootprintW = 12; RestFootprintH = 11
            WsUrl = 'ws://127.0.0.1:9223'; OutDir = 'synthetic-out'; ReceiptPath = 'synthetic-out/receipt.txt'
            Frames = $correctFrames; Evaluation = $evalCorrect; Verdict = 'PASS'; Result = 'OK'
        }
        $receiptLines = @(Format-MotionReceiptLines -Run $synRun)
        $requiredKeys = @('ACTION', 'WINDOW_LABEL', 'WINDOW_SELECTOR', 'TARGET_RECT', 'GESTURE_POINT', 'GESTURE_SENT', 'PRODUCT_CONSTANTS_SOURCE', 'TELEPORT_OUT_MS', 'TELEPORT_IN_MS', 'SETTLE_GAP_MS', 'AVATAR_AWAY_BOX', 'BOX', 'BOX_W', 'BOX_H', 'FLOOR_PX', 'IDLE_ENVELOPE_PX', 'REST_FOOTPRINT_PX', 'REST_CONTROL_RULE', 'FRAME_INTERVAL_MS', 'PAIR_GAP_MS', 'PIXEL_THRESHOLD_T', 'PRE_ROLL_MS', 'CYCLE_COVER_MS', 'CYCLE_END_MS', 'SETTLED_FROM_MS', 'ESCAPE_AFTER_MS', 'ESCAPE_SETTLE_MS', 'CAPTURE_STATE', 'ESCAPE_SENT', 'ESCAPE_SENT_EVENTS', 'ESCAPE_FOREGROUND_IS_TARGET', 'BOX_OPEN_AT_MS', 'BOX_CLOSE_AT_MS', 'OUT_LEG_WINDOW_MS', 'IN_LEG_WINDOW_MS', 'MID_BAND_OFFSET_MS', 'TIMER_TOLERANCE_MS', 'FRAME_COUNT', 'ACHIEVED_CADENCE_MS', 'PRE_PAIR_COUNT', 'PRE_MAX_DIFF_PX', 'PRE_MAX_BBOX_PX', 'CONTROL_PRE', 'OUT_MID_PAIR_COUNT', 'OUT_MID_MIN_DIFF_PX', 'IN_MID_PAIR_COUNT', 'IN_MID_MIN_DIFF_PX', 'SETTLED_PAIR_COUNT', 'SETTLED_MAX_DIFF_PX', 'SETTLED_MAX_BBOX_PX', 'CONTROL_SETTLED', 'VERDICT', 'RESULT')
        $missingKeys = New-Object System.Collections.ArrayList
        foreach ($key in $requiredKeys) {
            $found = $false
            foreach ($line in $receiptLines) {
                if ($line.StartsWith($key + '=')) {
                    $val = $line.Substring($key.Length + 1)
                    if (-not [string]::IsNullOrWhiteSpace($val)) { $found = $true }
                }
            }
            if (-not $found) { [void]$missingKeys.Add($key) }
        }
        $frameLines = @($receiptLines | Where-Object { $_.StartsWith('FRAME ') })
        $pairLines = @($receiptLines | Where-Object { $_.StartsWith('PAIR ') })
        $pairShapeOk = ($pairLines.Count -gt 0)
        foreach ($pl in $pairLines) {
            if ($pl -notmatch ' bbox_w=\d+ bbox_h=\d+ confined=(yes|no)$') { $pairShapeOk = $false }
        }
        $nullRun = @{}
        foreach ($k in $synRun.Keys) { $nullRun[$k] = $synRun[$k] }
        $nullContract = @{}
        foreach ($k in $synContract.Keys) { $nullContract[$k] = $synContract[$k] }
        $nullContract['OutMs'] = $null
        $nullRun['Contract'] = $nullContract
        $threwName = ''
        try { [void](Format-MotionReceiptLines -Run $nullRun) } catch { $threwName = $_.Exception.Message }
        $receiptOk = ($missingKeys.Count -eq 0) -and ($frameLines.Count -eq @($correctFrames).Count) -and ($pairLines.Count -eq @($evalCorrect.Pairs).Count) -and $pairShapeOk -and ($threwName -match 'unresolved-field') -and ($threwName -match 'TELEPORT_OUT_MS')
        $receiptWhy = 'missing=[' + ($missingKeys -join ',') + '] frames=' + $frameLines.Count + '/' + @($correctFrames).Count + ' pairs=' + $pairLines.Count + '/' + @($evalCorrect.Pairs).Count + ' pairShape=' + $pairShapeOk + ' nullFold=[' + $threwName + ']'
    } catch {
        $receiptWhy = 'formatter threw: ' + $_.Exception.Message
    }
    Add-ControlResult -Number 11 -Ok $receiptOk -PassText ('receipt completeness: all required keys non-empty (incl. IDLE_ENVELOPE_PX/REST_FOOTPRINT_PX/REST_CONTROL_RULE/PRE_MAX_BBOX_PX/SETTLED_MAX_BBOX_PX), one FRAME line per frame, one PAIR line per pair carrying bbox_w/bbox_h/confined, a null field refused by name (' + $receiptWhy + ')') -FailText ('receipt formatter red: ' + $receiptWhy)

    # 12. ARGUMENT / PORT REFUSAL (pure): missing selector, bad box, partial coords,
    #     missing manifest path, an action outside the closed set semantics checked in
    #     the dispatcher; also the native P/Invoke resolves (GetConsoleWindow call).
    $errWindow = Get-CaptureArgumentError -WindowLabelValue '' -TagValue 'motion' -OutDirValue 'out' -BoxValue 'away' -TitleMatchValue 'x' -ClassMatchValue '' -XValue '' -YValue ''
    $errSelector = Get-CaptureArgumentError -WindowLabelValue 'app-wireframe' -TagValue 'motion' -OutDirValue 'out' -BoxValue 'away' -TitleMatchValue '' -ClassMatchValue '' -XValue '' -YValue ''
    $errBox = Get-CaptureArgumentError -WindowLabelValue 'app-wireframe' -TagValue 'motion' -OutDirValue 'out' -BoxValue 'sideways' -TitleMatchValue 'x' -ClassMatchValue '' -XValue '' -YValue ''
    $errCoords = Get-CaptureArgumentError -WindowLabelValue 'app-wireframe' -TagValue 'motion' -OutDirValue 'out' -BoxValue 'away' -TitleMatchValue 'x' -ClassMatchValue '' -XValue '10' -YValue ''
    $errTag = Get-CaptureArgumentError -WindowLabelValue 'app-wireframe' -TagValue 'bad tag!' -OutDirValue 'out' -BoxValue 'away' -TitleMatchValue 'x' -ClassMatchValue '' -XValue '' -YValue ''
    $okArgs = Get-CaptureArgumentError -WindowLabelValue 'app-wireframe' -TagValue 'motion' -OutDirValue 'out' -BoxValue 'away' -TitleMatchValue 'x' -ClassMatchValue '' -XValue '' -YValue ''
    $badPort = Resolve-BridgePort -ManifestPath '.opencode/tmp/does-not-exist-qa3465/manifest.json' -ExplicitPort 9223
    $nativeResolved = $false
    $nativeNote = ''
    try {
        $wasm = [QaMotion.Win]::GetConsoleWindow()
        [void][QaMotion.Win]::WindowFromPointXY(0, 0)
        $gestureInputs = New-GestureInputs
        $escapeInputs = New-EscapeInputs
        $nativeResolved = ($gestureInputs.Length -eq 4) -and ($gestureInputs[0].ki.wVk -eq 0x11) -and ($gestureInputs[1].mi.dwFlags -eq 0x0008) -and ($gestureInputs[2].mi.dwFlags -eq 0x0010) -and ($gestureInputs[3].ki.dwFlags -eq 0x0002) -and
            ($escapeInputs.Length -eq 2) -and ($escapeInputs[0].ki.wVk -eq 0x1B) -and ($escapeInputs[0].ki.dwFlags -eq 0) -and ($escapeInputs[1].ki.wVk -eq 0x1B) -and ($escapeInputs[1].ki.dwFlags -eq 0x0002)
        $nativeNote = 'gestureInputs=4 ctrl-down/right-down/right-up/ctrl-up escapeInputs=2 esc-down/esc-up'
    } catch {
        $nativeResolved = $false
        $nativeNote = $_.Exception.Message
    }
    $argOk = ($errWindow -eq 'windowlabel-required') -and ($errSelector -eq 'selector-required') -and ($errBox -eq 'box-invalid') -and ($errCoords -eq 'coordinates-incomplete') -and ($errTag -eq 'tag-invalid') -and ($okArgs -eq '') -and ($badPort.Ok -eq $false) -and $nativeResolved
    Add-ControlResult -Number 12 -Ok $argOk -PassText ('argument refusals + native P/Invoke resolved (' + $nativeNote + ') - non-vacuous') -FailText ('argument/native control red: window=[' + $errWindow + '] selector=[' + $errSelector + '] box=[' + $errBox + '] coords=[' + $errCoords + '] tag=[' + $errTag + '] ok=[' + $okArgs + '] badPort=[' + $badPort.Ok + '] native=[' + $nativeResolved + ' ' + $nativeNote + ']')

    # 13. ASCII-ONLY: this file must contain no non-ASCII byte (PowerShell 5.1 hazard).
    $self = $PSCommandPath
    if ([string]::IsNullOrWhiteSpace($self)) { $self = $MyInvocation.MyCommand.Path }
    $allAscii = $true
    if (-not [string]::IsNullOrWhiteSpace($self) -and (Test-Path -LiteralPath $self -PathType Leaf)) {
        $raw = [System.IO.File]::ReadAllBytes($self)
        foreach ($b in $raw) { if ($b -gt 127) { $allAscii = $false; break } }
    } else { $allAscii = $false }
    Add-ControlResult -Number 13 -Ok $allAscii -PassText 'file is ASCII-only' -FailText 'file contains a non-ASCII byte or could not be read'

    # 14. ROUND-3 BAND RE-CUT (G-509 falsifiability): a pair that STRADDLES the
    #     gesture (midpoint before 0 under the retired midpoint rule, motion >= floor
    #     across the gesture) is classed `other`, not `pre`; pre then holds only the
    #     wholly-pre pair and CONTROL_PRE=ok; the pre-motion control still reddens.
    $straddleGestureTimes = New-Object System.Collections.ArrayList
    [void]$straddleGestureTimes.Add(-200.0)
    [void]$straddleGestureTimes.Add(-140.0)
    for ($t = 100; $t -le 2200; $t += 100) { [void]$straddleGestureTimes.Add([double]$t) }
    $straddleGestureFrames = New-SyntheticMotionFrames -Plan $synPlan -Mode 'correct800' -FrameTimes ($straddleGestureTimes.ToArray([double]))
    $evalStraddleGesture = Invoke-MotionEvaluate -Plan $synPlan -FloorPx $synFloor -Frames $straddleGestureFrames -RestFootprintW $synFootW -RestFootprintH $synFootH
    $straddleGesturePair = $null
    foreach ($p in @($evalStraddleGesture.Pairs)) {
        if (([double]$p.FromT -eq -140.0) -and ([double]$p.ToT -eq 100.0)) { $straddleGesturePair = $p }
    }
    $straddleGestureOk = ($null -ne $straddleGesturePair) -and
        ([string]$straddleGesturePair.Band -eq 'other') -and
        ([int]$straddleGesturePair.DiffPx -ge $synFloor) -and
        ([double]$straddleGesturePair.MidpointMs -lt [double]$synPlan.OutLegStartMs) -and
        ($evalStraddleGesture.PreControl -eq 'ok') -and
        ($evalStraddleGesture.PreCount -ge 1) -and
        ($evalStraddleGesture.SettledControl -eq 'ok') -and
        $evalStraddleGesture.Ok -and
        (-not $evalPreMotion.Ok) -and (Test-HasReason -Reasons $evalPreMotion.Reasons -Code 'pre-gesture-control-violated')
    $straddleGestureWhy = ''
    if ($null -ne $straddleGesturePair) {
        $straddleGestureWhy = 'band=' + [string]$straddleGesturePair.Band + ' diff=' + [int]$straddleGesturePair.DiffPx + ' midpoint=' + (Format-Number1 -Value ([double]$straddleGesturePair.MidpointMs)) + ' preCount=' + $evalStraddleGesture.PreCount + ' preMax=' + $evalStraddleGesture.PreMaxDiffPx + ' preControl=' + $evalStraddleGesture.PreControl + ' ok=' + $evalStraddleGesture.Ok + ' reasons=[' + (@($evalStraddleGesture.Reasons) -join ',') + ']'
    } else {
        $straddleGestureWhy = 'straddling pair -140..100 not found; ok=' + $evalStraddleGesture.Ok + ' preCount=' + $evalStraddleGesture.PreCount + ' reasons=[' + (@($evalStraddleGesture.Reasons) -join ',') + ']'
    }
    Add-ControlResult -Number 14 -Ok $straddleGestureOk -PassText ('gesture-straddle pair (midpoint < 0, motion >= floor) is other; CONTROL_PRE=ok; pre-motion still violated (' + $straddleGestureWhy + ')') -FailText ('gesture-straddle control red: ' + $straddleGestureWhy + ' pre-motion=[' + (@($evalPreMotion.Reasons) -join ',') + ']')

    # 15. ROUND-3 CYCLE-END RE-CUT (G-509 falsifiability): a pair that STRADDLES
    #     CycleEndMs (InLegEndMs + SettleGapMs = 1680 on the synthetic contract) with
    #     motion >= floor is classed `other`, not `settled`; the wholly-settled
    #     static pairs after it read < floor (CONTROL_SETTLED=ok); settled-motion
    #     (moving only at/after CycleEndMs) still reddens settled-control-violated.
    $cycleEndTimes = New-Object System.Collections.ArrayList
    [void]$cycleEndTimes.Add(-200.0)
    [void]$cycleEndTimes.Add(-100.0)
    [void]$cycleEndTimes.Add(0.0)
    for ($t = 100; $t -le 1600; $t += 100) { [void]$cycleEndTimes.Add([double]$t) }
    [void]$cycleEndTimes.Add(1670.0)
    [void]$cycleEndTimes.Add(1790.0)
    [void]$cycleEndTimes.Add(1890.0)
    [void]$cycleEndTimes.Add(1990.0)
    [void]$cycleEndTimes.Add(2090.0)
    [void]$cycleEndTimes.Add(2180.0)
    $cycleEndFrames = New-SyntheticMotionFrames -Plan $synPlan -Mode 'cycle-end-jump' -FrameTimes ($cycleEndTimes.ToArray([double]))
    $evalCycleEnd = Invoke-MotionEvaluate -Plan $synPlan -FloorPx $synFloor -Frames $cycleEndFrames -RestFootprintW $synFootW -RestFootprintH $synFootH
    $cycleEndPair = $null
    foreach ($p in @($evalCycleEnd.Pairs)) {
        if (([double]$p.FromT -eq 1670.0) -and ([double]$p.ToT -eq 1790.0)) { $cycleEndPair = $p }
    }
    $cycleEndOk = ($null -ne $cycleEndPair) -and
        ([string]$cycleEndPair.Band -eq 'other') -and
        ([int]$cycleEndPair.DiffPx -ge $synFloor) -and
        ([double]$cycleEndPair.MidpointMs -gt [double]$synPlan.InLegEndMs) -and
        ($evalCycleEnd.SettledControl -eq 'ok') -and
        ($evalCycleEnd.SettledCount -ge 1) -and
        ($evalCycleEnd.PreControl -eq 'ok') -and
        $evalCycleEnd.Ok -and
        (-not $evalSettledMotion.Ok) -and (Test-HasReason -Reasons $evalSettledMotion.Reasons -Code 'settled-control-violated')
    $cycleEndWhy = ''
    if ($null -ne $cycleEndPair) {
        $cycleEndWhy = 'band=' + [string]$cycleEndPair.Band + ' diff=' + [int]$cycleEndPair.DiffPx + ' midpoint=' + (Format-Number1 -Value ([double]$cycleEndPair.MidpointMs)) + ' settledCount=' + $evalCycleEnd.SettledCount + ' settledMax=' + $evalCycleEnd.SettledMaxDiffPx + ' settledControl=' + $evalCycleEnd.SettledControl + ' ok=' + $evalCycleEnd.Ok + ' reasons=[' + (@($evalCycleEnd.Reasons) -join ',') + ']'
    } else {
        $cycleEndWhy = 'straddling pair 1670..1790 not found; ok=' + $evalCycleEnd.Ok + ' settledCount=' + $evalCycleEnd.SettledCount + ' reasons=[' + (@($evalCycleEnd.Reasons) -join ',') + ']'
    }
    Add-ControlResult -Number 15 -Ok $cycleEndOk -PassText ('cycle-end-straddle pair (midpoint > InLegEndMs, motion >= floor) is other; CONTROL_SETTLED=ok; settled-motion still violated (' + $cycleEndWhy + ')') -FailText ('cycle-end-straddle control red: ' + $cycleEndWhy + ' settled-motion=[' + (@($evalSettledMotion.Reasons) -join ',') + ']')

    # 16. ROUND-4 IDLE-ENVELOPE DERIVATION + FAIL-CLOSED REFUSAL (G-509): synthetic
    #     css text carrying OTHER values (bob 3 + glow 7 = 10, not the real 2+6=8)
    #     derives those values; the real-tree contract derives its envelope and rest
    #     footprint from the product (never hardcoded); a css missing the glow
    #     keyframe, or with no parseable drop-shadow blur, or empty text, is
    #     REFUSED by name (idle-envelope-not-found) - never defaulted.
    $realEnvelope = @{ Ok = $false; EnvelopePx = 0; BobPx = 0; GlowPx = 0; Error = 'contract-missing' }
    if ($contract.Ok -and (Test-Path -LiteralPath $contract.IdleCssPath -PathType Leaf)) {
        $realEnvelope = Get-IdleEnvelopeFromText -Text ([System.IO.File]::ReadAllText($contract.IdleCssPath))
    }
    $synEnvelopeCss = "@keyframes fredo-idle-bob  { 0%,100% { transform: translateY(0); } 50% { transform: translateY(-3px); } }`n@keyframes fredo-idle-glow { 0%,100% { filter: drop-shadow(0 0 0 color-mix(in srgb, var(--accent-primary) 0%, transparent)); } 50% { filter: drop-shadow(0 0 7px color-mix(in srgb, var(--accent-primary) 22%, transparent)); } }"
    $synEnvelope = Get-IdleEnvelopeFromText -Text $synEnvelopeCss
    $noGlowCss = "@keyframes fredo-idle-bob { 50% { transform: translateY(-2px); } }"
    $noGlow = Get-IdleEnvelopeFromText -Text $noGlowCss
    $noShadowCss = "@keyframes fredo-idle-bob { 50% { transform: translateY(-2px); } } @keyframes fredo-idle-glow { 50% { filter: opacity(0.5); } }"
    $noShadow = Get-IdleEnvelopeFromText -Text $noShadowCss
    $emptyEnvelope = Get-IdleEnvelopeFromText -Text ''
    $envelopeOk = $synEnvelope.Ok -and ($synEnvelope.BobPx -eq 3) -and ($synEnvelope.GlowPx -eq 7) -and ($synEnvelope.EnvelopePx -eq 10) -and
        ($noGlow.Ok -eq $false) -and ($noGlow.Error -eq 'idle-envelope-not-found') -and
        ($noShadow.Ok -eq $false) -and ($noShadow.Error -eq 'idle-envelope-not-found') -and
        ($emptyEnvelope.Ok -eq $false) -and
        $realEnvelope.Ok -and ($realEnvelope.EnvelopePx -eq $contract.IdleEnvelopePx) -and
        ($contract.RestAwayWidth -eq ($contract.AwayWidth + (2 * $realEnvelope.EnvelopePx))) -and
        ($contract.RestAwayHeight -eq ($contract.AwayHeight + (2 * $realEnvelope.EnvelopePx))) -and
        ($contract.RestHomeWidth -eq ($contract.HomeWidth + (2 * $realEnvelope.EnvelopePx))) -and
        ($contract.RestHomeHeight -eq ($contract.HomeHeight + (2 * $realEnvelope.EnvelopePx)))
    Add-ControlResult -Number 16 -Ok $envelopeOk -PassText ('idle-envelope derivation: synthetic 3+7=10; real tree envelope=' + $realEnvelope.BobPx + '+' + $realEnvelope.GlowPx + '=' + $realEnvelope.EnvelopePx + ' -> rest away ' + $contract.RestAwayWidth + 'x' + $contract.RestAwayHeight + ' home ' + $contract.RestHomeWidth + 'x' + $contract.RestHomeHeight + '; missing keyframe / unparseable blur / empty text refused by name - non-vacuous (not hardcoded)') -FailText ('idle-envelope control red: syn=[' + $synEnvelope.Ok + ' ' + $synEnvelope.BobPx + '+' + $synEnvelope.GlowPx + '=' + $synEnvelope.EnvelopePx + '] noGlow=[' + $noGlow.Ok + ' ' + $noGlow.Error + '] noShadow=[' + $noShadow.Ok + ' ' + $noShadow.Error + '] empty=[' + $emptyEnvelope.Ok + '] real=[' + $realEnvelope.Ok + ' ' + $realEnvelope.EnvelopePx + ' err=' + $realEnvelope.Error + '] contract=[' + $contract.IdleEnvelopePx + ' restAway=' + $contract.RestAwayWidth + 'x' + $contract.RestAwayHeight + ']')

    # 17. ROUND-4 DECLARED-FOOTPRINT REST-CONTROL POSITIVE (G-522 / G-509): the
    #     correctly-timed cycle PLUS a rest beat confined inside ONE declared
    #     avatar footprint window - the 10x10 marker shifted 1 px in the pre band
    #     (t=-100) and in the settled band (t=1800) -> diff 20 px >= floor 16,
    #     changed-pixel bbox 11x10 - reads CONTROL_PRE=ok / CONTROL_SETTLED=ok
    #     when the footprint window accepts 11x10, and every other clause stays
    #     green. Proves the relaxation is deliberate and bounded (not < floor).
    $restBeatFrames = New-SyntheticMotionFrames -Plan $synPlan -Mode 'correct800'
    $solid64 = [QaMotion.Diff]::NewSolidFrame(64, 64, [byte]16, [byte]16, [byte]16)
    for ($i = 0; $i -lt $restBeatFrames.Count; $i++) {
        $tt = [double]$restBeatFrames[$i].T
        if (([Math]::Abs($tt - (-100.0)) -lt 0.0001) -or ([Math]::Abs($tt - 1800.0) -lt 0.0001)) {
            $ph = Get-SyntheticPhase -T $tt -Mode 'correct800' -Plan $synPlan
            $bx = 4 + (($ph % 20) * 2) + 1
            $by = 4 + (($ph % 20) * 1)
            $restBeatFrames[$i].Data = [QaMotion.Diff]::WithBlock($solid64, 64, 64, $bx, $by, 10, 10, [byte]220, [byte]140, [byte]40)
        }
    }
    $evalConfinedBeat = Invoke-MotionEvaluate -Plan $synPlan -FloorPx $synFloor -Frames $restBeatFrames -RestFootprintW 11 -RestFootprintH 10
    $restBeatConfinedOk = $true
    foreach ($p in @($evalConfinedBeat.Pairs)) {
        if ((([string]$p.Band -eq 'pre') -or ([string]$p.Band -eq 'settled')) -and ([int]$p.DiffPx -ge $synFloor)) {
            if (-not [bool]$p.Confined) { $restBeatConfinedOk = $false }
        }
    }
    $confinedBeatOk = $evalConfinedBeat.Ok -and
        ($evalConfinedBeat.PreControl -eq 'ok') -and ($evalConfinedBeat.SettledControl -eq 'ok') -and
        ($evalConfinedBeat.PreMaxDiffPx -ge $synFloor) -and ($evalConfinedBeat.SettledMaxDiffPx -ge $synFloor) -and
        ($evalConfinedBeat.PreMaxBBoxW -eq 11) -and ($evalConfinedBeat.PreMaxBBoxH -eq 10) -and
        ($evalConfinedBeat.SettledMaxBBoxW -eq 11) -and ($evalConfinedBeat.SettledMaxBBoxH -eq 10) -and
        ($evalConfinedBeat.OutMidMinDiffPx -ge $synFloor) -and ($evalConfinedBeat.InMidMinDiffPx -ge $synFloor) -and
        $restBeatConfinedOk
    Add-ControlResult -Number 17 -Ok $confinedBeatOk -PassText ('declared-footprint rest control: confined rest beats (pre diff=' + $evalConfinedBeat.PreMaxDiffPx + ' bbox=' + $evalConfinedBeat.PreMaxBBoxW + 'x' + $evalConfinedBeat.PreMaxBBoxH + ', settled diff=' + $evalConfinedBeat.SettledMaxDiffPx + ' bbox=' + $evalConfinedBeat.SettledMaxBBoxW + 'x' + $evalConfinedBeat.SettledMaxBBoxH + ') inside the 11x10 footprint read CONTROL_PRE=' + $evalConfinedBeat.PreControl + ' CONTROL_SETTLED=' + $evalConfinedBeat.SettledControl + ' and PASS (mid bands stay >= floor ' + $synFloor + ') - positive boundary') -FailText ('confined-rest-beat positive control red: ok=' + $evalConfinedBeat.Ok + ' pre=' + $evalConfinedBeat.PreControl + '(diff ' + $evalConfinedBeat.PreMaxDiffPx + ' bbox ' + $evalConfinedBeat.PreMaxBBoxW + 'x' + $evalConfinedBeat.PreMaxBBoxH + ') settled=' + $evalConfinedBeat.SettledControl + '(diff ' + $evalConfinedBeat.SettledMaxDiffPx + ' bbox ' + $evalConfinedBeat.SettledMaxBBoxW + 'x' + $evalConfinedBeat.SettledMaxBBoxH + ') outMid=' + $evalConfinedBeat.OutMidMinDiffPx + ' inMid=' + $evalConfinedBeat.InMidMinDiffPx + ' confined=' + $restBeatConfinedOk + ' reasons=[' + (@($evalConfinedBeat.Reasons) -join ',') + ']')

    # 18. ROUND-4 DECLARED-FOOTPRINT REST-CONTROL NEGATIVE / FALSIFIABILITY
    #     (G-509): the SAME frames with a footprint window SMALLER than the
    #     changed-pixel bbox (10x10 < 11x10) redden pre-gesture-control-violated
    #     AND settled-control-violated while the mid-band gates stay green - the
    #     rest bands only relax motion CONFINED to one declared avatar footprint
    #     window, never an unconfined >= floor beat.
    $evalUnconfinedBeat = Invoke-MotionEvaluate -Plan $synPlan -FloorPx $synFloor -Frames $restBeatFrames -RestFootprintW 10 -RestFootprintH 10
    $unconfinedViolatedPairs = 0
    foreach ($p in @($evalUnconfinedBeat.Pairs)) {
        if ((([string]$p.Band -eq 'pre') -or ([string]$p.Band -eq 'settled')) -and ([int]$p.DiffPx -ge $synFloor) -and (-not [bool]$p.Confined)) {
            $unconfinedViolatedPairs++
        }
    }
    $unconfinedBeatOk = (-not $evalUnconfinedBeat.Ok) -and
        ($evalUnconfinedBeat.PreControl -eq 'violated') -and (Test-HasReason -Reasons $evalUnconfinedBeat.Reasons -Code 'pre-gesture-control-violated') -and
        ($evalUnconfinedBeat.SettledControl -eq 'violated') -and (Test-HasReason -Reasons $evalUnconfinedBeat.Reasons -Code 'settled-control-violated') -and
        (-not (Test-HasReason -Reasons $evalUnconfinedBeat.Reasons -Code 'out-mid-band-below-floor')) -and
        (-not (Test-HasReason -Reasons $evalUnconfinedBeat.Reasons -Code 'in-mid-band-below-floor')) -and
        ($unconfinedViolatedPairs -ge 2) -and
        $evalConfinedBeat.Ok
    Add-ControlResult -Number 18 -Ok $unconfinedBeatOk -PassText ('declared-footprint rest control NEGATIVE: the same ' + $unconfinedViolatedPairs + ' rest-band pairs (diff >= ' + $synFloor + ', bbox 11x10) under a 10x10 footprint redden pre-gesture-control-violated + settled-control-violated with mid bands still green - the relaxation is bounded to one declared footprint window') -FailText ('unconfined-rest-beat negative control red: ok=' + $evalUnconfinedBeat.Ok + ' pre=' + $evalUnconfinedBeat.PreControl + ' settled=' + $evalUnconfinedBeat.SettledControl + ' violatedPairs=' + $unconfinedViolatedPairs + ' confinedBeatOk=' + $evalConfinedBeat.Ok + ' reasons=[' + (@($evalUnconfinedBeat.Reasons) -join ',') + ']')

    if ($script:stFailed -eq 0) {
        Write-Output ('SELFTEST: PASS (' + $script:stPassed + ' controls passed)')
        exit 0
    }
    Write-Output ('SELFTEST: FAIL (' + $script:stFailed + ' control(s) reddened, ' + $script:stPassed + ' passed)')
    exit 2
}

# Repo path override used only by the self-test's product-constant control (the
# caller's -RepoRoot). Declared as a script variable so the hermetic self-test reads
# the same tree the run would.
$RepoPathOverride = $RepoRoot

if ($SelfTest -or $Action -eq 'SelfTest') {
    Invoke-SelfTest
}

if ($Action -ne 'Capture') {
    Write-Refusal 'action-unknown' ('-Action must be Capture or SelfTest; got [' + $Action + ']')
}

# ---------------------------------------------------------------------------
# Action: Capture
# ---------------------------------------------------------------------------

$argError = Get-CaptureArgumentError -WindowLabelValue $WindowLabel -TagValue $Tag -OutDirValue $OutDir -BoxValue $Box -TitleMatchValue $TitleMatch -ClassMatchValue $ClassMatch -XValue $X -YValue $Y
if ($argError -ne '') { Write-Refusal $argError 'the capture request was refused before any bridge contact or gesture' }

$boxLabel = $Box.Trim().ToLowerInvariant()
$repoRootResolved = Resolve-RepoRoot -ExplicitPath $RepoRoot
$contract = Get-ProductMotionContract -Root $repoRootResolved
if (-not $contract.Ok) {
    Write-Refusal $contract.Error ('the product motion contract could not be read from the served tree at ' + $repoRootResolved)
}
$plan = Get-MotionPlan -Contract $contract
$idleEnvelopePx = [int]$contract.IdleEnvelopePx
if ($boxLabel -eq 'home') {
    $boxW = [int]$contract.HomeWidth
    $boxH = [int]$contract.HomeHeight
    $floorPx = [int]$contract.FloorHomePx
    $restFootprintW = [int]$contract.RestHomeWidth
    $restFootprintH = [int]$contract.RestHomeHeight
} else {
    $boxW = [int]$contract.AwayWidth
    $boxH = [int]$contract.AwayHeight
    $floorPx = [int]$contract.FloorAwayPx
    $restFootprintW = [int]$contract.RestAwayWidth
    $restFootprintH = [int]$contract.RestAwayHeight
}

$portInfo = Resolve-BridgePort -ManifestPath $Manifest -ExplicitPort $Port
if (-not $portInfo.Ok) { Write-Refusal $portInfo.Error 'the bridge port could not be resolved' }
$wsUrl = 'ws://' + $BridgeHost + ':' + [int]$portInfo.Port

$target = Resolve-TargetWindow -ProcessNameValue $ProcessName -ProcessIdValue $ProcessId -TitleMatchValue $TitleMatch -ClassMatchValue $ClassMatch
Write-Output ('WINDOW_CANDIDATES=' + @($target.Candidates).Count)
foreach ($cand in @($target.Candidates)) {
    Write-Output ('WINDOW_CANDIDATE pid=' + $cand.Pid + ' hwnd=0x' + ([int64]$cand.Handle).ToString('X') + ' title=[' + (ConvertTo-ReceiptValue ([string]$cand.Title)) + '] class=[' + ([string]$cand.Class) + '] rect=' + $cand.Left + ',' + $cand.Top + ',' + $cand.Width + ',' + $cand.Height + ' minimized=' + $cand.Minimized)
}
if (-not $target.Ok) { Write-Refusal $target.Error $target.State }
if ($target.Minimized) { Write-Refusal 'target-minimized' ('the resolved target window (hwnd=0x' + ([int64]$target.Handle).ToString('X') + ') is minimized, so a click at its rect cannot land in it') }
if (($target.Width -le 0) -or ($target.Height -le 0)) { Write-Refusal 'target-rect-unreadable' 'GetWindowRect reported a non-positive target rect' }

$haveX = -not [string]::IsNullOrWhiteSpace($X)
if ($haveX) {
    $screenX = [int]$X.Trim()
    $screenY = [int]$Y.Trim()
} else {
    $screenX = [int]($target.Left + [Math]::Floor($target.Width / 2.0))
    $screenY = [int]($target.Top + [Math]::Floor($target.Height / 2.0))
}
if (($screenX -lt $target.Left) -or ($screenX -ge ($target.Left + $target.Width)) -or ($screenY -lt $target.Top) -or ($screenY -ge ($target.Top + $target.Height))) {
    Write-Refusal 'point-outside-target' ('the gesture point ' + $screenX + ',' + $screenY + ' is outside the resolved target rect ' + $target.Left + ',' + $target.Top + ',' + $target.Width + ',' + $target.Height)
}

$consoleHidden = 'skipped (keep-console)'
if (-not $KeepConsole) {
    $consoleWindow = [QaMotion.Win]::GetConsoleWindow()
    $consoleHandle = [int64]$consoleWindow
    if ($consoleHandle -ne 0) {
        [void][QaMotion.Win]::ShowWindow($consoleWindow, 0)
        $consoleHidden = 'hidden'
    } else {
        $consoleHidden = 'no-console'
    }
}
Write-Output ('CONSOLE_HIDDEN=' + $consoleHidden)
Start-Sleep -Milliseconds ([Math]::Max(0, $PostHideWaitMs))

try {
    if (-not (Test-Path -LiteralPath $OutDir -PathType Container)) {
        New-Item -ItemType Directory -Path $OutDir -Force | Out-Null
    }
} catch {
    Write-Refusal ('outdir-unwritable: ' + $_.Exception.Message) ('the output directory ' + $OutDir + ' could not be created')
}
$outDirResolved = (Resolve-Path -LiteralPath $OutDir).Path
$utcStamp = [DateTime]::UtcNow.ToString('yyyyMMddTHHmmssZ')
$receiptPath = Join-Path $outDirResolved ($Tag + '-receipt-' + $utcStamp + '.txt')

$sw = [System.Diagnostics.Stopwatch]::StartNew()
$frames = New-Object System.Collections.ArrayList

# Pre-gesture frames: -200 ms, -100 ms, 0 ms schedule (each response received BEFORE
# the gesture, so every pre-gesture frame has a negative T).
$preFrameCount = [int][Math]::Floor([double]$plan.PreRollMs / [double]$plan.FrameIntervalMs) + 1
for ($i = 0; $i -lt $preFrameCount; $i++) {
    $targetElapsed = [double]($i * $plan.FrameIntervalMs)
    while ($sw.Elapsed.TotalMilliseconds -lt $targetElapsed) { Start-Sleep -Milliseconds 5 }
    $reqMs = $sw.Elapsed.TotalMilliseconds
    $frame = Get-NativeFrame -WsUrl $wsUrl -Label $WindowLabel -CommandTimeoutMs $TimeoutMs
    $recMs = $sw.Elapsed.TotalMilliseconds
    if (-not $frame.Ok) {
        Write-Refusal ('bridge-capture-failed: ' + $frame.Error) 'a pre-gesture frame capture failed, so NO gesture was sent'
    }
    [void]$frames.Add(@{
        Index = $frames.Count + 1
        RequestMs = [double]$reqMs
        ReceivedMs = [double]$recMs
        T = 0.0
        Bytes = $frame.Bytes
        Width = [int]$frame.Decoded.Width
        Height = [int]$frame.Decoded.Height
        Data = $frame.Decoded.Data
        Path = ''
    })
}
Start-Sleep -Milliseconds 30

$gesture = Invoke-AllowedTeleportGesture -ScreenX $screenX -ScreenY $screenY -TargetHandle $target.Handle
$gestureMs = $sw.Elapsed.TotalMilliseconds
if (-not $gesture.Ok) {
    $hitTitle = ''
    if ($gesture.Root -ne [System.IntPtr]::Zero) {
        $sbTitle = New-Object System.Text.StringBuilder 512
        [void][QaMotion.Win]::GetWindowTextW($gesture.Root, $sbTitle, $sbTitle.Capacity)
        $hitTitle = $sbTitle.ToString()
    }
    Write-Refusal $gesture.Error ('the Ctrl+right-click gesture could not be sent (pointOnTarget=false root=0x' + ([int64]$gesture.Root).ToString('X') + ' rootTitle=[' + (ConvertTo-ReceiptValue $hitTitle) + '] cursorRestored=' + $gesture.CursorRestored + ')')
}

$postCount = 0
$escapeSent = $false
$escapeAtMs = 0.0
$escapeSentEvents = 0
$escapeForeground = $false
for ($off = [int]$plan.FrameIntervalMs; $off -le [int]$plan.CycleCoverMs; $off += [int]$plan.FrameIntervalMs) {
    $targetElapsed = $gestureMs + [double]$off
    while ($sw.Elapsed.TotalMilliseconds -lt $targetElapsed) { Start-Sleep -Milliseconds 5 }
    $reqMs = $sw.Elapsed.TotalMilliseconds
    $frame = Get-NativeFrame -WsUrl $wsUrl -Label $WindowLabel -CommandTimeoutMs $TimeoutMs
    $recMs = $sw.Elapsed.TotalMilliseconds
    if (-not $frame.Ok) {
        Write-FailedDrive ('bridge-capture-failed: ' + $frame.Error) ('a post-gesture frame capture failed at offset ' + $off + ' ms after the gesture was sent; the run is incomplete')
    }
    $postCount++
    [void]$frames.Add(@{
        Index = $frames.Count + 1
        RequestMs = [double]$reqMs
        ReceivedMs = [double]$recMs
        T = 0.0
        Bytes = $frame.Bytes
        Width = [int]$frame.Decoded.Width
        Height = [int]$frame.Decoded.Height
        Data = $frame.Decoded.Data
        Path = ''
    })
    # Post-settle composer-close Escape: after the first frame captured at/after
    # `EscapeAfterMs` (= CycleEndMs + 100, the composer auto-opened at CycleEndMs)
    # completes, send ONE Escape to the focused field, then wait EscapeSettleMs so
    # the NEXT capture is wholly in the declared composer-closed rest state. The
    # frame just captured is the last open-state frame; the pair to the next frame
    # spans BOX_CLOSE_AT_MS and is classed `other`.
    if ((-not $escapeSent) -and ([double]$off -ge [double]$plan.EscapeAfterMs)) {
        $escapeResult = Invoke-ComposerCloseEscape -TargetHandle $target.Handle
        $escapeAtMs = $sw.Elapsed.TotalMilliseconds - $gestureMs
        if (-not $escapeResult.Ok) {
            Write-FailedDrive $escapeResult.Error ('the post-settle composer-close Escape could not be sent at ' + $off + ' ms (escapeAtMs=' + (Format-Number1 -Value $escapeAtMs) + '); the declared composer-closed capture state is missing')
        }
        $escapeSent = $true
        $escapeSentEvents = [int]$escapeResult.Sent
        $escapeForeground = [bool]$escapeResult.ForegroundIsTarget
        if ([int]$plan.EscapeSettleMs -gt 0) { Start-Sleep -Milliseconds ([int]$plan.EscapeSettleMs) }
    }
}
if (-not $escapeSent) {
    Write-FailedDrive 'escape-not-scheduled' ('the capture window ended at ' + $plan.CycleCoverMs + ' ms before the Escape schedule ' + $plan.EscapeAfterMs + ' ms; the declared composer-closed capture state is missing')
}

# Frame timestamps relative to the gesture epoch (midpoint of request/receive).
for ($i = 0; $i -lt $frames.Count; $i++) {
    $fr = $frames[$i]
    $fr.T = (($fr.RequestMs + $fr.ReceivedMs) / 2.0) - $gestureMs
    $name = ('{0}-frame-{1:d2}.png' -f $Tag, [int]$fr.Index)
    $path = Join-Path $outDirResolved $name
    try { [System.IO.File]::WriteAllBytes($path, [byte[]]$fr.Bytes) } catch {
        Write-FailedDrive ('frame-write-failed: ' + $_.Exception.Message) ('the PNG for frame ' + $fr.Index + ' could not be written to ' + $path)
    }
    $fr.Path = $path
}

$frameArray = $frames.ToArray()
$eval = Invoke-MotionEvaluate -Plan $plan -FloorPx $floorPx -Frames $frameArray -BoxCloseAtMs $escapeAtMs -RestFootprintW $restFootprintW -RestFootprintH $restFootprintH
$verdict = 'FAIL'
$resultToken = 'METRIC_FAIL'
if ($eval.Ok) { $verdict = 'PASS'; $resultToken = 'OK' }

$selectorText = 'title=[' + $TitleMatch + '] class=[' + $ClassMatch + ']'
$constantsSource = $contract.ClipsPath + '; ' + $contract.SizesPath + '; ' + $contract.CompanionEntityPath + '; ' + $contract.IdleCssPath
$run = @{
    Action = 'Capture'
    WindowLabel = $WindowLabel
    WindowSelector = $selectorText
    TargetPid = [int]$target.Pid
    TargetTitle = [string]$target.Title
    TargetClass = [string]$target.Class
    TargetRect = ([string]$target.Left + ',' + [string]$target.Top + ',' + [string]$target.Width + ',' + [string]$target.Height)
    GesturePoint = ([string]$screenX + ',' + [string]$screenY)
    GestureSent = [bool]$gesture.Ok
    GestureSentEvents = [int]$gesture.Sent
    ForegroundIsTarget = [bool]$gesture.ForegroundIsTarget
    CursorRestored = [bool]$gesture.CursorRestored
    ConsoleHidden = $consoleHidden
    CaptureState = 'composer-closed'
    EscapeSent = [bool]$escapeSent
    EscapeSentEvents = [int]$escapeSentEvents
    EscapeForegroundIsTarget = [bool]$escapeForeground
    BoxOpenAtMs = [double]$plan.CycleEndMs
    BoxCloseAtMs = [double]$escapeAtMs
    ConstantsSource = $constantsSource
    Contract = $contract
    Plan = $plan
    Box = $boxLabel
    BoxW = $boxW
    BoxH = $boxH
    FloorPx = $floorPx
    RestFootprintW = $restFootprintW
    RestFootprintH = $restFootprintH
    WsUrl = $wsUrl
    OutDir = $outDirResolved
    ReceiptPath = $receiptPath
    Frames = $frameArray
    Evaluation = $eval
    Verdict = $verdict
    Result = $resultToken
}

$receiptLines = @(Format-MotionReceiptLines -Run $run)
try {
    [System.IO.File]::WriteAllText($receiptPath, ($receiptLines -join [Environment]::NewLine), (New-Object System.Text.UTF8Encoding($false)))
} catch {
    Write-FailedDrive ('receipt-write-failed: ' + $_.Exception.Message) ('the timestamped receipt could not be written to ' + $receiptPath)
}
foreach ($line in $receiptLines) { Write-Output $line }
if ($eval.Ok) { exit 0 }
exit 4
