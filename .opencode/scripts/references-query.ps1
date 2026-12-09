# references-query.ps1 - bounded retrieval from the pipeline reference store (#3351).
#
# The store (docs/agentic-pipeline/playbooks/references.md) is a multi-megabyte
# document of `### G-NNN: slug` guardrail records. A bare path has exactly one
# resolution for a reader - read the whole file - and no read argument can bound
# it. This tool is the bounded route: three modes, one record-shaped unit of
# retrieval, and a hard response cap.
#
# MODES (exactly one per invocation):
#   -Index              the record count FIRST, then `G-NNN slug L<a>-L<b>` per record
#   -Id G-NNN           that record: its heading, its line range, then its body verbatim
#   -Grep <regex>       every matching record (heading OR body) + `MATCHES: N`, plus
#                       up to -Context body lines per record
#
# REFUSED (exit 2, nothing of the store emitted):
#   no mode | -All | -Whole | -Full | -Raw | -MaxBytes above the absolute ceiling
#   | unknown argument | an argument the selected mode never reads (e.g. -Context with
#   -Index) | -Id for an absent record (the message names the id) | unreadable -Store
#   | an invalid -Grep regex
#
# EXIT CODES: 0 = answered within the cap (a -Grep with MATCHES: 0 IS an answer);
#             2 = refused / could not run. There is never a silent default and never a
#             partial whole store.
#
# READ-ONLY: this script never writes the store. There is no Set-Content, no
# Add-Content, no Out-File and no redirection to the store anywhere in this file.
#
# PowerShell 5.1: every string literal in this file is ASCII (a BOM-less .ps1 is
# decoded through the local ANSI code page, so a non-ASCII character inside a quoted
# string can unparse the whole script). Comments are ASCII too, deliberately.
#
# The store path is RESOLVED HERE (repo root from $PSScriptRoot), never supplied by a
# caller, so no caller needs the path. -Store is a test seam only.

$ErrorActionPreference = "Stop"

$HEADING_PATTERN = '^### G-\d{3}:'
$HEADING_CAPTURE = '^### (G-\d{3}):\s*(.*)$'
$DEFAULT_MAX_BYTES = 32768
$ABSOLUTE_MAX_BYTES = 131072
$STORE_RELATIVE = 'docs/agentic-pipeline/playbooks/references.md'

# Deterministic UTF-8 on stdout, no BOM, no host encoding in the way: the byte
# accounting below and the bytes a caller captures are then the same number.
$utf8 = New-Object System.Text.UTF8Encoding($false)
$writer = New-Object System.IO.StreamWriter([Console]::OpenStandardOutput(), $utf8)
$writer.AutoFlush = $true

function Write-Refusal {
  param([string]$Message)
  $writer.WriteLine('REFUSED: ' + $Message)
  $writer.WriteLine('REFUSED: allowed modes are -Index, -Id G-NNN, -Grep "<regex>" [-Context N]; response cap is 32768 bytes, absolute ceiling 131072 bytes; the whole store is never emitted.')
  $writer.Flush()
  exit 2
}

function Get-LineBytes {
  param([string]$Line)
  return ($utf8.GetByteCount($Line) + 2)
}

# --- argument parsing (manual, so an UNKNOWN argument is a typed refusal) --------
$mode = ''
$idValue = ''
$grepPattern = ''
$context = 0
$contextGiven = $false
$maxBytes = $DEFAULT_MAX_BYTES
$storePath = ''
$refusal = ''

$i = 0
while ($i -lt $args.Count) {
  $a = [string]$args[$i]
  if ($a -eq '-Index') {
    if ($mode -ne '') { $refusal = 'more than one mode given; exactly one of -Index, -Id, -Grep'; break }
    $mode = 'index'
    $i++
  }
  elseif ($a -eq '-Id') {
    if ($i + 1 -ge $args.Count) { $refusal = '-Id needs a value (G-NNN)'; break }
    if ($mode -ne '') { $refusal = 'more than one mode given; exactly one of -Index, -Id, -Grep'; break }
    $mode = 'id'
    $idValue = ([string]$args[$i + 1]).Trim()
    $i += 2
  }
  elseif ($a -eq '-Grep') {
    if ($i + 1 -ge $args.Count) { $refusal = '-Grep needs a value (a regular expression)'; break }
    if ($mode -ne '') { $refusal = 'more than one mode given; exactly one of -Index, -Id, -Grep'; break }
    $mode = 'grep'
    $grepPattern = [string]$args[$i + 1]
    $i += 2
  }
  elseif ($a -eq '-Context') {
    if ($i + 1 -ge $args.Count) { $refusal = '-Context needs a value (a line count)'; break }
    $parsed = 0
    if (-not [int]::TryParse([string]$args[$i + 1], [ref]$parsed)) { $refusal = '-Context needs an integer value'; break }
    $context = $parsed
    $contextGiven = $true
    $i += 2
  }
  elseif ($a -eq '-MaxBytes') {
    if ($i + 1 -ge $args.Count) { $refusal = '-MaxBytes needs a value (a byte count)'; break }
    $parsedMax = 0
    if (-not [int]::TryParse([string]$args[$i + 1], [ref]$parsedMax)) { $refusal = '-MaxBytes needs an integer value'; break }
    $maxBytes = $parsedMax
    $i += 2
  }
  elseif ($a -eq '-Store') {
    if ($i + 1 -ge $args.Count) { $refusal = '-Store needs a path'; break }
    $storePath = [string]$args[$i + 1]
    $i += 2
  }
  elseif ($a -eq '-All' -or $a -eq '-Whole' -or $a -eq '-Full' -or $a -eq '-Raw') {
    $refusal = 'a whole-store request is refused (' + $a + ')'
    break
  }
  else {
    $refusal = 'unknown argument: ' + $a
    break
  }
}

# --- refusals, evaluated BEFORE any store byte is emitted -----------------------
if ($refusal -ne '') { Write-Refusal $refusal }
if ($mode -eq '') { Write-Refusal 'no mode given' }
$modeLabel = '-Index'
if ($mode -eq 'id') { $modeLabel = '-Id' }
if ($mode -eq 'grep') { $modeLabel = '-Grep' }
if ($maxBytes -le 0) { Write-Refusal ('-MaxBytes must be a positive integer (got ' + $maxBytes + ')') }
if ($maxBytes -gt $ABSOLUTE_MAX_BYTES) { Write-Refusal ('-MaxBytes ' + $maxBytes + ' is above the absolute ceiling ' + $ABSOLUTE_MAX_BYTES) }
if ($contextGiven -and $mode -ne 'grep') { Write-Refusal ('-Context is read only by -Grep (mode is ' + $modeLabel + ')') }
if ($context -lt 0) { Write-Refusal ('-Context must be zero or positive (got ' + $context + ')') }
if ($mode -eq 'id' -and -not ($idValue -match '^G-\d{3}$')) { Write-Refusal ('-Id needs a record id of the form G-NNN (got "' + $idValue + '")') }

# --- resolve and read the store -------------------------------------------------
if ($storePath -eq '') {
  $repoRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
  $storePath = Join-Path $repoRoot $STORE_RELATIVE
}
if (-not (Test-Path -LiteralPath $storePath -PathType Leaf)) { Write-Refusal ('store not readable: ' + $storePath) }

$lines = $null
try {
  $lines = [System.IO.File]::ReadAllLines((Resolve-Path -LiteralPath $storePath).Path)
} catch {
  Write-Refusal ('store not readable: ' + $storePath)
}

# --- the record index (ONE tokenization: ^### G-\d{3}:) --------------------------
$records = New-Object System.Collections.ArrayList
$current = $null
for ($n = 0; $n -lt $lines.Length; $n++) {
  if ([regex]::IsMatch($lines[$n], $HEADING_PATTERN)) {
    if ($null -ne $current) {
      $current.EndIdx = $n - 1
      $current.End = $n
      [void]$records.Add($current)
    }
    $m = [regex]::Match($lines[$n], $HEADING_CAPTURE)
    $current = New-Object PSObject -Property @{
      Id       = $m.Groups[1].Value
      Slug     = $m.Groups[2].Value.Trim()
      Heading  = $lines[$n]
      StartIdx = $n
      EndIdx   = $n
      Start    = $n + 1
      End      = $n + 1
    }
  }
}
if ($null -ne $current) {
  $current.EndIdx = $lines.Length - 1
  $current.End = $lines.Length
  [void]$records.Add($current)
}

# --- -Index ---------------------------------------------------------------------
if ($mode -eq 'index') {
  $header = 'INDEX: ' + $records.Count + ' records'
  $rows = New-Object System.Collections.ArrayList
  foreach ($r in $records) {
    [void]$rows.Add($r.Id + ' ' + $r.Slug + ' L' + $r.Start + '-' + $r.End)
  }

  $used = Get-LineBytes $header
  $shown = 0
  foreach ($row in $rows) {
    $cost = Get-LineBytes $row
    $tail = Get-LineBytes ('TRUNCATED: showing ' + ($shown + 1) + ' of ' + $records.Count)
    if (($used + $cost + $tail) -gt $maxBytes) { break }
    $used += $cost
    $shown++
  }

  $writer.WriteLine($header)
  for ($k = 0; $k -lt $shown; $k++) { $writer.WriteLine($rows[$k]) }
  if ($shown -lt $rows.Count) {
    $writer.WriteLine('TRUNCATED: showing ' + $shown + ' of ' + $records.Count)
  }
  $writer.Flush()
  exit 0
}

# --- -Id ------------------------------------------------------------------------
if ($mode -eq 'id') {
  $target = $null
  foreach ($r in $records) { if ($r.Id -eq $idValue) { $target = $r; break } }
  if ($null -eq $target) { Write-Refusal ('no record ' + $idValue + ' in the store') }

  $answer = New-Object System.Collections.ArrayList
  [void]$answer.Add($target.Heading)
  [void]$answer.Add('L' + $target.Start + '-' + $target.End)
  for ($n = $target.StartIdx + 1; $n -le $target.EndIdx; $n++) { [void]$answer.Add($lines[$n]) }

  $totalBytes = 0
  foreach ($l in $answer) { $totalBytes += Get-LineBytes $l }

  if ($totalBytes -le $maxBytes) {
    foreach ($l in $answer) { $writer.WriteLine($l) }
    $writer.Flush()
    exit 0
  }

  # The heading and the line range are the record's identity: always emitted.
  $fixed = (Get-LineBytes $answer[0]) + (Get-LineBytes $answer[1])
  $used = $fixed
  $emitted = 2
  for ($n = 2; $n -lt $answer.Count; $n++) {
    $cost = Get-LineBytes $answer[$n]
    $tail = Get-LineBytes ('TRUNCATED: ' + ($used + $cost) + ' of ' + $totalBytes + ' bytes')
    if (($used + $cost + $tail) -gt $maxBytes) { break }
    $used += $cost
    $emitted++
  }
  for ($n = 0; $n -lt $emitted; $n++) { $writer.WriteLine($answer[$n]) }
  $writer.WriteLine('TRUNCATED: ' + $used + ' of ' + $totalBytes + ' bytes')
  $writer.Flush()
  exit 0
}

# --- -Grep ----------------------------------------------------------------------
$regex = $null
try {
  $regex = New-Object System.Text.RegularExpressions.Regex($grepPattern)
} catch {
  Write-Refusal ('-Grep needs a valid regular expression (got "' + $grepPattern + '")')
}

$matched = New-Object System.Collections.ArrayList
$hitAt = @{}
foreach ($r in $records) {
  $where = -2
  if ($regex.IsMatch($r.Heading)) { $where = -1 }
  else {
    for ($n = $r.StartIdx + 1; $n -le $r.EndIdx; $n++) {
      if ($regex.IsMatch($lines[$n])) { $where = $n; break }
    }
  }
  if ($where -ne -2) {
    $hitAt[$r.Id] = $where
    [void]$matched.Add($r)
  }
}

$header = 'MATCHES: ' + $matched.Count
if ($matched.Count -eq 0) {
  $writer.WriteLine($header)
  $writer.Flush()
  exit 0
}

# Bound first, print second: the count line is the FIRST line of the answer, so
# how many blocks fit has to be decided before anything is written.
$used = Get-LineBytes $header
$fitting = New-Object System.Collections.ArrayList
foreach ($r in $matched) {
  $blockLines = New-Object System.Collections.ArrayList
  [void]$blockLines.Add('### ' + $r.Id + ': ' + $r.Slug + ' L' + $r.Start + '-' + $r.End)
  $from = $r.StartIdx + 1
  if ($hitAt[$r.Id] -ge 0) { $from = $hitAt[$r.Id] }
  $last = $from + $context - 1
  if ($last -gt $r.EndIdx) { $last = $r.EndIdx }
  for ($n = $from; $n -le $last; $n++) { [void]$blockLines.Add('  ' + $lines[$n]) }

  $cost = 0
  foreach ($l in $blockLines) { $cost += Get-LineBytes $l }
  $tail = Get-LineBytes ('TRUNCATED: showing ' + ($fitting.Count + 1) + ' of ' + $matched.Count)
  if (($used + $cost + $tail) -gt $maxBytes) { break }
  $used += $cost
  [void]$fitting.Add($blockLines)
}

$writer.WriteLine($header)
foreach ($blockLines in $fitting) {
  foreach ($l in $blockLines) { $writer.WriteLine($l) }
}
if ($fitting.Count -lt $matched.Count) {
  $writer.WriteLine('TRUNCATED: showing ' + $fitting.Count + ' of ' + $matched.Count)
}
$writer.Flush()
exit 0
