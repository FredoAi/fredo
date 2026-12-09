<#
  Spec #3357 - NFR-2 / NFR-3 / NFR-6: the static census of ONE committed script.

  Three questions, three answers, one file read:
    * NON-ASCII inside a QUOTED REGION. PowerShell 5.1 decodes a BOM-less .ps1 through the local
      ANSI code page, so a UTF-8 character inside a quoted string can terminate the string and
      unparse the whole script. The scan is over the PARSER'S STRING TOKENS, so comment prose is
      exempt BY TOKEN KIND (a blanket byte scan would redden the file for its comments).
    * PS-AST PARSE ERRORS from the PowerShell parser itself.
    * WRITE-CMDLET hits: the AST command census (actual invocations, not mentions in comments),
      plus static-member writes (`[System.IO.File]::Write*`), plus elevation / network /
      Add-Type hits.

  WHAT THIS PROBE REFUSES TO DO: it never reports "clean" when it could not look. A missing
  file, an unreadable file, a parser that threw, or a token list of zero are INSTRUMENT
  FAILURES. The positive control that the write-census CAN see a write is the caller's: run the
  same probe with `-Script .opencode/scripts/build-output-gc.ps1` (which demonstrably deletes)
  and the count must be above zero. A zero from a census that has never been shown to fire is
  not evidence (NFR-6).

  Exit codes (argument contract; never a default):
    0 = the script was read and every census printed. Hit counts are READINGS - the row judges
        them. A clean census from an unexercised control is "not yet shown to discriminate".
    2 = INSTRUMENT FAILURE - no -Script, the file is missing/unreadable/empty, the parser threw,
        or the token list came back empty.

  Usage:
    powershell -NoProfile -File .opencode/tests/build-output-gc/scripts/probe-script-static.ps1 -Script .opencode/scripts/disk-space-guard.ps1
    powershell -NoProfile -File .opencode/tests/build-output-gc/scripts/probe-script-static.ps1 -Script .opencode/scripts/build-output-gc.ps1

  ASCII only: PowerShell 5.1 decodes a BOM-less .ps1 through the local ANSI code page.
#>
[CmdletBinding()]
param(
  [string]$Script = '',
  [string]$RepoRoot = ''
)

$ErrorActionPreference = 'Stop'

function Resolve-RepoRoot {
  param([string]$Explicit)
  if ($Explicit -and $Explicit.Trim().Length -gt 0) {
    return [System.IO.Path]::GetFullPath($Explicit)
  }
  return [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..\..\..'))
}

function Exit-InstrumentFailure {
  param([string]$Detail)
  Write-Output ("INSTRUMENT FAILURE: {0}" -f $Detail)
  Write-Output 'READING=none'
  exit 2
}

$root = Resolve-RepoRoot $RepoRoot
Write-Output 'PROBE=script-static'
Write-Output ("REPO_ROOT={0}" -f $root)

if (-not $Script -or $Script.Trim().Length -eq 0) {
  Exit-InstrumentFailure 'no -Script was given; this probe reads exactly one committed script'
}
$abs = $Script
if (-not [System.IO.Path]::IsPathRooted($abs)) {
  $abs = Join-Path $root $abs
}
$abs = [System.IO.Path]::GetFullPath($abs)
Write-Output ("SUBJECT={0}" -f $abs)

if (-not (Test-Path -LiteralPath $abs)) {
  Exit-InstrumentFailure ("the script is missing: {0}" -f $abs)
}
$info = Get-Item -LiteralPath $abs
if ($info.PSIsContainer) {
  Exit-InstrumentFailure ("the path is a directory, not a script: {0}" -f $abs)
}

# The BYTE reading (not Get-Content without -Encoding, which silently decodes and can hide a
# non-ASCII byte). The byte count is the honest complement to the token-level scan below.
try {
  $bytes = [System.IO.File]::ReadAllBytes($abs)
} catch {
  Exit-InstrumentFailure ("the script could not be read as bytes: {0} ({1})" -f $abs, $_.Exception.Message)
}
Write-Output ("BYTES={0}" -f $bytes.Length)
if ($bytes.Length -eq 0) {
  Exit-InstrumentFailure 'the script is empty (0 bytes)'
}
$nonAsciiBytes = 0
foreach ($b in $bytes) { if ($b -gt 127) { $nonAsciiBytes += 1 } }
Write-Output ("NON_ASCII_BYTES_TOTAL={0}" -f $nonAsciiBytes)

# ---- The parser. A parser that throws is an instrument failure; parse ERRORS are a subject
#      reading and are printed below.
# `$parseErrors` (never `$errors`): PowerShell variable names are CASE-INSENSITIVE, so `$errors`
# IS the automatic `$Error` collection and assigning to it clobbers the host's error record.
$tokens = $null
$parseErrors = $null
$ast = $null
try {
  $ast = [System.Management.Automation.Language.Parser]::ParseFile($abs, [ref]$tokens, [ref]$parseErrors)
} catch {
  Exit-InstrumentFailure ("the PowerShell parser threw on this file: {0} ({1})" -f $abs, $_.Exception.Message)
}
if ($null -eq $tokens -or $tokens.Count -eq 0) {
  Exit-InstrumentFailure 'the parser returned zero tokens; the file could not be lexed'
}
Write-Output ("TOKEN_COUNT={0}" -f $tokens.Count)

$errCount = 0
if ($null -ne $parseErrors) { $errCount = @($parseErrors).Count }
Write-Output ("PARSE_ERRORS={0}" -f $errCount)
foreach ($e in @($parseErrors)) {
  Write-Output ("PARSE_ERROR line={0} id={1} text={2}" -f $e.Extent.StartLineNumber, $e.ErrorId, $e.Message)
}

# ---- NON-ASCII inside a QUOTED REGION: string tokens only, so comments are exempt by KIND.
$stringKinds = @('StringLiteral', 'StringExpandable', 'HereStringLiteral', 'HereStringExpandable')
$stringTokens = @($tokens | Where-Object { $stringKinds -contains [string]$_.Kind })
Write-Output ("STRING_TOKEN_COUNT={0}" -f $stringTokens.Count)

$quotedHits = @()
foreach ($t in $stringTokens) {
  $bad = 0
  foreach ($ch in $t.Text.ToCharArray()) { if ([int]$ch -gt 127) { $bad += 1 } }
  if ($bad -gt 0) {
    $quotedHits += ("line={0} kind={1} nonAsciiChars={2}" -f $t.Extent.StartLineNumber, $t.Kind, $bad)
  }
}
Write-Output ("NON_ASCII_IN_QUOTED_REGION={0}" -f $quotedHits.Count)
foreach ($h in $quotedHits) { Write-Output ("QUOTED_NON_ASCII {0}" -f $h) }

# ---- WRITE CMDLETS: the AST COMMAND census (real invocations; a mention in a comment is not a
#      command and is correctly absent).
$commands = @()
if ($null -ne $ast) {
  $commands = @($ast.FindAll({ param($n) $n -is [System.Management.Automation.Language.CommandAst] }, $true))
}
Write-Output ("COMMAND_AST_COUNT={0}" -f $commands.Count)
if ($commands.Count -eq 0) {
  Exit-InstrumentFailure 'the AST carries zero command nodes; a census over zero commands cannot speak about writes'
}

$writeNames = @('Remove-Item', 'Set-Content', 'Add-Content', 'Clear-Content', 'New-Item', 'Out-File', 'Move-Item', 'Copy-Item', 'Remove-ItemProperty', 'Set-Item', 'Set-ItemProperty', 'New-ItemProperty', 'Export-Csv', 'Tee-Object')
$writeHits = @()
$distinctNames = @{}
foreach ($c in $commands) {
  $name = $c.GetCommandName()
  if (-not $name) { continue }
  $distinctNames[$name] = 1
  if ($writeNames -contains $name) {
    $writeHits += ("line={0} command={1}" -f $c.Extent.StartLineNumber, $name)
  }
}
Write-Output ("DISTINCT_COMMANDS={0}" -f (($distinctNames.Keys | Sort-Object) -join ','))
Write-Output ("WRITE_COMMAND_HITS={0}" -f $writeHits.Count)
foreach ($h in $writeHits) { Write-Output ("WRITE_COMMAND {0}" -f $h) }

# ---- STATIC-MEMBER WRITES ([System.IO.File]::WriteAllText and friends). These are NOT command
#      nodes, so a command census alone would miss them. The member set is NARROW on purpose: a
#      prefix match on `Replace`/`Create` would redden a correct script for an ordinary STRING
#      member (`'a/b'.Replace('/','\')`), which is a false positive, not a write.
$memberCalls = @()
if ($null -ne $ast) {
  $memberCalls = @($ast.FindAll({ param($n) $n -is [System.Management.Automation.Language.InvokeMemberExpressionAst] }, $true))
}
Write-Output ("MEMBER_CALL_COUNT={0}" -f $memberCalls.Count)
$fileWriteMembers = @('WriteAllText', 'WriteAllBytes', 'WriteAllLines', 'AppendAllText', 'AppendAllLines', 'AppendAllBytes', 'CreateText', 'OpenWrite', 'Delete', 'Move', 'Copy', 'Replace')
# The last four (`Delete`/`Move`/`Copy`/`Replace`) are ALSO ordinary string members, so they count
# only when the receiver is a `System.IO.*` type. Without that guard the probe would redden a
# correct script for `'a/b'.Replace('/','\')`.
$ambiguousMembers = @('Delete', 'Move', 'Copy', 'Replace')
$fileWriteHits = @()
foreach ($m in $memberCalls) {
  $memberName = [string]$m.Member.Value
  if ($fileWriteMembers -notcontains $memberName) { continue }
  $typeText = ''
  if ($m.Expression -is [System.Management.Automation.Language.TypeExpressionAst]) {
    $typeText = [string]$m.Expression.TypeName.FullName
  }
  if ($ambiguousMembers -contains $memberName -and $typeText -notlike 'System.IO.*') { continue }
  $fileWriteHits += ("line={0} type={1} member={2}" -f $m.Extent.StartLineNumber, $typeText, $memberName)
}
Write-Output ("FILE_WRITE_HITS={0}" -f $fileWriteHits.Count)
foreach ($h in $fileWriteHits) { Write-Output ("FILE_WRITE {0}" -f $h) }

# ---- ELEVATION / NETWORK / Add-Type. The AC's scope is exactly three: elevation, network
#      cmdlets, and external-assembly Add-Type. A BROADER set would redden a correct script (the
#      GC legitimately uses Start-Process and System.Diagnostics.Process), so those are reported
#      in a SEPARATE informational census below and never counted as risk hits.
$riskNames = @('Add-Type', 'Invoke-WebRequest', 'Invoke-RestMethod', 'Start-BitsTransfer', 'Invoke-Command', 'Register-ScheduledTask')
$infoNames = @('Start-Process', 'New-Object', 'Get-CimInstance', 'Get-Process')
$riskHits = @()
$infoHits = @()
foreach ($c in $commands) {
  $name = $c.GetCommandName()
  if (-not $name) { continue }
  if ($riskNames -contains $name) {
    $riskHits += ("line={0} command={1}" -f $c.Extent.StartLineNumber, $name)
  }
  if ($infoNames -contains $name) {
    $infoHits += ("line={0} command={1}" -f $c.Extent.StartLineNumber, $name)
  }
  $elems = @($c.CommandElements)
  for ($k = 0; $k -lt $elems.Count; $k++) {
    $el = $elems[$k]
    if ($el -is [System.Management.Automation.Language.CommandParameterAst]) {
      if ([string]$el.ParameterName -eq 'Verb' -and ($k + 1) -lt $elems.Count) {
        $val = [string]$elems[$k + 1].Extent.Text
        if ($val -match 'RunAs') {
          $riskHits += ("line={0} parameter=-Verb {1}" -f $el.Extent.StartLineNumber, $val)
        }
      }
    }
  }
}
# A raw-text backup for the spellings that can hide in a string or a variable rather than in a
# command node: `RunAsAdministrator` (a runspace/principal property) and the network download
# members that are method calls, not cmdlets. COMMENT lines are skipped: a comment saying "no
# elevation here" is not an elevation, and reddening a correct script on its own prose is a false
# positive.
$text = [System.IO.File]::ReadAllText($abs)
$lineNo = 0
$rawHits = @()
foreach ($l in ($text -split "`r?`n")) {
  $lineNo += 1
  $trimmed = $l.TrimStart()
  if ($trimmed.StartsWith('#')) { continue }
  if ($l.IndexOf('RunAsAdministrator', [System.StringComparison]::OrdinalIgnoreCase) -ge 0) {
    $rawHits += ("line={0} text=RunAsAdministrator" -f $lineNo)
  }
  if ($l.IndexOf('DownloadString', [System.StringComparison]::OrdinalIgnoreCase) -ge 0) {
    $rawHits += ("line={0} text=DownloadString" -f $lineNo)
  }
  if ($l.IndexOf('DownloadFile', [System.StringComparison]::OrdinalIgnoreCase) -ge 0) {
    $rawHits += ("line={0} text=DownloadFile" -f $lineNo)
  }
}
foreach ($h in $rawHits) { $riskHits += $h }
Write-Output ("ELEVATION_NETWORK_HITS={0}" -f $riskHits.Count)
foreach ($h in $riskHits) { Write-Output ("RISK {0}" -f $h) }
Write-Output ("INFO_OTHER_HITS={0}" -f $infoHits.Count)
foreach ($h in $infoHits) { Write-Output ("INFO {0}" -f $h) }

Write-Output 'READING=ok'
exit 0
