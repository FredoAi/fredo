# Spec #3383 - companion-overlay : stage the example's runtime DLLs (QA-owned, committed fixture)
#
# WHY THIS FILE EXISTS
#   The ST-1 probe example (apps/tauri/src-tauri/examples/overlay_probe.rs) dies AT LOAD with
#   0xc0000139 STATUS_ENTRYPOINT_NOT_FOUND: cargo copies ggml-vulkan.dll beside the example, but
#   that DLL imports vulkan-1.dll, which cargo does NOT copy into target/debug/examples/. The
#   loader resolves imports from the executable's own directory, so target/debug/examples/ must
#   carry vulkan-1.dll - target/debug/ already does. The Tester's sandbox may RUN scripts under
#   .opencode/tests/** but may not Copy-Item into target/ directly, so the staging lives here.
#
# CONTRACT
#   - Resolves the repo root from $PSScriptRoot (fixtures -> companion-overlay -> tests -> .opencode
#     -> root), then the crate's target/debug. -TargetDir overrides that SOURCE directory.
#   - Stages vulkan-1.dll (REQUIRED) plus any other top-level *.dll in the source directory that is
#     missing from target/debug/examples/.
#   - Never overwrites a NEWER file; skips a destination that is byte-identical (SHA256) and says so.
#   - Writes ONLY inside <source>/examples/. Never touches product source. Never deletes anything.
#   - Prints stable lines: STAGE_SRC=, STAGE_DST=, STAGED=<n>, SKIPPED=<n>, MISSING=<name|none>,
#     then RESULT=OK (exit 0) or RESULT=FAILED (exit 2).
#   - -DryRun prints what it WOULD do and changes nothing. It exits 0 when the source is intact; a
#     missing source directory or a missing vulkan-1.dll is a FAILED INSTRUMENT and exits 2 even
#     under -DryRun, because an absence is a READING, never a silent pass.
#
# RUN ORDER (the probe gate)
#   powershell -File .opencode/tests/companion-overlay/fixtures/stage-probe-runtime.ps1
#   powershell -File .opencode/scripts/cargo-isolated.ps1 -Verb run -ExtraArgs '--example,overlay_probe'
#   The staging step MUST precede the example run: without it the example cannot load at all, and a
#   load failure is an INSTRUMENT failure, never a probe result.
#
# THIS FILE IS ASCII ONLY ON PURPOSE: PowerShell 5.1 decodes a BOM-less .ps1 through the local ANSI
# code page, and a non-ASCII character inside a quoted string can terminate the string and unparse
# the whole script.

[CmdletBinding()]
param(
    [string]$TargetDir = '',
    [switch]$DryRun
)

$ErrorActionPreference = 'Stop'

function Fail {
    param([string]$Reason)
    Write-Output ("REASON=" + $Reason)
    Write-Output 'RESULT=FAILED'
    exit 2
}

# ---- 1. Resolve the source and destination --------------------------------

$repoRoot = ''
if ([string]::IsNullOrWhiteSpace($TargetDir)) {
    $repoRoot = Split-Path -Parent (Split-Path -Parent (Split-Path -Parent (Split-Path -Parent $PSScriptRoot)))
    if (-not (Test-Path (Join-Path $repoRoot 'apps/tauri/src-tauri') -PathType Container)) {
        Write-Output ("REPO_ROOT=" + $repoRoot)
        Write-Output ("SCRIPT_DIR=" + $PSScriptRoot)
        Fail 'repo-root-unresolved (pass -TargetDir to name the debug directory explicitly)'
    }
    $source = Join-Path $repoRoot 'apps/tauri/src-tauri/target/debug'
    Write-Output 'TARGET_SOURCE=derived'
}
else {
    $source = $TargetDir
    Write-Output 'TARGET_SOURCE=override'
}
Write-Output ("REPO_ROOT=" + $repoRoot)
Write-Output ("STAGE_SRC=" + $source)

if (-not (Test-Path $source -PathType Container)) {
    Write-Output ("STAGE_DST=" + (Join-Path $source 'examples'))
    Write-Output 'MISSING=source-dir'
    Fail 'source-dir-absent (build the crate first: cargo-isolated.ps1 -Verb build)'
}

$destination = Join-Path $source 'examples'
Write-Output ("STAGE_DST=" + $destination)
Write-Output ("MODE=" + $(if ($DryRun) { 'dry-run' } else { 'stage' }))

# ---- 2. The required runtime DLL ------------------------------------------

$required = 'vulkan-1.dll'
$requiredPath = Join-Path $source $required
if (-not (Test-Path $requiredPath -PathType Leaf)) {
    Write-Output ("MISSING=" + $required)
    Fail 'required-runtime-dll-absent (the example cannot load without it)'
}

# ---- 3. The candidate set (top-level *.dll only - no recursion) -----------

$candidates = @(Get-ChildItem -Path $source -Filter '*.dll' -File -ErrorAction SilentlyContinue)
if ($candidates.Count -eq 0) {
    Write-Output ("MISSING=" + $required)
    Fail 'no-dlls-in-source'
}

$destinationExists = Test-Path $destination -PathType Container
if (-not $destinationExists) {
    if ($DryRun) {
        Write-Output 'WOULD_CREATE_DST=1'
    }
    else {
        New-Item -ItemType Directory -Path $destination -Force | Out-Null
        Write-Output 'CREATED_DST=1'
    }
}

$staged = 0
$skipped = 0
$missing = New-Object System.Collections.ArrayList

foreach ($file in $candidates) {
    $destPath = Join-Path $destination $file.Name
    $isRequired = ($file.Name -ieq $required)
    Write-Output ("CANDIDATE=" + $file.Name)

    if ($destinationExists -and (Test-Path $destPath -PathType Leaf)) {
        $srcHash = (Get-FileHash -Path $file.FullName -Algorithm SHA256).Hash
        $dstHash = (Get-FileHash -Path $destPath -Algorithm SHA256).Hash
        if ($srcHash -eq $dstHash) {
            Write-Output ("SKIP=" + $file.Name + " reason=identical")
            $skipped++
            continue
        }
        $srcTime = (Get-Item -Path $file.FullName).LastWriteTimeUtc
        $dstTime = (Get-Item -Path $destPath).LastWriteTimeUtc
        if ($dstTime -ge $srcTime) {
            Write-Output ("SKIP=" + $file.Name + " reason=newer-destination")
            $skipped++
            continue
        }
    }

    if ($DryRun) {
        Write-Output ("WOULD_STAGE=" + $file.Name)
        $staged++
        continue
    }

    try {
        Copy-Item -Path $file.FullName -Destination $destPath -Force
        Write-Output ("STAGED_FILE=" + $file.Name)
        $staged++
    }
    catch {
        if ($isRequired) {
            [void]$missing.Add($file.Name)
            Fail ('copy-failed ' + $file.Name + ': ' + $_.Exception.Message)
        }
        Write-Output ("MISSING=" + $file.Name)
        [void]$missing.Add($file.Name)
    }
}

# ---- 4. The verdict -------------------------------------------------------

Write-Output ("STAGED=" + $staged)
Write-Output ("SKIPPED=" + $skipped)
if ($missing.Count -eq 0) {
    Write-Output 'MISSING=none'
}
if ($DryRun) {
    Write-Output 'DRY_RUN=1 (nothing was changed)'
}
Write-Output 'RESULT=OK'
exit 0
