#!/usr/bin/env pwsh
<#
.SYNOPSIS
  Read a native window's accessibility (UIA) text tree as evidence: window list,
  node names, control types and bounding rectangles. READ-ONLY.

.DESCRIPTION
  The tester and auditor can reach the `main` webview through the `tauri_webview_*`
  tools, but a child window (an `installed-*` / `app-*` window, a native dialog)
  is NOT reachable that way -- those calls time out against a perfectly healthy
  child. The sanctioned instrument for a child is a NATIVE read: the window's own
  accessibility tree. Before this script, every round re-implemented that read as
  a fresh probe under `.opencode/tmp/<issue>/` (band geometry, band text, marker
  presence, scroll position, titles/UTF-8), which is the G-110 pattern: the same
  deterministic read improvised per row.

  This is that read, committed once. It is a FAITHFUL reader and nothing more: it
  reports what the accessibility tree says and applies no interpretation. In
  particular it does not "find the band" or "check the marker" -- the caller names
  a window and a depth budget, and gets the nodes back.

  WHAT IT IS NOT
  --------------
  This is NOT an automation client. It performs no click, no keystroke, no focus
  change, no scroll and no drag, and it invokes no pattern on any element. It
  only enumerates windows and reads element properties. There is deliberately no
  verb for driving a window -- a capability that drives input is refused (the
  #3244 refusal), and the sanctioned drivers are `tauri_webview_*` for the main
  window and the app's own UI controls for a child. The harness pins the absence
  of every input-driving API in this file, so a later convenience edit cannot add
  one silently.

  A NOTE ON SUBSTRING MATCHING (so a reading is not misread)
  ---------------------------------------------------------
  `-Contains` and `-TitleLike` are SUBSTRING matches. A probe that tests
  `Contains 'Dev'` reports True on a window whose text is `Development`, and that
  is a property of the match, not evidence of a second vocabulary. When the claim
  is about a whole word or a position, assert it in the caller (an exact equality
  on the node name, or a `starts with`) rather than relying on this filter.

.PARAMETER List
  Enumerate top-level windows (pid, process name, title). Always prints
  `WINDOWS=<n>`.

.PARAMETER TitleLike
  Substring filter on the window title (case-insensitive). Repeatable. Selects the
  window(s) whose accessibility tree is then read.

.PARAMETER ProcessId
  Select by process id instead of title. Useful when a title contains characters
  that are awkward to pass through a sandboxed shell. (Named `-ProcessId`, not
  `-Pid`: `$PID` is a read-only PowerShell automatic variable and binding a
  parameter to it throws.)

.PARAMETER MaxDepth
  Depth bound for the descendant walk (default 8). The root window is depth 0.

.PARAMETER MaxNodes
  Node cap for the walk (default 400). Every element costs an out-of-process COM
  call, so an unbounded walk on a large tree is a hang.

.PARAMETER NamesOnly
  Emit `depth<TAB>controlType<TAB>name` only (no bounds). Use when the claim is
  about presence or text and geometry is irrelevant.

.PARAMETER RequireOffscreen
  Include offscreen elements (default: included, and flagged `offscreen=1`).
  Pass `-HideOffscreen` to drop them instead.

.EXAMPLE
  powershell -File .opencode/scripts/window-a11y.ps1 -List

.EXAMPLE
  powershell -File .opencode/scripts/window-a11y.ps1 -TitleLike "QA3146" -NamesOnly
  # -> WINDOW="Development - QA3146 No Capabilities" pid=25580
  #    0<TAB>Window<TAB>Development - QA3146 No Capabilities
  #    1<TAB>Group<TAB>Installed application
  #    ...
  #    NODES=19 TRUNCATED=0

.EXAMPLE
  powershell -File .opencode/scripts/window-a11y.ps1 -ProcessId 25580 -MaxNodes 800

.NOTES
  Exit codes: 0 = read completed (including "no window matched" -- check
  MATCHED=0); 1 = the accessibility client is unavailable or the read failed;
  2 = refused by this wrapper (bad arguments); 3 = -SelfTest failure.
  ASCII-only source (G-315). PowerShell 5.1 standard library + the .NET framework
  UIAutomationClient assembly.
#>
param(
  [switch]$List,
  [string[]]$TitleLike = @(),
  [int]$ProcessId = 0,
  [int]$MaxDepth = 8,
  [int]$MaxNodes = 400,
  [switch]$NamesOnly,
  [switch]$HideOffscreen,
  [switch]$SelfTest
)

$ErrorActionPreference = "Stop"

# ---------------------------------------------------------------------------
# Pure helpers (directly testable without a live window)
# ---------------------------------------------------------------------------

function Format-Node {
  # One output line per node. Tab-separated so a caller can split on a single
  # character without quoting rules, and so a name containing spaces or a pipe
  # cannot break the record.
  param(
    [int]$Depth,
    [string]$ControlType,
    [string]$Name,
    [double[]]$Bounds,
    [bool]$Offscreen,
    [switch]$NamesOnly
  )
  $safeName = ($Name -replace "[`t`r`n]", " ")
  $safeType = ($ControlType -replace "[`t`r`n]", " ")
  $flag = if ($Offscreen) { "offscreen=1" } else { "offscreen=0" }
  if ($NamesOnly) {
    return ("{0}`t{1}`t{2}`t{3}" -f $Depth, $safeType, $safeName, $flag)
  }
  $b = if ($null -eq $Bounds -or $Bounds.Count -lt 4) { "" } else {
    ("{0},{1},{2}x{3}" -f [int]$Bounds[0], [int]$Bounds[1], [int]$Bounds[2], [int]$Bounds[3])
  }
  return ("{0}`t{1}`t{2}`t{3}`t{4}" -f $Depth, $safeType, $safeName, $b, $flag)
}

function Test-TitleMatch {
  # Substring, case-insensitive. Empty filter matches everything.
  param([string]$Title, [string[]]$Filters)
  if ($null -eq $Filters -or $Filters.Count -eq 0) { return $true }
  foreach ($f in $Filters) {
    if ([string]::IsNullOrEmpty($f)) { continue }
    if ($Title.IndexOf($f, [System.StringComparison]::OrdinalIgnoreCase) -ge 0) { return $true }
  }
  return $false
}

function Test-WalkBudget {
  # Returns $true when the walk must stop. Pure: the loop's only stop predicate,
  # so the caps are unit-testable without an element tree.
  param([int]$Emitted, [int]$MaxNodes, [int]$Depth, [int]$MaxDepth)
  if ($Emitted -ge $MaxNodes) { return $true }
  if ($Depth -gt $MaxDepth) { return $true }
  return $false
}

# ---------------------------------------------------------------------------
# Native window enumeration (read-only P/Invoke)
# ---------------------------------------------------------------------------

if (-not ("FredoWindowRead" -as [type])) {
  Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

public static class FredoWindowRead
{
    private delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

    [DllImport("user32.dll")]
    private static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern int GetWindowTextW(IntPtr hWnd, StringBuilder lpString, int nMaxCount);

    [DllImport("user32.dll")]
    private static extern int GetWindowTextLengthW(IntPtr hWnd);

    [DllImport("user32.dll")]
    private static extern bool IsWindowVisible(IntPtr hWnd);

    [DllImport("user32.dll")]
    private static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);

    public class WindowInfo
    {
        public IntPtr Handle;
        public uint Pid;
        public string Title;
        public bool Visible;
    }

    // GetWindowTextW (the W entry point) is deliberate: the ANSI variant mangles
    // non-ASCII titles, which is exactly the UTF-8 claim a round reports on.
    public static List<WindowInfo> Enumerate()
    {
        var found = new List<WindowInfo>();
        EnumWindows(delegate(IntPtr hWnd, IntPtr lParam)
        {
            int len = GetWindowTextLengthW(hWnd);
            var sb = new StringBuilder(len + 2);
            GetWindowTextW(hWnd, sb, sb.Capacity);
            uint pid;
            GetWindowThreadProcessId(hWnd, out pid);
            var info = new WindowInfo();
            info.Handle = hWnd;
            info.Pid = pid;
            info.Title = sb.ToString();
            info.Visible = IsWindowVisible(hWnd);
            found.Add(info);
            return true;
        }, IntPtr.Zero);
        return found;
    }
}
'@ -ErrorAction Stop
}

function Get-UiaType {
  if (-not ("System.Windows.Automation.AutomationElement" -as [type])) {
    Add-Type -AssemblyName UIAutomationClient -ErrorAction Stop
    Add-Type -AssemblyName UIAutomationTypes -ErrorAction Stop
  }
}

# ---------------------------------------------------------------------------
# Self-test: pure logic + graceful capability probe. Never needs a live app.
# ---------------------------------------------------------------------------

function Invoke-SelfTest {
  $failures = @()

  # Format-Node: field order, tab separation, and no embedded newline leaking a
  # second record (a name with a newline must not forge a node line).
  $line = Format-Node -Depth 2 -ControlType "Text" -Name "Development build" -Bounds @(1, 38, 560, 24) -Offscreen $false
  $parts = $line -split "`t"
  if ($parts.Count -ne 5) { $failures += "Format-Node emitted $($parts.Count) fields, expected 5" }
  if ($parts[0] -ne "2") { $failures += "Format-Node depth is '$($parts[0])', expected 2" }
  if ($parts[1] -ne "Text") { $failures += "Format-Node control type is '$($parts[1])'" }
  if ($parts[2] -ne "Development build") { $failures += "Format-Node name is '$($parts[2])'" }
  if ($parts[3] -ne "1,38,560x24") { $failures += "Format-Node bounds are '$($parts[3])', expected 1,38,560x24" }
  if ($parts[4] -ne "offscreen=0") { $failures += "Format-Node offscreen flag is '$($parts[4])'" }

  $forged = Format-Node -Depth 0 -ControlType "Window" -Name "line1`nline2" -Bounds @(0, 0, 1, 1) -Offscreen $true
  if (($forged -split "`n").Count -ne 1) { $failures += "a newline in a name forged an extra output record" }
  if ($forged -notmatch "offscreen=1") { $failures += "offscreen flag not reported" }

  # NamesOnly drops the bounds field but keeps the flag.
  $short = Format-Node -Depth 1 -ControlType "Button" -Name "Turn off" -Bounds $null -Offscreen $false -NamesOnly
  if (($short -split "`t").Count -ne 4) { $failures += "NamesOnly emitted $((($short -split "`t").Count)) fields, expected 4" }

  # A null/empty bounds array must not throw (a form-less element reports none).
  $noBounds = Format-Node -Depth 0 -ControlType "Pane" -Name "x" -Bounds $null -Offscreen $false
  if (($noBounds -split "`t")[3] -ne "") { $failures += "a null bounds array did not render as an empty field" }

  # Test-TitleMatch: substring + case-insensitive, and the CONTROL that a
  # non-matching filter does not match (or the filter would select every window).
  if (-not (Test-TitleMatch -Title "Development - QA3146 No Capabilities" -Filters @("qa3146"))) {
    $failures += "TitleLike is not case-insensitive substring"
  }
  if (Test-TitleMatch -Title "QA3147 Valid" -Filters @("QA3146")) {
    $failures += "a non-matching TitleLike filter matched"
  }
  if (-not (Test-TitleMatch -Title "anything" -Filters @())) {
    $failures += "an empty filter must match (no selection constraint)"
  }
  # The G-520-shaped case this script cannot decide for the caller: 'Dev' matches
  # 'Development'. Asserted so the behaviour is documented by a test, not folklore.
  if (-not (Test-TitleMatch -Title "Development" -Filters @("Dev"))) {
    $failures += "substring semantics changed (Dev should match Development)"
  }

  # Walk budget: the caps must actually stop the walk, and the boundary is
  # inclusive of MaxDepth (the root is depth 0).
  if (-not (Test-WalkBudget -Emitted 400 -MaxNodes 400 -Depth 0 -MaxDepth 8)) { $failures += "node cap did not stop the walk" }
  if (Test-WalkBudget -Emitted 10 -MaxNodes 400 -Depth 0 -MaxDepth 8) { $failures += "walk stopped inside budget" }
  if (-not (Test-WalkBudget -Emitted 1 -MaxNodes 400 -Depth 9 -MaxDepth 8)) { $failures += "depth cap did not stop the walk" }
  if (Test-WalkBudget -Emitted 1 -MaxNodes 400 -Depth 8 -MaxDepth 8) { $failures += "depth cap fired one level early" }

  # Argument guards.
  if ($MaxDepth -lt 0) { $failures += "-MaxDepth must be >= 0" }
  if ($MaxNodes -lt 1) { $failures += "-MaxNodes must be >= 1" }

  # Capability probe: enumeration must load and run. An empty desktop is a PASS
  # (a headless agent host legitimately has no windows) -- a THROW is a failure.
  try {
    $probe = [FredoWindowRead]::Enumerate()
    if ($null -eq $probe) { $failures += "window enumeration returned null instead of a list" }
  } catch {
    $failures += ("window enumeration threw: " + $_.Exception.Message)
  }
  # UIA need not be present for -List; report it rather than failing, so -List
  # stays usable as a liveness instrument on a host without the UIA client.
  $uia = "present"
  try { Get-UiaType } catch { $uia = "absent" }

  if ($failures.Count -gt 0) {
    foreach ($f in $failures) { Write-Output ("SELFTEST FAIL: " + $f) }
    Write-Output "SELFTEST: FAIL"
    exit 3
  }
  Write-Output ("SELFTEST: PASS (format, filter, budget, guards; uia=" + $uia + ")")
  exit 0
}

if ($SelfTest) { Invoke-SelfTest }

if ($MaxDepth -lt 0) { Write-Output "ERROR: -MaxDepth must be >= 0."; exit 2 }
if ($MaxNodes -lt 1) { Write-Output "ERROR: -MaxNodes must be >= 1."; exit 2 }

# ---------------------------------------------------------------------------
# -List: top-level windows
# ---------------------------------------------------------------------------

try {
  $windows = [FredoWindowRead]::Enumerate()
} catch {
  Write-Output ("ERROR: window enumeration failed: " + $_.Exception.Message)
  exit 1
}

if ($List -or ($TitleLike.Count -eq 0 -and $ProcessId -eq 0)) {
  # With no selector the script lists and stops: reading every tree would be a
  # surprise, and the caller almost always wants to see the titles first.
  foreach ($w in $windows) {
    $procName = ""
    try { $procName = (Get-Process -Id ([int]$w.Pid) -ErrorAction Stop).ProcessName } catch { $procName = "?" }
    $vis = if ($w.Visible) { "visible" } else { "hidden" }
    Write-Output ("WINDOW`tpid={0}`t{1}`t{2}`t{3}" -f $w.Pid, $procName, $vis, ($w.Title -replace "[`t`r`n]", " "))
  }
  Write-Output ("WINDOWS=" + $windows.Count)
  if (-not $List) {
    Write-Output "HINT: pass -TitleLike <substring> or -ProcessId <n> to read a window's tree."
  }
  exit 0
}

Write-Output ("WINDOWS=" + $windows.Count)

# ---------------------------------------------------------------------------
# Selection
# ---------------------------------------------------------------------------

$selected = @()
foreach ($w in $windows) {
  if ($ProcessId -gt 0) {
    if ([int]$w.Pid -eq $ProcessId) { $selected += $w }
  } elseif (Test-TitleMatch -Title $w.Title -Filters $TitleLike) {
    $selected += $w
  }
}

Write-Output ("MATCHED=" + $selected.Count)
if ($selected.Count -eq 0) {
  # No match is NOT an error: "the window is not there" is itself an observation
  # (an absent surface, a window that never opened). The caller reads MATCHED=0.
  exit 0
}

try { Get-UiaType } catch {
  Write-Output ("ERROR: the UIAutomationClient assembly is unavailable: " + $_.Exception.Message)
  Write-Output "HINT: -List works without it; only the tree read needs it."
  exit 1
}

# ---------------------------------------------------------------------------
# Tree read
# ---------------------------------------------------------------------------

foreach ($w in $selected) {
  Write-Output ("WINDOW=" + ($w.Title -replace "[`t`r`n]", " ") + " pid=" + $w.Pid)
  $emitted = 0
  $truncated = 0
  try {
    $root = [System.Windows.Automation.AutomationElement]::FromHandle($w.Handle)
  } catch {
    Write-Output ("ERROR: automation element unavailable for pid " + $w.Pid + ": " + $_.Exception.Message)
    exit 1
  }
  if ($null -eq $root) {
    Write-Output ("ERROR: no automation element for pid " + $w.Pid)
    exit 1
  }

  # Iterative depth-first walk with an explicit stack: a recursive walk on a deep
  # tree risks the PowerShell call-depth limit, and the stack makes the budget the
  # only stop condition.
  $stack = New-Object System.Collections.Stack
  $stack.Push(@($root, 0))
  while ($stack.Count -gt 0) {
    $item = $stack.Pop()
    $el = $item[0]
    $depth = [int]$item[1]
    if (Test-WalkBudget -Emitted $emitted -MaxNodes $MaxNodes -Depth $depth -MaxDepth $MaxDepth) {
      $truncated = 1
      break
    }
    $name = ""
    $typeName = ""
    $off = $false
    $bounds = $null
    try {
      $name = [string]$el.Current.Name
      $typeName = [string]$el.Current.ControlType.ProgrammaticName -replace "^ControlType\.", ""
      $off = [bool]$el.Current.IsOffscreen
      if (-not $NamesOnly) {
        $r = $el.Current.BoundingRectangle
        if (-not [double]::IsInfinity($r.Width) -and -not [double]::IsNaN($r.Width)) {
          $bounds = @($r.X, $r.Y, $r.Width, $r.Height)
        }
      }
    } catch {
      # An element can vanish mid-walk (a re-render). Report the node as
      # unavailable rather than aborting the whole read.
      $typeName = "unavailable"
    }
    if ($HideOffscreen -and $off) { continue }
    Write-Output (Format-Node -Depth $depth -ControlType $typeName -Name $name -Bounds $bounds -Offscreen $off -NamesOnly:$NamesOnly)
    $emitted++

    # Children pushed in reverse so the emitted order matches visual order.
    try {
      $walker = [System.Windows.Automation.TreeWalker]::ControlViewWalker
      $kids = @()
      $child = $walker.GetFirstChild($el)
      while ($null -ne $child) {
        $kids += $child
        $child = $walker.GetNextSibling($child)
      }
      for ($i = $kids.Count - 1; $i -ge 0; $i--) {
        $stack.Push(@($kids[$i], $depth + 1))
      }
    } catch {
      # A tree that cannot report children is a leaf for our purposes.
    }
  }
  Write-Output ("NODES=" + $emitted + " TRUNCATED=" + $truncated)
}

exit 0
