<#
.SYNOPSIS
  Cross-file verbatim-prose predicate (Spec #3406, AC2).

  Reads ONE universe - the 11 governed role playbooks (references.md excluded
  by name from the governed set), the reference STORE itself, and every *.md
  under docs/agentic-pipeline/reference/ recursively - normalizes each file to
  a single whitespace-collapsed lower-case stream, and reports every window of
  VerbatimBlockChars characters that appears in TWO DISTINCT files.

  Why a WINDOW and not a paragraph: the defect this guard exists for is the same
  rule surviving in two homes after a move. A paragraph-granularity comparison
  passes whenever the surrounding prose differs, which is exactly how a moved
  rule keeps two homes.

  The bound is a RECORDED LITERAL ($Bounds.VerbatimBlockChars = 160). It is never
  derived from the tree at run time: a derived bound would read the offending
  text and pick a number that passes.

.PARAMETER Root
  The checkout to scan. Default: the checkout CONTAINING this script (two levels
  above $PSScriptRoot), so it scans the same tree in the repo root and in a
  .worktrees/<N> checkout. Members are read at
  <Root>/docs/agentic-pipeline/playbooks and <Root>/docs/agentic-pipeline/reference.

.PARAMETER SelfTest
  Run the 10 built-in controls and exit 0 when they pass.

.PARAMETER Baseline
  Delta mode (the amended AC2 shape). A committed, machine-readable baseline is a
  TAB-separated list of the regions recorded on a named tree, one per line:
      <fileA> <TAB> <fileB> <TAB> <ascii window>
  A run WITH -Baseline reports `new = current regions whose window is absent from
  the baseline` and exits 1 iff new > 0; a current region that IS a baseline region
  is RETENTION, not a failure. A run WITHOUT -Baseline is the absolute form (exit 1
  on any hit). A missing, empty or unreadable baseline exits 2: a delta reading with
  no baseline would call every hit new, or every hit clean, depending on the bug.

.EXITCODES
  0 = absolute mode: no window of VerbatimBlockChars characters appears in two
      distinct files. Delta mode: every current region is a baseline region
      (or -SelfTest clean)
  1 = at least one duplicated region (absolute), or at least one NEW region (delta)
  2 = fail-closed: an absent or unreadable member, an empty population, zero
      windows, a missing reference directory, or an absent/empty/unreadable
      baseline (the instrument could not judge; an abandoned scan must never read
      as a clean bill).
#>
[CmdletBinding()]
param(
  [string]$Root = "",
  [switch]$SelfTest,
  [string]$Baseline = ""
)
$ErrorActionPreference = 'Stop'

# ---------------------------------------------------------------------------
# THE BOUND - a recorded literal, never derived at run time.
# ---------------------------------------------------------------------------
$Bounds = @{ VerbatimBlockChars = 160 }
$Excluded = @('references.md')   # excluded from the GOVERNED set; still scanned as the store

# ---------------------------------------------------------------------------
# The scanner. A PowerShell character loop over ~3.4 MB of served text (the 11
# record reads plus a 2.5 MB store) at stride 1 is the wrong shape for a harness,
# so the normalization and the window pass live in ONE in-memory C# type. O(n)
# prefix hashes, one sort, adjacency scan; every candidate is confirmed by
# comparing the actual window text, so a hash collision can never be reported as
# a duplicate.
# ---------------------------------------------------------------------------
$scannerSource = @'
using System;
using System.Text;

public class PbDupScanner
{
    public struct Win : IComparable<Win>
    {
        public ulong H;
        public int F;
        public int O;
        public int CompareTo(Win other)
        {
            int c = H.CompareTo(other.H);
            if (c != 0) return c;
            c = F.CompareTo(other.F);
            if (c != 0) return c;
            return O.CompareTo(other.O);
        }
    }

    public static string Normalize(string s)
    {
        // 1. CRLF and lone CR -> LF, and strip the markdown delimiters that a
        //    re-wrap or a re-emphasis would otherwise defeat the predicate with.
        StringBuilder sb = new StringBuilder(s.Length);
        for (int i = 0; i < s.Length; i++)
        {
            char c = s[i];
            if (c == '\r')
            {
                sb.Append('\n');
                if (i + 1 < s.Length && s[i + 1] == '\n') i++;
                continue;
            }
            if (c == (char)96) continue; // backtick
            sb.Append(c);
        }
        string t = sb.ToString();
        t = t.Replace("**", "").Replace("__", "");
        // 2. Collapse every whitespace run to ONE space and trim both ends; a
        //    re-wrapped duplicate is therefore still one duplicate.
        StringBuilder o = new StringBuilder(t.Length);
        bool pendingWs = false;
        bool wroteAny = false;
        for (int i = 0; i < t.Length; i++)
        {
            char c = t[i];
            if (char.IsWhiteSpace(c)) { pendingWs = true; continue; }
            if (pendingWs && wroteAny) o.Append(' ');
            pendingWs = false;
            wroteAny = true;
            o.Append(c);
        }
        // 3. Ordinal-ish lowercase: the predicate must not depend on casing.
        return o.ToString().ToLowerInvariant();
    }

    public static string AsciiEscape(string s)
    {
        StringBuilder o = new StringBuilder(s.Length);
        for (int i = 0; i < s.Length; i++)
        {
            char c = s[i];
            if (c == '\n') { o.Append("\\n"); continue; }
            if (c == '\t') { o.Append("\\t"); continue; }
            if (c > 126 || c < 32) { o.Append('?'); continue; }
            o.Append(c);
        }
        return o.ToString();
    }

    // Returns the rendered "DUPLICATE ..." lines (one per merged region) and the
    // population counts through the out parameters.
    public static string[] Scan(string[] names, string[] texts, int width, out long chars, out long windows)
    {
        int n = names.Length;
        string[] norm = new string[n];
        ulong[][] prefix = new ulong[n][];
        chars = 0;
        windows = 0;
        ulong[] pow = new ulong[width + 1];
        pow[0] = 1;
        for (int i = 0; i < width; i++) pow[i + 1] = pow[i] * 131UL;

        for (int f = 0; f < n; f++)
        {
            norm[f] = Normalize(texts[f]);
            chars += norm[f].Length;
            int len = norm[f].Length;
            prefix[f] = new ulong[len + 1];
            prefix[f][0] = 0;
            for (int i = 0; i < len; i++) prefix[f][i + 1] = prefix[f][i] * 131UL + (ulong)norm[f][i];
            if (len >= width) windows += len - width + 1;
        }

        if (windows == 0) return new string[0];

        Win[] all = new Win[(int)windows];
        int k = 0;
        for (int f = 0; f < n; f++)
        {
            int len = norm[f].Length;
            if (len < width) continue;
            for (int o = 0; o <= len - width; o++)
            {
                Win w = new Win();
                w.H = prefix[f][o + width] - prefix[f][o] * pow[width];
                w.F = f;
                w.O = o;
                all[k++] = w;
            }
        }
        Array.Sort(all);

        System.Collections.Generic.List<int[]> cand = new System.Collections.Generic.List<int[]>();
        for (int i = 0; i + 1 < all.Length; i++)
        {
            if (all[i].H != all[i + 1].H) continue;
            if (all[i].F == all[i + 1].F) continue;
            int a = all[i].F, b = all[i + 1].F;
            int ao = all[i].O, bo = all[i + 1].O;
            // Confirm by TEXT: a hash collision must never be reported as a hit.
            if (string.CompareOrdinal(norm[a].Substring(ao, width), norm[b].Substring(bo, width)) != 0) continue;
            if (a > b || (a == b && ao > bo))
            {
                int tf = a; a = b; b = tf;
                int to = ao; ao = bo; bo = to;
            }
            cand.Add(new int[] { a, ao, b, bo });
        }
        if (cand.Count == 0) return new string[0];

        // Adjacency sorting needs a total order over the candidate tuples.
        cand.Sort(delegate (int[] x, int[] y)
        {
            if (x[0] != y[0]) return x[0].CompareTo(y[0]);
            if (x[1] != y[1]) return x[1].CompareTo(y[1]);
            if (x[2] != y[2]) return x[2].CompareTo(y[2]);
            return x[3].CompareTo(y[3]);
        });

        // Merge consecutive windows of the same file pair into ONE region, so a
        // planted 200-character block reports one hit rather than 41.
        System.Collections.Generic.List<int[]> regions = new System.Collections.Generic.List<int[]>();
        foreach (int[] c in cand)
        {
            bool merged = false;
            if (regions.Count > 0)
            {
                int[] last = regions[regions.Count - 1];
                if (last[0] == c[0] && last[2] == c[2] && c[1] == last[1] + 1 && c[3] == last[3] + 1)
                {
                    last[1] = c[1];
                    last[3] = c[3];
                    merged = true;
                }
            }
            if (!merged)
            {
                // [0]=file A, [1]=file A region start, [2]=file B, [3]=file B region start.
                int[] r = new int[4];
                r[0] = c[0]; r[1] = c[1]; r[2] = c[2]; r[3] = c[3];
                regions.Add(r);
            }
        }

        string[] outLines = new string[regions.Count];
        for (int i = 0; i < regions.Count; i++)
        {
            int[] r = regions[i];
            string win = norm[r[0]].Substring(r[1], width);
            outLines[i] = "DUPLICATE " + names[r[0]] + ":" + r[1].ToString() + " " + names[r[2]] + ":" + r[3].ToString() + " " + AsciiEscape(win);
        }
        return outLines;
    }
}
'@

if (-not ('PbDupScanner' -as [type])) {
  Add-Type -TypeDefinition $scannerSource -Language CSharp
}

# ---------------------------------------------------------------------------
# Comparison core. The report path and every -SelfTest control drive THIS one
# function, so a control reddens the same predicate the real tree is judged by.
# Returns { ExitCode; Lines; Hits; New; Files; Chars; Windows }.
# ---------------------------------------------------------------------------
function Get-DuplicationResult {
  param(
    [string]$Root,
    [int]$Width = 160,
    [string[]]$Excluded = @('references.md'),
    [string]$BaselinePath = ""
  )
  $lines = New-Object System.Collections.Generic.List[string]
  $lines.Add("ROOT=$Root")
  $problems = New-Object System.Collections.Generic.List[string]

  $playbookDir = Join-Path $Root 'docs/agentic-pipeline/playbooks'
  $referenceDir = Join-Path $Root 'docs/agentic-pipeline/reference'

  if (-not (Test-Path -LiteralPath $playbookDir)) {
    $problems.Add("playbook directory not found: $playbookDir")
  }
  # The reference directory is a MEMBER of the universe; its absence is a missing
  # home to scan, never a silent exemption (a scan over nothing is not a clean bill).
  if (-not (Test-Path -LiteralPath $referenceDir)) {
    $problems.Add("reference directory not found: $referenceDir")
  }

  $names = New-Object System.Collections.Generic.List[string]
  $texts = New-Object System.Collections.Generic.List[string]

  if (Test-Path -LiteralPath $playbookDir) {
    $onDisk = @(Get-ChildItem -LiteralPath $playbookDir -Filter '*.md' -File | Sort-Object -Property Name)
    if ($onDisk.Count -eq 0) {
      $problems.Add("no playbook files found in: $playbookDir")
    }
    $storeSeen = $false
    foreach ($f in $onDisk) {
      if (@($Excluded) -contains $f.Name) { $storeSeen = $true }
    }
    if (-not $storeSeen) {
      $problems.Add("the reference store is absent from the playbook directory: $(@($Excluded) -join ',') (a member of the universe cannot go silently missing)")
    }
    foreach ($f in $onDisk) {
      try {
        $t = [System.IO.File]::ReadAllText($f.FullName)
      } catch {
        $problems.Add("could not read file: $($f.Name) ($($_.Exception.Message))")
        continue
      }
      $names.Add('playbooks/' + $f.Name)
      $texts.Add($t)
    }
  }

  if (Test-Path -LiteralPath $referenceDir) {
    $refFiles = @(Get-ChildItem -LiteralPath $referenceDir -Recurse -Filter '*.md' -File | Sort-Object -Property FullName)
    foreach ($f in $refFiles) {
      try {
        $t = [System.IO.File]::ReadAllText($f.FullName)
      } catch {
        $problems.Add("could not read reference file: $($f.Name) ($($_.Exception.Message))")
        continue
      }
      $rel = $f.FullName.Substring($referenceDir.Length).TrimStart('\', '/')
      $names.Add('reference/' + ($rel -replace '\\', '/'))
      $texts.Add($t)
    }
  }

  if ($names.Count -eq 0) {
    $problems.Add("empty population: the universe yielded 0 readable file(s) (a zero population never reads as clean)")
  }

  # --- the baseline (delta mode). A delta reading is only as good as its baseline,
  # so an absent, empty or unreadable one FAILS CLOSED rather than reading as clean
  # or as all-new.
  $baselineWindows = $null
  if ($BaselinePath) {
    if (-not (Test-Path -LiteralPath $BaselinePath)) {
      $problems.Add("baseline not found: $BaselinePath (a delta reading with no baseline cannot be taken)")
    } else {
      try {
        $rawBase = [System.IO.File]::ReadAllLines((Resolve-Path -LiteralPath $BaselinePath).Path)
      } catch {
        $rawBase = $null
        $problems.Add("baseline unreadable: $BaselinePath ($($_.Exception.Message))")
      }
      if ($null -ne $rawBase) {
        $set = New-Object 'System.Collections.Generic.HashSet[string]'
        $badLines = 0
        foreach ($bl in $rawBase) {
          if ([string]::IsNullOrWhiteSpace($bl)) { continue }
          $parts = $bl -split "`t"
          if ($parts.Count -lt 3) { $badLines++; continue }
          [void]$set.Add([string]$parts[2])
        }
        if ($badLines -gt 0) {
          $problems.Add("baseline carries $badLines unparseable line(s) (expected <fileA> TAB <fileB> TAB <window>): $BaselinePath")
        }
        if ($set.Count -eq 0) {
          $problems.Add("baseline is empty: $BaselinePath (an empty baseline would call every hit new)")
        } else {
          $baselineWindows = $set
        }
      }
    }
  }

  if ($problems.Count -gt 0) {
    # The population line is still printed so a reader can see WHAT was reached.
    $lines.Add("POPULATION files=$($names.Count) chars=0 windows=0 excluded=$(@($Excluded) -join ',')")
    foreach ($p in $problems) { $lines.Add("PROBLEM: $p") }
    $lines.Add("RESULT: FAIL-CLOSED ($($problems.Count) problem(s))")
    return [pscustomobject]@{ ExitCode = 2; Lines = $lines; Hits = 0; New = 0; Files = $names.Count; Chars = 0; Windows = 0 }
  }

  $charsOut = 0L
  $windowsOut = 0L
  $dupLines = [PbDupScanner]::Scan($names.ToArray(), $texts.ToArray(), $Width, [ref]$charsOut, [ref]$windowsOut)

  $lines.Add("POPULATION files=$($names.Count) chars=$charsOut windows=$windowsOut excluded=$(@($Excluded) -join ',')")

  if ($windowsOut -eq 0) {
    $lines.Add("PROBLEM: zero windows of $Width characters were measurable (an empty scan is an instrument error, never a finding)")
    $lines.Add("RESULT: FAIL-CLOSED (1 problem(s))")
    return [pscustomobject]@{ ExitCode = 2; Lines = $lines; Hits = 0; New = 0; Files = $names.Count; Chars = $charsOut; Windows = $windowsOut }
  }

  # Split each rendered region into its two endpoints and its escaped window. The
  # window is the LAST field, so a `-split 4` keeps any spaces inside it intact.
  $newRegions = New-Object System.Collections.Generic.List[string]
  if ($null -ne $baselineWindows) {
    foreach ($d in $dupLines) {
      $parts = $d -split ' ', 4
      if ($parts.Count -lt 4) { $newRegions.Add($d); continue }
      if (-not $baselineWindows.Contains([string]$parts[3])) { $newRegions.Add($d) }
    }
  }

  if ($null -ne $baselineWindows) {
    $lines.Add("hits=$($dupLines.Count) new=$($newRegions.Count)")
  } else {
    $lines.Add("hits=$($dupLines.Count)")
  }
  foreach ($d in $dupLines) { $lines.Add($d) }
  foreach ($d in $newRegions) {
    $parts = $d -split ' ', 4
    $lines.Add("NEWREGION $($parts[0]) $($parts[1])")
  }

  if ($null -ne $baselineWindows) {
    if ($newRegions.Count -gt 0) {
      $lines.Add("RESULT: DUPLICATE (hits=$($dupLines.Count) new=$($newRegions.Count))")
      return [pscustomobject]@{ ExitCode = 1; Lines = $lines; Hits = $dupLines.Count; New = $newRegions.Count; Files = $names.Count; Chars = $charsOut; Windows = $windowsOut }
    }
    $lines.Add("RESULT: CLEAN (files=$($names.Count) windows=$windowsOut new=0)")
    return [pscustomobject]@{ ExitCode = 0; Lines = $lines; Hits = $dupLines.Count; New = 0; Files = $names.Count; Chars = $charsOut; Windows = $windowsOut }
  }

  if ($dupLines.Count -gt 0) {
    $lines.Add("RESULT: DUPLICATE (hits=$($dupLines.Count))")
    return [pscustomobject]@{ ExitCode = 1; Lines = $lines; Hits = $dupLines.Count; New = 0; Files = $names.Count; Chars = $charsOut; Windows = $windowsOut }
  }
  $lines.Add("RESULT: CLEAN (files=$($names.Count) windows=$windowsOut)")
  return [pscustomobject]@{ ExitCode = 0; Lines = $lines; Hits = 0; New = 0; Files = $names.Count; Chars = $charsOut; Windows = $windowsOut }
}

$realRoot = if ($Root) { (Resolve-Path -LiteralPath $Root).Path } else { Split-Path -Parent (Split-Path -Parent $PSScriptRoot) }

# ---------------------------------------------------------------------------
# Scratch-tree helpers for -SelfTest. Every control builds a SYNTHETIC universe
# under the temp directory: the predicate is driven in two worlds that differ in
# exactly one variable (the plant), so a control can never measure the shipped
# tree's own prose. C1 is therefore a pristine *universe*, not a copy of the
# shipped tree - a copy would make the control a reading of today's playbooks and
# redden for a reason the predicate did not decide.
# ---------------------------------------------------------------------------
function Get-SyntheticWords {
  param([int]$Length, [int]$Seed = 987654321)
  # Aperiodic ASCII words joined by single spaces, built by ASSEMBLY: the fixture
  # can never contain text the shipped tree carries, and no two windows repeat by
  # periodicity (a periodic fixture would create spurious duplicate offsets).
  # Every member of a synthetic universe gets its OWN seed, so the universe is
  # duplicate-free by construction and a C1 green means "no plant".
  $sb = New-Object System.Text.StringBuilder
  $x = $Seed
  while ($sb.Length -lt ($Length + 12)) {
    $x = ($x * 1103515245 + 12345) -band 0x7FFFFFFF
    $n = 3 + ($x % 5)
    for ($i = 0; $i -lt $n; $i++) {
      $x = ($x * 1103515245 + 12345) -band 0x7FFFFFFF
      $sb.Append([char](97 + ($x % 26))) | Out-Null
    }
    $sb.Append(' ') | Out-Null
  }
  $s = $sb.ToString()
  # Cut on a word boundary so the block never starts or ends mid-word.
  $cut = $s.Substring(0, $Length)
  $lastSpace = $cut.LastIndexOf(' ')
  if ($lastSpace -gt 0) { $cut = $cut.Substring(0, $lastSpace) }
  return $cut
}

function New-SyntheticDupTree {
  # Four members with DISTINCT text: three playbooks (one of them the store) and
  # one reference file. Each is longer than one window so the population is real.
  $root = Join-Path ([System.IO.Path]::GetTempPath()) ("fredo-dup-" + [Guid]::NewGuid().ToString('N'))
  $pd = Join-Path $root 'docs/agentic-pipeline/playbooks'
  $rd = Join-Path $root 'docs/agentic-pipeline/reference'
  New-Item -ItemType Directory -Path $pd -Force | Out-Null
  New-Item -ItemType Directory -Path $rd -Force | Out-Null
  Set-Content -LiteralPath (Join-Path $pd 'references.md') -Value ('store record: ' + (Get-SyntheticWords -Length 260 -Seed 11)) -Encoding ASCII
  Set-Content -LiteralPath (Join-Path $pd 'developer.md') -Value ('developer body: ' + (Get-SyntheticWords -Length 260 -Seed 22)) -Encoding ASCII
  Set-Content -LiteralPath (Join-Path $pd 'auditor.md') -Value ('auditor body: ' + (Get-SyntheticWords -Length 260 -Seed 33)) -Encoding ASCII
  Set-Content -LiteralPath (Join-Path $rd 'developer-guidance.md') -Value ('guidance body: ' + (Get-SyntheticWords -Length 260 -Seed 44)) -Encoding ASCII
  Set-Content -LiteralPath (Join-Path $rd 'auditor-guidance.md') -Value ('auditor expansion: ' + (Get-SyntheticWords -Length 260 -Seed 55)) -Encoding ASCII
  return $root
}

function Add-TextToFile {
  param([string]$Path, [string]$Text)
  [System.IO.File]::AppendAllText($Path, "`n" + $Text + "`n")
}

# Re-wrap a block at another column by turning a SPACE into a newline plus indent,
# so the whitespace-collapse arm is what has to put it back together.
function Get-RewrappedBlock {
  param([string]$Block)
  $mid = [int]($Block.Length / 2)
  $at = $Block.IndexOf(' ', $mid)
  if ($at -lt 0) { $at = $Block.IndexOf(' ') }
  if ($at -lt 0) { return $Block }
  return $Block.Substring(0, $at) + "`n      " + $Block.Substring($at + 1)
}

if ($SelfTest) {
  $script:fail = 0
  function Report-Control {
    param([int]$K, [string]$Name, [bool]$Pass, [string]$Detail)
    if ($Pass) {
      Write-Output ("CONTROL {0}/10 {1} PASS ({2})" -f $K, $Name, $Detail)
    } else {
      Write-Output ("CONTROL {0}/10 {1} FAIL ({2})" -f $K, $Name, $Detail)
      $script:fail++
    }
  }
  $w = [int]$Bounds.VerbatimBlockChars

  # C1 - a pristine synthetic universe passes (no plant, so no window is shared).
  try {
    $tree = New-SyntheticDupTree
    try {
      $r = Get-DuplicationResult -Root $tree -Width $w -Excluded $Excluded
      $text = $r.Lines -join "`n"
      $ok = ($r.ExitCode -eq 0) -and ($r.Hits -eq 0) -and ($text -match 'POPULATION files=\d+ chars=\d+ windows=\d+ excluded=references\.md') -and ($text -match 'RESULT: CLEAN \(files=\d+ windows=\d+\)')
      Report-Control -K 1 -Name 'pristine-tree' -Pass $ok -Detail ("exit=$($r.ExitCode) hits=$($r.Hits) files=$($r.Files)")
    } finally { Remove-Item -LiteralPath $tree -Recurse -Force -ErrorAction SilentlyContinue }
  } catch { Report-Control -K 1 -Name 'pristine-tree' -Pass $false -Detail ("error: $($_.Exception.Message)") }

  # C2 - a planted 200-character block in TWO files reddens, naming both.
  try {
    $tree = New-SyntheticDupTree
    try {
      $block = Get-SyntheticWords -Length 200
      $pd = Join-Path $tree 'docs/agentic-pipeline/playbooks'
      Add-TextToFile -Path (Join-Path $pd 'developer.md') -Text $block
      Add-TextToFile -Path (Join-Path $pd 'auditor.md') -Text $block
      $r = Get-DuplicationResult -Root $tree -Width $w -Excluded $Excluded
      $text = $r.Lines -join "`n"
      $ok = ($r.ExitCode -eq 1) -and ($r.Hits -eq 1) -and ($text -match 'DUPLICATE playbooks/auditor\.md:\d+ playbooks/developer\.md:\d+ ') -and ($text -match 'RESULT: DUPLICATE \(hits=1\)')
      Report-Control -K 2 -Name 'planted-two-files' -Pass $ok -Detail ("exit=$($r.ExitCode) hits=$($r.Hits)")
    } finally { Remove-Item -LiteralPath $tree -Recurse -Force -ErrorAction SilentlyContinue }
  } catch { Report-Control -K 2 -Name 'planted-two-files' -Pass $false -Detail ("error: $($_.Exception.Message)") }

  # C3 - a 159-character shared block PASSES: the bound is at 160, not "any shared phrase".
  try {
    $tree = New-SyntheticDupTree
    try {
      $block = Get-SyntheticWords -Length ($w - 1)
      $pd = Join-Path $tree 'docs/agentic-pipeline/playbooks'
      Add-TextToFile -Path (Join-Path $pd 'developer.md') -Text $block
      Add-TextToFile -Path (Join-Path $pd 'auditor.md') -Text $block
      $r = Get-DuplicationResult -Root $tree -Width $w -Excluded $Excluded
      $ok = ($r.ExitCode -eq 0) -and ($r.Hits -eq 0)
      Report-Control -K 3 -Name 'below-bound' -Pass $ok -Detail ("exit=$($r.ExitCode) hits=$($r.Hits)")
    } finally { Remove-Item -LiteralPath $tree -Recurse -Force -ErrorAction SilentlyContinue }
  } catch { Report-Control -K 3 -Name 'below-bound' -Pass $false -Detail ("error: $($_.Exception.Message)") }

  # C4 - the SAME 200 characters twice in ONE file passes: one home is one file,
  #      and a self-repeat is not a two-home duplication.
  try {
    $tree = New-SyntheticDupTree
    try {
      $block = Get-SyntheticWords -Length 200
      $pd = Join-Path $tree 'docs/agentic-pipeline/playbooks'
      Add-TextToFile -Path (Join-Path $pd 'developer.md') -Text $block
      Add-TextToFile -Path (Join-Path $pd 'developer.md') -Text $block
      $r = Get-DuplicationResult -Root $tree -Width $w -Excluded $Excluded
      $ok = ($r.ExitCode -eq 0) -and ($r.Hits -eq 0)
      Report-Control -K 4 -Name 'self-repeat' -Pass $ok -Detail ("exit=$($r.ExitCode) hits=$($r.Hits)")
    } finally { Remove-Item -LiteralPath $tree -Recurse -Force -ErrorAction SilentlyContinue }
  } catch { Report-Control -K 4 -Name 'self-repeat' -Pass $false -Detail ("error: $($_.Exception.Message)") }

  # C5 - the SAME 200 characters re-wrapped at another column still reddens: the
  #      normalization proof (a claim of normalization needs its own control).
  try {
    $tree = New-SyntheticDupTree
    try {
      $block = Get-SyntheticWords -Length 200
      $wrapped = Get-RewrappedBlock -Block $block
      $pd = Join-Path $tree 'docs/agentic-pipeline/playbooks'
      Add-TextToFile -Path (Join-Path $pd 'developer.md') -Text $block
      Add-TextToFile -Path (Join-Path $pd 'auditor.md') -Text $wrapped
      $r = Get-DuplicationResult -Root $tree -Width $w -Excluded $Excluded
      $ok = ($r.ExitCode -eq 1) -and ($r.Hits -ge 1)
      Report-Control -K 5 -Name 're-wrapped' -Pass $ok -Detail ("exit=$($r.ExitCode) hits=$($r.Hits)")
    } finally { Remove-Item -LiteralPath $tree -Recurse -Force -ErrorAction SilentlyContinue }
  } catch { Report-Control -K 5 -Name 're-wrapped' -Pass $false -Detail ("error: $($_.Exception.Message)") }

  # C6 - a duplicate between a PLAYBOOK and a REFERENCE file reddens.
  try {
    $tree = New-SyntheticDupTree
    try {
      $block = Get-SyntheticWords -Length 200
      $pd = Join-Path $tree 'docs/agentic-pipeline/playbooks'
      $rd = Join-Path $tree 'docs/agentic-pipeline/reference'
      Add-TextToFile -Path (Join-Path $pd 'developer.md') -Text $block
      Add-TextToFile -Path (Join-Path $rd 'developer-guidance.md') -Text $block
      $r = Get-DuplicationResult -Root $tree -Width $w -Excluded $Excluded
      $text = $r.Lines -join "`n"
      $ok = ($r.ExitCode -eq 1) -and ($text -match 'reference/developer-guidance\.md:\d+')
      Report-Control -K 6 -Name 'playbook-to-reference' -Pass $ok -Detail ("exit=$($r.ExitCode) hits=$($r.Hits)")
    } finally { Remove-Item -LiteralPath $tree -Recurse -Force -ErrorAction SilentlyContinue }
  } catch { Report-Control -K 6 -Name 'playbook-to-reference' -Pass $false -Detail ("error: $($_.Exception.Message)") }

  # C7 - a duplicate between a REFERENCE file and the STORE reddens: the store is
  #      a named home, not an exemption.
  try {
    $tree = New-SyntheticDupTree
    try {
      $block = Get-SyntheticWords -Length 200
      $pd = Join-Path $tree 'docs/agentic-pipeline/playbooks'
      $rd = Join-Path $tree 'docs/agentic-pipeline/reference'
      Add-TextToFile -Path (Join-Path $pd 'references.md') -Text $block
      Add-TextToFile -Path (Join-Path $rd 'auditor-guidance.md') -Text $block
      $r = Get-DuplicationResult -Root $tree -Width $w -Excluded $Excluded
      $text = $r.Lines -join "`n"
      $ok = ($r.ExitCode -eq 1) -and ($text -match 'DUPLICATE [^\n]*auditor-guidance\.md:\d+') -and ($text -match 'DUPLICATE [^\n]*playbooks/references\.md:\d+ ')
      Report-Control -K 7 -Name 'reference-to-store' -Pass $ok -Detail ("exit=$($r.ExitCode) hits=$($r.Hits)")
    } finally { Remove-Item -LiteralPath $tree -Recurse -Force -ErrorAction SilentlyContinue }
  } catch { Report-Control -K 7 -Name 'reference-to-store' -Pass $false -Detail ("error: $($_.Exception.Message)") }

  # C8 - the reference directory absent fails CLOSED (exit 2, named).
  try {
    $tree = New-SyntheticDupTree
    try {
      Remove-Item -LiteralPath (Join-Path $tree 'docs/agentic-pipeline/reference') -Recurse -Force
      $r = Get-DuplicationResult -Root $tree -Width $w -Excluded $Excluded
      $text = $r.Lines -join "`n"
      $ok = ($r.ExitCode -eq 2) -and ($text -match 'reference directory not found') -and ($text -match 'RESULT: FAIL-CLOSED')
      Report-Control -K 8 -Name 'reference-dir-absent' -Pass $ok -Detail ("exit=$($r.ExitCode)")
    } finally { Remove-Item -LiteralPath $tree -Recurse -Force -ErrorAction SilentlyContinue }
  } catch { Report-Control -K 8 -Name 'reference-dir-absent' -Pass $false -Detail ("error: $($_.Exception.Message)") }

  # C9 - an empty universe fails CLOSED (exit 2): zero windows is an instrument
  #      error, never a clean bill.
  try {
    $root = Join-Path ([System.IO.Path]::GetTempPath()) ("fredo-dup-empty-" + [Guid]::NewGuid().ToString('N'))
    $pd = Join-Path $root 'docs/agentic-pipeline/playbooks'
    $rd = Join-Path $root 'docs/agentic-pipeline/reference'
    New-Item -ItemType Directory -Path $pd -Force | Out-Null
    New-Item -ItemType Directory -Path $rd -Force | Out-Null
    try {
      Set-Content -LiteralPath (Join-Path $pd 'references.md') -Value '' -Encoding ASCII
      Set-Content -LiteralPath (Join-Path $pd 'auditor.md') -Value '' -Encoding ASCII
      $r = Get-DuplicationResult -Root $root -Width $w -Excluded $Excluded
      $text = $r.Lines -join "`n"
      $ok = ($r.ExitCode -eq 2) -and ($text -match 'windows=0') -and ($text -match 'RESULT: FAIL-CLOSED')
      Report-Control -K 9 -Name 'empty-universe' -Pass $ok -Detail ("exit=$($r.ExitCode)")
    } finally { Remove-Item -LiteralPath $root -Recurse -Force -ErrorAction SilentlyContinue }
  } catch { Report-Control -K 9 -Name 'empty-universe' -Pass $false -Detail ("error: $($_.Exception.Message)") }

  # C10 - DELTA MODE, both directions (the amended AC2 control): a current region
  # that IS a baseline region reads new=0 and exits 0, a region the baseline does
  # not carry reads new=1 and exits 1, and an absent or empty baseline fails CLOSED.
  try {
    $tree = New-SyntheticDupTree
    $basePath = Join-Path ([System.IO.Path]::GetTempPath()) ("fredo-dup-base-" + [Guid]::NewGuid().ToString('N') + ".txt")
    try {
      $blockA = Get-SyntheticWords -Length 200
      $pd = Join-Path $tree 'docs/agentic-pipeline/playbooks'
      $rd = Join-Path $tree 'docs/agentic-pipeline/reference'
      Add-TextToFile -Path (Join-Path $pd 'developer.md') -Text $blockA
      Add-TextToFile -Path (Join-Path $pd 'auditor.md') -Text $blockA

      # The baseline is taken from the ABSOLUTE run's own output, so the producer
      # and the consumer of the format are the same code path.
      $abs = Get-DuplicationResult -Root $tree -Width $w -Excluded $Excluded
      $baseRows = @()
      foreach ($l in $abs.Lines) {
        if ($l -notmatch '^DUPLICATE ') { continue }
        $parts = $l -split ' ', 4
        $baseRows += ([string]$parts[0] + "`t" + [string]$parts[1] + "`t" + [string]$parts[3])
      }
      if ($baseRows.Count -ne 1) { throw "the absolute run produced $($baseRows.Count) region(s), expected 1 - the baseline fixture is not isolated" }
      Set-Content -LiteralPath $basePath -Value ($baseRows -join "`r`n") -Encoding ASCII

      # (a) every current region is a baseline region -> new=0, exit 0.
      $same = Get-DuplicationResult -Root $tree -Width $w -Excluded $Excluded -BaselinePath $basePath
      $sameText = $same.Lines -join "`n"
      $okSame = ($same.ExitCode -eq 0) -and ($same.New -eq 0) -and ($same.Hits -eq 1) -and ($sameText -match 'hits=1 new=0') -and ($sameText -match 'RESULT: CLEAN \(files=\d+ windows=\d+ new=0\)')

      # (b) a NEW region -> new=1, exit 1, and it is NAMED.
      $blockB = Get-SyntheticWords -Length 200 -Seed 4242
      Add-TextToFile -Path (Join-Path $rd 'developer-guidance.md') -Text $blockB
      Add-TextToFile -Path (Join-Path $rd 'auditor-guidance.md') -Text $blockB
      $grown = Get-DuplicationResult -Root $tree -Width $w -Excluded $Excluded -BaselinePath $basePath
      $grownText = $grown.Lines -join "`n"
      $okGrown = ($grown.ExitCode -eq 1) -and ($grown.New -eq 1) -and ($grownText -match 'hits=2 new=1') -and ($grownText -match 'NEWREGION ') -and ($grownText -match 'RESULT: DUPLICATE \(hits=2 new=1\)')

      # (c) an EMPTY baseline and an ABSENT baseline both fail closed.
      Set-Content -LiteralPath $basePath -Value '' -Encoding ASCII
      $empty = Get-DuplicationResult -Root $tree -Width $w -Excluded $Excluded -BaselinePath $basePath
      $okEmpty = ($empty.ExitCode -eq 2) -and (($empty.Lines -join "`n") -match 'baseline is empty')
      $missing = Get-DuplicationResult -Root $tree -Width $w -Excluded $Excluded -BaselinePath ($basePath + '.does-not-exist')
      $okMissing = ($missing.ExitCode -eq 2) -and (($missing.Lines -join "`n") -match 'baseline not found')

      $ok = $okSame -and $okGrown -and $okEmpty -and $okMissing
      Report-Control -K 10 -Name 'delta-mode' -Pass $ok -Detail ("baseline-hit exit=$($same.ExitCode) new=$($same.New); new-region exit=$($grown.ExitCode) new=$($grown.New); empty exit=$($empty.ExitCode); absent exit=$($missing.ExitCode)")
    } finally {
      Remove-Item -LiteralPath $tree -Recurse -Force -ErrorAction SilentlyContinue
      Remove-Item -LiteralPath $basePath -Force -ErrorAction SilentlyContinue
    }
  } catch { Report-Control -K 10 -Name 'delta-mode' -Pass $false -Detail ("error: $($_.Exception.Message)") }

  if ($script:fail -gt 0) {
    Write-Output "RESULT: FAILED ($($script:fail) control(s) did not pass)"
    exit 1
  }
  Write-Output "RESULT: CLEAN (10 controls)"
  exit 0
}

$result = Get-DuplicationResult -Root $realRoot -Width ([int]$Bounds.VerbatimBlockChars) -Excluded $Excluded -BaselinePath $Baseline
foreach ($line in $result.Lines) { Write-Output $line }
exit $result.ExitCode
