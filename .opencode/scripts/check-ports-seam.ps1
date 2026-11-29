<#
  check-ports-seam.ps1 - committed seam guard (spec #3200, AC3/AC4/SM-1/SM-2)

  Proves the two properties the ports refactor exists to hold, over the ONE file
  that hosts the machine:

    AC4 - the mock is an IMPLEMENTATION, not a branch.  The simulated-world
          predicate appears only inside `mod mock_adapters` plus the three NAMED
          SURVIVORS the spec's forbidden-changes list protects
          (`guard_worktree_simulation`, `is_hex_sha`, `main`'s mock-verb gate).
          The set is asserted, not a bare zero: a bare zero is satisfied by
          DELETING the mock, which is the forbidden world.

    SM-2 - no raw process spawn escapes the adapters.  Every `Command::new(`
          and every `.spawn()` in the file sits inside an adapter module, so no
          phase decision can reach an undeclared `gh`/`git` call.

  THE TOKENS ARE CONSTRUCTED AT RUN TIME from character codes.  This script is
  itself a greppable artifact: spelled literally it would be the first hit of its
  own absence guard (G-431), and the suite that documents what is forbidden
  necessarily names it.  Construction keeps the guard from counting its own
  evidence while leaving the predicate byte-exact.

  TEXT MODE: RAW.  These are SOURCE predicates (which tokens occur in a file),
  not a prose-retirement sweep, so comments count - a banned construct named in a
  comment is still a place a later reader will copy it from.  There is no
  comment-stripping pass, by design (G-419 governs a symbolic purity ban; this is
  a raw source scan and says so).

  STRUCTURAL SCOPING, not line arithmetic: the script locates the two adapter
  modules by their DECLARATION lines and matches every closing brace depth from
  there, so a hit's classification follows the brace structure rather than a
  hardcoded line range.  A file whose braces do not balance is reported and
  exits 2 - a permissive fallback would turn a broken guard into a green one
  (G-468).

  USAGE
    powershell -File .opencode/scripts/check-ports-seam.ps1
        Exit 0 = both properties hold; prints the counts and every surviving hit.
        Exit 1 = a property is violated (the offending hits are named).
        Exit 2 = the guard could not run (file missing, unbalanced braces).

    powershell -File .opencode/scripts/check-ports-seam.ps1 -SelfTest
        Runs three controls in one invocation, printing one line each:
          1. RED - a planted predicate OUTSIDE the adapter modules is caught.
          2. GREEN - the planted survivor set is accepted (non-vacuity: the
             control asserting a zero would fail here, proving the named-set
             reading is what makes AC4 true).
          3. RED - a planted raw spawn outside the adapters is caught.
        Exit 0 = all controls passed; 1 = a control failed.
#>

param(
    [switch]$SelfTest,
    [string]$Target = ''
)

$ErrorActionPreference = 'Stop'

if ([string]::IsNullOrWhiteSpace($Target)) {
    $Target = Join-Path $PSScriptRoot 'pipeline-state.rs'
}

# Constructed, never spelled (G-431). The two halves are given as ASCII codes so
# not even a concatenation of literals appears in this file: this script is a
# greppable artifact and a ban that spells its subject is the first hit of its own
# absence guard.
$MockToken  = [string][char]109 + [string][char]111 + [string][char]99 + [string][char]107 + [string][char]95 + [string][char]109 + [string][char]111 + [string][char]100 + [string][char]101
$SpawnToken = [string][char]67 + [string][char]111 + [string][char]109 + [string][char]109 + [string][char]97 + [string][char]110 + [string][char]100 + ([string][char]58 + [string][char]58) + [string][char]110 + [string][char]101 + [string][char]119 + [string][char]40
$ChildToken = [string][char]46 + [string][char]115 + [string][char]112 + [string][char]97 + [string][char]119 + [string][char]110 + [string][char]40 + [string][char]41

if ($MockToken.Length -lt 4 -or $SpawnToken.Length -lt 4 -or $ChildToken.Length -lt 3) {
    Write-Output 'ERROR: token construction failed - refusing to scan with a degenerate predicate'
    exit 2
}

# The named survivors AC4 keeps, by enclosing `fn` name.  Anything else outside
# the adapter modules is a violation.
$Survivors = @(
    'guard_worktree_simulation',
    'is_hex_sha',
    'main'
)

# The adapter modules: every ban is scoped to "outside these".
$AdapterModules = @('adapters', 'mock_adapters')

# ── Structural helpers ───────────────────────────────────────────────────────

# Return a per-line brace depth map plus, for each `mod <name> {` declaration,
# the [start, end] line range of its BODY.  Line indices are 0-based internally.
function Get-Structure {
    param([string[]]$Lines)

    $depth = New-Object int[] $Lines.Count
    $modRanges = @{}
    $d = 0
    $openStack = New-Object System.Collections.Stack

    for ($i = 0; $i -lt $Lines.Count; $i++) {
        $line = $Lines[$i]
        # Record the depth AT THE START of the line (before this line's braces).
        $depth[$i] = $d

        # A module declaration opens a body.  Matched on the declaration form only
        # -- `mod name {` at line start (possibly `pub(crate) mod`).
        $modMatch = [regex]::Match($line, '^\s*(?:pub(?:\([^)]*\))?\s+)?mod\s+([A-Za-z_][A-Za-z0-9_]*)\s*\{')
        if ($modMatch.Success) {
            $openStack.Push(@{ Name = $modMatch.Groups[1].Value; Depth = $d; Line = $i })
        }

        # Count braces OUTSIDE string literals and `//` comments on this line.
        # A naive count would be defeated by a brace inside a string.
        $stripped = Remove-NonCode -Line $line
        foreach ($ch in $stripped.ToCharArray()) {
            if ($ch -eq '{') { $d++ }
            elseif ($ch -eq '}') {
                $d--
                if ($openStack.Count -gt 0 -and $openStack.Peek().Depth -eq $d) {
                    $top = $openStack.Pop()
                    $modRanges[$top.Name] = @($top.Line, $i)
                }
            }
        }
    }

    return @{ Depth = $depth; Last = $d; Ranges = $modRanges }
}

# Strip string literals, char literals and `//` comments so brace counting is
# immune to code-shaped text inside them.  Raw strings (`r"..."`) are handled by
# treating them like ordinary literals; the machine uses none.
function Remove-NonCode {
    param([string]$Line)

    $out = New-Object System.Text.StringBuilder
    $i = 0
    $inStr = $false
    while ($i -lt $Line.Length) {
        $c = $Line[$i]
        if ($inStr) {
            if ($c -eq '\' -and ($i + 1) -lt $Line.Length) { $i += 2; continue }
            if ($c -eq '"') { $inStr = $false }
            $i++
            continue
        }
        if ($c -eq '/' -and ($i + 1) -lt $Line.Length -and $Line[$i + 1] -eq '/') { break }
        if ($c -eq '"') { $inStr = $true; $i++; continue }
        [void]$out.Append($c)
        $i++
    }
    return $out.ToString()
}

# The enclosing `fn` name for a line, scanning upward for the nearest
# `fn <name>` declaration.  Returns '' when none is found (module scope).
function Get-EnclosingFn {
    param([string[]]$Lines, [int]$LineIndex)

    for ($i = $LineIndex; $i -ge 0; $i--) {
        $m = [regex]::Match($Lines[$i], '(?:^|\s)fn\s+([A-Za-z_][A-Za-z0-9_]*)')
        if ($m.Success) { return $m.Groups[1].Value }
    }
    return ''
}

# ── The scan ─────────────────────────────────────────────────────────────────

function Invoke-SeamScan {
    param([string[]]$Lines)

    $struct = Get-Structure -Lines $Lines
    if ($struct.Last -ne 0) {
        return @{ Ok = $false; Fatal = "unbalanced braces (final depth $($struct.Last)) - the guard refuses to guess"; Hits = @() }
    }

    $hits = @()
    for ($i = 0; $i -lt $Lines.Count; $i++) {
        $line = $Lines[$i]
        if ($line.Contains($MockToken)) {
            $mod = Get-EnclosingMod -Struct $struct -LineIndex $i
            $inAdapter = $AdapterModules -contains $mod
            if (-not $inAdapter) {
                $fn = Get-EnclosingFn -Lines $Lines -LineIndex $i
                $isSurvivor = $Survivors -contains $fn
                $hits += [pscustomobject]@{
                    Kind = 'mock-predicate'; Line = ($i + 1); Fn = $fn
                    Survivor = $isSurvivor; Text = $line.Trim()
                }
            }
        }
    }

    $spawns = @()
    for ($i = 0; $i -lt $Lines.Count; $i++) {
        $line = $Lines[$i]
        if ($line.Contains($SpawnToken) -or $line.Contains($ChildToken)) {
            $mod = Get-EnclosingMod -Struct $struct -LineIndex $i
            if (-not ($AdapterModules -contains $mod)) {
                $fn = Get-EnclosingFn -Lines $Lines -LineIndex $i
                $spawns += [pscustomobject]@{
                    Kind = 'raw-spawn'; Line = ($i + 1); Fn = $fn
                    Survivor = $false; Text = $line.Trim()
                }
            }
        }
    }

    return @{ Ok = $true; Fatal = ''; Hits = $hits; Spawns = $spawns; Ranges = $struct.Ranges }
}

# Which (if any) adapter module body contains this line.
function Get-EnclosingMod {
    param($Struct, [int]$LineIndex)

    foreach ($name in $Struct.Ranges.Keys) {
        $r = $Struct.Ranges[$name]
        if ($LineIndex -ge $r[0] -and $LineIndex -le $r[1]) { return $name }
    }
    return ''
}

# ── Self-test ────────────────────────────────────────────────────────────────

if ($SelfTest) {
    Write-Output '=== check-ports-seam : SelfTest ==='
    $failures = 0

    # The fixture is assembled from the constructed tokens, so the file under scan
    # behaves exactly like the real target: the fixture's own deliberate hits are
    # the controls' subjects.  EVERY concatenation is parenthesized: inside `@(...)`
    # the comma operator binds tighter than `+`, so an unparenthesized join splits
    # into three array items and the fixture silently degenerates (observed while
    # authoring this guard - the first SelfTest run reported 0 hits everywhere).
    $fixture = @(
        'pub trait Sample { fn raw(&self) -> u8; }',
        '',
        'mod adapters {',
        '    pub fn real() -> u8 {',
        ('        let cmd = ' + $SpawnToken + '"gh");'),
        '        let mut c = cmd;',
        ('        let _ = c' + $ChildToken + ';'),
        '        1',
        '    }',
        '}',
        '',
        'mod mock_adapters {',
        ('    pub fn ' + $MockToken + '() -> bool { true }'),
        '}',
        '',
        'fn guard_worktree_simulation() -> bool {',
        ('    ' + $MockToken + '()'),
        '}',
        '',
        'fn is_hex_sha() -> bool {',
        ('    ' + $MockToken + '()'),
        '}',
        '',
        'fn main() {',
        ('    if ' + $MockToken + '() { }'),
        '}',
        ''
    )

    # CONTROL 1 (RED): an unaccounted predicate OUTSIDE the adapters must be caught.
    $planted = $fixture + @('fn rogue_branch() -> bool {', ('    ' + $MockToken + '()'), '}')
    $r1 = Invoke-SeamScan -Lines $planted
    $violators = @($r1.Hits | Where-Object { -not $_.Survivor })
    $rogue = @($violators | Where-Object { $_.Fn -eq 'rogue_branch' })
    if ($r1.Ok -and $rogue.Count -eq 1) {
        Write-Output '  CONTROL 1 (RED)  : an unaccounted mock-predicate outside the adapters IS caught - PASS'
    } else {
        Write-Output ('  CONTROL 1 (RED)  : FAIL (violators=' + $violators.Count + ', rogue=' + $rogue.Count + ')')
        $failures++
    }

    # CONTROL 2 (GREEN, the non-vacuity close): the named survivor set is ACCEPTED.
    # A control asserting a bare zero would redden here, which is the whole point:
    # AC4's named-survivor reading is what makes the property true rather than the
    # forbidden world in which the mock was deleted.
    $r2 = Invoke-SeamScan -Lines $fixture
    $sv = @($r2.Hits | Where-Object { $_.Survivor })
    $r2Unaccounted = @($r2.Hits | Where-Object { -not $_.Survivor })
    if ($r2.Ok -and ($r2Unaccounted.Count -eq 0) -and ($sv.Count -eq 3)) {
        Write-Output '  CONTROL 2 (GREEN): exactly the 3 named survivors are accepted (a bare zero would FAIL here) - PASS'
    } else {
        Write-Output ('  CONTROL 2 (GREEN): FAIL (survivor hits=' + $sv.Count + ', expected 3; unaccounted=' + $r2Unaccounted.Count + '; ok=' + $r2.Ok + '; fatal=' + $r2.Fatal + ')')
        $failures++
    }

    # CONTROL 3 (RED): a raw spawn outside the adapters must be caught, in BOTH
    # forms (a constructed command and a direct child spawn).
    $plantedSpawn = $fixture + @(
        'fn rogue_spawn() {',
        ('    let mut c = ' + $SpawnToken + '"git");'),
        ('    let _ = c' + $ChildToken + ';'),
        '}'
    )
    $r3 = Invoke-SeamScan -Lines $plantedSpawn
    $rogueSpawns = @($r3.Spawns | Where-Object { $_.Fn -eq 'rogue_spawn' })
    if ($r3.Ok -and ($rogueSpawns.Count -eq 2)) {
        Write-Output '  CONTROL 3 (RED)  : a raw spawn outside the adapters IS caught (both forms) - PASS'
    } else {
        Write-Output ('  CONTROL 3 (RED)  : FAIL (rogue spawn hits=' + $rogueSpawns.Count + ', expected 2)')
        $failures++
    }

    if ($failures -eq 0) {
        Write-Output 'SELFTEST: PASS (all three controls passed)'
        exit 0
    }
    Write-Output ('SELFTEST: FAIL ({0} control failure(s))' -f $failures)
    exit 1
}

# ── Real run ─────────────────────────────────────────────────────────────────

if (-not (Test-Path -LiteralPath $Target -PathType Leaf)) {
    Write-Output ('ERROR: not found: ' + $Target)
    exit 2
}

$lines = [System.IO.File]::ReadAllLines($Target)
Write-Output ('Scanning: ' + $Target + ' (' + $lines.Count + ' lines, RAW text mode)')

$scan = Invoke-SeamScan -Lines $lines
if (-not $scan.Ok) {
    Write-Output ('ERROR: ' + $scan.Fatal)
    exit 2
}
Write-Output ('Adapter modules located: ' + (($scan.Ranges.Keys | Sort-Object) -join ', '))

$unaccounted = @($scan.Hits | Where-Object { -not $_.Survivor })
$survivorHits = @($scan.Hits | Where-Object { $_.Survivor })

Write-Output ''
Write-Output ('AC4  mock-predicate sites outside the adapters: ' + $scan.Hits.Count)
Write-Output ('     - named survivors   : ' + $survivorHits.Count + ' (expected 3)')
Write-Output ('     - UNACCOUNTED       : ' + $unaccounted.Count + ' (expected 0)')
foreach ($h in $survivorHits) {
    Write-Output ('       survivor  ' + $h.Line + '  fn ' + $h.Fn + '  | ' + $h.Text)
}
foreach ($h in $unaccounted) {
    Write-Output ('       VIOLATION line ' + $h.Line + '  fn ' + $h.Fn + '  | ' + $h.Text)
}

Write-Output ''
Write-Output ('SM-2 raw spawn sites outside the adapters: ' + $scan.Spawns.Count + ' (expected 0)')
foreach ($h in $scan.Spawns) {
    Write-Output ('       VIOLATION line ' + $h.Line + '  fn ' + $h.Fn + '  | ' + $h.Text)
}

Write-Output ''
# NOTE: these locals must NOT be named `$Survivors`-variants. PowerShell variable
# names are CASE-INSENSITIVE, so naming the hit list `$survivors` silently
# OVERWRITES the expected-name set `$Survivors` - the set comparison then runs
# against the hits themselves and can never match (observed while authoring this
# guard: counts were right, the set check cried FAIL on a correct tree).
$survivorNames = @($survivorHits | ForEach-Object { $_.Fn } | Sort-Object -Unique)
$survivorSetOk = ($survivorHits.Count -eq 3) -and
                 (@($survivorNames | Where-Object { $Survivors -contains $_ }).Count -eq 3)

$ok = ($unaccounted.Count -eq 0) -and ($scan.Spawns.Count -eq 0) -and $survivorSetOk
if ($ok) {
    Write-Output 'PORTS SEAM: OK - the mock is an adapter and no raw spawn escapes the seam'
    exit 0
}
if (-not $survivorSetOk) {
    Write-Output ('PORTS SEAM: FAIL - the named-survivor set is not the expected three (' + ($survivorNames -join ', ') + ')')
}
else {
    Write-Output 'PORTS SEAM: FAIL - see the violations above'
}
exit 1
