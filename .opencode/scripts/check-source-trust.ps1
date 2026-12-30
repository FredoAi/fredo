<#
  check-source-trust.ps1 - the citation / link linter for research records
  (spec #3542, AC2 / AC3)

  It checks ONE research record against the artefact shape and the evidence
  ledger contract of `docs/agentic-pipeline/source-trust-standard.md`:
  the top decision block, the outcome vocabulary, the six pinned H2 headings,
  the ledger columns, the five-field per-row contract (source locator form,
  ISO accessed date, excerpt / anchor / access-gap form, supports claim id),
  the claim grammar in `## Findings`, repo `path:line` resolution, and the
  bare-URL scan over the record body before `## Review`.

  WHAT IT DOES NOT JUDGE (declared scope boundary): whether a source SUPPORTS
  a claim (the independent reviewer's job), the excerpt's 25-word cap, and the
  prose of `## Decision` beyond the outcome token. It judges presence, shape,
  locator form and resolvability only.

  USAGE
    powershell -File .opencode/scripts/check-source-trust.ps1 -File <record.md>
        Offline. No socket is opened. Prints FILE=, LINK-CHECK: skipped ...,
        one VIOLATION line per violation in document order, and RESULT:.

    powershell -File .opencode/scripts/check-source-trust.ps1 -SelfTest
        Hermetic self-test: 28 controls over inline fixtures, the two shipped
        fixtures, and the argument contract (across a process boundary).
        Prints one CONTROL line per control and the terminator
        RESULT: CLEAN (<n> controls).

    powershell -File .opencode/scripts/check-source-trust.ps1 -File <record.md> -ResolveLinks [-MaxLinks <n>] [-TimeoutSecs <n>]
        Opt-in, bounded link resolution over the ledger's https:// sources.
        -MaxLinks default 20, -TimeoutSecs default 5. A link that cannot be
        attempted (probe unavailable, or beyond -MaxLinks) prints
        GAP LINK-UNVERIFIED and the run ends FAIL-CLOSED with exit 2.

  EXIT CODES
    0  conforming (zero violations)
    1  one or more violations
    2  fail-closed: could not run (unreadable/missing file, an unbound
       argument, a missing or ambiguous -File) or requested link resolution
       was left unverified

  ARGUMENT CONTRACT
    This script OWNS its exit codes. It has no param block on purpose: a
    simple param block parks an unbound argument in the unread `$args` and
    leaves every switch unset, which is a silent green; a [CmdletBinding()]
    block turns an unbound argument into a binder exception whose process exit
    is 1 - which here means "a violation", misreporting a broken invocation as
    a broken record. The arguments are parsed by hand below, and anything this
    script does not bind exits 2.

  DETERMINISM
    The same input produces a byte-identical report: no clock, no random value
    and no environment token is printed. The only writes are `%TEMP%` fixture
    files created and removed by -SelfTest.
#>

$ErrorActionPreference = 'Stop'

$SelfPath = $PSCommandPath
if ([string]::IsNullOrWhiteSpace($SelfPath)) { $SelfPath = $MyInvocation.MyCommand.Path }

$script:RepoRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
if ([string]::IsNullOrWhiteSpace($script:RepoRoot)) { $script:RepoRoot = (Get-Location).Path }

# Constructed, never spelled: these characters are non-ASCII, and the
# parser-breaker pin forbids a non-ASCII byte inside a quoted string literal.
$script:SectionMark = [string][char]0x00A7      # section sign
$script:EmDash = [string][char]0x2014           # em dash

$script:AccessGapPrefix = 'ACCESS GAP:'

# The injectable link probe. $null means the real HTTP probe; -SelfTest sets a
# stub so no control ever opens a socket.
$script:LinkProbe = $null

# == Helpers ==================================================================

function Get-ShortText {
    param([string]$Text, [int]$Max = 80)
    $t = [string]$Text
    if ($t.Length -gt $Max) { return $t.Substring(0, $Max) }
    return $t
}

# The leading `- **Label:**` token of a line, else the trimmed line (capped).
# Used only in the SHAPE-TOP-BLOCK "found" detail, so the report names the
# marker the record actually carries instead of dumping a whole paragraph.
function Get-FoundToken {
    param([string]$Line)
    $t = [string]$Line
    $t = $t.Trim()
    if ($t -eq '') { return '(blank)' }
    if ($t -match '^(-\s+\*\*[^*]+\*\*:?)') { return $Matches[1] }
    return (Get-ShortText -Text $t -Max 60)
}

# Split a markdown table row into trimmed cells. Returns the array WRAPPED so
# the pipeline does not unroll it (a one-cell row would otherwise arrive as a
# bare string and index as a char).
function Get-TableCells {
    param([string]$Line)
    $t = [string]$Line
    $t = $t.Trim()
    if ($t.StartsWith('|')) { $t = $t.Substring(1) }
    if ($t.EndsWith('|')) { $t = $t.Substring(0, $t.Length - 1) }
    $out = @()
    foreach ($p in $t.Split('|')) { $out += $p.Trim() }
    return ,$out
}

function Add-ViolationLine {
    param(
        [System.Collections.ArrayList]$List,
        [string]$Code,
        [string]$DisplayPath,
        [int]$Line,
        [string]$Detail
    )
    $text = $Code + ' ' + $DisplayPath + ':' + $Line
    if ($Detail -ne '') { $text = $text + ' :: ' + $Detail }
    [void]$List.Add(@{ Line = $Line; Seq = $List.Count; Text = $text })
}

function Add-GapLine {
    param(
        [System.Collections.ArrayList]$List,
        [string]$DisplayPath,
        [int]$Line,
        [string]$Url,
        [string]$Reason
    )
    $text = $DisplayPath + ':' + $Line + ' :: ' + $Url + ' ' + $Reason
    [void]$List.Add(@{ Line = $Line; Seq = $List.Count; Text = $text })
}

# The real link probe (only ever reached when -ResolveLinks is passed and no
# stub is installed). Returns exactly one of: true | false | unavailable.
function Invoke-DefaultLinkProbe {
    param([string]$Url, [int]$TimeoutSecs)
    try {
        $req = [System.Net.WebRequest]::Create($Url)
        $req.Method = 'HEAD'
        $req.Timeout = [Math]::Max(1, $TimeoutSecs) * 1000
        $req.AllowAutoRedirect = $true
        $resp = $req.GetResponse()
        $code = [int]$resp.StatusCode
        $resp.Close()
        if ($code -ge 200 -and $code -lt 400) { return 'true' }
        return 'false'
    } catch [System.Net.WebException] {
        $status = ''
        try { $status = [string]$_.Exception.Status } catch { $status = '' }
        if ($status -eq 'NameResolutionFailure' -or $status -eq 'ConnectFailure' -or $status -eq 'ProxyNameResolutionFailure') {
            return 'unavailable'
        }
        return 'false'
    } catch {
        return 'unavailable'
    }
}

# == The check ================================================================

function Invoke-SourceTrustCheck {
    param(
        [string]$Path,
        [string]$DisplayPath,
        [bool]$ResolveLinks = $false,
        [int]$MaxLinks = 20,
        [int]$TimeoutSecs = 5,
        [string]$RepoRoot
    )

    $viol = New-Object System.Collections.ArrayList
    $gaps = New-Object System.Collections.ArrayList
    $report = New-Object System.Collections.ArrayList

    if ([string]::IsNullOrWhiteSpace($RepoRoot)) { $RepoRoot = (Get-Location).Path }

    if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) {
        [void]$report.Add('FILE=' + $DisplayPath)
        [void]$report.Add('RESULT: FAIL-CLOSED (file not found)')
        return [pscustomobject]@{
            Lines = @($report.ToArray()); ExitCode = 2
            Codes = @(); ViolationLines = @(); GapLines = @()
        }
    }

    $lines = @()
    try {
        $lines = @([System.IO.File]::ReadAllLines($Path, [System.Text.Encoding]::UTF8))
    } catch {
        [void]$report.Add('FILE=' + $DisplayPath)
        [void]$report.Add('RESULT: FAIL-CLOSED (file unreadable)')
        return [pscustomobject]@{
            Lines = @($report.ToArray()); ExitCode = 2
            Codes = @(); ViolationLines = @(); GapLines = @()
        }
    }

    # ---- H1 and the top decision block -------------------------------------
    $h1 = -1
    for ($i = 0; $i -lt $lines.Count; $i++) {
        if ($lines[$i] -match '^#\s+\S') { $h1 = $i; break }
    }

    $first = -1
    $scanFrom = 0
    if ($h1 -ge 0) { $scanFrom = $h1 + 1 }
    for ($i = $scanFrom; $i -lt $lines.Count; $i++) {
        if ($lines[$i].Trim() -ne '') { $first = $i; break }
    }

    $topMarkers = @('- **Question:**', '- **Outcome:**', '- **Date:**', '- **Evidence ledger:**')
    $topStart = $first
    if ($topStart -lt 0) { $topStart = 0 }
    for ($p = 0; $p -lt $topMarkers.Count; $p++) {
        $idx = $topStart + $p
        $found = ''
        if ($idx -lt $lines.Count) { $found = $lines[$idx].Trim() }
        if (-not $found.StartsWith($topMarkers[$p])) {
            $foundToken = Get-FoundToken -Line $found
            Add-ViolationLine -List $viol -Code 'SHAPE-TOP-BLOCK' -DisplayPath $DisplayPath -Line ($idx + 1) -Detail ('expected ' + $topMarkers[$p] + ', found ' + $foundToken)
        }
    }

    # A second top decision block anywhere later (exactly one is required).
    for ($i = ($topStart + 4); $i -lt $lines.Count; $i++) {
        if ($lines[$i] -match '^\s*-\s+\*\*Question:\*\*') {
            Add-ViolationLine -List $viol -Code 'SHAPE-TOP-BLOCK' -DisplayPath $DisplayPath -Line ($i + 1) -Detail 'duplicate top decision block'
        }
    }

    # ---- Outcome vocabulary ------------------------------------------------
    $topEnd = $lines.Count - 1
    for ($i = $topStart; $i -lt $lines.Count; $i++) {
        if ($i -gt $topStart -and $lines[$i] -match '^##\s') { $topEnd = $i - 1; break }
    }
    $outcomeLine = -1
    $outcomeValue = ''
    for ($i = $topStart; $i -le $topEnd; $i++) {
        if ($lines[$i] -match '^\s*-\s+\*\*Outcome:\*\*\s*(.*)$') {
            $outcomeLine = $i
            $outcomeValue = ([string]$Matches[1]).Trim()
            break
        }
    }
    if ($outcomeLine -ge 0) {
        $firstTok = ''
        if ($outcomeValue -ne '') { $firstTok = ($outcomeValue -split '\s+')[0] }
        $vocab = @('adopted', 'rejected', 'inconclusive', 'no-change')
        if ($vocab -notcontains $firstTok.ToLowerInvariant()) {
            $detail = $firstTok
            if ($detail -eq '') { $detail = '(blank)' }
            Add-ViolationLine -List $viol -Code 'SHAPE-OUTCOME' -DisplayPath $DisplayPath -Line ($outcomeLine + 1) -Detail $detail
        }
    }

    # ---- Pinned H2 headings ------------------------------------------------
    $h2 = @()
    for ($i = 0; $i -lt $lines.Count; $i++) {
        if ($lines[$i] -match '^##\s+(.+?)\s*$') {
            $h2 += @{ Text = ('## ' + ([string]$Matches[1]).Trim()); Index = $i }
        }
    }
    $pinned = @('## Question', '## Method', '## Evidence ledger', '## Findings', '## Decision', '## Review')
    $lastIdx = -1
    foreach ($p in $pinned) {
        $foundIdx = -1
        foreach ($h in $h2) {
            if ($h.Text -eq $p) { $foundIdx = $h.Index; break }
        }
        if ($foundIdx -lt 0) {
            Add-ViolationLine -List $viol -Code 'SHAPE-HEADING' -DisplayPath $DisplayPath -Line 1 -Detail ($p + ' missing')
        } elseif ($foundIdx -lt $lastIdx) {
            Add-ViolationLine -List $viol -Code 'SHAPE-HEADING' -DisplayPath $DisplayPath -Line ($foundIdx + 1) -Detail ($p + ' out of order')
            if ($foundIdx -gt $lastIdx) { $lastIdx = $foundIdx }
        } else {
            $lastIdx = $foundIdx
        }
    }

    # ---- Findings claims (parsed before the ledger: the ledger needs them) --
    $findingsHead = -1
    foreach ($h in $h2) { if ($h.Text -eq '## Findings') { $findingsHead = $h.Index; break } }
    $findingsEnd = $lines.Count - 1
    if ($findingsHead -ge 0) {
        for ($i = $findingsHead + 1; $i -lt $lines.Count; $i++) {
            if ($lines[$i] -match '^##\s') { $findingsEnd = $i - 1; break }
        }
    }
    $claims = @{}
    if ($findingsHead -ge 0) {
        for ($i = $findingsHead + 1; $i -le $findingsEnd; $i++) {
            $t = $lines[$i].Trim()
            if (-not $t.StartsWith('- ')) { continue }
            if ($t -match '^-\s+\*\*(C-\d+)\*\*\s+\[(A0|A|B|C|UNVERIFIED)\]\s+\S') {
                $cid = [string]$Matches[1]
                $ccls = [string]$Matches[2]
                $isLb = $false
                if ($t -match '\[load-bearing\]') { $isLb = $true }
                if (-not $claims.ContainsKey($cid)) {
                    $claims[$cid] = @{ Line = $i; Class = $ccls; LoadBearing = $isLb }
                }
            } else {
                Add-ViolationLine -List $viol -Code 'FINDINGS-CLAIM-GRAMMAR' -DisplayPath $DisplayPath -Line ($i + 1) -Detail 'claim bullet does not match - **C-<n>** [<class id>] <claim>'
            }
        }
    }

    # ---- Evidence ledger: columns and rows ---------------------------------
    $ledgerHead = -1
    foreach ($h in $h2) { if ($h.Text -eq '## Evidence ledger') { $ledgerHead = $h.Index; break } }
    $ledgerEnd = $lines.Count - 1
    if ($ledgerHead -ge 0) {
        for ($i = $ledgerHead + 1; $i -lt $lines.Count; $i++) {
            if ($lines[$i] -match '^##\s') { $ledgerEnd = $i - 1; break }
        }
    }

    $tableHead = -1
    if ($ledgerHead -ge 0) {
        for ($i = $ledgerHead + 1; $i -le $ledgerEnd; $i++) {
            if ($lines[$i].Trim().StartsWith('|')) { $tableHead = $i; break }
        }
    }

    $expectedCols = @('claim', 'source', 'accessed', 'excerpt', 'supports')
    if ($tableHead -lt 0) {
        Add-ViolationLine -List $viol -Code 'SHAPE-LEDGER-COLUMNS' -DisplayPath $DisplayPath -Line 1 -Detail 'no ledger table (expected claim | source | accessed | excerpt | supports)'
    } else {
        $hcells = Get-TableCells -Line $lines[$tableHead]
        $colsOk = $true
        if ($hcells.Count -ne 5) {
            $colsOk = $false
        } else {
            for ($k = 0; $k -lt 5; $k++) {
                if (([string]$hcells[$k]).Trim().ToLowerInvariant() -ne $expectedCols[$k]) { $colsOk = $false }
            }
        }
        if (-not $colsOk) {
            Add-ViolationLine -List $viol -Code 'SHAPE-LEDGER-COLUMNS' -DisplayPath $DisplayPath -Line ($tableHead + 1) -Detail 'expected claim | source | accessed | excerpt | supports'
        }
    }

    $rows = @()
    if ($tableHead -ge 0) {
        $i = $tableHead + 1
        if ($i -le $ledgerEnd -and $lines[$i].Trim().StartsWith('|') -and $lines[$i] -match '^\s*\|[\s:\-\|]+\|\s*$') { $i++ }
        while ($i -le $ledgerEnd -and $lines[$i].Trim().StartsWith('|')) {
            $c = Get-TableCells -Line $lines[$i]
            while ($c.Count -lt 5) { $c += '' }
            $rows += @{
                Index    = $i
                Source   = [string]$c[1]
                Accessed = [string]$c[2]
                Excerpt  = [string]$c[3]
                Supports = [string]$c[4]
            }
            $i++
        }
    }

    $supportedIds = @{}
    $urlSources = @()

    foreach ($row in $rows) {
        $lineNo = $row.Index + 1
        $source = ([string]$row.Source).Trim()
        $accessed = ([string]$row.Accessed).Trim()
        $excerpt = ([string]$row.Excerpt).Trim()
        $supportsRaw = ([string]$row.Supports).Trim()

        # source: https:// URL (incl. https://doi.org/...) or repo path:line
        $isUrl = $false
        if ($source -eq '') {
            Add-ViolationLine -List $viol -Code 'LEDGER-SOURCE-MISSING' -DisplayPath $DisplayPath -Line $lineNo -Detail 'source is blank'
        } elseif ($source -match '^https://\S+$') {
            $isUrl = $true
        } elseif ($source -match '^(\S+):(\d+)$') {
            $repoPath = [string]$Matches[1]
            $repoLineNo = [int]$Matches[2]
            $full = Join-Path $RepoRoot $repoPath
            if (-not (Test-Path -LiteralPath $full -PathType Leaf)) {
                Add-ViolationLine -List $viol -Code 'SOURCE-UNRESOLVED' -DisplayPath $DisplayPath -Line $lineNo -Detail ($source + ' file not found')
            } else {
                $len = -1
                try { $len = @([System.IO.File]::ReadAllLines($full)).Count } catch { $len = -1 }
                if ($len -lt 0) {
                    Add-ViolationLine -List $viol -Code 'SOURCE-UNRESOLVED' -DisplayPath $DisplayPath -Line $lineNo -Detail ($source + ' file unreadable')
                } elseif ($repoLineNo -lt 1 -or $repoLineNo -gt $len) {
                    Add-ViolationLine -List $viol -Code 'SOURCE-UNRESOLVED' -DisplayPath $DisplayPath -Line $lineNo -Detail ($source + ' line ' + $repoLineNo + ' exceeds file length ' + $len)
                }
            }
        } else {
            Add-ViolationLine -List $viol -Code 'LEDGER-SOURCE-UNLOCATOR' -DisplayPath $DisplayPath -Line $lineNo -Detail $source
        }

        # accessed: ISO YYYY-MM-DD
        if ($accessed -notmatch '^\d{4}-\d{2}-\d{2}$') {
            $d = $accessed
            if ($d -eq '') { $d = '(blank)' }
            Add-ViolationLine -List $viol -Code 'LEDGER-ACCESSED-MISSING' -DisplayPath $DisplayPath -Line $lineNo -Detail $d
        }

        # excerpt: quoted excerpt, section anchor, or the ACCESS GAP literal
        $isAccessGap = $false
        if ($excerpt -eq '') {
            Add-ViolationLine -List $viol -Code 'LEDGER-EXCERPT-MISSING' -DisplayPath $DisplayPath -Line $lineNo -Detail 'excerpt is blank'
        } elseif ($excerpt.StartsWith($script:AccessGapPrefix)) {
            $rest = $excerpt.Substring($script:AccessGapPrefix.Length).Trim()
            $dashAt = $rest.IndexOf($script:EmDash)
            if ($rest -eq '' -or $dashAt -le 0 -or $dashAt -ge ($rest.Length - 1)) {
                Add-ViolationLine -List $viol -Code 'LEDGER-EXCERPT-MISSING' -DisplayPath $DisplayPath -Line $lineNo -Detail 'ACCESS GAP excerpt is not the literal ACCESS GAP: <what was attempted> -- <what failed>'
            } else {
                $isAccessGap = $true
            }
        } elseif ($excerpt.StartsWith($script:SectionMark)) {
            # section anchor: accepted
        } elseif (($excerpt.Length -ge 2) -and ((($excerpt.StartsWith('"')) -and ($excerpt.EndsWith('"'))) -or (($excerpt.StartsWith("'")) -and ($excerpt.EndsWith("'"))))) {
            # quoted excerpt: accepted
        } else {
            Add-ViolationLine -List $viol -Code 'LEDGER-EXCERPT-MISSING' -DisplayPath $DisplayPath -Line $lineNo -Detail (Get-ShortText -Text $excerpt -Max 80)
        }

        # supports: a [load-bearing] claim id in ## Findings
        $supportId = ''
        if ($supportsRaw -match '^(C-\d+)$') { $supportId = [string]$Matches[1] }
        if ($supportId -eq '') {
            $d = $supportsRaw
            if ($d -eq '') { $d = '(blank)' }
            Add-ViolationLine -List $viol -Code 'LEDGER-SUPPORTS-UNKNOWN' -DisplayPath $DisplayPath -Line $lineNo -Detail $d
        } else {
            $known = $false
            if ($claims.ContainsKey($supportId)) {
                if ($claims[$supportId].LoadBearing) { $known = $true }
            }
            if (-not $known) {
                Add-ViolationLine -List $viol -Code 'LEDGER-SUPPORTS-UNKNOWN' -DisplayPath $DisplayPath -Line $lineNo -Detail $supportId
            } else {
                $supportedIds[$supportId] = $true
                if ($isAccessGap) {
                    if ($claims[$supportId].Class -ne 'UNVERIFIED') {
                        Add-ViolationLine -List $viol -Code 'ACCESS-GAP-NOT-UNVERIFIED' -DisplayPath $DisplayPath -Line $lineNo -Detail $supportId
                    }
                }
            }
        }

        if ($isUrl) {
            $urlSources += @{ Line = $lineNo; Url = $source; IsAccessGap = $isAccessGap }
        }
    }

    # ---- Every load-bearing claim carries at least one ledger row ----------
    foreach ($cid in @($claims.Keys)) {
        if (-not $claims[$cid].LoadBearing) { continue }
        if (-not $supportedIds.ContainsKey($cid)) {
            Add-ViolationLine -List $viol -Code 'CLAIM-NO-LEDGER-ROW' -DisplayPath $DisplayPath -Line ($claims[$cid].Line + 1) -Detail $cid
        }
    }

    # ---- Bare-URL scan: body before ## Review, outside a ledger table row --
    $reviewHead = -1
    foreach ($h in $h2) { if ($h.Text -eq '## Review') { $reviewHead = $h.Index; break } }
    $bodyEnd = $lines.Count - 1
    if ($reviewHead -ge 0) { $bodyEnd = $reviewHead - 1 }
    $urlPattern = 'https?://[^\s\)\]"''<>`]+'
    for ($i = 0; $i -le $bodyEnd; $i++) {
        $t = $lines[$i].Trim()
        if ($t -eq '') { continue }
        $inLedgerTable = $false
        if ($ledgerHead -ge 0 -and $i -gt $ledgerHead -and $i -le $ledgerEnd -and $t.StartsWith('|')) { $inLedgerTable = $true }
        if ($inLedgerTable) { continue }
        $ms = [regex]::Matches($lines[$i], $urlPattern)
        foreach ($m in $ms) {
            Add-ViolationLine -List $viol -Code 'CITATION-BARE-URL' -DisplayPath $DisplayPath -Line ($i + 1) -Detail $m.Value
        }
    }

    # ---- Optional, bounded link resolution ---------------------------------
    $attempted = 0
    $resolved = 0
    $unresolved = 0
    $unverified = 0
    if ($ResolveLinks) {
        foreach ($u in $urlSources) {
            if ($attempted -ge $MaxLinks) {
                $unverified++
                Add-GapLine -List $gaps -DisplayPath $DisplayPath -Line $u.Line -Url $u.Url -Reason ('beyond -MaxLinks ' + $MaxLinks)
                continue
            }
            $attempted++
            $verdict = 'unavailable'
            try {
                if ($null -ne $script:LinkProbe) {
                    $verdict = [string](& $script:LinkProbe $u.Url $TimeoutSecs)
                } else {
                    $verdict = [string](Invoke-DefaultLinkProbe -Url $u.Url -TimeoutSecs $TimeoutSecs)
                }
            } catch {
                $verdict = 'unavailable'
            }
            if ($verdict -eq 'true') {
                $resolved++
            } elseif ($verdict -eq 'false') {
                $unresolved++
                if (-not $u.IsAccessGap) {
                    Add-ViolationLine -List $viol -Code 'SOURCE-UNRESOLVED' -DisplayPath $DisplayPath -Line $u.Line -Detail ($u.Url + ' did not resolve')
                }
            } else {
                $unverified++
                Add-GapLine -List $gaps -DisplayPath $DisplayPath -Line $u.Line -Url $u.Url -Reason 'probe unavailable'
            }
        }
    }

    # ---- Report ------------------------------------------------------------
    $sortedViol = @($viol | Sort-Object -Property @{ Expression = { $_.Line } }, @{ Expression = { $_.Seq } })
    $sortedGaps = @($gaps | Sort-Object -Property @{ Expression = { $_.Line } }, @{ Expression = { $_.Seq } })

    [void]$report.Add('FILE=' + $DisplayPath)
    if ($ResolveLinks) {
        [void]$report.Add('LINK-CHECK: attempted=' + $attempted + ' resolved=' + $resolved + ' unresolved=' + $unresolved + ' unverified=' + $unverified)
    } else {
        [void]$report.Add('LINK-CHECK: skipped (offline default; pass -ResolveLinks to attempt http(s) resolution)')
    }

    $vLines = @()
    $codes = @()
    foreach ($v in $sortedViol) {
        $line = 'VIOLATION ' + [string]$v.Text
        [void]$report.Add($line)
        $vLines += $line
        $rest = ([string]$v.Text)
        $sp = $rest.IndexOf(' ')
        if ($sp -gt 0) { $codes += $rest.Substring(0, $sp) } else { $codes += $rest }
    }

    $gLines = @()
    foreach ($g in $sortedGaps) {
        $line = 'GAP LINK-UNVERIFIED ' + [string]$g.Text
        [void]$report.Add($line)
        $gLines += $line
    }

    $exitCode = 0
    $resultLine = ''
    if ($unverified -gt 0) {
        $exitCode = 2
        $resultLine = 'RESULT: FAIL-CLOSED (' + $unverified + ' link(s) unverified)'
    } elseif ($sortedViol.Count -gt 0) {
        $exitCode = 1
        $resultLine = 'RESULT: VIOLATIONS (n=' + $sortedViol.Count + ')'
    } else {
        $exitCode = 0
        $resultLine = 'RESULT: CONFORMING (violations=0)'
    }
    [void]$report.Add($resultLine)

    return [pscustomobject]@{
        Lines = @($report.ToArray())
        ExitCode = $exitCode
        Codes = @($codes)
        ViolationLines = @($vLines)
        GapLines = @($gLines)
    }
}

# == -SelfTest support ========================================================

$script:TempRoot = [System.IO.Path]::GetTempPath()
$script:TempFiles = @()
$script:FixtureSeq = 0

function Invoke-FixtureCheck {
    param(
        [string[]]$Lines,
        [bool]$ResolveLinks = $false,
        [int]$MaxLinks = 20,
        [int]$TimeoutSecs = 5
    )
    $script:FixtureSeq++
    $p = Join-Path $script:TempRoot ('fredo-source-trust-selftest-' + $script:FixtureSeq + '.md')
    $script:TempFiles += $p
    [System.IO.File]::WriteAllLines($p, [string[]]$Lines, (New-Object System.Text.UTF8Encoding($false)))
    return (Invoke-SourceTrustCheck -Path $p -DisplayPath 'fixture.md' -ResolveLinks $ResolveLinks -MaxLinks $MaxLinks -TimeoutSecs $TimeoutSecs -RepoRoot $script:RepoRoot)
}

function Get-CodeCount {
    param($Result, [string]$Code)
    $n = 0
    foreach ($c in $Result.Codes) { if ([string]$c -eq $Code) { $n++ } }
    return $n
}

function Get-CodeLines {
    param($Result, [string]$Code)
    $out = @()
    foreach ($l in $Result.ViolationLines) {
        $rest = ([string]$l).Substring(10)
        if ($rest.StartsWith($Code + ' ')) {
            $tail = $rest.Substring($Code.Length + 1)
            $colon = $tail.IndexOf(':')
            if ($colon -gt 0) {
                $rest2 = $tail.Substring($colon + 1)
                $sp = $rest2.IndexOf(' ')
                if ($sp -gt 0) { $out += [int]$rest2.Substring(0, $sp) }
            }
        }
    }
    return $out
}

function Get-CodeCountsText {
    param($Result)
    if ($Result.Codes.Count -eq 0) { return 'none' }
    $seen = @{}
    $order = @()
    foreach ($c in $Result.Codes) {
        $k = [string]$c
        if (-not $seen.ContainsKey($k)) { $seen[$k] = 0; $order += $k }
        $seen[$k]++
    }
    $parts = @()
    foreach ($k in ($order | Sort-Object)) { $parts += ($k + '=' + $seen[$k]) }
    return ($parts -join ',')
}

function Invoke-SelfTest {
    $script:ControlCount = 0
    $script:ControlFailed = 0

    $emit = {
        param([string]$Name, [bool]$Passed, [string]$Observed)
        $script:ControlCount++
        $state = 'PASS'
        if (-not $Passed) { $state = 'FAIL'; $script:ControlFailed++ }
        Write-Output ('CONTROL ' + $script:ControlCount + ' ' + $state + ' ' + $Name + ' -- ' + $Observed)
    }

    # The minimal conforming record every planted defect mutates. Line numbers
    # (1-based) are relied on by the controls below.
    $baseText = @'
# Minimal record

- **Question:** Does the minimal record conform?
- **Outcome:** adopted
- **Date:** 2026-12-29
- **Evidence ledger:** #evidence-ledger

## Question

Does the minimal record conform?

## Method

Read the source.

## Evidence ledger

| claim | source | accessed | excerpt | supports |
|-------|--------|----------|---------|----------|
| A claim about the spec. | https://example.org/spec | 2026-12-29 | "quoted excerpt from the spec" | C-1 |

## Findings

- **C-1** [A] [load-bearing] A claim.

## Decision

Outcome: adopted. Revisit trigger: 2027-12-31. Follow-up: none.

## Review

Reviewer: the tester role. Review date: 2026-12-29.
'@
    $base = @($baseText -split "\r?\n")
    $last = $base.Count - 1

    $dash = [string][char]0x2014
    $accessGapExcerpt = 'ACCESS GAP: attempted a fetch of the page ' + $dash + ' the page returned nothing'

    # ---- C-1: the worked example is the conforming fixture -----------------
    $workedPath = Join-Path $script:RepoRoot 'docs/agentic-pipeline/source-trust-worked-example.md'
    $workedDisplay = 'docs/agentic-pipeline/source-trust-worked-example.md'
    $worked = Invoke-SourceTrustCheck -Path $workedPath -DisplayPath $workedDisplay -ResolveLinks $false -MaxLinks 20 -TimeoutSecs 5 -RepoRoot $script:RepoRoot
    $ok = ($worked.ExitCode -eq 0) -and ($worked.Codes.Count -eq 0) -and ($worked.Lines -contains 'RESULT: CONFORMING (violations=0)')
    & $emit 'worked example is the conforming fixture' $ok ('RESULT: CONFORMING (violations=0), exit ' + $worked.ExitCode + ', violations=' + $worked.Codes.Count)

    # ---- C-2: the #3469 record is the seeded-defect demonstration ----------
    $seedPath = Join-Path $script:RepoRoot 'research/spikes/3469-settings-design-direction.md'
    $seedDisplay = 'research/spikes/3469-settings-design-direction.md'
    $seed = Invoke-SourceTrustCheck -Path $seedPath -DisplayPath $seedDisplay -ResolveLinks $false -MaxLinks 20 -TimeoutSecs 5 -RepoRoot $script:RepoRoot
    $topLines = @(Get-CodeLines -Result $seed -Code 'SHAPE-TOP-BLOCK')
    $outLines = @(Get-CodeLines -Result $seed -Code 'SHAPE-OUTCOME')
    $urlLines = @(Get-CodeLines -Result $seed -Code 'CITATION-BARE-URL')
    $distinctUrlLines = @($urlLines | Sort-Object -Unique)
    $seedOk = $true
    if ($seed.ExitCode -ne 1) { $seedOk = $false }
    if ($seed.ViolationLines.Count -ne 42) { $seedOk = $false }
    if ((Get-CodeCount -Result $seed -Code 'SHAPE-TOP-BLOCK') -ne 4) { $seedOk = $false }
    if ((@($topLines -join ',') -ne '3,4,5,6')) { $seedOk = $false }
    if ((Get-CodeCount -Result $seed -Code 'SHAPE-OUTCOME') -ne 1) { $seedOk = $false }
    if ((@($outLines -join ',') -ne '5')) { $seedOk = $false }
    if ((Get-CodeCount -Result $seed -Code 'SHAPE-HEADING') -ne 6) { $seedOk = $false }
    if ((Get-CodeCount -Result $seed -Code 'SHAPE-LEDGER-COLUMNS') -ne 1) { $seedOk = $false }
    if ((Get-CodeCount -Result $seed -Code 'CITATION-BARE-URL') -ne 30) { $seedOk = $false }
    if ($distinctUrlLines.Count -ne 29) { $seedOk = $false }
    if (-not ($seed.Lines -contains 'RESULT: VIOLATIONS (n=42)')) { $seedOk = $false }
    & $emit '#3469 record is the seeded-defect demonstration' $seedOk ('exit ' + $seed.ExitCode + ', n=' + $seed.ViolationLines.Count + ', ' + (Get-CodeCountsText -Result $seed) + ', url lines=' + $distinctUrlLines.Count + ', url tokens=' + $urlLines.Count)

    # ---- pristine control --------------------------------------------------
    $r = Invoke-FixtureCheck -Lines $base
    $ok = ($r.ExitCode -eq 0) -and ($r.Codes.Count -eq 0)
    & $emit 'pristine minimal record conforms' $ok ('exit ' + $r.ExitCode + ', violations=' + (Get-CodeCountsText -Result $r))

    # ---- one planted-defect control per violation code ---------------------

    # 1. SHAPE-TOP-BLOCK
    $m = @($base); $m[2] = '- **Issue:** #1'
    $r = Invoke-FixtureCheck -Lines $m
    $ok = ($r.ExitCode -eq 1) -and ($r.Codes.Count -eq 1) -and ($r.Codes[0] -eq 'SHAPE-TOP-BLOCK') -and (@(Get-CodeLines -Result $r -Code 'SHAPE-TOP-BLOCK') -join ',') -eq '3'
    & $emit 'SHAPE-TOP-BLOCK planted defect' $ok ('exit ' + $r.ExitCode + ', ' + (Get-CodeCountsText -Result $r))

    # 2. SHAPE-OUTCOME
    $m = @($base); $m[3] = '- **Outcome:** maybe'
    $r = Invoke-FixtureCheck -Lines $m
    $ok = ($r.ExitCode -eq 1) -and ($r.Codes.Count -eq 1) -and ($r.Codes[0] -eq 'SHAPE-OUTCOME') -and (@(Get-CodeLines -Result $r -Code 'SHAPE-OUTCOME') -join ',') -eq '4'
    & $emit 'SHAPE-OUTCOME planted defect' $ok ('exit ' + $r.ExitCode + ', ' + (Get-CodeCountsText -Result $r))

    # 3. SHAPE-HEADING (the Method section removed)
    $m = @($base[0..10]) + @($base[15..$last])
    $r = Invoke-FixtureCheck -Lines $m
    $ok = ($r.ExitCode -eq 1) -and ($r.Codes.Count -eq 1) -and ($r.Codes[0] -eq 'SHAPE-HEADING') -and ($r.ViolationLines[0] -match '## Method missing')
    & $emit 'SHAPE-HEADING planted defect' $ok ('exit ' + $r.ExitCode + ', ' + (Get-CodeCountsText -Result $r))

    # 4. SHAPE-LEDGER-COLUMNS
    $m = @($base); $m[17] = '| claim | source | accessed | excerpt | evidence |'
    $r = Invoke-FixtureCheck -Lines $m
    $ok = ($r.ExitCode -eq 1) -and ($r.Codes.Count -eq 1) -and ($r.Codes[0] -eq 'SHAPE-LEDGER-COLUMNS') -and (@(Get-CodeLines -Result $r -Code 'SHAPE-LEDGER-COLUMNS') -join ',') -eq '18'
    & $emit 'SHAPE-LEDGER-COLUMNS planted defect' $ok ('exit ' + $r.ExitCode + ', ' + (Get-CodeCountsText -Result $r))

    # 5. FINDINGS-CLAIM-GRAMMAR
    $m = @($base[0..23]) + @('- C-2 [A] A bullet without the claim grammar.') + @($base[24..$last])
    $r = Invoke-FixtureCheck -Lines $m
    $ok = ($r.ExitCode -eq 1) -and ($r.Codes.Count -eq 1) -and ($r.Codes[0] -eq 'FINDINGS-CLAIM-GRAMMAR') -and (@(Get-CodeLines -Result $r -Code 'FINDINGS-CLAIM-GRAMMAR') -join ',') -eq '25'
    & $emit 'FINDINGS-CLAIM-GRAMMAR planted defect' $ok ('exit ' + $r.ExitCode + ', ' + (Get-CodeCountsText -Result $r))

    # 6. CLAIM-NO-LEDGER-ROW
    $m = @($base[0..23]) + @('- **C-2** [A] [load-bearing] Another claim with no ledger row.') + @($base[24..$last])
    $r = Invoke-FixtureCheck -Lines $m
    $ok = ($r.ExitCode -eq 1) -and ($r.Codes.Count -eq 1) -and ($r.Codes[0] -eq 'CLAIM-NO-LEDGER-ROW') -and ($r.ViolationLines[0] -match ':: C-2$')
    & $emit 'CLAIM-NO-LEDGER-ROW planted defect' $ok ('exit ' + $r.ExitCode + ', ' + (Get-CodeCountsText -Result $r))

    # 7. LEDGER-SOURCE-MISSING
    $m = @($base); $m[19] = '| A claim about the spec. |  | 2026-12-29 | "quoted excerpt from the spec" | C-1 |'
    $r = Invoke-FixtureCheck -Lines $m
    $ok = ($r.ExitCode -eq 1) -and ($r.Codes.Count -eq 1) -and ($r.Codes[0] -eq 'LEDGER-SOURCE-MISSING')
    & $emit 'LEDGER-SOURCE-MISSING planted defect' $ok ('exit ' + $r.ExitCode + ', ' + (Get-CodeCountsText -Result $r))

    # 8. LEDGER-SOURCE-UNLOCATOR
    $m = @($base); $m[19] = '| A claim about the spec. | the vendor docs | 2026-12-29 | "quoted excerpt from the spec" | C-1 |'
    $r = Invoke-FixtureCheck -Lines $m
    $ok = ($r.ExitCode -eq 1) -and ($r.Codes.Count -eq 1) -and ($r.Codes[0] -eq 'LEDGER-SOURCE-UNLOCATOR') -and ($r.ViolationLines[0] -match ':: the vendor docs$')
    & $emit 'LEDGER-SOURCE-UNLOCATOR planted defect' $ok ('exit ' + $r.ExitCode + ', ' + (Get-CodeCountsText -Result $r))

    # 9. LEDGER-ACCESSED-MISSING
    $m = @($base); $m[19] = '| A claim about the spec. | https://example.org/spec | 29 Dec 2026 | "quoted excerpt from the spec" | C-1 |'
    $r = Invoke-FixtureCheck -Lines $m
    $ok = ($r.ExitCode -eq 1) -and ($r.Codes.Count -eq 1) -and ($r.Codes[0] -eq 'LEDGER-ACCESSED-MISSING')
    & $emit 'LEDGER-ACCESSED-MISSING planted defect' $ok ('exit ' + $r.ExitCode + ', ' + (Get-CodeCountsText -Result $r))

    # 10. LEDGER-EXCERPT-MISSING
    $m = @($base); $m[19] = '| A claim about the spec. | https://example.org/spec | 2026-12-29 | see the page | C-1 |'
    $r = Invoke-FixtureCheck -Lines $m
    $ok = ($r.ExitCode -eq 1) -and ($r.Codes.Count -eq 1) -and ($r.Codes[0] -eq 'LEDGER-EXCERPT-MISSING')
    & $emit 'LEDGER-EXCERPT-MISSING planted defect' $ok ('exit ' + $r.ExitCode + ', ' + (Get-CodeCountsText -Result $r))

    # 11. LEDGER-SUPPORTS-UNKNOWN (a second row keeps C-1 supported)
    $m = @($base[0..19]) + @('| A claim about the spec. | https://example.org/spec | 2026-12-29 | "quoted excerpt from the spec" | C-9 |') + @('| A claim about the spec. | https://example.org/spec | 2026-12-29 | "quoted excerpt from the spec" | C-1 |') + @($base[20..$last])
    $r = Invoke-FixtureCheck -Lines $m
    $ok = ($r.ExitCode -eq 1) -and ($r.Codes.Count -eq 1) -and ($r.Codes[0] -eq 'LEDGER-SUPPORTS-UNKNOWN') -and ($r.ViolationLines[0] -match ':: C-9$')
    & $emit 'LEDGER-SUPPORTS-UNKNOWN planted defect' $ok ('exit ' + $r.ExitCode + ', ' + (Get-CodeCountsText -Result $r))

    # 12. SOURCE-UNRESOLVED (repo path:line whose file is absent)
    $m = @($base); $m[19] = '| A claim about the spec. | research/spikes/does-not-exist.md:10 | 2026-12-29 | "quoted excerpt from the spec" | C-1 |'
    $rMissing = Invoke-FixtureCheck -Lines $m
    $ok = ($rMissing.ExitCode -eq 1) -and ($rMissing.Codes.Count -eq 1) -and ($rMissing.Codes[0] -eq 'SOURCE-UNRESOLVED') -and ($rMissing.ViolationLines[0] -match 'file not found$')
    & $emit 'SOURCE-UNRESOLVED planted defect' $ok ('exit ' + $rMissing.ExitCode + ', ' + (Get-CodeCountsText -Result $rMissing))

    # 13. ACCESS-GAP-NOT-UNVERIFIED (access gap supporting an [A] claim)
    $m = @($base); $m[19] = '| A claim about the spec. | https://example.org/spec | 2026-12-29 | ' + $accessGapExcerpt + ' | C-1 |'
    $rAgNot = Invoke-FixtureCheck -Lines $m
    $ok = ($rAgNot.ExitCode -eq 1) -and ($rAgNot.Codes.Count -eq 1) -and ($rAgNot.Codes[0] -eq 'ACCESS-GAP-NOT-UNVERIFIED') -and ($rAgNot.ViolationLines[0] -match ':: C-1$')
    & $emit 'ACCESS-GAP-NOT-UNVERIFIED planted defect' $ok ('exit ' + $rAgNot.ExitCode + ', ' + (Get-CodeCountsText -Result $rAgNot))

    # 14. CITATION-BARE-URL
    $m = @($base[0..13]) + @('See https://example.org/bare for the details.') + @($base[14..$last])
    $r = Invoke-FixtureCheck -Lines $m
    $ok = ($r.ExitCode -eq 1) -and ($r.Codes.Count -eq 1) -and ($r.Codes[0] -eq 'CITATION-BARE-URL') -and ($r.ViolationLines[0] -match ':: https://example.org/bare$')
    & $emit 'CITATION-BARE-URL planted defect' $ok ('exit ' + $r.ExitCode + ', ' + (Get-CodeCountsText -Result $r))

    # ---- the two access-gap arms ------------------------------------------
    $m = @($base); $m[19] = '| A claim about the spec. | https://example.org/spec | 2026-12-29 | ' + $accessGapExcerpt + ' | C-1 |'; $m[23] = '- **C-1** [UNVERIFIED] [load-bearing] A claim.'
    $rAcc = Invoke-FixtureCheck -Lines $m
    $ok = ($rAcc.ExitCode -eq 0) -and ($rAcc.Codes.Count -eq 0)
    & $emit 'access-gap accepted arm (ACCESS GAP excerpt on an UNVERIFIED claim)' $ok ('exit ' + $rAcc.ExitCode + ', violations=' + (Get-CodeCountsText -Result $rAcc))

    $ok = ($rAcc.Codes.Count -eq 0) -and ($rAgNot.Codes.Count -eq 1) -and ($rAgNot.Codes[0] -eq 'ACCESS-GAP-NOT-UNVERIFIED')
    & $emit 'ACCESS-GAP-NOT-UNVERIFIED arm (same row on a non-UNVERIFIED claim)' $ok ('accepted arm exit ' + $rAcc.ExitCode + ', refused arm ' + (Get-CodeCountsText -Result $rAgNot))

    # ---- repo path:line resolution ----------------------------------------
    $m = @($base); $m[19] = '| A claim about the spec. | docs/agentic-pipeline/source-trust-worked-example.md:3 | 2026-12-29 | "quoted excerpt from the spec" | C-1 |'
    $rPos = Invoke-FixtureCheck -Lines $m
    $ok = ($rPos.ExitCode -eq 0) -and ($rPos.Codes.Count -eq 0)
    & $emit 'repo path:line resolves (positive)' $ok ('exit ' + $rPos.ExitCode + ', violations=' + (Get-CodeCountsText -Result $rPos))

    $m = @($base); $m[19] = '| A claim about the spec. | docs/agentic-pipeline/source-trust-worked-example.md:9999 | 2026-12-29 | "quoted excerpt from the spec" | C-1 |'
    $rLen = Invoke-FixtureCheck -Lines $m
    $ok = ($rLen.ExitCode -eq 1) -and ($rLen.Codes.Count -eq 1) -and ($rLen.Codes[0] -eq 'SOURCE-UNRESOLVED') -and ($rLen.ViolationLines[0] -match 'exceeds file length')
    if (-not ($rMissing.Codes.Count -eq 1 -and $rMissing.Codes[0] -eq 'SOURCE-UNRESOLVED')) { $ok = $false }
    & $emit 'repo path:line missing-file and beyond-length negatives' $ok ('missing file: ' + (Get-CodeCountsText -Result $rMissing) + '; beyond length: ' + (Get-CodeCountsText -Result $rLen))

    # ---- -ResolveLinks through the injectable probe stub ------------------
    $script:LinkProbe = { param($Url, $Timeout) return 'unavailable' }
    $rUn = Invoke-FixtureCheck -Lines $base -ResolveLinks $true -MaxLinks 20 -TimeoutSecs 5
    $script:LinkProbe = { param($Url, $Timeout) return 'false' }
    $rFalse = Invoke-FixtureCheck -Lines $base -ResolveLinks $true -MaxLinks 20 -TimeoutSecs 5
    $script:LinkProbe = { param($Url, $Timeout) return 'true' }
    $rTrue = Invoke-FixtureCheck -Lines $base -ResolveLinks $true -MaxLinks 20 -TimeoutSecs 5
    $script:LinkProbe = $null

    $ok = ($rUn.ExitCode -eq 2) -and ($rUn.GapLines.Count -eq 1) -and ($rUn.GapLines[0] -match '^GAP LINK-UNVERIFIED fixture\.md:20 :: https://example\.org/spec ') -and ($rUn.Lines -contains 'RESULT: FAIL-CLOSED (1 link(s) unverified)') -and ($rUn.Codes.Count -eq 0)
    & $emit '-ResolveLinks probe unavailable (GAP + FAIL-CLOSED)' $ok ('exit ' + $rUn.ExitCode + ', gaps=' + $rUn.GapLines.Count + ', violations=' + (Get-CodeCountsText -Result $rUn))

    $ok = ($rFalse.ExitCode -eq 1) -and ($rFalse.Codes.Count -eq 1) -and ($rFalse.Codes[0] -eq 'SOURCE-UNRESOLVED') -and ($rFalse.ViolationLines[0] -match 'did not resolve$')
    & $emit '-ResolveLinks probe returns false (SOURCE-UNRESOLVED)' $ok ('exit ' + $rFalse.ExitCode + ', ' + (Get-CodeCountsText -Result $rFalse))

    $ok = ($rTrue.ExitCode -eq 0) -and ($rTrue.Codes.Count -eq 0) -and ($rTrue.Lines -contains 'LINK-CHECK: attempted=1 resolved=1 unresolved=0 unverified=0')
    & $emit '-ResolveLinks probe returns true (conforming)' $ok ('exit ' + $rTrue.ExitCode + ', link-check line present=' + ($rTrue.Lines -contains 'LINK-CHECK: attempted=1 resolved=1 unresolved=0 unverified=0'))

    # ---- -MaxLinks overflow ------------------------------------------------
    $m = @($base[0..19]) + @('| A second claim. | https://example.org/second | 2026-12-29 | "a second excerpt" | C-1 |') + @($base[20..$last])
    $script:LinkProbe = { param($Url, $Timeout) return 'true' }
    $rOver = Invoke-FixtureCheck -Lines $m -ResolveLinks $true -MaxLinks 1 -TimeoutSecs 5
    $script:LinkProbe = $null
    $ok = ($rOver.ExitCode -eq 2) -and ($rOver.GapLines.Count -eq 1) -and ($rOver.GapLines[0] -match 'beyond -MaxLinks 1$') -and ($rOver.Lines -contains 'RESULT: FAIL-CLOSED (1 link(s) unverified)')
    & $emit '-MaxLinks overflow (GAP + FAIL-CLOSED)' $ok ('exit ' + $rOver.ExitCode + ', gaps=' + $rOver.GapLines.Count)

    # ---- the argument contract, across a process boundary ------------------
    $psExe = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'

    $code = -1
    & $psExe -NoProfile -ExecutionPolicy Bypass -File $SelfPath -BogusFlag | Out-Null
    $code = $LASTEXITCODE
    $ok = ($code -eq 2)
    & $emit 'unbound argument exits 2' $ok ('exit ' + $code)

    $code = -1
    & $psExe -NoProfile -ExecutionPolicy Bypass -File $SelfPath -ResolveLinks | Out-Null
    $code = $LASTEXITCODE
    $ok = ($code -eq 2)
    & $emit 'missing -File exits 2' $ok ('exit ' + $code)

    $code = -1
    & $psExe -NoProfile -ExecutionPolicy Bypass -File $SelfPath -File a.md -File b.md | Out-Null
    $code = $LASTEXITCODE
    $ok = ($code -eq 2)
    & $emit 'ambiguous -File exits 2' $ok ('exit ' + $code)

    # ---- cleanup and terminator -------------------------------------------
    foreach ($f in $script:TempFiles) {
        try { Remove-Item -LiteralPath $f -Force -ErrorAction SilentlyContinue } catch {}
    }

    if ($script:ControlFailed -gt 0) {
        Write-Output ('RESULT: SELFTEST FAILED (' + $script:ControlFailed + ' of ' + $script:ControlCount + ' controls failed)')
        exit 1
    }
    Write-Output ('RESULT: CLEAN (' + $script:ControlCount + ' controls)')
    exit 0
}

# == Argument contract ========================================================

$optSelfTest = $false
$optResolveLinks = $false
$optFile = ''
$fileCount = 0
$optMaxLinks = 20
$optTimeoutSecs = 5
$unknown = @()
$argError = ''
$argErrorReason = ''

$argList = @($args)
$ai = 0
while ($ai -lt $argList.Count) {
    $tok = [string]$argList[$ai]
    $key = $tok.ToLowerInvariant()
    if ($key -eq '-selftest') { $optSelfTest = $true; $ai++; continue }
    if ($key -eq '-resolvelinks') { $optResolveLinks = $true; $ai++; continue }
    if ($key -eq '-file' -or $key -eq '-maxlinks' -or $key -eq '-timeoutsecs') {
        $val = ''
        $haveVal = $false
        if (($ai + 1) -lt $argList.Count) {
            $candidate = [string]$argList[$ai + 1]
            if (-not $candidate.StartsWith('-')) { $val = $candidate; $haveVal = $true }
        }
        if (-not $haveVal) {
            $argError = 'ERROR: ' + $tok + ' requires a value'
            $argErrorReason = 'missing value for ' + $tok
            break
        }
        if ($key -eq '-file') {
            $fileCount++
            $optFile = $val
        } elseif ($key -eq '-maxlinks') {
            $parsed = 0
            if (-not [int]::TryParse($val, [ref]$parsed)) {
                $argError = 'ERROR: -MaxLinks is not an integer: ' + $val
                $argErrorReason = '-MaxLinks is not an integer'
                break
            }
            if ($parsed -lt 1) {
                $argError = 'ERROR: -MaxLinks must be at least 1: ' + $val
                $argErrorReason = '-MaxLinks out of range'
                break
            }
            $optMaxLinks = $parsed
        } else {
            $parsed = 0
            if (-not [int]::TryParse($val, [ref]$parsed)) {
                $argError = 'ERROR: -TimeoutSecs is not an integer: ' + $val
                $argErrorReason = '-TimeoutSecs is not an integer'
                break
            }
            if ($parsed -lt 1) {
                $argError = 'ERROR: -TimeoutSecs must be at least 1: ' + $val
                $argErrorReason = '-TimeoutSecs out of range'
                break
            }
            $optTimeoutSecs = $parsed
        }
        $ai += 2
        continue
    }
    $unknown += $tok
    $ai++
}

if ($argError -eq '' -and $unknown.Count -gt 0) {
    $argError = 'ERROR: unrecognised argument(s): ' + ($unknown -join ', ')
    $argErrorReason = 'unrecognised argument'
}

if ($argError -eq '' -and $fileCount -gt 1) {
    $argError = 'ERROR: -File is ambiguous: ' + $fileCount + ' values supplied'
    $argErrorReason = 'ambiguous -File'
}

if ($argError -eq '' -and $optSelfTest -and $fileCount -gt 0) {
    $argError = 'ERROR: -SelfTest does not read -File - run one per invocation'
    $argErrorReason = 'ambiguous -File'
}

if ($argError -eq '' -and (-not $optSelfTest) -and $fileCount -eq 0) {
    $argError = 'ERROR: -File <record.md> is required (or pass -SelfTest)'
    $argErrorReason = 'missing -File'
}

if ($argError -ne '') {
    Write-Output $argError
    Write-Output '       flags: -File <record.md>, -ResolveLinks, -MaxLinks <n>, -TimeoutSecs <n>, -SelfTest'
    Write-Output '       an invocation this script cannot interpret exits 2 (could not run), never 0'
    Write-Output ('RESULT: FAIL-CLOSED (' + $argErrorReason + ')')
    exit 2
}

if ($optSelfTest) {
    Invoke-SelfTest
}

# == The run ==================================================================

$result = $null
try {
    $result = Invoke-SourceTrustCheck -Path $optFile -DisplayPath $optFile -ResolveLinks $optResolveLinks -MaxLinks $optMaxLinks -TimeoutSecs $optTimeoutSecs -RepoRoot $script:RepoRoot
} catch {
    Write-Output ('FILE=' + $optFile)
    Write-Output ('RESULT: FAIL-CLOSED (unexpected error: ' + $_.Exception.Message + ')')
    exit 2
}

foreach ($line in $result.Lines) { Write-Output ([string]$line) }
exit $result.ExitCode
