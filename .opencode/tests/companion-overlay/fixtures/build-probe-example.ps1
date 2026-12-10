# Spec #3383 - companion-overlay : build the probe example WITH its application manifest
# (committed fixture)
#
# WHY THIS FILE EXISTS
#   `cargo build --example overlay_probe` produces a binary that cannot load on Windows:
#   tauri-build emits the Common-Controls v6 assembly dependency via
#   `cargo:rustc-link-arg-bins`, which applies to BIN targets only, so the EXAMPLE links
#   without it. The loader then resolves comctl32.dll to the legacy v5.82 in System32,
#   which does not export TaskDialogIndirect (imported by tao/rfd), and the process dies
#   at load with 0xc0000139 STATUS_ENTRYPOINT_NOT_FOUND BEFORE main() - even the
#   argument-refusal path never prints. That is a VEHICLE defect: the probe never runs.
#
#   This wrapper builds the SAME example with ONE extra link argument
#   (`/MANIFESTINPUT:<fixtures/overlay-probe.manifest>`), which is the same assembly
#   dependency the shipped bin already carries. No product source is edited and no
#   dependency is added; the difference is the manifest the linker embeds.
#
# CONTRACT
#   -TargetDir <path>  cargo target dir (default .opencode/state/cargo-target, the
#                      out-of-tree dir the running app does not hold)
#   -Manifest <path>   the manifest to merge (default the sibling overlay-probe.manifest)
#   Prints CARGO_ARGV=, the cargo output, EXITCODE=<cargo's own code>, RESULT=OK|FAILED.
#
# THIS FILE IS ASCII ONLY ON PURPOSE (PowerShell 5.1 ANSI decoding).

[CmdletBinding()]
param(
    [string]$TargetDir = '.opencode/state/cargo-target',
    [string]$Manifest = ''
)

$ErrorActionPreference = 'Stop'

function Fail {
    param([string]$Reason)
    Write-Output ("REASON=" + $Reason)
    Write-Output 'RESULT=FAILED'
    exit 2
}

$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..\..\..')).Path
$manifestPath = $Manifest
if ([string]::IsNullOrWhiteSpace($manifestPath)) {
    $manifestPath = Join-Path $PSScriptRoot 'overlay-probe.manifest'
}
if (-not (Test-Path -LiteralPath $manifestPath -PathType Leaf)) { Fail ('manifest-absent (' + $manifestPath + ')') }
$manifestPath = (Resolve-Path -LiteralPath $manifestPath).Path
if ($manifestPath -match '\s') { Fail 'manifest-path-has-spaces (the link arg cannot be quoted through cargo)' }

$resolvedTarget = $TargetDir
if (-not [System.IO.Path]::IsPathRooted($resolvedTarget)) {
    $resolvedTarget = Join-Path $repoRoot $resolvedTarget
}

$cargoArgs = @(
    'rustc',
    '--manifest-path', (Join-Path $repoRoot 'apps/tauri/src-tauri/Cargo.toml'),
    '--locked',
    '--target-dir', $resolvedTarget,
    '--example', 'overlay_probe',
    '--',
    '-C', 'link-arg=/MANIFEST:EMBED',
    '-C', ('link-arg=/MANIFESTINPUT:' + $manifestPath)
)

Write-Output ("MANIFEST=" + $manifestPath)
Write-Output ("TARGET_DIR=" + $resolvedTarget)
Write-Output ("CARGO_ARGV=cargo " + ($cargoArgs -join ' '))

& cargo @cargoArgs
$code = $LASTEXITCODE
Write-Output ("EXITCODE=" + $code)
if ($code -ne 0) { Fail 'cargo-failed' }
Write-Output 'RESULT=OK'
exit 0
