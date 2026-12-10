# Spec #3383 - companion-overlay : import/export symbol resolver (committed diagnostic fixture)
#
# WHY THIS FILE EXISTS
#   0xc0000139 STATUS_ENTRYPOINT_NOT_FOUND names neither the module nor the symbol to
#   the caller. Module-level resolution (pe-import-report.ps1) can be clean while a
#   SYMBOL is missing, which is the shape seen on the ST-1 probe example. This script
#   diffs the executable's imported symbol names against the export tables of the
#   sibling DLLs it resolves to, using the MSVC toolchain's dumpbin (the same toolset
#   the crate is built with), and prints ONLY the unresolved pairs.
#
# WHAT IT DOES
#   -Exe <path>: for the executable and every sibling DLL that the executable imports,
#   runs `dumpbin /imports` (exe) and `dumpbin /exports` (each sibling), then reports
#   every (module, symbol) pair the exe imports that the module does not export.
#   Read-only: it reads PE files and runs dumpbin; it starts no product process.
#
# CONTRACT
#   Stdout: EXE=, DUMPBIN=, IMPORTED_SYMBOLS=<n>, EXPORTS <dll>=<n> per sibling,
#   MISSING_SYMBOL <dll>!<symbol> per unresolved pair, MISSING=<n>,
#   RESULT=OK (exit 0) / RESULT=FAILED (exit 2) when dumpbin cannot be found.
#
# THIS FILE IS ASCII ONLY ON PURPOSE (PowerShell 5.1 ANSI decoding).

[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [string]$Exe
)

$ErrorActionPreference = 'Stop'

function Fail {
    param([string]$Reason)
    Write-Output ("REASON=" + $Reason)
    Write-Output 'RESULT=FAILED'
    exit 2
}

if (-not (Test-Path -LiteralPath $Exe -PathType Leaf)) { Fail ('exe-absent (' + $Exe + ')') }
$exePath = (Resolve-Path -LiteralPath $Exe).Path
$appDir = Split-Path -Parent $exePath

# ---- locate dumpbin -------------------------------------------------------
$dumpbin = ''
$candidates = @()
foreach ($root in @("${env:ProgramFiles(x86)}\Microsoft Visual Studio", "$env:ProgramFiles\Microsoft Visual Studio")) {
    if ([string]::IsNullOrWhiteSpace($root)) { continue }
    if (-not (Test-Path -LiteralPath $root)) { continue }
    $candidates += @(Get-ChildItem -Path $root -Recurse -Filter 'dumpbin.exe' -File -ErrorAction SilentlyContinue |
        Where-Object { $_.FullName -match 'Hostx64\\x64' } |
        Sort-Object FullName -Descending)
}
if ($candidates.Count -gt 0) { $dumpbin = $candidates[0].FullName }
if ([string]::IsNullOrWhiteSpace($dumpbin)) { Fail 'dumpbin-not-found (MSVC toolset absent)' }
Write-Output ("EXE=" + $exePath)
Write-Output ("DUMPBIN=" + $dumpbin)

function Get-DumpbinLines {
    param([string]$Path, [string]$Mode)
    $raw = & $dumpbin /nologo $Mode $Path 2>&1
    return @($raw | ForEach-Object { [string]$_ })
}

# ---- the population: the executable plus every sibling DLL ----------------
$images = New-Object System.Collections.ArrayList
[void]$images.Add([pscustomobject]@{ Name = (Split-Path -Leaf $exePath); Path = $exePath })
foreach ($f in @(Get-ChildItem -Path $appDir -Filter '*.dll' -File -ErrorAction SilentlyContinue)) {
    [void]$images.Add([pscustomobject]@{ Name = $f.Name; Path = $f.FullName })
}
Write-Output ("IMAGES=" + $images.Count)

# ---- parse every image's imported symbols, keyed importer -> module -------
$imports = @{}
$importCount = 0
foreach ($image in $images) {
    $perModule = @{}
    $currentModule = ''
    foreach ($line in (Get-DumpbinLines -Path $image.Path -Mode '/imports')) {
        if ($line -match '^\s{4}([A-Za-z0-9_\-\.]+\.dll)\s*$') {
            $currentModule = $Matches[1].ToLowerInvariant()
            if (-not $perModule.ContainsKey($currentModule)) { $perModule[$currentModule] = New-Object System.Collections.ArrayList }
            continue
        }
        if ($line -match '^\s+[0-9A-Fa-f]+\s+([A-Za-z_?$@][A-Za-z0-9_?$@]*)\s*$') {
            $symbol = $Matches[1]
            if ($currentModule -and $symbol -notmatch '^(Import|Section|Summary|File|Type|Time|Index|Dump|Microsoft|Ordinal|Hint|RVA|Name|Address|Table|relocations|Characteristics)') {
                if (-not $perModule[$currentModule].Contains($symbol)) {
                    [void]$perModule[$currentModule].Add($symbol)
                    $importCount++
                }
            }
        }
    }
    $imports[$image.Name.ToLowerInvariant()] = $perModule
}
Write-Output ("IMPORTED_SYMBOLS=" + $importCount)

# ---- parse each module's export table (sibling first, then System32) ------
# A module the images import can live beside them (the engine DLLs) or in the
# OS (combase.dll and friends). Both are checked: the loader resolves both, so a
# symbol missing from EITHER is the same failure at load time.
$exports = @{}
$allModules = @{}
foreach ($importer in $imports.Keys) {
    foreach ($module in $imports[$importer].Keys) { $allModules[$module] = $true }
}
$systemDir = Join-Path $env:SystemRoot 'System32'
foreach ($module in $allModules.Keys) {
    $modulePath = Join-Path $appDir $module
    $where = 'app-dir'
    if (-not (Test-Path -LiteralPath $modulePath -PathType Leaf)) {
        $modulePath = Join-Path $systemDir $module
        $where = 'system32'
    }
    if (-not (Test-Path -LiteralPath $modulePath -PathType Leaf)) { continue }
    $names = New-Object System.Collections.ArrayList
    foreach ($line in (Get-DumpbinLines -Path $modulePath -Mode '/exports')) {
        if ($line -match '^\s+\d+\s+[0-9A-Fa-f]+\s+[0-9A-Fa-f]+\s+([A-Za-z_?$@][A-Za-z0-9_?$@]*)\s*$') {
            [void]$names.Add($Matches[1])
        }
    }
    $exports[$module] = $names
    Write-Output ("EXPORTS " + $module + "=" + $names.Count + " source=" + $where)
}

# ---- the diff: every importer against the sibling that provides it --------
$missing = 0
foreach ($importer in $imports.Keys) {
    foreach ($module in $imports[$importer].Keys) {
        if (-not $exports.ContainsKey($module)) { continue }
        $exported = $exports[$module]
        foreach ($symbol in $imports[$importer][$module]) {
            if (-not $exported.Contains($symbol)) {
                $missing++
                Write-Output ("MISSING_SYMBOL importer=" + $importer + " module=" + $module + " symbol=" + $symbol)
            }
        }
    }
}
Write-Output ("MISSING=" + $missing)
Write-Output 'RESULT=OK'
exit 0
