# Spec #3383 - companion-overlay : PE import resolver (committed diagnostic fixture)
#
# WHY THIS FILE EXISTS
#   The ST-1 probe example died at load with 0xc0000139 STATUS_ENTRYPOINT_NOT_FOUND,
#   which names neither the DLL nor the symbol. The loader picks a module by NAME, so
#   the first question is WHICH module a sibling DLL imports that is resolved from
#   somewhere other than the executable's own directory (or not resolved at all).
#   This script answers exactly that, using the ONE committed PE reader
#   (.opencode/scripts/pe-imports.psm1) rather than a second parser.
#
# WHAT IT DOES
#   -Exe <path>: reads the import + delay-import tables of the executable and of every
#   sibling *.dll, and for each non-system module reports the resolved path
#   (app dir > System32 > PATH) or UNRESOLVED. Read-only: it opens files for reading
#   and starts nothing.
#
# CONTRACT
#   Stdout: EXE=, SIBLING_DLLS=<n>, one line per (importer, module, resolution),
#   then MISSING=<n> and RESULT=OK (exit 0) or RESULT=FAILED (exit 2).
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
$modulePath = Join-Path (Split-Path -Parent (Split-Path -Parent (Split-Path -Parent (Split-Path -Parent $PSScriptRoot)))) '.opencode/scripts/pe-imports.psm1'
if (-not (Test-Path -LiteralPath $modulePath -PathType Leaf)) { Fail ('pe-imports-module-absent (' + $modulePath + ')') }
Import-Module $modulePath -Force

Write-Output ("EXE=" + $exePath)
$siblings = @(Get-ChildItem -Path $appDir -Filter '*.dll' -File -ErrorAction SilentlyContinue)
Write-Output ("SIBLING_DLLS=" + $siblings.Count)

$targets = @([pscustomobject]@{ Name = (Split-Path -Leaf $exePath); Path = $exePath })
foreach ($s in $siblings) { $targets += [pscustomobject]@{ Name = $s.Name; Path = $s.FullName } }

$systemDir = $env:SystemRoot + '\System32'
$missing = 0
$unresolved = New-Object System.Collections.ArrayList

foreach ($t in $targets) {
    $table = Get-PeImportTable -Path $t.Path
    if (-not $table.Ok) {
        Write-Output ("PARSE_FAILED importer=" + $t.Name + " reason=" + $table.Error)
        $missing++
        continue
    }
    $deps = @(@($table.Imports) + @($table.DelayImports))
    foreach ($dep in $deps) {
        if ([string]::IsNullOrWhiteSpace($dep)) { continue }
        if ($dep -ieq $t.Name) { continue }
        if (Test-SystemImportName -Name $dep) { continue }

        $inApp = Join-Path $appDir $dep
        $inSystem = Join-Path $systemDir $dep
        $resolved = ''
        if (Test-Path -LiteralPath $inApp -PathType Leaf) { $resolved = 'app-dir' }
        elseif (Test-Path -LiteralPath $inSystem -PathType Leaf) { $resolved = 'system32' }
        else {
            $cmd = Get-Command $dep -ErrorAction SilentlyContinue
            if ($cmd) { $resolved = 'path:' + $cmd.Source } else { $resolved = 'UNRESOLVED' }
        }
        if ($resolved -eq 'UNRESOLVED') { [void]$unresolved.Add($t.Name + ' -> ' + $dep) }
        Write-Output ("IMPORT importer=" + $t.Name + " module=" + $dep + " resolved=" + $resolved)
    }
}

Write-Output ("MISSING=" + ($unresolved.Count + $missing))
foreach ($u in $unresolved) { Write-Output ("UNRESOLVED_IMPORT " + $u) }
Write-Output 'RESULT=OK'
exit 0
