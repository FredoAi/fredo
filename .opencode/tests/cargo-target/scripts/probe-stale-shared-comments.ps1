<#
  Spec #3548 (cargo-target) F-10 - the AC4 stale-wording census over TRACKED files.

  WHAT IT READS (two tiers over ONE universe)
    UNIVERSE: `git ls-files` - the TRACKED file set, which is AC4's own word
      ("every TRACKED comment"), narrowed to text extensions. An untracked file
      (.cargo/config.toml, .opencode/tmp/**) is out of scope by construction.

    Tier A - the RETIRED CUDA build-tree wording. The two tokens are spelled BY
      CONSTRUCTION ('CMake' + '/' + 'CUDA' and 'C++' + '/' + 'CUDA') so this
      probe's own text is not a hit against itself (G-431). Every hit is printed
      with file:line:text and classified NEGATED (the line carries a negation
      word: not / no / never / without / retired / dropped) or CHARACTERISING.
      The classification is a FIRST CUT, not the verdict: the row judges each
      CHARACTERISING hit by quoting the sentence (G-477 polarity).

    Tier B - the still-correct CONTROL files that must STILL carry the historical
      nvcc/cicc/ptxas rationale (why CUDA is not compiled). A scan that finds
      none of the six controls has not looked (G-469): exit 2, never a clean bill.

  EXIT CODES: 0 = every census printed (the counts are READINGS the row judges);
  2 = INSTRUMENT FAILURE (git missing, not a repository, too few tracked text
  files, or the control census read zero).
  ASCII only: PowerShell 5.1 decodes a BOM-less .ps1 through the local code page.
#>
[CmdletBinding()]
param(
  [string]$RepoRoot = '',
  [int]$MinScannedFiles = 100
)

$ErrorActionPreference = 'Stop'

function Get-Root {
  if ($RepoRoot -and $RepoRoot.Trim().Length -gt 0) { return [System.IO.Path]::GetFullPath($RepoRoot) }
  return [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..\..\..'))
}

function Stop-Instrument {
  param([string]$Detail)
  Write-Output ("INSTRUMENT FAILURE: {0}" -f $Detail)
  Write-Output 'READING=none'
  exit 2
}

$root = Get-Root
$self = ''
try { $self = [System.IO.Path]::GetFullPath($MyInvocation.MyCommand.Path) } catch { $self = '' }
if (-not $self -and $PSCommandPath) { $self = [System.IO.Path]::GetFullPath($PSCommandPath) }

# Tokens built from character codes: this probe must not be a hit against itself.
$tierATokens = @((('CMake') + [char]47 + ('CUDA')), (('C++') + [char]47 + ('CUDA')))
$tierBPattern = 'nvcc|cicc|ptxas'
$negationPattern = '(?i)\b(not|no|never|without|retired|dropped)\b'

$textExts = @('.ps1', '.psm1', '.md', '.yml', '.yaml', '.rs', '.ts', '.tsx', '.toml', '.json', '.txt', '.cfg', '.mjs', '.js')
$textNames = @('.gitignore', '.gitattributes')
$retiredSurfaces = @('.gitignore', '.github/workflows/validate.yml', '.opencode/skills/pipeline-state/validate-yml-pending-3200.yml')
$controlFiles = @(
  'apps/tauri/src-tauri/Cargo.toml',
  '.github/workflows/validate.yml',
  '.opencode/skills/pipeline-state/validate-yml-pending-3200.yml',
  'docs/FAQ.md',
  'docs/THIRD_PARTY_NOTICES.md',
  'docs/ENGINEERING_RULES.md'
)

Write-Output 'PROBE=stale-shared-comments'
Write-Output ("REPO_ROOT={0}" -f $root)
Write-Output 'SCAN_UNIVERSE=git ls-files'
Write-Output ("TIER_A_TOKEN_A={0}" -f $tierATokens[0])
Write-Output ("TIER_A_TOKEN_B={0}" -f $tierATokens[1])
Write-Output ("TIER_B_PATTERN={0}" -f $tierBPattern)

if ($null -eq (Get-Command git -ErrorAction SilentlyContinue)) { Stop-Instrument 'git is not on PATH' }

$trackedRaw = @()
$trackedCode = -1
try {
  $trackedRaw = & git -C $root ls-files 2>&1
  $trackedCode = $LASTEXITCODE
}
catch {
  Stop-Instrument ("git ls-files could not run: {0}" -f $_.Exception.Message)
}
if ($trackedCode -ne 0) { Stop-Instrument ("git ls-files exited {0}: {1}" -f $trackedCode, ((@($trackedRaw) | ForEach-Object { "$_" }) -join ' ')) }
$tracked = @($trackedRaw | ForEach-Object { "$_" } | Where-Object { $_.Trim().Length -gt 0 })
Write-Output ("TRACKED_FILES={0}" -f $tracked.Count)

$scanned = 0
$selfExcluded = 'none'
$tierA = @()
$tierBHits = @{}

foreach ($rel in $tracked) {
  $name = [System.IO.Path]::GetFileName($rel)
  $ext = [System.IO.Path]::GetExtension($rel).ToLowerInvariant()
  $isText = ($textExts -contains $ext) -or ($textNames -contains $name)
  if (-not $isText) { continue }
  $full = Join-Path $root ($rel -replace '/', '\')
  $fullResolved = ''
  try { $fullResolved = [System.IO.Path]::GetFullPath($full) } catch { continue }
  if ($self -and ($fullResolved -eq $self)) { $selfExcluded = $rel; continue }
  if (-not (Test-Path -LiteralPath $fullResolved -PathType Leaf)) { continue }

  $lines = @()
  try { $lines = [System.IO.File]::ReadAllLines($fullResolved) } catch { continue }
  $scanned++

  for ($i = 0; $i -lt $lines.Count; $i++) {
    $line = $lines[$i]
    if ($null -eq $line) { continue }
    $isHit = $false
    foreach ($tok in $tierATokens) {
      if ($line.Contains($tok)) { $isHit = $true; break }
    }
    if ($isHit) {
      $clipped = $line.Trim()
      if ($clipped.Length -gt 180) { $clipped = $clipped.Substring(0, 180) + '...' }
      $kind = 'CHARACTERISING'
      if ($line -match $negationPattern) { $kind = 'NEGATED' }
      $tierA += @{ Path = $rel; Line = ($i + 1); Kind = $kind; Text = $clipped }
    }
    if ($controlFiles -contains $rel) {
      if ($line -match $tierBPattern) {
        if (-not $tierBHits.ContainsKey($rel)) { $tierBHits[$rel] = 0 }
        $tierBHits[$rel] = $tierBHits[$rel] + 1
      }
    }
  }
}

Write-Output ("SCANNED_FILES={0}" -f $scanned)
if ($scanned -lt $MinScannedFiles) {
  Stop-Instrument ("only {0} tracked text files were scanned (floor {1}) - the universe is not the repository" -f $scanned, $MinScannedFiles)
}
Write-Output ("TIER_A_SELF_EXCLUDED={0}" -f $selfExcluded)

# Tier A: per-file counts for the retired surfaces (printed even at zero).
foreach ($surf in $retiredSurfaces) {
  $n = @($tierA | Where-Object { $_.Path -eq $surf }).Count
  Write-Output ("TIER_A_SURFACE {0} hits={1}" -f $surf, $n)
}
foreach ($h in $tierA) {
  Write-Output ("TIER_A_HIT {0}:{1} [{2}] {3}" -f $h.Path, $h.Line, $h.Kind, $h.Text)
}
$negated = @($tierA | Where-Object { $_.Kind -eq 'NEGATED' }).Count
$characterising = @($tierA | Where-Object { $_.Kind -eq 'CHARACTERISING' }).Count
Write-Output ("TIER_A_TOTAL={0}" -f $tierA.Count)
Write-Output ("TIER_A_NEGATED={0}" -f $negated)
Write-Output ("TIER_A_CHARACTERISING={0}" -f $characterising)

# Tier B: the still-correct controls.
$controlsWithHits = 0
foreach ($c in $controlFiles) {
  $n = 0
  if ($tierBHits.ContainsKey($c)) { $n = $tierBHits[$c] }
  if ($n -ge 1) { $controlsWithHits++ }
  Write-Output ("TIER_B_FILE {0} hits={1}" -f $c, $n)
}
Write-Output ("TIER_B_CONTROLS_WITH_HITS={0}/{1}" -f $controlsWithHits, $controlFiles.Count)
if ($controlsWithHits -lt $controlFiles.Count) {
  Stop-Instrument ("the control census read {0} of {1} - a scan that cannot see the historical rationale has not looked" -f $controlsWithHits, $controlFiles.Count)
}

Write-Output 'READING=ok'
exit 0
