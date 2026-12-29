<#
.SYNOPSIS
  Test levers for the env-instruments suite (Spec #3552).

.DESCRIPTION
  TEST-ONLY and INERT BY DEFAULT. No product code path depends on this script:
  nothing here is imported, dot-sourced or invoked by dev-env.ps1 or
  test-scripts.ps1. It exists so the Tester can INDUCE the states the #3552
  acceptance criteria name (a dead store or a dead app behind bound ports; a
  locked pipeline.exe; a genuine failing pin beside the environment reading; a
  live run-lock holder) and read the shipped scripts' own stdout/exit code.

  Every artifact it writes is rooted under .opencode/tmp/3552/ (gitignored
  scratch) except the run-lock directory it creates and removes for the
  RunLockLiveHolderRefuses lever. It NEVER reads or writes the real shared
  cluster %APPDATA%\com.fredo.app: the legacy levers point
  FREDO_SHARED_APPDATA_DIR at a fixture shared dir under .opencode/tmp/3552/.

  Levers:
    StatusHealthy                  (F-1, F-8) run Status against the spec env;
                                   expect exit 0, state `running`, probe line
                                   `  probes: app=answered store=answered`,
                                   manifest + postmaster unchanged, bounded.
    StatusStoreDown                (F-2) kill the env postmaster (PID from
                                   <env-root>/postgres/postmaster.pid line 1);
                                   expect state `degraded`, probe line
                                   `  probes: app=answered store=not-answered`.
    StatusAppDead                  (F-3) kill the env app (manifest role app)
                                   and hold the freed port(s) bound with
                                   throwaway TCP listeners; expect state
                                   `degraded`, probe line
                                   `  probes: app=not-answered store=answered`.
    StatusAppHttpDown              (F-4) kill the env Vite process and bind a
                                   silent TCP listener on the Vite port (the app
                                   process stays alive); expect state `degraded`,
                                   probe line `  probes: app=not-answered store=answered`.
    StatusLegacyDegraded           (F-5) legacy arm: two chosen free ports bound
                                   by raw listeners + a fixture shared dir whose
                                   postmaster.pid line 4 is a dead port; expect
                                   state `degraded`, probe line
                                   `  probes: app=not-answered store=not-answered`.
    StatusLegacyStoppedAndStarting (F-6) legacy arm: (a) no ports bound ->
                                   `stopped`; (b) one port bound -> `starting`;
                                   each followed by the probe line.
    StatusStoreTimeout             (E-1) store port bound by a silent listener
                                   (accepts the handshake, never answers) via a
                                   fixture manifest; expect Status bounded and
                                   `store=not-answered`.
    HarnessLocked                  (F-9) hold a read handle on pipeline.exe and
                                   bump main.rs mtime (restored) so cargo must
                                   replace the artifact; run test-scripts.ps1;
                                   expect the ONE reading line, SKIP rows, no
                                   FAIL row for the lock, exit 2, INCOMPLETE.
    HarnessLockedWithFailure       (F-10) as HarnessLocked PLUS a planted parse
                                   error in setup-version-shim.ps1 (restored in
                                   finally); expect Failed: 3 (the planted
                                   defect's blast radius: the syntax pin + the
                                   two shim forwarder pins), exit 1, all three
                                   named in Failures:, zero store-path FAIL rows.
    RunLockLiveHolderRefuses       (F-11 leg b) write a live holder record (this
                                   process's own PID) into the run lock and run
                                   test-scripts.ps1; expect exit 1, the refusal
                                   naming the holder, no reading line, the lock
                                   preserved; the lever removes its own lock.
    List                           print the levers (default).

  Boundedness (G-263): every child process is awaited with a wall-clock bound
  and hard-killed on timeout. The levers kill ONLY the spec env's own recorded
  PIDs (manifest roles / postmaster.pid line 1) and never the real shared
  cluster.

  Usage (single simple statement, no pipes):
    powershell -File .opencode/tests/env-instruments/levers.ps1 -Lever StatusHealthy -EnvId spec3552 -EnvSlot 1
    powershell -File .opencode/tests/env-instruments/levers.ps1 -Lever StatusStoreDown -EnvId spec3552 -EnvSlot 1
    powershell -File .opencode/tests/env-instruments/levers.ps1 -Lever StatusAppDead -EnvId spec3552 -EnvSlot 1
    powershell -File .opencode/tests/env-instruments/levers.ps1 -Lever StatusAppHttpDown -EnvId spec3552 -EnvSlot 1
    powershell -File .opencode/tests/env-instruments/levers.ps1 -Lever StatusLegacyDegraded
    powershell -File .opencode/tests/env-instruments/levers.ps1 -Lever StatusLegacyStoppedAndStarting
    powershell -File .opencode/tests/env-instruments/levers.ps1 -Lever StatusStoreTimeout -EnvId spec3552 -EnvSlot 1
    powershell -File .opencode/tests/env-instruments/levers.ps1 -Lever HarnessLocked
    powershell -File .opencode/tests/env-instruments/levers.ps1 -Lever HarnessLockedWithFailure
    powershell -File .opencode/tests/env-instruments/levers.ps1 -Lever RunLockLiveHolderRefuses
#>
param(
  [ValidateSet("List", "StatusHealthy", "StatusStoreDown", "StatusAppDead", "StatusAppHttpDown", "StatusLegacyDegraded", "StatusLegacyStoppedAndStarting", "StatusStoreTimeout", "HarnessLocked", "HarnessLockedWithFailure", "RunLockLiveHolderRefuses")]
  [string]$Lever = "List",
  [string]$EnvId = "spec3552",
  [int]$EnvSlot = 1,
  [string]$ManifestPath = "",
  [int]$TimeoutSecs = 90,
  [int]$HarnessTimeoutSecs = 1500
)

$ErrorActionPreference = "Continue"

$script:RepoRoot        = (Resolve-Path (Join-Path $PSScriptRoot "..\..\..")).Path
$script:TmpDir          = Join-Path $script:RepoRoot ".opencode\tmp\3552"
$script:DevEnv          = Join-Path $script:RepoRoot ".opencode\scripts\dev-env.ps1"
$script:Harness         = Join-Path $script:RepoRoot ".opencode\scripts\test-scripts.ps1"
$script:LockDir         = Join-Path $script:RepoRoot ".opencode\tmp\harness-run.lock"
$script:ArtifactPath    = Join-Path $script:RepoRoot "apps\tauri\src-tauri\target\debug\pipeline.exe"
$script:PipelineMain    = Join-Path $script:RepoRoot ".opencode\scripts\pipeline\src\main.rs"
$script:ShimScript      = Join-Path $script:RepoRoot ".opencode\scripts\setup-version-shim.ps1"
$script:PowerShellExe   = Join-Path $PSHOME "powershell.exe"
if (-not (Test-Path -LiteralPath $script:PowerShellExe)) { $script:PowerShellExe = "powershell.exe" }
$script:Utf8NoBom       = New-Object System.Text.UTF8Encoding($false)
$script:ManifestOverride = $ManifestPath

# The exact literals the QA Plan binds (Binding Names Block).
$script:ReadingLine  = "HARNESS ENV READING: pipeline.exe UNREPLACEABLE -- cargo could not replace the pipeline artifact (locked: os error 32/5); dependent pins SKIPPED (counted as Skipped, not Failed)"
$script:SkipToken    = "SKIP (env: pipeline.exe unreplaceable)"
$script:ProbeAllOk   = "  probes: app=answered store=answered"
$script:ProbeStoreDown = "  probes: app=answered store=not-answered"
$script:ProbeAppDown = "  probes: app=not-answered store=answered"
$script:ProbeBothDown = "  probes: app=not-answered store=not-answered"

function Write-Kv {
  param([string]$Key, [string]$Value)
  Write-Host "$Key=$Value"
}

# Bounded child execution (G-263): wall-clock bound + hard-kill fallback.
function Invoke-BoundedChild {
  param(
    [string]$FilePath,
    [string[]]$Arguments,
    [int]$BoundSecs,
    [string]$WorkingDirectory = ""
  )
  $psi = New-Object System.Diagnostics.ProcessStartInfo
  $psi.FileName = $FilePath
  $psi.Arguments = ($Arguments -join " ")
  $psi.UseShellExecute = $false
  $psi.RedirectStandardOutput = $true
  $psi.RedirectStandardError = $true
  $psi.CreateNoWindow = $true
  if ($WorkingDirectory) { $psi.WorkingDirectory = $WorkingDirectory }
  try {
    $child = [System.Diagnostics.Process]::Start($psi)
  } catch {
    return @{ Exited = $false; ExitCode = -1; StdOut = ""; StdErr = "could not start ${FilePath}: $($_.Exception.Message)"; Seconds = 0 }
  }
  $outTask = $child.StandardOutput.ReadToEndAsync()
  $errTask = $child.StandardError.ReadToEndAsync()
  $sw = [System.Diagnostics.Stopwatch]::StartNew()
  $exited = $child.WaitForExit([Math]::Max(1, $BoundSecs) * 1000)
  $sw.Stop()
  if (-not $exited) {
    try { & taskkill /PID $child.Id /T /F 2>$null | Out-Null } catch {}
    return @{ Exited = $false; ExitCode = -1; StdOut = ""; StdErr = "timed out after ${BoundSecs}s (hard-killed)"; Seconds = [Math]::Round($sw.Elapsed.TotalSeconds, 2) }
  }
  $out = ""
  $err = ""
  try { $out = $outTask.Result } catch {}
  try { $err = $errTask.Result } catch {}
  return @{ Exited = $true; ExitCode = $child.ExitCode; StdOut = $out; StdErr = $err; Seconds = [Math]::Round($sw.Elapsed.TotalSeconds, 2) }
}

function Wait-Until {
  param([scriptblock]$Condition, [int]$Seconds = 10)
  $deadline = (Get-Date).AddSeconds($Seconds)
  while ((Get-Date) -lt $deadline) {
    if (& $Condition) { return $true }
    Start-Sleep -Milliseconds 250
  }
  return [bool](& $Condition)
}

function Test-ProcessAlive {
  param([int]$TargetPid)
  if ($TargetPid -le 0) { return $false }
  $p = Get-Process -Id $TargetPid -ErrorAction SilentlyContinue
  return ($null -ne $p)
}

function Stop-TreeByPid {
  param([int]$TargetPid)
  if ($TargetPid -le 0) { return }
  try { & taskkill /PID $TargetPid /T /F 2>$null | Out-Null } catch {}
}

function Test-PortBound {
  param([int]$Port, [int]$TimeoutMs = 600)
  foreach ($target in @(@{ Host = "127.0.0.1"; V6 = $false }, @{ Host = "::1"; V6 = $true })) {
    $client = $null
    try {
      if ($target.V6) { $client = New-Object System.Net.Sockets.TcpClient([System.Net.Sockets.AddressFamily]::InterNetworkV6) }
      else { $client = New-Object System.Net.Sockets.TcpClient }
      $iar = $client.BeginConnect($target.Host, $Port, $null, $null)
      if (-not $iar.AsyncWaitHandle.WaitOne($TimeoutMs)) { continue }
      try { $client.EndConnect($iar); return $true } catch { continue }
    } catch {
    } finally {
      if ($client) { try { $client.Close() } catch {} }
    }
  }
  return $false
}

function Start-HoldListener {
  param([int]$Port)
  $listener = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, $Port)
  $listener.Start()
  return $listener
}

function Stop-HoldListener {
  param($Listener)
  if ($Listener) { try { $Listener.Stop() } catch {} }
}

function Get-FreePort {
  $l = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, 0)
  $l.Start()
  $p = [int]$l.LocalEndpoint.Port
  $l.Stop()
  return $p
}

function Get-EnvManifestPath {
  if ($script:ManifestOverride) { return $script:ManifestOverride }
  if ($env:FREDO_ENV_MANIFEST) { return $env:FREDO_ENV_MANIFEST }
  return (Join-Path $script:RepoRoot ".opencode\tmp\envs\$EnvId\manifest.json")
}

function Read-Manifest {
  param([string]$Path)
  if (-not (Test-Path -LiteralPath $Path)) { return $null }
  try { return (Get-Content -LiteralPath $Path -Raw -ErrorAction Stop | ConvertFrom-Json -ErrorAction Stop) } catch { return $null }
}

function Get-RolePid {
  param($Manifest, [string]$Role)
  if ($null -eq $Manifest) { return 0 }
  foreach ($p in @($Manifest.processes)) {
    if ($p -and ([string]$p.role -eq $Role)) {
      $n = 0
      if ([int]::TryParse([string]$p.pid, [ref]$n)) { return $n }
    }
  }
  return 0
}

function Get-PortOwner {
  param([int]$Port)
  try {
    $c = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction Stop | Select-Object -First 1
    if ($c) { return [int]$c.OwningProcess }
  } catch {}
  return 0
}

function Get-PostmasterInfo {
  param([string]$EnvRoot)
  $info = @{ Pid = 0; Port = 0; File = (Join-Path $EnvRoot "postgres\postmaster.pid") }
  if (-not (Test-Path -LiteralPath $info.File)) { return $info }
  try {
    $lines = @(Get-Content -LiteralPath $info.File -ErrorAction Stop)
    $n = 0
    if ($lines.Count -ge 1) { if ([int]::TryParse("$($lines[0])".Trim(), [ref]$n)) { $info.Pid = $n } }
    $n = 0
    if ($lines.Count -ge 4) { if ([int]::TryParse("$($lines[3])".Trim(), [ref]$n)) { $info.Port = $n } }
  } catch {}
  return $info
}

function Invoke-StatusChild {
  param([string[]]$ExtraArgs = @(), [hashtable]$ChildEnv = @{})
  $childArgs = @("-NoProfile", "-NonInteractive", "-File", "`"$script:DevEnv`"", "-Action", "Status") + $ExtraArgs
  $names = @()
  foreach ($k in @($ChildEnv.Keys)) {
    [Environment]::SetEnvironmentVariable([string]$k, [string]$ChildEnv[$k], "Process")
    $names += [string]$k
  }
  $res = Invoke-BoundedChild -FilePath $script:PowerShellExe -Arguments $childArgs -BoundSecs ($TimeoutSecs + 20) -WorkingDirectory $script:RepoRoot
  foreach ($k in $names) { [Environment]::SetEnvironmentVariable($k, $null, "Process") }
  return $res
}

# The reading parser: the probe line is printed immediately after the state
# line in BOTH arms (R-2), so the state line is the line BEFORE the probe line.
function Get-StatusReading {
  param([string]$StdOut)
  $lines = @($StdOut -split "`r?`n")
  $probeIdx = -1
  for ($i = 0; $i -lt $lines.Count; $i++) {
    if ($lines[$i] -match '^\s*probes: app=') { $probeIdx = $i; break }
  }
  $probe = ""
  $state = ""
  if ($probeIdx -ge 0) {
    $probe = $lines[$probeIdx].TrimEnd()
    if ($probeIdx -gt 0) { $state = $lines[$probeIdx - 1].TrimEnd() }
  }
  return @{ State = $state; Probe = $probe; ProbeIndex = $probeIdx }
}

function Get-SummaryNumber {
  param([string[]]$Lines, [string]$Pattern)
  foreach ($l in $Lines) {
    if ($l -match $Pattern) { return [int]$Matches[1] }
  }
  return 0
}

function Finish-Lever {
  param([string[]]$Reasons)
  if ($Reasons.Count -eq 0) {
    Write-Kv "RESULT" "PASS"
    exit 0
  }
  foreach ($r in $Reasons) { Write-Host "reason: $r" }
  Write-Kv "RESULT" "FAIL"
  exit 1
}

function Write-FixtureSharedDir {
  param([int]$DeadPort)
  $fixture = Join-Path $script:TmpDir "fixture-shared"
  $pgDir = Join-Path $fixture "postgres"
  New-Item -ItemType Directory -Path $pgDir -Force | Out-Null
  # The marker rule: SHARED\postgres holds postgresql.conf -> that IS the cluster dir.
  [System.IO.File]::WriteAllText((Join-Path $pgDir "postgresql.conf"), "# fixture cluster dir marker`n", $script:Utf8NoBom)
  $pidLines = @("999999", "0", "0", "$DeadPort", "0", "0", "0", "ready")
  [System.IO.File]::WriteAllText((Join-Path $pgDir "postmaster.pid"), (($pidLines -join "`n") + "`n"), $script:Utf8NoBom)
  return $fixture
}

# -- Dispatch -----------------------------------------------------------------

if ($Lever -eq "List") {
  Write-Host "levers: test-only induction levers for the env-instruments suite (Spec #3552)."
  Write-Host "Tmp dir:   $($script:TmpDir)"
  Write-Host "DevEnv:    $($script:DevEnv)"
  Write-Host "Harness:   $($script:Harness)"
  Write-Host "Artifact:  $($script:ArtifactPath)"
  Write-Host "Levers:"
  Write-Host "  StatusHealthy                  (F-1, F-8: running + both probes answered, read-only, bounded)"
  Write-Host "  StatusStoreDown                (F-2: postmaster killed -> degraded, store=not-answered)"
  Write-Host "  StatusAppDead                  (F-3: app killed, ports held -> degraded, app=not-answered)"
  Write-Host "  StatusAppHttpDown              (F-4: Vite killed, silent listener -> degraded, app=not-answered)"
  Write-Host "  StatusLegacyDegraded           (F-5: legacy arm, bound raw ports -> degraded, both not-answered)"
  Write-Host "  StatusLegacyStoppedAndStarting (F-6: legacy arm stopped + starting, probe line in both)"
  Write-Host "  StatusStoreTimeout             (E-1: silent store port -> bounded, store=not-answered)"
  Write-Host "  HarnessLocked                  (F-9: locked pipeline.exe -> one reading, SKIPs, exit 2)"
  Write-Host "  HarnessLockedWithFailure       (F-10: locked + planted parse error -> Failed: 3, exit 1, store rows SKIP)"
  Write-Host "  RunLockLiveHolderRefuses       (F-11 leg b: live lock holder -> REFUSED naming the holder)"
  Write-Kv "RESULT" "PASS"
  exit 0
}

if ($Lever -eq "StatusHealthy") {
  $reasons = @()
  $mfPath = Get-EnvManifestPath
  $manifest = Read-Manifest $mfPath
  Write-Kv "MANIFEST_PATH" $mfPath
  Write-Kv "MANIFEST_FOUND" "$($null -ne $manifest)"
  if ($null -eq $manifest) {
    Write-Host "reason: env manifest not found - open the spec env first (dev-env.ps1 -Action Up -Spec 3552 -EnvId $EnvId -EnvSlot $EnvSlot)"
    Finish-Lever -Reasons @("env manifest not found at $mfPath")
  }
  $envRoot = Split-Path -Parent $mfPath
  $pgBefore = Get-PostmasterInfo -EnvRoot $envRoot
  $hashBefore = (Get-FileHash -LiteralPath $mfPath -Algorithm SHA256).Hash
  $res = Invoke-StatusChild -ExtraArgs @("-EnvId", $EnvId, "-EnvSlot", "$EnvSlot")
  $hashAfter = (Get-FileHash -LiteralPath $mfPath -Algorithm SHA256).Hash
  $pgAfter = Get-PostmasterInfo -EnvRoot $envRoot
  $rd = Get-StatusReading -StdOut $res.StdOut
  $labelCount = 0
  foreach ($label in @("  ports            :", "  pipe             :", "  serving checkout :", "  db               :", "  manifest         :", "  isolation        :", "  manifest currency:", "  processes        :")) {
    if ($res.StdOut -match ("(?m)^" + [regex]::Escape($label))) { $labelCount++ }
  }
  $manifestUnchanged = ($hashAfter -eq $hashBefore)
  $postmasterUnchanged = (($pgBefore.Pid -gt 0) -and ($pgAfter.Pid -eq $pgBefore.Pid) -and (Test-ProcessAlive $pgBefore.Pid))
  Write-Kv "STATE_LINE" $rd.State
  Write-Kv "PROBE_LINE" $rd.Probe
  Write-Kv "STATUS_EXITCODE" "$($res.ExitCode)"
  Write-Kv "STATUS_BOUNDED" "$($res.Exited)"
  Write-Kv "STATUS_SECONDS" "$($res.Seconds)"
  Write-Kv "FIELD_LABELS_PRESENT" "$labelCount"
  Write-Kv "MANIFEST_UNCHANGED" "$manifestUnchanged"
  Write-Kv "POSTMASTER_PID_BEFORE" "$($pgBefore.Pid)"
  Write-Kv "POSTMASTER_PID_AFTER" "$($pgAfter.Pid)"
  if (-not $res.Exited) { $reasons += "Status timed out (not bounded)" }
  if ($res.ExitCode -ne 0) { $reasons += "Status exit code $($res.ExitCode), expected 0" }
  if ($rd.ProbeIndex -lt 0) { $reasons += "no probe line (  probes: app=...) printed" }
  if ($rd.State -notmatch '-- running$') { $reasons += "state line is not '-- running': $($rd.State)" }
  if ($rd.Probe -ne $script:ProbeAllOk) { $reasons += "probe line is not '$($script:ProbeAllOk)': $($rd.Probe)" }
  if ($labelCount -ne 8) { $reasons += "pre-existing Status field labels present: $labelCount of 8" }
  if (-not $manifestUnchanged) { $reasons += "Status rewrote the env manifest (must be read-only)" }
  if (-not $postmasterUnchanged) { $reasons += "postmaster pid changed or not alive (read-only violation)" }
  if ($res.Seconds -gt 60) { $reasons += "Status took $($res.Seconds)s (bounded read expected <= 60s)" }
  Finish-Lever -Reasons $reasons
}

if ($Lever -eq "StatusStoreDown") {
  $reasons = @()
  $mfPath = Get-EnvManifestPath
  $manifest = Read-Manifest $mfPath
  if ($null -eq $manifest) { Finish-Lever -Reasons @("env manifest not found at $mfPath - open the spec env first") }
  $envRoot = Split-Path -Parent $mfPath
  $vitePort = [int]$manifest.ports.vite
  $mcpPort = [int]$manifest.ports.mcp
  $pg = Get-PostmasterInfo -EnvRoot $envRoot
  Write-Kv "POSTMASTER_PID" "$($pg.Pid)"
  Write-Kv "POSTMASTER_PID_FILE" $pg.File
  if ($pg.Pid -le 0) { Finish-Lever -Reasons @("no postmaster pid in $($pg.File) line 1") }
  Stop-TreeByPid $pg.Pid
  $postmasterDead = Wait-Until -Condition { -not (Test-ProcessAlive $pg.Pid) } -Seconds 15
  $viteBound = Test-PortBound $vitePort
  $mcpBound = Test-PortBound $mcpPort
  $res = Invoke-StatusChild -ExtraArgs @("-EnvId", $EnvId, "-EnvSlot", "$EnvSlot")
  $rd = Get-StatusReading -StdOut $res.StdOut
  Write-Kv "POSTMASTER_ALIVE_AFTER" "$(Test-ProcessAlive $pg.Pid)"
  Write-Kv "POSTMASTER_DEAD" "$postmasterDead"
  Write-Kv "VITE_BOUND" "$viteBound"
  Write-Kv "MCP_BOUND" "$mcpBound"
  Write-Kv "STATE_LINE" $rd.State
  Write-Kv "PROBE_LINE" $rd.Probe
  Write-Kv "STATUS_EXITCODE" "$($res.ExitCode)"
  Write-Kv "STATUS_BOUNDED" "$($res.Exited)"
  Write-Kv "STATUS_SECONDS" "$($res.Seconds)"
  if (-not $postmasterDead) { $reasons += "precondition not reached: postmaster pid $($pg.Pid) is still alive" }
  if (-not ($viteBound -and $mcpBound)) { $reasons += "precondition not reached: both ports must stay bound (Vite=$viteBound MCP=$mcpBound)" }
  if (-not $res.Exited) { $reasons += "Status timed out (not bounded)" }
  if ($res.ExitCode -ne 0) { $reasons += "Status exit code $($res.ExitCode), expected 0" }
  if ($rd.State -match 'running') { $reasons += "state line still reads running: $($rd.State)" }
  if ($rd.State -notmatch '-- degraded$') { $reasons += "state line is not '-- degraded': $($rd.State)" }
  if ($rd.Probe -ne $script:ProbeStoreDown) { $reasons += "probe line is not '$($script:ProbeStoreDown)': $($rd.Probe)" }
  Finish-Lever -Reasons $reasons
}

if ($Lever -eq "StatusAppDead") {
  $reasons = @()
  $mfPath = Get-EnvManifestPath
  $manifest = Read-Manifest $mfPath
  if ($null -eq $manifest) { Finish-Lever -Reasons @("env manifest not found at $mfPath - open the spec env first") }
  $vitePort = [int]$manifest.ports.vite
  $mcpPort = [int]$manifest.ports.mcp
  $appPid = Get-RolePid $manifest "app"
  Write-Kv "APP_PID" "$appPid"
  if ($appPid -le 0) { Finish-Lever -Reasons @("manifest records no role 'app' pid") }
  Stop-TreeByPid $appPid
  $appDead = Wait-Until -Condition { -not (Test-ProcessAlive $appPid) } -Seconds 10
  $null = Wait-Until -Condition { -not (Test-PortBound $mcpPort) } -Seconds 5
  $listeners = @()
  try {
    foreach ($p in @($vitePort, $mcpPort)) {
      if (-not (Test-PortBound $p)) {
        try { $listeners += (Start-HoldListener $p) } catch {}
      }
    }
    $viteBound = Test-PortBound $vitePort
    $mcpBound = Test-PortBound $mcpPort
    $res = Invoke-StatusChild -ExtraArgs @("-EnvId", $EnvId, "-EnvSlot", "$EnvSlot")
    $rd = Get-StatusReading -StdOut $res.StdOut
    Write-Kv "APP_ALIVE_AFTER" "$(Test-ProcessAlive $appPid)"
    Write-Kv "APP_DEAD" "$appDead"
    Write-Kv "VITE_BOUND" "$viteBound"
    Write-Kv "MCP_BOUND" "$mcpBound"
    Write-Kv "LISTENERS_HELD" "$($listeners.Count)"
    Write-Kv "STATE_LINE" $rd.State
    Write-Kv "PROBE_LINE" $rd.Probe
    Write-Kv "STATUS_EXITCODE" "$($res.ExitCode)"
    Write-Kv "STATUS_BOUNDED" "$($res.Exited)"
    Write-Kv "STATUS_SECONDS" "$($res.Seconds)"
    if (-not $appDead) { $reasons += "precondition not reached: app pid $appPid is still alive" }
    if (-not ($viteBound -and $mcpBound)) { $reasons += "precondition not reached: both ports must stay bound (Vite=$viteBound MCP=$mcpBound)" }
    if (-not $res.Exited) { $reasons += "Status timed out (not bounded)" }
    if ($res.ExitCode -ne 0) { $reasons += "Status exit code $($res.ExitCode), expected 0" }
    if ($rd.State -match 'running') { $reasons += "state line still reads running: $($rd.State)" }
    if ($rd.State -notmatch '-- degraded$') { $reasons += "state line is not '-- degraded': $($rd.State)" }
    if ($rd.Probe -ne $script:ProbeAppDown) { $reasons += "probe line is not '$($script:ProbeAppDown)': $($rd.Probe)" }
  } finally {
    foreach ($l in $listeners) { Stop-HoldListener $l }
  }
  Finish-Lever -Reasons $reasons
}

if ($Lever -eq "StatusAppHttpDown") {
  $reasons = @()
  $mfPath = Get-EnvManifestPath
  $manifest = Read-Manifest $mfPath
  if ($null -eq $manifest) { Finish-Lever -Reasons @("env manifest not found at $mfPath - open the spec env first") }
  $vitePort = [int]$manifest.ports.vite
  $mcpPort = [int]$manifest.ports.mcp
  $appPid = Get-RolePid $manifest "app"
  $vitePid = Get-RolePid $manifest "vite"
  if ($vitePid -le 0) { $vitePid = Get-PortOwner $vitePort }
  Write-Kv "APP_PID" "$appPid"
  Write-Kv "VITE_PID" "$vitePid"
  if ($vitePid -le 0) { Finish-Lever -Reasons @("no vite process found (manifest role 'vite' and port owner both empty)") }
  Stop-TreeByPid $vitePid
  $null = Wait-Until -Condition { -not (Test-PortBound $vitePort) } -Seconds 10
  $listener = $null
  try {
    $listener = Start-HoldListener $vitePort
    $viteBound = Test-PortBound $vitePort
    $mcpBound = Test-PortBound $mcpPort
    $appAlive = Test-ProcessAlive $appPid
    $res = Invoke-StatusChild -ExtraArgs @("-EnvId", $EnvId, "-EnvSlot", "$EnvSlot")
    $rd = Get-StatusReading -StdOut $res.StdOut
    Write-Kv "APP_ALIVE_AFTER" "$appAlive"
    Write-Kv "VITE_BOUND" "$viteBound"
    Write-Kv "MCP_BOUND" "$mcpBound"
    Write-Kv "STATE_LINE" $rd.State
    Write-Kv "PROBE_LINE" $rd.Probe
    Write-Kv "STATUS_EXITCODE" "$($res.ExitCode)"
    Write-Kv "STATUS_BOUNDED" "$($res.Exited)"
    Write-Kv "STATUS_SECONDS" "$($res.Seconds)"
    if (-not $appAlive) { $reasons += "precondition not reached: the app process died with Vite (app pid $appPid)" }
    if (-not ($viteBound -and $mcpBound)) { $reasons += "precondition not reached: both ports must stay bound (Vite=$viteBound MCP=$mcpBound)" }
    if (-not $res.Exited) { $reasons += "Status timed out (not bounded)" }
    if ($res.ExitCode -ne 0) { $reasons += "Status exit code $($res.ExitCode), expected 0" }
    if ($rd.State -match 'running') { $reasons += "state line still reads running: $($rd.State)" }
    if ($rd.State -notmatch '-- degraded$') { $reasons += "state line is not '-- degraded': $($rd.State)" }
    if ($rd.Probe -ne $script:ProbeAppDown) { $reasons += "probe line is not '$($script:ProbeAppDown)': $($rd.Probe)" }
  } finally {
    Stop-HoldListener $listener
  }
  Finish-Lever -Reasons $reasons
}

if ($Lever -eq "StatusLegacyDegraded") {
  $reasons = @()
  $pVite = Get-FreePort
  $pMcp = Get-FreePort
  $pDead = Get-FreePort
  $fixture = Write-FixtureSharedDir -DeadPort $pDead
  $lVite = Start-HoldListener $pVite
  $lMcp = Start-HoldListener $pMcp
  try {
    $viteBound = Test-PortBound $pVite
    $mcpBound = Test-PortBound $pMcp
    $res = Invoke-StatusChild -ExtraArgs @("-VitePort", "$pVite", "-McpPort", "$pMcp") -ChildEnv @{ FREDO_SHARED_APPDATA_DIR = $fixture }
    $rd = Get-StatusReading -StdOut $res.StdOut
    Write-Kv "VITE_PORT" "$pVite"
    Write-Kv "MCP_PORT" "$pMcp"
    Write-Kv "DEAD_STORE_PORT" "$pDead"
    Write-Kv "VITE_BOUND" "$viteBound"
    Write-Kv "MCP_BOUND" "$mcpBound"
    Write-Kv "STATE_LINE" $rd.State
    Write-Kv "PROBE_LINE" $rd.Probe
    Write-Kv "STATUS_EXITCODE" "$($res.ExitCode)"
    Write-Kv "STATUS_BOUNDED" "$($res.Exited)"
    Write-Kv "STATUS_SECONDS" "$($res.Seconds)"
    if (-not ($viteBound -and $mcpBound)) { $reasons += "precondition not reached: both listeners must be bound" }
    if (-not $res.Exited) { $reasons += "Status timed out (not bounded)" }
    if ($res.ExitCode -ne 0) { $reasons += "Status exit code $($res.ExitCode), expected 0" }
    if ($rd.State -match '^running\b') { $reasons += "legacy state line still reads running: $($rd.State)" }
    if ($rd.State -notmatch '^degraded\b') { $reasons += "legacy state line is not 'degraded ...': $($rd.State)" }
    if ($rd.Probe -ne $script:ProbeBothDown) { $reasons += "probe line is not '$($script:ProbeBothDown)': $($rd.Probe)" }
  } finally {
    Stop-HoldListener $lVite
    Stop-HoldListener $lMcp
  }
  Finish-Lever -Reasons $reasons
}

if ($Lever -eq "StatusLegacyStoppedAndStarting") {
  $reasons = @()
  $pVite = Get-FreePort
  $pMcp = Get-FreePort
  $pDead = Get-FreePort
  $fixture = Write-FixtureSharedDir -DeadPort $pDead
  $resA = Invoke-StatusChild -ExtraArgs @("-VitePort", "$pVite", "-McpPort", "$pMcp") -ChildEnv @{ FREDO_SHARED_APPDATA_DIR = $fixture }
  $rdA = Get-StatusReading -StdOut $resA.StdOut
  $lVite = Start-HoldListener $pVite
  try {
    $resB = Invoke-StatusChild -ExtraArgs @("-VitePort", "$pVite", "-McpPort", "$pMcp") -ChildEnv @{ FREDO_SHARED_APPDATA_DIR = $fixture }
    $rdB = Get-StatusReading -StdOut $resB.StdOut
  } finally {
    Stop-HoldListener $lVite
  }
  Write-Kv "STATE_LINE_STOPPED" $rdA.State
  Write-Kv "PROBE_LINE_STOPPED" $rdA.Probe
  Write-Kv "EXITCODE_STOPPED" "$($resA.ExitCode)"
  Write-Kv "STATE_LINE_STARTING" $rdB.State
  Write-Kv "PROBE_LINE_STARTING" $rdB.Probe
  Write-Kv "EXITCODE_STARTING" "$($resB.ExitCode)"
  if (-not $resA.Exited) { $reasons += "leg (a) Status timed out" }
  if (-not $resB.Exited) { $reasons += "leg (b) Status timed out" }
  if ($resA.ExitCode -ne 0) { $reasons += "leg (a) exit $($resA.ExitCode), expected 0" }
  if ($resB.ExitCode -ne 0) { $reasons += "leg (b) exit $($resB.ExitCode), expected 0" }
  if ($rdA.State -ne "stopped") { $reasons += "leg (a) state line is not 'stopped': $($rdA.State)" }
  if ($rdA.Probe -ne $script:ProbeBothDown) { $reasons += "leg (a) probe line is not '$($script:ProbeBothDown)': $($rdA.Probe)" }
  if ($rdB.State -notmatch '^starting \(Vite ready, waiting for more\)') { $reasons += "leg (b) state line is not 'starting (Vite ready, waiting for more)': $($rdB.State)" }
  if ($rdB.Probe -ne $script:ProbeBothDown) { $reasons += "leg (b) probe line is not '$($script:ProbeBothDown)': $($rdB.Probe)" }
  Finish-Lever -Reasons $reasons
}

if ($Lever -eq "StatusStoreTimeout") {
  $reasons = @()
  $mfPath = Get-EnvManifestPath
  $manifest = Read-Manifest $mfPath
  if ($null -eq $manifest) { Finish-Lever -Reasons @("env manifest not found at $mfPath - open the spec env first") }
  $pSilent = Get-FreePort
  $listener = Start-HoldListener $pSilent
  try {
    $fixtureMf = Join-Path $script:TmpDir "fixture-manifest-timeout.json"
    New-Item -ItemType Directory -Path $script:TmpDir -Force | Out-Null
    $json = Get-Content -LiteralPath $mfPath -Raw | ConvertFrom-Json
    $json.ports.pg = $pSilent
    [System.IO.File]::WriteAllText($fixtureMf, ($json | ConvertTo-Json -Depth 8), $script:Utf8NoBom)
    $res = Invoke-StatusChild -ExtraArgs @("-EnvId", $EnvId, "-EnvSlot", "$EnvSlot", "-Manifest", $fixtureMf)
    $rd = Get-StatusReading -StdOut $res.StdOut
    Write-Kv "SILENT_STORE_PORT" "$pSilent"
    Write-Kv "STATE_LINE" $rd.State
    Write-Kv "PROBE_LINE" $rd.Probe
    Write-Kv "STATUS_EXITCODE" "$($res.ExitCode)"
    Write-Kv "STATUS_BOUNDED" "$($res.Exited)"
    Write-Kv "STATUS_SECONDS" "$($res.Seconds)"
    if (-not $res.Exited) { $reasons += "Status timed out (not bounded)" }
    if ($res.ExitCode -ne 0) { $reasons += "Status exit code $($res.ExitCode), expected 0" }
    if ($rd.Probe -ne $script:ProbeStoreDown) { $reasons += "probe line is not '$($script:ProbeStoreDown)': $($rd.Probe)" }
    if ($res.Seconds -gt 30) { $reasons += "Status took $($res.Seconds)s against a silent store (bound is StatusProbeTimeoutSecs 5 + http probe)" }
  } finally {
    Stop-HoldListener $listener
  }
  Finish-Lever -Reasons $reasons
}

if ($Lever -eq "HarnessLocked" -or $Lever -eq "HarnessLockedWithFailure") {
  $plant = ($Lever -eq "HarnessLockedWithFailure")
  $reasons = @()
  $artifact = $script:ArtifactPath
  if (-not (Test-Path -LiteralPath $artifact)) {
    $build = Invoke-BoundedChild -FilePath $script:PowerShellExe -Arguments @("-NoProfile", "-NonInteractive", "-Command", "`"& rust-script .opencode/scripts/pipeline-state.rs --action help`"") -BoundSecs 600 -WorkingDirectory $script:RepoRoot
    Write-Kv "ARTIFACT_BUILD_EXITCODE" "$($build.ExitCode)"
    Write-Kv "ARTIFACT_BUILD_SECONDS" "$($build.Seconds)"
  }
  if (-not (Test-Path -LiteralPath $artifact)) {
    $targetRoot = Join-Path $script:RepoRoot "apps\tauri\src-tauri\target"
    if (Test-Path -LiteralPath $targetRoot) {
      $cand = @(Get-ChildItem -LiteralPath $targetRoot -Recurse -Filter "pipeline.exe" -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 1)
      if ($cand.Count -gt 0) { $artifact = $cand[0].FullName }
    }
  }
  Write-Kv "ARTIFACT_PATH" $artifact
  Write-Kv "ARTIFACT_PRESENT" "$(Test-Path -LiteralPath $artifact)"
  if (-not (Test-Path -LiteralPath $artifact)) {
    Finish-Lever -Reasons @("pipeline.exe not found (build it first: rust-script .opencode/scripts/pipeline-state.rs --action help)")
  }
  if (Test-Path -LiteralPath $script:LockDir) {
    Write-Kv "LOCK_PREEXISTING" "True"
    Finish-Lever -Reasons @("a run lock already exists at $($script:LockDir) - another harness run may be active; do not delete it")
  }
  $mainPath = $script:PipelineMain
  $origMtime = $null
  if (Test-Path -LiteralPath $mainPath) { $origMtime = (Get-Item -LiteralPath $mainPath).LastWriteTimeUtc }
  $handle = $null
  $planted = $false
  $shimBak = Join-Path $script:TmpDir "planted-setup-version-shim.ps1.bak"
  $shimHashBefore = $null
  $res = $null
  try {
    # Make the artifact STALE so cargo must replace it (a fresh artifact lets
    # cargo run the existing exe with no lock error at all). Content is untouched.
    if ($origMtime) {
      (Get-Item -LiteralPath $mainPath).LastWriteTimeUtc = (Get-Date).ToUniversalTime().AddSeconds(5)
    }
    # Hold the artifact: FileShare.Read only (no write, no delete share).
    $handle = [System.IO.File]::Open($artifact, [System.IO.FileMode]::Open, [System.IO.FileAccess]::Read, [System.IO.FileShare]::Read)
    if ($plant) {
      New-Item -ItemType Directory -Path $script:TmpDir -Force | Out-Null
      $shimHashBefore = (Get-FileHash -LiteralPath $script:ShimScript -Algorithm SHA256).Hash
      Copy-Item -LiteralPath $script:ShimScript -Destination $shimBak -Force
      [System.IO.File]::AppendAllText($script:ShimScript, "`r`nif (`r`n", $script:Utf8NoBom)
      $planted = $true
    }
    $res = Invoke-BoundedChild -FilePath $script:PowerShellExe -Arguments @("-NoProfile", "-NonInteractive", "-File", "`"$script:Harness`"") -BoundSecs $HarnessTimeoutSecs -WorkingDirectory $script:RepoRoot
  } finally {
    if ($handle) { try { $handle.Close() } catch {} }
    if ($origMtime) { try { (Get-Item -LiteralPath $mainPath).LastWriteTimeUtc = $origMtime } catch {} }
    if ($planted -and (Test-Path -LiteralPath $shimBak)) {
      try { Copy-Item -LiteralPath $shimBak -Destination $script:ShimScript -Force } catch {}
    }
  }
  if ($null -eq $res) {
    Finish-Lever -Reasons @("the harness child could not be started (artifact handle or planted-defect step failed)")
  }
  $restored = $true
  $restoreHashMatch = $true
  if ($plant) {
    $restored = Test-Path -LiteralPath $script:ShimScript
    if ($restored) { $restoreHashMatch = ((Get-FileHash -LiteralPath $script:ShimScript -Algorithm SHA256).Hash -eq $shimHashBefore) }
  }
  $text = "$($res.StdOut)`n$($res.StdErr)"
  $lines = @($text -split "`r?`n")
  $readingCount = @($lines | Where-Object { $_ -match [regex]::Escape($script:ReadingLine) }).Count
  $readingPrefixCount = @($lines | Where-Object { $_ -match 'HARNESS ENV READING:' }).Count
  $failRows = @($lines | Where-Object { $_ -match '\.\.\. FAIL\b' })
  $passRows = @($lines | Where-Object { $_ -match '\.\.\. PASS\b' })
  $skipRows = @($lines | Where-Object { $_ -match [regex]::Escape($script:SkipToken) })
  $lockFailRows = @($failRows | Where-Object {
    ($_ -match 'pipeline\.exe') -and (($_ -match 'failed to remove file') -or ($_ -match 'os error 32') -or ($_ -match 'os error 5') -or ($_ -match 'Access is denied') -or ($_ -match 'being used by another process') -or ($_ -match 'HARNESS ENV READING: pipeline\.exe UNREPLACEABLE'))
  })
  $total = Get-SummaryNumber -Lines $lines -Pattern '^Total:\s+(\d+)'
  $passed = Get-SummaryNumber -Lines $lines -Pattern '^Passed:\s+(\d+)'
  $failed = Get-SummaryNumber -Lines $lines -Pattern '^Failed:\s+(\d+)'
  $skipped = Get-SummaryNumber -Lines $lines -Pattern '^Skipped:\s+(\d+)'
  $incomplete = ""
  foreach ($l in $lines) { if ($l -match '^INCOMPLETE: ') { $incomplete = $l.Trim() } }
  $incompleteN = 0
  if ($incomplete -match '^INCOMPLETE:\s+(\d+)\s+pin\(s\) SKIPPED') { $incompleteN = [int]$Matches[1] }
  $accountingOk = (($total -gt 0) -and ($total -eq ($passed + $failed + $skipped)))
  $plantedPinFail = @($failRows | Where-Object { $_ -match 'setup-version-shim\.ps1' }).Count
  # The planted defect's genuine blast radius is THREE pins (its own syntax pin +
  # the two shim-consuming forwarder pins); a mock-store-path FAIL row in the
  # locked run is NOT the planted defect (the 7 store-path rows must be SKIPs).
  $plantedTitlePatterns = @(
    '^\s*setup-version-shim\.ps1\s+\.\.\. FAIL',
    'shim: -ShimDir shadowing drops the host opencode \(fixture wins\)',
    'shim: no installed opencode -> SHADOWED=none \(no false shadow\)'
  )
  $plantedTitleHits = 0
  foreach ($pat in $plantedTitlePatterns) {
    if (@($failRows | Where-Object { $_ -match $pat }).Count -ge 1) { $plantedTitleHits++ }
  }
  $storePathFailRows = @($failRows | Where-Object {
    ($_ -match 'fredo-mock-repo') -and (($_ -match 'Could not find a part of the path') -or ($_ -match 'Cannot find path') -or ($_ -match 'DirectoryNotFoundException'))
  })
  $plantedInFailures = $false
  for ($i = 0; $i -lt $lines.Count; $i++) {
    if ($lines[$i] -match '^Failures:') {
      for ($j = $i + 1; $j -lt $lines.Count; $j++) {
        if ($lines[$j] -match '^\s\s\S') {
          if ($lines[$j] -match 'setup-version-shim\.ps1') { $plantedInFailures = $true }
        } else { break }
      }
      break
    }
  }
  Write-Kv "PLANTED" "$plant"
  Write-Kv "HARNESS_EXITCODE" "$($res.ExitCode)"
  Write-Kv "HARNESS_BOUNDED" "$($res.Exited)"
  Write-Kv "HARNESS_SECONDS" "$($res.Seconds)"
  Write-Kv "READING_COUNT" "$readingCount"
  Write-Kv "READING_PREFIX_COUNT" "$readingPrefixCount"
  Write-Kv "FAIL_ROWS" "$($failRows.Count)"
  Write-Kv "PASS_ROWS" "$($passRows.Count)"
  Write-Kv "SKIP_ROWS" "$($skipRows.Count)"
  Write-Kv "LOCK_SIGNATURE_FAIL_ROWS" "$($lockFailRows.Count)"
  Write-Kv "SUMMARY_TOTAL" "$total"
  Write-Kv "SUMMARY_PASSED" "$passed"
  Write-Kv "SUMMARY_FAILED" "$failed"
  Write-Kv "SUMMARY_SKIPPED" "$skipped"
  Write-Kv "ACCOUNTING_OK" "$accountingOk"
  Write-Kv "INCOMPLETE_LINE" $incomplete
  Write-Kv "INCOMPLETE_N" "$incompleteN"
  Write-Kv "PLANTED_PIN_FAIL_ROWS" "$plantedPinFail"
  Write-Kv "PLANTED_TITLE_HITS" "$plantedTitleHits"
  Write-Kv "STORE_PATH_FAIL_ROWS" "$($storePathFailRows.Count)"
  Write-Kv "PLANTED_IN_FAILURES" "$plantedInFailures"
  Write-Kv "RESTORED" "$restored"
  Write-Kv "RESTORE_HASH_MATCH" "$restoreHashMatch"
  Write-Kv "MTIME_RESTORED" "$([bool]$origMtime)"
  $worldReached = (($readingCount -ge 1) -or ($skipRows.Count -ge 1))
  Write-Kv "WORLD_REACHED" "$worldReached"
  foreach ($fr in ($failRows | Select-Object -First 20)) { Write-Host "FAIL_ROW: $($fr.Trim())" }
  if (-not $worldReached) { $reasons += "WORLD NOT REACHED: no lock signature was produced (the artifact was not stale for cargo) - record UNVERIFIED with the facts above, not a product FAIL" }
  if (-not $res.Exited) { $reasons += "harness run exceeded HarnessTimeoutSecs ($HarnessTimeoutSecs) and was hard-killed" }
  if ($readingCount -ne 1) { $reasons += "reading line count is $readingCount, expected exactly 1" }
  if ($readingPrefixCount -ne 1) { $reasons += "HARNESS ENV READING: prefix count is $readingPrefixCount, expected exactly 1" }
  if ($lockFailRows.Count -ne 0) { $reasons += "$($lockFailRows.Count) FAIL row(s) carry the lock signature (N failure rows for one cause)" }
  if ($skipRows.Count -le 0) { $reasons += "no SKIP (env: pipeline.exe unreplaceable) row printed" }
  if (-not $accountingOk) { $reasons += "accounting identity broken: Total=$total Passed=$passed Failed=$failed Skipped=$skipped" }
  if ($skipped -ne $skipRows.Count) { $reasons += "Skipped:$skipped != SKIP rows $($skipRows.Count)" }
  if (-not $plant) {
    if ($failRows.Count -ne 0) { $reasons += "expected 0 FAIL rows in the locked run, got $($failRows.Count)" }
    if ($failed -ne 0) { $reasons += "Failed:$failed in the locked run with no genuine failing pin" }
    if ($res.ExitCode -ne 2) { $reasons += "exit code $($res.ExitCode), expected 2 (Failed==0 and Skipped>0)" }
    if ($incomplete -eq "") { $reasons += "no INCOMPLETE: closing line printed" }
    if ($incompleteN -ne $skipped) { $reasons += "INCOMPLETE N=$incompleteN != Skipped:$skipped" }
  } else {
    if ($failRows.Count -ne 3) { $reasons += "expected 3 genuine FAIL rows (the planted defect's blast radius), got $($failRows.Count)" }
    if ($plantedPinFail -ne 3) { $reasons += "expected 3 FAIL rows naming setup-version-shim.ps1, got $plantedPinFail" }
    if ($failRows.Count -ne $plantedPinFail) { $reasons += "FAIL rows not naming setup-version-shim.ps1: $($failRows.Count - $plantedPinFail) (a mock-store FAIL row means the env-reading disposition missed a store-path row)" }
    if ($storePathFailRows.Count -ne 0) { $reasons += "$($storePathFailRows.Count) mock-store-path FAIL row(s) in the locked run (the store-path rows must be SKIPs, not FAILs)" }
    if ($plantedTitleHits -ne 3) { $reasons += "planted-defect pins that FAILed: $plantedTitleHits of 3 (setup-version-shim.ps1 syntax pin + the two shim forwarder pins)" }
    if (-not $plantedInFailures) { $reasons += "the Failures: list does not name setup-version-shim.ps1" }
    if ($failed -ne 3) { $reasons += "Failed:$failed, expected 3" }
    if ($res.ExitCode -ne 1) { $reasons += "exit code $($res.ExitCode), expected 1 (Failed>0 outranks the exit-2 arm)" }
    if (-not $restored) { $reasons += "the planted defect was NOT restored (unconditional FAIL)" }
    if (-not $restoreHashMatch) { $reasons += "restored setup-version-shim.ps1 hash differs from the pre-run hash" }
  }
  Finish-Lever -Reasons $reasons
}

if ($Lever -eq "RunLockLiveHolderRefuses") {
  $reasons = @()
  if (Test-Path -LiteralPath $script:LockDir) {
    Write-Kv "LOCK_PREEXISTING" "True"
    Finish-Lever -Reasons @("$($script:LockDir) already exists - another harness run may be active; do not delete it")
  }
  $me = @{ pid = $PID; user = "$env:USERNAME"; host = "$env:COMPUTERNAME"; startedAt = (Get-Date).ToUniversalTime().ToString("o"); cwd = "$(Get-Location)"; script = "test-scripts.ps1" } | ConvertTo-Json -Compress
  New-Item -ItemType Directory -Path $script:LockDir -Force | Out-Null
  [System.IO.File]::WriteAllText((Join-Path $script:LockDir "owner.json"), $me, $script:Utf8NoBom)
  $lockPreserved = $false
  $res = $null
  try {
    $res = Invoke-BoundedChild -FilePath $script:PowerShellExe -Arguments @("-NoProfile", "-NonInteractive", "-File", "`"$script:Harness`"") -BoundSecs 120 -WorkingDirectory $script:RepoRoot
    $lockPreserved = Test-Path -LiteralPath $script:LockDir
  } finally {
    if (Test-Path -LiteralPath $script:LockDir) {
      $rec = $null
      try { $rec = Get-Content -LiteralPath (Join-Path $script:LockDir "owner.json") -Raw | ConvertFrom-Json } catch { $rec = $null }
      if ($rec -and ("$($rec.pid)" -eq "$PID")) { Remove-Item -LiteralPath $script:LockDir -Recurse -Force -ErrorAction SilentlyContinue }
    }
  }
  $text = "$($res.StdOut)`n$($res.StdErr)"
  $refusal = [bool]($text -match [regex]::Escape("REFUSED: another test-scripts.ps1 run is in progress."))
  $holderNamed = [bool]($text -match ("holder pid\s*:\s*" + $PID))
  $readingPresent = [bool]($text -match 'HARNESS ENV READING:')
  Write-Kv "LOCK_PREEXISTING" "False"
  Write-Kv "HOLDER_PID" "$PID"
  Write-Kv "HARNESS_EXITCODE" "$($res.ExitCode)"
  Write-Kv "HARNESS_BOUNDED" "$($res.Exited)"
  Write-Kv "HARNESS_SECONDS" "$($res.Seconds)"
  Write-Kv "REFUSAL_LINE_PRESENT" "$refusal"
  Write-Kv "HOLDER_NAMED" "$holderNamed"
  Write-Kv "READING_PRESENT" "$readingPresent"
  Write-Kv "LOCK_PRESERVED" "$lockPreserved"
  if (-not $res.Exited) { $reasons += "harness run timed out (the refusal should be immediate)" }
  if ($res.ExitCode -ne 1) { $reasons += "exit code $($res.ExitCode), expected 1" }
  if (-not $refusal) { $reasons += "REFUSED: another test-scripts.ps1 run is in progress. not printed" }
  if (-not $holderNamed) { $reasons += "holder pid : $PID not printed" }
  if ($readingPresent) { $reasons += "HARNESS ENV READING: printed on a lock refusal (the refusal must precede the pre-flight)" }
  if (-not $lockPreserved) { $reasons += "the run lock was removed by the refused run" }
  Finish-Lever -Reasons $reasons
}

Write-Host "unknown lever: $Lever"
Write-Kv "RESULT" "FAIL"
exit 2
